/* 局内动态 BGM 引擎（三轨无缝切换）：
 *  1) synth  ：《贝多芬病毒》88小节精校扒谱版（逐小节严格核对用户 11 页钢琴谱：
 *              [Bars 0-7]   PDF P1 Bars 1-8   A小调 3+3+2 标志性低音独奏与双八度强断奏 (180 BPM)
 *              [Bars 8-11]  PDF P1 Bars 9-12  精确 E4-A3-A3-A3-A3-A3-[F-E-D#-E] / F4 / G4 / G#4
 *              [Bars 12-18] PDF P1-2 Bars 13-19 Am/Dm/G 重和弦 -> A4+A5 -> G#4+G#5 强击与 G#-A-B 起飞
 *              [Bars 19-34] PDF P2-3 Bars 20-35 fff 史诗主副歌双遍 (Am-E/G#-Am-C-G7-F-E-Am-B7-Dm-E7 + 8va 滑音)
 *              [Bars 35-46] PDF P3-5 Bars 36-48 经典主歌 C5-A4-G#4-A4 | B4-E4-C5-E4 + A5-E5-B5-E5-A5-E5-G#5-E5 跳跃十六分
 *              [Bars 47-54] PDF P5-6 Bars 52-63 三小节强断奏骤停 (E7/Am/Bb) + 半音攀升 + 爆发再现
 *              [Bars 55-78] PDF P6-8 Bars 64-85 转 C小调 185 BPM 悲怆主题 + 8va 疾走 + 175 BPM 交响巨浪 + 半音攀升
 *              [Bars 79-87] PDF P10-11 Bars 104-119 转 F小调史诗终章 + Fm 3+3+2 回归 + 三连重击瀑布华彩）
 *  2) piano  ：公有领域真琴录音（Wikimedia CC0 · 贝多芬《悲怆》第三乐章 Rondo: Allegro）
 *  3) custom ：玩家本地导入原曲 MP3/OGG/WAV（IndexedDB 持久化记住，下次打开自动播放）
 * 纯被动检测：仅读取 G.SFX.getCtx()，绝不新建 AudioContext / 不调用 resume()。 */
(function () {
  'use strict';
  var G = window.G = window.G || {};

  var TOTAL_BARS = 88, TOTAL_STEPS = TOTAL_BARS * 16;
  var LOOP_START_STEP = 8 * 16; // 首遍播完 88 小节后从第 9 小节(PDF Bar 9 标志性 E-A-A-F-E-D#-E Riff)无缝循环
  var MASTER_VOL = 0.34, DUCK_RATIO = 0.30, LOOKAHEAD = 0.24;
  var PIANO_DEFAULT_URL = 'assets/audio/pathetique_rondo.ogg';
  var MUTE_KEY = 'relic_bgm_muted';
  var VOL_KEY = 'relic_bgm_vol';
  var MODE_KEY = 'relic_bgm_mode_v2';
  var TOAST_ID = 'bgm-mute-toast';
  var IDB_NAME = 'RelicExtractionBGM_v1';
  var IDB_STORE = 'tracks';
  var IDB_KEY = 'custom';

  // 严格按 PDF 速度标记映射每小节 BPM（180 -> 185 -> 175 -> 185 -> 165 -> 150）
  function getBarBpm(bar) {
    if (bar < 55) return 180;
    if (bar < 67) return 185;
    if (bar < 75) return 175;
    if (bar < 79) return 185;
    if (bar < 84) return 165;
    return 152;
  }

  function getStepSec(bar) {
    return 60 / getBarBpm(bar) / 4;
  }

  // ==================== 88 小节《贝多芬病毒》精校总谱（逐小节核对 11 页 PDF） ====================
  // 右手记谱（每行严格 16 步）：单音 "81[:步数]"、和弦 "72+76+81+84[:步数]"、休止 "r[:步数]"
  // 后缀 "!v" 表示叠加电小提琴领奏，"!s" 表示强断奏（staccato）
  var RH_SCORE = [
    // --- [Bars 0-3 · PDF P1 Bars 1-4] 左手独奏 3+3+2 标志性低音前奏 (180 BPM) ---
    'r:16',
    'r:16',
    'r:16',
    'r:16',
    // --- [Bars 4-7 · PDF P1 Bars 5-8] 右手低音谱号高八度精准跟进 ---
    '45:2!s 45:2!s 45:2!s 45:2!s 45:2!s 45:2!s 45:2!s 45:2!s',
    '48:2!s 45:2!s 45:2!s 45:2!s 45:2!s 45:2!s 48:2!s 45:2!s',
    '50:2!s 45:2!s 45:2!s 45:2!s 45:2!s 45:2!s 50:2!s 45:2!s',
    '50:2!s 45:2!s 48:2!s 45:2!s 48:2!s 45:2!s 47:2!s 45:2!s',

    // --- [Bars 8-11 · PDF P1 Bars 9-12] 精确 E4/F4/G4 标志性切分 + F4-E4-D#4-E4 装饰音 ---
    '64:2!s 57:2!s 57:2!s 57:2!s 57:2!s 57:2!s 65 64 63 64',
    '65:2!s 57:2!s 57:2!s 57:2!s 57:2!s 57:2!s 65 64 63 64',
    '67:2!s 57:2!s 57:2!s 57:2!s 57:2!s 57:2!s 65 64 63 64',
    '65 64 63 64 67 65 64 65 68:2!s 57:2!s 57:2!s 57:2!s',

    // --- [Bars 12-15 · PDF P1 Bars 13-16] 完整 Am/Dm/G 高把位强和弦 -> A4+A5 八度渐强 ---
    '64+69+72+76:2!s 64+76:2!s 64+76:2!s 64+69+72+76:2!s 64+76:2!s 64+76:2!s 64+69+72+76:2!s 64+76:2!s',
    '65+69+74+77:2!s 64+76:2!s 64+76:2!s 62+65+69+74:2!s 64+76:2!s 64+76:2!s 65+77:2!s 64+76:2!s',
    '67+71+74+79:2!s 64+76:2!s 64+76:2!s 65+69+72+77:2!s 64+76:2!s 64+76:2!s 64+67+71+76:2!s 64+76:2!s',
    '69+81:2!s 69+81:2!s 69+81:2!s 69+81:2!s 69+81:2!s 69+81:2!s 69+81:2!s 69+81:2!s',

    // --- [Bars 16-18 · PDF P2 Bars 17-19] G#4+G#5 导音八度连续强击 -> G#-A-B 八度起飞 ---
    '68+80:2!s 68+80:2!s 68+80:2!s 68+80:2!s 68+80:2!s 68+80:2!s 68+80:2!s 68+80:2!s',
    '68+80:2!s 68+80:2!s 68+80:2!s 68+80:2!s 68+80:2!s 68+80:2!s 68+80:2!s 68+80:2!s',
    '68+80:2!s 68+80:2!s 68+80:2!s 68+80:2!s 68+80:2!s 68+80:2!s 69+81:2!s 71+83:2!s',

    // --- [Bars 19-26 · PDF P2 Bars 20-27] fff 史诗主副歌第一遍（精确 Am-E/G#-Am-C-G7-F-E-Am-B7-Dm-E7） ---
    // Bar 19 (PDF 20): C6(6) C6(2) | B5(6) B5(2)
    '72+76+81+84:6!v 72+84:2 71+76+80+83:6!v 71+83:2',
    // Bar 20 (PDF 21): A5(8) | A5-G#5-A5-B5-C6-B5-C6-D6
    '69+72+76+81:8!v 81 80 81 83 84 83 84 86',
    // Bar 21 (PDF 22): E6(4) E6(4) | E6-G5 闪烁跳跃
    '76+79+84+88:4!v 76+79+84+88:4!v 88 79 88 79 88 79 88 79',
    // Bar 22 (PDF 23): G7 瀑布下行再攀升
    '89 86 83 79 77 74 71 74 79 83 86 89 88 79 89 79',
    // Bar 23 (PDF 24, 8va): F 大调 C6(4) C6(4) | E 大调 B5(4) B5(2) C6(2)
    '77+81+84:4!v 77+81+84:4!v 76+80+83:4!v 76+83:2 77+84:2',
    // Bar 24 (PDF 25): Am E6(4) E6(4) | B7/D# 急升音阶 F#4-G#4-A4-B4-C#5-D#5-E5-F#5
    '76+81+84+88:4!v 76+81+84+88:4!v 78 80 81 83 85 87 88 90',
    // Bar 25 (PDF 26): Dm F5/Dm6(6) E5(2) | E7 E5(6) E5(2)
    '74+77+81+86:6!v 76+88:2 76+80+83+88:6!v 76+88:2',
    // Bar 26 (PDF 27): Am 上行转位强和弦 -> E7 冲入高八度
    '64+69+72:2 69+72+76:2 72+76+81:2 69+72+76:2 68+71+76:2 68+71+76:2 76+88:2 83+95:2',

    // --- [Bars 27-34 · PDF P3 Bars 28-35] 史诗主副歌第二遍（8va 炫技跑动 + 35小节瀑布滑音） ---
    // Bar 27 (PDF 28)
    '72+76+81+84:4!v 76 81 84 88 71+76+80+83:4!v 76 80 83 88',
    // Bar 28 (PDF 29)
    '69+72+76+81:8!v 81 80 81 83 84 83 84 86',
    // Bar 29 (PDF 30)
    '79+84+88+91:4!v 79+84+88+91:4!v 91 84 91 84 91 84 91 84',
    // Bar 30 (PDF 31)
    '89 86 83 79 77 74 71 74 79 83 86 89 91 88 86 84',
    // Bar 31 (PDF 32): F -> E7 8va
    '77+81+84+89:4!v 89:2 88:2 76+80+83+88:4!v 83:2 88:2',
    // Bar 32 (PDF 33): Am -> B7/D# 8va
    '76+81+84+88:4!v 88:2 86:2 75+78+81+87:4!v 81:2 88:2',
    // Bar 33 (PDF 34): Dm -> E7 炫技下行
    '74+77+81+86:4!v 89 88 86 84 76+80+83+88:4!v 88 86 83 80',
    // Bar 34 (PDF 35): Am 重击 + 两个八度戏剧性急坠滑音落入 Bar 36 主歌！
    '69+72+76+81:4!v 93 91 89 88 86 84 83 81 79 77 76 74',

    // --- [Bars 35-42 · PDF P3-4 Bars 36-44] 经典贝多芬病毒 A小调主歌（精校 C5 起音！） ---
    // Bar 35 (PDF 36): C5-A4-G#4-A4 | B4-E4-C5-E4
    '64+69+72:2!v 69:2 68:2 69:2 71:2 64:2 72:2 64:2',
    // Bar 36 (PDF 37): C5-B4-A4-B4 | A4-G4-F4-E4-F4-E4-A4-G4
    '64+69+72:2!v 71:2 69:2 71:2 69 67 65 64 65 64 69 67',
    // Bar 37 (PDF 38): C5-A4-G#4-A4 | B4-A4-E5-D5-C5-B4
    '64+69+72:2!v 69:2 68:2 69:2 71:2 69:2 76 74 72 71',
    // Bar 38 (PDF 39): C5-D5-C5-B4 | C5-A4-E4-A4-C5-A4-E5-C5
    '64+69+72:2!v 74:2 72:2 71:2 72 69 64 69 72 69 76 72',
    // Bar 39 (PDF 40): Dm 推进 D5 -> A5-G5
    '65+69+74:3!v 69 74:2 76 77 69+74+81:6!v 79:2',
    // Bar 40 (PDF 41): F5-E5-D5-C#5 -> D5-C5-D5
    '65+69+77:2!v 76:2 74:2 73:2 65+69+74:6!v 72 74',
    // Bar 41 (PDF 42): D#dim7/B7 -> C6-B5-A5-B5
    '66+69+72+75:2!v 76:2 77:2 79:2 72+76+84:2!v 83:2 81:2 83:2',
    // Bar 42 (PDF 43-44): E7 华彩攀升至高音 E6 冲进跳跃 Riff！
    '68+71+76:2!v 83:2 81:2 83:2 84 80 83 88 92 90 88 86',

    // --- [Bars 43-46 · PDF P4-5 Bars 45-48] 精校跳跃十六分小提琴 Riff + F#dim7 爆发 ---
    // Bar 43 (PDF 45): A5-E5-B5-E5 | A5-E5-G#5-E5 | A5-E5-B5-E5 | C6-E5-B5-E5
    '69+72+76+81 76 83 76 81 76 80 76 81 76 83 76 84 76 83 76',
    // Bar 44 (PDF 46): Am 急升琶音 -> 8va E6-D6-C6-B5
    '69+72+76+81 64 69 72 76 81 84 88 88:2!v 86:2 84:2 83:2',
    // Bar 45 (PDF 47): A5-E5-C6-E5 | B5-E5-A5-E5 | B5-E5-C6-E5 | D6-E5-C6-E5
    '69+72+76+81 76 84 76 83 76 81 76 83 76 84 76 86 76 84 76',
    // Bar 46 (PDF 48-50): 减七戏剧张力 Bb6 -> A6-G6-F#6-D#6-E6 炫技回旋
    '82+94:3!v 93 91 90 91 93 90 87 88 90 87 84 83 80',

    // --- [Bars 47-50 · PDF P5 Bars 52-55] 三小节标志性强断奏骤停 + 半音阶急冲 ---
    // Bar 47 (PDF 52): E7 强断奏 ×7 + 休止
    '68+76:2!s 68+76:2!s 68+76:2!s 68+76:2!s 68+76:2!s 68+76:2!s 68+76:2!s r:2',
    // Bar 48 (PDF 53): Am 强断奏 ×7 + 休止
    '69+72+76+81:2!s 69+72+76+81:2!s 69+72+76+81:2!s 69+72+76+81:2!s 69+72+76+81:2!s 69+72+76+81:2!s 69+72+76+81:2!s r:2',
    // Bar 49 (PDF 54): 那不勒斯 Bb 大调震撼强断奏 ×7 + 顿歇
    '70+74+77+82:2!s 70+74+77+82:2!s 70+74+77+82:2!s 70+74+77+82:2!s 70+74+77+82:2!s 70+74+77+82:2!s 70+74+77+82:2!s r:2',
    // Bar 50 (PDF 55): 十六分半音阶狂飙冲回主题再现！
    '68 69 70 71 72 73 74 75 76 77 78 79 80 81 83 80',

    // --- [Bars 51-54 · PDF P5-6 Bars 56-63] A小调终极再现收束 -> 弱起转调 C小调！ ---
    '72+76+81+84:6!v 72+84:2 71+76+80+83:6!v 71+83:2',
    '69+72+76+81:8!v 81 80 81 83 84 83 84 86',
    '76+79+84+88:4!v 77+81+84:4!v 76+80+83+88:4!v 88 86 83 80',
    // Bar 54 (PDF 63): Am 利落收束 + 弱起 G4-C5 转入三降号 C小调
    '69+72+76+81:4!v 81 76 72 69 69+72+76+81:2!s r:2 67:2!s 72:2!s',

    // --- [Bars 55-66 · PDF P6-7 Bars 64-74] 转调 C小调 (3 flats, 185 BPM) 悲怆三超高速变奏！ ---
    // Bar 55 (PDF 64): Eb5(half) | D5.(6) C5(2)
    '75:8!v 74:6!v 72:2',
    // Bar 56 (PDF 65): C5(half) | C5-B4-C5-D5
    '72:8!v 72:2 71:2 72:2 74:2',
    // Bar 57 (PDF 66): Eb5-D5-Eb5-F5 | G5-F5-G5-Ab5-G5
    '75:2 74:2 75:2 77:2 79 77 79 80 79:4!v',
    // Bar 58 (PDF 67): G5(half) | 8va 急升 C旋律小调音阶
    '79:8!v 79 81 83 84 86 87 89 91',
    // Bar 59-62 (PDF 68-71): 8va 十六分音符古典狂飙
    '92 91 89 87 86 84 83 81 79 77 75 74 72 74 75 77',
    '79 78 79 80 79 77 75 74 72 71 72 74 75 77 79 80',
    '75:2 77:2 79:2 80:2 79:2 77:2 75:2 74:2',
    '72 71 72 74 75 74 75 77 79 77 79 80 82 80 82 84',
    // Bar 63-66 (PDF 72-74): 经典半音装饰音下行序列
    '79 78 79 80 79 77 75 74 79 78 79 80 79 77 75 74',
    '77 76 77 79 77 75 74 72 77 76 77 79 77 75 74 72',
    '75 74 75 77 75 74 72 71 72 74 75 77 79 80 82 84',
    '72:4!v r:4 91 92 95 92 91 89 87 86',

    // --- [Bars 67-74 · PDF P7-8 Bars 75-81] 175 BPM ff 交响巨浪和弦 + 高音华彩 ---
    // Bar 67 (PDF 76): Cm 巨浪 + 高音华彩
    '72+75+79+84:8!v 91 92 95 92 91 89 87 86',
    // Bar 68 (PDF 77): Bb 巨浪 + 高音华彩
    '70+74+77+82:8!v 89 91 93 91 89 87 86 84',
    // Bar 69 (PDF 78): 四连史诗强和弦 Ab -> Bb -> Cm -> G7
    '68+72+75+80:4!v 70+74+77+82:4!v 72+75+79+84:4!v 67+71+74+79:4!v',
    // Bar 70 (PDF 79): Cm 巨浪回旋
    '72+75+79+84:8!v 84 86 87 89 91 89 87 86',
    // Bar 71 (PDF 80): Ab 巨浪
    '68+72+75+80:8!v 87 89 91 89 87 86 84 82',
    // Bar 72 (PDF 81): Bb -> G7 强势推高
    '70+74+77+82:8!v 91 89 87 86 84 83 84 86',
    // Bar 73-74 (PDF 86-88 交响再现片段)
    '72+75+79+84:4!v 79 84 87 91 92 91 89 87 86 84 83 84',
    '72+75+79+84:4!v 70+74+77+82:4!v 68+72+75+80:4!v 67+71+74+79:4!v',

    // --- [Bars 75-78 · PDF P8 Bars 82-85] 185 BPM 狂暴半音阶强和弦攀升！ ---
    '72+75+79:4!s 73+76+79:4!s 74+77+81:4!s 75+79+82:4!s',
    '76+79+83:4!s 77+81+84:4!s 78+81+84:4!s 79+83+86:4!s',
    '80+84+87:4!s 81+84+87:4!s 82+85+89:4!s 83+86+89:4!s',
    '84 82 79 76 72 76 79 82 84 86 88 91 88 86 84 82',

    // --- [Bars 79-87 · PDF P10-11 Bars 104-119] 转调 F小调 (4 flats) 史诗终章！ ---
    // Bar 79 (PDF 104): Fm -> Eb 昂扬强和弦
    '72+77+80+84:4!v 72+77+80+84:2 73+77+80+85:2 72+77+80+84:4!v 70+75+79+82:4!v',
    // Bar 80 (PDF 105-106): Db -> C7 -> Db -> Fm
    '68+73+77+80:4!v 67+72+76+79:4!v 68+73+77+80:4!v 72+77+80+84:4!v',
    // Bar 81 (PDF 108-109): 高八度史诗下行 F6 -> Eb6 -> Db6 -> C6 -> Bb5 -> Ab5
    '77+80+84+89:4!v 75+79+82+87:4!v 85:2 84:2 82:2 80:2',
    // Bar 82 (PDF 110-111): C7 属和弦终极攀升
    '72+76+79:2 80:2 82:2 84:2 73+77+80+85:2 84:2 82:2 79:2',
    // Bar 83 (PDF 112): Fm 3+3+2 标志性低音律动回归！
    '68+72+77:6!v 77:2 67+70+76:6!v 77:2',
    // Bar 84 (PDF 113): Fm 重击 + 急升音阶冲向高潮
    '65+68+72+77:6!v 65 68 72 77 79 80 82 84 85 88',
    // Bar 85 (PDF 114-115): Db -> C7 + 三连 8va 强断奏重击！
    '68+73+77+80:4!v 67+72+76+79:4!v 84+96:2!s 84+96:2!s 84+96:4!s',
    // Bar 86 (PDF 116-117): 史诗瀑布级联下行 + 三连高音强击
    '89 87 85 84 82 80 79 77 76 77 79 80 84+96:2!s 84+96:2!s',
    // Bar 87 (PDF 118-119): Fm 终极辉煌收束 -> E7 强转回第 9 小节(A小调 Riff)无缝循环！
    '65+68+72+77:6!v 77 80 84 89 68+71+76+80:3!s 68+71+76+80:3!s'
  ];

  // 左手配置（88小节，严格对应 PDF 左手织体）
  // 模式：'ost1'..'ost4'=PDF Bars 1-8精准低音, 'ost'=3+3+2八度强断奏, 'e7'=E1+E2强击,
  //       'drive'=英雄八分双音, 'arp'=16分流动大琵音, 'split'=前半/后半换和弦,
  //       'splitArp'=前半/后半双琵音, 'climb'=半音重拍推进, 'break'=强断奏骤停
  var LH_BARS = [
    // Bars 0-7 (PDF Bars 1-8)
    [33, 'm', 'ost1'], [33, 'm', 'ost2'], [33, 'm', 'ost3'], [33, 'm', 'ost4'],
    [33, 'm', 'ost1'], [33, 'm', 'ost2'], [33, 'm', 'ost3'], [33, 'm', 'ost4'],
    // Bars 8-18 (PDF Bars 9-19)
    [33, 'm', 'ost'],  [33, 'm', 'ost'],  [33, 'm', 'ost'],  [33, 'm', 'ost'],
    [33, 'm', 'ost'],  [38, 'm', 'ost'],  [31, 'M', 'ost'],  [33, 'm', 'ost'],
    [28, 'M', 'e7'],   [28, 'M', 'e7'],   [28, 'M', 'e7'],
    // Bars 19-26 (PDF Bars 20-27 精确和声：Am-E/G#-Am-C-G7-F-E-Am-B7-Dm-E7-Am-E7)
    [33, 'm', 'split', 32, 'M'],    [33, 'm', 'drive'],
    [36, 'M', 'arp'],               [31, 'M', 'arp'],
    [29, 'M', 'splitArp', 28, 'M'], [33, 'm', 'splitArp', 35, 'M'],
    [38, 'm', 'splitArp', 28, 'M'], [33, 'm', 'split', 28, 'M'],
    // Bars 27-34 (PDF Bars 28-35 8va 第二遍)
    [33, 'm', 'split', 32, 'M'],    [33, 'm', 'drive'],
    [36, 'M', 'arp'],               [31, 'M', 'arp'],
    [29, 'M', 'splitArp', 28, 'M'], [33, 'm', 'splitArp', 35, 'M'],
    [38, 'm', 'splitArp', 28, 'M'], [33, 'm', 'drive'],
    // Bars 35-42 (PDF Bars 36-44 经典主歌)
    [33, 'm', 'drive'],             [33, 'm', 'arp'],
    [33, 'm', 'drive'],             [33, 'm', 'arp'],
    [38, 'm', 'arp'],               [38, 'm', 'splitArp', 33, 'm'],
    [35, 'M', 'splitArp', 36, 'M'], [28, 'M', 'drive'],
    // Bars 43-46 (PDF Bars 45-48 跳跃十六分 + 减七张力)
    [33, 'm', 'drive'], [33, 'm', 'arp'], [33, 'm', 'drive'], [30, 'm', 'arp'],
    // Bars 47-50 (PDF Bars 52-55 三小节强断奏骤停 + 半音阶)
    [28, 'M', 'break'], [33, 'm', 'break'], [34, 'M', 'break'], [28, 'M', 'climb'],
    // Bars 51-54 (PDF Bars 56-63 终极再现收束)
    [33, 'm', 'split', 32, 'M'], [33, 'm', 'drive'],
    [36, 'M', 'split', 28, 'M'], [33, 'm', 'drive'],
    // Bars 55-66 (PDF Bars 64-74 C小调 185 BPM)
    [36, 'm', 'splitArp', 31, 'M'], [36, 'm', 'splitArp', 31, 'M'],
    [36, 'm', 'splitArp', 29, 'm'], [31, 'M', 'arp'],
    [36, 'm', 'arp'], [31, 'M', 'arp'], [32, 'M', 'arp'], [31, 'M', 'arp'],
    [36, 'm', 'arp'], [29, 'm', 'arp'], [31, 'M', 'arp'], [36, 'm', 'arp'],
    // Bars 67-74 (PDF Bars 75-81 175 BPM 交响巨浪)
    [36, 'm', 'arp'], [34, 'M', 'arp'],
    [32, 'M', 'split', 31, 'M'], [36, 'm', 'arp'],
    [32, 'M', 'arp'], [34, 'M', 'splitArp', 31, 'M'],
    [36, 'm', 'arp'], [36, 'm', 'split', 31, 'M'],
    // Bars 75-78 (PDF Bars 82-85 185 BPM 半音阶强和弦攀升)
    [36, 'm', 'climb'], [40, 'm', 'climb'], [32, 'M', 'climb'], [36, 'M', 'arp'],
    // Bars 79-87 (PDF Bars 104-119 F小调终章)
    [29, 'm', 'splitArp', 27, 'M'], [25, 'M', 'splitArp', 24, 'M'],
    [29, 'm', 'splitArp', 27, 'M'], [24, 'M', 'arp'],
    [29, 'm', 'ost'], [29, 'm', 'arp'],
    [25, 'M', 'split', 24, 'M'], [29, 'm', 'arp'], [29, 'm', 'split', 28, 'M']
  ];

  var rhTable = null;

  function buildRhTable() {
    var t = [], i, b, toks, k, tok, flags, isV, isS, parts, pitchPart, dur, notes, np, j, pos;
    for (i = 0; i < TOTAL_STEPS; i++) t.push(null);
    for (b = 0; b < RH_SCORE.length && b < TOTAL_BARS; b++) {
      toks = RH_SCORE[b].split(' ');
      pos = b * 16;
      for (k = 0; k < toks.length; k++) {
        tok = toks[k];
        if (!tok) continue;
        isV = tok.indexOf('!v') >= 0;
        isS = tok.indexOf('!s') >= 0;
        flags = tok.replace(/!v|!s/g, '');
        parts = flags.split(':');
        pitchPart = parts[0];
        dur = parts.length > 1 ? parseInt(parts[1], 10) : 1;
        if (pitchPart !== 'r' && pos < TOTAL_STEPS) {
          np = pitchPart.split('+');
          notes = [];
          for (j = 0; j < np.length; j++) {
            var m = parseInt(np[j], 10);
            if (isFinite(m)) notes.push(m);
          }
          if (notes.length > 0) {
            t[pos] = { notes: notes, d: dur, v: isV, s: isS };
          }
        }
        pos += dur;
      }
    }
    return t;
  }

  function midiFreq(m) { return 440 * Math.pow(2, (m - 69) / 12); }

  // ---------- 全局状态 ----------
  var bus = null, activeNodes = [], stepIdx = 0, nextNoteTime = 0;
  var synthPlaying = false;
  var lastGainTarget = -1, lastFilterTarget = -1, lastQTarget = -1;
  var muted = false, userVolume = 0.72, mode = 'synth', hiddenTab = false;
  var toastEl = null, toastT = 0, loadedPref = false;
  var drumNoiseBuf = null;

  // 解码缓冲音轨（真琴 CC0 & 玩家自选 MP3/OGG）
  var pianoState = 'idle'; // idle | loading | ready | el_fallback | failed
  var pianoBuf = null;
  var pianoOffset = 0;

  var customState = 'none'; // none | loading_idb | pending_decode | decoding | ready | failed
  var customName = '';
  var customRawBuf = null;
  var customBuf = null;
  var customOffset = 0;
  var idbBooted = false;

  // 当前播放的 AudioBufferSourceNode
  var bufNode = null;
  var bufPlayingMode = '';
  var bufStartedAt = 0;
  var bufPlayingRate = 1;

  // file:// 兜底 Audio 元素
  var elAudio = null;
  var elAudioUrl = '';
  var elFailed = false;
  var elWantPlay = false;
  var elVol = 0;
  var elRetry = 0;

  function notifyUI() {
    try {
      if (G.JuiceVFX && typeof G.JuiceVFX.syncAudioUI === 'function') G.JuiceVFX.syncAudioUI();
    } catch (e) {}
  }

  function loadPref() {
    if (loadedPref) return;
    loadedPref = true;
    try {
      muted = window.localStorage.getItem(MUTE_KEY) === '1';
      var rv = window.localStorage.getItem(VOL_KEY);
      if (rv !== null && rv !== '') {
        var pv = parseFloat(rv);
        if (isFinite(pv)) userVolume = Math.max(0, Math.min(1, pv));
      }
      var rm = window.localStorage.getItem(MODE_KEY);
      if (rm === 'piano' || rm === 'synth' || rm === 'custom') mode = rm;
    } catch (e) { muted = false; }
    bootIndexedDB();
  }

  function savePref() {
    try {
      window.localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
      window.localStorage.setItem(VOL_KEY, String(Math.round(userVolume * 100) / 100));
      window.localStorage.setItem(MODE_KEY, mode);
    } catch (e) {}
  }

  function getCtx() {
    try { return (G.SFX && typeof G.SFX.getCtx === 'function') ? G.SFX.getCtx() : null; } catch (e) { return null; }
  }

  function getPianoUrl() {
    return (G.CFG && G.CFG.bgmFile) ? G.CFG.bgmFile : PIANO_DEFAULT_URL;
  }

  function isShown(id) {
    try {
      var el = document.getElementById(id);
      return !!(el && !el.classList.contains('hidden'));
    } catch (e) { return false; }
  }

  function isLobbyMode() {
    return G.state === 'LOBBY' && !isShown('title-splash') && isShown('lobby-overlay');
  }

  function wantActive() {
    if (isShown('title-splash') || isShown('gameover-overlay')) return false;
    if (isLobbyMode()) return true;
    var s = G.state;
    if (s !== 'PLAYING' && s !== 'INVENTORY' && s !== 'FURNACE' && s !== 'CORE_PICK' && s !== 'EXTRACTED') return false;
    return true;
  }

  function isScoping() {
    var v = G.VoidCore;
    if (!v) return false;
    try {
      if (typeof v.isScopeActive === 'function') return !!v.isScopeActive();
      if (typeof v.isScoping === 'function') return !!v.isScoping();
    } catch (e) {}
    return false;
  }

  function wantDuck() {
    return G.state !== 'PLAYING' || isScoping() ||
      isShown('inventory-overlay') || isShown('furnace-overlay') ||
      isShown('core-overlay') || isShown('extract-overlay');
  }

  function getCombatIntensity() {
    if (isLobbyMode()) return 0;
    var boss = !!(G.BossRadar && G.BossRadar.hasActiveBoss && G.BossRadar.hasActiveBoss());
    var wanted = !!(G.M3 && G.M3.wantedActive);
    var beaconUrgent = !!(G.M3 && G.M3.getBeaconClimax && G.M3.getBeaconClimax().urgent);
    var ot = !!(G.M15 && G.M15.isOvertimeActive && G.M15.isOvertimeActive());
    var od = !!(G.M14 && G.M14.isOverdriveActive && G.M14.isOverdriveActive());
    if (boss || wanted || beaconUrgent || ot || od) return 3;
    var wave = (G.game && G.game.wave) || 1;
    if (wave >= 3) return 2;
    return 1;
  }

  function getCurrentDim() {
    try { return (G.DimWar && G.DimWar.getDim) ? G.DimWar.getDim() : '3D'; } catch (e) { return '3D'; }
  }

  // ---------- IndexedDB 持久化玩家自选 MP3/OGG ----------
  function openIdb(onOpen) {
    try {
      if (!window.indexedDB) { onOpen(null); return; }
      var req = window.indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = function (ev) {
        var db = ev.target.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = function (ev) { onOpen(ev.target.result); };
      req.onerror = function () { onOpen(null); };
    } catch (e) { onOpen(null); }
  }

  function bootIndexedDB() {
    if (idbBooted) return;
    idbBooted = true;
    customState = 'loading_idb';
    openIdb(function (db) {
      if (!db) {
        customState = 'none';
        if (mode === 'custom') mode = 'synth';
        notifyUI();
        return;
      }
      try {
        var tx = db.transaction(IDB_STORE, 'readonly');
        var st = tx.objectStore(IDB_STORE);
        var getReq = st.get(IDB_KEY);
        getReq.onsuccess = function () {
          var rec = getReq.result;
          if (rec && rec.buffer) {
            customName = rec.name || '本地自选原曲';
            customRawBuf = rec.buffer;
            customState = 'pending_decode';
            var ctx = getCtx();
            if (ctx) decodeCustomBuffer(ctx);
          } else {
            customState = 'none';
            if (mode === 'custom') mode = 'synth';
          }
          notifyUI();
        };
        getReq.onerror = function () {
          customState = 'none';
          if (mode === 'custom') mode = 'synth';
          notifyUI();
        };
      } catch (e) {
        customState = 'none';
        if (mode === 'custom') mode = 'synth';
        notifyUI();
      }
    });
  }

  function saveCustomToIdb(name, arrBuf) {
    openIdb(function (db) {
      if (!db) return;
      try {
        var tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).put({ name: name, buffer: arrBuf }, IDB_KEY);
      } catch (e) {}
    });
  }

  function clearCustomIdb(cb) {
    openIdb(function (db) {
      if (!db) { if (cb) cb(); return; }
      try {
        var tx = db.transaction(IDB_STORE, 'readwrite');
        var req = tx.objectStore(IDB_STORE).clear();
        req.onsuccess = function () { if (cb) cb(); };
        req.onerror = function () { if (cb) cb(); };
      } catch (e) { if (cb) cb(); }
    });
  }

  function decodeAudioCompat(ctx, rawBuf, onOk, onErr) {
    try {
      var copy = rawBuf.slice(0);
      var p = ctx.decodeAudioData(copy, function (decoded) {
        onOk(decoded);
      }, function (err) {
        onErr(err);
      });
      if (p && typeof p.then === 'function') {
        p.then(null, function () {});
      }
    } catch (e) {
      onErr(e);
    }
  }

  function decodeCustomBuffer(ctx, onDone) {
    if (!customRawBuf || !ctx) return;
    if (customState === 'decoding') return;
    customState = 'decoding';
    decodeAudioCompat(ctx, customRawBuf, function (decoded) {
      customBuf = decoded;
      customOffset = 0;
      customState = 'ready';
      notifyUI();
      if (onDone) onDone(true);
    }, function () {
      customBuf = null;
      customState = 'failed';
      notifyUI();
      if (onDone) onDone(false);
    });
  }

  // ---------- 公有领域真琴加载 ----------
  function startLoadPiano(ctx) {
    if (pianoState !== 'idle') return;
    var url = getPianoUrl();
    pianoState = 'loading';
    notifyUI();
    var isFileProto = (typeof window !== 'undefined' && window.location && window.location.protocol === 'file:');
    if (isFileProto || typeof window.fetch !== 'function') {
      pianoState = 'el_fallback';
      notifyUI();
      return;
    }
    try {
      window.fetch(url).then(function (resp) {
        if (!resp || !resp.ok) throw new Error('HTTP ' + (resp ? resp.status : 0));
        return resp.arrayBuffer();
      }).then(function (ab) {
        decodeAudioCompat(ctx, ab, function (decoded) {
          pianoBuf = decoded;
          pianoOffset = 0;
          pianoState = 'ready';
          notifyUI();
        }, function () {
          pianoState = 'el_fallback';
          notifyUI();
        });
      }).then(null, function () {
        pianoState = 'el_fallback';
        notifyUI();
      });
    } catch (e) {
      pianoState = 'el_fallback';
      notifyUI();
    }
  }

  // ---------- 音乐厅算法混响（零外部文件，启动单次生成） ----------
  function createHallImpulse(ctx) {
    var sr = ctx.sampleRate;
    var len = Math.floor(sr * 0.78);
    var preDelay = Math.floor(sr * 0.012);
    var buf = ctx.createBuffer(2, len, sr);
    var ch, i, d, prev, env, t;
    for (ch = 0; ch < 2; ch++) {
      d = buf.getChannelData(ch);
      prev = 0;
      for (i = 0; i < len; i++) {
        if (i < preDelay) { d[i] = 0; continue; }
        t = (i - preDelay) / (len - preDelay);
        env = Math.pow(1 - t, 2.8);
        var raw = (Math.random() * 2 - 1) * env;
        prev = prev * 0.62 + raw * 0.38;
        d[i] = prev;
      }
    }
    return buf;
  }

  // ---------- 总线（干湿并联音乐厅混响 + 维度滤波 + 防过载动态压缩） ----------
  function ensureBus(ctx) {
    if (bus && bus.ctx === ctx) return true;
    try {
      var synthIn = ctx.createGain();
      synthIn.gain.value = 1;

      var dry = ctx.createGain();
      dry.gain.value = 0.88;

      var lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 4600;
      lp.Q.value = 0.7;

      synthIn.connect(dry);
      dry.connect(lp);

      try {
        var conv = ctx.createConvolver();
        conv.buffer = createHallImpulse(ctx);
        var wet = ctx.createGain();
        wet.gain.value = 0.25;
        synthIn.connect(conv);
        conv.connect(wet);
        wet.connect(lp);
      } catch (eConv) {}

      var comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.knee.value = 18;
      comp.ratio.value = 4.5;
      comp.attack.value = 0.005;
      comp.release.value = 0.14;

      var master = ctx.createGain();
      master.gain.value = 0;

      lp.connect(comp);
      comp.connect(master);
      master.connect(ctx.destination);

      bus = { ctx: ctx, synthIn: synthIn, lp: lp, comp: comp, master: master };
      activeNodes = [];
      lastGainTarget = -1;
      lastFilterTarget = -1;
      lastQTarget = -1;
      return true;
    } catch (e) {
      bus = null;
      return false;
    }
  }

  function rampMaster(target, secs) {
    if (!bus) return;
    try {
      var g = bus.master.gain, now = bus.ctx.currentTime;
      g.cancelScheduledValues(now);
      g.setValueAtTime(g.value, now);
      g.linearRampToValueAtTime(target, now + secs);
    } catch (e) {}
  }

  function setGainTarget(target) {
    if (Math.abs(target - lastGainTarget) < 0.002) return;
    lastGainTarget = target;
    rampMaster(target, 0.16);
  }

  function setFilterTarget(freq, qVal, rampSec) {
    if (!bus) return;
    if (Math.abs(freq - lastFilterTarget) < 25 && Math.abs(qVal - lastQTarget) < 0.08) return;
    lastFilterTarget = freq;
    lastQTarget = qVal;
    var dur = (typeof rampSec === 'number' && rampSec > 0.01) ? rampSec : 0.16;
    try {
      var now = bus.ctx.currentTime;
      bus.lp.frequency.cancelScheduledValues(now);
      bus.lp.frequency.setValueAtTime(bus.lp.frequency.value, now);
      bus.lp.frequency.linearRampToValueAtTime(freq, now + dur);
      bus.lp.Q.cancelScheduledValues(now);
      bus.lp.Q.setValueAtTime(bus.lp.Q.value, now);
      bus.lp.Q.linearRampToValueAtTime(qVal, now + dur);
    } catch (e) {}
  }

  // ---------- AudioBufferSourceNode 播放管理 ----------
  function saveCurrentBufOffset() {
    if (!bufNode || !bus) return;
    var dur = bufNode.buffer ? bufNode.buffer.duration : 0;
    if (dur <= 0) return;
    var elapsed = Math.max(0, bus.ctx.currentTime - bufStartedAt) * bufPlayingRate;
    if (bufPlayingMode === 'piano') pianoOffset = (pianoOffset + elapsed) % dur;
    else if (bufPlayingMode === 'custom') customOffset = (customOffset + elapsed) % dur;
  }

  function stopBufferNode(resetPos) {
    if (bufNode) {
      if (!resetPos) saveCurrentBufOffset();
      else {
        if (bufPlayingMode === 'piano') pianoOffset = 0;
        if (bufPlayingMode === 'custom') customOffset = 0;
      }
      try { bufNode.stop(); } catch (e1) {}
      try { bufNode.disconnect(); } catch (e2) {}
      bufNode = null;
      bufPlayingMode = '';
    }
  }

  function ensureBufferPlaying(ctx, trackMode, buffer, targetRate) {
    if (!buffer || !bus) return;
    if (bufNode && bufPlayingMode === trackMode && bufNode.buffer === buffer) {
      if (Math.abs(targetRate - bufPlayingRate) > 0.005) {
        saveCurrentBufOffset();
        bufStartedAt = ctx.currentTime;
        bufPlayingRate = targetRate;
        try { bufNode.playbackRate.setTargetAtTime(targetRate, ctx.currentTime, 0.25); } catch (e) {}
      }
      return;
    }
    stopBufferNode(false);
    try {
      var src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      src.playbackRate.value = targetRate;
      src.connect(bus.lp);
      var off = (trackMode === 'custom') ? customOffset : pianoOffset;
      if (!isFinite(off) || off < 0 || buffer.duration <= 0) off = 0;
      else off = off % buffer.duration;
      src.start(0, off);
      bufNode = src;
      bufPlayingMode = trackMode;
      bufStartedAt = ctx.currentTime;
      bufPlayingRate = targetRate;
    } catch (e) {
      bufNode = null;
      bufPlayingMode = '';
    }
  }

  // ---------- file:// 兜底 Audio 元素播放 ----------
  function ensureElAudio() {
    var url = getPianoUrl();
    if (elAudio && elAudioUrl === url) return;
    stopElAudio();
    if (elFailed) return;
    try {
      elAudio = new Audio(url);
      elAudioUrl = url;
      elAudio.loop = true;
      elAudio.volume = 0;
      elAudio.onerror = function () {
        elFailed = true;
        elWantPlay = false;
        pianoState = 'failed';
        try { elAudio.pause(); } catch (e) {}
        elAudio = null;
        notifyUI();
      };
    } catch (e) {
      elFailed = true;
      pianoState = 'failed';
      elAudio = null;
      notifyUI();
    }
  }

  function stopElAudio() {
    elWantPlay = false;
    elVol = 0;
    if (elAudio) {
      try {
        elAudio.volume = 0;
        elAudio.pause();
      } catch (e) {}
    }
  }

  function tickElAudio(safeDt, lobby, duck, intensity) {
    ensureElAudio();
    if (!elAudio) return false;
    if (!elWantPlay) {
      elRetry -= safeDt;
      if (elRetry > 0) return true;
      elRetry = 0.8;
      try {
        var p = elAudio.play();
        elWantPlay = true;
        if (p && typeof p.then === 'function') {
          p.then(null, function () { elWantPlay = false; });
        }
      } catch (e) {
        elWantPlay = false;
      }
    }
    var modeMult = lobby ? 0.36 : (intensity >= 3 ? 0.58 : 0.50);
    var target = Math.min(1, userVolume * modeMult * (duck ? DUCK_RATIO : 1));
    elVol += (target - elVol) * Math.min(1, safeDt * 7);
    try {
      elAudio.volume = Math.max(0, Math.min(1, elVol));
      elAudio.playbackRate = (!lobby && intensity >= 3) ? 1.035 : 1.0;
    } catch (e2) {}
    return true;
  }

  // ==================== 音乐会三角钢琴 + 电小提琴 + 战局鼓组合成 ====================
  function getDrumNoise(ctx) {
    if (drumNoiseBuf && drumNoiseBuf.sampleRate === ctx.sampleRate) return drumNoiseBuf;
    var len = Math.floor(ctx.sampleRate * 0.28);
    drumNoiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    var d = drumNoiseBuf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return drumNoiseBuf;
  }

  function playPiano(ctx, midi, t0, dur, vel, staccato) {
    var freq = midiFreq(midi);
    var effDur = staccato ? Math.min(dur * 0.72, 0.13) : (dur + 0.18);
    var end = t0 + effDur + 0.05;

    var pf = ctx.createBiquadFilter();
    pf.type = 'lowpass';
    var fPeak = Math.min(9200, Math.max(1200, freq * (staccato ? 5.2 : 6.4)));
    var fSus = Math.min(2600, Math.max(420, freq * 1.9));
    pf.frequency.setValueAtTime(fPeak, t0);
    pf.frequency.exponentialRampToValueAtTime(fSus, t0 + Math.min(0.22, effDur * 0.7 + 0.03));
    pf.Q.value = 0.7;

    var ng = ctx.createGain();
    ng.gain.setValueAtTime(0.0008, t0);
    ng.gain.linearRampToValueAtTime(Math.max(0.001, vel), t0 + 0.004);
    ng.gain.exponentialRampToValueAtTime(Math.max(0.001, vel * (staccato ? 0.18 : 0.42)), t0 + Math.min(0.16, effDur * 0.55) + 0.01);
    ng.gain.exponentialRampToValueAtTime(0.0008, end);

    pf.connect(ng);
    ng.connect(bus.synthIn);

    var o1 = ctx.createOscillator();
    o1.type = 'triangle';
    o1.frequency.value = freq;
    o1.connect(pf);
    o1.start(t0);
    o1.stop(end + 0.02);
    activeNodes.push({ node: o1, end: end + 0.02 });

    var o2 = ctx.createOscillator();
    o2.type = 'sawtooth';
    o2.frequency.value = freq;
    o2.detune.value = 3.5;
    var g2 = ctx.createGain();
    g2.gain.value = 0.28;
    o2.connect(g2);
    g2.connect(pf);
    o2.start(t0);
    o2.stop(end + 0.02);
    activeNodes.push({ node: o2, end: end + 0.02 });
  }

  function playPianoChord(ctx, midis, t0, dur, vel, staccato) {
    var n = midis.length;
    var scale = n <= 1 ? 1.0 : (n === 2 ? 0.76 : (n === 3 ? 0.62 : 0.52));
    for (var i = 0; i < n; i++) {
      var topBoost = (i === n - 1 && n > 1) ? 1.25 : 1.0;
      playPiano(ctx, midis[i], t0 + i * 0.0032, dur, vel * scale * topBoost, staccato);
    }
  }

  function playPianoBass(ctx, midi, t0, dur, vel, accented, staccato) {
    playPiano(ctx, midi, t0, dur, vel * (accented ? 1.18 : 0.88), staccato);
    if (accented) {
      playPiano(ctx, midi + 12, t0 + 0.002, dur * 0.85, vel * 0.68, staccato);
    }
  }

  function playViolinLead(ctx, midi, t0, dur, vel, stepSec) {
    var freq = midiFreq(midi);
    var end = t0 + dur + 0.11;
    var atk = Math.min(0.032, dur * 0.24);

    var vf = ctx.createBiquadFilter();
    vf.type = 'bandpass';
    vf.frequency.value = Math.min(3600, Math.max(950, freq * 2.1));
    vf.Q.value = 0.9;

    var ng = ctx.createGain();
    ng.gain.setValueAtTime(0.0008, t0);
    ng.gain.linearRampToValueAtTime(Math.max(0.001, vel), t0 + atk);
    ng.gain.linearRampToValueAtTime(Math.max(0.001, vel * 0.76), t0 + dur * 0.82);
    ng.gain.exponentialRampToValueAtTime(0.0008, end);

    vf.connect(ng);
    ng.connect(bus.synthIn);

    var o1 = ctx.createOscillator();
    o1.type = 'sawtooth';
    o1.frequency.setValueAtTime(freq, t0);
    o1.detune.value = 5.5;
    o1.connect(vf);
    o1.start(t0);
    o1.stop(end + 0.02);
    activeNodes.push({ node: o1, end: end + 0.02 });

    var o2 = ctx.createOscillator();
    o2.type = 'sawtooth';
    o2.frequency.setValueAtTime(freq, t0);
    o2.detune.value = -5.0;
    var g2 = ctx.createGain();
    g2.gain.value = 0.62;
    o2.connect(g2);
    g2.connect(vf);
    o2.start(t0);
    o2.stop(end + 0.02);
    activeNodes.push({ node: o2, end: end + 0.02 });

    if (dur >= stepSec * 3.2) {
      var lfo = ctx.createOscillator();
      var lg = ctx.createGain();
      lfo.type = 'sine';
      lfo.frequency.value = 5.8;
      lg.gain.setValueAtTime(0, t0);
      lg.gain.linearRampToValueAtTime(freq * 0.0085, t0 + Math.min(0.15, dur * 0.45));
      lfo.connect(lg);
      lg.connect(o1.frequency);
      lg.connect(o2.frequency);
      lfo.start(t0);
      lfo.stop(end + 0.02);
      activeNodes.push({ node: lfo, end: end + 0.02 });
    }
  }

  function playKick(ctx, t0, amp) {
    var osc = ctx.createOscillator();
    var g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(142, t0);
    osc.frequency.exponentialRampToValueAtTime(42, t0 + 0.09);
    g.gain.setValueAtTime(0.001, t0);
    g.gain.linearRampToValueAtTime(amp, t0 + 0.003);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.14);
    osc.connect(g);
    g.connect(bus.lp);
    osc.start(t0);
    osc.stop(t0 + 0.16);
    activeNodes.push({ node: osc, end: t0 + 0.16 });
  }

  function playHat(ctx, t0, amp, open) {
    var src = ctx.createBufferSource();
    var filt = ctx.createBiquadFilter();
    var g = ctx.createGain();
    var dur = open ? 0.08 : 0.026;
    src.buffer = getDrumNoise(ctx);
    filt.type = 'highpass';
    filt.frequency.value = open ? 5800 : 7500;
    g.gain.setValueAtTime(0.0008, t0);
    g.gain.linearRampToValueAtTime(amp, t0 + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);
    src.connect(filt);
    filt.connect(g);
    g.connect(bus.lp);
    src.start(t0, Math.random() * 0.12);
    src.stop(t0 + dur + 0.02);
  }

  function playSnare(ctx, t0, amp) {
    var src = ctx.createBufferSource();
    var filt = ctx.createBiquadFilter();
    var g = ctx.createGain();
    src.buffer = getDrumNoise(ctx);
    filt.type = 'bandpass';
    filt.frequency.value = 2050;
    filt.Q.value = 1.05;
    g.gain.setValueAtTime(0.0008, t0);
    g.gain.linearRampToValueAtTime(amp, t0 + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0008, t0 + 0.11);
    src.connect(filt);
    filt.connect(g);
    g.connect(bus.lp);
    src.start(t0, Math.random() * 0.12);
    src.stop(t0 + 0.13);

    var body = ctx.createOscillator();
    var bg = ctx.createGain();
    body.type = 'triangle';
    body.frequency.setValueAtTime(215, t0);
    body.frequency.exponentialRampToValueAtTime(115, t0 + 0.06);
    bg.gain.setValueAtTime(0.0008, t0);
    bg.gain.linearRampToValueAtTime(amp * 0.5, t0 + 0.003);
    bg.gain.exponentialRampToValueAtTime(0.0008, t0 + 0.075);
    body.connect(bg);
    bg.connect(bus.lp);
    body.start(t0);
    body.stop(t0 + 0.09);
    activeNodes.push({ node: body, end: t0 + 0.09 });
  }

  function pruneNodes(now) {
    var out = [], i;
    for (i = 0; i < activeNodes.length; i++) {
      if (activeNodes[i].end > now) out.push(activeNodes[i]);
    }
    activeNodes = out;
  }

  // 左手精准还原 PDF Page 1 Bars 1-8：Bar1=全A1, Bar2=C2-A1-A1-A1-A1-A1-C2-A1, Bar3=D2-A1..D2-A1, Bar4=D2-A1-C2-A1-C2-A1-B1-A1
  var OST2_NOTES = [36, 33, 33, 33, 33, 33, 36, 33];
  var OST3_NOTES = [38, 33, 33, 33, 33, 33, 38, 33];
  var OST4_NOTES = [38, 33, 36, 33, 36, 33, 35, 33];
  var ARP_PAT_M  = [0, 7, 12, 15, 19, 15, 12, 7];
  var ARP_PAT_MAJ = [0, 7, 12, 16, 19, 16, 12, 7];

  function scheduleLeftHand(ctx, bar, s, t0, velScale, stepSec) {
    var cfg = LH_BARS[bar] || [33, 'm', 'ost'];
    var root = cfg[0], ctype = cfg[1], pat = cfg[2];

    if ((pat === 'split' || pat === 'splitArp') && s >= 8) {
      root = cfg[3];
      ctype = cfg[4];
    }

    if (pat === 'ost1' || pat === 'ost2' || pat === 'ost3' || pat === 'ost4') {
      if (s % 2 !== 0) return;
      var eIdx = s / 2;
      var acc = (eIdx === 0 || eIdx === 3 || eIdx === 6);
      var m = root;
      if (pat === 'ost2') m = OST2_NOTES[eIdx];
      else if (pat === 'ost3') m = OST3_NOTES[eIdx];
      else if (pat === 'ost4') m = OST4_NOTES[eIdx];
      playPianoBass(ctx, m, t0, stepSec * 1.45, 0.115 * velScale, acc, true);
      return;
    }

    if (pat === 'ost') {
      if (s % 2 !== 0) return;
      var oi = s / 2;
      var oAcc = (oi === 0 || oi === 3 || oi === 6);
      playPianoBass(ctx, oAcc ? root : (root + 12), t0, stepSec * 1.45, 0.105 * velScale, oAcc, true);
      return;
    }

    if (pat === 'e7') {
      if (s % 2 !== 0) return;
      var ei = s / 2;
      var eAcc = (ei === 0 || ei === 2 || ei === 4 || ei === 6);
      playPianoBass(ctx, eAcc ? root : (root + 12), t0, stepSec * 1.38, 0.112 * velScale, eAcc, true);
      return;
    }

    if (pat === 'break') {
      if (s % 2 !== 0 || s >= 14) return;
      var bi = s / 2;
      var bAcc = (bi === 0 || bi === 3 || bi === 6);
      playPianoBass(ctx, root, t0, stepSec * 1.2, 0.115 * velScale, bAcc, true);
      return;
    }

    if (pat === 'drive' || pat === 'split') {
      if (s % 2 !== 0) return;
      var sub = (s % 8) / 2;
      var third = ctype === 'M' ? 4 : 3;
      if (sub === 0) {
        playPianoBass(ctx, root, t0, stepSec * 2.5, 0.115 * velScale, true, false);
      } else if (sub === 2) {
        playPianoChord(ctx, [root + 12, root + 12 + third, root + 19], t0, stepSec * 1.85, 0.082 * velScale, false);
      } else {
        playPiano(ctx, root + 7, t0, stepSec * 1.55, 0.068 * velScale, false);
      }
      return;
    }

    if (pat === 'arp' || pat === 'splitArp') {
      var aPat = ctype === 'M' ? ARP_PAT_MAJ : ARP_PAT_M;
      var aStep = s % 8;
      var aMidi = root + aPat[aStep];
      var isDown = (aStep === 0);
      playPiano(ctx, aMidi, t0, stepSec * (isDown ? 2.4 : 1.45), (isDown ? 0.105 : 0.062) * velScale, false);
      if (isDown) playPiano(ctx, root, t0, stepSec * 3.0, 0.08 * velScale, false);
      return;
    }

    if (pat === 'climb') {
      if (s % 4 === 0) {
        var cRoot = root + Math.floor(s / 4);
        playPianoBass(ctx, cRoot, t0, stepSec * 2.1, 0.115 * velScale, true, true);
      } else if (s % 4 === 2) {
        playPiano(ctx, root + 12 + Math.floor(s / 4), t0, stepSec * 1.2, 0.068 * velScale, true);
      }
    }
  }

  function scheduleStep(ctx, idx, t0, stepSec) {
    var bar = Math.floor(idx / 16), s = idx % 16;
    var intensity = getCombatIntensity();
    var dim = getCurrentDim();
    var isLobby = (intensity === 0);
    var velScale = isLobby ? 0.78 : (intensity >= 3 ? 1.08 : 0.96);

    // 1. 左手三角钢琴低音 / 流动大琵音
    scheduleLeftHand(ctx, bar, s, t0, velScale, stepSec);

    // 2. 右手三角钢琴主旋律和弦 + 史诗长音电小提琴叠奏
    var e = rhTable[idx];
    if (e) {
      var rhVel = (e.s ? 0.112 : 0.118) * velScale;
      playPianoChord(ctx, e.notes, t0, e.d * stepSec, rhVel, e.s);
      if (e.v) {
        var topMidi = e.notes[e.notes.length - 1];
        playViolinLead(ctx, topMidi, t0, e.d * stepSec, (isLobby ? 0.052 : 0.088) * velScale, stepSec);
      }
    }

    // 3. 战局分层打击乐（前 8 小节纯钢琴独奏与骤停段让钢琴独领风骚，主 Riff 及高潮后火力全开）
    if (isLobby || bar < 8 || (bar >= 47 && bar <= 49)) return;

    var isDrop = (bar >= 19);
    var isFill = (bar === 18 || bar === 26 || bar === 34 || bar === 50 || bar === 54 || bar === 78 || bar === 87);

    if (dim === '1D') {
      if (s === 0 || s === 8) playKick(ctx, t0, 0.13);
      if (s === 4 || s === 12) playHat(ctx, t0, 0.022, false);
    } else if (intensity >= 3 && isDrop) {
      if (s === 0 || s === 4 || s === 8 || s === 12) playKick(ctx, t0, 0.132);
      if (s === 4 || s === 12 || (isFill && s >= 12 && s % 2 === 0)) playSnare(ctx, t0, 0.066);
      if (s % 4 === 2) playHat(ctx, t0, 0.035, true);
      else if (s % 2 === 1) playHat(ctx, t0, 0.02, false);
    } else if (intensity >= 2 || isDrop) {
      if (s === 0 || s === 4 || s === 8 || s === 12) playKick(ctx, t0, 0.102);
      if (s === 4 || s === 12 || (isFill && s === 14)) playSnare(ctx, t0, 0.046);
      if (s % 4 === 2) playHat(ctx, t0, 0.028, dim === '2.5D');
    } else {
      if (s === 0 || s === 8) playKick(ctx, t0, 0.08);
      if (s === 4 || s === 12) playSnare(ctx, t0, 0.032);
    }
  }

  function advanceSynth(ctx) {
    var now = ctx.currentTime;
    if (!synthPlaying) {
      synthPlaying = true;
      nextNoteTime = now + 0.05;
    }
    if (now - nextNoteTime > 0.35) nextNoteTime = now + 0.05;
    pruneNodes(now);
    try {
      while (nextNoteTime < now + LOOKAHEAD) {
        var curBar = Math.floor(stepIdx / 16);
        var shTs = (!isLobbyMode() && G.TimeFlow && G.TimeFlow.getScale) ? G.TimeFlow.getScale() : 1.0;
        var stepSec = getStepSec(curBar) / (0.36 + 0.64 * shTs);
        scheduleStep(ctx, stepIdx, nextNoteTime, stepSec);
        nextNoteTime += stepSec;
        stepIdx++;
        if (stepIdx >= TOTAL_STEPS) stepIdx = LOOP_START_STEP;
      }
    } catch (e) {}
  }

  function stopSynth(resetStep) {
    var i, now;
    if (bus) {
      try {
        now = bus.ctx.currentTime;
        for (i = 0; i < activeNodes.length; i++) {
          try { activeNodes[i].node.stop(now + 0.05); } catch (e1) {}
        }
      } catch (e) {}
    }
    activeNodes = [];
    synthPlaying = false;
    if (resetStep) stepIdx = 0;
  }

  function stopAll(resetPos) {
    if (synthPlaying) stopSynth(!!resetPos);
    stopBufferNode(!!resetPos);
    if (bus && lastGainTarget > 0) {
      rampMaster(0, 0.07);
      lastGainTarget = 0;
    }
    if (elWantPlay || elVol > 0 || (elAudio && !elAudio.paused)) stopElAudio();
  }

  // ---------- 提示条（严格单例复用） ----------
  function showToast(text) {
    try {
      if (!toastEl) toastEl = document.getElementById(TOAST_ID);
      if (!toastEl && document.body) {
        toastEl = document.createElement('div');
        toastEl.id = TOAST_ID;
        toastEl.style.cssText = 'position:fixed;top:14px;left:50%;transform:translateX(-50%);z-index:9999;pointer-events:none;' +
          'padding:6px 16px;background:rgba(10,14,22,0.96);color:#ffe46b;border:2px solid #070a12;' +
          'outline:1px solid #c49238;font:800 13px/1.4 "Segoe UI","Microsoft YaHei",sans-serif;letter-spacing:0.08em;display:none;';
        document.body.appendChild(toastEl);
      }
      if (!toastEl) return;
      toastEl.textContent = text;
      toastEl.style.display = 'block';
      toastT = 1.8;
    } catch (e) {}
  }

  function getStatusText() {
    if (mode === 'custom') {
      if (customState === 'ready') return '自选原曲 · ' + (customName || '本地音频');
      if (customState === 'decoding' || customState === 'pending_decode' || customState === 'loading_idb') return '正在解析本地原曲...';
      return '未导入原曲（点击下方导入 MP3/OGG）';
    }
    if (mode === 'piano') {
      if (pianoState === 'loading') return '真琴加载中 · 悲怆三乐章 (CC0)...';
      if (pianoState === 'failed') return '真琴不可用 · 已自动切至贝多芬病毒';
      return '公有领域真琴 · 悲怆第三乐章 (CC0)';
    }
    return '贝多芬病毒 · 88小节精校原谱 (180-185 BPM)';
  }

  // ---------- 对外接口 ----------
  G.BGM = {
    tick: function (dt) {
      var safeDt = (typeof dt === 'number' && dt > 0) ? Math.min(dt, 0.05) : 0.016;
      loadPref();
      if (toastT > 0) {
        toastT -= safeDt;
        if (toastT <= 0 && toastEl) toastEl.style.display = 'none';
      }
      if (hiddenTab) return;

      var active = wantActive() && !muted && userVolume > 0.005;
      var ctx = getCtx();
      var running = !!(ctx && ctx.state === 'running');

      if (!active) {
        stopAll(false);
        return;
      }
      if (!running) return;
      if (!ensureBus(ctx)) return;

      if (customRawBuf && !customBuf && customState === 'pending_decode') {
        decodeCustomBuffer(ctx);
      }

      var lobby = isLobbyMode();
      var duck = !lobby && wantDuck();
      var intensity = getCombatIntensity();
      var dim = getCurrentDim();

      var effMode = mode;
      if (effMode === 'custom') {
        if (customState === 'ready' && customBuf) {
          // 正常播放自选原曲
        } else if (customState === 'decoding' || customState === 'pending_decode' || customState === 'loading_idb') {
          stopSynth(false);
          stopElAudio();
          return;
        } else {
          effMode = 'synth';
        }
      }
      if (effMode === 'piano') {
        if (pianoState === 'idle') startLoadPiano(ctx);
        if (pianoState === 'loading') {
          stopSynth(false);
          stopBufferNode(false);
          stopElAudio();
          return;
        }
        if (pianoState === 'failed') effMode = 'synth';
      }

      // 分支 1：真琴 file:// 兜底 <audio> 通道
      if (effMode === 'piano' && pianoState === 'el_fallback') {
        stopSynth(false);
        stopBufferNode(false);
        setGainTarget(0);
        if (!tickElAudio(safeDt, lobby, duck, intensity)) {
          effMode = 'synth';
        } else {
          return;
        }
      } else {
        if (elWantPlay || elVol > 0 || (elAudio && !elAudio.paused)) stopElAudio();
      }

      // 分支 2：Web Audio 解码真音轨（SUPERHOT 时停水下低通滤波 440Hz ↔ 运动骤开 18000Hz + 黑区/1D 空间共振）
      var shScale = (!lobby && G.TimeFlow && G.TimeFlow.getScale) ? G.TimeFlow.getScale() : 1.0;
      var shFrozen = (!lobby && shScale < 0.28);
      var inBlackFold = !lobby && !!(G.DimCollapse && G.DimCollapse.isPlayerOutside && G.DimCollapse.isPlayerOutside());
      if ((effMode === 'piano' && pianoBuf) || (effMode === 'custom' && customBuf)) {
        stopSynth(false);
        var buf = (effMode === 'custom') ? customBuf : pianoBuf;
        var baseGain = (effMode === 'custom') ? 0.50 : 0.56;
        var lobbyScale = lobby ? 0.58 : (intensity >= 3 ? 1.05 : 0.92);
        var shGain = lobby ? 1.0 : (0.56 + 0.44 * shScale);
        var baseRate = (!lobby && intensity >= 3) ? 1.035 : 1.0;
        var rate = lobby ? 1.0 : (baseRate * (0.72 + 0.28 * shScale));

        setGainTarget(baseGain * userVolume * lobbyScale * shGain * (duck ? DUCK_RATIO : 1));
        if (lobby) setFilterTarget(4800, 0.65, 0.22);
        else if (duck) setFilterTarget(1400, 0.75, 0.14);
        else if (shFrozen) setFilterTarget(440 + shScale * 900, inBlackFold ? 3.2 : 2.35, 0.14);
        else if (dim === '1D' || inBlackFold) setFilterTarget(1180, 3.0, 0.10);
        else if (dim === '2.5D') setFilterTarget(18000, 0.72, 0.075);
        else setFilterTarget(18000, 0.70, 0.075);

        ensureBufferPlaying(ctx, effMode, buf, rate);
        return;
      }

      // 分支 3：贝多芬病毒 88 小节精校原谱引擎（联动 SUPERHOT 水下呼吸低通 440Hz ↔ 全频 10500Hz 瞬开）
      stopBufferNode(false);
      var modeMult = lobby ? 0.64 : (intensity >= 3 ? 1.12 : 1.0);
      var shSynthGain = lobby ? 1.0 : (0.52 + 0.48 * shScale);
      setGainTarget(MASTER_VOL * userVolume * modeMult * shSynthGain * (duck ? DUCK_RATIO : 1));

      if (lobby) setFilterTarget(3800, 0.7, 0.22);
      else if (duck) setFilterTarget(1400, 0.75, 0.14);
      else if (shFrozen) setFilterTarget(440 + shScale * 960, inBlackFold ? 3.2 : 2.4, 0.14);
      else if (dim === '1D' || inBlackFold) setFilterTarget(1220, 3.0, 0.10);
      else if (dim === '2.5D') setFilterTarget(10500, 0.80, 0.075);
      else if (intensity >= 3) setFilterTarget(10800, 0.85, 0.075);
      else setFilterTarget(9600, 0.75, 0.075);

      if (!rhTable) rhTable = buildRhTable();
      advanceSynth(ctx);
    },

    getMode: function () {
      loadPref();
      return mode;
    },

    setMode: function (nextMode, silentToast) {
      loadPref();
      if (nextMode !== 'piano' && nextMode !== 'synth' && nextMode !== 'custom') return mode;
      if (nextMode === 'custom' && !customBuf && !customRawBuf) return mode;
      mode = nextMode;
      if (muted) muted = false;
      savePref();
      stopAll(nextMode === 'synth');
      notifyUI();
      if (!silentToast) {
        var label = mode === 'synth' ? '贝多芬病毒 · 88小节精校原谱' : (mode === 'piano' ? '公有领域真琴 · 悲怆第三乐章' : ('自选原曲 · ' + (customName || '本地音频')));
        showToast('BGM 切轨：' + label);
      }
      return mode;
    },

    importCustomFile: function (file, onDone) {
      loadPref();
      if (!file) { if (onDone) onDone(false, '未选择文件'); return; }
      var reader = new FileReader();
      reader.onload = function () {
        var ab = reader.result;
        if (!ab) {
          showToast('读取音频文件失败');
          if (onDone) onDone(false, '读取失败');
          return;
        }
        customName = file.name || '本地自选原曲';
        customRawBuf = ab;
        customBuf = null;
        customOffset = 0;
        customState = 'pending_decode';
        saveCustomToIdb(customName, ab);
        var ctx = getCtx();
        if (!ctx && G.SFX && G.SFX.unlock) {
          G.SFX.unlock();
          ctx = getCtx();
        }
        if (ctx) {
          decodeCustomBuffer(ctx, function (ok) {
            if (ok) {
              mode = 'custom';
              muted = false;
              savePref();
              stopAll(true);
              showToast('已载入原曲：' + customName + '（已持久记住）');
              notifyUI();
              if (onDone) onDone(true, customName);
            } else {
              showToast('音频格式不支持，请使用 MP3 / OGG / WAV');
              if (onDone) onDone(false, '解码失败');
            }
          });
        } else {
          mode = 'custom';
          muted = false;
          savePref();
          notifyUI();
          if (onDone) onDone(true, customName);
        }
      };
      reader.onerror = function () {
        showToast('读取本地音频失败');
        if (onDone) onDone(false, '读取失败');
      };
      try { reader.readAsArrayBuffer(file); } catch (e) {
        if (onDone) onDone(false, '无法读取');
      }
    },

    clearCustomTrack: function (onDone) {
      loadPref();
      customRawBuf = null;
      customBuf = null;
      customName = '';
      customOffset = 0;
      customState = 'none';
      if (mode === 'custom') {
        mode = 'synth';
        savePref();
      }
      stopAll(false);
      clearCustomIdb(function () {
        showToast('已清除本地自选原曲，切回贝多芬病毒精校版');
        notifyUI();
        if (onDone) onDone();
      });
    },

    getTrackInfo: function () {
      loadPref();
      return {
        mode: mode,
        hasCustom: !!(customBuf || customRawBuf),
        customName: customName,
        pianoState: pianoState,
        statusText: getStatusText()
      };
    },

    toggleMute: function (silentToast) {
      loadPref();
      muted = !muted;
      savePref();
      if (muted) stopAll(false);
      notifyUI();
      if (!silentToast) showToast(muted ? 'BGM 音乐：已静音（音效仍保持开启）' : 'BGM 音乐：已开启');
      return muted;
    },

    setMuted: function (m) {
      loadPref();
      muted = !!m;
      savePref();
      if (muted) stopAll(false);
      notifyUI();
    },

    getVolume: function () {
      loadPref();
      return userVolume;
    },

    setVolume: function (v) {
      loadPref();
      var nv = Math.max(0, Math.min(1, Number(v)));
      if (!isFinite(nv)) return;
      userVolume = nv;
      if (nv > 0.005 && muted) muted = false;
      savePref();
    },

    isMuted: function () {
      loadPref();
      return muted;
    }
  };

  document.addEventListener('visibilitychange', function () {
    hiddenTab = !!document.hidden;
    if (hiddenTab) {
      stopAll(false);
    } else {
      loadPref();
      if (wantActive() && !muted && userVolume > 0.005) {
        elRetry = 0;
      } else {
        stopAll(false);
      }
    }
  });
})();
