/* =============================================================
 * 记忆力测试中心 memory-lab · 界面反馈（ui）
 * 成绩追踪 / 提示 / 弹窗 / 评级 / 结果区清理
 * 依赖 core：el / show / hide / setText / setHTML / on / safeNum / store
 * ============================================================= */
(function (global) {
  'use strict';
  const G = global.G;
  const { el, show, hide, setText, setHTML, on, safeNum, store } = G;

  /* ---------------- 成绩追踪（单人模式：纪录 / 均值） ---------------- */
  /**
   * createTracker(key, { lowerIsBetter = false, format = v => String(v) })
   * 记忆类测试默认「越高越好」。
   * 返回 tracker：reset() / push(value) / summary() / best / avg
   */
  function createTracker(key, opts) {
    const o = opts || {};
    const lower = o.lowerIsBetter === true;
    const fmt = o.format || (v => String(v));
    const bestKey = 'best.' + key;
    const rawSaved = store.get(bestKey, null);
    const saved = (rawSaved !== null && rawSaved !== '' && Number.isFinite(Number(rawSaved))) ? Number(rawSaved) : null;
    const hadSaved = saved !== null;

    const t = {
      key,
      count: 0,
      sum: 0,
      last: null,
      best: saved,
      newRecord: false,
      format: fmt,
      reset() {
        t.count = 0; t.sum = 0; t.last = null; t.newRecord = false;
      },
      push(value) {
        const v = safeNum(value, 0);
        t.count++;
        t.sum += v;
        t.last = v;
        t.newRecord = false;
        const improved = t.best === null || (lower ? v < t.best : v > t.best);
        if (improved) {
          t.newRecord = !!(hadSaved || t.count > 1);
          t.best = v;
          store.set(bestKey, v);
        }
        return t;
      },
      get avg() { return t.count ? t.sum / t.count : 0; },
      summary() {
        const chips = [];
        if (t.newRecord) chips.push('<span class="meta-chip is-record">🏆 新纪录！</span>');
        if (t.best !== null && (t.count > 1 || hadSaved)) chips.push(`<span class="meta-chip">最佳 ${fmt(t.best)}</span>`);
        if (t.count > 1) chips.push(`<span class="meta-chip">本局均值 ${fmt(t.avg)}</span>`);
        return chips.length ? `<div class="meta-row">${chips.join('')}</div>` : '';
      },
    };
    return t;
  }

  /* ---------------- 提示 / 弹窗 ---------------- */
  const tip = t => setText('flowTip', t);
  let lastFocus = null;

  function modal(title, bodyHtml) {
    const overlay = el('modalOverlay');
    const titleEl = el('modalTitle');
    const bodyEl = el('modalBody');
    if (!overlay || !titleEl || !bodyEl) {
      if (global.alert) global.alert(String(title));
      return;
    }
    titleEl.textContent = title;
    bodyEl.innerHTML = bodyHtml || '';
    lastFocus = document.activeElement;
    overlay.classList.toggle('has-actions', !!bodyEl.querySelector('.modal-actions'));
    overlay.classList.remove('hidden');
    const btn = bodyEl.querySelector('button');
    if (btn) setTimeout(() => { try { btn.focus(); } catch (_) { /* 忽略 */ } }, 0);
  }

  function closeModal() {
    hide('modalOverlay');
    if (lastFocus && lastFocus.focus) { try { lastFocus.focus(); } catch (_) { /* 忽略 */ } }
    lastFocus = null;
  }

  function buzz(ms) {
    try { if (navigator.vibrate) navigator.vibrate(ms || 8); } catch (_) { /* 忽略 */ }
  }

  /* ---------------- 评级 ---------------- */
  /** table: [[上限, 标签, 颜色类], ...] 按升序匹配第一个 v <= 上限 */
  function grade(table, value) {
    const v = safeNum(value, Infinity);
    for (let i = 0; i < table.length; i++) {
      if (v <= table[i][0]) return { label: table[i][1], colorClass: table[i][2] };
    }
    const last = table[table.length - 1];
    return { label: last[1], colorClass: last[2] };
  }

  /* ---------------- 生命值渲染 ---------------- */
  /** 在指定容器里渲染 total 个生命点，前 lost 个置灰 */
  function renderLives(id, lost, total) {
    const box = el(id);
    if (!box) return;
    box.innerHTML = '';
    const n = total == null ? 3 : total;
    for (let i = 0; i < n; i++) {
      const d = document.createElement('span');
      d.className = 'life-dot' + (i < lost ? ' is-lost' : '');
      box.appendChild(d);
    }
  }

  /* ---------------- 结果区 ---------------- */
  /** 通用统计格子：items = [{label, value, cls}] */
  function statsHtml(title, items) {
    const cells = (items || []).map(it =>
      `<div class="stat-item"><div class="stat-label">${it.label}</div><div class="stat-value ${it.cls || ''}">${it.value}</div></div>`
    ).join('');
    return `<div class="stats-group"><div class="stats-group-title">${title}</div><div class="stats">${cells}</div></div>`;
  }

  function clearResult() {
    hide('resultContainer');
    setHTML('resultContainer', '');
    setText('feedbackText', '');
  }

  Object.assign(G, {
    createTracker, tip, modal, closeModal, buzz, grade, statsHtml, clearResult, renderLives,
  });
})(window);