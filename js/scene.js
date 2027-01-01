(function () {
  var G = (window.G = window.G || {});

  // 严格遵守 ES5 与零 shadowBlur / 零 performance.now() / 零 setTimeout 规范
  // 仅在运行时惰性访问 G.game / G.M3，解析阶段仅读取 G.CFG / G.Util

  var INK = '#070a12';
  var CHUNK_SIZE = 720; // 2160 / 720 = 3, 720 / 80 = 9
  var TILE_SIZE = 80;
  var GRID_COLS = 3;
  var GRID_ROWS = 3;
  var DUST_COUNT = 34;
  var ROW_LABELS = ['A', 'B', 'C'];

  var chunkCache = {};
  var darkChunkCache = {};
  var activeDarkTheme = 'cyber';
  var STAIN_SCALE = 1.0;
  var STAIN_SIZE = Math.round(CHUNK_SIZE * STAIN_SCALE); // 720x720 1:1 全清晰像素遮罩（零糊边）
  var CHUNK_COUNT = GRID_COLS * GRID_ROWS;
  var stainMasks = [];
  var stainCtxs = [];
  var rimLayers = [];
  var rimCtxs = [];
  var composedChunks = [];
  var composedCtxs = [];
  var chunkHasStain = [];
  var chunkDirty = [];
  for (var _ci = 0; _ci < CHUNK_COUNT; _ci++) {
    stainMasks.push(null);
    stainCtxs.push(null);
    rimLayers.push(null);
    rimCtxs.push(null);
    composedChunks.push(null);
    composedCtxs.push(null);
    chunkHasStain.push(false);
    chunkDirty.push(false);
  }
  var scratchChunk = null;
  var scratchCtx = null;

  // 创建强制软件内存后端（willReadFrequently:true）的离屏画布：
  // 彻底规避 Windows Edge/Chrome 集显上多块 720×720 离屏 Canvas 触发 ANGLE/Skia 显存池复用花屏/跨标签串色 Bug！
  function createSafeOffscreen(w, h) {
    var cvs = document.createElement('canvas');
    cvs.width = w;
    cvs.height = h;
    var c = null;
    try {
      c = cvs.getContext('2d', { willReadFrequently: true });
    } catch (e) {}
    if (!c) c = cvs.getContext('2d');
    if (c) {
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.globalCompositeOperation = 'source-over';
      c.globalAlpha = 1;
      c.clearRect(0, 0, w, h);
    }
    return { canvas: cvs, ctx: c };
  }

  // 极细锐利弹道/冲刺空间切痕池（零 GC 固定槽位，短尾丝带自动收尾愈合，杜绝满屏蛛网凌乱）
  var MAX_SLASHES = 72;
  var slashPool = [];
  var slashCursor = 0;
  var activeSlashCount = 0;
  for (var _si = 0; _si < MAX_SLASHES; _si++) {
    slashPool.push({
      active: false,
      tag: 0,
      x0: 0, y0: 0,
      x1: 0, y1: 0,
      ux: 1, uy: 0,
      w: 2.0,
      life: 0,
      maxLife: 0.65,
      rim: 'rgba(14, 165, 233, 0.34)'
    });
  }

  // ==================== 跨维联动数据：3D 永久疤痕索引 / 2D 天幕裂洞与刀痕 / 1D 声波与剖屏 ====================
  var permanentScars = [];
  var SCAR_CAP = 220;

  var skyCraters = [];
  var SKY_CRATER_CAP = 42;
  var MAX_SKY_SLITS = 44;
  var skySlitPool = [];
  var skySlitCursor = 0;
  var activeSkySlitCount = 0;
  for (var _k2 = 0; _k2 < MAX_SKY_SLITS; _k2++) {
    skySlitPool.push({
      active: false, tag: 0,
      x0: 0, z0: 0, x1: 0, z1: 0,
      ux: 1, uz: 0, w: 3.0,
      life: 0, maxLife: 2.5,
      rim: 'rgba(56, 189, 248, 0.55)'
    });
  }

  var MAX_1D_WAVES = 16;
  var railWaves = [];
  var railWaveCursor = 0;
  for (var _k1 = 0; _k1 < MAX_1D_WAVES; _k1++) {
    railWaves.push({ active: false, s: 0, amp: 0, life: 0, maxLife: 0.36 });
  }
  var splitFlash = {
    active: false,
    kind: 'finish',
    timer: 0,
    maxTimer: 0.34,
    angle: 0,
    railBoost: 0
  };
  var vignetteCanvas = null;
  var vignetteW = 0;
  var vignetteH = 0;
  var animTime = 0;
  var dust = [];
  var dustSeeded = false;
  var decals = [];
  var DECAL_CAP = 48;

  function getBiome(cx, cy) {
    if (cx === 1 && cy === 1) return 'hub';
    if (cx === 0 && cy === 0) return 'cryo';
    if (cx === 2 && cy === 2) return 'xeno';
    if (cx === 2 && cy === 0) return 'blast';
    if (cx === 0 && cy === 2) return 'cargo';
    return 'corridor';
  }

  // ==================== 确定性哈希与 PRNG（跨分块无缝一致） ====================
  function hash2(x, y, salt) {
    var h = (x * 374761393 + y * 668265263 + (salt || 0) * 1442695041) | 0;
    h = Math.imul ? Math.imul(h ^ (h >>> 13), 1274126177) : (((h ^ (h >>> 13)) * 1274126177) | 0);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  function makeRng(seed) {
    var s = (seed | 0) || 1337;
    return function () {
      s = (s + 0x6d2b79f5) | 0;
      var t = Math.imul ? Math.imul(s ^ (s >>> 15), 1 | s) : (((s ^ (s >>> 15)) * (1 | s)) | 0);
      t = (t + (Math.imul ? Math.imul(t ^ (t >>> 7), 61 | t) : (((t ^ (t >>> 7)) * (61 | t)) | 0))) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function clamp(v, min, max) {
    return v < min ? min : v > max ? max : v;
  }

  function drawPoly(ctx, pts) {
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (var i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.closePath();
  }

  function regularPolyPts(cx, cy, r, sides, rot) {
    var pts = [];
    for (var i = 0; i < sides; i++) {
      var a = (rot || 0) + (Math.PI * 2 * i) / sides;
      pts.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
    }
    return pts;
  }

  // ==================== 离屏地砖细节绘制（严格压暗明度 8%-18%，按象限分微生态） ====================
  function drawTileBase(ctx, lx, ly, tx, ty, worldW, worldH, biome) {
    var wx = tx * TILE_SIZE;
    var wy = ty * TILE_SIZE;
    var cx = worldW * 0.5;
    var cy = worldH * 0.5;
    var inHorizRoad = Math.abs(wy + TILE_SIZE * 0.5 - cy) <= 130;
    var inVertRoad = Math.abs(wx + TILE_SIZE * 0.5 - cx) <= 130;
    var isRoad = inHorizRoad || inVertRoad;
    var r = hash2(tx, ty, 11);

    // A+B 颠覆重绘：暖象牙白玉雕塑殿堂地砖（告别旧冷灰蓝办公砖，全面转向高定白玉美术馆 + 漫画硬墨美学）
    var baseColor;
    if (isRoad) {
      baseColor = r < 0.35 ? '#ede6d8' : r < 0.72 ? '#f1eadc' : '#e8e0d0';
    } else if (biome === 'cryo') {
      baseColor = r < 0.35 ? '#f5f2eb' : r < 0.72 ? '#f0ede5' : '#f8f5ef';
    } else if (biome === 'xeno') {
      baseColor = r < 0.35 ? '#f6f1ea' : r < 0.72 ? '#f1ebe2' : '#f9f5ef';
    } else if (biome === 'blast') {
      baseColor = r < 0.35 ? '#f7f1e8' : r < 0.72 ? '#f2ebe0' : '#faf5ee';
    } else if (biome === 'cargo') {
      baseColor = r < 0.35 ? '#f5efe4' : r < 0.72 ? '#efe8db' : '#f8f3ea';
    } else {
      baseColor = r < 0.3 ? '#f6f2ea' : r < 0.65 ? '#f9f6f0' : r < 0.9 ? '#f1ece2' : '#fcf9f3';
    }

    ctx.fillStyle = baseColor;
    ctx.fillRect(lx, ly, TILE_SIZE, TILE_SIZE);

    // 极简大尺度白玉石板接缝（每 3 块 = 240px 形成粗建筑拼缝，其余仅留极浅石纹）
    ctx.strokeStyle = 'rgba(15, 20, 34, 0.045)';
    ctx.lineWidth = 1.0;
    ctx.strokeRect(lx + 0.5, ly + 0.5, TILE_SIZE - 1, TILE_SIZE - 1);
    if (tx % 3 === 0) {
      ctx.fillStyle = 'rgba(15, 20, 34, 0.14)';
      ctx.fillRect(lx, ly, 1.5, TILE_SIZE);
    }
    if (ty % 3 === 0) {
      ctx.fillStyle = 'rgba(15, 20, 34, 0.14)';
      ctx.fillRect(lx, ly, TILE_SIZE, 1.5);
    }

    // 主干道升级为「黑墨描边 × 熔金金缮双轨大道」
    if (isRoad) {
      if (inVertRoad && !inHorizRoad && Math.abs(wx + TILE_SIZE * 0.5 - cx) < 42) {
        ctx.fillStyle = '#0b0f1a';
        ctx.fillRect(lx + TILE_SIZE * 0.5 - 5, ly, 10, TILE_SIZE);
        ctx.fillStyle = '#e5ae3c';
        ctx.fillRect(lx + TILE_SIZE * 0.5 - 2.5, ly, 5, TILE_SIZE);
        if (ty % 2 === 0) {
          ctx.fillStyle = '#ff2a4b';
          ctx.fillRect(lx + TILE_SIZE * 0.5 - 2.5, ly + 26, 5, 28);
        }
      } else if (inHorizRoad && !inVertRoad && Math.abs(wy + TILE_SIZE * 0.5 - cy) < 42) {
        ctx.fillStyle = '#0b0f1a';
        ctx.fillRect(lx, ly + TILE_SIZE * 0.5 - 5, TILE_SIZE, 10);
        ctx.fillStyle = '#e5ae3c';
        ctx.fillRect(lx, ly + TILE_SIZE * 0.5 - 2.5, TILE_SIZE, 5);
        if (tx % 2 === 0) {
          ctx.fillStyle = '#ff2a4b';
          ctx.fillRect(lx + 26, ly + TILE_SIZE * 0.5 - 2.5, 28, 5);
        }
      }

      if (inVertRoad && !inHorizRoad) {
        if (wx + TILE_SIZE * 0.5 < cx - 80) {
          ctx.fillStyle = '#0b0f1a';
          ctx.fillRect(lx + 2, ly, 4, TILE_SIZE);
          ctx.fillStyle = '#d49b2a';
          ctx.fillRect(lx + 8, ly + 10, 2.5, 60);
        } else if (wx + TILE_SIZE * 0.5 > cx + 80) {
          ctx.fillStyle = '#0b0f1a';
          ctx.fillRect(lx + TILE_SIZE - 6, ly, 4, TILE_SIZE);
          ctx.fillStyle = '#d49b2a';
          ctx.fillRect(lx + TILE_SIZE - 10.5, ly + 10, 2.5, 60);
        }
      } else if (inHorizRoad && !inVertRoad) {
        if (wy + TILE_SIZE * 0.5 < cy - 80) {
          ctx.fillStyle = '#0b0f1a';
          ctx.fillRect(lx, ly + 2, TILE_SIZE, 4);
          ctx.fillStyle = '#d49b2a';
          ctx.fillRect(lx + 10, ly + 8, 60, 2.5);
        } else if (wy + TILE_SIZE * 0.5 > cy + 80) {
          ctx.fillStyle = '#0b0f1a';
          ctx.fillRect(lx, ly + TILE_SIZE - 6, TILE_SIZE, 4);
          ctx.fillStyle = '#d49b2a';
          ctx.fillRect(lx + 10, ly + TILE_SIZE - 10.5, 60, 2.5);
        }
      }
    }

    // 3x3 建筑大板交点：熔金+硬墨精密十字标
    if (tx % 3 === 0 && ty % 3 === 0) {
      ctx.fillStyle = '#0b0f1a';
      ctx.fillRect(lx - 1, ly - 1, 10, 2.4);
      ctx.fillRect(lx - 1, ly - 1, 2.4, 10);
      ctx.fillStyle = '#d49b2a';
      ctx.fillRect(lx + 1, ly + 1, 4, 4);
    }

    // 随机金缮细裂纹（白玉地砖自带高定金箔镶嵌线，辨识度极强！）
    var vCrack = hash2(tx, ty, 53);
    if (vCrack > 0.87 && !isRoad) {
      ctx.strokeStyle = 'rgba(212, 155, 42, 0.52)';
      ctx.lineWidth = 1.6;
      var sx = lx + 12 + hash2(tx, ty, 23) * 44;
      var sy = ly + 14 + r * 36;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + (vCrack > 0.93 ? 22 : -18), sy + 14);
      ctx.lineTo(sx + (vCrack > 0.93 ? 34 : -26), sy + 28);
      ctx.stroke();
    }
  }

  function drawAlienGlyph(ctx, x, y, r, seed) {
    var rng = makeRng(seed);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rng() * Math.PI * 2);
    ctx.strokeStyle = 'rgba(72, 184, 212, 0.075)';
    ctx.lineWidth = 2;

    // 外圈断弧
    ctx.beginPath();
    ctx.arc(0, 0, r, 0.2, Math.PI * 0.92);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, r, Math.PI * 1.15, Math.PI * 1.88);
    ctx.stroke();

    // 内层遗迹几何印记
    var sides = rng() < 0.5 ? 6 : 4;
    var pts = regularPolyPts(0, 0, r * 0.62, sides, Math.PI / sides);
    drawPoly(ctx, pts);
    ctx.strokeStyle = 'rgba(72, 184, 212, 0.065)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = 'rgba(72, 198, 224, 0.065)';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.14, 0, Math.PI * 2);
    ctx.fill();

    // 放射刻线
    for (var i = 0; i < 3; i++) {
      var a = (Math.PI * 2 * i) / 3;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * r * 0.64, Math.sin(a) * r * 0.64);
      ctx.lineTo(Math.cos(a) * r * 0.96, Math.sin(a) * r * 0.96);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawCrater(ctx, x, y, r, rng) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = 'rgba(15, 23, 38, 0.08)';
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.1, r * 0.88, rng() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#d7dfe9';
    ctx.beginPath();
    ctx.ellipse(0, 1, r * 0.65, r * 0.52, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(15, 23, 38, 0.14)';
    ctx.lineWidth = 1.2;
    for (var i = 0; i < 4; i++) {
      var a = (Math.PI * 2 * i) / 4 + rng() * 0.5;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * r * 0.55, Math.sin(a) * r * 0.45);
      ctx.lineTo(Math.cos(a) * r * 1.25, Math.sin(a) * r * 1.05);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 低矮建筑管道（极简白灰硬描边）
  function drawLowPipe(ctx, x, y, len, angle) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    var h = 10;
    ctx.fillStyle = 'rgba(15, 23, 38, 0.12)';
    ctx.fillRect(-len * 0.5 + 2, -h * 0.5 + 4, len, h);
    ctx.fillStyle = '#d4dce7';
    ctx.fillRect(-len * 0.5, -h * 0.5, len, h);
    ctx.fillStyle = '#f4f7fb';
    ctx.fillRect(-len * 0.5, -h * 0.5, len, h * 0.44);
    ctx.strokeStyle = 'rgba(15, 23, 38, 0.35)';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(-len * 0.5, -h * 0.5, len, h);
    ctx.fillStyle = '#b9c4d4';
    ctx.fillRect(-len * 0.25 - 3, -h * 0.5 - 2, 6, h + 4);
    ctx.strokeRect(-len * 0.25 - 3, -h * 0.5 - 2, 6, h + 4);
    ctx.fillRect(len * 0.25 - 3, -h * 0.5 - 2, 6, h + 4);
    ctx.strokeRect(len * 0.25 - 3, -h * 0.5 - 2, 6, h + 4);

    // 微弱冷却液指示条
    ctx.fillStyle = 'rgba(46, 200, 224, 0.22)';
    ctx.fillRect(-len * 0.16, -1.5, len * 0.32, 3);
    ctx.restore();
  }

  // 低矮断碑碎片（纯白色彩剥夺层：素白石块）
  function drawFallenSlab(ctx, x, y, w, h, angle) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.fillStyle = 'rgba(24, 34, 52, 0.10)';
    ctx.fillRect(-w * 0.5 + 2, -h * 0.5 + 4, w, h);

    ctx.fillStyle = '#dde4ee';
    ctx.fillRect(-w * 0.5, -h * 0.5, w, h);
    ctx.fillStyle = '#f2f6fb';
    ctx.fillRect(-w * 0.5 + 2, -h * 0.5 + 2, w - 4, h * 0.42);
    ctx.strokeStyle = 'rgba(24, 34, 52, 0.22)';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(-w * 0.5, -h * 0.5, w, h);
    ctx.restore();
  }

  // 中央收容枢纽：颠覆重绘为「黑曜石 × 熔金日晷星盘圣坛」（一进游戏第一帧的绝对视觉地标！）
  function drawCenterHub(ctx, cx, cy) {
    ctx.save();
    ctx.translate(cx, cy);

    // 1. 45° 巨构日晷偏影（漫画硬黑偏移影 + 网点裙边）
    var shadowOct = regularPolyPts(10, 10, 244, 8, Math.PI / 8);
    drawPoly(ctx, shadowOct);
    ctx.fillStyle = 'rgba(11, 15, 26, 0.16)';
    ctx.fill();

    // 2. 外圈：纯黑曜石硬墨圣坛环（与暖象牙白玉大厅形成强烈雕塑级黑白金反差！）
    var outer = regularPolyPts(0, 0, 240, 8, Math.PI / 8);
    drawPoly(ctx, outer);
    ctx.fillStyle = '#0d111c';
    ctx.fill();
    ctx.strokeStyle = '#e5ae3c';
    ctx.lineWidth = 3.6;
    ctx.stroke();

    // 3. 中圈：象牙白玉内嵌祭坛（带金缮放射刻度）
    var inner = regularPolyPts(0, 0, 200, 8, Math.PI / 8);
    drawPoly(ctx, inner);
    ctx.fillStyle = '#faf6ee';
    ctx.fill();
    ctx.strokeStyle = '#070a12';
    ctx.lineWidth = 3.2;
    ctx.stroke();

    // 4. 24 根日晷放射刻度（四正方为粗红金轴）
    for (var ti = 0; ti < 24; ti++) {
      var ta = (Math.PI * 2 * ti) / 24;
      var isMajor = (ti % 6 === 0);
      var r0 = isMajor ? 116 : 168;
      var r1 = 194;
      ctx.strokeStyle = isMajor ? '#ff2a4b' : (ti % 2 === 0 ? '#d49b2a' : 'rgba(11, 15, 26, 0.28)');
      ctx.lineWidth = isMajor ? 4.5 : 1.8;
      ctx.beginPath();
      ctx.moveTo(Math.cos(ta) * r0, Math.sin(ta) * r0);
      ctx.lineTo(Math.cos(ta) * r1, Math.sin(ta) * r1);
      ctx.stroke();
    }

    // 5. 内层星盘双环 + 中心黑金准星
    ctx.strokeStyle = '#0b0f1a';
    ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.arc(0, 0, 128, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = '#d49b2a';
    ctx.lineWidth = 2.0;
    ctx.beginPath(); ctx.arc(0, 0, 78, 0, Math.PI * 2); ctx.stroke();

    // 漫画印刷网点装饰弧（左下象限，瞬间赋予纵横宇宙手绘版画质感）
    ctx.fillStyle = 'rgba(11, 15, 26, 0.14)';
    for (var dr = 86; dr <= 122; dr += 11) {
      for (var da = Math.PI * 0.58; da <= Math.PI * 0.94; da += 0.11) {
        ctx.beginPath();
        ctx.arc(Math.cos(da) * dr, Math.sin(da) * dr, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 中心黑曜石红芯标靶
    ctx.fillStyle = '#0b0f1a';
    ctx.beginPath(); ctx.arc(0, 0, 14, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#e5ae3c'; ctx.lineWidth = 2.4; ctx.stroke();
    ctx.fillStyle = '#ff2a4b';
    ctx.beginPath(); ctx.arc(0, 0, 5, 0, Math.PI * 2); ctx.fill();

    // 超大先锋杂志感排版地标文字
    ctx.fillStyle = '#0b0f1a';
    ctx.font = 'italic 900 16px "Bahnschrift", "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('ZERO TIME // 00', 0, 156);
    ctx.fillStyle = '#e11d48';
    ctx.font = 'italic 900 11.5px "Bahnschrift", "Segoe UI", sans-serif';
    ctx.fillText('MOVE = TIME  ·  BREAK THE DIMENSION', 0, -144);
    ctx.restore();
  }

  // 分块边缘的黑曜石 × 熔金 × 猩红漫画警戒边界
  function drawHazardStrips(ctx, cx, cy, worldW, worldH) {
    var strip = 26;
    var ox = cx * CHUNK_SIZE;
    var oy = cy * CHUNK_SIZE;
    var drawBar = function (bx, by, bw, bh) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(bx, by, bw, bh);
      ctx.clip();
      ctx.fillStyle = '#0b0f1a';
      ctx.fillRect(bx, by, bw, bh);
      var step = 30;
      for (var i = -bh; i < bw + bh; i += step) {
        ctx.fillStyle = (Math.floor(i / step) % 2 === 0) ? '#e5ae3c' : '#ff2a4b';
        ctx.beginPath();
        ctx.moveTo(bx + i, by + bh);
        ctx.lineTo(bx + i + 13, by + bh);
        ctx.lineTo(bx + i + 13 + bh, by);
        ctx.lineTo(bx + i + bh, by);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    };

    if (oy === 0) drawBar(0, 0, CHUNK_SIZE, strip);
    if (oy + CHUNK_SIZE >= worldH) drawBar(0, CHUNK_SIZE - strip, CHUNK_SIZE, strip);
    if (ox === 0) drawBar(0, 0, strip, CHUNK_SIZE);
    if (ox + CHUNK_SIZE >= worldW) drawBar(CHUNK_SIZE - strip, 0, strip, CHUNK_SIZE);
  }

  function drawBiomeFeature(ctx, biome, rng) {
    if (biome === 'cryo') {
      var cx = 140 + rng() * (CHUNK_SIZE - 280);
      var cy = 140 + rng() * (CHUNK_SIZE - 280);
      ctx.save(); ctx.translate(cx, cy);
      ctx.fillStyle = 'rgba(46, 200, 224, 0.045)';
      ctx.beginPath(); ctx.arc(0, 0, 56, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(78, 242, 255, 0.075)'; ctx.lineWidth = 2;
      ctx.strokeRect(-34, -22, 68, 44);
      ctx.fillStyle = '#1b222e'; ctx.fillRect(-28, -16, 56, 32);
      ctx.fillStyle = 'rgba(78, 242, 255, 0.075)';
      for (var i = 0; i < 4; i++) ctx.fillRect(-22, -11 + i * 7, 44, 3);
      ctx.restore();
    } else if (biome === 'xeno') {
      var xx = 140 + rng() * (CHUNK_SIZE - 280);
      var xy = 140 + rng() * (CHUNK_SIZE - 280);
      ctx.save(); ctx.translate(xx, xy);
      ctx.fillStyle = 'rgba(156, 74, 255, 0.045)';
      ctx.beginPath(); ctx.arc(0, 0, 52, 0, Math.PI * 2); ctx.fill();
      for (var k = 0; k < 3; k++) {
        ctx.save(); ctx.rotate(k * 2.1 + rng() * 0.4);
        ctx.fillStyle = '#252136'; ctx.strokeStyle = 'rgba(10, 13, 18, 0.08)'; ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.moveTo(0, -24); ctx.lineTo(10, -4); ctx.lineTo(0, 14); ctx.lineTo(-10, -4); ctx.closePath();
        ctx.fill(); ctx.stroke();
        ctx.fillStyle = 'rgba(196, 107, 255, 0.075)';
        ctx.beginPath(); ctx.moveTo(0, -20); ctx.lineTo(5, -4); ctx.lineTo(0, 6); ctx.closePath(); ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    } else if (biome === 'blast') {
      var bx = 140 + rng() * (CHUNK_SIZE - 280);
      var by = 140 + rng() * (CHUNK_SIZE - 280);
      drawCrater(ctx, bx, by, 34, rng);
      ctx.save(); ctx.translate(bx + 26, by - 14); ctx.rotate(0.55);
      ctx.fillStyle = '#25232e'; ctx.strokeStyle = 'rgba(10, 13, 18, 0.08)'; ctx.lineWidth = 1.6;
      ctx.fillRect(-34, -5, 68, 10); ctx.strokeRect(-34, -5, 68, 10);
      ctx.restore();
    } else if (biome === 'cargo') {
      var gx = 150 + rng() * (CHUNK_SIZE - 300);
      var gy = 150 + rng() * (CHUNK_SIZE - 300);
      ctx.save(); ctx.translate(gx, gy);
      ctx.strokeStyle = 'rgba(206, 152, 54, 0.075)'; ctx.lineWidth = 2;
      ctx.strokeRect(-54, -32, 108, 64);
      ctx.fillStyle = 'rgba(206, 152, 54, 0.065)';
      ctx.fillRect(-50, -28, 22, 5); ctx.fillRect(28, 23, 22, 5);
      ctx.restore();
    }
  }

  function bakeChunk(cx, cy) {
    var w = G.CFG.world;
    var safe = createSafeOffscreen(CHUNK_SIZE, CHUNK_SIZE);
    var cvs = safe.canvas;
    var ctx = safe.ctx;
    ctx.fillStyle = '#f2f5fa';
    ctx.fillRect(0, 0, CHUNK_SIZE, CHUNK_SIZE);

    var ox = cx * CHUNK_SIZE;
    var oy = cy * CHUNK_SIZE;
    var tx0 = Math.floor(ox / TILE_SIZE);
    var ty0 = Math.floor(oy / TILE_SIZE);
    var count = CHUNK_SIZE / TILE_SIZE; // 9
    var biome = getBiome(cx, cy);

    for (var dy = 0; dy < count; dy++) {
      for (var dx = 0; dx < count; dx++) {
        drawTileBase(ctx, dx * TILE_SIZE, dy * TILE_SIZE, tx0 + dx, ty0 + dy, w.width, w.height, biome);
      }
    }

    // 扇区专属叙事装饰
    var isCenter = (cx === 1 && cy === 1);
    var rng = makeRng(cx * 97 + cy * 313 + 7);

    // 扇区极简建筑编号水印 + 蜘蛛侠纵横宇宙式「大尺度斜切漫画网点建筑巨影」！
    var sectorLabel = 'SEC-' + ROW_LABELS[cy] + (cx + 1);
    ctx.save();
    // 1. 斜切 35° 建筑采光巨影（冷蓝灰阴影面 + 清晰可见的漫画 Ben-Day 网点）
    ctx.beginPath();
    ctx.moveTo(0, CHUNK_SIZE * 0.62);
    ctx.lineTo(CHUNK_SIZE * 0.56, 0);
    ctx.lineTo(CHUNK_SIZE * 0.88, 0);
    ctx.lineTo(CHUNK_SIZE * 0.24, CHUNK_SIZE);
    ctx.lineTo(0, CHUNK_SIZE);
    ctx.closePath();
    ctx.fillStyle = 'rgba(24, 34, 58, 0.065)';
    ctx.fill();
    ctx.save();
    ctx.clip();
    ctx.fillStyle = 'rgba(15, 22, 40, 0.11)';
    for (var sy = 10; sy < CHUNK_SIZE; sy += 22) {
      for (var sx = ((sy / 22) % 2) * 11; sx < CHUNK_SIZE; sx += 22) {
        ctx.beginPath();
        ctx.arc(sx, sy, 2.3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();

    // 2. 杂志感大字号斜体扇区徽标 + 黑金下划线
    ctx.fillStyle = 'rgba(11, 15, 26, 0.14)';
    ctx.font = 'italic 900 44px "Bahnschrift", "Segoe UI", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(sectorLabel, 30, CHUNK_SIZE - 42);
    ctx.fillStyle = '#0b0f1a';
    ctx.fillRect(32, CHUNK_SIZE - 32, 92, 4);
    ctx.fillStyle = '#e5ae3c';
    ctx.fillRect(124, CHUNK_SIZE - 32, 44, 4);
    ctx.restore();

    if (isCenter) {
      drawCenterHub(ctx, CHUNK_SIZE * 0.5, CHUNK_SIZE * 0.5);
    } else {
      // 纯白色彩剥夺层保持素净建筑石板；彩色暗影微生态隐藏在下方旧画风层中，染黑后才显露
      // 爆坑焦痕（每块 1-2 个，安全内缩 >= 68px）
      var craters = 1 + (rng() > 0.45 ? 1 : 0);
      for (var ci = 0; ci < craters; ci++) {
        var crx = 76 + rng() * (CHUNK_SIZE - 152);
        var cry = 76 + rng() * (CHUNK_SIZE - 152);
        drawCrater(ctx, crx, cry, 16 + rng() * 16, rng);
      }

      // 低矮管道（1-2 段，安全内缩 >= 96px）
      var pipes = 1 + (rng() > 0.5 ? 1 : 0);
      for (var pi = 0; pi < pipes; pi++) {
        var ppx = 104 + rng() * (CHUNK_SIZE - 208);
        var ppy = 104 + rng() * (CHUNK_SIZE - 208);
        var pAng = rng() < 0.5 ? 0 : Math.PI * 0.5;
        if (rng() > 0.65) pAng = Math.PI * 0.25 * (rng() < 0.5 ? 1 : -1);
        drawLowPipe(ctx, ppx, ppy, 56 + rng() * 40, pAng);
      }

      // 断碑碎片（1 块，安全内缩 >= 64px）
      var sx = 72 + rng() * (CHUNK_SIZE - 144);
      var sy = 72 + rng() * (CHUNK_SIZE - 144);
      drawFallenSlab(ctx, sx, sy, 28 + rng() * 20, 16 + rng() * 10, (rng() - 0.5) * 1.4);

      // 扇区角部战术定位十字标 + A+B 建筑天窗斜光带 & 克制美漫印刷网点角饰
      ctx.save();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.24)';
      ctx.beginPath();
      ctx.moveTo(0, 0); ctx.lineTo(240, 0);
      ctx.lineTo(0, 240); ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(15, 23, 42, 0.048)';
      for (var hy = 18; hy <= 126; hy += 18) {
        for (var hx = 18; hx <= 126 - (hy - 18) * 0.6; hx += 18) {
          ctx.beginPath();
          ctx.arc(CHUNK_SIZE - hx, hy, 2.0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.strokeStyle = 'rgba(212, 162, 68, 0.22)';
      ctx.lineWidth = 1.6;
      var corners = [[32, 32], [CHUNK_SIZE - 32, 32], [CHUNK_SIZE - 32, CHUNK_SIZE - 32]];
      for (var ki = 0; ki < corners.length; ki++) {
        var kx = corners[ki][0];
        var ky = corners[ki][1];
        ctx.beginPath();
        ctx.moveTo(kx - 10, ky); ctx.lineTo(kx + 10, ky);
        ctx.moveTo(kx, ky - 10); ctx.lineTo(kx, ky + 10);
        ctx.stroke();
      }
      ctx.restore();
    }

    drawHazardStrips(ctx, cx, cy, w.width, w.height);
    return cvs;
  }

  function getChunk(cx, cy) {
    var key = cx + ',' + cy;
    if (!chunkCache[key]) {
      chunkCache[key] = bakeChunk(cx, cy);
    }
    return chunkCache[key];
  }

  // ==================== 旧暗影科幻地砖（隐藏在纯白色彩剥夺层之下，被弹道与血迹撕开显现） ====================
  function drawDarkTileBase(ctx, lx, ly, tx, ty, worldW, worldH, biome) {
    var wx = tx * TILE_SIZE;
    var wy = ty * TILE_SIZE;
    var cx = worldW * 0.5;
    var cy = worldH * 0.5;
    var inHorizRoad = Math.abs(wy + TILE_SIZE * 0.5 - cy) <= 130;
    var inVertRoad = Math.abs(wx + TILE_SIZE * 0.5 - cx) <= 130;
    var isRoad = inHorizRoad || inVertRoad;
    var r = hash2(tx, ty, 11);

    var baseColor;
    if (isRoad) {
      baseColor = r < 0.35 ? '#182131' : r < 0.72 ? '#1b2537' : '#151d2c';
    } else if (biome === 'cryo') {
      baseColor = r < 0.35 ? '#121c2c' : r < 0.72 ? '#152133' : '#101926';
    } else if (biome === 'xeno') {
      baseColor = r < 0.35 ? '#171528' : r < 0.72 ? '#1c1830' : '#141222';
    } else if (biome === 'blast') {
      baseColor = r < 0.35 ? '#1b1622' : r < 0.72 ? '#201926' : '#17121c';
    } else if (biome === 'cargo') {
      baseColor = r < 0.35 ? '#151c28' : r < 0.72 ? '#18202d' : '#121823';
    } else {
      baseColor = r < 0.3 ? '#141b27' : r < 0.65 ? '#171f2d' : r < 0.9 ? '#192232' : '#121823';
    }

    ctx.fillStyle = baseColor;
    ctx.fillRect(lx, ly, TILE_SIZE, TILE_SIZE);

    var v2 = hash2(tx, ty, 23);
    if (v2 > 0.42) {
      ctx.fillStyle = isRoad ? 'rgba(140, 190, 240, 0.055)' : 'rgba(100, 148, 210, 0.04)';
      ctx.fillRect(lx + 4, ly + 4, TILE_SIZE - 8, 24);
    }

    ctx.strokeStyle = 'rgba(4, 7, 13, 0.58)';
    ctx.lineWidth = 1.4;
    ctx.strokeRect(lx + 0.7, ly + 0.7, TILE_SIZE - 1.4, TILE_SIZE - 1.4);

    ctx.strokeStyle = isRoad ? 'rgba(78, 242, 255, 0.13)' : 'rgba(128, 174, 224, 0.08)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(lx + 2, ly + TILE_SIZE - 3);
    ctx.lineTo(lx + 2, ly + 2);
    ctx.lineTo(lx + TILE_SIZE - 3, ly + 2);
    ctx.stroke();

    if (isRoad) {
      ctx.fillStyle = 'rgba(4, 7, 13, 0.45)';
      ctx.fillRect(lx + 6, ly + 6, 3, 3);
      ctx.fillRect(lx + TILE_SIZE - 9, ly + 6, 3, 3);
      ctx.fillRect(lx + 6, ly + TILE_SIZE - 9, 3, 3);
      ctx.fillRect(lx + TILE_SIZE - 9, ly + TILE_SIZE - 9, 3, 3);

      if (inVertRoad && !inHorizRoad && Math.abs(wx + TILE_SIZE * 0.5 - cx) < 42 && (ty % 2 === 0)) {
        ctx.fillStyle = 'rgba(255, 184, 77, 0.24)';
        ctx.fillRect(lx + TILE_SIZE * 0.5 - 3.5, ly + 18, 7, 44);
      } else if (inHorizRoad && !inVertRoad && Math.abs(wy + TILE_SIZE * 0.5 - cy) < 42 && (tx % 2 === 0)) {
        ctx.fillStyle = 'rgba(255, 184, 77, 0.24)';
        ctx.fillRect(lx + 18, ly + TILE_SIZE * 0.5 - 3.5, 44, 7);
      }

      if (inVertRoad && !inHorizRoad) {
        if (wx + TILE_SIZE * 0.5 < cx - 80) {
          ctx.fillStyle = 'rgba(255, 174, 52, 0.20)';
          ctx.fillRect(lx + 3, ly + 12, 4.5, 24);
          ctx.fillRect(lx + 3, ly + 46, 4.5, 24);
        } else if (wx + TILE_SIZE * 0.5 > cx + 80) {
          ctx.fillStyle = 'rgba(255, 174, 52, 0.20)';
          ctx.fillRect(lx + TILE_SIZE - 7.5, ly + 12, 4.5, 24);
          ctx.fillRect(lx + TILE_SIZE - 7.5, ly + 46, 4.5, 24);
        }
      } else if (inHorizRoad && !inVertRoad) {
        if (wy + TILE_SIZE * 0.5 < cy - 80) {
          ctx.fillStyle = 'rgba(255, 174, 52, 0.20)';
          ctx.fillRect(lx + 12, ly + 3, 24, 4.5);
          ctx.fillRect(lx + 46, ly + 3, 24, 4.5);
        } else if (wy + TILE_SIZE * 0.5 > cy + 80) {
          ctx.fillStyle = 'rgba(255, 174, 52, 0.20)';
          ctx.fillRect(lx + 12, ly + TILE_SIZE - 7.5, 24, 4.5);
          ctx.fillRect(lx + 46, ly + TILE_SIZE - 7.5, 24, 4.5);
        }
      }
    }

    if (tx % 4 === 0 && ty % 4 === 0) {
      ctx.fillStyle = 'rgba(78, 242, 255, 0.22)';
      ctx.fillRect(lx - 1, ly - 1, 10, 2);
      ctx.fillRect(lx - 1, ly - 1, 2, 10);
    }

    var vGrate = hash2(tx, ty, 37);
    if (vGrate > 0.945 && !inHorizRoad && !inVertRoad) {
      ctx.fillStyle = '#0d121b';
      ctx.fillRect(lx + 16, ly + 20, 48, 40);
      ctx.strokeStyle = 'rgba(78, 242, 255, 0.18)';
      ctx.lineWidth = 1.4;
      ctx.strokeRect(lx + 16, ly + 20, 48, 40);
      ctx.fillStyle = '#1f293a';
      for (var gi = 0; gi < 5; gi++) {
        ctx.fillRect(lx + 21, ly + 24 + gi * 7, 38, 3);
      }
    }
  }

  function drawDarkCenterHub(ctx, cx, cy) {
    ctx.save();
    ctx.translate(cx, cy);
    var outer = regularPolyPts(0, 0, 238, 8, Math.PI / 8);
    drawPoly(ctx, outer);
    ctx.fillStyle = '#192233';
    ctx.fill();
    ctx.strokeStyle = 'rgba(78, 242, 255, 0.34)';
    ctx.lineWidth = 2.4;
    ctx.stroke();

    var inner = regularPolyPts(0, 0, 198, 8, Math.PI / 8);
    drawPoly(ctx, inner);
    ctx.fillStyle = '#131a27';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 184, 77, 0.36)';
    ctx.lineWidth = 2.4;
    ctx.stroke();

    for (var i = 0; i < 4; i++) {
      ctx.save();
      ctx.rotate((Math.PI * 0.5) * i);
      ctx.fillStyle = '#0e141f';
      ctx.fillRect(-16, -238, 32, 92);
      ctx.fillStyle = 'rgba(78, 242, 255, 0.36)';
      ctx.fillRect(-2, -232, 4, 82);
      ctx.restore();
    }

    ctx.strokeStyle = 'rgba(78, 242, 255, 0.28)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 122, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 184, 77, 0.24)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, 74, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 184, 77, 0.42)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-26, 0); ctx.lineTo(-10, 0);
    ctx.moveTo(10, 0); ctx.lineTo(26, 0);
    ctx.moveTo(0, -26); ctx.lineTo(0, -10);
    ctx.moveTo(0, 10); ctx.lineTo(0, 26);
    ctx.stroke();

    ctx.fillStyle = 'rgba(78, 242, 255, 0.42)';
    ctx.font = '900 13px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('CONTAINMENT HUB // SEC-C3', 0, 158);
    ctx.fillStyle = 'rgba(255, 184, 77, 0.46)';
    ctx.font = '800 11px "Segoe UI", sans-serif';
    ctx.fillText('ABYSSAL ARCHIVE · RELIC PROTOCOL', 0, -148);
    ctx.restore();
  }

  function bakeDarkChunk(cx, cy) {
    var w = G.CFG.world;
    var safe = createSafeOffscreen(CHUNK_SIZE, CHUNK_SIZE);
    var cvs = safe.canvas;
    var ctx = safe.ctx;
    ctx.fillStyle = '#141b27';
    ctx.fillRect(0, 0, CHUNK_SIZE, CHUNK_SIZE);

    var ox = cx * CHUNK_SIZE;
    var oy = cy * CHUNK_SIZE;
    var tx0 = Math.floor(ox / TILE_SIZE);
    var ty0 = Math.floor(oy / TILE_SIZE);
    var count = CHUNK_SIZE / TILE_SIZE;
    var biome = getBiome(cx, cy);

    for (var dy = 0; dy < count; dy++) {
      for (var dx = 0; dx < count; dx++) {
        drawDarkTileBase(ctx, dx * TILE_SIZE, dy * TILE_SIZE, tx0 + dx, ty0 + dy, w.width, w.height, biome);
      }
    }

    var isCenter = (cx === 1 && cy === 1);
    var rng = makeRng(cx * 97 + cy * 313 + 7);
    var dTheme = (G.RunMeta && G.RunMeta.getThemeDef) ? G.RunMeta.getThemeDef(activeDarkTheme) : null;
    if (dTheme && dTheme.tint) {
      ctx.save();
      ctx.fillStyle = dTheme.tint;
      ctx.fillRect(0, 0, CHUNK_SIZE, CHUNK_SIZE);
      ctx.restore();
    }

    var sectorLabel = 'SEC-' + ROW_LABELS[cy] + (cx + 1);
    ctx.save();
    ctx.fillStyle = (dTheme && dTheme.grid) || 'rgba(78, 242, 255, 0.16)';
    ctx.font = '900 32px "Segoe UI", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(sectorLabel, 34, CHUNK_SIZE - 42);
    ctx.fillStyle = (dTheme && dTheme.accent) || 'rgba(255, 184, 77, 0.34)';
    ctx.fillRect(34, CHUNK_SIZE - 34, 112, 3);
    ctx.restore();

    if (isCenter) {
      drawDarkCenterHub(ctx, CHUNK_SIZE * 0.5, CHUNK_SIZE * 0.5);
    } else {
      drawBiomeFeature(ctx, biome, rng);
      var gx = 128 + rng() * (CHUNK_SIZE - 256);
      var gy = 128 + rng() * (CHUNK_SIZE - 256);
      ctx.save();
      ctx.translate(gx, gy);
      ctx.strokeStyle = 'rgba(78, 242, 255, 0.24)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 48, 0.2, Math.PI * 0.92);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, 48, Math.PI * 1.15, Math.PI * 1.88);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255, 184, 77, 0.20)';
      drawPoly(ctx, regularPolyPts(0, 0, 30, 6, Math.PI / 6));
      ctx.stroke();
      ctx.restore();
    }

    // A+B 极致黑金漆器暗渊底层：深黑曜石漆底 + 高亮度熔金金缮断层 + 品红/青漫画网点星云（与暖象牙白地形成核弹级视觉反差！）
    ctx.save();
    ctx.fillStyle = 'rgba(5, 7, 14, 0.62)';
    ctx.fillRect(0, 0, CHUNK_SIZE, CHUNK_SIZE);
    // 粗细双层熔金金缮大脉络
    ctx.lineCap = 'round';
    for (var vi = 0; vi < 7; vi++) {
      var vx0 = rng() * CHUNK_SIZE;
      var vy0 = rng() * CHUNK_SIZE;
      var ptsV = [{ x: vx0, y: vy0 }];
      for (var seg = 0; seg < 4; seg++) {
        vx0 += (rng() - 0.5) * 210;
        vy0 += (rng() - 0.5) * 210;
        ptsV.push({ x: vx0, y: vy0 });
      }
      ctx.strokeStyle = 'rgba(255, 209, 71, 0.34)';
      ctx.lineWidth = 6.5;
      ctx.beginPath();
      for (var pi2 = 0; pi2 < ptsV.length; pi2++) {
        if (pi2 === 0) ctx.moveTo(ptsV[pi2].x, ptsV[pi2].y);
        else ctx.lineTo(ptsV[pi2].x, ptsV[pi2].y);
      }
      ctx.stroke();
      ctx.strokeStyle = '#ffd147';
      ctx.lineWidth = 2.2;
      ctx.stroke();
    }
    // 漫画网点星海（金/品红交替）
    for (var dhy = 18; dhy < CHUNK_SIZE; dhy += 26) {
      for (var dhx = 18; dhx < CHUNK_SIZE; dhx += 26) {
        if ((dhx + dhy) % 52 === 0) {
          ctx.fillStyle = (dhx % 52 === 0) ? 'rgba(255, 209, 71, 0.24)' : 'rgba(255, 42, 75, 0.22)';
          ctx.beginPath();
          ctx.arc(dhx, dhy, 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    ctx.restore();

    // 暗影版黑黄工业警戒边条
    var strip = 22;
    var drawDarkBar = function (bx, by, bw, bh) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(bx, by, bw, bh);
      ctx.clip();
      ctx.fillStyle = '#111622';
      ctx.fillRect(bx, by, bw, bh);
      ctx.fillStyle = 'rgba(255, 184, 77, 0.52)';
      for (var bi = -bh; bi < bw + bh; bi += 28) {
        ctx.beginPath();
        ctx.moveTo(bx + bi, by + bh);
        ctx.lineTo(bx + bi + 12, by + bh);
        ctx.lineTo(bx + bi + 12 + bh, by);
        ctx.lineTo(bx + bi + bh, by);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    };
    if (oy === 0) drawDarkBar(0, 0, CHUNK_SIZE, strip);
    if (oy + CHUNK_SIZE >= w.height) drawDarkBar(0, CHUNK_SIZE - strip, CHUNK_SIZE, strip);
    if (ox === 0) drawDarkBar(0, 0, strip, CHUNK_SIZE);
    if (ox + CHUNK_SIZE >= w.width) drawDarkBar(CHUNK_SIZE - strip, 0, strip, CHUNK_SIZE);

    return cvs;
  }

  function getDarkChunk(cx, cy) {
    var key = cx + ',' + cy;
    if (!darkChunkCache[key]) {
      darkChunkCache[key] = bakeDarkChunk(cx, cy);
    }
    return darkChunkCache[key];
  }

  function ensureStainLayer(idx) {
    if (!stainMasks[idx]) {
      var mObj = createSafeOffscreen(STAIN_SIZE, STAIN_SIZE);
      stainMasks[idx] = mObj.canvas;
      stainCtxs[idx] = mObj.ctx;
    }
    if (!rimLayers[idx]) {
      var rObj = createSafeOffscreen(STAIN_SIZE, STAIN_SIZE);
      rimLayers[idx] = rObj.canvas;
      rimCtxs[idx] = rObj.ctx;
    }
    chunkHasStain[idx] = true;
    chunkDirty[idx] = true;
  }

  function getComposedChunk(cx, cy) {
    var idx = cy * GRID_COLS + cx;
    if (!chunkHasStain[idx]) return getChunk(cx, cy);
    if (!composedChunks[idx]) {
      var cObj = createSafeOffscreen(CHUNK_SIZE, CHUNK_SIZE);
      composedChunks[idx] = cObj.canvas;
      composedCtxs[idx] = cObj.ctx;
      chunkDirty[idx] = true;
    }
    if (chunkDirty[idx]) {
      if (!scratchChunk) {
        var sObj = createSafeOffscreen(CHUNK_SIZE, CHUNK_SIZE);
        scratchChunk = sObj.canvas;
        scratchCtx = sObj.ctx;
      }
      var fctx = composedCtxs[idx];
      var sctx = scratchCtx;
      var whiteCvs = getChunk(cx, cy);
      var darkCvs = getDarkChunk(cx, cy);

      // 1. 底层铺不透明纯白底 + 瓷砖 + 边缘暗红/浓墨晕边
      fctx.setTransform(1, 0, 0, 1, 0, 0);
      fctx.globalCompositeOperation = 'source-over';
      fctx.globalAlpha = 1;
      fctx.fillStyle = '#f2f5fa';
      fctx.fillRect(0, 0, CHUNK_SIZE, CHUNK_SIZE);
      fctx.drawImage(whiteCvs, 0, 0);
      if (rimLayers[idx]) {
        fctx.drawImage(rimLayers[idx], 0, 0, CHUNK_SIZE, CHUNK_SIZE);
      }

      // 2. 用墨迹遮罩像素级裁切出旧版暗黑科幻地板（软件内存后端防显存污染）
      sctx.setTransform(1, 0, 0, 1, 0, 0);
      sctx.globalCompositeOperation = 'source-over';
      sctx.globalAlpha = 1;
      sctx.clearRect(0, 0, CHUNK_SIZE, CHUNK_SIZE);
      sctx.drawImage(stainMasks[idx], 0, 0, CHUNK_SIZE, CHUNK_SIZE);
      sctx.globalCompositeOperation = 'source-in';
      sctx.drawImage(darkCvs, 0, 0);
      sctx.globalCompositeOperation = 'source-over';

      // 3. 将撕开的旧世界合成到成品块上
      fctx.drawImage(scratchChunk, 0, 0);
      chunkDirty[idx] = false;
    }
    return composedChunks[idx];
  }

  function forOverlappingChunks(minX, minY, maxX, maxY, fn) {
    var cx0 = clamp(Math.floor(minX / CHUNK_SIZE), 0, GRID_COLS - 1);
    var cx1 = clamp(Math.floor(maxX / CHUNK_SIZE), 0, GRID_COLS - 1);
    var cy0 = clamp(Math.floor(minY / CHUNK_SIZE), 0, GRID_ROWS - 1);
    var cy1 = clamp(Math.floor(maxY / CHUNK_SIZE), 0, GRID_ROWS - 1);
    for (var cy = cy0; cy <= cy1; cy++) {
      for (var cx = cx0; cx <= cx1; cx++) {
        var idx = cy * GRID_COLS + cx;
        ensureStainLayer(idx);
        fn(
          stainCtxs[idx],
          rimCtxs[idx],
          cx * CHUNK_SIZE,
          cy * CHUNK_SIZE
        );
      }
    }
  }

  // ==================== 环境浮尘（纯 dt 驱动） ====================
  function seedDust(camX, camY, vw, vh) {
    dust.length = 0;
    var cx = camX != null ? camX : G.CFG.world.width * 0.5;
    var cy = camY != null ? camY : G.CFG.world.height * 0.5;
    var w = vw || 1280;
    var h = vh || 720;
    for (var i = 0; i < DUST_COUNT; i++) {
      var kind = i % 5 === 0 ? 'amber' : (i % 3 === 0 ? 'cyan' : 'pale');
      dust.push({
        x: cx + (Math.random() - 0.5) * (w + 180),
        y: cy + (Math.random() - 0.5) * (h + 180),
        vx: (Math.random() - 0.5) * 14 + 6,
        vy: -8 - Math.random() * 14,
        size: 1.4 + Math.random() * 2.1,
        alpha: 0.14 + Math.random() * 0.24,
        phase: Math.random() * Math.PI * 2,
        kind: kind
      });
    }
    dustSeeded = true;
  }

  function ensureVignette(vw, vh) {
    var ivw = Math.max(1, Math.round(vw));
    var ivh = Math.max(1, Math.round(vh));
    if (vignetteCanvas && vignetteW === ivw && vignetteH === ivh) return vignetteCanvas;
    vignetteW = ivw;
    vignetteH = ivh;
    var vObj = createSafeOffscreen(ivw, ivh);
    var cvs = vObj.canvas;
    var vctx = vObj.ctx;
    var grad = vctx.createRadialGradient(
      ivw * 0.5, ivh * 0.5, Math.min(ivw, ivh) * 0.42,
      ivw * 0.5, ivh * 0.5, Math.hypot(ivw, ivh) * 0.58
    );
    grad.addColorStop(0, 'rgba(15, 23, 38, 0)');
    grad.addColorStop(0.78, 'rgba(15, 23, 38, 0.05)');
    grad.addColorStop(1, 'rgba(15, 23, 38, 0.18)');
    vctx.fillStyle = grad;
    vctx.fillRect(0, 0, ivw, ivh);
    vignetteCanvas = cvs;
    return cvs;
  }

  // ==================== 公共渲染接口 ====================
  var Scene = (G.Scene = {});

  Scene.setDarkTheme = function (themeId) {
    var next = themeId || 'cyber';
    if (activeDarkTheme === next) return;
    activeDarkTheme = next;
    darkChunkCache = {};
    for (var i = 0; i < CHUNK_COUNT; i++) {
      if (chunkHasStain[i]) chunkDirty[i] = true;
    }
  };

  Scene.reset = function () {
    animTime = 0;
    dustSeeded = false;
    dust.length = 0;
    decals.length = 0;
    for (var i = 0; i < CHUNK_COUNT; i++) {
      if (stainCtxs[i]) stainCtxs[i].clearRect(0, 0, STAIN_SIZE, STAIN_SIZE);
      if (rimCtxs[i]) rimCtxs[i].clearRect(0, 0, STAIN_SIZE, STAIN_SIZE);
      chunkHasStain[i] = false;
      chunkDirty[i] = false;
    }
    for (var si = 0; si < MAX_SLASHES; si++) {
      slashPool[si].active = false;
      slashPool[si].life = 0;
      slashPool[si].tag = 0;
    }
    slashCursor = 0;
    activeSlashCount = 0;
    permanentScars.length = 0;
    skyCraters.length = 0;
    for (var s2 = 0; s2 < MAX_SKY_SLITS; s2++) {
      skySlitPool[s2].active = false;
      skySlitPool[s2].life = 0;
      skySlitPool[s2].tag = 0;
    }
    skySlitCursor = 0;
    activeSkySlitCount = 0;
    for (var s1 = 0; s1 < MAX_1D_WAVES; s1++) {
      railWaves[s1].active = false;
      railWaves[s1].life = 0;
    }
    splitFlash.active = false;
    splitFlash.timer = 0;
    splitFlash.railBoost = 0;
  };

  function recordPermanentScar(x, y, r) {
    permanentScars.push({ x: x, y: y, r: r || 34 });
    if (permanentScars.length > SCAR_CAP) permanentScars.shift();
  }

  // ==================== 极细锐利弹道刀痕（2.5s 优雅白雾愈合 · 零灰晕零脏点） ====================
  Scene.stainTrail = function (x0, y0, x1, y1, width, rimColor, tag, duration, maxLen) {
    var dx = x1 - x0;
    var dy = y1 - y0;
    var len = Math.hypot(dx, dy);
    if (len < 1.2) return;
    var ux = dx / len;
    var uy = dy / len;
    var w = Math.max(1.2, Math.min(6.0, width || 2.0));
    var dur = duration || 0.55;
    var capLen = Math.max(48, Math.min(480, maxLen || 150));
    var rim = rimColor || 'rgba(14, 165, 233, 0.34)';

    // 同颗子弹沿直线飞行时呈「短尾彗星丝带」向前滑动（超过 capLen 自动收尾），彻底告别全屏蜘蛛网式杂乱线条！
    if (tag) {
      for (var i = 0; i < MAX_SLASHES; i++) {
        var cur = slashPool[i];
        if (!cur.active || cur.tag !== tag) continue;
        var cdx = x1 - cur.x0;
        var cdy = y1 - cur.y0;
        var clen = Math.hypot(cdx, cdy);
        var dot = cur.ux * ux + cur.uy * uy;
        if (dot > 0.992 && Math.hypot(x0 - cur.x1, y0 - cur.y1) < 36) {
          var nux = cdx / Math.max(0.001, clen);
          var nuy = cdy / Math.max(0.001, clen);
          cur.x1 = x1;
          cur.y1 = y1;
          if (clen > capLen) {
            cur.x0 = x1 - nux * capLen;
            cur.y0 = y1 - nuy * capLen;
          }
          cur.ux = nux;
          cur.uy = nuy;
          cur.life = dur;
          cur.maxLife = dur;
          return;
        }
      }
    }

    var slot = slashPool[slashCursor];
    slashCursor = (slashCursor + 1) % MAX_SLASHES;
    if (!slot.active) activeSlashCount++;
    slot.active = true;
    slot.tag = tag || 0;
    if (len > capLen) {
      slot.x0 = x1 - ux * capLen;
      slot.y0 = y1 - uy * capLen;
    } else {
      slot.x0 = x0;
      slot.y0 = y0;
    }
    slot.x1 = x1;
    slot.y1 = y1;
    slot.ux = ux;
    slot.uy = uy;
    slot.w = w;
    slot.life = dur;
    slot.maxLife = dur;
    slot.rim = rim;
  };

  // ==================== 命中轻溅血（1:1 极简利落红边微裂，克制不糊屏） ====================
  Scene.stainHit = function (x, y, angle, isCrit) {
    var baseAng = Number.isFinite(angle) ? angle : Math.random() * Math.PI * 2;
    var count = isCrit ? 3 : 1;
    var pts = [];
    var reach = isCrit ? 44 : 26;
    for (var i = 0; i < count; i++) {
      var a = baseAng + (Math.random() - 0.5) * 0.72;
      var d = 12 + Math.random() * reach;
      pts.push({
        x: x + Math.cos(a) * d,
        y: y + Math.sin(a) * d,
        len: (isCrit ? 11 : 6.5) + Math.random() * 6,
        hw: (isCrit ? 2.4 : 1.7) + Math.random() * 1.1,
        a: a
      });
    }
    var pad = reach + 20;
    forOverlappingChunks(x - pad, y - pad, x + pad, y + pad, function (mctx, rctx, ox, oy) {
      rctx.save();
      rctx.fillStyle = isCrit ? 'rgba(225, 29, 72, 0.78)' : 'rgba(225, 29, 72, 0.58)';
      mctx.save();
      mctx.fillStyle = '#000000';
      for (var k = 0; k < pts.length; k++) {
        var pt = pts[k];
        var px = (pt.x - ox) * STAIN_SCALE;
        var py = (pt.y - oy) * STAIN_SCALE;
        var ca = Math.cos(pt.a), sa = Math.sin(pt.a);
        var hl = pt.len * 0.5 * STAIN_SCALE;
        var hw = pt.hw * STAIN_SCALE;
        // 锐利菱形飞溅切口（先描 1.6px 干净猩红边，再镂黑露底）
        rctx.beginPath();
        rctx.moveTo(px + ca * (hl + 2), py + sa * (hl + 2));
        rctx.lineTo(px - sa * (hw + 1.4), py + ca * (hw + 1.4));
        rctx.lineTo(px - ca * (hl + 2), py - sa * (hl + 2));
        rctx.lineTo(px + sa * (hw + 1.4), py - ca * (hw + 1.4));
        rctx.closePath();
        rctx.fill();

        mctx.beginPath();
        mctx.moveTo(px + ca * hl, py + sa * hl);
        mctx.lineTo(px - sa * hw, py + ca * hw);
        mctx.lineTo(px - ca * hl, py - sa * hl);
        mctx.lineTo(px + sa * hw, py - ca * hw);
        mctx.closePath();
        mctx.fill();
      }
      mctx.restore();
      rctx.restore();
    });
  };

  // ==================== 击杀永久血迹裂渊（1:1 锐利立体碎裂血池 + 猩红精边，彻底露黑） ====================
  Scene.stainKill = function (x, y, radius, angle, isBig) {
    var baseR = Math.max(24, (radius || 16) * (isBig ? 3.1 : 2.25));
    recordPermanentScar(x, y, baseR * 1.15);
    var baseAng = Number.isFinite(angle) ? angle : Math.random() * Math.PI * 2;

    // 1. 锐利不规则多边形主血池（干净剪影，彻底告别糊状大黑团）
    var polyVerts = [];
    var vertN = isBig ? 16 : 13;
    for (var vi = 0; vi < vertN; vi++) {
      var va = (Math.PI * 2 * vi) / vertN + (Math.random() - 0.5) * 0.16;
      var align = Math.cos(va - baseAng);
      var spike = (vi % 2 === 0 ? 1.12 : 0.76) + Math.random() * 0.28 + (align > 0.35 ? align * 0.42 : 0);
      polyVerts.push({
        x: x + Math.cos(va) * baseR * spike,
        y: y + Math.sin(va) * baseR * spike,
        rx: x + Math.cos(va) * (baseR * spike + 2.6),
        ry: y + Math.sin(va) * (baseR * spike + 2.6)
      });
    }

    // 2. 沿击杀方向放射的锐利剑形血刺（干净利落）
    var spikes = [];
    var spikeN = isBig ? 8 : 5;
    var maxReach = baseR * (isBig ? 2.45 : 2.15);
    for (var si = 0; si < spikeN; si++) {
      var sa = baseAng + (Math.random() - 0.5) * 1.08;
      var sd0 = baseR * (0.45 + Math.random() * 0.35);
      var sd1 = sd0 + 22 + Math.random() * (maxReach - sd0);
      spikes.push({
        x0: x + Math.cos(sa) * sd0,
        y0: y + Math.sin(sa) * sd0,
        x1: x + Math.cos(sa) * sd1,
        y1: y + Math.sin(sa) * sd1,
        hw: 2.2 + Math.random() * (isBig ? 4.2 : 2.8),
        a: sa
      });
    }

    // 3. 周边干净菱形碎晶落点（5-9 片，拒绝密集麻点）
    var shards = [];
    var shardN = isBig ? 9 : 5;
    for (var di = 0; di < shardN; di++) {
      var da = Math.random() < 0.72 ? (baseAng + (Math.random() - 0.5) * 1.35) : (Math.random() * Math.PI * 2);
      var dd = baseR * (1.05 + Math.random() * 1.45);
      shards.push({
        x: x + Math.cos(da) * dd,
        y: y + Math.sin(da) * dd,
        len: 5.5 + Math.random() * (isBig ? 10 : 7),
        hw: 2.0 + Math.random() * 2.5,
        a: da
      });
    }

    var pad = maxReach + baseR + 22;
    forOverlappingChunks(x - pad, y - pad, x + pad, y + pad, function (mctx, rctx, ox, oy) {
      rctx.save();
      mctx.save();
      mctx.fillStyle = '#000000';

      // A+B 双层金缮+漫画撕裂边：先铺熔金裂隙外框，再叠猩红锐利切边，最后镂空透出曜石金缮底层！
      var k, pv, sp, sh, ca, sa2, px, py;
      rctx.fillStyle = isBig ? 'rgba(245, 194, 66, 0.88)' : 'rgba(212, 162, 68, 0.78)';
      rctx.beginPath();
      for (k = 0; k < polyVerts.length; k++) {
        pv = polyVerts[k];
        var gx = pv.x + (pv.rx - pv.x) * 1.75;
        var gy = pv.y + (pv.ry - pv.y) * 1.75;
        if (k === 0) rctx.moveTo((gx - ox) * STAIN_SCALE, (gy - oy) * STAIN_SCALE);
        else rctx.lineTo((gx - ox) * STAIN_SCALE, (gy - oy) * STAIN_SCALE);
      }
      rctx.closePath();
      rctx.fill();

      rctx.fillStyle = 'rgba(225, 29, 72, 0.80)';
      rctx.beginPath();
      for (k = 0; k < polyVerts.length; k++) {
        pv = polyVerts[k];
        if (k === 0) rctx.moveTo((pv.rx - ox) * STAIN_SCALE, (pv.ry - oy) * STAIN_SCALE);
        else rctx.lineTo((pv.rx - ox) * STAIN_SCALE, (pv.ry - oy) * STAIN_SCALE);
      }
      rctx.closePath();
      rctx.fill();

      mctx.beginPath();
      for (k = 0; k < polyVerts.length; k++) {
        pv = polyVerts[k];
        if (k === 0) mctx.moveTo((pv.x - ox) * STAIN_SCALE, (pv.y - oy) * STAIN_SCALE);
        else mctx.lineTo((pv.x - ox) * STAIN_SCALE, (pv.y - oy) * STAIN_SCALE);
      }
      mctx.closePath();
      mctx.fill();

      // 放射剑形血刺
      for (k = 0; k < spikes.length; k++) {
        sp = spikes[k];
        var nx = -Math.sin(sp.a), ny = Math.cos(sp.a);
        var sx0 = (sp.x0 - ox) * STAIN_SCALE, sy0 = (sp.y0 - oy) * STAIN_SCALE;
        var sx1 = (sp.x1 - ox) * STAIN_SCALE, sy1 = (sp.y1 - oy) * STAIN_SCALE;
        var hw = sp.hw * STAIN_SCALE;
        var rhw = (sp.hw + 1.8) * STAIN_SCALE;

        rctx.beginPath();
        rctx.moveTo(sx0 + nx * rhw, sy0 + ny * rhw);
        rctx.lineTo(sx1, sy1);
        rctx.lineTo(sx0 - nx * rhw, sy0 - ny * rhw);
        rctx.closePath();
        rctx.fill();

        mctx.beginPath();
        mctx.moveTo(sx0 + nx * hw, sy0 + ny * hw);
        mctx.lineTo(sx1, sy1);
        mctx.lineTo(sx0 - nx * hw, sy0 - ny * hw);
        mctx.closePath();
        mctx.fill();
      }

      // 干净菱形碎点
      for (k = 0; k < shards.length; k++) {
        sh = shards[k];
        ca = Math.cos(sh.a); sa2 = Math.sin(sh.a);
        px = (sh.x - ox) * STAIN_SCALE; py = (sh.y - oy) * STAIN_SCALE;
        var hl = sh.len * 0.5 * STAIN_SCALE, sw = sh.hw * STAIN_SCALE;

        rctx.beginPath();
        rctx.moveTo(px + ca * (hl + 1.8), py + sa2 * (hl + 1.8));
        rctx.lineTo(px - sa2 * (sw + 1.4), py + ca * (sw + 1.4));
        rctx.lineTo(px - ca * (hl + 1.8), py - sa2 * (hl + 1.8));
        rctx.lineTo(px + sa2 * (sw + 1.4), py - ca * (sw + 1.4));
        rctx.closePath();
        rctx.fill();

        mctx.beginPath();
        mctx.moveTo(px + ca * hl, py + sa2 * hl);
        mctx.lineTo(px - sa2 * sw, py + ca * sw);
        mctx.lineTo(px - ca * hl, py - sa2 * hl);
        mctx.lineTo(px + sa2 * sw, py - ca * sw);
        mctx.closePath();
        mctx.fill();
      }

      mctx.restore();
      rctx.restore();
    });
  };

  Scene.stainBlast = function (x, y, radius) {
    var rad = Math.max(38, radius || 64);
    recordPermanentScar(x, y, rad * 1.12);
    var verts = [];
    var n = 16;
    for (var i = 0; i < n; i++) {
      var a = (Math.PI * 2 * i) / n + (Math.random() - 0.5) * 0.14;
      var rMult = (i % 2 === 0 ? 1.12 : 0.78) + Math.random() * 0.22;
      verts.push({
        x: x + Math.cos(a) * rad * rMult,
        y: y + Math.sin(a) * rad * rMult,
        rx: x + Math.cos(a) * (rad * rMult + 3.0),
        ry: y + Math.sin(a) * (rad * rMult + 3.0)
      });
    }
    var pad = rad * 1.45;
    forOverlappingChunks(x - pad, y - pad, x + pad, y + pad, function (mctx, rctx, ox, oy) {
      rctx.save();
      rctx.fillStyle = 'rgba(225, 29, 72, 0.65)';
      mctx.save();
      mctx.fillStyle = '#000000';
      var k, pv;
      rctx.beginPath();
      for (k = 0; k < verts.length; k++) {
        pv = verts[k];
        if (k === 0) rctx.moveTo((pv.rx - ox) * STAIN_SCALE, (pv.ry - oy) * STAIN_SCALE);
        else rctx.lineTo((pv.rx - ox) * STAIN_SCALE, (pv.ry - oy) * STAIN_SCALE);
      }
      rctx.closePath();
      rctx.fill();

      mctx.beginPath();
      for (k = 0; k < verts.length; k++) {
        pv = verts[k];
        if (k === 0) mctx.moveTo((pv.x - ox) * STAIN_SCALE, (pv.y - oy) * STAIN_SCALE);
        else mctx.lineTo((pv.x - ox) * STAIN_SCALE, (pv.y - oy) * STAIN_SCALE);
      }
      mctx.closePath();
      mctx.fill();
      mctx.restore();
      rctx.restore();
    });
  };

  Scene.clearDecals = function () {
    decals.length = 0;
  };

  Scene.addDecal = function (kind, x, y, r, angle, color) {
    if (kind === 'scorch') {
      Scene.stainBlast(x, y, Math.max(48, (r || 26) * 1.65));
    }
    decals.push({
      kind: kind || 'shrapnel',
      x: x,
      y: y,
      r: r || 14,
      angle: angle || 0,
      color: color || '#2a3345'
    });
    while (decals.length > DECAL_CAP) decals.shift();
  };

  // ==================== 2D 横版天幕撕裂：短尾锐利刀痕(速愈不糊屏) + 永久暗夜天窗 + 3D地面断面映射 ====================
  Scene.stain2DTrail = function (x0, z0, x1, z1, width, rimColor, tag, duration, maxLen) {
    var dx = x1 - x0, dz = z1 - z0;
    var len = Math.hypot(dx, dz);
    if (len < 1.5) return;
    var ux = dx / len, uz = dz / len;
    var w = Math.max(1.4, Math.min(5.5, width || 2.0));
    var dur = duration || 0.55;
    var capLen = Math.max(48, Math.min(440, maxLen || 145));
    var rim = rimColor || 'rgba(56, 189, 248, 0.42)';
    if (tag) {
      for (var i = 0; i < MAX_SKY_SLITS; i++) {
        var cur = skySlitPool[i];
        if (!cur.active || cur.tag !== tag) continue;
        var cdx = x1 - cur.x0, cdz = z1 - cur.z0;
        var clen = Math.hypot(cdx, cdz);
        if ((cur.ux * ux + cur.uz * uz) > 0.990 && Math.hypot(x0 - cur.x1, z0 - cur.z1) < 38) {
          var nux = cdx / Math.max(0.001, clen);
          var nuz = cdz / Math.max(0.001, clen);
          cur.x1 = x1; cur.z1 = z1;
          if (clen > capLen) {
            cur.x0 = x1 - nux * capLen;
            cur.z0 = z1 - nuz * capLen;
          }
          cur.ux = nux; cur.uz = nuz;
          cur.life = dur; cur.maxLife = dur;
          return;
        }
      }
    }
    var slot = skySlitPool[skySlitCursor];
    skySlitCursor = (skySlitCursor + 1) % MAX_SKY_SLITS;
    if (!slot.active) activeSkySlitCount++;
    slot.active = true; slot.tag = tag || 0;
    if (len > capLen) {
      slot.x0 = x1 - ux * capLen; slot.z0 = z1 - uz * capLen;
    } else {
      slot.x0 = x0; slot.z0 = z0;
    }
    slot.x1 = x1; slot.z1 = z1;
    slot.ux = ux; slot.uz = uz; slot.w = w;
    slot.life = dur; slot.maxLife = dur; slot.rim = rim;
  };

  Scene.stain2DKill = function (x, z, radius, angle, isBig) {
    var baseR = Math.max(28, (radius || 16) * (isBig ? 3.2 : 2.35));
    var baseAng = Number.isFinite(angle) ? angle : 0;
    var pts = [];
    var n = isBig ? 14 : 11;
    for (var i = 0; i < n; i++) {
      var a = (Math.PI * 2 * i) / n + (Math.random() - 0.5) * 0.16;
      var spike = (i % 2 === 0 ? 1.16 : 0.74) + Math.random() * 0.28;
      pts.push({ dx: Math.cos(a) * baseR * spike, dz: Math.sin(a) * baseR * spike });
    }
    var shards = [];
    var sn = isBig ? 7 : 4;
    for (var si = 0; si < sn; si++) {
      var sa = baseAng + (Math.random() - 0.5) * 1.8;
      var sd = baseR * (1.1 + Math.random() * 1.15);
      shards.push({
        dx: Math.cos(sa) * sd,
        dz: Math.sin(sa) * sd,
        r: 4 + Math.random() * (isBig ? 7 : 5),
        a: sa
      });
    }
    skyCraters.push({ x: x, z: Math.max(18, (z || 0) + 26), r: baseR, pts: pts, shards: shards });
    if (skyCraters.length > SKY_CRATER_CAP) skyCraters.shift();
    // 跨维因果：2D 空中击碎天幕后，在 3D 对应 X 坐标地面投影坠落暗影碎痕
    var ay = (G.DimCinema && G.DimCinema.st) ? G.DimCinema.st.anchorY : (G.CFG.world.height * 0.5);
    Scene.stainHit(x, ay + (Math.random() - 0.5) * 26, Math.random() * Math.PI * 2, true);
  };

  Scene.has2DSkyTears = function () {
    return skyCraters.length > 0 || activeSkySlitCount > 0;
  };

  Scene.build2DSkyTearClipPath = function (ctx, viewW, viewH) {
    var cam = G.game && G.game.camera;
    var cine = G.DimCinema && G.DimCinema.st;
    if (!cam || !cine) return false;
    var zoom = cam.zoom > 0.1 ? cam.zoom : 1.0;
    var camX = cam.x, camY = cam.y, ay = cine.anchorY;
    var hw = viewW * 0.5, hh = viewH * 0.5;
    var hasAny = false;
    var i, k;

    for (i = 0; i < skyCraters.length; i++) {
      var cr = skyCraters[i];
      var cx = hw + (cr.x - camX) * zoom;
      var cy = hh + (ay - cr.z - camY) * zoom;
      if (cx + cr.r * 2 * zoom < -40 || cx - cr.r * 2 * zoom > viewW + 40) continue;
      hasAny = true;
      for (k = 0; k < cr.pts.length; k++) {
        var px = cx + cr.pts[k].dx * zoom;
        var py = cy - cr.pts[k].dz * zoom;
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      for (k = 0; k < cr.shards.length; k++) {
        var sh = cr.shards[k];
        var sx = cx + sh.dx * zoom, sy = cy - sh.dz * zoom;
        var sr = sh.r * zoom, ca = Math.cos(sh.a), sa = Math.sin(sh.a);
        ctx.moveTo(sx + ca * sr, sy - sa * sr);
        ctx.lineTo(sx - sa * sr * 0.45, sy - ca * sr * 0.45);
        ctx.lineTo(sx - ca * sr, sy + sa * sr);
        ctx.lineTo(sx + sa * sr * 0.45, sy + ca * sr * 0.45);
        ctx.closePath();
      }
    }

    for (i = 0; i < MAX_SKY_SLITS; i++) {
      var sl = skySlitPool[i];
      if (!sl.active || sl.life <= 0) continue;
      var frac = clamp(sl.life / Math.max(0.01, sl.maxLife), 0, 1);
      var heal = frac < 0.72 ? (1 - frac / 0.72) : 0;
      var wx0 = sl.x0 + (sl.x1 - sl.x0) * (heal * 0.42);
      var wz0 = sl.z0 + (sl.z1 - sl.z0) * (heal * 0.42);
      var sx0 = hw + (wx0 - camX) * zoom, sy0 = hh + (ay - wz0 - camY) * zoom;
      var sx1 = hw + (sl.x1 - camX) * zoom, sy1 = hh + (ay - sl.z1 - camY) * zoom;
      if (Math.max(sx0, sx1) < -40 || Math.min(sx0, sx1) > viewW + 40) continue;
      var sdx = sx1 - sx0, sdy = sy1 - sy0, slen = Math.hypot(sdx, sdy);
      if (slen < 2) continue;
      var ux = sdx / slen, uy = sdy / slen;
      var halfW = Math.max(0.55, sl.w * 0.5 * zoom * Math.pow(frac, 1.15));
      var nx = -uy * halfW, ny = ux * halfW;
      var taper = Math.min(slen * 0.30, 20);
      hasAny = true;
      if (slen > taper * 2 + 2) {
        ctx.moveTo(sx0, sy0);
        ctx.lineTo(sx0 + ux * taper + nx, sy0 + uy * taper + ny);
        ctx.lineTo(sx1 - ux * taper + nx, sy1 - uy * taper + ny);
        ctx.lineTo(sx1, sy1);
        ctx.lineTo(sx1 - ux * taper - nx, sy1 - uy * taper - ny);
        ctx.lineTo(sx0 + ux * taper - nx, sy0 + uy * taper - ny);
        ctx.closePath();
      } else {
        var mx = (sx0 + sx1) * 0.5, my = (sy0 + sy1) * 0.5;
        ctx.moveTo(sx0, sy0); ctx.lineTo(mx + nx, my + ny);
        ctx.lineTo(sx1, sy1); ctx.lineTo(mx - nx, my - ny);
        ctx.closePath();
      }
    }
    return hasAny;
  };

  Scene.draw2DSkyTearRims = function (ctx, viewW, viewH, alpha) {
    var cam = G.game && G.game.camera;
    var cine = G.DimCinema && G.DimCinema.st;
    if (!cam || !cine) return;
    var zoom = cam.zoom > 0.1 ? cam.zoom : 1.0;
    var camX = cam.x, camY = cam.y, ay = cine.anchorY;
    var hw = viewW * 0.5, hh = viewH * 0.5;
    var i, k;

    ctx.save();
    ctx.globalAlpha = alpha;
    // 永久暗夜天窗：A+B 金缮外边 + 猩红精边双层质感
    ctx.lineJoin = 'miter';
    for (i = 0; i < skyCraters.length; i++) {
      var cr = skyCraters[i];
      var cx = hw + (cr.x - camX) * zoom;
      var cy = hh + (ay - cr.z - camY) * zoom;
      if (cx + cr.r * 2 * zoom < -40 || cx - cr.r * 2 * zoom > viewW + 40) continue;
      ctx.beginPath();
      for (k = 0; k < cr.pts.length; k++) {
        var px = cx + cr.pts[k].dx * zoom, py = cy - cr.pts[k].dz * zoom;
        if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.strokeStyle = 'rgba(245, 194, 66, 0.85)';
      ctx.lineWidth = 4.2;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(225, 29, 72, 0.90)';
      ctx.lineWidth = 1.8;
      ctx.stroke();
    }
    // 2.5s 愈合天幕刀痕微芒
    ctx.lineCap = 'round';
    ctx.lineWidth = 1.0;
    for (i = 0; i < MAX_SKY_SLITS; i++) {
      var sl = skySlitPool[i];
      if (!sl.active || sl.life <= 0) continue;
      var frac = clamp(sl.life / Math.max(0.01, sl.maxLife), 0, 1);
      var heal = frac < 0.72 ? (1 - frac / 0.72) : 0;
      var wx0 = sl.x0 + (sl.x1 - sl.x0) * (heal * 0.42);
      var wz0 = sl.z0 + (sl.z1 - sl.z0) * (heal * 0.42);
      var sx0 = hw + (wx0 - camX) * zoom, sy0 = hh + (ay - wz0 - camY) * zoom;
      var sx1 = hw + (sl.x1 - camX) * zoom, sy1 = hh + (ay - sl.z1 - camY) * zoom;
      if (Math.max(sx0, sx1) < -40 || Math.min(sx0, sx1) > viewW + 40) continue;
      ctx.globalAlpha = alpha * frac * 0.52;
      ctx.strokeStyle = sl.rim;
      ctx.beginPath(); ctx.moveTo(sx0, sy0); ctx.lineTo(sx1, sy1); ctx.stroke();
    }
    ctx.restore();
  };

  // ==================== 奇异博士魔法镜中世界（地图外侧 3D & 2D 统一渲染：克制低对比 + 反向视差眩晕感 + 绝不抢戏） ====================
  function drawMirrorMandala(ctx, cx, cy, baseR, rot, strokeMain, strokeSub) {
    var scales = [1.0, 0.72, 0.50, 0.31];
    ctx.save();
    ctx.translate(cx, cy);
    // A+B 金缮星盘细环（赋予镜中世界建筑与神秘几何深度）
    ctx.strokeStyle = 'rgba(212, 162, 68, 0.18)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.arc(0, 0, baseR * 1.12, rot, rot + Math.PI * 1.65);
    ctx.stroke();
    ctx.restore();
    for (var i = 0; i < scales.length; i++) {
      var r = baseR * scales[i];
      var a = rot * (i % 2 === 0 ? 1 : -1.25) + i * 0.3927;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(a);
      ctx.strokeStyle = i % 2 === 0 ? strokeMain : strokeSub;
      ctx.lineWidth = i === 0 ? 1.25 : 0.95;
      ctx.strokeRect(-r, -r, r * 2, r * 2);
      if (i < 2) {
        ctx.beginPath();
        ctx.moveTo(-r, -r); ctx.lineTo(-r * 0.55, -r * 0.55);
        ctx.moveTo(r, -r); ctx.lineTo(r * 0.55, -r * 0.55);
        ctx.moveTo(r, r); ctx.lineTo(r * 0.55, r * 0.55);
        ctx.moveTo(-r, r); ctx.lineTo(-r * 0.55, r * 0.55);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  Scene.drawMirrorDimension3D = function (ctx, camera, viewW, viewH) {
    var w = G.CFG.world;
    var zoom = Math.max(0.5, (camera && camera.zoom) || 1);
    var halfW = (viewW * 0.5) / zoom + 80;
    var halfH = (viewH * 0.5) / zoom + 80;
    var vMinX = camera.x - halfW, vMaxX = camera.x + halfW;
    var vMinY = camera.y - halfH, vMaxY = camera.y + halfH;
    // 视口完全位于地图内时零开销跳过
    if (vMinX >= 0 && vMaxX <= w.width && vMinY >= 0 && vMaxY <= w.height) return;

    var t = animTime || 0;
    var cell = 280;
    // 反向微视差：角色移动时镜界反向微飘 + 极缓慢呼吸倾角，制造奇异博士镜中空间的微妙眩晕纵深
    var px = -camera.x * 0.22;
    var py = -camera.y * 0.22;
    var breathRot = Math.sin(t * 0.35) * 0.032;

    ctx.save();
    // 严格裁切在地图 [0..w.width, 0..w.height] 之外，绝不侵入作战白地板
    ctx.beginPath();
    ctx.rect(vMinX, vMinY, vMaxX - vMinX, vMaxY - vMinY);
    ctx.rect(0, 0, w.width, w.height);
    ctx.clip('evenodd');

    // 1. 干净冷瓷镜渊底色（低对比、柔和承接纯白主战场）
    ctx.fillStyle = '#cdd6e3';
    ctx.fillRect(vMinX, vMinY, vMaxX - vMinX, vMaxY - vMinY);

    // 2. 第一层：斜切棱镜玻璃砖面 + 嵌套建筑回廊折线（干净几何，低对比）
    var ox = Math.floor((vMinX - px) / cell) * cell + px;
    var oy = Math.floor((vMinY - py) / cell) * cell + py;
    for (var gy = oy - cell; gy <= vMaxY + cell; gy += cell) {
      for (var gx = ox - cell; gx <= vMaxX + cell; gx += cell) {
        var idx = (Math.round((gx - px) / cell) * 7 + Math.round((gy - py) / cell) * 13) & 3;
        // 半片冷白折光 + 半片浅石板阴影（玻璃折面质感）
        ctx.fillStyle = idx % 2 === 0 ? 'rgba(241, 245, 249, 0.42)' : 'rgba(186, 198, 214, 0.32)';
        ctx.beginPath();
        ctx.moveTo(gx, gy);
        ctx.lineTo(gx + cell, gy);
        ctx.lineTo(gx, gy + cell);
        ctx.closePath();
        ctx.fill();

        // 埃舍尔内缩阶梯框
        ctx.strokeStyle = 'rgba(71, 85, 105, 0.11)';
        ctx.lineWidth = 1;
        ctx.strokeRect(gx + 14, gy + 14, cell - 28, cell - 28);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.36)';
        ctx.strokeRect(gx + 46, gy + 46, cell - 92, cell - 92);

        // 隔格落入缓慢反向旋转的奇异博士嵌套镜阵（德罗斯特眩晕核心）
        if (idx === 0 || idx === 2) {
          drawMirrorMandala(
            ctx,
            gx + cell * 0.5,
            gy + cell * 0.5,
            96,
            t * (idx === 0 ? 0.055 : -0.045) + breathRot,
            'rgba(71, 85, 105, 0.14)',
            'rgba(255, 255, 255, 0.34)'
          );
        }
      }
    }

    // 3. 第二层：大尺度 30°/150° 镜面折痕细光（微弱棱镜折射感）
    ctx.save();
    ctx.translate(camera.x, camera.y);
    ctx.rotate(breathRot * 0.6);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.26)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    var diagSpan = Math.max(halfW, halfH) * 1.6;
    var dOff = ((camera.x * 0.14 + camera.y * 0.14) % 220 + 220) % 220;
    for (var d = -diagSpan - 220 + dOff; d <= diagSpan + 220; d += 220) {
      ctx.moveTo(d, -diagSpan); ctx.lineTo(d + diagSpan * 0.58, diagSpan);
      ctx.moveTo(d, -diagSpan); ctx.lineTo(d - diagSpan * 0.58, diagSpan);
    }
    ctx.stroke();
    ctx.restore();

    // 4. 沿主战场四边的一圈柔和建筑浮空投影，让主舞台清晰悬浮于镜中世界上方
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.14)';
    ctx.lineWidth = 22;
    ctx.strokeRect(-11, -11, w.width + 22, w.height + 22);
    ctx.restore();
  };

  // 2D 统一无缝四边魔法镜中世界：上下左右彻底连成一整片暗渊镜域，取消硬红横竖线，采用柔和羽化渐变区分主战场
  Scene.drawMirrorDimension2D = function (ctx, camX, anchorY) {
    var ww = (G.CFG && G.CFG.world && G.CFG.world.width) ? G.CFG.world.width : 2160;
    var bTop = anchorY - 430;
    var bBot = anchorY + 72;
    var bH = bBot - bTop;
    var ext = 2400;
    var outX = -ext, outY = bTop - 900;
    var outW = ww + ext * 2, outH = bH + 1800;
    var t = animTime || 0;
    var drift = -(camX || 0) * 0.22;

    ctx.save();
    // 1. 整片外域统一 evenodd 裁切（上下左右完全连成一体，绝无任何横竖拼缝或红框线条）
    ctx.beginPath();
    ctx.rect(outX, outY, outW, outH);
    ctx.rect(0, bTop, ww, bH);
    ctx.clip('evenodd');

    // 统一柔深暗渊底色
    ctx.fillStyle = 'rgba(13, 19, 34, 0.78)';
    ctx.fillRect(outX, outY, outW, outH);

    // 2. 整片外域连续绘制奇异博士镜中世界（倒悬楼宇 + 反向视差 + 嵌套旋转镜阵 + 斜向微光折痕，上下左右贯通不断裂）
    var step = 185;
    var baseX = Math.floor(((camX || 0) - 1700 - drift) / step) * step + drift;
    var endX = (camX || 0) + 1700;
    for (var mx = baseX; mx <= endX; mx += step) {
      var k = Math.abs(Math.round((mx - drift) / step));
      var bh1 = 130 + (k * 53) % 150;
      var bw1 = 60 + (k * 29) % 44;
      // 顶部延伸倒悬楼体
      ctx.fillStyle = 'rgba(148, 163, 184, 0.065)';
      ctx.fillRect(mx - bw1 * 0.5, bTop - 160, bw1, bh1 + 160);
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.13)';
      ctx.lineWidth = 1;
      ctx.strokeRect(mx - bw1 * 0.5, bTop - 160, bw1, bh1 + 160);

      // 底部延伸镜像楼体
      var bh2 = 110 + (k * 37) % 140;
      ctx.fillStyle = 'rgba(56, 189, 248, 0.04)';
      ctx.fillRect(mx - bw1 * 0.4 + 26, bBot - bh2, bw1 * 0.85, bh2 + 220);
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.10)';
      ctx.strokeRect(mx - bw1 * 0.4 + 26, bBot - bh2, bw1 * 0.85, bh2 + 220);

      // 左右外侧与底部深处交替落入缓慢反向旋转嵌套镜阵
      if (k % 2 === 0) {
        if (mx < 30 || mx > ww - 30) {
          drawMirrorMandala(
            ctx,
            mx,
            bTop + bH * 0.50 + Math.sin(t * 0.4 + k) * 14,
            78,
            t * (k % 4 === 0 ? 0.055 : -0.048),
            'rgba(148, 163, 184, 0.14)',
            'rgba(56, 189, 248, 0.095)'
          );
        }
        drawMirrorMandala(
          ctx,
          mx + 60,
          bBot + 145 + Math.cos(t * 0.35 + k) * 10,
          62,
          t * (k % 4 === 0 ? -0.045 : 0.05),
          'rgba(148, 163, 184, 0.10)',
          'rgba(56, 189, 248, 0.075)'
        );
      }
    }

    // 极轻全幅斜向镜面折痕线（跨左右上下无缝延展）
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.065)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (var fx = baseX - 400; fx <= endX + 400; fx += 210) {
      ctx.moveTo(fx, outY); ctx.lineTo(fx + 520, outY + outH);
      ctx.moveTo(fx + 520, outY); ctx.lineTo(fx, outY + outH);
    }
    ctx.stroke();

    // 3. 沿主战场四边做柔和羽化过渡（向内极柔提亮雾边，取消一切硬红横线和竖线！）
    var feather = 56;
    var gTop = ctx.createLinearGradient(0, bTop, 0, bTop - feather);
    gTop.addColorStop(0, 'rgba(226, 234, 244, 0.24)');
    gTop.addColorStop(1, 'rgba(13, 19, 34, 0)');
    ctx.fillStyle = gTop;
    ctx.fillRect(0, bTop - feather, ww, feather);

    var gBot = ctx.createLinearGradient(0, bBot, 0, bBot + feather);
    gBot.addColorStop(0, 'rgba(226, 234, 244, 0.20)');
    gBot.addColorStop(1, 'rgba(13, 19, 34, 0)');
    ctx.fillStyle = gBot;
    ctx.fillRect(0, bBot, ww, feather);

    var gLeft = ctx.createLinearGradient(0, 0, -feather, 0);
    gLeft.addColorStop(0, 'rgba(226, 234, 244, 0.24)');
    gLeft.addColorStop(1, 'rgba(13, 19, 34, 0)');
    ctx.fillStyle = gLeft;
    ctx.fillRect(-feather, bTop, feather, bH);

    var gRight = ctx.createLinearGradient(ww, 0, ww + feather, 0);
    gRight.addColorStop(0, 'rgba(226, 234, 244, 0.24)');
    gRight.addColorStop(1, 'rgba(13, 19, 34, 0)');
    ctx.fillStyle = gRight;
    ctx.fillRect(ww, bTop, feather, bH);
    ctx.restore();

    // 4. 主战场内缘极淡冷影柔和托边（让白界与暗渊自然融接、干净利落）
    ctx.save();
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.14)';
    ctx.lineWidth = 4;
    ctx.strokeRect(0, bTop, ww, bH);
    ctx.restore();
  };

  // 2D 地平线断面联动：将 3D 地板对应 anchorY 处的永久黑渊投影为横版暗黑青光合金地基断面（严格裁切于 [0, world.width] 内）
  Scene.draw2DGroundCut = function (ctx, camX, anchorY) {
    var ww = (G.CFG && G.CFG.world && G.CFG.world.width) ? G.CFG.world.width : 2160;
    var left = Math.max(0, camX - 1800), right = Math.min(ww, camX + 1800);
    if (right <= left) return;
    var gy = anchorY + 14;
    ctx.save();
    // 素白建筑地基截面
    ctx.fillStyle = '#e5ecf5';
    ctx.fillRect(left, gy, right - left, 12);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(left, gy + 9, right - left, 3);
    ctx.strokeStyle = 'rgba(24, 34, 52, 0.28)';
    ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(left, gy); ctx.lineTo(right, gy); ctx.stroke();

    // 3D 永久黑渊在当前横版切片上的暗黑金属断面投影
    for (var i = 0; i < permanentScars.length; i++) {
      var sc = permanentScars[i];
      var dy = Math.abs(sc.y - anchorY);
      var reach = sc.r + 34;
      if (dy > reach) continue;
      var span = Math.sqrt(Math.max(16, reach * reach - dy * dy));
      var sx = sc.x - span, sw = span * 2;
      if (sx + sw < left || sx > right) continue;
      ctx.fillStyle = '#141c2c';
      ctx.fillRect(sx, gy, sw, 12);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(sx + 2, gy + 4, Math.max(2, sw - 4), 2.2);
      ctx.fillStyle = '#e11d48';
      ctx.fillRect(sx, gy, 2.5, 12);
      ctx.fillRect(sx + sw - 2.5, gy, 2.5, 12);
    }
    ctx.restore();
  };

  // ==================== 1D 纸界联动：声波刻痕 / 弹反与斩杀剖屏 / 退回3D永久一字斩大裂谷 ====================
  Scene.pulse1DWave = function (sPos, amp) {
    var slot = railWaves[railWaveCursor];
    railWaveCursor = (railWaveCursor + 1) % MAX_1D_WAVES;
    slot.active = true;
    slot.s = sPos || 0;
    slot.amp = Math.max(10, Math.min(48, amp || 22));
    slot.maxLife = 0.34;
    slot.life = 0.34;
  };

  Scene.get1DRailWaves = function () {
    return railWaves;
  };

  Scene.get1DRailBoost = function () {
    return splitFlash.railBoost || 0;
  };

  Scene.trigger1DSplitFlash = function (dur, kind, duel) {
    splitFlash.active = true;
    splitFlash.kind = kind || 'finish';
    splitFlash.maxTimer = dur || 0.34;
    splitFlash.timer = splitFlash.maxTimer;
    splitFlash.angle = (duel && isFinite(duel.ux) && isFinite(duel.uy)) ? Math.atan2(duel.uy, duel.ux) : 0;
    if (kind === 'parry') splitFlash.railBoost = 1.0;
  };

  // 1D 决斗结束：沿整条 1D 轨道在 3D 地板永久劈出一道猩红精边暗黑「一字斩大裂谷」
  Scene.stain1DRift = function (x1, y1, x2, y2, halfW, isFinish) {
    var dx = x2 - x1, dy = y2 - y1;
    var len = Math.hypot(dx, dy);
    if (len < 24) return;
    var ux = dx / len, uy = dy / len;
    var nx = -uy, ny = ux;
    var hw = Math.max(12, halfW || (isFinish ? 22 : 15));
    var segs = Math.max(8, Math.min(20, Math.round(len / 34)));
    var topPts = [];
    var botPts = [];
    for (var i = 0; i <= segs; i++) {
      var f = i / segs;
      var env = Math.sin(f * Math.PI);
      var bx = x1 + dx * f, by = y1 + dy * f;
      var jagA = (i === 0 || i === segs) ? 0 : (0.55 + Math.random() * 0.72) * hw * (0.35 + env * 0.75);
      var jagB = (i === 0 || i === segs) ? 0 : (0.55 + Math.random() * 0.72) * hw * (0.35 + env * 0.75);
      topPts.push({ x: bx + nx * jagA, y: by + ny * jagA, rx: bx + nx * (jagA + 2.8), ry: by + ny * (jagA + 2.8) });
      botPts.push({ x: bx - nx * jagB, y: by - ny * jagB, rx: bx - nx * (jagB + 2.8), ry: by - ny * (jagB + 2.8) });
      if (i % 2 === 1) recordPermanentScar(bx, by, hw * 1.4);
    }
    var pad = hw + 36;
    var minX = Math.min(x1, x2) - pad, maxX = Math.max(x1, x2) + pad;
    var minY = Math.min(y1, y2) - pad, maxY = Math.max(y1, y2) + pad;
    forOverlappingChunks(minX, minY, maxX, maxY, function (mctx, rctx, ox, oy) {
      rctx.save();
      rctx.fillStyle = isFinish ? 'rgba(225, 29, 72, 0.84)' : 'rgba(225, 29, 72, 0.65)';
      mctx.save();
      mctx.fillStyle = '#000000';
      var k;
      rctx.beginPath();
      for (k = 0; k < topPts.length; k++) {
        if (k === 0) rctx.moveTo((topPts[k].rx - ox) * STAIN_SCALE, (topPts[k].ry - oy) * STAIN_SCALE);
        else rctx.lineTo((topPts[k].rx - ox) * STAIN_SCALE, (topPts[k].ry - oy) * STAIN_SCALE);
      }
      for (k = botPts.length - 1; k >= 0; k--) {
        rctx.lineTo((botPts[k].rx - ox) * STAIN_SCALE, (botPts[k].ry - oy) * STAIN_SCALE);
      }
      rctx.closePath(); rctx.fill();

      mctx.beginPath();
      for (k = 0; k < topPts.length; k++) {
        if (k === 0) mctx.moveTo((topPts[k].x - ox) * STAIN_SCALE, (topPts[k].y - oy) * STAIN_SCALE);
        else mctx.lineTo((topPts[k].x - ox) * STAIN_SCALE, (topPts[k].y - oy) * STAIN_SCALE);
      }
      for (k = botPts.length - 1; k >= 0; k--) {
        mctx.lineTo((botPts[k].x - ox) * STAIN_SCALE, (botPts[k].y - oy) * STAIN_SCALE);
      }
      mctx.closePath(); mctx.fill();
      mctx.restore();
      rctx.restore();
    });
  };

  // 1D 斩杀/弹反全屏「拉链剖开白幕」瞬间闪现暗黑旧世界
  Scene.draw1DSplitOverlay = function (ctx, viewW, viewH) {
    if (!splitFlash.active || splitFlash.timer <= 0) return;
    var f = clamp(splitFlash.timer / Math.max(0.01, splitFlash.maxTimer), 0, 1);
    var isParry = splitFlash.kind === 'parry';
    var open = Math.sin(f * Math.PI);
    var halfGap = (isParry ? 62 : Math.hypot(viewW, viewH) * 0.28) * open;
    var cx = viewW * 0.5, cy = viewH * 0.5;
    var span = Math.hypot(viewW, viewH) * 0.75;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(splitFlash.angle);
    // 裂口内露出暗夜霓虹网格（旧世界切片）
    ctx.save();
    ctx.beginPath();
    ctx.rect(-span, -halfGap, span * 2, halfGap * 2);
    ctx.clip();
    ctx.fillStyle = 'rgba(13, 20, 34, ' + (0.88 * Math.min(1, open * 1.4)).toFixed(3) + ')';
    ctx.fillRect(-span, -halfGap, span * 2, halfGap * 2);
    ctx.strokeStyle = 'rgba(56, 189, 248, ' + (0.28 * open).toFixed(3) + ')';
    ctx.lineWidth = 1.4;
    for (var gx = -span; gx <= span; gx += 48) {
      ctx.beginPath(); ctx.moveTo(gx, -halfGap); ctx.lineTo(gx, halfGap); ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(251, 191, 36, ' + (0.26 * open).toFixed(3) + ')';
    ctx.beginPath(); ctx.moveTo(-span, 0); ctx.lineTo(span, 0); ctx.stroke();
    ctx.restore();

    // 剖口两侧锐利猩红电弧切边
    ctx.strokeStyle = isParry ? 'rgba(251, 191, 36, ' + (0.9 * f).toFixed(2) + ')' : 'rgba(225, 29, 72, ' + (0.92 * f).toFixed(2) + ')';
    ctx.lineWidth = isParry ? 3.2 : 4.2;
    ctx.beginPath();
    ctx.moveTo(-span, -halfGap); ctx.lineTo(span, -halfGap);
    ctx.moveTo(-span, halfGap); ctx.lineTo(span, halfGap);
    ctx.stroke();
    ctx.restore();
  };

  Scene.update = function (dt, camera, viewW, viewH, rawDt) {
    animTime += dt;
    // 时停静止期间让已发射过的残余弹痕仍保持 0.34x 缓慢自愈消散，避免地面残留杂乱丝网遮挡读弹
    var slashDt = (rawDt != null && rawDt > dt) ? Math.max(dt, rawDt * 0.34) : dt;
    if (activeSlashCount > 0 && slashDt > 0) {
      var alive = 0;
      for (var si = 0; si < MAX_SLASHES; si++) {
        var sl = slashPool[si];
        if (!sl.active) continue;
        sl.life -= slashDt;
        if (sl.life <= 0) {
          sl.active = false;
          sl.life = 0;
        } else {
          alive++;
        }
      }
      activeSlashCount = alive;
    }
    if (activeSkySlitCount > 0 && slashDt > 0) {
      var alive2 = 0;
      for (var s2i = 0; s2i < MAX_SKY_SLITS; s2i++) {
        var sl2 = skySlitPool[s2i];
        if (!sl2.active) continue;
        sl2.life -= slashDt;
        if (sl2.life <= 0) { sl2.active = false; sl2.life = 0; }
        else alive2++;
      }
      activeSkySlitCount = alive2;
    }
    if (dt > 0) {
      for (var w1 = 0; w1 < MAX_1D_WAVES; w1++) {
        if (railWaves[w1].active) {
          railWaves[w1].life -= dt;
          if (railWaves[w1].life <= 0) railWaves[w1].active = false;
        }
      }
      if (splitFlash.active) {
        splitFlash.timer -= dt;
        if (splitFlash.timer <= 0) { splitFlash.active = false; splitFlash.timer = 0; }
      }
      if (splitFlash.railBoost > 0) {
        splitFlash.railBoost = Math.max(0, splitFlash.railBoost - dt * 3.8);
      }
    }
    if (!camera) return;
    if (!dustSeeded) seedDust(camera.x, camera.y, viewW, viewH);

    var halfW = (viewW || 1280) * 0.5 + 110;
    var halfH = (viewH || 720) * 0.5 + 110;
    for (var i = 0; i < dust.length; i++) {
      var m = dust[i];
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      m.phase += dt * 1.9;
      if (m.x < camera.x - halfW) m.x += halfW * 2;
      else if (m.x > camera.x + halfW) m.x -= halfW * 2;
      if (m.y < camera.y - halfH) m.y += halfH * 2;
      else if (m.y > camera.y + halfH) m.y -= halfH * 2;
    }
  };

  Scene.drawArena = function (ctx, camera, viewW, viewH) {
    var w = G.CFG.world;
    if (Scene.drawMirrorDimension3D) Scene.drawMirrorDimension3D(ctx, camera, viewW, viewH);
    var cz = (camera && camera.zoom > 0.1) ? camera.zoom : 1.0;
    var halfW = (viewW * 0.5) / cz + 60;
    var halfH = (viewH * 0.5) / cz + 60;
    var cxMin = clamp(Math.floor((camera.x - halfW) / CHUNK_SIZE), 0, GRID_COLS - 1);
    var cxMax = clamp(Math.floor((camera.x + halfW) / CHUNK_SIZE), 0, GRID_COLS - 1);
    var cyMin = clamp(Math.floor((camera.y - halfH) / CHUNK_SIZE), 0, GRID_ROWS - 1);
    var cyMax = clamp(Math.floor((camera.y + halfH) / CHUNK_SIZE), 0, GRID_ROWS - 1);

    // 视口裁剪绘制双层合成离屏分块（未染色走纯白层，击杀/爆破永久露出 1:1 旧版暗黑科幻层）
    for (var cy = cyMin; cy <= cyMax; cy++) {
      for (var cx = cxMin; cx <= cxMax; cx++) {
        var chunk = getComposedChunk(cx, cy);
        var dw = cx < GRID_COLS - 1 ? CHUNK_SIZE + 1 : CHUNK_SIZE;
        var dh = cy < GRID_ROWS - 1 ? CHUNK_SIZE + 1 : CHUNK_SIZE;
        ctx.drawImage(chunk, cx * CHUNK_SIZE, cy * CHUNK_SIZE, dw, dh);
      }
    }

    // 极细锐利弹道/冲刺空间刀痕（1:1 矢量 clip 露出下方暗黑旧世界，2.5s 优雅收窄白雾愈合）
    if (activeSlashCount > 0) {
      var visMinX = camera.x - halfW - 60;
      var visMaxX = camera.x + halfW + 60;
      var visMinY = camera.y - halfH - 60;
      var visMaxY = camera.y + halfH + 60;
      var hasVisible = false;
      ctx.save();
      ctx.beginPath();
      for (var si = 0; si < MAX_SLASHES; si++) {
        var sl = slashPool[si];
        if (!sl.active || sl.life <= 0) continue;
        if (Math.max(sl.x0, sl.x1) < visMinX || Math.min(sl.x0, sl.x1) > visMaxX ||
            Math.max(sl.y0, sl.y1) < visMinY || Math.min(sl.y0, sl.y1) > visMaxY) continue;
        var frac = clamp(sl.life / Math.max(0.01, sl.maxLife), 0, 1);
        // 尾部随愈合顺滑向前追赶弹头收拢，呈现利落丝带感而非全屏静态黑线
        var healProg = 1 - frac;
        var sx0 = sl.x0 + (sl.x1 - sl.x0) * (healProg * 0.78);
        var sy0 = sl.y0 + (sl.y1 - sl.y0) * (healProg * 0.78);
        var sx1 = sl.x1;
        var sy1 = sl.y1;
        var sdx = sx1 - sx0, sdy = sy1 - sy0;
        var slen = Math.hypot(sdx, sdy);
        if (slen < 2) continue;
        var hw = Math.max(0.45, sl.w * 0.5 * Math.pow(frac, 1.15));
        var px = -sl.uy * hw, py = sl.ux * hw;
        var taper = Math.min(slen * 0.32, 22);
        hasVisible = true;
        if (slen > taper * 2 + 2) {
          ctx.moveTo(sx0, sy0);
          ctx.lineTo(sx0 + sl.ux * taper + px, sy0 + sl.uy * taper + py);
          ctx.lineTo(sx1 - sl.ux * taper + px, sy1 - sl.uy * taper + py);
          ctx.lineTo(sx1, sy1);
          ctx.lineTo(sx1 - sl.ux * taper - px, sy1 - sl.uy * taper - py);
          ctx.lineTo(sx0 + sl.ux * taper - px, sy0 + sl.uy * taper - py);
          ctx.closePath();
        } else {
          var mx = (sx0 + sx1) * 0.5, my = (sy0 + sy1) * 0.5;
          ctx.moveTo(sx0, sy0);
          ctx.lineTo(mx + px, my + py);
          ctx.lineTo(sx1, sy1);
          ctx.lineTo(mx - px, my - py);
          ctx.closePath();
        }
      }
      if (hasVisible) {
        ctx.clip();
        for (var dcy = cyMin; dcy <= cyMax; dcy++) {
          for (var dcx = cxMin; dcx <= cxMax; dcx++) {
            var dChunk = getDarkChunk(dcx, dcy);
            var ddw = dcx < GRID_COLS - 1 ? CHUNK_SIZE + 1 : CHUNK_SIZE;
            var ddh = dcy < GRID_ROWS - 1 ? CHUNK_SIZE + 1 : CHUNK_SIZE;
            ctx.drawImage(dChunk, dcx * CHUNK_SIZE, dcy * CHUNK_SIZE, ddw, ddh);
          }
        }
      }
      ctx.restore();

      // 纤细光洁切口微芒（愈合时平滑淡隐，绝无脏灰外晕）
      if (hasVisible) {
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineWidth = 1.0;
        for (var ri = 0; ri < MAX_SLASHES; ri++) {
          var rsl = slashPool[ri];
          if (!rsl.active || rsl.life <= 0) continue;
          if (Math.max(rsl.x0, rsl.x1) < visMinX || Math.min(rsl.x0, rsl.x1) > visMaxX ||
              Math.max(rsl.y0, rsl.y1) < visMinY || Math.min(rsl.y0, rsl.y1) > visMaxY) continue;
          var rfrac = clamp(rsl.life / Math.max(0.01, rsl.maxLife), 0, 1);
          var rheal = 1 - rfrac;
          ctx.globalAlpha = rfrac * 0.34;
          ctx.strokeStyle = rsl.rim;
          ctx.beginPath();
          ctx.moveTo(rsl.x0 + (rsl.x1 - rsl.x0) * (rheal * 0.78), rsl.y0 + (rsl.y1 - rsl.y0) * (rheal * 0.78));
          ctx.lineTo(rsl.x1, rsl.y1);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    // 动态收容力场边界与可视锚柱（无 shadowBlur）
    var pulse = 0.65 + Math.sin(animTime * 3.2) * 0.35;
    var minX = camera.x - halfW - 60;
    var maxX = camera.x + halfW + 60;
    var minY = camera.y - halfH - 60;
    var maxY = camera.y + halfH + 60;
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 54, 84, ' + (0.18 + pulse * 0.14).toFixed(2) + ')';
    ctx.lineWidth = w.borderWidth + 12;
    ctx.strokeRect(0, 0, w.width, w.height);

    ctx.strokeStyle = 'rgba(255, 86, 112, 0.9)';
    ctx.lineWidth = w.borderWidth;
    ctx.strokeRect(0, 0, w.width, w.height);

    ctx.strokeStyle = 'rgba(255, 224, 230, ' + (0.4 + pulse * 0.35).toFixed(2) + ')';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(2, 2, w.width - 4, w.height - 4);

    // 边界力场节点柱（仅渲染当前视口附近）
    var step = 240;
    ctx.fillStyle = '#24131c';
    ctx.strokeStyle = '#ff5670';
    ctx.lineWidth = 1.6;
    if (minY <= 24) {
      for (var tx = Math.max(0, Math.floor(minX / step) * step); tx <= Math.min(w.width, maxX); tx += step) {
        ctx.fillRect(tx - 6, -4, 12, 10);
        ctx.strokeRect(tx - 6, -4, 12, 10);
      }
    }
    if (maxY >= w.height - 24) {
      for (var bx = Math.max(0, Math.floor(minX / step) * step); bx <= Math.min(w.width, maxX); bx += step) {
        ctx.fillRect(bx - 6, w.height - 6, 12, 10);
        ctx.strokeRect(bx - 6, w.height - 6, 12, 10);
      }
    }
    if (minX <= 24) {
      for (var ly = Math.max(0, Math.floor(minY / step) * step); ly <= Math.min(w.height, maxY); ly += step) {
        ctx.fillRect(-4, ly - 6, 10, 12);
        ctx.strokeRect(-4, ly - 6, 10, 12);
      }
    }
    if (maxX >= w.width - 24) {
      for (var ry = Math.max(0, Math.floor(minY / step) * step); ry <= Math.min(w.height, maxY); ry += step) {
        ctx.fillRect(w.width - 6, ry - 6, 10, 12);
        ctx.strokeRect(w.width - 6, ry - 6, 10, 12);
      }
    }
    // 视口裁剪绘制持久化战场贴花（焦痕/碎甲/契约印记，上限 48 块，零 shadowBlur）
    if (decals.length) {
      ctx.save();
      for (var dci = 0; dci < decals.length; dci++) {
        var dc = decals[dci];
        if (dc.x < minX || dc.x > maxX || dc.y < minY || dc.y > maxY) continue;
        ctx.save();
        ctx.translate(dc.x, dc.y);
        ctx.rotate(dc.angle);
        if (dc.kind === 'scorch') {
          ctx.fillStyle = 'rgba(5, 7, 12, 0.52)';
          ctx.beginPath(); ctx.ellipse(0, 0, dc.r * 1.15, dc.r * 0.85, 0, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = 'rgba(255, 132, 54, 0.22)'; ctx.lineWidth = 1.4;
          ctx.beginPath(); ctx.arc(0, 0, dc.r * 0.62, 0, Math.PI * 2); ctx.stroke();
        } else if (dc.kind === 'relic') {
          ctx.strokeStyle = 'rgba(255, 216, 107, 0.28)'; ctx.lineWidth = 1.6;
          drawPoly(ctx, regularPolyPts(0, 0, dc.r, 6, 0)); ctx.stroke();
          ctx.fillStyle = 'rgba(255, 216, 107, 0.1)';
          ctx.beginPath(); ctx.arc(0, 0, dc.r * 0.45, 0, Math.PI * 2); ctx.fill();
        } else {
          ctx.fillStyle = 'rgba(5, 8, 14, 0.44)';
          ctx.fillRect(-dc.r * 0.55, -dc.r * 0.22, dc.r * 0.9, dc.r * 0.44);
          ctx.fillStyle = dc.color;
          ctx.strokeStyle = INK; ctx.lineWidth = 1.2;
          ctx.beginPath(); ctx.moveTo(-dc.r * 0.4, -3); ctx.lineTo(dc.r * 0.45, 0); ctx.lineTo(-dc.r * 0.15, 5); ctx.closePath();
          ctx.fill(); ctx.stroke();
        }
        ctx.restore();
      }
      ctx.restore();
    }

    ctx.restore();
  };

  Scene.drawAtmosphere = function (ctx) {
    if (!dust.length) return;
    var isDeep = !!(G.M3 && G.M3.deepDiveCount > 0);
    var isDanger = !!(G.M3 && G.M3.wantedActive) || !!(G.BossRadar && G.BossRadar.hasActiveBoss && G.BossRadar.hasActiveBoss());
    ctx.save();
    for (var i = 0; i < dust.length; i++) {
      var m = dust[i];
      var a = m.alpha * (0.65 + Math.sin(m.phase) * 0.35);
      ctx.globalAlpha = a;
      if (isDanger && i % 3 === 0) ctx.fillStyle = '#ff1e3c';
      else if (isDeep && i % 2 === 0) ctx.fillStyle = '#ff3654';
      else ctx.fillStyle = m.kind === 'amber' ? 'rgba(255, 30, 60, 0.42)' : 'rgba(15, 23, 38, 0.22)';
      ctx.fillRect(m.x - m.size * 0.5, m.y - m.size * 0.5, m.size, m.size);
    }
    ctx.restore();
  };

  Scene.drawScreenVignette = function (ctx, viewW, viewH) {
    if (viewW <= 0 || viewH <= 0) return;
    var vig = ensureVignette(viewW, viewH);
    ctx.save();
    ctx.drawImage(vig, 0, 0);
    var isDeep = !!(G.M3 && G.M3.deepDiveCount > 0);
    var isDanger = !!(G.M3 && G.M3.wantedActive) || !!(G.BossRadar && G.BossRadar.hasActiveBoss && G.BossRadar.hasActiveBoss());
    var p = G.game && G.game.player;
    var lowHp = !!(p && G.state === 'PLAYING' && p.stats && p.stats.maxHp > 0 && (p.hp / p.stats.maxHp) <= 0.25);

    if (isDeep) {
      ctx.strokeStyle = 'rgba(196, 107, 255, 0.16)';
      ctx.lineWidth = 10;
      ctx.strokeRect(5, 5, viewW - 10, viewH - 10);
    }
    if (isDanger) {
      var dp = 0.14 + Math.abs(Math.sin(animTime * 4.5)) * 0.14;
      var cl = 26;
      ctx.strokeStyle = 'rgba(255, 54, 84, ' + dp.toFixed(2) + ')';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(10, 10 + cl); ctx.lineTo(10, 10); ctx.lineTo(10 + cl, 10);
      ctx.moveTo(viewW - 10 - cl, 10); ctx.lineTo(viewW - 10, 10); ctx.lineTo(viewW - 10, 10 + cl);
      ctx.moveTo(10, viewH - 10 - cl); ctx.lineTo(10, viewH - 10); ctx.lineTo(10 + cl, viewH - 10);
      ctx.moveTo(viewW - 10 - cl, viewH - 10); ctx.lineTo(viewW - 10, viewH - 10); ctx.lineTo(viewW - 10, viewH - 10 - cl);
      ctx.stroke();
    }
    if (lowHp) {
      var lp = 0.16 + Math.abs(Math.sin(animTime * 6.5)) * 0.18;
      ctx.strokeStyle = 'rgba(255, 42, 68, ' + lp.toFixed(2) + ')';
      ctx.lineWidth = 8;
      ctx.strokeRect(4, 4, viewW - 8, viewH - 8);
    }
    ctx.restore();
  };

  // ==================== 地标 1：5:1 重工业等离子反应堆熔炉 ====================
  Scene.drawFurnace = function (ctx, furnace, elapsed, isNear) {
    if (!furnace) return;
    var t = elapsed || animTime;
    var pulse = 0.65 + Math.sin(t * 4.2) * 0.35;
    var interactR = (G.CFG.m3 && G.CFG.m3.furnace && G.CFG.m3.furnace.interactRadius) || 95;
    var r = furnace.radius || 26;
    var in2D = !!(G.DimCinema && G.DimCinema.isIn2DMode && G.DimCinema.isIn2DMode());
    var inLaneF = !in2D || !G.DimCinema.isPointIn2DLane || G.DimCinema.isPointIn2DLane(furnace.y);
    var fy = in2D ? (inLaneF ? G.DimCinema.st.anchorY : (G.DimCinema.st.anchorY + (furnace.y - G.DimCinema.st.anchorY) * 0.15)) : furnace.y;

    ctx.save();
    if (in2D && !inLaneF) ctx.globalAlpha = 0.2;
    ctx.translate(furnace.x, fy);

    // 交互范围分段战术圈（无 shadowBlur）
    ctx.save();
    ctx.rotate(t * 0.28);
    ctx.strokeStyle = isNear
      ? 'rgba(255, 212, 90, 0.85)'
      : 'rgba(255, 174, 52, ' + (0.28 + pulse * 0.26).toFixed(2) + ')';
    ctx.lineWidth = isNear ? 2.8 : 2.1;
    for (var si = 0; si < 6; si++) {
      var sa = (Math.PI * 2 * si) / 6;
      ctx.beginPath();
      ctx.arc(0, 0, interactR, sa + 0.08, sa + 0.82);
      ctx.stroke();
    }
    ctx.restore();

    // 地面八角工业底座与辐射电缆
    var padPts = regularPolyPts(0, 0, r + 26, 8, Math.PI / 8);
    drawPoly(ctx, padPts);
    ctx.fillStyle = '#141c29';
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.4;
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 168, 52, 0.22)';
    ctx.lineWidth = 2;
    drawPoly(ctx, regularPolyPts(0, 0, r + 20, 8, Math.PI / 8));
    ctx.stroke();

    // 4 条对角线供能电缆与散热翼
    for (var k = 0; k < 4; k++) {
      ctx.save();
      ctx.rotate(Math.PI * 0.25 + k * Math.PI * 0.5);
      // 电缆槽
      ctx.fillStyle = '#2a1d17';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.8;
      ctx.fillRect(r + 2, -5.5, 22, 11);
      ctx.strokeRect(r + 2, -5.5, 22, 11);
      // 铜管亮线
      ctx.fillStyle = '#c47233';
      ctx.fillRect(r + 4, -2.5, 17, 5);
      // 发光散热格
      ctx.fillStyle = 'rgba(255, 152, 42, ' + (0.45 + pulse * 0.4).toFixed(2) + ')';
      ctx.fillRect(r + 7, -1, 10, 2);
      ctx.restore();
    }

    // 2.5D 椭圆接触影
    ctx.fillStyle = 'rgba(4, 6, 12, 0.52)';
    ctx.beginPath();
    ctx.ellipse(0, 14, r * 1.15, r * 0.58, 0, 0, Math.PI * 2);
    ctx.fill();

    // 炉体厚度层（下偏 6px）
    drawPoly(ctx, regularPolyPts(0, 6, r + 2, 8, Math.PI / 8));
    ctx.fillStyle = '#141a26';
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.4;
    ctx.stroke();

    // 炉体顶面装甲
    drawPoly(ctx, regularPolyPts(0, 0, r + 2, 8, Math.PI / 8));
    ctx.fillStyle = '#252f42';
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.4;
    ctx.stroke();

    // 左上切面高光弧
    ctx.strokeStyle = 'rgba(196, 218, 246, 0.25)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, r - 2, Math.PI * 0.85, Math.PI * 1.72);
    ctx.stroke();

    // 内槽熔炉井
    ctx.fillStyle = '#2b130a';
    ctx.strokeStyle = '#ffae34';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.68, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // 多层等离子核心（无 shadowBlur）
    ctx.fillStyle = 'rgba(255, 110, 31, ' + (0.72 + pulse * 0.25).toFixed(2) + ')';
    ctx.beginPath();
    ctx.arc(0, 0, r * (0.56 + pulse * 0.04), 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffbf47';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.36, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#fff5c8';
    ctx.beginPath();
    ctx.arc(-1.5, -1.5, r * (0.18 + pulse * 0.05), 0, Math.PI * 2);
    ctx.fill();

    // 3 段旋转磁约束弧 + 外环工业压力表刻度
    ctx.save();
    ctx.rotate(-t * 1.85);
    ctx.strokeStyle = '#ffd978';
    ctx.lineWidth = 2.2;
    for (var mi = 0; mi < 3; mi++) {
      var ma = (Math.PI * 2 * mi) / 3;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.56, ma, ma + 0.72);
      ctx.stroke();
    }
    ctx.restore();
    ctx.strokeStyle = 'rgba(255, 198, 92, 0.35)';
    ctx.lineWidth = 1.6;
    for (var gti = 0; gti < 8; gti++) {
      var gta = (Math.PI * 0.25) * gti;
      ctx.beginPath();
      ctx.moveTo(Math.cos(gta) * (r + 14), Math.sin(gta) * (r + 14));
      ctx.lineTo(Math.cos(gta) * (r + 20), Math.sin(gta) * (r + 20));
      ctx.stroke();
    }

    // 确定性升腾余烬（纯 elapsed 驱动）
    for (var ei = 0; ei < 6; ei++) {
      var life = (t * 0.8 + ei * 0.167) % 1;
      var ex = Math.sin(ei * 2.1 + t * 2.2) * (10 + ei * 1.5);
      var ey = -4 - life * 34;
      ctx.globalAlpha = (1 - life) * 0.85;
      ctx.fillStyle = ei % 2 === 0 ? '#ffd45a' : '#ff7b29';
      ctx.fillRect(ex - 1.6, ey - 1.6, 3.2, 3.2);
    }
    ctx.globalAlpha = 1;

    // 交互提示横幅
    if (isNear) {
      var label = '[F] 开启 5:1 熔炉';
      ctx.font = '800 13px "Segoe UI","Microsoft YaHei",sans-serif';
      var tw = ctx.measureText(label).width;
      ctx.fillStyle = 'rgba(8, 12, 20, 0.92)';
      ctx.strokeStyle = '#ffae34';
      ctx.lineWidth = 1.6;
      ctx.fillRect(-tw * 0.5 - 11, -r - 40, tw + 22, 25);
      ctx.strokeRect(-tw * 0.5 - 11, -r - 40, tw + 22, 25);
      ctx.fillStyle = '#ffd45a';
      ctx.textAlign = 'center';
      ctx.fillText(label, 0, -r - 23);
    }
    ctx.restore();
  };

  // ==================== 地标 2：撤离能量停机坪 + 四方尖碑 ====================
  Scene.drawBeacon = function (ctx, beacon, wantedActive, elapsed, ambushTriggered, resetFromHalf) {
    if (!beacon) return;
    var bCfg = (G.CFG.m3 && G.CFG.m3.beacon) || { chargeTime: 10 };
    var t = elapsed || animTime;
    var totalTime = beacon.chargeTime || bCfg.chargeTime;
    var frac = clamp(beacon.progress / totalTime, 0, 1);
    var pulse = 0.65 + Math.sin(t * 4.4) * 0.35;
    var r = beacon.radius || 180;

    var mainCol = wantedActive ? '#ff4d5e' : '#2ef5c8';
    var lightCol = wantedActive ? '#ffc2c9' : '#e6fffa';
    var dimRgb = wantedActive ? '255, 77, 94' : '46, 245, 200';
    var in2D = !!(G.DimCinema && G.DimCinema.isIn2DMode && G.DimCinema.isIn2DMode());
    if (in2D) {
      // 方案 A：2D 横版模式下，撤离圈坍缩为高亮「守桥撤离光幕段」
      var inLaneB = !G.DimCinema.isPointIn2DLane || G.DimCinema.isPointIn2DLane(beacon.y);
      var by2 = G.DimCinema.st.anchorY;
      ctx.save();
      if (!inLaneB) ctx.globalAlpha = 0.25;
      ctx.translate(beacon.x, by2);
      // 守桥光幕背景
      ctx.fillStyle = 'rgba(' + dimRgb + ', ' + (0.09 + frac * 0.12).toFixed(2) + ')';
      ctx.fillRect(-r, -135, r * 2, 149);
      // 左右能量边界立柱
      ctx.strokeStyle = mainCol;
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(-r, 14); ctx.lineTo(-r, -135);
      ctx.moveTo(r, 14); ctx.lineTo(r, -135);
      ctx.stroke();
      // 地面发光撤离桥段 + 充能进度条
      ctx.fillStyle = '#0d1522';
      ctx.fillRect(-r, 8, r * 2, 10);
      ctx.fillStyle = mainCol;
      ctx.fillRect(-r, 8, r * 2 * Math.max(0.04, frac), 10);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.8;
      ctx.strokeRect(-r, 8, r * 2, 10);
      // 顶部文字标牌
      ctx.textAlign = 'center';
      ctx.font = '800 15px "Segoe UI","Microsoft YaHei",sans-serif';
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = 'rgba(0,0,0,0.85)';
      var bLbl = !inLaneB
        ? '撤离信标（远纵深 · 切3D前往）'
        : (beacon.progress > 0 ? ('2D守桥撤离 ' + Math.max(0, totalTime - beacon.progress).toFixed(1) + 's') : '2D 撤离/下潜守桥区（站入充能）');
      ctx.strokeText(bLbl, 0, -142);
      ctx.fillStyle = lightCol;
      ctx.fillText(bLbl, 0, -142);
      ctx.restore();
      return;
    }

    ctx.save();
    ctx.translate(beacon.x, beacon.y);

    // 停机坪半透明底面
    ctx.fillStyle = 'rgba(' + dimRgb + ', ' + (0.06 + frac * 0.06 + pulse * 0.03).toFixed(2) + ')';
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();

    // 内层八角停机坪标线
    drawPoly(ctx, regularPolyPts(0, 0, r * 0.72, 8, Math.PI / 8));
    ctx.strokeStyle = 'rgba(' + dimRgb + ', 0.24)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // 旋转遗迹能量环
    ctx.save();
    ctx.rotate(t * (wantedActive ? -0.45 : 0.22));
    ctx.strokeStyle = 'rgba(' + dimRgb + ', 0.2)';
    ctx.lineWidth = 2;
    for (var ri = 0; ri < 8; ri++) {
      var ra = (Math.PI * 2 * ri) / 8;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.46, ra + 0.08, ra + 0.56);
      ctx.stroke();
    }
    ctx.restore();

    // 4 个向内引导箭头（标识进入区域）
    for (var ci = 0; ci < 4; ci++) {
      ctx.save();
      ctx.rotate(ci * Math.PI * 0.5 + Math.PI * 0.25);
      var off = r * 0.84 - pulse * 5;
      ctx.strokeStyle = 'rgba(' + dimRgb + ', ' + (0.36 + pulse * 0.34).toFixed(2) + ')';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(off + 10, -10);
      ctx.lineTo(off, 0);
      ctx.lineTo(off + 10, 10);
      ctx.stroke();
      ctx.restore();
    }

    // 外边界主环
    ctx.strokeStyle = 'rgba(' + dimRgb + ', 0.78)';
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();

    // 50% 伏击警戒刻度（若尚未触发伏击）
    if (!ambushTriggered) {
      ctx.strokeStyle = resetFromHalf ? '#ff9a3d' : 'rgba(255, 212, 90, 0.62)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, r - 12);
      ctx.lineTo(0, r + 5);
      ctx.stroke();
      ctx.font = '800 10px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = resetFromHalf ? '#ff9a3d' : 'rgba(255, 212, 90, 0.72)';
      ctx.fillText('50%', 0, r + 16);
    }

    // 充能激活扩散脉冲环（无 shadowBlur）
    if (beacon.activated && frac > 0) {
      var waveT = (t * 0.9) % 1;
      ctx.strokeStyle = 'rgba(' + dimRgb + ', ' + ((1 - waveT) * 0.32).toFixed(2) + ')';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, 0, 22 + waveT * (r - 28), 0, Math.PI * 2);
      ctx.stroke();
    }

    // 充能进度弧 + 前缘光点
    if (frac > 0) {
      var endAng = -Math.PI * 0.5 + Math.PI * 2 * frac;
      ctx.strokeStyle = 'rgba(' + dimRgb + ', 0.28)';
      ctx.lineWidth = 12;
      ctx.beginPath();
      ctx.arc(0, 0, r - 6, -Math.PI * 0.5, endAng);
      ctx.stroke();

      ctx.strokeStyle = mainCol;
      ctx.lineWidth = 6.5;
      ctx.beginPath();
      ctx.arc(0, 0, r - 6, -Math.PI * 0.5, endAng);
      ctx.stroke();

      var sx = Math.cos(endAng) * (r - 6);
      var sy = Math.sin(endAng) * (r - 6);
      ctx.fillStyle = lightCol;
      ctx.beginPath();
      ctx.arc(sx, sy, 5, 0, Math.PI * 2);
      ctx.fill();
    }

    // 4 座方位方尖碑塔柱（每充能 25% 点亮 1 座并向中心射出光束）
    for (var oi = 0; oi < 4; oi++) {
      var oa = -Math.PI * 0.5 + oi * Math.PI * 0.5;
      var ox = Math.cos(oa) * (r - 4);
      var oy = Math.sin(oa) * (r - 4);
      var lit = frac >= (oi + 1) * 0.25 || (beacon.activated && oi === 0 && frac > 0.02);

      // 能量连束 + 流动菱形脉冲节点
      if (lit) {
        ctx.strokeStyle = 'rgba(' + dimRgb + ', ' + (0.28 + pulse * 0.24).toFixed(2) + ')';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(ox, oy);
        ctx.lineTo(0, 0);
        ctx.stroke();

        ctx.strokeStyle = lightCol;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(ox, oy);
        ctx.lineTo(0, 0);
        ctx.stroke();

        var pFrac = (t * 1.35 + oi * 0.25) % 1;
        var px = ox * (1 - pFrac);
        var py = oy * (1 - pFrac);
        ctx.fillStyle = lightCol;
        ctx.strokeStyle = INK;
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(px, py - 4.5); ctx.lineTo(px + 4.5, py); ctx.lineTo(px, py + 4.5); ctx.lineTo(px - 4.5, py);
        ctx.closePath(); ctx.fill(); ctx.stroke();
      }

      // 方尖碑塔基（硬描边）
      ctx.save();
      ctx.translate(ox, oy);
      ctx.fillStyle = 'rgba(4, 6, 12, 0.5)';
      ctx.beginPath();
      ctx.ellipse(0, 8, 13, 6, 0, 0, Math.PI * 2);
      ctx.fill();

      drawPoly(ctx, [
        { x: 0, y: -15 },
        { x: 10, y: -4 },
        { x: 10, y: 7 },
        { x: -10, y: 7 },
        { x: -10, y: -4 }
      ]);
      ctx.fillStyle = '#1b2434';
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.2;
      ctx.stroke();

      // 塔芯水晶
      ctx.fillStyle = lit ? mainCol : '#2b394e';
      ctx.beginPath();
      ctx.moveTo(0, -10);
      ctx.lineTo(4.5, -2);
      ctx.lineTo(0, 3);
      ctx.lineTo(-4.5, -2);
      ctx.closePath();
      ctx.fill();
      if (lit) {
        ctx.fillStyle = lightCol;
        ctx.beginPath();
        ctx.arc(0, -3, 2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 中心发射塔基座
    ctx.fillStyle = 'rgba(4, 6, 12, 0.5)';
    ctx.beginPath();
    ctx.ellipse(0, 12, 24, 11, 0, 0, Math.PI * 2);
    ctx.fill();

    drawPoly(ctx, regularPolyPts(0, 4, 22, 6, Math.PI / 6));
    ctx.fillStyle = '#141c2b';
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.2;
    ctx.stroke();

    drawPoly(ctx, regularPolyPts(0, 0, 20, 6, Math.PI / 6));
    ctx.fillStyle = '#202d42';
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.2;
    ctx.stroke();

    // 升腾光环（无 shadowBlur）
    ctx.strokeStyle = 'rgba(' + dimRgb + ', ' + (0.28 + pulse * 0.25).toFixed(2) + ')';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(0, 0, 15 + pulse * 4, 0, Math.PI * 2);
    ctx.stroke();

    // 核心棱晶
    var bob = Math.sin(t * 3.8) * 2.5;
    drawPoly(ctx, [
      { x: 0, y: -16 + bob },
      { x: 10, y: -2 + bob },
      { x: 0, y: 10 + bob },
      { x: -10, y: -2 + bob }
    ]);
    ctx.fillStyle = mainCol;
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = lightCol;
    ctx.beginPath();
    ctx.arc(-1, -3 + bob, 4.2, 0, Math.PI * 2);
    ctx.fill();

    // 高对比度倒计时与状态标签
    ctx.textAlign = 'center';
    if (beacon.progress > 0) {
      var remain = Math.max(0, totalTime - beacon.progress);
      ctx.font = '900 24px "Segoe UI", sans-serif';
      ctx.lineWidth = 4.5;
      ctx.strokeStyle = INK;
      ctx.strokeText(remain.toFixed(1) + 's', 0, -28);
      ctx.fillStyle = wantedActive ? '#ff8a97' : '#8efce4';
      ctx.fillText(remain.toFixed(1) + 's', 0, -28);

      ctx.font = '800 11px "Segoe UI","Microsoft YaHei",sans-serif';
      ctx.strokeText(wantedActive ? '红光通缉 · 守住阵地' : '撤离充能中', 0, -52);
      ctx.fillStyle = wantedActive ? '#ff6b7a' : '#7df2dc';
      ctx.fillText(wantedActive ? '红光通缉 · 守住阵地' : '撤离充能中', 0, -52);
    } else {
      ctx.font = '800 13px "Segoe UI","Microsoft YaHei",sans-serif';
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = INK;
      var hint = resetFromHalf ? '重新进圈将触发伏击' : '撤离信标 · 踏入启动';
      ctx.strokeText(hint, 0, -26);
      ctx.fillStyle = resetFromHalf ? '#ff9a3d' : '#2ef5c8';
      ctx.fillText(hint, 0, -26);
    }

    ctx.restore();
  };

  // ==================== 空投着陆预警框（无 shadowBlur） ====================
  Scene.drawPendingAirdrop = function (ctx, drop, elapsed) {
    if (!drop) return;
    var isAmbush = drop.kind === 'ambush';
    var ratio = clamp(drop.timer / Math.max(0.001, drop.maxTimer), 0, 1);
    var outerR = isAmbush ? 30 : 46;
    var minR = isAmbush ? 8 : 10;
    var innerR = minR + (outerR - minR) * ratio;
    var col = isAmbush ? '#ff9a3d' : '#ff4d5e';
    var rgb = isAmbush ? '255, 154, 61' : '255, 77, 94';
    var t = elapsed || animTime;

    ctx.save();
    ctx.translate(drop.x, drop.y);

    // 垂直降落信标束
    var beamH = 140 * (0.4 + ratio * 0.6);
    var grad = ctx.createLinearGradient(0, -beamH, 0, 0);
    grad.addColorStop(0, 'rgba(' + rgb + ', 0)');
    grad.addColorStop(1, 'rgba(' + rgb + ', 0.28)');
    ctx.fillStyle = grad;
    ctx.fillRect(-3.5, -beamH, 7, beamH);

    // 警示底盘
    ctx.fillStyle = 'rgba(' + rgb + ', 0.14)';
    ctx.beginPath();
    ctx.arc(0, 0, outerR, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(' + rgb + ', 0.6)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, outerR, 0, Math.PI * 2);
    ctx.stroke();

    // 收缩触发圈
    ctx.strokeStyle = col;
    ctx.lineWidth = isAmbush ? 2.6 : 3;
    ctx.beginPath();
    ctx.arc(0, 0, innerR, 0, Math.PI * 2);
    ctx.stroke();

    // 旋转锁定角标
    ctx.save();
    ctx.rotate(t * (isAmbush ? 2.4 : -2.8));
    ctx.strokeStyle = isAmbush ? '#ffd45a' : '#ff9ca6';
    ctx.lineWidth = 2;
    var br = outerR + 3;
    for (var i = 0; i < 4; i++) {
      var a = i * Math.PI * 0.5;
      ctx.beginPath();
      ctx.arc(0, 0, br, a - 0.18, a + 0.18);
      ctx.stroke();
    }
    ctx.restore();

    // 中心十字
    ctx.strokeStyle = col;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-7, 0); ctx.lineTo(7, 0);
    ctx.moveTo(0, -7); ctx.lineTo(0, 7);
    ctx.stroke();

    ctx.font = '800 12px "Segoe UI","Microsoft YaHei",sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 3;
    ctx.strokeStyle = INK;
    var lbl = isAmbush ? '伏击空降' : '空投追猎';
    ctx.strokeText(lbl, 0, -outerR - 7);
    ctx.fillStyle = isAmbush ? '#ffd45a' : '#ff8a97';
    ctx.fillText(lbl, 0, -outerR - 7);
    ctx.restore();
  };
})();
