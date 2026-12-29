/* js/dim_collapse.js — 三分钟维度坍缩机制（面 → 折 → 线 → 点 → 0D压碎，随机坍缩方向）
 * 严格红线：纯 ES5、零 shadowBlur、零 setTimeout/setInterval、零 performance.now、零 delete、ctx.save/restore 严格配对、热路径零 GC */
(function () {
  'use strict';

  var G = (window.G = window.G || {});
  var U = G.Util;

  var TOTAL_SEC = 180;
  var WARN_LEAD = 10;
  var OPEN_HALF = 1750;
  var CRUSH_ANIM_DUR = 0.96;
  var MUT_MULTS = [1.0, 1.6, 2.6, 4.0];

  // 8 方向罗盘名（按墙体向内推进方向命名）
  var DIR_LABELS = [
    { name: '正西 →', arrow: '→' },
    { name: '西北 ↘', arrow: '↘' },
    { name: '正北 ↓', arrow: '↓' },
    { name: '东北 ↙', arrow: '↙' },
    { name: '正东 ←', arrow: '←' },
    { name: '东南 ↖', arrow: '↖' },
    { name: '正南 ↑', arrow: '↑' },
    { name: '西南 ↗', arrow: '↗' }
  ];

  // 预分配角点与几何缓冲（热路径零 GC）
  var _curCorners = [{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }];
  var _nxtCorners = [{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }];
  var _dfCorners  = [{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }];
  var _tmpPt = { x: 0, y: 0 };
  var _tmp2D = { valid: true, minX: 0, maxX: 2160 };
  var _crushShards = [];
  var MAX_CRUSH_SHARDS = 36;
  for (var _si = 0; _si < MAX_CRUSH_SHARDS; _si++) {
    _crushShards.push({ active: false, x: 0, y: 0, vx: 0, vy: 0, rot: 0, vrot: 0, size: 10, col: '#e11d48', life: 0, maxLife: 0.7 });
  }

  var st = {
    active: false,
    elapsed: 0,
    duration: TOTAL_SEC,
    phase: 0,          // 0=面(PLANE), 1=斩面(HALF), 2=线(LINE), 3=点(POINT), 4=归零压碎(FINAL)
    warnNode: -1,      // 即将触发的节点索引 (1..4)，-1 表示无预警
    warnRemain: 0,
    warnSfxFired: -1,
    cx: 1080,
    cy: 1080,
    theta: 0,
    ux: 1, uy: 0,      // 沿「线」走廊方向单位向量
    vx: 0, vy: 1,      // 垂直于「线」走廊方向单位向量（面→线坍缩法向）
    dir1: 1,           // 节点 1 率先推进侧 (+1 或 -1)
    dir2: 1,           // 节点 3 率先推进侧 (+1 或 -1)
    // 当前活区四道维度墙（在以 (cx,cy) 为原点的 (u,v) 局部坐标系内）
    uNeg: -OPEN_HALF, uPos: OPEN_HALF,
    vNeg: -OPEN_HALF, vPos: OPEN_HALF,
    // 当前阶段插值起止点
    fromUNeg: -OPEN_HALF, fromUPos: OPEN_HALF, fromVNeg: -OPEN_HALF, fromVPos: OPEN_HALF,
    tgtUNeg: -OPEN_HALF, tgtUPos: OPEN_HALF, tgtVNeg: -OPEN_HALF, tgtVPos: OPEN_HALF,
    moveStart: 0,
    moveDur: 1,
    // 各节点方向标签缓存
    dirLabel1: '',
    dirLabel2: '',
    dirLabel3: '',
    // 演出与伤害状态
    clock: 0,
    flashTimer: 0,
    flashMax: 0.55,
    flashColor: '#e11d48',
    bannerTimer: 0,
    bannerMax: 3.2,
    bannerTitle: '',
    bannerSub: '',
    bannerUrgent: false,
    playerOutside: false,
    playerDrainPopup: 0,
    playerTickTimer: 0,
    hostileTickTimer: 0,
    finalBeepSec: 16,
    beaconAnchored: false,
    doubleTriggered: false,
    // 00:00 压碎处决序列
    crushing: false,
    crushTimer: 0,
    crushDone: false,
    crushX: 1080,
    crushY: 1080,
    // 主动降维（2D横版 / 1D斗牛）触发的全图维度坍缩状态（回归 3D 立即停止并回弹）
    dimFold: {
      mode: '3D',
      lastMode: '3D',
      active: false,
      blend: 0,
      cx: 1080, cy: 1080,
      ux: 1, uy: 0,
      vx: 0, vy: 1,
      uNeg: -OPEN_HALF, uPos: OPEN_HALF,
      vNeg: -OPEN_HALF, vPos: OPEN_HALF,
      tgtUNeg: -OPEN_HALF, tgtUPos: OPEN_HALF,
      tgtVNeg: -OPEN_HALF, tgtVPos: OPEN_HALF
    }
  };

  // 4 个坍缩时间节点（基于 180s 三分钟倒计时）
  // 45s (2:15): 一阶斩面（随机方向单侧大压缩）
  // 90s (1:30): 二阶面→线（法向对侧合拢，全图压缩为细长倾斜走廊）
  // 135s (0:45): 三阶线→点（走廊两端沿随机先后合拢，压缩为信标奇点方舟）
  // 165s (0:15): 终焉归零（四壁向 0D 中心加速挤压，180s 归零压碎）
  var NODE_TIMES = [0, 45, 90, 135, 165];
  var NODE_DURS  = [1, 20, 20, 22, 15];

  function vecToCompass(dx, dy) {
    // 墙体推进方向向量 (dx, dy) → 罗盘索引（0=向东推即来自正西）
    var ang = Math.atan2(dy, dx);
    if (ang < 0) ang += Math.PI * 2;
    var idx = Math.round(ang / (Math.PI * 0.25)) % 8;
    return DIR_LABELS[idx];
  }

  function smoothstep(t) {
    var c = t < 0 ? 0 : (t > 1 ? 1 : t);
    return c * c * (3 - 2 * c);
  }

  function getNodeTargets(nodeIdx, out) {
    if (nodeIdx <= 0) {
      out.uNeg = -OPEN_HALF; out.uPos = OPEN_HALF;
      out.vNeg = -OPEN_HALF; out.vPos = OPEN_HALF;
    } else if (nodeIdx === 1) {
      // 随机一侧率先劈开半张地图，另一侧轻微收紧
      out.uNeg = -OPEN_HALF; out.uPos = OPEN_HALF;
      if (st.dir1 > 0) {
        out.vPos = 165;
        out.vNeg = -760;
      } else {
        out.vNeg = -165;
        out.vPos = 760;
      }
    } else if (nodeIdx === 2) {
      // 面 → 线：法向双壁收紧为 290px 宽的倾斜光带走廊
      out.uNeg = -920;
      out.uPos = 920;
      out.vNeg = -145;
      out.vPos = 145;
    } else if (nodeIdx === 3) {
      // 线 → 点：走廊两端合拢至信标周围的 300×280 奇点方舟
      out.uNeg = -150;
      out.uPos = 150;
      out.vNeg = -140;
      out.vPos = 140;
    } else {
      // 终焉归零：最终 15s 压至 22px，00:00 瞬间归零压碎
      out.uNeg = -22;
      out.uPos = 22;
      out.vNeg = -22;
      out.vPos = 22;
    }
    return out;
  }

  var _tmpTgt = { uNeg: 0, uPos: 0, vNeg: 0, vPos: 0 };

  function computeBoxCorners(cx, cy, ux, uy, vx, vy, uNeg, uPos, vNeg, vPos, outArr) {
    outArr[0].x = cx + uNeg * ux + vNeg * vx; outArr[0].y = cy + uNeg * uy + vNeg * vy;
    outArr[1].x = cx + uPos * ux + vNeg * vx; outArr[1].y = cy + uPos * uy + vNeg * vy;
    outArr[2].x = cx + uPos * ux + vPos * vx; outArr[2].y = cy + uPos * uy + vPos * vy;
    outArr[3].x = cx + uNeg * ux + vPos * vx; outArr[3].y = cy + uNeg * uy + vPos * vy;
  }

  function computeQuadCorners(uNeg, uPos, vNeg, vPos, outArr) {
    computeBoxCorners(st.cx, st.cy, st.ux, st.uy, st.vx, st.vy, uNeg, uPos, vNeg, vPos, outArr);
  }

  function showBanner(title, sub, urgent, dur) {
    st.bannerTitle = title || '';
    st.bannerSub = sub || '';
    st.bannerUrgent = !!urgent;
    st.bannerMax = dur || 3.2;
    st.bannerTimer = st.bannerMax;
  }

  function reset() {
    var w = G.CFG && G.CFG.world ? G.CFG.world : { width: 2160, height: 2160 };
    var cfg = (G.CFG && G.CFG.collapse) || {};
    st.duration = cfg.duration || TOTAL_SEC;
    st.active = cfg.enabled !== false;
    st.elapsed = 0;
    st.phase = 0;
    st.warnNode = -1;
    st.warnRemain = 0;
    st.warnSfxFired = -1;
    st.clock = 0;
    st.flashTimer = 0;
    st.bannerTimer = 0;
    st.playerOutside = false;
    st.playerDrainPopup = 0;
    st.playerTickTimer = 0;
    st.hostileTickTimer = 0;
    st.finalBeepSec = 16;
    st.beaconAnchored = false;
    st.doubleTriggered = false;
    st.crushing = false;
    st.crushTimer = 0;
    st.crushDone = false;

    // 每次开局随机抽取「终焉奇点」坐标（每日同种子模式走确定性 PRNG，全球同图同坍缩角！）
    var rfn = (G.RunMeta && G.RunMeta.randLayout) ? G.RunMeta.randLayout : Math.random;
    var midX = w.width * 0.5;
    var midY = w.height * 0.5;
    var anchorAng = rfn() * Math.PI * 2;
    var anchorDist = 340 + rfn() * 180;
    var edgePad = Math.min(480, w.width * 0.24);
    st.cx = U.clamp(midX + Math.cos(anchorAng) * anchorDist, edgePad, w.width - edgePad);
    st.cy = U.clamp(midY + Math.sin(anchorAng) * anchorDist, edgePad, w.height - edgePad);

    // 每次开局随机抽取坍缩主轴角 θ ∈ [0, π) 与两侧先后顺序
    st.theta = rfn() * Math.PI;
    st.ux = Math.cos(st.theta);
    st.uy = Math.sin(st.theta);
    st.vx = -st.uy;
    st.vy = st.ux;
    st.dir1 = rfn() < 0.5 ? 1 : -1;
    st.dir2 = rfn() < 0.5 ? 1 : -1;

    // 计算各节点实际推进方向罗盘（墙从 +v 侧向内推即方向为 -v）
    var d1 = vecToCompass(-st.dir1 * st.vx, -st.dir1 * st.vy);
    var d2 = vecToCompass(st.dir1 * st.vx, st.dir1 * st.vy);
    var d3 = vecToCompass(-st.dir2 * st.ux, -st.dir2 * st.uy);
    st.dirLabel1 = d1.name;
    st.dirLabel2 = d2.name;
    st.dirLabel3 = d3.name;

    st.uNeg = -OPEN_HALF; st.uPos = OPEN_HALF;
    st.vNeg = -OPEN_HALF; st.vPos = OPEN_HALF;
    st.fromUNeg = -OPEN_HALF; st.fromUPos = OPEN_HALF;
    st.fromVNeg = -OPEN_HALF; st.fromVPos = OPEN_HALF;
    st.tgtUNeg = -OPEN_HALF; st.tgtUPos = OPEN_HALF;
    st.tgtVNeg = -OPEN_HALF; st.tgtVPos = OPEN_HALF;
    st.moveStart = 0;
    st.moveDur = 1;

    for (var i = 0; i < MAX_CRUSH_SHARDS; i++) _crushShards[i].active = false;
    var df = st.dimFold;
    df.mode = '3D';
    df.lastMode = '3D';
    df.active = false;
    df.blend = 0;
    df.cx = midX; df.cy = midY;
    df.ux = 1; df.uy = 0; df.vx = 0; df.vy = 1;
    df.uNeg = -OPEN_HALF; df.uPos = OPEN_HALF;
    df.vNeg = -OPEN_HALF; df.vPos = OPEN_HALF;
    df.tgtUNeg = -OPEN_HALF; df.tgtUPos = OPEN_HALF;
    df.tgtVNeg = -OPEN_HALF; df.tgtVPos = OPEN_HALF;
  }

  // 主动切维联动全图维度坍缩：进 2D 横版立即全图折叠为横向截面，进 1D 斗牛立即全图压扁至一维决斗线，回 3D 瞬间停止并展开！
  function syncDimFold(rawDt) {
    var df = st.dimFold;
    if (!st.active || G.state !== 'PLAYING' || st.crushing) {
      df.active = false;
      df.mode = '3D';
      df.blend = 0;
      return;
    }
    var rawDim = (G.DimWar && G.DimWar.getDim) ? G.DimWar.getDim() : '3D';
    var desired = rawDim === '1D' ? '1D' : ((rawDim === '2.5D' || rawDim === '2D') ? '2D' : '3D');
    var w = G.CFG && G.CFG.world ? G.CFG.world : { width: 2160, height: 2160 };
    var p = G.game && G.game.player;

    if (desired !== df.mode) {
      var prev = df.mode;
      df.mode = desired;
      if (desired === '2D') {
        var ay = (G.DimCinema && G.DimCinema.st && isFinite(G.DimCinema.st.anchorY)) ? G.DimCinema.st.anchorY : (p ? p.y : w.height * 0.5);
        df.active = true;
        df.lastMode = '2D';
        df.cx = w.width * 0.5;
        df.cy = ay;
        df.ux = 1; df.uy = 0;
        df.vx = 0; df.vy = 1;
        df.tgtUNeg = -OPEN_HALF; df.tgtUPos = OPEN_HALF;
        df.tgtVNeg = -138; df.tgtVPos = 138;
        if (prev === '3D') df.blend = Math.max(df.blend, 0.14);
        st.flashMax = 0.42; st.flashTimer = 0.42; st.flashColor = '#0ea5e9';
        if (G.game && G.game.addShake) G.game.addShake(7.5);
        if (G.SFX) G.SFX.play('collapseShift');
        showBanner('主动降维 · 全图 2D 折叠坍缩', '全图压入 2D 横版截面 · 外域 -5%/s 侵蚀 · 回 3D 停止', false, 2.7);
      } else if (desired === '1D') {
        var duel = (G.DimWar && G.DimWar.getDuel) ? G.DimWar.getDuel() : null;
        df.active = true;
        df.lastMode = '1D';
        if (duel) {
          df.cx = duel.ox; df.cy = duel.oy;
          df.ux = duel.ux; df.uy = duel.uy;
          df.vx = -duel.uy; df.vy = duel.ux;
          df.tgtUNeg = (duel.minS || -320) - 34;
          df.tgtUPos = (duel.maxS || 320) + 34;
        } else {
          var ang = p ? (p.aimAngle || 0) : 0;
          df.cx = p ? p.x : w.width * 0.5;
          df.cy = p ? p.y : w.height * 0.5;
          df.ux = Math.cos(ang); df.uy = Math.sin(ang);
          df.vx = -df.uy; df.vy = df.ux;
          df.tgtUNeg = -340; df.tgtUPos = 340;
        }
        df.tgtVNeg = -56; df.tgtVPos = 56;
        if (prev === '3D') df.blend = Math.max(df.blend, 0.18);
        st.flashMax = 0.50; st.flashTimer = 0.50; st.flashColor = '#ff1e3c';
        if (G.game && G.game.addShake) G.game.addShake(9.5);
        if (G.SFX) G.SFX.play('collapseShift');
        showBanner('主动降维 · 全图 1D 斗牛极坍缩', '全图压扁至一维决斗线 · 线外 -7.5%/s 侵蚀 · 回 3D 停止', true, 2.9);
      } else {
        // 回归 3D：立即停止主动坍缩侵蚀与黑区辐射，幕布平滑回弹展开
        df.active = false;
        if (prev === '2D' || prev === '1D') {
          showBanner('回归 3D · 全图主动坍缩已停止', '降维折幕已收回 · 外域侵蚀解除，可突进收集畸变宝物', false, 1.9);
        }
      }
    }

    // 实时跟踪 2D 锚点或 1D 决斗轨道
    if (df.active) {
      if (df.mode === '2D' && G.DimCinema && G.DimCinema.st && isFinite(G.DimCinema.st.anchorY)) {
        df.cy = G.DimCinema.st.anchorY;
      } else if (df.mode === '1D' && G.DimWar && G.DimWar.getDuel) {
        var liveDuel = G.DimWar.getDuel();
        if (liveDuel) {
          df.cx = liveDuel.ox; df.cy = liveDuel.oy;
          df.ux = liveDuel.ux; df.uy = liveDuel.uy;
          df.vx = -liveDuel.uy; df.vy = liveDuel.ux;
          df.tgtUNeg = (liveDuel.minS || -320) - 34;
          df.tgtUPos = (liveDuel.maxS || 320) + 34;
        }
      }
      if (rawDt > 0) df.blend = Math.min(1, df.blend + rawDt / 0.30);
    } else if (df.blend > 0 && rawDt > 0) {
      df.blend = Math.max(0, df.blend - rawDt / 0.25);
    }

    var k = smoothstep(df.blend);
    df.uNeg = -OPEN_HALF + (df.tgtUNeg + OPEN_HALF) * k;
    df.uPos = OPEN_HALF + (df.tgtUPos - OPEN_HALF) * k;
    df.vNeg = -OPEN_HALF + (df.tgtVNeg + OPEN_HALF) * k;
    df.vPos = OPEN_HALF + (df.tgtVPos - OPEN_HALF) * k;
  }

  function enterNode(nodeIdx) {
    st.phase = nodeIdx;
    st.fromUNeg = st.uNeg; st.fromUPos = st.uPos;
    st.fromVNeg = st.vNeg; st.fromVPos = st.vPos;
    getNodeTargets(nodeIdx, _tmpTgt);
    st.tgtUNeg = _tmpTgt.uNeg; st.tgtUPos = _tmpTgt.uPos;
    st.tgtVNeg = _tmpTgt.vNeg; st.tgtVPos = _tmpTgt.vPos;
    st.moveStart = st.elapsed;
    st.moveDur = NODE_DURS[nodeIdx] || 18;
    st.flashMax = nodeIdx >= 4 ? 0.72 : 0.52;
    st.flashTimer = st.flashMax;
    st.flashColor = nodeIdx >= 3 ? '#ff1e3c' : '#e11d48';

    if (G.game && G.game.addShake) G.game.addShake(nodeIdx >= 3 ? 11 : 7.5);
    if (G.SFX) G.SFX.play(nodeIdx >= 4 ? 'alarm' : 'collapseShift');

    if (nodeIdx === 1) {
      showBanner('维度坍缩 Ⅰ · 斩面折叠', '坍缩方向 [' + st.dirLabel1 + '] · 空间正在折半', false, 3.4);
    } else if (nodeIdx === 2) {
      showBanner('维度坍缩 Ⅱ · 面 → 线', '方向 [' + st.dirLabel2 + '] 合拢 · 全图压缩为一线走廊！', true, 3.8);
      if (G.game && G.game.player && G.game.spawnPlayerText) {
        G.game.spawnPlayerText('⚡ 地图坍缩为「线」 · 沿光带向信标突进！', '#38bdf8', 17);
      }
    } else if (nodeIdx === 3) {
      showBanner('维度坍缩 Ⅲ · 线 → 点', '方向 [' + st.dirLabel3 + '] 夹击 · 仅剩奇点信标区！', true, 3.8);
      if (G.game && G.game.player && G.game.spawnPlayerText) {
        G.game.spawnPlayerText('⚠ 地图坍缩为「点」 · 死守信标立即撤离！', '#ff4d67', 18);
      }
    } else if (nodeIdx === 4) {
      showBanner('终焉 15s · 奇点归零压碎', '四壁向零维闭合 · 倒计时结束未撤离即刻压碎！', true, 4.2);
    }
  }

  function triggerDimensionalCrush() {
    if (st.crushing || st.crushDone) return;
    st.crushing = true;
    st.crushTimer = CRUSH_ANIM_DUR;
    st.flashTimer = 0.8;
    st.flashMax = 0.8;
    st.flashColor = '#ff1e3c';
    st.uNeg = -2; st.uPos = 2; st.vNeg = -2; st.vPos = 2;

    // 若身处 1D 纸界则立刻扯出，避免遮盖压碎处决演出
    if (G.DimWar && G.DimWar.isIn1D && G.DimWar.isIn1D() && G.DimWar.exit1D) {
      G.DimWar.exit1D('3D');
    }

    var p = G.game && G.game.player;
    st.crushX = p ? p.x : st.cx;
    st.crushY = p ? p.y : st.cy;
    if (p) {
      p.squashX = 0.14;
      p.squashY = 2.45;
      p.vx = 0;
      p.vy = 0;
    }

    for (var i = 0; i < MAX_CRUSH_SHARDS; i++) {
      var sh = _crushShards[i];
      var ang = (Math.PI * 2 * i) / MAX_CRUSH_SHARDS + (Math.random() - 0.5) * 0.25;
      var spd = 160 + Math.random() * 440;
      sh.active = true;
      sh.x = st.crushX;
      sh.y = st.crushY;
      sh.vx = Math.cos(ang) * spd;
      sh.vy = Math.sin(ang) * spd;
      sh.rot = Math.random() * Math.PI * 2;
      sh.vrot = (Math.random() - 0.5) * 18;
      sh.size = 7 + Math.random() * 14;
      sh.col = i % 3 === 0 ? '#070a12' : (i % 3 === 1 ? '#e11d48' : '#38bdf8');
      sh.maxLife = 0.55 + Math.random() * 0.35;
      sh.life = sh.maxLife;
    }

    if (G.game && G.game.addShake) G.game.addShake(14);
    if (G.SFX) G.SFX.play('dimCrush');
    showBanner('DIMENSIONAL CRUSH · 维度归零', '空间坍缩至零维奇点 · 干员已被压碎', true, 2.2);
  }

  function worldToLocalUV(x, y, out) {
    var dx = x - st.cx;
    var dy = y - st.cy;
    out.u = dx * st.ux + dy * st.uy;
    out.v = dx * st.vx + dy * st.vy;
    return out;
  }

  var _uvScratch = { u: 0, v: 0 };

  function getDistOutsideBox(x, y, cx, cy, ux, uy, vx, vy, uNeg, uPos, vNeg, vPos) {
    var dx = x - cx;
    var dy = y - cy;
    var u = dx * ux + dy * uy;
    var v = dx * vx + dy * vy;
    var outU = u > uPos ? (u - uPos) : (u < uNeg ? (uNeg - u) : 0);
    var outV = v > vPos ? (v - vPos) : (v < vNeg ? (vNeg - v) : 0);
    return (outU > 0 || outV > 0) ? Math.hypot(outU, outV) : 0;
  }

  function getNaturalDistOutside(x, y) {
    if (!st.active || st.phase === 0) return 0;
    return getDistOutsideBox(x, y, st.cx, st.cy, st.ux, st.uy, st.vx, st.vy, st.uNeg, st.uPos, st.vNeg, st.vPos);
  }

  function getDimFoldDistOutside(x, y) {
    var df = st.dimFold;
    if (!st.active || !df.active || df.blend < 0.14) return 0;
    return getDistOutsideBox(x, y, df.cx, df.cy, df.ux, df.uy, df.vx, df.vy, df.uNeg, df.uPos, df.vNeg, df.vPos);
  }

  function getDistOutside(x, y) {
    if (!st.active) return 0;
    var nat = getNaturalDistOutside(x, y);
    var dfd = getDimFoldDistOutside(x, y);
    return nat > dfd ? nat : dfd;
  }

  function clampToSafe(x, y, pad) {
    var p = pad || 24;
    if (!st.active || st.phase === 0) {
      _tmpPt.x = x; _tmpPt.y = y;
      return _tmpPt;
    }
    worldToLocalUV(x, y, _uvScratch);
    var minU = Math.min(0, st.uNeg + p);
    var maxU = Math.max(0, st.uPos - p);
    var minV = Math.min(0, st.vNeg + p);
    var maxV = Math.max(0, st.vPos - p);
    var cu = U.clamp(_uvScratch.u, minU, maxU);
    var cv = U.clamp(_uvScratch.v, minV, maxV);
    var w = G.CFG.world;
    _tmpPt.x = U.clamp(st.cx + cu * st.ux + cv * st.vx, p, w.width - p);
    _tmpPt.y = U.clamp(st.cy + cu * st.uy + cv * st.vy, p, w.height - p);
    return _tmpPt;
  }

  // 计算 2D 横版截面 y = anchorY 与活区四壁的精确水平交集 [minX, maxX]
  function get2DXBounds(anchorY) {
    var w = G.CFG && G.CFG.world ? G.CFG.world.width : 2160;
    _tmp2D.minX = 24;
    _tmp2D.maxX = w - 24;
    _tmp2D.valid = true;
    if (!st.active || st.phase === 0) return _tmp2D;

    var dy = anchorY - st.cy;
    var lo = 24, hi = w - 24;
    var a, b, cLo, cHi, t1, t2;

    // 约束 1: uNeg <= (x - cx)*ux + dy*uy <= uPos
    a = st.ux;
    b = dy * st.uy;
    if (Math.abs(a) < 0.0001) {
      if (b < st.uNeg || b > st.uPos) { _tmp2D.valid = false; return _tmp2D; }
    } else {
      t1 = st.cx + (st.uNeg - b) / a;
      t2 = st.cx + (st.uPos - b) / a;
      cLo = t1 < t2 ? t1 : t2;
      cHi = t1 < t2 ? t2 : t1;
      if (cLo > lo) lo = cLo;
      if (cHi < hi) hi = cHi;
    }

    // 约束 2: vNeg <= (x - cx)*vx + dy*vy <= vPos
    a = st.vx;
    b = dy * st.vy;
    if (Math.abs(a) < 0.0001) {
      if (b < st.vNeg || b > st.vPos) { _tmp2D.valid = false; return _tmp2D; }
    } else {
      t1 = st.cx + (st.vNeg - b) / a;
      t2 = st.cx + (st.vPos - b) / a;
      cLo = t1 < t2 ? t1 : t2;
      cHi = t1 < t2 ? t2 : t1;
      if (cLo > lo) lo = cLo;
      if (cHi < hi) hi = cHi;
    }

    _tmp2D.minX = lo;
    _tmp2D.maxX = hi;
    _tmp2D.valid = (hi - lo) >= 32;
    return _tmp2D;
  }

  function applyCollapseDamageToHostile(en, rawDmg, cam, halfW, halfH, showText) {
    if (!en || en.dead || en.fakeDeathInvuln || en.isVoidMirror) return false;
    if (en.isBoss && (en._reviveGrace || 0) > 0) return false;
    var dmg = Math.max(0.5, rawDmg);
    en.hp -= dmg;
    if (en.hp <= 0 && en.isTwinBoss && !en.fakeDeathUsed && G.BossRadar && G.BossRadar.triggerTwinFakeDeath && G.BossRadar.triggerTwinFakeDeath(en)) {
      return false;
    }
    en.hitFlash = 0.08;
    en.squashX = 1.16;
    en.squashY = 0.84;

    var onScreen = cam && Math.abs(en.x - cam.x) <= halfW && Math.abs(en.y - cam.y) <= halfH;
    if (onScreen && G.game) {
      if (G.game.spawnParticles) G.game.spawnParticles(en.x, en.y, '#ff1e3c', 3, 130);
      if (showText && G.game.spawnText) {
        G.game.spawnText(en.x + U.rand(-6, 6), en.y - (en.radius || 16) - 6, '-' + Math.max(1, Math.round(dmg)), '#ff4d67', 13);
      }
    }

    if (en.hp <= 0) {
      en.hp = 0;
      en.dead = true;
      if (onScreen && G.JuiceVFX && G.JuiceVFX.spawnKillJuice) {
        G.JuiceVFX.spawnKillJuice(en);
      } else if (onScreen && G.game && G.game.spawnParticles) {
        G.game.spawnParticles(en.x, en.y, '#ff1e3c', 10, 220);
      }
      if (G.Scene && G.Scene.stainKill && !en._inkStained) {
        en._inkStained = true;
        G.Scene.stainKill(en.x, en.y, en.radius || 16, en.facingAngle || 0, !!(en.isElite || en.isBoss || en.isRaider));
      }
      if (G.game) G.game.kills += 1;
      if (G.RunMeta && G.RunMeta.onKill) G.RunMeta.onKill(en, null);
      return true;
    }
    return false;
  }

  function enforceWorldEntities(rawDt) {
    var game = G.game;
    var p = game && game.player;
    var df = st.dimFold;
    if (!game || !p || (st.phase === 0 && !df.active)) {
      st.playerOutside = false;
      return;
    }

    var DRAIN_RATE = (G.CFG && G.CFG.collapse && G.CFG.collapse.outsideDpsPct) || 0.05;
    var dfRate = df.active ? (df.mode === '1D' ? 0.075 : DRAIN_RATE) : 0;
    var dfBossRate = df.active ? (df.mode === '1D' ? 0.035 : 0.025) : 0;

    // 1. 玩家允许自由走出折叠外域，但在外域期间每秒承受 5% 最大生命值的百分比扣血（绝境复活保护期内免伤方便撤回）
    var pOut = getDistOutside(p.x, p.y);
    if (pOut > 0 && !(p.protectInvuln > 0)) {
      st.playerOutside = true;
      var maxHp = (p.stats && p.stats.maxHp > 0) ? p.stats.maxHp : 100;
      var loss = maxHp * DRAIN_RATE * rawDt;
      p.hp = Math.max(0, p.hp - loss);
      st.playerDrainPopup += loss;
      st.playerTickTimer += rawDt;

      if (st.playerTickTimer >= 0.50) {
        st.playerTickTimer -= 0.50;
        var popAmt = Math.max(1, Math.round(st.playerDrainPopup));
        st.playerDrainPopup = 0;
        p.hitFlash = 0.10;
        if (game.spawnParticles) game.spawnParticles(p.x, p.y, '#e11d48', 6, 155);
        if (game.spawnText) game.spawnText(p.x, p.y - 28, '维度侵蚀 -' + popAmt + ' (-5%/s)', '#ff1e3c', 14);
        if (G.JuiceVFX && G.JuiceVFX.triggerHurtFlash) G.JuiceVFX.triggerHurtFlash(st.cx, st.cy, false);
        if (G.SFX) G.SFX.play('collapseTick');
      }

      if (p.hp <= 0) {
        // 敢死队「重甲绝境」同样可抵挡一次折叠黑区致命侵蚀（回 45% 血 + 1.35s 保护方便撤回安全区）
        if (p.heroId === 'commando' && !p.commandoReviveUsed) {
          var cCfg = (G.CFG && G.CFG.heroes && G.CFG.heroes.commando) || {};
          p.commandoReviveUsed = true;
          p.hp = Math.max(1, Math.round(maxHp * (cCfg.reviveHpRatio || 0.45)));
          p.protectInvuln = Math.max(p.protectInvuln || 0, cCfg.reviveInvuln || 1.35);
          p.reviveWaveTimer = 0.45;
          st.playerDrainPopup = 0;
          st.playerTickTimer = -1.2;
          if (game.addShake) game.addShake(9);
          if (game.spawnParticles) game.spawnParticles(p.x, p.y, '#ff9a3d', 24, 290);
          if (game.spawnPlayerText) game.spawnPlayerText('绝境反击！黑区免死回血，快撤回安全区！', '#ff9a3d', 17);
          if (G.SFX) G.SFX.play('revive');
          return;
        }
        game._crushedByCollapse = 'erode';
        game.triggerGameOver();
        return;
      }
    } else {
      st.playerOutside = false;
      st.playerDrainPopup = 0;
      st.playerTickTimer = 0;
    }

    // 2. 全部敌对单位（小怪 / 精英 / Boss / AI掠夺者）同样自由移动，身处折叠外域每秒掉 5% 最大生命
    st.hostileTickTimer += rawDt;
    if (st.hostileTickTimer >= 0.50) {
      var tickDt = st.hostileTickTimer;
      st.hostileTickTimer = 0;
      var cam = game.camera;
      var halfW = (game.viewW || 1280) * 0.58;
      var halfH = (game.viewH || 720) * 0.58;
      var shownTexts = 0;

      var enemies = game.enemies || [];
      for (var ei = 0; ei < enemies.length; ei++) {
        var en = enemies[ei];
        if (!en || en.dead) continue;
        var eNat = getNaturalDistOutside(en.x, en.y);
        var eDf = getDimFoldDistOutside(en.x, en.y);
        if (eNat > 0 || eDf > 0) {
          var eMaxHp = en.maxHp > 0 ? en.maxHp : 50;
          var eIsBoss = !!(en.isBoss || en.isOmniBoss);
          var eRate = eNat > 0 ? Math.max(DRAIN_RATE, eDf > 0 ? (eIsBoss ? dfBossRate : dfRate) : 0) : (eIsBoss ? dfBossRate : dfRate);
          var wantTxt = shownTexts < 8;
          applyCollapseDamageToHostile(en, eMaxHp * eRate * tickDt, cam, halfW, halfH, wantTxt);
          if (wantTxt && cam && Math.abs(en.x - cam.x) <= halfW && Math.abs(en.y - cam.y) <= halfH) shownTexts++;
        }
      }

      var raiders = (G.M3 && G.M3.raiders) ? G.M3.raiders : null;
      if (raiders) {
        for (var ri = 0; ri < raiders.length; ri++) {
          var rd = raiders[ri];
          if (!rd || rd.dead) continue;
          var rNat = getNaturalDistOutside(rd.x, rd.y);
          var rDf = getDimFoldDistOutside(rd.x, rd.y);
          if (rNat > 0 || rDf > 0) {
            var rMaxHp = rd.maxHp > 0 ? rd.maxHp : 120;
            var rRate = rNat > 0 ? Math.max(DRAIN_RATE, rDf > 0 ? dfRate : 0) : dfRate;
            var wantRTxt = shownTexts < 8;
            applyCollapseDamageToHostile(rd, rMaxHp * rRate * tickDt, cam, halfW, halfH, wantRTxt);
            if (wantRTxt && cam && Math.abs(rd.x - cam.x) <= halfW && Math.abs(rd.y - cam.y) <= halfH) shownTexts++;
          }
        }
      }
    }
  }

  // 黑区贪心经济学：未开宝箱与未拾掉落一旦落入折叠黑区（含主动 2D/1D 坍缩外域），随时间吸收暗渊辐射畸变升阶（×1.6 → ×2.6 → ×4.0）
  function updateBlackZoneLoot(rawDt) {
    var game = G.game;
    var df = st.dimFold;
    if (!game || (st.phase === 0 && !df.active)) return;
    var stakeMut = (G.RunMeta && G.RunMeta.getStakeMutMult) ? G.RunMeta.getStakeMutMult() : 1.0;
    var mutSpeed = ((df.active && df.mode === '1D') ? 1.5 : 1.0) * stakeMut;
    var chests = game.chests || [];
    for (var ci = 0; ci < chests.length; ci++) {
      var c = chests[ci];
      if (!c) continue;
      if (getDistOutside(c.x, c.y) > 0) {
        c.foldTime = (c.foldTime || 0) + rawDt * mutSpeed;
        var nextTier = c.foldTime >= 26 ? 3 : (c.foldTime >= 12 ? 2 : (c.foldTime >= 1 ? 1 : 0));
        c.mutMult = MUT_MULTS[nextTier];
        if (nextTier > (c.mutTier || 0)) {
          c.mutTier = nextTier;
          var col = nextTier === 3 ? '#fbbf24' : (nextTier === 2 ? '#ff1e3c' : '#f59e0b');
          if (game.spawnParticles) game.spawnParticles(c.x, c.y, col, nextTier >= 2 ? 14 : 8, 180);
          if (G.JuiceVFX && G.JuiceVFX.spawnRing) G.JuiceVFX.spawnRing(c.x, c.y, 8, nextTier === 3 ? 72 : 48, col, 3.2, 0.32, true);
          if (nextTier === 3 && game.spawnPlayerText) {
            game.spawnPlayerText('★ 黑区宝箱蜕变为【奇点秘宝 ×4.0】！（见雷达金红标）', '#fbbf24', 16);
            if (G.SFX) G.SFX.play('redDrop');
          } else if (nextTier === 2 && game.spawnPlayerText) {
            game.spawnPlayerText('⚡ 黑区宝箱畸变为【猩红大红 ×2.6】！', '#ff4d67', 15);
          }
        }
      }
    }

    var drops = game.drops || [];
    for (var di = 0; di < drops.length; di++) {
      var dr = drops[di];
      if (!dr || !dr.item) continue;
      if (getDistOutside(dr.x, dr.y) > 0) {
        dr.foldTime = (dr.foldTime || 0) + rawDt * mutSpeed;
        var dTier = dr.foldTime >= 26 ? 3 : (dr.foldTime >= 12 ? 2 : (dr.foldTime >= 1 ? 1 : 0));
        if (dTier > (dr.mutTier || 0)) {
          dr.mutTier = dTier;
          dr.mutMult = MUT_MULTS[dTier];
          if (dr._baseVal == null) dr._baseVal = Math.max(1200, dr.item.value || 1200);
          dr.item.value = Math.round(dr._baseVal * dr.mutMult);
          if (dTier >= 2) {
            dr.item.tier = 'red';
            dr.item.quality = 'red';
          }
        }
      }
    }
  }

  function update(rawDt) {
    if (!st.active || G.state !== 'PLAYING') return;
    if (st.flashTimer > 0) st.flashTimer = Math.max(0, st.flashTimer - rawDt);
    if (st.bannerTimer > 0) st.bannerTimer = Math.max(0, st.bannerTimer - rawDt);

    // 压碎处决序列进行中：保持全速演出，结束时弹出压碎结算
    if (st.crushing) {
      st.clock += rawDt;
      st.crushTimer -= rawDt;
      for (var si = 0; si < MAX_CRUSH_SHARDS; si++) {
        var sh = _crushShards[si];
        if (!sh.active) continue;
        sh.life -= rawDt;
        if (sh.life <= 0) { sh.active = false; continue; }
        sh.x += sh.vx * rawDt;
        sh.y += sh.vy * rawDt;
        sh.vx *= Math.exp(-3.5 * rawDt);
        sh.vy *= Math.exp(-3.5 * rawDt);
        sh.rot += sh.vrot * rawDt;
      }
      var pCrush = G.game && G.game.player;
      if (pCrush) {
        var prog = 1 - Math.max(0, st.crushTimer / CRUSH_ANIM_DUR);
        pCrush.squashX = Math.max(0.02, 1.0 - prog * 1.15);
        pCrush.squashY = Math.max(0.02, prog < 0.35 ? (1 + prog * 3.2) : Math.max(0.02, 2.1 - (prog - 0.35) * 3.3));
      }
      if (st.crushTimer <= 0 && !st.crushDone) {
        st.crushDone = true;
        st.crushing = false;
        if (G.game) {
          G.game._crushedByCollapse = 'crush';
          if (G.game.player) G.game.player.hp = 0;
          G.game.triggerGameOver();
        }
      }
      return;
    }

    // 联动移动控时：人物停下来时，维度坍缩倒计时、墙体压境速度、外域掉血与波纹动画同步降至 0.12x 缓流！
    var shScale = (G.TimeFlow && G.TimeFlow.getScale) ? G.TimeFlow.getScale() : 1.0;
    var minColScale = (G.CFG && G.CFG.collapse && G.CFG.collapse.idleScale != null) ? G.CFG.collapse.idleScale : 0.12;
    var colDt = rawDt * Math.max(minColScale, shScale);
    st.clock += colDt;
    st.elapsed += colDt;
    syncDimFold(rawDt);

    // 60s（02:00）：双倍狂潮 + 确保撤离信标已降落在奇点中心 (cx, cy)
    if (!st.doubleTriggered && st.elapsed >= 60) {
      st.doubleTriggered = true;
      if (G.SFX) G.SFX.play('blackFlash');
      if (G.game && G.game.player && G.game.spawnText) {
        G.game.spawnText(G.game.player.x, G.game.player.y - 54, '⚡ DOUBLE VALUE · 奇点信标已解锁!', '#ff1e3c', 20);
      }
    }
    if (!st.beaconAnchored && st.elapsed >= 60) {
      st.beaconAnchored = true;
      if (G.M3 && !G.M3.beacon && G.M3.spawnBeacon) {
        G.M3.spawnBeacon();
      }
    }

    // 检查是否进入下一个坍缩节点
    var nextNode = st.phase + 1;
    if (nextNode <= 4) {
      var trigAt = NODE_TIMES[nextNode];
      var remToNode = trigAt - st.elapsed;
      if (remToNode <= 0) {
        st.warnNode = -1;
        st.warnRemain = 0;
        enterNode(nextNode);
      } else if (remToNode <= WARN_LEAD) {
        st.warnNode = nextNode;
        st.warnRemain = remToNode;
        if (st.warnSfxFired !== nextNode) {
          st.warnSfxFired = nextNode;
          if (G.SFX) G.SFX.play('collapseWarn');
          var wDir = nextNode === 1 ? st.dirLabel1 : (nextNode === 2 ? st.dirLabel2 : (nextNode === 3 ? st.dirLabel3 : '四向奇点'));
          var wName = nextNode === 1 ? '斩面折叠' : (nextNode === 2 ? '面 → 线' : (nextNode === 3 ? '线 → 点' : '奇点归零'));
          showBanner('⚠ 10s 后维度坍缩 · ' + wName, '来袭方向：' + wDir + ' · 请向绿色信标靠拢', nextNode >= 3, 2.8);
        }
      } else {
        st.warnNode = -1;
        st.warnRemain = 0;
      }
    } else {
      st.warnNode = -1;
      st.warnRemain = 0;
    }

    // 终焉最后 10 秒逐秒脉冲警报音
    var remTotal = Math.max(0, st.duration - st.elapsed);
    if (remTotal <= 10 && remTotal > 0) {
      var ceilS = Math.ceil(remTotal);
      if (ceilS < st.finalBeepSec) {
        st.finalBeepSec = ceilS;
        if (G.SFX) G.SFX.play('collapseTick');
      }
    }

    // 推进四道维度墙位置（节点 3 支持随机一端先压、另一端紧随的非线性错落感）
    if (st.phase > 0) {
      var rawT = (st.elapsed - st.moveStart) / Math.max(0.1, st.moveDur);
      var t = smoothstep(rawT);
      if (st.phase === 3) {
        var tLead = smoothstep(rawT * 1.18);
        var tLag = smoothstep((rawT - 0.14) / 0.86);
        var tUPos = st.dir2 > 0 ? tLead : tLag;
        var tUNeg = st.dir2 > 0 ? tLag : tLead;
        st.uPos = st.fromUPos + (st.tgtUPos - st.fromUPos) * tUPos;
        st.uNeg = st.fromUNeg + (st.tgtUNeg - st.fromUNeg) * tUNeg;
        st.vPos = st.fromVPos + (st.tgtVPos - st.fromVPos) * t;
        st.vNeg = st.fromVNeg + (st.tgtVNeg - st.fromVNeg) * t;
      } else {
        st.uPos = st.fromUPos + (st.tgtUPos - st.fromUPos) * t;
        st.uNeg = st.fromUNeg + (st.tgtUNeg - st.fromUNeg) * t;
        st.vPos = st.fromVPos + (st.tgtVPos - st.fromVPos) * t;
        st.vNeg = st.fromVNeg + (st.tgtVNeg - st.fromVNeg) * t;
      }
    }

    // 倒计时归零：玩家仍未撤离，直接压碎！
    if (st.elapsed >= st.duration) {
      st.elapsed = st.duration;
      triggerDimensionalCrush();
      return;
    }

    enforceWorldEntities(colDt);
    updateBlackZoneLoot(colDt);
  }

  // ==================== 世界空间绘制（3D 任意角度折黑幕布 + 预警折痕 + 2D 左右压墙） ====================
  function drawEdgeChevrons(ctx, ax, ay, bx, by, inX, inY, col) {
    var dx = bx - ax, dy = by - ay;
    var len = Math.hypot(dx, dy);
    if (len < 40) return;
    var ex = dx / len, ey = dy / len;
    var step = 130;
    var phaseShift = (st.clock * 48) % 34;
    ctx.strokeStyle = col;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    for (var d = 65; d < len - 40; d += step) {
      var mx = ax + ex * d + inX * (16 + phaseShift * 0.7);
      var my = ay + ey * d + inY * (16 + phaseShift * 0.7);
      ctx.moveTo(mx - ex * 9 - inX * 7, my - ey * 9 - inY * 7);
      ctx.lineTo(mx + inX * 4, my + inY * 4);
      ctx.lineTo(mx + ex * 9 - inX * 7, my + ey * 9 - inY * 7);
    }
    ctx.stroke();
  }

  // ==================== 地面层绘制（折叠暗渊底板：置于角色/怪物/掉落之下，确保走出折叠区后视野依然清晰！） ====================
  function drawGround(ctx) {
    if (!st.active) return;
    var game = G.game;
    if (!game || !game.camera) return;
    var in2D = !!(G.DimCinema && G.DimCinema.isIn2DMode && G.DimCinema.isIn2DMode());
    if (in2D) return;

    var cam = game.camera;
    var vw = (game.viewW || 1280) / Math.max(0.5, cam.zoom || 1);
    var vh = (game.viewH || 720) / Math.max(0.5, cam.zoom || 1);
    var pad = 600;
    var bx0 = cam.x - vw * 0.5 - pad;
    var by0 = cam.y - vh * 0.5 - pad;
    var bw = vw + pad * 2;
    var bh = vh + pad * 2;

    computeQuadCorners(st.uNeg, st.uPos, st.vNeg, st.vPos, _curCorners);

    // 1. 预警折痕区（节点触发前 10s：在活区地板上标出即将被折叠的区域与来袭箭头）
    if (st.warnNode >= 1 && st.warnNode <= 4 && !st.crushing) {
      getNodeTargets(st.warnNode, _tmpTgt);
      computeQuadCorners(_tmpTgt.uNeg, _tmpTgt.uPos, _tmpTgt.vNeg, _tmpTgt.vPos, _nxtCorners);
      var wPulse = 0.55 + Math.sin(st.clock * 8.5) * 0.45;

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(_curCorners[0].x, _curCorners[0].y);
      ctx.lineTo(_curCorners[1].x, _curCorners[1].y);
      ctx.lineTo(_curCorners[2].x, _curCorners[2].y);
      ctx.lineTo(_curCorners[3].x, _curCorners[3].y);
      ctx.closePath();
      ctx.moveTo(_nxtCorners[0].x, _nxtCorners[0].y);
      ctx.lineTo(_nxtCorners[1].x, _nxtCorners[1].y);
      ctx.lineTo(_nxtCorners[2].x, _nxtCorners[2].y);
      ctx.lineTo(_nxtCorners[3].x, _nxtCorners[3].y);
      ctx.closePath();
      ctx.fillStyle = 'rgba(225, 29, 72, ' + (0.09 + wPulse * 0.08).toFixed(3) + ')';
      ctx.fill('evenodd');

      ctx.setLineDash([16, 10]);
      ctx.lineDashOffset = -st.clock * 64;
      ctx.strokeStyle = 'rgba(225, 29, 72, ' + (0.58 + wPulse * 0.36).toFixed(3) + ')';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(_nxtCorners[0].x, _nxtCorners[0].y);
      ctx.lineTo(_nxtCorners[1].x, _nxtCorners[1].y);
      ctx.lineTo(_nxtCorners[2].x, _nxtCorners[2].y);
      ctx.lineTo(_nxtCorners[3].x, _nxtCorners[3].y);
      ctx.closePath();
      ctx.stroke();
      ctx.setLineDash([]);

      var warnChevCol = 'rgba(225, 29, 72, ' + (0.48 + wPulse * 0.42).toFixed(3) + ')';
      if (st.warnNode === 1 || st.warnNode === 2 || st.warnNode === 4) {
        drawEdgeChevrons(ctx, _nxtCorners[0].x, _nxtCorners[0].y, _nxtCorners[1].x, _nxtCorners[1].y, st.vx, st.vy, warnChevCol);
        drawEdgeChevrons(ctx, _nxtCorners[2].x, _nxtCorners[2].y, _nxtCorners[3].x, _nxtCorners[3].y, -st.vx, -st.vy, warnChevCol);
      }
      if (st.warnNode === 3 || st.warnNode === 4) {
        drawEdgeChevrons(ctx, _nxtCorners[3].x, _nxtCorners[3].y, _nxtCorners[0].x, _nxtCorners[0].y, st.ux, st.uy, warnChevCol);
        drawEdgeChevrons(ctx, _nxtCorners[1].x, _nxtCorners[1].y, _nxtCorners[2].x, _nxtCorners[2].y, -st.ux, -st.uy, warnChevCol);
      }
      ctx.restore();
    }

    // 2. 已坍缩的暗渊折纸地板（置于角色之下，允许走进折叠区并在暗渊中继续清晰交火/捡红！）
    if (st.phase > 0 || st.crushing) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(bx0, by0, bw, bh);
      ctx.moveTo(_curCorners[0].x, _curCorners[0].y);
      ctx.lineTo(_curCorners[1].x, _curCorners[1].y);
      ctx.lineTo(_curCorners[2].x, _curCorners[2].y);
      ctx.lineTo(_curCorners[3].x, _curCorners[3].y);
      ctx.closePath();
      ctx.fillStyle = 'rgba(10, 14, 24, 0.84)';
      ctx.fill('evenodd');

      ctx.clip('evenodd');
      ctx.translate(st.cx, st.cy);
      ctx.rotate(st.theta);
      ctx.strokeStyle = 'rgba(225, 29, 72, 0.16)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      var gSpan = 2600;
      for (var gu = -gSpan; gu <= gSpan; gu += 140) {
        ctx.moveTo(gu, -gSpan); ctx.lineTo(gu, gSpan);
      }
      for (var gv = -gSpan; gv <= gSpan; gv += 140) {
        ctx.moveTo(-gSpan, gv); ctx.lineTo(gSpan, gv);
      }
      ctx.stroke();
      ctx.restore();
    }

    // 2.5 主动 2D / 1D 降维触发的全图折叠暗渊地板（1D 斗牛中实时将全图压成一条发光一维通道，回 3D 后平滑退幕！）
    var df = st.dimFold;
    if (df.blend > 0.02) {
      computeBoxCorners(df.cx, df.cy, df.ux, df.uy, df.vx, df.vy, df.uNeg, df.uPos, df.vNeg, df.vPos, _dfCorners);
      var dfIs1D = (df.active ? df.mode : df.lastMode) === '1D';
      ctx.save();
      ctx.globalAlpha = U.clamp(df.blend, 0, 1);
      ctx.beginPath();
      ctx.rect(bx0, by0, bw, bh);
      ctx.moveTo(_dfCorners[0].x, _dfCorners[0].y);
      ctx.lineTo(_dfCorners[1].x, _dfCorners[1].y);
      ctx.lineTo(_dfCorners[2].x, _dfCorners[2].y);
      ctx.lineTo(_dfCorners[3].x, _dfCorners[3].y);
      ctx.closePath();
      ctx.fillStyle = dfIs1D ? 'rgba(9, 8, 22, 0.88)' : 'rgba(10, 16, 28, 0.82)';
      ctx.fill('evenodd');

      ctx.clip('evenodd');
      ctx.translate(df.cx, df.cy);
      ctx.rotate(Math.atan2(df.uy, df.ux));
      ctx.strokeStyle = dfIs1D ? 'rgba(255, 30, 60, 0.24)' : 'rgba(56, 189, 248, 0.22)';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      var dfSpan = 2600;
      for (var dgu = -dfSpan; dgu <= dfSpan; dgu += 120) {
        ctx.moveTo(dgu, -dfSpan); ctx.lineTo(dgu, dfSpan);
      }
      for (var dgv = -dfSpan; dgv <= dfSpan; dgv += 120) {
        ctx.moveTo(-dfSpan, dgv); ctx.lineTo(dfSpan, dgv);
      }
      ctx.stroke();
      ctx.restore();
    }

    // 3. 终焉奇点地面微标（信标尚未落地前标出未来安全中心）
    if (!(G.M3 && G.M3.beacon) && st.elapsed >= 25) {
      var sp = 0.5 + Math.sin(st.clock * 4.5) * 0.5;
      ctx.save();
      ctx.translate(st.cx, st.cy);
      ctx.rotate(st.theta);
      ctx.strokeStyle = 'rgba(16, 185, 129, ' + (0.28 + sp * 0.28).toFixed(3) + ')';
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 6]);
      ctx.strokeRect(-42, -42, 84, 84);
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(5, 150, 105, 0.72)';
      ctx.font = '800 11px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('奇点撤离锚', 0, -50);
      ctx.restore();
    }
  }

  // ==================== 实体顶层绘制（猩红边界激光刃 / 轻薄侵蚀薄雾 / 2D 压境半透墙 / 压碎晶屑） ====================
  function drawWorld(ctx) {
    if (!st.active) return;
    var game = G.game;
    if (!game || !game.camera) return;

    var in2D = !!(G.DimCinema && G.DimCinema.isIn2DMode && G.DimCinema.isIn2DMode());
    if (in2D) {
      drawWorld2D(ctx);
      return;
    }

    var cam = game.camera;
    var vw = (game.viewW || 1280) / Math.max(0.5, cam.zoom || 1);
    var vh = (game.viewH || 720) / Math.max(0.5, cam.zoom || 1);
    var pad = 600;
    var bx0 = cam.x - vw * 0.5 - pad;
    var by0 = cam.y - vh * 0.5 - pad;
    var bw = vw + pad * 2;
    var bh = vh + pad * 2;

    computeQuadCorners(st.uNeg, st.uPos, st.vNeg, st.vPos, _curCorners);

    if (st.phase > 0 || st.crushing) {
      // 极轻的猩红侵蚀薄雾覆盖在外域上层（仅 16% 透明度，既凸显空间折损感又保证角色/怪/大红完全清晰）
      ctx.save();
      ctx.beginPath();
      ctx.rect(bx0, by0, bw, bh);
      ctx.moveTo(_curCorners[0].x, _curCorners[0].y);
      ctx.lineTo(_curCorners[1].x, _curCorners[1].y);
      ctx.lineTo(_curCorners[2].x, _curCorners[2].y);
      ctx.lineTo(_curCorners[3].x, _curCorners[3].y);
      ctx.closePath();
      ctx.fillStyle = 'rgba(42, 8, 22, 0.18)';
      ctx.fill('evenodd');
      ctx.restore();

      // 四道维度剪切激光刃边界
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(_curCorners[0].x, _curCorners[0].y);
      ctx.lineTo(_curCorners[1].x, _curCorners[1].y);
      ctx.lineTo(_curCorners[2].x, _curCorners[2].y);
      ctx.lineTo(_curCorners[3].x, _curCorners[3].y);
      ctx.closePath();
      ctx.strokeStyle = 'rgba(225, 29, 72, 0.34)';
      ctx.lineWidth = 14;
      ctx.stroke();
      ctx.strokeStyle = '#ff1e3c';
      ctx.lineWidth = 3.8;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(224, 242, 254, 0.85)';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      var moving = (st.elapsed - st.moveStart) < st.moveDur + 0.2;
      if (moving && !st.crushing) {
        var chevCol = 'rgba(255, 77, 103, 0.62)';
        if (st.phase === 1 || st.phase === 2 || st.phase === 4) {
          drawEdgeChevrons(ctx, _curCorners[0].x, _curCorners[0].y, _curCorners[1].x, _curCorners[1].y, st.vx, st.vy, chevCol);
          drawEdgeChevrons(ctx, _curCorners[2].x, _curCorners[2].y, _curCorners[3].x, _curCorners[3].y, -st.vx, -st.vy, chevCol);
        }
        if (st.phase >= 2) {
          drawEdgeChevrons(ctx, _curCorners[3].x, _curCorners[3].y, _curCorners[0].x, _curCorners[0].y, st.ux, st.uy, chevCol);
          drawEdgeChevrons(ctx, _curCorners[1].x, _curCorners[1].y, _curCorners[2].x, _curCorners[2].y, -st.ux, -st.uy, chevCol);
        }
      }
      ctx.restore();
    }

    // 主动 2D / 1D 降维触发的全图边界剪切激光刃（1D 斗牛时紧贴决斗线两侧爆裂发光，回 3D 平滑收回）
    var dfW = st.dimFold;
    if (dfW.blend > 0.02 && !st.crushing) {
      computeBoxCorners(dfW.cx, dfW.cy, dfW.ux, dfW.uy, dfW.vx, dfW.vy, dfW.uNeg, dfW.uPos, dfW.vNeg, dfW.vPos, _dfCorners);
      var is1DW = (dfW.active ? dfW.mode : dfW.lastMode) === '1D';
      ctx.save();
      ctx.globalAlpha = U.clamp(dfW.blend, 0, 1);
      ctx.beginPath();
      ctx.moveTo(_dfCorners[0].x, _dfCorners[0].y);
      ctx.lineTo(_dfCorners[1].x, _dfCorners[1].y);
      ctx.lineTo(_dfCorners[2].x, _dfCorners[2].y);
      ctx.lineTo(_dfCorners[3].x, _dfCorners[3].y);
      ctx.closePath();
      ctx.strokeStyle = is1DW ? 'rgba(255, 30, 60, 0.36)' : 'rgba(14, 165, 233, 0.32)';
      ctx.lineWidth = 13;
      ctx.stroke();
      ctx.strokeStyle = is1DW ? '#ff1e3c' : '#38bdf8';
      ctx.lineWidth = 3.4;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.88)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      if (dfW.active) {
        var dfChevCol = is1DW ? 'rgba(255, 77, 103, 0.72)' : 'rgba(56, 189, 248, 0.70)';
        drawEdgeChevrons(ctx, _dfCorners[0].x, _dfCorners[0].y, _dfCorners[1].x, _dfCorners[1].y, dfW.vx, dfW.vy, dfChevCol);
        drawEdgeChevrons(ctx, _dfCorners[2].x, _dfCorners[2].y, _dfCorners[3].x, _dfCorners[3].y, -dfW.vx, -dfW.vy, dfChevCol);
      }
      ctx.restore();
    }

    // 压碎晶屑
    if (st.crushing) {
      ctx.save();
      for (var si = 0; si < MAX_CRUSH_SHARDS; si++) {
        var sh = _crushShards[si];
        if (!sh.active) continue;
        ctx.save();
        ctx.translate(sh.x, sh.y);
        ctx.rotate(sh.rot);
        ctx.globalAlpha = U.clamp(sh.life / sh.maxLife, 0, 1);
        ctx.fillStyle = sh.col;
        ctx.beginPath();
        ctx.moveTo(sh.size, 0);
        ctx.lineTo(-sh.size * 0.4, -sh.size * 0.55);
        ctx.lineTo(-sh.size * 0.7, sh.size * 0.48);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    }
  }

  function drawWorld2D(ctx) {
    if (st.phase === 0 && st.warnNode < 0) return;
    var anchorY = (G.DimCinema && G.DimCinema.st) ? G.DimCinema.st.anchorY : st.cy;
    var b2 = get2DXBounds(anchorY);
    var topY = anchorY - 430;
    var wallH = 502;
    var wallW = 2400;

    ctx.save();
    if (st.phase > 0) {
      if (!b2.valid) {
        ctx.fillStyle = 'rgba(26, 8, 22, 0.34)';
        ctx.fillRect(-200, topY, 4000, wallH);
      } else {
        ctx.fillStyle = 'rgba(14, 10, 24, 0.46)';
        ctx.fillRect(b2.minX - wallW, topY, wallW, wallH);
        ctx.fillRect(b2.maxX, topY, wallW, wallH);

        ctx.fillStyle = '#ff1e3c';
        ctx.fillRect(b2.minX - 4, topY, 4.5, wallH);
        ctx.fillRect(b2.maxX - 0.5, topY, 4.5, wallH);

        ctx.fillStyle = 'rgba(224, 242, 254, 0.85)';
        ctx.fillRect(b2.minX - 1.2, topY, 1.4, wallH);
        ctx.fillRect(b2.maxX + 0.5, topY, 1.4, wallH);
      }
    }
    ctx.restore();
  }

  // ==================== 屏幕叠加层（坍缩闪白 / 横幅提醒 / 终焉压碎合拢幕布） ====================
  function drawScreenOverlay(ctx, vw, vh) {
    if (!st.active || G.state === 'LOBBY') return;

    // 1. 节点触发瞬间维度撕裂柔闪
    if (st.flashTimer > 0) {
      var ft = st.flashTimer / Math.max(0.01, st.flashMax);
      ctx.save();
      ctx.globalAlpha = ft * 0.24;
      ctx.fillStyle = st.flashColor;
      ctx.fillRect(0, 0, vw, vh);
      ctx.restore();
    }

    // 1.5 玩家主动走入折叠外域时的柔和绯红四周侵蚀晕与醒目胶囊提示（-5% 生命/秒）
    if (st.playerOutside && !st.crushing) {
      var oPulse = 0.55 + Math.sin(st.clock * 7.5) * 0.45;
      var edge = 56;
      ctx.save();
      var gT = ctx.createLinearGradient(0, 0, 0, edge);
      gT.addColorStop(0, 'rgba(225, 29, 72, ' + (0.22 + oPulse * 0.14).toFixed(3) + ')');
      gT.addColorStop(1, 'rgba(225, 29, 72, 0)');
      ctx.fillStyle = gT; ctx.fillRect(0, 0, vw, edge);

      var gB = ctx.createLinearGradient(0, vh, 0, vh - edge);
      gB.addColorStop(0, 'rgba(225, 29, 72, ' + (0.22 + oPulse * 0.14).toFixed(3) + ')');
      gB.addColorStop(1, 'rgba(225, 29, 72, 0)');
      ctx.fillStyle = gB; ctx.fillRect(0, vh - edge, vw, edge);

      var gL = ctx.createLinearGradient(0, 0, edge, 0);
      gL.addColorStop(0, 'rgba(225, 29, 72, ' + (0.20 + oPulse * 0.12).toFixed(3) + ')');
      gL.addColorStop(1, 'rgba(225, 29, 72, 0)');
      ctx.fillStyle = gL; ctx.fillRect(0, 0, edge, vh);

      var gR = ctx.createLinearGradient(vw, 0, vw - edge, 0);
      gR.addColorStop(0, 'rgba(225, 29, 72, ' + (0.20 + oPulse * 0.12).toFixed(3) + ')');
      gR.addColorStop(1, 'rgba(225, 29, 72, 0)');
      ctx.fillStyle = gR; ctx.fillRect(vw - edge, 0, edge, vh);

      var ftueShift = (G.PortfolioSuite && G.PortfolioSuite.isFtueActive && G.PortfolioSuite.isFtueActive()) ? 36 : 0;
      // 顶部状态胶囊下方常驻轻警告条（动态避让 FTUE 引导与坍缩大横幅）
      var py = (st.bannerTimer > 0 ? 154 : 98) + ftueShift;
      var pw = 256, ph = 26, px = Math.round((vw - pw) * 0.5), pr = 13;
      ctx.beginPath();
      ctx.moveTo(px + pr, py); ctx.lineTo(px + pw - pr, py);
      ctx.quadraticCurveTo(px + pw, py, px + pw, py + pr);
      ctx.lineTo(px + pw, py + ph - pr);
      ctx.quadraticCurveTo(px + pw, py + ph, px + pw - pr, py + ph);
      ctx.lineTo(px + pr, py + ph);
      ctx.quadraticCurveTo(px, py + ph, px, py + ph - pr);
      ctx.lineTo(px, py + pr);
      ctx.quadraticCurveTo(px, py, px + pr, py);
      ctx.closePath();
      ctx.fillStyle = 'rgba(24, 10, 20, 0.88)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 30, 60, ' + (0.55 + oPulse * 0.4).toFixed(3) + ')';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#fda4af';
      ctx.font = '800 11.5px "Segoe UI", "Microsoft YaHei", sans-serif';
      ctx.fillText('⚠ 身处维度折叠区 · 每秒 -5% 生命', vw * 0.5, py + ph * 0.5 + 0.5);
      ctx.restore();
    }

    // 1.75 主动 2D / 1D 降维全图坍缩生效胶囊（无大横幅且未在外域警告冲突时常驻提醒回 3D 可立即停止）
    if (st.dimFold.active && !st.crushing && st.bannerTimer <= 0 && !st.playerOutside) {
      var is1DOv = st.dimFold.mode === '1D';
      var dpPulse = 0.55 + Math.sin(st.clock * 7.0) * 0.45;
      var ftueShiftD = (G.PortfolioSuite && G.PortfolioSuite.isFtueActive && G.PortfolioSuite.isFtueActive()) ? 36 : 0;
      var dpw = 316, dph = 26, dpx = Math.round((vw - dpw) * 0.5), dpy = 98 + ftueShiftD, dpr = 13;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(dpx + dpr, dpy); ctx.lineTo(dpx + dpw - dpr, dpy);
      ctx.quadraticCurveTo(dpx + dpw, dpy, dpx + dpw, dpy + dpr);
      ctx.lineTo(dpx + dpw, dpy + dph - dpr);
      ctx.quadraticCurveTo(dpx + dpw, dpy + dph, dpx + dpw - dpr, dpy + dph);
      ctx.lineTo(dpx + dpr, dpy + dph);
      ctx.quadraticCurveTo(dpx, dpy + dph, dpx, dpy + dph - dpr);
      ctx.lineTo(dpx, dpy + dpr);
      ctx.quadraticCurveTo(dpx, dpy, dpx + dpr, dpy);
      ctx.closePath();
      ctx.fillStyle = is1DOv ? 'rgba(28, 10, 22, 0.86)' : 'rgba(12, 24, 40, 0.84)';
      ctx.fill();
      ctx.strokeStyle = is1DOv
        ? ('rgba(255, 30, 60, ' + (0.55 + dpPulse * 0.40).toFixed(3) + ')')
        : ('rgba(56, 189, 248, ' + (0.52 + dpPulse * 0.40).toFixed(3) + ')');
      ctx.lineWidth = 1.4;
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = is1DOv ? '#fda4af' : '#bae6fd';
      ctx.font = '800 11px "Segoe UI", "Microsoft YaHei", sans-serif';
      ctx.fillText(
        is1DOv ? '⚡ 1D斗牛全图极坍缩中 · 线外 -7.5%/s · 按[1]回3D停止' : '⚡ 2D全图折叠坍缩中 · 外域 -5%/s · 按[1/滚轮]回3D停止',
        vw * 0.5, dpy + dph * 0.5 + 0.5
      );
      ctx.restore();
    }

    // 2. 最后 15 秒屏幕四边压迫黑幕逐渐收窄
    var rem = Math.max(0, st.duration - st.elapsed);
    if (rem <= 15 && rem > 0 && !st.crushing) {
      var p15 = 1 - rem / 15;
      var pulse = 0.55 + Math.sin(st.clock * (6 + p15 * 14)) * 0.45;
      var barH = Math.round(6 + p15 * 28);
      var barW = Math.round(6 + p15 * 34);
      ctx.save();
      ctx.fillStyle = 'rgba(7, 10, 18, ' + (0.28 + p15 * 0.44).toFixed(3) + ')';
      ctx.fillRect(0, 0, vw, barH);
      ctx.fillRect(0, vh - barH, vw, barH);
      ctx.fillRect(0, barH, barW, vh - barH * 2);
      ctx.fillRect(vw - barW, barH, barW, vh - barH * 2);
      ctx.strokeStyle = 'rgba(255, 30, 60, ' + (0.45 + pulse * 0.5).toFixed(3) + ')';
      ctx.lineWidth = 2.5;
      ctx.strokeRect(barW, barH, vw - barW * 2, vh - barH * 2);
      ctx.restore();
    }

    // 3. 坍缩事件居中柔雾胶囊提示条（位于倒计时胶囊下方）
    if (st.bannerTimer > 0 && st.bannerTitle) {
      var bt = st.bannerTimer;
      var alpha = bt < 0.35 ? (bt / 0.35) : (bt > st.bannerMax - 0.22 ? ((st.bannerMax - bt) / 0.22) : 1);
      var bw = Math.min(440, vw - 48);
      var bh = 48;
      var bx = Math.round((vw - bw) * 0.5);
      var ftueShiftB = (G.PortfolioSuite && G.PortfolioSuite.isFtueActive && G.PortfolioSuite.isFtueActive()) ? 36 : 0;
      var by = 98 + ftueShiftB;
      var r = 13;

      ctx.save();
      ctx.globalAlpha = U.clamp(alpha, 0, 1);
      ctx.beginPath();
      ctx.moveTo(bx + r, by);
      ctx.lineTo(bx + bw - r, by);
      ctx.quadraticCurveTo(bx + bw, by, bx + bw, by + r);
      ctx.lineTo(bx + bw, by + bh - r);
      ctx.quadraticCurveTo(bx + bw, by + bh, bx + bw - r, by + bh);
      ctx.lineTo(bx + r, by + bh);
      ctx.quadraticCurveTo(bx, by + bh, bx, by + bh - r);
      ctx.lineTo(bx, by + r);
      ctx.quadraticCurveTo(bx, by, bx + r, by);
      ctx.closePath();
      ctx.fillStyle = st.bannerUrgent ? 'rgba(24, 14, 24, 0.90)' : 'rgba(255, 255, 255, 0.90)';
      ctx.fill();
      ctx.strokeStyle = st.bannerUrgent ? 'rgba(255, 30, 60, 0.72)' : 'rgba(225, 29, 72, 0.42)';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = st.bannerUrgent ? '#ff4d67' : '#be123c';
      ctx.font = '900 13.5px "Segoe UI", "Microsoft YaHei", sans-serif';
      ctx.fillText(st.bannerTitle, vw * 0.5, by + 17);
      ctx.fillStyle = st.bannerUrgent ? '#e2e8f0' : '#475569';
      ctx.font = '700 11px "Segoe UI", "Microsoft YaHei", sans-serif';
      ctx.fillText(st.bannerSub, vw * 0.5, by + 35);
      ctx.restore();
    }

    // 4. 00:00 零维压碎处决：四面暗渊铁幕向屏幕中心碾合 → 细缝白光 → 归零黑点
    if (st.crushing) {
      var prog = U.clamp(1 - st.crushTimer / CRUSH_ANIM_DUR, 0, 1);
      var squeeze = smoothstep(Math.min(1, prog / 0.62));
      var slabW = vw * 0.5 * squeeze;
      var slabH = vh * 0.5 * smoothstep(Math.max(0, (prog - 0.16) / 0.56));

      ctx.save();
      ctx.fillStyle = '#070a12';
      ctx.fillRect(0, 0, slabW, vh);
      ctx.fillRect(vw - slabW, 0, slabW, vh);
      ctx.fillRect(0, 0, vw, slabH);
      ctx.fillRect(0, vh - slabH, vw, slabH);

      // 挤压缝隙猩红与白炽强光
      var gapW = Math.max(0, vw - slabW * 2);
      var gapH = Math.max(0, vh - slabH * 2);
      if (gapW > 1 || gapH > 1) {
        ctx.strokeStyle = '#ff1e3c';
        ctx.lineWidth = 4;
        ctx.strokeRect(slabW, slabH, gapW, gapH);
      }

      // 归零瞬间奇点十字耀斑
      if (prog > 0.58) {
        var sp = 1 - (prog - 0.58) / 0.42;
        var flareW = vw * 0.55 * sp;
        ctx.fillStyle = 'rgba(255, 255, 255, ' + (sp * 0.95).toFixed(3) + ')';
        ctx.fillRect(vw * 0.5 - flareW * 0.5, vh * 0.5 - 2, flareW, 4);
        ctx.fillStyle = 'rgba(255, 30, 60, ' + (sp * 0.9).toFixed(3) + ')';
        ctx.beginPath();
        ctx.arc(vw * 0.5, vh * 0.5, 4 + sp * 22, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  // ==================== 小地图叠层绘制（供 boss_radar.js 调用） ====================
  function drawOnRadar(ctx, rx, ry, size, pad) {
    if (!st.active) return;
    var w = G.CFG.world;
    var inner = size - pad * 2;
    var sx = inner / w.width;
    var sy = inner / w.height;

    computeQuadCorners(st.uNeg, st.uPos, st.vNeg, st.vPos, _curCorners);

    ctx.save();
    // 裁切到雷达内容方框内
    ctx.beginPath();
    ctx.rect(rx + pad, ry + pad, inner, inner);
    ctx.clip();

    // 已坍缩暗渊区域
    if (st.phase > 0) {
      ctx.beginPath();
      ctx.rect(rx + pad, ry + pad, inner, inner);
      ctx.moveTo(rx + pad + _curCorners[0].x * sx, ry + pad + _curCorners[0].y * sy);
      ctx.lineTo(rx + pad + _curCorners[1].x * sx, ry + pad + _curCorners[1].y * sy);
      ctx.lineTo(rx + pad + _curCorners[2].x * sx, ry + pad + _curCorners[2].y * sy);
      ctx.lineTo(rx + pad + _curCorners[3].x * sx, ry + pad + _curCorners[3].y * sy);
      ctx.closePath();
      ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
      ctx.fill('evenodd');

      ctx.strokeStyle = '#ff1e3c';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(rx + pad + _curCorners[0].x * sx, ry + pad + _curCorners[0].y * sy);
      ctx.lineTo(rx + pad + _curCorners[1].x * sx, ry + pad + _curCorners[1].y * sy);
      ctx.lineTo(rx + pad + _curCorners[2].x * sx, ry + pad + _curCorners[2].y * sy);
      ctx.lineTo(rx + pad + _curCorners[3].x * sx, ry + pad + _curCorners[3].y * sy);
      ctx.closePath();
      ctx.stroke();
    }

    // 主动 2D / 1D 降维触发的全图折叠区域（小地图上直观看到全图瞬间压成横带或 1D 斗牛线！）
    var dfR = st.dimFold;
    if (dfR.blend > 0.02) {
      computeBoxCorners(dfR.cx, dfR.cy, dfR.ux, dfR.uy, dfR.vx, dfR.vy, dfR.uNeg, dfR.uPos, dfR.vNeg, dfR.vPos, _dfCorners);
      var is1DR = (dfR.active ? dfR.mode : dfR.lastMode) === '1D';
      ctx.globalAlpha = U.clamp(dfR.blend, 0, 1);
      ctx.beginPath();
      ctx.rect(rx + pad, ry + pad, inner, inner);
      ctx.moveTo(rx + pad + _dfCorners[0].x * sx, ry + pad + _dfCorners[0].y * sy);
      ctx.lineTo(rx + pad + _dfCorners[1].x * sx, ry + pad + _dfCorners[1].y * sy);
      ctx.lineTo(rx + pad + _dfCorners[2].x * sx, ry + pad + _dfCorners[2].y * sy);
      ctx.lineTo(rx + pad + _dfCorners[3].x * sx, ry + pad + _dfCorners[3].y * sy);
      ctx.closePath();
      ctx.fillStyle = is1DR ? 'rgba(26, 8, 22, 0.78)' : 'rgba(12, 22, 42, 0.68)';
      ctx.fill('evenodd');

      ctx.strokeStyle = is1DR ? '#ff1e3c' : '#38bdf8';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(rx + pad + _dfCorners[0].x * sx, ry + pad + _dfCorners[0].y * sy);
      ctx.lineTo(rx + pad + _dfCorners[1].x * sx, ry + pad + _dfCorners[1].y * sy);
      ctx.lineTo(rx + pad + _dfCorners[2].x * sx, ry + pad + _dfCorners[2].y * sy);
      ctx.lineTo(rx + pad + _dfCorners[3].x * sx, ry + pad + _dfCorners[3].y * sy);
      ctx.closePath();
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // 下一节点预警目标区
    if (st.warnNode >= 1 && st.warnNode <= 4) {
      getNodeTargets(st.warnNode, _tmpTgt);
      computeQuadCorners(_tmpTgt.uNeg, _tmpTgt.uPos, _tmpTgt.vNeg, _tmpTgt.vPos, _nxtCorners);
      var pR = 0.5 + Math.sin(st.clock * 9) * 0.5;
      ctx.beginPath();
      ctx.moveTo(rx + pad + _curCorners[0].x * sx, ry + pad + _curCorners[0].y * sy);
      ctx.lineTo(rx + pad + _curCorners[1].x * sx, ry + pad + _curCorners[1].y * sy);
      ctx.lineTo(rx + pad + _curCorners[2].x * sx, ry + pad + _curCorners[2].y * sy);
      ctx.lineTo(rx + pad + _curCorners[3].x * sx, ry + pad + _curCorners[3].y * sy);
      ctx.closePath();
      ctx.moveTo(rx + pad + _nxtCorners[0].x * sx, ry + pad + _nxtCorners[0].y * sy);
      ctx.lineTo(rx + pad + _nxtCorners[1].x * sx, ry + pad + _nxtCorners[1].y * sy);
      ctx.lineTo(rx + pad + _nxtCorners[2].x * sx, ry + pad + _nxtCorners[2].y * sy);
      ctx.lineTo(rx + pad + _nxtCorners[3].x * sx, ry + pad + _nxtCorners[3].y * sy);
      ctx.closePath();
      ctx.fillStyle = 'rgba(225, 29, 72, ' + (0.16 + pR * 0.16).toFixed(3) + ')';
      ctx.fill('evenodd');

      ctx.strokeStyle = 'rgba(225, 29, 72, 0.85)';
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 2]);
      ctx.beginPath();
      ctx.moveTo(rx + pad + _nxtCorners[0].x * sx, ry + pad + _nxtCorners[0].y * sy);
      ctx.lineTo(rx + pad + _nxtCorners[1].x * sx, ry + pad + _nxtCorners[1].y * sy);
      ctx.lineTo(rx + pad + _nxtCorners[2].x * sx, ry + pad + _nxtCorners[2].y * sy);
      ctx.lineTo(rx + pad + _nxtCorners[3].x * sx, ry + pad + _nxtCorners[3].y * sy);
      ctx.closePath();
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // 终焉奇点十字星标
    var ax = rx + pad + st.cx * sx;
    var ay = ry + pad + st.cy * sy;
    ctx.strokeStyle = 'rgba(16, 185, 129, 0.85)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(ax - 3.5, ay); ctx.lineTo(ax + 3.5, ay);
    ctx.moveTo(ax, ay - 3.5); ctx.lineTo(ax, ay + 3.5);
    ctx.stroke();
    ctx.restore();
  }

  function getHudLabel() {
    if (!st.active) return '抢宝期 · 移动控时';
    if (st.crushing) return '☠ 零维压碎中';
    if (st.dimFold.active) {
      if (st.dimFold.mode === '1D') return '⚡ 1D斗牛坍缩 · 回3D停止';
      if (st.dimFold.mode === '2D') return '⚡ 2D全图坍缩 · 回3D停止';
    }
    if (st.warnNode === 1) return '⚠ ' + Math.ceil(st.warnRemain) + 's 斩面 [' + st.dirLabel1 + ']';
    if (st.warnNode === 2) return '⚠ ' + Math.ceil(st.warnRemain) + 's 面→线 [' + st.dirLabel2 + ']';
    if (st.warnNode === 3) return '⚠ ' + Math.ceil(st.warnRemain) + 's 线→点 [' + st.dirLabel3 + ']';
    if (st.warnNode === 4) return '⚠ ' + Math.ceil(st.warnRemain) + 's 奇点归零';
    if (st.phase === 0) return '面 · PLANE';
    if (st.phase === 1) return '折面 · ' + st.dirLabel1;
    if (st.phase === 2) return '线 · LINE [' + st.dirLabel2 + ']';
    if (st.phase === 3) return '点 · POINT [撤离!]';
    return '☠ 归零压碎 · 速撤!';
  }

  function getSpawnPointInSafe(minDistFromPlayer, maxDistFromPlayer) {
    var w = G.CFG.world;
    var p = G.game && G.game.player;
    var px = p ? p.x : st.cx;
    var py = p ? p.y : st.cy;
    var minD = minDistFromPlayer || 360;
    var maxD = maxDistFromPlayer || 760;
    // 处于主动 2D 折叠坍缩时，新波次优先在当前 2D 横版通道内刷出，确保 2D 作战高能且不空转
    if (st.dimFold.active && st.dimFold.mode === '2D') {
      var ay = st.dimFold.cy;
      var b2 = get2DXBounds(ay);
      var xLo = b2.valid ? Math.max(56, b2.minX + 36) : 56;
      var xHi = b2.valid ? Math.min(w.width - 56, b2.maxX - 36) : (w.width - 56);
      if (xHi - xLo >= 140) {
        for (var a2 = 0; a2 < 16; a2++) {
          var side = Math.random() < 0.5 ? 1 : -1;
          var sx2 = U.clamp(px + side * (minD + Math.random() * Math.max(80, maxD - minD)), xLo, xHi);
          var sy2 = U.clamp(ay + (Math.random() - 0.5) * 160, 56, w.height - 56);
          if (Math.abs(sx2 - px) >= 220) {
            _tmpPt.x = sx2; _tmpPt.y = sy2;
            return _tmpPt;
          }
        }
      }
    }
    var loU = Math.max(-OPEN_HALF, st.uNeg + 36);
    var hiU = Math.min(OPEN_HALF, st.uPos - 36);
    var loV = Math.max(-OPEN_HALF, st.vNeg + 36);
    var hiV = Math.min(OPEN_HALF, st.vPos - 36);
    for (var attempt = 0; attempt < 24; attempt++) {
      var ru = loU + Math.random() * Math.max(10, hiU - loU);
      var rv = loV + Math.random() * Math.max(10, hiV - loV);
      var wx = st.cx + ru * st.ux + rv * st.vx;
      var wy = st.cy + ru * st.uy + rv * st.vy;
      if (wx < 48 || wx > w.width - 48 || wy < 48 || wy > w.height - 48) continue;
      var d = Math.hypot(wx - px, wy - py);
      if (d >= minD && d <= maxD) {
        _tmpPt.x = wx; _tmpPt.y = wy;
        return _tmpPt;
      }
    }
    // 兜底：点阶段或空间极窄时在活区边缘找离玩家最远的角点
    var bestX = st.cx, bestY = st.cy, bestD = -1;
    computeQuadCorners(loU, hiU, loV, hiV, _curCorners);
    for (var ci = 0; ci < 4; ci++) {
      var cxp = U.clamp(_curCorners[ci].x, 48, w.width - 48);
      var cyp = U.clamp(_curCorners[ci].y, 48, w.height - 48);
      var cd = Math.hypot(cxp - px, cyp - py);
      if (cd > bestD) { bestD = cd; bestX = cxp; bestY = cyp; }
    }
    _tmpPt.x = bestX; _tmpPt.y = bestY;
    return _tmpPt;
  }

  G.DimCollapse = {
    reset: reset,
    update: update,
    syncDimFold: syncDimFold,
    drawGround: drawGround,
    drawWorld: drawWorld,
    drawScreenOverlay: drawScreenOverlay,
    drawOnRadar: drawOnRadar,
    clampToSafe: clampToSafe,
    getDistOutside: getDistOutside,
    get2DXBounds: get2DXBounds,
    getSpawnPointInSafe: getSpawnPointInSafe,
    getHudLabel: getHudLabel,
    isActive: function () { return !!st.active; },
    isCrushing: function () { return !!st.crushing; },
    isPlayerOutside: function () { return !!st.playerOutside; },
    isWarning: function () { return st.warnNode >= 1; },
    isDoublePhase: function () { return !!st.doubleTriggered; },
    isDimFoldActive: function () { return !!st.dimFold.active; },
    hasBannerVisible: function () { return st.bannerTimer > 0 && !!st.bannerTitle; },
    getDimFoldMode: function () { return st.dimFold.active ? st.dimFold.mode : '3D'; },
    // 评审速览专用：一键推进坍缩阶段（面 → 折 → 线 → 点 → 最后15s归零）
    advancePhaseForReview: function () {
      if (!st.active || G.state !== 'PLAYING' || st.crushing) return 0;
      var next = Math.min(4, st.phase + 1);
      if (st.phase >= 4) {
        st.elapsed = Math.max(st.elapsed, st.duration - 4);
        return 4;
      }
      st.elapsed = NODE_TIMES[next] + 0.1;
      st.warnNode = -1;
      st.warnRemain = 0;
      enterNode(next);
      return next;
    },
    getPhase: function () { return st.phase; },
    getElapsed: function () { return st.elapsed; },
    getDuration: function () { return st.duration; },
    getRemaining: function () { return Math.max(0, st.duration - st.elapsed); },
    getProgress: function () { return U.clamp(st.elapsed / Math.max(1, st.duration), 0, 1); },
    getTheta: function () { return st.theta; },
    getAnchor: function () { _tmpPt.x = st.cx; _tmpPt.y = st.cy; return _tmpPt; }
  };
})();
