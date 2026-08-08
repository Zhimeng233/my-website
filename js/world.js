/* ============================================================
 * world.js — 场景搭建与生成调度
 * 职责：
 *   1. 灯光、背景、雾、道路段（循环复用）、装饰（树/石头）
 *   2. 阶段颜色过渡
 *   3. 生成调度：按难度生成门组与障碍物、按间隔触发 Boss
 *   4. 统一移动世界（道路/门/障碍物）
 * ============================================================ */
window.World = (function () {
  'use strict';

  const R = Config.ROAD;
  const G = Config.GATES;
  let scene = null;

  // 道路段与材质
  let segments = [];
  let roadMat = null, grassMat = null, canopyMat = null, guardMat = null;

  // 阶段颜色过渡（含灯光与天气）
  let stage = 1;
  const cur = { sky: 0x8fd0ff, fog: 0xa8ddff, sunC: 0xfff4de, sunI: 1.05, amb: 0.75, roadMul: 1, grassMul: 1, fogFar: 170 };
  const tgt = { sky: 0x8fd0ff, fog: 0xa8ddff, sunC: 0xfff4de, sunI: 1.05, amb: 0.75, roadMul: 1, grassMul: 1, fogFar: 170 };
  let rainOn = false, nightOn = false, snowOn = false, auroraOn = false; // 当前天气标志
  let trackBase = null; // 赛道皮肤基础色

  // 雨粒子 / 星星 / 雪粒子 / 极光带
  let rainPts = null, starPts = null, snowPts = null, auroraBands = [];
  const snowPhase = []; // 雪粒子摆动相位

  // 生成调度
  const spawner = { nextZ: -55, gateCount: 0, bossEvery: 5, frozen: false, bossPending: false };
  let onBossCb = null;

  let sunLight = null, ambLight = null;

  function init(scn) {
    scene = scn;
    // ---- 灯光（无阴影，性能优先） ----
    ambLight = new THREE.AmbientLight(0xffffff, 0.75);
    scene.add(ambLight);
    sunLight = new THREE.DirectionalLight(0xfff4de, 1.05);
    sunLight.position.set(8, 14, 6);
    scene.add(sunLight);
    const fill = new THREE.DirectionalLight(0xbfe3ff, 0.35);
    fill.position.set(-8, 10, -4);
    scene.add(fill);

    // ---- 背景与雾 ----
    scene.background = new THREE.Color(cur.sky);
    scene.fog = new THREE.Fog(cur.fog, 70, 170);

    // ---- 共享材质 ----
    roadMat = new THREE.MeshLambertMaterial({ color: 0xcfe3cf });
    grassMat = new THREE.MeshLambertMaterial({ color: 0x66c266 });
    canopyMat = new THREE.MeshLambertMaterial({ color: 0x43a047 });
    const trunkMat = new THREE.MeshLambertMaterial({ color: 0x8d6e4a });
    const stoneMat = new THREE.MeshLambertMaterial({ color: 0xa9aeb5 });
    guardMat = new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, opacity: 0.5 });

    // ---- 道路段（循环复用） ----
    const geoRoad = new THREE.BoxGeometry(R.width, 0.2, R.segLen);
    const geoGrass = new THREE.BoxGeometry(36, 0.3, R.segLen);
    const geoGuard = new THREE.BoxGeometry(0.35, 0.65, R.segLen);
    const geoLine = new THREE.BoxGeometry(0.35, 0.05, 3.4);
    const lineMat = new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, opacity: 0.65 });

    for (let i = 0; i < R.segCount; i++) {
      const seg = new THREE.Group();

      const road = new THREE.Mesh(geoRoad, roadMat);
      road.position.y = -0.1;

      const grassL = new THREE.Mesh(geoGrass, grassMat);
      grassL.position.set(-(R.half + 18), -0.15, 0);
      const grassR = new THREE.Mesh(geoGrass, grassMat);
      grassR.position.set(R.half + 18, -0.15, 0);

      const guardL = new THREE.Mesh(geoGuard, guardMat);
      guardL.position.set(-R.half - 0.2, 0.32, 0);
      const guardR = new THREE.Mesh(geoGuard, guardMat);
      guardR.position.set(R.half + 0.2, 0.32, 0);

      seg.add(road, grassL, grassR, guardL, guardR);

      // 中线虚线
      for (let k = 0; k < 9; k++) {
        const line = new THREE.Mesh(geoLine, lineMat);
        line.position.set(0, 0.03, -R.segLen / 2 + 4 + k * (R.segLen / 9));
        seg.add(line);
      }

      // 树（两侧）
      for (let k = 0; k < 6; k++) {
        const side = k % 2 === 0 ? -1 : 1;
        const tx = side * Utils.rand(9.5, 14);
        const tz = Utils.rand(-R.segLen / 2 + 4, R.segLen / 2 - 4);
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.38, 1.7, 6), trunkMat);
        trunk.position.set(tx, 0.85, tz);
        const canopy = new THREE.Mesh(new THREE.SphereGeometry(1.3, 8, 6), canopyMat);
        canopy.position.set(tx, 2.4, tz);
        canopy.scale.y = 0.85;
        seg.add(trunk, canopy);
      }
      // 石头
      for (let k = 0; k < 3; k++) {
        const side = k % 2 === 0 ? -1 : 1;
        const stone = new THREE.Mesh(new THREE.SphereGeometry(Utils.rand(0.3, 0.65), 6, 5), stoneMat);
        stone.scale.y = 0.55;
        stone.position.set(side * Utils.rand(8.2, 11.5), 0.18, Utils.rand(-R.segLen / 2 + 2, R.segLen / 2 - 2));
        seg.add(stone);
      }

      seg.position.z = (i - 1) * R.segLen;
      scene.add(seg);
      segments.push(seg);
    }

    applyColors();
    // 天气粒子：雨（1500 点）与星星（300 点）
    const rainGeo = new THREE.BufferGeometry();
    const rainArr = new Float32Array(1500 * 3);
    for (let i = 0; i < 1500; i++) {
      rainArr[i * 3] = Utils.rand(-30, 30);
      rainArr[i * 3 + 1] = Utils.rand(0, 28);
      rainArr[i * 3 + 2] = Utils.rand(-40, 30);
    }
    rainGeo.setAttribute('position', new THREE.BufferAttribute(rainArr, 3));
    rainPts = new THREE.Points(rainGeo, new THREE.PointsMaterial({
      color: 0xa8c8ee, size: 0.14, transparent: true, opacity: 0.6,
    }));
    rainPts.visible = false;
    scene.add(rainPts);
    const starGeo = new THREE.BufferGeometry();
    const starArr = new Float32Array(300 * 3);
    for (let i = 0; i < 300; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Utils.rand(70, 150);
      starArr[i * 3] = Math.cos(a) * r;
      starArr[i * 3 + 1] = Utils.rand(10, 90);
      starArr[i * 3 + 2] = Math.sin(a) * r;
    }
    starGeo.setAttribute('position', new THREE.BufferAttribute(starArr, 3));
    starPts = new THREE.Points(starGeo, new THREE.PointsMaterial({
      color: 0xffffff, size: 0.8, transparent: true, opacity: 0.9,
    }));
    starPts.visible = false;
    scene.add(starPts);

    // 雪粒子（600 点，慢速下落 + 横向飘摆）
    const snowGeo = new THREE.BufferGeometry();
    const snowArr = new Float32Array(600 * 3);
    for (let i = 0; i < 600; i++) {
      snowArr[i * 3] = Utils.rand(-30, 30);
      snowArr[i * 3 + 1] = Utils.rand(0, 22);
      snowArr[i * 3 + 2] = Utils.rand(-40, 30);
      snowPhase.push(Math.random() * Math.PI * 2);
    }
    snowGeo.setAttribute('position', new THREE.BufferAttribute(snowArr, 3));
    snowPts = new THREE.Points(snowGeo, new THREE.PointsMaterial({
      color: 0xffffff, size: 0.12, transparent: true, opacity: 0.85,
    }));
    snowPts.visible = false;
    scene.add(snowPts);

    // 极光带（两条半透明渐变带，缓慢飘移）
    const auroraMat1 = new THREE.MeshBasicMaterial({ color: 0x3dff8f, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false });
    const auroraMat2 = new THREE.MeshBasicMaterial({ color: 0x9d6bff, transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false });
    for (let i = 0; i < 2; i++) {
      const band = new THREE.Mesh(new THREE.PlaneGeometry(140, 34), i === 0 ? auroraMat1 : auroraMat2);
      band.position.set((i - 0.5) * 40, 62, -110);
      band.rotation.x = 0.25;
      band.visible = false;
      scene.add(band);
      auroraBands.push(band);
    }

    applyWeatherTarget(1);
  }

  /** 立即应用当前阶段颜色、灯光与天气粒子 */
  function applyColors() {
    scene.background.setHex(cur.sky);
    scene.fog.color.setHex(cur.fog);
    scene.fog.far = cur.fogFar;
    // 赛道基础色 × 天气亮度系数
    if (trackBase) {
      const c = new THREE.Color();
      c.setHex(trackBase.road).multiplyScalar(cur.roadMul);
      roadMat.color.copy(c);
      c.setHex(trackBase.grass).multiplyScalar(cur.grassMul);
      grassMat.color.copy(c);
      canopyMat.color.setHex(trackBase.canopy);
      guardMat.color.setHex(trackBase.guard);
    }
    sunLight.color.setHex(cur.sunC);
    sunLight.intensity = cur.sunI;
    ambLight.intensity = cur.amb;
    if (rainPts) rainPts.visible = rainOn;
    if (snowPts) snowPts.visible = snowOn;
    if (starPts) starPts.visible = nightOn;
    for (const b of auroraBands) b.visible = auroraOn;
  }

  /** 设定阶段对应的天气目标（颜色/灯光/雨/雪/雾/极光） */
  function applyWeatherTarget(stageNum) {
    const w = Config.WEATHER[(stageNum - 1) % Config.WEATHER.length];
    tgt.sky = w.sky; tgt.fog = w.fog;
    tgt.sunC = w.sunC; tgt.sunI = w.sunI; tgt.amb = w.amb;
    tgt.roadMul = w.roadMul; tgt.grassMul = w.grassMul; tgt.fogFar = w.fogFar;
    rainOn = w.rain; nightOn = w.night; snowOn = w.snow; auroraOn = w.aurora;
    // 天气环境音：雨声 / 风声 / 无
    AudioMgr.setWeatherSound(rainOn ? 'rain' : snowOn ? 'wind' : null);
    // 阶段横幅提示天气
    if (stageNum > 1) {
      const wname = w.name;
      if (wname) UI.showBanner('🌤 ' + wname, '', 1.2);
    }
  }

  /** 应用赛道皮肤（商店装备） */
  function applyTrack(track) {
    if (!track) return;
    trackBase = track;
    applyColors();
  }

  /** 阶段 +1：天气渐变目标 */
  function nextStage() {
    stage++;
    applyWeatherTarget(stage);
  }

  /** 注册 Boss 触发回调 */
  function setOnBoss(cb) { onBossCb = cb; }

  /** 重置生成调度（新一局 / Boss 战后） */
  function resetSpawner() {
    spawner.nextZ = -55;
    spawner.gateCount = 0;
    spawner.bossEvery = Utils.randInt(Config.BOSS.everyMin, Config.BOSS.everyMax);
    spawner.frozen = false;
    spawner.bossPending = false;
  }

  /** 在门组后方到下一扇门之间随机生成障碍物、小怪与道具箱 */
  function spawnObstacles(gateZ) {
    const d = Difficulty.getValue();
    const gap = Difficulty.getGateGap();
    let n = 0;
    if (Math.random() < Difficulty.getObstacleChance()) n++;
    if (Math.random() < Difficulty.getObstacleChance() * 0.45) n++;
    const startZ = gateZ + Config.OBSTACLE.minClear;
    const endZ = gateZ + gap - 6;
    if (endZ - startZ < 8) return;
    for (let i = 0; i < n; i++) {
      const type = Utils.weightedPick({
        barrier: 28, mover: 24, spinner: 20, trap: 16, zone: 12,
      });
      const oz = Utils.rand(startZ, endZ);
      const ox = Utils.rand(-5, 5);
      Obstacles.spawn(oz, type, ox);
    }
    // 小怪（后期更频繁、战力更高）
    if (Math.random() < Math.min(0.5, Config.MOB.chanceBase + (d - 1) * 0.06)) {
      const mz = Utils.rand(startZ + 2, endZ);
      Mobs.spawn(mz, Utils.rand(-5, 5), 1 + Math.floor(d * 0.4));
    }
    // 道具箱（护盾/狂暴）
    if (Math.random() < Config.POWERUP.spawnChance) {
      const pz = Utils.rand(startZ + 4, endZ - 2);
      Obstacles.spawn(pz, Math.random() < 0.5 ? 'shield' : 'rage', Utils.rand(-5, 5));
    }
  }

  /** 玩家穿越门组时计数，达到门槛后标记待触发的 Boss */
  function onGatesCrossed(events) {
    if (!events || events.length === 0 || spawner.frozen || spawner.bossPending) return;
    spawner.gateCount += events.length;
    if (spawner.gateCount >= spawner.bossEvery) {
      spawner.bossPending = true;
    }
  }

  /** 生成调度：判断是否该生成门 / 触发 Boss */
  function updateSpawner() {
    if (spawner.frozen) return;
    // 玩家已穿过 bossEvery 组门 → 立即触发 Boss（出现位置在玩家前方）
    if (spawner.bossPending) {
      spawner.bossPending = false;
      spawner.frozen = true;
      if (onBossCb) onBossCb();
      return;
    }
    if (spawner.nextZ >= -30) return;
    // ---- 生成一组门 + 该段障碍物 ----
    const res = Gates.generateEffects(Difficulty.getValue());
    if (Gates.spawn(spawner.nextZ, res)) {
      spawnObstacles(spawner.nextZ);
      spawner.nextZ -= Difficulty.getGateGap();
    }
  }

  /**
   * 每帧更新世界（道路移动、门、障碍物、生成调度、颜色渐变）
   * @returns {Array} 本帧穿过玩家平面的门组事件
   */
  function update(dt, speed) {
    // 道路段循环
    for (const seg of segments) {
      seg.position.z += speed * dt;
      if (seg.position.z > R.segLen * 1.5) seg.position.z -= R.segLen * R.segCount;
    }
    // 门与障碍物
    const gateEvents = Gates.update(dt, speed);
    Obstacles.update(dt, speed);
    // 生成调度
    updateSpawner();
    // 阶段颜色渐变（平滑过渡）
    const rate = 1 - Math.exp(-2.2 * dt);
    let changed = false;
    for (const k of ['sky', 'fog', 'sunC']) {
      if (cur[k] !== tgt[k]) {
        const cc = new THREE.Color(cur[k]);
        cc.lerp(new THREE.Color(tgt[k]), rate);
        cur[k] = cc.getHex();
        changed = true;
      }
    }
    for (const k of ['sunI', 'amb', 'roadMul', 'grassMul', 'fogFar']) {
      cur[k] = Utils.damp(cur[k], tgt[k], 2.2, dt);
      changed = true;
    }
    if (changed) applyColors();
    // 雨粒子下落
    if (rainOn && rainPts) {
      const arr = rainPts.geometry.attributes.position.array;
      for (let i = 0; i < arr.length; i += 3) {
        arr[i + 1] -= 16 * dt;
        if (arr[i + 1] < 0) arr[i + 1] = 28;
      }
      rainPts.geometry.attributes.position.needsUpdate = true;
    }
    // 雪粒子：慢速下落 + 横向飘摆
    if (snowOn && snowPts) {
      const arr = snowPts.geometry.attributes.position.array;
      for (let i = 0; i < arr.length; i += 3) {
        const j = i / 3;
        arr[i + 1] -= 2.4 * dt;
        arr[i] += Math.sin(performance.now() * 0.0008 + snowPhase[j]) * 0.35 * dt;
        if (arr[i + 1] < 0) arr[i + 1] = 22;
      }
      snowPts.geometry.attributes.position.needsUpdate = true;
    }
    // 极光带缓慢飘移 + 透明度呼吸
    if (auroraOn) {
      for (let i = 0; i < auroraBands.length; i++) {
        const b = auroraBands[i];
        b.position.x += (i === 0 ? 2.2 : -1.6) * dt;
        if (b.position.x > 90) b.position.x = -90;
        if (b.position.x < -90) b.position.x = 90;
        b.material.opacity = (i === 0 ? 0.16 : 0.12) + Math.sin(performance.now() * 0.0005 + i * 2) * 0.05;
      }
    }
    // 门组穿越计数（用于决定 Boss 触发时机）
    onGatesCrossed(gateEvents);
    return gateEvents;
  }

  return { init, update, nextStage, resetSpawner, setOnBoss, applyTrack };
})();
