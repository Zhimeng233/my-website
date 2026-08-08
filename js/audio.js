/* ============================================================
 * audio.js — 音效管理（Web Audio API 程序化合成，无外部资源）
 * 所有音效实时合成：穿门、乘除、受击、Boss、胜负、背景节拍
 * ============================================================ */
window.AudioMgr = (function () {
  'use strict';

  let ctx = null;      // AudioContext（首次交互后创建）
  let master = null;   // 总音量节点
  let muted = false;
  let musicOn = false; // 合成背景节拍是否运行
  let musicTimer = null;
  let nextBeat = 0;
  let beatStep = 0;
  let musicBpm = 108;

  // 文件 BGM（bgm/ 目录，存在则替换合成节拍；file:// 下可直接播放本地文件）
  let bgmEls = {};
  let currentTrack = null;
  // 雨声 / 风声节点
  let rainSrc = null, rainGain = null;
  let windSrc = null, windGain = null;

  /** 初始化（需用户交互后调用，兼容 iOS 自动播放限制） */
  function init() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.5;
      master.connect(ctx.destination);
      muted = Storage.getMuted();
      if (muted) setMuted(true);
    } catch (e) { /* 不支持则静默 */ }
    // 尝试加载外部 BGM（加载失败自动回退合成节拍）
    try {
      bgmEls.run = new Audio('bgm/run.mp3');
      bgmEls.boss = new Audio('bgm/boss.mp3');
      for (const k in bgmEls) {
        bgmEls[k].loop = true;
        bgmEls[k].volume = 0.55;
        bgmEls[k].preload = 'auto';
      }
    } catch (e) { /* 忽略 */ }
  }

  function setMuted(m) {
    muted = m;
    Storage.setMuted(m);
    if (master && ctx) master.gain.setTargetAtTime(m ? 0 : 0.5, ctx.currentTime, 0.02);
  }
  function isMuted() { return muted; }

  /** 基本音色：振荡器 + 包络（opts.at 可调度到未来时刻） */
  function tone(freq, dur, type, vol, opts) {
    if (!ctx || muted) return;
    opts = opts || {};
    const t = opts.at || ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t);
    // 滑音（如 Boss 吼叫 / 底鼓）
    if (opts.slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(30, opts.slideTo), t + dur);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + (opts.attack || 0.008));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g); g.connect(master);
    osc.start(t); osc.stop(t + dur + 0.02);
  }

  /** 噪声爆发（打击/爆炸类，at 可调度到未来时刻） */
  function noise(dur, vol, filterFreq, type, at) {
    if (!ctx || muted) return;
    const t = at || ctx.currentTime;
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource(); src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = type || 'lowpass';
    f.frequency.value = filterFreq || 1200;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(master);
    src.start(t);
  }

  // ===== 具体音效 =====
  const Sfx = {
    /** 点击按钮 */
    click() { tone(660, 0.07, 'triangle', 0.25); },
    /** 穿过优势门（上行琶音） */
    gateGood() {
      tone(523, 0.09, 'triangle', 0.3);
      setTimeout(() => tone(659, 0.09, 'triangle', 0.3), 70);
      setTimeout(() => tone(784, 0.16, 'triangle', 0.32), 140);
    },
    /** 穿过劣势门（下行音） */
    gateBad() {
      tone(330, 0.12, 'sawtooth', 0.22, { slideTo: 220 });
      setTimeout(() => tone(220, 0.18, 'sawtooth', 0.2, { slideTo: 160 }), 90);
    },
    /** 乘法门：闪光上升音 */
    mul() {
      tone(392, 0.08, 'square', 0.2);
      setTimeout(() => tone(587, 0.08, 'square', 0.2), 60);
      setTimeout(() => tone(880, 0.2, 'square', 0.24), 120);
      setTimeout(() => noise(0.18, 0.12, 5000, 'highpass'), 120);
    },
    /** 除法门：低沉下降音 */
    div() {
      tone(330, 0.14, 'square', 0.2, { slideTo: 165 });
      setTimeout(() => tone(165, 0.22, 'square', 0.2, { slideTo: 110 }), 100);
    },
    /** 撞到障碍物（警告音） */
    obstacle() {
      noise(0.16, 0.35, 900);
      tone(200, 0.15, 'sawtooth', 0.25, { slideTo: 120 });
    },
    /** 金币叮咚 */
    coin() {
      tone(988, 0.08, 'triangle', 0.25);
      setTimeout(() => tone(1319, 0.14, 'triangle', 0.25), 70);
    },
    /** 小怪被击败 */
    mobDie() {
      tone(300, 0.1, 'square', 0.2, { slideTo: 150 });
      noise(0.08, 0.15, 1800);
    },
    /** 拾取道具 */
    powerup() {
      tone(660, 0.1, 'triangle', 0.25);
      setTimeout(() => tone(880, 0.1, 'triangle', 0.25), 60);
      setTimeout(() => tone(1320, 0.2, 'triangle', 0.28), 120);
    },
    /** 护盾格挡 */
    shieldBlock() {
      tone(880, 0.12, 'sine', 0.2, { slideTo: 440 });
    },
    /** Boss 回血 */
    heal() {
      tone(523, 0.12, 'sine', 0.2);
      setTimeout(() => tone(659, 0.16, 'sine', 0.2), 100);
    },
    /** Boss 受击 */
    bossHit() {
      noise(0.08, 0.28, 2400);
      tone(140, 0.09, 'square', 0.18, { slideTo: 90 });
    },
    /** Boss 攻击（低吼） */
    bossAttack() {
      tone(90, 0.3, 'sawtooth', 0.3, { slideTo: 55 });
      noise(0.2, 0.2, 500);
    },
    /** 队伍被 Boss 攻击消灭（惊恐音） */
    crowdHurt() {
      tone(500, 0.1, 'sawtooth', 0.16, { slideTo: 300 });
      setTimeout(() => tone(320, 0.14, 'sawtooth', 0.16, { slideTo: 200 }), 80);
    },
    /** Boss 倒下（长下降） */
    bossDie() {
      tone(300, 0.7, 'sawtooth', 0.3, { slideTo: 50 });
      setTimeout(() => noise(0.6, 0.3, 800), 100);
    },
    /** 胜利（欢快琶音） */
    win() {
      [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => tone(f, 0.18, 'triangle', 0.3), i * 90));
      setTimeout(() => noise(0.3, 0.1, 6000, 'highpass'), 360);
    },
    /** 失败（悲伤下行） */
    lose() {
      [392, 330, 262, 196].forEach((f, i) => setTimeout(() => tone(f, 0.3, 'triangle', 0.28, { slideTo: f * 0.9 }), i * 160));
    },
    /** 阶段升级 */
    stageUp() {
      [392, 523, 659, 784].forEach((f, i) => setTimeout(() => tone(f, 0.14, 'square', 0.2), i * 80));
    },
  };

  // ============================================================
  // 激情摇滚 BGM（A 小调：Am → F → C → G 循环，八分音符驱动）
  // 声部：底鼓/军鼓/踩镲 + 贝斯线 + 和弦垫 + 主旋律 + 吊镲
  // ============================================================
  const CHORDS = [
    [110.00, 130.81, 164.81], // Am: A2 C3 E3
    [87.31, 110.00, 130.81],  // F:  F2 A2 C3
    [130.81, 164.81, 196.00], // C:  C3 E3 G3
    [98.00, 123.47, 146.83],  // G:  G2 B2 D3
  ];
  const BASS_ROOT = [110.00, 87.31, 130.81, 98.00];
  // A 自然小调音阶（A3 起）
  const LEAD_SCALE = [220.00, 246.94, 261.63, 293.66, 329.63, 349.23, 392.00, 440.00];
  // 主旋律动机（每组 8 音，2 小节循环）
  const MOTIFS = [
    [0, 3, 4, 3, 2, 0, 2, 4],   // 上行小调动机
    [4, 6, 7, 6, 4, 3, 2, 3],   // 高亢动机
    [2, 4, 5, 4, 3, 2, 0, 2],   // 波浪动机
    [7, 6, 4, 6, 4, 3, 2, 0],   // 下行收束
  ];
  let rageBoost = 0; // 狂暴状态临时提速

  /** 底鼓：低频扫频（重击感） */
  function kickAt(t) {
    tone(150, 0.13, 'sine', 0.34, { slideTo: 42, at: t });
  }
  /** 军鼓：噪声 + 中频音 */
  function snareAt(t) {
    noise(0.11, 0.22, 2000, 'lowpass', t);
    tone(190, 0.05, 'square', 0.09, { at: t });
  }
  /** 踩镲：高频噪声（重音/弱音交替） */
  function hatAt(t, vol) {
    noise(0.035, vol || 0.06, 8000, 'highpass', t);
  }
  /** 贝斯：三角波 */
  function bassAt(t, freq, vol) {
    tone(freq, 0.21, 'triangle', vol || 0.2, { at: t });
  }
  /** 和弦垫：三锯齿波 + 低通 + 慢包络 */
  function chordAt(t, freqs, dur) {
    if (!ctx || muted) return;
    for (const f of freqs) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      const flt = ctx.createBiquadFilter();
      osc.type = 'sawtooth';
      osc.frequency.value = f;
      flt.type = 'lowpass'; flt.frequency.value = 1300;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.05, t + 0.05);
      g.gain.setValueAtTime(0.05, t + dur - 0.12);
      g.gain.linearRampToValueAtTime(0, t + dur);
      osc.connect(flt); flt.connect(g); g.connect(master);
      osc.start(t); osc.stop(t + dur + 0.05);
    }
  }
  /** 主旋律：方波 + 手动回声（更带感） */
  function leadAt(t, freq) {
    tone(freq, 0.15, 'square', 0.07, { at: t });
    tone(freq, 0.12, 'square', 0.035, { at: t + 0.22 }); // 回声
  }
  /** 吊镲：长噪声（每两小节加花） */
  function crashAt(t) {
    noise(0.6, 0.09, 4200, 'highpass', t);
  }

  /** 背景节拍调度器（lookahead：提前 0.3s 排布八分音符） */
  function scheduleBeat() {
    if (!ctx || muted || !musicOn) return;
    const bpm = musicBpm + rageBoost;
    const stepDur = 60 / bpm / 2; // 八分音符时长
    while (nextBeat < ctx.currentTime + 0.3) {
      const t = nextBeat;
      const step = beatStep;
      const bar = Math.floor(step / 8); // 小节（8 步/小节）
      const ci = bar % 4;               // 和弦进行位置
      const ib = step % 8;              // 小节内步

      // ---- 鼓组 ----
      if (ib % 4 === 0) kickAt(t);                    // 1、3 拍底鼓
      if (ib === 2 || ib === 6) snareAt(t);           // 2、4 拍军鼓
      if (ib % 2 === 1) hatAt(t, ib === 3 || ib === 7 ? 0.09 : 0.055); // 后半拍踩镲（重音交替）
      if (ib === 0 && bar % 2 === 0) crashAt(t);      // 每两小节吊镲加花

      // ---- 贝斯（每拍根音，后半拍高八度） ----
      if (ib % 4 === 0) bassAt(t, BASS_ROOT[ci], 0.2);
      else if (ib % 4 === 2) bassAt(t, BASS_ROOT[ci] * 2, 0.13);

      // ---- 和弦垫（每小节开头） ----
      if (ib === 0) chordAt(t, CHORDS[ci], stepDur * 7.6);

      // ---- 主旋律（每拍一个音，2 小节 8 音动机，高八度） ----
      if (ib % 2 === 0) {
        const motif = MOTIFS[Math.floor(bar / 2) % MOTIFS.length];
        const noteIdx = (bar % 2) * 4 + ib / 2;
        leadAt(t, LEAD_SCALE[motif[noteIdx]] * 2);
      }

      nextBeat += stepDur;
      beatStep++;
    }
  }

  /** 狂暴状态：BGM 临时提速（结束需调用 setRage(false)） */
  function setRage(on) {
    rageBoost = on ? 24 : 0;
  }

  /** 开启/关闭背景音乐（随阶段加速） */
  function startMusic() {
    if (!ctx || musicOn) return;
    musicOn = true;
    nextBeat = ctx.currentTime + 0.1;
    beatStep = 0;
    musicTimer = setInterval(scheduleBeat, 100);
  }
  function stopMusic() {
    musicOn = false;
    if (musicTimer) { clearInterval(musicTimer); musicTimer = null; }
  }
  /** 阶段提升时加快节奏 */
  function setStage(stage) {
    musicBpm = Math.min(168, 108 + (stage - 1) * 8);
  }

  /**
   * 切换 BGM 场景轨道（menu / run / boss）
   * 优先播放 bgm/ 目录下的文件；文件缺失时回退合成节拍
   */
  function playTrack(kind) {
    if (!ctx) return;
    currentTrack = kind;
    const el = kind === 'boss' ? bgmEls.boss : bgmEls.run;
    // 文件模式：文件可播放则使用文件
    if (el && el.readyState >= 2) {
      stopMusic();
      for (const k in bgmEls) {
        if (bgmEls[k] !== el && !bgmEls[k].paused) bgmEls[k].pause();
      }
      try { el.play().catch(() => {}); } catch (e) { /* 忽略 */ }
      return;
    }
    // 合成模式
    for (const k in bgmEls) { if (!bgmEls[k].paused) bgmEls[k].pause(); }
    if (kind === 'run') {
      startMusic();
    } else if (kind === 'boss') {
      // 战斗节奏：临时加快
      if (!musicOn) startMusic();
      musicBpm = Math.min(175, musicBpm + 18);
    } else {
      stopMusic();
    }
  }

  /** 天气环境音：'rain' 雨声 / 'wind' 风声 / null 无（白噪声循环） */
  function setWeatherSound(kind) {
    if (!ctx) return;
    // 雨声
    if (kind === 'rain' && !rainSrc) {
      const len = Math.floor(ctx.sampleRate * 2);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      rainSrc = ctx.createBufferSource();
      rainSrc.buffer = buf;
      rainSrc.loop = true;
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass'; f.frequency.value = 900;
      rainGain = ctx.createGain();
      rainGain.gain.value = 0;
      rainSrc.connect(f); f.connect(rainGain); rainGain.connect(master);
      rainSrc.start();
    }
    // 风声（更低的噪声 + 缓慢起伏）
    if (kind === 'wind' && !windSrc) {
      const len = Math.floor(ctx.sampleRate * 2);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      windSrc = ctx.createBufferSource();
      windSrc.buffer = buf;
      windSrc.loop = true;
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass'; f.frequency.value = 420;
      windGain = ctx.createGain();
      windGain.gain.value = 0;
      windSrc.connect(f); f.connect(windGain); windGain.connect(master);
      windSrc.start();
    }
    if (rainGain) rainGain.gain.setTargetAtTime(kind === 'rain' ? 0.05 : 0, ctx.currentTime, 0.3);
    if (windGain) windGain.gain.setTargetAtTime(kind === 'wind' ? 0.035 : 0, ctx.currentTime, 0.3);
  }

  return {
    init, setMuted, isMuted, startMusic, stopMusic, setStage,
    playTrack, setWeatherSound, setRage,
    play(name) { if (Sfx[name]) Sfx[name](); },
  };
})();
