// ============================================================================
// 资源加载。普通构建从 assets/ 取文件；单文件构建会把 window.__LFR_ASSETS__
// （路径 -> data URI）注入进来，之后每次查询自动走内嵌副本。
// 任何一张图加载失败都不会中断游戏：记入 missing，渲染层退化为纯色剪影。
// ============================================================================
window.G = window.G || {};
G.Core = G.Core || {};

G.Core.assets = (function () {
  const embedded = window.__LFR_ASSETS__ || {};
  const resolved = {};
  const pending = {};
  const missing = [];

  const IMAGES = [
    'assets/images/bg-sky.webp',
    'assets/images/village-street.webp',
    'assets/images/village-layer.webp',
    'assets/images/fox-run-1.webp',
    'assets/images/fox-run-2.webp',
    'assets/images/fox-run-3.webp',
    'assets/images/wolf.webp',
    'assets/images/imp.webp',
    'assets/images/ronin.webp',
    'assets/images/crow.webp',
    'assets/images/oni.webp',
    'assets/images/boulder.webp',
    'assets/images/ice-pillar.webp',
    'assets/images/coin.webp',
    'assets/images/pouch.webp',
    'assets/images/lantern.webp',
    'assets/images/crate.webp',
    'assets/images/pine.webp',
    'assets/images/torii.webp',
    'assets/images/shrine.webp'
  ];

  const AUDIO = [
    'jump', 'shot', 'hit', 'kill', 'coin', 'pouch', 'lantern',
    'hurt', 'gameover', 'ui', 'start', 'combo',
    'bgm_night', 'bgm_pass'
  ].map(function (n) { return 'assets/audio/' + n + '.wav'; });

  function url(path) { return embedded[path] || path; }
  function name(path) { return path.replace(/^.*\//, '').replace(/\.\w+$/, ''); }
  function list() { return IMAGES.concat(AUDIO.filter(function (p) { return /\.wav$/.test(p); })); }
  function isEmbedded() { return Object.keys(embedded).length > 0; }

  function loadImage(path) {
    if (resolved[path]) return Promise.resolve(resolved[path]);
    if (pending[path]) return pending[path];
    pending[path] = new Promise(function (resolve, reject) {
      const img = new Image();
      img.decoding = 'async';
      img.onload = function () { resolved[path] = img; resolve(img); };
      img.onerror = function () { reject(new Error('Image failed: ' + path)); };
      img.src = url(path);
    });
    return pending[path];
  }

  function image(path) { return resolved[path] || null; }
  function byName(n) {
    for (const p in resolved) if (name(p) === n) return resolved[p];
    return null;
  }
  function failed() { return missing.slice(); }

  function preload(onProgress) {
    const paths = IMAGES.slice();
    let done = 0;
    return Promise.all(paths.map(function (path) {
      return loadImage(path).then(function (img) {
        done += 1;
        if (onProgress) onProgress(done, paths.length, path);
        return img;
      }).catch(function (err) {
        done += 1;
        missing.push(path);
        console.warn(err.message);
        if (onProgress) onProgress(done, paths.length, path);
        return null;
      });
    })).then(function () { return paths.length; });
  }

  return {
    url: url, name: name, image: image, byName: byName,
    loadImage: loadImage, preload: preload, list: list,
    failed: failed, embedded: isEmbedded(),
    images: IMAGES, audioPaths: AUDIO
  };
})();
