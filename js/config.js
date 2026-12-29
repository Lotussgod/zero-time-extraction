(function () {
  var G = (window.G = window.G || {});

  // 全局互斥状态：'LOBBY' | 'PLAYING' | 'INVENTORY' | 'FURNACE' | 'CORE_PICK' | 'EXTRACTED' | 'DEAD'
  G.state = 'LOBBY';
  G.nextUid = 1;
  G.raidSettled = true;

  // 统一敌对目标唯一 uid 生成器（普通怪/精英怪 与 AI 掠夺者共用，防 hitSet 撞车）
  var _hostileUidSeq = 1;
  G.nextHostileUid = function () {
    return _hostileUidSeq++;
  };

  // M7.0 分品阶战备槽（1红核心 / 2绿战术 / 2白基础）与全链路清洗入口
  var SLOT_MOD_RANK = { red: 3, green: 2, white: 1 };
  G.getSlotCaps = function () {
    return (G.CFG && G.CFG.slotCaps) || { red: 1, green: 2, white: 2 };
  };
  G.countModsByQuality = function (list) {
    var counts = { red: 0, green: 0, white: 0 };
    if (!list) return counts;
    for (var i = 0; i < list.length; i++) {
      var it = list[i];
      if (!it) continue;
      var q = it.quality || it.tier || 'white';
      if (q === 'red' || q === 'green' || q === 'white') counts[q] += 1;
    }
    return counts;
  };
  G.canEquipCombatMod = function (list, quality) {
    var q = quality || 'white';
    var caps = G.getSlotCaps();
    var cap = caps[q] || 0;
    if (cap <= 0) return false;
    var counts = G.countModsByQuality(list);
    return (counts[q] || 0) < cap;
  };
  G.enforceSlotCaps = function (list, overflowList, opts) {
    var overflow = [];
    if (!list || !list.length) return overflow;
    var sortByOc = !!(opts && opts.sortByOverclock);
    var clearInsured = !opts || opts.clearInsured !== false;
    var caps = G.getSlotCaps();
    var tagged = [];
    for (var i = 0; i < list.length; i++) {
      tagged.push({ item: list[i], idx: i });
    }
    tagged.sort(function (a, b) {
      var qa = a.item ? (a.item.quality || a.item.tier || 'white') : 'white';
      var qb = b.item ? (b.item.quality || b.item.tier || 'white') : 'white';
      var ra = SLOT_MOD_RANK[qa] || 0;
      var rb = SLOT_MOD_RANK[qb] || 0;
      if (ra !== rb) return rb - ra;
      if (sortByOc) {
        var oa = (a.item && a.item.overclock) || 0;
        var ob = (b.item && b.item.overclock) || 0;
        if (oa !== ob) return ob - oa;
      }
      return a.idx - b.idx;
    });
    var kept = [];
    var used = { red: 0, green: 0, white: 0 };
    for (var j = 0; j < tagged.length; j++) {
      var it = tagged[j].item;
      if (!it) continue;
      var q = it.quality || it.tier || 'white';
      var cap = caps[q] || 0;
      if ((q === 'red' || q === 'green' || q === 'white') && used[q] < cap) {
        used[q] += 1;
        kept.push(it);
      } else {
        if (clearInsured) it.insured = false;
        overflow.push(it);
        if (overflowList) overflowList.push(it);
      }
    }
    list.length = 0;
    for (var k = 0; k < kept.length; k++) list.push(kept[k]);
    return overflow;
  };

  // 预留事件钩子：供 M2.5-M4 构筑词条与事件系统接入
  G.hooks = {
    onFire: [],
    onHit: [],
    onKill: []
  };

  G.emit = function (name, payload) {
    var list = G.hooks[name];
    if (!list || !list.length) return;
    for (var i = 0; i < list.length; i++) {
      list[i](payload);
    }
  };

  // 全量数值配置表
  G.CFG = {
    superhot: {
      enabled: true,
      pureMode: true,
      raidDuration: 180,
      doublePhaseSec: 60,
      beaconForceSec: 60,
      idleScale: 0.045,
      aimScale: 0.075,
      fireImpulseSec: 0.20,
      dashImpulseSec: 0.24
    },

    collapse: {
      enabled: true,
      duration: 180,
      warnLead: 10,
      outsideDpsPct: 0.05,
      idleScale: 0.12
    },

    world: {
      width: 2160,
      height: 2160,
      gridSize: 80,
      voidColor: '#d7dfe9',
      floorColor: '#e8edf4',
      gridColor: 'rgba(24, 34, 52, 0.06)',
      gridMajorColor: 'rgba(24, 34, 52, 0.12)',
      borderColor: '#e54860',
      borderWidth: 3.5
    },

    camera: {
      smooth: 9.5,
      lookAhead: 42
    },

    player: {
      radius: 16,
      maxHp: 100,
      moveSpeed: 300,
      firingMoveMult: 0.88, // 开火时每帧动态乘系数，严禁写入 recalcStats()
      fireRate: 6.2,        // 每秒射击次数
      damage: 24,
      projectileCount: 1,
      ricochet: 0,
      hurtInvuln: 0.5,
      color: '#38e8ff',
      coreColor: '#e6ffff'
    },

    dash: {
      speed: 880,
      duration: 0.16,
      invulnDuration: 0.24,
      cooldown: 1.05,
      afterimageInterval: 0.028,
      afterimageLife: 0.22
    },

    bullet: {
      speed: 920,
      radius: 4.5,
      life: 1.15,
      spreadAngle: 0.13,
      ricochetRange: 300,
      color: '#ffe46b',
      glowColor: 'rgba(255, 210, 74, 0.55)'
    },

    enemyBullet: {
      speed: 370,
      radius: 6,
      life: 2.6,
      damage: 14,
      color: '#ff5277',
      coreColor: '#ffd4df'
    },

    enemies: {
      melee: {
        radius: 15,
        hp: 58,
        speed: 172,
        contactDamage: 16,
        color: '#ff4d5a',
        accent: '#ff9ca3',
        knockbackResist: 0.0
      },
      ranged: {
        radius: 17,
        hp: 46,
        speed: 122,
        contactDamage: 10,
        preferDist: 330,
        retreatDist: 210,
        fireCooldown: 2.1,
        telegraphTime: 0.35,
        color: '#b45cff',
        accent: '#e3b8ff',
        knockbackResist: 0.15
      },
      aegis: {
        radius: 19,
        hp: 96,
        speed: 106,
        contactDamage: 18,
        color: '#1e293b',
        accent: '#f5c242',
        knockbackResist: 0.72
      },
      sniper: {
        radius: 16,
        hp: 44,
        speed: 112,
        contactDamage: 10,
        preferDist: 470,
        retreatDist: 300,
        fireCooldown: 2.75,
        telegraphTime: 1.05,
        color: '#ff1e3c',
        accent: '#fff1b8',
        knockbackResist: 0.18
      },
      rammer: {
        radius: 15,
        hp: 48,
        speed: 158,
        contactDamage: 22,
        color: '#ff5a1f',
        accent: '#ffd86b',
        knockbackResist: 0.25
      },
      separationForce: 150
    },

    wave: {
      initialDelay: 0.6,
      betweenWavesDelay: 3.0,
      baseCount: 5,
      countPerWave: 3,
      spawnIntervalBase: 1.15,
      spawnIntervalMin: 0.34,
      spawnIntervalStep: 0.055,
      spawnMargin: 110,
      maxAlive: 36,
      rangedStartWave: 2,
      rangedBaseRatio: 0.16,
      rangedMaxRatio: 0.34,
      hpExpBase: 1.28,
      dmgScalePerWave: 0.10,
      speedScalePerWave: 0.04,
      speedScaleMax: 1.38
    },

    feel: {
      hitFlashTime: 0.06,
      knockbackForce: 210,
      knockbackDecay: 11,
      shakeFire: 1.4,
      shakeHit: 2.6,
      shakeKill: 5.5,
      shakePlayerHit: 9.5,
      shakeDecay: 28,
      hitParticles: 5,
      killParticles: 14,
      muzzleParticles: 3,
      damageTextLife: 0.62,
      damageTextRise: 52
    },

    audio: {
      enabled: true,
      throttleMs: 40
    },

    bgmFile: ''   // 本地真琴 BGM：填 'bgm.mp3' 启用，留空走内置钢琴
  };

  // M2.5：搜刮 / 双轨背包 / 掉率保底 / 红装发动机参数（全部集中于此）
  G.CFG.loot = {
    inset: 120,              // 箱子与掉落/弹出物离地图边界的内缩距离
    carryBase: 8,            // 撤离物资包初始负重软上限
    hardCarryExtra: 10,      // 硬上限额外冗余（hardMaxWeight = maxWeight + 10）
    overweightMoveMult: 0.65,// 超重每帧动态移速倍率（严禁写入 recalcStats）
    overweightMinMoveRatio: 0.35, // 超重最终实际移速保底（基础移速比例）
    overweightDashWarnCd: 0.6,// 超重禁用冲刺飘字节流冷却（秒）
    combatModSlots: 5,       // 战备模组槽上限（不占负重）
    jewelrySlots: 2,         // 紫首饰槽上限（负重 0）
    pickupRange: 92,         // 地面精准锁框与拾取半径
    dropCap: 40,             // 地面掉落物上限（白->绿->紫淘汰，永不删红）
    ejectDist: 60,           // 盲换装超重向外弹出距离
    ejectIgnoreTime: 0.6,    // 弹出物防误重捡冷却
    minFireInterval: 0.06,   // 射击间隔下限（秒）
    minMoveRatio: 0.4,       // 移速下限（基础值比例）

    // 备用模组入撤离物资包时的估值标价
    modValue: { white: 800, green: 3500, red: 18000 },

    chestStart: 7,
    chestMax: 8,
    chestOpenRadius: 68,
    chestOpenTime: 1.0,
    chestMinGap: 200,
    chestSafeRadius: 210,
    chest: {
      tier: { white: 0.62, green: 0.37, red: 0.01 },
      modChance: 0.50,
      jewelryChance: 0.25
    },
    mob: {
      dropChance: 0.04,
      weights: { whiteMod: 0.62, whiteValuable: 0.30, greenMod: 0.08 }
    },
    elite: {
      dropChance: 0.70,
      tier: { green: 0.95, red: 0.05 },
      modChance: 0.50,
      jewelryChance: 0.45,
      pityThreshold: 2,      // 连续 2 只未出红，则第 3 只必出红
      hpMult: 7,
      hpExpBase: 1.55,
      dmgScalePerWave: 0.18,
      shieldStartWave: 2,
      shieldRatio: 0.35,
      radiusMult: 1.6,
      speedMult: 0.8,
      damageMult: 1.3,
      knockbackResist: 0.6,
      color: '#ffb020',
      accent: '#fff0b0'
    },

    // 红装 BD 发动机参数
    chain: { fireRateBonus: 0.30, damageRatio: 0.90, baseJumps: 4, jumpsPerStack: 2, range: 260 },
    blast: { damageBonus: 0.35, radius: 100, radiusPerStack: 22, maxRadius: 210, damageRatio: 0.55, stackBonus: 0.35 },
    wisp: { radius: 135, radiusPerStack: 28, maxRadius: 260, damageRatio: 1.40, stackBonus: 0.65 },
    missile: { fireRateBonus: 0.20, every: 2, perStack: 3, damageRatio: 1.00, speed: 740, life: 2.2, turn: 7.5, range: 900, spread: 0.38 },
    homing: { base: 2.2, perStack: 1.0, max: 6, range: 380 }
  };

  // M3：手瞄软吸附 / 战备品质护盾 / 5:1 熔炉 / AI 掠夺者与自选核心 / 撤离信标与红光通缉
  G.CFG.aim = {
    magnetRadius: 55,
    maxDeflectRad: (12 * Math.PI) / 180,
    raiderPriorityBonus: 12,
    elitePriorityBonus: 10
  };

  G.CFG.shield = {
    modBonus: { white: 10, green: 25, red: 50 },
    regenDelay: 4.0,
    regenMinRate: 10,
    regenMaxRatio: 0.15
  };

  G.CFG.m3 = {
    furnace: {
      minDist: 350,
      maxDist: 550,
      inset: 160,
      interactRadius: 95,
      radius: 26,
      cost: 5
    },
    raider: {
      startWave: 3,
      waveInterval: 2,
      maxNormal: 2,
      maxWanted: 4,
      inset: 80,
      radius: 17,
      baseHp: 115,
      baseShield: 50,
      expBase: 1.38,
      shieldRegenDelay: 5.0,
      shieldRegenRate: 12,
      speed: 205,
      huntSpeedMult: 1.12,
      huntFarDistOffset: 240,
      huntFarSpeedMult: 1.35,
      engageRange: 520,
      disengageRange: 640,
      minRange: 260,
      maxRange: 380,
      chestLootTime: 1.5,
      lootPickupRange: 42,
      telegraphTime: 0.35,
      telegraphLockTail: 0.15,
      burstCount: 3,
      burstInterval: 0.11,
      fireCooldownMin: 1.85,
      fireCooldownMax: 2.35,
      bulletSpeed: 420,
      bulletRadius: 5.5,
      bulletDamage: 13,
      bulletLife: 2.2,
      dashSpeed: 640,
      dashDuration: 0.15,
      dashCooldown: 3.2,
      redChanceWave4: 0.18,
      spawnMinPlayerDist: 550,
      reinforceMinDist: 650,
      airdropCount: 2,
      airdropMinOffset: 380,
      airdropMaxOffset: 520,
      airdropInset: 120,
      airdropDelay: 0.7
    },
    beacon: {
      startWave: 2,
      nextWaveStep: 2,
      minPlayerDist: 460,
      maxPlayerDist: 760,
      minFurnaceDist: 200,
      inset: 240,
      radius: 180,
      chargeTime: 8.0,
      wantedChargeTime: 10.5,
      decayRate: 0.5,
      outZoneMinionSpeedMult: 1.05,
      ambushHalfRatio: 0.5,
      ambushResetEps: 0.02,
      ambushBaseCount: 4,
      ambushCountPerWave: 1,
      ambushMaxCount: 8,
      ambushHpMult: 2.0,
      ambushAirdropDelay: 0.65,
      ambushRingMinOffset: 110,
      ambushRingMaxOffset: 240,
      ambushInset: 90,
      continueHealRatio: 0.30,
      continueProtectTime: 1.5
    }
  };

  // M4：局外军械库 / 现金保险 / 红色模组副词条与同名超频
  G.CFG.meta = {
    saveKey: 'roguelike_extraction_save_v1',
    schemaVersion: 1,
    initialCash: 3000,
    reforgeCost: 3000,
    insuranceCost: { white: 300, green: 1500, red: 8000, trinket: 2000 },
    sellPrice: { white: 800, green: 3500, red: 18000, trinket: 3000 },
    overclock: {
      maxLevel: 3,
      shieldPerLevel: 20,
      statScalePerLevel: 0.25,
      chainJumpsPerLevel: 1,
      blastRadiusPctPerLevel: 0.15,
      missileCountPerLevel: 1,
      insurancePerLevel: 2000,
      costs: [5000, 12000, 25000]
    },
    redSubstats: [
      { key: 'moveSpeed', label: '疾步 +12%移速', value: 0.12 },
      { key: 'fireRate', label: '过频 +15%攻速', value: 0.15 },
      { key: 'damage', label: '穿甲 +18%伤害', value: 0.18 },
      { key: 'maxShield', label: '复合 +35最大护盾', value: 35 },
      { key: 'dashCd', label: '冷凝 -18%冲刺CD', value: 0.18 }
    ]
  };

  // M7.0：分品阶战备槽配额、两段式独立掉率表、三档难度只读配置
  G.CFG.slotCaps = { red: 1, green: 2, white: 2 };
  G.CFG.dropTables = {
    chest:    { white: 58, green: 20, valuable: 19, purple: 2.4, red: 0.6 },
    elite:    { white: 48, green: 26, valuable: 21, purple: 3.5, red: 1.5 },
    blackbox: { valuable: 46, purple: 24, green: 26, red: 4 },
    bounty:   { green: 42, valuable: 42, purple: 12, red: 4 },
    raider:   { green: 42, valuable: 40, purple: 13, red: 5 },
    core:     { green: 52, valuable: 32, purple: 12, red: 4 },
    mob:      { white: 62, valuable: 30, green: 8 },
    bossGuaranteed: { purple: 55, valuable: 45 }
  };
  G.CFG.dropWaveRedStep = 0.15;
  G.CFG.dropWaveRedMax = 1.5;
  G.CFG.valuableWeights = {
    mob:      { battery: 100 },
    chest:    { battery: 72, hdd: 26.5, qcore: 1.5 },
    elite:    { battery: 48, hdd: 48, qcore: 4 },
    blackbox: { hdd: 86, qcore: 14 },
    bounty:   { hdd: 88, qcore: 12 },
    raider:   { hdd: 86, qcore: 14 },
    core:     { hdd: 92, qcore: 8 },
    bossGuaranteed: { hdd: 45, qcore: 55 }
  };

  G.CFG.defaultDifficulty = 'normal';
  G.CFG.difficultyOrder = ['normal', 'hazard', 'nightmare'];
  G.CFG.difficulties = {
    normal: {
      id: 'normal', name: '普通', en: 'NORMAL', color: '#4ef2ff',
      enemyHpMult: 1.0, enemyDmgMult: 1.0, redMult: 1.0, valuableMult: 1.0,
      extraWantedRaiders: 0, wantedChargeTime: 12.0, bossRedChance: 0.20,
      desc: '标准战区 · 敌方 1.0x · 变卖 1.0x · 红率 1.0x'
    },
    hazard: {
      id: 'hazard', name: '险境', en: 'HAZARD', color: '#ffae34',
      enemyHpMult: 1.35, enemyDmgMult: 1.35, redMult: 1.35, valuableMult: 1.35,
      extraWantedRaiders: 1, wantedChargeTime: 12.0, bossRedChance: 0.35,
      desc: '高危收容 · 敌方 1.35x · 通缉+1掠夺者 · 变卖 1.35x · 红率 1.35x'
    },
    nightmare: {
      id: 'nightmare', name: '噩梦', en: 'NIGHTMARE', color: '#ff3654',
      enemyHpMult: 1.8, enemyDmgMult: 1.8, redMult: 1.8, valuableMult: 1.8,
      extraWantedRaiders: 1, wantedChargeTime: 14.0, bossRedChance: 0.55,
      desc: '极限失控 · 敌方 1.8x · 通缉充能 14s · 变卖 1.8x · 红率 1.8x'
    }
  };
  G.getDifficultyId = function () {
    var id = (G.Stash && G.Stash.getDifficulty) ? G.Stash.getDifficulty() : (G.CFG.defaultDifficulty || 'normal');
    return (G.CFG.difficulties && G.CFG.difficulties[id]) ? id : 'normal';
  };
  G.getDifficultyCfg = function () {
    var id = G.getDifficultyId();
    return (G.CFG.difficulties && G.CFG.difficulties[id]) || G.CFG.difficulties.normal;
  };

  // M4.5：三大英雄白值、武器差异与专属被动配置
  G.CFG.defaultHero = 'rifleman';
  G.CFG.heroOrder = ['archer', 'rifleman', 'commando', 'sentry'];
  G.CFG.heroes = {
    archer: {
      id: 'archer',
      name: '弓箭手',
      visual: 'bow',
      accent: '#4ef2ff',
      weaponDesc: '3连穿透箭 · ±9.5°收束 · 自带1穿 · 弹速1.22x',
      passiveName: '灵影虚化',
      passiveDesc: '每 11.5s 触发 2.2s 无敌(+22%移速) · 擦弹自动回 2.5% 生命',
      baseProjectiles: 3,
      basePierce: 1,
      spreadDeg: 9.5,
      fireRateMult: 0.68,
      damageMult: 0.70,
      rangeMult: 1.15,
      bulletSpeedMult: 1.22,
      maxRange: 0,
      phaseCooldown: 11.5,
      phaseDuration: 2.2
    },
    rifleman: {
      id: 'rifleman',
      name: '枪兵',
      visual: 'rifle',
      accent: '#ffe46b',
      weaponDesc: '精密步枪 · 站定单点 0.6s 锁焦3.2x必爆 · 连射1.4x压制',
      passiveName: '静狙锁焦',
      passiveDesc: '站定 0.6s 锁焦必爆(3.2x伤+2穿)；锁焦击杀回 2.5% 生命并减 45% 冲刺 CD',
      baseProjectiles: 1,
      spreadDeg: 1.5,
      fireRateMult: 1.40,
      damageMult: 0.84,
      rangeMult: 1.0,
      bulletSpeedMult: 1.05,
      maxRange: 0,
      critChance: 0.14,
      critMult: 2.0
    },
    commando: {
      id: 'commando',
      name: '敢死队',
      visual: 'shotgun',
      accent: '#ff9a3d',
      weaponDesc: '5丸重型霰弹 · ±17°收束 · 390px射程 · 1.6x强击退',
      passiveName: '重甲绝境',
      passiveDesc: '生命上限 +15%（更抗集火）；致命伤(含黑区侵蚀)免死回 45% 生命并清弹震退',
      baseProjectiles: 5,
      hpMult: 1.15,
      spreadDeg: 17,
      fireRateMult: 0.72,
      damageMult: 0.48,
      rangeMult: 1.0,
      bulletSpeedMult: 1.05,
      maxRange: 390,
      reviveHpRatio: 0.45,
      reviveInvuln: 1.35,
      reviveClearRadius: 260,
      reviveKnockRadius: 240
    },
    sentry: {
      id: 'sentry',
      name: '哨兵 · 虚无',
      visual: 'sentry',
      accent: '#ffd24a',
      weaponDesc: '虚无射线 · ±1.5° · 射速 1.15x · 高风险技能爆发',
      passiveName: '虚无侵蚀 · 滞空飞行',
      passiveDesc: '长按[Space]虚空滞空飞行(最多1s · 越障/躲陷阱) · [F/V]降维爆伤 · [Q]蓄力死光',
      baseProjectiles: 1,
      spreadDeg: 1.5,
      fireRateMult: 1.15,
      damageMult: 0.76,
      rangeMult: 1.1,
      bulletSpeedMult: 1.1,
      maxRange: 0
    }
  };

  // M8.0：三大豪赌设施配置（山之祭坛 / 3D 打印机 / 月球腐化舱）
  G.CFG.shrines = {
    minGap: 260,
    inset: 240,
    minCenterDist: 420,
    maxCenterDist: 1250,
    interactRadius: 110,
    interactCd: 0.45,
    mountainMax: 3,
    printerMax: 3,
    lunarMax: 2,
    glassMaxMult: 64,
    redPrinterWave: 4,
    redPrinterChance: 0.15,
    printerDropDist: 52
  };

  // V13 / M9.0：局内主动战术装置配置（零永久数值膨胀 · 快捷键 R）
  G.CFG.defaultTactical = 'emp';
  G.CFG.tacticalOrder = ['emp', 'aegis', 'stim'];
  G.CFG.tacticals = {
    emp: {
      id: 'emp',
      name: 'EMP 脉冲发生器',
      shortName: 'EMP 脉冲',
      en: 'EMP PULSE',
      accent: '#4ef2ff',
      cooldown: 18.0,
      radius: 300,
      slowDuration: 2.2,
      slowMult: 0.5,
      dmgMult: 1.8,
      knockForce: 460,
      desc: '清除 300px 内全部敌方弹幕，震退普通怪并施加 2.2s 强减速，造成 180% 攻击力电磁伤害'
    },
    aegis: {
      id: 'aegis',
      name: '纳米护盾电容',
      shortName: '纳米电容',
      en: 'AEGIS SURGE',
      accent: '#6bf3ff',
      cooldown: 20.0,
      restoreMin: 35,
      restoreRatio: 0.50,
      barrierAmount: 45,
      barrierDuration: 3.5,
      invulnTime: 0.45,
      desc: '归零回盾延迟并赋予 0.45s 保护，回复 50% 护盾（至少 35 点）；溢出或无盾上限时转为 3.5s 临时屏障（至多 45 点）'
    },
    stim: {
      id: 'stim',
      name: '肾上腺素刺激针',
      shortName: '刺激针',
      en: 'COMBAT STIM',
      accent: '#ffd86b',
      cooldown: 16.0,
      duration: 4.5,
      speedMult: 1.25,
      fireRateMult: 1.28,
      healRatio: 0.20,
      overweightDashCharges: 1,
      desc: '持续 4.5s 动态移速 +25%、射速 +28%、平滑回复 20% 生命，期间允许超重状态强行冲刺 1 次'
    }
  };

  // WebAudio 拟真街机合成音效引擎（共享防破音动态压缩总线 + 独立音量/静音 + 四英雄武器音色 + 微音高随机化）
  var sfxCtx = null;
  var sfxBus = null;
  var lastPlayed = {};
  var SFX_MUTE_KEY = 'relic_sfx_muted';
  var SFX_VOL_KEY = 'relic_sfx_vol';
  var sfxMuted = false;
  var sfxVolume = 0.85;
  var sfxPrefLoaded = false;

  var throttledKeys = {
    hit: true, hitShield: true, chain: true, blast: true, void: true,
    shoot: true, shootRifle: true, shootBow: true, shootSentry: true, shotgun: true, raiderShoot: true,
    enemyDie: true, eliteDie: true, playerHurt: true, dash: true, jump: true, land: true, lowHpBeat: true,
    shieldBreak: true, alarm: true, crit: true, eventAlert: true, eventDone: true, bossAlert: true,
    shrine: true, printer: true, glass: true, voidFlatten: true, voidScope: true, voidSnipe: true,
    tacticalEmp: true, tacticalAegis: true, tacticalStim: true, woodBreak: true,
    dimSwitch3d: true, dimSwitch25d: true, dimSwitch1d: true, chainPull: true, grazeParry: true,
    decodeTick1: true, decodeTick2: true, decodeTick3: true, decodeRedChord: true, fusion: true,
    shieldFuse: true, salvageDone: true, blackFlash: true, rouletteTick: true, downSlam: true,
    beltUse: true, comboUp: true, uiHover: true, uiClick: true,
    timeFreeze: true, timeResume: true, glassShatter: true
  };

  function loadSfxPref() {
    if (sfxPrefLoaded) return;
    sfxPrefLoaded = true;
    try {
      sfxMuted = window.localStorage.getItem(SFX_MUTE_KEY) === '1';
      var rawV = window.localStorage.getItem(SFX_VOL_KEY);
      if (rawV !== null && rawV !== '') {
        var pv = parseFloat(rawV);
        if (isFinite(pv)) sfxVolume = Math.max(0, Math.min(1, pv));
      }
    } catch (e) {}
  }

  function saveSfxPref() {
    try {
      window.localStorage.setItem(SFX_MUTE_KEY, sfxMuted ? '1' : '0');
      window.localStorage.setItem(SFX_VOL_KEY, String(Math.round(sfxVolume * 100) / 100));
    } catch (e) {}
  }

  function ensureSfxBus(ctx) {
    if (sfxBus && sfxBus.ctx === ctx) return sfxBus;
    try {
      var master = ctx.createGain();
      loadSfxPref();
      master.gain.value = sfxMuted ? 0 : sfxVolume;
      var shelf = ctx.createBiquadFilter();
      shelf.type = 'lowshelf';
      shelf.frequency.value = 125;
      shelf.gain.value = 2.4;
      var comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.knee.value = 16;
      comp.ratio.value = 6;
      comp.attack.value = 0.003;
      comp.release.value = 0.12;
      master.connect(shelf);
      shelf.connect(comp);
      comp.connect(ctx.destination);
      sfxBus = { ctx: ctx, master: master, shelf: shelf, comp: comp };
      return sfxBus;
    } catch (e) {
      sfxBus = null;
      return null;
    }
  }

  function syncSfxBusGain() {
    if (!sfxBus || !sfxBus.master) return;
    try {
      var now = sfxBus.ctx.currentTime;
      sfxBus.master.gain.cancelScheduledValues(now);
      sfxBus.master.gain.setValueAtTime(sfxBus.master.gain.value, now);
      sfxBus.master.gain.linearRampToValueAtTime(sfxMuted ? 0 : sfxVolume, now + 0.03);
    } catch (e) {}
  }

  function jitter(base, pct) {
    var p = pct || 0.04;
    return base * (1 + (Math.random() * 2 - 1) * p);
  }

  function tone(ctx, freqStart, freqEnd, duration, type, volume, delay, attack) {
    var dest = (ensureSfxBus(ctx) && sfxBus.master) || ctx.destination;
    var t0 = ctx.currentTime + (delay || 0);
    var atk = Math.max(0.002, attack || 0.005);
    var dur = Math.max(duration, atk + 0.008);
    var osc = ctx.createOscillator();
    var gain = ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(Math.max(30, freqStart), t0);
    if (freqEnd && freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), t0 + dur);
    }
    gain.gain.setValueAtTime(0.0008, t0);
    gain.gain.linearRampToValueAtTime(Math.max(0.001, volume), t0 + atk);
    gain.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);
    osc.connect(gain);
    gain.connect(dest);
    osc.start(t0);
    osc.stop(t0 + dur + 0.025);
  }

  // 懒加载缓存 1 份可复用白噪声 AudioBuffer（全引擎共用，零每帧分配）
  var noiseBuf = null;
  function getNoiseBuf(ctx) {
    if (noiseBuf && noiseBuf.sampleRate === ctx.sampleRate) return noiseBuf;
    var len = Math.floor(ctx.sampleRate * 0.65);
    noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    var d = noiseBuf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return noiseBuf;
  }

  function noise(ctx, duration, volume, delay, fType, fStart, fEnd, q, attack) {
    var dest = (ensureSfxBus(ctx) && sfxBus.master) || ctx.destination;
    var t0 = ctx.currentTime + (delay || 0), atk = Math.max(0.002, attack || 0.003);
    var tEnd = t0 + Math.max(duration, atk + 0.01);
    var src = ctx.createBufferSource(), filt = ctx.createBiquadFilter(), gain = ctx.createGain();
    src.buffer = getNoiseBuf(ctx); src.loop = true;
    filt.type = fType || 'bandpass'; filt.Q.value = q || 1;
    filt.frequency.setValueAtTime(Math.max(40, fStart || 1200), t0);
    if (fEnd && fEnd !== fStart) filt.frequency.exponentialRampToValueAtTime(Math.max(40, fEnd), tEnd);
    gain.gain.setValueAtTime(0.0008, t0);
    gain.gain.linearRampToValueAtTime(Math.max(0.001, volume), t0 + atk);
    gain.gain.exponentialRampToValueAtTime(0.0008, tEnd);
    src.connect(filt); filt.connect(gain); gain.connect(dest);
    src.start(t0, Math.random() * 0.45); src.stop(tEnd + 0.03);
  }

  G.SFX = {
    getCtx: function () { return sfxCtx; },
    isMuted: function () { loadSfxPref(); return sfxMuted; },
    getVolume: function () { loadSfxPref(); return sfxVolume; },
    setMuted: function (m) {
      loadSfxPref();
      sfxMuted = !!m;
      saveSfxPref();
      syncSfxBusGain();
    },
    toggleMute: function () {
      loadSfxPref();
      sfxMuted = !sfxMuted;
      saveSfxPref();
      syncSfxBusGain();
      return sfxMuted;
    },
    setVolume: function (v) {
      loadSfxPref();
      var nv = Math.max(0, Math.min(1, Number(v)));
      if (!isFinite(nv)) return;
      sfxVolume = nv;
      if (nv > 0.005 && sfxMuted) sfxMuted = false;
      saveSfxPref();
      syncSfxBusGain();
    },
    unlock: function () {
      if (!G.CFG.audio.enabled) return;
      try {
        if (!sfxCtx) {
          var AudioCtor = window.AudioContext || window.webkitAudioContext;
          if (!AudioCtor) return;
          sfxCtx = new AudioCtor();
          ensureSfxBus(sfxCtx);
        }
        if (sfxCtx.state === 'suspended') {
          var p = sfxCtx.resume();
          if (p && typeof p.then === 'function') p.then(null, function () {});
        }
      } catch (err) {
        sfxCtx = null;
      }
    },

    play: function (key, opts) {
      loadSfxPref();
      if (!G.CFG.audio.enabled || sfxMuted || sfxVolume <= 0.001 || !sfxCtx || sfxCtx.state !== 'running') return;
      try {
        ensureSfxBus(sfxCtx);
        var now = sfxCtx.currentTime, lp = lastPlayed[key];
        if (throttledKeys[key] && lp != null && now >= lp) {
          var gap = key === 'alarm' ? 0.24
            : (key === 'lowHpBeat' ? 0.82
            : (key === 'uiHover' ? 0.065
            : (key === 'shootRifle' || key === 'shoot' ? 0.055
            : (key === 'shotgun' ? 0.085
            : (key === 'enemyDie' ? 0.05
            : (G.CFG.audio.throttleMs || 38) / 1000)))));
          if (now - lp < gap) return;
        }
        lastPlayed[key] = now;
        var pm = (opts && opts.pitch > 0.2) ? opts.pitch : 1.0;

        if (key === 'shoot' || key === 'shootRifle') {
          // 枪兵步枪：清晰利落的高辨识度点射枪声（中低频膛压 + 清脆击针瞬态 + 短促定向破空，绝不被 BGM 掩盖）
          var rj = jitter(1, 0.045) * pm;
          tone(sfxCtx, 310 * rj, 92 * rj, 0.085, 'triangle', 0.22, 0, 0.002);
          tone(sfxCtx, 1080 * rj, 260 * rj, 0.058, 'sawtooth', 0.115, 0, 0.002);
          noise(sfxCtx, 0.064, 0.195, 0, 'bandpass', 2450 * rj, 960 * rj, 0.9, 0.002);
          tone(sfxCtx, 1920 * rj, 1280 * rj, 0.026, 'triangle', 0.052, 0.014, 0.002);
        } else if (key === 'shootBow') {
          // 弓箭手能量弓：弓弦回弹颤音 + 等离子箭簇呼啸 + 晶亮泛音
          var bj = jitter(1, 0.05) * pm;
          tone(sfxCtx, 520 * bj, 1020 * bj, 0.062, 'triangle', 0.15, 0, 0.003);
          tone(sfxCtx, 980 * bj, 360 * bj, 0.095, 'sine', 0.135, 0.02, 0.004);
          noise(sfxCtx, 0.075, 0.115, 0, 'bandpass', 2600 * bj, 5000 * bj, 3.0, 0.003);
          tone(sfxCtx, 1760 * bj, 1320 * bj, 0.06, 'sine', 0.055, 0.005, 0.002);
        } else if (key === 'shootSentry') {
          // 哨兵·虚无：黄金五度虚空射线谐振 + 高频晶体折跃
          var sj = jitter(1, 0.035) * pm;
          tone(sfxCtx, 660 * sj, 310 * sj, 0.085, 'triangle', 0.145, 0, 0.002);
          tone(sfxCtx, 990 * sj, 495 * sj, 0.078, 'sine', 0.105, 0, 0.002);
          noise(sfxCtx, 0.05, 0.095, 0, 'bandpass', 3600 * sj, 1800 * sj, 1.5, 0.002);
          tone(sfxCtx, 1980 * sj, 1480 * sj, 0.042, 'sine', 0.052, 0.01, 0.002);
        } else if (key === 'shotgun') {
          // 敢死队重型霰弹：沉稳厚重但克制的低频闷响（去掉刺耳高频白噪与过长拖尾，连续开火不吵耳）
          var gj = jitter(1, 0.04) * pm;
          tone(sfxCtx, 132 * gj, 42 * gj, 0.125, 'sine', 0.145, 0, 0.003);
          tone(sfxCtx, 225 * gj, 74 * gj, 0.075, 'triangle', 0.092, 0, 0.002);
          noise(sfxCtx, 0.11, 0.088, 0.004, 'lowpass', 1280 * gj, 230 * gj, 0.7, 0.003);
          tone(sfxCtx, 1120 * gj, 740 * gj, 0.024, 'triangle', 0.032, 0.068, 0.002);
        } else if (key === 'raiderShoot') {
          var rdj = jitter(1, 0.05);
          tone(sfxCtx, 460 * rdj, 145 * rdj, 0.072, 'sawtooth', 0.09, 0, 0.002);
          noise(sfxCtx, 0.035, 0.065, 0, 'bandpass', 2100, 900, 1.4, 0.002);
        } else if (key === 'hit') {
          // 肉感命中：短促厚实钝击 + 轻微甲片脆响（支持连击微升调）
          var hj = jitter(1, 0.055) * Math.min(1.35, pm);
          tone(sfxCtx, 195 * hj, 72 * hj, 0.058, 'triangle', 0.115, 0, 0.002);
          tone(sfxCtx, 420 * hj, 165 * hj, 0.038, 'square', 0.042, 0, 0.002);
          noise(sfxCtx, 0.028, 0.062, 0, 'bandpass', 1800 * hj, 900 * hj, 1.6, 0.002);
        } else if (key === 'hitShield') {
          // 命中蓝盾：清脆电子力场折射回响
          var shj = jitter(1, 0.05) * pm;
          tone(sfxCtx, 1420 * shj, 880 * shj, 0.068, 'sine', 0.095, 0, 0.002);
          tone(sfxCtx, 2140 * shj, 1520 * shj, 0.048, 'triangle', 0.048, 0.008, 0.002);
          noise(sfxCtx, 0.032, 0.048, 0, 'highpass', 4200, 2600, 1.4, 0.002);
        } else if (key === 'enemyDie') {
          // 敌怪击杀：脆爆破裂 + 满意下沉收尾
          var dj = jitter(1, 0.07) * Math.min(1.28, pm);
          tone(sfxCtx, 310 * dj, 78 * dj, 0.105, 'triangle', 0.115, 0, 0.002);
          noise(sfxCtx, 0.082, 0.078, 0, 'bandpass', 1650 * dj, 380 * dj, 1.3, 0.002);
          tone(sfxCtx, 680 * dj, 1020 * dj, 0.048, 'sine', 0.042, 0.022, 0.003);
        } else if (key === 'eliteDie') {
          // 精英击杀：重低爆裂 + 金铜鸣响和弦
          tone(sfxCtx, 185, 48, 0.24, 'sawtooth', 0.095, 0, 0.002);
          noise(sfxCtx, 0.20, 0.085, 0, 'lowpass', 2400, 240, 1.0, 0.003);
          tone(sfxCtx, 784, 1174.7, 0.16, 'triangle', 0.065, 0.05, 0.004);
          tone(sfxCtx, 1568, 1568, 0.24, 'sine', 0.048, 0.10, 0.005);
        } else if (key === 'playerHurt') {
          // 玩家失血：沉重低频撞击 + 沙哑警示杂音
          tone(sfxCtx, 142, 46, 0.16, 'sawtooth', 0.105, 0, 0.002);
          tone(sfxCtx, 92, 36, 0.20, 'sine', 0.115, 0, 0.002);
          noise(sfxCtx, 0.13, 0.085, 0, 'lowpass', 1350, 220, 1.1, 0.002);
        } else if (key === 'dash') {
          // 冲刺闪避：气动破风扫频 + 青光瞬移滑音
          var dsj = jitter(1, 0.05);
          noise(sfxCtx, 0.13, 0.065, 0, 'bandpass', 620 * dsj, 2900 * dsj, 2.0, 0.006);
          tone(sfxCtx, 380 * dsj, 920 * dsj, 0.095, 'sine', 0.042, 0, 0.004);
        } else if (key === 'jump') {
          var jpj = jitter(1, 0.06);
          tone(sfxCtx, 280 * jpj, 640 * jpj, 0.085, 'triangle', 0.052, 0, 0.003);
          noise(sfxCtx, 0.055, 0.028, 0, 'bandpass', 1200, 2800, 1.6, 0.004);
        } else if (key === 'land') {
          var lnj = jitter(1, 0.06);
          tone(sfxCtx, 130 * lnj, 48 * lnj, 0.075, 'sine', 0.062, 0, 0.002);
          noise(sfxCtx, 0.048, 0.04, 0, 'lowpass', 720, 180, 1.0, 0.002);
        } else if (key === 'lowHpBeat') {
          // 低血量心搏双跳（沉稳不刺耳）
          tone(sfxCtx, 74, 42, 0.11, 'sine', 0.085, 0, 0.008);
          tone(sfxCtx, 66, 38, 0.13, 'sine', 0.065, 0.15, 0.008);
        } else if (key === 'comboUp') {
          var cf = 587.3 * Math.min(1.8, pm);
          tone(sfxCtx, cf, cf * 1.25, 0.085, 'triangle', 0.058, 0, 0.003);
          tone(sfxCtx, cf * 1.5, cf * 1.5, 0.13, 'sine', 0.045, 0.045, 0.004);
        } else if (key === 'chain') {
          // 雷霆电弧：高压电流嘶鸣 + 高频劈裂
          var cj = jitter(1, 0.06);
          tone(sfxCtx, 1240 * cj, 580 * cj, 0.09, 'sawtooth', 0.042, 0, 0.002);
          noise(sfxCtx, 0.11, 0.062, 0, 'bandpass', 3600 * cj, 950 * cj, 2.8, 0.002);
          tone(sfxCtx, 2600 * cj, 1520 * cj, 0.036, 'square', 0.024, 0.016, 0.002);
        } else if (key === 'blast') {
          // 爆裂核心：亚低音坐底 + 金属破片冲击 + 滚雷烟尘尾
          var blj = jitter(1, 0.04);
          tone(sfxCtx, 165 * blj, 42 * blj, 0.22, 'sawtooth', 0.092, 0, 0.002);
          tone(sfxCtx, 78 * blj, 34 * blj, 0.30, 'sine', 0.125, 0, 0.002);
          noise(sfxCtx, 0.34, 0.12, 0, 'lowpass', 2200, 180, 0.85, 0.002);
          noise(sfxCtx, 0.045, 0.065, 0, 'highpass', 3400, 1800, 1.0, 0.002);
        } else if (key === 'void') {
          tone(sfxCtx, 420, 95, 0.20, 'sawtooth', 0.068, 0, 0.003);
          tone(sfxCtx, 230, 62, 0.26, 'sine', 0.075, 0.025, 0.004);
          noise(sfxCtx, 0.16, 0.048, 0.01, 'bandpass', 1800, 320, 2.2, 0.005);
        } else if (key === 'shieldBreak') {
          // 护盾破碎：晶体碎裂高频散射 + 失能下坠
          noise(sfxCtx, 0.14, 0.088, 0, 'highpass', 3800, 1200, 1.2, 0.002);
          tone(sfxCtx, 1680, 220, 0.20, 'sawtooth', 0.078, 0, 0.002);
          tone(sfxCtx, 920, 110, 0.24, 'triangle', 0.072, 0.025, 0.003);
          tone(sfxCtx, 2860, 2120, 0.11, 'sine', 0.036, 0.02, 0.002);
        } else if (key === 'forge') {
          tone(sfxCtx, 280, 640, 0.18, 'triangle', 0.09, 0, 0.004);
          tone(sfxCtx, 880, 1320, 0.24, 'sine', 0.08, 0.08, 0.004);
          noise(sfxCtx, 0.12, 0.055, 0.04, 'bandpass', 1600, 3800, 2.0, 0.005);
          tone(sfxCtx, 1760, 1760, 0.34, 'sine', 0.042, 0.16, 0.004);
          tone(sfxCtx, 2637, 2637, 0.38, 'sine', 0.034, 0.18, 0.004);
          tone(sfxCtx, 2644, 2644, 0.38, 'sine', 0.024, 0.18, 0.004);
        } else if (key === 'alarm') {
          tone(sfxCtx, 920, 620, 0.16, 'sawtooth', 0.072, 0, 0.004);
          tone(sfxCtx, 920, 620, 0.16, 'sawtooth', 0.072, 0.20, 0.004);
        } else if (key === 'beaconReady') {
          tone(sfxCtx, 587.3, 587.3, 0.15, 'triangle', 0.068, 0, 0.004);
          tone(sfxCtx, 880.0, 880.0, 0.17, 'sine', 0.075, 0.09, 0.004);
          tone(sfxCtx, 1174.7, 1174.7, 0.30, 'sine', 0.082, 0.18, 0.004);
          tone(sfxCtx, 1760.0, 1760.0, 0.28, 'sine', 0.036, 0.22, 0.004);
        } else if (key === 'extract') {
          tone(sfxCtx, 523.3, 523.3, 0.18, 'triangle', 0.08, 0, 0.004);
          tone(sfxCtx, 659.3, 659.3, 0.18, 'triangle', 0.08, 0.095, 0.004);
          tone(sfxCtx, 784.0, 784.0, 0.22, 'sine', 0.085, 0.19, 0.004);
          tone(sfxCtx, 1046.5, 1046.5, 0.42, 'sine', 0.095, 0.29, 0.004);
          tone(sfxCtx, 1568.0, 1568.0, 0.38, 'sine', 0.045, 0.33, 0.004);
        } else if (key === 'pickup' || key === 'pickupWhite') {
          var pj = jitter(1, 0.04);
          tone(sfxCtx, 660 * pj, 990 * pj, 0.085, 'triangle', 0.062, 0, 0.002);
          tone(sfxCtx, 1320 * pj, 1320 * pj, 0.06, 'sine', 0.032, 0.025, 0.002);
        } else if (key === 'pickupGreen') {
          tone(sfxCtx, 587.3, 880, 0.09, 'triangle', 0.068, 0, 0.002);
          tone(sfxCtx, 880, 1174.7, 0.13, 'sine', 0.064, 0.048, 0.003);
          tone(sfxCtx, 1760, 1760, 0.12, 'sine', 0.032, 0.085, 0.003);
        } else if (key === 'pickupPurple') {
          tone(sfxCtx, 659.3, 987.8, 0.11, 'triangle', 0.07, 0, 0.003);
          tone(sfxCtx, 987.8, 1318.5, 0.15, 'sine', 0.068, 0.055, 0.003);
          tone(sfxCtx, 1975.5, 1975.5, 0.22, 'sine', 0.04, 0.105, 0.003);
          noise(sfxCtx, 0.045, 0.026, 0.05, 'highpass', 6200, 6200, 0.8, 0.002);
        } else if (key === 'swap') {
          tone(sfxCtx, 480, 740, 0.065, 'triangle', 0.062, 0, 0.002);
          tone(sfxCtx, 740, 1120, 0.10, 'sine', 0.058, 0.045, 0.002);
        } else if (key === 'redDrop') {
          // 大红出货：震撼晶体大三和弦 + 上行耀音 + 闪耀星尘尾韵
          tone(sfxCtx, 261.6, 261.6, 0.36, 'sine', 0.075, 0, 0.004);
          tone(sfxCtx, 523.3, 523.3, 0.44, 'triangle', 0.055, 0, 0.004);
          tone(sfxCtx, 1046.5, 1046.5, 0.54, 'sine', 0.038, 0, 0.004);
          tone(sfxCtx, 1318.5, 1318.5, 0.54, 'sine', 0.032, 0, 0.004);
          tone(sfxCtx, 1572.0, 1572.0, 0.54, 'sine', 0.028, 0, 0.004);
          noise(sfxCtx, 0.075, 0.042, 0, 'highpass', 6500, 7500, 0.8, 0.002);
          tone(sfxCtx, 1046.5, 1046.5, 0.18, 'triangle', 0.082, 0, 0.003);
          tone(sfxCtx, 1318.5, 1318.5, 0.20, 'sine', 0.078, 0.062, 0.003);
          tone(sfxCtx, 1568.0, 1568.0, 0.24, 'triangle', 0.084, 0.125, 0.003);
          tone(sfxCtx, 2093.0, 2093.0, 0.40, 'sine', 0.095, 0.19, 0.003);
          tone(sfxCtx, 2637.0, 2637.0, 0.46, 'sine', 0.038, 0.27, 0.004);
          tone(sfxCtx, 3136.0, 3142.0, 0.50, 'sine', 0.030, 0.30, 0.004);
        } else if (key === 'phase') {
          noise(sfxCtx, 0.18, 0.055, 0, 'bandpass', 1200, 4400, 2.5, 0.01);
          tone(sfxCtx, 460, 1280, 0.22, 'sine', 0.065, 0, 0.004);
        } else if (key === 'timeFreeze') {
          // SUPERHOT 时间凝滞：晶体下坠微音 + 低沉真空收束
          tone(sfxCtx, 740, 290, 0.14, 'sine', 0.042, 0, 0.004);
          tone(sfxCtx, 1480, 620, 0.10, 'triangle', 0.022, 0.01, 0.003);
        } else if (key === 'timeResume') {
          // SUPERHOT 时间重启：清脆机械上膛微响
          tone(sfxCtx, 360, 720, 0.07, 'triangle', 0.036, 0, 0.002);
          noise(sfxCtx, 0.024, 0.028, 0, 'highpass', 4200, 6800, 1.2, 0.002);
        } else if (key === 'glassShatter') {
          // 猩红晶体敌怪击碎：清脆玻璃碎片爆裂（三频点亮晶体鸣响 + 高频碎屑）
          var gj2 = jitter(1, 0.08) * pm;
          noise(sfxCtx, 0.095, 0.082, 0, 'highpass', 3400 * gj2, 6200 * gj2, 1.3, 0.002);
          tone(sfxCtx, 2380 * gj2, 1720 * gj2, 0.065, 'sine', 0.048, 0, 0.002);
          tone(sfxCtx, 3520 * gj2, 2640 * gj2, 0.058, 'triangle', 0.036, 0.018, 0.002);
          tone(sfxCtx, 4680 * gj2, 3180 * gj2, 0.05, 'sine', 0.024, 0.036, 0.002);
          tone(sfxCtx, 920, 620, 0.24, 'triangle', 0.038, 0.04, 0.004);
        } else if (key === 'crit') {
          // 暴击：哈迪斯式脆利金鸣 + 瞬态破甲重击 + 泛音闪烁
          var crj = jitter(1, 0.04) * Math.min(1.25, pm);
          tone(sfxCtx, 180 * crj, 70 * crj, 0.065, 'triangle', 0.078, 0, 0.002);
          tone(sfxCtx, 1380 * crj, 2120 * crj, 0.06, 'triangle', 0.064, 0, 0.002);
          tone(sfxCtx, 2620 * crj, 3920 * crj, 0.036, 'square', 0.030, 0, 0.002);
          noise(sfxCtx, 0.05, 0.052, 0, 'highpass', 5600, 6400, 0.9, 0.002);
          tone(sfxCtx, 4180 * crj, 4120 * crj, 0.12, 'sine', 0.026, 0.01, 0.002);
          tone(sfxCtx, 3150 * crj, 3100 * crj, 0.095, 'sine', 0.022, 0.012, 0.002);
        } else if (key === 'revive') {
          tone(sfxCtx, 196.0, 392.0, 0.22, 'sine', 0.09, 0, 0.004);
          tone(sfxCtx, 392.0, 587.3, 0.19, 'sawtooth', 0.068, 0, 0.004);
          tone(sfxCtx, 587.3, 784.0, 0.24, 'triangle', 0.082, 0.08, 0.004);
          tone(sfxCtx, 784.0, 1174.7, 0.40, 'sine', 0.092, 0.16, 0.004);
        } else if (key === 'eventAlert') {
          tone(sfxCtx, 740, 988, 0.09, 'triangle', 0.072, 0, 0.003);
          tone(sfxCtx, 988, 1318, 0.13, 'triangle', 0.075, 0.09, 0.003);
        } else if (key === 'eventDone') {
          tone(sfxCtx, 659.3, 659.3, 0.11, 'triangle', 0.075, 0, 0.003);
          tone(sfxCtx, 880.0, 880.0, 0.13, 'triangle', 0.078, 0.08, 0.003);
          tone(sfxCtx, 1318.5, 1318.5, 0.26, 'sine', 0.088, 0.16, 0.003);
        } else if (key === 'bossAlert') {
          tone(sfxCtx, 92, 54, 0.42, 'sine', 0.125, 0, 0.006);
          tone(sfxCtx, 184, 92, 0.30, 'sawtooth', 0.095, 0, 0.005);
          tone(sfxCtx, 220, 108, 0.38, 'sawtooth', 0.09, 0.18, 0.005);
          noise(sfxCtx, 0.28, 0.055, 0.06, 'lowpass', 900, 220, 1.5, 0.01);
        } else if (key === 'bossKill') {
          tone(sfxCtx, 165, 42, 0.44, 'sawtooth', 0.11, 0, 0.003);
          tone(sfxCtx, 82, 34, 0.50, 'sine', 0.13, 0, 0.003);
          noise(sfxCtx, 0.42, 0.10, 0, 'lowpass', 2200, 160, 0.9, 0.004);
          tone(sfxCtx, 523.3, 1046.5, 0.36, 'triangle', 0.09, 0.14, 0.004);
          tone(sfxCtx, 1318.5, 1568.0, 0.42, 'sine', 0.088, 0.28, 0.004);
          tone(sfxCtx, 2093.0, 2093.0, 0.48, 'sine', 0.055, 0.38, 0.004);
        } else if (key === 'shrine') {
          tone(sfxCtx, 240, 480, 0.18, 'sawtooth', 0.065, 0, 0.004);
          tone(sfxCtx, 480, 720, 0.24, 'triangle', 0.072, 0.10, 0.004);
        } else if (key === 'printer') {
          tone(sfxCtx, 420, 660, 0.09, 'square', 0.045, 0, 0.002);
          tone(sfxCtx, 660, 990, 0.15, 'triangle', 0.062, 0.08, 0.003);
        } else if (key === 'glass') {
          tone(sfxCtx, 1480, 620, 0.14, 'sine', 0.068, 0, 0.002);
          tone(sfxCtx, 2100, 980, 0.19, 'triangle', 0.052, 0.04, 0.002);
        } else if (key === 'voidFlatten') {
          noise(sfxCtx, 0.17, 0.095, 0, 'lowpass', 260, 5200, 6, 0.15);
          tone(sfxCtx, 140, 1100, 0.15, 'sawtooth', 0.03, 0, 0.004);
          tone(sfxCtx, 520, 68, 0.24, 'sawtooth', 0.08, 0.15, 0.003);
          tone(sfxCtx, 110, 40, 0.38, 'sine', 0.14, 0.15, 0.003);
          tone(sfxCtx, 180, 45, 0.28, 'triangle', 0.07, 0.16, 0.003);
          noise(sfxCtx, 0.3, 0.078, 0.15, 'lowpass', 900, 80, 1.2, 0.003);
        } else if (key === 'voidScope') {
          tone(sfxCtx, 420, 1240, 0.1, 'sine', 0.055, 0, 0.003);
          noise(sfxCtx, 0.03, 0.028, 0.1, 'bandpass', 5000, 5000, 3, 0.002);
          tone(sfxCtx, 1760, 1760, 0.03, 'square', 0.028, 0.1, 0.002);
          tone(sfxCtx, 2350, 2350, 0.035, 'square', 0.028, 0.15, 0.002);
          tone(sfxCtx, 2350, 2350, 0.16, 'sine', 0.024, 0.15, 0.003);
        } else if (key === 'voidSnipe') {
          tone(sfxCtx, 1600, 90, 0.26, 'sawtooth', 0.095, 0, 0.002);
          tone(sfxCtx, 3200, 180, 0.12, 'square', 0.036, 0, 0.002);
          noise(sfxCtx, 0.32, 0.11, 0, 'bandpass', 6000, 400, 1.2, 0.002);
          tone(sfxCtx, 110, 42, 0.42, 'triangle', 0.10, 0.02, 0.003);
          tone(sfxCtx, 58, 38, 0.52, 'sine', 0.135, 0.03, 0.003);
          noise(sfxCtx, 0.5, 0.088, 0.04, 'lowpass', 600, 60, 1, 0.01);
        } else if (key === 'tacticalEmp') {
          tone(sfxCtx, 980, 110, 0.28, 'sawtooth', 0.085, 0, 0.002);
          tone(sfxCtx, 180, 46, 0.34, 'sine', 0.115, 0.02, 0.003);
          noise(sfxCtx, 0.24, 0.08, 0, 'bandpass', 3800, 480, 1.8, 0.003);
        } else if (key === 'tacticalAegis') {
          tone(sfxCtx, 420, 880, 0.18, 'triangle', 0.078, 0, 0.003);
          tone(sfxCtx, 880, 1320, 0.24, 'sine', 0.072, 0.07, 0.003);
          tone(sfxCtx, 1760, 1760, 0.22, 'sine', 0.042, 0.12, 0.003);
        } else if (key === 'tacticalStim') {
          noise(sfxCtx, 0.095, 0.062, 0, 'highpass', 3200, 5600, 1.2, 0.003);
          tone(sfxCtx, 540, 1080, 0.15, 'triangle', 0.072, 0.04, 0.003);
          tone(sfxCtx, 820, 1460, 0.22, 'sine', 0.064, 0.10, 0.003);
        } else if (key === 'woodBreak') {
          noise(sfxCtx, 0.12, 0.082, 0, 'bandpass', 960, 300, 1.4, 0.002);
          tone(sfxCtx, 195, 70, 0.095, 'square', 0.046, 0, 0.002);
        } else if (key === 'dimSwitch3d') {
          // 切回 3D 俯视：宽广空间展开扫频 + 清亮三度上扬
          noise(sfxCtx, 0.14, 0.055, 0, 'bandpass', 700, 3200, 1.8, 0.004);
          tone(sfxCtx, 440, 980, 0.13, 'triangle', 0.068, 0, 0.003);
          tone(sfxCtx, 880, 1480, 0.12, 'sine', 0.052, 0.045, 0.003);
        } else if (key === 'dimSwitch25d') {
          // 切入 2D 横版：纸页折叠卡扣 + 漫画快门斩落
          noise(sfxCtx, 0.12, 0.068, 0, 'bandpass', 3400, 720, 2.2, 0.002);
          tone(sfxCtx, 880, 390, 0.12, 'triangle', 0.068, 0, 0.002);
          tone(sfxCtx, 1320, 660, 0.08, 'sine', 0.042, 0.03, 0.002);
        } else if (key === 'dimSwitch1d') {
          // 展开 1D 纸界：虚空撕裂低频骤降 + 锐墨长锋
          noise(sfxCtx, 0.20, 0.085, 0, 'bandpass', 4200, 460, 2.4, 0.002);
          tone(sfxCtx, 340, 72, 0.24, 'sawtooth', 0.085, 0, 0.002);
          tone(sfxCtx, 110, 38, 0.30, 'sine', 0.115, 0.02, 0.003);
          tone(sfxCtx, 820, 175, 0.18, 'triangle', 0.06, 0.03, 0.002);
        } else if (key === 'chainPull') {
          noise(sfxCtx, 0.09, 0.068, 0, 'highpass', 2800, 1200, 1.8, 0.002);
          tone(sfxCtx, 900, 250, 0.13, 'sawtooth', 0.058, 0, 0.002);
        } else if (key === 'grazeParry') {
          tone(sfxCtx, 1920, 2780, 0.10, 'triangle', 0.088, 0, 0.002);
          tone(sfxCtx, 960, 1520, 0.15, 'square', 0.042, 0.01, 0.002);
          noise(sfxCtx, 0.06, 0.058, 0, 'highpass', 5200, 5600, 1.0, 0.002);
        } else if (key === 'decodeTick1') {
          tone(sfxCtx, 620, 620, 0.055, 'triangle', 0.058, 0, 0.002);
        } else if (key === 'decodeTick2') {
          tone(sfxCtx, 840, 840, 0.055, 'triangle', 0.062, 0, 0.002);
        } else if (key === 'decodeTick3') {
          tone(sfxCtx, 1120, 1120, 0.065, 'triangle', 0.068, 0, 0.002);
        } else if (key === 'decodeRedChord') {
          tone(sfxCtx, 523.3, 523.3, 0.38, 'triangle', 0.068, 0, 0.003);
          tone(sfxCtx, 659.3, 659.3, 0.40, 'sine', 0.064, 0.05, 0.003);
          tone(sfxCtx, 784.0, 784.0, 0.42, 'triangle', 0.068, 0.10, 0.003);
          tone(sfxCtx, 1046.5, 1046.5, 0.50, 'sine', 0.08, 0.15, 0.003);
        } else if (key === 'fusion') {
          tone(sfxCtx, 587.3, 880.0, 0.14, 'triangle', 0.072, 0, 0.003);
          tone(sfxCtx, 880.0, 1318.5, 0.22, 'sine', 0.068, 0.06, 0.003);
        } else if (key === 'shieldFuse') {
          noise(sfxCtx, 0.15, 0.088, 0, 'highpass', 3600, 900, 1.2, 0.002);
          tone(sfxCtx, 1320, 240, 0.22, 'sawtooth', 0.085, 0, 0.002);
        } else if (key === 'salvageDone') {
          tone(sfxCtx, 420, 260, 0.05, 'square', 0.05, 0, 0.002);
          tone(sfxCtx, 1180, 1560, 0.11, 'sine', 0.072, 0.05, 0.003);
          tone(sfxCtx, 1560, 1980, 0.15, 'sine', 0.062, 0.10, 0.003);
        } else if (key === 'blackFlash') {
          // 黑闪：空间撕裂电击 + 亚低音崩响 + 锐利高频闪斩
          noise(sfxCtx, 0.11, 0.11, 0, 'highpass', 2800, 620, 1.5, 0.001);
          tone(sfxCtx, 118, 38, 0.28, 'sawtooth', 0.13, 0, 0.001);
          tone(sfxCtx, 68, 34, 0.32, 'sine', 0.14, 0, 0.001);
          tone(sfxCtx, 1640, 290, 0.20, 'square', 0.072, 0.01, 0.002);
        } else if (key === 'rouletteTick') {
          tone(sfxCtx, 940, 620, 0.03, 'triangle', 0.04, 0, 0.002);
        } else if (key === 'rouletteWin') {
          tone(sfxCtx, 523.3, 523.3, 0.15, 'triangle', 0.08, 0, 0.003);
          tone(sfxCtx, 659.3, 659.3, 0.15, 'triangle', 0.08, 0.09, 0.003);
          tone(sfxCtx, 1046.5, 1046.5, 0.34, 'sine', 0.095, 0.18, 0.003);
        } else if (key === 'rouletteLose') {
          tone(sfxCtx, 320, 155, 0.22, 'sawtooth', 0.068, 0, 0.003);
          tone(sfxCtx, 220, 92, 0.30, 'triangle', 0.068, 0.14, 0.003);
        } else if (key === 'alchemy') {
          tone(sfxCtx, 420, 880, 0.16, 'triangle', 0.072, 0, 0.003);
          tone(sfxCtx, 880, 1480, 0.24, 'sine', 0.068, 0.10, 0.003);
        } else if (key === 'downSlam') {
          tone(sfxCtx, 150, 38, 0.28, 'sine', 0.145, 0, 0.002);
          tone(sfxCtx, 260, 64, 0.16, 'sawtooth', 0.075, 0, 0.002);
          noise(sfxCtx, 0.20, 0.11, 0, 'lowpass', 1200, 150, 1.1, 0.002);
        } else if (key === 'domainExpand') {
          tone(sfxCtx, 180, 58, 0.40, 'sawtooth', 0.10, 0, 0.003);
          tone(sfxCtx, 92, 36, 0.46, 'sine', 0.125, 0, 0.003);
          tone(sfxCtx, 660, 170, 0.30, 'triangle', 0.068, 0.04, 0.003);
        } else if (key === 'domainShatter') {
          noise(sfxCtx, 0.24, 0.095, 0, 'highpass', 2600, 580, 1.0, 0.002);
          tone(sfxCtx, 1340, 240, 0.24, 'triangle', 0.08, 0, 0.002);
          tone(sfxCtx, 2480, 1680, 0.14, 'sine', 0.04, 0.03, 0.002);
        } else if (key === 'fakeRevive') {
          tone(sfxCtx, 92, 290, 0.36, 'sawtooth', 0.10, 0, 0.004);
          tone(sfxCtx, 420, 860, 0.26, 'square', 0.058, 0.18, 0.003);
        } else if (key === 'beltUse') {
          noise(sfxCtx, 0.06, 0.042, 0, 'highpass', 3000, 5200, 1.3, 0.002);
          tone(sfxCtx, 620, 1140, 0.10, 'triangle', 0.064, 0, 0.003);
        } else if (key === 'collapseWarn') {
          tone(sfxCtx, 880, 587.3, 0.18, 'triangle', 0.072, 0, 0.004);
          tone(sfxCtx, 587.3, 440, 0.24, 'sine', 0.068, 0.14, 0.004);
          tone(sfxCtx, 110, 82, 0.36, 'sine', 0.085, 0, 0.006);
        } else if (key === 'collapseShift') {
          tone(sfxCtx, 148, 38, 0.56, 'sawtooth', 0.125, 0, 0.003);
          tone(sfxCtx, 74, 30, 0.68, 'sine', 0.15, 0, 0.003);
          noise(sfxCtx, 0.44, 0.105, 0, 'bandpass', 2400, 260, 1.4, 0.004);
          tone(sfxCtx, 520, 130, 0.32, 'triangle', 0.075, 0.05, 0.003);
        } else if (key === 'collapseTick') {
          tone(sfxCtx, 980, 740, 0.055, 'triangle', 0.055, 0, 0.002);
          tone(sfxCtx, 150, 92, 0.07, 'sine', 0.06, 0, 0.002);
        } else if (key === 'dimCrush') {
          tone(sfxCtx, 180, 28, 0.78, 'sawtooth', 0.14, 0, 0.002);
          tone(sfxCtx, 90, 24, 0.88, 'sine', 0.16, 0, 0.002);
          noise(sfxCtx, 0.62, 0.135, 0, 'lowpass', 3800, 120, 1.1, 0.003);
          noise(sfxCtx, 0.32, 0.11, 0.12, 'highpass', 2800, 900, 1.4, 0.002);
          tone(sfxCtx, 1420, 190, 0.42, 'square', 0.06, 0.08, 0.002);
        } else if (key === 'focusLock') {
          tone(sfxCtx, 1380, 2080, 0.045, 'sine', 0.044, 0, 0.002);
          tone(sfxCtx, 2760, 2760, 0.055, 'triangle', 0.024, 0.018, 0.002);
        } else if (key === 'uiHover') {
          tone(sfxCtx, 1380, 1620, 0.022, 'sine', 0.02, 0, 0.002);
        } else if (key === 'uiClick') {
          tone(sfxCtx, 1080, 680, 0.036, 'triangle', 0.046, 0, 0.002);
          noise(sfxCtx, 0.018, 0.022, 0, 'highpass', 3200, 2400, 1.2, 0.002);
        } else if (key === 'uiEquip') {
          tone(sfxCtx, 310, 540, 0.07, 'triangle', 0.06, 0, 0.002);
          tone(sfxCtx, 1760, 1480, 0.04, 'sine', 0.035, 0.028, 0.002);
        } else if (key === 'uiInsure') {
          tone(sfxCtx, 784, 1174.7, 0.08, 'sine', 0.055, 0, 0.003);
          tone(sfxCtx, 1568, 1568, 0.11, 'sine', 0.036, 0.045, 0.003);
        } else if (key === 'uiSell') {
          tone(sfxCtx, 1318.5, 1318.5, 0.075, 'triangle', 0.058, 0, 0.002);
          tone(sfxCtx, 1760.0, 1760.0, 0.13, 'sine', 0.062, 0.052, 0.002);
        } else if (key === 'uiError') {
          tone(sfxCtx, 210, 145, 0.08, 'sawtooth', 0.055, 0, 0.002);
          tone(sfxCtx, 165, 115, 0.09, 'sawtooth', 0.05, 0.075, 0.002);
        } else if (key === 'uiOpen') {
          tone(sfxCtx, 360, 780, 0.095, 'sine', 0.045, 0, 0.003);
        } else if (key === 'uiClose') {
          tone(sfxCtx, 720, 340, 0.085, 'sine', 0.042, 0, 0.003);
        }
      } catch (err) {
        // 忽略受限环境下的合成异常
      }
    }
  };

  // 全局捕获阶段首次交互零空档解锁（大厅点击即可就绪，进图首帧起 BGM）
  function onFirstGestureUnlock() {
    if (G.SFX) G.SFX.unlock();
    if (sfxCtx && sfxCtx.state === 'running' && typeof document !== 'undefined' && document.removeEventListener) {
      document.removeEventListener('pointerdown', onFirstGestureUnlock, true);
      document.removeEventListener('keydown', onFirstGestureUnlock, true);
    }
  }
  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('pointerdown', onFirstGestureUnlock, true);
    document.addEventListener('keydown', onFirstGestureUnlock, true);
  }

  G.Util = {
    clamp: function (v, min, max) {
      return v < min ? min : v > max ? max : v;
    },
    dist: function (x1, y1, x2, y2) {
      return Math.hypot(x2 - x1, y2 - y1);
    },
    rand: function (min, max) {
      return min + Math.random() * (max - min);
    }
  };
})();
