/* ============================================================
 * boss.js — Boss 战斗系统（生命值 + 攻击力模型）
 * Boss 拥有生命值；队伍按人数输出伤害（每小人 dps），
 * Boss 每攻击间隔消灭队伍一定比例的小人。
 * 状态机：隐藏 → 出场(APPEAR) → 战斗(FIGHT) → 倒下(DYING) → 死亡
 * 通过回调与 main 交互：onAppeared / onAttack / onDied
 * ============================================================ */
window.BossSys = (function () {
  'use strict';

  const S = { HIDDEN: 'hidden', APPEAR: 'appear', FIGHT: 'fight', DYING: 'dying', DEAD: 'dead' };

  let scene = null;
  let group = null;
  let bodyMesh = null, headMesh = null, armL = null, armR = null;
  let eyeL = null, eyeR = null, hornL = null, hornR = null;
  let legMat = null, bodyMat = null, headMat = null, armMat = null;
  const flashable = []; // 受击闪白的材质

  let state = S.HIDDEN;
  let hp = 100, maxHp = 100;
  let appearT = 0, appearDur = 0.9;
  let atkTimer = 1.2, atkInterval = 1.3;
  let skillTimer = 6;    // 专属技能计时
  let bulletTimer = 3;   // 弹幕齐射计时
  let swing = 0;          // 挥臂动画 0..1
  let flashT = 0;         // 闪白计时
  let dyingT = 0, dyingDur = 1.0;
  let pos = new THREE.Vector3(0, 0, -13);
  let stage = 1;
  let baseScale = 1;      // 阶段体型缩放
  let reinforceDone = false; // 半血增援是否已触发

  // 回调
  let onAppeared = null, onAttack = null, onDied = null, onSkill = null, onReinforce = null;

  // ---- 弹幕系统（对象池） ----
  const BULLET_MAX = 14;
  const bullets = [];
  const bulletGeo = new THREE.SphereGeometry(0.3, 8, 6);
  const bulletMat = new THREE.MeshBasicMaterial({ color: 0xff4d4d });

  // Boss 专属技能（按阶段配置，阶段 6+ 循环强化版）
  const SKILLS = {
    1: null,
    2: { name: '烈焰吐息', interval: 5.5, kind: 'flame' },
    3: { name: '暗影召唤', interval: 6.5, kind: 'summon' },
    4: { name: '生命汲取', interval: 9,   kind: 'heal' },
    5: { name: '大地震击', interval: 7,   kind: 'quake' },
    6: { name: '烈焰吐息·极', interval: 4.5, kind: 'flame', strong: true },
    7: { name: '暗影召唤·极', interval: 5,   kind: 'summon', strong: true },
    8: { name: '生命汲取·极', interval: 7,   kind: 'heal', strong: true },
    9: { name: '大地震击·极', interval: 5.5, kind: 'quake', strong: true },
  };

  /** 当前阶段技能 */
  function getSkill() {
    const s = SKILLS[stage];
    if (s) return s;
    // 阶段 6+ 循环使用 5~8 的技能
    const cycle = 5 + ((stage - 5) % 4);
    return SKILLS[cycle];
  }

  const PALETTES = [
    { body: 0x5c8df0, head: 0x6ea0ff, arm: 0x4a76d8, leg: 0x3f66bd, accent: 0xffd43b }, // 阶段1 蓝
    { body: 0xe0554f, head: 0xff6b61, arm: 0xc73e38, leg: 0xa8322d, accent: 0xfff1a8 }, // 阶段2 红
    { body: 0x6a4fb3, head: 0x7d5fd1, arm: 0x5a3f9e, leg: 0x4a3486, accent: 0x9dff57 }, // 阶段3 紫
    { body: 0x2f9e6e, head: 0x3fbf85, arm: 0x27885c, leg: 0x1f6f4b, accent: 0xff9f1c }, // 阶段4 绿
    { body: 0x8c5a2b, head: 0xa06e38, arm: 0x74471f, leg: 0x5e3a18, accent: 0xff5b4d }, // 阶段5 棕
  ];

  function buildModel() {
    group = new THREE.Group();

    bodyMat = new THREE.MeshLambertMaterial();
    headMat = new THREE.MeshLambertMaterial();
    armMat = new THREE.MeshLambertMaterial();
    legMat = new THREE.MeshLambertMaterial();
    flashable.push(bodyMat, headMat, armMat, legMat);

    // 身体
    bodyMesh = new THREE.Mesh(new THREE.BoxGeometry(3.3, 3.3, 2.5), bodyMat);
    bodyMesh.position.y = 3.5;
    // 头
    headMesh = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.6, 1.6), headMat);
    headMesh.position.y = 6.0;
    // 腿
    const legGeo = new THREE.BoxGeometry(1.1, 2.8, 1.6);
    const legL = new THREE.Mesh(legGeo, legMat); legL.position.set(-1.05, 1.4, 0);
    const legR = new THREE.Mesh(legGeo, legMat); legR.position.set(1.05, 1.4, 0);
    // 手臂（可挥舞）
    const armGeo = new THREE.BoxGeometry(0.9, 3.0, 1.0);
    armL = new THREE.Mesh(armGeo, armMat); armL.position.set(-2.55, 3.6, 0);
    armR = new THREE.Mesh(armGeo, armMat); armR.position.set(2.55, 3.6, 0);
    // 拳头
    const fistGeo = new THREE.BoxGeometry(1.1, 1.0, 1.1);
    const fistL = new THREE.Mesh(fistGeo, armMat); fistL.position.set(-2.55, 1.9, 0);
    const fistR = new THREE.Mesh(fistGeo, armMat); fistR.position.set(2.55, 1.9, 0);
    // 眼睛（发光红）
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xff2020 });
    const eyeGeo = new THREE.SphereGeometry(0.24, 8, 6);
    eyeL = new THREE.Mesh(eyeGeo, eyeMat); eyeL.position.set(-0.55, 6.15, 0.85);
    eyeR = new THREE.Mesh(eyeGeo, eyeMat); eyeR.position.set(0.55, 6.15, 0.85);
    // 角（后期阶段可见）
    const hornGeo = new THREE.ConeGeometry(0.42, 1.3, 6);
    const hornMat = new THREE.MeshLambertMaterial({ color: 0xfff3c4 });
    hornL = new THREE.Mesh(hornGeo, hornMat); hornL.position.set(-0.6, 7.0, 0);
    hornR = new THREE.Mesh(hornGeo, hornMat); hornR.position.set(0.6, 7.0, 0);

    group.add(bodyMesh, headMesh, legL, legR, armL, armR, fistL, fistR, eyeL, eyeR, hornL, hornR);
    group.visible = false;
    scene.add(group);

    // 弹幕球池
    for (let i = 0; i < BULLET_MAX; i++) {
      const mesh = new THREE.Mesh(bulletGeo, bulletMat);
      mesh.visible = false;
      scene.add(mesh);
      bullets.push({ mesh, vel: new THREE.Vector3(), prevZ: 0, active: false, life: 0 });
    }
  }

  function init(scn) {
    scene = scn;
    buildModel();
  }

  function reset() {
    state = S.HIDDEN;
    group.visible = false;
    group.rotation.set(0, 0, 0);
    group.scale.set(1, 1, 1);
    group.position.copy(pos);
    reinforceDone = false;
    for (const b of bullets) {
      b.active = false;
      b.mesh.visible = false;
    }
  }

  /** 设置生命值与攻击间隔 */
  function setStats(hpVal, interval) {
    maxHp = hpVal; hp = hpVal;
    atkInterval = interval;
    atkTimer = interval * 0.7;
  }

  function setStage(s) {
    stage = s;
    const p = PALETTES[(s - 1) % PALETTES.length];
    bodyMat.color.setHex(p.body);
    headMat.color.setHex(p.head);
    armMat.color.setHex(p.arm);
    legMat.color.setHex(p.leg);
    // 后期 Boss 更大、有角
    baseScale = 1 + Math.min(0.6, (s - 1) * 0.18);
    hornL.visible = hornR.visible = s >= 2;
    if (s >= 3) { hornL.scale.set(1.6, 1.6, 1.6); hornR.scale.set(1.6, 1.6, 1.6); }
    else { hornL.scale.set(1, 1, 1); hornR.scale.set(1, 1, 1); }
  }

  /** 注册回调 */
  function setCallbacks(cb) {
    onAppeared = cb.onAppeared || null;
    onAttack = cb.onAttack || null;
    onDied = cb.onDied || null;
    onSkill = cb.onSkill || null;
    onReinforce = cb.onReinforce || null;
  }

  /** 发射一颗弹幕（从 Boss 位置飞向玩家方向） */
  function spawnBullet(origin, dir) {
    const b = bullets.find(x => !x.active);
    if (!b) return;
    b.active = true;
    b.life = 6;
    b.mesh.position.copy(origin);
    b.mesh.visible = true;
    b.vel.copy(dir).multiplyScalar(9.5);
    b.prevZ = origin.z;
  }

  /** 按阶段发射弹幕阵型：直线 / 扇形 / 双波 / 环形 */
  function fireBullets(playerX) {
    const origin = new THREE.Vector3(0, 2.2, -13);
    const target = new THREE.Vector3(playerX, 0, 0);
    const base = target.clone().sub(origin).normalize();
    const axis = new THREE.Vector3(0, 1, 0);
    const s = stage;
    if (s <= 2) {
      // 直线 3 颗（小角度散射）
      for (let k = -1; k <= 1; k++) spawnBullet(origin, base.clone().applyAxisAngle(axis, k * 0.11));
    } else if (s === 3) {
      // 扇形 5 颗
      for (let k = -2; k <= 2; k++) spawnBullet(origin, base.clone().applyAxisAngle(axis, k * 0.17));
    } else if (s === 4) {
      // 双波：第一波扇形，0.55s 后第二波
      for (let k = -2; k <= 2; k++) spawnBullet(origin, base.clone().applyAxisAngle(axis, k * 0.17));
      const o2 = origin.clone();
      const b2 = base.clone();
      setTimeout(() => {
        for (let k = -2; k <= 2; k++) spawnBullet(o2, b2.clone().applyAxisAngle(axis, k * 0.17));
      }, 550);
    } else {
      // 环形 8 颗
      for (let k = 0; k < 8; k++) spawnBullet(origin, base.clone().applyAxisAngle(axis, k * Math.PI / 4));
    }
    AudioMgr.play('bossAttack'); // 发射音
  }

  /** 弹幕被命中（main 调用，回收并爆炸） */
  function hitBullet(b) {
    if (!b.active) return;
    b.active = false;
    b.mesh.visible = false;
    Effects.explode(b.mesh.position.clone(), 0xff4d4d, 6, 3);
  }

  function getBullets() { return bullets; }
  function getReinforceDone() { return reinforceDone; }

  /** 开始出场 */
  function startAppear(p, hpVal, interval, s) {
    setStage(s);
    setStats(hpVal, interval);
    state = S.APPEAR;
    appearT = 0;
    pos.copy(p);
    group.position.copy(p);
    group.rotation.set(0, 0, 0);
    group.scale.set(0.01, 0.01, 0.01);
    group.visible = true;
  }

  /** 战斗开始（出场动画结束后调用） */
  function startFight() {
    state = S.FIGHT;
    atkTimer = atkInterval * 0.8;
    if (onAppeared) onAppeared();
  }

  /** 受到伤害，返回是否已死亡 */
  function hit(dmg) {
    if (state !== S.FIGHT) return false;
    hp -= dmg;
    flashT = 0.09; // 闪白
    if (hp <= 0) {
      hp = 0;
      state = S.DYING;
      dyingT = 0;
      // 死亡：爆炸 + 音效 + 屏幕闪光
      const cp = group.position.clone();
      cp.y = 4;
      Effects.explode(cp, 0xffd43b, 26, 7);
      Effects.explode(cp, PALETTES[(stage - 1) % PALETTES.length].body, 18, 5);
      Effects.shake(0.5);
      AudioMgr.play('bossDie');
      Effects.flash('win');
      group.rotation.set(0, 0, 0);
    }
    return hp <= 0;
  }

  function getHP() { return Math.max(0, Math.ceil(hp)); }
  function getMaxHP() { return maxHp; }
  function getState() { return state; }
  function getPos() { return pos; }

  /** Boss 恢复生命（生命汲取技能） */
  function heal(ratio) {
    if (state !== S.FIGHT) return;
    hp = Math.min(maxHp, hp + maxHp * ratio);
    Effects.explode(new THREE.Vector3(pos.x, 4, pos.z), 0x2fbf6f, 12, 3);
    AudioMgr.play('heal');
  }

  /** 每帧更新（playerX 用于弹幕瞄准） */
  function update(dt, playerX) {
    if (state === S.HIDDEN || state === S.DEAD) return;

    // 挥臂动画衰减
    swing = Math.max(0, swing - dt * 3.2);
    const s = Math.sin(swing * Math.PI);
    armL.rotation.x = -s * 1.5;
    armR.rotation.x = -s * 1.5;
    // 呼吸浮动
    group.position.y = Math.sin(performance.now() * 0.002) * 0.06 * (state === S.FIGHT ? 1 : 0);

    if (state === S.APPEAR) {
      appearT += dt;
      const k = Math.min(1, appearT / appearDur);
      // 弹性出场（叠加阶段体型缩放）
      const s2 = (1 + 2.7 * Math.pow(k - 1, 3) + 1.7 * Math.pow(k - 1, 2)) * baseScale;
      group.scale.set(s2, s2, s2);
      if (k >= 1) startFight();
    } else if (state === S.FIGHT) {
      // 受击闪白恢复
      if (flashT > 0) {
        flashT -= dt;
        if (flashT <= 0) {
          const p = PALETTES[(stage - 1) % PALETTES.length];
          bodyMat.color.setHex(p.body); headMat.color.setHex(p.head);
          armMat.color.setHex(p.arm); legMat.color.setHex(p.leg);
        } else {
          for (const m of flashable) m.color.setHex(0xffffff);
        }
      }
      // 攻击计时
      atkTimer -= dt;
      if (atkTimer <= 0) {
        atkTimer = atkInterval;
        swing = 1;
        if (onAttack) onAttack();
      }
      // 专属技能计时
      const skill = getSkill();
      if (skill) {
        skillTimer -= dt;
        if (skillTimer <= 0) {
          skillTimer = skill.interval;
          if (onSkill) onSkill(skill);
        }
      }
      // 弹幕齐射（随阶段越来越密）
      bulletTimer -= dt;
      if (bulletTimer <= 0) {
        bulletTimer = Math.max(2.0, 3.4 - stage * 0.2);
        fireBullets(playerX || 0);
      }
      // 半血增援（仅一次）
      if (!reinforceDone && hp < maxHp * 0.5) {
        reinforceDone = true;
        if (onReinforce) onReinforce();
      }
    } else if (state === S.DYING) {
      dyingT += dt;
      const k = Math.min(1, dyingT / dyingDur);
      // 向后倒下 + 下沉
      group.rotation.z = -k * Math.PI * 0.45;
      group.rotation.x = k * 0.12;
      group.position.y = -k * 1.2;
      group.scale.setScalar(Math.max(0.01, 1 - k * 0.25) * baseScale);
      if (k >= 1) {
        state = S.DEAD;
        group.visible = false;
        if (onDied) onDied();
      }
    }
    // 弹幕移动
    for (const b of bullets) {
      if (!b.active) continue;
      b.prevZ = b.mesh.position.z;
      b.mesh.position.addScaledVector(b.vel, dt);
      b.life -= dt;
      if (b.life <= 0 || b.mesh.position.z > 3) {
        b.active = false;
        b.mesh.visible = false;
      }
    }
  }

  return {
    init, reset, update, hit, heal,
    setStage, setCallbacks, startAppear, startFight,
    getHP, getMaxHP, getState, getPos, getSkill,
    getBullets, hitBullet, getReinforceDone,
  };
})();
