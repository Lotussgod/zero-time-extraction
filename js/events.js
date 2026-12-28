(function () {
  var G = (window.G = window.G || {});
  var U = G.Util;
  var INK = '#070a12';

  var DEFAULT_CFG = {
    startWave: 2,
    waveTriggerDelay: 3.5,
    inset: 220,
    minPlayerDist: 420,
    maxPlayerDist: 760,
    minFurnaceDist: 180,
    minBeaconDist: 220,
    blackbox: { radius: 105, decryptTime: 4.0, decayRate: 0.35, ttl: 50.0, dropTime: 0.55, interceptCount: 4 },
    bounty: { duration: 25.0, hpBonusMult: 1.40, shieldRatio: 0.35, speedMult: 1.12 }
  };

  var dom = {
    banner: document.getElementById('event-banner'),
    tag: document.getElementById('event-tag'),
    text: document.getElementById('event-text'),
    fill: document.getElementById('event-bar-fill')
  };

  var Events = (G.Events = { active: null });
  var pendingDelay = 0;
  var lastKind = null;
  var toast = null;

  function cfg() {
    return (G.CFG && G.CFG.events) || DEFAULT_CFG;
  }

  function clampSpot(x, y, pad) {
    var w = G.CFG.world;
    return { x: U.clamp(x, pad, w.width - pad), y: U.clamp(y, pad, w.height - pad) };
  }

  function findSafeSpot() {
    var c = cfg();
    var p = G.game && G.game.player;
    var w = G.CFG.world;
    var px = p ? p.x : w.width * 0.5;
    var py = p ? p.y : w.height * 0.5;
    var fur = G.M3 && G.M3.furnace;
    var bcn = G.M3 && G.M3.beacon;
    for (var i = 0; i < 36; i++) {
      var ang = Math.random() * Math.PI * 2;
      var dist = U.rand(c.minPlayerDist, c.maxPlayerDist);
      var pt = clampSpot(px + Math.cos(ang) * dist, py + Math.sin(ang) * dist, c.inset);
      if (U.dist(pt.x, pt.y, px, py) < c.minPlayerDist * 0.72) continue;
      if (fur && U.dist(pt.x, pt.y, fur.x, fur.y) < c.minFurnaceDist) continue;
      if (bcn && U.dist(pt.x, pt.y, bcn.x, bcn.y) < c.minBeaconDist) continue;
      return pt;
    }
    return clampSpot(px + 420, py - 240, c.inset);
  }

  function setToast(tag, text, cls, duration) {
    toast = { tag: tag, text: text, cls: cls || 'is-done', timer: duration || 2.4 };
  }

  function spawnBlackboxLoot(x, y) {
    if (!G.Items || !G.Items.rollFromDropTable || !G.Items.spawnDrop) return;
    var item = G.Items.rollFromDropTable('blackbox', { wave: (G.game && G.game.wave) || 2 });
    if (item) G.Items.spawnDrop(item, x, y, Math.random() * Math.PI * 2, { isFreshLoot: true });
  }

  function spawnBountyLoot(x, y) {
    if (!G.Items || !G.Items.rollFromDropTable || !G.Items.spawnDrop) return;
    var item = G.Items.rollFromDropTable('bounty', { wave: (G.game && G.game.wave) || 2 });
    if (item) G.Items.spawnDrop(item, x, y, Math.random() * Math.PI * 2, { isFreshLoot: true });
  }

  function spawnInterceptors(bx, by) {
    var count = cfg().blackbox.interceptCount || 4;
    var wave = (G.game && G.game.wave) || 2;
    for (var i = 0; i < count; i++) {
      var ang = (Math.PI * 2 * i) / count + U.rand(-0.35, 0.35);
      var pt = clampSpot(bx + Math.cos(ang) * U.rand(240, 340), by + Math.sin(ang) * U.rand(240, 340), 72);
      G.game.enemies.push(new G.Enemy(pt.x, pt.y, i === count - 1 ? 'ranged' : 'melee', wave));
      G.game.spawnParticles(pt.x, pt.y, '#ffae34', 8, 170);
    }
  }

  function startBlackbox() {
    var spot = findSafeSpot();
    var bCfg = cfg().blackbox;
    Events.active = {
      kind: 'blackbox', x: spot.x, y: spot.y, radius: bCfg.radius,
      progress: 0, decryptTime: bCfg.decryptTime, ttl: bCfg.ttl, maxTtl: bCfg.ttl,
      dropTimer: bCfg.dropTime, dropTotal: bCfg.dropTime, interceptSpawned: false
    };
    if (G.SFX) G.SFX.play('eventAlert');
    if (G.game && G.game.spawnPlayerText) G.game.spawnPlayerText('空投事件：加密黑匣子已着陆', '#ffae34', 15);
  }

  function startBounty() {
    var spot = findSafeSpot();
    var bCfg = cfg().bounty;
    var en = new G.Enemy(spot.x, spot.y, Math.random() < 0.35 ? 'ranged' : 'melee', (G.game && G.game.wave) || 2);
    if (G.Items && G.Items.applyElite) G.Items.applyElite(en);
    en.maxHp = Math.round(en.maxHp * bCfg.hpBonusMult);
    en.hp = en.maxHp;
    en.maxShield = Math.max(en.maxShield || 0, Math.round(en.maxHp * bCfg.shieldRatio));
    en.shield = en.maxShield;
    en.speed *= bCfg.speedMult;
    en.isBounty = true;
    G.game.enemies.push(en);
    G.game.spawnParticles(en.x, en.y, '#ffe46b', 14, 240);
    Events.active = { kind: 'bounty', target: en, timeLeft: bCfg.duration, maxTime: bCfg.duration };
    if (G.SFX) G.SFX.play('eventAlert');
    if (G.game && G.game.spawnPlayerText) G.game.spawnPlayerText('悬赏事件：狂暴目标已出现（25s）', '#ffe46b', 15);
  }

  function triggerNextEvent() {
    var wave = (G.game && G.game.wave) || 1;
    if (wave % 5 === 0) {
      lastKind = 'blackbox';
      startBlackbox();
      return;
    }
    lastKind = !lastKind ? (Math.random() < 0.5 ? 'blackbox' : 'bounty') : (lastKind === 'blackbox' ? 'bounty' : 'blackbox');
    if (lastKind === 'blackbox') startBlackbox();
    else startBounty();
  }

  function syncBanner() {
    if (!dom.banner) return;
    var st = G.state;
    var showState = st === 'PLAYING' || st === 'INVENTORY' || st === 'FURNACE' || st === 'CORE_PICK';
    if (!showState || (!Events.active && !toast)) {
      dom.banner.classList.add('hidden');
      return;
    }
    dom.banner.classList.remove('hidden', 'is-blackbox', 'is-bounty', 'is-done', 'below-wanted', 'below-boss', 'below-wanted-boss');
    var hasWanted = !!(G.M3 && G.M3.wantedActive);
    var hasBoss = !!(G.BossRadar && G.BossRadar.hasActiveBoss && G.BossRadar.hasActiveBoss());
    if (hasWanted && hasBoss) dom.banner.classList.add('below-wanted-boss');
    else if (hasWanted) dom.banner.classList.add('below-wanted');
    else if (hasBoss) dom.banner.classList.add('below-boss');
    if (Events.active) {
      var ev = Events.active;
      if (ev.kind === 'blackbox') {
        var pct = Math.round(U.clamp(ev.progress / ev.decryptTime, 0, 1) * 100);
        dom.banner.classList.add('is-blackbox');
        dom.tag.textContent = '黑匣子';
        dom.text.textContent = ev.dropTimer > 0
          ? '高能空投着陆中…'
          : (pct > 0 ? '解密进度 ' + pct + '%（保持圈内）' : '加密黑匣子 · 站圈 4s 解密 · ' + Math.ceil(ev.ttl) + 's');
        dom.fill.style.width = (pct > 0 ? pct : Math.round(U.clamp(ev.ttl / ev.maxTtl, 0, 1) * 100)) + '%';
      } else {
        dom.banner.classList.add('is-bounty');
        dom.tag.textContent = '狂暴悬赏';
        dom.text.textContent = '限时歼灭精英目标 · 剩余 ' + Math.max(0, Math.ceil(ev.timeLeft)) + 's';
        dom.fill.style.width = Math.round(U.clamp(ev.timeLeft / ev.maxTime, 0, 1) * 100) + '%';
      }
    } else if (toast) {
      dom.banner.classList.add(toast.cls);
      dom.tag.textContent = toast.tag;
      dom.text.textContent = toast.text;
      dom.fill.style.width = '100%';
    }
  }

  Events.reset = function () {
    if (Events.active && Events.active.target) Events.active.target.isBounty = false;
    if (G.game && G.game.enemies) {
      for (var i = 0; i < G.game.enemies.length; i++) {
        if (G.game.enemies[i].isBounty && !G.game.enemies[i].isVoidMirror) G.game.enemies[i].isBounty = false;
      }
    }
    Events.active = null;
    pendingDelay = 0;
    lastKind = null;
    toast = null;
    syncBanner();
  };

  Events.onWaveStart = function (waveNum) {
    var c = cfg();
    if (waveNum >= c.startWave && !Events.active && pendingDelay <= 0) pendingDelay = c.waveTriggerDelay;
  };

  Events.update = function (dt) {
    if (toast) {
      toast.timer -= dt;
      if (toast.timer <= 0) toast = null;
    }
    if (!Events.active && pendingDelay > 0 && !(G.M15 && G.M15.isOvertimeActive && G.M15.isOvertimeActive())) {
      pendingDelay -= dt;
      if (pendingDelay <= 0) {
        pendingDelay = 0;
        triggerNextEvent();
      }
    }
    var ev = Events.active;
    if (ev && G.game && G.game.player) {
      var p = G.game.player;
      if (ev.kind === 'blackbox') {
        if (ev.dropTimer > 0) {
          ev.dropTimer = Math.max(0, ev.dropTimer - dt);
          if (ev.dropTimer === 0) {
            G.game.spawnParticles(ev.x, ev.y, '#ffae34', 16, 240);
            if (G.game.addDirectionalShake) G.game.addDirectionalShake(0, 1, 5.5, 0.12);
          }
        } else {
          var in2DEv = !!(G.DimCinema && G.DimCinema.isIn2DMode && G.DimCinema.isIn2DMode());
          var inEvZone = in2DEv
            ? ((!G.DimCinema.isPointIn2DLane || G.DimCinema.isPointIn2DLane(ev.y)) && Math.abs(p.x - ev.x) <= ev.radius)
            : (U.dist(p.x, p.y, ev.x, ev.y) <= ev.radius);
          if (inEvZone) {
            if (!ev.interceptSpawned) {
              ev.interceptSpawned = true;
              spawnInterceptors(ev.x, ev.y);
              if (G.SFX) G.SFX.play('eventAlert');
              G.game.spawnPlayerText('解密启动 · 拦截敌群逼近！', '#ffae34', 15);
            }
            ev.progress += dt;
          } else {
            ev.progress = Math.max(0, ev.progress - dt * cfg().blackbox.decayRate);
            ev.ttl -= dt;
          }
          if (ev.progress >= ev.decryptTime) {
            spawnBlackboxLoot(ev.x, ev.y);
            G.game.spawnParticles(ev.x, ev.y, '#ffe46b', 22, 300);
            if (G.game.addDirectionalShake) G.game.addDirectionalShake(0, 1, 7.5, 0.17);
            if (G.SFX) G.SFX.play('eventDone');
            G.game.spawnPlayerText('黑匣子解密完成！战利品已掉落', '#2ef5c8', 16);
            setToast('完成', '黑匣子解密成功 · 高危战利品已空投', 'is-done', 2.4);
            Events.active = null;
          } else if (ev.ttl <= 0) {
            setToast('失效', '黑匣子信号已失效', 'is-blackbox', 2.0);
            Events.active = null;
          }
        }
      } else if (ev.kind === 'bounty') {
        var tgt = ev.target;
        if (!tgt || tgt.dead) {
          var tx = tgt ? tgt.x : p.x;
          var ty = tgt ? tgt.y : p.y;
          spawnBountyLoot(tx, ty);
          G.game.spawnParticles(tx, ty, '#ffd86b', 22, 300);
          if (G.game.addDirectionalShake) G.game.addDirectionalShake(tx - p.x, ty - p.y, 7.0, 0.16);
          if (G.SFX) G.SFX.play('eventDone');
          G.game.spawnPlayerText('悬赏目标已歼灭！赏金掉落', '#ffd86b', 16);
          setToast('悬赏达成', '狂暴目标已歼灭 · 赏金战利品已掉落', 'is-done', 2.4);
          Events.active = null;
        } else {
          ev.timeLeft -= dt;
          if (ev.timeLeft <= 0) {
            G.game.spawnParticles(tgt.x, tgt.y, '#ffe46b', 12, 200);
            tgt.isBounty = false;
            tgt.dead = true;
            setToast('脱逃', '悬赏目标已脱离战区（无惩罚）', 'is-bounty', 2.2);
            Events.active = null;
          }
        }
      }
    }
    syncBanner();
  };

  Events.drawGround = function (ctx) {
    var ev = Events.active;
    if (!ev || ev.kind !== 'blackbox') return;
    var t = (G.game && G.game.elapsed) || 0;
    var in2D = !!(G.DimCinema && G.DimCinema.isIn2DMode && G.DimCinema.isIn2DMode());
    var inLaneEv = !in2D || !G.DimCinema.isPointIn2DLane || G.DimCinema.isPointIn2DLane(ev.y);
    var evY = in2D ? (inLaneEv ? G.DimCinema.st.anchorY : (G.DimCinema.st.anchorY + (ev.y - G.DimCinema.st.anchorY) * 0.15)) : ev.y;
    ctx.save();
    if (in2D && !inLaneEv) ctx.globalAlpha = 0.2;
    ctx.translate(ev.x, evY);
    if (ev.dropTimer > 0) {
      var rr = ev.radius * (1.28 - (1 - ev.dropTimer / Math.max(0.01, ev.dropTotal)) * 0.28);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 6;
      ctx.beginPath(); ctx.arc(0, 0, rr, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = '#ffae34';
      ctx.lineWidth = 2.6;
      ctx.setLineDash([12, 8]);
      ctx.beginPath(); ctx.arc(0, 0, rr, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
    } else {
      ctx.fillStyle = 'rgba(255, 174, 52, 0.08)';
      ctx.beginPath(); ctx.arc(0, 0, ev.radius, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 5;
      ctx.beginPath(); ctx.arc(0, 0, ev.radius, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = '#ffae34';
      ctx.lineWidth = 2.4;
      ctx.setLineDash([14, 10]);
      ctx.lineDashOffset = -t * 18;
      ctx.beginPath(); ctx.arc(0, 0, ev.radius, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);

      var prog = U.clamp(ev.progress / ev.decryptTime, 0, 1);
      if (prog > 0) {
        ctx.strokeStyle = '#2ef5c8';
        ctx.lineWidth = 5;
        ctx.beginPath(); ctx.arc(0, 0, ev.radius - 7, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * prog); ctx.stroke();
      }

      ctx.fillStyle = 'rgba(4, 6, 12, 0.48)';
      ctx.beginPath(); ctx.ellipse(0, 15, 22, 9, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#232c3d';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-16, -9); ctx.lineTo(16, -9); ctx.lineTo(20, 4); ctx.lineTo(16, 14); ctx.lineTo(-16, 14); ctx.lineTo(-20, 4);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ffae34'; ctx.fillRect(-13, -5, 26, 6);
      ctx.fillStyle = prog > 0 ? '#2ef5c8' : '#ffe46b'; ctx.fillRect(-5, 3, 10, 6);
      ctx.font = '800 12px "Segoe UI","Microsoft YaHei",sans-serif';
      ctx.textAlign = 'center'; ctx.lineWidth = 3; ctx.strokeStyle = INK;
      var lbl = prog > 0 ? Math.round(prog * 100) + '%' : '加密黑匣子';
      ctx.strokeText(lbl, 0, -18);
      ctx.fillStyle = prog > 0 ? '#2ef5c8' : '#ffe46b';
      ctx.fillText(lbl, 0, -18);
    }
    ctx.restore();
  };

  Events.drawEntities = function (ctx) {
    var ev = Events.active;
    if (!ev || ev.kind !== 'bounty' || !ev.target || ev.target.dead) return;
    var en = ev.target;
    var t = (G.game && G.game.elapsed) || 0;
    ctx.save();
    ctx.translate(en.x, en.y);
    ctx.save();
    ctx.rotate(t * 1.9);
    for (var pass = 0; pass < 2; pass++) {
      ctx.strokeStyle = pass === 0 ? INK : '#ffe46b';
      ctx.lineWidth = pass === 0 ? 4.6 : 2.2;
      for (var i = 0; i < 4; i++) {
        var a = i * Math.PI * 0.5;
        ctx.beginPath(); ctx.arc(0, 0, en.radius + 11, a + 0.25, a + 1.05); ctx.stroke();
      }
    }
    ctx.restore();
    var by = -en.radius - 28;
    var txt = '◆ 悬赏 ' + Math.max(0, Math.ceil(ev.timeLeft)) + 's';
    ctx.font = '800 12px "Segoe UI","Microsoft YaHei",sans-serif';
    ctx.textAlign = 'center'; ctx.lineWidth = 3.5; ctx.strokeStyle = INK;
    ctx.strokeText(txt, 0, by);
    ctx.fillStyle = '#ffe46b';
    ctx.fillText(txt, 0, by);
    ctx.restore();
  };

  function drawEventMarker(ctx, wx, wy, color, label) {
    var vw = G.game.viewW;
    var vh = G.game.viewH;
    var sx = wx - G.game.camera.x + vw * 0.5;
    var sy = wy - G.game.camera.y + vh * 0.5;
    if (sx >= 32 && sx <= vw - 32 && sy >= 32 && sy <= vh - 32) return;
    var cx = vw * 0.5;
    var cy = vh * 0.5;
    var ang = Math.atan2(sy - cy, sx - cx);
    var pad = 62;
    var dist = Math.min(
      (vw * 0.5 - pad) / Math.max(0.001, Math.abs(Math.cos(ang))),
      (vh * 0.5 - pad) / Math.max(0.001, Math.abs(Math.sin(ang)))
    );
    var ax = cx + Math.cos(ang) * dist;
    var ay = cy + Math.sin(ang) * dist;

    ctx.save();
    ctx.translate(ax, ay);
    ctx.rotate(ang);
    ctx.fillStyle = color; ctx.strokeStyle = INK; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(13, 0); ctx.lineTo(0, -8); ctx.lineTo(-9, 0); ctx.lineTo(0, 8); ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = INK; ctx.beginPath(); ctx.arc(1, 0, 2.2, 0, Math.PI * 2); ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.font = '800 11px "Segoe UI","Microsoft YaHei",sans-serif';
    ctx.textAlign = 'center'; ctx.lineWidth = 3.2; ctx.strokeStyle = INK;
    ctx.strokeText(label, ax - Math.cos(ang) * 22, ay - Math.sin(ang) * 22 + 4);
    ctx.fillStyle = color;
    ctx.fillText(label, ax - Math.cos(ang) * 22, ay - Math.sin(ang) * 22 + 4);
    ctx.restore();
  }

  Events.drawScreenOverlay = function (ctx) {
    if (G.state !== 'PLAYING' || !Events.active) return;
    var ev = Events.active;
    if (ev.kind === 'blackbox') {
      drawEventMarker(ctx, ev.x, ev.y, '#ffae34', '◆ 黑匣子');
    } else if (ev.kind === 'bounty' && ev.target && !ev.target.dead) {
      drawEventMarker(ctx, ev.target.x, ev.target.y, '#ffe46b', '◆ 悬赏 ' + Math.max(0, Math.ceil(ev.timeLeft)) + 's');
    }
  };
})();
