/* ============================================================
 * difficulty.js — 动态难度系统
 * difficulty = 1 + 游戏时间×0.02 + 已击败Boss数×0.3
 * 依据 difficulty 平滑调整：速度、门间距、门数值、障碍物、Boss 属性
 * ============================================================ */
window.Difficulty = (function () {
  'use strict';

  const D = Config.DIFF;
  let time = 0;      // 游戏内时间（秒）
  let bosses = 0;    // 已击败 Boss 数
  let value = 1;     // 当前难度值

  function reset() { time = 0; bosses = 0; value = 1; }

  /** 每帧累加（仅游戏中调用） */
  function update(dt) {
    time += dt;
    value = 1 + time * D.timeFactor + bosses * D.bossFactor;
  }

  function getValue() { return value; }
  function getTime() { return time; }
  function getBosses() { return bosses; }
  function addBoss() { bosses++; }

  /** 前进速度（世界移动速度） */
  function getSpeed() {
    return Config.PLAYER.speed * Math.min(D.speedMaxMul, 1 + (value - 1) * 0.07);
  }

  /** 门间距（米），随难度缩短 */
  function getGateGap() {
    const g = Config.GATES;
    const gap = g.gapBase / (1 + (value - 1) * 0.045);
    return Utils.clamp(gap + Utils.rand(-4, 4), g.gapMin, g.gapMax);
  }

  /** 三扇门出现概率（后期） */
  function getThreeGateChance() {
    if (value < 1.7) return 0;
    return Math.min(0.5, (value - 1.7) * 0.18);
  }

  /** 每段道路障碍物数量期望（0~2） */
  function getObstacleChance() {
    return Math.min(0.85, 0.18 + (value - 1) * 0.12);
  }

  // ===== Boss 属性（生命值 + 攻击力模型） =====
  /** Boss 生命值：随阶段与难度增长 */
  function getBossHp() {
    const B = Config.BOSS;
    return Math.round(B.hpBase * (1 + bosses * B.hpStageMul) * (1 + (value - 1) * 0.35));
  }
  /** Boss 攻击间隔：随阶段缩短 */
  function getBossAtkInterval() {
    const B = Config.BOSS;
    return Math.max(B.atkMin, B.atkBase - bosses * 0.13);
  }
  /** 每次攻击消灭的人数比例 */
  function getBossKillRatio() {
    const B = Config.BOSS;
    return B.killRatio + bosses * 0.008 + (value - 1) * 0.005;
  }
  /** 每小人每秒伤害 */
  function getDpsPerMan() {
    const B = Config.BOSS;
    return B.dpsPerMan * (1 + (value - 1) * 0.25);
  }

  return {
    reset, update, getValue, getTime, getBosses, addBoss,
    getSpeed, getGateGap, getThreeGateChance, getObstacleChance,
    getBossHp, getBossAtkInterval, getBossKillRatio, getDpsPerMan,
  };
})();
