// ============================================================================
// 五段夜路（zone）。每段有自己的敌人组合、场景道具、氛围粒子与色调，
// 不是单纯换色：进入新段落时，场上会出现只有该段落才生成的东西。
// 滚动速度恒定 300px/s（沿用参考原型），难度只靠出怪密度与组合上升。
// ============================================================================
window.G = window.G || {};

G.config.zones = [
  {
    id: 'gate',
    from: 0,
    tint: 'rgba(24,34,64,0.10)',
    fog: 'rgba(150,180,225,0.10)',
    enemies: ['wolf', 'imp'],
    hazards: [],
    props: ['torii', 'crate', 'pine'],
    propGap: 520,
    ambient: 'snow',
    skyAlpha: 1.0
  },
  {
    id: 'street',
    from: 300,
    tint: 'rgba(52,26,44,0.16)',
    fog: 'rgba(255,186,120,0.10)',
    enemies: ['wolf', 'imp', 'ronin'],
    hazards: ['boulder'],
    props: ['crate', 'shrine', 'pine'],
    propGap: 460,
    ambient: 'lantern',
    skyAlpha: 1.0
  },
  {
    id: 'woods',
    from: 700,
    tint: 'rgba(18,44,52,0.20)',
    fog: 'rgba(170,220,230,0.12)',
    enemies: ['wolf', 'ronin', 'crow', 'imp'],
    hazards: ['boulder', 'ice'],
    props: ['pine', 'pine', 'torii'],
    propGap: 360,
    ambient: 'snow',
    skyAlpha: 0.92
  },
  {
    id: 'bridge',
    from: 1200,
    tint: 'rgba(26,38,86,0.26)',
    fog: 'rgba(205,230,255,0.16)',
    enemies: ['crow', 'wolf', 'ronin', 'imp'],
    hazards: ['ice', 'boulder'],
    props: ['pine', 'crate', 'shrine'],
    propGap: 420,
    ambient: 'blizzard',
    skyAlpha: 0.86
  },
  {
    id: 'pass',
    from: 1900,
    tint: 'rgba(46,14,26,0.30)',
    fog: 'rgba(255,120,70,0.10)',
    enemies: ['oni', 'wolf', 'ronin', 'crow'],
    hazards: ['ice', 'boulder'],
    props: ['torii', 'shrine', 'pine'],
    propGap: 400,
    ambient: 'ember',
    skyAlpha: 0.8
  }
];

// 段落提示条：进入时短暂显示，明确「这一段新出现什么」。
G.config.zoneNotices = {
  gate:   { en: 'Village Gate · snow wolves stir', zh: '村口鸟居 · 雪狼初醒' },
  street: { en: 'Lantern Street · bone rōnin, rolling boulders', zh: '灯笼长街 · 骨武者与滚雪球' },
  woods:  { en: 'Shrine Woods · frost crows take the air', zh: '神社松林 · 霜鸦掠空' },
  bridge: { en: 'Frozen Bridge · ice teeth in the blizzard', zh: '冰封长桥 · 风雪里长出冰棱' },
  pass:   { en: 'Oni Pass · the brute wakes', zh: '鬼首隘口 · 大鬼苏醒' }
};

G.config.milestones = [
  { meters: 300,  en: '300 m — the lanterns still burn', zh: '300 米 · 灯火未灭' },
  { meters: 700,  en: '700 m — into the shrine woods', zh: '700 米 · 进入松林' },
  { meters: 1200, en: '1200 m — the bridge is frozen', zh: '1200 米 · 长桥冰封' },
  { meters: 1900, en: '1900 m — oni territory', zh: '1900 米 · 鬼首隘口' },
  { meters: 3000, en: '3000 m — legend of the night run', zh: '3000 米 · 夜奔传说' }
];
