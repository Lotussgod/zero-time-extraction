(function () {
  var G = (window.G = window.G || {});

  var VH = 120, GROUND_Y = VH * 0.86, DEFAULT_VW = 120, INK = '#0A0D12';
  var DEFAULT_ORDER = ['archer', 'rifleman', 'commando', 'sentry'];
  var HERO_ACCENT = { archer: '#4EF2FF', rifleman: '#FFC93C', commando: '#FF8A2A', sentry: '#F2C14E' };
  var SPRITE_URLS = {
    archer: 'assets/heroes/archer_front.png',
    rifleman: 'assets/heroes/rifleman_front.png',
    commando: 'assets/heroes/commando_front.png',
    sentry: 'assets/heroes/sentinel_front.png',
    sentry_glitch: 'assets/heroes/sentinel_glitch_sil.png'
  };
  var HERO_LAYOUT = {
    archer: { maxWRatio: 0.82, maxH: VH * 0.77, offsetX: -2.4, offsetY: 1.2 },
    rifleman: { maxWRatio: 0.82, maxH: VH * 0.77, offsetX: -1.8, offsetY: 1.2 },
    commando: { maxWRatio: 0.86, maxH: VH * 0.77, offsetX: 1.5, offsetY: 1.4 },
    sentry: { maxWRatio: 0.84, maxH: VH * 0.76, offsetX: 0.0, offsetY: -8.2 }
  };

  var lobbyEl = null, selectedId = '', hoverId = null, slots = {}, sprites = {}, spritesStarted = false, boundCount = 0;

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function easeOutQuad(p) { var x = clamp(p, 0, 1); return 1 - (1 - x) * (1 - x); }
  function easeOutBack(p) { var x = clamp(p, 0, 1) - 1, c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * x * x * x + c1 * x * x; }

  function poly(c, pts, fill, stroke, lw) {
    c.beginPath(); c.moveTo(pts[0], pts[1]);
    for (var i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]);
    c.closePath();
    if (fill) { c.fillStyle = fill; c.fill(); }
    if (stroke) { c.strokeStyle = stroke; c.lineWidth = lw || 1.6; c.lineJoin = 'miter'; c.stroke(); }
  }

  function line(c, x1, y1, x2, y2, color, lw) {
    c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2);
    c.strokeStyle = color; c.lineWidth = lw || 1.2; c.lineJoin = 'miter'; c.stroke();
  }

  function getHeroOrder() {
    if (G.CFG && G.CFG.heroOrder && G.CFG.heroOrder.length) {
      var list = [], i;
      for (i = 0; i < G.CFG.heroOrder.length; i++) {
        if (SPRITE_URLS[G.CFG.heroOrder[i]]) list.push(G.CFG.heroOrder[i]);
      }
      if (list.length) return list;
    }
    return DEFAULT_ORDER;
  }

  function markAllDirty() {
    var order = getHeroOrder();
    for (var i = 0; i < order.length; i++) { if (slots[order[i]]) slots[order[i]].dirty = true; }
  }

  function loadSprite(key, url) {
    var rec = { key: key, url: url, img: null, ready: false, failed: false };
    sprites[key] = rec;
    var img = new Image();
    rec.img = img;
    img.onload = function () {
      if (img.naturalWidth > 0) { rec.ready = true; rec.failed = false; } else { rec.failed = true; }
      markAllDirty();
    };
    img.onerror = function () { rec.ready = false; rec.failed = true; markAllDirty(); };
    img.src = url;
    if (img.complete && img.naturalWidth > 0) { rec.ready = true; rec.failed = false; }
  }

  function preloadSprites() {
    if (spritesStarted) return;
    spritesStarted = true;
    var keys = ['archer', 'rifleman', 'commando', 'sentry', 'sentry_glitch'];
    for (var i = 0; i < keys.length; i++) loadSprite(keys[i], SPRITE_URLS[keys[i]]);
  }

  function isSpriteReady(key) {
    var rec = sprites[key];
    return !!(rec && rec.ready && rec.img && rec.img.naturalWidth > 0);
  }

  function makeBgRift(initProg, vw) {
    var w = vw || DEFAULT_VW;
    var sx = 12 + Math.random() * Math.max(16, w - 24), sy = 8 + Math.random() * 54;
    var pts = [sx, sy], cx = sx, cy = sy;
    for (var s = 0; s < 3; s++) {
      cx += (Math.random() - 0.5) * 20; cy += 7 + Math.random() * 14;
      pts.push(clamp(cx, 5, w - 5), clamp(cy, 5, GROUND_Y - 6));
    }
    return { pts: pts, prog: initProg != null ? initProg : 0, spd: 0.24 + Math.random() * 0.16 };
  }

  function seedWeather(slot) {
    var w = [], i, hid = slot.id, vw = slot.vw || DEFAULT_VW;
    if (hid === 'archer') {
      for (i = 0; i < 9; i++) w.push({ x: Math.random() * vw, y: 6 + Math.random() * (GROUND_Y - 12), len: 12 + Math.random() * 18, spd: 120 + Math.random() * 90, a: 0.2 + Math.random() * 0.22 });
    } else if (hid === 'rifleman') {
      for (i = 0; i < 11; i++) w.push({ x: 6 + Math.random() * Math.max(12, vw - 12), y: 8 + Math.random() * (VH - 14), spd: 15 + Math.random() * 20, phase: Math.random() * Math.PI * 2, sz: 1.2 + Math.random() * 1.4 });
    } else if (hid === 'commando') {
      for (i = 0; i < 12; i++) w.push({ x: Math.random() * vw, y: Math.random() * (GROUND_Y + 8), vy: 11 + Math.random() * 15, vx: -5 + Math.random() * 10, sz: 1.2 + Math.random() * 1.6, warm: i % 3 === 0 });
    } else {
      for (i = 0; i < 4; i++) w.push(makeBgRift(Math.random(), vw));
    }
    slot.weather = w;
  }

  function updateWeather(slot, dt) {
    var w = slot.weather, i, item, hid = slot.id, vw = slot.vw || DEFAULT_VW;
    if (hid === 'archer') {
      for (i = 0; i < w.length; i++) {
        item = w[i]; item.x -= item.spd * dt; item.y += item.spd * 0.24 * dt;
        if (item.x < -22 || item.y > GROUND_Y + 4) { item.x = vw + 6 + Math.random() * 24; item.y = Math.random() * (GROUND_Y - 14); }
      }
    } else if (hid === 'rifleman') {
      for (i = 0; i < w.length; i++) {
        item = w[i]; item.y -= item.spd * dt; item.phase += dt * 3.4;
        if (item.y < 3) { item.y = VH - 4; item.x = 6 + Math.random() * Math.max(12, vw - 12); }
      }
    } else if (hid === 'commando') {
      for (i = 0; i < w.length; i++) {
        item = w[i]; item.x += item.vx * dt; item.y += item.vy * dt;
        if (item.y > GROUND_Y + 10) { item.y = -3; item.x = Math.random() * vw; }
        if (item.x < -4) item.x = vw + 4;
        if (item.x > vw + 4) item.x = -4;
      }
    } else {
      for (i = 0; i < w.length; i++) {
        w[i].prog += w[i].spd * dt;
        if (w[i].prog >= 1.35) w[i] = makeBgRift(0, vw);
      }
    }
  }

  function resetSlot(slot, startT, landed) {
    if (!slot) return;
    slot.t = startT; slot.dirty = true;
    slot.shakeTimer = 0; slot.shakeOffX = 0; slot.shakeOffY = 0;
    slot.archerLanded = landed; slot.commandoLanded = landed; slot.sentryBurst = landed;
    slot.dustPuffs = []; slot.voidShards = [];
    slot.glitchTimer = 0; slot.nextGlitchIn = 1.1 + Math.random() * 0.4;
    slot.glitchSlices = [0, 0, 0]; slot.glitchRifts = [];
    if (!slot.weather || !slot.weather.length) seedWeather(slot);
  }

  function ensureSlots() {
    var order = getHeroOrder();
    for (var i = 0; i < order.length; i++) {
      var id = order[i];
      if (!slots[id]) {
        slots[id] = { id: id, card: null, wrap: null, canvas: null, ctx: null, physW: 0, physH: 0, vw: DEFAULT_VW, cx: DEFAULT_VW * 0.5, weather: [] };
        resetSlot(slots[id], 1.0, true);
      }
    }
    return order;
  }

  function resolveDefaultHeroId() {
    var order = getHeroOrder();
    var activeCard = document.querySelector('.hero-card.active, .hero-card.is-selected');
    if (activeCard) {
      var cid = activeCard.getAttribute('data-hero');
      if (cid && slots[cid]) return cid;
    }
    if (G.Stash && G.Stash.getSelectedHero) {
      var sid = G.Stash.getSelectedHero();
      if (sid && slots[sid]) return sid;
    }
    var def = G.CFG && G.CFG.defaultHero;
    return (def && slots[def]) ? def : order[0];
  }

  function spawnArcherDust(slot) {
    var hx = slot.cx || DEFAULT_VW * 0.5;
    slot.dustPuffs = [
      { x: hx - 12, y: GROUND_Y + 1, vx: -30, vy: -20, sz: 5.8, life: 0.34, max: 0.34 },
      { x: hx, y: GROUND_Y + 2, vx: 4, vy: -26, sz: 5.0, life: 0.30, max: 0.30 },
      { x: hx + 11, y: GROUND_Y + 1, vx: 31, vy: -18, sz: 6.0, life: 0.36, max: 0.36 }
    ];
  }

  function spawnVoidShards(slot) {
    var hx = slot.cx || DEFAULT_VW * 0.5;
    slot.voidShards = [];
    for (var i = 0; i < 6; i++) {
      var ang = (i / 6) * Math.PI * 2 + 0.35, spd = 32 + (i % 2) * 16;
      slot.voidShards.push({
        x: hx + Math.cos(ang) * 6, y: GROUND_Y - 12 + Math.sin(ang) * 4,
        vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - 20,
        rot: ang, gold: i % 2 === 0, life: 0.48, max: 0.48
      });
    }
  }

  function cacheSentryGlitch(slot) {
    var s0 = Math.random() < 0.5 ? -3 : 3, s2 = Math.random() < 0.5 ? -3 : 3;
    slot.glitchSlices = [s0, -s0, s2];
    slot.glitchRifts = [];
    for (var i = 0; i < 3; i++) {
      var u = 0.22 + i * 0.27 + (Math.random() - 0.5) * 0.08;
      var rx = (Math.random() - 0.5) * 0.48;
      var dx = (Math.random() < 0.5 ? -1 : 1) * (0.28 + Math.random() * 0.16);
      var dy = 0.06 + Math.random() * 0.09;
      slot.glitchRifts.push({ u1: rx - dx * 0.5, v1: u - dy * 0.4, um: rx + (Math.random() - 0.5) * 0.12, vm: u + (Math.random() - 0.5) * 0.06, u2: rx + dx * 0.5, v2: u + dy * 0.5 });
    }
  }

  function computeSpriteRect(id, anchorX, anchorY, vw) {
    var lay = HERO_LAYOUT[id] || { maxWRatio: 0.84, maxH: VH * 0.77, offsetX: 0, offsetY: 1 };
    var rec = sprites[id];
    var nw = (rec && rec.img && rec.img.naturalWidth > 0) ? rec.img.naturalWidth : 155;
    var nh = (rec && rec.img && rec.img.naturalHeight > 0) ? rec.img.naturalHeight : 288;
    var maxW = (vw || DEFAULT_VW) * (lay.maxWRatio || 0.84);
    var fit = Math.min(maxW / nw, lay.maxH / nh);
    var drawW = nw * fit, drawH = nh * fit;
    return { x: anchorX + lay.offsetX - drawW * 0.5, y: anchorY + lay.offsetY - drawH, w: drawW, h: drawH };
  }

  function drawFallbackHero(c, id, cx, footY) {
    var acc = HERO_ACCENT[id] || '#4EF2FF';
    c.save();
    c.translate(cx, footY);
    if (id === 'sentry') {
      poly(c, [0, -64, 15, -24, 6, -7, -6, -7, -15, -24], '#171424', INK, 1.8);
      poly(c, [0, -64, 10, -44, 0, -35, -10, -44], acc, INK, 1.4);
      poly(c, [0, -56, 5, -47, 0, -41, -5, -47], '#06070B', INK, 1.1);
      c.fillStyle = '#FFD85A'; c.fillRect(-2.8, -48.5, 1.8, 1.6); c.fillRect(1.0, -48.5, 1.8, 1.6);
    } else if (id === 'commando') {
      poly(c, [-13, -24, 13, -24, 11, 0, -11, 0], '#B6581A', INK, 1.8);
      poly(c, [-16, -50, 16, -50, 12, -23, -12, -23], acc, INK, 1.8);
      poly(c, [-8, -64, 8, -64, 7, -49, -7, -49], '#C99B7B', INK, 1.6);
    } else if (id === 'rifleman') {
      poly(c, [-9, -25, 9, -25, 10, 0, -10, 0], '#272E3A', INK, 1.8);
      poly(c, [-11, -49, 11, -49, 8, -24, -8, -24], '#2F3846', INK, 1.8);
      poly(c, [-14, -48, -8, -48, -9, -30, -14, -30], '#B8C4D0', INK, 1.4);
      poly(c, [-7, -64, 7, -64, 6, -49, -6, -49], '#141922', INK, 1.6);
    } else {
      poly(c, [-7, -26, 7, -26, 9, 0, -9, 0], '#2E262E', INK, 1.6);
      poly(c, [-8, -50, 8, -50, 6, -24, -6, -24], '#F2F5FA', INK, 1.7);
      poly(c, [-6, -64, 6, -64, 5, -50, -5, -50], '#F1C8AB', INK, 1.5);
    }
    c.restore();
  }

  function drawBackground(c, slot, isActive) {
    var vw = slot.vw || DEFAULT_VW, hx = slot.cx || vw * 0.5;
    var bg = c.createLinearGradient(0, -10, 0, VH + 10);
    bg.addColorStop(0, '#141D2D'); bg.addColorStop(0.76, '#0E1522'); bg.addColorStop(1, '#090D16');
    c.fillStyle = bg; c.fillRect(-10, -10, vw + 20, VH + 20);
    c.fillStyle = 'rgba(130, 160, 206, 0.05)';
    for (var gx = 16; gx < vw; gx += 22) c.fillRect(gx, -8, 1, GROUND_Y + 8);

    var acc = HERO_ACCENT[slot.id] || '#4EF2FF';
    c.save();
    c.globalAlpha = isActive ? 0.14 : 0.06;
    var beamTop = Math.min(22, vw * 0.22), beamBot = Math.min(44, vw * 0.42);
    poly(c, [hx - beamTop, -8, hx + beamTop, -8, hx + beamBot, GROUND_Y, hx - beamBot, GROUND_Y], acc, null, 0);
    c.globalAlpha = isActive ? 0.11 : 0.04;
    c.beginPath(); c.arc(hx, GROUND_Y - 38, 36, 0, Math.PI * 2); c.fillStyle = acc; c.fill();
    c.restore();

    if (!isActive) return;
    var w = slot.weather, i, item;
    c.save();
    if (slot.id === 'archer') {
      c.lineWidth = 1.2;
      for (i = 0; i < w.length; i++) {
        item = w[i];
        c.strokeStyle = (i % 3 === 0 ? 'rgba(233,255,255,' : 'rgba(78,242,255,') + item.a + ')';
        c.beginPath(); c.moveTo(item.x, item.y); c.lineTo(item.x + item.len, item.y - item.len * 0.24); c.stroke();
      }
    } else if (slot.id === 'rifleman') {
      for (i = 0; i < w.length; i++) {
        item = w[i];
        c.fillStyle = (i % 2 === 0 ? 'rgba(255,201,60,' : 'rgba(255,244,194,') + clamp((item.y / VH) * 0.7, 0.1, 0.6) + ')';
        c.fillRect(item.x + Math.sin(item.phase) * 2.8, item.y, item.sz, item.sz);
      }
    } else if (slot.id === 'commando') {
      for (i = 0; i < w.length; i++) {
        item = w[i];
        c.fillStyle = item.warm ? 'rgba(255,138,42,0.34)' : 'rgba(196,208,224,0.24)';
        c.fillRect(item.x, item.y, item.sz, item.sz);
      }
    } else {
      for (i = 0; i < w.length; i++) {
        item = w[i];
        var segs = (item.pts.length / 2) - 1, fade = item.prog > 1 ? clamp(1 - (item.prog - 1) / 0.35, 0, 1) : 1, maxSeg = clamp(item.prog, 0, 1) * segs;
        c.strokeStyle = 'rgba(122,60,255,' + (0.52 * fade) + ')'; c.lineWidth = 1.5;
        c.beginPath(); c.moveTo(item.pts[0], item.pts[1]);
        for (var s = 0; s < segs; s++) {
          if (maxSeg <= s) break;
          var frac = clamp(maxSeg - s, 0, 1);
          c.lineTo(lerp(item.pts[s * 2], item.pts[(s + 1) * 2], frac), lerp(item.pts[s * 2 + 1], item.pts[(s + 1) * 2 + 1], frac));
        }
        c.stroke();
      }
    }
    c.restore();
  }

  function drawHorizon(c, slot, isActive) {
    var vw = slot.vw || DEFAULT_VW, hx = slot.cx || vw * 0.5, id = slot.id;
    c.fillStyle = '#0D131F'; c.fillRect(-10, GROUND_Y, vw + 20, VH - GROUND_Y + 12);
    line(c, -10, GROUND_Y, vw + 10, GROUND_Y, INK, 2.2);
    line(c, -10, GROUND_Y + 1.8, vw + 10, GROUND_Y + 1.8, 'rgba(148,180,224,0.28)', 1.1);
    c.fillStyle = id === 'sentry' ? (isActive ? 'rgba(122,60,255,0.26)' : 'rgba(10,13,18,0.52)') : (isActive ? 'rgba(0,0,0,0.44)' : 'rgba(10,13,18,0.52)');
    c.beginPath(); c.ellipse(hx, GROUND_Y + 3, id === 'sentry' ? 23 : 24, 4.4, 0, 0, Math.PI * 2); c.fill();
    if (id === 'sentry') {
      c.strokeStyle = isActive ? 'rgba(242,193,78,0.45)' : 'rgba(242,193,78,0.18)'; c.lineWidth = 1.1; c.stroke();
    }
  }

  function drawSpriteOrFallback(c, id, rect, hx) {
    c.globalAlpha = 1;
    if (isSpriteReady(id)) c.drawImage(sprites[id].img, rect.x, rect.y, rect.w, rect.h);
    else drawFallbackHero(c, id, hx, GROUND_Y);
  }

  function drawArcherStage(c, slot, isActive) {
    var vw = slot.vw || DEFAULT_VW, hx = slot.cx || vw * 0.5;
    var t = slot.t, idleT = isActive ? Math.max(0, t - 0.8) : 0;
    var rect = computeSpriteRect('archer', hx, GROUND_Y, vw);
    var ox = 0, sx = 1, sy = 1, tilt = 0;

    if (isActive && t < 0.35) {
      var p = t / 0.35, alphas = [0.56, 0.34, 0.18];
      ox = -44 * (1 - easeOutQuad(p)); tilt = (1 - p) * 0.14; sx = lerp(0.94, 1.0, p); sy = lerp(1.06, 1.0, p);
      for (var k = 0; k < 3; k++) {
        var tp = clamp(p - (k + 1) * 0.08, 0, 1), tx = hx - 44 * (1 - easeOutQuad(tp));
        c.save(); c.globalAlpha = alphas[k]; c.strokeStyle = k === 0 ? '#E9FFFF' : '#4EF2FF'; c.lineWidth = 3.2 - k * 0.7;
        c.beginPath(); c.arc(tx - 2, GROUND_Y - 40, 26 - k * 2.5, -1.0 + tp * 1.4, 1.05 + tp * 1.1); c.stroke();
        c.restore();
      }
    } else if (isActive && t < 0.8) {
      var eb = easeOutBack((t - 0.35) / 0.45); sy = lerp(0.84, 1.0, eb); sx = lerp(1.13, 1.0, eb);
    } else if (isActive) {
      var b = Math.sin(idleT * Math.PI * 1.05) * 0.018; sy = 1 + b; sx = 1 - b * 0.5;
    }

    if (isActive && slot.dustPuffs.length) {
      for (var di = 0; di < slot.dustPuffs.length; di++) {
        var d = slot.dustPuffs[di];
        c.save(); c.globalAlpha = clamp(d.life / d.max, 0, 1) * 0.86;
        poly(c, [d.x, d.y - d.sz, d.x + d.sz * 0.9, d.y + d.sz * 0.55, d.x - d.sz * 0.9, d.y + d.sz * 0.5], '#E9FFFF', INK, 1);
        c.restore();
      }
    }

    c.save();
    c.translate(hx + ox, GROUND_Y); if (tilt !== 0) c.rotate(tilt); c.scale(sx, sy); c.translate(-hx, -GROUND_Y);
    drawSpriteOrFallback(c, 'archer', rect, hx);
    c.restore();

    if (isActive && t >= 0.8 && (idleT % 1.4) < 0.28) {
      var ga = 1 - (idleT % 1.4) / 0.28, gx = rect.x + rect.w * 0.87, gy = rect.y + rect.h * 0.39, gs = 3.6 + ga * 3.8;
      c.save(); c.globalAlpha = ga;
      poly(c, [gx, gy - gs, gx + 1.2, gy - 1.2, gx + gs, gy, gx + 1.2, gy + 1.2, gx, gy + gs, gx - 1.2, gy + 1.2, gx - gs, gy, gx - 1.2, gy - 1.2], '#E9FFFF', null, 0);
      c.restore();
    }
  }

  function drawRiflemanStage(c, slot, isActive) {
    var vw = slot.vw || DEFAULT_VW, hx = slot.cx || vw * 0.5;
    var t = slot.t, idleT = isActive ? Math.max(0, t - 0.8) : 0;
    var rect = computeSpriteRect('rifleman', hx, GROUND_Y, vw);
    var ox = 0, sy = 1, sx = 1, sway = 0, wallOff = Math.min(30, vw * 0.25), wallX = hx + wallOff;

    if (isActive && t < 0.4) { ox = -34 * (1 - easeOutQuad(t / 0.4)); sy = 0.97; sx = 1.04; wallX = vw + 16; }
    else if (isActive && t < 0.8) { wallX = lerp(vw + 10, hx + wallOff, easeOutBack((t - 0.4) / 0.4)); }
    else if (isActive) { sy = 1 + Math.sin(idleT * Math.PI * 1.1) * 0.015; sway = Math.sin(idleT * 2.2) * 0.012; }

    poly(c, [wallX + 3, GROUND_Y - 46, wallX + 20, GROUND_Y - 46, wallX + 20, GROUND_Y, wallX, GROUND_Y], '#232B38', INK, 2.0);
    line(c, wallX + 3.5, GROUND_Y - 44, wallX + 19, GROUND_Y - 44, '#A6BCD4', 1.6);
    line(c, wallX + 3, GROUND_Y - 25, wallX + 18.5, GROUND_Y - 25, '#141922', 1.3);
    c.fillStyle = '#FFC93C'; c.fillRect(wallX + 5, GROUND_Y - 14, 10, 2.5);

    c.save();
    c.translate(hx + ox, GROUND_Y); if (sway !== 0) c.rotate(sway); c.scale(sx, sy); c.translate(-hx, -GROUND_Y);
    drawSpriteOrFallback(c, 'rifleman', rect, hx);
    if (isActive && t < 0.4) {
      var sweepX = rect.x - 18 + (t / 0.4) * (rect.w + 40);
      c.save(); c.beginPath(); c.rect(rect.x, rect.y, rect.w, rect.h); c.clip(); c.globalAlpha = 0.36;
      poly(c, [sweepX, rect.y, sweepX + 14, rect.y, sweepX - 7, rect.y + rect.h, sweepX - 20, rect.y + rect.h], '#FFF4C2', null, 0);
      c.restore();
    }
    c.restore();
  }

  function drawCommandoStage(c, slot, isActive) {
    var vw = slot.vw || DEFAULT_VW, hx = slot.cx || vw * 0.5;
    var t = slot.t, idleT = isActive ? Math.max(0, t - 0.8) : 0;
    var rect = computeSpriteRect('commando', hx, GROUND_Y, vw);
    var dropY = 0, sx = 1, sy = 1;

    if (isActive && t < 0.25) { var dp = t / 0.25; dropY = -66 * (1 - dp * dp); sx = 0.88; sy = 1.15; }
    else if (isActive && t < 0.55) { var seb = easeOutBack((t - 0.25) / 0.3); sx = lerp(1.18, 1.0, seb); sy = lerp(0.82, 1.0, seb); }
    else if (isActive && t >= 0.8) { var br = Math.sin(idleT * Math.PI * 0.9) * 0.022; sy = 1 + br; sx = 1 - br * 0.45; }

    if (isActive && t >= 0.25 && t <= 0.62) {
      var wp = (t - 0.25) / 0.37, rx = easeOutQuad(wp) * Math.min(46, vw * 0.42);
      c.save(); c.globalAlpha = clamp(1 - wp, 0, 1) * 0.9;
      c.strokeStyle = INK; c.lineWidth = 3.8;
      c.beginPath(); c.ellipse(hx, GROUND_Y + 1, rx, Math.max(1.5, rx * 0.24), 0, 0, Math.PI * 2); c.stroke();
      c.strokeStyle = '#FF8A2A'; c.lineWidth = 2.0; c.stroke();
      c.strokeStyle = '#E8DFD0'; c.lineWidth = 1.1;
      c.beginPath(); c.ellipse(hx, GROUND_Y + 1, rx * 0.72, Math.max(1, rx * 0.17), 0, 0, Math.PI * 2); c.stroke();
      c.restore();
    }

    c.save();
    c.translate(hx, GROUND_Y + dropY); c.scale(sx, sy); c.translate(-hx, -GROUND_Y);
    drawSpriteOrFallback(c, 'commando', rect, hx);
    c.restore();
  }

  function drawSentryStage(c, slot, isActive) {
    var vw = slot.vw || DEFAULT_VW, hx = slot.cx || vw * 0.5;
    var t = slot.t, idleT = isActive ? Math.max(0, t - 0.8) : 0;

    if (isActive && t < 0.25) {
      var bp = clamp(t / 0.25, 0, 1), bw = 7 + easeOutQuad(bp) * 22, bh = 30 + easeOutQuad(bp) * 74;
      c.save();
      c.globalAlpha = 0.35 + bp * 0.36;
      poly(c, [hx - bw, GROUND_Y, hx - bw * 0.42, GROUND_Y - bh, hx, GROUND_Y - bh - 8, hx + bw * 0.42, GROUND_Y - bh, hx + bw, GROUND_Y], '#F2C14E', null, 0);
      c.globalAlpha = 0.68;
      poly(c, [hx - bw * 0.4, GROUND_Y, hx - bw * 0.15, GROUND_Y - bh * 0.92, hx, GROUND_Y - bh - 4, hx + bw * 0.15, GROUND_Y - bh * 0.92, hx + bw * 0.4, GROUND_Y], '#FFF1B8', null, 0);
      c.restore();
      poly(c, [hx - bw * 1.1, GROUND_Y + 1, hx - bw * 0.5, GROUND_Y - 7, hx, GROUND_Y - 12, hx + bw * 0.5, GROUND_Y - 7, hx + bw * 1.1, GROUND_Y + 1], '#F2C14E', INK, 1.3);
      poly(c, [hx - 5, GROUND_Y - 16, hx - 1, GROUND_Y - 16, hx - 2.8, GROUND_Y, hx - 6.2, GROUND_Y], '#10141E', INK, 1.5);
      poly(c, [hx + 1, GROUND_Y - 16, hx + 5, GROUND_Y - 16, hx + 6.2, GROUND_Y, hx + 2.8, GROUND_Y], '#10141E', INK, 1.5);
      poly(c, [hx - 8, GROUND_Y - 33, hx + 8, GROUND_Y - 33, hx + 5.8, GROUND_Y - 16, hx - 5.8, GROUND_Y - 16], '#10141E', INK, 1.6);
      poly(c, [hx - 4.6, GROUND_Y - 43, hx + 4.6, GROUND_Y - 43, hx + 4.6, GROUND_Y - 33.5, hx - 4.6, GROUND_Y - 33.5], '#10141E', INK, 1.5);
    } else {
      var hoverDelta = 0;
      if (isActive && t < 0.8) {
        var rp = (t - 0.25) / 0.55;
        hoverDelta = lerp(8.2, 0, easeOutQuad(rp));
        if (rp < 0.45) {
          c.save(); c.globalAlpha = (1 - rp / 0.45) * 0.34;
          poly(c, [hx - 16, GROUND_Y, hx - 7, 4, hx + 7, 4, hx + 16, GROUND_Y], '#F2C14E', null, 0);
          c.restore();
        }
      } else if (isActive) {
        hoverDelta = Math.sin(idleT * Math.PI) * 2.4;
      }

      var rect = computeSpriteRect('sentry', hx, GROUND_Y + hoverDelta, vw);
      if (isActive && slot.glitchTimer > 0 && isSpriteReady('sentry_glitch')) {
        var bandH = rect.h / 3, silImg = sprites.sentry_glitch.img;
        for (var s = 0; s < 3; s++) {
          c.save(); c.beginPath(); c.rect(0, rect.y + s * bandH, vw, bandH + 0.4); c.clip();
          c.globalAlpha = 1; c.drawImage(silImg, rect.x + (slot.glitchSlices[s] || 0), rect.y, rect.w, rect.h);
          c.restore();
        }
        c.strokeStyle = '#7A3CFF'; c.lineWidth = 1.9;
        var cx = rect.x + rect.w * 0.5;
        for (var r = 0; r < slot.glitchRifts.length; r++) {
          var rf = slot.glitchRifts[r];
          c.beginPath(); c.moveTo(cx + rf.u1 * rect.w, rect.y + rf.v1 * rect.h);
          c.lineTo(cx + rf.um * rect.w, rect.y + rf.vm * rect.h);
          c.lineTo(cx + rf.u2 * rect.w, rect.y + rf.v2 * rect.h); c.stroke();
        }
      } else {
        drawSpriteOrFallback(c, 'sentry', rect, hx);
      }
    }

    if (isActive && slot.voidShards.length) {
      for (var si = 0; si < slot.voidShards.length; si++) {
        var sh = slot.voidShards[si];
        c.save(); c.globalAlpha = clamp(sh.life / sh.max, 0, 1); c.translate(sh.x, sh.y); c.rotate(sh.rot);
        poly(c, [0, -4, 3.2, -1.8, 3.2, 1.8, 0, 4, -3.2, 1.8, -3.2, -1.8], sh.gold ? '#F2C14E' : '#241838', INK, 1.1);
        c.restore();
      }
    }
  }

  var STAGE_DRAWERS = { archer: drawArcherStage, rifleman: drawRiflemanStage, commando: drawCommandoStage, sentry: drawSentryStage };

  function isLobbyVisible() {
    if (document.hidden || G.state === 'PLAYING') return false;
    if (!lobbyEl) lobbyEl = document.getElementById('lobby-overlay');
    if (!lobbyEl || lobbyEl.classList.contains('hidden')) return false;
    var probe = lobbyEl.firstElementChild || lobbyEl;
    return probe.offsetParent !== null || lobbyEl.getClientRects().length > 0;
  }

  function findParentCard(el) {
    var cur = el;
    while (cur && cur !== document.body) {
      if (cur.classList && cur.classList.contains('hero-card')) return cur;
      cur = cur.parentNode;
    }
    return null;
  }

  function bindCards() {
    ensureSlots();
    if (!lobbyEl) lobbyEl = document.getElementById('lobby-overlay');
    var nodes = document.querySelectorAll('.hero-card-stage[data-hero-id]'), count = 0;
    for (var i = 0; i < nodes.length; i++) {
      var cvs = nodes[i], hid = cvs.getAttribute('data-hero-id');
      if (!hid || !slots[hid]) continue;
      count++;
      var slot = slots[hid], wrap = cvs.parentNode, card = findParentCard(wrap);
      if (slot.canvas !== cvs) {
        slot.canvas = cvs; slot.wrap = wrap; slot.card = card;
        slot.ctx = cvs.getContext ? cvs.getContext('2d') : null;
        slot.physW = 0; slot.physH = 0; slot.dirty = true;
      }
      if (card && !card._hsBound) {
        card._hsBound = true;
        (function (id) {
          card.addEventListener('mouseenter', function () { setHover(id); });
          card.addEventListener('mouseleave', function () { if (hoverId === id) setHover(null); });
        })(hid);
      }
    }
    boundCount = count;
    if (!selectedId || !slots[selectedId]) selectedId = resolveDefaultHeroId();
  }

  function init() {
    lobbyEl = document.getElementById('lobby-overlay');
    preloadSprites(); ensureSlots(); bindCards();
    selectedId = resolveDefaultHeroId();
  }

  function setHover(heroId) {
    ensureSlots();
    var next = (heroId && slots[heroId]) ? heroId : null;
    if (next === hoverId) return;
    var prev = hoverId;
    hoverId = next;
    if (prev && slots[prev] && prev !== selectedId) resetSlot(slots[prev], 1.0, true);
    if (next && slots[next]) resetSlot(slots[next], 0, false);
    if (G.LobbyBg && G.LobbyBg.setThemeHero) G.LobbyBg.setThemeHero(next || selectedId);
  }

  function setSelected(heroId) {
    ensureSlots();
    var next = (heroId && slots[heroId]) ? heroId : resolveDefaultHeroId(), prev = selectedId;
    selectedId = next;
    if (prev && prev !== next && slots[prev] && prev !== hoverId) resetSlot(slots[prev], 1.0, true);
    if (slots[next]) {
      if (next === hoverId || prev === next) slots[next].dirty = true;
      else resetSlot(slots[next], 0, false);
    }
    if (G.LobbyBg && G.LobbyBg.setThemeHero) G.LobbyBg.setThemeHero(next);
  }

  function onLobbyShow(selectedHeroId) {
    var order = ensureSlots();
    preloadSprites(); bindCards();
    hoverId = null;
    selectedId = (selectedHeroId && slots[selectedHeroId]) ? selectedHeroId : resolveDefaultHeroId();
    for (var i = 0; i < order.length; i++) {
      var id = order[i];
      resetSlot(slots[id], id === selectedId ? 0 : 1.0, id !== selectedId);
    }
    if (G.LobbyBg && G.LobbyBg.setThemeHero) G.LobbyBg.setThemeHero(selectedId);
  }

  function updateSlotSim(slot, safeDt) {
    slot.t += safeDt;
    updateWeather(slot, safeDt);
    if (slot.id === 'archer' && !slot.archerLanded && slot.t >= 0.35) { slot.archerLanded = true; spawnArcherDust(slot); }
    if (slot.id === 'commando' && !slot.commandoLanded && slot.t >= 0.25) { slot.commandoLanded = true; slot.shakeTimer = 0.06; slot.shakeOffX = 2.0; slot.shakeOffY = -1.6; }
    if (slot.id === 'sentry' && !slot.sentryBurst && slot.t >= 0.04) { slot.sentryBurst = true; spawnVoidShards(slot); }

    if (slot.shakeTimer > 0) {
      slot.shakeTimer = Math.max(0, slot.shakeTimer - safeDt);
      var sSign = slot.shakeTimer > 0.03 ? 1 : -1;
      slot.shakeOffX = sSign * 2.0 * (slot.shakeTimer / 0.06);
      slot.shakeOffY = -sSign * 1.6 * (slot.shakeTimer / 0.06);
    } else { slot.shakeOffX = 0; slot.shakeOffY = 0; }
    for (var di = slot.dustPuffs.length - 1; di >= 0; di--) {
      var dp = slot.dustPuffs[di];
      dp.x += dp.vx * safeDt; dp.y += dp.vy * safeDt; dp.vy += 65 * safeDt; dp.life -= safeDt;
      if (dp.life <= 0) slot.dustPuffs.splice(di, 1);
    }
    for (var si = slot.voidShards.length - 1; si >= 0; si--) {
      var sh = slot.voidShards[si];
      sh.x += sh.vx * safeDt; sh.y += sh.vy * safeDt; sh.rot += 5 * safeDt; sh.life -= safeDt;
      if (sh.life <= 0) slot.voidShards.splice(si, 1);
    }
    if (slot.id === 'sentry' && slot.t >= 0.8) {
      if (slot.glitchTimer > 0) slot.glitchTimer = Math.max(0, slot.glitchTimer - safeDt);
      else if ((slot.nextGlitchIn -= safeDt) <= 0) { slot.glitchTimer = 0.08; slot.nextGlitchIn = 1.1 + Math.random() * 0.4; cacheSentryGlitch(slot); }
    } else slot.glitchTimer = 0;
  }

  function renderSlot(slot, isActive) {
    var c = slot.ctx, drawer = STAGE_DRAWERS[slot.id];
    if (!c || !drawer) return;
    var vw = slot.vw || DEFAULT_VW;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, slot.physW, slot.physH);
    var scale = slot.physH / VH;
    c.setTransform(scale, 0, 0, scale, 0, 0);
    c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high';

    c.save();
    c.beginPath(); c.rect(0, 0, vw, VH); c.clip();
    c.fillStyle = '#090D16'; c.fillRect(-10, -10, vw + 20, VH + 20);
    c.translate(slot.shakeOffX, slot.shakeOffY);
    drawBackground(c, slot, isActive);
    drawHorizon(c, slot, isActive);
    drawer(c, slot, isActive);
    c.restore();

    if (!isActive) { c.fillStyle = 'rgba(10, 13, 18, 0.56)'; c.fillRect(0, 0, vw, VH); }
  }

  function tick(rawDt) {
    var safeDt = Math.min(Math.max(rawDt || 0, 0), 0.05);
    if (!isLobbyVisible()) {
      if (hoverId !== null) {
        var prevH = hoverId; hoverId = null;
        if (prevH !== selectedId && slots[prevH]) resetSlot(slots[prevH], 1.0, true);
      }
      return;
    }

    var order = ensureSlots(), needBind = (boundCount === 0), i, slot;
    if (!needBind) {
      for (i = 0; i < order.length; i++) {
        slot = slots[order[i]];
        if (slot && slot.canvas && !slot.canvas.isConnected) { needBind = true; break; }
      }
    }
    if (needBind) bindCards();
    if (!selectedId || !slots[selectedId]) selectedId = resolveDefaultHeroId();

    var dpr = window.devicePixelRatio || 1;
    for (i = 0; i < order.length; i++) {
      var id = order[i]; slot = slots[id];
      if (!slot || !slot.wrap || !slot.canvas || !slot.ctx) continue;
      var rect = slot.wrap.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) continue;
      var targetW = Math.max(1, Math.round(rect.width * dpr));
      var targetH = Math.max(1, Math.round(rect.height * dpr));
      var nextVw = clamp(VH * (rect.width / rect.height), 64, 240);
      if (slot.canvas.width !== targetW || slot.canvas.height !== targetH || slot.physW !== targetW || slot.physH !== targetH || Math.abs((slot.vw || 0) - nextVw) > 0.5) {
        slot.canvas.width = targetW; slot.canvas.height = targetH;
        slot.physW = targetW; slot.physH = targetH;
        slot.vw = nextVw; slot.cx = nextVw * 0.5;
        seedWeather(slot);
        slot.dirty = true;
      }
      var isActive = (id === selectedId || id === hoverId);
      if (!isActive) {
        if (!slot.dirty) continue;
        renderSlot(slot, false);
        slot.dirty = false;
      } else {
        updateSlotSim(slot, safeDt);
        renderSlot(slot, true);
        slot.dirty = false;
      }
    }
  }

  G.HeroShowcase = {
    init: init, bindCards: bindCards, setSelected: setSelected,
    setHover: setHover, onLobbyShow: onLobbyShow, tick: tick, setHero: setSelected,
    markAllDirty: markAllDirty
  };
})();
