(function () {
  var G = (window.G = window.G || {});
  var U = G.Util;
  var INK = '#070a12';

  var POD_INTERACT_R = 100;
  var POD_ARM_TIME = 5.0;
  var POD_MIN_GAP = 250;
  var CQC_RANGE = 220;

  var st = {
    contract: null,
    pendingDelay: 0,
    lastKind: null,
    toast: null,
    lastHp: 100,
    pod: null,
    fx: []
  };

  var dom = {
    hud: document.getElementById('contract-hud'),
    tag: document.getElementById('contract-tag'),
    title: document.getElementById('contract-title'),
    prog: document.getElementById('contract-prog'),
    fill: document.getElementById('contract-fill')
  };

  function clampSpot(x, y, pad) {
    var w = G.CFG.world;
    return { x: U.clamp(x, pad, w.width - pad), y: U.clamp(y, pad, w.height - pad) };
  }

  function isPodSpotSafe(x, y, minGap) {
    var w = G.CFG.world;
    var p = G.game && G.game.player;
    var cx = w.width * 0.5;
    var cy = w.height * 0.5;
    if (U.dist(x, y, cx, cy) < minGap) return false;
    if (p && U.dist(x, y, p.x, p.y) < minGap) return false;
    if (G.M3 && G.M3.furnace && U.dist(x, y, G.M3.furnace.x, G.M3.furnace.y) < minGap) return false;
    if (G.M3 && G.M3.beacon && U.dist(x, y, G.M3.beacon.x, G.M3.beacon.y) < minGap) return false;
    var shrines = (G.Shrines && G.Shrines.list) || [];
    for (var si = 0; si < shrines.length; si++) {
      if (U.dist(x, y, shrines[si].x, shrines[si].y) < minGap) return false;
    }
    var chests = (G.game && G.game.chests) || [];
    for (var ci = 0; ci < chests.length; ci++) {
      if (U.dist(x, y, chests[ci].x, chests[ci].y) < 160) return false;
    }
    var obs = (G.Scene && G.Scene.obstacles) || [];
    for (var oi = 0; oi < obs.length; oi++) {
      if (obs[oi] && U.dist(x, y, obs[oi].x, obs[oi].y) < (obs[oi].r || 30) + 95) return false;
    }
    if (G.Cover && G.Cover.getBarrels) {
      var bars = G.Cover.getBarrels();
      for (var bi = 0; bi < bars.length; bi++) {
        if (!bars[bi].dead && U.dist(x, y, bars[bi].x, bars[bi].y) < 110) return false;
      }
    }
    return true;
  }

  function spawnEscapePod() {
    var w = G.CFG.world;
    var cx = w.width * 0.5;
    var cy = w.height * 0.5;
    var inset = 240;
    var chosen = null;
    for (var i = 0; i < 48; i++) {
      var ang = Math.random() * Math.PI * 2;
      var dist = U.rand(560, 1180);
      var pt = clampSpot(cx + Math.cos(ang) * dist, cy + Math.sin(ang) * dist, inset);
      if (isPodSpotSafe(pt.x, pt.y, POD_MIN_GAP)) { chosen = pt; break; }
    }
    if (!chosen) chosen = clampSpot(cx - 640, cy + 520, inset);
    if (G.Cover && G.Cover.clearNear) G.Cover.clearNear(chosen.x, chosen.y, 120);
    st.pod = {
      x: chosen.x,
      y: chosen.y,
      radius: 26,
      used: false,
      armTimer: 0,
      armMax: POD_ARM_TIME
    };
    if (G.game) {
      G.game.spawnParticles(chosen.x, chosen.y, '#6bf3ff', 16, 220);
      if (G.game.spawnPlayerText) {
        G.game.spawnPlayerText('单人紧急逃生舱已着陆（[E] 弃包保装撤离）', '#7ef3ff', 15);
      }
    }
  }

  function rollContract(waveNum) {
    var w = Math.max(1, waveNum || 1);
    var pool = w >= 2 ? ['blitz', 'flawless', 'hunter', 'cqc'] : ['blitz', 'flawless', 'cqc'];
    var filtered = [];
    for (var i = 0; i < pool.length; i++) {
      if (pool[i] !== st.lastKind) filtered.push(pool[i]);
    }
    var pickList = filtered.length ? filtered : pool;
    var kind = pickList[Math.floor(Math.random() * pickList.length)];
    st.lastKind = kind;

    var c;
    if (kind === 'blitz') {
      c = { kind: 'blitz', tag: '速杀契约', title: '限时歼灭', cur: 0, goal: 8 + Math.min(8, w), timeLeft: 24.0, maxTime: 24.0 };
    } else if (kind === 'flawless') {
      c = { kind: 'flawless', tag: '铁壁契约', title: '无损血连斩', cur: 0, goal: 7 + Math.min(6, Math.floor(w * 0.7)), timeLeft: 36.0, maxTime: 36.0 };
    } else if (kind === 'hunter') {
      c = { kind: 'hunter', tag: '猎手契约', title: '击杀精英/掠夺者/Boss', cur: 0, goal: 1, timeLeft: 42.0, maxTime: 42.0 };
    } else {
      c = { kind: 'cqc', tag: '突袭契约', title: '近距 220px 歼灭', cur: 0, goal: 5 + Math.min(5, Math.floor(w * 0.5)), timeLeft: 28.0, maxTime: 28.0 };
    }
    st.contract = c;
    st.lastHp = (G.game && G.game.player) ? G.game.player.hp : 100;
    if (G.SFX) G.SFX.play('eventAlert');
    if (G.game && G.game.spawnPlayerText) {
      G.game.spawnPlayerText('新契约：' + c.tag + ' · ' + c.title + ' (' + c.goal + ')', '#ffd86b', 15);
    }
    syncHud();
  }

  function pushFx(entry) {
    st.fx.push(entry);
    while (st.fx.length > 12) st.fx.shift();
  }

  function completeContract() {
    var c = st.contract;
    st.contract = null;
    var p = G.game && G.game.player;
    var wave = (G.game && G.game.wave) || 1;
    if (p && G.Items && G.Items.rollFromDropTable && G.Items.spawnDrop) {
      var reward = G.Items.rollFromDropTable('bounty', { wave: wave });
      if (reward) {
        G.Items.spawnDrop(reward, p.x, p.y, Math.random() * Math.PI * 2, { isFreshLoot: true });
      }
    }
    if (p) {
      pushFx({ kind: 'contractDone', x: p.x, y: p.y, timer: 0.45, max: 0.45, maxR: 120 });
      if (G.Scene && G.Scene.addDecal) G.Scene.addDecal('relic', p.x, p.y, 26, Math.random() * Math.PI * 2);
      G.game.spawnParticles(p.x, p.y, '#ffd86b', 20, 280);
      if (G.game.addDirectionalShake) G.game.addDirectionalShake(0, -1, 6.0, 0.14);
      if (G.game.spawnPlayerText) {
        G.game.spawnPlayerText('★ 契约达成：' + (c ? c.tag : '') + ' · 高危战利品空投 ★', '#2ef5c8', 16);
      }
    }
    if (G.SFX) G.SFX.play('eventDone');
    st.toast = { tag: '契约达成', title: (c ? c.tag : '悬赏') + ' · 战利品已投放', cls: 'is-done', timer: 2.8 };
    syncHud();
  }

  function syncHud() {
    if (!dom.hud) return;
    var show = G.state === 'PLAYING' || G.state === 'INVENTORY' || G.state === 'FURNACE' || G.state === 'CORE_PICK';
    if (!show || (!st.contract && !st.toast)) {
      dom.hud.classList.add('hidden');
      return;
    }
    dom.hud.classList.remove('hidden', 'is-done', 'is-fail', 'is-urgent');
    if (st.contract) {
      var c = st.contract;
      var pct = U.clamp((c.cur / Math.max(1, c.goal)) * 100, 0, 100);
      if (c.timeLeft <= 6) dom.hud.classList.add('is-urgent');
      if (dom.tag) dom.tag.textContent = c.tag;
      if (dom.title) dom.title.textContent = c.title;
      if (dom.prog) dom.prog.textContent = c.cur + '/' + c.goal + ' · ' + Math.max(0, Math.ceil(c.timeLeft)) + 's';
      if (dom.fill) dom.fill.style.width = pct.toFixed(1) + '%';
    } else if (st.toast) {
      dom.hud.classList.add(st.toast.cls || 'is-done');
      if (dom.tag) dom.tag.textContent = st.toast.tag;
      if (dom.title) dom.title.textContent = st.toast.title;
      if (dom.prog) dom.prog.textContent = st.toast.cls === 'is-done' ? 'DONE' : 'MISS';
      if (dom.fill) dom.fill.style.width = st.toast.cls === 'is-done' ? '100%' : '0%';
    }
  }

  function onEnemyKilled(enemy) {
    if (G.state !== 'PLAYING' || !st.contract || !enemy) return;
    var c = st.contract;
    var p = G.game && G.game.player;
    if (c.kind === 'flawless' && p) {
      if (p.hp < st.lastHp - 0.01) {
        if (c.cur > 0 && G.game && G.game.spawnPlayerText) {
          G.game.spawnPlayerText('铁壁契约：生命受损，连斩归零', '#ff9a3d', 14);
        }
        c.cur = 0;
        st.lastHp = p.hp;
        syncHud();
        return;
      }
      st.lastHp = p.hp;
      c.cur += 1;
    } else if (c.kind === 'blitz') {
      c.cur += 1;
    } else if (c.kind === 'hunter') {
      if (enemy.isElite || enemy.isRaider || enemy.isBoss || enemy.isBounty || enemy.isVoidMirror) c.cur += 1;
    } else if (c.kind === 'cqc') {
      if (p && U.dist(p.x, p.y, enemy.x, enemy.y) <= CQC_RANGE + (enemy.radius || 0)) c.cur += 1;
    }
    if (c.cur >= c.goal) {
      completeContract();
    } else {
      syncHud();
    }
  }

  function tryInteract() {
    if (G.state !== 'PLAYING' || !st.pod || st.pod.used) return false;
    var p = G.game && G.game.player;
    if (!p) return false;
    var in2DPod = !!(G.DimCinema && G.DimCinema.isIn2DMode && G.DimCinema.isIn2DMode());
    var podDist = in2DPod
      ? ((G.DimCinema.isPointIn2DLane && !G.DimCinema.isPointIn2DLane(st.pod.y)) ? Infinity : Math.abs(p.x - st.pod.x))
      : U.dist(p.x, p.y, st.pod.x, st.pod.y);
    if (podDist > POD_INTERACT_R) return false;

    if (st.pod.armTimer <= 0) {
      st.pod.armTimer = st.pod.armMax;
      pushFx({ kind: 'podArm', x: st.pod.x, y: st.pod.y, timer: 0.36, max: 0.36, maxR: 92 });
      G.game.spawnParticles(st.pod.x, st.pod.y, '#ffd86b', 16, 220);
      if (G.SFX) G.SFX.play('beaconReady');
      if (G.game.spawnPlayerText) {
        G.game.spawnPlayerText('⚠ 逃生舱已解锁！5s 内再按 [E] 弃包紧急撤离', '#ffd86b', 16);
      }
      return true;
    }

    st.pod.used = true;
    st.pod.armTimer = 0;
    pushFx({ kind: 'podLaunch', x: st.pod.x, y: st.pod.y, timer: 0.5, max: 0.5, maxR: 150 });
    G.game.spawnParticles(st.pod.x, st.pod.y, '#7ef3ff', 24, 320);
    if (G.M3 && G.M3.triggerPodExtraction) {
      G.M3.triggerPodExtraction();
    }
    return true;
  }

  function onWaveStart(waveNum) {
    if (!st.contract && st.pendingDelay <= 0) {
      st.pendingDelay = waveNum <= 1 ? 3.0 : 2.5;
    }
    if (waveNum >= 2 && !st.pod) {
      spawnEscapePod();
    }
  }

  function update(dt) {
    if (G.state !== 'PLAYING') return;
    var p = G.game && G.game.player;

    if (st.toast) {
      st.toast.timer -= dt;
      if (st.toast.timer <= 0) st.toast = null;
    }

    if (!st.contract && st.pendingDelay > 0) {
      st.pendingDelay -= dt;
      if (st.pendingDelay <= 0) {
        st.pendingDelay = 0;
        rollContract((G.game && G.game.wave) || 1);
      }
    }

    if (st.contract) {
      var c = st.contract;
      if (c.kind === 'flawless' && p) {
        if (p.hp < st.lastHp - 0.01 && c.cur > 0) {
          c.cur = 0;
          if (G.game && G.game.spawnPlayerText) G.game.spawnPlayerText('铁壁契约：生命受损，连斩归零', '#ff9a3d', 14);
        }
        st.lastHp = p.hp;
      }
      c.timeLeft -= dt;
      if (c.timeLeft <= 0) {
        st.toast = { tag: '契约超时', title: c.tag + ' 已过期（无惩罚）', cls: 'is-fail', timer: 2.2 };
        st.contract = null;
      }
    }

    if (st.pod && !st.pod.used && st.pod.armTimer > 0) {
      st.pod.armTimer = Math.max(0, st.pod.armTimer - dt);
      if (st.pod.armTimer === 0 && G.game && G.game.spawnPlayerText) {
        G.game.spawnPlayerText('逃生舱舱门重新闭锁', '#9fb0c8', 14);
      }
    }

    for (var i = st.fx.length - 1; i >= 0; i--) {
      st.fx[i].timer -= dt;
      if (st.fx[i].timer <= 0) st.fx.splice(i, 1);
    }

    syncHud();
  }

  function traceOctagon(ctx, r, oy) {
    ctx.beginPath();
    for (var i = 0; i < 8; i++) {
      var a = (Math.PI / 4) * i + Math.PI / 8;
      var px = Math.cos(a) * r;
      var py = Math.sin(a) * r + (oy || 0);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  function drawTooltip(ctx, x, y, text, borderCol, txtCol) {
    ctx.save();
    ctx.font = '800 12px "Segoe UI","Microsoft YaHei",sans-serif';
    var bw = ctx.measureText(text).width + 18;
    var bh = 26;
    var bx = x - bw * 0.5;
    var by = y - 62;
    ctx.beginPath();
    ctx.moveTo(bx + 6, by); ctx.lineTo(bx + bw, by); ctx.lineTo(bx + bw, by + bh - 6);
    ctx.lineTo(bx + bw - 6, by + bh); ctx.lineTo(bx, by + bh); ctx.lineTo(bx, by + 6);
    ctx.closePath();
    ctx.fillStyle = 'rgba(10, 14, 22, 0.94)';
    ctx.fill();
    ctx.strokeStyle = INK; ctx.lineWidth = 3.5; ctx.stroke();
    ctx.strokeStyle = borderCol; ctx.lineWidth = 1.6; ctx.stroke();
    ctx.fillStyle = txtCol || borderCol;
    ctx.textAlign = 'center';
    ctx.fillText(text, x, by + 17);
    ctx.restore();
  }

  function drawGround(ctx) {
    var t = (G.game && G.game.elapsed) || 0;

    for (var fi = 0; fi < st.fx.length; fi++) {
      var fx = st.fx[fi];
      var prog = 1 - U.clamp(fx.timer / Math.max(0.01, fx.max), 0, 1);
      var alpha = 1 - prog;
      var rad = fx.maxR * (0.2 + prog * 0.8);
      ctx.save();
      ctx.translate(fx.x, fx.y);
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = INK; ctx.lineWidth = 6;
      ctx.beginPath(); ctx.arc(0, 0, rad, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = fx.kind === 'contractDone' ? '#ffd86b' : '#6bf3ff';
      ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.arc(0, 0, rad, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }

    var pod = st.pod;
    if (!pod) return;
    var armed = !pod.used && pod.armTimer > 0;
    var pulse = 0.55 + Math.sin(t * (armed ? 10 : 3.6)) * 0.45;
    var in2D = !!(G.DimCinema && G.DimCinema.isIn2DMode && G.DimCinema.isIn2DMode());
    var inLanePod = !in2D || !G.DimCinema.isPointIn2DLane || G.DimCinema.isPointIn2DLane(pod.y);
    var drawPy = in2D ? (inLanePod ? G.DimCinema.st.anchorY : (G.DimCinema.st.anchorY + (pod.y - G.DimCinema.st.anchorY) * 0.15)) : pod.y;

    ctx.save();
    if (in2D && !inLanePod) ctx.globalAlpha = 0.2;
    ctx.translate(pod.x, drawPy);

    // 停机缓冲基座
    ctx.fillStyle = 'rgba(4, 6, 12, 0.52)';
    ctx.beginPath(); ctx.ellipse(0, 18, 34, 14, 0, 0, Math.PI * 2); ctx.fill();
    traceOctagon(ctx, 32, 0);
    ctx.fillStyle = pod.used ? '#151b26' : '#162436';
    ctx.fill();
    ctx.strokeStyle = INK; ctx.lineWidth = 2.8; ctx.stroke();
    ctx.strokeStyle = pod.used ? '#4a5568' : (armed ? '#ffd86b' : 'rgba(107, 243, 255, 0.6)');
    ctx.lineWidth = 1.6;
    traceOctagon(ctx, 26, 0); ctx.stroke();

    if (!pod.used) {
      // 4 条液压支脚
      ctx.strokeStyle = INK; ctx.lineWidth = 4;
      for (var li = 0; li < 4; li++) {
        var la = Math.PI * 0.25 + li * Math.PI * 0.5;
        ctx.beginPath();
        ctx.moveTo(Math.cos(la) * 12, Math.sin(la) * 12);
        ctx.lineTo(Math.cos(la) * 26, Math.sin(la) * 26);
        ctx.stroke();
      }
      // 逃生舱主体（硬墨钛白 + 青蓝舱盖）
      ctx.fillStyle = '#25354c'; ctx.strokeStyle = INK; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.ellipse(0, 4, 17, 15, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = armed ? '#fff2c2' : '#d8eefc';
      ctx.beginPath(); ctx.ellipse(0, -3, 15, 13, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = armed ? '#ff9a3d' : '#4ef2ff';
      ctx.beginPath(); ctx.ellipse(0, -5, 8.5, 6.5, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      // 顶部脉冲信标灯
      ctx.globalAlpha = pulse;
      ctx.fillStyle = armed ? '#ffd86b' : '#e6ffff';
      ctx.beginPath(); ctx.arc(0, -5, 3.2, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;

      // 预热倒计时环
      if (armed) {
        var frac = U.clamp(pod.armTimer / Math.max(0.01, pod.armMax), 0, 1);
        ctx.strokeStyle = '#ffd86b'; ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(0, 0, 38, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * frac);
        ctx.stroke();
      }
    }
    ctx.restore();

    if (G.state === 'PLAYING' && !pod.used && !(G.Items && G.Items.lockedTarget)) {
      var p = G.game && G.game.player;
      var tipDist = in2D ? (inLanePod ? Math.abs(p.x - pod.x) : Infinity) : U.dist(p.x, p.y, pod.x, pod.y);
      if (p && tipDist <= POD_INTERACT_R) {
        if (armed) {
          drawTooltip(ctx, pod.x, drawPy, '[E] 再按确认弃包撤离！（保战备+首饰 · ' + pod.armTimer.toFixed(1) + 's）', '#ffd86b', '#fff2b8');
        } else {
          drawTooltip(ctx, pod.x, pod.y, '[E] 单人紧急逃生舱（无通缉 · 需放弃物资包）', '#6bf3ff', '#e0fbff');
        }
      }
    }
  }

  function drawScreenOverlay(ctx) {
    if (G.state !== 'PLAYING' || !st.pod || st.pod.used) return;
    var pod = st.pod;
    var armed = pod.armTimer > 0;
    if (!armed) return;
    var vw = G.game.viewW;
    var vh = G.game.viewH;
    var sx = pod.x - G.game.camera.x + vw * 0.5;
    var sy = pod.y - G.game.camera.y + vh * 0.5;
    if (sx >= 30 && sx <= vw - 30 && sy >= 30 && sy <= vh - 30) return;
    var ang = Math.atan2(sy - vh * 0.5, sx - vw * 0.5);
    var pad = 54;
    var dist = Math.min(
      (vw * 0.5 - pad) / Math.max(0.001, Math.abs(Math.cos(ang))),
      (vh * 0.5 - pad) / Math.max(0.001, Math.abs(Math.sin(ang)))
    );
    var ax = vw * 0.5 + Math.cos(ang) * dist;
    var ay = vh * 0.5 + Math.sin(ang) * dist;
    ctx.save();
    ctx.translate(ax, ay);
    ctx.rotate(ang);
    ctx.fillStyle = '#ffd86b'; ctx.strokeStyle = INK; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.moveTo(12, 0); ctx.lineTo(-7, -7); ctx.lineTo(-4, 0); ctx.lineTo(-7, 7); ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.restore();
  }

  function reset() {
    st.contract = null;
    st.pendingDelay = 0;
    st.lastKind = null;
    st.toast = null;
    st.lastHp = (G.game && G.game.player) ? G.game.player.hp : 100;
    st.pod = null;
    st.fx = [];
    syncHud();
  }

  function onDeepDive() {
    st.contract = null;
    st.pendingDelay = 2.2;
    st.toast = null;
    st.fx = [];
    spawnEscapePod();
    syncHud();
  }

  function getPod() {
    return (st.pod && !st.pod.used) ? st.pod : null;
  }

  G.ContractsPod = {
    reset: reset,
    onDeepDive: onDeepDive,
    onWaveStart: onWaveStart,
    onEnemyKilled: onEnemyKilled,
    tryInteract: tryInteract,
    update: update,
    drawGround: drawGround,
    drawScreenOverlay: drawScreenOverlay,
    getPod: getPod,
    syncHud: syncHud
  };
})();
