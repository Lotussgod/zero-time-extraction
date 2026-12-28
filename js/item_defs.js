(function () {
  'use strict';
  var G = (window.G = window.G || {});

  // 纯静态物品数据表（由 items.js 拆出，items.js 通过别名引用并在 G.Items 上原名透传）
  G.ItemDefs = {
    TIER: {
      white: { name: '白', color: '#f2f6ff' },
      green: { name: '绿', color: '#4dff88' },
      red: { name: '红', color: '#ff4d5e' },
      purple: { name: '紫', color: '#c46bff' }
    },

    CATEGORY_NAME: {
      mod: '模组',
      valuable: '变卖物',
      trinket: '首饰'
    },

    MOD_TIER_RANK: { red: 3, green: 2, white: 1 },
    PICKUP_TIER_RANK: { red: 4, purple: 3, green: 2, white: 1 },

    // ==================== 物品定义：雨中冒险 2 致敬图鉴（11 白 + 10 绿 + 7 红 + 7 紫虚空 + 3 纯变卖物 = 38 件） ====================
    DEFS: {
      // 白色战斗模组（5 原版 + 6 M17 新增 = 11）
      fastmag: { name: '士兵的注射器', tier: 'white', category: 'mod', weight: 1, value: 800, desc: '攻速 +20%' },
      glasses: { name: '透镜制造者的眼镜', tier: 'white', category: 'mod', weight: 1, value: 800, desc: '暴击率 +12%（暴击造成 200% 伤害）' },
      pierce: { name: '穿甲弹', tier: 'white', category: 'mod', weight: 1, value: 800, desc: '伤害 +20%，穿透 +1，对精英/掠夺者额外 +20% 伤害' },
      crowbar: { name: '撬棍', tier: 'white', category: 'mod', weight: 1, value: 800, desc: '对生命 ≥85% 的敌人额外造成 +45% 先手伤害' },
      fang: { name: '怪物牙齿', tier: 'white', category: 'mod', weight: 1, value: 800, desc: '击杀敌人回复 4 点生命' },
      overclock_mag: { name: '过载弹匣', tier: 'white', category: 'mod', weight: 1, value: 800, desc: '攻速 +15%，连续开火免移动减速' },
      ceramic_plate: { name: '陶瓷插板', tier: 'white', category: 'mod', weight: 1, value: 800, desc: '护盾上限 +15，受击护盾回复延迟 -12%' },
      adrenaline_shot: { name: '肾上腺素', tier: 'white', category: 'mod', weight: 1, value: 800, desc: '生命低于 50% 时移速 +18%、攻速 +22%' },
      shrapnel_core: { name: '破片核心', tier: 'white', category: 'mod', weight: 1, value: 800, desc: '每第 4 发命中触发 95px 破片溅射（+55% 伤）' },
      flash_lens: { name: '震撼棱镜', tier: 'white', category: 'mod', weight: 1, value: 800, desc: '暴击命中附加 0.65s 致盲减速（-35% 移速）' },
      smoke_vial: { name: '战术烟瓶', tier: 'white', category: 'mod', weight: 1, value: 800, desc: '冲刺/翻滚原地留 2.6s 烟幕，在其中受弹幕伤 -35%' },

      // 绿色战斗模组（5 原版 + 5 M17 新增 = 10）
      wisp: { name: '鬼火', tier: 'green', category: 'mod', weight: 3, value: 3500, desc: '击杀触发火焰爆炸，对周围造成 140% 伤害' },
      scythe: { name: '收割者的镰刀', tier: 'green', category: 'mod', weight: 3, value: 3500, desc: '暴击率 +12%，暴击命中回复 5 点生命' },
      multi: { name: '燃料电池', tier: 'green', category: 'mod', weight: 3, value: 3500, desc: '弹道 +1，冲刺冷却 -12%' },
      prism: { name: '尤克里里', tier: 'green', category: 'mod', weight: 3, value: 3500, desc: '子弹弹射 +2，攻速 +10%' },
      homing: { name: '时空手环', tier: 'green', category: 'mod', weight: 3, value: 3500, desc: '子弹微追踪，命中减速敌人 35%（2秒），攻速 +10%' },
      cryo_core: { name: '寒冰晶核', tier: 'green', category: 'mod', weight: 3, value: 3500, desc: '命中 18% 冻结目标 1.4s，对冻结目标伤害 +25%' },
      holo_projector: { name: '全息诱饵器', tier: 'green', category: 'mod', weight: 3, value: 3500, desc: '冲刺/翻滚生成 3.5s 全息替身嘲讽并自爆（130% 伤）' },
      phase_mantle: { name: '相位斗篷', tier: 'green', category: 'mod', weight: 3, value: 3500, desc: '受击后触发 0.65s 相位无敌与 +25% 移速（5s CD）' },
      auto_turret: { name: '微型哨戒炮', tier: 'green', category: 'mod', weight: 3, value: 3500, desc: '每 2.2s 自动向最近敌人发射 2 枚 75% 伤追踪微弹' },
      dim_stabilizer: { name: '维度稳定锚', tier: 'green', category: 'mod', weight: 3, value: 3500, desc: '切维冷却 -20%，跨维破势 +1.5s，维度克制 +15%' },

      // 红装 BD 发动机（3 原版 + 4 M17 新增 = 7，全支持 ★2/★3 红晶共鸣升阶）
      chain: { name: '不稳定特斯拉线圈', tier: 'red', category: 'mod', weight: 9, value: 18000, desc: '攻速 +30%，命中向周围 4 敌弹射 90% 伤害高压电弧' },
      blast: { name: '辉煌巨兽', tier: 'red', category: 'mod', weight: 9, value: 18000, desc: '伤害 +35%，每次命中引爆 55% 伤害爆裂冲击波' },
      missile: { name: '袖珍洲际导弹', tier: 'red', category: 'mod', weight: 9, value: 18000, desc: '攻速 +20%，每射 2 次齐射 3 枚 100% 伤害追踪导弹' },
      chrono_bell: { name: '时空缓滞钟', tier: 'red', category: 'mod', weight: 9, value: 18000, desc: '攻速 +15%，暴击/黑闪释放 210px 时空力场（敌怪/弹减速至 0.45x）' },
      midas_chalice: { name: '炼金点金圣杯', tier: 'red', category: 'mod', weight: 9, value: 18000, desc: '击杀额外获 ¥120，每持 ¥5,000 全伤害 +5%（上限 +45%）' },
      crimson_edict: { name: '猩红审判令', tier: 'red', category: 'mod', weight: 9, value: 18000, desc: '黑闪概率 +8%，黑闪倍伤 +0.45x，1D 擦身反击伤 ×1.6' },
      singularity_orb: { name: '微型奇点核', tier: 'red', category: 'mod', weight: 9, value: 18000, desc: '伤害 +20%，每击杀 3 敌生成 2.4s 奇点黑洞聚怪并持续灼伤' },

      // 纯变卖物（3）
      battery: { name: '军用电池', tier: 'white', category: 'valuable', weight: 1, value: 1000, desc: '军用高能电池，纯变卖物资' },
      hdd: { name: '加密硬盘', tier: 'green', category: 'valuable', weight: 3, value: 5000, desc: '战区加密情报硬盘，纯变卖物资' },
      qcore: { name: '量子核心', tier: 'red', category: 'valuable', weight: 9, value: 25000, desc: '稀缺尖端量子核心，天价变卖物资' },

      // 紫色虚空首饰（5 原版 + 2 M17 新增 = 7）
      bag: { name: '深渊绽放', tier: 'purple', category: 'trinket', weight: 0, value: 0, capBonus: 4, desc: '负重上限 +4，生命上限 +25，移速 -12%' },
      ring: { name: '奇点指环', tier: 'purple', category: 'trinket', weight: 0, value: 0, capBonus: 3, desc: '负重上限 +3，击杀引发虚空奇点聚怪坍缩（45% 伤），受伤 +15%' },
      pendant: { name: '啜泣真菌', tier: 'purple', category: 'trinket', weight: 0, value: 0, capBonus: 0, desc: '移速 +18%，攻速 +12%，移动期间每秒回复 2.5 生命' },
      reaper: { name: '失落先知透镜', tier: 'purple', category: 'trinket', weight: 0, value: 0, capBonus: 0, desc: '伤害 +25%，命中普通怪 5% 概率虚空斩杀，冲刺冷却 +15%' },
      shrimp: { name: '等离子虾', tier: 'purple', category: 'trinket', weight: 0, value: 0, capBonus: 0, shieldBonus: 30, desc: '护盾上限 +30；持盾时命中发射 1 枚 35% 伤害虚空追踪弹' },
      blood_pact: { name: '血契圣杯', tier: 'purple', category: 'trinket', weight: 0, value: 0, capBonus: 0, desc: '全伤害 +30%，暴击额外吸血 +4 HP，但最大生命 -15%' },
      eclipse_cloak: { name: '日蚀残翼', tier: 'purple', category: 'trinket', weight: 0, value: 0, capBonus: 0, desc: '2D 高地伤害再 +20%，二段跳附 0.35s 无敌，但受接触伤 +15%' }
    },

    // ==================== 品质环绕光圈色板（M3 AI 掠夺者可直接复用） ====================
    AURA: [
      { key: 'white', color: '#f2f6ff', rgb: '242, 246, 255' },
      { key: 'green', color: '#4dff88', rgb: '77, 255, 136' },
      { key: 'red', color: '#ff4d5e', rgb: '255, 77, 94' }
    ]
  };
})();
