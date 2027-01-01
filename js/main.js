(function () {
  var G = (window.G = window.G || {});

  // 轻量运行时报错横条（兼容 file:// 双击运行，捕获真实异常名与堆栈位置，避免仅显示 Script error.）
  var errBanner = document.getElementById('error-banner');
  var errText = document.getElementById('error-banner-text');
  var errClose = document.getElementById('error-banner-close');
  var lastErrSig = '';
  if (errClose && errBanner) {
    errClose.addEventListener('click', function () {
      errClose.blur();
      errBanner.classList.add('hidden');
      lastErrSig = '';
    });
  }
  function reportRuntimeError(err, fallbackMsg, line) {
    if (!errBanner || !errText) return;
    var detail = '';
    if (err && typeof err === 'object') {
      detail = (err.name ? (err.name + ': ') : '') + (err.message || String(err));
      if (err.stack) {
        var lines = String(err.stack).split('\n');
        for (var si = 0; si < lines.length; si++) {
          var ln = lines[si].trim();
          if (ln.indexOf('.js:') !== -1) {
            var m = ln.match(/([^\/\\]+\.js:\d+(?::\d+)?)/);
            if (m) { detail += ' [' + m[1] + ']'; break; }
          }
        }
      }
    } else {
      detail = String(fallbackMsg || err || 'Unknown error') + (line ? ' (行 ' + line + ')' : '');
    }
    if (detail === lastErrSig && !errBanner.classList.contains('hidden')) return;
    lastErrSig = detail;
    errText.textContent = '运行时报错：' + detail;
    errBanner.classList.remove('hidden');
  }
  G.reportRuntimeError = reportRuntimeError;
  window.onerror = function (msg, src, line, col, err) {
    reportRuntimeError(err, msg, line);
  };
  window.addEventListener('unhandledrejection', function (ev) {
    reportRuntimeError(ev && ev.reason, 'Unhandled Promise Rejection', 0);
  });

  var canvas = document.getElementById('game-canvas');
  var ctx = canvas.getContext('2d');

  // HUD DOM 引用
  var dom = {
    hpPanel: document.querySelector('.hp-panel'),
    shieldFill: document.getElementById('shield-fill'),
    shieldText: document.getElementById('shield-text'),
    hpFill: document.getElementById('hp-fill'),
    hpText: document.getElementById('hp-text'),
    hpNotchTag: document.getElementById('hp-notch-tag'),
    heroPassiveHud: document.getElementById('hero-passive-hud'),
    glassHudBadge: document.getElementById('glass-hud-badge'),
    hudStackBadges: document.getElementById('hud-stack-badges'),
    waveVal: document.getElementById('wave-val'),
    diffBadge: document.getElementById('hud-diff-badge'),
    killsVal: document.getElementById('kills-val'),
    goOverlay: document.getElementById('gameover-overlay'),
    goCard: document.querySelector('#gameover-overlay .go-card'),
    goTag: document.getElementById('go-tag'),
    goTitle: document.getElementById('go-title'),
    goCrushNote: document.getElementById('go-crush-note'),
    goWave: document.getElementById('go-wave'),
    goKills: document.getElementById('go-kills'),
    goTime: document.getElementById('go-time'),
    goInsurance: document.getElementById('go-insurance'),
    restartBtn: document.getElementById('restart-btn')
  };

  var input = {
    up: false,
    down: false,
    left: false,
    right: false,
    isFiring: false,
    jumpHeld: false,
    clientX: window.innerWidth * 0.5,
    clientY: window.innerHeight * 0.5,
    mouseX: window.innerWidth * 0.5,
    mouseY: window.innerHeight * 0.5,
    worldMouseX: G.CFG.world.width * 0.5,
    worldMouseY: G.CFG.world.height * 0.5
  };

  var crosshairSpread = 0;
  var crosshairKick = 0;
  var hitmarkerTimer = 0;
  var hitmarkerMax = 0.12;
  var hitmarkerKind = 0; // 0=普通命中 1=暴击 2=击杀
  var camZoomPunch = 0;
  var hitstopTimer = 0;
  var _raiderSnap = [];
  for (var _rsi = 0; _rsi < 12; _rsi++) _raiderSnap.push({ r: null, x: 0, y: 0, aim: 0, tel: 0, burst: 0 });

  var game = {
    state: 'LOBBY', // LOBBY | PLAYING | INVENTORY | FURNACE | CORE_PICK | EXTRACTED | DEAD
    magnetTarget: null,
    inventory: { combatMods: [], pack: [], trinkets: [] },
    chests: [],
    drops: [],
    eliteNoRedStreak: 0,
    viewW: window.innerWidth,
    viewH: window.innerHeight,
    dpr: 1,
    player: null,
    enemies: [],
    bullets: [],
    particles: [],
    texts: [],
    afterimages: [],
    camera: { x: G.CFG.world.width * 0.5, y: G.CFG.world.height * 0.5, zoom: 1, shake: 0, shakeTime: 0, shakeMaxTime: 0.14, shakeMag: 0, shakeDirX: 0, shakeDirY: 0 },
    wave: 1,
    waveRemainingToSpawn: 0,
    spawnTimer: 0,
    waveBreakTimer: 0,
    kills: 0,
    elapsed: 0,

    addShake: function (amount) {
      if (G.state !== 'PLAYING') return;
      this.camera.shake = Math.min(14, Math.max(this.camera.shake, amount));
    },

    addHitstop: function (sec) {
      if (G.state !== 'PLAYING') return;
      hitstopTimer = Math.min(0.08, Math.max(hitstopTimer, sec || 0.04));
    },

    addZoomPunch: function (mag) {
      if (G.state !== 'PLAYING') return;
      camZoomPunch = Math.min(0.045, Math.max(camZoomPunch, mag || 0.015));
    },

    onPlayerFiredKick: function (visual) {
      var k = visual === 'shotgun' ? 8.5 : (visual === 'bow' ? 4.2 : 5.2);
      crosshairKick = Math.min(13, crosshairKick + k);
    },

    onHitConfirm: function (isCrit, isKill) {
      var nextKind = isKill ? 2 : (isCrit ? 1 : 0);
      if (nextKind >= hitmarkerKind || hitmarkerTimer <= 0.03) {
        hitmarkerKind = nextKind;
        hitmarkerMax = isKill ? 0.22 : (isCrit ? 0.17 : 0.11);
        hitmarkerTimer = hitmarkerMax;
      }
    },

    getHitstopTimer: function () {
      return hitstopTimer;
    },

    addDirectionalShake: function (dx, dy, mag, duration) {
      if (G.state !== 'PLAYING') return;
      var len = Math.hypot(dx, dy);
      var nx = len > 0.001 ? dx / len : Math.cos(Math.random() * Math.PI * 2);
      var ny = len > 0.001 ? dy / len : Math.sin(Math.random() * Math.PI * 2);
      var capMag = Math.min(11, Math.max(0, mag || 4));
      var capDur = Math.min(0.20, Math.max(0.05, duration || 0.10));
      var cam = this.camera;
      var curEff = cam.shakeMag * (cam.shakeTime / Math.max(0.01, cam.shakeMaxTime));
      if (capMag >= curEff) {
        cam.shakeMag = capMag;
        cam.shakeMaxTime = capDur;
        cam.shakeTime = capDur;
        cam.shakeDirX = nx;
        cam.shakeDirY = ny;
      }
    },

    spawnParticles: function (x, y, color, count, maxSpeed) {
      var cap = 260;
      if (this.particles.length + count > cap) {
        this.particles.splice(0, Math.min(this.particles.length, this.particles.length + count - cap));
      }
      for (var i = 0; i < count; i++) {
        this.particles.push(new G.Particle(x, y, color, maxSpeed));
      }
    },

    spawnText: function (x, y, text, color, size) {
      var sz = size || 14;
      var ty = y;
      var minGap = Math.max(18, sz + 4);
      for (var i = 0; i < this.texts.length; i++) {
        var ot = this.texts[i];
        if (!ot.isToast && Math.abs(ot.x - x) < 68 && Math.abs(ot.y - ty) < minGap) {
          ty = Math.min(ty, ot.y - minGap);
        }
      }
      if (this.texts.length >= 42) this.texts.shift();
      this.texts.push(new G.FloatingText(x, ty, text, color, sz, false));
    },

    spawnPlayerText: function (text, color, size) {
      var p = this.player;
      if (!p) return;
      var sz = Math.min(16, size || 14);
      var gap = Math.max(28, sz + 13);
      var baseY = p.y - 62;
      var activeToasts = [];
      for (var i = 0; i < this.texts.length; i++) {
        var t = this.texts[i];
        if (t.isToast) {
          activeToasts.push(t);
          if (Math.abs(t.x - p.x) < 160 && Math.abs(t.y - baseY) < gap) {
            baseY = Math.min(baseY, t.y - gap);
          }
        }
      }
      // 最多同时保留 3 条玩家上方胶囊提示，超限时让最旧的一条加速淡出，绝不糊成文字墙
      if (activeToasts.length >= 3) {
        activeToasts[0].life = Math.min(activeToasts[0].life, 0.16);
      }
      this.texts.push(new G.FloatingText(p.x, baseY, text, color || '#ffd45a', sz, true));
    },

    toggleInventory: function () {
      if (G.state === 'PLAYING') {
        G.Items.openPanel();
        G.setState('INVENTORY');
        if (G.SFX) G.SFX.play('uiOpen');
      } else if (G.state === 'INVENTORY') {
        G.Items.closePanel();
        G.setState('PLAYING');
        if (G.SFX) G.SFX.play('uiClose');
      }
    },

    reset: function () {
      var w = G.CFG.world;
      var heroId = G.Stash && G.Stash.getSelectedHero ? G.Stash.getSelectedHero() : (G.CFG.defaultHero || 'rifleman');
      this.player = new G.Player(w.width * 0.5, w.height * 0.5);
      G.player = this.player;
      G.stats = this.player.stats;
      if (this.player.resetHeroPassives) this.player.resetHeroPassives(heroId);
      this.enemies = [];
      this.bullets = [];
      this.particles = [];
      this.texts = [];
      this.afterimages = [];
      this.camera.x = this.player.x;
      this.camera.y = this.player.y;
      this.camera.zoom = getViewportBaseZoom();
      this.camera.shake = 0;
      this.camera.shakeTime = 0;
      this.camera.shakeMag = 0;
      this.wave = 1;
      this.kills = 0;
      this.elapsed = 0;
      this._crushedByCollapse = false;
      this.eliteNoRedStreak = 0;
      this.magnetTarget = null;
      crosshairSpread = 0;
      crosshairKick = 0;
      hitmarkerTimer = 0;
      camZoomPunch = 0;
      hitstopTimer = 0;
      G.Items.reset();
      if (G.Scene && G.Scene.reset) G.Scene.reset();
      if (G.M3) G.M3.reset();
      if (G.Events && G.Events.reset) G.Events.reset();
      if (G.BossRadar && G.BossRadar.reset) G.BossRadar.reset();
      if (G.Shrines && G.Shrines.reset) G.Shrines.reset();
      if (G.VoidCore && G.VoidCore.reset) G.VoidCore.reset();
      if (G.DimWar && G.DimWar.reset) G.DimWar.reset();
      if (G.DimCinema && G.DimCinema.resetRun) G.DimCinema.resetRun();
      if (G.RunMeta && G.RunMeta.resetRun) G.RunMeta.resetRun();
      if (G.DimCollapse && G.DimCollapse.reset) G.DimCollapse.reset();
      if (G.LawCores && G.LawCores.reset) G.LawCores.reset();
      if (G.RunMeta && G.RunMeta.applyStakeStartBonuses) G.RunMeta.applyStakeStartBonuses();
      if (G.JuiceVFX && G.JuiceVFX.reset) G.JuiceVFX.reset();
      if (G.M14 && G.M14.reset) G.M14.reset(null, [], []);
      if (G.M15 && G.M15.reset) G.M15.reset();
      G.raidSettled = false;
      if (G.TimeFlow && G.TimeFlow.reset) G.TimeFlow.reset();
      if (G.Tactical && G.Tactical.reset) G.Tactical.reset();
      if (G.ContractsPod && G.ContractsPod.reset) G.ContractsPod.reset();
      if (G.Protocols && G.Protocols.reset) G.Protocols.reset();
      if (G.SynergyCombo && G.SynergyCombo.reset) G.SynergyCombo.reset();
      G.setState('PLAYING');
      if (G.PortfolioSuite && G.PortfolioSuite.resetRun) G.PortfolioSuite.resetRun();
      syncMouseCoords();
      this.startWave(1, G.CFG.wave.initialDelay);
      if (G.Cover && G.Cover.reset) G.Cover.reset();
      dom.goOverlay.classList.add('hidden');
      this.syncHUD();
    },

    // M4 严格初始化时序：重置战场 -> 重置英雄被动 -> 注入带入装备 -> recalcStats -> 一次性补满护盾 -> raidSettled=false -> PLAYING
    startRaidWithLoadout: function (modsRaw, trinketsRaw, raidIndexBefore) {
      var w = G.CFG.world;
      var heroId = G.Stash && G.Stash.getSelectedHero ? G.Stash.getSelectedHero() : (G.CFG.defaultHero || 'rifleman');
      this.player = new G.Player(w.width * 0.5, w.height * 0.5);
      G.player = this.player;
      G.stats = this.player.stats;
      if (this.player.resetHeroPassives) this.player.resetHeroPassives(heroId);
      this.enemies = [];
      this.bullets = [];
      this.particles = [];
      this.texts = [];
      this.afterimages = [];
      this.camera.x = this.player.x;
      this.camera.y = this.player.y;
      this.camera.zoom = getViewportBaseZoom();
      this.camera.shake = 0;
      this.camera.shakeTime = 0;
      this.camera.shakeMag = 0;
      this.wave = 1;
      this.kills = 0;
      this.elapsed = 0;
      this._crushedByCollapse = false;
      this.eliteNoRedStreak = 0;
      this.magnetTarget = null;
      crosshairSpread = 0;
      crosshairKick = 0;
      hitmarkerTimer = 0;
      camZoomPunch = 0;
      hitstopTimer = 0;
      G.Items.reset();
      if (G.Scene && G.Scene.reset) G.Scene.reset();
      if (G.M3) G.M3.reset();
      if (G.Events && G.Events.reset) G.Events.reset();
      if (G.BossRadar && G.BossRadar.reset) G.BossRadar.reset();
      if (G.Shrines && G.Shrines.reset) G.Shrines.reset();
      if (G.VoidCore && G.VoidCore.reset) G.VoidCore.reset();
      if (G.DimWar && G.DimWar.reset) G.DimWar.reset();
      if (G.DimCinema && G.DimCinema.resetRun) G.DimCinema.resetRun();
      if (G.RunMeta && G.RunMeta.resetRun) G.RunMeta.resetRun();
      if (G.DimCollapse && G.DimCollapse.reset) G.DimCollapse.reset();
      if (G.LawCores && G.LawCores.reset) G.LawCores.reset();
      if (G.RunMeta && G.RunMeta.applyStakeStartBonuses) G.RunMeta.applyStakeStartBonuses();
      if (G.JuiceVFX && G.JuiceVFX.reset) G.JuiceVFX.reset();
      if (G.TimeFlow && G.TimeFlow.reset) G.TimeFlow.reset();
      if (G.M14 && G.M14.reset) G.M14.reset(raidIndexBefore, modsRaw || [], trinketsRaw || []);
      if (G.M15 && G.M15.reset) G.M15.reset();
      if (G.Tactical && G.Tactical.reset) G.Tactical.reset();
      if (G.ContractsPod && G.ContractsPod.reset) G.ContractsPod.reset();
      if (G.Protocols && G.Protocols.reset) G.Protocols.reset();
      if (G.SynergyCombo && G.SynergyCombo.reset) G.SynergyCombo.reset();
      if (G.MetaUI && G.MetaUI.hide) G.MetaUI.hide();
      dom.goOverlay.classList.add('hidden');

      var hydratedMods = [];
      if (modsRaw && modsRaw.length && G.Stash) {
        for (var i = 0; i < modsRaw.length; i++) {
          var hm = G.Stash.hydrateItem(modsRaw[i]);
          if (hm) { hm.fromLoadout = true; hydratedMods.push(hm); }
        }
      }
      if (G.enforceSlotCaps) G.enforceSlotCaps(hydratedMods);
      else if (G.Items.sortCombatMods) G.Items.sortCombatMods(hydratedMods);
      this.inventory.combatMods = hydratedMods;

      var hydratedTrinkets = [];
      if (trinketsRaw && trinketsRaw.length && G.Stash) {
        for (var j = 0; j < trinketsRaw.length; j++) {
          var ht = G.Stash.hydrateItem(trinketsRaw[j]);
          if (ht) { ht.fromLoadout = true; hydratedTrinkets.push(ht); }
        }
      }
      this.inventory.trinkets = hydratedTrinkets;

      G.Items.recalcStats();
      if (G.M14 && G.M14.refreshSafeBoxFromInventory) G.M14.refreshSafeBoxFromInventory();
      this.player.hp = this.player.stats.maxHp;
      this.player.shield = this.player.maxShield;
      this.player.shieldRegenTimer = 0;

      G.raidSettled = false;
      if (G.M14 && G.M14.setRunSettled) G.M14.setRunSettled(false);
      syncMouseCoords();
      this.startWave(1, G.CFG.wave.initialDelay);
      if (G.Cover && G.Cover.reset) G.Cover.reset();
      this.syncHUD();
      G.Items.syncHUD();
      G.setState('PLAYING');
      if (G.PortfolioSuite && G.PortfolioSuite.resetRun) G.PortfolioSuite.resetRun();
    },

    // M18：大厅一键直达「第 3 关双子 Boss 试炼」（自动跳 S3 + 配发过渡装 + 召唤双子审判官 + 刷撤离信标）
    launchStage3BossTrial: function () {
      if (G.Stash && G.Stash.launchRaid) {
        var lr = G.Stash.launchRaid();
        if (!lr || !lr.ok) return lr || { ok: false, msg: '无法启动试炼' };
      } else {
        this.reset();
        G.setState('PLAYING');
      }
      if (G.M14 && G.M14.descendStage) {
        while (G.M14.getStage() < 3) G.M14.descendStage();
      }
      var heroId = (this.player && this.player.heroId) || 'rifleman';
      var kitMap = {
        rifleman: ['fastmag', 'glasses', 'scythe', 'prism'],
        commando: ['ceramic_plate', 'fang', 'wisp', 'phase_mantle'],
        archer: ['glasses', 'overclock_mag', 'scythe', 'dim_stabilizer'],
        sentry: ['pierce', 'flash_lens', 'cryo_core', 'dim_stabilizer']
      };
      var kit = kitMap[heroId] || kitMap.rifleman;
      if (G.Items && G.Items.createItem && G.Items.acquireItem) {
        for (var ki = 0; ki < kit.length; ki++) {
          var already = false;
          var mods = this.inventory && this.inventory.combatMods ? this.inventory.combatMods : [];
          for (var mi = 0; mi < mods.length; mi++) {
            if (mods[mi] && mods[mi].id === kit[ki]) { already = true; break; }
          }
          if (!already) {
            var it = G.Items.createItem(kit[ki], { stacks: 2 });
            if (it) G.Items.acquireItem(it, this.player);
          }
        }
        G.Items.recalcStats();
      }
      if (this.player) {
        this.player.hp = this.player.stats.maxHp;
        this.player.shield = this.player.maxShield || 0;
      }
      this.wave = 5;
      this.waveRemainingToSpawn = 0;
      this.enemies.length = 0;
      if (G.BossRadar && G.BossRadar.reset) G.BossRadar.reset();
      if (G.M14 && G.M14.addMomentum) G.M14.addMomentum(100);
      if (G.BossRadar && G.BossRadar.spawnStageBoss) G.BossRadar.spawnStageBoss(3);
      if (G.M3 && G.M3.spawnBeacon && !G.M3.beacon) G.M3.spawnBeacon();
      this.spawnPlayerText('⚔ 已直达 STAGE 3 双子审判官试炼！已配过渡装 & 满维压', '#ffd166', 18);
      this.syncHUD();
      if (G.Items && G.Items.syncHUD) G.Items.syncHUD();
      return { ok: true };
    },

    initLobbyBoot: function () {
      var w = G.CFG.world;
      this.player = new G.Player(w.width * 0.5, w.height * 0.5);
      this.camera.x = this.player.x;
      this.camera.y = this.player.y;
      G.raidSettled = true;
      dom.goOverlay.classList.add('hidden');
      if (G.MetaUI && G.MetaUI.enterLobby) G.MetaUI.enterLobby();
      else this.reset();
    },

    startWave: function (waveNum, delay) {
      var wCfg = G.CFG.wave;
      this.wave = waveNum;
      this.waveRemainingToSpawn = wCfg.baseCount + (waveNum - 1) * wCfg.countPerWave;
      this.spawnTimer = delay != null ? delay : 0.3;
      this.waveBreakTimer = 0;
      G.Items.topUpChests(waveNum === 1 ? G.CFG.loot.chestStart : G.CFG.loot.chestMax);
      if (G.M3) G.M3.onWaveStart(waveNum);
      if (!isPureMode() && G.Events && G.Events.onWaveStart) G.Events.onWaveStart(waveNum);
      if (G.BossRadar && G.BossRadar.onWaveStart) G.BossRadar.onWaveStart(waveNum);
      if (!isPureMode() && waveNum >= 2 && G.Shrines && G.Shrines.onWaveStart) G.Shrines.onWaveStart(waveNum);
      if (!isPureMode() && G.ContractsPod && G.ContractsPod.onWaveStart) G.ContractsPod.onWaveStart(waveNum);
    },

    syncHUD: function () {
      var p = this.player;
      var maxSh = p.maxShield || 0;
      var sh = p.shield || 0;
      if (dom.shieldFill && dom.shieldText) {
        var shPct = maxSh > 0 ? G.Util.clamp((sh / maxSh) * 100, 0, 100) : 0;
        dom.shieldFill.style.width = shPct + '%';
        dom.shieldText.textContent = Math.ceil(sh) + ' / ' + Math.round(maxSh);
      }
      var pct = G.Util.clamp((p.hp / p.stats.maxHp) * 100, 0, 100);
      dom.hpFill.style.width = pct + '%';
      dom.hpText.textContent = isPureMode()
        ? (Math.ceil(pct) + '%')
        : (Math.ceil(p.hp) + ' / ' + Math.round(p.stats.maxHp));
      if (dom.hpNotchTag) {
        var notches = Math.ceil(pct / 5);
        dom.hpNotchTag.textContent = notches + '格 · ' + notches + 's黑区';
        dom.hpNotchTag.classList.toggle('is-danger', notches <= 5);
      }
      if (dom.hpPanel) dom.hpPanel.classList.toggle('is-low-hp', pct <= 25 && p.hp > 0);
      if (dom.heroPassiveHud) {
        var el = dom.heroPassiveHud;
        el.className = 'hero-passive-hud';
        if (p.heroId === 'archer') {
          if (p.archerPhaseActive) {
            el.classList.add('is-phase');
            el.textContent = '弓箭手 · 虚化无敌中 ' + p.archerPhaseTimer.toFixed(1) + 's';
          } else {
            el.textContent = '弓箭手 · 虚化冷却 ' + Math.max(0, p.archerPhaseCd).toFixed(1) + 's';
          }
        } else if (p.heroId === 'commando') {
          if (p.commandoReviveUsed) {
            el.classList.add('is-used');
            el.textContent = '敢死队 · 绝境反击：已消耗';
          } else {
            el.classList.add('is-ready');
            el.textContent = '敢死队 · 绝境反击：就绪';
          }
        } else if (G.VoidCore && G.VoidCore.isActive && G.VoidCore.isActive()) {
          el.classList.add('is-void');
          el.textContent = G.VoidCore.getHudText();
        } else {
          el.classList.add('is-crit');
          var cmPct = Math.round(((G.stats && G.stats.critMult) || p.stats.critMult || 2.0) * 100);
          el.textContent = '枪兵 · 暴击率 ' + Math.round((p.stats.critChance || 0.10) * 100) + '% (' + cmPct + '%伤)';
        }
      }
      if (dom.glassHudBadge) {
        var gn = Math.max(0, Math.floor(p.glassStacks || 0));
        dom.glassHudBadge.classList.toggle('hidden', gn <= 0);
        if (gn > 0) {
          var gMult = Math.min((G.CFG.shrines && G.CFG.shrines.glassMaxMult) || 64, Math.pow(2, gn));
          dom.glassHudBadge.textContent = '玻璃刀 ×' + gn + ' · ' + gMult + 'x伤';
        }
      }
      if (dom.hudStackBadges) {
        var mods = (this.inventory && this.inventory.combatMods) || [];
        var sig = '';
        for (var smi = 0; smi < mods.length; smi++) {
          if (mods[smi] && (mods[smi].stacks || 1) > 1) sig += mods[smi].id + ':' + Math.floor(mods[smi].stacks) + '|';
        }
        if (dom.hudStackBadges.getAttribute('data-sig') !== sig) {
          dom.hudStackBadges.setAttribute('data-sig', sig);
          dom.hudStackBadges.textContent = '';
          for (var sbi = 0; sbi < mods.length; sbi++) {
            var sm = mods[sbi];
            if (!sm || (sm.stacks || 1) <= 1) continue;
            var chip = document.createElement('span');
            chip.className = 'hud-stack-chip';
            chip.textContent = sm.name + ' ×' + Math.floor(sm.stacks);
            dom.hudStackBadges.appendChild(chip);
          }
          dom.hudStackBadges.classList.toggle('hidden', sig === '');
        }
      }
      dom.waveVal.textContent = String(this.wave);
      if (dom.diffBadge && G.getDifficultyCfg) {
        var dCfg = G.getDifficultyCfg();
        dom.diffBadge.className = 'hud-diff-badge diff-' + dCfg.id;
        dom.diffBadge.textContent = dCfg.name;
      }
      dom.killsVal.textContent = String(this.kills);
      if (G.DimWar && G.DimWar.syncHud) G.DimWar.syncHud();
      if (G.M14 && G.M14.syncHud) G.M14.syncHud();
      if (G.Items && G.Items.syncHUD && G.RunMeta) G.Items.syncHUD();
      // SUPERHOT 纯白极速局顶部 3:00 维度坍缩倒计时 + 实时时间流速条同步
      var shClock = document.getElementById('sh-clock-val');
      var shPhase = document.getElementById('sh-phase-tag');
      var shPill = document.getElementById('sh-time-pill');
      var shFill = document.getElementById('sh-time-fill');
      if (shClock && G.TimeFlow) {
        var colOn = !!(G.DimCollapse && G.DimCollapse.isActive && G.DimCollapse.isActive());
        var remSec = colOn ? G.DimCollapse.getRemaining() : G.TimeFlow.getRaidRemaining();
        var rMin = Math.floor(remSec / 60);
        var rS = Math.floor(remSec % 60);
        shClock.textContent = (rMin < 10 ? '0' : '') + rMin + ':' + (rS < 10 ? '0' : '') + rS;
        shClock.classList.toggle('is-urgent', remSec <= 30);
        if (shPhase) {
          var isDbl = G.TimeFlow.isDoublePhase();
          var bcnNow = G.M3 && G.M3.beacon && !G.M3.beacon.completed;
          if (colOn) {
            var cPh = G.DimCollapse.getPhase();
            var cWarn = G.DimCollapse.isWarning();
            var dfMode = G.DimCollapse.getDimFoldMode ? G.DimCollapse.getDimFoldMode() : '3D';
            var dfOn = dfMode === '2D' || dfMode === '1D';
            shPhase.textContent = G.DimCollapse.getHudLabel();
            shPhase.classList.toggle('is-collapse-warn', !dfOn && (cWarn || cPh >= 4));
            shPhase.classList.toggle('is-collapse-line', dfMode === '2D' || (!dfOn && !cWarn && cPh === 2));
            shPhase.classList.toggle('is-collapse-point', dfMode === '1D' || (!dfOn && !cWarn && cPh >= 3));
            shPhase.classList.toggle('is-double', !dfOn && isDbl && cPh <= 1 && !cWarn);
            shPhase.classList.toggle('is-beacon', !dfOn && !!bcnNow && cPh <= 1 && !cWarn);
          } else {
            shPhase.textContent = bcnNow ? '撤离光柱已激活' : (isDbl ? '⚡ 双倍狂潮 ×1.5' : '抢宝期 · 移动控时');
            shPhase.classList.toggle('is-double', isDbl);
            shPhase.classList.toggle('is-beacon', !!bcnNow);
          }
        }
        var cProgEl = document.getElementById('collapse-progress-fill');
        var cNodesWrap = document.getElementById('collapse-nodes');
        if (cProgEl && cNodesWrap && colOn) {
          cProgEl.style.width = (G.DimCollapse.getProgress() * 100).toFixed(1) + '%';
          var curPh = G.DimCollapse.getPhase();
          var warnOn = G.DimCollapse.isWarning();
          var dfModeN = G.DimCollapse.getDimFoldMode ? G.DimCollapse.getDimFoldMode() : '3D';
          var forcedNode = dfModeN === '1D' ? 3 : (dfModeN === '2D' ? 2 : -1);
          var cNodes = cNodesWrap.querySelectorAll('.c-node');
          for (var cni = 0; cni < cNodes.length; cni++) {
            var cn = cNodes[cni];
            cn.classList.toggle('is-passed', cni < curPh);
            cn.classList.toggle('is-active', cni === curPh);
            cn.classList.toggle('is-warning', warnOn && cni === curPh + 1);
            cn.classList.toggle('is-dim-forced', cni === forcedNode);
          }
        }
        var scNow = G.TimeFlow.getScale();
        var frz = scNow < 0.25;
        if (shPill) {
          shPill.textContent = frz ? '⏸ FROZEN · 静止读弹' : '▶ LIVE · 时间流动';
          shPill.classList.toggle('is-frozen', frz);
        }
        if (shFill) {
          shFill.style.width = Math.round(Math.max(4, Math.min(100, scNow * 100))) + '%';
        }
      }
      // M18：清晰撤离点 / 关卡推进目标指引条
      var objHud = document.getElementById('m18-objective-hud');
      var objTag = document.getElementById('m18-obj-tag');
      var objTxt = document.getElementById('m18-obj-text');
      if (objHud && objTag && objTxt && this.player) {
        var stgNow = (G.M14 && G.M14.getStage) ? G.M14.getStage() : 1;
        var hasBossNow = !!(G.BossRadar && G.BossRadar.hasActiveBoss && G.BossRadar.hasActiveBoss());
        var bcn = G.M3 && G.M3.beacon;
        var otAct = !!(G.M15 && G.M15.isOvertimeActive && G.M15.isOvertimeActive());
        if (otAct) {
          var otSt = G.M15.getOvertimeState ? G.M15.getOvertimeState() : { timer: 0 };
          objHud.className = 'm18-objective-hud is-boss';
          objTag.textContent = '猩红加时';
          objTxt.textContent = '死守剩余 ' + Math.max(0, otSt.timer || 0).toFixed(1) + 's 猩红尸潮 → 保住全额撤离收益 ×1.0';
        } else if (hasBossNow) {
          objHud.className = 'm18-objective-hud is-boss';
          objTag.textContent = 'STAGE ' + stgNow + ' BOSS';
          objTxt.textContent = '审判官已降临！击败爆高阶红装 · 满维压按 X 破甲决斗';
        } else if (bcn && !bcn.completed) {
          var bDist = Math.round(G.Util.dist(this.player.x, this.player.y, bcn.x, bcn.y));
          var bTotal = bcn.chargeTime || 8;
          if (bcn.progress > 0) {
            objHud.className = 'm18-objective-hud is-charging';
            objTag.textContent = '信标充能';
            objTxt.textContent = '守住区域 ' + Math.max(0, bTotal - bcn.progress).toFixed(1) + 's → 可撤离或下潜至第 ' + (stgNow + 1) + ' 关';
          } else {
            objHud.className = 'm18-objective-hud is-ready';
            objTag.textContent = '撤离/下潜就绪';
            objTxt.textContent = '跟随青绿箭头前往信标(' + bDist + 'm) · 充能满可选撤离或进第 ' + (stgNow + 1) + ' 关';
          }
        } else {
          var nextW = (G.M3 && G.M3.nextBeaconWave) || 2;
          var remE = (this.waveRemainingToSpawn || 0) + (this.enemies ? this.enemies.length : 0);
          objHud.className = 'm18-objective-hud';
          objTag.textContent = '撤离条件';
          if (nextW <= this.wave) {
            objTxt.textContent = '清空当前第 ' + this.wave + ' 波残敌（剩 ' + remE + ' 敌）→ 下波刷新撤离/下潜点';
          } else {
            objTxt.textContent = '推进至第 ' + nextW + ' 波刷新撤离/下潜点（当前第 ' + this.wave + ' 波 · 剩 ' + remE + ' 敌）';
          }
        }
      }
      // Q21=C：激战自动降透次要 HUD（附近 450px 有活敌且开火中降至 30%，脱战瞬间恢复 100%）
      var hudEl = document.getElementById('hud');
      if (hudEl && this.player) {
        var intense = false;
        if (input.isFiring && this.enemies && this.enemies.length) {
          for (var cei = 0; cei < this.enemies.length; cei++) {
            var ce = this.enemies[cei];
            if (ce && !ce.dead && Math.hypot(ce.x - this.player.x, ce.y - this.player.y) <= 450) { intense = true; break; }
          }
        }
        hudEl.classList.toggle('is-combat-fade', intense);
      }
      // Q22=A：底部情境浮动键帽条（仅高亮当前真正可执行的 2-4 个动作）
      var hintEl = document.getElementById('controls-hint');
      if (hintEl && this.player) {
        var curDim = (G.DimWar && G.DimWar.getDim) ? G.DimWar.getDim() : '3D';
        var ctxTxt = '';
        if (G.VoidCore && G.VoidCore.isVoidCharging && G.VoidCore.isVoidCharging()) {
          ctxTxt = '[松开 Q] 释放 ' + Math.round(G.VoidCore.getChargeConeDeg()) + '° 虚无扇形死光（蓄力中无法移动）';
        } else if (curDim === '1D') {
          ctxTxt = '[Space] 精准擦身弹反 · [A/D] 轨道进退 · [左键] 射击压制';
        } else if (G.M14 && G.M14.isNearPortal && G.M14.isNearPortal()) {
          ctxTxt = '[E] 安全撤离 · [G] 超频 25s (×1.8+轮盘保本) · [H] 深入下一关';
        } else if (G.M3 && G.M3.isNearFurnace && G.M3.isNearFurnace()) {
          ctxTxt = '[F] 高能熔炉 5:1 合成 · [滚轮] 3D⇄2D · [Tab] 背包';
        } else if (G.Items && G.Items.lockedTarget) {
          ctxTxt = '[E] 拾取 · [长按 E] 扫掠周边掉落 · [长按 C] 原地拆解换现金';
        } else if (curDim === '2.5D') {
          ctxTxt = isPureMode()
            ? '[Space] 二段跳 · [S+Space] 下砸 · [Shift] 翻滚 · [滚轮] 切回 3D'
            : '[Space] 二段跳 · [S+Space] 下砸破甲 · [Shift] 翻滚背刺 · [滚轮] 切回 3D 俯视';
        } else {
          ctxTxt = isPureMode()
            ? '[WASD] 移动控时 · [滚轮] 3D⇄2D · [Shift/Space] 冲刺/跳跃 · 冲黑区抢 ×4 大红 (-5%/s)'
            : '[滚轮] 3D⇄2D 切维 · [X/中键] 满维压展开 1D 纸界 · [4] 应急针 · [Tab] 包/炼金';
        }
        if (hintEl.getAttribute('data-ctx') !== ctxTxt) {
          hintEl.setAttribute('data-ctx', ctxTxt);
          hintEl.textContent = ctxTxt;
        }
      }
    },

    triggerGameOver: function () {
      if (G.state === 'DEAD') return;
      G.setState('DEAD');
      var otHudEl = document.getElementById('m17-overtime-hud');
      if (otHudEl) otHudEl.classList.add('hidden');
      if (G.M3 && G.M3.resetBeaconAmbushState) G.M3.resetBeaconAmbushState(true);
      if (G.Events && G.Events.reset) G.Events.reset();
      if (G.BossRadar && G.BossRadar.reset) G.BossRadar.reset();
      if (G.VoidCore && G.VoidCore.reset) G.VoidCore.reset();
      if (G.Tactical && G.Tactical.reset) G.Tactical.reset();
      if (G.ContractsPod && G.ContractsPod.reset) G.ContractsPod.reset();
      if (G.Protocols && G.Protocols.reset) G.Protocols.reset();
      if (G.SynergyCombo && G.SynergyCombo.reset) G.SynergyCombo.reset();
      if (G.Cover && G.Cover.clearAll) G.Cover.clearAll();
      var recovered = G.Stash ? G.Stash.settleDeath() : [];
      if (G.M14 && G.M14.cancelSalvage) G.M14.cancelSalvage(true);
      if (G.M14 && G.M14.renderDeathSettlement) {
        G.M14.renderDeathSettlement(G.Stash ? G.Stash.lastSafeBoxResult : null);
      }
      var sec = Math.floor((G.DimCollapse && G.DimCollapse.isActive && G.DimCollapse.isActive()) ? G.DimCollapse.getElapsed() : this.elapsed);
      var mm = String(Math.floor(sec / 60)).padStart(2, '0');
      var ss = String(sec % 60).padStart(2, '0');
      dom.goWave.textContent = String(this.wave);
      dom.goKills.textContent = String(this.kills);
      dom.goTime.textContent = mm + ':' + ss;
      var crushKind = this._crushedByCollapse;
      var crushed = !!crushKind;
      if (dom.goCard) dom.goCard.classList.toggle('is-crushed', crushed);
      if (dom.goTag) dom.goTag.textContent = crushKind === 'erode' ? 'DIMENSIONAL EROSION · 折叠侵蚀' : (crushed ? 'DIMENSIONAL CRUSH · 维度归零' : 'SIGNAL LOST');
      if (dom.goTitle) dom.goTitle.textContent = crushKind === 'erode' ? '被维度折叠侵蚀' : (crushed ? '已被维度压碎' : '行动失败');
      if (dom.goCrushNote) {
        dom.goCrushNote.classList.toggle('hidden', !crushed);
        dom.goCrushNote.textContent = crushKind === 'erode'
          ? '停留在维度折叠外域 · 承受每秒 5% 最大生命侵蚀直至耗尽'
          : '3:00 维度坍缩归零前未能撤离 · 空间闭合至零维奇点';
      }
      if (G.RunMeta && G.RunMeta.recordRunEnd) {
        G.RunMeta.recordRunEnd(crushKind === 'crush' ? 'crush' : 'dead', 0);
      }
      if (dom.goInsurance) {
        dom.goInsurance.textContent = '';
        var title = document.createElement('div');
        title.className = 'go-ins-title';
        var wasOTForfeit = !!(G.Stash && G.Stash.lastSafeBoxResult && G.Stash.lastSafeBoxResult.forfeited);
        title.textContent = wasOTForfeit
          ? '⚠ 30s 猩红尸潮掀桌局战败 · 所有战利品与已投保装备已彻底清零！'
          : (recovered.length
            ? '已通过保险找回 ' + recovered.length + ' 件装备'
            : '本次阵亡无保险找回装备（未投保与新货已丢失）');
        dom.goInsurance.appendChild(title);
        if (recovered.length) {
          var list = document.createElement('div');
          list.className = 'go-ins-list';
          var tierColors = { white: '#f2f6ff', green: '#4dff88', red: '#ff4d5e', purple: '#c46bff' };
          recovered.forEach(function (it) {
            var row = document.createElement('div');
            row.className = 'go-ins-item';
            row.style.color = tierColors[it.tier] || '#f2f6ff';
            var disp = G.Items && G.Items.getItemDisplayName ? G.Items.getItemDisplayName(it) : it.name;
            row.textContent = disp + (it.substat ? ' · ' + it.substat.label : '');
            list.appendChild(row);
          });
          dom.goInsurance.appendChild(list);
        }
      }
      dom.goOverlay.classList.remove('hidden');
    }
  };

  G.game = game;
  G.triggerHitstop = function (sec) { game.addHitstop(sec); };
  G.isJumpHeld = function () { return !!input.jumpHeld; };

  // 统一互斥状态机接口：G.state 始终与 game.state 同步
  Object.defineProperty(G, 'state', {
    get: function () { return game.state; },
    set: function (v) { game.state = v; },
    configurable: true
  });

  G.setState = function (next) {
    if (next !== 'PLAYING') {
      hitstopTimer = 0;
      if (game.player) game.player.sentryFlying = false;
      if (G.VoidCore && G.VoidCore.cancelScope) G.VoidCore.cancelScope(false);
      if (typeof touchState !== 'undefined' && touchState) {
        touchState.stickId = null;
        touchState.aimTouchId = null;
      }
      input.isFiring = false;
      input.jumpHeld = false;
      input.left = input.right = input.up = input.down = false;
      var szReset = document.getElementById('mobile-stick-zone');
      var knReset = document.getElementById('mobile-stick-knob');
      if (szReset) szReset.classList.remove('is-active');
      if (knReset) knReset.style.transform = 'translate(0px, 0px)';
    }
    if (next !== 'LAW_PICK') {
      var lpEl = document.getElementById('law-pick-overlay');
      if (lpEl) lpEl.classList.add('hidden');
    }
    var mobPad = document.getElementById('mobile-touch-controls');
    if (mobPad && document.body.classList.contains('is-touch-device')) {
      mobPad.classList.toggle('hidden', next !== 'PLAYING');
    }
    if ((next === 'LOBBY' || next === 'DEAD' || next === 'EXTRACTED') && G.DimWar && G.DimWar.isIn1D && G.DimWar.isIn1D() && G.DimWar.exit1D) {
      G.DimWar.exit1D('2.5D');
    }
    if (next === 'LOBBY' && G.Cover && G.Cover.clearAll) {
      G.Cover.clearAll();
    }
    if (next === 'LOBBY' || next === 'DEAD') {
      var otEl = document.getElementById('m17-overtime-hud');
      if (otEl) otEl.classList.add('hidden');
    }
    if (next === 'LOBBY') {
      if (G.DimCinema && G.DimCinema.resetRun) G.DimCinema.resetRun();
      if (G.M15 && G.M15.reset) G.M15.reset();
      var alchEl = document.getElementById('alchemy-overlay');
      if (alchEl) alchEl.classList.add('hidden');
    }
    if (next !== 'LOBBY') {
      if (G.Tactical && G.Tactical.closeLobbyModal) G.Tactical.closeLobbyModal();
      if (G.Codex && G.Codex.closeModal) G.Codex.closeModal();
    }
    game.state = next;
    clearInput();
    syncCursor();
    document.body.classList.toggle('in-lobby', next === 'LOBBY');
    if (G.M3 && G.M3.syncWantedBanner) G.M3.syncWantedBanner();
    if (G.BossRadar && G.BossRadar.syncBossBar) G.BossRadar.syncBossBar();
    if (G.ContractsPod && G.ContractsPod.syncHud) G.ContractsPod.syncHud();
    if (G.Protocols && G.Protocols.syncHud) G.Protocols.syncHud();
    if (G.SynergyCombo && G.SynergyCombo.syncHud) G.SynergyCombo.syncHud();
    if (next === 'PLAYING') {
      if (G.JuiceVFX && G.JuiceVFX.syncLoadHudPosition) G.JuiceVFX.syncLoadHudPosition();
      if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    }
    lastTime = performance.now();
  };

  // ==================== 画布自适应 & 坐标换算（兼容高分屏 DPI） ====================
  function resizeCanvas() {
    game.viewW = window.innerWidth;
    game.viewH = window.innerHeight;
    game.dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(game.viewW * game.dpr);
    canvas.height = Math.floor(game.viewH * game.dpr);
    ctx.setTransform(game.dpr, 0, 0, game.dpr, 0, 0);
  }
  window.addEventListener('resize', resizeCanvas);
  resizeCanvas();

  function syncCursor() {
    canvas.classList.toggle('playing-cursor', game.state === 'PLAYING');
  }

  function syncMouseCoords() {
    var rect = canvas.getBoundingClientRect();
    var rw = rect.width > 0 ? rect.width : game.viewW;
    var rh = rect.height > 0 ? rect.height : game.viewH;
    input.mouseX = ((input.clientX - rect.left) * game.viewW) / rw;
    input.mouseY = ((input.clientY - rect.top) * game.viewH) / rh;
    var camZoom = (game.camera && game.camera.zoom > 0.1) ? game.camera.zoom : 1.0;
    input.worldMouseX = (input.mouseX - game.viewW * 0.5) / camZoom + game.camera.x;
    input.worldMouseY = (input.mouseY - game.viewH * 0.5) / camZoom + game.camera.y;
  }

  // ==================== 输入控制与防卡死 ====================
  function clearInput() {
    input.up = false;
    input.down = false;
    input.left = false;
    input.right = false;
    input.isFiring = false;
    input.jumpHeld = false;
    if (G.M14 && G.M14.cancelSalvage) G.M14.cancelSalvage(true);
  }

  window.addEventListener('contextmenu', function (e) {
    e.preventDefault();
  });

  window.addEventListener('auxclick', function (e) {
    if (game.state === 'PLAYING' && (e.button === 1 || e.button === 2)) {
      e.preventDefault();
    }
  });

  window.addEventListener('mousedown', function (e) {
    if (G.SFX) G.SFX.unlock();
    if (game.state === 'PLAYING' && e.button === 2) {
      e.preventDefault();
      return;
    }
    if (game.state === 'PLAYING' && e.target === canvas) {
      input.clientX = e.clientX;
      input.clientY = e.clientY;
      syncMouseCoords();
      if (e.button === 1) {
        e.preventDefault();
        if (G.DimWar && G.DimWar.switchDim) G.DimWar.switchDim('1D');
        return;
      }
      if (e.button === 0) {
        input.isFiring = true;
        if (G.TimeFlow && G.TimeFlow.firePulse) G.TimeFlow.firePulse(0.18);
      }
    }
  });

  // Q7=A：鼠标滚轮一键顺滑对切 3D 俯视 ⇄ 2D 横版（无需高频戳顶部 1/2/3）
  canvas.addEventListener('wheel', function (e) {
    if (game.state !== 'PLAYING') return;
    e.preventDefault();
    if (G.DimWar && G.DimWar.toggle3D2D) G.DimWar.toggle3D2D();
  }, { passive: false });

  window.addEventListener('mouseup', function (e) {
    if (e.button === 0) input.isFiring = false;
  });

  window.addEventListener('mousemove', function (e) {
    input.clientX = e.clientX;
    input.clientY = e.clientY;
    syncMouseCoords();
    if (G.VoidCore && G.VoidCore.isScopeActive && G.VoidCore.isScopeActive()) {
      G.VoidCore.updateScopeAim(input.mouseX);
    }
  });

  window.addEventListener('keydown', function (e) {
    if (G.SFX) G.SFX.unlock();
    if (e.code === 'KeyM') {
      var tg = e.target, tn = tg && tg.tagName;
      if (!e.repeat && G.BGM && tn !== 'INPUT' && tn !== 'TEXTAREA' && tn !== 'SELECT' && !(tg && tg.isContentEditable)) {
        G.BGM.toggleMute();
        if (G.JuiceVFX && G.JuiceVFX.syncAudioUI) G.JuiceVFX.syncAudioUI();
      }
      return;
    }
    if (e.code === 'Escape' && !e.repeat) {
      var briefEl = document.getElementById('design-brief-overlay');
      if (briefEl && !briefEl.classList.contains('hidden')) {
        if (G.PortfolioSuite && G.PortfolioSuite.closeBriefModal) G.PortfolioSuite.closeBriefModal();
        return;
      }
    }
    if (G.state === 'LOBBY') return;
    if (G.state === 'LAW_PICK') {
      if (!e.repeat && G.LawCores) {
        if (e.code === 'Digit1' && G.LawCores.chooseDraftIndex) { e.preventDefault(); G.LawCores.chooseDraftIndex(0); }
        else if (e.code === 'Digit2' && G.LawCores.chooseDraftIndex) { e.preventDefault(); G.LawCores.chooseDraftIndex(1); }
        else if (e.code === 'Digit3' && G.LawCores.chooseDraftIndex) { e.preventDefault(); G.LawCores.chooseDraftIndex(2); }
        else if (e.code === 'Escape' && G.LawCores.chooseDraftIndex) { e.preventDefault(); G.LawCores.chooseDraftIndex(0); }
      }
      return;
    }
    var scopeOn = !!(G.VoidCore && G.VoidCore.isScopeActive && G.VoidCore.isScopeActive());
    if (scopeOn) {
      if (e.code === 'Escape' && !e.repeat) {
        G.VoidCore.cancelScope(true);
        return;
      }
      if (e.code === 'Space' || e.code === 'Tab' || e.code === 'KeyB' || e.code === 'KeyF' || e.code === 'KeyE' || e.code === 'KeyV' || e.code === 'KeyQ' || e.code === 'KeyR' || e.code === 'Digit1' || e.code === 'Digit2' || e.code === 'Digit3' || e.code === 'KeyX' || e.code === 'KeyG' || e.code === 'KeyH' || e.code === 'KeyC') {
        e.preventDefault();
        return;
      }
    }
    if (e.code === 'Tab') {
      e.preventDefault();
      if (!isPureMode() && !e.repeat) game.toggleInventory();
      return;
    }
    if (e.code === 'KeyB') {
      if (!isPureMode() && !e.repeat) game.toggleInventory();
      return;
    }
    if (e.code === 'KeyF') {
      if (!e.repeat) {
        if (isPureMode() && G.state === 'PLAYING' && G.VoidCore && G.VoidCore.tryFlatten) {
          G.VoidCore.tryFlatten();
        } else if (!isPureMode() && G.M3) {
          G.M3.toggleFurnace();
        }
      }
      return;
    }
    if (e.code === 'Escape') {
      if (!e.repeat) {
        if (G.state === 'INVENTORY') game.toggleInventory();
        else if (G.state === 'FURNACE' && G.M3) G.M3.closeFurnace();
        else if (G.state === 'CORE_PICK' && G.M3) G.M3.closeCorePick();
        else if (G.state === 'ALCHEMY' && G.M15) G.M15.closeAlchemy();
      }
      return;
    }
    if (e.code === 'KeyE') {
      if (G.state === 'PLAYING' && G.M15 && G.M15.setPickupKeyHeld) G.M15.setPickupKeyHeld(true);
      if (!e.repeat && G.state === 'PLAYING') {
        if (G.Items && G.Items.lockedTarget) G.Items.pickupLocked();
        else if (!isPureMode() && G.ContractsPod && G.ContractsPod.tryInteract && G.ContractsPod.tryInteract()) return;
        else if (!isPureMode() && G.Shrines && G.Shrines.tryInteract && G.Shrines.tryInteract()) return;
        else if (!isPureMode() && G.M14 && G.M14.tryPortalExtract) G.M14.tryPortalExtract();
      }
      return;
    }
    if (e.code === 'KeyG' && !e.repeat) {
      if (!isPureMode() && G.state === 'PLAYING' && G.M14 && G.M14.tryPortalOverclock) G.M14.tryPortalOverclock();
      return;
    }
    if (e.code === 'KeyH' && !e.repeat) {
      if (!isPureMode() && G.state === 'PLAYING' && G.M14 && G.M14.tryPortalDescend) G.M14.tryPortalDescend();
      return;
    }
    if (e.code === 'KeyC') {
      if (!isPureMode() && G.state === 'PLAYING' && G.M14 && G.M14.setSalvageKey) G.M14.setSalvageKey(true);
      return;
    }
    if (e.code === 'KeyV') {
      if (!e.repeat && G.state === 'PLAYING' && G.VoidCore && G.VoidCore.tryFlatten) {
        G.VoidCore.tryFlatten();
      }
      return;
    }
    if (e.code === 'KeyQ') {
      if (!e.repeat && G.state === 'PLAYING' && G.VoidCore && G.VoidCore.startVoidCharge && game.player) {
        input.isFiring = false;
        G.VoidCore.startVoidCharge(game.player.aimAngle);
      }
      return;
    }
    if (e.code === 'Digit1' && !e.repeat) {
      if (G.state === 'PLAYING' && G.DimWar && G.DimWar.switchDim) G.DimWar.switchDim('3D');
      return;
    }
    if (e.code === 'Digit2' && !e.repeat) {
      if (G.state === 'PLAYING' && G.DimWar && G.DimWar.switchDim) G.DimWar.switchDim('2.5D');
      return;
    }
    if (e.code === 'Digit3' && !e.repeat) {
      if (G.state === 'PLAYING' && G.DimWar && G.DimWar.switchDim) G.DimWar.switchDim('1D');
      return;
    }
    if (e.code === 'Digit4' && !e.repeat) {
      if (G.state === 'PLAYING' && G.M15 && G.M15.useBeltSlot) G.M15.useBeltSlot(0);
      return;
    }
    if ((e.code === 'ShiftLeft' || e.code === 'ShiftRight') && !e.repeat) {
      if (G.state === 'PLAYING' && game.player) {
        var smx = (input.right ? 1 : 0) - (input.left ? 1 : 0);
        var smy = (G.DimCinema && G.DimCinema.isIn2DMode && G.DimCinema.isIn2DMode()) ? 0 : ((input.down ? 1 : 0) - (input.up ? 1 : 0));
        game.player.tryDash(smx, smy);
      }
      return;
    }
    if (e.code === 'KeyX' && !e.repeat) {
      if (G.state === 'PLAYING' && G.DimWar && G.DimWar.tryUltimate) G.DimWar.tryUltimate();
      return;
    }
    if (e.code === 'Space') {
      e.preventDefault();
      input.jumpHeld = true;
      if (!e.repeat && G.state === 'PLAYING' && game.player) {
        var mx = (input.right ? 1 : 0) - (input.left ? 1 : 0);
        var my = (input.down ? 1 : 0) - (input.up ? 1 : 0);
        var curDim = (G.DimWar && G.DimWar.getDim) ? G.DimWar.getDim() : '3D';
        if (G.DimCinema && G.DimCinema.isIn2DMode && G.DimCinema.isIn2DMode()) {
          G.DimCinema.trigger2DAction(game.player, input.down);
        } else if (curDim === '3D' && G.DimWar && G.DimWar.tryJump) {
          G.DimWar.tryJump();
        } else if (curDim === '1D' && G.DimWar && G.DimWar.tryBullfightGraze) {
          G.DimWar.tryBullfightGraze(mx, my);
        } else {
          game.player.tryDash(mx, my);
        }
      }
      return;
    }
    if (e.code === 'KeyR' && !e.repeat) {
      if (!isPureMode() && G.state === 'PLAYING' && !(G.VoidCore && G.VoidCore.isScoping && G.VoidCore.isScoping())) {
        if (G.Tactical && G.Tactical.tryActivate) G.Tactical.tryActivate();
      } else if (G.state === 'DEAD') {
        dom.goOverlay.classList.add('hidden');
        if (G.MetaUI && G.MetaUI.enterLobby) G.MetaUI.enterLobby();
        else game.reset();
      }
      return;
    }
    if (G.state !== 'PLAYING') return;
    if (e.code === 'KeyW' || e.code === 'ArrowUp') {
      if (e.code === 'ArrowUp') e.preventDefault();
      input.up = true;
      if (G.DimCinema && G.DimCinema.isIn2DMode && G.DimCinema.isIn2DMode()) {
        input.jumpHeld = true;
        if (!e.repeat) G.DimCinema.trigger2DAction(game.player, false);
      }
    }
    else if (e.code === 'KeyS' || e.code === 'ArrowDown') {
      if (e.code === 'ArrowDown') e.preventDefault();
      input.down = true;
      if (!e.repeat && G.DimCinema && G.DimCinema.isIn2DMode && G.DimCinema.isIn2DMode()) {
        G.DimCinema.triggerDropThru(game.player);
      }
    }
    else if (e.code === 'KeyA' || e.code === 'ArrowLeft') {
      if (e.code === 'ArrowLeft') e.preventDefault();
      input.left = true;
    }
    else if (e.code === 'KeyD' || e.code === 'ArrowRight') {
      if (e.code === 'ArrowRight') e.preventDefault();
      input.right = true;
    }
  });

  window.addEventListener('keyup', function (e) {
    if (e.code === 'KeyW' || e.code === 'ArrowUp') {
      input.up = false;
      if (G.DimCinema && G.DimCinema.isIn2DMode && G.DimCinema.isIn2DMode()) input.jumpHeld = false;
      if (G.DimCinema && G.DimCinema.onJumpRelease && game.player) G.DimCinema.onJumpRelease(game.player);
    }
    else if (e.code === 'Space') {
      input.jumpHeld = false;
      if (G.DimCinema && G.DimCinema.onJumpRelease && game.player) G.DimCinema.onJumpRelease(game.player);
    }
    else if (e.code === 'KeyS' || e.code === 'ArrowDown') input.down = false;
    else if (e.code === 'KeyA' || e.code === 'ArrowLeft') input.left = false;
    else if (e.code === 'KeyD' || e.code === 'ArrowRight') input.right = false;
    else if (e.code === 'KeyC' && G.M14 && G.M14.setSalvageKey) G.M14.setSalvageKey(false);
    else if (e.code === 'KeyE' && G.M15 && G.M15.setPickupKeyHeld) G.M15.setPickupKeyHeld(false);
    else if (e.code === 'KeyQ' && G.VoidCore && G.VoidCore.releaseVoidCharge) G.VoidCore.releaseVoidCharge();
  });

  window.addEventListener('blur', clearInput);
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) clearInput();
  });

  dom.restartBtn.addEventListener('click', function () {
    dom.restartBtn.blur();
    if (G.SFX) G.SFX.unlock();
    dom.goOverlay.classList.add('hidden');
    if (G.MetaUI && G.MetaUI.enterLobby) G.MetaUI.enterLobby();
    else game.reset();
  });

  // ==================== 刷怪与弹射辅助（统一遍历 G.getAllHostiles()） ====================
  function findNearestHostile(x, y, maxRange, excludeUids) {
    var best = null;
    var bestDist = maxRange != null ? maxRange : Infinity;
    var hostiles = G.getAllHostiles ? G.getAllHostiles() : game.enemies;
    for (var i = 0; i < hostiles.length; i++) {
      var e = hostiles[i];
      if (e.dead) continue;
      if (excludeUids && excludeUids[e.uid]) continue;
      var d = G.Util.dist(x, y, e.x, e.y);
      if (d < bestDist) {
        bestDist = d;
        best = e;
      }
    }
    return best;
  }

  function spawnEnemyOffscreen(elite) {
    var w = G.CFG.world;
    var wCfg = G.CFG.wave;
    var pad = 42;
    var minRadius = Math.hypot(game.viewW * 0.5, game.viewH * 0.5) + wCfg.spawnMargin;
    var sx = w.width * 0.5;
    var sy = w.height * 0.5;
    var found = false;

    var in2DSpawn = !!(G.DimCinema && G.DimCinema.isIn2DMode && G.DimCinema.isIn2DMode());
    if (G.DimCollapse && G.DimCollapse.getPhase && G.DimCollapse.getPhase() > 0 && G.DimCollapse.getSpawnPointInSafe && !in2DSpawn) {
      var safeSp = G.DimCollapse.getSpawnPointInSafe(340, 760);
      sx = safeSp.x;
      sy = safeSp.y;
      found = true;
    } else if (in2DSpawn && game.player) {
      var side2d = Math.random() < 0.5 ? 1 : -1;
      var offX = game.viewW * 0.5 + G.Util.rand(70, 220);
      var tx2d = game.player.x + side2d * offX;
      if (tx2d < pad || tx2d > w.width - pad) tx2d = game.player.x - side2d * offX;
      sx = G.Util.clamp(tx2d, pad, w.width - pad);
      sy = G.Util.clamp(G.DimCinema.st.anchorY + G.Util.rand(-28, 28), pad, w.height - pad);
      found = true;
    } else {
      for (var attempt = 0; attempt < 24; attempt++) {
        var ang = Math.random() * Math.PI * 2;
        var dist = minRadius + G.Util.rand(0, 180);
        var tx = game.camera.x + Math.cos(ang) * dist;
        var ty = game.camera.y + Math.sin(ang) * dist;
        if (tx >= pad && tx <= w.width - pad && ty >= pad && ty <= w.height - pad) {
          sx = tx;
          sy = ty;
          found = true;
          break;
        }
      }
    }

    if (!found) {
      sx = game.player.x < w.width * 0.5 ? w.width - pad : pad;
      sy = G.Util.rand(pad, w.height - pad);
    }

    var rangedRatio =
      game.wave >= wCfg.rangedStartWave
        ? Math.min(wCfg.rangedMaxRatio, wCfg.rangedBaseRatio + (game.wave - 1) * 0.03)
        : 0;
    // 5 态机制生态矩阵：混入重盾 Aegis / 自爆冲撞 Rammer / 折光狙 Sniper，驱动绕背/踢桶/切维破局
    var rollT = Math.random();
    var type = 'melee';
    if (game.wave >= 2 && rollT < 0.14) type = 'sniper';
    else if (rollT < (game.wave >= 2 ? 0.28 : 0.16)) type = 'aegis';
    else if (rollT < (game.wave >= 2 ? 0.42 : 0.30)) type = 'rammer';
    else if (Math.random() < rangedRatio) type = 'ranged';
    var en = new G.Enemy(sx, sy, type, game.wave);
    if (G.DimWar && G.DimWar.assignEnemyDim) G.DimWar.assignEnemyDim(en);
    if (elite) G.Items.applyElite(en);
    game.enemies.push(en);
  }

  function updateWaveSpawner(dt) {
    if (G.M15 && G.M15.isOvertimeActive && G.M15.isOvertimeActive()) return;
    var wCfg = G.CFG.wave;
    if (game.waveRemainingToSpawn > 0) {
      game.spawnTimer -= dt;
      if (game.spawnTimer <= 0 && game.enemies.length < wCfg.maxAlive) {
        spawnEnemyOffscreen();
        game.waveRemainingToSpawn -= 1;
        if (game.waveRemainingToSpawn === 0) spawnEnemyOffscreen(true);
        var baseSpawnGap = Math.max(
          wCfg.spawnIntervalMin,
          wCfg.spawnIntervalBase - (game.wave - 1) * (wCfg.spawnIntervalStep || 0.055)
        );
        var pSpawnRate = (G.Protocols && G.Protocols.getSpawnRateMult) ? G.Protocols.getSpawnRateMult() : 1.0;
        game.spawnTimer = Math.max(0.14, baseSpawnGap / Math.max(0.5, pSpawnRate));
      }
    } else {
      var aliveWaveCount = 0;
      var nearAliveCount = 0;
      var wp = game.player;
      for (var wci = 0; wci < game.enemies.length; wci++) {
        var we = game.enemies[wci];
        if (we && !we.dead && !we.isVoidMirror) {
          aliveWaveCount++;
          if (wp && Math.hypot(we.x - wp.x, we.y - wp.y) <= 680) nearAliveCount++;
        }
      }
      // 底层防冷场逻辑：极速模式下若场上仅剩 <=2 只掉队在黑区远处的怪，不再死等 20s，直接顺滑衔接下一波！
      var canAdvance = (aliveWaveCount === 0) || (isPureMode() && aliveWaveCount <= 2 && nearAliveCount === 0);
      if (canAdvance) {
        var gapSec = isPureMode() ? 1.15 : wCfg.betweenWavesDelay;
        if (game.waveBreakTimer <= 0) {
          game.waveBreakTimer = gapSec;
        } else {
          game.waveBreakTimer -= dt;
          if (game.waveBreakTimer <= 0) {
            game.startWave(game.wave + 1, 0.20);
          }
        }
      }
    }
  }

  // ==================== 碰撞与弹射 ====================
  function resolveCollisions(dt) {
    var player = game.player;
    var enemies = game.enemies;
    var bullets = game.bullets;
    var sepForce = G.CFG.enemies.separationForce;

    for (var i = 0; i < enemies.length; i++) {
      var a = enemies[i];
      if (G.DimWar && G.DimWar.isDuelTarget && G.DimWar.isDuelTarget(a)) continue;
      if (G.DimCinema && G.DimCinema.isPaperFrozen && G.DimCinema.isPaperFrozen(a)) continue;
      for (var j = i + 1; j < enemies.length; j++) {
        var b = enemies[j];
        if (G.DimWar && G.DimWar.isDuelTarget && G.DimWar.isDuelTarget(b)) continue;
        if (G.DimCinema && G.DimCinema.isPaperFrozen && G.DimCinema.isPaperFrozen(b)) continue;
        var dx = b.x - a.x;
        var dy = b.y - a.y;
        var minD = a.radius + b.radius + 2;
        var d2 = dx * dx + dy * dy;
        if (d2 > 0.001 && d2 < minD * minD) {
          var d = Math.sqrt(d2);
          var push = ((minD - d) / minD) * sepForce * dt;
          var nx = dx / d;
          var ny = dy / d;
          if (a.isBoss && !b.isBoss) {
            b.x += nx * push * 2;
            b.y += ny * push * 2;
          } else if (b.isBoss && !a.isBoss) {
            a.x -= nx * push * 2;
            a.y -= ny * push * 2;
          } else {
            a.x -= nx * push;
            a.y -= ny * push;
            b.x += nx * push;
            b.y += ny * push;
          }
        }
      }
    }

    var in2DMode = !!(G.DimCinema && G.DimCinema.isIn2DMode && G.DimCinema.isIn2DMode());
    for (var k = 0; k < enemies.length; k++) {
      var e = enemies[k];
      if (e.dead || (e._spawnGrace || 0) > 0) continue;
      if (G.DimWar && G.DimWar.shouldIgnoreContactDamage && G.DimWar.shouldIgnoreContactDamage(e)) continue;
      if (in2DMode) {
        if (G.DimCinema && G.DimCinema.isEnemyIn2DPlane && !G.DimCinema.isEnemyIn2DPlane(e)) continue;
        if (Math.abs(player.x - e.x) < player.radius * 0.82 + e.radius * 0.88 && Math.abs((player.z || 0) - (e.z || 0)) < player.radius * 0.85 + e.radius + 4) {
          G.damagePlayer(e.contactDamage, e.x, e.y, false);
        }
      } else if (G.Util.dist(player.x, player.y, e.x, e.y) < player.radius * 0.80 + e.radius * 0.88) {
        G.damagePlayer(e.contactDamage, e.x, e.y, false);
      }
    }

    var hostiles = G.getAllHostiles ? G.getAllHostiles() : enemies;

    for (var bi = 0; bi < bullets.length; bi++) {
      var bul = bullets[bi];
      if (bul.dead) continue;

      if (bul.isPlayer) {
        for (var ei = 0; ei < hostiles.length; ei++) {
          var target = hostiles[ei];
          if (target.dead || bul.hitSet[target.uid]) continue;
          if (in2DMode && !target._in2DLane && Math.abs(target.y - G.DimCinema.st.anchorY) > 130) continue;
          var hitOk = (in2DMode || bul.is2DBullet)
            ? (Math.abs(bul.x - target.x) < bul.radius + target.radius + 6 && Math.abs((bul.z || 0) - (target.z || 0)) < bul.radius + target.radius + 22)
            : (G.Util.dist(bul.x, bul.y, target.x, target.y) < bul.radius + target.radius + 3);
          if (hitOk) {
            var isRicochet = Object.keys(bul.hitSet).length > 0;
            var isProcBul = !!bul.isProcBullet;
            var hitDmg = bul.damage;
            if ((target.acidVulnTimer || 0) > 0) {
              hitDmg *= 1.35;
            }
            if (!isProcBul && player && player.stats) {
              if (player.stats.crowbarBonus > 0 && target.maxHp > 0 && (target.hp / target.maxHp) >= 0.85) {
                hitDmg *= (1 + player.stats.crowbarBonus);
              }
              if (player.stats.eliteBonus > 0 && (target.isElite || target.isRaider || target.isBoss)) {
                hitDmg *= (1 + player.stats.eliteBonus);
              }
              var pCoeff = bul.procCoeff != null ? bul.procCoeff : 1;
              if (
                player.stats.voidExecuteChance > 0 &&
                !target.isElite && !target.isRaider && !target.isBoss && !target.isVoidMirror &&
                Math.random() < player.stats.voidExecuteChance * pCoeff
              ) {
                hitDmg = Math.max(hitDmg, target.hp + (target.shield || 0) + 1);
                game.spawnParticles(target.x, target.y, '#c46bff', 12, 230);
                game.spawnText(target.x, target.y - target.radius - 18, '虚空斩杀!', '#d89bff', 16);
              }
            }
            bul.hitSet[target.uid] = true;
            if (G.DimWar && G.DimWar.modifyPlayerDamage) {
              hitDmg = G.DimWar.modifyPlayerDamage(target, hitDmg, bul);
            }
            target.takeDamage(hitDmg, bul.angle, bul, isRicochet, isProcBul);
            if (!isProcBul && G.VoidCore && G.VoidCore.onBulletHit) {
              G.VoidCore.onBulletHit(target, hitDmg, bul);
            }

            var next = bul.ricochetLeft > 0
              ? findNearestHostile(target.x, target.y, G.CFG.bullet.ricochetRange, bul.hitSet)
              : null;
            if (next) {
              bul.ricochetLeft -= 1;
              if (bul.is2DBullet) {
                bul.angle = Math.atan2(-((next.z || 0) - (bul.z || 0)), next.x - bul.x);
                bul.vx = Math.cos(bul.angle) * bul.speed;
                bul.vy = 0;
                bul.vz = -Math.sin(bul.angle) * bul.speed;
              } else {
                bul.angle = Math.atan2(next.y - bul.y, next.x - bul.x);
                bul.vx = Math.cos(bul.angle) * bul.speed;
                bul.vy = Math.sin(bul.angle) * bul.speed;
              }
              bul.life = Math.max(bul.life, 0.45);
            } else if (bul.pierceLeft > 0) {
              bul.pierceLeft -= 1;
            } else {
              bul.dead = true;
            }
            break;
          }
        }
      } else {
        // 黄金宽容受击核（玩家真实受击半径内缩至 0.72×，外圈触发「✦ 擦弹」清冲刺CD，彻底杜绝擦肩中弹挫败感！）
        var pHurtR = player.radius * 0.72;
        var pHitOk = false;
        var pGrazeOk = false;
        if (in2DMode || bul.is2DBullet) {
          if (in2DMode && !bul.is2DBullet && Math.abs(bul.y - player.y) > bul.radius + player.radius + 26) {
            pHitOk = false;
          } else {
            var dx2 = Math.abs(bul.x - player.x);
            var dz2 = Math.abs((bul.z || 0) - (player.z || 0));
            pHitOk = (dx2 < bul.radius + pHurtR && dz2 < bul.radius + pHurtR + 4);
            pGrazeOk = !pHitOk && (dx2 < bul.radius + player.radius + 11 && dz2 < bul.radius + player.radius + 12);
          }
        } else {
          var distB = G.Util.dist(bul.x, bul.y, player.x, player.y);
          pHitOk = (distB < bul.radius + pHurtR);
          pGrazeOk = !pHitOk && (distB < bul.radius + player.radius + 11);
        }
        if (pHitOk) {
          if (G.DimWar && G.DimWar.shouldBlockProjectile && G.DimWar.shouldBlockProjectile(bul)) {
            continue;
          }
          bul.dead = true;
          G.damagePlayer(bul.damage, bul.x, bul.y, true);
        } else if (pGrazeOk && !bul._grazed && player.hp > 0 && !(G.DimWar && G.DimWar.shouldBlockProjectile && G.DimWar.shouldBlockProjectile(bul))) {
          bul._grazed = true;
          if (player.dashCooldown > 0) player.dashCooldown = Math.max(0, player.dashCooldown - 0.18);
          if (G.game && G.game.spawnParticles) G.game.spawnParticles(player.x, player.y, '#f5c242', 4, 150);
          if ((player._grazeSfxCd || 0) <= 0) {
            player._grazeSfxCd = 0.22;
            if (G.game && G.game.spawnText) G.game.spawnText(player.x, player.y - 26, '✦ 擦弹 -CD', '#f5c242', 12);
            if (G.SFX) G.SFX.play('graze');
          }
        }
      }
    }
  }

  // ==================== SUPERHOT 移动控时引擎 & 2:30 极速减法节奏 ====================
  var tf = {
    scale: 0.06,
    firePulse: 0,
    actionPulse: 0,
    lastMX: 0,
    lastMY: 0,
    wasFrozen: true,
    sfxCd: 0,
    doubleTriggered: false,
    beaconForced: false
  };

  function isPureMode() {
    return !!(G.CFG && G.CFG.superhot && G.CFG.superhot.pureMode);
  }

  function updateTimeFlow(rawDt) {
    var cfg = G.CFG && G.CFG.superhot;
    if (!cfg || !cfg.enabled || G.state !== 'PLAYING') {
      tf.scale = 1.0;
      return 1.0;
    }
    if (tf.firePulse > 0) tf.firePulse = Math.max(0, tf.firePulse - rawDt);
    if (tf.actionPulse > 0) tf.actionPulse = Math.max(0, tf.actionPulse - rawDt);
    if (tf.sfxCd > 0) tf.sfxCd = Math.max(0, tf.sfxCd - rawDt);

    var p = game.player;
    var moving = !!(input.up || input.down || input.left || input.right);
    var dashing = !!(p && (p.dashTimer > 0 || (p.z || 0) > 2));
    var firing = !!input.isFiring;
    var md = Math.hypot(input.mouseX - tf.lastMX, input.mouseY - tf.lastMY);
    tf.lastMX = input.mouseX;
    tf.lastMY = input.mouseY;

    var target = cfg.idleScale || 0.045;
    var activeInput = !!(moving || firing || dashing || tf.firePulse > 0 || tf.actionPulse > 0);
    if (activeInput) {
      target = 1.0;
      // 起步/开火瞬间立即托底 0.48 流速，彻底消灭静止态起步粘脚与单点发滞感
      if (tf.scale < 0.48) tf.scale = 0.48;
    } else if (md > 3.5) {
      target = Math.min(0.14, (cfg.aimScale || 0.075) + md * 0.002);
    }

    var rate = target > tf.scale ? 34 : 14;
    tf.scale += (target - tf.scale) * (1 - Math.exp(-rate * rawDt));
    if (tf.scale < 0.03) tf.scale = 0.03;
    if (tf.scale > 1.0) tf.scale = 1.0;

    var nowFrozen = tf.scale < 0.24;
    if (nowFrozen !== tf.wasFrozen && tf.sfxCd <= 0) {
      tf.wasFrozen = nowFrozen;
      tf.sfxCd = 0.36;
      if (G.SFX) G.SFX.play(nowFrozen ? 'timeFreeze' : 'timeResume');
    }

    // 极速节奏：未启用维度坍缩时走本地 60s/75s 兜底；启用维度坍缩时由 DimCollapse 统一控制 3:00 节点与奇点信标
    if (cfg.pureMode && G.state === 'PLAYING' && !(G.DimCollapse && G.DimCollapse.isActive && G.DimCollapse.isActive())) {
      if (!tf.doubleTriggered && game.elapsed >= (cfg.doublePhaseSec || 60)) {
        tf.doubleTriggered = true;
        if (G.SFX) G.SFX.play('blackFlash');
        if (p) game.spawnText(p.x, p.y - 54, '⚡ DOUBLE VALUE · 双倍狂潮!', '#ff1e3c', 22);
      }
      if (!tf.beaconForced && game.elapsed >= (cfg.beaconForceSec || 75)) {
        tf.beaconForced = true;
        if (G.M3 && !G.M3.beacon && G.M3.spawnBeacon) {
          G.M3.spawnBeacon();
        }
      }
    }
    return tf.scale;
  }

  G.TimeFlow = {
    reset: function () {
      tf.scale = 0.06;
      tf.firePulse = 0;
      tf.actionPulse = 0;
      tf.wasFrozen = true;
      tf.sfxCd = 0.5;
      tf.doubleTriggered = false;
      tf.beaconForced = false;
    },
    pulse: function (sec) {
      tf.actionPulse = Math.max(tf.actionPulse, sec || 0.22);
    },
    firePulse: function (sec) {
      tf.firePulse = Math.max(tf.firePulse, sec || 0.20);
    },
    getScale: function () { return tf.scale; },
    isFrozen: function () { return G.state === 'PLAYING' && tf.scale < 0.26; },
    isPureMode: isPureMode,
    isDoublePhase: function () {
      return tf.doubleTriggered || !!(G.DimCollapse && G.DimCollapse.isDoublePhase && G.DimCollapse.isDoublePhase());
    },
    getRaidRemaining: function () {
      if (G.DimCollapse && G.DimCollapse.isActive && G.DimCollapse.isActive()) {
        return G.DimCollapse.getRemaining();
      }
      var dur = (G.CFG && G.CFG.superhot && G.CFG.superhot.raidDuration) || 180;
      return Math.max(0, dur - (game.elapsed || 0));
    }
  };

  if (G.on) {
    G.on('onFire', function () {
      var fs = (G.CFG && G.CFG.superhot && G.CFG.superhot.fireImpulseSec) || 0.20;
      G.TimeFlow.firePulse(fs);
    });
  }

  // ==================== 更新与渲染 ====================
  var touchState = {
    enabled: false,
    usedTouch: false,
    stickId: null,
    aimTouchId: null,
    aimClientX: 0,
    aimClientY: 0,
    lastDirX: 1,
    lastDirY: 0,
    uiSyncAccum: 0
  };

  function syncTouchAutoAim() {
    if (!touchState.enabled || !touchState.usedTouch || G.state !== 'PLAYING' || !game.player || !game.camera) return false;
    var p = game.player;
    var camZoom = (game.camera.zoom > 0.1) ? game.camera.zoom : 1.0;
    // 优先 1：玩家正在画布空白区域手动点拖瞄准
    if (touchState.aimTouchId !== null) {
      var rect = canvas.getBoundingClientRect();
      var rw = rect.width > 0 ? rect.width : game.viewW;
      var rh = rect.height > 0 ? rect.height : game.viewH;
      input.mouseX = ((touchState.aimClientX - rect.left) * game.viewW) / rw;
      input.mouseY = ((touchState.aimClientY - rect.top) * game.viewH) / rh;
      input.worldMouseX = (input.mouseX - game.viewW * 0.5) / camZoom + game.camera.x;
      input.worldMouseY = (input.mouseY - game.viewH * 0.5) / camZoom + game.camera.y;
      return true;
    }
    // 优先 2：1D 斗牛模式直接锁定斗牛目标
    var tgt = null;
    if (G.DimWar && G.DimWar.isIn1D && G.DimWar.isIn1D() && G.DimWar.getDuelState) {
      var ds = G.DimWar.getDuelState();
      if (ds && ds.target && !ds.target.dead) tgt = ds.target;
    }
    // 优先 3：自动锁敌（最近存活敌人或掠夺者）
    if (!tgt) {
      tgt = findNearestHostile(p.x, p.y, 880, null);
    }
    var tx, ty;
    if (tgt) {
      tx = tgt.x;
      ty = tgt.y;
      // 2D 横版时保留水平方向与高度差，让准星与子弹准确贴合横版目标
      if (G.DimCinema && G.DimCinema.isIn2DMode && G.DimCinema.isIn2DMode()) {
        ty = p.y;
      }
    } else {
      tx = p.x + touchState.lastDirX * 260;
      ty = p.y + touchState.lastDirY * 260;
    }
    input.worldMouseX = tx;
    input.worldMouseY = ty;
    input.mouseX = (tx - game.camera.x) * camZoom + game.viewW * 0.5;
    input.mouseY = (ty - game.camera.y) * camZoom + game.viewH * 0.5;
    return true;
  }

  function setMobBtnLabel(id, text) {
    var btn = document.getElementById(id);
    if (!btn) return null;
    var sp = btn.querySelector('.mob-btn-txt');
    if (sp) sp.textContent = text;
    else btn.textContent = text;
    return btn;
  }

  function syncMobileTouchHUD(rdt) {
    if (!touchState.enabled) return;
    touchState.uiSyncAccum += rdt;
    if (touchState.uiSyncAccum < 0.08) return;
    touchState.uiSyncAccum = 0;
    var p = game.player;
    var dim = (G.DimWar && G.DimWar.getDim) ? G.DimWar.getDim() : '3D';
    var in2D = !!(G.DimCinema && G.DimCinema.isIn2DMode && G.DimCinema.isIn2DMode());
    var in1D = (dim === '1D');

    var jumpTxt = in1D ? '擦弹' : ((p && p.heroId === 'sentry') ? '跃/飞' : '跳跃');
    var jumpBtn = setMobBtnLabel('mob-btn-jump', jumpTxt);
    if (jumpBtn) {
      jumpBtn.classList.toggle('is-active-hold', !!input.jumpHeld);
      var jSub = jumpBtn.querySelector('.mob-btn-sub');
      if (jSub) jSub.textContent = in1D ? '躲弹' : ((p && p.heroId === 'sentry') ? '按住飞' : (in2D ? '二段/落' : '跃起'));
    }

    var dashBtn = document.getElementById('mob-btn-dash');
    if (dashBtn && p) {
      var cdOn = (p.dashCooldown && p.dashCooldown > 0.06);
      dashBtn.classList.toggle('is-cooling', !!cdOn);
      setMobBtnLabel('mob-btn-dash', cdOn ? p.dashCooldown.toFixed(1) + 's' : '闪避');
    }

    var dim2Btn = setMobBtnLabel('mob-btn-dim2d', in2D ? '回3D' : '切2D');
    if (dim2Btn) {
      dim2Btn.classList.toggle('is-in-2d', in2D);
    }

    var dim1Btn = setMobBtnLabel('mob-btn-dim1d', in1D ? '退1D' : '1D斗牛');
    var src1d = document.getElementById('dim-key-1d');
    if (dim1Btn) {
      var locked1d = src1d ? src1d.classList.contains('is-locked') : false;
      dim1Btn.classList.toggle('is-locked', locked1d && !in1D);
      dim1Btn.classList.toggle('is-in-1d', in1D);
    }

    var stimBtn = document.getElementById('mob-btn-stim');
    var srcStim = document.getElementById('belt-slot-0');
    if (stimBtn) {
      var filled = !!(srcStim && srcStim.classList.contains('is-filled'));
      var txt = srcStim ? (srcStim.textContent || '') : '';
      var m = txt.match(/×(\d+)/);
      var cnt = m ? parseInt(m[1], 10) : (filled ? 1 : 0);
      setMobBtnLabel('mob-btn-stim', '针×' + cnt);
      stimBtn.classList.toggle('is-empty', !filled || cnt <= 0);
      var lowHp = !!(p && p.maxHp > 0 && (p.hp / p.maxHp) <= 0.55 && cnt > 0);
      stimBtn.classList.toggle('is-urgent', lowHp);
    }
  }

  function getViewportBaseZoom() {
    var isMob = !!(typeof document !== 'undefined' && document.body && document.body.classList.contains('is-mobile-ui'));
    var vw = game.viewW || window.innerWidth || 1280;
    var vh = game.viewH || window.innerHeight || 720;
    if (!isMob && vw >= 1000 && vh >= 580) return 1.0;
    var z = Math.min(vw / 1180, vh / 640);
    return G.Util.clamp(z, 0.50, 1.0);
  }

  function update(dt, rawDt) {
    var rdt = (rawDt != null && rawDt > 0) ? rawDt : dt;
    if (!syncTouchAutoAim()) {
      syncMouseCoords();
    }
    if (G.state === 'PLAYING') {
      syncMobileTouchHUD(rdt);
    }

    if (G.state === 'PLAYING') {
      if (G.DimCollapse && G.DimCollapse.isCrushing && G.DimCollapse.isCrushing()) {
        G.DimCollapse.update(rdt);
      } else {
        game.elapsed += dt;
        game.player.update(dt, input, rdt);
        G.Items.update(dt, rdt);
        if (G.Scene && G.Scene.update) G.Scene.update(dt, game.camera, game.viewW, game.viewH, rdt);
        var freezeRaiders = !!(G.DimWar && G.DimWar.isUltFreezeActive && G.DimWar.isUltFreezeActive() && G.M3 && G.M3.raiders && G.M3.raiders.length);
        var snapCount = 0;
        if (freezeRaiders) {
          var rList = G.M3.raiders;
          for (var rsi = 0; rsi < rList.length && rsi < _raiderSnap.length; rsi++) {
            var rr = rList[rsi];
            if (!rr || rr.dead || (G.DimWar.isDuelTarget && G.DimWar.isDuelTarget(rr))) continue;
            var rs = _raiderSnap[snapCount++];
            rs.r = rr; rs.x = rr.x; rs.y = rr.y; rs.aim = rr.aimAngle; rs.tel = rr.telegraphTimer || 0; rs.burst = rr.burstLeft || 0;
          }
        }
        if (G.M3) G.M3.update(dt, rdt);
        if (freezeRaiders) {
          for (var rsr = 0; rsr < snapCount; rsr++) {
            var sr = _raiderSnap[rsr];
            if (sr.r && !sr.r.dead) {
              sr.r.x = sr.x; sr.r.y = sr.y; sr.r.aimAngle = sr.aim;
              sr.r.telegraphTimer = 0; sr.r.burstLeft = 0;
            }
            sr.r = null;
          }
        }
        if (G.DimWar && G.DimWar.isIn1D && G.DimWar.isIn1D()) {
          var curDuel = G.DimWar.getDuel();
          if (curDuel && curDuel.target && curDuel.target.isRaider && !curDuel.target.dead && G.DimWar.handleEnemyUpdate) {
            G.DimWar.handleEnemyUpdate(curDuel.target, dt, game.player);
          }
        }
        if (!isPureMode() && G.Shrines && G.Shrines.update) G.Shrines.update(dt);
        if (!isPureMode() && G.Events) G.Events.update(dt);
        if (G.VoidCore && G.VoidCore.update) G.VoidCore.update(dt);
        if (!isPureMode() && G.Tactical && G.Tactical.update) G.Tactical.update(dt);
        if (!isPureMode() && G.ContractsPod && G.ContractsPod.update) G.ContractsPod.update(dt);
        if (G.Cover && G.Cover.update) G.Cover.update(dt);
        if (G.DimWar && G.DimWar.update) G.DimWar.update(dt, rdt);
        if (G.DimCinema && G.DimCinema.update) G.DimCinema.update(dt, game.player, game.enemies, game.bullets);
        if (G.JuiceVFX && G.JuiceVFX.update) G.JuiceVFX.update(dt, rdt);
        if (G.M14 && G.M14.update) G.M14.update(dt);
        if (G.M15 && G.M15.update) G.M15.update(dt);
        if (G.SynergyCombo && G.SynergyCombo.update) G.SynergyCombo.update(dt);
        updateWaveSpawner(dt);

        var targetSpread = input.isFiring ? 4.2 : 0;
        crosshairSpread += (targetSpread - crosshairSpread) * (1 - Math.exp(-18 * rdt));
        if (crosshairKick > 0.05) crosshairKick *= Math.exp(-22 * rdt);
        else crosshairKick = 0;
        if (hitmarkerTimer > 0) hitmarkerTimer = Math.max(0, hitmarkerTimer - rdt);
        if (camZoomPunch > 0.0005) camZoomPunch *= Math.exp(-18 * rdt);
        else camZoomPunch = 0;

        for (var i = 0; i < game.enemies.length; i++) {
          game.enemies[i].update(dt, game.player);
        }
        for (var b = 0; b < game.bullets.length; b++) {
          game.bullets[b].update(dt);
        }
        if (G.LawCores && G.LawCores.update) G.LawCores.update(dt, rdt, input);

        if (G.DimWar && G.DimWar.isIn1D && G.DimWar.isIn1D() && G.DimWar.resolveCover1D) {
          G.DimWar.resolveCover1D();
        } else if (G.Cover && G.Cover.resolveAllCollisions) {
          G.Cover.resolveAllCollisions();
        }
        resolveCollisions(dt);
        if (G.BossRadar && G.BossRadar.update) G.BossRadar.update(dt);
        if (G.DimCollapse && G.DimCollapse.update) G.DimCollapse.update(rdt);
        if (G.RunMeta && G.RunMeta.update) G.RunMeta.update(dt, rdt);
        if (G.PortfolioSuite && G.PortfolioSuite.update) G.PortfolioSuite.update(dt, rdt);

        if (G.state === 'PLAYING' && game.player.hp <= 0) {
          game.triggerGameOver();
        }
      }
    }

    for (var p = game.particles.length - 1; p >= 0; p--) {
      game.particles[p].update(dt);
      if (game.particles[p].life <= 0) game.particles.splice(p, 1);
    }
    var textDt = Math.max(dt, rdt * 0.68);
    for (var t = game.texts.length - 1; t >= 0; t--) {
      game.texts[t].update(textDt);
      if (game.texts[t].life <= 0) game.texts.splice(t, 1);
    }
    for (var a = game.afterimages.length - 1; a >= 0; a--) {
      game.afterimages[a].update(dt);
      if (game.afterimages[a].life <= 0) game.afterimages.splice(a, 1);
    }

    for (var ei = game.enemies.length - 1; ei >= 0; ei--) {
      if (game.enemies[ei].dead) game.enemies.splice(ei, 1);
    }
    for (var bi = game.bullets.length - 1; bi >= 0; bi--) {
      if (game.bullets[bi].dead) game.bullets.splice(bi, 1);
    }

    var cam = game.camera;
    var cCfg = G.CFG.camera;
    // 动态前瞻视野：准星贴身零晃动，拉远平滑扩展至 84px，叠加轻微移动方向预判
    var mdxN = (input.mouseX - game.viewW * 0.5) / Math.max(1, game.viewW * 0.5);
    var mdyN = (input.mouseY - game.viewH * 0.5) / Math.max(1, game.viewH * 0.5);
    var mRad = Math.min(1, Math.hypot(mdxN, mdyN));
    var dynLook = mRad < 0.08 ? 0 : ((mRad - 0.08) / 0.92) * Math.max(82, cCfg.lookAhead * 1.9);
    var lookX = Math.cos(game.player.aimAngle) * dynLook + (game.player.vx || 0) * 0.075;
    var lookY = Math.sin(game.player.aimAngle) * dynLook + (game.player.vy || 0) * 0.075;
    var followFactor = 1 - Math.exp(-cCfg.smooth * rdt);
    cam.x += (game.player.x + lookX - cam.x) * followFactor;
    if (G.DimCinema && G.DimCinema.st && G.DimCinema.st.pitch < 0.85) {
      var targetCamY = G.DimCinema.st.anchorY - Math.min(110, (game.player.z || 0) * 0.45) - (1 - G.DimCinema.st.pitch) * 60;
      cam.y += (targetCamY - cam.y) * followFactor;
    } else {
      cam.y += (game.player.y + lookY - cam.y) * followFactor;
    }
    var baseViewZoom = getViewportBaseZoom();
    var tgtZoom = (((G.DimWar && G.DimWar.getTargetZoom) ? G.DimWar.getTargetZoom() : 1.0)
      + ((G.DimCinema && G.DimCinema.getZoomOvershoot) ? G.DimCinema.getZoomOvershoot() : 0)
      + camZoomPunch) * baseViewZoom;
    cam.zoom = (cam.zoom > 0.1 ? cam.zoom : baseViewZoom) + (tgtZoom - (cam.zoom > 0.1 ? cam.zoom : baseViewZoom)) * (1 - Math.exp(-7 * rdt));
    if (G.state === 'PLAYING') {
      cam.shake = Math.max(0, cam.shake - G.CFG.feel.shakeDecay * rdt);
      if (cam.shakeTime > 0) cam.shakeTime = Math.max(0, cam.shakeTime - rdt);
    } else {
      cam.shake = 0;
      cam.shakeTime = 0;
      cam.shakeMag = 0;
    }

    game.syncHUD();
  }

  function drawArena(ctx) {
    var w = G.CFG.world;
    var cz = (game.camera && game.camera.zoom > 0.1) ? game.camera.zoom : 1.0;
    var halfW = (game.viewW * 0.5) / cz;
    var halfH = (game.viewH * 0.5) / cz;
    var left = Math.max(0, Math.floor((game.camera.x - halfW) / w.gridSize) * w.gridSize);
    var right = Math.min(w.width, Math.ceil((game.camera.x + halfW) / w.gridSize) * w.gridSize);
    var top = Math.max(0, Math.floor((game.camera.y - halfH) / w.gridSize) * w.gridSize);
    var bottom = Math.min(w.height, Math.ceil((game.camera.y + halfH) / w.gridSize) * w.gridSize);

    ctx.fillStyle = w.floorColor;
    ctx.fillRect(0, 0, w.width, w.height);

    ctx.lineWidth = 1;
    for (var x = left; x <= right; x += w.gridSize) {
      ctx.strokeStyle = x % (w.gridSize * 4) === 0 ? w.gridMajorColor : w.gridColor;
      ctx.beginPath();
      ctx.moveTo(x, top);
      ctx.lineTo(x, bottom);
      ctx.stroke();
    }
    for (var y = top; y <= bottom; y += w.gridSize) {
      ctx.strokeStyle = y % (w.gridSize * 4) === 0 ? w.gridMajorColor : w.gridColor;
      ctx.beginPath();
      ctx.moveTo(left, y);
      ctx.lineTo(right, y);
      ctx.stroke();
    }

    ctx.save();
    ctx.strokeStyle = 'rgba(255, 54, 84, 0.28)';
    ctx.lineWidth = w.borderWidth + 10;
    ctx.strokeRect(0, 0, w.width, w.height);

    ctx.strokeStyle = w.borderColor;
    ctx.lineWidth = w.borderWidth;
    ctx.strokeRect(0, 0, w.width, w.height);
    ctx.restore();
  }

  function drawCrosshair(ctx) {
    if (G.state !== 'PLAYING') return;
    var x = input.mouseX;
    var y = input.mouseY;
    var locked = !!game.magnetTarget;
    var spreadNow = crosshairSpread + crosshairKick;
    var gap = locked ? Math.max(2.5, 5 + spreadNow - 2.4) : 5 + spreadNow;
    var len = locked ? 8.5 : 7.2;

    ctx.save();
    ctx.translate(x, y);
    ctx.lineCap = 'round';

    // 纯白金殿高对比准星：白边托衬 + 暗墨十字 + 锁敌猩红闪烁 + 单发回弹
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.lineWidth = 4.2;
    ctx.beginPath();
    ctx.moveTo(-gap - len, 0); ctx.lineTo(-gap, 0);
    ctx.moveTo(gap, 0); ctx.lineTo(gap + len, 0);
    ctx.moveTo(0, -gap - len); ctx.lineTo(0, -gap);
    ctx.moveTo(0, gap); ctx.lineTo(0, gap + len);
    ctx.stroke();

    ctx.strokeStyle = locked ? '#ff1e3c' : (input.isFiring ? '#ff3654' : '#111622');
    ctx.lineWidth = 2.2;
    ctx.stroke();

    // 命中确认 Hitmarker ×（普通白黑 / 暴击熔金大× / 击杀猩红爆裂×）
    if (hitmarkerTimer > 0) {
      var hmT = hitmarkerTimer / Math.max(0.01, hitmarkerMax);
      var hmIn = (hitmarkerKind === 2 ? 6.5 : 5.0) + (1 - hmT) * 3.5;
      var hmOut = hmIn + (hitmarkerKind === 2 ? 9.5 : (hitmarkerKind === 1 ? 8.0 : 6.0));
      var hmCol = hitmarkerKind === 2 ? '#ff1e3c' : (hitmarkerKind === 1 ? '#f5c242' : '#ffffff');
      ctx.save();
      ctx.globalAlpha = Math.min(1, hmT * 1.6);
      ctx.strokeStyle = '#070a12';
      ctx.lineWidth = hitmarkerKind === 2 ? 4.8 : 3.8;
      ctx.beginPath();
      ctx.moveTo(-hmOut, -hmOut); ctx.lineTo(-hmIn, -hmIn);
      ctx.moveTo(hmOut, -hmOut); ctx.lineTo(hmIn, -hmIn);
      ctx.moveTo(-hmOut, hmOut); ctx.lineTo(-hmIn, hmIn);
      ctx.moveTo(hmOut, hmOut); ctx.lineTo(hmIn, hmIn);
      ctx.stroke();
      ctx.strokeStyle = hmCol;
      ctx.lineWidth = hitmarkerKind === 2 ? 2.6 : 2.0;
      ctx.stroke();
      ctx.restore();
    }

    // 准星下方极简冲刺冷却微弧（余光即可确认 Shift 冲刺转好）
    var pl = game.player;
    if (pl && pl.dashCooldown > 0) {
      var dMax = Math.max(0.2, G.CFG.dash.cooldown * ((pl.stats && pl.stats.dashCdMult) || 1));
      var dProg = G.Util.clamp(1 - pl.dashCooldown / dMax, 0, 1);
      var a0 = Math.PI * 0.25;
      var a1 = Math.PI * 0.75;
      ctx.strokeStyle = 'rgba(7, 10, 18, 0.55)';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.arc(0, 0, 18, a0, a1);
      ctx.stroke();
      ctx.strokeStyle = '#f5c242';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(0, 0, 18, a0, a0 + (a1 - a0) * dProg);
      ctx.stroke();
    }

    ctx.fillStyle = locked ? '#ff1e3c' : (input.isFiring ? '#ff1e3c' : '#111622');
    ctx.beginPath();
    ctx.arc(0, 0, 2.0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    if (G.LawCores && G.LawCores.drawCrosshairRing) G.LawCores.drawCrosshairRing(ctx, x, y);
  }

  function render() {
    var curDpr = Math.min(window.devicePixelRatio || 1, 2);
    if (game.viewW !== window.innerWidth || game.viewH !== window.innerHeight || game.dpr !== curDpr) {
      resizeCanvas();
    }
    ctx.setTransform(game.dpr, 0, 0, game.dpr, 0, 0);
    ctx.fillStyle = G.CFG.world.voidColor;
    ctx.fillRect(0, 0, game.viewW, game.viewH);

    if (G.state === 'LOBBY' || !game.player) return;

    var shakeX = 0;
    var shakeY = 0;
    if (G.state === 'PLAYING') {
      if (game.camera.shake > 0) {
        shakeX += (Math.random() - 0.5) * 2 * game.camera.shake;
        shakeY += (Math.random() - 0.5) * 2 * game.camera.shake;
      }
      if (game.camera.shakeTime > 0 && game.camera.shakeMag > 0) {
        var dirRatio = game.camera.shakeTime / Math.max(0.01, game.camera.shakeMaxTime);
        var dirAmp = game.camera.shakeMag * dirRatio;
        shakeX += game.camera.shakeDirX * dirAmp;
        shakeY += game.camera.shakeDirY * dirAmp;
      }
      shakeX = G.Util.clamp(shakeX, -14, 14);
      shakeY = G.Util.clamp(shakeY, -14, 14);
    }

    var camZoom = (game.camera && game.camera.zoom > 0.1) ? game.camera.zoom : 1.0;
    if (G.DimCinema && G.DimCinema.draw2DBackdrop) {
      G.DimCinema.draw2DBackdrop(ctx, game.camera.x, game.viewW, game.viewH);
    }
    ctx.save();
    ctx.translate(game.viewW * 0.5, game.viewH * 0.5);
    if (Math.abs(camZoom - 1.0) > 0.001) ctx.scale(camZoom, camZoom);
    ctx.translate(
      Math.round(-game.camera.x + shakeX),
      Math.round(-game.camera.y + shakeY)
    );

    var cinePitch = (G.DimCinema && G.DimCinema.st) ? G.DimCinema.st.pitch : 1.0;
    if (cinePitch > 0.08) {
      ctx.save();
      if (cinePitch < 0.999) {
        var ay = G.DimCinema.st.anchorY;
        ctx.translate(0, ay);
        ctx.scale(1, Math.max(0.08, cinePitch));
        ctx.translate(0, -ay);
        ctx.globalAlpha = cinePitch;
      }
      if (G.Scene && G.Scene.drawArena) {
        G.Scene.drawArena(ctx, game.camera, game.viewW, game.viewH);
      } else {
        drawArena(ctx);
      }
      ctx.restore();
    }
    if (G.DimCollapse && G.DimCollapse.drawGround) G.DimCollapse.drawGround(ctx);
    if (G.RunMeta && G.RunMeta.drawGhostOnWorld) G.RunMeta.drawGhostOnWorld(ctx);
    G.Items.drawGround(ctx);
    if (G.Cover && G.Cover.drawGround) G.Cover.drawGround(ctx);
    if (G.DimWar && G.DimWar.drawGround) G.DimWar.drawGround(ctx);
    if (G.M14 && G.M14.drawGround) G.M14.drawGround(ctx);
    if (G.M3) G.M3.drawGround(ctx);
    if (!isPureMode() && G.Shrines && G.Shrines.drawGround) G.Shrines.drawGround(ctx);
    if (!isPureMode() && G.ContractsPod && G.ContractsPod.drawGround) G.ContractsPod.drawGround(ctx);
    if (!isPureMode() && G.Events) G.Events.drawGround(ctx);
    if (G.VoidCore && G.VoidCore.drawGround) G.VoidCore.drawGround(ctx);
    if (G.BossRadar && G.BossRadar.drawGround) G.BossRadar.drawGround(ctx);

    for (var a = 0; a < game.afterimages.length; a++) game.afterimages[a].draw(ctx);
    if (G.Cover && G.Cover.drawEntities) G.Cover.drawEntities(ctx);
    var in2DRender = !!(G.DimCinema && G.DimCinema.isIn2DMode && G.DimCinema.isIn2DMode());
    for (var i = 0; i < game.enemies.length; i++) {
      var ren = game.enemies[i];
      if (G.DimCinema && G.DimCinema.isPaperFrozen && G.DimCinema.isPaperFrozen(ren)) {
        ctx.save();
        ctx.globalAlpha = 0.88;
        ren.draw(ctx);
        ctx.restore();
      } else if (G.DimWar && G.DimWar.isOffRailHostile && G.DimWar.isOffRailHostile(ren)) {
        ctx.save();
        ctx.globalAlpha = 0.22;
        ren.draw(ctx);
        ctx.restore();
      } else if (in2DRender && !ren._in2DLane && Math.abs(ren.y - G.DimCinema.st.anchorY) > 130) {
        ctx.save();
        ctx.globalAlpha = 0.16;
        ren.draw(ctx);
        ctx.restore();
      } else {
        ren.draw(ctx);
      }
    }
    if (G.M3) {
      if (G.DimWar && G.DimWar.isIn1D && G.DimWar.isIn1D()) {
        ctx.save();
        ctx.globalAlpha = 0.88;
        G.M3.drawEntities(ctx);
        ctx.restore();
      } else {
        G.M3.drawEntities(ctx);
      }
    }
    if (!isPureMode() && G.Events) G.Events.drawEntities(ctx);
    if (G.VoidCore && G.VoidCore.drawEntities) G.VoidCore.drawEntities(ctx);
    if (G.BossRadar && G.BossRadar.drawBoss) {
      var bossOff = !!(G.DimWar && G.DimWar.isIn1D && G.DimWar.isIn1D() && G.DimWar.getDuel() && (!G.DimWar.getDuel().target || !G.DimWar.getDuel().target.isBoss));
      if (bossOff) {
        ctx.save();
        ctx.globalAlpha = 0.88;
        G.BossRadar.drawBoss(ctx);
        ctx.restore();
      } else {
        G.BossRadar.drawBoss(ctx);
      }
    }
    if (G.DimWar && G.DimWar.drawWorld) G.DimWar.drawWorld(ctx);
    if (G.DimCinema && G.DimCinema.drawWorldExtras) G.DimCinema.drawWorldExtras(ctx, game.camera.x);
    if (G.M14 && G.M14.drawWorld) G.M14.drawWorld(ctx);
    if (G.M15 && G.M15.drawWorld) G.M15.drawWorld(ctx);

    if (G.state !== 'DEAD') {
      if (G.Models && G.Models.drawHeroBdAura) {
        G.Models.drawHeroBdAura(ctx, game.player, game.inventory, game.elapsed);
      }
      game.player.draw(ctx);
      G.drawLootAura(ctx, game.player.x, game.player.y, G.Items.tierCounts());
      if (!isPureMode() && G.Tactical && G.Tactical.drawWorld) G.Tactical.drawWorld(ctx);
      if (G.SynergyCombo && G.SynergyCombo.drawWorld) G.SynergyCombo.drawWorld(ctx);
    }

    // 最高可读性分层：玩家弹道 → 红装技能特效 → 敌方子弹（敌弹永远置顶清晰可见）
    for (var b = 0; b < game.bullets.length; b++) {
      if (game.bullets[b].isPlayer) game.bullets[b].draw(ctx);
    }
    G.Items.drawFx(ctx);
    if (G.JuiceVFX && G.JuiceVFX.drawWorld) G.JuiceVFX.drawWorld(ctx);
    for (var eb = 0; eb < game.bullets.length; eb++) {
      if (!game.bullets[eb].isPlayer) game.bullets[eb].draw(ctx);
    }
    for (var p = 0; p < game.particles.length; p++) game.particles[p].draw(ctx);
    if (G.PortfolioSuite && G.PortfolioSuite.drawWorld) G.PortfolioSuite.drawWorld(ctx);
    if (G.DimCollapse && G.DimCollapse.drawWorld) G.DimCollapse.drawWorld(ctx);
    if (G.Scene && G.Scene.drawAtmosphere) G.Scene.drawAtmosphere(ctx);
    for (var t = 0; t < game.texts.length; t++) game.texts[t].draw(ctx);

    ctx.restore();

    if (G.Scene && G.Scene.drawScreenVignette) G.Scene.drawScreenVignette(ctx, game.viewW, game.viewH);
    if (G.M3) G.M3.drawScreenOverlay(ctx);
    if (!isPureMode() && G.Events) G.Events.drawScreenOverlay(ctx);
    if (!isPureMode() && G.ContractsPod && G.ContractsPod.drawScreenOverlay) G.ContractsPod.drawScreenOverlay(ctx);
    if (G.BossRadar && G.BossRadar.drawScreenOverlay) G.BossRadar.drawScreenOverlay(ctx);
    if (G.DimWar && G.DimWar.drawScreenOverlay) G.DimWar.drawScreenOverlay(ctx);
    if (G.DimCinema && G.DimCinema.drawDomainScreenOverlay) G.DimCinema.drawDomainScreenOverlay(ctx, game.viewW, game.viewH);
    if (G.JuiceVFX && G.JuiceVFX.drawScreenOverlay) G.JuiceVFX.drawScreenOverlay(ctx, game.viewW, game.viewH);
    if (G.DimCollapse && G.DimCollapse.drawScreenOverlay) G.DimCollapse.drawScreenOverlay(ctx, game.viewW, game.viewH);
    if (G.PortfolioSuite && G.PortfolioSuite.drawScreenOverlay) G.PortfolioSuite.drawScreenOverlay(ctx, game.viewW, game.viewH);
    if (G.M14 && G.M14.drawScreenOverlay) G.M14.drawScreenOverlay(ctx);
    if (G.VoidCore && G.VoidCore.drawScreenOverlay) G.VoidCore.drawScreenOverlay(ctx);
    if (!(G.VoidCore && G.VoidCore.isScopeActive && G.VoidCore.isScopeActive())) drawCrosshair(ctx);
  }

  // ==================== 主循环（非 PLAYING 态彻底冻结；强制 dt <= 0.05s；升维狙击双时钟） ====================
  var lastTime = performance.now();
  function loop(now) {
    var rawDt = Math.min(Math.max((now - lastTime) / 1000, 0), 0.05);
    lastTime = now;

    try {
      if (G.state === 'PLAYING') {
        if (G.VoidCore && G.VoidCore.updateScopeClock) G.VoidCore.updateScopeClock(rawDt);
        if (G.DimCinema && G.DimCinema.tickUnscaled) G.DimCinema.tickUnscaled(rawDt);
        if (hitstopTimer > 0) {
          hitstopTimer = Math.max(0, hitstopTimer - rawDt);
        } else {
          var cineScale = (G.DimCinema && G.DimCinema.getTimeScale) ? G.DimCinema.getTimeScale() : 1.0;
          var shScale = updateTimeFlow(rawDt);
          var worldDt = rawDt * cineScale * shScale;
          update(worldDt, rawDt);
        }
      }
      render();
      if (G.LobbyBg && G.LobbyBg.tick) G.LobbyBg.tick(rawDt);
      if (G.HeroShowcase && G.HeroShowcase.tick) G.HeroShowcase.tick(rawDt);
      if (G.BGM) G.BGM.tick(rawDt);
      if (G.JuiceVFX && G.JuiceVFX.tickUI) G.JuiceVFX.tickUI(rawDt);
      if (G.RunMeta && G.RunMeta.tickUI) G.RunMeta.tickUI(rawDt);
      if (G.M15 && G.M15.tickUI) G.M15.tickUI(rawDt);
      if (G.Items && G.Items.tickNotice) G.Items.tickNotice(rawDt);
      if (G.MetaUI && G.MetaUI.tickNotice) G.MetaUI.tickNotice(rawDt);
    } catch (loopErr) {
      reportRuntimeError(loopErr);
    }
    requestAnimationFrame(loop);
  }

  // 手机与电脑严格分流：PC 端永远隐藏触屏按键；手机/平板启用横屏提示 + 王者荣耀扇形布局（支持 ?touch=1 预览）
  function initMobileTouchControls() {
    var forcePreview = false;
    try {
      forcePreview = /[?&]touch=1\b/i.test(window.location.search || '');
    } catch (_e) {}
    var ua = (navigator && navigator.userAgent) ? navigator.userAgent : '';
    var isMobileUA = /Android|iPhone|iPad|iPod|Mobile|HarmonyOS|MicroMessenger|IEMobile/i.test(ua);
    var isTouchOnly = !!(window.matchMedia && window.matchMedia('(pointer: coarse) and (hover: none)').matches);
    var isMobileEnv = forcePreview || isMobileUA || isTouchOnly;

    var mobPad = document.getElementById('mobile-touch-controls');
    var portraitGate = document.getElementById('mobile-portrait-gate');
    var dismissBtn = document.getElementById('mob-portrait-dismiss');

    if (!isMobileEnv) {
      document.body.classList.add('is-desktop-ui');
      document.body.classList.remove('is-mobile-ui');
      document.body.classList.remove('is-touch-device');
      if (mobPad) mobPad.classList.add('hidden');
      if (portraitGate) portraitGate.classList.add('hidden');
      return;
    }

    touchState.enabled = true;
    touchState.usedTouch = true;
    document.body.classList.remove('is-desktop-ui');
    document.body.classList.add('is-mobile-ui');
    document.body.classList.add('is-touch-device');
    if (mobPad) mobPad.classList.toggle('hidden', G.state !== 'PLAYING');

    function syncPortraitGate() {
      if (!portraitGate) return;
      var isPortrait = window.innerHeight > window.innerWidth * 1.05;
      var dismissed = document.body.classList.contains('portrait-gate-dismissed');
      portraitGate.classList.toggle('hidden', !isPortrait || dismissed);
    }
    syncPortraitGate();
    window.addEventListener('resize', syncPortraitGate);
    window.addEventListener('orientationchange', syncPortraitGate);
    if (dismissBtn) {
      dismissBtn.addEventListener('click', function () {
        document.body.classList.add('portrait-gate-dismissed');
        syncPortraitGate();
      });
    }

    function enableTouchUI() {
      touchState.enabled = true;
      touchState.usedTouch = true;
      if (mobPad) mobPad.classList.toggle('hidden', G.state !== 'PLAYING');
    }

    var stickZone = document.getElementById('mobile-stick-zone');
    var knob = document.getElementById('mobile-stick-knob');
    var fireBtn = document.getElementById('mob-btn-fire');
    var jumpBtn = document.getElementById('mob-btn-jump');
    var dashBtn = document.getElementById('mob-btn-dash');
    var dim2Btn = document.getElementById('mob-btn-dim2d');
    var dim1Btn = document.getElementById('mob-btn-dim1d');
    var stimBtn = document.getElementById('mob-btn-stim');

    function isPadPointer(e) {
      if (!e) return false;
      return e.pointerType === 'touch' || e.pointerType === 'pen' || forcePreview || touchState.enabled;
    }

    if (stickZone && knob) {
      var updateStick = function (clientX, clientY) {
        var r = stickZone.getBoundingClientRect();
        var cx = r.left + r.width * 0.5;
        var cy = r.top + r.height * 0.5;
        var dx = clientX - cx;
        var dy = clientY - cy;
        var maxR = Math.max(26, r.width * 0.36);
        var dist = Math.hypot(dx, dy) || 1;
        var cl = Math.min(maxR, dist);
        var nx = (dx / dist) * (cl / maxR);
        var ny = (dy / dist) * (cl / maxR);
        knob.style.transform = 'translate(' + Math.round(nx * maxR) + 'px,' + Math.round(ny * maxR) + 'px)';
        input.left = nx < -0.22;
        input.right = nx > 0.22;
        input.up = ny < -0.22;
        input.down = ny > 0.22;
        if (Math.hypot(nx, ny) > 0.24) {
          var len = Math.hypot(nx, ny) || 1;
          touchState.lastDirX = nx / len;
          touchState.lastDirY = ny / len;
        }
      };
      stickZone.addEventListener('pointerdown', function (e) {
        if (!isPadPointer(e)) return;
        enableTouchUI();
        if (G.SFX) G.SFX.unlock();
        if (touchState.stickId === null) {
          e.preventDefault();
          touchState.stickId = e.pointerId;
          if (stickZone.setPointerCapture) {
            try { stickZone.setPointerCapture(e.pointerId); } catch (_ce) {}
          }
          stickZone.classList.add('is-active');
          updateStick(e.clientX, e.clientY);
        }
      });
      stickZone.addEventListener('pointermove', function (e) {
        if (touchState.stickId === null || e.pointerId !== touchState.stickId) return;
        e.preventDefault();
        updateStick(e.clientX, e.clientY);
      });
      var endStick = function (e) {
        if (touchState.stickId === null || (e && e.pointerId !== touchState.stickId)) return;
        touchState.stickId = null;
        stickZone.classList.remove('is-active');
        knob.style.transform = 'translate(0px, 0px)';
        input.left = input.right = input.up = input.down = false;
      };
      stickZone.addEventListener('pointerup', endStick);
      stickZone.addEventListener('pointercancel', endStick);
    }

    // 画布空白处点触/拖动：支持手动指哪打哪（炸油桶/点狙击手），松手切回自动锁敌
    if (canvas) {
      canvas.addEventListener('pointerdown', function (e) {
        if (G.state !== 'PLAYING' || !e || e.pointerType !== 'touch') return;
        enableTouchUI();
        if (G.SFX) G.SFX.unlock();
        if (touchState.aimTouchId === null) {
          e.preventDefault();
          touchState.aimTouchId = e.pointerId;
          touchState.aimClientX = e.clientX;
          touchState.aimClientY = e.clientY;
          syncTouchAutoAim();
        }
      });
      canvas.addEventListener('pointermove', function (e) {
        if (touchState.aimTouchId === null || !e || e.pointerId !== touchState.aimTouchId) return;
        e.preventDefault();
        touchState.aimClientX = e.clientX;
        touchState.aimClientY = e.clientY;
        syncTouchAutoAim();
      });
      var endCanvasAim = function (e) {
        if (touchState.aimTouchId === null || (e && e.pointerId !== touchState.aimTouchId)) return;
        touchState.aimTouchId = null;
      };
      canvas.addEventListener('pointerup', endCanvasAim);
      canvas.addEventListener('pointercancel', endCanvasAim);
    }

    if (fireBtn) {
      var firePtrId = null;
      fireBtn.addEventListener('pointerdown', function (e) {
        if (!isPadPointer(e)) return;
        e.preventDefault();
        enableTouchUI();
        if (G.SFX) G.SFX.unlock();
        firePtrId = e.pointerId;
        if (fireBtn.setPointerCapture) {
          try { fireBtn.setPointerCapture(e.pointerId); } catch (_ce) {}
        }
        syncTouchAutoAim();
        input.isFiring = true;
        fireBtn.classList.add('is-pressed');
        if (G.TimeFlow && G.TimeFlow.firePulse) G.TimeFlow.firePulse(0.18);
      });
      var stopFire = function (e) {
        if (firePtrId !== null && e && e.pointerId !== firePtrId) return;
        firePtrId = null;
        input.isFiring = false;
        fireBtn.classList.remove('is-pressed');
      };
      fireBtn.addEventListener('pointerup', stopFire);
      fireBtn.addEventListener('pointercancel', stopFire);
    }

    if (jumpBtn) {
      var jumpPtrId = null;
      jumpBtn.addEventListener('pointerdown', function (e) {
        if (!isPadPointer(e)) return;
        e.preventDefault();
        enableTouchUI();
        if (G.SFX) G.SFX.unlock();
        jumpPtrId = e.pointerId;
        if (jumpBtn.setPointerCapture) {
          try { jumpBtn.setPointerCapture(e.pointerId); } catch (_ce) {}
        }
        input.jumpHeld = true;
        jumpBtn.classList.add('is-pressed');
        if (G.state === 'PLAYING' && game.player) {
          var mx = (input.right ? 1 : 0) - (input.left ? 1 : 0);
          var my = (input.down ? 1 : 0) - (input.up ? 1 : 0);
          var curDim = (G.DimWar && G.DimWar.getDim) ? G.DimWar.getDim() : '3D';
          if (G.DimCinema && G.DimCinema.isIn2DMode && G.DimCinema.isIn2DMode()) {
            G.DimCinema.trigger2DAction(game.player, input.down);
          } else if (curDim === '3D' && G.DimWar && G.DimWar.tryJump) {
            G.DimWar.tryJump();
          } else if (curDim === '1D' && G.DimWar && G.DimWar.tryBullfightGraze) {
            G.DimWar.tryBullfightGraze(mx, my);
          } else {
            game.player.tryDash(mx, my);
          }
        }
      });
      var stopJump = function (e) {
        if (jumpPtrId !== null && e && e.pointerId !== jumpPtrId) return;
        jumpPtrId = null;
        input.jumpHeld = false;
        jumpBtn.classList.remove('is-pressed');
        if (G.DimCinema && G.DimCinema.onJumpRelease && game.player) G.DimCinema.onJumpRelease(game.player);
      };
      jumpBtn.addEventListener('pointerup', stopJump);
      jumpBtn.addEventListener('pointercancel', stopJump);
    }

    if (dashBtn) {
      dashBtn.addEventListener('pointerdown', function (e) {
        if (!isPadPointer(e)) return;
        e.preventDefault();
        enableTouchUI();
        if (G.SFX) G.SFX.unlock();
        dashBtn.classList.add('is-pressed');
        if (G.state === 'PLAYING' && game.player) {
          var dmx = (input.right ? 1 : 0) - (input.left ? 1 : 0);
          var dmy = (G.DimCinema && G.DimCinema.isIn2DMode && G.DimCinema.isIn2DMode()) ? 0 : ((input.down ? 1 : 0) - (input.up ? 1 : 0));
          game.player.tryDash(dmx, dmy);
        }
      });
      var stopDash = function () { dashBtn.classList.remove('is-pressed'); };
      dashBtn.addEventListener('pointerup', stopDash);
      dashBtn.addEventListener('pointercancel', stopDash);
    }

    if (dim2Btn) {
      dim2Btn.addEventListener('pointerdown', function (e) {
        if (!isPadPointer(e)) return;
        e.preventDefault();
        enableTouchUI();
        if (G.SFX) G.SFX.unlock();
        if (G.state === 'PLAYING' && G.DimWar && G.DimWar.toggle3D2D) G.DimWar.toggle3D2D();
      });
    }

    if (dim1Btn) {
      dim1Btn.addEventListener('pointerdown', function (e) {
        if (!isPadPointer(e)) return;
        e.preventDefault();
        enableTouchUI();
        if (G.SFX) G.SFX.unlock();
        if (G.state === 'PLAYING' && G.DimWar) {
          if (G.DimWar.isIn1D && G.DimWar.isIn1D() && G.DimWar.switchDim) G.DimWar.switchDim('3D');
          else if (G.DimWar.switchDim) G.DimWar.switchDim('1D');
        }
      });
    }

    if (stimBtn) {
      stimBtn.addEventListener('pointerdown', function (e) {
        if (!isPadPointer(e)) return;
        e.preventDefault();
        enableTouchUI();
        if (G.SFX) G.SFX.unlock();
        if (G.state === 'PLAYING' && G.M15 && G.M15.useBeltSlot) G.M15.useBeltSlot(0);
      });
    }
  }
  initMobileTouchControls();

  if (G.Stash && G.Stash.init) G.Stash.init();
  if (G.MetaUI && G.MetaUI.init) G.MetaUI.init();
  if (G.Tactical && G.Tactical.init) G.Tactical.init();
  if (G.Codex && G.Codex.init) G.Codex.init();
  if (G.Protocols && G.Protocols.init) G.Protocols.init();
  if (G.M15 && G.M15.init) G.M15.init();
  if (G.JuiceVFX && G.JuiceVFX.initUI) G.JuiceVFX.initUI();
  if (G.RunMeta && G.RunMeta.initUI) G.RunMeta.initUI();
  if (G.PortfolioSuite && G.PortfolioSuite.initUI) G.PortfolioSuite.initUI();
  game.initLobbyBoot();
  requestAnimationFrame(loop);
})();
