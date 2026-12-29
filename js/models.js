(function () {
  var G = (window.G = window.G || {});

  // 严格遵守 ES5 与零 shadowBlur / 零 performance.now() / 零 setTimeout 规范
  // 仅在运行时惰性访问 G.game / G.Items / G.M3，解析阶段仅读取 G.CFG / G.Util

  var INK = '#0A0D12';
  var HERO_COLORS = {
    archer: { main: '#4ef2ff', dark: '#1c6d7a', armor: '#f5f7fc', trim: '#d8b263', ring: 'rgba(78, 242, 255, 0.34)' },
    rifleman: { main: '#f5c242', dark: '#8a6a1e', armor: '#252c38', trim: '#b8c4d0', ring: 'rgba(245, 194, 66, 0.32)' },
    commando: { main: '#f2852c', dark: '#8f3f14', armor: '#e8dfce', trim: '#e5333b', ring: 'rgba(242, 133, 44, 0.34)' },
    sentry: { main: '#f2c452', dark: '#171424', armor: '#1c172b', trim: '#8e48ff', ring: 'rgba(142, 72, 255, 0.34)' }
  };

  // 模块级复用对象与缓冲数组（杜绝绘制热路径每帧临时 GC 分配）
  var _anim = { t: 0, mb: 0, wp: 0, walkBob: 0, sway: 0, sx: 1, sy: 1 };
  var _visPt = { x: 0, y: 0 };
  var _visPt2 = { x: 0, y: 0 };
  var _hexX = [0, 0, 0, 0, 0, 0];
  var _hexY = [0, 0, 0, 0, 0, 0];
  var _bdChainX = [0, 0, 0, 0];
  var _bdChainY = [0, 0, 0, 0];

  function tri3(ctx, x1, y1, x2, y2, x3, y3) {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.lineTo(x3, y3);
    ctx.closePath();
  }

  function quad4(ctx, x1, y1, x2, y2, x3, y3, x4, y4) {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.lineTo(x3, y3);
    ctx.lineTo(x4, y4);
    ctx.closePath();
  }

  function poly6Path(ctx, r, oy, rot) {
    var baseRot = rot != null ? rot : -Math.PI / 6;
    ctx.beginPath();
    for (var i = 0; i < 6; i++) {
      var a = baseRot + (Math.PI / 3) * i;
      var px = Math.cos(a) * r;
      var py = Math.sin(a) * r + (oy || 0);
      _hexX[i] = px;
      _hexY[i] = py;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  function clamp(v, min, max) {
    return v < min ? min : v > max ? max : v;
  }

  function polyPath(ctx, pts) {
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (var i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.closePath();
  }

  function hexPts(r, oy, rot) {
    var pts = [];
    for (var i = 0; i < 6; i++) {
      var a = (rot != null ? rot : -Math.PI / 6) + (Math.PI / 3) * i;
      pts.push({ x: Math.cos(a) * r, y: Math.sin(a) * r + (oy || 0) });
    }
    return pts;
  }

  function roundRectPath(ctx, x, y, w, h, r) {
    var rr = Math.min(r, w * 0.5, h * 0.5);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.lineTo(x + w - rr, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
    ctx.lineTo(x + w, y + h - rr);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    ctx.lineTo(x + rr, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
    ctx.lineTo(x, y + rr);
    ctx.quadraticCurveTo(x, y, x + rr, y);
    ctx.closePath();
  }

  function drawContactShadow(ctx, x, y, rx, ry, alpha) {
    ctx.save();
    // A+B 45° 建筑统一斜向软投影（让角色/敌兵/宝箱从平面中彻底立体浮起）
    ctx.fillStyle = 'rgba(7, 10, 18, ' + ((alpha != null ? alpha : 0.40) * 0.65).toFixed(2) + ')';
    ctx.beginPath();
    ctx.ellipse(x + 4.5, y + 3.0, rx * 1.06, ry * 0.96, 0.14, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(7, 10, 18, ' + ((alpha != null ? alpha : 0.40) * 0.50).toFixed(2) + ')';
    ctx.beginPath();
    ctx.ellipse(x, y, rx * 0.78, ry * 0.74, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawInkCircle(ctx, x, y, r, fill, lineW) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = lineW || 2.1;
    ctx.stroke();
  }

  // ==================== 通用程序化步态/呼吸/挤压变换（复用单例零分配） ====================
  function getAnimParams(ent) {
    var t = ent.animTime || 0;
    var mb = clamp(ent.moveBlend || 0, 0, 1);
    var wp = ent.walkPhase || 0;
    var breath = Math.sin(t * 2.8) * 0.03 * (1 - mb * 0.6);
    _anim.t = t;
    _anim.mb = mb;
    _anim.wp = wp;
    _anim.walkBob = Math.abs(Math.sin(wp)) * 2.2 * mb;
    _anim.sway = Math.sin(wp) * 0.07 * mb;
    _anim.sx = (ent.squashX != null ? ent.squashX : 1) + breath * 0.6;
    _anim.sy = (ent.squashY != null ? ent.squashY : 1) - breath * 0.6;
    return _anim;
  }

  function drawHeroFootRing(ctx, heroId, x, y, radius, walkBob, animT) {
    var hc = HERO_COLORS[heroId] || HERO_COLORS.rifleman;
    var rx = radius * (heroId === 'commando' ? 1.24 : (heroId === 'sentry' ? 1.2 : 1.08));
    var ry = radius * (heroId === 'commando' ? 0.56 : 0.52);
    var oy = y + radius * 0.72;
    ctx.save();
    ctx.translate(x, oy);
    if (heroId === 'sentry') {
      ctx.strokeStyle = 'rgba(142, 72, 255, 0.32)';
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(242, 196, 82, 0.36)';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx * 0.76, ry * 0.74, 0, animT * 1.1, animT * 1.1 + Math.PI * 1.45);
      ctx.stroke();
    } else {
      ctx.strokeStyle = hc.ring;
      ctx.lineWidth = heroId === 'commando' ? 2.2 : 1.8;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx * (1 - walkBob * 0.02), ry, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  // ==================== 英雄枪口焰（分职业差异化 · 零 GC） ====================
  function drawMuzzleFlash(ctx, heroId, tipX, flashT) {
    if (!(flashT > 0)) return;
    var k = clamp(flashT / 0.055, 0, 1);
    ctx.save();
    if (heroId === 'archer') {
      ctx.fillStyle = 'rgba(78, 242, 255, ' + (0.85 * k).toFixed(2) + ')';
      quad4(ctx, tipX - 3, 0, tipX + 8, -7 * k - 2, tipX + 16 * k + 6, 0, tipX + 8, 7 * k + 2);
      ctx.fill();
      ctx.fillStyle = '#e8ffff';
      ctx.beginPath();
      ctx.arc(tipX + 4, 0, 3.6 * k + 1.4, 0, Math.PI * 2);
      ctx.fill();
    } else if (heroId === 'commando') {
      ctx.fillStyle = 'rgba(255, 118, 36, ' + (0.88 * k).toFixed(2) + ')';
      ctx.beginPath();
      ctx.moveTo(tipX - 2, -6);
      ctx.lineTo(tipX + 15 * k + 7, -11 * k - 4);
      ctx.lineTo(tipX + 10 * k + 5, -3);
      ctx.lineTo(tipX + 18 * k + 9, 0);
      ctx.lineTo(tipX + 10 * k + 5, 3);
      ctx.lineTo(tipX + 15 * k + 7, 11 * k + 4);
      ctx.lineTo(tipX - 2, 6);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#fff3b8';
      ctx.beginPath();
      ctx.arc(tipX + 3, 0, 5.2 * k + 1.8, 0, Math.PI * 2);
      ctx.fill();
    } else if (heroId === 'sentry') {
      ctx.fillStyle = 'rgba(242, 196, 82, ' + (0.9 * k).toFixed(2) + ')';
      tri3(ctx, tipX, -6 * k - 2, tipX + 19 * k + 7, 0, tipX, 6 * k + 2);
      ctx.fill();
      ctx.fillStyle = '#fff7d4';
      ctx.beginPath();
      ctx.arc(tipX + 2, 0, 3.8 * k + 1.2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = 'rgba(255, 224, 102, ' + (0.88 * k).toFixed(2) + ')';
      ctx.beginPath();
      ctx.moveTo(tipX, -2);
      ctx.lineTo(tipX + 4, -8 * k - 2);
      ctx.lineTo(tipX + 7, -2.2);
      ctx.lineTo(tipX + 18 * k + 6, 0);
      ctx.lineTo(tipX + 7, 2.2);
      ctx.lineTo(tipX + 4, 8 * k + 2);
      ctx.lineTo(tipX, 2);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(tipX + 2, 0, 3.6 * k + 1.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // ==================== 英雄本体精雕绘制（对照定稿正交三视图 · 零 GC） ====================
  function drawArcherBody(ctx, p, anim, flash) {
    var rec = p.recoilOffset || 0;
    var faceLeft = Math.cos(p.aimAngle) < 0;
    var c = HERO_COLORS.archer;
    var skin = '#f1c8ab';
    var hair = '#6e4026';
    var hairDk = '#462615';
    var hose = '#2b242a';

    // 背后双股飘动白纺纱尾带（随 aimAngle 反向波浪）
    ctx.save();
    ctx.rotate(p.aimAngle);
    for (var ri = -1; ri <= 1; ri += 2) {
      var sx0 = -7;
      var sy0 = ri * 5.2;
      var w1 = Math.sin(anim.t * 8.0 + ri * 0.9) * (3 + anim.mb * 3.5);
      var w2 = Math.sin(anim.t * 8.0 - 1.1 + ri * 0.9) * (5 + anim.mb * 5);
      var len = 18 + anim.mb * 7;
      ctx.beginPath();
      ctx.moveTo(sx0, sy0);
      ctx.quadraticCurveTo(sx0 - len * 0.5, sy0 + w1, sx0 - len, sy0 + w2);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 6.2;
      ctx.lineCap = 'round';
      ctx.stroke();
      ctx.strokeStyle = flash ? '#ffffff' : 'rgba(244, 247, 252, 0.9)';
      ctx.lineWidth = 3.2;
      ctx.stroke();
      if (!flash) {
        ctx.strokeStyle = c.trim;
        ctx.lineWidth = 1.0;
        ctx.stroke();
      }
    }
    // 背部白色金边箭筒与冰青羽尾
    roundRectPath(ctx, -14, -6.5, 7.5, 13, 2.2);
    ctx.fillStyle = flash ? '#ffffff' : '#e6ebf4';
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.8;
    ctx.stroke();
    if (!flash) {
      ctx.fillStyle = c.trim;
      ctx.fillRect(-13.2, -5.8, 2.0, 11.6);
      ctx.fillStyle = c.main;
      ctx.fillRect(-16.2, -4.6, 2.8, 2.1);
      ctx.fillRect(-16.2, -0.9, 2.8, 2.1);
      ctx.fillRect(-16.2, 2.8, 2.8, 2.1);
    }
    ctx.restore();

    // 黑丝修长下肢（叠加在父级迈步基础上突出特征）
    var legSw = Math.sin(anim.wp) * 4.2 * anim.mb;
    drawInkCircle(ctx, -4.8, 6.2 + legSw, 3.6, flash ? '#ffffff' : hose, 1.8);
    drawInkCircle(ctx, 4.8, 6.2 - legSw, 3.6, flash ? '#ffffff' : hose, 1.8);

    // 白金短款露腰战衣 + 金边前摆垂布
    roundRectPath(ctx, -10.5, -5.5, 21, 14, 6);
    ctx.fillStyle = flash ? '#ffffff' : '#d5dbe6';
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.0;
    ctx.stroke();

    roundRectPath(ctx, -10.5, -9.0, 21, 12.5, 6);
    ctx.fillStyle = flash ? '#ffffff' : c.armor;
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.0;
    ctx.stroke();
    if (!flash) {
      // 露腰暖肤与金边短摆
      ctx.fillStyle = skin;
      ctx.fillRect(-5.5, 0.2, 11, 2.6);
      quad4(ctx, -3.5, 1.8, 3.5, 1.8, 2.6, 7.6, -2.6, 7.6);
      ctx.fillStyle = '#f5f7fc';
      ctx.fill();
      ctx.strokeStyle = c.trim;
      ctx.lineWidth = 1.2;
      ctx.stroke();
      // 胸前金边立领饰片
      tri3(ctx, -4.5, -7.2, 0, -2.0, 4.5, -7.2);
      ctx.fillStyle = c.trim;
      ctx.fill();
      ctx.fillStyle = c.main;
      ctx.fillRect(-1.5, -5.6, 3.0, 2.4);
    }

    // 栗发精灵头部 + 尖耳 + 侧编发
    drawInkCircle(ctx, 0, -6.5, 10.2, flash ? '#ffffff' : skin, 2.0);
    // 两侧精灵尖耳
    tri3(ctx, -8.8, -6.2, -15.0, -9.2, -9.0, -2.8);
    ctx.fillStyle = flash ? '#ffffff' : skin;
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.7;
    ctx.stroke();
    tri3(ctx, 8.8, -6.2, 15.0, -9.2, 9.0, -2.8);
    ctx.fill();
    ctx.stroke();

    // 栗色长发冠与侧编发
    ctx.beginPath();
    ctx.arc(0, -8.2, 10.3, Math.PI * 0.92, Math.PI * 2.08);
    ctx.lineTo(7.2, -2.0);
    ctx.lineTo(4.0, -7.5);
    ctx.lineTo(-4.0, -7.5);
    ctx.lineTo(-7.2, -2.0);
    ctx.closePath();
    ctx.fillStyle = flash ? '#ffffff' : hair;
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.0;
    ctx.stroke();
    if (!flash) {
      // 侧编发与明亮双眸
      roundRectPath(ctx, faceLeft ? -7.2 : 4.2, -4.2, 3.2, 7.2, 1.5);
      ctx.fillStyle = hairDk;
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.fillStyle = '#382a20';
      ctx.fillRect(faceLeft ? -5.0 : -1.5, -5.2, 2.2, 2.0);
      ctx.fillRect(faceLeft ? -0.4 : 3.2, -5.2, 2.2, 2.0);
    }

    // 银白镶冰青水晶长弓（含拉弦回弹）
    ctx.save();
    ctx.rotate(p.aimAngle);
    var bowX = 6 - rec * 0.45;
    var stringPull = 9 - rec * 1.1;
    ctx.lineCap = 'round';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 6.2;
    ctx.beginPath();
    ctx.moveTo(bowX - 1.5, -15);
    ctx.quadraticCurveTo(bowX + 10.5, -8.5, bowX + 9.2, 0);
    ctx.quadraticCurveTo(bowX + 10.5, 8.5, bowX - 1.5, 15);
    ctx.stroke();
    ctx.strokeStyle = flash ? '#ffffff' : '#e6eef8';
    ctx.lineWidth = 3.2;
    ctx.stroke();
    if (!flash) {
      // 弓臂双冰青水晶镶嵌节点
      quad4(ctx, bowX + 8.0, -7.8, bowX + 10.8, -5.2, bowX + 8.0, -2.6, bowX + 5.2, -5.2);
      ctx.fillStyle = c.main;
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.1;
      ctx.stroke();
      quad4(ctx, bowX + 8.0, 2.6, bowX + 10.8, 5.2, bowX + 8.0, 7.8, bowX + 5.2, 5.2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.strokeStyle = flash ? '#ffffff' : 'rgba(220, 252, 255, 0.92)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(bowX - 1.5, -14.5);
    ctx.lineTo(bowX - 4 + stringPull * 0.25, 0);
    ctx.lineTo(bowX - 1.5, 14.5);
    ctx.stroke();
    if (!flash && (p.muzzleFlash || 0) <= 0.02) {
      ctx.strokeStyle = '#e8ffff';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(bowX - 2, 0);
      ctx.lineTo(bowX + 14, 0);
      ctx.stroke();
      tri3(ctx, bowX + 18.5, 0, bowX + 12, -3.2, bowX + 12, 3.2);
      ctx.fillStyle = c.main;
      ctx.fill();
    }
    drawMuzzleFlash(ctx, 'archer', bowX + 14, p.muzzleFlash || 0);
    ctx.restore();
  }

  function drawRiflemanBody(ctx, p, anim, flash) {
    var rec = p.recoilOffset || 0;
    var faceLeft = Math.cos(p.aimAngle) < 0;
    var c = HERO_COLORS.rifleman;
    var metal = '#b8c4d0';
    var metalHi = '#eaf2fa';
    var metalDk = '#556273';
    var skin = '#e6c2a5';

    // 背部战术背囊与微天线
    ctx.save();
    ctx.rotate(p.aimAngle);
    roundRectPath(ctx, -15.5, -8.0, 8.5, 16, 2.5);
    ctx.fillStyle = flash ? '#ffffff' : '#242b36';
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.9;
    ctx.stroke();
    if (!flash) {
      ctx.fillStyle = '#6b5c43';
      ctx.fillRect(-14.2, -5.8, 3.4, 11.6);
      ctx.strokeStyle = '#8fa4bd';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-13.5, -6.5); ctx.lineTo(-20.5, -10.5);
      ctx.stroke();
    }
    ctx.restore();

    // 2.5D 炭黑战术躯干 + 黄黑战术高领
    roundRectPath(ctx, -12, -4.8, 24, 14.5, 5.5);
    ctx.fillStyle = flash ? '#ffffff' : '#181e28';
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.1;
    ctx.stroke();

    roundRectPath(ctx, -12, -8.5, 24, 14.5, 5.5);
    ctx.fillStyle = flash ? '#ffffff' : c.armor;
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.1;
    ctx.stroke();
    if (!flash) {
      ctx.fillStyle = c.main;
      ctx.fillRect(-7.5, -8.5, 15, 3.8);
      ctx.fillStyle = '#475161';
      ctx.fillRect(-8.5, -2.5, 17, 5.5);
      // 战术右肩黄黑护甲
      roundRectPath(ctx, 8.2, -9.8, 8.2, 10.5, 3.2);
      ctx.fillStyle = c.main;
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.9;
      ctx.stroke();
      ctx.fillStyle = '#1d232e';
      ctx.fillRect(10.2, -7.8, 4.2, 2.2);
    }

    // 亮银灰机械左臂（#B8C4D0）
    roundRectPath(ctx, -17.0, -9.5, 7.6, 12.6, 3.4);
    ctx.fillStyle = flash ? '#ffffff' : metal;
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.0;
    ctx.stroke();
    if (!flash) {
      ctx.fillStyle = metalHi;
      ctx.fillRect(-15.6, -8.0, 2.8, 8.6);
      ctx.fillStyle = metalDk;
      ctx.fillRect(-16.4, -3.2, 6.4, 1.8);
    }

    // 暗发黑战术半面罩头部
    drawInkCircle(ctx, 0, -6.5, 10.6, flash ? '#ffffff' : skin, 2.1);
    if (!flash) {
      // 纯黑战术下半面罩
      ctx.beginPath();
      ctx.moveTo(-10.2, -5.2);
      ctx.lineTo(10.2, -5.2);
      ctx.arc(0, -6.5, 10.4, 0.12, Math.PI - 0.12);
      ctx.closePath();
      ctx.fillStyle = '#141922';
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.7;
      ctx.stroke();
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(-4.5, -2.0); ctx.lineTo(4.5, -2.0);
      ctx.stroke();
      // 锐利眉眼
      ctx.fillStyle = INK;
      ctx.fillRect(faceLeft ? -5.8 : -1.8, -8.2, 3.2, 2.1);
      ctx.fillRect(faceLeft ? -0.4 : 3.2, -8.2, 3.2, 2.1);
    }
    // 凌乱暗黑短发
    ctx.beginPath();
    ctx.moveTo(-11.4, -7.2);
    ctx.lineTo(-9.2, -15.6);
    ctx.lineTo(-2.5, -17.5);
    ctx.lineTo(4.2, -17.2);
    ctx.lineTo(10.2, -13.6);
    ctx.lineTo(11.4, -6.8);
    ctx.lineTo(7.4, -9.8);
    ctx.lineTo(1.2, -12.0);
    ctx.lineTo(-5.8, -9.6);
    ctx.closePath();
    ctx.fillStyle = flash ? '#ffffff' : '#1b212b';
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.0;
    ctx.stroke();

    // 黄黑战术脉冲步枪（含后坐力位移）
    ctx.save();
    ctx.rotate(p.aimAngle);
    var gx = 5 - rec;
    ctx.fillStyle = flash ? '#ffffff' : '#222833';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.0;
    ctx.fillRect(gx, -4.2, 23, 8.4);
    ctx.strokeRect(gx, -4.2, 23, 8.4);
    if (!flash) {
      ctx.fillStyle = c.main;
      ctx.fillRect(gx + 3, -4.0, 14.5, 4.2);
      ctx.fillStyle = '#a9bfd6';
      ctx.fillRect(gx + 17.5, -2.4, 5, 2.2);
      // 全息红青瞄具
      ctx.fillStyle = '#151c27';
      ctx.fillRect(gx + 7, -6.6, 5.2, 3.0);
      ctx.fillStyle = '#4ef2ff';
      ctx.fillRect(gx + 9.2, -6.1, 2.0, 2.0);
    }
    ctx.fillStyle = flash ? '#ffffff' : '#3d4757';
    ctx.fillRect(gx + 22, -2.7, 9.5, 5.4);
    ctx.strokeRect(gx + 22, -2.7, 9.5, 5.4);
    drawMuzzleFlash(ctx, 'rifle', gx + 31.5, p.muzzleFlash || 0);
    ctx.restore();
  }

  function drawCommandoBody(ctx, p, anim, flash) {
    var rec = p.recoilOffset || 0;
    var faceLeft = Math.cos(p.aimAngle) < 0;
    var c = HERO_COLORS.commando;
    var ready = !p.commandoReviveUsed;
    var skin = '#c89b7b';

    // 背部加压散热罐（就绪时炽橙亮芯，耗尽后暗钢冷却）
    ctx.save();
    ctx.rotate(p.aimAngle);
    roundRectPath(ctx, -18.5, -9.5, 10, 19, 4);
    ctx.fillStyle = flash ? '#ffffff' : '#252a33';
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.1;
    ctx.stroke();
    if (!flash) {
      ctx.fillStyle = ready ? c.main : '#465061';
      ctx.fillRect(-16, -6.5, 5, 13);
      if (ready) {
        var rPulse = 0.65 + Math.sin(anim.t * 5.2) * 0.35;
        ctx.fillStyle = 'rgba(255, 224, 130, ' + (0.45 + rPulse * 0.45).toFixed(2) + ')';
        ctx.fillRect(-16.5, -7.2, 6, 14.4);
      }
      ctx.fillStyle = '#181c24';
      ctx.fillRect(-18.5, -1.5, 10, 3);
    }
    ctx.restore();

    // 宽厚重装躯干厚度层 + 橙色战损胸甲 + 破损胸口米白绷带
    roundRectPath(ctx, -14.5, -4.8, 29, 15.5, 6);
    ctx.fillStyle = flash ? '#ffffff' : '#6e3112';
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.3;
    ctx.stroke();

    roundRectPath(ctx, -14.5, -9.5, 29, 15.5, 6);
    ctx.fillStyle = flash ? '#ffffff' : c.main;
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.3;
    ctx.stroke();
    if (!flash) {
      // 破损下胸口裸露米白交叉绷带
      ctx.fillStyle = c.armor;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.4;
      ctx.fillRect(-10.5, -0.5, 21, 6.2);
      ctx.strokeRect(-10.5, -0.5, 21, 6.2);
      ctx.beginPath();
      ctx.moveTo(-9.5, 0.2); ctx.lineTo(9.5, 4.8);
      ctx.moveTo(-9.5, 4.5); ctx.lineTo(9.5, 0.5);
      ctx.strokeStyle = '#9e8f7b';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    // 超大宽肩橙色动力甲
    roundRectPath(ctx, -20.5, -11.5, 11.2, 14.5, 4.5);
    ctx.fillStyle = flash ? '#ffffff' : c.main;
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.2;
    ctx.stroke();
    roundRectPath(ctx, 9.3, -11.5, 11.2, 14.5, 4.5);
    ctx.fill();
    ctx.stroke();
    if (!flash) {
      ctx.fillStyle = c.dark;
      ctx.fillRect(-19, -2.5, 8.2, 3.6);
      ctx.fillRect(10.8, -2.5, 8.2, 3.6);
      // 腰侧白底红十字药箱（强识别特征）
      roundRectPath(ctx, -18.5, 2.2, 9.6, 8.4, 2);
      ctx.fillStyle = c.armor;
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.7;
      ctx.stroke();
      ctx.fillStyle = c.trim;
      ctx.fillRect(-14.7, 3.4, 2.0, 6.0);
      ctx.fillRect(-16.7, 5.4, 6.0, 2.0);
    }

    // 橙色半露脸重甲头盔
    drawInkCircle(ctx, 0, -7.0, 11.2, flash ? '#ffffff' : c.main, 2.3);
    if (!flash) {
      roundRectPath(ctx, faceLeft ? -8.0 : -4.8, -8.5, 12.8, 7.2, 2.4);
      ctx.fillStyle = skin;
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.fillStyle = INK;
      ctx.fillRect(faceLeft ? -6.2 : -2.6, -6.8, 3.0, 1.9);
      ctx.fillRect(faceLeft ? -0.8 : 2.8, -6.8, 3.0, 1.9);
      // 头盔受光顶弧
      ctx.fillStyle = '#ffbe70';
      ctx.fillRect(-5.2, -16.0, 10.4, 3.2);
    }

    // 粗管重型散热护套散弹枪
    ctx.save();
    ctx.rotate(p.aimAngle);
    var sx = 4 - rec * 1.15;
    ctx.fillStyle = flash ? '#ffffff' : '#262930';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.1;
    ctx.fillRect(sx, -7.2, 22, 14.4);
    ctx.strokeRect(sx, -7.2, 22, 14.4);
    if (!flash) {
      ctx.fillStyle = '#5b6472';
      ctx.fillRect(sx + 8, -5.6, 13, 11.2);
      // 散热圆孔质感
      ctx.fillStyle = '#181c24';
      ctx.fillRect(sx + 10, -4.0, 2.6, 2.6);
      ctx.fillRect(sx + 14.5, -4.0, 2.6, 2.6);
      ctx.fillRect(sx + 10, 1.4, 2.6, 2.6);
      ctx.fillRect(sx + 14.5, 1.4, 2.6, 2.6);
      // 橙色重型机匣
      ctx.fillStyle = c.main;
      ctx.fillRect(sx + 1.5, -7.2, 7.2, 14.4);
      ctx.fillStyle = '#ffd45a';
      ctx.fillRect(sx + 18.8, -7.2, 2.6, 14.4);
    }
    drawMuzzleFlash(ctx, 'shotgun', sx + 22.5, p.muzzleFlash || 0);
    ctx.restore();
  }

  function drawSentryBody(ctx, p, anim, flash) {
    var rec = p.recoilOffset || 0;
    var c = HERO_COLORS.sentry;
    var er = (G.VoidCore && G.VoidCore.getErosion) ? G.VoidCore.getErosion() : 0;
    var hiE = er >= 100 ? 2 : (er >= 60 ? 1 : 0);
    var hover = Math.sin(anim.t * 3.2) * 2.2;

    ctx.save();
    ctx.translate(0, -3.5 + hover);

    // 哨兵长按跳跃滞空飞行视觉：展开双层金黑虚空光翼 + 底部 1.0s 飞行能量条
    if (p.sentryFlying || (p.sentryFlyFuel != null && p.sentryFlyFuel < 0.98)) {
      var fFrac = clamp(p.sentryFlyFuel != null ? p.sentryFlyFuel : 0, 0, 1);
      if (p.sentryFlying) {
        var flap = Math.sin(anim.t * 22) * 0.18;
        for (var wi = -1; wi <= 1; wi += 2) {
          ctx.save();
          ctx.translate(wi * 8, -4);
          ctx.rotate(wi * (0.35 + flap));
          polyPath(ctx, [
            { x: 0, y: -3 },
            { x: wi * 28, y: -14 },
            { x: wi * 22, y: 2 },
            { x: wi * 12, y: 7 }
          ]);
          ctx.fillStyle = '#070a12';
          ctx.fill();
          ctx.strokeStyle = '#f5c242';
          ctx.lineWidth = 2.0;
          ctx.stroke();
          ctx.restore();
        }
      }
      ctx.save();
      ctx.fillStyle = 'rgba(7, 10, 18, 0.82)';
      ctx.fillRect(-16, 19, 32, 4.5);
      ctx.fillStyle = p.sentryFlying ? '#f5c242' : '#c084fc';
      ctx.fillRect(-15, 20, 30 * fFrac, 2.5);
      ctx.restore();
    }

    // 背后缓速旋转的硬墨八芒几何金环
    ctx.save();
    ctx.translate(0, -7.5);
    ctx.rotate(anim.t * (p.sentryFlying ? 2.4 : 0.65));
    ctx.strokeStyle = INK;
    ctx.lineWidth = 6.2;
    ctx.beginPath();
    ctx.arc(0, 0, 15.2, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = flash ? '#ffffff' : (hiE === 2 ? '#ff4d5e' : c.main);
    ctx.lineWidth = 2.8;
    ctx.stroke();
    for (var hi = 0; hi < 8; hi++) {
      var ha = (Math.PI * 0.25) * hi;
      var px = Math.cos(ha) * 15.2;
      var py = Math.sin(ha) * 15.2;
      var ox = Math.cos(ha) * (hi % 2 === 0 ? 20.6 : 18.2);
      var oy = Math.sin(ha) * (hi % 2 === 0 ? 20.6 : 18.2);
      var nx = -Math.sin(ha) * 2.4;
      var ny = Math.cos(ha) * 2.4;
      quad4(ctx, px - nx, py - ny, ox, oy, px + nx, py + ny, px * 0.84, py * 0.84);
      ctx.fillStyle = flash ? '#ffffff' : c.main;
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
    ctx.restore();

    // 环绕下摆飞舞的 4 枚暗紫晶体碎片
    for (var si = 0; si < 4; si++) {
      var sa = anim.t * 1.45 + (Math.PI * 0.5) * si;
      var sx = Math.cos(sa) * 18.5;
      var sy = 6.5 + Math.sin(sa) * 6.5;
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(sa * 0.5 + 0.4);
      quad4(ctx, 0, -4.4, 3.2, 0, 0, 4.4, -3.2, 0);
      ctx.fillStyle = flash ? '#ffffff' : c.trim;
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.4;
      ctx.stroke();
      if (!flash) {
        tri3(ctx, 0, -3.0, 1.8, 0, 0, 1.5);
        ctx.fillStyle = '#d4b2ff';
        ctx.fill();
      }
      ctx.restore();
    }

    // 金边黑曜石分叉长袍 + 双肩甲
    ctx.beginPath();
    ctx.moveTo(0, -14.5);
    ctx.lineTo(13.5, -4.5);
    ctx.lineTo(16.0, 8.5);
    ctx.lineTo(5.0, 5.5);
    ctx.lineTo(0, 11.2);
    ctx.lineTo(-5.0, 5.5);
    ctx.lineTo(-16.0, 8.5);
    ctx.lineTo(-13.5, -4.5);
    ctx.closePath();
    ctx.fillStyle = flash ? '#ffffff' : c.dark;
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.2;
    ctx.stroke();
    if (!flash) {
      // 金色 V 字披肩领与袍摆金边
      ctx.strokeStyle = hiE === 2 ? '#ff4d5e' : c.main;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(-12.2, -3.2); ctx.lineTo(0, 1.8); ctx.lineTo(12.2, -3.2);
      ctx.moveTo(-14.6, 7.2); ctx.lineTo(-5.2, 4.8); ctx.lineTo(0, 9.8); ctx.lineTo(5.2, 4.8); ctx.lineTo(14.6, 7.2);
      ctx.stroke();
      // 黑金尖锐双肩甲
      quad4(ctx, -16.2, -6.5, -6.5, -8.5, -7.8, -1.8, -14.5, -2.5);
      ctx.fillStyle = '#1e1930';
      ctx.fill();
      ctx.strokeStyle = c.main;
      ctx.lineWidth = 1.4;
      ctx.stroke();
      quad4(ctx, 16.2, -6.5, 6.5, -8.5, 7.8, -1.8, 14.5, -2.5);
      ctx.fill();
      ctx.stroke();
    }

    // 尖顶黑曜石兜帽 + 纯黑面罩 + 双目亮金
    ctx.beginPath();
    ctx.moveTo(0, -21.5);
    ctx.lineTo(10.8, -6.2);
    ctx.lineTo(7.2, -0.8);
    ctx.lineTo(-7.2, -0.8);
    ctx.lineTo(-10.8, -6.2);
    ctx.closePath();
    ctx.fillStyle = flash ? '#ffffff' : '#1b172a';
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.2;
    ctx.stroke();
    if (!flash) {
      ctx.strokeStyle = c.main;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      // 纯黑深渊面罩
      quad4(ctx, 0, -14.2, 6.2, -6.5, 0, -1.8, -6.2, -6.5);
      ctx.fillStyle = '#06070b';
      ctx.fill();
      // 双目亮金竖瞳
      ctx.fillStyle = hiE === 2 ? '#ff4d5e' : '#ffd85a';
      ctx.fillRect(-3.6, -7.8, 2.3, 1.9);
      ctx.fillRect(1.3, -7.8, 2.3, 1.9);
    }

    // 瞄准方向悬浮黑金棱晶发射器（与 bullet spawn radius+8 对齐）
    ctx.save();
    ctx.rotate(p.aimAngle);
    var gx = 7 - rec;
    quad4(ctx, gx, -3.5, gx + 17.5, -2.2, gx + 21.5, 0, gx + 17.5, 2.2);
    ctx.fillStyle = flash ? '#ffffff' : '#181428';
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.8;
    ctx.stroke();
    if (!flash) {
      ctx.fillStyle = c.main;
      ctx.fillRect(gx + 3, -1.6, 13.5, 3.2);
    }
    drawMuzzleFlash(ctx, 'sentry', gx + 21.5, p.muzzleFlash || 0);
    ctx.restore();

    ctx.restore();
  }

  // ==================== 公共渲染 API ====================
  var Models = (G.Models = {});

  Models.drawPlayer = function (ctx, p) {
    if (!p) return;
    if (G.DimCinema && G.DimCinema.isIn2DMode && G.DimCinema.isIn2DMode() && G.M17Visuals && G.M17Visuals.draw2DSideHero) {
      G.M17Visuals.draw2DSideHero(ctx, p, false, 0);
      return;
    }
    var anim = getAnimParams(p);
    var heroId = p.heroId || 'rifleman';
    var hc = HERO_COLORS[heroId] || HERO_COLORS.rifleman;
    var flash = (p.hitFlash || 0) > 0;

    // 地面椭圆接触影（受挤压/移动/3D跳跃高度影响）+ 脚下低调职业色底环
    var pz = Math.max(0, p.z || 0);
    var pVis = (G.DimCinema && G.DimCinema.worldToVisual) ? G.DimCinema.worldToVisual(p.x, p.y, pz, _visPt) : null;
    var pvx = pVis ? pVis.x : p.x;
    var pvy = pVis ? pVis.y : (p.y - pz * 0.65);
    var gVis = (G.DimCinema && G.DimCinema.worldToVisual) ? G.DimCinema.worldToVisual(p.x, p.y, 0, _visPt2) : null;
    var pgx = gVis ? gVis.x : p.x;
    var pgy = gVis ? gVis.y : p.y;
    var jumpShadowScale = 1 / (1 + pz * 0.012);
    drawContactShadow(
      ctx,
      pgx,
      pgy + p.radius * 0.72,
      p.radius * (heroId === 'commando' ? 1.18 : 1.02) * (1 - anim.walkBob * 0.03) * jumpShadowScale,
      p.radius * 0.48 * jumpShadowScale,
      0.46
    );
    drawHeroFootRing(ctx, heroId, pgx, pgy, p.radius, anim.walkBob, anim.t);

    // 冲刺冷却细条（脚下）
    if (p.dashCooldown > 0) {
      var effCd = Math.max(0.2, G.CFG.dash.cooldown * (p.stats.dashCdMult || 1));
      var ratio = 1 - clamp(p.dashCooldown / effCd, 0, 1);
      ctx.save();
      ctx.fillStyle = 'rgba(7, 10, 18, 0.85)';
      ctx.fillRect(pgx - 17, pgy + p.radius + 9, 34, 5);
      ctx.fillStyle = hc.main;
      ctx.fillRect(pgx - 16, pgy + p.radius + 10, 32 * ratio, 3);
      ctx.restore();
    }

    ctx.save();
    ctx.translate(pvx, pvy);
    if (G.M15 && G.M15.isPlayerPhaseCloaked && G.M15.isPlayerPhaseCloaked()) {
      ctx.globalAlpha = 0.42;
    }
    if (G.DimCinema && G.DimCinema.isBackstabReady && G.DimCinema.isBackstabReady()) {
      ctx.strokeStyle = '#ffd166';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, 0, p.radius + 11, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 战术护盾细环（无 shadowBlur）
    if (p.shield > 0) {
      ctx.strokeStyle = 'rgba(56, 232, 255, 0.62)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, 0, p.radius + 5, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 撤离继续深潜保护环
    if (p.protectInvuln > 0) {
      ctx.strokeStyle = 'rgba(255, 240, 176, 0.92)';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(0, 0, p.radius + 10, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 冲刺无敌环
    if (p.dashInvuln > 0) {
      ctx.strokeStyle = 'rgba(80, 240, 255, 0.86)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, p.radius + 7, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 敢死队绝境反击双层金色冲击波
    if (p.reviveWaveTimer > 0) {
      var wt = 1 - p.reviveWaveTimer / 0.45;
      ctx.strokeStyle = 'rgba(255, 212, 90, ' + (1 - wt).toFixed(2) + ')';
      ctx.lineWidth = 5 * (1 - wt) + 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, p.radius + wt * 220, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255, 248, 210, ' + ((1 - wt) * 0.75).toFixed(2) + ')';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, p.radius + wt * 175, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 弓箭手灵影虚化外环 + 半透明青影
    if (p.archerPhaseActive) {
      var pDur = (G.CFG.heroes && G.CFG.heroes.archer && G.CFG.heroes.archer.phaseDuration) || 3.0;
      var pFrac = clamp(p.archerPhaseTimer / pDur, 0, 1);
      ctx.strokeStyle = 'rgba(94, 242, 255, 0.92)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, p.radius + 12, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * pFrac);
      ctx.stroke();
      ctx.globalAlpha = 0.46;
    }

    // 受击无敌闪烁
    if (p.hurtInvuln > 0 && Math.floor(p.hurtInvuln * 24) % 2 === 0) {
      ctx.globalAlpha = Math.min(ctx.globalAlpha, 0.5);
    }

    // 机体运动变换（起伏、挤压、步态轻摆、冲刺前倾）
    var leanX = (p.dashTimer > 0 ? p.dashDirX * 0.22 : (p.vx || 0) * 0.00035);
    ctx.translate(0, -anim.walkBob);
    ctx.rotate(clamp(leanX + anim.sway * 0.45, -0.26, 0.26));
    ctx.scale(anim.sx, anim.sy);

    // 交替迈步战靴（哨兵为悬浮并拢双靴）
    var legSwing = Math.sin(anim.wp) * 4.5 * anim.mb;
    if (heroId === 'sentry') {
      drawInkCircle(ctx, -3.2, 8.2, 3.2, flash ? '#ffffff' : '#1b172a', 1.7);
      drawInkCircle(ctx, 3.2, 8.2, 3.2, flash ? '#ffffff' : '#1b172a', 1.7);
    } else if (heroId === 'commando') {
      drawInkCircle(ctx, -6.2, 9.2 + legSwing, 5.0, flash ? '#ffffff' : '#b85a1c', 2.0);
      drawInkCircle(ctx, 6.2, 9.2 - legSwing, 5.0, flash ? '#ffffff' : '#b85a1c', 2.0);
    } else if (heroId === 'archer') {
      drawInkCircle(ctx, -4.8, 9.4 + legSwing, 3.8, flash ? '#ffffff' : '#445937', 1.8);
      drawInkCircle(ctx, 4.8, 9.4 - legSwing, 3.8, flash ? '#ffffff' : '#445937', 1.8);
    } else {
      drawInkCircle(ctx, -5.5, 9 + legSwing, 4.4, flash ? '#ffffff' : '#242b36', 1.8);
      drawInkCircle(ctx, 5.5, 9 - legSwing, 4.4, flash ? '#ffffff' : '#242b36', 1.8);
    }

    // 职业精雕模型（未知英雄 ID 自动回退默认枪兵外观）
    if (heroId === 'archer') {
      drawArcherBody(ctx, p, anim, flash);
    } else if (heroId === 'commando') {
      drawCommandoBody(ctx, p, anim, flash);
    } else if (heroId === 'sentry') {
      drawSentryBody(ctx, p, anim, flash);
    } else {
      drawRiflemanBody(ctx, p, anim, flash);
    }

    ctx.restore();
  };

  // ==================== SUPERHOT 极简多面体猩红晶体敌怪（近战晶体锋刃 / 远程棱镜炮台） ====================
  function drawMeleeEnemy(ctx, e, anim, flash) {
    var r = e.radius;
    var ang = Number.isFinite(e.facingAngle) ? e.facingAngle : 0;
    var scissor = Math.sin(anim.wp * 1.45) * 0.22 * anim.mb + Math.sin(anim.t * 4.5) * 0.06;
    var baseCol = e.isElite ? '#ff1738' : '#ff1e3c';
    var midCol = e.isElite ? '#c80c28' : '#d41230';
    var darkCol = e.isElite ? '#6e0516' : '#85081d';
    var hiCol = e.isElite ? '#ffd86b' : '#ff8c9e';

    ctx.save();
    ctx.rotate(ang);

    // 晶体尖锐尾棱
    polyPath(ctx, [
      { x: -r * 0.45, y: -r * 0.36 },
      { x: -r * 1.18, y: 0 },
      { x: -r * 0.45, y: r * 0.36 }
    ]);
    ctx.fillStyle = flash ? '#ffffff' : darkCol;
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.9;
    ctx.stroke();

    // 双侧猩红玻璃刀锋（动态开合）
    for (var side = -1; side <= 1; side += 2) {
      ctx.save();
      ctx.translate(r * 0.24, side * r * 0.42);
      ctx.rotate(side * (0.26 + scissor));
      polyPath(ctx, [
        { x: -2, y: 0 },
        { x: r * 0.72, y: side * r * 0.28 },
        { x: r * 1.06, y: -side * r * 0.06 },
        { x: r * 0.36, y: -side * r * 0.22 }
      ]);
      ctx.fillStyle = flash ? '#ffffff' : baseCol;
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.8;
      ctx.stroke();
      if (!flash) {
        polyPath(ctx, [
          { x: 2, y: 0 },
          { x: r * 0.82, y: -side * r * 0.04 },
          { x: r * 0.44, y: side * r * 0.12 }
        ]);
        ctx.fillStyle = '#ffd6dc';
        ctx.fill();
      }
      ctx.restore();
    }

    // 2.5D 锐角多面晶体主体（底层暗面 + 顶层折面）
    polyPath(ctx, [
      { x: r * 0.96, y: 3.2 },
      { x: r * 0.24, y: -r * 0.78 + 3.2 },
      { x: -r * 0.84, y: -r * 0.42 + 3.2 },
      { x: -r * 0.84, y: r * 0.42 + 3.2 },
      { x: r * 0.24, y: r * 0.78 + 3.2 }
    ]);
    ctx.fillStyle = flash ? '#ffffff' : darkCol;
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.0;
    ctx.stroke();

    polyPath(ctx, [
      { x: r * 0.96, y: 0 },
      { x: r * 0.24, y: -r * 0.76 },
      { x: -r * 0.82, y: -r * 0.42 },
      { x: -r * 0.82, y: r * 0.42 },
      { x: r * 0.24, y: r * 0.76 }
    ]);
    ctx.fillStyle = flash ? '#ffffff' : baseCol;
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.6;
    ctx.stroke();

    if (!flash) {
      // 晶体折射暗切面 + 锐白漫画二分高光折线（SUPERHOT × 潮酷漫感多面体）
      polyPath(ctx, [
        { x: r * 0.92, y: 0 },
        { x: r * 0.22, y: r * 0.72 },
        { x: -r * 0.76, y: r * 0.38 },
        { x: 0, y: 0 }
      ]);
      ctx.fillStyle = midCol;
      ctx.fill();

      polyPath(ctx, [
        { x: r * 0.88, y: 0 },
        { x: r * 0.20, y: -r * 0.68 },
        { x: -r * 0.22, y: -r * 0.14 }
      ]);
      ctx.fillStyle = hiCol;
      ctx.fill();

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.88)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-r * 0.72, 0); ctx.lineTo(r * 0.84, 0);
      ctx.stroke();

      // 精英金缮冠棱 + 灼白双目
      if (e.isElite) {
        ctx.strokeStyle = '#f5c242';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(r * 0.24, -r * 0.76); ctx.lineTo(r * 0.96, 0); ctx.lineTo(r * 0.24, r * 0.76);
        ctx.stroke();
      }
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(r * 0.38, -r * 0.26, r * 0.28, r * 0.14);
      ctx.fillRect(r * 0.38, r * 0.12, r * 0.28, r * 0.14);
    }

    ctx.restore();
  }

  // ==================== 三大机制特种怪精雕硬墨模型（重盾 Aegis / 折光狙 Sniper / 自爆冲撞 Rammer） ====================
  function drawAegisEnemy(ctx, e, anim, flash) {
    var r = e.radius;
    var ang = Number.isFinite(e.facingAngle) ? e.facingAngle : 0;
    ctx.save();
    ctx.rotate(ang);

    // 背后外露猩红弱点核心（引导玩家绕背/翻滚背刺！）
    ctx.fillStyle = flash ? '#ffffff' : '#ff1e3c';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.arc(-r * 0.56, 0, r * 0.42, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // 黑曜石重甲机身
    polyPath(ctx, [
      { x: r * 0.42, y: -r * 0.78 },
      { x: -r * 0.58, y: -r * 0.64 },
      { x: -r * 0.58, y: r * 0.64 },
      { x: r * 0.42, y: r * 0.78 }
    ]);
    ctx.fillStyle = flash ? '#ffffff' : '#182032';
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // 正面 130° 黑金塔盾（视觉强提示：正面弹开子弹！）
    var shieldBroken = !!(e.stunTimer > 0 || e.voidStunTimer > 0 || e.duelStunned);
    if (!shieldBroken) {
      ctx.beginPath();
      ctx.arc(r * 0.16, 0, r * 1.08, -1.06, 1.06);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 9.5;
      ctx.stroke();
      ctx.strokeStyle = flash ? '#ffffff' : '#f5c242';
      ctx.lineWidth = 5.0;
      ctx.stroke();
      ctx.strokeStyle = '#fff5cc';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawSniperEnemy(ctx, e, anim, flash) {
    var r = e.radius;
    var ang = Number.isFinite(e.facingAngle) ? e.facingAngle : 0;
    var tele = e.telegraphTimer || 0;
    // 猩红激光锁定瞄准线（SUPERHOT 静止态下极具张力的大片读弹提示！）
    if (tele > 0) {
      var lockAng = Number.isFinite(e.sniperBeamAngle) ? e.sniperBeamAngle : ang;
      var hot = tele <= 0.24;
      ctx.save();
      ctx.rotate(lockAng);
      ctx.strokeStyle = hot ? 'rgba(255, 255, 255, 0.92)' : 'rgba(255, 30, 60, 0.55)';
      ctx.lineWidth = hot ? 4.2 : 2.0;
      if (!hot) ctx.setLineDash([12, 7]);
      ctx.beginPath();
      ctx.moveTo(r * 0.9, 0);
      ctx.lineTo(780, 0);
      ctx.stroke();
      ctx.setLineDash([]);
      if (hot) {
        ctx.strokeStyle = '#ff1e3c';
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
      ctx.restore();
    }

    ctx.save();
    ctx.rotate(ang);
    // 细长棱镜狙击晶体
    polyPath(ctx, [
      { x: r * 1.38, y: 0 },
      { x: r * 0.15, y: -r * 0.68 },
      { x: -r * 0.95, y: -r * 0.34 },
      { x: -r * 0.68, y: 0 },
      { x: -r * 0.95, y: r * 0.34 },
      { x: r * 0.15, y: r * 0.68 }
    ]);
    ctx.fillStyle = flash ? '#ffffff' : '#141926';
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.4;
    ctx.stroke();
    // 猩红狙击瞄准镜棱心
    polyPath(ctx, [
      { x: r * 1.15, y: 0 },
      { x: r * 0.12, y: -r * 0.34 },
      { x: -r * 0.38, y: 0 },
      { x: r * 0.12, y: r * 0.34 }
    ]);
    ctx.fillStyle = (tele > 0 && tele <= 0.24) ? '#ffffff' : '#ff1e3c';
    ctx.fill();
    ctx.restore();
  }

  function drawRammerEnemy(ctx, e, anim, flash) {
    var r = e.radius;
    var ang = Number.isFinite(e.facingAngle) ? e.facingAngle : 0;
    // 蓄力冲撞预警红道
    if ((e.ramTelegraph || 0) > 0) {
      ctx.save();
      ctx.rotate(Number.isFinite(e.ramAngle) ? e.ramAngle : ang);
      ctx.fillStyle = 'rgba(255, 90, 31, 0.18)';
      ctx.fillRect(r * 0.6, -r * 0.95, 290, r * 1.9);
      ctx.strokeStyle = '#ff5a1f';
      ctx.lineWidth = 2.0;
      ctx.strokeRect(r * 0.6, -r * 0.95, 290, r * 1.9);
      ctx.restore();
    }

    ctx.save();
    ctx.rotate(ang);
    // 燃烧锯齿冲撞晶核
    ctx.beginPath();
    for (var i = 0; i < 8; i++) {
      var a = (Math.PI * 2 * i) / 8;
      var rad = i % 2 === 0 ? r * 1.18 : r * 0.68;
      if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
      else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
    }
    ctx.closePath();
    ctx.fillStyle = flash ? '#ffffff' : ((e.ramActive || 0) > 0 ? '#ffd86b' : '#ff5a1f');
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.4;
    ctx.stroke();
    // 易爆核心警示点
    ctx.fillStyle = '#070a12';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.44, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff2b8';
    ctx.beginPath();
    ctx.arc(r * 0.18, 0, r * 0.22, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawRangedEnemy(ctx, e, anim, flash) {
    var r = e.radius;
    var ang = Number.isFinite(e.facingAngle) ? e.facingAngle : 0;
    var tele = e.telegraphTimer || 0;
    var baseCol = e.isElite ? '#ff1738' : '#e6193c';
    var midCol = e.isElite ? '#a80922' : '#b80e2b';
    var darkCol = '#5c0515';
    var coreCol = e.isElite ? '#ffd86b' : '#ffffff';

    // 3 片旋转猩红玻璃稳态翼
    ctx.save();
    ctx.rotate(anim.t * 1.25);
    for (var fi = 0; fi < 3; fi++) {
      var fa = (Math.PI * 2 * fi) / 3;
      ctx.save();
      ctx.rotate(fa);
      polyPath(ctx, [
        { x: r * 0.70, y: -3.8 },
        { x: r * 1.18, y: 0 },
        { x: r * 0.70, y: 3.8 }
      ]);
      ctx.fillStyle = flash ? '#ffffff' : darkCol;
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();

    // 2.5D 六边红水晶棱镜（底厚 + 顶切面）
    poly6Path(ctx, r * 0.96, 4.2, Math.PI / 6);
    ctx.fillStyle = flash ? '#ffffff' : darkCol;
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.0;
    ctx.stroke();

    poly6Path(ctx, r * 0.94, 0, Math.PI / 6);
    ctx.fillStyle = flash ? '#ffffff' : baseCol;
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.1;
    ctx.stroke();

    if (!flash) {
      // 玻璃菱面暗部 + 锐白高光折边
      polyPath(ctx, [
        { x: 0, y: 0 },
        { x: r * 0.82, y: r * 0.42 },
        { x: 0, y: r * 0.90 },
        { x: -r * 0.82, y: r * 0.42 }
      ]);
      ctx.fillStyle = midCol;
      ctx.fill();
      polyPath(ctx, [
        { x: 0, y: 0 },
        { x: -r * 0.80, y: -r * 0.42 },
        { x: 0, y: -r * 0.88 }
      ]);
      ctx.fillStyle = e.isElite ? '#ffd86b' : '#ff8c9e';
      ctx.fill();
      ctx.fillStyle = '#14060a';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.42, 0, Math.PI * 2);
      ctx.fill();
    }

    // 暗墨炮管与猩红收缩预警环
    ctx.save();
    ctx.rotate(ang);
    var chargeFrac = tele > 0 ? clamp(1 - tele / 0.35, 0, 1) : 0;
    var barrelLen = r * 0.64 - chargeFrac * 4.5;
    ctx.fillStyle = flash ? '#ffffff' : '#141923';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.8;
    ctx.fillRect(r * 0.22, -4.6, barrelLen, 9.2);
    ctx.strokeRect(r * 0.22, -4.6, barrelLen, 9.2);
    if (tele > 0) {
      var warnR = 12 - chargeFrac * 6.5;
      ctx.strokeStyle = '#ff1e3c';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(r * 0.22 + barrelLen + 2, 0, warnR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(r * 0.22 + barrelLen + 2, 0, 3 + chargeFrac * 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    drawInkCircle(
      ctx,
      0,
      0,
      r * (tele > 0 ? 0.32 + Math.sin(anim.t * 32) * 0.05 : 0.30),
      flash ? '#ffffff' : (tele > 0 ? '#ffffff' : coreCol),
      1.6
    );
  }

  Models.drawEnemy = function (ctx, e) {
    if (!e || e.isUnkillableMirror) return;
    var cine = G.DimCinema;
    if (cine && cine.isPaperFrozen && cine.isPaperFrozen(e)) {
      var fp = cine.worldToVisual(e.x, e.y, e.z || 0, _visPt);
      cine.drawPaperCard(ctx, fp.x, fp.y, e.radius || 16, e.uid || 1, false);
      return;
    }
    var anim = getAnimParams(e);
    var flash = (e.hitFlash || 0) > 0;
    var isRanged = e.type === 'ranged';
    var hoverBob = isRanged ? (3 + Math.sin(anim.t * 3.8 + (e.uid || 0)) * 2.8) : 0;
    var eVis = (cine && cine.worldToVisual) ? cine.worldToVisual(e.x, e.y, e.z || 0, _visPt) : null;
    var ex = eVis ? eVis.x : e.x;
    var ey = eVis ? eVis.y : e.y;

    // 接地接触影（远程炮台影更小更分离，强化浮空感）
    drawContactShadow(
      ctx,
      ex,
      ey + e.radius * (isRanged ? 0.92 : 0.72),
      e.radius * (isRanged ? 0.8 : 0.96),
      e.radius * (isRanged ? 0.36 : 0.48),
      isRanged ? 0.34 : 0.44
    );

    // 猩红尸潮/新怪传送落地预警环（生成期无接触伤害）
    if ((e._spawnGrace || 0) > 0) {
      var sgFrac = clamp(e._spawnGrace / 0.65, 0, 1);
      ctx.save();
      ctx.strokeStyle = '#ff3b5c';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(ex, ey, e.radius + 8 + sgFrac * 24, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 伏击双倍血小兵脚下警示环
    if (e.isAmbush) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 154, 61, 0.72)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(ex, ey + 4, e.radius + 5, e.radius * 0.72, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 精英双层旋转金环 + 护盾发生器（无 shadowBlur）
    if (e.isElite) {
      // 护盾发生器背翼节点（当精英具备蓝盾上限时可见）
      if (e.maxShield > 0) {
        ctx.save();
        ctx.translate(ex, ey);
        ctx.rotate((Number.isFinite(e.facingAngle) ? e.facingAngle : 0) + Math.PI);
        for (var pi = -1; pi <= 1; pi += 2) {
          ctx.fillStyle = '#1c2a3a';
          ctx.strokeStyle = INK;
          ctx.lineWidth = 1.8;
          ctx.fillRect(e.radius * 0.62, pi * e.radius * 0.48 - 3.5, 11, 7);
          ctx.strokeRect(e.radius * 0.62, pi * e.radius * 0.48 - 3.5, 11, 7);
          ctx.fillStyle = e.shield > 0 ? '#38e8ff' : '#4a5a70';
          ctx.fillRect(e.radius * 0.62 + 3, pi * e.radius * 0.48 - 1.5, 5.5, 3);
        }
        ctx.restore();
      }
      ctx.save();
      ctx.translate(ex, ey);
      ctx.rotate(anim.t * 1.4);
      ctx.strokeStyle = 'rgba(255, 176, 32, 0.38)';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(0, 0, e.radius + 7, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#ffd45a';
      ctx.lineWidth = 2.2;
      for (var ei = 0; ei < 3; ei++) {
        var ea = (Math.PI * 2 * ei) / 3;
        ctx.beginPath();
        ctx.arc(0, 0, e.radius + 7, ea, ea + 1.35);
        ctx.stroke();
      }
      // 精英蓝盾发生时绘制分段青盾环
      if (e.shield > 0) {
        ctx.rotate(-anim.t * 2.5);
        ctx.strokeStyle = 'rgba(56, 232, 255, 0.82)';
        ctx.lineWidth = 2.5;
        for (var si = 0; si < 4; si++) {
          var sa = (Math.PI * 0.5) * si;
          ctx.beginPath();
          ctx.arc(0, 0, e.radius + 11, sa + 0.14, sa + 1.24);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    // 机体绘制
    ctx.save();
    ctx.translate(ex, ey - anim.walkBob - hoverBob);
    ctx.scale(anim.sx, anim.sy);
    if (e.type === 'aegis') {
      drawAegisEnemy(ctx, e, anim, flash);
    } else if (e.type === 'sniper') {
      drawSniperEnemy(ctx, e, anim, flash);
    } else if (e.type === 'rammer') {
      drawRammerEnemy(ctx, e, anim, flash);
    } else if (isRanged) {
      drawRangedEnemy(ctx, e, anim, flash);
    } else {
      drawMeleeEnemy(ctx, e, anim, flash);
    }
    ctx.restore();

    // 2D 近战怪蓄力扑跃与滞空下劈视觉预警（Q2=A）
    if (e._leapTelegraph > 0 || e._airCleaving) {
      ctx.save();
      ctx.translate(ex, ey);
      ctx.strokeStyle = e._airCleaving ? '#ff2a4b' : '#ffd166';
      ctx.lineWidth = e._airCleaving ? 3.5 : 2.2;
      if (e._airCleaving) {
        ctx.beginPath(); ctx.arc(0, 0, e.radius + 10, 0.1 * Math.PI, 0.9 * Math.PI); ctx.stroke();
      } else {
        ctx.beginPath(); ctx.moveTo(-12, 8); ctx.lineTo(0, -14); ctx.lineTo(12, 8); ctx.stroke();
      }
      ctx.restore();
    }

    // 血条 / 盾条 / 伏击 2x 徽记（严格防重叠；无敌追猎者绝不画血条）
    var showBars = !e.isUnkillableMirror && (e.hp < e.maxHp || e.maxShield > 0 || e.isAmbush);
    if (showBars) {
      var bw = Math.max(28, e.radius * 2);
      var bx = ex - bw * 0.5;
      var by = ey - e.radius - (e.isElite ? 16 : 11) - hoverBob * 0.4;
      ctx.save();
      if (e.maxShield > 0) {
        ctx.fillStyle = INK;
        ctx.fillRect(bx - 1, by - 6, bw + 2, 5);
        if (e.shield > 0) {
          ctx.fillStyle = '#38e8ff';
          ctx.fillRect(bx, by - 5, bw * clamp(e.shield / e.maxShield, 0, 1), 3);
        }
      }
      ctx.fillStyle = INK;
      ctx.fillRect(bx - 1, by - 1, bw + 2, 6);
      ctx.fillStyle = e.isAmbush ? '#ff9a3d' : '#ff4d67';
      ctx.fillRect(bx, by, bw * clamp(e.hp / e.maxHp, 0, 1), 4);

      if (e.isAmbush) {
        // 顶部双角标 ▲▲ 与右侧 2x 徽记
        ctx.fillStyle = '#ffd45a';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 2.2;
        ctx.font = '900 10px "Segoe UI", sans-serif';
        ctx.textAlign = 'left';
        ctx.strokeText('2×', bx + bw + 3, by + 5);
        ctx.fillText('2×', bx + bw + 3, by + 5);

        var cyTop = by - (e.maxShield > 0 ? 10 : 4);
        ctx.strokeStyle = INK;
        ctx.lineWidth = 1.8;
        ctx.fillStyle = '#ff9a3d';
        tri3(ctx, e.x - 6, cyTop, e.x - 2, cyTop - 5.5, e.x + 2, cyTop);
        ctx.fill();
        ctx.stroke();
        tri3(ctx, e.x, cyTop, e.x + 4, cyTop - 5.5, e.x + 8, cyTop);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }
  };

  // ==================== AI 掠夺者（黑橙外骨骼 + 战利品背囊） ====================
  Models.drawRaider = function (ctx, r) {
    if (!r) return;
    var anim = getAnimParams(r);
    var flash = (r.hitFlash || 0) > 0;
    var rad = r.radius;
    var hunt = r.state === 'HUNT_EXTRACTION';
    var rec = r.recoilOffset || 0;

    // 0.35s 双层高对比红激光预警线（严禁 shadowBlur）
    if (r.telegraphTimer > 0) {
      var len = 560;
      var lx = r.x + Math.cos(r.telegraphAngle) * len;
      var ly = r.y + Math.sin(r.telegraphAngle) * len;
      ctx.save();
      ctx.strokeStyle = 'rgba(20, 4, 8, 0.72)';
      ctx.lineWidth = 3.6;
      ctx.beginPath();
      ctx.moveTo(r.x, r.y);
      ctx.lineTo(lx, ly);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(255, 58, 84, 0.92)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(r.x, r.y);
      ctx.lineTo(lx, ly);
      ctx.stroke();

      // 枪口锁定红点提示
      ctx.fillStyle = '#ffe0a3';
      ctx.beginPath();
      ctx.arc(r.x + Math.cos(r.telegraphAngle) * (rad + 11), r.y + Math.sin(r.telegraphAngle) * (rad + 11), 2.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 抢箱进度圆弧
    if (r.state === 'LOOT' && r.targetChest && r.chestLootTimer > 0) {
      var cTime = (G.CFG.m3 && G.CFG.m3.raider && G.CFG.m3.raider.chestLootTime) || 1.5;
      var frac = clamp(r.chestLootTimer / cTime, 0, 1);
      ctx.save();
      ctx.strokeStyle = '#ff9a3d';
      ctx.lineWidth = 3.4;
      ctx.beginPath();
      ctx.arc(r.targetChest.x, r.targetChest.y - 1, 27, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * frac);
      ctx.stroke();
      ctx.restore();
    }

    drawContactShadow(ctx, r.x, r.y + rad * 0.74, rad * 1.12, rad * 0.5, 0.48);

    ctx.save();
    ctx.translate(r.x, r.y - anim.walkBob);
    ctx.rotate(clamp(anim.sway * 0.5, -0.18, 0.18));
    ctx.scale(anim.sx, anim.sy);

    var counts = G.Items && G.Items.tierCounts ? G.Items.tierCounts(r.inventory) : { white: 0, green: 0, red: 0 };
    var lootGlow = counts.red > 0 ? '#ff4d5e' : (counts.green > 0 ? '#4dff88' : '#9aaec7');

    // 战利品背囊（带品质指示罐）
    ctx.save();
    ctx.rotate(r.aimAngle);
    roundRectPath(ctx, -18.5, -10.5, 11.5, 21, 3);
    ctx.fillStyle = flash ? '#ffffff' : '#232833';
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.0;
    ctx.stroke();
    if (!flash) {
      ctx.fillStyle = lootGlow;
      ctx.fillRect(-15.5, -7, 5.5, 14);
      ctx.fillStyle = '#151921';
      ctx.fillRect(-18.5, -1, 11.5, 2);
    }
    ctx.restore();

    // 2.5D 黑橙外骨骼躯干
    roundRectPath(ctx, -13, -4, 26, 15, 5);
    ctx.fillStyle = flash ? '#ffffff' : '#10141c';
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.3;
    ctx.stroke();

    roundRectPath(ctx, -13, -8.5, 26, 15, 5);
    ctx.fillStyle = flash ? '#ffffff' : '#1d2533';
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.3;
    ctx.stroke();

    // 警示橙双肩外甲
    drawInkCircle(ctx, -12, -3.5, 6.2, flash ? '#ffffff' : (hunt ? '#ff4d5e' : '#ff7b29'), 2.0);
    drawInkCircle(ctx, 12, -3.5, 6.2, flash ? '#ffffff' : (hunt ? '#ff4d5e' : '#ff7b29'), 2.0);

    // 锐角战术侦察头盔 + 猩红目镜
    poly6Path(ctx, 11.2, -5.5, 0);
    ctx.fillStyle = flash ? '#ffffff' : '#293345';
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.3;
    ctx.stroke();
    if (!flash) {
      var faceLeft = Math.cos(r.aimAngle) < 0;
      roundRectPath(ctx, faceLeft ? -8.5 : -3.5, -7.2, 12, 4.4, 1.5);
      ctx.fillStyle = INK;
      ctx.fill();
      ctx.fillStyle = '#ff3654';
      ctx.fillRect(faceLeft ? -7.2 : -2.2, -6.0, 9.4, 2.2);
    }

    // 突击三连发卡宾枪
    ctx.save();
    ctx.rotate(r.aimAngle);
    var gx = 5 - rec;
    ctx.fillStyle = flash ? '#ffffff' : '#2b3444';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.0;
    ctx.fillRect(gx, -4.0, 22, 8.0);
    ctx.strokeRect(gx, -4.0, 22, 8.0);
    if (!flash) {
      ctx.fillStyle = '#d4e0ee';
      ctx.fillRect(gx + 2, -2.2, 15, 2.6);
      ctx.fillStyle = '#ff6b2e';
      ctx.fillRect(gx + 19, -3.6, 6.5, 7.2);
      ctx.strokeRect(gx + 19, -3.6, 6.5, 7.2);
    }
    ctx.restore();

    ctx.restore();

    // 复用战利品品质环绕光圈
    if (G.drawLootAura) G.drawLootAura(ctx, r.x, r.y, counts);

    // 头顶血条 + 蓝盾条
    var bw = 44;
    var bx = r.x - bw * 0.5;
    var by = r.y - rad - 18;
    ctx.save();
    ctx.fillStyle = INK;
    ctx.fillRect(bx - 1, by - 6, bw + 2, 12);
    if (r.maxShield > 0) {
      ctx.fillStyle = '#38b6ff';
      ctx.fillRect(bx, by - 5, bw * clamp(r.shield / r.maxShield, 0, 1), 4);
    }
    ctx.fillStyle = hunt ? '#ff3654' : '#ff6b4a';
    ctx.fillRect(bx, by, bw * clamp(r.hp / r.maxHp, 0, 1), 4);
    ctx.restore();
  };

  // ==================== A+B：2.5D 纯白陶瓷 × 金缮曜石圣匣补给箱（随黑区畸变由白玉→金裂→猩红奇点演化！） ====================
  Models.drawChest = function (ctx, c, elapsed) {
    if (!c) return;
    var pulse = 0.65 + Math.sin((elapsed || 0) * 3.8 + c.x * 0.05) * 0.35;
    var openTime = (G.CFG.loot && G.CFG.loot.chestOpenTime) || 1.2;
    var mT = c.mutTier || 0;
    var cine = G.DimCinema;
    var in2D = !!(cine && cine.isIn2DMode && cine.isIn2DMode());
    var inLane = !in2D || (cine.isPointIn2DLane && cine.isPointIn2DLane(c.y));
    var cx = c.x, cy = c.y;
    if (cine && cine.worldToVisual && cine.st && cine.st.pitch < 0.999) {
      var wy = (in2D && inLane) ? cine.st.anchorY : c.y;
      var cp = cine.worldToVisual(c.x, wy, c.z || 0, _visPt);
      cx = cp.x; cy = cp.y;
    }

    var sideCol = mT >= 2 ? '#290c16' : (mT === 1 ? '#2c2214' : '#1b2436');
    var topCol = mT >= 2 ? '#1a0c18' : (mT === 1 ? '#242029' : '#f4f7fb');
    var hiCol = mT >= 2 ? '#ff2a4b' : (mT === 1 ? '#f5c242' : '#ffffff');
    var trimCol = mT >= 2 ? '#ff2a4b' : '#e5b34b';
    var gemCol = mT >= 3 ? '#fbbf24' : (mT === 2 ? '#ff2a4b' : (mT === 1 ? '#f59e0b' : '#0ea5e9'));

    ctx.save();
    if (in2D && !inLane) ctx.globalAlpha = 0.2;
    ctx.translate(cx, cy);

    // 45° 建筑立体斜投影
    ctx.fillStyle = 'rgba(7, 10, 18, 0.26)';
    ctx.beginPath();
    ctx.ellipse(5, 15, 22, 9, 0.12, 0, Math.PI * 2);
    ctx.fill();

    // 箱体侧面厚度（曜石暗面 + 漫画硬墨线）
    roundRectPath(ctx, -17, -4, 34, 18, 3.5);
    ctx.fillStyle = sideCol;
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.4;
    ctx.stroke();

    // 箱盖顶面（白瓷/黑金曜石切面）
    roundRectPath(ctx, -17, -15, 34, 13, 3.5);
    ctx.fillStyle = topCol;
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.4;
    ctx.stroke();

    // 顶面高光条 + 金缮/猩红包角
    ctx.fillStyle = hiCol;
    ctx.fillRect(-14, -13, 28, mT >= 2 ? 2.5 : 3.5);
    ctx.fillStyle = trimCol;
    ctx.fillRect(-17, -15, 5.5, 5.5);
    ctx.fillRect(11.5, -15, 5.5, 5.5);
    ctx.fillRect(-17, 8.5, 5.5, 5.5);
    ctx.fillRect(11.5, 8.5, 5.5, 5.5);

    // 黑区畸变金缮裂纹（1阶熔金裂痕 / 2-3阶猩红金裂）
    if (mT >= 1) {
      ctx.strokeStyle = mT >= 2 ? '#f5c242' : '#fbbf24';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-12, -12); ctx.lineTo(-5, -8); ctx.lineTo(-8, -3);
      ctx.moveTo(12, -12); ctx.lineTo(6, -7); ctx.lineTo(10, -2);
      ctx.stroke();
    }

    // 中央硬墨锁扣 + 能量晶核
    ctx.fillStyle = '#0a0d12';
    ctx.fillRect(-5.5, -9.5, 11, 11.5);
    ctx.fillStyle = gemCol;
    ctx.globalAlpha = (in2D && !inLane ? 0.2 : 1) * (0.72 + pulse * 0.28);
    ctx.fillRect(-3.4, -7, 6.8, 6.5);
    ctx.globalAlpha = (in2D && !inLane) ? 0.2 : 1;

    // 开启进度环
    if (c.progress > 0) {
      var frac = clamp(c.progress / openTime, 0, 1);
      ctx.lineWidth = 4.4;
      ctx.strokeStyle = 'rgba(245, 194, 66, 0.24)';
      ctx.beginPath();
      ctx.arc(0, -1, 31, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = mT >= 2 ? '#ff2a4b' : '#f5c242';
      ctx.beginPath();
      ctx.arc(0, -1, 31, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * frac);
      ctx.stroke();
    }
    ctx.restore();
  };

  // ==================== A+B 蜘蛛侠纵横宇宙式 CMYK 双色错位冲刺残影 ====================
  Models.drawAfterimage = function (ctx, af) {
    if (!af) return;
    var t = clamp(af.life / Math.max(0.001, af.maxLife), 0, 1);
    var heroId = af.heroId || 'rifleman';
    var r = af.radius || 16;
    var off = 3.5 * t + 1.5;

    ctx.save();
    ctx.translate(af.x, af.y);
    var drawSilhouette = function (ox, oy, col, alpha) {
      ctx.save();
      ctx.translate(ox, oy);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = col;
      ctx.save();
      ctx.rotate(af.angle || 0);
      tri3(ctx, -r * 1.25, 0, 0, -r * 0.78, 0, r * 0.78);
      ctx.fill();
      ctx.restore();
      if (heroId === 'commando') {
        roundRectPath(ctx, -r * 1.05, -r * 0.65, r * 2.1, r * 1.3, 4);
        ctx.fill();
      } else if (heroId === 'archer' || heroId === 'sentry') {
        quad4(ctx, 0, -r * 1.15, r * 0.9, 0, 0, r * 0.95, -r * 0.9, 0);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, r * (0.85 + 0.12 * t), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    };
    // 纵横宇宙青/红印刷色差双影 + 黑金核心
    drawSilhouette(-off, -off * 0.5, '#00e5ff', t * 0.48);
    drawSilhouette(off, off * 0.5, '#ff2a4b', t * 0.48);
    drawSilhouette(0, 0, '#0b0f1a', t * 0.34);
    ctx.restore();
  };

  // ==================== V3：定制弹道 / 敌弹最高对比度 ====================
  function drawFourPointStar(ctx, x, y, outerR, innerR, rot, fill, stroke) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot || 0);
    ctx.beginPath();
    for (var i = 0; i < 8; i++) {
      var a = (Math.PI * 0.25) * i;
      var rr = i % 2 === 0 ? outerR : innerR;
      var px = Math.cos(a) * rr;
      var py = Math.sin(a) * rr;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
    ctx.restore();
  }

  Models.drawBullet = function (ctx, b) {
    if (!b) return;
    var cine = G.DimCinema;
    if (!b.isPlayer && cine && cine.isPaperFrozen && cine.isPaperFrozen(b)) {
      var bp = cine.worldToVisual(b.x, b.y, b.z || 0, _visPt);
      cine.drawPaperCard(ctx, bp.x, bp.y, b.radius || 6, (b.x + b.y) * 0.05, true);
      return;
    }
    var bx = b.x, by = b.y, bpx = b.prevX, bpy = b.prevY;
    if (cine && cine.st && (cine.st.pitch < 0.999 || b.is2DBullet)) {
      var v1 = cine.worldToVisual(b.x, b.y, b.z || 0, _visPt);
      var v2 = cine.worldToVisual(b.prevX, b.prevY, b.prevZ || b.z || 0, _visPt2);
      bx = v1.x; by = v1.y; bpx = v2.x; bpy = v2.y;
    }
    var ang = Number.isFinite(b.angle) ? b.angle : 0;

    if (b.isPlayer) {
      ctx.save();
      if (b.maxRange > 0) {
        var rem = b.maxRange - (b.distTraveled || 0);
        if (rem < 70) ctx.globalAlpha = clamp(rem / 70, 0.14, 1);
      }

      if (b.isMissile) {
        // 过载导弹：实体弹头 + 尾翼 + 喷射焰（随超频缩放）
        var oc = b.ocLevel || 0;
        var sc = 1 + Math.min(3, oc) * 0.11;
        ctx.strokeStyle = 'rgba(255, 138, 52, 0.42)';
        ctx.lineWidth = 4.6 * sc;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(bpx - Math.cos(ang) * 8, bpy - Math.sin(ang) * 8);
        ctx.lineTo(bx, by);
        ctx.stroke();

        ctx.translate(bx, by);
        ctx.rotate(ang);
        ctx.scale(sc, sc);
        // 尾焰
        ctx.fillStyle = '#ffe08a';
        tri3(ctx, -6, -3.2, -15 - (b.life * 20 % 4), 0, -6, 3.2);
        ctx.fill();
        // 尾翼
        ctx.fillStyle = '#cc4e24';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 1.5;
        tri3(ctx, -6, -6.2, 1, -2.8, -6, 0);
        ctx.fill();
        ctx.stroke();
        tri3(ctx, -6, 6.2, 1, 2.8, -6, 0);
        ctx.fill();
        ctx.stroke();
        // 弹体
        ctx.beginPath();
        ctx.moveTo(-6, -3.2); ctx.lineTo(5, -3.2); ctx.lineTo(10.5, 0); ctx.lineTo(5, 3.2); ctx.lineTo(-6, 3.2);
        ctx.closePath();
        ctx.fillStyle = '#ff9a3d';
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#fff0b8';
        ctx.fillRect(0, -1.6, 5, 3.2);
      } else if (b.weaponKind === 'void') {
        // 等离子虾虚空追踪弹：硬墨外缘 + 高饱和紫光菱弹 + 亮粉白芯（零 shadowBlur）
        ctx.strokeStyle = 'rgba(196, 107, 255, 0.55)';
        ctx.lineWidth = 4.2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(bpx - Math.cos(ang) * 8, bpy - Math.sin(ang) * 8);
        ctx.lineTo(bx, by);
        ctx.stroke();

        ctx.translate(bx, by);
        ctx.rotate(ang);
        quad4(ctx, 8.5, 0, 0, -4.4, -6.5, 0, 0, 4.4);
        ctx.fillStyle = '#c46bff';
        ctx.fill();
        ctx.strokeStyle = INK;
        ctx.lineWidth = 1.5;
        ctx.stroke();
        quad4(ctx, 4.5, 0, 0, -2, -3, 0, 0, 2);
        ctx.fillStyle = '#f3dcff';
        ctx.fill();
      } else if (b.weaponKind === 'bow') {
        // 弓箭手能量箭：青光拖尾 + 棱晶箭锋 + 亮白芯
        ctx.strokeStyle = 'rgba(78, 242, 255, 0.52)';
        ctx.lineWidth = 3.8;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(bpx - Math.cos(ang) * 14, bpy - Math.sin(ang) * 14);
        ctx.lineTo(bx, by);
        ctx.stroke();

        ctx.translate(bx, by);
        ctx.rotate(ang);
        ctx.strokeStyle = INK;
        ctx.lineWidth = 4.6;
        ctx.beginPath();
        ctx.moveTo(-12, 0);
        ctx.lineTo(7, 0);
        ctx.stroke();

        ctx.strokeStyle = '#d9fcff';
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.moveTo(-12, 0);
        ctx.lineTo(6, 0);
        ctx.stroke();

        quad4(ctx, 10.5, 0, 2.5, -4.2, 4.5, 0, 2.5, 4.2);
        ctx.fillStyle = '#4ef2ff';
        ctx.fill();
        ctx.strokeStyle = INK;
        ctx.lineWidth = 1.2;
        ctx.stroke();
        // 尾羽
        ctx.strokeStyle = '#4ef2ff';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(-11, 0); ctx.lineTo(-15, -3.5);
        ctx.moveTo(-11, 0); ctx.lineTo(-15, 3.5);
        ctx.stroke();
      } else if (b.weaponKind === 'shotgun') {
        // 敢死队炽橙霰弹：烈焰短尾 + 黑边熔芯弹丸
        ctx.strokeStyle = 'rgba(255, 134, 46, 0.62)';
        ctx.lineWidth = b.radius * 2.1;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(bpx - Math.cos(ang) * 4, bpy - Math.sin(ang) * 4);
        ctx.lineTo(bx, by);
        ctx.stroke();

        ctx.translate(bx, by);
        ctx.beginPath();
        ctx.arc(0, 0, b.radius + 0.9, 0, Math.PI * 2);
        ctx.fillStyle = '#ff8c2e';
        ctx.fill();
        ctx.strokeStyle = INK;
        ctx.lineWidth = 1.4;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, b.radius * 0.52, 0, Math.PI * 2);
        ctx.fillStyle = '#fff0b3';
        ctx.fill();
      } else if (b.isCrit) {
        // 枪兵暴击弹：硬墨黑底托衬 + 金色强曳光 + 十字星芒
        ctx.lineCap = 'round';
        ctx.strokeStyle = INK;
        ctx.lineWidth = b.radius * 3.4;
        ctx.beginPath();
        ctx.moveTo(bpx - Math.cos(ang) * 14, bpy - Math.sin(ang) * 14);
        ctx.lineTo(bx, by);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(255, 212, 64, 0.92)';
        ctx.lineWidth = b.radius * 2.5;
        ctx.beginPath();
        ctx.moveTo(bpx - Math.cos(ang) * 14, bpy - Math.sin(ang) * 14);
        ctx.lineTo(bx, by);
        ctx.stroke();

        ctx.strokeStyle = '#fffbe0';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(bpx - Math.cos(ang) * 10, bpy - Math.sin(ang) * 10);
        ctx.lineTo(bx, by);
        ctx.stroke();

        drawFourPointStar(ctx, bx, by, b.radius * 2.5, b.radius * 0.8, ang + b.life * 9, '#ffd45a', '#ffffff');
      } else {
        // 枪兵常规曳光弹：修长亮金曳光（M14.1 ×3 金边 / ×8 红金过载）
        var sTier = b.m14StackTier || 0;
        ctx.strokeStyle = sTier >= 3 ? 'rgba(255, 77, 94, 0.78)' : (sTier >= 1 ? 'rgba(255, 209, 102, 0.78)' : 'rgba(255, 214, 78, 0.58)');
        ctx.lineWidth = b.radius * (sTier >= 3 ? 2.8 : (sTier >= 1 ? 2.3 : 1.9));
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(bpx - Math.cos(ang) * (sTier >= 1 ? 10 : 6), bpy - Math.sin(ang) * (sTier >= 1 ? 10 : 6));
        ctx.lineTo(bx, by);
        ctx.stroke();

        ctx.translate(bx, by);
        ctx.rotate(ang);
        ctx.fillStyle = sTier >= 3 ? '#ff4d5e' : (b.color || '#ffe46b');
        ctx.strokeStyle = sTier >= 1 ? '#ffd166' : INK;
        ctx.lineWidth = sTier >= 1 ? 2.0 : 1.2;
        roundRectPath(ctx, -b.radius * 1.4, -b.radius * 0.78, b.radius * 2.8, b.radius * 1.56, b.radius * 0.78);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#fffbe0';
        ctx.beginPath();
        ctx.arc(b.radius * 0.35, 0, b.radius * 0.44, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    } else if (b.fromRaider) {
      // 掠夺者弹（全屏最高对比度之一）：硬墨框 + 猩橙菱弹 + 炽金芯
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 77, 54, 0.55)';
      ctx.lineWidth = b.radius * 1.75;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(bpx, bpy);
      ctx.lineTo(bx, by);
      ctx.stroke();

      ctx.translate(bx, by);
      ctx.rotate(ang);
      var rd = b.radius + 2.2;
      quad4(ctx, rd * 1.25, 0, -rd * 0.25, -rd * 0.85, -rd * 1.1, 0, -rd * 0.25, rd * 0.85);
      ctx.fillStyle = '#ff4d36';
      ctx.fill();
      ctx.strokeStyle = '#160508';
      ctx.lineWidth = 2.0;
      ctx.stroke();

      ctx.fillStyle = '#fff2a6';
      ctx.beginPath();
      ctx.arc(0.8, 0, b.radius * 0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (b.fromBoss) {
      // Boss 弹幕：SUPERHOT 猩红金核棱弹 + 时停轨迹预测激光
      ctx.save();
      if (G.TimeFlow && G.TimeFlow.isFrozen && G.TimeFlow.isFrozen()) {
        ctx.strokeStyle = 'rgba(255, 30, 60, 0.56)';
        ctx.lineWidth = 1.8;
        if (ctx.setLineDash) ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.lineTo(bx + Math.cos(ang) * 84, by + Math.sin(ang) * 84);
        ctx.stroke();
        if (ctx.setLineDash) ctx.setLineDash([]);
      }
      ctx.strokeStyle = 'rgba(255, 30, 60, 0.58)';
      ctx.lineWidth = b.radius * 1.9;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(bpx - Math.cos(ang) * 10, bpy - Math.sin(ang) * 10);
      ctx.lineTo(bx, by);
      ctx.stroke();

      ctx.translate(bx, by);
      ctx.rotate(ang);
      var br = b.radius + 2.6;
      quad4(ctx, br * 1.25, 0, 0, -br * 0.92, -br * 1.05, 0, 0, br * 0.92);
      ctx.fillStyle = '#ff3654';
      ctx.fill();
      ctx.strokeStyle = '#14020a';
      ctx.lineWidth = 2.2;
      ctx.stroke();
      ctx.fillStyle = '#ffd86b';
      ctx.beginPath(); ctx.arc(0, 0, b.radius * 0.56, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(1, 0, b.radius * 0.28, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    } else if (b.fromVoidMirror) {
      // 虚无化身弹：黑底紫边金核反色菱弹
      ctx.save();
      ctx.strokeStyle = 'rgba(196, 107, 255, 0.52)';
      ctx.lineWidth = b.radius * 1.6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(bpx - Math.cos(ang) * 6, bpy - Math.sin(ang) * 6);
      ctx.lineTo(bx, by);
      ctx.stroke();

      ctx.translate(bx, by);
      ctx.rotate(ang);
      var vr = b.radius + 2.2;
      quad4(ctx, vr * 1.3, 0, 0, -vr * 0.78, -vr, 0, 0, vr * 0.78);
      ctx.fillStyle = '#0d0717';
      ctx.fill();
      ctx.strokeStyle = '#c46bff';
      ctx.lineWidth = 2.0;
      ctx.stroke();
      ctx.fillStyle = '#ffd24a';
      ctx.beginPath(); ctx.arc(0, 0, b.radius * 0.45, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    } else {
      // 普通远程敌弹（SUPERHOT 猩红晶体弹 + 时停红激光预瞄虚线）
      ctx.save();
      if (G.TimeFlow && G.TimeFlow.isFrozen && G.TimeFlow.isFrozen()) {
        ctx.strokeStyle = 'rgba(255, 30, 60, 0.42)';
        ctx.lineWidth = 1.5;
        if (ctx.setLineDash) ctx.setLineDash([5, 5]);
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.lineTo(bx + Math.cos(ang) * 64, by + Math.sin(ang) * 64);
        ctx.stroke();
        if (ctx.setLineDash) ctx.setLineDash([]);
      }
      ctx.strokeStyle = 'rgba(255, 30, 60, 0.46)';
      ctx.lineWidth = b.radius * 1.45;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(bpx - Math.cos(ang) * 10, bpy - Math.sin(ang) * 10);
      ctx.lineTo(bx, by);
      ctx.stroke();

      ctx.translate(bx, by);
      ctx.rotate(ang);
      var er = b.radius + 2.2;
      quad4(ctx, er * 1.35, 0, 0, -er * 0.78, -er * 1.1, 0, 0, er * 0.78);
      ctx.fillStyle = '#ff1738';
      ctx.fill();
      ctx.strokeStyle = '#140509';
      ctx.lineWidth = 1.9;
      ctx.stroke();

      quad4(ctx, er * 0.65, 0, 0, -er * 0.34, -er * 0.45, 0, 0, er * 0.34);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.restore();
    }
  };

  // ==================== V3：差异化开火与受击粒子生成（软上限 260） ====================
  function pushParticle(p) {
    var list = G.game && G.game.particles;
    if (!list) return;
    if (list.length >= 260) {
      list.splice(0, list.length - 259);
    }
    list.push(p);
  }

  Models.spawnFireVfx = function (player, mx, my, angle, weaponKind) {
    if (!G.game || !G.Particle) return;
    var side = angle + Math.PI * 0.5;
    if (weaponKind === 'shotgun') {
      // 敢死队：2 枚弹跳旋转黄铜霰弹壳 + 炽橙扇焰火花
      for (var si = 0; si < 2; si++) {
        var ejectAng = side + (Math.random() - 0.5) * 0.75 + (si === 0 ? 0 : 0.35);
        var sh = new G.Particle(player.x + Math.cos(angle) * 6, player.y + Math.sin(angle) * 6, '#e6b845', 140, {
          kind: 'shell',
          angle: Math.random() * Math.PI * 2,
          vAngle: (Math.random() < 0.5 ? -1 : 1) * (10 + Math.random() * 8),
          vx: Math.cos(ejectAng) * (95 + Math.random() * 55),
          vy: Math.sin(ejectAng) * (95 + Math.random() * 55),
          vz: 110 + Math.random() * 40,
          size: 4.4,
          life: 0.48 + Math.random() * 0.14
        });
        pushParticle(sh);
      }
      for (var fi = 0; fi < 4; fi++) {
        var fa = angle + (Math.random() - 0.5) * 0.75;
        pushParticle(new G.Particle(mx, my, fi % 2 === 0 ? '#ff9a3d' : '#fff0b3', 240, {
          kind: 'shard',
          angle: fa,
          vx: Math.cos(fa) * (150 + Math.random() * 140),
          vy: Math.sin(fa) * (150 + Math.random() * 140),
          size: 3.8,
          life: 0.18 + Math.random() * 0.08
        }));
      }
    } else if (weaponKind === 'bow') {
      for (var bi = 0; bi < 3; bi++) {
        var ba = angle + (Math.random() - 0.5) * 0.9;
        pushParticle(new G.Particle(mx, my, bi === 0 ? '#e8ffff' : '#4ef2ff', 170, {
          kind: 'shard',
          angle: ba,
          vx: Math.cos(ba) * (90 + Math.random() * 90),
          vy: Math.sin(ba) * (90 + Math.random() * 90),
          size: 3.4,
          life: 0.2 + Math.random() * 0.1
        }));
      }
    } else {
      // 枪兵：清脆抛壳
      if (Math.random() < 0.55) {
        var ea = side + (Math.random() - 0.5) * 0.5;
        pushParticle(new G.Particle(player.x + Math.cos(angle) * 4, player.y + Math.sin(angle) * 4, '#ffd45a', 120, {
          kind: 'shell',
          angle: Math.random() * Math.PI * 2,
          vAngle: (Math.random() < 0.5 ? -1 : 1) * 14,
          vx: Math.cos(ea) * (75 + Math.random() * 45),
          vy: Math.sin(ea) * (75 + Math.random() * 45),
          vz: 85 + Math.random() * 30,
          size: 3.2,
          life: 0.36
        }));
      }
    }
  };

  Models.spawnHitVfx = function (target, kbAngle, isCrit, shieldOnly, bullet) {
    if (!G.game || !G.Particle || !target) return;
    if (G.JuiceVFX && G.JuiceVFX.spawnHitJuice) {
      G.JuiceVFX.spawnHitJuice(target.x, target.y, kbAngle, isCrit, shieldOnly);
    }
    if (isCrit) {
      pushParticle(new G.Particle(target.x, target.y, '#ffd45a', 20, {
        kind: 'star',
        angle: Math.random() * Math.PI,
        vAngle: 6,
        vx: 0,
        vy: 0,
        size: 18,
        life: 0.24
      }));
      pushParticle(new G.Particle(target.x, target.y, '#fff4a8', 10, {
        kind: 'ring',
        vx: 0,
        vy: 0,
        size: (target.radius || 15) * 1.15,
        life: 0.18
      }));
    } else if (shieldOnly) {
      pushParticle(new G.Particle(target.x, target.y, '#38e8ff', 10, {
        kind: 'ring',
        vx: 0,
        vy: 0,
        size: target.radius * 0.9,
        life: 0.2
      }));
    } else if (bullet && bullet.weaponKind === 'bow') {
      var base = Number.isFinite(kbAngle) ? kbAngle : 0;
      for (var i = 0; i < 3; i++) {
        var a = base + (Math.random() - 0.5) * 1.1;
        pushParticle(new G.Particle(target.x, target.y, i === 0 ? '#e8ffff' : '#4ef2ff', 220, {
          kind: 'shard',
          angle: a,
          vx: Math.cos(a) * (120 + Math.random() * 110),
          vy: Math.sin(a) * (120 + Math.random() * 110),
          size: 3.8,
          life: 0.22
        }));
      }
    }
  };

  Models.spawnKillDecal = function (enemy) {
    if (!enemy || !G.Scene || !G.Scene.addDecal) return;
    var kind = (enemy.isBoss || enemy.isElite || enemy.isRaider) ? 'scorch' : 'shrapnel';
    var rad = enemy.isBoss ? 34 : (enemy.isElite ? 22 : 12);
    var col = enemy.isElite ? '#8a5d14' : (enemy.type === 'ranged' ? '#3d1c63' : '#6e1c28');
    G.Scene.addDecal(kind, enemy.x, enemy.y, rad, Math.random() * Math.PI * 2, col);
    if (enemy.isElite || enemy.isBoss) {
      pushParticle(new G.Particle(enemy.x, enemy.y, '#ffd86b', 20, {
        kind: 'star',
        angle: Math.random() * Math.PI,
        vAngle: 5,
        vx: 0,
        vy: 0,
        size: enemy.isBoss ? 32 : 22,
        life: 0.28
      }));
    }
  };

  // ==================== V3：BD 构筑阶梯式环绕光效（严格零 shadowBlur · 零 GC） ====================
  Models.drawHeroBdAura = function (ctx, player, inventory, elapsed) {
    // 幂等接管局内哨兵渲染（零侵入只读 void_core.js / entities.js）
    if (G.VoidCore && G.VoidCore.drawSentryPlayer !== Models.drawPlayer) {
      G.VoidCore.drawSentryPlayer = Models.drawPlayer;
    }
    if (!player || !inventory || !inventory.combatMods) return;
    var mods = inventory.combatMods;
    if (!mods.length) return;
    var t = elapsed || 0;
    var chainCount = 0;
    var chainOc = 0;
    var blastCount = 0;
    var blastOc = 0;
    var missileCount = 0;
    var missileOc = 0;
    var totalOc = 0;

    for (var i = 0; i < mods.length; i++) {
      var m = mods[i];
      var oc = (m.tier === 'red' && m.overclock) ? m.overclock : 0;
      totalOc += oc;
      if (m.id === 'chain') { chainCount++; chainOc += oc; }
      else if (m.id === 'blast') { blastCount++; blastOc += oc; }
      else if (m.id === 'missile') { missileCount++; missileOc += oc; }
    }

    ctx.save();
    ctx.translate(player.x, player.y);
    if (player.archerPhaseActive) ctx.globalAlpha = 0.52;

    // T1：战备 >= 3 时显示低调旋转战术刻度环
    if (mods.length >= 3) {
      ctx.save();
      ctx.rotate(t * 0.65);
      ctx.strokeStyle = 'rgba(130, 210, 240, 0.24)';
      ctx.lineWidth = 1.6;
      for (var ti = 0; ti < 6; ti++) {
        var ta = (Math.PI * 2 * ti) / 6;
        ctx.beginPath();
        ctx.arc(0, 0, player.radius + 17, ta + 0.14, ta + 0.62);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 连锁雷霆环绕特斯拉节点（预分配坐标数组零 GC）
    if (chainCount > 0) {
      var cNodes = Math.min(4, 1 + chainCount + (chainOc > 0 ? 1 : 0));
      var cRad = player.radius + 23;
      for (var ci = 0; ci < cNodes; ci++) {
        var ca = t * 1.9 + (Math.PI * 2 * ci) / cNodes;
        _bdChainX[ci] = Math.cos(ca) * cRad;
        _bdChainY[ci] = Math.sin(ca) * cRad * 0.86;
      }
      if (chainOc >= 1 && cNodes >= 2) {
        ctx.strokeStyle = 'rgba(84, 232, 255, 0.32)';
        ctx.lineWidth = 1.4;
        for (var li = 0; li < cNodes; li++) {
          var nxIdx = (li + 1) % cNodes;
          var p1x = _bdChainX[li], p1y = _bdChainY[li];
          var p2x = _bdChainX[nxIdx], p2y = _bdChainY[nxIdx];
          ctx.beginPath();
          ctx.moveTo(p1x, p1y);
          ctx.lineTo((p1x + p2x) * 0.5 + Math.sin(t * 18 + li) * 4, (p1y + p2y) * 0.5 + Math.cos(t * 18 + li) * 4);
          ctx.lineTo(p2x, p2y);
          ctx.stroke();
        }
      }
      for (var cni = 0; cni < cNodes; cni++) {
        drawFourPointStar(ctx, _bdChainX[cni], _bdChainY[cni], 5.2, 2.0, t * 4 + cni, '#5ef2ff', INK);
      }
    }

    // 爆裂核心环绕熔岩棱晶
    if (blastCount > 0) {
      var bNodes = Math.min(4, blastCount + 1);
      var bRad = player.radius + 28;
      ctx.strokeStyle = 'rgba(255, 118, 48, 0.22)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(0, 2, bRad, bRad * 0.82, 0, 0, Math.PI * 2);
      ctx.stroke();
      for (var bi = 0; bi < bNodes; bi++) {
        var ba = -t * 1.45 + (Math.PI * 2 * bi) / bNodes;
        var bpx = Math.cos(ba) * bRad;
        var bpy = Math.sin(ba) * bRad * 0.82;
        ctx.save();
        ctx.translate(bpx, bpy);
        ctx.rotate(ba + Math.PI * 0.5);
        quad4(ctx, 0, -5.5, 4, 0, 0, 5.5, -4, 0);
        ctx.fillStyle = blastOc >= 1 ? '#ffae34' : '#ff6633';
        ctx.fill();
        ctx.strokeStyle = INK;
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.restore();
      }
    }

    // 过载导弹微型导引翼舱
    if (missileCount > 0) {
      var mNodes = Math.min(3, missileCount + (missileOc >= 2 ? 1 : 0));
      var mRad = player.radius + 21;
      for (var mi = 0; mi < mNodes; mi++) {
        var ma = t * 2.2 + (Math.PI * 2 * mi) / mNodes + 0.8;
        var mpx = Math.cos(ma) * mRad;
        var mpy = Math.sin(ma) * mRad * 0.82;
        ctx.save();
        ctx.translate(mpx, mpy);
        ctx.rotate(player.aimAngle || 0);
        quad4(ctx, 6, 0, -3.5, -3.4, -1.8, 0, -3.5, 3.4);
        ctx.fillStyle = '#ffd45a';
        ctx.fill();
        ctx.strokeStyle = INK;
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.restore();
      }
    }

    // 超频总星标（每 1 级超频亮 1 颗金色刻度星，上限 9）
    if (totalOc > 0) {
      var pips = Math.min(9, totalOc);
      var pRad = player.radius + 33;
      for (var oi = 0; oi < pips; oi++) {
        var oa = t * 0.9 + (Math.PI * 2 * oi) / pips;
        ctx.fillStyle = 'rgba(255, 224, 112, 0.78)';
        ctx.beginPath();
        ctx.arc(Math.cos(oa) * pRad, Math.sin(oa) * pRad * 0.82, 2.0, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  };

  // ==================== V3：三层连锁雷霆与多段爆裂星爆（零 shadowBlur） ====================
  Models.drawItemFx = function (ctx, fxList) {
    if (!fxList || !fxList.length) return;
    for (var i = 0; i < fxList.length; i++) {
      var f = fxList[i];
      var t = clamp(f.life / Math.max(0.001, f.max), 0, 1);
      var pwr = f.power || 1;
      ctx.save();
      if (f.kind === 'bolt' && f.pts && f.pts.length >= 2) {
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(f.pts[0].x, f.pts[0].y);
        for (var k = 1; k < f.pts.length; k++) ctx.lineTo(f.pts[k].x, f.pts[k].y);

        // 3 层雷霆描边：外电晕 + 亮青主电弧 + 白芯
        ctx.globalAlpha = t * 0.38;
        ctx.strokeStyle = '#25b8ff';
        ctx.lineWidth = 7.5 + pwr * 2;
        ctx.stroke();

        ctx.globalAlpha = t * 0.92;
        ctx.strokeStyle = '#6cf6ff';
        ctx.lineWidth = 3.2 + pwr * 0.6;
        ctx.stroke();

        ctx.globalAlpha = t;
        ctx.strokeStyle = '#f2ffff';
        ctx.lineWidth = 1.6;
        ctx.stroke();

        // 确定性侧分叉细电弧（不随暂停抖动）
        if (f.pts.length >= 3) {
          var mid = f.pts[Math.floor(f.pts.length * 0.5)];
          var prev = f.pts[Math.floor(f.pts.length * 0.5) - 1];
          var bAng = Math.atan2(mid.y - prev.y, mid.x - prev.x) + 0.95;
          ctx.globalAlpha = t * 0.72;
          ctx.strokeStyle = '#7cf6ff';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(mid.x, mid.y);
          ctx.lineTo(mid.x + Math.cos(bAng) * 12, mid.y + Math.sin(bAng) * 12);
          ctx.lineTo(mid.x + Math.cos(bAng - 0.45) * 20, mid.y + Math.sin(bAng - 0.45) * 20);
          ctx.stroke();
        }

        // 跳跃节点火花圈
        var endPt = f.pts[f.pts.length - 1];
        ctx.globalAlpha = t * 0.8;
        ctx.strokeStyle = '#d9fcff';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(endPt.x, endPt.y, 4 + (1 - t) * 14, 0, Math.PI * 2);
        ctx.stroke();
      } else if (f.kind === 'void') {
        // 奇点指环虚空坍缩环：向内收缩的暗紫墨边重力圈（零 shadowBlur）
        var vrr = f.r * (0.18 + t * 0.82);
        ctx.globalAlpha = t * 0.22;
        ctx.fillStyle = '#8b2be2';
        ctx.beginPath();
        ctx.arc(f.x, f.y, vrr, 0, Math.PI * 2);
        ctx.fill();

        ctx.globalAlpha = t * 0.65;
        ctx.strokeStyle = INK;
        ctx.lineWidth = 6.0;
        ctx.beginPath();
        ctx.arc(f.x, f.y, vrr, 0, Math.PI * 2);
        ctx.stroke();

        ctx.globalAlpha = t * 0.95;
        ctx.strokeStyle = '#c46bff';
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        ctx.arc(f.x, f.y, vrr, 0, Math.PI * 2);
        ctx.stroke();

        ctx.globalAlpha = t * 0.85;
        ctx.fillStyle = '#f3dcff';
        ctx.beginPath();
        ctx.arc(f.x, f.y, 4 + (1 - t) * 6, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // 爆裂核心：黑边冲击波 + 双层火焰圈 + 旋转爆裂星
        var prog = 1 - t;
        var rr = f.r * (0.28 + prog * 0.72);
        ctx.globalAlpha = t * 0.28;
        ctx.fillStyle = '#ff7b29';
        ctx.beginPath();
        ctx.arc(f.x, f.y, rr, 0, Math.PI * 2);
        ctx.fill();

        if (t > 0.45) {
          ctx.globalAlpha = (t - 0.45) * 1.6;
          drawFourPointStar(ctx, f.x, f.y, rr * 0.65, rr * 0.22, prog * 1.4, '#ffd45a', '#ffffff');
        }

        ctx.globalAlpha = t * 0.55;
        ctx.strokeStyle = INK;
        ctx.lineWidth = 6.5;
        ctx.beginPath();
        ctx.arc(f.x, f.y, rr, 0, Math.PI * 2);
        ctx.stroke();

        ctx.globalAlpha = t;
        ctx.strokeStyle = '#ffd478';
        ctx.lineWidth = 3.0;
        ctx.beginPath();
        ctx.arc(f.x, f.y, rr, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }
  };
})();
