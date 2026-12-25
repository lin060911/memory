/* =============================================================
 * 记忆力测试中心 memory-lab · 黑猩猩测试（chimp）
 * 规则（对齐 Human Benchmark / 京都大学 2007 范式）：
 *   数字 1..N 散布在 6×6 网格；限时记忆（1.2s + 0.45s/数字，
 *   2.5s~12s），倒计时结束所有数字自动隐藏；凭记忆从 1 开始
 *   按顺序点回；每关 +1 个数字；点错扣一命并揭示答案，
 *   三命耗尽结束；成绩 = 完整通过的最大数字个数。
 * 依赖 core / ui / audio
 * ============================================================= */
(function (global) {
  'use strict';
  const G = global.G;
  const { el, on, show, hide, setText, shuffle, clamp, sfx,
    createTracker, tip, modal, buzz, grade, statsHtml } = G;

  const COLS = 6, ROWS = 6, CELLS = COLS * ROWS;
  const START_NUMS = 4;
  const MAX_STRIKES = 3;
  const REVEAL_MS = 1400;
  const BETWEEN_MS = 900;
  const MIN_MEM_MS = 2500;
  const MAX_MEM_MS = 12000;

  /** 限时记忆：每关给固定记忆时间 = 1.2s + 0.45s/数字，最短 2.5s、最长 12s */
  const memMs = n => clamp(1200 + n * 450, MIN_MEM_MS, MAX_MEM_MS);

  /** 评级：分数 = 通过的最大数字个数（描述性分段，非人群常模） */
  const GRADE_TABLE = [
    [4, 'D', 'text-gray'],
    [6, 'C', 'text-red'],
    [8, 'B', 'text-blue'],
    [10, 'A', 'text-purple'],
    [12, 'S', 'text-orange'],
    [Infinity, 'S+', 'text-skyblue'],
  ];
  const GRADE_DESC = {
    'D': '热身起步，再来一次',
    'C': '初窥门径',
    'B': '稳定发挥',
    'A': '良好的视空间工作记忆',
    'S': '优秀水平',
    'S+': '顶尖表现，比肩黑猩猩',
  };

  const tracker = createTracker('chimp', { lowerIsBetter: false, format: v => v + ' 个' });

  /* ---------------- 状态 ---------------- */
  let state = 'idle'; // idle | memorize | recall | reveal | between | over
  let level = START_NUMS;   // 本关数字个数
  let clearedMax = 0;       // 完整通过的最大个数（成绩）
  let strikes = 0;
  let rounds = 0;           // 总轮数
  let roundsCleared = 0;
  let layout = [];          // layout[i] = 数字 i+1 所在格子下标
  let expected = 1;         // 下一个该点的数字
  let clickTimes = [];
  let intervalTotal = 0, intervalCount = 0;
  let timer = null, countdownTimer = null;

  const grid = el('chimpGrid');
  const cells = [];

  /* ---------------- 网格构建 ---------------- */
  function buildGrid() {
    if (!grid) return;
    grid.innerHTML = '';
    cells.length = 0;
    for (let i = 0; i < CELLS; i++) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chimp-cell';
      b.dataset.idx = String(i);
      b.setAttribute('aria-label', '格子 ' + (i + 1));
      grid.appendChild(b);
      cells.push(b);
    }
    on(grid, 'click', e => {
      const c = e.target.closest('.chimp-cell');
      if (c) onCellClick(Number(c.dataset.idx));
    });
  }

  function pickLayout(n) {
    const idx = [];
    for (let i = 0; i < CELLS; i++) idx.push(i);
    return shuffle(idx).slice(0, n);
  }

  /* ---------------- HUD ---------------- */
  function updateHud() {
    setText('hudLevel', String(level - START_NUMS + 1));
    setText('hudNums', String(level));
    const lives = el('hudLives');
    if (lives) {
      lives.innerHTML = '';
      for (let i = 0; i < MAX_STRIKES; i++) {
        const d = document.createElement('span');
        d.className = 'life-dot' + (i < strikes ? ' is-lost' : '');
        lives.appendChild(d);
      }
    }
  }

  function updateProgress() {
    if (state === 'recall') setText('progressText', `已点 ${expected - 1} / ${level}`);
    else setText('progressText', '');
  }

  /* ---------------- 回合流程 ---------------- */
  function newRound() {
    clearTimeout(timer);
    clearInterval(countdownTimer);
    state = 'memorize';
    expected = 1;
    rounds++;
    layout = pickLayout(level);
    clickTimes = [];

    cells.forEach(c => { c.className = 'chimp-cell'; c.textContent = ''; });
    layout.forEach((idx, i) => {
      const c = cells[idx];
      c.classList.add('is-num');
      c.textContent = String(i + 1);
    });
    grid.classList.remove('phase-recall', 'is-clear');
    grid.classList.add('phase-memorize');

    tip('限时记住所有数字的位置');
    updateHud();

    // 限时记忆倒计时；时间到自动隐藏全部数字 → 进入按序复现
    const total = memMs(level);
    const t0 = performance.now();
    setText('progressText', `记忆 ${(total / 1000).toFixed(1)}s`);
    countdownTimer = setInterval(() => {
      const left = Math.max(0, total - (performance.now() - t0));
      setText('progressText', `记忆 ${(left / 1000).toFixed(1)}s`);
    }, 100);
    timer = setTimeout(() => {
      clearInterval(countdownTimer);
      maskAll();
      grid.classList.remove('phase-memorize');
      grid.classList.add('phase-recall');
      state = 'recall';
      sfx.flip();
      tip(`数字已隐藏，从 1 开始按顺序点回（共 ${level} 个）`);
      updateProgress();
    }, total);
  }

  /** 隐藏全部数字（包括 1），只留空白块 */
  function maskAll() {
    layout.forEach(idx => {
      const c = cells[idx];
      c.classList.remove('is-num', 'is-cleared');
      c.classList.add('is-masked');
      c.textContent = '';
    });
  }

  function onCellClick(idx) {
    if (state !== 'recall') return; // 记忆阶段点击无效
    const c = cells[idx];
    if (!c.classList.contains('is-masked')) return;
    const expectedIdx = layout[expected - 1];
    if (idx === expectedIdx) {
      c.classList.remove('is-masked');
      c.classList.add('is-cleared');
      clickTimes.push(performance.now());
      sfx.step(expected / level);
      expected++;
      updateProgress();
      if (expected > level) roundCleared();
    } else {
      wrongClick(idx, expectedIdx);
    }
  }

  /** 累计本轮成功点击的间隔（毫秒） */
  function collectIntervals() {
    for (let i = 1; i < clickTimes.length; i++) {
      intervalTotal += clickTimes[i] - clickTimes[i - 1];
      intervalCount++;
    }
    clickTimes = [];
  }

  function roundCleared() {
    state = 'between';
    clearInterval(countdownTimer);
    clearedMax = Math.max(clearedMax, level);
    roundsCleared++;
    collectIntervals();
    sfx.win();
    grid.classList.add('is-clear');
    const nextLevel = Math.min(level + 1, CELLS);
    tip(`通过！下一关 ${nextLevel} 个数字 · 限时 ${(memMs(nextLevel) / 1000).toFixed(1)}s`);
    setText('progressText', '');
    level = nextLevel;
    updateHud();
    timer = setTimeout(newRound, BETWEEN_MS);
  }

  function wrongClick(idx, expectedIdx) {
    state = 'reveal';
    clearInterval(countdownTimer);
    strikes++;
    collectIntervals();
    sfx.miss();
    buzz(60);

    // 揭示全部数字，标出点错的位置与正确位置
    layout.forEach((pos, i) => {
      const c = cells[pos];
      c.className = 'chimp-cell is-num';
      c.textContent = String(i + 1);
    });
    cells[idx].classList.add('is-wrong');
    cells[expectedIdx].classList.add('is-hint');
    grid.classList.remove('phase-recall', 'phase-memorize');

    updateHud();
    setText('progressText', '');
    if (strikes >= MAX_STRIKES) {
      tip('三次失误，测试结束');
      timer = setTimeout(gameOver, REVEAL_MS);
    } else {
      tip(`点错了！还剩 ${MAX_STRIKES - strikes} 次机会，同数字数换布局再来`);
      timer = setTimeout(newRound, REVEAL_MS);
    }
  }

  /* ---------------- 结算 ---------------- */
  function gameOver() {
    state = 'over';
    clearInterval(countdownTimer);
    sfx.over();
    const score = clearedMax;
    if (score > 0) tracker.push(score);
    const g = grade(GRADE_TABLE, score);
    sfx.grade(g.label);

    const avgGap = intervalCount ? Math.round(intervalTotal / intervalCount) + 'ms' : '—';
    const desc = score === 0 ? '还没通过第一关，再试一次' : GRADE_DESC[g.label];

    modal(tracker.newRecord ? '🏆 新纪录！' : '🐵 测试结束', `
      <div>完整通过的最大数字个数</div>
      <div class="final-score"><span class="big">${score}</span><span class="unit">个数字</span></div>
      <div class="result-grade ${g.colorClass}">${g.label} · ${desc}</div>
      ${tracker.summary()}
      ${statsHtml('本局统计', [
        { label: '通过 / 总轮数', value: roundsCleared + ' / ' + rounds },
        { label: '平均点击间隔', value: avgGap },
        { label: '失误', value: strikes + ' / ' + MAX_STRIKES, cls: 'best' },
      ])}
      <div class="modal-actions">
        <button class="btn btn-primary" type="button" onclick="restartChimp()">↻ 再来一局</button>
        <a class="btn btn-ghost" href="../index.html">← 返回首页</a>
      </div>`);

    show('btnStart');
    setText('btnStart', '↻ 再来一局');
    hide('btnRestart');
    tip('点击「再来一局」重新挑战');
  }

  /* ---------------- 开始 / 重开 ---------------- */
  function start() {
    closeModal();
    clearTimeout(timer);
    clearInterval(countdownTimer);
    tracker.reset();
    level = START_NUMS;
    clearedMax = 0;
    strikes = 0;
    rounds = 0;
    roundsCleared = 0;
    intervalTotal = 0; intervalCount = 0;
    hide('btnStart');
    show('btnRestart');
    sfx.press();
    newRound();
  }

  function bind() {
    buildGrid();
    updateHud();
    on('btnStart', 'click', start);
    on('btnRestart', 'click', start);
    on(document, 'keydown', e => {
      if (e.code === 'Space' && !e.repeat && (state === 'idle' || state === 'over')) {
        const overlay = el('modalOverlay');
        if (overlay && !overlay.classList.contains('hidden')) return; // 弹窗打开时交给按钮
        e.preventDefault();
        start();
      }
    });
    tip('点击「开始测试」，限时记住数字并按序点回');
  }

  global.restartChimp = start;

  if (document.readyState === 'loading') on(document, 'DOMContentLoaded', bind);
  else bind();
})(window);