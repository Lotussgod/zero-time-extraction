(function () {
  var G = (window.G = window.G || {});
  var U = G.Util;
  var INK = '#070a12';

  var activeBoss = null;
  var activeBosses = [];
  var spawnedBossStage = 0;
  var laserFlash = null;
  var hudRightEl = null;

  var dom = {
    bar: document.getElementById('boss-bar'),
    name: document.getElementById('boss-name'),
    hpText: document.getElementById('boss-hp-text'),
    shieldFill: document.getElementById('boss-shield-fill'),
    hpFill: document.getElementById('boss-hp-fill'),
    singleWrap: document.getElementById('boss-single-wrap'),
    twinWrap: document.getElementById('boss-twin-wrap'),
    twinCName: document.getElementById('boss-twin-c-name'),
    twinCTag: document.getElementById('boss-twin-c-tag'),
    twinCFill: document.getElementById('boss-twin-c-fill'),
    twinSName: document.getElementById('boss-twin-s-name'),
    twinSTag: document.getElementById('boss-twin-s-tag'),
    twinSFill: document.getElementById('boss-twin-s-fill')
  };
  var chainLaserTickCd = 0;
  var _edgeCands = [];

  function normAngle(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }

  function refreshPrimaryBoss() {
    var i;
    activeBoss = null;
    for (i = 0; i < activeBosses.length; i++) {
      var cand = activeBosses[i];
      if (cand && !cand.dead) { activeBoss = cand; return activeBoss; }
    }
    return null;
  }

  function hasActiveBoss() {
    return !!refreshPrimaryBoss();
  }

  function getTwinStatusTag(b, chainHot) {
    if (!b || b.dead) return '已击破';
    if (b.bossState === 'FAKE_DEAD') return '假死?';
    if ((b._reviveGrace || 0) > 0) return '二命霸体';
    if (b.bossState === 'CRIMSON_1D_WINDUP') return '领域预警';
    if (b.bossState === 'FAST_WINDUP' || b.bossState === 'FAST_DASH') return '快刀';
    if (b.bossState === 'SLOW_WINDUP') return '慢刀';
    if ((b._bossDmgWin || 0) > (b.maxHp || 1) * 0.11 && !(G.DimWar && G.DimWar.isDuelTarget && G.DimWar.isDuelTarget(b))) return '护甲·按X破甲';
    if (chainHot) return '锁链暴走';
    if (b.enragedP2) return b.crimsonDomainCd <= 0 ? '领域就绪' : ('领域' + Math.ceil(b.crimsonDomainCd) + 's');
    return b.twinRole === 'crimson' ? '快刀态' : '慢刀态';
  }

  function getTwinPair() {
    var c = null, s = null;
    for (var i = 0; i < activeBosses.length; i++) {
      var ab = activeBosses[i];
      if (!ab || !ab.isTwinBoss) continue;
      if (ab.twinRole === 'crimson') c = ab;
      else if (ab.twinRole === 'silver') s = ab;
    }
    return { crimson: c, silver: s };
  }

  function isTwinChainLaserHot() {
    var pair = getTwinPair();
    if (!pair.crimson || !pair.silver || pair.crimson.dead || pair.silver.dead) return false;
    return !!(pair.crimson.enragedP2 || pair.silver.enragedP2 || pair.crimson.bossState === 'FAKE_DEAD' || pair.silver.bossState === 'FAKE_DEAD');
  }

  function syncBossBar() {
    if (!dom.bar) return;
    var st = G.state;
    var show = st === 'PLAYING' || st === 'INVENTORY' || st === 'FURNACE' || st === 'CORE_PICK' || st === 'ALCHEMY';
    if (!show || !hasActiveBoss()) {
      dom.bar.classList.add('hidden');
      dom.bar.classList.remove('below-wanted');
      return;
    }
    dom.bar.classList.remove('hidden');
    dom.bar.classList.toggle('below-wanted', !!(G.M3 && G.M3.wantedActive));

    var pair = getTwinPair();
    var hasTwins = !!(pair.crimson || pair.silver);
    if (dom.twinWrap && dom.singleWrap) {
      dom.twinWrap.classList.toggle('hidden', !hasTwins);
      dom.singleWrap.classList.toggle('hidden', hasTwins);
    }
    if (hasTwins && dom.twinCFill && dom.twinSFill) {
      var hot = isTwinChainLaserHot();
      var cb = pair.crimson, sb = pair.silver;
      if (dom.twinCName) dom.twinCName.textContent = '猩红斩刃' + (cb && cb.enragedP2 ? ' · 二命' : '');
      if (dom.twinCTag) dom.twinCTag.textContent = getTwinStatusTag(cb, hot);
      dom.twinCFill.style.width = (cb && !cb.dead ? U.clamp((cb.hp / Math.max(1, cb.maxHp)) * 100, 0, 100) : 0) + '%';
      if (dom.twinSName) dom.twinSName.textContent = '暗银裁决' + (sb && sb.enragedP2 ? ' · 二命' : '');
      if (dom.twinSTag) dom.twinSTag.textContent = getTwinStatusTag(sb, hot);
      dom.twinSFill.style.width = (sb && !sb.dead ? U.clamp((sb.hp / Math.max(1, sb.maxHp)) * 100, 0, 100) : 0) + '%';
      return;
    }

    var hpSum = Math.max(0, activeBoss.hp);
    var maxHpSum = Math.max(1, activeBoss.maxHp);
    var shSum = Math.max(0, activeBoss.shield || 0);
    var maxShSum = Math.max(0, activeBoss.maxShield || 0);
    if (dom.name) {
      var evoTag = (activeBoss.evolveStacks > 0) ? (' [进化×' + activeBoss.evolveStacks + ']') : '';
      var armTag = ((activeBoss._bossDmgWin || 0) > maxHpSum * 0.11 && !(activeBoss.voidStunTimer > 0) && !(G.DimWar && G.DimWar.isDuelTarget && G.DimWar.isDuelTarget(activeBoss)))
        ? ' · 护甲激活[按X破甲]' : '';
      dom.name.textContent = (activeBoss.bossName || '扇区守卫') + evoTag + armTag;
    }
    if (dom.hpText) dom.hpText.textContent = Math.max(0, Math.ceil(hpSum)) + ' / ' + Math.round(maxHpSum);
    if (dom.shieldFill) dom.shieldFill.style.width = (maxShSum > 0 ? U.clamp((shSum / maxShSum) * 100, 0, 100) : 0) + '%';
    if (dom.hpFill) dom.hpFill.style.width = U.clamp((hpSum / maxHpSum) * 100, 0, 100) + '%';
  }

  function spawnBossBullet(bx, by, ang, speed, dmg, rad) {
    var b = new G.Bullet(bx, by, ang, speed, dmg, rad || 6.5, 2.8, false, 0);
    b.fromBoss = true;
    if (G.DimCinema && G.DimCinema.isIn2DMode && G.DimCinema.isIn2DMode()) {
      b.is2DBullet = true;
      b.z = 14;
      b.prevZ = 14;
      b.vx = Math.cos(ang) * speed;
      b.vy = 0;
      b.vz = -Math.sin(ang) * speed;
    }
    G.game.bullets.push(b);
  }

  function spawnBoss(waveNum, forceStage) {
    var stageNum = forceStage || ((G.M14 && G.M14.getStage) ? G.M14.getStage() : 1);
    spawnedBossStage = stageNum;
    if (stageNum === 3) return spawnStage3Twins();

    var w = G.CFG.world;
    var p = G.game && G.game.player;
    var px = p ? p.x : w.width * 0.5;
    var py = p ? p.y : w.height * 0.5;
    var sx = px + 500, sy = py;
    for (var i = 0; i < 24; i++) {
      var ang = Math.random() * Math.PI * 2;
      var dist = U.rand(460, 620);
      var tx = U.clamp(px + Math.cos(ang) * dist, 200, w.width - 200);
      var ty = U.clamp(py + Math.sin(ang) * dist, 200, w.height - 200);
      if (U.dist(tx, ty, px, py) >= 340) { sx = tx; sy = ty; break; }
    }

    var en = new G.Enemy(sx, sy, 'melee', waveNum || 5);
    var waveScale = Math.pow(1.42, Math.max(0, (waveNum || 5) - 5));
    var dCfg = G.getDifficultyCfg ? G.getDifficultyCfg() : { enemyHpMult: 1, enemyDmgMult: 1 };
    var stScale = (G.M14 && G.M14.getStageScaling) ? G.M14.getStageScaling(stageNum) : { hp: 1, atk: 1, spd: 1 };
    var mCount = (G.Shrines && G.Shrines.consumeMountainStacks) ? G.Shrines.consumeMountainStacks() : 0;
    en.isBoss = true; en.isElite = false; en.isRaider = false; en.isBounty = false;
    en.mountainStacks = mCount;
    en.bossAtkSpeedMult = 1 + 0.12 * mCount;
    en.knockbackResist = 1.0;
    en.evolveStacks = 0;
    en._prevShieldPos = true;

    // Q11=A：五关五审判官（S1铁甲巨像 / S2幻影狙击 / S3双子斩刃 / S4炼金母体 / S5维度吞噬者）
    var metaMap = {
      1: { kind: 'colossus',  name: '铁甲巨像 · 审判官Ⅰ', rad: 40, color: '#3b4e69', accent: '#ffae34', shRatio: 0.78, spd: 112, next: 'stomp',   banner: '⚠ S1 铁甲巨像降临 · 击破重盾触发 2.2s 输出硬直！' },
      2: { kind: 'phantom',   name: '幻影狙击 · 审判官Ⅱ', rad: 30, color: '#1c2b48', accent: '#4ef2ff', shRatio: 0.42, spd: 168, next: 'sniper',  banner: '⚠ S2 幻影狙击降临 · 利用 3D 掩体或 2D 翻滚躲避狙击红线！' },
      4: { kind: 'matriarch', name: '炼金母体 · 审判官Ⅳ', rad: 38, color: '#2b1e3b', accent: '#ffd86b', shRatio: 0.55, spd: 122, next: 'devour',  banner: '⚠ S4 炼金母体降临 · 阻止它吞噬地面战利品进化！' },
      5: { kind: 'devourer',  name: '维度吞噬者 · 终焉审判官Ⅴ', rad: 42, color: '#140820', accent: '#ff2a4b', shRatio: 0.60, spd: 146, next: 'dimshift', banner: '⚠ S5 终焉审判官·维度吞噬者降临 · 小心强制跨维扭曲！' }
    };
    var cfg = metaMap[stageNum] || metaMap[stageNum > 5 ? 5 : 1];
    en.inquisitorKind = cfg.kind;
    en.radius = cfg.rad;
    en.bossName = cfg.name + (mCount > 0 ? ' [山之挑战 ×' + mCount + ']' : '');
    en.maxHp = Math.round(6800 * waveScale * (dCfg.enemyHpMult || 1) * (1 + 0.65 * mCount) * stScale.hp);
    en.hp = en.maxHp;
    en.maxShield = Math.round(en.maxHp * cfg.shRatio);
    en.shield = en.maxShield;
    en._bossDmgWin = 0;
    en.speed = Math.round(cfg.spd * stScale.spd);
    en.contactDamage = Math.round(28 * (1 + ((waveNum || 5) - 1) * 0.10) * (dCfg.enemyDmgMult || 1) * (1 + 0.20 * mCount) * stScale.atk);
    en.bulletDamage = Math.round(18 * (1 + ((waveNum || 5) - 1) * 0.10) * (dCfg.enemyDmgMult || 1) * (1 + 0.20 * mCount) * stScale.atk);
    en.color = cfg.color; en.accent = cfg.accent;
    en.bossState = 'CHASE'; en.bossTimer = 1.9; en.bossMaxTimer = 1.9;
    en.bossNextAtk = cfg.next; en.bossAngle = Math.atan2(py - sy, px - sx);
    en.bossChargeHit = false; en.bossLootDropped = false;

    activeBoss = en;
    activeBosses.push(en);
    G.game.enemies.push(en);
    G.game.spawnParticles(sx, sy, cfg.accent, 24, 300);
    if (G.game.addDirectionalShake) G.game.addDirectionalShake(sx - px, sy - py, 8.5, 0.18);
    if (G.SFX) G.SFX.play('bossAlert');
    if (G.M14 && G.M14.activateOverdrive) G.M14.activateOverdrive('boss');
    if (G.game.spawnPlayerText) G.game.spawnPlayerText(cfg.banner, cfg.accent, 17);
    syncBossBar();
    return en;
  }

  function spawnStage3Twins() {
    var w = G.CFG.world;
    var p = G.game && G.game.player;
    var px = p ? p.x : w.width * 0.5;
    var py = p ? p.y : w.height * 0.5;
    var dCfg = G.getDifficultyCfg ? G.getDifficultyCfg() : { enemyHpMult: 1, enemyDmgMult: 1 };
    var stScale = (G.M14 && G.M14.getStageScaling) ? G.M14.getStageScaling(3) : { hp: 2.7, atk: 1.68, spd: 1.12 };
    var roles = [
      { role: 'crimson', name: '猩红双子 · 斩刃', offX: -420, offY: -120, color: '#ff2a4b', accent: '#ffd166', next: 'fast', domCd: 6.5 },
      { role: 'silver',  name: '暗银双子 · 裁决', offX:  420, offY:  120, color: '#8da6c6', accent: '#ff4d67', next: 'slow', domCd: 4.5 }
    ];
    for (var i = 0; i < roles.length; i++) {
      var info = roles[i];
      var sx = U.clamp(px + info.offX, 180, w.width - 180);
      var sy = U.clamp(py + info.offY, 180, w.height - 180);
      var en = new G.Enemy(sx, sy, 'melee', Math.max(5, (G.game && G.game.wave) || 5));
      en.isBoss = true; en.isTwinBoss = true; en.twinRole = info.role;
      en.fakeDeathUsed = false; en.fakeDeathInvuln = false; en.enragedP2 = false;
      en.crimsonDomainCd = info.domCd; en.slowFeintDone = false;
      en.isElite = false; en.isRaider = false; en.isBounty = false;
      en.radius = 30; en.knockbackResist = 1.0; en.bossAtkSpeedMult = 1.0;
      en.bossName = info.name;
      var twWave = Math.max(5, (G.game && G.game.wave) || 5);
      var twWaveBonus = 1 + Math.max(0, twWave - 5) * 0.10;
      en.maxHp = Math.round(9500 * twWaveBonus * (dCfg.enemyHpMult || 1) * (stScale.hp / 2.7)); en.hp = en.maxHp;
      en.maxShield = Math.round(en.maxHp * 0.45); en.shield = en.maxShield;
      en._bossDmgWin = 0; en._reviveGrace = 0;
      en.speed = Math.round(150 * Math.min(1.25, stScale.spd));
      en.contactDamage = Math.round(24 * (dCfg.enemyDmgMult || 1) * Math.min(1.8, stScale.atk));
      en.bulletDamage = Math.round(16 * (dCfg.enemyDmgMult || 1) * Math.min(1.8, stScale.atk));
      en.color = info.color; en.accent = info.accent;
      en.bossState = 'CHASE'; en.bossTimer = (i === 0 ? 1.4 : 2.5); en.bossMaxTimer = en.bossTimer;
      en.bossNextAtk = info.next; en.bossAngle = Math.atan2(py - sy, px - sx);
      en.bossChargeHit = false; en.bossLootDropped = false;
      activeBosses.push(en);
      G.game.enemies.push(en);
      G.game.spawnParticles(sx, sy, info.color, 18, 260);
    }
    refreshPrimaryBoss();
    if (G.SFX) G.SFX.play('bossAlert');
    if (G.M14 && G.M14.activateOverdrive) G.M14.activateOverdrive('boss');
    if (G.game && G.game.spawnPlayerText) G.game.spawnPlayerText('⚠ 第3关双子审判官降临 · 小心快慢刀与诈尸二命！', '#ff4d67', 17);
    syncBossBar();
    return activeBosses.slice();
  }

  function triggerTwinFakeDeath(b) {
    if (!b || !b.isTwinBoss || b.fakeDeathUsed) return false;
    b.fakeDeathUsed = true;
    b.fakeDeathInvuln = true;
    b.dead = false;
    b.hp = 1;
    b.shield = 0;
    b.bossState = 'FAKE_DEAD';
    b.bossTimer = 2.6;
    b.bossMaxTimer = 2.6;
    if (G.game && G.game.spawnText) G.game.spawnText(b.x, b.y - b.radius - 26, '双子击破…？', '#cfd9ea', 17);
    syncBossBar();
    return true;
  }

  function onStageEnter(stageNum) {
    if (stageNum === 3) {
      spawnedBossStage = 3;
      var hasTwin = false;
      for (var i = 0; i < activeBosses.length; i++) {
        if (activeBosses[i] && activeBosses[i].isTwinBoss && !activeBosses[i].dead) { hasTwin = true; break; }
      }
      if (!hasTwin) spawnStage3Twins();
    }
  }

  function dropBossLoot(b) {
    if (!G.Items || !G.Items.spawnDrop) return;
    var baseAng = Math.random() * Math.PI * 2;
    var spawnOut = function (it, ang) {
      if (!it) return;
      if (G.M14 && G.M14.spawnDecodeCrate) G.M14.spawnDecodeCrate(it, b.x + Math.cos(ang) * 34, b.y + Math.sin(ang) * 34);
      else G.Items.spawnDrop(it, b.x, b.y, ang, { isFreshLoot: true });
    };
    var guaranteed = G.Items.rollFromDropTable ? G.Items.rollFromDropTable('bossGuaranteed', { wave: G.game.wave || 5 }) : null;
    if (guaranteed) spawnOut(guaranteed, baseAng);
    var dCfg = G.getDifficultyCfg ? G.getDifficultyCfg() : {};
    var redChance = dCfg.bossRedChance != null ? dCfg.bossRedChance : 0.20;
    if (Math.random() < redChance && G.Items.rollCombatMod) {
      spawnOut(G.Items.rollCombatMod('red'), baseAng + Math.PI);
    }
    var mCount = Math.max(0, Math.floor(b.mountainStacks || 0));
    if (mCount > 0 && G.Items.rollCombatMod) {
      var redGot = 0;
      for (var mi = 0; mi < mCount; mi++) {
        var mIt = G.Items.rollCombatMod('red');
        if (mIt && mIt.tier === 'red') redGot += 1;
        spawnOut(mIt, baseAng + (Math.PI * 2 * (mi + 0.5)) / mCount);
      }
      if (G.game && G.game.spawnPlayerText) {
        G.game.spawnPlayerText(redGot > 0 ? ('山之挑战奖励：额外掉落 ' + redGot + ' 件红装！') : ('山之挑战奖励：掉落 ' + mCount + ' 件高阶补给！'), '#d89bff', 16);
      }
    }
  }

  function updateBoss(b, dt, player) {
    if (!b || b.dead || !player) return;
    if ((b._unfoldTimer || 0) > 0) return;
    var w = G.CFG.world, pad = b.radius + 24;
    if (b.hitFlash > 0) b.hitFlash -= dt;
    if ((b._reviveGrace || 0) > 0) b._reviveGrace = Math.max(0, b._reviveGrace - dt);
    if ((b._bossDmgWin || 0) > 0) b._bossDmgWin = Math.max(0, b._bossDmgWin - Math.max(1, b.maxHp) * 0.11 * dt);
    if (b.voidStunTimer > 0) {
      b.voidStunTimer = Math.max(0, b.voidStunTimer - dt);
      b.squashX = 1.32;
      b.squashY = 0.62;
      return;
    }
    if (b.slowTimer > 0) b.slowTimer = Math.max(0, b.slowTimer - dt);
    b.animTime += dt; b.kbX = 0; b.kbY = 0;
    var sqLerp = 1 - Math.exp(-14 * dt);
    b.squashX += (1 - b.squashX) * sqLerp;
    b.squashY += (1 - b.squashY) * sqLerp;

    var dx = player.x - b.x, dy = player.y - b.y;
    var dist = Math.hypot(dx, dy) || 1;
    var angToP = Math.atan2(dy, dx);
    b.facingAngle = b.bossState === 'CHARGING' ? b.bossAngle : angToP;

    var atkDt = dt * (b.bossAtkSpeedMult || 1) * ((G.M15 && G.M15.getEnemyTimeScale) ? G.M15.getEnemyTimeScale(b) : 1.0);
    if (b.isTwinBoss && b.enragedP2 && b.crimsonDomainCd > 0) b.crimsonDomainCd = Math.max(0, b.crimsonDomainCd - dt);

    if (b.bossState === 'FAKE_DEAD') {
      b.bossTimer -= dt;
      if (b.bossTimer <= 0.8 && Math.floor(b.bossTimer * 10) % 2 === 0 && G.game && G.game.spawnParticles) {
        G.game.spawnParticles(b.x, b.y, '#ff2a4b', 2, 110);
      }
      if (b.bossTimer <= 0) {
        b.fakeDeathInvuln = false;
        b.enragedP2 = true;
        b._reviveGrace = 0.65;
        b._bossDmgWin = 0;
        b.hp = Math.max(1, Math.round(b.maxHp * 0.75));
        b.shield = Math.round(b.maxShield * 0.55);
        b.bossAtkSpeedMult = (b.bossAtkSpeedMult || 1) * 1.25;
        b.crimsonDomainCd = 2.0;
        b.bossState = 'CHASE';
        b.bossTimer = 1.1;
        b.bossMaxTimer = 1.1;
        if (G.game) {
          if (G.game.addShake) G.game.addShake(11);
          G.game.spawnParticles(b.x, b.y, '#ff2a4b', 22, 300);
          if (G.game.spawnText) G.game.spawnText(b.x, b.y - b.radius - 30, '诈尸二命 · 猩红复生！', '#ff2a4b', 19);
        }
        if (G.SFX) G.SFX.play('fakeRevive');
        syncBossBar();
      }
      return;
    }

    if (b.bossState === 'CRIMSON_1D_WINDUP') {
      b.bossTimer -= dt;
      if (b.bossTimer <= 0) {
        b.bossState = 'CHASE'; b.bossTimer = 2.2; b.bossMaxTimer = 2.2;
        b.crimsonDomainCd = 14.0;
        if (G.DimWar && G.DimWar.enterBossCrimson1D) G.DimWar.enterBossCrimson1D(b, 5.5);
      }
      return;
    }

    if (b.bossState === 'FAST_WINDUP') {
      b.bossTimer -= atkDt;
      if (b.bossTimer <= 0) {
        b.bossState = 'FAST_DASH'; b.bossTimer = 0.26; b.bossMaxTimer = 0.26; b.bossChargeHit = false;
        for (var kfi = -1; kfi <= 1; kfi++) spawnBossBullet(b.x, b.y, b.bossAngle + kfi * 0.16, 460, Math.round(b.bulletDamage * 0.9), 6.0);
      }
      return;
    }

    if (b.bossState === 'FAST_DASH') {
      b.x = U.clamp(b.x + Math.cos(b.bossAngle) * 1080 * dt, pad, w.width - pad);
      b.y = U.clamp(b.y + Math.sin(b.bossAngle) * 1080 * dt, pad, w.height - pad);
      if (!b.bossChargeHit && U.dist(b.x, b.y, player.x, player.y) < b.radius + player.radius + 6) {
        b.bossChargeHit = true;
        G.damagePlayer(Math.round(b.contactDamage * 1.1), b.x, b.y);
      }
      b.bossTimer -= dt;
      if (b.bossTimer <= 0) { b.bossState = 'RECOVER'; b.bossTimer = 0.55; b.bossMaxTimer = 0.55; }
      return;
    }

    if (b.bossState === 'SLOW_WINDUP') {
      if (b.bossTimer > 0.35) b.bossAngle = angToP;
      b.bossTimer -= atkDt;
      if (b.bossTimer <= 0) {
        if (dist <= 300 && Math.abs(normAngle(angToP - b.bossAngle)) <= 0.85) {
          G.damagePlayer(Math.round(b.bulletDamage * 1.85), b.x, b.y);
        }
        for (var sli = -4; sli <= 4; sli++) spawnBossBullet(b.x, b.y, b.bossAngle + sli * 0.20, 340, Math.round(b.bulletDamage * 1.25), 7.5);
        for (var sri = 0; sri < 8; sri++) spawnBossBullet(b.x, b.y, b.bossAngle + (Math.PI * 2 * sri) / 8, 280, b.bulletDamage, 6.5);
        laserFlash = { x: b.x, y: b.y, angle: b.bossAngle, timer: 0.20, max: 0.20 };
        if (G.game.addShake) G.game.addShake(9);
        if (G.SFX) G.SFX.play('blast');
        b.bossState = 'RECOVER'; b.bossTimer = 0.85; b.bossMaxTimer = 0.85;
      }
      return;
    }

    // S1 铁甲巨像破盾硬直教学
    if (b.inquisitorKind === 'colossus') {
      if (b._prevShieldPos && (b.shield || 0) <= 0) {
        b._prevShieldPos = false;
        b.voidStunTimer = 2.2;
        if (G.game && G.game.spawnPlayerText) G.game.spawnPlayerText('★ 铁甲巨像破盾硬直 2.2s！集火爆发！', '#ffd166', 16);
      } else if ((b.shield || 0) > 0) {
        b._prevShieldPos = true;
      }
    }

    if (b.bossState === 'AEGIS_STOMP') {
      b.bossTimer -= atkDt;
      if (b.bossTimer <= 0) {
        if (dist <= 230 && (player.z || 0) < 32) G.damagePlayer(Math.round(b.contactDamage * 1.25), b.x, b.y, false);
        for (var sti = 0; sti < 10; sti++) spawnBossBullet(b.x, b.y, (Math.PI * 2 * sti) / 10, 310, b.bulletDamage, 7.2);
        if (b.shield <= 0) b.shield = Math.round(b.maxShield * 0.35);
        if (G.game.addShake) G.game.addShake(9);
        if (G.SFX) G.SFX.play('blast');
        b.bossState = 'RECOVER'; b.bossTimer = 0.85; b.bossMaxTimer = 0.85;
      }
      return;
    }

    if (b.bossState === 'SNIPER_SIGHT') {
      if (b.bossTimer > 0.26) b.bossAngle = angToP;
      b.bossTimer -= atkDt;
      if (b.bossTimer <= 0) {
        for (var sni = -1; sni <= 1; sni++) spawnBossBullet(b.x, b.y, b.bossAngle + sni * 0.055, 760, Math.round(b.bulletDamage * 1.45), 6.2);
        if (G.SFX) G.SFX.play('voidSnipe');
        b.bossState = 'RECOVER'; b.bossTimer = 0.72; b.bossMaxTimer = 0.72;
      }
      return;
    }

    if (b.bossState === 'DEVOUR_LOOT') {
      b.bossTimer -= atkDt;
      var drops = (G.game && G.game.drops) || [];
      var eaten = 0;
      for (var ddi = drops.length - 1; ddi >= 0 && eaten < 2; ddi--) {
        var dr = drops[ddi];
        if (!dr || dr.dead) continue;
        var dd = Math.hypot(dr.x - b.x, dr.y - b.y);
        if (dd <= 420) {
          dr.x += ((b.x - dr.x) / Math.max(1, dd)) * 340 * dt;
          dr.y += ((b.y - dr.y) / Math.max(1, dd)) * 340 * dt;
          if (dd <= b.radius + 26) {
            dr.dead = true;
            drops.splice(ddi, 1);
            b.evolveStacks = (b.evolveStacks || 0) + 1;
            b.shield = Math.min(b.maxShield, (b.shield || 0) + Math.round(b.maxShield * 0.25));
            eaten++;
          }
        }
      }
      if (b.bossTimer <= 0) {
        var orbs = 8 + Math.min(6, (b.evolveStacks || 0) * 2);
        for (var oi = 0; oi < orbs; oi++) spawnBossBullet(b.x, b.y, b.bossAngle + (Math.PI * 2 * oi) / orbs, 320, Math.round(b.bulletDamage * (1 + (b.evolveStacks || 0) * 0.12)), 7.2);
        if (G.SFX) G.SFX.play('alchemy');
        b.bossState = 'RECOVER'; b.bossTimer = 0.75; b.bossMaxTimer = 0.75;
      }
      return;
    }

    if (b.bossState === 'DIM_SHIFT_CAST') {
      b.bossTimer -= dt;
      if (b.bossTimer <= 0) {
        if (G.DimWar && G.DimWar.getDim) {
          var curD = G.DimWar.getDim();
          if (curD === '3D') G.DimWar.switchDim('2.5D', { force: true });
          else if (curD === '2.5D' && G.DimWar.enterBossCrimson1D) G.DimWar.enterBossCrimson1D(b, 4.5);
          else G.DimWar.switchDim('3D', { force: true });
        }
        for (var dwi = 0; dwi < 12; dwi++) spawnBossBullet(b.x, b.y, (Math.PI * 2 * dwi) / 12, 350, b.bulletDamage, 6.8);
        if (G.SFX) G.SFX.play('domainExpand');
        b.bossState = 'RECOVER'; b.bossTimer = 0.90; b.bossMaxTimer = 0.90;
      }
      return;
    }

    if (b.bossState === 'CHASE') {
      var spd = b.speed * (b.slowTimer > 0 ? (b.slowMult || 0.65) : 1) * ((G.M15 && G.M15.getEnemyTimeScale) ? G.M15.getEnemyTimeScale(b) : 1.0);
      if (dist > 140) {
        b.x = U.clamp(b.x + (dx / dist) * spd * dt, pad, w.width - pad);
        b.y = U.clamp(b.y + (dy / dist) * spd * dt, pad, w.height - pad);
      }
      b.bossTimer -= atkDt;
      if (b.bossTimer <= 0) {
        b.bossAngle = angToP;
        if (b.isTwinBoss) {
          if (b.enragedP2 && b.crimsonDomainCd <= 0 && !(G.DimWar && G.DimWar.isIn1D && G.DimWar.isIn1D())) {
            b.bossState = 'CRIMSON_1D_WINDUP'; b.bossTimer = 0.85; b.bossMaxTimer = 0.85;
            if (G.game && G.game.spawnPlayerText) G.game.spawnPlayerText('⚠ 猩红审判领域展开预警！准备[Space]擦身弹反', '#ff2a4b', 16);
          } else if (b.bossNextAtk === 'fast') {
            b.bossState = 'FAST_WINDUP'; b.bossTimer = 0.34; b.bossMaxTimer = 0.34; b.bossNextAtk = 'slow';
          } else {
            b.bossState = 'SLOW_WINDUP'; b.bossTimer = 1.05; b.bossMaxTimer = 1.05; b.bossNextAtk = 'fast';
          }
          if (G.SFX) G.SFX.play('alarm');
          return;
        }
        if (b.inquisitorKind === 'colossus' && b.bossNextAtk === 'stomp') {
          b.bossState = 'AEGIS_STOMP'; b.bossTimer = 0.82; b.bossMaxTimer = 0.82; b.bossNextAtk = 'charge';
        } else if (b.inquisitorKind === 'phantom' && b.bossNextAtk === 'sniper') {
          var blinkA = angToP + (Math.random() < 0.5 ? 1.45 : -1.45);
          b.x = U.clamp(player.x + Math.cos(blinkA) * 360, pad, w.width - pad);
          b.y = U.clamp(player.y + Math.sin(blinkA) * 360, pad, w.height - pad);
          b.bossAngle = Math.atan2(player.y - b.y, player.x - b.x);
          b.bossState = 'SNIPER_SIGHT'; b.bossTimer = 0.95; b.bossMaxTimer = 0.95; b.bossNextAtk = 'laser';
        } else if (b.inquisitorKind === 'matriarch' && b.bossNextAtk === 'devour') {
          b.bossState = 'DEVOUR_LOOT'; b.bossTimer = 1.15; b.bossMaxTimer = 1.15; b.bossNextAtk = 'laser';
          if (G.game && G.game.spawnPlayerText) G.game.spawnPlayerText('⚠ 炼金母体正在吞噬地面物资进化！', '#ffd86b', 15);
        } else if (b.inquisitorKind === 'devourer' && b.bossNextAtk === 'dimshift') {
          b.bossState = 'DIM_SHIFT_CAST'; b.bossTimer = 1.10; b.bossMaxTimer = 1.10; b.bossNextAtk = 'laser';
          if (G.game && G.game.spawnPlayerText) G.game.spawnPlayerText('⚠ 维度吞噬者扭曲空间 · 即将强制切维！', '#ff2a4b', 16);
        } else if (b.bossNextAtk === 'laser') {
          b.bossState = 'LASER_WINDUP'; b.bossTimer = 0.8; b.bossMaxTimer = 0.8;
          b.bossNextAtk = b.inquisitorKind === 'phantom' ? 'sniper' : (b.inquisitorKind === 'matriarch' ? 'devour' : (b.inquisitorKind === 'devourer' ? 'dimshift' : 'charge'));
        } else {
          b.bossState = 'CHARGE_WINDUP'; b.bossTimer = 0.7; b.bossMaxTimer = 0.7;
          b.bossNextAtk = b.inquisitorKind === 'colossus' ? 'stomp' : 'laser';
        }
        if (G.SFX) G.SFX.play('alarm');
      }
    } else if (b.bossState === 'LASER_WINDUP') {
      if (b.bossTimer > 0.25) b.bossAngle = angToP;
      b.bossTimer -= dt;
      if (b.bossTimer <= 0) {
        if (dist <= 440 && Math.abs(normAngle(angToP - b.bossAngle)) <= 0.56) {
          G.damagePlayer(Math.round(b.bulletDamage * 1.45), b.x, b.y);
        }
        for (var fi = -2; fi <= 2; fi++) spawnBossBullet(b.x, b.y, b.bossAngle + fi * 0.26, 390, b.bulletDamage, 7.0);
        for (var ri = 0; ri < 7; ri++) spawnBossBullet(b.x, b.y, b.bossAngle + (Math.PI * 2 * ri) / 7, 320, b.bulletDamage, 6.5);
        laserFlash = { x: b.x, y: b.y, angle: b.bossAngle, timer: 0.16, max: 0.16 };
        if (G.game.addDirectionalShake) G.game.addDirectionalShake(Math.cos(b.bossAngle), Math.sin(b.bossAngle), 7.5, 0.15);
        if (G.SFX) G.SFX.play('blast');
        b.bossState = 'RECOVER'; b.bossTimer = 0.75; b.bossMaxTimer = 0.75;
      }
    } else if (b.bossState === 'CHARGE_WINDUP') {
      if (b.bossTimer > 0.20) b.bossAngle = angToP;
      b.bossTimer -= dt;
      if (b.bossTimer <= 0) {
        b.bossState = 'CHARGING'; b.bossTimer = 0.48; b.bossMaxTimer = 0.48; b.bossChargeHit = false;
      }
    } else if (b.bossState === 'CHARGING') {
      b.x = U.clamp(b.x + Math.cos(b.bossAngle) * 960 * dt, pad, w.width - pad);
      b.y = U.clamp(b.y + Math.sin(b.bossAngle) * 960 * dt, pad, w.height - pad);
      G.game.spawnParticles(b.x - Math.cos(b.bossAngle) * 24, b.y - Math.sin(b.bossAngle) * 24, '#ff9a3d', 1, 120);
      if (!b.bossChargeHit && U.dist(b.x, b.y, player.x, player.y) < b.radius + player.radius + 6) {
        b.bossChargeHit = true;
        G.damagePlayer(Math.round(b.contactDamage * 1.5), b.x, b.y);
      }
      b.bossTimer -= dt;
      if (b.bossTimer <= 0) {
        for (var si = 0; si < 6; si++) spawnBossBullet(b.x, b.y, (Math.PI * 2 * si) / 6 + b.bossAngle, 300, b.bulletDamage, 6.5);
        if (G.game.addDirectionalShake) G.game.addDirectionalShake(Math.cos(b.bossAngle), Math.sin(b.bossAngle), 7.0, 0.14);
        b.bossState = 'RECOVER'; b.bossTimer = 0.85; b.bossMaxTimer = 0.85;
      }
    } else {
      b.bossTimer -= dt;
      if (b.bossTimer <= 0) { b.bossState = 'CHASE'; b.bossTimer = U.rand(2.0, 2.6); b.bossMaxTimer = b.bossTimer; }
    }
  }

  function drawGround(ctx) {
    if (laserFlash && laserFlash.timer > 0) {
      var lf = U.clamp(laserFlash.timer / Math.max(0.01, laserFlash.max), 0, 1);
      ctx.save(); ctx.translate(laserFlash.x, laserFlash.y); ctx.rotate(laserFlash.angle);
      ctx.globalAlpha = lf * 0.65; ctx.fillStyle = '#ff3654';
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, 440, -0.56, 0.56); ctx.closePath(); ctx.fill();
      ctx.globalAlpha = lf * 0.85; ctx.fillStyle = '#fff0b8';
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, 430, -0.18, 0.18); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    for (var bi = 0; bi < activeBosses.length; bi++) {
      var b = activeBosses[bi];
      if (!b || b.dead || (G.DimCinema && G.DimCinema.isPaperFrozen && G.DimCinema.isPaperFrozen(b))) continue;
      if (b.bossState === 'SLOW_WINDUP') {
        var sp = 1 - U.clamp(b.bossTimer / Math.max(0.01, b.bossMaxTimer), 0, 1);
        var parryHot = b.bossTimer <= 0.22;
        ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.bossAngle);
        ctx.fillStyle = parryHot ? 'rgba(255, 224, 102, 0.36)' : 'rgba(255, 42, 75, ' + (0.16 + sp * 0.20).toFixed(2) + ')';
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, 300, -0.85, 0.85); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = parryHot ? '#ffd166' : '#ff2a4b'; ctx.lineWidth = parryHot ? 4 : 2.5; ctx.stroke();
        ctx.restore();
      } else if (b.bossState === 'FAST_WINDUP') {
        ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.bossAngle);
        ctx.strokeStyle = '#9beeff'; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(300, 0); ctx.stroke();
        ctx.restore();
      } else if (b.bossState === 'CRIMSON_1D_WINDUP') {
        ctx.save(); ctx.translate(b.x, b.y);
        ctx.strokeStyle = '#ff2a4b'; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.arc(0, 0, 72 + Math.sin(b.bossTimer * 18) * 14, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
      } else if (b.bossState === 'FAKE_DEAD') {
        var pulse = 1 - U.clamp(b.bossTimer / Math.max(0.01, b.bossMaxTimer), 0, 1);
        ctx.save(); ctx.translate(b.x, b.y);
        ctx.strokeStyle = b.bossTimer <= 0.8 ? '#ff2a4b' : '#8da6c6'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(0, 0, 36 + pulse * 52, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
      } else if (b.bossState === 'LASER_WINDUP') {
        var prog = 1 - U.clamp(b.bossTimer / Math.max(0.01, b.bossMaxTimer), 0, 1);
        ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.bossAngle);
        ctx.fillStyle = 'rgba(255, 54, 84, ' + (0.14 + prog * 0.22).toFixed(2) + ')';
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, 440, -0.56, 0.56); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = INK; ctx.lineWidth = 4; ctx.stroke();
        ctx.strokeStyle = '#ff3654'; ctx.lineWidth = 2; ctx.stroke();
        ctx.fillStyle = 'rgba(255, 216, 107, 0.28)';
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, 440 * prog, -0.56, 0.56); ctx.closePath(); ctx.fill();
        ctx.restore();
      } else if (b.bossState === 'AEGIS_STOMP') {
        var ap = 1 - U.clamp(b.bossTimer / Math.max(0.01, b.bossMaxTimer), 0, 1);
        ctx.save(); ctx.translate(b.x, b.y);
        ctx.fillStyle = 'rgba(255, 174, 52, ' + (0.12 + ap * 0.20).toFixed(2) + ')';
        ctx.beginPath(); ctx.arc(0, 0, 230, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#ffae34'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(0, 0, 230 * ap, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
      } else if (b.bossState === 'SNIPER_SIGHT') {
        ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.bossAngle);
        ctx.strokeStyle = b.bossTimer <= 0.26 ? '#ffffff' : '#ff2a4b';
        ctx.lineWidth = b.bossTimer <= 0.26 ? 4 : 2;
        ctx.setLineDash([12, 8]);
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(900, 0); ctx.stroke();
        ctx.setLineDash([]); ctx.restore();
      } else if (b.bossState === 'DEVOUR_LOOT' || b.bossState === 'DIM_SHIFT_CAST') {
        ctx.save(); ctx.translate(b.x, b.y);
        ctx.strokeStyle = b.bossState === 'DEVOUR_LOOT' ? '#ffd86b' : '#c46bff';
        ctx.lineWidth = 3.2;
        ctx.beginPath(); ctx.arc(0, 0, 120 + Math.sin(b.bossTimer * 14) * 26, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
      } else if (b.bossState === 'CHARGE_WINDUP' || b.bossState === 'CHARGING') {
        var cp = b.bossState === 'CHARGING' ? 1 : 1 - U.clamp(b.bossTimer / Math.max(0.01, b.bossMaxTimer), 0, 1);
        var hw = b.radius * 0.9, len = 520;
        ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.bossAngle);
        ctx.fillStyle = 'rgba(255, 54, 84, 0.14)'; ctx.fillRect(0, -hw, len, hw * 2);
        ctx.fillStyle = 'rgba(255, 54, 84, 0.30)'; ctx.fillRect(0, -hw, len * cp, hw * 2);
        ctx.strokeStyle = INK; ctx.lineWidth = 4.2; ctx.strokeRect(0, -hw, len, hw * 2);
        ctx.strokeStyle = '#ff4d5e'; ctx.lineWidth = 2; ctx.setLineDash([16, 10]);
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(len, 0); ctx.stroke();
        ctx.setLineDash([]); ctx.restore();
      }
    }
  }

  function traceOctagon(ctx, r, oy) {
    ctx.beginPath();
    for (var i = 0; i < 8; i++) {
      var a = (Math.PI / 4) * i + Math.PI / 8;
      var px = Math.cos(a) * r, py = Math.sin(a) * r + oy;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  function drawOneBoss(ctx, b) {
    if (!b || b.dead) return;
    if (G.DimCinema && G.DimCinema.isPaperFrozen && G.DimCinema.isPaperFrozen(b)) {
      var pv = G.DimCinema.worldToVisual(b.x, b.y, b.z || 0);
      G.DimCinema.drawPaperCard(ctx, pv.x, pv.y, b.radius, b.uid || 9, false);
      return;
    }
    var r = b.radius, flash = b.hitFlash > 0, t = (G.game && G.game.elapsed) || 0;
    var pt = (G.DimCinema && G.DimCinema.worldToVisual) ? G.DimCinema.worldToVisual(b.x, b.y, b.z || 0) : b;
    ctx.save(); ctx.translate(pt.x, pt.y);
    if (b.bossState === 'FAKE_DEAD') ctx.globalAlpha = 0.45;
    ctx.fillStyle = 'rgba(4, 6, 12, 0.5)';
    ctx.beginPath(); ctx.ellipse(0, r * 0.72, r * 1.12, r * 0.5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.scale(b.squashX || 1, (b.squashY || 1) * (b.bossState === 'FAKE_DEAD' ? 0.55 : 1));
    ctx.rotate(b.facingAngle || 0);

    for (var fi = 0; fi < 4; fi++) {
      var fa = t * (b.enragedP2 ? 2.4 : 1.3) + fi * Math.PI * 0.5;
      ctx.fillStyle = flash ? '#ffffff' : (b.enragedP2 ? '#ff2a4b' : '#ffae34'); ctx.strokeStyle = INK; ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.arc(Math.cos(fa) * (r + 12), Math.sin(fa) * (r + 12), 6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    ctx.strokeStyle = INK; ctx.lineWidth = 3;
    ctx.fillStyle = flash ? '#ffffff' : '#3a1622'; traceOctagon(ctx, r, 5); ctx.fill(); ctx.stroke();
    ctx.fillStyle = flash ? '#ffffff' : (b.color || '#1f2636'); traceOctagon(ctx, r, 0); ctx.fill(); ctx.stroke();
    ctx.fillStyle = flash ? '#ffffff' : (b.accent || '#ff3654');
    ctx.fillRect(-16, -r + 4, 24, 11); ctx.strokeRect(-16, -r + 4, 24, 11);
    ctx.fillRect(-16, r - 15, 24, 11); ctx.strokeRect(-16, r - 15, 24, 11);
    ctx.fillStyle = flash ? '#ffffff' : '#ffd86b'; ctx.fillRect(r - 12, -9, 20, 18); ctx.strokeRect(r - 12, -9, 20, 18);
    ctx.fillStyle = flash ? '#ffffff' : '#ff4d5e'; ctx.beginPath(); ctx.arc(-2, 0, 13, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = flash ? '#ffffff' : '#fff0b8'; ctx.beginPath(); ctx.arc(-2, 0, 6.5, 0, Math.PI * 2); ctx.fill();
    if (b.shield > 0) {
      ctx.strokeStyle = 'rgba(78, 242, 255, 0.72)'; ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.arc(0, 0, r + 6, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.restore();
  }

  function drawBoss(ctx) {
    // Q19=C：双子血银锁链与二命横贯战场激光绊线
    var pair = getTwinPair();
    if (pair.crimson && pair.silver && !pair.crimson.dead && !pair.silver.dead) {
      var hot = isTwinChainLaserHot();
      if (G.M17Visuals && G.M17Visuals.drawTwinChain) {
        G.M17Visuals.drawTwinChain(ctx, pair.crimson, pair.silver, hot, (G.game && G.game.elapsed) || 0);
      } else {
        var cPt = (G.DimCinema && G.DimCinema.worldToVisual) ? G.DimCinema.worldToVisual(pair.crimson.x, pair.crimson.y, pair.crimson.z || 0) : pair.crimson;
        var sPt = (G.DimCinema && G.DimCinema.worldToVisual) ? G.DimCinema.worldToVisual(pair.silver.x, pair.silver.y, pair.silver.z || 0) : pair.silver;
        ctx.save();
        ctx.strokeStyle = INK; ctx.lineWidth = hot ? 10 : 6;
        ctx.beginPath(); ctx.moveTo(cPt.x, cPt.y); ctx.lineTo(sPt.x, sPt.y); ctx.stroke();
        ctx.strokeStyle = hot ? '#ff2a4b' : '#b7c8e0'; ctx.lineWidth = hot ? 4.5 : 2.2;
        ctx.stroke();
        ctx.restore();
      }
    }
    for (var i = 0; i < activeBosses.length; i++) {
      var b = activeBosses[i];
      if (!b || b.dead) continue;
      if (G.DimCinema && G.DimCinema.isPaperFrozen && G.DimCinema.isPaperFrozen(b)) {
        drawOneBoss(ctx, b);
      } else if (G.DimWar && G.DimWar.isOffRailHostile && G.DimWar.isOffRailHostile(b)) {
        ctx.save(); ctx.globalAlpha = 0.28; drawOneBoss(ctx, b); ctx.restore();
      } else {
        drawOneBoss(ctx, b);
      }
    }
  }

  // Q26=A：屏幕边缘指示箭头严格限制最多显示 2 个最高优先级高危目标
  function drawBossArrow(ctx) {
    var vw = G.game.viewW, vh = G.game.viewH, camX = G.game.camera.x, camY = G.game.camera.y;
    _edgeCands.length = 0;
    for (var i = 0; i < activeBosses.length; i++) {
      var b = activeBosses[i];
      if (!b || b.dead) continue;
      var hot = (b.bossState === 'SLOW_WINDUP' || b.bossState === 'FAST_WINDUP' || b.bossState === 'CRIMSON_1D_WINDUP' || b.bossState === 'SNIPER_SIGHT' || b.bossState === 'DIM_SHIFT_CAST');
      _edgeCands.push({ x: b.x, y: b.y, pri: hot ? 100 : 85, fill: '#ff3654', stroke: '#ffd86b', tag: hot ? '!' : 'B' });
    }
    if (G.game && G.game.enemies) {
      for (var oi = 0; oi < G.game.enemies.length; oi++) {
        var oe = G.game.enemies[oi];
        if (oe && !oe.dead && oe.isOmniBoss) {
          var oHot = (oe.aiState === 'SWEEP_WINDUP' || oe.aiState === 'VERDICT_WINDUP');
          _edgeCands.push({ x: oe.x, y: oe.y, pri: oHot ? 102 : 90, fill: '#ff1e3c', stroke: '#ffd166', tag: oHot ? '!' : 'Ω' });
        }
      }
    }
    if (G.M3 && G.M3.beacon && !G.M3.beacon.completed) {
      _edgeCands.push({ x: G.M3.beacon.x, y: G.M3.beacon.y, pri: 60, fill: '#2ef5c8', stroke: INK, tag: '撤' });
    }
    var isPureRadar = !!(G.CFG && G.CFG.superhot && G.CFG.superhot.pureMode);
    if (!isPureRadar && G.M3 && G.M3.furnace) {
      _edgeCands.push({ x: G.M3.furnace.x, y: G.M3.furnace.y, pri: 35, fill: '#ffae34', stroke: INK, tag: '炉' });
    }
    _edgeCands.sort(function (a, c) { return c.pri - a.pri; });
    var drawn = 0, pad = 52;
    for (var ci = 0; ci < _edgeCands.length && drawn < 2; ci++) {
      var it = _edgeCands[ci];
      var sx = it.x - camX + vw * 0.5, sy = it.y - camY + vh * 0.5;
      if (sx >= 32 && sx <= vw - 32 && sy >= 32 && sy <= vh - 32) continue;
      var ang = Math.atan2(sy - vh * 0.5, sx - vw * 0.5);
      var dist = Math.min((vw * 0.5 - pad) / Math.max(0.001, Math.abs(Math.cos(ang))), (vh * 0.5 - pad) / Math.max(0.001, Math.abs(Math.sin(ang))));
      ctx.save(); ctx.translate(vw * 0.5 + Math.cos(ang) * dist, vh * 0.5 + Math.sin(ang) * dist); ctx.rotate(ang);
      ctx.fillStyle = it.fill; ctx.strokeStyle = it.stroke; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.moveTo(14, 0); ctx.lineTo(-9, -9); ctx.lineTo(-4, 0); ctx.lineTo(-9, 9); ctx.closePath();
      ctx.fill(); ctx.stroke(); ctx.restore();
      drawn++;
    }
  }

  function mapPt(wx, wy, rx, ry, size) {
    var w = G.CFG.world, pad = 6, inner = size - pad * 2;
    return { x: rx + pad + U.clamp(wx / w.width, 0, 1) * inner, y: ry + pad + U.clamp(wy / w.height, 0, 1) * inner };
  }

  function drawRadar(ctx) {
    var game = G.game, p = game.player, vw = game.viewW, vh = game.viewH;
    var isMobCompact = !!(typeof document !== 'undefined' && document.body && document.body.classList.contains('is-mobile-ui') && vh <= 460);
    var size = isMobCompact ? 76 : ((vh < 700 || vw < 900) ? 112 : 144);
    var edgePad = isMobCompact ? 8 : ((vw <= 1180 || vh <= 760) ? 10 : 16);
    if (!hudRightEl) hudRightEl = document.querySelector('.hud-right');
    var topY = isMobCompact ? 48 : 76;
    if (hudRightEl) {
      var rect = hudRightEl.getBoundingClientRect();
      if (rect && rect.bottom > 0) {
        topY = Math.round(U.clamp(rect.bottom, isMobCompact ? 34 : 58, isMobCompact ? 62 : 92)) + (isMobCompact ? 5 : 8);
      }
    }
    var rx = vw - size - edgePad, ry = topY, pulse = 0.55 + Math.abs(Math.sin((game.elapsed || 0) * 5.0)) * 0.45, pad = 8, inner = size - pad * 2;

    ctx.save();
    // A+B 颠覆重绘：漫画硬墨偏移影 + 暖象牙/黑金方正战术板（彻底告别柔和圆角白框！）
    ctx.fillStyle = '#070a12';
    ctx.fillRect(rx + 4, ry + 4, size, size);
    ctx.fillStyle = '#faf6ee';
    ctx.fillRect(rx, ry, size, size);
    ctx.lineWidth = 2.6; ctx.strokeStyle = '#070a12';
    ctx.strokeRect(rx, ry, size, size);
    // 顶部熔金金缮装饰细条
    ctx.fillStyle = '#e5ae3c';
    ctx.fillRect(rx + 2, ry + 2, size - 4, 3);

    // 柔和 5x5 暖墨经纬格线
    ctx.strokeStyle = 'rgba(11, 15, 26, 0.09)'; ctx.lineWidth = 1;
    for (var gi = 1; gi < 5; gi++) {
      var o = pad + (inner * gi) / 5;
      ctx.beginPath(); ctx.moveTo(rx + o, ry + pad); ctx.lineTo(rx + o, ry + size - pad); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(rx + pad, ry + o); ctx.lineTo(rx + size - pad, ry + o); ctx.stroke();
    }
    if (G.DimCollapse && G.DimCollapse.drawOnRadar) {
      G.DimCollapse.drawOnRadar(ctx, rx, ry, size, pad);
    }
    var isPureMode = !!(G.CFG && G.CFG.superhot && G.CFG.superhot.pureMode);
    var chests = game.chests || [];
    for (var ci = 0; ci < chests.length; ci++) {
      var ch = chests[ci];
      var cp = mapPt(ch.x, ch.y, rx, ry, size);
      var mT = ch.mutTier || 0;
      if (mT >= 3) {
        ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.arc(cp.x, cp.y, 4.2 + pulse * 2.2, 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = '#ff1e3c'; ctx.beginPath(); ctx.arc(cp.x, cp.y, 2.8, 0, Math.PI * 2); ctx.fill();
      } else if (mT === 2) {
        ctx.strokeStyle = '#ff1e3c'; ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.arc(cp.x, cp.y, 3.4 + pulse * 1.6, 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = '#ff1e3c'; ctx.fillRect(cp.x - 2, cp.y - 2, 4, 4);
      } else if (mT === 1) {
        ctx.fillStyle = '#f59e0b'; ctx.fillRect(cp.x - 2.1, cp.y - 2.1, 4.2, 4.2);
      } else {
        ctx.fillStyle = '#0284c7'; ctx.fillRect(cp.x - 1.7, cp.y - 1.7, 3.4, 3.4);
      }
    }
    if (!isPureMode && G.Cover) {
      var pils = G.Cover.getPillars ? G.Cover.getPillars() : [];
      ctx.fillStyle = 'rgba(100, 116, 139, 0.36)';
      for (var cpi = 0; cpi < pils.length; cpi++) { if (!pils[cpi].dead) { var cvp = mapPt(pils[cpi].x, pils[cpi].y, rx, ry, size); ctx.fillRect(cvp.x - 1.5, cvp.y - 1.5, 3, 3); } }
      var bars = G.Cover.getBarrels ? G.Cover.getBarrels() : [];
      ctx.fillStyle = '#f59e0b';
      for (var cbi = 0; cbi < bars.length; cbi++) { if (!bars[cbi].dead) { var bvp = mapPt(bars[cbi].x, bars[cbi].y, rx, ry, size); ctx.fillRect(bvp.x - 1.2, bvp.y - 1.2, 2.4, 2.4); } }
    }
    ctx.fillStyle = '#e11d48';
    var enemies = game.enemies || [], mobDrawn = 0;
    for (var ei = 0; ei < enemies.length && mobDrawn < 40; ei++) {
      var en = enemies[ei]; if (!en || en.dead || en.isBoss || en.isVoidMirror) continue;
      var ep = mapPt(en.x, en.y, rx, ry, size); ctx.beginPath(); ctx.arc(ep.x, ep.y, 1.5, 0, Math.PI * 2); ctx.fill(); mobDrawn++;
    }
    var mirrorEnt = null;
    for (var vmi = 0; vmi < enemies.length; vmi++) {
      if (enemies[vmi] && !enemies[vmi].dead && enemies[vmi].isVoidMirror) { mirrorEnt = enemies[vmi]; break; }
    }
    if (mirrorEnt) {
      var mp = mapPt(mirrorEnt.x, mirrorEnt.y, rx, ry, size);
      ctx.strokeStyle = '#d97706'; ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.moveTo(mp.x - 4, mp.y); ctx.lineTo(mp.x + 4, mp.y); ctx.moveTo(mp.x, mp.y - 4); ctx.lineTo(mp.x, mp.y + 4); ctx.stroke();
      ctx.strokeStyle = '#7c3aed'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(mp.x - 3, mp.y); ctx.lineTo(mp.x + 3, mp.y); ctx.moveTo(mp.x, mp.y - 3); ctx.lineTo(mp.x, mp.y + 3); ctx.stroke();
    }
    var drops = game.drops || [];
    ctx.fillStyle = 'rgba(225, 29, 72, ' + pulse.toFixed(2) + ')';
    for (var di = 0; di < drops.length; di++) {
      if (drops[di].item && drops[di].item.tier === 'red') { var dp = mapPt(drops[di].x, drops[di].y, rx, ry, size); ctx.beginPath(); ctx.arc(dp.x, dp.y, 2.8, 0, Math.PI * 2); ctx.fill(); }
    }
    if (G.M3) {
      if (!isPureMode && G.M3.furnace) { var fp = mapPt(G.M3.furnace.x, G.M3.furnace.y, rx, ry, size); ctx.fillStyle = '#d97706'; ctx.fillRect(fp.x - 2.8, fp.y - 2.8, 5.6, 5.6); }
      if (G.M3.beacon) { var bp = mapPt(G.M3.beacon.x, G.M3.beacon.y, rx, ry, size); ctx.strokeStyle = G.M3.wantedActive ? '#e11d48' : '#059669'; ctx.lineWidth = 2.0; ctx.beginPath(); ctx.arc(bp.x, bp.y, 3.6 + pulse * 2.4, 0, Math.PI * 2); ctx.stroke(); }
      var cores = G.M3.cores || [];
      for (var ki = 0; ki < cores.length; ki++) { if (cores[ki].tier === 'red') { var kp = mapPt(cores[ki].x, cores[ki].y, rx, ry, size); ctx.fillStyle = '#e11d48'; ctx.beginPath(); ctx.arc(kp.x, kp.y, 3.0, 0, Math.PI * 2); ctx.fill(); } }
      if (!isPureMode) {
        var raiders = G.M3.raiders || []; ctx.fillStyle = '#ea580c';
        for (var ri = 0; ri < raiders.length; ri++) { if (raiders[ri].dead) continue; var rp = mapPt(raiders[ri].x, raiders[ri].y, rx, ry, size); ctx.beginPath(); ctx.moveTo(rp.x, rp.y - 3.4); ctx.lineTo(rp.x + 3.4, rp.y); ctx.lineTo(rp.x, rp.y + 3.4); ctx.lineTo(rp.x - 3.4, rp.y); ctx.closePath(); ctx.fill(); }
      }
    }
    if (!isPureMode && G.Shrines && G.Shrines.list) {
      var shList = G.Shrines.list;
      for (var shi = 0; shi < shList.length; shi++) {
        var sh = shList[shi];
        if (!sh || sh.usesLeft <= 0) continue;
        var shp = mapPt(sh.x, sh.y, rx, ry, size);
        if (sh.kind === 'mountain') {
          ctx.fillStyle = '#7c3aed';
          ctx.beginPath(); ctx.moveTo(shp.x, shp.y - 4); ctx.lineTo(shp.x + 3.6, shp.y + 3); ctx.lineTo(shp.x - 3.6, shp.y + 3); ctx.closePath(); ctx.fill();
        } else if (sh.kind === 'printer') {
          ctx.fillStyle = sh.tier === 'red' ? '#e11d48' : '#0284c7';
          ctx.fillRect(shp.x - 2.6, shp.y - 2.6, 5.2, 5.2);
        } else if (sh.kind === 'lunar') {
          ctx.fillStyle = '#0ea5e9';
          ctx.beginPath(); ctx.moveTo(shp.x, shp.y - 3.6); ctx.lineTo(shp.x + 3.2, shp.y); ctx.lineTo(shp.x, shp.y + 3.6); ctx.lineTo(shp.x - 3.2, shp.y); ctx.closePath(); ctx.fill();
        }
      }
    }
    if (!isPureMode && G.Events && G.Events.active) {
      var ev = G.Events.active, ex = ev.kind === 'blackbox' ? ev.x : (ev.target && !ev.target.dead ? ev.target.x : null), ey = ev.kind === 'blackbox' ? ev.y : (ev.target && !ev.target.dead ? ev.target.y : null);
      if (ex != null && ey != null) { var evp = mapPt(ex, ey, rx, ry, size); ctx.fillStyle = '#d97706'; ctx.beginPath(); ctx.moveTo(evp.x, evp.y - 4); ctx.lineTo(evp.x + 4, evp.y); ctx.lineTo(evp.x, evp.y + 4); ctx.lineTo(evp.x - 4, evp.y); ctx.closePath(); ctx.fill(); }
    }
    if (!isPureMode && G.ContractsPod && G.ContractsPod.getPod) {
      var pod = G.ContractsPod.getPod();
      if (pod) {
        var pdp = mapPt(pod.x, pod.y, rx, ry, size);
        ctx.fillStyle = pod.armTimer > 0 ? '#f59e0b' : '#ffffff';
        ctx.strokeStyle = '#0284c7'; ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.arc(pdp.x, pdp.y, 3.2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
    }
    if (hasActiveBoss()) { var bsp = mapPt(activeBoss.x, activeBoss.y, rx, ry, size); ctx.fillStyle = '#e11d48'; ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(bsp.x, bsp.y, 4.6, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
    for (var omi = 0; omi < enemies.length; omi++) {
      var omb = enemies[omi];
      if (!omb || omb.dead || !omb.isOmniBoss) continue;
      var omp = mapPt(omb.x, omb.y, rx, ry, size);
      ctx.fillStyle = '#ff1e3c'; ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(omp.x, omp.y - 5.2); ctx.lineTo(omp.x + 5.2, omp.y); ctx.lineTo(omp.x, omp.y + 5.2); ctx.lineTo(omp.x - 5.2, omp.y); ctx.closePath(); ctx.fill(); ctx.stroke();
    }
    var pp = mapPt(p.x, p.y, rx, ry, size);
    ctx.translate(pp.x, pp.y); ctx.rotate(p.aimAngle || 0);
    ctx.fillStyle = '#182234'; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.3;
    ctx.beginPath(); ctx.moveTo(5.4, 0); ctx.lineTo(-3.6, -3.5); ctx.lineTo(-2, 0); ctx.lineTo(-3.6, 3.5); ctx.closePath();
    ctx.fill(); ctx.stroke(); ctx.restore();
  }

  G.BossRadar = {
    hasActiveBoss: hasActiveBoss,
    getBosses: function () { return activeBosses; },
    syncBossBar: syncBossBar,
    updateBoss: updateBoss,
    drawGround: drawGround,
    drawBoss: drawBoss,
    onStageEnter: onStageEnter,
    spawnStageBoss: function (stageNum) { return spawnBoss(Math.max(5, stageNum * 5), stageNum); },
    spawnStage3Twins: spawnStage3Twins,
    triggerTwinFakeDeath: triggerTwinFakeDeath,
    isTwinChainLaserHot: isTwinChainLaserHot,
    onWaveStart: function (waveNum) {
      var curStage = (G.M14 && G.M14.getStage) ? G.M14.getStage() : 1;
      if (waveNum >= 5 && waveNum % 5 === 0 && !hasActiveBoss() && spawnedBossStage !== curStage) spawnBoss(waveNum);
    },
    update: function (dt) {
      if (laserFlash) { laserFlash.timer -= dt; if (laserFlash.timer <= 0) laserFlash = null; }
      if (chainLaserTickCd > 0) chainLaserTickCd = Math.max(0, chainLaserTickCd - dt);
      // Q19=C：双子二命锁链激光绊线伤害判定（2D 跳跃 z>=26 或 3D 翻滚无敌可越过）
      if (isTwinChainLaserHot() && chainLaserTickCd <= 0 && G.game && G.game.player && G.state === 'PLAYING') {
        var pair = getTwinPair(), p = G.game.player;
        var in2D = !!(G.DimCinema && G.DimCinema.isIn2DMode && G.DimCinema.isIn2DMode());
        if (!(in2D && (p.z || 0) >= 26) && !(G.DimWar && G.DimWar.isIn1D && G.DimWar.isIn1D())) {
          var ax = pair.crimson.x, ay = pair.crimson.y, bx = pair.silver.x, by = pair.silver.y;
          var vx = bx - ax, vy = by - ay, l2 = vx * vx + vy * vy;
          if (l2 > 16) {
            var t = U.clamp(((p.x - ax) * vx + (p.y - ay) * vy) / l2, 0, 1);
            var distBeam = Math.hypot(p.x - (ax + vx * t), p.y - (ay + vy * t));
            if (distBeam <= (p.radius || 16) + 8) {
              chainLaserTickCd = 0.45;
              G.damagePlayer(Math.round((pair.crimson.bulletDamage || 18) * 1.35), ax + vx * t, ay + vy * t, true);
            }
          }
        }
      }
      for (var i = activeBosses.length - 1; i >= 0; i--) {
        var b = activeBosses[i];
        if (b && b.dead && !b.bossLootDropped) {
          b.bossLootDropped = true;
          if (G.game.addDirectionalShake && G.game.player) G.game.addDirectionalShake(b.x - G.game.player.x, b.y - G.game.player.y, 11, 0.20);
          if (G.game.addHitstop) G.game.addHitstop(0.045);
          G.game.addShake(14); G.game.spawnParticles(b.x, b.y, '#ff3654', 28, 340); G.game.spawnParticles(b.x, b.y, '#ffd86b', 20, 260);
          if (G.SFX) G.SFX.play('bossKill');
          if (G.game.spawnPlayerText) G.game.spawnPlayerText('★ ' + (b.bossName || '扇区守卫') + ' 已击破！战利品掉落 ★', '#ffd86b', 17);
          dropBossLoot(b);
          activeBosses.splice(i, 1);
        }
      }
      refreshPrimaryBoss();
      syncBossBar();
    },
    drawScreenOverlay: function (ctx) { if (G.state === 'LOBBY' || !G.game || !G.game.player) return; drawBossArrow(ctx); drawRadar(ctx); },
    reset: function () {
      if (G.game && G.game.enemies) for (var i = G.game.enemies.length - 1; i >= 0; i--) if (G.game.enemies[i].isBoss) G.game.enemies.splice(i, 1);
      if (G.game && G.game.bullets) for (var j = G.game.bullets.length - 1; j >= 0; j--) if (G.game.bullets[j].fromBoss) G.game.bullets.splice(j, 1);
      activeBoss = null; activeBosses.length = 0; spawnedBossStage = 0; laserFlash = null; syncBossBar();
    }
  };
})();
