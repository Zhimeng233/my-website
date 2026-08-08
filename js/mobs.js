/* ============================================================
 * mobs.js — 小怪系统（消耗型敌人）
 * 小怪出现在道路前方，缓慢向队伍移动；撞上队伍时触发战斗：
 * 小怪被消灭（爆炸 + 得分 + 金币），队伍损失其战力人数。
 * Boss 的"暗影召唤"技能也通过本模块生成小怪。
 * ============================================================ */
window.Mobs = (function () {
  'use strict';

  const M = Config.MOB;
  const RECYCLE_Z = 34;

  let scene = null;
  const items = []; // 对象池

  const COLORS = [0xff6b6b, 0x9775fa, 0x69db7c, 0xff922b, 0x4dabf7];

  /** 构建小怪模型（圆润多边形身体 + 眼睛 + 角） */
  function build() {
    const g = new THREE.Group();
    const color = Utils.choice(COLORS);
    // 身体（低多边形球）
    const body = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.55, 0),
      new THREE.MeshLambertMaterial({ color }),
    );
    body.position.y = 0.55;
    body.rotation.y = Math.random() * Math.PI;
    // 眼睛（白球 + 黑瞳）
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const pupilMat = new THREE.MeshBasicMaterial({ color: 0x222222 });
    for (const sx of [-0.22, 0.22]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), eyeMat);
      eye.position.set(sx, 0.68, 0.42);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 5), pupilMat);
      pupil.position.set(sx, 0.68, 0.55);
      g.add(eye, pupil);
    }
    // 角
    const hornMat = new THREE.MeshLambertMaterial({ color: 0xfff3c4 });
    for (const sx of [-0.3, 0.3]) {
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.4, 6), hornMat);
      horn.position.set(sx, 1.05, 0);
      horn.rotation.z = sx > 0 ? -0.4 : 0.4;
      g.add(horn);
    }
    g.visible = false;
    return { group: g, data: { color } };
  }

  function init(scn) {
    scene = scn;
    for (let i = 0; i < M.maxActive; i++) {
      const it = build();
      it.group.userData.mob = it;
      scene.add(it.group);
      items.push(Object.assign(it, {
        active: false, z: 0, x: 0, prevZ: 0, power: 1, hit: false, phase: Math.random() * 6,
      }));
    }
  }

  function reset() {
    for (const it of items) { it.active = false; it.group.visible = false; }
  }

  /** 生成一只小怪（z 处，战力 power） */
  function spawn(z, x, power) {
    const it = items.find(i => !i.active);
    if (!it) return null;
    it.active = true;
    it.hit = false;
    it.z = z;
    it.prevZ = z;
    it.x = x;
    it.power = power || 1;
    it.group.position.set(x, 0, z);
    it.group.visible = true;
    return it;
  }

  /** 小怪被击败：爆炸回收（main 调用以触发减员与得分） */
  function kill(it) {
    if (!it.active) return;
    it.active = false;
    it.group.visible = false;
    Effects.explode(it.group.position.clone(), it.data.color, 10, 4);
    AudioMgr.play('mobDie');
  }

  /** 每帧更新：小怪相对世界向队伍移动 + 弹跳动画 */
  function update(dt, worldSpeed) {
    for (const it of items) {
      if (!it.active) continue;
      it.prevZ = it.z;
      it.z += (worldSpeed + M.speed) * dt;
      it.group.position.z = it.z;
      // 弹跳
      it.group.position.y = Math.abs(Math.sin(performance.now() * 0.006 + it.phase)) * 0.28;
      it.group.rotation.y += dt * 2.5;
      if (it.z > RECYCLE_Z) {
        it.active = false;
        it.group.visible = false;
      }
    }
  }

  /** 活跃小怪列表（供碰撞检测） */
  function getActive() {
    const list = [];
    for (const it of items) if (it.active && !it.hit) list.push(it);
    return list;
  }

  return { init, reset, spawn, kill, update, getActive };
})();
