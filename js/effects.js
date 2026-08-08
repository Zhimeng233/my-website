/* ============================================================
 * effects.js — 特效系统
 * 1. 3D 浮动数字（伤害 / 人数增减，对象池复用）
 * 2. 简单粒子爆炸（Boss 死亡等）
 * 3. 镜头震动
 * 4. 屏幕闪光
 * ============================================================ */
window.Effects = (function () {
  'use strict';

  let scene = null;
  let camera = null;

  // ---- 浮动数字池（Sprite，最多 24 个） ----
  const TEXT_MAX = 24;
  const texts = [];   // { sprite, life, maxLife, vy, vx, active }
  let textCursor = 0;

  // ---- 粒子池（小方块，最多 48 个） ----
  const PARTICLE_MAX = 48;
  const particles = []; // { mesh, vel, life, maxLife, active }
  let particleCursor = 0;
  const particleGeo = new THREE.BoxGeometry(0.3, 0.3, 0.3);
  const particleMat = new THREE.MeshLambertMaterial();

  // ---- 震动 ----
  let shakeAmp = 0;
  let shakeDecay = 6;

  function init(scn, cam) {
    scene = scn;
    camera = cam;
    // 预创建浮动数字
    for (let i = 0; i < TEXT_MAX; i++) {
      const mat = new THREE.SpriteMaterial({ depthTest: false, transparent: true });
      const sprite = new THREE.Sprite(mat);
      sprite.visible = false;
      scene.add(sprite);
      texts.push({ sprite, mat, life: 0, maxLife: 1, vy: 0, vx: 0, active: false });
    }
    // 预创建粒子
    for (let i = 0; i < PARTICLE_MAX; i++) {
      const mesh = new THREE.Mesh(particleGeo, particleMat.clone());
      mesh.visible = false;
      scene.add(mesh);
      particles.push({ mesh, vel: new THREE.Vector3(), life: 0, maxLife: 1, active: false });
    }
  }

  /**
   * 在 3D 世界显示浮动文字（伤害数字 / +N / -N）
   * @param {string} text  文字内容
   * @param {number} color 颜色
   * @param {THREE.Vector3} pos 世界位置
   * @param {number} size  显示大小
   */
  function showText(text, color, pos, size) {
    const t = texts[textCursor];
    textCursor = (textCursor + 1) % TEXT_MAX;
    t.sprite.material.map = Utils.makeTextTexture(text, color);
    t.sprite.material.needsUpdate = true;
    t.sprite.scale.set(size * 2, size * 0.75, 1);
    t.sprite.position.copy(pos);
    t.sprite.position.y += 1.6;
    t.sprite.visible = true;
    t.active = true;
    t.life = t.maxLife = 0.9;
    t.vy = 2.6;
    t.vx = Utils.rand(-0.6, 0.6);
  }

  /** 粒子爆炸 */
  function explode(pos, color, count, power) {
    for (let i = 0; i < count; i++) {
      const p = particles[particleCursor];
      particleCursor = (particleCursor + 1) % PARTICLE_MAX;
      p.mesh.visible = true;
      p.mesh.position.copy(pos);
      p.mesh.position.y += Utils.rand(0.2, 1.2);
      p.mesh.material.color.setHex(color);
      p.mesh.scale.setScalar(Utils.rand(0.5, 1.6));
      p.vel.set(Utils.rand(-1, 1), Utils.rand(1.5, 5), Utils.rand(-1, 1)).multiplyScalar(power);
      p.life = p.maxLife = Utils.rand(0.5, 0.9);
      p.active = true;
    }
  }

  /** 触发镜头震动 */
  function shake(amp) { shakeAmp = Math.max(shakeAmp, amp); }

  /** 每帧更新（返回相机应叠加的震动偏移） */
  function update(dt) {
    // 浮动数字
    for (const t of texts) {
      if (!t.active) continue;
      t.life -= dt;
      if (t.life <= 0) { t.active = false; t.sprite.visible = false; continue; }
      t.sprite.position.y += t.vy * dt;
      t.sprite.position.x += t.vx * dt;
      t.vy -= 3 * dt;
      // 淡出
      t.sprite.material.opacity = Math.min(1, t.life / (t.maxLife * 0.5));
    }
    // 粒子
    for (const p of particles) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) { p.active = false; p.mesh.visible = false; continue; }
      p.vel.y -= 9.8 * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      const s = Math.max(0.01, p.life / p.maxLife);
      p.mesh.scale.setScalar(s);
      p.mesh.rotation.x += dt * 4; p.mesh.rotation.z += dt * 3;
    }
    // 震动衰减
    shakeAmp *= Math.exp(-shakeDecay * dt);
    if (shakeAmp < 0.002) shakeAmp = 0;
    return new THREE.Vector3(
      Utils.rand(-1, 1) * shakeAmp,
      Utils.rand(-1, 1) * shakeAmp * 0.6,
      Utils.rand(-1, 1) * shakeAmp * 0.4,
    );
  }

  /** 屏幕闪光（CSS 动画：hit=受击 win=胜利） */
  function flash(kind) {
    const el = document.getElementById('flash');
    el.className = '';
    // 强制重排以重放动画
    void el.offsetWidth;
    el.classList.add(kind);
  }

  return { init, showText, explode, shake, update, flash };
})();
