(function () {
  var G = (window.G = window.G || {});
  var U = G.Util;

  // 静态数据表已迁至 js/item_defs.js（G.ItemDefs），此处别名引用
  var TIER = G.ItemDefs.TIER;
  var CATEGORY_NAME = G.ItemDefs.CATEGORY_NAME;
  var MOD_TIER_RANK = G.ItemDefs.MOD_TIER_RANK;
  var PICKUP_TIER_RANK = G.ItemDefs.PICKUP_TIER_RANK;
  var DEFS = G.ItemDefs.DEFS;

  var MOD_POOL = { white: [], green: [], red: [] };
  var VALUABLE_POOL = { white: [], green: [], red: [] };
  var TRINKET_POOL = [];

  Object.keys(DEFS).forEach(function (id) {
    var d = DEFS[id];
    d.id = id;
    if (d.category === 'mod') MOD_POOL[d.tier].push(d);
    else if (d.category === 'valuable') VALUABLE_POOL[d.tier].push(d);
    else if (d.category === 'trinket') TRINKET_POOL.push(d);
  });

  var Items = (G.Items = { DEFS: DEFS, TIER: TIER, CATEGORY_NAME: CATEGORY_NAME, MOD_TIER_RANK: MOD_TIER_RANK, PICKUP_TIER_RANK: PICKUP_TIER_RANK, AURA: G.ItemDefs.AURA, MOD_POOL: MOD_POOL, VALUABLE_POOL: VALUABLE_POOL, lockedDrop: null, lockedTarget: null, autoStackEnabled: true });
  var _dropVisPt = { x: 0, y: 0 };
  var fx = [];
  var shotCounts = {};
  G._killChainDepth = 0;
  if (!G.nextUid) G.nextUid = 1;

  function takeShotQuota(tag, shotId, limit) {
    if (!shotId) return true;
    var map = shotCounts[tag];
    if (!map) map = shotCounts[tag] = {};
    var used = map[shotId] || 0;
    if (used >= limit) return false;
    map[shotId] = used + 1;
    if ((shotId & 15) === 0) {
      var ks = Object.keys(map);
      if (ks.length > 32) shotCounts[tag] = {};
    }
    return true;
  }
  var noticeRemain = 0;

  var el = {
    loadText: document.getElementById('load-text'),
    loadFill: document.getElementById('load-fill'),
    packValueText: document.getElementById('pack-value-text'),
    slots: [document.getElementById('jewel-slot-0'), document.getElementById('jewel-slot-1')],
    overlay: document.getElementById('inventory-overlay'),
    invLoad: document.getElementById('inv-load'),
    invValue: document.getElementById('inv-value'),
    combatTitle: document.getElementById('inv-combat-title'),
    slotCaps: document.getElementById('inv-slot-caps'),
    combat: document.getElementById('inv-combat'),
    trinketTitle: document.getElementById('inv-trinket-title'),
    trinkets: document.getElementById('inv-trinkets'),
    packTitle: document.getElementById('inv-pack-title'),
    pack: document.getElementById('inv-pack'),
    stats: document.getElementById('inv-stats'),
    buildGuide: document.getElementById('inv-build-guide'),
    autoStackBtn: document.getElementById('inv-autostack-btn'),
    notice: document.getElementById('inv-notice')
  };

  // ==================== 工具函数 ====================
  function LC() {
    return G.CFG.loot;
  }

  function inv() {
    return G.game.inventory;
  }

  function formatMoney(n) {
    return '¥' + Math.round(n || 0).toLocaleString('en-US');
  }

  function weightedPick(weights) {
    var sum = 0;
    var k;
    for (k in weights) sum += weights[k];
    var r = Math.random() * sum;
    var last = null;
    for (k in weights) {
      last = k;
      r -= weights[k];
      if (r < 0) return k;
    }
    return last;
  }

  function pickFrom(list) {
    return list[Math.floor(Math.random() * list.length)];
  }

  function clampX(v) {
    return U.clamp(v, LC().inset, G.CFG.world.width - LC().inset);
  }

  function clampY(v) {
    return U.clamp(v, LC().inset, G.CFG.world.height - LC().inset);
  }

  function cloneSubstat(sub) {
    if (!sub || !sub.key) return null;
    return { key: sub.key, label: sub.label, value: sub.value };
  }

  function rollRedSubstat(excludeKey) {
    var pool = (G.CFG.meta && G.CFG.meta.redSubstats) || [];
    if (!pool.length) return null;
    var filtered = excludeKey
      ? pool.filter(function (s) { return s.key !== excludeKey; })
      : pool;
    var src = filtered.length ? filtered : pool;
    return cloneSubstat(pickFrom(src));
  }

  function getItemDisplayName(item) {
    if (!item) return '';
    var starSfx = (G.M17Arsenal && G.M17Arsenal.getRedStarSuffix) ? G.M17Arsenal.getRedStarSuffix(item) : '';
    if (item.category === 'mod' && item.tier === 'red' && item.overclock > 0) {
      return item.name + ' +' + item.overclock + starSfx;
    }
    return item.name + starSfx;
  }

  function getItemDesc(item) {
    if (!item) return '';
    if (item.category !== 'mod' || item.tier !== 'red') return item.desc;
    if (G.M17Arsenal && G.M17Arsenal.getNewRedDesc) {
      var m17d = G.M17Arsenal.getNewRedDesc(item);
      if (m17d) return m17d;
    }
    var ocCfg = (G.CFG.meta && G.CFG.meta.overclock) || { shieldPerLevel: 20, statScalePerLevel: 0.25, chainJumpsPerLevel: 1, blastRadiusPctPerLevel: 0.15, missileCountPerLevel: 1 };
    var oc = item.overclock || 0;
    var ocMult = 1 + oc * ocCfg.statScalePerLevel;
    var baseShield = (G.CFG.shield && G.CFG.shield.modBonus && G.CFG.shield.modBonus.red) || 50;
    var totalShield = baseShield + oc * ocCfg.shieldPerLevel;
    var starTag = (G.M17Arsenal && G.M17Arsenal.getRedStarSuffix) ? G.M17Arsenal.getRedStarSuffix(item) : '';
    if (item.id === 'chain') {
      var extraJ = (G.M17Arsenal && G.M17Arsenal.getChainStarBonus) ? G.M17Arsenal.getChainStarBonus() : 0;
      return '攻速 +' + Math.round(30 * ocMult) + '%，命中向周围 ' + (4 + oc * ocCfg.chainJumpsPerLevel + extraJ) + ' 敌弹射 ' + Math.round(90 * ocMult) + '% 伤害高压电弧（盾+' + totalShield + '）' + starTag;
    }
    if (item.id === 'blast') {
      var radTxt = oc > 0 ? '半径+' + Math.round(oc * ocCfg.blastRadiusPctPerLevel * 100) + '% 的 ' : '';
      return '伤害 +' + Math.round(35 * ocMult) + '%，每次命中引爆' + radTxt + Math.round(55 * ocMult) + '% 伤害爆裂冲击波（盾+' + totalShield + '）' + starTag;
    }
    if (item.id === 'missile') {
      var extraM = (G.M17Arsenal && G.M17Arsenal.getMissileStarExtra) ? G.M17Arsenal.getMissileStarExtra() : 0;
      return '攻速 +' + Math.round(20 * ocMult) + '%，每射 2 次齐射 ' + (3 + oc * ocCfg.missileCountPerLevel + extraM) + ' 枚 ' + Math.round(100 * ocMult) + '% 伤害追踪导弹（盾+' + totalShield + '）' + starTag;
    }
    return item.desc + starTag;
  }

  function createItem(defOrId, opts) {
    var def = typeof defOrId === 'string' ? DEFS[defOrId] : defOrId;
    var options = opts || null;
    var val;
    if (def.category === 'mod') {
      val = LC().modValue[def.tier] || def.value || 0;
    } else if (def.category === 'valuable') {
      if (options && typeof options.value === 'number' && isFinite(options.value)) {
        val = Math.round(options.value);
      } else {
        var vMult = ((G.getDifficultyCfg && G.getDifficultyCfg().valuableMult) || 1.0) * ((G.M14 && G.M14.getStageScaling) ? G.M14.getStageScaling().loot : 1.0);
        val = Math.round((def.value || 0) * vMult);
      }
    } else {
      val = def.value || 0;
    }
    var maxOc = (G.CFG.meta && G.CFG.meta.overclock && G.CFG.meta.overclock.maxLevel) || 3;
    var uid;
    if (options && typeof options.uid === 'number' && isFinite(options.uid)) {
      uid = options.uid;
      if (!G.nextUid || G.nextUid <= uid) G.nextUid = uid + 1;
    } else {
      if (!G.nextUid) G.nextUid = 1;
      uid = G.nextUid++;
    }
    var isRedMod = def.category === 'mod' && def.tier === 'red';
    var substat = null;
    var overclock = 0;
    if (isRedMod) {
      substat = options && options.substat && options.substat.key
        ? cloneSubstat(options.substat)
        : rollRedSubstat();
      overclock = options && typeof options.overclock === 'number'
        ? U.clamp(Math.floor(options.overclock), 0, maxOc)
        : 0;
    }
    var initStacks = def.category === 'mod'
      ? Math.max(1, Math.floor((options && (options.stack || options.stacks)) || 1))
      : 1;
    return {
      uid: uid,
      id: def.id,
      templateId: def.id,
      name: def.name,
      tier: def.tier,
      quality: def.tier,
      category: def.category,
      weight: def.weight,
      value: val,
      capBonus: def.capBonus || 0,
      shieldBonus: def.shieldBonus || 0,
      desc: def.desc,
      substat: substat,
      overclock: overclock,
      stack: initStacks,
      stacks: initStacks,
      insured: !!(options && options.insured),
      fromLoadout: !!(options && options.fromLoadout)
    };
  }
  Items.createItem = createItem;
  Items.rollRedSubstat = rollRedSubstat;
  Items.getItemDisplayName = getItemDisplayName;
  Items.getItemDesc = getItemDesc;

  function ensureItem(itemOrDef) {
    if (itemOrDef && typeof itemOrDef.uid === 'number' && itemOrDef.category) return itemOrDef;
    return createItem(itemOrDef);
  }

  function findIndexByUid(list, uid) {
    for (var i = 0; i < list.length; i++) {
      if (list[i].uid === uid) return i;
    }
    return -1;
  }

  // 稳定降序排序（红 > 绿 > 白），保留同品质内部相对顺序
  function stableSortCombatMods(list) {
    var tagged = [];
    for (var i = 0; i < list.length; i++) {
      tagged.push({ item: list[i], idx: i });
    }
    tagged.sort(function (a, b) {
      var ra = MOD_TIER_RANK[a.item.tier] || 0;
      var rb = MOD_TIER_RANK[b.item.tier] || 0;
      if (ra !== rb) return rb - ra;
      return a.idx - b.idx;
    });
    for (var j = 0; j < tagged.length; j++) {
      list[j] = tagged[j].item;
    }
    return list;
  }
  Items.sortCombatMods = stableSortCombatMods;

  function carryLoad() {
    var list = inv().pack;
    var sum = 0;
    for (var i = 0; i < list.length; i++) sum += list[i].weight;
    return sum;
  }

  function isPureLoot() {
    return !!(G.CFG && G.CFG.superhot && G.CFG.superhot.pureMode);
  }

  function carryCap() {
    if (isPureLoot() || (G.M15 && G.M15.isInfinitePack && G.M15.isInfinitePack())) return 9999;
    var cap = LC().carryBase;
    var list = inv().trinkets;
    for (var i = 0; i < list.length; i++) cap += list[i].capBonus || 0;
    return cap;
  }

  function hardCarryCap() {
    if (isPureLoot() || (G.M15 && G.M15.isInfinitePack && G.M15.isInfinitePack())) return 9999;
    return carryCap() + (LC().hardCarryExtra || 10);
  }

  function isOverweight() {
    if (isPureLoot() || (G.M15 && G.M15.isInfinitePack && G.M15.isInfinitePack())) return false;
    return carryLoad() > carryCap();
  }

  function getItemValue(it) {
    if (!it) return 0;
    if (typeof it.value === 'number' && isFinite(it.value) && it.value > 0) return Math.round(it.value);
    if (it.category === 'mod') return LC().modValue[it.tier || it.quality] || 0;
    if (it.category === 'valuable' && DEFS[it.id]) return DEFS[it.id].value || 0;
    return 0;
  }
  Items.getItemValue = getItemValue;

  function packValue() {
    var list = inv().pack;
    var sum = 0;
    for (var i = 0; i < list.length; i++) {
      var it = list[i];
      if (it.category === 'valuable' || it.category === 'mod') sum += getItemValue(it);
    }
    return sum;
  }

  function countById(list) {
    var c = {};
    for (var i = 0; i < list.length; i++) {
      c[list[i].id] = (c[list[i].id] || 0) + 1;
    }
    return c;
  }

  function findEquippedModById(id) {
    var combat = inv().combatMods;
    for (var i = 0; i < combat.length; i++) {
      var m = combat[i];
      if (m && m.category === 'mod' && m.id === id) return m;
    }
    return null;
  }

  function stackIntoEquipped(equipped, incoming, opts) {
    var addStacks = Math.max(1, Math.floor((incoming && (incoming.stack || incoming.stacks)) || 1));
    var nextStack = Math.max(1, Math.floor(equipped.stack || equipped.stacks || 1)) + addStacks;
    equipped.stack = nextStack;
    equipped.stacks = nextStack;
    if (incoming && incoming.insured && !equipped.insured) {
      equipped.uid = incoming.uid;
      equipped.insured = true;
    }
    recalcStats();
    if (G.M14 && G.M14.evaluateSafeBox) G.M14.evaluateSafeBox(equipped);
    if (G.SFX) G.SFX.play((opts && opts.sfx) || 'fusion');
    say('同源融合! ' + getItemDisplayName(equipped) + ' ×' + equipped.stacks + ' (零负重)', '#ffd86b');
    return equipped;
  }

  Items.findEquippedModById = findEquippedModById;
  Items.consumeOneModStack = function (item, list) {
    if (!item || !list) return { removed: false, uid: null };
    var cur = Math.max(1, Math.floor(item.stacks || 1));
    if (cur > 1) {
      item.stacks = cur - 1;
      item.stack = item.stacks;
      return { removed: false, uid: item.uid };
    }
    var idx = list.indexOf(item);
    if (idx < 0) idx = findIndexByUid(list, item.uid);
    if (idx >= 0) list.splice(idx, 1);
    if (G.Stash && G.Stash.removePendingInsuranceByUids) {
      G.Stash.removePendingInsuranceByUids([item.uid]);
    }
    return { removed: true, uid: item.uid };
  };

  Items.carryLoad = carryLoad;
  Items.carryCap = carryCap;
  Items.hardCarryCap = hardCarryCap;
  Items.isOverweight = isOverweight;
  Items.packValue = packValue;
  Items.formatMoney = formatMoney;

  Items.hasRedItem = function () {
    var cur = inv();
    var lists = [cur.combatMods, cur.pack];
    for (var li = 0; li < lists.length; li++) {
      var list = lists[li];
      for (var i = 0; i < list.length; i++) {
        if (list[i].tier === 'red') return true;
      }
    }
    return false;
  };

  Items.totalValuation = function () {
    var cur = inv();
    var combatVal = 0;
    for (var i = 0; i < cur.combatMods.length; i++) {
      combatVal += getItemValue(cur.combatMods[i]);
    }
    var pVal = packValue();
    var bountyVal = (G.RunMeta && G.RunMeta.getBountyCash) ? G.RunMeta.getBountyCash() : 0;
    return { combatValue: combatVal, packValue: pVal + bountyVal, totalValue: combatVal + pVal + bountyVal };
  };

  Items.rollCombatMod = function (tier) {
    if (tier === 'red' && G.M15 && G.M15.resolveRedRoll) {
      return G.M15.resolveRedRoll('rollCombatMod');
    }
    if (G.M14 && G.M14.pickSmartTemplateId) {
      var smartId = G.M14.pickSmartTemplateId(tier);
      if (smartId && DEFS[smartId]) return createItem(DEFS[smartId]);
    }
    var pool = MOD_POOL[tier];
    if (!pool || !pool.length) pool = MOD_POOL.green;
    return createItem(pickFrom(pool));
  };

  // 两段式独立掷骰：Step 1 按总权重归一化掷品质桶；Step 2 从对应品质池等权选 1 件
  function rollBucket(source, opts) {
    var tables = (G.CFG && G.CFG.dropTables) || {};
    var base = tables[source] || tables.chest;
    if (!base) return 'white';
    var wave = (opts && opts.wave) || (G.game && G.game.wave) || 1;
    var step = (G.CFG && G.CFG.dropWaveRedStep != null) ? G.CFG.dropWaveRedStep : 0.3;
    var maxB = (G.CFG && G.CFG.dropWaveRedMax != null) ? G.CFG.dropWaveRedMax : 3.0;
    var waveBonus = Math.min(maxB, Math.max(0, (wave - 1) * step));
    var redMult = ((G.getDifficultyCfg && G.getDifficultyCfg().redMult) || 1.0) * ((G.Protocols && G.Protocols.getRedDropMult) ? G.Protocols.getRedDropMult() : 1.0);
    var stageRedCapped = !!(G.M15 && G.M15.isStageRedCapped && G.M15.isStageRedCapped());
    var exclude = opts && opts.excludeBuckets;
    var entries = [];
    var total = 0;
    for (var k in base) {
      if (!Object.prototype.hasOwnProperty.call(base, k)) continue;
      if (exclude && exclude[k]) continue;
      if (k === 'red' && stageRedCapped) continue;
      var w = base[k];
      if (k === 'red') w = w * redMult + waveBonus;
      if (w > 0) {
        entries.push({ key: k, weight: w });
        total += w;
      }
    }
    if (!entries.length || total <= 0) return 'green';
    var r = Math.random() * total;
    for (var i = 0; i < entries.length; i++) {
      r -= entries[i].weight;
      if (r < 0) return entries[i].key;
    }
    return entries[entries.length - 1].key;
  }
  Items.rollBucket = rollBucket;

  function pickDefFromBucket(bucket, source, opts) {
    var usedIds = opts && opts.usedIds;
    var stageRedCapped = !!(G.M15 && G.M15.isStageRedCapped && G.M15.isStageRedCapped());
    var noRedVal = !!(opts && opts.noRedValuable) || stageRedCapped;
    var pool = [];
    if (bucket === 'white' || bucket === 'green' || bucket === 'red') {
      pool = MOD_POOL[bucket] || [];
    } else if (bucket === 'purple') {
      pool = TRINKET_POOL;
    } else if (bucket === 'valuable') {
      var vwTable = (G.CFG && G.CFG.valuableWeights) || {};
      var vw = vwTable[source] || vwTable.chest || { battery: 100 };
      var candidates = [];
      var sum = 0;
      for (var vid in vw) {
        if (!Object.prototype.hasOwnProperty.call(vw, vid)) continue;
        if (noRedVal && vid === 'qcore') continue;
        if (usedIds && usedIds[vid]) continue;
        if (!DEFS[vid]) continue;
        var w = vw[vid];
        if (w > 0) {
          candidates.push({ def: DEFS[vid], weight: w });
          sum += w;
        }
      }
      if (!candidates.length || sum <= 0) return null;
      var r = Math.random() * sum;
      for (var ci = 0; ci < candidates.length; ci++) {
        r -= candidates[ci].weight;
        if (r < 0) return candidates[ci].def;
      }
      return candidates[candidates.length - 1].def;
    }
    var avail = [];
    for (var i = 0; i < pool.length; i++) {
      if (!usedIds || !usedIds[pool[i].id]) avail.push(pool[i]);
    }
    return avail.length ? pickFrom(avail) : null;
  }

  function rollFromDropTable(source, opts) {
    var bucket = rollBucket(source, opts);
    if (bucket === 'red' && G.M15 && G.M15.resolveRedRoll) {
      return G.M15.resolveRedRoll(source);
    }
    if ((bucket === 'white' || bucket === 'green' || bucket === 'red') && G.M14 && G.M14.pickSmartTemplateId && !(opts && opts.usedIds)) {
      var smartId = G.M14.pickSmartTemplateId(bucket);
      if (smartId && DEFS[smartId]) return createItem(DEFS[smartId]);
    }
    var def = pickDefFromBucket(bucket, source, opts);
    if (!def) {
      var fallbackOrder = ['green', 'purple', 'valuable', 'white'];
      for (var i = 0; i < fallbackOrder.length; i++) {
        def = pickDefFromBucket(fallbackOrder[i], source, opts);
        if (def) break;
      }
    }
    return def ? createItem(def) : null;
  }
  Items.rollFromDropTable = rollFromDropTable;

  Items.rollCoreChoices = function (optsOrTier) {
    var wave = (optsOrTier && typeof optsOrTier === 'object' && optsOrTier.wave) || (G.game && G.game.wave) || 1;
    var choices = [];
    var usedIds = {};
    var hasRed = false;
    var fallbackOrder = ['green', 'purple', 'valuable', 'white'];

    for (var slot = 0; slot < 3; slot++) {
      var blockRed = hasRed || (G.M15 && G.M15.canDropNewRed && !G.M15.canDropNewRed());
      var exclude = blockRed ? { red: true } : null;
      var rollOpts = { wave: wave, excludeBuckets: exclude, usedIds: usedIds, noRedValuable: blockRed };
      var bucket = rollBucket('core', rollOpts);
      if (bucket === 'red' && G.M15 && G.M15.resolveRedRoll) {
        var rItem = G.M15.resolveRedRoll('core');
        if (rItem) {
          usedIds[rItem.id] = true;
          if (rItem.tier === 'red') hasRed = true;
          choices.push(rItem);
          continue;
        }
      }
      var def = pickDefFromBucket(bucket, 'core', rollOpts);
      if (!def) {
        for (var fi = 0; fi < fallbackOrder.length; fi++) {
          var fb = fallbackOrder[fi];
          if (blockRed && fb === 'red') continue;
          def = pickDefFromBucket(fb, 'core', rollOpts);
          if (def) break;
        }
      }
      if (!def) {
        // 极端兜底：允许不重 ID 复用任意非红变卖/绿模组
        def = pickFrom(MOD_POOL.green);
      }
      usedIds[def.id] = true;
      var item = enforceStageRedCap(createItem(def), { isFreshLoot: true });
      if (item && item.tier === 'red') hasRed = true;
      choices.push(item);
    }
    return choices;
  };

  Items.removeItemsByUids = function (uids) {
    var idSet = {};
    for (var i = 0; i < uids.length; i++) idSet[uids[i]] = true;
    var removed = [];
    var lists = [inv().combatMods, inv().pack];
    for (var li = 0; li < lists.length; li++) {
      var list = lists[li];
      for (var idx = list.length - 1; idx >= 0; idx--) {
        if (idSet[list[idx].uid]) {
          removed.push(list.splice(idx, 1)[0]);
        }
      }
    }
    return removed;
  };

  Items.acquireItem = function (item, fallbackPos) {
    var game = G.game;
    var L = LC();
    var curInv = inv();
    var fxX = game.player ? game.player.x : (fallbackPos ? fallbackPos.x : 0);
    var fxY = game.player ? game.player.y : (fallbackPos ? fallbackPos.y : 0);

    if (item.category === 'trinket') {
      if (isPureLoot() || curInv.trinkets.length < L.jewelrySlots) {
        curInv.trinkets.push(item);
        recalcStats();
        if (G.M14 && G.M14.evaluateSafeBox) G.M14.evaluateSafeBox(item);
        if (G.SFX) G.SFX.play('pickup');
        say('+ ' + item.name, TIER[item.tier].color);
        return { ok: true, mode: 'equipped' };
      }
      if (carryLoad() + item.weight <= hardCarryCap()) {
        curInv.pack.push(item);
        Items.syncHUD();
        if (G.M14 && G.M14.evaluateSafeBox) G.M14.evaluateSafeBox(item);
        if (G.SFX) G.SFX.play('pickup');
        say('首饰槽满 · 入包 ' + item.name, TIER[item.tier].color);
        return { ok: true, mode: 'packed' };
      }
      spawnDrop(item, fxX, fxY, Math.random() * Math.PI * 2, { isFreshLoot: true, ignorePickupTimer: 0.2 });
      say('包满掉落在脚下：' + item.name, TIER[item.tier].color);
      return { ok: true, mode: 'dropped' };
    }

    if (item.category === 'valuable') {
      if (carryLoad() + item.weight <= hardCarryCap()) {
        curInv.pack.push(item);
        Items.syncHUD();
        if (G.M14 && G.M14.evaluateSafeBox) G.M14.evaluateSafeBox(item);
        if (G.SFX) G.SFX.play('pickup');
        say(isOverweight() ? '超重强搬 ' + item.name : '入包 ' + item.name, isOverweight() ? '#ff9a3d' : TIER[item.tier].color);
        return { ok: true, mode: 'packed' };
      }
      spawnDrop(item, fxX, fxY, Math.random() * Math.PI * 2, { isFreshLoot: true, ignorePickupTimer: 0.2 });
      say('包满掉落在脚下：' + item.name, TIER[item.tier].color);
      return { ok: true, mode: 'dropped' };
    }

    var combat = curInv.combatMods;
    // M14.1 先查同源（combatMods + pack），命中直接零负重零占格叠加，跳过满包/超重拦截
    if (item.category === 'mod' && G.M14 && G.M14.tryZeroWeightStack) {
      var fused = G.M14.tryZeroWeightStack(item);
      if (fused) return { ok: true, mode: 'stacked', stacks: fused.stacks, item: fused };
    }
    var existingMod = item.category === 'mod' ? findEquippedModById(item.id) : null;
    if (existingMod) {
      stackIntoEquipped(existingMod, item, { sfx: 'fusion' });
      return { ok: true, mode: 'stacked', stacks: existingMod.stacks };
    }
    if (isPureLoot() || G.canEquipCombatMod(combat, item.tier)) {
      combat.push(item);
      stableSortCombatMods(combat);
      recalcStats();
      if (G.M14 && G.M14.evaluateSafeBox) G.M14.evaluateSafeBox(item);
      if (G.SFX) G.SFX.play('pickup');
      say('+ ' + getItemDisplayName(item), TIER[item.tier].color);
      return { ok: true, mode: 'equipped' };
    }

    if (carryLoad() + item.weight <= hardCarryCap()) {
      curInv.pack.push(item);
      Items.syncHUD();
      if (G.M14 && G.M14.evaluateSafeBox) G.M14.evaluateSafeBox(item);
      if (G.SFX) G.SFX.play('pickup');
      say((isOverweight() ? '同阶满额·超重入包 ' : '同阶满额·入包 ') + getItemDisplayName(item), isOverweight() ? '#ff9a3d' : TIER[item.tier].color);
      return { ok: true, mode: 'packed' };
    }

    spawnDrop(item, fxX, fxY, Math.random() * Math.PI * 2, {
      isFreshLoot: true,
      ignorePickupTimer: 0.2
    });
    say('同阶槽与包均满，掉落在脚下：' + getItemDisplayName(item), TIER[item.tier].color);
    return { ok: true, mode: 'dropped' };
  };

  // 统计【战备槽 + 物资包】的白/绿/红携行总数（留给 M3 AI 掠夺者复用）
  Items.tierCounts = function (customInv) {
    var res = { white: 0, green: 0, red: 0 };
    var target = customInv || G.game.inventory;
    if (!target) return res;
    var lists = [target.combatMods, target.pack];
    for (var li = 0; li < lists.length; li++) {
      var list = lists[li];
      if (!list) continue;
      for (var i = 0; i < list.length; i++) {
        var t = list[i].tier;
        if (t === 'white' || t === 'green' || t === 'red') res[t] += 1;
      }
    }
    return res;
  };

  function say(text, color) {
    if (!G.game || !G.game.player) return;
    if (G.game.spawnPlayerText) {
      G.game.spawnPlayerText(text, color || '#ffd45a', 15);
    } else {
      G.game.spawnText(G.game.player.x, G.game.player.y - 56, text, color || '#ffd45a', 15);
    }
  }

  // ==================== 全量重算属性 + 重建钩子 ====================
  // 仅读取 combatMods + trinkets，严禁读取 pack，严禁写入开火移速乘系数，严禁重置血量/CD
  function recalcStats() {
    var p = G.game.player;
    if (!p) return;
    var base = G.CFG.player;
    var L = LC();
    var cnt = countById(inv().combatMods.concat(inv().trinkets));
    var n = function (id) {
      return cnt[id] || 0;
    };
    var s = p.stats;
    G.stats = s;
    var ocCfg = (G.CFG.meta && G.CFG.meta.overclock) || { shieldPerLevel: 20, statScalePerLevel: 0.25, chainJumpsPerLevel: 1, blastRadiusPctPerLevel: 0.15, missileCountPerLevel: 1 };

    var subMove = 0;
    var subFire = 0;
    var subDmg = 0;
    var subShield = 0;
    var subDashMult = 1;
    var chainCount = 0;
    var chainOcSum = 0;
    var chainFireBonus = 0;
    var chainRedMultSum = 0;
    var blastCount = 0;
    var blastOcSum = 0;
    var blastDmgBonus = 0;
    var blastRedMultSum = 0;
    var missileCount = 0;
    var missileOcSum = 0;
    var missileFireBonus = 0;
    var missileRedMultSum = 0;
    var ocShieldBonus = 0;

    var combatList = inv().combatMods;
    for (var mi = 0; mi < combatList.length; mi++) {
      var m = combatList[mi];
      var isRedMod = m.category === 'mod' && m.tier === 'red';
      var st = m.category === 'mod' ? Math.max(1, Math.floor(m.stacks || 1)) : 1;
      var oc = isRedMod ? (m.overclock || 0) : 0;
      var redMult = (1 + oc * ocCfg.statScalePerLevel) * (1 + (st - 1) * 0.65);

      if (m.id === 'chain') {
        chainCount += st;
        chainOcSum += oc;
        chainRedMultSum += redMult;
        chainFireBonus += L.chain.fireRateBonus * redMult;
      } else if (m.id === 'blast') {
        blastCount += st;
        blastOcSum += oc;
        blastRedMultSum += redMult;
        blastDmgBonus += L.blast.damageBonus * redMult;
      } else if (m.id === 'missile') {
        missileCount += st;
        missileOcSum += oc;
        missileRedMultSum += redMult;
        missileFireBonus += L.missile.fireRateBonus * redMult;
      }

      if (isRedMod) {
        ocShieldBonus += oc * ocCfg.shieldPerLevel;
        if (m.substat) {
          if (m.substat.key === 'moveSpeed') subMove += m.substat.value;
          else if (m.substat.key === 'fireRate') subFire += m.substat.value;
          else if (m.substat.key === 'damage') subDmg += m.substat.value;
          else if (m.substat.key === 'maxShield') subShield += m.substat.value;
          else if (m.substat.key === 'dashCd') subDashMult *= (1 - m.substat.value);
        }
      }
    }

    var m14Sum = (G.M14 && G.M14.getCombatStackSummary) ? G.M14.getCombatStackSummary(combatList) : null;
    var m14DmgMult = m14Sum ? m14Sum.dmgMult : 1.0;
    var m14RateBonus = m14Sum ? m14Sum.rateBonus : 0;
    var m14CritBonus = m14Sum ? m14Sum.critBonus : 0;
    var m14PierceBonus = m14Sum ? m14Sum.pierceBonus : 0;

    var moveMult = Math.max(L.minMoveRatio, 1 + 0.18 * n('pendant') - 0.12 * n('bag') + subMove);
    var fireMult =
      1 +
      0.20 * n('fastmag') +
      0.10 * n('prism') +
      0.10 * n('homing') +
      0.12 * n('pendant') +
      chainFireBonus +
      missileFireBonus +
      subFire +
      m14RateBonus;
    var dmgMult = (1 + 0.20 * n('pierce') + 0.25 * n('reaper') + blastDmgBonus + subDmg) * m14DmgMult;

    var heroes = G.CFG.heroes || {};
    var heroId = p.heroId || (G.Stash && G.Stash.getSelectedHero ? G.Stash.getSelectedHero() : (G.CFG.defaultHero || 'rifleman'));
    var hero = heroes[heroId] || heroes.rifleman || {
      id: 'rifleman',
      baseProjectiles: base.projectileCount,
      spreadDeg: 2,
      fireRateMult: 1,
      damageMult: 1,
      rangeMult: 1,
      bulletSpeedMult: 1,
      maxRange: 0
    };
    p.heroId = hero.id;

    // 弹丸上限 14 / 弹射上限 10：超出叠层每层自动转 +15% 伤害
    var rawProj = (hero.baseProjectiles || base.projectileCount) + n('multi');
    var excessProj = Math.max(0, rawProj - 14);
    var rawRicochet = base.ricochet + 2 * n('prism');
    var excessRicochet = Math.max(0, Math.ceil((rawRicochet - 10) / 2));
    var overflowDmgMult = 1 + (excessProj + excessRicochet) * 0.15;

    // 暴击溢出：总暴击率上限 1.0，溢出部分 1:1 转入 critMult（封顶 4.0）
    var rawCrit = (hero.id === 'rifleman' ? (hero.critChance || 0.10) : 0) + 0.12 * n('glasses') + 0.12 * n('scythe') + m14CritBonus;
    var critChance = Math.min(1.0, rawCrit);
    var critMult = Math.min(4.0, (hero.critMult || 2.0) + Math.max(0, rawCrit - 1.0));

    // 月球腐化舱（玻璃刀）：每层全伤 x2（上限 64x），最大血盾同步 x0.5（maxHp>=1, maxShield>=0）
    var gStacks = Math.max(0, Math.floor(p.glassStacks || 0));
    var glassMaxMult = (G.CFG.shrines && G.CFG.shrines.glassMaxMult) || 64;
    var glassDmgMult = Math.min(glassMaxMult, Math.pow(2, gStacks));
    var hpBase = Math.round(base.maxHp * (hero.hpMult || 1)) + 25 * n('bag');

    s.maxHp = gStacks > 0 ? Math.max(1, Math.floor(hpBase * Math.pow(0.5, gStacks))) : hpBase;
    s.moveSpeed = base.moveSpeed * moveMult;
    s.fireRate = Math.min(base.fireRate * (hero.fireRateMult || 1) * fireMult, 1 / L.minFireInterval);
    var voidDmgMult = (G.VoidCore && G.VoidCore.getDamageMult) ? G.VoidCore.getDamageMult() : 1.0;
    s.damage = base.damage * (hero.damageMult || 1) * dmgMult * overflowDmgMult * glassDmgMult * voidDmgMult;
    s.projectileCount = Math.min(14, rawProj);
    s.spreadDeg = hero.spreadDeg != null ? hero.spreadDeg : 2;
    s.bulletSpeed = G.CFG.bullet.speed * (hero.bulletSpeedMult || 1);
    s.bulletLife = G.CFG.bullet.life * (hero.rangeMult || 1);
    s.bulletMaxRange = hero.maxRange || 0;
    s.ricochet = Math.min(10, rawRicochet);
    s.pierce = (hero.basePierce || 0) + n('pierce') + m14PierceBonus;
    s.homing = n('homing') > 0 ? Math.min(L.homing.max, L.homing.base + (n('homing') - 1) * L.homing.perStack) : 0;
    s.damageTaken = 1 + 0.15 * n('ring');
    s.dashCdMult = Math.max(0.25, (1 + 0.15 * n('reaper')) * Math.pow(0.88, n('multi')) * subDashMult);
    s.lifesteal = 4 * n('fang');
    s.critChance = critChance;
    s.critMult = critMult;
    s.critHeal = 5 * n('scythe');
    s.eliteBonus = 0.20 * n('pierce');
    s.crowbarBonus = 0.45 * n('crowbar');
    s.moveHealPerSec = 2.5 * n('pendant');
    s.voidExecuteChance = Math.min(0.25, 0.05 * n('reaper'));
    s.carryCap = carryCap();

    // 战备品质战术护盾上限（严禁在此自动回满护盾）
    var shieldBonus = G.CFG.shield ? G.CFG.shield.modBonus : { white: 10, green: 25, red: 50 };
    var maxShield = 0;
    for (var si = 0; si < combatList.length; si++) {
      maxShield += shieldBonus[combatList[si].tier] || 0;
    }
    maxShield += ocShieldBonus + subShield + 30 * n('shrimp');
    if (gStacks > 0) maxShield = Math.max(0, Math.floor(maxShield * Math.pow(0.5, gStacks)));
    s.maxShield = maxShield;
    p.maxShield = maxShield;
    p.shield = Math.min(p.shield || 0, p.maxShield);

    if (p.hp > s.maxHp) p.hp = s.maxHp;

    if (G.M17Arsenal && G.M17Arsenal.applyPassiveStats) {
      G.M17Arsenal.applyPassiveStats(s, p, cnt, combatList);
    }

    // 重建事件钩子
    G.hooks = { onFire: [], onHit: [], onKill: [] };
    G.hooks.onKill.push(onKillLoot);
    if (G.M17Arsenal && G.M17Arsenal.registerHooks) {
      G.M17Arsenal.registerHooks(G.hooks, cnt);
    }

    if (n('fang') > 0) {
      G.hooks.onKill.push(function (pl) {
        var pp = pl.player;
        if (!pp || pp.hp <= 0) return;
        var heal = pp.stats.lifesteal;
        var before = pp.hp;
        pp.hp = Math.min(pp.stats.maxHp, pp.hp + heal);
        if (pp.hp > before) G.game.spawnText(pp.x, pp.y - 24, '+' + Math.round(pp.hp - before), '#6ef7c8', 14);
      });
    }

    if (n('scythe') > 0) {
      G.hooks.onHit.push(function (pl) {
        if (pl.isProc || !pl.bullet || !pl.bullet.isCrit) return;
        if (!takeShotQuota('scythe', pl.bullet.shotId, 1)) return;
        var pp = G.game.player;
        if (!pp || pp.hp <= 0 || pp.hp >= pp.stats.maxHp) return;
        var before = pp.hp;
        pp.hp = Math.min(pp.stats.maxHp, pp.hp + pp.stats.critHeal);
        if (pp.hp > before) G.game.spawnText(pp.x, pp.y - 30, '+' + Math.round(pp.hp - before), '#7cffb2', 13);
      });
    }

    if (n('homing') > 0) {
      var slowDur = 2.0 + (n('homing') - 1) * 0.8;
      G.hooks.onHit.push(function (pl) {
        if (pl.isProc || !pl.enemy || pl.enemy.dead) return;
        pl.enemy.slowTimer = Math.max(pl.enemy.slowTimer || 0, slowDur);
        pl.enemy.slowMult = 0.65;
      });
    }

    if (n('wisp') > 0) {
      var wCfg = L.wisp || { radius: 135, radiusPerStack: 28, maxRadius: 260, damageRatio: 1.40, stackBonus: 0.65 };
      var wispCount = n('wisp');
      var wispRadius = Math.min(wCfg.maxRadius, wCfg.radius + (wispCount - 1) * wCfg.radiusPerStack);
      var wispRatio = wCfg.damageRatio * (1 + (wispCount - 1) * wCfg.stackBonus);
      G.hooks.onKill.push(function (pl) {
        if (pl.isProc) return;
        if ((G._killChainDepth || 0) >= 3) return;
        G._killChainDepth = (G._killChainDepth || 0) + 1;
        try {
          blastAt(pl.enemy, wispRadius, G.game.player.stats.damage * wispRatio, {
            includeSrc: false,
            particles: 12,
            shake: 6
          });
        } finally {
          G._killChainDepth -= 1;
        }
      });
    }

    if (n('ring') > 0) {
      var ringCount = n('ring');
      var ringRadius = 140 + (ringCount - 1) * 25;
      var ringRatio = 0.45 * ringCount;
      G.hooks.onKill.push(function (pl) {
        if (pl.isProc) return;
        if ((G._killChainDepth || 0) >= 3) return;
        G._killChainDepth = (G._killChainDepth || 0) + 1;
        try {
          voidCollapseAt(pl.enemy, ringRadius, G.game.player.stats.damage * ringRatio);
        } finally {
          G._killChainDepth -= 1;
        }
      });
    }

    if (n('shrimp') > 0) {
      var shrimpRatio = 0.35 * n('shrimp');
      G.hooks.onHit.push(function (pl) {
        if (pl.isProc || !pl.enemy) return;
        var pp = G.game.player;
        if (!pp || pp.shield <= 0 || G.game.bullets.length >= 180) return;
        if (pl.bullet && !takeShotQuota('shrimp', pl.bullet.shotId, 2)) return;
        var baseHitDmg = pl.bullet && Number.isFinite(pl.bullet.damage)
          ? pl.bullet.damage
          : pp.stats.damage;
        var ang = Math.atan2(pl.enemy.y - pp.y, pl.enemy.x - pp.x);
        var b = new G.Bullet(
          pp.x + Math.cos(ang) * (pp.radius + 6),
          pp.y + Math.sin(ang) * (pp.radius + 6),
          ang,
          780,
          baseHitDmg * shrimpRatio,
          G.CFG.bullet.radius + 0.8,
          1.4,
          true,
          0
        );
        b.homing = 9.0;
        b.homingRange = 650;
        b.isProcBullet = true;
        b.weaponKind = 'void';
        b.color = '#c46bff';
        b.target = pl.enemy.dead ? null : pl.enemy;
        G.game.bullets.push(b);
      });
    }

    if (chainCount > 0) {
      var starJumps = (G.M17Arsenal && G.M17Arsenal.getChainStarBonus) ? G.M17Arsenal.getChainStarBonus() : 0;
      var rawJumps = L.chain.baseJumps + (chainCount - 1) * L.chain.jumpsPerStack + chainOcSum * ocCfg.chainJumpsPerLevel + starJumps;
      var jumps = Math.min(16, rawJumps);
      var excessChainLayers = Math.max(0, Math.ceil((rawJumps - 12) / Math.max(1, L.chain.jumpsPerStack)));
      var chainDmgRatio = L.chain.damageRatio * chainRedMultSum * (1 + excessChainLayers * 0.15);
      G.hooks.onHit.push(function (pl) {
        if (pl.isProc) return;
        var baseHitDmg = pl.bullet && Number.isFinite(pl.bullet.damage)
          ? pl.bullet.damage
          : G.game.player.stats.damage;
        chainLightning(pl.enemy, baseHitDmg * chainDmgRatio, jumps);
      });
    }

    if (blastCount > 0) {
      var starBlastMult = (G.M17Arsenal && G.M17Arsenal.getBlastStarRadiusMult) ? G.M17Arsenal.getBlastStarRadiusMult() : 1.0;
      var baseRadius = Math.min(L.blast.maxRadius, L.blast.radius + (blastCount - 1) * L.blast.radiusPerStack);
      var radius = Math.min(340, baseRadius * (1 + blastOcSum * ocCfg.blastRadiusPctPerLevel) * starBlastMult);
      var ratio = L.blast.damageRatio * blastRedMultSum * (starBlastMult > 1.3 ? 1.25 : 1.0);
      G.hooks.onHit.push(function (pl) {
        if (pl.isProc || !pl.enemy) return;
        var baseHitDmg = pl.bullet && Number.isFinite(pl.bullet.damage)
          ? pl.bullet.damage
          : G.game.player.stats.damage;
        var showFx = !(pl.bullet && pl.bullet.shotId) || takeShotQuota('blastFx', pl.bullet.shotId, 2);
        blastAt(pl.enemy, radius, baseHitDmg * ratio, {
          includeSrc: true,
          particles: 5,
          shake: 2.2,
          noFx: !showFx
        });
      });
    }

    if (missileCount > 0) {
      var starMissile = (G.M17Arsenal && G.M17Arsenal.getMissileStarExtra) ? G.M17Arsenal.getMissileStarExtra() : 0;
      var rawMissiles = L.missile.perStack * missileCount + missileOcSum * ocCfg.missileCountPerLevel + starMissile;
      var total = Math.min(14, rawMissiles);
      var excessMissileLayers = Math.max(0, Math.ceil((rawMissiles - 14) / Math.max(1, L.missile.perStack)));
      var missileDmgRatio = L.missile.damageRatio * missileRedMultSum * (1 + excessMissileLayers * 0.15);
      G.hooks.onFire.push(function (pl) {
        var pp = pl.player;
        pp.shotCounter = (pp.shotCounter || 0) + 1;
        if (pp.shotCounter % L.missile.every !== 0) return;
        var baseAng = Number.isFinite(pl.angle) ? pl.angle : pp.aimAngle || 0;
        for (var i = 0; i < total; i++) {
          var ang = baseAng + (i - (total - 1) / 2) * L.missile.spread;
          var b = new G.Bullet(
            pp.x + Math.cos(ang) * (pp.radius + 8),
            pp.y + Math.sin(ang) * (pp.radius + 8),
            ang,
            L.missile.speed,
            pp.stats.damage * missileDmgRatio,
            G.CFG.bullet.radius + 1.8,
            L.missile.life,
            true,
            0
          );
          b.homing = L.missile.turn;
          b.homingRange = L.missile.range;
          b.isMissile = true;
          b.weaponKind = 'missile';
          b.ocLevel = missileOcSum;
          b.color = '#ff9a3d';
          G.game.bullets.push(b);
        }
        if (G.SynergyCombo && G.SynergyCombo.onMissileSalvo) G.SynergyCombo.onMissileSalvo(pp, baseAng);
      });
    }

    Items.syncHUD();
    if (G.SynergyCombo && G.SynergyCombo.recalc) G.SynergyCombo.recalc();
  }
  Items.recalcStats = recalcStats;

  // ==================== 触发类效果（isProc = true，严禁二次触发 onHit） ====================
  function allHostiles() {
    return G.getAllHostiles ? G.getAllHostiles() : G.game.enemies;
  }

  function nearestUnhit(x, y, range, hit) {
    var best = null;
    var bd = range;
    var list = allHostiles();
    for (var i = 0; i < list.length; i++) {
      var e = list[i];
      if (e.dead || hit[e.uid]) continue;
      var d = U.dist(x, y, e.x, e.y);
      if (d < bd) {
        bd = d;
        best = e;
      }
    }
    return best;
  }

  function chainLightning(src, damage, jumps) {
    var hit = {};
    hit[src.uid] = true;
    var cur = src;
    var jumped = false;
    for (var j = 0; j < jumps; j++) {
      var next = nearestUnhit(cur.x, cur.y, LC().chain.range, hit);
      if (!next) break;
      hit[next.uid] = true;
      jumped = true;
      addBolt(cur.x, cur.y, next.x, next.y, Math.max(1, jumps - 3));
      next.takeDamage(damage, Math.atan2(next.y - cur.y, next.x - cur.x), null, false, true);
      cur = next;
    }
    if (jumped) {
      if (G.game.addDirectionalShake) G.game.addDirectionalShake(cur.x - src.x, cur.y - src.y, 4.0, 0.09);
      if (G.SFX) G.SFX.play('chain');
    }
  }

  function pushFx(entry) {
    fx.push(entry);
    while (fx.length > 48) fx.shift();
  }

  function blastAt(src, radius, damage, opts) {
    var o = opts || {};
    var includeSrc = !!o.includeSrc;
    var pCount = o.particles != null ? o.particles : 14;
    var shake = o.shake != null ? o.shake : 8;
    if (!o.noFx) {
      pushFx({ kind: 'blast', x: src.x, y: src.y, r: radius, life: 0.34, max: 0.34, power: Math.min(2.2, radius / 150) });
      G.game.spawnParticles(src.x, src.y, '#ff9a3d', pCount, 300);
      if (G.game.addDirectionalShake && G.game.player) {
        G.game.addDirectionalShake(src.x - G.game.player.x, src.y - G.game.player.y, Math.min(8, shake), 0.13);
      } else {
        G.game.addShake(shake);
      }
      if (G.SFX) G.SFX.play('blast');
    }
    var list = allHostiles().slice();
    for (var i = 0; i < list.length; i++) {
      var e = list[i];
      if (e.dead || (!includeSrc && e === src)) continue;
      if (U.dist(src.x, src.y, e.x, e.y) <= radius + e.radius) {
        e.takeDamage(damage, Math.atan2(e.y - src.y, e.x - src.x), null, false, true);
      }
    }
  }

  function voidCollapseAt(src, radius, damage) {
    pushFx({ kind: 'void', x: src.x, y: src.y, r: radius, life: 0.30, max: 0.30, power: 1.2 });
    G.game.spawnParticles(src.x, src.y, '#c46bff', 10, 220);
    if (G.SFX) G.SFX.play('void');
    var list = allHostiles().slice();
    for (var i = 0; i < list.length; i++) {
      var e = list[i];
      if (e.dead || e === src) continue;
      var d = U.dist(src.x, src.y, e.x, e.y);
      if (d <= radius + e.radius) {
        if (!e.isBoss && !e.isVoidMirror) {
          var pullAng = Math.atan2(src.y - e.y, src.x - e.x);
          var pullForce = 240 * (1 - (e.knockbackResist || 0));
          if (typeof e.kbX === 'number') e.kbX += Math.cos(pullAng) * pullForce;
          if (typeof e.kbY === 'number') e.kbY += Math.sin(pullAng) * pullForce;
        }
        e.takeDamage(damage, Math.atan2(e.y - src.y, e.x - src.x), null, false, true);
      }
    }
  }

  function addBolt(x1, y1, x2, y2, power) {
    var pts = [{ x: x1, y: y1 }];
    var segs = 4;
    var nx = -(y2 - y1);
    var ny = x2 - x1;
    var len = Math.hypot(nx, ny) || 1;
    nx /= len;
    ny /= len;
    for (var i = 1; i < segs; i++) {
      var t = i / segs;
      var off = U.rand(-12, 12);
      pts.push({ x: x1 + (x2 - x1) * t + nx * off, y: y1 + (y2 - y1) * t + ny * off });
    }
    pts.push({ x: x2, y: y2 });
    pushFx({ kind: 'bolt', pts: pts, life: 0.18, max: 0.18, power: Math.min(2.2, power || 1) });
  }

  // ==================== 掉落物生成与上限淘汰 ====================
  function rollModOrValuable(tier, modChance) {
    var pickMod = Math.random() < modChance;
    var pool = pickMod ? MOD_POOL[tier] : VALUABLE_POOL[tier];
    if (!pool || !pool.length) pool = MOD_POOL[tier] || VALUABLE_POOL[tier];
    return createItem(pickFrom(pool));
  }

  function findDropSpot(x, y, baseAng) {
    var drops = G.game.drops;
    var best = null;
    var bestScore = -1;
    for (var t = 0; t < 12; t++) {
      var ang = baseAng + t * 0.8;
      var r = 36 + (t % 3) * 16;
      var px = clampX(x + Math.cos(ang) * r);
      var py = clampY(y + Math.sin(ang) * r);
      var minD = Infinity;
      for (var i = 0; i < drops.length; i++) {
        minD = Math.min(minD, U.dist(px, py, drops[i].tx, drops[i].ty));
      }
      if (minD >= 34) return { x: px, y: py };
      if (minD > bestScore) {
        bestScore = minD;
        best = { x: px, y: py };
      }
    }
    return best;
  }

  function enforceDropCap() {
    var drops = G.game.drops;
    var cap = LC().dropCap;
    var order = ['white', 'green', 'purple']; // 永不自动删除红装
    while (drops.length > cap) {
      var evictIdx = -1;
      for (var oi = 0; oi < order.length; oi++) {
        var tier = order[oi];
        for (var i = 0; i < drops.length; i++) {
          if (drops[i].item.tier === tier) {
            evictIdx = i;
            break;
          }
        }
        if (evictIdx >= 0) break;
      }
      if (evictIdx < 0) break; // 全场都是红装时停止淘汰
      drops.splice(evictIdx, 1);
    }
  }

  // 第3关前每关最多掉落 2 件红装（含红模组与红色量子核心）的最终物理闸门
  function enforceStageRedCap(item, options) {
    if (!item || item.tier !== 'red') return item;
    var isPlayerDrop = !!(options && (options.ejectDist != null || options.isFreshLoot === false));
    if (isPlayerDrop) return item;
    if (item._stageRedCounted) return item;
    if (G.M15 && G.M15.isStageRedCapped && G.M15.isStageRedCapped()) {
      if (item.category === 'valuable') return DEFS.hdd ? createItem(DEFS.hdd) : item;
      var gPool = MOD_POOL.green || [];
      return gPool.length ? createItem(pickFrom(gPool)) : item;
    }
    item._stageRedCounted = true;
    if (G.M15 && G.M15.recordStageRedDrop) G.M15.recordStageRedDrop();
    return item;
  }
  Items.enforceStageRedCap = enforceStageRedCap;

  Items.clearGroundDrops = function () {
    var n = (G.game && G.game.drops) ? G.game.drops.length : 0;
    if (G.game) G.game.drops = [];
    Items.lockedDrop = null;
    Items.lockedTarget = null;
    return n;
  };

  function spawnDrop(itemOrDef, x, y, baseAng, opts) {
    var game = G.game;
    var options = opts || {};
    var item = enforceStageRedCap(ensureItem(itemOrDef), options);
    var ox = clampX(x);
    var oy = clampY(y);
    var spot;

    if (options.ejectDist != null) {
      spot = {
        x: clampX(ox + Math.cos(baseAng) * options.ejectDist),
        y: clampY(oy + Math.sin(baseAng) * options.ejectDist)
      };
    } else {
      spot = findDropSpot(ox, oy, baseAng);
    }

    var in2DNow = !!(G.DimCinema && G.DimCinema.isIn2DMode && G.DimCinema.isIn2DMode());
    game.drops.push({
      uid: item.uid,
      item: item,
      x: options.instant ? spot.x : ox,
      y: options.instant ? spot.y : oy,
      sx: ox,
      sy: oy,
      tx: spot.x,
      ty: spot.y,
      z: in2DNow ? 14 : 0,
      vz: in2DNow ? 240 : 0,
      t: options.instant ? 1 : 0,
      ignorePickupTimer: options.ignorePickupTimer || 0
    });

    enforceDropCap();

    if (options.isFreshLoot && item.tier === 'red' && G.SFX) {
      G.SFX.play('redDrop');
      G.game.spawnText(spot.x, spot.y - 42, '★ 出大红：' + getItemDisplayName(item) + ' ★', '#ff4d5e', 17);
    }
  }
  Items.spawnDrop = spawnDrop;

  function spawnLoot(items, x, y) {
    var base = Math.random() * Math.PI * 2;
    for (var i = 0; i < items.length; i++) {
      spawnDrop(items[i], x, y, base + (i * Math.PI * 2) / items.length, { isFreshLoot: true });
    }
  }

  function onKillLoot(pl) {
    var e = pl.enemy;
    if (!e || e._voidErased || e.isRaider || e.isBoss || e.isBounty || e.isVoidMirror) return;
    var L = LC();
    var wave = G.game.wave || 1;
    if (e.isElite) {
      var eChance = L.elite && L.elite.dropChance != null ? L.elite.dropChance : 0.70;
      if (Math.random() < eChance) {
        var eliteItem = rollFromDropTable('elite', { wave: wave });
        if (eliteItem) {
          if (G.M14 && G.M14.spawnDecodeCrate) G.M14.spawnDecodeCrate(eliteItem, e.x, e.y);
          else spawnLoot([eliteItem], e.x, e.y);
        }
      }
      if (G.M15 && G.M15.spawnBeltDrop && Math.random() < 0.35) G.M15.spawnBeltDrop(e.x + 28, e.y - 12);
    } else if (Math.random() < L.mob.dropChance) {
      var mobItem = rollFromDropTable('mob', { wave: wave });
      if (mobItem) spawnLoot([mobItem], e.x, e.y);
    } else if (G.M15 && G.M15.spawnBeltDrop && Math.random() < 0.035) {
      G.M15.spawnBeltDrop(e.x, e.y);
    }
  }

  Items.applyElite = function (e) {
    var c = LC().elite;
    var wave = e.wave || G.game.wave || 1;
    var dCfg = G.getDifficultyCfg ? G.getDifficultyCfg() : { enemyHpMult: 1, enemyDmgMult: 1 };
    var baseHp = e.baseHp || G.CFG.enemies[e.type].hp;
    var baseContact = e.baseContactDamage || G.CFG.enemies[e.type].contactDamage;
    var stScale = (G.M14 && G.M14.getStageScaling) ? G.M14.getStageScaling() : { hp: 1, atk: 1, spd: 1 };
    var sbAlert = (G.M14 && G.M14.getSnowballAlertMult) ? G.M14.getSnowballAlertMult() : 1.0;
    var hpMult = Math.pow(c.hpExpBase || 1.55, wave - 1) * (dCfg.enemyHpMult || 1) * stScale.hp;
    var dmgMult = (1 + (wave - 1) * (c.dmgScalePerWave != null ? c.dmgScalePerWave : 0.18)) * c.damageMult * (dCfg.enemyDmgMult || 1) * stScale.atk;
    e.isElite = true;
    e.radius *= c.radiusMult;
    e.maxHp = Math.round(baseHp * c.hpMult * hpMult);
    e.hp = e.maxHp;
    if (wave >= (c.shieldStartWave || 2)) {
      e.maxShield = Math.round(e.maxHp * (c.shieldRatio || 0.35));
      e.shield = e.maxShield;
    } else {
      e.maxShield = 0;
      e.shield = 0;
    }
    e.speed *= c.speedMult * stScale.spd * sbAlert;
    e.contactDamage = Math.round(baseContact * dmgMult);
    e.bulletDamage = Math.round(G.CFG.enemyBullet.damage * dmgMult);
    e.knockbackResist = c.knockbackResist;
    e.color = c.color;
    e.accent = c.accent;
  };

  // ==================== 物资箱 ====================
  Items.topUpChests = function (target) {
    var game = G.game;
    var L = LC();
    var w = G.CFG.world;
    var guard = 0;
    var rfn = (game.wave <= 1 && G.RunMeta && G.RunMeta.randLayout) ? G.RunMeta.randLayout : Math.random;
    while (game.chests.length < target && guard < 400) {
      guard++;
      var x = L.inset + rfn() * (w.width - L.inset * 2);
      var y = L.inset + rfn() * (w.height - L.inset * 2);
      if (G.DimCollapse && G.DimCollapse.getPhase && G.DimCollapse.getPhase() > 0 && G.DimCollapse.getDistOutside && G.DimCollapse.getDistOutside(x, y) > 0) continue;
      if (U.dist(x, y, game.player.x, game.player.y) < L.chestSafeRadius) continue;
      if (G.M3 && G.M3.furnace && U.dist(x, y, G.M3.furnace.x, G.M3.furnace.y) < 140) continue;
      var nearShrine = false;
      if (G.Shrines && G.Shrines.list) {
        for (var si = 0; si < G.Shrines.list.length; si++) {
          if (U.dist(x, y, G.Shrines.list[si].x, G.Shrines.list[si].y) < 260) {
            nearShrine = true;
            break;
          }
        }
      }
      if (nearShrine) continue;
      var ok = true;
      for (var i = 0; i < game.chests.length; i++) {
        if (U.dist(x, y, game.chests[i].x, game.chests[i].y) < L.chestMinGap) {
          ok = false;
          break;
        }
      }
      if (ok) game.chests.push({ x: x, y: y, progress: 0 });
    }
  };

  function openChest(c) {
    var pure = !!(G.TimeFlow && G.TimeFlow.isPureMode && G.TimeFlow.isPureMode());
    var mutTier = (c && c.mutTier) || 0;
    var mutMult = (c && c.mutMult) || 1.0;

    if (pure) {
      if (G.LawCores && G.LawCores.onChestOpened) G.LawCores.onChestOpened(c);
      // 减法 2.0：宝箱产出零文字纯估值奇物，按黑区畸变倍率（×1.0 / ×1.6 / ×2.6 / ×4.0）暴涨！
      var vTier = mutTier >= 2 ? 'red' : (mutTier === 1 ? 'green' : (Math.random() < 0.22 ? 'green' : 'white'));
      var vPool = VALUABLE_POOL[vTier] && VALUABLE_POOL[vTier].length ? VALUABLE_POOL[vTier] : VALUABLE_POOL.white;
      var treas = createItem(pickFrom(vPool));
      var basePrice = vTier === 'red' ? 18000 : (vTier === 'green' ? 6000 : 1800);
      var stakeLoot = (G.RunMeta && G.RunMeta.getStakeLootMult) ? G.RunMeta.getStakeLootMult() : 1.0;
      treas.value = Math.round(Math.max(basePrice, treas.value || basePrice) * mutMult * stakeLoot);
      if (mutTier === 3) {
        treas.name = '奇点棱彩秘宝';
        treas.tier = 'red';
        treas.quality = 'red';
      } else if (mutTier === 2) {
        treas.name = '黑渊猩红奇物';
        treas.tier = 'red';
        treas.quality = 'red';
      } else if (mutTier === 1) {
        treas.name = '暗渊辐照遗物';
      }
      var res = Items.acquireItem(treas, { x: c.x, y: c.y });
      var col = mutTier === 3 ? '#fbbf24' : (mutTier >= 2 ? '#ff1e3c' : (mutTier === 1 ? '#f59e0b' : '#38bdf8'));
      var tag = mutTier > 0 ? (' ×' + mutMult.toFixed(1)) : '';
      if (G.game) {
        G.game.spawnParticles(c.x, c.y, col, mutTier >= 2 ? 26 : 16, mutTier >= 2 ? 320 : 240);
        G.game.addShake(mutTier >= 2 ? 6.5 : 3.2);
        if (G.game.spawnText) {
          G.game.spawnText(c.x, c.y - 26, '+' + formatMoney(treas.value) + tag + ' · ' + treas.name, col, mutTier >= 2 ? 18 : 15);
        }
      }
      if (G.JuiceVFX && G.JuiceVFX.spawnPickupFx) G.JuiceVFX.spawnPickupFx(c.x, c.y, treas.tier);
      if (G.SFX && mutTier >= 2) G.SFX.play('redDrop');
      return res;
    }

    var item = rollFromDropTable('chest', { wave: G.game.wave || 1 });
    if (item) {
      if (item.tier !== 'white' && G.M14 && G.M14.spawnDecodeCrate) G.M14.spawnDecodeCrate(item, c.x, c.y);
      else spawnLoot([item], c.x, c.y);
    }
    if (G.M15 && G.M15.spawnBeltDrop && Math.random() < 0.30) G.M15.spawnBeltDrop(c.x - 24, c.y + 18);
    G.game.spawnParticles(c.x, c.y, '#ffd45a', 16, 260);
    G.game.addShake(3);
  }

  function canAutoStackDrop(dr) {
    if (!dr || !dr.item || dr.ignorePickupTimer > 0) return false;
    var it = dr.item;
    if (it.category !== 'mod' || it._undecoded) return false;
    return !!findEquippedModById(it.id);
  }

  function distToPlayerDim(p, ox, oy, oz) {
    var in2D = !!(G.DimCinema && G.DimCinema.isIn2DMode && G.DimCinema.isIn2DMode());
    if (!in2D) return U.dist(p.x, p.y, ox, oy);
    if (G.DimCinema.isPointIn2DLane && !G.DimCinema.isPointIn2DLane(oy)) return Infinity;
    return Math.hypot(p.x - ox, (p.z || 0) - (oz || 0));
  }

  // ==================== 精准拾取锁框筛选（自选核心 > 红 > 紫 > 绿 > 白，同级取最近） ====================
  function findLockedTarget() {
    var p = G.game.player;
    if (!p) return null;
    var range = LC().pickupRange;
    var best = null;
    var bestRank = -1;
    var bestDist = Infinity;

    if (G.M3 && G.M3.cores) {
      var cores = G.M3.cores;
      for (var ci = 0; ci < cores.length; ci++) {
        var core = cores[ci];
        var cd = distToPlayerDim(p, core.x, core.y, core.z || 0);
        if (cd > range) continue;
        var crank = 100 + (PICKUP_TIER_RANK[core.tier] || 0);
        if (crank > bestRank || (crank === bestRank && cd < bestDist)) {
          bestRank = crank;
          bestDist = cd;
          best = { kind: 'core', target: core };
        }
      }
    }

    var list = G.game.drops;
    for (var i = 0; i < list.length; i++) {
      var dr = list[i];
      if (dr.ignorePickupTimer > 0) continue;
      var d = distToPlayerDim(p, dr.x, dr.y, dr.z || 0);
      if (d > range) continue;
      var rank = PICKUP_TIER_RANK[dr.item.tier] || 0;
      if (rank > bestRank || (rank === bestRank && d < bestDist)) {
        bestRank = rank;
        bestDist = d;
        best = { kind: 'drop', target: dr };
      }
    }
    return best;
  }

  function syncLockedCache(locked) {
    Items.lockedTarget = locked;
    Items.lockedDrop = locked && locked.kind === 'drop' ? locked.target : null;
  }

  // ==================== 每帧更新 ====================
  Items.update = function (dt, rawDt) {
    var game = G.game;
    var L = LC();
    var p = game.player;
    var in2D = !!(G.DimCinema && G.DimCinema.isIn2DMode && G.DimCinema.isIn2DMode());
    var chestDt = (rawDt != null && rawDt > dt) ? Math.max(dt, rawDt * 0.58) : dt;
    var pure = !!(G.TimeFlow && G.TimeFlow.isPureMode && G.TimeFlow.isPureMode());

    for (var i = game.chests.length - 1; i >= 0; i--) {
      var c = game.chests[i];
      if (in2D && G.DimCinema.isPointIn2DLane && G.DimCinema.isPointIn2DLane(c.y)) {
        c.z = G.DimCinema.getSupportZAt ? G.DimCinema.getSupportZAt(c.x, 220) : 0;
      } else if (!in2D && c.z) {
        c.z = 0;
      }
      if (p && distToPlayerDim(p, c.x, c.y, c.z || 0) <= L.chestOpenRadius) {
        c.progress += chestDt;
        if (c.progress >= L.chestOpenTime) {
          game.chests.splice(i, 1);
          openChest(c);
        }
      } else if (c.progress > 0) {
        c.progress = Math.max(0, c.progress - dt * 1.5);
      }
    }

    var autoRange = 175;
    for (var d = game.drops.length - 1; d >= 0; d--) {
      var dr = game.drops[d];
      if (dr.ignorePickupTimer > 0) dr.ignorePickupTimer = Math.max(0, dr.ignorePickupTimer - dt);
      if (dr.t < 1) {
        dr.t = Math.min(1, dr.t + dt / 0.25);
        var k = 1 - Math.pow(1 - dr.t, 3);
        dr.x = dr.sx + (dr.tx - dr.sx) * k;
        dr.y = dr.sy + (dr.ty - dr.sy) * k;
      }
      // 方案 A：2D 掉落物重力坍缩并落上 2D 平台/地面
      if (in2D && G.DimCinema.isPointIn2DLane && G.DimCinema.isPointIn2DLane(dr.y)) {
        if (dr._savedY2D === undefined || dr._savedY2D === null) dr._savedY2D = dr.y;
        dr._in2DLane = true;
        var supZ = G.DimCinema.getSupportZAt ? G.DimCinema.getSupportZAt(dr.x, dr.z || 0) : 0;
        dr.vz = (dr.vz || 0) - 980 * dt;
        dr.z = (dr.z || 0) + dr.vz * dt;
        if (dr.z <= supZ) {
          dr.z = supZ;
          dr.vz = (Math.abs(dr.vz) > 120) ? (-dr.vz * 0.28) : 0;
        }
      } else if (!in2D) {
        if (dr._savedY2D !== undefined && dr._savedY2D !== null) {
          dr.y = dr._savedY2D;
          dr._savedY2D = null;
        }
        dr._in2DLane = false;
        dr.z = 0;
        dr.vz = 0;
      }

      // 减法 2.0 极速模式：所有掉落物 135px 内自动磁吸拾取，黑区偷宝零 E 键操作摩擦！
      if (pure && G.state === 'PLAYING' && p && dr.ignorePickupTimer <= 0 && !dr.item._undecoded) {
        var pd = distToPlayerDim(p, dr.x, dr.y, dr.z || 0);
        if (pd <= 135) {
          if (pd <= 36) {
            game.drops.splice(d, 1);
            Items.acquireItem(dr.item, { x: p.x, y: p.y });
            if (G.JuiceVFX && G.JuiceVFX.spawnPickupFx) G.JuiceVFX.spawnPickupFx(dr.x, dr.y, dr.item.tier);
            if (G.SFX && dr.item.tier === 'red') G.SFX.play('redDrop');
            if (G.game.spawnText) {
              var valP = getItemValue(dr.item);
              var mTag = dr.mutTier ? (' ×' + (dr.mutMult || 1).toFixed(1)) : '';
              G.game.spawnText(p.x, p.y - 26, '+' + formatMoney(valP) + mTag, TIER[dr.item.tier] ? TIER[dr.item.tier].color : '#38bdf8', 14);
            }
            continue;
          } else {
            var pStep = Math.min(pd, 640 * Math.max(dt, (rawDt || dt) * 0.7));
            var vxP = p.x - dr.x, vyP = p.y - dr.y, lP = Math.hypot(vxP, vyP) || 1;
            dr.x += (vxP / lP) * pStep;
            if (!in2D) dr.y += (vyP / lP) * pStep;
            continue;
          }
        }
      }

      // 优先自动叠拾「身上已有同类、不占背包容量」的可叠加武器/模组（严格不吸新装/变卖物）
      if (Items.autoStackEnabled && G.state === 'PLAYING' && p && canAutoStackDrop(dr)) {
        var ad = distToPlayerDim(p, dr.x, dr.y, dr.z || 0);
        if (ad <= autoRange) {
          var existing = findEquippedModById(dr.item.id);
          if (existing) {
            if (ad <= 34) {
              game.drops.splice(d, 1);
              if (G.M14 && G.M14.tryZeroWeightStack && G.M14.tryZeroWeightStack(dr.item)) {
                if (G.SFX) G.SFX.play('fusion');
                if (G.game.spawnParticles) G.game.spawnParticles(p.x, p.y, '#4dff88', 8, 170);
                say('⚡ 自动叠层 ' + getItemDisplayName(existing) + ' ×' + Math.floor(existing.stacks || 1) + ' (0占格)', '#4dff88');
              } else {
                stackIntoEquipped(existing, dr.item, { sfx: 'fusion' });
              }
              continue;
            } else {
              // 磁吸滑向玩家
              var pullStep = Math.min(ad, 560 * dt);
              if (in2D) {
                var dx2 = p.x - dr.x;
                var dz2 = (p.z || 0) - (dr.z || 0);
                var l2 = Math.sqrt(dx2 * dx2 + dz2 * dz2) || 1;
                dr.x += (dx2 / l2) * pullStep;
                dr.z = (dr.z || 0) + (dz2 / l2) * pullStep;
                dr.vz = 0;
              } else {
                var dx3 = p.x - dr.x;
                var dy3 = p.y - dr.y;
                var l3 = Math.sqrt(dx3 * dx3 + dy3 * dy3) || 1;
                dr.x += (dx3 / l3) * pullStep;
                dr.y += (dy3 / l3) * pullStep;
              }
              dr.t = 1;
            }
          }
        }
      }
    }

    for (var f = fx.length - 1; f >= 0; f--) {
      fx[f].life -= dt;
      if (fx[f].life <= 0) fx.splice(f, 1);
    }

    syncLockedCache(G.state === 'PLAYING' ? findLockedTarget() : null);
  };

  // ==================== 智能盲换装拾取 ====================
  Items.pickupLocked = function () {
    var game = G.game;
    var L = LC();
    var locked = findLockedTarget();
    if (!locked) return false;
    if (locked.kind === 'core') {
      return G.M3 ? G.M3.openCorePick(locked.target) : false;
    }
    var drop = locked.target;
    var item = drop.item;
    var curInv = inv();

    // 紫首饰：未满直接装备；满 2 格与第 2 格（index 1）执行安全盲换装
    if (item.category === 'trinket') {
      if (curInv.trinkets.length >= L.jewelrySlots) {
        var oldTrinket = curInv.trinkets[1];
        var curMax = carryCap();
        var nextMax = curMax - (oldTrinket.capBonus || 0) + (item.capBonus || 0);
        if (nextMax >= curMax || carryLoad() <= nextMax) {
          var ti2 = findIndexByUid(game.drops, drop.uid);
          if (ti2 >= 0) game.drops.splice(ti2, 1);
          curInv.trinkets[1] = item;
          recalcStats();
          if (G.SFX) G.SFX.play('swap');
          spawnDrop(oldTrinket, game.player.x, game.player.y, Math.random() * Math.PI * 2, {
            ejectDist: L.ejectDist,
            ignorePickupTimer: L.ejectIgnoreTime,
            isFreshLoot: false
          });
          syncLockedCache(findLockedTarget());
          say('换装 ' + item.name + '（弹出 ' + oldTrinket.name + '）', TIER[item.tier].color);
          return true;
        }
        say('换装将触发超重，请按 Tab 手动调整首饰', '#ff6b7a');
        return false;
      }
      var ti = findIndexByUid(game.drops, drop.uid);
      if (ti >= 0) game.drops.splice(ti, 1);
      curInv.trinkets.push(item);
      recalcStats();
      syncLockedCache(findLockedTarget());
      if (G.SFX) G.SFX.play('pickupPurple');
      if (G.JuiceVFX && G.JuiceVFX.spawnPickupFx) G.JuiceVFX.spawnPickupFx(drop.x, drop.y, item.tier);
      say('+ ' + item.name, TIER[item.tier].color);
      return true;
    }

    // 纯变卖物：校验硬上限放行（支持超重强搬）
    if (item.category === 'valuable') {
      if (carryLoad() + item.weight > hardCarryCap()) {
        say('超过硬负重上限 ' + carryLoad() + ' / ' + hardCarryCap(), '#ff6b7a');
        return false;
      }
      var vi = findIndexByUid(game.drops, drop.uid);
      if (vi >= 0) game.drops.splice(vi, 1);
      curInv.pack.push(item);
      Items.syncHUD();
      syncLockedCache(findLockedTarget());
      if (G.SFX) G.SFX.play(item.tier === 'red' ? 'redDrop' : (item.tier === 'purple' ? 'pickupPurple' : (item.tier === 'green' ? 'pickupGreen' : 'pickupWhite')));
      if (G.JuiceVFX && G.JuiceVFX.spawnPickupFx) G.JuiceVFX.spawnPickupFx(drop.x, drop.y, item.tier);
      say(
        (isOverweight() ? '超重强搬 ' : '入包 ') + item.name + ' (' + formatMoney(item.value) + ')',
        isOverweight() ? '#ff9a3d' : TIER[item.tier].color
      );
      return true;
    }

    // 战斗模组：先查同源（combatMods + pack），命中直接零负重零占格叠加
    var combat = curInv.combatMods;
    if (item.category === 'mod' && G.M14 && G.M14.tryZeroWeightStack) {
      var fusedDrop = G.M14.tryZeroWeightStack(item);
      if (fusedDrop) {
        var fdi = findIndexByUid(game.drops, drop.uid);
        if (fdi >= 0) game.drops.splice(fdi, 1);
        syncLockedCache(findLockedTarget());
        return true;
      }
    }
    var existingMod = findEquippedModById(item.id);
    if (existingMod) {
      var sti = findIndexByUid(game.drops, drop.uid);
      if (sti >= 0) game.drops.splice(sti, 1);
      stackIntoEquipped(existingMod, item, { sfx: 'fusion' });
      syncLockedCache(findLockedTarget());
      return true;
    }
    if (G.canEquipCombatMod(combat, item.tier)) {
      var ci = findIndexByUid(game.drops, drop.uid);
      if (ci >= 0) game.drops.splice(ci, 1);
      combat.push(item);
      stableSortCombatMods(combat);
      recalcStats();
      if (G.M14 && G.M14.evaluateSafeBox) G.M14.evaluateSafeBox(item);
      syncLockedCache(findLockedTarget());
      if (G.SFX) G.SFX.play(item.tier === 'red' ? 'redDrop' : (item.tier === 'green' ? 'pickupGreen' : 'pickupWhite'));
      if (G.JuiceVFX && G.JuiceVFX.spawnPickupFx) G.JuiceVFX.spawnPickupFx(drop.x, drop.y, item.tier);
      say('装备 ' + getItemDisplayName(item), TIER[item.tier].color);
      return true;
    }

    if (carryLoad() + item.weight > hardCarryCap()) {
      say('同阶槽已满且超过硬负重上限 ' + carryLoad() + ' / ' + hardCarryCap(), '#ff6b7a');
      return false;
    }
    var pi = findIndexByUid(game.drops, drop.uid);
    if (pi >= 0) game.drops.splice(pi, 1);
    curInv.pack.push(item);
    Items.syncHUD();
    if (G.M14 && G.M14.evaluateSafeBox) G.M14.evaluateSafeBox(item);
    syncLockedCache(findLockedTarget());
    if (G.SFX) G.SFX.play(item.tier === 'red' ? 'redDrop' : (item.tier === 'green' ? 'pickupGreen' : 'pickupWhite'));
    if (G.JuiceVFX && G.JuiceVFX.spawnPickupFx) G.JuiceVFX.spawnPickupFx(drop.x, drop.y, item.tier);
    say((isOverweight() ? '同阶满额·超重入包 ' : '同阶满额·入包 ') + getItemDisplayName(item), isOverweight() ? '#ff9a3d' : TIER[item.tier].color);
    return true;
  };
  Items.pickupNearest = Items.pickupLocked;

  // ==================== 背包操作（全部按 uid 执行 + 负重校验） ====================
  function showNotice(text) {
    el.notice.textContent = text;
    el.notice.classList.remove('hidden');
    noticeRemain = 3.4;
  }

  Items.tickNotice = function (dt) {
    if (noticeRemain <= 0) return;
    noticeRemain -= Math.min(Math.max(dt || 0, 0), 0.05);
    if (noticeRemain <= 0) {
      noticeRemain = 0;
      if (el.notice) el.notice.classList.add('hidden');
    }
  };

  function moveCombatMod(uid, delta) {
    var list = inv().combatMods;
    var idx = findIndexByUid(list, uid);
    var target = idx + delta;
    if (idx < 0 || target < 0 || target >= list.length) return;
    if (list[idx].tier !== list[target].tier) return; // 仅允许同品质相邻互换
    var tmp = list[idx];
    list[idx] = list[target];
    list[target] = tmp;
    renderPanel();
  }

  function moveTrinket(uid, delta) {
    var list = inv().trinkets;
    var idx = findIndexByUid(list, uid);
    var target = idx + delta;
    if (idx < 0 || target < 0 || target >= list.length) return;
    var tmp = list[idx];
    list[idx] = list[target];
    list[target] = tmp;
    Items.syncHUD();
    renderPanel();
  }

  function unequipToPack(uid) {
    var list = inv().combatMods;
    var idx = findIndexByUid(list, uid);
    if (idx < 0) return;
    var item = list[idx];
    var nextLoad = carryLoad() + item.weight;
    var hardCap = hardCarryCap();
    if (nextLoad > hardCap) {
      showNotice('无法卸下【' + item.name + '】：物资包负重将达 ' + nextLoad + '，超过硬上限 ' + hardCap + '。');
      return;
    }
    if (item.category === 'mod' && (item.stacks || 1) > 1) {
      item.stacks = Math.floor(item.stacks) - 1;
      item.stack = item.stacks;
      inv().pack.push(createItem(DEFS[item.id], { stacks: 1, insured: false, overclock: 0 }));
    } else {
      list.splice(idx, 1);
      inv().pack.push(item);
    }
    recalcStats();
    renderPanel();
  }

  function equipFromPack(uid) {
    var pack = inv().pack;
    var combat = inv().combatMods;
    var trinkets = inv().trinkets;
    var idx = findIndexByUid(pack, uid);
    if (idx < 0) return;
    var item = pack[idx];

    if (item.category === 'trinket') {
      if (trinkets.length < LC().jewelrySlots) {
        pack.splice(idx, 1);
        trinkets.push(item);
        recalcStats();
        if (G.SFX) G.SFX.play('swap');
        renderPanel();
        return;
      }
      var tTail = trinkets[LC().jewelrySlots - 1];
      var nextHard = carryCap() - (tTail.capBonus || 0) + (item.capBonus || 0) + (LC().hardCarryExtra || 10);
      if (carryLoad() > nextHard) {
        showNotice('无法替换【' + item.name + '】：当前负重将超过新硬上限 ' + nextHard + '。');
        return;
      }
      trinkets[LC().jewelrySlots - 1] = item;
      pack[idx] = tTail;
      recalcStats();
      if (G.SFX) G.SFX.play('swap');
      renderPanel();
      return;
    }

    if (item.category !== 'mod') return;

    // 物资包与已装备同 id 模组：直接合并叠层，被合并件带保单而目标件未投保时转移 uid 与 insured
    var existingMod = findEquippedModById(item.id);
    if (existingMod) {
      pack.splice(idx, 1);
      stackIntoEquipped(existingMod, item, { sfx: 'swap' });
      renderPanel();
      return;
    }

    if (G.canEquipCombatMod(combat, item.tier)) {
      pack.splice(idx, 1);
      combat.push(item);
      stableSortCombatMods(combat);
      recalcStats();
      if (G.SFX) G.SFX.play('swap');
      renderPanel();
      return;
    }

    // 同阶满额：原地数组原子交换（允许超重态 netDelta <= 0 等重换装；严禁回血回盾）
    var swapIdx = -1;
    for (var si = combat.length - 1; si >= 0; si--) {
      if (combat[si].tier === item.tier) {
        swapIdx = si;
        break;
      }
    }
    if (swapIdx < 0) return;
    var evicted = combat[swapIdx];
    var netDelta = evicted.weight - item.weight;
    var curLoad = carryLoad();
    var hardCap = hardCarryCap();
    if (netDelta > 0 && curLoad + netDelta > hardCap) {
      showNotice(
        '无法互换【' + item.name + '】：替换【' + evicted.name + '】后负重将达 ' +
          (curLoad + netDelta) + '，超过硬上限 ' + hardCap + '。'
      );
      return;
    }

    combat[swapIdx] = item;
    pack[idx] = evicted;
    stableSortCombatMods(combat);
    recalcStats();
    if (G.SFX) G.SFX.play('swap');
    renderPanel();
  }

  function dropByUid(source, uid) {
    var game = G.game;
    var curInv = inv();
    var list = source === 'combat' ? curInv.combatMods : source === 'trinket' ? curInv.trinkets : curInv.pack;
    var idx = findIndexByUid(list, uid);
    if (idx < 0) return;
    var item = list[idx];

    if (source === 'trinket') {
      var newHardCap = carryCap() - (item.capBonus || 0) + (LC().hardCarryExtra || 10);
      if (carryLoad() > newHardCap) {
        showNotice(
          '无法丢弃【' + item.name + '】：物资包当前负重 ' + carryLoad() +
            ' 将超过新硬上限 ' + newHardCap + '，请先清理部分物资。'
        );
        return;
      }
    }

    if (source === 'combat' && item.category === 'mod' && (item.stacks || 1) > 1) {
      item.stacks = Math.floor(item.stacks) - 1;
      item.stack = item.stacks;
      var splitOne = createItem(DEFS[item.id], { stacks: 1, insured: false, overclock: 0 });
      spawnDrop(splitOne, game.player.x, game.player.y, Math.random() * Math.PI * 2, {
        instant: true,
        isFreshLoot: false
      });
      recalcStats();
      renderPanel();
      return;
    }

    list.splice(idx, 1);
    spawnDrop(item, game.player.x, game.player.y, Math.random() * Math.PI * 2, {
      instant: true,
      isFreshLoot: false
    });
    recalcStats();
    renderPanel();
  }

  // ==================== HUD 与双轨背包面板 ====================
  Items.syncHUD = function () {
    if (!G.game.inventory || !el.loadText) return;
    var load = carryLoad();
    var cap = carryCap();
    var isInf = !!(G.M15 && G.M15.isInfinitePack && G.M15.isInfinitePack());
    var over = !isInf && load > cap;
    el.loadText.textContent = isInf ? (load + ' / ∞ [无限背包]') : (over ? load + ' / ' + cap + ' [超重 -35%速/禁冲刺]' : load + ' / ' + cap);
    el.loadText.classList.toggle('overweight', over);
    el.loadFill.style.width = isInf ? '25%' : (over ? '100%' : U.clamp((load / cap) * 100, 0, 100) + '%');
    el.loadFill.classList.toggle('overweight', over);
    el.loadFill.classList.toggle('full', !over && load >= cap);
    var liveBounty = (G.RunMeta && G.RunMeta.getBountyCash) ? G.RunMeta.getBountyCash() : 0;
    var liveMult = (G.RunMeta && G.RunMeta.getCollapseExtractMult) ? G.RunMeta.getCollapseExtractMult() : 1.0;
    var liveTotal = Math.round((packValue() + liveBounty) * liveMult);
    if (el.packValueText) el.packValueText.textContent = formatMoney(liveTotal);
    var clutchEl = document.getElementById('clutch-mult-chip');
    if (clutchEl && G.RunMeta) {
      clutchEl.textContent = G.RunMeta.getCollapseMultLabel();
      clutchEl.classList.toggle('is-hot', liveMult >= 1.7);
      clutchEl.classList.toggle('is-clutch', liveMult >= 2.4);
    }

    for (var i = 0; i < el.slots.length; i++) {
      var d = inv().trinkets[i];
      var s = el.slots[i];
      s.textContent = d ? d.name : '空';
      s.title = d ? d.desc : '首饰槽';
      s.classList.toggle('filled', !!d);
    }
  };

  function makeBtn(label, cls, onClick, disabled) {
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = cls;
    btn.textContent = label;
    btn.disabled = !!disabled;
    btn.addEventListener('click', function (ev) {
      ev.currentTarget.blur();
      if (!btn.disabled) onClick();
    });
    return btn;
  }

  function makeItemRow(item, opts) {
    var row = document.createElement('div');
    row.className = 'inv-row tier-' + (item.tier || 'white');

    if (G.ItemIcons && G.ItemIcons.createIconEl) {
      row.appendChild(G.ItemIcons.createIconEl(item, item.tier, 34));
    }

    var info = document.createElement('div');
    info.className = 'inv-info';

    var name = document.createElement('div');
    name.className = 'inv-name';
    name.style.color = TIER[item.tier].color;

    if (opts.slotIndex != null) {
      var badge = document.createElement('span');
      badge.className = 'slot-idx';
      badge.textContent = String(opts.slotIndex + 1);
      name.appendChild(badge);
    }

    var meta = '';
    if (opts.showPackMeta) {
      meta = ' · 重 ' + item.weight + ' · ' + formatMoney(getItemValue(item));
    } else if (item.category === 'mod') {
      meta = ' · 卸下重 ' + item.weight;
    }
    var titleSpan = document.createElement('span');
    titleSpan.textContent = getItemDisplayName(item) + ' [' + TIER[item.tier].name + ']' + (item.insured ? ' [保]' : '') + meta;
    name.appendChild(titleSpan);
    if (G.ItemIcons && G.ItemIcons.getItemArch) {
      var arch = G.ItemIcons.getItemArch(item);
      var archPill = document.createElement('span');
      archPill.className = 'arch-pill';
      archPill.textContent = arch.short;
      archPill.style.color = arch.color;
      archPill.style.background = arch.bg;
      name.appendChild(archPill);
    }
    if (item.category === 'mod' && (item.stacks || 1) > 1) {
      var stackBadge = document.createElement('span');
      stackBadge.className = 'stack-badge';
      stackBadge.textContent = '×' + Math.floor(item.stacks) + ' 零负重·撤离计1件';
      name.appendChild(stackBadge);
    }

    var desc = document.createElement('div');
    desc.className = 'inv-desc';
    var briefPrefix = (G.ItemIcons && G.ItemIcons.getItemBrief) ? ('【' + G.ItemIcons.getItemBrief(item) + '】') : '';
    desc.textContent = briefPrefix + getItemDesc(item);

    info.appendChild(name);
    info.appendChild(desc);

    if (item.substat) {
      var sub = document.createElement('div');
      sub.className = 'inv-substat';
      sub.textContent = '★ ' + item.substat.label;
      info.appendChild(sub);
    }

    var actions = document.createElement('div');
    actions.className = 'inv-actions';
    for (var i = 0; i < opts.buttons.length; i++) {
      actions.appendChild(opts.buttons[i]);
    }

    row.appendChild(info);
    row.appendChild(actions);
    return row;
  }

  function addEmpty(container, text) {
    var empty = document.createElement('div');
    empty.className = 'inv-empty';
    empty.textContent = text;
    container.appendChild(empty);
  }

  function pct(v) {
    return (v * 100).toFixed(0) + '%';
  }

  function renderPanel() {
    var curInv = inv();
    var L = LC();
    var s = G.game.player.stats;

    var load = carryLoad();
    var cap = carryCap();
    var hardCap = hardCarryCap();
    el.invLoad.textContent = '负重 ' + load + ' / ' + cap + '（硬上限 ' + hardCap + (load > cap ? ' · 超重' : '') + '）';
    el.invValue.textContent = '带出估值 ' + formatMoney(packValue());
    el.combatTitle.textContent = '战备模组槽 ' + curInv.combatMods.length + ' / ' + L.combatModSlots + '（不占负重 · 分阶专属）';
    if (el.slotCaps && G.countModsByQuality && G.getSlotCaps) {
      var sc = G.countModsByQuality(curInv.combatMods);
      var caps = G.getSlotCaps();
      el.slotCaps.textContent = '';
      var capRows = [
        ['red', '红核 ' + sc.red + '/' + caps.red, sc.red >= caps.red],
        ['green', '绿战术 ' + sc.green + '/' + caps.green, sc.green >= caps.green],
        ['white', '白基础 ' + sc.white + '/' + caps.white, sc.white >= caps.white]
      ];
      for (var ci = 0; ci < capRows.length; ci++) {
        var pill = document.createElement('span');
        pill.className = 'cap-pill cap-' + capRows[ci][0] + (capRows[ci][2] ? ' is-full' : '');
        pill.textContent = capRows[ci][1];
        el.slotCaps.appendChild(pill);
      }
    }
    el.trinketTitle.textContent = '紫首饰槽 ' + curInv.trinkets.length + ' / ' + L.jewelrySlots + '（越靠上越优先保留 · 盲换顶替第 2 格）';
    el.packTitle.textContent = '撤离物资包 ' + curInv.pack.length + ' 件（仅带出/备用 · 不提供战力）';

    // 战备槽渲染（含同品质 ↑ / ↓、卸入包、丢弃）
    el.combat.textContent = '';
    if (!curInv.combatMods.length) {
      addEmpty(el.combat, '尚未装备战备模组');
    } else {
      curInv.combatMods.forEach(function (it, idx) {
        var canUp = idx > 0 && curInv.combatMods[idx - 1].tier === it.tier;
        var canDown = idx < curInv.combatMods.length - 1 && curInv.combatMods[idx + 1].tier === it.tier;
        var btns = [
          makeBtn('↑', 'act-btn', function () { moveCombatMod(it.uid, -1); }, !canUp),
          makeBtn('↓', 'act-btn', function () { moveCombatMod(it.uid, 1); }, !canDown),
          makeBtn('卸入包', 'act-btn', function () { unequipToPack(it.uid); }),
          makeBtn('丢弃', 'drop-btn', function () { dropByUid('combat', it.uid); })
        ];
        el.combat.appendChild(makeItemRow(it, { slotIndex: idx, buttons: btns }));
      });
    }

    // 紫首饰渲染（含 ↑ / ↓ 排序 + 丢弃）
    el.trinkets.textContent = '';
    if (!curInv.trinkets.length) {
      addEmpty(el.trinkets, '尚未佩戴紫首饰');
    } else {
      curInv.trinkets.forEach(function (it, idx) {
        var btns = [
          makeBtn('↑', 'act-btn', function () { moveTrinket(it.uid, -1); }, idx === 0),
          makeBtn('↓', 'act-btn', function () { moveTrinket(it.uid, 1); }, idx === curInv.trinkets.length - 1),
          makeBtn('丢弃', 'drop-btn', function () { dropByUid('trinket', it.uid); })
        ];
        el.trinkets.appendChild(makeItemRow(it, { slotIndex: idx, buttons: btns }));
      });
    }

    // 撤离物资包渲染（模组含装入战备 + 丢弃；变卖物仅丢弃）
    el.pack.textContent = '';
    if (!curInv.pack.length) {
      addEmpty(el.pack, '物资包为空');
    } else {
      curInv.pack.forEach(function (it) {
        var btns = [];
        if (it.category === 'mod') {
          var canStack = !!findEquippedModById(it.id);
          var label = canStack ? '叠层 +1' : (G.canEquipCombatMod(curInv.combatMods, it.tier) ? '装备' : '同阶替换');
          btns.push(makeBtn(label, 'act-btn swap-btn', function () { equipFromPack(it.uid); }));
        } else if (it.category === 'trinket') {
          var tLabel = curInv.trinkets.length < L.jewelrySlots ? '佩戴' : '替换首饰';
          btns.push(makeBtn(tLabel, 'act-btn swap-btn', function () { equipFromPack(it.uid); }));
        }
        btns.push(makeBtn('丢弃', 'drop-btn', function () { dropByUid('pack', it.uid); }));
        el.pack.appendChild(makeItemRow(it, { showPackMeta: true, buttons: btns }));
      });
    }

    // 实时属性表
    var base = G.CFG.player;
    var rows = [
      ['生命上限', Math.round(s.maxHp)],
      ['战术护盾', Math.round(G.game.player.shield || 0) + ' / ' + Math.round(s.maxShield || 0)],
      ['移动速度', Math.round(s.moveSpeed) + ' (' + pct(s.moveSpeed / base.moveSpeed) + ')'],
      ['开火移速', Math.round(s.moveSpeed * base.firingMoveMult) + ' (88%)'],
      ['射速', s.fireRate.toFixed(2) + ' 发/秒'],
      ['伤害', Math.round(s.damage)],
      ['暴击率', Math.round((s.critChance || 0) * 100) + '%'],
      ['暴击倍率', Math.round((s.critMult || 2.0) * 100) + '%'],
      ['弹道数', s.projectileCount],
      ['弹射', s.ricochet],
      ['穿透', s.pierce],
      ['追踪', s.homing > 0 ? '转向 ' + s.homing.toFixed(1) : '无'],
      ['击杀回血', s.lifesteal],
      ['移动回血', (s.moveHealPerSec || 0).toFixed(1) + ' /秒'],
      ['受到伤害', pct(s.damageTaken)],
      ['冲刺冷却', (G.CFG.dash.cooldown * s.dashCdMult).toFixed(2) + ' 秒'],
      ['负重上限', s.carryCap]
    ];
    var glassN = Math.max(0, Math.floor((G.game.player && G.game.player.glassStacks) || 0));
    if (glassN > 0) {
      var gDmg = Math.min((G.CFG.shrines && G.CFG.shrines.glassMaxMult) || 64, Math.pow(2, glassN));
      var gHpPct = Math.round(Math.pow(0.5, glassN) * 1000) / 10;
      rows.unshift(['玻璃刀 ×' + glassN, gDmg + 'x 伤 / ' + gHpPct + '% 血盾', 'is-glass']);
    }
    el.stats.textContent = '';
    if (el.buildGuide && G.ItemIcons && G.ItemIcons.getBuildSummary) {
      var bs = G.ItemIcons.getBuildSummary(G.game.player, curInv);
      var domArch = G.ItemIcons.getArchetype(bs.dominant);
      el.buildGuide.textContent = '';
      var gTitle = document.createElement('div');
      gTitle.className = 'build-guide-title';
      gTitle.textContent = bs.heroLabel;
      var gSub = document.createElement('div');
      gSub.className = 'build-guide-sub';
      gSub.innerHTML = '当前主导：<b style="color:' + domArch.color + '">' + domArch.name + '</b> · ' + domArch.tip
        + '<br/><span class="build-guide-hint">★ 绿圈=免费自动叠层(0占格) · 金圈=契合你当前流派优先捡</span>';
      el.buildGuide.appendChild(gTitle);
      el.buildGuide.appendChild(gSub);
    }
    if (el.autoStackBtn) {
      el.autoStackBtn.classList.toggle('is-on', !!Items.autoStackEnabled);
      el.autoStackBtn.textContent = Items.autoStackEnabled ? '⚡ 自动叠拾同类：开' : '自动叠拾同类：关';
    }
    rows.forEach(function (r) {
      var row = document.createElement('div');
      row.className = 'stat-row' + (r[2] ? ' ' + r[2] : '');
      var a = document.createElement('span');
      a.textContent = r[0];
      var b = document.createElement('b');
      b.textContent = String(r[1]);
      row.appendChild(a);
      row.appendChild(b);
      el.stats.appendChild(row);
    });
  }

  var invTabMode = 'bag';
  var invTabsBound = false;

  function setInvTab(tab) {
    invTabMode = (tab === 'alchemy') ? 'alchemy' : 'bag';
    var bTab = document.getElementById('inv-tab-bag');
    var aTab = document.getElementById('inv-tab-alchemy');
    var bPanel = document.getElementById('inv-bag-panel');
    var aPanel = document.getElementById('inv-alchemy-panel');
    if (bTab) bTab.classList.toggle('is-active', invTabMode === 'bag');
    if (aTab) aTab.classList.toggle('is-active', invTabMode === 'alchemy');
    if (bPanel) bPanel.classList.toggle('hidden', invTabMode !== 'bag');
    if (aPanel) aPanel.classList.toggle('hidden', invTabMode !== 'alchemy');
    if (invTabMode === 'alchemy' && G.M15 && G.M15.renderAlchemyModal) G.M15.renderAlchemyModal();
  }

  function bindInvTabsOnce() {
    if (invTabsBound) return;
    invTabsBound = true;
    var bTab = document.getElementById('inv-tab-bag');
    var aTab = document.getElementById('inv-tab-alchemy');
    if (bTab) bTab.addEventListener('click', function () { bTab.blur(); setInvTab('bag'); });
    if (aTab) aTab.addEventListener('click', function () { aTab.blur(); setInvTab('alchemy'); });
    if (el.autoStackBtn) {
      el.autoStackBtn.addEventListener('click', function () {
        el.autoStackBtn.blur();
        Items.autoStackEnabled = !Items.autoStackEnabled;
        el.autoStackBtn.classList.toggle('is-on', !!Items.autoStackEnabled);
        el.autoStackBtn.textContent = Items.autoStackEnabled ? '⚡ 自动叠拾同类：开' : '自动叠拾同类：关';
      });
    }
  }

  Items.renderPanel = renderPanel;

  Items.openPanel = function () {
    bindInvTabsOnce();
    setInvTab('bag');
    renderPanel();
    noticeRemain = 0;
    el.notice.classList.add('hidden');
    el.overlay.classList.remove('hidden');
  };

  Items.closePanel = function () {
    noticeRemain = 0;
    el.overlay.classList.add('hidden');
    el.notice.classList.add('hidden');
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  };

  // ==================== 重开 ====================
  Items.reset = function () {
    var game = G.game;
    game.inventory = { combatMods: [], pack: [], trinkets: [] };
    game.chests = [];
    game.drops = [];
    game.eliteNoRedStreak = 0;
    fx.length = 0;
    shotCounts = {};
    G._killChainDepth = 0;
    Items.lockedDrop = null;
    Items.lockedTarget = null;
    if (game.player) game.player.shotCounter = 0;
    Items.closePanel();
    recalcStats();
  };

  // ==================== 绘制地面 / 红光柱 / 锁框 / 特效 ====================
  function drawRedBeam(ctx, x, y, now) {
    var pulse = 0.72 + Math.sin(now * 5.2) * 0.28;
    ctx.save();
    // 地面双层扩散光环（猩红 + 金边）
    ctx.strokeStyle = 'rgba(255, 56, 84, ' + (0.52 * pulse).toFixed(2) + ')';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.ellipse(x, y + 6, 18 + (1 - pulse) * 8, 8.5 + (1 - pulse) * 3.5, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 216, 107, ' + (0.45 * pulse).toFixed(2) + ')';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.ellipse(x, y + 6, 12 + pulse * 4, 5.5 + pulse * 1.5, 0, 0, Math.PI * 2);
    ctx.stroke();

    // 垂直猩红渐变光柱 + 金边微光
    var beamH = 215;
    var grad = ctx.createLinearGradient(x, y, x, y - beamH);
    grad.addColorStop(0, 'rgba(255, 43, 74, ' + (0.56 * pulse).toFixed(2) + ')');
    grad.addColorStop(0.55, 'rgba(255, 43, 74, ' + (0.18 * pulse).toFixed(2) + ')');
    grad.addColorStop(1, 'rgba(255, 43, 74, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(x - 11, y - beamH, 22, beamH);

    // 中心亮金白耀线
    var coreGrad = ctx.createLinearGradient(x, y, x, y - beamH * 0.92);
    coreGrad.addColorStop(0, 'rgba(255, 232, 168, ' + (0.85 * pulse).toFixed(2) + ')');
    coreGrad.addColorStop(1, 'rgba(255, 77, 94, 0)');
    ctx.fillStyle = coreGrad;
    ctx.fillRect(x - 1.8, y - beamH * 0.92, 3.6, beamH * 0.92);

    // 升腾金钻微粒（纯 elapsed 驱动）
    for (var ri = 0; ri < 4; ri++) {
      var rf = (now * 0.85 + ri * 0.25) % 1;
      var rx = x + Math.sin(now * 3.1 + ri * 2.0) * 9;
      var ry = y - 10 - rf * 135;
      ctx.globalAlpha = (1 - rf) * 0.85;
      ctx.fillStyle = ri % 2 === 0 ? '#ffd86b' : '#ffe6ea';
      ctx.beginPath();
      ctx.moveTo(rx, ry - 3);
      ctx.lineTo(rx + 2.4, ry);
      ctx.lineTo(rx, ry + 3);
      ctx.lineTo(rx - 2.4, ry);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }
  Items.drawRedBeam = drawRedBeam;

  function drawCornerFrame(ctx, x, y, color, radius, now) {
    var r = (radius || 16) + Math.sin(now * 9) * 1.8;
    var arm = 6;
    ctx.save();
    ctx.translate(x, y);
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-r, -r + arm); ctx.lineTo(-r, -r); ctx.lineTo(-r + arm, -r);
    ctx.moveTo(r - arm, -r); ctx.lineTo(r, -r); ctx.lineTo(r, -r + arm);
    ctx.moveTo(-r, r - arm); ctx.lineTo(-r, r); ctx.lineTo(-r + arm, r);
    ctx.moveTo(r - arm, r); ctx.lineTo(r, r); ctx.lineTo(r, r - arm);
    ctx.stroke();
    ctx.restore();
  }
  Items.drawCornerFrame = drawCornerFrame;

  function getDropVisualPos(drop) {
    var cine = G.DimCinema;
    if (cine && cine.worldToVisual && cine.st && cine.st.pitch < 0.999) {
      var wy = (cine.isIn2DMode && cine.isIn2DMode() && drop._in2DLane) ? cine.st.anchorY : drop.y;
      return cine.worldToVisual(drop.x, wy, drop.z || 0, _dropVisPt);
    }
    _dropVisPt.x = drop.x;
    _dropVisPt.y = drop.y - (drop.z || 0) * 0.85;
    return _dropVisPt;
  }

  function drawLockFrame(ctx, drop, now) {
    var vp = getDropVisualPos(drop);
    drawCornerFrame(ctx, vp.x, vp.y, TIER[drop.item.tier].color, 18, now);
  }

  function drawLabel(ctx, drop) {
    var it = drop.item;
    var cat = CATEGORY_NAME[it.category] || '';
    var vp = getDropVisualPos(drop);
    var rec = (G.ItemIcons && G.ItemIcons.getRecommendation) ? G.ItemIcons.getRecommendation(it, G.game.player, inv()) : null;
    var arch = (G.ItemIcons && G.ItemIcons.getItemArch) ? G.ItemIcons.getItemArch(it) : null;
    var brief = (G.ItemIcons && G.ItemIcons.getItemBrief) ? G.ItemIcons.getItemBrief(it) : '';
    var thirdLine =
      (rec && rec.freeStack)
        ? '⚡ 已有同类 · 靠近自动叠层（不占背包容量）'
        : it.category === 'valuable'
          ? '负重 ' + it.weight + '  ·  估值 ' + formatMoney(it.value) + '  ·  按 E 拾取'
          : it.category === 'trinket'
            ? '负重 0  ·  首饰槽  ·  按 E 拾取'
            : '战备免重 / 入包重 ' + it.weight + '  ·  按 E 拾取';

    var tagPrefix = (rec && rec.tag) ? (rec.tag + '  ') : '';
    var archTag = arch ? ('[' + arch.name + '] ') : '';
    var lines = [
      { t: tagPrefix + getItemDisplayName(it) + '  [' + TIER[it.tier].name + '·' + cat + ']', c: (rec && rec.priority >= 2) ? rec.color : TIER[it.tier].color, b: true },
      { t: archTag + (brief ? ('核心：' + brief + ' — ') : '') + getItemDesc(it), c: '#d8e4f5' }
    ];
    if (it.substat) {
      lines.push({ t: '★ ' + it.substat.label, c: '#ffd45a', b: true });
    }
    lines.push({ t: thirdLine, c: (rec && rec.freeStack) ? '#4dff88' : '#8ea3be', b: !!(rec && rec.freeStack) });
    ctx.save();
    ctx.textAlign = 'left';
    var w = 0;
    for (var i = 0; i < lines.length; i++) {
      ctx.font = (lines[i].b ? '800 ' : '600 ') + '12px "Segoe UI","Microsoft YaHei",sans-serif';
      w = Math.max(w, ctx.measureText(lines[i].t).width);
    }
    var bw = w + 16;
    var bh = lines.length * 16 + 10;
    var bx = vp.x - bw / 2;
    var by = vp.y + 24;
    ctx.fillStyle = 'rgba(10, 14, 22, 0.92)';
    ctx.strokeStyle = (rec && rec.priority >= 2) ? rec.color : TIER[it.tier].color;
    ctx.lineWidth = (rec && rec.priority >= 2) ? 1.8 : 1.2;
    ctx.fillRect(bx, by, bw, bh);
    ctx.strokeRect(bx + 0.5, by + 0.5, bw, bh);
    for (var j = 0; j < lines.length; j++) {
      ctx.font = (lines[j].b ? '800 ' : '600 ') + '12px "Segoe UI","Microsoft YaHei",sans-serif';
      ctx.fillStyle = lines[j].c;
      ctx.fillText(lines[j].t, bx + 8, by + 17 + j * 16);
    }
    ctx.restore();
  }

  Items.drawGround = function (ctx) {
    var game = G.game;
    var L = LC();
    var now = (G.game && G.game.elapsed) || 0;

    // 物资箱（无 shadowBlur + 黑区畸变升阶光环与倍率标牌）
    for (var i = 0; i < game.chests.length; i++) {
      var c = game.chests[i];
      var mTier = c.mutTier || 0;
      if (mTier > 0) {
        var mp = 0.55 + Math.sin(now * (mTier === 3 ? 11 : 7) + i) * 0.45;
        var mCol = mTier === 3 ? '#fbbf24' : (mTier === 2 ? '#ff1e3c' : '#f59e0b');
        ctx.save();
        ctx.translate(c.x, c.y);
        ctx.strokeStyle = mCol;
        ctx.lineWidth = mTier === 3 ? 3.2 : 2.2;
        ctx.globalAlpha = 0.52 + mp * 0.44;
        ctx.beginPath();
        ctx.arc(0, 0, 26 + mTier * 4 + mp * 5, 0, Math.PI * 2);
        ctx.stroke();
        if (mTier === 3) {
          ctx.strokeStyle = '#ff1e3c';
          ctx.lineWidth = 2.0;
          ctx.beginPath();
          ctx.arc(0, 0, 42 + mp * 6, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.globalAlpha = 0.96;
        ctx.fillStyle = mCol;
        ctx.font = '900 11.5px "Segoe UI", "Microsoft YaHei", sans-serif';
        ctx.textAlign = 'center';
        var mTxt = mTier === 3 ? '★ 奇点秘宝 ×4.0' : (mTier === 2 ? '◆ 猩红畸变 ×2.6' : '▲ 暗渊辐照 ×1.6');
        ctx.fillText(mTxt, 0, -24);
        ctx.restore();
      }
      if (G.Models && G.Models.drawChest) {
        G.Models.drawChest(ctx, c, now);
        continue;
      }
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
      ctx.beginPath();
      ctx.ellipse(0, 13, 20, 8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#5a3c18';
      ctx.fillRect(-15, -6, 30, 18);
      ctx.fillStyle = '#8f6228';
      ctx.fillRect(-15, -14, 30, 9);
      ctx.fillStyle = '#ffd45a';
      ctx.fillRect(-3, -8, 6, 8);
      ctx.strokeStyle = '#2d1d0a';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(-15, -14, 30, 26);
      if (c.progress > 0) {
        var frac = U.clamp(c.progress / L.chestOpenTime, 0, 1);
        ctx.lineWidth = 4;
        ctx.strokeStyle = 'rgba(255, 212, 90, 0.2)';
        ctx.beginPath();
        ctx.arc(0, -1, 30, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = '#ffd45a';
        ctx.beginPath();
        ctx.arc(0, -1, 30, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 掉落物：先画大红光柱（支持 2D 投影）
    var in2DDraw = !!(G.DimCinema && G.DimCinema.isIn2DMode && G.DimCinema.isIn2DMode());
    for (var rb = 0; rb < game.drops.length; rb++) {
      if (game.drops[rb].item.tier === 'red') {
        var rvp = getDropVisualPos(game.drops[rb]);
        drawRedBeam(ctx, rvp.x, rvp.y, now);
      }
    }

    // 掉落物：全 38 件专属图形图标 + 流派色点 + 免费叠层绿环 / 推荐金环（支持 2D 重力落台投影）
    var curPlayer = game.player;
    var curInvDraw = inv();
    for (var d = 0; d < game.drops.length; d++) {
      var dr = game.drops[d];
      var it = dr.item;
      var col = TIER[it.tier].color;
      var bob = Math.sin(now * 3 + dr.uid) * 2;
      var dvp = getDropVisualPos(dr);
      var outLane2D = in2DDraw && !dr._in2DLane;
      var recD = (G.ItemIcons && G.ItemIcons.getRecommendation) ? G.ItemIcons.getRecommendation(it, curPlayer, curInvDraw) : null;
      var isFree = !!(recD && recD.freeStack);
      var isRec = !!(recD && recD.priority >= 2 && !isFree);

      ctx.save();
      if (dr.ignorePickupTimer > 0) ctx.globalAlpha = 0.65;
      if (outLane2D) ctx.globalAlpha *= 0.22;

      if (G.ItemIcons && G.ItemIcons.drawGroundIcon) {
        G.ItemIcons.drawGroundIcon(ctx, it, dvp.x, dvp.y + bob, col, isFree, isRec);
      } else {
        ctx.translate(dvp.x, dvp.y + bob);
        ctx.fillStyle = col;
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.6)';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(0, -9); ctx.lineTo(9, 0); ctx.lineTo(0, 9); ctx.lineTo(-9, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    if (G.state === 'PLAYING' && Items.lockedTarget && Items.lockedTarget.kind === 'drop') {
      drawLockFrame(ctx, Items.lockedTarget.target, now);
      drawLabel(ctx, Items.lockedTarget.target);
    }
  };

  // 特效绘制（严格禁 shadowBlur，采用多层描边保性能）
  Items.drawFx = function (ctx) {
    if (G.Models && G.Models.drawItemFx) {
      G.Models.drawItemFx(ctx, fx);
      return;
    }
    for (var i = 0; i < fx.length; i++) {
      var f = fx[i];
      var t = U.clamp(f.life / f.max, 0, 1);
      ctx.save();
      if (f.kind === 'bolt') {
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(f.pts[0].x, f.pts[0].y);
        for (var k = 1; k < f.pts.length; k++) ctx.lineTo(f.pts[k].x, f.pts[k].y);
        ctx.globalAlpha = t * 0.45;
        ctx.strokeStyle = '#38d8ff';
        ctx.lineWidth = 6;
        ctx.stroke();
        ctx.globalAlpha = t;
        ctx.strokeStyle = '#e6fbff';
        ctx.lineWidth = 2;
        ctx.stroke();
      } else {
        var rr = f.r * (1 - t * 0.58);
        ctx.globalAlpha = t * 0.34;
        ctx.fillStyle = '#ff8a3d';
        ctx.beginPath();
        ctx.arc(f.x, f.y, rr, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = t;
        ctx.strokeStyle = '#ffd08a';
        ctx.lineWidth = 3;
        ctx.stroke();
      }
      ctx.restore();
    }
  };

  // ==================== 品质环绕光圈（M3 AI 掠夺者可直接复用） ====================
  var AURA = G.ItemDefs.AURA;

  G.drawLootAura = function (ctx, x, y, counts) {
    if (!counts) return;
    var t = (G.game && G.game.elapsed) || 0;
    for (var i = 0; i < AURA.length; i++) {
      var a = AURA[i];
      var n = counts[a.key] || 0;
      if (n < 1) continue;
      var s = Math.min(n, 5);
      var ang = t * 0.9 + (i * Math.PI * 2) / 3;
      var orbit = 30;
      var ox = x + Math.cos(ang) * orbit;
      var oy = y + Math.sin(ang) * orbit * 0.8;
      ctx.save();
      ctx.lineWidth = 3.2 + s * 0.9;
      ctx.strokeStyle = 'rgba(' + a.rgb + ', ' + (0.14 + s * 0.03).toFixed(2) + ')';
      ctx.beginPath();
      ctx.arc(ox, oy, 4.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.lineWidth = 1.2 + s * 0.35;
      ctx.strokeStyle = 'rgba(' + a.rgb + ', ' + (0.4 + s * 0.1).toFixed(2) + ')';
      ctx.beginPath();
      ctx.arc(ox, oy, 4.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  };
})();
