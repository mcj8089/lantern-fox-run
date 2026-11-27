// ============================================================================
// 一局的数据与计分规则。engine 只改这里暴露的方法，避免分数语义散落。
// 语义沿用参考原型：铜钱 100、驱散 300/500/1000、魂灯 5000；距离不计分。
// 额外加了一条会「真的扣分」的规则：被撞断连击并 -200，让分数处于风险中。
// ============================================================================
window.G = window.G || {};
G.Game = G.Game || {};

G.Game.score = (function () {
  const S = function () { return G.config.game.scoring; };

  function create() {
    return {
      score: 0, coins: 0, kills: 0, shots: 0, jumps: 0,
      streak: 0, mult: 1, hits: 0, penalty: 0,
      lanternTaken: 0, bestStreak: 0
    };
  }

  function add(st, points) {
    st.score = Math.max(0, Math.round(st.score + points));
    return st;
  }

  function coin(st) {
    st.coins += 1;
    add(st, S().coin * st.mult);
    return st;
  }

  function kill(st, type) {
    st.kills += 1;
    st.streak += 1;
    st.bestStreak = Math.max(st.bestStreak, st.streak);
    const before = st.mult;
    st.mult = Math.min(S().comboMax, 1 + Math.floor(st.streak / S().comboStep));
    add(st, (S().kills[type] || 300) * st.mult);
    return { leveled: st.mult > before, mult: st.mult };
  }

  function lantern(st) {
    st.lanternTaken += 1;
    add(st, S().lantern);
    return st;
  }

  function shot(st) { st.shots += 1; return st; }
  function jump(st) { st.jumps += 1; return st; }

  // 被撞：断连击 + 真实扣分（分数不会只涨不跌）。
  function hit(st) {
    st.hits += 1;
    st.streak = 0;
    st.mult = 1;
    st.penalty += S().hitPenalty;
    add(st, -S().hitPenalty);
    return st;
  }

  function summary(st, run) {
    return {
      score: Math.round(st.score),
      dist: Math.round(run.dist),
      kills: st.kills,
      coins: st.coins,
      shots: st.shots,
      jumps: st.jumps,
      zone: run.zone.id,
      zoneName: run.zone.id,
      mult: st.mult,
      bestStreak: st.bestStreak,
      penalty: st.penalty
    };
  }

  return { create: create, coin: coin, kill: kill, lantern: lantern, shot: shot, jump: jump, hit: hit, summary: summary, add: add };
})();
