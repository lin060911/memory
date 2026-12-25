/* =============================================================
 * 记忆力测试中心 memory-lab · N-Back
 * 规则（Kirchner 1958 经典范式，位置流自适应版）：
 *   3×3 方块逐个亮起，当前项与 N 步之前相同就按「匹配」；
 *   每块 20 个计分试次：正确率 ≥80% 晋级 N+1，<50% 扣一命，
 *   其余原地重试；三命耗尽结束；通过 5-back 即通关。
 *   成绩 = 通过的最高 N。
 * 依赖 core / ui / audio
 * ============================================================= */
(function (global) {
  'use strict';
  const G = global.G;
  const { el, on, show, hide, setText, randInt, sfx,
    createTracker, tip, modal, buzz, grade, statsHtml, renderLives } = G;

  const CELLS = 9;
  const TRIALS = 20;          // 每块计分试次
  const STIM_MS = 550;        // 亮起时长
  const ISI_MS = 2400;        // 试次间隔（含反应窗口）
  const PASS_ACC = 0.8;
  const FAIL_ACC = 0.5;
  const MAX_STRIKES = 3;
  const MAX_N = 5;
  const BETWEEN_MS = 2200;

  const GRADE_TABLE = [
    [0, 'D', 'text-gray'],
    [1, 'C', 'text-red'],
    [2, 'B', 'text-blue'],
    [3, 'A', 'text-purple'],
    [4, 'S', 'text-orange'],
    [Infinity, 'S+', 'text-skyblue'],
  ];
  const GRADE_DESC = {
    'D': '还没通过 1-back，先熟悉节奏',
    'C': '通过 1-back，入门工作记忆',
    'B': '通过 2-back，超过多数人',
    'A': '通过 3-back，出色的工作记忆',
    'S': '通过 4-back，优秀水平',
    'S+': '通关 5-back，顶尖表现',
  };

  const tracker = createTracker('nback', { format: v => v + '-back' });

  /* ---------------- 状态 ---------------- */
  let state = 'idle'; // idle | running | between | over
  let n = 1;
  let passedMax = 0;
  let strikes = 0;
  let blocks = 0;
  let seq = [];
  let responses = [];
  let trialIdx = -1;
  let blockHits = 0, blockFA = 0;
  let totalHits = 0, totalMiss = 0, totalFA = 0, totalCR = 0;
  let timers = [];

  const grid = el('nbGrid');
  const cells = [];

  function later(fn, ms) { const t = setTimeout(fn, ms); timers.push(t); return t; }
  function clearTimers() { timers.forEach(clearTimeout); timers = []; }

  /* ---------------- 网格 ---------------- */
  function buildGrid() {
    if (!grid) return;
    grid.innerHTML = '';
    cells.length = 0;
    for (let i = 0; i < CELLS; i++) {
      const d = document.createElement('div');
      d.className = 'nb-cell';
      grid.appendChild(d);
      cells.push(d);
    }
  }

  /** 生成 n + TRIALS 长度的位置序列，约 30% 为目标试次 */
  function genSeq(nn) {
    const s = [];
    for (let i = 0; i < nn + TRIALS; i++) {
      if (i >= nn && Math.random() < 0.3) {
        s.push(s[i - nn]);
      } else {
        let v = randInt(0, CELLS - 1);
        if (i >= nn) { while (v === s[i - nn]) v = randInt(0, CELLS - 1); }
        s.push(v);
      }
    }
    return s;
  }

  /* ---------------- HUD ---------------- */
  function updateHud() {
    setText('hudN', String(n));
    setText('hudTrial', state === 'running'
      ? (trialIdx < n ? '热身' : Math.min(trialIdx - n + 1, TRIALS) + ' / ' + TRIALS)
      : '—');
    renderLives('hudLives', strikes, MAX_STRIKES);
  }

  function setMatchBtn(enabled) {
    const b = el('btnMatch');
    if (b) b.disabled = !enabled;
  }

  /* ---------------- 块流程 ---------------- */
  function startBlock() {
    clearTimers();
    state = 'running';
    blocks++;
    seq = genSeq(n);
    responses = new Array(seq.length).fill(false);
    trialIdx = -1;
    blockHits = 0; blockFA = 0;
    cells.forEach(c => { c.className = 'nb-cell'; });
    setMatchBtn(true);
    tip(`${n}-back：与 ${n} 步前相同就按「匹配」`);
    setText('feedbackText', '');
    updateHud();
    later(() => onset(0), 600);
  }

  function onset(i) {
    // 先结算上一个试次
    if (i > 0) settleTrial(i - 1);
    if (i >= seq.length) { endBlock(); return; }
    trialIdx = i;
    updateHud();
    setText('progressText', `命中 ${blockHits} · 误报 ${blockFA}`);
    const c = cells[seq[i]];
    c.classList.add('is-lit');
    sfx.tap();
    later(() => c.classList.remove('is-lit'), STIM_MS);
    later(() => onset(i + 1), ISI_MS);
  }

  function settleTrial(i) {
    if (i < n) return; // 热身试次不计分
    const target = seq[i] === seq[i - n];
    const resp = responses[i];
    const fb = el('feedbackText');
    if (target && resp) {
      blockHits++; totalHits++;
      if (fb) { fb.textContent = '✓ 命中'; fb.className = 'feedback-text text-green'; }
    } else if (target && !resp) {
      totalMiss++;
      if (fb) { fb.textContent = '✗ 漏报'; fb.className = 'feedback-text text-red'; }
    } else if (!target && resp) {
      blockFA++; totalFA++;
      if (fb) { fb.textContent = '✗ 误报'; fb.className = 'feedback-text text-red'; }
    } else {
      totalCR++;
      if (fb) { fb.textContent = ''; fb.className = 'feedback-text'; }
    }
  }

  function respond() {
    if (state !== 'running' || trialIdx < n || trialIdx >= seq.length) return;
    if (responses[trialIdx]) return; // 每试次只记第一次
    responses[trialIdx] = true;
    sfx.press();
    const b = el('btnMatch');
    if (b) { b.classList.add('is-pressed'); later(() => b.classList.remove('is-pressed'), 160); }
  }

  function endBlock() {
    state = 'between';
    setMatchBtn(false);
    cells.forEach(c => { c.className = 'nb-cell'; });
    const acc = (blockHits + (TRIALS - blockHits - blockFA - countMiss())) / TRIALS;
    const accPct = Math.round(acc * 100);
    setText('progressText', '');
    updateHud();

    if (acc >= PASS_ACC) {
      passedMax = Math.max(passedMax, n);
      sfx.win();
      if (n >= MAX_N) {
        tip(`正确率 ${accPct}% · 通关 ${MAX_N}-back！`);
        later(gameOver, 1200);
        return;
      }
      tip(`正确率 ${accPct}% · 晋级 ${n + 1}-back！`);
      n++;
    } else if (acc < FAIL_ACC) {
      strikes++;
      sfx.miss();
      buzz(60);
      renderLives('hudLives', strikes, MAX_STRIKES);
      if (strikes >= MAX_STRIKES) {
        tip(`正确率 ${accPct}% · 三次失利，测试结束`);
        later(gameOver, 1200);
        return;
      }
      tip(`正确率 ${accPct}% · 扣一命，重试 ${n}-back`);
    } else {
      tip(`正确率 ${accPct}% · 保持 ${n}-back 再来一块`);
    }
    later(startBlock, BETWEEN_MS);
  }

  /** 本块漏报数（结算时反推） */
  function countMiss() {
    let miss = 0;
    for (let i = n; i < seq.length; i++) {
      if (seq[i] === seq[i - n] && !responses[i]) miss++;
    }
    return miss;
  }

  /* ---------------- 结算 ---------------- */
  function gameOver() {
    state = 'over';
    clearTimers();
    sfx.over();
    const score = passedMax;
    if (score > 0) tracker.push(score);
    const g = grade(GRADE_TABLE, score);
    sfx.grade(g.label);
    const scored = totalHits + totalMiss + totalFA + totalCR;
    const acc = scored ? Math.round((totalHits + totalCR) / scored * 100) + '%' : '—';

    modal(tracker.newRecord ? '🏆 新纪录！' : '⚙️ 测试结束', `
      <div>通过的最高 N-back 难度</div>
      <div class="final-score"><span class="big">${score}</span><span class="unit">-back</span></div>
      <div class="result-grade ${g.colorClass}">${g.label} · ${GRADE_DESC[g.label]}</div>
      ${tracker.summary()}
      ${statsHtml('本局统计', [
        { label: '总正确率', value: acc },
        { label: '命中 / 漏报', value: totalHits + ' / ' + totalMiss },
        { label: '误报', value: String(totalFA) },
        { label: '完成块数', value: String(blocks) },
      ])}
      <div class="modal-actions">
        <button class="btn btn-primary" type="button" onclick="restartNback()">↻ 再来一局</button>
        <a class="btn btn-ghost" href="../index.html">← 返回首页</a>
      </div>`);

    show('btnStart');
    setText('btnStart', '↻ 再来一局');
    hide('btnRestart');
    hide('btnMatch');
    tip('点击「再来一局」重新挑战');
  }

  /* ---------------- 开始 ---------------- */
  function start() {
    closeModal();
    clearTimers();
    tracker.reset();
    n = 1;
    passedMax = 0;
    strikes = 0;
    blocks = 0;
    totalHits = 0; totalMiss = 0; totalFA = 0; totalCR = 0;
    hide('btnStart');
    show('btnRestart');
    show('btnMatch');
    sfx.press();
    startBlock();
  }

  function bind() {
    buildGrid();
    updateHud();
    setMatchBtn(false);
    on('btnStart', 'click', start);
    on('btnRestart', 'click', start);
    on('btnMatch', 'click', respond);
    on(document, 'keydown', e => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.code === 'Space' && !e.repeat) {
        if (state === 'running') { e.preventDefault(); respond(); return; }
        if (state === 'idle' || state === 'over') {
          const overlay = el('modalOverlay');
          if (overlay && !overlay.classList.contains('hidden')) return;
          e.preventDefault();
          start();
        }
      }
    });
    tip('点击「开始测试」，挑战你的工作记忆');
  }

  global.restartNback = start;

  if (document.readyState === 'loading') on(document, 'DOMContentLoaded', bind);
  else bind();
})(window);