/* js/law_cores.js — 减法 2.0：6 大质变法则核心 + 静止蓄能环 + 擦弹回血 + 折光弹反 + 碎晶多米诺
 * 严格红线：纯 ES5、零 shadowBlur、零 setTimeout/setInterval、零 performance.now、零 delete、ctx.save/restore 严格配对 */
(function () {
  'use strict';

  var G = (window.G = window.G || {});
  var U = G.Util;

  var MAX_CORES = 3;
  var FOCUS_TIME = 0.78;
  var RIFLEMAN_FOCUS_TIME = 0.60;

  var CORE_LIST = [
    { id: 'rift_pierce',    name: '裂隙穿刺', tag: '蓄能1.85x贯穿',  icon: '⚡', color: '#e11d48', desc: '静止锁焦后发射高伤贯穿裂隙弹，可穿透重盾！' },
    { id: 'crystal_domino', name: '碎晶多米诺', tag: '击杀5连爆晶',   icon: '✦', color: '#ff3654', desc: '击杀敌人向四周溅射 5 枚穿刺碎晶，清群连锁！' },
    { id: 'graze_siphon',   name: '擦弹续命', tag: '擦弹+5%血/刷冲', icon: '◈', color: '#0ea5e9', desc: '贴近敌弹擦身触发回血 +5% 并大幅返还冲刺冷却。' },
    { id: 'prism_parry',    name: '折光弹反', tag: '冲刺/射弹2.5x反', icon: '❖', color: '#f59e0b', desc: '冲刺穿弹或以弹打弹，将敌弹 2.5× 暴击反杀回去！' },
    { id: 'dim_stasis',     name: '维隙定格', tag: '切维冻弹+2x暴',  icon: '◫', color: '#38bdf8', desc: '切维瞬间冻结全场敌弹 0.65s，下一枪必暴 2.2×！' },
    { id: 'void_shark',     name: '黑区嗜血', tag: '黑区+28%速+45%伤', icon: '▲', color: '#be123c', desc: '身处坍缩黑区外域时移速 +28%、伤害 +45%！' }
  ];

  // 3 组双核隐藏连携（凑齐即刻质变）
  var SYNERGIES = [
    { id: 'prism_domino',    a: 'prism_parry',  b: 'crystal_domino', name: '折射碎晶', tag: '弹反即爆3枚追踪晶' },
    { id: 'crimson_phantom', a: 'void_shark',   b: 'graze_siphon',   name: '血影吞弹', tag: '黑区擦弹2x回血刷冲' },
    { id: 'rift_overclock',  a: 'rift_pierce',  b: 'dim_stasis',     name: '零时贯日', tag: '切维瞬满100%锁焦' }
  ];

  var CORE_MAP = {};
  for (var _ci = 0; _ci < CORE_LIST.length; _ci++) {
    CORE_MAP[CORE_LIST[_ci].id] = CORE_LIST[_ci];
  }

  var st = {
    owned: [],
    ownedMap: {},
    focusCharge: 0,
    focusHoldTimer: 0,
    focusWasLocked: false,
    focusLockFlash: 0,
    grazeCd: 0,
    dimStasisTimer: 0,
    dimStasisCrit: false,
    firstChestGranted: false,
    voidTrailCd: 0,
    clock: 0,
    hudSig: '',
    draftChoices: [],
    draftX: 1080,
    draftY: 1080
  };

  function hasSynergy(synId) {
    for (var i = 0; i < SYNERGIES.length; i++) {
      var sy = SYNERGIES[i];
      if (sy.id === synId) return !!(st.ownedMap[sy.a] && st.ownedMap[sy.b]);
    }
    return false;
  }

  function findMatchingSynergyFor(coreId) {
    for (var i = 0; i < SYNERGIES.length; i++) {
      var sy = SYNERGIES[i];
      if (sy.a === coreId && st.ownedMap[sy.b]) return sy;
      if (sy.b === coreId && st.ownedMap[sy.a]) return sy;
    }
    return null;
  }

  function reset() {
    st.owned.length = 0;
    st.ownedMap = {};
    st.focusCharge = 0;
    st.focusHoldTimer = 0;
    st.focusWasLocked = false;
    st.focusLockFlash = 0;
    st.grazeCd = 0;
    st.dimStasisTimer = 0;
    st.dimStasisCrit = false;
    st.firstChestGranted = false;
    st.voidTrailCd = 0;
    st.clock = 0;
    st.hudSig = '';
    syncHud();
  }

  function has(id) {
    return !!st.ownedMap[id];
  }

  function syncHud() {
    var wrap = document.getElementById('law-cores-hud');
    if (!wrap) return;
    var sig = st.owned.join(',');
    if (st.hudSig === sig && wrap.childNodes.length === MAX_CORES) return;
    st.hudSig = sig;
    wrap.textContent = '';
    for (var i = 0; i < MAX_CORES; i++) {
      var slot = document.createElement('div');
      var id = st.owned[i];
      if (id && CORE_MAP[id]) {
        var def = CORE_MAP[id];
        slot.className = 'law-core-pill is-filled';
        slot.style.borderLeftColor = def.color;
        slot.title = def.name + ' · ' + def.tag;
        var ico = document.createElement('span');
        ico.className = 'law-core-ico';
        ico.style.color = def.color;
        ico.textContent = def.icon;
        var nm = document.createElement('span');
        nm.className = 'law-core-name';
        nm.textContent = def.name;
        slot.appendChild(ico);
        slot.appendChild(nm);
      } else {
        slot.className = 'law-core-pill is-empty';
        slot.textContent = '法则槽 ' + (i + 1);
      }
      wrap.appendChild(slot);
    }
    for (var si = 0; si < SYNERGIES.length; si++) {
      var sy = SYNERGIES[si];
      if (st.ownedMap[sy.a] && st.ownedMap[sy.b]) {
        var sBadge = document.createElement('div');
        sBadge.className = 'law-core-pill is-synergy';
        sBadge.title = '双核连携 · ' + sy.name + '：' + sy.tag;
        sBadge.textContent = '★ ' + sy.name;
        wrap.appendChild(sBadge);
      }
    }
  }

  function acquireCoreById(id, wx, wy) {
    if (!id || !CORE_MAP[id] || st.ownedMap[id] || st.owned.length >= MAX_CORES) return null;
    var pick = CORE_MAP[id];
    var newSyn = findMatchingSynergyFor(id);
    st.owned.push(pick.id);
    st.ownedMap[pick.id] = true;
    syncHud();

    var game = G.game;
    var p = game && game.player;
    var px = wx != null ? wx : (p ? p.x : 1080);
    var py = wy != null ? wy : (p ? p.y : 1080);
    if (game) {
      if (game.spawnParticles) game.spawnParticles(px, py, pick.color, 20, 260);
      if (game.addShake) game.addShake(5.5);
      if (game.spawnPlayerText) {
        game.spawnPlayerText('★ 法则觉醒：' + pick.name + ' [' + pick.tag + ']', pick.color, 17);
        if (newSyn) game.spawnPlayerText('⚡ 双核连携激活【' + newSyn.name + '】' + newSyn.tag, '#f5c242', 18);
      }
    }
    if (G.JuiceVFX && G.JuiceVFX.spawnRing) {
      G.JuiceVFX.spawnRing(px, py, 10, 74, pick.color, 4.0, 0.34, true);
      if (newSyn && G.JuiceVFX.spawnComicImpact) G.JuiceVFX.spawnComicImpact(px, py - 24, 'SYNERGY!', '#f5c242', '#ff1e3c', 1.2);
    }
    if (G.SFX) G.SFX.play('decodeRedChord');
    return pick;
  }

  function grantRandomCore(wx, wy) {
    if (st.owned.length >= MAX_CORES) return null;
    var pool = [];
    for (var i = 0; i < CORE_LIST.length; i++) {
      if (!st.ownedMap[CORE_LIST[i].id]) pool.push(CORE_LIST[i]);
    }
    if (!pool.length) return null;
    var pick = pool[Math.floor(Math.random() * pool.length)];
    return acquireCoreById(pick.id, wx, wy);
  }

  function closeCoreDraft() {
    var ov = document.getElementById('law-pick-overlay');
    if (ov) ov.classList.add('hidden');
    st.draftChoices.length = 0;
    if (G.state === 'LAW_PICK') G.setState('PLAYING');
  }

  function chooseDraftIndex(idx) {
    if (G.state !== 'LAW_PICK' || !st.draftChoices.length) return false;
    var pick = st.draftChoices[idx];
    if (!pick) return false;
    var dx = st.draftX, dy = st.draftY;
    closeCoreDraft();
    acquireCoreById(pick.id, dx, dy);
    return true;
  }

  function openCoreDraft(wx, wy) {
    if (st.owned.length >= MAX_CORES) return false;
    var pool = [];
    for (var i = 0; i < CORE_LIST.length; i++) {
      if (!st.ownedMap[CORE_LIST[i].id]) pool.push(CORE_LIST[i]);
    }
    if (!pool.length) return false;
    var ov = document.getElementById('law-pick-overlay');
    var grid = document.getElementById('law-pick-grid');
    if (!ov || !grid) {
      grantRandomCore(wx, wy);
      return true;
    }
    // 洗牌抽取 3 张（优先保留可凑齐双核连携的高爽感卡）
    for (var s = pool.length - 1; s > 0; s--) {
      var r = Math.floor(Math.random() * (s + 1));
      var tmp = pool[s]; pool[s] = pool[r]; pool[r] = tmp;
    }
    st.draftChoices = pool.slice(0, Math.min(3, pool.length));
    st.draftX = wx != null ? wx : 1080;
    st.draftY = wy != null ? wy : 1080;

    grid.textContent = '';
    for (var ci = 0; ci < st.draftChoices.length; ci++) {
      (function (index, def) {
        var card = document.createElement('button');
        card.type = 'button';
        card.className = 'law-pick-card';
        card.style.borderTopColor = def.color;
        var syn = findMatchingSynergyFor(def.id);
        var keyBadge = document.createElement('span');
        keyBadge.className = 'law-pick-key';
        keyBadge.textContent = '[' + (index + 1) + ']';
        var ico = document.createElement('div');
        ico.className = 'law-pick-ico';
        ico.style.color = def.color;
        ico.textContent = def.icon;
        var nm = document.createElement('div');
        nm.className = 'law-pick-name';
        nm.textContent = def.name;
        var tg = document.createElement('div');
        tg.className = 'law-pick-tag';
        tg.style.color = def.color;
        tg.textContent = def.tag;
        var ds = document.createElement('div');
        ds.className = 'law-pick-desc';
        ds.textContent = def.desc || '';
        card.appendChild(keyBadge);
        card.appendChild(ico);
        card.appendChild(nm);
        card.appendChild(tg);
        card.appendChild(ds);
        if (syn) {
          var sb = document.createElement('div');
          sb.className = 'law-pick-syn';
          sb.textContent = '★ 激活连携【' + syn.name + '】· ' + syn.tag;
          card.appendChild(sb);
        }
        card.addEventListener('click', function () {
          chooseDraftIndex(index);
        });
        grid.appendChild(card);
      })(ci, st.draftChoices[ci]);
    }
    ov.classList.remove('hidden');
    if (G.SFX) G.SFX.play('uiOpen');
    G.setState('LAW_PICK');
    return true;
  }

  function onChestOpened(chest) {
    if (!chest) return;
    if (!st.firstChestGranted) {
      st.firstChestGranted = true;
      openCoreDraft(chest.x, chest.y);
      return;
    }
    if (st.owned.length < MAX_CORES) {
      var mutT = chest.mutTier || 0;
      var chance = mutT >= 2 ? 1.0 : (mutT === 1 ? 0.65 : 0.42);
      if (Math.random() < chance) {
        openCoreDraft(chest.x, chest.y);
      }
    }
  }

  function findReflectTarget(x, y) {
    var hostiles = G.getAllHostiles ? G.getAllHostiles() : (G.game && G.game.enemies) || [];
    var best = null, bestD = 720;
    for (var i = 0; i < hostiles.length; i++) {
      var e = hostiles[i];
      if (!e || e.dead) continue;
      var d = Math.hypot(e.x - x, e.y - y);
      if (d < bestD) { bestD = d; best = e; }
    }
    return best;
  }

  function reflectEnemyBullet(b, p) {
    if (!b || !p || b.isPlayer || b.dead) return;
    b.isPlayer = true;
    b.fromBoss = false;
    b.hitSet = {};
    b.isCrit = true;
    b.isParried = true;
    b.pierceLeft = 1;
    b.damage = Math.max(36, Math.round((p.stats ? p.stats.damage : 24) * 2.5));
    var spd = Math.max(820, (b.speed || 380) * 2.4);
    var tgt = findReflectTarget(b.x, b.y);
    var ang = tgt ? Math.atan2(tgt.y - b.y, tgt.x - b.x) : (Math.atan2(-b.vy, -b.vx));
    b.angle = ang;
    b.speed = spd;
    b.vx = Math.cos(ang) * spd;
    b.vy = Math.sin(ang) * spd;
    b.life = 1.25;
    b.radius = Math.max(6.5, b.radius || 6);
    if (G.game) {
      if (G.game.spawnParticles) G.game.spawnParticles(b.x, b.y, '#fbbf24', 10, 210);
      if (G.game.spawnText) G.game.spawnText(b.x, b.y - 16, '折光弹反!', '#fbbf24', 15);
      if (G.game.addHitstop) G.game.addHitstop(0.025);
    }
    if (G.JuiceVFX && G.JuiceVFX.spawnRing) G.JuiceVFX.spawnRing(b.x, b.y, 6, 44, '#fbbf24', 3.4, 0.22, true);
    // 双核连携【折射碎晶】：弹反成功即向周围溅射 3 枚追踪碎晶！
    if (hasSynergy('prism_domino') && G.Bullet && G.game && G.game.bullets) {
      var sDmg = Math.max(18, Math.round((p.stats ? p.stats.damage : 24) * 1.1));
      for (var si = 0; si < 3; si++) {
        var sa = ang + (si - 1) * 0.42;
        var sd = new G.Bullet(b.x, b.y, sa, 780, sDmg, 4.8, 0.72, true, 0);
        sd.isProcBullet = true;
        sd.homing = 4.2;
        sd.homingRange = 460;
        G.game.bullets.push(sd);
      }
    }
    if (G.SFX) G.SFX.play('grazeParry');
  }

  function update(dt, rawDt, input) {
    if (G.state !== 'PLAYING' || !G.game || !G.game.player) return;
    var p = G.game.player;
    var rdt = rawDt > 0 ? rawDt : dt;
    st.clock += rdt;
    if (st.grazeCd > 0) st.grazeCd = Math.max(0, st.grazeCd - rdt);
    if (st.dimStasisTimer > 0) st.dimStasisTimer = Math.max(0, st.dimStasisTimer - rdt);
    if (st.voidTrailCd > 0) st.voidTrailCd = Math.max(0, st.voidTrailCd - rdt);
    if (st.focusLockFlash > 0) st.focusLockFlash = Math.max(0, st.focusLockFlash - rdt);

    // 1. 静狙锁焦蓄能环：枪兵站定松键 0.60s 光学锁焦（其余干员 0.78s），蓄满叮声+准星卡扣闪光
    var moving = !!(input && (input.up || input.down || input.left || input.right));
    var firing = !!(input && input.isFiring);
    var dashing = p.dashTimer > 0;
    var needTime = (p.heroId === 'rifleman') ? RIFLEMAN_FOCUS_TIME : FOCUS_TIME;
    if (!moving && !firing && !dashing) {
      st.focusCharge = Math.min(1, st.focusCharge + rdt / needTime);
      if (st.focusCharge >= 1) {
        st.focusHoldTimer = 0.48;
        if (!st.focusWasLocked) {
          st.focusWasLocked = true;
          st.focusLockFlash = 0.22;
          if (G.SFX) G.SFX.play('focusLock');
        }
      }
    } else if (st.focusHoldTimer > 0 && !firing) {
      st.focusHoldTimer = Math.max(0, st.focusHoldTimer - rdt);
    } else {
      st.focusCharge = Math.max(0, st.focusCharge - rdt * 3.2);
      if (st.focusCharge < 0.85) st.focusWasLocked = false;
    }

    // 2. 黑区嗜血视觉尾迹
    if (has('void_shark') && G.DimCollapse && G.DimCollapse.isPlayerOutside && G.DimCollapse.isPlayerOutside()) {
      if (st.voidTrailCd <= 0 && (moving || dashing)) {
        st.voidTrailCd = 0.08;
        if (G.game.spawnParticles) G.game.spawnParticles(p.x, p.y, '#e11d48', 2, 70);
      }
    }

    // 3. 擦弹续命 & 折光弹反 & 维隙定格敌弹冻结
    var bullets = G.game.bullets;
    if (!bullets || !bullets.length) return;
    var hasParry = has('prism_parry');
    var hasGraze = has('graze_siphon');
    var in2D = !!(G.DimCinema && G.DimCinema.isIn2DMode && G.DimCinema.isIn2DMode());
    var parryR = (p.radius || 16) + 22;
    var grazeR = (p.radius || 16) + (hasGraze ? 34 : 26);

    for (var i = 0; i < bullets.length; i++) {
      var b = bullets[i];
      if (!b || b.dead || b.isPlayer) continue;

      // 维隙定格：切维后 0.65s 内所有敌弹悬停定格
      if (st.dimStasisTimer > 0) {
        b.x -= b.vx * dt;
        b.y -= b.vy * dt;
        if (b.is2DBullet && b.vz) b.z -= b.vz * dt;
        continue;
      }

      var dist = in2D
        ? Math.hypot(b.x - p.x, (b.z || 0) - (p.z || 0))
        : Math.hypot(b.x - p.x, b.y - p.y);

      // 折光弹反（冲刺穿弹直接弹反）
      if (hasParry && dashing && dist <= parryR + (b.radius || 6)) {
        reflectEnemyBullet(b, p);
        continue;
      }

      // 擦弹检测（移动或冲刺贴近敌弹）
      if (!b._grazed && (moving || dashing) && dist <= grazeR + (b.radius || 6) && dist > (p.radius || 16) + (b.radius || 6) - 2) {
        b._grazed = true;
        if (st.grazeCd <= 0) {
          st.grazeCd = 0.24;
          var inBlackNow = !!(G.DimCollapse && G.DimCollapse.isPlayerOutside && G.DimCollapse.isPlayerOutside());
          var hasBloodPhantom = inBlackNow && hasSynergy('crimson_phantom');
          var dashRefund = hasBloodPhantom ? 0.65 : (hasGraze ? 0.45 : 0.20);
          if (p.dashCooldown > 0) p.dashCooldown = Math.max(0, p.dashCooldown - (G.CFG.dash.cooldown || 1.05) * dashRefund);
          if (hasGraze || p.heroId === 'archer') {
            var healPct = hasBloodPhantom ? 0.10 : (hasGraze ? 0.05 : 0.025);
            var maxHp = (p.stats && p.stats.maxHp) || 100;
            var healAmt = maxHp * healPct;
            var prev = p.hp;
            p.hp = Math.min(maxHp, p.hp + healAmt);
            if (G.game.spawnText) {
              var hTxt = p.hp > prev ? ((hasBloodPhantom ? '血影吞弹 +' : '擦弹 +') + Math.round(healPct * 100) + '%血') : '擦弹 · 刷冲!';
              G.game.spawnText(p.x, p.y - 30, hTxt, hasBloodPhantom ? '#ff4d67' : '#38bdf8', 14);
            }
          } else if (G.game.spawnText) {
            G.game.spawnText(p.x, p.y - 26, 'GRAZE!', '#38bdf8', 12);
          }
          if (G.JuiceVFX && G.JuiceVFX.spawnRing) G.JuiceVFX.spawnRing(p.x, p.y, 12, 38, '#38bdf8', 2.4, 0.18, false);
          if (G.SFX) G.SFX.play('pickup');
        }
      }
    }

    // 折光弹反（开火命中敌弹也能将其弹反回敌方！）
    if (hasParry) {
      for (var pi = 0; pi < bullets.length; pi++) {
        var pb = bullets[pi];
        if (!pb || pb.dead || !pb.isPlayer || pb.isParried) continue;
        for (var ei = 0; ei < bullets.length; ei++) {
          var eb = bullets[ei];
          if (!eb || eb.dead || eb.isPlayer) continue;
          if (Math.hypot(pb.x - eb.x, pb.y - eb.y) <= (pb.radius || 5) + (eb.radius || 6) + 8) {
            reflectEnemyBullet(eb, p);
            break;
          }
        }
      }
    }
  }

  function onPlayerFire(player, spawnedBullets) {
    if (!player || !spawnedBullets || !spawnedBullets.length) return;
    var charge = st.focusCharge;
    var focusReady = charge >= 0.99;
    var dimReady = !!st.dimStasisCrit;
    var isRifleman = player.heroId === 'rifleman';

    // 枪兵短暂停顿单点（0.25~0.59s）也给予渐进暴击率加成，形成清晰“点射高爆 vs 连射压制”手感分工
    if (!focusReady && !dimReady) {
      if (isRifleman && charge >= 0.42) {
        var bonusCrit = (charge - 0.35) * 0.72; // 约 +5% ~ +45% 额外暴击率
        st.focusCharge = 0;
        st.focusWasLocked = false;
        for (var ri = 0; ri < spawnedBullets.length; ri++) {
          var rb = spawnedBullets[ri];
          if (rb && !rb.isCrit && Math.random() < bonusCrit) {
            rb.isCrit = true;
            rb.damage *= 1.55;
            rb.radius = Math.max(rb.radius || 4.5, 5.5);
          }
        }
      } else {
        st.focusCharge = 0;
        st.focusWasLocked = false;
      }
      return;
    }

    st.focusCharge = 0;
    st.focusHoldTimer = 0;
    st.focusWasLocked = false;
    st.focusLockFlash = 0;
    st.dimStasisCrit = false;

    var hasRift = has('rift_pierce');
    var baseMult = dimReady ? 2.2 : (hasRift ? (isRifleman ? 4.2 : 2.3) : (isRifleman ? 3.2 : 1.5));
    var extraPierce = (hasRift && focusReady) ? 5 : (dimReady ? 2 : (isRifleman ? 2 : 1));

    for (var i = 0; i < spawnedBullets.length; i++) {
      var b = spawnedBullets[i];
      if (!b) continue;
      // 若本身已触发自然暴击则叠加 1.45x（约等同比），否则直接应用完整锁焦必爆倍率
      b.damage *= b.isCrit ? (isRifleman ? 1.6 : 1.25) : baseMult;
      b.isCrit = true;
      b.isFocusShot = true;
      b.pierceLeft = (b.pierceLeft || 0) + extraPierce;
      b.radius = Math.max(b.radius || 4.5, (hasRift || dimReady || isRifleman) ? 6.8 : 5.6);
      if (hasRift || dimReady || isRifleman) {
        b.speed *= 1.32;
        b.vx *= 1.32;
        b.vy *= 1.32;
        b.isRiftShot = true;
      }
    }

    var ang = spawnedBullets[0].angle || player.aimAngle || 0;
    if (hasRift || dimReady) {
      if (G.Scene && G.Scene.stainTrail) {
        G.Scene.stainTrail(
          player.x, player.y,
          player.x + Math.cos(ang) * 260, player.y + Math.sin(ang) * 260,
          8.5, 'rgba(225, 29, 72, 0.72)', (player.shotIdSeq || 1) + 700000, 2.8
        );
      }
      if (G.game && G.game.addShake) G.game.addShake(4.2);
      if (G.SFX) G.SFX.play('crit');
    } else if (isRifleman) {
      if (G.JuiceVFX && G.JuiceVFX.spawnSlash) {
        G.JuiceVFX.spawnSlash(player.x + Math.cos(ang) * 22, player.y + Math.sin(ang) * 22, ang, 38, 6, '#fbbf24', 0.14);
      }
      if (G.game && G.game.addShake) G.game.addShake(2.6);
      if (G.SFX) G.SFX.play('crit');
    }
  }

  function onEnemyKilled(enemy, bullet) {
    if (!enemy || !G.game || !G.game.player) return;
    var p = G.game.player;
    // 枪兵专属生存续航：锁焦精准击杀回 +2.5% 生命并返还 45% 冲刺 CD
    if (p.heroId === 'rifleman' && bullet && bullet.isFocusShot && !bullet._focusKillPaid) {
      bullet._focusKillPaid = true;
      var maxHp = (p.stats && p.stats.maxHp) || 100;
      p.hp = Math.min(maxHp, p.hp + maxHp * 0.025);
      if (p.dashCooldown > 0) p.dashCooldown = Math.max(0, p.dashCooldown - (G.CFG.dash.cooldown || 1.05) * 0.45);
      if (G.game.spawnText) G.game.spawnText(p.x, p.y - 34, '锁焦回能 +2.5%血', '#ffe46b', 13);
    }
    if (!has('crystal_domino') || !G.Bullet) return;
    var dartDmg = Math.max(10, Math.round((p.stats ? p.stats.damage : 24) * 0.65));
    var baseAng = Math.random() * Math.PI * 2;
    var in2D = !!(G.DimCinema && G.DimCinema.isIn2DMode && G.DimCinema.isIn2DMode());
    for (var i = 0; i < 5; i++) {
      var a = baseAng + (Math.PI * 2 * i) / 5;
      var dart = new G.Bullet(enemy.x, enemy.y, a, 760, dartDmg, 4.6, 0.55, true, 0);
      dart.isProcBullet = true;
      dart.isCrit = false;
      dart.pierceLeft = 1;
      dart.hitSet[enemy.uid] = true;
      if (in2D) {
        dart.is2DBullet = true;
        dart.z = enemy.z || 10;
        dart.prevZ = dart.z;
        dart.vx = Math.cos(a) * 760;
        dart.vy = 0;
        dart.vz = -Math.sin(a) * 760;
      }
      G.game.bullets.push(dart);
    }
  }

  function onDimSwitch() {
    if (!has('dim_stasis')) return;
    st.dimStasisTimer = 0.65;
    st.dimStasisCrit = true;
    // 双核连携【零时贯日】：切维瞬间直接充满 100% 锁焦蓄能，下一枪无缝贯穿狙击！
    if (hasSynergy('rift_overclock')) {
      st.focusCharge = 1.0;
      st.focusHoldTimer = 0.85;
      st.focusWasLocked = true;
      st.focusLockFlash = 0.24;
    }
    var p = G.game && G.game.player;
    if (p) {
      if (G.JuiceVFX && G.JuiceVFX.spawnRing) G.JuiceVFX.spawnRing(p.x, p.y, 16, 150, '#38bdf8', 3.6, 0.34, true);
      if (G.game && G.game.spawnPlayerText) {
        G.game.spawnPlayerText(hasSynergy('rift_overclock') ? '★ 零时贯日 · 切维冻弹 + 100% 贯穿锁焦!' : '维隙定格 · 敌弹冻结 + 下枪 2x 暴击!', '#38bdf8', 15);
      }
    }
  }

  function getMoveMult() {
    if (has('void_shark') && G.DimCollapse && G.DimCollapse.isPlayerOutside && G.DimCollapse.isPlayerOutside()) {
      return 1.28;
    }
    return 1.0;
  }

  function getDamageMult() {
    if (has('void_shark') && G.DimCollapse && G.DimCollapse.isPlayerOutside && G.DimCollapse.isPlayerOutside()) {
      return 1.45;
    }
    return 1.0;
  }

  function drawCrosshairRing(ctx, mx, my) {
    if (G.state !== 'PLAYING') return;
    var frac = st.dimStasisCrit ? 1 : st.focusCharge;
    if (frac <= 0.08) return;
    var ready = frac >= 0.99;
    var col = st.dimStasisCrit ? '#38bdf8' : (has('rift_pierce') ? '#e11d48' : '#f59e0b');
    var flash = st.focusLockFlash > 0 ? (st.focusLockFlash / 0.22) : 0;
    var rad = ready ? (14.5 + Math.sin(st.clock * 14) * 1.1 + flash * 5) : (23 - frac * 7.5);
    ctx.save();
    ctx.strokeStyle = col;
    ctx.lineWidth = ready ? (2.4 + flash * 1.4) : 1.7;
    ctx.globalAlpha = ready ? 0.95 : 0.65;
    ctx.beginPath();
    ctx.arc(mx, my, rad, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * frac);
    ctx.stroke();

    // 锁焦完成瞬间：四角光学卡扣收束 + 锁焦光点
    if (ready) {
      var tickIn = 11.5 - flash * 2;
      var tickOut = 18.5 + flash * 6;
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      for (var k = 0; k < 4; k++) {
        var a = Math.PI * 0.25 + k * Math.PI * 0.5;
        var ca = Math.cos(a), sa = Math.sin(a);
        ctx.moveTo(mx + ca * tickIn, my + sa * tickIn);
        ctx.lineTo(mx + ca * tickOut, my + sa * tickOut);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  G.LawCores = {
    CORE_LIST: CORE_LIST,
    reset: reset,
    has: has,
    hasSynergy: hasSynergy,
    grantRandomCore: grantRandomCore,
    openCoreDraft: openCoreDraft,
    chooseDraftIndex: chooseDraftIndex,
    closeCoreDraft: closeCoreDraft,
    onChestOpened: onChestOpened,
    onPlayerFire: onPlayerFire,
    onEnemyKilled: onEnemyKilled,
    onDimSwitch: onDimSwitch,
    update: update,
    syncHud: syncHud,
    getMoveMult: getMoveMult,
    getDamageMult: getDamageMult,
    getOwned: function () { return st.owned; },
    isDimStasisActive: function () { return st.dimStasisTimer > 0; },
    drawCrosshairRing: drawCrosshairRing
  };
})();
