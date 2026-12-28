(function () {
  var G = (window.G = window.G || {});
  var U = G.Util;
  var INK = '#070a12';

  var TIER_COLOR = { white: '#f2f6ff', green: '#4dff88', red: '#ff4d5e' };
  var TIER_NAME = { white: '白', green: '绿', red: '红' };

  var Shrines = (G.Shrines = {
    list: [],
    mountainCount: 0,
    interactCd: 0,
    redPrinterChecked: false
  });

  function cfg() {
    return (G.CFG && G.CFG.shrines) || {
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
      redPrinterChance: 0.30,
      printerDropDist: 52
    };
  }

  function pickFrom(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
  }

  function isBlockedByScene(x, y, pad) {
    var obs = G.Scene && G.Scene.obstacles;
    if (!obs || !obs.length) return false;
    for (var i = 0; i < obs.length; i++) {
      var o = obs[i];
      if (!o) continue;
      if (o.r != null) {
        if (U.dist(x, y, o.x, o.y) < o.r + pad) return true;
      } else if (o.w != null && o.h != null) {
        var cx = U.clamp(x, o.x, o.x + o.w);
        var cy = U.clamp(y, o.y, o.y + o.h);
        if (U.dist(x, y, cx, cy) < pad) return true;
      }
    }
    return false;
  }

  function isSpotSafe(x, y, minGap, extraList) {
    var w = G.CFG.world;
    var p = G.game && G.game.player;
    var spawnX = w.width * 0.5;
    var spawnY = w.height * 0.5;
    if (U.dist(x, y, spawnX, spawnY) < minGap) return false;
    if (p && U.dist(x, y, p.x, p.y) < minGap) return false;
    if (G.M3 && G.M3.furnace && U.dist(x, y, G.M3.furnace.x, G.M3.furnace.y) < minGap) return false;
    if (G.M3 && G.M3.beacon && U.dist(x, y, G.M3.beacon.x, G.M3.beacon.y) < minGap) return false;
    var chests = (G.game && G.game.chests) || [];
    for (var ci = 0; ci < chests.length; ci++) {
      if (U.dist(x, y, chests[ci].x, chests[ci].y) < minGap) return false;
    }
    var arr = extraList || Shrines.list;
    for (var si = 0; si < arr.length; si++) {
      if (U.dist(x, y, arr[si].x, arr[si].y) < minGap) return false;
    }
    if (isBlockedByScene(x, y, 48)) return false;
    return true;
  }

  function findSafeSpot(existing) {
    var c = cfg();
    var w = G.CFG.world;
    var cx = w.width * 0.5;
    var cy = w.height * 0.5;
    var inset = c.inset || 240;
    var minGap = c.minGap || 260;

    for (var attempt = 0; attempt < 64; attempt++) {
      var ang = Math.random() * Math.PI * 2;
      var dist = U.rand(c.minCenterDist || 420, c.maxCenterDist || 1250);
      var x = U.clamp(cx + Math.cos(ang) * dist, inset, w.width - inset);
      var y = U.clamp(cy + Math.sin(ang) * dist, inset, w.height - inset);
      if (isSpotSafe(x, y, minGap, existing)) return { x: x, y: y };
    }

    for (var fb = 0; fb < 32; fb++) {
      var fx = U.rand(inset, w.width - inset);
      var fy = U.rand(inset, w.height - inset);
      if (isSpotSafe(fx, fy, 190, existing)) return { x: fx, y: fy };
    }

    return {
      x: U.clamp(cx + 520, inset, w.width - inset),
      y: U.clamp(cy - 340, inset, w.height - inset)
    };
  }

  function pickPrinterTargetDef(tier) {
    var pool = (G.Items && G.Items.MOD_POOL && G.Items.MOD_POOL[tier]) || [];
    if (!pool.length) return null;
    return pickFrom(pool);
  }

  function pushShrine(kind, opts, list) {
    var pos = findSafeSpot(list);
    var s = {
      kind: kind,
      x: pos.x,
      y: pos.y,
      radius: kind === 'printer' ? 28 : 26,
      usesLeft: opts.usesLeft,
      maxUses: opts.maxUses || opts.usesLeft,
      tier: opts.tier || null,
      targetDef: opts.targetDef || null
    };
    list.push(s);
    return s;
  }

  function spawnBatch(allowRedPrinter, keepMountainCount) {
    var c = cfg();
    var list = [];
    var mUsed = keepMountainCount ? Math.min(c.mountainMax || 3, Shrines.mountainCount || 0) : 0;
    var mLeft = Math.max(0, (c.mountainMax || 3) - mUsed);

    pushShrine('mountain', { usesLeft: mLeft, maxUses: c.mountainMax || 3 }, list);

    var whiteDef = pickPrinterTargetDef('white');
    if (whiteDef) pushShrine('printer', { tier: 'white', targetDef: whiteDef, usesLeft: c.printerMax || 3, maxUses: c.printerMax || 3 }, list);

    var greenDef = pickPrinterTargetDef('green');
    if (greenDef) pushShrine('printer', { tier: 'green', targetDef: greenDef, usesLeft: c.printerMax || 3, maxUses: c.printerMax || 3 }, list);

    pushShrine('lunar', { usesLeft: c.lunarMax || 2, maxUses: c.lunarMax || 2 }, list);

    if (allowRedPrinter && Math.random() < (c.redPrinterChance || 0.30)) {
      var redDef = pickPrinterTargetDef('red');
      if (redDef) pushShrine('printer', { tier: 'red', targetDef: redDef, usesLeft: c.printerMax || 3, maxUses: c.printerMax || 3 }, list);
    }

    Shrines.list = list;
  }

  // 严格 5 级选材优先级：物资包未保 > 战备叠层(stacks>1) > 物资包已保 > 战备单件未保 > 战备单件已保
  function pickPrinterMaterial(tier, targetId) {
    if (!G.game || !G.game.inventory) return null;
    var inv = G.game.inventory;
    var pack = inv.pack || [];
    var combat = inv.combatMods || [];

    function eligible(it) {
      if (!it || it.category !== 'mod') return false;
      if ((it.tier || it.quality) !== tier) return false;
      if (it.id === targetId) return false;
      if ((it.overclock || 0) !== 0) return false;
      return true;
    }

    var i;
    for (i = 0; i < pack.length; i++) {
      if (eligible(pack[i]) && !pack[i].insured) return { item: pack[i], list: pack, src: 'pack' };
    }
    for (i = 0; i < combat.length; i++) {
      if (eligible(combat[i]) && (combat[i].stacks || 1) > 1) return { item: combat[i], list: combat, src: 'combat' };
    }
    for (i = 0; i < pack.length; i++) {
      if (eligible(pack[i]) && !!pack[i].insured) return { item: pack[i], list: pack, src: 'pack' };
    }
    for (i = 0; i < combat.length; i++) {
      if (eligible(combat[i]) && (combat[i].stacks || 1) <= 1 && !combat[i].insured) return { item: combat[i], list: combat, src: 'combat' };
    }
    for (i = 0; i < combat.length; i++) {
      if (eligible(combat[i]) && (combat[i].stacks || 1) <= 1 && !!combat[i].insured) return { item: combat[i], list: combat, src: 'combat' };
    }
    return null;
  }

  function shrineDist2DAware(p, s) {
    var in2D = !!(G.DimCinema && G.DimCinema.isIn2DMode && G.DimCinema.isIn2DMode());
    if (!in2D) return U.dist(p.x, p.y, s.x, s.y);
    if (G.DimCinema.isPointIn2DLane && !G.DimCinema.isPointIn2DLane(s.y)) return Infinity;
    return Math.abs(p.x - s.x);
  }

  function getShrineVisualY(s) {
    var cine = G.DimCinema;
    if (cine && cine.isIn2DMode && cine.isIn2DMode()) {
      var inL = !cine.isPointIn2DLane || cine.isPointIn2DLane(s.y);
      return inL ? cine.st.anchorY : (cine.st.anchorY + (s.y - cine.st.anchorY) * 0.15);
    }
    return s.y;
  }

  function findNearestShrine() {
    var p = G.game && G.game.player;
    if (!p) return null;
    var r = cfg().interactRadius || 110;
    var best = null;
    var bestD = r;
    for (var i = 0; i < Shrines.list.length; i++) {
      var s = Shrines.list[i];
      var d = shrineDist2DAware(p, s);
      if (d <= bestD) {
        bestD = d;
        best = s;
      }
    }
    return best;
  }

  function getSafePrinterDropPos(shrine) {
    var w = G.CFG.world;
    var dist = cfg().printerDropDist || 52;
    var baseAng = Math.PI * 0.5;
    for (var i = 0; i < 8; i++) {
      var ang = baseAng + (Math.PI * 0.25) * i;
      var x = U.clamp(shrine.x + Math.cos(ang) * dist, 120, w.width - 120);
      var y = U.clamp(shrine.y + Math.sin(ang) * dist, 120, w.height - 120);
      if (!isBlockedByScene(x, y, 20)) return { x: x, y: y, ang: ang };
    }
    return {
      x: U.clamp(shrine.x, 120, w.width - 120),
      y: U.clamp(shrine.y + dist, 120, w.height - 120),
      ang: baseAng
    };
  }

  Shrines.reset = function () {
    Shrines.list = [];
    Shrines.mountainCount = 0;
    Shrines.interactCd = 0;
    Shrines.redPrinterChecked = false;
    spawnBatch(false, false);
  };

  Shrines.respawnForDeepDive = function () {
    Shrines.interactCd = 0;
    Shrines.redPrinterChecked = true;
    spawnBatch(true, true);
  };

  Shrines.onWaveStart = function (waveNum) {
    var c = cfg();
    if (waveNum >= (c.redPrinterWave || 4) && !Shrines.redPrinterChecked) {
      Shrines.redPrinterChecked = true;
      if (Math.random() < (c.redPrinterChance || 0.30)) {
        var redDef = pickPrinterTargetDef('red');
        if (redDef) {
          pushShrine('printer', { tier: 'red', targetDef: redDef, usesLeft: c.printerMax || 3, maxUses: c.printerMax || 3 }, Shrines.list);
          if (G.game && G.game.spawnPlayerText) {
            G.game.spawnPlayerText('★ 战区出现红色 3D 打印机：' + redDef.name, '#ff4d5e', 15);
          }
        }
      }
    }
  };

  Shrines.consumeMountainStacks = function () {
    var n = Math.max(0, Math.floor(Shrines.mountainCount || 0));
    Shrines.mountainCount = 0;
    var mMax = cfg().mountainMax || 3;
    for (var i = 0; i < Shrines.list.length; i++) {
      if (Shrines.list[i].kind === 'mountain') {
        Shrines.list[i].usesLeft = mMax;
      }
    }
    return n;
  };

  Shrines.update = function (dt) {
    if (Shrines.interactCd > 0) Shrines.interactCd = Math.max(0, Shrines.interactCd - dt);
  };

  Shrines.tryInteract = function () {
    if (G.state !== 'PLAYING' || Shrines.interactCd > 0) return false;
    var s = findNearestShrine();
    if (!s) return false;
    var p = G.game && G.game.player;
    if (!p) return false;
    var c = cfg();

    if (s.kind === 'mountain') {
      if (G.BossRadar && G.BossRadar.hasActiveBoss && G.BossRadar.hasActiveBoss()) {
        if (G.game.spawnPlayerText) G.game.spawnPlayerText('Boss 存活中，山之祭坛已封印', '#c46bff', 14);
        Shrines.interactCd = 0.25;
        return false;
      }
      if (s.usesLeft <= 0 || Shrines.mountainCount >= (c.mountainMax || 3)) return false;
      Shrines.mountainCount += 1;
      s.usesLeft -= 1;
      Shrines.interactCd = c.interactCd || 0.45;
      G.game.spawnParticles(s.x, s.y, '#c46bff', 18, 260);
      if (G.SFX) G.SFX.play('shrine');
      if (G.game.spawnPlayerText) {
        G.game.spawnPlayerText('山之挑战 ×' + Shrines.mountainCount + '！下轮 Boss 必额外掉 ' + Shrines.mountainCount + ' 件红装', '#d89bff', 16);
      }
      return true;
    }

    if (s.kind === 'printer') {
      if (s.usesLeft <= 0 || !s.targetDef) return false;
      var mat = pickPrinterMaterial(s.tier, s.targetDef.id);
      if (!mat) {
        if (G.game.spawnPlayerText) {
          G.game.spawnPlayerText('缺少同阶非同名且未超频模组', '#ff8a97', 14);
        }
        Shrines.interactCd = 0.25;
        return false;
      }
      var matName = mat.item.name;
      if (G.Items && G.Items.consumeOneModStack) {
        G.Items.consumeOneModStack(mat.item, mat.list);
      }
      if (G.Items && G.Items.recalcStats) G.Items.recalcStats();
      s.usesLeft -= 1;
      Shrines.interactCd = c.interactCd || 0.45;

      var outPos = getSafePrinterDropPos(s);
      var outItem = G.Items.createItem(s.targetDef, { stacks: 1, insured: false, overclock: 0 });
      G.Items.spawnDrop(outItem, outPos.x, outPos.y, outPos.ang, {
        instant: true,
        isFreshLoot: false
      });
      G.game.spawnParticles(outPos.x, outPos.y, TIER_COLOR[s.tier] || '#4ef2ff', 14, 210);
      if (G.SFX) G.SFX.play('printer');
      if (G.game.spawnPlayerText) {
        G.game.spawnPlayerText('献祭「' + matName + '」→ 打印「' + s.targetDef.name + '」', TIER_COLOR[s.tier] || '#4ef2ff', 15);
      }
      return true;
    }

    if (s.kind === 'lunar') {
      if (s.usesLeft <= 0) return false;
      p.glassStacks = (p.glassStacks || 0) + 1;
      s.usesLeft -= 1;
      Shrines.interactCd = c.interactCd || 0.45;
      if (G.Items && G.Items.recalcStats) G.Items.recalcStats();
      if (G.game.syncHUD) G.game.syncHUD();
      var gDmg = Math.min(c.glassMaxMult || 64, Math.pow(2, p.glassStacks));
      G.game.spawnParticles(s.x, s.y, '#9beeff', 18, 250);
      if (G.SFX) G.SFX.play('glass');
      if (G.game.spawnPlayerText) {
        G.game.spawnPlayerText('玻璃刀 ×' + p.glassStacks + '！全伤 ' + gDmg + 'x · 血盾减半', '#9beeff', 16);
      }
      return true;
    }

    return false;
  };

  function drawTooltipBox(ctx, x, y, text, borderColor, textColor) {
    ctx.save();
    ctx.font = '800 12px "Segoe UI","Microsoft YaHei",sans-serif';
    var tw = ctx.measureText(text).width;
    var bw = tw + 18;
    var bh = 26;
    var bx = x - bw * 0.5;
    var by = y - 58;
    ctx.beginPath();
    ctx.moveTo(bx + 6, by);
    ctx.lineTo(bx + bw, by);
    ctx.lineTo(bx + bw, by + bh - 6);
    ctx.lineTo(bx + bw - 6, by + bh);
    ctx.lineTo(bx, by + bh);
    ctx.lineTo(bx, by + 6);
    ctx.closePath();
    ctx.fillStyle = 'rgba(10, 14, 22, 0.94)';
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.5;
    ctx.stroke();
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.fillStyle = textColor || borderColor;
    ctx.textAlign = 'center';
    ctx.fillText(text, x, by + 17);
    ctx.restore();
  }

  function drawMountain(ctx, s, t, bossLocked) {
    var active = s.usesLeft > 0 && !bossLocked;
    var col = active ? '#c46bff' : '#586075';
    var pulse = active ? (0.55 + Math.sin(t * 4.2) * 0.35) : 0.2;
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.fillStyle = 'rgba(4, 6, 12, 0.5)';
    ctx.beginPath(); ctx.ellipse(0, 18, 28, 11, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = INK; ctx.lineWidth = 2.6;
    ctx.fillStyle = active ? '#2b1840' : '#1b202b';
    ctx.beginPath(); ctx.moveTo(-22, 16); ctx.lineTo(-14, -22); ctx.lineTo(-4, -8); ctx.lineTo(4, -8); ctx.lineTo(14, -22); ctx.lineTo(22, 16); ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = col;
    ctx.globalAlpha = pulse;
    ctx.beginPath(); ctx.moveTo(0, -14); ctx.lineTo(7, -1); ctx.lineTo(0, 10); ctx.lineTo(-7, -1); ctx.closePath(); ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = col; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.arc(0, 0, 32, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }

  function drawPrinter(ctx, s, t) {
    var active = s.usesLeft > 0;
    var col = active ? (TIER_COLOR[s.tier] || '#4ef2ff') : '#556072';
    var bob = Math.sin(t * 3.4 + s.x) * 2.5;
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.fillStyle = 'rgba(4, 6, 12, 0.5)';
    ctx.beginPath(); ctx.ellipse(0, 18, 30, 12, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#1b2638'; ctx.strokeStyle = INK; ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(-20, -10); ctx.lineTo(20, -10); ctx.lineTo(24, 14); ctx.lineTo(-24, 14); ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = active ? '#283952' : '#181e29';
    ctx.fillRect(-16, -6, 32, 12);
    ctx.fillStyle = col;
    ctx.fillRect(-20, -12, 40, 4);
    if (active) {
      ctx.beginPath(); ctx.moveTo(0, -28 + bob); ctx.lineTo(9, -19 + bob); ctx.lineTo(0, -10 + bob); ctx.lineTo(-9, -19 + bob); ctx.closePath();
      ctx.fillStyle = col; ctx.fill();
      ctx.strokeStyle = INK; ctx.lineWidth = 1.8; ctx.stroke();
    }
    for (var i = 0; i < (s.maxUses || 3); i++) {
      ctx.fillStyle = i < s.usesLeft ? col : '#2a3342';
      ctx.fillRect(-12 + i * 10, 8, 6, 4);
    }
    ctx.restore();
  }

  function drawLunar(ctx, s, t) {
    var active = s.usesLeft > 0;
    var col = active ? '#9beeff' : '#556072';
    var bob = Math.sin(t * 3.8) * 3;
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.fillStyle = 'rgba(4, 6, 12, 0.5)';
    ctx.beginPath(); ctx.ellipse(0, 18, 25, 10, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = active ? '#182c3f' : '#1a202b'; ctx.strokeStyle = INK; ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.arc(0, 2, 18, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = col; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.arc(0, 2, 12, 0.3, Math.PI * 1.65); ctx.stroke();
    if (active) {
      ctx.beginPath(); ctx.moveTo(0, -24 + bob); ctx.lineTo(7, -8 + bob); ctx.lineTo(0, 4 + bob); ctx.lineTo(-7, -8 + bob); ctx.closePath();
      ctx.fillStyle = '#d4f8ff'; ctx.fill();
      ctx.strokeStyle = INK; ctx.lineWidth = 1.8; ctx.stroke();
    }
    ctx.restore();
  }

  Shrines.drawGround = function (ctx) {
    if (!Shrines.list.length) return;
    var t = (G.game && G.game.elapsed) || 0;
    var bossLocked = !!(G.BossRadar && G.BossRadar.hasActiveBoss && G.BossRadar.hasActiveBoss());
    var in2D = !!(G.DimCinema && G.DimCinema.isIn2DMode && G.DimCinema.isIn2DMode());

    for (var i = 0; i < Shrines.list.length; i++) {
      var s = Shrines.list[i];
      var inLane = !in2D || !G.DimCinema.isPointIn2DLane || G.DimCinema.isPointIn2DLane(s.y);
      var origY = s.y;
      if (in2D) s.y = getShrineVisualY(s);
      ctx.save();
      if (in2D && !inLane) ctx.globalAlpha = 0.2;
      if (s.kind === 'mountain') drawMountain(ctx, s, t, bossLocked);
      else if (s.kind === 'printer') drawPrinter(ctx, s, t);
      else if (s.kind === 'lunar') drawLunar(ctx, s, t);
      ctx.restore();
      if (in2D) s.y = origY;
    }

    if (G.state === 'PLAYING' && !(G.Items && G.Items.lockedTarget)) {
      var near = findNearestShrine();
      if (near) {
        var ny = in2D ? getShrineVisualY(near) : near.y;
        if (near.kind === 'mountain') {
          if (bossLocked) drawTooltipBox(ctx, near.x, ny, '山之祭坛已封印（Boss 存活中）', '#7b879c', '#cfd9ea');
          else if (near.usesLeft > 0) drawTooltipBox(ctx, near.x, ny, '[E] 山之挑战（强化下轮Boss + 必掉红装 · 剩' + near.usesLeft + '次）', '#c46bff', '#e9caff');
          else drawTooltipBox(ctx, near.x, ny, '山之祭坛已耗尽（下轮重置）', '#586075', '#9aa6bc');
        } else if (near.kind === 'printer') {
          var col = TIER_COLOR[near.tier] || '#4ef2ff';
          var tName = near.targetDef ? near.targetDef.name : '模组';
          if (near.usesLeft <= 0) {
            drawTooltipBox(ctx, near.x, ny, '3D 打印机已耗尽（' + tName + '）', '#586075', '#9aa6bc');
          } else {
            var mat = pickPrinterMaterial(near.tier, near.targetDef ? near.targetDef.id : '');
            if (mat) {
              drawTooltipBox(ctx, near.x, ny, '[E] 献祭「' + mat.item.name + '」→ 打印「' + tName + '」(剩' + near.usesLeft + '次)', col, '#f4f8ff');
            } else {
              drawTooltipBox(ctx, near.x, ny, '打印机「' + tName + '」需同阶非同名且未超频模组(剩' + near.usesLeft + '次)', col, '#ffd1d6');
            }
          }
        } else if (near.kind === 'lunar') {
          if (near.usesLeft > 0) drawTooltipBox(ctx, near.x, ny, '[E] 玻璃刀：全伤×2 / 最大血盾×0.5（剩' + near.usesLeft + '次）', '#9beeff', '#dff9ff');
          else drawTooltipBox(ctx, near.x, ny, '月球腐化舱已耗尽', '#586075', '#9aa6bc');
        }
      }
    }
  };
})();
