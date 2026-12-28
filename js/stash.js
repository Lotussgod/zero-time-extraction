(function () {
  var G = (window.G = window.G || {});

  var MOD_RANK = { red: 3, green: 2, white: 1 };

  var data = null;
  var migratedDirty = false;

  function metaCfg() {
    return G.CFG.meta;
  }

  function defaultSave() {
    return {
      schemaVersion: metaCfg().schemaVersion || 1,
      selectedHero: G.CFG.defaultHero || 'rifleman',
      selectedTactical: G.CFG.defaultTactical || 'emp',
      difficulty: G.CFG.defaultDifficulty || 'normal',
      cash: metaCfg().initialCash,
      stashMods: [],
      stashTrinkets: [],
      loadoutMods: [],
      loadoutTrinkets: [],
      pendingInsurance: [],
      career: {
        raids: 0,
        extractions: 0,
        totalEarnings: 0,
        bestWave: 0,
        bestKills: 0
      }
    };
  }

  function clonePlainSubstat(sub) {
    if (!sub || typeof sub !== 'object' || !sub.key) return null;
    return {
      key: String(sub.key),
      label: String(sub.label || sub.key),
      value: Number(sub.value) || 0
    };
  }

  function serializeItem(item) {
    if (!item || !item.id) return null;
    var quality = item.quality || item.tier || 'white';
    var category = item.category || 'mod';
    var isRedMod = category === 'mod' && quality === 'red';
    var maxOc = (metaCfg().overclock && metaCfg().overclock.maxLevel) || 3;
    var oc = isRedMod && typeof item.overclock === 'number'
      ? Math.max(0, Math.min(maxOc, Math.floor(item.overclock)))
      : 0;
    return {
      uid: typeof item.uid === 'number' && isFinite(item.uid) ? Math.floor(item.uid) : (G.nextUid = (G.nextUid || 1) + 1) - 1,
      id: String(item.id),
      category: String(category),
      quality: String(quality),
      substat: isRedMod ? clonePlainSubstat(item.substat) : null,
      overclock: oc,
      insured: !!item.insured
    };
  }

  function hydrateItem(raw) {
    if (!raw || !raw.id || !G.Items || !G.Items.DEFS) return null;
    var def = G.Items.DEFS[raw.id];
    if (!def) return null;
    return G.Items.createItem(def, {
      uid: typeof raw.uid === 'number' && isFinite(raw.uid) ? Math.floor(raw.uid) : undefined,
      substat: clonePlainSubstat(raw.substat),
      overclock: typeof raw.overclock === 'number' ? raw.overclock : 0,
      stack: 1,
      stacks: 1,
      insured: !!raw.insured,
      fromLoadout: !!raw.fromLoadout
    });
  }

  function sortModArrayDesc(list) {
    var tagged = [];
    for (var i = 0; i < list.length; i++) {
      tagged.push({ item: list[i], idx: i });
    }
    tagged.sort(function (a, b) {
      var ra = MOD_RANK[a.item.quality] || 0;
      var rb = MOD_RANK[b.item.quality] || 0;
      if (ra !== rb) return rb - ra;
      var oa = a.item.overclock || 0;
      var ob = b.item.overclock || 0;
      if (oa !== ob) return ob - oa;
      return a.idx - b.idx;
    });
    for (var j = 0; j < tagged.length; j++) {
      list[j] = tagged[j].item;
    }
    return list;
  }

  function save() {
    if (!data) return;
    try {
      data.schemaVersion = metaCfg().schemaVersion || 1;
      localStorage.setItem(metaCfg().saveKey, JSON.stringify(data));
    } catch (err) {
      // 忽略受限存储环境错误，降级内存运行
    }
  }

  function sanitizeArray(arr) {
    if (!Array.isArray(arr)) return [];
    var out = [];
    for (var i = 0; i < arr.length; i++) {
      var raw = arr[i];
      if (!raw || typeof raw !== 'object' || !raw.id) continue;
      if (G.Items && G.Items.DEFS && !G.Items.DEFS[raw.id]) continue;
      var def = G.Items && G.Items.DEFS ? G.Items.DEFS[raw.id] : null;
      var clean = serializeItem({
        uid: typeof raw.uid === 'number' && isFinite(raw.uid) ? Math.floor(raw.uid) : NaN,
        id: raw.id,
        category: def ? def.category : raw.category,
        quality: def ? def.tier : (raw.quality || raw.tier),
        substat: raw.substat,
        overclock: raw.overclock,
        insured: raw.insured
      });
      if (clean) {
        if (clean.category === 'mod' && clean.quality === 'red' && !clean.substat && G.Items && G.Items.rollRedSubstat) {
          clean.substat = G.Items.rollRedSubstat();
        }
        out.push(clean);
      }
    }
    return out;
  }

  function syncNextUid() {
    var maxUid = 0;
    var lists = [
      data.stashMods,
      data.stashTrinkets,
      data.loadoutMods,
      data.loadoutTrinkets,
      data.pendingInsurance
    ];
    for (var li = 0; li < lists.length; li++) {
      var list = lists[li];
      for (var i = 0; i < list.length; i++) {
        if (typeof list[i].uid === 'number' && list[i].uid > maxUid) {
          maxUid = list[i].uid;
        }
      }
    }
    G.nextUid = Math.max(G.nextUid || 1, maxUid + 1);
    var seen = {};
    for (var lj = 0; lj < lists.length; lj++) {
      var arr = lists[lj];
      for (var j = 0; j < arr.length; j++) {
        if (typeof arr[j].uid !== 'number' || !isFinite(arr[j].uid) || seen[arr[j].uid]) {
          arr[j].uid = G.nextUid++;
        }
        seen[arr[j].uid] = true;
      }
    }
  }

  function loadFromStorage() {
    var parsed = null;
    try {
      var raw = localStorage.getItem(metaCfg().saveKey);
      if (raw) parsed = JSON.parse(raw);
    } catch (err) {
      parsed = null;
    }

    if (!parsed || typeof parsed !== 'object') {
      data = defaultSave();
      return;
    }

    var def = defaultSave();
    var validHero = (parsed.selectedHero && G.CFG.heroes && G.CFG.heroes[parsed.selectedHero])
      ? parsed.selectedHero
      : def.selectedHero;
    var validTac = (parsed.selectedTactical && G.CFG.tacticals && G.CFG.tacticals[parsed.selectedTactical])
      ? parsed.selectedTactical
      : def.selectedTactical;
    var validDiff = (parsed.difficulty && G.CFG.difficulties && G.CFG.difficulties[parsed.difficulty])
      ? parsed.difficulty
      : def.difficulty;
    data = {
      schemaVersion: metaCfg().schemaVersion || 1,
      selectedHero: validHero,
      selectedTactical: validTac,
      difficulty: validDiff,
      cash: typeof parsed.cash === 'number' && isFinite(parsed.cash) && parsed.cash >= 0 ? Math.floor(parsed.cash) : def.cash,
      stashMods: sanitizeArray(parsed.stashMods),
      stashTrinkets: sanitizeArray(parsed.stashTrinkets),
      loadoutMods: sanitizeArray(parsed.loadoutMods),
      loadoutTrinkets: sanitizeArray(parsed.loadoutTrinkets),
      pendingInsurance: sanitizeArray(parsed.pendingInsurance),
      career: {
        raids: parsed.career && typeof parsed.career.raids === 'number' ? Math.max(0, Math.floor(parsed.career.raids)) : 0,
        extractions: parsed.career && typeof parsed.career.extractions === 'number' ? Math.max(0, Math.floor(parsed.career.extractions)) : 0,
        totalEarnings: parsed.career && typeof parsed.career.totalEarnings === 'number' ? Math.max(0, Math.floor(parsed.career.totalEarnings)) : 0,
        bestWave: parsed.career && typeof parsed.career.bestWave === 'number' ? Math.max(0, Math.floor(parsed.career.bestWave)) : 0,
        bestKills: parsed.career && typeof parsed.career.bestKills === 'number' ? Math.max(0, Math.floor(parsed.career.bestKills)) : 0
      }
    };

    // 旧存档无损迁移：按 1红/2绿/2白 清洗溢出战备模组，退回仓库并清 insured
    var triCap = (G.CFG.loot && G.CFG.loot.jewelrySlots) || 2;
    var migratedMods = G.enforceSlotCaps
      ? G.enforceSlotCaps(data.loadoutMods, data.stashMods, { sortByOverclock: true, clearInsured: true })
      : [];
    migratedDirty = migratedMods.length > 0;
    while (data.loadoutTrinkets.length > triCap) {
      var extraTri = data.loadoutTrinkets.pop();
      extraTri.insured = false;
      data.stashTrinkets.push(extraTri);
      migratedDirty = true;
    }
  }

  function findInList(list, uid) {
    for (var i = 0; i < list.length; i++) {
      if (list[i].uid === uid) return i;
    }
    return -1;
  }

  function findByUidAny(uid, lists) {
    for (var li = 0; li < lists.length; li++) {
      var idx = findInList(lists[li], uid);
      if (idx >= 0) return { list: lists[li], idx: idx, item: lists[li][idx] };
    }
    return null;
  }

  function getInsuranceCost(item) {
    if (!item) return 0;
    var table = metaCfg().insuranceCost;
    var disc = (G.M17Arsenal && G.M17Arsenal.getInsuranceDiscountMult) ? G.M17Arsenal.getInsuranceDiscountMult() : 1.0;
    if (item.category === 'trinket') return Math.round((table.trinket || 2000) * disc);
    var q = item.quality || item.tier || 'white';
    var base = table[q] || 0;
    if (item.category === 'mod' && q === 'red' && item.overclock > 0) {
      var ocIns = (metaCfg().overclock && metaCfg().overclock.insurancePerLevel) || 0;
      base += Math.floor(item.overclock) * ocIns;
    }
    return Math.round(base * disc);
  }

  function getSellPrice(item) {
    if (!item) return 0;
    var table = metaCfg().sellPrice;
    if (item.category === 'trinket') return table.trinket || 3000;
    var q = item.quality || item.tier || 'white';
    return table[q] || 0;
  }

  function getTotalInsuranceCost() {
    if (!data) return 0;
    var total = 0;
    for (var i = 0; i < data.loadoutMods.length; i++) {
      if (data.loadoutMods[i].insured) total += getInsuranceCost(data.loadoutMods[i]);
    }
    for (var j = 0; j < data.loadoutTrinkets.length; j++) {
      if (data.loadoutTrinkets[j].insured) total += getInsuranceCost(data.loadoutTrinkets[j]);
    }
    return total;
  }

  function getPreviewMaxShield() {
    if (!data) return 0;
    var sBonus = (G.CFG.shield && G.CFG.shield.modBonus) || { white: 10, green: 25, red: 50 };
    var ocPer = (metaCfg().overclock && metaCfg().overclock.shieldPerLevel) || 20;
    var total = 0;
    for (var i = 0; i < data.loadoutMods.length; i++) {
      var m = data.loadoutMods[i];
      var q = m.quality || m.tier || 'white';
      total += sBonus[q] || 0;
      if (m.category === 'mod' && q === 'red') {
        total += (m.overclock || 0) * ocPer;
        if (m.substat && m.substat.key === 'maxShield') {
          total += Number(m.substat.value) || 0;
        }
      }
    }
    for (var j = 0; j < data.loadoutTrinkets.length; j++) {
      var tr = data.loadoutTrinkets[j];
      var tDef = G.Items && G.Items.DEFS ? G.Items.DEFS[tr.id] : null;
      if (tDef && tDef.shieldBonus) total += tDef.shieldBonus;
    }
    return Math.round(total);
  }

  function isAllInsured() {
    if (!data) return false;
    var all = data.loadoutMods.concat(data.loadoutTrinkets);
    if (!all.length) return false;
    for (var i = 0; i < all.length; i++) {
      if (!all[i].insured) return false;
    }
    return true;
  }

  function getOverclockInfo(item) {
    var ocCfg = metaCfg().overclock;
    var maxLv = ocCfg.maxLevel || 3;
    var isRedMod = item && item.category === 'mod' && (item.quality || item.tier) === 'red';
    if (!isRedMod) {
      return { valid: false, isMax: false, nextLevel: 0, cost: 0, hasMaterial: false, materialUid: null, canAfford: false };
    }
    var cur = Math.max(0, Math.floor(item.overclock || 0));
    if (cur >= maxLv) {
      return { valid: true, isMax: true, nextLevel: maxLv, cost: 0, hasMaterial: false, materialUid: null, canAfford: false };
    }
    var cost = ocCfg.costs[cur] || 0;
    var bestMat = null;
    for (var i = 0; i < data.stashMods.length; i++) {
      var cand = data.stashMods[i];
      if (cand.uid === item.uid) continue;
      if (cand.category !== 'mod' || cand.quality !== 'red' || cand.id !== item.id) continue;
      if (!bestMat || (cand.overclock || 0) < (bestMat.overclock || 0)) {
        bestMat = cand;
      }
    }
    return {
      valid: true,
      isMax: false,
      nextLevel: cur + 1,
      cost: cost,
      hasMaterial: !!bestMat,
      materialUid: bestMat ? bestMat.uid : null,
      canAfford: data.cash >= cost
    };
  }

  var Stash = (G.Stash = {
    bootClaimNotice: null,

    init: function () {
      migratedDirty = false;
      loadFromStorage();
      syncNextUid();
      Stash.bootClaimNotice = null;
      if (migratedDirty) {
        migratedDirty = false;
        save();
      }

      // 启动理赔兜底：上次突袭未结算时，将待理赔投保装备退回仓库
      if (data.pendingInsurance.length > 0) {
        var count = data.pendingInsurance.length;
        for (var i = 0; i < data.pendingInsurance.length; i++) {
          var item = data.pendingInsurance[i];
          item.insured = false;
          if (item.category === 'trinket') data.stashTrinkets.push(item);
          else data.stashMods.push(item);
        }
        data.pendingInsurance = [];
        Stash.bootClaimNotice = '检测到上次突袭异常中断，已通过保险自动找回 ' + count + ' 件投保装备至私人仓库！';
        save();
      }
    },

    getData: function () {
      return data;
    },

    getSelectedHero: function () {
      var fallback = G.CFG.defaultHero || 'rifleman';
      if (!data || !data.selectedHero || !G.CFG.heroes || !G.CFG.heroes[data.selectedHero]) {
        return fallback;
      }
      return data.selectedHero;
    },

    setSelectedHero: function (heroId) {
      if (!data || !G.CFG.heroes || !G.CFG.heroes[heroId]) return false;
      data.selectedHero = heroId;
      save();
      return true;
    },

    getSelectedTactical: function () {
      var fallback = G.CFG.defaultTactical || 'emp';
      if (!data || !data.selectedTactical || !G.CFG.tacticals || !G.CFG.tacticals[data.selectedTactical]) {
        return fallback;
      }
      return data.selectedTactical;
    },

    setSelectedTactical: function (tacId) {
      if (!data || !G.CFG.tacticals || !G.CFG.tacticals[tacId]) return false;
      data.selectedTactical = tacId;
      save();
      return true;
    },

    getDifficulty: function () {
      var fallback = G.CFG.defaultDifficulty || 'normal';
      if (!data || !data.difficulty || !G.CFG.difficulties || !G.CFG.difficulties[data.difficulty]) {
        return fallback;
      }
      return data.difficulty;
    },

    setDifficulty: function (diffId) {
      if (!data || !G.CFG.difficulties || !G.CFG.difficulties[diffId]) return false;
      data.difficulty = diffId;
      save();
      return true;
    },

    save: save,
    serializeItem: serializeItem,
    hydrateItem: hydrateItem,
    getInsuranceCost: getInsuranceCost,
    getSellPrice: getSellPrice,
    getTotalInsuranceCost: getTotalInsuranceCost,
    getPreviewMaxShield: getPreviewMaxShield,
    isAllInsured: isAllInsured,
    getOverclockInfo: getOverclockInfo,

    equipFromStash: function (uid) {
      var triCap = (G.CFG.loot && G.CFG.loot.jewelrySlots) || 2;
      var mi = findInList(data.stashMods, uid);
      if (mi >= 0) {
        var mod = data.stashMods.splice(mi, 1)[0];
        var q = mod.quality || 'white';
        var swappedOut = null;
        if (!G.canEquipCombatMod(data.loadoutMods, q)) {
          for (var si = data.loadoutMods.length - 1; si >= 0; si--) {
            if ((data.loadoutMods[si].quality || data.loadoutMods[si].tier) === q) {
              swappedOut = data.loadoutMods.splice(si, 1)[0];
              swappedOut.insured = false;
              data.stashMods.push(swappedOut);
              break;
            }
          }
        }
        mod.insured = false;
        data.loadoutMods.push(mod);
        if (G.enforceSlotCaps) {
          G.enforceSlotCaps(data.loadoutMods, data.stashMods, { sortByOverclock: true, clearInsured: true });
        } else {
          sortModArrayDesc(data.loadoutMods);
        }
        save();
        return { ok: true, item: mod, swappedOut: swappedOut };
      }
      var ti = findInList(data.stashTrinkets, uid);
      if (ti >= 0) {
        if (data.loadoutTrinkets.length >= triCap) {
          return { ok: false, msg: '紫首饰槽已满（' + triCap + ' / ' + triCap + '），请先卸下 1 件首饰。' };
        }
        var tri = data.stashTrinkets.splice(ti, 1)[0];
        tri.insured = false;
        data.loadoutTrinkets.push(tri);
        save();
        return { ok: true, item: tri };
      }
      return { ok: false, msg: '仓库中未找到该装备。' };
    },

    unequipToStash: function (uid) {
      var mi = findInList(data.loadoutMods, uid);
      if (mi >= 0) {
        var mod = data.loadoutMods.splice(mi, 1)[0];
        mod.insured = false;
        data.stashMods.push(mod);
        save();
        return { ok: true, item: mod };
      }
      var ti = findInList(data.loadoutTrinkets, uid);
      if (ti >= 0) {
        var tri = data.loadoutTrinkets.splice(ti, 1)[0];
        tri.insured = false;
        data.stashTrinkets.push(tri);
        save();
        return { ok: true, item: tri };
      }
      return { ok: false, msg: '出战栏中未找到该装备。' };
    },

    toggleInsure: function (uid) {
      var found = findByUidAny(uid, [data.loadoutMods, data.loadoutTrinkets]);
      if (!found) return false;
      found.item.insured = !found.item.insured;
      save();
      return found.item.insured;
    },

    toggleInsureAll: function () {
      var targetState = !isAllInsured();
      for (var i = 0; i < data.loadoutMods.length; i++) data.loadoutMods[i].insured = targetState;
      for (var j = 0; j < data.loadoutTrinkets.length; j++) data.loadoutTrinkets[j].insured = targetState;
      save();
      return targetState;
    },

    sellFromStash: function (uid) {
      var found = findByUidAny(uid, [data.stashMods, data.stashTrinkets]);
      if (!found) return { ok: false, msg: '仓库中未找到该物品。' };
      var price = getSellPrice(found.item);
      found.list.splice(found.idx, 1);
      data.cash += price;
      save();
      return { ok: true, price: price, item: found.item };
    },

    reforgeRedMod: function (uid) {
      var found = findByUidAny(uid, [data.loadoutMods, data.stashMods]);
      if (!found) return { ok: false, msg: '未找到该红色模组。' };
      var item = found.item;
      if (item.category !== 'mod' || item.quality !== 'red') {
        return { ok: false, msg: '仅红色战斗模组可洗练副词条。' };
      }
      var cost = metaCfg().reforgeCost || 3000;
      if (data.cash < cost) {
        return { ok: false, msg: '现金不足，洗练词条需要 ¥' + cost.toLocaleString('en-US') + '。' };
      }
      var prevKey = item.substat ? item.substat.key : null;
      var nextSub = G.Items.rollRedSubstat(prevKey);
      if (!nextSub) return { ok: false, msg: '词条池为空。' };
      data.cash -= cost;
      item.substat = clonePlainSubstat(nextSub);
      save();
      if (G.SFX) G.SFX.play('swap');
      return { ok: true, substat: item.substat, item: item };
    },

    overclockRedMod: function (uid) {
      var found = findByUidAny(uid, [data.loadoutMods, data.stashMods]);
      if (!found) return { ok: false, msg: '未找到目标红色模组。' };
      var item = found.item;
      var info = getOverclockInfo(item);
      if (!info.valid) return { ok: false, msg: '仅红色战斗模组可进行同名超频。' };
      if (info.isMax) return { ok: false, msg: '该红装已达最高超频等级 MAX。' };
      if (!info.hasMaterial) return { ok: false, msg: '右侧仓库缺少同名冗余红装材料。' };
      if (!info.canAfford) return { ok: false, msg: '现金不足，超频需要 ¥' + info.cost.toLocaleString('en-US') + '。' };

      var matIdx = findInList(data.stashMods, info.materialUid);
      if (matIdx < 0) return { ok: false, msg: '仓库材料已变动，请重试。' };

      data.cash -= info.cost;
      data.stashMods.splice(matIdx, 1);
      item.overclock = info.nextLevel;
      if (found.list === data.loadoutMods) sortModArrayDesc(data.loadoutMods);
      save();
      if (G.SFX) G.SFX.play('forge');
      return { ok: true, newLevel: item.overclock, item: item };
    },

    resetSave: function () {
      try {
        localStorage.removeItem(metaCfg().saveKey);
      } catch (err) {
        // 忽略受限环境异常
      }
      data = defaultSave();
      G.nextUid = 1;
      Stash.bootClaimNotice = null;
      save();
      if (G.Tactical && G.Tactical.syncLobbyBtn) G.Tactical.syncLobbyBtn();
    },

    // 原子开局扣费、锁定保险、清空出战栏防 F5 刷装，并严格按序拉起局内突袭
    launchRaid: function () {
      var pureLaunch = !!(G.CFG && G.CFG.superhot && G.CFG.superhot.pureMode);
      var totalPremium = pureLaunch ? 0 : getTotalInsuranceCost();
      var stimPreloadCost = (!pureLaunch && G.M17Arsenal && G.M17Arsenal.getPreloadStim && G.M17Arsenal.getPreloadStim()) ? 800 : 0;
      if (data.cash < totalPremium + stimPreloadCost) {
        if (stimPreloadCost > 0 && data.cash >= totalPremium) {
          stimPreloadCost = 0;
          if (G.M17Arsenal && G.M17Arsenal.setPreloadStim) G.M17Arsenal.setPreloadStim(false);
        } else {
          return { ok: false, msg: '现金不足以支付总保费 ¥' + totalPremium.toLocaleString('en-US') + '！请取消部分投保或出售物资。' };
        }
      }

      data.cash -= (totalPremium + stimPreloadCost);

      var pending = [];
      var broughtMods = [];
      var broughtTrinkets = [];
      for (var i = 0; i < data.loadoutMods.length; i++) {
        var rm = serializeItem(data.loadoutMods[i]);
        broughtMods.push(rm);
        if (rm.insured) pending.push(serializeItem(rm));
      }
      // 声望 Lv2+ 开局赠送自选白装（若未满白装槽）
      var starterId = (G.M17Arsenal && G.M17Arsenal.getStarterWhiteId) ? G.M17Arsenal.getStarterWhiteId() : null;
      if (starterId && G.Items && G.Items.createItem && G.Items.DEFS && G.Items.DEFS[starterId]) {
        var wCount = 0;
        for (var wi = 0; wi < broughtMods.length; wi++) {
          if ((broughtMods[wi].quality || broughtMods[wi].tier) === 'white') wCount++;
        }
        if (wCount < 2 && broughtMods.length < 5) {
          broughtMods.push(serializeItem(G.Items.createItem(starterId)));
        }
      }
      for (var j = 0; j < data.loadoutTrinkets.length; j++) {
        var rt = serializeItem(data.loadoutTrinkets[j]);
        broughtTrinkets.push(rt);
        if (rt.insured) pending.push(serializeItem(rt));
      }

      data.pendingInsurance = pending;
      data.loadoutMods = [];
      data.loadoutTrinkets = [];
      var raidIndexBefore = data.career.raids;
      data.career.raids += 1;
      Stash.bootClaimNotice = null;
      Stash._preloadedStimPaid = stimPreloadCost > 0;
      save();

      if (G.game && G.game.startRaidWithLoadout) {
        G.game.startRaidWithLoadout(broughtMods, broughtTrinkets, raidIndexBefore);
      }
      return { ok: true };
    },

    // 局内 5:1 熔炉消耗物品时，按 uid 同步移除待理赔保险记录
    removePendingInsuranceByUids: function (uids) {
      if (!data || !uids || !uids.length || !data.pendingInsurance.length) return;
      var dropSet = {};
      for (var i = 0; i < uids.length; i++) dropSet[uids[i]] = true;
      var before = data.pendingInsurance.length;
      data.pendingInsurance = data.pendingInsurance.filter(function (it) {
        return !dropSet[it.uid];
      });
      if (data.pendingInsurance.length !== before) save();
    },

    // 纯只读撤离预览/结算计算函数（严禁修改任何物品、叠层或现金）
    computeExtractSettlement: function () {
      var inv = (G.game && G.game.inventory) ? G.game.inventory : { combatMods: [], trinkets: [], pack: [] };
      var valuableCash = 0;
      var combatValue = 0;
      var packValue = 0;
      var stackCash = 0;
      var whiteExtraStacks = 0;
      var greenExtraStacks = 0;
      var redExtraClones = 0;
      var redCloneDetails = [];

      var lists = [
        { arr: inv.combatMods || [], zone: 'combat' },
        { arr: inv.pack || [], zone: 'pack' }
      ];
      for (var li = 0; li < lists.length; li++) {
        var arr = lists[li].arr;
        var zone = lists[li].zone;
        for (var i = 0; i < arr.length; i++) {
          var it = arr[i];
          if (!it) continue;
          var defVal = (G.Items && G.Items.DEFS && G.Items.DEFS[it.id]) ? (G.Items.DEFS[it.id].value || 0) : 0;
          var unitVal = (typeof it.value === 'number' && isFinite(it.value) && it.value > 0) ? Math.round(it.value) : defVal;
          if (zone === 'combat') combatValue += unitVal;
          else if (it.category === 'valuable' || it.category === 'mod') packValue += unitVal;

          if (it.category === 'valuable') {
            valuableCash += unitVal;
          }
        }
      }

      var raidCashRaw = (G.M14 && G.M14.getRaidCash) ? G.M14.getRaidCash() : 0;
      var ocMult = (G.M14 && G.M14.getOverclockMult) ? G.M14.getOverclockMult() : 1.0;
      var rouletteMult = (G.M15 && G.M15.getRouletteMult) ? G.M15.getRouletteMult() : 1.0;
      var voidBountyCash = (G.VoidCore && G.VoidCore.isActive && G.VoidCore.isActive() && G.VoidCore.getErosion && G.VoidCore.getErosion() >= 100)
        ? Math.round(valuableCash * 0.5)
        : 0;
      var protoRatio = (G.Protocols && G.Protocols.getExtractBonusRatio) ? G.Protocols.getExtractBonusRatio() : 0;
      var protocolBountyCash = protoRatio > 0 ? Math.round(valuableCash * protoRatio) : 0;
      var totalCashGain = Math.round((valuableCash + raidCashRaw + voidBountyCash + protocolBountyCash) * ocMult * rouletteMult);
      var totalValuation = Math.round((combatValue + packValue + raidCashRaw + voidBountyCash + protocolBountyCash) * ocMult * rouletteMult);

      return {
        valuableCash: valuableCash,
        raidCashRaw: raidCashRaw,
        overclockMult: ocMult,
        rouletteMult: rouletteMult,
        stackCash: stackCash,
        whiteExtraStacks: whiteExtraStacks,
        greenExtraStacks: greenExtraStacks,
        redExtraClones: redExtraClones,
        redCloneDetails: redCloneDetails,
        voidBountyCash: voidBountyCash,
        protocolBountyCash: protocolBountyCash,
        combatValue: combatValue,
        packValue: packValue,
        totalCashGain: totalCashGain,
        totalValuation: totalValuation
      };
    },

    // 幂等撤离结算（仅在点击【落袋为安】或【极速再来一局】时执行提交；M14.1 同源叠层带出严格只计1件）
    settleExtraction: function () {
      if (G.raidSettled || (G.M14 && G.M14.isRunSettled && G.M14.isRunSettled())) return null;
      G.raidSettled = true;
      if (G.M14 && G.M14.setRunSettled) G.M14.setRunSettled(true);

      var inv = G.game ? G.game.inventory : { combatMods: [], trinkets: [], pack: [] };
      var settle = Stash.computeExtractSettlement();
      var modCap = (G.CFG.loot && G.CFG.loot.combatModSlots) || 5;
      var triCap = (G.CFG.loot && G.CFG.loot.jewelrySlots) || 2;
      var modsToStash = 0;

      // M14.1 带出严格只计 1 件：强制剥离所有叠层为 stack=1, stacks=1，并将溢出叠层转为 M17 军械库声望（Q13=A）
      var strippedExtraStacks = 0;
      var modSources = [inv.combatMods || [], inv.pack || []];
      for (var ms = 0; ms < modSources.length; ms++) {
        var srcList = modSources[ms];
        for (var mi = 0; mi < srcList.length; mi++) {
          var srcMod = srcList[mi];
          if (!srcMod || srcMod.category !== 'mod') continue;
          var curSt = Math.max(1, Math.floor(srcMod.stacks || srcMod.stack || 1));
          if (curSt > 1) strippedExtraStacks += (curSt - 1);
          srcMod.stack = 1;
          srcMod.stacks = 1;
        }
      }
      var prestigeGain = (strippedExtraStacks > 0 && G.M17Arsenal && G.M17Arsenal.recordStrippedStacks)
        ? G.M17Arsenal.recordStrippedStacks(strippedExtraStacks)
        : 0;

      // 物资包：变卖物折现已由 computeExtractSettlement 统一计算，此处仅转入备用件
      for (var p = 0; p < inv.pack.length; p++) {
        var pit = inv.pack[p];
        if (pit.category === 'trinket') {
          var pt = serializeItem(pit);
          pt.insured = false;
          data.stashTrinkets.push(pt);
        } else if (pit.category === 'mod') {
          var pm = serializeItem(pit);
          pm.insured = false;
          data.stashMods.push(pm);
          modsToStash += 1;
        }
      }

      // 身上穿戴的战备模组清除 insured 后回填出战栏，并按 1红/2绿/2白 清洗溢出退回仓库
      data.loadoutMods = [];
      for (var m = 0; m < inv.combatMods.length; m++) {
        var cm = serializeItem(inv.combatMods[m]);
        cm.insured = false;
        data.loadoutMods.push(cm);
      }
      if (G.enforceSlotCaps) {
        var extraMods = G.enforceSlotCaps(data.loadoutMods, data.stashMods, { sortByOverclock: true, clearInsured: true });
        modsToStash += extraMods.length;
      } else {
        while (data.loadoutMods.length > modCap) {
          var ex = data.loadoutMods.pop();
          ex.insured = false;
          data.stashMods.push(ex);
          modsToStash += 1;
        }
        sortModArrayDesc(data.loadoutMods);
      }

      data.loadoutTrinkets = [];
      for (var t = 0; t < inv.trinkets.length; t++) {
        var tr = serializeItem(inv.trinkets[t]);
        tr.insured = false;
        if (data.loadoutTrinkets.length < triCap) data.loadoutTrinkets.push(tr);
        else data.stashTrinkets.push(tr);
      }

      data.cash += settle.totalCashGain;
      data.career.extractions += 1;
      data.career.totalEarnings += settle.totalCashGain;
      if (G.game) {
        data.career.bestWave = Math.max(data.career.bestWave || 0, Math.floor(G.game.wave || 0));
        data.career.bestKills = Math.max(data.career.bestKills || 0, Math.floor(G.game.kills || 0));
      }
      data.pendingInsurance = [];
      save();

      return {
        valuableCash: settle.totalCashGain,
        rawValuableCash: settle.valuableCash,
        stackCash: settle.stackCash,
        redExtraClones: settle.redExtraClones,
        voidBountyCash: settle.voidBountyCash,
        prestigeGain: prestigeGain,
        modsToStash: modsToStash,
        loadoutCount: data.loadoutMods.length + data.loadoutTrinkets.length
      };
    },

    // 幂等阵亡理赔结算（含 M14 安全箱保底；M17 轮盘 30s 加时战败则彻底清零含已投保装备）
    settleDeath: function () {
      if (G.raidSettled || (G.M14 && G.M14.isRunSettled && G.M14.isRunSettled())) return [];
      G.raidSettled = true;
      if (G.M14 && G.M14.setRunSettled) G.M14.setRunSettled(true);

      var overtimeForfeit = !!(G.M15 && G.M15.isOvertimeForfeit && G.M15.isOvertimeForfeit());
      var recovered = [];
      if (!overtimeForfeit) {
        for (var i = 0; i < data.pendingInsurance.length; i++) {
          var raw = data.pendingInsurance[i];
          raw.insured = false;
          if (raw.category === 'trinket') data.stashTrinkets.push(raw);
          else data.stashMods.push(raw);
          var hydrated = hydrateItem(raw);
          if (hydrated) recovered.push(hydrated);
        }
      }
      if (G.game) {
        data.career.bestWave = Math.max(data.career.bestWave || 0, Math.floor(G.game.wave || 0));
        data.career.bestKills = Math.max(data.career.bestKills || 0, Math.floor(G.game.kills || 0));
      }
      data.pendingInsurance = [];
      save();
      if (overtimeForfeit) {
        Stash.lastSafeBoxResult = { forfeited: true, saved: null, cash: 0 };
      } else if (G.M14 && G.M14.settleDeathSafeBox) {
        Stash.lastSafeBoxResult = G.M14.settleDeathSafeBox(recovered);
      }
      return recovered;
    }
  });
})();
