/* ============================================================
 * save.js — 存档文件管理（独立存档文件）
 * 把浏览器存档打包为单个 JSON 文件（math_rush_save.json）：
 *   - 导出：一键下载存档文件，可备份、可拷贝到别的电脑
 *   - 导入：选择存档文件恢复（整体替换，自动校验）
 *   - 清除：一键清空全部存档
 * 游戏运行时的自动存档仍在 LocalStorage（storage.js），
 * 此模块负责「存档文件」的生成与恢复。
 * ============================================================ */
window.Save = (function () {
  'use strict';

  const FILE_NAME = 'math_rush_save.json';

  /** 收集全部存档数据（结构即存档文件内容） */
  function collect() {
    return {
      game: 'math-rush',
      version: 1,
      exportedAt: new Date().toISOString(),
      highscore: Storage.getHighScore(),
      gold: Storage.getGold(),
      skins: Storage.getOwnedSkins(),
      skinEquip: Storage.getEquippedSkin(),
      tracks: Storage.getOwnedTracks(),
      trackEquip: Storage.getEquippedTrack(),
      achievements: Storage.getAchievements(),
      stats: Storage.getStats(),
      muted: Storage.getMuted(),
    };
  }

  /** 导出存档：下载 math_rush_save.json 文件 */
  function exportFile() {
    const data = JSON.stringify(collect(), null, 2);
    const blob = new Blob([data], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = FILE_NAME;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    return true;
  }

  /**
   * 导入存档：读取用户选择的文件并整体替换
   * @param {File} file 用户选择的存档文件
   * @returns {Promise<{ok:boolean, gold:number, ach:number}>}
   */
  function importFile(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const obj = JSON.parse(reader.result);
          apply(obj);
          resolve({
            ok: true,
            gold: Storage.getGold(),
            ach: Storage.getAchievements().length,
            skin: Storage.getEquippedSkin(),
            track: Storage.getEquippedTrack(),
          });
        } catch (e) {
          reject(new Error(e.message || '存档文件解析失败'));
        }
      };
      reader.onerror = () => reject(new Error('读取文件失败'));
      reader.readAsText(file);
    });
  }

  /** 校验并套用导入的数据（字段逐一校验，损坏字段跳过） */
  function apply(obj) {
    if (!obj || typeof obj !== 'object') throw new Error('不是有效的存档文件');
    if (obj.game !== 'math-rush') throw new Error('不是本游戏的存档文件（缺少 game 标识）');

    if (typeof obj.highscore === 'number') Storage.setHighScore(obj.highscore);
    if (typeof obj.gold === 'number') Storage.setGold(obj.gold);
    if (Array.isArray(obj.skins) && obj.skins.length) Storage.setOwnedSkins(obj.skins);
    if (typeof obj.skinEquip === 'string') Storage.setEquippedSkin(obj.skinEquip);
    if (Array.isArray(obj.tracks) && obj.tracks.length) Storage.setOwnedTracks(obj.tracks);
    if (typeof obj.trackEquip === 'string') Storage.setEquippedTrack(obj.trackEquip);
    if (Array.isArray(obj.achievements)) Storage.setAchievements(obj.achievements);
    if (obj.stats && typeof obj.stats === 'object') Storage.setStats(obj.stats);
    if (typeof obj.muted === 'boolean') Storage.setMuted(obj.muted);
  }

  /** 一键清除全部存档（需二次确认） */
  function clearAll() {
    Storage.clearAll();
  }

  return { exportFile, importFile, clearAll, collect, FILE_NAME };
})();
