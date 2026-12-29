/* js/dim_cinema.js — M16 维度切屏(3D俯视⇄2D重生细胞横版) + 咒术纸界领域展开(Paper-Freeze) */
(function (G) {
  'use strict';

  var GRAVITY = 1380;
  var JUMP_VZ = 475;
  var DOUBLE_JUMP_VZ = 425;
  var SLAM_VZ = -1040;
  var PITCH_SPEED = 2.65;
  var MAX_PLATFORMS = 16;
  var MAX_SHARDS = 48;
  var MAX_SPEEDLINES = 36;
  var MAX_AFTERIMAGES = 12;

  var st = {
    mode: '3D',           // '3D' | '2D' | '1D'
    prevNon1D: '3D',
    pitch: 1.0,           // 1.0=俯视3D, 0.0=重生细胞2D横版
    pitchTarget: 1.0,
    anchorY: 0,
    clock: 0,
    jumpsLeft: 2,
    coyoteTimer: 0,
    jumpBufferTimer: 0,
    slamBufferTimer: 0,
    dropThruTimer: 0,
    slamming: false,
    slamShockTimer: 0,
    slamShockX: 0,
    slamShockY: 0,
    backstabReady: 0,
    switchSlowTimer: 0,
    switchFlashTimer: 0,
    switchZoomOvershoot: 0,
    switchGraceTimer: 0,  // 3D⇄2D 切维保护无敌帧（0.55s，防头顶怪与残留弹幕贴脸秒杀）
    switchGraceCd: 0,     // 独立触发冷却，防止极端减CD连切刷无敌
    shatterGraceTimer: 0, // 领域碎裂后 0.45s 保护防贴脸弹幕秒杀
    domainPhase: 'NONE',  // 'NONE' | 'FLASH' | 'EXPAND' | 'ACTIVE' | 'SHATTER'
    domainTimer: 0,
    domainIsBoss: false,
    domainOriginX: 0,
    domainOriginY: 0,
    domainRadius: 0,
    duelTarget: null,
    platforms: [],
    platformCount: 0,
    shards: [],
    speedLines: [],
    afterimages: [],
    afterHead: 0,
    tmpPt: { x: 0, y: 0 },
    tmpAim: { dx: 1, dy: 0, dz: 0, angle: 0 }
  };

  function initPools() {
    var i, a;
    st.platforms.length = 0;
    for (i = 0; i < MAX_PLATFORMS; i++) {
      st.platforms.push({ x: 0, w: 0, z: 68, zLeft: 68, zRight: 68, kind: 'bridge', oneWay: true, isWood: false, ref: null, active: false });
    }
    st.shards.length = 0;
    for (i = 0; i < MAX_SHARDS; i++) {
      st.shards.push({ x: 0, y: 0, vx: 0, vy: 0, rot: 0, vrot: 0, life: 0, maxLife: 0.4, w: 16, h: 22, crimson: false });
    }
    st.speedLines.length = 0;
    for (i = 0; i < MAX_SPEEDLINES; i++) {
      a = (i / MAX_SPEEDLINES) * Math.PI * 2;
      st.speedLines.push({
        cos: Math.cos(a),
        sin: Math.sin(a),
        inner: 0.24 + ((i * 37) % 19) * 0.014,
        thick: (i % 3 === 0) ? 3.2 : 1.5
      });
    }
    st.afterimages.length = 0;
    for (i = 0; i < MAX_AFTERIMAGES; i++) {
      st.afterimages.push({ x: 0, y: 0, z: 0, life: 0, maxLife: 0.22, color: '#4CE8FF' });
    }
  }
  initPools();

  function resetRun() {
    var i;
    st.mode = '3D';
    st.prevNon1D = '3D';
    st.pitch = 1.0;
    st.pitchTarget = 1.0;
    st.anchorY = 0;
    st.jumpsLeft = 2;
    st.coyoteTimer = 0;
    st.dropThruTimer = 0;
    st.slamming = false;
    st.slamShockTimer = 0;
    st.backstabReady = 0;
    st.switchSlowTimer = 0;
    st.switchFlashTimer = 0;
    st.switchZoomOvershoot = 0;
    st.switchGraceTimer = 0;
    st.switchGraceCd = 0;
    st.shatterGraceTimer = 0;
    st.domainPhase = 'NONE';
    st.domainTimer = 0;
    st.domainIsBoss = false;
    st.domainRadius = 0;
    st.duelTarget = null;
    st.platformCount = 0;
    for (i = 0; i < MAX_PLATFORMS; i++) { st.platforms[i].active = false; st.platforms[i].ref = null; }
    for (i = 0; i < MAX_SHARDS; i++) st.shards[i].life = 0;
    for (i = 0; i < MAX_AFTERIMAGES; i++) st.afterimages[i].life = 0;
  }

  function getPlatformZAt(plat, x) {
    if (!plat || !plat.active) return 0;
    if (plat.kind !== 'ramp' || plat.w <= 1) return plat.z;
    var t = (x - plat.x) / plat.w;
    if (t < 0) t = 0;
    if (t > 1) t = 1;
    return plat.zLeft + (plat.zRight - plat.zLeft) * t;
  }

  function getHighGroundMult(player, target) {
    if (st.mode !== '2D' || !player) return 1.0;
    var pz = player.z || 0;
    var tz = (target && target.z) ? target.z : 0;
    if (pz - tz >= 34) {
      var extra = (G.M17Arsenal && G.M17Arsenal.getHighGroundBonus) ? G.M17Arsenal.getHighGroundBonus() : 0;
      return 1.25 + extra;
    }
    return 1.0;
  }

  // Q1=C：切屏瞬间依据周边掩体密度动态生成坡道、断桥与掩体碉堡（严格裁切在 3D 地图边界内，杜绝高台伸到地图外看得见摸不着）
  function build2DPlatforms(player, walls) {
    var i, w, p, count = 0, cx, cy, pw, x0, x1;
    var worldW = (G.CFG && G.CFG.world && G.CFG.world.width) ? G.CFG.world.width : 2160;
    var minX = 28;
    var maxX = worldW - 28;
    for (i = 0; i < MAX_PLATFORMS; i++) {
      st.platforms[i].active = false;
      st.platforms[i].ref = null;
    }
    if (walls && walls.length) {
      for (i = 0; i < walls.length && count < MAX_PLATFORMS - 4; i++) {
        w = walls[i];
        if (!w || w.dead || w.destroyed || (w.hp !== undefined && w.hp <= 0)) continue;
        cx = w.w ? (w.x + w.w * 0.5) : w.x;
        cy = w.h ? (w.y + w.h * 0.5) : w.y;
        if (Math.abs(cx - player.x) > 640) continue;
        if (Math.abs(cy - st.anchorY) > 380) continue;
        pw = w.w ? Math.max(96, w.w + 26) : Math.max(102, (w.r || 28) * 2.6);
        x0 = Math.max(minX, cx - pw * 0.5);
        x1 = Math.min(maxX, cx + pw * 0.5);
        if (x1 - x0 < 56) continue;
        p = st.platforms[count++];
        p.x = x0;
        p.w = x1 - x0;
        p.isWood = (w.coverType === 'WOOD' || w.kind === 'WOOD' || w.type === 'WOOD' || !!w.destructible);
        var slotMod = count % 3;
        if (slotMod === 1) {
          p.kind = 'ramp';
          var dirUp = (cx >= player.x);
          p.zLeft = dirUp ? 10 : 88;
          p.zRight = dirUp ? 88 : 10;
          p.z = 50;
        } else if (slotMod === 2) {
          p.kind = 'bridge';
          p.z = 88; p.zLeft = 88; p.zRight = 88;
        } else {
          p.kind = 'bunker';
          p.z = 142; p.zLeft = 142; p.zRight = 142;
        }
        p.oneWay = true;
        p.ref = w;
        p.active = true;
      }
    }
    // 确保玩家左右两侧始终具备“上行坡道 + 断桥 + 高地碉堡”流畅地形循环，且基准中心强制收束在 3D 边界内
    if (count < 4) {
      var baseX = Math.max(minX + 260, Math.min(maxX - 350, player.x));
      var presets = [
        { ox: -250, w: 130, kind: 'ramp', zl: 8, zr: 86 },
        { ox: -105, w: 120, kind: 'bridge', zl: 86, zr: 86 },
        { ox: 65,   w: 136, kind: 'ramp', zl: 86, zr: 140 },
        { ox: 210,  w: 128, kind: 'bunker', zl: 140, zr: 140 }
      ];
      for (i = 0; i < presets.length && count < MAX_PLATFORMS; i++) {
        var pr = presets[i];
        x0 = Math.max(minX, Math.min(maxX - pr.w, baseX + pr.ox));
        x1 = Math.min(maxX, x0 + pr.w);
        if (x1 - x0 < 56) continue;
        p = st.platforms[count++];
        p.x = x0;
        p.w = x1 - x0;
        p.kind = pr.kind;
        p.zLeft = pr.zl;
        p.zRight = pr.zr;
        p.z = (pr.zl + pr.zr) * 0.5;
        p.isWood = (pr.kind === 'bridge');
        p.oneWay = true;
        p.ref = null;
        p.active = true;
      }
    }
    st.platformCount = count;
  }

  function enrollEnemyInto2D(e, player, idxHint) {
    if (!e || !player || e.dead || e.hp <= 0) return;
    if (e._savedY2D === undefined || e._savedY2D === null) e._savedY2D = e.y;
    e._in2DLane = true;
    if (e.z === undefined) e.z = 0;
    if (e.vz === undefined) e.vz = 0;
    // 距离保真侧展（Radial Unfold）：3D中位于玩家头顶/脚底的敌人切2D时保留真实距离，向左右安全侧翼展开，杜绝Y轴坍缩零距离贴脸
    var dx = e.x - player.x;
    var dy = e.y - st.anchorY;
    var absDx = Math.abs(dx);
    var absDy = Math.abs(dy);
    var contactR = (player.radius || 16) + (e.radius || 16);
    var dangerSpan = (e.isBoss || e.isVoidMirror) ? (contactR + 175) : (contactR + 135);
    if (absDy > 36 && absDx < dangerSpan) {
      var dist3D = Math.sqrt(dx * dx + dy * dy);
      var minSafeDx = (e.isBoss || e.isVoidMirror)
        ? Math.max(contactR + 175, Math.min(360, dist3D * 0.85))
        : Math.max(contactR + 135, Math.min(320, dist3D * 0.82));
      var side = (absDx > 10) ? (dx >= 0 ? 1 : -1) : (((e.uid || idxHint || 0) % 2 === 0) ? 1 : -1);
      var worldW = (G.CFG && G.CFG.world && G.CFG.world.width) ? G.CFG.world.width : 2400;
      var pad = (e.radius || 16) + 28;
      var targetX = player.x + side * minSafeDx;
      if (targetX < pad || targetX > worldW - pad) {
        side = -side;
        targetX = player.x + side * minSafeDx;
      }
      if (targetX < pad) targetX = pad;
      if (targetX > worldW - pad) targetX = worldW - pad;
      pushAfterimage(e.x, e.y, 0, '#4CE8FF');
      // 切维瞬间先脱离零距离重叠区，随后 0.26s 丝滑侧展到位
      var minInstantDx = contactR + 72;
      if (absDx < minInstantDx) {
        var instX = player.x + side * minInstantDx;
        if (instX < pad) instX = pad;
        if (instX > worldW - pad) instX = worldW - pad;
        e.x = instX;
      }
      e._unfoldTargetX = targetX;
      e._unfoldTimer = 0.26;
    }
  }

  function clearOverhead3DBulletsOn2D(player) {
    var bullets = G.game && G.game.bullets;
    if (!bullets || !player) return;
    for (var i = 0; i < bullets.length; i++) {
      var b = bullets[i];
      if (!b || b.dead || b.isPlayer || b.is2DBullet) continue;
      if (Math.abs(b.y - st.anchorY) > 68 || Math.abs(b.x - player.x) < 170) {
        b.dead = true;
        b.life = 0;
      }
    }
  }

  function captureEnemiesFor2D(player, enemies) {
    var i, e;
    if (!enemies) return;
    for (i = 0; i < enemies.length; i++) {
      e = enemies[i];
      if (!e || e.dead || e.hp <= 0) continue;
      if (Math.abs(e.x - player.x) <= 760 && Math.abs(e.y - st.anchorY) <= 460) {
        enrollEnemyInto2D(e, player, i);
      } else {
        e._in2DLane = false;
        e._unfoldTimer = 0;
      }
    }
  }

  function releaseEnemiesFrom2D(enemies, player) {
    var i, e, pad, worldH, worldW, dx, dy, d, minD;
    if (!enemies) return;
    worldW = (G.CFG && G.CFG.world && G.CFG.world.width) ? G.CFG.world.width : 2400;
    worldH = (G.CFG && G.CFG.world && G.CFG.world.height) ? G.CFG.world.height : 1800;
    for (i = 0; i < enemies.length; i++) {
      e = enemies[i];
      if (!e) continue;
      if (e._savedY2D !== undefined && e._savedY2D !== null) {
        e.y = e._savedY2D;
        e._savedY2D = null;
      }
      e._in2DLane = false;
      e._unfoldTimer = 0;
      if (e.z !== undefined && e.z > 0) e.z = 0;
      if (e.vz !== undefined) e.vz = 0;
      // 回 3D 时若玩家在 2D 跑到了该怪原 3D 坐标上，温和推开避免重叠
      if (player && !e.dead && e.hp > 0) {
        dx = e.x - player.x;
        dy = e.y - player.y;
        minD = (player.radius || 16) + (e.radius || 16) + 42;
        d = Math.sqrt(dx * dx + dy * dy);
        if (d < minD) {
          pad = (e.radius || 16) + 20;
          if (d < 0.01) { dx = (i % 2 === 0 ? 1 : -1); dy = 0; d = 1; }
          e.x = Math.max(pad, Math.min(worldW - pad, player.x + (dx / d) * minD));
          e.y = Math.max(pad, Math.min(worldH - pad, player.y + (dy / d) * minD));
        }
      }
    }
  }

  function setMode(nextMode, player, walls, enemies) {
    var norm = (nextMode === '2.5D') ? '2D' : nextMode;
    if (!player) return;
    var switched = (norm !== st.mode);
    if (norm === '2D') {
      if (st.mode !== '2D') {
        st.anchorY = player.y;
        st.jumpsLeft = 2;
        st.slamming = false;
        st.dropThruTimer = 0;
        build2DPlatforms(player, walls);
        captureEnemiesFor2D(player, enemies);
        clearOverhead3DBulletsOn2D(player);
      }
      st.mode = '2D';
      st.prevNon1D = '2D';
      st.pitchTarget = 0.0;
    } else if (norm === '3D') {
      if (st.mode === '2D') {
        releaseEnemiesFrom2D(enemies, player);
      }
      st.mode = '3D';
      st.prevNon1D = '3D';
      st.pitchTarget = 1.0;
      st.slamming = false;
    }
    // Q3=A：切屏 0.09s 局部慢动作 + 0.03s 白闪剪影 + 镜头弹簧过冲 + 0.55s 防贴脸切维保护
    if (switched && (norm === '2D' || norm === '3D')) {
      st.switchSlowTimer = 0.09;
      st.switchFlashTimer = 0.035;
      st.switchZoomOvershoot = 0.085;
      if (G.JuiceVFX && G.JuiceVFX.triggerDimTransition) {
        G.JuiceVFX.triggerDimTransition(norm === '2D' ? '3D' : '2D', norm);
      }
      if (st.switchGraceCd <= 0) {
        st.switchGraceTimer = 0.55;
        st.switchGraceCd = 1.6;
      }
    }
  }

  function startDomainExpansion(player, target, isBossCrimson) {
    if (!player) return;
    st.mode = '1D';
    st.pitch = 1.0;
    st.pitchTarget = 1.0;
    st.slamming = false;
    player.z = 0;
    player.vz = 0;
    st.duelTarget = target || null;
    st.domainIsBoss = !!isBossCrimson;
    st.domainPhase = 'FLASH';
    st.domainTimer = 0.08;
    st.domainOriginX = player.x;
    st.domainOriginY = player.y;
    st.domainRadius = 24;
    if (G.JuiceVFX && G.JuiceVFX.triggerDimTransition) G.JuiceVFX.triggerDimTransition(st.prevNon1D, '1D');
    if (G.SFX && G.SFX.play) G.SFX.play('domainExpand');
  }

  function spawnPaperShatter(enemies, bullets) {
    var idx = 0, i, obj, s, a, spd;
    for (i = 0; i < MAX_SHARDS; i++) st.shards[i].life = 0;
    if (enemies) {
      for (i = 0; i < enemies.length && idx < MAX_SHARDS; i++) {
        obj = enemies[i];
        if (!obj || obj.dead || obj === st.duelTarget) continue;
        s = st.shards[idx++];
        a = idx * 2.39996;
        spd = 130 + (idx % 5) * 45;
        s.x = obj.x; s.y = obj.y;
        s.vx = Math.cos(a) * spd; s.vy = Math.sin(a) * spd - 60;
        s.rot = (idx % 7) * 0.4; s.vrot = (idx % 2 ? 7 : -7);
        s.life = 0.42; s.maxLife = 0.42;
        s.w = 20; s.h = 26; s.crimson = st.domainIsBoss;
      }
    }
    if (bullets) {
      for (i = 0; i < bullets.length && idx < MAX_SHARDS; i++) {
        obj = bullets[i];
        if (!obj || obj.dead || obj.active === false || obj.isPlayer) continue;
        s = st.shards[idx++];
        a = idx * 1.61803;
        spd = 180 + (idx % 4) * 40;
        s.x = obj.x; s.y = obj.y;
        s.vx = Math.cos(a) * spd; s.vy = Math.sin(a) * spd;
        s.rot = idx; s.vrot = 11;
        s.life = 0.34; s.maxLife = 0.34;
        s.w = 10; s.h = 14; s.crimson = st.domainIsBoss;
      }
    }
  }

  function endDomainExpansion(player, enemies, bullets) {
    if (st.domainPhase === 'NONE' || st.domainPhase === 'SHATTER') return;
    st.domainPhase = 'SHATTER';
    st.domainTimer = 0.22;
    st.shatterGraceTimer = 0.45;
    spawnPaperShatter(enemies, bullets);
    st.duelTarget = null;
    st.mode = st.prevNon1D;
    st.pitchTarget = (st.mode === '2D') ? 0.0 : 1.0;
    if (st.mode === '3D') releaseEnemiesFrom2D(enemies, player);
    if (G.SFX && G.SFX.play) G.SFX.play('domainShatter');
  }

  function isPaperFrozen(entity) {
    if (st.domainPhase !== 'FLASH' && st.domainPhase !== 'EXPAND' && st.domainPhase !== 'ACTIVE') {
      return false;
    }
    if (!entity) return true;
    return entity !== st.duelTarget;
  }

  function isIn2DMode() {
    return st.mode === '2D';
  }

  function isEnemyIn2DPlane(e) {
    if (st.mode !== '2D') return true;
    if (!e || e.dead || e.hp <= 0) return false;
    if ((e._unfoldTimer || 0) > 0) return false;
    if (e._in2DLane) return true;
    return Math.abs(e.y - st.anchorY) <= 95;
  }

  function isPointIn2DLane(wy) {
    if (st.mode !== '2D') return true;
    return Math.abs(wy - st.anchorY) <= 460;
  }

  function getSupportZAt(wx, curZ) {
    if (st.mode !== '2D') return 0;
    var best = 0;
    var zLimit = (curZ !== undefined ? curZ : 999) + 18;
    for (var i = 0; i < st.platformCount; i++) {
      var p = st.platforms[i];
      if (!p.active) continue;
      if (wx >= p.x - 6 && wx <= p.x + p.w + 6) {
        var pz = getPlatformZAt(p, wx);
        if (pz <= zLimit && pz > best) best = pz;
      }
    }
    return best;
  }

  function canBypassSolidIn2D(player) {
    return st.mode === '2D' && player && (player.z || 0) >= 24;
  }

  function armBackstab(sec) {
    st.backstabReady = Math.max(st.backstabReady, sec || 1.4);
  }

  function consumeBackstab() {
    if (st.backstabReady <= 0) return false;
    st.backstabReady = 0;
    return true;
  }

  function triggerDropThru(player) {
    if (st.mode !== '2D' || !player || (player.z || 0) <= 2) return false;
    st.dropThruTimer = 0.28;
    player.vz = Math.min(player.vz || 0, -140);
    return true;
  }

  // 可变跳高（松开跳跃键立即截断上升速度，短按小跳、长按大跳，平台跳落指哪打哪）
  function onJumpRelease(player) {
    if (st.mode !== '2D' || !player || st.slamming) return;
    if ((player.vz || 0) > 190) player.vz *= 0.56;
  }

  function worldToVisual(wx, wy, wz, out) {
    var dst = out || st.tmpPt;
    var p = st.pitch;
    var z = wz || 0;
    dst.x = wx;
    dst.y = (p >= 0.999) ? (wy - z * 0.85) : (st.anchorY + (wy - st.anchorY) * p - z * (1.0 - p * 0.15));
    return dst;
  }

  function computeAim(mouseWorldX, mouseWorldY, player, out) {
    var dst = out || st.tmpAim;
    var dx = mouseWorldX - player.x;
    var dy, dz, len, visY;
    if (st.mode === '2D' || st.pitch < 0.5) {
      dy = 0;
      visY = st.anchorY - (player.z || 0) * (1.0 - st.pitch * 0.15);
      dz = visY - mouseWorldY;
      len = Math.sqrt(dx * dx + dz * dz) || 1;
      dst.dx = dx / len; dst.dy = 0; dst.dz = dz / len;
      dst.angle = Math.atan2(-dz, dx);
    } else {
      dy = mouseWorldY - player.y;
      dz = 0;
      len = Math.sqrt(dx * dx + dy * dy) || 1;
      dst.dx = dx / len; dst.dy = dy / len; dst.dz = 0;
      dst.angle = Math.atan2(dy, dx);
    }
    return dst;
  }

  function pushAfterimage(x, y, z, color) {
    var a = st.afterimages[st.afterHead];
    st.afterHead = (st.afterHead + 1) % MAX_AFTERIMAGES;
    a.x = x; a.y = y; a.z = z;
    a.life = a.maxLife;
    a.color = color;
  }

  function trigger2DAction(player, holdingDown) {
    if (st.mode !== '2D' || !player) return false;
    var z = player.z || 0;
    if (holdingDown && z > 14 && !st.slamming) {
      st.slamming = true;
      st.dropThruTimer = 0.25;
      st.slamBufferTimer = 0;
      st.jumpBufferTimer = 0;
      player.vz = SLAM_VZ;
      pushAfterimage(player.x, st.anchorY, z, '#FFD166');
      return true;
    }
    if (st.jumpsLeft > 0 || st.coyoteTimer > 0) {
      var firstJump = (st.coyoteTimer > 0 || z <= 2);
      player.vz = firstJump ? JUMP_VZ : DOUBLE_JUMP_VZ;
      st.jumpsLeft = firstJump ? 1 : (st.jumpsLeft - 1);
      st.coyoteTimer = 0;
      st.jumpBufferTimer = 0;
      st.slamming = false;
      if (!firstJump && G.M17Arsenal && G.M17Arsenal.onPlayerDoubleJump) {
        G.M17Arsenal.onPlayerDoubleJump();
      }
      pushAfterimage(player.x, st.anchorY, z, firstJump ? '#4CE8FF' : '#9BEEFF');
      if (G.SFX) G.SFX.play('jump', { pitch: firstJump ? 1.0 : 1.24 });
      if (G.JuiceVFX && G.JuiceVFX.spawnJumpFx) G.JuiceVFX.spawnJumpFx(player.x, st.anchorY, z, false);
      return true;
    }
    // Q5=A：0.12s 预输入缓冲（落地前 0.12s 按下 Space 不吞键）
    if (holdingDown) st.slamBufferTimer = 0.12;
    else st.jumpBufferTimer = 0.12;
    return false;
  }

  function clearBulletPoolSafe(bullets, idx) {
    var b = bullets[idx];
    if (!b) return;
    if (b.dead !== undefined) {
      b.dead = true;
      if (b.life !== undefined) b.life = 0;
    } else if (b.active !== undefined) {
      b.active = false;
      if (b.life !== undefined) b.life = 0;
    } else {
      bullets.splice(idx, 1);
    }
  }

  function triggerDownSlamImpact(player, enemies, enemyBullets) {
    var i, b, e;
    st.slamShockTimer = 0.28;
    st.slamShockX = player.x;
    st.slamShockY = st.anchorY;
    if (enemyBullets) {
      for (i = enemyBullets.length - 1; i >= 0; i--) {
        b = enemyBullets[i];
        if (!b || b.dead || b.active === false || b.isPlayer) continue;
        if (Math.abs(b.x - player.x) <= 170 && (b.z || 0) <= 75) {
          clearBulletPoolSafe(enemyBullets, i);
        }
      }
    }
    if (enemies) {
      for (i = 0; i < enemies.length; i++) {
        e = enemies[i];
        if (!e || e.dead || e.hp <= 0) continue;
        if (Math.abs(e.x - player.x) <= 170 && (e.z || 0) <= 65) {
          e.stunTimer = Math.max(e.stunTimer || 0, 0.85);
          e.voidStunTimer = Math.max(e.voidStunTimer || 0, 0.85);
          if (e.takeDamage) e.takeDamage(Math.max(18, Math.round(((player.stats && player.stats.damage) || 24) * 1.2)), 0, null, false, true);
        }
      }
    }
    if (G.triggerHitstop) G.triggerHitstop(0.05);
    else if (G.game && G.game.addHitstop) G.game.addHitstop(0.05);
    if (G.game && G.game.addShake) G.game.addShake(8);
    if (G.JuiceVFX && G.JuiceVFX.spawnSlamFx) G.JuiceVFX.spawnSlamFx(player.x, st.anchorY);
    if (G.SFX && G.SFX.play) G.SFX.play('downSlam');
  }

  function update(dt, player, enemies, enemyBullets) {
    var i, p, prevZ, s, a, e, landed, diff, step;
    var rawDt = Math.min(0.05, dt || 0);
    st.clock += rawDt;

    if (st.pitch !== st.pitchTarget) {
      diff = st.pitchTarget - st.pitch;
      step = PITCH_SPEED * rawDt;
      st.pitch = (Math.abs(diff) <= step) ? st.pitchTarget : (st.pitch + (diff > 0 ? step : -step));
    }
    if (st.shatterGraceTimer > 0) st.shatterGraceTimer = Math.max(0, st.shatterGraceTimer - rawDt);
    if (st.dropThruTimer > 0) st.dropThruTimer = Math.max(0, st.dropThruTimer - rawDt);
    if (st.slamShockTimer > 0) st.slamShockTimer = Math.max(0, st.slamShockTimer - rawDt);
    if (st.backstabReady > 0) st.backstabReady = Math.max(0, st.backstabReady - rawDt);
    if (st.jumpBufferTimer > 0) st.jumpBufferTimer = Math.max(0, st.jumpBufferTimer - rawDt);
    if (st.slamBufferTimer > 0) st.slamBufferTimer = Math.max(0, st.slamBufferTimer - rawDt);

    if (st.domainPhase === 'FLASH') {
      st.domainTimer -= rawDt;
      if (st.domainTimer <= 0) { st.domainPhase = 'EXPAND'; st.domainTimer = 0.27; }
    } else if (st.domainPhase === 'EXPAND') {
      st.domainTimer -= rawDt;
      st.domainRadius += 3400 * rawDt;
      if (st.domainTimer <= 0) { st.domainPhase = 'ACTIVE'; }
    } else if (st.domainPhase === 'SHATTER') {
      st.domainTimer -= rawDt;
      if (st.domainTimer <= 0) { st.domainPhase = 'NONE'; }
    }

    for (i = 0; i < MAX_SHARDS; i++) {
      s = st.shards[i];
      if (s.life > 0) {
        s.life -= rawDt;
        s.x += s.vx * rawDt; s.y += s.vy * rawDt;
        s.vy += 420 * rawDt; s.rot += s.vrot * rawDt;
      }
    }
    for (i = 0; i < MAX_AFTERIMAGES; i++) {
      a = st.afterimages[i];
      if (a.life > 0) a.life -= rawDt;
    }

    if (player && st.mode === '2D') {
      player.y = st.anchorY; // 严锁横版深度，杜绝 W/S 偷改导致回 3D 瞬移卡墙
      prevZ = player.z || 0;
      // 哨兵专属：长按跳跃滞空飞行（最多 1.0s）+ 空中冲刺滞空 + 顶点滞空
      var sentryFly2D = !!(player.heroId === 'sentry' && prevZ > 2 && !st.slamming && G.isJumpHeld && G.isJumpHeld() && (player.sentryFlyFuel || 0) > 0);
      if (player.heroId === 'sentry') player.sentryFlying = sentryFly2D;
      var airDashing = (player.dashTimer || 0) > 0 && prevZ > 0 && !st.slamming;
      if (sentryFly2D) {
        player.sentryFlyFuel = Math.max(0, (player.sentryFlyFuel || 0) - rawDt);
        player.vz = Math.min(120, Math.max(55, (player.vz || 0) + 460 * rawDt));
      } else {
        var gravMult = airDashing ? 0.06 : ((!st.slamming && prevZ > 6 && Math.abs(player.vz || 0) < 82) ? 0.52 : 1.0);
        if (airDashing && (player.vz || 0) < 0) player.vz = 0;
        player.vz = (player.vz || 0) - GRAVITY * gravMult * rawDt;
      }
      player.z = Math.min(260, prevZ + player.vz * rawDt);
      landed = false;

      if (player.vz <= 40 && !st.slamming && st.dropThruTimer <= 0) {
        for (i = 0; i < st.platformCount; i++) {
          p = st.platforms[i];
          if (!p.active) continue;
          if (p.ref && (p.ref.dead || p.ref.destroyed || (p.ref.hp !== undefined && p.ref.hp <= 0))) {
            p.active = false;
            p.ref = null;
            continue;
          }
          if (player.x >= p.x - 10 && player.x <= p.x + p.w + 10) {
            var pzAt = getPlatformZAt(p, player.x);
            var snapTol = (p.kind === 'ramp') ? 18 : 3;
            if (prevZ >= pzAt - snapTol && player.z <= pzAt + (p.kind === 'ramp' ? 12 : 2)) {
              player.z = pzAt; player.vz = 0; landed = true;
              break;
            }
          }
        }
      }
      if (player.z <= 0) {
        player.z = 0; player.vz = 0; landed = true;
      }
      if (landed) {
        st.jumpsLeft = 2;
        st.coyoteTimer = 0.10;
        if (prevZ > 8 && !st.slamming) {
          player.squashX = 1.24;
          player.squashY = 0.78;
          if (G.JuiceVFX && G.JuiceVFX.spawnJumpFx) G.JuiceVFX.spawnJumpFx(player.x, st.anchorY, player.z, true);
        }
        if (st.slamming) {
          st.slamming = false;
          st.jumpBufferTimer = 0;
          triggerDownSlamImpact(player, enemies, enemyBullets);
        } else if (st.jumpBufferTimer > 0) {
          // 消费 0.12s 输入缓冲（下砸落地帧绝不误触发弹跳）
          st.jumpBufferTimer = 0;
          trigger2DAction(player, false);
        }
      } else if (st.coyoteTimer > 0) {
        st.coyoteTimer -= rawDt;
      }

      if (enemies) {
        for (i = 0; i < enemies.length; i++) {
          e = enemies[i];
          if (!e || e.dead || e.hp <= 0) continue;
          if (!e._in2DLane && Math.abs(e.x - player.x) <= 760 && Math.abs(e.y - st.anchorY) <= 460) {
            enrollEnemyInto2D(e, player, i);
          }
          if (e._in2DLane) {
            if ((e._unfoldTimer || 0) > 0) {
              e._unfoldTimer = Math.max(0, e._unfoldTimer - rawDt);
              if (e._unfoldTargetX !== undefined) {
                e.x += (e._unfoldTargetX - e.x) * Math.min(1, rawDt * 18);
              }
              e.y += (st.anchorY - e.y) * Math.min(1, rawDt * 14);
              continue;
            }
            e.y += (st.anchorY - e.y) * Math.min(1, rawDt * 8);
            // Q2=A：近战怪垂直蓄力扑跃与滞空下劈（彻底消灭高台无脑白嫖）
            if (!isPaperFrozen(e) && !e.isBoss && !e.isUnkillableMirror && e.type !== 'ranged') {
              if (e._leapCd > 0) e._leapCd = Math.max(0, e._leapCd - rawDt);
              if (e._leapTelegraph > 0) {
                e._leapTelegraph -= rawDt;
                e.squashX = 1.28; e.squashY = 0.72;
                if (e._leapTelegraph <= 0) {
                  e.vz = 540;
                  e._leapVx = Math.max(-340, Math.min(340, (player.x - e.x) * 1.45));
                  e._airCleaving = true;
                  e._leapCd = 2.4;
                }
              } else if ((e.z || 0) <= 2 && (player.z || 0) > 38 && (e._leapCd || 0) <= 0 && Math.abs(player.x - e.x) <= 340) {
                e._leapTelegraph = 0.40;
              }
            }
            if ((e.z || 0) > 0 || (e.vz || 0) > 0) {
              e.vz = (e.vz || 0) - GRAVITY * 0.92 * rawDt;
              e.z = (e.z || 0) + e.vz * rawDt;
              if (e._leapVx) e.x += e._leapVx * rawDt;
              if (e.z <= 0) {
                e.z = 0; e.vz = 0; e._leapVx = 0; e._airCleaving = false;
              }
            }
          }
        }
      }
    }
  }

  function draw2DBackdrop(ctx, camX, viewW, viewH) {
    if (st.pitch >= 0.96) return;
    var alpha = Math.max(0, Math.min(1, (1.0 - st.pitch) * 1.15));
    if (G.M17Visuals && G.M17Visuals.drawSpiderVerseBackdrop) {
      G.M17Visuals.drawSpiderVerseBackdrop(ctx, camX, viewW, viewH, alpha, st.clock);
      return;
    }
    var horizonY = viewH * 0.54;
    var px = (camX || 0) * 0.16;
    var i, x;

    ctx.save();
    ctx.globalAlpha = alpha;
    // 远景冷暗地牢天幕（符合 ART_BIBLE 低明度护眼预算）
    ctx.fillStyle = '#090d16';
    ctx.fillRect(0, 0, viewW, horizonY);
    ctx.fillStyle = '#0e1422';
    ctx.fillRect(0, horizonY, viewW, viewH - horizonY);

    // 远景暗岩遗迹立柱（视差 0.16x）
    var step = 180;
    var startX = -((px % step) + step) % step;
    ctx.fillStyle = '#141c2c';
    ctx.strokeStyle = '#0A0D12';
    ctx.lineWidth = 2;
    for (x = startX - step; x < viewW + step; x += step) {
      ctx.fillRect(x, 0, 38, horizonY + 8);
      ctx.strokeRect(x, 0, 38, horizonY + 8);
      ctx.fillStyle = '#1b263b';
      ctx.fillRect(x + 6, 12, 8, horizonY - 24);
      ctx.fillStyle = '#141c2c';
    }
    // 悬垂工业铁链
    ctx.strokeStyle = '#26344d';
    ctx.lineWidth = 2;
    for (i = 0; i < 6; i++) {
      var cx = (((i * 250 - px * 1.6) % (viewW + 240)) + (viewW + 240)) % (viewW + 240) - 120;
      ctx.beginPath();
      ctx.moveTo(cx, 0);
      ctx.lineTo(cx, 66 + (i % 3) * 28);
      ctx.stroke();
    }
    // 霓虹青地平分割线
    ctx.fillStyle = 'rgba(76, 232, 255, 0.22)';
    ctx.fillRect(0, horizonY - 1, viewW, 2);
    ctx.restore();
  }

  function drawPaperCard(ctx, vx, vy, radius, seed, isBullet) {
    if (G.M17Visuals && G.M17Visuals.drawOrigamiPaperCard) {
      G.M17Visuals.drawOrigamiPaperCard(ctx, vx, vy, radius, seed, isBullet, st.clock, st.domainIsBoss);
      return;
    }
    var floatY = Math.sin(st.clock * 2.4 + seed * 1.7) * 3.5;
    var tilt = Math.sin(seed * 3.1) * 0.28;
    var w = isBullet ? Math.max(10, radius * 2.2) : Math.max(22, radius * 1.7);
    var h = isBullet ? Math.max(14, radius * 2.8) : Math.max(30, radius * 2.2);

    ctx.save();
    ctx.translate(vx, vy + floatY);
    ctx.rotate(tilt);
    ctx.transform(1, 0.14, -0.22, 0.76, 0, 0);

    ctx.fillStyle = st.domainIsBoss ? '#ECE2E2' : '#EAE6DD';
    ctx.strokeStyle = '#0A0D12';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-w * 0.5, -h * 0.5);
    ctx.lineTo(w * 0.5 - 5, -h * 0.5);
    ctx.lineTo(w * 0.5, -h * 0.5 + 5);
    ctx.lineTo(w * 0.5, h * 0.5);
    ctx.lineTo(-w * 0.5, h * 0.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = 'rgba(10,13,18,0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(w * 0.5 - 5, -h * 0.5);
    ctx.lineTo(w * 0.5 - 5, -h * 0.5 + 5);
    ctx.lineTo(w * 0.5, -h * 0.5 + 5);
    ctx.moveTo(-w * 0.42, h * 0.38);
    ctx.lineTo(w * 0.38, -h * 0.34);
    ctx.stroke();

    ctx.fillStyle = '#14171F';
    ctx.beginPath();
    if (isBullet) {
      ctx.arc(0, 0, Math.max(2.5, radius * 0.45), 0, Math.PI * 2);
    } else {
      ctx.ellipse(0, 1, w * 0.24, h * 0.28, 0, 0, Math.PI * 2);
    }
    ctx.fill();
    ctx.restore();
  }

  function drawDomainScreenOverlay(ctx, viewW, viewH) {
    // Q3=A：切屏 0.03s 白闪剪影
    if (st.switchFlashTimer > 0) {
      ctx.save();
      ctx.globalAlpha = Math.min(0.45, (st.switchFlashTimer / 0.035) * 0.42);
      ctx.fillStyle = '#F4F1EA';
      ctx.fillRect(0, 0, viewW, viewH);
      ctx.restore();
    }
    // 1D 弹反/终结全屏「拉链剖开白幕」瞬间闪现暗黑旧世界（退出 1D 瞬间也会在主画面完成收尾）
    if (G.Scene && G.Scene.draw1DSplitOverlay) {
      G.Scene.draw1DSplitOverlay(ctx, viewW, viewH);
    }
    if (st.domainPhase === 'NONE') return;
    var i, ln, cx = viewW * 0.5, cy = viewH * 0.5;
    var maxR = Math.sqrt(cx * cx + cy * cy) + 40;
    var accent = st.domainIsBoss ? '#FF2A4B' : '#7A3CFF';
    var gold = st.domainIsBoss ? '#FF8A65' : '#FFD166';

    ctx.save();
    if (st.domainPhase === 'FLASH') {
      ctx.fillStyle = (st.domainTimer > 0.04) ? '#F4F1EA' : '#0A0D12';
      ctx.fillRect(0, 0, viewW, viewH);
      ctx.strokeStyle = (st.domainTimer > 0.04) ? '#0A0D12' : accent;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(cx, cy, 88, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeRect(cx - 62, cy - 62, 124, 124);
    } else if (st.domainPhase === 'EXPAND' || st.domainPhase === 'ACTIVE') {
      ctx.strokeStyle = 'rgba(244, 241, 234, 0.20)';
      for (i = 0; i < MAX_SPEEDLINES; i++) {
        ln = st.speedLines[i];
        var r0 = maxR * (0.64 + ln.inner * 0.4);
        ctx.lineWidth = ln.thick;
        ctx.beginPath();
        ctx.moveTo(cx + ln.cos * r0, cy + ln.sin * r0);
        ctx.lineTo(cx + ln.cos * maxR, cy + ln.sin * maxR);
        ctx.stroke();
      }
      var bx = 16, by = Math.max(216, Math.min(viewH - 295, Math.round(viewH * 0.37)));
      ctx.fillStyle = '#0A0D12';
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2.5;
      ctx.fillRect(bx, by, 38, 214);
      ctx.strokeRect(bx, by, 38, 214);
      ctx.fillStyle = gold;
      ctx.font = 'bold 16px sans-serif';
      ctx.textAlign = 'center';
      var title = st.domainIsBoss ? '领域展开·猩红裁决' : '领域展开·纸界一维';
      for (i = 0; i < title.length; i++) {
        ctx.fillText(title.charAt(i), bx + 19, by + 25 + i * 21);
      }
    }
    ctx.restore();
  }

  function drawWorldExtras(ctx, camX) {
    var i, p, s, a, cx = camX || 0;
    ctx.save();
    if (st.pitch < 0.85) {
      ctx.globalAlpha = 1.0 - st.pitch;
      if (G.Scene && G.Scene.draw2DGroundCut) {
        G.Scene.draw2DGroundCut(ctx, cx, st.anchorY);
      } else {
        ctx.fillStyle = '#141a26';
        ctx.fillRect(cx - 2000, st.anchorY + 14, 4000, 12);
      }
      // 统一暗渊玻璃渐变 + 奇异博士魔法镜中世界（与上下坍缩幕无缝同色闭合）
      if (G.Scene && G.Scene.drawMirrorDimension2D) {
        G.Scene.drawMirrorDimension2D(ctx, cx, st.anchorY);
      }
      for (i = 0; i < st.platformCount; i++) {
        p = st.platforms[i];
        if (!p.active) continue;
        var yL = st.anchorY - (p.zLeft !== undefined ? p.zLeft : p.z);
        var yR = st.anchorY - (p.zRight !== undefined ? p.zRight : p.z);
        // A+B：2.5D 立体悬浮白玉/曜石平台（45°软投影 + 厚度切面 + 漫画硬墨 + 金缮边饰）
        ctx.fillStyle = 'rgba(10, 13, 18, 0.18)';
        ctx.beginPath();
        ctx.moveTo(p.x + 6, yL + 16); ctx.lineTo(p.x + p.w + 6, yR + 16);
        ctx.lineTo(p.x + p.w + 6, yR + 23); ctx.lineTo(p.x + 6, yL + 23);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = p.kind === 'bunker' ? '#161f32' : (p.kind === 'ramp' ? '#1f2d45' : '#f1f5f9');
        ctx.strokeStyle = '#070a12';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(p.x, yL); ctx.lineTo(p.x + p.w, yR);
        ctx.lineTo(p.x + p.w, yR + 14); ctx.lineTo(p.x, yL + 14);
        ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.fillStyle = p.kind === 'bunker' ? '#0c1220' : (p.kind === 'ramp' ? '#131d2e' : '#cbd5e1');
        ctx.beginPath();
        ctx.moveTo(p.x + 2, yL + 7); ctx.lineTo(p.x + p.w - 2, yR + 7);
        ctx.lineTo(p.x + p.w - 2, yR + 13); ctx.lineTo(p.x + 2, yL + 13);
        ctx.closePath(); ctx.fill();
        ctx.strokeStyle = p.kind === 'bunker' ? '#f5c242' : (p.kind === 'ramp' ? '#38bdf8' : '#d4a244');
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.moveTo(p.x + 2, yL + 1.5); ctx.lineTo(p.x + p.w - 2, yR + 1.5);
        ctx.stroke();
        if (p.kind === 'bunker') {
          ctx.fillStyle = '#0f172a'; ctx.strokeStyle = '#070a12'; ctx.lineWidth = 2.2;
          ctx.fillRect(p.x + 4, yL - 12, 16, 12); ctx.strokeRect(p.x + 4, yL - 12, 16, 12);
          ctx.fillRect(p.x + p.w - 20, yR - 12, 16, 12); ctx.strokeRect(p.x + p.w - 20, yR - 12, 16, 12);
          ctx.fillStyle = '#f5c242';
          ctx.fillRect(p.x + 6, yL - 10, 12, 2.5); ctx.fillRect(p.x + p.w - 18, yR - 10, 12, 2.5);
        }
      }
    }
    for (i = 0; i < MAX_AFTERIMAGES; i++) {
      a = st.afterimages[i];
      if (a.life <= 0) continue;
      ctx.save();
      ctx.globalAlpha = Math.max(0, a.life / a.maxLife) * 0.55;
      ctx.fillStyle = a.color;
      ctx.strokeStyle = '#0A0D12';
      ctx.lineWidth = 1.6;
      var ay = st.anchorY + (a.y - st.anchorY) * st.pitch - a.z * (1.0 - st.pitch * 0.15);
      ctx.beginPath();
      ctx.moveTo(a.x, ay - 16);
      ctx.lineTo(a.x + 12, ay);
      ctx.lineTo(a.x, ay + 16);
      ctx.lineTo(a.x - 12, ay);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    if (st.switchGraceTimer > 0 && G.game && G.game.player) {
      var gp = G.game.player;
      var gVis = worldToVisual(gp.x, gp.y, gp.z || 0, st.tmpPt);
      var gRatio = Math.min(1, st.switchGraceTimer / 0.55);
      ctx.save();
      ctx.globalAlpha = 0.32 + gRatio * 0.45;
      ctx.strokeStyle = '#4CE8FF';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(gVis.x, gVis.y, (gp.radius || 16) + 9 + (1 - gRatio) * 8, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    if (st.slamShockTimer > 0) {
      var t = 1.0 - st.slamShockTimer / 0.28;
      ctx.globalAlpha = 1.0 - t;
      ctx.strokeStyle = '#FFD166';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.ellipse(st.slamShockX, st.slamShockY, 30 + t * 140, 10 + t * 24, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    for (i = 0; i < MAX_SHARDS; i++) {
      s = st.shards[i];
      if (s.life <= 0) continue;
      ctx.save();
      ctx.globalAlpha = Math.max(0, s.life / s.maxLife);
      ctx.translate(s.x, s.y);
      ctx.rotate(s.rot);
      ctx.fillStyle = s.crimson ? '#ECE2E2' : '#EAE6DD';
      ctx.strokeStyle = '#0A0D12';
      ctx.lineWidth = 1.5;
      ctx.fillRect(-s.w * 0.5, -s.h * 0.5, s.w, s.h);
      ctx.strokeRect(-s.w * 0.5, -s.h * 0.5, s.w, s.h);
      ctx.restore();
    }
    ctx.restore();
  }

  function reanchor2D(player, walls, enemies) {
    if (st.mode !== '2D' || !player) return;
    st.anchorY = player.y;
    player.z = 0;
    player.vz = 0;
    st.jumpsLeft = 2;
    st.slamming = false;
    st.dropThruTimer = 0;
    build2DPlatforms(player, walls);
    captureEnemiesFor2D(player, enemies);
  }

  function tickUnscaled(rawDt) {
    var rdt = Math.min(0.05, rawDt || 0);
    if (st.switchSlowTimer > 0) st.switchSlowTimer = Math.max(0, st.switchSlowTimer - rdt);
    if (st.switchFlashTimer > 0) st.switchFlashTimer = Math.max(0, st.switchFlashTimer - rdt);
    if (st.switchGraceTimer > 0) st.switchGraceTimer = Math.max(0, st.switchGraceTimer - rdt);
    if (st.switchGraceCd > 0) st.switchGraceCd = Math.max(0, st.switchGraceCd - rdt);
    if (st.switchZoomOvershoot > 0.001) st.switchZoomOvershoot *= Math.exp(-16 * rdt);
    else st.switchZoomOvershoot = 0;
  }

  G.DimCinema = {
    st: st,
    resetRun: resetRun,
    setMode: setMode,
    reanchor2D: reanchor2D,
    tickUnscaled: tickUnscaled,
    startDomainExpansion: startDomainExpansion,
    endDomainExpansion: endDomainExpansion,
    isPaperFrozen: isPaperFrozen,
    isIn2DMode: isIn2DMode,
    isEnemyIn2DPlane: isEnemyIn2DPlane,
    isPointIn2DLane: isPointIn2DLane,
    getSupportZAt: getSupportZAt,
    canBypassSolidIn2D: canBypassSolidIn2D,
    hasShatterGrace: function () { return st.shatterGraceTimer > 0; },
    hasSwitchGrace: function () { return st.switchGraceTimer > 0; },
    armBackstab: armBackstab,
    consumeBackstab: consumeBackstab,
    isBackstabReady: function () { return st.backstabReady > 0; },
    triggerDropThru: triggerDropThru,
    onJumpRelease: onJumpRelease,
    worldToVisual: worldToVisual,
    computeAim: computeAim,
    trigger2DAction: trigger2DAction,
    pushAfterimage: pushAfterimage,
    update: update,
    draw2DBackdrop: draw2DBackdrop,
    drawPaperCard: drawPaperCard,
    drawDomainScreenOverlay: drawDomainScreenOverlay,
    drawWorldExtras: drawWorldExtras,
    getHighGroundMult: getHighGroundMult,
    getTimeScale: function () { return st.switchSlowTimer > 0 ? 0.25 : 1.0; },
    getZoomOvershoot: function () { return st.switchZoomOvershoot || 0; },
    getPoolStats: function () {
      return {
        platformLen: st.platforms.length,
        shardLen: st.shards.length,
        speedLineLen: st.speedLines.length,
        afterimageLen: st.afterimages.length
      };
    }
  };
})(window.G || (window.G = {}));
