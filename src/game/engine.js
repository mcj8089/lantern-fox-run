// ============================================================================
// 游戏引擎：固定步长循环、输入、玩家物理、碰撞、状态机、渲染管线。
// 逻辑坐标恒为 1280x720，画布按窗口等比 letterbox，DPR 上限 2。
// 状态：menu / guide / playing / paused / over。菜单与结算期间世界不滚动。
// ============================================================================
window.G = window.G || {};
G.Game = G.Game || {};

G.Game.engine = (function () {
  const CFG = G.config.game;
  const W = CFG.world;
  const P = CFG.player;

  let canvas = null, ctx = null;
  let vw = 0, vh = 0, scale = 1, dpr = 1, offX = 0, offY = 0;
  let raf = 0, last = 0, acc = 0, time = 0;
  let mode = 'menu';
  let run = null;
  let shake = 0, shakeX = 0, shakeY = 0;
  let lastShotAt = -1, overAt = 0, startedAt = 0;
  let externalPaused = false;
  const STEP = 1 / 120;

  const input = { jumpQueued: 0, shootHeld: false, jumpHeld: false, diveHeld: false };
  // 按到「本作没有的键」时的一次性提示，避免玩家以为按键坏了
  let ctrlHinted = false;
  const JUMP_KEYS = ['Space', 'ArrowUp', 'KeyW'];
  const DIVE_KEYS = ['ArrowDown', 'KeyS'];
  const SHOOT_KEYS = ['KeyX', 'KeyJ', 'KeyK', 'ShiftLeft', 'ShiftRight'];
  const PAUSE_KEYS = ['KeyP', 'Escape'];
  // 布局/输入法下 e.code 可能为空，所以两套都认
  const BY_KEY = { ' ': 'Space', ArrowUp: 'ArrowUp', ArrowDown: 'ArrowDown', w: 'KeyW', s: 'KeyS',
    x: 'KeyX', j: 'KeyJ', k: 'KeyK', a: 'KeyA', d: 'KeyD', p: 'KeyP', Escape: 'Escape', Enter: 'Enter',
    ArrowLeft: 'ArrowLeft', ArrowRight: 'ArrowRight' };
  function keyCodeOf(e) { return e.code || BY_KEY[e.key] || BY_KEY[(e.key || '').toLowerCase()] || ''; }

  // ------------------------------------------------------------- 尺寸 ----
  function resize() {
    if (!canvas) return;
    const host = canvas.parentNode;
    const cw = host.clientWidth || window.innerWidth;
    const ch = host.clientHeight || window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, CFG.maxDpr);
    canvas.width = Math.max(1, Math.round(cw * dpr));
    canvas.height = Math.max(1, Math.round(ch * dpr));
    canvas.style.width = cw + 'px';
    canvas.style.height = ch + 'px';
    scale = Math.min(cw / CFG.design.w, ch / CFG.design.h);
    vw = cw; vh = ch;
    offX = (cw - CFG.design.w * scale) / 2;
    offY = (ch - CFG.design.h * scale) / 2;
  }

  // ------------------------------------------------------------- 开局 ----
  function newRun() {
    return {
      dist: 0, camX: 0, lives: P.lives, ammo: CFG.ammo.start,
      invuln: 0, shield: 0, zone: G.config.zones[0], zoneIndex: 0,
      player: {
        x: W.playerX, y: W.groundY - P.h, w: P.w, h: P.h,
        vy: 0, grounded: true, squash: 0,
        coyote: 0, buffer: 0, facing: 1, anim: 0
      },
      score: G.Game.score.create(),
      milestones: {},
      revived: 0,
      noticeT: 0
    };
  }

  function start() {
    run = newRun();
    input.jumpHeld = false;        // 上一局残留的「还按着」会让新局的跳变矮
    input.diveHeld = false;
    ctrlHinted = false;
    G.Game.entities.reset();
    G.Game.director.reset(run);
    G.Art.ambient.setKind(run.zone.ambient);
    mode = 'playing';
    startedAt = performance.now();
    overAt = 0;
    externalPaused = false;
    // 从外部（SDK / 控制台）重开一局时不会经过结算面板的关闭逻辑，
    // 这里统一清干净，免得上一局的弹窗盖在新局上面。
    G.UI.showPause(false);
    G.UI.showOver(null);
    G.UI.clearToasts();
    G.UI.syncHud(true);
    G.UI.setPlaying(true);
    G.SDK.startRun();
    G.Core.audio.play('start');
    G.Core.audio.music(musicForZone(run.zoneIndex));
    // 开玩即抢焦点：内嵌预览里玩家常常还没点过画面，键盘进不来 ->
    // 看起来就是「按了没反应」。这里先把焦点拉到画布，键盘直接可用。
    grabFocus();
  }

  function toMenu() {
    mode = 'menu';
    G.Game.entities.reset();
    run = newRun();
    propTimer = 0.4;
    G.Art.ambient.setKind('snow');
    G.UI.setPlaying(false);
    G.UI.showPause(false);
    G.UI.showOver(null);
    G.UI.clearToasts();
    G.Core.audio.music('bgm_night');
  }

  function musicForZone(i) { return i >= 3 ? 'bgm_pass' : 'bgm_night'; }

  function pause() {
    if (mode !== 'playing') return false;
    mode = 'paused';
    input.jumpHeld = false;        // 切后台/失焦时 pointerup 常常不会来，别把「还按着」带进暂停
    input.diveHeld = false;        // 同理，别让暂停前那一刻按着的 ↓ 在恢复后继续拽狐狸往下
    G.UI.showPause(true);
    G.UI.setPlaying(false);
    G.Core.audio.play('ui');
    G.SDK.track('pause', { dist: Math.round(run.dist) });
    return true;
  }

  function resume() {
    if (mode !== 'paused') return false;
    if (externalPaused) return false;
    mode = 'playing';
    G.UI.showPause(false);
    G.UI.setPlaying(true);
    last = performance.now();
    return true;
  }

  function pauseForExternal() {
    externalPaused = true;
    if (mode === 'playing') pause();
  }

  function releaseExternal() {
    externalPaused = false;
    if (mode === 'paused') resume();
  }

  function gameOver() {
    mode = 'over';
    overAt = performance.now();
    const summary = G.Game.score.summary(run.score, run);
    const res = G.Core.storage.submitRun(summary);
    summary.isBest = res.isBest;
    summary.bestDist = res.best.dist;
    summary.bestScore = res.best.score;
    summary.bestKills = res.best.kills;
    summary.lives = run.lives;
    summary.ammo = run.ammo;
    // 每局只许续一次命；结算页据此决定要不要摆「续一盏狐火」
    summary.canRevive = !run.revived;
    summary.duration = (performance.now() - startedAt) / 1000;
    G.UI.setPlaying(false);
    G.UI.clearToasts();
    G.Core.audio.play('gameover');
    G.SDK.endRun({ dist: summary.dist, score: summary.score, kills: summary.kills });
    G.Game.entities.popText(W.playerX + 20, W.groundY - 220,
      G.Core.i18n.t('pop.out'), '#ff9a6a', 34);
    setTimeout(function () { if (mode === 'over') G.UI.showOver(summary); }, 620);
  }

  function revive() {
    if (!run || run.revived) return false;
    run.revived += 1;
    run.lives = 1;
    run.ammo = Math.min(CFG.ammo.cap, run.ammo + CFG.ammo.pouch);
    run.invuln = 2.2;
    run.player.vy = 0;
    mode = 'playing';
    last = performance.now();
    G.UI.showOver(null);
    G.UI.setPlaying(true);
    G.UI.syncHud(true);
    G.SDK.revive(true);
    G.Core.audio.play('lantern');
    G.Game.entities.ring(W.playerX, W.groundY - 60, '#ffe1a8');
    return true;
  }

  // ------------------------------------------------------------- 输入 ----
  function queueJump() {
    if (mode !== 'playing' || !run) return;
    run.player.buffer = CFG.world.bufferMs / 1000;
  }

  function shoot() {
    if (mode !== 'playing' || !run) return;
    const now = performance.now();
    if (now - lastShotAt < CFG.ammo.shotCooldownMs) return;
    if (run.ammo <= 0) {
      lastShotAt = now;
      G.UI.toast(G.Core.i18n.t('toast.noAmmo'));
      G.Core.audio.play('hit', { volume: 0.25, rate: 1.6 });
      return;
    }
    lastShotAt = now;
    run.ammo -= 1;
    G.Game.score.shot(run.score);
    const p = run.player;
    G.Game.entities.fire(p.x + p.w * 0.62, p.y + p.h * 0.42, 1);
    G.Game.entities.burst(p.x + p.w * 0.8, p.y + p.h * 0.42, 'ember', 5);
    G.Core.audio.play('shot', { volume: 0.72 });
    G.UI.syncHud();
  }

  function onKey(e) {
    const k = keyCodeOf(e);
    if (JUMP_KEYS.indexOf(k) >= 0) {
      if (mode === 'playing') { e.preventDefault(); if (!e.repeat) queueJump(); input.jumpHeld = true; }
      else if (mode === 'menu') { e.preventDefault(); G.UI.primaryAction(); }
      else if (mode === 'over') { e.preventDefault(); G.UI.retry(); }
      else if (mode === 'paused') { e.preventDefault(); resume(); }
      return;
    }
    if (DIVE_KEYS.indexOf(k) >= 0) {
      // 空中急坠：跳早了、乌鸦压下来时唯一能把命收回来的键
      if (mode === 'playing') { e.preventDefault(); input.diveHeld = true; }
      return;
    }
    if (SHOOT_KEYS.indexOf(k) >= 0) {
      if (mode === 'playing') { e.preventDefault(); shoot(); }
      return;
    }
    if (k === 'KeyA' || k === 'KeyD' || k === 'ArrowLeft' || k === 'ArrowRight') {
      // 自动奔跑没有左右移动。按到它们的人以为按键坏了，所以答一句，而不是让他猜。
      if (mode === 'playing' && !ctrlHinted) {
        ctrlHinted = true;
        G.UI.toast(G.Core.i18n.isZh()
          ? '自动奔跑没有左右移动：↑/空格 跳、↓ 空中急坠、X 射击'
          : 'Auto-run has no side-stepping: Space/↑ jump, ↓ dive, X shoot');
      }
      return;
    }
    if (k === 'KeyP' || k === 'Escape') {
      if (mode === 'playing') { e.preventDefault(); pause(); }
      else if (mode === 'paused') { e.preventDefault(); resume(); }
      else if (mode === 'over') { e.preventDefault(); G.UI.hideOver(); toMenu(); }
      return;
    }
    if (k === 'Enter' && mode !== 'playing') { e.preventDefault(); G.UI.primaryAction(); }
  }

  function onKeyUp(e) {
    const k = keyCodeOf(e);
    if (JUMP_KEYS.indexOf(k) >= 0) input.jumpHeld = false;
    if (DIVE_KEYS.indexOf(k) >= 0) input.diveHeld = false;
  }

  function onPointer(e) {
    if (mode !== 'playing') return;
    if (e.target && e.target.closest && e.target.closest('.touch-btn')) return;
    // 鼠标：左键一律是跳，右键是火。「点左半屏跳、右半屏打」是拇指分区，
    // 用在大屏鼠标上等于把 55% 的画面变成射击键——玩家点中间想跳，结果甩出一发。
    if (e.pointerType === 'mouse') {
      if (e.button === 2) shoot();
      else { input.jumpHeld = true; queueJump(); }
      return;
    }
    const r = canvas.getBoundingClientRect();
    const lx = (e.clientX - r.left - offX) / scale;
    // 点左半屏起跳后要跟着手指按住不放才是满跳：松手（pointerup/cancel）才截断。
    // 少了这条，触屏永远只能跳出 110px 的小矮跳，谁也过不去。
    if (lx > W.playerX + 260) shoot();
    else { input.jumpHeld = true; queueJump(); }
  }

  function onPointerUp() { input.jumpHeld = false; }

  // --------------------------------------------------------- 玩家更新 ----
  function updatePlayer(dt) {
    const p = run.player;
    const s = run.score;
    p.buffer = Math.max(0, p.buffer - dt);
    p.coyote = Math.max(0, p.coyote - dt);

    if (p.grounded) p.coyote = CFG.world.coyoteMs / 1000;
    // 跑动循环的时钟只在地面走：腾空冻住，落地接着上一帧继续，
    // 也顺带让暂停/结算时角色不会偷偷换姿势（time 在暂停里仍然在涨）。
    if (p.grounded) p.anim += dt;

    if (p.buffer > 0 && (p.grounded || p.coyote > 0)) {
      p.vy = W.jumpVelocity;
      p.grounded = false;
      p.buffer = 0;
      p.coyote = 0;
      p.squash = -0.16;
      G.Game.score.jump(s);
      G.Core.audio.play('jump', { volume: 0.6 });
      G.Game.entities.burst(p.x + p.w / 2, W.groundY, 'snow', 7);
    }

    if (!p.grounded) {
      // ↓/S 空中急坠：只放大下落，上升一点都不动——实测过的起跳带（石堆 45~165px 等）才没有被改动
      const falling = p.vy > 0;
      p.vy = Math.min(W.maxFall, p.vy + W.gravity * (input.diveHeld && falling ? P.diveGravityMul : 1) * dt);
      p.y += p.vy * dt;
      // 松手即截断上升，短按=小跳，长按=满跳。截断强度见 config.world.jumpCut。
      if (!input.jumpHeld && p.vy < -240) p.vy += W.gravity * W.jumpCut * dt;
      if (p.y + p.h >= W.groundY) {
        p.y = W.groundY - p.h;
        p.vy = 0;
        p.grounded = true;
        p.squash = input.diveHeld ? 0.3 : 0.22;
        G.Game.entities.burst(p.x + p.w / 2, W.groundY, 'snow', input.diveHeld ? 12 : 6);
      }
    } else {
      p.y = W.groundY - p.h;
    }
    p.squash += (0 - p.squash) * Math.min(1, dt * 9);
    if (run.invuln > 0) run.invuln -= dt;
    if (run.shield > 0) run.shield -= dt;
  }

  function playerBox() {
    const p = run.player;
    return {
      x: p.x + (p.w - P.hitW) / 2, y: p.y + (p.h - P.hitH),
      w: P.hitW, h: P.hitH
    };
  }

  function overlaps(a, b) {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  }

  // --------------------------------------------------------- 碰撞 ----
  function collide() {
    const E = G.Game.entities;
    const pb = playerBox();

    // 火球 -> 妖怪
    const shots = E.shots();
    const list = E.list();
    for (let i = shots.length - 1; i >= 0; i--) {
      const s = shots[i];
      const sb = { x: s.x - s.r, y: s.y - s.r, w: s.r * 2, h: s.r * 2 };
      for (let j = list.length - 1; j >= 0; j--) {
        const e = list[j];
        if (e.kind !== 'enemy') continue;
        if (!overlaps(sb, e)) continue;
        e.hp -= 1;
        e.flash = 1;
        shots.splice(i, 1);
        if (e.hp <= 0) {
          e.dead = true;
          const r = G.Game.score.kill(run.score, e.type);
          const gained = (CFG.scoring.kills[e.type] || 300) * r.mult;
          E.popText(e.x + e.w / 2, e.y, '+' + gained, r.leveled ? '#ffe9b0' : '#ffcf8a', r.leveled ? 32 : 26);
          E.burst(e.x + e.w / 2, e.y + e.h / 2, 'ember', e.type === 'oni' ? 26 : 16);
          E.ring(e.x + e.w / 2, e.y + e.h / 2, '#ffb854');
          G.Core.audio.play('kill', { volume: e.type === 'oni' ? 0.95 : 0.7, rate: 1 - (e.w - 90) * 0.0012 });
          shake = Math.max(shake, e.type === 'oni' ? 9 : CFG.fx.shakeOnKill);
          if (r.leveled) {
            E.popText(e.x + e.w / 2, e.y - 34, 'x' + r.mult, '#8ff0ff', 30);
            G.Core.audio.play('combo');
          }
        } else {
          E.burst(s.x + s.r, s.y, 'ember', 7);
          G.Core.audio.play('hit', { volume: 0.5 });
        }
        break;
      }
    }

    // 玩家 -> 实体
    if (list.length) {
      for (let j = list.length - 1; j >= 0; j--) {
        const e = list[j];
        if (e.dead || !overlaps(pb, e)) continue;
        if (e.kind === 'pickup') {
          e.dead = true;
          if (e.type === 'coin') {
            G.Game.score.coin(run.score);
            G.Core.audio.play('coin', { volume: 0.5, rate: 1 + Math.min(6, run.score.streak) * 0.045 });
          } else if (e.type === 'pouch') {
            run.ammo = Math.min(CFG.ammo.cap, run.ammo + CFG.ammo.pouch);
            G.Core.audio.play('pouch');
            E.popText(e.x, e.y - 6, '+' + CFG.ammo.pouch, '#ffb072', 26);
          } else {
            G.Game.score.lantern(run.score);
            G.Core.audio.play('lantern');
            E.popText(e.x, e.y - 10, '+' + CFG.scoring.lantern, '#ffe6a8', 34);
            E.ring(e.x + e.w / 2, e.y + e.h / 2, '#ffe6a8');
            run.shield = Math.max(run.shield, P.shieldSec);
            shake = Math.max(shake, 5);
          }
          E.burst(e.x + e.w / 2, e.y + e.h / 2, e.type === 'coin' ? 'ember' : 'frost', 9);
          G.UI.syncHud();
          continue;
        }
        if (run.invuln > 0 || run.shield > 0) continue;   // 无敌帧与火灯护身都直接穿身，不扣血也不杀怪
        if (e.kind !== 'hazard') {
          e.dead = true;
          E.burst(e.x + e.w / 2, e.y + e.h / 2, 'frost', 16);
        }
        takeHit(e);
      }
    }
  }

  function takeHit(e) {
    run.lives -= 1;
    run.invuln = P.invulnSec;
    G.Game.score.hit(run.score);
    shake = CFG.fx.shakeOnHit;
    G.Core.audio.play('hurt');
    G.Game.entities.popText(run.player.x + 10, run.player.y - 8,
      '-' + CFG.scoring.hitPenalty, '#ff8f7a', 26);
    G.UI.syncHud();
    G.UI.flashDamage();
    G.SDK.track('hit', { by: e.type, lives: run.lives });
    if (run.lives <= 0) gameOver();
  }

  // --------------------------------------------------------- 段落推进 ----
  function updateZone(dt) {
    const zones = G.config.zones;
    let idx = 0;
    for (let i = 0; i < zones.length; i++) if (run.dist >= zones[i].from) idx = i;
    if (idx !== run.zoneIndex) {
      run.zoneIndex = idx;
      run.zone = zones[idx];
      run.noticeT = 3.2;
      G.Art.ambient.setKind(run.zone.ambient);
      G.Core.audio.music(musicForZone(idx));
      G.Core.audio.play('lantern', { volume: 0.5 });
      G.SDK.track('zone', { zone: run.zone.id, dist: Math.round(run.dist) });
    }
    if (run.noticeT > 0) run.noticeT -= dt;

    G.config.milestones.forEach(function (m) {
      if (!run.milestones[m.meters] && run.dist >= m.meters) {
        run.milestones[m.meters] = true;
        G.UI.toast(G.Core.i18n.isZh() ? m.zh : m.en);
      }
    });
  }

  // --------------------------------------------------------- 主循环 ----
  // playing：完整模拟。menu：只滚世界与铺道具，白狐在原地跑（活的菜单背景）。
  // paused / over：世界完全冻结——参考原型「结算时世界还在滚」是个 bug，不复制。
  function update(dt) {
    time += dt;
    if (!run) { G.Art.ambient.update(dt, 0); return; }
    const scroll = W.scrollSpeed * dt;

    if (mode === 'playing') {
      run.camX += scroll;
      run.dist += scroll / W.pxPerMeter;
      updatePlayer(dt);
      G.Game.director.update(dt);
      G.Game.entities.update(dt, run);
      G.Art.ambient.update(dt, W.scrollSpeed);
      collide();
      updateZone(dt);
      G.UI.syncHud();
      return;
    }

    if (mode === 'menu') {
      run.camX += scroll * 0.72;
      updatePlayer(dt);
      G.Game.entities.update(dt, run);
      G.Art.ambient.update(dt, W.scrollSpeed * 0.72);
      propOnly(dt);
      return;
    }

    G.Art.ambient.update(dt, mode === 'over' ? 0 : W.scrollSpeed * 0.2);
  }

  let propTimer = 0;
  function propOnly(dt) {
    propTimer -= dt;
    if (propTimer > 0) return;
    propTimer = 1.1 + Math.random() * 1.4;
    G.Game.entities.spawnProp(
      ['pine', 'torii', 'crate', 'shrine'][Math.floor(Math.random() * 4)], 1360, run);
  }

  function drawPlayer(ctx) {
    const p = run.player;
    // 三帧来自同一张合图（raw/hero-fox-run-cycle3.png，tools/slice_fox_run.py 切）：
    // 同一次生成、等比缩放、底边+质心对齐，所以帧之间只有腿和尾巴在动。
    // 之前那两张 fox-run-a/b 是两次独立生成，角色区域 31% 像素每 108ms 整体翻转，
    // 玩家看到的就是「中弹一样的闪烁」。空中固定用收腿那帧，免得腾空还在换脚。
    const idx = p.grounded
      ? Math.floor(p.anim / (P.runCycleSec / P.runFrames)) % P.runFrames
      : P.airFrame - 1;
    const frame = 'fox-run-' + (idx + 1);
    const art = G.Core.assets.image('assets/images/' + frame + '.webp');
    const blink = run.invuln > 0 && Math.floor(time * P.blinkHz) % 2 === 0;
    // 脚底实际位置：贴图、压扁变换、手里的火全部锚在这里，跳起来才跟着走。
    // 之前全写死 W.groundY，物理跳了但贴图钉在地面——空中收腿帧钉在地上，
    // 看起来就是「刹车」，而子弹用 p.y 从高处飞出去，暴露了这层错位。
    const feet = p.y + p.h;
    ctx.save();
    ctx.globalAlpha = blink ? P.blinkAlpha : 1;
    // 落地压扁 / 起跳拉伸；地面跑再叠一层和脚步同相的起伏（只纵向缩放，脚不离开地面）
    const stride = p.grounded ? Math.sin(p.anim * 6.2832 / P.runCycleSec) * P.runStride : 0;
    const sq = p.squash + stride;
    ctx.translate(p.x + p.w / 2, feet);
    ctx.scale(1 - sq * 0.55, 1 + sq);
    if (stride) ctx.rotate(stride * P.runTilt);      // 绕脚下轻微前后摆
    ctx.translate(-(p.x + p.w / 2), -feet);
    // 脚下影子：留在地面上，跳得越高影子越小越淡
    const air = Math.max(0, W.groundY - feet);
    const shFade = Math.max(0.45, 1 - air / 420);
    ctx.save();
    ctx.globalAlpha = 0.28 * shFade;
    ctx.fillStyle = '#151a35';
    ctx.beginPath();
    ctx.ellipse(p.x + p.w / 2, W.groundY + 12, p.w * 0.44 * shFade, 8 * shFade, 0, 0, 6.2832);
    ctx.fill();
    ctx.restore();
    if (art) {
      const dh = p.h * 1.16, dw = dh * art.width / art.height;
      ctx.drawImage(art, p.x + p.w / 2 - dw / 2, feet - dh, dw, dh);
    } else {
      ctx.fillStyle = '#e8632c';
      ctx.fillRect(p.x, p.y, p.w, p.h);
    }
    ctx.restore();

    // 火灯护身：一圈呼吸的暖光。中弹的无敌帧用闪烁，护身用光环——
    // 两件事共用同一种视觉语言时，玩家会把「捡到好东西」读成「又挨了一下」。
    if (run.shield > 0) {
      const fade = Math.min(1, run.shield / P.shieldSec);
      const cx = p.x + p.w / 2, cy = p.y + p.h * 0.5;
      const rr = p.h * (0.70 + 0.06 * Math.sin(time * 6.2832 / 0.7));
      const g = ctx.createRadialGradient(cx, cy, rr * 0.5, cx, cy, rr);
      g.addColorStop(0, 'rgba(255,206,120,0)');
      g.addColorStop(0.74, 'rgba(255,196,96,' + (0.28 * fade).toFixed(3) + ')');
      g.addColorStop(1, 'rgba(255,232,180,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(cx, cy, rr, 0, 6.2832); ctx.fill();
      ctx.strokeStyle = 'rgba(255,226,168,' + (0.5 * fade).toFixed(3) + ')';
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.ellipse(cx, cy, rr * 0.8, rr * 0.94, 0, 0, 6.2832); ctx.stroke();
    }

    // 手里那簇火：跑动时一路留火星（跟手，跳跃时随身体上移）
    const ex = p.x + p.w * 0.66, ey = p.y + p.h * 0.52 + Math.sin(time * 8) * 3;
    G.Art.backdrop.ember(ctx, ex, ey, 7, time);
    if (p.grounded && Math.random() < 0.35) {
      G.Game.entities.burst(p.x + p.w * 0.2, W.groundY - 4, 'snow', 1);
    }
  }

  function render() {
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, vw, vh);
    ctx.fillStyle = '#05070f';
    ctx.fillRect(0, 0, vw, vh);
    ctx.save();
    ctx.translate(offX, offY);
    ctx.scale(scale, scale);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, CFG.design.w, CFG.design.h);
    ctx.clip();

    if (shake > 0) {
      shakeX = (Math.random() - 0.5) * shake;
      shakeY = (Math.random() - 0.5) * shake;
      shake *= 0.86;
      if (shake < 0.4) shake = 0;
      ctx.translate(shakeX, shakeY);
    }

    const zone = run ? run.zone : G.config.zones[0];
    G.Art.backdrop.drawSky(ctx, run ? run.camX : time * 26, zone, time);
    G.Art.backdrop.drawVillageLayer(ctx, run ? run.camX : time * 26, zone);
    G.Game.entities.drawProps(ctx);
    G.Art.backdrop.drawGround(ctx, run ? run.camX : time * 26);
    G.Art.ambient.draw(ctx, time);
    if (run) {
      G.Game.entities.drawLive(ctx);
      G.Game.entities.drawShots(ctx, time);
      drawPlayer(ctx);
    }
    G.Game.entities.drawFx(ctx);

    // 段落色调 + 暗角，把前景从背景里剥出来
    ctx.fillStyle = zone.tint;
    ctx.fillRect(0, 0, CFG.design.w, CFG.design.h);
    const vg = ctx.createRadialGradient(640, 360, 240, 640, 360, 760);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(4,6,16,0.62)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, CFG.design.w, CFG.design.h);
    ctx.restore();
    ctx.restore();
  }

  function notify() {
    if (run && mode === 'playing' && run.noticeT > 0) G.UI.showZoneNotice(run.zone);
  }

  function loop(ts) {
    raf = requestAnimationFrame(loop);
    if (!last) last = ts;
    let dt = (ts - last) / 1000;
    last = ts;
    if (dt > 0.25) dt = 0.25;
    acc += dt;
    // 固定步长：不同刷新率下跳跃手感一致
    let steps = 0;
    while (acc >= STEP && steps < 8) { update(STEP); acc -= STEP; steps++; }
    if (steps === 8) acc = 0;
    render();
    notify();
  }

  // --------------------------------------------------------- 初始化 ----
  function grabFocus() {
    if (!canvas) return;
    // 内嵌预览里，光 focus canvas 常常不够——先让 iframe 自己抢一次窗口焦点，
    // 同域预览下这能把键盘从宿主页拉进来；跨域会被浏览器忽略，无副作用。
    try { window.focus(); } catch (e) {}
    if (document.hasFocus && document.hasFocus() && document.activeElement === canvas) return;
    try { canvas.focus({ preventScroll: true }); } catch (err) { try { canvas.focus(); } catch (e2) {} }
  }

  function init(el) {
    canvas = el;
    ctx = canvas.getContext('2d', { alpha: false });
    // 内嵌 iframe 时，焦点还在宿主页面上，键盘事件根本进不来这个文档——
    // 玩家看到的就是「按了没反应」。把画布做成可聚焦元素并尽早抢焦点，
    // 再在任意一次点击/窗口聚焦时补一次，键盘才真的可用。
    canvas.tabIndex = 0;
    grabFocus();
    document.addEventListener('pointerdown', grabFocus, true);
    window.addEventListener('focus', grabFocus);
    // 某些预览在 load 之后才把焦点交给我们，init 时抢不到就再补一次
    if (document.readyState === 'complete') grabFocus();
    else window.addEventListener('load', grabFocus);
    resize();
    window.addEventListener('resize', resize);
    window.addEventListener('orientationchange', function () { setTimeout(resize, 260); });
    window.addEventListener('keydown', onKey, { passive: false });
    window.addEventListener('keyup', onKeyUp);
    // 内嵌（iframe）预览时，焦点常在宿主页，键盘事件进不来本文档——看到的就
    // 是「按了没反应」。把监听也挂到父窗口上做转发：同域父窗口可访问，跨域会被
    // 浏览器拦截，包一层 try/catch 静默降级（降级后点一下画面键盘仍可用）。
    const host = (typeof window.parent !== 'undefined' && window.parent !== window) ? window.parent : null;
    if (host) {
      try {
        host.addEventListener('keydown', onKey, { passive: false });
        host.addEventListener('keyup', onKeyUp);
      } catch (e) { /* 跨域父窗口：忽略，点击画面仍可接管键盘 */ }
    }
    canvas.addEventListener('pointerdown', onPointer);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerUp);
    // 右键是「甩火」，所以浏览器菜单必须按住不放——弹出来那一秒游戏还在跑，等于白死一条命
    canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    document.addEventListener('visibilitychange', function () {
      if (document.hidden && mode === 'playing') pause();
    });
    window.addEventListener('blur', function () { if (mode === 'playing') pause(); });
    toMenu();
    loop(performance.now());
  }

  function snapshot() {
    if (!canvas) return null;
    const out = document.createElement('canvas');
    out.width = CFG.design.w; out.height = CFG.design.h;
    const c = out.getContext('2d');
    c.drawImage(canvas, 0, 0, canvas.width, canvas.height, 0, 0, CFG.design.w, CFG.design.h);
    return out;
  }

  // 供 tools/make_gif.py 逐帧驱动：关掉 rAF 之后世界只在显式 stepFrame 时推进，
  // 于是每张截图之间的世界时长严格相等。截图本身要几百毫秒，靠实时循环去截，
  // 帧与帧之间早就跑出去好几米，循环只能靠快进掩盖。
  function setRecording(on) {
    if (on) {
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
    } else if (!raf) {
      last = 0; acc = 0;
      raf = requestAnimationFrame(loop);
    }
  }

  function stepFrame(dt) {
    // 仍然按 STEP 切：跳的轨迹和碰撞步进要和真实循环一模一样，
    // 一帧走 0.05 秒会把细障碍穿过去。
    let left = dt;
    while (left > 1e-6) { const s = Math.min(STEP, left); update(s); left -= s; }
    render();
    notify();
  }

  return {
    init: init, resize: resize, start: start, toMenu: toMenu,
    pause: pause, resume: resume, restart: start, revive: revive,
    pauseForExternal: pauseForExternal, releaseExternal: releaseExternal,
    jump: queueJump, shoot: shoot, snapshot: snapshot,
    // 触屏按钮按下/松手用：按住才是满跳，松手立刻截断，和键盘长按一致。
    holdJump: function (on) { input.jumpHeld = mode === 'playing' && !!on; },
    holdDive: function (on) { input.diveHeld = mode === 'playing' && !!on; },
    setRecording: setRecording, stepFrame: stepFrame, grabFocus: grabFocus,
    // 供 tools/jumpcheck.js 断言：input 是模块私有的，「按住」卡住时从别处看不见
    jumpHeldDebug: function () { return input.jumpHeld; },
    mode: function () { return mode; },
    run: function () { return run; },
    state: function () {
      return {
        mode: mode, dist: run ? Math.round(run.dist) : 0,
        lives: run ? run.lives : P.lives, ammo: run ? run.ammo : CFG.ammo.start,
        score: run ? run.score : G.Game.score.create(),
        zone: run ? run.zone : G.config.zones[0]
      };
    }
  };
})();
