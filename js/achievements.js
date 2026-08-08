/* ============================================================
 * achievements.js — 成就系统
 * 成就定义表（名称/描述/图标/金币奖励/达成条件），
 * 由 main 在关键事件点更新累计统计，结算时统一检查解锁。
 * 解锁即时弹横幅 + 金币奖励。
 * ============================================================ */
window.Achievements = (function () {
  'use strict';

  // key: 统计字段（Storage.getStats()），target: 达成目标
  const DEFS = [
    { id: 'first_boss',  name: '初战告捷', desc: '击败第一个 Boss', icon: '⚔️', reward: 100, key: 'bosses',   target: 1 },
    { id: 'run_10km',    name: '万里长跑', desc: '累计前进 10 公里', icon: '🏃', reward: 200, key: 'dist',     target: 10000 },
    { id: 'mob_50',      name: '灭怪达人', desc: '击败 50 只小怪',   icon: '👾', reward: 200, key: 'mobs',     target: 50 },
    { id: 'crowd_100',   name: '百人军团', desc: '单局人数达到 100', icon: '👥', reward: 150, key: 'peak',     target: 100 },
    { id: 'crowd_1000',  name: '千人军团', desc: '单局人数达到 1000', icon: '🫡', reward: 500, key: 'peak',    target: 1000 },
    { id: 'combo_10',    name: '连击高手', desc: '单局连击达到 10 次', icon: '🔥', reward: 200, key: 'maxCombo', target: 10 },
    { id: 'combo_20',    name: '连击传说', desc: '单局连击达到 20 次', icon: '⚡', reward: 400, key: 'maxCombo', target: 20 },
    { id: 'boss_10',     name: 'Boss 猎手', desc: '累计击败 10 个 Boss', icon: '🏆', reward: 300, key: 'bosses', target: 10 },
    { id: 'boss_50',     name: '弑神者',   desc: '累计击败 50 个 Boss', icon: '👹', reward: 800, key: 'bosses', target: 50 },
    { id: 'gold_1000',   name: '金币富翁', desc: '累计获得 1000 金币', icon: '🪙', reward: 300, key: 'gold',   target: 1000 },
    { id: 'power_20',    name: '拾荒大师', desc: '拾取 20 个道具',    icon: '🎁', reward: 150, key: 'powerups', target: 20 },
    { id: 'score_5000',  name: '极限玩家', desc: '最高分突破 5000',   icon: '💯', reward: 300, key: 'score',   target: 5000 },
  ];

  function getAll() { return DEFS; }

  /** 汇总当前统计（含最高分） */
  function collectStats() {
    const s = Storage.getStats();
    s.score = Storage.getHighScore();
    return s;
  }

  /** 检查并解锁新成就，返回本次解锁数量 */
  function checkAll() {
    const stats = collectStats();
    let n = 0;
    for (const def of DEFS) {
      if (Storage.isAchievementUnlocked(def.id)) continue;
      if ((stats[def.key] || 0) >= def.target) {
        Storage.unlockAchievement(def.id);
        Storage.addGold(def.reward);
        UI.showBanner(def.icon + ' 成就达成：' + def.name, '+' + def.reward + ' 金币', 2.2);
        AudioMgr.play('win');
        n++;
      }
    }
    if (n > 0) UI.updateGold(Storage.getGold());
    return n;
  }

  /** 单个成就进度 0~1（未解锁时供 UI 显示） */
  function progress(def) {
    const v = collectStats()[def.key] || 0;
    return Math.min(1, v / def.target);
  }

  /** 进度文本（如 "3 / 10"） */
  function progressText(def) {
    const v = collectStats()[def.key] || 0;
    return Utils.fmt(Math.min(v, def.target)) + ' / ' + Utils.fmt(def.target);
  }

  return { getAll, checkAll, progress, progressText, collectStats };
})();
