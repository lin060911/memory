/* =============================================================
 * 记忆力测试中心 memory-lab · 序列记忆（sequence）
 * 规则（对齐 Human Benchmark Sequence Memory / Corsi 方块任务）：
 *   方块逐个亮起，记住顺序后按原顺序点回；
 *   1 步起步每关 +1；1~8 步用 3×3 棋盘，9 步起切换 4×4 棋盘，
 *   最多 20 步（通过即通关）；点错扣一命并揭示正确位置，
 *   三命耗尽结束；成绩 = 完整复现的最长序列步数。
 * 依赖 core / ui / audio
 * ============================================================= */
(function (global) {
  'use strict';
  const G = global.G;
  const { el, on, show, hide, setText, randInt, clamp, sfx,
    createTracker, tip, modal, buzz, grade, statsHtml, renderLives } = G;

  const START_LEN = 1;
  const SWITCH_LEN = 9;   // 达到 9 步切换 4×4 棋盘
  const MAX_LEN = 20;     // 通关步数
  const MAX_STRIKES = 3;
  const REVEAL_MS = 1300;
  const BETWEEN_MS = 900;

  const GRADE_TABLE = [
    [4, 'D', 'text-gray'],
    [6, 'C', 'text-red'],
    [8, 'B', 'text-blue'],
    [10, 'A', 'text-purple'],
    [13, 'S', 'text-orange'],
    [16, 'S+', 'text-skyblue'],
    [19, 'SS', 'text-green'],
    [Infinity, 'SSS', 'text-yellow'],
  ];
  const GRADE_DESC = {
    'D': '热身起步，再来一次',
    'C': '初窥门径',
    'B': '稳定发挥',
    'A': '出色的序列工作记忆',
    'S': '优秀水平',
    'S+': '卓越表现，过目不忘',
    'SS': '顶尖水平，4×4 也难不倒你',
    'SSS': '通关全部 20 步！',
  };

  const tracker = createTracker('sequence', { format: v => v + ' 步' });

  /* ---------------- 状态 ---------------- */
  let state = 'idle'; // idle | show | input | reveal | between | over
  let len = START_LEN;
  let clearedMax = 0;
  let strikes = 0;
  let rounds = 0, roundsCleared = 0;
  let seq = [];
  let expected = 0;
  let timers = [];
  let inputStart = 0, inputTotal = 0, inputCount = 0;
  let gridSize = 0;

  const grid = el('seqGrid');
  let cells = [];

  function later(fn, ms) { const t = setTimeout(fn, ms); timers.push(t); return t; }
  function clearTimers() { timers.forEach(clearTimeout); timers = []; }

  /** 步数 → 棋盘边长：1~8 步 3×3，9 步起 4×4 */
  function sizeFor(l) { return l >= SWITCH_LEN ? 4 : 3; }

  /* ---------------- 网格（按边长重建） ---------------- */
  function buildGrid(size) {
    if (!grid) return;
    gridSize = size;
    grid.innerHTML = '';
    grid.style.gridTemplateColumns = `repeat(${size}, 1fr)`;
    grid.classList.toggle('is-4', size === 4);
    cells = [];
    for (let i = 0; i < size * size; i++) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'seq-cell';
      b.dataset.idx = String(i);
      b.setAttribute('aria-label', '方块 ' + (i + 1));
      grid.appendChild(b);
      cells.push(b);
    }
  }

  function genSeq(n, total) {
    const s = [];
    let last = -1;
    for (let i = 0; i < n; i++) {
      let v = randInt(0, total - 1);
      while (v === last) v = randInt(0, total - 1);
      s.push(v);
      last = v;
    }
    return s;
  }

  /* ---------------- HUD ---------------- */
  function updateHud() {
    setText('hudLevel', String(len - START_LEN + 1));
    setText('hudLen', String(len));
    setText('hudGrid', gridSize + '×' + gridSize);
    renderLives('hudLives', strikes, MAX_STRIKES);
  }

  /* ---------------- 回合 ---------------- */
  function newRound() {
    clearTimers();
    state = 'show';
    rounds++;
    expected = 0;
    const size = sizeFor(len);
    if (size !== gridSize) buildGrid(size);
    seq = genSeq(len, gridSize * gridSize);
    cells.forEach(c => { c.className = 'seq-cell'; });
    grid.classList.add('phase-show');
    tip('观察亮起顺序…');
    setText('progressText', `序列长度 ${len}`);
    updateHud();

    const litMs = clamp(520 - len * 10, 280, 520);
    const gapMs = len > 12 ? 130 : 170;
    const startDelay = 500;
    seq.forEach((idx, i) => {
      later(() => {
        cells[idx].classList.add('is-lit');
        sfx.step(i / Math.max(1, len - 1));
        later(() => cells[idx].classList.remove('is-lit'), litMs);
      }, startDelay + i * (litMs + gapMs));
    });
    later(() => {
      state = 'input';
      grid.classList.remove('phase-show');
      inputStart = performance.now();
      tip('按刚才的顺序点击方块');
      setText('progressText', `已点 0 / ${len}`);
    }, startDelay + seq.length * (litMs + gapMs) + 120);
  }

  function onCellClick(idx) {
    if (state !== 'input') return;
    const c = cells[idx];
    if (!c) return;
    if (idx === seq[expected]) {
      c.classList.add('is-good');
      later(() => c.classList.remove('is-good'), 240);
      sfx.step(expected / Math.max(1, len - 1));
      expected++;
      setText('progressText', `已点 ${expected} / ${len}`);
      if (expected >= len) roundCleared();
    } else {
      wrongClick(idx);
    }
  }

  function roundCleared() {
    state = 'between';
    clearedMax = Math.max(clearedMax, len);
    roundsCleared++;
    inputTotal += performance.now() - inputStart;
    inputCount++;
    sfx.win();
    grid.classList.add('is-clear');
    later(() => grid.classList.remove('is-clear'), 520);

    if (len >= MAX_LEN) {
      tip(`通过 ${MAX_LEN} 步，通关！！`);
      setText('progressText', '');
      later(gameOver, 900);
      return;
    }
    const next = len + 1;
    tip(next === SWITCH_LEN
      ? `通过！下一关 ${next} 步，棋盘升级为 4×4`
      : `通过！下一关序列 ${next} 步`);
    setText('progressText', '');
    len = next;
    updateHud();
    later(newRound, BETWEEN_MS);
  }

  function wrongClick(idx) {
    state = 'reveal';
    strikes++;
    sfx.miss();
    buzz(60);
    cells[idx].classList.add('is-wrong');
    cells[seq[expected]].classList.add('is-hint');
    updateHud();
    setText('progressText', '');
    if (strikes >= MAX_STRIKES) {
      tip('三次失误，测试结束');
      later(gameOver, REVEAL_MS);
    } else {
      tip(`点错了！还剩 ${MAX_STRIKES - strikes} 次机会，同长度新序列`);
      later(newRound, REVEAL_MS);
    }
  }

  /* ---------------- 结算 ---------------- */
  function gameOver() {
    state = 'over';
    sfx.over();
    const score = clearedMax;
    if (score > 0) tracker.push(score);
    const g = grade(GRADE_TABLE, score);
    sfx.grade(g.label);
    const avgInput = inputCount ? (inputTotal / inputCount / 1000).toFixed(1) + 's' : '—';
    const desc = score === 0 ? '还没通过第一关，再试一次' : GRADE_DESC[g.label];
    const title = score >= MAX_LEN ? '🎉 通关！20 步全清' : tracker.newRecord ? '🏆 新纪录！' : '🔁 测试结束';

    modal(title, `
      <div>完整复现的最长序列</div>
      <div class="final-score"><span class="big">${score}</span><span class="unit">步</span></div>
      <div class="result-grade ${g.colorClass}">${g.label} · ${desc}</div>
      ${tracker.summary()}
      ${statsHtml('本局统计', [
        { label: '通过 / 总轮数', value: roundsCleared + ' / ' + rounds },
        { label: '平均复现用时', value: avgInput },
        { label: '最终棋盘', value: gridSize + '×' + gridSize },
        { label: '失误', value: strikes + ' / ' + MAX_STRIKES, cls: 'best' },
      ])}
      <div class="modal-actions">
        <button class="btn btn-primary" type="button" onclick="restartSequence()">↻ 再来一局</button>
        <a class="btn btn-ghost" href="../index.html">← 返回首页</a>
      </div>`);

    show('btnStart');
    setText('btnStart', '↻ 再来一局');
    hide('btnRestart');
    tip('点击「再来一局」重新挑战');
  }

  /* ---------------- 开始 ---------------- */
  function start() {
    closeModal();
    clearTimers();
    tracker.reset();
    len = START_LEN;
    clearedMax = 0;
    strikes = 0;
    rounds = 0; roundsCleared = 0;
    inputTotal = 0; inputCount = 0;
    buildGrid(sizeFor(START_LEN));
    hide('btnStart');
    show('btnRestart');
    sfx.press();
    newRound();
  }

  function bind() {
    buildGrid(sizeFor(START_LEN));
    updateHud();
    on(grid, 'click', e => {
      const c = e.target.closest('.seq-cell');
      if (c) onCellClick(Number(c.dataset.idx));
    });
    on('btnStart', 'click', start);
    on('btnRestart', 'click', start);
    on(document, 'keydown', e => {
      if (e.code === 'Space' && !e.repeat && (state === 'idle' || state === 'over')) {
        const overlay = el('modalOverlay');
        if (overlay && !overlay.classList.contains('hidden')) return;
        e.preventDefault();
        start();
      }
    });
    tip('点击「开始测试」，挑战你的序列记忆');
  }

  global.restartSequence = start;

  if (document.readyState === 'loading') on(document, 'DOMContentLoaded', bind);
  else bind();
})(window);