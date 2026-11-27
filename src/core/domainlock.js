// ============================================================================
// 域名锁。允许 localhost / 127.0.0.1 / file:// / pipygames.com（含子域）。
// 其它站点先盖一层品牌遮罩等 3 秒，再跳回官方页；不会白屏。
// ============================================================================
window.G = window.G || {};
G.Core = G.Core || {};

G.Core.domainLock = (function () {
  function cfg() {
    return G.config.domains || {
      allowed: ['pipygames.com'],
      redirect: 'https://pipygames.com/games/lantern-fox-run/',
      delayMs: 3000,
      debugBypass: false
    };
  }

  function hostAllowed() {
    const d = cfg();
    const host = (location.hostname || '').toLowerCase();
    if ((d.allowIpHosts || []).indexOf(host) >= 0) return true;
    return (d.allowed || []).some(function (allowed) {
      const a = String(allowed).toLowerCase();
      return host === a || host.endsWith('.' + a);
    });
  }

  function isAllowed() {
    const d = cfg();
    if (d.debugBypass) return true;
    if ((d.bypassProtocols || []).indexOf(location.protocol) >= 0) return true;
    if (!location.hostname) return true;   // about:blank / 内嵌预览
    return hostAllowed();
  }

  function veil(seconds, redirect) {
    const t = G.Core.i18n.t;
    const mark = G.Core.assets ? G.Core.assets.url('assets/images/lantern.webp') : 'assets/images/lantern.webp';
    const el = document.createElement('div');
    el.id = 'domain-veil';
    el.className = 'domain-veil';
    el.setAttribute('role', 'alert');
    el.innerHTML =
      '<div class="domain-card">' +
        '<img class="domain-mark" src="' + mark + '" alt="">' +
        '<p class="domain-eyebrow">' + t('domain.eyebrow') + '</p>' +
        '<h1>' + t('domain.title') + '</h1>' +
        '<p class="domain-body">' + t('domain.body', { seconds: '<span id="domain-left">' + seconds + '</span>' }) + '</p>' +
        '<a class="btn btn-ember domain-go" href="' + redirect + '">' + t('domain.cta') + '</a>' +
        '<div class="domain-fuse"><span></span></div>' +
      '</div>';
    document.body.appendChild(el);
    // 和广告遮罩同一个淡入：不加 is-on 的话 .domain-veil 的 opacity 一直是 0，
    // 皮包站上只剩一层看不见的膜，3 秒里游戏照玩。
    requestAnimationFrame(function () { el.classList.add('is-on'); });
    let left = seconds;
    const tick = setInterval(function () {
      left -= 1;
      const span = document.getElementById('domain-left');
      if (span) span.textContent = String(Math.max(0, left));
      if (left <= 0) clearInterval(tick);
    }, 1000);
  }

  function check() {
    if (isAllowed()) return false;
    const d = cfg();
    const seconds = Math.ceil((d.delayMs || 3000) / 1000);
    if (document.body) veil(seconds, d.redirect);
    else window.addEventListener('DOMContentLoaded', function () { veil(seconds, d.redirect); }, { once: true });
    setTimeout(function () {
      try { location.replace(d.redirect); } catch (e) { location.href = d.redirect; }
    }, d.delayMs || 3000);
    return true;
  }

  return { check: check, isAllowed: isAllowed };
})();
