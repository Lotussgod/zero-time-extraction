(function () {
  var G = (window.G = window.G || {});
  var U = G.Util;
  var INK = '#0A0D12';

  var MOMENTUM_MAX = 100, MOMENTUM_PER_KILL = 25;
  var OVERCLOCK_DUR = 25.0, OVERCLOCK_MULT = 1.8, OVERCLOCK_WAVE_GAP = 5.0;
  var DECODE_RANGE = 110, DECODE_DUR = 0.7;
  var SALVAGE_RANGE = 110, SALVAGE_DUR = 0.45;
  var SCAN_HIGHLIGHT_DUR = 2.0, DIM_MARK_DUR = 4.0, SHOCKWAVE_RADIUS = 180;
  var TIER_RANK = { red: 4, purple: 3, green: 2, white: 1 };
  var TIER_COLOR = { white: '#f2f6ff', green: '#4dff88', purple: '#ffd166', red: '#ff4d5e' };

  // 预分配固定对象池（热路径零 GC）
  var DECODE_CAP = 16, BEAM_CAP = 12, RING_CAP = 12, SHARD_CAP = 48;
  var _decodePool = [], _beamPool = [], _ringPool = [], _shardPool = [], _i;
  for (_i = 0; _i < DECODE_CAP; _i++) _decodePool.push({ active: false, item: null, x: 0, y: 0, timer: 0, tickMask: 0, bobPhase: _i * 1.1 });
  for (_i = 0; _i < BEAM_CAP; _i++) _beamPool.push({ active: false, x: 0, y: 0, color: '#ffd166', timer: 0, maxTimer: 0.9, width: 32 });
  for (_i = 0; _i < RING_CAP; _i++) _ringPool.push({ active: false, kind: 'scan', x: 0, y: 0, r: 0, maxR: 220, color: '#9beeff', subColor: '#ffffff', timer: 0, maxTimer: 0.45 });
  for (_i = 0; _i < SHARD_CAP; _i++) _shardPool.push({ active: false, x: 0, y: 0, vx: 0, vy: 0, ang: 0, vang: 0, size: 5, color: '#ffae34', timer: 0, maxTimer: 0.5 });

  // 预计算关卡倍率缓存（Stage 1..24 零 GC 且并发引用互不覆盖）
  var _stageScaleCache = [];
  for (_i = 0; _i <= 24; _i++) {
    if (_i <= 1) _stageScaleCache.push({ hp: 1.0, atk: 1.0, spd: 1.0, loot: 1.0 });
    else if (_i === 2) _stageScaleCache.push({ hp: 1.35, atk: 1.20, spd: 1.05, loot: 1.30 });
    else _stageScaleCache.push({
      hp: 1.35 * Math.pow(2, _i - 2),
      atk: 1.20 * Math.pow(1.40, _i - 2),
      spd: Math.min(1.40, 1.05 + 0.07 * (_i - 2)),
      loot: 1.30 * Math.pow(1.50, _i - 2)
    });
  }
  var _scaleFallback = { hp: 1.0, atk: 1.0, spd: 1.0, loot: 1.0 };
  var _stackOut = { dmgMult: 1.0, rateBonus: 0, critBonus: 0, pierceBonus: 0, burstSplash: false, shieldOnKill: 0, tier: 0 };
  var _summaryOut = { dmgMult: 1.0, rateBonus: 0, critBonus: 0, pierceBonus: 0, burstSplash: false, shieldOnKill: 0, tier: 0, maxStack: 1 };
  var _safeBoxOut = { saved: false, fromInsurance: false, cashGain: 0, name: '' };
  var _smartCandidates = [];

  var st = {
    stage: 1, lastSweptDrops: 0, momentum: 0, overdrive: false, overdriveBannerTimer: 0,
    scanHighlightTimer: 0, nextGuaranteedCrit: false, pendingExitShockwave: false,
    safeBox: null, runSettled: false, raidCash: 0, salvageEarned: 0,
    salvageKeyDown: false, salvageTarget: null, salvageProgress: 0,
    lastLoadoutMods: null, lastLoadoutTrinkets: null, lastHeroId: null,
    overclock: { active: false, timer: 0, maxTimer: OVERCLOCK_DUR, completed: false, mult: 1.0, waveTimer: 0 },
    bounty: { id: '', title: '', rewardText: '', rewardType: 'cash', rewardCash: 0, progress: 0, goal: 1, done: false, flashTimer: 0, touchedTrap: false },
    hudBound: false
  };
  var dom = {};

  function cacheDom() {
    dom = {
      bountyHud: document.getElementById('m14-bounty-hud'), bountyText: document.getElementById('m14-bounty-text'),
      stageText: document.getElementById('m14-stage-text'), safeBoxHud: document.getElementById('m14-safebox-hud'),
      raidCashHud: document.getElementById('m14-raidcash-hud'), momText: document.getElementById('m14-mom-text'),
      momFill: document.getElementById('m14-mom-fill'), goSafeBox: document.getElementById('go-safebox'),
      goZeigFill: document.getElementById('go-zeig-fill'), goZeigText: document.getElementById('go-zeig-text'),
      goQuickBtn: document.getElementById('go-quick-restart-btn'), extSafeBox: document.getElementById('extract-safebox'),
      extZeigFill: document.getElementById('extract-zeig-fill'), extZeigText: document.getElementById('extract-zeig-text'),
      extQuickBtn: document.getElementById('extract-quick-restart-btn')
    };
    st.hudBound = true;
  }

  function formatMoney(n) { return '¥' + Math.round(n || 0).toLocaleString('en-US'); }
  function cloneSubstat(sub) {
    if (!sub || typeof sub !== 'object' || !sub.key) return null;
    return { key: String(sub.key), label: String(sub.label || sub.key), value: Number(sub.value) || 0 };
  }
  function cloneCleanItem(item) {
    if (!item || !item.id) return null;
    var q = item.quality || item.tier || 'white', cat = item.category || 'mod';
    return {
      uid: typeof item.uid === 'number' && isFinite(item.uid) ? Math.floor(item.uid) : 0,
      id: String(item.id), templateId: String(item.templateId || item.id), name: String(item.name || item.id),
      tier: String(q), quality: String(q), category: String(cat),
      weight: Number(item.weight) || 0, value: Number(item.value) || 0,
      overclock: cat === 'mod' && q === 'red' ? Math.max(0, Math.floor(item.overclock || 0)) : 0,
      substat: cat === 'mod' && q === 'red' ? cloneSubstat(item.substat) : null,
      stack: 1, stacks: 1, insured: !!item.insured, fromLoadout: !!item.fromLoadout
    };
  }

  // ==================== 对象池操作 ====================
  function clearPools() {
    var i;
    for (i = 0; i < DECODE_CAP; i++) { _decodePool[i].active = false; _decodePool[i].item = null; _decodePool[i].timer = 0; _decodePool[i].tickMask = 0; }
    for (i = 0; i < BEAM_CAP; i++) _beamPool[i].active = false;
    for (i = 0; i < RING_CAP; i++) _ringPool[i].active = false;
    for (i = 0; i < SHARD_CAP; i++) _shardPool[i].active = false;
  }

  function spawnRing(kind, x, y, maxR, color, subColor, dur) {
    var slot = null, minT = 999;
    for (var i = 0; i < RING_CAP; i++) {
      var r = _ringPool[i];
      if (!r.active) { slot = r; break; }
      if (r.timer < minT) { minT = r.timer; slot = r; }
    }
    if (!slot) return;
    slot.active = true; slot.kind = kind || 'scan'; slot.x = x; slot.y = y; slot.r = 12; slot.maxR = maxR || 200;
    slot.color = color || '#9beeff'; slot.subColor = subColor || '#ffffff'; slot.maxTimer = dur || 0.45; slot.timer = slot.maxTimer;
  }

  function spawnBeam(x, y, color, width, dur) {
    var slot = null, minT = 999;
    for (var i = 0; i < BEAM_CAP; i++) {
      var b = _beamPool[i];
      if (!b.active) { slot = b; break; }
      if (b.timer < minT) { minT = b.timer; slot = b; }
    }
    if (!slot) return;
    slot.active = true; slot.x = x; slot.y = y; slot.color = color || '#ffd166';
    slot.width = width || 34; slot.maxTimer = dur || 0.95; slot.timer = slot.maxTimer;
  }

  function spawnShards(x, y, color, count, speed) {
    var spawned = 0, spd = speed || 190;
    for (var i = 0; i < SHARD_CAP && spawned < count; i++) {
      var s = _shardPool[i];
      if (s.active) continue;
      var ang = Math.random() * Math.PI * 2, v = spd * (0.45 + Math.random() * 0.75);
      s.active = true; s.x = x; s.y = y; s.vx = Math.cos(ang) * v; s.vy = Math.sin(ang) * v - 40;
      s.ang = ang; s.vang = (Math.random() - 0.5) * 14; s.size = 4 + Math.random() * 4.5;
      s.color = color || '#ffae34'; s.maxTimer = 0.36 + Math.random() * 0.24; s.timer = s.maxTimer;
      spawned++;
    }
  }

  function getPoolStats() {
    var dAct = 0, bAct = 0, rAct = 0, sAct = 0, i;
    for (i = 0; i < DECODE_CAP; i++) if (_decodePool[i].active) dAct++;
    for (i = 0; i < BEAM_CAP; i++) if (_beamPool[i].active) bAct++;
    for (i = 0; i < RING_CAP; i++) if (_ringPool[i].active) rAct++;
    for (i = 0; i < SHARD_CAP; i++) if (_shardPool[i].active) sAct++;
    return { decodeCap: DECODE_CAP, decodeLen: _decodePool.length, decodeActive: dAct, beamCap: BEAM_CAP, beamLen: _beamPool.length, beamActive: bAct, ringCap: RING_CAP, ringLen: _ringPool.length, ringActive: rAct, shardCap: SHARD_CAP, shardLen: _shardPool.length, shardActive: sAct };
  }

  // ==================== 真实计价 & 1格自动安全箱 ====================
  function getExtractPrice(item) {
    if (!item) return 0;
    if (item.category === 'trinket') return (G.Stash && G.Stash.getSellPrice) ? Math.max(0, Math.round(G.Stash.getSellPrice(item))) : 3000;
    if (G.Items && G.Items.getItemValue) {
      var iv = G.Items.getItemValue(item);
      if (iv > 0) return Math.round(iv);
    }
    return (G.Stash && G.Stash.getSellPrice) ? Math.max(0, Math.round(G.Stash.getSellPrice(item))) : 0;
  }
  function getSalvageValue(item) { return Math.max(1, Math.floor(getExtractPrice(item) / 3)); }
  function itemScore(item) { return item ? ((TIER_RANK[item.quality || item.tier || 'white'] || 0) * 1000000 + getExtractPrice(item)) : -1; }

  function evaluateSafeBox(item) {
    if (!item || !item.id) return st.safeBox;
    if (!st.safeBox || itemScore(item) > itemScore(st.safeBox)) {
      st.safeBox = cloneCleanItem(item);
      syncHud();
    }
    return st.safeBox;
  }
  function evalListSafeBox(arr) {
    if (!arr) return;
    for (var i = 0; i < arr.length; i++) evaluateSafeBox(arr[i]);
  }
  function refreshSafeBoxFromInventory() {
    var inv = G.game && G.game.inventory;
    if (!inv) return st.safeBox;
    evalListSafeBox(inv.combatMods);
    evalListSafeBox(inv.trinkets);
    evalListSafeBox(inv.pack);
    return st.safeBox;
  }

  function settleDeathSafeBox(recoveredFromInsurance) {
    _safeBoxOut.saved = false; _safeBoxOut.fromInsurance = false; _safeBoxOut.cashGain = 0; _safeBoxOut.name = '';
    if (!st.safeBox || !G.Stash || !G.Stash.getData) return _safeBoxOut;
    var save = G.Stash.getData();
    if (!save) return _safeBoxOut;
    var sb = st.safeBox;
    _safeBoxOut.name = (G.Items && G.Items.getItemDisplayName) ? G.Items.getItemDisplayName(sb) : sb.name;

    if (sb.fromLoadout) {
      var alreadyRec = false;
      if (recoveredFromInsurance && recoveredFromInsurance.length) {
        for (var i = 0; i < recoveredFromInsurance.length; i++) {
          if (recoveredFromInsurance[i] && recoveredFromInsurance[i].uid === sb.uid) { alreadyRec = true; break; }
        }
      }
      if (alreadyRec) { _safeBoxOut.saved = true; _safeBoxOut.fromInsurance = true; return _safeBoxOut; }
      var rawBack = G.Stash.serializeItem(sb);
      if (rawBack) {
        rawBack.insured = false; rawBack.uid = G.nextUid++;
        if (rawBack.category === 'trinket') save.stashTrinkets.push(rawBack); else save.stashMods.push(rawBack);
        G.Stash.save();
        _safeBoxOut.saved = true;
      }
      return _safeBoxOut;
    }
    if (sb.category === 'valuable') {
      var cashVal = getExtractPrice(sb);
      save.cash += cashVal; G.Stash.save();
      _safeBoxOut.saved = true; _safeBoxOut.cashGain = cashVal;
      return _safeBoxOut;
    }
    var rawNew = G.Stash.serializeItem(sb);
    if (rawNew) {
      rawNew.insured = false; rawNew.uid = G.nextUid++;
      if (rawNew.category === 'trinket') save.stashTrinkets.push(rawNew); else save.stashMods.push(rawNew);
      G.Stash.save();
      _safeBoxOut.saved = true;
    }
    return _safeBoxOut;
  }

  // ==================== 维压 & 维裂过载 ====================
  function getMomentum() { return st.momentum; }
  function setMomentum(val) {
    st.momentum = st.overdrive ? MOMENTUM_MAX : U.clamp(Math.round(Number(val) || 0), 0, MOMENTUM_MAX);
    syncHud();
  }
  function isOverdrive() { return !!st.overdrive; }
  function canUse1DDuel() { return st.overdrive || st.momentum >= MOMENTUM_MAX; }
  function consume1DMomentum() { st.momentum = st.overdrive ? MOMENTUM_MAX : 0; syncHud(); }
  function getDimSwitchCdMult() { return st.overdrive ? 0.5 : 1.0; }
  function getGrazeCounterMult() { return st.overdrive ? 2.5 : 2.0; }

  function activateOverdrive() {
    if (st.overdrive) return false;
    st.overdrive = true; st.momentum = MOMENTUM_MAX; st.overdriveBannerTimer = 2.4;
    if (G.game) {
      if (G.game.addShake) G.game.addShake(8);
      if (G.game.spawnPlayerText) G.game.spawnPlayerText('维裂过载 OVERDRIVE! 1D永久解锁', '#ffd166', 17);
      if (G.game.player) spawnRing('overdrive', G.game.player.x, G.game.player.y, 260, '#7A3CFF', '#ffd166', 0.55);
    }
    if (G.SFX) G.SFX.play('dimSwitch1d');
    syncHud();
    return true;
  }

  // ==================== 跨维连携 / 扫描 / 印记 / 清弹幕 ====================
  function trigger3DScan(x, y) { st.scanHighlightTimer = SCAN_HIGHLIGHT_DUR; spawnRing('scan', x, y, 520, '#9beeff', '#4ef2ff', 0.50); }
  function applyDimMark(enemy) {
    if (!enemy || enemy.dead) return;
    enemy.dimMarkTimer = DIM_MARK_DUR;
    advanceBounty('wood_peek_2', 1);
  }
  function detonateDimMark(enemy) {
    if (!enemy || enemy.dead || !(enemy.dimMarkTimer > 0)) return 0;
    enemy.dimMarkTimer = 0;
    var dmg = Math.round(Math.max(0, (enemy.shield || 0) + (enemy.hp || 0)) * 0.20);
    if (enemy.isBoss && enemy.maxHp > 0) dmg = Math.min(dmg, Math.floor(enemy.maxHp * 0.12));
    dmg = Math.max(1, dmg);
    st.nextGuaranteedCrit = true;
    var sh = enemy.shield || 0;
    if (sh > 0) {
      var abs = Math.min(sh, dmg); enemy.shield = sh - abs;
      if (dmg - abs > 0) enemy.hp = Math.max(1, enemy.hp - (dmg - abs));
    } else enemy.hp = Math.max(1, enemy.hp - dmg);
    spawnRing('detonate', enemy.x, enemy.y, 130, '#7A3CFF', '#ffd166', 0.42);
    spawnShards(enemy.x, enemy.y, '#c46bff', 12, 240);
    spawnShards(enemy.x, enemy.y, '#ffd166', 8, 220);
    if (G.game) {
      if (G.game.addHitstop) G.game.addHitstop(0.05);
      if (G.game.addShake) G.game.addShake(10);
      if (G.game.spawnText) G.game.spawnText(enemy.x, enemy.y - (enemy.radius || 18) - 36, '维裂引爆! -' + dmg, '#ffd166', 18);
    }
    if (G.SFX) G.SFX.play('blast');
    advanceBounty('dim_detonate_2', 1);
    return dmg;
  }
  function consumeNextGuaranteedCrit() { if (!st.nextGuaranteedCrit) return false; st.nextGuaranteedCrit = false; return true; }
  function markExit1DShockwave() { st.pendingExitShockwave = true; }
  function consumeExit1DShockwave() { if (!st.pendingExitShockwave) return false; st.pendingExitShockwave = false; return true; }

  function triggerExit1DShockwave(x, y) {
    spawnRing('shockwave', x, y, SHOCKWAVE_RADIUS, '#ffd166', '#4ef2ff', 0.38);
    spawnShards(x, y, '#ffd166', 10, 220);
    var cleared = 0, bullets = G.game && G.game.bullets;
    if (bullets) {
      for (var i = bullets.length - 1; i >= 0; i--) {
        var b = bullets[i];
        if (!b || b.isPlayer || b.dead) continue;
        var dx = b.x - x, dy = b.y - y;
        if (dx * dx + dy * dy <= SHOCKWAVE_RADIUS * SHOCKWAVE_RADIUS) { b.dead = true; cleared++; }
      }
    }
    if (G.game) {
      if (G.game.addShake) G.game.addShake(7);
      if (G.game.spawnPlayerText) G.game.spawnPlayerText('震荡清弹 ×' + cleared, '#9beeff', 15);
    }
    return cleared;
  }

  // ==================== 维晶滚雪球 ====================
  function countSnowballList(arr) {
    if (!arr) return 0;
    var c = 0;
    for (var i = 0; i < arr.length; i++) {
      var it = arr[i];
      if (it && (it.category === 'valuable' || it.tier === 'green' || it.tier === 'purple' || it.tier === 'red')) c++;
    }
    return c;
  }
  function getSnowballCount() {
    var inv = G.game && G.game.inventory;
    if (!inv) return 0;
    return countSnowballList(inv.pack) + countSnowballList(inv.combatMods) + countSnowballList(inv.trinkets);
  }
  function getSnowballGrazeCritBonus() { return Math.min(0.40, getSnowballCount() * 0.05); }
  function getSnowballAlertMult() { return 1 + Math.min(0.24, getSnowballCount() * 0.03); }

  // ==================== 传送门三键互斥 & [G] 超频坍缩 ====================
  function isNearPortal() {
    var b = G.M3 && G.M3.beacon, p = G.game && G.game.player;
    return !!(!(!b || b.completed || !p) && U.dist(p.x, p.y, b.x, b.y) <= Math.max((b.radius || 180) + 36, 200));
  }
  function isPortalEscapeLocked() { return !!st.overclock.active; }

  function tryPortalOverclock() {
    if (G.state !== 'PLAYING' || !isNearPortal() || st.overclock.active) return false;
    if (st.overclock.completed) {
      if (G.game && G.game.spawnPlayerText) G.game.spawnPlayerText('本层超频已完成 · 收益 ×1.8', '#ffd166', 14);
      return false;
    }
    st.overclock.active = true; st.overclock.timer = OVERCLOCK_DUR; st.overclock.maxTimer = OVERCLOCK_DUR; st.overclock.waveTimer = 1.5;
    activateOverdrive();
    if (G.game && G.game.spawnPlayerText) G.game.spawnPlayerText('超频坍缩启动! 守住25s ([E]/[H]锁定)', '#ff4d5e', 17);
    if (G.SFX) G.SFX.play('alarm');
    return true;
  }

  function spawnOverclockWave() {
    var b = G.M3 && G.M3.beacon;
    if (!b || !G.game || !G.Enemy || G.game.enemies.length >= ((G.CFG.wave && G.CFG.wave.maxAlive) || 65)) return;
    var w = G.CFG.world;
    for (var i = 0; i < 3; i++) {
      var ang = Math.random() * Math.PI * 2, dist = 230 + Math.random() * 140;
      var en = new G.Enemy(U.clamp(b.x + Math.cos(ang) * dist, 60, w.width - 60), U.clamp(b.y + Math.sin(ang) * dist, 60, w.height - 60), i === 0 ? 'ranged' : 'melee', G.game.wave || 1);
      if (G.DimWar && G.DimWar.assignEnemyDim) G.DimWar.assignEnemyDim(en);
      if (i === 0 && G.Items && G.Items.applyElite) G.Items.applyElite(en);
      G.game.enemies.push(en);
    }
    spawnRing('overclock', b.x, b.y, 170, '#ff4d5e', '#ffd166', 0.45);
  }

  function completePortalOverclock() {
    st.overclock.active = false; st.overclock.timer = 0; st.overclock.completed = true; st.overclock.mult = OVERCLOCK_MULT;
    var b = G.M3 && G.M3.beacon;
    var px = b ? b.x : (G.game.player ? G.game.player.x : 1800), py = b ? b.y : (G.game.player ? G.game.player.y : 1800);
    if (G.Items && G.Items.rollCombatMod) {
      var redItem = G.Items.rollCombatMod('red');
      if (redItem) { evaluateSafeBox(redItem); spawnDecodeCrate(redItem, px + 36, py); }
    }
    spawnBeam(px, py, '#ff4d5e', 56, 1.35);
    spawnRing('overdrive', px, py, 260, '#ffd166', '#ff4d5e', 0.60);
    if (G.game) { if (G.game.addShake) G.game.addShake(11); if (G.game.spawnPlayerText) G.game.spawnPlayerText('超频成功! 结算×1.8 · 保底红装掉落', '#ffd166', 18); }
    if (G.SFX) G.SFX.play('decodeRedChord');
    advanceBounty('overclock_1', 1);
  }

  function tryPortalExtract() {
    if (G.state !== 'PLAYING' || !isNearPortal()) return false;
    if (isPortalEscapeLocked()) { if (G.game && G.game.spawnPlayerText) G.game.spawnPlayerText('超频倒计时中 · [E]已锁定!', '#ff4d5e', 15); return false; }
    return !!(G.M3 && G.M3.triggerBeaconExtract && G.M3.triggerBeaconExtract());
  }

  function tryPortalDescend(opts) {
    if (!(opts && opts.force) && (G.state !== 'PLAYING' || !isNearPortal())) return false;
    if (isPortalEscapeLocked()) { if (G.game && G.game.spawnPlayerText) G.game.spawnPlayerText('超频倒计时中 · [H]已锁定!', '#ff4d5e', 15); return false; }
    return descendStage();
  }

  // ==================== M14.1 关卡翻倍 & 下潜重置 ====================
  function getStage() { return st.stage; }
  function getStageScaling(s) {
    var n = Math.max(1, Math.floor(s != null ? s : st.stage));
    if (n <= 24) return _stageScaleCache[n];
    _scaleFallback.hp = 1.35 * Math.pow(2, n - 2);
    _scaleFallback.atk = 1.20 * Math.pow(1.40, n - 2);
    _scaleFallback.spd = Math.min(1.40, 1.05 + 0.07 * (n - 2));
    _scaleFallback.loot = 1.30 * Math.pow(1.50, n - 2);
    return _scaleFallback;
  }

  function descendStage(opts) {
    var game = G.game, p = game && game.player;
    if (!game || !p) return false;
    if (G.DimWar && G.DimWar.isIn1D && G.DimWar.isIn1D()) G.DimWar.exit1D('2.5D');
    p.z = 0; p.vz = 0; cancelSalvage(true);
    var swept = 0;
    for (var di = 0; di < DECODE_CAP; di++) if (_decodePool[di].active) swept += 1;
    if (G.Items && G.Items.clearGroundDrops) swept += G.Items.clearGroundDrops();
    else { swept += (game.drops ? game.drops.length : 0); game.drops = []; }
    if (G.M3 && G.M3.cores) swept += G.M3.cores.length;
    if (G.M15 && G.M15.clearGroundDrops) swept += G.M15.clearGroundDrops();
    if (G.M15 && G.M15.resetRouletteForContinue) G.M15.resetRouletteForContinue();
    st.lastSweptDrops = swept;
    game.enemies = []; game.bullets = []; game.drops = []; game.chests = [];
    game.particles = []; game.texts = []; game.afterimages = []; clearPools();
    if (G.M3) {
      G.M3.raiders = []; G.M3.cores = []; G.M3.pendingAirdrops = []; G.M3.beacon = null;
      G.M3.wantedActive = false; G.M3.wantedTriggeredThisRound = false; G.M3.nextBeaconWave = (game.wave || 1) + 2;
      if (G.M3.resetBeaconAmbushState) G.M3.resetBeaconAmbushState(true);
    }
    if (G.BossRadar && G.BossRadar.reset) G.BossRadar.reset();
    if (G.Events && G.Events.reset) G.Events.reset();
    if (G.Scene && G.Scene.clearDecals) G.Scene.clearDecals();
    if (G.Shrines && G.Shrines.respawnForDeepDive) G.Shrines.respawnForDeepDive();
    if (G.VoidCore && G.VoidCore.onDeepDive) G.VoidCore.onDeepDive();
    if (G.Tactical && G.Tactical.onDeepDive) G.Tactical.onDeepDive();
    if (G.ContractsPod && G.ContractsPod.onDeepDive) G.ContractsPod.onDeepDive();
    if (G.SynergyCombo && G.SynergyCombo.onDeepDive) G.SynergyCombo.onDeepDive();
    st.overdrive = false; st.overdriveBannerTimer = 0; st.momentum = 0; st.scanHighlightTimer = 0; st.pendingExitShockwave = false;
    st.overclock.active = false; st.overclock.timer = 0; st.overclock.completed = false; st.overclock.mult = 1.0; st.overclock.waveTimer = 0;
    st.stage += 1;
    var healRatio = (opts && opts.healRatio != null) ? opts.healRatio : 0.25;
    p.shield = p.maxShield || 0; p.shieldRegenTimer = 0; p.hp = Math.min(p.stats.maxHp, p.hp + p.stats.maxHp * healRatio);
    if (opts && opts.protectTime > 0) p.protectInvuln = Math.max(p.protectInvuln || 0, opts.protectTime);
    var w = G.CFG.world;
    p.x = w.width * 0.5; p.y = w.height * 0.5; game.camera.x = p.x; game.camera.y = p.y;
    if (G.Cover && G.Cover.onDeepDive) G.Cover.onDeepDive();
    if (G.Cover && G.Cover.clearNear) G.Cover.clearNear(p.x, p.y, 200);
    if (G.DimCinema && G.DimCinema.reanchor2D) {
      G.DimCinema.reanchor2D(p, G.Cover && G.Cover.getAllWallsFor2D ? G.Cover.getAllWallsFor2D() : null, game.enemies);
    }
    if (G.Cover && G.Cover.getTraps) {
      var traps = G.Cover.getTraps();
      for (var ti = traps.length - 1; ti >= 0; ti--) if (U.dist(traps[ti].x, traps[ti].y, p.x, p.y) < 180) traps.splice(ti, 1);
    }
    if (G.Items && G.Items.topUpChests) G.Items.topUpChests(G.CFG.loot.chestStart);
    if (G.M3 && G.M3.spawnFurnace) G.M3.spawnFurnace();
    if (G.BossRadar && G.BossRadar.onStageEnter) G.BossRadar.onStageEnter(st.stage);
    if (G.M15 && G.M15.onStageEnter) G.M15.onStageEnter(st.stage);
    spawnRing('overdrive', p.x, p.y, 240, '#4ef2ff', '#ffd166', 0.55);
    if (!(opts && opts.quiet) && game.spawnPlayerText) {
      var sweepTxt = swept > 0 ? (' · 扫荡清空 ' + swept + ' 掉落') : ' · 战场已扫荡';
      game.spawnPlayerText('下潜 STAGE ' + st.stage + sweepTxt + ' · 敌血 ' + getStageScaling(st.stage).hp.toFixed(2) + 'x', '#ffd166', 17);
    }
    if (G.SFX) G.SFX.play('dimSwitch25d');
    syncHud();
    return true;
  }

  // ==================== M14.1 同源零负重叠加 & 智能掉率 ====================
  function getWeaponStackBonus(stack) {
    var n = Math.max(1, Math.floor(stack || 1));
    _stackOut.dmgMult = Math.min(20, Math.pow(1.22, n - 1));
    _stackOut.rateBonus = Math.min(0.64, 0.08 * (n - 1));
    _stackOut.critBonus = n >= 3 ? 0.10 : 0;
    _stackOut.pierceBonus = n >= 5 ? 1 : 0;
    _stackOut.burstSplash = n >= 5;
    _stackOut.shieldOnKill = n >= 8 ? 8 : 0;
    _stackOut.tier = n >= 8 ? 3 : (n >= 5 ? 2 : (n >= 3 ? 1 : 0));
    return _stackOut;
  }
  function getCombatStackSummary(combatMods) {
    var rateBonus = 0, critBonus = 0, pierceBonus = 0, burstSplash = false, shieldOnKill = 0, tier = 0, maxStack = 1, extraStacks = 0;
    if (combatMods) {
      for (var i = 0; i < combatMods.length; i++) {
        var m = combatMods[i];
        if (!m || m.category !== 'mod') continue;
        var s = Math.max(1, Math.floor(m.stack || m.stacks || 1));
        if (s > maxStack) maxStack = s;
        if (s > 1) {
          extraStacks += (s - 1);
          var b = getWeaponStackBonus(s);
          rateBonus = Math.min(0.64, rateBonus + b.rateBonus);
          if (b.critBonus > critBonus) critBonus = b.critBonus;
          if (b.pierceBonus > pierceBonus) pierceBonus = b.pierceBonus;
          if (b.burstSplash) burstSplash = true;
          if (b.shieldOnKill > shieldOnKill) shieldOnKill = b.shieldOnKill;
          if (b.tier > tier) tier = b.tier;
        }
      }
    }
    // 严禁多槽指数连乘导致 Boss 秒杀：主槽按 1.22^(maxStack-1)，其余槽额外层数线性 +10% 加算，总封顶 12x
    var primaryMult = Math.pow(1.22, Math.max(0, maxStack - 1));
    var otherExtra = Math.max(0, extraStacks - Math.max(0, maxStack - 1));
    _summaryOut.dmgMult = Math.min(12.0, primaryMult + otherExtra * 0.10);
    _summaryOut.rateBonus = rateBonus; _summaryOut.critBonus = critBonus;
    _summaryOut.pierceBonus = pierceBonus; _summaryOut.burstSplash = burstSplash; _summaryOut.shieldOnKill = shieldOnKill;
    _summaryOut.tier = tier; _summaryOut.maxStack = maxStack;
    return _summaryOut;
  }

  function findSameTemplateOwned(templateId) {
    var inv = G.game && G.game.inventory;
    if (!templateId || !inv) return null;
    var i, m;
    if (inv.combatMods) for (i = 0; i < inv.combatMods.length; i++) { m = inv.combatMods[i]; if (m && m.category === 'mod' && (m.templateId || m.id) === templateId) return m; }
    if (inv.pack) for (i = 0; i < inv.pack.length; i++) { m = inv.pack[i]; if (m && m.category === 'mod' && (m.templateId || m.id) === templateId) return m; }
    return null;
  }

  function tryZeroWeightStack(incomingItem) {
    if (!incomingItem || incomingItem.category !== 'mod') return null;
    var existing = findSameTemplateOwned(incomingItem.templateId || incomingItem.id);
    if (!existing) return null;
    var nextStack = Math.max(1, Math.floor(existing.stack || existing.stacks || 1)) + Math.max(1, Math.floor(incomingItem.stack || incomingItem.stacks || 1));
    existing.stack = nextStack; existing.stacks = nextStack;
    if (G.Items && G.Items.recalcStats) G.Items.recalcStats();
    evaluateSafeBox(existing);
    var p = G.game && G.game.player;
    if (p) { spawnRing('fusion', p.x, p.y, 92, '#ffd166', '#c46bff', 0.36); spawnShards(p.x, p.y, '#ffd166', 10, 180); }
    if (G.game && G.game.spawnPlayerText) G.game.spawnPlayerText('同源融合! ' + existing.name + ' ×' + nextStack + ' (零负重)', '#ffd166', 16);
    if (G.SFX) G.SFX.play('fusion');
    return existing;
  }

  function collectSmartCandidates(arr, tier) {
    if (!arr) return;
    for (var i = 0; i < arr.length; i++) {
      var m = arr[i];
      if (m && m.category === 'mod' && (!tier || m.tier === tier)) _smartCandidates.push(m.templateId || m.id);
    }
  }
  function pickSmartTemplateId(tier) {
    if (st.stage < 2 || Math.random() >= 0.35) return null;
    var inv = G.game && G.game.inventory;
    if (!inv) return null;
    _smartCandidates.length = 0;
    collectSmartCandidates(inv.combatMods, tier);
    collectSmartCandidates(inv.pack, tier);
    return _smartCandidates.length ? _smartCandidates[Math.floor(Math.random() * _smartCandidates.length)] : null;
  }

  // ==================== 0.7s 悬念解码箱 ====================
  function spawnDecodeCrate(item, x, y) {
    if (!item) return null;
    if (G.Items && G.Items.enforceStageRedCap) item = G.Items.enforceStageRedCap(item, { isFreshLoot: true });
    var slot = null;
    for (var i = 0; i < DECODE_CAP; i++) if (!_decodePool[i].active) { slot = _decodePool[i]; break; }
    if (!slot) { if (G.Items && G.Items.spawnDrop) G.Items.spawnDrop(item, x, y, Math.random() * Math.PI * 2, { isFreshLoot: true }); return null; }
    var w = G.CFG.world;
    slot.active = true; slot.item = item; slot.x = U.clamp(x, 80, w.width - 80); slot.y = U.clamp(y, 80, w.height - 80); slot.timer = 0; slot.tickMask = 0;
    return slot;
  }

  function completeDecodeCrate(crate) {
    var item = crate.item, cx = crate.x, cy = crate.y;
    crate.active = false; crate.item = null; crate.timer = 0; crate.tickMask = 0;
    if (!item) return;
    var col = TIER_COLOR[item.tier || item.quality || 'white'] || '#f2f6ff';
    spawnBeam(cx, cy, col, item.tier === 'red' ? 54 : 36, item.tier === 'red' ? 1.25 : 0.85);
    spawnRing('decode', cx, cy, item.tier === 'red' ? 150 : 95, col, '#ffffff', 0.40);
    spawnShards(cx, cy, col, item.tier === 'red' ? 16 : 8, 220);
    if (G.Items && G.Items.spawnDrop) G.Items.spawnDrop(item, cx, cy, Math.random() * Math.PI * 2, { instant: true, isFreshLoot: true });
    if (G.game) { if (G.game.addHitstop) G.game.addHitstop(0.04); if (G.game.addShake) G.game.addShake(item.tier === 'red' ? 9 : 4); }
    if (G.SFX) G.SFX.play(item.tier === 'red' ? 'decodeRedChord' : 'pickup');
  }

  // ==================== 每局微悬赏 ====================
  function initBounty(raidIndex) {
    var r = Math.max(0, Math.floor(raidIndex || 0)), b = st.bounty;
    b.progress = 0; b.done = false; b.flashTimer = 0; b.touchedTrap = false;
    if (r === 0) { b.id = 'wood_peek_2'; b.title = '隔开放式木板穿射命中 2 次'; b.rewardText = '¥2,000'; b.rewardType = 'cash'; b.rewardCash = 2000; b.goal = 2; }
    else if (r === 1) { b.id = 'graze_break_1'; b.title = '1D斗牛擦身破防 1 次'; b.rewardText = '随机绿模组'; b.rewardType = 'greenMod'; b.rewardCash = 0; b.goal = 1; }
    else {
      var pick = (r - 2) % 4;
      if (pick === 0) { b.id = 'dim_detonate_2'; b.title = '触发「维裂引爆」2 次'; b.rewardText = '¥3,000'; b.rewardType = 'cash'; b.rewardCash = 3000; b.goal = 2; }
      else if (pick === 1) { b.id = 'overclock_1'; b.title = '完成 1 次超频坍缩'; b.rewardText = '¥4,500'; b.rewardType = 'cash'; b.rewardCash = 4500; b.goal = 1; }
      else if (pick === 2) { b.id = 'no_trap_elite_1'; b.title = '不踩陷阱击杀精英或Boss'; b.rewardText = '¥3,500'; b.rewardType = 'cash'; b.rewardCash = 3500; b.goal = 1; }
      else { b.id = 'salvage_1'; b.title = '原地回收无法带走装备 1 次'; b.rewardText = '¥2,500'; b.rewardType = 'cash'; b.rewardCash = 2500; b.goal = 1; }
    }
  }
  function advanceBounty(id, amount) {
    var b = st.bounty;
    if (b.done || b.id !== id) return false;
    b.progress = Math.min(b.goal, b.progress + (amount || 1));
    if (b.progress >= b.goal) {
      b.done = true; b.flashTimer = 1.6;
      if (b.rewardType === 'cash') addRaidCash(b.rewardCash);
      else if (b.rewardType === 'greenMod' && G.Items && G.Items.rollCombatMod && G.Items.acquireItem) {
        var gm = G.Items.rollCombatMod('green');
        if (gm) { G.Items.acquireItem(gm); evaluateSafeBox(gm); }
      }
      if (G.game && G.game.spawnPlayerText) G.game.spawnPlayerText('悬赏完成! 获得 ' + b.rewardText, '#4dff88', 17);
      if (G.SFX) G.SFX.play('eventDone');
      syncHud(); return true;
    }
    syncHud(); return false;
  }
  function onPlayerHitTrap() { st.bounty.touchedTrap = true; }
  function onEnemyKilled(enemy) {
    if (!enemy) return;
    if (!st.overdrive) st.momentum = Math.min(MOMENTUM_MAX, st.momentum + MOMENTUM_PER_KILL);
    if ((enemy.isElite || enemy.isBoss) && !st.bounty.touchedTrap) advanceBounty('no_trap_elite_1', 1);
    syncHud();
  }

  // ==================== 原地 1/3 长按回收系统 ====================
  function addRaidCash(amount) { var v = Math.max(0, Math.floor(amount || 0)); if (v > 0) { st.raidCash += v; syncHud(); } }
  function getRaidCash() { return st.raidCash; }
  function getOverclockMult() { return st.overclock.mult || 1.0; }

  function canSalvageGroundItem(dropOrItem) {
    if (!dropOrItem) return false;
    var item = dropOrItem.item || dropOrItem;
    if (!item || !item.id || dropOrItem._undecoded || item._undecoded || item._salvaged || item.fromLoadout) return false;
    if (item.category !== 'mod' && item.category !== 'trinket') return false;
    var inv = G.game && G.game.inventory;
    if (!inv || !G.Items) return false;
    var load = G.Items.carryLoad(), cap = G.Items.carryCap();
    if (item.category === 'mod') {
      if (findSameTemplateOwned(item.templateId || item.id)) return false;
      var slotFull = G.canEquipCombatMod ? !G.canEquipCombatMod(inv.combatMods, item.tier) : true;
      return slotFull && ((load + (item.weight || 0) > cap) || (load >= cap));
    }
    return inv.trinkets.length >= ((G.CFG.loot && G.CFG.loot.jewelrySlots) || 2) && load >= cap;
  }

  function findNearestSalvageDrop() {
    var p = G.game && G.game.player, drops = G.game && G.game.drops;
    if (!p || !drops || !drops.length) return null;
    var best = null, bestD = SALVAGE_RANGE + 0.001;
    for (var i = 0; i < drops.length; i++) {
      var dr = drops[i];
      if (!dr || !canSalvageGroundItem(dr)) continue;
      var d = U.dist(p.x, p.y, dr.x, dr.y);
      if (d <= SALVAGE_RANGE && d < bestD) { bestD = d; best = dr; }
    }
    return best;
  }
  function cancelSalvage(resetKey) { st.salvageProgress = 0; st.salvageTarget = null; if (resetKey !== false) st.salvageKeyDown = false; }
  function setSalvageKey(down) { if (down) st.salvageKeyDown = true; else cancelSalvage(true); }

  function completeSalvage(drop) {
    if (!drop || !drop.item || drop.item._salvaged) { cancelSalvage(false); return 0; }
    var val = getSalvageValue(drop.item);
    drop.item._salvaged = true;
    var drops = G.game && G.game.drops;
    if (drops) { var idx = drops.indexOf(drop); if (idx >= 0) drops.splice(idx, 1); }
    addRaidCash(val); st.salvageEarned += val;
    spawnShards(drop.x, drop.y, '#ffae34', 14, 210);
    spawnRing('salvage', drop.x, drop.y, 72, '#ffd166', '#ffae34', 0.30);
    if (G.game && G.game.spawnText) G.game.spawnText(drop.x, drop.y - 24, '原地回收 +' + formatMoney(val), '#ffd166', 16);
    if (G.SFX) G.SFX.play('salvageDone');
    advanceBounty('salvage_1', 1);
    st.salvageProgress = 0; st.salvageTarget = null;
    return val;
  }

  function updateSalvage(dt) {
    if (G.state !== 'PLAYING' || (G.DimWar && G.DimWar.isIn1D && G.DimWar.isIn1D())) { cancelSalvage(false); return; }
    if (!st.salvageKeyDown) { st.salvageProgress = 0; st.salvageTarget = null; return; }
    var p = G.game && G.game.player;
    if (!p) { cancelSalvage(false); return; }
    var tgt = st.salvageTarget, drops = G.game && G.game.drops;
    if (!tgt || !tgt.item || tgt.item._salvaged || !drops || drops.indexOf(tgt) < 0 || !canSalvageGroundItem(tgt) || U.dist(p.x, p.y, tgt.x, tgt.y) > SALVAGE_RANGE) {
      tgt = findNearestSalvageDrop(); st.salvageTarget = tgt; st.salvageProgress = 0;
    }
    if (!tgt) return;
    st.salvageProgress = Math.min(SALVAGE_DUR, st.salvageProgress + dt);
    if (st.salvageProgress >= SALVAGE_DUR) completeSalvage(tgt);
  }

  // ==================== 结算增强 & 极速再来一局 ====================
  function updateZeigarnikDom(fillEl, textEl) {
    if (!fillEl || !textEl) return;
    var b = st.bounty;
    if (!b.done && b.goal > 0) {
      fillEl.style.width = Math.max(8, U.clamp((b.progress / b.goal) * 100, 0, 100)) + '%';
      textEl.textContent = '微悬赏未完：' + b.title + ' (' + b.progress + '/' + b.goal + ') · 赏 ' + b.rewardText;
    } else {
      var cash = (G.Stash && G.Stash.getData) ? (G.Stash.getData().cash || 0) : 0;
      var goal = cash < 3000 ? 3000 : (cash < 5000 ? 5000 : 12000);
      var label = goal === 3000 ? '红装洗练' : (goal === 5000 ? '红装超频+1' : '高阶超频+2');
      var gap = Math.max(0, goal - cash);
      fillEl.style.width = U.clamp((cash / goal) * 100, 6, 100) + '%';
      textEl.textContent = gap > 0 ? ('距军械库【' + label + '】仅差 ' + formatMoney(gap)) : ('已达成军械库【' + label + '】储备！');
    }
  }
  function renderDeathSettlement(sbRes) {
    if (!st.hudBound) cacheDom();
    if (dom.goSafeBox) {
      if (sbRes && sbRes.saved) {
        dom.goSafeBox.textContent = sbRes.cashGain > 0
          ? ('安全箱已抢救: ' + sbRes.name + ' (+' + formatMoney(sbRes.cashGain) + ')')
          : ('安全箱已抢救: ' + sbRes.name + (sbRes.fromInsurance ? ' (已由保险归还本体)' : ' (已安全入库 ×1)'));
        dom.goSafeBox.classList.add('is-saved');
      } else {
        dom.goSafeBox.textContent = '安全箱: 本局无额外可抢救战利品';
        dom.goSafeBox.classList.remove('is-saved');
      }
    }
    updateZeigarnikDom(dom.goZeigFill, dom.goZeigText);
  }
  function renderExtractSettlement() {
    if (!st.hudBound) cacheDom();
    if (dom.extSafeBox) {
      var multTxt = st.overclock.mult > 1.01 ? (' · 超频倍率 ×' + st.overclock.mult.toFixed(1)) : '';
      var cashTxt = st.raidCash > 0 ? (' · 回收/悬赏 +' + formatMoney(Math.round(st.raidCash * st.overclock.mult))) : '';
      dom.extSafeBox.textContent = (st.safeBox ? ('安全箱锁定: ' + st.safeBox.name) : '安全箱: 空') + multTxt + cashTxt;
    }
    updateZeigarnikDom(dom.extZeigFill, dom.extZeigText);
  }
  function reequipIfOwned(rawList) {
    if (!rawList || !rawList.length || !G.Stash || !G.Stash.equipFromStash) return;
    var save = G.Stash.getData ? G.Stash.getData() : null;
    if (!save) return;
    for (var i = 0; i < rawList.length; i++) {
      var target = rawList[i];
      if (!target || typeof target.uid !== 'number') continue;
      var inLoadout = false, k;
      for (k = 0; k < save.loadoutMods.length; k++) if (save.loadoutMods[k].uid === target.uid) { inLoadout = true; break; }
      if (!inLoadout) for (k = 0; k < save.loadoutTrinkets.length; k++) if (save.loadoutTrinkets[k].uid === target.uid) { inLoadout = true; break; }
      if (!inLoadout) G.Stash.equipFromStash(target.uid);
    }
  }
  function quickRestart(btnEl) {
    if (btnEl && btnEl.blur) btnEl.blur();
    if (typeof document !== 'undefined' && document.activeElement && document.activeElement.blur) document.activeElement.blur();
    var goOv = document.getElementById('gameover-overlay'), extOv = document.getElementById('extract-overlay');
    if (goOv) goOv.classList.add('hidden');
    if (extOv) extOv.classList.add('hidden');
    if (st.lastHeroId && G.Stash && G.Stash.setSelectedHero) G.Stash.setSelectedHero(st.lastHeroId);
    // 严格防复制：仅重新装备真实仍在仓库/出战栏中的 uid，并走原子 launchRaid
    if (G.Stash && G.Stash.launchRaid) {
      reequipIfOwned(st.lastLoadoutMods);
      reequipIfOwned(st.lastLoadoutTrinkets);
      var res = G.Stash.launchRaid();
      if (res && res.ok) return;
      // 现金不足保费时取消保险并重新原子开局
      if (G.Stash.getData) {
        var sd = G.Stash.getData();
        if (sd) {
          var j;
          for (j = 0; j < sd.loadoutMods.length; j++) sd.loadoutMods[j].insured = false;
          for (j = 0; j < sd.loadoutTrinkets.length; j++) sd.loadoutTrinkets[j].insured = false;
        }
      }
      var res2 = G.Stash.launchRaid();
      if (res2 && res2.ok) return;
    }
    if (G.game && G.game.reset) G.game.reset();
  }

  // ==================== 更新 & 渲染 ====================
  function update(dt) {
    if (st.overdriveBannerTimer > 0) st.overdriveBannerTimer = Math.max(0, st.overdriveBannerTimer - dt);
    if (st.scanHighlightTimer > 0) st.scanHighlightTimer = Math.max(0, st.scanHighlightTimer - dt);
    if (st.bounty.flashTimer > 0) st.bounty.flashTimer = Math.max(0, st.bounty.flashTimer - dt);
    var enemies = G.game && G.game.enemies, i;
    if (enemies) {
      for (i = 0; i < enemies.length; i++) if (enemies[i] && !enemies[i].dead && enemies[i].dimMarkTimer > 0) enemies[i].dimMarkTimer = Math.max(0, enemies[i].dimMarkTimer - dt);
    }
    var raiders = G.M3 && G.M3.raiders;
    if (raiders) {
      for (i = 0; i < raiders.length; i++) if (raiders[i] && !raiders[i].dead && raiders[i].dimMarkTimer > 0) raiders[i].dimMarkTimer = Math.max(0, raiders[i].dimMarkTimer - dt);
    }
    if (st.overclock.active) {
      st.overclock.timer = Math.max(0, st.overclock.timer - dt);
      st.overclock.waveTimer -= dt;
      if (st.overclock.waveTimer <= 0 && st.overclock.timer > 1.5) { st.overclock.waveTimer = OVERCLOCK_WAVE_GAP; spawnOverclockWave(); }
      if (st.overclock.timer <= 0) completePortalOverclock();
    }
    var p = G.game && G.game.player;
    for (i = 0; i < DECODE_CAP; i++) {
      var cr = _decodePool[i];
      if (!cr.active) continue;
      cr.bobPhase += dt * 4.2;
      if (p && U.dist(p.x, p.y, cr.x, cr.y) <= DECODE_RANGE) {
        cr.timer += dt;
        if (cr.timer >= 0.2 && !(cr.tickMask & 1)) { cr.tickMask |= 1; if (G.SFX) G.SFX.play('decodeTick1'); }
        if (cr.timer >= 0.4 && !(cr.tickMask & 2)) { cr.tickMask |= 2; if (G.SFX) G.SFX.play('decodeTick2'); }
        if (cr.timer >= 0.6 && !(cr.tickMask & 4)) { cr.tickMask |= 4; if (G.SFX) G.SFX.play('decodeTick3'); }
        if (cr.timer >= DECODE_DUR) completeDecodeCrate(cr);
      } else if (cr.timer > 0) { cr.timer = Math.max(0, cr.timer - dt * 0.6); if (cr.timer < 0.2) cr.tickMask = 0; }
    }
    for (i = 0; i < BEAM_CAP; i++) if (_beamPool[i].active && (_beamPool[i].timer -= dt) <= 0) _beamPool[i].active = false;
    for (i = 0; i < RING_CAP; i++) if (_ringPool[i].active && (_ringPool[i].timer -= dt) <= 0) _ringPool[i].active = false;
    for (i = 0; i < SHARD_CAP; i++) {
      var sh = _shardPool[i];
      if (!sh.active) continue;
      sh.x += sh.vx * dt; sh.y += sh.vy * dt; sh.vy += 260 * dt; sh.vx *= 0.96; sh.ang += sh.vang * dt;
      if ((sh.timer -= dt) <= 0) sh.active = false;
    }
    updateSalvage(dt);
  }

  function drawGround(ctx) {
    for (var i = 0; i < RING_CAP; i++) {
      var rg = _ringPool[i];
      if (!rg.active) continue;
      var prog = 1 - U.clamp(rg.timer / Math.max(0.01, rg.maxTimer), 0, 1);
      var rad = 14 + (rg.maxR - 14) * (1 - (1 - prog) * (1 - prog));
      ctx.save(); ctx.globalAlpha = 1 - prog;
      ctx.strokeStyle = INK; ctx.lineWidth = rg.kind === 'shockwave' ? 9 : 6;
      ctx.beginPath(); ctx.arc(rg.x, rg.y, rad, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = rg.color; ctx.lineWidth = rg.kind === 'shockwave' ? 4.2 : 2.6; ctx.stroke();
      ctx.strokeStyle = rg.subColor; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.arc(rg.x, rg.y, Math.max(2, rad - 4), 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
    var p = G.game && G.game.player, sbCnt = getSnowballCount();
    if (p && sbCnt > 0 && G.state === 'PLAYING') {
      ctx.save(); ctx.globalAlpha = Math.min(0.45, 0.14 + sbCnt * 0.035);
      ctx.strokeStyle = '#c46bff'; ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.radius + 13 + Math.min(18, sbCnt * 2.2), 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
  }

  function drawWorld(ctx) {
    var i, now = (G.game && G.game.elapsed) || 0;
    for (i = 0; i < BEAM_CAP; i++) {
      var bm = _beamPool[i];
      if (!bm.active) continue;
      var ba = U.clamp(bm.timer / Math.max(0.01, bm.maxTimer), 0, 1), hw = bm.width * 0.5 * (0.55 + ba * 0.55);
      ctx.save(); ctx.globalAlpha = ba * 0.88;
      ctx.fillStyle = INK; ctx.fillRect(bm.x - hw - 3, bm.y - 460, (hw + 3) * 2, 460);
      ctx.fillStyle = bm.color; ctx.fillRect(bm.x - hw, bm.y - 460, hw * 2, 460);
      ctx.fillStyle = '#ffffff'; ctx.fillRect(bm.x - hw * 0.3, bm.y - 460, hw * 0.6, 460);
      var sy0 = bm.y - ((1 - ba) * 240 + 40);
      ctx.fillStyle = '#ffd166'; ctx.strokeStyle = INK; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(bm.x, sy0 - 9); ctx.lineTo(bm.x + 7, sy0); ctx.lineTo(bm.x, sy0 + 9); ctx.lineTo(bm.x - 7, sy0); ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.restore();
    }
    for (i = 0; i < DECODE_CAP; i++) {
      var cr = _decodePool[i];
      if (!cr.active || !cr.item) continue;
      var col = TIER_COLOR[cr.item.tier || 'white'] || '#f2f6ff', frac = U.clamp(cr.timer / DECODE_DUR, 0, 1);
      ctx.save(); ctx.translate(cr.x, cr.y + Math.sin(cr.bobPhase) * 3);
      ctx.fillStyle = '#151c2c'; ctx.strokeStyle = INK; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(0, -16); ctx.lineTo(16, 0); ctx.lineTo(0, 16); ctx.lineTo(-16, 0); ctx.closePath();
      ctx.fill(); ctx.stroke(); ctx.strokeStyle = col; ctx.lineWidth = 2.2; ctx.stroke();
      ctx.fillStyle = col; ctx.font = '900 12px "Segoe UI", sans-serif'; ctx.textAlign = 'center'; ctx.fillText('?', 0, 4);
      ctx.strokeStyle = INK; ctx.lineWidth = 6.5;
      ctx.beginPath(); ctx.arc(0, 0, 24, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * Math.max(0.06, frac)); ctx.stroke();
      ctx.strokeStyle = col; ctx.lineWidth = 3.2; ctx.stroke();
      // 0.2s / 0.4s / 0.6s 节拍刻度
      ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 2;
      for (var tk = 0; tk < 3; tk++) {
        var ta = -Math.PI * 0.5 + ((tk + 1) * 0.2 / DECODE_DUR) * Math.PI * 2;
        ctx.beginPath(); ctx.moveTo(Math.cos(ta) * 20, Math.sin(ta) * 20); ctx.lineTo(Math.cos(ta) * 28, Math.sin(ta) * 28); ctx.stroke();
      }
      ctx.restore();
    }
    var enemies = G.game && G.game.enemies;
    var bestDuel = (canUse1DDuel() && G.DimWar && G.DimWar.findBestDuelTargetOnScreen) ? G.DimWar.findBestDuelTargetOnScreen() : null;
    var in1D = !!(G.DimWar && G.DimWar.isIn1D && G.DimWar.isIn1D());
    if (enemies) {
      for (i = 0; i < enemies.length; i++) {
        var en = enemies[i];
        if (!en || en.dead) continue;
        if (st.scanHighlightTimer > 0) {
          ctx.save(); ctx.globalAlpha = U.clamp(st.scanHighlightTimer / 0.5, 0, 1);
          ctx.strokeStyle = '#9beeff'; ctx.lineWidth = 2.6;
          ctx.beginPath(); ctx.arc(en.x, en.y, (en.radius || 16) + 7, 0, Math.PI * 2); ctx.stroke();
          ctx.restore();
        }
        if (en.dimMarkTimer > 0) {
          ctx.save(); ctx.translate(en.x, en.y - (en.radius || 16) - 38);
          ctx.fillStyle = '#7A3CFF'; ctx.strokeStyle = INK; ctx.lineWidth = 2.6;
          ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(8, 0); ctx.lineTo(0, 8); ctx.lineTo(-8, 0); ctx.closePath();
          ctx.fill(); ctx.stroke(); ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 1.4; ctx.stroke();
          ctx.restore();
        }
        if (en === bestDuel && !in1D) {
          var by = en.y - (en.radius || 16) - 44 + Math.sin(now * 9) * 3;
          ctx.save(); ctx.font = '900 11.5px "Segoe UI", "Microsoft YaHei", sans-serif'; ctx.textAlign = 'center';
          ctx.fillStyle = INK; ctx.fillRect(en.x - 32, by - 12, 64, 16);
          ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 1.6; ctx.strokeRect(en.x - 32, by - 12, 64, 16);
          ctx.fillStyle = '#ffd166'; ctx.fillText('[3] 斗牛!', en.x, by);
          ctx.restore();
        }
      }
    }
    for (i = 0; i < SHARD_CAP; i++) {
      var sh = _shardPool[i];
      if (!sh.active) continue;
      ctx.save(); ctx.globalAlpha = U.clamp(sh.timer / Math.max(0.01, sh.maxTimer), 0, 1);
      ctx.translate(sh.x, sh.y); ctx.rotate(sh.ang);
      ctx.fillStyle = sh.color; ctx.strokeStyle = INK; ctx.lineWidth = 1.4;
      ctx.fillRect(-sh.size * 0.5, -sh.size * 0.35, sh.size, sh.size * 0.7);
      ctx.strokeRect(-sh.size * 0.5, -sh.size * 0.35, sh.size, sh.size * 0.7);
      ctx.restore();
    }
    var salDrop = st.salvageTarget || findNearestSalvageDrop();
    if (salDrop && salDrop.item && G.state === 'PLAYING' && !in1D) {
      var label = '背包已满 · [长按C] 原地回收 +' + formatMoney(getSalvageValue(salDrop.item)) + ' (1/3)';
      ctx.save(); ctx.font = '800 11.5px "Segoe UI", "Microsoft YaHei", sans-serif';
      var tw = Math.max(180, ctx.measureText(label).width + 18), lx = salDrop.x - tw * 0.5, ly = salDrop.y - 44;
      ctx.fillStyle = 'rgba(10, 13, 18, 0.94)'; ctx.fillRect(lx, ly, tw, 22);
      ctx.strokeStyle = INK; ctx.lineWidth = 3; ctx.strokeRect(lx, ly, tw, 22);
      ctx.strokeStyle = '#ffae34'; ctx.lineWidth = 1.5; ctx.strokeRect(lx + 1, ly + 1, tw - 2, 20);
      ctx.fillStyle = '#ffd166'; ctx.textAlign = 'center'; ctx.fillText(label, salDrop.x, ly + 15);
      if (st.salvageProgress > 0 && st.salvageTarget === salDrop) {
        var sp = U.clamp(st.salvageProgress / SALVAGE_DUR, 0, 1);
        ctx.strokeStyle = INK; ctx.lineWidth = 7;
        ctx.beginPath(); ctx.arc(salDrop.x, salDrop.y, 24, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * sp); ctx.stroke();
        ctx.strokeStyle = '#ffae34'; ctx.lineWidth = 3.6; ctx.stroke();
      }
      ctx.restore();
    }
  }

  function drawScreenOverlay(ctx) {
    var vw = (G.game && G.game.viewW) || 1280, vh = (G.game && G.game.viewH) || 720;
    if (st.overclock.active) {
      var pulse = 0.25 + Math.abs(Math.sin(((G.game && G.game.elapsed) || 0) * 6)) * 0.28;
      var bw = 340, bx = vw * 0.5 - bw * 0.5, by = 18;
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 54, 84, ' + pulse.toFixed(2) + ')'; ctx.lineWidth = 14; ctx.strokeRect(7, 7, vw - 14, vh - 14);
      ctx.fillStyle = INK; ctx.fillRect(bx, by, bw, 36);
      ctx.strokeStyle = '#ff4d5e'; ctx.lineWidth = 2.4; ctx.strokeRect(bx, by, bw, 36);
      ctx.font = '900 14px "Segoe UI", "Microsoft YaHei", sans-serif'; ctx.textAlign = 'center';
      ctx.fillStyle = '#ffd166'; ctx.fillText('超频坍缩 ' + st.overclock.timer.toFixed(1) + 's · [E]/[H] 已锁定', vw * 0.5, by + 23);
      ctx.restore();
    }
    if (st.overdriveBannerTimer > 0) {
      var oa = U.clamp(st.overdriveBannerTimer / 0.5, 0, 1), obw = Math.min(416, Math.max(296, vw - 460)), obx = vw * 0.5 - obw * 0.5, oby = 74;
      ctx.save(); ctx.globalAlpha = oa;
      ctx.fillStyle = INK; ctx.fillRect(obx, oby, obw, 38);
      ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 2.5; ctx.strokeRect(obx + 1, oby + 1, obw - 2, 36);
      ctx.fillStyle = '#7A3CFF'; ctx.fillRect(obx + 2, oby + 2, 9, 34); ctx.fillRect(obx + obw - 11, oby + 2, 9, 34);
      ctx.fillStyle = '#ffd166'; ctx.fillRect(obx + 13, oby + 4, 4, 4); ctx.fillRect(obx + obw - 17, oby + 30, 4, 4);
      ctx.font = (obw < 360 ? '900 13px' : '900 15px') + ' "Segoe UI", "Microsoft YaHei", sans-serif'; ctx.textAlign = 'center';
      ctx.fillStyle = '#ffd166'; ctx.fillText(obw < 360 ? '维裂过载 OVERDRIVE · 冷却-50%' : '维裂过载 · OVERDRIVE (冷却-50% / 擦身2.5x)', vw * 0.5, oby + 24);
      ctx.restore();
    }
  }

  function syncHud() {
    if (!st.hudBound) cacheDom();
    if (dom.stageText) { var sc = getStageScaling(st.stage); dom.stageText.textContent = 'STAGE ' + st.stage + ' · 敌血 ' + sc.hp.toFixed(sc.hp >= 10 ? 1 : 2) + 'x'; }
    if (dom.bountyText) {
      var b = st.bounty;
      dom.bountyText.textContent = b.done ? ('✓ 悬赏达成: ' + b.rewardText) : ('悬赏: ' + b.title + ' (' + b.progress + '/' + b.goal + ') → ' + b.rewardText);
      if (dom.bountyHud) dom.bountyHud.classList.toggle('is-done', !!b.done);
    }
    if (dom.safeBoxHud) dom.safeBoxHud.textContent = st.safeBox ? ('安全箱: ' + st.safeBox.name) : '安全箱: 空';
    if (dom.raidCashHud) dom.raidCashHud.textContent = '待撤现金 ' + formatMoney(st.raidCash) + (st.overclock.mult > 1.01 ? (' ×' + st.overclock.mult.toFixed(1)) : '');
    if (dom.momText) dom.momText.textContent = st.overdrive ? 'OVERDRIVE 过载锁定' : ('维压 ' + Math.round(st.momentum) + '/100');
    if (dom.momFill) dom.momFill.style.width = (st.overdrive ? 100 : U.clamp(st.momentum, 0, 100)) + '%';
  }

  function reset(raidIndex, loadoutMods, loadoutTrinkets) {
    st.stage = 1; st.momentum = 0; st.overdrive = false; st.overdriveBannerTimer = 0;
    st.scanHighlightTimer = 0; st.nextGuaranteedCrit = false; st.pendingExitShockwave = false;
    st.safeBox = null; st.runSettled = false; st.raidCash = 0; st.salvageEarned = 0;
    cancelSalvage(true);
    st.overclock.active = false; st.overclock.timer = 0; st.overclock.completed = false; st.overclock.mult = 1.0; st.overclock.waveTimer = 0;
    if (Array.isArray(loadoutMods)) st.lastLoadoutMods = loadoutMods.slice();
    if (Array.isArray(loadoutTrinkets)) st.lastLoadoutTrinkets = loadoutTrinkets.slice();
    st.lastHeroId = (G.Stash && G.Stash.getSelectedHero) ? G.Stash.getSelectedHero() : 'rifleman';
    var idx = raidIndex != null ? raidIndex : ((G.Stash && G.Stash.getData && G.Stash.getData().career) ? G.Stash.getData().career.raids : 0);
    initBounty(idx || 0); clearPools(); syncHud();
  }

  cacheDom();
  if (dom.goQuickBtn && !dom.goQuickBtn._m14Bound) {
    dom.goQuickBtn._m14Bound = true;
    dom.goQuickBtn.addEventListener('click', function () { quickRestart(dom.goQuickBtn); });
  }
  if (dom.extQuickBtn && !dom.extQuickBtn._m14Bound) {
    dom.extQuickBtn._m14Bound = true;
    dom.extQuickBtn.addEventListener('click', function () {
      if (G.M15 && G.M15.resolveRouletteIfSpinning) G.M15.resolveRouletteIfSpinning();
      if (G.Stash && G.Stash.settleExtraction) G.Stash.settleExtraction();
      quickRestart(dom.extQuickBtn);
    });
  }

  G.M14 = {
    reset: reset, update: update, drawGround: drawGround, drawWorld: drawWorld, drawScreenOverlay: drawScreenOverlay,
    syncHud: syncHud, getPoolStats: getPoolStats,
    getMomentum: getMomentum, setMomentum: setMomentum, isOverdrive: isOverdrive, canUse1DDuel: canUse1DDuel,
    consume1DMomentum: consume1DMomentum, activateOverdrive: activateOverdrive,
    getDimSwitchCdMult: getDimSwitchCdMult, getGrazeCounterMult: getGrazeCounterMult,
    trigger3DScan: trigger3DScan, applyDimMark: applyDimMark, detonateDimMark: detonateDimMark,
    consumeNextGuaranteedCrit: consumeNextGuaranteedCrit, markExit1DShockwave: markExit1DShockwave,
    consumeExit1DShockwave: consumeExit1DShockwave, triggerExit1DShockwave: triggerExit1DShockwave,
    getExtractPrice: getExtractPrice, getSalvageValue: getSalvageValue, evaluateSafeBox: evaluateSafeBox,
    refreshSafeBoxFromInventory: refreshSafeBoxFromInventory, getSafeBox: function () { return st.safeBox; },
    isRunSettled: function () { return !!st.runSettled; }, setRunSettled: function (v) { st.runSettled = !!v; },
    settleDeathSafeBox: settleDeathSafeBox, renderDeathSettlement: renderDeathSettlement,
    renderExtractSettlement: renderExtractSettlement, quickRestart: quickRestart,
    getSnowballCount: getSnowballCount, getSnowballGrazeCritBonus: getSnowballGrazeCritBonus, getSnowballAlertMult: getSnowballAlertMult,
    isNearPortal: isNearPortal, isPortalEscapeLocked: isPortalEscapeLocked, tryPortalOverclock: tryPortalOverclock,
    tryPortalExtract: tryPortalExtract, tryPortalDescend: tryPortalDescend,
    getOverclockState: function () { return st.overclock; }, getOverclockMult: getOverclockMult,
    getStage: getStage, getStageScaling: getStageScaling, descendStage: descendStage,
    getLastSweptDrops: function () { return st.lastSweptDrops || 0; },
    getWeaponStackBonus: getWeaponStackBonus, getCombatStackSummary: getCombatStackSummary,
    findSameTemplateOwned: findSameTemplateOwned, tryZeroWeightStack: tryZeroWeightStack, pickSmartTemplateId: pickSmartTemplateId,
    spawnDecodeCrate: spawnDecodeCrate, getDecodeCrates: function () { return _decodePool; },
    getBounty: function () { return st.bounty; }, advanceBounty: advanceBounty, onPlayerHitTrap: onPlayerHitTrap, onEnemyKilled: onEnemyKilled,
    addRaidCash: addRaidCash, getRaidCash: getRaidCash, canSalvageGroundItem: canSalvageGroundItem,
    findNearestSalvageDrop: findNearestSalvageDrop, setSalvageKey: setSalvageKey, cancelSalvage: cancelSalvage,
    getSalvageState: function () { return { keyDown: st.salvageKeyDown, target: st.salvageTarget, progress: st.salvageProgress, duration: SALVAGE_DUR }; },
    forceFinishOverclockForTest: completePortalOverclock
  };
})();
