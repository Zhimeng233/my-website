/* ============================================================
 * gates.js — 运算门系统
 * 职责：
 *   1. 生成门效果（+N / -N / ×2 / ÷2，保证存在唯一优势门）
 *   2. 门组对象池（2 门 / 3 门样式复用）
 *   3. 门移动与"穿越"事件上报
 * 门的数值会随难度与当前人数动态生成，制造诱导性选择
 * ============================================================ */
window.Gates = (function () {
  'use strict';

  const G = Config.GATES;
  const MAX_GROUPS = 3; // 同时活跃的门组数（对象池）
  const RECYCLE_Z = 34; // 超过此 z 回收

  // 共享几何体（所有门复用）
  const pillarGeo = new THREE.BoxGeometry(0.32, 3.4, 0.32);
  const beamGeo = new THREE.BoxGeometry(G.gateWidth, 0.55, 0.34);
  const panelGeo = new THREE.PlaneGeometry(2.25, 1.12);
  const pillarMat = new THREE.MeshLambertMaterial({ color: 0xf5f8ff });

  // 各运算类型的颜色（面板背景 / 梁色 / 文字色）
  const STYLE = {
    plus: { bg: '#3fbf6f', fg: '#ffffff', beam: 0x39d07a, label: '加' },
    minus: { bg: '#e8503f', fg: '#ffffff', beam: 0xff5b4d, label: '减' },
    mul2: { bg: '#f7b731', fg: '#5b3d00', beam: 0xffd43b, label: '乘' },
    div2: { bg: '#3a8fd6', fg: '#ffffff', beam: 0x4da3f0, label: '除' },
    pct: { bg: '#8e5bd8', fg: '#ffffff', beam: 0xa06bff, label: '百分比' },
    coin: { bg: '#f1c40f', fg: '#5b4d00', beam: 0xffd43b, label: '金币' },
  };

  /** 效果 → 净值（相对当前人数 n 的人数变化量；金币门为 0） */
  function netValue(effect, n) {
    switch (effect.op) {
      case 'plus': return effect.val;
      case 'minus': return -effect.val;
      case 'mul2': return n;
      case 'div2': return -Math.floor(n / 2);
      case 'pct': return Math.round(n * effect.val / 100);
      case 'coin': return 0;
    }
    return 0;
  }

  /** 随机抽一个效果（权重随难度变化：负数门、除法门、百分比门后期更多） */
  function rollOne(d) {
    const w = {
      plus: Math.max(12, 40 - d * 4.5),
      minus: Math.max(12, 14 + d * 6),
      mul2: Math.max(10, 28 - d * 3.5),
      div2: Math.max(8, 10 + d * 4),
      pct: Math.max(6, 10 + d * 3),
      coin: Math.max(5, 7 + d * 1.8),
    };
    const op = Utils.weightedPick(w);
    const n = Crowd.getCount();
    switch (op) {
      case 'plus': {
        // 数值与人数、难度挂钩：人数多时 +N 更大才有吸引力
        const v = Utils.randInt(4, 10) + Math.floor(d * 2.5) + Math.floor(n / 14);
        return { op, val: v };
      }
      case 'minus': {
        const v = Utils.randInt(2, 7) + Math.floor(d * 2) + Math.floor(n / 16);
        return { op, val: v };
      }
      case 'pct': {
        // 百分比门：+20% ~ +50%，或 -25% ~ -40%（后期更多负百分比）
        const pos = [20, 25, 30, 50];
        const neg = [25, 30, 40];
        const pool = Math.random() < Math.min(0.55, 0.25 + d * 0.1) ? neg : pos;
        return { op, val: Utils.choice(pool) * (pool === neg ? -1 : 1) };
      }
      case 'coin': {
        return { op, val: Utils.randInt(15, 40) };
      }
      default: return { op, val: 2 }; // mul2 / div2
    }
  }

  /**
   * 生成一组门效果（2 或 3 扇）
   * 保证存在唯一"优势门"（净值严格最大），后期出现诱导选项
   */
  function generateEffects(d) {
    const count = Math.random() < Difficulty.getThreeGateChance() ? 3 : 2;
    const n = Crowd.getCount();
    let effects = null;
    // 重抽直到净值唯一最大（最多 6 次）
    for (let tries = 0; tries < 6; tries++) {
      effects = [];
      let hasCoin = false;
      for (let i = 0; i < count; i++) {
        let e;
        do {
          e = rollOne(d);
          // 同组最多 1 扇金币门；金币门不与其他门重复
          if (e.op === 'coin' && hasCoin) e.op = 'plus';
        } while (effects.some(x => x.op === e.op && x.val === e.val));
        if (e.op === 'coin') hasCoin = true;
        effects.push(e);
      }
      // 金币门必须与正面门搭配（净值 0 < 正面净值，保证金币门不是优势门）
      const hasCoin2 = effects.some(e => e.op === 'coin');
      const allNonCoinPositive = effects.filter(e => e.op !== 'coin').every(e => netValue(e, n) > 0);
      if (hasCoin2 && !allNonCoinPositive) continue;
      const nets = effects.map(e => netValue(e, n));
      const max = Math.max(...nets);
      if (nets.filter(v => v === max).length === 1) break;
    }
    // 兜底：把最大净值者的 plus 值加大，保证唯一优势
    const nets = effects.map(e => netValue(e, n));
    const maxIdx = nets.indexOf(Math.max(...nets));
    if (nets.filter(v => v === nets[maxIdx]).length > 1 && effects[maxIdx].op === 'plus') {
      effects[maxIdx].val += 5;
    }
    const nets2 = effects.map(e => netValue(e, n));
    const goodIndex = nets2.indexOf(Math.max(...nets2));
    // 补充显示信息
    effects.forEach((e, i) => {
      const s = STYLE[e.op];
      switch (e.op) {
        case 'plus': e.text = '+' + e.val; break;
        case 'minus': e.text = '-' + e.val; break;
        case 'mul2': e.text = '×2'; break;
        case 'div2': e.text = '÷2'; break;
        case 'pct': e.text = (e.val > 0 ? '+' : '') + e.val + '%'; break;
        case 'coin': e.text = '🪙 +' + e.val; break;
      }
      e.good = i === goodIndex;
    });
    return { effects, goodIndex, count };
  }

  // ===== 门组对象池 =====
  const groups = [];

  /** 创建一扇门（两根柱 + 横梁 + 文字面板），返回 group */
  function buildDoor() {
    const g = new THREE.Group();
    const p1 = new THREE.Mesh(pillarGeo, pillarMat);
    p1.position.set(-1.15, 1.7, 0);
    const p2 = new THREE.Mesh(pillarGeo, pillarMat);
    p2.position.set(1.15, 1.7, 0);
    const beam = new THREE.Mesh(beamGeo, new THREE.MeshLambertMaterial({ color: 0xffffff }));
    beam.position.set(0, 3.5, 0);
    const panel = new THREE.Mesh(panelGeo, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    panel.position.set(0, 1.95, 0.2);
    g.add(p1, p2, beam, panel);
    // 保存引用
    g.userData = { beam, panel };
    return g;
  }

  function init(scene) {
    for (let i = 0; i < MAX_GROUPS; i++) {
      const grp = new THREE.Group();
      const d1 = buildDoor(); d1.position.x = -G.twoX;
      const d2 = buildDoor(); d2.position.x = G.twoX;
      const d3 = buildDoor(); d3.position.x = 0; d3.visible = false;
      grp.add(d1, d2, d3);
      grp.visible = false;
      scene.add(grp);
      groups.push({
        active: false, crossed: false, group: grp, doors: [d1, d2, d3],
        effects: [], xs: [], goodIndex: 0,
      });
    }
  }

  function reset() {
    for (const g of groups) {
      g.active = false; g.crossed = false;
      g.group.visible = false;
    }
  }

  /** 在 z 处生成一组门 */
  function spawn(z, { effects, goodIndex, count }) {
    const g = groups.find(x => !x.active);
    if (!g) return null;
    g.active = true; g.crossed = false;
    g.effects = effects; g.goodIndex = goodIndex;
    g.xs = count === 3 ? G.threeX.slice() : [-G.twoX, G.twoX];
    g.group.visible = true;
    g.group.position.set(0, 0, z);
    for (let i = 0; i < 3; i++) {
      const door = g.doors[i];
      if (i < count) {
        door.visible = true;
        door.position.x = g.xs[i];
        const e = effects[i];
        const s = STYLE[e.op];
        // 面板文字纹理
        door.userData.panel.material.map = Utils.makeGateTexture(e.text, s.bg, s.fg);
        door.userData.panel.material.needsUpdate = true;
        // 横梁颜色 = 门类型色
        door.userData.beam.material.color.setHex(s.beam);
      } else {
        door.visible = false;
      }
    }
    return g;
  }

  /**
   * 每帧更新：门随世界移动，越过 z=0 时上报穿越事件
   * @returns {Array} 本帧穿越的门组事件列表
   */
  function update(dt, speed) {
    const events = [];
    for (const g of groups) {
      if (!g.active) continue;
      g.group.position.z += speed * dt;
      if (!g.crossed && g.group.position.z >= G.crossZ) {
        g.crossed = true;
        events.push(g);
      }
      if (g.group.position.z > RECYCLE_Z) {
        g.active = false;
        g.group.visible = false;
      }
    }
    return events;
  }

  return { init, reset, spawn, update, generateEffects, netValue, getActiveCount };

  /** 活跃门组数量（调试用） */
  function getActiveCount() {
    let n = 0;
    for (const g of groups) if (g.active) n++;
    return n;
  }
})();
