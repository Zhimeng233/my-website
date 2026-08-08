/* ============================================================
 * utils.js — 通用工具函数
 * ============================================================ */
window.Utils = (function () {
  'use strict';

  /** 线性插值 */
  function lerp(a, b, t) { return a + (b - a) * t; }

  /** 指数平滑（用于平滑跟随） */
  function damp(a, b, lambda, dt) { return lerp(a, b, 1 - Math.exp(-lambda * dt)); }

  /** 限制范围 */
  function clamp(v, min, max) { return v < min ? min : (v > max ? max : v); }

  /** [min, max] 随机整数（含两端） */
  function randInt(min, max) { return Math.floor(Math.random() * (max - min + 1)) + min; }

  /** [min, max) 随机浮点 */
  function rand(min, max) { return Math.random() * (max - min) + min; }

  /** 按权重抽取：{key: weight} → key */
  function weightedPick(table) {
    let total = 0;
    for (const k in table) total += table[k];
    let r = Math.random() * total;
    for (const k in table) {
      r -= table[k];
      if (r <= 0) return k;
    }
    return Object.keys(table)[0];
  }

  /** 从数组随机取一项 */
  function choice(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

  /** 格式化数字（千分位） */
  function fmt(n) { return Math.floor(n).toLocaleString('en-US'); }

  /** 生成门板文字纹理（Canvas 绘制运算符与数字） */
  function makeGateTexture(text, bgColor, fgColor) {
    const cv = document.createElement('canvas');
    cv.width = 256; cv.height = 128;
    const ctx = cv.getContext('2d');
    // 圆角背景
    const r = 26;
    ctx.beginPath();
    ctx.moveTo(r, 0); ctx.lineTo(256 - r, 0); ctx.quadraticCurveTo(256, 0, 256, r);
    ctx.lineTo(256, 128 - r); ctx.quadraticCurveTo(256, 128, 256 - r, 128);
    ctx.lineTo(r, 128); ctx.quadraticCurveTo(0, 128, 0, 128 - r);
    ctx.lineTo(0, r); ctx.quadraticCurveTo(0, 0, r, 0); ctx.closePath();
    ctx.fillStyle = bgColor;
    ctx.shadowColor = 'rgba(0,0,0,0.35)'; ctx.shadowBlur = 14; ctx.shadowOffsetY = 4;
    ctx.fill();
    ctx.shadowBlur = 0;
    // 边框
    ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.stroke();
    // 文字
    ctx.fillStyle = fgColor;
    ctx.font = '900 76px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(text, 128, 66);
    const tex = new THREE.CanvasTexture(cv);
    tex.anisotropy = 4;
    return tex;
  }

  /** 简易 3D 文字 sprite 纹理（伤害数字等） */
  function makeTextTexture(text, color, bg) {
    const cv = document.createElement('canvas');
    cv.width = 256; cv.height = 96;
    const ctx = cv.getContext('2d');
    if (bg) { ctx.fillStyle = bg; ctx.beginPath(); ctx.arc(128, 48, 46, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = color;
    ctx.font = '900 64px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 8;
    ctx.strokeText(text, 128, 48);
    ctx.fillText(text, 128, 48);
    const tex = new THREE.CanvasTexture(cv);
    return tex;
  }

  return {
    lerp, damp, clamp, randInt, rand, weightedPick, choice,
    fmt, makeGateTexture, makeTextTexture,
  };
})();
