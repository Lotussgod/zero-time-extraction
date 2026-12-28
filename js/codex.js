(function () {
  var G = (window.G = window.G || {});

  var TIER_COLOR = { red: '#ff4d5e', green: '#4dff88', white: '#f2f6ff', purple: '#c46bff' };
  var TIER_LABEL = { red: '红核', green: '绿战术', white: '白基础', purple: '紫虚空' };

  var SYNERGIES = [
    { name: '超导麻痹', color: '#4ef2ff', pair: ['连锁雷霆 (红)', '追踪弹 (绿)'], desc: '命中减速敌人触发 +30% 电磁追伤与 0.85s 强减速至 0.35x（单目标 0.35s 冷却）' },
    { name: '链式殉爆', color: '#ff9a3d', pair: ['爆裂核心 (红)', '鬼火 (绿)'], desc: '击杀额外引爆 95px 金橙二次余震冲击环（85% 攻击力，防递归保护）' },
    { name: '嗜血狂暴', color: '#ff4d5e', pair: ['暴击眼镜 (白)', '收割者镰刀 / 吸血獠牙'], desc: '暴击击杀额外回复 6 护盾（无盾回 4 生命）并缩减 0.30s 冲刺 CD' },
    { name: '虚空弹幕', color: '#c46bff', pair: ['过载导弹 (红)', '等离子虾 / 奇点指环'], desc: '每次导弹齐射额外附带 1 枚紫金虚空追踪弹（受全场弹幕上限保护）' }
  ];

  var PROTOCOLS = [
    { name: '重力过载', color: '#4ef2ff', buff: '移速 +22% · 冲刺 CD -20%', risk: '敌方移速 +16%', reward: '撤离赏金 +25%' },
    { name: '黑市猎杀潮', color: '#ff9a3d', buff: '立即空降 1 名高配掠夺者', risk: '敌方伤害 +18%', reward: '撤离赏金 +30%' },
    { name: '玻璃星域', color: '#ff4d5e', buff: '全伤 +30% · 每波首精英额外掉落', risk: '敌方伤害 +30%', reward: '撤离赏金 +35%' },
    { name: '电磁超导', color: '#ffd86b', buff: '射速 +22% · 战术 [R] 充能 +35%', risk: '敌方血量 +25%', reward: '撤离赏金 +25%' },
    { name: '虚空狂潮', color: '#c46bff', buff: '红装掉率额外 ×1.35', risk: '刷怪 +20% · 敌血 +25%', reward: '撤离赏金 +40%' }
  ];

  var st = { open: false, tab: 'synergy', bound: false };
  var dom = {};

  function cacheDom() {
    dom = {
      btn: document.getElementById('lobby-codex-btn'),
      overlay: document.getElementById('codex-overlay'),
      tabs: document.getElementById('codex-tabs'),
      body: document.getElementById('codex-body'),
      closeBtn: document.getElementById('codex-close')
    };
  }

  function formatMoney(n) {
    return '¥' + Math.round(n || 0).toLocaleString('en-US');
  }

  function buildOwnedMap() {
    var owned = {};
    var save = G.Stash && G.Stash.getData ? G.Stash.getData() : null;
    if (!save) return owned;
    var lists = [save.stashMods || [], save.loadoutMods || [], save.stashTrinkets || [], save.loadoutTrinkets || []];
    for (var li = 0; li < lists.length; li++) {
      for (var i = 0; i < lists[li].length; i++) {
        if (lists[li][i] && lists[li][i].id) owned[lists[li][i].id] = (owned[lists[li][i].id] || 0) + 1;
      }
    }
    return owned;
  }

  function el(tag, cls, txt) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (txt != null) node.textContent = txt;
    return node;
  }

  function renderSynergyTab(container) {
    container.appendChild(el('div', 'codex-sec-title', '局内 4 大模组元素连携（凑齐即自动激活 · 零永久膨胀）'));
    var sGrid = el('div', 'codex-grid-2');
    for (var i = 0; i < SYNERGIES.length; i++) {
      var s = SYNERGIES[i];
      var card = el('div', 'codex-card');
      card.style.borderLeftColor = s.color;
      var head = el('div', 'codex-card-head');
      var nm = el('span', 'codex-card-name', s.name);
      nm.style.color = s.color;
      head.appendChild(nm);
      var pills = el('div', 'codex-pills');
      for (var pi = 0; pi < s.pair.length; pi++) pills.appendChild(el('span', 'codex-pill', s.pair[pi]));
      head.appendChild(pills);
      card.appendChild(head);
      card.appendChild(el('div', 'codex-card-desc', s.desc));
      sGrid.appendChild(card);
    }
    container.appendChild(sGrid);

    container.appendChild(el('div', 'codex-sec-title', '深潜三选一「战区异变协议」（单局最多叠加 3 项 · 叠加撤离赏金）'));
    var pGrid = el('div', 'codex-grid-3');
    for (var j = 0; j < PROTOCOLS.length; j++) {
      var pr = PROTOCOLS[j];
      var pCard = el('div', 'codex-card codex-proto');
      pCard.style.borderTopColor = pr.color;
      var pNm = el('div', 'codex-card-name', pr.name);
      pNm.style.color = pr.color;
      pCard.appendChild(pNm);
      pCard.appendChild(el('div', 'codex-proto-buff', '▲ ' + pr.buff));
      pCard.appendChild(el('div', 'codex-proto-risk', '▼ ' + pr.risk));
      pCard.appendChild(el('div', 'codex-proto-rew', '★ ' + pr.reward));
      pGrid.appendChild(pCard);
    }
    container.appendChild(pGrid);
  }

  function renderItemsTab(container) {
    var defs = (G.ItemDefs && G.ItemDefs.DEFS) || (G.Items && G.Items.DEFS) || {};
    var owned = buildOwnedMap();
    var groups = [
      { key: 'redMod', title: '红色引擎核心（1 槽 · 支持洗练与 +3 超频）', list: [] },
      { key: 'greenMod', title: '绿色战术模组（2 槽 · 局内可无限叠层）', list: [] },
      { key: 'whiteMod', title: '白色基础模组（2 槽 · 暴击溢出转爆伤）', list: [] },
      { key: 'trinket', title: '紫色虚空首饰（2 槽 · 负重 0）', list: [] },
      { key: 'valuable', title: '高价撤离变卖物（随难度提升局内估值）', list: [] }
    ];

    var keys = Object.keys(defs);
    for (var i = 0; i < keys.length; i++) {
      var d = defs[keys[i]];
      if (!d) continue;
      if (d.category === 'mod') {
        if (d.tier === 'red') groups[0].list.push(d);
        else if (d.tier === 'green') groups[1].list.push(d);
        else groups[2].list.push(d);
      } else if (d.category === 'trinket') {
        groups[3].list.push(d);
      } else if (d.category === 'valuable') {
        groups[4].list.push(d);
      }
    }

    for (var g = 0; g < groups.length; g++) {
      var grp = groups[g];
      if (!grp.list.length) continue;
      container.appendChild(el('div', 'codex-sec-title', grp.title));
      var grid = el('div', 'codex-grid-3');
      for (var k = 0; k < grp.list.length; k++) {
        var it = grp.list[k];
        var card = el('div', 'codex-card');
        card.style.borderLeftColor = TIER_COLOR[it.tier] || '#f2f6ff';
        var head = el('div', 'codex-card-head');
        if (G.ItemIcons && G.ItemIcons.createIconEl) {
          head.appendChild(G.ItemIcons.createIconEl(it, it.tier, 28));
        }
        var nm = el('span', 'codex-card-name', it.name);
        nm.style.color = TIER_COLOR[it.tier] || '#f2f6ff';
        head.appendChild(nm);
        if (G.ItemIcons && G.ItemIcons.getItemArch) {
          var archC = G.ItemIcons.getItemArch(it);
          var archTag = el('span', 'arch-pill', archC.short);
          archTag.style.color = archC.color;
          archTag.style.background = archC.bg;
          head.appendChild(archTag);
        }
        var ownCnt = owned[it.id] || 0;
        if (ownCnt > 0) {
          head.appendChild(el('span', 'codex-owned-badge', '持有 ×' + ownCnt));
        } else {
          head.appendChild(el('span', 'codex-tier-badge', TIER_LABEL[it.tier] || '物资'));
        }
        card.appendChild(head);
        card.appendChild(el('div', 'codex-card-desc', (G.ItemIcons ? ('[' + G.ItemIcons.getItemBrief(it) + '] ') : '') + (it.desc || '')));
        grid.appendChild(card);
      }
      container.appendChild(grid);
    }
  }

  function renderCareerTab(container) {
    var save = G.Stash && G.Stash.getData ? G.Stash.getData() : null;
    var car = (save && save.career) || { raids: 0, extractions: 0, totalEarnings: 0, bestWave: 0, bestKills: 0 };
    var rate = car.raids > 0 ? Math.round((car.extractions / car.raids) * 100) : 0;
    var stashCnt = save ? ((save.stashMods ? save.stashMods.length : 0) + (save.stashTrinkets ? save.stashTrinkets.length : 0) + (save.loadoutMods ? save.loadoutMods.length : 0) + (save.loadoutTrinkets ? save.loadoutTrinkets.length : 0)) : 0;

    container.appendChild(el('div', 'codex-sec-title', '战区生涯纪录（纯统计档案 · 零永久数值膨胀）'));
    var grid = el('div', 'codex-stat-grid');
    var stats = [
      ['累计突袭次数', String(car.raids || 0), '#e8f4ff'],
      ['成功撤离次数', String(car.extractions || 0), '#2ef5c8'],
      ['历史撤离率', rate + '%', '#4ef2ff'],
      ['累计撤离总收益', formatMoney(car.totalEarnings || 0), '#ffd86b'],
      ['单局最高波次', 'WAVE ' + (car.bestWave || 0), '#ff9a3d'],
      ['单局最高击杀', String(car.bestKills || 0), '#ff4d5e'],
      ['军械库现存装备', stashCnt + ' 件', '#c46bff'],
      ['当前现金余额', formatMoney((save && save.cash) || 0), '#ffd86b']
    ];
    for (var i = 0; i < stats.length; i++) {
      var box = el('div', 'codex-stat-box');
      box.appendChild(el('div', 'codex-stat-label', stats[i][0]));
      var v = el('div', 'codex-stat-val', stats[i][1]);
      v.style.color = stats[i][2];
      box.appendChild(v);
      grid.appendChild(box);
    }
    container.appendChild(grid);
  }

  function renderBeltTab(container) {
    var allDefs = (G.ItemDefs && G.ItemDefs.DEFS) || {};
    var m17Ids = [
      'overclock_mag', 'ceramic_plate', 'adrenaline_shot', 'shrapnel_core', 'flash_lens', 'smoke_vial',
      'cryo_core', 'holo_projector', 'phase_mantle', 'auto_turret', 'dim_stabilizer',
      'chrono_bell', 'midas_chalice', 'crimson_edict', 'singularity_orb',
      'blood_pact', 'eclipse_cloak'
    ];
    container.appendChild(el('div', 'codex-sec-title', 'M17 新增 17 件被动叠层肉鸽装备（6白 + 5绿 + 4红 + 2紫 · 支持★2/★3红晶共鸣）'));
    var grid = el('div', 'codex-grid-3');
    for (var i = 0; i < m17Ids.length; i++) {
      var d = allDefs[m17Ids[i]];
      if (!d) continue;
      var tierCol = (G.ItemDefs && G.ItemDefs.TIER && G.ItemDefs.TIER[d.tier]) ? G.ItemDefs.TIER[d.tier].color : '#f2f6ff';
      var card = el('div', 'codex-card');
      card.style.borderLeftColor = tierCol;
      var head = el('div', 'codex-card-head');
      var nm = el('span', 'codex-card-name', d.name);
      nm.style.color = tierCol;
      head.appendChild(nm);
      head.appendChild(el('span', 'codex-tier-badge', TIER_LABEL[d.tier] || '装备'));
      card.appendChild(head);
      card.appendChild(el('div', 'codex-card-desc', d.desc || ''));
      grid.appendChild(card);
    }
    container.appendChild(grid);
  }

  function renderBody() {
    if (!dom.body || !dom.tabs) return;
    var btns = dom.tabs.querySelectorAll('.codex-tab');
    for (var i = 0; i < btns.length; i++) {
      btns[i].classList.toggle('is-active', btns[i].getAttribute('data-tab') === st.tab);
    }
    dom.body.textContent = '';
    if (st.tab === 'items') renderItemsTab(dom.body);
    else if (st.tab === 'belt') renderBeltTab(dom.body);
    else if (st.tab === 'career') renderCareerTab(dom.body);
    else renderSynergyTab(dom.body);
  }

  function openModal() {
    if (G.state !== 'LOBBY' || !dom.overlay) return;
    if (G.Tactical && G.Tactical.closeLobbyModal) G.Tactical.closeLobbyModal();
    st.open = true;
    renderBody();
    dom.overlay.classList.remove('hidden');
  }

  function closeModal() {
    if (!dom.overlay) return;
    st.open = false;
    dom.overlay.classList.add('hidden');
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  }

  function init() {
    cacheDom();
    if (!st.bound) {
      st.bound = true;
      if (dom.btn) {
        dom.btn.addEventListener('click', function (ev) {
          ev.currentTarget.blur();
          openModal();
        });
      }
      if (dom.closeBtn) {
        dom.closeBtn.addEventListener('click', function (ev) {
          ev.currentTarget.blur();
          closeModal();
        });
      }
      if (dom.overlay) {
        dom.overlay.addEventListener('click', function (ev) {
          if (ev.target === dom.overlay) closeModal();
        });
      }
      if (dom.tabs) {
        dom.tabs.addEventListener('click', function (ev) {
          var t = ev.target;
          if (!t || !t.classList || !t.classList.contains('codex-tab')) return;
          t.blur();
          st.tab = t.getAttribute('data-tab') || 'synergy';
          renderBody();
        });
      }
      window.addEventListener('keydown', function (ev) {
        if (ev.code === 'Escape' && !ev.repeat && G.state === 'LOBBY' && st.open) {
          ev.preventDefault();
          closeModal();
        }
      });
    }
  }

  G.Codex = {
    init: init,
    openModal: openModal,
    closeModal: closeModal
  };
})();
