(function () {
  var G = (window.G = window.G || {});
  var U = G.Util;
  var INK = '#070a12';

  var PILLAR_COUNT = 13;
  var BARREL_COUNT = 9;
  var WOOD_COUNT = 8;
  var TRAP_COUNT = 9;
  var PILLAR_RADIUS = 28;
  var BARREL_RADIUS = 16;
  var PILLAR_BASE_HP = 240;
  var BARREL_HP = 28;
  var WOOD_HP = 90;
  var EXPLOSION_R = 175;
  var CHAIN_DELAY = 0.12;
  var INSET = 220;
  var TRAP_COOLDOWN = 0.45;
  var nextCoverId = 1;

  var st = {
    pillars: [],
    barrels: [],
    woods: [],
    traps: [],
    fx: []
  };

  function syncSceneObstacles() {
    if (!G.Scene) return;
    var obs = [];
    for (var i = 0; i < st.pillars.length; i++) {
      var p = st.pillars[i];
      if (!p.dead) obs.push({ x: p.x, y: p.y, r: p.r + 6 });
    }
    G.Scene.obstacles = obs;
  }

  function isSpotClear(x, y, minGap, selfGap) {
    var w = G.CFG.world;
    var cx = w.width * 0.5;
    var cy = w.height * 0.5;
    if (U.dist(x, y, cx, cy) < 280) return false;
    var pl = G.game && G.game.player;
    if (pl && U.dist(x, y, pl.x, pl.y) < 240) return false;
    if (G.M3 && G.M3.furnace && U.dist(x, y, G.M3.furnace.x, G.M3.furnace.y) < minGap) return false;
    if (G.M3 && G.M3.beacon && U.dist(x, y, G.M3.beacon.x, G.M3.beacon.y) < minGap + 60) return false;
    if (G.ContractsPod && G.ContractsPod.getPod) {
      var pod = G.ContractsPod.getPod();
      if (pod && U.dist(x, y, pod.x, pod.y) < minGap) return false;
    }
    var shrines = (G.Shrines && G.Shrines.list) || [];
    for (var si = 0; si < shrines.length; si++) {
      if (U.dist(x, y, shrines[si].x, shrines[si].y) < minGap) return false;
    }
    var chests = (G.game && G.game.chests) || [];
    for (var ci = 0; ci < chests.length; ci++) {
      if (U.dist(x, y, chests[ci].x, chests[ci].y) < 130) return false;
    }
    for (var pi = 0; pi < st.pillars.length; pi++) {
      if (U.dist(x, y, st.pillars[pi].x, st.pillars[pi].y) < selfGap) return false;
    }
    for (var bi = 0; bi < st.barrels.length; bi++) {
      if (U.dist(x, y, st.barrels[bi].x, st.barrels[bi].y) < Math.min(selfGap, 170)) return false;
    }
    return true;
  }

  function spawnTrap(kind, x, y, r, dmg) {
    var k = kind || 'spike';
    var tr = {
      id: nextCoverId++,
      kind: k,
      x: x,
      y: y,
      r: r || (k === 'acid' ? 38 : (k === 'flame' ? 32 : 28)),
      damage: dmg || (k === 'spike' ? 18 : (k === 'flame' ? 15 : 12)),
      tickCd: 0,
      pulse: Math.random() * 6.28
    };
    st.traps.push(tr);
    return tr;
  }

  function spawnWood(x, y, hp) {
    var whp = hp || WOOD_HP;
    var wd = {
      id: nextCoverId++,
      x: x,
      y: y,
      w: 68,
      h: 20,
      r: 26,
      hp: whp,
      maxHp: whp,
      hitFlash: 0,
      dead: false,
      coverType: 'WOOD'
    };
    st.woods.push(wd);
    return wd;
  }

  function spawnBatch(waveScale) {
    st.pillars = [];
    st.barrels = [];
    st.woods = [];
    st.traps = [];
    st.fx = [];
    var w = G.CFG.world;
    var hpVal = Math.round(PILLAR_BASE_HP * (1 + Math.max(0, (waveScale || 1) - 1) * 0.14));

    for (var i = 0; i < PILLAR_COUNT; i++) {
      for (var attempt = 0; attempt < 36; attempt++) {
        var x = U.rand(INSET, w.width - INSET);
        var y = U.rand(INSET, w.height - INSET);
        if (isSpotClear(x, y, 220, 290)) {
          st.pillars.push({
            id: nextCoverId++,
            x: x,
            y: y,
            r: PILLAR_RADIUS,
            hp: hpVal,
            maxHp: hpVal,
            hitFlash: 0,
            dead: false,
            coverType: 'SOLID'
          });
          break;
        }
      }
    }

    for (var j = 0; j < BARREL_COUNT; j++) {
      for (var bTry = 0; bTry < 36; bTry++) {
        var bx = U.rand(INSET, w.width - INSET);
        var by = U.rand(INSET, w.height - INSET);
        if (isSpotClear(bx, by, 180, 145)) {
          st.barrels.push({
            x: bx,
            y: by,
            r: BARREL_RADIUS,
            hp: BARREL_HP,
            maxHp: BARREL_HP,
            hitFlash: 0,
            ignited: false,
            fuseTimer: 0,
            dead: false
          });
          break;
        }
      }
    }

    for (var wi = 0; wi < WOOD_COUNT; wi++) {
      for (var wTry = 0; wTry < 32; wTry++) {
        var wx = U.rand(INSET, w.width - INSET);
        var wy = U.rand(INSET, w.height - INSET);
        if (isSpotClear(wx, wy, 175, 160)) {
          spawnWood(wx, wy, WOOD_HP);
          break;
        }
      }
    }

    var trapKinds = ['spike', 'acid', 'flame'];
    for (var ti = 0; ti < TRAP_COUNT; ti++) {
      for (var tTry = 0; tTry < 32; tTry++) {
        var tx = U.rand(INSET, w.width - INSET);
        var ty = U.rand(INSET, w.height - INSET);
        if (isSpotClear(tx, ty, 160, 140)) {
          spawnTrap(trapKinds[ti % trapKinds.length], tx, ty);
          break;
        }
      }
    }
    syncSceneObstacles();
  }

  function pushFx(entry) {
    st.fx.push(entry);
    while (st.fx.length > 20) st.fx.shift();
  }

  function damagePillar(p, dmg, hitAngle) {
    if (!p || p.dead) return;
    p.hp -= Math.max(1, dmg || 1);
    p.hitFlash = 0.08;
    if (G.game) G.game.spawnParticles(p.x, p.y, '#9fb6d4', 3, 150);
    if (p.hp <= 0) {
      p.dead = true;
      syncSceneObstacles();
      if (G.game) {
        G.game.spawnParticles(p.x, p.y, '#6d7f9c', 16, 260);
        G.game.spawnParticles(p.x, p.y, '#ffae34', 8, 200);
        if (G.game.addShake) G.game.addShake(5);
        if (G.Scene && G.Scene.addDecal) {
          G.Scene.addDecal('scorch', p.x, p.y, 26, hitAngle || 0);
        }
        // 8% 小概率震出 1 件高能电池变卖物
        if (Math.random() < 0.08 && G.Items && G.Items.createItem && G.Items.spawnDrop) {
          var scrap = G.Items.createItem('battery');
          if (scrap) G.Items.spawnDrop(scrap, p.x, p.y, Math.random() * Math.PI * 2, { isFreshLoot: false });
        }
      }
      if (G.SFX) G.SFX.play('blast');
    }
  }

  function detonateBarrel(bar) {
    if (!bar || bar.dead) return;
    bar.dead = true;
    bar.ignited = false;
    var p = G.game && G.game.player;
    var baseDmg = Math.max(120, Math.round((((p && p.stats && p.stats.damage) || 24) * 4.2)));

    pushFx({ kind: 'barrelBlast', x: bar.x, y: bar.y, r: EXPLOSION_R, timer: 0.36, max: 0.36 });
    if (G.game) {
      G.game.spawnParticles(bar.x, bar.y, '#ff6e1f', 22, 340);
      G.game.spawnParticles(bar.x, bar.y, '#ffd86b', 14, 240);
      if (G.game.addDirectionalShake && p) {
        G.game.addDirectionalShake(bar.x - p.x, bar.y - p.y, 8.5, 0.16);
      } else if (G.game.addShake) {
        G.game.addShake(9);
      }
      if (G.game.addHitstop) G.game.addHitstop(0.032);
      if (G.Scene && G.Scene.addDecal) G.Scene.addDecal('scorch', bar.x, bar.y, 34, Math.random() * Math.PI * 2);
    }
    if (G.SFX) G.SFX.play('blast');

    // 快照击伤范围内全部敌对目标（绝不误伤玩家；Boss 单次封顶 18% 最大血量）
    var hostiles = (G.getAllHostiles ? G.getAllHostiles() : ((G.game && G.game.enemies) || [])).slice();
    for (var i = 0; i < hostiles.length; i++) {
      var e = hostiles[i];
      if (!e || e.dead || e.hp <= 0) continue;
      var d = U.dist(bar.x, bar.y, e.x, e.y);
      if (d <= EXPLOSION_R + (e.radius || 0)) {
        var ang = Math.atan2(e.y - bar.y, e.x - bar.x);
        var dmg = e.isBoss && e.maxHp > 0 ? Math.min(baseDmg, Math.floor(e.maxHp * 0.18)) : baseDmg;
        e.slowTimer = Math.max(e.slowTimer || 0, 1.4);
        e.slowMult = Math.min(e.slowMult || 1, 0.55);
        if (!e.isBoss && !e.isVoidMirror && typeof e.kbX === 'number') {
          var kf = 480 * (1 - (e.knockbackResist || 0));
          e.kbX += Math.cos(ang) * kf;
          e.kbY += Math.sin(ang) * kf;
        }
        e.takeDamage(dmg, ang, null, false, true);
      }
    }

    // 邻近掩体柱吃爆压损毁
    for (var pi = 0; pi < st.pillars.length; pi++) {
      var pil = st.pillars[pi];
      if (!pil.dead && U.dist(bar.x, bar.y, pil.x, pil.y) <= EXPLOSION_R + pil.r) {
        damagePillar(pil, 110, Math.atan2(pil.y - bar.y, pil.x - bar.x));
      }
    }

    // 邻近等离子油桶触发 0.12s 纯 dt 连锁殉爆
    for (var bi = 0; bi < st.barrels.length; bi++) {
      var other = st.barrels[bi];
      if (!other.dead && !other.ignited && U.dist(bar.x, bar.y, other.x, other.y) <= EXPLOSION_R + 40) {
        other.ignited = true;
        other.fuseTimer = CHAIN_DELAY;
      }
    }
  }

  function damageBarrel(bar, dmg) {
    if (!bar || bar.dead) return;
    bar.hp -= Math.max(1, dmg || 1);
    bar.hitFlash = 0.08;
    if (G.game) G.game.spawnParticles(bar.x, bar.y, '#ffae34', 4, 160);
    if (bar.hp <= 0) detonateBarrel(bar);
  }

  function damageWood(wd, dmg) {
    if (!wd || wd.dead) return;
    wd.hp -= Math.max(1, dmg || 1);
    wd.hitFlash = 0.08;
    if (G.game) G.game.spawnParticles(wd.x, wd.y, '#c68b4b', 4, 150);
    if (wd.hp <= 0) {
      wd.dead = true;
      if (G.game) {
        G.game.spawnParticles(wd.x, wd.y, '#c68b4b', 14, 240);
        G.game.spawnParticles(wd.x, wd.y, '#8c5a2b', 10, 190);
        if (G.game.spawnText) G.game.spawnText(wd.x, wd.y - 22, '木板破碎!', '#e8b574', 13);
      }
      if (G.SFX) G.SFX.play('woodBreak');
    }
  }

  var _walls2D = [];

  function getAllWallsFor2D() {
    _walls2D.length = 0;
    var i;
    for (i = 0; i < st.pillars.length; i++) {
      if (st.pillars[i] && !st.pillars[i].dead) _walls2D.push(st.pillars[i]);
    }
    for (i = 0; i < st.woods.length; i++) {
      if (st.woods[i] && !st.woods[i].dead) _walls2D.push(st.woods[i]);
    }
    return _walls2D;
  }

  function resolveCircle(ent, allowCrush) {
    if (!ent || ent.dead) return;
    var w = G.CFG.world;
    var er = ent.radius || 15;
    var isPlayer = ent === (G.game && G.game.player);
    var isAirborne = isPlayer && (ent.z || 0) > 8;
    var in2DPlayer = isPlayer && !!(G.DimCinema && G.DimCinema.isIn2DMode && G.DimCinema.isIn2DMode());
    var bypass2D = isPlayer && !!(G.DimCinema && G.DimCinema.canBypassSolidIn2D && G.DimCinema.canBypassSolidIn2D(ent));
    if (bypass2D) return;
    var i, c, dx, dy, minD, d2, d, nx, ny;

    for (i = 0; i < st.pillars.length; i++) {
      c = st.pillars[i];
      if (c.dead) continue;
      dx = ent.x - c.x;
      dy = ent.y - c.y;
      minD = er + c.r;
      d2 = dx * dx + dy * dy;
      if (d2 < minD * minD) {
        if (allowCrush) {
          var cAng = Math.atan2(dy, dx);
          damagePillar(c, c.hp + 999, Number.isFinite(cAng) ? cAng : 0);
          continue;
        }
        if (in2DPlayer) {
          nx = dx >= 0 ? 1 : -1;
          ent.x = U.clamp(c.x + nx * minD, er, w.width - er);
          ent.y = G.DimCinema.st.anchorY;
        } else {
          d = Math.sqrt(d2);
          if (d > 0.001) { nx = dx / d; ny = dy / d; }
          else { nx = 1; ny = 0; }
          ent.x = U.clamp(c.x + nx * minD, er, w.width - er);
          ent.y = U.clamp(c.y + ny * minD, er, w.height - er);
        }
      }
    }

    if (!isAirborne) {
      for (i = 0; i < st.woods.length; i++) {
        c = st.woods[i];
        if (c.dead) continue;
        dx = ent.x - c.x;
        dy = ent.y - c.y;
        minD = er + c.r;
        d2 = dx * dx + dy * dy;
        if (d2 < minD * minD) {
          if (allowCrush) {
            damageWood(c, c.hp + 999);
            continue;
          }
          if (in2DPlayer) {
            nx = dx >= 0 ? 1 : -1;
            ent.x = U.clamp(c.x + nx * minD, er, w.width - er);
            ent.y = G.DimCinema.st.anchorY;
          } else {
            d = Math.sqrt(d2);
            if (d > 0.001) { nx = dx / d; ny = dy / d; }
            else { nx = 1; ny = 0; }
            ent.x = U.clamp(c.x + nx * minD, er, w.width - er);
            ent.y = U.clamp(c.y + ny * minD, er, w.height - er);
          }
        }
      }
    }

    for (i = 0; i < st.barrels.length; i++) {
      c = st.barrels[i];
      if (c.dead) continue;
      dx = ent.x - c.x;
      dy = ent.y - c.y;
      minD = er + c.r;
      d2 = dx * dx + dy * dy;
      if (d2 < minD * minD) {
        if (allowCrush) {
          detonateBarrel(c);
          continue;
        }
        if (in2DPlayer) {
          nx = dx >= 0 ? 1 : -1;
          ent.x = U.clamp(c.x + nx * minD, er, w.width - er);
          ent.y = G.DimCinema.st.anchorY;
        } else {
          d = Math.sqrt(d2);
          if (d > 0.001) { nx = dx / d; ny = dy / d; }
          else { nx = 1; ny = 0; }
          ent.x = U.clamp(c.x + nx * minD, er, w.width - er);
          ent.y = U.clamp(c.y + ny * minD, er, w.height - er);
        }
      }
    }
  }

  function resolveAllCollisions() {
    if (!G.game || G.state !== 'PLAYING') return;
    var p = G.game.player;
    if (p) resolveCircle(p, false);

    var enemies = G.game.enemies || [];
    for (var ei = 0; ei < enemies.length; ei++) {
      var en = enemies[ei];
      if (!en || en.dead) continue;
      resolveCircle(en, !!(en.isBoss || en.isVoidMirror));
    }

    var raiders = (G.M3 && G.M3.raiders) || [];
    for (var ri = 0; ri < raiders.length; ri++) {
      if (raiders[ri] && !raiders[ri].dead) resolveCircle(raiders[ri], false);
    }

    // 弹道拦截与引爆
    var bullets = G.game.bullets || [];
    for (var bi = 0; bi < bullets.length; bi++) {
      var b = bullets[bi];
      if (!b || b.dead) continue;
      var br = b.radius || 5;
      var hitSomething = false;

      for (var k = 0; k < st.barrels.length; k++) {
        var bar = st.barrels[k];
        if (bar.dead) continue;
        if (U.dist(b.x, b.y, bar.x, bar.y) < br + bar.r + 2) {
          damageBarrel(bar, b.isPlayer ? (b.damage || 24) : 14);
          if (b.isPlayer && b.pierceLeft > 0) b.pierceLeft -= 1;
          else b.dead = true;
          hitSomething = true;
          break;
        }
      }
      if (hitSomething || b.dead) continue;

      if (b.isPlayer && b.isMissile) continue;
      // WOOD 开放式木板：允许穿射，每发子弹记录 _hitWoodIds 防同帧/跨帧重复扣血
      for (var wi = 0; wi < st.woods.length; wi++) {
        var wd = st.woods[wi];
        if (wd.dead) continue;
        if (U.dist(b.x, b.y, wd.x, wd.y) < br + wd.r) {
          if (!b._hitWoodIds) b._hitWoodIds = {};
          if (!b._hitWoodIds[wd.id]) {
            b._hitWoodIds[wd.id] = true;
            if (b.isPlayer) b._piercedWood = true;
            damageWood(wd, b.isPlayer ? Math.max(12, Math.round((b.damage || 20) * 0.65)) : 14);
          }
        }
      }
      for (var j = 0; j < st.pillars.length; j++) {
        var pil = st.pillars[j];
        if (pil.dead) continue;
        if (U.dist(b.x, b.y, pil.x, pil.y) < br + pil.r) {
          if (b.isPlayer) {
            if (b.pierceLeft > 0) {
              b.pierceLeft -= 1;
              damagePillar(pil, 8, b.angle);
            } else {
              damagePillar(pil, Math.min(18, Math.round((b.damage || 16) * 0.45)), b.angle);
              b.dead = true;
            }
          } else {
            damagePillar(pil, 12, b.angle);
            b.dead = true;
          }
          break;
        }
      }
    }
  }

  function update(dt) {
    if (G.state !== 'PLAYING') return;
    for (var i = st.pillars.length - 1; i >= 0; i--) {
      if (st.pillars[i].dead) { st.pillars.splice(i, 1); continue; }
      if (st.pillars[i].hitFlash > 0) st.pillars[i].hitFlash = Math.max(0, st.pillars[i].hitFlash - dt);
    }
    for (var j = st.barrels.length - 1; j >= 0; j--) {
      var bar = st.barrels[j];
      if (bar.dead) { st.barrels.splice(j, 1); continue; }
      if (bar.hitFlash > 0) bar.hitFlash = Math.max(0, bar.hitFlash - dt);
      if (bar.ignited) {
        bar.fuseTimer -= dt;
        if (bar.fuseTimer <= 0) detonateBarrel(bar);
      }
    }
    for (var wi = st.woods.length - 1; wi >= 0; wi--) {
      if (st.woods[wi].dead) { st.woods.splice(wi, 1); continue; }
      if (st.woods[wi].hitFlash > 0) st.woods[wi].hitFlash = Math.max(0, st.woods[wi].hitFlash - dt);
    }
    var in1D = !!(G.DimWar && G.DimWar.getDim && G.DimWar.getDim() === '1D');
    var in2D = !!(G.DimCinema && G.DimCinema.isIn2DMode && G.DimCinema.isIn2DMode());
    var p = G.game && G.game.player;
    var pImmune = !!(
      !p || in1D || (p.z || 0) > 8 ||
      (p.isInvulnerable && p.isInvulnerable()) ||
      (p.heroId === 'archer' && p.archerPhaseActive) ||
      (G.DimWar && G.DimWar.isGrazeInvuln && G.DimWar.isGrazeInvuln())
    );
    for (var ti = 0; ti < st.traps.length; ti++) {
      var tr = st.traps[ti];
      if (!in1D) tr.pulse += dt;
      if (tr.tickCd > 0) tr.tickCd = Math.max(0, tr.tickCd - dt);
      if (pImmune || tr.tickCd > 0) continue;
      var inTrapHit;
      if (in2D) {
        var inLaneT = !(G.DimCinema.isPointIn2DLane) || G.DimCinema.isPointIn2DLane(tr.y);
        inTrapHit = inLaneT && Math.abs(p.x - tr.x) <= tr.r + p.radius * 0.45;
      } else {
        inTrapHit = U.dist(p.x, p.y, tr.x, tr.y) <= tr.r + p.radius * 0.65;
      }
      if (inTrapHit) {
        var hit = G.damagePlayer ? G.damagePlayer(tr.damage, tr.x, tr.y) : false;
        if (hit) {
          tr.tickCd = TRAP_COOLDOWN;
          if (G.M14 && G.M14.onPlayerHitTrap) G.M14.onPlayerHitTrap();
          var pCol = tr.kind === 'acid' ? '#6aff7b' : (tr.kind === 'flame' ? '#ff9a3d' : '#ff5a6e');
          if (G.game) G.game.spawnParticles(p.x, p.y, pCol, 8, 170);
          if (G.SFX) G.SFX.play('woodBreak');
        }
      }
    }
    for (var k = st.fx.length - 1; k >= 0; k--) {
      st.fx[k].timer -= dt;
      if (st.fx[k].timer <= 0) st.fx.splice(k, 1);
    }
  }

  function traceOct(ctx, r, oy) {
    ctx.beginPath();
    for (var i = 0; i < 8; i++) {
      var a = (Math.PI / 4) * i + Math.PI / 8;
      var px = Math.cos(a) * r;
      var py = Math.sin(a) * r + (oy || 0);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  function drawGround(ctx) {
    var cam = G.game && G.game.camera;
    var halfW = ((G.game && G.game.viewW) || 1280) * 0.5 + 80;
    var halfH = ((G.game && G.game.viewH) || 720) * 0.5 + 80;
    var in1D = !!(G.DimWar && G.DimWar.getDim && G.DimWar.getDim() === '1D');
    var in2D = !!(G.DimCinema && G.DimCinema.isIn2DMode && G.DimCinema.isIn2DMode());

    for (var i = 0; i < st.traps.length; i++) {
      var tr = st.traps[i];
      if (!in2D && cam && (Math.abs(tr.x - cam.x) > halfW || Math.abs(tr.y - cam.y) > halfH)) continue;
      if (in2D) {
        if (cam && Math.abs(tr.x - cam.x) > halfW + 80) continue;
        var inLaneTr = !(G.DimCinema.isPointIn2DLane) || G.DimCinema.isPointIn2DLane(tr.y);
        if (!inLaneTr) continue;
        // 方案 A：2D 陷阱坍缩为横版地面薄危险带（可直接跳跃飞越！）
        var ty2 = G.DimCinema.st.anchorY + 10;
        ctx.save();
        ctx.translate(tr.x, ty2);
        if (in1D) ctx.globalAlpha = 0.25;
        if (tr.kind === 'acid') {
          ctx.fillStyle = 'rgba(72, 232, 108, 0.72)';
          ctx.strokeStyle = INK; ctx.lineWidth = 2;
          ctx.fillRect(-tr.r, -5, tr.r * 2, 10);
          ctx.strokeRect(-tr.r, -5, tr.r * 2, 10);
          ctx.fillStyle = '#a8ffb0';
          ctx.fillRect(-tr.r + 4, -5, tr.r * 2 - 8, 3);
        } else if (tr.kind === 'flame') {
          var flH = 12 + Math.sin(tr.pulse * 11 + i) * 5;
          ctx.fillStyle = '#ff7b29';
          ctx.strokeStyle = INK; ctx.lineWidth = 1.8;
          ctx.fillRect(-tr.r, -flH, tr.r * 2, flH + 4);
          ctx.strokeRect(-tr.r, -flH, tr.r * 2, flH + 4);
          ctx.fillStyle = '#ffe27a';
          ctx.fillRect(-tr.r + 5, -flH * 0.55, tr.r * 2 - 10, flH * 0.55);
        } else {
          ctx.fillStyle = '#d94d60';
          ctx.strokeStyle = INK; ctx.lineWidth = 1.8;
          var spCount = Math.max(3, Math.floor(tr.r / 10));
          var stepW = (tr.r * 2) / spCount;
          for (var si = 0; si < spCount; si++) {
            var sx0 = -tr.r + si * stepW;
            ctx.beginPath();
            ctx.moveTo(sx0, 4); ctx.lineTo(sx0 + stepW * 0.5, -13); ctx.lineTo(sx0 + stepW, 4);
            ctx.closePath(); ctx.fill(); ctx.stroke();
          }
        }
        ctx.restore();
        continue;
      }
      ctx.save();
      ctx.translate(tr.x, tr.y);
      if (in1D) ctx.globalAlpha = 0.25;
      if (tr.kind === 'acid') {
        ctx.fillStyle = 'rgba(72, 232, 108, 0.34)';
        ctx.strokeStyle = INK; ctx.lineWidth = 2.4;
        ctx.beginPath(); ctx.arc(0, 0, tr.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.strokeStyle = '#6aff7b'; ctx.lineWidth = 1.6;
        var br = 8 + Math.sin(tr.pulse * 4.5 + i) * 3;
        ctx.beginPath(); ctx.arc(-9, -4, br * 0.6, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath(); ctx.arc(10, 6, br * 0.45, 0, Math.PI * 2); ctx.stroke();
      } else if (tr.kind === 'flame') {
        ctx.fillStyle = '#2b1416';
        ctx.strokeStyle = INK; ctx.lineWidth = 2.4;
        ctx.beginPath(); ctx.arc(0, 0, tr.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        var fA = 0.55 + Math.sin(tr.pulse * 9 + i) * 0.35;
        ctx.globalAlpha = (in1D ? 0.25 : 1) * fA;
        ctx.fillStyle = '#ff7b29';
        ctx.beginPath(); ctx.arc(0, 0, tr.r * 0.66, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#ffe27a';
        ctx.beginPath(); ctx.arc(0, 0, tr.r * 0.34, 0, Math.PI * 2); ctx.fill();
      } else {
        ctx.fillStyle = '#261e2a';
        ctx.strokeStyle = INK; ctx.lineWidth = 2.4;
        ctx.fillRect(-tr.r, -tr.r, tr.r * 2, tr.r * 2);
        ctx.strokeRect(-tr.r, -tr.r, tr.r * 2, tr.r * 2);
        ctx.fillStyle = '#d94d60';
        for (var sy = -1; sy <= 1; sy += 2) {
          for (var sx = -1; sx <= 1; sx += 2) {
            var ox = sx * (tr.r * 0.45), oy = sy * (tr.r * 0.45);
            ctx.beginPath();
            ctx.moveTo(ox, oy - 9); ctx.lineTo(ox + 7, oy + 6); ctx.lineTo(ox - 7, oy + 6);
            ctx.closePath(); ctx.fill(); ctx.stroke();
          }
        }
      }
      ctx.restore();
    }
  }

  function drawEntities(ctx) {
    var t = (G.game && G.game.elapsed) || 0;
    var cam = G.game && G.game.camera;
    var halfW = ((G.game && G.game.viewW) || 1280) * 0.5 + 80;
    var halfH = ((G.game && G.game.viewH) || 720) * 0.5 + 80;
    var cinePitch = (G.DimCinema && G.DimCinema.st) ? G.DimCinema.st.pitch : 1.0;
    if (cinePitch < 0.12) return;
    ctx.save();
    if (cinePitch < 0.999) ctx.globalAlpha = cinePitch;

    // A+B 颠覆重绘：2.5D 黑曜石底座 × 暖象牙白玉顶面 × 金缮菱印雕塑掩体柱（告别白灰平面圈！）
    for (var i = 0; i < st.pillars.length; i++) {
      var p = st.pillars[i];
      if (p.dead) continue;
      if (cam && (Math.abs(p.x - cam.x) > halfW || Math.abs(p.y - cam.y) > halfH)) continue;
      var ratio = U.clamp(p.hp / Math.max(1, p.maxHp), 0, 1);
      var flash = p.hitFlash > 0;
      var r = p.r;

      ctx.save();
      ctx.translate(p.x, p.y);
      // 45° 长建筑硬黑偏影
      ctx.fillStyle = 'rgba(11, 15, 26, 0.24)';
      ctx.beginPath(); ctx.ellipse(11, r * 0.65 + 4, r * 1.22, r * 0.68, 0.16, 0, Math.PI * 2); ctx.fill();
      // 立体深黑曜石柱身厚度（高反差 2.5D 拔地而起！）
      traceOct(ctx, r, 12);
      ctx.fillStyle = flash ? '#ff2a4b' : '#0d111c'; ctx.fill();
      ctx.strokeStyle = INK; ctx.lineWidth = 3.0; ctx.stroke();
      // 柱身熔金竖向金缮镶边
      if (!flash) {
        ctx.fillStyle = '#e5ae3c';
        ctx.fillRect(-r * 0.42, 4, 4, 9);
        ctx.fillRect(r * 0.36, 4, 4, 9);
      }
      // 顶面暖象牙白玉雕塑冠 + 粗硬墨描边
      traceOct(ctx, r, -2);
      ctx.fillStyle = flash ? '#ffffff' : '#faf6ee'; ctx.fill();
      ctx.strokeStyle = INK; ctx.lineWidth = 3.0; ctx.stroke();
      if (!flash) {
        traceOct(ctx, r * 0.66, -2);
        ctx.fillStyle = '#0d111c'; ctx.fill();
        ctx.strokeStyle = '#e5ae3c'; ctx.lineWidth = 2.0; ctx.stroke();
        // 中央猩红-金双色菱印核心
        ctx.fillStyle = '#ff2a4b';
        ctx.beginPath();
        ctx.moveTo(0, -r * 0.36 - 2); ctx.lineTo(r * 0.34, -2);
        ctx.lineTo(0, r * 0.36 - 2); ctx.lineTo(-r * 0.34, -2);
        ctx.closePath(); ctx.fill();
        if (ratio < 0.65) {
          ctx.strokeStyle = '#ffd147'; ctx.lineWidth = 2.2;
          ctx.beginPath(); ctx.moveTo(-12, -14); ctx.lineTo(-2, -3); ctx.lineTo(10, -8); ctx.stroke();
        }
        if (ratio < 0.35) {
          ctx.strokeStyle = '#ff2a4b'; ctx.lineWidth = 2.2;
          ctx.beginPath(); ctx.moveTo(12, 10); ctx.lineTo(1, 0); ctx.lineTo(-14, 7); ctx.stroke();
        }
      }
      if (ratio < 0.99) {
        var bw = 38;
        ctx.fillStyle = '#070a12'; ctx.fillRect(-bw * 0.5, -r - 16, bw, 6);
        ctx.fillStyle = ratio < 0.35 ? '#ff2a4b' : '#e5ae3c';
        ctx.fillRect(-bw * 0.5 + 1.5, -r - 14.5, (bw - 3) * ratio, 3);
      }
      ctx.restore();
    }

    // 动态可破坏木板掩体（A+B 曜石底座 + 暖白玉横梁 + 熔金卯钉）
    for (var wi = 0; wi < st.woods.length; wi++) {
      var wd = st.woods[wi];
      if (wd.dead) continue;
      if (cam && (Math.abs(wd.x - cam.x) > halfW || Math.abs(wd.y - cam.y) > halfH)) continue;
      var wRatio = U.clamp(wd.hp / Math.max(1, wd.maxHp), 0, 1);
      var wFlash = wd.hitFlash > 0;
      ctx.save();
      ctx.translate(wd.x, wd.y);
      ctx.fillStyle = 'rgba(11, 15, 26, 0.22)';
      ctx.fillRect(-26, 9, 70, 12);
      ctx.fillStyle = wFlash ? '#ff2a4b' : '#0d111c';
      ctx.strokeStyle = INK; ctx.lineWidth = 2.8;
      ctx.fillRect(-34, -3, 68, 17); ctx.strokeRect(-34, -3, 68, 17);
      ctx.fillStyle = wFlash ? '#ffffff' : '#faf6ee';
      ctx.fillRect(-34, -15, 68, 14); ctx.strokeRect(-34, -15, 68, 14);
      if (!wFlash) {
        ctx.fillStyle = '#e5ae3c';
        ctx.fillRect(-32, -13, 64, 3);
        ctx.fillStyle = '#0d111c';
        ctx.fillRect(-14, -14, 3, 12); ctx.fillRect(11, -14, 3, 12);
        if (wRatio < 0.65) {
          ctx.strokeStyle = '#ff2a4b'; ctx.lineWidth = 2.0;
          ctx.beginPath(); ctx.moveTo(-18, -14); ctx.lineTo(-10, -4); ctx.lineTo(-14, 6); ctx.stroke();
        }
      }
      if (wRatio < 0.99) {
        ctx.fillStyle = '#070a12'; ctx.fillRect(-20, -25, 40, 5);
        ctx.fillStyle = wRatio < 0.35 ? '#ff2a4b' : '#e5ae3c';
        ctx.fillRect(-19, -24, 38 * wRatio, 3);
      }
      ctx.restore();
    }

    // 2.5D 爆炸等离子油桶
    for (var j = 0; j < st.barrels.length; j++) {
      var bar = st.barrels[j];
      if (bar.dead) continue;
      if (cam && (Math.abs(bar.x - cam.x) > halfW || Math.abs(bar.y - cam.y) > halfH)) continue;
      var flashB = bar.hitFlash > 0 || (bar.ignited && Math.floor(t * 28) % 2 === 0);
      var pulse = 0.55 + Math.sin(t * (bar.ignited ? 22 : 5) + j) * 0.45;
      var br = bar.r;

      ctx.save();
      ctx.translate(bar.x, bar.y);
      ctx.fillStyle = 'rgba(4, 6, 12, 0.48)';
      ctx.beginPath(); ctx.ellipse(1, br * 0.62, br * 1.1, br * 0.55, 0, 0, Math.PI * 2); ctx.fill();
      // 桶身厚度
      ctx.fillStyle = flashB ? '#ffffff' : '#6e1622';
      ctx.strokeStyle = INK; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.arc(0, 5, br, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      // 桶顶主壳
      ctx.fillStyle = flashB ? '#ffffff' : '#d93246';
      ctx.beginPath(); ctx.arc(0, 0, br, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      if (!flashB) {
        // 警示黄环与等离子橙芯
        ctx.strokeStyle = '#ffd86b'; ctx.lineWidth = 2.2;
        ctx.beginPath(); ctx.arc(0, 0, br * 0.68, 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = '#240b10';
        ctx.beginPath(); ctx.arc(0, 0, br * 0.44, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 0.65 + pulse * 0.35;
        ctx.fillStyle = bar.ignited ? '#fff4a8' : '#ff9a3d';
        ctx.beginPath(); ctx.arc(0, 0, br * 0.32, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 1;
      }
      ctx.restore();
    }

    // 漫画硬切面爆炸星爆特效（零 shadowBlur）
    for (var fi = 0; fi < st.fx.length; fi++) {
      var fx = st.fx[fi];
      var prog = 1 - U.clamp(fx.timer / Math.max(0.01, fx.max), 0, 1);
      var alpha = 1 - prog;
      var rr = fx.r * (0.25 + prog * 0.75);
      ctx.save();
      ctx.translate(fx.x, fx.y);
      ctx.globalAlpha = alpha * 0.32;
      ctx.fillStyle = '#ff6e1f';
      ctx.beginPath(); ctx.arc(0, 0, rr, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = INK; ctx.lineWidth = 8;
      ctx.beginPath(); ctx.arc(0, 0, rr, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = '#ffd86b'; ctx.lineWidth = 3.2;
      ctx.beginPath(); ctx.arc(0, 0, rr, 0, Math.PI * 2); ctx.stroke();
      if (alpha > 0.4) {
        ctx.rotate(prog * 1.2);
        ctx.beginPath();
        for (var si = 0; si < 8; si++) {
          var sa = (Math.PI * 2 * si) / 8;
          var sr = si % 2 === 0 ? rr * 0.72 : rr * 0.28;
          if (si === 0) ctx.moveTo(Math.cos(sa) * sr, Math.sin(sa) * sr);
          else ctx.lineTo(Math.cos(sa) * sr, Math.sin(sa) * sr);
        }
        ctx.closePath();
        ctx.fillStyle = '#fff2b8'; ctx.fill();
        ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.stroke();
      }
      ctx.restore();
    }
    ctx.restore();
  }

  function reset() {
    spawnBatch((G.game && G.game.wave) || 1);
  }

  function onDeepDive() {
    spawnBatch((G.game && G.game.wave) || 3);
  }

  function clearNear(x, y, rad) {
    var r = Math.max(40, rad || 120);
    var changed = false;
    for (var i = st.pillars.length - 1; i >= 0; i--) {
      if (U.dist(x, y, st.pillars[i].x, st.pillars[i].y) <= r + st.pillars[i].r) {
        st.pillars.splice(i, 1);
        changed = true;
      }
    }
    for (var j = st.barrels.length - 1; j >= 0; j--) {
      if (U.dist(x, y, st.barrels[j].x, st.barrels[j].y) <= r + st.barrels[j].r) {
        st.barrels.splice(j, 1);
      }
    }
    if (changed) syncSceneObstacles();
  }

  function isNearCoverEdge(x, y, pad) {
    var p = pad || 38;
    for (var i = 0; i < st.pillars.length; i++) {
      var pil = st.pillars[i];
      if (!pil.dead && U.dist(x, y, pil.x, pil.y) <= pil.r + p) return true;
    }
    for (var j = 0; j < st.woods.length; j++) {
      var wd = st.woods[j];
      if (!wd.dead && U.dist(x, y, wd.x, wd.y) <= wd.r + p) return true;
    }
    return false;
  }

  function clearAll() {
    st.pillars = [];
    st.barrels = [];
    st.woods = [];
    st.traps = [];
    st.fx = [];
    syncSceneObstacles();
  }

  G.Cover = {
    reset: reset,
    onDeepDive: onDeepDive,
    clearNear: clearNear,
    clearAll: clearAll,
    update: update,
    resolveAllCollisions: resolveAllCollisions,
    drawGround: drawGround,
    drawEntities: drawEntities,
    spawnTrap: spawnTrap,
    spawnWood: spawnWood,
    isNearCoverEdge: isNearCoverEdge,
    getPillars: function () { return st.pillars; },
    getBarrels: function () { return st.barrels; },
    getWoods: function () { return st.woods; },
    getTraps: function () { return st.traps; },
    getAllWallsFor2D: getAllWallsFor2D
  };
})();
