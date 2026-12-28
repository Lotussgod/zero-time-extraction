/* js/item_icons.js — 全38件装备矢量图标(Canvas+SVG) + 5大流派标签 + 英雄/构筑智能推荐引擎 */
(function (G) {
  'use strict';

  var INK = '#0A0D12';

  var ARCHETYPES = {
    crit: { id: 'crit', name: '暴击攻速', short: '暴击', color: '#ffd166', bg: 'rgba(255,209,102,0.16)', tip: '叠暴击率与射速，单体与持续输出极强' },
    proc: { id: 'proc', name: '特效链爆', short: '特效', color: '#4dff88', bg: 'rgba(77,255,136,0.15)', tip: '电弧/导弹/爆炸连锁清怪，群战最爽' },
    tank: { id: 'tank', name: '护盾生存', short: '生存', color: '#4ce8ff', bg: 'rgba(76,232,255,0.15)', tip: '护盾/回复/相位无敌，稳健通关与撤离' },
    dim:  { id: 'dim',  name: '维度游走', short: '维度', color: '#c46bff', bg: 'rgba(196,107,255,0.16)', tip: '强化切维爆发、2D高地增伤与冻结控场' },
    risk: { id: 'risk', name: '高危爆发', short: '爆发', color: '#ff5a6e', bg: 'rgba(255,90,110,0.16)', tip: '高伤/黑闪/斩杀/赏金滚雪球，刀尖爆发' },
    loot: { id: 'loot', name: '变卖财宝', short: '变卖', color: '#ffae34', bg: 'rgba(255,174,52,0.16)', tip: '纯变现高价物资，装包带出换现金' }
  };

  var HERO_ARCH = {
    rifleman: { primary: 'crit', secondary: 'proc', label: '枪兵 · 推荐【暴击攻速 / 特效链爆】' },
    commando: { primary: 'tank', secondary: 'proc', label: '敢死队 · 推荐【护盾生存 / 特效链爆】' },
    archer:   { primary: 'crit', secondary: 'dim',  label: '弓箭手 · 推荐【暴击攻速 / 维度游走】' },
    sentry:   { primary: 'dim',  secondary: 'risk', label: '哨兵 · 推荐【维度游走 / 高危爆发】' }
  };

  // 全 38 件装备：流派 + 极简核心词 + 专属 SVG/Canvas 矢量图形
  var META = {
    // 白装 (11)
    fastmag:        { arch: 'crit', brief: '攻速 +20%',        glyph: 'syringe' },
    glasses:        { arch: 'crit', brief: '暴击率 +12%',      glyph: 'glasses' },
    pierce:         { arch: 'risk', brief: '伤+20% 穿透+1',    glyph: 'bullet' },
    crowbar:        { arch: 'risk', brief: '满血先手 +45%伤',  glyph: 'crowbar' },
    fang:           { arch: 'tank', brief: '击杀回血 +4',      glyph: 'fang' },
    overclock_mag:  { arch: 'crit', brief: '攻速+15% 移动射击', glyph: 'mag' },
    ceramic_plate:  { arch: 'tank', brief: '护盾+15 快回盾',   glyph: 'shield' },
    adrenaline_shot:{ arch: 'tank', brief: '残血增速+攻速',    glyph: 'bolt' },
    shrapnel_core:  { arch: 'proc', brief: '每4发破片溅射',    glyph: 'grenade' },
    flash_lens:     { arch: 'dim',  brief: '暴击致盲减速',     glyph: 'prism' },
    smoke_vial:     { arch: 'tank', brief: '冲刺烟幕减弹伤',   glyph: 'vial' },
    // 绿装 (10)
    wisp:           { arch: 'proc', brief: '击杀火焰爆炸',     glyph: 'flame' },
    scythe:         { arch: 'crit', brief: '暴击+12% 暴击吸血', glyph: 'scythe' },
    multi:          { arch: 'proc', brief: '弹道+1 冲刺减CD',  glyph: 'cell' },
    prism:          { arch: 'proc', brief: '子弹弹射+2 攻速',  glyph: 'guitar' },
    homing:         { arch: 'dim',  brief: '微追踪 + 命中减速', glyph: 'ringband' },
    cryo_core:      { arch: 'dim',  brief: '18%冻结 + 冰伤增', glyph: 'snow' },
    holo_projector: { arch: 'tank', brief: '冲刺留嘲讽炸弹',   glyph: 'holo' },
    phase_mantle:   { arch: 'tank', brief: '受击0.65s相位无敌', glyph: 'cloak' },
    auto_turret:    { arch: 'proc', brief: '自动发射追踪微弹', glyph: 'turret' },
    dim_stabilizer: { arch: 'dim',  brief: '切维减CD 破势延长', glyph: 'anchor' },
    // 红装 (7)
    chain:          { arch: 'proc', brief: '攻速+30% 4连电弧', glyph: 'tesla' },
    blast:          { arch: 'proc', brief: '伤+35% 命中爆炸波', glyph: 'cannon' },
    missile:        { arch: 'proc', brief: '每2射齐发3追踪弹', glyph: 'missile' },
    chrono_bell:    { arch: 'dim',  brief: '暴击展开时空减速场', glyph: 'bell' },
    midas_chalice:  { arch: 'risk', brief: '杀怪得钱 越富越强', glyph: 'chalice' },
    crimson_edict:  { arch: 'risk', brief: '黑闪增伤 1D反击×1.6', glyph: 'sword' },
    singularity_orb:{ arch: 'dim',  brief: '击杀聚怪黑洞灼烧', glyph: 'blackhole' },
    // 变卖物 (3)
    battery:        { arch: 'loot', brief: '变卖 ¥1,000',      glyph: 'battery' },
    hdd:            { arch: 'loot', brief: '变卖 ¥5,000',      glyph: 'hdd' },
    qcore:          { arch: 'loot', brief: '天价变卖 ¥25,000', glyph: 'qcore' },
    // 紫首饰 (7)
    bag:            { arch: 'tank', brief: '负重+4 生命+25',   glyph: 'lotus' },
    ring:           { arch: 'dim',  brief: '负重+3 击杀黑洞',  glyph: 'ring' },
    pendant:        { arch: 'tank', brief: '移速+18% 移动回血', glyph: 'mushroom' },
    reaper:         { arch: 'risk', brief: '伤+25% 5%秒杀小怪', glyph: 'eye' },
    shrimp:         { arch: 'proc', brief: '盾+30 持盾发追踪弹', glyph: 'shrimp' },
    blood_pact:     { arch: 'risk', brief: '全伤+30% 暴击吸血', glyph: 'bloodcup' },
    eclipse_cloak:  { arch: 'dim',  brief: '2D高地+20% 跳无敌', glyph: 'wings' }
  };

  var SVG_PATHS = {
    syringe:  '<path d="M18 4l2 2-3 3 2 2-9 9-4 1 1-4 9-9-2-2 4-2zm-9 8l3 3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
    glasses:  '<circle cx="8" cy="13" r="4" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="16" cy="13" r="4" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 13h0M4 12l2-4M20 12l-2-4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    bullet:   '<path d="M6 18l4-10 4-4 4 4-4 10z" fill="currentColor" opacity="0.25"/><path d="M7 18l3-9 2-5 2 5 3 9H7zM9 14h6" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
    crowbar:  '<path d="M6 19L16 9c1.5-1.5 3.5-1.5 4 0M16 9l-2-3" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>',
    fang:     '<path d="M7 5c1 7 3 12 5 14 2-2 4-7 5-14-3 2-7 2-10 0z" fill="currentColor" opacity="0.28" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
    mag:      '<path d="M8 5h8v8l-2 6H8l2-6z" fill="currentColor" opacity="0.22" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M10 9h4M10 12h4" stroke="currentColor" stroke-width="1.8"/>',
    shield:   '<path d="M12 4l7 3v5c0 4.5-3 7.2-7 8-4-.8-7-3.5-7-8V7l7-3z" fill="currentColor" opacity="0.22" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M12 8v8M9 11h6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
    bolt:     '<polygon points="13,3 6,13 11,13 10,21 18,11 13,11" fill="currentColor" opacity="0.3" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/>',
    grenade:  '<circle cx="12" cy="13" r="6" fill="currentColor" opacity="0.24" stroke="currentColor" stroke-width="2"/><path d="M10 7V5h4v2M14 5l3-1M9 13h6M12 10v6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
    prism:    '<polygon points="12,4 20,18 4,18" fill="currentColor" opacity="0.24" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M12 8l3 7H9z" fill="currentColor"/>',
    vial:     '<path d="M10 4h4v3l4 7a4 4 0 0 1-3.5 6h-5A4 4 0 0 1 6 14l4-7V4z" fill="currentColor" opacity="0.22" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M8 15h8" stroke="currentColor" stroke-width="1.8"/>',
    flame:    '<path d="M12 3c2 4 6 6 6 11a6 6 0 1 1-12 0c0-3 2-5 3-7 0 2 1 3 2 3-1-3 0-5 1-7z" fill="currentColor" opacity="0.3" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
    scythe:   '<path d="M7 20L15 6M9 7c5-2 9 0 10 4-3-1-6-1-8 1" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
    cell:     '<rect x="6" y="7" width="12" height="12" rx="2" fill="currentColor" opacity="0.22" stroke="currentColor" stroke-width="2"/><path d="M9 5h2v2H9zM13 5h2v2h-2zM12 10l-2 3h4l-2 3" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
    guitar:   '<circle cx="9" cy="15" r="4.5" fill="currentColor" opacity="0.24" stroke="currentColor" stroke-width="2"/><path d="M12 12l6-6M16 5l3 3" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
    ringband: '<circle cx="12" cy="12" r="7" fill="none" stroke="currentColor" stroke-width="2.2"/><circle cx="12" cy="12" r="2.2" fill="currentColor"/><path d="M12 5v2M19 12h-2M12 19v-2M5 12h2" stroke="currentColor" stroke-width="1.8"/>',
    snow:     '<path d="M12 4v16M4 12h16M6.5 6.5l11 11M17.5 6.5l-11 11" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    holo:     '<circle cx="12" cy="8" r="3" fill="currentColor" opacity="0.35" stroke="currentColor" stroke-width="1.8"/><path d="M7 18c1-4 3-5 5-5s4 1 5 5M5 20h14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    cloak:    '<path d="M12 4l6 4 2 11-8-3-8 3 2-11 6-4z" fill="currentColor" opacity="0.24" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
    turret:   '<rect x="6" y="13" width="12" height="5" rx="1" fill="currentColor" opacity="0.26" stroke="currentColor" stroke-width="2"/><path d="M12 13V8M12 8h7M9 18l-2 2M15 18l2 2" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    anchor:   '<circle cx="12" cy="6" r="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 8v11M8 11h8M6 15a6 6 0 0 0 12 0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    tesla:    '<path d="M12 19V9M8 19h8M7 9a5 5 0 0 1 10 0M5 6l2 2M19 6l-2 2M12 3v2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="8" r="2" fill="currentColor"/>',
    cannon:   '<circle cx="12" cy="12" r="5" fill="currentColor" opacity="0.3" stroke="currentColor" stroke-width="2"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.2 2.2M16.2 16.2l2.2 2.2M18.4 5.6l-2.2 2.2M7.8 16.2l-2.2 2.2" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    missile:  '<path d="M18 6l-3 7-4 4-4-4 4-4 7-3z" fill="currentColor" opacity="0.28" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M7 17l-2 2M10 19l-1 1M5 14l-1 1" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    bell:     '<path d="M12 4a5 5 0 0 1 5 5v4l2 3H5l2-3V9a5 5 0 0 1 5-5z" fill="currentColor" opacity="0.25" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M10 18a2 2 0 0 0 4 0" stroke="currentColor" stroke-width="2"/>',
    chalice:  '<path d="M7 5h10v4a5 5 0 0 1-10 0V5zM12 14v5M8 19h8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
    sword:    '<path d="M18 4l2 2-10 10-3 1 1-3L18 4zM7 13l4 4M5 19l2-2" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>',
    blackhole:'<circle cx="12" cy="12" r="3.5" fill="currentColor"/><ellipse cx="12" cy="12" rx="8.5" ry="3.5" transform="rotate(-24 12 12)" fill="none" stroke="currentColor" stroke-width="2"/>',
    battery:  '<rect x="5" y="7" width="12" height="10" rx="1.5" fill="currentColor" opacity="0.24" stroke="currentColor" stroke-width="2"/><path d="M17 10h2v4h-2M9 10v4M13 10v4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    hdd:      '<rect x="5" y="5" width="14" height="14" rx="2" fill="currentColor" opacity="0.2" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="11" r="3" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M8 16h8" stroke="currentColor" stroke-width="2"/>',
    qcore:    '<polygon points="12,3 20,8 20,16 12,21 4,16 4,8" fill="currentColor" opacity="0.25" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><circle cx="12" cy="12" r="3" fill="currentColor"/>',
    lotus:    '<path d="M12 5c2.5 3.5 2.5 8 0 12-2.5-4-2.5-8.5 0-12zM6 9c3.5 1 5.5 4 6 8-4-1-6.5-4-6-8zM18 9c-3.5 1-5.5 4-6 8 4-1 6.5-4 6-8z" fill="currentColor" opacity="0.24" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>',
    ring:     '<circle cx="12" cy="13" r="6" fill="none" stroke="currentColor" stroke-width="2.2"/><polygon points="12,4 15,7 12,10 9,7" fill="currentColor"/>',
    mushroom: '<path d="M5 13a7 7 0 0 1 14 0H5z" fill="currentColor" opacity="0.28" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M10 13v6h4v-6" fill="none" stroke="currentColor" stroke-width="2"/>',
    eye:      '<path d="M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6z" fill="currentColor" opacity="0.2" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="2.8" fill="currentColor"/>',
    shrimp:   '<path d="M16 7c-5 0-9 3-9 7 0 3 2 5 5 5 2 0 4-1 5-3M16 7l3-2M16 7l2 3" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
    bloodcup: '<path d="M7 5h10v5a5 5 0 0 1-10 0V5zM12 15v4M9 19h6" fill="currentColor" opacity="0.25" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    wings:    '<path d="M12 14L4 7l2 7 6 4 6-4 2-7-8 7z" fill="currentColor" opacity="0.26" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>'
  };

  function getMeta(id) {
    return META[id] || { arch: 'proc', brief: '战术模组', glyph: 'qcore' };
  }

  function getArchetype(archId) {
    return ARCHETYPES[archId] || ARCHETYPES.proc;
  }

  function getItemArch(item) {
    var m = getMeta(item && (item.id || item.templateId));
    return getArchetype(m.arch);
  }

  function getItemBrief(item) {
    var m = getMeta(item && (item.id || item.templateId));
    return m.brief;
  }

  function getHeroArch(heroId) {
    return HERO_ARCH[heroId || 'rifleman'] || HERO_ARCH.rifleman;
  }

  // 计算玩家当前构筑主导流派与统计
  function getBuildSummary(player, inv) {
    var heroId = (player && player.heroId) || (G.Stash && G.Stash.getSelectedHero && G.Stash.getSelectedHero()) || 'rifleman';
    var hInfo = getHeroArch(heroId);
    var counts = { crit: 0, proc: 0, tank: 0, dim: 0, risk: 0 };
    var list = (inv && inv.combatMods) || [];
    var i, it, m, st;
    for (i = 0; i < list.length; i++) {
      it = list[i];
      if (!it) continue;
      m = getMeta(it.id);
      if (counts[m.arch] !== undefined) {
        st = Math.max(1, Math.floor(it.stacks || 1));
        counts[m.arch] += (it.tier === 'red' ? 3 : (it.tier === 'green' ? 2 : 1)) + Math.min(2, st - 1);
      }
    }
    var trs = (inv && inv.trinkets) || [];
    for (i = 0; i < trs.length; i++) {
      it = trs[i];
      if (!it) continue;
      m = getMeta(it.id);
      if (counts[m.arch] !== undefined) counts[m.arch] += 2;
    }
    var domArch = hInfo.primary;
    var bestScore = 0;
    var keys = ['crit', 'proc', 'tank', 'dim', 'risk'];
    for (i = 0; i < keys.length; i++) {
      if (counts[keys[i]] > bestScore) {
        bestScore = counts[keys[i]];
        domArch = keys[i];
      }
    }
    return {
      heroId: heroId,
      heroLabel: hInfo.label,
      primary: hInfo.primary,
      secondary: hInfo.secondary,
      dominant: domArch,
      dominantName: getArchetype(domArch).name,
      counts: counts,
      hasBuild: bestScore > 0
    };
  }

  // 智能拾取/配装推荐标签（一眼看懂该不该优先捡！）
  function getRecommendation(item, player, inv) {
    if (!item) return { tag: '', reason: '', priority: 0, color: '#8ea3be', freeStack: false };
    var curInv = inv || (G.game && G.game.inventory);
    if (item.category === 'mod' && curInv && curInv.combatMods) {
      for (var i = 0; i < curInv.combatMods.length; i++) {
        if (curInv.combatMods[i] && curInv.combatMods[i].id === item.id) {
          return {
            tag: '⚡ 免费叠层',
            reason: '已有同类 · 靠近自动叠层不占格',
            priority: 4,
            color: '#4dff88',
            freeStack: true
          };
        }
      }
    }
    if (item.category === 'valuable') {
      return {
        tag: '💰 变卖 ¥' + (item.value || 0),
        reason: '高价值纯变现',
        priority: 1,
        color: '#ffae34',
        freeStack: false
      };
    }
    var m = getMeta(item.id);
    var arch = getArchetype(m.arch);
    var sum = getBuildSummary(player || (G.game && G.game.player), curInv);
    if (item.tier === 'red') {
      return {
        tag: '★ 红装核心',
        reason: arch.name + '质变引擎',
        priority: 3,
        color: '#ff5a6e',
        freeStack: false
      };
    }
    if (m.arch === sum.dominant || m.arch === sum.primary || m.arch === sum.secondary) {
      return {
        tag: '★ 推荐优先',
        reason: '契合【' + arch.name + '】流派',
        priority: 2,
        color: '#ffd166',
        freeStack: false
      };
    }
    return {
      tag: arch.short,
      reason: arch.name,
      priority: 0,
      color: arch.color,
      freeStack: false
    };
  }

  // 创建 DOM 图形徽标元素（供背包/大厅/图鉴/三选一核心使用）
  function createIconEl(itemOrId, tierOverride, size) {
    var id = (typeof itemOrId === 'string') ? itemOrId : (itemOrId && itemOrId.id) || 'fastmag';
    var def = G.ItemDefs && G.ItemDefs.DEFS && G.ItemDefs.DEFS[id];
    var tier = tierOverride || (itemOrId && itemOrId.tier) || (def && def.tier) || 'white';
    var tierCol = (G.ItemDefs && G.ItemDefs.TIER && G.ItemDefs.TIER[tier]) ? G.ItemDefs.TIER[tier].color : '#f2f6ff';
    var m = getMeta(id);
    var arch = getArchetype(m.arch);
    var px = size || 34;

    var wrap = document.createElement('span');
    wrap.className = 'item-icon-box tier-icon-' + tier;
    wrap.style.width = px + 'px';
    wrap.style.height = px + 'px';
    wrap.style.color = tierCol;
    wrap.style.borderColor = tierCol;
    wrap.title = arch.name + ' · ' + m.brief;

    var pathStr = SVG_PATHS[m.glyph] || SVG_PATHS.qcore;
    wrap.innerHTML = '<svg viewBox="0 0 24 24" width="' + Math.round(px * 0.72) + '" height="' + Math.round(px * 0.72) + '" aria-hidden="true">' + pathStr + '</svg>'
      + '<i class="item-icon-arch-dot" style="background:' + arch.color + '"></i>';
    return wrap;
  }

  // 地面 Canvas 专属图形绘制（纯几何硬墨、零 shadowBlur、.save()/.restore() 严格成对）
  function drawGroundIcon(ctx, item, x, y, tierColor, isFreeStack, isRecommended) {
    var m = getMeta(item && item.id);
    var arch = getArchetype(m.arch);
    var col = tierColor || '#f2f6ff';
    var g = m.glyph;
    var isVal = item && item.category === 'valuable';
    var isTr = item && item.category === 'trinket';

    ctx.save();
    ctx.translate(x, y);

    // 推荐或可免费叠层外圈提示光环
    if (isFreeStack) {
      ctx.strokeStyle = '#4dff88';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, 0, 15.5, 0, Math.PI * 2);
      ctx.stroke();
    } else if (isRecommended) {
      ctx.strokeStyle = '#ffd166';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(0, 0, 14.8, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 硬墨暗底徽章框（按类别区分外形：模组=圆角方徽，变卖=菱角钱箱，首饰=双环圆徽）
    ctx.fillStyle = '#111827';
    ctx.strokeStyle = col;
    ctx.lineWidth = (item && item.tier === 'red') ? 2.4 : 1.9;
    if (isTr) {
      ctx.beginPath();
      ctx.arc(0, 0, 11.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (isVal) {
      ctx.beginPath();
      ctx.moveTo(0, -12); ctx.lineTo(12, 0); ctx.lineTo(0, 12); ctx.lineTo(-12, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.moveTo(-9, -11); ctx.lineTo(9, -11); ctx.lineTo(11, -9);
      ctx.lineTo(11, 9); ctx.lineTo(9, 11); ctx.lineTo(-9, 11);
      ctx.lineTo(-11, 9); ctx.lineTo(-11, -9);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // 内部专属高对比矢量图符
    ctx.strokeStyle = col;
    ctx.fillStyle = col;
    ctx.lineWidth = 1.7;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (g === 'syringe' || g === 'sword' || g === 'crowbar') {
      ctx.beginPath(); ctx.moveTo(-5, 5); ctx.lineTo(5, -5); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(2, -5); ctx.lineTo(5, -5); ctx.lineTo(5, -2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-2, 0); ctx.lineTo(0, 2); ctx.stroke();
    } else if (g === 'glasses') {
      ctx.beginPath(); ctx.arc(-3.5, 1, 2.7, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.arc(3.5, 1, 2.7, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-0.8, 1); ctx.lineTo(0.8, 1); ctx.stroke();
    } else if (g === 'bullet' || g === 'missile') {
      ctx.beginPath(); ctx.moveTo(0, -6.5); ctx.lineTo(3.5, -1); ctx.lineTo(3.5, 5.5); ctx.lineTo(-3.5, 5.5); ctx.lineTo(-3.5, -1); ctx.closePath(); ctx.stroke();
      ctx.fillRect(-2, 1, 4, 2.5);
    } else if (g === 'shield' || g === 'cloak') {
      ctx.beginPath(); ctx.moveTo(0, -6.5); ctx.lineTo(5.5, -3.5); ctx.lineTo(4.5, 2.5); ctx.lineTo(0, 6.5); ctx.lineTo(-4.5, 2.5); ctx.lineTo(-5.5, -3.5); ctx.closePath(); ctx.stroke();
    } else if (g === 'bolt' || g === 'tesla' || g === 'cell') {
      ctx.beginPath(); ctx.moveTo(1.5, -6.5); ctx.lineTo(-3.5, 0.5); ctx.lineTo(0.5, 0.5); ctx.lineTo(-1.5, 6.5); ctx.lineTo(3.5, -0.5); ctx.lineTo(-0.5, -0.5); ctx.closePath(); ctx.fill();
    } else if (g === 'flame' || g === 'fang') {
      ctx.beginPath(); ctx.moveTo(0, -6.5); ctx.lineTo(4.5, 1.5); ctx.lineTo(0, 6); ctx.lineTo(-4.5, 1.5); ctx.closePath(); ctx.fill();
    } else if (g === 'snow' || g === 'cannon') {
      ctx.beginPath();
      ctx.moveTo(0, -6); ctx.lineTo(0, 6);
      ctx.moveTo(-6, 0); ctx.lineTo(6, 0);
      ctx.moveTo(-4, -4); ctx.lineTo(4, 4);
      ctx.moveTo(4, -4); ctx.lineTo(-4, 4);
      ctx.stroke();
    } else if (g === 'blackhole' || g === 'ring' || g === 'ringband' || g === 'eye') {
      ctx.beginPath(); ctx.arc(0, 0, 5.5, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 0, 2.2, 0, Math.PI * 2); ctx.fill();
    } else if (g === 'chalice' || g === 'bloodcup' || g === 'bell') {
      ctx.beginPath(); ctx.moveTo(-4.5, -5); ctx.lineTo(4.5, -5); ctx.lineTo(3, 1); ctx.lineTo(-3, 1); ctx.closePath(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, 1); ctx.lineTo(0, 5.5); ctx.moveTo(-3.5, 5.5); ctx.lineTo(3.5, 5.5); ctx.stroke();
    } else if (g === 'wings' || g === 'lotus') {
      ctx.beginPath(); ctx.moveTo(0, 3); ctx.lineTo(-6, -4); ctx.lineTo(-2, 0); ctx.lineTo(0, -5); ctx.lineTo(2, 0); ctx.lineTo(6, -4); ctx.closePath(); ctx.stroke();
    } else if (g === 'battery' || g === 'hdd' || g === 'mag' || g === 'turret') {
      ctx.strokeRect(-4.5, -4, 9, 8);
      ctx.fillRect(-2, -1.5, 4, 3);
    } else if (g === 'prism' || g === 'scythe' || g === 'anchor') {
      ctx.beginPath(); ctx.moveTo(0, -6); ctx.lineTo(5.5, 4.5); ctx.lineTo(-5.5, 4.5); ctx.closePath(); ctx.stroke();
    } else {
      ctx.beginPath(); ctx.arc(0, 0, 4.5, 0, Math.PI * 2); ctx.stroke();
      ctx.fillRect(-1.5, -1.5, 3, 3);
    }

    // 右上角流派色标圆点
    ctx.fillStyle = arch.color;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(8.5, -8.5, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.restore();
  }

  G.ItemIcons = {
    ARCHETYPES: ARCHETYPES,
    META: META,
    getMeta: getMeta,
    getArchetype: getArchetype,
    getItemArch: getItemArch,
    getItemBrief: getItemBrief,
    getHeroArch: getHeroArch,
    getBuildSummary: getBuildSummary,
    getRecommendation: getRecommendation,
    createIconEl: createIconEl,
    drawGroundIcon: drawGroundIcon
  };
})(window.G || (window.G = {}));
