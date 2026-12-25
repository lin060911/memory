/* =============================================================
 * 记忆力测试中心 memory-lab · 模式注册表（manifest）
 * 全站唯一的测试清单：首页卡片渲染、最佳成绩文案、清空本机记录都读这里。
 * 新增模式时只改这份清单（再写对应页面与脚本），首页无需改动。
 * soon: true 的模式显示为「敬请期待」，不可点击、不计入收录统计。
 * 依赖 core：store / el / on
 * ============================================================= */
(function (global) {
  'use strict';
  const G = global.G = global.G || {};

  /**
   * id：与存储键 best.<id> 对应
   * dir：模式页面目录（大写目录名）；soon 模式可省略
   * best：该模式在首页展示的最佳成绩记录（label + fmt；可多项）
   */
  const TESTS = [
    {
      id: 'chimp', dir: 'CHIMP', icon: '🐵', title: '黑猩猩测试',
      desc: '限时记住数字位置，隐藏后按序点回',
      best: [{ key: 'chimp', label: '最佳 ', fmt: v => v + ' 个数字' }],
    },
    {
      id: 'number', dir: 'NUMBER', icon: '🔢', title: '数字广度',
      desc: '闪现的数字串，凭记忆输入',
      best: [{ key: 'number', label: '最佳 ', fmt: v => v + ' 位' }],
    },
    {
      id: 'sequence', dir: 'SEQUENCE', icon: '🔁', title: '序列记忆',
      desc: '方块依次亮起，复现点亮顺序',
      best: [{ key: 'sequence', label: '最佳 ', fmt: v => v + ' 步' }],
    },
    {
      id: 'visual', dir: 'VISUAL', icon: '🧩', title: '视觉矩阵',
      desc: '记住闪现的方块位置，任意顺序点回',
      best: [{ key: 'visual', label: '最佳 ', fmt: v => v + ' 格' }],
    },
    {
      id: 'verbal', dir: 'VERBAL', icon: '📖', title: '词汇记忆',
      desc: '判断词语「见过 / 新词」',
      best: [{ key: 'verbal', label: '最佳 ', fmt: v => v + ' 词' }],
    },
    {
      id: 'match', dir: 'MATCH', icon: '🃏', title: '翻牌配对',
      desc: '翻牌找对子，清空整副牌面',
      best: [{ key: 'match', label: '最佳 ', fmt: v => v + ' 次翻牌' }],
    },
    {
      id: 'nback', dir: 'NBACK', icon: '⚙️', title: 'N-Back',
      desc: '当前项与 N 步之前相同就按键',
      best: [{ key: 'nback', label: '最佳 ', fmt: v => v + '-back' }],
    },
  ];

  /** 读取单个最佳成绩，缺失或损坏返回 null */
  function readBest(key) {
    const raw = G.store.get('best.' + key, null);
    const v = raw == null || raw === '' ? NaN : Number(raw);
    return Number.isFinite(v) ? v : null;
  }

  /** 一个模式的最佳成绩文案（无记录返回空串） */
  function bestText(test) {
    const parts = [];
    (test.best || []).forEach(entry => {
      const v = readBest(entry.key);
      if (v != null) parts.push(entry.label + entry.fmt(v));
    });
    return parts.join(' ');
  }

  /** 渲染首页卡片与「已收录最佳成绩 n / 可玩项数」；仅在存在 #navContainer 的页面执行 */
  function renderHome() {
    const box = G.el('navContainer');
    if (!box) return;
    box.innerHTML = TESTS.map(test => {
      if (test.soon) {
        return `<div class="nav-card is-off" aria-disabled="true">`
          + `<div class="nav-icon">${test.icon}</div>`
          + `<div class="nav-title">${test.title}</div>`
          + `<div class="nav-desc">${test.desc}</div>`
          + `<div class="nav-best is-empty">敬请期待</div>`
          + '</div>';
      }
      const text = bestText(test);
      return `<a class="nav-card" href="${test.dir}/index.html">`
        + `<div class="nav-icon">${test.icon}</div>`
        + `<div class="nav-title">${test.title}</div>`
        + `<div class="nav-desc">${test.desc}</div>`
        + `<div class="nav-best${text ? '' : ' is-empty'}" data-test="${test.id}">${text || '尚未挑战'}</div>`
        + '</a>';
    }).join('');

    const playable = TESTS.filter(t => !t.soon);
    const count = G.el('bestCount');
    if (count) count.textContent = playable.filter(t => bestText(t)).length;
    const total = G.el('totalCount');
    if (total) total.textContent = playable.length;

    const clearBtn = G.el('clearBtn');
    if (clearBtn && !clearBtn._bound) {
      clearBtn._bound = true;
      G.on(clearBtn, 'click', () => {
        if (!global.confirm('确定要清空保存在本机的所有最佳成绩吗？')) return;
        TESTS.forEach(test => (test.best || []).forEach(entry => G.store.remove('best.' + entry.key)));
        renderHome();
        clearBtn.textContent = '已清空 ✓';
        clearTimeout(clearBtn._t);
        clearBtn._t = setTimeout(() => { clearBtn.textContent = '清空本机记录'; }, 1600);
      });
    }
  }

  G.TESTS = TESTS;
  G.readBest = readBest;
  G.bestText = bestText;
  G.renderHome = renderHome;

  if (document.readyState === 'loading') G.on(document, 'DOMContentLoaded', renderHome);
  else renderHome();
})(window);