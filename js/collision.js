/* ============================================================
 * collision.js — 碰撞检测
 * 采用"z 平面穿越 + x 范围"判定：
 *   物体从玩家身后(z<0)越过玩家(z>=0)的瞬间，若玩家 x 在
 *   物体横向范围内则判定命中。该方式稳定可靠、成本极低。
 * ============================================================ */
window.Collision = (function () {
  'use strict';

  const PLAYER_RADIUS = 0.55; // 人物碰撞半径

  /**
   * 检测物体是否在本帧越过玩家平面（z 从负变正）
   * @param {number} prevZ 上一帧 z
   * @param {number} z     当前 z
   */
  function crossed(prevZ, z) {
    return prevZ < 0 && z >= 0;
  }

  /**
   * 玩家 x 是否在目标横向范围内
   * @param {number} playerX 玩家 x
   * @param {number} cx      目标中心 x
   * @param {number} halfW   目标半宽
   */
  function inX(playerX, cx, halfW) {
    return Math.abs(playerX - cx) <= halfW + PLAYER_RADIUS;
  }

  /** 门选择：返回玩家穿门时命中的门索引（最近 x），-1 表示都没中 */
  function gateIndex(playerX, xs, halfW) {
    let best = -1, bestDist = Infinity;
    for (let i = 0; i < xs.length; i++) {
      const d = Math.abs(playerX - xs[i]);
      if (d < bestDist) { bestDist = d; best = i; }
    }
    // 门之间有间隙，但为了手感：总有一扇门被选中（最近原则）
    return best;
  }

  return { crossed, inX, gateIndex };
})();
