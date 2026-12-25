/* =============================================================
 * 记忆力测试中心 memory-lab · 数字广度（number）
 * 规则（对齐 Human Benchmark Number Memory / 韦氏数字广度分测验）：
 *   数字串闪现若干秒后消失，凭记忆输入；3 位起步每关 +1；
 *   输错扣一命并揭示答案，三命耗尽结束；成绩 = 通过的最大位数。
 * 评级区间参考中文数字广度常模（平均约 8.8 位，高于英文人群）。
 * 依赖 core / ui / audio
 * ============================================================= */
(function (global) {
  'use strict';
  const G = global.G;
  const { el, on, show, hide, setText, setHTML, randInt, clamp, sfx,
    createTracker, tip, modal, buzz, grade, statsHtml, renderLives } = G;

  const START_DIGITS = 3;
  const MAX_STRIKES = 3;
  const REVEAL_MS = 1800;
  const BETWEEN_MS = 900;

  /* 中文常模：平均约 8.8 位（Memory & Cognition 2018 跨语言研究），
     因此 B/A 分界比英文站（7 位）上移；上限开放到 SSS（21 位+） */
  const GRADE_TABLE = [
    [5, 'D', 'text-gray'],
    [7, 'C', 'text-red'],
    [9, 'B', 'text-blue'],
    [11, 'A', 'text-purple'],
    [13, 'S', 'text-orange'],
    [16, 'S+', 'text-skyblue'],
    [20, 'SS', 'text-green'],
    [Infinity, 'SSS', 'text-yellow'],
  ];
  const GRADE_DESC = {
    'D': '热身起步，再来一次',
    'C': '初窥门径',
    'B': '达到中文人群平均水平',
    'A': '超出平均，优秀的言语工作记忆',
    'S': '优秀水平',
    'S+': '顶尖表现，数字过目不忘',
    'SS': '卓越水平，远超常人',
    'SSS': '21 位以上，近乎照相机记忆',
  };

  const tracker = createTracker('number', { format: v => v + ' 位' });

  /* ---------------- 状态 ---------------- */
  let state = 'idle'; // idle | show | input | reveal | between | over
  let digits = START_DIGITS;
  let clearedMax = 0;
  let strikes = 0;
  let rounds = 0, roundsCleared = 0;
  let answer = '';
  let typed = '';
  let timers = [];
  let countdownTimer = null;

  function later(fn, ms) { const t = setTimeout(fn, ms); timers.push(t); return t; }
  function clearTimers() { timers.forEach(clearTimeout); timers = []; clearInterval(countdownTimer); }

  function genNumber(n) {
    let s = String(randInt(1, 9));
    for (let i = 1; i < n; i++) s += String(randInt(0, 9));
    return s;
  }

  /* ---------------- HUD ---------------- */
  function updateHud() {
    setText('hudLevel', String(digits - START_DIGITS + 1));
    setText('hudDigits', String(digits));
    renderLives('hudLives', strikes, MAX_STRIKES);
  }

  /* ---------------- 显示区 ---------------- */
  function renderDisplay() {
    const box = el('numDisplay');
    if (!box) return;
    box.classList.toggle('is-long', digits > 12);
    if (state === 'show') {
      box.innerHTML = `<span class="num-answer">${answer}</span>`;
    } else if (state === 'input' || state === 'idle') {
      let slots = '';
      for (let i = 0; i < digits; i++) {
        const ch = typed[i];
        slots += `<span class="num-slot${ch != null ? ' is-filled' : ''}${i === typed.length ? ' is-cursor' : ''}">${ch != null ? ch : ''}</span>`;
      }
      box.innerHTML = `<div class="num-slots">${slots}</div>`;
    } else if (state === 'reveal') {
      let cmp = '';
      for (let i = 0; i < digits; i++) {
        const ok = typed[i] === answer[i];
        cmp += `<span class="num-slot ${ok ? 'is-ok' : 'is-bad'}">${answer[i]}</span>`;
      }
      box.innerHTML = `<div class="num-slots">${cmp}</div>`
        + `<div class="num-yours">你的输入：${typed || '（空）'}</div>`;
    }
  }

  /* ---------------- 回合 ---------------- */
  function newRound() {
    clearTimers();
    state = 'show';
    rounds++;
    typed = '';
    answer = genNumber(digits);
    hide('numPad');
    updateHud();
    renderDisplay();
    tip('记住这串数字');

    const showMs = clamp(1000 + digits * 450, 1800, 15000);
    const t0 = performance.now();
    setText('progressText', `记忆 ${(showMs / 1000).toFixed(1)}s`);
    countdownTimer = setInterval(() => {
      const left = Math.max(0, showMs - (performance.now() - t0));
      setText('progressText', `记忆 ${(left / 1000).toFixed(1)}s`);
    }, 100);

    later(() => {
      clearInterval(countdownTimer);
      state = 'input';
      sfx.flip();
      show('numPad');
      renderDisplay();
      tip('输入刚才的数字串');
      setText('progressText', `已输入 0 / ${digits}`);
    }, showMs);
  }

  /* ---------------- 输入 ---------------- */
  function pressDigit(d) {
    if (state !== 'input' || typed.length >= digits) return;
    typed += d;
    sfx.tap();
    renderDisplay();
    setText('progressText', `已输入 ${typed.length} / ${digits}`);
    if (typed.length >= digits) later(submit, 220);
  }

  function pressBack() {
    if (state !== 'input' || !typed.length) return;
    typed = typed.slice(0, -1);
    sfx.flip();
    renderDisplay();
    setText('progressText', `已输入 ${typed.length} / ${digits}`);
  }

  function submit() {
    if (state !== 'input' || typed.length < digits) return;
    if (typed === answer) roundCleared();
    else wrongAnswer();
  }

  function roundCleared() {
    state = 'between';
    clearedMax = Math.max(clearedMax, digits);
    roundsCleared++;
    sfx.win();
    tip(`通过！下一关 ${digits + 1} 位`);
    setText('progressText', '');
    hide('numPad');
    digits++;
    updateHud();
    later(newRound, BETWEEN_MS);
  }

  function wrongAnswer() {
    state = 'reveal';
    strikes++;
    sfx.miss();
    buzz(60);
    hide('numPad');
    renderDisplay();
    updateHud();
    setText('progressText', '');
    if (strikes >= MAX_STRIKES) {
      tip('三次失误，测试结束');
      later(gameOver, REVEAL_MS);
    } else {
      tip(`输错了！还剩 ${MAX_STRIKES - strikes} 次机会，同位数新数字`);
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

    modal(tracker.newRecord ? '🏆 新纪录！' : '🔢 测试结束', `
      <div>完整通过的最大位数</div>
      <div class="final-score"><span class="big">${score}</span><span class="unit">位数字</span></div>
      <div class="result-grade ${g.colorClass}">${g.label} · ${desc}</div>
      ${tracker.summary()}
      ${statsHtml('本局统计', [
        { label: '通过 / 总轮数', value: roundsCleared + ' / ' + rounds },
        { label: '失误', value: strikes + ' / ' + MAX_STRIKES, cls: 'best' },
      ])}
      <div class="modal-actions">
        <button class="btn btn-primary" type="button" onclick="restartNumber()">↻ 再来一局</button>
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
    digits = START_DIGITS;
    clearedMax = 0;
    strikes = 0;
    rounds = 0; roundsCleared = 0;
    hide('btnStart');
    show('btnRestart');
    sfx.press();
    newRound();
  }

  /* ---------------- 键盘 ---------------- */
  function buildPad() {
    const pad = el('numPad');
    if (!pad) return;
    pad.innerHTML = '';
    const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'back', '0', 'ok'];
    keys.forEach(k => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'num-key' + (k === 'back' || k === 'ok' ? ' num-key-fn' : '');
      b.textContent = k === 'back' ? '⌫' : k === 'ok' ? '确定' : k;
      b.dataset.key = k;
      pad.appendChild(b);
    });
    on(pad, 'click', e => {
      const b = e.target.closest('.num-key');
      if (!b) return;
      const k = b.dataset.key;
      if (k === 'back') pressBack();
      else if (k === 'ok') submit();
      else pressDigit(k);
    });
  }

  function bind() {
    buildPad();
    updateHud();
    renderDisplay();
    on('btnStart', 'click', start);
    on('btnRestart', 'click', start);
    on(document, 'keydown', e => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (state === 'input') {
        if (/^[0-9]$/.test(e.key)) { e.preventDefault(); pressDigit(e.key); }
        else if (e.key === 'Backspace') { e.preventDefault(); pressBack(); }
        else if (e.key === 'Enter') { e.preventDefault(); submit(); }
        return;
      }
      if (e.code === 'Space' && !e.repeat && (state === 'idle' || state === 'over')) {
        const overlay = el('modalOverlay');
        if (overlay && !overlay.classList.contains('hidden')) return;
        e.preventDefault();
        start();
      }
    });
    tip('点击「开始测试」，挑战你的数字广度');
  }

  global.restartNumber = start;

  if (document.readyState === 'loading') on(document, 'DOMContentLoaded', bind);
  else bind();
})(window);