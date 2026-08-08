/* ============================================================
 * obstacles.js — 障碍物系统（对象池）
 * 类型：
 *   barrier 固定路障 | mover 左右移动的墙 | spinner 旋转横杆
 *   trap    地面尖刺陷阱 | zone    减员区域（穿过 -10%）
 * 所有障碍物从远处生成，随世界向玩家移动，越过 z=0 后回收
 * ============================================================ */
window.Obstacles = (function () {
  'use strict';

  const O = Config.OBSTACLE;
  const MAX = O.maxActive;
  const RECYCLE_Z = 34;

  // 共享几何体
  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const coneGeo = new THREE.ConeGeometry(0.5, 1, 8);

  const items = []; // 对象池
  let scene = null;

  /** 创建各类障碍物模型 */
  function build(type) {
    const g = new THREE.Group();
    const data = { type, halfW: 1.2, baseX: 0, amp: 0, freq: 0, phase: 0, danger: true };

    if (type === 'barrier') {
      // 橙色路障
      const body = new THREE.Mesh(boxGeo, new THREE.MeshLambertMaterial({ color: 0xff8c42 }));
      body.scale.set(2.2, 1.7, 1.1); body.position.y = 0.85;
      const stripe = new THREE.Mesh(boxGeo, new THREE.MeshLambertMaterial({ color: 0xffd166 }));
      stripe.scale.set(2.25, 0.4, 1.15); stripe.position.y = 1.15;
      const top = new THREE.Mesh(boxGeo, new THREE.MeshLambertMaterial({ color: 0xe8503f }));
      top.scale.set(0.7, 0.5, 0.7); top.position.y = 1.95;
      g.add(body, stripe, top);
      data.halfW = 1.2;
    } else if (type === 'mover') {
      // 左右移动的墙（紫色高墙）
      const wall = new THREE.Mesh(boxGeo, new THREE.MeshLambertMaterial({ color: 0x9775fa }));
      wall.scale.set(2.0, 2.8, 0.6); wall.position.y = 1.4;
      const stripe = new THREE.Mesh(boxGeo, new THREE.MeshLambertMaterial({ color: 0xd0bfff }));
      stripe.scale.set(2.05, 0.5, 0.65); stripe.position.y = 2.2;
      g.add(wall, stripe);
      data.halfW = 1.05;
      data.amp = Utils.rand(2.2, 3.6);
      data.freq = Utils.rand(0.6, 1.1);
      data.phase = Math.random() * Math.PI * 2;
    } else if (type === 'spinner') {
      // 旋转横杆（绕 Z 轴旋转，水平时危险）
      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.12, 0.12, 1.6, 8),
        new THREE.MeshLambertMaterial({ color: 0x9aa5b1 }),
      );
      pole.position.y = 1.3;
      const bar = new THREE.Mesh(boxGeo, new THREE.MeshLambertMaterial({ color: 0xff6b6b }));
      bar.scale.set(3.8, 0.2, 0.2); bar.position.y = 1.3;
      const tip1 = new THREE.Mesh(boxGeo, new THREE.MeshLambertMaterial({ color: 0xffd43b }));
      tip1.scale.set(0.45, 0.45, 0.45); tip1.position.set(1.9, 1.3, 0);
      const tip2 = tip1.clone(); tip2.position.x = -1.9;
      g.add(pole, bar, tip1, tip2);
      data.halfW = 2.0;
      g.userData.bar = bar;
    } else if (type === 'trap') {
      // 地面尖刺陷阱
      const base = new THREE.Mesh(boxGeo, new THREE.MeshLambertMaterial({ color: 0x7a4a2b }));
      base.scale.set(2.2, 0.15, 1.2); base.position.y = 0.075;
      for (let i = -1; i <= 1; i++) {
        const spike = new THREE.Mesh(coneGeo, new THREE.MeshLambertMaterial({ color: 0xcccccc }));
        spike.scale.set(0.8, 0.9, 0.8);
        spike.position.set(i * 0.8, 0.5, 0);
        g.add(spike);
      }
      g.add(base);
      data.halfW = 1.2;
    } else if (type === 'zone') {
      // 减员区域：红色警示光带横跨道路
      const beam = new THREE.Mesh(
        new THREE.PlaneGeometry(7.6, 2.6),
        new THREE.MeshBasicMaterial({ color: 0xff3d3d, transparent: true, opacity: 0.45, side: THREE.DoubleSide }),
      );
      beam.position.y = 1.9;
      const glow = new THREE.Mesh(boxGeo, new THREE.MeshLambertMaterial({ color: 0xff3d3d }));
      glow.scale.set(7.6, 0.25, 0.5); glow.position.y = 0.12;
      g.add(beam, glow);
      data.halfW = 3.6;
    } else if (type === 'shield') {
      // 护盾道具箱：蓝色发光方块
      const box = new THREE.Mesh(boxGeo, new THREE.MeshLambertMaterial({ color: 0x4dabf7 }));
      box.scale.set(1.2, 1.2, 1.2); box.position.y = 0.9;
      const glow = new THREE.Mesh(boxGeo, new THREE.MeshBasicMaterial({ color: 0x9fd4ff, transparent: true, opacity: 0.45 }));
      glow.scale.set(1.5, 1.5, 1.5); glow.position.y = 0.9;
      g.add(box, glow);
      data.halfW = 0.9;
      g.userData.spin = 1.2; // 旋转动画
    } else if (type === 'rage') {
      // 狂暴道具箱：红色方块 + 火焰尖
      const box = new THREE.Mesh(boxGeo, new THREE.MeshLambertMaterial({ color: 0xff5b4d }));
      box.scale.set(1.2, 1.2, 1.2); box.position.y = 0.9;
      const glow = new THREE.Mesh(boxGeo, new THREE.MeshBasicMaterial({ color: 0xffd43b, transparent: true, opacity: 0.45 }));
      glow.scale.set(1.5, 1.5, 1.5); glow.position.y = 0.9;
      const flame = new THREE.Mesh(coneGeo, new THREE.MeshLambertMaterial({ color: 0xff922b }));
      flame.scale.set(0.9, 1.4, 0.9); flame.position.y = 2.0;
      g.add(box, glow, flame);
      data.halfW = 0.9;
      g.userData.spin = -1.2;
    }

    g.visible = false;
    return { group: g, data, type };
  }

  function init(scn) {
    scene = scn;
    const types = ['barrier', 'mover', 'spinner', 'trap', 'zone', 'shield', 'rage'];
    for (let i = 0; i < MAX; i++) {
      const t = types[i % types.length];
      const item = build(t);
      item.group.userData.obstacle = item;
      scene.add(item.group);
      items.push(Object.assign(item, {
        active: false, z: 0, x: 0, hit: false, spinSpeed: 0,
      }));
    }
  }

  function reset() {
    for (const it of items) { it.active = false; it.group.visible = false; }
  }

  /** 生成一个障碍物 */
  function spawn(z, type, x) {
    // 优先复用同类型的空闲实例，避免重建模型
    let it = items.find(i => !i.active && i.type === type);
    if (!it) it = items.find(i => !i.active);
    if (!it) return null;
    it.active = true;
    it.hit = false;
    it.z = z;
    it.prevZ = z;
    it.x = x;
    it.type = type;
    // 若类型与池中不同，重建模型（池按类型轮转，通常命中）
    if (it.group.userData.type !== type) {
      // 简单处理：重建 group
      const old = it.group;
      const nb = build(type);
      it.group = nb.group;
      it.data = nb.data;
      it.type = type;
      old.parent && old.parent.remove(old);
      scene.add(nb.group);
    }
    it.data.baseX = x;
    it.data.phase = Math.random() * Math.PI * 2;
    it.spinSpeed = Utils.rand(2.2, 3.6) * (Math.random() < 0.5 ? -1 : 1);
    it.group.position.set(x, 0, z);
    it.group.rotation.set(0, 0, 0);
    it.group.visible = true;
    return it;
  }

  /** 每帧更新：移动、摆动、旋转 */
  function update(dt, speed) {
    for (const it of items) {
      if (!it.active) continue;
      it.prevZ = it.z;
      it.z += speed * dt;
      let x = it.data.baseX;
      if (it.type === 'mover') {
        x = it.data.baseX + Math.sin((it.z + it.data.phase) * it.data.freq) * it.data.amp;
        it.x = x;
      }
      if (it.type === 'spinner') {
        it.group.rotation.z += it.spinSpeed * dt;
        // 杆水平（危险）与否：|sin| 小 = 水平
        const a = it.group.rotation.z % Math.PI;
        it.data.danger = Math.abs(Math.sin(a)) < 0.38;
      } else {
        it.data.danger = true;
      }
      // 道具箱旋转动画
      if (it.type === 'shield' || it.type === 'rage') {
        it.group.rotation.y += (it.group.userData.spin || 1) * dt;
        it.group.position.y = Math.sin(performance.now() * 0.004) * 0.15;
      }
      it.group.position.set(x, 0, it.z);
      if (it.z > RECYCLE_Z) {
        it.active = false;
        it.group.visible = false;
      }
    }
  }

  /** 获取全部活跃障碍物（供碰撞检测） */
  function getActive() {
    const list = [];
    for (const it of items) if (it.active && !it.hit) list.push(it);
    return list;
  }

  return { init, reset, spawn, update, getActive };
})();
