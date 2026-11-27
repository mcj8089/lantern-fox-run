// ============================================================================
// 背景与氛围层：夜空 → 村庄天际线（镜像平铺）→ 道具 → 雪地 → 粒子。
// 每段路（zone）换的是内容：天际线透明度、雾色、氛围粒子种类都不同。
// 所有绘制都在 1280x720 逻辑坐标里，缩放交给 engine 的 transform。
// ============================================================================
window.G = window.G || {};
G.Art = G.Art || {};

G.Art.backdrop = (function () {
  const cfg = function () { return G.config.game; };
  const img = function (p) { return G.Core.assets.image(p); };

  // ------------------------------------------------------------ 星空 ----
  const stars = (function () {
    const out = [];
    let seed = 20261101;
    function rnd() { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }
    for (let i = 0; i < 120; i++) {
      out.push({ x: rnd() * 1280, y: rnd() * 330, r: 0.6 + rnd() * 1.5, p: rnd() * 6.28, s: 0.4 + rnd() * 1.4 });
    }
    return out;
  })();

  function drawSky(ctx, camX, zone, time) {
    const sky = img('assets/images/bg-sky.webp');
    const w = 1280, h = 720;
    if (sky) {
      // 镜像交替平铺：这张天空左右边缘颜色不同，正反面拼接才不会出现接缝
      const tw = w, par = 0.035;
      const first = Math.floor((camX * par) / tw) - 1;
      ctx.globalAlpha = zone.skyAlpha == null ? 1 : zone.skyAlpha;
      for (let i = 0; i < 4; i++) {
        const idx = first + i;
        const x = idx * tw - camX * par;
        ctx.save();
        if (idx & 1) { ctx.translate(x + tw, 0); ctx.scale(-1, 1); ctx.drawImage(sky, 0, 0, tw, h); }
        else { ctx.drawImage(sky, x, 0, tw, h); }
        ctx.restore();
      }
      ctx.globalAlpha = 1;
    } else {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#070b1c'); g.addColorStop(0.6, '#141d3a'); g.addColorStop(1, '#241a2e');
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    }
    // 星点闪烁叠在照片感夜空上，让远景有呼吸
    ctx.save();
    for (let i = 0; i < stars.length; i++) {
      const s = stars[i];
      const a = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(time * s.s + s.p));
      ctx.globalAlpha = a * 0.7;
      ctx.fillStyle = '#ffeccc';
      ctx.beginPath();
      ctx.arc(((s.x - camX * 0.012) % 1280 + 1280) % 1280, s.y, s.r, 0, 6.2832);
      ctx.fill();
    }
    ctx.restore();
  }

  // -------------------------------------------------- 村庄天际线 ----
  function drawVillageLayer(ctx, camX, zone) {
    const layer = img('assets/images/village-layer.webp');
    if (!layer) return;
    const targetH = 300;
    const tw = Math.round(layer.width * targetH / layer.height);
    const par = 0.26;
    const baseY = cfg().world.groundY + 16;
    ctx.save();
    ctx.globalAlpha = 0.96;
    const first = Math.floor((camX * par) / tw) - 1;
    const span = Math.ceil(1280 / tw) + 3;
    for (let i = 0; i < span; i++) {
      const idx = first + i;
      const x = idx * tw - camX * par;
      ctx.save();
      // 镜像交替：同一张图正反面拼接，接缝看不出来
      if (idx & 1) { ctx.translate(x + tw, 0); ctx.scale(-1, 1); ctx.drawImage(layer, 0, baseY - targetH, tw, targetH); }
      else { ctx.drawImage(layer, x, baseY - targetH, tw, targetH); }
      ctx.restore();
    }
    ctx.restore();
    // 村庄灯火的暖雾
    const fog = zone.fog || 'rgba(160,190,235,0.10)';
    const g = ctx.createLinearGradient(0, baseY - targetH, 0, baseY + 40);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, fog);
    ctx.fillStyle = g;
    ctx.fillRect(0, baseY - targetH, 1280, targetH + 40);
  }

  // ------------------------------------------------------ 雪地 ----
  function drawGround(ctx, camX) {
    const gy = cfg().world.groundY;
    const w = 1280;
    ctx.save();
    // 压实雪体
    const g = ctx.createLinearGradient(0, gy - 8, 0, 720);
    g.addColorStop(0, '#e9f1fb');
    g.addColorStop(0.22, '#c3d3ea');
    g.addColorStop(1, '#5d6b91');
    ctx.fillStyle = g;
    ctx.fillRect(0, gy, w, 720 - gy);

    // 起伏的雪棱（两条不同频率，滚动速度略不同）
    function drift(offset, amp, yBase, color, alpha) {
      ctx.beginPath();
      ctx.moveTo(0, 720);
      ctx.lineTo(0, yBase);
      for (let x = 0; x <= w; x += 16) {
        const y = yBase - Math.sin((x + offset) * 0.011) * amp - Math.sin((x + offset) * 0.0037) * amp * 0.6;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(w, 720);
      ctx.closePath();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = color;
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    drift(camX * 0.55, 7, gy + 16, '#f6faff', 0.55);
    drift(camX, 5, gy + 3, '#ffffff', 0.9);

    // 雪面冷光边缘
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let x = 0; x <= w; x += 16) {
      const y = gy + 3 - Math.sin((x + camX) * 0.011) * 5 - Math.sin((x + camX) * 0.0037) * 3;
      if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // 被灯笼照暖的雪面 + 很淡的压实痕迹（重了就变成泥地）
    ctx.fillStyle = 'rgba(255,196,132,0.09)';
    for (let i = -1; i < 14; i++) {
      const x = ((i * 214 - camX * 1.0) % 1408 + 1408) % 1408 - 64;
      ctx.beginPath();
      ctx.ellipse(x, gy + 22 + (i % 3) * 11, 62, 7, 0, 0, 6.2832);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(88,108,150,0.11)';
    for (let i = -1; i < 22; i++) {
      const x = ((i * 127 - camX * 1.0) % 1408 + 1408) % 1408 - 40;
      ctx.beginPath();
      ctx.ellipse(x, gy + 40 + (i % 4) * 11, 9, 2.4, 0, 0, 6.2832);
      ctx.fill();
    }
    ctx.restore();
  }

  // -------------------------------------------------- 氛围粒子 ----
  G.Art.ambient = (function () {
    let kind = 'snow';
    const parts = [];

    function spawn(p, fresh) {
      const r = Math.random;
      p.x = r() * 1400 - 60;
      p.y = fresh ? r() * 720 : -20 - r() * 60;
      p.z = 0.35 + r() * 0.9;
      p.r = 1 + r() * 3;
      p.a = 0.25 + r() * 0.6;
      p.ph = r() * 6.2832;
      p.vy = 26 + r() * 70;
      p.vx = -18 - r() * 40;
      p.spin = (r() - 0.5) * 3;
      return p;
    }

    function setKind(next) {
      if (next === kind) return;
      kind = next;
      parts.length = 0;
      const n = next === 'blizzard' ? 150 : next === 'ember' ? 60 : next === 'lantern' ? 34 : cfg().fx.snowCount;
      for (let i = 0; i < n; i++) parts.push(spawn({}, true));
    }

    function update(dt, scroll) {
      for (let i = 0; i < parts.length; i++) {
        const p = parts[i];
        p.ph += dt * 2;
        const wind = kind === 'blizzard' ? -230 : kind === 'ember' ? -120 : -40;
        p.x += (p.vx + wind - scroll * 0.12 * p.z) * dt;
        p.y += p.vy * p.z * dt * (kind === 'ember' ? -0.55 : 1);
        if (p.x < -40 || p.y > 740 || p.y < -80) spawn(p, false);
        if (kind === 'ember' && p.y < -30) { p.y = 720 + Math.random() * 40; p.x = Math.random() * 1400; }
      }
    }

    function draw(ctx, time) {
      ctx.save();
      for (let i = 0; i < parts.length; i++) {
        const p = parts[i];
        if (kind === 'ember') {
          const a = p.a * (0.55 + 0.45 * Math.sin(time * 3 + p.ph));
          ctx.globalAlpha = Math.max(0, a);
          const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r * 5);
          g.addColorStop(0, 'rgba(255,214,140,0.95)');
          g.addColorStop(0.45, 'rgba(255,132,48,0.55)');
          g.addColorStop(1, 'rgba(255,90,30,0)');
          ctx.fillStyle = g;
          ctx.beginPath(); ctx.arc(p.x, p.y, p.r * 5, 0, 6.2832); ctx.fill();
        } else if (kind === 'lantern') {
          ctx.globalAlpha = p.a * 0.85;
          const s = p.r * 2.6;
          const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, s * 3.2);
          g.addColorStop(0, 'rgba(255,228,168,0.9)');
          g.addColorStop(0.5, 'rgba(255,150,60,0.28)');
          g.addColorStop(1, 'rgba(255,120,40,0)');
          ctx.fillStyle = g;
          ctx.beginPath(); ctx.arc(p.x, p.y, s * 3.2, 0, 6.2832); ctx.fill();
          ctx.fillStyle = 'rgba(255,240,210,0.95)';
          ctx.fillRect(p.x - s * 0.4, p.y - s * 0.6, s * 0.8, s * 1.2);
        } else {
          ctx.globalAlpha = p.a;
          ctx.fillStyle = kind === 'blizzard' ? '#ffffff' : 'rgba(238,246,255,0.95)';
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r * (kind === 'blizzard' ? 1.15 : 1), 0, 6.2832);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    setKind('snow');
    return { update: update, draw: draw, setKind: setKind, kind: function () { return kind; }, count: function () { return parts.length; } };
  })();

  // ---------------------------------------------------- 小工具 ----
  function glow(ctx, x, y, r, inner, outer) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, inner);
    g.addColorStop(0.5, outer);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r, 0, 6.2832); ctx.fill();
  }

  // 玩家手里/身后的火种，以及 HUD 的狐火图标共用
  function ember(ctx, x, y, r, time) {
    const f = 0.86 + 0.14 * Math.sin(time * 11 + x * 0.05);
    glow(ctx, x, y, r * 3.1 * f, 'rgba(255,240,200,0.95)', 'rgba(255,140,45,0.55)');
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = '#fff4d6';
    ctx.beginPath();
    ctx.moveTo(0, -r * 1.5 * f);
    ctx.quadraticCurveTo(r * 0.95, -r * 0.2, 0, r);
    ctx.quadraticCurveTo(-r * 0.95, -r * 0.2, 0, -r * 1.5 * f);
    ctx.fill();
    ctx.restore();
  }

  function foxFire(ctx, x, y, r, hue, time) {
    const f = 0.9 + 0.1 * Math.sin(time * 6 + x);
    glow(ctx, x, y, r * 2.6, 'rgba(210,245,255,0.95)', 'rgba(90,170,255,0.5)');
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, f);
    ctx.fillStyle = hue;
    ctx.beginPath();
    ctx.moveTo(0, -r * 1.7);
    ctx.quadraticCurveTo(r, 0, 0, r * 1.2);
    ctx.quadraticCurveTo(-r, 0, 0, -r * 1.7);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.9);
    ctx.quadraticCurveTo(r * 0.42, 0, 0, r * 0.7);
    ctx.quadraticCurveTo(-r * 0.42, 0, 0, -r * 0.9);
    ctx.fill();
    ctx.restore();
  }

  return { drawSky: drawSky, drawVillageLayer: drawVillageLayer, drawGround: drawGround, ember: ember, foxFire: foxFire, glow: glow };
})();
