/* ============================================================
 * input.js — 玩家控制（键盘 / 鼠标拖动 / 手机触摸）
 * 输出：目标横向位置 targetX，由主循环平滑跟随
 * ============================================================ */
window.Input = (function () {
  'use strict';

  const C = Config.PLAYER;

  let renderer = null;
  let camera = null;

  // 键盘
  const keys = { left: false, right: false };

  // 指针（鼠标 / 触摸共用）
  let dragging = false;
  let lastClientX = 0;
  let dragStartWorldX = 0;
  let pxPerWorld = 40; // 像素 → 世界坐标换算（按下时测量）

  let targetX = 0;

  /** 用射线把屏幕 x 映射到 y=0 平面上的世界 x（用于精确换算） */
  function screenXToWorld(clientX, clientY) {
    const rect = renderer.domElement.getBoundingClientRect();
    const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -((clientY - rect.top) / rect.height) * 2 + 1;
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(nx, ny), camera);
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const hit = new THREE.Vector3();
    if (ray.ray.intersectPlane(plane, hit)) return hit.x;
    return targetX;
  }

  function init(rendererObj, cameraObj, getPlayerX) {
    renderer = rendererObj;
    camera = cameraObj;
    const el = renderer.domElement;

    // ---- 键盘 ----
    window.addEventListener('keydown', (e) => {
      if (e.code === 'KeyA' || e.code === 'ArrowLeft') { keys.left = true; e.preventDefault(); }
      if (e.code === 'KeyD' || e.code === 'ArrowRight') { keys.right = true; e.preventDefault(); }
      if (e.code === 'Space' || e.code === 'KeyP' || e.code === 'Escape') { e.preventDefault(); }
    });
    window.addEventListener('keyup', (e) => {
      if (e.code === 'KeyA' || e.code === 'ArrowLeft') keys.left = false;
      if (e.code === 'KeyD' || e.code === 'ArrowRight') keys.right = false;
    });

    // ---- 鼠标 ----
    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      dragging = true;
      lastClientX = e.clientX;
      dragStartWorldX = getPlayerX();
      // 测量 100px 对应的世界距离（用按下点附近的射线）
      const w1 = screenXToWorld(e.clientX, e.clientY);
      const w2 = screenXToWorld(e.clientX + 100, e.clientY);
      pxPerWorld = 100 / Math.max(0.001, Math.abs(w2 - w1));
    });
    window.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const dx = e.clientX - lastClientX;
      lastClientX = e.clientX;
      targetX = Utils.clamp(targetX + dx / pxPerWorld, -C.maxX, C.maxX);
    });
    window.addEventListener('pointerup', () => { dragging = false; });
    window.addEventListener('pointercancel', () => { dragging = false; });

    // 触摸（touch-action:none 由 CSS 保证，防页面滚动）
    el.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 1) return;
      const t = e.touches[0];
      dragging = true;
      lastClientX = t.clientX;
      dragStartWorldX = getPlayerX();
      targetX = dragStartWorldX;
      const w1 = screenXToWorld(t.clientX, t.clientY);
      const w2 = screenXToWorld(t.clientX + 100, t.clientY);
      pxPerWorld = 100 / Math.max(0.001, Math.abs(w2 - w1));
    }, { passive: true });
    el.addEventListener('touchmove', (e) => {
      if (!dragging || e.touches.length !== 1) return;
      const t = e.touches[0];
      const dx = t.clientX - lastClientX;
      lastClientX = t.clientX;
      targetX = Utils.clamp(targetX + dx / pxPerWorld, -C.maxX, C.maxX);
    }, { passive: true });
    el.addEventListener('touchend', () => { dragging = false; });
    el.addEventListener('touchcancel', () => { dragging = false; });
  }

  /** 每帧更新（返回当前目标 x；键盘模式直接平移目标） */
  function update(dt) {
    if (keys.left) targetX -= C.moveSpeed * dt;
    if (keys.right) targetX += C.moveSpeed * dt;
    return targetX;
  }

  function reset() {
    targetX = 0;
    keys.left = keys.right = false;
    dragging = false;
  }

  function isDragging() { return dragging; }

  return { init, update, reset, isDragging };
})();
