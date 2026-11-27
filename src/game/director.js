// ============================================================================
// 出怪导演。节奏沿用参考原型：间隔从 1.8s 线性收到 1.0s（跑满 1500m），
// 滚动速度恒定，难度全靠密度与组合。
// 硬性约束见 config.game.spawn：两个「必须跳」的障碍之间至少留 minJumpGapPx
// （满跳滞空 1.23s 走 369px，只留一点落地余量），且头顶 airClearPx 内有飞鸟时不铺。
// ============================================================================
window.G = window.G || {};
G.Game = G.Game || {};

G.Game.director = (function () {
  const C = function () { return G.config.game.spawn; };

  let timer = 0;
  let sinceObstacle = 9999;
  let sinceFoe = 9999;
  let sinceProp = 0;
  let propAcc = 0;
  let sinceLantern = 0;
  let run = null;

  function reset(r) {
    run = r;
    timer = C().firstDelayMs / 1000;
    sinceObstacle = 9999;
    sinceFoe = 9999;
    sinceProp = 0;
    propAcc = 0;
    sinceLantern = 0;
  }

  // 两段收拍：前 rampMeters 米沿用参考原型的 1.8s→1.0s；过了以后继续收到 lateGapMs。
  // 只有一段的话 pass 之后难度就永远持平——实测老实打法在这种「恒定 1.0s」里能一路跑到探针上限不掉命。
  function gapAt(dist) {
    const c = C();
    if (dist <= c.rampMeters) {
      const k = dist / c.rampMeters;
      return (c.startGapMs - (c.startGapMs - c.minGapMs) * k) / 1000;
    }
    const k2 = Math.min(1, (dist - c.rampMeters) / Math.max(1, c.lateRampMeters - c.rampMeters));
    return (c.minGapMs - (c.minGapMs - c.lateGapMs) * k2) / 1000;
  }

  function pick(list) { return list[Math.floor(Math.random() * list.length)]; }

  function pickLane(zone, wantAir) {
    const list = zone.enemies.filter(function (t) {
      return (G.config.entities[t].lane === 'air') === wantAir;
    });
    return list.length ? pick(list) : null;
  }

  // 头顶还有飞鸟没落架时不铺「必须跳」的障碍：跳上去撞鸟、留在地上撞石头，两头都是死。
  // 判定距离取到屏幕外（airClearPx），因为鸟的滞空压制和障碍的起跳窗天生重叠。
  function airInbound(clearPx) {
    const list = G.Game.entities.list();
    const W = G.config.game.world;
    for (let i = 0; i < list.length; i++) {
      const it = list[i];
      if (!it.air || it.dead) continue;
      if (it.x + it.w > W.playerX && it.x < W.playerX + clearPx) return true;
    }
    return false;
  }

  // 反过来也要挡：飞鸟一旦压到判定盒，玩家那一刻不能还在「为地面上的东西起跳」。
  // 飞鸟比障碍快（crow 418 对滚动 300），所以它会追上先出场的目标——
  // 固定像素窗挡不住这一路，必须换算成时间轴比一比。
  // 注意这里算的是所有「要跳的」地面实体（障碍 + 地面妖怪），不是只算障碍：
  // 实测 29 次死亡里 28 次都是「狐狸跳起来正好撞上追来的乌鸦」，而乌鸦压住的
  // 常常是妖怪而不是石头。
  function airWouldSqueeze(airType) {
    const list = G.Game.entities.list();
    const W = G.config.game.world, P = G.config.game.player;
    const def = G.config.entities[airType];
    // 狐狸正在空中时也不放鸟：导演看不见玩家下一次什么时候起跳，但看得见现在这一跳没落地。
    // 实测剩下的 28 次死亡全是「狐狸腾空时被乌鸦追上」，这一条就是那个漏口。
    if (run && !run.player.grounded) return true;
    const boxL = W.playerX + (P.w - P.hitW) / 2, boxR = boxL + P.hitW;
    const tAir = (1300 + def.w - boxR) / (W.scrollSpeed + (def.speed || 0));  // 鸟贴到判定盒的时刻
    // 还要再让出一整段滞空：目标「刚飞过狐狸」时狐狸可能还在那一跳里没落地。
    const safeT = tAir - 2 * Math.abs(W.jumpVelocity) / W.gravity;
    for (let i = 0; i < list.length; i++) {
      const it = list[i];
      if (it.dead || it.air || it.kind === 'pickup' || it.kind === 'prop') continue;
      if ((it.x + it.w - boxL) / Math.max(1, -it.vx || W.scrollSpeed) > safeT) return true;  // 那时狐狸还在空中
    }
    return false;
  }

  // 「跳不得的妖怪」（鬼首）在场时，玩家必须有能烧掉它的火种——否则就是无论怎么操作都掉命。
  // 出场那一刻够用不代表到脸前够用：这一路上玩家会把火种花掉，所以每拍都要复查一次。
  function unjumpableInbound() {
    const list = G.Game.entities.list();
    const W = G.config.game.world;
    for (let i = 0; i < list.length; i++) {
      const it = list[i];
      if (it.dead || it.air || it.kind !== 'enemy') continue;
      const d = G.config.entities[it.type];
      if (d && d.jumpable === false && it.x + it.w > W.playerX && it.x < W.playerX + 1400) return true;
    }
    return false;
  }

  function pouchInbound() {
    const list = G.Game.entities.list();
    const W = G.config.game.world;
    for (let i = 0; i < list.length; i++) {
      const it = list[i];
      if (it.dead || it.kind !== 'pickup') continue;
      if ((it.type === 'pouch' || it.type === 'lantern') &&
          it.x > W.playerX && it.x < W.playerX + 1400) return true;
    }
    return false;
  }

  function update(dt) {
    if (!run) return;
    const E = G.Game.entities;
    const zone = run.zone;
    const px = C();

    timer -= dt;
    sinceObstacle += G.config.game.world.scrollSpeed * dt;
    sinceFoe += G.config.game.world.scrollSpeed * dt;
    sinceLantern += dt;
    propAcc += G.config.game.world.scrollSpeed * dt;

    // 路边道具按段落间距独立铺，和战斗节奏不互相挤
    if (propAcc >= zone.propGap) {
      propAcc = 0;
      E.spawnProp(pick(zone.props), 1360, run);
    }

    // 保底必须每帧检查，不能等出怪拍：鬼首从出场到贴脸只有约 3.1s，
    // 而放在屏幕边缘(1320)的火种袋要 3.14s 才到狐狸手上——晚了 0.04s 就是必死。
    // 所以这一袋直接铺到狐狸够得着的地方(1150)，实测留 0.4s 余量。
    if (unjumpableInbound() && run.ammo < px.unjumpableAmmoMin && !pouchInbound()) {
      E.spawnPickup('pouch', 1150, G.config.game.world.groundY - 92);
    }

    if (timer > 0) return;
    timer = gapAt(run.dist) * (0.82 + Math.random() * 0.4);

    const wantPickup = Math.random() < px.pickupRatio;
    if (wantPickup) {
      const dry = run.ammo <= 6;
      if (sinceLantern > 46 && Math.random() < 0.12) {
        sinceLantern = 0;
        E.spawnPickup('lantern', 1320, G.config.game.world.groundY - 150);
      } else if (dry ? Math.random() < 0.8 : Math.random() < px.pouchChance * 3) {
        // 火种快见底时优先补袋，否则玩家只能一路干跳
        E.spawnPickup('pouch', 1320, G.config.game.world.groundY - 92);
      } else {
        E.spawnCoinArc(run, 4 + Math.floor(Math.random() * 4), Math.random() < 0.4);
      }
      return;
    }

    // 乌鸦与「要跳的东西」必须彻底错开：鸟还在头上时不放地面目标，
    // 地面目标还没处理完时也不放鸟——实测 29 次死亡里 28 次都是狐狸起跳正好
    // 撞上追来的乌鸦（鸟 418px/s 比障碍 300px/s 快，后出场照样追得上）。
    const crowLive = airInbound(px.airClearPx);
    // 鬼首是乌鸦的镜像问题：它跳不过去，只能站在地面上烧。所以它挡在跑道上的这几秒路面归它——
    // 不能再放障碍或地面妖怪，因为那些都在逼玩家起跳，一起跳就撞进鬼首怀里。
    // 实测残下的 3 次空仓死亡全是「为石头起跳、结果撞在身后的鬼首/武者身上」。
    const hardLive = unjumpableInbound();

    const wantHazard = zone.hazards.length && Math.random() < px.hazardChance;
    if (wantHazard && !crowLive && !hardLive && sinceObstacle > px.minJumpGapPx) {
      sinceObstacle = 0;
      E.spawnHazard(pick(zone.hazards), run);
      return;
    }

    // 鸟压着场时这一拍只可能再放一只鸟（鸟不逼人起跳），没有鸟可放就空一拍。
    if (hardLive) return;                      // 鬼首挡道这几秒，路面只留给火种：不放任何逼玩家起跳的东西
    const enemy = crowLive ? pickLane(zone, true) : pick(zone.enemies);
    if (!enemy) return;
    const edef = G.config.entities[enemy];
    if (edef.lane === 'air' && airWouldSqueeze(enemy)) return;
    // 鬼首只能烧掉：实测满跳过它的起跳带只有 90~105px（约 0.1s 反应余量），其余按法一律无解。
    // 火种不够时就空一拍，别放一个「无论玩家怎么做都要掉命」的东西出场。
    if (edef.jumpable === false && run.ammo < px.unjumpableAmmoMin) return;
    const isFoe = edef.lane !== 'air';
    // 空仓时妖怪也得排队：连排两只等于逼玩家连跳，第二只落地那帧就已经贴脸。
    // 火种够用时不排——那才是真正的连招乐趣（打一只跳一只）。
    // 排队还要看障碍那一侧的账：实测 3080m 那次是「为石头起跳、落地正撞进身后的武者」，
    // 因为 sinceFoe 只管两只妖怪之间，石头出场后 780ms(234px) 就能补一只武者。
    if (isFoe && run.ammo < px.comboAmmoMin &&
        (sinceFoe < px.minJumpGapPx || sinceObstacle < px.minJumpGapPx)) return;
    E.spawnEnemy(enemy, run);
    // 地面妖怪本身就是一次「必须处理」，和障碍抢同一个起跳窗口，所以共用一条间距账。
    // 之前只有 30% 概率记账，剩下 70% 会让石头直接贴在妖怪屁股后面出场。
    if (isFoe) {
      sinceFoe = 0;
      sinceObstacle = (run.ammo >= px.comboAmmoMin && Math.random() < 0.3) ? px.comboGapPx : 0;
    }
  }

  return { reset: reset, update: update, gapAt: gapAt };
})();
