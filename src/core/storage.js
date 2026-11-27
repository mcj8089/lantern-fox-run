// ============================================================================
// 本机存档：最佳距离/得分/驱散数、跑动次数、昵称、声音开关、教程标记。
// localStorage 不可用（无痕/被禁）时自动退到内存，游戏照常运行。
// ============================================================================
window.G = window.G || {};
G.Core = G.Core || {};

G.Core.storage = (function () {
  const KEY = 'lantern_fox_run_v1';
  let memory = null;
  let usable = true;
  try {
    const probe = '__lfr_probe__';
    localStorage.setItem(probe, probe);
    localStorage.removeItem(probe);
  } catch (e) { usable = false; }

  function fresh() {
    return {
      v: 1,
      best: { dist: 0, score: 0, kills: 0, coins: 0 },
      runs: 0,
      totalDist: 0,
      zoneReached: 'gate',
      nickname: '',
      muted: false,
      musicMuted: false,
      seenTutorial: false,
      history: []
    };
  }

  function read() {
    let data = {};
    if (usable) {
      try { data = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; }
      catch (e) { data = {}; }
    } else if (memory) {
      data = memory;
    }
    const s = Object.assign(fresh(), data);
    s.best = Object.assign(fresh().best, data.best || {});
    if (!Array.isArray(s.history)) s.history = [];
    return s;
  }

  function write(s) {
    memory = s;
    if (!usable) return;
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {}
  }

  function set(key, value) { const s = read(); s[key] = value; write(s); return value; }

  const ORDER = ['gate', 'street', 'woods', 'bridge', 'pass'];

  function submitRun(run) {
    const s = read();
    const b = s.best;
    const isBest = run.score > b.score || run.dist > b.dist;
    b.dist = Math.max(b.dist, Math.round(run.dist));
    b.score = Math.max(b.score, Math.round(run.score));
    b.kills = Math.max(b.kills, run.kills);
    b.coins = Math.max(b.coins, run.coins);
    s.runs += 1;
    s.totalDist += Math.round(run.dist);
    if (ORDER.indexOf(run.zone) > ORDER.indexOf(s.zoneReached)) s.zoneReached = run.zone;
    s.history.unshift({
      dist: Math.round(run.dist), score: Math.round(run.score),
      kills: run.kills, coins: run.coins, zone: run.zone, at: Date.now()
    });
    if (s.history.length > 12) s.history.length = 12;
    write(s);
    return { best: b, isBest: isBest };
  }

  return {
    state: read,
    set: set,
    reset: function () { const s = fresh(); write(s); return s; },
    submitRun: submitRun,
    setNickname: function (n) { return set('nickname', String(n || '').trim().slice(0, 18)); },
    getNickname: function () { return read().nickname || ''; },
    setMuted: function (v) { return set('muted', !!v); },
    setMusicMuted: function (v) { return set('musicMuted', !!v); },
    isMuted: function () { return !!read().muted; },
    isMusicMuted: function () { return !!read().musicMuted; },
    markTutorial: function () { return set('seenTutorial', true); },
    seenTutorial: function () { return !!read().seenTutorial; }
  };
})();
