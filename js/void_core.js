/* js/void_core.js — M17 哨兵·虚无（降维[V/RMB] + 原地蓄力扇形死光[Q，剥除开镜，4°→30°] + 100%侵蚀无敌追猎化身·每关清零） */
(function () {
  'use strict';
  var G = (window.G = window.G || {});
  var U = G.Util;
  var INK = '#070a12';

  var FLATTEN_CD = 13.0;
  var CONE_CD = 16.0;
  var MIN_CONE_DEG = 4;
  var MAX_CONE_DEG = 30;
  var FULL_CHARGE_SEC = 1.35;
  var MAX_HOLD_SEC = 2.40;
  var SHADOW_CAP = 60;
  var LASER_LEN = 1600;

  var _vPt = { x: 0, y: 0 }, _vPt2 = { x: 0, y: 0 };
  var st = {
    erosion: 0,
    flattenCd: 0,
    snipeCd: 0,
    chargeActive: false,
    chargeTime: 0,
    chargeAngle: 0,
    invertPulseTimer: 0,
    shadows: [],
    flattenFx: [],
    coneFx: [],
    ringFx: [],
    mirror: null,
    mirrorFireCd: 1.35,
    snipeFxTimer: 0
  };

  function normAngle(a) { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; }
  function isActive() { var p = G.player || (G.game && G.game.player); return !!(p && (p.heroId === 'sentry' || p.hasVoidWeapon)); }
  function isScopeActive() { return false; } // M17 Q6=C 定制：彻底剥除开镜
  function isVoidCharging() { return !!(isActive() && st.chargeActive && G.state === 'PLAYING'); }
  function getChargeFrac() { return U.clamp(st.chargeTime / FULL_CHARGE_SEC, 0, 1); }
  function getChargeConeDeg() {
    return MIN_CONE_DEG + (MAX_CONE_DEG - MIN_CONE_DEG) * getChargeFrac();
  }
  function getErosion() { return isActive() ? st.erosion : 0; }
  function isHighErosion() { return isActive() && st.erosion >= 60; }
  function isFullErosion() { return isActive() && st.erosion >= 100; }
  function getDamageMult() { return isFullErosion() ? 1.25 : 1.0; }
  function getShieldDelayMult() { return isActive() && st.erosion >= 30 ? 1.45 : 1.0; }

  function addErosion(delta) {
    var prev = st.erosion;
    st.erosion = U.clamp(st.erosion + delta, 0, 100);
    if (prev < 100 && st.erosion >= 100) {
      if (G.Items && G.Items.recalcStats) G.Items.recalcStats();
      if (G.game && G.game.spawnPlayerText) {
        G.game.spawnPlayerText('⚠ 虚无侵蚀 100%！全伤+25% / 无敌虚无化身降临追猎（本关不死不休）！', '#ff4d5e', 17);
      }
      if (G.SFX) G.SFX.play('bossAlert');
    } else if (prev < 60 && st.erosion >= 60) {
      if (G.game && G.game.spawnPlayerText) G.game.spawnPlayerText('虚无侵蚀 60%：降维扩至 330px / 信标必招通缉', '#c46bff', 15);
    } else if (prev < 30 && st.erosion >= 30) {
      if (G.game && G.game.spawnPlayerText) G.game.spawnPlayerText('虚无侵蚀 30%：普攻+15%黑影追伤', '#ffd24a', 15);
    }
  }

  function pushShadow(x, y, ang, r) {
    st.shadows.push({ x: x, y: y, angle: ang || 0, r: Math.max(12, r || 15) });
    while (st.shadows.length > SHADOW_CAP) st.shadows.shift();
  }

  function getShadowSlowMult(x, y) {
    for (var i = 0; i < st.shadows.length; i++) {
      var sh = st.shadows[i], dx = x - sh.x, dy = y - sh.y, rad = sh.r + 14;
      if (dx * dx + dy * dy <= rad * rad) return 0.8;
    }
    return 1.0;
  }

  function instantKillEnemy(e, ang, eraseLoot) {
    var enemies = G.game && G.game.enemies;
    if (!e || e.dead || e.hp <= 0 || e.isUnkillableMirror || !enemies || enemies.indexOf(e) === -1) return;
    if (eraseLoot && !e.isBoss && !e.isRaider && !e.isVoidMirror) {
      e._voidErased = true;
    }
    st.flattenFx.push({ x: e.x, y: e.y, r: e.radius || 15, angle: ang || 0, timer: 0.12, max: 0.12 });
    e.takeDamage(Math.max(9999, e.hp + (e.shield || 0) + 999), ang || 0, null, false, false);
    if (e.dead) { var rm = enemies.indexOf(e); if (rm !== -1) enemies.splice(rm, 1); }
  }

  function dimensionStripTarget(t, ang, dmgOverride, isBossCap) {
    if (!t || t.dead || t.hp <= 0 || t.isUnkillableMirror) return;
    t.shield = 0;
    var rawDmg = dmgOverride != null ? dmgOverride : Math.max(90, Math.ceil(t.hp * 0.16));
    if (isBossCap && t.maxHp > 0) rawDmg = Math.min(rawDmg, Math.floor(t.maxHp * 0.18));
    t.voidStunTimer = 1.0;
    t.takeDamage(rawDmg, ang || 0, null, false, true);
  }

  function clearMirrorsFromEnemies() {
    if (G.game && G.game.enemies) {
      for (var i = G.game.enemies.length - 1; i >= 0; i--) {
        if (G.game.enemies[i] && G.game.enemies[i].isVoidMirror) G.game.enemies.splice(i, 1);
      }
    }
    st.mirror = null;
  }

  // 100% 侵蚀降临的无敌虚无化身（无血条，免疫一切伤害，本关一直追杀，下一关清零！）
  function spawnMirror() {
    if (!G.game || !G.game.player || !G.Enemy) return;
    var p = G.game.player, w = G.CFG.world;
    var sx = U.clamp(p.x + 480, 180, w.width - 180), sy = U.clamp(p.y, 180, w.height - 180);
    if (G.DimCinema && G.DimCinema.isIn2DMode && G.DimCinema.isIn2DMode()) {
      var mSide = Math.random() < 0.5 ? 1 : -1;
      var tx2 = p.x + mSide * 440;
      if (tx2 < 180 || tx2 > w.width - 180) tx2 = p.x - mSide * 440;
      sx = U.clamp(tx2, 180, w.width - 180);
      sy = U.clamp(G.DimCinema.st.anchorY, 180, w.height - 180);
    } else {
      for (var i = 0; i < 20; i++) {
        var ang = Math.random() * Math.PI * 2, dist = U.rand(400, 580);
        var tx = U.clamp(p.x + Math.cos(ang) * dist, 180, w.width - 180);
        var ty = U.clamp(p.y + Math.sin(ang) * dist, 180, w.height - 180);
        if (U.dist(tx, ty, p.x, p.y) >= 340) { sx = tx; sy = ty; break; }
      }
    }
    var wave = G.game.wave || 1, en = new G.Enemy(sx, sy, 'ranged', wave);
    var dCfg = G.getDifficultyCfg ? G.getDifficultyCfg() : { enemyHpMult: 1, enemyDmgMult: 1 };
    en.isVoidMirror = true;
    en.isUnkillableMirror = true;
    en.isBoss = false; en.isElite = false; en.isRaider = false; en.isBounty = false;
    en.radius = 21;
    en.maxHp = 9999999; en.hp = 9999999;
    en.maxShield = 0; en.shield = 0;
    en.speed = 232;
    en.knockbackResist = 1.0;
    en.voidStunTimer = 0;
    en.contactDamage = Math.round(24 * (1 + (wave - 1) * 0.10) * (dCfg.enemyDmgMult || 1));
    en.bulletDamage = Math.round(16 * (1 + (wave - 1) * 0.10) * (dCfg.enemyDmgMult || 1));
    en._immuneTxtCd = 0;
    // 无血条无敌覆写：免疫任何伤害与击杀，持续追猎玩家
    en.takeDamage = function () {
      this.hitFlash = 0.08;
      if ((this._immuneTxtCd || 0) <= 0 && G.game && G.game.spawnText) {
        this._immuneTxtCd = 1.2;
        G.game.spawnText(this.x, this.y - 26, '无敌追猎', '#ff4d5e', 13);
      }
      return false;
    };
    st.mirror = en;
    st.mirrorFireCd = 1.35;
    G.game.enemies.push(en);
    G.game.spawnParticles(sx, sy, '#ffd24a', 20, 280);
    if (G.game.spawnPlayerText) G.game.spawnPlayerText('⚠ 虚无化身降临！无血条无敌追猎（下潜/撤离清零）', '#ff4d5e', 16);
  }

  function updateMirror(dt) {
    if (!isFullErosion()) return;
    if (st.mirror && (!G.game.enemies || G.game.enemies.indexOf(st.mirror) === -1)) {
      st.mirror = null;
    }
    if (!st.mirror) {
      spawnMirror();
      return;
    }
    var m = st.mirror, p = G.game && G.game.player;
    if (!p) return;
    m.dead = false;
    m.hp = m.maxHp;
    if (m.hitFlash > 0) m.hitFlash = Math.max(0, m.hitFlash - dt);
    if (m._immuneTxtCd > 0) m._immuneTxtCd = Math.max(0, m._immuneTxtCd - dt);
    m.animTime += dt;
    var sq = 1 - Math.exp(-14 * dt);
    m.squashX += (1 - m.squashX) * sq; m.squashY += (1 - m.squashY) * sq;

    var in2D = !!(G.DimCinema && G.DimCinema.isIn2DMode && G.DimCinema.isIn2DMode());
    if (in2D && (m._unfoldTimer || 0) > 0) return;
    var dx = p.x - m.x, dy = in2D ? 0 : (p.y - m.y);
    var dist = Math.hypot(dx, dy) || 1;
    var ang = Math.atan2(dy, dx);
    m.facingAngle = ang;
    var spd = m.speed;
    // 无情持续压迫追杀（绝不退缩逃跑）
    var mx = (dx / dist) * spd;
    var my = in2D ? 0 : ((dy / dist) * spd);
    var w = G.CFG.world;
    m.x = U.clamp(m.x + mx * dt, m.radius + 10, w.width - m.radius - 10);
    if (in2D) {
      m.y = G.DimCinema.st.anchorY;
      var targetZ = p.z || 0;
      m.z = (m.z || 0) + (targetZ - (m.z || 0)) * Math.min(1, dt * 4.5);
    } else {
      m.y = U.clamp(m.y + my * dt, m.radius + 10, w.height - m.radius - 10);
      m.z = 0;
    }
    st.mirrorFireCd -= dt;
    if (st.mirrorFireCd <= 0 && dist < 720 && !(G.DimCinema && G.DimCinema.isPaperFrozen && G.DimCinema.isPaperFrozen(m))) {
      st.mirrorFireCd = 1.45;
      var bul = new G.Bullet(m.x + Math.cos(ang) * 20, m.y + Math.sin(ang) * 20, ang, 480, m.bulletDamage, 6.2, 2.2, false, 0);
      bul.fromVoidMirror = true;
      if (in2D) {
        bul.is2DBullet = true;
        bul.z = (m.z || 0) + 12;
        var dz = ((p.z || 0) + 12) - bul.z;
        var d2 = Math.hypot(p.x - m.x, dz) || 1;
        bul.vx = ((p.x - m.x) / d2) * 480;
        bul.vy = 0;
        bul.vz = (dz / d2) * 480;
      }
      G.game.bullets.push(bul);
      if (G.SFX) G.SFX.play('raiderShoot');
    }
  }

  function tryFlatten() {
    if (G.DimWar && G.DimWar.isIn1D && G.DimWar.isIn1D()) return false;
    if (!isActive() || G.state !== 'PLAYING' || st.chargeActive || st.flattenCd > 0) return false;
    var p = G.game && G.game.player; if (!p) return false;
    var rad = st.erosion >= 60 ? 330 : 240;
    st.flattenCd = FLATTEN_CD; st.invertPulseTimer = 0.14; addErosion(18);
    var shDelayBase = (G.CFG && G.CFG.shield && G.CFG.shield.regenDelay) || 4.0;
    if (p.shield > 0) {
      var shCost = Math.ceil(p.shield * 0.30);
      p.shield = Math.max(0, p.shield - shCost);
      p.shieldRegenTimer = shDelayBase * getShieldDelayMult();
      if (G.game.spawnText) G.game.spawnText(p.x, p.y - 24, '-' + shCost + ' 盾', '#6bf3ff', 15);
    } else {
      var hpCost = Math.ceil(p.hp * 0.12);
      var prevHp = p.hp;
      p.hp = Math.max(1, p.hp - hpCost);
      var lostHp = Math.max(0, Math.round(prevHp - p.hp));
      if (G.game.spawnText) {
        G.game.spawnText(p.x, p.y - 24, lostHp > 0 ? ('-' + lostHp + ' 血') : '反噬(1HP)', '#ff4d67', 15);
      }
    }
    st.ringFx.push({ x: p.x, y: p.y, maxR: rad, timer: 0.34, max: 0.34 });
    if (G.SFX) G.SFX.play('voidFlatten');
    if (G.game.addShake) G.game.addShake(8);

    var hitEnemies = [], hitRaiders = [], enemies = G.game.enemies || [], raiders = (G.M3 && G.M3.raiders) || [];
    for (var i = 0; i < enemies.length; i++) {
      var e = enemies[i];
      if (e && !e.dead && e.hp > 0 && !e.isUnkillableMirror && U.dist(p.x, p.y, e.x, e.y) <= rad + (e.radius || 0)) hitEnemies.push(e);
    }
    for (var ri = 0; ri < raiders.length; ri++) {
      var r = raiders[ri];
      if (r && !r.dead && r.hp > 0 && U.dist(p.x, p.y, r.x, r.y) <= rad + (r.radius || 0)) hitRaiders.push(r);
    }
    var baseAtk = (G.stats && G.stats.damage) || p.stats.damage || 18;
    var flatDmg = Math.round(baseAtk * (st.erosion >= 60 ? 6.2 : 5.2));
    for (var ei = 0; ei < hitEnemies.length; ei++) {
      var te = hitEnemies[ei];
      if (!te || te.dead || te.hp <= 0 || G.game.enemies.indexOf(te) === -1) continue;
      var ang = Math.atan2(te.y - p.y, te.x - p.x);
      if (te.isBoss) dimensionStripTarget(te, ang, Math.min(flatDmg * 1.4, Math.ceil((te.maxHp || 1000) * 0.12)), true);
      else if (te.isElite) dimensionStripTarget(te, ang, flatDmg, false);
      else if (te.hp + (te.shield || 0) <= flatDmg) instantKillEnemy(te, ang, true);
      else dimensionStripTarget(te, ang, flatDmg, false);
    }
    for (var rj = 0; rj < hitRaiders.length; rj++) {
      var tr = hitRaiders[rj];
      if (!tr || tr.dead || tr.hp <= 0 || !G.M3 || G.M3.raiders.indexOf(tr) === -1) continue;
      dimensionStripTarget(tr, Math.atan2(tr.y - p.y, tr.x - p.x), flatDmg, false);
    }
    return true;
  }

  // M17 Q6=C 定制：剥除开镜！按住 [Q] 原地无法移动蓄力，扇形角 4°→上限 30° 持续扩张，松手轰杀！
  function startVoidCharge(aimAngle) {
    if (!isActive() || G.state !== 'PLAYING' || st.chargeActive || st.snipeCd > 0) return false;
    var p = G.game && G.game.player;
    if (!p) return false;
    st.chargeActive = true;
    st.chargeTime = 0;
    st.chargeAngle = isFinite(aimAngle) ? aimAngle : (p.aimAngle || 0);
    if (G.SFX) G.SFX.play('voidScope');
    return true;
  }

  function releaseVoidCharge() {
    if (!st.chargeActive) return false;
    var p = G.game && G.game.player;
    st.chargeActive = false;
    if (!p || G.state !== 'PLAYING') { st.chargeTime = 0; return false; }

    var deg = getChargeConeDeg();
    var halfRad = (deg * 0.5) * Math.PI / 180;
    var yaw = isFinite(p.aimAngle) ? p.aimAngle : st.chargeAngle;
    var frac = getChargeFrac();
    st.chargeTime = 0;
    st.snipeCd = CONE_CD;
    addErosion(22);
    // 平衡代价：释放虚无死光扣除 6% 最大生命（保底留 1 HP）
    var qMaxHp = (p.stats && p.stats.maxHp) || 100;
    var qCost = Math.max(1, Math.ceil(qMaxHp * 0.06));
    if (p.hp > 1) {
      p.hp = Math.max(1, p.hp - qCost);
      if (G.game.spawnText) G.game.spawnText(p.x, p.y - 24, '死光反噬 -' + qCost, '#ff4d67', 13);
    }

    var in2D = !!(G.DimCinema && G.DimCinema.isIn2DMode && G.DimCinema.isIn2DMode());
    var pv = (G.DimCinema && G.DimCinema.worldToVisual) ? G.DimCinema.worldToVisual(p.x, p.y, p.z || 0, _vPt) : { x: p.x, y: p.y };
    st.coneFx.push({
      x: pv.x, y: pv.y, wx: p.x, wy: p.y, wz: p.z || 0,
      angle: yaw, halfRad: halfRad, len: LASER_LEN,
      timer: 0.42, max: 0.42
    });
    st.snipeFxTimer = 0.28;
    if (G.game.addDirectionalShake) G.game.addDirectionalShake(Math.cos(yaw), Math.sin(yaw), 10 + frac * 6, 0.20);
    if (G.SFX) G.SFX.play('voidSnipe');

    var seen = {}, hitEnemies = [], hitRaiders = [];
    var enemies = G.game.enemies || [], raiders = (G.M3 && G.M3.raiders) || [];
    var checkInCone = function (ent) {
      var dx, dy, dist, eAng, diff;
      if (in2D) {
        dx = ent.x - p.x;
        dy = -((ent.z || 0) - (p.z || 0));
      } else {
        dx = ent.x - p.x;
        dy = ent.y - p.y;
      }
      dist = Math.hypot(dx, dy);
      if (dist > LASER_LEN + (ent.radius || 0)) return false;
      if (dist <= (ent.radius || 16) + 20) return true;
      eAng = Math.atan2(dy, dx);
      diff = Math.abs(normAngle(eAng - yaw));
      var angPad = Math.atan2((ent.radius || 16) + 8, Math.max(20, dist));
      return diff <= halfRad + angPad;
    };

    for (var i = 0; i < enemies.length; i++) {
      var e = enemies[i];
      if (e && !e.dead && e.hp > 0 && !e.isUnkillableMirror && !seen[e.uid] && checkInCone(e)) {
        seen[e.uid] = true; hitEnemies.push(e);
      }
    }
    for (var ri = 0; ri < raiders.length; ri++) {
      var r = raiders[ri];
      if (r && !r.dead && r.hp > 0 && !seen[r.uid] && checkInCone(r)) {
        seen[r.uid] = true; hitRaiders.push(r);
      }
    }

    var snipeDmg = Math.max(70, Math.round(((G.stats && G.stats.damage) || p.stats.damage || 18) * (3.5 + frac * 6.5)));
    for (var ei = 0; ei < hitEnemies.length; ei++) {
      var te = hitEnemies[ei];
      if (!te || te.dead || te.hp <= 0 || G.game.enemies.indexOf(te) === -1) continue;
      if (te.isBoss) dimensionStripTarget(te, yaw, snipeDmg, true);
      else if (te.isElite) dimensionStripTarget(te, yaw, snipeDmg, false);
      else if (frac >= 0.75 || te.hp + (te.shield || 0) <= snipeDmg) instantKillEnemy(te, yaw);
      else dimensionStripTarget(te, yaw, snipeDmg, false);
    }
    for (var rj = 0; rj < hitRaiders.length; rj++) {
      var tr = hitRaiders[rj];
      if (!tr || tr.dead || tr.hp <= 0 || !G.M3 || G.M3.raiders.indexOf(tr) === -1) continue;
      dimensionStripTarget(tr, yaw, snipeDmg, false);
    }
    if (G.game.spawnPlayerText) {
      G.game.spawnPlayerText('虚无扇形死光 · ' + Math.round(deg) + '° 释放！', '#ffd24a', 15);
    }
    return true;
  }

  function cancelScope() {
    st.chargeActive = false;
    st.chargeTime = 0;
  }

  function onBulletHit(target, hitDmg, bul) {
    if (!isActive() || st.erosion < 30 || !target || target.dead || target.isUnkillableMirror || (bul && bul.isProcBullet)) return;
    target.takeDamage(Math.max(1, Math.round(hitDmg * 0.15)), bul ? bul.angle : 0, null, false, true);
    if (G.game) G.game.spawnParticles(target.x, target.y, '#161224', 3, 120);
  }

  function update(dt) {
    if (!isActive()) return;
    if (st.flattenCd > 0) st.flattenCd = Math.max(0, st.flattenCd - dt);
    if (st.snipeCd > 0) st.snipeCd = Math.max(0, st.snipeCd - dt);
    if (st.invertPulseTimer > 0) st.invertPulseTimer = Math.max(0, st.invertPulseTimer - dt);
    if (st.snipeFxTimer > 0) st.snipeFxTimer = Math.max(0, st.snipeFxTimer - dt);
    if (st.chargeActive) {
      if (G.state !== 'PLAYING') {
        cancelScope();
      } else {
        st.chargeTime += dt;
        var p = G.game && G.game.player;
        if (p && isFinite(p.aimAngle)) st.chargeAngle = p.aimAngle;
        if (st.chargeTime >= MAX_HOLD_SEC) releaseVoidCharge();
      }
    }
    for (var i = st.flattenFx.length - 1; i >= 0; i--) {
      var fx = st.flattenFx[i]; fx.timer -= dt;
      if (fx.timer <= 0) { pushShadow(fx.x, fx.y, fx.angle, fx.r); st.flattenFx.splice(i, 1); }
    }
    for (var j = st.coneFx.length - 1; j >= 0; j--) {
      st.coneFx[j].timer -= dt;
      if (st.coneFx[j].timer <= 0) st.coneFx.splice(j, 1);
    }
    for (var k = st.ringFx.length - 1; k >= 0; k--) {
      st.ringFx[k].timer -= dt;
      if (st.ringFx[k].timer <= 0) st.ringFx.splice(k, 1);
    }
    updateMirror(dt);
  }

  // 每进入新关卡清零侵蚀度与无敌虚无化身（用户定制规则）
  function resetStage() {
    cancelScope();
    clearMirrorsFromEnemies();
    st.erosion = 0;
    st.coneFx = [];
    st.flattenFx = [];
    st.ringFx = [];
    st.shadows = [];
    st.invertPulseTimer = 0;
    st.snipeFxTimer = 0;
    if (G.Items && G.Items.recalcStats) G.Items.recalcStats();
  }

  function reset() {
    resetStage();
    st.flattenCd = 0;
    st.snipeCd = 0;
    st.mirrorFireCd = 1.35;
  }

  function onDeepDive() {
    resetStage();
  }

  function drawVoidHalo(ctx, r, t) {
    var er = st.erosion; if (er < 5) return;
    var lv = er >= 100 ? 2 : (er >= 60 ? 1 : 0), k = er / 100, i, a, rr, n = 6 + lv * 2;
    ctx.save(); ctx.lineJoin = 'miter';
    if (lv >= 1) {
      ctx.fillStyle = lv === 2 ? 'rgba(7, 10, 18, 0.42)' : 'rgba(7, 10, 18, 0.26)';
      ctx.beginPath(); ctx.arc(0, 0, r + 30 + lv * 10, 0, Math.PI * 2); ctx.fill();
    }
    ctx.rotate(t * (0.6 + lv * 0.5)); ctx.globalAlpha = 0.35 + k * 0.5;
    ctx.beginPath();
    for (i = 0; i <= n; i++) {
      a = (i / n) * Math.PI * 2; rr = r + 10 + k * 8 + (i % 2 ? 0 : 4 + lv * 3);
      if (i === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    ctx.strokeStyle = INK; ctx.lineWidth = 5 + lv * 2; ctx.stroke();
    ctx.strokeStyle = lv === 2 ? '#ff4d5e' : '#ffd24a'; ctx.lineWidth = 1.6; ctx.stroke();
    ctx.restore();
  }

  function drawSentryPlayer(ctx, p) {
    var cine = G.DimCinema;
    if (cine && cine.isIn2DMode && cine.isIn2DMode() && G.M17Visuals && G.M17Visuals.draw2DSideHero) {
      G.M17Visuals.draw2DSideHero(ctx, p, true, st.erosion);
      return;
    }
    var r = p.radius, flash = p.hitFlash > 0, breath = Math.sin((p.animTime || 0) * 3.0) * 0.03;
    var pv = (cine && cine.worldToVisual) ? cine.worldToVisual(p.x, p.y, Math.max(0, p.z || 0), _vPt) : null;
    var px = pv ? pv.x : p.x, py = pv ? pv.y : p.y;
    var gv = (cine && cine.worldToVisual) ? cine.worldToVisual(p.x, p.y, 0, _vPt2) : null;
    var gx = gv ? gv.x : p.x, gy = gv ? gv.y : p.y;
    var shSc = 1 / (1 + Math.max(0, p.z || 0) * 0.012);
    ctx.save(); ctx.translate(gx, gy);
    ctx.fillStyle = 'rgba(4, 6, 12, 0.48)'; ctx.beginPath(); ctx.ellipse(0, r * 0.72, r * 1.0 * shSc, r * 0.48 * shSc, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    ctx.save(); ctx.translate(px, py);
    if (p.shield > 0) { ctx.strokeStyle = 'rgba(78, 242, 255, 0.6)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, r + 5, 0, Math.PI * 2); ctx.stroke(); }
    if (p.dashInvuln > 0 || p.protectInvuln > 0) { ctx.strokeStyle = '#ffd24a'; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.arc(0, 0, r + 8, 0, Math.PI * 2); ctx.stroke(); }
    var at = p.animTime || 0;
    drawVoidHalo(ctx, r, at);
    ctx.scale((p.squashX || 1) + breath, (p.squashY || 1) - breath); ctx.rotate(p.aimAngle || 0);
    ctx.strokeStyle = INK; ctx.lineWidth = 2.4;
    var spd = U.clamp(Math.hypot(p.vx || 0, p.vy || 0) / 260, 0, 1), hiE = st.erosion >= 100 ? 2 : (st.erosion >= 60 ? 1 : 0);
    var fl = Math.sin(at * 7) * (3 + spd * 4 + hiE * 2), fl2 = Math.sin(at * 7 + 1.7) * (3 + spd * 5 + hiE * 2), tail = 30 + spd * 8 + hiE * 5;
    ctx.fillStyle = flash ? '#ffffff' : '#0b0814';
    ctx.beginPath(); ctx.moveTo(-4, -13); ctx.quadraticCurveTo(-18, -19 + fl2, -tail, -15 + fl); ctx.lineTo(-tail + 7, -5 + fl2 * 0.5);
    ctx.lineTo(-tail - 3, 3 + fl); ctx.lineTo(-tail + 5, 15 - fl2); ctx.quadraticCurveTo(-18, 19 - fl, -4, 13); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = flash ? '#ffffff' : '#ffd24a';
    ctx.beginPath(); ctx.moveTo(11, 0); ctx.lineTo(2, -13); ctx.lineTo(-12, -11); ctx.lineTo(-12, 11); ctx.lineTo(2, 13); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#161224'; ctx.beginPath(); ctx.moveTo(5, 0); ctx.lineTo(-2, -6); ctx.lineTo(-8, 0); ctx.lineTo(-2, 6); ctx.closePath(); ctx.fill();
    ctx.fillStyle = st.erosion >= 100 ? '#ff4d5e' : '#ffd24a'; ctx.beginPath(); ctx.arc(-2, 0, 2.8, 0, Math.PI * 2); ctx.fill();
    var rec = -(p.recoilOffset || 0);
    var goldSkin = !!(G.M17Arsenal && G.M17Arsenal.hasGoldWeaponSkin && G.M17Arsenal.hasGoldWeaponSkin());
    ctx.fillStyle = goldSkin ? '#ffd86b' : '#161224'; ctx.fillRect(6 + rec, -4.5, 19, 9); ctx.strokeRect(6 + rec, -4.5, 19, 9);
    ctx.fillStyle = goldSkin ? '#fff4b8' : '#ffd24a'; ctx.fillRect(9 + rec, -2, 15, 4);
    ctx.restore();
  }

  function drawSentryBullet(ctx, b) {
    var ang = Number.isFinite(b.angle) ? b.angle : 0;
    var cine = G.DimCinema, bx = b.x, by = b.y, bpx = b.prevX, bpy = b.prevY;
    if (cine && cine.worldToVisual && (b.is2DBullet || (cine.st && cine.st.pitch < 0.999))) {
      var v1 = cine.worldToVisual(b.x, b.y, b.z || 0, _vPt);
      var v2 = cine.worldToVisual(b.prevX, b.prevY, b.prevZ || b.z || 0, _vPt2);
      bx = v1.x; by = v1.y; bpx = v2.x; bpy = v2.y;
    }
    ctx.save(); ctx.lineCap = 'round';
    ctx.strokeStyle = '#161224'; ctx.lineWidth = 6.2;
    ctx.beginPath(); ctx.moveTo(bpx - Math.cos(ang) * 14, bpy - Math.sin(ang) * 14); ctx.lineTo(bx, by); ctx.stroke();
    ctx.strokeStyle = b.isCrit ? '#fff4a8' : '#ffd24a'; ctx.lineWidth = b.isCrit ? 4.0 : 2.8;
    ctx.beginPath(); ctx.moveTo(bpx - Math.cos(ang) * 12, bpy - Math.sin(ang) * 12); ctx.lineTo(bx, by); ctx.stroke();
    ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(bx, by, b.isCrit ? 3.5 : 2.4, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function drawGround(ctx) {
    if (!isActive() && !st.shadows.length && !st.coneFx.length) return;
    var cine = G.DimCinema;
    for (var i = 0; i < st.shadows.length; i++) {
      var sh = st.shadows[i];
      var sv = (cine && cine.worldToVisual) ? cine.worldToVisual(sh.x, sh.y, 0, _vPt) : sh;
      ctx.save(); ctx.translate(sv.x, sv.y); ctx.rotate(sh.angle);
      var sr = sh.r;
      ctx.fillStyle = 'rgba(7, 10, 18, 0.78)'; ctx.fillRect(-sr * 1.2, -3.4, sr * 2.4, 6.8);
      ctx.strokeStyle = 'rgba(150, 20, 36, 0.85)'; ctx.lineWidth = 1.6; ctx.strokeRect(-sr * 1.2, -3.4, sr * 2.4, 6.8);
      ctx.fillStyle = '#ffd24a'; ctx.fillRect(-sr * 0.15, -1, sr * 0.3, 2);
      ctx.restore();
    }
    for (var fi = 0; fi < st.flattenFx.length; fi++) {
      var fx = st.flattenFx[fi], frac = U.clamp(fx.timer / Math.max(0.01, fx.max), 0, 1), pr = fx.r * 1.7 * frac + 2;
      var fv = (cine && cine.worldToVisual) ? cine.worldToVisual(fx.x, fx.y, 0, _vPt) : fx;
      ctx.save(); ctx.translate(fv.x, fv.y); ctx.rotate(fx.angle);
      ctx.fillStyle = INK; ctx.fillRect(-fx.r * 1.4, -pr - 6, fx.r * 2.8, 6); ctx.fillRect(-fx.r * 1.4, pr, fx.r * 2.8, 6);
      ctx.fillStyle = '#ffd24a'; ctx.fillRect(-fx.r * 1.1, -pr * 0.6, fx.r * 2.2, pr * 1.2);
      ctx.restore();
    }
    for (var ri = 0; ri < st.ringFx.length; ri++) {
      var rg = st.ringFx[ri], prog = 1 - rg.timer / rg.max, rad = rg.maxR * (0.2 + prog * 0.8);
      var rv = (cine && cine.worldToVisual) ? cine.worldToVisual(rg.x, rg.y, 0, _vPt) : rg;
      ctx.save(); ctx.globalAlpha = 1 - prog;
      ctx.strokeStyle = INK; ctx.lineWidth = 8; ctx.beginPath(); ctx.arc(rv.x, rv.y, rad, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = '#ffd24a'; ctx.lineWidth = 2.6; ctx.beginPath(); ctx.arc(rv.x, rv.y, rad, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
    // 蓄力扇形实时预警（4° → 上限 30°，原地架炮）
    if (st.chargeActive && G.game && G.game.player) {
      var p = G.game.player;
      var pv = (cine && cine.worldToVisual) ? cine.worldToVisual(p.x, p.y, p.z || 0, _vPt) : { x: p.x, y: p.y };
      var deg = getChargeConeDeg();
      var halfR = (deg * 0.5) * Math.PI / 180;
      var yaw = isFinite(p.aimAngle) ? p.aimAngle : st.chargeAngle;
      var reach = 520 + getChargeFrac() * 680;
      ctx.save();
      ctx.translate(pv.x, pv.y);
      ctx.fillStyle = 'rgba(255, 210, 74, 0.16)';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, reach, yaw - halfR, yaw + halfR);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = INK; ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(0, 0); ctx.lineTo(Math.cos(yaw - halfR) * reach, Math.sin(yaw - halfR) * reach);
      ctx.moveTo(0, 0); ctx.lineTo(Math.cos(yaw + halfR) * reach, Math.sin(yaw + halfR) * reach);
      ctx.stroke();
      ctx.strokeStyle = deg >= MAX_CONE_DEG - 0.5 ? '#ff4d5e' : '#ffd24a'; ctx.lineWidth = 2;
      ctx.stroke();
      ctx.font = '800 13px sans-serif'; ctx.textAlign = 'center';
      ctx.strokeStyle = INK; ctx.lineWidth = 3.5;
      var txt = '蓄力架炮 ' + Math.round(deg) + '° / 30°（松开 Q 释放）';
      ctx.strokeText(txt, 0, -34);
      ctx.fillStyle = '#ffd24a';
      ctx.fillText(txt, 0, -34);
      ctx.restore();
    }
    // 释放后的扇形虚无死光残影
    for (var ci = 0; ci < st.coneFx.length; ci++) {
      var cf = st.coneFx[ci], a = U.clamp(cf.timer / cf.max, 0, 1);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.translate(cf.x, cf.y);
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, cf.len, cf.angle - cf.halfRad, cf.angle + cf.halfRad);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffd24a';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, cf.len, cf.angle - cf.halfRad * 0.65, cf.angle + cf.halfRad * 0.65);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#fff9d6';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, cf.len, cf.angle - cf.halfRad * 0.25, cf.angle + cf.halfRad * 0.25);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  function drawEntities(ctx) {
    if (!st.mirror || st.mirror.dead) return;
    var m = st.mirror, r = m.radius || 21, t = m.animTime || 0;
    var cine = G.DimCinema;
    var mv = (cine && cine.worldToVisual) ? cine.worldToVisual(m.x, m.y, m.z || 0, _vPt) : m;
    ctx.save();
    ctx.translate(mv.x, mv.y);
    // 不可击杀无敌追猎者光环（绝不画血条！）
    ctx.strokeStyle = INK; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.arc(0, 0, r + 10 + Math.sin(t * 9) * 3, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = '#ff4d5e'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(0, 0, r + 10 + Math.sin(t * 9) * 3, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = m.hitFlash > 0 ? '#ffd24a' : '#090612';
    ctx.strokeStyle = '#ff4d5e'; ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(0, -r - 4); ctx.lineTo(r, -4); ctx.lineTo(r * 0.72, r + 4); ctx.lineTo(0, r * 0.55); ctx.lineTo(-r * 0.72, r + 4); ctx.lineTo(-r, -4);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ffd24a';
    ctx.beginPath(); ctx.arc(-6, -4, 3, 0, Math.PI * 2); ctx.arc(6, -4, 3, 0, Math.PI * 2); ctx.fill();
    ctx.font = '800 11px sans-serif'; ctx.textAlign = 'center';
    ctx.strokeStyle = INK; ctx.lineWidth = 3;
    ctx.strokeText('无敌追猎·虚无化身', 0, -r - 16);
    ctx.fillStyle = '#ff4d5e';
    ctx.fillText('无敌追猎·虚无化身', 0, -r - 16);
    ctx.restore();
  }

  function drawScreenOverlay(ctx) {
    if (G.state !== 'PLAYING' || !isActive()) return;
    var vw = (G.game && G.game.viewW) || window.innerWidth, vh = (G.game && G.game.viewH) || window.innerHeight;
    var er = st.erosion;
    if (er >= 60) {
      var cw = Math.min(vw, vh) * (er >= 100 ? 0.2 : 0.13);
      var pul = 0.5 + Math.sin(((G.game && G.game.player && G.game.player.animTime) || 0) * (er >= 100 ? 6 : 3)) * 0.5;
      ctx.save(); ctx.globalAlpha = 0.22 + pul * 0.12; ctx.fillStyle = INK; ctx.beginPath();
      ctx.moveTo(0, 0); ctx.lineTo(cw, 0); ctx.lineTo(0, cw); ctx.closePath(); ctx.moveTo(vw, 0); ctx.lineTo(vw - cw, 0); ctx.lineTo(vw, cw); ctx.closePath();
      ctx.moveTo(0, vh); ctx.lineTo(cw, vh); ctx.lineTo(0, vh - cw); ctx.closePath(); ctx.moveTo(vw, vh); ctx.lineTo(vw - cw, vh); ctx.lineTo(vw, vh - cw); ctx.closePath();
      ctx.fill();
      ctx.globalAlpha = 0.35 + pul * 0.3; ctx.strokeStyle = er >= 100 ? '#ff4d5e' : '#c46bff'; ctx.lineWidth = 2; ctx.beginPath();
      ctx.moveTo(cw + 8, 0); ctx.lineTo(0, cw + 8); ctx.moveTo(vw - cw - 8, 0); ctx.lineTo(vw, cw + 8);
      ctx.moveTo(cw + 8, vh); ctx.lineTo(0, vh - cw - 8); ctx.moveTo(vw - cw - 8, vh); ctx.lineTo(vw, vh - cw - 8); ctx.stroke();
      ctx.restore();
    }
    if (st.invertPulseTimer > 0) {
      var f = U.clamp(st.invertPulseTimer / 0.14, 0, 1), pbh = vh * 0.12 * (1 - f) + 6;
      ctx.save(); ctx.globalAlpha = f * 0.42; ctx.fillStyle = f > 0.55 ? '#ffffff' : '#ffd24a'; ctx.fillRect(0, 0, vw, vh);
      ctx.globalAlpha = f * 0.8; ctx.fillStyle = INK; ctx.fillRect(0, 0, vw, pbh); ctx.fillRect(0, vh - pbh, vw, pbh);
      ctx.restore();
    }
  }

  function getHudText() {
    var fTxt = st.flattenCd > 0 ? st.flattenCd.toFixed(1) + 's' : '就绪';
    var qTxt = st.chargeActive ? ('蓄力 ' + Math.round(getChargeConeDeg()) + '°') : (st.snipeCd > 0 ? st.snipeCd.toFixed(1) + 's' : '长按蓄力');
    return '虚无侵蚀 ' + Math.round(st.erosion) + '% · [RMB/V]' + fTxt + ' · [Q]' + qTxt;
  }

  G.VoidCore = {
    isActive: isActive,
    isScopeActive: isScopeActive,
    isScoping: isScopeActive,
    isVoidCharging: isVoidCharging,
    getChargeFrac: getChargeFrac,
    getChargeConeDeg: getChargeConeDeg,
    getErosion: getErosion,
    isHighErosion: isHighErosion,
    isFullErosion: isFullErosion,
    getDamageMult: getDamageMult,
    getShieldDelayMult: getShieldDelayMult,
    getShadowSlowMult: getShadowSlowMult,
    getHudText: getHudText,
    tryFlatten: tryFlatten,
    startVoidCharge: startVoidCharge,
    releaseVoidCharge: releaseVoidCharge,
    tryEnterScope: function (mx, aim) { return startVoidCharge(aim); },
    updateScopeAim: function () {},
    updateScopeClock: function () {},
    cancelScope: cancelScope,
    tryScopeFire: releaseVoidCharge,
    onBulletHit: onBulletHit,
    update: update,
    resetStage: resetStage,
    reset: reset,
    onDeepDive: onDeepDive,
    drawSentryPlayer: drawSentryPlayer,
    drawSentryBullet: drawSentryBullet,
    drawGround: drawGround,
    drawEntities: drawEntities,
    drawScreenOverlay: drawScreenOverlay
  };
})();
