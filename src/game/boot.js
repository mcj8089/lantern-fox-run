// ============================================================================
// 引导：按依赖顺序装载模块 -> 等托管 SDK（失败则回落到随包的 sdk/ 源码）->
// 预载素材 -> 起引擎 -> 出菜单。单文件构建时 window.__LFR_INLINE__ 短路装载器。
// 任何一步失败都不能白屏：兜底把错误写在加载页上。
// ============================================================================
(function () {
  const MODULES = [
    './config/game.config.js',
    './config/levels.js',
    './config/locales.js',
    './config/domains.config.js',
    './config/ads.config.js',
    './src/core/i18n.js',
    './src/core/storage.js',
    './src/core/assets.js',
    './src/core/audio.js',
    './src/core/qrcode.js',
    './src/core/ads.js',
    './src/core/domainlock.js',
    './src/core/share.js',
    './src/art/backdrop.js',
    './src/game/score.js',
    './src/game/entities.js',
    './src/game/director.js',
    './src/game/engine.js',
    './src/ui/tutorial.js',
    './src/ui/ui.js'
  ];

  function loadScript(src) {
    return new Promise(function (resolve) {
      const el = document.createElement('script');
      el.src = new URL(src, document.baseURI).href;
      el.async = false;
      el.onload = function () { resolve(true); };
      el.onerror = function () { console.warn('Module failed:', src); resolve(false); };
      document.body.appendChild(el);
    });
  }

  async function loadModules() {
    for (let i = 0; i < MODULES.length; i++) await loadScript(MODULES[i]);
  }

  // 托管 SDK 在 index.html 里同步引入；这里只等它就绪，超时则用随包源码兜底。
  function ensureHostedSdk() {
    if (window.GameSDK) return Promise.resolve(true);
    return new Promise(function (resolve) {
      let settled = false;
      const finish = function (ok) { if (!settled) { settled = true; resolve(ok); } };
      window.addEventListener('gamesdk:ready', function () { finish(true); }, { once: true });
      const s = document.createElement('script');
      s.src = new URL('./sdk/pipysdk.js', document.baseURI).href;
      s.onload = function () { finish(!!window.GameSDK); };
      s.onerror = function () { finish(false); };
      document.head.appendChild(s);
      setTimeout(function () { finish(!!window.GameSDK); }, 2500);
    });
  }

  // 把 window.GameSDK 接到 G.SDK，并对游戏依赖的高层门面方法做安全兜底。
  // 不同来源的 SDK（线上托管版 / 随包 sdk/pipysdk.js / 极端未加载）暴露的方法
  // 不完全一致：托管版可能有完整门面，随包精简版只有 init/track。
  // 这里「只补缺、不覆盖」——已有方法原样保留，缺失的用安全实现补齐，
  // 保证本地离线也能正常起游戏、不白屏。
  function wireSdk() {
    const w = window;
    const sdk = w.GameSDK || null;
    w.G = w.G || {};
    w.G.SDK = sdk;

    // 极端兜底：托管脚本与随包脚本都失败，SDK 完全没加载。
    // 给一个纯 no-op 桩，保证游戏仍能起、不白屏（无埋点 / 无广告 / 无域名锁）。
    if (!sdk) {
      w.G.SDK = {
        init: function () {},
        ready: function () { return this; },
        domainCheck: function () { return { allowed: true }; },
        isHosted: function () { return false; },
        startRun: function () {},
        endRun: function () {},
        revive: function () {},
        showAd: function (id, o) { if (o && o.onClose) o.onClose(false); return Promise.resolve(false); },
        track: function () {}
      };
      return;
    }

    // 高层门面补齐：只补缺、不覆盖。
    const prot = sdk.protect;
    const adsMgr = sdk.ads;
    const gap = {
      ready: function () { return sdk; },
      domainCheck: function () {
        try {
          if (prot && typeof prot.guardDomain === 'function') return prot.guardDomain(null);
          if (prot && typeof prot.checkDomain === 'function') return prot.checkDomain();
        } catch (e) { /* 域名检查失败不应阻断游戏 */ }
        return { allowed: true };
      },
      isHosted: function () {
        try {
          const h = (location.hostname || '').toLowerCase();
          if (h.indexOf('pipygames.com') !== -1) return true;
          if (typeof sdk.isHosted === 'function') return sdk.isHosted();
        } catch (e) {}
        return false;
      },
      startRun: function (p) { return sdk.trackStart ? sdk.trackStart(p) : sdk.track('start', p || {}); },
      endRun: function (p) { return sdk.track('end', p || {}); },
      revive: function (v) { return sdk.trackRevive ? sdk.trackRevive(v) : sdk.track('revive', { ok: !!v }); },
      showAd: function (id, o) {
        try { if (adsMgr && typeof adsMgr.show === 'function') return adsMgr.show(id, o); } catch (e) {}
        if (o && typeof o.onClose === 'function') o.onClose(false);
        return Promise.resolve(false);
      }
    };
    for (const k in gap) {
      if (typeof sdk[k] !== 'function') sdk[k] = gap[k];
    }
  }

  function t(key, vars) {
    return window.G && G.Core && G.Core.i18n ? G.Core.i18n.t(key, vars) : key;
  }

  function delay(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  function setLoaderCopy() {
    const title = document.querySelector('.loader-title');
    const sub = document.querySelector('.loader-sub');
    const label = document.getElementById('loader-label');
    if (title) title.textContent = t('loading.title');
    if (sub) sub.textContent = t('game.subtitle');
    if (label) label.textContent = t('loading.hint');
  }

  function hideLoader() {
    const loader = document.getElementById('loader');
    if (!loader) return;
    loader.classList.add('is-done');
    loader.setAttribute('aria-hidden', 'true');
    // 加载层移除后焦点会掉回 body；内嵌时不补这一脚，玩家不点画面就按不动键盘
    if (G.Game.engine.grabFocus) G.Game.engine.grabFocus();
    setTimeout(function () { loader.remove(); if (G.Game.engine.grabFocus) G.Game.engine.grabFocus(); }, 900);
  }

  function progress(done, total) {
    const bar = document.getElementById('loader-bar');
    const label = document.getElementById('loader-label');
    const pct = Math.round((done / total) * 100);
    if (bar) bar.style.width = pct + '%';
    if (label && pct < 100) label.textContent = t('loading.assets');
  }

  async function preloadAll() {
    const started = Date.now();
    await G.Core.assets.preload(progress);
    const wait = Math.max(0, 900 - (Date.now() - started));
    if (wait) await delay(wait);
    const bar = document.getElementById('loader-bar');
    if (bar) bar.style.width = '100%';
    const tips = ['loading.tip1', 'loading.tip2', 'loading.tip3'];
    const label = document.getElementById('loader-label');
    if (label) label.textContent = t(tips[Math.floor(Math.random() * tips.length)]);
  }

  let booted = false;

  async function boot() {
    if (booted) return;
    booted = true;
    if (!window.__LFR_INLINE__) await loadModules();
    setLoaderCopy();
    await ensureHostedSdk();
    wireSdk();
    G.SDK.init();
    G.SDK.domainCheck();
    G.UI.init();
    await preloadAll();
    G.Game.engine.init(document.getElementById('stage'));
    G.UI.show('home');
    G.Core.audio.music('bgm_night');
    G.SDK.ready();
    if (G.Core.assets.failed().length) G.UI.toast(t('err.assets'));
    hideLoader();
  }

  function fatal(err) {
    console.error(err);
    const label = document.getElementById('loader-label');
    if (label) label.textContent = t('loading.failed');
    const card = document.querySelector('.loader-inner');
    if (card) card.classList.add('is-failed');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { boot().catch(fatal); }, { once: true });
  } else {
    boot().catch(fatal);
  }
})();
