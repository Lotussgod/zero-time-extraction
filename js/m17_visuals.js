/* js/m17_visuals.js — M17 美漫网点2D背景 / 折纸鬼面纸片卡 / 260px空间裂缝黑闪 / 2D双段侧视骨架 / 双子锁链激光 / 1D宣纸弹反标尺 */
(function (G) {
  'use strict';

  var INK = '#0A0D12';
  var _vPt = { x: 0, y: 0 };
  var _vPt2 = { x: 0, y: 0 };
  var _halftonePat = null;
  var _halftoneInit = false;

  // Q16=C：一次性预烘焙离屏网点纹理（零每帧分配、零 getImageData）
  function getHalftonePattern(ctx) {
    if (_halftoneInit) return _halftonePat;
    _halftoneInit = true;
    try {
      if (typeof document !== 'undefined' && document.createElement && ctx && ctx.createPattern) {
        var tile = document.createElement('canvas');
        tile.width = 24;
        tile.height = 24;
        var tctx = tile.getContext && tile.getContext('2d');
        if (tctx) {
          tctx.clearRect(0, 0, 24, 24);
          tctx.fillStyle = 'rgba(244, 241, 234, 0.11)';
          tctx.beginPath();
          tctx.arc(6, 6, 2.2, 0, Math.PI * 2);
          tctx.arc(18, 18, 2.2, 0, Math.PI * 2);
          tctx.fill();
          tctx.fillStyle = 'rgba(255, 54, 84, 0.08)';
          tctx.beginPath();
          tctx.arc(18, 6, 1.5, 0, Math.PI * 2);
          tctx.arc(6, 18, 1.5, 0, Math.PI * 2);
          tctx.fill();
          _halftonePat = ctx.createPattern(tile, 'repeat');
        }
      }
    } catch (e) {
      _halftonePat = null;
    }
    return _halftonePat;
  }

  // 2D 暗夜赛博都市底层天幕（隐藏在纯白建筑幕墙之下，被 2D 枪火与击杀撕开露出！）
  function drawDarkCyberBackdrop(ctx, camX, viewW, viewH, alpha, clock) {
    var horizonY = viewH * 0.56;
    var px = (camX || 0) * 0.18;

    ctx.save();
    ctx.globalAlpha = alpha;
    // 1. 深靛夜幕与冷暗蓝地平
    ctx.fillStyle = '#0d1424';
    ctx.fillRect(0, 0, viewW, horizonY);
    ctx.fillStyle = '#111a2d';
    ctx.fillRect(0, horizonY, viewW, viewH - horizonY);

    // 2. 暗夜霓虹斜切探照光柱（青/洋红双色）
    var beamStep = 320;
    var bx0 = -(((px * 0.55) % beamStep) + beamStep) % beamStep;
    for (var bx = bx0 - beamStep; bx < viewW + beamStep; bx += beamStep) {
      var bIdx = Math.abs(Math.floor((bx + px * 0.55) / beamStep));
      ctx.fillStyle = (bIdx % 2 === 0) ? 'rgba(56, 189, 248, 0.13)' : 'rgba(244, 63, 94, 0.11)';
      ctx.beginPath();
      ctx.moveTo(bx, 0); ctx.lineTo(bx + 92, 0);
      ctx.lineTo(bx - 64, horizonY); ctx.lineTo(bx - 126, horizonY);
      ctx.closePath();
      ctx.fill();
    }

    // 3. 暗黑霓虹摩天楼群 + 发光窗格矩阵
    var step = 190;
    var sx0 = -((px % step) + step) % step;
    for (var x = sx0 - step; x < viewW + step; x += step) {
      var idx = Math.abs(Math.floor((x + px) / step));
      var bh = 74 + (idx % 4) * 38;
      var bw = 54 + (idx % 3) * 18;
      ctx.fillStyle = '#162034';
      ctx.strokeStyle = (idx % 2 === 0) ? 'rgba(56, 189, 248, 0.55)' : 'rgba(251, 191, 36, 0.45)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(x, horizonY);
      ctx.lineTo(x, horizonY - bh);
      ctx.lineTo(x + bw - 14, horizonY - bh);
      ctx.lineTo(x + bw, horizonY - bh + 16);
      ctx.lineTo(x + bw, horizonY);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // 发光霓虹窗格
      ctx.fillStyle = (idx % 3 === 0) ? 'rgba(251, 191, 36, 0.55)' : 'rgba(56, 189, 248, 0.48)';
      for (var wy = horizonY - bh + 18; wy < horizonY - 12; wy += 16) {
        ctx.fillRect(x + 11, wy, bw - 24, 3.5);
      }
      ctx.fillStyle = (idx % 3 === 0) ? '#ff2a4b' : '#38bdf8';
      ctx.fillRect(x + 3, horizonY - bh + 3, 3.5, bh - 12);
    }

    // 4. 复古美漫网点叠加
    var pat = getHalftonePattern(ctx);
    if (pat) {
      ctx.fillStyle = pat;
      ctx.fillRect(0, 0, viewW, horizonY);
    }

    // 5. 荧光青暗夜地平线
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(0, horizonY - 1.5, viewW, 2.5);
    ctx.fillStyle = 'rgba(251, 191, 36, 0.65)';
    ctx.fillRect(0, horizonY + 1.5, viewW, 1.5);
    ctx.restore();
  }

  // SUPERHOT 极简纯白赛博建筑 2D 横版天幕（洁白建筑表层 + 被枪火与击杀撕开露出暗夜赛博都市天窗！）
  function drawSpiderVerseBackdrop(ctx, camX, viewW, viewH, alpha, clock) {
    var horizonY = viewH * 0.56;
    var px = (camX || 0) * 0.18;

    ctx.save();
    ctx.globalAlpha = alpha;
    // 1. 柔雾建筑天幕与淡雾银地平
    ctx.fillStyle = '#e7edf4';
    ctx.fillRect(0, 0, viewW, horizonY);
    ctx.fillStyle = '#d9e1ec';
    ctx.fillRect(0, horizonY, viewW, viewH - horizonY);

    // 2. 几何斜切光影面
    ctx.fillStyle = '#dfe6f0';
    ctx.beginPath();
    ctx.moveTo(0, horizonY * 0.24);
    ctx.lineTo(viewW * 0.68, 0);
    ctx.lineTo(viewW * 0.90, horizonY);
    ctx.lineTo(0, horizonY);
    ctx.closePath();
    ctx.fill();

    // 3. 极浅建筑斜光束
    ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
    var beamStep = 340;
    var bx0 = -(((px * 0.55) % beamStep) + beamStep) % beamStep;
    for (var bx = bx0 - beamStep; bx < viewW + beamStep; bx += beamStep) {
      ctx.beginPath();
      ctx.moveTo(bx, 0);
      ctx.lineTo(bx + 86, 0);
      ctx.lineTo(bx - 64, horizonY);
      ctx.lineTo(bx - 122, horizonY);
      ctx.closePath();
      ctx.fill();
    }

    // 4. 远景柔白建筑剪影（雾灰边 + 柔和珊瑚/冰蓝切角）
    var step = 190;
    var sx0 = -((px % step) + step) % step;
    for (var x = sx0 - step; x < viewW + step; x += step) {
      var idx = Math.abs(Math.floor((x + px) / step));
      var bh = 74 + (idx % 4) * 38;
      var bw = 54 + (idx % 3) * 18;
      ctx.fillStyle = '#f3f6fa';
      ctx.strokeStyle = 'rgba(24, 34, 52, 0.22)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(x, horizonY);
      ctx.lineTo(x, horizonY - bh);
      ctx.lineTo(x + bw - 14, horizonY - bh);
      ctx.lineTo(x + bw, horizonY - bh + 16);
      ctx.lineTo(x + bw, horizonY);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = (idx % 3 === 0) ? 'rgba(225, 29, 72, 0.62)' : (idx % 3 === 1 ? 'rgba(14, 165, 233, 0.38)' : '#cbd5e1');
      ctx.fillRect(x + 3, horizonY - bh + 3, 3.5, bh - 12);
    }

    // 5. 柔和深灰 + 淡珊瑚地平分割线
    ctx.fillStyle = '#334155';
    ctx.fillRect(0, horizonY - 1.5, viewW, 3);
    ctx.fillStyle = 'rgba(225, 29, 72, 0.55)';
    ctx.fillRect(0, horizonY + 1.5, viewW, 1.5);
    ctx.restore();

    // 6. 2D 色彩剥夺撕裂层：通过矢量 clip 将暗夜赛博都市精准透出在击杀天窗与 2.5s 弹道刀缝内！
    if (G.Scene && G.Scene.has2DSkyTears && G.Scene.has2DSkyTears()) {
      ctx.save();
      ctx.beginPath();
      if (G.Scene.build2DSkyTearClipPath(ctx, viewW, viewH)) {
        ctx.clip();
        drawDarkCyberBackdrop(ctx, camX, viewW, viewH, alpha, clock);
      }
      ctx.restore();
      G.Scene.draw2DSkyTearRims(ctx, viewW, viewH, alpha);
    }
  }

  // Q15=C：折纸鬼面版画纸片卡（2~3 个锐角折纸棱面 + 折痕虚线 + 鬼面裂目，极致黑白红版画冲突）
  function drawOrigamiPaperCard(ctx, vx, vy, radius, seed, isBullet, clock, isBossDomain) {
    var floatY = Math.sin((clock || 0) * 2.6 + (seed || 0) * 1.7) * 3.5;
    var tilt = Math.sin((seed || 0) * 2.9) * 0.24;
    var w = isBullet ? Math.max(11, radius * 2.2) : Math.max(26, radius * 1.9);
    var h = isBullet ? Math.max(15, radius * 2.8) : Math.max(36, radius * 2.45);
    var hw = w * 0.5, hh = h * 0.5;
    var accent = isBossDomain ? '#ff2a4b' : '#d62839';

    ctx.save();
    ctx.translate(vx, vy + floatY);
    ctx.rotate(tilt);
    ctx.transform(1, 0.12, -0.18, 0.80, 0, 0);

    // 棱面 1：象牙和纸主折面
    ctx.fillStyle = isBossDomain ? '#f0e2e2' : '#f4efe4';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(0, -hh);
    ctx.lineTo(hw, -hh * 0.28);
    ctx.lineTo(hw * 0.68, hh);
    ctx.lineTo(-hw * 0.68, hh);
    ctx.lineTo(-hw, -hh * 0.28);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // 棱面 2：深灰炭墨阴影折角（右翼立体折痕）
    ctx.fillStyle = '#c8c2b6';
    ctx.beginPath();
    ctx.moveTo(0, -hh);
    ctx.lineTo(hw, -hh * 0.28);
    ctx.lineTo(0, hh * 0.15);
    ctx.closePath();
    ctx.fill();

    // 棱面 3：暗黑尖角下折面
    ctx.fillStyle = '#1b1f2a';
    ctx.beginPath();
    ctx.moveTo(-hw * 0.68, hh);
    ctx.lineTo(0, hh * 0.15);
    ctx.lineTo(hw * 0.68, hh);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // 折痕虚线
    ctx.strokeStyle = 'rgba(10, 13, 18, 0.55)';
    ctx.lineWidth = 1.2;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(0, -hh); ctx.lineTo(0, hh);
    ctx.moveTo(-hw, -hh * 0.28); ctx.lineTo(hw, -hh * 0.28);
    ctx.stroke();
    ctx.setLineDash([]);

    // 鬼面双裂目（子弹用菱形红印，敌人用锐角鬼面裂目）
    ctx.fillStyle = accent;
    if (isBullet) {
      ctx.beginPath();
      ctx.moveTo(0, -4); ctx.lineTo(3.5, 0); ctx.lineTo(0, 4); ctx.lineTo(-3.5, 0);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.moveTo(-hw * 0.52, -hh * 0.15);
      ctx.lineTo(-hw * 0.14, -hh * 0.02);
      ctx.lineTo(-hw * 0.44, hh * 0.08);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(hw * 0.52, -hh * 0.15);
      ctx.lineTo(hw * 0.14, -hh * 0.02);
      ctx.lineTo(hw * 0.44, hh * 0.08);
      ctx.closePath();
      ctx.fill();
      // 额心朱砂折印
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.moveTo(0, -hh * 0.66); ctx.lineTo(3.2, -hh * 0.42); ctx.lineTo(0, -hh * 0.24); ctx.lineTo(-3.2, -hh * 0.42);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  // Q17=B：黑闪 260px 空间裂缝撕裂（沿弹道锯齿黑虚空裂缝 + 猩红电锯齿 + 0.06s 音画死寂质感）
  function drawBlackFlashRift(ctx, x, y, rot, frac, label) {
    var f = Math.max(0, Math.min(1, frac || 0));
    var openT = Math.min(1, (1 - f) * 6.0 + 0.35);
    var halfLen = 130 * openT; // 总长 260px
    var halfW = 19 * f + 3;
    var jitter = Math.sin(f * 58) * 5;

    ctx.save();
    ctx.globalAlpha = Math.min(1, f * 1.6);
    ctx.translate(x, y);
    ctx.rotate(rot || 0);

    // 1. 外缘高速抖动猩红电锯齿
    ctx.strokeStyle = '#ff2a4b';
    ctx.lineWidth = 4.2;
    ctx.beginPath();
    ctx.moveTo(-halfLen - 10, 0);
    ctx.lineTo(-halfLen * 0.65, -halfW - jitter);
    ctx.lineTo(-halfLen * 0.30, -halfW * 0.5 + jitter);
    ctx.lineTo(0, -halfW * 1.25 - jitter * 0.7);
    ctx.lineTo(halfLen * 0.35, -halfW * 0.6 + jitter);
    ctx.lineTo(halfLen * 0.70, -halfW + jitter * 0.5);
    ctx.lineTo(halfLen + 10, 0);
    ctx.lineTo(halfLen * 0.68, halfW - jitter);
    ctx.lineTo(halfLen * 0.32, halfW * 0.5 + jitter);
    ctx.lineTo(0, halfW * 1.22 + jitter * 0.6);
    ctx.lineTo(-halfLen * 0.35, halfW * 0.6 - jitter);
    ctx.lineTo(-halfLen * 0.68, halfW + jitter * 0.5);
    ctx.closePath();
    ctx.stroke();

    // 2. 纯黑虚空裂缝本体
    ctx.fillStyle = '#05060a';
    ctx.beginPath();
    ctx.moveTo(-halfLen, 0);
    ctx.lineTo(-halfLen * 0.52, -halfW * 0.78);
    ctx.lineTo(0, -halfW);
    ctx.lineTo(halfLen * 0.52, -halfW * 0.74);
    ctx.lineTo(halfLen, 0);
    ctx.lineTo(halfLen * 0.52, halfW * 0.74);
    ctx.lineTo(0, halfW);
    ctx.lineTo(-halfLen * 0.52, halfW * 0.78);
    ctx.closePath();
    ctx.fill();

    // 3. 裂缝内芯白红电弧丝
    ctx.strokeStyle = '#fff0f3';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-halfLen * 0.85, 0);
    ctx.lineTo(-halfLen * 0.3, jitter * 0.5);
    ctx.lineTo(halfLen * 0.25, -jitter * 0.5);
    ctx.lineTo(halfLen * 0.85, 0);
    ctx.stroke();

    // 4. 醒目黑红硬墨字样
    ctx.rotate(-(rot || 0));
    ctx.font = '900 19px "Segoe UI","Microsoft YaHei",sans-serif';
    ctx.textAlign = 'center';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 5;
    ctx.strokeText(label || '黑闪!', 0, -28);
    ctx.fillStyle = '#ff2a4b';
    ctx.fillText(label || '黑闪!', 0, -28);
    ctx.restore();
  }

  // Q18=A：2D 态专属侧视双段骨架（躯干直立左右翻转 + 独立双臂/武器随 aimAngle 俯仰 + 动态摆腿/跳跃蜷缩/下砸竖劈）
  function draw2DSideHero(ctx, p, isSentry, erosion) {
    var cine = G.DimCinema;
    var pv = (cine && cine.worldToVisual) ? cine.worldToVisual(p.x, p.y, Math.max(0, p.z || 0), _vPt) : { x: p.x, y: p.y };
    var gv = (cine && cine.worldToVisual) ? cine.worldToVisual(p.x, p.y, 0, _vPt2) : { x: p.x, y: p.y };
    var aim = isFinite(p.aimAngle) ? p.aimAngle : 0;
    var face = (Math.cos(aim) >= 0) ? 1 : -1;
    var localAim = (face === 1) ? aim : (Math.PI - aim);
    while (localAim > Math.PI) localAim -= Math.PI * 2;
    while (localAim < -Math.PI) localAim += Math.PI * 2;

    var inAir = (p.z || 0) > 4;
    var slamming = !!(cine && cine.st && cine.st.slamming);
    var runSpd = Math.min(1, Math.abs(p.vx || 0) / 240);
    var t = p.animTime || 0;
    var stride = inAir ? 0 : Math.sin(t * 14) * runSpd;
    var flash = p.hitFlash > 0;
    var goldSkin = !!(G.M17Arsenal && G.M17Arsenal.hasGoldWeaponSkin && G.M17Arsenal.hasGoldWeaponSkin());

    var heroPal = {
      rifleman: { body: '#2c68d8', trim: '#7ef3ff', visor: '#ffd86b' },
      shotgun:  { body: '#d8562c', trim: '#ffd166', visor: '#fff2a6' },
      archer:   { body: '#1f8a6e', trim: '#6ef7c8', visor: '#b8ffea' },
      sentry:   { body: '#161224', trim: (erosion >= 100 ? '#ff4d5e' : '#ffd24a'), visor: '#ffd24a' }
    }[isSentry ? 'sentry' : (p.heroId || 'rifleman')] || { body: '#2c68d8', trim: '#7ef3ff', visor: '#ffd86b' };

    // 地面投影
    var shSc = 1 / (1 + Math.max(0, p.z || 0) * 0.011);
    ctx.save();
    ctx.fillStyle = 'rgba(4, 6, 12, 0.50)';
    ctx.beginPath();
    ctx.ellipse(gv.x, gv.y + 13, 16 * shSc, 5.5 * shSc, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.translate(pv.x, pv.y);
    if (p.shield > 0) {
      ctx.strokeStyle = 'rgba(78, 242, 255, 0.55)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, -4, (p.radius || 16) + 7, 0, Math.PI * 2); ctx.stroke();
    }
    if (p.dashInvuln > 0 || p.protectInvuln > 0) {
      ctx.strokeStyle = '#ffd166';
      ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.arc(0, -4, (p.radius || 16) + 10, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.scale(face * (p.squashX || 1), p.squashY || 1);

    // 1. 披风/围巾尾拖（随跑跳飘扬）
    var capeFlap = Math.sin(t * 10) * (3 + runSpd * 4);
    ctx.fillStyle = flash ? '#ffffff' : (isSentry ? '#0b0814' : heroPal.trim);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-4, -10);
    ctx.quadraticCurveTo(-18, -8 + capeFlap, -26 - runSpd * 7, 2 + capeFlap);
    ctx.lineTo(-16, 7 - capeFlap * 0.5);
    ctx.lineTo(-4, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // 2. 双段腿部骨架（大腿 + 小腿；空中蜷缩、下砸竖劈、地面迈步）
    var drawLeg = function (hipX, phase, dark) {
      var thAng = slamming ? 0.55 : (inAir ? -0.75 : phase * 0.85);
      var knAng = slamming ? 0.20 : (inAir ? 1.35 : (phase > 0 ? 0.35 : 0.75));
      var kx = hipX + Math.sin(thAng) * 9;
      var ky = 4 + Math.cos(thAng) * 9;
      var fx = kx + Math.sin(thAng - knAng) * 9;
      var fy = ky + Math.cos(thAng - knAng) * 9;
      ctx.strokeStyle = INK; ctx.lineWidth = 6; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(hipX, 4); ctx.lineTo(kx, ky); ctx.lineTo(fx, fy); ctx.stroke();
      ctx.strokeStyle = flash ? '#ffffff' : (dark ? '#1a2233' : heroPal.body); ctx.lineWidth = 3.2;
      ctx.stroke();
    };
    drawLeg(-3, -stride, true);
    drawLeg(3, stride, false);

    // 3. 直立躯干（绝不倒立旋转！）
    ctx.fillStyle = flash ? '#ffffff' : heroPal.body;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-7, -12); ctx.lineTo(8, -12); ctx.lineTo(6, 5); ctx.lineTo(-6, 5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = heroPal.trim;
    ctx.fillRect(-5, -4, 10, 3);

    // 4. 头部与高光护目镜
    ctx.fillStyle = flash ? '#ffffff' : (isSentry ? '#ffd24a' : '#dce6f5');
    ctx.beginPath();
    ctx.arc(1, -18, 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = heroPal.visor;
    ctx.fillRect(2, -20.5, 6.5, 4);
    ctx.strokeRect(2, -20.5, 6.5, 4);

    // 5. 独立双臂 + 武器随鼠标俯仰
    ctx.save();
    ctx.translate(2, -7);
    ctx.rotate(localAim);
    var rec = -(p.recoilOffset || 0);
    ctx.fillStyle = goldSkin ? '#ffd86b' : '#1b2333';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.2;
    ctx.fillRect(2 + rec, -4, 21, 7.5);
    ctx.strokeRect(2 + rec, -4, 21, 7.5);
    ctx.fillStyle = goldSkin ? '#fff6bd' : heroPal.trim;
    ctx.fillRect(6 + rec, -2, 14, 3);
    if (p.muzzleFlash > 0) {
      ctx.fillStyle = '#fff4a8';
      ctx.beginPath();
      ctx.moveTo(23 + rec, -5); ctx.lineTo(38 + rec, 0); ctx.lineTo(23 + rec, 5);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // 下砸金色竖劈光弧
    if (slamming) {
      ctx.strokeStyle = '#ffd166';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 8, 22, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Q19=C：双子血银锁链 & 二命横贯战场激光绊线
  function drawTwinChain(ctx, crimson, silver, isLaserHot, elapsed) {
    var cine = G.DimCinema;
    var p1 = (cine && cine.worldToVisual) ? cine.worldToVisual(crimson.x, crimson.y, crimson.z || 0, _vPt) : { x: crimson.x, y: crimson.y };
    var p2 = (cine && cine.worldToVisual) ? cine.worldToVisual(silver.x, silver.y, silver.z || 0, _vPt2) : { x: silver.x, y: silver.y };
    var dx = p2.x - p1.x, dy = p2.y - p1.y;
    var len = Math.hypot(dx, dy) || 1;
    var nx = -dy / len, ny = dx / len;
    var segs = 12;

    ctx.save();
    if (isLaserHot) {
      // 二命激光绊线：猩红灼热核心 + 锯齿外电弧
      ctx.strokeStyle = INK;
      ctx.lineWidth = 14;
      ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
      ctx.strokeStyle = '#ff2a4b';
      ctx.lineWidth = 7.5 + Math.sin(elapsed * 26) * 2;
      ctx.stroke();
      ctx.strokeStyle = '#fff2c2';
      ctx.lineWidth = 2.6;
      ctx.stroke();
    } else {
      // 双生律动血银锁链
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      for (var i = 1; i < segs; i++) {
        var f = i / segs;
        var wave = Math.sin(f * Math.PI) * Math.sin(elapsed * 7 + i * 0.9) * 10;
        ctx.lineTo(p1.x + dx * f + nx * wave, p1.y + dy * f + ny * wave);
      }
      ctx.lineTo(p2.x, p2.y);
      ctx.strokeStyle = INK; ctx.lineWidth = 7; ctx.stroke();
      ctx.strokeStyle = '#9bb4d4'; ctx.lineWidth = 3; ctx.stroke();
      ctx.strokeStyle = '#ff4d67'; ctx.lineWidth = 1.4; ctx.setLineDash([8, 8]); ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();
  }

  // 1D 纸界色彩剥夺：「万物归白 · 一线独黑」— 纯白宣纸抽色遮罩 + 撕开旧暗影霓虹的唯一裂缝 + 一维声波刀口
  function drawBrushstroke1DRail(ctx, duel, player) {
    var d = duel;
    var x1 = d.ox + d.ux * d.minS, y1 = d.oy + d.uy * d.minS;
    var x2 = d.ox + d.ux * d.maxS, y2 = d.oy + d.uy * d.maxS;
    var px = -d.uy, py = d.ux;
    var boost = (G.Scene && G.Scene.get1DRailBoost) ? G.Scene.get1DRailBoost() : 0;
    var halfW = 28 + boost * 36;
    var isDanger = (d.aiState === 'TELEGRAPH' || d.aiState === 'CHARGE' || d.aiState === 'FEINT');
    var parryHot = (d.aiState === 'TELEGRAPH' && d.aiTimer <= 0.22) || (d.aiState === 'CHARGE');
    var waves = (G.Scene && G.Scene.get1DRailWaves) ? G.Scene.get1DRailWaves() : null;

    ctx.save();
    // 0. 全场压白宣纸幕（抽干周围 3D 杂色，突出唯一一条撕开的暗影一维长缝）
    ctx.fillStyle = d.isBossCrimson ? 'rgba(248, 242, 244, 0.78)' : 'rgba(246, 249, 253, 0.80)';
    ctx.fillRect(d.ox - 2400, d.oy - 2400, 4800, 4800);

    // 1. 构建锯齿撕裂的 1D 暗黑旧世界裂缝多边形（含动态声波刻痕）
    var steps = 18, i, f, sCur, jag, bx, by, wBoost;
    ctx.beginPath();
    ctx.moveTo(x1 - d.ux * 18, y1 - d.uy * 18);
    for (i = 0; i <= steps; i++) {
      f = i / steps;
      sCur = d.minS + (d.maxS - d.minS) * f;
      jag = ((i * 19) % 7) - 3;
      wBoost = 0;
      if (waves) {
        for (var wi = 0; wi < waves.length; wi++) {
          if (waves[wi].active && Math.abs(sCur - waves[wi].s) < 42) {
            wBoost += waves[wi].amp * (waves[wi].life / Math.max(0.01, waves[wi].maxLife));
          }
        }
      }
      bx = d.ox + d.ux * sCur; by = d.oy + d.uy * sCur;
      ctx.lineTo(bx + px * (halfW + jag + wBoost), by + py * (halfW + jag + wBoost));
    }
    ctx.lineTo(x2 + d.ux * 18, y2 + d.uy * 18);
    for (i = steps; i >= 0; i--) {
      f = i / steps;
      sCur = d.minS + (d.maxS - d.minS) * f;
      jag = ((i * 23) % 7) - 3;
      wBoost = 0;
      if (waves) {
        for (var wj = 0; wj < waves.length; wj++) {
          if (waves[wj].active && Math.abs(sCur - waves[wj].s) < 42) {
            wBoost += waves[wj].amp * (waves[wj].life / Math.max(0.01, waves[wj].maxLife));
          }
        }
      }
      bx = d.ox + d.ux * sCur; by = d.oy + d.uy * sCur;
      ctx.lineTo(bx - px * (halfW + jag + wBoost), by - py * (halfW + jag + wBoost));
    }
    ctx.closePath();

    // 裂缝内部填充暗黑旧世界质感 + 流动青/金霓虹刻度
    ctx.save();
    ctx.clip();
    ctx.fillStyle = d.isBossCrimson ? '#180d16' : '#111827';
    ctx.fill();
    var phase = (d.tickPhase || 0) * 38;
    ctx.strokeStyle = d.isBossCrimson ? 'rgba(255, 42, 75, 0.28)' : 'rgba(56, 189, 248, 0.26)';
    ctx.lineWidth = 1.4;
    for (var sTick = d.minS - (phase % 36); sTick <= d.maxS + 36; sTick += 36) {
      var tx = d.ox + d.ux * sTick, ty = d.oy + d.uy * sTick;
      ctx.beginPath();
      ctx.moveTo(tx + px * (halfW + 30), ty + py * (halfW + 30));
      ctx.lineTo(tx - px * (halfW + 30), ty - py * (halfW + 30));
      ctx.stroke();
    }
    ctx.restore();

    // 裂缝外沿锐利猩红/墨黑撕边
    ctx.strokeStyle = d.isBossCrimson ? '#ff2a4b' : '#e11d48';
    ctx.lineWidth = 2.6;
    ctx.stroke();

    // 2. 中心一维能量导轨线
    ctx.strokeStyle = d.isBossCrimson ? '#ff2a4b' : '#38bdf8';
    ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();

    // 一维声波脉冲垂直锐刺（射击/冲刺瞬间沿轨道绽开）
    if (waves) {
      for (var wk = 0; wk < waves.length; wk++) {
        var wv = waves[wk];
        if (!wv.active) continue;
        var wf = wv.life / Math.max(0.01, wv.maxLife);
        var wx = d.ox + d.ux * wv.s, wy = d.oy + d.uy * wv.s;
        var spikeH = halfW + wv.amp * wf * 1.4;
        ctx.strokeStyle = 'rgba(225, 29, 72, ' + (0.85 * wf).toFixed(2) + ')';
        ctx.lineWidth = 2.4 * wf + 0.8;
        ctx.beginPath();
        ctx.moveTo(wx + px * spikeH, wy + py * spikeH);
        ctx.lineTo(wx - px * spikeH, wy - py * spikeH);
        ctx.stroke();
      }
    }

    // 3. 擦身弹反精准判定区间标尺（在目标与玩家之间直观亮起绿/金甜区）
    if (d.target && !d.target.dead && player) {
      var ts = d.targetS;
      var zoneHalf = 86;
      var za = Math.max(d.minS, ts - zoneHalf);
      var zb = Math.min(d.maxS, ts + zoneHalf);
      var ax = d.ox + d.ux * za, ay = d.oy + d.uy * za;
      var bxx = d.ox + d.ux * zb, byy = d.oy + d.uy * zb;
      ctx.strokeStyle = parryHot ? '#ffd166' : (isDanger ? '#4dff88' : 'rgba(77, 255, 136, 0.38)');
      ctx.lineWidth = parryHot ? 12 : 7;
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bxx, byy); ctx.stroke();

      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(ax + px * 20, ay + py * 20); ctx.lineTo(ax - px * 20, ay - py * 20);
      ctx.moveTo(bxx + px * 20, byy + py * 20); ctx.lineTo(bxx - px * 20, byy - py * 20);
      ctx.stroke();

      if (parryHot) {
        var mx = (ax + bxx) * 0.5, my = (ay + byy) * 0.5;
        ctx.font = '900 13px "Segoe UI","Microsoft YaHei",sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeStyle = INK; ctx.lineWidth = 4;
        ctx.strokeText('【Space 完美擦身弹反!】', mx, my - 38);
        ctx.fillStyle = '#ffd166';
        ctx.fillText('【Space 完美擦身弹反!】', mx, my - 38);
      }
    }
    ctx.restore();
  }

  G.M17Visuals = {
    drawSpiderVerseBackdrop: drawSpiderVerseBackdrop,
    drawOrigamiPaperCard: drawOrigamiPaperCard,
    drawBlackFlashRift: drawBlackFlashRift,
    draw2DSideHero: draw2DSideHero,
    drawTwinChain: drawTwinChain,
    drawBrushstroke1DRail: drawBrushstroke1DRail
  };
})(window.G = window.G || {});
