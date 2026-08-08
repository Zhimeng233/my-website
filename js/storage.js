/* ============================================================
 * storage.js — 数据保存（LocalStorage）
 * 最高分 / 静音设置 / 金币 / 皮肤商店数据
 * ============================================================ */
window.Storage = (function () {
  'use strict';

  const KEY = 'math_rush_highscore';
  const KEY_MUTE = 'math_rush_muted';
  const KEY_GOLD = 'math_rush_gold';
  const KEY_SKINS = 'math_rush_skins';
  const KEY_EQUIP = 'math_rush_equip';
  const KEY_TRACKS = 'math_rush_tracks';
  const KEY_TRACK_EQUIP = 'math_rush_track_equip';
  const KEY_ACH = 'math_rush_achievements';
  const KEY_STATS = 'math_rush_stats';

  function get(k, def) {
    try { const v = localStorage.getItem(k); return v === null ? def : v; }
    catch (e) { return def; }
  }
  function set(k, v) {
    try { localStorage.setItem(k, String(v)); } catch (e) { /* 忽略 */ }
  }

  // ===== 最高分 =====
  function getHighScore() { return parseInt(get(KEY, '0'), 10) || 0; }
  function setHighScore(v) { set(KEY, Math.floor(v)); }

  /** 提交分数，返回是否破纪录 */
  function submitScore(score) {
    const best = getHighScore();
    if (score > best) { set(KEY, Math.floor(score)); return true; }
    return false;
  }

  // ===== 静音 =====
  function getMuted() { return get(KEY_MUTE, '0') === '1'; }
  function setMuted(m) { set(KEY_MUTE, m ? '1' : '0'); }

  // ===== 金币 =====
  function getGold() { return parseInt(get(KEY_GOLD, '0'), 10) || 0; }
  function setGold(v) { set(KEY_GOLD, Math.max(0, Math.floor(v))); }
  /** 增加金币，返回新余额 */
  function addGold(v) { const g = getGold() + Math.max(0, Math.floor(v)); setGold(g); return g; }
  /** 消费金币，余额不足返回 false */
  function spendGold(v) {
    const g = getGold();
    if (g < v) return false;
    setGold(g - v);
    return true;
  }

  // ===== 皮肤 =====
  /** 已拥有皮肤 id 列表（默认拥有 default） */
  function getOwnedSkins() {
    try { return JSON.parse(get(KEY_SKINS, '["default"]')); }
    catch (e) { return ['default']; }
  }
  function setOwnedSkins(list) { set(KEY_SKINS, JSON.stringify(list)); }
  function isSkinOwned(id) { return getOwnedSkins().indexOf(id) >= 0; }
  /** 购买皮肤（金币已扣），成功返回 true */
  function buySkin(id) {
    if (isSkinOwned(id)) return false;
    const list = getOwnedSkins();
    list.push(id);
    set(KEY_SKINS, JSON.stringify(list));
    return true;
  }
  function getEquippedSkin() { return get(KEY_EQUIP, 'default'); }
  function setEquippedSkin(id) { set(KEY_EQUIP, id); }
  function equipSkin(id) {
    if (!isSkinOwned(id)) return false;
    set(KEY_EQUIP, id);
    return true;
  }

  // ===== 赛道皮肤 =====
  function getOwnedTracks() {
    try { return JSON.parse(get(KEY_TRACKS, '["classic"]')); }
    catch (e) { return ['classic']; }
  }
  function setOwnedTracks(list) { set(KEY_TRACKS, JSON.stringify(list)); }
  function isTrackOwned(id) { return getOwnedTracks().indexOf(id) >= 0; }
  function buyTrack(id) {
    if (isTrackOwned(id)) return false;
    const list = getOwnedTracks();
    list.push(id);
    set(KEY_TRACKS, JSON.stringify(list));
    return true;
  }
  function getEquippedTrack() { return get(KEY_TRACK_EQUIP, 'classic'); }
  function setEquippedTrack(id) { set(KEY_TRACK_EQUIP, id); }
  function equipTrack(id) {
    if (!isTrackOwned(id)) return false;
    set(KEY_TRACK_EQUIP, id);
    return true;
  }

  // ===== 成就 =====
  function getAchievements() {
    try { return JSON.parse(get(KEY_ACH, '[]')); }
    catch (e) { return []; }
  }
  function setAchievements(list) { set(KEY_ACH, JSON.stringify(list)); }
  function isAchievementUnlocked(id) { return getAchievements().indexOf(id) >= 0; }
  /** 解锁成就，返回是否首次解锁 */
  function unlockAchievement(id) {
    if (isAchievementUnlocked(id)) return false;
    const list = getAchievements();
    list.push(id);
    set(KEY_ACH, JSON.stringify(list));
    return true;
  }

  // ===== 累计统计（成就进度） =====
  function getStats() {
    try { return Object.assign({}, JSON.parse(get(KEY_STATS, '{}'))); }
    catch (e) { return {}; }
  }
  /** 整体替换统计（存档导入用） */
  function setStats(obj) { set(KEY_STATS, JSON.stringify(obj || {})); }
  function addStat(key, v) {
    const s = getStats();
    s[key] = (s[key] || 0) + v;
    set(KEY_STATS, JSON.stringify(s));
    return s[key];
  }
  function setStat(key, v) {
    const s = getStats();
    s[key] = Math.max(s[key] || 0, v);
    set(KEY_STATS, JSON.stringify(s));
    return s[key];
  }

  /** 清空全部存档 */
  function clearAll() {
    [KEY, KEY_MUTE, KEY_GOLD, KEY_SKINS, KEY_EQUIP, KEY_TRACKS, KEY_TRACK_EQUIP, KEY_ACH, KEY_STATS]
      .forEach(k => { try { localStorage.removeItem(k); } catch (e) { /* 忽略 */ } });
  }

  return {
    getHighScore, setHighScore, submitScore, getMuted, setMuted,
    getGold, addGold, spendGold, setGold,
    getOwnedSkins, setOwnedSkins, isSkinOwned, buySkin, getEquippedSkin, setEquippedSkin, equipSkin,
    getOwnedTracks, setOwnedTracks, isTrackOwned, buyTrack, getEquippedTrack, setEquippedTrack, equipTrack,
    getAchievements, setAchievements, isAchievementUnlocked, unlockAchievement,
    getStats, setStats, addStat, setStat, clearAll,
  };
})();
