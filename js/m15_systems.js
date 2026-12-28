/* js/m15_systems.js — M17 单槽应急针 / 红装★2★3共鸣 / 长按E扫掠 / Tab批量与赌炉炼金 / 轮盘30s猩红加时赛 / 空间裂缝黑闪 */
(function (G) {
  'use strict';

  var INK = '#0A0D12';
  var MAX_RUN_REDS = 2;
  var PRE_S3_STAGE_RED_CAP = 2;
  var BELT_SIZE = 1;
  var MAX_STIM_STACK = 3;
  var DROP_CAP = 12;
  var BF_CAP = 10;

  // 单槽战场应急针定义（原 17 种机制已于 M17 全部升级为白/绿/红/紫被动叠层装备）
  var STIM_DEF = {
    id: 'med_stim',
    name: '战场应急针',
    tier: 'white',
    color: '#6ef7c8',
    short: '应急针',
    desc: '瞬回 40 HP + 25 护盾并清除减速（[4] 释放，最多携带 3 支）'
  };
  var ITEM_DEFS = { med_stim: STIM_DEF };
  var ITEM_IDS = ['med_stim'];

  var RECIPES = [
    { id: '3w1g', name: '白铸绿核心', desc: '3 件白装 → 1 随机绿色被动模组', needTier: 'white', needCat: null, count: 3, preview: '产出：随机绿色战斗模组' },
    { id: '3g1r', name: '绿铸红核心', desc: '3 件绿装 → 1 去重红装（满2红化红晶升阶 ★2/★3）', needTier: 'green', needCat: null, count: 3, preview: '产出：红装 / 红晶升阶' },
    { id: '2v1t', name: '物资炼丹',   desc: '2 件变卖物 → 1 支应急针 + 恢复 35% 血盾', needTier: null, needCat: 'valuable', count: 2, preview: '产出：应急针×1 + 35% 血盾' },
    { id: 'gamble_2x', name: '双倍赌炉', desc: '2 件绿装 → 50% 双倍高阶成品 / 50% 炼渣 ¥1,000', needTier: 'green', needCat: null, count: 2, preview: '50% ×2 绿/红成品 · 50% ¥1,000' }
  ];

  var belt = [null];
  var runRedIds = [];
  var runRedConverted = 0;
  var stageRedDrops = 0;

  var st = {
    clock: 0,
    critStreak: 0,
    blackFlashCount: 0,
    bfStillnessTimer: 0,
    alchemyOpen: false,
    pickupHeld: false,
    pickupHoldTime: 0,
    pickupSweepCd: 0,
    bound: false,
    roulette: {
      state: 'IDLE', // 'IDLE' | 'READY' | 'SPINNING' | 'DONE'
      angle: 0,
      startAngle: 0,
      targetAngle: 0,
      timer: 0,
      dur: 1.8,
      outcomeWin: false,
      overclockSafe: false,
      mult: 1.0,
      lastTickSector: -1
    },
    overtime: {
      active: false,
      timer: 0,
      spawnCd: 0,
      forfeitOnDeath: false,
      survived: false,
      used: false
    },
    extractReveal: {
      active: false,
      timer: 0,
      targetVal: 0,
      phase: 0
    }
  };

  var dropPool = [];
  var bfPool = [];
  var _i;
  for (_i = 0; _i < DROP_CAP; _i++) {
    dropPool.push({ active: false, id: 'med_stim', x: 0, y: 0, bob: _i * 0.9, life: 0 });
  }
  for (_i = 0; _i < BF_CAP; _i++) {
    bfPool.push({ active: false, x: 0, y: 0, timer: 0, maxTimer: 0.42, rot: 0, label: '黑闪!' });
  }

  var dom = {};
  var _rouletteCtx = null;

  function cacheDom() {
    dom = {
      beltHud: document.getElementById('m15-belt-hud'),
      beltSlots: [document.getElementById('belt-slot-0')],
      buffBar: document.getElementById('m15-buff-bar'),
      redCapBadge: document.getElementById('m15-redcap-badge'),
      alchemyBtn: document.getElementById('m15-alchemy-btn'),
      alchemyOverlay: document.getElementById('alchemy-overlay'),
      alchemyGrid: document.getElementById('alchemy-grid'),
      alchemyStatus: document.getElementById('alchemy-status'),
      alchemyClose: document.getElementById('alchemy-close'),
      invAlchemyGrid: document.getElementById('inv-alchemy-grid'),
      invAlchemyStatus: document.getElementById('inv-alchemy-status'),
      rouletteBox: document.getElementById('extract-roulette-box'),
      rouletteCanvas: document.getElementById('extract-roulette-canvas'),
      rouletteBtn: document.getElementById('extract-roulette-btn'),
      rouletteResult: document.getElementById('extract-roulette-result'),
      overtimeBtn: document.getElementById('extract-overtime-btn'),
      overtimeHud: document.getElementById('m17-overtime-hud'),
      overtimeTimer: document.getElementById('m17-overtime-timer'),
      extractTotal: document.getElementById('extract-total'),
      extractBreakdown: document.getElementById('extract-breakdown'),
      extractOverlay: document.getElementById('extract-overlay'),
      extractNewRunBtn: document.getElementById('extract-newrun-btn')
    };
    if (dom.rouletteCanvas && dom.rouletteCanvas.getContext) _rouletteCtx = dom.rouletteCanvas.getContext('2d');
  }

  function say(txt, col, sz) { if (G.game && G.game.spawnPlayerText) G.game.spawnPlayerText(txt, col || '#ffd166', sz || 15); }
  function sfx(key) { if (G.SFX && G.SFX.play) G.SFX.play(key); }
  function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

  function getActiveSlotFromPool(pool) {
    var i;
    for (i = 0; i < pool.length; i++) { if (!pool[i].active) return pool[i]; }
    return pool[0];
  }

  function clearGroundDrops() {
    var i, n = 0;
    for (i = 0; i < dropPool.length; i++) { if (dropPool[i].active) { dropPool[i].active = false; n++; } }
    return n;
  }

  function clearPools() {
    clearGroundDrops();
    for (var i = 0; i < bfPool.length; i++) bfPool[i].active = false;
  }

  function getPoolStats() {
    var d = 0, b = 0, i;
    for (i = 0; i < dropPool.length; i++) if (dropPool[i].active) d++;
    for (i = 0; i < bfPool.length; i++) if (bfPool[i].active) b++;
    return {
      grenadeCap: 0, grenadeActive: 0,
      zoneCap: 0, zoneActive: 0,
      dropCap: DROP_CAP, dropActive: d,
      bfCap: BF_CAP, bfActive: b
    };
  }

  // ==================== 单槽应急针 [4] ====================
  function addBeltItem(id, forceReplace) {
    var count = belt[0] ? belt[0].count : 0;
    if (count >= MAX_STIM_STACK && !forceReplace) return false;
    belt[0] = { id: 'med_stim', count: Math.min(MAX_STIM_STACK, count + 1) };
    syncHud();
    return true;
  }

  function spawnBeltDrop(x, y) {
    var slot = getActiveSlotFromPool(dropPool);
    if (!slot) return null;
    var w = G.CFG && G.CFG.world ? G.CFG.world : { width: 3600, height: 3600 };
    slot.active = true;
    slot.id = 'med_stim';
    slot.x = G.Util ? G.Util.clamp(x, 80, w.width - 80) : x;
    slot.y = G.Util ? G.Util.clamp(y, 80, w.height - 80) : y;
    slot.life = 28.0;
    return slot;
  }

  function useBeltSlot(idx) {
    if (G.state !== 'PLAYING' || idx !== 0) return false;
    var p = G.game && G.game.player;
    if (!p || p.hp <= 0) return false;
    var entry = belt[0];
    if (!entry || entry.count <= 0) {
      say('应急针已耗尽', '#9db4cc', 13);
      return false;
    }
    p.hp = Math.min(p.stats.maxHp, p.hp + 40);
    p.slowTimer = 0;
    p.shieldRegenTimer = 0;
    if ((p.maxShield || 0) > 0) {
      p.shield = Math.min(p.maxShield, (p.shield || 0) + 25);
    }
    entry.count -= 1;
    if (entry.count <= 0) belt[0] = null;
    if (G.game && G.game.spawnParticles) G.game.spawnParticles(p.x, p.y, '#6ef7c8', 12, 200);
    say('应急针 +40HP / +25盾', '#6ef7c8', 15);
    sfx('pickup');
    syncHud();
    return true;
  }

  // ==================== 长按 [E] 扫掠拾取（保留严禁路过自动吸尘） ====================
  function setPickupKeyHeld(held) {
    st.pickupHeld = !!held;
    if (!held) {
      st.pickupHoldTime = 0;
      st.pickupSweepCd = 0;
    }
  }

  function trySweepPickup(dt) {
    if (!st.pickupHeld || G.state !== 'PLAYING') return;
    st.pickupHoldTime += dt;
    if (st.pickupHoldTime < 0.26) return;
    st.pickupSweepCd -= dt;
    if (st.pickupSweepCd > 0) return;
    st.pickupSweepCd = 0.085;
    var p = G.game && G.game.player;
    if (!p || !G.game || !G.game.drops) return;
    // 扫掠 185px 内最近的未拾取掉落（不跨过防吸尘红线，仅由玩家主动长按 E 触发）
    var best = null;
    var bestD = 185;
    var drops = G.game.drops;
    for (var i = 0; i < drops.length; i++) {
      var dr = drops[i];
      if (!dr || dr.dead) continue;
      var d = Math.hypot(dr.x - p.x, dr.y - p.y);
      if (d < bestD) { bestD = d; best = dr; }
    }
    if (best && G.Items) {
      G.Items.lockedDrop = best;
      G.Items.lockedTarget = { kind: 'drop', target: best, dist: bestD };
      G.Items.pickupLocked();
    }
  }

  // ==================== 黑闪（260px 空间裂缝撕裂 + 0.06s 音画死寂） ====================
  function onPlayerHitEnemy(enemy, isCrit) {
    if (!enemy) return false;
    var bonusChance = (G.M17Arsenal && G.M17Arsenal.getBlackFlashChanceBonus) ? G.M17Arsenal.getBlackFlashChanceBonus() : 0;
    if (isCrit) {
      st.critStreak += 1;
      if (bonusChance > 0 && Math.random() < bonusChance) return true;
    } else {
      st.critStreak = 0;
    }
    return !!(isCrit && st.critStreak >= 3);
  }

  function triggerBlackFlash(x, y, label, angle) {
    st.critStreak = 0;
    st.blackFlashCount += 1;
    st.bfStillnessTimer = 0.06;
    var slot = getActiveSlotFromPool(bfPool);
    if (slot) {
      slot.active = true;
      slot.x = x; slot.y = y;
      slot.maxTimer = 0.44; slot.timer = 0.44;
      slot.rot = isFinite(angle) ? angle : ((Math.random() - 0.5) * 1.1);
      slot.label = label || '黑闪!';
    }
    if (G.game) {
      if (G.game.addHitstop) G.game.addHitstop(0.06);
      if (G.game.addShake) G.game.addShake(11);
      G.game.spawnParticles(x, y, '#ff2a4b', 14, 290);
      G.game.spawnParticles(x, y, '#0A0D12', 10, 220);
    }
    sfx('blackFlash');
  }

  // ==================== 2 红去重上限 + 第3关前每关最多2红 + 红晶共鸣升阶 ★2 / ★3 ====================
  function getStageRedCap() {
    var s = (G.M14 && G.M14.getStage) ? G.M14.getStage() : 1;
    return s < 3 ? PRE_S3_STAGE_RED_CAP : 9999;
  }
  function isStageRedCapped() { return stageRedDrops >= getStageRedCap(); }
  function recordStageRedDrop() { stageRedDrops += 1; syncHud(); }
  function canDropNewRed() { return runRedIds.length < MAX_RUN_REDS && !isStageRedCapped(); }

  function resolveRedRoll(sourceTag) {
    if (!G.Items || !G.Items.MOD_POOL) return null;
    var gPool = G.Items.MOD_POOL.green || [];
    if (runRedIds.length < MAX_RUN_REDS) {
      if (isStageRedCapped()) return gPool.length ? G.Items.createItem(pick(gPool)) : null;
      var pool = G.Items.MOD_POOL.red || [];
      var avail = [];
      for (var i = 0; i < pool.length; i++) {
        if (runRedIds.indexOf(pool[i].id) === -1) avail.push(pool[i]);
      }
      if (avail.length > 0) {
        var chosen = pick(avail);
        runRedIds.push(chosen.id);
        stageRedDrops += 1;
        syncHud();
        var outRed = G.Items.createItem(chosen);
        if (outRed) outRed._stageRedCounted = true;
        return outRed;
      }
    }
    // Q8=A：第 3 红不降级，转为红晶碎片升阶已有红装 ★2 / ★3（且返回绿装，不落地第 3 红）
    runRedConverted += 1;
    if (G.M17Arsenal && G.M17Arsenal.upgradeHeldRedViaCrystal) {
      G.M17Arsenal.upgradeHeldRedViaCrystal();
    } else if (G.M14 && G.M14.addRaidCash) {
      G.M14.addRaidCash(3500);
    }
    syncHud();
    return gPool.length ? G.Items.createItem(pick(gPool)) : null;
  }

  function getRunRedStats() {
    return {
      count: runRedIds.length,
      max: MAX_RUN_REDS,
      ids: runRedIds.slice(),
      converted: runRedConverted,
      crystals: (G.M17Arsenal && G.M17Arsenal.getRedCrystals) ? G.M17Arsenal.getRedCrystals() : 0
    };
  }

  // ==================== 第 4 关无限背包 & Tab 批量/赌炉炼金（Q9=A, Q23=A） ====================
  function isInfinitePack() {
    return !!(G.M14 && G.M14.getStage && G.M14.getStage() >= 4);
  }
  function isFieldAlchemyUnlocked() {
    return isInfinitePack();
  }

  function findRecipeMaterials(recipe) {
    var inv = G.game && G.game.inventory;
    if (!inv) return [];
    var out = [];
    var i, it;
    for (i = 0; i < inv.pack.length && out.length < recipe.count; i++) {
      it = inv.pack[i];
      if (!it) continue;
      if (recipe.needCat && it.category === recipe.needCat) out.push({ list: inv.pack, item: it });
      else if (recipe.needTier && it.tier === recipe.needTier && it.category !== 'trinket') out.push({ list: inv.pack, item: it });
    }
    if (!recipe.needCat) {
      for (i = 0; i < inv.combatMods.length && out.length < recipe.count; i++) {
        it = inv.combatMods[i];
        if (!it || it.fromLoadout) continue;
        if (recipe.needTier && it.tier === recipe.needTier) out.push({ list: inv.combatMods, item: it });
      }
    }
    return out;
  }

  function countAllRecipeMaterials(recipe) {
    var inv = G.game && G.game.inventory;
    if (!inv) return 0;
    var total = 0, i, it;
    for (i = 0; i < inv.pack.length; i++) {
      it = inv.pack[i];
      if (!it) continue;
      if (recipe.needCat && it.category === recipe.needCat) total++;
      else if (recipe.needTier && it.tier === recipe.needTier && it.category !== 'trinket') total++;
    }
    if (!recipe.needCat) {
      for (i = 0; i < inv.combatMods.length; i++) {
        it = inv.combatMods[i];
        if (!it || it.fromLoadout) continue;
        if (recipe.needTier && it.tier === recipe.needTier) total++;
      }
    }
    return total;
  }

  function runAlchemyRecipe(recipeId, opts) {
    if (!isFieldAlchemyUnlocked()) return { ok: false, msg: '第 4 关解锁战地炼金' };
    var recipe = null, i;
    for (i = 0; i < RECIPES.length; i++) {
      if (RECIPES[i].id === recipeId) { recipe = RECIPES[i]; break; }
    }
    if (!recipe) return { ok: false, msg: '未知炼金配方' };
    var mats = findRecipeMaterials(recipe);
    if (mats.length < recipe.count) {
      return { ok: false, msg: '材料不足（当前 ' + mats.length + '/' + recipe.count + '）' };
    }
    var removedUids = [];
    for (i = 0; i < mats.length; i++) {
      var m = mats[i];
      var idx = m.list.indexOf(m.item);
      if (idx >= 0) {
        m.list.splice(idx, 1);
        removedUids.push(m.item.uid);
      }
    }
    if (G.Stash && G.Stash.removePendingInsuranceByUids && removedUids.length) {
      G.Stash.removePendingInsuranceByUids(removedUids);
    }
    if (G.Items && G.Items.recalcStats) G.Items.recalcStats();

    var p = G.game && G.game.player;
    var outMsg = '';
    if (recipe.id === '3w1g') {
      var gm = G.Items.rollCombatMod('green');
      if (gm) { G.Items.acquireItem(gm, p); outMsg = '炼成 ' + gm.name; }
    } else if (recipe.id === '3g1r') {
      var rm = resolveRedRoll('alchemy');
      if (rm) { G.Items.acquireItem(rm, p); outMsg = '炼成 ' + rm.name; }
    } else if (recipe.id === '2v1t') {
      addBeltItem('med_stim', true);
      if (p) {
        p.hp = Math.min(p.stats.maxHp, p.hp + Math.round(p.stats.maxHp * 0.35));
        p.shield = Math.min(p.maxShield || 0, (p.shield || 0) + Math.round((p.maxShield || 0) * 0.35));
      }
      outMsg = '炼成应急针×1 并恢复 35% 血盾';
    } else if (recipe.id === 'gamble_2x') {
      var winGamble = (opts && typeof opts.forceWin === 'boolean') ? opts.forceWin : (Math.random() < 0.5);
      if (winGamble) {
        var g1 = G.Items.rollCombatMod('green');
        var g2 = (Math.random() < 0.35) ? resolveRedRoll('alchemy') : G.Items.rollCombatMod('green');
        if (g1) G.Items.acquireItem(g1, p);
        if (g2) G.Items.acquireItem(g2, p);
        outMsg = '★ 双倍赌炉大捷！产出 ' + (g1 ? g1.name : '') + ' + ' + (g2 ? g2.name : '');
      } else {
        if (G.M14 && G.M14.addRaidCash) G.M14.addRaidCash(1000, '赌炉炼渣');
        outMsg = '▼ 赌炉炸膛… 炼渣折现 ¥1,000';
      }
    }
    sfx('alchemy');
    if (dom.alchemyStatus) dom.alchemyStatus.textContent = outMsg;
    if (dom.invAlchemyStatus) dom.invAlchemyStatus.textContent = outMsg;
    renderAlchemyInto(dom.alchemyGrid);
    renderAlchemyInto(dom.invAlchemyGrid);
    if (G.Items && G.Items.renderPanel) G.Items.renderPanel();
    syncHud();
    return { ok: true, msg: outMsg };
  }

  function runAlchemyBatch(recipeId) {
    if (!isFieldAlchemyUnlocked()) return { ok: false, count: 0, msg: '第 4 关解锁战地炼金' };
    var count = 0;
    var lastMsg = '';
    while (count < 24) {
      var res = runAlchemyRecipe(recipeId);
      if (!res.ok) break;
      count++;
      lastMsg = res.msg;
    }
    var msg = count > 0 ? ('一键全仓熔铸 ×' + count + ' 完成 · 末次：' + lastMsg) : '材料不足，无法批量熔铸';
    if (dom.alchemyStatus) dom.alchemyStatus.textContent = msg;
    if (dom.invAlchemyStatus) dom.invAlchemyStatus.textContent = msg;
    return { ok: count > 0, count: count, msg: msg };
  }

  function renderAlchemyInto(container) {
    if (!container) return;
    container.textContent = '';
    if (!isFieldAlchemyUnlocked()) {
      var lockEl = document.createElement('div');
      lockEl.className = 'alchemy-locked-tip';
      lockEl.textContent = '到达第 4 关自动解封无限背包与战地炼金（支持一键全仓熔铸与双倍赌炉）';
      container.appendChild(lockEl);
      return;
    }
    for (var i = 0; i < RECIPES.length; i++) {
      var rec = RECIPES[i];
      var totalHave = countAllRecipeMaterials(rec);
      var maxRuns = Math.floor(totalHave / rec.count);
      var ready = maxRuns >= 1;

      var card = document.createElement('div');
      card.className = 'alchemy-card' + (ready ? ' is-ready' : '') + (rec.id === 'gamble_2x' ? ' is-gamble' : '');

      var t = document.createElement('div');
      t.className = 'alchemy-card-title';
      t.textContent = rec.name + ' (' + totalHave + '/' + rec.count + ')';
      var d = document.createElement('div');
      d.className = 'alchemy-card-desc';
      d.textContent = rec.desc;
      var pv = document.createElement('div');
      pv.className = 'alchemy-card-preview';
      pv.textContent = rec.preview;

      var act = document.createElement('div');
      act.className = 'alchemy-card-actions';

      var btn1 = document.createElement('button');
      btn1.type = 'button';
      btn1.className = 'alchemy-act-btn';
      btn1.disabled = !ready;
      btn1.textContent = '合成 ×1';

      var btnAll = document.createElement('button');
      btnAll.type = 'button';
      btnAll.className = 'alchemy-act-btn is-batch';
      btnAll.disabled = !ready;
      btnAll.textContent = maxRuns > 1 ? ('全部熔铸 ×' + maxRuns) : '全部熔铸';

      (function (rid, b1, ba) {
        b1.addEventListener('click', function (ev) { ev.currentTarget.blur(); runAlchemyRecipe(rid); });
        ba.addEventListener('click', function (ev) { ev.currentTarget.blur(); runAlchemyBatch(rid); });
      })(rec.id, btn1, btnAll);

      act.appendChild(btn1);
      act.appendChild(btnAll);
      card.appendChild(t);
      card.appendChild(d);
      card.appendChild(pv);
      card.appendChild(act);
      container.appendChild(card);
    }
  }

  function renderAlchemyModal() {
    renderAlchemyInto(dom.alchemyGrid);
    renderAlchemyInto(dom.invAlchemyGrid);
  }

  function openAlchemy() {
    if (!isFieldAlchemyUnlocked()) {
      say('第 4 关开启战地炼金（Tab 背包顶部页签进入）', '#ffae34', 14);
      return false;
    }
    if (G.state !== 'PLAYING' || !dom.alchemyOverlay) return false;
    st.alchemyOpen = true;
    if (dom.alchemyStatus) dom.alchemyStatus.textContent = '无限背包已激活 · 支持单次/一键全仓熔铸与双倍赌炉';
    renderAlchemyModal();
    dom.alchemyOverlay.classList.remove('hidden');
    G.setState('ALCHEMY');
    return true;
  }

  function closeAlchemy() {
    st.alchemyOpen = false;
    if (dom.alchemyOverlay) dom.alchemyOverlay.classList.add('hidden');
    if (G.state === 'ALCHEMY') G.setState('PLAYING');
    if (typeof document !== 'undefined' && document.activeElement && document.activeElement.blur) {
      document.activeElement.blur();
    }
  }

  // ==================== 撤离命运轮盘 + 超频保底 + 30s 猩红尸潮掀桌局（Q10=C定制, Q14=B, Q24=A） ====================
  function drawRouletteCanvas() {
    var ctx = _rouletteCtx;
    if (!ctx || !dom.rouletteCanvas) return;
    var r = st.roulette;
    var w = dom.rouletteCanvas.width || 112;
    var h = dom.rouletteCanvas.height || 112;
    var cx = w * 0.5, cy = h * 0.5, rad = Math.min(cx, cy) - 8;

    ctx.save();
    ctx.clearRect(0, 0, w, h);
    ctx.translate(cx, cy);
    ctx.rotate(r.angle);
    var sectors = 8;
    var step = (Math.PI * 2) / sectors;
    var loseTxt = r.overclockSafe ? '×1.0' : '×0.5';
    for (var i = 0; i < sectors; i++) {
      var isWin = (i % 2 === 0);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, rad, i * step, (i + 1) * step);
      ctx.closePath();
      ctx.fillStyle = isWin ? '#185e4c' : (r.overclockSafe ? '#2d4563' : '#5e1a28');
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.save();
      ctx.rotate(i * step + step * 0.5);
      ctx.fillStyle = isWin ? '#ffd166' : (r.overclockSafe ? '#9fe4ff' : '#ff9aa8');
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(isWin ? '×2' : loseTxt, rad * 0.62, 4);
      ctx.restore();
    }
    ctx.fillStyle = INK;
    ctx.beginPath(); ctx.arc(0, 0, 9, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffd166';
    ctx.beginPath(); ctx.arc(0, 0, 5, 0, Math.PI * 2); ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.fillStyle = '#ffd166';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx, 14); ctx.lineTo(cx - 7, 2); ctx.lineTo(cx + 7, 2);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.restore();
  }

  function refreshExtractTotalsUI() {
    if (!G.Stash || !G.Stash.computeExtractSettlement) return;
    var s = G.Stash.computeExtractSettlement();
    var fmt = (G.Items && G.Items.formatMoney) ? G.Items.formatMoney : function (n) { return '¥' + Math.round(n || 0); };
    st.extractReveal.targetVal = s.totalValuation;
    if (dom.extractTotal) dom.extractTotal.textContent = fmt(s.totalValuation);
    if (dom.extractBreakdown && st.roulette.state === 'DONE') {
      var tag = st.overtime.survived
        ? ' · 30s 尸潮掀桌保本 ×1.0'
        : (st.roulette.outcomeWin ? ' · 轮盘翻倍 ×2.0' : (st.roulette.overclockSafe ? ' · 超频轮盘保底 ×1.0' : ' · 轮盘折半 ×0.5'));
      if (dom.extractBreakdown.textContent.indexOf('轮盘') === -1 && dom.extractBreakdown.textContent.indexOf('掀桌') === -1) {
        dom.extractBreakdown.textContent += tag;
      }
    }
  }

  function openExtractRoulette(isPod) {
    var r = st.roulette;
    var ocSafe = !!(G.M14 && G.M14.getOverclockMult && G.M14.getOverclockMult() > 1.0);
    r.overclockSafe = ocSafe;
    // 若刚打完 30s 尸潮掀桌保本，直接锁定 ×1.0，不再转第二次
    if (st.overtime.survived) {
      r.state = 'DONE';
      r.mult = 1.0;
      r.outcomeWin = false;
      if (dom.rouletteBox) dom.rouletteBox.classList.remove('hidden');
      if (dom.rouletteBtn) { dom.rouletteBtn.disabled = true; dom.rouletteBtn.textContent = '30s 死守生还 · 原价 ×1.0'; }
      if (dom.rouletteResult) {
        dom.rouletteResult.textContent = '★ 血战 30 秒绝境翻盘！撤离收益保本 ×1.0 全额带出 ★';
        dom.rouletteResult.className = 'roulette-result is-win';
      }
      if (dom.overtimeBtn) dom.overtimeBtn.classList.add('hidden');
      drawRouletteCanvas();
      refreshExtractTotalsUI();
      return;
    }

    r.state = isPod ? 'DONE' : 'READY';
    r.angle = 0; r.startAngle = 0; r.targetAngle = 0; r.timer = 0;
    r.outcomeWin = false; r.mult = 1.0; r.lastTickSector = -1;
    if (dom.rouletteBox) dom.rouletteBox.classList.toggle('hidden', !!isPod);
    if (dom.overtimeBtn) dom.overtimeBtn.classList.add('hidden');
    if (dom.rouletteBtn) {
      dom.rouletteBtn.disabled = !!isPod;
      dom.rouletteBtn.textContent = ocSafe ? '超频保底轮盘 · 50% ×2 / 50% ×1.0保本' : '命运赌局 · 50% 翻倍 / 折半';
    }
    if (dom.rouletteResult) {
      dom.rouletteResult.textContent = ocSafe
        ? '超频完成特权：轮盘下限抬升至 ×1.0（保本不亏）'
        : '可选：转动一次（若抽中 ×0.5 可拒绝并死守 30s 尸潮保本）';
      dom.rouletteResult.className = 'roulette-result';
    }
    // 启动 Q24 三阶段跳数揭幕演出
    var s = (G.Stash && G.Stash.computeExtractSettlement) ? G.Stash.computeExtractSettlement() : { totalValuation: 0 };
    st.extractReveal.active = true;
    st.extractReveal.timer = 0;
    st.extractReveal.targetVal = s.totalValuation || 0;
    st.extractReveal.phase = 1;
    drawRouletteCanvas();
  }

  function finishRoulette() {
    var r = st.roulette;
    r.state = 'DONE';
    r.angle = r.targetAngle;
    r.mult = r.outcomeWin ? 2.0 : (r.overclockSafe ? 1.0 : 0.5);
    if (dom.rouletteBtn) {
      dom.rouletteBtn.disabled = true;
      dom.rouletteBtn.textContent = r.outcomeWin ? '赌局胜利 · ×2.0' : (r.overclockSafe ? '超频保底 · ×1.0' : '赌局失利 · ×0.5');
    }
    if (dom.rouletteResult) {
      if (r.outcomeWin) {
        dom.rouletteResult.textContent = '★ 命运垂青！撤离现金与估值 ×2.0 ★';
        dom.rouletteResult.className = 'roulette-result is-win';
      } else if (r.overclockSafe) {
        dom.rouletteResult.textContent = '◆ 超频保底生效！撤离收益维持 ×1.0 不扣减';
        dom.rouletteResult.className = 'roulette-result is-win';
      } else {
        dom.rouletteResult.textContent = (G.CFG && G.CFG.superhot && G.CFG.superhot.pureMode) ? '▼ 命运反噬 ×0.5 · 收益折半' : '▼ 命运反噬 ×0.5！可【接受折半】或【死守 30s 尸潮保本 ×1.0】';
        dom.rouletteResult.className = 'roulette-result is-lose';
      }
    }
    // Q10=C 定制：抽到 ×0.5 时弹出掀桌加时赛按钮（极简纯白模式隐藏加时套娃）
    if (dom.overtimeBtn) {
      var showOT = (!r.outcomeWin && !r.overclockSafe && !st.overtime.used && !(G.CFG && G.CFG.superhot && G.CFG.superhot.pureMode));
      dom.overtimeBtn.classList.toggle('hidden', !showOT);
    }
    sfx(r.outcomeWin || r.overclockSafe ? 'rouletteWin' : 'rouletteLose');
    drawRouletteCanvas();
    refreshExtractTotalsUI();
  }

  function spinRoulette(forceOutcome) {
    var r = st.roulette;
    if (r.state !== 'READY') return false;
    var win = (typeof forceOutcome === 'boolean') ? forceOutcome : (Math.random() < 0.5);
    var sectorStep = (Math.PI * 2) / 8;
    var pickSector = win ? (Math.floor(Math.random() * 4) * 2) : (Math.floor(Math.random() * 4) * 2 + 1);
    var landingOffset = -Math.PI * 0.5 - (pickSector * sectorStep + sectorStep * 0.5);
    r.outcomeWin = win;
    r.startAngle = r.angle;
    r.targetAngle = Math.PI * 2 * 5 + landingOffset;
    r.timer = 0;
    r.dur = 1.8;
    r.lastTickSector = -1;
    r.state = 'SPINNING';
    if (dom.rouletteBtn) { dom.rouletteBtn.disabled = true; dom.rouletteBtn.textContent = '轮盘飞转中…'; }
    return true;
  }

  function resolveRouletteIfSpinning() {
    if (st.roulette.state === 'SPINNING') finishRoulette();
  }

  // 启动 30 秒猩红尸潮掀桌局（Q10=C 定制：撑过=×1.0不扣一半，战死=彻底清零含已投保装备）
  function startOvertimeDefense() {
    if (st.overtime.used || st.overtime.active) return false;
    if (st.roulette.state !== 'DONE' || st.roulette.mult >= 1.0) return false;
    var p = G.game && G.game.player;
    if (!p) return false;
    st.overtime.used = true;
    st.overtime.active = true;
    st.overtime.timer = 30.0;
    st.overtime.spawnCd = 0.6;
    st.overtime.forfeitOnDeath = true;
    st.overtime.survived = false;
    if (dom.extractOverlay) dom.extractOverlay.classList.add('hidden');
    if (dom.overtimeBtn) dom.overtimeBtn.classList.add('hidden');
    if (dom.overtimeHud) dom.overtimeHud.classList.remove('hidden');
    if (G.M3) { G.M3.beacon = null; G.M3.wantedActive = false; }
    G.raidSettled = false;
    if (G.M14 && G.M14.setRunSettled) G.M14.setRunSettled(false);
    G.setState('PLAYING');
    p.shield = p.maxShield || p.shield || 0; p.shieldRegenTimer = 0;
    if (p.stats && p.hp < p.stats.maxHp * 0.4) p.hp = Math.ceil(p.stats.maxHp * 0.4);
    p.protectInvuln = Math.max(p.protectInvuln || 0, 1.5);
    var buls = G.game.bullets || [], ens = G.game.enemies || [], bi, ei;
    for (bi = buls.length - 1; bi >= 0; bi--) if (buls[bi] && !buls[bi].isPlayer && Math.hypot(buls[bi].x - p.x, buls[bi].y - p.y) <= 340) buls.splice(bi, 1);
    for (ei = 0; ei < ens.length; ei++) if (ens[ei] && !ens[ei].dead && !ens[ei].isBoss && Math.hypot(ens[ei].x - p.x, ens[ei].y - p.y) < 260) {
      var ka = Math.atan2(ens[ei].y - p.y, ens[ei].x - p.x); ens[ei].x += Math.cos(ka) * 160; ens[ei].y += Math.sin(ka) * 160;
    }
    say('⚠ 拒绝折半！死守 30 秒猩红尸潮（护盾充满 · 撑过原价带出）', '#ff3b5c', 17);
    sfx('bossAlert');
    return true;
  }

  function spawnOvertimeWave() {
    if (!G.game || !G.game.player || !G.Enemy) return;
    var p = G.game.player;
    var w = (G.CFG && G.CFG.world) || { width: 3600, height: 3600 };
    var wave = Math.min(8, Math.max(3, (G.game.wave || 1)));
    var count = 3 + Math.floor((30 - st.overtime.timer) / 12);
    for (var i = 0; i < count; i++) {
      var ex = p.x, ey = p.y, picked = false;
      for (var tries = 0; tries < 20; tries++) {
        var ang = Math.random() * Math.PI * 2, dist = 420 + Math.random() * 160;
        var tx = G.Util ? G.Util.clamp(p.x + Math.cos(ang) * dist, 120, w.width - 120) : (p.x + Math.cos(ang) * dist);
        var ty = G.Util ? G.Util.clamp(p.y + Math.sin(ang) * dist, 120, w.height - 120) : (p.y + Math.sin(ang) * dist);
        if (Math.hypot(tx - p.x, ty - p.y) >= 380) { ex = tx; ey = ty; picked = true; break; }
      }
      if (!picked) {
        var toC = Math.atan2(w.height * 0.5 - p.y, w.width * 0.5 - p.x) + (Math.random() - 0.5) * 1.0;
        ex = G.Util ? G.Util.clamp(p.x + Math.cos(toC) * 440, 120, w.width - 120) : (p.x + Math.cos(toC) * 440);
        ey = G.Util ? G.Util.clamp(p.y + Math.sin(toC) * 440, 120, w.height - 120) : (p.y + Math.sin(toC) * 440);
      }
      var en = new G.Enemy(ex, ey, (i % 3 === 0) ? 'ranged' : 'melee', wave);
      en.isCrimsonHorde = true; en._spawnGrace = 0.65; en.speed *= 1.04;
      if (G.DimCinema && G.DimCinema.isIn2DMode && G.DimCinema.isIn2DMode()) { en._in2DLane = true; en.y = G.DimCinema.st.anchorY; }
      G.game.enemies.push(en);
    }
  }

  function completeOvertimeVictory() {
    st.overtime.active = false;
    st.overtime.timer = 0;
    st.overtime.forfeitOnDeath = false;
    st.overtime.survived = true;
    st.roulette.mult = 1.0;
    st.roulette.state = 'DONE';
    if (dom.overtimeHud) dom.overtimeHud.classList.add('hidden');
    say('★ 30s 猩红尸潮生还！保住全额收益 ×1.0！', '#ffd166', 18);
    sfx('rouletteWin');
    if (G.M3 && G.M3.triggerExtraction) {
      G.M3.triggerExtraction(false);
    }
  }

  function tickUI(rawDt) {
    var dt = Math.min(0.05, rawDt || 0);
    if (st.roulette.state === 'SPINNING') {
      var r = st.roulette;
      r.timer += dt;
      var t = Math.min(1, r.timer / r.dur);
      var ease = 1 - Math.pow(1 - t, 3);
      r.angle = r.startAngle + (r.targetAngle - r.startAngle) * ease;
      var sector = Math.floor(((r.angle % (Math.PI * 2)) + Math.PI * 2) / (Math.PI * 0.25)) % 8;
      if (sector !== r.lastTickSector) { r.lastTickSector = sector; sfx('rouletteTick'); }
      drawRouletteCanvas();
      if (t >= 1) finishRoulette();
    }
    // Q24=A：三阶段结算跳数揭幕
    if (st.extractReveal.active && G.state === 'EXTRACTED') {
      st.extractReveal.timer += dt;
      var frac = Math.min(1, st.extractReveal.timer / 0.65);
      var eased = 1 - Math.pow(1 - frac, 3);
      var fmt = (G.Items && G.Items.formatMoney) ? G.Items.formatMoney : function (n) { return '¥' + Math.round(n || 0); };
      if (dom.extractTotal) dom.extractTotal.textContent = fmt(Math.round(st.extractReveal.targetVal * eased));
      if (frac >= 1) {
        st.extractReveal.active = false;
        if (dom.extractNewRunBtn) dom.extractNewRunBtn.classList.add('is-cta-glow');
      }
    }
  }

  // ==================== 主循环更新与渲染 ====================
  function update(dt) {
    var rawDt = Math.min(0.05, dt || 0);
    st.clock += rawDt;
    if (st.bfStillnessTimer > 0) st.bfStillnessTimer = Math.max(0, st.bfStillnessTimer - rawDt);

    if (G.M17Arsenal && G.M17Arsenal.update) G.M17Arsenal.update(rawDt);
    trySweepPickup(rawDt);

    var p = G.game && G.game.player;
    var i, dr, bf;

    // 30s 猩红尸潮加时赛倒计时
    if (st.overtime.active && G.state === 'PLAYING') {
      st.overtime.timer = Math.max(0, st.overtime.timer - rawDt);
      st.overtime.spawnCd -= rawDt;
      if (st.overtime.spawnCd <= 0) {
        st.overtime.spawnCd = 2.6;
        spawnOvertimeWave();
      }
      if (dom.overtimeTimer) dom.overtimeTimer.textContent = st.overtime.timer.toFixed(1) + 's';
      if (st.overtime.timer <= 0 && p && p.hp > 0) {
        completeOvertimeVictory();
        return;
      }
    }

    // 地面应急针拾取（不自动吸尘：只有非常贴身或按下/长按 E，为保持与原设计一致此处半径收紧至贴身触碰并提示）
    for (i = 0; i < dropPool.length; i++) {
      dr = dropPool[i];
      if (!dr.active) continue;
      dr.life -= rawDt;
      dr.bob += rawDt * 4.2;
      if (dr.life <= 0) { dr.active = false; continue; }
      if (p && Math.hypot(dr.x - p.x, dr.y - p.y) <= (p.radius || 16) + 22) {
        if (addBeltItem('med_stim', false)) {
          dr.active = false;
          say('+1 战场应急针 [4]', '#6ef7c8', 13);
          sfx('pickup');
        }
      }
    }

    for (i = 0; i < bfPool.length; i++) {
      bf = bfPool[i];
      if (!bf.active) continue;
      bf.timer -= rawDt;
      if (bf.timer <= 0) bf.active = false;
    }
    syncHud();
  }

  function drawWorld(ctx) {
    if (!ctx) return;
    if (G.M17Arsenal && G.M17Arsenal.draw) G.M17Arsenal.draw(ctx);

    var cine = G.DimCinema;
    var i, dr, bf, pt;

    for (i = 0; i < dropPool.length; i++) {
      dr = dropPool[i];
      if (!dr.active) continue;
      pt = (cine && cine.worldToVisual) ? cine.worldToVisual(dr.x, dr.y, 4 + Math.sin(dr.bob) * 4) : dr;
      ctx.save();
      ctx.translate(pt.x, pt.y);
      ctx.fillStyle = INK;
      ctx.strokeStyle = '#6ef7c8';
      ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.rect(-10, -10, 20, 20); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#6ef7c8';
      ctx.fillRect(-6, -2, 12, 4);
      ctx.fillRect(-2, -6, 4, 12);
      ctx.restore();
    }

    // Q17=B：黑闪 260px 空间裂缝撕裂渲染
    for (i = 0; i < bfPool.length; i++) {
      bf = bfPool[i];
      if (!bf.active) continue;
      pt = (cine && cine.worldToVisual) ? cine.worldToVisual(bf.x, bf.y, 12) : bf;
      if (G.M17Visuals && G.M17Visuals.drawBlackFlashRift) {
        G.M17Visuals.drawBlackFlashRift(ctx, pt.x, pt.y, bf.rot, bf.timer / Math.max(0.01, bf.maxTimer), bf.label);
      } else {
        var bfFrac = bf.timer / Math.max(0.01, bf.maxTimer);
        ctx.save();
        ctx.globalAlpha = Math.min(1, bfFrac * 1.4);
        ctx.translate(pt.x, pt.y);
        ctx.rotate(bf.rot);
        var halfLen = 130 * Math.min(1, (1 - bfFrac) * 4.5 + 0.35);
        ctx.fillStyle = INK;
        ctx.strokeStyle = '#ff2a4b';
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.moveTo(-halfLen, 0);
        ctx.lineTo(-halfLen * 0.4, -12 * bfFrac);
        ctx.lineTo(0, -18 * bfFrac);
        ctx.lineTo(halfLen * 0.45, -10 * bfFrac);
        ctx.lineTo(halfLen, 0);
        ctx.lineTo(halfLen * 0.4, 11 * bfFrac);
        ctx.lineTo(0, 17 * bfFrac);
        ctx.lineTo(-halfLen * 0.45, 9 * bfFrac);
        ctx.closePath();
        ctx.fill(); ctx.stroke();
        ctx.rotate(-bf.rot);
        ctx.font = '900 18px sans-serif'; ctx.textAlign = 'center';
        ctx.strokeStyle = INK; ctx.lineWidth = 4.5;
        ctx.strokeText(bf.label, 0, -26);
        ctx.fillStyle = '#ff2a4b';
        ctx.fillText(bf.label, 0, -26);
        ctx.restore();
      }
    }
  }

  function syncHud() {
    if (!dom.beltHud) return;
    var slotEl = dom.beltSlots[0];
    if (slotEl) {
      var entry = belt[0];
      if (entry && entry.count > 0) {
        slotEl.className = 'belt-slot is-filled tier-white';
        slotEl.textContent = '[4] 应急针 ×' + entry.count;
        slotEl.title = STIM_DEF.name + '：' + STIM_DEF.desc;
      } else {
        slotEl.className = 'belt-slot';
        slotEl.textContent = '[4] 应急针 ×0';
        slotEl.title = '应急针已耗尽';
      }
    }
    if (dom.redCapBadge) {
      var cr = (G.M17Arsenal && G.M17Arsenal.getRedCrystals) ? G.M17Arsenal.getRedCrystals() : 0;
      var stg = (G.M14 && G.M14.getStage) ? G.M14.getStage() : 1;
      dom.redCapBadge.textContent = (stg < 3 ? ('本关红装 ' + stageRedDrops + '/' + PRE_S3_STAGE_RED_CAP) : ('红装 ' + runRedIds.length + '/' + MAX_RUN_REDS)) + (cr > 0 ? (' · 红晶×' + cr) : '');
      dom.redCapBadge.classList.toggle('is-capped', isStageRedCapped() || runRedIds.length >= MAX_RUN_REDS);
    }
    if (dom.alchemyBtn) dom.alchemyBtn.classList.toggle('hidden', !isFieldAlchemyUnlocked());
    if (dom.buffBar) {
      var parts = [];
      if (G.DimWar && G.DimWar.getSurgeTimer && G.DimWar.getSurgeTimer() > 0) {
        parts.push('破势 ' + G.DimWar.getSurgeTimer().toFixed(1) + 's');
      }
      if (G.M17Arsenal && G.M17Arsenal.isPlayerInvuln && G.M17Arsenal.isPlayerInvuln()) {
        parts.push('相位无敌');
      }
      if (st.overtime.active) {
        parts.push('猩红加时 ' + st.overtime.timer.toFixed(1) + 's');
      }
      dom.buffBar.textContent = parts.join(' · ');
      dom.buffBar.classList.toggle('hidden', parts.length === 0);
    }
  }

  function reset() {
    var initStims = 1;
    if (G.M17Arsenal && G.M17Arsenal.getBonusStimCount) initStims += G.M17Arsenal.getBonusStimCount();
    if (G.Stash && G.Stash._preloadedStimPaid) {
      initStims += 1;
      G.Stash._preloadedStimPaid = false;
    }
    belt[0] = { id: 'med_stim', count: Math.min(MAX_STIM_STACK, initStims) };
    runRedIds.length = 0;
    runRedConverted = 0;
    stageRedDrops = 0;
    st.critStreak = 0;
    st.bfStillnessTimer = 0;
    st.alchemyOpen = false;
    st.pickupHeld = false;
    st.pickupHoldTime = 0;
    st.pickupSweepCd = 0;
    st.roulette.state = 'IDLE'; st.roulette.mult = 1.0; st.roulette.angle = 0; st.roulette.timer = 0; st.roulette.overclockSafe = false;
    st.overtime.active = false; st.overtime.timer = 0; st.overtime.spawnCd = 0; st.overtime.forfeitOnDeath = false; st.overtime.survived = false; st.overtime.used = false;
    st.extractReveal.active = false; st.extractReveal.timer = 0;
    clearPools();
    if (G.M17Arsenal && G.M17Arsenal.resetRun) G.M17Arsenal.resetRun();
    if (dom.alchemyOverlay) dom.alchemyOverlay.classList.add('hidden');
    if (dom.rouletteBox) dom.rouletteBox.classList.add('hidden');
    if (dom.overtimeBtn) dom.overtimeBtn.classList.add('hidden');
    if (dom.overtimeHud) dom.overtimeHud.classList.add('hidden');
    syncHud();
  }

  function resetRouletteForContinue() {
    st.roulette.state = 'IDLE'; st.roulette.mult = 1.0; st.roulette.timer = 0; st.roulette.overclockSafe = false;
    st.extractReveal.active = false; st.extractReveal.timer = 0;
    if (dom.rouletteBox) dom.rouletteBox.classList.add('hidden');
    if (dom.overtimeBtn) dom.overtimeBtn.classList.add('hidden');
  }

  function onStageEnter(stageNum) {
    stageRedDrops = 0;
    clearGroundDrops();
    if (stageNum >= 4) say('STAGE ' + stageNum + ' · 无限背包与 Tab 战地炼金已解封！', '#ffd166', 17);
    syncHud();
  }

  function init() {
    cacheDom();
    if (!st.bound) {
      st.bound = true;
      if (dom.beltSlots[0]) dom.beltSlots[0].addEventListener('click', function () { dom.beltSlots[0].blur(); useBeltSlot(0); });
      if (dom.alchemyBtn) dom.alchemyBtn.addEventListener('click', function () { dom.alchemyBtn.blur(); openAlchemy(); });
      if (dom.alchemyClose) dom.alchemyClose.addEventListener('click', function () { dom.alchemyClose.blur(); closeAlchemy(); });
      if (dom.rouletteBtn) dom.rouletteBtn.addEventListener('click', function () { dom.rouletteBtn.blur(); spinRoulette(); });
      if (dom.overtimeBtn) dom.overtimeBtn.addEventListener('click', function () { dom.overtimeBtn.blur(); startOvertimeDefense(); });
    }
    syncHud();
  }

  G.M15 = {
    ITEM_DEFS: ITEM_DEFS,
    ITEM_IDS: ITEM_IDS,
    RECIPES: RECIPES,
    init: init,
    reset: reset,
    onStageEnter: onStageEnter,
    update: update,
    tickUI: tickUI,
    drawWorld: drawWorld,
    syncHud: syncHud,
    getPoolStats: getPoolStats,
    getBelt: function () { return belt; },
    addBeltItem: addBeltItem,
    useBeltSlot: useBeltSlot,
    spawnBeltDrop: spawnBeltDrop,
    setPickupKeyHeld: setPickupKeyHeld,
    isPlayerPhaseCloaked: function () { return !!(G.M17Arsenal && G.M17Arsenal.isPlayerInvuln && G.M17Arsenal.isPlayerInvuln()); },
    modifyIncomingDamage: function (dmg, isBullet) {
      var out = dmg;
      var p = G.game && G.game.player;
      if (isBullet && G.M17Arsenal && G.M17Arsenal.getBulletDamageTakenMult) {
        out *= G.M17Arsenal.getBulletDamageTakenMult(p);
      }
      return out;
    },
    getMoveMult: function () { return (G.M17Arsenal && G.M17Arsenal.getMoveSpeedMult) ? G.M17Arsenal.getMoveSpeedMult() : 1.0; },
    getFireRateMult: function () {
      var sur = (G.DimWar && G.DimWar.getSurgeFireRateMult) ? G.DimWar.getSurgeFireRateMult() : 1.0;
      return sur;
    },
    isNoFireSlow: function () {
      var p = G.game && G.game.player;
      return !!(p && p.stats && p.stats.noFireMoveSlow);
    },
    getDamageMult: function () { return 1.0; },
    getCritMultBonus: function () {
      return 1.0 + ((G.M17Arsenal && G.M17Arsenal.getBlackFlashMultBonus) ? G.M17Arsenal.getBlackFlashMultBonus() : 0);
    },
    getDimCounterBonus: function () { return (G.M17Arsenal && G.M17Arsenal.getDimCounterBonus) ? G.M17Arsenal.getDimCounterBonus() : 0; },
    consumeCrimsonGrazeBonus: function () { return (G.M17Arsenal && G.M17Arsenal.getParryDmgMult) ? G.M17Arsenal.getParryDmgMult() : 1.0; },
    getEnemyTimeScale: function (e) {
      if (!e || !G.M17Arsenal || !G.M17Arsenal.getEnemyTimeScaleAt) return 1.0;
      return G.M17Arsenal.getEnemyTimeScaleAt(e.x, e.y);
    },
    getEnemyBulletTimeScale: function (b) {
      if (!b || !G.M17Arsenal || !G.M17Arsenal.getEnemyTimeScaleAt) return 1.0;
      return G.M17Arsenal.getEnemyTimeScaleAt(b.x, b.y);
    },
    getDecoyTarget: function () { return (G.M17Arsenal && G.M17Arsenal.getHoloDecoy) ? G.M17Arsenal.getHoloDecoy() : null; },
    onPlayerHitEnemy: onPlayerHitEnemy,
    triggerBlackFlash: triggerBlackFlash,
    getBlackFlashCount: function () { return st.blackFlashCount; },
    canDropNewRed: canDropNewRed,
    isStageRedCapped: isStageRedCapped,
    getStageRedCap: getStageRedCap,
    getStageRedDrops: function () { return stageRedDrops; },
    recordStageRedDrop: recordStageRedDrop,
    clearGroundDrops: clearGroundDrops,
    resetRouletteForContinue: resetRouletteForContinue,
    resolveRedRoll: resolveRedRoll,
    getRunRedStats: getRunRedStats,
    isInfinitePack: isInfinitePack,
    isFieldAlchemyUnlocked: isFieldAlchemyUnlocked,
    openAlchemy: openAlchemy,
    closeAlchemy: closeAlchemy,
    runAlchemyRecipe: runAlchemyRecipe,
    runAlchemyBatch: runAlchemyBatch,
    renderAlchemyModal: renderAlchemyModal,
    isAlchemyOpen: function () { return !!st.alchemyOpen; },
    openExtractRoulette: openExtractRoulette,
    spinRoulette: spinRoulette,
    resolveRouletteIfSpinning: resolveRouletteIfSpinning,
    startOvertimeDefense: startOvertimeDefense,
    isOvertimeActive: function () { return !!st.overtime.active; },
    isOvertimeForfeit: function () { return !!(st.overtime.active && st.overtime.forfeitOnDeath); },
    getOvertimeState: function () { return st.overtime; },
    getRouletteState: function () { return st.roulette; },
    getRouletteMult: function () { return st.roulette.state === 'DONE' ? st.roulette.mult : 1.0; }
  };
})(window.G || (window.G = {}));
