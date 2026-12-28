(function () {
  var G = (window.G = window.G || {});

  var TIER_NAME = { white: '白', green: '绿', red: '红', purple: '紫' };
  var TIER_COLOR = { white: '#f2f6ff', green: '#4dff88', red: '#ff4d5e', purple: '#c46bff' };
  var MOD_RANK = { red: 3, green: 2, white: 1 };

  var dom = {};
  var noticeRemain = 0;
  // 冷启动开场页：仅页面首次加载显示 1 次（模块内状态，撤离/阵亡回大厅不再弹出）
  var splashDismissed = false;
  var splashBound = false;
  var debutArmoryOpen = false;
  var currentLobbyTier = '';
  var prevPowerStats = null;

  var HERO_EN = { archer: 'ARCHER', rifleman: 'RIFLEMAN', commando: 'COMMANDO', sentry: 'SENTRY' };
  var SHIELD_ICON =
    '<svg viewBox="0 0 12 14" width="9" height="11" aria-hidden="true">' +
    '<path d="M6 1 L11 3 V7 C11 10 8.5 12 6 13 C3.5 12 1 10 1 7 V3 Z" fill="none" stroke="#4ef2ff" stroke-width="1.6"/>' +
    '<path d="M3.6 7 L5.4 8.8 L8.6 5.2" fill="none" stroke="#4ef2ff" stroke-width="1.6"/></svg>';

  function cacheDom() {
    dom = {
      overlay: document.getElementById('lobby-overlay'),
      cash: document.getElementById('lobby-cash'),
      career: document.getElementById('lobby-career'),
      resetBtn: document.getElementById('lobby-reset-btn'),
      claimBanner: document.getElementById('lobby-claim-banner'),
      claimText: document.getElementById('lobby-claim-text'),
      claimClose: document.getElementById('lobby-claim-close'),
      notice: document.getElementById('lobby-notice'),
      heroes: document.getElementById('lobby-heroes'),
      loadoutMeta: document.getElementById('lobby-loadout-meta'),
      slotCaps: document.getElementById('lobby-slot-caps'),
      loadoutMods: document.getElementById('lobby-loadout-mods'),
      loadoutTrinkets: document.getElementById('lobby-loadout-trinkets'),
      premiumVal: document.getElementById('lobby-premium-val'),
      shieldVal: document.getElementById('lobby-shield-val'),
      insureAllBtn: document.getElementById('lobby-insure-all-btn'),
      diffBar: document.getElementById('lobby-difficulty'),
      startBtn: document.getElementById('lobby-start-btn'),
      s3TrialBtn: document.getElementById('lobby-s3-trial-btn'),
      armoryToggleBtn: document.getElementById('lobby-armory-toggle-btn'),
      stashMeta: document.getElementById('lobby-stash-meta'),
      stashMods: document.getElementById('lobby-stash-mods'),
      stashTrinkets: document.getElementById('lobby-stash-trinkets'),
      splash: document.getElementById('title-splash'),
      splashBtn: document.getElementById('title-splash-btn'),
      dpsVal: document.getElementById('lobby-dps-val'),
      dpsDelta: document.getElementById('lobby-dps-delta'),
      critVal: document.getElementById('lobby-crit-val'),
      critDelta: document.getElementById('lobby-crit-delta'),
      ehpVal: document.getElementById('lobby-ehp-val'),
      ehpDelta: document.getElementById('lobby-ehp-delta'),
      spdVal: document.getElementById('lobby-spd-val'),
      spdDelta: document.getElementById('lobby-spd-delta'),
      prestigeBadge: document.getElementById('lobby-prestige-badge'),
      starterWhite: document.getElementById('lobby-starter-white'),
      preloadStimBtn: document.getElementById('lobby-preload-stim-btn')
    };
  }

  function setDeltaEl(el, diff, suffix) {
    if (!el) return;
    if (!diff || Math.abs(diff) < 0.01) {
      el.textContent = '';
      el.className = '';
      return;
    }
    var sign = diff > 0 ? '+' : '';
    var txt = suffix === 'x' ? (sign + diff.toFixed(2) + 'x') : (sign + Math.round(diff));
    el.textContent = txt;
    el.className = diff > 0 ? 'power-delta-up' : 'power-delta-down';
  }

  function renderPowerAndPrestige(save) {
    if (!G.M17Arsenal || !G.M17Arsenal.computeArmoryStats) return;
    var heroId = (G.Stash && G.Stash.getSelectedHero) ? G.Stash.getSelectedHero() : 'rifleman';
    var stNow = G.M17Arsenal.computeArmoryStats(heroId, save.loadoutMods, save.loadoutTrinkets);
    if (dom.dpsVal) dom.dpsVal.textContent = String(stNow.dps);
    if (dom.critVal) dom.critVal.textContent = stNow.critExp.toFixed(2) + 'x';
    if (dom.ehpVal) dom.ehpVal.textContent = String(stNow.ehp);
    if (dom.spdVal) dom.spdVal.textContent = String(stNow.moveSpeed);
    if (prevPowerStats) {
      setDeltaEl(dom.dpsDelta, stNow.dps - prevPowerStats.dps, '');
      setDeltaEl(dom.critDelta, stNow.critExp - prevPowerStats.critExp, 'x');
      setDeltaEl(dom.ehpDelta, stNow.ehp - prevPowerStats.ehp, '');
      setDeltaEl(dom.spdDelta, stNow.moveSpeed - prevPowerStats.moveSpeed, '');
    }
    prevPowerStats = stNow;

    if (dom.prestigeBadge) {
      var lv = G.M17Arsenal.getPrestigeLevel();
      var pt = G.M17Arsenal.getPrestigePoints();
      var nxt = G.M17Arsenal.getNextMilestone();
      dom.prestigeBadge.textContent = G.M17Arsenal.getPrestigeLabel() + ' (' + pt + '/' + nxt.need + ' · ' + nxt.reward + ')';
      dom.prestigeBadge.title = '撤离剥离的溢出武器叠层自动转化为军械库声望';
    }
    if (dom.starterWhite) {
      var unlockedW = G.M17Arsenal.getPrestigeLevel() >= 2;
      dom.starterWhite.classList.toggle('hidden', !unlockedW);
      if (unlockedW && dom.starterWhite.options.length === 0 && G.ItemDefs && G.ItemDefs.DEFS) {
        var ids = G.M17Arsenal.WHITE_STARTER_IDS || [];
        for (var i = 0; i < ids.length; i++) {
          var def = G.ItemDefs.DEFS[ids[i]];
          if (!def) continue;
          var opt = document.createElement('option');
          opt.value = ids[i];
          opt.textContent = '开局白装: ' + def.name;
          dom.starterWhite.appendChild(opt);
        }
      }
      if (unlockedW) dom.starterWhite.value = G.M17Arsenal.getStarterWhiteId() || 'fastmag';
    }
    if (dom.preloadStimBtn) {
      var on = G.M17Arsenal.getPreloadStim();
      dom.preloadStimBtn.classList.toggle('is-on', on);
      dom.preloadStimBtn.textContent = on ? '已预装应急针 (+1 · ¥800)' : '预装应急针 (+1 · ¥800)';
    }
  }

  function dismissSplash() {
    if (splashDismissed) return;
    if (dom.splashBtn) dom.splashBtn.blur();
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    if (G.SFX) G.SFX.unlock();
    splashDismissed = true;
    if (dom.splash) dom.splash.classList.add('hidden');
    var selHero = G.Stash && G.Stash.getSelectedHero ? G.Stash.getSelectedHero() : (G.CFG.defaultHero || 'rifleman');
    if (G.LobbyBg && G.LobbyBg.setThemeHero) G.LobbyBg.setThemeHero(selHero);
    if (G.HeroShowcase && G.HeroShowcase.onLobbyShow) G.HeroShowcase.onLobbyShow(selHero);
    triggerHeroEntrance();
  }

  function triggerHeroEntrance() {
    if (!dom.heroes) return;
    dom.heroes.classList.remove('is-entering');
    void dom.heroes.offsetWidth;
    dom.heroes.classList.add('is-entering');
  }

  function onSplashKey(e) {
    if (splashDismissed || G.state !== 'LOBBY') return;
    if (e.repeat) return;
    var k = e.key;
    if (k === 'Tab') {
      e.preventDefault();
      if (dom.splashBtn) dom.splashBtn.focus();
      return;
    }
    if (k === 'Enter' || k === ' ' || k === 'Spacebar' || e.code === 'Space') {
      e.preventDefault();
      e.stopPropagation();
      dismissSplash();
    }
  }

  function initSplash() {
    if (splashBound) return;
    splashBound = true;
    if (!dom.splash) {
      splashDismissed = true;
      return;
    }
    if (dom.splashBtn) {
      dom.splashBtn.addEventListener('click', function (ev) {
        ev.currentTarget.blur();
        dismissSplash();
      });
    }
    window.addEventListener('keydown', onSplashKey, true);
  }

  function makeChip(cls, text) {
    var el = document.createElement('span');
    el.className = cls;
    el.textContent = text;
    return el;
  }

  function renderCareer(save) {
    dom.career.textContent = '';
    var rows = [
      ['突袭', String(save.career.raids), ''],
      ['撤离', String(save.career.extractions), ' is-ok'],
      ['总收益', formatMoney(save.career.totalEarnings), ' is-gold']
    ];
    for (var i = 0; i < rows.length; i++) {
      var badge = document.createElement('span');
      badge.className = 'career-badge' + rows[i][2];
      var em = document.createElement('em');
      em.textContent = rows[i][0];
      var b = document.createElement('b');
      b.textContent = rows[i][1];
      badge.appendChild(em);
      badge.appendChild(b);
      dom.career.appendChild(badge);
    }
  }

  function formatMoney(n) {
    return '¥' + Math.round(n || 0).toLocaleString('en-US');
  }

  function showNotice(msg, isError) {
    if (!dom.notice) return;
    dom.notice.textContent = msg;
    dom.notice.classList.remove('hidden', 'is-error', 'is-ok');
    dom.notice.classList.add(isError ? 'is-error' : 'is-ok');
    noticeRemain = 3.6;
  }

  function makeBtn(label, cls, onClick, opts) {
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'lobby-btn ' + cls;
    btn.textContent = label;
    if (opts && opts.disabled) btn.disabled = true;
    if (opts && opts.title) btn.title = opts.title;
    btn.addEventListener('click', function (ev) {
      ev.currentTarget.blur();
      if (G.SFX) G.SFX.unlock();
      if (!btn.disabled) onClick();
    });
    return btn;
  }

  function getModShieldValue(item) {
    if (!item) return 0;
    if (item.category === 'trinket') return item.shieldBonus ? Math.round(item.shieldBonus) : 0;
    if (item.category !== 'mod') return 0;
    var bonus = (G.CFG.shield && G.CFG.shield.modBonus) || { white: 10, green: 25, red: 50 };
    var ocPer = (G.CFG.meta && G.CFG.meta.overclock && G.CFG.meta.overclock.shieldPerLevel) || 20;
    var base = bonus[item.tier] || 0;
    if (item.tier === 'red') {
      base += (item.overclock || 0) * ocPer;
      if (item.substat && item.substat.key === 'maxShield') base += Number(item.substat.value) || 0;
    }
    return Math.round(base);
  }

  function renderCard(rawItem, zone) {
    var item = G.Stash.hydrateItem(rawItem);
    if (!item) return null;

    var q = rawItem.quality || item.tier;
    var isRedMod = item.category === 'mod' && q === 'red';
    var displayName = G.Items.getItemDisplayName(item);

    var card = document.createElement('div');
    card.className = 'lobby-card tier-' + q + (zone === 'loadout' && rawItem.insured ? ' is-insured' : '');

    var top = document.createElement('div');
    top.className = 'lobby-card-top';

    var oc = isRedMod ? (item.overclock || rawItem.overclock || 0) : 0;
    var nameEl = document.createElement('span');
    nameEl.className = 'lobby-card-name';
    nameEl.style.color = TIER_COLOR[q] || '#f2f6ff';
    nameEl.textContent = oc > 0 && item.name ? item.name : displayName;
    nameEl.title = displayName;
    if (G.ItemIcons && G.ItemIcons.createIconEl) {
      top.appendChild(G.ItemIcons.createIconEl(item, q, 30));
    }
    top.appendChild(makeChip('tier-chip', TIER_NAME[q] || q));
    top.appendChild(nameEl);
    if (G.ItemIcons && G.ItemIcons.getItemArch) {
      var lArch = G.ItemIcons.getItemArch(item);
      var lPill = makeChip('arch-pill', lArch.short);
      lPill.style.color = lArch.color;
      lPill.style.background = lArch.bg;
      top.appendChild(lPill);
    }
    if (oc > 0) top.appendChild(makeChip('oc-badge', '+' + oc));

    if (zone === 'loadout' && rawItem.insured) {
      var stamp = document.createElement('span');
      stamp.className = 'insured-stamp';
      stamp.innerHTML = SHIELD_ICON;
      stamp.appendChild(document.createTextNode('已投保'));
      top.appendChild(stamp);
    }

    if (item.category === 'mod' || (item.shieldBonus && item.shieldBonus > 0)) {
      var shBadge = document.createElement('span');
      shBadge.className = 'lobby-shield-tag';
      shBadge.textContent = '+' + getModShieldValue(item) + ' 盾';
      top.appendChild(shBadge);
    }
    card.appendChild(top);

    var desc = document.createElement('div');
    desc.className = 'lobby-card-desc';
    var lBrief = (G.ItemIcons && G.ItemIcons.getItemBrief) ? ('【' + G.ItemIcons.getItemBrief(item) + '】') : '';
    desc.textContent = lBrief + G.Items.getItemDesc(item);
    card.appendChild(desc);

    if (item.substat) {
      var sub = document.createElement('div');
      sub.className = 'lobby-substat';
      sub.textContent = '★ ' + item.substat.label;
      card.appendChild(sub);
    }

    var actions = document.createElement('div');
    actions.className = 'lobby-card-actions';

    var ocIns = (G.CFG.meta && G.CFG.meta.overclock && G.CFG.meta.overclock.insurancePerLevel) || 0;
    if (zone === 'loadout') {
      var insCost = G.Stash.getInsuranceCost(rawItem);
      var insLabel = (rawItem.insured ? '✓ 已投保 ' : '投保 ') + formatMoney(insCost);
      var insOpts = null;
      if (isRedMod && oc > 0 && ocIns > 0) {
        var baseRed = (G.CFG.meta && G.CFG.meta.insuranceCost && G.CFG.meta.insuranceCost.red) || 8000;
        insOpts = { title: '基础保费 ' + formatMoney(baseRed) + ' + 超频 +' + oc + ' 加收 ' + formatMoney(oc * ocIns) };
      }
      actions.appendChild(
        makeBtn(
          insLabel,
          rawItem.insured ? 'btn-insure active' : 'btn-insure',
          function () {
            G.Stash.toggleInsure(rawItem.uid);
            MetaUI.render();
          },
          insOpts
        )
      );
      actions.appendChild(
        makeBtn('卸回仓库', 'btn-neutral', function () {
          G.Stash.unequipToStash(rawItem.uid);
          MetaUI.render();
        })
      );
    } else {
      var sellPrice = G.Stash.getSellPrice(rawItem);
      var tierFull = item.category === 'mod' && G.canEquipCombatMod && !G.canEquipCombatMod(G.Stash.getData().loadoutMods, q);
      actions.appendChild(
        makeBtn(tierFull ? '同阶替换' : '带入出战', 'btn-equip', function () {
          var res = G.Stash.equipFromStash(rawItem.uid);
          if (!res.ok) {
            showNotice(res.msg, true);
          } else if (res.swappedOut) {
            var oldItem = G.Stash.hydrateItem(res.swappedOut);
            var oldName = oldItem ? G.Items.getItemDisplayName(oldItem) : res.swappedOut.id;
            showNotice('已换上【' + displayName + '】，原【' + oldName + '】已退回仓库（已取消投保）', false);
          }
          MetaUI.render();
        })
      );
      actions.appendChild(
        makeBtn('出售 ' + formatMoney(sellPrice), 'btn-sell', function () {
          if (isRedMod) {
            var ok = window.confirm('确定出售红色战斗模组【' + displayName + '】换取 ' + formatMoney(sellPrice) + ' 吗？');
            if (!ok) return;
          }
          var res = G.Stash.sellFromStash(rawItem.uid);
          if (res.ok) {
            showNotice('已出售【' + displayName + '】，获得 ' + formatMoney(res.price), false);
            MetaUI.render();
          }
        })
      );
    }

    // 红色战斗模组专属养成（出战栏与仓库均支持）
    if (isRedMod) {
      var reforgeCost = (G.CFG.meta && G.CFG.meta.reforgeCost) || 3000;
      actions.appendChild(
        makeBtn('洗练词条 ' + formatMoney(reforgeCost), 'btn-reforge', function () {
          var res = G.Stash.reforgeRedMod(rawItem.uid);
          if (!res.ok) {
            showNotice(res.msg, true);
          } else {
            showNotice('【' + displayName + '】洗练成功：★ ' + res.substat.label, false);
            MetaUI.render();
          }
        })
      );

      var ocInfo = G.Stash.getOverclockInfo(rawItem);
      if (ocInfo.isMax) {
        actions.appendChild(makeBtn('MAX', 'btn-oc-max', function () {}, { disabled: true }));
      } else {
        var ocCls = ocInfo.hasMaterial && ocInfo.canAfford ? 'btn-oc oc-ready' : 'btn-oc';
        var ocTip = !ocInfo.hasMaterial
          ? '右侧仓库缺少同名冗余红装材料'
          : (!ocInfo.canAfford ? '现金不足' : '消耗右侧仓库中超频等级最低的 1 件同名红装' + (ocIns > 0 ? '（超频后投保费每级 +' + formatMoney(ocIns) + '）' : ''));
        actions.appendChild(
          makeBtn(
            '同名超频 +' + ocInfo.nextLevel + ' ' + formatMoney(ocInfo.cost),
            ocCls,
            function () {
              var res = G.Stash.overclockRedMod(rawItem.uid);
              if (!res.ok) {
                showNotice(res.msg, true);
              } else {
                showNotice('超频成功：【' + item.name + ' +' + res.newLevel + '】战力大幅提升！', false);
                MetaUI.render();
              }
            },
            { disabled: !ocInfo.hasMaterial, title: ocTip }
          )
        );
      }
    }

    card.appendChild(actions);
    return card;
  }

  function renderEmpty(container, text) {
    var empty = document.createElement('div');
    empty.className = 'lobby-empty';
    empty.textContent = text;
    container.appendChild(empty);
  }

  function sortedStashModsView(list) {
    var copy = list.slice();
    copy.sort(function (a, b) {
      var ra = MOD_RANK[a.quality] || 0;
      var rb = MOD_RANK[b.quality] || 0;
      if (ra !== rb) return rb - ra;
      var oa = a.overclock || 0;
      var ob = b.overclock || 0;
      if (oa !== ob) return ob - oa;
      return a.uid - b.uid;
    });
    return copy;
  }

  function renderSlotCaps(container, list) {
    if (!container || !G.countModsByQuality || !G.getSlotCaps) return;
    var sc = G.countModsByQuality(list);
    var caps = G.getSlotCaps();
    container.textContent = '';
    var rows = [
      ['red', '红核 ' + sc.red + '/' + caps.red, sc.red >= caps.red],
      ['green', '绿战术 ' + sc.green + '/' + caps.green, sc.green >= caps.green],
      ['white', '白基础 ' + sc.white + '/' + caps.white, sc.white >= caps.white]
    ];
    for (var i = 0; i < rows.length; i++) {
      var pill = document.createElement('span');
      pill.className = 'cap-pill cap-' + rows[i][0] + (rows[i][2] ? ' is-full' : '');
      pill.textContent = rows[i][1];
      container.appendChild(pill);
    }
  }

  function renderDifficulty() {
    if (!dom.diffBar || !G.CFG.difficulties) return;
    var order = G.CFG.difficultyOrder || ['normal', 'hazard', 'nightmare'];
    var active = G.Stash && G.Stash.getDifficulty ? G.Stash.getDifficulty() : (G.CFG.defaultDifficulty || 'normal');
    dom.diffBar.textContent = '';
    for (var i = 0; i < order.length; i++) {
      var did = order[i];
      var d = G.CFG.difficulties[did];
      if (!d) continue;
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'diff-btn' + (did === active ? ' is-active' : '');
      btn.setAttribute('data-diff', did);
      btn.setAttribute('role', 'radio');
      btn.setAttribute('aria-checked', did === active ? 'true' : 'false');
      btn.title = d.desc;
      var nEl = document.createElement('span');
      nEl.className = 'diff-name';
      nEl.textContent = d.name;
      var mEl = document.createElement('span');
      mEl.className = 'diff-mult';
      mEl.textContent = d.enemyHpMult.toFixed(d.enemyHpMult === Math.floor(d.enemyHpMult) ? 1 : 2) + 'x';
      btn.appendChild(nEl);
      btn.appendChild(mEl);
      (function (id) {
        btn.addEventListener('click', function (ev) {
          ev.currentTarget.blur();
          if (G.SFX) G.SFX.unlock();
          if (G.Stash && G.Stash.setDifficulty) G.Stash.setDifficulty(id);
          renderDifficulty();
        });
      })(did);
      dom.diffBar.appendChild(btn);
    }
  }

  function syncHeroSelection(selected) {
    if (!dom.heroes) return;
    var cards = dom.heroes.children;
    for (var i = 0; i < cards.length; i++) {
      var card = cards[i];
      var id = card.getAttribute('data-hero');
      var h = G.CFG && G.CFG.heroes ? G.CFG.heroes[id] : null;
      var isSel = id === selected;
      card.classList.toggle('is-selected', isSel);
      card.classList.toggle('active', isSel);
      if (h) {
        var wEl = card.querySelector('.hero-card-weapon');
        if (wEl && wEl.textContent !== h.weaponDesc) {
          wEl.textContent = h.weaponDesc;
          wEl.title = h.weaponDesc;
        }
        var pEl = card.querySelector('.hero-card-passive');
        if (pEl) {
          var expectedTitle = h.passiveName + '：' + h.passiveDesc;
          if (pEl.title !== expectedTitle) {
            pEl.textContent = '';
            var pName = document.createElement('b');
            pName.textContent = '被动·' + h.passiveName + ' ';
            pEl.appendChild(pName);
            pEl.appendChild(document.createTextNode(h.passiveDesc));
            pEl.title = expectedTitle;
          }
        }
      }
      var top = card.querySelector('.hero-card-top');
      if (!top) continue;
      var badge = top.querySelector('.hero-card-badge');
      if (isSel && !badge) {
        badge = document.createElement('span');
        badge.className = 'hero-card-badge';
        badge.textContent = '已选定';
        top.appendChild(badge);
      } else if (!isSel && badge) {
        top.removeChild(badge);
      }
    }
  }

  function renderHeroes() {
    if (!dom.heroes || !G.CFG.heroes) return;
    var order = G.CFG.heroOrder || ['archer', 'rifleman', 'commando', 'sentry'];
    var selected = G.Stash && G.Stash.getSelectedHero ? G.Stash.getSelectedHero() : (G.CFG.defaultHero || 'rifleman');
    if (dom.heroes.querySelectorAll('.hero-card-stage').length > 0) {
      syncHeroSelection(selected);
      return;
    }
    dom.heroes.textContent = '';

    for (var i = 0; i < order.length; i++) {
      var id = order[i];
      var h = G.CFG.heroes[id];
      if (!h) continue;
      var isSel = id === selected;

      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'hero-card' + (isSel ? ' is-selected active' : '');
      btn.setAttribute('data-hero', id);

      var stageWrap = document.createElement('div');
      stageWrap.className = 'hero-stage-wrap';
      var stageCanvas = document.createElement('canvas');
      stageCanvas.className = 'hero-card-stage';
      stageCanvas.setAttribute('data-hero-id', id);
      stageWrap.appendChild(stageCanvas);
      btn.appendChild(stageWrap);

      var body = document.createElement('span');
      body.className = 'hero-card-body';

      var top = document.createElement('span');
      top.className = 'hero-card-top';

      var nameEl = document.createElement('span');
      nameEl.className = 'hero-card-name';
      nameEl.textContent = h.name;
      if (HERO_EN[id]) {
        var en = document.createElement('small');
        en.textContent = HERO_EN[id];
        nameEl.appendChild(en);
      }
      top.appendChild(nameEl);

      if (isSel) {
        var badge = document.createElement('span');
        badge.className = 'hero-card-badge';
        badge.textContent = '已选定';
        top.appendChild(badge);
      }
      body.appendChild(top);

      var weaponEl = document.createElement('span');
      weaponEl.className = 'hero-card-weapon';
      weaponEl.textContent = h.weaponDesc;
      weaponEl.title = h.weaponDesc;
      body.appendChild(weaponEl);

      var passiveEl = document.createElement('span');
      passiveEl.className = 'hero-card-passive';
      var pName = document.createElement('b');
      pName.textContent = '被动·' + h.passiveName + ' ';
      passiveEl.appendChild(pName);
      passiveEl.appendChild(document.createTextNode(h.passiveDesc));
      passiveEl.title = h.passiveName + '：' + h.passiveDesc;
      body.appendChild(passiveEl);
      btn.appendChild(body);

      (function (hid) {
        btn.addEventListener('click', function (ev) {
          ev.currentTarget.blur();
          if (G.SFX) G.SFX.unlock();
          if (G.Stash && G.Stash.setSelectedHero) G.Stash.setSelectedHero(hid);
          syncHeroSelection(hid);
          if (G.LobbyBg && G.LobbyBg.setThemeHero) G.LobbyBg.setThemeHero(hid);
          if (G.HeroShowcase && G.HeroShowcase.setSelected) G.HeroShowcase.setSelected(hid);
        });
      })(id);

      dom.heroes.appendChild(btn);
    }

    if (G.HeroShowcase && G.HeroShowcase.bindCards) G.HeroShowcase.bindCards();
  }

  function computeLobbyTier(save) {
    var raids = (save && save.career && save.career.raids) ? save.career.raids : 0;
    var totalGear = 0;
    if (save) {
      totalGear =
        ((save.loadoutMods && save.loadoutMods.length) || 0) +
        ((save.loadoutTrinkets && save.loadoutTrinkets.length) || 0) +
        ((save.stashMods && save.stashMods.length) || 0) +
        ((save.stashTrinkets && save.stashTrinkets.length) || 0);
    }
    if (raids === 0 && totalGear === 0) return 'lobby-tier-debut';
    if (totalGear <= 4) return 'lobby-tier-compact';
    return 'lobby-tier-expanded';
  }

  function syncLobbyTier(save) {
    if (!dom.overlay) return '';
    var tier = computeLobbyTier(save);
    var changed = tier !== currentLobbyTier;
    currentLobbyTier = tier;
    dom.overlay.classList.remove('lobby-tier-debut', 'lobby-tier-compact', 'lobby-tier-expanded');
    dom.overlay.classList.add(tier);
    var isDebut = tier === 'lobby-tier-debut';
    if (!isDebut) debutArmoryOpen = false;
    dom.overlay.classList.toggle('debut-armory-open', isDebut && debutArmoryOpen);
    if (dom.armoryToggleBtn) {
      dom.armoryToggleBtn.classList.toggle('hidden', !isDebut);
      dom.armoryToggleBtn.textContent = debutArmoryOpen ? '收起军械库' : '展开军械库';
    }
    if (changed && G.HeroShowcase && G.HeroShowcase.markAllDirty) {
      G.HeroShowcase.markAllDirty();
    }
    return tier;
  }

  var MetaUI = (G.MetaUI = {
    init: function () {
      cacheDom();
      initSplash();
      if (G.LobbyBg && G.LobbyBg.init) G.LobbyBg.init();
      if (G.HeroShowcase && G.HeroShowcase.init) G.HeroShowcase.init();
      if (dom.resetBtn) {
        dom.resetBtn.addEventListener('click', function () {
          dom.resetBtn.blur();
          if (G.SFX) G.SFX.unlock();
          var confirmed = window.confirm('确定清空全部存档（现金、仓库、出战装备与生涯战绩）并重置为新档吗？');
          if (!confirmed) return;
          G.Stash.resetSave();
          showNotice('存档已重置，当前现金 ¥3,000。', false);
          MetaUI.render();
          var defHero = G.Stash && G.Stash.getSelectedHero ? G.Stash.getSelectedHero() : (G.CFG.defaultHero || 'rifleman');
          if (G.HeroShowcase && G.HeroShowcase.setSelected) G.HeroShowcase.setSelected(defHero);
        });
      }
      if (dom.claimClose) {
        dom.claimClose.addEventListener('click', function () {
          dom.claimClose.blur();
          G.Stash.bootClaimNotice = null;
          if (dom.claimBanner) dom.claimBanner.classList.add('hidden');
        });
      }
      if (dom.insureAllBtn) {
        dom.insureAllBtn.addEventListener('click', function () {
          dom.insureAllBtn.blur();
          if (G.SFX) G.SFX.unlock();
          G.Stash.toggleInsureAll();
          MetaUI.render();
        });
      }
      if (dom.startBtn) {
        dom.startBtn.addEventListener('click', function () {
          dom.startBtn.blur();
          if (G.SFX) G.SFX.unlock();
          var res = G.Stash.launchRaid();
          if (!res.ok) {
            showNotice(res.msg, true);
            MetaUI.render();
          }
        });
      }
      if (dom.s3TrialBtn) {
        dom.s3TrialBtn.addEventListener('click', function () {
          dom.s3TrialBtn.blur();
          if (G.SFX) G.SFX.unlock();
          if (G.game && G.game.launchStage3BossTrial) {
            var tr = G.game.launchStage3BossTrial();
            if (tr && !tr.ok) {
              showNotice(tr.msg || '无法进入 S3 试炼', true);
              MetaUI.render();
            }
          }
        });
      }
      if (dom.armoryToggleBtn) {
        dom.armoryToggleBtn.addEventListener('click', function () {
          dom.armoryToggleBtn.blur();
          if (G.SFX) G.SFX.unlock();
          debutArmoryOpen = !debutArmoryOpen;
          syncLobbyTier(G.Stash ? G.Stash.getData() : null);
          if (G.HeroShowcase && G.HeroShowcase.markAllDirty) G.HeroShowcase.markAllDirty();
        });
      }
      if (dom.starterWhite) {
        dom.starterWhite.addEventListener('change', function () {
          if (G.M17Arsenal && G.M17Arsenal.setStarterWhiteId) G.M17Arsenal.setStarterWhiteId(dom.starterWhite.value);
          MetaUI.render();
        });
      }
      if (dom.preloadStimBtn) {
        dom.preloadStimBtn.addEventListener('click', function () {
          dom.preloadStimBtn.blur();
          if (G.M17Arsenal && G.M17Arsenal.setPreloadStim) {
            G.M17Arsenal.setPreloadStim(!G.M17Arsenal.getPreloadStim());
          }
          MetaUI.render();
        });
      }
    },

    getLobbyTier: function () {
      return currentLobbyTier;
    },

    render: function () {
      if (!dom.overlay) cacheDom();
      var save = G.Stash.getData();
      if (!save) return;

      syncLobbyTier(save);

      var modCap = (G.CFG.loot && G.CFG.loot.combatModSlots) || 5;
      var triCap = (G.CFG.loot && G.CFG.loot.jewelrySlots) || 2;

      dom.cash.textContent = formatMoney(save.cash);
      renderCareer(save);

      renderHeroes();
      renderPowerAndPrestige(save);

      if (G.Stash.bootClaimNotice) {
        dom.claimText.textContent = G.Stash.bootClaimNotice;
        dom.claimBanner.classList.remove('hidden');
      } else {
        dom.claimBanner.classList.add('hidden');
      }

      dom.loadoutMeta.textContent =
        '模组 ' + save.loadoutMods.length + '/' + modCap +
        ' · 首饰 ' + save.loadoutTrinkets.length + '/' + triCap;

      renderSlotCaps(dom.slotCaps, save.loadoutMods);
      renderDifficulty();

      dom.loadoutMods.textContent = '';
      if (!save.loadoutMods.length) {
        renderEmpty(dom.loadoutMods, '空手状态（可直接点击【开始突袭】跑刀）');
      } else {
        save.loadoutMods.forEach(function (m) {
          var card = renderCard(m, 'loadout');
          if (card) dom.loadoutMods.appendChild(card);
        });
      }

      dom.loadoutTrinkets.textContent = '';
      if (!save.loadoutTrinkets.length) {
        renderEmpty(dom.loadoutTrinkets, '未佩戴紫首饰');
      } else {
        save.loadoutTrinkets.forEach(function (t) {
          var card = renderCard(t, 'loadout');
          if (card) dom.loadoutTrinkets.appendChild(card);
        });
      }

      var premium = G.Stash.getTotalInsuranceCost();
      var previewShield = G.Stash.getPreviewMaxShield();
      var enoughCash = save.cash >= premium;
      var loadoutCount = save.loadoutMods.length + save.loadoutTrinkets.length;

      dom.premiumVal.textContent = formatMoney(premium);
      dom.premiumVal.classList.toggle('insufficient', !enoughCash);
      dom.shieldVal.textContent = String(previewShield);

      dom.insureAllBtn.disabled = loadoutCount === 0;
      dom.insureAllBtn.textContent = G.Stash.isAllInsured() ? '取消全保' : '一键全保';

      var pureUI = !!(G.CFG && G.CFG.superhot && G.CFG.superhot.pureMode);
      dom.startBtn.disabled = pureUI ? false : !enoughCash;
      dom.startBtn.textContent = pureUI ? '▶ 开始突袭 · ZERO TIME' : (loadoutCount === 0 ? '开始突袭（空手跑刀）' : '开始突袭');
      if (pureUI && G.RunMeta && G.RunMeta.syncLobbyUI) G.RunMeta.syncLobbyUI();

      dom.stashMeta.textContent =
        '模组 ' + save.stashMods.length + ' · 首饰 ' + save.stashTrinkets.length;

      dom.stashMods.textContent = '';
      if (!save.stashMods.length) {
        renderEmpty(dom.stashMods, '仓库暂无战斗模组，突袭撤离即可入库');
      } else {
        sortedStashModsView(save.stashMods).forEach(function (m) {
          var card = renderCard(m, 'stash');
          if (card) dom.stashMods.appendChild(card);
        });
      }

      dom.stashTrinkets.textContent = '';
      if (!save.stashTrinkets.length) {
        renderEmpty(dom.stashTrinkets, '仓库暂无紫首饰');
      } else {
        save.stashTrinkets.forEach(function (t) {
          var card = renderCard(t, 'stash');
          if (card) dom.stashTrinkets.appendChild(card);
        });
      }
    },

    enterLobby: function (extractSummary) {
      if (!dom.overlay) cacheDom();
      var wasHidden = dom.overlay.classList.contains('hidden');
      var idsToHide = ['gameover-overlay', 'extract-overlay', 'inventory-overlay', 'furnace-overlay', 'core-overlay', 'alchemy-overlay', 'm17-overtime-hud'];
      for (var i = 0; i < idsToHide.length; i++) {
        var el = document.getElementById(idsToHide[i]);
        if (el) el.classList.add('hidden');
      }
      if (G.VoidCore && G.VoidCore.reset) G.VoidCore.reset();
      G.setState('LOBBY');
      dom.overlay.classList.remove('hidden');
      if (splashDismissed && dom.splash) dom.splash.classList.add('hidden');
      MetaUI.render();
      if (wasHidden) {
        var selHero = G.Stash && G.Stash.getSelectedHero ? G.Stash.getSelectedHero() : (G.CFG.defaultHero || 'rifleman');
        if (G.LobbyBg && G.LobbyBg.setThemeHero) G.LobbyBg.setThemeHero(selHero);
        if (G.HeroShowcase && G.HeroShowcase.onLobbyShow) G.HeroShowcase.onLobbyShow(selHero);
        triggerHeroEntrance();
      }
      if (extractSummary) {
        var presTxt = (extractSummary.prestigeGain > 0) ? ('，溢出叠层转化声望 +' + extractSummary.prestigeGain) : '';
        showNotice(
          '撤离结算完成：变卖物折现 ' + formatMoney(extractSummary.valuableCash) +
            '，回填出战 ' + extractSummary.loadoutCount + ' 件，入库备用模组 ' + extractSummary.modsToStash + ' 件' + presTxt + '。',
          false
        );
      }
    },

    hide: function () {
      if (!dom.overlay) cacheDom();
      noticeRemain = 0;
      if (dom.notice) dom.notice.classList.add('hidden');
      if (dom.heroes) dom.heroes.classList.remove('is-entering');
      if (dom.overlay) dom.overlay.classList.add('hidden');
    },

    tickNotice: function (dt) {
      if (noticeRemain <= 0) return;
      noticeRemain -= Math.min(Math.max(dt || 0, 0), 0.05);
      if (noticeRemain <= 0) {
        noticeRemain = 0;
        if (dom.notice) dom.notice.classList.add('hidden');
      }
    }
  });
})();
