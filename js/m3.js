(function () {
  var G = (window.G = window.G || {});
  var U = G.Util;

  var TIER_NAME = { white: '白', green: '绿', red: '红', purple: '紫' };
  var TIER_COLOR = { white: '#f2f6ff', green: '#4dff88', red: '#ff4d5e', purple: '#c46bff' };

  var M3 = (G.M3 = {
    furnace: null,
    raiders: [],
    pendingAirdrops: [],
    cores: [],
    beacon: null,
    nextBeaconWave: 3,
    wantedActive: false,
    wantedTriggeredThisRound: false,
    beaconReachedHalf: false,
    beaconResetFromHalf: false,
    beaconAmbushTriggered: false,
    wasInBeacon: false,
    activeCore: null,
    deepDiveCount: 0
  });

  var furnaceSel = [];
  var furnaceLockedTier = null;
  var coreUidSeq = 1;

  // 缓存 M3 DOM 引用
  var dom = {
    wantedBanner: document.getElementById('wanted-banner'),
    furnaceOverlay: document.getElementById('furnace-overlay'),
    furnaceStatus: document.getElementById('furnace-status'),
    furnaceSlots: document.getElementById('furnace-slots'),
    furnacePreview: document.getElementById('furnace-preview'),
    furnaceList: document.getElementById('furnace-list'),
    furnaceConfirm: document.getElementById('furnace-confirm'),
    furnaceClose: document.getElementById('furnace-close'),
    coreOverlay: document.getElementById('core-overlay'),
    coreTitle: document.getElementById('core-title'),
    coreLoad: document.getElementById('core-load'),
    coreChoices: document.getElementById('core-choices'),
    coreNotice: document.getElementById('core-notice'),
    coreClose: document.getElementById('core-close'),
    extractOverlay: document.getElementById('extract-overlay'),
    extractTag: document.querySelector('#extract-overlay .extract-tag'),
    extractTotal: document.getElementById('extract-total'),
    extractBreakdown: document.getElementById('extract-breakdown'),
    extractCombat: document.getElementById('extract-combat'),
    extractTrinkets: document.getElementById('extract-trinkets'),
    extractPack: document.getElementById('extract-pack'),
    extractContinue: document.getElementById('extract-continue-btn'),
    extractNewRun: document.getElementById('extract-newrun-btn')
  };

  function CFG() {
    return G.CFG.m3;
  }

  function pickFrom(list) {
    return list[Math.floor(Math.random() * list.length)];
  }

  function clampRange(v, inset, size) {
    return U.clamp(v, inset, size - inset);
  }

  function formatMoney(n) {
    return G.Items && G.Items.formatMoney
      ? G.Items.formatMoney(n)
      : '¥' + Math.round(n || 0).toLocaleString('en-US');
  }

  function sayAt(x, y, text, color, size) {
    if (G.game) G.game.spawnText(x, y, text, color, size || 15);
  }

  function sayPlayer(text, color, size) {
    if (!G.game) return;
    if (G.game.spawnPlayerText) G.game.spawnPlayerText(text, color, size || 15);
    else if (G.game.player) G.game.spawnText(G.game.player.x, G.game.player.y - 56, text, color, size || 15);
  }

  // ==================== 统一敌对目标接口 ====================
  G.getAllHostiles = function () {
    var out = [];
    var enemies = G.game ? G.game.enemies : null;
    if (enemies) {
      for (var i = 0; i < enemies.length; i++) {
        if (!enemies[i].dead) out.push(enemies[i]);
      }
    }
    var raiders = M3.raiders;
    for (var j = 0; j < raiders.length; j++) {
      if (!raiders[j].dead) out.push(raiders[j]);
    }
    return out;
  };

  // ==================== 准星软吸附（Bullet Magnetism） ====================
  M3.findMagnetTarget = function (wx, wy) {
    var aimCfg = G.CFG.aim;
    var list = G.getAllHostiles();
    var best = null;
    var bestScore = Infinity;

    for (var i = 0; i < list.length; i++) {
      var t = list[i];
      if (!t || t.dead) continue;
      var d = U.dist(wx, wy, t.x, t.y);
      if (d > aimCfg.magnetRadius) continue;
      var bonus = (t.isRaider || t.isBoss)
        ? aimCfg.raiderPriorityBonus
        : t.isElite
          ? aimCfg.elitePriorityBonus
          : 0;
      var score = d - bonus;
      if (score < bestScore) {
        bestScore = score;
        best = t;
      }
    }
    return best;
  };

  M3.getMagnetFireAngle = function (player, wx, wy) {
    var base = Number.isFinite(player.aimAngle) ? player.aimAngle : 0;
    var target = M3.findMagnetTarget(wx, wy);
    G.game.magnetTarget = target;
    if (!target) return base;

    var dx = target.x - player.x;
    var dy = target.y - player.y;
    if (Math.hypot(dx, dy) < 0.001) return base;

    var desired = Math.atan2(dy, dx);
    var diff = desired - base;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;

    var maxDef = G.CFG.aim.maxDeflectRad;
    diff = U.clamp(diff, -maxDef, maxDef);
    var next = base + diff;
    return Number.isFinite(next) ? next : base;
  };

  // ==================== 5:1 有损熔炉 ====================
  function spawnFurnace() {
    if (G.CFG && G.CFG.superhot && G.CFG.superhot.pureMode) {
      M3.furnace = null;
      return;
    }
    var fCfg = CFG().furnace;
    var w = G.CFG.world;
    var cx = w.width * 0.5;
    var cy = w.height * 0.5;
    var ang = Math.random() * Math.PI * 2;
    var dist = U.rand(fCfg.minDist, fCfg.maxDist);
    M3.furnace = {
      x: clampRange(cx + Math.cos(ang) * dist, fCfg.inset, w.width),
      y: clampRange(cy + Math.sin(ang) * dist, fCfg.inset, w.height),
      radius: fCfg.radius
    };
  }

  M3.isNearFurnace = function () {
    var p = G.game && G.game.player;
    var f = M3.furnace;
    if (!p || !f) return false;
    var in2D = !!(G.DimCinema && G.DimCinema.isIn2DMode && G.DimCinema.isIn2DMode());
    if (in2D) {
      if (G.DimCinema.isPointIn2DLane && !G.DimCinema.isPointIn2DLane(f.y)) return false;
      return Math.abs(p.x - f.x) <= CFG().furnace.interactRadius;
    }
    return U.dist(p.x, p.y, f.x, f.y) <= CFG().furnace.interactRadius;
  };

  function collectFurnaceCandidates() {
    var inv = G.game.inventory;
    var out = [];
    var lists = [
      { list: inv.combatMods, src: '战备' },
      { list: inv.pack, src: '物资包' }
    ];
    for (var li = 0; li < lists.length; li++) {
      var arr = lists[li].list;
      var src = lists[li].src;
      for (var i = 0; i < arr.length; i++) {
        var it = arr[i];
        if (it.tier === 'white' || it.tier === 'green') {
          out.push({ item: it, src: src });
        }
      }
    }
    return out;
  }

  function renderFurnacePanel() {
    if (!dom.furnaceList) return;
    var cost = CFG().furnace.cost;
    var candidates = collectFurnaceCandidates();

    // 清理失效选择并按当前可献祭叠层数裁剪
    var tierByUid = {};
    var maxByUid = {};
    for (var c = 0; c < candidates.length; c++) {
      var candIt = candidates[c].item;
      tierByUid[candIt.uid] = candIt.tier;
      maxByUid[candIt.uid] = candIt.category === 'mod' ? Math.max(1, Math.floor(candIt.stacks || 1)) : 1;
    }
    var usedByUid = {};
    var nextSel = [];
    for (var fs = 0; fs < furnaceSel.length; fs++) {
      var fUid = furnaceSel[fs];
      if (!tierByUid[fUid]) continue;
      var uCnt = usedByUid[fUid] || 0;
      if (uCnt < maxByUid[fUid] && nextSel.length < cost) {
        usedByUid[fUid] = uCnt + 1;
        nextSel.push(fUid);
      }
    }
    furnaceSel = nextSel;
    if (furnaceSel.length === 0) furnaceLockedTier = null;
    else furnaceLockedTier = tierByUid[furnaceSel[0]];

    dom.furnaceStatus.textContent = '已选 ' + furnaceSel.length + ' / ' + cost;
    if (furnaceLockedTier === 'white') {
      dom.furnacePreview.textContent = '产出：1 件随机【绿色】战斗模组（已锁定白色）';
      dom.furnacePreview.style.color = TIER_COLOR.green;
    } else if (furnaceLockedTier === 'green') {
      dom.furnacePreview.textContent = '产出：1 件随机【红色】战斗模组（已锁定绿色）';
      dom.furnacePreview.style.color = TIER_COLOR.red;
    } else {
      dom.furnacePreview.textContent = '5 白 → 1 随机绿模组  ·  5 绿 → 1 随机红模组';
      dom.furnacePreview.style.color = '#ffd45a';
    }

    if (dom.furnaceSlots) {
      var slotNodes = dom.furnaceSlots.children;
      for (var sl = 0; sl < slotNodes.length; sl++) {
        var lit = sl < furnaceSel.length;
        slotNodes[sl].className = 'furnace-slot' + (lit ? ' is-lit' + (furnaceLockedTier ? ' tier-' + furnaceLockedTier : '') : '');
      }
      dom.furnaceSlots.classList.toggle('is-full', furnaceSel.length === cost);
    }

    dom.furnaceConfirm.disabled = furnaceSel.length !== cost;
    dom.furnaceList.textContent = '';

    if (!candidates.length) {
      var empty = document.createElement('div');
      empty.className = 'inv-empty';
      empty.textContent = '战备槽与物资包中没有可用于熔炼的白色或绿色物品';
      dom.furnaceList.appendChild(empty);
      return;
    }

    candidates.forEach(function (entry) {
      var it = entry.item;
      var maxSt = maxByUid[it.uid] || 1;
      var selCnt = usedByUid[it.uid] || 0;
      var isSelected = selCnt > 0;
      var lockedOut = !!furnaceLockedTier && furnaceLockedTier !== it.tier;
      var fullOut = !isSelected && furnaceSel.length >= cost;
      var disabled = lockedOut || fullOut;

      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'furnace-item' + (isSelected ? ' selected' : '') + (lockedOut ? ' locked-out' : '');
      btn.disabled = disabled;

      var top = document.createElement('div');
      top.className = 'furnace-item-top';
      var nameSpan = document.createElement('span');
      nameSpan.style.color = TIER_COLOR[it.tier];
      var selTag = selCnt > 0 ? (maxSt > 1 ? '✓×' + selCnt + ' ' : '✓ ') : '';
      var stackTag = maxSt > 1 ? ' ×' + maxSt : '';
      nameSpan.textContent = selTag + it.name + stackTag + ' [' + TIER_NAME[it.tier] + ']';
      var srcSpan = document.createElement('span');
      srcSpan.className = 'furnace-src';
      srcSpan.textContent = entry.src;
      top.appendChild(nameSpan);
      top.appendChild(srcSpan);

      var desc = document.createElement('div');
      desc.className = 'furnace-item-desc';
      desc.textContent = it.desc + (maxSt > 1 ? '（点击叠加献祭层数）' : '');

      btn.appendChild(top);
      btn.appendChild(desc);

      btn.addEventListener('click', function (ev) {
        ev.currentTarget.blur();
        if (btn.disabled) return;
        if (!furnaceLockedTier) furnaceLockedTier = it.tier;
        if (furnaceLockedTier !== it.tier) return;
        var curCnt = 0;
        for (var k = 0; k < furnaceSel.length; k++) {
          if (furnaceSel[k] === it.uid) curCnt++;
        }
        var canAdd = curCnt < maxSt && furnaceSel.length < cost;
        if (canAdd) {
          furnaceSel.push(it.uid);
        } else {
          furnaceSel = furnaceSel.filter(function (u) { return u !== it.uid; });
          if (furnaceSel.length === 0) furnaceLockedTier = null;
        }
        renderFurnacePanel();
      });

      dom.furnaceList.appendChild(btn);
    });
  }

  function confirmFurnace() {
    var cost = CFG().furnace.cost;
    if (furnaceSel.length !== cost || !furnaceLockedTier) return;

    var candidates = collectFurnaceCandidates();
    var tierByUid = {};
    for (var i = 0; i < candidates.length; i++) tierByUid[candidates[i].item.uid] = candidates[i].item.tier;

    for (var j = 0; j < furnaceSel.length; j++) {
      if (tierByUid[furnaceSel[j]] !== furnaceLockedTier) {
        renderFurnacePanel();
        return;
      }
    }

    var inputTier = furnaceLockedTier;
    var outTier = inputTier === 'white' ? 'green' : 'red';
    var invObj = G.game.inventory;
    for (var fi = 0; fi < furnaceSel.length; fi++) {
      var targetUid = furnaceSel[fi];
      var foundItem = null;
      var foundList = null;
      var searchLists = [invObj.combatMods, invObj.pack];
      for (var li = 0; li < searchLists.length && !foundItem; li++) {
        var arr = searchLists[li];
        for (var ai = 0; ai < arr.length; ai++) {
          if (arr[ai].uid === targetUid) {
            foundItem = arr[ai];
            foundList = arr;
            break;
          }
        }
      }
      if (foundItem && foundList) {
        if (G.Items.consumeOneModStack) {
          G.Items.consumeOneModStack(foundItem, foundList);
        } else {
          G.Items.removeItemsByUids([targetUid]);
          if (G.Stash && G.Stash.removePendingInsuranceByUids) G.Stash.removePendingInsuranceByUids([targetUid]);
        }
      }
    }
    G.Items.recalcStats();
    if (G.SFX) G.SFX.play('forge');

    var outItem = G.Items.rollCombatMod(outTier);
    var res = G.Items.acquireItem(outItem, G.game.player ? { x: G.game.player.x, y: G.game.player.y } : { x: M3.furnace.x, y: M3.furnace.y });
    if (outTier === 'red' && res.mode !== 'dropped' && G.SFX) {
      G.SFX.play('redDrop');
    }

    var outName = G.Items.getItemDisplayName ? G.Items.getItemDisplayName(outItem) : outItem.name;
    G.game.spawnParticles(M3.furnace.x, M3.furnace.y, TIER_COLOR[outTier], 22, 280);
    sayAt(M3.furnace.x, M3.furnace.y - 36, '熔炼获得：' + outName, TIER_COLOR[outTier], 16);

    furnaceSel = [];
    furnaceLockedTier = null;
    M3.closeFurnace();
  }

  M3.openFurnace = function () {
    if (G.state !== 'PLAYING' || !M3.isNearFurnace()) return false;
    furnaceSel = [];
    furnaceLockedTier = null;
    renderFurnacePanel();
    dom.furnaceOverlay.classList.remove('hidden');
    G.setState('FURNACE');
    return true;
  };

  M3.closeFurnace = function () {
    dom.furnaceOverlay.classList.add('hidden');
    furnaceSel = [];
    furnaceLockedTier = null;
    if (G.state === 'FURNACE') G.setState('PLAYING');
  };

  M3.toggleFurnace = function () {
    if (G.CFG && G.CFG.superhot && G.CFG.superhot.pureMode) return;
    if (G.state === 'PLAYING' && M3.isNearFurnace()) {
      M3.openFurnace();
    } else if (G.state === 'FURNACE') {
      M3.closeFurnace();
    } else if (G.state === 'ALCHEMY' && G.M15 && G.M15.closeAlchemy) {
      G.M15.closeAlchemy();
    }
  };

  // ==================== AI 掠夺者 ====================
  function seedRaiderLoot(wave) {
    var inv = { combatMods: [], pack: [] };
    if (G.Items && G.Items.rollFromDropTable) {
      var loot = G.Items.rollFromDropTable('raider', { wave: wave || 1 });
      if (loot) inv.pack.push(loot);
    }
    return inv;
  }

  function Raider(x, y, wave, isReinforcement) {
    var c = CFG().raider;
    var uid = G.nextHostileUid();
    this.uid = uid;
    this.id = uid;
    this.isRaider = true;
    this.isElite = false;
    this.dead = false;
    this.isReinforcement = !!isReinforcement;

    var dCfg = G.getDifficultyCfg ? G.getDifficultyCfg() : { enemyHpMult: 1, enemyDmgMult: 1 };
    var expMult = Math.pow(c.expBase || 1.38, Math.max(0, wave - 1));
    var scale = isReinforcement ? 1.2 : 1.0;
    this.x = x;
    this.y = y;
    this.radius = c.radius;
    this.maxHp = Math.round(c.baseHp * expMult * scale * (dCfg.enemyHpMult || 1));
    this.hp = this.maxHp;
    this.maxShield = Math.round(c.baseShield * expMult * scale * (dCfg.enemyHpMult || 1));
    this.shield = this.maxShield;
    this.bulletDamage = Math.round(c.bulletDamage * (dCfg.enemyDmgMult || 1));
    this.shieldRegenTimer = 0;

    this.speed = c.speed;
    this.aimAngle = 0;
    this.kbX = 0;
    this.kbY = 0;
    this.hitFlash = 0;
    this.knockbackResist = 0.35;

    this.inventory = seedRaiderLoot(wave, isReinforcement);
    this.state = isReinforcement && M3.wantedActive ? 'HUNT_EXTRACTION' : 'LOOT';
    this.targetChest = null;
    this.targetDrop = null;
    this.chestLootTimer = 0;
    this.patrolTarget = null;
    this.aggroTimer = 0;
    this.slowTimer = 0;
    this.slowMult = 1;

    this.strafeDir = Math.random() < 0.5 ? 1 : -1;
    this.strafeTimer = U.rand(1.2, 2.4);

    this.fireTimer = U.rand(0.9, c.fireCooldownMin);
    this.telegraphTimer = 0;
    this.telegraphAngle = 0;
    this.burstLeft = 0;
    this.burstTimer = 0;
    this.burstAngle = 0;

    this.dashTimer = 0;
    this.dashCooldown = U.rand(1.0, 2.0);
    this.dashDirX = 1;
    this.dashDirY = 0;

    // M5.2 dt 驱动动画状态
    this.animTime = 0;
    this.walkPhase = Math.random() * Math.PI * 2;
    this.moveBlend = 0;
    this.squashX = 1;
    this.squashY = 1;
    this.recoilOffset = 0;
  }

  Raider.prototype.takeDamage = function (amount, kbAngle, bullet, isRicochet, isProc) {
    if (this.dead) return;
    var c = CFG().raider;
    this.aggroTimer = 6.0;
    this.shieldRegenTimer = c.shieldRegenDelay;
    this.hitFlash = G.CFG.feel.hitFlashTime;
    this.squashX = 1.24;
    this.squashY = 0.78;

    var prevShield = this.shield;
    var absorbed = Math.min(prevShield, amount);
    this.shield = Math.max(0, prevShield - absorbed);
    var overflow = amount - absorbed;
    if (overflow > 0) this.hp = Math.max(0, this.hp - overflow);

    if (Number.isFinite(kbAngle)) {
      var force = G.CFG.feel.knockbackForce * (1 - this.knockbackResist);
      this.kbX += Math.cos(kbAngle) * force;
      this.kbY += Math.sin(kbAngle) * force;
    }

    var shieldOnly = absorbed > 0 && overflow <= 0;
    var isCrit = !!(bullet && bullet.isCrit && !isProc);
    G.game.spawnParticles(
      this.x,
      this.y,
      isCrit ? '#ffd45a' : (shieldOnly ? '#38b6ff' : '#ffffff'),
      isCrit ? 7 : 5,
      isCrit ? 220 : 175
    );
    if (G.Models && G.Models.spawnHitVfx) {
      G.Models.spawnHitVfx(this, kbAngle, isCrit, shieldOnly, bullet);
    }
    sayAt(
      this.x + U.rand(-8, 8),
      this.y - this.radius - (isCrit ? 10 : 6),
      String(Math.round(amount)) + (isCrit ? '!' : ''),
      isCrit ? '#ffd45a' : (overflow <= 0 ? '#6bf3ff' : isRicochet ? '#6ef7c8' : '#ffe875'),
      isCrit ? 22 : (isRicochet ? 16 : 14)
    );

    if (!isProc) {
      if (isCrit && G.game.addDirectionalShake && Number.isFinite(kbAngle)) {
        G.game.addDirectionalShake(Math.cos(kbAngle), Math.sin(kbAngle), 4.2, 0.09);
      }
      if (G.SFX) G.SFX.play(isCrit ? 'crit' : 'hit');
      G.emit('onHit', { bullet: bullet, enemy: this, damage: amount, isRicochet: !!isRicochet, isProc: false });
    }

    if (this.hp <= 0) {
      this.dead = true;
      G.game.kills += 1;
      G.game.addShake(G.CFG.feel.shakeKill + 2.5);
      G.game.spawnParticles(this.x, this.y, '#ff5a36', 18, 280);
      G.game.spawnParticles(this.x, this.y, '#ffd45a', 10, 200);
      spawnChoiceCoreFromRaider(this);
      if (G.ContractsPod && G.ContractsPod.onEnemyKilled) G.ContractsPod.onEnemyKilled(this);
      if (G.Protocols && G.Protocols.onEliteKilled) G.Protocols.onEliteKilled(this);
      if (G.SynergyCombo && G.SynergyCombo.onEnemyKilled) G.SynergyCombo.onEnemyKilled(this, bullet, !!isProc);
      if (G.Models && G.Models.spawnKillDecal) G.Models.spawnKillDecal(this);
      G.emit('onKill', { enemy: this, bullet: bullet, player: G.game.player, isProc: !!isProc });
    } else {
      G.game.addShake(G.CFG.feel.shakeHit);
    }
  };

  Raider.prototype.pickLootTarget = function () {
    var bestChest = null;
    var bestChestD = Infinity;
    var chests = G.game.chests;
    for (var i = 0; i < chests.length; i++) {
      var d = U.dist(this.x, this.y, chests[i].x, chests[i].y);
      if (d < bestChestD) {
        bestChestD = d;
        bestChest = chests[i];
      }
    }

    var bestDrop = null;
    var bestDropD = Infinity;
    var drops = G.game.drops;
    for (var j = 0; j < drops.length; j++) {
      var dr = drops[j];
      if (dr.t < 0.8) continue;
      if (dr.item.tier !== 'green' && dr.item.tier !== 'red') continue;
      var dd = U.dist(this.x, this.y, dr.x, dr.y);
      if (dd < bestDropD) {
        bestDropD = dd;
        bestDrop = dr;
      }
    }

    if (bestDrop && (!bestChest || bestDropD < bestChestD * 1.15 || bestDrop.item.tier === 'red')) {
      this.targetDrop = bestDrop;
      this.targetChest = null;
      this.chestLootTimer = 0;
    } else if (bestChest) {
      this.targetChest = bestChest;
      this.targetDrop = null;
    } else {
      this.targetChest = null;
      this.targetDrop = null;
      this.chestLootTimer = 0;
    }
  };

  Raider.prototype.tryDodgeDash = function (player) {
    var c = CFG().raider;
    if (this.dashCooldown > 0 || this.dashTimer > 0) return;

    var threatX = 0;
    var threatY = 0;
    var found = false;
    var bullets = G.game.bullets;
    for (var i = 0; i < bullets.length; i++) {
      var b = bullets[i];
      if (!b.isPlayer || b.dead) continue;
      var d = U.dist(this.x, this.y, b.x, b.y);
      if (d > 110) continue;
      var toX = this.x - b.x;
      var toY = this.y - b.y;
      if (b.vx * toX + b.vy * toY > 0) {
        threatX = b.vx;
        threatY = b.vy;
        found = true;
        break;
      }
    }

    if (!found && U.dist(this.x, this.y, player.x, player.y) < 200) {
      threatX = this.x - player.x;
      threatY = this.y - player.y;
      found = true;
    }

    if (!found) return;
    var len = Math.hypot(threatX, threatY) || 1;
    var px = -threatY / len;
    var py = threatX / len;
    var sign = Math.random() < 0.5 ? 1 : -1;
    this.dashDirX = px * sign;
    this.dashDirY = py * sign;
    this.dashTimer = c.dashDuration;
    this.dashCooldown = c.dashCooldown;
    G.game.spawnParticles(this.x, this.y, '#ff9a3d', 6, 150);
  };

  Raider.prototype.fireBurstRound = function () {
    var c = CFG().raider;
    var ang = this.burstAngle + U.rand(-0.045, 0.045);
    var b = new G.Bullet(
      this.x + Math.cos(ang) * (this.radius + 6),
      this.y + Math.sin(ang) * (this.radius + 6),
      ang,
      c.bulletSpeed,
      this.bulletDamage || c.bulletDamage,
      c.bulletRadius,
      c.bulletLife,
      false,
      0
    );
    b.fromRaider = true;
    this.recoilOffset = Math.min(6, (this.recoilOffset || 0) + 3.4);
    G.game.bullets.push(b);
    if (G.SFX) G.SFX.play('raiderShoot');
  };

  Raider.prototype.update = function (dt, player) {
    if (this.dead) return;
    var c = CFG().raider;
    var w = G.CFG.world;

    if (this.hitFlash > 0) this.hitFlash -= dt;
    if (this.voidStunTimer > 0) {
      this.voidStunTimer = Math.max(0, this.voidStunTimer - dt);
      this.squashX = 1.38;
      this.squashY = 0.56;
      return;
    }
    if (this.aggroTimer > 0) this.aggroTimer = Math.max(0, this.aggroTimer - dt);
    if (this.slowTimer > 0) this.slowTimer = Math.max(0, this.slowTimer - dt);
    if (this.dashCooldown > 0) this.dashCooldown = Math.max(0, this.dashCooldown - dt);
    this.strafeTimer -= dt;
    if (this.strafeTimer <= 0) {
      this.strafeDir = -this.strafeDir;
      this.strafeTimer = U.rand(1.2, 2.5);
    }

    if (this.shieldRegenTimer > 0) {
      this.shieldRegenTimer = Math.max(0, this.shieldRegenTimer - dt);
    } else if (this.shield < this.maxShield) {
      this.shield = Math.min(this.maxShield, this.shield + c.shieldRegenRate * dt);
    }

    // 每帧校验目标有效性，防空指针卡死
    if (this.targetChest && G.game.chests.indexOf(this.targetChest) === -1) {
      this.targetChest = null;
      this.chestLootTimer = 0;
    }
    if (this.targetDrop && G.game.drops.indexOf(this.targetDrop) === -1) {
      this.targetDrop = null;
    }

    var dxP = player.x - this.x;
    var dyP = player.y - this.y;
    var distP = Math.hypot(dxP, dyP) || 1;
    var nxP = dxP / distP;
    var nyP = dyP / distP;

    // FSM 状态切换
    if (M3.wantedActive && M3.beacon) {
      this.state = 'HUNT_EXTRACTION';
    } else if (distP <= c.engageRange || this.aggroTimer > 0) {
      this.state = 'ENGAGE';
    } else if (this.state === 'ENGAGE' && distP > c.disengageRange && this.aggroTimer <= 0) {
      this.state = 'LOOT';
    } else if (this.state === 'HUNT_EXTRACTION' && (!M3.wantedActive || !M3.beacon)) {
      this.state = distP <= c.engageRange ? 'ENGAGE' : 'LOOT';
    }

    var moveX = 0;
    var moveY = 0;
    var combatActive = false;

    if (this.state === 'LOOT') {
      this.telegraphTimer = 0;
      this.burstLeft = 0;
      if (!this.targetChest && !this.targetDrop) this.pickLootTarget();

      if (this.targetDrop) {
        var dd = U.dist(this.x, this.y, this.targetDrop.x, this.targetDrop.y);
        if (dd <= c.lootPickupRange) {
          var di = G.game.drops.indexOf(this.targetDrop);
          if (di >= 0) {
            var stolen = G.game.drops.splice(di, 1)[0];
            this.inventory.pack.push(stolen.item);
            sayAt(this.x, this.y - 32, '掠夺者抢走 ' + stolen.item.name, TIER_COLOR[stolen.item.tier], 14);
          }
          this.targetDrop = null;
        } else {
          this.aimAngle = Math.atan2(this.targetDrop.y - this.y, this.targetDrop.x - this.x);
          moveX = Math.cos(this.aimAngle) * this.speed;
          moveY = Math.sin(this.aimAngle) * this.speed;
        }
      } else if (this.targetChest) {
        var cd = U.dist(this.x, this.y, this.targetChest.x, this.targetChest.y);
        if (cd <= G.CFG.loot.chestOpenRadius) {
          this.chestLootTimer += dt;
          if (this.chestLootTimer >= c.chestLootTime) {
            var ci = G.game.chests.indexOf(this.targetChest);
            if (ci >= 0) {
              var ch = G.game.chests.splice(ci, 1)[0];
              var stolenChestItem = G.Items.rollFromDropTable('chest', { wave: G.game.wave || 1 });
              if (stolenChestItem) this.inventory.pack.push(stolenChestItem);
              G.game.spawnParticles(ch.x, ch.y, '#ff9a3d', 12, 220);
              sayAt(ch.x, ch.y - 26, '掠夺者夺走宝箱!', '#ff9a3d', 14);
            }
            this.targetChest = null;
            this.chestLootTimer = 0;
          }
        } else {
          this.chestLootTimer = 0;
          this.aimAngle = Math.atan2(this.targetChest.y - this.y, this.targetChest.x - this.x);
          moveX = Math.cos(this.aimAngle) * this.speed;
          moveY = Math.sin(this.aimAngle) * this.speed;
        }
      } else {
        // 无宝箱/绿红掉落物则巡逻
        if (!this.patrolTarget || U.dist(this.x, this.y, this.patrolTarget.x, this.patrolTarget.y) < 40) {
          this.patrolTarget = {
            x: U.rand(160, w.width - 160),
            y: U.rand(160, w.height - 160)
          };
        }
        this.aimAngle = Math.atan2(this.patrolTarget.y - this.y, this.patrolTarget.x - this.x);
        moveX = Math.cos(this.aimAngle) * (this.speed * 0.72);
        moveY = Math.sin(this.aimAngle) * (this.speed * 0.72);
      }
    } else if (this.state === 'HUNT_EXTRACTION' && M3.beacon && distP > 420) {
      var tx = M3.beacon.x;
      var ty = M3.beacon.y;
      var dB = U.dist(this.x, this.y, tx, ty);
      if (dB < distP) {
        tx = player.x;
        ty = player.y;
      }
      var huntSpd = dB > M3.beacon.radius + (c.huntFarDistOffset || 240)
        ? this.speed * (c.huntFarSpeedMult || 1.35)
        : this.speed * c.huntSpeedMult;
      this.aimAngle = Math.atan2(ty - this.y, tx - this.x);
      moveX = Math.cos(this.aimAngle) * huntSpd;
      moveY = Math.sin(this.aimAngle) * huntSpd;
      combatActive = distP <= 580;
    } else {
      combatActive = true;
      var spd = this.speed;
      if (this.state === 'HUNT_EXTRACTION') {
        var farFromBeacon = M3.beacon && U.dist(this.x, this.y, M3.beacon.x, M3.beacon.y) > M3.beacon.radius + (c.huntFarDistOffset || 240);
        spd = this.speed * (farFromBeacon ? (c.huntFarSpeedMult || 1.35) : c.huntSpeedMult);
      }
      if (distP < c.minRange) {
        moveX = (-nxP * 0.85 - nyP * 0.52 * this.strafeDir) * spd;
        moveY = (-nyP * 0.85 + nxP * 0.52 * this.strafeDir) * spd;
      } else if (distP > c.maxRange) {
        moveX = (nxP * 0.9 - nyP * 0.42 * this.strafeDir) * spd;
        moveY = (nyP * 0.9 + nxP * 0.42 * this.strafeDir) * spd;
      } else {
        moveX = -nyP * spd * 0.88 * this.strafeDir;
        moveY = nxP * spd * 0.88 * this.strafeDir;
      }
      this.tryDodgeDash(player);
    }

    // 交战瞄准与 0.35s 激光预警 + 3 连发
    if (combatActive) {
      this.aimAngle = Math.atan2(dyP, dxP);
      if (this.burstLeft > 0) {
        this.burstTimer -= dt;
        if (this.burstTimer <= 0) {
          this.fireBurstRound();
          this.burstLeft -= 1;
          this.burstTimer = c.burstInterval;
        }
      } else if (this.telegraphTimer > 0) {
        if (this.telegraphTimer > c.telegraphLockTail) {
          this.telegraphAngle = Math.atan2(dyP, dxP);
        }
        this.aimAngle = this.telegraphAngle;
        this.telegraphTimer -= dt;
        if (this.telegraphTimer <= 0) {
          this.burstLeft = c.burstCount;
          this.burstTimer = 0;
          this.burstAngle = this.telegraphAngle;
          this.fireTimer = U.rand(c.fireCooldownMin, c.fireCooldownMax);
        }
      } else {
        this.fireTimer -= dt;
        if (this.fireTimer <= 0 && distP <= 580) {
          this.telegraphTimer = c.telegraphTime;
          this.telegraphAngle = Math.atan2(dyP, dxP);
        }
      }
    }

    if (this.slowTimer > 0) {
      var sm = this.slowMult || 0.65;
      moveX *= sm;
      moveY *= sm;
    }
    if (G.VoidCore && G.VoidCore.getShadowSlowMult) {
      var shSm = G.VoidCore.getShadowSlowMult(this.x, this.y);
      moveX *= shSm;
      moveY *= shSm;
    }

    if (this.dashTimer > 0) {
      this.dashTimer -= dt;
      this.x += this.dashDirX * c.dashSpeed * dt;
      this.y += this.dashDirY * c.dashSpeed * dt;
    } else {
      this.x += (moveX + this.kbX) * dt;
      this.y += (moveY + this.kbY) * dt;
    }

    var decay = Math.exp(-G.CFG.feel.knockbackDecay * dt);
    this.kbX *= decay;
    this.kbY *= decay;

    this.x = clampRange(this.x, c.inset, w.width);
    this.y = clampRange(this.y, c.inset, w.height);

    // M5.2 dt 驱动步态、后坐与挤压恢复
    this.animTime += dt;
    if (this.recoilOffset > 0) this.recoilOffset = Math.max(0, this.recoilOffset - dt * 34);
    var rSpd = this.dashTimer > 0 ? c.dashSpeed : Math.hypot(moveX, moveY);
    this.moveBlend += ((rSpd > 10 ? 1 : 0) - this.moveBlend) * (1 - Math.exp(-10 * dt));
    if (rSpd > 10) this.walkPhase += dt * (4.5 + Math.min(10, rSpd * 0.03));
    var rSq = 1 - Math.exp(-14 * dt);
    this.squashX += (1 - this.squashX) * rSq;
    this.squashY += (1 - this.squashY) * rSq;
  };

  Raider.prototype.draw = function (ctx) {
    if (G.Models && G.Models.drawRaider) {
      G.Models.drawRaider(ctx, this);
      return;
    }
    // 0.35s 细红激光预警线（严禁 shadowBlur）
    if (this.telegraphTimer > 0) {
      var len = 560;
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 50, 78, 0.85)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(this.x, this.y);
      ctx.lineTo(this.x + Math.cos(this.telegraphAngle) * len, this.y + Math.sin(this.telegraphAngle) * len);
      ctx.stroke();
      ctx.restore();
    }

    // 抢箱进度圆弧
    if (this.state === 'LOOT' && this.targetChest && this.chestLootTimer > 0) {
      var frac = U.clamp(this.chestLootTimer / CFG().raider.chestLootTime, 0, 1);
      ctx.save();
      ctx.strokeStyle = '#ff9a3d';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.arc(this.targetChest.x, this.targetChest.y - 1, 26, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac);
      ctx.stroke();
      ctx.restore();
    }

    // 2.5D 椭圆阴影
    ctx.save();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.beginPath();
    ctx.ellipse(this.x, this.y + this.radius * 0.72, this.radius * 1.0, this.radius * 0.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 六边形战术装甲主体
    ctx.save();
    ctx.translate(this.x, this.y);
    var flash = this.hitFlash > 0;
    var r = this.radius;

    var drawHex = function (oy, fill, stroke) {
      ctx.beginPath();
      for (var i = 0; i < 6; i++) {
        var a = (Math.PI / 3) * i - Math.PI / 6;
        var px = Math.cos(a) * r;
        var py = Math.sin(a) * r + oy;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      if (stroke) {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 1.8;
        ctx.stroke();
      }
    };

    drawHex(4, flash ? '#ffffff' : '#1b222e', null);
    drawHex(0, flash ? '#ffffff' : '#3a4659', this.state === 'HUNT_EXTRACTION' ? '#ff4d5e' : '#ff8c3a');

    // 战术核心灯
    ctx.fillStyle = flash ? '#ffffff' : '#ff4d5e';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.36, 0, Math.PI * 2);
    ctx.fill();

    // 战术步枪炮管
    ctx.rotate(this.aimAngle);
    ctx.fillStyle = '#d0dce8';
    ctx.fillRect(6, -3.5, r + 7, 7);
    ctx.fillStyle = '#ff5a36';
    ctx.fillRect(r + 6, -2.5, 6, 5);
    ctx.restore();

    // 复用玩家品质光圈显示携行白/绿/红战利品
    G.drawLootAura(ctx, this.x, this.y, G.Items.tierCounts(this.inventory));

    // 头顶血条 + 蓝盾条
    var bw = 42;
    var bx = this.x - bw * 0.5;
    var by = this.y - this.radius - 16;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.72)';
    ctx.fillRect(bx - 1, by - 6, bw + 2, 11);
    if (this.maxShield > 0) {
      ctx.fillStyle = '#38b6ff';
      ctx.fillRect(bx, by - 5, bw * U.clamp(this.shield / this.maxShield, 0, 1), 4);
    }
    ctx.fillStyle = '#ff4d67';
    ctx.fillRect(bx, by, bw * U.clamp(this.hp / this.maxHp, 0, 1), 4);
  };

  function pickRaiderSpawnPos(minDistFromPlayer, minDistFromBeacon) {
    var w = G.CFG.world;
    var inset = CFG().raider.inset;
    var p = G.game.player;
    var b = M3.beacon;

    for (var attempt = 0; attempt < 36; attempt++) {
      var x = U.rand(inset, w.width - inset);
      var y = U.rand(inset, w.height - inset);
      if (p && U.dist(x, y, p.x, p.y) < minDistFromPlayer) continue;
      if (b && minDistFromBeacon && U.dist(x, y, b.x, b.y) < minDistFromBeacon) continue;
      return { x: x, y: y };
    }
    return {
      x: p && p.x < w.width * 0.5 ? w.width - inset : inset,
      y: p && p.y < w.height * 0.5 ? w.height - inset : inset
    };
  }

  function spawnRaider(wave, isReinforcement) {
    var dCfg = G.getDifficultyCfg ? G.getDifficultyCfg() : {};
    var cap = M3.wantedActive ? (CFG().raider.maxWanted + (dCfg.extraWantedRaiders || 0)) : CFG().raider.maxNormal;
    if (M3.raiders.length >= cap) return null;
    var pos = pickRaiderSpawnPos(
      isReinforcement ? CFG().raider.reinforceMinDist : CFG().raider.spawnMinPlayerDist,
      isReinforcement ? CFG().raider.reinforceMinDist * 0.8 : 0
    );
    var r = new Raider(pos.x, pos.y, wave, isReinforcement);
    M3.raiders.push(r);
    sayAt(
      r.x,
      r.y - 34,
      isReinforcement ? '⚠ 高配掠夺者增援!' : 'AI 掠夺者潜入战场',
      isReinforcement ? '#ff4d5e' : '#ff9a3d',
      15
    );
    return r;
  }

  // ==================== 自选核心（两段式去重三选一 & 防吞奖 & 豁免 40 件淘汰） ====================
  function spawnChoiceCoreFromRaider(raider) {
    var inset = G.CFG.loot.inset;
    var w = G.CFG.world;
    var cx = clampRange(raider.x, inset, w.width);
    var cy = clampRange(raider.y, inset, w.height);

    // 掉落掠夺者身上携带的战利品（含 raider 表掷出的 1 件 + 抢走的物品）
    if (raider.inventory && raider.inventory.pack && raider.inventory.pack.length) {
      var baseAng = Math.random() * Math.PI * 2;
      for (var pi = 0; pi < raider.inventory.pack.length; pi++) {
        G.Items.spawnDrop(raider.inventory.pack[pi], cx, cy, baseAng + pi * 1.4, { isFreshLoot: true });
      }
      raider.inventory.pack = [];
    }

    var choices = G.Items.rollCoreChoices({ wave: G.game.wave || 1 });
    var hasRed = false;
    for (var ci = 0; ci < choices.length; ci++) {
      if (choices[ci].tier === 'red') hasRed = true;
    }
    var tier = hasRed ? 'red' : 'green';

    var core = {
      uid: coreUidSeq++,
      x: cx,
      y: cy,
      tier: tier,
      choices: choices // 固定缓存，Esc 关闭重开不重随
    };
    M3.cores.push(core);

    if (tier === 'red') {
      if (G.SFX) G.SFX.play('redDrop');
      sayAt(cx, cy - 42, '★ 掉落红色自选核心 ★', '#ff4d5e', 17);
    } else {
      sayAt(cx, cy - 36, '掉落绿色自选核心', '#4dff88', 15);
    }
  }

  function renderCorePanel(core) {
    var col = TIER_COLOR[core.tier];
    dom.coreTitle.textContent = TIER_NAME[core.tier] + '色自选核心（三选一）';
    dom.coreTitle.style.color = col;
    dom.coreLoad.textContent = '物资包负重 ' + G.Items.carryLoad() + ' / ' + G.Items.carryCap() + '（硬上限 ' + G.Items.hardCarryCap() + '）';
    dom.coreNotice.classList.add('hidden');
    dom.coreChoices.textContent = '';

    core.choices.forEach(function (item) {
      var card = document.createElement('button');
      card.type = 'button';
      card.className = 'core-card tier-' + item.tier;

      var topRow = document.createElement('div');
      topRow.className = 'core-card-top';
      if (G.ItemIcons && G.ItemIcons.createIconEl) {
        topRow.appendChild(G.ItemIcons.createIconEl(item, item.tier, 36));
      }
      var tagWrap = document.createElement('div');
      tagWrap.className = 'core-tag-wrap';
      var tag = document.createElement('div');
      tag.className = 'core-tag';
      tag.textContent = item.category === 'mod' ? '战斗模组' : (item.category === 'trinket' ? '紫虚空首饰' : '纯变卖物资');
      tagWrap.appendChild(tag);
      if (G.ItemIcons && G.ItemIcons.getRecommendation) {
        var recC = G.ItemIcons.getRecommendation(item, G.game && G.game.player, G.game && G.game.inventory);
        if (recC && recC.tag) {
          var recBadge = document.createElement('span');
          recBadge.className = 'core-rec-badge';
          recBadge.textContent = recC.tag;
          recBadge.style.color = recC.color;
          recBadge.style.borderColor = recC.color;
          tagWrap.appendChild(recBadge);
        }
      }
      topRow.appendChild(tagWrap);

      var name = document.createElement('div');
      name.className = 'core-name';
      name.style.color = TIER_COLOR[item.tier];
      name.textContent = G.Items.getItemDisplayName ? G.Items.getItemDisplayName(item) : item.name;

      var desc = document.createElement('div');
      desc.className = 'core-desc';
      var bPre = (G.ItemIcons && G.ItemIcons.getItemBrief) ? ('【' + G.ItemIcons.getItemBrief(item) + '】') : '';
      desc.textContent = bPre + (G.Items.getItemDesc ? G.Items.getItemDesc(item) : item.desc);

      var itemVal = G.Items.getItemValue ? G.Items.getItemValue(item) : (item.value || 0);
      var meta = document.createElement('div');
      meta.className = 'core-meta';
      meta.textContent = item.category === 'mod'
        ? '战备免重 / 入包重 ' + item.weight + ' · ' + formatMoney(itemVal)
        : (item.category === 'trinket' ? '负重 0 · 紫首饰槽' : '负重 ' + item.weight + ' · 估值 ' + formatMoney(itemVal));

      card.appendChild(topRow);
      card.appendChild(name);
      if (item.substat) {
        var sub = document.createElement('div');
        sub.className = 'core-substat';
        sub.textContent = '★ ' + item.substat.label;
        card.appendChild(sub);
      }
      card.appendChild(desc);
      card.appendChild(meta);

      card.addEventListener('click', function (ev) {
        ev.currentTarget.blur();
        selectCoreChoice(core, item);
      });

      dom.coreChoices.appendChild(card);
    });
  }

  function selectCoreChoice(core, item) {
    if (!core || !item) return;

    if (item.category === 'valuable') {
      if (G.Items.carryLoad() + item.weight > G.Items.hardCarryCap()) {
        dom.coreNotice.textContent = '超过硬负重上限（' + G.Items.hardCarryCap() + '），可改选模组或按 Esc 整理后再捡';
        dom.coreNotice.classList.remove('hidden');
        return;
      }
      G.game.inventory.pack.push(item);
      G.Items.syncHUD();
      if (G.SFX) G.SFX.play('pickup');
      sayPlayer(
        (G.Items.isOverweight() ? '超重强搬 ' : '入包 ') + item.name + ' (' + formatMoney(item.value) + ')',
        G.Items.isOverweight() ? '#ff9a3d' : TIER_COLOR[item.tier],
        15
      );
    } else {
      var fp = G.game.player ? { x: G.game.player.x, y: G.game.player.y } : { x: core.x, y: core.y };
      G.Items.acquireItem(item, fp);
    }

    var idx = M3.cores.indexOf(core);
    if (idx >= 0) M3.cores.splice(idx, 1);
    M3.activeCore = null;
    dom.coreOverlay.classList.add('hidden');
    dom.coreNotice.classList.add('hidden');
    G.setState('PLAYING');
  }

  M3.openCorePick = function (core) {
    if (G.state !== 'PLAYING' || !core) return false;
    M3.activeCore = core;
    renderCorePanel(core);
    dom.coreOverlay.classList.remove('hidden');
    G.setState('CORE_PICK');
    return true;
  };

  M3.closeCorePick = function () {
    dom.coreOverlay.classList.add('hidden');
    dom.coreNotice.classList.add('hidden');
    M3.activeCore = null;
    if (G.state === 'CORE_PICK') G.setState('PLAYING');
  };

  // ==================== 撤离信标与红光通缉 ====================
  function countPendingAirdrops(kind) {
    var count = 0;
    for (var i = 0; i < M3.pendingAirdrops.length; i++) {
      if ((M3.pendingAirdrops[i].kind || 'raider') === kind) count++;
    }
    return count;
  }

  function resetBeaconAmbushState(clearAirdrops) {
    M3.beaconReachedHalf = false;
    M3.beaconResetFromHalf = false;
    M3.beaconAmbushTriggered = false;
    M3.wasInBeacon = false;
    if (clearAirdrops) M3.pendingAirdrops = [];
  }
  M3.resetBeaconAmbushState = resetBeaconAmbushState;

  // 撤离圈出圈动态加速查询：仅信标存在、已激活且未完成、玩家在圈外时返回 1.05x
  M3.getMinionSpeedMult = function () {
    if (G.state !== 'PLAYING' || !M3.beacon || !M3.beacon.activated || M3.beacon.completed) return 1;
    var p = G.game && G.game.player;
    if (!p) return 1;
    if (U.dist(p.x, p.y, M3.beacon.x, M3.beacon.y) > M3.beacon.radius) {
      return (CFG().beacon && CFG().beacon.outZoneMinionSpeedMult) || 1.05;
    }
    return 1;
  };

  function spawnBeacon() {
    var bCfg = CFG().beacon;
    var w = G.CFG.world;
    var p = G.game.player;
    var f = M3.furnace;
    var chosen = null;
    var minD = bCfg.minPlayerDist;
    var maxD = bCfg.maxPlayerDist || 1150;

    if (G.DimCollapse && G.DimCollapse.isActive && G.DimCollapse.isActive() && G.DimCollapse.getAnchor) {
      var anc = G.DimCollapse.getAnchor();
      chosen = { x: anc.x, y: anc.y };
    } else {
      for (var attempt = 0; attempt < 60; attempt++) {
        var ang = Math.random() * Math.PI * 2;
        var dist = U.rand(minD, maxD);
        var x = (p ? p.x : w.width * 0.5) + Math.cos(ang) * dist;
        var y = (p ? p.y : w.height * 0.5) + Math.sin(ang) * dist;
        if (x < bCfg.inset || x > w.width - bCfg.inset || y < bCfg.inset || y > w.height - bCfg.inset) continue;
        if (f && U.dist(x, y, f.x, f.y) < bCfg.minFurnaceDist) continue;
        chosen = { x: x, y: y };
        break;
      }
    }

    if (!chosen) {
      var cx = w.width * 0.5;
      var cy = w.height * 0.5;
      var px = p ? p.x : cx;
      var py = p ? p.y : cy;
      var dx = cx - px;
      var dy = cy - py;
      var toCenterAng = Math.hypot(dx, dy) > 1 ? Math.atan2(dy, dx) : Math.random() * Math.PI * 2;
      var fallbackDist = (minD + maxD) * 0.5;
      chosen = {
        x: clampRange(px + Math.cos(toCenterAng) * fallbackDist, bCfg.inset, w.width),
        y: clampRange(py + Math.sin(toCenterAng) * fallbackDist, bCfg.inset, w.height)
      };
    }

    M3.beacon = {
      x: chosen.x,
      y: chosen.y,
      radius: bCfg.radius,
      chargeTime: bCfg.chargeTime,
      progress: 0,
      activated: false,
      completed: false
    };
    M3.wantedActive = false;
    M3.wantedTriggeredThisRound = false;
    resetBeaconAmbushState(true);
    if (G.Cover && G.Cover.clearNear) G.Cover.clearNear(M3.beacon.x, M3.beacon.y, M3.beacon.radius + 36);
    M3.syncWantedBanner();
    if (G.SFX) G.SFX.play('beaconReady');
    var anchorMsg = (G.DimCollapse && G.DimCollapse.isActive && G.DimCollapse.isActive())
      ? '撤离信标已降落于奇点安全区！（跟随青绿箭头）'
      : '撤离信标已降落！（跟随青绿箭头）';
    sayPlayer(anchorMsg, '#2ef5c8', 16);
  }

  M3.syncWantedBanner = function () {
    if (!dom.wantedBanner) return;
    dom.wantedBanner.classList.toggle('hidden', !(M3.wantedActive && G.state === 'PLAYING'));
  };

  function triggerRedWanted() {
    var bCfg = CFG().beacon;
    var rCfg = CFG().raider;
    var w = G.CFG.world;
    var b = M3.beacon;
    var dCfg = G.getDifficultyCfg ? G.getDifficultyCfg() : {};
    var extraWanted = dCfg.extraWantedRaiders || 0;
    var maxW = (rCfg.maxWanted || 4) + extraWanted;

    M3.wantedActive = true;
    M3.wantedTriggeredThisRound = true;
    if (b) b.chargeTime = dCfg.wantedChargeTime || bCfg.wantedChargeTime || 12.0;
    M3.syncWantedBanner();
    if (G.SFX) G.SFX.play('alarm');
    sayPlayer('⚠ 红光通缉激活！充能延至 ' + Math.round(b ? b.chargeTime : 12) + 's，空投追猎来袭', '#ff4d5e', 17);

    for (var i = 0; i < M3.raiders.length; i++) {
      if (!M3.raiders[i].dead) M3.raiders[i].state = 'HUNT_EXTRACTION';
    }

    if (b) {
      var count = (rCfg.airdropCount || 2) + extraWanted;
      var baseAng = Math.random() * Math.PI * 2;
      var delay = rCfg.airdropDelay || 0.7;
      for (var k = 0; k < count; k++) {
        if (M3.raiders.length + countPendingAirdrops('raider') >= maxW) break;
        var ang = baseAng + k * Math.PI + U.rand(-0.55, 0.55);
        var dist = b.radius + U.rand(rCfg.airdropMinOffset || 380, rCfg.airdropMaxOffset || 520);
        M3.pendingAirdrops.push({
          kind: 'raider',
          x: clampRange(b.x + Math.cos(ang) * dist, rCfg.airdropInset || 120, w.width),
          y: clampRange(b.y + Math.sin(ang) * dist, rCfg.airdropInset || 120, w.height),
          timer: delay,
          maxTimer: delay,
          wave: G.game.wave
        });
      }
    }
  }

  function triggerBeaconAmbush() {
    var b = M3.beacon;
    if (!b || !G.game) return;
    var bCfg = CFG().beacon;
    var wCfg = G.CFG.wave;
    var w = G.CFG.world;
    var p = G.game.player;
    var wave = G.game.wave || 1;
    var waveCap = wCfg.baseCount + Math.max(0, wave - 1) * wCfg.countPerWave;
    var maxAlive = wCfg.maxAlive || 65;
    var desired = Math.min(
      bCfg.ambushMaxCount || 8,
      (bCfg.ambushBaseCount || 4) + Math.floor(Math.max(0, wave - 1) * (bCfg.ambushCountPerWave || 1) * 0.5)
    );
    var avail = Math.max(0, maxAlive - G.game.enemies.length - countPendingAirdrops('ambush'));
    var count = Math.min(desired, waveCap, avail);
    if (count <= 0) return;

    var delay = bCfg.ambushAirdropDelay || 0.65;
    var minOff = bCfg.ambushRingMinOffset || 110;
    var maxOff = bCfg.ambushRingMaxOffset || 240;
    var inset = bCfg.ambushInset || 90;
    var hpMult = bCfg.ambushHpMult || 2.0;
    var baseAng = Math.random() * Math.PI * 2;
    var rangedRatio =
      wave >= wCfg.rangedStartWave
        ? Math.min(wCfg.rangedMaxRatio, wCfg.rangedBaseRatio + (wave - 1) * 0.03)
        : 0;

    for (var i = 0; i < count; i++) {
      var sx = b.x;
      var sy = b.y;
      for (var attempt = 0; attempt < 12; attempt++) {
        var ang = baseAng + (i * Math.PI * 2) / count + U.rand(-0.28, 0.28) + attempt * 0.35;
        var dist = b.radius + U.rand(minOff, maxOff);
        var tx = clampRange(b.x + Math.cos(ang) * dist, inset, w.width);
        var ty = clampRange(b.y + Math.sin(ang) * dist, inset, w.height);
        sx = tx;
        sy = ty;
        if (U.dist(tx, ty, b.x, b.y) >= b.radius + 45 && (!p || U.dist(tx, ty, p.x, p.y) >= 120)) {
          break;
        }
      }
      M3.pendingAirdrops.push({
        kind: 'ambush',
        enemyType: Math.random() < rangedRatio ? 'ranged' : 'melee',
        hpMult: hpMult,
        x: sx,
        y: sy,
        timer: delay,
        maxTimer: delay,
        wave: wave
      });
    }

    if (G.SFX) G.SFX.play('alarm');
    sayPlayer('⚠ 撤离伏击触发！双倍血量小怪空降围剿', '#ff9a3d', 17);
  }

  function fillExtractList(container, items, showVal) {
    container.textContent = '';
    if (!items.length) {
      var empty = document.createElement('div');
      empty.className = 'inv-empty';
      empty.textContent = '无';
      container.appendChild(empty);
      return;
    }
    items.forEach(function (it) {
      var row = document.createElement('div');
      row.className = 'extract-row';
      var name = document.createElement('span');
      name.style.color = TIER_COLOR[it.tier];
      var disp = G.Items.getItemDisplayName ? G.Items.getItemDisplayName(it) : it.name;
      name.textContent = disp + ' [' + TIER_NAME[it.tier] + ']' + (it.substat ? ' · ' + it.substat.label : '');
      row.appendChild(name);
      if (it.category === 'mod' && (it.stacks || 1) > 1) {
        var stEl = document.createElement('span');
        stEl.className = 'stack-badge';
        stEl.textContent = '×' + Math.floor(it.stacks);
        name.appendChild(stEl);
      }
      if (showVal) {
        var val = document.createElement('span');
        val.className = 'extract-val';
        var price = G.Items.getItemValue ? G.Items.getItemValue(it) : (it.value || 0);
        val.textContent = formatMoney(price);
        row.appendChild(val);
      }
      container.appendChild(row);
    });
  }

  function triggerExtraction(isPod) {
    var settle = (G.Stash && G.Stash.computeExtractSettlement)
      ? G.Stash.computeExtractSettlement()
      : null;
    var val = G.Items.totalValuation();
    var inv = G.game.inventory;
    var rawTotal = settle ? settle.totalValuation : val.totalValue;
    var bountyExtra = (G.RunMeta && G.RunMeta.getBountyCash) ? G.RunMeta.getBountyCash() : 0;
    var clutchMult = (G.RunMeta && G.RunMeta.getCollapseExtractMult) ? G.RunMeta.getCollapseExtractMult() : 1.0;
    var totalVal = Math.round((rawTotal + (settle ? bountyExtra : 0)) * clutchMult);
    var cVal = settle ? settle.combatValue : val.combatValue;
    var pVal = settle ? settle.packValue : val.packValue;

    G.lastExtractionResult = {
      combatMods: inv.combatMods.slice(),
      trinkets: inv.trinkets.slice(),
      pack: inv.pack.slice(),
      combatValue: cVal,
      packValue: pVal,
      totalValue: totalVal,
      clutchMult: clutchMult,
      settlement: settle,
      wave: G.game.wave,
      kills: G.game.kills,
      elapsed: G.game.elapsed,
      timestamp: Date.now()
    };

    dom.extractTotal.textContent = formatMoney(totalVal);
    var clutchTagEl = document.getElementById('extract-clutch-badge');
    if (clutchTagEl && G.RunMeta) {
      var stakeCost = G.RunMeta.getActiveStakeCost ? G.RunMeta.getActiveStakeCost() : 0;
      var netStr = stakeCost > 0 ? (' · 净盈亏 ' + ((totalVal - stakeCost) >= 0 ? '+' : '-') + formatMoney(Math.abs(totalVal - stakeCost))) : '';
      clutchTagEl.textContent = G.RunMeta.getCollapseMultLabel() + (bountyExtra > 0 ? (' · 斩杀赏金 ' + formatMoney(bountyExtra)) : '') + netStr;
      clutchTagEl.classList.toggle('is-clutch', clutchMult >= 1.7);
    }
    if (G.RunMeta && G.RunMeta.recordRunEnd) {
      G.RunMeta.recordRunEnd('extract', totalVal);
    }
    var parts = ['战备模组 ' + formatMoney(cVal), '物资包 ' + formatMoney(pVal)];
    if (settle && settle.stackCash > 0) parts.push('叠层折现 ' + formatMoney(settle.stackCash));
    if (settle && settle.redExtraClones > 0) parts.push('红装析出 ×' + settle.redExtraClones);
    if (settle && settle.voidBountyCash > 0) parts.push('虚无赏金 ' + formatMoney(settle.voidBountyCash));
    if (settle && settle.protocolBountyCash > 0) parts.push('协议赏金 ' + formatMoney(settle.protocolBountyCash));
    if (settle && settle.raidCashRaw > 0) parts.push('回收/悬赏 ' + formatMoney(settle.raidCashRaw));
    if (settle && settle.overclockMult > 1.01) parts.push('超频 ×' + settle.overclockMult.toFixed(1));
    if (isPod) parts.push('单人逃生舱（已弃置物资包 · 保全战备与首饰）');
    dom.extractBreakdown.textContent = parts.join(' + ');
    if (dom.extractTag) {
      var remCl = (G.DimCollapse && G.DimCollapse.getRemaining) ? G.DimCollapse.getRemaining() : 999;
      var isClutchWin = !isPod && (remCl <= 25 || clutchMult >= 1.7);
      dom.extractTag.textContent = isPod
        ? 'EMERGENCY POD · 弃包保装撤离'
        : (isClutchWin ? '⚡ CLUTCH EXTRACTION · 压哨绝命生还!' : 'EXTRACTION COMPLETE');
      dom.extractTag.classList.toggle('is-clutch-tag', isClutchWin);
    }
    if (dom.extractContinue) {
      dom.extractContinue.classList.toggle('hidden', !!isPod);
    }
    fillExtractList(dom.extractCombat, inv.combatMods, true);
    fillExtractList(dom.extractTrinkets, inv.trinkets, false);
    fillExtractList(dom.extractPack, inv.pack, true);

    if (!isPod && M3.beacon) M3.beacon.completed = true;
    resetBeaconAmbushState(true);
    if (G.M14 && G.M14.renderExtractSettlement) G.M14.renderExtractSettlement();
    if (G.M15 && G.M15.openExtractRoulette) G.M15.openExtractRoulette(!!isPod);

    dom.extractOverlay.classList.remove('hidden');
    if (G.SFX) G.SFX.play('extract');
    G.setState('EXTRACTED');
  }

  M3.spawnFurnace = spawnFurnace;
  M3.spawnBeacon = spawnBeacon;
  M3.getBeaconClimax = function () {
    var b = M3.beacon;
    if (!b || b.completed || !b.progress || b.progress <= 0) return { active: false, frac: 0, remain: 99, urgent: false };
    var tot = b.chargeTime || (CFG().beacon && CFG().beacon.chargeTime) || 8;
    var rem = Math.max(0, tot - b.progress);
    return { active: true, frac: U.clamp(b.progress / tot, 0, 1), remain: rem, urgent: rem <= 4.0 };
  };
  M3.triggerExtraction = triggerExtraction;
  M3.triggerBeaconExtract = function () {
    if (G.M15 && G.M15.isOvertimeActive && G.M15.isOvertimeActive()) return false;
    if (G.state !== 'PLAYING' || !M3.beacon || M3.beacon.completed) return false;
    triggerExtraction(false);
    return true;
  };

  M3.triggerPodExtraction = function () {
    if (G.state !== 'PLAYING' || !G.game || !G.game.inventory) return false;
    G.game.inventory.pack = [];
    if (G.Items && G.Items.syncHUD) G.Items.syncHUD();
    triggerExtraction(true);
    return true;
  };

  function continueDeepDive(pickedProto) {
    var bCfg = CFG().beacon;
    var swept = 0;
    dom.extractOverlay.classList.add('hidden');
    G.setState('PLAYING');

    if (G.M14 && G.M14.descendStage) {
      G.M14.descendStage({
        healRatio: bCfg.continueHealRatio,
        protectTime: bCfg.continueProtectTime,
        quiet: true
      });
      swept = G.M14.getLastSweptDrops ? G.M14.getLastSweptDrops() : 0;
      M3.deepDiveCount = (M3.deepDiveCount || 0) + 1;
      M3.nextBeaconWave = G.game.wave + bCfg.nextWaveStep;
    } else {
      var p = G.game.player;
      p.hp = Math.max(1, Math.min(p.stats.maxHp, p.hp + p.stats.maxHp * bCfg.continueHealRatio));
      p.shield = p.maxShield;
      p.shieldRegenTimer = 0;
      p.protectInvuln = bCfg.continueProtectTime;
      G.game.bullets = G.game.bullets.filter(function (b) { return b.isPlayer; });
      swept += (G.Items && G.Items.clearGroundDrops) ? G.Items.clearGroundDrops() : (G.game.drops ? G.game.drops.length : 0);
      if (G.game) G.game.drops = [];
      swept += M3.cores.length;
      M3.cores = [];
      if (G.M15 && G.M15.clearGroundDrops) swept += G.M15.clearGroundDrops();
      M3.beacon = null;
      M3.deepDiveCount = (M3.deepDiveCount || 0) + 1;
      M3.nextBeaconWave = G.game.wave + bCfg.nextWaveStep;
      M3.wantedActive = false;
      M3.wantedTriggeredThisRound = false;
      resetBeaconAmbushState(true);
      if (G.Scene && G.Scene.clearDecals) G.Scene.clearDecals();
      if (G.Events && G.Events.reset) G.Events.reset();
      if (G.BossRadar && G.BossRadar.reset) G.BossRadar.reset();
      if (G.Shrines && G.Shrines.respawnForDeepDive) G.Shrines.respawnForDeepDive();
      if (G.VoidCore && G.VoidCore.onDeepDive) G.VoidCore.onDeepDive();
      if (G.Tactical && G.Tactical.onDeepDive) G.Tactical.onDeepDive();
      if (G.ContractsPod && G.ContractsPod.onDeepDive) G.ContractsPod.onDeepDive();
      if (G.Cover && G.Cover.onDeepDive) G.Cover.onDeepDive();
      if (G.SynergyCombo && G.SynergyCombo.onDeepDive) G.SynergyCombo.onDeepDive();
    }

    G.game.syncHUD();
    if (pickedProto && pickedProto.spawnRaider) {
      spawnRaider(G.game.wave || 3, true);
    }
    var stgNow = (G.M14 && G.M14.getStage) ? G.M14.getStage() : (M3.deepDiveCount + 1);
    var sweepPart = swept > 0 ? ('扫荡清空 ' + swept + ' 件掉落') : '战场掉落已清零';
    var protoSuffix = pickedProto ? (' · 协议【' + pickedProto.name + '】生效') : '';
    sayPlayer('进入 STAGE ' + stgNow + ' · ' + sweepPart + ' + 1.5s保护' + protoSuffix, '#2ef5c8', 16);
  }
  M3.continueDeepDive = continueDeepDive;

  function updateBeacon(dt, rawDt) {
    if (!M3.beacon || M3.beacon.completed) return;
    var b = M3.beacon;
    var p = G.game.player;
    if (!p) return;
    var bCfg = CFG().beacon;
    var chargeDt = (rawDt != null && rawDt > dt) ? Math.max(dt, rawDt * 0.45) : dt;
    var in2DB = !!(G.DimCinema && G.DimCinema.isIn2DMode && G.DimCinema.isIn2DMode());
    var inBeacon = in2DB
      ? ((!G.DimCinema.isPointIn2DLane || G.DimCinema.isPointIn2DLane(b.y)) && Math.abs(p.x - b.x) <= b.radius)
      : (U.dist(p.x, p.y, b.x, b.y) <= b.radius);
    var enteredFromOutside = !M3.wasInBeacon && inBeacon;

    if (M3.wantedTriggeredThisRound === false && G.M3 && G.M3.beacon && G.M14 && G.M14.isPortalEscapeLocked && G.M14.isPortalEscapeLocked()) {
      // keep beacon visual while overclock locks escape
    }
    if (inBeacon && !(G.M14 && G.M14.isPortalEscapeLocked && G.M14.isPortalEscapeLocked())) {
      b.activated = true;
      if (!M3.wantedTriggeredThisRound && (G.Items.hasRedItem() || (G.VoidCore && G.VoidCore.isHighErosion && G.VoidCore.isHighErosion()))) {
        triggerRedWanted();
      }
      if (M3.beaconResetFromHalf && !M3.beaconAmbushTriggered && enteredFromOutside) {
        M3.beaconAmbushTriggered = true;
        M3.beaconResetFromHalf = false;
        triggerBeaconAmbush();
      }
      var targetTime = b.chargeTime || bCfg.chargeTime;
      b.progress = Math.min(targetTime, b.progress + chargeDt);
      if (!M3.beaconAmbushTriggered && b.progress >= targetTime * (bCfg.ambushHalfRatio || 0.5)) {
        M3.beaconReachedHalf = true;
      }
      if (b.progress >= targetTime) {
        triggerExtraction();
        return;
      }
    } else if (b.progress > 0 && !(G.M14 && G.M14.isPortalEscapeLocked && G.M14.isPortalEscapeLocked())) {
      b.progress = Math.max(0, b.progress - dt * bCfg.decayRate);
      if (M3.beaconReachedHalf && b.progress <= (bCfg.ambushResetEps != null ? bCfg.ambushResetEps : 0.02)) {
        M3.beaconResetFromHalf = true;
        M3.beaconReachedHalf = false;
      }
    }

    M3.wasInBeacon = inBeacon;
  }

  function updatePendingAirdrops(dt) {
    var rCfg = CFG().raider;
    var maxAlive = (G.CFG.wave && G.CFG.wave.maxAlive) || 65;
    for (var i = M3.pendingAirdrops.length - 1; i >= 0; i--) {
      var drop = M3.pendingAirdrops[i];
      drop.timer -= dt;
      if (drop.timer <= 0) {
        M3.pendingAirdrops.splice(i, 1);
        if (drop.kind === 'ambush') {
          if (G.game.enemies.length < maxAlive) {
            var en = new G.Enemy(drop.x, drop.y, drop.enemyType || 'melee', drop.wave);
            var hpMult = drop.hpMult || 2.0;
            en.maxHp = Math.round(en.maxHp * hpMult);
            en.hp = en.maxHp;
            en.isAmbush = true;
            G.game.enemies.push(en);
            G.game.spawnParticles(drop.x, drop.y, '#ff9a3d', 12, 220);
          }
        } else if (M3.raiders.length < rCfg.maxWanted + ((G.getDifficultyCfg && G.getDifficultyCfg().extraWantedRaiders) || 0)) {
          var r = new Raider(drop.x, drop.y, drop.wave, true);
          M3.raiders.push(r);
          G.game.spawnParticles(drop.x, drop.y, '#ff4d5e', 16, 260);
          G.game.addShake(4);
          if (G.SFX) G.SFX.play('alarm');
          sayAt(drop.x, drop.y - 34, '⚠ 追猎掠夺者空投着陆!', '#ff4d5e', 15);
        }
      }
    }
  }

  // ==================== 生命周期钩子 ====================
  M3.onWaveStart = function (waveNum) {
    var rCfg = CFG().raider;
    if (waveNum >= rCfg.startWave && (waveNum - rCfg.startWave) % rCfg.waveInterval === 0) {
      spawnRaider(waveNum, false);
    }
    if (!M3.beacon && waveNum >= M3.nextBeaconWave) {
      spawnBeacon();
    }
  };

  M3.update = function (dt, rawDt) {
    var p = G.game.player;
    updatePendingAirdrops(dt);
    for (var i = M3.raiders.length - 1; i >= 0; i--) {
      var r = M3.raiders[i];
      if (r.dead) {
        M3.raiders.splice(i, 1);
      } else if (!(G.DimCinema && G.DimCinema.isPaperFrozen && G.DimCinema.isPaperFrozen(r))) {
        r.update(dt, p);
      }
    }
    updateBeacon(dt, rawDt);
  };

  M3.reset = function () {
    M3.raiders = [];
    M3.cores = [];
    M3.beacon = null;
    M3.nextBeaconWave = CFG().beacon.startWave;
    M3.wantedActive = false;
    M3.wantedTriggeredThisRound = false;
    M3.deepDiveCount = 0;
    resetBeaconAmbushState(true);
    M3.activeCore = null;
    furnaceSel = [];
    furnaceLockedTier = null;

    dom.wantedBanner.classList.add('hidden');
    dom.furnaceOverlay.classList.add('hidden');
    dom.coreOverlay.classList.add('hidden');
    dom.coreNotice.classList.add('hidden');
    dom.extractOverlay.classList.add('hidden');

    spawnFurnace();
  };

  // ==================== 世界层 & 屏幕层绘制 ====================
  function drawFurnace(ctx, now) {
    var f = M3.furnace;
    if (!f) return;
    if (G.Scene && G.Scene.drawFurnace) {
      G.Scene.drawFurnace(ctx, f, now, G.state === 'PLAYING' && M3.isNearFurnace());
      return;
    }
    var pulse = 0.65 + Math.sin(now * 4.0) * 0.35;

    ctx.save();
    ctx.translate(f.x, f.y);

    // 琥珀色脉动交互环
    ctx.strokeStyle = 'rgba(255, 174, 52, ' + (0.28 + pulse * 0.34).toFixed(2) + ')';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, CFG().furnace.interactRadius * (0.94 + pulse * 0.04), 0, Math.PI * 2);
    ctx.stroke();

    // 阴影
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.beginPath();
    ctx.ellipse(0, 18, 28, 12, 0, 0, Math.PI * 2);
    ctx.fill();

    // 熔炉炉体
    ctx.fillStyle = '#3b2414';
    ctx.strokeStyle = '#ffae34';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, f.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ff7b29';
    ctx.beginPath();
    ctx.arc(0, 0, f.radius * 0.56, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#fff0b3';
    ctx.beginPath();
    ctx.arc(0, 0, f.radius * (0.26 + pulse * 0.07), 0, Math.PI * 2);
    ctx.fill();

    if (G.state === 'PLAYING' && M3.isNearFurnace()) {
      var label = '[F] 开启 5:1 熔炉';
      ctx.font = '800 13px "Segoe UI","Microsoft YaHei",sans-serif';
      var tw = ctx.measureText(label).width;
      ctx.fillStyle = 'rgba(10, 14, 22, 0.9)';
      ctx.strokeStyle = '#ffae34';
      ctx.lineWidth = 1.4;
      ctx.fillRect(-tw * 0.5 - 10, -f.radius - 36, tw + 20, 24);
      ctx.strokeRect(-tw * 0.5 - 10, -f.radius - 36, tw + 20, 24);
      ctx.fillStyle = '#ffd45a';
      ctx.textAlign = 'center';
      ctx.fillText(label, 0, -f.radius - 19);
    }
    ctx.restore();
  }

  function drawBeacon(ctx, now) {
    var b = M3.beacon;
    if (!b || b.completed) return;
    if (G.Scene && G.Scene.drawBeacon) {
      G.Scene.drawBeacon(ctx, b, M3.wantedActive, now, M3.beaconAmbushTriggered, M3.beaconResetFromHalf);
      return;
    }
    var bCfg = CFG().beacon;
    var totalTime = b.chargeTime || bCfg.chargeTime;
    var frac = U.clamp(b.progress / totalTime, 0, 1);
    var pulse = 0.65 + Math.sin(now * 4.5) * 0.35;

    ctx.save();
    ctx.translate(b.x, b.y);

    // 占领光圈底面
    ctx.fillStyle = M3.wantedActive
      ? 'rgba(255, 77, 94, ' + (0.08 + pulse * 0.06).toFixed(2) + ')'
      : 'rgba(46, 245, 200, ' + (0.07 + pulse * 0.05).toFixed(2) + ')';
    ctx.beginPath();
    ctx.arc(0, 0, b.radius, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = M3.wantedActive ? 'rgba(255, 77, 94, 0.72)' : 'rgba(46, 245, 200, 0.72)';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(0, 0, b.radius, 0, Math.PI * 2);
    ctx.stroke();

    // 充能圆环进度
    if (frac > 0) {
      ctx.strokeStyle = M3.wantedActive ? '#ff5a6e' : '#2ef5c8';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.arc(0, 0, b.radius - 5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac);
      ctx.stroke();
    }

    // 信标中心发光柱体（多层几何辉光，零 shadowBlur）
    ctx.save();
    ctx.globalAlpha = 0.28;
    ctx.fillStyle = M3.wantedActive ? '#ff4d5e' : '#2ef5c8';
    ctx.beginPath();
    ctx.arc(0, 0, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = M3.wantedActive ? '#ff6b7a' : '#2ef5c8';
    ctx.beginPath();
    ctx.arc(0, 0, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = '#eafffa';
    ctx.beginPath();
    ctx.arc(0, 0, 5.5, 0, Math.PI * 2);
    ctx.fill();

    // 倒计时大字
    ctx.textAlign = 'center';
    if (b.progress > 0) {
      var remain = Math.max(0, totalTime - b.progress);
      ctx.font = '800 22px "Segoe UI", sans-serif';
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.85)';
      ctx.strokeText(remain.toFixed(1) + 's', 0, -24);
      ctx.fillStyle = M3.wantedActive ? '#ff8a97' : '#8efce4';
      ctx.fillText(remain.toFixed(1) + 's', 0, -24);
    } else {
      ctx.font = '800 13px "Segoe UI","Microsoft YaHei",sans-serif';
      ctx.fillStyle = '#2ef5c8';
      ctx.fillText('撤离信标', 0, -22);
    }
    ctx.restore();
  }

  function drawCores(ctx, now) {
    var locked = G.Items.lockedTarget;
    var in2DC = !!(G.DimCinema && G.DimCinema.isIn2DMode && G.DimCinema.isIn2DMode());
    for (var i = 0; i < M3.cores.length; i++) {
      var core = M3.cores[i];
      var col = TIER_COLOR[core.tier];
      var bob = Math.sin(now * 3.4 + core.uid) * 3;
      var inLaneC = !in2DC || !G.DimCinema.isPointIn2DLane || G.DimCinema.isPointIn2DLane(core.y);
      var cyDraw = in2DC ? (inLaneC ? G.DimCinema.st.anchorY : (G.DimCinema.st.anchorY + (core.y - G.DimCinema.st.anchorY) * 0.15)) : core.y;

      if (core.tier === 'red' && G.Items.drawRedBeam) {
        G.Items.drawRedBeam(ctx, core.x, cyDraw, now);
      }

      // 自选核心（多层几何辉光 + 硬白边，零 shadowBlur）
      ctx.save();
      if (in2DC && !inLaneC) ctx.globalAlpha = 0.22;
      ctx.translate(core.x, cyDraw + bob);
      ctx.globalAlpha = 0.26;
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(0, -19);
      ctx.lineTo(19, 0);
      ctx.lineTo(0, 19);
      ctx.lineTo(-19, 0);
      ctx.closePath();
      ctx.fill();
      ctx.globalAlpha = (in2DC && !inLaneC) ? 0.22 : 1;
      ctx.fillStyle = col;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(0, -13);
      ctx.lineTo(13, 0);
      ctx.lineTo(0, 13);
      ctx.lineTo(-13, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#101622';
      ctx.beginPath();
      ctx.arc(0, 0, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      if (G.state === 'PLAYING' && locked && locked.kind === 'core' && locked.target === core) {
        G.Items.drawCornerFrame(ctx, core.x, cyDraw + bob, col, 19, now);
        var txt = TIER_NAME[core.tier] + '色自选核心 · 按 E 开启三选一';
        ctx.save();
        ctx.font = '800 12px "Segoe UI","Microsoft YaHei",sans-serif';
        var tw = ctx.measureText(txt).width;
        ctx.fillStyle = 'rgba(10, 14, 22, 0.92)';
        ctx.strokeStyle = col;
        ctx.lineWidth = 1.3;
        ctx.fillRect(core.x - tw * 0.5 - 9, cyDraw + 24, tw + 18, 22);
        ctx.strokeRect(core.x - tw * 0.5 - 9, cyDraw + 24, tw + 18, 22);
        ctx.fillStyle = col;
        ctx.textAlign = 'center';
        ctx.fillText(txt, core.x, cyDraw + 39);
        ctx.restore();
      }
    }
  }

  function drawPendingAirdrops(ctx) {
    var now = (G.game && G.game.elapsed) || 0;
    for (var i = 0; i < M3.pendingAirdrops.length; i++) {
      var drop = M3.pendingAirdrops[i];
      if (G.Scene && G.Scene.drawPendingAirdrop) {
        G.Scene.drawPendingAirdrop(ctx, drop, now);
        continue;
      }
      var isAmbush = drop.kind === 'ambush';
      var ratio = U.clamp(drop.timer / drop.maxTimer, 0, 1);
      var outerR = isAmbush ? 30 : 46;
      var innerR = (isAmbush ? 8 : 10) + (outerR - (isAmbush ? 8 : 10)) * ratio;

      ctx.save();
      ctx.translate(drop.x, drop.y);
      ctx.fillStyle = isAmbush ? 'rgba(255, 154, 61, 0.16)' : 'rgba(255, 54, 84, 0.14)';
      ctx.beginPath();
      ctx.arc(0, 0, outerR, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = isAmbush ? 'rgba(255, 154, 61, 0.6)' : 'rgba(255, 77, 94, 0.55)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, outerR, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = isAmbush ? '#ff9a3d' : '#ff4d5e';
      ctx.lineWidth = isAmbush ? 2.6 : 3;
      ctx.beginPath();
      ctx.arc(0, 0, innerR, 0, Math.PI * 2);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(-7, 0); ctx.lineTo(7, 0);
      ctx.moveTo(0, -7); ctx.lineTo(0, 7);
      ctx.stroke();

      ctx.font = '800 12px "Segoe UI","Microsoft YaHei",sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = isAmbush ? '#ffd45a' : '#ff8a97';
      ctx.fillText(isAmbush ? '伏击' : '空投追猎', 0, -outerR - 6);
      ctx.restore();
    }
  }

  M3.drawGround = function (ctx) {
    var now = (G.game && G.game.elapsed) || 0;
    drawFurnace(ctx, now);
    drawBeacon(ctx, now);
    if (G.state === 'PLAYING' && M3.beacon && !M3.beacon.completed && G.M14 && G.M14.isNearPortal && G.M14.isNearPortal()) {
      var locked = !!(G.M14.isPortalEscapeLocked && G.M14.isPortalEscapeLocked());
      var ocSt = G.M14.getOverclockState ? G.M14.getOverclockState() : null;
      var tip = locked
        ? ('超频倒计时 ' + (ocSt ? ocSt.timer.toFixed(1) : '0.0') + 's · [E]/[H] 已锁定')
        : ('[E] 1.0x撤离 · ' + (ocSt && ocSt.completed ? '已完成超频(×1.8)' : '[G] 超频25s(×1.8+红装)') + ' · [H] 下潜下关');
      ctx.save();
      ctx.font = '800 12px "Segoe UI","Microsoft YaHei",sans-serif';
      var ptw = Math.max(240, ctx.measureText(tip).width + 20);
      var ptx = M3.beacon.x - ptw * 0.5;
      var pty = M3.beacon.y - 62;
      ctx.fillStyle = 'rgba(10, 13, 18, 0.94)';
      ctx.fillRect(ptx, pty, ptw, 24);
      ctx.strokeStyle = locked ? '#ff4d5e' : '#ffd166';
      ctx.lineWidth = 2;
      ctx.strokeRect(ptx, pty, ptw, 24);
      ctx.fillStyle = locked ? '#ff8a97' : '#ffd166';
      ctx.textAlign = 'center';
      ctx.fillText(tip, M3.beacon.x, pty + 16);
      ctx.restore();
    }
    drawPendingAirdrops(ctx);
    drawCores(ctx, now);
  };

  M3.drawEntities = function (ctx) {
    for (var i = 0; i < M3.raiders.length; i++) {
      var rd = M3.raiders[i];
      if (!rd || rd.dead) continue;
      if (G.DimCinema && G.DimCinema.isPaperFrozen && G.DimCinema.isPaperFrozen(rd)) {
        var rp = G.DimCinema.worldToVisual(rd.x, rd.y, rd.z || 0);
        G.DimCinema.drawPaperCard(ctx, rp.x, rp.y, rd.radius || 17, rd.uid || i, false);
      } else {
        rd.draw(ctx);
      }
    }
  };

  function drawOffscreenArrow(ctx, wx, wy, color, label) {
    var vw = G.game.viewW;
    var vh = G.game.viewH;
    var sx = wx - G.game.camera.x + vw * 0.5;
    var sy = wy - G.game.camera.y + vh * 0.5;
    if (sx >= 24 && sx <= vw - 24 && sy >= 24 && sy <= vh - 24) return;

    var cx = vw * 0.5;
    var cy = vh * 0.5;
    var ang = Math.atan2(sy - cy, sx - cx);
    var pad = 42;
    var rx = (vw * 0.5 - pad) / Math.max(0.001, Math.abs(Math.cos(ang)));
    var ry = (vh * 0.5 - pad) / Math.max(0.001, Math.abs(Math.sin(ang)));
    var dist = Math.min(rx, ry);
    var ax = cx + Math.cos(ang) * dist;
    var ay = cy + Math.sin(ang) * dist;

    ctx.save();
    ctx.translate(ax, ay);
    ctx.rotate(ang);
    ctx.fillStyle = color;
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.78)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(11, 0);
    ctx.lineTo(-7, -7);
    ctx.lineTo(-4, 0);
    ctx.lineTo(-7, 7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    if (label) {
      ctx.save();
      ctx.font = '700 11px "Segoe UI","Microsoft YaHei",sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.85)';
      ctx.strokeText(label, ax - Math.cos(ang) * 18, ay - Math.sin(ang) * 18 + 4);
      ctx.fillStyle = color;
      ctx.fillText(label, ax - Math.cos(ang) * 18, ay - Math.sin(ang) * 18 + 4);
      ctx.restore();
    }
  }

  M3.drawScreenOverlay = function (ctx) {
    if (G.state !== 'PLAYING') return;
    var vw = G.game.viewW;
    var vh = G.game.viewH;

    // 红光通缉边缘脉冲
    if (M3.wantedActive) {
      var pulse = 0.22 + Math.abs(Math.sin(((G.game && G.game.elapsed) || 0) * 4.2)) * 0.26;
      var grad = ctx.createRadialGradient(
        vw * 0.5, vh * 0.5, Math.min(vw, vh) * 0.34,
        vw * 0.5, vh * 0.5, Math.hypot(vw, vh) * 0.55
      );
      grad.addColorStop(0, 'rgba(255, 40, 64, 0)');
      grad.addColorStop(1, 'rgba(255, 40, 64, ' + pulse.toFixed(2) + ')');
      ctx.save();
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, vw, vh);
      ctx.restore();
    }

    // 边缘方向小箭头（撤离/下潜信标超大醒目带距离提示，2D 模式下仍明确指引）
    if (M3.furnace) {
      drawOffscreenArrow(ctx, M3.furnace.x, M3.furnace.y, '#ffae34', '熔炉');
    }
    if (M3.beacon && !M3.beacon.completed) {
      var pNow = G.game && G.game.player;
      var distB = pNow ? Math.round(U.dist(pNow.x, pNow.y, M3.beacon.x, M3.beacon.y)) : 0;
      var in2DA = !!(G.DimCinema && G.DimCinema.isIn2DMode && G.DimCinema.isIn2DMode());
      var arrowY = in2DA ? G.DimCinema.st.anchorY : M3.beacon.y;
      drawOffscreenArrow(ctx, M3.beacon.x, arrowY, '#2ef5c8', '撤离/下潜 ' + distB + 'm');
    }
    // 残敌追踪箭头：本波已刷完且全场活敌 <= 3 只时指引方向，避免大地图瞎找
    if (G.game && G.game.player && (G.game.waveRemainingToSpawn || 0) <= 0 && G.game.enemies && G.game.enemies.length > 0 && G.game.enemies.length <= 3) {
      var pTrack = G.game.player;
      for (var ti = 0; ti < G.game.enemies.length; ti++) {
        var te = G.game.enemies[ti];
        if (!te || te.dead || te.isBoss || te.isVoidMirror) continue;
        var dRem = Math.round(U.dist(pTrack.x, pTrack.y, te.x, te.y));
        drawOffscreenArrow(ctx, te.x, te.y, '#ff9a3d', '残敌 ' + dRem + 'm');
      }
    }
    for (var i = 0; i < M3.raiders.length; i++) {
      var r = M3.raiders[i];
      if (r.dead) continue;
      var hasRed = G.Items.tierCounts(r.inventory).red > 0;
      if (hasRed || r.state === 'HUNT_EXTRACTION') {
        drawOffscreenArrow(ctx, r.x, r.y, '#ff4d5e', r.state === 'HUNT_EXTRACTION' ? '追猎' : '红货');
      }
    }
  };

  // ==================== 弹窗按钮事件绑定（点击即 blur()） ====================
  if (dom.furnaceConfirm) {
    dom.furnaceConfirm.addEventListener('click', function () {
      dom.furnaceConfirm.blur();
      confirmFurnace();
    });
  }
  if (dom.furnaceClose) {
    dom.furnaceClose.addEventListener('click', function () {
      dom.furnaceClose.blur();
      M3.closeFurnace();
    });
  }
  if (dom.coreClose) {
    dom.coreClose.addEventListener('click', function () {
      dom.coreClose.blur();
      M3.closeCorePick();
    });
  }
  if (dom.extractContinue) {
    dom.extractContinue.addEventListener('click', function () {
      dom.extractContinue.blur();
      if (G.Protocols && G.Protocols.openPick) {
        dom.extractOverlay.classList.add('hidden');
        G.Protocols.openPick(
          function (picked) { continueDeepDive(picked); },
          function () { if (G.state === 'EXTRACTED') dom.extractOverlay.classList.remove('hidden'); }
        );
      } else {
        continueDeepDive(null);
      }
    });
  }
  if (dom.extractNewRun) {
    dom.extractNewRun.addEventListener('click', function () {
      dom.extractNewRun.blur();
      if (G.M15 && G.M15.resolveRouletteIfSpinning) G.M15.resolveRouletteIfSpinning();
      dom.extractOverlay.classList.add('hidden');
      var summary = G.Stash ? G.Stash.settleExtraction() : null;
      if (G.MetaUI) G.MetaUI.enterLobby(summary);
      else G.game.reset();
    });
  }
})();
