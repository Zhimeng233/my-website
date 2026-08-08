/* ============================================================
 * config.js — 全局配置
 * 所有可调参数集中在此，方便平衡性调整
 * ============================================================ */
window.Config = {
  // 道路
  ROAD: {
    width: 14,        // 道路宽度
    half: 7,          // 半宽（玩家活动范围）
    segLen: 60,       // 每段路面长度
    segCount: 3,      // 路面段数（循环复用）
  },

  // 相机（斜后方第三人称）
  CAMERA: {
    height: 9.2,      // 相机高度
    dist: 11.5,       // 相机离玩家 z 距离
    fov: 55,
  },

  // 玩家
  PLAYER: {
    maxX: 5.4,        // 玩家最大横向位移
    speed: 10.5,      // 基础前进速度 m/s（世界向玩家移动）
    moveSpeed: 8.5,   // 键盘左右移动速度 m/s
    smooth: 11,       // 位置平滑系数（越大越跟手）
  },

  // 人群（无人数上限：渲染容量自动扩容，同心圆阵型控制体积）
  CROWD: {
    initCapacity: 500,  // InstancedMesh 初始容量，人数超出后自动翻倍扩容
    softLimit: 100000,  // 仅作防溢出保护（正常玩法不可能达到）
    min: 1,             // 人数下限（普通事件不会低于 1，Boss 消耗可至 0）
    spacing: 0.95,      // 阵型间距（六边形堆积）
    bob: 0.16,          // 跑步弹跳幅度
    bobSpeed: 10,       // 弹跳频率
    growRate: 26,       // 人数增减基础渐变速度（人/秒，人数多时自动加快）
    colors: [           // 小人配色（活泼卡通）
      0xff6b6b, 0xffa94d, 0xffd43b, 0x69db7c, 0x4dabf7,
      0x9775fa, 0xf783ac, 0x63e6be, 0xff922b, 0x74c0fc,
    ],
  },

  // 运算门
  GATES: {
    gapBase: 30,      // 基础门间距
    gapMin: 16,       // 最小门间距
    gapMax: 40,       // 最大门间距
    gateWidth: 2.7,   // 单扇门宽
    twoX: 3.3,        // 双门时左右门中心 x
    threeX: [-4.6, 0, 4.6], // 三门时 x 分布
    crossZ: 0,        // 判定穿越的 z 平面
  },

  // 障碍物
  OBSTACLE: {
    maxActive: 7,     // 同时活跃上限
    minClear: 9,      // 与门之间的最小净空（米）
  },

  // 小怪（道路上的消耗型敌人，撞上会损失队员，击杀得金币与分数）
  MOB: {
    maxActive: 6,       // 同时活跃上限
    baseScore: 30,      // 击败得分
    speed: 1.6,         // 小怪自身向队伍移动速度 m/s
    chanceBase: 0.22,   // 每段道路出现小怪的基础概率
    bossSummonCount: 3, // Boss 暗影召唤技能的小怪数量
  },

  // 道具（道路上的增益箱）
  POWERUP: {
    shieldDur: 20,      // 护盾持续秒（免疫一切减员）
    rageDur: 15,        // 狂暴持续秒（Boss 战伤害×2）
    rageMul: 2,         // 狂暴伤害倍率
    spawnChance: 0.2,   // 每段道路出现道具箱概率
  },

  // 皮肤商店（主角外观，金币购买）
  SKINS: [
    { id: 'default', name: '蓝帽先锋', price: 0, body: 0x2f6bff, head: 0xffe0b8, hat: 0xffd43b },
    { id: 'red',     name: '烈焰冲锋', price: 100, body: 0xe0554f, head: 0xffd9b3, hat: 0xff6b35 },
    { id: 'gold',    name: '黄金勇者', price: 250, body: 0xf5c518, head: 0xffe0b8, hat: 0xfafafa },
    { id: 'purple',  name: '暗影刺客', price: 400, body: 0x6a4fb3, head: 0xd9c8ff, hat: 0x2f2f3f },
    { id: 'mint',    name: '薄荷精灵', price: 600, body: 0x2fbf8f, head: 0xd9fff0, hat: 0xffffff },
    { id: 'rainbow', name: '彩虹领队', price: 1000, body: 0xff6b9d, head: 0xfff3c4, hat: 0x4dabf7 },
  ],

  // Boss（生命值 + 攻击力模型：队伍输出伤害，Boss 按比例消灭队员）
  BOSS: {
    everyMin: 4,        // 每 4~6 组门后出现 Boss
    everyMax: 6,
    hpBase: 320,        // 基础生命
    hpStageMul: 0.9,    // 每阶段生命加成
    dpsPerMan: 2.2,     // 每小人每秒伤害
    atkBase: 1.3,       // 基础攻击间隔（秒）
    atkMin: 0.65,       // 最小攻击间隔
    killRatio: 0.03,    // 每次攻击消灭人数比例
  },

  // 难度
  DIFF: {
    timeFactor: 0.02, // difficulty = 1 + 时间×0.02 + Boss数×0.3
    bossFactor: 0.3,
    speedMaxMul: 1.65,// 速度最高倍率
  },

  // 分数
  SCORE: {
    perMeter: 1,      // 每米 1 分
    gatePass: 10,     // 穿门基础分
    goodGate: 50,     // 选中优势门（×连击数）
    bossKill: 600,    // 击败 Boss 基础分（×阶段）
    perMan: 10,       // 结算：剩余人数×10
  },

  // 天气场景（按阶段循环，含灯光/雨/雪/雾/极光与地面亮度系数）
  // roadMul/grassMul：赛道基础色 × 天气亮度系数 = 实际显示色
  WEATHER: [
    { id: 'sun',    name: '晴日', sky: 0x8fd0ff, fog: 0xa8ddff, sunC: 0xfff4de, sunI: 1.05, amb: 0.75, roadMul: 1,    grassMul: 1,    fogFar: 170, rain: false, night: false, snow: false, aurora: false },
    { id: 'dusk',   name: '黄昏', sky: 0xffa06a, fog: 0xffc49a, sunC: 0xff9a5a, sunI: 0.9,  amb: 0.68, roadMul: 1.02, grassMul: 1.05, fogFar: 160, rain: false, night: false, snow: false, aurora: false },
    { id: 'rain',   name: '雨天', sky: 0x8a9bb0, fog: 0x9fb0c4, sunC: 0xbfd4e8, sunI: 0.68, amb: 0.6,  roadMul: 0.88, grassMul: 0.9,  fogFar: 130, rain: true,  night: false, snow: false, aurora: false },
    { id: 'night',  name: '夜晚', sky: 0x16233f, fog: 0x1d2c4d, sunC: 0x9fb8ff, sunI: 0.42, amb: 0.48, roadMul: 0.55, grassMul: 0.6,  fogFar: 150, rain: false, night: true,  snow: false, aurora: false },
    { id: 'snow',   name: '雪天', sky: 0xcdd6e0, fog: 0xe0e7ee, sunC: 0xf0f8ff, sunI: 0.85, amb: 0.68, roadMul: 1.15, grassMul: 1.1,  fogFar: 135, rain: false, night: false, snow: true,  aurora: false },
    { id: 'fog',    name: '浓雾', sky: 0xc8ccd2, fog: 0xd6dade, sunC: 0xe8ecef, sunI: 0.75, amb: 0.72, roadMul: 0.92, grassMul: 0.95, fogFar: 55,  rain: false, night: false, snow: false, aurora: false },
    { id: 'aurora', name: '极光夜', sky: 0x101a30, fog: 0x1a2640, sunC: 0x9fb8ff, sunI: 0.4,  amb: 0.45, roadMul: 0.5,  grassMul: 0.55, fogFar: 160, rain: false, night: true,  snow: false, aurora: true },
  ],

  // 赛道皮肤（道路/草地/护栏/树冠配色，金币购买；与天气叠加显示）
  SKIN_TRACKS: [
    { id: 'classic', name: '经典草地', price: 0,    road: 0xcfe3cf, grass: 0x66c266, guard: 0xffffff, canopy: 0x43a047 },
    { id: 'candy',   name: '糖果乐园', price: 300,  road: 0xffd9e8, grass: 0xffa8d0, guard: 0xfff3f8, canopy: 0xff7ab8 },
    { id: 'metal',   name: '金属科技', price: 500,  road: 0x9aa5b1, grass: 0x5f6b7a, guard: 0xd0d8e0, canopy: 0x4a5568 },
    { id: 'desert',  name: '沙漠戈壁', price: 700,  road: 0xe8d5a8, grass: 0xd9b56a, guard: 0xf5ead0, canopy: 0x8fbf5f },
    { id: 'neon',    name: '霓虹夜城', price: 1000, road: 0x2a2e4a, grass: 0x1c2240, guard: 0x00e5ff, canopy: 0x3a2e6a },
  ],
};
