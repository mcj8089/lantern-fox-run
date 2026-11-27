// ============================================================================
// 场上实体：妖怪 / 障碍 / 拾取 / 火球 / 特效粒子 / 路边道具。
// 全部用屏幕坐标：x 随世界滚动左移，敌人自己的速度叠加在滚动之上。
// 出怪逻辑不在这里，见 G.Game.director。
// ============================================================================
window.G = window.G || {};
G.Game = G.Game || {};

G.Game.entities = (function () {
  const DEF = function () { return G.config.entities; };
  const W = function () { return G.config.game.world; };

  let live = [];    // 敌人 + 障碍 + 拾取
  let shots = [];   // 玩家火球
  let fx = [];      // 粒子与飘字
  let props = [];   // 路边装饰（不参与碰撞）

  function reset() { live.length = 0; shots.length = 0; fx.length = 0; props.length = 0; }

  function box(type, x, y) {
    const d = DEF()[type];
    return {
      kind: d.kind, type: type, def: d,
      w: d.w, h: d.h, x: x, y: y,
      vx: 0, vy: 0, t: 0, dead: false, hp: d.hp || 1,
      flash: 0, bob: Math.random() * 6.28, phase: Math.random() * 6.28
    };
  }

  // ---------------------------------------------------------- 生成 ----
  function spawnEnemy(type, run) {
    const d = DEF()[type];
    const e = box(type, 1300 + d.w, 0);
    if (d.lane === 'air') {
      e.y = W().groundY - d.h - (d.lift || 150);
      e.air = true;
    } else {
      e.y = W().groundY - d.h;
    }
    e.vx = -(W().scrollSpeed + (d.speed || 0));
    e.speed = d.speed || 0;
    live.push(e);
    return e;
  }

  function spawnHazard(type, run) {
    const d = DEF()[type];
    const e = box(type, 1320 + d.w, W().groundY - d.h);
    e.vx = -W().scrollSpeed;
    e.solid = true;
    live.push(e);
    return e;
  }

  function spawnPickup(type, x, y) {
    const d = DEF()[type];
    const e = box(type, x == null ? 1320 : x, y == null ? W().groundY - d.h - 46 : y);
    e.vx = -W().scrollSpeed;
    live.push(e);
    return e;
  }

  // 一串铜钱排成跳跃弧线，引导玩家起跳（参考原型的 coin arc 布局）
  function spawnCoinArc(run, count, high) {
    const n = count || 5;
    const step = 74;
    const baseY = W().groundY - DEF().coin.h - (high ? 150 : 44);
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      const lift = Math.sin(t * Math.PI) * (high ? 120 : 86);
      spawnPickup('coin', 1300 + i * step, baseY - lift);
    }
  }

  function spawnProp(type, x, run) {
    const d = DEF()[type];
    const p = box(type, x, 0);
    p.par = type === 'pine' || type === 'shrine' ? 0.62 : 0.72;
    // 道具是路边景，基线抬到雪面之上，由雪地层盖住底部，避免和跑道上白狐重叠
    p.y = W().groundY - d.h - 26;
    p.vx = -W().scrollSpeed * p.par;
    props.push(p);
    return p;
  }

  function fire(x, y, dir) {
    const a = G.config.game.ammo;
    shots.push({ x: x, y: y, r: a.projectileR, vx: a.projectileSpeed * (dir || 1), life: a.projectileLife, t: 0, trail: [] });
  }

  // ---------------------------------------------------------- 特效 ----
  function burst(x, y, kind, amount) {
    const n = amount || 14;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.2832;
      const sp = 60 + Math.random() * 260;
      fx.push({
        kind: kind, x: x, y: y,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 60,
        life: 0.34 + Math.random() * 0.42, t: 0,
        r: kind === 'snow' ? 2 + Math.random() * 4 : 2 + Math.random() * 3.4,
        spin: (Math.random() - 0.5) * 8
      });
    }
  }

  function popText(x, y, text, color, size) {
    fx.push({ kind: 'text', x: x, y: y, vx: -26, vy: -96, life: 0.95, t: 0, text: text, color: color || '#ffd98a', r: size || 26 });
  }

  function ring(x, y, color) {
    fx.push({ kind: 'ring', x: x, y: y, vx: -W().scrollSpeed * 0.35, vy: 0, life: 0.42, t: 0, r: 10, color: color || '#ffb854' });
  }

  // ---------------------------------------------------------- 更新 ----
  function update(dt, run) {
    const scroll = W().scrollSpeed;

    for (let i = live.length - 1; i >= 0; i--) {
      const e = live[i];
      e.t += dt;
      e.x += e.vx * dt;
      if (e.kind === 'enemy') {
        if (e.air) {
          e.y += Math.sin(e.t * 4.6 + e.phase) * 34 * dt - 16 * dt;
          e.y = Math.min(W().groundY - e.h - 34, Math.max(210, e.y));
        } else {
          e.y = W().groundY - e.h + Math.abs(Math.sin(e.t * 9)) * -4;
        }
      } else if (e.kind === 'pickup') {
        e.y += Math.sin(e.t * 3.4 + e.bob) * 22 * dt;
      }
      if (e.flash > 0) e.flash -= dt * 3.4;
      if (e.x + e.w < -60 || e.dead) live.splice(i, 1);
    }

    for (let i = shots.length - 1; i >= 0; i--) {
      const s = shots[i];
      s.t += dt;
      s.trail.push({ x: s.x, y: s.y });
      if (s.trail.length > 7) s.trail.shift();
      s.x += s.vx * dt;
      s.y += Math.sin(s.t * 12) * 8 * dt;
      if (s.t > s.life || s.x > 1400) shots.splice(i, 1);
    }

    for (let i = fx.length - 1; i >= 0; i--) {
      const p = fx[i];
      p.t += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind !== 'text' && p.kind !== 'ring') p.vy += 620 * dt;
      if (p.kind === 'ring') p.r += 260 * dt;
      if (p.t > p.life) fx.splice(i, 1);
    }

    for (let i = props.length - 1; i >= 0; i--) {
      const p = props[i];
      p.t += dt;
      p.x += p.vx * dt;
      if (p.x + p.w < -80) props.splice(i, 1);
    }
  }

  // ---------------------------------------------------------- 绘制 ----
  function shadow(ctx, e, scale) {
    const d = DEF()[e.type];
    if (e.kind === 'prop') return;
    ctx.save();
    ctx.globalAlpha = 0.30;
    ctx.fillStyle = '#1b2140';
    ctx.beginPath();
    ctx.ellipse(e.x + e.w / 2, W().groundY + 12, e.w * 0.42 * (scale || 1), 9, 0, 0, 6.2832);
    ctx.fill();
    ctx.restore();
  }

  function drawSprite(ctx, e, flip) {
    const art = G.Core.assets.image(e.def.src);
    ctx.save();
    if (!art) {
      // 素材缺失时的兜底：只画一个可辨识的剪影，不让游戏崩
      ctx.fillStyle = e.kind === 'enemy' ? 'rgba(180,60,60,0.85)'
        : e.kind === 'hazard' ? 'rgba(120,150,200,0.85)' : 'rgba(255,200,90,0.9)';
      ctx.beginPath(); ctx.arc(e.x + e.w / 2, e.y + e.h / 2, Math.min(e.w, e.h) / 2, 0, 6.2832); ctx.fill();
      ctx.restore();
      return;
    }
    // 铜钱只有一张正面图，用横向压缩模拟翻面旋转
    const spin = e.type === 'coin' ? Math.max(0.18, Math.abs(Math.cos(e.t * 3.1 + e.bob))) : 1;
    ctx.translate(e.x + e.w / 2, e.y + e.h / 2);
    if (flip) ctx.scale(-spin, 1); else ctx.scale(spin, 1);
    ctx.drawImage(art, -e.w / 2, -e.h / 2, e.w, e.h);
    if (e.flash > 0) {
      ctx.globalCompositeOperation = 'source-atop';
      ctx.globalAlpha = Math.min(0.75, e.flash);
      ctx.fillStyle = '#fff1cf';
      ctx.fillRect(-e.w / 2, -e.h / 2, e.w, e.h);
    }
    ctx.restore();
  }

  function drawProps(ctx) {
    for (let i = 0; i < props.length; i++) {
      const p = props[i];
      ctx.save();
      ctx.globalAlpha = p.type === 'pine' ? 0.9 : 0.95;
      drawSprite(ctx, p, false);
      ctx.restore();
    }
  }

  function drawLive(ctx) {
    for (let i = 0; i < live.length; i++) {
      const e = live[i];
      shadow(ctx, e);
      const wob = e.kind === 'enemy' && !e.air ? Math.sin(e.t * 12) * 0.02 : 0;
      if (wob) {
        ctx.save();
        ctx.translate(e.x + e.w / 2, e.y + e.h);
        ctx.rotate(wob);
        ctx.translate(-(e.x + e.w / 2), -(e.y + e.h));
        drawSprite(ctx, e, false);
        ctx.restore();
      } else {
        drawSprite(ctx, e, false);
      }
      if (e.type === 'lantern' || e.type === 'pouch') {
        G.Art.backdrop.glow(ctx, e.x + e.w / 2, e.y + e.h / 2, e.w * 1.1,
          'rgba(255,220,150,0.30)', 'rgba(255,140,50,0.10)');
      }
    }
  }

  function drawShots(ctx, time) {
    const E = G.Art.backdrop;
    for (let i = 0; i < shots.length; i++) {
      const s = shots[i];
      for (let k = 0; k < s.trail.length; k++) {
        const tr = s.trail[k];
        const a = (k + 1) / s.trail.length * 0.5;
        ctx.globalAlpha = a;
        E.glow(ctx, tr.x, tr.y, s.r * (0.5 + a), 'rgba(255,210,140,0.7)', 'rgba(255,120,40,0.25)');
      }
      ctx.globalAlpha = 1;
      E.ember(ctx, s.x, s.y, s.r * 0.9, time);
    }
  }

  function drawFx(ctx) {
    for (let i = 0; i < fx.length; i++) {
      const p = fx[i];
      const k = 1 - p.t / p.life;
      if (p.kind === 'text') {
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, k * 1.6));
        ctx.font = '800 ' + p.r + "px 'Baloo 2', system-ui, sans-serif";
        ctx.textAlign = 'center';
        ctx.lineWidth = 5;
        ctx.strokeStyle = 'rgba(12,10,24,0.75)';
        ctx.strokeText(p.text, p.x, p.y);
        ctx.fillStyle = p.color;
        ctx.fillText(p.text, p.x, p.y);
        ctx.restore();
      } else if (p.kind === 'ring') {
        ctx.save();
        ctx.globalAlpha = k * 0.8;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 3 + 4 * k;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.2832); ctx.stroke();
        ctx.restore();
      } else {
        ctx.save();
        ctx.globalAlpha = k;
        if (p.kind === 'ember') {
          ctx.fillStyle = 'rgba(255,' + Math.round(150 + 90 * k) + ',90,0.95)';
          G.Art.backdrop.glow(ctx, p.x, p.y, p.r * 3.4, 'rgba(255,232,180,0.9)', 'rgba(255,120,40,0.35)');
        } else if (p.kind === 'frost') {
          ctx.fillStyle = 'rgba(206,236,255,0.95)';
          ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.2832); ctx.fill();
        } else {
          ctx.fillStyle = 'rgba(255,255,255,0.92)';
          ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.2832); ctx.fill();
        }
        ctx.restore();
      }
    }
  }

  return {
    reset: reset, spawnEnemy: spawnEnemy, spawnHazard: spawnHazard, spawnPickup: spawnPickup,
    spawnCoinArc: spawnCoinArc, spawnProp: spawnProp, fire: fire,
    burst: burst, popText: popText, ring: ring,
    update: update, drawProps: drawProps, drawLive: drawLive, drawShots: drawShots, drawFx: drawFx,
    list: function () { return live; }, shots: function () { return shots; }, props: function () { return props; }
  };
})();
