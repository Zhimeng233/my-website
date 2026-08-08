/* ============================================================
 * ui.js — UI 管理
 * 负责所有 DOM 界面：HUD、Boss 血条、横幅、开始/结束/暂停界面
 * ============================================================ */
window.UI = (function () {
  'use strict';

  let el = {};
  let cbs = {};
  let bannerTimer = null;
  const last = { count: -1, score: -1, dist: -1, stage: -1, combo: -1 };

  function $(id) { return document.getElementById(id); }

  function init(callbacks) {
    cbs = callbacks;
    el = {
      hud: $('hud'), count: $('hud-count'), comboBox: $('hud-combo'), comboN: $('hud-combo-n'),
      score: $('hud-score'), dist: $('hud-dist'), stage: $('hud-stage'),
      gold: $('hud-gold'), powerup: $('hud-powerup'),
      bossWrap: $('boss-wrap'), bossName: $('boss-name'), bossFill: $('boss-bar-fill'), bossHp: $('boss-hp-text'),
      banner: $('banner'), bannerText: $('banner-text'), bannerSub: $('banner-sub'),
      menu: $('screen-menu'), over: $('screen-over'), pause: $('screen-pause'), shop: $('screen-shop'), ach: $('screen-ach'), save: $('screen-save'),
      saveSummary: $('save-summary'), saveMsg: $('save-msg'), saveFile: $('save-file'),
      menuBest: $('menu-best'), overScore: $('over-score'), overDist: $('over-dist'),
      overBoss: $('over-boss'), overPeak: $('over-peak'), overRecord: $('over-record'),
      shopGold: $('shop-gold'), shopList: $('shop-list'),
      achGold: $('ach-gold'), achCount: $('ach-count'), achTotal: $('ach-total'), achList: $('ach-list'),
      btnStart: $('btn-start'), btnRestart: $('btn-restart'), btnBack: $('btn-back'),
      btnResume: $('btn-resume'), btnPauseBack: $('btn-pause-back'),
      btnPause: $('btn-pause'), btnMute: $('btn-mute'),
      btnShop: $('btn-shop'), btnShopBack: $('btn-shop-back'),
      btnAch: $('btn-ach'), btnAchBack: $('btn-ach-back'),
      btnSave: $('btn-save'), btnSaveBack: $('btn-save-back'),
      btnSaveExport: $('btn-save-export'), btnSaveImport: $('btn-save-import'), btnSaveClear: $('btn-save-clear'),
    };

    el.btnStart.onclick = () => { AudioMgr.play('click'); cbs.onStart(); };
    el.btnRestart.onclick = () => { AudioMgr.play('click'); cbs.onRestart(); };
    el.btnResume.onclick = () => { AudioMgr.play('click'); cbs.onResume(); };
    el.btnBack.onclick = () => { AudioMgr.play('click'); cbs.onBackToMenu(); };
    el.btnPauseBack.onclick = () => { AudioMgr.play('click'); cbs.onBackToMenu(); };
    el.btnPause.onclick = () => { AudioMgr.play('click'); cbs.onPause(); };
    el.btnMute.onclick = () => {
      AudioMgr.setMuted(!AudioMgr.isMuted());
      updateMuteIcon();
    };
    // 皮肤商店
    el.btnShop.onclick = () => { AudioMgr.play('click'); openShop(); };
    el.btnShopBack.onclick = () => { AudioMgr.play('click'); closeShop(); };
    // 成就
    el.btnAch.onclick = () => { AudioMgr.play('click'); openAch(); };
    el.btnAchBack.onclick = () => { AudioMgr.play('click'); closeAch(); };
    // 存档管理
    el.btnSave.onclick = () => { AudioMgr.play('click'); openSave(); };
    el.btnSaveBack.onclick = () => { AudioMgr.play('click'); closeSave(); };
    el.btnSaveExport.onclick = () => {
      AudioMgr.play('click');
      Save.exportFile();
      setSaveMsg('已导出存档文件 ' + Save.FILE_NAME + '（浏览器下载中）', true);
    };
    el.btnSaveImport.onclick = () => { AudioMgr.play('click'); el.saveFile.click(); };
    el.saveFile.onchange = () => {
      const f = el.saveFile.files[0];
      el.saveFile.value = ''; // 允许重复选择同一文件
      if (!f) return;
      Save.importFile(f)
        .then(r => {
          setSaveMsg('导入成功！金币 ' + Utils.fmt(r.gold) + '，成就 ' + r.ach + ' 项', true);
          renderSaveSummary();
        })
        .catch(e => setSaveMsg('导入失败：' + e.message, false));
    };
    el.btnSaveClear.onclick = () => {
      AudioMgr.play('click');
      if (confirm('确定清除全部存档？金币/皮肤/成就将全部丢失，无法恢复！')) {
        Save.clearAll();
        renderSaveSummary();
        setSaveMsg('存档已全部清除', true);
      }
    };
    // 结算后返回菜单时也关闭商店残留
    el.shop.classList.add('hidden');
    el.ach.classList.add('hidden');
    el.save.classList.add('hidden');

    // 键盘暂停（游戏中）
    window.addEventListener('keydown', (e) => {
      if ((e.code === 'KeyP' || e.code === 'Escape') && !el.menu.classList.contains('hidden')) {
        cbs.onPause();
      }
    });

    // 首屏点击：初始化音频（浏览器自动播放策略）
    const unlock = () => { AudioMgr.init(); document.removeEventListener('pointerdown', unlock); };
    document.addEventListener('pointerdown', unlock);
  }

  function updateMuteIcon() {
    el.btnMute.textContent = AudioMgr.isMuted() ? '🔇' : '🔊';
  }

  /** 显示主菜单 */
  function showMenu(best) {
    el.menu.classList.remove('hidden');
    el.hud.classList.add('hidden');
    el.pause.classList.add('hidden');
    el.shop.classList.add('hidden');
    el.ach.classList.add('hidden');
    el.save.classList.add('hidden');
    el.menuBest.textContent = Utils.fmt(best);
    updateMuteIcon();
    updateGold(Storage.getGold());
  }

  /** 进入游戏：隐藏菜单，显示 HUD */
  function showGame() {
    el.menu.classList.add('hidden');
    el.over.classList.add('hidden');
    el.pause.classList.add('hidden');
    el.hud.classList.remove('hidden');
    hideBoss();
  }

  /** 更新 HUD（值变化才写 DOM，减少开销） */
  function updateHUD(data) {
    if (data.count !== last.count) {
      last.count = data.count;
      el.count.textContent = data.count;
    }
    if (data.score !== last.score) {
      last.score = data.score;
      el.score.textContent = Utils.fmt(data.score);
    }
    if (data.dist !== last.dist) {
      last.dist = data.dist;
      el.dist.textContent = Utils.fmt(data.dist);
    }
    if (data.stage !== last.stage) {
      last.stage = data.stage;
      el.stage.textContent = data.stage;
    }
    if (data.combo !== last.combo) {
      last.combo = data.combo;
      el.comboBox.style.display = data.combo > 1 ? '' : 'none';
      el.comboN.textContent = data.combo;
    }
  }

  /** Boss 血条 */
  function showBoss(name, maxHp) {
    el.bossWrap.classList.remove('hidden');
    el.bossName.textContent = name;
    updateBossBar(maxHp, maxHp);
  }
  function updateBossBar(hp, maxHp) {
    el.bossFill.style.width = Math.max(0, hp / maxHp * 100) + '%';
    el.bossHp.textContent = hp + ' / ' + maxHp;
  }
  function hideBoss() { el.bossWrap.classList.add('hidden'); }

  /** 阶段/提示横幅（自动消失） */
  function showBanner(text, sub, dur) {
    clearTimeout(bannerTimer);
    el.bannerText.textContent = text;
    el.bannerSub.textContent = sub || '';
    // 重放弹出动画
    el.banner.classList.remove('hidden');
    el.banner.style.animation = 'none';
    void el.banner.offsetWidth;
    el.banner.style.animation = '';
    bannerTimer = setTimeout(() => el.banner.classList.add('hidden'), (dur || 1.5) * 1000);
  }

  /** 结算界面 */
  function showGameOver(stats, isRecord) {
    el.over.classList.remove('hidden');
    el.hud.classList.add('hidden');
    el.overScore.textContent = Utils.fmt(stats.score);
    el.overDist.textContent = Utils.fmt(stats.dist);
    el.overBoss.textContent = stats.bosses;
    el.overPeak.textContent = stats.peak;
    el.overRecord.classList.toggle('hidden', !isRecord);
  }

  function showPause() { el.pause.classList.remove('hidden'); }
  function hidePause() { el.pause.classList.add('hidden'); }

  /** 金币显示 */
  function updateGold(g) {
    el.gold.textContent = Utils.fmt(g);
  }

  /** 道具状态显示（如 "🛡 12s"，无道具则隐藏） */
  function updatePowerup(text) {
    if (text) {
      el.powerup.textContent = text;
      el.powerup.style.display = '';
    } else {
      el.powerup.style.display = 'none';
    }
  }

  // ===== 成就 =====
  function openAch() {
    el.menu.classList.add('hidden');
    el.ach.classList.remove('hidden');
    renderAch();
  }
  function closeAch() {
    el.ach.classList.add('hidden');
    el.menu.classList.remove('hidden');
  }
  function renderAch() {
    const defs = Achievements.getAll();
    const unlocked = Storage.getAchievements();
    el.achGold.textContent = Utils.fmt(Storage.getGold());
    el.achCount.textContent = unlocked.length;
    el.achTotal.textContent = defs.length;
    el.achList.innerHTML = '';
    for (const def of defs) {
      const isUnlocked = unlocked.indexOf(def.id) >= 0;
      const item = document.createElement('div');
      item.className = 'ach-item' + (isUnlocked ? ' unlocked' : '');
      const icon = document.createElement('span');
      icon.className = 'ach-icon';
      icon.textContent = def.icon;
      const info = document.createElement('div');
      info.className = 'ach-info';
      const nm = document.createElement('div');
      nm.className = 'ach-name';
      nm.textContent = def.name + (isUnlocked ? ' ✓' : '');
      const ds = document.createElement('div');
      ds.className = 'ach-desc';
      ds.textContent = def.desc;
      info.appendChild(nm); info.appendChild(ds);
      const right = document.createElement('div');
      right.className = 'ach-right';
      const rw = document.createElement('div');
      rw.className = 'ach-reward';
      rw.textContent = '🪙 ' + def.reward;
      const pg = document.createElement('div');
      pg.className = 'ach-prog';
      pg.textContent = isUnlocked ? '已达成' : Achievements.progressText(def);
      right.appendChild(rw); right.appendChild(pg);
      if (!isUnlocked) {
        const bar = document.createElement('div');
        bar.className = 'ach-prog-bar';
        bar.innerHTML = '<i style="width:' + Math.round(Achievements.progress(def) * 100) + '%"></i>';
        right.appendChild(bar);
      }
      item.appendChild(icon); item.appendChild(info); item.appendChild(right);
      el.achList.appendChild(item);
    }
  }

  // ===== 存档管理 =====
  function openSave() {
    el.menu.classList.add('hidden');
    el.save.classList.remove('hidden');
    renderSaveSummary();
    setSaveMsg('', true);
  }
  function closeSave() {
    el.save.classList.add('hidden');
    el.menu.classList.remove('hidden');
  }
  function setSaveMsg(text, ok) {
    el.saveMsg.textContent = text;
    el.saveMsg.className = 'save-msg' + (text ? (ok ? ' ok' : ' err') : '');
  }
  /** 显示当前存档摘要 */
  function renderSaveSummary() {
    const stats = Storage.getStats();
    el.saveSummary.innerHTML =
      '🏅 最高分 <b>' + Utils.fmt(Storage.getHighScore()) + '</b>' +
      ' · 🪙 金币 <b>' + Utils.fmt(Storage.getGold()) + '</b>' +
      ' · 🧍 累计距离 <b>' + Utils.fmt(stats.dist || 0) + 'm</b><br>' +
      '👕 皮肤 <b>' + Storage.getOwnedSkins().length + '</b> 款' +
      ' · 🛤 赛道 <b>' + Storage.getOwnedTracks().length + '</b> 款' +
      ' · 🏆 成就 <b>' + Storage.getAchievements().length + '</b> 项';
  }

  // ===== 皮肤商店 =====
  function openShop() {
    el.menu.classList.add('hidden');
    el.shop.classList.remove('hidden');
    renderShop();
  }
  function closeShop() {
    el.shop.classList.add('hidden');
    el.menu.classList.remove('hidden');
  }

  /** 生成一张商店卡片（预览 + 名称 + 购买/装备按钮） */
  function shopCard(opts) {
    const { owned, equipped, name, price, extra, onBuy, onEquip } = opts;
    const card = document.createElement('div');
    card.className = 'skin-card' + (equipped ? ' equipped' : '');
    card.appendChild(extra);
    const nm = document.createElement('div');
    nm.className = 'skin-name';
    nm.textContent = name + (price === 0 ? '（初始）' : '');
    const bt = document.createElement('button');
    bt.className = 'skin-btn';
    if (!owned) {
      bt.textContent = '🪙 ' + price;
      bt.disabled = Storage.getGold() < price;
      bt.onclick = onBuy;
    } else if (equipped) {
      bt.textContent = '使用中';
      bt.disabled = true;
    } else {
      bt.textContent = '装备';
      bt.onclick = onEquip;
    }
    card.appendChild(nm); card.appendChild(bt);
    return card;
  }

  function renderShop() {
    const gold = Storage.getGold();
    el.shopGold.textContent = Utils.fmt(gold);
    el.shopList.innerHTML = '';
    const hex = (c) => '#' + c.toString(16).padStart(6, '0');

    // ---- 角色皮肤分区 ----
    const t1 = document.createElement('div');
    t1.className = 'shop-section-title';
    t1.textContent = '🎩 角色皮肤';
    el.shopList.appendChild(t1);
    for (const skin of Config.SKINS) {
      const owned = Storage.isSkinOwned(skin.id);
      const equipped = Storage.getEquippedSkin() === skin.id;
      const pv = document.createElement('div');
      pv.className = 'skin-preview';
      pv.innerHTML =
        '<span class="dot" style="background:' + hex(skin.body) + '"></span>' +
        '<span class="dot" style="background:' + hex(skin.head) + '"></span>' +
        '<span class="dot" style="background:' + hex(skin.hat) + '"></span>';
      el.shopList.appendChild(shopCard({
        owned, equipped, name: skin.name, price: skin.price, extra: pv,
        onBuy: () => {
          if (Storage.spendGold(skin.price) && Storage.buySkin(skin.id)) {
            Storage.equipSkin(skin.id);
            AudioMgr.play('coin');
            renderShop();
          }
        },
        onEquip: () => { Storage.equipSkin(skin.id); AudioMgr.play('click'); renderShop(); },
      }));
    }

    // ---- 赛道皮肤分区 ----
    const t2 = document.createElement('div');
    t2.className = 'shop-section-title';
    t2.textContent = '🛤 赛道皮肤';
    el.shopList.appendChild(t2);
    for (const track of Config.SKIN_TRACKS) {
      const owned = Storage.isTrackOwned(track.id);
      const equipped = Storage.getEquippedTrack() === track.id;
      const pv = document.createElement('div');
      pv.className = 'shop-track-preview';
      pv.innerHTML =
        '<i style="background:' + hex(track.grass) + '"></i>' +
        '<i style="background:' + hex(track.road) + '"></i>' +
        '<i style="background:' + hex(track.guard) + '"></i>';
      el.shopList.appendChild(shopCard({
        owned, equipped, name: track.name, price: track.price, extra: pv,
        onBuy: () => {
          if (Storage.spendGold(track.price) && Storage.buyTrack(track.id)) {
            Storage.equipTrack(track.id);
            AudioMgr.play('coin');
            renderShop();
          }
        },
        onEquip: () => { Storage.equipTrack(track.id); AudioMgr.play('click'); renderShop(); },
      }));
    }
  }

  return {
    init, showMenu, showGame, updateHUD, showBoss, updateBossBar, hideBoss,
    showBanner, showGameOver, showPause, hidePause, updateMuteIcon,
    updateGold, updatePowerup, renderShop, renderAch,
  };
})();
