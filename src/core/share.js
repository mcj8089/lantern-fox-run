// ============================================================================
// 分享卡与分享动作。卡片 1200x675：这一跑的最后画面 + 昵称 + 成绩 + 品牌 +
// 可扫描二维码，全部在本地 canvas 上画出来，不请求任何第三方服务。
// file:// 下没有 http 基址，链接退化为官方页地址，图片下载照常可用。
// ============================================================================
window.G = window.G || {};
G.Core = G.Core || {};

G.Core.share = (function () {
  const W = 1200, H = 675;
  const cfg = function () { return G.config.game; };
  const t = function (k, v) { return G.Core.i18n.t(k, v); };

  // 分享卡上的链接必须是别人能打开的：本地/file/预览域一律写成线上地址。
  function isLive() { return /(^|\.)pipygames\.com$/i.test(location.hostname); }

  function pageUrl() {
    const c = cfg();
    return isLive() ? location.href.split('#')[0] : c.site + c.path;
  }

  function brand() {
    return isLive() ? (location.host + cfg().path) : 'pipygames.com';
  }

  function displayName() {
    const n = G.Core.storage.getNickname();
    return n || (G.Core.i18n.isZh() ? '夜行的狐狸' : 'A night fox');
  }

  function font(size, weight, family) {
    return (weight || 700) + ' ' + size + 'px ' + (family || "'Baloo 2', 'Noto Sans SC', system-ui, sans-serif");
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawBackdrop(ctx, frame) {
    // 底图：这一跑的最后画面；拉远放大 + 压暗，避免和前景文字打架。
    ctx.fillStyle = '#0d1226';
    ctx.fillRect(0, 0, W, H);
    if (frame && frame.width) {
      const scale = Math.max(W / frame.width, H / frame.height) * 1.12;
      const dw = frame.width * scale, dh = frame.height * scale;
      ctx.save();
      ctx.globalAlpha = 0.62;
      ctx.filter = 'blur(7px) saturate(1.05)';
      ctx.drawImage(frame, (W - dw) / 2, (H - dh) / 2, dw, dh);
      ctx.restore();
    } else {
      const street = G.Core.assets.image('assets/images/village-street.webp');
      if (street) ctx.drawImage(street, 0, 0, W, H);
    }
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, 'rgba(8,10,24,0.62)');
    g.addColorStop(0.45, 'rgba(8,10,24,0.30)');
    g.addColorStop(1, 'rgba(6,8,20,0.92)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }

  function drawStats(ctx, s) {
    const top = 300;
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#ffd9a0';
    ctx.font = font(26, 600);
    ctx.fillText((G.Core.i18n.isZh() ? '' : 'BY ') + displayName().toUpperCase(), 72, top);

    ctx.fillStyle = '#fff6e6';
    ctx.font = font(84, 800);
    ctx.fillText(t('game.title'), 72, top + 86);

    const items = [
      { k: t('over.dist'), v: Math.round(s.dist) + ' m' },
      { k: t('over.score'), v: String(Math.round(s.score)) },
      { k: t('over.kills'), v: String(s.kills) },
      { k: t('over.coins'), v: String(s.coins) }
    ];
    const bw = 246, bh = 116, bx = 72, by = top + 122;
    items.forEach(function (it, i) {
      const x = bx + i * (bw + 14);
      ctx.fillStyle = 'rgba(12,14,30,0.62)';
      roundRect(ctx, x, by, bw, bh, 18); ctx.fill();
      ctx.strokeStyle = 'rgba(255,176,84,0.34)'; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = 'rgba(255,232,200,0.66)';
      ctx.font = font(22, 600);
      ctx.fillText(it.k, x + 20, by + 36);
      ctx.fillStyle = '#ffb854';
      ctx.font = font(46, 800);
      ctx.fillText(it.v, x + 20, by + 88);
    });

    ctx.fillStyle = 'rgba(255,246,230,0.82)';
    ctx.font = font(24, 600);
    const zone = t('zone.' + (s.zone || 'gate'));
    ctx.fillText(t('share.cardZone') + '  ' + zone + '   ·   ' + t('menu.best') + ' ' +
                 Math.round(s.bestDist) + ' m', 72, by + bh + 44);
  }

  function drawBranding(ctx) {
    ctx.fillStyle = 'rgba(255,246,230,0.9)';
    ctx.font = font(28, 800);
    ctx.fillText(brand(), 72, H - 52);
    ctx.fillStyle = 'rgba(255,217,160,0.55)';
    ctx.font = font(20, 600);
    ctx.fillText(G.Core.i18n.isZh() ? '浏览器直接开玩 · 无需下载' : 'Free in your browser · no download', 72, H - 24);
  }

  function build(stats, frame) {
    const canvas = document.createElement('canvas');
    canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext('2d');
    drawBackdrop(ctx, frame);
    drawStats(ctx, stats || {});
    drawBranding(ctx);
    try {
      G.Core.qr.draw(ctx, G.Core.qr.generate(pageUrl()), W - 118, H - 118, 4, 2);
    } catch (e) { console.warn('QR skipped:', e.message); }
    // 前景：玩家立绘压在左上，让卡片一眼看出是什么游戏
    const fox = G.Core.assets.image('assets/images/fox-run-3.webp');
    if (fox) {
      const fh = 300, fw = fh * fox.width / fox.height;
      ctx.save();
      ctx.globalAlpha = 0.96;
      ctx.drawImage(fox, W - fw - 60, 26, fw, fh);
      ctx.restore();
    }
    return canvas;
  }

  function toBlob(canvas) {
    return new Promise(function (resolve) {
      if (canvas.toBlob) canvas.toBlob(function (b) { resolve(b); }, 'image/png');
      else resolve(null);
    });
  }

  function download(canvas) {
    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = 'lantern-fox-run-' + Math.round((canvas._dist || 0)) + 'm.png';
    document.body.appendChild(a); a.click(); a.remove();
  }

  const INTENTS = {
    facebook: function (u, x) { return 'https://www.facebook.com/sharer/sharer.php?u=' + encodeURIComponent(u); },
    x:        function (u, x) { return 'https://twitter.com/intent/tweet?text=' + encodeURIComponent(x) + '&url=' + encodeURIComponent(u); },
    whatsapp: function (u, x) { return 'https://api.whatsapp.com/send?text=' + encodeURIComponent(x + ' ' + u); },
    telegram: function (u, x) { return 'https://t.me/share/url?url=' + encodeURIComponent(u) + '&text=' + encodeURIComponent(x); },
    reddit:   function (u, x) { return 'https://www.reddit.com/submit?url=' + encodeURIComponent(u) + '&title=' + encodeURIComponent(x); },
    discord:  function (u, x) { return 'https://discord.com/channels/@me'; },
    weibo:    function (u, x) { return 'https://service.weibo.com/share/share.php?url=' + encodeURIComponent(u) + '&title=' + encodeURIComponent(x); },
    qq:       function (u, x) { return 'https://connect.qq.com/widget/shareqq/index.html?url=' + encodeURIComponent(u) + '&title=' + encodeURIComponent(x); }
  };

  function shareText(stats) {
    const s = stats || {};
    return G.Core.i18n.isZh()
      ? '我在《狐灯夜奔》里把灯笼带到了 ' + Math.round(s.dist || 0) + ' 米，得分 ' + Math.round(s.score || 0) + '。'
      : 'I carried the lantern ' + Math.round(s.dist || 0) + ' m in Lantern Fox Run with ' + Math.round(s.score || 0) + ' points.';
  }

  function openPlatform(id, stats) {
    const url = pageUrl();
    const text = shareText(stats);
    const make = INTENTS[id];
    if (!make) return false;
    const target = make(url, text);
    if (id === 'discord') {
      copy(text + ' ' + url);
      G.UI.toast(t('share.copied'));
      return true;
    }
    const w = window.open(target, '_blank', 'noopener,popup,width=760,height=620');
    if (!w) { copy(url); G.UI.toast(t('share.copied')); }
    G.SDK.track('share', { platform: id });
    return true;
  }

  function copy(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).catch(function () { legacyCopy(text); });
    } else legacyCopy(text);
  }

  function legacyCopy(text) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;top:-1000px;left:-1000px';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } catch (e) {}
    ta.remove();
  }

  function nativeShare(canvas, stats) {
    const text = shareText(stats);
    if (!navigator.share) return Promise.resolve(false);
    return toBlob(canvas).then(function (blob) {
      const file = blob && window.File && blob.type.indexOf('image') === 0
        ? new File([blob], 'lantern-fox-run.png', { type: 'image/png' }) : null;
      if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
        return navigator.share({ title: t('game.title'), text: text, files: [file], url: pageUrl() })
          .then(function () { return true; }).catch(function () { return false; });
      }
      return navigator.share({ title: t('game.title'), text: text, url: pageUrl() })
        .then(function () { return true; }).catch(function () { return false; });
    });
  }

  return {
    build: build, download: download, toBlob: toBlob,
    openPlatform: openPlatform, shareText: shareText,
    nativeShare: nativeShare, copy: copy,
    url: pageUrl, brand: brand, nickname: displayName,
    width: W, height: H, platforms: Object.keys(INTENTS)
  };
})();
