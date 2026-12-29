/* js/run_meta.js — 底层成瘾与留存引擎：瞬杀连斩赏金 + 坍缩压哨倍率 + 每日同种子 + 幽灵残影 + 4套暗渊涂装 + 赛后撕裂画作回放
 * 严格红线：纯 ES5、零 shadowBlur、零 setTimeout/setInterval、零 performance.now、零 delete、ctx.save/restore 严格配对 */
(function () {
  'use strict';

  var G = (window.G = window.G || {});
  var U = G.Util;
  var STORE_KEY = 'relic_zero_meta_v1';

  var THEMES = [
    { id: 'cyber',   name: '黑曜霓虹', needTotal: 0,      needSingle: 0,      swatch: '#38bdf8', tint: null,                         grid: 'rgba(78, 242, 255, 0.24)', accent: 'rgba(255, 184, 77, 0.38)' },
    { id: 'crimson', name: '猩红墨渊', needTotal: 40000,  needSingle: 25000,  swatch: '#ff2a4b', tint: 'rgba(42, 6, 16, 0.42)',      grid: 'rgba(255, 42, 75, 0.28)',  accent: 'rgba(255, 118, 140, 0.44)' },
    { id: 'glacial', name: '极光冰晶', needTotal: 120000, needSingle: 60000,  swatch: '#7dd3fc', tint: 'rgba(8, 28, 52, 0.40)',      grid: 'rgba(125, 211, 252, 0.30)', accent: 'rgba(56, 189, 248, 0.48)' },
    { id: 'gilded',  name: '鎏金圣殿', needTotal: 260000, needSingle: 120000, swatch: '#fbbf24', tint: 'rgba(32, 24, 10, 0.42)',     grid: 'rgba(251, 191, 36, 0.28)', accent: 'rgba(253, 224, 71, 0.48)' }
  ];
  var THEME_MAP = {};
  for (var _ti = 0; _ti < THEMES.length; _ti++) THEME_MAP[THEMES[_ti].id] = THEMES[_ti];

  var FLOW_WINDOW = 2.9;
  var MAX_TRACE = 260;
  var MAX_REPLAY_KILLS = 140;

  // 搜打撤局外风险筹码协议（Risk-In Meta Loop：裸装破产保底 / 武装突袭 / 奇点豪赌）
  var STAKES = [
    {
      id: 'scav', name: '裸装侦察', cost: 0, starterCores: 0,
      lootMult: 1.0, mutSpeedMult: 1.0, clutchBoost: 1.0, forceBoss: false,
      tag: '¥0 · 保底零风险', desc: '零入场费 · 标准爆率 · 压哨上限 ×2.5'
    },
    {
      id: 'raid', name: '武装突袭', cost: 15000, starterCores: 1,
      lootMult: 1.25, mutSpeedMult: 1.25, clutchBoost: 1.2, forceBoss: false,
      tag: '押 ¥15k · 开局1核心', desc: '自带1法则核心 · 估值×1.25 · 压哨上限 ×3.0（阵亡没收押金）'
    },
    {
      id: 'singularity', name: '奇点豪赌', cost: 50000, starterCores: 2,
      lootMult: 1.60, mutSpeedMult: 1.80, clutchBoost: 1.6, forceBoss: true,
      tag: '押 ¥50k · 2核+全维Boss', desc: '自带2法则核心 · 黑区畸变×1.8 · 压哨上限 ×4.0（阵亡血本无归）'
    }
  ];
  var STAKE_MAP = {};
  for (var _ski = 0; _ski < STAKES.length; _ski++) STAKE_MAP[STAKES[_ski].id] = STAKES[_ski];

  var save = {
    totalExtracted: 0,
    bestSingle: 0,
    vaultCash: 20000, // 首登赠 ¥20,000 启动金，方便面试官第一把直接体验武装突袭风险博弈
    stakeId: 'scav',
    dailyDate: '',
    dailyBest: 0,
    dailyGhost: [],
    freeBestGhost: [],
    selectedTheme: 'cyber',
    mode: 'free', // 'free' | 'daily'
    telemetry: {
      runs: 0, extracts: 0, deaths: 0, crushes: 0,
      playSec: 0, blackSec: 0, dimSwitches: 0, bossKills: 0, maxFlow: 0
    }
  };

  var st = {
    rngState: 1337,
    useSeeded: false,
    activeStakeId: 'scav',
    activeStakeCost: 0,
    runBlackSec: 0,
    runDimSwitches: 0,
    flowCount: 0,
    flowTimer: 0,
    flowMax: 0,
    bountyCash: 0,
    traceTimer: 0,
    trace: [],         // [{ t, x, y }]
    killMarks: [],     // [{ t, x, y, r, black }]
    activeGhost: null,
    // 赛后 3.6s 撕裂画作回放状态
    replayActive: false,
    replayCanvasId: '',
    replayClock: 0,
    replayEndT: 10,
    replayOutcome: 'extract', // 'extract' | 'crush' | 'dead'
    replayAnchor: { x: 1080, y: 1080, theta: 0 },
    replayEndPos: { x: 1080, y: 1080 }
  };

  function getTodayKey() {
    var d = new Date();
    var y = d.getFullYear();
    var m = d.getMonth() + 1;
    var day = d.getDate();
    return y + '-' + (m < 10 ? '0' : '') + m + '-' + (day < 10 ? '0' : '') + day;
  }

  function hashString(str) {
    var h = 2166136261;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul ? Math.imul(h, 16777619) : ((h * 16777619) | 0);
    }
    return (h >>> 0) || 1337;
  }

  function loadSave() {
    try {
      var raw = window.localStorage ? window.localStorage.getItem(STORE_KEY) : null;
      if (!raw) return;
      var obj = JSON.parse(raw);
      if (!obj || typeof obj !== 'object') return;
      if (isFinite(obj.totalExtracted)) save.totalExtracted = Math.max(0, Math.round(obj.totalExtracted));
      if (isFinite(obj.bestSingle)) save.bestSingle = Math.max(0, Math.round(obj.bestSingle));
      if (isFinite(obj.vaultCash)) save.vaultCash = Math.max(0, Math.round(obj.vaultCash));
      if (STAKE_MAP[obj.stakeId]) save.stakeId = obj.stakeId;
      if (typeof obj.dailyDate === 'string') save.dailyDate = obj.dailyDate;
      if (isFinite(obj.dailyBest)) save.dailyBest = Math.max(0, Math.round(obj.dailyBest));
      if (Array.isArray(obj.dailyGhost)) save.dailyGhost = obj.dailyGhost.slice(0, MAX_TRACE);
      if (Array.isArray(obj.freeBestGhost)) save.freeBestGhost = obj.freeBestGhost.slice(0, MAX_TRACE);
      if (THEME_MAP[obj.selectedTheme]) save.selectedTheme = obj.selectedTheme;
      if (obj.mode === 'daily' || obj.mode === 'free') save.mode = obj.mode;
      if (obj.telemetry && typeof obj.telemetry === 'object') {
        var tm = obj.telemetry;
        var dst = save.telemetry;
        if (isFinite(tm.runs)) dst.runs = Math.max(0, Math.floor(tm.runs));
        if (isFinite(tm.extracts)) dst.extracts = Math.max(0, Math.floor(tm.extracts));
        if (isFinite(tm.deaths)) dst.deaths = Math.max(0, Math.floor(tm.deaths));
        if (isFinite(tm.crushes)) dst.crushes = Math.max(0, Math.floor(tm.crushes));
        if (isFinite(tm.playSec)) dst.playSec = Math.max(0, tm.playSec);
        if (isFinite(tm.blackSec)) dst.blackSec = Math.max(0, tm.blackSec);
        if (isFinite(tm.dimSwitches)) dst.dimSwitches = Math.max(0, Math.floor(tm.dimSwitches));
        if (isFinite(tm.bossKills)) dst.bossKills = Math.max(0, Math.floor(tm.bossKills));
        if (isFinite(tm.maxFlow)) dst.maxFlow = Math.max(0, Math.floor(tm.maxFlow));
      }
    } catch (e) {
      // 忽略受限存储异常
    }
    var today = getTodayKey();
    if (save.dailyDate !== today) {
      save.dailyDate = today;
      save.dailyBest = 0;
      save.dailyGhost = [];
    }
    if (!isThemeUnlocked(save.selectedTheme)) save.selectedTheme = 'cyber';
    var selStake = STAKE_MAP[save.stakeId] || STAKES[0];
    if (save.vaultCash < selStake.cost) save.stakeId = 'scav';
  }

  function persistSave() {
    try {
      if (!window.localStorage) return;
      window.localStorage.setItem(STORE_KEY, JSON.stringify(save));
    } catch (e) {
      // 忽略配额/隐私模式异常
    }
  }

  function isThemeUnlocked(id) {
    var t = THEME_MAP[id];
    if (!t) return false;
    return save.totalExtracted >= t.needTotal || save.bestSingle >= t.needSingle;
  }

  function getThemeDef(id) {
    return THEME_MAP[id || save.selectedTheme] || THEMES[0];
  }

  function selectTheme(id) {
    if (!THEME_MAP[id] || !isThemeUnlocked(id)) return false;
    save.selectedTheme = id;
    persistSave();
    if (G.Scene && G.Scene.setDarkTheme) G.Scene.setDarkTheme(id);
    if (G.SFX) G.SFX.play('uiEquip');
    syncLobbyUI();
    return true;
  }

  function setMode(mode) {
    save.mode = mode === 'daily' ? 'daily' : 'free';
    persistSave();
    if (G.SFX) G.SFX.play('uiClick');
    syncLobbyUI();
  }

  function getStakeDef(id) {
    return STAKE_MAP[id || st.activeStakeId || save.stakeId] || STAKES[0];
  }

  function selectStake(id) {
    var sk = STAKE_MAP[id];
    if (!sk) return false;
    if (save.vaultCash < sk.cost) {
      if (G.SFX) G.SFX.play('uiError');
      return false;
    }
    save.stakeId = sk.id;
    persistSave();
    if (G.SFX) G.SFX.play('uiEquip');
    syncLobbyUI();
    return true;
  }

  function grantTestVaultCash(amount) {
    var add = Math.max(0, Math.round(amount || 100000));
    save.vaultCash += add;
    save.totalExtracted = Math.max(save.totalExtracted, 260000);
    persistSave();
    syncLobbyUI();
    return save.vaultCash;
  }

  // Mulberry32 确定性 PRNG（每日同种子全局统一地图坍缩轴向、奇点坐标与宝箱排布）
  function seedLayoutForRun() {
    var today = getTodayKey();
    if (save.dailyDate !== today) {
      save.dailyDate = today;
      save.dailyBest = 0;
      save.dailyGhost = [];
    }
    st.useSeeded = (save.mode === 'daily');
    st.rngState = hashString('RELIC_ZERO_' + today);
  }

  function randLayout() {
    if (!st.useSeeded) return Math.random();
    st.rngState = (st.rngState + 0x6d2b79f5) | 0;
    var t = Math.imul ? Math.imul(st.rngState ^ (st.rngState >>> 15), 1 | st.rngState) : ((st.rngState ^ (st.rngState >>> 15)) * (1 | st.rngState));
    t = (t + (Math.imul ? Math.imul(t ^ (t >>> 7), 61 | t) : ((t ^ (t >>> 7)) * (61 | t)))) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  // ==================== 坍缩压哨倍率 & 瞬杀连斩赏金 ====================
  function getCollapseExtractMult() {
    var sk = getStakeDef(st.activeStakeId);
    var boost = sk ? (sk.clutchBoost || 1.0) : 1.0;
    if (!(G.DimCollapse && G.DimCollapse.isActive && G.DimCollapse.isActive())) return 1.0;
    var rem = G.DimCollapse.getRemaining();
    var ph = G.DimCollapse.getPhase();
    var baseM = 1.0;
    if (rem <= 15 || ph >= 4) baseM = 2.50 * boost;
    else if (ph === 3) baseM = 1.80 * Math.min(1.35, 1 + (boost - 1) * 0.6);
    else if (ph === 2) baseM = 1.35 * Math.min(1.2, 1 + (boost - 1) * 0.35);
    return Math.round(Math.min(4.0, baseM) * 100) / 100;
  }

  function getCollapseMultLabel() {
    var m = getCollapseExtractMult();
    var mStr = '×' + m.toFixed(m >= 2 ? 1 : 2).replace(/\.0$/, '');
    if (m >= 2.4) return '☠ 绝命压哨 ' + mStr;
    if (m >= 1.7) return '奇点豪赌 ' + mStr;
    if (m >= 1.3) return '走廊加倍 ' + mStr;
    return '安全撤离 ×1.0';
  }

  function getFlowMult() {
    var c = st.flowCount;
    if (c >= 16) return 3.0;
    if (c >= 11) return 2.5;
    if (c >= 7) return 2.0;
    if (c >= 4) return 1.5;
    if (c >= 2) return 1.2;
    return 1.0;
  }

  function getFlowFluidBonus() {
    var m = getFlowMult();
    return 1 + (m - 1) * 0.06; // 最高 +12% 移速/射速丝滑加成
  }

  function resetRun() {
    seedLayoutForRun();
    var chosen = STAKE_MAP[save.stakeId] || STAKES[0];
    if (save.vaultCash < chosen.cost) {
      chosen = STAKES[0];
      save.stakeId = 'scav';
    }
    st.activeStakeId = chosen.id;
    st.activeStakeCost = chosen.cost;
    if (chosen.cost > 0) {
      save.vaultCash = Math.max(0, save.vaultCash - chosen.cost);
    }
    save.telemetry.runs += 1;
    persistSave();

    st.runBlackSec = 0;
    st.runDimSwitches = 0;
    st.flowCount = 0;
    st.flowTimer = 0;
    st.flowMax = 0;
    st.bountyCash = 0;
    st.traceTimer = 0;
    st.trace.length = 0;
    st.killMarks.length = 0;
    st.replayActive = false;
    st.activeGhost = (save.mode === 'daily')
      ? (save.dailyGhost && save.dailyGhost.length >= 2 ? save.dailyGhost : null)
      : (save.freeBestGhost && save.freeBestGhost.length >= 2 ? save.freeBestGhost : null);
    if (G.Scene && G.Scene.setDarkTheme) G.Scene.setDarkTheme(save.selectedTheme);
  }

  // 在 LawCores.reset() 之后调用：按入场押注协议自动发放开局法则核心与风险播报
  function applyStakeStartBonuses() {
    var sk = getStakeDef(st.activeStakeId);
    if (!sk || sk.id === 'scav') return;
    if (G.LawCores && G.LawCores.grantRandomCore) {
      var p = G.game && G.game.player;
      for (var i = 0; i < (sk.starterCores || 0); i++) {
        G.LawCores.grantRandomCore(p ? p.x : 1080, p ? p.y : 1080);
      }
    }
    if (G.game && G.game.spawnPlayerText) {
      G.game.spawnPlayerText('⚡ ' + sk.name + '（已押注 ¥' + sk.cost.toLocaleString('en-US') + ' · 撤离暴赚 / 阵亡全损）', '#fbbf24', 16);
    }
  }

  function onKill(enemy, bullet) {
    if (!enemy || G.state !== 'PLAYING') return;
    st.flowCount += 1;
    st.flowTimer = FLOW_WINDOW;
    if (st.flowCount > st.flowMax) st.flowMax = st.flowCount;

    var base = enemy.isBoss ? 12000 : ((enemy.isElite || enemy.isRaider) ? 2600 : 380);
    var flowM = getFlowMult();
    var inBlack = !!(G.DimCollapse && G.DimCollapse.getDistOutside && G.DimCollapse.getDistOutside(enemy.x, enemy.y) > 0);
    var styleM = 1.0;
    var styleTag = '';
    if (inBlack) { styleM *= 1.5; styleTag = '黑区斩杀'; }
    if (bullet && bullet.isParried) { styleM *= 1.6; styleTag = '弹反斩杀'; }
    else if (bullet && bullet.isFocusShot) { styleM *= 1.35; styleTag = styleTag || '锁焦狙杀'; }
    var dblM = (G.TimeFlow && G.TimeFlow.isDoublePhase && G.TimeFlow.isDoublePhase()) ? 1.5 : 1.0;
    var gain = Math.round(base * flowM * styleM * dblM);
    st.bountyCash += gain;

    // 记录击杀坐标供赛后 4s 画作回放
    if (st.killMarks.length < MAX_REPLAY_KILLS) {
      var curT = (G.DimCollapse && G.DimCollapse.getElapsed) ? G.DimCollapse.getElapsed() : ((G.game && G.game.elapsed) || 0);
      st.killMarks.push({ t: Math.round(curT * 10) / 10, x: Math.round(enemy.x), y: Math.round(enemy.y), r: enemy.isBoss ? 58 : (enemy.isElite ? 34 : 22), black: inBlack });
    }

    if (G.Items && G.Items.syncHUD) G.Items.syncHUD();
    if (G.game && G.game.spawnText && (styleTag || enemy.isElite || enemy.isBoss || st.flowCount >= 4)) {
      var col = inBlack ? '#ff4d67' : (flowM >= 2.0 ? '#fbbf24' : '#38bdf8');
      var txt = '+¥' + gain.toLocaleString('en-US') + (styleTag ? (' ' + styleTag) : (flowM >= 1.5 ? (' ×' + flowM.toFixed(1)) : ''));
      G.game.spawnText(enemy.x, enemy.y - (enemy.radius || 16) - 24, txt, col, enemy.isElite || enemy.isBoss ? 15 : 12);
    }
  }

  function update(worldDt, rawDt) {
    if (G.state !== 'PLAYING' || !G.game || !G.game.player) return;
    if (st.flowTimer > 0) {
      st.flowTimer = Math.max(0, st.flowTimer - worldDt);
      if (st.flowTimer <= 0) st.flowCount = 0;
    }

    // 采样行动轨迹与局内设计遥测（黑区停留时长 / 有效时长）
    var curT = (G.DimCollapse && G.DimCollapse.getElapsed) ? G.DimCollapse.getElapsed() : (G.game.elapsed || 0);
    var dtUse = rawDt || worldDt || 0;
    save.telemetry.playSec += dtUse;
    if (G.DimCollapse && G.DimCollapse.isPlayerOutside && G.DimCollapse.isPlayerOutside()) {
      st.runBlackSec += dtUse;
      save.telemetry.blackSec += dtUse;
    }
    st.traceTimer -= dtUse;
    if (st.traceTimer <= 0 && st.trace.length < MAX_TRACE) {
      st.traceTimer = 0.65;
      var p = G.game.player;
      st.trace.push([Math.round(curT * 10) / 10, Math.round(p.x), Math.round(p.y)]);
    }
  }

  function recordDimSwitch() {
    st.runDimSwitches += 1;
    save.telemetry.dimSwitches += 1;
  }

  function recordBossKill() {
    save.telemetry.bossKills += 1;
    persistSave();
  }

  // ==================== 个人最佳幽灵路线世界渲染 ====================
  function drawGhostOnWorld(ctx) {
    if (G.state !== 'PLAYING' || !st.activeGhost || st.activeGhost.length < 2) return;
    if (G.DimCinema && G.DimCinema.isIn2DMode && G.DimCinema.isIn2DMode()) return;
    var g = st.activeGhost;
    var curT = (G.DimCollapse && G.DimCollapse.getElapsed) ? G.DimCollapse.getElapsed() : 0;

    ctx.save();
    // 淡淡的个人最佳虚线轨迹
    ctx.strokeStyle = 'rgba(14, 165, 233, 0.24)';
    ctx.lineWidth = 2.0;
    ctx.setLineDash([7, 7]);
    ctx.beginPath();
    for (var i = 0; i < g.length; i++) {
      if (i === 0) ctx.moveTo(g[i][1], g[i][2]);
      else ctx.lineTo(g[i][1], g[i][2]);
    }
    ctx.stroke();
    ctx.setLineDash([]);

    // 随时间同步奔跑的 PB 幽灵光点
    var gx = g[0][1], gy = g[0][2];
    for (var j = 0; j < g.length - 1; j++) {
      var a = g[j], b = g[j + 1];
      if (curT >= a[0] && curT <= b[0]) {
        var span = Math.max(0.01, b[0] - a[0]);
        var f = U.clamp((curT - a[0]) / span, 0, 1);
        gx = a[1] + (b[1] - a[1]) * f;
        gy = a[2] + (b[2] - a[2]) * f;
        break;
      } else if (curT > b[0]) {
        gx = b[1]; gy = b[2];
      }
    }
    ctx.fillStyle = 'rgba(14, 165, 233, 0.24)';
    ctx.beginPath();
    ctx.arc(gx, gy, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(2, 132, 199, 0.72)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(gx, gy, 8, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(2, 132, 199, 0.80)';
    ctx.font = '800 10px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(save.mode === 'daily' ? '今日最佳幽灵' : 'PB幽灵', gx, gy - 16);
    ctx.restore();
  }

  // ==================== 结算记录 & 赛后 3.6s 纯白撕黑画作回放 ====================
  function recordRunEnd(outcome, finalValuation) {
    var p = G.game && G.game.player;
    var curT = (G.DimCollapse && G.DimCollapse.getElapsed) ? G.DimCollapse.getElapsed() : ((G.game && G.game.elapsed) || 1);
    if (p && st.trace.length < MAX_TRACE) {
      st.trace.push([Math.round(curT * 10) / 10, Math.round(p.x), Math.round(p.y)]);
    }
    var anc = (G.DimCollapse && G.DimCollapse.getAnchor) ? G.DimCollapse.getAnchor() : { x: 1080, y: 1080 };
    st.replayAnchor.x = anc.x;
    st.replayAnchor.y = anc.y;
    st.replayAnchor.theta = (G.DimCollapse && G.DimCollapse.getTheta) ? G.DimCollapse.getTheta() : 0;
    st.replayEndPos.x = p ? p.x : anc.x;
    st.replayEndPos.y = p ? p.y : anc.y;
    st.replayEndT = Math.max(2, curT);
    st.replayOutcome = outcome || 'dead';
    st.replayClock = 0;
    st.replayCanvasId = outcome === 'extract' ? 'extract-painting-canvas' : 'go-painting-canvas';
    st.replayActive = true;

    if (st.flowMax > save.telemetry.maxFlow) save.telemetry.maxFlow = st.flowMax;
    if (outcome === 'extract' && finalValuation > 0) {
      var val = Math.round(finalValuation);
      var prevUnlocked = countUnlockedThemes();
      save.telemetry.extracts += 1;
      save.totalExtracted += val;
      save.vaultCash += val;
      if (val > save.bestSingle) {
        save.bestSingle = val;
        if (save.mode === 'free') save.freeBestGhost = st.trace.slice();
      }
      if (save.mode === 'daily' && val > save.dailyBest) {
        save.dailyBest = val;
        save.dailyGhost = st.trace.slice();
      }
      persistSave();
      var nowUnlocked = countUnlockedThemes();
      if (nowUnlocked > prevUnlocked && G.game && G.game.spawnPlayerText) {
        G.game.spawnPlayerText('★ 解锁新暗渊撕裂涂装！请在大厅切换', '#fbbf24', 17);
      }
    } else {
      save.telemetry.deaths += 1;
      if (outcome === 'crush') save.telemetry.crushes += 1;
      var selSk = STAKE_MAP[save.stakeId] || STAKES[0];
      if (save.vaultCash < selSk.cost) save.stakeId = 'scav';
      persistSave();
    }
    renderP5ReportCard(outcome, finalValuation || 0);
    syncLobbyUI();
  }

  function renderP5ReportCard(outcome, finalVal) {
    var kills = (G.game && G.game.kills) || 0;
    var val = Math.round(finalVal || 0);
    var score = (outcome === 'extract' ? 45 : 10)
      + Math.min(35, Math.floor(val / 900))
      + Math.min(18, kills * 1.4)
      + Math.min(12, st.runBlackSec * 0.9)
      + Math.min(10, st.runDimSwitches * 2);
    var grade = score >= 100 ? 'S+' : (score >= 82 ? 'S' : (score >= 62 ? 'A' : (score >= 42 ? 'B' : 'C')));
    var prefix = outcome === 'extract' ? 'extract' : 'go';
    var gEl = document.getElementById(prefix + '-p5-grade');
    var mEl = document.getElementById(prefix + '-p5-metrics');
    var btnEl = document.getElementById(prefix + '-copy-report-btn');
    if (gEl) {
      gEl.textContent = grade;
      gEl.className = 'grade-' + grade.replace('+', 'plus').toLowerCase();
    }
    var cores = (G.LawCores && G.LawCores.getOwned) ? G.LawCores.getOwned().length : 0;
    var heroId = (G.game && G.game.player && G.game.player.heroId) || 'rifleman';
    var heroName = heroId === 'archer' ? '弓箭手' : (heroId === 'commando' ? '敢死队' : (heroId === 'sentry' ? '哨兵·虚无' : '枪兵'));
    if (mEl) {
      mEl.textContent = '';
      var rows = [
        ['估值', '¥' + val.toLocaleString('en-US')],
        ['黑区胆量', st.runBlackSec.toFixed(1) + 's'],
        ['切维频次', st.runDimSwitches + '次'],
        ['最高连斩', st.flowMax + '连']
      ];
      for (var i = 0; i < rows.length; i++) {
        var chip = document.createElement('div');
        chip.className = 'p5-metric-chip';
        var lb = document.createElement('span');
        lb.textContent = rows[i][0];
        var vl = document.createElement('b');
        vl.textContent = rows[i][1];
        chip.appendChild(lb);
        chip.appendChild(vl);
        mEl.appendChild(chip);
      }
    }
    if (btnEl) {
      var summary = '【遗迹撤离 ZERO TIME】干员:' + heroName
        + ' | 评级:' + grade
        + ' | ' + (outcome === 'extract' ? ('成功撤离 ¥' + val.toLocaleString('en-US')) : '行动失利')
        + ' | 击杀:' + kills
        + ' | 黑区:' + st.runBlackSec.toFixed(1) + 's'
        + ' | 切维:' + st.runDimSwitches + '次'
        + ' | 法则核心:' + cores + '/3'
        + ' | 在线试玩: https://lotussgod.github.io/zero-time-extraction/';
      btnEl.textContent = '📋 复制战报';
      btnEl.onclick = function () {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(summary).then(function () {
            btnEl.textContent = '✓ 已复制战报!';
          }, function () {
            btnEl.textContent = '✓ 战报已就绪';
          });
        } else {
          btnEl.textContent = '✓ 已生成战报';
        }
      };
    }
  }

  function countUnlockedThemes() {
    var c = 0;
    for (var i = 0; i < THEMES.length; i++) if (isThemeUnlocked(THEMES[i].id)) c++;
    return c;
  }

  function tickUI(rawDt) {
    if (!st.replayActive) return;
    if (G.state !== 'EXTRACTED' && G.state !== 'DEAD') {
      st.replayActive = false;
      return;
    }
    var cvs = document.getElementById(st.replayCanvasId);
    if (!cvs) return;
    st.replayClock += rawDt;
    var playDur = 3.4;
    var holdDur = 2.2;
    var cycle = playDur + holdDur;
    var local = st.replayClock % cycle;
    var prog = U.clamp(local / playDur, 0, 1);
    renderPaintingFrame(cvs, prog);
  }

  function renderPaintingFrame(cvs, prog) {
    var ctx = cvs.getContext('2d');
    if (!ctx) return;
    var cw = cvs.width, ch = cvs.height;
    var w = G.CFG && G.CFG.world ? G.CFG.world : { width: 2160, height: 2160 };
    var sx = cw / w.width;
    var sy = ch / w.height;
    var curT = st.replayEndT * prog;
    var theme = getThemeDef();

    ctx.save();
    // 纯白画布底
    ctx.fillStyle = '#edf2f8';
    ctx.fillRect(0, 0, cw, ch);

    // 淡灰建筑格线
    ctx.strokeStyle = 'rgba(24, 34, 52, 0.08)';
    ctx.lineWidth = 1;
    for (var gi = 1; gi < 6; gi++) {
      var gx = Math.round((cw * gi) / 6) + 0.5;
      var gy = Math.round((ch * gi) / 6) + 0.5;
      ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, ch); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(cw, gy); ctx.stroke();
    }

    // 击杀血渊黑坑按时间依次撕开画布
    for (var ki = 0; ki < st.killMarks.length; ki++) {
      var km = st.killMarks[ki];
      if (km.t > curT) break;
      var kx = km.x * sx, ky = km.y * sy;
      var kr = Math.max(2.6, km.r * sx * 1.45);
      ctx.fillStyle = '#e11d48';
      ctx.beginPath(); ctx.arc(kx, ky, kr + 1.1, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#0f172a';
      ctx.beginPath(); ctx.arc(kx, ky, kr, 0, Math.PI * 2); ctx.fill();
    }

    // 干员移动轨迹（使用当前选中的暗渊涂装主题色）
    if (st.trace.length >= 2) {
      ctx.strokeStyle = theme.swatch || '#0ea5e9';
      ctx.lineWidth = 2.0;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      var started = false;
      for (var ti = 0; ti < st.trace.length; ti++) {
        var pt = st.trace[ti];
        if (pt[0] > curT && ti > 0) break;
        if (!started) { ctx.moveTo(pt[1] * sx, pt[2] * sy); started = true; }
        else ctx.lineTo(pt[1] * sx, pt[2] * sy);
      }
      ctx.stroke();
    }

    // 奇点撤离锚标
    var ax = st.replayAnchor.x * sx, ay = st.replayAnchor.y * sy;
    ctx.strokeStyle = '#10b981';
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(ax, ay, 5.5, 0, Math.PI * 2); ctx.stroke();

    // 终点标记（成功撤离绿环 / 被压碎猩红十字）
    if (prog >= 0.96) {
      var ex = st.replayEndPos.x * sx, ey = st.replayEndPos.y * sy;
      if (st.replayOutcome === 'extract') {
        ctx.fillStyle = '#10b981';
        ctx.beginPath(); ctx.arc(ex, ey, 4.5, 0, Math.PI * 2); ctx.fill();
      } else {
        ctx.strokeStyle = '#ff1e3c';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(ex - 5, ey - 5); ctx.lineTo(ex + 5, ey + 5);
        ctx.moveTo(ex + 5, ey - 5); ctx.lineTo(ex - 5, ey + 5);
        ctx.stroke();
      }
    }

    // 左下角实时时间角标
    var mm = Math.floor(curT / 60);
    var ss = Math.floor(curT % 60);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
    ctx.fillRect(6, ch - 20, 74, 15);
    ctx.fillStyle = '#f8fafc';
    ctx.font = '800 9.5px "Segoe UI", monospace';
    ctx.textAlign = 'left';
    ctx.fillText('REC ' + (mm < 10 ? '0' : '') + mm + ':' + (ss < 10 ? '0' : '') + ss, 11, ch - 9);
    ctx.restore();
  }

  // ==================== 大厅模式切换（自由/每日种子）& 4 套暗渊涂装 UI ====================
  function syncLobbyUI() {
    var modeWrap = document.getElementById('lobby-seed-bar');
    if (modeWrap) {
      var btns = modeWrap.querySelectorAll('.seed-mode-btn');
      for (var i = 0; i < btns.length; i++) {
        btns[i].classList.toggle('is-active', btns[i].getAttribute('data-seed-mode') === save.mode);
      }
      var metaEl = document.getElementById('lobby-daily-meta');
      if (metaEl) {
        metaEl.textContent = save.mode === 'daily'
          ? ('今日种子 ' + getTodayKey() + ' · 最高带出 ¥' + save.dailyBest.toLocaleString('en-US'))
          : ('生涯最高单局 ¥' + save.bestSingle.toLocaleString('en-US') + ' · 累计 ¥' + save.totalExtracted.toLocaleString('en-US'));
      }
    }
    var stakeWrap = document.getElementById('lobby-stake-pills');
    var vaultEl = document.getElementById('lobby-vault-cash');
    if (vaultEl) vaultEl.textContent = '金库 ¥' + save.vaultCash.toLocaleString('en-US');
    var curStake = STAKE_MAP[save.stakeId] || STAKES[0];
    var startBtn = document.getElementById('lobby-start-btn');
    if (startBtn && G.CFG && G.CFG.superhot && G.CFG.superhot.pureMode) {
      startBtn.textContent = curStake.cost > 0
        ? ('开始突袭 · ' + curStake.name + '（押注 ¥' + curStake.cost.toLocaleString('en-US') + '）')
        : '开始突袭 · 裸装侦察（¥0 零风险）';
    }
    if (stakeWrap) {
      stakeWrap.textContent = '';
      for (var ski = 0; ski < STAKES.length; ski++) {
        (function (sk) {
          var canAfford = save.vaultCash >= sk.cost;
          var btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'stake-pill-btn' + (save.stakeId === sk.id ? ' is-active' : '') + (canAfford ? '' : ' is-locked');
          btn.title = sk.desc;
          btn.disabled = !canAfford;
          var t1 = document.createElement('strong');
          t1.textContent = sk.name;
          var t2 = document.createElement('span');
          t2.textContent = sk.tag;
          btn.appendChild(t1);
          btn.appendChild(t2);
          btn.addEventListener('click', function () {
            btn.blur();
            selectStake(sk.id);
          });
          stakeWrap.appendChild(btn);
        })(STAKES[ski]);
      }
    }
    var swatchWrap = document.getElementById('lobby-theme-swatches');
    if (swatchWrap) {
      swatchWrap.textContent = '';
      for (var ti = 0; ti < THEMES.length; ti++) {
        (function (th) {
          var unlocked = isThemeUnlocked(th.id);
          var btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'theme-swatch-btn' + (save.selectedTheme === th.id ? ' is-active' : '') + (unlocked ? '' : ' is-locked');
          btn.title = unlocked
            ? ('暗渊撕裂涂装：' + th.name)
            : (th.name + '（累计带出 ¥' + th.needTotal.toLocaleString('en-US') + ' 或单局 ¥' + th.needSingle.toLocaleString('en-US') + ' 解锁）');
          var dot = document.createElement('span');
          dot.className = 'theme-swatch-dot';
          dot.style.background = th.swatch;
          var lbl = document.createElement('span');
          lbl.textContent = unlocked ? th.name : ('🔒 ' + th.name);
          btn.appendChild(dot);
          btn.appendChild(lbl);
          btn.disabled = !unlocked;
          btn.addEventListener('click', function () {
            btn.blur();
            selectTheme(th.id);
          });
          swatchWrap.appendChild(btn);
        })(THEMES[ti]);
      }
    }
  }

  function initUI() {
    loadSave();
    if (G.Scene && G.Scene.setDarkTheme) G.Scene.setDarkTheme(save.selectedTheme);
    var modeWrap = document.getElementById('lobby-seed-bar');
    if (modeWrap) {
      var btns = modeWrap.querySelectorAll('.seed-mode-btn');
      for (var i = 0; i < btns.length; i++) {
        (function (b) {
          b.addEventListener('click', function () {
            b.blur();
            setMode(b.getAttribute('data-seed-mode'));
          });
        })(btns[i]);
      }
    }
    syncLobbyUI();
  }

  G.RunMeta = {
    THEMES: THEMES,
    STAKES: STAKES,
    initUI: initUI,
    syncLobbyUI: syncLobbyUI,
    resetRun: resetRun,
    applyStakeStartBonuses: applyStakeStartBonuses,
    update: update,
    tickUI: tickUI,
    onKill: onKill,
    recordRunEnd: recordRunEnd,
    recordDimSwitch: recordDimSwitch,
    recordBossKill: recordBossKill,
    drawGhostOnWorld: drawGhostOnWorld,
    randLayout: randLayout,
    getThemeDef: getThemeDef,
    selectTheme: selectTheme,
    setMode: setMode,
    selectStake: selectStake,
    grantTestVaultCash: grantTestVaultCash,
    getStakeDef: getStakeDef,
    getActiveStake: function () { return getStakeDef(st.activeStakeId); },
    getStakeLootMult: function () { return getStakeDef(st.activeStakeId).lootMult || 1.0; },
    getStakeMutMult: function () { return getStakeDef(st.activeStakeId).mutSpeedMult || 1.0; },
    getVaultCash: function () { return save.vaultCash; },
    getActiveStakeCost: function () { return st.activeStakeCost; },
    getTelemetry: function () { return save.telemetry; },
    getRunMetrics: function () {
      var elapsed = (G.DimCollapse && G.DimCollapse.getElapsed) ? G.DimCollapse.getElapsed() : ((G.game && G.game.elapsed) || 0);
      return {
        blackPct: elapsed > 1 ? Math.min(100, Math.round((st.runBlackSec / elapsed) * 100)) : 0,
        dimSwitches: st.runDimSwitches,
        flowMax: st.flowMax,
        stakeId: st.activeStakeId
      };
    },
    getMode: function () { return save.mode; },
    getTodayKey: getTodayKey,
    getBountyCash: function () { return st.bountyCash; },
    getFlowCount: function () { return st.flowCount; },
    getFlowMult: getFlowMult,
    getFlowFluidBonus: getFlowFluidBonus,
    getCollapseExtractMult: getCollapseExtractMult,
    getCollapseMultLabel: getCollapseMultLabel
  };
})();
