/* js/m17_arsenal.js — M17 17件新被动肉鸽装备触发器 / 红装★2★3共鸣升阶 / 军械库声望与实时战力仪表 */
(function (G) {
  'use strict';

  var INK = '#0A0D12';
  var PRESTIGE_KEY = 'roguelike_m17_prestige_v1';
  var FIELD_CAP = 12;
  var WHITE_STARTER_IDS = [
    'fastmag', 'glasses', 'pierce', 'crowbar', 'fang',
    'overclock_mag', 'ceramic_plate', 'adrenaline_shot', 'shrapnel_core', 'flash_lens', 'smoke_vial'
  ];

  // 预分配被动区域池（烟幕 / 全息诱饵 / 时空力场 / 奇点黑洞）
  var fieldPool = [];
  for (var _fi = 0; _fi < FIELD_CAP; _fi++) {
    fieldPool.push({
      active: false, kind: '', x: 0, y: 0, r: 120,
      timer: 0, maxTimer: 3.0, tickCd: 0, dmg: 0, star: 1
    });
  }
  var _vPt = { x: 0, y: 0 };

  var runSt = {
    counts: {},
    redStars: {},        // { itemId: 1 | 2 | 3 }
    redCrystals: 0,      // 本局转化的红晶数
    shrapnelShot: 0,
    singularityKills: 0,
    phaseCd: 0,
    phaseInvuln: 0,
    turretCd: 0,
    chronoCd: 0,
    eclipseInvuln: 0,
    gildedEntryTimer: 0
  };

  var prestige = {
    points: 0,
    starterWhite: 'fastmag',
    preloadStim: false
  };

  function loadPrestige() {
    try {
      var raw = localStorage.getItem(PRESTIGE_KEY);
      if (raw) {
        var obj = JSON.parse(raw);
        if (obj && typeof obj === 'object') {
          prestige.points = Math.max(0, Math.floor(Number(obj.points) || 0));
          if (typeof obj.starterWhite === 'string' && WHITE_STARTER_IDS.indexOf(obj.starterWhite) !== -1) {
            prestige.starterWhite = obj.starterWhite;
          }
          prestige.preloadStim = !!obj.preloadStim;
        }
      }
    } catch (e) {}
  }

  function savePrestige() {
    try {
      localStorage.setItem(PRESTIGE_KEY, JSON.stringify({
        points: prestige.points,
        starterWhite: prestige.starterWhite,
        preloadStim: !!prestige.preloadStim
      }));
    } catch (e) {}
  }

  loadPrestige();

  function getPrestigeLevel() {
    var pt = prestige.points;
    if (pt >= 35) return 4;
    if (pt >= 22) return 3;
    if (pt >= 12) return 2;
    if (pt >= 5) return 1;
    return 0;
  }

  function getPrestigeLabel() {
    var lv = getPrestigeLevel();
    if (lv >= 4) return 'Lv4 遗迹收割者';
    if (lv === 3) return 'Lv3 鎏金军械';
    if (lv === 2) return 'Lv2 精英战备';
    if (lv === 1) return 'Lv1 优享保单';
    return 'Lv0 新晋干员';
  }

  function getNextMilestone() {
    var pt = prestige.points;
    if (pt < 5) return { need: 5, reward: '保险费 -20%' };
    if (pt < 12) return { need: 12, reward: '开局自选白装' };
    if (pt < 22) return { need: 22, reward: '黄金枪皮+鎏金出场' };
    if (pt < 35) return { need: 35, reward: '开局应急针+1 & 徽记' };
    return { need: 35, reward: '全声望已满级' };
  }

  function recordStrippedStacks(extraCount) {
    var n = Math.max(0, Math.floor(Number(extraCount) || 0));
    if (n <= 0) return 0;
    prestige.points += n;
    savePrestige();
    return n;
  }

  function getInsuranceDiscountMult() {
    return getPrestigeLevel() >= 1 ? 0.80 : 1.0;
  }

  function hasGoldWeaponSkin() {
    return getPrestigeLevel() >= 3;
  }

  function getStarterWhiteId() {
    if (getPrestigeLevel() < 2) return null;
    return prestige.starterWhite || 'fastmag';
  }

  function setStarterWhiteId(id) {
    if (WHITE_STARTER_IDS.indexOf(id) !== -1) {
      prestige.starterWhite = id;
      savePrestige();
    }
  }

  function getBonusStimCount() {
    return getPrestigeLevel() >= 4 ? 1 : 0;
  }

  function getPreloadStim() { return !!prestige.preloadStim; }
  function setPreloadStim(v) { prestige.preloadStim = !!v; savePrestige(); }

  function n(id) { return runSt.counts[id] || 0; }
  function getRedStar(id) { return Math.max(1, Math.min(3, runSt.redStars[id] || 1)); }

  function allocField(kind, x, y, r, dur, dmg, star) {
    var slot = null;
    var bestTimer = Infinity;
    for (var i = 0; i < FIELD_CAP; i++) {
      if (!fieldPool[i].active) { slot = fieldPool[i]; break; }
      if (fieldPool[i].timer < bestTimer) { bestTimer = fieldPool[i].timer; slot = fieldPool[i]; }
    }
    if (!slot) return null;
    slot.active = true;
    slot.kind = kind;
    slot.x = x;
    slot.y = y;
    slot.r = r;
    slot.timer = dur;
    slot.maxTimer = dur;
    slot.tickCd = 0.05;
    slot.dmg = dmg || 0;
    slot.star = star || 1;
    return slot;
  }

  function clearFields() {
    for (var i = 0; i < FIELD_CAP; i++) fieldPool[i].active = false;
  }

  function resetRun() {
    runSt.counts = {};
    runSt.redStars = {};
    runSt.redCrystals = 0;
    runSt.shrapnelShot = 0;
    runSt.singularityKills = 0;
    runSt.phaseCd = 0;
    runSt.phaseInvuln = 0;
    runSt.turretCd = 0.6;
    runSt.chronoCd = 0;
    runSt.eclipseInvuln = 0;
    runSt.gildedEntryTimer = hasGoldWeaponSkin() ? 1.4 : 0;
    clearFields();
  }

  // 红装 ★2 / ★3 共鸣升阶（Q8=A）：满 2 红后再获红装转化为红晶碎片，直接升阶已有红装
  function upgradeHeldRedViaCrystal() {
    if (!G.game || !G.game.inventory) return null;
    var mods = G.game.inventory.combatMods || [];
    var target = null;
    var minStar = 99;
    for (var i = 0; i < mods.length; i++) {
      var m = mods[i];
      if (!m || m.tier !== 'red' || m.category !== 'mod') continue;
      var s = Math.max(1, Math.min(3, runSt.redStars[m.id] || m.redStar || 1));
      if (s < 3 && s < minStar) {
        minStar = s;
        target = m;
      }
    }
    if (!target) {
      // 已全部 ★3 满阶：折现 ¥4,500
      if (G.M14 && G.M14.addRaidCash) G.M14.addRaidCash(4500, '满阶红晶折现');
      if (G.game && G.game.spawnPlayerText) G.game.spawnPlayerText('红装均已★3满阶 · 红晶折现 +¥4,500', '#ffd166', 15);
      return { maxed: true, cash: 4500 };
    }
    var nextStar = Math.min(3, minStar + 1);
    runSt.redStars[target.id] = nextStar;
    target.redStar = nextStar;
    runSt.redCrystals += 1;
    if (G.Items && G.Items.recalcStats) G.Items.recalcStats();
    if (G.SFX && G.SFX.play) G.SFX.play('forge');
    if (G.game && G.game.spawnPlayerText) {
      G.game.spawnPlayerText('◆ 红晶共鸣！' + target.name + ' 升阶至 ★' + nextStar + '！', '#ff4d5e', 17);
    }
    return { maxed: false, item: target, star: nextStar };
  }

  function getRedStarSuffix(item) {
    if (!item || item.tier !== 'red' || item.category !== 'mod') return '';
    var s = Math.max(1, Math.min(3, runSt.redStars[item.id] || item.redStar || 1));
    return s >= 2 ? (' ★' + s) : '';
  }

  function getNewRedDesc(item) {
    if (!item || item.category !== 'mod' || item.tier !== 'red') return null;
    var star = Math.max(1, Math.min(3, runSt.redStars[item.id] || item.redStar || 1));
    var starTag = star >= 2 ? (' [★' + star + '共鸣进化]') : '';
    if (item.id === 'chrono_bell') {
      return '攻速 +15%，暴击/黑闪释放 ' + (210 + (star - 1) * 55) + 'px 时空力场（敌缓 ' + (star >= 3 ? '0.20x+冻弹' : (star === 2 ? '0.32x' : '0.45x')) + '）' + starTag;
    }
    if (item.id === 'midas_chalice') {
      return '击杀额外 +¥' + (120 * star) + '，每持 ¥5,000 全伤 +' + (5 + (star - 1) * 2) + '%' + (star >= 2 ? '，暴击化弹为金' : '') + starTag;
    }
    if (item.id === 'crimson_edict') {
      return '黑闪概率 +' + (8 + (star - 1) * 5) + '%，黑闪倍伤 +' + (0.45 + (star - 1) * 0.35).toFixed(2) + 'x，1D 弹反伤 ×' + (1.6 + (star - 1) * 0.4).toFixed(1) + starTag;
    }
    if (item.id === 'singularity_orb') {
      return '伤害 +' + (20 + (star - 1) * 15) + '%，每杀 ' + (star >= 3 ? 2 : 3) + ' 敌生成奇点黑洞聚怪灼伤' + (star >= 2 ? '+结束坍缩爆破' : '') + starTag;
    }
    return null;
  }

  // 在 items.js recalcStats 末尾调用：叠加 17 件新被动装备属性并注册触发钩子
  function applyPassiveStats(s, p, cnt, combatList) {
    runSt.counts = cnt || {};
    var i, m;
    for (i = 0; i < combatList.length; i++) {
      m = combatList[i];
      if (m && m.tier === 'red' && m.category === 'mod') {
        var stLv = Math.max(1, Math.min(3, runSt.redStars[m.id] || m.redStar || 1));
        runSt.redStars[m.id] = stLv;
        m.redStar = stLv;
      }
    }

    // 1. 攻速类：过载弹匣 / 时空缓滞钟 / 肾上腺素（残血）
    var extraFire = 0.15 * n('overclock_mag') + 0.15 * n('chrono_bell');
    if (n('adrenaline_shot') > 0 && p.hp > 0 && s.maxHp > 0 && (p.hp / s.maxHp) < 0.5) {
      extraFire += 0.22 * n('adrenaline_shot');
      s.moveSpeed *= (1 + 0.18 * n('adrenaline_shot'));
    }
    if (extraFire > 0) {
      var minInt = (G.CFG && G.CFG.loot && G.CFG.loot.minFireInterval) || 0.045;
      s.fireRate = Math.min(s.fireRate * (1 + extraFire), 1 / minInt);
    }
    s.noFireMoveSlow = n('overclock_mag') > 0;

    // 2. 血盾类：陶瓷插板 / 血契圣杯
    if (n('ceramic_plate') > 0) {
      s.maxShield = (s.maxShield || 0) + 15 * n('ceramic_plate');
      p.maxShield = s.maxShield;
      s.shieldDelayMult = Math.max(0.45, (s.shieldDelayMult || 1.0) * Math.pow(0.88, n('ceramic_plate')));
    }
    if (n('blood_pact') > 0) {
      var bp = n('blood_pact');
      s.maxHp = Math.max(1, Math.floor(s.maxHp * Math.pow(0.85, bp)));
      if (p.hp > s.maxHp) p.hp = s.maxHp;
      s.damage *= (1 + 0.30 * bp);
      s.critHeal = (s.critHeal || 0) + 4 * bp;
    }

    // 3. 伤害类：点金圣杯（现金增伤） / 奇点核 / 红装★2★3 升阶增益
    if (n('midas_chalice') > 0) {
      var starM = getRedStar('midas_chalice');
      var cashNow = (G.M14 && G.M14.getRaidCash ? G.M14.getRaidCash() : 0) + (G.Stash && G.Stash.getCash ? G.Stash.getCash() : 0);
      var tiers = Math.min(9, Math.floor(cashNow / 5000));
      var pctPer = 0.05 + (starM - 1) * 0.02;
      s.damage *= (1 + Math.min(0.65, tiers * pctPer * n('midas_chalice')));
    }
    if (n('singularity_orb') > 0) {
      var starS = getRedStar('singularity_orb');
      s.damage *= (1 + (0.20 + (starS - 1) * 0.15) * n('singularity_orb'));
    }
    if (n('eclipse_cloak') > 0) {
      s.contactDamageTaken = 1 + 0.15 * n('eclipse_cloak');
    } else {
      s.contactDamageTaken = 1.0;
    }
  }

  function registerHooks(hooks, cnt) {
    runSt.counts = cnt || {};
    var shrapN = n('shrapnel_core');
    var flashN = n('flash_lens');
    var cryoN = n('cryo_core');
    var chronoN = n('chrono_bell');
    var midasN = n('midas_chalice');
    var singN = n('singularity_orb');

    if (shrapN > 0) {
      hooks.onHit.push(function (pl) {
        if (pl.isProc || !pl.enemy) return;
        runSt.shrapnelShot += 1;
        if (runSt.shrapnelShot % 4 !== 0) return;
        var pp = G.game && G.game.player;
        var enemies = G.game && G.game.enemies;
        if (!pp || !enemies) return;
        var rad = 95 + (shrapN - 1) * 18;
        var dmg = (pl.bullet && isFinite(pl.bullet.damage) ? pl.bullet.damage : pp.stats.damage) * (0.55 + (shrapN - 1) * 0.25);
        for (var i = 0; i < enemies.length; i++) {
          var e = enemies[i];
          if (!e || e.dead || e === pl.enemy || e.isUnkillableMirror) continue;
          if (Math.hypot(e.x - pl.enemy.x, e.y - pl.enemy.y) <= rad + (e.radius || 14)) {
            e.takeDamage(dmg, Math.atan2(e.y - pl.enemy.y, e.x - pl.enemy.x), null, false, true);
          }
        }
        if (G.game.spawnParticles) G.game.spawnParticles(pl.enemy.x, pl.enemy.y, '#ff9a3d', 8, 220);
      });
    }

    if (flashN > 0) {
      hooks.onHit.push(function (pl) {
        if (pl.isProc || !pl.bullet || !pl.bullet.isCrit || !pl.enemy || pl.enemy.dead) return;
        var dur = (0.65 + (flashN - 1) * 0.25) * (pl.enemy.isBoss ? 0.45 : 1.0);
        pl.enemy.slowTimer = Math.max(pl.enemy.slowTimer || 0, dur);
        pl.enemy.slowMult = Math.min(pl.enemy.slowMult || 1.0, 0.65);
      });
    }

    if (cryoN > 0) {
      hooks.onHit.push(function (pl) {
        if (pl.isProc || !pl.enemy || pl.enemy.dead || pl.enemy.isUnkillableMirror) return;
        var e = pl.enemy;
        if ((e.freezeTimer || 0) > 0 && pl.bullet) {
          var bonusDmg = (pl.bullet.damage || 10) * (0.25 * cryoN);
          e.takeDamage(bonusDmg, pl.bullet.angle || 0, null, false, true);
        }
        var chance = Math.min(0.55, 0.18 + (cryoN - 1) * 0.10);
        if (Math.random() < chance) {
          var fDur = e.isBoss ? 0.45 : (1.4 + (cryoN - 1) * 0.35);
          e.freezeTimer = Math.max(e.freezeTimer || 0, fDur);
          e.slowTimer = Math.max(e.slowTimer || 0, fDur);
          e.slowMult = Math.min(e.slowMult || 1.0, 0.22);
          if (G.game && G.game.spawnParticles) G.game.spawnParticles(e.x, e.y, '#6ef7ff', 6, 150);
        }
      });
    }

    if (chronoN > 0) {
      hooks.onHit.push(function (pl) {
        if (pl.isProc || !pl.enemy || !pl.bullet || !pl.bullet.isCrit) return;
        if (runSt.chronoCd > 0) return;
        var star = getRedStar('chrono_bell');
        runSt.chronoCd = Math.max(0.9, 1.8 - (star - 1) * 0.35);
        allocField('chrono', pl.enemy.x, pl.enemy.y, 210 + (star - 1) * 55, 2.5 + (star - 1) * 0.4, 0, star);
      });
    }

    if (midasN > 0) {
      hooks.onKill.push(function (pl) {
        var star = getRedStar('midas_chalice');
        var bonus = 120 * midasN * star;
        if (G.M14 && G.M14.addRaidCash) G.M14.addRaidCash(bonus, '点金圣杯');
        if (pl && pl.enemy && G.game && G.game.spawnText) {
          G.game.spawnText(pl.enemy.x, pl.enemy.y - 18, '+¥' + bonus, '#ffd86b', 12);
        }
      });
      if (getRedStar('midas_chalice') >= 2) {
        hooks.onHit.push(function (pl) {
          if (pl.isProc || !pl.bullet || !pl.bullet.isCrit || !G.game || !G.game.bullets) return;
          var p = G.game.player;
          if (!p) return;
          var turned = 0;
          var bs = G.game.bullets;
          for (var i = 0; i < bs.length && turned < 4; i++) {
            var b = bs[i];
            if (!b || b.dead || b.fromPlayer) continue;
            if (Math.hypot(b.x - p.x, b.y - p.y) <= 185) {
              b.dead = true;
              turned++;
            }
          }
          if (turned > 0 && G.M14 && G.M14.addRaidCash) G.M14.addRaidCash(turned * 80, '点金化弹');
        });
      }
    }

    if (singN > 0) {
      hooks.onKill.push(function (pl) {
        if (!pl || !pl.enemy) return;
        var star = getRedStar('singularity_orb');
        var every = star >= 3 ? 2 : 3;
        runSt.singularityKills += 1;
        if (runSt.singularityKills % every !== 0) return;
        var pp = G.game && G.game.player;
        var baseDmg = pp && pp.stats ? pp.stats.damage : 25;
        allocField('singularity', pl.enemy.x, pl.enemy.y, 165 + (star - 1) * 35, 2.4 + (star - 1) * 0.4, baseDmg * (0.65 + (star - 1) * 0.25), star);
      });
    }
  }

  function onPlayerDash(p) {
    if (!p) return;
    if (n('smoke_vial') > 0) {
      allocField('smoke', p.x, p.y, 115 + (n('smoke_vial') - 1) * 18, 2.6 + (n('smoke_vial') - 1) * 0.4, 0, 1);
    }
    if (n('holo_projector') > 0) {
      var dmg = (p.stats ? p.stats.damage : 25) * (1.3 + (n('holo_projector') - 1) * 0.45);
      allocField('holo', p.x, p.y, 150, 3.5, dmg, 1);
    }
  }

  function onPlayerDoubleJump() {
    if (n('eclipse_cloak') > 0) {
      runSt.eclipseInvuln = Math.max(runSt.eclipseInvuln, 0.35);
    }
  }

  function onPlayerHurt(p) {
    if (!p) return;
    if (n('phase_mantle') > 0 && runSt.phaseCd <= 0) {
      runSt.phaseInvuln = 0.65 + (n('phase_mantle') - 1) * 0.18;
      runSt.phaseCd = Math.max(2.6, 5.0 - (n('phase_mantle') - 1) * 0.5);
      if (G.game && G.game.spawnPlayerText) G.game.spawnPlayerText('相位斗篷触发！', '#7ef3ff', 14);
    }
  }

  function isPlayerInvuln() {
    return runSt.phaseInvuln > 0 || runSt.eclipseInvuln > 0;
  }

  function getMoveSpeedMult() {
    return runSt.phaseInvuln > 0 ? 1.25 : 1.0;
  }

  function getBulletDamageTakenMult(p) {
    if (!p) return 1.0;
    for (var i = 0; i < FIELD_CAP; i++) {
      var f = fieldPool[i];
      if (f.active && f.kind === 'smoke' && Math.hypot(p.x - f.x, p.y - f.y) <= f.r) {
        return 0.65;
      }
    }
    return 1.0;
  }

  function getEnemyTimeScaleAt(x, y) {
    var best = 1.0;
    for (var i = 0; i < FIELD_CAP; i++) {
      var f = fieldPool[i];
      if (!f.active || f.kind !== 'chrono') continue;
      if (Math.hypot(x - f.x, y - f.y) <= f.r) {
        var mult = f.star >= 3 ? 0.20 : (f.star === 2 ? 0.32 : 0.45);
        if (mult < best) best = mult;
      }
    }
    return best;
  }

  function getHoloDecoy() {
    for (var i = 0; i < FIELD_CAP; i++) {
      if (fieldPool[i].active && fieldPool[i].kind === 'holo') return fieldPool[i];
    }
    return null;
  }

  function getDimSwitchCdMult() {
    return n('dim_stabilizer') > 0 ? Math.max(0.45, Math.pow(0.80, n('dim_stabilizer'))) : 1.0;
  }
  function getDimSurgeBonusSec() { return 1.5 * n('dim_stabilizer'); }
  function getDimCounterBonus() { return 0.15 * n('dim_stabilizer'); }
  function getHighGroundBonus() { return 0.20 * n('eclipse_cloak'); }
  function getBlackFlashChanceBonus() {
    if (n('crimson_edict') <= 0) return 0;
    var s = getRedStar('crimson_edict');
    return 0.08 + (s - 1) * 0.05;
  }
  function getBlackFlashMultBonus() {
    if (n('crimson_edict') <= 0) return 0;
    var s = getRedStar('crimson_edict');
    return 0.45 + (s - 1) * 0.35;
  }
  function getParryDmgMult() {
    if (n('crimson_edict') <= 0) return 1.0;
    var s = getRedStar('crimson_edict');
    return 1.6 + (s - 1) * 0.4;
  }

  // 红装 ★2/★3 进化加成读取接口（供 items.js 读取）
  function getChainStarBonus() { var s = getRedStar('chain'); return s >= 3 ? 6 : (s === 2 ? 3 : 0); }
  function getBlastStarRadiusMult() { var s = getRedStar('blast'); return s >= 3 ? 1.45 : (s === 2 ? 1.22 : 1.0); }
  function getMissileStarExtra() { var s = getRedStar('missile'); return s >= 3 ? 4 : (s === 2 ? 2 : 0); }

  function update(dt) {
    if (runSt.phaseCd > 0) runSt.phaseCd = Math.max(0, runSt.phaseCd - dt);
    if (runSt.phaseInvuln > 0) runSt.phaseInvuln = Math.max(0, runSt.phaseInvuln - dt);
    if (runSt.chronoCd > 0) runSt.chronoCd = Math.max(0, runSt.chronoCd - dt);
    if (runSt.eclipseInvuln > 0) runSt.eclipseInvuln = Math.max(0, runSt.eclipseInvuln - dt);
    if (runSt.gildedEntryTimer > 0) runSt.gildedEntryTimer = Math.max(0, runSt.gildedEntryTimer - dt);

    var p = G.game && G.game.player;
    var enemies = G.game && G.game.enemies;
    if (!p || !enemies) return;

    // 微型哨戒炮被动自动齐射
    if (n('auto_turret') > 0 && G.state === 'PLAYING') {
      runSt.turretCd -= dt;
      if (runSt.turretCd <= 0) {
        var nearest = null;
        var bestD = 540;
        for (var ei = 0; ei < enemies.length; ei++) {
          var en = enemies[ei];
          if (!en || en.dead || en.isUnkillableMirror) continue;
          if (G.DimCinema && G.DimCinema.isPaperFrozen && G.DimCinema.isPaperFrozen(en)) continue;
          var dd = Math.hypot(en.x - p.x, en.y - p.y);
          if (dd < bestD) { bestD = dd; nearest = en; }
        }
        if (nearest && G.Bullet && G.game.bullets && G.game.bullets.length < 180) {
          runSt.turretCd = Math.max(0.95, 2.2 - (n('auto_turret') - 1) * 0.25);
          var count = 2 + Math.min(2, n('auto_turret') - 1);
          var baseA = Math.atan2(nearest.y - p.y, nearest.x - p.x);
          for (var bi = 0; bi < count; bi++) {
            var ang = baseA + (bi - (count - 1) * 0.5) * 0.14;
            var b = new G.Bullet(p.x, p.y - 18, ang, 760, (p.stats ? p.stats.damage : 25) * 0.75, 4.2, 1.35, true, 0);
            b.homing = 8.5;
            b.homingRange = 540;
            b.isProcBullet = true;
            b.color = '#4dff88';
            b.target = nearest;
            if (G.DimCinema && G.DimCinema.isIn2DMode && G.DimCinema.isIn2DMode()) {
              b.is2DBullet = true;
              b.z = (p.z || 0) + 22;
              b.vz = Math.sin(ang) * 760;
              b.vx = Math.cos(ang) * 760;
              b.vy = 0;
            }
            G.game.bullets.push(b);
          }
        } else {
          runSt.turretCd = 0.35;
        }
      }
    }

    // 更新被动区域池
    for (var fi = 0; fi < FIELD_CAP; fi++) {
      var f = fieldPool[fi];
      if (!f.active) continue;
      f.timer -= dt;
      if (f.kind === 'singularity') {
        f.tickCd -= dt;
        for (var si = 0; si < enemies.length; si++) {
          var se = enemies[si];
          if (!se || se.dead || se.isUnkillableMirror) continue;
          if (G.DimCinema && G.DimCinema.isPaperFrozen && G.DimCinema.isPaperFrozen(se)) continue;
          var dx = f.x - se.x, dy = f.y - se.y;
          var d = Math.hypot(dx, dy);
          if (d > 6 && d < f.r) {
            var pull = (se.isBoss ? 55 : 220) * dt;
            se.x += (dx / d) * pull;
            se.y += (dy / d) * pull;
          }
          if (f.tickCd <= 0 && d < f.r) {
            se.takeDamage(f.dmg * 0.42, Math.atan2(dy, dx), null, false, true);
          }
        }
        if (f.tickCd <= 0) f.tickCd = 0.42;
      } else if (f.kind === 'chrono' && f.star >= 3 && G.game.bullets) {
        // ★3 时空钟冻结范围内敌弹
        for (var ci = 0; ci < G.game.bullets.length; ci++) {
          var cb = G.game.bullets[ci];
          if (!cb || cb.dead || cb.fromPlayer) continue;
          if (Math.hypot(cb.x - f.x, cb.y - f.y) <= f.r) {
            cb.vx *= 0.72;
            cb.vy *= 0.72;
          }
        }
      }

      if (f.timer <= 0) {
        if (f.kind === 'holo' || (f.kind === 'singularity' && f.star >= 2)) {
          var blastDmg = f.kind === 'holo' ? f.dmg : (f.dmg * 1.9);
          for (var hi = 0; hi < enemies.length; hi++) {
            var he = enemies[hi];
            if (!he || he.dead || he.isUnkillableMirror) continue;
            if (Math.hypot(he.x - f.x, he.y - f.y) <= f.r + (he.radius || 14)) {
              he.takeDamage(blastDmg, Math.atan2(he.y - f.y, he.x - f.x), null, false, true);
            }
          }
          if (G.game.spawnParticles) G.game.spawnParticles(f.x, f.y, f.kind === 'holo' ? '#4dff88' : '#c46bff', 14, 260);
        }
        f.active = false;
      }
    }
  }

  function toVis(x, y, z) {
    if (G.DimCinema && G.DimCinema.worldToVisual) {
      G.DimCinema.worldToVisual(x, y, z || 0, _vPt);
      return _vPt;
    }
    _vPt.x = x;
    _vPt.y = y - (z || 0);
    return _vPt;
  }

  function draw(ctx) {
    if (!ctx) return;
    for (var i = 0; i < FIELD_CAP; i++) {
      var f = fieldPool[i];
      if (!f.active) continue;
      var pt = toVis(f.x, f.y, 0);
      var alpha = Math.min(1, f.timer / 0.4);
      ctx.save();
      ctx.globalAlpha = 0.85 * alpha;
      if (f.kind === 'smoke') {
        ctx.fillStyle = 'rgba(130, 155, 185, 0.24)';
        ctx.strokeStyle = '#9db4cc';
        ctx.lineWidth = 2;
        ctx.setLineDash([7, 5]);
        ctx.beginPath(); ctx.arc(pt.x, pt.y, f.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.setLineDash([]);
      } else if (f.kind === 'chrono') {
        ctx.fillStyle = 'rgba(140, 90, 255, 0.14)';
        ctx.strokeStyle = f.star >= 2 ? '#ffd166' : '#c46bff';
        ctx.lineWidth = 2.6;
        ctx.beginPath(); ctx.arc(pt.x, pt.y, f.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      } else if (f.kind === 'singularity') {
        ctx.fillStyle = 'rgba(16, 8, 28, 0.78)';
        ctx.strokeStyle = '#c46bff';
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(pt.x, pt.y, 26 + Math.sin(f.timer * 12) * 4, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.strokeStyle = 'rgba(196, 107, 255, 0.45)';
        ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.arc(pt.x, pt.y, f.r, 0, Math.PI * 2); ctx.stroke();
      } else if (f.kind === 'holo') {
        ctx.fillStyle = 'rgba(77, 255, 136, 0.36)';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 2.4;
        ctx.beginPath(); ctx.arc(pt.x, pt.y, 16, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.strokeStyle = '#4dff88';
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(pt.x, pt.y, 26 + Math.sin(f.timer * 10) * 5, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.restore();
    }

    // 鎏金出场光环（声望 Lv3+）
    if (runSt.gildedEntryTimer > 0 && G.game && G.game.player) {
      var pp = G.game.player;
      var gp = toVis(pp.x, pp.y, pp.z || 0);
      var t = 1 - runSt.gildedEntryTimer / 1.4;
      ctx.save();
      ctx.globalAlpha = (1 - t) * 0.85;
      ctx.strokeStyle = '#ffd86b';
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(gp.x, gp.y, 22 + t * 88, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
  }

  // 大厅实时战力评估器（Q25=A+B 轻量）
  function computeArmoryStats(heroId, mods, trinkets) {
    var base = (G.CFG && G.CFG.player) || { maxHp: 100, moveSpeed: 280, fireRate: 5, damage: 22, projectileCount: 1 };
    var heroes = (G.CFG && G.CFG.heroes) || {};
    var hero = heroes[heroId || 'rifleman'] || heroes.rifleman || { id: 'rifleman', baseProjectiles: 1, fireRateMult: 1, damageMult: 1, critChance: 0.10, critMult: 2.0 };
    var cnt = {};
    var list = (mods || []).concat(trinkets || []);
    var ocShield = 0, subMove = 0, subFire = 0, subDmg = 0, subShield = 0;
    var ocCfg = (G.CFG && G.CFG.meta && G.CFG.meta.overclock) || { shieldPerLevel: 20, statScalePerLevel: 0.25 };
    var shieldBonus = (G.CFG && G.CFG.shield && G.CFG.shield.modBonus) || { white: 10, green: 25, red: 50 };
    var maxShield = 0;
    var chainFire = 0, blastDmg = 0, missileFire = 0;
    for (var i = 0; i < list.length; i++) {
      var it = list[i];
      if (!it || !it.id) continue;
      cnt[it.id] = (cnt[it.id] || 0) + Math.max(1, Math.floor(it.stacks || 1));
      if (it.category === 'mod') {
        maxShield += shieldBonus[it.tier] || 0;
        if (it.tier === 'red') {
          var oc = it.overclock || 0;
          var rm = 1 + oc * ocCfg.statScalePerLevel;
          ocShield += oc * ocCfg.shieldPerLevel;
          if (it.id === 'chain') chainFire += 0.30 * rm;
          if (it.id === 'blast') blastDmg += 0.35 * rm;
          if (it.id === 'missile') missileFire += 0.20 * rm;
          if (it.substat) {
            if (it.substat.key === 'moveSpeed') subMove += it.substat.value;
            else if (it.substat.key === 'fireRate') subFire += it.substat.value;
            else if (it.substat.key === 'damage') subDmg += it.substat.value;
            else if (it.substat.key === 'maxShield') subShield += it.substat.value;
          }
        }
      }
    }
    var c = function (k) { return cnt[k] || 0; };
    var fireMult = 1 + 0.20 * c('fastmag') + 0.15 * c('overclock_mag') + 0.15 * c('chrono_bell') + 0.10 * c('prism') + 0.10 * c('homing') + 0.12 * c('pendant') + chainFire + missileFire + subFire;
    var dmgMult = 1 + 0.20 * c('pierce') + 0.25 * c('reaper') + 0.30 * c('blood_pact') + 0.20 * c('singularity_orb') + blastDmg + subDmg;
    var moveMult = Math.max(0.55, 1 + 0.18 * c('pendant') - 0.12 * c('bag') + subMove);
    var proj = Math.min(14, (hero.baseProjectiles || base.projectileCount || 1) + c('multi'));
    var rawCrit = (hero.id === 'rifleman' ? (hero.critChance || 0.10) : 0) + 0.12 * c('glasses') + 0.12 * c('scythe');
    var critC = Math.min(1.0, rawCrit);
    var critM = Math.min(4.0, (hero.critMult || 2.0) + Math.max(0, rawCrit - 1.0));
    var critExp = 1 + critC * (critM - 1);
    var rate = Math.min(22, base.fireRate * (hero.fireRateMult || 1) * fireMult);
    var dmg = base.damage * (hero.damageMult || 1) * dmgMult;
    var hp = Math.max(1, Math.floor((base.maxHp + 25 * c('bag')) * Math.pow(0.85, c('blood_pact'))));
    var shield = maxShield + ocShield + subShield + 30 * c('shrimp') + 15 * c('ceramic_plate');
    var takenMult = (1 + 0.15 * c('ring'));
    var ehp = Math.round((hp + shield) / takenMult);
    var dps = Math.round(dmg * proj * rate * critExp);
    return {
      dps: dps,
      critExp: Math.round(critExp * 100) / 100,
      critPct: Math.round(critC * 100),
      ehp: ehp,
      hp: hp,
      shield: shield,
      moveSpeed: Math.round(base.moveSpeed * moveMult)
    };
  }

  G.M17Arsenal = {
    WHITE_STARTER_IDS: WHITE_STARTER_IDS,
    resetRun: resetRun,
    applyPassiveStats: applyPassiveStats,
    registerHooks: registerHooks,
    update: update,
    draw: draw,
    onPlayerDash: onPlayerDash,
    onPlayerDoubleJump: onPlayerDoubleJump,
    onPlayerHurt: onPlayerHurt,
    isPlayerInvuln: isPlayerInvuln,
    getMoveSpeedMult: getMoveSpeedMult,
    getBulletDamageTakenMult: getBulletDamageTakenMult,
    getEnemyTimeScaleAt: getEnemyTimeScaleAt,
    getHoloDecoy: getHoloDecoy,
    upgradeHeldRedViaCrystal: upgradeHeldRedViaCrystal,
    getRedStar: getRedStar,
    getRedStarSuffix: getRedStarSuffix,
    getNewRedDesc: getNewRedDesc,
    getChainStarBonus: getChainStarBonus,
    getBlastStarRadiusMult: getBlastStarRadiusMult,
    getMissileStarExtra: getMissileStarExtra,
    getDimSwitchCdMult: getDimSwitchCdMult,
    getDimSurgeBonusSec: getDimSurgeBonusSec,
    getDimCounterBonus: getDimCounterBonus,
    getHighGroundBonus: getHighGroundBonus,
    getBlackFlashChanceBonus: getBlackFlashChanceBonus,
    getBlackFlashMultBonus: getBlackFlashMultBonus,
    getParryDmgMult: getParryDmgMult,
    recordStrippedStacks: recordStrippedStacks,
    getPrestigePoints: function () { return prestige.points; },
    getPrestigeLevel: getPrestigeLevel,
    getPrestigeLabel: getPrestigeLabel,
    getNextMilestone: getNextMilestone,
    getInsuranceDiscountMult: getInsuranceDiscountMult,
    hasGoldWeaponSkin: hasGoldWeaponSkin,
    getStarterWhiteId: getStarterWhiteId,
    setStarterWhiteId: setStarterWhiteId,
    getBonusStimCount: getBonusStimCount,
    getPreloadStim: getPreloadStim,
    setPreloadStim: setPreloadStim,
    computeArmoryStats: computeArmoryStats,
    getRedCrystals: function () { return runSt.redCrystals; }
  };
})(window.G = window.G || {});
