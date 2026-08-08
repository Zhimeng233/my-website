/* ============================================================
 * main.js — 游戏主循环与状态机
 * 状态：MENU 菜单 | PLAY 跑酷 | BOSS_INTRO Boss出场
 *       BOSS_FIGHT Boss战斗 | BOSS_WIN 胜利过渡 | PAUSE 暂停 | OVER 结束
 * 职责：主循环(rAF)、状态流转、相机、分数、事件处理（门/障碍物/Boss）
 * ============================================================ */
window.Main = (function () {
  'use strict';

  const S = {
    MENU: 'menu', PLAY: 'play', BOSS_INTRO: 'bossIntro',
    BOSS_FIGHT: 'bossFight', BOSS_WIN: 'bossWin', PAUSE: 'pause', OVER: 'over',
  };
  const BOSS_NAMES = ['巨岩守卫', '烈焰巨魔', '暗影领主', '翠绿暴君', '荒原巨人'];

  let renderer = null, scene = null, camera = null;
  let state = S.MENU;
  let pendingState = null;

  // 玩家与进度
  let playerX = 0;
  let speed = 0;
  let score = 0, dist = 0, combo = 0;

  // 时间与特效
  let timeScale = 1;
  let overT = 0;
  let bossWinT = 0;
  let bossIntroT = 0;
  let menuT = 0;
  let dmgAccum = 0, dmgTimer = 0; // Boss 战伤害结算
  let shieldT = 0, rageT = 0;     // 道具剩余时间（护盾/狂暴）
  let powerRing = null;           // 道具状态光环
  let shakeOffset = new THREE.Vector3();

  let lastT = 0;
  let rafId = 0;

  // ===== 初始化 =====
  function init() {
    renderer = new THREE.WebGLRenderer({
      canvas: document.getElementById('game-canvas'),
      antialias: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);

    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(Config.CAMERA.fov, window.innerWidth / window.innerHeight, 0.1, 400);
    camera.position.set(0, Config.CAMERA.height, Config.CAMERA.dist);

    // 初始化各模块
    World.init(scene);
    Crowd.init(scene);
    Gates.init(scene);
    Obstacles.init(scene);
    Mobs.init(scene);
    BossSys.init(scene);
    Effects.init(scene, camera);
    Input.init(renderer, camera, () => playerX);
    World.setOnBoss(startBoss);

    // 道具状态光环（护盾蓝 / 狂暴红）
    powerRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.8, 0.12, 8, 40),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.55 }),
    );
    powerRing.rotation.x = Math.PI / 2;
    powerRing.position.y = 0.12;
    powerRing.visible = false;
    scene.add(powerRing);

    UI.init({
      onStart: startGame,
      onRestart: startGame,
      onResume: resume,
      onPause: pause,
      onBackToMenu: backToMenu,
    });

    // 菜单演示：展示人群阵型
    Crowd.setTarget(24);
    Crowd.setPlayerX(0);

    UI.showMenu(Storage.getHighScore());

    window.addEventListener('resize', onResize);
    lastT = performance.now();
    rafId = requestAnimationFrame(loop);
  }

  // ===== 主循环 =====
  function loop(now) {
    rafId = requestAnimationFrame(loop);
    let dt = Math.min(0.05, (now - lastT) / 1000);
    lastT = now;

    if (state === S.MENU) {
      // 菜单：人群原地演示 + 相机环绕
      menuT += dt;
      Crowd.update(dt, true);
      Effects.update(dt);
      const a = menuT * 0.22;
      camera.position.set(Math.sin(a) * 5.5, 7.5, 13 + Math.cos(a) * 5);
      camera.lookAt(0, 1.2, -3);
      renderer.render(scene, camera);
      return;
    }

    if (state === S.PAUSE) {
      renderer.render(scene, camera);
      return;
    }

    // 慢动作（游戏失败特效）
    dt *= timeScale;

    switch (state) {
      case S.PLAY: updatePlay(dt); break;
      case S.BOSS_INTRO: updateBossIntro(dt); break;
      case S.BOSS_FIGHT: updateBossFight(dt); break;
      case S.BOSS_WIN: updateBossWin(dt); break;
      case S.OVER: updateOver(dt); break;
    }

    // 特效层（浮动数字/粒子/震动）
    shakeOffset = Effects.update(dt);

    // 相机跟随
    updateCamera(dt);

    renderer.render(scene, camera);

    // 延迟状态切换（回调中触发）
    if (pendingState) {
      state = pendingState;
      pendingState = null;
    }
  }

  // ===== 相机 =====
  function updateCamera(dt) {
    const tx = playerX * 0.7;
    const isBoss = state === S.BOSS_INTRO || state === S.BOSS_FIGHT || state === S.BOSS_WIN;
    const lookZ = isBoss ? -11 : -6;
    camera.position.x = Utils.damp(camera.position.x, tx, 6, dt);
    camera.position.y = Utils.damp(camera.position.y, Config.CAMERA.height, 4, dt) + shakeOffset.y;
    camera.position.z = Utils.damp(camera.position.z, Config.CAMERA.dist, 4, dt) + shakeOffset.z;
    camera.lookAt(tx * 0.55, 1.4, lookZ);
  }

  // ===== 跑酷状态 =====
  function updatePlay(dt) {
    Difficulty.update(dt);
    speed = Difficulty.getSpeed();

    // 玩家输入与平滑移动
    const target = Input.update(dt);
    playerX = Utils.damp(playerX, target, Config.PLAYER.smooth, dt);
    playerX = Utils.clamp(playerX, -Config.PLAYER.maxX, Config.PLAYER.maxX);
    Crowd.setPlayerX(playerX);

    // 世界移动 + 门事件
    const gateEvents = World.update(dt, speed);
    Crowd.update(dt, true);

    // 距离与分数
    dist += speed * dt;
    score += speed * dt * Config.SCORE.perMeter;

    // 道具计时与状态
    updatePowerups(dt);

    // ---- 运算门穿越 ----
    for (const g of gateEvents) handleGate(g);

    // ---- 障碍物碰撞 ----
    for (const obs of Obstacles.getActive()) {
      if (Collision.crossed(obs.prevZ, obs.z) && Collision.inX(playerX, obs.x, obs.data.halfW)) {
        if (obs.type === 'spinner' && !obs.data.danger) continue; // 横杆竖直时安全
        hitObstacle(obs);
      }
    }

    // ---- 小怪碰撞（消耗队员） ----
    for (const m of Mobs.getActive()) {
      if (Collision.crossed(m.prevZ, m.z) && Collision.inX(playerX, m.x, 1.1)) {
        hitMob(m);
      }
    }

    UI.updateHUD({
      count: Crowd.getCount(), score, dist,
      stage: Difficulty.getBosses() + 1, combo,
    });
  }

  // ---- 门事件处理 ----
  function handleGate(g) {
    const idx = Collision.gateIndex(playerX, g.xs, 1.3);
    if (idx < 0) return;
    const e = g.effects[idx];
    const n = Crowd.getCount();
    const net = Gates.netValue(e, n);
    const next = Utils.clamp(n + net, Config.CROWD.min, Config.CROWD.softLimit);
    Crowd.setTarget(next);
    score += Config.SCORE.gatePass;

    const delta = next - n;
    const fxPos = new THREE.Vector3(g.xs[idx], 2.4, 0);

    // 金币门：获得金币（不改变人数）
    if (e.op === 'coin') {
      const g = Storage.addGold(e.val);
      Storage.addStat('gold', e.val);
      Effects.showText('🪙 +' + e.val, '#f1c40f', fxPos, 1.2);
      AudioMgr.play('coin');
      UI.updateGold(g);
    } else if (delta > 0) {
      Effects.showText('+' + delta, '#3fbf6f', fxPos, 1.4);
      if (e.op === 'mul2') {
        AudioMgr.play('mul');
        Effects.shake(0.14);
        Effects.flash('win');
      } else {
        AudioMgr.play('gateGood');
      }
    } else if (delta < 0) {
      Effects.showText(String(delta), '#e8503f', fxPos, 1.4);
      if (e.op === 'div2') AudioMgr.play('div');
      else AudioMgr.play('gateBad');
    } else {
      AudioMgr.play('click');
    }

    // 连击：选中优势门
    if (idx === g.goodIndex) {
      combo++;
      const bonus = Config.SCORE.goodGate * combo;
      score += bonus;
      Effects.showText('好选择 +' + bonus, '#ffb03a', new THREE.Vector3(0, 3.2, 1.6), 1.0);
      Storage.setStat('maxCombo', combo);
      // 连击里程碑奖励（5/10/20/30 连击奖励新队员）
      const MILESTONES = [[5, 3], [10, 8], [20, 20], [30, 40]];
      for (const m of MILESTONES) {
        if (combo === m[0]) {
          Crowd.setTarget(Crowd.getTargetCount() + m[1]);
          Effects.showText('+' + m[1], '#3fbf6f', new THREE.Vector3(0, 3.6, 1.6), 1.5);
          UI.showBanner('🔥 连击 ' + m[0] + '！', '奖励 +' + m[1] + ' 名队员', 1.4);
          AudioMgr.play('powerup');
        }
      }
    } else {
      combo = 0;
    }
  }

  // ---- 障碍物碰撞 ----
  function hitObstacle(obs) {
    obs.hit = true;
    // 道具箱：护盾 / 狂暴
    if (obs.type === 'shield' || obs.type === 'rage') {
      activatePowerup(obs.type);
      return;
    }
    const d = Difficulty.getValue();
    const n = Crowd.getCount();
    let kill;
    if (obs.type === 'zone') {
      kill = Math.max(1, Math.floor(n * 0.1));
    } else {
      kill = Utils.randInt(2, 5) + Math.floor(d * 1.5);
    }
    // 轻微碰撞不致命：单次最多减 18%
    kill = Math.min(kill, Math.max(1, Math.floor(n * 0.18)));
    // 护盾格挡
    if (shieldT > 0) {
      Effects.showText('🛡 格挡', '#4dabf7', new THREE.Vector3(obs.x, 2.6, 0), 1.2);
      AudioMgr.play('shieldBlock');
    } else {
      Crowd.setTarget(Math.max(Config.CROWD.min, Crowd.getTargetCount() - kill));
      Effects.showText('-' + kill, '#e8503f', new THREE.Vector3(obs.x, 2.6, 0), 1.3);
      Effects.shake(0.28);
      AudioMgr.play('obstacle');
    }
    combo = 0;
  }

  // ---- 小怪碰撞：小怪被消灭，队伍损失其战力 ----
  function hitMob(m) {
    m.hit = true;
    Mobs.kill(m);
    score += Config.MOB.baseScore;
    Storage.addStat('mobs', 1);
    if (shieldT > 0) {
      Effects.showText('🪄 格挡', '#4dabf7', new THREE.Vector3(m.x, 2.4, 0), 1.2);
      AudioMgr.play('shieldBlock');
    } else {
      Crowd.setTarget(Math.max(Config.CROWD.min, Crowd.getTargetCount() - m.power));
      Effects.showText('-' + m.power, '#e8503f', new THREE.Vector3(m.x, 2.4, 0), 1.2);
      Effects.shake(0.2);
    }
    combo = 0;
  }

  // ---- 道具激活与计时 ----
  function activatePowerup(type) {
    Storage.addStat('powerups', 1);
    if (type === 'shield') shieldT = Config.POWERUP.shieldDur;
    else {
      rageT = Config.POWERUP.rageDur;
      AudioMgr.setRage(true); // BGM 临时提速，更燃
    }
    AudioMgr.play('powerup');
    Effects.flash('win');
    UI.showBanner(type === 'shield' ? '🛡 护盾激活！' : '⚡ 狂暴激活！',
      type === 'shield' ? '免疫一切减员 ' + Config.POWERUP.shieldDur + ' 秒' : 'Boss 战伤害 ×' + Config.POWERUP.rageMul + '（' + Config.POWERUP.rageDur + ' 秒）', 1.5);
    updatePowerups(0);
  }

  function updatePowerups(dt) {
    const wasRage = rageT > 0;
    if (shieldT > 0) { shieldT -= dt; if (shieldT <= 0) shieldT = 0; }
    if (rageT > 0) { rageT -= dt; if (rageT <= 0) rageT = 0; }
    if (wasRage && rageT <= 0) AudioMgr.setRage(false); // 狂暴结束恢复节奏
    // 光环显示与颜色
    if (shieldT > 0 || rageT > 0) {
      powerRing.visible = true;
      powerRing.material.color.setHex(shieldT > 0 ? 0x4dabf7 : 0xff5b4d);
      powerRing.position.x = playerX;
      powerRing.position.z = 0.6;
    } else {
      powerRing.visible = false;
    }
    // HUD 道具状态（每秒刷新一次）
    const s = Math.ceil(shieldT), r = Math.ceil(rageT);
    let txt = '';
    if (s > 0) txt += '🛡 ' + s + 's';
    if (r > 0) txt += (txt ? '  ' : '') + '⚡ ' + r + 's';
    UI.updatePowerup(txt);
  }

  // ===== Boss 流程 =====
  /** 世界调度触发 Boss 关卡 */
  function startBoss() {
    state = S.BOSS_INTRO;
    bossIntroT = 0;
    const stageNum = Difficulty.getBosses() + 1;
    BossSys.setCallbacks({
      onAppeared: () => {
        pendingState = S.BOSS_FIGHT;
        Crowd.setFight(new THREE.Vector3(0, 0, -11));
        AudioMgr.play('stageUp');
      },
      onAttack: bossAttack,
      onSkill: bossSkill,
      onReinforce: bossReinforce,
      onDied: bossWon,
    });
    BossSys.startAppear(
      new THREE.Vector3(0, 0, -13),
      Difficulty.getBossHp(),
      Difficulty.getBossAtkInterval(),
      stageNum,
    );
    UI.showBoss(BOSS_NAMES[(stageNum - 1) % BOSS_NAMES.length] + ' · Lv.' + stageNum, Difficulty.getBossHp());
    UI.showBanner('⚠ BOSS 来袭 ⚠', '队伍自动攻击，注意闪避！', 1.6);
    AudioMgr.play('bossAttack');
    AudioMgr.playTrack('boss'); // 切换战斗 BGM
  }

  /** Boss 出场阶段：队伍继续冲上前，速度渐停；出场动画结束后自动进入战斗 */
  function updateBossIntro(dt) {
    bossIntroT += dt;
    speed = Utils.damp(speed, 0, 2.6, dt);
    const target = Input.update(dt);
    playerX = Utils.damp(playerX, target, Config.PLAYER.smooth, dt);
    playerX = Utils.clamp(playerX, -Config.PLAYER.maxX, Config.PLAYER.maxX);
    Crowd.setPlayerX(playerX);
    World.update(dt, speed);
    Crowd.update(dt, speed > 1);
    BossSys.update(dt, playerX);
    if (bossIntroT > 8) { // 兜底：异常时强制进入战斗
      pendingState = S.BOSS_FIGHT;
      Crowd.setFight(new THREE.Vector3(0, 0, -11));
    }
  }

  /** 队伍损失（护盾可格挡；归零判负） */
  function crowdLoss(kill) {
    if (shieldT > 0) {
      Effects.showText('🛡 格挡', '#4dabf7', new THREE.Vector3(0, 2.5, -8), 1.2);
      AudioMgr.play('shieldBlock');
      return;
    }
    Crowd.setTarget(Math.max(0, Crowd.getTargetCount() - kill));
    Effects.showText('-' + kill, '#e8503f', new THREE.Vector3(0, 2.2, -8), 1.4);
    Effects.shake(0.4);
    AudioMgr.play('crowdHurt');
    if (Crowd.getTargetCount() <= 0) loseGame();
  }

  /** Boss 半血增援：空投新队员帮助翻盘 */
  function bossReinforce() {
    const bonus = 5 + Difficulty.getBosses() * 2;
    Crowd.setTarget(Crowd.getTargetCount() + bonus);
    Effects.showText('+' + bonus, '#3fbf6f', new THREE.Vector3(0, 3, -10), 1.6);
    Effects.explode(new THREE.Vector3(0, 3, -9), 0x3fbf6f, 12, 4);
    UI.showBanner('🚁 增援抵达！', '+' + bonus + ' 名新队员加入', 1.6);
    AudioMgr.play('stageUp');
  }

  /** Boss 攻击玩家队伍：按比例消灭队员 */
  function bossAttack() {
    const n = Crowd.getCount();
    crowdLoss(Math.max(1, Math.round(n * Difficulty.getBossKillRatio())));
  }

  /** Boss 专属技能 */
  function bossSkill(skill) {
    const n = Crowd.getCount();
    switch (skill.kind) {
      case 'flame': {
        // 烈焰吐息：额外大面积减员
        const kill = Math.max(2, Math.round(n * (skill.strong ? 0.07 : 0.05)));
        Effects.explode(new THREE.Vector3(0, 3, -13), 0xff6b35, 18, 5.5);
        Effects.shake(0.35);
        UI.showBanner('🔥 ' + skill.name + '！', '', 1.0);
        crowdLoss(kill);
        break;
      }
      case 'summon': {
        // 暗影召唤：小怪冲向队伍
        for (let i = 0; i < Config.MOB.bossSummonCount; i++) {
          const sx = [-4.5, 0, 4.5][i] + Utils.rand(-0.7, 0.7);
          Mobs.spawn(-17, sx, skill.strong ? 2 : 1);
        }
        UI.showBanner('👿 ' + skill.name + '！', '小怪来袭，注意躲避！', 1.2);
        AudioMgr.play('bossAttack');
        break;
      }
      case 'heal': {
        // 生命汲取：Boss 回血
        BossSys.heal(skill.strong ? 0.18 : 0.12);
        UI.showBanner('💚 ' + skill.name + '！', 'Boss 恢复了生命', 1.0);
        UI.updateBossBar(BossSys.getHP(), BossSys.getMaxHP());
        break;
      }
      case 'quake': {
        // 大地震击：重击 + 震屏
        const kill = Math.max(3, Math.round(n * 0.06));
        Effects.shake(0.7);
        Effects.flash('hit');
        UI.showBanner('💥 ' + skill.name + '！', '', 1.0);
        crowdLoss(kill);
        break;
      }
    }
  }

  /** 战斗阶段：队伍按人数持续输出伤害（狂暴翻倍）；玩家可移动躲避召唤小怪 */
  function updateBossFight(dt) {
    speed = 0;
    World.update(dt, 0);
    Crowd.update(dt, false);
    BossSys.update(dt, playerX);
    updatePowerups(dt);

    // 玩家左右移动（躲避小怪）
    const target = Input.update(dt);
    playerX = Utils.damp(playerX, target, Config.PLAYER.smooth, dt);
    playerX = Utils.clamp(playerX, -Config.PLAYER.maxX, Config.PLAYER.maxX);
    Crowd.setPlayerX(playerX);

    // 召唤的小怪碰撞
    for (const m of Mobs.getActive()) {
      if (Collision.crossed(m.prevZ, m.z) && Collision.inX(playerX, m.x, 1.1)) {
        hitMob(m);
      }
    }

    // Boss 弹幕命中（需左右躲避）
    for (const b of BossSys.getBullets()) {
      if (b.active && Collision.crossed(b.prevZ, b.mesh.position.z) && Collision.inX(playerX, b.mesh.position.x, 0.95)) {
        BossSys.hitBullet(b);
        crowdLoss(1);
      }
    }

    const n = Crowd.getCount();
    if (n > 0) {
      // 持续伤害（每 0.45s 结算一次，显示伤害数字；狂暴 ×2）
      const mul = rageT > 0 ? Config.POWERUP.rageMul : 1;
      dmgAccum += n * Difficulty.getDpsPerMan() * mul * dt;
      dmgTimer -= dt;
      if (dmgTimer <= 0) {
        dmgTimer = 0.45;
        const dmg = Math.round(dmgAccum);
        dmgAccum = 0;
        if (dmg > 0) {
          const died = BossSys.hit(dmg);
          Effects.showText(String(dmg), '#ffd43b', new THREE.Vector3(0, 5.5, -13), 1.3);
          AudioMgr.play('bossHit');
          Effects.shake(0.16);
          UI.updateBossBar(BossSys.getHP(), BossSys.getMaxHP());
          if (died) UI.updateBossBar(0, BossSys.getMaxHP());
        }
      }
    }
    UI.updateHUD({ count: Crowd.getCount(), score, dist, stage: Difficulty.getBosses() + 1, combo });
  }

  /** 击败 Boss：奖励人数 + 大分，进入胜利过渡 */
  function bossWon() {
    pendingState = S.BOSS_WIN;
    bossWinT = 0;
    const stageNum = Difficulty.getBosses() + 1;
    score += Config.SCORE.bossKill * stageNum;
    combo = 0;
    Storage.addStat('bosses', 1);
    AudioMgr.playTrack('run'); // 恢复跑酷 BGM
    // 奖励队伍 +10 人
    Crowd.setTarget(Crowd.getTargetCount() + 10);
    Effects.showText('+10', '#3fbf6f', new THREE.Vector3(0, 2.5, -8), 1.6);
    AudioMgr.play('win');
    Effects.flash('win');
    UI.updateHUD({ count: Crowd.getCount(), score, dist, stage: stageNum, combo });
  }

  /** 胜利过渡：Boss 倒下动画后进入下一阶段 */
  function updateBossWin(dt) {
    bossWinT += dt;
    speed = Utils.damp(speed, 0, 3, dt);
    World.update(dt, 0);
    Crowd.update(dt, false);
    BossSys.update(dt, playerX);
    if (bossWinT > 1.9) {
      // 进入下一阶段
      Difficulty.addBoss();
      World.nextStage();
      World.resetSpawner();
      Crowd.setRun();
      UI.hideBoss();
      const stageNum = Difficulty.getBosses() + 1;
      AudioMgr.setStage(stageNum);
      UI.showBanner('第 ' + stageNum + ' 阶段', '难度提升，继续冲！', 1.8);
      pendingState = S.PLAY;
    }
  }

  // ===== 失败 =====
  function loseGame() {
    state = S.OVER;
    overT = 0;
    timeScale = 0.28; // 慢动作
    Effects.shake(0.9);
    Effects.flash('hit');
    AudioMgr.play('lose');
    AudioMgr.playTrack('menu');
  }

  function updateOver(dt) {
    // 慢动作中继续渲染世界残影
    const target = Input.update(dt);
    playerX = Utils.damp(playerX, target, Config.PLAYER.smooth, dt);
    Crowd.setPlayerX(playerX);
    World.update(dt, speed * 0.4);
    Crowd.update(dt, false);
    overT += dt / timeScale; // 按真实时间计时
    if (overT > 1.5) {
      timeScale = 1;
      // 累计统计与成就检查
      Storage.addStat('dist', Math.floor(dist));
      Storage.setStat('peak', Crowd.getPeak());
      Storage.setStat('score', score);
      const isRecord = Storage.submitScore(score);
      Achievements.checkAll();
      UI.showGameOver({
        score, dist, bosses: Difficulty.getBosses(), peak: Crowd.getPeak(),
      }, isRecord);
      pendingState = S.PAUSE; // 结算界面下冻结游戏（复用暂停渲染逻辑）
    }
  }

  // ===== 游戏流程控制 =====
  function startGame() {
    AudioMgr.init();
    AudioMgr.playTrack('run');
    AudioMgr.setStage(1);
    Difficulty.reset();
    World.resetSpawner();
    Crowd.reset();
    Gates.reset();
    Obstacles.reset();
    Mobs.reset();
    BossSys.reset();
    playerX = 0; score = 0; dist = 0; combo = 0; speed = 0;
    timeScale = 1; overT = 0; dmgAccum = 0; dmgTimer = 0;
    shieldT = 0; rageT = 0;
    Input.reset();
    // 应用已装备皮肤
    const skin = Config.SKINS.find(s => s.id === Storage.getEquippedSkin()) || Config.SKINS[0];
    Crowd.setSkin(skin);
    // 应用已装备赛道皮肤
    const track = Config.SKIN_TRACKS.find(t => t.id === Storage.getEquippedTrack()) || Config.SKIN_TRACKS[0];
    World.applyTrack(track);
    state = S.PLAY;
    UI.showGame();
    UI.updateGold(Storage.getGold());
    UI.updatePowerup('');
    UI.updateHUD({ count: 1, score: 0, dist: 0, stage: 1, combo: 0 });
  }

  function pause() {
    if (state !== S.PLAY && state !== S.BOSS_INTRO && state !== S.BOSS_FIGHT && state !== S.BOSS_WIN) return;
    state = S.PAUSE;
    AudioMgr.playTrack('menu');
    UI.showPause();
  }

  function resume() {
    if (state !== S.PAUSE) return;
    state = S.PLAY;
    AudioMgr.playTrack('run');
    UI.hidePause();
  }

  function backToMenu() {
    state = S.MENU;
    AudioMgr.playTrack('menu');
    UI.hidePause();
    UI.showMenu(Storage.getHighScore());
    Crowd.setTarget(24);
    Crowd.setPlayerX(0);
    Gates.reset(); Obstacles.reset(); Mobs.reset(); BossSys.reset();
  }

  function onResize() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  }

  // ---- 调试接口（供 ?autotest=1 冒烟测试使用） ----
  return {
    init,
    startGame,
    getState: () => state,
    getScore: () => score,
    getDist: () => dist,
    getSpeed: () => speed,
    getPowerups: () => ({ shield: shieldT, rage: rageT }),
    _forceLose: loseGame, // 测试用：强制失败
  };
})();

// 页面加载完成后启动
window.addEventListener('DOMContentLoaded', Main.init);

// ---- 自动化冒烟测试（开发用）：?autotest=1 ----
// 自动开始游戏并周期性上报状态；?fail=1 时 8 秒后强制失败，
// 验证“失败→慢动作→结算→重新开始”完整流程
window.addEventListener('DOMContentLoaded', () => {
  const params = new URLSearchParams(location.search);
  if (params.get('autotest') !== '1') return;
  let failFired = false, restartDone = false, overSeen = false;
  setTimeout(() => {
    try {
      document.getElementById('btn-start').click();
    } catch (e) { console.error('[AUTOTEST] start failed:', e); }
    if (params.get('fail') === '1') {
      setTimeout(() => { if (!failFired) { failFired = true; Main._forceLose(); } }, 8000);
    }
    // 技能测试：开局即视为击败 2 个 Boss（阶段 3，Boss 会使用暗影召唤）
    if (params.get('skill') === '1') {
      setTimeout(() => { Difficulty.addBoss(); Difficulty.addBoss(); }, 500);
    }
    // 道具测试：2 秒后在玩家正前方放护盾箱与狂暴箱
    if (params.get('power') === '1') {
      setTimeout(() => {
        Obstacles.spawn(-4, 'shield', 0);
        Obstacles.spawn(-10, 'rage', 0);
        console.log('[AUTOTEST] powerup boxes spawned');
      }, 2000);
    }
    // 金币门测试：2 秒后清空现有门，在玩家路径放一组门（左=金币门，右=+10）
    if (params.get('coin') === '1') {
      setTimeout(() => {
        Gates.reset();
        const ok = Gates.spawn(-4, {
          effects: [
            { op: 'coin', val: 30, text: '🪙 +30', good: false },
            { op: 'plus', val: 10, text: '+10', good: true },
          ],
          goodIndex: 1, count: 2,
        });
        console.log('[AUTOTEST] coin gate spawned:', !!ok);
      }, 2000);
    }
    // 大人口测试：开局把队伍扩到 80 人（便于验证 Boss 弹幕/增援）
    if (params.get('crowd') === '1') {
      setTimeout(() => { Crowd.setTarget(80); console.log('[AUTOTEST] crowd set to 80'); }, 1000);
    }
    // 存档文件测试：收集/导入/非法文件拒绝
    if (params.get('save') === '1') {
      setTimeout(() => {
        try {
          const c = Save.collect();
          console.log('[AUTOTEST] save collect:', JSON.stringify({ v: c.version, g: c.gold, s: c.skins.length, t: c.tracks.length, a: c.achievements.length }));
          Save.exportFile(); // 触发下载，确认不抛错
          console.log('[AUTOTEST] save export ok');
          const fake = JSON.stringify({
            game: 'math-rush', version: 1, highscore: 8888, gold: 555,
            skins: ['default', 'red'], skinEquip: 'red',
            tracks: ['classic', 'candy'], trackEquip: 'candy',
            achievements: ['first_win'], stats: { dist: 1234 }, muted: true,
          });
          Save.importFile(new File([fake], Save.FILE_NAME, { type: 'application/json' }))
            .then(r => {
              console.log('[AUTOTEST] save import ok:', JSON.stringify(r));
              return Save.importFile(new File(['{"foo":1}'], 'bad.json', { type: 'application/json' }));
            })
            .then(() => console.log('[AUTOTEST] save import BAD-FILE-ACCEPTED'))
            .catch(e => console.log('[AUTOTEST] save import bad rejected:', e.message));
        } catch (e) { console.log('[AUTOTEST] save test ERR:', e.message); }
      }, 1500);
    }
    // 天气注入测试：推进到雪天/浓雾/极光阶段
    if (params.get('weather') === '1') {
      setTimeout(() => {
        World.nextStage(); World.nextStage(); World.nextStage(); World.nextStage(); // 阶段 5 雪天
        console.log('[AUTOTEST] weather -> snow stage');
        setTimeout(() => {
          World.nextStage(); // 阶段 6 浓雾
          console.log('[AUTOTEST] weather -> fog stage');
          setTimeout(() => {
            World.nextStage(); // 阶段 7 极光
            console.log('[AUTOTEST] weather -> aurora stage');
          }, 3000);
        }, 3000);
      }, 2000);
    }
    // 成就测试：注入统计并触发检查
    if (params.get('ach') === '1') {
      setTimeout(() => {
        Storage.addStat('bosses', 5);
        Storage.addStat('gold', 1500);
        Storage.setStat('score', 6000);
        const n = Achievements.checkAll();
        console.log('[AUTOTEST] achievements unlocked:', n);
      }, 3000);
    }
    if (params.get('shop') === '1') {
      setTimeout(() => {
        Storage.addGold(999);
        document.getElementById('btn-shop').click();
        setTimeout(() => {
          const cards = document.getElementById('shop-list').children.length;
          console.log('[AUTOTEST] shop cards:', cards);
          const btns = document.querySelectorAll('.skin-btn');
          if (btns.length > 1) btns[1].click(); // 购买红皮肤
          setTimeout(() => {
            console.log('[AUTOTEST] skin owned:', Storage.isSkinOwned('red'), 'equipped:', Storage.getEquippedSkin());
            document.getElementById('btn-shop-back').click();
          }, 300);
        }, 300);
      }, 2000);
    }
    // 大人口压力测试：5 秒后强制扩到 1500 人
    if (params.get('big') === '1') {
      setTimeout(() => { Crowd.setTarget(1500); console.log('[AUTOTEST] big-crowd setTarget(1500)'); }, 5000);
    }
    setInterval(() => {
      const st = Main.getState();
      if (st === 'over') overSeen = true;
      // 结算后自动点击“再来一局”，验证重开
      if (st === 'pause' && overSeen && !restartDone) {
        restartDone = true;
        try { document.getElementById('btn-restart').click(); } catch (e) { /* ignore */ }
      }
      console.log('[AUTOTEST]', JSON.stringify({
        state: st,
        count: Crowd.getCount(),
        score: Math.floor(Main.getScore()),
        dist: Math.floor(Main.getDist()),
        speed: Main.getSpeed().toFixed(1),
        obstacles: Obstacles.getActive().length,
        mobs: Mobs.getActive().length,
        bullets: BossSys.getBullets().filter(b => b.active).length,
        gates: Gates.getActiveCount(),
        boss: BossSys.getState(),
        hp: BossSys.getHP() + '/' + BossSys.getMaxHP(),
        gold: Storage.getGold(),
        ach: Storage.getAchievements().length,
        rein: BossSys.getReinforceDone() ? 1 : 0,
        power: (Main.getPowerups().shield > 0 ? 'S' : '') + (Main.getPowerups().rage > 0 ? 'R' : ''),
        capacity: Crowd.getCapacity(),
      }));
    }, 1000);
  }, 400);
});
