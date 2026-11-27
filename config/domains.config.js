// 域名锁：只允许本地与 pipygames.com，其它站点停留 3 秒后跳回官方页。
window.G = window.G || {};
G.config = G.config || {};
G.config.domains = {
  allowed: ['pipygames.com'],
  allowIpHosts: ['localhost', '127.0.0.1', '::1'],
  bypassProtocols: ['file:'],
  redirect: 'https://pipygames.com/games/lantern-fox-run/',
  delayMs: 3000,
  debugBypass: false
};
