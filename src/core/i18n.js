// ============================================================================
// i18n: flat-key lookup against config/locales.js.
// Language comes from config/game.config.js only; there is no in-game switch.
// ============================================================================
window.G = window.G || {};
G.Core = G.Core || {};

G.Core.i18n = (function () {
  const tables = (window.G.config && window.G.config.locales) || { en: {}, zh: {} };
  const fallback = tables.en || {};
  const configured = (window.G.config.game && window.G.config.game.defaultLang) || 'en';
  let lang = configured === 'zh' ? 'zh' : 'en';

  function raw(key) {
    const table = tables[lang] || fallback;
    if (table && table[key] != null) return table[key];
    if (fallback && fallback[key] != null) return fallback[key];
    return null;
  }

  function t(key, vars) {
    let s = raw(key);
    if (s == null) return key;
    if (vars) {
      Object.keys(vars).forEach(function (k) {
        s = s.split('{' + k + '}').join(String(vars[k]));
      });
    }
    return s;
  }

  function setDocumentLanguage() {
    document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
    const title = t('meta.title');
    document.title = title;
    const desc = document.querySelector('meta[name="description"]');
    if (desc) desc.setAttribute('content', t('meta.description'));
    const ogTitle = document.querySelector('meta[property="og:title"]');
    if (ogTitle) ogTitle.setAttribute('content', title);
    const ogDesc = document.querySelector('meta[property="og:description"]');
    if (ogDesc) ogDesc.setAttribute('content', t('meta.description'));
  }

  // Fill any element carrying data-i18n / data-i18n-attr in a subtree.
  function apply(root) {
    const scope = root || document;
    scope.querySelectorAll('[data-i18n]').forEach(function (el) {
      el.textContent = t(el.getAttribute('data-i18n'));
    });
    scope.querySelectorAll('[data-i18n-html]').forEach(function (el) {
      el.innerHTML = t(el.getAttribute('data-i18n-html'));
    });
    scope.querySelectorAll('[data-i18n-aria]').forEach(function (el) {
      el.setAttribute('aria-label', t(el.getAttribute('data-i18n-aria')));
    });
  }

  setDocumentLanguage();

  return {
    t: t,
    raw: raw,
    lang: function () { return lang; },
    isZh: function () { return lang === 'zh'; },
    apply: apply
  };
})();
