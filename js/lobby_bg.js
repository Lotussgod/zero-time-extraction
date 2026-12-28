(function () {
  var G = (window.G = window.G || {});
  var INK = '#0A0D12', DUST_CAP = 45, POLY_CAP = 7, RIFT_CAP = 4, TICK_CAP = 3;

  var THEMES = {
    archer:   { p: [76, 232, 255],  s: [198, 250, 255] },
    rifleman: { p: [245, 183, 59],  s: [255, 232, 148] },
    commando: { p: [255, 107, 43],  s: [255, 194, 110] },
    sentry:   { p: [122, 60, 255],  s: [255, 209, 102] }
  };

  var OCT_V = [[0,-1,0],[1,0,0],[0,0,1],[-1,0,0],[0,0,-1],[0,1,0]];
  var OCT_E = [0,1, 0,2, 0,3, 0,4, 5,1, 5,2, 5,3, 5,4, 1,2, 2,3, 3,4, 4,1];
  var CUBE_V = [[-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]];
  var CUBE_E = [0,1, 1,2, 2,3, 3,0, 4,5, 5,6, 6,7, 7,4, 0,4, 1,5, 2,6, 3,7];
  var PRISM_V = [[0,-1.15,0],[0.85,-0.15,0.5],[-0.85,-0.15,0.5],[0,-0.15,-0.95],[0,1.15,0]];
  var PRISM_E = [0,1, 0,2, 0,3, 4,1, 4,2, 4,3, 1,2, 2,3, 3,1];

  var canvas = null, ctx = null, lobbyEl = null, mouseBound = false;
  var physW = 0, physH = 0, cssW = 1280, cssH = 720, dpr = 1;
  var gridScroll = 0, time = 0, drawCount = 0, mouseNX = 0, mouseNY = 0, parX = 0, parY = 0;
  var targetHero = 'rifleman';
  var curP = [245, 183, 59], curS = [255, 232, 148], tgtP = [245, 183, 59], tgtS = [255, 232, 148];
  var polys = [], dusts = [], rifts = [], ticks = [];

  function initPools() {
    var i, cfgs = [
      [0,0.12,0.18,42,0.25,0.42,0.9,0], [1,0.27,0.31,28,-0.34,0.28,0.55,1],
      [2,0.48,0.14,36,0.18,-0.36,0.72,0], [0,0.74,0.22,46,-0.22,0.31,1.05,1],
      [1,0.89,0.15,32,0.38,-0.26,0.65,0], [2,0.84,0.38,24,-0.44,-0.38,0.8,0],
      [0,0.20,0.42,22,0.48,0.22,0.6,1]
    ];
    polys.length = 0; dusts.length = 0; rifts.length = 0; ticks.length = 0;
    for (i = 0; i < POLY_CAP; i++) {
      var c = cfgs[i];
      polys.push({ kind: c[0], nx: c[1], ny: c[2], r: c[3], ax: i * 0.9, ay: i * 1.3, rx: c[4], ry: c[5], pMul: c[6], gold: !!c[7], px: [0,0,0,0,0,0,0,0], py: [0,0,0,0,0,0,0,0] });
    }
    for (i = 0; i < DUST_CAP; i++) {
      dusts.push({ nx: Math.random(), ny: Math.random(), spd: 0.018 + (i % 7) * 0.0055, drift: (i % 2 === 0 ? 1 : -1) * (0.004 + (i % 5) * 0.002), sz: 1.8 + (i % 4) * 0.95, phase: i * 0.7, gold: (i % 3 === 0) });
    }
    for (i = 0; i < RIFT_CAP; i++) {
      rifts.push({ x: 0.1 + i * 0.24, y: 0.12 + (i % 2) * 0.28, len: 160 + i * 48, ang: -0.42 + (i % 2) * 0.18, timer: i * 1.1, life: 0.42 + (i % 3) * 0.14, cd: 2.2 + i * 1.3, active: false });
    }
    for (i = 0; i < TICK_CAP; i++) {
      ticks.push({ nx: 0.08 + i * 0.36, ny: 0.26 + i * 0.18, w: 58 + i * 24, spd: 0.08 + i * 0.03, alpha: 0.22 + i * 0.06 });
    }
  }

  function rgbStr(arr, a) {
    return 'rgba(' + Math.round(arr[0]) + ',' + Math.round(arr[1]) + ',' + Math.round(arr[2]) + ',' + a + ')';
  }

  function setThemeHero(heroId) {
    var id = THEMES[heroId] ? heroId : 'rifleman';
    targetHero = id;
    var th = THEMES[id];
    tgtP[0] = th.p[0]; tgtP[1] = th.p[1]; tgtP[2] = th.p[2];
    tgtS[0] = th.s[0]; tgtS[1] = th.s[1]; tgtS[2] = th.s[2];
  }

  function onMouseMove(e) {
    if (G.state === 'PLAYING' || document.hidden) return;
    var w = window.innerWidth || 1280, h = window.innerHeight || 720;
    var cx = (e && typeof e.clientX === 'number') ? e.clientX : w * 0.5;
    var cy = (e && typeof e.clientY === 'number') ? e.clientY : h * 0.5;
    mouseNX = Math.max(-1, Math.min(1, (cx / Math.max(1, w) - 0.5) * 2));
    mouseNY = Math.max(-1, Math.min(1, (cy / Math.max(1, h) - 0.5) * 2));
  }

  function init() {
    lobbyEl = document.getElementById('lobby-overlay');
    canvas = document.getElementById('lobby-bg-canvas');
    ctx = (canvas && canvas.getContext) ? canvas.getContext('2d') : null;
    if (!polys.length) initPools();
    if (!mouseBound && typeof window !== 'undefined' && window.addEventListener) {
      mouseBound = true;
      window.addEventListener('mousemove', onMouseMove);
    }
    setThemeHero((G.Stash && G.Stash.getSelectedHero) ? G.Stash.getSelectedHero() : 'rifleman');
    curP[0] = tgtP[0]; curP[1] = tgtP[1]; curP[2] = tgtP[2];
    curS[0] = tgtS[0]; curS[1] = tgtS[1]; curS[2] = tgtS[2];
  }

  function isVisible() {
    if (document.hidden || G.state === 'PLAYING') return false;
    if (!lobbyEl) lobbyEl = document.getElementById('lobby-overlay');
    return !(!lobbyEl || lobbyEl.classList.contains('hidden') || lobbyEl.offsetParent === null);
  }

  function syncCanvasSize() {
    if (!canvas || !ctx) return false;
    var rect = canvas.getBoundingClientRect ? canvas.getBoundingClientRect() : null;
    var nw = (rect && rect.width > 0) ? rect.width : (window.innerWidth || 1280);
    var nh = (rect && rect.height > 0) ? rect.height : (window.innerHeight || 720);
    var ndpr = Math.min(window.devicePixelRatio || 1, 2);
    var pw = Math.max(1, Math.round(nw * ndpr)), ph = Math.max(1, Math.round(nh * ndpr));
    if (pw !== physW || ph !== physH || Math.abs(ndpr - dpr) > 0.01) {
      physW = pw; physH = ph; cssW = nw; cssH = nh; dpr = ndpr;
      canvas.width = pw; canvas.height = ph;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return true;
  }

  function drawBackdrop(c, w, h) {
    var grad = c.createRadialGradient(w * 0.5 + parX * 1.4, h * 0.36 + parY * 1.2, 40, w * 0.5, h * 0.5, Math.max(w, h) * 0.72);
    grad.addColorStop(0, '#141c2b'); grad.addColorStop(0.52, '#0c111b'); grad.addColorStop(1, '#06090f');
    c.fillStyle = grad; c.fillRect(0, 0, w, h);

    var pulse = 0.085 + Math.sin(time * 1.65) * 0.032;
    var aura = c.createRadialGradient(w * 0.5 + parX * 2.0, h * 0.34 + parY * 1.4, 20, w * 0.5, h * 0.34, Math.min(w, h) * 0.58);
    aura.addColorStop(0, rgbStr(curP, pulse.toFixed(3)));
    aura.addColorStop(0.55, rgbStr(curS, (pulse * 0.42).toFixed(3)));
    aura.addColorStop(1, 'rgba(6,9,15,0)');
    c.fillStyle = aura; c.fillRect(0, 0, w, h);

    var vw = Math.min(w, h) * 0.24;
    c.fillStyle = 'rgba(4,6,10,0.68)';
    c.beginPath();
    c.moveTo(0, 0); c.lineTo(vw, 0); c.lineTo(0, vw * 0.75); c.closePath();
    c.moveTo(w, 0); c.lineTo(w - vw, 0); c.lineTo(w, vw * 0.75); c.closePath();
    c.moveTo(0, h); c.lineTo(vw, h); c.lineTo(0, h - vw * 0.65); c.closePath();
    c.moveTo(w, h); c.lineTo(w - vw, h); c.lineTo(w, h - vw * 0.65); c.closePath();
    c.fill();
  }

  function drawPerspectiveGrid(c, w, h) {
    var horizonY = h * 0.54 + parY * 0.6, vanishX = w * 0.5 + parX * 1.8, botH = h - horizonY, i, t, y;
    c.strokeStyle = rgbStr(curP, '0.46'); c.lineWidth = 1.6;
    c.beginPath(); c.moveTo(0, horizonY); c.lineTo(w, horizonY); c.stroke();
    // Horizon tactical crosshair ticks
    c.strokeStyle = rgbStr(curS, '0.38'); c.lineWidth = 1.4;
    c.beginPath();
    c.moveTo(vanishX - 42, horizonY - 4); c.lineTo(vanishX - 42, horizonY + 4);
    c.moveTo(vanishX + 42, horizonY - 4); c.lineTo(vanishX + 42, horizonY + 4);
    c.moveTo(vanishX, horizonY - 8); c.lineTo(vanishX, horizonY + 8);
    c.stroke();
    c.strokeStyle = rgbStr(curP, '0.17'); c.lineWidth = 1.1; c.beginPath();
    for (i = 0; i < 11; i++) { t = (i + gridScroll) / 11; y = horizonY + t * t * botH; c.moveTo(0, y); c.lineTo(w, y); }
    c.stroke();
    c.strokeStyle = rgbStr(curP, '0.22'); c.beginPath();
    for (i = -9; i <= 9; i++) { c.moveTo(vanishX + i * 24, horizonY); c.lineTo(vanishX + i * (w * 0.14), h + 10); }
    c.stroke();
  }

  function drawPolyhedra(c, w, h) {
    var i, j, p, verts, edges, cosX, sinX, cosY, sinY, vx, vy, vz, y1, z1, x2, z2, sc;
    for (i = 0; i < POLY_CAP; i++) {
      p = polys[i];
      if (p.kind === 0) { verts = OCT_V; edges = OCT_E; }
      else if (p.kind === 1) { verts = CUBE_V; edges = CUBE_E; }
      else { verts = PRISM_V; edges = PRISM_E; }
      cosX = Math.cos(p.ax); sinX = Math.sin(p.ax); cosY = Math.cos(p.ay); sinY = Math.sin(p.ay);
      var ox = p.nx * w + parX * p.pMul, oy = p.ny * h + parY * p.pMul + Math.sin(time * 0.9 + i) * 5;
      for (j = 0; j < verts.length; j++) {
        vx = verts[j][0]; vy = verts[j][1]; vz = verts[j][2];
        y1 = vy * cosX - vz * sinX; z1 = vy * sinX + vz * cosX;
        x2 = vx * cosY + z1 * sinY; z2 = -vx * sinY + z1 * cosY;
        sc = p.r / (2.8 - z2 * 0.48);
        p.px[j] = ox + x2 * sc; p.py[j] = oy + y1 * sc;
      }
      c.beginPath();
      for (j = 0; j < edges.length; j += 2) { c.moveTo(p.px[edges[j]], p.py[edges[j]]); c.lineTo(p.px[edges[j + 1]], p.py[edges[j + 1]]); }
      c.strokeStyle = INK; c.lineWidth = 3.2; c.stroke();
      c.strokeStyle = p.gold ? rgbStr(curS, '0.48') : rgbStr(curP, '0.46'); c.lineWidth = 1.3; c.stroke();
    }
  }

  function drawRiftsAndDust(c, w, h) {
    var i, r, d, tk;
    for (i = 0; i < RIFT_CAP; i++) {
      r = rifts[i]; if (!r.active) continue;
      var a = Math.sin((r.timer / Math.max(0.01, r.life)) * Math.PI);
      if (a <= 0.02) continue;
      var cx = r.x * w + parX * 0.8, cy = r.y * h + parY * 0.6;
      var dx = Math.cos(r.ang) * r.len * 0.5, dy = Math.sin(r.ang) * r.len * 0.5;
      c.globalAlpha = a * 0.72;
      c.beginPath(); c.moveTo(cx - dx, cy - dy); c.lineTo(cx, cy + 7); c.lineTo(cx + dx, cy + dy);
      c.strokeStyle = INK; c.lineWidth = 5; c.stroke();
      c.strokeStyle = (i % 2 === 0) ? rgbStr(curP, '0.95') : rgbStr(curS, '0.95'); c.lineWidth = 1.8; c.stroke();
    }
    c.globalAlpha = 1;
    for (i = 0; i < TICK_CAP; i++) {
      tk = ticks[i];
      c.fillStyle = rgbStr(curP, tk.alpha.toFixed(2)); c.fillRect(tk.nx * w, tk.ny * h, tk.w, 2);
      c.fillStyle = rgbStr(curS, (tk.alpha * 0.8).toFixed(2)); c.fillRect(tk.nx * w + tk.w + 4, tk.ny * h, 6, 2);
    }
    // Batch crystal dust into 2 fill calls (primary vs secondary) to minimize draw state switches
    var pass, px, py, sz;
    for (pass = 0; pass < 2; pass++) {
      var wantGold = (pass === 1);
      c.fillStyle = wantGold ? rgbStr(curS, '0.56') : rgbStr(curP, '0.50');
      c.beginPath();
      for (i = 0; i < DUST_CAP; i++) {
        d = dusts[i];
        if (d.gold !== wantGold) continue;
        px = d.nx * w + parX * (0.35 + (i % 3) * 0.25);
        py = d.ny * h + parY * 0.25;
        sz = d.sz;
        c.moveTo(px, py - sz); c.lineTo(px + sz * 0.72, py);
        c.lineTo(px, py + sz); c.lineTo(px - sz * 0.72, py); c.closePath();
      }
      c.fill();
    }
  }

  function updateSim(dt) {
    time += dt; gridScroll = (gridScroll + dt * 0.42) % 1;
    var lt = 1 - Math.exp(-6.5 * dt), pt = 1 - Math.exp(-5.0 * dt), i, p, d, r, tk;
    curP[0] += (tgtP[0] - curP[0]) * lt; curP[1] += (tgtP[1] - curP[1]) * lt; curP[2] += (tgtP[2] - curP[2]) * lt;
    curS[0] += (tgtS[0] - curS[0]) * lt; curS[1] += (tgtS[1] - curS[1]) * lt; curS[2] += (tgtS[2] - curS[2]) * lt;
    parX += (mouseNX * 14 - parX) * pt; parY += (mouseNY * 10 - parY) * pt;
    for (i = 0; i < POLY_CAP; i++) { p = polys[i]; p.ax += p.rx * dt; p.ay += p.ry * dt; }
    for (i = 0; i < DUST_CAP; i++) {
      d = dusts[i]; d.ny -= d.spd * dt; d.nx += Math.sin(time * 0.8 + d.phase) * d.drift * dt;
      if (d.ny < -0.02) { d.ny = 1.02; d.nx = Math.random(); }
      if (d.nx < -0.02) d.nx = 1.02; else if (d.nx > 1.02) d.nx = -0.02;
    }
    for (i = 0; i < RIFT_CAP; i++) {
      r = rifts[i];
      if (r.active) { if ((r.timer += dt) >= r.life) { r.active = false; r.timer = 0; r.cd = 2.4 + Math.random() * 2.8; } }
      else if ((r.cd -= dt) <= 0) { r.active = true; r.timer = 0; r.x = 0.08 + Math.random() * 0.84; r.y = 0.12 + Math.random() * 0.56; r.len = 140 + Math.random() * 160; }
    }
    for (i = 0; i < TICK_CAP; i++) { tk = ticks[i]; tk.nx += tk.spd * dt; if (tk.nx > 1.12) tk.nx = -0.14; }
  }

  function tick(rawDt) {
    if (!isVisible()) return;
    if (!canvas || !ctx) init();
    if (!canvas || !ctx) return;
    updateSim(Math.min(Math.max(rawDt || 0, 0), 0.05));
    if (!syncCanvasSize()) return;
    ctx.save();
    drawBackdrop(ctx, cssW, cssH); drawPerspectiveGrid(ctx, cssW, cssH);
    drawPolyhedra(ctx, cssW, cssH); drawRiftsAndDust(ctx, cssW, cssH);
    ctx.restore();
    drawCount++;
  }

  function getState() {
    return {
      hero: targetHero,
      curP: [Math.round(curP[0]), Math.round(curP[1]), Math.round(curP[2])],
      curS: [Math.round(curS[0]), Math.round(curS[1]), Math.round(curS[2])],
      tgtP: [tgtP[0], tgtP[1], tgtP[2]],
      time: time, drawCount: drawCount, dustCount: dusts.length, polyCount: polys.length,
      riftCount: rifts.length, tickCount: ticks.length, mouseNX: mouseNX, mouseNY: mouseNY
    };
  }

  G.LobbyBg = { init: init, setThemeHero: setThemeHero, tick: tick, getState: getState };
})();
