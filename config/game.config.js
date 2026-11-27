// ============================================================================
// Lantern Fox Run — 全局配置。所有可调数值集中在这里，玩法代码只读不写。
// 数值来源：对参考原型（圣诞熊猫跑酷）运行时的实测标定。
// ============================================================================
window.G = window.G || {};
G.config = G.config || {};

G.config.game = {
  id: 'lantern-fox-run',
  title: 'Lantern Fox Run',
  titleZh: '狐灯夜奔',
  subtitle: 'A kitsune messenger carries the festival embers through the snow.',
  site: 'https://pipygames.com',
  path: '/games/lantern-fox-run/',
  defaultLang: 'en',
  version: '1.0.0',

  // 设计分辨率：逻辑坐标恒为 1280x720，渲染时按窗口等比 letterbox。
  design: { w: 1280, h: 720 },
  maxDpr: 2,

  world: {
    groundY: 656,          // 脚底基线
    scrollSpeed: 300,      // 世界滚动 px/s（参考原型实测）
    pxPerMeter: 60,        // 60px = 1m → 5 m/s
    playerX: 323,          // 玩家固定横坐标
    gravity: 1300,
    jumpVelocity: -800,    // 顶点约 250px，可越过 150px 障碍
    jumpCut: 0.55,         // 松手后额外减速系数：越大短按越矮。实测 1.5 时轻点只有 110px 顶点、
                           // 任何障碍都过不去；0.55 让轻点≈166px（够过石堆/狼），长按仍是满跳
    coyoteMs: 90,
    bufferMs: 110,
    maxFall: 1500
  },

  player: {
    w: 64,
    h: 96,
    hitW: 46,              // 判定盒略小于贴图，避免视觉误伤
    hitH: 88,
    lives: 3,
    invulnSec: 1.2,
    // 中弹后的无敌闪烁。14Hz/0.42 实测是「频闪」而不是「闪烁」——玩家还没掉血时
    // 捡到火灯也会闪同一段，看起来就像一直被枪打，所以降到 9Hz 并把透明度抬到 0.55。
    blinkHz: 9,
    blinkAlpha: 0.55,
    // 火灯给的是护身，不是无敌帧的频闪：单独一条计时，画成一圈呼吸般的暖光。
    shieldSec: 1.6,
    // 地面跑动是 3 帧循环，三帧切自同一张合图（tools/slice_fox_run.py）。
    // 0.36s 一圈 ≈ 2.8 步/秒、每帧 120ms，和 300px/s 的滚动速度对得上；
    // 旧版在两张独立生成的插画之间 108ms 硬切，实测角色区域 31% 像素整体翻转
    // （平均通道差 14.6/255），那不是动画，是抖动。
    runCycleSec: 0.36,
    runFrames: 3,
    airFrame: 2,           // 腾空冻在收腿那帧，空中不换脚
    runStride: 0.045,      // 起伏时的纵向压弹幅度（腿已经有动画，这里只补重心）
    runTilt: 0.35,         // 绕脚下的前后摆幅度，和起伏同相
    // ↓/S 空中急坠的重力倍率：跳早了、乌鸦压下来时能把命收回来。
    // 只放大下落，不改起跳初速度，所以实测过的起跳带（石堆 45~165px 等）一条都没动。
    // 2.6 实测只砍掉 19% 滞空（下落 0.38s vs 0.61s），按下去几乎没反馈；
    // 3.4 把下落收到 ≈0.33s、滞空 -23%，够把「跳早了」救回来又不至于瞬移落地。
    diveGravityMul: 3.4
  },

  // 火种是「打得掉」和「只能跳」之间的唯一货币，所以它必须稀缺。
  // 上一版 start35/cap70/pouch10 的实测结果：3600m 一局打了 831 发、全程贴在上限，
  // 空仓时间 0.6%——等于按住射击就能横推到终点，跳跃只剩障碍这一种触发，
  // 老实打法（不贪铜钱）10/10 局零掉命。上限压到 48、每袋 7 之后，
  // 「这一发留着打大鬼还是先清小妖」才成为选择。
  ammo: {
    start: 30,
    cap: 48,
    pouch: 7,
    shotCooldownMs: 118,   // 连点保护，仍是「一次点击一发」
    projectileSpeed: 900,
    projectileLife: 1.6,
    projectileR: 16
  },

  scoring: {
    coin: 100,
    kills: { wolf: 300, imp: 300, crow: 300, ronin: 500, oni: 1000 },
    lantern: 5000,
    comboStep: 4,          // 每 4 连击 +1 倍率
    comboMax: 3,
    hitPenalty: 200        // 被撞：断连击并真实扣分
  },

  spawn: {
    firstDelayMs: 1500,
    startGapMs: 1800,      // 参考原型节奏：1.8s → 1.0s（前 rampMeters 米）
    minGapMs: 1000,
    rampMeters: 1500,      // 跑满该距离到达第一段最快节奏
    lateGapMs: 780,        // 第二段继续收紧：1.0s → 0.78s（pass 之后不能永远停在同一难度，
                           // 实测老实打法在恒定 1.0s 节拍下可以无限跑）
    lateRampMeters: 4800,  // 第二段在这段距离内收到底
    pickupRatio: 0.42,
    hazardChance: 0.40,     // 一次出怪里出现「必须跳」的障碍的概率
    pouchChance: 0.16,
    minJumpGapPx: 460,     // 两个「必须跳」之间的最小世界距离：满跳滞空 1.23s 走 369px，只留 ~90px 落地余量
    comboGapPx: 240,       // 妖怪出场后允许提前铺障碍的距离（造连招）
    comboAmmoMin: 10,      // 但只有火种够烧掉那只妖怪才允许连招：没子弹时玩家只能跳，
                           // 连跳会把后面那块石头整段安全带吞进滞空里 = 无解死（实测 10/16 次障碍撞击是这种）
    unjumpableAmmoMin: 8,  // 鬼首这种「满跳只有 90~105px 起跳带」的妖怪：火种不足 8（4 血 + 打空的余量）
                           // 就不出场，否则空仓玩家必掉一条命
    airClearPx: 1450       // 场上只要还有飞鸟就不铺障碍：障碍的起跳窗在出场后 2.7~3.1s，
                           // 而鸟从出场边缘掠过头顶是 2.47~2.86s，两段天生重叠——
                           // 760 那版挡不住刚出场的鸟，实测仍压出 7 次「有窗但不敢跳」
  },

  fx: {
    snowCount: 90,
    emberCount: 26,
    shakeOnHit: 12,
    shakeOnKill: 3
  },

  ui: {
    holdToPauseAfterMs: 0,
    toastMs: 2600,
    guideStepMs: 1500,
    bestLabels: 5
  }
};

// 敌人 / 障碍 / 拾取物的图鉴：尺寸按 assets/images 导出比例换算到屏幕像素。
G.config.entities = {
  wolf:   { src: 'assets/images/wolf.webp',   w: 132, h: 100, hp: 1, score: 'wolf',  lane: 'ground', speed: 62,  kind: 'enemy' },
  imp:    { src: 'assets/images/imp.webp',    w: 84,  h: 112, hp: 1, score: 'imp',   lane: 'ground', speed: 34,  kind: 'enemy' },
  ronin:  { src: 'assets/images/ronin.webp',  w: 118, h: 122, hp: 2, score: 'ronin', lane: 'ground', speed: 46,  kind: 'enemy' },
  // lift 试过抬到 275（为了让「轻点吃低弧铜钱」能躲开乌鸦带），撤回：
  // 火球出膛在狐狸胸口(约 600-r)，乌鸦底边一旦抬到 381 就打不着了，
  // 鸟会变成「既躲不掉又杀不死」的纯骚扰。168 时狐狸跳起到顶点才够得着它——
  // 「想打鸟就得跳，跳了就有风险」正是这条设计要的味道。
  crow:   { src: 'assets/images/crow.webp',   w: 108, h: 92,  hp: 1, score: 'crow',  lane: 'air',    speed: 118, lift: 168, kind: 'enemy' },
  // jumpable:false 是实测结论，不是猜的：probe-jumpcheck 扫出来满跳（长按）过鬼首的起跳带
  // 只有 90~105px，其余任何按住时长都是「无解」——等于不给人类反应余量。
  // 所以鬼首只能是「必须打得掉」的目标，空仓时导演不能放它。
  oni:    { src: 'assets/images/oni.webp',    w: 158, h: 168, hp: 4, score: 'oni',   lane: 'ground', speed: 26,  kind: 'enemy', jumpable: false },
  boulder:{ src: 'assets/images/boulder.webp',w: 108, h: 96,  hp: 0, lane: 'ground', kind: 'hazard' },
  ice:    { src: 'assets/images/ice-pillar.webp', w: 96, h: 132, hp: 0, lane: 'ground', kind: 'hazard' },
  coin:   { src: 'assets/images/coin.webp',   w: 40,  h: 48,  kind: 'pickup', value: 'coin' },
  pouch:  { src: 'assets/images/pouch.webp',  w: 46,  h: 62,  kind: 'pickup', value: 'pouch' },
  lantern:{ src: 'assets/images/lantern.webp',w: 54,  h: 68,  kind: 'pickup', value: 'lantern' },
  crate:  { src: 'assets/images/crate.webp',  w: 96,  h: 110, kind: 'prop' },
  pine:   { src: 'assets/images/pine.webp',   w: 240, h: 276, kind: 'prop' },
  torii:  { src: 'assets/images/torii.webp',  w: 380, h: 334, kind: 'prop' },
  shrine: { src: 'assets/images/shrine.webp', w: 300, h: 276, kind: 'prop' }
};
