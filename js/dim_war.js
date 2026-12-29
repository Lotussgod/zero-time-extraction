(function () {
  var G = (window.G = window.G || {});
  var U = G.Util;
  var INK = '#0A0D12';

  var SWITCH_CD = 2.0, SENTRY_CD_MULT = 0.70, GRAVITY = 980, JUMP_VZ = 340;
  var RAIL_HALF_LEN = 340, RAIL_HALF_W = 30, MIN_ENTRY_DIST = 140;
  var PULL_DUR = 0.22, ENTRY_INVULN = 0.35;
  var GRAZE_DUR = 0.26, GRAZE_INVULN = 0.28, GRAZE_EXIT_INVULN = 0.35, GRAZE_CD = 0.55;
  var AI_APPROACH = 0.45, AI_TELEGRAPH = 0.55, AI_CHARGE = 0.42, AI_RECOVER = 0.75, AI_STUNNED = 0.90;
  var DUEL_EXIT_DELAY = 0.30, SNIPER_LOCK_TIME = 0.35;
  var SWITCH_FX_DUR = 0.32, UNLOCK_FX_DUR = 0.85, SLASH_FX_DUR = 0.30, CALLOUT_DUR = 0.75;
  var AFTERIMAGE_CAP = 16, CHAIN_SEGS = 10;

  var COUNTER_TABLE = {
    '2.5D': { '3D': 1.35, '1D': 1.0, '2.5D': 1.0 },
    '1D': { '2.5D': 1.40, '3D': 1.0, '1D': 1.0 },
    '3D': { '1D': 1.35, '2.5D': 1.0, '3D': 1.0 }
  };

  var DIM_META = {
    '3D': { label: '3D 俯视', color: '#ffae34', hint: '克制 1D(1.35x) · 俯视战术透视', cls: 'dim-3d', zoom: 1.12 },
    '2.5D': { label: '2D 横版', color: '#4ef2ff', hint: '克制 3D(1.35x) · 二段跳/下砸/翻滚', cls: 'dim-25', zoom: 1.0 },
    '1D': { label: '1D 斗牛', color: '#ff4d67', hint: '全图1D极坍缩 · 擦身弹反 · 回3D停止', cls: 'dim-1d', zoom: 1.06 }
  };

  // Pre-allocated fixed object pools & scratch buffers (zero hot-path allocations)
  var _visRect = { minX: 0, maxX: 0, minY: 0, maxY: 0 };
  var _railBounds = { minS: -260, maxS: 260 };
  var _bestScan = { ent: null, tier: 0, dist: Infinity };
  var _switchFx = { active: false, dim: '2.5D', timer: 0, maxTimer: SWITCH_FX_DUR, x: 0, y: 0 };
  var _unlockFx = { active: false, timer: 0, maxTimer: UNLOCK_FX_DUR };
  var _slashFx = { active: false, x: 0, y: 0, timer: 0, maxTimer: SLASH_FX_DUR, angle: 0 };
  var _lockCallout = { active: false, text: '', color: '#ffd166', x: 0, y: 0, timer: 0, maxTimer: CALLOUT_DUR };
  var _afterimagePool = [];
  for (var _ai = 0; _ai < AFTERIMAGE_CAP; _ai++) {
    _afterimagePool.push({ active: false, x: 0, y: 0, r: 16, color: '#7A3CFF', stroke: INK, life: 0, maxLife: 0.25 });
  }
  var _chainX = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  var _chainY = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  var _duelObj = {
    target: null, ox: 0, oy: 0, ux: 1, uy: 0, minS: -260, maxS: 260,
    playerS: 0, targetS: 160, targetEndS: 160, pullStartX: 0, pullStartY: 0,
    pullTimer: 0, pullGhostMask: 0, chargeGhostTimer: 0,
    aiState: 'APPROACH', aiTimer: AI_APPROACH, chargeDir: 1,
    pattern: 'single', feintPending: false, chargeSpeedMult: 1.0, patternStep: 0,
    exitDelay: -1, forceTimer: 0, freezeOthers: false, isBossCrimson: false, tickPhase: 0
  };
  var _coverSavedBullets = [];
  var _coverSavedDead = [];

  var st = {
    dim: '3D', switchCd: 0, ultCharge: 0, ultFxTimer: 0, duelUnlocked: false, duel: null,
    grazeTimer: 0, grazeInvuln: 0, grazeExitInvuln: 0, entryInvuln: 0,
    grazeCd: 0, grazeDir: 1, grazeSpeed: 780, dashGrazed: false, counterReady: false, dimHudBound: false,
    surgeTimer: 0, surgeKind: '', wheelDebounce: 0
  };
  var dom = {};

  function cacheDom() {
    dom = {
      root: document.getElementById('dim-hud'), state: document.getElementById('dim-hud-state'),
      counter: document.getElementById('dim-hud-counter'), cdFill: document.getElementById('dim-cd-fill'),
      ultRow: document.getElementById('dim-ult-row'), ultText: document.getElementById('dim-ult-text'),
      ultFill: document.getElementById('dim-ult-fill'), k3d: document.getElementById('dim-key-3d'),
      k25d: document.getElementById('dim-key-25d'), k1d: document.getElementById('dim-key-1d'),
      lock1d: document.getElementById('dim-lock-1d')
    };
    if (!st.dimHudBound) {
      if (dom.k3d) dom.k3d.addEventListener('click', function () { switchDim('3D'); });
      if (dom.k25d) dom.k25d.addEventListener('click', function () { switchDim('2.5D'); });
      if (dom.k1d) dom.k1d.addEventListener('click', function () { switchDim('1D'); });
    }
    st.dimHudBound = true;
  }

  function isFinitePos(x, y) { return isFinite(x) && isFinite(y); }
  function getCounterMultiplier(atkDim, defDim) {
    if (G.TimeFlow && G.TimeFlow.isPureMode && G.TimeFlow.isPureMode()) return 1.0;
    var row = COUNTER_TABLE[atkDim || '2.5D'];
    var val = row ? row[defDim || '2.5D'] : 1.0;
    return typeof val === 'number' ? val : 1.0;
  }
  function getDim() { return st.dim; }
  function isIn1D() { return st.dim === '1D' && !!st.duel; }
  function isDuelUnlocked() { return !!st.duelUnlocked; }
  function getDuel() { return st.duel; }
  function isDuelTarget(ent) { return !!(st.dim === '1D' && st.duel && st.duel.target && ent === st.duel.target); }
  function isOffRailHostile(ent) { return !!(st.dim === '1D' && st.duel && ent && ent !== st.duel.target); }
  function isUltFreezeActive() { return !!(st.dim === '1D' && st.duel && st.duel.freezeOthers); }
  function isGrazeInvuln() { return st.grazeInvuln > 0; }
  function isPlayer1DInvuln() { return st.grazeInvuln > 0 || st.grazeExitInvuln > 0 || st.entryInvuln > 0; }
  function getUltCharge() { return st.ultCharge; }
  function setUltCharge(val) { st.ultCharge = U.clamp(Number(val) || 0, 0, 100); syncHud(); }
  function getTargetZoom() { var m = DIM_META[st.dim]; return (m && m.zoom) ? m.zoom : 1.0; }

  function shouldIgnoreContactDamage(ent) {
    if (st.dim !== '1D' || !st.duel) return false;
    return (!ent || ent !== st.duel.target || st.duel.pullTimer > 0 || st.duel.aiState === 'STUNNED');
  }

  function getPoolStats() {
    var activeGhosts = 0;
    for (var i = 0; i < AFTERIMAGE_CAP; i++) { if (_afterimagePool[i].active) activeGhosts++; }
    return { afterimageCap: AFTERIMAGE_CAP, afterimageLen: _afterimagePool.length, afterimageActive: activeGhosts, chainLen: _chainX.length };
  }

  function spawnAfterimage(x, y, r, color, stroke, life) {
    var slot = null, minLife = 999;
    for (var i = 0; i < AFTERIMAGE_CAP; i++) {
      var g = _afterimagePool[i];
      if (!g.active) { slot = g; break; }
      if (g.life < minLife) { minLife = g.life; slot = g; }
    }
    if (!slot) return;
    slot.active = true; slot.x = x; slot.y = y; slot.r = r || 16;
    slot.color = color || '#7A3CFF'; slot.stroke = stroke || INK;
    slot.life = life || 0.24; slot.maxLife = slot.life;
  }

  function clearAfterimages() {
    for (var i = 0; i < AFTERIMAGE_CAP; i++) _afterimagePool[i].active = false;
  }

  function triggerSwitchFx(dim, p) {
    _switchFx.active = true; _switchFx.dim = dim;
    _switchFx.timer = SWITCH_FX_DUR; _switchFx.maxTimer = SWITCH_FX_DUR;
    _switchFx.x = p ? p.x : 0; _switchFx.y = p ? p.y : 0;
  }

  function checkBossOrPortalUnlock() {
    var portalOpen = !!(G.M3 && G.M3.beacon && !G.M3.beacon.completed);
    var bossPresent = !!(G.BossRadar && G.BossRadar.hasActiveBoss && G.BossRadar.hasActiveBoss());
    if (!bossPresent && G.game && G.game.enemies) {
      var ens = G.game.enemies;
      for (var i = 0; i < ens.length; i++) {
        if (ens[i] && ens[i].isBoss && !ens[i].dead && ens[i].hp > 0) { bossPresent = true; break; }
      }
    }
    if (portalOpen || bossPresent) {
      if (G.M14 && G.M14.activateOverdrive) G.M14.activateOverdrive(portalOpen ? 'portal' : 'boss');
      if (!st.duelUnlocked) {
        st.duelUnlocked = true;
        _unlockFx.active = true; _unlockFx.timer = UNLOCK_FX_DUR; _unlockFx.maxTimer = UNLOCK_FX_DUR;
        if (G.game && G.game.addShake) G.game.addShake(6);
        if (G.game && G.game.spawnPlayerText) G.game.spawnPlayerText('维度裂隙开启 · 1D斗牛已解封!', '#ffd166', 17);
        if (G.SFX) G.SFX.play('voidScope');
        syncHud();
      }
      return true;
    }
    return !!st.duelUnlocked;
  }

  function pushOutOfList(p, list, r, w) {
    if (!list) return;
    for (var i = 0; i < list.length; i++) {
      var c = list[i];
      if (!c || c.dead) continue;
      if (c.w && c.h) {
        var hw = c.w * 0.5, hh = c.h * 0.5;
        var cx = U.clamp(p.x, c.x - hw, c.x + hw);
        var cy = U.clamp(p.y, c.y - hh, c.y + hh);
        var rdx = p.x - cx, rdy = p.y - cy, rd2 = rdx * rdx + rdy * rdy;
        if (rd2 < (r + 3) * (r + 3)) {
          if (rd2 > 0.001) {
            var rd = Math.sqrt(rd2), pushR = (r + 4) - rd;
            p.x = U.clamp(p.x + (rdx / rd) * pushR, r, w.width - r);
            p.y = U.clamp(p.y + (rdy / rd) * pushR, r, w.height - r);
          } else {
            p.y = U.clamp(c.y + (p.y >= c.y ? (hh + r + 4) : -(hh + r + 4)), r, w.height - r);
          }
        }
        continue;
      }
      var dx = p.x - c.x, dy = p.y - c.y, minD = r + c.r + 4, d2 = dx * dx + dy * dy;
      if (d2 < minD * minD) {
        var d = Math.sqrt(d2), nx = d > 0.001 ? dx / d : 1, ny = d > 0.001 ? dy / d : 0;
        p.x = U.clamp(c.x + nx * minD, r, w.width - r);
        p.y = U.clamp(c.y + ny * minD, r, w.height - r);
      }
    }
  }

  function ensureSafePos(p) {
    if (!p) return;
    var w = G.CFG.world, r = p.radius || 15;
    if (!isFinitePos(p.x, p.y)) { p.x = w.width * 0.5; p.y = w.height * 0.5; }
    p.x = U.clamp(p.x, r, w.width - r);
    p.y = U.clamp(p.y, r, w.height - r);
    var pillars = (G.Cover && G.Cover.getPillars) ? G.Cover.getPillars() : null;
    var woods = (G.Cover && G.Cover.getWoods) ? G.Cover.getWoods() : null;
    var barrels = (G.Cover && G.Cover.getBarrels) ? G.Cover.getBarrels() : null;
    for (var pass = 0; pass < 4; pass++) {
      pushOutOfList(p, pillars, r, w);
      pushOutOfList(p, woods, r, w);
      pushOutOfList(p, barrels, r, w);
    }
  }

  function getEnemyTier(e) {
    if (!e || e.isUnkillableMirror || e.isVoidMirror) return 0;
    if (e.isBoss || e.isOmniBoss) return 3;
    if (e.isElite || e.isRaider || e.isBounty) return 2;
    return 1;
  }

  function getVisibleWorldRect() {
    var game = G.game;
    var vw = (game && game.viewW > 0) ? game.viewW : 1280;
    var vh = (game && game.viewH > 0) ? game.viewH : 720;
    var cam = game && game.camera;
    var zoom = (cam && cam.zoom > 0.1) ? cam.zoom : 1.0;
    var cx = (cam && isFinite(cam.x)) ? cam.x : G.CFG.world.width * 0.5;
    var cy = (cam && isFinite(cam.y)) ? cam.y : G.CFG.world.height * 0.5;
    var halfW = Math.max(20, (vw / zoom) * 0.5 - 20);
    var halfH = Math.max(20, (vh / zoom) * 0.5 - 20);
    _visRect.minX = cx - halfW; _visRect.maxX = cx + halfW;
    _visRect.minY = cy - halfH; _visRect.maxY = cy + halfH;
    return _visRect;
  }

  function scanHostileList(list, p, rect) {
    if (!list) return;
    for (var i = 0; i < list.length; i++) {
      var e = list[i];
      if (!e || e.dead || e.hp <= 0 || e.isUnkillableMirror || e.isVoidMirror || !isFinitePos(e.x, e.y)) continue;
      if (e.x < rect.minX || e.x > rect.maxX || e.y < rect.minY || e.y > rect.maxY) continue;
      var tier = getEnemyTier(e), dx = e.x - p.x, dy = e.y - p.y, d = Math.sqrt(dx * dx + dy * dy);
      if (tier > _bestScan.tier || (tier === _bestScan.tier && d < _bestScan.dist)) {
        _bestScan.ent = e; _bestScan.tier = tier; _bestScan.dist = d;
      }
    }
  }

  function findBestDuelTargetOnScreen() {
    var game = G.game, p = game && game.player;
    if (!p) return null;
    var rect = getVisibleWorldRect();
    _bestScan.ent = null; _bestScan.tier = 0; _bestScan.dist = Infinity;
    scanHostileList(game.enemies, p, rect);
    scanHostileList(G.M3 && G.M3.raiders, p, rect);
    return _bestScan.ent;
  }

  function computeRailBounds(ox, oy, ux, uy, padR) {
    var w = G.CFG.world, lo = -RAIL_HALF_LEN, hi = RAIL_HALF_LEN, t1, t2, tmp;
    if (Math.abs(ux) > 0.0001) {
      t1 = (padR - ox) / ux; t2 = (w.width - padR - ox) / ux;
      if (t1 > t2) { tmp = t1; t1 = t2; t2 = tmp; }
      if (t1 > lo) lo = t1; if (t2 < hi) hi = t2;
    }
    if (Math.abs(uy) > 0.0001) {
      t1 = (padR - oy) / uy; t2 = (w.height - padR - oy) / uy;
      if (t1 > t2) { tmp = t1; t1 = t2; t2 = tmp; }
      if (t1 > lo) lo = t1; if (t2 < hi) hi = t2;
    }
    if (!isFinite(lo)) lo = -120; if (!isFinite(hi)) hi = 120;
    if (lo > 0) lo = 0; if (hi < 0) hi = 0;
    if (hi - lo < 40) { if (lo > -RAIL_HALF_LEN) lo -= 20; if (hi < RAIL_HALF_LEN) hi += 20; }
    _railBounds.minS = lo; _railBounds.maxS = hi;
    return _railBounds;
  }

  function enter1D(target, forceDuration, freezeOthers, isBossCrimson) {
    var p = G.game && G.game.player;
    if (!p) return false;
    var tgt = (target && !target.dead && target.hp > 0 && !target.isUnkillableMirror && !target.isVoidMirror) ? target : findBestDuelTargetOnScreen();
    if (!tgt || tgt.isUnkillableMirror || tgt.isVoidMirror) {
      if (G.game && G.game.spawnPlayerText) G.game.spawnPlayerText('无有效决斗目标（无敌虚无化身不可拉入 1D）', '#ffae34', 14);
      return false;
    }
    var dx = tgt.x - p.x, dy = tgt.y - p.y, rawDist = Math.sqrt(dx * dx + dy * dy), ux, uy;
    if (isFinite(rawDist) && rawDist >= 1.0) { ux = dx / rawDist; uy = dy / rawDist; }
    else { var fa = isFinite(p.aimAngle) ? p.aimAngle : 0; ux = Math.cos(fa); uy = Math.sin(fa); }

    var padR = Math.max(p.radius || 16, tgt.radius || 18) + 6, w = G.CFG.world;
    var ox = U.clamp(p.x, padR, w.width - padR), oy = U.clamp(p.y, padR, w.height - padR);
    var bounds = computeRailBounds(ox, oy, ux, uy, padR);
    var span = bounds.maxS - bounds.minS;
    if (span < 220) {
      var shift = 220 - span;
      if (ox + ux * bounds.maxS >= w.width - padR - 4 || ox + ux * bounds.minS <= padR + 4) ox = U.clamp(ox - ux * shift * 0.5, padR, w.width - padR);
      if (oy + uy * bounds.maxS >= w.height - padR - 4 || oy + uy * bounds.minS <= padR + 4) oy = U.clamp(oy - uy * shift * 0.5, padR, w.height - padR);
      bounds = computeRailBounds(ox, oy, ux, uy, padR);
    }

    var pS = U.clamp((p.x - ox) * ux + (p.y - oy) * uy, bounds.minS, bounds.maxS);
    var endS = U.clamp((tgt.x - ox) * ux + (tgt.y - oy) * uy, bounds.minS, bounds.maxS);
    if (Math.abs(endS - pS) < MIN_ENTRY_DIST) {
      var cPos = U.clamp(pS + MIN_ENTRY_DIST, bounds.minS, bounds.maxS);
      var cNeg = U.clamp(pS - MIN_ENTRY_DIST, bounds.minS, bounds.maxS);
      endS = (Math.abs(cPos - pS) >= Math.abs(cNeg - pS)) ? cPos : cNeg;
    }

    p.x = ox + ux * pS; p.y = oy + uy * pS; p.z = 0; p.vz = 0; p.sentryFlying = false;
    var d = _duelObj;
    d.target = tgt; d.ox = ox; d.oy = oy; d.ux = ux; d.uy = uy;
    d.minS = bounds.minS; d.maxS = bounds.maxS; d.playerS = pS; d.targetS = endS; d.targetEndS = endS;
    d.pullStartX = isFinite(tgt.x) ? tgt.x : (ox + ux * endS);
    d.pullStartY = isFinite(tgt.y) ? tgt.y : (oy + uy * endS);
    d.pullTimer = PULL_DUR; d.pullGhostMask = 0; d.chargeGhostTimer = 0;
    d.aiState = 'APPROACH'; d.aiTimer = AI_APPROACH; d.chargeDir = (pS >= endS) ? 1 : -1;
    d.pattern = 'single'; d.feintPending = false; d.chargeSpeedMult = 1.0; d.patternStep = 0;
    d.exitDelay = -1; d.forceTimer = forceDuration || 0; d.freezeOthers = true; d.isBossCrimson = !!isBossCrimson; d.tickPhase = 0;
    // 1D 轨道环境联动：将轨道 145px 内的炸药桶与尖刺机关折叠压缩成轨道节点！
    d.railNodes = [];
    if (G.Cover) {
      var rBars = G.Cover.getBarrels ? G.Cover.getBarrels() : [];
      for (var rbi = 0; rbi < rBars.length; rbi++) {
        var rbar = rBars[rbi];
        if (!rbar || rbar.dead) continue;
        var bpS = (rbar.x - ox) * ux + (rbar.y - oy) * uy;
        var bpPerp = Math.abs((rbar.x - ox) * -uy + (rbar.y - oy) * ux);
        if (bpPerp <= 145 && bpS >= bounds.minS + 28 && bpS <= bounds.maxS - 28) {
          d.railNodes.push({ kind: 'barrel', s: bpS, x: ox + ux * bpS, y: oy + uy * bpS, ref: rbar, dead: false, cd: 0 });
        }
      }
      var rTraps = G.Cover.getTraps ? G.Cover.getTraps() : [];
      for (var rti = 0; rti < rTraps.length; rti++) {
        var rtr = rTraps[rti];
        if (!rtr || rtr.kind === 'acid') continue;
        var tpS = (rtr.x - ox) * ux + (rtr.y - oy) * uy;
        var tpPerp = Math.abs((rtr.x - ox) * -uy + (rtr.y - oy) * ux);
        if (tpPerp <= 145 && tpS >= bounds.minS + 28 && tpS <= bounds.maxS - 28) {
          d.railNodes.push({ kind: rtr.kind, s: tpS, x: ox + ux * tpS, y: oy + uy * tpS, ref: rtr, dead: false, cd: 0 });
        }
      }
    }

    clearAfterimages();
    st.dim = '1D'; st.duel = d; st.grazeTimer = 0; st.grazeInvuln = 0; st.grazeExitInvuln = 0;
    st.entryInvuln = ENTRY_INVULN; st.dashGrazed = false;
    if (G.DimCinema && G.DimCinema.startDomainExpansion) {
      G.DimCinema.startDomainExpansion(p, tgt, !!isBossCrimson);
    }
    if (G.M14 && G.M14.cancelSalvage) G.M14.cancelSalvage(true);
    tgt.kbX = 0; tgt.kbY = 0; tgt.telegraphTimer = 0;
    if (tgt.dimMarkTimer > 0 && G.M14 && G.M14.detonateDimMark) {
      G.M14.detonateDimMark(tgt);
    }

    var tier = getEnemyTier(tgt);
    var tagTxt = isBossCrimson ? '猩红裁决!' : (tier === 3 ? 'BOSS!' : (tier === 2 ? '精英!' : '目标!'));
    _lockCallout.active = true; _lockCallout.text = isBossCrimson ? '领域展开 · 猩红裁决' : ('领域展开 · 纸界一维 · ' + tagTxt);
    _lockCallout.color = isBossCrimson ? '#ff2a4b' : (tier === 3 ? '#ff4d67' : (tier === 2 ? '#ffd166' : '#c46bff'));
    _lockCallout.x = tgt.x; _lockCallout.y = tgt.y - (tgt.radius || 18) - 34;
    _lockCallout.timer = CALLOUT_DUR; _lockCallout.maxTimer = CALLOUT_DUR;

    triggerSwitchFx('1D', p);
    if (G.game) {
      if (G.game.addHitstop) G.game.addHitstop(0.05);
      if (G.game.addShake) G.game.addShake(7);
      if (G.game.spawnParticles) G.game.spawnParticles(tgt.x, tgt.y, isBossCrimson ? '#ff2a4b' : '#7A3CFF', 14, 240);
      if (G.game.spawnPlayerText) G.game.spawnPlayerText(_lockCallout.text, _lockCallout.color, 16);
    }
    if (G.SFX) G.SFX.play('chainPull');
    if (G.RunMeta && G.RunMeta.recordDimSwitch) G.RunMeta.recordDimSwitch();
    if (G.DimCollapse && G.DimCollapse.syncDimFold) G.DimCollapse.syncDimFold(0);
    syncHud();
    return true;
  }

  function enterBossCrimson1D(boss, duration) {
    if (!boss || boss.dead) return false;
    return enter1D(boss, duration || 5.5, true, true);
  }

  function exit1D(targetDim) {
    var p = G.game && G.game.player, prevDuel = st.duel, tgt = prevDuel && prevDuel.target;
    var wasKill = !!(tgt && (tgt.dead || tgt.hp <= 0));
    if (prevDuel && G.Scene) {
      if (G.Scene.stain1DRift) {
        G.Scene.stain1DRift(
          prevDuel.ox + prevDuel.ux * prevDuel.minS,
          prevDuel.oy + prevDuel.uy * prevDuel.minS,
          prevDuel.ox + prevDuel.ux * prevDuel.maxS,
          prevDuel.oy + prevDuel.uy * prevDuel.maxS,
          wasKill ? 24 : 16,
          wasKill
        );
      }
      if (G.Scene.trigger1DSplitFlash) {
        G.Scene.trigger1DSplitFlash(wasKill ? 0.36 : 0.24, 'finish', prevDuel);
      }
    }
    var prevNon1D = (G.DimCinema && G.DimCinema.st && G.DimCinema.st.prevNon1D === '2D') ? '2.5D' : '3D';
    var nextDim = (targetDim && DIM_META[targetDim] && targetDim !== '1D') ? targetDim : prevNon1D;
    if (G.DimCinema && G.DimCinema.endDomainExpansion) {
      G.DimCinema.endDomainExpansion(p, G.game && G.game.enemies, G.game && G.game.bullets);
    }
    st.duel = null; st.grazeTimer = 0; st.grazeInvuln = 0; st.grazeExitInvuln = 0;
    st.entryInvuln = 0; st.dashGrazed = false; clearAfterimages();
    st.dim = nextDim;
    if (tgt && !tgt.dead && tgt.hp > 0) { tgt.duelStunned = false; ensureSafePos(tgt); }
    if (p) {
      ensureSafePos(p);
      if (st.dim === '2.5D' && G.M14 && G.M14.consumeExit1DShockwave && G.M14.consumeExit1DShockwave()) {
        G.M14.triggerExit1DShockwave(p.x, p.y);
      }
      if (G.DimCinema && G.DimCinema.setMode) {
        G.DimCinema.setMode(nextDim, p, G.Cover && G.Cover.getAllWallsFor2D ? G.Cover.getAllWallsFor2D() : null, G.game && G.game.enemies);
      }
    }
    if (G.DimCollapse && G.DimCollapse.syncDimFold) G.DimCollapse.syncDimFold(0);
    syncHud();
  }

  function switchDim(nextDim, opts) {
    var norm = (nextDim === '2D') ? '2.5D' : nextDim;
    if (!DIM_META[norm]) return false;
    var p = G.game && G.game.player;
    if (!p) return false;
    var force = !!(opts && opts.force);
    var allowQuickReturn3D = (norm === '3D' && st.dim !== '3D' && st.switchCd <= Math.max(0.25, SWITCH_CD - 0.22));
    if (!force && (G.state !== 'PLAYING' || (st.switchCd > 0 && !allowQuickReturn3D))) return false;
    if (norm === st.dim) return false;
    if (!force && st.duel && st.duel.forceTimer > 0) {
      if (G.game && G.game.spawnPlayerText) G.game.spawnPlayerText('强制斗牛中 · ' + st.duel.forceTimer.toFixed(1) + 's', '#ff6b85', 13);
      return false;
    }

    var cdMult = (p.heroId === 'sentry' ? SENTRY_CD_MULT : 1.0)
      * ((G.M14 && G.M14.getDimSwitchCdMult) ? G.M14.getDimSwitchCdMult() : 1.0)
      * ((G.M17Arsenal && G.M17Arsenal.getDimSwitchCdMult) ? G.M17Arsenal.getDimSwitchCdMult() : 1.0);
    if (norm === '1D') {
      checkBossOrPortalUnlock();
      var pureFree1D = !!(G.TimeFlow && G.TimeFlow.isPureMode && G.TimeFlow.isPureMode());
      var momOk = !!(G.M14 && G.M14.canUse1DDuel && G.M14.canUse1DDuel());
      if (!force && !pureFree1D && !st.duelUnlocked && !momOk) {
        if (G.game && G.game.spawnPlayerText) G.game.spawnPlayerText('维压未满(100) · 击杀4敌解封1D', '#ffae34', 14);
        syncHud(); return false;
      }
      var tgt = (opts && opts.target && !opts.target.dead && opts.target.hp > 0) ? opts.target : findBestDuelTargetOnScreen();
      if (!tgt) {
        if (G.game && G.game.spawnPlayerText) G.game.spawnPlayerText('屏幕内无决斗目标', '#ffae34', 14);
        return false;
      }
      if (!enter1D(tgt, 0, true, false)) return false;
      if (!force && !pureFree1D && G.M14 && G.M14.consume1DMomentum) G.M14.consume1DMomentum();
      st.switchCd = SWITCH_CD * cdMult; syncHud(); return true;
    }

    st.switchCd = SWITCH_CD * cdMult;
    if (st.dim === '1D') exit1D(norm);
    else {
      st.dim = norm;
      if (G.DimCinema && G.DimCinema.setMode) {
        G.DimCinema.setMode(norm, p, G.Cover && G.Cover.getAllWallsFor2D ? G.Cover.getAllWallsFor2D() : null, G.game && G.game.enemies);
      }
    }
    triggerSwitchFx(st.dim, p);
    // Q7=A：低频战术切维无惩罚，主动切维送 3s 跨维破势红利（切3D附带落地重力震荡波，切2D附带高地爆发）
    var extraSurge = (G.M17Arsenal && G.M17Arsenal.getDimSurgeBonusSec) ? G.M17Arsenal.getDimSurgeBonusSec() : 0;
    st.surgeTimer = 3.0 + extraSurge;
    st.surgeKind = st.dim;
    if (st.dim === '3D') {
      if (G.M14 && G.M14.trigger3DScan) G.M14.trigger3DScan(p.x, p.y);
      var ens3 = G.game && G.game.enemies;
      if (ens3 && !force) {
        var shockDmg = Math.round(((p.stats && p.stats.damage) || 24) * 0.8);
        for (var si = 0; si < ens3.length; si++) {
          var se = ens3[si];
          if (!se || se.dead || se.isUnkillableMirror) continue;
          if (Math.hypot(se.x - p.x, se.y - p.y) <= 220) {
            se.slowTimer = Math.max(se.slowTimer || 0, 2.2);
            se.slowMult = Math.min(se.slowMult || 1.0, 0.65);
            if (se.takeDamage) se.takeDamage(shockDmg, Math.atan2(se.y - p.y, se.x - p.x), null, false, true);
          }
        }
      }
    }
    var meta = DIM_META[st.dim];
    p.sentryFlying = false;
    if (st.dim === '3D') ensureSafePos(p);
    if (G.game && G.game.spawnParticles) G.game.spawnParticles(p.x, p.y, meta.color, 10, 180);
    if (G.game && G.game.spawnPlayerText) G.game.spawnPlayerText('切换至 ' + meta.label + ' · 跨维破势 3s', meta.color, 15);
    if (G.SFX) G.SFX.play(st.dim === '3D' ? 'dimSwitch3d' : 'dimSwitch25d');
    if (G.RunMeta && G.RunMeta.recordDimSwitch) G.RunMeta.recordDimSwitch();
    if (G.LawCores && G.LawCores.onDimSwitch) G.LawCores.onDimSwitch();
    if (G.DimCollapse && G.DimCollapse.syncDimFold) G.DimCollapse.syncDimFold(0);
    syncHud();
    return true;
  }

  function toggle3D2D() {
    if (st.wheelDebounce > 0 || G.state !== 'PLAYING' || st.dim === '1D') return false;
    var ok = switchDim(st.dim === '3D' ? '2.5D' : '3D');
    if (ok) st.wheelDebounce = 0.18;
    return ok;
  }

  function tryJump() {
    var p = G.game && G.game.player;
    if (!p || st.dim !== '3D' || (p.z || 0) > 0.1) return false;
    p.vz = JUMP_VZ;
    if (G.game.spawnParticles) G.game.spawnParticles(p.x, p.y + 8, '#ffae34', 6, 120);
    return true;
  }

  function get1DFireAngle(p, worldMouseX, worldMouseY) {
    if (st.dim !== '1D' || !st.duel || !p) return null;
    var d = st.duel, proj = 0;
    if (isFinite(worldMouseX) && isFinite(worldMouseY)) proj = (worldMouseX - p.x) * d.ux + (worldMouseY - p.y) * d.uy;
    if (Math.abs(proj) < 4 && d.target && !d.target.dead) proj = (d.target.x - p.x) * d.ux + (d.target.y - p.y) * d.uy;
    return proj >= 0 ? Math.atan2(d.uy, d.ux) : Math.atan2(-d.uy, -d.ux);
  }

  function tryBullfightGraze(mx, my) {
    if (st.dim !== '1D' || !st.duel || st.grazeCd > 0) return false;
    var p = G.game && G.game.player, d = st.duel, tgt = d.target;
    var dot = (mx || 0) * d.ux + (my || 0) * d.uy;
    if (Math.abs(dot) > 0.05) st.grazeDir = dot > 0 ? 1 : -1;
    else if (tgt && !tgt.dead) st.grazeDir = d.targetS >= d.playerS ? 1 : -1;
    else st.grazeDir = 1;
    var minDashDist = (((p && p.radius) || 16) + ((tgt && tgt.radius) || 18)) * 2 + 80;
    st.grazeSpeed = Math.max(780, minDashDist / GRAZE_DUR);
    st.grazeTimer = GRAZE_DUR; st.grazeInvuln = GRAZE_INVULN; st.grazeCd = GRAZE_CD; st.dashGrazed = false;
    if (G.Scene && G.Scene.pulse1DWave) G.Scene.pulse1DWave(d.playerS, 24);
    if (p && G.game && G.game.spawnParticles) G.game.spawnParticles(p.x, p.y, '#ff6b85', 8, 200);
    return true;
  }

  function triggerGrazeCounter(p) {
    if (st.dashGrazed) return;
    st.dashGrazed = true; st.counterReady = true; st.grazeExitInvuln = GRAZE_EXIT_INVULN;
    st.switchCd = 0;
    if (p) {
      var shCap = (p.maxShield || 0) > 0 ? Math.max(p.maxShield, 15) : 15;
      p.shield = Math.min(shCap, (p.shield || 0) + 15);
    }
    if (G.M14 && G.M14.markExit1DShockwave) G.M14.markExit1DShockwave();
    if (G.M14 && G.M14.advanceBounty) G.M14.advanceBounty('graze_break_1', 1);
    var tgt = st.duel && st.duel.target;
    if (st.duel && G.Scene) {
      if (G.Scene.pulse1DWave) G.Scene.pulse1DWave(st.duel.targetS, 42);
      if (G.Scene.trigger1DSplitFlash) G.Scene.trigger1DSplitFlash(0.24, 'parry', st.duel);
    }
    var wasCrimson = !!(st.duel && st.duel.isBossCrimson);
    if (tgt && !tgt.dead) {
      st.duel.aiState = 'STUNNED'; st.duel.aiTimer = AI_STUNNED; tgt.duelStunned = true;
      _slashFx.x = tgt.x; _slashFx.y = tgt.y; _slashFx.angle = Math.atan2(st.duel.uy, st.duel.ux);
      if (wasCrimson && tgt.isBoss) {
        var brkDmg = Math.max(120, Math.floor((tgt.maxHp || 1000) * 0.12));
        tgt.shield = 0;
        tgt.voidStunTimer = 1.6;
        if (tgt.takeDamage) tgt.takeDamage(brkDmg, 0, null, false, true);
        if (G.M15 && G.M15.triggerBlackFlash) G.M15.triggerBlackFlash(tgt.x, tgt.y, '碎界黑闪!');
        if (G.game && G.game.spawnPlayerText) G.game.spawnPlayerText('擦身碎界！猩红领域破除 · -' + brkDmg, '#ffd166', 17);
        exit1D();
        return;
      }
    } else if (p) {
      _slashFx.x = p.x; _slashFx.y = p.y; _slashFx.angle = 0;
    }
    _slashFx.active = true; _slashFx.timer = SLASH_FX_DUR; _slashFx.maxTimer = SLASH_FX_DUR;
    if (G.game) {
      if (G.game.addHitstop) G.game.addHitstop(0.06);
      if (G.game.addShake) G.game.addShake(9);
      if (G.game.spawnParticles && p) G.game.spawnParticles(p.x, p.y, '#ffd166', 16, 260);
      if (G.game.spawnPlayerText) G.game.spawnPlayerText('斗牛擦身! +15盾 · 清CD', '#ffd166', 17);
      if (G.JuiceVFX && G.JuiceVFX.spawnComicImpact && p) G.JuiceVFX.spawnComicImpact(p.x, p.y - 22, '破! PARRY!', '#f5c242', '#ff1e3c', 1.18);
    }
    if (G.SFX) G.SFX.play('grazeParry');
  }

  function apply1DMovement(p, dt, input) {
    var d = st.duel;
    if (!d || !p) return;
    var prevP = d.playerS;
    var mx = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    var my = (input.down ? 1 : 0) - (input.up ? 1 : 0);
    var curS = (p.x - d.ox) * d.ux + (p.y - d.oy) * d.uy;
    var nextS = st.grazeTimer > 0
      ? curS + st.grazeDir * st.grazeSpeed * dt
      : curS + (mx * d.ux + my * d.uy) * ((p.stats && p.stats.moveSpeed ? p.stats.moveSpeed : 260) * 1.18) * dt;
    nextS = U.clamp(nextS, d.minS, d.maxS);
    d.playerS = nextS; p.x = d.ox + d.ux * nextS; p.y = d.oy + d.uy * nextS;

    var tgt = d.target;
    if (st.grazeTimer > 0 && !st.dashGrazed && tgt && !tgt.dead && tgt.hp > 0) {
      var aiDanger = (d.aiState === 'TELEGRAPH' || d.aiState === 'CHARGE');
      var crossed = ((prevP - d.targetS) * (nextS - d.targetS) <= 0) && Math.abs(prevP - d.targetS) < 180;
      var close = Math.abs(nextS - d.targetS) <= (p.radius || 16) + (tgt.radius || 18) + 28;
      if (aiDanger && (crossed || close)) triggerGrazeCounter(p);
    }
  }

  function handleEnemyUpdate(en, dt, player) {
    if (st.dim !== '1D' || !st.duel) return false;
    var d = st.duel;
    if (en !== d.target) {
      if (!d.freezeOthers) return false;
      if (en.hitFlash > 0) en.hitFlash = Math.max(0, en.hitFlash - dt);
      en.telegraphTimer = 0; en.kbX = 0; en.kbY = 0; return true;
    }

    if (en.hitFlash > 0) en.hitFlash = Math.max(0, en.hitFlash - dt);
    en.animTime = (en.animTime || 0) + dt; en.kbX = 0; en.kbY = 0; en.telegraphTimer = 0;
    var sqLerp = 1 - Math.exp(-14 * dt);
    en.squashX = (en.squashX || 1) + (1 - (en.squashX || 1)) * sqLerp;
    en.squashY = (en.squashY || 1) + (1 - (en.squashY || 1)) * sqLerp;

    if (d.pullTimer > 0) {
      d.pullTimer = Math.max(0, d.pullTimer - dt);
      var prog = 1 - (d.pullTimer / PULL_DUR), ease = 1 - (1 - prog) * (1 - prog);
      var endX = d.ox + d.ux * d.targetEndS, endY = d.oy + d.uy * d.targetEndS;
      en.x = d.pullStartX + (endX - d.pullStartX) * ease;
      en.y = d.pullStartY + (endY - d.pullStartY) * ease;
      if (prog >= 0.25 && !(d.pullGhostMask & 1)) { d.pullGhostMask |= 1; spawnAfterimage(en.x, en.y, en.radius || 18, '#28143d', '#7A3CFF', 0.30); }
      if (prog >= 0.55 && !(d.pullGhostMask & 2)) { d.pullGhostMask |= 2; spawnAfterimage(en.x, en.y, en.radius || 18, '#28143d', '#7A3CFF', 0.30); }
      if (prog >= 0.85 && !(d.pullGhostMask & 4)) { d.pullGhostMask |= 4; spawnAfterimage(en.x, en.y, en.radius || 18, '#28143d', '#ffd166', 0.30); }
      if (d.pullTimer <= 0) { d.targetS = d.targetEndS; en.x = endX; en.y = endY; d.aiState = 'APPROACH'; d.aiTimer = AI_APPROACH; }
      return true;
    }

    d.targetS = U.clamp(d.targetS, d.minS, d.maxS);
    var pS = player ? ((player.x - d.ox) * d.ux + (player.y - d.oy) * d.uy) : d.playerS;
    var diffS = pS - d.targetS, dirToP = diffS >= 0 ? 1 : -1;

    d.aiTimer -= dt;
    var eTier = getEnemyTier(en);
    if (d.aiState === 'STUNNED') {
      en.duelStunned = true; en.squashX = 1.32; en.squashY = 0.68;
      if (d.aiTimer <= 0) { en.duelStunned = false; d.aiState = 'APPROACH'; d.aiTimer = AI_APPROACH; }
    } else if (d.aiState === 'APPROACH') {
      en.duelStunned = false;
      if (Math.abs(diffS) > 105) d.targetS = U.clamp(d.targetS + dirToP * Math.max(130, (en.speed || 150) * 1.15) * dt, d.minS, d.maxS);
      if (d.aiTimer <= 0) {
        d.patternStep = (d.patternStep || 0) + 1;
        d.chargeDir = dirToP;
        // Q4=A：按敌阶扩展 1D 多段变招库（普通单冲 / 精英二连折返 / Boss 快慢刀+居合闪现+后撤斩）
        if (eTier >= 3) {
          var bm = d.patternStep % 4;
          if (bm === 1) {
            d.pattern = 'boss_fast'; d.aiState = 'TELEGRAPH'; d.aiTimer = 0.34; d.chargeSpeedMult = 1.45; d.feintPending = false;
            if (G.game && G.game.spawnText) G.game.spawnText(en.x, en.y - 30, '快刀!', '#ff4d67', 14);
          } else if (bm === 2) {
            d.pattern = 'boss_iai';
            var behindS = U.clamp(pS - dirToP * 115, d.minS + 20, d.maxS - 20);
            spawnAfterimage(en.x, en.y, en.radius || 22, '#3b0e19', '#ffd166', 0.34);
            d.targetS = behindS;
            d.chargeDir = (pS >= behindS) ? 1 : -1;
            d.aiState = 'TELEGRAPH'; d.aiTimer = 0.38; d.chargeSpeedMult = 1.55; d.feintPending = false;
            if (G.game && G.game.spawnText) G.game.spawnText(d.ox + d.ux * behindS, d.oy + d.uy * behindS - 32, '居合闪现!', '#ffd166', 15);
          } else if (bm === 3) {
            d.pattern = 'boss_slow'; d.aiState = 'TELEGRAPH'; d.aiTimer = 0.78; d.chargeSpeedMult = 1.25; d.feintPending = false;
            if (G.game && G.game.spawnText) G.game.spawnText(en.x, en.y - 30, '重慢刀…', '#ffd166', 14);
          } else {
            d.pattern = 'boss_backstep';
            d.targetS = U.clamp(d.targetS - dirToP * 90, d.minS + 16, d.maxS - 16);
            d.chargeDir = (pS >= d.targetS) ? 1 : -1;
            d.aiState = 'TELEGRAPH'; d.aiTimer = 0.44; d.chargeSpeedMult = 1.38; d.feintPending = true;
            if (G.game && G.game.spawnText) G.game.spawnText(en.x, en.y - 30, '后撤二连!', '#ff9a3d', 14);
          }
        } else if (eTier === 2) {
          d.pattern = 'elite_feint'; d.aiState = 'TELEGRAPH'; d.aiTimer = 0.48; d.chargeSpeedMult = 1.22; d.feintPending = true;
          if (G.game && G.game.spawnText) G.game.spawnText(en.x, en.y - 26, '二连折返!', '#ffd166', 13);
        } else {
          d.pattern = 'single'; d.aiState = 'TELEGRAPH'; d.aiTimer = AI_TELEGRAPH; d.chargeSpeedMult = 1.0; d.feintPending = false;
        }
        if (G.SFX) G.SFX.play('alarm');
      }
    } else if (d.aiState === 'TELEGRAPH') {
      if (d.pattern !== 'boss_iai') d.chargeDir = dirToP;
      if (d.aiTimer <= 0) { d.aiState = 'CHARGE'; d.aiTimer = AI_CHARGE * (d.pattern === 'boss_fast' ? 0.85 : 1.0); d.chargeGhostTimer = 0; if (G.game && G.game.addShake) G.game.addShake(4); }
    } else if (d.aiState === 'FEINT') {
      en.squashX = 1.30; en.squashY = 0.72;
      if (d.aiTimer <= 0) {
        d.chargeDir = (pS >= d.targetS) ? 1 : -1;
        d.aiState = 'CHARGE'; d.aiTimer = 0.34; d.chargeGhostTimer = 0;
      }
    } else if (d.aiState === 'CHARGE') {
      d.targetS = U.clamp(d.targetS + d.chargeDir * Math.max(580, (en.speed || 150) * 3.8) * (d.chargeSpeedMult || 1.0) * dt, d.minS, d.maxS);
      d.chargeGhostTimer -= dt;
      if (d.chargeGhostTimer <= 0) { d.chargeGhostTimer = 0.06; spawnAfterimage(en.x, en.y, en.radius || 18, '#3b0e19', '#ff3654', 0.22); }
      if (d.aiTimer <= 0) {
        if (d.feintPending) {
          d.feintPending = false;
          d.aiState = 'FEINT'; d.aiTimer = 0.20;
          if (G.SFX) G.SFX.play('alarm');
        } else {
          d.aiState = 'RECOVER'; d.aiTimer = AI_RECOVER; en.squashX = 1.24; en.squashY = 0.78;
        }
      }
    } else if (d.aiTimer <= 0) { d.aiState = 'APPROACH'; d.aiTimer = AI_APPROACH; }

    en.x = d.ox + d.ux * d.targetS; en.y = d.oy + d.uy * d.targetS;
    var fSign = (d.aiState === 'CHARGE' || d.aiState === 'TELEGRAPH') ? d.chargeDir : dirToP;
    en.facingAngle = Math.atan2(d.uy * fSign, d.ux * fSign);
    return true;
  }

  function resolveCover1D() {
    if (!G.Cover || !G.Cover.resolveAllCollisions || !G.game) return;
    var p = G.game.player, tgt = st.duel && st.duel.target;
    var pDead = p ? p.dead : false, tDead = tgt ? tgt.dead : false;
    _coverSavedBullets.length = 0; _coverSavedDead.length = 0;
    if (p) p.dead = true; if (tgt) tgt.dead = true;
    var buls = G.game.bullets;
    if (buls) {
      for (var i = 0; i < buls.length; i++) {
        var b = buls[i];
        if (b && !b.dead && (b.isPlayer || b.is1DRail || b.fromDuelTarget)) {
          _coverSavedBullets.push(b); _coverSavedDead.push(b.dead); b.dead = true;
        }
      }
    }
    G.Cover.resolveAllCollisions();
    for (var j = 0; j < _coverSavedBullets.length; j++) _coverSavedBullets[j].dead = _coverSavedDead[j];
    if (p) p.dead = pDead; if (tgt) tgt.dead = tDead;
  }

  function distToRail(x, y) {
    var d = st.duel;
    return d ? Math.abs((x - d.ox) * -d.uy + (y - d.oy) * d.ux) : Infinity;
  }

  function shouldBlockProjectile(bul) {
    var p = G.game && G.game.player;
    if (!bul || !p) return false;
    if (G.DimCinema && G.DimCinema.hasShatterGrace && G.DimCinema.hasShatterGrace()) return true;
    if (st.dim === '1D' && st.duel) {
      if (isPlayer1DInvuln()) {
        if (st.grazeTimer > 0 && (st.duel.aiState === 'TELEGRAPH' || st.duel.aiState === 'CHARGE')) triggerGrazeCounter(p);
        return true;
      }
      // 1D 斗牛态：所有轨外敌弹与非决斗目标弹道对玩家伤害恒为 0
      if (!bul.fromDuelTarget) return true;
      if (distToRail(bul.x, bul.y) > RAIL_HALF_W) return true;
    }
    return (st.dim === '3D' && (p.z || 0) > 8 && !!bul.is1DLinear);
  }

  function assignEnemyDim(en) {
    if (!en) return;
    if (en.isBoss) en.dimTag = '2.5D';
    else if (en.type === 'ranged' && Math.random() < 0.22) {
      en.dimTag = '3D'; en.isSniper3D = true; en.sniperLockTimer = 0; en.sniperAimAngle = 0;
    } else {
      var r = Math.random();
      en.dimTag = r < 0.34 ? '3D' : (r < 0.67 ? '2.5D' : '1D');
    }
    en.dimVulnTimer = 0;
  }

  function modifyPlayerDamage(target, baseDmg, bul) {
    var p = G.game && G.game.player;
    var rpsMult = getCounterMultiplier(st.dim, (target && target.dimTag) || '2.5D');
    if (rpsMult > 1.0 && G.M15 && G.M15.getDimCounterBonus) rpsMult += G.M15.getDimCounterBonus();
    var dmg = baseDmg * rpsMult;
    if (G.DimCinema && G.DimCinema.getHighGroundMult) {
      var hgMult = G.DimCinema.getHighGroundMult(p, target);
      if (hgMult > 1.01) {
        dmg *= hgMult;
        if (!(bul && bul.isProcBullet) && G.game && G.game.spawnText && target && Math.random() < 0.35) {
          G.game.spawnText(target.x, target.y - (target.radius || 16) - 40, '高地 +' + Math.round((hgMult - 1) * 100) + '%', '#ffd166', 13);
        }
      }
    }
    if (target && target.dimVulnTimer > 0) dmg *= 1.35;
    if (target && target.duelStunned) dmg *= 1.50;
    if (G.DimCinema && G.DimCinema.consumeBackstab && !(bul && bul.isProcBullet) && G.DimCinema.consumeBackstab()) {
      dmg *= 1.85;
      if (G.M15 && G.M15.triggerBlackFlash && target) G.M15.triggerBlackFlash(target.x, target.y, '背刺黑闪!');
      if (G.game && G.game.spawnText && target) G.game.spawnText(target.x, target.y - (target.radius || 16) - 66, '翻滚背刺 1.85x!', '#ffd166', 17);
    }
    var isWoodPeek = !!(bul && bul._piercedWood);
    var isPeek = isWoodPeek || !!(st.dim === '3D' && p && G.Cover && G.Cover.isNearCoverEdge && G.Cover.isNearCoverEdge(p.x, p.y, 40));
    if (isPeek) {
      dmg *= 1.30;
      if (isWoodPeek && G.M14 && G.M14.applyDimMark && target) G.M14.applyDimMark(target);
      if (G.game && G.game.spawnText && target) G.game.spawnText(target.x, target.y - (target.radius || 16) - 26, 'PEEK 穿点 +30%', '#ffae34', 14);
    }
    if (G.M14 && G.M14.consumeNextGuaranteedCrit && !(bul && bul.isProcBullet) && G.M14.consumeNextGuaranteedCrit()) {
      var cm = (G.stats && G.stats.critMult) || (p && p.stats && p.stats.critMult) || 2.0;
      dmg *= cm;
      if (G.game && G.game.spawnText && target) G.game.spawnText(target.x, target.y - (target.radius || 16) - 56, '维裂必暴!', '#ffd166', 16);
    }
    if (st.counterReady && !(bul && bul.isProcBullet)) {
      st.counterReady = false;
      var gMult = (G.M14 && G.M14.getGrazeCounterMult) ? G.M14.getGrazeCounterMult() : 2.0;
      var snowBonus = (G.M14 && G.M14.getSnowballGrazeCritBonus) ? G.M14.getSnowballGrazeCritBonus() : 0;
      var sealMult = (G.M15 && G.M15.consumeCrimsonGrazeBonus) ? G.M15.consumeCrimsonGrazeBonus() : 1.0;
      dmg *= gMult * (1 + snowBonus) * sealMult;
      if (G.M15 && G.M15.triggerBlackFlash && target) G.M15.triggerBlackFlash(target.x, target.y, '反击黑闪!');
      if (G.game && G.game.spawnText && target) G.game.spawnText(target.x, target.y - (target.radius || 16) - 42, '斗牛反击 ' + (gMult * sealMult).toFixed(1) + 'x!', '#ffd166', 16);
    }
    return dmg;
  }

  function tryUltimate() {
    var p = G.game && G.game.player;
    if (!p) return false;
    if (G.TimeFlow && G.TimeFlow.isPureMode && G.TimeFlow.isPureMode()) {
      return switchDim('1D');
    }
    checkBossOrPortalUnlock();
    var momOk = !!(G.M14 && G.M14.canUse1DDuel && G.M14.canUse1DDuel());
    if (!st.duelUnlocked && !momOk) {
      if (G.game && G.game.spawnPlayerText) G.game.spawnPlayerText('维压未满或裂隙未开启', '#ffae34', 14);
      syncHud(); return false;
    }
    if (st.ultCharge < 100) return false;
    var tgt = findBestDuelTargetOnScreen();
    if (!tgt) {
      if (G.game && G.game.spawnPlayerText) G.game.spawnPlayerText('屏幕内无决斗目标', '#ffae34', 14);
      return false;
    }

    st.ultCharge = 0; st.ultFxTimer = 0.45;
    if (G.game) { if (G.game.addHitstop) G.game.addHitstop(0.05); if (G.game.addShake) G.game.addShake(11); }
    if (G.SFX) G.SFX.play('voidSnipe');

    var tier = getEnemyTier(tgt);
    if (tier >= 2) {
      tgt.shield = 0; tgt.dimVulnTimer = 6.0; enter1D(tgt, 6.0, true);
      if (G.game && G.game.spawnPlayerText) G.game.spawnPlayerText('降维强拉！破甲1.35x · 1D斗牛6s', '#ffd166', 17);
    } else if (tgt.dimTag === '3D') {
      tgt.dimTag = '2.5D'; tgt.shield = 0; tgt.dimVulnTimer = 5.0;
      if (G.game && G.game.spawnPlayerText) G.game.spawnPlayerText('降维拍扁！3D→2.5D 易伤5s', '#d89bff', 17);
    } else if (tgt.dimTag === '2.5D') {
      enter1D(tgt, 6.0, true);
      if (G.game && G.game.spawnPlayerText) G.game.spawnPlayerText('强制降维！1D斗牛6s（全局冻结）', '#ff6b85', 17);
    } else {
      tgt.dimVulnTimer = 5.0;
      if (tgt.takeDamage) tgt.takeDamage(Math.max(120, Math.round((tgt.maxHp || 100) * 0.25)), p.aimAngle || 0, null, false, true);
      if (G.game && G.game.spawnPlayerText) G.game.spawnPlayerText('维度坍缩！目标易伤 5s', '#d89bff', 17);
    }
    if (G.game && G.game.spawnParticles) G.game.spawnParticles(tgt.x, tgt.y, '#c46bff', 22, 280);
    syncHud();
    return true;
  }

  function onEnemyKilled(enemy) {
    if (!enemy) return;
    st.ultCharge = Math.min(100, st.ultCharge + ((enemy.isBoss || enemy.isElite || enemy.isRaider) ? 25 : 12));
    if (G.M14 && G.M14.onEnemyKilled) G.M14.onEnemyKilled(enemy);
  }

  function update(dt, rawDt) {
    var p = G.game && G.game.player;
    var rdt = Math.max(dt, rawDt || dt || 0);
    if (st.switchCd > 0) st.switchCd = Math.max(0, st.switchCd - rdt);
    if (st.surgeTimer > 0) st.surgeTimer = Math.max(0, st.surgeTimer - dt);
    if (st.wheelDebounce > 0) st.wheelDebounce = Math.max(0, st.wheelDebounce - rdt);
    if (st.ultFxTimer > 0) st.ultFxTimer = Math.max(0, st.ultFxTimer - rdt);
    if (st.grazeTimer > 0) st.grazeTimer = Math.max(0, st.grazeTimer - dt);
    if (st.grazeInvuln > 0) st.grazeInvuln = Math.max(0, st.grazeInvuln - dt);
    if (st.grazeExitInvuln > 0) st.grazeExitInvuln = Math.max(0, st.grazeExitInvuln - dt);
    if (st.entryInvuln > 0) st.entryInvuln = Math.max(0, st.entryInvuln - dt);
    if (st.grazeCd > 0) st.grazeCd = Math.max(0, st.grazeCd - rdt);
    if (_switchFx.active && (_switchFx.timer -= rdt) <= 0) _switchFx.active = false;
    if (_unlockFx.active && (_unlockFx.timer -= rdt) <= 0) _unlockFx.active = false;
    if (_slashFx.active && (_slashFx.timer -= rdt) <= 0) _slashFx.active = false;
    if (_lockCallout.active && (_lockCallout.timer -= rdt) <= 0) _lockCallout.active = false;
    for (var gi = 0; gi < AFTERIMAGE_CAP; gi++) {
      var gh = _afterimagePool[gi];
      if (gh.active && (gh.life -= dt) <= 0) gh.active = false;
    }

    checkBossOrPortalUnlock();
    if (p && !(G.DimCinema && G.DimCinema.isIn2DMode && G.DimCinema.isIn2DMode())) {
      var flyHeld3D = !!(p.heroId === 'sentry' && (p.z || 0) > 2 && G.isJumpHeld && G.isJumpHeld() && (p.sentryFlyFuel || 0) > 0);
      if (flyHeld3D) {
        p.sentryFlying = true;
        p.sentryFlyFuel = Math.max(0, (p.sentryFlyFuel || 0) - dt);
        var hoverZ = 48;
        p.vz = (hoverZ - (p.z || 0)) * 7.5;
        p.z = Math.max(12, (p.z || 0) + p.vz * dt);
        if (Math.random() < dt * 14 && G.game && G.game.spawnParticles) {
          G.game.spawnParticles(p.x, p.y + 8, '#f5c242', 1, 55);
        }
      } else {
        if (p.heroId === 'sentry') p.sentryFlying = false;
        if ((p.z || 0) > 0 || (p.vz || 0) !== 0) {
          p.vz = (p.vz || 0) - GRAVITY * dt; p.z = (p.z || 0) + p.vz * dt;
          if (p.z <= 0) { p.z = 0; p.vz = 0; }
        }
      }
    }

    if (st.dim === '1D' && st.duel) {
      var d = st.duel;
      d.tickPhase += dt * 4.2;
      // 1D 轨道环境节点互动：射爆轨道油桶直接炸晕斗牛目标；诱敌踩上轨道尖刺/烈焰节点吃 2.8x 爆发！
      if (d.railNodes && d.railNodes.length && d.target && !d.target.dead) {
        var rBuls = (G.game && G.game.bullets) || [];
        for (var rni = 0; rni < d.railNodes.length; rni++) {
          var rn = d.railNodes[rni];
          if (rn.dead) continue;
          if (rn.cd > 0) rn.cd = Math.max(0, rn.cd - dt);
          if (rn.kind === 'barrel') {
            if (rn.ref && rn.ref.dead) { rn.dead = true; continue; }
            for (var bki = 0; bki < rBuls.length; bki++) {
              var rb1 = rBuls[bki];
              if (!rb1 || rb1.dead || !rb1.isPlayer) continue;
              if (Math.hypot(rb1.x - rn.x, rb1.y - rn.y) <= 26) {
                rb1.dead = true;
                rn.dead = true;
                if (rn.ref && G.Cover && G.Cover.detonateBarrel) {
                  rn.ref.x = rn.x; rn.ref.y = rn.y;
                  G.Cover.detonateBarrel(rn.ref);
                }
                if (Math.abs(d.targetS - rn.s) <= 190) {
                  d.aiState = 'STUNNED'; d.aiTimer = 1.45; d.target.duelStunned = true;
                  if (d.target.takeDamage) d.target.takeDamage(Math.max(85, Math.round((d.target.maxHp || 120) * 0.24)), 0, null, false, true);
                  if (G.game && G.game.spawnPlayerText) G.game.spawnPlayerText('💥 1D 轨桶爆破 · 目标破防硬直!', '#f5c242', 17);
                }
                break;
              }
            }
          } else if (rn.cd <= 0 && Math.abs(d.targetS - rn.s) <= 26) {
            rn.cd = 1.6;
            var tdmg = Math.max(44, Math.round((d.target.maxHp || 100) * 0.16));
            d.target.stunTimer = Math.max(d.target.stunTimer || 0, 0.7);
            if (d.target.takeDamage) d.target.takeDamage(tdmg, 0, null, false, true);
            if (G.JuiceVFX && G.JuiceVFX.spawnRing) G.JuiceVFX.spawnRing(rn.x, rn.y, 6, 48, '#ff5a1f', 3.4, 0.24, false);
            if (G.game && G.game.spawnText) G.game.spawnText(rn.x, rn.y - 24, '⚡ 轨刺重创 -' + tdmg, '#ff6b4a', 15);
            if (G.SFX) G.SFX.play('crit', { pitch: 0.92 });
          }
        }
      }
      if (d.forceTimer > 0 && (d.forceTimer = Math.max(0, d.forceTimer - dt)) <= 0 && d.exitDelay < 0) { exit1D(); return; }
      if (!d.target || d.target.dead || d.target.hp <= 0 || d.target.isUnkillableMirror || d.target.isVoidMirror) { if (d.exitDelay < 0) d.exitDelay = DUEL_EXIT_DELAY; }
      if (d.exitDelay >= 0 && (d.exitDelay -= dt) <= 0) { exit1D(); return; }
    }

    var enemies = (G.game && G.game.enemies) || [];
    for (var i = 0; i < enemies.length; i++) {
      var en = enemies[i];
      if (!en || en.dead) continue;
      if (en.dimVulnTimer > 0) en.dimVulnTimer = Math.max(0, en.dimVulnTimer - dt);
      if (G.DimCinema && G.DimCinema.isPaperFrozen && G.DimCinema.isPaperFrozen(en)) continue;
      if (isUltFreezeActive() && en !== (st.duel && st.duel.target)) continue;
      if (en.isSniper3D && p && !(st.dim === '1D' && st.duel && en === st.duel.target)) {
        if (en.sniperLockTimer > 0 && (en.sniperLockTimer -= dt) <= 0 && G.Bullet && G.game && G.game.bullets && isFinitePos(en.x, en.y)) {
          var sAng = isFinite(en.sniperAimAngle) ? en.sniperAimAngle : 0;
          var sb = new G.Bullet(en.x, en.y, sAng, 640, Math.max(18, en.bulletDamage || 18), 5, 1.8, false, 0);
          sb.is1DLinear = (en.dimTag === '1D'); sb.color = '#ff4d67'; G.game.bullets.push(sb);
        } else if (en.sniperLockTimer <= 0 && en.telegraphTimer > 0 && isFinitePos(p.x, p.y) && isFinitePos(en.x, en.y)) {
          en.sniperAimAngle = Math.atan2(p.y - en.y, p.x - en.x); en.sniperLockTimer = SNIPER_LOCK_TIME; en.telegraphTimer = 0;
        }
      }
    }
  }

  function drawRailArrowhead(ctx, x, y, ux, uy, col) {
    var px = -uy, py = ux;
    ctx.beginPath();
    ctx.moveTo(x + ux * 18, y + uy * 18);
    ctx.lineTo(x - ux * 12 + px * 16, y - uy * 12 + py * 16);
    ctx.lineTo(x - ux * 5, y - uy * 5);
    ctx.lineTo(x - ux * 12 - px * 16, y - uy * 12 - py * 16);
    ctx.closePath();
    ctx.fillStyle = col; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 2.6; ctx.stroke();
  }

  function drawGround(ctx) {
    if (st.dim !== '1D' || !st.duel) return;
    if (G.M17Visuals && G.M17Visuals.drawBrushstroke1DRail) {
      G.M17Visuals.drawBrushstroke1DRail(ctx, st.duel, G.game && G.game.player);
      return;
    }
    var d = st.duel, x1 = d.ox + d.ux * d.minS, y1 = d.oy + d.uy * d.minS;
    var x2 = d.ox + d.ux * d.maxS, y2 = d.oy + d.uy * d.maxS, px = -d.uy, py = d.ux;
    ctx.save();
    ctx.lineCap = 'butt';
    ctx.strokeStyle = INK; ctx.lineWidth = RAIL_HALF_W * 2 + 8; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    ctx.strokeStyle = 'rgba(122, 60, 255, 0.22)'; ctx.lineWidth = RAIL_HALF_W * 2; ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 77, 103, 0.32)'; ctx.lineWidth = 10; ctx.stroke();
    ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 2.4; ctx.stroke();
    var step = 44, off = (d.tickPhase * 18) % step;
    ctx.strokeStyle = 'rgba(255, 209, 102, 0.72)'; ctx.lineWidth = 2.2; ctx.beginPath();
    for (var s = d.minS + off; s <= d.maxS - 14; s += step) {
      var tx = d.ox + d.ux * s, ty = d.oy + d.uy * s;
      ctx.moveTo(tx + px * 16, ty + py * 16); ctx.lineTo(tx + d.ux * 8, ty + d.uy * 8); ctx.lineTo(tx - px * 16, ty - py * 16);
    }
    ctx.stroke();
    drawRailArrowhead(ctx, x2, y2, d.ux, d.uy, '#ffd166');
    drawRailArrowhead(ctx, x1, y1, -d.ux, -d.uy, '#ff4d67');
    ctx.restore();
  }

  function drawWorld(ctx) {
    var i, d = st.dim === '1D' ? st.duel : null;
    // 绘制 1D 轨道折叠节点（油桶爆破点 / 轨道尖刺陷阱）
    if (d && d.railNodes && d.railNodes.length) {
      ctx.save();
      for (var rdi = 0; rdi < d.railNodes.length; rdi++) {
        var nd = d.railNodes[rdi];
        if (nd.dead) continue;
        ctx.save();
        ctx.translate(nd.x, nd.y);
        if (nd.kind === 'barrel') {
          ctx.fillStyle = '#070a12';
          ctx.beginPath(); ctx.arc(0, 0, 15, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#ff3654';
          ctx.beginPath(); ctx.arc(0, 0, 11.5, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = '#f5c242'; ctx.lineWidth = 2.2; ctx.stroke();
          ctx.fillStyle = '#fff5cc';
          ctx.font = '900 11px "Segoe UI", sans-serif';
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText('爆', 0, 0.5);
        } else {
          ctx.fillStyle = nd.cd > 0 ? '#475569' : '#f59e0b';
          ctx.strokeStyle = '#070a12'; ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.moveTo(0, -13); ctx.lineTo(13, 0); ctx.lineTo(0, 13); ctx.lineTo(-13, 0); ctx.closePath();
          ctx.fill(); ctx.stroke();
          ctx.fillStyle = '#070a12';
          ctx.font = '900 10px "Segoe UI", sans-serif';
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText('刺', 0, 0.5);
        }
        ctx.restore();
      }
      ctx.restore();
    }
    for (i = 0; i < AFTERIMAGE_CAP; i++) {
      var gh = _afterimagePool[i];
      if (!gh.active) continue;
      ctx.save();
      ctx.globalAlpha = U.clamp(gh.life / Math.max(0.01, gh.maxLife), 0, 1) * 0.78;
      ctx.translate(gh.x, gh.y); ctx.fillStyle = gh.color; ctx.strokeStyle = gh.stroke; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.moveTo(0, -gh.r); ctx.lineTo(gh.r, 0); ctx.lineTo(0, gh.r); ctx.lineTo(-gh.r, 0); ctx.closePath();
      ctx.fill(); ctx.stroke(); ctx.restore();
    }

    if (d && d.pullTimer > 0 && d.target && G.game && G.game.player) {
      var p = G.game.player, tx = d.target.x, ty = d.target.y;
      var ldx = tx - p.x, ldy = ty - p.y, llen = Math.sqrt(ldx * ldx + ldy * ldy) || 1;
      var nx = -ldy / llen, ny = ldx / llen, fracP = 1 - (d.pullTimer / PULL_DUR);
      for (i = 0; i < CHAIN_SEGS; i++) {
        var f = i / (CHAIN_SEGS - 1), jag = (i === 0 || i === CHAIN_SEGS - 1) ? 0 : ((i % 2 === 0 ? 1 : -1) * (1 - fracP * 0.4) * 14);
        _chainX[i] = p.x + ldx * f + nx * jag; _chainY[i] = p.y + ldy * f + ny * jag;
      }
      ctx.save(); ctx.lineJoin = 'miter'; ctx.beginPath(); ctx.moveTo(_chainX[0], _chainY[0]);
      for (i = 1; i < CHAIN_SEGS; i++) ctx.lineTo(_chainX[i], _chainY[i]);
      ctx.strokeStyle = INK; ctx.lineWidth = 9; ctx.stroke();
      ctx.strokeStyle = '#7A3CFF'; ctx.lineWidth = 4.6; ctx.stroke();
      ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 1.8; ctx.stroke();
      // Hard-ink diamond chain nodes
      ctx.fillStyle = '#ffd166'; ctx.strokeStyle = INK; ctx.lineWidth = 1.6;
      for (i = 2; i < CHAIN_SEGS - 1; i += 2) {
        ctx.beginPath();
        ctx.moveTo(_chainX[i], _chainY[i] - 5); ctx.lineTo(_chainX[i] + 5, _chainY[i]);
        ctx.lineTo(_chainX[i], _chainY[i] + 5); ctx.lineTo(_chainX[i] - 5, _chainY[i]);
        ctx.closePath(); ctx.fill(); ctx.stroke();
      }
      var br = (d.target.radius || 18) + 14 + (1 - fracP) * 18;
      ctx.translate(tx, ty); ctx.strokeStyle = INK; ctx.lineWidth = 6;
      ctx.beginPath(); ctx.moveTo(0, -br); ctx.lineTo(br, 0); ctx.lineTo(0, br); ctx.lineTo(-br, 0); ctx.closePath(); ctx.stroke();
      ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 2.6; ctx.stroke(); ctx.restore();
    }

    if (d && d.target && !d.target.dead && d.pullTimer <= 0) {
      var dtgt = d.target;
      // 1D 冲刺残影速度线 + 目标锁定硬墨准星环
      if (st.grazeTimer > 0 && G.game && G.game.player) {
        var gp = G.game.player, gpx = -d.uy, gpy = d.ux;
        ctx.save();
        ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(gp.x + gpx * 10 - d.ux * st.grazeDir * 44, gp.y + gpy * 10 - d.uy * st.grazeDir * 44);
        ctx.lineTo(gp.x + gpx * 10, gp.y + gpy * 10);
        ctx.moveTo(gp.x - gpx * 10 - d.ux * st.grazeDir * 44, gp.y - gpy * 10 - d.uy * st.grazeDir * 44);
        ctx.lineTo(gp.x - gpx * 10, gp.y - gpy * 10);
        ctx.stroke(); ctx.restore();
      }
      var lkr = (dtgt.radius || 18) + 11 + Math.sin(d.tickPhase * 2) * 2.5;
      ctx.save(); ctx.translate(dtgt.x, dtgt.y);
      ctx.strokeStyle = d.aiState === 'STUNNED' ? '#ffd166' : (d.aiState === 'TELEGRAPH' ? '#ff3654' : 'rgba(122, 60, 255, 0.85)');
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(0, -lkr); ctx.lineTo(lkr, 0); ctx.lineTo(0, lkr); ctx.lineTo(-lkr, 0); ctx.closePath();
      ctx.stroke(); ctx.restore();

      if (d.aiState === 'TELEGRAPH') {
        var flashOn = Math.floor(d.aiTimer * 24) % 2 === 0;
        var parryWindow = d.aiTimer <= 0.15;
        var ax = d.ux * d.chargeDir, ay = d.uy * d.chargeDir;
        var endX = d.ox + d.ux * (d.chargeDir > 0 ? d.maxS : d.minS), endY = d.oy + d.uy * (d.chargeDir > 0 ? d.maxS : d.minS);
        ctx.save();
        ctx.strokeStyle = INK; ctx.lineWidth = parryWindow ? 14 : 10; ctx.beginPath(); ctx.moveTo(dtgt.x, dtgt.y); ctx.lineTo(endX, endY); ctx.stroke();
        ctx.strokeStyle = parryWindow ? '#fff7d6' : (flashOn ? '#ff3654' : '#ffd166'); ctx.lineWidth = parryWindow ? 7 : 5; ctx.stroke();
        drawRailArrowhead(ctx, dtgt.x + ax * 48, dtgt.y + ay * 48, ax, ay, parryWindow ? '#ffffff' : (flashOn ? '#ff3654' : '#ffd166'));
        if (parryWindow) {
          ctx.translate(dtgt.x, dtgt.y);
          ctx.strokeStyle = INK; ctx.lineWidth = 6;
          ctx.beginPath(); ctx.arc(0, 0, (dtgt.radius || 18) + 22, 0, Math.PI * 2); ctx.stroke();
          ctx.strokeStyle = '#fff4c2'; ctx.lineWidth = 3; ctx.stroke();
        }
        ctx.restore();
      } else if (d.aiState === 'STUNNED') {
        ctx.save(); ctx.translate(dtgt.x, dtgt.y - (dtgt.radius || 18) - 42);
        ctx.font = '900 13px "Segoe UI", sans-serif'; ctx.textAlign = 'center';
        ctx.strokeStyle = INK; ctx.lineWidth = 4; ctx.strokeText('破防!', 0, 0);
        ctx.fillStyle = '#ffd166'; ctx.fillText('破防!', 0, 0); ctx.restore();
      }
    }

    if (_slashFx.active) {
      var sf = U.clamp(_slashFx.timer / Math.max(0.01, _slashFx.maxTimer), 0, 1), sl = 48 + (1 - sf) * 44;
      ctx.save(); ctx.translate(_slashFx.x, _slashFx.y); ctx.rotate(_slashFx.angle); ctx.globalAlpha = sf;
      ctx.beginPath(); ctx.moveTo(-sl, -sl * 0.48); ctx.lineTo(sl, sl * 0.48); ctx.moveTo(-sl, sl * 0.48); ctx.lineTo(sl, -sl * 0.48);
      ctx.strokeStyle = INK; ctx.lineWidth = 10 * sf + 2; ctx.stroke();
      ctx.strokeStyle = '#7A3CFF'; ctx.lineWidth = 5 * sf + 1; ctx.stroke();
      ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 2 * sf + 0.5; ctx.stroke(); ctx.restore();
    }

    if (_lockCallout.active) {
      // 玩家顶部已通过暗色胶囊浮窗展示 1D 锁敌提示，此处不再重复叠字覆盖 Boss 血条名牌
      _lockCallout.active = false;
    }

    var hideTags = !!(G.TimeFlow && G.TimeFlow.isPureMode && G.TimeFlow.isPureMode());
    var enemies = (G.game && G.game.enemies) || [];
    for (i = 0; i < enemies.length; i++) {
      var en = enemies[i]; if (!en || en.dead) continue;
      var tag = en.dimTag || '2.5D', col = (DIM_META[tag] && DIM_META[tag].color) || '#4ef2ff';
      ctx.save();
      if (isOffRailHostile(en)) ctx.globalAlpha = 0.25;
      if (!hideTags && st.dim === '2.5D' && tag === '3D') {
        ctx.strokeStyle = '#4ef2ff'; ctx.lineWidth = 2.4;
        ctx.beginPath(); ctx.arc(en.x, en.y, (en.radius || 15) + 9, 0, Math.PI * 2); ctx.stroke();
      }
      if (en.isSniper3D && en.sniperLockTimer > 0) {
        ctx.strokeStyle = '#ff3654'; ctx.lineWidth = 2.2; ctx.beginPath();
        ctx.moveTo(en.x, en.y); ctx.lineTo(en.x + Math.cos(en.sniperAimAngle) * 760, en.y + Math.sin(en.sniperAimAngle) * 760); ctx.stroke();
      }
      if (!hideTags) {
        var by = en.y - (en.radius || 16) - 24;
        ctx.fillStyle = INK; ctx.fillRect(en.x - 16, by - 9, 32, 13);
        ctx.strokeStyle = col; ctx.lineWidth = 1.4; ctx.strokeRect(en.x - 15.5, by - 8.5, 31, 12);
        ctx.fillStyle = col; ctx.font = '800 9.5px "Segoe UI", sans-serif'; ctx.textAlign = 'center';
        ctx.fillText(tag, en.x, by + 1);
      }
      ctx.restore();
    }
  }

  function drawScreenOverlay(ctx) {
    var vw = (G.game && G.game.viewW) || 1280, vh = (G.game && G.game.viewH) || 720;
    if (st.dim === '1D') {
      var barH = Math.round(vh * 0.105);
      if (_switchFx.active && _switchFx.dim === '1D') barH = Math.round(barH * Math.min(1, (1 - U.clamp(_switchFx.timer / _switchFx.maxTimer, 0, 1)) * 2.4));
      ctx.save(); ctx.fillStyle = INK; ctx.fillRect(0, 0, vw, barH); ctx.fillRect(0, vh - barH, vw, barH);
      ctx.fillStyle = '#f5c242'; ctx.fillRect(0, barH - 4, vw, 2); ctx.fillRect(0, vh - barH + 2, vw, 2);
      ctx.fillStyle = '#ff2a4b'; ctx.fillRect(0, barH - 2, vw, 2); ctx.fillRect(0, vh - barH, vw, 2); ctx.restore();
    }
    if (_switchFx.active) {
      var sp = 1 - U.clamp(_switchFx.timer / Math.max(0.01, _switchFx.maxTimer), 0, 1), sa = 1 - sp, cx = vw * 0.5, cy = vh * 0.5;
      ctx.save();
      if (_switchFx.dim === '3D') {
        var dr = 34 + sp * 90, off = 36 + (1 - sp) * 70;
        ctx.globalAlpha = sa * 0.9;
        ctx.beginPath(); ctx.moveTo(cx, cy - dr); ctx.lineTo(cx + dr, cy); ctx.lineTo(cx, cy + dr); ctx.lineTo(cx - dr, cy); ctx.closePath();
        ctx.strokeStyle = INK; ctx.lineWidth = 6; ctx.stroke(); ctx.strokeStyle = '#9beeff'; ctx.lineWidth = 2.6; ctx.stroke();
        ctx.strokeStyle = '#e6fbff'; ctx.lineWidth = 3; ctx.beginPath();
        ctx.moveTo(off, off + 28); ctx.lineTo(off, off); ctx.lineTo(off + 28, off);
        ctx.moveTo(vw - off - 28, off); ctx.lineTo(vw - off, off); ctx.lineTo(vw - off, off + 28);
        ctx.moveTo(off, vh - off - 28); ctx.lineTo(off, vh - off); ctx.lineTo(off + 28, vh - off);
        ctx.moveTo(vw - off - 28, vh - off); ctx.lineTo(vw - off, vh - off); ctx.lineTo(vw - off, vh - off - 28); ctx.stroke();
        ctx.globalAlpha = sa * 0.45; ctx.strokeStyle = '#4ef2ff'; ctx.lineWidth = 1.6; ctx.beginPath();
        ctx.moveTo(0, vh); ctx.lineTo(cx, cy + 40); ctx.moveTo(vw, vh); ctx.lineTo(cx, cy + 40); ctx.moveTo(cx, vh); ctx.lineTo(cx, cy + 40); ctx.stroke();
      } else if (_switchFx.dim === '2.5D') {
        var rr = 48 + sp * Math.max(vw, vh) * 0.56;
        ctx.globalAlpha = sa * 0.85; ctx.beginPath(); ctx.arc(cx, cy, rr, 0, Math.PI * 2);
        ctx.strokeStyle = INK; ctx.lineWidth = 8; ctx.stroke(); ctx.strokeStyle = '#F5B73B'; ctx.lineWidth = 3.2; ctx.stroke();
        ctx.globalAlpha = sa * 0.16; ctx.strokeStyle = '#F5B73B'; ctx.lineWidth = 1.2; ctx.beginPath();
        for (var gx = 80; gx < vw; gx += 120) { ctx.moveTo(gx, 0); ctx.lineTo(gx, vh); }
        for (var gy = 80; gy < vh; gy += 120) { ctx.moveTo(0, gy); ctx.lineTo(vw, gy); }
        ctx.stroke();
      } else if (_switchFx.dim === '1D') {
        if (_switchFx.timer > _switchFx.maxTimer - 0.05) { ctx.globalAlpha = 0.72; ctx.fillStyle = INK; ctx.fillRect(0, 0, vw, vh); }
        ctx.globalAlpha = sa; ctx.beginPath();
        ctx.moveTo(0, vh * 0.28); ctx.lineTo(vw * 0.34, vh * 0.36); ctx.lineTo(vw * 0.62, vh * 0.24); ctx.lineTo(vw, vh * 0.34);
        ctx.moveTo(0, vh * 0.62); ctx.lineTo(vw * 0.28, vh * 0.56); ctx.lineTo(vw * 0.72, vh * 0.68); ctx.lineTo(vw, vh * 0.58);
        ctx.moveTo(vw * 0.14, vh); ctx.lineTo(vw * 0.48, vh * 0.48); ctx.lineTo(vw * 0.84, 0);
        ctx.lineWidth = 7; ctx.strokeStyle = INK; ctx.stroke();
        ctx.lineWidth = 3; ctx.strokeStyle = '#7A3CFF'; ctx.stroke();
        ctx.lineWidth = 1.4; ctx.strokeStyle = '#ffd166'; ctx.stroke();
      }
      ctx.restore();
    }
    if (_unlockFx.active) {
      var up = U.clamp(_unlockFx.timer / Math.max(0.01, _unlockFx.maxTimer), 0, 1), bw = Math.min(480, vw - 48), bh = 42;
      var bx = vw * 0.5 - bw * 0.5, by = 82;
      ctx.save(); ctx.globalAlpha = up * 0.28; ctx.fillStyle = '#7A3CFF'; ctx.fillRect(0, 0, vw, vh);
      ctx.globalAlpha = Math.min(1, up * 2.2); ctx.fillStyle = INK; ctx.fillRect(bx, by, bw, bh);
      ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 2.6; ctx.strokeRect(bx + 2, by + 2, bw - 4, bh - 4);
      ctx.fillStyle = '#7A3CFF'; ctx.fillRect(bx + 2, by + 2, 6, bh - 4); ctx.fillRect(bx + bw - 8, by + 2, 6, bh - 4);
      ctx.font = '900 16px "Segoe UI", "Microsoft YaHei", sans-serif'; ctx.textAlign = 'center';
      ctx.fillStyle = '#ffd166'; ctx.fillText('维度裂隙开启 · 1D斗牛已解封!', vw * 0.5, by + 27); ctx.restore();
    }
    if (st.ultFxTimer > 0) {
      var a = U.clamp(st.ultFxTimer / 0.45, 0, 1);
      ctx.save(); ctx.globalAlpha = a * 0.55; ctx.fillStyle = INK; ctx.fillRect(0, 0, vw, vh);
      ctx.globalAlpha = a; ctx.beginPath();
      ctx.moveTo(0, vh * 0.58); ctx.lineTo(vw * 0.36, vh * 0.44); ctx.lineTo(vw * 0.66, vh * 0.54); ctx.lineTo(vw, vh * 0.38);
      ctx.strokeStyle = '#c46bff'; ctx.lineWidth = 6; ctx.stroke();
      ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 2; ctx.stroke(); ctx.restore();
    }
  }

  function syncHud() {
    if (!st.dimHudBound) cacheDom();
    if (!dom.root) return;
    var meta = DIM_META[st.dim] || DIM_META['2.5D'];
    var pureFree = !!(G.TimeFlow && G.TimeFlow.isPureMode && G.TimeFlow.isPureMode());
    var unlocked = !!(pureFree || st.duelUnlocked || (G.M14 && G.M14.canUse1DDuel && G.M14.canUse1DDuel()));
    dom.root.className = 'dim-hud ' + meta.cls + (unlocked && st.ultCharge >= 100 ? ' ult-ready' : '') + (unlocked ? ' is-unlocked' : ' is-locked') + (G.M14 && G.M14.isOverdrive && G.M14.isOverdrive() ? ' is-overdrive' : '');
    if (dom.state) dom.state.textContent = meta.label;
    if (dom.counter) dom.counter.textContent = unlocked ? meta.hint : '击杀4敌满维压(100)解封 [3] 斗牛';
    if (dom.cdFill) dom.cdFill.style.width = Math.round(U.clamp(1 - st.switchCd / SWITCH_CD, 0, 1) * 100) + '%';
    if (dom.ultText) dom.ultText.textContent = !unlocked ? '降维锁死 · 待维压满/裂隙' : (st.ultCharge >= 100 ? '降维强拉就绪! [X]' : ('降维打击 ' + Math.round(st.ultCharge) + '%'));
    if (dom.ultFill) dom.ultFill.style.width = Math.round(st.ultCharge) + '%';
    if (dom.k3d) dom.k3d.classList.toggle('is-active', st.dim === '3D');
    if (dom.k25d) dom.k25d.classList.toggle('is-active', st.dim === '2.5D');
    if (dom.k1d) { dom.k1d.classList.toggle('is-active', st.dim === '1D'); dom.k1d.classList.toggle('is-locked', !unlocked); }
    if (dom.lock1d) dom.lock1d.textContent = pureFree ? '1D斗牛' : (unlocked ? '1D' : '1D锁');
    if (G.M14 && G.M14.syncHud) G.M14.syncHud();
  }

  function reset() {
    st.dim = '3D'; st.switchCd = 0; st.ultCharge = 0; st.ultFxTimer = 0; st.duelUnlocked = false;
    st.duel = null; st.grazeTimer = 0; st.grazeInvuln = 0; st.grazeExitInvuln = 0; st.entryInvuln = 0;
    st.grazeCd = 0; st.dashGrazed = false; st.counterReady = false;
    st.surgeTimer = 0; st.surgeKind = ''; st.wheelDebounce = 0;
    _switchFx.active = false; _unlockFx.active = false; _slashFx.active = false; _lockCallout.active = false;
    clearAfterimages();
    if (G.DimCinema && G.DimCinema.resetRun) G.DimCinema.resetRun();
    var p = G.game && G.game.player; if (p) { p.z = 0; p.vz = 0; }
    syncHud();
  }

  G.DimWar = {
    reset: reset, getDim: getDim, isIn1D: isIn1D, isDuelUnlocked: isDuelUnlocked,
    resetSwitchCd: function () { st.switchCd = 0; syncHud(); },
    toggle3D2D: toggle3D2D,
    getSurgeTimer: function () { return st.surgeTimer || 0; },
    getSurgeFireRateMult: function () { return st.surgeTimer > 0 ? (st.surgeKind === '2.5D' ? 1.18 : 1.12) : 1.0; },
    enterBossCrimson1D: enterBossCrimson1D,
    isDuelTarget: isDuelTarget, isOffRailHostile: isOffRailHostile, isUltFreezeActive: isUltFreezeActive,
    isGrazeInvuln: isGrazeInvuln, isPlayer1DInvuln: isPlayer1DInvuln, shouldIgnoreContactDamage: shouldIgnoreContactDamage,
    getDuel: getDuel, getTargetZoom: getTargetZoom, get1DFireAngle: get1DFireAngle,
    hasDashGrazed: function () { return !!st.dashGrazed; },
    findBestDuelTargetOnScreen: findBestDuelTargetOnScreen, getCounterMultiplier: getCounterMultiplier,
    switchDim: switchDim, exit1D: exit1D, tryJump: tryJump, tryBullfightGraze: tryBullfightGraze,
    apply1DMovement: apply1DMovement, handleEnemyUpdate: handleEnemyUpdate, resolveCover1D: resolveCover1D,
    shouldBlockProjectile: shouldBlockProjectile, assignEnemyDim: assignEnemyDim,
    modifyPlayerDamage: modifyPlayerDamage, tryUltimate: tryUltimate, getUltCharge: getUltCharge,
    setUltCharge: setUltCharge, onEnemyKilled: onEnemyKilled, update: update,
    drawGround: drawGround, drawWorld: drawWorld, drawScreenOverlay: drawScreenOverlay,
    syncHud: syncHud, getPoolStats: getPoolStats
  };
})();
