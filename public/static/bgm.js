/* ==========================================================================
   🎵 MC 송명인 QR 레크리에이션 — Retro Arcade Instrumental BGM Engine
   Zero-dependency Web Audio API chiptune/arcade loops, matched to each game.
   · No lyrics, no external assets, no libraries.
   · Host-only (/host) — audience phones never play BGM.
   · Public API: window.QRRecBGM
   ========================================================================== */
(function () {
  "use strict";

  const AC = window.AudioContext || window.webkitAudioContext;
  const LS_ON = "qrrec_bgm_on_v1";
  const LS_VOL = "qrrec_bgm_vol_v1";
  const LOOKAHEAD = 0.14; // seconds of audio scheduled ahead
  const TICK_MS = 30;

  let ctx = null, master = null, comp = null, bus = null, noiseBuffer = null;
  let unlocked = false;
  let enabled = loadBool(LS_ON, true);
  let volume = clamp(loadNum(LS_VOL, 0.4), 0, 1);
  let provider = null;
  let tickTimer = null;
  let mood = "idle";
  let moodSig = null;
  let step = 0;
  let nextStepTime = 0;
  let cdLastNum = null;
  let lastSuspenseStage = "visible";
  const listeners = [];

  // ---------------------------------------------------------------- utilities
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function loadBool(k, d) {
    try { const v = localStorage.getItem(k); return v == null ? d : v === "1"; } catch (e) { return d; }
  }
  function loadNum(k, d) {
    try { const v = parseFloat(localStorage.getItem(k)); return isFinite(v) ? v : d; } catch (e) { return d; }
  }
  function save(k, v) { try { localStorage.setItem(k, String(v)); } catch (e) { /* ignore */ } }

  const NOTE_IDX = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const freqCache = {};
  function hz(name) {
    if (typeof name === "number") return name;
    if (freqCache[name]) return freqCache[name];
    const m = /^([A-G])([#b]?)(-?\d)$/.exec(String(name));
    if (!m) return 440;
    const semi = NOTE_IDX[m[1]] + (m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0);
    const octave = parseInt(m[3], 10);
    const midi = 12 * (octave + 1) + semi;
    const f = 440 * Math.pow(2, (midi - 69) / 12);
    freqCache[name] = f;
    return f;
  }

  function masterGainValue() {
    // 0~100% 슬라이더 → 마스터 게인. 기본 40%는 MC 마이크를 가리지 않는 적당한 음량.
    if (!enabled || volume <= 0.001) return 0.0001;
    return Math.pow(volume, 1.35) * 0.55;
  }

  function ensureContext() {
    if (ctx || !AC) return ctx;
    try {
      ctx = new AC();
      comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -16;
      comp.knee.value = 20;
      comp.ratio.value = 5;
      comp.attack.value = 0.004;
      comp.release.value = 0.22;
      master = ctx.createGain();
      master.gain.value = masterGainValue();
      master.connect(comp);
      comp.connect(ctx.destination);
      noiseBuffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 1.0), ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      try {
        ctx.onstatechange = function () { notify(); };
      } catch (e) { /* ignore */ }
    } catch (e) {
      ctx = null; master = null; comp = null; noiseBuffer = null;
    }
    return ctx;
  }

  function fadeBusOut() {
    if (!ctx || !bus) { bus = null; return; }
    const old = bus;
    bus = null;
    try {
      old.gain.cancelScheduledValues(ctx.currentTime);
      old.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.025);
    } catch (e) { /* ignore */ }
    setTimeout(function () { try { old.disconnect(); } catch (e) { /* ignore */ } }, 280);
  }

  function newBus(gainValue) {
    fadeBusOut();
    if (!ctx || !master) return null;
    bus = ctx.createGain();
    bus.gain.value = gainValue == null ? 1 : gainValue;
    bus.connect(master);
    return bus;
  }

  // ---------------------------------------------------------------- synth voices
  function tone(freq, t, dur, opts) {
    if (!ctx || !bus) return;
    opts = opts || {};
    try {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = opts.type || "square";
      osc.frequency.setValueAtTime(Math.max(20, freq), t);
      const vol = Math.max(0.0002, opts.vol == null ? 0.1 : opts.vol);
      const attack = opts.attack == null ? 0.006 : opts.attack;
      const release = opts.release == null ? 0.05 : opts.release;
      const stopAt = t + Math.max(dur, attack + 0.02);
      if (opts.glideTo) {
        try { osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.glideTo), stopAt); } catch (e) { /* ignore */ }
      }
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + attack);
      if (opts.sustain) {
        const relStart = Math.max(t + attack + 0.003, stopAt - release);
        if (relStart < stopAt - 0.002) {
          g.gain.setValueAtTime(vol, relStart);
          g.gain.exponentialRampToValueAtTime(0.0001, stopAt);
        } else {
          g.gain.exponentialRampToValueAtTime(0.0001, stopAt);
        }
      } else {
        g.gain.exponentialRampToValueAtTime(0.0001, stopAt);
      }
      let node = osc;
      if (opts.lowpass && ctx.createBiquadFilter) {
        const flt = ctx.createBiquadFilter();
        flt.type = "lowpass";
        flt.frequency.setValueAtTime(opts.lowpass, t);
        node.connect(flt);
        node = flt;
      }
      node.connect(g);
      g.connect(bus);
      osc.start(t);
      osc.stop(stopAt + 0.06);
    } catch (e) { /* audio failure is non-fatal */ }
  }

  function noise(t, dur, opts) {
    if (!ctx || !bus || !noiseBuffer) return;
    opts = opts || {};
    try {
      const src = ctx.createBufferSource();
      src.buffer = noiseBuffer;
      src.loop = true;
      const flt = ctx.createBiquadFilter();
      flt.type = opts.type || "highpass";
      flt.frequency.setValueAtTime(Math.max(30, opts.freq || 6000), t);
      if (opts.freqTo) {
        try { flt.frequency.exponentialRampToValueAtTime(Math.max(30, opts.freqTo), t + dur); } catch (e) { /* ignore */ }
      }
      const g = ctx.createGain();
      const vol = Math.max(0.0002, opts.vol == null ? 0.06 : opts.vol);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(dur, 0.02));
      src.connect(flt);
      flt.connect(g);
      g.connect(bus);
      src.start(t, Math.random() * 0.4);
      src.stop(t + dur + 0.06);
    } catch (e) { /* ignore */ }
  }

  function kick(t, vol) { tone(150, t, 0.16, { type: "sine", vol: vol || 0.32, glideTo: 45, attack: 0.002 }); }
  function snare(t, vol) { noise(t, 0.11, { type: "bandpass", freq: 1800, vol: vol || 0.11 }); }
  function hat(t, vol) { noise(t, 0.035, { type: "highpass", freq: 7600, vol: vol || 0.038 }); }
  function openHat(t, vol) { noise(t, 0.14, { type: "highpass", freq: 5600, vol: vol || 0.05 }); }
  function tom(t, vol) { tone(140, t, 0.12, { type: "sine", vol: vol || 0.2, glideTo: 68 }); }

  // ---------------------------------------------------------------- tracks
  function playVoices(v, t, dur, voice) {
    voice = voice || {};
    const notes = Array.isArray(v) ? v : [v];
    notes.forEach(function (name, i) {
      tone(hz(name), t, dur, {
        type: voice.type || "square",
        vol: (voice.vol == null ? 0.09 : voice.vol) * (i === 0 ? 1 : 0.72),
        lowpass: voice.lowpass,
        sustain: voice.sustain,
        glideTo: voice.glideTo,
      });
    });
  }

  function genericPlay(tr, n, t) {
    if (tr.melody) {
      const m = tr.melody[n];
      if (m != null) playVoices(m, t, tr.stepDur * (tr.melLen || 0.86), tr.melVoice);
    }
    if (tr.bass) {
      const b = tr.bass[n];
      if (b != null) playVoices(b, t, tr.stepDur * (tr.bassLen || 0.9), tr.bassVoice);
    }
    if (tr.drums) {
      const d = tr.drums;
      if (d.kick && d.kick.indexOf(n) >= 0) kick(t, d.kickVol);
      if (d.snare && d.snare.indexOf(n) >= 0) snare(t, d.snareVol);
      if (d.hat && d.hat.indexOf(n) >= 0) hat(t, d.hatVol);
      if (d.ohat && d.ohat.indexOf(n) >= 0) openHat(t, d.hatVol);
      if (d.tom && d.tom.indexOf(n) >= 0) tom(t, d.tomVol);
    }
  }

  // 16th-note grids · 32-step = 2 bars. `null` = rest.
  const TRACKS = {
    // ⚡🏃🏎️❄️🎈 — fast high-energy arcade sprint (A minor, 172 BPM)
    sprint: {
      busGain: 0.95, stepDur: 60 / 172 / 4, loopLen: 32,
      melody: [
        "A4", null, "E5", "A5", "E5", null, "C5", "E5", "B5", null, "G5", "E5", "D5", null, "E5", "G5",
        "A4", null, "E5", "A5", "C6", null, "B5", "A5", "G5", "E5", "D5", "B4", "E5", null, "A5", null,
      ],
      melVoice: { type: "square", vol: 0.07, lowpass: 4600, sustain: true }, melLen: 0.82,
      bass: [
        "A2", null, "A2", "A3", "A2", null, "A2", "A3", "F2", null, "F2", "F3", "F2", null, "F2", "F3",
        "C3", null, "C3", "C4", "C3", null, "C3", "C4", "G2", null, "G2", "G3", "G2", "B2", "D3", "E3",
      ],
      bassVoice: { type: "sawtooth", vol: 0.1, lowpass: 520, sustain: true }, bassLen: 0.86,
      drums: { kick: [0, 4, 8, 12, 16, 20, 24, 28], snare: [4, 12, 20, 28], hat: [0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30], kickVol: 0.3, snareVol: 0.11, hatVol: 0.036, tomVol: 0.2 },
    },
    // ⭕🔤🎨 — playful quiz-show loop, lighter so MC voice cuts through (C major, 126 BPM)
    quiz: {
      busGain: 0.58, stepDur: 60 / 126 / 4, loopLen: 32,
      melody: [
        "E5", null, "G5", "C6", null, "G5", "E5", "G5", "A5", null, "G5", "E5", "C5", null, "D5", "E5",
        "F5", null, "A5", "C6", null, "A5", "F5", "A5", "G5", null, "D6", "B5", "G5", null, "B5", "D6",
      ],
      melVoice: { type: "triangle", vol: 0.11, lowpass: 3200, sustain: true }, melLen: 0.78,
      bass: [
        "C3", null, "G3", null, "C3", null, "G3", null, "A2", null, "E3", null, "A2", null, "E3", null,
        "F2", null, "C3", null, "F2", null, "C3", null, "G2", null, "D3", null, "G2", null, "D3", "B2",
      ],
      bassVoice: { type: "triangle", vol: 0.16, lowpass: 900, sustain: true }, bassLen: 0.85,
      drums: { kick: [0, 16], snare: [8, 24], hat: [2, 6, 10, 14, 18, 22, 26, 30], kickVol: 0.18, snareVol: 0.05, hatVol: 0.022 },
    },
    // 🎳 — fun retro arcade groove (F major, 116 BPM)
    bowling: {
      busGain: 0.85, stepDur: 60 / 116 / 4, loopLen: 32,
      melody: [
        "F4", null, "A4", "C5", null, "A4", null, "C5", "D5", null, "C5", "A4", null, "G4", null, "A4",
        "C5", null, "D5", "F5", null, "D5", null, "C5", "A4", null, "G4", "A4", "C4", null, "F4", null,
      ],
      melVoice: { type: "square", vol: 0.075, lowpass: 3600, sustain: true }, melLen: 0.8,
      bass: [
        "F2", null, "C3", null, "F2", null, "A2", null, "Bb2", null, "F2", null, "Bb2", null, "D3", null,
        "C3", null, "G2", null, "C3", null, "E3", null, "F2", null, "C3", null, "F2", "A2", "C3", "E3",
      ],
      bassVoice: { type: "triangle", vol: 0.16, lowpass: 800, sustain: true }, bassLen: 0.86,
      drums: { kick: [0, 6, 8, 16, 22, 24], snare: [4, 12, 20, 28], hat: [0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30], kickVol: 0.24, snareVol: 0.08, hatVol: 0.03, tom: [29, 30, 31], tomVol: 0.15 },
    },
    // 🎲 — exciting roulette / lotto show groove (A minor, 140 BPM)
    lucky: {
      busGain: 0.9, stepDur: 60 / 140 / 4, loopLen: 32,
      melody: [
        "A5", "C6", "E6", "C6", "A5", "C6", "E6", "A6", "G5", "B5", "D6", "B5", "G5", "B5", "D6", "G6",
        "F5", "A5", "C6", "A5", "F5", "A5", "C6", "F6", "E5", "G5", "B5", "G5", "E5", "G5", "B5", "D6",
      ],
      melVoice: { type: "sawtooth", vol: 0.06, lowpass: 4200, sustain: true }, melLen: 0.8,
      bass: [
        "A2", null, "A2", "E3", "A2", null, "A2", "E3", "G2", null, "G2", "D3", "G2", null, "G2", "D3",
        "F2", null, "F2", "C3", "F2", null, "F2", "C3", "E2", null, "E2", "B2", "E2", null, "G#2", "B2",
      ],
      bassVoice: { type: "sawtooth", vol: 0.1, lowpass: 560, sustain: true }, bassLen: 0.86,
      drums: { kick: [0, 4, 8, 12, 16, 20, 24, 28], snare: [4, 12, 20, 28], hat: [0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30], kickVol: 0.28, snareVol: 0.1, hatVol: 0.032, tom: [28, 29, 30, 31], tomVol: 0.16 },
    },
    // ⏱️ 눈감고 10초 — subtle ticking suspense pulse (stage-aware: visible ticks → hidden heartbeat)
    suspense: {
      busGain: 1.0, stepDur: 0.25, loopLen: 8,
      custom: function (n, t) {
        if (lastSuspenseStage === "visible") {
          tone(880, t, 0.035, { type: "square", vol: n % 4 === 0 ? 0.07 : 0.042, lowpass: 2400 });
          if (n % 4 === 0) tone(hz("A3"), t, 0.2, { type: "triangle", vol: 0.055 });
        } else {
          if (n % 4 === 0 || n % 4 === 1) {
            const first = n % 4 === 0;
            tone(first ? 74 : 62, t, first ? 0.16 : 0.12, { type: "sine", vol: first ? 0.24 : 0.15, glideTo: 42 });
          }
          if (n % 4 === 2) noise(t, 0.025, { type: "highpass", freq: 5200, vol: 0.02 });
        }
      },
    },
  };

  // ---------------------------------------------------------------- one-shot cues
  function playLaunchFanfare(t0) {
    if (!ctx || !bus) return;
    const t = t0 == null ? ctx.currentTime + 0.02 : t0;
    try {
      [["C5", 0], ["E5", 0.07], ["G5", 0.14], ["C6", 0.21], ["E6", 0.28]].forEach(function (p) {
        tone(hz(p[0]), t + p[1], 0.2, { type: "square", vol: 0.095, lowpass: 5200 });
        tone(hz(p[0]) / 2, t + p[1], 0.2, { type: "triangle", vol: 0.12 });
      });
      tone(hz("C3"), t, 0.55, { type: "sawtooth", vol: 0.13, lowpass: 900, glideTo: hz("C4") });
      noise(t, 0.55, { type: "bandpass", freq: 800, freqTo: 4200, vol: 0.055 });
    } catch (e) { /* ignore */ }
  }

  function playMicIntro(t0) {
    if (!ctx || !bus) return;
    const t = t0 == null ? ctx.currentTime + 0.02 : t0;
    try {
      [["E5", 0], ["G5", 0.09], ["B5", 0.18], ["E6", 0.27]].forEach(function (p) {
        tone(hz(p[0]), t + p[1], 0.16, { type: "square", vol: 0.09, lowpass: 5000 });
      });
      tone(hz("E2"), t, 0.7, { type: "sawtooth", vol: 0.15, lowpass: 500, glideTo: hz("E3") });
      noise(t, 0.4, { type: "bandpass", freq: 600, freqTo: 3200, vol: 0.065 });
      tone(hz("B5"), t + 0.42, 0.26, { type: "triangle", vol: 0.1, sustain: true });
    } catch (e) { /* ignore */ }
  }

  function playVictoryFanfare(t0) {
    if (!ctx || !bus) return;
    const t = t0 == null ? ctx.currentTime + 0.03 : t0;
    try {
      [["C5", 0], ["E5", 0.12], ["G5", 0.24], ["C6", 0.36], ["E6", 0.48], ["G6", 0.6]].forEach(function (p) {
        tone(hz(p[0]), t + p[1], 0.22, { type: "triangle", vol: 0.15, sustain: true });
        tone(hz(p[0]) / 2, t + p[1], 0.2, { type: "square", vol: 0.045, lowpass: 1800 });
      });
      ["C4", "E4", "G4", "C5"].forEach(function (n) {
        tone(hz(n), t + 0.62, 1.25, { type: "triangle", vol: 0.08, sustain: true, attack: 0.02, release: 0.5 });
      });
      tone(hz("C3"), t + 0.62, 1.3, { type: "sine", vol: 0.15, attack: 0.015, release: 0.5 });
      noise(t + 0.6, 0.5, { type: "bandpass", freq: 3500, vol: 0.038 });
      // soft idle fade-out pad
      ["C4", "G4", "E5"].forEach(function (n) {
        tone(hz(n), t + 1.9, 2.6, { type: "sine", vol: 0.028, attack: 0.5, release: 1.6 });
      });
    } catch (e) { /* ignore */ }
  }

  // ---------------------------------------------------------------- mood routing
  function startSig(st) {
    return (st.round && st.round.startedAt) || 0;
  }

  function desiredMood(st) {
    if (!st || !st.game) return { mood: "idle", sig: "" };
    const phase = st.phase;
    if (phase === "countdown") {
      return { mood: "countdown", sig: "cd|" + st.game + "|" + (st.countdownEndsAt || 0) };
    }
    if (phase === "playing") {
      const key = st.game;
      const ss = startSig(st);
      if (key === "decibel" || key === "dog") return { mood: "mic", sig: "mic|" + key + "|" + ss };
      if (key === "reaction") {
        const hideAt = (st.round && st.round.hideAt) || (ss + 3000);
        return { mood: "suspense", sig: "susp|" + ss, stage: st.now < hideAt ? "visible" : "hidden" };
      }
      if (key === "lucky") return { mood: "lucky", sig: "lucky|" + ss };
      if (key === "ox" || key === "chosung" || key === "stroop" || key === "minority") return { mood: "quiz", sig: "quiz|" + key + "|" + ss };
      if (key === "bowling") return { mood: "bowling", sig: "bowl|" + ss };
      // clicker, race, kart, snowball, balloon, shake
      return { mood: "sprint", sig: "sprint|" + key + "|" + ss };
    }
    if (phase === "ended") return { mood: "ended", sig: "ended|" + st.game + "|" + startSig(st) };
    return { mood: "idle", sig: "" };
  }

  function enterMood(want, prevMood) {
    mood = want.mood;
    moodSig = want.sig || null;
    step = 0;
    cdLastNum = null;
    if (want.mood === "idle" || want.mood === "countdown") {
      fadeBusOut();
      return;
    }
    if (want.mood === "ended") {
      newBus(1.0);
      playVictoryFanfare();
      return;
    }
    if (want.mood === "mic") {
      newBus(1.0);
      playMicIntro();
      return;
    }
    const tr = TRACKS[want.mood];
    if (!tr) { fadeBusOut(); return; }
    newBus(tr.busGain == null ? 1 : tr.busGain);
    nextStepTime = ctx.currentTime + 0.03;
    if (want.mood === "suspense") lastSuspenseStage = want.stage || "visible";
    if (want.mood === "lucky") noise(ctx.currentTime + 0.03, 0.9, { type: "bandpass", freq: 700, freqTo: 1800, vol: 0.055 });
    if (prevMood === "countdown") playLaunchFanfare(ctx.currentTime + 0.02);
  }

  function scheduleAhead() {
    const tr = TRACKS[mood];
    if (!tr || !ctx || !bus) return;
    const now = ctx.currentTime;
    if (nextStepTime < now - 0.06) nextStepTime = now + 0.02;
    let guard = 0;
    while (nextStepTime < now + LOOKAHEAD && guard < 16) {
      const t = nextStepTime;
      const n = step % tr.loopLen;
      try {
        if (tr.custom) tr.custom(n, t);
        else genericPlay(tr, n, t);
      } catch (e) { /* ignore single step errors */ }
      step += 1;
      nextStepTime += tr.stepDur;
      guard += 1;
    }
  }

  function tick() {
    if (!ctx) return;
    const st = readState();
    const want = desiredMood(st);
    const running = unlocked && ctx.state === "running" && enabled;

    if (want.mood !== mood || want.sig !== moodSig) {
      const prev = mood;
      enterMood(want, prev);
    }
    if (!running) return;

    if (mood === "countdown" && st) {
      const endsAt = st.countdownEndsAt || 0;
      if (endsAt) {
        const rem = endsAt - st.now;
        const num = Math.max(1, Math.ceil(rem / 1000));
        if (num !== cdLastNum && rem > 0) {
          cdLastNum = num;
          const t = ctx.currentTime + 0.02;
          const f = num === 3 ? 392 : (num === 2 ? 523.25 : 659.25); // G4 → C5 → E5
          tone(f, t, 0.16, { type: "triangle", vol: 0.16 });
          tone(f / 2, t, 0.18, { type: "sawtooth", vol: 0.08, lowpass: 700 });
          noise(t, 0.3 + (3 - Math.min(3, num)) * 0.25, { type: "bandpass", freq: 400 + (3 - Math.min(3, num)) * 500, freqTo: 2400 + (3 - Math.min(3, num)) * 700, vol: 0.03 });
        }
      }
      return;
    }

    if (mood === "suspense" && want.stage && want.stage !== lastSuspenseStage) {
      lastSuspenseStage = want.stage;
      step = 0;
      nextStepTime = ctx.currentTime + 0.02;
    }

    if (TRACKS[mood]) scheduleAhead();
  }

  function readState() {
    if (!provider) return null;
    try { return provider(); } catch (e) { return null; }
  }

  // ---------------------------------------------------------------- public API
  function unlock() {
    ensureContext();
    if (!ctx) return false;
    unlocked = true;
    try {
      if (ctx.state === "suspended") {
        const p = ctx.resume();
        if (p && p.catch) p.catch(function () { /* ignore autoplay refusal */ });
      }
    } catch (e) { /* ignore */ }
    if (!tickTimer) {
      tickTimer = setInterval(tick, TICK_MS);
      tick();
    }
    notify();
    return true;
  }

  function setEnabled(v) {
    enabled = !!v;
    save(LS_ON, enabled ? "1" : "0");
    if (ctx && master) {
      try { master.gain.setTargetAtTime(masterGainValue(), ctx.currentTime, 0.03); } catch (e) { /* ignore */ }
    }
    notify();
    return enabled;
  }

  function setVolume(v) {
    volume = clamp(Number(v) || 0, 0, 1);
    save(LS_VOL, volume.toFixed(2));
    if (ctx && master) {
      try { master.gain.setTargetAtTime(masterGainValue(), ctx.currentTime, 0.03); } catch (e) { /* ignore */ }
    }
    notify();
    return volume;
  }

  function accent(kind) {
    if (!ctx || ctx.state !== "running" || !enabled || !unlocked || !bus) return;
    const t = ctx.currentTime + 0.01;
    try {
      if (kind === "gold") {
        ["C6", "E6", "G6", "C7"].forEach(function (n, i) { tone(hz(n), t + i * 0.045, 0.2, { type: "triangle", vol: 0.11 }); });
      } else if (kind === "roll") {
        noise(t, 0.5, { type: "bandpass", freq: 900, freqTo: 1800, vol: 0.065 });
      } else if (kind === "pop") {
        noise(t, 0.2, { type: "lowpass", freq: 2400, vol: 0.11 });
        tone(160, t, 0.16, { type: "sine", vol: 0.16, glideTo: 55 });
      } else if (kind === "hit") {
        noise(t, 0.08, { type: "bandpass", freq: 1800, vol: 0.07 });
      }
    } catch (e) { /* ignore */ }
  }

  function stop() {
    fadeBusOut();
    mood = "idle";
    moodSig = null;
    step = 0;
  }

  function onChange(fn) { if (typeof fn === "function") listeners.push(fn); }
  function notify() {
    listeners.forEach(function (fn) { try { fn(getState()); } catch (e) { /* ignore */ } });
  }

  function getState() {
    return {
      supported: !!AC,
      enabled: enabled,
      volume: volume,
      unlocked: unlocked,
      running: !!(ctx && ctx.state === "running"),
      ctxState: ctx ? ctx.state : "none",
      mood: mood,
      moodSig: moodSig,
    };
  }

  function isUnlocked() { return !!(unlocked && ctx && ctx.state === "running"); }
  function isEnabled() { return enabled; }
  function getVolume() { return volume; }
  function setStateProvider(fn) { provider = typeof fn === "function" ? fn : null; }

  window.QRRecBGM = {
    unlock: unlock,
    setEnabled: setEnabled,
    isEnabled: isEnabled,
    setVolume: setVolume,
    getVolume: getVolume,
    isUnlocked: isUnlocked,
    isRunning: function () { return !!(ctx && ctx.state === "running"); },
    setStateProvider: setStateProvider,
    accent: accent,
    stop: stop,
    onChange: onChange,
    getState: getState,
  };
})();
