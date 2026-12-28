(function () {
  var G = (window.G = window.G || {});

  var MAX_ACTIVE = 3;

  var POOL = [
    {
      id: 'overdrive',
      name: '重力过载',
      en: 'GRAV-OVERDRIVE',
      accent: '#4ef2ff',
      buff: '玩家移速 +22% · 冲刺 CD -20%',
      risk: '敌方移速 +16%',
      reward: '撤离赏金 +25%',
      playerMove: 1.22,
      dashCd: 0.80,
      enemySpeed: 1.16,
      extractBonus: 0.25
    },
    {
      id: 'raider_rush',
      name: '黑市猎杀潮',
      en: 'BLACK-MARKET HUNT',
      accent: '#ff9a3d',
      buff: '立即空降 1 名高配 AI 掠夺者（必爆自选核心）',
      risk: '敌方伤害 +18%',
      reward: '撤离赏金 +30%',
      spawnRaider: true,
      enemyDmg: 1.18,
      extractBonus: 0.30
    },
    {
      id: 'glass_sector',
      name: '玻璃星域',
      en: 'SHATTER SECTOR',
      accent: '#ff4d5e',
      buff: '玩家全伤害 +30% · 每波首个精英/掠夺者额外掉 1 件战利品',
      risk: '敌方伤害 +30%',
      reward: '撤离赏金 +35%',
      playerDmg: 1.30,
      enemyDmg: 1.30,
      bonusEliteDrop: true,
      extractBonus: 0.35
    },
    {
      id: 'overcharge',
      name: '电磁超导',
      en: 'ARC OVERCHARGE',
      accent: '#ffd86b',
      buff: '玩家射速 +22% · 战术装置 [R] 充能 +35%',
      risk: '敌方血量 +25%',
      reward: '撤离赏金 +25%',
      playerFireRate: 1.22,
      tacticalCdRate: 1.35,
      enemyHp: 1.25,
      extractBonus: 0.25
    },
    {
      id: 'void_surge',
      name: '虚空狂潮',
      en: 'VOID SURGE',
      accent: '#c46bff',
      buff: '红装掉落率额外 ×1.35',
      risk: '刷怪节奏 +20% · 敌方血量 +25%',
      reward: '撤离赏金 +40%',
      redDrop: 1.35,
      spawnRate: 1.20,
      enemyHp: 1.25,
      extractBonus: 0.40
    }
  ];

  var st = {
    active: [],
    open: false,
    onChosen: null,
    onCancel: null,
    bonusDropWave: -1,
    bound: false
  };

  var dom = {};

  function cacheDom() {
    dom = {
      overlay: document.getElementById('protocol-overlay'),
      grid: document.getElementById('protocol-grid'),
      cancelBtn: document.getElementById('protocol-cancel'),
      hud: document.getElementById('protocol-hud'),
      hudText: document.getElementById('protocol-hud-text')
    };
  }

  function hasId(id) {
    for (var i = 0; i < st.active.length; i++) {
      if (st.active[i].id === id) return true;
    }
    return false;
  }

  function rollChoices() {
    var avail = [];
    for (var i = 0; i < POOL.length; i++) {
      if (!hasId(POOL[i].id)) avail.push(POOL[i]);
    }
    if (avail.length < 3) avail = POOL.slice();
    var out = [];
    var copy = avail.slice();
    while (out.length < 3 && copy.length > 0) {
      var idx = Math.floor(Math.random() * copy.length);
      out.push(copy.splice(idx, 1)[0]);
    }
    return out;
  }

  function prod(prop) {
    var v = 1.0;
    for (var i = 0; i < st.active.length; i++) {
      if (st.active[i][prop]) v *= st.active[i][prop];
    }
    return v;
  }

  function sum(prop) {
    var v = 0;
    for (var i = 0; i < st.active.length; i++) {
      if (st.active[i][prop]) v += st.active[i][prop];
    }
    return v;
  }

  function syncHud() {
    if (!dom.hud) return;
    var show = st.active.length > 0 && (G.state === 'PLAYING' || G.state === 'INVENTORY' || G.state === 'FURNACE' || G.state === 'CORE_PICK');
    dom.hud.classList.toggle('hidden', !show);
    if (!show || !dom.hudText) return;
    var names = [];
    for (var i = 0; i < st.active.length; i++) names.push(st.active[i].name);
    var bonusPct = Math.round(sum('extractBonus') * 100);
    dom.hudText.textContent = names.join(' · ') + ' (+' + bonusPct + '%赏金)';
  }

  function closeOverlay() {
    st.open = false;
    st.onChosen = null;
    st.onCancel = null;
    if (dom.overlay) dom.overlay.classList.add('hidden');
  }

  function applyProtocol(proto) {
    if (!proto) return;
    if (st.active.length < MAX_ACTIVE && !hasId(proto.id)) {
      st.active.push(proto);
    }
    if (G.SFX) G.SFX.play('shrine');
    syncHud();
  }

  function openPick(onChosen, onCancel) {
    cacheDom();
    if (!dom.overlay || !dom.grid || st.active.length >= MAX_ACTIVE) {
      if (onChosen) onChosen(null);
      return;
    }
    var choices = rollChoices();
    st.open = true;
    st.onChosen = onChosen || null;
    st.onCancel = onCancel || null;
    dom.grid.textContent = '';

    for (var i = 0; i < choices.length; i++) {
      var pr = choices[i];
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'protocol-card';
      btn.style.borderTopColor = pr.accent || '#ffd86b';

      var en = document.createElement('div');
      en.className = 'protocol-en';
      en.textContent = pr.en;

      var title = document.createElement('div');
      title.className = 'protocol-name';
      title.style.color = pr.accent || '#ffd86b';
      title.textContent = pr.name;

      var buff = document.createElement('div');
      buff.className = 'protocol-line is-buff';
      buff.textContent = '▲ ' + pr.buff;

      var risk = document.createElement('div');
      risk.className = 'protocol-line is-risk';
      risk.textContent = '▼ ' + pr.risk;

      var rew = document.createElement('div');
      rew.className = 'protocol-reward';
      rew.textContent = '★ ' + pr.reward;

      btn.appendChild(en);
      btn.appendChild(title);
      btn.appendChild(buff);
      btn.appendChild(risk);
      btn.appendChild(rew);

      (function (picked, el) {
        el.addEventListener('click', function (ev) {
          ev.currentTarget.blur();
          var cb = st.onChosen;
          closeOverlay();
          applyProtocol(picked);
          if (cb) cb(picked);
        });
      })(pr, btn);

      dom.grid.appendChild(btn);
    }

    dom.overlay.classList.remove('hidden');
  }

  function cancelPick() {
    if (!st.open) return false;
    var cb = st.onCancel;
    closeOverlay();
    if (cb) cb();
    return true;
  }

  function onEliteKilled(enemy) {
    if (!enemy || !st.active.length) return;
    var hasBonus = false;
    for (var i = 0; i < st.active.length; i++) {
      if (st.active[i].bonusEliteDrop) { hasBonus = true; break; }
    }
    if (!hasBonus) return;
    var wave = (G.game && G.game.wave) || 1;
    if (st.bonusDropWave === wave) return;
    st.bonusDropWave = wave;
    if (G.Items && G.Items.rollFromDropTable && G.Items.spawnDrop) {
      var extra = G.Items.rollFromDropTable('elite', { wave: wave });
      if (extra) {
        G.Items.spawnDrop(extra, enemy.x, enemy.y, Math.random() * Math.PI * 2, { isFreshLoot: true });
        if (G.game && G.game.spawnPlayerText) G.game.spawnPlayerText('玻璃星域协议：额外战利品掉落！', '#ff8a97', 15);
      }
    }
  }

  function init() {
    cacheDom();
    if (!st.bound) {
      st.bound = true;
      if (dom.cancelBtn) {
        dom.cancelBtn.addEventListener('click', function (ev) {
          ev.currentTarget.blur();
          cancelPick();
        });
      }
      window.addEventListener('keydown', function (ev) {
        if (ev.code === 'Escape' && !ev.repeat && st.open) {
          ev.preventDefault();
          cancelPick();
        }
      });
    }
    syncHud();
  }

  function reset() {
    st.active = [];
    st.bonusDropWave = -1;
    closeOverlay();
    syncHud();
  }

  G.Protocols = {
    init: init,
    reset: reset,
    openPick: openPick,
    cancelPick: cancelPick,
    isOpen: function () { return st.open; },
    syncHud: syncHud,
    onEliteKilled: onEliteKilled,
    getActiveCount: function () { return st.active.length; },
    getPlayerMoveMult: function () { return prod('playerMove'); },
    getPlayerFireRateMult: function () { return prod('playerFireRate'); },
    getPlayerDmgMult: function () { return prod('playerDmg'); },
    getDashCdMult: function () { return prod('dashCd'); },
    getTacticalCdRate: function () { return prod('tacticalCdRate'); },
    getEnemyHpMult: function () { return prod('enemyHp'); },
    getEnemyDmgMult: function () { return prod('enemyDmg'); },
    getEnemySpeedMult: function () { return prod('enemySpeed'); },
    getSpawnRateMult: function () { return prod('spawnRate'); },
    getRedDropMult: function () { return prod('redDrop'); },
    getExtractBonusRatio: function () { return sum('extractBonus'); }
  };
})();
