/* =============================================================
 * 记忆力测试中心 memory-lab · 音效（audio）
 * WebAudio 轻量合成音效（纯代码合成，无任何音频素材）
 * 依赖 core：store / el / on
 * ============================================================= */
(function (global) {
  'use strict';
  const G = global.G;
  const { store, el, on } = G;

  const sfx = (function () {
    let ctx = null;
    let muted = store.get('muted', false) === true;
    let btn = null;

    function audio() {
      if (muted) return null;
      if (!ctx) {
        const AC = global.AudioContext || global.webkitAudioContext;
        if (!AC) return null;
        try { ctx = new AC(); } catch (_) { return null; }
      }
      if (ctx.state === 'suspended') { try { ctx.resume(); } catch (_) { /* 忽略 */ } }
      return ctx;
    }

    /** 单音：freq → to（可选滑音），指数衰减包络 */
    function tone(freq, dur, opt) {
      const o = opt || {};
      const c = audio();
      if (!c) return;
      try {
        const t0 = c.currentTime + (o.delay || 0);
        const osc = c.createOscillator();
        const g = c.createGain();
        osc.type = o.type || 'sine';
        osc.frequency.setValueAtTime(freq, t0);
        if (o.to) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.to), t0 + dur);
        const peak = Math.max(0.0002, o.gain == null ? 0.05 : o.gain);
        const atk = Math.min(o.attack == null ? 0.01 : o.attack, dur * 0.5);
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(peak, t0 + atk);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        osc.connect(g);
        g.connect(c.destination);
        osc.start(t0);
        osc.stop(t0 + dur + 0.03);
      } catch (_) { /* 忽略音频异常 */ }
    }

    function renderBtn() {
      if (!btn) return;
      btn.textContent = muted ? '🔇' : '🔊';
      btn.title = muted ? '音效已关闭（M）' : '音效已开启（M）';
      btn.setAttribute('aria-pressed', muted ? 'false' : 'true');
      btn.classList.toggle('is-muted', muted);
    }

    const api = {
      get muted() { return muted; },
      get supported() { return !!(global.AudioContext || global.webkitAudioContext); },
      /** 在首次用户手势里调用，解锁浏览器音频策略 */
      unlock() { audio(); },

      tone,

      /** 轻点 */
      tap() { tone(520, 0.055, { type: 'triangle', gain: 0.04, to: 620 }); },
      /** 按序点击：音高随进度爬升 */
      step(ratio) {
        const f = 440 + Math.round(Math.max(0, Math.min(1, ratio)) * 480);
        tone(f, 0.06, { type: 'triangle', gain: 0.045, to: f + 90 });
      },
      /** 开始 / 确认 */
      press() { tone(720, 0.075, { type: 'sine', gain: 0.055, to: 920 }); },
      /** 遮蔽翻牌 */
      flip() { tone(300, 0.07, { type: 'triangle', gain: 0.035, to: 210 }); },
      /** 倒计时式节拍 */
      tick() { tone(980, 0.03, { type: 'square', gain: 0.018 }); },
      /** 过关琶音 */
      win() {
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) =>
          tone(f, 0.24, { type: 'triangle', gain: 0.055, delay: i * 0.085 }));
      },
      /** 失败提示 */
      miss() { tone(220, 0.2, { type: 'sawtooth', gain: 0.028, to: 140 }); },
      /** 测试结束 */
      over() {
        [392, 329.63, 261.63].forEach((f, i) =>
          tone(f, 0.26, { type: 'triangle', gain: 0.045, delay: i * 0.13 }));
      },

      /** 按评级播放结算音 */
      grade(label) {
        const seq = {
          'SSS': [880, 987.77, 1108.73, 1318.51, 1567.98, 1760, 2093, 2637.02],
          'SS': [880, 987.77, 1108.73, 1318.51, 1567.98, 1760],
          'S+': [880, 1108.73, 1318.51, 1760],
          'S': [659.25, 783.99, 1046.5],
          'A': [523.25, 659.25, 783.99],
          'B': [440, 587.33],
          'C': [349.23, 392],
          'D': [196, 155.56],
        }[label];
        if (!seq) return;
        const slow = label === 'S+' || label === 'S' || label === 'SS' || label === 'SSS';
        const low = label === 'D';
        seq.forEach((f, i) => tone(f, slow ? 0.24 : 0.15, {
          type: low ? 'sawtooth' : 'triangle',
          gain: low ? 0.026 : 0.05,
          delay: i * (slow ? 0.085 : 0.06),
        }));
      },

      toggle() {
        muted = !muted;
        store.set('muted', muted);
        renderBtn();
        try { document.dispatchEvent(new CustomEvent('memorylab:mute', { detail: muted })); } catch (_) { /* 忽略 */ }
        return muted;
      },

      /** 在页面角落挂一个音效开关 */
      mountToggle() {
        if (el('soundToggle') || !document.body) return;
        btn = document.createElement('button');
        btn.id = 'soundToggle';
        btn.type = 'button';
        btn.className = 'sound-toggle';
        btn.setAttribute('aria-label', '开关音效');
        document.body.appendChild(btn);
        on(btn, 'click', () => {
          const m = api.toggle();
          if (!m) api.tap();
        });
        renderBtn();
      },
    };
    return api;
  })();

  G.sfx = sfx;
})(window);