// ============================================================================
// 音频引擎。WAV 放在 assets/audio，单文件构建时内嵌为 data URI。
// 浏览器要求首个用户手势之后才能解码播放，因此解锁逻辑挂在 pointer/key 上。
// 两条音乐床：夜路（前三段）与隘口（后两段），切换时交叉淡入淡出。
// ============================================================================
window.G = window.G || {};
G.Core = G.Core || {};

G.Core.audio = (function () {
  const files = {
    jump: 'assets/audio/jump.wav',
    shot: 'assets/audio/shot.wav',
    hit: 'assets/audio/hit.wav',
    kill: 'assets/audio/kill.wav',
    coin: 'assets/audio/coin.wav',
    pouch: 'assets/audio/pouch.wav',
    lantern: 'assets/audio/lantern.wav',
    hurt: 'assets/audio/hurt.wav',
    gameover: 'assets/audio/gameover.wav',
    ui: 'assets/audio/ui.wav',
    start: 'assets/audio/start.wav',
    combo: 'assets/audio/combo.wav',
    bgm_night: 'assets/audio/bgm_night.wav',
    bgm_pass: 'assets/audio/bgm_pass.wav'
  };

  let ctx = null, master = null, sfxBus = null, musicBus = null;
  let unlocked = false;
  const buffers = {}, pending = {};
  let currentMusic = null, currentSource = null, currentGain = null, wantedMusic = null;
  let sfxMuted = G.Core.storage.isMuted();
  let musicMuted = G.Core.storage.isMusicMuted();

  // file:// 下 Chrome 把每个本地文件都当成独立源，fetch/XHR 一律被 CORS 挡死，
  // decodeAudioData 永远拿不到字节；同一个路径交给 <audio> 元素加载却不受这个限制。
  // createMediaElementSource 对这种不透明源输出的是静音，所以这条后端不接 WebAudio 总线，
  // 只用元素自己的 volume/playbackRate，把总线增益折进音量里保持听感一致。
  const viaMedia = location.protocol === 'file:' && !G.Core.assets.embedded;
  const SFX_LEVEL = 0.8 * 0.85;
  const MUSIC_LEVEL = 0.34 * 0.85;
  let lastNode = null;
  let plays = 0;

  function ensure() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try {
      ctx = new AC();
      master = ctx.createGain(); master.gain.value = 0.85; master.connect(ctx.destination);
      sfxBus = ctx.createGain(); sfxBus.gain.value = 0.8; sfxBus.connect(master);
      musicBus = ctx.createGain(); musicBus.gain.value = 0.34; musicBus.connect(master);
    } catch (e) { ctx = null; }
    return ctx;
  }

  function unlock() {
    if (!viaMedia) {
      if (ensure() && ctx.state === 'suspended') ctx.resume().catch(function () {});
    }
    unlocked = true;
    if (wantedMusic && !currentMusic && !musicMuted) startMusic(wantedMusic, 1.2);
  }

  function buffer(name) {
    if (buffers[name]) return Promise.resolve(buffers[name]);
    if (pending[name]) return pending[name];
    const path = files[name];
    if (!path) return Promise.resolve(null);
    pending[name] = fetch(G.Core.assets.url(path))
      .then(function (r) { if (!r.ok) throw new Error('http ' + r.status); return r.arrayBuffer(); })
      .then(function (ab) {
        const c = ensure();
        if (!c) return null;
        return new Promise(function (resolve) {
          c.decodeAudioData(ab, function (b) { buffers[name] = b; resolve(b); },
                            function () { resolve(null); });
        });
      })
      .catch(function (e) { console.warn('Audio unavailable:', name, e.message); return null; });
    return pending[name];
  }

  // ---- file:// 后端 ----
  // 同名音效轮转两条元素，连点时不会把上一条从中间掐断。
  const voices = {};
  function voice(name) {
    let v = voices[name];
    if (!v) {
      v = { at: 0, list: [el(name, false), el(name, false)] };
      voices[name] = v;
    }
    const out = v.list[v.at];
    v.at = (v.at + 1) % v.list.length;
    return out;
  }

  function el(name, loop) {
    const node = new Audio(G.Core.assets.url(files[name]));
    node.preload = 'auto';
    node.loop = !!loop;
    node._lfr = name;
    return node;
  }

  function playMedia(name, o) {
    const node = voice(name);
    node.playbackRate = o.rate || 1;
    node.volume = Math.max(0, Math.min(1, (o.volume == null ? 1 : o.volume) * SFX_LEVEL));
    try { node.currentTime = 0; } catch (e) {}
    lastNode = node;
    const p = node.play();
    if (p && p.catch) p.catch(function () {});
  }

  // 音乐床各一条循环元素，交叉淡入淡出用 volume 计时器模拟。
  const beds = {};
  function bed(name) {
    if (!beds[name]) {
      beds[name] = el(name, true);
      beds[name].volume = 0.0001;
    }
    return beds[name];
  }

  function ramp(node, to, seconds, done) {
    const from = node.volume, t0 = performance.now(), ms = Math.max(60, seconds * 1000);
    clearInterval(node._fade);
    node._fade = setInterval(function () {
      const k = Math.min(1, (performance.now() - t0) / ms);
      node.volume = Math.max(0.0001, from + (to - from) * k);
      if (k < 1) return;
      clearInterval(node._fade);
      node._fade = 0;
      if (done) done();
    }, 50);
  }

  function startMusicMedia(name, fade) {
    if (currentMusic === name && currentSource) return;
    const prev = currentSource;
    const node = bed(name);
    const f = fade == null ? 1.8 : fade;
    node.volume = 0.0001;
    lastNode = node;
    const p = node.play();
    if (p && p.catch) p.catch(function () {});
    ramp(node, musicMuted ? 0.0001 : MUSIC_LEVEL, f);
    if (prev && prev !== node) ramp(prev, 0.0001, f, function () { prev.pause(); });
    currentMusic = name; currentSource = node;
  }

  // 同一帧内同名音效只放一次，避免连点炸麦。
  const lastPlay = {};
  function play(name, opts) {
    if (sfxMuted) return;
    if (!viaMedia) {
      if (!ensure()) return;
      if (ctx.state === 'suspended') ctx.resume().catch(function () {});
    }
    const o = opts || {};
    const now = viaMedia ? performance.now() / 1000 : ctx.currentTime;
    const minGap = o.gap == null ? 0.035 : o.gap;
    if (lastPlay[name] != null && now - lastPlay[name] < minGap) return;
    lastPlay[name] = now;
    plays += 1;
    if (viaMedia) { playMedia(name, o); return; }
    buffer(name).then(function (buf) {
      if (!buf) return;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      if (o.rate) src.playbackRate.value = o.rate;
      const g = ctx.createGain();
      g.gain.value = o.volume == null ? 1 : o.volume;
      src.connect(g); g.connect(sfxBus);
      src.start(0, o.offset || 0, o.duration || buf.duration);
    });
  }

  function startMusic(name, fade) {
    if (viaMedia) { startMusicMedia(name, fade); return; }
    const c = ensure();
    if (!c) return;
    if (currentMusic === name && currentSource) return;
    buffer(name).then(function (buf) {
      if (!buf || wantedMusic !== name) return;
      const src = c.createBufferSource();
      src.buffer = buf; src.loop = true;
      const g = c.createGain();
      const now = c.currentTime;
      const f = fade == null ? 1.8 : fade;
      g.gain.setValueAtTime(0.0001, now);
      g.gain.exponentialRampToValueAtTime(1, now + f);
      src.connect(g); g.connect(musicBus); src.start(0);
      if (currentSource && currentGain) {
        const oldSrc = currentSource, oldGain = currentGain;
        oldGain.gain.cancelScheduledValues(now);
        oldGain.gain.setValueAtTime(oldGain.gain.value || 0.0001, now);
        oldGain.gain.exponentialRampToValueAtTime(0.0001, now + f);
        try { oldSrc.stop(now + f + 0.1); } catch (e) {}
      }
      currentMusic = name; currentSource = src; currentGain = g;
      src.onended = function () {
        if (currentSource === src) { currentSource = currentGain = currentMusic = null; }
      };
      if (musicMuted) musicBus.gain.value = 0.0001;
    });
  }

  function music(name) {
    wantedMusic = name;
    if (!unlocked) { if (!viaMedia) ensure(); return; }
    if (musicMuted) return;
    startMusic(name);
  }

  function stopMusic(fade) {
    wantedMusic = null;
    if (viaMedia) {
      const node = currentSource;
      if (!node) return;
      currentSource = currentMusic = null;
      ramp(node, 0.0001, fade == null ? 0.7 : fade, function () { node.pause(); });
      return;
    }
    if (!ctx || !currentSource || !currentGain) return;
    const now = ctx.currentTime, f = fade == null ? 0.7 : fade;
    currentGain.gain.cancelScheduledValues(now);
    currentGain.gain.setValueAtTime(currentGain.gain.value || 0.0001, now);
    currentGain.gain.exponentialRampToValueAtTime(0.0001, now + f);
    try { currentSource.stop(now + f + 0.05); } catch (e) {}
    currentSource = currentGain = currentMusic = null;
  }

  function setSfxMuted(v) {
    sfxMuted = !!v;
    G.Core.storage.setMuted(sfxMuted);
  }

  function setMusicMuted(v) {
    musicMuted = !!v;
    G.Core.storage.setMusicMuted(musicMuted);
    if (viaMedia) {
      if (!currentSource) {
        if (!musicMuted && wantedMusic && unlocked) startMusicMedia(wantedMusic, 1.0);
        return;
      }
      const node = currentSource;
      ramp(node, musicMuted ? 0.0001 : MUSIC_LEVEL, musicMuted ? 0.15 : 1.0);
      if (!musicMuted) node.play().catch(function () {});
      return;
    }
    const c = ensure();
    if (!c) return;
    if (musicMuted) {
      musicBus.gain.setTargetAtTime(0.0001, c.currentTime, 0.15);
    } else {
      musicBus.gain.setTargetAtTime(0.34, c.currentTime, 0.3);
      if (wantedMusic) startMusic(wantedMusic, 1.0);
    }
  }

  ['pointerdown', 'touchstart', 'keydown'].forEach(function (ev) {
    window.addEventListener(ev, function once() { unlock(); window.removeEventListener(ev, once); },
                            { once: true, passive: true });
  });

  return {
    play: play, music: music, stopMusic: stopMusic, unlock: unlock,
    isSfxMuted: function () { return sfxMuted; },
    isMusicMuted: function () { return musicMuted; },
    setSfxMuted: setSfxMuted, setMusicMuted: setMusicMuted,
    files: files,
    // 无头 QA 用：file:// 下 <audio> 不在 DOM 里，只能从这里回看最后一条声音。
    debug: function () {
      const bedsLive = [];
      for (const n in beds) {
        bedsLive.push({ name: n, paused: beds[n].paused, volume: +beds[n].volume.toFixed(3) });
      }
      return {
        backend: viaMedia ? 'media' : 'webaudio',
        music: currentMusic,
        unlocked: unlocked,
        plays: plays,
        ctx: ctx ? { state: ctx.state, time: +ctx.currentTime.toFixed(3) } : null,
        beds: bedsLive,
        node: lastNode ? { name: lastNode._lfr, paused: lastNode.paused,
                           time: +lastNode.currentTime.toFixed(3), volume: +lastNode.volume.toFixed(3) } : null
      };
    }
  };
})();
