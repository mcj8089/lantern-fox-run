// ============================================================================
// 广告调度。config.ads.enabled=false 时这里全部短路，前台不留占位。
// 频控（每会话上限 / 最小间隔 / 激励冷却）集中在这里，真实网络以后接进
// G.SDK.showAd 即可，玩法代码不用动。mock 通道只给本地 QA 走通整条链路。
// ============================================================================
window.G = window.G || {};
G.Core = G.Core || {};

G.Core.ads = (function () {
  function cfg() { return G.config.ads || { enabled: false, placements: {}, channels: {} }; }
  let sessionCount = 0, lastAt = 0, lastRewardAt = 0;

  function enabled() { return !!cfg().enabled; }
  function channel() {
    const c = cfg().channels || {};
    if (c.pipy && c.pipy.enabled) return 'pipy';
    if (c.y8bridge && c.y8bridge.enabled) return 'y8bridge';
    if (c.mock && c.mock.enabled) return 'mock';
    return 'none';
  }

  function canShow(id, type) {
    if (!enabled()) return false;
    const f = cfg().frequency || {};
    const now = performance.now() / 1000;
    if (!(cfg().placements || {})[id]) return false;
    if (type === 'banner') return true;
    if (f.perSessionMax && sessionCount >= f.perSessionMax) return false;
    if (f.minGapSec && lastAt && now - lastAt < f.minGapSec) return false;
    // lastRewardAt 必须带真值判断：会话开始时它是 0，少了这一段，
    // 开场 90 秒内激励位永远判不可用，玩家第一次死亡就没有「看广告续命」这条路。
    if (type === 'rewarded' && f.rewardCooldownSec && lastRewardAt && now - lastRewardAt < f.rewardCooldownSec) return false;
    return true;
  }

  function interlude(label, seconds, done) {
    const t = G.Core.i18n.t;
    const veil = document.createElement('div');
    veil.className = 'ad-veil';
    veil.setAttribute('role', 'dialog');
    veil.setAttribute('aria-label', label);
    veil.innerHTML =
      '<div class="ad-card">' +
        '<div class="ad-lantern"><span class="ad-flame"></span></div>' +
        '<p class="ad-eyebrow">' + label + '</p>' +
        '<p class="ad-note">Lantern Fox Run</p>' +
        '<button class="btn btn-ghost ad-skip" disabled>' + t('ads.close') + ' · ' + seconds + '</button>' +
      '</div>';
    document.body.appendChild(veil);
    requestAnimationFrame(function () { veil.classList.add('is-on'); });
    const btn = veil.querySelector('.ad-skip');
    let left = seconds;
    const timer = setInterval(function () {
      left -= 1;
      btn.textContent = t('ads.close') + ' · ' + Math.max(0, left);
      if (left <= 0) { clearInterval(timer); btn.disabled = false; btn.focus(); }
    }, 1000);
    btn.addEventListener('click', function () {
      clearInterval(timer);
      veil.classList.add('is-off');
      setTimeout(function () { if (veil.parentNode) veil.remove(); if (done) done(); }, 340);
    });
  }

  function show(placementId, opts) {
    const o = opts || {};
    const p = (cfg().placements || {})[placementId];
    if (!p || !canShow(placementId, p.type)) { if (o.onClose) o.onClose(false); return false; }
    sessionCount += 1;
    lastAt = performance.now() / 1000;
    if (p.type === 'rewarded') lastRewardAt = lastAt;

    // 托管页才走 SDK；G.SDK.showAd 在没有托管时又会回落回这里，
    // 所以必须用 isHosted 断环，否则两个 show 互相调用直到栈溢出。
    if (channel() !== 'mock' && G.SDK && G.SDK.isHosted && G.SDK.isHosted()) {
      G.SDK.showAd(placementId, { onReward: o.onReward, onClose: o.onClose });
      return true;
    }
    if (channel() === 'mock') {
      interlude(G.Core.i18n.t('ads.label'), p.type === 'rewarded' ? 5 : 3, function () {
        if (o.onReward && p.type === 'rewarded') o.onReward(true);
        if (o.onClose) o.onClose(true);
      });
      return true;
    }
    if (o.onClose) o.onClose(false);
    return false;
  }

  // 激励入口是否可用——托管侧的频控问这个，本地结算页始终给一次续命。
  function rewardAvailable() {
    return canShow('revive', 'rewarded');
  }

  return {
    enabled: enabled, canShow: canShow, show: show, channel: channel,
    rewardAvailable: rewardAvailable
  };
})();
