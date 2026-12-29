/* js/portfolio_suite.js — Tencent IEG 策划作品集旗舰套件：
 *  1) 45 秒无字交互式高光引导（FTUE：控时闪弹 → 2D全图坍缩烤红箱 → 回3D停坍缩收割 → 1D斗牛破防）
 *  2) 三态维度拆招标杆 Boss「全维解构者 · OMNI-ARCHITECT」（2D跳躲扫地红浪 / 1D斗牛打断蓄力斩 / 主动坍缩速熔镜像分身）
 *  3) 局内折叠式「IEG 评审速览工具」+ 实时体验遥测 + 大厅「一页纸策划设计复盘」弹窗
 * 严格红线：纯 ES5、零 shadowBlur、零 setTimeout/setInterval、零 performance.now、零 delete、ctx.save/restore 严格配对 */
(function () {
  'use strict';

  var G = (window.G = window.G || {});
  var U = G.Util;
  var FTUE_KEY = 'relic_ftue_done_v1';

  // ==================== 1. 45s 交互式高光引导状态 ====================
  var ftue = {
    active: false,
    forceNext: false,
    step: 0,           // 0=控时移动, 1=2D坍缩烤箱, 2=回3D停坍缩开箱, 3=1D斗牛, 4=完成
    stepTimer: 0,
    moveAccum: 0,
    in2DAccum: 0,
    chestRef: null,
    eliteRef: null,
    arrowX: 0,
    arrowY: 0,
    hasArrow: false,
    clock: 0,
    chestsOpenedBase: 0
  };

  // ==================== 2. 全维解构者 Boss 状态 ====================
  var bossSt = {
    ent: null,
    decoys: [],
    spawnedThisRun: false,
    sweepWave: null,      // { active, x, y, r, maxR, hitDone, dodged }
    verdictPulse: null,   // { active, x, y, r, maxR }
    bannerText: '',
    bannerCol: '#38bdf8',
    bannerTimer: 0,
    clock: 0
  };

  var reviewOpen = false;
  var uiSyncTimer = 0;
  var _bossPt = { x: 0, y: 0 };
  var _decoyPt = { x: 0, y: 0 };

  function isFtueCompletedBefore() {
    try {
      return !!(window.localStorage && window.localStorage.getItem(FTUE_KEY) === '1');
    } catch (e) {
      return false;
    }
  }

  function markFtueDone() {
    try {
      if (window.localStorage) window.localStorage.setItem(FTUE_KEY, '1');
    } catch (e) {}
  }

  function startFtueNow() {
    var game = G.game;
    var p = game && game.player;
    if (!game || !p) return;
    ftue.active = true;
    ftue.step = 0;
    ftue.stepTimer = 0;
    ftue.moveAccum = 0;
    ftue.in2DAccum = 0;
    ftue.chestRef = null;
    ftue.eliteRef = null;
    ftue.hasArrow = false;
    ftue.chestsOpenedBase = (game.inventory && game.inventory.pack) ? game.inventory.pack.length : 0;

    // 发射一颗慢速教学红弹，让玩家一进局就直观体会「不动冻结、移动加速」
    if (G.Bullet && game.bullets) {
      var ang = Math.atan2(0, -1);
      var cueB = new G.Bullet(p.x + 250, p.y - 8, ang, 210, 8, 7.5, 4.5, false, 0);
      cueB.color = '#ff1e3c';
      game.bullets.push(cueB);
    }
    syncFtueUI();
  }

  function stopFtue(markDone) {
    ftue.active = false;
    ftue.hasArrow = false;
    ftue.chestRef = null;
    ftue.eliteRef = null;
    if (markDone) markFtueDone();
    syncFtueUI();
  }

  function advanceFtueStep(nextStep) {
    var game = G.game;
    var p = game && game.player;
    var w = G.CFG && G.CFG.world ? G.CFG.world : { width: 2160, height: 2160 };
    ftue.step = nextStep;
    ftue.stepTimer = 0;
    ftue.hasArrow = false;
    if (!game || !p) return;

    if (nextStep === 1) {
      // 在玩家正上方 225px（2D 截面外）放一个教学宝箱，进 2D 即可亲眼看它被全图坍缩烤红！
      var cx = U.clamp(p.x, 180, w.width - 180);
      var cy = U.clamp(p.y - 225, 160, w.height - 160);
      if (Math.abs(cy - p.y) < 165) cy = U.clamp(p.y + 225, 160, w.height - 160);
      var showcaseChest = { x: cx, y: cy, progress: 0, foldTime: 0, mutTier: 0, mutMult: 1.0, _ftueShowcase: true };
      game.chests.push(showcaseChest);
      ftue.chestRef = showcaseChest;
      ftue.arrowX = cx; ftue.arrowY = cy; ftue.hasArrow = true;
      ftue.in2DAccum = 0;
      if (G.SFX) G.SFX.play('uiClick');
    } else if (nextStep === 2) {
      if (ftue.chestRef && game.chests.indexOf(ftue.chestRef) !== -1) {
        ftue.arrowX = ftue.chestRef.x; ftue.arrowY = ftue.chestRef.y; ftue.hasArrow = true;
      }
      if (G.SFX) G.SFX.play('pickup');
    } else if (nextStep === 3) {
      // 在玩家右侧可视区生成一只展示精英，方便立刻按 [3] 拉入 1D 斗牛极坍缩
      var ex = U.clamp(p.x + 240, 140, w.width - 140);
      var ey = U.clamp(p.y, 140, w.height - 140);
      if (G.Enemy) {
        var el = new G.Enemy(ex, ey, 'melee', 1);
        el.isElite = true;
        el.maxHp = Math.min(el.maxHp, 160);
        el.hp = el.maxHp;
        game.enemies.push(el);
        ftue.eliteRef = el;
        ftue.arrowX = ex; ftue.arrowY = ey; ftue.hasArrow = true;
      }
      if (G.SFX) G.SFX.play('uiEquip');
    } else if (nextStep >= 4) {
      stopFtue(true);
      if (game.spawnPlayerText) {
        game.spawnPlayerText('★ 45s 核心循环掌握完毕！黑区烤宝 · 维度拆招 · 3:00 压哨撤离', '#10b981', 17);
      }
      if (G.SFX) G.SFX.play('redDrop');
      return;
    }
    syncFtueUI();
  }

  function updateFtue(dt, rawDt) {
    if (!ftue.active || G.state !== 'PLAYING' || !G.game || !G.game.player) return;
    ftue.clock += rawDt;
    ftue.stepTimer += rawDt;
    var p = G.game.player;
    var dim = (G.DimWar && G.DimWar.getDim) ? G.DimWar.getDim() : '3D';
    var spd = Math.hypot(p.vx || 0, p.vy || 0);

    if (ftue.step === 0) {
      if (spd > 30) ftue.moveAccum += rawDt;
      if (ftue.moveAccum >= 0.70 || ftue.stepTimer >= 6.5) {
        advanceFtueStep(1);
      }
    } else if (ftue.step === 1) {
      if (ftue.chestRef) {
        ftue.arrowX = ftue.chestRef.x;
        ftue.arrowY = ftue.chestRef.y;
        ftue.hasArrow = true;
      }
      if (dim === '2.5D') {
        ftue.in2DAccum += rawDt;
        // 教学阶段让展示宝箱在 2D 主动坍缩中加速烤红，让面试官 2 秒内亲眼看到白→琥珀→猩红大红蜕变！
        if (ftue.chestRef && G.game.chests.indexOf(ftue.chestRef) !== -1) {
          ftue.chestRef.foldTime = (ftue.chestRef.foldTime || 0) + rawDt * 6.5;
        }
        if (ftue.in2DAccum >= 2.1) {
          advanceFtueStep(2);
        }
      } else if (ftue.stepTimer >= 13.0) {
        advanceFtueStep(2);
      }
    } else if (ftue.step === 2) {
      var chestGone = !ftue.chestRef || G.game.chests.indexOf(ftue.chestRef) === -1;
      if (ftue.chestRef && !chestGone) {
        ftue.arrowX = ftue.chestRef.x;
        ftue.arrowY = ftue.chestRef.y;
        ftue.hasArrow = true;
      } else {
        ftue.hasArrow = false;
      }
      if (dim === '3D' && (chestGone || ftue.stepTimer >= 7.5)) {
        advanceFtueStep(3);
      } else if (ftue.stepTimer >= 12.0) {
        advanceFtueStep(3);
      }
    } else if (ftue.step === 3) {
      if (ftue.eliteRef && !ftue.eliteRef.dead) {
        ftue.arrowX = ftue.eliteRef.x;
        ftue.arrowY = ftue.eliteRef.y;
        ftue.hasArrow = true;
      } else {
        ftue.hasArrow = false;
      }
      if (dim === '1D' || (ftue.eliteRef && ftue.eliteRef.dead) || ftue.stepTimer >= 11.5) {
        advanceFtueStep(4);
      }
    }
  }

  function syncFtueUI() {
    var pill = document.getElementById('ftue-banner');
    var txt = document.getElementById('ftue-text');
    var stepEl = document.getElementById('ftue-step-tag');
    if (!pill || !txt) return;
    if (!ftue.active || G.state !== 'PLAYING') {
      pill.classList.add('hidden');
      return;
    }
    pill.classList.remove('hidden');
    if (stepEl) stepEl.textContent = (ftue.step + 1) + ' / 4';
    if (ftue.step === 0) {
      txt.textContent = '松手停止 = 冻结时间 · 移动 WASD 恢复流速并闪避红弹';
    } else if (ftue.step === 1) {
      txt.textContent = '按 [2] 进 2D 横版触发全图坍缩 → 将箭头宝箱烤成猩红大红！';
    } else if (ftue.step === 2) {
      txt.textContent = '按 [1] 回 3D 立即停止坍缩 → 冲向红箱收割并觉醒法则核心';
    } else {
      txt.textContent = '按 [3] 拉入 1D 斗牛（全图极坍缩）· 按 [Space] 擦身斩杀！';
    }
  }

  // ==================== 3. 标志性三态拆招 Boss：「全维解构者 · OMNI-ARCHITECT」 ====================
  function showBossBanner(text, col, dur) {
    bossSt.bannerText = text || '';
    bossSt.bannerCol = col || '#ff1e3c';
    bossSt.bannerTimer = dur || 2.6;
  }

  function clearDecoys() {
    for (var i = 0; i < bossSt.decoys.length; i++) {
      var d = bossSt.decoys[i];
      if (d && !d.dead) {
        d.hp = 0;
        d.dead = true;
      }
    }
    bossSt.decoys.length = 0;
  }

  function countAliveDecoys() {
    var c = 0;
    for (var i = bossSt.decoys.length - 1; i >= 0; i--) {
      var d = bossSt.decoys[i];
      if (!d || d.dead || d.hp <= 0) bossSt.decoys.splice(i, 1);
      else c++;
    }
    return c;
  }

  function spawnPrismDecoys(b) {
    var game = G.game;
    if (!game || !G.Enemy) return;
    clearDecoys();
    var w = G.CFG.world;
    for (var i = 0; i < 2; i++) {
      var ang = (i === 0 ? -Math.PI * 0.5 : Math.PI * 0.5) + (b.orbitAngle || 0);
      var dx = U.clamp(b.x + Math.cos(ang) * 235, 90, w.width - 90);
      var dy = U.clamp(b.y + Math.sin(ang) * 235, 90, w.height - 90);
      var dec = new G.Enemy(dx, dy, 'ranged', Math.max(2, game.wave || 2));
      dec.isOmniDecoy = true;
      dec.isElite = false;
      dec.radius = 18;
      dec.maxHp = 220;
      dec.hp = 220;
      dec.speed = 115;
      dec.color = '#f8fafc';
      dec.accent = '#38bdf8';
      dec._orbitIdx = i;
      dec._burnTick = 0;
      dec.update = function (dt, player) {
        if (!bossSt.ent || bossSt.ent.dead) { this.dead = true; return; }
        this.animTime = (this.animTime || 0) + dt;
        if (this.hitFlash > 0) this.hitFlash = Math.max(0, this.hitFlash - dt);
        var bRef = bossSt.ent;
        var a = (bRef.orbitAngle || 0) + this._orbitIdx * Math.PI;
        var tx = U.clamp(bRef.x + Math.cos(a) * 235, 80, G.CFG.world.width - 80);
        var ty = U.clamp(bRef.y + Math.sin(a) * 235, 80, G.CFG.world.height - 80);
        this.x += (tx - this.x) * Math.min(1, dt * 4.2);
        this.y += (ty - this.y) * Math.min(1, dt * 4.2);
        // 核心维度解法：处于玩家主动触发的 2D/1D 全图坍缩外域时，镜像分身承受 3× 超额坍缩熔毁！
        if (G.DimCollapse && G.DimCollapse.isDimFoldActive && G.DimCollapse.isDimFoldActive() && G.DimCollapse.getDistOutside(this.x, this.y) > 0) {
          this._burnTick += dt;
          if (this._burnTick >= 0.35) {
            this._burnTick = 0;
            var burn = Math.round(this.maxHp * 0.14);
            this.takeDamage(burn, 0, null, false, true);
            if (G.game && G.game.spawnText) G.game.spawnText(this.x, this.y - 22, '坍缩速熔 -' + burn, '#ff4d67', 12);
          }
        }
      };
      dec.draw = function (ctx) {
        var r = this.radius || 18;
        var dxV = this.x, dyV = this.y;
        if (G.DimCinema && G.DimCinema.worldToVisual && G.DimCinema.st && G.DimCinema.st.pitch < 0.999) {
          G.DimCinema.worldToVisual(this.x, this.y, this.z || 18, _decoyPt);
          dxV = _decoyPt.x; dyV = _decoyPt.y;
        }
        ctx.save();
        ctx.translate(dxV, dyV);
        ctx.rotate((this.animTime || 0) * 2.2);
        ctx.fillStyle = this.hitFlash > 0 ? '#ff1e3c' : '#f8fafc';
        ctx.strokeStyle = '#0ea5e9';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(0, -r); ctx.lineTo(r, 0); ctx.lineTo(0, r); ctx.lineTo(-r, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();

        // 简易血条
        var frac = U.clamp(this.hp / Math.max(1, this.maxHp), 0, 1);
        ctx.save();
        ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
        ctx.fillRect(dxV - 18, dyV - r - 12, 36, 4);
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(dxV - 18, dyV - r - 12, 36 * frac, 4);
        ctx.restore();
      };
      game.enemies.push(dec);
      bossSt.decoys.push(dec);
    }
  }

  function updateOmniBoss(b, dt, player) {
    if (!b || b.dead || !player) return;
    b.animTime = (b.animTime || 0) + dt;
    b.orbitAngle = (b.orbitAngle || 0) + dt * 0.95;
    if (b.hitFlash > 0) b.hitFlash = Math.max(0, b.hitFlash - dt);
    if (b.exposedTimer > 0) b.exposedTimer = Math.max(0, b.exposedTimer - dt);

    // 关键拆招 2：当 Boss 正在蓄力「猩红处决斩」时，玩家按 [3] 拉入 1D 斗牛，直接瞬间打断并进入 3.8s 破防 2.0x 易伤！
    var in1DTarget = !!(G.DimWar && G.DimWar.isDuelTarget && G.DimWar.isDuelTarget(b));
    if (in1DTarget && b.aiState === 'VERDICT_WINDUP') {
      b.aiState = 'STUNNED';
      b.aiTimer = 3.8;
      b.exposedTimer = 4.2;
      b.exposedMult = 2.0;
      if (G.game) {
        if (G.game.addHitstop) G.game.addHitstop(0.055);
        if (G.game.addShake) G.game.addShake(11);
        if (G.game.spawnParticles) G.game.spawnParticles(b.x, b.y, '#ffd166', 28, 320);
        if (G.game.spawnPlayerText) G.game.spawnPlayerText('★ 1D 斗牛破防打断！Boss 瘫痪 3.8s · 易伤 ×2.0！', '#ffd166', 18);
        if (G.JuiceVFX && G.JuiceVFX.spawnComicImpact) G.JuiceVFX.spawnComicImpact(b.x, b.y - 24, 'BREAK! 破防!', '#f5c242', '#ff1e3c', 1.32);
      }
      if (G.SFX) G.SFX.play('blackFlash');
      showBossBanner('★ 1D 完美破防！全维解构者瘫痪 · 2.0× 易伤窗口', '#ffd166', 2.8);
    }

    if (G.DimWar && G.DimWar.handleEnemyUpdate && G.DimWar.handleEnemyUpdate(b, dt, player)) {
      return;
    }

    var in2D = !!(G.DimCinema && G.DimCinema.isIn2DMode && G.DimCinema.isIn2DMode());
    var w = G.CFG.world;

    if (b.aiState === 'STUNNED') {
      b.aiTimer -= dt;
      if (b.aiTimer <= 0) {
        b.aiState = 'CHASE';
        b.aiTimer = 2.2;
      }
      return;
    }

    if (b.aiState === 'CHASE') {
      var dx = player.x - b.x;
      var dy = in2D ? 0 : (player.y - b.y);
      var dist = Math.hypot(dx, dy) || 1;
      if (dist > 220) {
        b.x = U.clamp(b.x + (dx / dist) * b.speed * dt, 90, w.width - 90);
        if (!in2D) b.y = U.clamp(b.y + (dy / dist) * b.speed * dt, 90, w.height - 90);
      }
      b.shotCd -= dt;
      if (b.shotCd <= 0 && G.Bullet && G.game && G.game.bullets) {
        b.shotCd = 1.45;
        var baseAng = Math.atan2(player.y - b.y, player.x - b.x);
        for (var si = -1; si <= 1; si++) {
          var sb = new G.Bullet(b.x, b.y, baseAng + si * 0.24, 340, 14, 6.2, 2.2, false, 0);
          if (in2D) {
            sb.is2DBullet = true;
            sb.z = 16;
            sb.prevZ = 16;
            sb.vx = (player.x >= b.x ? 1 : -1) * 340;
            sb.vy = 0;
            sb.vz = si * 70;
          }
          G.game.bullets.push(sb);
        }
      }
      b.aiTimer -= dt;
      if (b.aiTimer <= 0) {
        var idx = b.skillCycle % 3;
        b.skillCycle += 1;
        if (idx === 0) {
          b.aiState = 'SWEEP_WINDUP';
          b.aiTimer = 1.38;
          b.aiMax = 1.38;
          showBossBanner('⚠ 扫地全屏红浪！按 [2] 进 2D + [Space] 跳起完美拆招', '#38bdf8', 2.2);
          if (G.SFX) G.SFX.play('collapseWarn');
        } else if (idx === 1) {
          b.aiState = 'VERDICT_WINDUP';
          b.aiTimer = 1.50;
          b.aiMax = 1.50;
          showBossBanner('⚠ 猩红处决蓄力！按 [3] 拉入 1D 斗牛直接打断破防！', '#ff1e3c', 2.4);
          if (G.SFX) G.SFX.play('bossAlert');
        } else {
          b.aiState = 'CHASE';
          b.aiTimer = 3.6;
          spawnPrismDecoys(b);
          showBossBanner('⚠ 镜像护盾 (-60%伤)！切 [2]/[3] 触发全图坍缩 3× 速熔分身', '#f59e0b', 2.8);
          if (G.SFX) G.SFX.play('voidScope');
        }
      }
      return;
    }

    if (b.aiState === 'SWEEP_WINDUP') {
      b.aiTimer -= dt;
      if (b.aiTimer <= 0) {
        bossSt.sweepWave = { active: true, x: b.x, y: b.y, r: 24, maxR: 760, hitDone: false, dodged: false };
        if (G.SFX) G.SFX.play('voidSnipe');
        if (G.game && G.game.addShake) G.game.addShake(8);
        b.aiState = 'CHASE';
        b.aiTimer = 2.8;
      }
      return;
    }

    if (b.aiState === 'VERDICT_WINDUP') {
      b.aiTimer -= dt;
      if (b.aiTimer <= 0) {
        // 未被 1D 斗牛打断：释放 12 方向猩红弹幕新星（兼容 2D 垂直平面）
        bossSt.verdictPulse = { active: true, x: b.x, y: b.y, r: 24, maxR: 420 };
        if (G.Bullet && G.game && G.game.bullets) {
          var vIn2D = !!(G.DimCinema && G.DimCinema.isIn2DMode && G.DimCinema.isIn2DMode());
          for (var vi = 0; vi < 12; vi++) {
            var va = (Math.PI * 2 * vi) / 12;
            var vb = new G.Bullet(b.x, b.y, va, 390, 18, 6.8, 2.0, false, 0);
            vb.color = '#ff1e3c';
            if (vIn2D) {
              vb.is2DBullet = true;
              vb.z = 22;
              vb.prevZ = 22;
              vb.vx = Math.cos(va) * 390;
              vb.vy = 0;
              vb.vz = -Math.sin(va) * 390;
            }
            G.game.bullets.push(vb);
          }
        }
        if (G.SFX) G.SFX.play('alarm');
        if (G.game && G.game.addShake) G.game.addShake(10);
        b.aiState = 'CHASE';
        b.aiTimer = 2.8;
      }
    }
  }

  function drawOmniBoss(ctx, b) {
    if (!b || b.dead) return;
    var r = b.radius || 30;
    var t = b.animTime || 0;
    var stunned = b.aiState === 'STUNNED';
    var shieldOn = countAliveDecoys() > 0;
    var cine = G.DimCinema;
    var bx = b.x, by = b.y;
    if (cine && cine.worldToVisual && (cine.st && cine.st.pitch < 0.999)) {
      cine.worldToVisual(b.x, b.y, b.z || 0, _bossPt);
      bx = _bossPt.x; by = _bossPt.y;
    }

    // 镜像分身护盾连线
    if (shieldOn) {
      ctx.save();
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.52)';
      ctx.lineWidth = 2.4;
      ctx.setLineDash([6, 5]);
      for (var di = 0; di < bossSt.decoys.length; di++) {
        var d = bossSt.decoys[di];
        if (!d || d.dead) continue;
        var dtx = d.x, dty = d.y;
        if (cine && cine.worldToVisual && (cine.st && cine.st.pitch < 0.999)) {
          cine.worldToVisual(d.x, d.y, d.z || 18, _decoyPt);
          dtx = _decoyPt.x; dty = _decoyPt.y;
        }
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.lineTo(dtx, dty);
        ctx.stroke();
      }
      ctx.setLineDash([]);
      ctx.restore();
    }

    // 蓄力预警圈（扫地红浪=青红双环 / 猩红蓄力=十字处决锁环）
    if (b.aiState === 'SWEEP_WINDUP' || b.aiState === 'VERDICT_WINDUP') {
      var prog = 1 - U.clamp(b.aiTimer / Math.max(0.1, b.aiMax || 1.4), 0, 1);
      ctx.save();
      ctx.translate(bx, by);
      if (b.aiState === 'SWEEP_WINDUP') {
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.72)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, r + 18 + prog * 180, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = '#ff1e3c';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(0, 0, r + 12 + prog * 70, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.strokeStyle = '#ff1e3c';
        ctx.lineWidth = 3.4;
        var vr = r + 95 * (1 - prog * 0.65);
        ctx.beginPath();
        ctx.arc(0, 0, vr, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(-vr - 12, 0); ctx.lineTo(vr + 12, 0);
        ctx.moveTo(0, -vr - 12); ctx.lineTo(0, vr + 12);
        ctx.stroke();
      }
      ctx.restore();
    }

    // A+B 全维解构者本体：45°建筑软投影 + 金缮星盘刻度环 + 三维切面曜石圣核 + 漫画硬墨高光
    ctx.save();
    ctx.translate(bx, by);
    // 45° 接地软投影
    ctx.fillStyle = 'rgba(7, 10, 18, 0.28)';
    ctx.beginPath(); ctx.ellipse(7, r * 0.85, r * 1.15, r * 0.48, 0.12, 0, Math.PI * 2); ctx.fill();

    // 外层金缮星盘刻度环
    ctx.strokeStyle = stunned ? '#fbbf24' : 'rgba(212, 162, 68, 0.78)';
    ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.arc(0, 0, r + 16, t * 0.8, t * 0.8 + Math.PI * 1.55); ctx.stroke();
    for (var ti = 0; ti < 4; ti++) {
      var ta = t * 0.8 + ti * Math.PI * 0.5;
      ctx.beginPath();
      ctx.moveTo(Math.cos(ta) * (r + 12), Math.sin(ta) * (r + 12));
      ctx.lineTo(Math.cos(ta) * (r + 20), Math.sin(ta) * (r + 20));
      ctx.stroke();
    }

    ctx.strokeStyle = shieldOn ? '#38bdf8' : 'rgba(56, 189, 248, 0.62)';
    ctx.lineWidth = shieldOn ? 3.4 : 2.0;
    ctx.beginPath(); ctx.arc(0, 0, r + 9, -t * 1.4, -t * 1.4 + Math.PI * 1.35); ctx.stroke();

    // 旋转六棱曜石圣殿内核（双层硬墨 + 金缮裂纹 + 锐白切面高光）
    ctx.rotate(stunned ? 0 : t * 1.05);
    ctx.fillStyle = b.hitFlash > 0 ? '#ffffff' : (stunned ? '#fef08a' : '#0b101c');
    ctx.strokeStyle = '#070a12';
    ctx.lineWidth = 4.2;
    ctx.beginPath();
    for (var k = 0; k < 6; k++) {
      var a = (Math.PI * 2 * k) / 6;
      var rr = k % 2 === 0 ? r : r * 0.72;
      if (k === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
      else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = stunned ? '#f59e0b' : '#ff1e3c';
    ctx.lineWidth = 2.2;
    ctx.stroke();

    if (b.hitFlash <= 0) {
      // 漫画二分白金受光切面 + 金缮内折线
      ctx.fillStyle = stunned ? 'rgba(245, 158, 11, 0.35)' : 'rgba(248, 250, 252, 0.16)';
      ctx.beginPath();
      ctx.moveTo(0, 0); ctx.lineTo(r, 0); ctx.lineTo(Math.cos(Math.PI / 3) * r * 0.72, Math.sin(Math.PI / 3) * r * 0.72);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#f5c242';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-r * 0.65, 0); ctx.lineTo(r * 0.65, 0);
      ctx.moveTo(0, -r * 0.55); ctx.lineTo(0, r * 0.55);
      ctx.stroke();
    }

    ctx.fillStyle = stunned ? '#e11d48' : '#38bdf8';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(0, 0, 7.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.restore();

    // 头顶瑞士网格硬墨 Boss 血条与拆招状态标签
    var frac = U.clamp(b.hp / Math.max(1, b.maxHp), 0, 1);
    ctx.save();
    ctx.fillStyle = '#070a12';
    ctx.fillRect(bx - 56, by - r - 28, 112, 10);
    ctx.fillStyle = stunned ? '#fbbf24' : (shieldOn ? '#38bdf8' : '#ff1e3c');
    ctx.fillRect(bx - 54, by - r - 26, 108 * frac, 6);
    ctx.fillStyle = '#f5c242';
    ctx.fillRect(bx - 54, by - r - 26, 108 * frac, 1.5);
    ctx.font = '900 11px "Segoe UI", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    var stateTag = stunned ? '★ 破防瘫痪 ×2.0' : (shieldOn ? '镜像护盾 -60%伤' : (b.exposedTimer > 0 ? '易伤 ×' + (b.exposedMult || 1.6).toFixed(1) : '全维解构者 · OMNI'));
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.lineWidth = 3.2;
    ctx.strokeText(stateTag, bx, by - r - 34);
    ctx.fillStyle = stunned ? '#b45309' : '#0f172a';
    ctx.fillText(stateTag, bx, by - r - 34);
    ctx.restore();
  }

  function summonOmniBoss() {
    var game = G.game;
    var p = game && game.player;
    if (!game || !p || !G.Enemy) return null;
    if (bossSt.ent && !bossSt.ent.dead) return bossSt.ent;

    var w = G.CFG.world;
    var sx = U.clamp(p.x + (p.x > w.width * 0.5 ? -320 : 320), 140, w.width - 140);
    var sy = U.clamp(p.y, 140, w.height - 140);
    var b = new G.Enemy(sx, sy, 'melee', Math.max(3, game.wave || 3));
    b.isOmniBoss = true;
    b.isElite = true;
    b.isBoss = false; // 独立走全维解构者 AI，避免和旧双子 BossRadar 逻辑冲突
    b.radius = 30;
    b.maxHp = 1180;
    b.hp = 1180;
    b.speed = 118;
    b.knockbackResist = 0.85;
    b.aiState = 'CHASE';
    b.aiTimer = 1.6;
    b.aiMax = 1.6;
    b.shotCd = 1.2;
    b.skillCycle = 0;
    b.orbitAngle = 0;
    b.exposedTimer = 0;
    b.exposedMult = 1.0;

    b.update = function (dt, pl) { updateOmniBoss(this, dt, pl); };
    b.draw = function (ctx) { drawOmniBoss(ctx, this); };
    b.takeDamage = function (amount, kbAngle, bullet, isCrit, isProc) {
      var mult = 1.0;
      if (countAliveDecoys() > 0) mult *= 0.40;
      if (this.exposedTimer > 0) mult *= (this.exposedMult || 1.6);
      var wasAlive = !this.dead && this.hp > 0;
      G.Enemy.prototype.takeDamage.call(this, amount * mult, kbAngle, bullet, isCrit, isProc);
      if (wasAlive && (this.dead || this.hp <= 0)) {
        clearDecoys();
        bossSt.ent = null;
        if (G.RunMeta && G.RunMeta.recordBossKill) G.RunMeta.recordBossKill();
        if (G.Items && G.Items.createItem && G.Items.spawnDrop) {
          var relic = {
            uid: 'omni_' + Math.floor(Math.random() * 999999),
            id: 'omni_prism_core',
            name: '全维奇点核',
            category: 'valuable',
            tier: 'red',
            quality: 'red',
            weight: 1,
            value: 48000,
            desc: '击败全维解构者掉落的高价值奇点珍宝'
          };
          G.Items.spawnDrop(relic, this.x, this.y, 0, { instant: true, isFreshLoot: true });
        }
        if (G.game && G.game.spawnPlayerText) {
          G.game.spawnPlayerText('★ 击破全维解构者！掉落【全维奇点核 ¥48,000】！', '#fbbf24', 19);
        }
        if (G.SFX) G.SFX.play('redDrop');
        showBossBanner('★ 全维解构者已击破 · 奇点秘宝 ¥48,000 掉落！', '#10b981', 3.0);
      }
    };

    bossSt.ent = b;
    bossSt.spawnedThisRun = true;
    game.enemies.push(b);
    if (game.spawnParticles) game.spawnParticles(sx, sy, '#ff1e3c', 26, 300);
    if (game.addShake) game.addShake(9);
    if (G.SFX) G.SFX.play('bossAlert');
    showBossBanner('⚠ 全维解构者降临 · 用 2D 跳躲 / 1D 打断 / 主动坍缩破盾！', '#ff1e3c', 3.4);
    return b;
  }

  function updateBossWaves(dt) {
    var p = G.game && G.game.player;
    if (bossSt.bannerTimer > 0) bossSt.bannerTimer = Math.max(0, bossSt.bannerTimer - dt);

    if (bossSt.sweepWave && bossSt.sweepWave.active) {
      var sw = bossSt.sweepWave;
      var prevR = sw.r;
      sw.r += 660 * dt;
      if (p && !sw.hitDone && !sw.dodged) {
        var in2D = !!(G.DimCinema && G.DimCinema.isIn2DMode && G.DimCinema.isIn2DMode());
        var distP = in2D ? Math.abs(p.x - sw.x) : Math.hypot(p.x - sw.x, p.y - sw.y);
        if (distP >= prevR - 22 && distP <= sw.r + 22) {
          var airborne = (p.z || 0) >= 18;
          if (in2D && airborne) {
            sw.dodged = true;
            if (bossSt.ent && !bossSt.ent.dead) {
              bossSt.ent.exposedTimer = 3.5;
              bossSt.ent.exposedMult = 1.6;
            }
            var mHp = (p.stats && p.stats.maxHp) || 100;
            p.hp = Math.min(mHp, p.hp + mHp * 0.10);
            if (G.game && G.game.spawnPlayerText) G.game.spawnPlayerText('✦ 2D 凌空完美拆招！+10%血 · Boss 易伤 ×1.6', '#38bdf8', 17);
            if (G.SFX) G.SFX.play('graze');
          } else if (!(p.dashInvuln > 0 || p.protectInvuln > 0 || p.phaseInvuln > 0)) {
            sw.hitDone = true;
            var dmg = Math.max(18, Math.round(((p.stats && p.stats.maxHp) || 100) * 0.22));
            p.takeDamage(dmg);
            if (G.game && G.game.spawnText) G.game.spawnText(p.x, p.y - 30, '被扫地红浪命中! 需切2D跳躲', '#ff1e3c', 14);
          }
        }
      }
      if (sw.r >= sw.maxR) sw.active = false;
    }

    if (bossSt.verdictPulse && bossSt.verdictPulse.active) {
      bossSt.verdictPulse.r += 580 * dt;
      if (bossSt.verdictPulse.r >= bossSt.verdictPulse.maxR) bossSt.verdictPulse.active = false;
    }

    // 正常局第 3 波自动登场全维解构者（奇点豪赌协议 40s 即强制降临！）
    if (!bossSt.spawnedThisRun && G.state === 'PLAYING' && G.game) {
      var stake = (G.RunMeta && G.RunMeta.getActiveStake) ? G.RunMeta.getActiveStake() : null;
      var el = (G.DimCollapse && G.DimCollapse.getElapsed) ? G.DimCollapse.getElapsed() : (G.game.elapsed || 0);
      if ((G.game.wave >= 3 && el >= 28) || (stake && stake.forceBoss && el >= 25)) {
        summonOmniBoss();
      }
    }
  }

  // ==================== 4. 世界与屏幕叠加绘制 ====================
  function drawWorld(ctx) {
    if (G.state !== 'PLAYING') return;

    // 45s 引导世界空间脉冲指引标
    if (ftue.active && ftue.hasArrow) {
      var fp = 0.5 + Math.sin(ftue.clock * 7.5) * 0.5;
      ctx.save();
      ctx.strokeStyle = '#ff1e3c';
      ctx.lineWidth = 3.0;
      ctx.beginPath();
      ctx.arc(ftue.arrowX, ftue.arrowY, 30 + fp * 12, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#ff1e3c';
      ctx.beginPath();
      ctx.moveTo(ftue.arrowX, ftue.arrowY - 46 - fp * 8);
      ctx.lineTo(ftue.arrowX - 10, ftue.arrowY - 62 - fp * 8);
      ctx.lineTo(ftue.arrowX + 10, ftue.arrowY - 62 - fp * 8);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // 全维解构者：扫地红浪圆波（在 2D 中呈现为贴地猩红激光带，一目了然可跳过！）
    if (bossSt.sweepWave && bossSt.sweepWave.active) {
      var sw = bossSt.sweepWave;
      var alpha = U.clamp(1 - sw.r / sw.maxR, 0.15, 0.95);
      var in2D = !!(G.DimCinema && G.DimCinema.isIn2DMode && G.DimCinema.isIn2DMode());
      ctx.save();
      ctx.globalAlpha = alpha;
      if (in2D) {
        var ay = (G.DimCinema && G.DimCinema.st) ? G.DimCinema.st.anchorY : sw.y;
        ctx.fillStyle = 'rgba(255, 30, 60, 0.42)';
        ctx.fillRect(sw.x - sw.r, ay - 22, sw.r * 2, 24);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(sw.x - sw.r, ay - 12, sw.r * 2, 4);
      } else {
        ctx.strokeStyle = 'rgba(255, 30, 60, 0.40)';
        ctx.lineWidth = 18;
        ctx.beginPath(); ctx.arc(sw.x, sw.y, sw.r, 0, Math.PI * 2); ctx.stroke();
        ctx.strokeStyle = '#ff1e3c';
        ctx.lineWidth = 5;
        ctx.beginPath(); ctx.arc(sw.x, sw.y, sw.r, 0, Math.PI * 2); ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.arc(sw.x, sw.y, sw.r, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.restore();
    }

    if (bossSt.verdictPulse && bossSt.verdictPulse.active) {
      var vp = bossSt.verdictPulse;
      ctx.save();
      ctx.globalAlpha = U.clamp(1 - vp.r / vp.maxR, 0, 1);
      ctx.strokeStyle = '#ff1e3c';
      ctx.lineWidth = 8;
      ctx.beginPath(); ctx.arc(vp.x, vp.y, vp.r, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
  }

  function drawScreenOverlay(ctx, vw) {
    if (G.state !== 'PLAYING' || bossSt.bannerTimer <= 0 || !bossSt.bannerText) return;
    var a = U.clamp(bossSt.bannerTimer / 0.35, 0, 1);
    var bw = Math.min(480, vw - 40);
    var bh = 34;
    var bx = Math.round((vw - bw) * 0.5);
    // 动态避让顶部的 FTUE 引导胶囊与维度坍缩横幅，确保任何分辨率零重叠
    var by = ftue.active ? 136 : 100;
    if (G.DimCollapse && G.DimCollapse.hasBannerVisible && G.DimCollapse.hasBannerVisible()) {
      by += 54;
    } else if (G.DimCollapse && G.DimCollapse.isDimFoldActive && G.DimCollapse.isDimFoldActive()) {
      by += 32;
    }
    var r = 12;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.beginPath();
    ctx.moveTo(bx + r, by); ctx.lineTo(bx + bw - r, by);
    ctx.quadraticCurveTo(bx + bw, by, bx + bw, by + r);
    ctx.lineTo(bx + bw, by + bh - r);
    ctx.quadraticCurveTo(bx + bw, by + bh, bx + bw - r, by + bh);
    ctx.lineTo(bx + r, by + bh);
    ctx.quadraticCurveTo(bx, by + bh, bx, by + bh - r);
    ctx.lineTo(bx, by + r);
    ctx.quadraticCurveTo(bx, by, bx + r, by);
    ctx.closePath();
    ctx.fillStyle = 'rgba(15, 23, 42, 0.90)';
    ctx.fill();
    ctx.strokeStyle = bossSt.bannerCol;
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.font = '900 12px "Segoe UI", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(bossSt.bannerText, vw * 0.5, by + bh * 0.5 + 0.5);
    ctx.restore();
  }

  // ==================== 5. 策划复盘弹窗 & IEG 评审工具抽屉 ====================
  function syncTelemetryUI() {
    if (!G.RunMeta || !G.RunMeta.getTelemetry) return;
    var tm = G.RunMeta.getTelemetry();
    var runs = Math.max(0, tm.runs || 0);
    var exRate = runs > 0 ? Math.round(((tm.extracts || 0) / runs) * 100) : 0;
    var blkPct = (tm.playSec || 0) > 1 ? Math.min(100, Math.round(((tm.blackSec || 0) / tm.playSec) * 100)) : 0;

    var briefTel = document.getElementById('brief-telemetry-grid');
    if (briefTel) {
      briefTel.textContent = '';
      var items = [
        { k: '累计突袭 / 撤离率', v: runs + ' 局 · ' + exRate + '%' },
        { k: '黑区贪心停留占比', v: blkPct + '%' },
        { k: '累计维度切换次数', v: String(tm.dimSwitches || 0) + ' 次' },
        { k: '全维 Boss 击破 / 最高连斩', v: (tm.bossKills || 0) + ' 次 · ' + (tm.maxFlow || 0) + ' 连' }
      ];
      for (var i = 0; i < items.length; i++) {
        var cell = document.createElement('div');
        cell.className = 'brief-tel-cell';
        var lbl = document.createElement('span');
        lbl.textContent = items[i].k;
        var val = document.createElement('strong');
        val.textContent = items[i].v;
        cell.appendChild(lbl);
        cell.appendChild(val);
        briefTel.appendChild(cell);
      }
    }

    var liveEl = document.getElementById('ieg-live-metrics');
    if (liveEl && G.RunMeta.getRunMetrics) {
      var rm = G.RunMeta.getRunMetrics();
      liveEl.textContent = '黑区 ' + rm.blackPct + '% · 切维 ' + rm.dimSwitches + '次 · 连斩 ' + rm.flowMax + ' · 金库 ¥' + (G.RunMeta.getVaultCash ? G.RunMeta.getVaultCash().toLocaleString('en-US') : '0');
    }
  }

  function openBriefModal() {
    var el = document.getElementById('design-brief-overlay');
    if (!el) return;
    syncTelemetryUI();
    el.classList.remove('hidden');
    if (G.SFX) G.SFX.play('uiOpen');
  }

  function closeBriefModal() {
    var el = document.getElementById('design-brief-overlay');
    if (!el) return;
    el.classList.add('hidden');
    if (G.SFX) G.SFX.play('uiClose');
  }

  function setReviewDrawer(open) {
    reviewOpen = !!open;
    var dock = document.getElementById('ieg-review-dock');
    var toggle = document.getElementById('ieg-review-toggle');
    if (dock) dock.classList.toggle('is-open', reviewOpen);
    if (toggle) toggle.textContent = reviewOpen ? 'IEG 评审工具 ▾' : 'IEG 评审工具 ▸';
    if (reviewOpen) syncTelemetryUI();
  }

  function runReviewerAction(act) {
    if (G.state !== 'PLAYING' || !G.game || !G.game.player) return;
    var p = G.game.player;
    var w = G.CFG.world;
    if (act === 'boss') {
      summonOmniBoss();
    } else if (act === 'collapse') {
      if (G.DimCollapse && G.DimCollapse.advancePhaseForReview) G.DimCollapse.advancePhaseForReview();
    } else if (act === 'cores') {
      if (G.LawCores && G.LawCores.grantRandomCore) {
        G.LawCores.grantRandomCore(p.x, p.y);
        G.LawCores.grantRandomCore(p.x, p.y);
        G.LawCores.grantRandomCore(p.x, p.y);
      }
    } else if (act === 'redchest') {
      var cx = U.clamp(p.x + 110, 100, w.width - 100);
      var cy = U.clamp(p.y, 100, w.height - 100);
      G.game.chests.push({ x: cx, y: cy, progress: 0, foldTime: 18, mutTier: 2, mutMult: 2.6 });
      if (G.game.spawnText) G.game.spawnText(cx, cy - 28, '已生成黑区猩红箱 (×2.6)', '#ff1e3c', 15);
      if (G.SFX) G.SFX.play('redDrop');
    } else if (act === 'beacon') {
      if (G.M3 && !G.M3.beacon && G.M3.spawnBeacon) {
        G.M3.spawnBeacon();
      } else if (G.M3 && G.M3.beacon) {
        G.M3.beacon.x = U.clamp(p.x + 90, 140, w.width - 140);
        G.M3.beacon.y = U.clamp(p.y, 140, w.height - 140);
        if (G.game.spawnPlayerText) G.game.spawnPlayerText('已将撤离信标移至身旁，站入即可验算结算与画作回放！', '#10b981', 15);
      }
    } else if (act === 'cash') {
      if (G.RunMeta && G.RunMeta.grantTestVaultCash) {
        G.RunMeta.grantTestVaultCash(100000);
        if (G.game.spawnPlayerText) G.game.spawnPlayerText('💰 金库 +¥100,000（已解锁全部涂装与奇点豪赌协议）', '#fbbf24', 15);
        if (G.SFX) G.SFX.play('pickup');
      }
    } else if (act === 'brief') {
      openBriefModal();
    }
    syncTelemetryUI();
  }

  function resetRun() {
    bossSt.ent = null;
    bossSt.decoys.length = 0;
    bossSt.spawnedThisRun = false;
    bossSt.sweepWave = null;
    bossSt.verdictPulse = null;
    bossSt.bannerTimer = 0;
    bossSt.clock = 0;

    var shouldFtue = ftue.forceNext || !isFtueCompletedBefore();
    ftue.forceNext = false;
    if (shouldFtue) {
      startFtueNow();
    } else {
      stopFtue(false);
    }
    setReviewDrawer(false);
    syncTelemetryUI();
  }

  function update(dt, rawDt) {
    if (G.state !== 'PLAYING') return;
    var rdt = rawDt || dt || 0;
    bossSt.clock += rdt;
    updateFtue(dt, rdt);
    updateBossWaves(dt);
    uiSyncTimer += rdt;
    if (uiSyncTimer >= 0.45) {
      uiSyncTimer = 0;
      if (reviewOpen) syncTelemetryUI();
    }
  }

  function initUI() {
    var briefBtn = document.getElementById('lobby-brief-btn');
    if (briefBtn) {
      briefBtn.addEventListener('click', function () {
        briefBtn.blur();
        openBriefModal();
      });
    }
    var briefClose = document.getElementById('brief-close-btn');
    if (briefClose) {
      briefClose.addEventListener('click', function () {
        briefClose.blur();
        closeBriefModal();
      });
    }
    var briefOverlay = document.getElementById('design-brief-overlay');
    if (briefOverlay) {
      briefOverlay.addEventListener('click', function (ev) {
        if (ev.target === briefOverlay) closeBriefModal();
      });
    }
    var ftueBtn = document.getElementById('lobby-ftue-btn');
    if (ftueBtn) {
      ftueBtn.addEventListener('click', function () {
        ftueBtn.blur();
        ftue.forceNext = true;
        var startBtn = document.getElementById('lobby-start-btn');
        if (startBtn) startBtn.click();
      });
    }
    var ftueSkip = document.getElementById('ftue-skip-btn');
    if (ftueSkip) {
      ftueSkip.addEventListener('click', function () {
        ftueSkip.blur();
        stopFtue(true);
        if (G.SFX) G.SFX.play('uiClose');
      });
    }
    var revToggle = document.getElementById('ieg-review-toggle');
    if (revToggle) {
      revToggle.addEventListener('click', function () {
        revToggle.blur();
        setReviewDrawer(!reviewOpen);
      });
    }
    var revBtns = document.querySelectorAll('.ieg-act-btn');
    for (var i = 0; i < revBtns.length; i++) {
      (function (btn) {
        btn.addEventListener('click', function () {
          btn.blur();
          runReviewerAction(btn.getAttribute('data-ieg-act'));
        });
      })(revBtns[i]);
    }
  }

  G.PortfolioSuite = {
    initUI: initUI,
    resetRun: resetRun,
    update: update,
    drawWorld: drawWorld,
    drawScreenOverlay: drawScreenOverlay,
    summonOmniBoss: summonOmniBoss,
    openBriefModal: openBriefModal,
    closeBriefModal: closeBriefModal,
    startFtueNext: function () { ftue.forceNext = true; },
    isFtueActive: function () { return !!ftue.active; },
    isBossActive: function () { return !!(bossSt.ent && !bossSt.ent.dead); }
  };
})();
