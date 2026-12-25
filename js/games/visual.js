/* =============================================================
 * 记忆力测试中心 memory-lab · 视觉矩阵（visual）
 * 规则（对齐 Human Benchmark Visual Memory / Lumosity Memory Matrix）：
 *   若干方块在网格中闪现后熄灭，凭记忆任意顺序点回全部位置；
 *   3 个起步每关 +1，网格随关卡变大、闪现时间缩短；
 *   点错扣一命并揭示答案，三命耗尽结束；成绩 = 通过的最大方块数。
 * 依赖 core / ui / audio
 * ============================================================= */
(function (global) {
  'use strict';
  const G = global.G;
  const { el, on, show, hide, setText, shuffle, clamp, sfx,
    createTracker, tip, modal, buzz, grade, statsHtml, renderLives } = G;

  const START_NUM = 3;
  const MAX_STRIKES = 3;
  const REVEAL_MS = 1400;
  const BETWEEN_MS = 900;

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
    'A': '出色的视空间记忆',
    'S': '优秀水平',
    'S+': '顶尖表现，一眼成图',
  };

  const tracker = createTracker('visual', { format: v => v + ' 格' });

  /* ---------------- 状态 ---------------- */
  let state = 'idle'; // idle | memorize | recall | reveal | between | over
  let level = START_NUM;
  let clearedMax = 0;
  let strikes = 0;
  let rounds = 0, roundsCleared = 0;
  let targets = [];
  let found = 0;
  let gridSize = 0;
  let timers = [];
  let countdownTimer = null;

  const grid = el('visGrid');
  let cells = [];

  function later(fn, ms) { const t = setTimeout(fn, ms); timers.push(t); return t; }
  function clearTimers() { timers.forEach(clearTimeout); timers = []; clearInterval(countdownTimer); }

  /** 网格边长随关卡增长：3→4→5→6 */
  function sizeFor(lv) { return lv <= 5 ? 3 : lv <= 9 ? 4 : lv <= 14 ? 5 : 6; }

  /* ---------------- 网格 ---------------- */
  function buildGrid(size) {
    if (!grid) return;
    gridSize = size;
    grid.innerHTML = '';
    grid.style.gridTemplateColumns = `repeat(${size}, 1fr)`;
    cells = [];
    for (let i = 0; i < size * size; i++) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'vis-cell';
      b.dataset.idx = String(i);
      b.setAttribute('aria-label', '格子 ' + (i + 1));
      grid.appendChild(b);
      cells.push(b);
    }
  }

  function pickTargets(n) {
    const idx = [];
    for (let i = 0; i < gridSize * gridSize; i++) idx.push(i);
    return shuffle(idx).slice(0, n);
  }

  /* ---------------- HUD ---------------- */
  function updateHud() {
    setText('hudLevel', String(level - START_NUM + 1));
    setText('hudNums', String(level));
    setText('hudSize', gridSize + '×' + gridSize);
    renderLives('hudLives', strikes, MAX_STRIKES);
  }

  /* ---------------- 回合 ---------------- */
  function newRound() {
    clearTimers();
    const size = sizeFor(level);
    if (size !== gridSize) buildGrid(size);
    state = 'memorize';
    rounds++;
    found = 0;
    targets = pickTargets(level);
    cells.forEach(c => { c.className = 'vis-cell'; });
    targets.forEach(idx => cells[idx].classList.add('is-target'));
    grid.classList.add('phase-memorize');

    const showMs = clamp(2400 - level * 120, 800, 2400);
    tip('记住所有亮起的方块');
    updateHud();

    // 闪现倒计时
    const t0 = performance.now();
    setText('progressText', `闪现 ${(showMs / 1000).toFixed(1)}s`);
    countdownTimer = setInterval(() => {
      const left = Math.max(0, showMs - (performance.now() - t0));
      setText('progressText', `闪现 ${(left / 1000).toFixed(1)}s`);
    }, 100);

    later(() => {
      clearInterval(countdownTimer);
      targets.forEach(idx => cells[idx].classList.remove('is-target'));
      grid.classList.remove('phase-memorize');
      state = 'recall';
      sfx.flip();
      tip('凭记忆点回全部方块（顺序不限）');
      setText('progressText', `已点 0 / ${level}`);
    }, showMs);
  }

  function onCellClick(idx) {
    if (state !== 'recall') return;
    const c = cells[idx];
    if (c.classList.contains('is-found')) return;
    if (targets.indexOf(idx) !== -1) {
      c.classList.add('is-found');
      found++;
      sfx.step(found / level);
      setText('progressText', `已点 ${found} / ${level}`);
      if (found >= level) roundCleared();
    } else {
      wrongClick(idx);
    }
  }

  function roundCleared() {
    state = 'between';
    clearedMax = Math.max(clearedMax, level);
    roundsCleared++;
    sfx.win();
    grid.classList.add('is-clear');
    later(() => grid.classList.remove('is-clear'), 520);
    tip(`通过！下一关 ${level + 1} 个方块`);
    setText('progressText', '');
    level++;
    updateHud();
    later(newRound, BETWEEN_MS);
  }

  function wrongClick(idx) {
    state = 'reveal';
    strikes++;
    sfx.miss();
    buzz(60);
    cells[idx].classList.add('is-wrong');
    targets.forEach(t => {
      if (!cells[t].classList.contains('is-found')) cells[t].classList.add('is-hint');
    });
    updateHud();
    setText('progressText', '');
    if (strikes >= MAX_STRIKES) {
      tip('三次失误，测试结束');
      later(gameOver, REVEAL_MS);
    } else {
      tip(`点错了！还剩 ${MAX_STRIKES - strikes} 次机会，同难度新布局`);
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
    const desc = score === 0 ? '还没通过第一关，再试一次' : GRADE_DESC[g.label];

    modal(tracker.newRecord ? '🏆 新纪录！' : '🧩 测试结束', `
      <div>完整通过的最大方块数</div>
      <div class="final-score"><span class="big">${score}</span><span class="unit">格</span></div>
      <div class="result-grade ${g.colorClass}">${g.label} · ${desc}</div>
      ${tracker.summary()}
      ${statsHtml('本局统计', [
        { label: '通过 / 总轮数', value: roundsCleared + ' / ' + rounds },
        { label: '最终网格', value: gridSize + '×' + gridSize },
        { label: '失误', value: strikes + ' / ' + MAX_STRIKES, cls: 'best' },
      ])}
      <div class="modal-actions">
        <button class="btn btn-primary" type="button" onclick="restartVisual()">↻ 再来一局</button>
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
    level = START_NUM;
    clearedMax = 0;
    strikes = 0;
    rounds = 0; roundsCleared = 0;
    hide('btnStart');
    show('btnRestart');
    sfx.press();
    newRound();
  }

  function bind() {
    buildGrid(sizeFor(START_NUM));
    updateHud();
    on(grid, 'click', e => {
      const c = e.target.closest('.vis-cell');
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
    tip('点击「开始测试」，挑战你的视觉记忆');
  }

  global.restartVisual = start;

  if (document.readyState === 'loading') on(document, 'DOMContentLoaded', bind);
  else bind();
})(window);