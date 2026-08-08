/* ============================================================
 * crowd.js — 人群管理
 * 渲染：两层 InstancedMesh（身体 + 头），容量随人数自动翻倍扩容，
 *       因此玩法上【无人数上限】（仅保留软性防溢出保护）。
 * 阵型：六边形堆积（蜂窝状），人数增加时队伍均匀向外扩散，
 *       不会重叠、不会超出视野。
 * 性能：每帧只更新“活跃实例”的矩阵；减员时一次性批量隐藏。
 * ============================================================ */
window.Crowd = (function () {
  'use strict';

  const C = Config.CROWD;
  let scene = null;

  let capacity = C.initCapacity; // 当前渲染容量（自动扩容）
  let bodyMesh = null;           // 身体 InstancedMesh
  let headMesh = null;           // 头部 InstancedMesh
  const dummy = new THREE.Object3D();
  const dummyHead = new THREE.Object3D();
  // 预计算的“隐藏矩阵”（零缩放，用于回收实例）
  const hideDummy = new THREE.Object3D();
  hideDummy.scale.set(0, 0, 0);
  hideDummy.updateMatrix();
  const HIDE_MAT = hideDummy.matrix.clone();

  // 共享几何体与材质（扩容时复用）
  const bodyGeo = new THREE.CapsuleGeometry(0.22, 0.55, 4, 8);
  const headGeo = new THREE.SphereGeometry(0.2, 8, 6);
  const bodyMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const headMat = new THREE.MeshLambertMaterial({ color: 0xffd9b3 });

  // 主角（独立 Mesh，略大，戴帽子便于辨识）
  let leader = null;
  let leaderBodyMat = null, leaderHeadMat = null, leaderHatMat = null;

  // 状态
  let count = 1;          // 当前激活人数（整数）
  let countFloat = 1;     // 渐变中的浮点人数
  let targetCount = 1;    // 目标人数
  let peak = 1;           // 本局最高人数
  let mode = 'run';       // 'run' 奔跑 | 'fight' Boss 战
  let fightCenter = new THREE.Vector3(0, 0, -3);
  let playerX = 0;
  let t = 0;              // 全局动画时间

  // 每人的当前位置与目标位置
  const pos = [];
  const target = [];
  const phase = [];

  /** 构建 InstancedMesh（容量 cap），全部实例初始化为隐藏 */
  function buildMeshes(cap) {
    bodyMesh = new THREE.InstancedMesh(bodyGeo, bodyMat, cap);
    bodyMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    headMesh = new THREE.InstancedMesh(headGeo, headMat, cap);
    headMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    const col = new THREE.Color();
    for (let i = 0; i < cap; i++) {
      // 初始全部隐藏
      bodyMesh.setMatrixAt(i, HIDE_MAT);
      headMesh.setMatrixAt(i, HIDE_MAT);
      // 随机配色
      col.setHex(Utils.choice(C.colors)).multiplyScalar(Utils.rand(0.75, 1.15));
      bodyMesh.setColorAt(i, col);
      headMesh.setColorAt(i, col.clone().multiplyScalar(0.9));
    }
    bodyMesh.instanceMatrix.needsUpdate = true;
    headMesh.instanceMatrix.needsUpdate = true;
    bodyMesh.instanceColor.needsUpdate = true;
    headMesh.instanceColor.needsUpdate = true;
    scene.add(bodyMesh);
    scene.add(headMesh);
  }

  /** 动态扩容：容量翻倍直至容纳 n 人（复制旧实例数据） */
  function ensureCapacity(n) {
    if (n <= capacity) return;
    const newCap = Math.min(Math.max(capacity * 2, n), C.softLimit);
    if (newCap === capacity) return;
    const oldBody = bodyMesh, oldHead = headMesh;
    const m = new THREE.Matrix4(), col = new THREE.Color();
    buildMeshes(newCap);
    for (let i = 0; i < capacity; i++) {
      oldBody.getMatrixAt(i, m); bodyMesh.setMatrixAt(i, m);
      oldHead.getMatrixAt(i, m); headMesh.setMatrixAt(i, m);
      oldBody.getColorAt(i, col); bodyMesh.setColorAt(i, col);
      oldHead.getColorAt(i, col); headMesh.setColorAt(i, col);
    }
    bodyMesh.instanceMatrix.needsUpdate = true;
    headMesh.instanceMatrix.needsUpdate = true;
    bodyMesh.instanceColor.needsUpdate = true;
    headMesh.instanceColor.needsUpdate = true;
    scene.remove(oldBody); scene.remove(oldHead);
    // 位置数组扩容
    while (pos.length < newCap) {
      pos.push(new THREE.Vector3(0, 0, 0));
      target.push(new THREE.Vector3(0, 0, 1.6));
      phase.push(Math.random() * Math.PI * 2);
    }
    capacity = newCap;
  }

  /** 构建主角（独立模型） */
  function buildLeader() {
    leaderBodyMat = new THREE.MeshLambertMaterial({ color: 0x2f6bff });
    const leaderBody = new THREE.Mesh(new THREE.CapsuleGeometry(0.3, 0.75, 4, 8), leaderBodyMat);
    leaderBody.position.y = 0.675;
    leader = new THREE.Group();
    leader.add(leaderBody);
    leaderHeadMat = new THREE.MeshLambertMaterial({ color: 0xffe0b8 });
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.27, 10, 8), leaderHeadMat);
    head.position.y = 1.35;
    leader.add(head);
    leaderHatMat = new THREE.MeshLambertMaterial({ color: 0xffd43b });
    const hat = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.4, 8), leaderHatMat);
    hat.position.y = 1.62;
    leader.add(hat);
    scene.add(leader);
  }

  /** 应用皮肤颜色（商店装备） */
  function setSkin(skin) {
    if (!skin || !leaderBodyMat) return;
    leaderBodyMat.color.setHex(skin.body);
    leaderHeadMat.color.setHex(skin.head);
    leaderHatMat.color.setHex(skin.hat);
  }

  /** 初始化（在 scene 就绪后调用） */
  function init(scn) {
    scene = scn;
    buildMeshes(capacity);
    buildLeader();
    reset();
  }

  /** 开局 / 重开时重置 */
  function reset() {
    count = countFloat = targetCount = 1;
    peak = 1;
    mode = 'run';
    playerX = 0;
    // 重建位置数组（容量内）
    pos.length = 0; target.length = 0; phase.length = 0;
    for (let i = 0; i < capacity; i++) {
      pos.push(new THREE.Vector3(0, 0, 1.2 - i * 0.3));
      target.push(new THREE.Vector3(0, 0, 1.6));
      phase.push(Math.random() * Math.PI * 2);
      // 全部隐藏，后续由 update 激活
      bodyMesh.setMatrixAt(i, HIDE_MAT);
      headMesh.setMatrixAt(i, HIDE_MAT);
    }
    bodyMesh.instanceMatrix.needsUpdate = true;
    headMesh.instanceMatrix.needsUpdate = true;
    computeTargets();
  }

  /** 当前人数（整数） */
  function getCount() { return count; }
  function getTargetCount() { return targetCount; }
  function getPeak() { return peak; }
  function getMode() { return mode; }
  function getCapacity() { return capacity; }

  /**
   * 设置目标人数（门效果 / 障碍物 / Boss 消耗调用）
   * 内部以渐变动画增减；人数超出容量时自动扩容
   */
  function setTarget(n) {
    targetCount = Utils.clamp(Math.round(n), 0, C.softLimit);
    if (targetCount > capacity) ensureCapacity(targetCount);
  }

  /** Boss 战斗模式：队伍包围 fightCenter */
  function setFight(center) {
    mode = 'fight';
    fightCenter.copy(center);
    computeTargets();
  }
  /** 恢复奔跑模式 */
  function setRun() {
    mode = 'run';
    computeTargets();
  }
  /** 主角横向位置（由玩家控制更新） */
  function setPlayerX(x) { playerX = x; }

  /**
   * 六边形堆积（蜂窝）阵型填充：第 idx 人开始填到 n 人
   * ring 层有 6*ring 个格点，间距恒定，半径 ≈ spacing*sqrt(n/π)，均匀扩散
   */
  function fillHex(n, cx, cz, r0, xScale) {
    const s = C.spacing;
    let idx = 1;
    for (let ring = 1; ring < 10000 && idx < n; ring++) {
      const cap = 6 * ring;
      for (let j = 0; j < cap && idx < n; j++) {
        const side = Math.floor(j / ring);
        const k = j % ring;
        const a0 = (side * Math.PI) / 3;
        const a1 = a0 + Math.PI / 3;
        const hx = ring * Math.cos(a0) + k * Math.cos(a1);
        const hy = ring * Math.sin(a0) + k * Math.sin(a1);
        target[idx].set(cx + hx * s * 1.05 + r0, 0, cz + hy * s * 1.05 * xScale);
        idx++;
      }
    }
  }

  /** 重新计算所有人的目标位置（阵型） */
  function computeTargets() {
    const n = Math.max(1, targetCount);
    if (mode === 'run') {
      target[0].set(playerX, 0, 1.6);
      fillHex(n, playerX, -0.5, 0.6, 0.75);
    } else {
      target[0].set(fightCenter.x, 0, fightCenter.z + 1.8);
      fillHex(n, fightCenter.x, fightCenter.z - 0.4, 1.2, 1);
    }
  }

  /** 每帧更新：渐变人数、平滑跟随、写入实例矩阵 */
  function update(dt, moving) {
    t += dt;
    // 人数渐变（人数差距大时自动加速）
    const diff = Math.abs(countFloat - targetCount);
    if (diff > 0.01) {
      const dir = Math.sign(targetCount - countFloat);
      const rate = Math.min(500, Math.max(C.growRate, diff * 0.8));
      countFloat += dir * rate * dt;
      if (dir > 0 && countFloat > targetCount) countFloat = targetCount;
      if (dir < 0 && countFloat < targetCount) countFloat = targetCount;
    }
    const n = Math.round(countFloat);
    if (n !== count) {
      if (n > count) {
        computeTargets(); // 增加：重排阵型（新队员从中心出生扩散）
      } else {
        hideRange(n, count); // 减少：一次性批量隐藏被移除的实例
      }
      count = n;
      if (count > peak) peak = count;
    }

    const active = Math.max(1, count);
    const centerX = mode === 'run' ? playerX : fightCenter.x;

    // 主角位置
    leader.visible = count > 0; // 团灭后主角消失
    leader.position.set(Utils.damp(leader.position.x, playerX, 12, dt), 0.42, 1.6 - (mode === 'fight' ? 3.2 : 0));
    leader.rotation.y = Utils.lerp(leader.rotation.y, Math.PI, 8 * dt);
    leader.position.y = 0.42 + Math.abs(Math.sin(t * C.bobSpeed)) * (moving ? C.bob : 0.05);

    // 只更新活跃实例
    for (let i = 0; i < active; i++) {
      const p = pos[i], tg = target[i];
      p.x = Utils.damp(p.x, tg.x, 9, dt);
      p.z = Utils.damp(p.z, tg.z, 9, dt);
      const bob = moving && mode === 'run' ? Math.abs(Math.sin(t * C.bobSpeed + phase[i])) * C.bob : 0;
      const fightJitter = mode === 'fight' ? Math.abs(Math.sin(t * 14 + phase[i])) * 0.12 : 0;
      const y = bob + fightJitter;

      const bx = p.x - centerX;
      const ry = Math.atan2(bx, -1); // 面向 -Z（朝前/朝 Boss）
      dummy.position.set(p.x, 0.42 + y, p.z);
      dummy.rotation.set(0, ry, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      bodyMesh.setMatrixAt(i, dummy.matrix);

      dummyHead.position.set(p.x, 0.95 + y, p.z);
      dummyHead.rotation.copy(dummy.rotation);
      dummyHead.scale.set(1, 1, 1);
      dummyHead.updateMatrix();
      headMesh.setMatrixAt(i, dummyHead.matrix);
    }
    bodyMesh.instanceMatrix.needsUpdate = true;
    headMesh.instanceMatrix.needsUpdate = true;
  }

  /** 批量隐藏 [from, to) 区间的实例（减员时调用） */
  function hideRange(from, to) {
    for (let i = from; i < to; i++) {
      bodyMesh.setMatrixAt(i, HIDE_MAT);
      headMesh.setMatrixAt(i, HIDE_MAT);
    }
    bodyMesh.instanceMatrix.needsUpdate = true;
    headMesh.instanceMatrix.needsUpdate = true;
  }

  return {
    init, reset, update,
    getCount, getTargetCount, getPeak, getMode, getCapacity,
    setTarget, setFight, setRun, setPlayerX, setSkin,
  };
})();
