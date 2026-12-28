(function () {
  var G = (window.G = window.G || {});
  var U = G.Util;
  var INK = '#070a12';

  var KILL_CDR_SEC = 0.6;

  var TACTICAL_ICON = {
    emp:
      '<svg viewBox="0 0 44 44" width="38" height="38" aria-hidden="true">' +
      '<polygon points="22,3 39,12.5 39,31.5 22,41 5,31.5 5,12.5" fill="#102536" stroke="' + INK + '" stroke-width="2.2"/>' +
      '<circle cx="22" cy="22" r="10" fill="none" stroke="#4ef2ff" stroke-width="2.4" stroke-dasharray="5 3"/>' +
      '<polygon points="24,10 15,24 22,24 20,34 29,20 22,20" fill="#d9fcff" stroke="' + INK + '" stroke-width="1.3"/></svg>',
    aegis:
      '<svg viewBox="0 0 44 44" width="38" height="38" aria-hidden="true">' +
      '<path d="M22 4 L37 10 V22 C37 31 30 37 22 40 C14 37 7 31 7 22 V10 Z" fill="#112b3d" stroke="' + INK + '" stroke-width="2.2"/>' +
      '<path d="M22 9 L32 13 V22 C32 28 27.5 32.5 22 35 C16.5 32.5 12 28 12 22 V13 Z" fill="none" stroke="#6bf3ff" stroke-width="2.4"/>' +
      '<rect x="19.5" y="14" width="5" height="15" fill="#e6ffff"/><rect x="14.5" y="19" width="15" height="5" fill="#e6ffff"/></svg>',
    stim:
      '<svg viewBox="0 0 44 44" width="38" height="38" aria-hidden="true">' +
      '<polygon points="22,4 38,22 22,40 6,22" fill="#2e210e" stroke="' + INK + '" stroke-width="2.2"/>' +
      '<polygon points="22,10 31,22 22,34 13,22" fill="#ffd86b" stroke="' + INK + '" stroke-width="1.6"/>' +
      '<polygon points="22,15 26,22 22,29 18,22" fill="#fff6cf"/></svg>'
  };

  var st = {
    id: 'emp', cd: 0, maxCd: 18.0,
    stimTimer: 0, stimMax: 4.5, stimHealPool: 0, stimOverweightDash: 0,
    barrier: 0, barrierMax: 45, barrierTimer: 0, barrierMaxTimer: 3.5,
    lastKills: 0, fx: [], modalOpen: false, bound: false
  };

  var dom = {};

  function getOrder() { return (G.CFG && G.CFG.tacticalOrder) || ['emp', 'aegis', 'stim']; }

  function getCfg(id) {
    var map = (G.CFG && G.CFG.tacticals) || {};
    var key = id || st.id || (G.CFG && G.CFG.defaultTactical) || 'emp';
    return map[key] || map.emp || {
      id: 'emp', name: 'EMP 脉冲发生器', shortName: 'EMP 脉冲', en: 'EMP PULSE',
      accent: '#4ef2ff', cooldown: 18.0, radius: 300, slowDuration: 2.2, slowMult: 0.5,
      dmgMult: 1.8, knockForce: 460, desc: '清除 300px 内全部敌方弹幕，震退普通怪并施加 2.2s 强减速'
    };
  }

  function getSelectedId() {
    if (G.Stash && G.Stash.getSelectedTactical) return G.Stash.getSelectedTactical();
    return (G.CFG && G.CFG.defaultTactical) || 'emp';
  }

  function cacheDom() {
    dom = {
      hud: document.getElementById('tactical-hud'),
      hudName: document.getElementById('tactical-hud-name'),
      hudStatus: document.getElementById('tactical-hud-status'),
      hudFill: document.getElementById('tactical-hud-fill'),
      lobbyBtn: document.getElementById('lobby-tactical-btn'),
      overlay: document.getElementById('tactical-overlay'),
      grid: document.getElementById('tactical-grid'),
      closeBtn: document.getElementById('tactical-close')
    };
  }

  function syncLobbyBtn() {
    if (!dom.lobbyBtn) return;
    var cfg = getCfg(getSelectedId());
    dom.lobbyBtn.textContent = '战术: ' + (cfg.shortName || cfg.name);
    dom.lobbyBtn.setAttribute('data-tactical', cfg.id);
  }

  function renderLobbyModal() {
    if (!dom.grid) return;
    var selId = getSelectedId();
    var order = getOrder();
    dom.grid.textContent = '';

    for (var i = 0; i < order.length; i++) {
      var c = getCfg(order[i]);
      if (!c) continue;
      var active = c.id === selId;
      var card = document.createElement('button');
      card.type = 'button';
      card.className = 'tactical-option' + (active ? ' is-selected' : '');
      card.setAttribute('data-tactical', c.id);

      var head = document.createElement('div');
      head.className = 'tactical-opt-head';

      var iconWrap = document.createElement('div');
      iconWrap.className = 'tactical-opt-icon';
      iconWrap.innerHTML = TACTICAL_ICON[c.id] || '';
      head.appendChild(iconWrap);

      var titleWrap = document.createElement('div');
      titleWrap.className = 'tactical-opt-titles';
      var en = document.createElement('div');
      en.className = 'tactical-opt-en';
      en.textContent = c.en || 'TACTICAL';
      var nm = document.createElement('div');
      nm.className = 'tactical-opt-name';
      nm.style.color = c.accent || '#4ef2ff';
      nm.textContent = c.name;
      titleWrap.appendChild(en);
      titleWrap.appendChild(nm);
      head.appendChild(titleWrap);

      var badge = document.createElement('span');
      badge.className = 'tactical-opt-cd';
      badge.textContent = active ? '已装备' : ('CD ' + Math.round(c.cooldown) + 's');
      head.appendChild(badge);

      var desc = document.createElement('div');
      desc.className = 'tactical-opt-desc';
      desc.textContent = c.desc;

      var foot = document.createElement('div');
      foot.className = 'tactical-opt-foot';
      foot.textContent = '冷却 ' + Math.round(c.cooldown) + 's · 每次击杀 -' + KILL_CDR_SEC.toFixed(1) + 's · 快捷键 [R]';

      card.appendChild(head);
      card.appendChild(desc);
      card.appendChild(foot);

      (function (tacId, btnEl) {
        btnEl.addEventListener('click', function (ev) {
          ev.currentTarget.blur();
          if (G.Stash && G.Stash.setSelectedTactical) G.Stash.setSelectedTactical(tacId);
          st.id = tacId;
          if (G.SFX) G.SFX.play('swap');
          syncLobbyBtn();
          renderLobbyModal();
        });
      })(c.id, card);

      dom.grid.appendChild(card);
    }
  }

  function openLobbyModal() {
    if (G.state !== 'LOBBY' || !dom.overlay) return;
    st.modalOpen = true;
    renderLobbyModal();
    dom.overlay.classList.remove('hidden');
  }

  function closeLobbyModal() {
    if (!dom.overlay) return;
    st.modalOpen = false;
    dom.overlay.classList.add('hidden');
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  }

  function syncHUD() {
    if (!dom.hud) return;
    var c = getCfg(st.id);
    if (dom.hudName) dom.hudName.textContent = c.shortName || c.name;
    dom.hud.classList.remove('is-ready', 'is-active', 'is-cooling');

    var pct = 100;
    var statusTxt = '就绪';
    if (st.stimTimer > 0) {
      dom.hud.classList.add('is-active');
      pct = U.clamp((st.stimTimer / Math.max(0.01, st.stimMax)) * 100, 0, 100);
      statusTxt = '激活 ' + st.stimTimer.toFixed(1) + 's';
    } else if (st.barrier > 0 && st.barrierTimer > 0) {
      dom.hud.classList.add('is-active');
      pct = U.clamp((st.barrier / Math.max(1, st.barrierMax)) * 100, 0, 100);
      statusTxt = '屏障 ' + Math.ceil(st.barrier);
    } else if (st.cd > 0) {
      dom.hud.classList.add('is-cooling');
      pct = U.clamp((1 - st.cd / Math.max(0.01, st.maxCd)) * 100, 0, 100);
      statusTxt = st.cd.toFixed(1) + 's';
    } else {
      dom.hud.classList.add('is-ready');
      pct = 100;
      statusTxt = '就绪';
    }

    if (dom.hudStatus) dom.hudStatus.textContent = statusTxt;
    if (dom.hudFill) {
      dom.hudFill.style.width = pct.toFixed(1) + '%';
      dom.hudFill.style.background = c.accent || '#4ef2ff';
    }
  }

  function pushFx(entry) {
    st.fx.push(entry);
    while (st.fx.length > 16) st.fx.shift();
  }

  function activateEmp(p, c) {
    var rad = c.radius || 300;
    var cleared = 0;
    var bullets = (G.game && G.game.bullets) || [];
    for (var bi = bullets.length - 1; bi >= 0; bi--) {
      var bul = bullets[bi];
      if (!bul || bul.isPlayer) continue;
      if (U.dist(p.x, p.y, bul.x, bul.y) <= rad + (bul.radius || 0)) {
        if (cleared < 14) G.game.spawnParticles(bul.x, bul.y, '#4ef2ff', 2, 130);
        bullets.splice(bi, 1);
        cleared += 1;
      }
    }

    var hostiles = (G.getAllHostiles ? G.getAllHostiles() : (G.game.enemies || [])).slice();
    var empDmg = Math.max(18, Math.round(((p.stats && p.stats.damage) || 24) * (c.dmgMult || 1.8)));
    var slowDur = c.slowDuration || 2.2;
    var slowMult = c.slowMult || 0.5;
    var kbBase = c.knockForce || 460;
    for (var hi = 0; hi < hostiles.length; hi++) {
      var e = hostiles[hi];
      if (!e || e.dead || e.hp <= 0) continue;
      if (U.dist(p.x, p.y, e.x, e.y) <= rad + (e.radius || 0)) {
        var ang = Math.atan2(e.y - p.y, e.x - p.x);
        e.slowTimer = Math.max(e.slowTimer || 0, slowDur);
        e.slowMult = Math.min(e.slowMult || 1, slowMult);
        if (!e.isBoss && !e.isRaider && !e.isVoidMirror && typeof e.kbX === 'number') {
          var force = kbBase * (1 - (e.knockbackResist || 0));
          e.kbX += Math.cos(ang) * force;
          e.kbY += Math.sin(ang) * force;
        }
        e.takeDamage(empDmg, ang, null, false, true);
      }
    }

    pushFx({ kind: 'emp', x: p.x, y: p.y, maxR: rad, timer: 0.36, max: 0.36 });
    G.game.spawnParticles(p.x, p.y, '#4ef2ff', 18, 280);
    if (G.game.addShake) G.game.addShake(7);
    if (G.SFX) G.SFX.play('tacticalEmp');
    if (G.game.spawnPlayerText) {
      G.game.spawnPlayerText(cleared > 0 ? ('EMP 脉冲！清除 ' + cleared + ' 弹幕') : 'EMP 脉冲释放！', '#4ef2ff', 15);
    }
  }

  function activateAegis(p, c) {
    p.shieldRegenTimer = 0;
    p.protectInvuln = Math.max(p.protectInvuln || 0, c.invulnTime || 0.45);
    var restoreGoal = Math.max(c.restoreMin || 35, Math.ceil((p.maxShield || 0) * (c.restoreRatio || 0.50)));
    var restored = 0;
    if (p.maxShield > 0) {
      var prev = p.shield || 0;
      p.shield = Math.min(p.maxShield, prev + restoreGoal);
      restored = Math.max(0, Math.round(p.shield - prev));
    }
    var barrierCap = c.barrierAmount || 45;
    var extraBarrier = Math.max(0, barrierCap - restored);
    if (extraBarrier > 0) {
      st.barrier = Math.max(st.barrier, extraBarrier);
      st.barrierMax = barrierCap;
      st.barrierTimer = c.barrierDuration || 3.5;
      st.barrierMaxTimer = c.barrierDuration || 3.5;
    }

    pushFx({ kind: 'aegis', x: p.x, y: p.y, maxR: 74, timer: 0.32, max: 0.32 });
    G.game.spawnParticles(p.x, p.y, '#6bf3ff', 16, 220);
    if (G.SFX) G.SFX.play('tacticalAegis');
    if (G.game.spawnPlayerText) {
      var msg = restored > 0 && extraBarrier > 0
        ? ('纳米电容：+' + restored + '盾 / +' + extraBarrier + '屏障')
        : (restored > 0 ? ('纳米电容：护盾 +' + restored) : ('纳米屏障 +' + extraBarrier + '（3.5s）'));
      G.game.spawnPlayerText(msg, '#6bf3ff', 15);
    }
  }

  function activateStim(p, c) {
    st.stimMax = c.duration || 4.5;
    st.stimTimer = st.stimMax;
    st.stimHealPool = 0;
    st.stimOverweightDash = c.overweightDashCharges != null ? c.overweightDashCharges : 1;
    pushFx({ kind: 'stim', x: p.x, y: p.y, maxR: 64, timer: 0.28, max: 0.28 });
    G.game.spawnParticles(p.x, p.y, '#ffd86b', 16, 240);
    if (G.SFX) G.SFX.play('tacticalStim');
    if (G.game.spawnPlayerText) {
      G.game.spawnPlayerText('肾上腺素激活！移速+25% · 射速+28%', '#ffd86b', 15);
    }
  }

  function tryActivate() {
    if (G.state !== 'PLAYING') return false;
    if (G.VoidCore && G.VoidCore.isScoping && G.VoidCore.isScoping()) return false;
    var p = G.game && G.game.player;
    if (!p || p.hp <= 0) return false;
    if (st.cd > 0) return false;

    var c = getCfg(st.id);
    st.maxCd = c.cooldown || 18.0;
    st.cd = st.maxCd;

    if (c.id === 'aegis') activateAegis(p, c);
    else if (c.id === 'stim') activateStim(p, c);
    else activateEmp(p, c);

    st.lastKills = (G.game && G.game.kills) || 0;
    syncHUD();
    return true;
  }

  function absorbDamage(amount) {
    if (!(amount > 0) || st.barrier <= 0 || st.barrierTimer <= 0) {
      return { absorbed: 0, remaining: amount };
    }
    var blocked = Math.min(st.barrier, amount);
    st.barrier = Math.max(0, st.barrier - blocked);
    if (st.barrier <= 0) st.barrierTimer = 0;
    syncHUD();
    return { absorbed: blocked, remaining: Math.max(0, amount - blocked) };
  }

  function getMoveSpeedMult() {
    if (G.state !== 'PLAYING' || st.stimTimer <= 0) return 1.0;
    return getCfg('stim').speedMult || 1.25;
  }

  function getFireRateMult() {
    if (G.state !== 'PLAYING' || st.stimTimer <= 0) return 1.0;
    return getCfg('stim').fireRateMult || 1.28;
  }

  function consumeOverweightDash() {
    if (G.state !== 'PLAYING' || st.stimTimer <= 0 || st.stimOverweightDash <= 0) return false;
    st.stimOverweightDash -= 1;
    return true;
  }

  function update(dt) {
    if (G.state !== 'PLAYING') return;
    var game = G.game;
    var p = game && game.player;

    var curKills = (game && game.kills) || 0;
    if (curKills > st.lastKills) {
      var delta = curKills - st.lastKills;
      if (st.cd > 0) st.cd = Math.max(0, st.cd - delta * KILL_CDR_SEC);
      st.lastKills = curKills;
    } else if (curKills < st.lastKills) {
      st.lastKills = curKills;
    }

    var cdRate = (G.Protocols && G.Protocols.getTacticalCdRate) ? G.Protocols.getTacticalCdRate() : 1.0;
    if (st.cd > 0) st.cd = Math.max(0, st.cd - dt * cdRate);

    if (st.barrierTimer > 0) {
      st.barrierTimer = Math.max(0, st.barrierTimer - dt);
      if (st.barrierTimer <= 0) st.barrier = 0;
    }

    if (st.stimTimer > 0) {
      st.stimTimer = Math.max(0, st.stimTimer - dt);
      if (p && p.hp > 0 && p.hp < p.stats.maxHp) {
        var sc = getCfg('stim');
        var healRate = (p.stats.maxHp * (sc.healRatio || 0.20)) / Math.max(0.5, st.stimMax || 4.5);
        st.stimHealPool += healRate * dt;
        if (st.stimHealPool >= 1) {
          var heal = Math.floor(st.stimHealPool);
          st.stimHealPool -= heal;
          p.hp = Math.min(p.stats.maxHp, p.hp + heal);
        }
      }
      if (st.stimTimer <= 0) {
        st.stimOverweightDash = 0;
        st.stimHealPool = 0;
      }
    }

    for (var i = st.fx.length - 1; i >= 0; i--) {
      st.fx[i].timer -= dt;
      if (st.fx[i].timer <= 0) st.fx.splice(i, 1);
    }

    syncHUD();
  }

  function traceHex(ctx, r) {
    ctx.beginPath();
    for (var i = 0; i < 6; i++) {
      var a = (Math.PI / 3) * i - Math.PI / 6;
      var px = Math.cos(a) * r;
      var py = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  function drawWorld(ctx) {
    var p = G.game && G.game.player;
    var t = (G.game && G.game.elapsed) || 0;

    for (var i = 0; i < st.fx.length; i++) {
      var fx = st.fx[i];
      var prog = 1 - U.clamp(fx.timer / Math.max(0.01, fx.max), 0, 1);
      var alpha = 1 - prog;
      var rad = fx.maxR * (0.18 + prog * 0.82);
      ctx.save();
      ctx.translate(fx.x, fx.y);
      ctx.globalAlpha = alpha;
      if (fx.kind === 'emp') {
        ctx.fillStyle = 'rgba(78, 242, 255, ' + (alpha * 0.16).toFixed(3) + ')';
        ctx.beginPath(); ctx.arc(0, 0, rad, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = INK; ctx.lineWidth = 7;
        ctx.beginPath(); ctx.arc(0, 0, rad, 0, Math.PI * 2); ctx.stroke();
        ctx.strokeStyle = '#4ef2ff'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(0, 0, rad, 0, Math.PI * 2); ctx.stroke();
        ctx.rotate(prog * 1.4);
        traceHex(ctx, rad * 0.86);
        ctx.strokeStyle = '#d9fcff'; ctx.lineWidth = 1.6; ctx.stroke();
      } else if (fx.kind === 'aegis') {
        ctx.rotate(prog * 0.9);
        traceHex(ctx, rad);
        ctx.strokeStyle = INK; ctx.lineWidth = 6; ctx.stroke();
        ctx.strokeStyle = '#6bf3ff'; ctx.lineWidth = 2.6; ctx.stroke();
      } else {
        ctx.strokeStyle = INK; ctx.lineWidth = 5;
        ctx.beginPath(); ctx.arc(0, 0, rad, 0, Math.PI * 2); ctx.stroke();
        ctx.strokeStyle = '#ffd86b'; ctx.lineWidth = 2.4;
        ctx.beginPath(); ctx.arc(0, 0, rad, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.restore();
    }

    if (!p || G.state === 'DEAD') return;

    if (st.barrier > 0 && st.barrierTimer > 0) {
      var br = p.radius + 11;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(t * 1.6);
      traceHex(ctx, br);
      ctx.fillStyle = 'rgba(107, 243, 255, 0.14)';
      ctx.fill();
      ctx.strokeStyle = INK; ctx.lineWidth = 4.2; ctx.stroke();
      ctx.strokeStyle = '#6bf3ff'; ctx.lineWidth = 2.0; ctx.stroke();
      ctx.restore();
    }

    if (st.stimTimer > 0) {
      var sr = p.radius + 10;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(-t * 3.8);
      for (var k = 0; k < 3; k++) {
        var a0 = (Math.PI * 2 * k) / 3;
        ctx.strokeStyle = INK; ctx.lineWidth = 4.4;
        ctx.beginPath(); ctx.arc(0, 0, sr, a0, a0 + 0.72); ctx.stroke();
        ctx.strokeStyle = '#ffd86b'; ctx.lineWidth = 2.2;
        ctx.beginPath(); ctx.arc(0, 0, sr, a0, a0 + 0.72); ctx.stroke();
      }
      ctx.restore();
    }
  }

  function reset() {
    var sel = getSelectedId();
    var c = getCfg(sel);
    st.id = c.id;
    st.cd = 0;
    st.maxCd = c.cooldown || 18.0;
    st.stimTimer = 0;
    st.stimHealPool = 0;
    st.stimOverweightDash = 0;
    st.barrier = 0;
    st.barrierTimer = 0;
    st.lastKills = (G.game && G.game.kills) || 0;
    st.fx = [];
    closeLobbyModal();
    syncLobbyBtn();
    syncHUD();
  }

  function onDeepDive() {
    st.stimTimer = 0;
    st.stimHealPool = 0;
    st.stimOverweightDash = 0;
    st.barrier = 0;
    st.barrierTimer = 0;
    st.fx = [];
    st.cd = Math.max(0, st.cd * 0.5);
    st.lastKills = (G.game && G.game.kills) || 0;
    syncHUD();
  }

  function init() {
    cacheDom();
    if (!st.bound) {
      st.bound = true;
      if (dom.lobbyBtn) {
        dom.lobbyBtn.addEventListener('click', function (ev) {
          ev.currentTarget.blur();
          openLobbyModal();
        });
      }
      if (dom.closeBtn) {
        dom.closeBtn.addEventListener('click', function (ev) {
          ev.currentTarget.blur();
          closeLobbyModal();
        });
      }
      if (dom.overlay) {
        dom.overlay.addEventListener('click', function (ev) {
          if (ev.target === dom.overlay) closeLobbyModal();
        });
      }
      window.addEventListener('keydown', function (ev) {
        if (ev.code === 'Escape' && !ev.repeat && G.state === 'LOBBY' && st.modalOpen) {
          ev.preventDefault();
          closeLobbyModal();
        }
      });
    }
    syncLobbyBtn();
    syncHUD();
  }

  G.Tactical = {
    init: init,
    reset: reset,
    onDeepDive: onDeepDive,
    update: update,
    drawWorld: drawWorld,
    tryActivate: tryActivate,
    absorbDamage: absorbDamage,
    getMoveSpeedMult: getMoveSpeedMult,
    getFireRateMult: getFireRateMult,
    consumeOverweightDash: consumeOverweightDash,
    syncLobbyBtn: syncLobbyBtn,
    closeLobbyModal: closeLobbyModal,
    syncHUD: syncHUD
  };
})();
