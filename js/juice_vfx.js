/* js/juice_vfx.js — M18.5 分层战斗特效 + 切维美漫网点转场 + 象限微尘 + 边沿威胁指示 + 独立音控混音器
 * 严格红线：纯 ES5、零 shadowBlur、零 setTimeout/setInterval、零 performance.now、零 delete、ctx.save/restore 严格配对、固定对象池零 GC */
(function (G) {
  'use strict';

  var INK = '#070a12';
  var MAX_RINGS = 48;
  var MAX_SLASHES = 36;
  var MAX_RIBBONS = 24;
  var MAX_BEAMS = 12;
  var MAX_MOTES = 32;
  var MAX_SHARDS = 96;
  var MAX_COMICS = 10;

  var rings = [];
  var slashes = [];
  var ribbons = [];
  var beams = [];
  var motes = [];
  var shards = [];
  var comics = [];
  var ringHead = 0;
  var slashHead = 0;
  var ribbonHead = 0;
  var beamHead = 0;
  var shardHead = 0;
  var comicHead = 0;
  var comicCritCd = 0;
  var motesInited = false;

  // 屏幕级演出状态
  var scr = {
    dimTimer: 0,
    dimMax: 0.28,
    dimFrom: '3D',
    dimTo: '2D',
    dimLabel: '',
    dimColor: '#4ef2ff',
    hurtTimer: 0,
    hurtMax: 0.34,
    hurtAngle: 0,
    hurtIsShield: false,
    heartbeatTimer: 0,
    clock: 0,
    lastComboNum: 0,
    comboPopTimer: 0
  };

  function initPools() {
    var i;
    rings.length = 0;
    for (i = 0; i < MAX_RINGS; i++) {
      rings.push({ active: false, x: 0, y: 0, r0: 8, r1: 42, color: '#ffffff', lw: 3, life: 0, maxLife: 0.24, hex: false, rot: 0 });
    }
    slashes.length = 0;
    for (i = 0; i < MAX_SLASHES; i++) {
      slashes.push({ active: false, x: 0, y: 0, angle: 0, len: 36, width: 8, color: '#ffd45a', life: 0, maxLife: 0.16 });
    }
    ribbons.length = 0;
    for (i = 0; i < MAX_RIBBONS; i++) {
      ribbons.push({ active: false, x0: 0, y0: 0, cx: 0, cy: 0, color: '#4dff88', life: 0, maxLife: 0.32 });
    }
    beams.length = 0;
    for (i = 0; i < MAX_BEAMS; i++) {
      beams.push({ active: false, x: 0, y: 0, w: 34, h: 280, color: '#ffd166', core: '#fff8d6', life: 0, maxLife: 0.34 });
    }
    motes.length = 0;
    for (i = 0; i < MAX_MOTES; i++) {
      motes.push({ x: 0, y: 0, vx: 0, vy: 0, size: 2.5, alpha: 0.22, phase: i * 0.7 });
    }
    shards.length = 0;
    for (i = 0; i < MAX_SHARDS; i++) {
      shards.push({ active: false, x: 0, y: 0, vx: 0, vy: 0, rot: 0, vRot: 0, size: 9, color: '#ff1e3c', hi: '#ff9cab', life: 0, maxLife: 0.55 });
    }
    comics.length = 0;
    for (i = 0; i < MAX_COMICS; i++) {
      comics.push({ active: false, x: 0, y: 0, text: '', fill: '#f5c242', burst: '#ff1e3c', rot: 0, scale: 1, life: 0, maxLife: 0.42 });
    }
  }
  initPools();

  function reset() {
    var i;
    for (i = 0; i < MAX_RINGS; i++) rings[i].active = false;
    for (i = 0; i < MAX_SLASHES; i++) slashes[i].active = false;
    for (i = 0; i < MAX_RIBBONS; i++) ribbons[i].active = false;
    for (i = 0; i < MAX_BEAMS; i++) beams[i].active = false;
    for (i = 0; i < MAX_SHARDS; i++) shards[i].active = false;
    for (i = 0; i < MAX_COMICS; i++) comics[i].active = false;
    comicCritCd = 0;
    motesInited = false;
    scr.dimTimer = 0;
    scr.hurtTimer = 0;
    scr.heartbeatTimer = 0;
    scr.lastComboNum = 0;
    scr.comboPopTimer = 0;
  }

  function worldPt(wx, wy, wz) {
    if (G.DimCinema && G.DimCinema.worldToVisual && G.DimCinema.st && G.DimCinema.st.pitch < 0.99) {
      var pt = G.DimCinema.worldToVisual(wx, wy, wz || 0);
      return { x: pt.x, y: pt.y };
    }
    return { x: wx, y: wy - (wz || 0) * 0.5 };
  }

  function spawnRing(x, y, r0, r1, color, lw, dur, hex) {
    var r = rings[ringHead];
    ringHead = (ringHead + 1) % MAX_RINGS;
    r.active = true;
    r.x = x;
    r.y = y;
    r.r0 = r0 || 8;
    r.r1 = r1 || 46;
    r.color = color || '#ffffff';
    r.lw = lw || 3.2;
    r.maxLife = dur || 0.24;
    r.life = r.maxLife;
    r.hex = !!hex;
    r.rot = Math.random() * Math.PI;
  }

  function spawnSlash(x, y, angle, len, width, color, dur) {
    var s = slashes[slashHead];
    slashHead = (slashHead + 1) % MAX_SLASHES;
    s.active = true;
    s.x = x;
    s.y = y;
    s.angle = isFinite(angle) ? angle : 0;
    s.len = len || 40;
    s.width = width || 8;
    s.color = color || '#ffd45a';
    s.maxLife = dur || 0.16;
    s.life = s.maxLife;
  }

  function spawnBeam(x, y, w, h, color, core, dur) {
    var b = beams[beamHead];
    beamHead = (beamHead + 1) % MAX_BEAMS;
    b.active = true;
    b.x = x;
    b.y = y;
    b.w = w || 34;
    b.h = h || 260;
    b.color = color || '#ffd166';
    b.core = core || '#fff8d6';
    b.maxLife = dur || 0.34;
    b.life = b.maxLife;
  }

  function spawnPickupFx(x, y, tier) {
    var tColor = tier === 'red' ? '#ff3654'
      : (tier === 'purple' ? '#c46bff'
      : (tier === 'green' ? '#4dff88' : '#7ef3ff'));
    var rb = ribbons[ribbonHead];
    ribbonHead = (ribbonHead + 1) % MAX_RIBBONS;
    rb.active = true;
    rb.x0 = x;
    rb.y0 = y;
    var p = G.game && G.game.player;
    var mx = p ? (x + p.x) * 0.5 : x;
    var my = p ? (y + p.y) * 0.5 : y;
    var bend = (Math.random() < 0.5 ? -1 : 1) * (28 + Math.random() * 26);
    rb.cx = mx + bend;
    rb.cy = my - 26;
    rb.color = tColor;
    rb.maxLife = tier === 'red' ? 0.44 : 0.30;
    rb.life = rb.maxLife;

    spawnRing(x, y, 6, tier === 'red' ? 64 : 38, tColor, tier === 'red' ? 4 : 2.6, 0.26, tier === 'purple');
    if (p) {
      spawnRing(p.x, p.y, p.radius + 2, p.radius + (tier === 'red' ? 58 : 32), tColor, tier === 'red' ? 4.2 : 2.5, 0.28, false);
    }
    if (tier === 'red') {
      spawnBeam(x, y, 42, 340, '#ff3654', '#ffd86b', 0.48);
      if (G.game && G.game.spawnParticles) {
        G.game.spawnParticles(x, y, '#ffd86b', 14, 240);
      }
    }
  }

  function spawnShieldBreakFx(x, y, radius) {
    var r = radius || 18;
    spawnRing(x, y, r, r + 66, '#4ef2ff', 4.5, 0.32, true);
    spawnRing(x, y, r * 0.8, r + 42, '#e8ffff', 2.4, 0.22, false);
    if (G.game && G.Particle && G.game.particles) {
      for (var i = 0; i < 10; i++) {
        var ang = (Math.PI * 2 * i) / 10 + (Math.random() - 0.5) * 0.25;
        var spd = 160 + Math.random() * 140;
        G.game.particles.push(new G.Particle(x + Math.cos(ang) * r, y + Math.sin(ang) * r, i % 2 === 0 ? '#4ef2ff' : '#d9fcff', 240, {
          kind: 'shard',
          angle: ang,
          vAngle: (Math.random() < 0.5 ? -1 : 1) * 10,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          size: 5.5,
          life: 0.32 + Math.random() * 0.12
        }));
      }
    }
  }

  function spawnDashFx(x, y, dirX, dirY, heroId) {
    var col = heroId === 'archer' ? '#4ef2ff'
      : (heroId === 'commando' ? '#ff9a3d'
      : (heroId === 'sentry' ? '#ffd24a' : '#ffe46b'));
    var ang = Math.atan2(dirY || 0, dirX || 1);
    spawnRing(x, y, 8, 36, col, 2.8, 0.20, false);
    spawnSlash(x - Math.cos(ang) * 10, y - Math.sin(ang) * 10, ang + Math.PI, 44, 10, col, 0.18);
  }

  function spawnJumpFx(x, y, z, isLand) {
    var pt = worldPt(x, y, z || 0);
    spawnRing(pt.x, pt.y + 8, 6, isLand ? 40 : 28, isLand ? '#c8d8ee' : '#4ef2ff', isLand ? 2.8 : 2.2, 0.20, false);
  }

  function spawnComicImpact(x, y, text, fill, burst, scale) {
    var cm = comics[comicHead];
    comicHead = (comicHead + 1) % MAX_COMICS;
    cm.active = true;
    cm.x = x + (Math.random() - 0.5) * 18;
    cm.y = y - 18 + (Math.random() - 0.5) * 10;
    cm.text = text || 'CRIT!';
    cm.fill = fill || '#f5c242';
    cm.burst = burst || '#ff1e3c';
    cm.rot = (Math.random() < 0.5 ? -1 : 1) * (0.09 + Math.random() * 0.11);
    cm.scale = scale || 1.0;
    cm.maxLife = 0.44;
    cm.life = cm.maxLife;
  }

  function spawnSlamFx(x, y) {
    var pt = worldPt(x, y, 0);
    spawnBeam(pt.x, pt.y + 6, 46, 300, '#ffd166', '#fff8d6', 0.32);
    spawnRing(pt.x, pt.y + 8, 12, 118, '#ffd166', 4.6, 0.32, false);
    spawnRing(pt.x, pt.y + 8, 8, 76, '#ff6b4a', 3.2, 0.24, true);
    spawnComicImpact(pt.x, pt.y - 16, 'SLAM!', '#f5c242', '#0ea5e9', 1.05);
  }

  function spawnHitJuice(x, y, angle, isCrit, shieldOnly) {
    var a = isFinite(angle) ? angle : 0;
    if (isCrit) {
      spawnSlash(x, y, a + 0.52, 56, 11, '#ffd45a', 0.17);
      spawnSlash(x, y, a - 0.52, 46, 8, '#fff7cc', 0.15);
      spawnRing(x, y, 8, 38, '#ffd45a', 3.0, 0.20, false);
      if (comicCritCd <= 0) {
        comicCritCd = 0.30;
        spawnComicImpact(x, y - 14, 'CRIT!', '#f5c242', '#ff1e3c', 0.88);
      }
    } else if (shieldOnly) {
      spawnRing(x, y, 8, 28, '#4ef2ff', 2.4, 0.16, true);
    } else {
      spawnSlash(x, y, a + (Math.random() - 0.5) * 0.45, 28, 5.5, '#fff0b3', 0.11);
    }
  }

  function spawnGlassShatter(x, y, count, speedScale, isGold) {
    var n = Math.min(32, Math.max(6, count || 16));
    var spdM = speedScale || 1;
    for (var i = 0; i < n; i++) {
      var sh = shards[shardHead];
      shardHead = (shardHead + 1) % MAX_SHARDS;
      var ang = (Math.PI * 2 * i) / n + (Math.random() - 0.5) * 0.5;
      var spd = (120 + Math.random() * 240) * spdM;
      sh.active = true;
      sh.x = x + (Math.random() - 0.5) * 10;
      sh.y = y + (Math.random() - 0.5) * 10;
      sh.vx = Math.cos(ang) * spd;
      sh.vy = Math.sin(ang) * spd;
      sh.rot = Math.random() * Math.PI * 2;
      sh.vRot = (Math.random() - 0.5) * 16;
      sh.size = 6 + Math.random() * 9;
      sh.color = (isGold && i % 3 === 0) ? '#ffd166' : (i % 4 === 0 ? '#161b26' : '#ff1e3c');
      sh.hi = (isGold && i % 3 === 0) ? '#fff6cc' : '#ff9cab';
      sh.maxLife = 0.42 + Math.random() * 0.34;
      sh.life = sh.maxLife;
    }
  }

  function spawnKillJuice(enemy) {
    if (!enemy) return;
    var pt = worldPt(enemy.x, enemy.y, enemy.z || 0);
    var col = enemy.isBoss ? '#ff1738' : (enemy.isElite ? '#ff1e3c' : '#ff1e3c');
    var maxR = enemy.isBoss ? 132 : (enemy.isElite ? 76 : (enemy.radius || 16) * 2.5);
    spawnRing(pt.x, pt.y, enemy.radius || 14, maxR, col, enemy.isBoss ? 5.5 : 3.2, enemy.isBoss ? 0.42 : 0.24, true);
    // SUPERHOT 猩红晶体玻璃爆碎（时停时会悬停定格在半空！）
    spawnGlassShatter(pt.x, pt.y, enemy.isBoss ? 28 : (enemy.isElite ? 22 : 16), enemy.isBoss ? 1.35 : 1.0, enemy.isElite || enemy.isBoss);
    if (G.SFX) G.SFX.play('glassShatter', { pitch: enemy.isBoss ? 0.78 : (enemy.isElite ? 0.92 : 1.08) });
    var in2DJ = !!(G.DimCinema && G.DimCinema.isIn2DMode && G.DimCinema.isIn2DMode());
    if (in2DJ && G.Scene && G.Scene.stain2DKill && !enemy._skyStained) {
      enemy._skyStained = true;
      enemy._inkStained = true;
      G.Scene.stain2DKill(enemy.x, enemy.z || 0, enemy.radius || 16, enemy.facingAngle || 0, !!(enemy.isElite || enemy.isBoss || enemy.isRaider));
    } else if (G.Scene && G.Scene.stainKill && !enemy._inkStained) {
      enemy._inkStained = true;
      G.Scene.stainKill(enemy.x, enemy.y, enemy.radius || 16, enemy.facingAngle || Math.random() * Math.PI * 2, !!(enemy.isElite || enemy.isBoss || enemy.isRaider));
    }
    if (G.Scene && G.Scene.addDecal) {
      G.Scene.addDecal('shrapnel', enemy.x, enemy.y, enemy.isElite ? 20 : 13, Math.random() * Math.PI * 2, '#e11d48');
    }
    if (enemy.isElite || enemy.isBoss || enemy.isOmniBoss) {
      spawnRing(pt.x, pt.y, 10, maxR * 0.72, '#f5c242', 3.4, 0.28, false);
      spawnSlash(pt.x, pt.y, 0.4, maxR * 1.1, 12, '#ff1e3c', 0.24);
      spawnSlash(pt.x, pt.y, -0.4 + Math.PI * 0.5, maxR * 1.1, 12, '#141923', 0.24);
      spawnComicImpact(pt.x, pt.y - 16, (enemy.isBoss || enemy.isOmniBoss) ? '破灭!' : 'SHATTER!', '#f5c242', '#ff1e3c', (enemy.isBoss || enemy.isOmniBoss) ? 1.35 : 1.05);
    }
  }

  function triggerHurtFlash(fromX, fromY, isShield) {
    var p = G.game && G.game.player;
    scr.hurtMax = isShield ? 0.22 : 0.34;
    scr.hurtTimer = scr.hurtMax;
    scr.hurtIsShield = !!isShield;
    if (p && isFinite(fromX) && isFinite(fromY)) {
      scr.hurtAngle = Math.atan2(fromY - p.y, fromX - p.x);
    } else {
      scr.hurtAngle = -Math.PI * 0.5;
    }
  }

  function triggerDimTransition(fromDim, toDim) {
    if (G.TimeFlow && G.TimeFlow.pulse) G.TimeFlow.pulse(0.24);
    var normTo = toDim === '2.5D' ? '2D' : (toDim || '3D');
    scr.dimFrom = fromDim || '3D';
    scr.dimTo = normTo;
    scr.dimMax = normTo === '1D' ? 0.34 : 0.26;
    scr.dimTimer = scr.dimMax;
    if (normTo === '2D') {
      scr.dimLabel = '2D 横版切入 // SIDE-SCROLL';
      scr.dimColor = '#4ef2ff';
    } else if (normTo === '1D') {
      scr.dimLabel = '1D 纸界降维 // PAPER DOMAIN';
      scr.dimColor = '#ff2a4b';
    } else {
      scr.dimLabel = '3D 俯视展开 // TOP-DOWN';
      scr.dimColor = '#ffd166';
    }
  }

  function getQuadrantPalette() {
    // 赛博纯白建筑风低噪几何微尘（深石墨 + 猩红极轻飘粒）
    return { col: '#141923', vy: -10, vx: 8, shape: 'diamond' };
  }

  function update(dt, rawDt) {
    var i, item;
    var rdt = Math.max(dt, rawDt || dt || 0);
    scr.clock += rdt;
    if (scr.dimTimer > 0) scr.dimTimer = Math.max(0, scr.dimTimer - rdt);
    if (scr.hurtTimer > 0) scr.hurtTimer = Math.max(0, scr.hurtTimer - rdt);
    if (comicCritCd > 0) comicCritCd = Math.max(0, comicCritCd - rdt);
    for (i = 0; i < MAX_COMICS; i++) {
      item = comics[i];
      if (!item.active) continue;
      item.y -= 26 * rdt;
      item.life -= rdt;
      if (item.life <= 0) item.active = false;
    }

    for (i = 0; i < MAX_RINGS; i++) {
      item = rings[i];
      if (!item.active) continue;
      item.life -= dt;
      if (item.life <= 0) item.active = false;
    }
    for (i = 0; i < MAX_SLASHES; i++) {
      item = slashes[i];
      if (!item.active) continue;
      item.life -= dt;
      if (item.life <= 0) item.active = false;
    }
    for (i = 0; i < MAX_RIBBONS; i++) {
      item = ribbons[i];
      if (!item.active) continue;
      item.life -= dt;
      if (item.life <= 0) item.active = false;
    }
    for (i = 0; i < MAX_BEAMS; i++) {
      item = beams[i];
      if (!item.active) continue;
      item.life -= dt;
      if (item.life <= 0) item.active = false;
    }
    var drag = Math.exp(-4.6 * dt);
    for (i = 0; i < MAX_SHARDS; i++) {
      item = shards[i];
      if (!item.active) continue;
      item.x += item.vx * dt;
      item.y += item.vy * dt;
      item.vx *= drag;
      item.vy *= drag;
      item.rot += item.vRot * dt;
      item.life -= dt;
      if (item.life <= 0) item.active = false;
    }

    // 象限微尘（围绕镜头复用，零 GC）
    var cam = G.game && G.game.camera;
    var vw = (G.game && G.game.viewW) || 1280;
    var vh = (G.game && G.game.viewH) || 720;
    if (cam) {
      var pal = getQuadrantPalette();
      var halfW = vw * 0.55;
      var halfH = vh * 0.55;
      for (i = 0; i < MAX_MOTES; i++) {
        var m = motes[i];
        if (!motesInited) {
          m.x = cam.x + (Math.random() * 2 - 1) * halfW;
          m.y = cam.y + (Math.random() * 2 - 1) * halfH;
          m.size = 1.8 + (i % 4) * 0.7;
          m.alpha = 0.16 + (i % 5) * 0.035;
          m.phase = i * 0.65;
        }
        m.phase += dt * 2.2;
        m.x += (pal.vx + Math.sin(m.phase) * 9) * dt;
        m.y += (pal.vy + Math.cos(m.phase * 0.8) * 6) * dt;
        if (m.x < cam.x - halfW) m.x += halfW * 2;
        else if (m.x > cam.x + halfW) m.x -= halfW * 2;
        if (m.y < cam.y - halfH) m.y += halfH * 2;
        else if (m.y > cam.y + halfH) m.y -= halfH * 2;
      }
      motesInited = true;
    }

    // 低血量心搏音效节拍（<= 25% HP）
    var p = G.game && G.game.player;
    if (G.state === 'PLAYING' && p && p.hp > 0 && p.stats && p.stats.maxHp > 0 && (p.hp / p.stats.maxHp) <= 0.25) {
      scr.heartbeatTimer -= dt;
      if (scr.heartbeatTimer <= 0) {
        scr.heartbeatTimer = 0.92;
        if (G.SFX) G.SFX.play('lowHpBeat');
      }
    } else {
      scr.heartbeatTimer = 0;
    }
  }

  function drawWorld(ctx) {
    var i, r, t, rad, s, slLen, slW, b, bw, bh, rb, p;

    // 1. 象限低噪氛围微尘（极低透明度，绝不抢眼）
    if (motesInited) {
      var pal = getQuadrantPalette();
      ctx.save();
      ctx.fillStyle = pal.col;
      for (i = 0; i < MAX_MOTES; i++) {
        var m = motes[i];
        var ma = m.alpha * (0.6 + Math.sin(m.phase) * 0.4);
        ctx.globalAlpha = ma;
        if (pal.shape === 'diamond') {
          ctx.beginPath();
          ctx.moveTo(m.x, m.y - m.size);
          ctx.lineTo(m.x + m.size * 0.8, m.y);
          ctx.lineTo(m.x, m.y + m.size);
          ctx.lineTo(m.x - m.size * 0.8, m.y);
          ctx.closePath();
          ctx.fill();
        } else {
          ctx.fillRect(m.x - m.size * 0.5, m.y - m.size * 0.5, m.size, m.size);
        }
      }
      ctx.restore();
    }

    // 2. 垂直光柱（下砸破甲 / 大红出货庆典）
    ctx.save();
    for (i = 0; i < MAX_BEAMS; i++) {
      b = beams[i];
      if (!b.active) continue;
      t = b.life / Math.max(0.001, b.maxLife);
      bw = b.w * t;
      bh = b.h * (0.65 + (1 - t) * 0.45);
      ctx.globalAlpha = t * 0.62;
      ctx.fillStyle = b.color;
      ctx.fillRect(b.x - bw * 0.5, b.y - bh, bw, bh);
      ctx.globalAlpha = t * 0.9;
      ctx.fillStyle = b.core;
      ctx.fillRect(b.x - bw * 0.22, b.y - bh, bw * 0.44, bh);
    }
    ctx.restore();

    // 3. 硬墨扩散冲击波环（圆形 & 六边护盾碎裂环）
    ctx.save();
    for (i = 0; i < MAX_RINGS; i++) {
      r = rings[i];
      if (!r.active) continue;
      t = r.life / Math.max(0.001, r.maxLife);
      var ease = 1 - t * t;
      rad = r.r0 + (r.r1 - r.r0) * ease;
      ctx.globalAlpha = Math.min(1, t * 1.25);
      if (r.hex) {
        ctx.beginPath();
        for (var hi = 0; hi < 6; hi++) {
          var ha = r.rot + (Math.PI / 3) * hi;
          var hx = r.x + Math.cos(ha) * rad;
          var hy = r.y + Math.sin(ha) * rad;
          if (hi === 0) ctx.moveTo(hx, hy);
          else ctx.lineTo(hx, hy);
        }
        ctx.closePath();
      } else {
        ctx.beginPath();
        ctx.arc(r.x, r.y, rad, 0, Math.PI * 2);
      }
      ctx.strokeStyle = INK;
      ctx.lineWidth = r.lw * t + 2.4;
      ctx.stroke();
      ctx.strokeStyle = r.color;
      ctx.lineWidth = r.lw * t + 0.6;
      ctx.stroke();
    }
    ctx.restore();

    // 4. 哈迪斯硬墨受击锐斩光弧
    for (i = 0; i < MAX_SLASHES; i++) {
      s = slashes[i];
      if (!s.active) continue;
      t = s.life / Math.max(0.001, s.maxLife);
      slLen = s.len * (0.7 + (1 - t) * 0.45);
      slW = s.width * t;
      ctx.save();
      ctx.globalAlpha = Math.min(1, t * 1.3);
      ctx.translate(s.x, s.y);
      ctx.rotate(s.angle);
      ctx.beginPath();
      ctx.moveTo(slLen * 0.55, 0);
      ctx.lineTo(0, -slW * 0.5);
      ctx.lineTo(-slLen * 0.55, 0);
      ctx.lineTo(0, slW * 0.5);
      ctx.closePath();
      ctx.fillStyle = s.color;
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.restore();
    }

    // 5. 战利品拾取磁吸能量流光
    p = G.game && G.game.player;
    if (p) {
      var pPt = worldPt(p.x, p.y, p.z || 0);
      ctx.save();
      ctx.lineCap = 'round';
      for (i = 0; i < MAX_RIBBONS; i++) {
        rb = ribbons[i];
        if (!rb.active) continue;
        t = rb.life / Math.max(0.001, rb.maxLife);
        var oPt = worldPt(rb.x0, rb.y0, 0);
        ctx.globalAlpha = t * 0.88;
        ctx.strokeStyle = INK;
        ctx.lineWidth = 5.2 * t + 1.5;
        ctx.beginPath();
        ctx.moveTo(oPt.x, oPt.y);
        ctx.quadraticCurveTo(rb.cx, rb.cy, pPt.x, pPt.y);
        ctx.stroke();
        ctx.strokeStyle = rb.color;
        ctx.lineWidth = 2.8 * t + 0.8;
        ctx.stroke();
      }
      ctx.restore();
    }

    // 6. SUPERHOT 猩红玻璃爆碎三角片（带高光棱边，时停时悬停定格在半空！）
    for (i = 0; i < MAX_SHARDS; i++) {
      var sh = shards[i];
      if (!sh.active) continue;
      t = sh.life / Math.max(0.001, sh.maxLife);
      var sz = sh.size * (0.45 + 0.55 * t);
      ctx.save();
      ctx.globalAlpha = Math.min(1, t * 1.4);
      ctx.translate(sh.x, sh.y);
      ctx.rotate(sh.rot);
      ctx.beginPath();
      ctx.moveTo(sz, 0);
      ctx.lineTo(-sz * 0.65, -sz * 0.58);
      ctx.lineTo(-sz * 0.35, sz * 0.66);
      ctx.closePath();
      ctx.fillStyle = sh.color;
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.strokeStyle = sh.hi;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(sz * 0.78, -0.5);
      ctx.lineTo(-sz * 0.46, -sz * 0.42);
      ctx.stroke();
      ctx.restore();
    }

    // 7. A+B 潮酷漫画冲击拟声词印章（CRIT! / SHATTER! / 破! / BREAK! — 爆炸尖星底 + 硬黑偏投影 + 斜体高对比）
    for (i = 0; i < MAX_COMICS; i++) {
      var cm = comics[i];
      if (!cm.active) continue;
      t = cm.life / Math.max(0.001, cm.maxLife);
      var age = 1 - t;
      var pop = age < 0.22 ? (0.55 + (age / 0.22) * 0.65) : (1.20 - (age - 0.22) * 0.25);
      var sc = cm.scale * pop;
      ctx.save();
      ctx.globalAlpha = Math.min(1, t * 2.6);
      ctx.translate(cm.x, cm.y);
      ctx.rotate(cm.rot);
      ctx.scale(sc, sc);
      // 漫画锯齿爆炸底星
      ctx.beginPath();
      for (var ci = 0; ci < 12; ci++) {
        var ca = (Math.PI * 2 * ci) / 12;
        var crx = (ci % 2 === 0 ? 34 : 18);
        var cry = (ci % 2 === 0 ? 17 : 9);
        if (ci === 0) ctx.moveTo(Math.cos(ca) * crx, Math.sin(ca) * cry);
        else ctx.lineTo(Math.cos(ca) * crx, Math.sin(ca) * cry);
      }
      ctx.closePath();
      ctx.fillStyle = INK;
      ctx.fill();
      ctx.save();
      ctx.translate(-2.5, -2.5);
      ctx.fillStyle = cm.burst;
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.0;
      ctx.stroke();
      ctx.restore();

      ctx.font = 'italic 900 15px "Bahnschrift", "Segoe UI", "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = INK;
      ctx.fillText(cm.text, 2.2, 2.2);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 4.2;
      ctx.strokeText(cm.text, 0, 0);
      ctx.fillStyle = cm.fill;
      ctx.fillText(cm.text, 0, 0);
      ctx.restore();
    }
  }

  function drawScreenOverlay(ctx, viewW, viewH) {
    if (!viewW || !viewH) return;
    var i;

    // 0. A+B 标志性视觉亮点：SUPERHOT 静止读弹 = 「纵横宇宙漫画版画定格帧」（四角粗网点暗角 + 黑金取景框 + 移动瞬间炸开退场！）
    if (G.state === 'PLAYING' && G.TimeFlow && G.TimeFlow.getScale) {
      var tsNow = G.TimeFlow.getScale();
      if (tsNow < 0.36) {
        var fStrength = Math.max(0, Math.min(1, (0.36 - tsNow) / 0.31));
        var mistDepth = 44;
        var mAlpha = (0.16 * fStrength).toFixed(3);
        ctx.save();
        // 1. 电影级冷墨柔雾暗边
        var gTop = ctx.createLinearGradient(0, 0, 0, mistDepth);
        gTop.addColorStop(0, 'rgba(7, 10, 18, ' + mAlpha + ')');
        gTop.addColorStop(1, 'rgba(7, 10, 18, 0)');
        ctx.fillStyle = gTop; ctx.fillRect(0, 0, viewW, mistDepth);
        var gBot = ctx.createLinearGradient(0, viewH, 0, viewH - mistDepth);
        gBot.addColorStop(0, 'rgba(7, 10, 18, ' + mAlpha + ')');
        gBot.addColorStop(1, 'rgba(7, 10, 18, 0)');
        ctx.fillStyle = gBot; ctx.fillRect(0, viewH - mistDepth, viewW, mistDepth);
        var gLeft = ctx.createLinearGradient(0, 0, mistDepth, 0);
        gLeft.addColorStop(0, 'rgba(7, 10, 18, ' + mAlpha + ')');
        gLeft.addColorStop(1, 'rgba(7, 10, 18, 0)');
        ctx.fillStyle = gLeft; ctx.fillRect(0, 0, mistDepth, viewH);
        var gRight = ctx.createLinearGradient(viewW, 0, viewW - mistDepth, 0);
        gRight.addColorStop(0, 'rgba(7, 10, 18, ' + mAlpha + ')');
        gRight.addColorStop(1, 'rgba(7, 10, 18, 0)');
        ctx.fillStyle = gRight; ctx.fillRect(viewW - mistDepth, 0, mistDepth, viewH);

        // 2. 四角递减漫画印刷网点（严格 moveTo 分离每个圆点，绝不产生跨屏连线黑楔！）
        var stepD = 16;
        var spanD = 124;
        ctx.fillStyle = 'rgba(7, 10, 18, ' + (0.28 * fStrength).toFixed(3) + ')';
        ctx.beginPath();
        for (var dy = 12; dy <= spanD; dy += stepD) {
          for (var dx = 12; dx <= spanD - dy * 0.72; dx += stepD) {
            var dr = Math.max(1.2, (1 - (dx + dy) / (spanD * 1.18)) * 4.2) * fStrength;
            ctx.moveTo(dx + dr, dy);
            ctx.arc(dx, dy, dr, 0, Math.PI * 2);
            ctx.moveTo(viewW - dx + dr, dy);
            ctx.arc(viewW - dx, dy, dr, 0, Math.PI * 2);
            ctx.moveTo(dx + dr, viewH - dy);
            ctx.arc(dx, viewH - dy, dr, 0, Math.PI * 2);
            ctx.moveTo(viewW - dx + dr, viewH - dy);
            ctx.arc(viewW - dx, viewH - dy, dr, 0, Math.PI * 2);
          }
        }
        ctx.fill();

        // 3. 四角粗硬墨 × 熔金双层漫画分镜取景框
        var bl = 28;
        ctx.lineCap = 'square';
        ctx.lineJoin = 'miter';
        ctx.strokeStyle = 'rgba(7, 10, 18, ' + (0.85 * fStrength).toFixed(3) + ')';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(8, 8 + bl); ctx.lineTo(8, 8); ctx.lineTo(8 + bl, 8);
        ctx.moveTo(viewW - 8 - bl, 8); ctx.lineTo(viewW - 8, 8); ctx.lineTo(viewW - 8, 8 + bl);
        ctx.moveTo(8, viewH - 8 - bl); ctx.lineTo(8, viewH - 8); ctx.lineTo(8 + bl, viewH - 8);
        ctx.moveTo(viewW - 8 - bl, viewH - 8); ctx.lineTo(viewW - 8, viewH - 8); ctx.lineTo(viewW - 8, viewH - 8 - bl);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(229, 174, 60, ' + (0.92 * fStrength).toFixed(3) + ')';
        ctx.lineWidth = 2;
        ctx.stroke();

        // 4. 底部居中极简黑金斜切水印「// TIME FROZEN //」（竖屏触屏上移避让拇指键区）
        var stampW = 186;
        var stampX = Math.round(viewW * 0.5 - stampW * 0.5);
        var isNarrowTouch = (viewW <= 680 && typeof document !== 'undefined' && document.body && document.body.classList.contains('is-touch-device'));
        var stampY = isNarrowTouch ? (viewH - 152) : (viewH - 26);
        ctx.globalAlpha = 0.88 * fStrength;
        ctx.fillStyle = '#070a12';
        ctx.beginPath();
        ctx.moveTo(stampX + 8, stampY); ctx.lineTo(stampX + stampW, stampY);
        ctx.lineTo(stampX + stampW - 8, stampY + 18); ctx.lineTo(stampX, stampY + 18);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#f5c242';
        ctx.fillRect(stampX + 8, stampY, stampW - 14, 2);
        ctx.font = 'italic 900 10.5px "Bahnschrift", "Segoe UI", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#faf6ee';
        ctx.fillText('// TIME FROZEN · 静止读弹 //', viewW * 0.5, stampY + 10);
        ctx.restore();
      }
    }

    // 0b. 撤离高潮演出（信标最后 4 秒：全屏金红汇聚速度线 + 紧张心跳脉动边栏）
    if (G.state === 'PLAYING' && G.M3 && G.M3.getBeaconClimax) {
      var bCl = G.M3.getBeaconClimax();
      if (bCl && bCl.urgent) {
        var uStr = Math.max(0.18, Math.min(1, 1 - bCl.remain / 4.0));
        var pulseC = 0.6 + Math.sin(scr.clock * 16) * 0.4;
        ctx.save();
        ctx.strokeStyle = 'rgba(245, 194, 66, ' + (0.28 + uStr * 0.42).toFixed(3) + ')';
        ctx.lineWidth = 2.6;
        for (i = 0; i < 16; i++) {
          var ca2 = (Math.PI * 2 * i) / 16 + scr.clock * 0.35;
          var rMax = Math.hypot(viewW, viewH) * 0.56;
          var rMin = rMax * (0.76 - uStr * 0.14);
          ctx.beginPath();
          ctx.moveTo(viewW * 0.5 + Math.cos(ca2) * rMin, viewH * 0.5 + Math.sin(ca2) * rMin);
          ctx.lineTo(viewW * 0.5 + Math.cos(ca2) * rMax, viewH * 0.5 + Math.sin(ca2) * rMax);
          ctx.stroke();
        }
        ctx.strokeStyle = 'rgba(255, 30, 60, ' + (0.35 + pulseC * 0.40 * uStr).toFixed(3) + ')';
        ctx.lineWidth = 6 + uStr * 4;
        ctx.strokeRect(3, 3, viewW - 6, viewH - 6);
        ctx.restore();
      }
    }

    // 1. A+B 潮酷漫画分镜斜切 × 金缮空间裂缝转场（3D ⇄ 2D ⇄ 1D）
    if (scr.dimTimer > 0) {
      var df = scr.dimTimer / Math.max(0.001, scr.dimMax);
      var open = Math.sin(df * Math.PI);
      ctx.save();
      // 1a. 对角斜切漫画分镜刀光（硬黑外框 + 熔金/次元色分裂内芯）
      var slashW = (scr.dimTo === '1D' ? 38 : 26) * open;
      ctx.globalAlpha = Math.min(0.92, open * 1.15);
      ctx.beginPath();
      ctx.moveTo(0, viewH * 0.72 - slashW);
      ctx.lineTo(viewW, viewH * 0.24 - slashW);
      ctx.lineTo(viewW, viewH * 0.24 + slashW);
      ctx.lineTo(0, viewH * 0.72 + slashW);
      ctx.closePath();
      ctx.fillStyle = INK;
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(0, viewH * 0.72 - slashW * 0.46);
      ctx.lineTo(viewW, viewH * 0.24 - slashW * 0.46);
      ctx.lineTo(viewW, viewH * 0.24 + slashW * 0.46);
      ctx.lineTo(0, viewH * 0.72 + slashW * 0.46);
      ctx.closePath();
      ctx.fillStyle = scr.dimColor;
      ctx.fill();
      ctx.strokeStyle = '#f5c242';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(0, viewH * 0.72);
      ctx.lineTo(viewW, viewH * 0.24);
      ctx.stroke();

      // 1b. 高频错位 CMYK 漫画横条撕裂
      var slices = scr.dimTo === '1D' ? 7 : 5;
      for (i = 0; i < slices; i++) {
        var sy = ((i + 0.5) / slices) * viewH + Math.sin(df * 24 + i * 2.1) * 14;
        var sh = (scr.dimTo === '1D' ? 12 : 8) * df;
        var shift = (i % 2 === 0 ? 1 : -1) * (28 * (1 - df) + 10);
        ctx.globalAlpha = df * 0.22;
        ctx.fillStyle = i % 2 === 0 ? '#38bdf8' : '#ff2a5f';
        ctx.fillRect(shift, sy - sh * 0.5, viewW, sh);
      }

      // 1c. 四角漫画集中速度线
      ctx.globalAlpha = df * 0.55;
      ctx.strokeStyle = scr.dimColor;
      ctx.lineWidth = 2.8;
      for (i = 0; i < 12; i++) {
        var ang = (Math.PI * 2 * i) / 12 + 0.18;
        var rOut = Math.hypot(viewW, viewH) * 0.58;
        var rIn = rOut * (0.68 + (1 - df) * 0.22);
        ctx.beginPath();
        ctx.moveTo(viewW * 0.5 + Math.cos(ang) * rIn, viewH * 0.5 + Math.sin(ang) * rIn);
        ctx.lineTo(viewW * 0.5 + Math.cos(ang) * rOut, viewH * 0.5 + Math.sin(ang) * rOut);
        ctx.stroke();
      }

      // 1d. 潮酷斜切漫画分镜贴标（硬黑偏移投影，Persona/纵横宇宙质感）
      if (scr.dimLabel) {
        var tagY = viewH * 0.21 - (1 - df) * 10;
        ctx.save();
        ctx.translate(viewW * 0.5, tagY);
        ctx.rotate(-0.045);
        ctx.globalAlpha = Math.min(1, open * 1.45);
        ctx.font = 'italic 900 17px "Bahnschrift", "Segoe UI", "Microsoft YaHei", sans-serif';
        var tw = Math.min(340, ctx.measureText(scr.dimLabel).width + 34);
        ctx.fillStyle = INK;
        ctx.fillRect(-tw * 0.5 + 5, -16 + 5, tw, 32);
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(-tw * 0.5, -16, tw, 32);
        ctx.strokeStyle = '#f5c242';
        ctx.lineWidth = 2.2;
        ctx.strokeRect(-tw * 0.5, -16, tw, 32);
        ctx.fillStyle = scr.dimColor;
        ctx.fillRect(-tw * 0.5, -16, 7, 32);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#ffffff';
        ctx.fillText(scr.dimLabel, 3, 1);
        ctx.restore();
      }
      ctx.restore();
    }

    // 2. 受击方向性柔雾边晕（柔渐隐珊瑚红/冰晶蓝，取代生硬实线大红框）
    if (scr.hurtTimer > 0 && G.state === 'PLAYING') {
      var hf = scr.hurtTimer / Math.max(0.001, scr.hurtMax);
      var col = scr.hurtIsShield ? 'rgba(14, 165, 233, ' : 'rgba(225, 29, 72, ';
      var hDepth = scr.hurtIsShield ? 28 : 38;
      var hAlpha = (hf * (scr.hurtIsShield ? 0.20 : 0.24)).toFixed(3);
      ctx.save();
      var ht = ctx.createLinearGradient(0, 0, 0, hDepth);
      ht.addColorStop(0, col + hAlpha + ')'); ht.addColorStop(1, col + '0)');
      ctx.fillStyle = ht; ctx.fillRect(0, 0, viewW, hDepth);
      var hb = ctx.createLinearGradient(0, viewH, 0, viewH - hDepth);
      hb.addColorStop(0, col + hAlpha + ')'); hb.addColorStop(1, col + '0)');
      ctx.fillStyle = hb; ctx.fillRect(0, viewH - hDepth, viewW, hDepth);
      var hl = ctx.createLinearGradient(0, 0, hDepth, 0);
      hl.addColorStop(0, col + hAlpha + ')'); hl.addColorStop(1, col + '0)');
      ctx.fillStyle = hl; ctx.fillRect(0, 0, hDepth, viewH);
      var hr = ctx.createLinearGradient(viewW, 0, viewW - hDepth, 0);
      hr.addColorStop(0, col + hAlpha + ')'); hr.addColorStop(1, col + '0)');
      ctx.fillStyle = hr; ctx.fillRect(viewW - hDepth, 0, hDepth, viewH);

      // 攻击来向柔光弧形提示
      var arcR = Math.min(viewW, viewH) * 0.26;
      ctx.lineCap = 'round';
      ctx.strokeStyle = col + (hf * 0.65).toFixed(2) + ')';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(viewW * 0.5, viewH * 0.5, arcR, scr.hurtAngle - 0.34, scr.hurtAngle + 0.34);
      ctx.stroke();
      ctx.restore();
    }

    // 3. 屏外高速威胁方向箭头（针对即将突脸的近战小怪 / 精英 / 掠夺者）
    if (G.state === 'PLAYING' && G.game && G.game.player && G.game.camera) {
      var cam = G.game.camera;
      var p = G.game.player;
      var hostiles = G.getAllHostiles ? G.getAllHostiles() : (G.game.enemies || []);
      var hw = viewW * 0.5;
      var hh = viewH * 0.5;
      var pad = 26;
      var shown = 0;
      var pulse = 0.65 + Math.abs(Math.sin(scr.clock * 8)) * 0.35;
      ctx.save();
      for (i = 0; i < hostiles.length && shown < 5; i++) {
        var e = hostiles[i];
        if (!e || e.dead || e.isBoss) continue;
        var sx = (e.x - cam.x) + hw;
        var sy = (e.y - cam.y) + hh;
        if (sx >= 12 && sx <= viewW - 12 && sy >= 12 && sy <= viewH - 12) continue;
        var dist = Math.hypot(e.x - p.x, e.y - p.y);
        var highPri = !!(e.isElite || e.isRaider);
        if (!highPri && (e.type !== 'melee' || dist > 560)) continue;
        var angE = Math.atan2(sy - hh, sx - hw);
        var cosA = Math.cos(angE);
        var sinA = Math.sin(angE);
        var tx = cosA !== 0 ? ((cosA > 0 ? (viewW - pad - hw) : (pad - hw)) / cosA) : 9999;
        var ty = sinA !== 0 ? ((sinA > 0 ? (viewH - pad - hh) : (pad - hh)) / sinA) : 9999;
        var scale = Math.min(Math.abs(tx), Math.abs(ty));
        var ix = hw + cosA * scale;
        var iy = hh + sinA * scale;
        ctx.save();
        ctx.translate(ix, iy);
        ctx.rotate(angE);
        ctx.globalAlpha = (highPri ? 0.92 : 0.72) * pulse;
        ctx.fillStyle = e.isElite ? '#ffd166' : (e.isRaider ? '#ff7b29' : '#ff3654');
        ctx.strokeStyle = INK;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(9, 0);
        ctx.lineTo(-6, -6);
        ctx.lineTo(-3, 0);
        ctx.lineTo(-6, 6);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
        shown++;
      }
      ctx.restore();
    }
  }

  // ==================== 音控混音器 UI + 全局 UI 交互音效 + 右侧背包自适应对齐 ====================
  var uiInited = false;
  var audioDom = {};
  var lastHoverEl = null;

  function syncAudioUI() {
    var bgmMuted = !!(G.BGM && G.BGM.isMuted && G.BGM.isMuted());
    var bgmVol = (G.BGM && G.BGM.getVolume) ? Math.round(G.BGM.getVolume() * 100) : 72;
    var sfxMuted = !!(G.SFX && G.SFX.isMuted && G.SFX.isMuted());
    var sfxVol = (G.SFX && G.SFX.getVolume) ? Math.round(G.SFX.getVolume() * 100) : 85;
    var allOff = (bgmMuted || bgmVol === 0) && (sfxMuted || sfxVol === 0);

    if (audioDom.bgmBtn) {
      audioDom.bgmBtn.textContent = bgmMuted ? 'BGM 关' : 'BGM 开';
      audioDom.bgmBtn.classList.toggle('is-off', bgmMuted);
    }
    if (audioDom.bgmVol) audioDom.bgmVol.value = String(bgmVol);
    if (audioDom.bgmPct) audioDom.bgmPct.textContent = bgmMuted ? '静音' : (bgmVol + '%');

    if (audioDom.sfxBtn) {
      audioDom.sfxBtn.textContent = sfxMuted ? '音效 关' : '音效 开';
      audioDom.sfxBtn.classList.toggle('is-off', sfxMuted);
    }
    if (audioDom.sfxVol) audioDom.sfxVol.value = String(sfxVol);
    if (audioDom.sfxPct) audioDom.sfxPct.textContent = sfxMuted ? '静音' : (sfxVol + '%');

    if (audioDom.hudBtn) {
      audioDom.hudBtn.classList.toggle('is-muted', allOff);
      var ico = audioDom.hudBtn.querySelector('.audio-ico');
      if (ico) ico.textContent = allOff ? '🔇' : (bgmMuted ? '🔈' : '🔊');
    }
    if (audioDom.lobbyBtn) {
      audioDom.lobbyBtn.classList.toggle('is-muted', allOff);
      audioDom.lobbyBtn.textContent = allOff ? '🔇 音控' : (bgmMuted ? '🔈 音控' : '🔊 音控');
    }

    var info = (G.BGM && G.BGM.getTrackInfo) ? G.BGM.getTrackInfo() : { mode: 'synth', hasCustom: false, statusText: '' };
    if (audioDom.modePiano) audioDom.modePiano.classList.toggle('is-active', info.mode === 'piano');
    if (audioDom.modeSynth) audioDom.modeSynth.classList.toggle('is-active', info.mode === 'synth');
    if (audioDom.modeCustom) {
      audioDom.modeCustom.classList.toggle('is-active', info.mode === 'custom');
      audioDom.modeCustom.classList.toggle('has-file', !!info.hasCustom);
    }
    if (audioDom.trackStatus && info.statusText) {
      audioDom.trackStatus.textContent = info.statusText;
    }
    if (audioDom.clearCustomBtn) {
      audioDom.clearCustomBtn.classList.toggle('hidden', !info.hasCustom);
    }
  }

  function setMixerOpen(open) {
    if (!audioDom.popover) return;
    audioDom.popover.classList.toggle('hidden', !open);
    if (open) syncAudioUI();
  }

  function syncLoadHudPosition() {
    var loadEl = document.getElementById('load-hud');
    var comboEl = document.getElementById('combo-hud');
    var hudRight = document.querySelector('.hud-right');
    if (!loadEl || !hudRight) return;
    var vw = window.innerWidth || 1280;
    var vh = window.innerHeight || 720;
    var radarSize = (vh < 700 || vw < 900) ? 112 : 144;
    var rect = hudRight.getBoundingClientRect();
    var topY = 76;
    if (rect && rect.bottom > 0) {
      topY = Math.round(Math.max(58, Math.min(92, rect.bottom))) + 8;
    }
    var loadTop = topY + radarSize + 10;
    loadEl.style.top = loadTop + 'px';
    if (comboEl) {
      var loadH = loadEl.offsetHeight || 68;
      comboEl.style.top = (loadTop + loadH + 8) + 'px';
    }
  }

  function findInteractiveTarget(el) {
    var cur = el;
    var depth = 0;
    while (cur && cur !== document.body && depth < 5) {
      if (cur.tagName === 'BUTTON' || (cur.classList && (cur.classList.contains('dim-pill') || cur.classList.contains('tactical-card') || cur.classList.contains('core-card') || cur.classList.contains('furnace-item')))) {
        return cur;
      }
      cur = cur.parentNode;
      depth++;
    }
    return null;
  }

  function initUI() {
    if (uiInited || typeof document === 'undefined') return;
    uiInited = true;

    audioDom = {
      hudBtn: document.getElementById('hud-audio-btn'),
      lobbyBtn: document.getElementById('lobby-audio-btn'),
      popover: document.getElementById('audio-mixer-popover'),
      closeBtn: document.getElementById('audio-mixer-close'),
      bgmBtn: document.getElementById('audio-bgm-mute'),
      bgmVol: document.getElementById('audio-bgm-vol'),
      bgmPct: document.getElementById('audio-bgm-pct'),
      sfxBtn: document.getElementById('audio-sfx-mute'),
      sfxVol: document.getElementById('audio-sfx-vol'),
      sfxPct: document.getElementById('audio-sfx-pct'),
      modePiano: document.getElementById('audio-mode-piano'),
      modeSynth: document.getElementById('audio-mode-synth'),
      modeCustom: document.getElementById('audio-mode-custom'),
      trackStatus: document.getElementById('audio-track-status'),
      importBtn: document.getElementById('audio-import-btn'),
      clearCustomBtn: document.getElementById('audio-clear-custom-btn'),
      fileInput: document.getElementById('audio-file-input')
    };

    function bindToggle(btn) {
      if (!btn) return;
      btn.addEventListener('mousedown', function (ev) { ev.stopPropagation(); });
      btn.addEventListener('click', function (ev) {
        ev.stopPropagation();
        btn.blur();
        if (G.SFX) G.SFX.unlock();
        var isHidden = audioDom.popover && audioDom.popover.classList.contains('hidden');
        setMixerOpen(isHidden);
        if (G.SFX) G.SFX.play(isHidden ? 'uiOpen' : 'uiClose');
      });
    }
    bindToggle(audioDom.hudBtn);
    bindToggle(audioDom.lobbyBtn);

    if (audioDom.popover) {
      audioDom.popover.addEventListener('mousedown', function (ev) { ev.stopPropagation(); });
      audioDom.popover.addEventListener('wheel', function (ev) { ev.stopPropagation(); });
    }
    if (audioDom.closeBtn) {
      audioDom.closeBtn.addEventListener('click', function (ev) {
        ev.stopPropagation();
        setMixerOpen(false);
        if (G.SFX) G.SFX.play('uiClose');
      });
    }
    if (audioDom.bgmBtn) {
      audioDom.bgmBtn.addEventListener('click', function (ev) {
        ev.stopPropagation();
        if (G.SFX) G.SFX.unlock();
        if (G.BGM && G.BGM.toggleMute) G.BGM.toggleMute(true);
        syncAudioUI();
        if (G.SFX) G.SFX.play('uiClick');
      });
    }
    if (audioDom.bgmVol) {
      audioDom.bgmVol.addEventListener('input', function () {
        if (G.SFX) G.SFX.unlock();
        var v = parseFloat(audioDom.bgmVol.value) / 100;
        if (G.BGM && G.BGM.setVolume) G.BGM.setVolume(v);
        syncAudioUI();
      });
    }
    if (audioDom.sfxBtn) {
      audioDom.sfxBtn.addEventListener('click', function (ev) {
        ev.stopPropagation();
        if (G.SFX) G.SFX.unlock();
        if (G.SFX && G.SFX.toggleMute) G.SFX.toggleMute();
        syncAudioUI();
        if (G.SFX && !G.SFX.isMuted()) G.SFX.play('uiClick');
      });
    }
    if (audioDom.sfxVol) {
      audioDom.sfxVol.addEventListener('input', function () {
        if (G.SFX) G.SFX.unlock();
        var v = parseFloat(audioDom.sfxVol.value) / 100;
        if (G.SFX && G.SFX.setVolume) G.SFX.setVolume(v);
        syncAudioUI();
      });
      audioDom.sfxVol.addEventListener('change', function () {
        if (G.SFX) G.SFX.play('uiClick');
      });
    }

    function bindModeBtn(btn, targetMode) {
      if (!btn) return;
      btn.addEventListener('click', function (ev) {
        ev.stopPropagation();
        if (G.SFX) G.SFX.unlock();
        if (targetMode === 'custom') {
          var info = (G.BGM && G.BGM.getTrackInfo) ? G.BGM.getTrackInfo() : null;
          if (!info || !info.hasCustom) {
            if (audioDom.fileInput) audioDom.fileInput.click();
            return;
          }
        }
        if (G.BGM && G.BGM.setMode) G.BGM.setMode(targetMode);
        syncAudioUI();
        if (G.SFX) G.SFX.play('uiClick');
      });
    }
    bindModeBtn(audioDom.modePiano, 'piano');
    bindModeBtn(audioDom.modeSynth, 'synth');
    bindModeBtn(audioDom.modeCustom, 'custom');

    if (audioDom.importBtn && audioDom.fileInput) {
      audioDom.importBtn.addEventListener('click', function (ev) {
        ev.stopPropagation();
        if (G.SFX) G.SFX.unlock();
        if (G.SFX) G.SFX.play('uiClick');
        audioDom.fileInput.value = '';
        audioDom.fileInput.click();
      });
      audioDom.fileInput.addEventListener('change', function () {
        var f = audioDom.fileInput.files && audioDom.fileInput.files[0];
        if (!f || !G.BGM || !G.BGM.importCustomFile) return;
        if (G.SFX) G.SFX.unlock();
        G.BGM.importCustomFile(f, function () { syncAudioUI(); });
      });
    }
    if (audioDom.clearCustomBtn) {
      audioDom.clearCustomBtn.addEventListener('click', function (ev) {
        ev.stopPropagation();
        if (G.SFX) G.SFX.play('uiClick');
        if (G.BGM && G.BGM.clearCustomTrack) G.BGM.clearCustomTrack(function () { syncAudioUI(); });
      });
    }

    document.addEventListener('mousedown', function (ev) {
      if (!audioDom.popover || audioDom.popover.classList.contains('hidden')) return;
      var t = ev.target;
      if (audioDom.popover.contains(t)) return;
      if (audioDom.hudBtn && audioDom.hudBtn.contains(t)) return;
      if (audioDom.lobbyBtn && audioDom.lobbyBtn.contains(t)) return;
      setMixerOpen(false);
    });

    window.addEventListener('keydown', function (ev) {
      if (ev.code === 'Escape' && audioDom.popover && !audioDom.popover.classList.contains('hidden')) {
        setMixerOpen(false);
      }
    });

    // 全局轻量 UI 悬停与点击触觉音效代理
    document.addEventListener('pointerover', function (ev) {
      var btn = findInteractiveTarget(ev.target);
      if (!btn || btn === lastHoverEl || btn.disabled) return;
      lastHoverEl = btn;
      if (G.SFX) G.SFX.play('uiHover');
    });
    document.addEventListener('pointerout', function (ev) {
      if (lastHoverEl && ev.target === lastHoverEl) lastHoverEl = null;
    });
    document.addEventListener('click', function (ev) {
      var btn = findInteractiveTarget(ev.target);
      if (!btn || btn.disabled || !G.SFX) return;
      if (btn.id === 'hud-audio-btn' || btn.id === 'lobby-audio-btn' || btn.id === 'audio-mixer-close' || btn.id === 'audio-bgm-mute' || btn.id === 'audio-sfx-mute' || btn.id === 'audio-mode-piano' || btn.id === 'audio-mode-synth' || btn.id === 'audio-mode-custom' || btn.id === 'audio-import-btn' || btn.id === 'audio-clear-custom-btn') return;
      var cls = btn.className || '';
      if (cls.indexOf('btn-equip') >= 0) G.SFX.play('uiEquip');
      else if (cls.indexOf('btn-insure') >= 0) G.SFX.play('uiInsure');
      else if (cls.indexOf('btn-sell') >= 0) G.SFX.play('uiSell');
      else if (cls.indexOf('btn-reforge') >= 0 || cls.indexOf('btn-oc') >= 0) G.SFX.play('forge');
      else if (btn.id === 'lobby-start-btn' || btn.id === 'lobby-s3-trial-btn' || btn.id === 'title-splash-btn') G.SFX.play('uiOpen');
      else G.SFX.play('uiClick');
    }, true);

    window.addEventListener('resize', syncLoadHudPosition);
    syncAudioUI();
    syncLoadHudPosition();
  }

  function tickUI(dt) {
    // 监控连击文本变化，赋予弹性跃动与里程碑音效
    var comboEl = document.getElementById('combo-hud');
    var countEl = document.getElementById('combo-count');
    if (comboEl && countEl && !comboEl.classList.contains('hidden')) {
      var num = parseInt(String(countEl.textContent || '').replace(/[^0-9]/g, ''), 10) || 0;
      if (num > scr.lastComboNum) {
        scr.lastComboNum = num;
        scr.comboPopTimer = 0.2;
        comboEl.classList.remove('is-pop');
        void comboEl.offsetWidth;
        comboEl.classList.add('is-pop');
        if (num === 5 || num === 10 || num === 20 || num === 35 || num === 50) {
          if (G.SFX) G.SFX.play('comboUp', { pitch: 1 + Math.min(0.6, num * 0.012) });
          if (G.game && G.game.player) {
            spawnRing(G.game.player.x, G.game.player.y, 14, 54, '#ffd166', 3.4, 0.28, false);
          }
        }
      } else if (num < scr.lastComboNum) {
        scr.lastComboNum = num;
      }
    } else if (scr.lastComboNum > 0) {
      scr.lastComboNum = 0;
    }
    if (scr.comboPopTimer > 0) {
      scr.comboPopTimer = Math.max(0, scr.comboPopTimer - dt);
      if (scr.comboPopTimer <= 0 && comboEl) comboEl.classList.remove('is-pop');
    }
  }

  G.JuiceVFX = {
    initUI: initUI,
    syncAudioUI: syncAudioUI,
    syncLoadHudPosition: syncLoadHudPosition,
    reset: reset,
    update: update,
    tickUI: tickUI,
    drawWorld: drawWorld,
    drawScreenOverlay: drawScreenOverlay,
    spawnRing: spawnRing,
    spawnSlash: spawnSlash,
    spawnBeam: spawnBeam,
    spawnPickupFx: spawnPickupFx,
    spawnShieldBreakFx: spawnShieldBreakFx,
    spawnDashFx: spawnDashFx,
    spawnJumpFx: spawnJumpFx,
    spawnSlamFx: spawnSlamFx,
    spawnHitJuice: spawnHitJuice,
    spawnKillJuice: spawnKillJuice,
    spawnComicImpact: spawnComicImpact,
    triggerHurtFlash: triggerHurtFlash,
    triggerDimTransition: triggerDimTransition
  };
})(window.G = window.G || {});
