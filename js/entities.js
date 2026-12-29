(function () {
  var G = (window.G = window.G || {});

  // 2.5D 椭圆地面阴影
  function drawShadow(ctx, x, y, r) {
    ctx.save();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
    ctx.beginPath();
    ctx.ellipse(x, y + r * 0.72, r * 0.96, r * 0.48, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // ==================== 玩家 ====================
  function Player(x, y) {
    var p = G.CFG.player;
    this.x = x;
    this.y = y;
    this.z = 0;
    this.vz = 0;
    this.vx = 0;
    this.vy = 0;
    this.radius = p.radius;
    this.aimAngle = 0;

    // 静态属性仅由 recalcStats() 全量重算
    this.stats = {
      maxHp: p.maxHp,
      maxShield: 0,
      moveSpeed: p.moveSpeed,
      fireRate: p.fireRate,
      damage: p.damage,
      projectileCount: p.projectileCount,
      ricochet: p.ricochet,
      dashCdMult: 1,
      damageTaken: 1,
      pierce: 0,
      homing: 0,
      lifesteal: 0,
      critChance: 0,
      critMult: 2.0,
      critHeal: 0,
      eliteBonus: 0,
      crowbarBonus: 0,
      moveHealPerSec: 0,
      voidExecuteChance: 0
    };

    this.hp = this.stats.maxHp;
    this.glassStacks = 0;
    G.stats = this.stats;
    this.moveHealPool = 0;
    this.moveHealTextCd = 0;
    this.z = 0;
    this.vz = 0;
    this.maxShield = 0;
    this.shield = 0;
    this.shieldRegenTimer = 0;
    this.dashBufferTimer = 0;
    this.dashTailTimer = 0;
    this.shieldGateCd = 0;
    this._m14BurstCount = 0;
    this._lastM14SplashShotId = 0;
    this.protectInvuln = 0;
    this.fireCooldown = 0;
    this.muzzleFlash = 0;
    this.recoilOffset = 0;
    this.sprintTrailTimer = 0;
    this.shotCounter = 0;
    this.shotIdSeq = 0;
    this.hurtInvuln = 0;
    this.hitFlash = 0;

    // 冲刺闪避状态
    this.dashTimer = 0;
    this.dashCooldown = 0;
    this.dashInvuln = 0;
    this.dashDirX = 1;
    this.dashDirY = 0;
    this.dashBufferTimer = 0;
    this.dashBufX = 0;
    this.dashBufY = 0;
    this.dashTailTimer = 0;
    this.afterimageTimer = 0;
    this.overweightDashWarnTimer = 0;

    // M4.5 英雄被动状态
    this.heroId = (G.Stash && G.Stash.getSelectedHero ? G.Stash.getSelectedHero() : (G.CFG.defaultHero || 'rifleman'));
    this.archerPhaseCd = (G.CFG.heroes && G.CFG.heroes.archer && G.CFG.heroes.archer.phaseCooldown) || 10.0;
    this.archerPhaseTimer = 0;
    this.archerPhaseActive = false;
    this.commandoReviveUsed = false;
    this.reviveWaveTimer = 0;
    this.sentryFlyFuel = 1.0;
    this.sentryFlying = false;

    // M5.2 dt 驱动动画状态
    this.animTime = 0;
    this.walkPhase = 0;
    this.moveBlend = 0;
    this.squashX = 1;
    this.squashY = 1;
  }

  Player.prototype.resetHeroPassives = function (heroId) {
    var heroes = G.CFG.heroes || {};
    var validId = (heroId && heroes[heroId]) ? heroId : (G.CFG.defaultHero || 'rifleman');
    var h = heroes[validId] || {};
    this.heroId = validId;
    this.archerPhaseCd = h.phaseCooldown || 10.0;
    this.archerPhaseTimer = 0;
    this.archerPhaseActive = false;
    this.commandoReviveUsed = false;
    this.reviveWaveTimer = 0;
    this.sentryFlyFuel = 1.0;
    this.sentryFlying = false;
    this.shotIdSeq = 0;
    this.glassStacks = 0;
    this.moveHealPool = 0;
    this.moveHealTextCd = 0;
    this.z = 0;
    this.vz = 0;
    this.dashBufferTimer = 0;
    this.dashTailTimer = 0;
    this.shieldGateCd = 0;
    this._m14BurstCount = 0;
    this._lastM14SplashShotId = 0;

    // M5.2 dt 驱动动画状态
    this.animTime = 0;
    this.walkPhase = 0;
    this.moveBlend = 0;
    this.squashX = 1;
    this.squashY = 1;
  };

  Player.prototype.isInvulnerable = function () {
    return this.dashInvuln > 0 || this.hurtInvuln > 0 || this.protectInvuln > 0;
  };

  Player.prototype.tryDash = function (moveX, moveY) {
    if (G.Items && G.Items.isOverweight && G.Items.isOverweight()) {
      if (!(G.Tactical && G.Tactical.consumeOverweightDash && G.Tactical.consumeOverweightDash())) {
        if (this.overweightDashWarnTimer <= 0) {
          this.overweightDashWarnTimer = (G.CFG.loot && G.CFG.loot.overweightDashWarnCd) || 0.6;
          if (G.game && G.game.spawnPlayerText) {
            G.game.spawnPlayerText('超重无法冲刺！', '#ff6b4a', 15);
          }
        }
        return false;
      } else if (G.game && G.game.spawnPlayerText) {
        G.game.spawnPlayerText('刺激针突破超重冲刺！', '#ffd86b', 14);
      }
    }
    if (this.dashCooldown > 0 || this.dashTimer > 0) {
      // 0.15s 冲刺预输入缓冲：冷却临近结束或冲刺收尾按 Shift 绝不吞键
      if (this.dashCooldown <= 0.18 || this.dashTimer > 0) {
        this.dashBufferTimer = 0.15;
        this.dashBufX = moveX;
        this.dashBufY = moveY;
      }
      return false;
    }
    this.dashBufferTimer = 0;
    var d = G.CFG.dash;
    if (G.DimCinema && G.DimCinema.isIn2DMode && G.DimCinema.isIn2DMode()) {
      this.dashDirX = Math.abs(moveX) > 0.01 ? (moveX > 0 ? 1 : -1) : (Math.cos(this.aimAngle) >= 0 ? 1 : -1);
      this.dashDirY = 0;
      if ((this.z || 0) > 0) this.vz = Math.max(0, (this.vz || 0) * 0.2);
    } else {
      var len = Math.hypot(moveX, moveY);
      if (len > 0.01) {
        this.dashDirX = moveX / len;
        this.dashDirY = moveY / len;
      } else {
        this.dashDirX = Math.cos(this.aimAngle);
        this.dashDirY = Math.sin(this.aimAngle);
      }
    }
    this.dashTimer = d.duration;
    this.dashTailTimer = 0.095;
    this.dashInvuln = d.invulnDuration;
    this._dashSlashTag = (this._dashSlashTag || 900000) + 1;
    var pDashMult = (G.Protocols && G.Protocols.getDashCdMult) ? G.Protocols.getDashCdMult() : 1;
    this.dashCooldown = Math.max(0.2, d.cooldown * (this.stats.dashCdMult || 1) * pDashMult);
    this.afterimageTimer = 0;
    this.squashX = 1.24;
    this.squashY = 0.80;
    if (G.TimeFlow && G.TimeFlow.pulse) G.TimeFlow.pulse((G.CFG.superhot && G.CFG.superhot.dashImpulseSec) || 0.24);
    if (G.game && G.game.addDirectionalShake) G.game.addDirectionalShake(this.dashDirX, this.dashDirY, 2.6, 0.08);
    G.game.spawnParticles(this.x, this.y, '#38e8ff', 8, 170);
    if (G.SFX) G.SFX.play('dash');
    if (G.JuiceVFX && G.JuiceVFX.spawnDashFx) G.JuiceVFX.spawnDashFx(this.x, this.y, this.dashDirX, this.dashDirY, this.heroId);
    if (G.M17Arsenal && G.M17Arsenal.onPlayerDash) G.M17Arsenal.onPlayerDash(this);
    return true;
  };

  // 统一玩家承伤管线（所有敌方伤害含 AI 掠夺者子弹一律经此）
  G.damagePlayer = function (dmg, fromX, fromY) {
    var p = G.game && G.game.player;
    if (!p) return false;
    // 弓箭手灵影虚化：最优先拦截，不扣血盾、不重置回盾计时、不播受击反馈
    if (p.heroId === 'archer' && p.archerPhaseActive) return false;
    if (G.DimCinema && G.DimCinema.hasShatterGrace && G.DimCinema.hasShatterGrace()) return false;
    if (G.DimCinema && G.DimCinema.hasSwitchGrace && G.DimCinema.hasSwitchGrace()) return false;
    if (G.M15 && G.M15.isPlayerPhaseCloaked && G.M15.isPlayerPhaseCloaked()) return false;
    if (G.DimWar && G.DimWar.isGrazeInvuln && G.DimWar.isGrazeInvuln()) return false;
    if (G.DimWar && G.DimWar.isPlayer1DInvuln && G.DimWar.isPlayer1DInvuln()) return false;
    if (p.isInvulnerable() || p.hp <= 0) return false;
    var actual = dmg * (p.stats.damageTaken || 1);
    if (G.VoidCore && G.VoidCore.isFullErosion && G.VoidCore.isFullErosion()) {
      actual = Math.ceil(actual * 1.35);
    }
    if (G.M15 && G.M15.modifyIncomingDamage) {
      actual = G.M15.modifyIncomingDamage(actual, arguments.length >= 4 ? !!arguments[3] : false);
    }
    if (arguments.length >= 4 && !arguments[3] && p.stats && p.stats.contactDamageTaken) {
      actual *= p.stats.contactDamageTaken;
    }
    if (!(actual > 0)) return false;

    // 临时纳米屏障优先承伤（全额抵挡时不重置回盾延迟，严禁污染 recalcStats）
    if (G.Tactical && G.Tactical.absorbDamage) {
      var bRes = G.Tactical.absorbDamage(actual);
      if (bRes && bRes.absorbed > 0) {
        actual = bRes.remaining;
        if (actual <= 0) {
          p.hurtInvuln = Math.min(0.22, G.CFG.player.hurtInvuln);
          p.hitFlash = 0.08;
          G.game.spawnParticles(p.x, p.y, '#6bf3ff', 10, 190);
          G.game.spawnText(p.x, p.y - 22, '屏障 -' + Math.round(bRes.absorbed), '#6bf3ff', 15);
          return true;
        }
      }
    }

    // 任何有效受击（含全被盾吸收）重置回盾延迟
    var shDelayBase = (G.CFG.shield ? G.CFG.shield.regenDelay : 4.0) * (p.stats && p.stats.shieldDelayMult ? p.stats.shieldDelayMult : 1.0);
    p.shieldRegenTimer = shDelayBase * ((G.VoidCore && G.VoidCore.getShieldDelayMult) ? G.VoidCore.getShieldDelayMult() : 1);
    if (G.M17Arsenal && G.M17Arsenal.onPlayerHurt) G.M17Arsenal.onPlayerHurt(p);

    var prevShield = p.shield || 0;
    var absorbed = Math.min(prevShield, actual);
    var overflow = actual - absorbed;
    // M14.1 破盾保险丝：有盾且伤害超过剩余护盾且冷却就绪 → 仅打空护盾不扣 HP，0.55s无敌 + 160px震退清弹防二次贴脸秒杀
    if (prevShield > 0 && overflow > 0 && (p.shieldGateCd || 0) <= 0) {
      p.shield = 0;
      p.shieldGateCd = 2.5;
      p.protectInvuln = Math.max(p.protectInvuln || 0, 0.55);
      p.hurtInvuln = Math.max(p.hurtInvuln || 0, 0.55);
      p.hitFlash = 0.16;
      var sgEns = G.game.enemies || [];
      for (var sgi = 0; sgi < sgEns.length; sgi++) {
        var sge = sgEns[sgi];
        if (!sge || sge.dead || sge.isBoss || sge.isVoidMirror) continue;
        var sdx = sge.x - p.x, sdy = sge.y - p.y, sd = Math.hypot(sdx, sdy);
        if (sd < 160) {
          var sga = sd > 0.001 ? Math.atan2(sdy, sdx) : Math.random() * Math.PI * 2;
          var pushOut = Math.max(0, 115 - sd);
          sge.x = G.Util.clamp(sge.x + Math.cos(sga) * pushOut, sge.radius, G.CFG.world.width - sge.radius);
          sge.y = G.Util.clamp(sge.y + Math.sin(sga) * pushOut, sge.radius, G.CFG.world.height - sge.radius);
          sge.kbX = (sge.kbX || 0) + Math.cos(sga) * 320;
          sge.kbY = (sge.kbY || 0) + Math.sin(sga) * 320;
        }
      }
      var sgBuls = G.game.bullets || [];
      for (var sbi = sgBuls.length - 1; sbi >= 0; sbi--) {
        var sgb = sgBuls[sbi];
        if (sgb && !sgb.isPlayer && Math.hypot(sgb.x - p.x, sgb.y - p.y) <= 120) sgBuls.splice(sbi, 1);
      }
      G.game.addShake(8);
      G.game.spawnParticles(p.x, p.y, '#6bf3ff', 22, 280);
      if (G.JuiceVFX && G.JuiceVFX.spawnShieldBreakFx) G.JuiceVFX.spawnShieldBreakFx(p.x, p.y, p.radius);
      if (G.JuiceVFX && G.JuiceVFX.triggerHurtFlash) G.JuiceVFX.triggerHurtFlash(fromX, fromY, true);
      if (G.SFX) G.SFX.play('shieldFuse');
      G.game.spawnPlayerText('破盾保险丝! (0.55s无敌+震退)', '#6bf3ff', 16);
      return true;
    }
    p.shield = Math.max(0, prevShield - absorbed);
    var shieldBroken = prevShield > 0 && p.shield <= 0;
    if (overflow > 0) {
      p.hp = Math.max(0, p.hp - overflow);
      if (G.SynergyCombo && G.SynergyCombo.onPlayerHpLost) G.SynergyCombo.onPlayerHpLost();
    }

    // 敢死队绝境反击：必须在判定阵亡与触发 M4 保险理赔之前截胡回血
    if (p.hp <= 0 && p.heroId === 'commando' && !p.commandoReviveUsed) {
      var cCfg = (G.CFG.heroes && G.CFG.heroes.commando) || {};
      p.commandoReviveUsed = true;
      p.hp = Math.max(1, Math.ceil(p.stats.maxHp * (cCfg.reviveHpRatio || 0.5)));
      p.protectInvuln = Math.max(p.protectInvuln || 0, cCfg.reviveInvuln || 1.5);
      p.hurtInvuln = 0;
      p.hitFlash = 0.25;
      p.reviveWaveTimer = 0.45;

      var clearR = cCfg.reviveClearRadius || 260;
      var bullets = G.game.bullets;
      for (var bi = bullets.length - 1; bi >= 0; bi--) {
        var bul = bullets[bi];
        if (!bul.isPlayer && Math.hypot(bul.x - p.x, bul.y - p.y) <= clearR) {
          bullets.splice(bi, 1);
        }
      }

      var kbR = cCfg.reviveKnockRadius || 220;
      var enemies = G.game.enemies;
      for (var ei = 0; ei < enemies.length; ei++) {
        var en = enemies[ei];
        if (en.dead || en.isElite || en.isBoss || en.isVoidMirror) continue;
        var edx = en.x - p.x;
        var edy = en.y - p.y;
        var ed = Math.hypot(edx, edy);
        if (ed <= kbR) {
          var ka = ed > 0.001 ? Math.atan2(edy, edx) : Math.random() * Math.PI * 2;
          en.kbX += Math.cos(ka) * 520;
          en.kbY += Math.sin(ka) * 520;
        }
      }

      G.game.addShake(12);
      G.game.spawnParticles(p.x, p.y, '#ffd45a', 26, 360);
      if (G.SFX) G.SFX.play('revive');
      G.game.spawnPlayerText('绝境反击！恢复 50% 生命', '#ffd45a', 17);
      return true;
    }

    p.hurtInvuln = G.CFG.player.hurtInvuln;
    p.hitFlash = 0.14;
    p.squashX = 1.28;
    p.squashY = 0.76;
    G.game.addShake(G.CFG.feel.shakePlayerHit);

    if (shieldBroken) {
      if (G.SFX) G.SFX.play('shieldBreak');
      G.game.spawnParticles(p.x, p.y, '#38e8ff', 14, 240);
      if (G.JuiceVFX && G.JuiceVFX.spawnShieldBreakFx) G.JuiceVFX.spawnShieldBreakFx(p.x, p.y, p.radius);
      G.game.spawnPlayerText('护盾破碎!', '#6bf3ff', 15);
    }
    if (overflow > 0) {
      if (G.SFX) G.SFX.play('playerHurt');
      if (G.JuiceVFX && G.JuiceVFX.triggerHurtFlash) G.JuiceVFX.triggerHurtFlash(fromX, fromY, false);
      G.game.spawnParticles(p.x, p.y, '#ff4d67', 12, 220);
      G.game.spawnText(p.x, p.y - 20, '-' + Math.round(overflow), '#ff4d67', 17);
    } else {
      if (G.SFX) G.SFX.play('hitShield');
      if (G.JuiceVFX && G.JuiceVFX.triggerHurtFlash) G.JuiceVFX.triggerHurtFlash(fromX, fromY, true);
      G.game.spawnParticles(p.x, p.y, '#38e8ff', 8, 170);
      G.game.spawnText(p.x, p.y - 20, '-' + Math.round(absorbed), '#6bf3ff', 16);
    }

    if (Number.isFinite(fromX) && Number.isFinite(fromY)) {
      if (G.DimCinema && G.DimCinema.isIn2DMode && G.DimCinema.isIn2DMode()) {
        var dir2d = (p.x >= fromX) ? 1 : -1;
        p.x = G.Util.clamp(p.x + dir2d * 14, p.radius, G.CFG.world.width - p.radius);
        p.y = G.DimCinema.st.anchorY;
      } else {
        var ang = Math.atan2(p.y - fromY, p.x - fromX);
        p.x = G.Util.clamp(p.x + Math.cos(ang) * 14, p.radius, G.CFG.world.width - p.radius);
        p.y = G.Util.clamp(p.y + Math.sin(ang) * 14, p.radius, G.CFG.world.height - p.radius);
      }
    }
    return true;
  };

  Player.prototype.takeDamage = function (amount, fromX, fromY) {
    return G.damagePlayer(amount, fromX, fromY);
  };

  Player.prototype.update = function (dt, input, rawDt) {
    var cfg = G.CFG;
    var rdt = (rawDt != null && rawDt > 0) ? rawDt : dt;
    if (this.dashCooldown > 0) this.dashCooldown = Math.max(0, this.dashCooldown - Math.max(dt, rdt * 0.26));
    if (this.dashBufferTimer > 0) {
      this.dashBufferTimer = Math.max(0, this.dashBufferTimer - rdt);
      if (this.dashCooldown <= 0 && this.dashTimer <= 0) {
        var bmx = (input.right ? 1 : 0) - (input.left ? 1 : 0);
        var bmy = (G.DimCinema && G.DimCinema.isIn2DMode && G.DimCinema.isIn2DMode()) ? 0 : ((input.down ? 1 : 0) - (input.up ? 1 : 0));
        if (bmx === 0 && bmy === 0) { bmx = this.dashBufX; bmy = this.dashBufY; }
        this.tryDash(bmx, bmy);
      }
    }
    if (this.dashInvuln > 0) this.dashInvuln -= dt;
    if (this.hurtInvuln > 0) this.hurtInvuln -= dt;
    if (this.protectInvuln > 0) this.protectInvuln = Math.max(0, this.protectInvuln - dt);
    if (this.shieldGateCd > 0) this.shieldGateCd = Math.max(0, this.shieldGateCd - dt);
    if (this.hitFlash > 0) this.hitFlash -= dt;
    if (this.muzzleFlash > 0) this.muzzleFlash = Math.max(0, this.muzzleFlash - rdt);
    if (this.recoilOffset > 0) this.recoilOffset = Math.max(0, this.recoilOffset - rdt * 40);
    if (this.overweightDashWarnTimer > 0) this.overweightDashWarnTimer = Math.max(0, this.overweightDashWarnTimer - rdt);
    if (this.reviveWaveTimer > 0) this.reviveWaveTimer = Math.max(0, this.reviveWaveTimer - dt);

    // 弓箭手被动【灵影虚化】：纯 dt 驱动（非 PLAYING 态随主循环自动冻结）
    if (this.heroId === 'archer') {
      var aCfg = (G.CFG.heroes && G.CFG.heroes.archer) || {};
      if (this.archerPhaseActive) {
        this.archerPhaseTimer -= dt;
        if (this.archerPhaseTimer <= 0) {
          this.archerPhaseActive = false;
          this.archerPhaseTimer = 0;
          this.archerPhaseCd = aCfg.phaseCooldown || 10.0;
        }
      } else {
        this.archerPhaseCd -= dt;
        if (this.archerPhaseCd <= 0) {
          this.archerPhaseActive = true;
          this.archerPhaseTimer = aCfg.phaseDuration || 3.0;
          this.archerPhaseCd = 0;
          G.game.spawnParticles(this.x, this.y, '#5ef2ff', 14, 190);
          if (G.SFX) G.SFX.play('phase');
          G.game.spawnPlayerText('灵影虚化！', '#7ef3ff', 15);
        }
      }
    }

    // 脱战 4.0s 后平滑回盾（虚无侵蚀 100% 暂停自然回盾）
    if (this.shieldRegenTimer > 0) {
      this.shieldRegenTimer = Math.max(0, this.shieldRegenTimer - dt);
    } else if (this.maxShield > 0 && this.shield < this.maxShield && !(G.VoidCore && G.VoidCore.isFullErosion && G.VoidCore.isFullErosion())) {
      var sCfg = G.CFG.shield;
      var rate = Math.max(sCfg.regenMinRate, this.maxShield * sCfg.regenMaxRatio);
      this.shield = Math.min(this.maxShield, this.shield + rate * dt);
    }

    var mx = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    var my = (G.DimCinema && G.DimCinema.isIn2DMode && G.DimCinema.isIn2DMode()) ? 0 : ((input.down ? 1 : 0) - (input.up ? 1 : 0));
    var mLen = Math.hypot(mx, my);
    if (mLen > 0) {
      mx /= mLen;
      my /= mLen;
    }

    // Q6=C 定制：哨兵长按 [Q] 原地蓄力扇形死光期间无法移动（但仍可自由转向鼠标瞄准）
    if (G.VoidCore && G.VoidCore.isVoidCharging && G.VoidCore.isVoidCharging()) {
      mx = 0;
      my = 0;
      mLen = 0;
    }

    if (this.dashTimer > 0) {
      this.dashTimer -= dt;
      this.vx = this.dashDirX * cfg.dash.speed;
      this.vy = (G.DimCinema && G.DimCinema.isIn2DMode && G.DimCinema.isIn2DMode()) ? 0 : (this.dashDirY * cfg.dash.speed);
      if (G.Scene && G.Scene.stainTrail) {
        G.Scene.stainTrail(this.x, this.y, this.x + this.vx * dt, this.y + this.vy * dt, 5.2, 'rgba(14, 165, 233, 0.55)', this._dashSlashTag || 900001, 2.2);
      }
      if (G.DimCinema && G.DimCinema.isIn2DMode && G.DimCinema.isIn2DMode() && G.game && G.game.enemies) {
        var dEns = G.game.enemies;
        for (var dei = 0; dei < dEns.length; dei++) {
          var de = dEns[dei];
          if (de && !de.dead && Math.abs(de.x - this.x) < this.radius + (de.radius || 16) + 26) {
            G.DimCinema.armBackstab(1.5);
            break;
          }
        }
      }
      this.afterimageTimer -= dt;
      if (this.afterimageTimer <= 0) {
        this.afterimageTimer = cfg.dash.afterimageInterval;
        G.game.afterimages.push(new Afterimage(this.x, this.y, this.radius, this.aimAngle, this.heroId));
      }
    } else {
      // 开火时动态乘 0.88，超重额外乘 0.65（最终移速保底 >= 基础移速 35%），严禁写入 recalcStats
      var overweight = G.Items && G.Items.isOverweight && G.Items.isOverweight();
      var noFireSlow = !!(G.M15 && G.M15.isNoFireSlow && G.M15.isNoFireSlow());
      var speedMult = (input.isFiring && !noFireSlow) ? cfg.player.firingMoveMult : 1;
      if (overweight) speedMult *= cfg.loot.overweightMoveMult;
      if (G.Tactical && G.Tactical.getMoveSpeedMult) speedMult *= G.Tactical.getMoveSpeedMult();
      if (G.Protocols && G.Protocols.getPlayerMoveMult) speedMult *= G.Protocols.getPlayerMoveMult();
      if (G.SynergyCombo && G.SynergyCombo.getMoveMult) speedMult *= G.SynergyCombo.getMoveMult();
      if (G.M15 && G.M15.getMoveMult) speedMult *= G.M15.getMoveMult();
      if (G.LawCores && G.LawCores.getMoveMult) speedMult *= G.LawCores.getMoveMult();
      if (G.RunMeta && G.RunMeta.getFlowFluidBonus) speedMult *= G.RunMeta.getFlowFluidBonus();
      if (this.heroId === 'archer' && this.archerPhaseActive) speedMult *= 1.22;
      if (this.heroId === 'sentry') {
        if ((this.z || 0) <= 1 && !this.sentryFlying) {
          this.sentryFlyFuel = Math.min(1.0, (this.sentryFlyFuel || 0) + rdt * 1.15);
        }
        if (this.sentryFlying) speedMult *= 1.16;
      }
      var moveSpd = this.stats.moveSpeed * speedMult;
      if (overweight) {
        moveSpd = Math.max(moveSpd, cfg.player.moveSpeed * cfg.loot.overweightMinMoveRatio);
      }
      var targetVx = mx * moveSpd;
      var targetVy = my * moveSpd;
      // 顺滑冲刺收尾余速 + 干脆加减速惯性曲线（45ms 起步 / 35ms 急停，彻底消除方波生硬与冲刺断崖卡顿）
      if (this.dashTailTimer > 0) {
        this.dashTailTimer = Math.max(0, this.dashTailTimer - dt);
        var tailBlend = 1 - Math.exp(-16 * dt);
        this.vx += (targetVx - this.vx) * tailBlend;
        this.vy += (targetVy - this.vy) * tailBlend;
      } else {
        var accelRate = mLen > 0 ? 26 : 32;
        var moveLerp = 1 - Math.exp(-accelRate * Math.max(dt, rdt * 0.45));
        this.vx += (targetVx - this.vx) * moveLerp;
        this.vy += (targetVy - this.vy) * moveLerp;
        if (mLen === 0 && Math.hypot(this.vx, this.vy) < 8) {
          this.vx = 0;
          this.vy = 0;
        }
      }

      // 收枪移动时产生极简轻残影粒子，放大移速词条体感
      if (!input.isFiring && mLen > 0) {
        this.sprintTrailTimer -= dt;
        if (this.sprintTrailTimer <= 0) {
          var ratio = cfg.player.moveSpeed / Math.max(120, this.stats.moveSpeed);
          this.sprintTrailTimer = G.Util.clamp(0.075 * ratio, 0.04, 0.11);
          var trail = new Particle(this.x - mx * (this.radius * 0.7), this.y - my * (this.radius * 0.7), '#62e8ff', 42);
          trail.size = 3.2;
          trail.maxLife = 0.19;
          trail.life = 0.19;
          G.game.particles.push(trail);
        }
      } else {
        this.sprintTrailTimer = 0;
      }
    }

    if (G.DimWar && G.DimWar.getDim && G.DimWar.getDim() === '1D' && G.DimWar.apply1DMovement) {
      G.DimWar.apply1DMovement(this, dt, input);
    } else {
      this.x = G.Util.clamp(this.x + this.vx * dt, this.radius, cfg.world.width - this.radius);
      if (G.DimCinema && G.DimCinema.isIn2DMode && G.DimCinema.isIn2DMode()) {
        this.y = G.DimCinema.st.anchorY;
      } else {
        this.y = G.Util.clamp(this.y + this.vy * dt, this.radius, cfg.world.height - this.radius);
      }
    }

    // M5.2 dt 驱动步态、呼吸与挤压恢复
    this.animTime += dt;
    var curSpd = Math.hypot(this.vx, this.vy);
    if (this.moveHealTextCd > 0) this.moveHealTextCd = Math.max(0, this.moveHealTextCd - dt);
    if (this.stats.moveHealPerSec > 0 && curSpd > 30 && this.hp > 0 && this.hp < this.stats.maxHp) {
      this.moveHealPool = (this.moveHealPool || 0) + this.stats.moveHealPerSec * dt;
      if (this.moveHealPool >= 1) {
        var healAmt = Math.floor(this.moveHealPool);
        this.moveHealPool -= healAmt;
        var prevHp = this.hp;
        this.hp = Math.min(this.stats.maxHp, this.hp + healAmt);
        if (this.hp > prevHp && this.moveHealTextCd <= 0) {
          this.moveHealTextCd = 0.85;
          G.game.spawnText(this.x, this.y - 26, '+' + Math.round(this.hp - prevHp), '#d99bff', 13);
        }
      }
    }
    var targetBlend = curSpd > 12 ? Math.min(1, curSpd / 240) : 0;
    var blendLerp = 1 - Math.exp(-12 * dt);
    this.moveBlend += (targetBlend - this.moveBlend) * blendLerp;
    if (curSpd > 12) this.walkPhase += dt * (4.5 + Math.min(11, curSpd * 0.025));
    var sqLerp = 1 - Math.exp(-15 * dt);
    this.squashX += (1 - this.squashX) * sqLerp;
    this.squashY += (1 - this.squashY) * sqLerp;

    // 纯技巧手瞄：距离 < 0.001 时沿用上一帧朝向角，杜绝除零产生 NaN
    var snap1D = (G.DimWar && G.DimWar.get1DFireAngle) ? G.DimWar.get1DFireAngle(this, input.worldMouseX, input.worldMouseY) : null;
    if (snap1D !== null && isFinite(snap1D)) {
      this.aimAngle = snap1D;
    } else if (G.DimCinema && ((G.DimCinema.isIn2DMode && G.DimCinema.isIn2DMode()) || (G.DimCinema.st && G.DimCinema.st.pitch < 0.5))) {
      var aim2D = G.DimCinema.computeAim(input.worldMouseX, input.worldMouseY, this);
      if (Number.isFinite(aim2D.angle)) this.aimAngle = aim2D.angle;
    } else {
      var adx = input.worldMouseX - this.x;
      var ady = input.worldMouseY - this.y;
      if (Math.hypot(adx, ady) >= 0.001) {
        var ang = Math.atan2(ady, adx);
        if (Number.isFinite(ang)) this.aimAngle = ang;
      }
    }

    // 更新准星软吸附目标（供金色收紧准星反馈）
    G.game.magnetTarget = G.M3 ? G.M3.findMagnetTarget(input.worldMouseX, input.worldMouseY) : null;

    // 严格受 fireCooldown <= 0 节拍控制；在 SUPERHOT 静止态下允许以 0.62× 实时流速平滑转好，彻底消灭静止单点发黏感
    if (this.fireCooldown > 0) this.fireCooldown = Math.max(0, this.fireCooldown - Math.max(dt, rdt * 0.62));
    if (input.isFiring && this.fireCooldown <= 0) {
      var frMult = (G.Tactical && G.Tactical.getFireRateMult) ? G.Tactical.getFireRateMult() : 1;
      if (G.Protocols && G.Protocols.getPlayerFireRateMult) frMult *= G.Protocols.getPlayerFireRateMult();
      if (G.SynergyCombo && G.SynergyCombo.getFireRateMult) frMult *= G.SynergyCombo.getFireRateMult();
      if (G.M15 && G.M15.getFireRateMult) frMult *= G.M15.getFireRateMult();
      if (G.RunMeta && G.RunMeta.getFlowFluidBonus) frMult *= G.RunMeta.getFlowFluidBonus();
      var minInt = (G.CFG.loot && G.CFG.loot.minFireInterval) || 0.06;
      this.fireCooldown = Math.max(minInt, 1 / Math.max(0.5, this.stats.fireRate * frMult));
      this.fire(input);
    }
  };

  Player.prototype.fire = function (input) {
    if (!Number.isFinite(this.aimAngle)) this.aimAngle = 0;
    // 软吸附仅对中心基准角计算 1 次，严禁对单颗弹丸重复吸附
    var fireAngle = (G.DimWar && G.DimWar.get1DFireAngle)
      ? G.DimWar.get1DFireAngle(this, input ? input.worldMouseX : NaN, input ? input.worldMouseY : NaN)
      : null;
    var is1DShot = fireAngle !== null && isFinite(fireAngle);
    var is2DShot = !!(G.DimCinema && ((G.DimCinema.isIn2DMode && G.DimCinema.isIn2DMode()) || (G.DimCinema.st && G.DimCinema.st.pitch < 0.5)) && !is1DShot);
    var aim2DShot = is2DShot && input ? G.DimCinema.computeAim(input.worldMouseX, input.worldMouseY, this) : null;
    if (is2DShot && aim2DShot) {
      fireAngle = aim2DShot.angle;
    } else if (!is1DShot) {
      fireAngle = G.M3 && input
        ? G.M3.getMagnetFireAngle(this, input.worldMouseX, input.worldMouseY)
        : this.aimAngle;
    }
    var bCfg = G.CFG.bullet;
    var hero = (G.CFG.heroes && G.CFG.heroes[this.heroId]) || {};
    var count = Math.max(1, Math.round(this.stats.projectileCount));
    this.shotIdSeq = (this.shotIdSeq || 0) + 1;
    var shotId = this.shotIdSeq;
    // M14.1 Burst 计数（严禁按单颗散弹丸计数）
    this._m14BurstCount = (this._m14BurstCount || 0) + 1;
    var m14Sum = (G.M14 && G.M14.getCombatStackSummary && G.game && G.game.inventory)
      ? G.M14.getCombatStackSummary(G.game.inventory.combatMods)
      : null;
    var m14BurstSplash = !!(m14Sum && m14Sum.burstSplash && (this._m14BurstCount % 3 === 0));
    var m14StackTier = m14Sum ? m14Sum.tier : 0;
    var procCoeff = Math.min(1, 1 / Math.pow(Math.max(1, count), 0.7));
    var speed = this.stats.bulletSpeed || bCfg.speed;
    var life = this.stats.bulletLife || bCfg.life;
    var maxRange = this.stats.bulletMaxRange || 0;
    var spreadRad = is1DShot ? 0 : (((this.stats.spreadDeg != null ? this.stats.spreadDeg : 2) * Math.PI) / 180);
    var muzzleX = this.x + Math.cos(fireAngle) * (this.radius + 8);
    var muzzleY = this.y + Math.sin(fireAngle) * (this.radius + 8);
    var spawned = [];

    for (var i = 0; i < count; i++) {
      var offset;
      if (count === 1) {
        offset = spreadRad > 0 ? G.Util.rand(-spreadRad, spreadRad) : 0;
      } else if (this.heroId === 'archer' || this.heroId === 'commando') {
        offset = -spreadRad + (spreadRad * 2 * i) / (count - 1);
      } else {
        offset = (i - (count - 1) / 2) * bCfg.spreadAngle;
      }
      var ang = fireAngle + offset;
      var isCrit = false;
      var dmg = this.stats.damage * ((G.Protocols && G.Protocols.getPlayerDmgMult) ? G.Protocols.getPlayerDmgMult() : 1) * ((G.M15 && G.M15.getDamageMult) ? G.M15.getDamageMult() : 1) * ((G.LawCores && G.LawCores.getDamageMult) ? G.LawCores.getDamageMult() : 1);
      var critRate = this.stats.critChance != null
        ? this.stats.critChance
        : (this.heroId === 'rifleman' ? (hero.critChance || 0.10) : 0);
      if (critRate > 0 && Math.random() < critRate) {
        isCrit = true;
        var cMult = ((G.stats && G.stats.critMult) || this.stats.critMult || 2.0) * ((G.M15 && G.M15.getCritMultBonus) ? G.M15.getCritMultBonus() : 1);
        dmg *= cMult;
      }
      var bullet = new Bullet(
        muzzleX,
        is2DShot ? this.y : muzzleY,
        ang,
        speed,
        dmg,
        isCrit ? bCfg.radius + 0.8 : bCfg.radius,
        life,
        true,
        Math.max(0, Math.floor(this.stats.ricochet))
      );
      if (is2DShot) {
        bullet.is2DBullet = true;
        bullet.z = Math.max(2, (this.z || 0) + 12 - Math.sin(ang) * (this.radius + 8));
        bullet.prevZ = bullet.z;
        bullet.vx = Math.cos(ang) * speed;
        bullet.vy = 0;
        bullet.vz = -Math.sin(ang) * speed;
      }
      bullet.isCrit = isCrit;
      bullet.is1DRail = is1DShot;
      bullet.shotId = shotId;
      bullet.m14BurstSplash = m14BurstSplash;
      bullet.m14StackTier = m14StackTier;
      bullet.procCoeff = procCoeff;
      bullet.heroId = this.heroId;
      bullet.weaponKind = hero.visual || 'rifle';
      bullet.maxRange = maxRange;
      bullet.distTraveled = 0;
      bullet.pierceLeft = Math.max(0, Math.floor(this.stats.pierce || 0));
      bullet.homing = this.stats.homing || 0;
      bullet.homingRange = G.CFG.loot.homing.range;
      G.game.bullets.push(bullet);
      spawned.push(bullet);
    }
    if (G.LawCores && G.LawCores.onPlayerFire) G.LawCores.onPlayerFire(this, spawned);

    this.muzzleFlash = 0.055;
    this.recoilOffset = Math.min(6, this.recoilOffset + 3.8);
    this.squashX = 0.90;
    this.squashY = 1.10;
    var vfxY = muzzleY;
    if (is2DShot && G.DimCinema && G.DimCinema.worldToVisual) {
      var mzv = Math.max(2, (this.z || 0) + 12 - Math.sin(fireAngle) * (this.radius + 8));
      vfxY = G.DimCinema.worldToVisual(muzzleX, this.y, mzv).y;
    }
    if (G.Models && G.Models.spawnFireVfx) {
      G.Models.spawnFireVfx(this, muzzleX, vfxY, fireAngle, hero.visual || 'rifle');
    } else {
      G.game.spawnParticles(muzzleX, vfxY, '#ffe985', G.CFG.feel.muzzleParticles, 130);
    }
    // 差异化枪械反方向后坐力踢屏（霰弹重踢 / 步枪干脆点踢 / 弓弦轻弹 / 棱镜脉冲）
    var kickMag = hero.visual === 'shotgun' ? 4.4 : (hero.visual === 'bow' ? 1.6 : (this.heroId === 'sentry' ? 2.5 : 2.1));
    var kickDur = hero.visual === 'shotgun' ? 0.115 : 0.075;
    if (G.game.addDirectionalShake) {
      G.game.addDirectionalShake(-Math.cos(fireAngle), -Math.sin(fireAngle), kickMag, kickDur);
    } else {
      G.game.addShake(G.CFG.feel.shakeFire);
    }
    if (G.game.onPlayerFiredKick) G.game.onPlayerFiredKick(hero.visual || 'rifle');
    if (G.SFX) {
      var fireSfxKey = hero.visual === 'shotgun' ? 'shotgun'
        : (hero.visual === 'bow' ? 'shootBow'
        : (this.heroId === 'sentry' ? 'shootSentry' : 'shootRifle'));
      G.SFX.play(fireSfxKey, { pitch: 0.96 + Math.random() * 0.08 });
    }
    G.emit('onFire', { player: this, bullets: spawned, angle: fireAngle });
  };

  Player.prototype.draw = function (ctx) {
    if (this.heroId === 'sentry' && G.VoidCore && G.VoidCore.drawSentryPlayer) {
      G.VoidCore.drawSentryPlayer(ctx, this);
      return;
    }
    if (G.Models && G.Models.drawPlayer) {
      G.Models.drawPlayer(ctx, this);
      return;
    }
    drawShadow(ctx, this.x, this.y, this.radius);

    // 闪避冷却细条（脚下）
    if (this.dashCooldown > 0) {
      var effCd = Math.max(0.2, G.CFG.dash.cooldown * (this.stats.dashCdMult || 1));
      var ratio = 1 - G.Util.clamp(this.dashCooldown / effCd, 0, 1);
      ctx.fillStyle = 'rgba(10, 15, 24, 0.75)';
      ctx.fillRect(this.x - 16, this.y + this.radius + 9, 32, 4);
      ctx.fillStyle = '#38e8ff';
      ctx.fillRect(this.x - 16, this.y + this.radius + 9, 32 * ratio, 4);
    }

    ctx.save();
    ctx.translate(this.x, this.y);

    // 战术护盾细环（无 shadowBlur）
    if (this.shield > 0) {
      ctx.strokeStyle = 'rgba(56, 232, 255, 0.55)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, this.radius + 4, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 撤离继续深潜保护无敌环（无 shadowBlur）
    if (this.protectInvuln > 0) {
      ctx.strokeStyle = 'rgba(255, 240, 176, 0.9)';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(0, 0, this.radius + 9, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 无敌闪避光环
    if (this.dashInvuln > 0) {
      ctx.strokeStyle = 'rgba(80, 240, 255, 0.8)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, this.radius + 6, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 敢死队绝境反击金色冲击波（无 shadowBlur）
    if (this.reviveWaveTimer > 0) {
      var wt = 1 - this.reviveWaveTimer / 0.45;
      ctx.strokeStyle = 'rgba(255, 212, 90, ' + (1 - wt).toFixed(2) + ')';
      ctx.lineWidth = 4 * (1 - wt) + 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, this.radius + wt * 220, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 弓箭手灵影虚化外圈剩余时间环 + 半透明青影（无 shadowBlur）
    if (this.archerPhaseActive) {
      var pDur = (G.CFG.heroes && G.CFG.heroes.archer && G.CFG.heroes.archer.phaseDuration) || 3.0;
      var pFrac = G.Util.clamp(this.archerPhaseTimer / pDur, 0, 1);
      ctx.strokeStyle = 'rgba(94, 242, 255, 0.9)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, this.radius + 11, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * pFrac);
      ctx.stroke();
      ctx.globalAlpha = 0.45;
    }

    // 受击无敌闪烁
    if (this.hurtInvuln > 0 && Math.floor(this.hurtInvuln * 24) % 2 === 0) {
      ctx.globalAlpha = Math.min(ctx.globalAlpha, 0.5);
    }

    // 2.5D 机体厚度
    ctx.fillStyle = this.archerPhaseActive ? '#1c6d7a' : '#146078';
    ctx.beginPath();
    ctx.arc(0, 4, this.radius, 0, Math.PI * 2);
    ctx.fill();

    // 顶面主体
    ctx.fillStyle = this.hitFlash > 0 ? '#ffffff' : (this.archerPhaseActive ? '#7ef9ff' : G.CFG.player.color);
    ctx.beginPath();
    ctx.arc(0, 0, this.radius, 0, Math.PI * 2);
    ctx.fill();

    // 中心高光
    ctx.fillStyle = G.CFG.player.coreColor;
    ctx.beginPath();
    ctx.arc(-3, -3, this.radius * 0.4, 0, Math.PI * 2);
    ctx.fill();

    // 极简英雄武器轮廓（含轻微后坐力偏移）
    ctx.rotate(this.aimAngle);
    var rec = -this.recoilOffset;
    var heroVisual = (G.CFG.heroes && G.CFG.heroes[this.heroId] && G.CFG.heroes[this.heroId].visual) || 'rifle';
    var tipX = 12 + this.radius + rec;

    if (heroVisual === 'bow') {
      // 弓箭手：青色弧形能量弓
      ctx.strokeStyle = '#6bf7ff';
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(4 + rec * 0.4, 0, 15, -1.05, 1.05);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(220, 252, 255, 0.8)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(4 + rec * 0.4 + Math.cos(-1.05) * 15, Math.sin(-1.05) * 15);
      ctx.lineTo(10 + rec, 0);
      ctx.lineTo(4 + rec * 0.4 + Math.cos(1.05) * 15, Math.sin(1.05) * 15);
      ctx.stroke();
      tipX = 19 + rec;
    } else if (heroVisual === 'shotgun') {
      // 敢死队：宽口双管霰弹枪
      ctx.fillStyle = '#ffbe7a';
      ctx.fillRect(5 + rec, -6.5, this.radius + 2, 5.5);
      ctx.fillRect(5 + rec, 1, this.radius + 2, 5.5);
      ctx.fillStyle = '#2a1d19';
      ctx.fillRect(8 + rec, -5, this.radius - 2, 2.5);
      ctx.fillRect(8 + rec, 2.5, this.radius - 2, 2.5);
      ctx.fillStyle = '#ffd45a';
      ctx.fillRect(6 + rec, -7, 4, 14);
      tipX = 8 + this.radius + rec;
    } else {
      // 枪兵：修长单管步枪
      ctx.fillStyle = '#d6f5ff';
      ctx.fillRect(6 + rec, -3.2, this.radius + 11, 6.4);
      ctx.fillStyle = '#1d2b3c';
      ctx.fillRect(8 + rec, -1.6, this.radius + 7, 3.2);
      tipX = 17 + this.radius + rec;
    }

    // 枪口火光（无 shadowBlur）
    if (this.muzzleFlash > 0) {
      ctx.fillStyle = 'rgba(255, 224, 110, 0.82)';
      ctx.beginPath();
      ctx.moveTo(tipX, -7);
      ctx.lineTo(tipX + 15, 0);
      ctx.lineTo(tipX, 7);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(tipX + 2, 0, 4.2, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  };

  // ==================== 敌人 ====================
  function Enemy(x, y, type, wave) {
    var safeType = (type && G.CFG.enemies[type]) ? type : 'melee';
    var base = G.CFG.enemies[safeType];
    type = safeType;
    var wCfg = G.CFG.wave;
    var wNum = Math.max(1, wave || 1);
    var dCfg = G.getDifficultyCfg ? G.getDifficultyCfg() : { enemyHpMult: 1, enemyDmgMult: 1 };
    var pHpMult = (G.Protocols && G.Protocols.getEnemyHpMult) ? G.Protocols.getEnemyHpMult() : 1;
    var pDmgMult = (G.Protocols && G.Protocols.getEnemyDmgMult) ? G.Protocols.getEnemyDmgMult() : 1;
    var stScale = (G.M14 && G.M14.getStageScaling) ? G.M14.getStageScaling() : { hp: 1, atk: 1, spd: 1 };
    var hpMult = Math.pow(wCfg.hpExpBase || 1.42, wNum - 1) * (dCfg.enemyHpMult || 1) * pHpMult * stScale.hp;
    var dmgMult = (1 + (wNum - 1) * (wCfg.dmgScalePerWave != null ? wCfg.dmgScalePerWave : 0.15)) * (dCfg.enemyDmgMult || 1) * pDmgMult * stScale.atk;
    var spdMult = Math.min(wCfg.speedScaleMax || 1.45, 1 + (wNum - 1) * wCfg.speedScalePerWave) * stScale.spd;

    var newUid = G.nextHostileUid();
    this.uid = newUid;
    this.id = newUid;
    this.wave = wNum;
    this.baseHp = base.hp;
    this.baseContactDamage = base.contactDamage;
    this.isRaider = false;
    this.type = type;
    this.x = x;
    this.y = y;
    this.radius = base.radius;
    this.maxHp = Math.round(base.hp * hpMult);
    this.hp = this.maxHp;
    this.maxShield = 0;
    this.shield = 0;
    this.speed = base.speed * spdMult;
    this.contactDamage = Math.round(base.contactDamage * dmgMult);
    this.bulletDamage = Math.round(G.CFG.enemyBullet.damage * dmgMult);
    this.color = base.color;
    this.accent = base.accent;
    this.knockbackResist = base.knockbackResist;

    this.kbX = 0;
    this.kbY = 0;
    this.hitFlash = 0;
    this.slowTimer = 0;
    this.slowMult = 1;
    this.dead = false;

    // 远程怪射击状态 & 特种怪战术状态
    this.fireTimer = (type === 'ranged' || type === 'sniper') ? G.Util.rand(0.9, base.fireCooldown || 2.2) : 0;
    this.telegraphTimer = 0;
    this.strafeDir = Math.random() < 0.5 ? 1 : -1;
    this.sniperAimX = 0;
    this.sniperAimY = 0;
    this.sniperBeamAngle = 0;
    this.ramCd = type === 'rammer' ? G.Util.rand(0.9, 1.8) : 0;
    this.ramTelegraph = 0;
    this.ramActive = 0;
    this.ramAngle = 0;

    // M5.2 dt 驱动动画状态
    this.animTime = 0;
    this.walkPhase = Math.random() * Math.PI * 2;
    this.moveBlend = 1;
    this.squashX = 1;
    this.squashY = 1;
    this.facingAngle = 0;
  }

  Enemy.prototype.takeDamage = function (amount, kbAngle, bullet, isRicochet, isProc) {
    if (this.dead || this.fakeDeathInvuln) return;
    if (this.isBoss && (this._reviveGrace || 0) > 0) return;

    // 重盾推进者（Aegis）：正面 130° 黑金重盾绝对弹开普通正面子弹，逼玩家绕背 / 踢桶 / 2D跳起越盾或翻滚背刺 / 1D斗牛破盾！
    if (
      this.type === 'aegis' && !isProc && bullet && !bullet.isParried && !bullet.isRiftShot &&
      !(this.stunTimer > 0) && !(this.voidStunTimer > 0) && !this.duelStunned &&
      !(G.DimWar && G.DimWar.isDuelTarget && G.DimWar.isDuelTarget(this))
    ) {
      var in2DShield = !!(G.DimCinema && G.DimCinema.isIn2DMode && G.DimCinema.isIn2DMode());
      var highBypass = in2DShield && ((bullet.z || 0) - (this.z || 0) > 26);
      if (!highBypass) {
        var inAng = in2DShield
          ? ((bullet.x >= this.x) ? 0 : Math.PI)
          : Math.atan2(bullet.y - this.y, bullet.x - this.x);
        var fAng = in2DShield
          ? ((Math.cos(Number.isFinite(this.facingAngle) ? this.facingAngle : 0) >= 0) ? 0 : Math.PI)
          : (Number.isFinite(this.facingAngle) ? this.facingAngle : 0);
        var diffA = inAng - fAng;
        while (diffA > Math.PI) diffA -= Math.PI * 2;
        while (diffA < -Math.PI) diffA += Math.PI * 2;
        if (Math.abs(diffA) <= 1.12) {
          this.hitFlash = 0.04;
          if (G.game) {
            G.game.spawnParticles(bullet.x, in2DShield ? G.DimCinema.st.anchorY - (bullet.z || 0) : bullet.y, '#f5c242', 6, 210);
            if ((this._blockTxtCd || 0) <= 0) {
              this._blockTxtCd = 0.45;
              G.game.spawnText(this.x, this.y - this.radius - 14, '🛡 弹盾! 绕背/爆破', '#f5c242', 13);
            }
          }
          if (G.SFX) G.SFX.play('hitShield', { pitch: 1.2 });
          return;
        }
      }
    }
    if (!isProc && G.M15 && G.M15.onPlayerHitEnemy && G.M15.onPlayerHitEnemy(this, !!(bullet && bullet.isCrit))) {
      var bfMult = 1.35 + ((G.M17Arsenal && G.M17Arsenal.getBlackFlashMultBonus) ? G.M17Arsenal.getBlackFlashMultBonus() : 0);
      amount *= bfMult;
      if (G.M15.triggerBlackFlash) G.M15.triggerBlackFlash(this.x, this.y, '黑闪!', bullet ? bullet.angle : kbAngle);
    }
    // Boss 动态自适应防秒杀护甲：常规输出超过单次 12% 或滚动窗口 11%/s 后触发 0.22x~0.25x 软减伤；
    // 1D 破甲决斗 / S1 铁甲破盾硬直期间护甲彻底破碎，享受 100% 全额真伤穿透！
    if (this.isBoss && this.maxHp > 0 && amount > 0) {
      var armorBroken = !!(this.voidStunTimer > 0 || this.duelStunned || (G.DimWar && G.DimWar.isDuelTarget && G.DimWar.isDuelTarget(this)));
      if (!armorBroken) {
        var hitCap = this.maxHp * 0.12;
        if (amount > hitCap) amount = hitCap + (amount - hitCap) * 0.25;
        var winCap = this.maxHp * 0.11;
        var curWin = this._bossDmgWin || 0;
        var freeRoom = Math.max(0, winCap - curWin);
        if (amount > freeRoom) {
          amount = freeRoom + (amount - freeRoom) * 0.22;
        }
        this._bossDmgWin = Math.min(this.maxHp * 0.50, curWin + amount);
      }
    }
    var prevShield = this.shield || 0;
    var absorbed = Math.min(prevShield, amount);
    this.shield = Math.max(0, prevShield - absorbed);
    var overflow = amount - absorbed;
    if (overflow > 0) this.hp -= overflow;
    if (this.hp <= 0 && this.isTwinBoss && !this.fakeDeathUsed && G.BossRadar && G.BossRadar.triggerTwinFakeDeath && G.BossRadar.triggerTwinFakeDeath(this)) {
      return;
    }
    this.hitFlash = G.CFG.feel.hitFlashTime;
    this.squashX = 1.26;
    this.squashY = 0.78;

    var kbHeroMult = (bullet && bullet.heroId === 'commando') ? 1.6 : 1.0;
    var force = G.CFG.feel.knockbackForce * kbHeroMult * (1 - this.knockbackResist);
    this.kbX += Math.cos(kbAngle) * force;
    this.kbY += Math.sin(kbAngle) * force;

    var shieldOnly = absorbed > 0 && overflow <= 0;
    var isCrit = !!(bullet && bullet.isCrit && !isProc);
    if (!shieldOnly && G.Scene && G.Scene.stainHit) {
      G.Scene.stainHit(this.x, this.y, kbAngle, isCrit);
    }
    G.game.spawnParticles(this.x, this.y, isCrit ? '#ffd45a' : (shieldOnly ? '#38e8ff' : '#ffffff'), isCrit ? 7 : G.CFG.feel.hitParticles, isCrit ? 220 : 175);
    if (G.Models && G.Models.spawnHitVfx) {
      G.Models.spawnHitVfx(this, kbAngle, isCrit, shieldOnly, bullet);
    }
    G.game.spawnText(
      this.x + G.Util.rand(-8, 8),
      this.y - this.radius - (isCrit ? 10 : 4),
      String(Math.round(amount)) + (isCrit ? '!' : ''),
      isCrit ? '#ffd45a' : (shieldOnly ? '#6bf3ff' : isRicochet ? '#6ef7c8' : '#ffe875'),
      isCrit ? 22 : (isRicochet ? 16 : 14)
    );

    // 触发类伤害（连锁/爆炸）严禁二次触发 onHit
    if (!isProc) {
      if (G.game && G.game.onHitConfirm) G.game.onHitConfirm(isCrit, this.hp <= 0);
      if (isCrit && G.game.addDirectionalShake && Number.isFinite(kbAngle)) {
        G.game.addDirectionalShake(Math.cos(kbAngle), Math.sin(kbAngle), 4.2, 0.09);
      }
      if (bullet && bullet.m14BurstSplash && G.game && G.game.player && G.game.player._lastM14SplashShotId !== bullet.shotId && G.game.enemies) {
        G.game.player._lastM14SplashShotId = bullet.shotId;
        var spDmg = Math.max(1, Math.round(amount * 0.45));
        var spList = G.game.enemies;
        for (var si = 0; si < spList.length; si++) {
          var se = spList[si];
          if (!se || se.dead || se === this) continue;
          if (Math.hypot(se.x - this.x, se.y - this.y) <= 95 + (se.radius || 16)) {
            se.takeDamage(spDmg, Math.atan2(se.y - this.y, se.x - this.x), null, false, true);
          }
        }
        G.game.spawnParticles(this.x, this.y, '#ffd166', 8, 210);
      }
      if (G.SFX) {
        var comboPitch = 1 + Math.min(0.26, ((G.SynergyCombo && G.SynergyCombo.getCombo) ? G.SynergyCombo.getCombo() : 0) * 0.008);
        G.SFX.play(isCrit ? 'crit' : (shieldOnly ? 'hitShield' : 'hit'), { pitch: comboPitch });
      }
      if (isCrit && (this.isElite || this.isBoss) && G.game.addHitstop) {
        G.game.addHitstop(0.022);
      }
      if (G.SynergyCombo && G.SynergyCombo.onEnemyHit) G.SynergyCombo.onEnemyHit(this, amount, bullet, false);
      G.emit('onHit', { bullet: bullet, enemy: this, damage: amount, isRicochet: !!isRicochet, isProc: false });
    }

    if (this.hp <= 0) {
      this.dead = true;
      G.game.kills += 1;
      G.game.addShake(G.CFG.feel.shakeKill);
      G.game.spawnParticles(this.x, this.y, this.color, G.CFG.feel.killParticles, 260);
      G.game.spawnParticles(this.x, this.y, this.accent, 6, 150);
      if (G.SFX && !this.isBoss) {
        var killPitch = 1 + Math.min(0.24, ((G.SynergyCombo && G.SynergyCombo.getCombo) ? G.SynergyCombo.getCombo() : 0) * 0.007);
        G.SFX.play((this.isElite || this.isRaider) ? 'eliteDie' : 'enemyDie', { pitch: killPitch });
      }
      var in2DKill = !!(G.DimCinema && G.DimCinema.isIn2DMode && G.DimCinema.isIn2DMode());
      if (in2DKill && G.Scene && G.Scene.stain2DKill && !this._skyStained) {
        this._skyStained = true;
        this._inkStained = true;
        G.Scene.stain2DKill(this.x, this.z || 0, this.radius || 16, kbAngle, !!(this.isElite || this.isBoss || this.isRaider));
      } else if (G.Scene && G.Scene.stainKill && !this._inkStained) {
        this._inkStained = true;
        G.Scene.stainKill(this.x, this.y, this.radius || 16, kbAngle, !!(this.isElite || this.isBoss || this.isRaider));
      }
      if (this.type === 'rammer' && !this._ramDetonated) {
        this._ramDetonated = true;
        this.detonateRammer();
      }
      if (G.JuiceVFX && G.JuiceVFX.spawnKillJuice) G.JuiceVFX.spawnKillJuice(this);
      if (G.game.addHitstop) G.game.addHitstop((this.isElite || this.isBoss) ? 0.034 : 0.015);
      if (G.game.addZoomPunch) G.game.addZoomPunch((this.isElite || this.isBoss) ? 0.028 : 0.013);
      if (G.M14 && G.M14.getCombatStackSummary && G.game.player && G.game.inventory) {
        var killSum = G.M14.getCombatStackSummary(G.game.inventory.combatMods);
        if (killSum && killSum.shieldOnKill > 0) {
          var kp = G.game.player;
          kp.shield = Math.min(kp.maxShield || 0, (kp.shield || 0) + killSum.shieldOnKill);
        }
      }
      if (G.ContractsPod && G.ContractsPod.onEnemyKilled) G.ContractsPod.onEnemyKilled(this);
      if (G.DimWar && G.DimWar.onEnemyKilled) G.DimWar.onEnemyKilled(this);
      if (G.LawCores && G.LawCores.onEnemyKilled) G.LawCores.onEnemyKilled(this, bullet);
      if (G.RunMeta && G.RunMeta.onKill) G.RunMeta.onKill(this, bullet);
      if (this.isElite && G.Protocols && G.Protocols.onEliteKilled) G.Protocols.onEliteKilled(this);
      if (G.SynergyCombo && G.SynergyCombo.onEnemyKilled) G.SynergyCombo.onEnemyKilled(this, bullet, !!isProc);
      if (G.Models && G.Models.spawnKillDecal) G.Models.spawnKillDecal(this);
      G.emit('onKill', { enemy: this, bullet: bullet, player: G.game.player, isProc: !!isProc });
    } else {
      G.game.addShake(G.CFG.feel.shakeHit);
    }
  };

  Enemy.prototype.update = function (dt, player) {
    if (G.DimCinema && G.DimCinema.isPaperFrozen && G.DimCinema.isPaperFrozen(this)) return;
    if ((this._unfoldTimer || 0) > 0) return;
    if (G.DimWar && G.DimWar.handleEnemyUpdate && G.DimWar.handleEnemyUpdate(this, dt, player)) return;
    if (this.isVoidMirror) return;
    if (this.isBoss) {
      if (G.BossRadar && G.BossRadar.updateBoss) G.BossRadar.updateBoss(this, dt, player);
      return;
    }
    if (this.stunTimer > 0) {
      this.stunTimer = Math.max(0, this.stunTimer - dt);
      if (this.hitFlash > 0) this.hitFlash -= dt;
      this.squashX = 1.24; this.squashY = 0.72;
      return;
    }
    if (this.voidStunTimer > 0) {
      this.voidStunTimer = Math.max(0, this.voidStunTimer - dt);
      if (this.hitFlash > 0) this.hitFlash -= dt;
      this.squashX = 1.4;
      this.squashY = 0.55;
      return;
    }
    if (this.hitFlash > 0) this.hitFlash -= dt;
    if (this.slowTimer > 0) this.slowTimer = Math.max(0, this.slowTimer - dt);
    if ((this._spawnGrace || 0) > 0) this._spawnGrace = Math.max(0, this._spawnGrace - dt);
    if ((this._blockTxtCd || 0) > 0) this._blockTxtCd = Math.max(0, this._blockTxtCd - dt);

    var focusTgt = (G.M15 && G.M15.getDecoyTarget && G.M15.getDecoyTarget(this)) || player;
    var dx = focusTgt.x - this.x;
    var dy = focusTgt.y - this.y;
    var dist = Math.hypot(dx, dy) || 1;
    var nx = dx / dist;
    var ny = dy / dist;

    var moveX = 0;
    var moveY = 0;
    // 撤离圈出圈动态加速乘区：仅普通小兵生效，严禁写回污染 this.speed
    var spd = this.speed;
    if (!this.isElite && !this.isBoss && !this.isRaider && G.M3 && G.M3.getMinionSpeedMult) {
      spd *= G.M3.getMinionSpeedMult();
    }
    if (this.slowTimer > 0) {
      spd *= (this.slowMult || 0.65);
    }
    if (G.VoidCore && G.VoidCore.getShadowSlowMult) {
      spd *= G.VoidCore.getShadowSlowMult(this.x, this.y);
    }
    if (G.Protocols && G.Protocols.getEnemySpeedMult) {
      spd *= G.Protocols.getEnemySpeedMult();
    }
    if (G.M15 && G.M15.getEnemyTimeScale) {
      spd *= G.M15.getEnemyTimeScale(this);
    }
    if ((this._spawnGrace || 0) > 0) {
      spd *= 0.32;
    }

    var in2DEnemy = !!(G.DimCinema && G.DimCinema.isIn2DMode && G.DimCinema.isIn2DMode());
    if (this.type === 'melee') {
      moveX = nx * spd;
      moveY = in2DEnemy ? 0 : (ny * spd);
    } else if (this.type === 'aegis') {
      // 重盾推进者：缓慢转身（便于玩家冲刺绕背/翻滚背刺），稳定举盾压进
      var tgtAng = in2DEnemy ? (dx >= 0 ? 0 : Math.PI) : Math.atan2(dy, dx);
      if (!Number.isFinite(this.facingAngle)) this.facingAngle = tgtAng;
      var da = tgtAng - this.facingAngle;
      while (da > Math.PI) da -= Math.PI * 2;
      while (da < -Math.PI) da += Math.PI * 2;
      var maxTurn = 2.4 * dt;
      this.facingAngle += G.Util.clamp(da, -maxTurn, maxTurn);
      moveX = Math.cos(this.facingAngle) * spd;
      moveY = in2DEnemy ? 0 : (Math.sin(this.facingAngle) * spd);
    } else if (this.type === 'sniper') {
      var sCfg = G.CFG.enemies.sniper;
      if (this.telegraphTimer > 0) {
        this.telegraphTimer -= dt;
        // 最后 0.24s 锁死弹道角度（2D 模式下精准追踪玩家 Z 高度，支持跳台对狙！）
        if (this.telegraphTimer > 0.24) {
          this.sniperBeamAngle = in2DEnemy
            ? Math.atan2(-((focusTgt.z || 0) - (this.z || 0)), dx)
            : Math.atan2(dy, dx);
          this.facingAngle = this.sniperBeamAngle;
        }
        moveX = 0; moveY = 0;
        if (this.telegraphTimer <= 0) {
          this.fireSniperBolt(player);
        }
      } else {
        if (dist > sCfg.preferDist) { moveX = nx * spd; moveY = in2DEnemy ? 0 : (ny * spd); }
        else if (dist < sCfg.retreatDist) { moveX = -nx * spd * 0.9; moveY = in2DEnemy ? 0 : (-ny * spd * 0.9); }
        else { moveX = in2DEnemy ? 0 : (-ny * spd * 0.45 * this.strafeDir); moveY = in2DEnemy ? 0 : (nx * spd * 0.45 * this.strafeDir); }
        this.fireTimer -= dt;
        if (this.fireTimer <= 0 && dist < 820) {
          this.telegraphTimer = sCfg.telegraphTime;
          this.fireTimer = sCfg.fireCooldown;
          this.sniperBeamAngle = in2DEnemy
            ? Math.atan2(-((focusTgt.z || 0) - (this.z || 0)), dx)
            : Math.atan2(dy, dx);
        }
      }
    } else if (this.type === 'rammer') {
      if (this.ramActive > 0) {
        this.ramActive -= dt;
        moveX = Math.cos(this.ramAngle) * 560;
        moveY = in2DEnemy ? 0 : (Math.sin(this.ramAngle) * 560);
        this.facingAngle = this.ramAngle;
        // 3D 模式下冲撞炸药桶直接引爆，撞柱碎柱并自爆（2D 模式下柱子已折叠为平台，杜绝撞击隐形柱子！）
        if (!in2DEnemy && G.Cover) {
          var bars = G.Cover.getBarrels ? G.Cover.getBarrels() : [];
          for (var rbi = 0; rbi < bars.length; rbi++) {
            var rb = bars[rbi];
            if (!rb.dead && G.Util.dist(this.x, this.y, rb.x, rb.y) < this.radius + rb.r + 8) {
              if (G.Cover.detonateBarrel) G.Cover.detonateBarrel(rb);
              this.ramActive = 0;
              break;
            }
          }
          var pils = G.Cover.getPillars ? G.Cover.getPillars() : [];
          for (var rpi = 0; rpi < pils.length; rpi++) {
            var rp = pils[rpi];
            if (!rp.dead && G.Util.dist(this.x, this.y, rp.x, rp.y) < this.radius + rp.r + 6) {
              if (G.Cover.damagePillar) G.Cover.damagePillar(rp, 999, this.ramAngle);
              this.ramActive = 0;
              this.hp = 0;
              this.dead = true;
              if (!this._ramDetonated) { this._ramDetonated = true; this.detonateRammer(); }
              break;
            }
          }
        }
      } else if (this.ramTelegraph > 0) {
        this.ramTelegraph -= dt;
        if (this.ramTelegraph > 0.18) this.ramAngle = in2DEnemy ? (dx >= 0 ? 0 : Math.PI) : Math.atan2(dy, dx);
        this.facingAngle = this.ramAngle;
        this.squashX = 1.25; this.squashY = 0.78;
        if (this.ramTelegraph <= 0) {
          this.ramActive = 0.56;
          this.ramCd = 2.6;
          if (G.SFX) G.SFX.play('dash', { pitch: 0.78 });
        }
      } else {
        moveX = nx * spd;
        moveY = in2DEnemy ? 0 : (ny * spd);
        this.ramCd -= dt;
        if (this.ramCd <= 0 && dist < 380 && dist > 75) {
          this.ramTelegraph = 0.62;
          this.ramAngle = in2DEnemy ? (dx >= 0 ? 0 : Math.PI) : Math.atan2(dy, dx);
        }
      }
    } else {
      var rCfg = G.CFG.enemies.ranged;
      if (dist > rCfg.preferDist) {
        moveX = nx * spd;
        moveY = ny * spd;
      } else if (dist < rCfg.retreatDist) {
        moveX = -nx * spd * 0.85;
        moveY = -ny * spd * 0.85;
      } else {
        moveX = -ny * spd * 0.55 * this.strafeDir;
        moveY = nx * spd * 0.55 * this.strafeDir;
      }

      if (this.telegraphTimer > 0) {
        this.telegraphTimer -= dt;
        if (this.telegraphTimer <= 0) {
          this.fireAt(player);
        }
      } else {
        this.fireTimer -= dt;
        if (this.fireTimer <= 0 && dist < 680) {
          this.telegraphTimer = rCfg.telegraphTime;
          this.fireTimer = rCfg.fireCooldown;
        }
      }
    }

    this.x += (moveX + this.kbX) * dt;
    this.y += (moveY + this.kbY) * dt;

    var decay = Math.exp(-G.CFG.feel.knockbackDecay * dt);
    this.kbX *= decay;
    this.kbY *= decay;

    this.x = G.Util.clamp(this.x, this.radius, G.CFG.world.width - this.radius);
    this.y = G.Util.clamp(this.y, this.radius, G.CFG.world.height - this.radius);

    // M5.2 dt 驱动步态、朝向与挤压恢复
    this.animTime += dt;
    var eSpd = Math.hypot(moveX, moveY);
    this.moveBlend += ((eSpd > 8 ? 1 : 0) - this.moveBlend) * (1 - Math.exp(-10 * dt));
    this.walkPhase += dt * (4 + Math.min(9, eSpd * 0.032));
    if (dist > 0.001 && this.type !== 'aegis' && this.type !== 'sniper' && this.type !== 'rammer') this.facingAngle = Math.atan2(dy, dx);
    else if (dist > 0.001 && this.type === 'sniper' && this.telegraphTimer <= 0) this.facingAngle = Math.atan2(dy, dx);
    else if (dist > 0.001 && this.type === 'rammer' && this.ramActive <= 0 && this.ramTelegraph <= 0) this.facingAngle = Math.atan2(dy, dx);
    var eSqLerp = 1 - Math.exp(-14 * dt);
    this.squashX += (1 - this.squashX) * eSqLerp;
    this.squashY += (1 - this.squashY) * eSqLerp;
  };

  Enemy.prototype.fireSniperBolt = function (player) {
    var eb = G.CFG.enemyBullet;
    var is2D = !!(G.DimCinema && G.DimCinema.isIn2DMode && G.DimCinema.isIn2DMode());
    var ang = Number.isFinite(this.sniperBeamAngle) ? this.sniperBeamAngle : Math.atan2(player.y - this.y, player.x - this.x);
    var spd = 740;
    var b = new Bullet(
      this.x + Math.cos(ang) * (this.radius + 6),
      this.y + Math.sin(ang) * (this.radius + 6),
      ang,
      spd,
      Math.round((this.bulletDamage || eb.damage) * 1.45),
      5.5,
      1.9,
      false,
      0
    );
    b.color = '#ff1e3c';
    b.is1DLinear = true;
    if (is2D) {
      b.is2DBullet = true;
      b.z = (this.z || 0) + 10;
      b.prevZ = b.z;
      b.vx = Math.cos(ang) * spd;
      b.vy = 0;
      b.vz = -Math.sin(ang) * spd;
    }
    G.game.bullets.push(b);
    if (G.SFX) G.SFX.play('voidSnipe', { pitch: 1.28 });
    if (G.JuiceVFX && G.JuiceVFX.spawnSlash) {
      G.JuiceVFX.spawnSlash(this.x + Math.cos(ang) * 18, this.y + Math.sin(ang) * 18, ang, 46, 7, '#ff1e3c', 0.14);
    }
  };

  Enemy.prototype.detonateRammer = function () {
    var blastR = 112;
    var p = G.game && G.game.player;
    var hostiles = G.getAllHostiles ? G.getAllHostiles() : ((G.game && G.game.enemies) || []);
    for (var i = 0; i < hostiles.length; i++) {
      var e = hostiles[i];
      if (!e || e.dead || e === this || e.isVoidMirror) continue;
      if (G.Util.dist(this.x, this.y, e.x, e.y) <= blastR + (e.radius || 16)) {
        if (e.takeDamage) e.takeDamage(Math.round(52 + (G.game.wave || 1) * 12), Math.atan2(e.y - this.y, e.x - this.x), null, false, true);
      }
    }
    if (p && G.Util.dist(this.x, this.y, p.x, p.y) <= blastR * 0.78 + (p.radius || 16)) {
      G.damagePlayer(18, this.x, this.y, false);
    }
    if (G.Cover && G.Cover.getBarrels && G.Cover.detonateBarrel) {
      var bars = G.Cover.getBarrels();
      for (var bi = 0; bi < bars.length; bi++) {
        if (!bars[bi].dead && G.Util.dist(this.x, this.y, bars[bi].x, bars[bi].y) <= blastR + 24) {
          bars[bi].ignited = true;
          bars[bi].fuseTimer = Math.min(bars[bi].fuseTimer || 0.2, 0.12);
        }
      }
    }
    if (G.game) {
      G.game.spawnParticles(this.x, this.y, '#ff5a1f', 16, 280);
      G.game.addShake(6.5);
    }
    if (G.JuiceVFX && G.JuiceVFX.spawnRing) G.JuiceVFX.spawnRing(this.x, this.y, 12, blastR, '#ff5a1f', 4.2, 0.28, false);
    if (G.SFX) G.SFX.play('barrelBoom', { pitch: 1.18 });
  };

  Enemy.prototype.fireAt = function (player) {
    var eb = G.CFG.enemyBullet;
    var is2D = !!(G.DimCinema && G.DimCinema.isIn2DMode && G.DimCinema.isIn2DMode());
    var ang = Math.atan2(player.y - this.y, player.x - this.x);
    var b = new Bullet(
      this.x + Math.cos(ang) * (this.radius + 4),
      this.y + Math.sin(ang) * (this.radius + 4),
      ang,
      eb.speed,
      this.bulletDamage || eb.damage,
      eb.radius,
      eb.life,
      false,
      0
    );
    if (is2D) {
      var dx = player.x - this.x;
      var dz = (player.z || 0) - (this.z || 0);
      var len = Math.sqrt(dx * dx + dz * dz) || 1;
      b.is2DBullet = true;
      b.z = (this.z || 0) + 10;
      b.prevZ = b.z;
      b.vx = (dx / len) * eb.speed;
      b.vy = 0;
      b.vz = (dz / len) * eb.speed;
      b.angle = Math.atan2(-dz, dx);
    }
    G.game.bullets.push(b);
  };

  Enemy.prototype.draw = function (ctx) {
    if (this.isBoss || this.isVoidMirror) return;
    if (G.Models && G.Models.drawEnemy) {
      G.Models.drawEnemy(ctx, this);
      return;
    }
    drawShadow(ctx, this.x, this.y, this.radius);

    ctx.save();
    ctx.translate(this.x, this.y);

    var flash = this.hitFlash > 0;
    if (this.type === 'melee') {
      ctx.fillStyle = flash ? '#ffffff' : '#8a1927';
      ctx.beginPath();
      ctx.moveTo(0, -this.radius + 4);
      ctx.lineTo(this.radius, 4);
      ctx.lineTo(0, this.radius + 4);
      ctx.lineTo(-this.radius, 4);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = flash ? '#ffffff' : this.color;
      ctx.beginPath();
      ctx.moveTo(0, -this.radius);
      ctx.lineTo(this.radius, 0);
      ctx.lineTo(0, this.radius);
      ctx.lineTo(-this.radius, 0);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = flash ? '#ffffff' : this.accent;
      ctx.beginPath();
      ctx.arc(0, 0, this.radius * 0.34, 0, Math.PI * 2);
      ctx.fill();
    } else {
      var drawHex = function (oy, fill) {
        ctx.fillStyle = fill;
        ctx.beginPath();
        for (var i = 0; i < 6; i++) {
          var a = (Math.PI / 3) * i - Math.PI / 6;
          var px = Math.cos(a) * this.radius;
          var py = Math.sin(a) * this.radius + oy;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
      }.bind(this);

      drawHex(4, flash ? '#ffffff' : '#58208a');
      drawHex(0, flash ? '#ffffff' : this.color);

      if (this.telegraphTimer > 0) {
        ctx.strokeStyle = '#ff6b98';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, 0, this.radius + 4 + Math.sin(this.telegraphTimer * 35) * 2, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.fillStyle = this.telegraphTimer > 0 ? '#ffffff' : this.accent;
      ctx.beginPath();
      ctx.arc(0, 0, this.radius * 0.38, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();

    // 精英双层金环（无 shadowBlur）
    if (this.isElite) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 176, 32, 0.35)';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(this.x, this.y, this.radius + 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#ffd45a';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(this.x, this.y, this.radius + 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 受伤或带精英蓝盾时显示血条与青色盾条（严禁 shadowBlur）
    if (this.hp < this.maxHp || this.maxShield > 0) {
      var bw = this.radius * 2;
      var bh = 4;
      var bx = this.x - bw / 2;
      var by = this.y - this.radius - 10;
      if (this.maxShield > 0) {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.7)';
        ctx.fillRect(bx, by - 5, bw, 4);
        if (this.shield > 0) {
          ctx.fillStyle = '#38e8ff';
          ctx.fillRect(bx, by - 5, bw * G.Util.clamp(this.shield / this.maxShield, 0, 1), 4);
        }
      }
      ctx.fillStyle = 'rgba(0, 0, 0, 0.65)';
      ctx.fillRect(bx, by, bw, bh);
      ctx.fillStyle = '#ff4d67';
      ctx.fillRect(bx, by, bw * G.Util.clamp(this.hp / this.maxHp, 0, 1), bh);
    }
  };

  // ==================== 子弹 / 追踪导弹 ====================
  var _bulletSlashSeq = 1;
  function Bullet(x, y, angle, speed, damage, radius, life, isPlayer, ricochetLeft) {
    var safeAng = Number.isFinite(angle) ? angle : 0;
    this.slashTag = _bulletSlashSeq++;
    this.x = x;
    this.y = y;
    this.z = 0;
    this.prevZ = 0;
    this.vz = 0;
    this.is2DBullet = false;
    this.prevX = x;
    this.prevY = y;
    this.angle = safeAng;
    this.speed = speed;
    this.vx = Math.cos(safeAng) * speed;
    this.vy = Math.sin(safeAng) * speed;
    this.damage = damage;
    this.radius = radius;
    this.life = life;
    this.isPlayer = isPlayer;
    this.ricochetLeft = ricochetLeft || 0;
    this.hitSet = {};
    this.hitIds = this.hitSet;
    this.fromRaider = false;
    this.pierceLeft = 0;
    this.homing = 0;
    this.homingRange = 380;
    this.target = null;
    this.color = null;
    this.isCrit = false;
    this.isProcBullet = false;
    this.shotId = 0;
    this.procCoeff = 1;
    this.distTraveled = 0;
    this.maxRange = 0;
    this.dead = false;
  }

  Bullet.prototype.update = function (dt) {
    if (!this.isPlayer && G.DimCinema && G.DimCinema.isPaperFrozen && G.DimCinema.isPaperFrozen(this)) return;
    var timeScale = (!this.isPlayer && G.M15 && G.M15.getEnemyBulletTimeScale) ? G.M15.getEnemyBulletTimeScale(this) : 1.0;
    var effDt = dt * timeScale;
    if (this.isPlayer && this.homing > 0) {
      // 目标死亡或已命中时，动态重锁最近活体敌对目标（统一遍历 G.getAllHostiles()）
      if (this.target && (this.target.dead || this.hitSet[this.target.uid])) {
        this.target = null;
      }
      if (!this.target) {
        var bd = this.homingRange;
        var list = G.getAllHostiles ? G.getAllHostiles() : G.game.enemies;
        for (var i = 0; i < list.length; i++) {
          var en = list[i];
          if (en.dead || this.hitSet[en.uid]) continue;
          var dd = Math.hypot(en.x - this.x, en.y - this.y);
          if (dd < bd) {
            bd = dd;
            this.target = en;
          }
        }
      }
      if (this.target) {
        var tdx = this.target.x - this.x;
        var tdy = this.is2DBullet ? 0 : (this.target.y - this.y);
        var tdz = this.is2DBullet ? ((this.target.z || 0) - (this.z || 0)) : 0;
        if ((this.is2DBullet ? Math.hypot(tdx, tdz) : Math.hypot(tdx, tdy)) >= 0.001) {
          var desired = this.is2DBullet ? Math.atan2(-tdz, tdx) : Math.atan2(tdy, tdx);
          var diff = desired - this.angle;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          var maxTurn = this.homing * dt;
          var nextAng = this.angle + Math.max(-maxTurn, Math.min(maxTurn, diff));
          if (Number.isFinite(nextAng)) {
            this.angle = nextAng;
            this.vx = Math.cos(this.angle) * this.speed;
            if (this.is2DBullet) {
              this.vy = 0;
              this.vz = -Math.sin(this.angle) * this.speed;
            } else {
              this.vy = Math.sin(this.angle) * this.speed;
            }
          }
        }
      }
    }

    this.prevX = this.x;
    this.prevY = this.y;
    this.prevZ = this.z || 0;
    this.x += this.vx * effDt;
    this.y += this.vy * effDt;
    if (this.is2DBullet) this.z = (this.z || 0) + (this.vz || 0) * effDt;
    var stepDist = Math.hypot(this.x - this.prevX, this.is2DBullet ? ((this.z || 0) - (this.prevZ || 0)) : (this.y - this.prevY));
    this.distTraveled += stepDist;
    if (stepDist > 1.5 && G.Scene) {
      // 三级清晰弹道视觉分层：高光暴击/锁焦/弹反留长暗渊裂痕，常规/霰弹/派生微尾速消，敌弹短绯尾不糊屏
      var isSigShot = !!(this.isPlayer && (this.isCrit || this.isFocusShot || this.isParried));
      var isLightSpam = !!(this.isPlayer && !isSigShot && (this.weaponKind === 'shotgun' || this.isProcBullet));
      var trailW = isSigShot ? 3.4 : (isLightSpam ? 1.3 : (this.isPlayer ? 1.9 : 1.8));
      var trailDur = isSigShot ? 1.05 : (isLightSpam ? 0.30 : (this.isPlayer ? 0.48 : 0.36));
      var trailCap = isSigShot ? 340 : (isLightSpam ? 84 : (this.isPlayer ? 135 : 102));
      var trailRim = this.isPlayer
        ? (isSigShot ? 'rgba(245, 158, 11, 0.52)' : (isLightSpam ? 'rgba(56, 189, 248, 0.22)' : 'rgba(56, 189, 248, 0.32)'))
        : 'rgba(225, 29, 72, 0.48)';
      var in2DShot = !!(this.is2DBullet || (G.DimCinema && G.DimCinema.isIn2DMode && G.DimCinema.isIn2DMode()));
      if (in2DShot && G.Scene.stain2DTrail) {
        G.Scene.stain2DTrail(this.prevX, Math.max(4, this.prevZ || 12), this.x, Math.max(4, this.z || 12), trailW, trailRim, this.slashTag, trailDur, trailCap);
      } else if (this.is1DRail && G.DimWar && G.DimWar.getDuel && G.Scene.pulse1DWave) {
        var d1 = G.DimWar.getDuel();
        if (d1 && !this._pulsed1D) {
          this._pulsed1D = true;
          G.Scene.pulse1DWave((this.x - d1.ox) * d1.ux + (this.y - d1.oy) * d1.uy, this.isCrit ? 26 : 16);
        }
      } else if (G.Scene.stainTrail) {
        G.Scene.stainTrail(this.prevX, this.prevY, this.x, this.y, trailW, trailRim, this.slashTag, trailDur, trailCap);
      }
    }
    this.life -= effDt;

    var w = G.CFG.world;
    if (
      this.life <= 0 ||
      (this.maxRange > 0 && this.distTraveled >= this.maxRange) ||
      this.x < 0 || this.x > w.width || this.y < 0 || this.y > w.height ||
      (this.is2DBullet && (this.z < -24 || this.z > 620))
    ) {
      this.dead = true;
    }
  };

  // 子弹绘制严禁 shadowBlur
  Bullet.prototype.draw = function (ctx) {
    // SUPERHOT 时停读弹增强：站定冻结瞬间，每颗敌弹前方投射简洁 22px 细锐猩红方向针（留白 7px 不遮挡弹体）
    if (!this.isPlayer && G.TimeFlow && G.TimeFlow.isFrozen && G.TimeFlow.isFrozen()) {
      var bSpd = this.is2DBullet ? Math.hypot(this.vx, this.vz || 0) : Math.hypot(this.vx, this.vy);
      if (bSpd > 20) {
        var nx = this.vx / bSpd;
        var ny = this.is2DBullet ? (-(this.vz || 0) / bSpd) : (this.vy / bSpd);
        var bx0 = this.x + nx * 7;
        var by0 = (this.is2DBullet ? (this.y - (this.z || 0) * 0.85) : this.y) + ny * 7;
        var spLen = 20;
        ctx.save();
        ctx.strokeStyle = 'rgba(225, 29, 72, 0.50)';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(bx0, by0);
        ctx.lineTo(bx0 + nx * spLen, by0 + ny * spLen);
        ctx.stroke();
        ctx.fillStyle = 'rgba(225, 29, 72, 0.80)';
        ctx.beginPath();
        ctx.moveTo(bx0 + nx * (spLen + 4.5), by0 + ny * (spLen + 4.5));
        ctx.lineTo(bx0 + nx * (spLen - 1.5) - ny * 2.4, by0 + ny * (spLen - 1.5) + nx * 2.4);
        ctx.lineTo(bx0 + nx * (spLen - 1.5) + ny * 2.4, by0 + ny * (spLen - 1.5) - nx * 2.4);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }
    if (this.isPlayer && this.weaponKind === 'sentry' && G.VoidCore && G.VoidCore.drawSentryBullet) {
      G.VoidCore.drawSentryBullet(ctx, this);
      return;
    }
    if (G.Models && G.Models.drawBullet) {
      G.Models.drawBullet(ctx, this);
      return;
    }
    if (this.isPlayer) {
      ctx.save();
      if (this.maxRange > 0) {
        var rem = this.maxRange - this.distTraveled;
        if (rem < 60) ctx.globalAlpha = G.Util.clamp(rem / 60, 0.12, 1);
      }
      ctx.strokeStyle = this.isCrit
        ? 'rgba(255, 215, 64, 0.88)'
        : (this.isMissile ? 'rgba(255, 140, 50, 0.55)' : G.CFG.bullet.glowColor);
      ctx.lineWidth = this.isCrit ? this.radius * 2.5 : this.radius * 1.9;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(this.prevX, this.prevY);
      ctx.lineTo(this.x, this.y);
      ctx.stroke();

      ctx.fillStyle = this.isCrit ? '#fff4a8' : (this.color || G.CFG.bullet.color);
      ctx.beginPath();
      ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (this.fromRaider) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 90, 54, 0.52)';
      ctx.lineWidth = this.radius * 1.65;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(this.prevX, this.prevY);
      ctx.lineTo(this.x, this.y);
      ctx.stroke();

      ctx.fillStyle = '#ff5a36';
      ctx.beginPath();
      ctx.arc(this.x, this.y, this.radius + 0.8, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ffe0a3';
      ctx.beginPath();
      ctx.arc(this.x, this.y, this.radius * 0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else {
      ctx.save();
      ctx.fillStyle = G.CFG.enemyBullet.color;
      ctx.beginPath();
      ctx.arc(this.x, this.y, this.radius + 1.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = G.CFG.enemyBullet.coreColor;
      ctx.beginPath();
      ctx.arc(this.x, this.y, this.radius * 0.55, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  };

  // ==================== 视觉反馈：粒子 / 飘字 / 残影（禁 shadowBlur） ====================
  function Particle(x, y, color, maxSpeed, opts) {
    var o = opts || null;
    var ang = Math.random() * Math.PI * 2;
    var spd = G.Util.rand(maxSpeed * 0.25, maxSpeed);
    this.x = x;
    this.y = y;
    this.vx = o && o.vx != null ? o.vx : Math.cos(ang) * spd;
    this.vy = o && o.vy != null ? o.vy : Math.sin(ang) * spd;
    this.color = color;
    this.kind = (o && o.kind) || 'spark';
    this.angle = (o && o.angle) || 0;
    this.vAngle = (o && o.vAngle) || 0;
    this.z = (o && o.z) || 0;
    this.vz = (o && o.vz) || 0;
    this.size = o && o.size != null ? o.size : G.Util.rand(2.2, 5.2);
    this.maxLife = o && o.life != null ? o.life : G.Util.rand(0.18, 0.42);
    this.life = this.maxLife;
  }

  Particle.prototype.update = function (dt) {
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.angle += this.vAngle * dt;
    if (this.kind === 'shell') {
      this.vz -= 520 * dt;
      this.z += this.vz * dt;
      if (this.z < 0) {
        this.z = 0;
        this.vz = -this.vz * 0.42;
        this.vx *= 0.65;
        this.vy *= 0.65;
        this.vAngle *= 0.5;
      }
    } else {
      var drag = Math.exp(-7 * dt);
      this.vx *= drag;
      this.vy *= drag;
    }
    this.life -= dt;
  };

  Particle.prototype.draw = function (ctx) {
    var t = G.Util.clamp(this.life / Math.max(0.001, this.maxLife), 0, 1);
    ctx.save();
    ctx.globalAlpha = t;
    if (this.kind === 'shell') {
      ctx.translate(this.x, this.y - this.z * 0.35);
      ctx.rotate(this.angle);
      ctx.fillStyle = this.color;
      ctx.strokeStyle = '#070a12';
      ctx.lineWidth = 1.0;
      ctx.fillRect(-this.size * 0.6, -this.size * 0.32, this.size * 1.2, this.size * 0.64);
      ctx.strokeRect(-this.size * 0.6, -this.size * 0.32, this.size * 1.2, this.size * 0.64);
    } else if (this.kind === 'shard') {
      ctx.translate(this.x, this.y);
      ctx.rotate(this.angle);
      ctx.fillStyle = this.color;
      ctx.beginPath();
      ctx.moveTo(this.size * 1.4, 0);
      ctx.lineTo(0, -this.size * 0.42);
      ctx.lineTo(-this.size * 1.2, 0);
      ctx.lineTo(0, this.size * 0.42);
      ctx.closePath();
      ctx.fill();
    } else if (this.kind === 'ring') {
      ctx.strokeStyle = this.color;
      ctx.lineWidth = 2.4 * t + 0.6;
      ctx.beginPath();
      ctx.arc(this.x, this.y, this.size * (1 + (1 - t) * 0.85), 0, Math.PI * 2);
      ctx.stroke();
    } else if (this.kind === 'star') {
      ctx.translate(this.x, this.y);
      ctx.rotate(this.angle);
      var oR = this.size * (0.55 + (1 - t) * 0.65);
      var iR = oR * 0.28;
      ctx.fillStyle = this.color;
      ctx.beginPath();
      for (var si = 0; si < 8; si++) {
        var sa = (Math.PI * 0.25) * si;
        var sr = si % 2 === 0 ? oR : iR;
        if (si === 0) ctx.moveTo(Math.cos(sa) * sr, Math.sin(sa) * sr);
        else ctx.lineTo(Math.cos(sa) * sr, Math.sin(sa) * sr);
      }
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.fillStyle = this.color;
      var s = this.size * t + 1;
      ctx.fillRect(this.x - s * 0.5, this.y - s * 0.5, s, s);
    }
    ctx.restore();
  };

  function FloatingText(x, y, text, color, size, isToast) {
    this.x = x;
    this.y = y;
    this.text = text;
    this.color = color;
    this.size = size || 14;
    this.isToast = !!isToast;
    this.maxLife = this.isToast ? Math.max(1.35, G.CFG.feel.damageTextLife) : G.CFG.feel.damageTextLife;
    this.life = this.maxLife;
  }

  FloatingText.prototype.update = function (dt) {
    var rise = this.isToast ? (G.CFG.feel.damageTextRise * 0.62) : G.CFG.feel.damageTextRise;
    this.y -= rise * dt;
    this.life -= dt;
  };

  FloatingText.prototype.draw = function (ctx) {
    var t = G.Util.clamp(this.life / Math.max(0.001, this.maxLife), 0, 1);
    var alpha = this.isToast ? Math.min(1, t * 2.2) : t;
    var age = this.maxLife - this.life;
    var popScale = age < 0.13 ? (1 + (1 - age / 0.13) * (this.size >= 20 ? 0.35 : 0.22)) : 1;
    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.scale(popScale, popScale);
    ctx.globalAlpha = alpha;
    ctx.font = '800 ' + this.size + 'px "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (this.isToast) {
      var tw = Math.min(340, ctx.measureText(this.text).width + 18);
      var th = this.size + 10;
      var rx = -tw * 0.5;
      var ry = -th * 0.5;
      var rad = th * 0.5;
      ctx.beginPath();
      ctx.moveTo(rx + rad, ry);
      ctx.lineTo(rx + tw - rad, ry);
      ctx.quadraticCurveTo(rx + tw, ry, rx + tw, ry + rad);
      ctx.lineTo(rx + tw, ry + th - rad);
      ctx.quadraticCurveTo(rx + tw, ry + th, rx + tw - rad, ry + th);
      ctx.lineTo(rx + rad, ry + th);
      ctx.quadraticCurveTo(rx, ry + th, rx, ry + th - rad);
      ctx.lineTo(rx, ry + rad);
      ctx.quadraticCurveTo(rx, ry, rx + rad, ry);
      ctx.closePath();
      ctx.fillStyle = 'rgba(11, 16, 28, 0.86)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(245, 194, 66, 0.45)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      var toastCol = this.color || '#f8fafc';
      if (toastCol === '#e11d48' || toastCol === '#be123c' || toastCol === '#ff1e3c' || toastCol === '#ff2a4b') {
        toastCol = '#ff859d';
      } else if (toastCol === '#0284c7' || toastCol === '#0369a1') {
        toastCol = '#7dd3fc';
      } else if (toastCol === '#d97706' || toastCol === '#b45309') {
        toastCol = '#fde047';
      }
      ctx.fillStyle = toastCol;
      ctx.fillText(this.text, 0, 0.5);
    } else {
      ctx.lineWidth = 3.0;
      ctx.strokeStyle = 'rgba(7, 10, 18, 0.88)';
      ctx.strokeText(this.text, 0, 0);
      ctx.fillStyle = this.color;
      ctx.fillText(this.text, 0, 0);
    }
    ctx.restore();
  };

  function Afterimage(x, y, radius, angle, heroId) {
    this.x = x;
    this.y = y;
    this.radius = radius;
    this.angle = angle;
    this.heroId = heroId || 'rifleman';
    this.maxLife = G.CFG.dash.afterimageLife;
    this.life = this.maxLife;
  }

  Afterimage.prototype.update = function (dt) {
    this.life -= dt;
  };

  Afterimage.prototype.draw = function (ctx) {
    if (G.Models && G.Models.drawAfterimage) {
      G.Models.drawAfterimage(ctx, this);
      return;
    }
    var t = G.Util.clamp(this.life / this.maxLife, 0, 1);
    ctx.save();
    ctx.globalAlpha = t * 0.42;
    ctx.fillStyle = '#38e8ff';
    ctx.beginPath();
    ctx.arc(this.x, this.y, this.radius * (0.85 + 0.15 * t), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  G.Player = Player;
  G.Enemy = Enemy;
  G.Bullet = Bullet;
  G.Particle = Particle;
  G.FloatingText = FloatingText;
  G.Afterimage = Afterimage;
})();
