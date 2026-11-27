// ============================================================================
// 玩法指引动画：用真正的游戏素材（白狐、滚石、雪狼、铜钱、火球）在指引页里
// 跑一小段微缩场景，而不是几何图形示意。四个步骤各演一段，自动轮播。
// ============================================================================
window.G = window.G || {};
G.UI = G.UI || {};

G.UI.tutorial = (function () {
  const STEPS = ['jump', 'shoot', 'collect', 'lives'];
  let canvas = null, ctx = null, raf = 0, step = 0, t0 = 0, items = [];
  let running = false;

  function img(p) { return G.Core.assets.image(p); }

  function ground(ctx, w, h, camX) {
    const gy = h - 34;
    const g = ctx.createLinearGradient(0, gy, 0, h);
    g.addColorStop(0, '#f2f7ff'); g.addColorStop(1, '#7c8bb0');
    ctx.fillStyle = g;
    ctx.fillRect(0, gy, w, h - gy);
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let x = 0; x <= w; x += 12) {
      const y = gy - Math.sin((x + camX) * 0.03) * 2.4;
      if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
    return gy;
  }

  function drawFox(ctx, x, y, h, air, tilt) {
    // 和主游戏同一套姿态规则：三帧循环跑在地面，腾空冻在收腿那帧。
    // 原来这里按 camX/7 硬切两张独立插画 = 每 37ms 换一张，是频闪不是跑步。
    const P = G.config.game.player;
    const t = performance.now() / 1000;
    const idx = air ? P.airFrame - 1
      : Math.floor(t / (P.runCycleSec / P.runFrames)) % P.runFrames;
    const art = img('assets/images/fox-run-' + (idx + 1) + '.webp');
    if (!art) return;
    const sq = air ? 0 : Math.sin(t * 6.2832 / P.runCycleSec) * P.runStride;
    const dw = h * art.width / art.height;
    ctx.save();
    ctx.translate(x, y);
    if (tilt) ctx.rotate(tilt);
    ctx.scale(1 - sq * 0.55, 1 + sq);
    if (sq) ctx.rotate(sq * P.runTilt);
    ctx.drawImage(art, -dw / 2, -h, dw, h);
    ctx.restore();
    G.Art.backdrop.ember(ctx, x + dw * 0.24, y - h * 0.5, 5, t);
  }

  function sprite(ctx, path, x, y, h, alpha) {
    const art = img(path);
    if (!art) return;
    const dw = h * art.width / art.height;
    ctx.save();
    if (alpha != null) ctx.globalAlpha = alpha;
    ctx.drawImage(art, x - dw / 2, y - h, dw, h);
    ctx.restore();
  }

  // 每一步是一段 2.4s 的小循环，演完自动切下一步
  function renderStep(i, k, w, h, camX) {
    const gy = ground(ctx, w, h, camX);
    const foxX = w * 0.26;
    const loop = (k % 1);

    if (STEPS[i] === 'jump') {
      const hop = Math.max(0, Math.sin(loop * Math.PI * 2 - 0.5)) * 62;
      const bx = w - loop * (w * 0.9);
      sprite(ctx, 'assets/images/boulder.webp', bx, gy, 46);
      drawFox(ctx, foxX, gy - hop, 74, hop > 8 ? 1 : 0, hop > 8 ? -0.12 : 0);
      hint(w * 0.5, gy - 96, loop < 0.5);
    } else if (STEPS[i] === 'shoot') {
      const ex = w * 0.86;
      sprite(ctx, 'assets/images/wolf.webp', ex, gy, 60);
      const shotT = (loop * 2) % 1;
      if (loop < 0.5) {
        const px = foxX + 26 + shotT * (ex - foxX - 26);
        G.Art.backdrop.ember(ctx, px, gy - 40, 7, shotT * 10);
      } else {
        const puff = (loop - 0.5) * 2;
        G.Art.backdrop.glow(ctx, ex, gy - 34, 26 + puff * 40,
          'rgba(255,224,160,' + (0.85 - puff * 0.8).toFixed(3) + ')',
          'rgba(255,130,45,' + (0.4 - puff * 0.4).toFixed(3) + ')');
        sprite(ctx, 'assets/images/wolf.webp', ex, gy, 60, Math.max(0, 0.6 - puff));
      }
      drawFox(ctx, foxX, gy, 74, 0, 0);
    } else if (STEPS[i] === 'collect') {
      for (let c = 0; c < 4; c++) {
        const tt = (loop + c * 0.16) % 1;
        const cx = w - tt * (w * 0.85);
        const cy = gy - 40 - Math.sin(tt * Math.PI) * 34;
        sprite(ctx, 'assets/images/coin.webp', cx, cy + 26, 30);
        if (c === 1) sprite(ctx, 'assets/images/pouch.webp', cx, cy + 30, 34);
      }
      drawFox(ctx, foxX, gy, 74, 0, 0);
    } else {
      // lives：三次撞击示意，狐火一盏盏灭
      const hit = Math.min(3, Math.floor(loop * 3.6));
      sprite(ctx, 'assets/images/imp.webp', w * 0.78, gy, 58, hit >= 3 ? 0.25 : 1);
      drawFox(ctx, foxX, gy, 74, 0, hit > 2 ? 0.1 : 0);
      for (let f = 0; f < 3; f++) {
        const on = f < (3 - hit);
        ctx.save();
        ctx.globalAlpha = on ? 1 : 0.22;
        G.Art.backdrop.foxFire(ctx, w - 26 - f * 26, 26, 9, on ? '#9fe8ff' : '#4a5570', camX / 60);
        ctx.restore();
      }
    }
  }

  function hint(x, y, on) {
    if (!on) return;
    ctx.save();
    ctx.globalAlpha = 0.85;
    ctx.strokeStyle = '#ffd98a';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x, y + 26);
    ctx.lineTo(x, y);
    ctx.moveTo(x - 8, y + 9);
    ctx.lineTo(x, y);
    ctx.lineTo(x + 8, y + 9);
    ctx.stroke();
    ctx.restore();
  }

  function frame(ts) {
    if (!running) return;
    raf = requestAnimationFrame(frame);
    const w = canvas.width / (Math.min(window.devicePixelRatio || 1, 2));
    const h = canvas.height / (Math.min(window.devicePixelRatio || 1, 2));
    const el = (ts - t0) / 1000;
    const total = STEPS.length * 2.4;
    const cycle = el % total;
    step = Math.floor(cycle / 2.4);
    const k = (cycle % 2.4) / 2.4;
    const camX = el * 190;
    ctx.setTransform(Math.min(window.devicePixelRatio || 1, 2), 0, 0, Math.min(window.devicePixelRatio || 1, 2), 0, 0);
    ctx.clearRect(0, 0, w, h);
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#101733'); sky.addColorStop(1, '#2a2340');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);
    const layer = img('assets/images/village-layer.webp');
    if (layer) {
      // 镜像交替平铺整条天际线，并随场景一起慢滚，别只画左边一小块
      ctx.globalAlpha = 0.42;
      const lh = h * 0.46;
      const lw = lh * layer.width / layer.height;
      const baseY = h * 0.40;
      const first = Math.floor(camX * 0.22 / lw) - 1;
      for (let i = 0; i * lw + first * lw < w + lw; i++) {
        const idx = first + i;
        const x = idx * lw - camX * 0.22;
        ctx.save();
        if (idx & 1) { ctx.translate(x + lw, 0); ctx.scale(-1, 1); ctx.drawImage(layer, 0, baseY - lh * 0.2, lw, lh); }
        else { ctx.drawImage(layer, x, baseY - lh * 0.2, lw, lh); }
        ctx.restore();
      }
      ctx.globalAlpha = 1;
    }
    renderStep(step, k, w, h, camX);
    items.forEach(function (li, i) { li.classList.toggle('is-on', i === step); });
  }

  function attach(host, listItems) {
    detach();
    if (!host) return;
    items = Array.prototype.slice.call(listItems || []);
    canvas = document.createElement('canvas');
    canvas.className = 'guide-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    host.appendChild(canvas);
    ctx = canvas.getContext('2d');
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = host.getBoundingClientRect();
    const cw = Math.max(280, rect.width || 620);
    // 矮屏（手机横屏只有 ~390px 高）下必须给步骤和按钮留出空间
    const chh = Math.round(Math.max(96, Math.min(cw * 0.32, window.innerHeight * 0.30)));
    canvas.style.width = cw + 'px';
    canvas.style.height = chh + 'px';
    canvas.width = Math.round(cw * dpr);
    canvas.height = Math.round(chh * dpr);
    items.forEach(function (li, i) {
      li.addEventListener('click', function () { t0 = performance.now() - i * 2400; });
    });
    running = true;
    t0 = performance.now();
    raf = requestAnimationFrame(frame);
  }

  function detach() {
    running = false;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    canvas = null; ctx = null; items = [];
  }

  return { attach: attach, detach: detach, steps: STEPS };
})();
