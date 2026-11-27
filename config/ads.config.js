// ============================================================================
// 广告位清单。默认关闭：关闭时不渲染任何占位、不留布局空隙。
// 打开后所有展示都经 G.SDK.showAd 转发，之后接真实网络无需改玩法代码。
// mock 通道只在本地 QA 打开，用来验证「插屏 / 激励」整条链路。
// ============================================================================
window.G = window.G || {};
G.config = G.config || {};

G.config.ads = {
  enabled: false,
  channels: {
    mock: { enabled: false },
    pipy: { enabled: false },
    y8bridge: { enabled: false, pubId: '', gameId: '' }
  },
  placements: {
    menuBanner: { id: 'lfr_menu_banner', type: 'banner', position: 'menu-foot', refreshSec: 60 },
    gameoverInterstitial: { id: 'lfr_gameover_inter', type: 'interstitial', trigger: 'game_over', minGapSec: 75 },
    // 槽名与 src/sdk/sdk.config.js 保持一致：结算页按 'revive' 取激励位。
    revive: { id: 'lfr_pause_rewarded', type: 'rewarded', trigger: 'revive', reward: '+1 life, 10 embers', cooldownSec: 90 }
  },
  frequency: { perSessionMax: 3, minGapSec: 60, rewardCooldownSec: 90 },
  note: { en: 'Ads keep the lantern lit', zh: '广告让这盏灯继续亮着' }
};

window.ADS_CONFIG = G.config.ads;
