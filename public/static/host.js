/* ==========================================================================
   🎮 MC 송명인 QR 레크리에이션 — Stage Host Console
   ========================================================================== */
(function () {
  "use strict";
  const Q = window.QRRec;
  const { GAMES, GAME_MAP, escapeHtml, teamName, qrUrl, joinUrl, formatSec, formatClock, toast } = Q;
  const clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };

  const rt = new Q.RT();
  let state = null;
  let serverOffset = 0;
  let prevPhase = null;
  let prevGame = null;
  let lastConfigKey = "__none__";
  let lastRoundSig = "";
  let draftEditedSinceRound = false;
  let lastStageBoardSig = "";
  let lastRoundControlsHtml = "";
  let lastLuckySig = "";
  let lastLuckyWinners = 0;
  let boardMessages = [];
  let lastClearSeq = 0;
  let danmakuCount = 0;
  let lottoRaf = 0;
  let lottoCanvasState = null;
  let stageHtmlCache = "";
  // 🥤 폰 흔들기 무대 — TOP 5 달리기 트랙. 점수 브로드캐스트마다 무대 전체를 다시 그리지 않고
  //   주자 DOM 을 유지한 채 위치·점수만 패치해 CSS 달리기 모션과 추월 transition 이 끊기지 않게 한다.
  const shakeStage = { sig: "", lanes: [null, null, null, null, null], prev: {} };

  // Countdown & local ticker state
  let lastCdNum = null;
  let lastCdGame = null;
  let startFlashUntil = 0;
  let reactionRenderedFor = null;

  // Local drafts for game config (persisted so the MC's inputs survive reload)
  const DRAFT_KEY = "qrrec_host_draft_v1";
  const CLICKER_DIFFS = ["하", "중", "상"];
  function clickerDiffInfo(diff) {
    if (diff === "하") return { name: "하", label: "하 · 고정 버튼", desc: "화면 가득한 고정 버튼을 한 손가락으로 연타! 기본 클래식 모드." };
    if (diff === "상") return { name: "상", label: "상 · 작은 타깃 + 💣 폭탄", desc: "작은 타깃이 자주 이동! 💣 폭탄을 누르면 터치 −2 · 0.9초 정지!" };
    return { name: "중", label: "중 · 이동 타깃", desc: "타깃이 4번 터치할 때마다 무작위로 이동! 빠를수록 타깃이 조금씩 작아져요." };
  }
  const STROOP_DIFFS = ["하", "중", "상"];
  function stroopDiffInfo(diff) {
    if (diff === "하") return { name: "하", chip: "하 · 4색 6문제", label: "하 · 4색 6문제 (30초)", desc: "빨강·파랑·초록·노랑 4색! 절반은 글자와 색이 같고, 6문제 · 30초 · 오답당 +0.5초 — 어린이·가족 추천!" };
    if (diff === "상") return { name: "상", chip: "상 · 8색 10문제", label: "상 · 8색 10문제 (22초)", desc: "8색(하늘·분홍 추가) + 매 문제 버튼 위치가 섞여요! 10문제 · 22초 · 오답당 +2초." };
    return { name: "중", chip: "중 · 6색 8문제", label: "중 · 6색 8문제 (25초)", desc: "기본 난이도! 6색 모두 글자와 색이 다른 스트룹 함정 · 8문제 · 25초 · 오답당 +1초." };
  }
  const SHAKE_DIFFS = ["하", "중", "상"];
  function shakeDiffInfo(diff) {
    if (diff === "하") return { name: "하", chip: "하 · 자유 흔들기", label: "하 · 자유 흔들기 (언제든 +1)", desc: "타이머 동안 언제 흔들어도 +1! 처음 하는 분·어린이에게 추천." };
    if (diff === "상") return { name: "상", chip: "상 · 스피드 타이밍", label: "상 · 스피드 타이밍 (GO +1 · 피버 +2 · 멈춰 −2)", desc: "빠른 박자로 🟢 지금 흔들어! +1 · ⚡ 피버 +2 · 🔴 멈춰!에서 흔들면 −2(0 미만 없음)! 무대 박자를 보고 정확하게!" };
    return { name: "중", chip: "중 · 타이밍 흔들기", label: "중 · 타이밍 흔들기 (GO +1 · HOLD 0)", desc: "🟢 지금 흔들어!일 때만 +1, 🟡 잠깐 멈춰!일 때는 0! 무대와 폰 화면의 같은 박자를 보고 흔드세요." };
  }
  let draft = {
    clicker: { duration: 10, clickerDifficulty: "중" },
    stroop: { stroopDifficulty: "중" },
    ox: { question: "", answer: "O", explain: "", category: "", level: "전체", deck: [], deckIndex: 0, duration: 10 },
    chosung: { chosung: "", hint: "", answer: "", category: "", level: "전체", deck: [], deckIndex: 0, duration: 15 },
    balloon: { duration: 30 },
    decibel: { duration: 15 },
    minority: { category: "all", total: 7, duration: 10, deck: [], deckIndex: 0, question: "", a: "", b: "" },
    shake: { duration: 15, shakeDifficulty: "중" },
  };
  try {
    const saved = JSON.parse(localStorage.getItem(DRAFT_KEY) || "null");
    if (saved && typeof saved === "object") {
      Object.keys(draft).forEach(function (k) {
        if (saved[k] && typeof saved[k] === "object") draft[k] = Object.assign(draft[k], saved[k]);
      });
    }
  } catch (e) { /* ignore */ }
  if (CLICKER_DIFFS.indexOf(draft.clicker.clickerDifficulty) < 0) draft.clicker.clickerDifficulty = "중";
  if (STROOP_DIFFS.indexOf(draft.stroop.stroopDifficulty) < 0) draft.stroop.stroopDifficulty = "중";
  if (SHAKE_DIFFS.indexOf(draft.shake.shakeDifficulty) < 0) draft.shake.shakeDifficulty = "중";
  if (!draft.minority || typeof draft.minority !== "object") draft.minority = { category: "all", total: 7, duration: 10, deck: [], deckIndex: 0, question: "", a: "", b: "" };
  function saveDraft() { try { localStorage.setItem(DRAFT_KEY, JSON.stringify(draft)); } catch (e) {} }

  // AudioContext (created lazily on user gesture)
  const BGM = window.QRRecBGM || null;
  let audioCtx = null;
  function ensureAudio() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    if (!audioCtx) {
      try { audioCtx = new AC(); } catch (e) { return null; }
    }
    if (audioCtx.state === "suspended") audioCtx.resume().catch(function () {});
    return audioCtx;
  }
  document.addEventListener("pointerdown", function () { ensureAudio(); if (BGM) BGM.unlock(); }, { passive: true });

  function soundOn() { return !state || !state.ui || state.ui.soundOn !== false; }

  function updateBgmHint() {
    if (!els || !els.bgmUnlockHint || !BGM) return;
    const show = !!BGM.isEnabled() && !BGM.isUnlocked();
    els.bgmUnlockHint.style.display = show ? "inline-flex" : "none";
  }

  function sfxTone(ctx, freq, start, dur, type, vol, endFreq) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type || "sine";
    osc.frequency.setValueAtTime(freq, ctx.currentTime + start);
    if (endFreq) osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), ctx.currentTime + start + dur);
    gain.gain.setValueAtTime(0.0001, ctx.currentTime + start);
    gain.gain.exponentialRampToValueAtTime(vol || 0.16, ctx.currentTime + start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + start + dur);
    osc.connect(gain).connect(ctx.destination);
    osc.start(ctx.currentTime + start);
    osc.stop(ctx.currentTime + start + dur + 0.03);
  }

  function sfxNoise(ctx, start, dur, vol, filterFreq) {
    const sr = ctx.sampleRate;
    const len = Math.max(1, Math.floor(sr * dur));
    const buf = ctx.createBuffer(1, len, sr);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const gain = ctx.createGain();
    gain.gain.value = vol || 0.18;
    if (filterFreq) {
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = filterFreq;
      src.connect(filter).connect(gain).connect(ctx.destination);
    } else {
      src.connect(gain).connect(ctx.destination);
    }
    src.start(ctx.currentTime + start);
  }

  function playSfx(kind, arg) {
    if (!soundOn()) return;
    const ctx = ensureAudio();
    if (!ctx) return;
    try {
      if (kind === "cd3") sfxTone(ctx, 523.25, 0, 0.16, "sine", 0.22);
      else if (kind === "cd2") sfxTone(ctx, 659.25, 0, 0.16, "sine", 0.22);
      else if (kind === "cd1") sfxTone(ctx, 783.99, 0, 0.16, "sine", 0.22);
      else if (kind === "go") {
        sfxTone(ctx, 1046.5, 0, 0.42, "triangle", 0.24);
        sfxTone(ctx, 1318.5, 0.04, 0.42, "triangle", 0.16);
      } else if (kind === "start") {
        sfxTone(ctx, 360, 0, 0.25, "sine", 0.14, 820);
      } else if (kind === "win") {
        [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach(function (f, i) {
          sfxTone(ctx, f, i * 0.085, 0.34, "triangle", 0.14);
        });
      } else if (kind === "buzz") {
        sfxTone(ctx, 190, 0, 0.44, "sawtooth", 0.14, 130);
      } else if (kind === "pop") {
        sfxNoise(ctx, 0, 0.26, 0.32, 2200);
        sfxTone(ctx, 150, 0, 0.22, "sine", 0.26, 48);
      } else if (kind === "gold") {
        [880, 1174.7, 1568, 2093].forEach(function (f, i) { sfxTone(ctx, f, i * 0.05, 0.24, "sine", 0.12); });
      } else if (kind === "hit") {
        sfxNoise(ctx, 0, 0.12, 0.16, 1600);
      } else if (kind === "bark") {
        [0, 0.24].forEach(function (t) {
          sfxTone(ctx, 520, t, 0.18, "sawtooth", 0.12, 190);
        });
      } else if (kind === "roll") {
        sfxNoise(ctx, 0, 0.55, 0.14, 700);
      } else if (kind === "gutter") {
        sfxTone(ctx, 140, 0, 0.25, "sine", 0.16, 70);
      } else if (kind === "tick") {
        sfxTone(ctx, 880, 0, 0.05, "square", 0.045);
      }
    } catch (e) { /* audio failure is non-fatal */ }
  }

  // ------------------------------------------------------------------ DOM refs
  const $ = function (id) { return document.getElementById(id); };
  const els = {
    brandInput: $("brandInput"), liveCount: $("liveCount"), totalCount: $("totalCount"),
    headerClock: $("headerClock"), modeIndividual: $("modeIndividual"), modeTeam: $("modeTeam"),
    btnRemote: $("btnRemote"), btnDemo: $("btnDemo"), btnQr: $("btnQr"), btnBoard: $("btnBoard"), btnDanmaku: $("btnDanmaku"),
    btnClearDanmaku: $("btnClearDanmaku"), btnSound: $("btnSound"), btnBgm: $("btnBgm"), bgmVolume: $("bgmVolume"), bgmUnlockHint: $("bgmUnlockHint"), btnStageOnly: $("btnStageOnly"),
    btnFullscreen: $("btnFullscreen"), btnStageExit: $("btnStageExit"),
    hostStage: $("hostStage"), danmakuLayer: $("danmakuLayer"), freeBoardLayer: $("freeBoardLayer"),
    countdownOverlay: $("countdownOverlay"),
    gamesGrid: $("gamesGrid"),
    configPanel: $("configPanel"), winnerCountSeg: $("winnerCountSeg"), winnerConfigBox: $("winnerConfigBox"), winnerConfigHint: $("winnerConfigHint"),
    excludeWinnersToggle: $("excludeWinnersToggle"), liveRoundControls: $("liveRoundControls"),
    btnStart: $("btnStart"), btnForceNext: $("btnForceNext"), btnDeselect: $("btnDeselect"), btnResetWinners: $("btnResetWinners"),
    btnResetAll: $("btnResetAll"),
    progressMeta: $("progressMeta"), roundInfoNote: $("roundInfoNote"), sidebar: $("sidebar"),
    btnGameSelect: $("btnGameSelect"), btnSettings: $("btnSettings"), btnSettingsClose: $("btnSettingsClose"), settingsBackdrop: $("settingsBackdrop"),
    gameSelectModal: $("gameSelectModal"), hcbGameIcon: $("hcbGameIcon"), hcbGameName: $("hcbGameName"), hcbPhase: $("hcbPhase"),
    miniQr: $("miniQr"), footerJoinUrl: $("footerJoinUrl"), btnCopyJoin: $("btnCopyJoin"),
    participantChips: $("participantChips"),
    qrModal: $("qrModal"), qrModalImg: $("qrModalImg"), qrModalTitle: $("qrModalTitle"), qrModalUrl: $("qrModalUrl"), btnQrCopy: $("btnQrCopy"),
    remoteModal: $("remoteModal"), remoteModalImg: $("remoteModalImg"), remoteModalUrl: $("remoteModalUrl"),
    remotePinBadge: $("remotePinBadge"), btnRemoteCopy: $("btnRemoteCopy"), btnRemoteOpen: $("btnRemoteOpen"),
  };

  // ------------------------------------------------------------------ settings drawer · game select modal
  function openSettings() { document.body.classList.add("settings-open"); }
  function closeSettings() { document.body.classList.remove("settings-open"); }
  function toggleSettings() { document.body.classList.toggle("settings-open"); }
  function openGameSelectModal() {
    if (els.gameSelectModal) els.gameSelectModal.classList.remove("hidden");
    renderGamesActive();
  }
  function closeGameSelectModal() {
    if (els.gameSelectModal) els.gameSelectModal.classList.add("hidden");
  }

  // ------------------------------------------------------------------ init static UI
  function initStatic() {
    els.gamesGrid.innerHTML = GAMES.map(function (g) {
      return `<button type="button" class="game-card${g.key === "decibel" || g.key === "balloon" ? " special" : ""}" data-game="${g.key}">
        <span class="gc-ico">${g.icon}</span>
        <span class="gc-body">
          <span class="gc-name">${escapeHtml(g.name)}<span class="gc-tag">${escapeHtml(g.tag)}</span></span>
          <span class="gc-desc">${escapeHtml(g.desc)}</span>
        </span>
      </button>`;
    }).join("");
    els.gamesGrid.addEventListener("click", function (ev) {
      const btn = ev.target.closest(".game-card");
      if (!btn) return;
      const key = btn.dataset.game;
      if (state && (state.phase === "playing" || state.phase === "countdown") && state.activeGame && state.activeGame !== key) {
        if (!window.confirm("진행 중인 게임을 멈추고 다른 게임으로 선택할까요?")) return;
      }
      rt.rpc("game:select", { game: key }).then(function (res) {
        if (!res.ok) { toast(res.message || "게임을 선택하지 못했어요.", "err"); return; }
        closeGameSelectModal();
        openSettings();
      }).catch(function (e) { toast(e.message, "err"); });
    });

    if (els.btnGameSelect) els.btnGameSelect.addEventListener("click", openGameSelectModal);
    if (els.btnSettings) els.btnSettings.addEventListener("click", toggleSettings);
    if (els.btnSettingsClose) els.btnSettingsClose.addEventListener("click", closeSettings);
    if (els.settingsBackdrop) els.settingsBackdrop.addEventListener("click", closeSettings);
    if (els.gameSelectModal) els.gameSelectModal.addEventListener("click", function (ev) { if (ev.target === els.gameSelectModal) closeGameSelectModal(); });
    document.addEventListener("keydown", function (ev) {
      if (ev.key === "Escape") { closeGameSelectModal(); closeSettings(); }
    });

    els.modeIndividual.addEventListener("click", function () { setMode("individual"); });
    els.modeTeam.addEventListener("click", function () { setMode("team"); });

    els.btnStart.addEventListener("click", function () {
      if (requestNextQuestion()) return;   // 수동 모드(자동 OFF)에서는 ▶ 다음 문제로 덱을 이어서 출제
      startSelected();
    });
    if (els.btnForceNext) els.btnForceNext.addEventListener("click", function () { forceNextQuestion(); });
    els.btnDeselect.addEventListener("click", function () {
      rt.rpc("game:select", { game: null }).then(function (res) {
        if (!res.ok) toast(res.message || "해제하지 못했어요.", "err");
      }).catch(function (e) { toast(e.message, "err"); });
    });
    els.btnResetWinners.addEventListener("click", function () {
      rt.rpc("game:winners:reset").then(function (res) {
        toast(res.message || (res.ok ? "당첨자 목록을 초기화했어요." : "초기화 실패"), res.ok ? "ok" : "err");
      }).catch(function (e) { toast(e.message, "err"); });
    });
    els.btnResetAll.addEventListener("click", function () {
      if (!window.confirm("당첨자 목록을 모두 초기화할까요?")) return;
      rt.rpc("game:winners:reset").then(function (res) {
        toast(res.message || (res.ok ? "당첨자 목록을 모두 초기화했어요." : "초기화 실패"), res.ok ? "ok" : "err");
      }).catch(function (e) { toast(e.message, "err"); });
    });

    els.winnerCountSeg.addEventListener("click", function (ev) {
      const b = ev.target.closest("button[data-wc]");
      if (!b) return;
      rt.rpc("room:config", { winnerCount: Number(b.dataset.wc) }).catch(function (e) { toast(e.message, "err"); });
    });
    els.excludeWinnersToggle.addEventListener("change", function () {
      rt.rpc("room:config", { excludeWinners: els.excludeWinnersToggle.checked }).catch(function (e) { toast(e.message, "err"); });
    });

    els.liveRoundControls.addEventListener("click", function (ev) {
      const b = ev.target.closest("button[data-control]");
      if (!b) return;
      rt.rpc("game:control", { action: b.dataset.control }).then(function (res) {
        if (!res.ok) toast(res.message || "실행하지 못했어요.", "err");
        else toast(res.message || "완료했어요.", "ok", 1500);
      }).catch(function (e) { toast(e.message, "err"); });
    });

    // Header actions — all display flags live on the server so /remote stays in sync.
    els.btnQr.addEventListener("click", function () {
      rt.rpc("stage:ui", { qrBig: !(state && state.ui && state.ui.qrBig) }).catch(function (e) { toast(e.message, "err"); });
    });
    els.btnBoard.addEventListener("click", function () {
      rt.rpc("stage:ui", { freeBoard: !(state && state.ui && state.ui.freeBoard) }).catch(function (e) { toast(e.message, "err"); });
    });
    els.btnDanmaku.addEventListener("click", function () {
      rt.rpc("stage:ui", { danmakuOn: !(state && state.ui && state.ui.danmakuOn) }).catch(function (e) { toast(e.message, "err"); });
    });
    els.btnClearDanmaku.addEventListener("click", function () {
      rt.rpc("stage:ui", { clearDanmaku: true }).then(function () {
        els.danmakuLayer.innerHTML = "";
        toast("탄막을 지웠어요.", "ok", 1200);
      }).catch(function (e) { toast(e.message, "err"); });
    });
    els.btnSound.addEventListener("click", function () {
      ensureAudio();
      rt.rpc("stage:ui", { soundOn: !(state && state.ui && state.ui.soundOn) }).catch(function (e) { toast(e.message, "err"); });
    });
    if (els.btnBgm) els.btnBgm.addEventListener("click", function () {
      if (BGM) BGM.unlock();
      const cur = state && state.ui ? state.ui.bgmOn !== false : true;
      rt.rpc("stage:ui", { bgmOn: !cur }).catch(function (e) { toast(e.message, "err"); });
    });
    if (els.bgmVolume && BGM) {
      els.bgmVolume.value = String(Math.round(BGM.getVolume() * 100));
      els.bgmVolume.addEventListener("input", function () {
        BGM.setVolume(Number(els.bgmVolume.value) / 100);
        updateBgmHint();
      });
      BGM.onChange(updateBgmHint);
    }
    if (els.bgmUnlockHint) els.bgmUnlockHint.addEventListener("click", function () {
      ensureAudio();
      if (BGM) BGM.unlock();
      updateBgmHint();
    });
    updateBgmHint();
    els.btnStageOnly.addEventListener("click", function () {
      rt.rpc("stage:ui", { stageOnly: !(state && state.ui && state.ui.stageOnly) }).catch(function (e) { toast(e.message, "err"); });
    });
    els.btnStageExit.addEventListener("click", function () {
      rt.rpc("stage:ui", { stageOnly: false }).catch(function (e) { toast(e.message, "err"); });
    });
    els.btnFullscreen.addEventListener("click", function () {
      if (!document.fullscreenElement) {
        if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(function () {});
      } else if (document.exitFullscreen) document.exitFullscreen().catch(function () {});
    });
    document.addEventListener("fullscreenchange", function () {
      els.btnFullscreen.textContent = document.fullscreenElement ? "⛶ 전체화면 종료" : "⛶ 전체화면";
    });

    els.brandInput.addEventListener("change", updateTitle);
    els.brandInput.addEventListener("keydown", function (ev) {
      if (ev.key === "Enter") { ev.preventDefault(); els.brandInput.blur(); }
    });
    els.brandInput.addEventListener("blur", updateTitle);

    // Modals
    document.querySelectorAll("[data-close]").forEach(function (b) {
      b.addEventListener("click", function () {
        const id = b.dataset.close;
        if (id === "qrModal") closeQrModal();
        else $(id).classList.add("hidden");
      });
    });
    els.qrModal.addEventListener("click", function (ev) { if (ev.target === els.qrModal) closeQrModal(); });
    els.remoteModal.addEventListener("click", function (ev) { if (ev.target === els.remoteModal) els.remoteModal.classList.add("hidden"); });
    els.btnQrCopy.addEventListener("click", function () { copyWithToast(joinUrl(), "참여 주소를 복사했어요!"); });
    els.btnCopyJoin.addEventListener("click", function () { copyWithToast(joinUrl(), "참여 주소를 복사했어요!"); });
    els.miniQr.addEventListener("click", function () {
      rt.rpc("stage:ui", { qrBig: true }).catch(function () {});
    });
    els.btnRemote.addEventListener("click", openRemoteModal);
    els.btnRemoteCopy.addEventListener("click", function () { copyWithToast(location.origin + "/remote", "리모컨 주소를 복사했어요!"); });
    els.btnDemo.addEventListener("click", toggleDemo);

    els.footerJoinUrl.textContent = joinUrl();
    els.qrModalUrl.textContent = joinUrl();
    els.qrModalTitle.textContent = "MC 송명인 QR 레크리에이션";
    els.miniQr.src = qrUrl(joinUrl());
    els.qrModalImg.src = qrUrl(joinUrl());
    els.remoteModalUrl.textContent = location.origin + "/remote";
    els.remoteModalImg.src = qrUrl(location.origin + "/remote");
    els.remotePinBadge.textContent = "기본 1234";
    els.btnRemoteOpen.href = "/remote";

    renderConfigPanel(null);
  }

  function updateTitle() {
    const title = (els.brandInput.value || "").trim() || "MC 송명인 QR 레크리에이션";
    if (state && title === state.title) return;
    rt.rpc("room:title", { title: title }).then(function (res) {
      if (!res.ok) toast(res.message || "제목을 바꾸지 못했어요.", "err");
    }).catch(function (e) { toast(e.message, "err"); });
  }

  function setMode(mode) {
    rt.rpc("room:mode", { mode: mode }).then(function (res) {
      if (!res.ok) toast(res.message || "모드를 바꾸지 못했어요.", "err");
    }).catch(function (e) { toast(e.message, "err"); });
  }

  function toggleDemo() {
    const next = !(state && state.demoEnabled);
    if (next && state && state.phase === "playing") {
      if (!window.confirm("진행 중인 라운드를 멈추고 시연 참가자 6명을 입장시킬까요?")) return;
    }
    rt.rpc("demo:set", { enabled: next }).then(function (res) {
      if (!res.ok) toast(res.message || "시연 모드를 바꾸지 못했어요.", "err");
      else toast(res.message || (next ? "시연 참가자를 입장시켰어요." : "시연 참가자를 제거했어요."), "ok", 2600);
    }).catch(function (e) { toast(e.message, "err"); });
  }

  function copyWithToast(text, okText) {
    Q.copyText(text).then(function (ok) {
      toast(ok ? (okText || "복사했어요!") : "복사하지 못했어요. 주소를 길게 눌러 복사해 주세요.", ok ? "ok" : "warn");
    });
  }

  function openQrModal() {
    els.qrModal.classList.remove("hidden");
    const title = state ? state.title : "MC 송명인 QR 레크리에이션";
    els.qrModalTitle.textContent = title;
    els.qrModalUrl.textContent = joinUrl();
    els.qrModalImg.src = qrUrl(joinUrl(), true);
  }
  function closeQrModal() {
    els.qrModal.classList.add("hidden");
    if (state && state.ui && state.ui.qrBig) rt.rpc("stage:ui", { qrBig: false }).catch(function () {});
  }
  function openRemoteModal() {
    els.remoteModal.classList.remove("hidden");
    els.remoteModalImg.src = qrUrl(location.origin + "/remote", true);
    els.remoteModalUrl.textContent = location.origin + "/remote";
    els.btnRemoteOpen.href = "/remote";
  }

  // ------------------------------------------------------------------ connecting
  function connect() {
    if (BGM) {
      BGM.setStateProvider(function () {
        if (!state) return null;
        return {
          game: state.activeGame || null, phase: state.phase, round: state.round || null,
          countdownEndsAt: state.countdownEndsAt || null, now: serverNow(),
        };
      });
    }
    rt.on("host:state", handleState);
    rt.on("connection", function (c) {
      if (!c.connected) toast("서버와 연결이 끊어졌어요. 재연결 중…", "warn", 2500);
    });
    rt.on("sfx", function (m) {
      if (!m || m.kind === "start" || m.kind === "join") return;
      const kind = m.kind === "correct" ? "gold" : m.kind;
      playSfx(kind);
      if (BGM) BGM.accent(kind);
    });
    rt.on("chat:message", addDanmaku);
    rt.on("board:new", function (m) {
      if (!m || !m.id) return;
      if (!boardMessages.some(function (b) { return b.id === m.id; })) boardMessages.push(m);
      if (boardMessages.length > 80) boardMessages = boardMessages.slice(-80);
      if (state && state.ui && state.ui.freeBoard) renderFreeBoard();
    });
    rt.on("connection", function (c) {
      if (c.connected && c.reconnected) rt.rpc("host:sync").catch(function () {});
    });
    rt.connect({ role: "host" }).catch(function () {
      setTimeout(connect, 1500);
    });
  }

  function handleState(st) {
    if (!st || st.type !== "host:state") return;
    state = st;
    serverOffset = st.serverTime - Date.now();
    prevPhase = prevPhase === null ? st.phase : prevPhase;

    // OX/초성 문제가 다음으로 넘어가면(자동/수동) 로컬 설정 덱 위치도 실행 중인 문제와 맞춥니다.
    const roundSig = (st.round && !st.round.preview && (st.activeGame === "ox" || st.activeGame === "chosung" || st.activeGame === "minority"))
      ? st.activeGame + ":" + (st.round.startedAt || 0) : "";
    if (roundSig !== lastRoundSig) { lastRoundSig = roundSig; draftEditedSinceRound = false; }
    if (!draftEditedSinceRound && st.round && !st.round.preview) {
      if (st.activeGame === "ox" && Q.oxSyncDraftToRound && Q.oxSyncDraftToRound(draft.ox, st.round)) {
        saveDraft();
        if (lastConfigKey === "ox") renderConfigPanel("ox");
      } else if (st.activeGame === "chosung" && Q.chosungSyncDraftToRound && Q.chosungSyncDraftToRound(draft.chosung, st.round)) {
        saveDraft();
        if (lastConfigKey === "chosung") renderConfigPanel("chosung");
      } else if (st.activeGame === "minority" && Q.minoritySyncDraftToRound && Q.minoritySyncDraftToRound(draft.minority, st.round)) {
        saveDraft();
        if (lastConfigKey === "minority") renderConfigPanel("minority");
      }
    }

    document.title = st.title + " · 무대 전광판";
    if (document.activeElement !== els.brandInput) els.brandInput.value = st.title;
    els.qrModalTitle.textContent = st.title;
    els.liveCount.textContent = st.connectedCount;
    els.totalCount.textContent = st.totalParticipants;
    els.modeIndividual.classList.toggle("active", st.mode === "individual");
    els.modeTeam.classList.toggle("active", st.mode === "team");
    els.btnDemo.classList.toggle("on", !!st.demoEnabled);
    els.btnDemo.textContent = st.demoEnabled ? "🤖 시연 참가자 OFF" : "🤖 시연 참가자 ON";
    boardMessages = st.boardMessages || boardMessages;

    // 🎲 럭키 드로우: 당첨 공이 배출될 때마다 BGM 팡파레 액센트
    if (st.activeGame === "lucky" && st.round && !st.round.preview && st.phase === "playing") {
      const lsig = String(st.round.startedAt || 0);
      const wcNow = (st.round.winners || []).length;
      if (lsig !== lastLuckySig) { lastLuckySig = lsig; lastLuckyWinners = wcNow; }
      else if (wcNow > lastLuckyWinners) {
        lastLuckyWinners = wcNow;
        if (BGM) BGM.accent("gold");
      }
    }

    // Phase transition: countdown -> playing triggers a START! flash.
    if (prevPhase === "countdown" && st.phase === "playing") {
      startFlashUntil = Date.now() + 1150;
      lastCdNum = null;
    }
    if (st.phase !== "countdown") { /* keep overlay logic in ticker */ }
    if (prevPhase !== st.phase && st.phase === "playing" && prevPhase !== "countdown") {
      // fallback only
    }

    applyUi(st);
    renderSidebar();
    renderHostStage();
    updateCountdownOverlay();
    updateBgmHint();
    prevPhase = st.phase;
    prevGame = st.activeGame;
  }

  function serverNow() { return Date.now() + serverOffset; }

  // ------------------------------------------------------------------ UI flags from server
  function applyUi(st) {
    const ui = st.ui || {};
    document.body.classList.toggle("stage-only", !!ui.stageOnly);
    els.btnBoard.classList.toggle("on", !!ui.freeBoard);
    els.btnDanmaku.classList.toggle("on", !!ui.danmakuOn);
    els.btnDanmaku.textContent = ui.danmakuOn ? "💬 탄막 ON" : "💬 탄막 OFF";
    els.btnSound.classList.toggle("on", !!ui.soundOn);
    els.btnSound.textContent = ui.soundOn ? "🔊 효과음 ON" : "🔇 효과음 OFF";
    const bgmOn = ui.bgmOn !== false;
    els.btnBgm.classList.toggle("on", bgmOn);
    els.btnBgm.textContent = bgmOn ? "🔊 BGM ON" : "🔇 BGM OFF";
    if (BGM) BGM.setEnabled(bgmOn);
    updateBgmHint();
    els.btnStageOnly.classList.toggle("on", !!ui.stageOnly);

    if (ui.clearDanmakuSeq !== lastClearSeq) {
      lastClearSeq = ui.clearDanmakuSeq;
      els.danmakuLayer.innerHTML = "";
    }
    if (!ui.danmakuOn) els.danmakuLayer.innerHTML = "";

    if (ui.qrBig) {
      if (els.qrModal.classList.contains("hidden")) openQrModal();
    } else {
      els.qrModal.classList.add("hidden");
    }
    if (!ui.qrBig) els.qrModal.classList.add("hidden");
    if (ui.qrBig) els.qrModal.classList.remove("hidden");

    const boardVisible = !!ui.freeBoard;
    els.freeBoardLayer.classList.toggle("hidden", !boardVisible);
    if (boardVisible) renderFreeBoard();
  }

  function renderFreeBoard() {
    if (!state || !state.ui || !state.ui.freeBoard) return;
    const msgs = (boardMessages || []).slice().sort(function (a, b) { return (b.at || 0) - (a.at || 0); });
    const sig = (state.ui.freeBoard ? "1" : "0") + ":" + msgs.map(function (m) { return m.id; }).join(",");
    els.freeBoardLayer.innerHTML = `
      <div class="free-board-head">
        <h2>📋 자유 보드 <span class="small muted" style="font-family:var(--font);font-weight:700">관객이 직접 올린 응원 · 메시지</span></h2>
        <button type="button" class="btn sm" id="btnCloseBoardLayer">닫기 ✕</button>
      </div>
      <div class="board-grid">
        ${msgs.length ? msgs.map(function (m) {
          return `<div class="board-card">
            <div class="bc-head">${m.team ? `<span class="team-pill ${m.team === "B" ? "team-b" : "team-a"}">${teamName(m.team)}</span>` : ""}<span>${escapeHtml(m.name)}</span></div>
            <div class="bc-text">${escapeHtml(m.text)}</div>
          </div>`;
        }).join("") : `<div class="empty-note">아직 자유 보드에 올라온 메시지가 없어요.<br>관객 화면 하단의 <b>📋 자유 보드에 올리기</b> 버튼으로 첫 메시지를 받아보세요!</div>`}
      </div>`;
    const close = document.getElementById("btnCloseBoardLayer");
    if (close) close.addEventListener("click", function () { rt.rpc("stage:ui", { freeBoard: false }).catch(function () {}); });
    lastStageBoardSig = sig;
  }

  // ------------------------------------------------------------------ countdown overlay
  function updateCountdownOverlay() {
    const ov = els.countdownOverlay;
    if (!state) { ov.classList.add("hidden"); return; }
    const now = serverNow();
    if (state.phase === "countdown" && state.countdownEndsAt) {
      const remMs = Math.max(0, state.countdownEndsAt - now);
      const num = Math.max(1, Math.ceil(remMs / 1000));
      if (num !== lastCdNum || state.activeGame !== lastCdGame) {
        lastCdNum = num;
        lastCdGame = state.activeGame;
        const g = GAME_MAP[state.activeGame] || { icon: "🎮", name: "게임" };
        ov.dataset.mode = "count";
        ov.innerHTML = `
          <div class="live-eyebrow">🎬 곧 게임이 시작됩니다!</div>
          <div class="cd-number">${num}</div>
          <div class="cd-caption">카운트다운</div>
          <div class="cd-game">${g.icon} ${escapeHtml(g.name)}</div>`;
        playSfx("cd" + num);
      }
      ov.classList.remove("hidden");
      return;
    }
    if (Date.now() < startFlashUntil && state.phase === "playing") {
      if (ov.dataset.mode !== "go") {
        const g = GAME_MAP[state.activeGame] || { icon: "🎮", name: "게임" };
        ov.dataset.mode = "go";
        ov.innerHTML = `
          <div class="cd-number go">START!</div>
          <div class="cd-caption">시작!</div>
          <div class="cd-game">${g.icon} ${escapeHtml(g.name)}</div>`;
        playSfx("go");
      }
      ov.classList.remove("hidden");
      return;
    }
    ov.classList.add("hidden");
    ov.dataset.mode = "";
    lastCdNum = null;
    lastCdGame = null;
  }

  // ------------------------------------------------------------------ sidebar
  function renderSidebar() {
    if (!state) return;
    renderGamesActive();
    renderProgressControls();
    if (lastConfigKey !== (state.activeGame || "__none__")) {
      lastConfigKey = state.activeGame || "__none__";
      renderConfigPanel(state.activeGame);
    }
    updateOxPointsControls();
    updateChosungPointsControls();
    updateMinorityPointsControls();
    renderParticipantChips();
    updateProgressNote();
  }

  // ⭕❌ OX 포인트 모드 — 사이드바 OX 설정 패널용 포인트 순위 + 초기화 버튼
  function oxPointsBoxHtml() {
    return `<div class="ox-points-box" id="oxPointsBox">
        <div class="opb-head">
          <span class="opb-title">🏆 OX 포인트 순위</span>
          <span class="opb-meta" id="oxPointsRounds">이번 세트 0문제 진행</span>
        </div>
        <div class="opb-rows" id="oxPointsTopRows"></div>
        <div class="ox-autonext-row">
          <button type="button" class="ox-autonext-toggle" id="oxAutoNextBtn">⏭️ 자동 다음 문제: ON</button>
          <span class="ox-autonext-sub">정답 공개 후 5초 뒤 다음 문제로 자동 넘김</span>
        </div>
        <button type="button" class="btn yellow block opb-reset" id="oxResetPointsBtn">🔄 OX 포인트 초기화 (새 세트 시작)</button>
        <div class="small muted">먼저 정답을 누른 순서대로 1번째 <b>+150P</b> · 2번째 <b>+120P</b> · 3번째 <b>+100P</b> · 4번째 이후 <b>+80P</b> · 오답/미응답 0P — <b>탈락 없이</b> 모두가 10문제 세트 끝까지 참여!</div>
      </div>`;
  }

  function updateOxPointsControls() {
    if (!state) return;
    const roundsEl = document.getElementById("oxPointsRounds");
    if (!roundsEl) return;
    roundsEl.textContent = `이번 세트 ${Number(state.oxRoundsPlayed) || 0}문제 진행`;
    const anBtn = document.getElementById("oxAutoNextBtn");
    if (anBtn) {
      const on = !!state.oxAutoNext;
      anBtn.textContent = `⏭️ 자동 다음 문제: ${on ? "ON" : "OFF"}`;
      anBtn.classList.toggle("on", on);
    }
    const rowsEl = document.getElementById("oxPointsTopRows");
    if (!rowsEl) return;
    const ranking = (state.oxRanking || []).slice(0, 5);
    const any = ranking.some(function (x) { return Number(x.points || 0) > 0; });
    rowsEl.innerHTML = any ? ranking.map(function (x, i) {
      return `<div class="opb-row ${i === 0 ? "top" : ""}">
        <span class="opb-rank">${i + 1}</span>
        <span class="opb-name">${x.demo ? "🤖 " : ""}${escapeHtml(x.name)}</span>
        <span class="opb-pts">${Number(x.points || 0)}<small>P</small></span>
      </div>`;
    }).join("") : `<div class="opb-empty">아직 OX 포인트가 없어요. 먼저 정답을 맞히면 +150P!</div>`;
  }

  // 🔤 초성 포인트 모드 — 설정 패널용 포인트 순위 + 자동 넘김 토글 + 초기화 버튼
  function chosungPointsBoxHtml() {
    return `<div class="ox-points-box cs-points-box" id="chosungPointsBox">
        <div class="opb-head">
          <span class="opb-title">🏆 초성 포인트 순위</span>
          <span class="opb-meta" id="chosungPointsRounds">이번 세트 0문제 진행</span>
        </div>
        <div class="opb-rows" id="chosungPointsTopRows"></div>
        <div class="ox-autonext-row">
          <button type="button" class="ox-autonext-toggle" id="chosungAutoNextBtn">⏭️ 자동 다음 문제: ON</button>
          <span class="ox-autonext-sub">정답 공개 후 5초 뒤 다음 문제로 자동 넘김</span>
        </div>
        <button type="button" class="btn yellow block opb-reset" id="chosungResetPointsBtn">🔄 초성 포인트 초기화</button>
        <div class="small muted">빠른 정답 순으로 1위 <b>+150P</b> · 2위 <b>+120P</b> · 3위 <b>+100P</b> · 그 외 정답 <b>+80P</b> — <b>탈락 없이</b> 모두가 10문제 세트 끝까지 참여!</div>
      </div>`;
  }

  function updateChosungPointsControls() {
    if (!state) return;
    const roundsEl = document.getElementById("chosungPointsRounds");
    if (roundsEl) roundsEl.textContent = `이번 세트 ${Number(state.chosungRoundsPlayed) || 0}문제 진행`;
    const anBtn = document.getElementById("chosungAutoNextBtn");
    if (anBtn) {
      const on = !!state.chosungAutoNext;
      anBtn.textContent = `⏭️ 자동 다음 문제: ${on ? "ON" : "OFF"}`;
      anBtn.classList.toggle("on", on);
    }
    const rowsEl = document.getElementById("chosungPointsTopRows");
    if (!rowsEl) return;
    const ranking = (state.chosungRanking || []).slice(0, 5);
    const any = ranking.some(function (x) { return Number(x.points || 0) > 0; });
    rowsEl.innerHTML = any ? ranking.map(function (x, i) {
      return `<div class="opb-row ${i === 0 ? "top" : ""}">
        <span class="opb-rank">${i + 1}</span>
        <span class="opb-name">${x.demo ? "🤖 " : ""}${escapeHtml(x.name)}</span>
        <span class="opb-pts">${Number(x.points || 0)}<small>P</small></span>
      </div>`;
    }).join("") : `<div class="opb-empty">아직 초성 포인트가 없어요. 빠른 정답 1위 +150P!</div>`;
  }

  // 🤔 소수결 눈치게임 — 설정 패널용 포인트 순위 + 자동 넘김 토글 + 초기화 버튼
  function minorityPointsBoxHtml() {
    return `<div class="ox-points-box mn-points-box" id="minorityPointsBox">
        <div class="opb-head">
          <span class="opb-title">🏆 소수결 포인트 순위</span>
          <span class="opb-meta" id="minorityPointsRounds">이번 세트 0문제 진행</span>
        </div>
        <div class="opb-rows" id="minorityPointsTopRows"></div>
        <div class="ox-autonext-row">
          <button type="button" class="ox-autonext-toggle" id="minorityAutoNextBtn">⏭️ 자동 다음 문제: ON</button>
          <span class="ox-autonext-sub">선택 공개 후 5초 뒤 다음 문제로 자동 넘김</span>
        </div>
        <button type="button" class="btn yellow block opb-reset" id="minorityResetPointsBtn">🔄 소수결 포인트 초기화 (새 세트 시작)</button>
        <div class="small muted">적은 쪽(소수파)을 고른 사람만 <b>+100P</b> · 정확히 동점이면 <b>전원 +50P</b> · 한쪽에 몰리면 <b>0P</b> — <b>탈락 없이</b> 세트 끝까지 참여!</div>
      </div>`;
  }

  function updateMinorityPointsControls() {
    if (!state) return;
    const roundsEl = document.getElementById("minorityPointsRounds");
    if (roundsEl) roundsEl.textContent = `이번 세트 ${Number(state.minorityRoundsPlayed) || 0}문제 진행`;
    const anBtn = document.getElementById("minorityAutoNextBtn");
    if (anBtn) {
      const on = !!state.minorityAutoNext;
      anBtn.textContent = `⏭️ 자동 다음 문제: ${on ? "ON" : "OFF"}`;
      anBtn.classList.toggle("on", on);
    }
    const rowsEl = document.getElementById("minorityPointsTopRows");
    if (!rowsEl) return;
    const ranking = (state.minorityRanking || []).slice(0, 5);
    const any = ranking.some(function (x) { return Number(x.points || 0) > 0; });
    rowsEl.innerHTML = any ? ranking.map(function (x, i) {
      return `<div class="opb-row ${i === 0 ? "top" : ""}">
        <span class="opb-rank">${i + 1}</span>
        <span class="opb-name">${x.demo ? "🤖 " : ""}${escapeHtml(x.name)}</span>
        <span class="opb-pts">${Number(x.points || 0)}<small>P</small></span>
      </div>`;
    }).join("") : `<div class="opb-empty">아직 소수결 포인트가 없어요. 소수파를 고르면 +100P!</div>`;
  }

  function renderGamesActive() {
    els.gamesGrid.querySelectorAll(".game-card").forEach(function (b) {
      const active = state.activeGame === b.dataset.game;
      b.classList.toggle("active", active);
      b.classList.toggle("playing", active && (state.phase === "playing" || state.phase === "countdown"));
    });
  }

  function renderProgressControls() {
    const cfg = state.config || { winnerCount: 1, excludeWinners: false };
    els.winnerCountSeg.querySelectorAll("button").forEach(function (b) {
      b.classList.toggle("active", Number(b.dataset.wc) === cfg.winnerCount);
    });
    els.excludeWinnersToggle.checked = !!cfg.excludeWinners;
    const isLucky = state.activeGame === "lucky";
    if (els.winnerConfigBox) els.winnerConfigBox.classList.toggle("hidden", !isLucky);
    if (els.winnerConfigHint) els.winnerConfigHint.classList.toggle("hidden", isLucky);
    const phase = state.phase;
    const phaseLabel = { idle: "대기 중", countdown: "카운트다운", playing: "진행 중", ended: "종료" }[phase] || "대기 중";
    els.progressMeta.textContent = phaseLabel;
    const gNow = state.activeGame ? GAME_MAP[state.activeGame] : null;
    if (els.hcbGameIcon) els.hcbGameIcon.textContent = gNow ? gNow.icon : "🎯";
    if (els.hcbGameName) els.hcbGameName.textContent = gNow ? gNow.name : "게임을 선택하세요";
    if (els.hcbPhase) {
      els.hcbPhase.textContent = phaseLabel;
      els.hcbPhase.className = "hcb-phase " + (phase || "idle");
    }

    const noGame = !state.activeGame;
    els.btnStart.disabled = noGame || phase === "countdown";
    let startText = "🏁 시작 / 출발!";
    if (noGame) startText = "🎮 게임을 먼저 선택하세요";
    else if (phase === "countdown") startText = "⏳ 카운트다운 중…";
    else if (phase === "playing") startText = "🔄 처음부터 다시 시작";
    else if (phase === "ended") startText = "🔄 한 판 더 시작!";
    const qNext = quizNextInfo(state);
    if (qNext) startText = `▶ 다음 문제 (${qNext.pos}/${qNext.total})`;
    else if (phase === "ended" && state.round && state.round.setComplete && (state.activeGame === "ox" || state.activeGame === "chosung" || state.activeGame === "minority")) {
      startText = "🔄 새 세트 시작!";
    }
    els.btnStart.textContent = startText;

    // ⏭ 수동 강제 넘김 안전 버튼 — OX·초성 멀티 문제 세트가 playing/ended 이면 항상 표시 (자동 ON/OFF 무관)
    const fNext = forceNextInfo(state);
    if (els.btnForceNext) {
      els.btnForceNext.classList.toggle("hidden", !fNext);
      if (fNext) {
        els.btnForceNext.textContent = fNext.label;
        els.btnForceNext.dataset.mode = fNext.mode;
      }
    }

    // Dynamic round controls (stop / reveal)
    let ctrlHtml = "";
    if (state.activeGame && phase === "countdown") {
      ctrlHtml = `<button type="button" class="btn red" data-control="finish">⏹ 시작 취소</button>`;
    } else if (state.activeGame && phase === "playing") {
      const labels = {
        ox: "⭕❌ 정답 공개", chosung: "🔤 정답 공개", reaction: "⏱️ 결과 공개",
        lucky: "🎲 바로 결과 공개", race: "🏁 바로 종료", balloon: "🎈 지금 종료",
        dog: "🐶 지금 종료", kart: "🏎️ 지금 종료", snowball: "❄️ 결과 확정",
        bowling: "🎳 결과 확정", decibel: "📢 지금 종료", stroop: "🎨 결과 확정", clicker: "⚡ 지금 종료",
        minority: "🤔 선택 공개", shake: "🥤 지금 종료",
      };
      ctrlHtml = `<button type="button" class="btn yellow" data-control="finish">${labels[state.activeGame] || "⏹ 지금 종료"}</button>`;
    } else if ((state.activeGame === "ox" || state.activeGame === "chosung" || state.activeGame === "minority") && phase === "ended" && state.round && state.round.autoNextAt) {
      ctrlHtml = `<button type="button" class="btn red" data-control="cancel_auto">⏹ 자동 넘김 취소</button>`;
    }
    if (ctrlHtml !== lastRoundControlsHtml) {
      lastRoundControlsHtml = ctrlHtml;
      els.liveRoundControls.innerHTML = ctrlHtml;
    }
  }

  function updateProgressNote() {
    let html = "게임을 선택하면 진행 방법과 설정이 여기에 표시됩니다.";
    if (state.activeGame) {
      const g = GAME_MAP[state.activeGame];
      const parts = [];
      if (state.phase === "countdown") parts.push("⏳ <b>3초 카운트다운</b> 후 자동 시작됩니다.");
      else if (state.phase === "playing") {
        parts.push("🟢 진행 중 — 결과 공개/종료 버튼으로 바로 마무리할 수 있어요.");
        if (forceNextInfo(state)) parts.push("문제가 안 넘어가면 <b>⏭ 다음 문제</b> 버튼을 누르면 현재 문제를 정리하고 바로 다음 문제로 넘어가요.");
      }
      else if (state.phase === "ended") {
        const qn = quizNextInfo(state);
        if (qn) parts.push(`🏁 정답 공개 완료 — ${(state.round && state.round.autoNextAt) ? "잠시 뒤 자동으로 다음 문제로 넘어가요" : "아래 <b>▶ 다음 문제</b> 버튼으로 이어서 출제하세요"} (${qn.pos}/${qn.total}).`);
        else parts.push(state.activeGame === "lucky" ? "🏁 라운드 종료 — 결과와 당첨자를 확인하세요." : "🏁 라운드 종료 — 1~5등 결과를 확인하세요.");
      }
      else parts.push("🎬 무대에 미리보기가 표시되고 있어요. 아래 <b>시작</b>을 누르면 3초 카운트다운 후 시작!");
      if (state.activeGame === "balloon") {
        const dur = (state.round && state.round.duration && state.phase !== "idle") ? state.round.duration : draft.balloon.duration;
        parts.push(`현재 설정: <b>${dur}초</b> · 100% 팡! 또는 시간 종료 시 1~5등 결정.`);
      }
      if (state.activeGame === "decibel") parts.push(`현재 설정: <b>${(state.round && state.round.duration && state.phase !== "idle") ? state.round.duration : draft.decibel.duration}초</b> · 최고 데시벨 Top 5 시상 · 마이크 또는 버튼 폴백.`);
      if (state.activeGame === "ox") parts.push(`기본 <b>10초</b> 타이머 · 난이도 <b>하/중/상</b> · 먼저 정답을 누른 순서대로 <b>1번째 +150P · 2번째 +120P · 3번째 +100P · 4번째 이후 +80P</b> · 오답/미응답 0P · 정답 공개 후 <b>⏭️ 자동 다음 문제</b> ${state.oxAutoNext ? "ON" : "OFF"} — <b>탈락 없이</b> 모두가 10문제 세트 끝까지 OX 포인트로 겨뤄요!`);
      if (state.activeGame === "chosung") parts.push(`난이도 <b>하/중/상</b> · 빠른 정답 순으로 <b>1위 +150P · 2위 +120P · 3위 +100P · 그 외 +80P</b> · 정답 공개 후 <b>⏭️ 자동 다음 문제</b> ${state.chosungAutoNext ? "ON" : "OFF"} — 모두가 10문제 세트 끝까지 초성 포인트로 겨뤄요!`);
      if (state.activeGame === "clicker") {
        const durN = (state.round && state.round.duration && state.phase !== "idle") ? state.round.duration : draft.clicker.duration;
        const diffNow = (state.phase !== "idle" && state.round && state.round.clickerDifficulty) || draft.clicker.clickerDifficulty || "중";
        parts.push(`현재 설정: <b>${durN}초</b> · 난이도 <b>${escapeHtml(clickerDiffInfo(diffNow).label)}</b> · <b>터치 제한 없음 ∞</b> · 한 손가락 단일 탭만 인정.`);
      }
      if (state.activeGame === "stroop") {
        const sdiffNow = (state.phase !== "idle" && state.round && state.round.stroopDifficulty) || draft.stroop.stroopDifficulty || "중";
        parts.push(`난이도 <b>${escapeHtml(stroopDiffInfo(sdiffNow).label)}</b> — ${escapeHtml(stroopDiffInfo(sdiffNow).desc)}`);
      }
      if (state.activeGame === "lucky") parts.push(`🎱 로또 추첨기 · <b>${state.round && state.round.totalWinners ? state.round.totalWinners : state.config.winnerCount}개</b> 당첨 공 배출.`);
      if (state.activeGame === "lucky") parts.push("당첨 공이 배출되는 순서대로 당첨! '이미 뽑힌 사람 제외'가 켜져 있으면 이전 당첨자는 후보에서 빠집니다.");
      if (state.activeGame === "minority") {
        parts.push(`A vs B 두 선택 중 <b>적은 쪽(소수파)</b>을 고른 사람만 <b>+100P</b> · 정확히 동점이면 <b>전원 +50P</b> · 한쪽에 몰리면 <b>0P</b> · 타이머가 끝나기 전까지 A/B 자유 변경(선택 현황은 공개 때!) · 정답 공개 후 <b>⏭️ 자동 다음 문제</b> ${state.minorityAutoNext ? "ON" : "OFF"}.`);
      }
      if (state.activeGame === "shake") {
        const sd = (state.phase !== "idle" && state.round && state.round.shakeDifficulty) || draft.shake.shakeDifficulty || "중";
        const sdur = (state.round && state.round.duration && state.phase !== "idle") ? state.round.duration : draft.shake.duration;
        parts.push(`현재 설정: <b>${sdur}초</b> · 난이도 <b>${escapeHtml(shakeDiffInfo(sd).label)}</b> — ${escapeHtml(shakeDiffInfo(sd).desc)}`);
      }
      html = `<b>${g ? g.icon + " " + escapeHtml(g.name) : ""}</b> — ${parts.join(" ")}`;
    }
    if (els.roundInfoNote.dataset.html !== html) {
      els.roundInfoNote.dataset.html = html;
      els.roundInfoNote.innerHTML = html;
    }
  }

  function renderParticipantChips() {
    const players = state.players || [];
    els.participantChips.innerHTML = players.length
      ? players.map(function (p) {
          const initial = (p.name || "?").slice(0, 1);
          return `<span class="p-chip ${p.connected ? "" : "offline"} ${p.demo ? "demo" : ""}" title="${escapeHtml(p.name)}${p.demo ? " · 시연 참가자" : ""}">
            <span class="pc-dot ${p.demo ? "demo" : (p.team === "B" ? "team-b" : "team-a")}">${p.demo ? "🤖" : escapeHtml(initial)}</span>${escapeHtml(p.name)}
          </span>`;
        }).join("")
      : `<span class="muted small">아직 입장한 관객이 없어요. QR을 찍어 주세요!</span>`;
  }

  // ------------------------------------------------------------------ config panel
  function durationControlHtml(prefix, presets, current, min, max, label) {
    return `
      <label class="field-label">${label || "제한 시간"} <span class="muted" style="font-weight:600">(초)</span></label>
      <div class="preset-row" id="${prefix}Presets">
        ${presets.map(function (v) {
          return `<button type="button" class="preset-chip ${Number(current) === v ? "active" : ""}" data-sec="${v}">${v}초</button>`;
        }).join("")}
        <span class="custom-sec-wrap">
          <input type="number" id="${prefix}Custom" min="${min}" max="${max}" step="1" value="${Number(current)}" inputmode="numeric" aria-label="직접 초 입력">
          <span class="small muted">초</span>
        </span>
      </div>
      <div class="small muted">프리셋을 누르거나 직접 입력하세요. (${min}~${max}초)</div>`;
  }

  function bindDurationControl(prefix, targetObj, min, max) {
    const root = document.getElementById(prefix + "Presets");
    const custom = document.getElementById(prefix + "Custom");
    if (!root || !custom) return;
    function updateActive() {
      root.querySelectorAll(".preset-chip").forEach(function (b) {
        b.classList.toggle("active", Number(b.dataset.sec) === Number(targetObj.duration));
      });
    }
    root.querySelectorAll(".preset-chip").forEach(function (b) {
      b.addEventListener("click", function () {
        targetObj.duration = Number(b.dataset.sec);
        custom.value = targetObj.duration;
        updateActive();
        saveDraft();
        updateProgressNote();
      });
    });
    custom.addEventListener("input", function () {
      const v = parseInt(custom.value, 10);
      if (!isNaN(v) && v >= min && v <= max) {
        targetObj.duration = v;
        updateActive();
        saveDraft();
        updateProgressNote();
      }
    });
    custom.addEventListener("blur", function () {
      let v = parseInt(custom.value, 10);
      if (isNaN(v)) v = targetObj.duration;
      v = Math.max(min, Math.min(max, v));
      targetObj.duration = v;
      custom.value = v;
      updateActive();
      saveDraft();
      updateProgressNote();
    });
  }

  function bindClickerDiffControl(rowId) {
    const row = document.getElementById(rowId);
    if (!row) return;
    row.querySelectorAll(".preset-chip").forEach(function (b) {
      b.addEventListener("click", function () {
        const diff = CLICKER_DIFFS.indexOf(b.dataset.diff) >= 0 ? b.dataset.diff : "중";
        draft.clicker.clickerDifficulty = diff;
        row.querySelectorAll(".preset-chip").forEach(function (x) { x.classList.toggle("active", x === b); });
        const info = clickerDiffInfo(diff);
        const nowEl = document.getElementById("clickerDiffNow");
        if (nowEl) nowEl.textContent = info.label;
        const noteEl = document.getElementById("clickerDiffNote");
        if (noteEl) noteEl.textContent = info.desc;
        saveDraft();
        updateProgressNote();
      });
    });
  }

  function bindStroopDiffControl(rowId) {
    const row = document.getElementById(rowId);
    if (!row) return;
    row.querySelectorAll(".preset-chip").forEach(function (b) {
      b.addEventListener("click", function () {
        const diff = STROOP_DIFFS.indexOf(b.dataset.diff) >= 0 ? b.dataset.diff : "중";
        draft.stroop.stroopDifficulty = diff;
        row.querySelectorAll(".preset-chip").forEach(function (x) { x.classList.toggle("active", x === b); });
        const info = stroopDiffInfo(diff);
        const nowEl = document.getElementById("stroopDiffNow");
        if (nowEl) nowEl.textContent = info.label;
        const noteEl = document.getElementById("stroopDiffNote");
        if (noteEl) noteEl.textContent = info.desc;
        saveDraft();
        updateProgressNote();
      });
    });
  }

  function bindShakeDiffControl(rowId) {
    const row = document.getElementById(rowId);
    if (!row) return;
    row.querySelectorAll(".preset-chip").forEach(function (b) {
      b.addEventListener("click", function () {
        const diff = SHAKE_DIFFS.indexOf(b.dataset.diff) >= 0 ? b.dataset.diff : "중";
        draft.shake.shakeDifficulty = diff;
        row.querySelectorAll(".preset-chip").forEach(function (x) { x.classList.toggle("active", x === b); });
        const info = shakeDiffInfo(diff);
        const nowEl = document.getElementById("shakeDiffNow");
        if (nowEl) nowEl.textContent = info.label;
        const noteEl = document.getElementById("shakeDiffNote");
        if (noteEl) noteEl.textContent = info.desc;
        saveDraft();
        updateProgressNote();
      });
    });
  }

  function renderConfigPanel(key) {
    const el = els.configPanel;
    if (!key) {
      el.innerHTML = `<div class="config-title">🎮 게임을 선택하세요</div>
        <div class="config-desc">15개 게임 중 하나를 누르면 무대에 미리보기가 뜨고, 아래 <b>🏁 시작 / 출발!</b>로 3초 카운트다운 후 시작합니다. 리모컨 <b>/remote</b>에서도 똑같이 조작할 수 있어요.</div>
        <div class="config-note">모든 게임은 시작 시 <b>3 → 2 → 1 → START!</b> 동기화 카운트다운이 표시되며, 그동안 참가자 입력은 잠깁니다.</div>`;
      return;
    }
    const g = GAME_MAP[key];
    if (!g) return;
    let html = `<div class="config-title"><span>${g.icon}</span><span>${escapeHtml(g.name)}</span><span class="team-pill team-a" style="background:rgba(255,255,255,.08);color:var(--muted);border-color:var(--line)">${escapeHtml(g.tag)}</span></div>
      <div class="config-desc">${escapeHtml(g.desc)}</div>`;

    if (key === "clicker") {
      const cdiff = clickerDiffInfo(draft.clicker.clickerDifficulty || "중");
      html += `<label class="field-label">🎯 터치터치 난이도 <b id="clickerDiffNow" style="color:var(--yellow)">${escapeHtml(cdiff.label)}</b></label>
        <div class="preset-row" id="clickerDiffRow">
          ${CLICKER_DIFFS.map(function (d) {
            const info = clickerDiffInfo(d);
            return `<button type="button" class="preset-chip ${cdiff.name === d ? "active" : ""}" data-diff="${d}">${escapeHtml(info.label)}</button>`;
          }).join("")}
        </div>
        <div class="small muted" id="clickerDiffNote" style="margin-bottom:8px">${escapeHtml(cdiff.desc)}</div>`;
      html += durationControlHtml("clickerDur", [10, 30], draft.clicker.duration, 5, 180, "터치터치 시간");
      html += `<div class="config-note">🚫 <b>터치 수 제한 없음(∞)</b> — 999에서 멈추지 않고 시간 동안 계속 올라가요! 한 손가락 <b>단일 탭</b>만 인정되며, 가장 많이 누른 <b>상위 5명(1~5등)</b>이 결과에 표시됩니다.</div>`;
    } else if (key === "ox") {
      html += Q.oxConfigHtml("ox", draft.ox);
      html += oxPointsBoxHtml();
    } else if (key === "stroop") {
      const sdiff = stroopDiffInfo(draft.stroop.stroopDifficulty || "중");
      html += `<label class="field-label">🎨 색깔 눈치 난이도 <b id="stroopDiffNow" style="color:var(--yellow)">${escapeHtml(sdiff.label)}</b></label>
        <div class="preset-row" id="stroopDiffRow">
          ${STROOP_DIFFS.map(function (d) {
            const info = stroopDiffInfo(d);
            return `<button type="button" class="preset-chip ${sdiff.name === d ? "active" : ""}" data-diff="${d}">${escapeHtml(info.chip)}</button>`;
          }).join("")}
        </div>
        <div class="small muted" id="stroopDiffNote" style="margin-bottom:8px">${escapeHtml(sdiff.desc)}</div>`;
      html += `<div class="config-note">🎯 글자의 <b>뜻</b>이 아니라 <b>글자 색</b>과 같은 버튼을 빠르게! 완주 시간 + 오답 페널티로 <b>1~5등</b>을 정해요.</div>`;
    } else if (key === "chosung") {
      html += Q.chosungConfigHtml("cs", draft.chosung);
      html += chosungPointsBoxHtml();
    } else if (key === "balloon") {
      html += durationControlHtml("balloonDur", [15, 20, 30, 40, 60], draft.balloon.duration, 5, 180, "풍선 제한 시간");
      html += `<div class="config-note">⏱ <b>${draft.balloon.duration}초</b> 카운트다운! 압력이 <b>100%</b>에 도달하면 즉시 💥팡!, 시간이 먼저 끝나면 그 시점의 <b>최종 압력</b>으로 <b>상위 5명(1~5등)</b> 결과를 정합니다. 팀전에서는 두 팀 풍선이 경쟁해요.</div>`;
    } else if (key === "decibel") {
      html += durationControlHtml("decibelDur", [10, 15, 20], draft.decibel.duration, 5, 60, "데시벨 배틀 시간");
      html += `<div class="config-note">📢 참가자마다 <b>최고 데시벨(Peak dB)</b>을 기록해 <b>Top 5</b> 시상! <b>120 dB 상한 없음</b> — 큰 소리로 외치면 계속 올라가요! 마이크 권한이 없으면 버튼 연타 폴백으로 참여합니다.</div>`;
    } else if (key === "minority") {
      if (draft.minority.category !== "__custom__" && !Q.minorityDeckValid(draft.minority)) {
        Q.minorityDrawAndApply(draft.minority, draft.minority.category || "all", draft.minority.total || 7);
        saveDraft();
      }
      html += Q.minorityConfigHtml("mn", draft.minority);
      html += minorityPointsBoxHtml();
    } else if (key === "shake") {
      const sdiff = shakeDiffInfo(draft.shake.shakeDifficulty || "중");
      html += `<label class="field-label">🥤 폰 흔들기 난이도 <b id="shakeDiffNow" style="color:var(--yellow)">${escapeHtml(sdiff.label)}</b></label>
        <div class="preset-row" id="shakeDiffRow">
          ${SHAKE_DIFFS.map(function (d) {
            const info = shakeDiffInfo(d);
            return `<button type="button" class="preset-chip ${sdiff.name === d ? "active" : ""}" data-diff="${d}">${escapeHtml(info.chip)}</button>`;
          }).join("")}
        </div>
        <div class="small muted" id="shakeDiffNote" style="margin-bottom:8px">${escapeHtml(sdiff.desc)}</div>`;
      html += durationControlHtml("shakeDur", [10, 15, 30], draft.shake.duration, 5, 180, "폰 흔들기 시간");
      html += `<div class="config-note">🥤 <b>난이도 하</b>: 언제든 +1 · <b>중</b>: 🟢 지금 흔들어!(GO)일 때만 +1, 🟡 잠깐 멈춰!(HOLD)는 0 · <b>상</b>: 🟢 GO +1 · ⚡ 피버 +2 · 🔴 멈춰!에서 흔들면 −2(0 밑으로 없음)! 무대와 폰 화면이 <b>같은 서버 박자</b>로 표시돼요. 센서 권한은 게임 선택 시 무대·폰 화면에 안내가 뜹니다!</div>`;
    } else {
      const notes = {
        lucky: "<b>로또 추첨기</b>가 당첨 공을 하나씩 배출! <b>당첨 인원</b>만큼 뽑히며, '이미 뽑힌 사람 제외'가 켜져 있으면 이전 당첨자는 후보에서 빠집니다.",
        reaction: "시작 후 <b>3초 동안 타이머 표시</b> → 사라짐 → 참가자들이 10.00초에 가장 가깝게 STOP! 상위 1~5등 결과 표시.",
        stroop: "총 <b>8문제</b> 기본 난이도(중) — 위에서 난이도 하/중/상 중 선택! 완주 시간 + 오답당 페널티로 순위 결정!",
        race: "참가자 전원이 트랙을 달리고, 먼저 결승선을 통과한 <b>상위 5명(1~5등)</b> 결과를 보여줘요!",
        dog: "<b>15초</b> 동안 마이크로 가장 크게 강아지를 부르거나, 조용한 환경에서는 🐶 버튼 연타로 도전! 상위 1~5등 결과 표시.",
        kart: "<b>3레인</b> 카트 레이스. 좌/우로 레인을 바꿔 💨부스터를 먹고 🪨장애물을 피하세요. 팀전에서는 두 팀 평균 진행률로 우승 팀 결정.",
        snowball: "<b>20초 · 5번 던지기</b>. 꾹 눌러 충전 후 손을 떼어 발사! 움직이는 골든존(±4)에 맞히면 <b>40점</b>, 일반 존(±12)은 20점.",
        bowling: "<b>3프레임</b> 스와이프/터치 볼링. 각 프레임 최대 2번 굴려 총 핀 수로 순위 결정! 상위 1~5등 결과 표시.",
      };
      html += `<div class="config-note">${notes[key] || escapeHtml(g.help)}</div>`;
    }
    el.innerHTML = html;

    if (key === "clicker") {
      bindDurationControl("clickerDur", draft.clicker, 5, 180);
      bindClickerDiffControl("clickerDiffRow");
    }
    if (key === "stroop") bindStroopDiffControl("stroopDiffRow");
    if (key === "balloon") bindDurationControl("balloonDur", draft.balloon, 5, 180);
    if (key === "decibel") bindDurationControl("decibelDur", draft.decibel, 5, 60);
    if (key === "minority") {
      Q.bindMinorityConfig("mn", draft.minority, {
        onEdit: function () { draftEditedSinceRound = true; saveDraft(); renderProgressControls(); },
        onRerender: function () { draftEditedSinceRound = true; saveDraft(); renderConfigPanel("minority"); },
      });
      const mnResetPts = document.getElementById("minorityResetPointsBtn");
      if (mnResetPts) mnResetPts.addEventListener("click", function () {
        rt.rpc("minority:reset_points").then(function (res) {
          toast(res.message || (res.ok ? "소수결 포인트를 초기화했어요." : "초기화 실패"), res.ok ? "ok" : "err");
        }).catch(function (e) { toast(e.message, "err"); });
      });
      const mnAutoBtn = document.getElementById("minorityAutoNextBtn");
      if (mnAutoBtn) mnAutoBtn.addEventListener("click", function () {
        rt.rpc("minority:set_auto_next", { enabled: !(state && state.minorityAutoNext) }).then(function (res) {
          toast(res.message || (res.ok ? "자동 다음 문제 설정을 바꿨어요." : "변경 실패"), res.ok ? "ok" : "err", 1600);
        }).catch(function (e) { toast(e.message, "err"); });
      });
      updateMinorityPointsControls();
    }
    if (key === "shake") {
      bindShakeDiffControl("shakeDiffRow");
      bindDurationControl("shakeDur", draft.shake, 5, 180);
    }
    if (key === "ox") {
      Q.bindOxConfig("ox", draft.ox, {
        onEdit: function () { draftEditedSinceRound = true; saveDraft(); renderProgressControls(); },
        onRerender: function () { draftEditedSinceRound = true; saveDraft(); renderConfigPanel("ox"); },
      });
      const oxResetPts = document.getElementById("oxResetPointsBtn");
      if (oxResetPts) oxResetPts.addEventListener("click", function () {
        rt.rpc("ox:reset_points").then(function (res) {
          toast(res.message || (res.ok ? "OX 포인트를 초기화했어요." : "초기화 실패"), res.ok ? "ok" : "err");
        }).catch(function (e) { toast(e.message, "err"); });
      });
      const oxAutoBtn = document.getElementById("oxAutoNextBtn");
      if (oxAutoBtn) oxAutoBtn.addEventListener("click", function () {
        rt.rpc("ox:set_auto_next", { enabled: !(state && state.oxAutoNext) }).then(function (res) {
          toast(res.message || (res.ok ? "자동 다음 문제 설정을 바꿨어요." : "변경 실패"), res.ok ? "ok" : "err", 1600);
        }).catch(function (e) { toast(e.message, "err"); });
      });
      updateOxPointsControls();
    }
    if (key === "chosung") {
      Q.bindChosungConfig("cs", draft.chosung, {
        onEdit: function () { draftEditedSinceRound = true; saveDraft(); renderProgressControls(); },
        onRerender: function () { draftEditedSinceRound = true; saveDraft(); renderConfigPanel("chosung"); },
      });
      const csAutoBtn = document.getElementById("chosungAutoNextBtn");
      if (csAutoBtn) csAutoBtn.addEventListener("click", function () {
        rt.rpc("chosung:set_auto_next", { enabled: !(state && state.chosungAutoNext) }).then(function (res) {
          toast(res.message || (res.ok ? "자동 다음 문제 설정을 바꿨어요." : "변경 실패"), res.ok ? "ok" : "err", 1600);
        }).catch(function (e) { toast(e.message, "err"); });
      });
      const csResetPts = document.getElementById("chosungResetPointsBtn");
      if (csResetPts) csResetPts.addEventListener("click", function () {
        rt.rpc("chosung:reset_points").then(function (res) {
          toast(res.message || (res.ok ? "초성 포인트를 초기화했어요." : "초기화 실패"), res.ok ? "ok" : "err");
        }).catch(function (e) { toast(e.message, "err"); });
      });
      updateChosungPointsControls();
    }
  }

  // OX/초성 덱이 정답 공개(ended) 상태이고 다음 문제가 남아 있으면 ▶ 다음 문제 정보를 돌려줍니다.
  function quizNextInfo(st) {
    st = st || state;
    if (!st || !st.round || st.round.preview) return null;
    if (draftEditedSinceRound) return null;   // 설정 패널에서 문제를 직접 고쳤으면 그 문제를 시작하도록 양보
    const key = st.activeGame;
    if (key !== "ox" && key !== "chosung" && key !== "minority") return null;
    if (st.phase !== "ended" || st.round.key !== key || !st.round.deckTotal || !st.round.hasNext) return null;
    return { key: key, pos: Number(st.round.nextPos) || (Number(st.round.deckPos) + 1), total: Number(st.round.deckTotal) };
  }

  function requestNextQuestion() {
    const info = quizNextInfo();
    if (!info) return false;
    rt.rpc(info.key + ":next").then(function (res) {
      if (!res.ok) toast(res.message || "다음 문제로 넘기지 못했어요.", res.setComplete ? "warn" : "err", 1800);
      else ensureAudio();
    }).catch(function (e) { toast(e.message, "err"); });
    return true;
  }

  // ⏭ 수동 강제 넘김 안전 버튼 정보 — 서버가 들고 있는 라운드 덱 기준이라
  // 이 기기의 로컬 설정에 덱이 없어도(또는 설정을 수정했어도) 항상 동작합니다.
  function forceNextInfo(st) {
    st = st || state;
    if (!st || !st.activeGame || !st.round || st.round.preview) return null;
    const key = st.activeGame;
    if (key !== "ox" && key !== "chosung" && key !== "minority") return null;
    if (st.round.key !== key) return null;
    if (st.phase !== "playing" && st.phase !== "ended") return null;
    const r = st.round;
    const total = Number(r.deckTotal) || 0;
    if (total <= 1) return null;   // 단일 문제는 멀티 문제 세트가 아니라 표시하지 않음
    const pos = Number(r.deckPos) || 1;
    const hasNext = !!r.hasNext && pos < total;
    if (!hasNext) {
      if (st.phase === "ended") return { key: key, mode: "fresh", label: "🔄 새 세트 시작" };
      return { key: key, mode: "finish", label: `⏭ 마지막 문제 공개 (${pos}/${total})` };
    }
    const nextPos = Number(r.nextPos) || (pos + 1);
    return { key: key, mode: "next", pos: nextPos, total: total, label: `⏭ 다음 문제 (${nextPos}/${total})` };
  }

  // 새 세트 시작 설정 — 로컬 설정 덱이 유효하면 새 덱을 뽑고, 없으면 방금 라운드의 덱을 섞어 재사용
  function freshQuizSetConfig(key) {
    if (key === "ox") {
      const fresh = Q.oxFreshSetCfg ? Q.oxFreshSetCfg(draft.ox, state && state.round) : null;
      if (fresh) { saveDraft(); if (lastConfigKey === "ox") renderConfigPanel("ox"); }
      return fresh;
    }
    if (key === "minority") {
      const fresh = Q.minorityFreshSetCfg ? Q.minorityFreshSetCfg(draft.minority, state && state.round) : null;
      if (fresh) { saveDraft(); if (lastConfigKey === "minority") renderConfigPanel("minority"); }
      return fresh;
    }
    const fresh = Q.chosungFreshSetCfg ? Q.chosungFreshSetCfg(draft.chosung, state && state.round) : null;
    if (fresh) { saveDraft(); if (lastConfigKey === "chosung") renderConfigPanel("chosung"); }
    return fresh;
  }

  function startFreshQuizSet(key) {
    const cfg = freshQuizSetConfig(key);
    if (!cfg) { toast("새 세트를 만들 문제 정보가 없어요. 설정에서 카테고리를 골라 주세요.", "warn", 2000); return; }
    rt.rpc("game:start", { game: key, config: cfg }).then(function (res) {
      if (!res.ok) toast(res.message || "새 세트를 시작하지 못했어요.", "err");
      else ensureAudio();
    }).catch(function (e) { toast(e.message, "err"); });
  }

  function forceNextQuestion() {
    const info = forceNextInfo();
    if (!info) return;
    if (info.mode === "fresh") { startFreshQuizSet(info.key); return; }
    ensureAudio();
    rt.rpc(info.key + ":next").then(function (res) {
      if (!res.ok) toast(res.message || "다음 문제로 넘기지 못했어요.", res.setComplete ? "warn" : "err", 1800);
    }).catch(function (e) { toast(e.message, "err"); });
  }

  function startSelected() {
    if (!state || !state.activeGame) {
      toast("먼저 게임을 선택해 주세요.", "warn");
      return;
    }
    if (state.phase === "playing" && state.activeGame) {
      const ok = window.confirm("진행 중인 라운드를 멈추고 처음부터 다시 시작할까요?");
      if (!ok) return;
    }
    const key = state.activeGame;
    let cfg = {};
    const setDone = state.phase === "ended" && state.round && !state.round.preview && state.round.setComplete;
    if (key === "clicker") cfg = { duration: draft.clicker.duration, clickerDifficulty: draft.clicker.clickerDifficulty || "중" };
    else if (key === "stroop") cfg = { stroopDifficulty: draft.stroop.stroopDifficulty || "중" };
    else if (key === "balloon") cfg = { duration: draft.balloon.duration };
    else if (key === "decibel") cfg = { duration: draft.decibel.duration };
    else if (key === "shake") cfg = { duration: draft.shake.duration, shakeDifficulty: draft.shake.shakeDifficulty || "중" };
    else if (key === "minority") {
      const fresh = setDone ? freshQuizSetConfig("minority") : null;
      cfg = fresh || Q.minorityRoundMeta(draft.minority);
    }
    else if (key === "ox") {
      // 🏁 세트 완료 후 "새 세트 시작": 한 문제만 다시 틀지 않고 새 10문제 덱을 뽑아 1/10부터 시작!
      const fresh = setDone ? freshQuizSetConfig("ox") : null;
      cfg = fresh || Object.assign({ question: draft.ox.question, answer: draft.ox.answer }, Q.oxRoundMeta(draft.ox));
    }
    else if (key === "chosung") {
      const fresh = setDone ? freshQuizSetConfig("chosung") : null;
      cfg = fresh || Object.assign({ chosung: draft.chosung.chosung, hint: draft.chosung.hint, answer: draft.chosung.answer }, Q.chosungRoundMeta(draft.chosung));
    }
    rt.rpc("game:start", { game: key, config: cfg }).then(function (res) {
      if (!res.ok) toast(res.message || "게임을 시작하지 못했어요.", "err");
      else ensureAudio();
    }).catch(function (e) { toast(e.message, "err"); });
  }

  // ------------------------------------------------------------------ danmaku
  function addDanmaku(msg) {
    if (!state || !state.ui || !state.ui.danmakuOn) return;
    if (!msg || !msg.text) return;
    const layer = els.danmakuLayer;
    const el = document.createElement("div");
    el.className = "danmaku-item" + (msg.emoji ? " emoji" : "");
    const color = msg.team === "B" ? "#b9ddff" : msg.team === "A" ? "#ffc2cd" : "#fff";
    if (msg.emoji) {
      el.innerHTML = `<span>${escapeHtml(msg.text)}</span>`;
    } else {
      el.innerHTML = `<span class="dn-name">${escapeHtml(msg.name)}</span><span style="color:${color}">${escapeHtml(msg.text)}</span>`;
    }
    danmakuCount += 1;
    const topPct = 7 + ((danmakuCount * 13 + Math.floor(Math.random() * 4)) % 74);
    el.style.top = topPct + "%";
    const dur = Math.max(6.4, Math.min(13, 6.5 + String(msg.text).length * 0.16));
    el.style.animationDuration = dur + "s";
    const dist = Math.max(600, layer.clientWidth + 480);
    el.style.setProperty("--dist", "-" + dist + "px");
    layer.appendChild(el);
    el.addEventListener("animationend", function () { el.remove(); });
    while (layer.children.length > 26) layer.firstChild.remove();
  }

  // ------------------------------------------------------------------ stage render
  function computeSnowTarget(round, t) {
    const period = round.targetPeriod || 4000;
    const phase = ((t - round.startedAt) / period) * 2 * Math.PI - Math.PI / 2;
    return 50 + 35 * Math.sin(phase);
  }

  function timerSpan(round, text) {
    return `<span class="gs-timer" id="gsTimer" data-ends-at="${round.endsAt || 0}" data-mode="countdown">${text || ""}</span>`;
  }

  function winnerExtra(w, key, round) {
    if (key === "clicker" && w.count != null) return w.count + "회";
    if (key === "balloon" && w.pumps != null) return w.pumps + "펌프";
    if (key === "reaction" && w.elapsed != null) return `${Number(w.elapsed).toFixed(2)}초 · 오차 ${Number(w.diff).toFixed(3)}초`;
    if (key === "dog" && w.level != null) return w.level + "/100";
    if (key === "kart" && w.progress != null) return w.progress + "%";
    if (key === "snowball" && w.score != null) return w.score + "점";
    if (key === "bowling" && w.total != null) return w.total + "핀";
    if (key === "decibel" && w.peakDb != null) return Number(w.peakDb).toFixed(1) + " dB";
    if (key === "stroop" && w.progress != null) return w.progress + "/" + ((round && round.total) || 8) + "문제";
    if (key === "ox" && w.choice) return "정답 " + w.choice;
    if (key === "minority" && w.choice) return w.choice + " 선택 · +" + Number(w.gain || 0) + "P";
    if (key === "shake" && w.score != null) return w.score + "점 · 흔들기 " + (w.shakes || 0) + "회";
    return "";
  }

  function winnerStripHtml(round, st) {
    if (!round || !round.winners || !round.winners.length) return "";
    if (round.key === "decibel" || round.key === "lucky") return ""; // rendered inside the main stage body
    if (round.key === "ox" || round.key === "chosung") return ""; // 1~5등은 무대 안 포인트 순위 보드(#gsOxRankBoard/#gsChosungRankBoard)가 표시
    if (round.key === "minority") return ""; // 1~5등은 무대 안 소수결 포인트 보드(#gsMinorityRankBoard)가 표시
    if (round.key === "shake") return ""; // 1~5등은 무대 안 TOP 5 달리기 트랙 결승선 결과가 표시
    if ((round.key === "kart" || round.key === "balloon") && round.winningTeam && round.winners.length > 3) {
      const names = round.winners.map(function (w) { return w.name; });
      return `<div class="winners-strip">
        <span class="winner-pill rank-1"><span class="rank">1</span>🏆 ${teamName(round.winningTeam)} 우승!</span>
        <span class="feed-chip">${escapeHtml(names.slice(0, 10).join(", "))}${names.length > 10 ? " 외 " + (names.length - 10) + "명" : ""}</span>
      </div>`;
    }
    return `<div class="winners-strip">` + round.winners.slice(0, 5).map(function (w, i) {
      const extra = winnerExtra(w, round.key, round);
      return `<span class="winner-pill rank-${i + 1}">
        <span class="rank">${i + 1}</span>
        <span>${escapeHtml(w.name)}</span>
        ${st.mode === "team" ? `<span class="team-pill ${w.team === "B" ? "team-b" : "team-a"}">${teamName(w.team)}</span>` : ""}
        ${extra ? `<span class="wr-extra">${escapeHtml(extra)}</span>` : ""}
      </span>`;
    }).join("") + `</div>`;
  }

  function stageShell(st, round, timerHtml, bodyHtml) {
    const g = GAME_MAP[round.key] || { icon: "🎮", name: "게임", tag: "" };
    const ended = st.phase === "ended";
    const finalQuiz = (round.key === "ox" || round.key === "chosung" || round.key === "minority") && !!round.setComplete;
    const footer = `<div class="gs-foot ${finalQuiz ? "gs-final-foot" : ""}">${ended ? winnerStripHtml(round, st) : ""}${round.summary ? `<div class="gs-summary">${escapeHtml(round.summary)}</div>` : ""}</div>`;
    return `<div class="game-stage ${ended ? "gs-ended" : ""}" data-game="${round.key}">
      <div class="gs-top">
        <div class="gs-title"><span class="gs-ico">${g.icon}</span>${escapeHtml(g.name)}<span class="gs-chip">${escapeHtml(g.tag || "")}</span></div>
        ${timerHtml || ""}
      </div>
      <div class="gs-body">${bodyHtml}</div>
      ${footer}
    </div>`;
  }

  function renderWaiting(st) {
    const join = joinUrl();
    const titleHtml = escapeHtml(st.title).replace(/QR/g, "<em>QR</em>");
    return `<div class="stage-waiting">
      <div class="wait-live-badge">🟢 LIVE · <b>${st.connectedCount}</b>명 접속 중</div>
      <div class="wait-copy">
        <div class="live-eyebrow"><span class="live-dot"></span> 스마트폰으로 지금 참여하세요!</div>
        <h1 class="wait-title">${titleHtml}</h1>
        <p class="wait-sub">QR을 찍고 입장하면<br>무대 위에서 바로 게임이 시작됩니다!</p>
        <div class="wait-steps">
          <span class="wait-step"><b>1</b> 📷 QR 스캔</span>
          <span class="wait-step"><b>2</b> ✍️ 닉네임 입장</span>
          <span class="wait-step"><b>3</b> 🎮 게임 참여</span>
        </div>
      </div>
      <div class="wait-qr-card">
        <img src="${qrUrl(join)}" alt="참가 QR 코드">
        <div class="wait-qr-url">${escapeHtml(join)}</div>
        <div class="wait-qr-hint">📱 카메라로 QR을 비춰 주세요!</div>
      </div>
    </div>`;
  }

  function renderPreview(st) {
    const g = GAME_MAP[st.activeGame] || { icon: "🎮", name: "게임", desc: "", help: "", tag: "" };
    return `<div class="stage-preview">
      <div class="pv-hint">🎬 다음 게임 · 잠시만 기다려 주세요!</div>
      <div class="pv-icon">${g.icon}</div>
      <h1 class="pv-name">${escapeHtml(g.name)}</h1>
      <p class="pv-desc">${escapeHtml(g.desc)}</p>
      <p class="pv-desc" style="font-size:clamp(14px,1.35vw,20px);color:var(--muted)">${escapeHtml(g.help)}</p>
      <div class="pv-hint" style="background:rgba(255,216,77,.1);border-color:rgba(255,216,77,.35);color:#ffe99d">📱 관객은 QR로 입장 · <b>${st.connectedCount}</b>명 대기 중</div>
      <img class="pv-qr-mini" src="${qrUrl(joinUrl())}" alt="참가 QR">
    </div>`;
  }

  // 🖥 /host 시작 전 큰 안내판 — 데시벨 마이크 허용 / 폰 흔들기 센서 허용
  function renderIdleGuide(st, key) {
    const join = joinUrl();
    if (key === "decibel") {
      return `<div class="stage-idle-guide decibel-idle-guide" id="hostDecibelIdleGuide">
        <div class="sig-kicker">🎤 시작 전 준비 · 데시벨 배틀</div>
        <h1 class="sig-title">🎤 시작 전 마이크 허용 방법</h1>
        <div class="sig-steps">
          <div class="sig-step"><span class="sig-num">1</span><div><b>카톡으로 열었다면</b> 오른쪽 아래 <b class="sig-em">⋮ → 다른 브라우저로 열기</b> <span class="sig-sub">(Safari · Chrome)</span></div></div>
          <div class="sig-step"><span class="sig-num">2</span><div>폰 화면의 <b class="sig-em">[🎤 마이크 허용하기]</b> 버튼을 누르세요!</div></div>
          <div class="sig-step"><span class="sig-num">3</span><div>팝업이 뜨면 <b class="sig-ok">허용</b>을 누르면 준비 끝! <span class="sig-sub">📱 아이폰 Safari · 🤖 안드로이드 Chrome 공통</span></div></div>
        </div>
        <div class="sig-tip">안 되면 폰 화면의 <b>📢 버튼으로 소리치기</b>로 똑같이 참여! · 🔒 소리 크기(dB)만 측정하고 녹음·저장하지 않아요</div>
        <div class="sig-join"><span>📱 QR 입장</span><img src="${qrUrl(join)}" alt="참가 QR"><b>${st.connectedCount}명 접속 중</b></div>
      </div>`;
    }
    return `<div class="stage-idle-guide shake-idle-guide" id="hostShakeIdleGuide">
        <div class="sig-kicker">🥤 시작 전 준비 · 폰 흔들기 배틀</div>
        <h1 class="sig-title">📱 시작 전 흔들기 센서 켜기</h1>
        <div class="sig-steps">
          <div class="sig-step"><span class="sig-num">1</span><div>폰 화면의 <b class="sig-em">[📱 흔들기 센서 허용하기]</b> 버튼을 누르세요!</div></div>
          <div class="sig-step"><span class="sig-num">2</span><div><b>아이폰(Safari)</b>: 팝업에서 <b class="sig-ok">동작 및 방향 접근 허용</b> 선택 <span class="sig-sub">(안 뜨면 설정 → Safari → 동작 및 방향 접근)</span></div></div>
          <div class="sig-step"><span class="sig-num">3</span><div><b>카톡</b>은 오른쪽 아래 <b class="sig-em">⋮ → 다른 브라우저로 열기</b> · <b>안드로이드 Chrome</b>은 보통 자동 허용!</div></div>
        </div>
        <div class="sig-tip">센서가 안 되거나 PC라면 폰 화면의 <b>[🥤 흔들기!]</b> 버튼으로 똑같이 참여! · 🔒 움직임 세기만 잠깐 계산하고 저장하지 않아요</div>
        <div class="sig-join"><span>📱 QR 입장</span><img src="${qrUrl(join)}" alt="참가 QR"><b>${st.connectedCount}명 접속 중</b></div>
      </div>`;
  }

  // 흔들기 타이밍 큐 — 서버 startedAt 기준 결정적 스케줄을 로컬 시각으로 계산
  function shakeCueNow(r, now) {
    const pattern = (r && r.pattern) || [];
    const total = Number(r && r.patternTotalMs) || pattern.reduce(function (a, p) { return a + (Number(p.ms) || 0); }, 0);
    if (!pattern.length || total <= 0) return null;
    const start = Number(r.startedAt) || 0;
    const ends = Number(r.endsAt) || 0;
    if (now < start || now >= ends) return null;
    const el = now - start;
    const cyc = Math.floor(el / total) * total;
    const off = el % total;
    let acc = 0;
    for (let i = 0; i < pattern.length; i++) {
      const p = pattern[i];
      const ms = Number(p.ms) || 0;
      if (off < acc + ms) {
        const s = start + cyc + acc;
        return { k: p.k, s: s, e: s + ms };
      }
      acc += ms;
    }
    return null;
  }

  // ------------------------------------------------------------------ 🥤 폰 흔들기 TOP 5 달리기 트랙
  const SHAKE_RUNNER_ART = `<span class="runner-speed" aria-hidden="true"><i></i><i></i><i></i></span>` +
    `<div class="runner-inner"><svg class="runner-svg" viewBox="0 0 64 64" aria-hidden="true">` +
      `<ellipse class="rs-shadow" cx="31" cy="59" rx="14" ry="2.6"></ellipse>` +
      `<g class="rs-arm rs-arm-back"><path d="M34 26 L24 30 L17 25"></path></g>` +
      `<g class="rs-leg rs-leg-back"><path d="M29 38 L19 47 L10 49"></path></g>` +
      `<g class="rs-leg rs-leg-front"><path d="M30 38 L41 46 L46 57"></path></g>` +
      `<path class="rs-torso" d="M38 24 L30 39"></path>` +
      `<circle class="rs-head" cx="41" cy="15" r="7"></circle>` +
      `<path class="rs-band" d="M33 13 Q41 7 49 13"></path>` +
      `<g class="rs-arm rs-arm-front"><path d="M38 25 L48 29 L55 23"></path></g>` +
    `</svg></div>` +
    `<span class="runner-dust" aria-hidden="true"><i></i><i></i><i></i></span>` +
    `<span class="runner-brake" aria-hidden="true"><i></i><i></i><i></i></span>`;

  function shakeEntries(st, r) {
    const scores = r.scores || {}, shakes = r.shakes || {}, bad = r.bad || {};
    const pm = {};
    (st.players || []).forEach(function (p) { pm[p.id] = p; });
    const list = Object.keys(scores).map(function (cid) {
      const p = pm[cid];
      return {
        id: cid, name: p ? p.name : "참가자", demo: !!(p && p.demo),
        score: Number(scores[cid]) || 0, shakes: Number(shakes[cid]) || 0, bad: Number(bad[cid]) || 0,
      };
    });
    list.sort(function (a, b) {
      return (b.score - a.score) || (b.shakes - a.shakes) || String(a.id).localeCompare(String(b.id));
    });
    return list;
  }

  function shakeLaneProgress(score, maxScore) {
    const ratio = Math.max(0, Math.min(1, (Number(score) || 0) / Math.max(1, Number(maxScore) || 0)));
    return { left: 2 + ratio * 93, fill: ratio * 100 };
  }

  function shakePlayLaneHtml(e, rankIdx, leftPct, fillPct) {
    return `<div class="shake-lane-info">
        <span class="shake-lane-rank">${rankIdx + 1}</span>
        <span class="shake-lane-name">${e.demo ? "🤖 " : ""}${escapeHtml(e.name)}</span>
        <span class="shake-lane-score"><b class="sls-num">${e.score}</b>점</span>
        <span class="shake-lane-shakes">🥤 ${e.shakes}</span>
      </div>
      <div class="shake-road">
        <div class="shake-road-fill" style="width:${fillPct.toFixed(1)}%"></div>
        <span class="shake-finish-band" aria-hidden="true"></span>
        <div class="shake-runner" style="left:${leftPct.toFixed(2)}%">${SHAKE_RUNNER_ART}</div>
      </div>`;
  }

  function shakeEndedLaneHtml(w, i) {
    const medal = i === 0 ? "🥇" : (i === 1 ? "🥈" : (i === 2 ? "🥉" : (i === 3 ? "4️⃣" : "5️⃣")));
    return `<div class="shake-lane-info">
        <span class="shake-lane-medal">${medal}</span>
        <span class="shake-lane-name">${w.demo ? "🤖 " : ""}${escapeHtml(w.name || "참가자")}</span>
        <span class="shake-lane-score"><b class="sls-num">${w.score}</b>점</span>
        <span class="shake-lane-shakes">🥤 흔들기 ${w.shakes}회</span>
        ${w.bad ? `<span class="shake-lane-bad">🔴 ${w.bad}</span>` : ""}
      </div>
      <div class="shake-road ended">
        <div class="shake-road-fill" style="width:100%"></div>
        <span class="shake-finish-band" aria-hidden="true"></span>
        <div class="shake-runner finished" style="left:84%"><span class="runner-spark s1" aria-hidden="true">✨</span><span class="runner-spark s2" aria-hidden="true">🎉</span>${SHAKE_RUNNER_ART}</div>
      </div>`;
  }

  function shakePlayingBody(st, r, now) {
    const diff = (r.shakeDifficulty === "하" || r.shakeDifficulty === "상") ? r.shakeDifficulty : "중";
    const info = shakeDiffInfo(diff);
    const entries = shakeEntries(st, r);
    const top5 = entries.slice(0, 5);
    const top = entries[0] || { score: 0, name: "—" };
    const maxScore = Math.max(1, top.score || 0);
    const cueLabels = {
      go: ["🟢 지금 흔들어!", "흔들면 +1!"],
      hold: ["🟡 잠깐 멈춰!", "지금은 0점 — 잠시 쉬어요"],
      fever: ["⚡ 피버 타임! 2배!", "흔들면 +2!!"],
      freeze: ["🔴 멈춰! (FREEZE)", "흔들면 −2! 꼭 멈추세요!"],
    };
    let heroCue = "ready", heroLabel = "박자 준비…", heroSub = "무대와 폰 화면의 같은 박자에 맞춰!", heroFill = 0;
    if (st.phase === "countdown") {
      heroLabel = diff === "하" ? "🥤 자유롭게 흔드세요!" : "곧 시작! 박자를 맞춰요!";
      heroSub = "3 → 2 → 1 → START!";
    } else if (diff === "하") {
      heroCue = "free"; heroLabel = "🥤 자유롭게 흔드세요!"; heroSub = "언제 흔들어도 +1!";
      const span = Math.max(1, r.endsAt - r.startedAt);
      heroFill = Math.max(0, Math.min(100, ((now - r.startedAt) / span) * 100));
    } else {
      const cueNow = shakeCueNow(r, now);
      if (cueNow) {
        heroCue = cueNow.k;
        const lb = cueLabels[cueNow.k] || ["…", ""];
        heroLabel = lb[0]; heroSub = lb[1];
        const span = Math.max(1, cueNow.e - cueNow.s);
        heroFill = Math.max(0, Math.min(100, ((now - cueNow.s) / span) * 100));
      }
    }
    // 레인 고정 배정 — 진행 중에는 주자 DOM 을 유지해 달리기 모션·추월 transition 이 끊기지 않는다.
    shakeStage.lanes = [null, null, null, null, null];
    shakeStage.prev = {};
    top5.forEach(function (e, i) { shakeStage.lanes[i] = e.id; shakeStage.prev[e.id] = e.score; });
    const lanesHtml = shakeStage.lanes.map(function (cid, li) {
      const e = cid ? top5.find(function (x) { return x.id === cid; }) : null;
      if (!e) return `<div class="shake-lane empty" data-lane="${li}" data-cid=""></div>`;
      const rankIdx = top5.indexOf(e);
      const prog = shakeLaneProgress(e.score, maxScore);
      return `<div class="shake-lane ${rankIdx === 0 ? "leader" : ""}" data-lane="${li}" data-cid="${escapeHtml(String(cid))}">${shakePlayLaneHtml(e, rankIdx, prog.left, prog.fill)}</div>`;
    }).join("");
    return `<div class="shake-arena" id="gsShakeArena" data-cue="${heroCue}" data-diff="${diff}">
        <div class="shake-hero" id="gsShakeHero" data-diff="${diff}" data-cue="${heroCue}">
          <div class="shake-cue-badge" id="gsShakeCue">${heroLabel}</div>
          <div class="shake-hero-side">
            <div class="shake-cue-sub" id="gsShakeCueSub">${heroSub}</div>
            <div class="shake-beat-bar"><div class="shake-beat-fill" id="gsShakeBeatFill" style="width:${heroFill.toFixed(1)}%"></div></div>
          </div>
        </div>
        <div class="shake-race-head">
          <span class="sr-title">🏁 실시간 TOP 5 레이스</span>
          <span class="sr-meta">🎯 난이도 ${escapeHtml(info.name)} · ⏱ ${r.duration}초 · 최고 <b id="gsShakeTopScore">${top.score || 0}</b>점 · <span id="gsShakeTopName">${escapeHtml(top.name || "—")}</span></span>
        </div>
        <div class="shake-race" id="gsShakeRace"><div class="shake-lanes" id="gsShakeLanes">${lanesHtml}</div></div>
      </div>`;
  }

  function shakeEndedBody(st, r, now) {
    const diff = (r.shakeDifficulty === "하" || r.shakeDifficulty === "상") ? r.shakeDifficulty : "중";
    const pm = {};
    (st.players || []).forEach(function (p) { pm[p.id] = p; });
    const winners = (r.winners || []).slice(0, 5).map(function (w) {
      const p = pm[w.clientId];
      return {
        id: w.clientId, name: w.name, demo: !!(p && p.demo),
        score: Number(w.score) || 0, shakes: Number(w.shakes) || 0, bad: Number(w.bad) || 0,
      };
    });
    const totalShakes = winners.reduce(function (a, w) { return a + w.shakes; }, 0);
    const lanesHtml = winners.length
      ? winners.map(function (w, i) {
          return `<div class="shake-lane ended ${i === 0 ? "champion" : ""}" data-lane="${i}" data-cid="${escapeHtml(String(w.id))}">${shakeEndedLaneHtml(w, i)}</div>`;
        }).join("")
      : `<div class="shake-race-empty">😅 아무도 흔들지 않았어요!<small>다음에는 폰을 흔들어 점수를 쌓아 보세요!</small></div>`;
    const title = winners.length > 1 ? `🏁 결승선 통과! 최종 1~${winners.length}등` : "🏁 결승선 통과!";
    return `<div class="shake-arena ended" id="gsShakeArena" data-cue="ended" data-diff="${diff}">
        <div class="shake-race-head ended">
          <span class="sr-title">${title}</span>
          <span class="sr-meta">🎯 난이도 ${escapeHtml(diff)} · ⏱ ${r.duration}초${winners.length ? ` · 🥤 흔들기 합계 ${totalShakes}회` : ""}</span>
        </div>
        <div class="shake-race" id="gsShakeRace"><div class="shake-lanes" id="gsShakeLanes">${lanesHtml}</div></div>
      </div>`;
  }

  function shakePulseLane(laneEl) {
    if (laneEl._pulseTimer) clearTimeout(laneEl._pulseTimer);
    laneEl.classList.remove("gain");
    void laneEl.offsetWidth;
    laneEl.classList.add("gain");
    laneEl._pulseTimer = setTimeout(function () { laneEl.classList.remove("gain"); laneEl._pulseTimer = 0; }, 520);
  }

  function patchShakePlaying(st, r) {
    const lanesEl = document.getElementById("gsShakeLanes");
    if (!lanesEl) return;
    const entries = shakeEntries(st, r);
    const top5 = entries.slice(0, 5);
    const topIds = top5.map(function (e) { return e.id; });
    const lanes = shakeStage.lanes;
    for (let i = 0; i < 5; i += 1) {
      if (lanes[i] && topIds.indexOf(lanes[i]) < 0) lanes[i] = null;
    }
    top5.forEach(function (e) {
      if (lanes.indexOf(e.id) >= 0) return;
      let li = lanes.indexOf(null);
      if (li < 0) li = 4;
      lanes[li] = e.id;
    });
    Object.keys(shakeStage.prev).forEach(function (cid) { if (topIds.indexOf(cid) < 0) delete shakeStage.prev[cid]; });
    const top = top5[0] || { score: 0, name: "—" };
    const maxScore = Math.max(1, top.score || 0);
    const topScoreEl = document.getElementById("gsShakeTopScore");
    if (topScoreEl && topScoreEl.textContent !== String(top.score || 0)) topScoreEl.textContent = String(top.score || 0);
    const topNameEl = document.getElementById("gsShakeTopName");
    if (topNameEl && topNameEl.textContent !== (top.name || "—")) topNameEl.textContent = top.name || "—";
    for (let li = 0; li < 5; li += 1) {
      const laneEl = lanesEl.querySelector('.shake-lane[data-lane="' + li + '"]');
      if (!laneEl) continue;
      const cid = lanes[li];
      if (!cid) {
        if (laneEl.dataset.cid) {
          laneEl.dataset.cid = "";
          laneEl.className = "shake-lane empty";
          laneEl.innerHTML = "";
        }
        continue;
      }
      const e = top5.find(function (x) { return x.id === cid; });
      if (!e) continue;
      const rankIdx = top5.indexOf(e);
      const prog = shakeLaneProgress(e.score, maxScore);
      if (laneEl.dataset.cid !== cid) {
        // 새로 TOP 5에 들어온 주자 — 현재 위치에서 새로 그려 이어 달리게 한다.
        laneEl.dataset.cid = cid;
        laneEl.className = "shake-lane " + (rankIdx === 0 ? "leader" : "");
        laneEl.innerHTML = shakePlayLaneHtml(e, rankIdx, prog.left, prog.fill);
      } else {
        laneEl.classList.toggle("leader", rankIdx === 0);
        const rankEl = laneEl.querySelector(".shake-lane-rank");
        if (rankEl && rankEl.textContent !== String(rankIdx + 1)) rankEl.textContent = String(rankIdx + 1);
        const nameEl = laneEl.querySelector(".shake-lane-name");
        const nm = (e.demo ? "🤖 " : "") + e.name;
        if (nameEl && nameEl.textContent !== nm) nameEl.textContent = nm;
        const numEl = laneEl.querySelector(".sls-num");
        if (numEl && numEl.textContent !== String(e.score)) numEl.textContent = String(e.score);
        const shEl = laneEl.querySelector(".shake-lane-shakes");
        if (shEl && shEl.textContent !== ("🥤 " + e.shakes)) shEl.textContent = "🥤 " + e.shakes;
        const runnerEl = laneEl.querySelector(".shake-runner");
        if (runnerEl) {
          const nl = prog.left.toFixed(2) + "%";
          if (runnerEl.style.left !== nl) runnerEl.style.left = nl;
        }
        const fillEl = laneEl.querySelector(".shake-road-fill");
        if (fillEl) fillEl.style.width = prog.fill.toFixed(1) + "%";
      }
      const prev = shakeStage.prev[cid];
      if (prev != null && e.score > prev) shakePulseLane(laneEl);
      shakeStage.prev[cid] = e.score;
    }
  }

  function renderShakeStage(st, r, now, timerHtml) {
    const ended = st.phase === "ended";
    const sig = st.activeGame + "|" + st.phase + "|" + String(r.startedAt || 0) + "|" + String(r.shakeDifficulty || "중");
    const hasDom = !!document.getElementById("gsShakeArena");
    if (sig !== shakeStage.sig || !hasDom) {
      shakeStage.sig = sig;
      shakeStage.lanes = [null, null, null, null, null];
      shakeStage.prev = {};
      setStageHtml(stageShell(st, r, timerHtml, ended ? shakeEndedBody(st, r, now) : shakePlayingBody(st, r, now)));
      if (ended) {
        // 🏁 결승선 돌파 스퍼트 — 시작 위치에서 체크무늬 결승선으로 짧게 질주
        requestAnimationFrame(function () {
          requestAnimationFrame(function () {
            const runners = document.querySelectorAll("#gsShakeArena .shake-runner.finished");
            runners.forEach(function (el) { el.style.left = "95%"; });
          });
        });
      }
    }
    if (!ended) patchShakePlaying(st, r);
  }

  function renderHostStage() {
    if (!state) return;
    if (lottoRaf) { cancelAnimationFrame(lottoRaf); lottoRaf = 0; lottoCanvasState = null; }
    if (state.activeGame !== "shake") shakeStage.sig = "";

    if (!state.activeGame) {
      setStageHtml(renderWaiting(state));
      return;
    }
    if (state.phase === "idle" || !state.round || state.round.preview) {
      if (state.activeGame === "decibel" || state.activeGame === "shake") setStageHtml(renderIdleGuide(state, state.activeGame));
      else setStageHtml(renderPreview(state));
      return;
    }
    const st = state;
    const r = state.round;
    const now = serverNow();
    const key = r.key;
    let timerHtml = "";
    let bodyHtml = "";

    // Default timer (host ticker updates the text between broadcasts)
    function defaultTimer() {
      if (st.phase === "ended") return `<span class="gs-timer" style="color:var(--muted)">종료</span>`;
      if (st.phase === "countdown") return `<span class="gs-timer" style="color:var(--cyan)">3초 후 시작</span>`;
      return timerSpan(r, formatSec(Math.max(0, (r.endsAt - now) / 1000)));
    }

    if (key === "clicker") {
      timerHtml = defaultTimer();
      const rows = (r.rows || []).slice(0, 9);
      const max = Math.max(1, ...rows.map(function (x) { return x.count; }));
      const cdiff = clickerDiffInfo(r.clickerDifficulty || "중");
      bodyHtml = `<div class="clicker-meta-row"><span class="clicker-diff-tag">🎯 난이도 ${escapeHtml(cdiff.label)}</span><span class="clicker-cap-tag">∞ 터치 제한 없음</span></div>
        <div class="gs-center"><div class="clicker-hero">${max}<small>최고 클릭 수</small></div></div>
        <div class="bar-board">${rows.length ? rows.map(function (x) {
          return `<div class="bar-row">
            <div class="br-name">${escapeHtml(x.name)} <span class="team-pill ${x.team === "B" ? "team-b" : "team-a"}">${teamName(x.team)}</span></div>
            <div class="br-track"><div class="br-fill" style="width:${Math.max(3, Math.round(x.count / max * 100))}%"></div></div>
            <div class="br-val">${x.count}회</div>
          </div>`;
        }).join("") : `<div class="empty-note">아직 클릭 기록이 없어요!</div>`}</div>`;
    }

    else if (key === "ox") {
      timerHtml = defaultTimer();
      const revealed = r.revealed;
      const correct = r.answer;
      const isFinal = !!r.setComplete;
      const oxMeta = (r.category || r.deckPos || r.level) ? `<div class="ox-meta">${r.category ? `<span class="ox-cat-badge">${escapeHtml(r.category)}</span>` : ""}${r.level ? `<span class="ox-level-badge lv-${r.level}">난이도 ${r.level}</span>` : ""}${r.deckPos ? `<span class="ox-deck-badge">${r.deckPos}/${r.deckTotal || 10} 문제</span>` : ""}</div>` : "";
      const ranking = (st.oxRanking || []).slice(0, 5);
      const granted = r.pointsAwarded || {};
      const anyPts = (st.oxRanking || []).some(function (x) { return Number(x.points || 0) > 0; });
      const setMeta = r.deckTotal ? `세트 ${r.deckPos || 0}/${r.deckTotal} 문제 · 누적 ${Number(st.oxRoundsPlayed) || 0}문제` : `누적 ${Number(st.oxRoundsPlayed) || 0}문제`;
      const medal = function (i) { return i === 0 ? "🥇" : (i === 1 ? "🥈" : (i === 2 ? "🥉" : String(i + 1))); };
      const ordRows = r.correctOrder || [];
      const ordMap = {};
      ordRows.forEach(function (o) { ordMap[o.clientId] = o; });
      const rankRows = (anyPts || revealed)
        ? ranking.map(function (x, i) {
            const gain = revealed ? Number(granted[x.clientId] || 0) : 0;
            const o = ordMap[x.clientId];
            return `<div class="orr-row ${i === 0 ? "top" : ""} ${x.demo ? "demo" : ""}">
              <span class="orr-rank">${medal(i)}</span>
              <span class="orr-name">${x.demo ? "🤖 " : ""}${escapeHtml(x.name)}</span>
              ${o ? `<span class="orr-order">${o.order}번째 · ${(Number(o.responseMs || 0) / 1000).toFixed(1)}초</span>` : ""}
              ${revealed ? `<span class="orr-gain ${gain > 0 ? "plus" : "zero"}">${gain > 0 ? "+" + gain + "P" : "+0P"}</span>` : ""}
              <b class="orr-total">${Number(x.points || 0)}<small>P</small></b>
            </div>`;
          }).join("")
        : `<div class="orr-empty">아직 OX 포인트 기록이 없어요 · 먼저 정답을 맞히면 +150P!</div>`;
      if (isFinal) {
        const finalRows = ranking.length ? ranking.map(function (x, i) {
          return `<div class="orr-row final-row ${i === 0 ? "top" : ""} ${x.demo ? "demo" : ""}">
            <span class="orr-rank">${medal(i)}</span>
            <span class="orr-name">${x.demo ? "🤖 " : ""}${escapeHtml(x.name)}</span>
            <span class="orr-correct">정답 <b>${Number(x.correct || 0)}</b>개</span>
            <b class="orr-total">${Number(x.points || 0)}<small>P</small></b>
          </div>`;
        }).join("") : `<div class="orr-empty">이번 세트에 참가한 사람이 없어요.</div>`;
        bodyHtml = `<div class="gs-center gs-ox-center gs-final-mode">
            ${oxMeta}
            <div class="gs-final-kicker">🏁 ${r.deckTotal || 10}문제 세트 완료</div>
            <div class="gs-final-title">🏆 OX 퀴즈 최종 1~5등</div>
            <div class="ox-rank-board final-rank-board" id="gsOxRankBoard">
              <div class="orb-head"><span>🏆 OX 최종 1~5등 <small>OX 포인트 순위</small></span><span class="orb-meta">${setMeta}</span></div>
              <div class="orb-rows">${finalRows}</div>
              <div class="orb-foot">${ranking.length < 5 ? `참가자 ${ranking.length}명 기준 최종 순위` : `참가자 ${ranking.length}명 최종 순위`}${revealed ? ` · 마지막 문제 정답 ${correct === "X" ? "❌ X" : "⭕ O"}` : ""}</div>
            </div>
            <div class="gs-setdone-banner">🏁 ${r.deckTotal || 10}문제 세트 완료! 새 세트는 <b>🔄 새 세트 시작</b>으로 10문제 다시 시작!</div>
          </div>`;
      } else {
        const orderLine = revealed && ordRows.length ? `<div class="ox-order-line">${ordRows.slice(0, 5).map(function (o) {
          const p = (st.players || []).find(function (x) { return x.id === o.clientId; });
          return `<span class="ool-chip"><b>${o.order}번째</b> ${p ? escapeHtml(p.name) : escapeHtml(o.name || "참가자")} +${Number(o.points || 0)}P · ${(Number(o.responseMs || 0) / 1000).toFixed(1)}초</span>`;
        }).join("")}</div>` : "";
        bodyHtml = `<div class="gs-center gs-ox-center">
            ${oxMeta}
            <p class="ox-question">${escapeHtml(r.question)}</p>
            <div class="ox-grid">
              ${["O", "X"].map(function (ch) {
                const isCorrect = revealed && correct === ch;
                const isWrong = revealed && correct !== ch;
                const cnt = (r.counts && r.counts[ch]) || 0;
                return `<div class="ox-side ${ch === "O" ? "o" : "x"} ${isCorrect ? "correct" : ""} ${isWrong ? "wrong" : ""}">
                  <div class="mark">${ch === "O" ? "⭕" : "❌"}</div>
                  <div class="cnt">${cnt}명</div>
                </div>`;
              }).join("")}
            </div>
            <div class="reaction-sub">${revealed ? `정답은 ${correct}! 정답자 ${r.correctCount != null ? r.correctCount : Object.values(r.answers || {}).filter(function (a) { return a.correct; }).length}명` : `제출 ${r.answeredCount}명 · 정답을 기다리는 중…`}</div>
            ${orderLine}
            ${revealed && r.explain ? `<div class="ox-explain-box"><span class="oeb-tag">💡 해설</span><span class="oeb-text">${escapeHtml(r.explain)}</span></div>` : ""}
            ${revealed && r.autoNextAt ? `<div class="gs-autonext-banner" data-at="${r.autoNextAt}">⏭️ 자동 다음 문제 <b id="gsOxAutoNext">${Math.max(0, (r.autoNextAt - now) / 1000).toFixed(1)}</b>초 후 시작!</div>` : ""}
            ${revealed && !r.autoNextAt && r.hasNext ? `<div class="gs-manualnext-banner">⏭️ 다음 문제 대기 중 · 아래 <b>▶ 다음 문제 (${r.nextPos || ((r.deckPos || 0) + 1)}/${r.deckTotal || 10})</b> 버튼을 누르세요!</div>` : ""}
            <div class="ox-rank-board" id="gsOxRankBoard">
              <div class="orb-head"><span>🏆 OX 포인트 순위 <small>TOP 5</small></span><span class="orb-meta">${setMeta}</span></div>
              <div class="orb-rows">${rankRows}</div>
            </div>
          </div>`;
      }
    }

    else if (key === "chosung") {
      timerHtml = defaultTimer();
      const subs = Object.entries(r.submissions || {}).sort(function (a, b) { return b[1].at - a[1].at; }).slice(0, 8);
      const csFinal = !!r.setComplete;
      const csMeta = (r.category || r.deckPos || r.level) ? `<div class="ox-meta">${r.category ? `<span class="ox-cat-badge">${escapeHtml(r.category)}</span>` : ""}${r.level ? `<span class="ox-level-badge lv-${r.level}">난이도 ${r.level}</span>` : ""}${r.deckPos ? `<span class="ox-deck-badge">${r.deckPos}/${r.deckTotal || 10} 문제</span>` : ""}</div>` : "";
      const csRanking = (st.chosungRanking || []).slice(0, 5);
      const csGranted = r.pointsAwarded || {};
      const csAnyPts = (st.chosungRanking || []).some(function (x) { return Number(x.points || 0) > 0; });
      const csSetMeta = r.deckTotal ? `세트 ${r.deckPos || 0}/${r.deckTotal || 10} 문제 · 누적 ${Number(st.chosungRoundsPlayed) || 0}문제` : `누적 ${Number(st.chosungRoundsPlayed) || 0}문제`;
      const csMedal = function (i) { return i === 0 ? "🥇" : (i === 1 ? "🥈" : (i === 2 ? "🥉" : String(i + 1))); };
      const csOrdMap = {};
      (r.correctOrder || []).forEach(function (o) { csOrdMap[o.clientId] = o; });
      const csRankRows = (csAnyPts || r.revealed)
        ? csRanking.map(function (x, i) {
            const gain = r.revealed ? Number(csGranted[x.clientId] || 0) : 0;
            return `<div class="orr-row ${i === 0 ? "top" : ""} ${x.demo ? "demo" : ""}">
              <span class="orr-rank">${csMedal(i)}</span>
              <span class="orr-name">${x.demo ? "🤖 " : ""}${escapeHtml(x.name)}</span>
              ${r.revealed ? `<span class="orr-gain ${gain > 0 ? "plus" : "zero"}">${gain > 0 ? "+" + gain + "P" : "+0P"}</span>` : ""}
              <b class="orr-total">${Number(x.points || 0)}<small>P</small></b>
            </div>`;
          }).join("")
        : `<div class="orr-empty">아직 초성 포인트 기록이 없어요 · 빠른 정답 1위 +150P!</div>`;
      if (csFinal) {
        const csFinalRows = csRanking.length ? csRanking.map(function (x, i) {
          return `<div class="orr-row final-row ${i === 0 ? "top" : ""} ${x.demo ? "demo" : ""}">
            <span class="orr-rank">${csMedal(i)}</span>
            <span class="orr-name">${x.demo ? "🤖 " : ""}${escapeHtml(x.name)}</span>
            <span class="orr-correct">정답 <b>${Number(x.correct || 0)}</b>개</span>
            <b class="orr-total">${Number(x.points || 0)}<small>P</small></b>
          </div>`;
        }).join("") : `<div class="orr-empty">이번 세트에 참가한 사람이 없어요.</div>`;
        bodyHtml = `<div class="gs-center gs-ox-center gs-final-mode">
            ${csMeta}
            <div class="gs-final-kicker">🏁 ${r.deckTotal || 10}문제 세트 완료</div>
            <div class="gs-final-title">🏆 초성 퀴즈 최종 1~5등</div>
            <div class="ox-rank-board final-rank-board" id="gsChosungRankBoard">
              <div class="orb-head"><span>🏆 초성 최종 1~5등 <small>초성 포인트 순위</small></span><span class="orb-meta">${csSetMeta}</span></div>
              <div class="orb-rows">${csFinalRows}</div>
              <div class="orb-foot">${csRanking.length < 5 ? `참가자 ${csRanking.length}명 기준 최종 순위` : `참가자 ${csRanking.length}명 최종 순위`}${r.revealed && r.answer ? ` · 마지막 문제 정답 <b>${escapeHtml(r.answer)}</b>` : ""}</div>
            </div>
            <div class="gs-setdone-banner">🏁 ${r.deckTotal || 10}문제 세트 완료! 새 세트는 <b>🔄 새 세트 시작</b>으로 10문제 다시 시작!</div>
          </div>`;
      } else {
        bodyHtml = `<div class="gs-center gs-ox-center">
            ${csMeta}
            <div class="chosung-chars">${escapeHtml(r.chosung)}</div>
            ${r.hint ? `<div class="chosung-hint">💡 ${escapeHtml(r.hint)}</div>` : ""}
            ${r.revealed ? `<div class="chosung-answer-box">정답: ${escapeHtml(r.answer || "")}</div>` : `<div class="reaction-count">제출 <b>${r.submittedCount}</b>명 · 정답 <b>${r.correctCount}</b>명</div>`}
            <div class="feed-row">${subs.map(function (it) {
              const cid = it[0], sub = it[1];
              const p = (st.players || []).find(function (x) { return x.id === cid; });
              const gain = r.revealed ? Number(csGranted[cid] || 0) : 0;
              return `<span class="feed-chip ${sub.correct ? "ok" : ""}">${p ? escapeHtml(p.name) : "참가자"}: ${escapeHtml(sub.text)} ${sub.correct ? (r.revealed ? "✓ +" + gain + "P" : "✓") : "…"}</span>`;
            }).join("")}</div>
            ${r.revealed && r.autoNextAt ? `<div class="gs-autonext-banner" data-at="${r.autoNextAt}">⏭️ 자동 다음 문제 <b id="gsChosungAutoNext">${Math.max(0, (r.autoNextAt - now) / 1000).toFixed(1)}</b>초 후 시작!</div>` : ""}
            ${r.revealed && !r.autoNextAt && r.hasNext ? `<div class="gs-manualnext-banner">⏭️ 다음 문제 대기 중 · 아래 <b>▶ 다음 문제 (${r.nextPos || ((r.deckPos || 0) + 1)}/${r.deckTotal || 10})</b> 버튼을 누르세요!</div>` : ""}
            <div class="ox-rank-board" id="gsChosungRankBoard">
              <div class="orb-head"><span>🏆 초성 포인트 순위 <small>TOP 5</small></span><span class="orb-meta">${csSetMeta}</span></div>
              <div class="orb-rows">${csRankRows}</div>
            </div>
          </div>`;
      }
    }

    else if (key === "lucky") {
      const cands = r.candidates || [];
      const totalW = r.totalWinners || 1;
      const revealed = r.winners || [];
      const ended = st.phase === "ended";
      const revTimes = r.revealTimes || [];
      const newestIdx = revealed.length - 1;
      const newestAt = newestIdx >= 0 ? (r.startedAt || 0) + Number(revTimes[newestIdx] != null ? revTimes[newestIdx] : 0) : 0;
      const newestAge = newestIdx >= 0 ? serverNow() - newestAt : 1e9;
      const justDrawn = newestIdx >= 0 && newestAge >= -50 && newestAge < 1300;
      timerHtml = ended
        ? `<span class="gs-timer" style="color:var(--muted)">완료</span>`
        : `<span class="gs-timer" style="color:var(--pink-2)">🎱 ${revealed.length}/${totalW} 추첨</span>`;
      bodyHtml = `<div class="lotto-stage">
          <div class="lotto-machine">
            <div class="lotto-drum-frame"><canvas id="lottoDrumCanvas" width="900" height="800"></canvas></div>
            <div class="lotto-title-chip">🎱 로또 추첨기 가동 중! <b>${cands.length}명</b> 참가</div>
            <div class="lotto-drum-caption">${ended ? "추첨 완료! 당첨 공을 확인하세요 🎉" : (revealed.length < totalW ? "공이 섞이는 중… 두구두구! <b>다음 당첨 공</b>을 기다려 주세요" : "당첨 공이 모두 나왔어요! 🎉")}</div>
          </div>
          <div class="lotto-tray-wrap">
            <div class="small muted" style="font-weight:800">🏆 당첨 공 트레이</div>
            <div class="lotto-tray">
              ${Array.from({ length: totalW }, function (_, i) {
                const w = revealed[i];
                if (w) {
                  const num = w.drawNumber != null ? w.drawNumber : "?";
                  return `<div class="lotto-slot revealed${justDrawn && i === newestIdx ? " just-drawn" : ""}">
                    <span class="ls-place">${i + 1}</span>
                    ${justDrawn && i === newestIdx ? `<span class="ls-burst" aria-hidden="true"></span>` : ""}
                    ${Q.lottoNameBallHtml(num, w.name, "winner", "clamp(88px, 8.6vw, 128px)")}
                    <div class="ls-info">
                      <div class="ls-name">${escapeHtml(w.name)}</div>
                      <div class="ls-sub">${st.mode === "team" ? teamName(w.team) + " · " : ""}럭키 드로우 당첨${ended ? " · 추첨 완료" : " · 방금 배출!"}</div>
                    </div>
                  </div>`;
                }
                return `<div class="lotto-slot">
                  <span class="ls-place">${i + 1}</span>
                  <span class="ls-ball-empty">?</span>
                  <div class="ls-info">
                    <div class="ls-name">두구두구…</div>
                    <div class="ls-sub">다음 당첨 공을 뽑는 중!</div>
                  </div>
                </div>`;
              }).join("")}
            </div>
            <div class="small muted" style="text-align:center">추첨기 안에는 참가자의 <b>입장명</b>이 적힌 로또 공이 들어가요. 당첨 공이 나오면 바로 당첨!</div>
          </div>
        </div>`;
      setTimeout(function () { if (state && state.activeGame === "lucky") mountLottoDrum(state, r); }, 0);
    }

    else if (key === "balloon") {
      timerHtml = defaultTimer();
      const team = r.teamMode;
      const pumps = r.pumps || {};
      const pumpers = Object.entries(pumps).filter(function (it) { return it[1] > 0; })
        .sort(function (a, b) { return b[1] - a[1]; }).slice(0, 8);
      const pumpChips = `<div class="balloon-top-pumpers">${pumpers.map(function (it) {
        const p = (st.players || []).find(function (x) { return x.id === it[0]; });
        return `<span class="feed-chip">${p ? escapeHtml(p.name) : "참가자"} · ${it[1]}펌프</span>`;
      }).join("")}</div>`;
      if (team) {
        const pa = Math.round(r.pressure.A || 0), pb = Math.round(r.pressure.B || 0);
        const isEnded = st.phase === "ended";
        function col(t, val) {
          const cls = t === "A" ? "team-a" : "team-b";
          const scale = 0.82 + (val / 100) * 0.32;
          const popped = r.popped && r.poppedTeam === t;
          return `<div class="balloon-col ${cls}">
            <div class="balloon-name ${cls}">${teamName(t)} ${isEnded && r.winningTeam === t ? "🏆" : ""}</div>
            <div class="balloon-visual" style="transform:scale(${isEnded && !popped && val > 0 ? scale : 1})">
              <div class="balloon-body"></div><div class="balloon-string"></div>
              ${popped ? `<div class="balloon-pop-flash">💥 팡!</div>` : ""}
            </div>
            <div class="balloon-pressure-big">${val}%</div>
            <div class="balloon-gauge"><div class="bg-fill" style="width:${val}%"></div><div class="bg-num">${val}%</div></div>
          </div>`;
        }
        bodyHtml = `<div class="balloon-arena">${col("A", pa)}<div style="font-family:var(--display);font-size:clamp(24px,3vw,52px);color:var(--muted)">VS</div>${col("B", pb)}</div>
          <div class="small muted" style="text-align:center">💡 펌프질로 상대 팀보다 먼저 100%를 채우세요! <b style="color:var(--yellow)">${r.duration}초</b> 제한시간</div>
          ${pumpChips}`;
      } else {
        const val = Math.round(r.pressure.ALL || 0);
        const scale = 0.84 + (val / 100) * 0.34;
        const popped = r.popped;
        bodyHtml = `<div class="balloon-arena" style="flex-direction:column">
            <div class="balloon-col">
              <div class="balloon-name">🎈 함께 터뜨려요!</div>
              <div class="balloon-visual" style="transform:scale(${popped ? 0.8 : scale})">
                <div class="balloon-body"></div><div class="balloon-string"></div>
                ${popped ? `<div class="balloon-pop-flash">💥 팡!</div>` : ""}
              </div>
              <div class="balloon-pressure-big">${val}%</div>
              <div class="balloon-gauge"><div class="bg-fill" style="width:${val}%"></div><div class="bg-num">${val}%</div></div>
            </div>
            ${pumpChips}
          </div>`;
      }
    }

    else if (key === "reaction") {
      const ended = st.phase === "ended";
      if (st.phase === "playing" && now < r.hideAt) {
        timerHtml = `<span class="gs-timer" id="gsReactionTimer">${((now - r.startedAt) / 1000).toFixed(2)}초</span>`;
        bodyHtml = `<div class="reaction-visual">
            <div class="reaction-emoji">👀</div>
            <div class="reaction-big" id="gsReactionBig">${((now - r.startedAt) / 1000).toFixed(2)}</div>
            <div class="reaction-sub">잘 보고 계세요! <b>잠시 후 타이머가 사라집니다</b></div>
          </div>`;
      } else if (st.phase === "playing") {
        timerHtml = `<span class="gs-timer" style="color:var(--muted);font-size:clamp(20px,2.4vw,38px)">🙈 숨김</span>`;
        bodyHtml = `<div class="reaction-visual">
            <div class="reaction-emoji">🙈</div>
            <div class="reaction-big">타이머 숨김!</div>
            <div class="reaction-sub">지금부터 <b>10.00초</b>라고 생각될 때 STOP을 누르세요!</div>
            <div class="reaction-count">STOP 제출 <b>${r.stoppedCount || 0}</b>명</div>
          </div>`;
      } else {
        timerHtml = `<span class="gs-timer" style="color:var(--muted)">종료</span>`;
        const stops = Object.entries(r.stops || {}).map(function (it) {
          const p = (st.players || []).find(function (x) { return x.id === it[0]; });
          return { name: p ? p.name : "참가자", team: p ? p.team : "A", elapsed: it[1].elapsed, diff: it[1].diff };
        }).sort(function (a, b) { return a.diff - b.diff; }).slice(0, 8);
        bodyHtml = `<div class="reaction-visual">
            <div class="reaction-emoji">⏱️</div>
            <div class="reaction-result-grid">${stops.map(function (s, i) {
              return `<span class="winner-pill rank-${i + 1}"><span class="rank">${i + 1}</span>${escapeHtml(s.name)} <span class="wr-extra">${(s.elapsed / 1000).toFixed(2)}초 · 오차 ${(s.diff / 1000).toFixed(3)}초</span></span>`;
            }).join("") || `<div class="empty-note">STOP 기록이 없어요.</div>`}</div>
          </div>`;
      }
      reactionRenderedFor = st.phase === "playing" ? String(r.startedAt) + (now >= r.hideAt ? "-hidden" : "-shown") : null;
    }

    else if (key === "stroop") {
      timerHtml = defaultTimer();
      const rows = (r.rows || []).slice(0, 10);
      const sdiff = stroopDiffInfo(r.stroopDifficulty || "중");
      const penaltySec = (Number(r.penaltyMs) || 1000) / 1000;
      bodyHtml = `<div class="stroop-meta-row"><span class="clicker-diff-tag">🎯 난이도 ${escapeHtml(sdiff.label)}</span><span class="clicker-cap-tag">오답당 +${penaltySec}초</span></div>
        <div class="stroop-grid">
        ${rows.length ? rows.map(function (x) {
          return `<div class="stroop-row">
            <div class="sr-name">${escapeHtml(x.name)}</div>
            <div class="stroop-dots">${Array.from({ length: r.total }, function (_, i) { return `<span class="${i < x.progress ? "done" : ""}"></span>`; }).join("")}</div>
            <div class="sr-time">${x.finished ? (x.finishMs / 1000).toFixed(2) + "초" : x.progress + "/" + r.total}</div>
            <div class="sr-wrong">${x.wrong ? "✗" + x.wrong : ""}</div>
          </div>`;
        }).join("") : `<div class="empty-note">참가자가 없어요.</div>`}
        <div class="small muted" style="text-align:center;margin-top:4px">글자의 <b>뜻</b>이 아니라 <b>글자 색</b>과 같은 버튼을 누르세요! · ${r.total}문제 완주 + 오답 1개당 ${penaltySec}초</div>
      </div>`;
    }

    else if (key === "race") {
      timerHtml = defaultTimer();
      const lanes = [0, 1, 2, 3, 4, 5];
      const winnerIds = new Set((r.winners || []).map(function (w) { return w.clientId; }));
      bodyHtml = `<div class="race-track-wrap">
        ${lanes.map(function (ln) {
          const racers = (r.racers || []).filter(function (x) { return x.lane === ln; });
          return `<div class="race-lane">
            <span class="race-lane-label">${ln + 1}</span>
            <span class="race-finish"></span>
            ${racers.map(function (x) {
              const left = Math.max(4, Math.min(94, x.progress * 88 + 4));
              return `<span class="racer-dot team-${x.team === "B" ? "b" : "a"} ${st.phase === "ended" && winnerIds.has(x.clientId) ? "winner" : ""}" style="left:${left}%">
                <span class="rd-ava">${escapeHtml((x.name || "?").slice(0, 1))}</span>${escapeHtml(x.name)}
              </span>`;
            }).join("")}
          </div>`;
        }).join("")}
      </div>`;
    }

    else if (key === "dog") {
      timerHtml = defaultTimer();
      const levels = r.levels || {};
      const items = Object.entries(levels).map(function (it) {
        const p = (st.players || []).find(function (x) { return x.id === it[0]; });
        return { id: it[0], name: p ? p.name : "참가자", team: p ? p.team : "A", level: it[1] || 0 };
      }).sort(function (a, b) { return b.level - a.level; });
      const top = items[0];
      const maxLevel = top ? top.level : 0;
      bodyHtml = `<div class="dog-arena">
          <div class="dog-visual">
            <div class="dog-emoji">${maxLevel > 0 ? "🐶" : "🐕"}</div>
            <div class="dog-wave">${maxLevel > 75 ? "멍! 멍! 🐾" : maxLevel > 35 ? "멍…! 🐾" : "… zZ"}</div>
            <div class="dog-meter"><div class="dog-meter-fill" style="width:${Math.round(maxLevel)}%"></div></div>
            <div class="balloon-sub">${top && maxLevel > 0 ? escapeHtml(top.name) + " · " + Math.round(maxLevel) + "/100" : "아직 조용해요 — 강아지를 불러 주세요!"}</div>
          </div>
          <div class="dog-live-list">
            ${items.slice(0, 8).map(function (x, i) {
              const initial = (x.name || "?").slice(0, 1);
              return `<div class="db-live-row">
                <span class="avatar-dot team-${x.team === "B" ? "b" : "a"}">${escapeHtml(initial)}</span>
                <span class="db-name">${escapeHtml(x.name)}</span>
                <div class="db-track"><div class="db-fill" style="width:${Math.max(2, Math.round(x.level))}%"></div></div>
                <span class="db-val">${Math.round(x.level)}<small>/100</small></span>
              </div>`;
            }).join("") || `<div class="empty-note">참가자가 없어요.</div>`}
          </div>
        </div>`;
    }

    else if (key === "kart") {
      timerHtml = defaultTimer();
      const players = r.players || {};
      const entries = Object.entries(players).map(function (it) {
        const p = (st.players || []).find(function (x) { return x.id === it[0]; });
        return { id: it[0], name: p ? p.name : "참가자", team: p ? p.team : "A", ...it[1] };
      });
      const winnerIds = new Set((r.winners || []).map(function (w) { return w.clientId; }));
      let teamBars = "";
      if (r.teamMode && r.teamStats) {
        teamBars = `<div class="kart-team-bars">${["A", "B"].map(function (t) {
          const s = r.teamStats[t] || { avg: 0, count: 0, finished: 0 };
          return `<div class="kart-team-bar team-${t === "B" ? "b" : "a"}">
            <span class="team-pill ${t === "B" ? "team-b" : "team-a"}">${teamName(t)}</span>
            <div class="kt-progress"><div class="kt-fill" style="width:${Math.round(s.avg || 0)}%"></div></div>
            <b>${Math.round(s.avg || 0)}%</b>
          </div>`;
        }).join("")}</div>`;
      }
      bodyHtml = `<div class="kart-track-wrap">
        ${teamBars}
        <div class="kart-lanes">
          ${[0, 1, 2].map(function (ln) {
            const segs = (r.segments || []).filter(function (s) { return s.lane === ln; });
            const karts = entries.filter(function (x) { return x.lane === ln; });
            return `<div class="kart-lane">
              <span class="kart-finish-line"></span>
              ${segs.map(function (s) {
                return `<span class="kart-seg ${s.type}" style="left:${s.at}%" title="${s.type === "boost" ? "부스터" : "장애물"}">${s.type === "boost" ? "💨" : "🪨"}</span>`;
              }).join("")}
              ${karts.map(function (x) {
                const left = Math.max(3.5, Math.min(95, x.progress * 0.9 + 3));
                return `<span class="kart-kart ${st.phase === "ended" && winnerIds.has(x.id) ? "mine" : ""}" style="left:${left}%">
                  <span class="kart-kart-name">${escapeHtml(x.name)}</span>${x.team === "B" ? "🏎️" : "🏎️"}
                </span>`;
              }).join("")}
            </div>`;
          }).join("")}
        </div>
        <div class="small muted" style="text-align:center">⬅️ ➡️ 3레인 조종 · 🚀 부스터 3.5초마다 충전 · 💨부스터 / 🪨장애물을 피하세요!</div>
      </div>`;
    }

    else if (key === "snowball") {
      timerHtml = defaultTimer();
      const target = computeSnowTarget(r, now);
      const shots = (r.shots || []).slice(-10);
      const scores = r.scores || {};
      const entries = Object.entries(scores).map(function (it) {
        const p = (st.players || []).find(function (x) { return x.id === it[0]; });
        return { id: it[0], name: p ? p.name : "참가자", score: it[1] || 0, throws: (r.throws || {})[it[0]] || 0 };
      }).sort(function (a, b) { return b.score - a.score; });
      bodyHtml = `<div class="snow-arena">
          <div class="snow-field">
            ${[20, 40, 60, 80].map(function (x) { return `<div class="snow-gridline" style="left:${x}%"><span>${x}</span></div>`; }).join("")}
            <div class="snow-target-zone" id="snowTargetZone" style="left:${target}%"><span style="font-family:var(--mono);font-size:11px;color:#a9f2ff;font-weight:800">HIT ±12</span></div>
            <div class="snow-gold-zone" id="snowGoldZone" style="left:${target}%">⭐<small>GOLD +40</small></div>
            ${shots.map(function (s) {
              return `<span class="snow-shot-mark ${s.golden ? "golden" : ""} ${s.points ? "" : "miss"}" style="left:${Math.max(3, Math.min(97, s.power))}%">
                <span class="ss-ball">${s.golden ? "🌟" : "❄️"}</span><span>${escapeHtml(s.name)}${s.points ? " +" + s.points : ""}</span>
              </span>`;
            }).join("")}
          </div>
          <div class="snow-arena-bottom">
            <div class="snow-score-chips">
              ${entries.slice(0, 10).map(function (x) {
                return `<span class="snow-score-chip">${escapeHtml(x.name)} <b>${x.score}점</b> <span class="muted">(${x.throws}/${r.maxThrows})</span></span>`;
              }).join("") || `<span class="empty-note">아직 기록이 없어요.</span>`}
            </div>
          </div>
        </div>`;
    }

    else if (key === "bowling") {
      timerHtml = defaultTimer();
      const players = r.players || {};
      const entries = Object.entries(players).map(function (it) {
        const p = (st.players || []).find(function (x) { return x.id === it[0]; });
        return { id: it[0], name: p ? p.name : "참가자", team: p ? p.team : "A", ...it[1] };
      });
      let latest = null, latestName = "";
      entries.forEach(function (pe) {
        if (pe.lastRoll && (!latest || pe.lastRoll.at > latest.at)) { latest = pe.lastRoll; latestName = pe.name; }
      });
      const remainingForDeck = latest ? latest.remaining : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
      const sorted = entries.slice().sort(function (a, b) { return b.total - a.total; });
      bodyHtml = `<div class="bowl-arena">
          <div class="bowl-pins-panel">
            <div class="roll-flash" style="font-size:clamp(18px,2vw,30px);color:#ffe6bf">${latest ? `${escapeHtml(latestName)} · ${latest.knocked}핀!` : "무대 레인 · 첫 투구를 기다리는 중"}</div>
            <div class="bowl-lane-mini">${Q.pinDeckHtml(remainingForDeck, "bowl-lane-big")}</div>
            <div class="bowl-info">${latest ? `${latest.frame + 1}프레임 ${latest.roll}번째 굴림 · 남은 핀 ${latest.remaining.length}개` : "3프레임 · 각 프레임 최대 2번 굴리기"}</div>
          </div>
          <div class="bowl-live-list">
            ${sorted.slice(0, 7).map(function (x, i) {
              const initial = (x.name || "?").slice(0, 1);
              return `<div class="bowl-live-row">
                <span class="avatar-dot team-${x.team === "B" ? "b" : "a"}">${escapeHtml(initial)}</span>
                <span class="bl-name">${escapeHtml(x.name)} <span class="bl-frame">${x.done ? "완료" : (x.frame + 1) + "F/" + x.roll + "R"}</span></span>
                <div class="bl-bar"><div class="bl-fill" style="width:${Math.round(x.total / 30 * 100)}%"></div></div>
                <span class="bl-val">${x.total}핀</span>
              </div>`;
            }).join("") || `<div class="empty-note">참가자가 없어요.</div>`}
          </div>
        </div>`;
    }

    else if (key === "decibel") {
      timerHtml = defaultTimer();
      const peaks = r.peaks || {}, latest = r.latest || {};
      const items = Object.entries(peaks).map(function (it) {
        const p = (st.players || []).find(function (x) { return x.id === it[0]; });
        return { id: it[0], name: p ? p.name : "참가자", team: p ? p.team : "A", peak: it[1] || 0, live: latest[it[0]] || 30 };
      }).sort(function (a, b) { return b.peak - a.peak; });
      const top = items[0] || { name: "아직 없음", peak: 0, live: 30 };
      const maxLive = Math.max(30, ...items.map(function (x) { return x.live; }));
      // 미터 눈금은 30~150 dB 고정, 120 dB를 넘으면 숫자·미터가 불타오르는 강조(값 자체는 상한 없음)
      const DB_SCALE_MIN = 30, DB_SCALE_MAX = 150;
      const needlePct = Math.max(0, Math.min(100, ((maxLive - DB_SCALE_MIN) / (DB_SCALE_MAX - DB_SCALE_MIN)) * 100));
      const dbHot = maxLive > 120 || top.peak > 120;
      let rightPanel;
      if (st.phase === "ended") {
        rightPanel = `<div class="decibel-top5">
          <div class="small muted" style="font-weight:800;margin-bottom:2px">🏆 최종 TOP 5 · 피크 데시벨</div>
          ${(r.winners || []).map(function (w, i) {
            return `<div class="decibel-top5-row rank-${i + 1}">
              <span class="t5-rank">${i + 1}</span>
              <span class="t5-name">${escapeHtml(w.name)}</span>
              <span class="team-pill ${w.team === "B" ? "team-b" : "team-a"}">${teamName(w.team)}</span>
              <span class="t5-db">${Number(w.peakDb).toFixed(1)} dB</span>
            </div>`;
          }).join("") || `<div class="empty-note">기록된 데시벨이 없어요.</div>`}
        </div>`;
      } else {
        rightPanel = `<div class="decibel-live-list">
          ${items.slice(0, 8).map(function (x) {
            const initial = (x.name || "?").slice(0, 1);
            return `<div class="decibel-live-row">
              <span class="avatar-dot team-${x.team === "B" ? "b" : "a"}">${escapeHtml(initial)}</span>
              <span class="dl-name">${escapeHtml(x.name)}</span>
              <div class="dl-track"><div class="dl-fill" style="width:${Math.max(2, Math.min(100, Math.round((x.peak - DB_SCALE_MIN) / (DB_SCALE_MAX - DB_SCALE_MIN) * 100)))}%"></div></div>
              <span class="dl-val">${x.peak > 0 ? x.peak.toFixed(1) + " dB" : "—"}</span>
            </div>`;
          }).join("") || `<div class="empty-note">참가자가 없어요.</div>`}
        </div>`;
      }
      bodyHtml = `<div class="decibel-top">
          <div class="decibel-hero-box">
            <div class="live-eyebrow" style="margin-bottom:0"><span class="live-dot"></span> LIVE PEAK</div>
            <div class="decibel-max-line"><span class="decibel-max-num ${dbHot ? "over-120" : ""}">${top.peak > 0 ? top.peak.toFixed(1) : "—"}</span><span class="decibel-max-unit">dB</span></div>
            <div class="decibel-max-name">${escapeHtml(top.peak > 0 ? top.name : "소리를 질러 주세요!")}</div>
            <div class="decibel-hero-name">실시간 최고 음량 <b style="color:#fff">${maxLive.toFixed(1)} dB</b></div>
            <div class="decibel-scale ${dbHot ? "over-120" : ""}"><div class="decibel-scale-needle" style="left:${needlePct}%"></div></div>
            <div class="decibel-scale-ticks"><span>30</span><span>60</span><span>90</span><span>120</span><span>150</span></div>
            <div class="decibel-hero-name">📢 가장 큰 소리로 Peak dB를 남기세요! <b style="color:var(--yellow)">Top 5 시상</b></div>
            <div class="decibel-mic-tip">🎤 마이크 <b>'허용'</b> 눌러주세요 · 카톡은 <b>'다른 브라우저로 열기'</b> · 안 되면 📢 버튼</div>
          </div>
          ${rightPanel}
        </div>`;
    }

    else if (key === "minority") {
      timerHtml = defaultTimer();
      const revealed = !!r.revealed;
      const counts = r.counts || { A: 0, B: 0 };
      const sideWin = r.minoritySide;
      const isFinal = !!r.setComplete;
      const ranking = (st.minorityRanking || []).slice(0, 5);
      const granted = r.pointsAwarded || {};
      const anyPts = (st.minorityRanking || []).some(function (x) { return Number(x.points || 0) > 0; });
      const setMeta = r.deckTotal ? `세트 ${r.deckPos || 0}/${r.deckTotal} 문제 · 누적 ${Number(st.minorityRoundsPlayed) || 0}문제` : `누적 ${Number(st.minorityRoundsPlayed) || 0}문제`;
      const medal = function (i) { return i === 0 ? "🥇" : (i === 1 ? "🥈" : (i === 2 ? "🥉" : String(i + 1))); };
      const mnMeta = (r.category || r.deckPos) ? `<div class="ox-meta">${r.category ? `<span class="ox-cat-badge">${escapeHtml(r.category)}</span>` : ""}${r.deckPos ? `<span class="ox-deck-badge">${r.deckPos}/${r.deckTotal || 5} 문제</span>` : ""}</div>` : "";
      if (isFinal) {
        const finalRows = ranking.length ? ranking.map(function (x, i) {
          return `<div class="orr-row final-row ${i === 0 ? "top" : ""} ${x.demo ? "demo" : ""}">
            <span class="orr-rank">${medal(i)}</span>
            <span class="orr-name">${x.demo ? "🤖 " : ""}${escapeHtml(x.name)}</span>
            <span class="orr-correct">소수 승리 <b>${Number(x.correct || 0)}</b>번</span>
            <b class="orr-total">${Number(x.points || 0)}<small>P</small></b>
          </div>`;
        }).join("") : `<div class="orr-empty">이번 세트에 참가한 사람이 없어요.</div>`;
        bodyHtml = `<div class="gs-center gs-ox-center gs-final-mode">
            ${mnMeta}
            <div class="gs-final-kicker">🏁 ${r.deckTotal || 5}문제 세트 완료</div>
            <div class="gs-final-title">🏆 소수결 눈치게임 최종 1~5등</div>
            <div class="ox-rank-board final-rank-board" id="gsMinorityRankBoard">
              <div class="orb-head"><span>🏆 소수결 최종 1~5등 <small>소수결 포인트 순위</small></span><span class="orb-meta">${setMeta}</span></div>
              <div class="orb-rows">${finalRows}</div>
              <div class="orb-foot">${ranking.length < 5 ? `참가자 ${ranking.length}명 기준 최종 순위` : `참가자 ${ranking.length}명 최종 순위`}${revealed && r.minoritySide ? ` · 마지막 문제 소수파 ${r.minoritySide}` : ""}</div>
            </div>
            <div class="gs-setdone-banner">🏁 ${r.deckTotal || 5}문제 세트 완료! 새 세트는 <b>🔄 새 세트 시작</b>으로 다시 시작!</div>
          </div>`;
      } else {
        const rankRows = (anyPts || revealed)
          ? ranking.map(function (x, i) {
              const gain = revealed ? Number(granted[x.clientId] || 0) : 0;
              return `<div class="orr-row ${i === 0 ? "top" : ""} ${x.demo ? "demo" : ""}">
                <span class="orr-rank">${medal(i)}</span>
                <span class="orr-name">${x.demo ? "🤖 " : ""}${escapeHtml(x.name)}</span>
                ${revealed ? `<span class="orr-gain ${gain > 0 ? "plus" : "zero"}">${gain > 0 ? "+" + gain + "P" : "+0P"}</span>` : ""}
                <b class="orr-total">${Number(x.points || 0)}<small>P</small></b>
              </div>`;
            }).join("")
          : `<div class="orr-empty">아직 소수결 포인트 기록이 없어요 · 소수파를 고르면 +100P!</div>`;
        let verdict = "";
        if (revealed) {
          if (r.tie) verdict = `<div class="mn-verdict tie">🤝 동점! A ${counts.A || 0} : B ${counts.B || 0} — 양쪽 모두 소수! <b>전원 +50P</b></div>`;
          else if (r.unanimous) verdict = `<div class="mn-verdict same">😅 전원 같은 선택! A ${counts.A || 0} : B ${counts.B || 0} — 아무도 소수가 아니에요! <b>0P</b></div>`;
          else verdict = `<div class="mn-verdict win">🏆 소수파 ${sideWin} 승리! ${counts[sideWin] || 0}명 <b>+100P</b> · 다수 0P</div>`;
        } else {
          verdict = `<div class="mn-verdict wait">선택 완료 <b>${r.answeredCount || 0}</b>명 · 아직 비밀! 공개 순간 소수파가 승리 🤫</div>`;
        }
        const sides = ["A", "B"].map(function (ch) {
          const isWin = revealed && !r.tie && !r.unanimous && sideWin === ch;
          const isTie = revealed && !!r.tie;
          const isSame = revealed && !!r.unanimous;
          const cnt = revealed ? (counts[ch] || 0) : null;
          const tag = isWin ? "🏆 소수파 +100P" : (isTie ? "🤝 +50P" : (isSame ? "😅 0P" : "다수 0P"));
          return `<div class="mn-side ${ch === "A" ? "a" : "b"}${isWin ? " win" : ""}${isTie ? " tie" : ""}${isSame ? " same" : ""}">
            <div class="mn-key">${ch}</div>
            <div class="mn-label">${escapeHtml(ch === "A" ? r.a : r.b)}</div>
            <div class="mn-cnt">${cnt == null ? "🤫 비밀" : cnt + "명"}</div>
            ${revealed ? `<div class="mn-tag">${tag}</div>` : ""}
          </div>`;
        }).join("");
        bodyHtml = `<div class="gs-center mn-center">
            ${mnMeta}
            <p class="ox-question mn-question">${escapeHtml(r.question)}</p>
            <div class="mn-grid">${sides}</div>
            ${verdict}
            ${revealed && r.autoNextAt ? `<div class="gs-autonext-banner" data-at="${r.autoNextAt}">⏭️ 자동 다음 문제 <b id="gsMinorityAutoNext">${Math.max(0, (r.autoNextAt - now) / 1000).toFixed(1)}</b>초 후 시작!</div>` : ""}
            ${revealed && !r.autoNextAt && r.hasNext ? `<div class="gs-manualnext-banner">⏭️ 다음 문제 대기 중 · 아래 <b>▶ 다음 문제 (${r.nextPos || ((r.deckPos || 0) + 1)}/${r.deckTotal || 5})</b> 버튼을 누르세요!</div>` : ""}
            <div class="ox-rank-board mn-rank-board" id="gsMinorityRankBoard">
              <div class="orb-head"><span>🏆 소수결 포인트 순위 <small>TOP 5</small></span><span class="orb-meta">${setMeta}</span></div>
              <div class="orb-rows">${rankRows}</div>
            </div>
          </div>`;
      }
    }

    else if (key === "shake") {
      renderShakeStage(st, r, now, defaultTimer());
      return;
    }

    else {
      timerHtml = defaultTimer();
      bodyHtml = `<div class="empty-note">게임 준비 중…</div>`;
    }

    setStageHtml(stageShell(st, r, timerHtml, bodyHtml));
  }

  function setStageHtml(html) {
    if (html === stageHtmlCache) return;
    stageHtmlCache = html;
    els.hostStage.innerHTML = html;
  }

  // ------------------------------------------------------------------ lotto draw machine (canvas)
  function mountLottoDrum(st, r) {
    const canvas = document.getElementById("lottoDrumCanvas");
    if (!canvas) return;
    if (lottoRaf) cancelAnimationFrame(lottoRaf);
    lottoRaf = 0;
    const ctx = canvas.getContext("2d");
    const candidates = r.candidates || [];
    const revealedNums = new Set((r.winners || []).map(function (w) { return Number(w.drawNumber); }));
    let pool = candidates.slice();
    if (pool.length > 24) {
      const step = pool.length / 24;
      const sample = [];
      for (let i = 0; i < 24; i++) sample.push(pool[Math.floor(i * step)]);
      pool = sample;
    }
    let balls = pool.filter(function (c) { return !revealedNums.has(Number(c.drawNumber)); });
    if (balls.length < 4) balls = pool.slice();
    if (!balls.length) {
      // fallback decorative balls if no candidates (should not happen)
      for (let i = 1; i <= 8; i++) balls.push({ drawNumber: i, name: "" });
    }
    // Add a few background balls so the drum feels full even with a small group
    let extra = 1;
    const used = new Set(balls.map(function (b) { return Number(b.drawNumber); }));
    while (balls.length < 10 && extra < 80) {
      if (!used.has(extra)) { balls.push({ drawNumber: extra, decoy: true }); used.add(extra); }
      extra += 1;
    }
    const startedAt = r.startedAt;
    const revealedAtMount = (r.winners || []).length;
    const ended = st.phase === "ended";
    const W = canvas.width, H = canvas.height;
    // Drum sits left-of-centre so the right-hand chute has room to eject balls toward the tray.
    const cx = W * 0.42, cy = H * 0.485;
    const R = Math.min(W * 0.34, H * 0.405);
    const n = balls.length;
    // Stage-projector sized balls: shrink a little as the drum gets busier.
    const ballRad = clamp(R * (0.225 - n * 0.003), R * 0.14, R * 0.198);
    const maxD = Math.max(12, R - ballRad - 8);
    const NAME_FONT = "'Pretendard', 'Pretendard Variable', 'Apple SD Gothic Neo', 'Noto Sans KR', 'Malgun Gothic', sans-serif";
    const EJECT_MS = 1000;
    function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
    function lerp(a, b, t) { return a + (b - a) * t; }
    function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }
    function easeOutBack(t) { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); }

    // Chute geometry (glowing exit tube on the right of the drum)
    const chX = cx + R + 14, chY = cy + R * 0.42, chW = 112, chH = 36;
    const mouthX = chX + chW - 10, mouthY = chY + chH / 2;

    function setFont(px) { ctx.font = "900 " + px.toFixed(1) + "px " + NAME_FONT; }

    // Auto-fit the participant's entry name inside the circular ball (1 or 2 lines).
    function fitName(name, rad) {
      rad = rad || ballRad;
      const chars = Array.from(String(name == null ? "" : name).trim() || "★");
      const text = chars.join("");
      const maxW = rad * 1.46;
      let fs = rad * 0.78;
      setFont(fs);
      if (ctx.measureText(text).width <= maxW) return { fs: fs, lines: [text] };
      fs = rad * 0.62;
      setFont(fs);
      while (fs > rad * 0.4 && ctx.measureText(text).width > maxW) {
        fs -= rad * 0.03; setFont(fs);
      }
      if (ctx.measureText(text).width <= maxW) return { fs: fs, lines: [text] };
      // Long nickname: wrap onto 2 lines and fit those inside the ball.
      const mid = Math.ceil(chars.length / 2);
      const lines = [chars.slice(0, mid).join(""), chars.slice(mid).join("")];
      const lineMaxW = rad * 1.34;
      fs = rad * 0.56;
      setFont(fs);
      function widest() { return Math.max(ctx.measureText(lines[0]).width, ctx.measureText(lines[1] || "").width); }
      while (fs > rad * 0.18 && widest() > lineMaxW) {
        fs -= rad * 0.025; setFont(fs);
      }
      return { fs: fs, lines: lines.filter(function (s) { return s.length; }) };
    }

    // Pre-fit every ball's label once instead of measuring each frame.
    const fits = balls.map(function (b) { return b.decoy ? fitName("★") : fitName(b.name); });

    function drawBall(x, y, rad, num, fit, glow) {
      const c = Q.lottoColor(num);
      ctx.save();
      if (glow) {
        const gl = ctx.createRadialGradient(x, y, rad * 0.55, x, y, rad * 1.55);
        gl.addColorStop(0, "rgba(255,225,125,0.62)");
        gl.addColorStop(0.55, "rgba(255,200,80,0.26)");
        gl.addColorStop(1, "rgba(255,200,80,0)");
        ctx.beginPath(); ctx.arc(x, y, rad * 1.55, 0, Math.PI * 2);
        ctx.fillStyle = gl; ctx.fill();
      }
      // contact shadow
      ctx.beginPath(); ctx.arc(x, y + rad * 0.2, rad * 0.96, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(0,0,0,0.30)"; ctx.fill();
      // glossy 3D body
      const g = ctx.createRadialGradient(x - rad * 0.36, y - rad * 0.42, rad * 0.06, x, y, rad * 1.02);
      g.addColorStop(0, "rgba(255,255,255,0.98)");
      g.addColorStop(0.2, c.ring);
      g.addColorStop(0.5, c.bg);
      g.addColorStop(0.86, c.bg);
      g.addColorStop(1, "rgba(0,0,0,0.52)");
      ctx.beginPath(); ctx.arc(x, y, rad, 0, Math.PI * 2);
      ctx.fillStyle = g; ctx.fill();
      // bright rim
      ctx.lineWidth = Math.max(3, rad * 0.12); ctx.strokeStyle = glow ? "rgba(255,240,170,0.98)" : "rgba(255,255,255,0.86)"; ctx.stroke();
      ctx.beginPath(); ctx.arc(x, y, rad * 0.82, 0, Math.PI * 2);
      ctx.lineWidth = Math.max(1.5, rad * 0.035); ctx.strokeStyle = "rgba(255,255,255,0.20)"; ctx.stroke();
      // entry name: bold centered text with a crisp contrasting outline
      if (fit) {
        ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.font = "900 " + fit.fs.toFixed(1) + "px " + NAME_FONT;
        ctx.lineJoin = "round";
        ctx.lineWidth = Math.max(3, fit.fs * 0.2);
        ctx.strokeStyle = c.line;
        ctx.fillStyle = c.fg;
        const lines = fit.lines;
        const lh = fit.fs * 1.06;
        const y0 = y - (lines.length - 1) * lh / 2 + fit.fs * 0.04;
        for (let i = 0; i < lines.length; i++) {
          ctx.strokeText(lines[i], x, y0 + i * lh);
          ctx.fillText(lines[i], x, y0 + i * lh);
        }
      }
      // tiny gloss highlight
      ctx.beginPath(); ctx.ellipse(x - rad * 0.33, y - rad * 0.45, rad * 0.26, rad * 0.14, -0.5, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(255,255,255,0.55)"; ctx.fill();
      ctx.restore();
    }

    // Latest drawn ball ejection state (only while the pop-out animation is running)
    function currentEject() {
      const ws = r.winners || [];
      const times = r.revealTimes || [];
      if (!ws.length || !times.length) return null;
      const idx = ws.length - 1;
      if (idx >= revealedAtMount && times[idx] == null) return null;
      const at = startedAt + Number(times[idx] || 0);
      const el = serverNow() - at;
      if (el < -40 || el > EJECT_MS) return null;
      return { w: ws[idx], el: Math.max(0, el), u: clamp(el / EJECT_MS, 0, 1) };
    }

    function drawChute(t, active) {
      ctx.save();
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(chX, chY, chW, chH, 16);
      else ctx.rect(chX, chY, chW, chH);
      const tube = ctx.createLinearGradient(0, chY, 0, chY + chH);
      tube.addColorStop(0, "rgba(30,40,86,0.94)");
      tube.addColorStop(0.5, "rgba(12,18,46,0.94)");
      tube.addColorStop(1, "rgba(30,40,86,0.94)");
      ctx.fillStyle = tube; ctx.fill();
      ctx.lineWidth = actionStroke(active);
      ctx.strokeStyle = active ? "rgba(255,236,150,0.98)" : "rgba(255,216,77,0.78)";
      ctx.stroke();
      // glowing energy stripes rushing toward the exit
      ctx.save(); ctx.clip();
      for (let k = 0; k < 3; k++) {
        const span = chW + 60;
        const xx = chX - 40 + ((t * 220 + k * (span / 3)) % span);
        const lg = ctx.createLinearGradient(xx, 0, xx + 36, 0);
        lg.addColorStop(0, "rgba(255,236,150,0)");
        lg.addColorStop(0.5, "rgba(255,236,150," + (active ? 0.75 : 0.42) + ")");
        lg.addColorStop(1, "rgba(255,236,150,0)");
        ctx.fillStyle = lg; ctx.fillRect(xx, chY + chH * 0.22, 36, chH * 0.56);
      }
      ctx.restore();
      ctx.fillStyle = active ? "#fff7cf" : "#ffe698";
      ctx.font = "900 21px Pretendard, 'Malgun Gothic', sans-serif";
      ctx.textAlign = "left"; ctx.textBaseline = "middle";
      ctx.fillText("OUT ➜", chX + 14, chY + chH / 2 + 1);
      // exit portal mouth
      ctx.beginPath(); ctx.ellipse(chX + chW - 2, chY + chH / 2, 10, chH * 0.58, 0, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(8,12,30,0.95)"; ctx.fill();
      ctx.lineWidth = 5; ctx.strokeStyle = active ? "rgba(255,240,160,1)" : "rgba(255,216,77,0.85)"; ctx.stroke();
      ctx.restore();
    }
    function actionStroke(active) { return active ? 7 : 5; }

    function drawEject(eject) {
      const u = eject.u, w = eject.w;
      const P0 = { x: cx + R * 0.72, y: cy + R * 0.28 };
      const P1 = { x: chX + 26, y: chY + chH / 2 };
      const P2 = { x: chX + chW - 22, y: chY + chH / 2 };
      const P3 = { x: W * 0.915, y: chY - 26 };
      let x, y, scale, alpha = 1;
      if (u < 0.26) {
        const p = easeOutCubic(u / 0.26);
        x = lerp(P0.x, P1.x, p); y = lerp(P0.y, P1.y, p);
        scale = 0.8 + 0.12 * p;
      } else if (u < 0.54) {
        const p = (u - 0.26) / 0.28;
        x = lerp(P1.x, P2.x, p); y = lerp(P1.y, P2.y, p);
        scale = 0.92 + 0.1 * p;
      } else if (u < 0.80) {
        const p = (u - 0.54) / 0.26;
        const e = easeOutBack(p);
        x = lerp(P2.x, P3.x, e); y = lerp(P2.y, P3.y, e);
        scale = 1.02 + 0.3 * Math.sin(Math.PI * Math.min(1, p * 1.12));
      } else {
        const p = (u - 0.80) / 0.20;
        x = P3.x; y = P3.y - Math.sin(p * Math.PI) * 14;
        scale = 1.24 - 0.08 * p;
        alpha = 1 - p * 0.6;
      }
      // burst ring + sparkles at the chute mouth
      if (u > 0.52) {
        const bp = Math.min(1, (u - 0.52) / 0.36);
        ctx.save();
        for (let k = 0; k < 2; k++) {
          const rr = ballRad * (0.72 + bp * (1.25 + k * 0.5));
          ctx.beginPath(); ctx.arc(mouthX, mouthY, rr, 0, Math.PI * 2);
          ctx.lineWidth = 8 - k * 3;
          ctx.strokeStyle = "rgba(255,228,125," + Math.max(0, (0.82 - bp * 0.78 - k * 0.16)) + ")";
          ctx.stroke();
        }
        for (let k = 0; k < 10; k++) {
          const a = (k / 10) * Math.PI * 2 + 0.4;
          const dist = ballRad * (0.55 + bp * 1.5);
          const sx = mouthX + Math.cos(a) * dist;
          const sy = mouthY + Math.sin(a) * dist * 0.82;
          ctx.beginPath(); ctx.arc(sx, sy, Math.max(2, 7.5 * (1 - bp)), 0, Math.PI * 2);
          ctx.fillStyle = "rgba(255,238,155," + Math.max(0, (0.92 - bp * 0.92)) + ")"; ctx.fill();
        }
        ctx.restore();
      }
      const rad = ballRad * scale;
      const fit = fitName(w.name || "★", rad);
      ctx.save();
      ctx.globalAlpha = alpha;
      drawBall(x, y, rad, w.drawNumber, fit, true);
      ctx.restore();
    }

    function frame() {
      const stillCanvas = document.getElementById("lottoDrumCanvas");
      if (!stillCanvas) { lottoRaf = 0; return; }
      const t = (serverNow() - startedAt) / 1000;
      const speedScale = ended ? 0.22 : 1.0;
      const eject = ended ? null : currentEject();
      canvas.dataset.ejecting = eject ? "1" : "0";
      ctx.clearRect(0, 0, W, H);

      // machine stand + base
      ctx.save();
      ctx.fillStyle = "rgba(8, 12, 32, 0.88)";
      ctx.strokeStyle = "rgba(255,255,255,0.24)";
      ctx.lineWidth = 5;
      const baseW = (R + 24) * 1.45, baseH = 44;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(cx - baseW / 2, cy + R + 26, baseW, baseH, 20);
      else ctx.rect(cx - baseW / 2, cy + R + 26, baseW, baseH);
      ctx.fill(); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx - R * 0.52, cy + R + 12); ctx.lineTo(cx - R * 0.26, cy + R + 28);
      ctx.moveTo(cx + R * 0.52, cy + R + 12); ctx.lineTo(cx + R * 0.26, cy + R + 28);
      ctx.stroke();
      ctx.restore();

      // outer chrome chamber ring
      ctx.save();
      ctx.beginPath(); ctx.arc(cx, cy, R + 26, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(8, 12, 32, 0.92)"; ctx.fill();
      const ringG = ctx.createLinearGradient(cx - R, cy - R, cx + R, cy + R);
      ringG.addColorStop(0, "#fff4bd"); ringG.addColorStop(0.3, "#ffd84d");
      ringG.addColorStop(0.55, "#ff7a4f"); ringG.addColorStop(0.8, "#c084fc"); ringG.addColorStop(1, "#39e5ff");
      ctx.beginPath(); ctx.arc(cx, cy, R + 12, 0, Math.PI * 2);
      ctx.lineWidth = 20; ctx.strokeStyle = ringG; ctx.stroke();
      ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2);
      const glass = ctx.createRadialGradient(cx - R * 0.3, cy - R * 0.36, R * 0.08, cx, cy, R * 1.08);
      glass.addColorStop(0, "rgba(178, 221, 255, 0.34)");
      glass.addColorStop(0.5, "rgba(45, 66, 150, 0.35)");
      glass.addColorStop(1, "rgba(4, 8, 24, 0.92)");
      ctx.fillStyle = glass; ctx.fill();
      ctx.lineWidth = 4; ctx.strokeStyle = "rgba(255,255,255,0.4)"; ctx.stroke();
      // swirl airflow lines
      for (let k = 0; k < 4; k++) {
        const a = t * (0.75 + k * 0.16) * speedScale + k * 1.7;
        ctx.beginPath(); ctx.arc(cx, cy, R * (0.34 + k * 0.13), a, a + 0.85);
        ctx.strokeStyle = "rgba(255,255,255," + (0.13 + k * 0.025) + ")";
        ctx.lineWidth = 7; ctx.lineCap = "round"; ctx.stroke();
      }
      ctx.restore();

      // swirling entry-name balls (golden-angle spread so the drum always looks full & lively)
      for (let i = 0; i < n; i++) {
        const b = balls[i];
        const dir = i % 2 === 0 ? 1 : -1;
        const speed = (1.05 + (i % 5) * 0.14) * dir * speedScale;
        const ang = i * 2.399963 + t * speed;
        const ring = 0.36 + 0.56 * ((i * 0.61803398875) % 1);
        const wob = 0.9 + 0.1 * Math.sin(t * (1.0 + (i % 4) * 0.18) * speedScale + i * 1.7);
        const rad = maxD * ring * wob;
        const x = cx + Math.cos(ang) * rad;
        const y = cy + Math.sin(ang) * rad;
        drawBall(x, y, ballRad, b.drawNumber, fits[i], false);
      }

      // glowing exit chute + pop-out ejection animation toward the winner tray
      drawChute(t, !!eject);
      if (eject) drawEject(eject);

      lottoRaf = requestAnimationFrame(frame);
    }
    lottoRaf = requestAnimationFrame(frame);
  }

  // ------------------------------------------------------------------ local ticker (timer, reaction, snow, countdown)
  function hostTick() {
    els.headerClock.textContent = formatClock(new Date());
    if (!state) return;
    updateCountdownOverlay();

    // Update generic stage timer text
    const timerEl = document.getElementById("gsTimer");
    if (timerEl && state.phase === "playing") {
      const endsAt = Number(timerEl.dataset.endsAt || 0);
      if (endsAt) {
        const rem = Math.max(0, (endsAt - serverNow()) / 1000);
        timerEl.textContent = formatSec(rem);
        timerEl.classList.toggle("urgent", rem <= 5);
      }
    }

    // Reaction 10s: update the visible timer during first 3 seconds, and switch stage at hideAt.
    if (state.activeGame === "reaction" && state.phase === "playing" && state.round && !state.round.preview) {
      const r = state.round;
      const now = serverNow();
      if (now < r.hideAt) {
        const txt = ((now - r.startedAt) / 1000).toFixed(2);
        const tEl = document.getElementById("gsReactionTimer");
        const bEl = document.getElementById("gsReactionBig");
        if (tEl) tEl.textContent = txt + "초";
        if (bEl) bEl.textContent = txt;
      } else {
        const key = String(r.startedAt) + "-hidden";
        if (reactionRenderedFor !== key) {
          reactionRenderedFor = key;
          renderHostStage();
        }
      }
    }

    // Auto-next countdown (OX / 초성 / 소수결)
    ["gsOxAutoNext", "gsChosungAutoNext", "gsMinorityAutoNext"].forEach(function (id) {
      const el = document.getElementById(id);
      if (!el) return;
      const box = el.closest(".gs-autonext-banner");
      const at = box ? Number(box.dataset.at || 0) : 0;
      if (at) el.textContent = Math.max(0, (at - serverNow()) / 1000).toFixed(1);
    });

    // 🥤 폰 흔들기 타이밍 큐 (GO/HOLD/FEVER/FREEZE) + 박자 바 — 무대와 폰 화면 동기화
    if (state.activeGame === "shake" && state.phase === "playing" && state.round && !state.round.preview) {
      const r = state.round;
      const diff = (r.shakeDifficulty === "하" || r.shakeDifficulty === "상") ? r.shakeDifficulty : "중";
      const cueEl = document.getElementById("gsShakeCue");
      const subEl = document.getElementById("gsShakeCueSub");
      const fillEl = document.getElementById("gsShakeBeatFill");
      const hero = document.getElementById("gsShakeHero");
      const arena = document.getElementById("gsShakeArena");
      if (cueEl && fillEl && hero) {
        const now = serverNow();
        if (diff === "하") {
          if (cueEl.textContent !== "🥤 자유롭게 흔드세요!") cueEl.textContent = "🥤 자유롭게 흔드세요!";
          if (subEl && subEl.textContent !== "언제 흔들어도 +1!") subEl.textContent = "언제 흔들어도 +1!";
          hero.dataset.cue = "free";
          if (arena) arena.dataset.cue = "free";
          const span = Math.max(1, r.endsAt - r.startedAt);
          fillEl.style.width = Math.max(0, Math.min(100, ((now - r.startedAt) / span) * 100)) + "%";
        } else {
          const cue = shakeCueNow(r, now);
          if (cue) {
            const labels = {
              go: ["🟢 지금 흔들어!", "흔들면 +1!"],
              hold: ["🟡 잠깐 멈춰!", "지금은 0점 — 잠시 쉬어요"],
              fever: ["⚡ 피버 타임! 2배!", "흔들면 +2!!"],
              freeze: ["🔴 멈춰! (FREEZE)", "흔들면 −2! 꼭 멈추세요!"],
            };
            const lb = labels[cue.k] || ["…", ""];
            if (cueEl.textContent !== lb[0]) cueEl.textContent = lb[0];
            if (subEl && subEl.textContent !== lb[1]) subEl.textContent = lb[1];
            hero.dataset.cue = cue.k;
            if (arena) arena.dataset.cue = cue.k;
            const span = Math.max(1, cue.e - cue.s);
            fillEl.style.width = Math.max(0, Math.min(100, ((now - cue.s) / span) * 100)) + "%";
          }
        }
      }
    }

    // Snowball live moving target
    if (state.activeGame === "snowball" && state.round && !state.round.preview && state.phase === "playing") {
      const target = computeSnowTarget(state.round, serverNow());
      const z1 = document.getElementById("snowTargetZone");
      const z2 = document.getElementById("snowGoldZone");
      if (z1) z1.style.left = target + "%";
      if (z2) z2.style.left = target + "%";
    }
  }

  // ------------------------------------------------------------------ boot
  initStatic();
  connect();
  setInterval(hostTick, 60);
})();
