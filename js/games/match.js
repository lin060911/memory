/* =============================================================
 * 记忆力测试中心 memory-lab · 翻牌配对（match）
 * 规则（经典 Concentration / Lumosity Memory Match 强化版）：
 *   五副牌递进：6 对(4×3) → 8 对(4×4) → 10 对(5×4) →
 *   12 对(6×4) → 15 对(6×5)；每次翻两张，配对成功保持翻开；
 *   每副有翻牌次数上限（对数 × 3）；超过上限扣一命并重新
 *   发这一副（新洗牌），累计总翻牌数保留；三命耗尽结束。
 *   成绩 = 五副全部完成时的总翻牌次数（越少越强，理论最少 102 次）；
 *   未打完五副不计入最佳成绩。
 * 依赖 core / ui / audio
 * ============================================================= */
(function (global) {
  'use strict';
  const G = global.G;
  const { el, on, show, hide, setText, shuffle, sfx,
    createTracker, tip, modal, buzz, grade, statsHtml, renderLives } = G;

  const ROUNDS = [
    { pairs: 6, cols: 4 },
    { pairs: 8, cols: 4 },
    { pairs: 10, cols: 5 },
    { pairs: 12, cols: 6 },
    { pairs: 15, cols: 6 },
  ];
  const ICONS = ['🍎', '🍋', '🍇', '🍉', '🍓', '🍒', '🥝', '🍍', '🥥', '🍑', '🌶', '🥕',
    '🍄', '🌸', '⭐', '🌙', '🍔', '🍕', '🍩', '🍪', '🎈', '🎁', '⚽', '🎲'];
  const MISMATCH_MS = 850;
  const BETWEEN_MS = 1100;
  const FAIL_MS = 1500;
  const MAX_STRIKES = 3;
  const TOTAL_PAIRS = ROUNDS.reduce((s, r) => s + r.pairs, 0); // 51
  const PERFECT = 2 * TOTAL_PAIRS; // 102
  /** 每副翻牌次数上限：对数 × 3（完美为 2×对数） */
  const limitFor = r => r.pairs * 3;

  /* 翻牌次数越少越好（仅完整通关 5 副才评级） */
  const GRADE_TABLE = [
    [110, 'S+', 'text-skyblue'],
    [120, 'S', 'text-orange'],
    [132, 'A', 'text-purple'],
    [148, 'B', 'text-blue'],
    [170, 'C', 'text-red'],
    [Infinity, 'D', 'text-gray'],
  ];
  const GRADE_DESC = {
    'S+': '近乎完美，几乎不浪费一次翻牌',
    'S': '优秀水平',
    'A': '出色的位置记忆',
    'B': '稳定发挥',
    'C': '初窥门径',
    'D': '多练几局，记住翻过的牌',
  };

  const tracker = createTracker('match', { lowerIsBetter: true, format: v => v + ' 次' });

  /* ---------------- 状态 ---------------- */
  let state = 'idle'; // idle | play | between | fail | over
  let roundIdx = 0;
  let roundsCleared = 0;
  let totalFlips = 0;
  let deckFlips = 0;
  let spent = [];       // 每副累计翻牌（含超限重发的消耗）
  let matchedPairs = 0;
  let strikes = 0;
  let lock = false;
  let flipped = [];
  let startTime = 0;
  let timers = [];
  let clockTimer = null;

  const grid = el('matchGrid');
  let cards = [];

  function later(fn, ms) { const t = setTimeout(fn, ms); timers.push(t); return t; }
  function clearTimers() { timers.forEach(clearTimeout); timers = []; clearInterval(clockTimer); }

  /* ---------------- HUD ---------------- */
  function updateHud() {
    const cfg = ROUNDS[roundIdx] || ROUNDS[ROUNDS.length - 1];
    setText('hudRound', (roundIdx + 1) + ' / ' + ROUNDS.length);
    setText('hudFlips', deckFlips + ' / ' + limitFor(cfg));
    setText('hudPairs', matchedPairs + ' / ' + cfg.pairs);
    setText('hudTotal', String(totalFlips));
    renderLives('hudLives', strikes, MAX_STRIKES);
  }

  function updateClock() {
    if (!startTime) return;
    const s = Math.floor((performance.now() - startTime) / 1000);
    setText('hudTime', Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'));
  }

  /* ---------------- 牌桌 ---------------- */
  function buildBoard() {
    if (!grid) return;
    const cfg = ROUNDS[roundIdx];
    const icons = shuffle(ICONS).slice(0, cfg.pairs);
    const deck = shuffle(icons.concat(icons));
    grid.innerHTML = '';
    grid.classList.remove('is-fail', 'is-clear');
    grid.style.gridTemplateColumns = `repeat(${cfg.cols}, 1fr)`;
    cards = [];
    matchedPairs = 0;
    flipped = [];
    lock = false;
    deckFlips = 0;
    deck.forEach((icon, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'match-card';
      b.dataset.idx = String(i);
      b.dataset.icon = icon;
      b.setAttribute('aria-label', '卡牌 ' + (i + 1));
      b.innerHTML = `<span class="card-inner"><span class="card-front">✦</span><span class="card-back">${icon}</span></span>`;
      grid.appendChild(b);
      cards.push(b);
    });
    updateHud();
  }

  function newRound() {
    clearTimers();
    state = 'play';
    buildBoard();
    const cfg = ROUNDS[roundIdx];
    tip(`第 ${roundIdx + 1} 副 · ${cfg.pairs} 对 · 翻牌上限 ${limitFor(cfg)} 次`);
    setText('progressText', '');
    clockTimer = setInterval(updateClock, 1000);
    updateClock();
  }

  function onCardClick(idx) {
    if (state !== 'play' || lock) return;
    const c = cards[idx];
    if (c.classList.contains('is-flipped') || c.classList.contains('is-matched')) return;
    c.classList.add('is-flipped');
    sfx.flip();
    flipped.push(idx);
    if (flipped.length < 2) return;

    const cfg = ROUNDS[roundIdx];
    deckFlips += 2;
    totalFlips += 2;
    spent[roundIdx] = (spent[roundIdx] || 0) + 2;
    updateHud();

    const [a, b] = flipped;
    if (cards[a].dataset.icon === cards[b].dataset.icon) {
      flipped = [];
      later(() => {
        cards[a].classList.add('is-matched');
        cards[b].classList.add('is-matched');
        sfx.step(matchedPairs / cfg.pairs);
        matchedPairs++;
        updateHud();
        if (matchedPairs >= cfg.pairs) { roundCleared(); return; }
        if (deckFlips >= limitFor(cfg)) deckFailed();
      }, 320);
    } else {
      lock = true;
      later(() => {
        cards[a].classList.remove('is-flipped');
        cards[b].classList.remove('is-flipped');
        flipped = [];
        lock = false;
        if (deckFlips >= limitFor(cfg)) deckFailed();
      }, MISMATCH_MS);
    }
  }

  function roundCleared() {
    state = 'between';
    clearInterval(clockTimer);
    roundsCleared++;
    sfx.win();
    grid.classList.add('is-clear');
    if (roundIdx >= ROUNDS.length - 1) {
      tip(`全部 ${ROUNDS.length} 副完成！总翻牌 ${totalFlips} 次`);
      later(gameOver, 900);
      return;
    }
    const next = ROUNDS[roundIdx + 1];
    tip(`第 ${roundIdx + 1} 副完成（${spent[roundIdx]} 次）→ 下一副 ${next.pairs} 对`);
    later(() => {
      roundIdx++;
      newRound();
    }, BETWEEN_MS);
  }

  /** 本副翻牌达到上限仍未清空：扣一命并重新发这一副 */
  function deckFailed() {
    state = 'fail';
    lock = true;
    clearInterval(clockTimer);
    strikes++;
    sfx.miss();
    buzz(80);
    grid.classList.add('is-fail');
    updateHud();
    const limit = limitFor(ROUNDS[roundIdx]);
    setText('progressText', '');
    if (strikes >= MAX_STRIKES) {
      tip(`超出翻牌上限 ${limit} 次 · 三次失误，测试结束`);
      later(gameOver, 1300);
    } else {
      tip(`超出翻牌上限 ${limit} 次！扣一命，重新发这一副（还剩 ${MAX_STRIKES - strikes} 次机会）`);
      later(newRound, FAIL_MS);
    }
  }

  /* ---------------- 结算 ---------------- */
  function gameOver() {
    state = 'over';
    clearTimers();
    sfx.over();
    const completed = roundsCleared >= ROUNDS.length;
    const score = totalFlips;
    if (completed) tracker.push(score);
    const g = completed ? grade(GRADE_TABLE, score) : { label: 'D', colorClass: 'text-gray' };
    sfx.grade(g.label);
    const secs = startTime ? Math.round((performance.now() - startTime) / 1000) : 0;
    const timeStr = Math.floor(secs / 60) + ':' + String(secs % 60).padStart(2, '0');
    const desc = completed ? GRADE_DESC[g.label] : '未完成全部 5 副，本局不计入最佳成绩';
    const title = completed ? (tracker.newRecord ? '🏆 新纪录！' : '🃏 全部完成') : '🃏 测试结束';
    const eff = score > 0 ? Math.round(PERFECT / score * 100) + '%' : '—';

    modal(title, `
      <div>总翻牌次数（五副理论最少 ${PERFECT} 次）</div>
      <div class="final-score"><span class="big">${score}</span><span class="unit">次</span></div>
      <div class="result-grade ${g.colorClass}">${g.label} · ${desc}</div>
      ${completed ? tracker.summary() : ''}
      ${statsHtml('本局统计', [
        { label: '完成副数', value: roundsCleared + ' / ' + ROUNDS.length, cls: completed ? 'best' : '' },
        { label: '总用时', value: timeStr },
        { label: '翻牌效率', value: eff },
        { label: '失误', value: strikes + ' / ' + MAX_STRIKES },
      ])}
      <div class="modal-actions">
        <button class="btn btn-primary" type="button" onclick="restartMatch()">↻ 再来一局</button>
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
    roundIdx = 0;
    roundsCleared = 0;
    totalFlips = 0;
    deckFlips = 0;
    spent = [];
    strikes = 0;
    startTime = performance.now();
    hide('btnStart');
    show('btnRestart');
    sfx.press();
    setText('hudTime', '0:00');
    newRound();
  }

  function bind() {
    buildBoard();
    setText('hudTime', '0:00');
    on(grid, 'click', e => {
      const c = e.target.closest('.match-card');
      if (c) onCardClick(Number(c.dataset.idx));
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
    tip('点击「开始测试」，挑战你的翻牌记忆');
  }

  global.restartMatch = start;

  if (document.readyState === 'loading') on(document, 'DOMContentLoaded', bind);
  else bind();
})(window);