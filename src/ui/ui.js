// ============================================================================
// 界面层：菜单 / 玩法指引 / HUD / 暂停 / 结算 / 分享 / 设置。
// 全部 DOM 覆盖在 canvas 之上；canvas 只画世界。
// 弹窗统一走 openModal()：记录触发元素、锁焦点、Esc 关闭、关闭后把焦点还回去。
// ============================================================================
window.G = window.G || {};
G.UI = G.UI || {};
// tutorial.js 已挂在 G.UI.tutorial 上，这里只并入自己的成员，不能整体覆盖。
Object.assign(G.UI, (function () {
  const CFG = G.config.game;
  const t = function (k, v) { return G.Core.i18n.t(k, v); };
  let screens, hud, topbar, overlayRoot, toastRoot, touchLayer, canvasHost;
  let current = '';
  let modalStack = [];
  let hudCache = {};
  let playing = false;
  let noticeEl = null, noticeTimer = 0;
  let damageEl = null;

  function el(html) {
    const d = document.createElement('div');
    d.innerHTML = html.trim();
    return d.firstChild;
  }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  // ------------------------------------------------------------- HUD ----
  function buildHud() {
    hud = el(
      '<div class="hud" id="hud" aria-hidden="true">' +
        '<div class="hud-row hud-left">' +
          '<div class="hud-chip lives"><span class="hud-k">' + esc(t('hud.lives')) + '</span>' +
            '<span class="fox-fires" id="hud-fires"></span></div>' +
          '<div class="hud-chip"><span class="hud-k">' + esc(t('hud.ammo')) + '</span>' +
            '<span class="hud-v ember" id="hud-ammo">' + G.config.game.ammo.start + '</span>' +
            '<span class="hud-u">/' + G.config.game.ammo.cap + '</span></div>' +
        '</div>' +
        '<div class="hud-row hud-center">' +
          '<div class="hud-dist"><b id="hud-dist">0</b><i>m</i></div>' +
          '<div class="hud-zone" id="hud-zone"></div>' +
        '</div>' +
        '<div class="hud-row hud-right">' +
          '<div class="hud-chip"><span class="hud-k">' + esc(t('hud.score')) + '</span><span class="hud-v" id="hud-score">0</span></div>' +
          '<div class="hud-chip"><span class="hud-k">' + esc(t('hud.kills')) + '</span><span class="hud-v" id="hud-kills">0</span></div>' +
          '<div class="hud-chip combo" id="hud-combo-chip"><span class="hud-k">' + esc(t('hud.combo')) + '</span><span class="hud-v" id="hud-combo">x1</span></div>' +
          '<button class="icon-btn" id="btn-pause" aria-label="' + esc(t('pause.title')) + '">' +
            '<span class="pause-bars"></span></button>' +
        '</div>' +
      '</div>');
    canvasHost.appendChild(hud);
    // 暂停键一直只是块 markup：样式已经把 pointer-events 放开、也点得中，
    // 但整个工程里没有任何监听器——玩家点它什么都没有。
    // 暂停时 HUD 整层淡出（.hud.is-on 才有 pointer-events），所以继续只能走弹窗里的按钮。
    hud.querySelector('#btn-pause').addEventListener('click', function () { G.Game.engine.pause(); });
    damageEl = el('<div class="damage-flash" aria-hidden="true"></div>');
    canvasHost.appendChild(damageEl);
    noticeEl = el('<div class="zone-notice" aria-hidden="true"><span></span></div>');
    canvasHost.appendChild(noticeEl);
  }

  function buildTouch() {
    touchLayer = el(
      '<div class="touch-layer">' +
        '<button class="touch-btn touch-jump" id="touch-jump" aria-label="' + esc(t('guide.jumps')) + '">' +
          '<span class="tb-ico tb-jump"></span><span class="tb-label">' + esc(t('guide.jumps')) + '</span></button>' +
        '<button class="touch-btn touch-dive" id="touch-dive" aria-label="' + esc(t('guide.dive')) + '">' +
          '<span class="tb-ico tb-dive"></span><span class="tb-label">' + esc(t('guide.dive')) + '</span></button>' +
        '<button class="touch-btn touch-shoot" id="touch-shoot" aria-label="' + esc(t('guide.shots')) + '">' +
          '<span class="tb-ico tb-ember"></span><span class="tb-label">' + esc(t('guide.shots')) + '</span></button>' +
      '</div>');
    canvasHost.appendChild(touchLayer);
    const j = touchLayer.querySelector('#touch-jump');
    const d = touchLayer.querySelector('#touch-dive');
    const s = touchLayer.querySelector('#touch-shoot');
    j.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      G.Game.engine.holdJump(true);      // 按住不放才是满跳，和键盘长按一致
      G.Game.engine.jump();
    });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (ev) {
      j.addEventListener(ev, function () { G.Game.engine.holdJump(false); });
    });
    // 急坠原本只有 ↓/S：guide.lane 这条规则在所有设备上都念给玩家听，
    // 触屏没有按钮等于把手游玩家锁在一个不能自救的机制里。
    d.addEventListener('pointerdown', function (e) { e.preventDefault(); G.Game.engine.holdDive(true); });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (ev) {
      d.addEventListener(ev, function () { G.Game.engine.holdDive(false); });
    });
    s.addEventListener('pointerdown', function (e) { e.preventDefault(); G.Game.engine.shoot(); });
    window.addEventListener('keydown', function (e) {
      const jumpKey = e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW';
      const diveKey = e.code === 'ArrowDown' || e.code === 'KeyS';
      const shotKey = e.code === 'KeyX' || e.code === 'KeyJ' || e.code === 'KeyK';
      const btn = jumpKey ? j : diveKey ? d : shotKey ? s : null;
      if (!btn) return;
      btn.classList.add('is-press');
      setTimeout(function () { btn.classList.remove('is-press'); }, 150);
    });
  }

  function syncHud(force) {
    if (!hud) return;
    const st = G.Game.engine.state();
    const s = st.score;
    const set = function (id, v) {
      if (!force && hudCache[id] === v) return;
      const node = hud.querySelector('#' + id);
      if (node) node.textContent = v;
      hudCache[id] = v;
    };
    set('hud-dist', st.dist);
    set('hud-score', Math.round(s.score));
    set('hud-kills', s.kills);
    set('hud-ammo', st.ammo);
    set('hud-combo', 'x' + s.mult);
    const zoneName = t('zone.' + st.zone.id);
    set('hud-zone', zoneName);
    const fires = hud.querySelector('#hud-fires');
    if (fires && (force || hudCache.lives !== st.lives)) {
      fires.innerHTML = new Array(CFG.player.lives).fill(0).map(function (_, i) {
        return '<i class="fire' + (i < st.lives ? ' on' : '') + '"></i>';
      }).join('');
      hudCache.lives = st.lives;
    }
    const chip = hud.querySelector('#hud-combo-chip');
    if (chip) chip.classList.toggle('hot', s.mult > 1);
    const ammoChip = hud.querySelector('.hud-chip .ember');
    if (ammoChip) ammoChip.classList.toggle('low', st.ammo <= 8);
  }

  function setPlaying(on) {
    playing = on;
    if (hud) {
      hud.classList.toggle('is-on', on);
      // HUD 里那颗暂停键是可聚焦按钮，常驻 aria-hidden 等于对读屏软件藏了一个焦点点；
      // 不可见时才是真该隐藏的，所以跟着显示状态一起翻。
      hud.setAttribute('aria-hidden', on ? 'false' : 'true');
    }
    if (touchLayer) touchLayer.classList.toggle('is-on', on && isTouch());
    // 提示条和触屏按钮分属 #ui-layer / #stage-layer 两棵子树，CSS 选不到彼此，
    // 所以在 body 上留一个开关让 toast-root 抬高。
    document.body.classList.toggle('show-touch-btns', !!(on && isTouch()));
  }

  function flashDamage() {
    if (!damageEl) return;
    damageEl.classList.remove('is-on');
    void damageEl.offsetWidth;
    damageEl.classList.add('is-on');
  }

  function showZoneNotice(zone) {
    if (!noticeEl) return;
    const n = G.config.zoneNotices[zone.id] || {};
    const text = G.Core.i18n.isZh() ? n.zh : n.en;
    const span = noticeEl.querySelector('span');
    if (span.textContent !== text) span.textContent = text;
    noticeEl.classList.add('is-on');
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(function () { noticeEl.classList.remove('is-on'); }, 2600);
  }

  // ------------------------------------------------------------ 弹窗 ----
  function openModal(node, opts) {
    const o = opts || {};
    const prev = document.activeElement;
    overlayRoot.appendChild(node);
    requestAnimationFrame(function () { node.classList.add('is-on'); });
    const focusables = function () {
      return Array.prototype.slice.call(
        node.querySelectorAll('button, [href], input, select, [tabindex]:not([tabindex="-1"])'))
        .filter(function (n) { return !n.disabled && n.offsetParent !== null; });
    };
    const first = focusables()[0];
    if (first) setTimeout(function () { first.focus(); }, 60);
    function onKey(e) {
      if (e.key === 'Escape' && !o.sticky) { e.preventDefault(); close(); return; }
      if (e.key !== 'Tab') return;
      const f = focusables();
      if (!f.length) return;
      const i = f.indexOf(document.activeElement);
      e.preventDefault();
      f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus();
    }
    function close() {
      document.removeEventListener('keydown', onKey, true);
      node.classList.remove('is-on');
      setTimeout(function () { if (node.parentNode) node.remove(); }, 300);
      modalStack = modalStack.filter(function (m) { return m.close !== close; });
      if (prev && prev.focus) prev.focus();
      if (o.onClose) o.onClose();
    }
    document.addEventListener('keydown', onKey, true);
    modalStack.push({ close: close });
    node.querySelectorAll('[data-close]').forEach(function (b) {
      b.addEventListener('click', close);
    });
    return { node: node, close: close };
  }

  const toastSeen = {};
  function toast(msg) {
    if (!toastRoot) return;
    // 同一条提示 3 秒内只出现一次，屏幕上也最多留 3 条，否则连点会糊满全屏
    const key = String(msg), now = Date.now();
    if (toastSeen[key] && now - toastSeen[key] < 3000) return;
    toastSeen[key] = now;
    while (toastRoot.children.length >= 3) toastRoot.removeChild(toastRoot.firstChild);
    const n = el('<div class="toast">' + esc(msg) + '</div>');
    toastRoot.appendChild(n);
    requestAnimationFrame(function () { n.classList.add('is-on'); });
    setTimeout(function () {
      n.classList.remove('is-on');
      setTimeout(function () { if (n.parentNode) n.remove(); }, 420);
    }, CFG.ui.toastMs);
  }

  function clearToasts() {
    if (toastRoot) toastRoot.innerHTML = '';
  }

  // ------------------------------------------------------------ 屏幕 ----
  function bestLine() {
    const b = G.Core.storage.state().best;
    if (!b.dist && !b.score) return '<p class="empty">' + esc(t('menu.noscore')) + '</p>';
    return '<ul class="records">' +
      '<li><span>' + esc(t('over.dist')) + '</span><b>' + b.dist + ' m</b></li>' +
      '<li><span>' + esc(t('over.score')) + '</span><b>' + b.score + '</b></li>' +
      '<li><span>' + esc(t('over.kills')) + '</span><b>' + b.kills + '</b></li>' +
      '<li><span>' + esc(t('menu.runs')) + '</span><b>' + G.Core.storage.state().runs + '</b></li>' +
      '</ul>';
  }

  function soundButtons(scope) {
    const sfx = G.Core.audio.isSfxMuted();
    const mus = G.Core.audio.isMusicMuted();
    scope.querySelectorAll('[data-toggle="sfx"]').forEach(function (b) {
      b.setAttribute('aria-pressed', String(!sfx));
      b.querySelector('.tgl-state').textContent = sfx ? t('menu.off') : t('menu.on');
    });
    scope.querySelectorAll('[data-toggle="music"]').forEach(function (b) {
      b.setAttribute('aria-pressed', String(!mus));
      b.querySelector('.tgl-state').textContent = mus ? t('menu.off') : t('menu.on');
    });
  }

  function bindToggles(scope) {
    scope.addEventListener('click', function (e) {
      const b = e.target.closest('[data-toggle]');
      if (!b) return;
      const which = b.getAttribute('data-toggle');
      if (which === 'sfx') {
        G.Core.audio.setSfxMuted(!G.Core.audio.isSfxMuted());
        toast(G.Core.audio.isSfxMuted() ? t('toast.muted') : t('toast.unmuted'));
      } else if (which === 'music') {
        G.Core.audio.setMusicMuted(!G.Core.audio.isMusicMuted());
        toast(G.Core.audio.isMusicMuted() ? t('toast.musicOff') : t('toast.musicOn'));
      } else if (which === 'fullscreen') {
        toggleFullscreen();
        return;
      } else return;
      G.Core.audio.play('ui');
      soundButtons(document);
    });
  }

  function toggleFullscreen() {
    const d = document;
    if (!d.fullscreenElement) {
      const p = d.documentElement.requestFullscreen && d.documentElement.requestFullscreen();
      if (p && p.catch) p.catch(function () { toast(t('toast.fullscreen')); });
      try {
        if (screen.orientation && screen.orientation.lock) screen.orientation.lock('landscape').catch(function () {});
      } catch (e) {}
    } else if (d.exitFullscreen) d.exitFullscreen();
    G.Core.audio.play('ui');
  }

  function renderHome() {
    const st = G.Core.storage.state();
    const s = el(
      '<section class="screen screen-home" aria-labelledby="home-title">' +
        '<div class="home-wrap">' +
          '<header class="home-head">' +
            '<p class="eyebrow">' + esc(t('menu.record')) + '</p>' +
            '<h1 id="home-title" class="game-title"><span class="gt-lantern"></span>' + esc(t('game.title')) + '</h1>' +
            '<p class="game-sub">' + esc(t('game.subtitle')) + '</p>' +
            '<p class="game-tag">' + esc(t('menu.tagline')) + '</p>' +
          '</header>' +
          '<div class="home-body">' +
            '<div class="home-actions">' +
              '<button class="btn btn-ember btn-xl" id="btn-play">' + esc(t('menu.play')) + '</button>' +
              '<div class="action-row">' +
                '<button class="btn btn-ghost" id="btn-guide">' + esc(t('menu.howto')) + '</button>' +
                '<button class="btn btn-ghost" id="btn-share-best">' + esc(t('menu.share')) + '</button>' +
                '<button class="btn btn-ghost tgl" data-toggle="sfx" aria-pressed="true">' +
                  esc(t('menu.sound')) + ' <span class="tgl-state">On</span></button>' +
                '<button class="btn btn-ghost tgl" data-toggle="music" aria-pressed="true">' +
                  esc(t('menu.music')) + ' <span class="tgl-state">On</span></button>' +
                '<button class="btn btn-ghost tgl" data-toggle="fullscreen">' + esc(t('menu.fullscreen')) + '</button>' +
              '</div>' +
            '</div>' +
            '<aside class="home-side">' +
              bestLine() +
              '<button class="link-btn" id="btn-settings">' + esc(t('menu.settings')) + '</button>' +
            '</aside>' +
          '</div>' +
          '<footer class="home-foot"><span class="brand-dot"></span>pipygames.com</footer>' +
        '</div>' +
      '</section>');
    screens.appendChild(s);
    soundButtons(s);
    s.querySelector('#btn-play').addEventListener('click', function () { G.Core.audio.play('ui'); show('guide'); });
    s.querySelector('#btn-guide').addEventListener('click', function () { G.Core.audio.play('ui'); show('guide'); });
    s.querySelector('#btn-share-best').addEventListener('click', function () { openShare(bestStats()); });
    s.querySelector('#btn-settings').addEventListener('click', openSettings);
  }

  function bestStats() {
    const b = G.Core.storage.state().best;
    const z = G.Core.storage.state().zoneReached;
    return { score: b.score, dist: b.dist, kills: b.kills, coins: b.coins, zone: z, bestDist: b.dist };
  }

  // -------------------------------------------------------- 玩法指引 ----
  // 触屏上没有 Space 也没有 ↓：画布左半屏是跳、右半屏是火，中间那颗圆钮是急坠。
  // 把桌面键位表原样搬到手机上，玩家会照着找根本不存在的键。
  function keysLegend() {
    const row = function (keys, label) {
      return keys.map(function (k) { return '<kbd>' + esc(k) + '</kbd>'; }).join('<span class="sep">/</span>') +
        '<span class="klabel">' + esc(t(label)) + '</span>';
    };
    return '<div class="guide-keys">' + (isTouch()
      ? row([t('guide.tapSideL')], 'guide.jumps') +
        row([t('guide.tapSideR')], 'guide.shots') +
        row([t('guide.tapDive')], 'guide.dive')
      : row(['Space', '↑', t('guide.tapLeft')], 'guide.jumps') +
        row(['X', 'J', t('guide.tapRight')], 'guide.shots') +
        // ↓ 也要出现在这里：少了它，玩家会以为方向键是坏的
        row(['↓', 'S'], 'guide.dive')) +
      '</div>';
  }

  function renderGuide() {
    const s = el(
      '<section class="screen screen-guide" aria-labelledby="guide-title">' +
        '<div class="guide-wrap">' +
          '<p class="eyebrow">' + esc(t('guide.eyebrow')) + '</p>' +
          '<h2 id="guide-title">' + esc(t('guide.title')) + '</h2>' +
          '<div class="guide-stage" id="guide-stage" aria-hidden="true"></div>' +
          '<ol class="guide-list">' +
            '<li data-step="0"><span class="gi gi-jump"></span>' + esc(t('guide.step1')) + '</li>' +
            '<li data-step="1"><span class="gi gi-shot"></span>' + esc(t('guide.step2')) + '</li>' +
            '<li data-step="2"><span class="gi gi-coin"></span>' + esc(t('guide.step3')) + '</li>' +
            '<li data-step="3"><span class="gi gi-heart"></span>' + esc(t('guide.step4')) + '</li>' +
          '</ol>' +
          // 这一行是「规矩」不是「操作」，所以放在 <ol> 外面：
          // tutorial.attach() 按下标把 4 个 li 对上 4 段动画，多一个 li 就会错位。
          '<p class="guide-rule">' + esc(t('guide.lane')) + '</p>' +
          // 键位表按设备分两套：手机上看不到 Space/↓ 这些键，列出来等于误导。
          keysLegend() +
          '<div class="guide-foot">' +
            '<button class="btn btn-ember btn-xl" id="btn-go">' + esc(t('guide.go')) + '</button>' +
            '<button class="btn btn-ghost" id="btn-back">' + esc(t('guide.skip')) + '</button>' +
          '</div>' +
        '</div>' +
      '</section>');
    screens.appendChild(s);
    s.querySelector('#btn-go').addEventListener('click', function () {
      G.Core.storage.markTutorial();
      G.Game.engine.start();
      show(null);
    });
    s.querySelector('#btn-back').addEventListener('click', function () { show('home'); });
    G.UI.tutorial.attach(s.querySelector('#guide-stage'), s.querySelectorAll('.guide-list li'));
  }

  // ------------------------------------------------------------ 暂停 ----
  function showPause(on) {
    if (!on) {
      if (pauseModal) { pauseModal.close(); pauseModal = null; }
      return;
    }
    if (pauseModal) return;
    const node = el(
      '<div class="modal modal-pause" role="dialog" aria-modal="true" aria-labelledby="pause-h">' +
        '<div class="modal-card">' +
          '<p class="eyebrow">' + esc(t('pause.hint')) + '</p>' +
          '<h2 id="pause-h">' + esc(t('pause.title')) + '</h2>' +
          '<p class="modal-body">' + esc(t('pause.body')) + '</p>' +
          '<div class="pause-stats" id="pause-stats"></div>' +
          '<div class="modal-actions">' +
            '<button class="btn btn-ember" id="p-resume">' + esc(t('pause.resume')) + '</button>' +
            '<button class="btn btn-ghost" id="p-restart">' + esc(t('pause.restart')) + '</button>' +
            '<button class="btn btn-ghost" id="p-menu">' + esc(t('pause.menu')) + '</button>' +
            '<button class="btn btn-ghost tgl" data-toggle="sfx">' + esc(t('menu.sound')) + ' <span class="tgl-state"></span></button>' +
            '<button class="btn btn-ghost tgl" data-toggle="music">' + esc(t('menu.music')) + ' <span class="tgl-state"></span></button>' +
          '</div>' +
        '</div>' +
      '</div>');
    pauseModal = openModal(node, {
      sticky: true,
      onClose: function () { pauseModal = null; }
    });
    soundButtons(node);
    fillPauseStats();
    node.querySelector('#p-resume').addEventListener('click', function () { G.Game.engine.resume(); });
    node.querySelector('#p-restart').addEventListener('click', function () { pauseModal.close(); G.Game.engine.start(); show(null); });
    node.querySelector('#p-menu').addEventListener('click', function () { pauseModal.close(); G.Game.engine.toMenu(); show('home'); });
  }
  let pauseModal = null;

  function fillPauseStats() {
    if (!pauseModal) return;
    const st = G.Game.engine.state();
    pauseModal.node.querySelector('#pause-stats').innerHTML =
      statTile(t('over.dist'), st.dist + ' m') +
      statTile(t('over.score'), Math.round(st.score.score)) +
      statTile(t('over.kills'), st.score.kills) +
      statTile(t('hud.ammo'), st.ammo);
  }

  function statTile(k, v) {
    return '<div class="tile"><span>' + esc(k) + '</span><b>' + esc(String(v)) + '</b></div>';
  }

  // ------------------------------------------------------------ 结算 ----
  let overModal = null;
  function showOver(summary) {
    if (!summary) {
      if (overModal) { overModal.close(); overModal = null; }
      return;
    }
    if (overModal) overModal.close();
    const isZh = G.Core.i18n.isZh();
    const tip = t('over.tip' + (1 + Math.floor(Math.random() * 3)));
    const node = el(
      '<div class="modal modal-over" role="dialog" aria-modal="true" aria-labelledby="over-h">' +
        '<div class="modal-card card-over">' +
          '<p class="eyebrow">' + (summary.isBest ? esc(t('over.newbest')) : esc(t('over.title'))) + '</p>' +
          '<h2 id="over-h">' + esc(t('game.title')) + '</h2>' +
          '<div class="over-grid">' +
            statTileBig(t('over.dist'), summary.dist + ' m', summary.isBest) +
            statTileBig(t('over.score'), summary.score, summary.isBest) +
            statTileBig(t('over.kills'), summary.kills) +
            statTileBig(t('over.coins'), summary.coins) +
          '</div>' +
          '<p class="over-best">' + esc(t('menu.best')) + ' · ' + summary.bestDist + ' m · ' +
            summary.bestScore + ' · ' + esc(t('over.kills')) + ' ' + summary.bestKills + '</p>' +
          '<p class="over-zone">' + esc(t('over.rank')) + ' · ' + esc(t('zone.' + summary.zone)) +
            ' · ' + esc(t('hud.combo')) + ' x' + summary.mult + '</p>' +
          '<p class="over-tip">' + esc(t('over.tip')) + (isZh ? '：' : ': ') + esc(tip) + '</p>' +
          '<div class="modal-actions">' +
            (summary.canRevive
              ? '<button class="btn btn-gold" id="o-revive">' +
                esc(t(G.Core.ads.enabled() ? 'over.revive' : 'over.reviveFree')) + '</button>' : '') +
            '<button class="btn btn-ember btn-xl" id="o-retry">' + esc(t('over.retry')) + '</button>' +
            '<button class="btn btn-gold" id="o-share">' + esc(t('over.share')) + '</button>' +
            '<button class="btn btn-ghost" id="o-menu">' + esc(t('over.menu')) + '</button>' +
          '</div>' +
        '</div>' +
      '</div>');
    overModal = openModal(node, { sticky: true, onClose: function () { overModal = null; } });
    node.querySelector('#o-retry').addEventListener('click', function () { retry(); });
    node.querySelector('#o-menu').addEventListener('click', function () { hideOver(); G.Game.engine.toMenu(); show('home'); });
    node.querySelector('#o-share').addEventListener('click', function () { openShare(summary); });
    const reviveBtn = node.querySelector('#o-revive');
    if (reviveBtn) {
      reviveBtn.addEventListener('click', function () {
        reviveBtn.disabled = true;
        const finish = function (ok) {
          if (!ok) { reviveBtn.disabled = false; toast(t('over.reviveNo')); return; }
          hideOver();
          G.Game.engine.revive();
          toast(t('over.reviveDone'));
        };
        // 广告位还没上线就直接给奖励：结算页的这条路不能是死路
        if (!G.Core.ads.enabled()) { finish(true); return; }
        G.Core.ads.show('revive', { onClose: finish });
      });
    }
    G.Core.audio.play('ui');
  }

  function statTileBig(k, v, hot) {
    return '<div class="tile tile-big' + (hot ? ' hot' : '') + '"><span>' + esc(k) + '</span><b>' + esc(String(v)) + '</b></div>';
  }

  function hideOver() { if (overModal) { overModal.close(); overModal = null; } }
  function retry() { hideOver(); G.Game.engine.start(); show(null); }
  function primaryAction() {
    if (current === 'home') show('guide');
    else if (current === 'guide') { G.Core.storage.markTutorial(); G.Game.engine.start(); show(null); }
  }

  // ------------------------------------------------------------ 分享 ----
  let lastSummary = null;
  function openShare(summary) {
    lastSummary = summary || bestStats();
    const plats = G.Core.share.platforms;
    const node = el(
      '<div class="modal modal-share" role="dialog" aria-modal="true" aria-labelledby="share-h">' +
        '<div class="modal-card card-share">' +
          '<p class="eyebrow">' + esc(t('share.title')) + '</p>' +
          '<h2 id="share-h">' + esc(t('game.title')) + '</h2>' +
          '<div class="share-preview" id="share-preview"><span class="share-loading">' + esc(t('share.building')) + '</span></div>' +
          '<div class="share-nick">' +
            '<label for="nick-input">' + esc(t('share.nickname')) + '</label>' +
            '<input id="nick-input" type="text" maxlength="18" placeholder="' + esc(t('share.nicknameHint')) + '" value="' + esc(G.Core.storage.getNickname()) + '">' +
            '<button class="btn btn-ghost" id="nick-apply">' + esc(t('share.nicknameSave')) + '</button>' +
          '</div>' +
          '<div class="platforms">' +
            plats.map(function (p) {
              return '<button class="plat plat-' + p + '" data-platform="' + p + '">' +
                '<span class="plat-ico"></span><span>' + esc(t('share.platform.' + p)) + '</span></button>';
            }).join('') +
          '</div>' +
          '<div class="modal-actions">' +
            '<button class="btn btn-ember" id="s-download">' + esc(t('share.download')) + '</button>' +
            '<button class="btn btn-gold" id="s-copy">' + esc(t('share.copy')) + '</button>' +
            '<button class="btn btn-ghost" id="s-native" hidden>' + esc(t('share.native')) + '</button>' +
            '<button class="btn btn-ghost" data-close>' + esc(t('share.close')) + '</button>' +
          '</div>' +
          '<p class="share-note">' + esc(t('share.note')) + '</p>' +
        '</div>' +
      '</div>');
    const m = openModal(node, {});
    const preview = node.querySelector('#share-preview');

    function rebuild() {
      let canvas = null;
      try {
        canvas = G.Core.share.build(lastSummary, G.Game.engine.snapshot());
      } catch (e) {
        preview.innerHTML = '<span class="share-loading">' + esc(t('share.failed')) + '</span>';
        return;
      }
      canvas.classList.add('share-card');
      preview.innerHTML = '';
      preview.appendChild(canvas);
      node._canvas = canvas;
    }
    rebuild();

    node.querySelector('#nick-apply').addEventListener('click', function () {
      const v = node.querySelector('#nick-input').value;
      G.Core.storage.setNickname(v);
      G.Core.audio.play('ui');
      rebuild();
    });
    node.querySelector('#nick-input').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); node.querySelector('#nick-apply').click(); }
    });
    node.querySelectorAll('[data-platform]').forEach(function (b) {
      b.addEventListener('click', function () {
        G.Core.share.openPlatform(b.getAttribute('data-platform'), lastSummary);
        G.Core.audio.play('ui');
      });
    });
    node.querySelector('#s-download').addEventListener('click', function () {
      if (node._canvas) { G.Core.share.download(node._canvas); G.SDK.track('share_download'); }
      G.Core.audio.play('ui');
    });
    node.querySelector('#s-copy').addEventListener('click', function () {
      G.Core.share.copy(G.Core.share.shareText(lastSummary) + ' ' + G.Core.share.url());
      toast(t('share.copied'));
      G.SDK.track('share_copy');
    });
    const nativeBtn = node.querySelector('#s-native');
    if (navigator.share) {
      nativeBtn.hidden = false;
      nativeBtn.addEventListener('click', function () {
        G.Core.share.nativeShare(node._canvas, lastSummary);
      });
    }
  }

  // ------------------------------------------------------------ 设置 ----
  function openSettings() {
    const st = G.Core.storage.state();
    const node = el(
      '<div class="modal modal-settings" role="dialog" aria-modal="true" aria-labelledby="set-h">' +
        '<div class="modal-card">' +
          '<p class="eyebrow">' + esc(t('settings.title')) + '</p>' +
          '<h2 id="set-h">' + esc(t('menu.settings')) + '</h2>' +
          '<div class="set-list">' +
            '<button class="btn btn-ghost tgl row" data-toggle="sfx" aria-pressed="true">' +
              '<span>' + esc(t('menu.sound')) + '</span><span class="tgl-state"></span></button>' +
            '<button class="btn btn-ghost tgl row" data-toggle="music" aria-pressed="true">' +
              '<span>' + esc(t('menu.music')) + '</span><span class="tgl-state"></span></button>' +
            '<button class="btn btn-ghost row" data-toggle="fullscreen">' +
              '<span>' + esc(t('menu.fullscreen')) + '</span><span class="chev">↗</span></button>' +
            '<div class="row nick-row"><span>' + esc(t('share.nickname')) + '</span>' +
              '<input id="set-nick" type="text" maxlength="18" value="' + esc(st.nickname) + '"></div>' +
          '</div>' +
          '<p class="set-note">' + esc(t('settings.body')) + '</p>' +
          '<div class="modal-actions">' +
            '<button class="btn btn-danger" id="set-reset">' + esc(t('settings.reset')) + '</button>' +
            '<button class="btn btn-ember" data-close>' + esc(t('share.close')) + '</button>' +
          '</div>' +
        '</div>' +
      '</div>');
    const modal = openModal(node, {});
    soundButtons(node);
    node.querySelector('#set-nick').addEventListener('change', function (e) {
      G.Core.storage.setNickname(e.target.value);
    });
    node.querySelector('#set-reset').addEventListener('click', function () {
      if (!window.confirm(t('settings.resetSure'))) return;
      G.Core.storage.reset();
      toast(t('settings.cleared'));
      // 设置页浮在 overlay 层，show('home') 换的是 screens 容器，不关掉就会叠在家里页上
      modal.close();
      show('home');
    });
  }

  // ------------------------------------------------------------- 路由 ----
  function show(name) {
    if (current === name) return;
    if (screens) screens.innerHTML = '';
    current = name || '';
    if (name === 'home') renderHome();
    else if (name === 'guide') renderGuide();
    if (name === 'home' || name === 'guide') {
      if (hud) hud.classList.remove('is-on');
    }
    G.Core.i18n.apply(screens);
    // 屏幕关掉后焦点会掉回 body：内嵌时再抓一次画布，键盘才不会突然失灵
    if (!name && G.Game.engine.grabFocus) G.Game.engine.grabFocus();
  }

  function isTouch() {
    return window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
  }

  function needsRotation() {
    return isTouch() && window.innerHeight > window.innerWidth;
  }

  let rotateModal = null;
  function checkRotate() {
    if (needsRotation() && !rotateModal) {
      rotateModal = openModal(el(
        '<div class="modal modal-rotate" role="dialog" aria-modal="true">' +
          '<div class="modal-card card-rotate">' +
            '<div class="phone"><span class="phone-in"></span></div>' +
            '<h2>' + esc(t('menu.rotate')) + '</h2>' +
            '<p class="modal-body">' + esc(t('menu.rotateBody')) + '</p>' +
          '</div>' +
        '</div>'), { sticky: true, onClose: function () { rotateModal = null; } });
    } else if (!needsRotation() && rotateModal) {
      rotateModal.close();
    }
  }

  function init() {
    screens = document.getElementById('screens');
    topbar = document.getElementById('topbar');
    overlayRoot = document.getElementById('overlay-root');
    toastRoot = document.getElementById('toast-root');
    canvasHost = document.getElementById('stage-layer');
    // 矮屏会把指引页的键位表和规矩整行收掉。手机上那张表是唯一的操作说明，
    // 收掉就等于让玩家自己猜点哪里才跳——所以给 body 留一个设备开关，CSS 单独放行。
    document.body.classList.toggle('is-touch', isTouch());
    buildHud();
    buildTouch();
    bindToggles(document);
    window.addEventListener('resize', checkRotate);
    window.addEventListener('orientationchange', function () { setTimeout(checkRotate, 320); });
    checkRotate();
    syncHud(true);
  }

  return {
    init: init, show: show, toast: toast, syncHud: syncHud, setPlaying: setPlaying,
    showPause: showPause, showOver: showOver, hideOver: hideOver, retry: retry,
    openShare: openShare, primaryAction: primaryAction, flashDamage: flashDamage,
    showZoneNotice: showZoneNotice, clearToasts: clearToasts, isTouch: isTouch,
    current: function () { return current; }
  };
})());
