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
  var EXPLOSION_R = 185;
  var CHAIN_DELAY = 0.14;
  var INSET = 220;
  var TRAP_COOLDOWN = 0.85;
  var ENEMY_TRAP_CD = 0.55;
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
    for (var wi = 0; wi < st.woods.length; wi++) {
      if (U.dist(x, y, st.woods[wi].x, st.woods[wi].y) < Math.min(selfGap, 140)) return false;
    }
    for (var ti = 0; ti < st.traps.length; ti++) {
      if (U.dist(x, y, st.traps[ti].x, st.traps[ti].y) < Math.min(selfGap, 130)) return false;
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
      r: r || (k === 'acid' ? 40 : (k === 'flame' ? 34 : 30)),
      damage: dmg || (k === 'spike' ? 14 : (k === 'flame' ? 13 : 10)),
      tickCd: 0,
      enemyTickCd: 0,
      phaseTimer: Math.random() * 2.2,
      state: k === 'acid' ? 'ACTIVE' : 'REST', // REST -> WARN -> ACTIVE（地刺与烈焰具备清晰节奏与预警！）
      overdrive: 0,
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
            vx: 0,
            vy: 0,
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
        G.game.spawnParticles(p.x, p.y, '#faf6ee', 16, 260);
        G.game.spawnParticles(p.x, p.y, '#e5ae3c', 10, 220);
        if (G.game.addShake) G.game.addShake(6.5);
        if (G.Scene && G.Scene.stainBlast) G.Scene.stainBlast(p.x, p.y, 54);
        else if (G.Scene && G.Scene.addDecal) G.Scene.addDecal('scorch', p.x, p.y, 26, hitAngle || 0);
        // 石柱崩解震荡波：震晕并重伤周围 145px 敌兵（把掩体破坏转化为反杀爆发点！）
        var pHostiles = G.getAllHostiles ? G.getAllHostiles() : (G.game.enemies || []);
        var stunnedCnt = 0;
        for (var hi = 0; hi < pHostiles.length; hi++) {
          var he = pHostiles[hi];
          if (!he || he.dead || he.isVoidMirror) continue;
          var hd = U.dist(p.x, p.y, he.x, he.y);
          if (hd <= 145 + (he.radius || 0)) {
            var hang = Math.atan2(he.y - p.y, he.x - p.x);
            if (!he.isBoss && !he.isOmniBoss) {
              he.voidStunTimer = Math.max(he.voidStunTimer || 0, 1.2);
              if (typeof he.kbX === 'number') {
                he.kbX += Math.cos(hang) * 340;
                he.kbY += Math.sin(hang) * 340;
              }
            }
            if (he.takeDamage) he.takeDamage(48, hang, null, false, true);
            stunnedCnt++;
          }
        }
        if (stunnedCnt > 0 && G.JuiceVFX && G.JuiceVFX.spawnComicImpact) {
          G.JuiceVFX.spawnComicImpact(p.x, p.y - 16, 'CRUSH!', '#f5c242', '#0b0f1a', 1.0);
        }
        // 10% 概率震出 1 件高能电池变卖物
        if (Math.random() < 0.10 && G.Items && G.Items.createItem && G.Items.spawnDrop) {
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
      if (G.game.addHitstop) G.game.addHitstop(0.042);
      if (G.Scene && G.Scene.stainBlast) G.Scene.stainBlast(bar.x, bar.y, 92);
      else if (G.Scene && G.Scene.addDecal) G.Scene.addDecal('scorch', bar.x, bar.y, 34, Math.random() * Math.PI * 2);
      if (G.JuiceVFX && G.JuiceVFX.spawnComicImpact) {
        G.JuiceVFX.spawnComicImpact(bar.x, bar.y - 20, 'BOOM!', '#f5c242', '#ff2a4b', 1.24);
      }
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

  function damageBarrel(bar, dmg, kickAngle, kickSpeed) {
    if (!bar || bar.dead) return;
    bar.hp -= Math.max(1, dmg || 1);
    bar.hitFlash = 0.08;
    if (G.game) G.game.spawnParticles(bar.x, bar.y, '#ffae34', 4, 160);
    // 战术踢飞油桶：首次重击或冲刺撞击会将其沿受击方向推飞并点燃 0.28s 引信，冲进怪群再轰然殉爆！
    if (bar.hp <= 0) {
      if (!bar.ignited && kickSpeed > 120 && isFinite(kickAngle)) {
        bar.ignited = true;
        bar.fuseTimer = 0.28;
        bar.hp = 1;
        bar.vx = Math.cos(kickAngle) * kickSpeed;
        bar.vy = Math.sin(kickAngle) * kickSpeed;
        if (G.SFX) G.SFX.play('woodBreak');
        return;
      }
      detonateBarrel(bar);
    } else if (kickSpeed > 60 && isFinite(kickAngle)) {
      bar.vx = (bar.vx || 0) + Math.cos(kickAngle) * kickSpeed * 0.55;
      bar.vy = (bar.vy || 0) + Math.sin(kickAngle) * kickSpeed * 0.55;
    }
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

  function resolveCircleVsRect(ent, rx, ry, hw, hh, er, in2DPlayer) {
    var w = G.CFG.world;
    var cx = U.clamp(ent.x, rx - hw, rx + hw);
    var cy = U.clamp(ent.y, ry - hh, ry + hh);
    var dx = ent.x - cx;
    var dy = ent.y - cy;
    var d2 = dx * dx + dy * dy;
    if (d2 >= er * er) return false;
    if (in2DPlayer) {
      var side = ent.x >= rx ? 1 : -1;
      ent.x = U.clamp(rx + side * (hw + er), er, w.width - er);
      ent.y = G.DimCinema.st.anchorY;
      return true;
    }
    if (d2 > 0.0001) {
      var d = Math.sqrt(d2);
      var push = er - d;
      ent.x = U.clamp(ent.x + (dx / d) * push, er, w.width - er);
      ent.y = U.clamp(ent.y + (dy / d) * push, er, w.height - er);
    } else {
      // 圆心位于矩形内部：沿最近边推出（绝不卡死）
      var penX = (hw + er) - Math.abs(ent.x - rx);
      var penY = (hh + er) - Math.abs(ent.y - ry);
      if (penX < penY) {
        ent.x = U.clamp(rx + (ent.x >= rx ? (hw + er) : -(hw + er)), er, w.width - er);
      } else {
        ent.y = U.clamp(ry + (ent.y >= ry ? (hh + er) : -(hh + er)), er, w.height - er);
      }
    }
    return true;
  }

  function resolveCircle(ent, allowCrush) {
    if (!ent || ent.dead) return;
    var w = G.CFG.world;
    var er = ent.radius || 15;
    var isPlayer = ent === (G.game && G.game.player);
    var moveEr = isPlayer ? (er * 0.88) : (er * 0.94);
    var isAirborne = (ent.z || 0) >= 24;
    var in2DPlayer = isPlayer && !!(G.DimCinema && G.DimCinema.isIn2DMode && G.DimCinema.isIn2DMode());
    var bypass2D = isPlayer && !!(G.DimCinema && G.DimCinema.canBypassSolidIn2D && G.DimCinema.canBypassSolidIn2D(ent));
    if (bypass2D || (in2DPlayer && isAirborne)) return;
    var i, c, dx, dy, minD, d2, d, nx, ny;

    if (!isAirborne) {
      for (i = 0; i < st.pillars.length; i++) {
        c = st.pillars[i];
        if (c.dead) continue;
        dx = ent.x - c.x;
        dy = ent.y - c.y;
        minD = moveEr + c.r * 0.92;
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

      // 精确 AABB 圆-矩形碰撞（68×20 木板与视觉 1:1 严丝合缝，告别上方空气墙！）
      for (i = 0; i < st.woods.length; i++) {
        c = st.woods[i];
        if (c.dead) continue;
        var hw = (c.w || 68) * 0.5;
        var hh = (c.h || 20) * 0.5;
        if (Math.abs(ent.x - c.x) < hw + moveEr && Math.abs(ent.y - c.y) < hh + moveEr) {
          if (allowCrush) {
            damageWood(c, c.hp + 999);
            continue;
          }
          resolveCircleVsRect(ent, c.x, c.y, hw, hh, moveEr, in2DPlayer);
        }
      }

      for (i = 0; i < st.barrels.length; i++) {
        c = st.barrels[i];
        if (c.dead) continue;
        dx = ent.x - c.x;
        dy = ent.y - c.y;
        minD = moveEr + c.r * 0.90;
        d2 = dx * dx + dy * dy;
        if (d2 < minD * minD) {
          if (allowCrush) {
            detonateBarrel(c);
            continue;
          }
          // 玩家冲刺撞击油桶：直接一脚踢飞并点燃引信冲入怪堆！（不再被油桶绊停！）
          if (isPlayer && (ent.dashTimer || 0) > 0) {
            var kickA = Math.atan2(c.y - ent.y, c.x - ent.x);
            damageBarrel(c, c.hp + 10, kickA, 580);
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

    // 弹道拦截、2D 高度越障、踢飞油桶与射击过载陷阱！
    var bullets = G.game.bullets || [];
    var in2DBul = !!(G.DimCinema && G.DimCinema.isIn2DMode && G.DimCinema.isIn2DMode());
    for (var bi = 0; bi < bullets.length; bi++) {
      var b = bullets[bi];
      if (!b || b.dead) continue;
      var br = b.radius || 5;
      var bz = b.z || 0;
      var hitSomething = false;

      // 2D 模式下，飞行高度 >= 30 的子弹直接越过地面障碍物（真正实现 2D 跳起越柱爆头！）
      if (in2DBul && bz >= 30) continue;

      for (var k = 0; k < st.barrels.length; k++) {
        var bar = st.barrels[k];
        if (bar.dead) continue;
        if (in2DBul && bz >= 22) continue;
        if (U.dist(b.x, b.y, bar.x, bar.y) < br + bar.r + 3) {
          damageBarrel(bar, b.isPlayer ? (b.damage || 24) : 14, b.angle, b.isPlayer ? 460 : 120);
          if (b.isPlayer && b.pierceLeft > 0) b.pierceLeft -= 1;
          else b.dead = true;
          hitSomething = true;
          break;
        }
      }
      if (hitSomething || b.dead) continue;

      // 玩家子弹击中休眠/预警态的地刺或烈焰喷口：瞬间过载弹出，主动把陷阱当武器阴怪！
      if (b.isPlayer && !b.isProcBullet) {
        for (var ti = 0; ti < st.traps.length; ti++) {
          var trB = st.traps[ti];
          if (trB.kind === 'acid' || trB.state === 'ACTIVE') continue;
          if (U.dist(b.x, b.y, trB.x, trB.y) < trB.r * 0.85) {
            trB.state = 'ACTIVE';
            trB.phaseTimer = 1.45;
            trB.overdrive = 1.45;
            if (G.game && G.game.spawnParticles) G.game.spawnParticles(trB.x, trB.y, '#f5c242', 8, 180);
            if (G.game && G.game.spawnText) G.game.spawnText(trB.x, trB.y - 24, '⚡ 机关过载!', '#f5c242', 13);
            if (G.SFX) G.SFX.play('uiClick');
            break;
          }
        }
      }

      if (b.isPlayer && b.isMissile) continue;
      // WOOD 开放式木板：精确 AABB 矩形穿射（与视觉 68×20 严丝合缝）
      for (var wi = 0; wi < st.woods.length; wi++) {
        var wd = st.woods[wi];
        if (wd.dead) continue;
        var wHw = (wd.w || 68) * 0.5 + br;
        var wHh = (wd.h || 20) * 0.5 + br;
        if (Math.abs(b.x - wd.x) <= wHw && Math.abs(b.y - wd.y) <= wHh) {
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
        if (U.dist(b.x, b.y, pil.x, pil.y) < br + pil.r * 0.94) {
          if (b.isPlayer) {
            if (b.pierceLeft > 0) {
              b.pierceLeft -= 1;
              damagePillar(pil, 10, b.angle);
            } else {
              damagePillar(pil, Math.min(20, Math.round((b.damage || 16) * 0.48)), b.angle);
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
    var w = G.CFG.world;
    var p = G.game && G.game.player;
    if (p && (p._grazeSfxCd || 0) > 0) p._grazeSfxCd = Math.max(0, p._grazeSfxCd - dt);

    // 衰减敌人的毒酸熔甲易伤计时
    var allHostiles = G.getAllHostiles ? G.getAllHostiles() : ((G.game && G.game.enemies) || []);
    for (var ai = 0; ai < allHostiles.length; ai++) {
      var ae = allHostiles[ai];
      if (ae && (ae.acidVulnTimer || 0) > 0) ae.acidVulnTimer = Math.max(0, ae.acidVulnTimer - dt);
    }

    for (var i = st.pillars.length - 1; i >= 0; i--) {
      if (st.pillars[i].dead) { st.pillars.splice(i, 1); continue; }
      if (st.pillars[i].hitFlash > 0) st.pillars[i].hitFlash = Math.max(0, st.pillars[i].hitFlash - dt);
    }
    for (var j = st.barrels.length - 1; j >= 0; j--) {
      var bar = st.barrels[j];
      if (bar.dead) { st.barrels.splice(j, 1); continue; }
      if (bar.hitFlash > 0) bar.hitFlash = Math.max(0, bar.hitFlash - dt);
      // 战术滑行油桶物理：受击/踢飞后滑入怪堆，撞怪即刻提前引爆！
      if (Math.abs(bar.vx || 0) > 4 || Math.abs(bar.vy || 0) > 4) {
        bar.x = U.clamp(bar.x + bar.vx * dt, 48, w.width - 48);
        bar.y = U.clamp(bar.y + bar.vy * dt, 48, w.height - 48);
        var bDrag = Math.exp(-5.2 * dt);
        bar.vx *= bDrag;
        bar.vy *= bDrag;
        if (bar.ignited) {
          for (var bh = 0; bh < allHostiles.length; bh++) {
            var bhe = allHostiles[bh];
            if (!bhe || bhe.dead || bhe.isVoidMirror) continue;
            if (U.dist(bar.x, bar.y, bhe.x, bhe.y) < bar.r + (bhe.radius || 16) + 8) {
              detonateBarrel(bar);
              break;
            }
          }
          if (bar.dead) continue;
        }
      }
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
    var pImmune = !!(
      !p || in1D || (p.z || 0) > 10 ||
      (p.isInvulnerable && p.isInvulnerable()) ||
      (p.heroId === 'archer' && p.archerPhaseActive) ||
      (G.DimWar && G.DimWar.isGrazeInvuln && G.DimWar.isGrazeInvuln())
    );

    for (var ti = 0; ti < st.traps.length; ti++) {
      var tr = st.traps[ti];
      if (!in1D) tr.pulse += dt;
      if (tr.tickCd > 0) tr.tickCd = Math.max(0, tr.tickCd - dt);
      if (tr.enemyTickCd > 0) tr.enemyTickCd = Math.max(0, tr.enemyTickCd - dt);
      if (tr.overdrive > 0) tr.overdrive = Math.max(0, tr.overdrive - dt);

      // 动态节奏状态机（地刺/烈焰：休眠安全 → 预警闪烁 → 激活喷发）
      if (tr.kind !== 'acid' && !in1D) {
        tr.phaseTimer -= dt;
        if (tr.phaseTimer <= 0) {
          if (tr.state === 'REST') {
            tr.state = 'WARN';
            tr.phaseTimer = tr.kind === 'spike' ? 0.55 : 0.60;
          } else if (tr.state === 'WARN') {
            tr.state = 'ACTIVE';
            tr.phaseTimer = tr.kind === 'spike' ? 1.15 : 1.30;
          } else {
            tr.state = 'REST';
            tr.phaseTimer = tr.kind === 'spike' ? 1.80 : 1.65;
          }
        }
      }

      if (tr.state !== 'ACTIVE') continue;

      // 烈焰喷发自动连锁引爆 120px 内油桶！
      if (tr.kind === 'flame') {
        for (var fb = 0; fb < st.barrels.length; fb++) {
          var fbar = st.barrels[fb];
          if (!fbar.dead && !fbar.ignited && U.dist(tr.x, tr.y, fbar.x, fbar.y) <= 120) {
            fbar.ignited = true;
            fbar.fuseTimer = 0.25;
          }
        }
      }

      // 1. 敌对单位踩中激活陷阱：全员吃高额战术伤害与硬控/熔甲易伤（把陷阱变成玩家的杀人武器！）
      if (!in1D && tr.enemyTickCd <= 0) {
        var hitAnyEnemy = false;
        for (var ei = 0; ei < allHostiles.length; ei++) {
          var en = allHostiles[ei];
          if (!en || en.dead || en.isVoidMirror || en.fakeDeathInvuln) continue;
          if (in2D && (en.z || 0) > 14) continue;
          var eIn = in2D
            ? ((!(G.DimCinema.isPointIn2DLane) || G.DimCinema.isPointIn2DLane(tr.y)) && Math.abs(en.x - tr.x) <= tr.r + (en.radius || 15) * 0.65)
            : (U.dist(en.x, en.y, tr.x, tr.y) <= tr.r + (en.radius || 15) * 0.72);
          if (!eIn) continue;
          hitAnyEnemy = true;
          var isBossUnit = !!(en.isBoss || en.isOmniBoss);
          if (tr.kind === 'spike') {
            var spDmg = Math.round(tr.damage * 2.8);
            var spAng = Math.atan2(en.y - tr.y, en.x - tr.x);
            if (!isBossUnit) {
              en.voidStunTimer = Math.max(en.voidStunTimer || 0, 0.70);
              if (typeof en.kbX === 'number') {
                en.kbX += Math.cos(spAng) * 260;
                en.kbY += Math.sin(spAng) * 260;
              }
            }
            if (en.takeDamage) en.takeDamage(spDmg, spAng, null, false, true);
            if (G.game && G.game.spawnText) G.game.spawnText(en.x, en.y - 24, '地刺穿刺 -' + spDmg, '#ff4d67', 13);
          } else if (tr.kind === 'acid') {
            var acDmg = Math.max(10, Math.round((en.maxHp || 60) * (isBossUnit ? 0.028 : 0.09)));
            en.slowTimer = Math.max(en.slowTimer || 0, 1.4);
            en.slowMult = Math.min(en.slowMult || 1.0, 0.65);
            en.acidVulnTimer = 3.0;
            if (en.takeDamage) en.takeDamage(acDmg, 0, null, false, true);
            if (G.game && G.game.spawnText) G.game.spawnText(en.x, en.y - 24, '熔甲易伤 ×1.35', '#4dff88', 12);
          } else {
            var flDmg = Math.round(tr.damage * 2.6);
            if (en.takeDamage) en.takeDamage(flDmg, 0, null, false, true);
            if (G.game && G.game.spawnParticles) G.game.spawnParticles(en.x, en.y, '#ff9a3d', 6, 170);
            if (G.game && G.game.spawnText) G.game.spawnText(en.x, en.y - 24, '炽焰灼烧 -' + flDmg, '#ff9a3d', 13);
          }
        }
        if (hitAnyEnemy) tr.enemyTickCd = ENEMY_TRAP_CD;
      }

      // 2. 玩家踩中激活陷阱：采用公平 0.78× 内缩核心判定 + 0.85s 冷却保护，绝不误伤暴毙
      if (pImmune || tr.tickCd > 0) continue;
      var inTrapHit;
      if (in2D) {
        var inLaneT = !(G.DimCinema.isPointIn2DLane) || G.DimCinema.isPointIn2DLane(tr.y);
        inTrapHit = inLaneT && Math.abs(p.x - tr.x) <= tr.r * 0.82 + p.radius * 0.35;
      } else {
        inTrapHit = U.dist(p.x, p.y, tr.x, tr.y) <= tr.r * 0.82 + p.radius * 0.40;
      }
      if (inTrapHit) {
        var hit = G.damagePlayer ? G.damagePlayer(tr.damage, tr.x, tr.y) : false;
        if (hit) {
          tr.tickCd = TRAP_COOLDOWN;
          if (G.M14 && G.M14.onPlayerHitTrap) G.M14.onPlayerHitTrap();
          var pCol = tr.kind === 'acid' ? '#4dff88' : (tr.kind === 'flame' ? '#ff9a3d' : '#ff2a4b');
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
        var isAct2 = tr.state === 'ACTIVE';
        var isWarn2 = tr.state === 'WARN';
        ctx.save();
        ctx.translate(tr.x, ty2);
        if (in1D) ctx.globalAlpha = 0.25;
        if (tr.kind === 'acid') {
          ctx.fillStyle = '#0d111c';
          ctx.fillRect(-tr.r - 1, -6, tr.r * 2 + 2, 12);
          ctx.fillStyle = 'rgba(34, 211, 118, 0.80)';
          ctx.fillRect(-tr.r + 1, -4, tr.r * 2 - 2, 8);
          ctx.fillStyle = '#a8ffb0';
          ctx.fillRect(-tr.r + 4, -4, tr.r * 2 - 8, 2.5);
        } else if (tr.kind === 'flame') {
          ctx.fillStyle = '#0d111c';
          ctx.fillRect(-tr.r, -2, tr.r * 2, 7);
          if (isAct2) {
            var flH = 14 + Math.sin(tr.pulse * 14 + i) * 5;
            ctx.fillStyle = '#ff5a1f';
            ctx.strokeStyle = INK; ctx.lineWidth = 1.8;
            ctx.fillRect(-tr.r, -flH, tr.r * 2, flH + 4);
            ctx.strokeRect(-tr.r, -flH, tr.r * 2, flH + 4);
            ctx.fillStyle = '#ffd147';
            ctx.fillRect(-tr.r + 5, -flH * 0.55, tr.r * 2 - 10, flH * 0.55);
          } else if (isWarn2) {
            ctx.fillStyle = '#f5c242';
            ctx.fillRect(-tr.r, -4, tr.r * 2, 4);
          }
        } else {
          ctx.fillStyle = '#0d111c';
          ctx.fillRect(-tr.r, 0, tr.r * 2, 5);
          if (isAct2) {
            ctx.fillStyle = '#ff2a4b';
            ctx.strokeStyle = INK; ctx.lineWidth = 1.8;
            var spCount = Math.max(3, Math.floor(tr.r / 10));
            var stepW = (tr.r * 2) / spCount;
            for (var si = 0; si < spCount; si++) {
              var sx0 = -tr.r + si * stepW;
              ctx.beginPath();
              ctx.moveTo(sx0, 4); ctx.lineTo(sx0 + stepW * 0.5, -14); ctx.lineTo(sx0 + stepW, 4);
              ctx.closePath(); ctx.fill(); ctx.stroke();
            }
          } else if (isWarn2) {
            ctx.fillStyle = '#f5c242';
            ctx.fillRect(-tr.r + 2, -3, tr.r * 2 - 4, 3);
          }
        }
        ctx.restore();
        continue;
      }
      ctx.save();
      ctx.translate(tr.x, tr.y);
      if (in1D) ctx.globalAlpha = 0.25;
      var isAct = tr.state === 'ACTIVE';
      var isWarn = tr.state === 'WARN';
      var wBlink = isWarn ? (0.5 + Math.sin(tr.pulse * 26) * 0.5) : 0;

      if (tr.kind === 'acid') {
        // A+B 腐蚀酸池：硬墨外框 + 亮翠波纹 + 熔甲易伤气泡
        ctx.fillStyle = 'rgba(11, 15, 26, 0.85)';
        ctx.beginPath(); ctx.arc(0, 0, tr.r + 2, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(34, 211, 118, 0.52)';
        ctx.beginPath(); ctx.arc(0, 0, tr.r - 1, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#4dff88'; ctx.lineWidth = 2.0;
        ctx.beginPath(); ctx.arc(0, 0, tr.r - 5, 0, Math.PI * 2); ctx.stroke();
        var br = 8 + Math.sin(tr.pulse * 4.5 + i) * 3;
        ctx.beginPath(); ctx.arc(-9, -4, br * 0.6, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath(); ctx.arc(10, 6, br * 0.45, 0, Math.PI * 2); ctx.stroke();
      } else if (tr.kind === 'flame') {
        // A+B 黑金烈焰喷口：清晰三态（休眠暗炉 → 预警红金圈 → 喷发炽焰火莲）
        ctx.fillStyle = '#0d111c';
        ctx.strokeStyle = isAct ? '#ff2a4b' : (isWarn ? '#f5c242' : INK);
        ctx.lineWidth = 2.8;
        ctx.beginPath(); ctx.arc(0, 0, tr.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        if (isWarn) {
          ctx.strokeStyle = 'rgba(255, 42, 75, ' + (0.45 + wBlink * 0.55).toFixed(2) + ')';
          ctx.lineWidth = 3.0;
          ctx.beginPath(); ctx.arc(0, 0, tr.r * (0.45 + wBlink * 0.42), 0, Math.PI * 2); ctx.stroke();
        } else if (isAct) {
          var fA = 0.72 + Math.sin(tr.pulse * 14 + i) * 0.25;
          ctx.globalAlpha = (in1D ? 0.25 : 1) * fA;
          ctx.fillStyle = '#ff5a1f';
          ctx.beginPath(); ctx.arc(0, 0, tr.r * 0.84, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#ffd147';
          ctx.beginPath(); ctx.arc(0, 0, tr.r * 0.48, 0, Math.PI * 2); ctx.fill();
        } else {
          ctx.strokeStyle = 'rgba(229, 174, 60, 0.35)';
          ctx.lineWidth = 1.6;
          ctx.beginPath(); ctx.arc(0, 0, tr.r * 0.45, 0, Math.PI * 2); ctx.stroke();
        }
      } else {
        // A+B 节奏伸缩地刺：休眠安全暗槽 → 预警红金闪烁框 → 激活寒光猩红尖刃！
        ctx.fillStyle = '#0d111c';
        ctx.strokeStyle = isAct ? '#ff2a4b' : (isWarn ? '#f5c242' : INK);
        ctx.lineWidth = 2.6;
        ctx.fillRect(-tr.r, -tr.r, tr.r * 2, tr.r * 2);
        ctx.strokeRect(-tr.r, -tr.r, tr.r * 2, tr.r * 2);
        if (isWarn) {
          ctx.strokeStyle = 'rgba(255, 42, 75, ' + (0.45 + wBlink * 0.55).toFixed(2) + ')';
          ctx.lineWidth = 2.4;
          ctx.strokeRect(-tr.r + 4, -tr.r + 4, tr.r * 2 - 8, tr.r * 2 - 8);
        }
        for (var sy = -1; sy <= 1; sy += 2) {
          for (var sx = -1; sx <= 1; sx += 2) {
            var ox = sx * (tr.r * 0.44), oy = sy * (tr.r * 0.44);
            if (isAct) {
              ctx.fillStyle = '#ff2a4b';
              ctx.strokeStyle = '#faf6ee';
              ctx.lineWidth = 1.4;
              ctx.beginPath();
              ctx.moveTo(ox, oy - 11); ctx.lineTo(ox + 7.5, oy + 7); ctx.lineTo(ox - 7.5, oy + 7);
              ctx.closePath(); ctx.fill(); ctx.stroke();
            } else {
              ctx.fillStyle = isWarn ? '#f5c242' : '#263047';
              ctx.beginPath(); ctx.arc(ox, oy, isWarn ? 4.2 : 3.2, 0, Math.PI * 2); ctx.fill();
            }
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
      var plRef = G.game && G.game.player;
      var isPeeking = !!(plRef && U.dist(plRef.x, plRef.y, p.x, p.y) <= r + 40);

      ctx.save();
      ctx.translate(p.x, p.y);
      if (isPeeking) {
        ctx.strokeStyle = 'rgba(229, 174, 60, 0.78)';
        ctx.lineWidth = 2.4;
        ctx.beginPath(); ctx.arc(0, 0, r + 9, 0, Math.PI * 2); ctx.stroke();
      }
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
    detonateBarrel: detonateBarrel,
    isNearCoverEdge: isNearCoverEdge,
    getPillars: function () { return st.pillars; },
    getBarrels: function () { return st.barrels; },
    getWoods: function () { return st.woods; },
    getTraps: function () { return st.traps; },
    getAllWallsFor2D: getAllWallsFor2D
  };
})();
