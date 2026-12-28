(function () {
  var G = (window.G = window.G || {});
  var U = G.Util;
  var INK = '#070a12';

  var COMBO_WINDOW = 4.0;
  var SYNERGY_DEFS = [
    {
      id: 'superconduct',
      name: '超导麻痹',
      color: '#4ef2ff',
      check: function (c) { return c.chain > 0 && c.homing > 0; }
    },
    {
      id: 'chain_detonation',
      name: '链式殉爆',
      color: '#ff9a3d',
      check: function (c) { return c.blast > 0 && c.wisp > 0; }
    },
    {
      id: 'blood_frenzy',
      name: '嗜血狂暴',
      color: '#ff4d5e',
      check: function (c) { return (c.scythe > 0 || c.fang > 0) && c.glasses > 0; }
    },
    {
      id: 'void_salvo',
      name: '虚空弹幕',
      color: '#c46bff',
      check: function (c) { return c.missile > 0 && (c.shrimp > 0 || c.ring > 0); }
    }
  ];

  var COMBO_TIERS = [
    { min: 30, name: '失控', cls: 'tier-3', move: 1.12, fire: 1.10 },
    { min: 15, name: '狂热', cls: 'tier-2', move: 1.08, fire: 1.06 },
    { min: 5,  name: '热机', cls: 'tier-1', move: 1.04, fire: 1.00 },
    { min: 0,  name: '',     cls: 'tier-0', move: 1.00, fire: 1.00 }
  ];

  var st = {
    active: {},
    activeList: [],
    announced: {},
    combo: 0,
    comboTimer: 0,
    comboTier: 0,
    fx: []
  };

  var dom = {
    synHud: document.getElementById('synergy-hud'),
    synText: document.getElementById('synergy-hud-text'),
    comboHud: document.getElementById('combo-hud'),
    comboCount: document.getElementById('combo-count'),
    comboTier: document.getElementById('combo-tier'),
    comboFill: document.getElementById('combo-fill')
  };

  function pushFx(entry) {
    st.fx.push(entry);
    while (st.fx.length > 20) st.fx.shift();
  }

  function getTierObj(n) {
    for (var i = 0; i < COMBO_TIERS.length; i++) {
      if (n >= COMBO_TIERS[i].min) return COMBO_TIERS[i];
    }
    return COMBO_TIERS[COMBO_TIERS.length - 1];
  }

  function getTierIdx(n) {
    if (n >= 30) return 3;
    if (n >= 15) return 2;
    if (n >= 5) return 1;
    return 0;
  }

  function syncHud() {
    var showState = G.state === 'PLAYING' || G.state === 'INVENTORY' || G.state === 'FURNACE' || G.state === 'CORE_PICK';
    if (dom.synHud) {
      var showSyn = showState && st.activeList.length > 0;
      dom.synHud.classList.toggle('hidden', !showSyn);
      if (showSyn && dom.synText) {
        var names = [];
        for (var i = 0; i < st.activeList.length; i++) names.push(st.activeList[i].name);
        dom.synText.textContent = names.join(' · ');
      }
    }
    if (dom.comboHud) {
      var showCombo = G.state === 'PLAYING' && st.combo >= 2 && st.comboTimer > 0;
      dom.comboHud.classList.toggle('hidden', !showCombo);
      if (showCombo) {
        var tObj = getTierObj(st.combo);
        dom.comboHud.classList.remove('tier-0', 'tier-1', 'tier-2', 'tier-3');
        dom.comboHud.classList.add(tObj.cls);
        if (dom.comboCount) dom.comboCount.textContent = '×' + st.combo;
        if (dom.comboTier) {
          var bonusStr = tObj.name ? (tObj.name + ' +' + Math.round((tObj.move - 1) * 100) + '%速') : 'COMBO';
          dom.comboTier.textContent = bonusStr;
        }
        if (dom.comboFill) {
          dom.comboFill.style.width = (U.clamp(st.comboTimer / COMBO_WINDOW, 0, 1) * 100).toFixed(1) + '%';
        }
      }
    }
  }

  function recalc() {
    var inv = G.game && G.game.inventory;
    var counts = {};
    if (inv) {
      var all = (inv.combatMods || []).concat(inv.trinkets || []);
      for (var i = 0; i < all.length; i++) {
        if (all[i] && all[i].id) counts[all[i].id] = (counts[all[i].id] || 0) + 1;
      }
    }

    var nextMap = {};
    var nextList = [];
    for (var j = 0; j < SYNERGY_DEFS.length; j++) {
      var def = SYNERGY_DEFS[j];
      if (def.check(counts)) {
        nextMap[def.id] = true;
        nextList.push(def);
        if (!st.announced[def.id] && G.state === 'PLAYING') {
          st.announced[def.id] = true;
          var p = G.game && G.game.player;
          if (p) {
            pushFx({ kind: 'synActivate', x: p.x, y: p.y, r: 84, color: def.color, timer: 0.4, max: 0.4 });
            G.game.spawnParticles(p.x, p.y, def.color, 18, 250);
          }
          if (G.SFX) G.SFX.play('forge');
          if (G.game && G.game.spawnPlayerText) {
            G.game.spawnPlayerText('★ 构筑连携激活：' + def.name + ' ★', def.color, 16);
          }
        }
      }
    }
    st.active = nextMap;
    st.activeList = nextList;
    syncHud();
  }

  function onEnemyHit(enemy, dmg, bullet, isProc) {
    if (isProc || !st.active.superconduct || !enemy || enemy.dead) return;
    if (!(enemy.slowTimer > 0)) return;
    var now = (G.game && G.game.elapsed) || 0;
    if (enemy._scNext && now < enemy._scNext) return;
    enemy._scNext = now + 0.35;

    var bonusDmg = Math.max(8, Math.round((dmg || 16) * 0.30));
    enemy.slowTimer = Math.max(enemy.slowTimer || 0, 0.85);
    enemy.slowMult = Math.min(enemy.slowMult || 1, 0.35);
    pushFx({ kind: 'superconduct', x: enemy.x, y: enemy.y, r: (enemy.radius || 16) + 22, color: '#4ef2ff', timer: 0.22, max: 0.22 });
    if (G.game) G.game.spawnParticles(enemy.x, enemy.y, '#bff9ff', 5, 180);
    enemy.takeDamage(bonusDmg, bullet ? bullet.angle : 0, null, false, true);
  }

  function triggerAftershock(src, p) {
    var rad = 95;
    var dmg = Math.max(18, Math.round(((p && p.stats && p.stats.damage) || 24) * 0.85));
    pushFx({ kind: 'aftershock', x: src.x, y: src.y, r: rad, color: '#ff9a3d', timer: 0.28, max: 0.28 });
    if (G.game) G.game.spawnParticles(src.x, src.y, '#ffd86b', 10, 220);
    var hostiles = (G.getAllHostiles ? G.getAllHostiles() : ((G.game && G.game.enemies) || [])).slice();
    for (var i = 0; i < hostiles.length; i++) {
      var e = hostiles[i];
      if (!e || e.dead || e === src) continue;
      if (U.dist(src.x, src.y, e.x, e.y) <= rad + (e.radius || 0)) {
        e.takeDamage(dmg, Math.atan2(e.y - src.y, e.x - src.x), null, false, true);
      }
    }
  }

  function onEnemyKilled(enemy, bullet, isProc) {
    if (G.state !== 'PLAYING' || !enemy) return;
    var p = G.game && G.game.player;

    // 1. 连杀节奏更新
    st.combo += 1;
    st.comboTimer = COMBO_WINDOW;
    var nextTier = getTierIdx(st.combo);
    if (nextTier > st.comboTier) {
      st.comboTier = nextTier;
      var tObj = getTierObj(st.combo);
      if (G.SFX) G.SFX.play(nextTier >= 3 ? 'eventDone' : 'swap');
      if (G.game && G.game.spawnPlayerText) {
        G.game.spawnPlayerText('COMBO ×' + st.combo + ' · ' + tObj.name + '！', nextTier >= 3 ? '#ffd86b' : '#4ef2ff', 15);
      }
    }

    // 2. 嗜血狂暴连携（暴击击杀回盾/回血并减冲刺 CD）
    if (st.active.blood_frenzy && bullet && bullet.isCrit && p && p.hp > 0) {
      if (p.maxShield > 0 && p.shield < p.maxShield) {
        p.shield = Math.min(p.maxShield, p.shield + 6);
      } else if (p.hp < p.stats.maxHp) {
        p.hp = Math.min(p.stats.maxHp, p.hp + 4);
      }
      if (p.dashCooldown > 0) p.dashCooldown = Math.max(0, p.dashCooldown - 0.30);
    }

    // 3. 链式殉爆连携（严格受 _killChainDepth <= 3 保护）
    if (!isProc && st.active.chain_detonation && (G._killChainDepth || 0) < 3) {
      G._killChainDepth = (G._killChainDepth || 0) + 1;
      try {
        triggerAftershock(enemy, p);
      } finally {
        G._killChainDepth -= 1;
      }
    }

    syncHud();
  }

  function onMissileSalvo(player, baseAng) {
    if (!st.active.void_salvo || !player || !G.game || !G.Bullet) return;
    if (G.game.bullets.length >= 180) return;
    var ang = Number.isFinite(baseAng) ? baseAng : (player.aimAngle || 0);
    var b = new G.Bullet(
      player.x + Math.cos(ang) * (player.radius + 8),
      player.y + Math.sin(ang) * (player.radius + 8),
      ang,
      820,
      Math.max(16, Math.round((player.stats.damage || 24) * 0.75)),
      G.CFG.bullet.radius + 1.4,
      1.7,
      true,
      0
    );
    b.homing = 9.5;
    b.homingRange = 760;
    b.isProcBullet = true;
    b.isMissile = true;
    b.weaponKind = 'void';
    b.color = '#c46bff';
    G.game.bullets.push(b);
  }

  function onPlayerHpLost() {
    if (st.combo <= 0) return;
    st.combo = st.combo >= 10 ? Math.floor(st.combo * 0.5) : 0;
    if (st.combo === 0) st.comboTimer = 0;
    st.comboTier = getTierIdx(st.combo);
    syncHud();
  }

  function update(dt) {
    if (G.state !== 'PLAYING') return;
    if (st.comboTimer > 0) {
      st.comboTimer = Math.max(0, st.comboTimer - dt);
      if (st.comboTimer <= 0) {
        st.combo = 0;
        st.comboTier = 0;
      }
    }
    for (var i = st.fx.length - 1; i >= 0; i--) {
      st.fx[i].timer -= dt;
      if (st.fx[i].timer <= 0) st.fx.splice(i, 1);
    }
    syncHud();
  }

  function drawWorld(ctx) {
    if (!st.fx.length) return;
    for (var i = 0; i < st.fx.length; i++) {
      var fx = st.fx[i];
      var prog = 1 - U.clamp(fx.timer / Math.max(0.01, fx.max), 0, 1);
      var alpha = 1 - prog;
      var rad = fx.r * (0.28 + prog * 0.72);
      ctx.save();
      ctx.translate(fx.x, fx.y);
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = INK;
      ctx.lineWidth = fx.kind === 'aftershock' ? 6.5 : 4.5;
      ctx.beginPath();
      ctx.arc(0, 0, rad, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = fx.color || '#ffd86b';
      ctx.lineWidth = fx.kind === 'aftershock' ? 2.8 : 2.0;
      ctx.beginPath();
      ctx.arc(0, 0, rad, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  function reset() {
    st.active = {};
    st.activeList = [];
    st.announced = {};
    st.combo = 0;
    st.comboTimer = 0;
    st.comboTier = 0;
    st.fx = [];
    syncHud();
  }

  function onDeepDive() {
    st.combo = 0;
    st.comboTimer = 0;
    st.comboTier = 0;
    st.fx = [];
    recalc();
  }

  G.SynergyCombo = {
    reset: reset,
    onDeepDive: onDeepDive,
    recalc: recalc,
    onEnemyHit: onEnemyHit,
    onEnemyKilled: onEnemyKilled,
    onMissileSalvo: onMissileSalvo,
    onPlayerHpLost: onPlayerHpLost,
    update: update,
    drawWorld: drawWorld,
    syncHud: syncHud,
    getMoveMult: function () { return G.state === 'PLAYING' ? getTierObj(st.combo).move : 1.0; },
    getFireRateMult: function () { return G.state === 'PLAYING' ? getTierObj(st.combo).fire : 1.0; }
  };
})();
