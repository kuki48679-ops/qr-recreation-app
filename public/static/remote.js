/* ==========================================================================
   📱 MC 모바일 리모컨 — one-handed live controller for /host & /join
   ========================================================================== */
(function () {
  "use strict";
  const Q = window.QRRec;
  const { GAMES, GAME_MAP, escapeHtml, teamName, qrUrl, formatSec, toast } = Q;

  const $ = function (id) { return document.getElementById(id); };
  let rt = null;
  let state = null;
  let serverOffset = 0;
  let remoteAuthorized = false;
  let lastCfgKey = "__none__";
  let lastRoundSig = "";
  let draftEditedSinceRound = false;
  let connectedOnce = false;

  const DRAFT_KEY = "qrrec_remote_draft_v1";
  const CLICKER_DIFFS = ["하", "중", "상"];
  function clickerDiffInfo(diff) {
    if (diff === "하") return { name: "하", label: "하 · 고정 버튼", desc: "화면 가득한 고정 버튼을 한 손가락으로 연타!" };
    if (diff === "상") return { name: "상", label: "상 · 작은 타깃 + 💣", desc: "작은 타깃이 자주 이동! 💣 폭탄을 누르면 터치 −2 · 0.9초 정지!" };
    return { name: "중", label: "중 · 이동 타깃", desc: "타깃이 4번 터치할 때마다 무작위로 이동! 빠를수록 작아져요." };
  }
  const STROOP_DIFFS = ["하", "중", "상"];
  function stroopDiffInfo(diff) {
    if (diff === "하") return { name: "하", chip: "하 · 4색 6문제", label: "하 · 4색 6문제 (30초)", desc: "빨강·파랑·초록·노랑 4색! 절반은 글자=색 · 6문제 · 30초 · 오답당 +0.5초." };
    if (diff === "상") return { name: "상", chip: "상 · 8색 10문제", label: "상 · 8색 10문제 (22초)", desc: "8색(하늘·분홍) + 매 문제 버튼 위치 섞임 · 10문제 · 22초 · 오답당 +2초." };
    return { name: "중", chip: "중 · 6색 8문제", label: "중 · 6색 8문제 (25초)", desc: "기본! 6색 모두 글자≠색 함정 · 8문제 · 25초 · 오답당 +1초." };
  }
  const SHAKE_DIFFS = ["하", "중", "상"];
  function shakeDiffInfo(diff) {
    if (diff === "하") return { name: "하", chip: "하 · 자유 흔들기", label: "하 · 자유 흔들기 (언제든 +1)", desc: "타이머 동안 언제 흔들어도 +1! 처음·어린이 추천." };
    if (diff === "상") return { name: "상", chip: "상 · 스피드 타이밍", label: "상 · 스피드 타이밍 (GO +1 · 피버 +2 · 멈춰 −2)", desc: "빠른 박자! 🟢 GO +1 · ⚡ 피버 +2 · 🔴 멈춰! −2(0 미만 없음)." };
    return { name: "중", chip: "중 · 타이밍 흔들기", label: "중 · 타이밍 흔들기 (GO +1 · HOLD 0)", desc: "🟢 지금 흔들어!일 때만 +1 · 🟡 잠깐 멈춰!는 0." };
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
  function saveDraft() { try { localStorage.setItem(DRAFT_KEY, JSON.stringify(draft)); } catch (e) {} }

  const els = {
    pinScreen: $("pinScreen"), pinForm: $("pinForm"), pinInput: $("pinInput"),
    pinError: $("pinError"), pinErrorText: $("pinErrorText"), remoteShell: $("remoteShell"),
    remoteTitle: $("remoteTitle"), remoteConnDot: $("remoteConnDot"), remoteConnText: $("remoteConnText"),
    rsLive: $("rsLive"), rsTimer: $("rsTimer"), rsPhase: $("rsPhase"),
    rnIcon: $("rnIcon"), rnName: $("rnName"), rnState: $("rnState"), rnPhase: $("rnPhase"),
    rmStart: $("rmStart"), rmStop: $("rmStop"), rmDeselect: $("rmDeselect"), rmNext: $("rmNext"),
    rmForceNextWrap: $("rmForceNextWrap"), rmForceNext: $("rmForceNext"),
    rmGames: $("rmGames"), rmConfig: $("rmConfig"), rmConfigMeta: $("rmConfigMeta"),
    rmWinnerSeg: $("rmWinnerSeg"), rmExcludeToggle: $("rmExcludeToggle"),
    rmTStageOnly: $("rmTStageOnly"), rmTQrBig: $("rmTQrBig"), rmTFreeBoard: $("rmTFreeBoard"),
    rmTDanmaku: $("rmTDanmaku"), rmTSound: $("rmTSound"), rmTBgm: $("rmTBgm"), rmClearDanmaku: $("rmClearDanmaku"),
    rmModeToggle: $("rmModeToggle"), rmModeNow: $("rmModeNow"), rmShowQrNow: $("rmShowQrNow"),
    rmTDemo: $("rmTDemo"), rmResetWinners: $("rmResetWinners"), rmRevealBtn: null,
    rmLiveSection: $("rmLiveSection"), rmLiveBadge: $("rmLiveBadge"), rmLiveIcon: $("rmLiveIcon"),
    rmLiveGame: $("rmLiveGame"), rmLiveTimer: $("rmLiveTimer"), rmLiveBarFill: $("rmLiveBarFill"),
    rmLiveNote: $("rmLiveNote"), rmLiveChips: $("rmLiveChips"), rmLiveExtra: $("rmLiveExtra"),
    rmRoundMeta: $("rmRoundMeta"), rmRoundResults: $("rmRoundResults"), rmRoundSummary: $("rmRoundSummary"),
    rmParticipantsSection: $("rmParticipantsSection"), rmParticipantsMeta: $("rmParticipantsMeta"),
    rmParticipantsCount: $("rmParticipantsCount"), rmParticipantsList: $("rmParticipantsList"),
    rmParticipantsToggle: $("rmParticipantsToggle"),
    rmMiniStageSection: $("rmMiniStageSection"), rmMiniStageGame: $("rmMiniStageGame"),
    rmMiniStagePhase: $("rmMiniStagePhase"), rmMiniStage: $("rmMiniStage"),
    rmWinnerConfigBox: $("rmWinnerConfigBox"), rmWinnerConfigHint: $("rmWinnerConfigHint"),
  };
  let lastParticipantsSig = "";
  const liveCache = { chips: "__", extra: "__", rows: "__", summary: "__" };
  const liveLast = { phase: "", badge: "", timer: "", note: "", ratio: -1 };

  function serverNow() { return Date.now() + serverOffset; }

  // ------------------------------------------------------------------ PIN & connection
  function showPinError(text) {
    els.pinErrorText.textContent = text || "PIN이 올바르지 않습니다.";
    els.pinError.style.display = "flex";
  }
  function clearPinError() { els.pinError.style.display = "none"; }

  function connectRemote(pin) {
    clearPinError();
    if (rt) { try { rt.close(); } catch (e) {} }
    rt = new Q.RT();
    remoteAuthorized = false;
    connectedOnce = false;
    els.pinForm.querySelector("button").disabled = true;
    els.pinForm.querySelector("button").textContent = "🔓 연결 중…";

    rt.on("remote:auth", function (msg) {
      if (msg && msg.ok) {
        remoteAuthorized = true;
        try { sessionStorage.setItem("qrrec_remote_pin", pin); } catch (e) {}
        els.pinForm.querySelector("button").disabled = false;
        els.pinForm.querySelector("button").textContent = "🔓 리모컨 연결";
        els.pinScreen.classList.add("hidden");
        els.remoteShell.classList.remove("hidden");
        initRemoteUI();
      } else {
        remoteAuthorized = false;
        showPinError((msg && msg.message) || "PIN이 올바르지 않습니다.");
        els.pinForm.querySelector("button").disabled = false;
        els.pinForm.querySelector("button").textContent = "🔓 리모컨 연결";
        try { rt.close(); } catch (e) {}
      }
    });
    rt.on("auth:fail", function () {
      remoteAuthorized = false;
      els.pinForm.querySelector("button").disabled = false;
      els.pinForm.querySelector("button").textContent = "🔓 리모컨 연결";
    });
    rt.on("host:state", handleState);
    rt.on("connection", function (c) {
      els.remoteConnDot.classList.toggle("off", !c.connected);
      els.remoteConnText.textContent = c.connected ? "연결됨" : "재연결 중…";
      if (c.connected && c.reconnected && remoteAuthorized) {
        rt.rpc("host:sync").catch(function () {});
      }
    });
    rt.connect({ role: "remote", pin: pin, autoReconnect: true }).catch(function () {
      if (!remoteAuthorized) {
        els.pinForm.querySelector("button").disabled = false;
        els.pinForm.querySelector("button").textContent = "🔓 리모컨 연결";
        if (els.pinError.style.display !== "flex") showPinError("서버에 연결할 수 없어요. 잠시 후 다시 시도해 주세요.");
      }
    });
  }

  // ------------------------------------------------------------------ init UI once shell shown
  function initRemoteUI() {
    if (els.rmGames.dataset.ready === "1") return;
    els.rmGames.dataset.ready = "1";
    els.rmGames.innerHTML = GAMES.map(function (g) {
      return `<button type="button" class="remote-game-btn" data-game="${g.key}">
        <span class="rg-ico">${g.icon}</span><span class="rg-name">${escapeHtml(g.name)}</span>
      </button>`;
    }).join("");
    bindEvents();
    renderConfig(null);
  }

  function bindEvents() {
    els.rmGames.addEventListener("click", function (ev) {
      const b = ev.target.closest(".remote-game-btn");
      if (!b) return;
      const key = b.dataset.game;
      if (state && (state.phase === "playing" || state.phase === "countdown") && state.activeGame && state.activeGame !== key) {
        if (!window.confirm("진행 중인 게임을 멈추고 다른 게임으로 바꿀까요?")) return;
      }
      rt.rpc("game:select", { game: key }).then(function (res) {
        if (!res.ok) toast(res.message || "게임을 선택하지 못했어요.", "err");
      }).catch(function (e) { toast(e.message, "err"); });
    });

    els.rmStart.addEventListener("click", onStartOrNext);
    els.rmNext.addEventListener("click", onStartOrNext);
    if (els.rmForceNext) els.rmForceNext.addEventListener("click", function () { forceNextQuestion(); });
    els.rmStop.addEventListener("click", function () {
      if (!state || !state.activeGame) return;
      rt.rpc("game:control", { action: "finish" }).then(function (res) {
        if (!res.ok) toast(res.message || "종료하지 못했어요.", "err");
        else toast(res.message || "종료했어요.", "ok", 1500);
      }).catch(function (e) { toast(e.message, "err"); });
    });
    els.rmDeselect.addEventListener("click", function () {
      rt.rpc("game:select", { game: null }).then(function (res) {
        if (!res.ok) toast(res.message || "게임 선택을 해제하지 못했어요.", "err");
      }).catch(function (e) { toast(e.message, "err"); });
    });

    els.rmWinnerSeg.addEventListener("click", function (ev) {
      const b = ev.target.closest("button[data-wc]");
      if (!b) return;
      rt.rpc("room:config", { winnerCount: Number(b.dataset.wc) }).catch(function (e) { toast(e.message, "err"); });
    });
    els.rmExcludeToggle.addEventListener("change", function () {
      rt.rpc("room:config", { excludeWinners: els.rmExcludeToggle.checked }).catch(function (e) { toast(e.message, "err"); });
    });

    [["rmTStageOnly", "stageOnly"], ["rmTQrBig", "qrBig"], ["rmTFreeBoard", "freeBoard"],
     ["rmTDanmaku", "danmakuOn"], ["rmTSound", "soundOn"], ["rmTBgm", "bgmOn"]].forEach(function (pair) {
      const btn = $(pair[0]), key = pair[1];
      if (!btn) return;
      btn.addEventListener("click", function () {
        const ui = (state && state.ui) || {};
        const cur = key === "bgmOn" ? ui.bgmOn !== false : !!ui[key];
        rt.rpc("stage:ui", { [key]: !cur }).then(function (res) {
          if (!res.ok) toast(res.message || "변경하지 못했어요.", "err");
        }).catch(function (e) { toast(e.message, "err"); });
      });
    });
    els.rmClearDanmaku.addEventListener("click", function () {
      rt.rpc("stage:ui", { clearDanmaku: true }).then(function () { toast("탄막을 지웠어요.", "ok", 1200); })
        .catch(function (e) { toast(e.message, "err"); });
    });
    els.rmShowQrNow.addEventListener("click", function () {
      rt.rpc("stage:ui", { qrBig: true }).then(function () { toast("무대에 QR을 크게 띄웠어요.", "ok", 1400); })
        .catch(function (e) { toast(e.message, "err"); });
    });
    els.rmModeToggle.addEventListener("click", function () {
      const next = state && state.mode === "team" ? "individual" : "team";
      rt.rpc("room:mode", { mode: next }).then(function (res) {
        if (!res.ok) toast(res.message || "모드를 바꾸지 못했어요.", "err");
        else toast(next === "team" ? "👥 팀전으로 전환!" : "👤 개인전으로 전환!", "ok", 1500);
      }).catch(function (e) { toast(e.message, "err"); });
    });
    els.rmTDemo.addEventListener("click", function () {
      const next = !(state && state.demoEnabled);
      if (next && state && state.phase === "playing") {
        if (!window.confirm("진행 중인 라운드를 멈추고 시연 참가자 6명을 입장시킬까요?")) return;
      }
      rt.rpc("demo:set", { enabled: next }).then(function (res) {
        if (!res.ok) toast(res.message || "시연 모드를 바꾸지 못했어요.", "err");
        else toast(res.message || (next ? "시연 참가자를 입장시켰어요." : "시연 참가자를 제거했어요."), "ok", 2600);
      }).catch(function (e) { toast(e.message, "err"); });
    });
    els.rmResetWinners.addEventListener("click", function () {
      rt.rpc("game:winners:reset").then(function (res) {
        toast(res.message || (res.ok ? "당첨자 목록을 초기화했어요." : "초기화 실패"), res.ok ? "ok" : "err");
      }).catch(function (e) { toast(e.message, "err"); });
    });
    if (els.rmParticipantsToggle) {
      els.rmParticipantsToggle.addEventListener("click", function () {
        if (!els.rmParticipantsList) return;
        const collapsed = els.rmParticipantsList.classList.toggle("collapsed");
        els.rmParticipantsToggle.textContent = collapsed ? "펼치기 ▼" : "접기 ▲";
      });
    }
  }

  // ------------------------------------------------------------------ 전체 참가자 명단 (접속/오프라인 · 팀 · 시연 · 당첨 배지)
  function updateParticipantsPanel(st) {
    if (!els.rmParticipantsList) return;
    const players = (st.players || []).slice();
    const connected = players.filter(function (p) { return p.connected; }).length;
    const total = players.length;
    const drawnSet = new Set(st.drawnIds || ((st.winnersHistory || []).map(function (w) { return w.clientId; })));
    if (els.rmParticipantsMeta) els.rmParticipantsMeta.textContent = `접속 ${connected}명 / 누적 ${total}명`;
    if (els.rmParticipantsCount) els.rmParticipantsCount.textContent = `👥 전체 ${total}명`;
    const sig = JSON.stringify([st.mode, total, connected, players.map(function (p) {
      return [p.id, p.name, p.team, !!p.connected, !!p.demo, drawnSet.has(p.id)];
    })]);
    if (sig === lastParticipantsSig) return;
    lastParticipantsSig = sig;
    const sorted = players.slice().sort(function (a, b) {
      if (!!a.connected !== !!b.connected) return a.connected ? -1 : 1;
      return (a.drawNumber || 0) - (b.drawNumber || 0);
    });
    els.rmParticipantsList.innerHTML = sorted.length ? sorted.map(function (p) {
      const won = drawnSet.has(p.id);
      return `<div class="rm-part ${p.connected ? "online" : "offline"} ${p.demo ? "demo" : ""} ${won ? "won" : ""}" data-cid="${escapeHtml(p.id)}">
        <span class="rm-part-dot" title="${p.connected ? "접속 중" : "오프라인"}"></span>
        <span class="rm-part-name">${escapeHtml(p.name)}</span>
        ${p.demo ? `<span class="rm-part-badge demo">🤖 시연</span>` : ""}
        ${st.mode === "team" ? `<span class="team-pill ${p.team === "B" ? "team-b" : "team-a"}">${teamName(p.team)}</span>` : ""}
        ${won ? `<span class="rm-part-badge won">🏆 당첨</span>` : ""}
        <span class="rm-part-state">${p.connected ? "접속" : "나감"}</span>
      </div>`;
    }).join("") : `<div class="empty-note rrl-empty">아직 입장한 참가자가 없어요. QR로 입장하면 여기에 바로 표시됩니다!</div>`;
  }

  // ------------------------------------------------------------------ state
  function handleState(st) {
    if (!st || st.type !== "host:state") return;
    state = st;
    serverOffset = st.serverTime - Date.now();
    els.remoteTitle.textContent = st.title;

    // OX/초성 문제가 다음으로 넘어가면(자동/수동) 로컬 설정 덱 위치도 실행 중인 문제와 맞춥니다.
    const roundSig = (st.round && !st.round.preview && (st.activeGame === "ox" || st.activeGame === "chosung" || st.activeGame === "minority"))
      ? st.activeGame + ":" + (st.round.startedAt || 0) : "";
    if (roundSig !== lastRoundSig) { lastRoundSig = roundSig; draftEditedSinceRound = false; }
    if (!draftEditedSinceRound && st.round && !st.round.preview) {
      if (st.activeGame === "ox" && Q.oxSyncDraftToRound && Q.oxSyncDraftToRound(draft.ox, st.round)) {
        saveDraft();
        if (lastCfgKey === "ox") renderConfig("ox");
      } else if (st.activeGame === "chosung" && Q.chosungSyncDraftToRound && Q.chosungSyncDraftToRound(draft.chosung, st.round)) {
        saveDraft();
        if (lastCfgKey === "chosung") renderConfig("chosung");
      } else if (st.activeGame === "minority" && Q.minoritySyncDraftToRound && Q.minoritySyncDraftToRound(draft.minority, st.round)) {
        saveDraft();
        if (lastCfgKey === "minority") renderConfig("minority");
      }
    }

    // Status tiles & actions
    els.rsLive.textContent = st.connectedCount;
    els.rmWinnerSeg.querySelectorAll("button").forEach(function (b) {
      b.classList.toggle("active", Number(b.dataset.wc) === Number(st.config.winnerCount));
    });
    els.rmExcludeToggle.checked = !!st.config.excludeWinners;
    const isLuckyNow = st.activeGame === "lucky";
    if (els.rmWinnerConfigBox) els.rmWinnerConfigBox.classList.toggle("hidden", !isLuckyNow);
    if (els.rmWinnerConfigHint) els.rmWinnerConfigHint.classList.toggle("hidden", isLuckyNow);
    els.rmConfigMeta.textContent = isLuckyNow
      ? `🎲 럭키 드로우 · 당첨 ${st.config.winnerCount}명${st.config.excludeWinners ? " · 이전 당첨 제외" : ""}`
      : "럭키 드로우 전용 · 다른 게임은 1~5등";

    // Stage UI toggles
    const ui = st.ui || {};
    els.rmTStageOnly.classList.toggle("on", !!ui.stageOnly);
    els.rmTQrBig.classList.toggle("on", !!ui.qrBig);
    els.rmTFreeBoard.classList.toggle("on", !!ui.freeBoard);
    els.rmTDanmaku.classList.toggle("on", !!ui.danmakuOn);
    els.rmTSound.classList.toggle("on", !!ui.soundOn);
    if (els.rmTBgm) els.rmTBgm.classList.toggle("on", ui.bgmOn !== false);
    els.rmTDemo.classList.toggle("on", !!st.demoEnabled);
    els.rmModeNow.textContent = st.mode === "team" ? "팀전" : "개인전";

    // Game buttons active / live
    els.rmGames.querySelectorAll(".remote-game-btn").forEach(function (b) {
      const active = st.activeGame === b.dataset.game;
      b.classList.toggle("active", active);
      b.classList.toggle("playing", active && (st.phase === "playing" || st.phase === "countdown"));
    });

    // Config panel only rebuilds when the selected game changes
    const key = st.activeGame || "__none__";
    if (key !== lastCfgKey) {
      lastCfgKey = key;
      renderConfig(st.activeGame);
    }
    updateRevealButton();
    updateNowAndButtons();
    updateOxPointsControls();
    updateChosungPointsControls();
    updateMinorityPointsControls();
    updateLivePanel();
    updateParticipantsPanel(st);
    renderMiniStage();
  }

  function updateChosungPointsControls() {
    if (!state) return;
    const roundsEl = document.getElementById("rmChosungPointsRounds");
    if (roundsEl) roundsEl.textContent = `이번 세트 ${Number(state.chosungRoundsPlayed) || 0}문제`;
    const anBtn = document.getElementById("rmChosungAutoNextBtn");
    if (anBtn) {
      const on = !!state.chosungAutoNext;
      anBtn.textContent = `⏭️ 자동 다음 문제: ${on ? "ON" : "OFF"}`;
      anBtn.classList.toggle("on", on);
    }
    const rowsEl = document.getElementById("rmChosungPointsTopRows");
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

  function updateMinorityPointsControls() {
    if (!state) return;
    const roundsEl = document.getElementById("rmMinorityPointsRounds");
    if (roundsEl) roundsEl.textContent = `이번 세트 ${Number(state.minorityRoundsPlayed) || 0}문제`;
    const anBtn = document.getElementById("rmMinorityAutoNextBtn");
    if (anBtn) {
      const on = !!state.minorityAutoNext;
      anBtn.textContent = `⏭️ 자동 다음 문제: ${on ? "ON" : "OFF"}`;
      anBtn.classList.toggle("on", on);
    }
    const rowsEl = document.getElementById("rmMinorityPointsTopRows");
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

  function updateOxPointsControls() {
    if (!state) return;
    const roundsEl = document.getElementById("rmOxPointsRounds");
    if (!roundsEl) return;
    roundsEl.textContent = `이번 세트 ${Number(state.oxRoundsPlayed) || 0}문제`;
    const anBtn = document.getElementById("rmOxAutoNextBtn");
    if (anBtn) {
      const on = !!state.oxAutoNext;
      anBtn.textContent = `⏭️ 자동 다음 문제: ${on ? "ON" : "OFF"}`;
      anBtn.classList.toggle("on", on);
    }
    const rowsEl = document.getElementById("rmOxPointsTopRows");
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

  function updateNowAndButtons() {
    if (!state) return;
    const st = state;
    const g = st.activeGame ? GAME_MAP[st.activeGame] : null;
    els.rnIcon.textContent = g ? g.icon : "🎮";
    els.rnName.textContent = g ? g.name : "게임을 선택하세요";

    let phaseLabel = "IDLE";
    let phaseText = "대기 중";
    let rnState = g ? "시작 버튼을 누르면 3초 카운트다운 후 시작합니다" : "아래 15개 게임 중 하나를 누르면 무대에 미리보기가 떠요";
    let timerText = "—";
    const now = serverNow();

    if (st.phase === "countdown") {
      phaseLabel = "COUNTDOWN"; phaseText = "카운트다운";
      const rem = st.countdownEndsAt ? Math.max(0, st.countdownEndsAt - now) : 0;
      const n = Math.max(1, Math.ceil(rem / 1000));
      timerText = String(n);
      rnState = `⏳ ${g ? g.name : "게임"} · ${n}초 후 시작!`;
    } else if (st.phase === "playing") {
      phaseLabel = "PLAYING"; phaseText = "진행 중";
      const r = st.round || {};
      if (r.endsAt) {
        const rem = Math.max(0, (r.endsAt - now) / 1000);
        timerText = formatSec(rem);
        rnState = `🟢 진행 중 · 남은 시간 ${formatSec(rem)}`;
      } else {
        rnState = "🟢 진행 중";
      }
      if (st.activeGame === "lucky" && r.totalWinners) {
        rnState = `🎱 로또 추첨 중 · ${(r.winners || []).length}/${r.totalWinners} 공 배출`;
      } else if (st.activeGame === "reaction" && r.hideAt) {
        rnState = now < r.hideAt ? "⏱️ 타이머 표시 중 (3초 후 숨김)" : "🙈 타이머 숨김 — 참가자 STOP 대기 중";
      } else if (st.activeGame === "balloon") {
        const p = r.teamMode ? `A ${Math.round(r.pressure.A)}% · B ${Math.round(r.pressure.B)}%` : `${Math.round((r.pressure && r.pressure.ALL) || 0)}%`;
        rnState = `🎈 풍선 압력 ${p} · ${r.duration}초 제한`;
      } else if (st.activeGame === "decibel") {
        const peaks = Object.values(r.peaks || {});
        const top = peaks.length ? Math.max.apply(null, peaks) : 0;
        rnState = `📢 최고 ${top ? top.toFixed(1) + " dB" : "기록 대기"} · ${r.duration}초 라운드`;
      } else if (st.activeGame === "stroop") {
        rnState = `${rnState} · 🎨 난이도 ${r.stroopDifficulty || "중"} (${r.total || 8}문제)`;
      } else if (st.activeGame === "minority") {
        rnState = `${rnState} · 🤔 선택 ${r.answeredCount || 0}명 · ${r.deckPos ? r.deckPos + "/" + (r.deckTotal || 5) : "단일 문제"}`;
      } else if (st.activeGame === "shake") {
        const sc = Object.values(r.scores || {});
        const topSc = sc.length ? Math.max.apply(null, sc) : 0;
        rnState = `${rnState} · 🥤 난이도 ${r.shakeDifficulty || "중"} · 최고 ${topSc}점`;
      }
    } else if (st.phase === "ended") {
      phaseLabel = "ENDED"; phaseText = "종료";
      timerText = "종료";
      rnState = (st.round && st.round.summary) ? st.round.summary.slice(0, 70) : "라운드 종료! 다음 라운드를 시작하세요";
    } else {
      rnState = g ? "미리보기 중 · 🏁 시작을 누르면 3초 카운트다운 후 시작!" : rnState;
    }
    els.rnPhase.textContent = phaseLabel;
    els.rnPhase.className = "rn-phase " + String(st.phase || "idle");
    els.rsPhase.textContent = phaseText;
    els.rsTimer.textContent = timerText;
    els.rnState.textContent = rnState;

    // Start button
    const noGame = !st.activeGame;
    els.rmStart.disabled = noGame || st.phase === "countdown";
    let startLabel = "🏁 시작 / 출발!";
    if (noGame) startLabel = "🎮 게임 선택 필요";
    else if (st.phase === "countdown") startLabel = "⏳ 카운트다운 중…";
    else if (st.phase === "playing") startLabel = "🔄 처음부터 다시 시작";
    else if (st.phase === "ended") startLabel = "🔄 한 판 더 시작!";
    const qNext = quizNextInfo(st);
    if (qNext) startLabel = `▶ 다음 문제 (${qNext.pos}/${qNext.total})`;
    else if (st.phase === "ended" && st.round && st.round.setComplete && (st.activeGame === "ox" || st.activeGame === "chosung" || st.activeGame === "minority")) {
      startLabel = "🔄 새 세트 시작!";
    }
    els.rmStart.textContent = startLabel;

    // Stop button
    const canStop = !!st.activeGame && (st.phase === "playing" || st.phase === "countdown");
    els.rmStop.disabled = !canStop;
    els.rmStop.textContent = st.phase === "countdown" ? "⏹ 시작 취소" : "⏹ 종료";

    els.rmDeselect.disabled = !st.activeGame;
    els.rmNext.disabled = noGame || st.phase === "countdown";
    els.rmNext.textContent = qNext ? `▶ 다음 문제 (${qNext.pos}/${qNext.total})` : "🔄 다음 라운드";

    // ⏭ 수동 강제 넘김 안전 버튼 — OX·초성 멀티 문제 세트가 playing/ended 이면 항상 표시 (자동 ON/OFF 무관)
    const fNext = forceNextInfo(st);
    if (els.rmForceNextWrap) els.rmForceNextWrap.classList.toggle("hidden", !fNext);
    if (els.rmForceNext && fNext) {
      els.rmForceNext.textContent = fNext.label;
      els.rmForceNext.dataset.mode = fNext.mode;
    }
  }

  function updateRevealButton() {
    const b = document.getElementById("rmRevealBtn");
    els.rmRevealBtn = b;
    if (!b || !state) return;
    const key = state.activeGame;
    const canReveal = (key === "ox" || key === "chosung") && state.phase === "playing";
    b.disabled = !canReveal;
    if (canReveal) b.textContent = key === "ox" ? "⭕❌ 정답 공개" : "🔤 정답 공개";
    else if (state.phase === "ended") b.textContent = "✅ 정답 공개 완료";
    else b.textContent = key === "ox" ? "⭕❌ 정답 공개 (시작 후 사용)" : "🔤 정답 공개 (시작 후 사용)";
  }

  // ------------------------------------------------------------------ live progress & round results (1~5등)
  function playerMap(st) {
    const m = {};
    (st.players || []).forEach(function (p) { m[p.id] = p; });
    return m;
  }

  function winnerMapOf(r) {
    const map = {};
    ((r && r.winners) || []).forEach(function (w, i) {
      map[w.clientId] = { order: i + 1, data: w };
    });
    return map;
  }

  function entriesOf(obj) {
    const out = [];
    if (!obj) return out;
    Object.keys(obj).forEach(function (k) { out.push({ id: k, v: obj[k] }); });
    return out;
  }

  function mkRow(cid, pm, metric, opts) {
    opts = opts || {};
    const p = pm[cid];
    return {
      clientId: cid,
      name: opts.name || (p ? p.name : "참가자"),
      team: opts.team || (p ? p.team : null),
      demo: p ? !!p.demo : false,
      metric: metric || "",
      bar: opts.bar == null ? null : Math.max(0, Math.min(100, opts.bar)),
      winner: !!opts.winner,
    };
  }

  function liveForGame(key, st, r, pm, now, isPlaying, isEnded) {
    const out = { chips: [], extraHtml: "", rows: [], boardNote: "", note: "", summary: r.summary || "" };
    const wm = winnerMapOf(r);

    if (key === "clicker") {
      const list = r.rows || [];
      const total = list.reduce(function (a, x) { return a + (x.count || 0); }, 0);
      const max = list.length ? (list[0].count || 0) : 0;
      out.chips = [
        { l: "난이도", v: r.clickerDifficulty || "중", tone: "cyan" },
        { l: "최고 클릭", v: max + "회", tone: "yellow" },
        { l: "총 클릭", v: total + "회" },
        { l: "참가", v: list.length + "명" },
      ];
      out.rows = list.slice(0, 5).map(function (x) {
        const w = wm[x.clientId];
        return mkRow(x.clientId, pm, x.count + "회", {
          name: x.name, team: x.team, bar: max ? (x.count / max) * 100 : 0,
          winner: !!w,
        });
      });
      if (!out.rows.length) out.boardNote = isPlaying ? "아직 클릭 기록이 없어요!" : "이번 라운드에는 기록된 참가자가 없어요.";
      return out;
    }

    if (key === "ox") {
      const counts = r.counts || { O: 0, X: 0 };
      const answered = r.answeredCount || 0;
      const correctN = Object.keys(r.answers || {}).filter(function (cid) { return r.answers[cid] && r.answers[cid].correct === true; }).length;
      out.chips = [
        { l: "응답", v: answered + "명" },
        { l: "⭕ O", v: (counts.O || 0) + "명", tone: "cyan" },
        { l: "❌ X", v: (counts.X || 0) + "명", tone: "pink" },
      ];
      if (r.revealed || isEnded) {
        out.chips.push({ l: "정답", v: r.answer === "X" ? "❌ X" : "⭕ O", tone: "yellow" });
        out.chips.push({ l: "정답자", v: correctN + "명", tone: "yellow" });
      }
      const o = counts.O || 0, x = counts.X || 0, sum = o + x;
      const rv = r.revealed || isEnded;
      let oxExtra = `<div class="rl-ox-card">
        <div class="rl-ox-meta">${r.category ? `<span class="rl-ox-cat">${escapeHtml(r.category)}</span>` : ""}${r.deckPos ? `<span class="rl-ox-pos">${r.deckPos}/${r.deckTotal || 10}번 문제</span>` : ""}</div>
        <div class="rl-ox-q">${escapeHtml(r.question || "")}</div>
        ${rv ? `<div class="rl-ox-ans">정답은 <b>${r.answer === "X" ? "❌ X" : "⭕ O"}</b>!</div>${r.explain ? `<div class="rl-ox-explain"><span class="roe-tag">💡 해설</span>${escapeHtml(r.explain)}</div>` : ""}` : `<div class="rl-ox-wait">정답 공개를 누르면 정답과 해설이 여기에 표시됩니다.</div>`}
      </div>`;
      if (sum > 0) {
        oxExtra += `<div class="rl-split">
          <div class="rl-split-bar"><span style="width:${Math.round(o / sum * 100)}%"></span></div>
          <div class="rl-split-cap"><span>⭕ O ${o}표</span><span>❌ X ${x}표</span></div>
        </div>`;
      }
      const ranking = (st.oxRanking || []).slice(0, 5);
      const gains = r.pointsAwarded || {};
      const anyPts = (st.oxRanking || []).some(function (q) { return Number(q.points || 0) > 0; });
      const oxOrdMap = {};
      (r.correctOrder || []).forEach(function (o) { oxOrdMap[o.clientId] = o; });
      if (rv && r.autoNextAt) {
        oxExtra += `<div class="rl-autonext" data-at="${r.autoNextAt}">⏭️ 자동 다음 문제 <b class="rl-autonext-num" data-at="${r.autoNextAt}">…</b>초 후 시작!</div>`;
      }
      if (anyPts || (rv && r.setComplete)) {
        oxExtra += `<div class="rl-ox-points" id="rmOxPointsBoard">
          <div class="rl-ox-points-head"><span>🏆 OX 포인트 순위${r.setComplete ? " · 최종" : ""}</span><span class="rl-ox-pts-meta">세트 ${Number(st.oxRoundsPlayed) || 0}문제</span></div>
          ${ranking.map(function (q, i) {
            const g = rv ? Number(gains[q.clientId] || 0) : null;
            return `<div class="rl-ox-pr ${i === 0 ? "top" : ""}">
              <span class="rl-ox-pr-rank">${i + 1}</span>
              <span class="rl-ox-pr-name">${q.demo ? "🤖 " : ""}${escapeHtml(q.name)}</span>
              ${g != null ? `<span class="rl-ox-pr-gain ${g > 0 ? "plus" : "zero"}">${g > 0 ? "+" + g + "P" : "+0P"}</span>` : ""}
              <b class="rl-ox-pr-pts">${Number(q.points || 0)}P</b>
            </div>`;
          }).join("")}
        </div>`;
      }
      out.extraHtml = oxExtra;
      // /remote 결과(이번 라운드 결과 섹션): OX 포인트 순위 1~5등 (먼저 누른 순서·반응시간 함께 표시)
      if (anyPts || (rv && r.setComplete)) {
        out.rows = ranking.map(function (q) {
          const g = rv ? Number(gains[q.clientId] || 0) : null;
          const o = oxOrdMap[q.clientId];
          const metric = rv
            ? `${Number(q.points || 0)}P (이번 ${g > 0 ? "+" + g + "P" : "+0P"}${o ? ` · ${o.order}번째 · ${(Number(o.responseMs || 0) / 1000).toFixed(1)}초` : ""})`
            : `${Number(q.points || 0)}P`;
          return mkRow(q.clientId, pm, metric, {
            name: q.name, team: q.team,
            winner: !!(rv && wm[q.clientId]),
          });
        });
        out.boardNote = "";
        if (rv && r.setComplete) out.note = `🏁 ${r.deckTotal || 10}문제 세트 완료 · 🏆 OX 최종 1~5등!`;
      } else if (rv) {
        out.rows = (r.winners || []).slice(0, 5).map(function (w) {
          return mkRow(w.clientId, pm, (w.choice === "X" ? "❌" : "⭕") + " 정답 · +0P", {
            name: w.name, team: w.team, winner: true,
          });
        });
        if (!out.rows.length) out.boardNote = "아직 OX 포인트가 없어요. 다음 문제에서 정답을 맞혀 보세요!";
      } else {
        out.boardNote = "⏳ 정답을 공개하면 OX 포인트 순위 1~5등이 여기에 표시됩니다.";
      }
      if (rv && r.hasNext && !r.autoNextAt) out.note = `▶ 다음 문제 (${r.nextPos}/${r.deckTotal || 10}) 대기 중 — ▶ 다음 문제 버튼을 누르세요!`;
      return out;
    }

    if (key === "chosung") {
      const subs = r.submissions || {};
      const list = Object.keys(subs).filter(function (cid) { return !!pm[cid]; }).map(function (cid) {
        const s = subs[cid] || {};
        return { cid: cid, text: s.text || "", correct: !!s.correct, at: Number(s.at) || 0 };
      }).sort(function (a, b) { return a.at - b.at; });
      const correctList = list.filter(function (x) { return x.correct; });
      out.chips = [
        { l: "제출", v: (r.submittedCount || 0) + "명" },
        { l: "정답", v: (r.correctCount || correctList.length) + "명", tone: "cyan" },
      ];
      if (r.answer) out.chips.push({ l: "정답", v: (r.revealed || isEnded) ? r.answer : "비공개", tone: "yellow" });
      out.rows = correctList.slice(0, 5).map(function (x) {
        const w = wm[x.cid];
        const p = pm[x.cid];
        const t = r.startedAt ? Math.max(0, (x.at - r.startedAt) / 1000) : 0;
        return mkRow(x.cid, pm, `"${x.text}" · ${t.toFixed(1)}초`, {
          name: p ? p.name : "참가자", team: p ? p.team : null, winner: !!w,
        });
      });
      if (!out.rows.length) {
        out.boardNote = isEnded ? "정답자가 없어요." : ((r.submittedCount || 0) > 0 ? `아직 정답자가 없어요 · 제출 ${r.submittedCount}명` : "아직 제출한 참가자가 없어요.");
      }
      const csRanking = (st.chosungRanking || []).slice(0, 5);
      const csGains = r.pointsAwarded || {};
      const csPts = (st.chosungRanking || []).some(function (q) { return Number(q.points || 0) > 0; });
      if (r.revealed || isEnded) {
        if (csPts || r.setComplete) {
          out.rows = csRanking.map(function (q) {
            const g = Number(csGains[q.clientId] || 0);
            return mkRow(q.clientId, pm, `${Number(q.points || 0)}P (이번 ${g > 0 ? "+" + g + "P" : "+0P"})`, {
              name: q.name, team: q.team, winner: !!(wm[q.clientId]),
            });
          });
          out.boardNote = "";
        }
      }
      let csExtra = "";
      if (r.revealed && r.autoNextAt) csExtra += `<div class="rl-autonext" data-at="${r.autoNextAt}">⏭️ 자동 다음 문제 <b class="rl-autonext-num" data-at="${r.autoNextAt}">…</b>초 후 시작!</div>`;
      if (r.category || r.level || r.deckPos) {
        csExtra += `<div class="rl-ox-meta" style="margin-top:4px">${r.category ? `<span class="rl-ox-cat">${escapeHtml(r.category)}</span>` : ""}${r.level ? `<span class="ox-level-badge lv-${r.level}">난이도 ${r.level}</span>` : ""}${r.deckPos ? `<span class="rl-ox-pos">${r.deckPos}/${r.deckTotal || 10}번 문제</span>` : ""}</div>`;
      }
      if (csPts || (isEnded && r.setComplete)) {
        csExtra += `<div class="rl-ox-points" id="rmChosungPointsBoard">
          <div class="rl-ox-points-head"><span>🏆 초성 포인트 순위${r.setComplete ? " · 최종" : ""}</span><span class="rl-ox-pts-meta">세트 ${Number(st.chosungRoundsPlayed) || 0}문제</span></div>
          ${csRanking.map(function (q, i) {
            const g = (r.revealed || isEnded) ? Number(csGains[q.clientId] || 0) : null;
            return `<div class="rl-ox-pr ${i === 0 ? "top" : ""}">
              <span class="rl-ox-pr-rank">${i + 1}</span>
              <span class="rl-ox-pr-name">${q.demo ? "🤖 " : ""}${escapeHtml(q.name)}</span>
              ${g != null ? `<span class="rl-ox-pr-gain ${g > 0 ? "plus" : "zero"}">${g > 0 ? "+" + g + "P" : "+0P"}</span>` : ""}
              <b class="rl-ox-pr-pts">${Number(q.points || 0)}P</b>
            </div>`;
          }).join("")}
        </div>`;
      }
      out.extraHtml = csExtra;
      if (isEnded && r.setComplete) out.note = `🏁 ${r.deckTotal || 10}문제 세트 완료 · 🏆 초성 최종 1~5등!`;
      else if (isEnded && r.hasNext && !r.autoNextAt) out.note = `▶ 다음 문제 (${r.nextPos}/${r.deckTotal || 10}) 대기 중 — ▶ 다음 문제 버튼을 누르세요!`;
      return out;
    }

    if (key === "lucky") {
      const revealed = r.winners || [];
      const total = r.totalWinners || 0;
      out.chips = [
        { l: "공 배출", v: revealed.length + "/" + total + "공", tone: "yellow" },
        { l: "후보", v: (r.candidates || []).length + "명" },
      ];
      let nextTxt = "";
      if (isPlaying && r.startedAt && r.revealTimes && revealed.length < total) {
        const el = now - r.startedAt;
        const next = r.revealTimes.find(function (t) { return el < t; });
        if (next != null) nextTxt = "다음 공까지 " + Math.max(0, (next - el) / 1000).toFixed(1) + "초";
      }
      if (isPlaying) out.note = nextTxt ? `🎱 로또 추첨 중 · ${nextTxt}` : `🎱 로또 추첨 중 · ${revealed.length}/${total} 공 배출`;
      out.extraHtml = revealed.length ? `<div class="rl-lotto-list">${revealed.map(function (w) {
        return `<span class="rl-lotto-item">${Q.lottoNameBallHtml(w.drawNumber != null ? w.drawNumber : 1, w.name, "sm-name", "38px")}<b>${escapeHtml(w.name)}</b><span class="rl-lotto-pts">럭키 드로우 당첨</span></span>`;
      }).join("")}</div>` : "";
      out.rows = revealed.slice(0, 5).map(function (w) {
        return mkRow(w.clientId, pm, "럭키 드로우 당첨", {
          name: w.name, team: w.team, winner: true,
        });
      });
      if (!out.rows.length) out.boardNote = isPlaying ? "🎱 두구두구… 곧 첫 번째 당첨 공이 나옵니다!" : "라운드를 시작하면 당첨 공이 여기에 표시됩니다.";
      return out;
    }

    if (key === "balloon") {
      const pumps = r.pumps || {};
      const pumpList = entriesOf(pumps).filter(function (e) { return !!pm[e.id]; }).map(function (e) {
        const p = pm[e.id];
        return { cid: e.id, name: p.name, team: p.team, count: Number(e.v) || 0 };
      }).sort(function (a, b) { return b.count - a.count; });
      const totalPumps = pumpList.reduce(function (a, x) { return a + x.count; }, 0);
      const maxPump = pumpList.length ? pumpList[0].count : 0;
      if (r.teamMode) {
        const pa = Math.round(((r.pressure || {}).A) || 0), pb = Math.round(((r.pressure || {}).B) || 0);
        out.chips = [
          { l: "레드팀 압력", v: pa + "%", tone: "pink" },
          { l: "블루팀 압력", v: pb + "%", tone: "cyan" },
          { l: "총 펌프", v: totalPumps + "회" },
        ];
        out.extraHtml = `<div class="rl-dual">
          <div class="rl-dual-row"><span class="rl-dual-name">레드팀</span><div class="rl-meter"><div class="rl-meter-fill pink" style="width:${Math.min(100, pa)}%"></div></div><b>${pa}%</b></div>
          <div class="rl-dual-row"><span class="rl-dual-name">블루팀</span><div class="rl-meter"><div class="rl-meter-fill cyan" style="width:${Math.min(100, pb)}%"></div></div><b>${pb}%</b></div>
        </div>`;
        if (isEnded && r.winningTeam) out.note = `🏆 ${teamName(r.winningTeam)} 우승!`;
      } else {
        const p = Math.round(((r.pressure || {}).ALL) || 0);
        out.chips = [
          { l: "풍선 압력", v: p + "%", tone: p >= 80 ? "pink" : "yellow" },
          { l: "총 펌프", v: totalPumps + "회" },
          { l: "최다 펌프", v: maxPump + "회" },
        ];
        out.extraHtml = `<div class="rl-dual">
          <div class="rl-dual-row"><span class="rl-dual-name">🎈 풍선</span><div class="rl-meter"><div class="rl-meter-fill ${p >= 80 ? "pink" : "yellow"}" style="width:${Math.min(100, p)}%"></div></div><b>${p}%</b></div>
        </div>`;
      }
      if (isEnded && r.popped && r.poppedByName) out.note = `💥 팡! ${r.poppedByName}님이 풍선을 터뜨렸어요!`;
      out.rows = pumpList.slice(0, 5).map(function (x) {
        const w = wm[x.cid];
        return mkRow(x.cid, pm, x.count + "회 펌프", {
          name: x.name, team: x.team, bar: maxPump ? (x.count / maxPump) * 100 : 0,
          winner: !!w,
        });
      });
      if (!out.rows.length) out.boardNote = isPlaying ? "아직 펌프질한 참가자가 없어요!" : "펌프 기록이 없어요.";
      return out;
    }

    if (key === "reaction") {
      const stops = r.stops || {};
      const list = entriesOf(stops).filter(function (e) { return !!pm[e.id]; }).map(function (e) {
        const p = pm[e.id];
        return { cid: e.id, name: p.name, team: p.team, elapsed: Number(e.v && e.v.elapsed) || 0, diff: Number(e.v && e.v.diff) || 0 };
      }).sort(function (a, b) { return a.diff - b.diff; });
      const hidden = now >= (r.hideAt || 0);
      const remMs = Math.max(0, (r.deadlineAt || 0) - now);
      out.chips = [
        { l: "타이머", v: hidden ? "🙈 숨김" : "👁 표시 중", tone: hidden ? "pink" : "cyan" },
        { l: "STOP", v: list.length + "명", tone: list.length ? "yellow" : "" },
        { l: "남은 시간", v: formatSec(remMs / 1000) },
      ];
      if (isPlaying) out.note = hidden ? "🙈 타이머 숨김 — 참가자 STOP 대기 중" : `👁 타이머 표시 중 — ${Math.max(0, ((r.hideAt || 0) - now) / 1000).toFixed(1)}초 후 숨김`;
      out.rows = list.slice(0, 5).map(function (x) {
        const w = wm[x.cid];
        return mkRow(x.cid, pm, `${(x.elapsed / 1000).toFixed(2)}초 · 오차 ${(x.diff / 1000).toFixed(3)}초`, {
          name: x.name, team: x.team, winner: !!w,
          bar: Math.max(0, 100 - (x.diff / 1000) * 25),
        });
      });
      if (!out.rows.length) out.boardNote = isPlaying ? (hidden ? "아직 STOP 기록이 없어요!" : "타이머가 사라진 뒤 STOP을 누를 수 있어요!") : "STOP 기록이 없어요.";
      return out;
    }

    if (key === "stroop") {
      const total = r.total || 8;
      const list = (r.rows || []).slice();
      const finishedN = list.filter(function (x) { return x.finished; }).length;
      const maxProg = list.reduce(function (a, x) { return Math.max(a, x.progress || 0); }, 0);
      const wrongN = list.reduce(function (a, x) { return a + (x.wrong || 0); }, 0);
      out.chips = [
        { l: "난이도", v: r.stroopDifficulty || "중", tone: "cyan" },
        { l: "완주", v: finishedN + "명", tone: finishedN ? "cyan" : "" },
        { l: "최고", v: maxProg + "/" + total + "문제", tone: "yellow" },
        { l: "총 오답", v: wrongN + "회" },
      ];
      out.rows = list.slice(0, 5).map(function (x) {
        const w = wm[x.clientId];
        const metric = (x.finished && x.finishMs) ? `${(x.finishMs / 1000).toFixed(2)}초 완주` : `${x.progress || 0}/${total}문제${x.wrong ? ` · 오답 ${x.wrong}` : ""}`;
        return mkRow(x.clientId, pm, metric, {
          name: x.name, team: x.team, bar: total ? ((x.progress || 0) / total) * 100 : 0,
          winner: !!w,
        });
      });
      if (!out.rows.length) out.boardNote = "참가자가 없어요.";
      return out;
    }

    if (key === "race") {
      const racers = (r.racers || []).slice();
      const sorted = racers.slice().sort(function (a, b) { return (b.progress || 0) - (a.progress || 0); });
      const leader = sorted[0];
      out.chips = [
        { l: "1위", v: leader ? `${leader.name} ${Math.round((leader.progress || 0) * 100)}%` : "—", tone: "yellow" },
        { l: "참가", v: racers.length + "명" },
      ];
      if (isEnded) {
        out.rows = (r.winners || []).slice(0, 5).map(function (w) {
          return mkRow(w.clientId, pm, "🏁 결승선 통과", { name: w.name, team: w.team, winner: true });
        });
        if (!out.rows.length) out.boardNote = "결승선을 통과한 참가자가 없어요.";
      } else {
        out.rows = sorted.slice(0, 5).map(function (x) {
          return mkRow(x.clientId, pm, `${Math.round((x.progress || 0) * 100)}%`, {
            name: x.name, team: x.team, bar: (x.progress || 0) * 100,
          });
        });
        if (!out.rows.length) out.boardNote = "참가자가 없어요.";
      }
      return out;
    }

    if (key === "dog") {
      const list = entriesOf(r.levels).filter(function (e) { return !!pm[e.id]; }).map(function (e) {
        const p = pm[e.id];
        return { cid: e.id, name: p.name, team: p.team, level: Number(e.v) || 0 };
      }).sort(function (a, b) { return b.level - a.level; });
      const max = list.length ? list[0].level : 0;
      out.chips = [
        { l: "최고 소리", v: max > 0 ? max.toFixed(1) + "/100" : "대기", tone: "yellow" },
        { l: "참가", v: list.length + "명" },
      ];
      out.rows = list.slice(0, 5).map(function (x) {
        const w = wm[x.cid];
        return mkRow(x.cid, pm, x.level.toFixed(1) + "/100", {
          name: x.name, team: x.team, bar: x.level, winner: !!w,
        });
      });
      if (!out.rows.length) out.boardNote = "참가자가 없어요.";
      else if (max <= 0 && isPlaying) out.boardNote = "아직 소리를 낸 참가자가 없어요!";
      return out;
    }

    if (key === "kart") {
      const players = r.players || {};
      const list = Object.keys(players).filter(function (cid) { return !!pm[cid]; }).map(function (cid) {
        const ps = players[cid] || {}, p = pm[cid];
        return { cid: cid, name: p.name, team: p.team, progress: Number(ps.progress) || 0, finished: !!ps.finished, finishTime: ps.finishTime, boosts: Number(ps.boosts) || 0 };
      }).sort(function (a, b) {
        if (a.finished !== b.finished) return a.finished ? -1 : 1;
        if (a.finished && b.finished) return (a.finishTime || 0) - (b.finishTime || 0);
        return b.progress - a.progress;
      });
      const finishedN = list.filter(function (x) { return x.finished; }).length;
      if (r.teamMode) {
        const ts = r.teamStats || {};
        const a = ts.A || { avg: 0 }, b = ts.B || { avg: 0 };
        const av = Math.round(a.avg || 0), bv = Math.round(b.avg || 0);
        out.chips = [
          { l: "레드팀 평균", v: av + "%", tone: "pink" },
          { l: "블루팀 평균", v: bv + "%", tone: "cyan" },
          { l: "완주", v: finishedN + "명" },
        ];
        out.extraHtml = `<div class="rl-dual">
          <div class="rl-dual-row"><span class="rl-dual-name">레드팀</span><div class="rl-meter"><div class="rl-meter-fill pink" style="width:${Math.min(100, av)}%"></div></div><b>${av}%</b></div>
          <div class="rl-dual-row"><span class="rl-dual-name">블루팀</span><div class="rl-meter"><div class="rl-meter-fill cyan" style="width:${Math.min(100, bv)}%"></div></div><b>${bv}%</b></div>
        </div>`;
        if (isEnded && r.winningTeam) out.note = `🏆 ${teamName(r.winningTeam)} 우승!`;
      } else {
        const leader = list[0];
        out.chips = [
          { l: "1위", v: leader ? `${leader.name} ${leader.progress.toFixed(0)}%` : "—", tone: "yellow" },
          { l: "완주", v: finishedN + "명" },
        ];
      }
      out.rows = list.slice(0, 5).map(function (x) {
        const w = wm[x.cid];
        return mkRow(x.cid, pm, `${x.progress.toFixed(1)}%${x.boosts ? " · 🚀" + x.boosts : ""}`, {
          name: x.name, team: x.team, bar: x.progress, winner: !!w,
        });
      });
      if (!out.rows.length) out.boardNote = "참가자가 없어요.";
      return out;
    }

    if (key === "snowball") {
      const scores = r.scores || {}, throwsM = r.throws || {};
      const maxThrows = r.maxThrows || 5;
      const list = entriesOf(scores).filter(function (e) { return !!pm[e.id]; }).map(function (e) {
        const p = pm[e.id];
        return { cid: e.id, name: p.name, team: p.team, score: Number(e.v) || 0, throws: Number(throwsM[e.id]) || 0 };
      }).sort(function (a, b) { return (b.score - a.score) || (b.throws - a.throws); });
      const maxScore = list.length ? list[0].score : 0;
      const totalThrows = list.reduce(function (a, x) { return a + x.throws; }, 0);
      out.chips = [
        { l: "최고 점수", v: maxScore + "점", tone: "yellow" },
        { l: "총 투척", v: totalThrows + "개" },
        { l: "참가", v: list.length + "명" },
      ];
      out.rows = list.slice(0, 5).map(function (x) {
        const w = wm[x.cid];
        return mkRow(x.cid, pm, `${x.score}점 · ${x.throws}/${maxThrows}회`, {
          name: x.name, team: x.team, bar: maxScore ? (x.score / maxScore) * 100 : 0,
          winner: !!w,
        });
      });
      if (!out.rows.length) out.boardNote = "참가자가 없어요.";
      return out;
    }

    if (key === "bowling") {
      const players = r.players || {};
      const list = Object.keys(players).filter(function (cid) { return !!pm[cid]; }).map(function (cid) {
        const ps = players[cid] || {}, p = pm[cid];
        return { cid: cid, name: p.name, team: p.team, total: Number(ps.total) || 0, frame: Number(ps.frame) || 0, done: !!ps.done };
      }).sort(function (a, b) {
        return (b.total - a.total) || ((a.done ? 0 : 1) - (b.done ? 0 : 1));
      });
      const maxTotal = list.length ? list[0].total : 0;
      out.chips = [
        { l: "최다 핀", v: maxTotal + "핀", tone: "yellow" },
        { l: "참가", v: list.length + "명" },
      ];
      out.rows = list.slice(0, 5).map(function (x) {
        const w = wm[x.cid];
        const frameTxt = x.done ? "완료" : Math.min(3, x.frame + 1) + "프레임";
        return mkRow(x.cid, pm, `${x.total}핀 · ${frameTxt}`, {
          name: x.name, team: x.team, bar: Math.min(100, (x.total / 30) * 100),
          winner: !!w,
        });
      });
      if (!out.rows.length) out.boardNote = isPlaying ? "아직 굴린 참가자가 없어요!" : "볼링 참가자가 없어요.";
      return out;
    }

    if (key === "decibel") {
      const peaks = r.peaks || {}, latest = r.latest || {};
      const list = entriesOf(peaks).filter(function (e) { return !!pm[e.id]; }).map(function (e) {
        const p = pm[e.id];
        return { cid: e.id, name: p.name, team: p.team, peak: Number(e.v) || 0, live: Number(latest[e.id]) || 0 };
      }).sort(function (a, b) { return b.peak - a.peak; });
      const top = list[0];
      const maxLive = list.reduce(function (a, x) { return Math.max(a, x.live); }, 0);
      out.chips = [
        { l: "최고 dB", v: top && top.peak > 0 ? top.peak.toFixed(1) + " dB" : "기록 대기", tone: "yellow" },
        { l: "현재 최고", v: maxLive > 0 ? maxLive.toFixed(1) + " dB" : "—", tone: "pink" },
      ];
      out.rows = list.slice(0, 5).map(function (x) {
        const w = wm[x.cid];
        return mkRow(x.cid, pm, x.peak > 0 ? x.peak.toFixed(1) + " dB" : "—", {
          name: x.name, team: x.team, bar: x.peak > 0 ? Math.max(2, Math.min(100, ((x.peak - 30) / 120) * 100)) : 0,
          winner: !!w,
        });
      });
      if (!out.rows.length) out.boardNote = "참가자가 없어요.";
      else if (!(top && top.peak > 0)) out.boardNote = "아직 소리 기록이 없어요 — 마이크나 버튼으로 소리쳐 보세요!";
      return out;
    }

    if (key === "minority") {
      const revealed = !!r.revealed;
      const counts = r.counts || { A: 0, B: 0 };
      const ranking = (st.minorityRanking || []).slice(0, 5);
      const anyPts = ranking.some(function (q) { return Number(q.points || 0) > 0; });
      out.chips = [
        { l: "문제", v: r.deckPos ? `${r.deckPos}/${r.deckTotal || 5}` : "단일", tone: "cyan" },
        { l: "선택", v: `${r.answeredCount || 0}명`, tone: "yellow" },
      ];
      if (revealed) {
        if (r.tie) out.chips.push({ l: "결과", v: "동점! 전원 +50P", tone: "pink" });
        else if (r.unanimous) out.chips.push({ l: "결과", v: "전원 같은 선택 0P", tone: "pink" });
        else out.chips.push({ l: "소수파", v: `${r.minoritySide || "?"} ${counts[r.minoritySide] || 0}명 +100P`, tone: "pink" });
      }
      const maxPts = Math.max(100, Number((ranking[0] || {}).points || 0));
      if (anyPts || revealed) {
        out.rows = ranking.map(function (q) {
          const w = wm[q.clientId];
          return mkRow(q.clientId, pm, `${Number(q.points || 0)}P`, {
            name: q.name, team: q.team, bar: Math.min(100, (Number(q.points || 0) / maxPts) * 100), winner: !!w,
          });
        });
      } else {
        out.boardNote = "아직 소수결 포인트 기록이 없어요 — 소수파를 고르면 +100P!";
      }
      return out;
    }

    if (key === "shake") {
      const scores = r.scores || {}, shakes = r.shakes || {}, bad = r.bad || {};
      const list = entriesOf(scores).filter(function (e) { return !!pm[e.id]; }).map(function (e) {
        const p = pm[e.id];
        return { cid: e.id, name: p.name, team: p.team, score: Number(e.v) || 0, shakes: Number(shakes[e.id]) || 0, bad: Number(bad[e.id]) || 0 };
      }).sort(function (a, b) { return (b.score - a.score) || (b.shakes - a.shakes); });
      const top = list[0];
      const maxSc = Math.max(1, top ? top.score : 0);
      out.chips = [
        { l: "난이도", v: r.shakeDifficulty || "중", tone: "cyan" },
        { l: "최고", v: top && top.score > 0 ? top.score + "점" : "—", tone: "yellow" },
        { l: "흔들기 합계", v: list.reduce(function (a, x) { return a + x.shakes; }, 0) + "회", tone: "pink" },
      ];
      out.rows = list.slice(0, 5).map(function (x) {
        const w = wm[x.cid];
        return mkRow(x.cid, pm, `${x.score}점 · ${x.shakes}회${x.bad ? " · 🔴" + x.bad : ""}`, {
          name: x.name, team: x.team, bar: Math.min(100, (x.score / maxSc) * 100), winner: !!w,
        });
      });
      if (!out.rows.length) out.boardNote = "참가자가 없어요.";
      else if (!(top && top.score > 0)) out.boardNote = "아직 흔들기 기록이 없어요 — 폰을 흔들거나 버튼을 눌러 보세요!";
      return out;
    }

    return out;
  }

  function renderRoundRows(live, st) {
    if (!live.rows.length) {
      return `<div class="empty-note rrl-empty">${escapeHtml(live.boardNote || "라운드를 시작하면 1~5등 결과가 여기에 표시됩니다.")}</div>`;
    }
    return live.rows.slice(0, 5).map(function (row, i) {
      const rank = i + 1;
      const cls = "rrl-row rank-" + rank + (row.winner ? " winner" : "") + (row.bar != null ? " has-bar" : "");
      return `<div class="${cls}">
        <span class="rrl-rank">${rank}</span>
        <span class="rrl-name">${row.demo ? "🤖 " : ""}${escapeHtml(row.name)}${st.mode === "team" && row.team ? ` <span class="team-pill ${row.team === "B" ? "team-b" : "team-a"}">${teamName(row.team)}</span>` : ""}</span>
        <span class="rrl-right">
          ${row.metric ? `<span class="rrl-metric">${escapeHtml(row.metric)}</span>` : ""}
          ${row.winner && st.activeGame === "lucky" ? `<span class="rrl-pts">🏆 당첨</span>` : ""}
        </span>
        ${row.bar != null ? `<div class="rrl-bar"><div class="rrl-fill" style="width:${Math.max(2, Math.round(row.bar))}%"></div></div>` : ""}
      </div>`;
    }).join("");
  }

  function setCachedHtml(el, key, html) {
    if (liveCache[key] === html) return;
    liveCache[key] = html;
    el.innerHTML = html;
  }

  function updateLivePanel() {
    if (!state || !els.rmLiveSection) return;
    const st = state;
    const now = serverNow();
    const key = st.activeGame;
    const g = key ? GAME_MAP[key] : null;
    const r = (st.round && !st.round.preview) ? st.round : null;
    const hasRound = !!(r && (st.phase === "countdown" || st.phase === "playing" || st.phase === "ended"));
    const pm = playerMap(st);
    const icon = g ? g.icon : "🎮";
    const name = g ? g.name : "게임을 선택하세요";

    let phaseKey = "idle", badge = "대기", big = "—", ratio = null, note = "";
    if (st.phase === "countdown" && hasRound) {
      phaseKey = "countdown";
      const rem = st.countdownEndsAt ? Math.max(0, st.countdownEndsAt - now) : 0;
      const n = Math.max(1, Math.ceil(rem / 1000));
      badge = "카운트다운 3·2·1";
      big = String(n);
      ratio = Math.min(100, Math.max(0, (1 - rem / 3000) * 100));
      note = `⏳ ${g ? g.name : "게임"} · ${n}초 후 시작!`;
    } else if (st.phase === "playing" && hasRound) {
      phaseKey = "playing";
      const endAt = r.endsAt || (key === "reaction" ? r.deadlineAt : null);
      if (endAt) {
        const remMs = Math.max(0, endAt - now);
        big = formatSec(remMs / 1000);
        badge = `진행 중 · 남은 ${formatSec(remMs / 1000)}`;
        const totalMs = Math.max(1, endAt - (r.startedAt || endAt));
        ratio = Math.min(100, Math.max(0, (1 - remMs / totalMs) * 100));
      } else {
        big = "LIVE";
        badge = "진행 중";
        ratio = null;
      }
      note = "🟢 진행 중";
    } else if (st.phase === "ended" && hasRound) {
      phaseKey = "ended";
      badge = "종료";
      big = "종료";
      ratio = 100;
      note = "라운드 종료 · 이번 라운드 최종 결과를 확인하세요.";
    } else {
      phaseKey = "idle";
      badge = "대기";
      big = "—";
      ratio = 0;
      note = g ? `미리보기 · ${g.name} — 시작 버튼을 누르면 3·2·1 카운트다운 후 시작!` : "게임을 선택하면 실시간 진행 상황이 표시됩니다.";
    }

    const live = (hasRound && st.phase !== "countdown")
      ? liveForGame(key, st, r, pm, now, st.phase === "playing", st.phase === "ended")
      : {
        chips: [], extraHtml: "", rows: [], note: "", summary: "",
        boardNote: st.phase === "countdown" ? "⏳ 카운트다운 후 시작됩니다 — 곧 1~5등 결과가 표시돼요!" : "라운드를 시작하면 1~5등 결과가 여기에 표시됩니다.",
      };
    if (live.note && phaseKey !== "idle") note = live.note;

    if (liveLast.phase !== phaseKey) {
      liveLast.phase = phaseKey;
      els.rmLiveBadge.className = "rl-badge " + phaseKey;
      els.rmLiveTimer.className = "rl-timer " + phaseKey;
    }
    els.rmLiveIcon.textContent = icon;
    els.rmLiveGame.textContent = name;
    if (liveLast.badge !== badge) { liveLast.badge = badge; els.rmLiveBadge.textContent = badge; }
    if (liveLast.timer !== big) { liveLast.timer = big; els.rmLiveTimer.textContent = big; }
    if (liveLast.note !== note) { liveLast.note = note; els.rmLiveNote.textContent = note; }
    const pct = ratio == null ? 0 : Math.round(ratio);
    if (liveLast.ratio !== pct) { liveLast.ratio = pct; els.rmLiveBarFill.style.width = pct + "%"; }

    setCachedHtml(els.rmLiveChips, "chips", live.chips.map(function (c) {
      return `<span class="rl-chip ${c.tone || ""}"><span class="rl-chip-l">${escapeHtml(c.l)}</span><b>${escapeHtml(c.v)}</b></span>`;
    }).join(""));
    setCachedHtml(els.rmLiveExtra, "extra", live.extraHtml || "");

    let roundMeta = "1~5등";
    if (phaseKey === "countdown") roundMeta = "곧 시작";
    else if (phaseKey === "playing") roundMeta = "진행 중 · 실시간 1~5등";
    else if (phaseKey === "ended") roundMeta = "종료 · 최종 1~5등";
    els.rmRoundMeta.textContent = roundMeta;
    setCachedHtml(els.rmRoundResults, "rows", renderRoundRows(live, st));
    const summary = (phaseKey === "ended" && live.summary) ? live.summary : "";
    setCachedHtml(els.rmRoundSummary, "summary", summary ? escapeHtml(summary) : "");
    els.rmRoundSummary.style.display = summary ? "block" : "none";
  }

  // ------------------------------------------------------------------ config panel
  function durationHtml(prefix, presets, current, min, max) {
    return `<div class="preset-row" id="${prefix}Presets">
        ${presets.map(function (v) {
          return `<button type="button" class="preset-chip ${Number(current) === v ? "active" : ""}" data-sec="${v}">${v}초</button>`;
        }).join("")}
        <span class="custom-sec-wrap"><input type="number" id="${prefix}Custom" min="${min}" max="${max}" step="1" value="${Number(current)}" inputmode="numeric" aria-label="직접 초 입력"><span class="small muted">초</span></span>
      </div>
      <div class="small muted">프리셋 1탭 선택 또는 직접 입력 (${min}~${max}초)</div>`;
  }

  function bindDuration(prefix, target, min, max, labelId) {
    const root = document.getElementById(prefix + "Presets");
    const custom = document.getElementById(prefix + "Custom");
    if (!root || !custom) return;
    function updateActive() {
      root.querySelectorAll(".preset-chip").forEach(function (b) {
        b.classList.toggle("active", Number(b.dataset.sec) === Number(target.duration));
      });
      const lb = labelId ? document.getElementById(labelId) : null;
      if (lb) lb.textContent = Number(target.duration) + "초";
    }
    root.querySelectorAll(".preset-chip").forEach(function (b) {
      b.addEventListener("click", function () {
        target.duration = Number(b.dataset.sec);
        custom.value = target.duration;
        updateActive(); saveDraft(); toast(`${target.duration}초로 설정했어요.`, "ok", 1100);
      });
    });
    custom.addEventListener("input", function () {
      const v = parseInt(custom.value, 10);
      if (!isNaN(v) && v >= min && v <= max) { target.duration = v; updateActive(); saveDraft(); }
    });
    custom.addEventListener("blur", function () {
      let v = parseInt(custom.value, 10);
      if (isNaN(v)) v = target.duration;
      v = Math.max(min, Math.min(max, v));
      target.duration = v; custom.value = v; updateActive(); saveDraft();
    });
  }

  function renderConfig(key) {
    const el = els.rmConfig;
    if (!key) {
      el.innerHTML = `<div class="config-note">게임을 선택하면 <b>시간 설정 · 퀴즈 출제 · 정답 공개</b> 버튼이 여기에 나타납니다. 모든 게임은 시작 시 <b>3초 카운트다운</b> 후 시작! 🚀</div>`;
      return;
    }
    const g = GAME_MAP[key];
    if (!g) return;
    let html = `<div class="config-note" style="margin-bottom:0"><b>${g.icon} ${escapeHtml(g.name)}</b> — ${escapeHtml(g.help)}</div>`;

    if (key === "clicker") {
      const cdiff = clickerDiffInfo(draft.clicker.clickerDifficulty || "중");
      html += `<label class="field-label">🎯 터치터치 난이도 <b id="rmClickerDiffLabel" style="color:var(--yellow)">${escapeHtml(cdiff.label)}</b></label>
        <div class="preset-row" id="rmClickerDiffRow">
          ${CLICKER_DIFFS.map(function (d) {
            const info = clickerDiffInfo(d);
            return `<button type="button" class="preset-chip ${cdiff.name === d ? "active" : ""}" data-diff="${d}">${escapeHtml(info.label)}</button>`;
          }).join("")}
        </div>
        <div class="small muted" id="rmClickerDiffNote" style="margin-bottom:8px">${escapeHtml(cdiff.desc)}</div>`;
      html += `<label class="field-label">⚡ 터치터치 시간 <b id="rmClickerDurLabel" style="color:var(--yellow)">${draft.clicker.duration}초</b></label>` + durationHtml("rmClickerDur", [10, 30], draft.clicker.duration, 5, 180) +
        `<div class="config-note"><b>10초·30초</b> 프리셋 또는 5~180초 직접 입력! <b>터치 수 제한 없음(∞)</b> · 한 손가락 단일 탭만 인정 · 가장 많이 누른 <b>상위 5명(1~5등)</b>이 결과에 표시됩니다!</div>`;
    } else if (key === "stroop") {
      const sdiff = stroopDiffInfo(draft.stroop.stroopDifficulty || "중");
      html += `<label class="field-label">🎨 색깔 눈치 난이도 <b id="rmStroopDiffLabel" style="color:var(--yellow)">${escapeHtml(sdiff.label)}</b></label>
        <div class="preset-row" id="rmStroopDiffRow">
          ${STROOP_DIFFS.map(function (d) {
            const info = stroopDiffInfo(d);
            return `<button type="button" class="preset-chip ${sdiff.name === d ? "active" : ""}" data-diff="${d}">${escapeHtml(info.chip)}</button>`;
          }).join("")}
        </div>
        <div class="small muted" id="rmStroopDiffNote" style="margin-bottom:8px">${escapeHtml(sdiff.desc)}</div>`;
      html += `<div class="config-note">글자 뜻 말고 <b>글자 색</b>과 같은 버튼을 빠르게! 완주 시간 + 오답 페널티로 <b>1~5등</b>!</div>`;
    } else if (key === "balloon") {
      html += `<label class="field-label">🎈 풍선 터뜨리기 제한 시간 <b id="rmBalloonDurLabel" style="color:var(--yellow)">${draft.balloon.duration}초</b></label>` +
        durationHtml("rmBalloonDur", [15, 20, 30, 40, 60], draft.balloon.duration, 5, 180) +
        `<div class="config-note">100% 도달 시 즉시 팡! 시간이 먼저 끝나면 최종 압력/순위로 우승자를 정해요. 기본 30초 · 40초·60초도 1탭!</div>`;
    } else if (key === "decibel") {
      html += `<label class="field-label">📢 데시벨 배틀 시간 <b id="rmDecibelDurLabel" style="color:var(--yellow)">${draft.decibel.duration}초</b></label>` +
        durationHtml("rmDecibelDur", [10, 15, 20], draft.decibel.duration, 5, 60) +
        `<div class="config-note">최고 데시벨 <b>Top 5</b> 시상! <b>120 dB 상한 없음</b> — 큰 소리로 외치면 계속 올라가요!</div>`;
    } else if (key === "minority") {
      if (draft.minority.category !== "__custom__" && !Q.minorityDeckValid(draft.minority)) {
        Q.minorityDrawAndApply(draft.minority, draft.minority.category || "all", draft.minority.total || 7);
        saveDraft();
      }
      html += Q.minorityConfigHtml("rmMn", draft.minority);
      html += `<div class="ox-points-box mn-points-box" id="rmMinorityPointsBox">
          <div class="opb-head"><span class="opb-title">🏆 소수결 포인트 순위</span><span class="opb-meta" id="rmMinorityPointsRounds">이번 세트 0문제</span></div>
          <div class="opb-rows" id="rmMinorityPointsTopRows"></div>
          <div class="ox-autonext-row">
            <button type="button" class="ox-autonext-toggle" id="rmMinorityAutoNextBtn">⏭️ 자동 다음 문제: ON</button>
            <span class="ox-autonext-sub">선택 공개 후 5초 뒤 다음 문제로 자동 넘김</span>
          </div>
          <button type="button" class="btn yellow block opb-reset" id="rmMinorityResetPointsBtn">🔄 소수결 포인트 초기화 (새 세트 시작)</button>
          <div class="small muted">적은 쪽(소수파)을 고른 사람만 <b>+100P</b> · 동점 전면 <b>+50P</b> · 한쪽에 몰리면 <b>0P</b> — <b>탈락 없이</b> 세트 끝까지!</div>
        </div>`;
    } else if (key === "shake") {
      const sdiff = shakeDiffInfo(draft.shake.shakeDifficulty || "중");
      html += `<label class="field-label">🥤 폰 흔들기 난이도 <b id="rmShakeDiffLabel" style="color:var(--yellow)">${escapeHtml(sdiff.label)}</b></label>
        <div class="preset-row" id="rmShakeDiffRow">
          ${SHAKE_DIFFS.map(function (d) {
            const info = shakeDiffInfo(d);
            return `<button type="button" class="preset-chip ${sdiff.name === d ? "active" : ""}" data-diff="${d}">${escapeHtml(info.chip)}</button>`;
          }).join("")}
        </div>
        <div class="small muted" id="rmShakeDiffNote" style="margin-bottom:8px">${escapeHtml(sdiff.desc)}</div>`;
      html += `<label class="field-label">🥤 폰 흔들기 시간 <b id="rmShakeDurLabel" style="color:var(--yellow)">${draft.shake.duration}초</b></label>` +
        durationHtml("rmShakeDur", [10, 15, 30], draft.shake.duration, 5, 180) +
        `<div class="config-note">🥤 하: 언제든 +1 · 중: 🟢 GO +1 / 🟡 HOLD 0 · 상: 🟢 +1 · ⚡ 피버 +2 · 🔴 멈춰!에서 흔들면 −2(0 미만 없음)! 무대와 폰 화면이 <b>같은 박자</b>로 표시됩니다.</div>`;
    } else if (key === "ox") {
      html += Q.oxConfigHtml("rmOx", draft.ox);
      html += `<button type="button" class="btn yellow block" id="rmRevealBtn" disabled>⭕❌ 정답 공개</button>`;
      html += `<div class="ox-points-box" id="rmOxPointsBox">
          <div class="opb-head"><span class="opb-title">🏆 OX 포인트 순위</span><span class="opb-meta" id="rmOxPointsRounds">이번 세트 0문제</span></div>
          <div class="opb-rows" id="rmOxPointsTopRows"></div>
          <div class="ox-autonext-row">
            <button type="button" class="ox-autonext-toggle" id="rmOxAutoNextBtn">⏭️ 자동 다음 문제: ON</button>
            <span class="ox-autonext-sub">정답 공개 후 5초 뒤 다음 문제로 자동 넘김</span>
          </div>
          <button type="button" class="btn yellow block opb-reset" id="rmOxResetPointsBtn">🔄 OX 포인트 초기화 (새 세트 시작)</button>
          <div class="small muted">먼저 정답을 누른 순서대로 1번째 <b>+150P</b> · 2번째 <b>+120P</b> · 3번째 <b>+100P</b> · 4번째 이후 <b>+80P</b> · 오답/미응답 0P — <b>탈락 없이</b> 모두가 10문제 세트 끝까지 참여!</div>
        </div>`;
    } else if (key === "chosung") {
      html += Q.chosungConfigHtml("rmCs", draft.chosung);
      html += `<button type="button" class="btn yellow block" id="rmRevealBtn" disabled>🔤 정답 공개</button>`;
      html += `<div class="ox-points-box cs-points-box" id="rmChosungPointsBox">
          <div class="opb-head"><span class="opb-title">🏆 초성 포인트 순위</span><span class="opb-meta" id="rmChosungPointsRounds">이번 세트 0문제</span></div>
          <div class="opb-rows" id="rmChosungPointsTopRows"></div>
          <div class="ox-autonext-row">
            <button type="button" class="ox-autonext-toggle" id="rmChosungAutoNextBtn">⏭️ 자동 다음 문제: ON</button>
            <span class="ox-autonext-sub">정답 공개 후 5초 뒤 다음 문제로 자동 넘김</span>
          </div>
          <button type="button" class="btn yellow block opb-reset" id="rmChosungResetPointsBtn">🔄 초성 포인트 초기화</button>
          <div class="small muted">빠른 정답 순으로 1위 <b>+150P</b> · 2위 <b>+120P</b> · 3위 <b>+100P</b> · 그 외 정답 <b>+80P</b> — <b>탈락 없이</b> 모두가 10문제 세트 끝까지 참여!</div>
        </div>`;
    } else {
      const notes = {
        lucky: "🎱 로또 추첨기! 참가자의 <b>입장명</b>이 적힌 로또 공이 섞이고, 당첨 공이 트레이로 하나씩 나와요. 당첨 인원만큼 뽑혀요.",
        reaction: "⏱️ 시작 후 <b>3초 동안 타이머 표시 → 사라짐</b>. 참가자가 10.00초에 가장 가깝게 STOP! 상위 1~5등 결과 표시.",
        stroop: "🎨 난이도 하/중/상 중 선택! 글자 뜻이 아니라 <b>글자 색</b>과 같은 버튼을 빠르게. 완주 시간 + 오답 페널티.",
        race: "🏃 참가자 전원 달리기! 먼저 결승선을 통과한 <b>상위 5명(1~5등)</b> 결과를 보여줘요!",
        dog: "🐶 15초 동안 마이크 데시벨 또는 버튼 연타로 강아지 부르기! 상위 1~5등 결과 표시.",
        kart: "🏎️ 좌·우 3레인 카트 레이스! 💨부스터 / 🪨장애물. 팀전에서는 두 팀 평균 진행률로 우승 팀 결정.",
        snowball: "❄️ 20초 · 5번 던지기. 꾹 눌러 충전 후 발사! 골든존(±4)에 맞히면 <b>40점</b>, 일반 존(±12)은 20점.",
        bowling: "🎳 3프레임 스와이프 볼링! 최다 핀 상위 1~5등 결과 표시.",
      };
      html += `<div class="config-note">${notes[key] || ""}</div>`;
    }
    el.innerHTML = html;

    if (key === "clicker") {
      bindDuration("rmClickerDur", draft.clicker, 5, 180, "rmClickerDurLabel");
      const diffRow = document.getElementById("rmClickerDiffRow");
      if (diffRow) diffRow.querySelectorAll(".preset-chip").forEach(function (b) {
        b.addEventListener("click", function () {
          const diff = CLICKER_DIFFS.indexOf(b.dataset.diff) >= 0 ? b.dataset.diff : "중";
          draft.clicker.clickerDifficulty = diff;
          diffRow.querySelectorAll(".preset-chip").forEach(function (x) { x.classList.toggle("active", x === b); });
          const info = clickerDiffInfo(diff);
          const lb = document.getElementById("rmClickerDiffLabel"); if (lb) lb.textContent = info.label;
          const nt = document.getElementById("rmClickerDiffNote"); if (nt) nt.textContent = info.desc;
          saveDraft(); toast(`터치터치 난이도: ${info.label}`, "ok", 1100);
        });
      });
    }
    if (key === "balloon") bindDuration("rmBalloonDur", draft.balloon, 5, 180, "rmBalloonDurLabel");
    if (key === "stroop") {
      const diffRow = document.getElementById("rmStroopDiffRow");
      if (diffRow) diffRow.querySelectorAll(".preset-chip").forEach(function (b) {
        b.addEventListener("click", function () {
          const diff = STROOP_DIFFS.indexOf(b.dataset.diff) >= 0 ? b.dataset.diff : "중";
          draft.stroop.stroopDifficulty = diff;
          diffRow.querySelectorAll(".preset-chip").forEach(function (x) { x.classList.toggle("active", x === b); });
          const info = stroopDiffInfo(diff);
          const lb = document.getElementById("rmStroopDiffLabel"); if (lb) lb.textContent = info.label;
          const nt = document.getElementById("rmStroopDiffNote"); if (nt) nt.textContent = info.desc;
          saveDraft(); toast(`색깔 눈치 난이도: ${info.label}`, "ok", 1100);
        });
      });
    }
    if (key === "decibel") bindDuration("rmDecibelDur", draft.decibel, 5, 60, "rmDecibelDurLabel");
    if (key === "minority") {
      Q.bindMinorityConfig("rmMn", draft.minority, {
        onEdit: function () { draftEditedSinceRound = true; saveDraft(); updateNowAndButtons(); },
        onRerender: function () { draftEditedSinceRound = true; saveDraft(); renderConfig("minority"); },
      });
      const rmMnReset = document.getElementById("rmMinorityResetPointsBtn");
      if (rmMnReset) rmMnReset.addEventListener("click", function () {
        rt.rpc("minority:reset_points").then(function (res) {
          toast(res.message || (res.ok ? "소수결 포인트를 초기화했어요." : "초기화 실패"), res.ok ? "ok" : "err");
        }).catch(function (e) { toast(e.message, "err"); });
      });
      const rmMnAuto = document.getElementById("rmMinorityAutoNextBtn");
      if (rmMnAuto) rmMnAuto.addEventListener("click", function () {
        rt.rpc("minority:set_auto_next", { enabled: !(state && state.minorityAutoNext) }).then(function (res) {
          toast(res.message || (res.ok ? "자동 다음 문제 설정을 바꿨어요." : "변경 실패"), res.ok ? "ok" : "err", 1600);
        }).catch(function (e) { toast(e.message, "err"); });
      });
      updateMinorityPointsControls();
    }
    if (key === "shake") {
      bindDuration("rmShakeDur", draft.shake, 5, 180, "rmShakeDurLabel");
      const sdRow = document.getElementById("rmShakeDiffRow");
      if (sdRow) sdRow.querySelectorAll(".preset-chip").forEach(function (b) {
        b.addEventListener("click", function () {
          const diff = SHAKE_DIFFS.indexOf(b.dataset.diff) >= 0 ? b.dataset.diff : "중";
          draft.shake.shakeDifficulty = diff;
          sdRow.querySelectorAll(".preset-chip").forEach(function (x) { x.classList.toggle("active", x === b); });
          const info = shakeDiffInfo(diff);
          const lb = document.getElementById("rmShakeDiffLabel"); if (lb) lb.textContent = info.label;
          const nt = document.getElementById("rmShakeDiffNote"); if (nt) nt.textContent = info.desc;
          saveDraft(); toast(`폰 흔들기 난이도: ${info.label}`, "ok", 1100);
        });
      });
    }
    if (key === "ox") {
      Q.bindOxConfig("rmOx", draft.ox, {
        onEdit: function () { draftEditedSinceRound = true; saveDraft(); updateNowAndButtons(); },
        onRerender: function () { draftEditedSinceRound = true; saveDraft(); renderConfig("ox"); },
      });
      const rmOxResetPts = document.getElementById("rmOxResetPointsBtn");
      if (rmOxResetPts) rmOxResetPts.addEventListener("click", function () {
        rt.rpc("ox:reset_points").then(function (res) {
          toast(res.message || (res.ok ? "OX 포인트를 초기화했어요." : "초기화 실패"), res.ok ? "ok" : "err");
        }).catch(function (e) { toast(e.message, "err"); });
      });
      const rmOxAutoBtn = document.getElementById("rmOxAutoNextBtn");
      if (rmOxAutoBtn) rmOxAutoBtn.addEventListener("click", function () {
        rt.rpc("ox:set_auto_next", { enabled: !(state && state.oxAutoNext) }).then(function (res) {
          toast(res.message || (res.ok ? "자동 다음 문제 설정을 바꿨어요." : "변경 실패"), res.ok ? "ok" : "err", 1600);
        }).catch(function (e) { toast(e.message, "err"); });
      });
      updateOxPointsControls();
    }
    if (key === "chosung") {
      Q.bindChosungConfig("rmCs", draft.chosung, {
        onEdit: function () { draftEditedSinceRound = true; saveDraft(); updateNowAndButtons(); },
        onRerender: function () { draftEditedSinceRound = true; saveDraft(); renderConfig("chosung"); },
      });
      const rmCsResetPts = document.getElementById("rmChosungResetPointsBtn");
      if (rmCsResetPts) rmCsResetPts.addEventListener("click", function () {
        rt.rpc("chosung:reset_points").then(function (res) {
          toast(res.message || (res.ok ? "초성 포인트를 초기화했어요." : "초기화 실패"), res.ok ? "ok" : "err");
        }).catch(function (e) { toast(e.message, "err"); });
      });
      const rmCsAutoBtn = document.getElementById("rmChosungAutoNextBtn");
      if (rmCsAutoBtn) rmCsAutoBtn.addEventListener("click", function () {
        rt.rpc("chosung:set_auto_next", { enabled: !(state && state.chosungAutoNext) }).then(function (res) {
          toast(res.message || (res.ok ? "자동 다음 문제 설정을 바꿨어요." : "변경 실패"), res.ok ? "ok" : "err", 1600);
        }).catch(function (e) { toast(e.message, "err"); });
      });
      updateChosungPointsControls();
    }
    const reveal = document.getElementById("rmRevealBtn");
    if (reveal) {
      reveal.addEventListener("click", function () {
        rt.rpc("game:control", { action: "finish" }).then(function (res) {
          if (!res.ok) toast(res.message || "공개하지 못했어요.", "err");
          else toast(res.message || "정답을 공개했어요!", "ok", 1500);
        }).catch(function (e) { toast(e.message, "err"); });
      });
    }
    updateRevealButton();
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
    }).catch(function (e) { toast(e.message, "err"); });
    return true;
  }

  // ⏭ 수동 강제 넘김 안전 버튼 정보 — 서버가 들고 있는 라운드 덱 기준이라
  // 이 폰의 로컬 설정에 덱이 없어도(또는 설정을 수정했어도) 항상 동작합니다.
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
      if (fresh) { saveDraft(); if (lastCfgKey === "ox") renderConfig("ox"); }
      return fresh;
    }
    if (key === "minority") {
      const fresh = Q.minorityFreshSetCfg ? Q.minorityFreshSetCfg(draft.minority, state && state.round) : null;
      if (fresh) { saveDraft(); if (lastCfgKey === "minority") renderConfig("minority"); }
      return fresh;
    }
    const fresh = Q.chosungFreshSetCfg ? Q.chosungFreshSetCfg(draft.chosung, state && state.round) : null;
    if (fresh) { saveDraft(); if (lastCfgKey === "chosung") renderConfig("chosung"); }
    return fresh;
  }

  function startFreshQuizSet(key) {
    const cfg = freshQuizSetConfig(key);
    if (!cfg) { toast("새 세트를 만들 문제 정보가 없어요. 설정에서 카테고리를 골라 주세요.", "warn", 2000); return; }
    rt.rpc("game:start", { game: key, config: cfg }).then(function (res) {
      if (!res.ok) toast(res.message || "새 세트를 시작하지 못했어요.", "err");
    }).catch(function (e) { toast(e.message, "err"); });
  }

  function forceNextQuestion() {
    const info = forceNextInfo();
    if (!info) return;
    if (info.mode === "fresh") { startFreshQuizSet(info.key); return; }
    rt.rpc(info.key + ":next").then(function (res) {
      if (!res.ok) toast(res.message || "다음 문제로 넘기지 못했어요.", res.setComplete ? "warn" : "err", 1800);
    }).catch(function (e) { toast(e.message, "err"); });
  }

  function onStartOrNext() {
    if (requestNextQuestion()) return;   // 수동 모드(자동 OFF)에서는 ▶ 다음 문제로 덱을 이어서 출제
    startRound();
  }

  function startRound() {
    if (!state || !state.activeGame) {
      toast("먼저 게임을 선택해 주세요.", "warn");
      return;
    }
    if (state.phase === "countdown") { toast("카운트다운 중이에요!", "warn", 1200); return; }
    if (state.phase === "playing") {
      if (!window.confirm("진행 중인 라운드를 멈추고 처음부터 다시 시작할까요?")) return;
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
      // 🏁 세트 완료 후 "새 세트 시작": 새 10문제 덱을 뽑아 1/10부터 다시 시작!
      const fresh = setDone ? freshQuizSetConfig("ox") : null;
      cfg = fresh || Object.assign({ question: draft.ox.question, answer: draft.ox.answer }, Q.oxRoundMeta(draft.ox));
    }
    else if (key === "chosung") {
      const fresh = setDone ? freshQuizSetConfig("chosung") : null;
      cfg = fresh || Object.assign({ chosung: draft.chosung.chosung, hint: draft.chosung.hint, answer: draft.chosung.answer }, Q.chosungRoundMeta(draft.chosung));
    }
    rt.rpc("game:start", { game: key, config: cfg }).then(function (res) {
      if (!res.ok) toast(res.message || "게임을 시작하지 못했어요.", "err");
    }).catch(function (e) { toast(e.message, "err"); });
  }

  // ------------------------------------------------------------------ live ticker
  // ------------------------------------------------------------------ 📺 라이브 미니 무대 (모든 게임 실시간 시각화)
  let miniStageSig = "";
  function miniStageActive(st) {
    return !!(st && st.activeGame && st.round && !st.round.preview && (st.phase === "countdown" || st.phase === "playing" || st.phase === "ended"));
  }
  function renderMiniStage() {
    if (!els.rmMiniStageSection || !els.rmMiniStage) return;
    const st = state;
    const show = miniStageActive(st);
    els.rmMiniStageSection.classList.toggle("hidden", !show);
    if (!show) {
      if (miniStageSig !== "") { miniStageSig = ""; els.rmMiniStage.innerHTML = ""; }
      return;
    }
    const g = GAME_MAP[st.activeGame] || { icon: "🎮", name: "게임" };
    const r = st.round;
    if (els.rmMiniStageGame) els.rmMiniStageGame.textContent = `${g.icon} ${g.name}`;
    if (els.rmMiniStagePhase) {
      const pl = { countdown: "카운트다운", playing: "PLAYING", ended: "종료" }[st.phase] || "대기";
      els.rmMiniStagePhase.textContent = pl;
      els.rmMiniStagePhase.className = "rms-phase " + st.phase;
    }
    const sig = [st.activeGame, st.phase, r.startedAt || st.countdownEndsAt || "", r.revealed ? 1 : 0,
      (r.winners || []).length, r.setComplete ? 1 : 0, r.autoNextAt ? 1 : 0,
      r.teamMode ? 1 : 0, (r.racers || []).length, Object.keys(r.players || {}).length].join("|");
    if (sig === miniStageSig) return;
    miniStageSig = sig;
    els.rmMiniStage.innerHTML = miniStageHtml(st, r, g);
    tickMiniStage();
  }

  function miniStageBadges(r) {
    return `${r.category ? `<span class="ox-cat-badge">${escapeHtml(r.category)}</span>` : ""}` +
      `${r.level ? `<span class="ox-level-badge lv-${r.level}">난이도 ${r.level}</span>` : ""}` +
      `${r.deckPos ? `<span class="ox-deck-badge">${r.deckPos}/${r.deckTotal || 10} 문제</span>` : ""}`;
  }

  // 세트 완료 시 📺 라이브 미니 무대에 크게 보여 줄 최종 1~5등 보드 (OX · 초성 공용)
  function oxFinalRankHtml(st, key) {
    const ranking = ((key === "ox" ? st.oxRanking : st.chosungRanking) || []).slice(0, 5);
    if (!ranking.length) return `<div class="rms-empty">이번 세트에 참가한 사람이 없어요.</div>`;
    return ranking.map(function (x, i) {
      return `<div class="rms-fr-row ${i === 0 ? "top" : ""}">
        <span class="rms-fr-rank">${i === 0 ? "🥇" : (i === 1 ? "🥈" : (i === 2 ? "🥉" : (i + 1)))}</span>
        <span class="rms-fr-name">${x.demo ? "🤖 " : ""}${escapeHtml(x.name)}</span>
        <span class="rms-fr-cnt">정답 ${Number(x.correct || 0)}개</span>
        <b class="rms-fr-pts">${Number(x.points || 0)}P</b>
      </div>`;
    }).join("");
  }

  function minorityFinalRankHtml(st) {
    const ranking = (st.minorityRanking || []).slice(0, 5);
    if (!ranking.length) return `<div class="rms-empty">이번 세트에 참가한 사람이 없어요.</div>`;
    return ranking.map(function (x, i) {
      return `<div class="rms-fr-row ${i === 0 ? "top" : ""}">
        <span class="rms-fr-rank">${i === 0 ? "🥇" : (i === 1 ? "🥈" : (i === 2 ? "🥉" : (i + 1)))}</span>
        <span class="rms-fr-name">${x.demo ? "🤖 " : ""}${escapeHtml(x.name)}</span>
        <span class="rms-fr-cnt">소수 승리 ${Number(x.correct || 0)}번</span>
        <b class="rms-fr-pts">${Number(x.points || 0)}P</b>
      </div>`;
    }).join("");
  }

  // 🥤 흔들기 타이밍 큐 — 서버 startedAt 기준 결정적 스케줄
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

  function miniStageHtml(st, r, g) {
    const key = st.activeGame;
    const ended = st.phase === "ended";
    if (st.phase === "countdown") {
      const cd = st.countdownEndsAt || (serverNow() + 3000);
      return `<div class="rms-countdown" id="rmsCountdown" data-cd="${cd}">
        <div class="rms-cd-ring"></div>
        <div class="rms-cd-num" id="rmsCdNum">3</div>
        <div class="rms-cd-cap">${g.icon} ${escapeHtml(g.name)}</div>
        <div class="rms-cd-sub">3 · 2 · 1 · START!</div>
      </div>`;
    }
    const timer = `<div class="rms-timer" id="rmsTimerBig" data-ends-at="${r.endsAt || 0}" data-start="${r.startedAt || 0}">—</div>`;
    const endRibbon = ended ? `<div class="rms-ended-ribbon">🏁 라운드 종료${(r.winners || []).length ? " · 1~5등 발표" : ""}</div>` : "";

    if (key === "clicker") {
      const rows = (r.rows || []).slice(0, 5);
      const max = Math.max(1, ...rows.map(function (x) { return Number(x.count) || 0; }));
      return `${endRibbon}<div class="rms-head-row"><span class="rms-title">⚡ 터치터치 <small class="rms-diff">난이도 ${escapeHtml(r.clickerDifficulty || "중")} · ∞</small></span>${timer}</div>
        <div class="rms-bars">${rows.length ? rows.map(function (x, i) {
          return `<div class="rms-bar-row">
            <span class="rms-bar-rank">${i + 1}</span>
            <span class="rms-bar-name">${escapeHtml(x.name || "참가자")}</span>
            <div class="rms-bar-track"><div class="rms-bar-fill" style="width:${Math.max(4, Math.round((Number(x.count) || 0) / max * 100))}%"></div></div>
            <b class="rms-bar-val">${Number(x.count) || 0}회</b>
          </div>`;
        }).join("") : `<div class="rms-empty">아직 클릭 기록이 없어요!</div>`}</div>`;
    }

    if (key === "ox") {
      const revealed = !!r.revealed;
      const counts = r.counts || { O: 0, X: 0 };
      const ans = r.answer;
      const correctN = Object.keys(r.answers || {}).filter(function (cid) { return r.answers[cid] && r.answers[cid].correct === true; }).length;
      const meta = miniStageBadges(r);
      if (r.setComplete) {
        return `${endRibbon}
          <div class="rms-head-row"><span class="rms-title">🏆 OX 최종 1~5등</span>${timer}</div>
          <div class="rms-meta-line">🏁 ${r.deckTotal || 10}문제 세트 완료${revealed ? ` · 마지막 정답 <b>${ans || ""}</b>` : ""}</div>
          <div class="rms-final-rank">${oxFinalRankHtml(st, "ox")}</div>
          <div class="rms-setdone">🏁 ${r.deckTotal || 10}문제 세트 완료 · 🏆 OX 최종 1~5등</div>`;
      }
      return `${endRibbon}
        <div class="rms-head-row"><span class="rms-meta-row">${meta || `<span class="rms-title">⭕❌ OX 퀴즈</span>`}</span>${timer}</div>
        <div class="rms-ox-q">${escapeHtml(r.question || "")}</div>
        <div class="rms-ox-split">
          <div class="rms-ox-side o ${revealed && ans === "O" ? "correct" : ""} ${revealed && ans !== "O" ? "wrong" : ""}"><b>⭕</b><span id="rmsOxCountO">${counts.O || 0}명</span></div>
          <div class="rms-ox-side x ${revealed && ans === "X" ? "correct" : ""} ${revealed && ans !== "X" ? "wrong" : ""}"><b>❌</b><span id="rmsOxCountX">${counts.X || 0}명</span></div>
        </div>
        <div class="rms-meta-line"><span id="rmsOxAnswered">제출 ${r.answeredCount || 0}명</span>${revealed ? ` · 정답 <b>${ans || ""}</b> · 정답자 <b>${correctN}</b>명` : " · 정답 공개 대기 중…"}</div>
        ${revealed && r.explain ? `<div class="rms-explain">💡 ${escapeHtml(r.explain)}</div>` : ""}
        ${revealed && r.autoNextAt ? `<div class="rms-autonext">⏭️ 자동 다음 문제 <b id="rmsAutoNext" data-at="${r.autoNextAt}">…</b>초 후</div>` : ""}
        ${revealed && !r.autoNextAt && r.hasNext ? `<div class="rms-manualnext">▶ 다음 문제 대기 중 (${r.nextPos || ((r.deckPos || 0) + 1)}/${r.deckTotal || 10}) · 아래 ▶ 다음 문제 버튼을 누르세요</div>` : ""}`;
    }

    if (key === "chosung") {
      const revealed = !!r.revealed;
      const subs = Object.keys(r.submissions || {}).map(function (cid) {
        const s = r.submissions[cid] || {};
        return { cid: cid, text: s.text || "", correct: !!s.correct, at: Number(s.at) || 0 };
      }).sort(function (a, b) { return b.at - a.at; }).slice(0, 6);
      const meta = miniStageBadges(r);
      if (r.setComplete) {
        return `${endRibbon}
          <div class="rms-head-row"><span class="rms-title">🏆 초성 최종 1~5등</span>${timer}</div>
          <div class="rms-meta-line">🏁 ${r.deckTotal || 10}문제 세트 완료${revealed && r.answer ? ` · 마지막 정답 <b>${escapeHtml(r.answer)}</b>` : ""}</div>
          <div class="rms-final-rank">${oxFinalRankHtml(st, "chosung")}</div>
          <div class="rms-setdone">🏁 ${r.deckTotal || 10}문제 세트 완료 · 🏆 초성 최종 1~5등</div>`;
      }
      return `${endRibbon}
        <div class="rms-head-row"><span class="rms-meta-row">${meta || `<span class="rms-title">🔤 초성 퀴즈</span>`}</span>${timer}</div>
        <div class="rms-cs-chars">${escapeHtml(r.chosung || "")}</div>
        ${r.hint ? `<div class="rms-cs-hint">💡 ${escapeHtml(r.hint)}</div>` : ""}
        ${revealed ? `<div class="rms-cs-answer">정답: ${escapeHtml(r.answer || "")}</div>` : `<div class="rms-meta-line">제출 <b id="rmsCsSub">${r.submittedCount || 0}</b>명 · 정답 <b id="rmsCsOk">${r.correctCount || 0}</b>명</div>`}
        <div class="rms-cs-feed">${subs.map(function (s) {
          const p = (st.players || []).find(function (x) { return x.id === s.cid; });
          return `<span class="rms-chip ${s.correct ? "ok" : ""}">${p ? escapeHtml(p.name) : "참가자"}: ${escapeHtml(s.text)}${s.correct ? " ✓" : " …"}</span>`;
        }).join("")}</div>
        ${revealed && r.autoNextAt ? `<div class="rms-autonext">⏭️ 자동 다음 문제 <b id="rmsAutoNext" data-at="${r.autoNextAt}">…</b>초 후</div>` : ""}
        ${revealed && !r.autoNextAt && r.hasNext ? `<div class="rms-manualnext">▶ 다음 문제 대기 중 (${r.nextPos || ((r.deckPos || 0) + 1)}/${r.deckTotal || 10}) · 아래 ▶ 다음 문제 버튼을 누르세요</div>` : ""}`;
    }

    if (key === "lucky") {
      const winners = r.winners || [];
      const total = r.totalWinners || 1;
      const balls = winners.map(function (w) {
        return `<div class="rms-lotto-ball win">${Q.lottoNameBallHtml(w.drawNumber, w.name, "sm-name", "46px")}<small>${escapeHtml(w.name)}</small></div>`;
      }).join("");
      let spinning = "";
      for (let i = winners.length; i < Math.max(1, total); i++) spinning += `<div class="rms-lotto-ball spin"><span>🎱</span></div>`;
      return `${endRibbon}<div class="rms-head-row"><span class="rms-title">🎱 럭키 드로우</span><span class="rms-pos">${winners.length}/${total} 공 배출</span></div>
        <div class="rms-lotto">${balls}${spinning}</div>`;
    }

    if (key === "balloon") {
      const team = !!r.teamMode;
      const pa = team ? Math.round(((r.pressure || {}).A) || 0) : Math.round(((r.pressure || {}).ALL) || 0);
      const pb = team ? Math.round(((r.pressure || {}).B) || 0) : 0;
      const pm = playerMap(st);
      const pumps = entriesOf(r.pumps || {}).sort(function (a, b) { return (Number(b.v) || 0) - (Number(a.v) || 0); });
      const topP = pumps.length ? (pm[pumps[0].id] || { name: "참가자" }).name : "—";
      const topN = pumps.length ? Number(pumps[0].v) || 0 : 0;
      if (team) {
        return `${endRibbon}<div class="rms-head-row"><span class="rms-title">🎈 풍선 터뜨리기 · 팀전</span>${timer}</div>
          <div class="rms-balloon-duo">
            <div class="rms-balloon-col"><div class="rms-balloon pink" id="rmsBalloonA" style="--p:${pa}"><span id="rmsBalloonPctA">${pa}%</span></div><small>레드팀</small></div>
            <div class="rms-balloon-col"><div class="rms-balloon cyan" id="rmsBalloonB" style="--p:${pb}"><span id="rmsBalloonPctB">${pb}%</span></div><small>블루팀</small></div>
          </div>`;
      }
      return `${endRibbon}<div class="rms-head-row"><span class="rms-title">🎈 풍선 터뜨리기</span>${timer}</div>
        <div class="rms-balloon-wrap"><div class="rms-balloon" id="rmsBalloon" style="--p:${pa}"><span id="rmsBalloonPct">${pa}%</span></div></div>
        <div class="rms-meta-line">최다 펌프 <b>${escapeHtml(topP)}</b> · ${topN}회</div>`;
    }

    if (key === "reaction") {
      const stops = entriesOf(r.stops || {});
      const hidden = serverNow() >= (r.hideAt || 0);
      return `${endRibbon}<div class="rms-head-row"><span class="rms-title">⏱️ 눈감고 10초</span>${timer}</div>
        <div class="rms-react ${hidden ? "hidden-t" : ""}" id="rmsReact">
          <div class="rms-react-big" id="rmsReactBig">${hidden ? "🙈" : "0.00"}</div>
          <div class="rms-meta-line">${hidden ? "타이머 숨김! 10.00초에 STOP!" : "타이머가 3초 뒤 사라져요"}</div>
        </div>
        <div class="rms-meta-line">STOP <b>${stops.length}</b>명</div>`;
    }

    if (key === "stroop") {
      const rows = (r.rows || []).slice(0, 6);
      const total = r.total || 8;
      return `${endRibbon}<div class="rms-head-row"><span class="rms-title">🎨 색깔 눈치 게임 <small class="rms-diff">난이도 ${escapeHtml(r.stroopDifficulty || "중")} · ${total}문제</small></span>${timer}</div>
        <div class="rms-bars">${rows.length ? rows.map(function (x, i) {
          return `<div class="rms-bar-row">
            <span class="rms-bar-rank">${i + 1}</span>
            <span class="rms-bar-name">${escapeHtml(x.name || "참가자")}</span>
            <div class="rms-bar-track"><div class="rms-bar-fill cyan" style="width:${Math.max(3, Math.round((x.progress || 0) / total * 100))}%"></div></div>
            <b class="rms-bar-val">${x.progress || 0}/${total}</b>
          </div>`;
        }).join("") : `<div class="rms-empty">참가자를 기다리는 중…</div>`}</div>`;
    }

    if (key === "race") {
      const racers = (r.racers || []).slice(0, 6);
      const winnerIds = new Set((r.winners || []).map(function (w) { return w.clientId; }));
      return `${endRibbon}<div class="rms-head-row"><span class="rms-title">🏃 경품 달리기 추첨</span>${timer}</div>
        <div class="rms-tracks">${racers.length ? racers.map(function (x) {
          const pct = Math.min(100, Math.max(0, (Number(x.progress) || 0) * 100));
          return `<div class="rms-track-row">
            <span class="rms-track-name">${escapeHtml(x.name || "참가자")}</span>
            <div class="rms-track"><span class="rms-runner ${winnerIds.has(x.clientId) ? "win" : ""}" data-cid="${escapeHtml(x.clientId)}" style="left:${pct}%">🏃</span><span class="rms-finish-flag">🏁</span></div>
          </div>`;
        }).join("") : `<div class="rms-empty">출발선 준비 중…</div>`}</div>`;
    }

    if (key === "kart") {
      const players = r.players || {};
      const pm = playerMap(st);
      const list = Object.keys(players).filter(function (cid) { return !!pm[cid]; }).map(function (cid) {
        const ps = players[cid] || {};
        return { cid: cid, name: pm[cid].name, team: pm[cid].team, progress: Number(ps.progress) || 0 };
      }).sort(function (a, b) { return (b.progress - a.progress); }).slice(0, 6);
      return `${endRibbon}<div class="rms-head-row"><span class="rms-title">🏎️ ${r.teamMode ? "팀 카트 레이스" : "카트 레이스"}</span>${timer}</div>
        <div class="rms-tracks">${list.length ? list.map(function (x) {
          const pct = Math.min(100, Math.max(0, x.progress));
          return `<div class="rms-track-row">
            <span class="rms-track-name">${escapeHtml(x.name)}</span>
            <div class="rms-track"><span class="rms-runner ${x.team === "B" ? "blue" : "pink"}" data-cid="${escapeHtml(x.cid)}" style="left:${pct}%">🏎️</span><span class="rms-finish-flag">🏁</span></div>
          </div>`;
        }).join("") : `<div class="rms-empty">카트를 준비하는 중…</div>`}</div>`;
    }

    if (key === "dog" || key === "decibel") {
      const isDog = key === "dog";
      const pm = playerMap(st);
      const map = isDog ? (r.levels || {}) : (r.peaks || {});
      const list = entriesOf(map).filter(function (e) { return !!pm[e.id]; }).map(function (e) {
        return { name: pm[e.id].name, v: Number(e.v) || 0 };
      }).sort(function (a, b) { return b.v - a.v; }).slice(0, 5);
      const top = list[0];
      return `${endRibbon}<div class="rms-head-row"><span class="rms-title">${isDog ? "🐶 강아지 부르기" : "📢 데시벨 배틀"}</span>${timer}</div>
        <div class="rms-sound-hero"><span class="rms-sound-ico">${isDog ? "🐶" : "📢"}</span><b>${top && top.v > 0 ? top.v.toFixed(1) : "0.0"}</b><small>${isDog ? "/100" : "dB"}</small></div>
        <div class="rms-bars">${list.length ? list.map(function (x, i) {
          const w = isDog ? Math.min(100, x.v) : Math.max(2, Math.min(100, ((x.v - 30) / 120) * 100));
          return `<div class="rms-bar-row">
            <span class="rms-bar-rank">${i + 1}</span>
            <span class="rms-bar-name">${escapeHtml(x.name)}</span>
            <div class="rms-bar-track"><div class="rms-bar-fill ${isDog ? "yellow" : "pink"}" style="width:${x.v > 0 ? w : 0}%"></div></div>
            <b class="rms-bar-val">${x.v > 0 ? x.v.toFixed(1) : "—"}</b>
          </div>`;
        }).join("") : `<div class="rms-empty">참가자를 기다리는 중…</div>`}</div>`;
    }

    if (key === "snowball") {
      const scores = r.scores || {}, throwsM = r.throws || {};
      const pm = playerMap(st);
      const list = entriesOf(scores).filter(function (e) { return !!pm[e.id]; }).map(function (e) {
        return { name: pm[e.id].name, score: Number(e.v) || 0, throws: Number(throwsM[e.id]) || 0 };
      }).sort(function (a, b) { return b.score - a.score; }).slice(0, 5);
      const maxS = Math.max(1, ...list.map(function (x) { return x.score; }));
      return `${endRibbon}<div class="rms-head-row"><span class="rms-title">❄️ 눈싸움</span>${timer}</div>
        <div class="rms-bars">${list.length ? list.map(function (x, i) {
          return `<div class="rms-bar-row">
            <span class="rms-bar-rank">${i + 1}</span>
            <span class="rms-bar-name">${escapeHtml(x.name)} <small>${"❄️".repeat(Math.min(5, x.throws))}</small></span>
            <div class="rms-bar-track"><div class="rms-bar-fill cyan" style="width:${Math.round(x.score / maxS * 100)}%"></div></div>
            <b class="rms-bar-val">${x.score}점</b>
          </div>`;
        }).join("") : `<div class="rms-empty">아직 던진 참가자가 없어요!</div>`}</div>`;
    }

    if (key === "bowling") {
      const players = r.players || {};
      const pm = playerMap(st);
      const list = Object.keys(players).filter(function (cid) { return !!pm[cid]; }).map(function (cid) {
        const ps = players[cid] || {};
        return { name: pm[cid].name, total: Number(ps.total) || 0 };
      }).sort(function (a, b) { return b.total - a.total; }).slice(0, 5);
      return `${endRibbon}<div class="rms-head-row"><span class="rms-title">🎳 볼링</span>${timer}</div>
        <div class="rms-bars">${list.length ? list.map(function (x, i) {
          return `<div class="rms-bar-row">
            <span class="rms-bar-rank">${i + 1}</span>
            <span class="rms-bar-name">${escapeHtml(x.name)}</span>
            <div class="rms-bar-track"><div class="rms-bar-fill yellow" style="width:${Math.min(100, Math.round(x.total / 30 * 100))}%"></div></div>
            <b class="rms-bar-val">${x.total}핀</b>
          </div>`;
        }).join("") : `<div class="rms-empty">아직 굴린 참가자가 없어요!</div>`}</div>`;
    }

    if (key === "minority") {
      const revealed = !!r.revealed;
      const counts = r.counts || { A: 0, B: 0 };
      const meta = `<span class="ox-cat-badge">${escapeHtml(r.category || "🤔 소수결")}</span>${r.deckPos ? `<span class="ox-deck-badge">${r.deckPos}/${r.deckTotal || 5} 문제</span>` : ""}`;
      if (r.setComplete) {
        return `${endRibbon}
          <div class="rms-head-row"><span class="rms-title">🏆 소수결 최종 1~5등</span>${timer}</div>
          <div class="rms-meta-line">🏁 ${r.deckTotal || 5}문제 세트 완료</div>
          <div class="rms-final-rank">${minorityFinalRankHtml(st)}</div>
          <div class="rms-setdone">🏁 ${r.deckTotal || 5}문제 세트 완료 · 🏆 소수결 최종 1~5등</div>`;
      }
      const clsA = revealed ? ((!r.tie && !r.unanimous && r.minoritySide === "A") ? "win" : (r.tie ? "tie" : (r.unanimous ? "same" : "lose"))) : "";
      const clsB = revealed ? ((!r.tie && !r.unanimous && r.minoritySide === "B") ? "win" : (r.tie ? "tie" : (r.unanimous ? "same" : "lose"))) : "";
      return `${endRibbon}
        <div class="rms-head-row"><span class="rms-meta-row">${meta}</span>${timer}</div>
        <div class="rms-mn-q">${escapeHtml(r.question || "")}</div>
        <div class="rms-mn-split">
          <div class="rms-mn-side a ${clsA}"><b>A</b><span>${escapeHtml(r.a || "")}</span><em>${revealed ? (counts.A || 0) + "명" : "🤫"}</em></div>
          <div class="rms-mn-side b ${clsB}"><b>B</b><span>${escapeHtml(r.b || "")}</span><em>${revealed ? (counts.B || 0) + "명" : "🤫"}</em></div>
        </div>
        <div class="rms-meta-line">${revealed ? (r.tie ? "🤝 동점! 전원 +50P" : (r.unanimous ? "😅 전원 같은 선택 0P" : `🏆 소수파 ${r.minoritySide} +100P`)) : `선택 ${r.answeredCount || 0}명 · 공개 대기 중`}</div>
        ${revealed && r.autoNextAt ? `<div class="rms-autonext">⏭️ 자동 다음 문제 <b data-at="${r.autoNextAt}">…</b>초 후</div>` : ""}
        ${revealed && !r.autoNextAt && r.hasNext ? `<div class="rms-manualnext">▶ 다음 문제 대기 중 (${r.nextPos || ((r.deckPos || 0) + 1)}/${r.deckTotal || 5})</div>` : ""}`;
    }

    if (key === "shake") {
      const diff = r.shakeDifficulty || "중";
      const scores = r.scores || {}, shakes = r.shakes || {};
      const pm = playerMap(st);
      const list = entriesOf(scores).filter(function (e) { return !!pm[e.id]; }).map(function (e) {
        return { name: pm[e.id].name, score: Number(e.v) || 0, shakes: Number(shakes[e.id]) || 0 };
      }).sort(function (a, b) { return b.score - a.score; }).slice(0, 5);
      const maxSc = Math.max(1, ...list.map(function (x) { return x.score; }));
      return `${endRibbon}<div class="rms-head-row"><span class="rms-title">🥤 폰 흔들기 <small class="rms-diff">난이도 ${escapeHtml(diff)} · ${r.duration}초</small></span>${timer}</div>
        <div class="rms-shake-cue" id="rmsShakeCue" data-diff="${diff}" data-cue="idle"><span id="rmsShakeCueTxt">${ended ? "🏁 종료" : (diff === "하" ? "🥤 자유롭게!" : "박자 준비…")}</span><div class="rms-shake-bar"><div id="rmsShakeFill"></div></div></div>
        <div class="rms-bars">${list.length ? list.map(function (x, i) {
          return `<div class="rms-bar-row">
            <span class="rms-bar-rank">${i + 1}</span>
            <span class="rms-bar-name">${escapeHtml(x.name)}</span>
            <div class="rms-bar-track"><div class="rms-bar-fill yellow" style="width:${Math.max(3, Math.round(x.score / maxSc * 100))}%"></div></div>
            <b class="rms-bar-val">${x.score}점</b>
          </div>`;
        }).join("") : `<div class="rms-empty">아직 흔들기 기록이 없어요!</div>`}</div>`;
    }

    return `${endRibbon}<div class="rms-head-row"><span class="rms-title">${g.icon} ${escapeHtml(g.name)}</span>${timer}</div>
      <div class="rms-empty">${ended ? "라운드가 종료됐어요." : "진행 중…"}</div>`;
  }

  function tickMiniStage() {
    const st = state;
    if (!st || !st.round) return;
    const r = st.round;
    // generic big timer
    const tEl = document.getElementById("rmsTimerBig");
    if (tEl) {
      const endsAt = Number(tEl.dataset.endsAt || 0);
      const now = serverNow();
      if (st.phase === "ended") tEl.textContent = "종료";
      else if (endsAt) {
        const rem = Math.max(0, (endsAt - now) / 1000);
        tEl.textContent = formatSec(rem);
        tEl.classList.toggle("urgent", rem <= 5);
      }
    }
    // countdown overlay
    const cdBox = document.getElementById("rmsCountdown");
    if (cdBox) {
      const rem = Math.max(0, Number(cdBox.dataset.cd || 0) - serverNow());
      const n = Math.ceil(rem / 1000);
      const numEl = document.getElementById("rmsCdNum");
      if (numEl) {
        const txt = n <= 0 ? "START!" : String(n);
        if (numEl.textContent !== txt) {
          numEl.textContent = txt;
          numEl.classList.toggle("go", n <= 0);
          numEl.classList.remove("pop");
          void numEl.offsetWidth;
          numEl.classList.add("pop");
        }
      }
    }
    // OX live counters
    if (st.activeGame === "ox" && document.getElementById("rmsOxCountO")) {
      const counts = r.counts || { O: 0, X: 0 };
      const oEl = document.getElementById("rmsOxCountO"), xEl = document.getElementById("rmsOxCountX"), aEl = document.getElementById("rmsOxAnswered");
      if (oEl) oEl.textContent = (counts.O || 0) + "명";
      if (xEl) xEl.textContent = (counts.X || 0) + "명";
      if (aEl) aEl.textContent = `제출 ${r.answeredCount || 0}명`;
    }
    // Chosung counters
    if (st.activeGame === "chosung" && document.getElementById("rmsCsSub")) {
      const sEl = document.getElementById("rmsCsSub"), oEl = document.getElementById("rmsCsOk");
      if (sEl) sEl.textContent = String(r.submittedCount || 0);
      if (oEl) oEl.textContent = String(r.correctCount || 0);
    }
    // autonext countdown numbers (mini stage + live panel)
    document.querySelectorAll("#rmMiniStage .rms-autonext b[data-at], #rmLiveExtra .rl-autonext-num").forEach(function (b) {
      const at = Number(b.dataset.at || 0);
      if (at) b.textContent = Math.max(0, (at - serverNow()) / 1000).toFixed(1);
    });
    // balloon inflation
    if (st.activeGame === "balloon") {
      const pr = r.pressure || {};
      const setB = function (id, pctId, val) {
        const b = document.getElementById(id);
        if (b) b.style.setProperty("--p", String(val));
        const p = pctId && document.getElementById(pctId);
        if (p) p.textContent = val + "%";
      };
      if (r.teamMode) { setB("rmsBalloonA", "rmsBalloonPctA", Math.round(pr.A || 0)); setB("rmsBalloonB", "rmsBalloonPctB", Math.round(pr.B || 0)); }
      else setB("rmsBalloon", "rmsBalloonPct", Math.round(pr.ALL || 0));
    }
    // reaction 10s timer visibility & live
    if (st.activeGame === "reaction" && document.getElementById("rmsReact")) {
      const box = document.getElementById("rmsReact");
      const big = document.getElementById("rmsReactBig");
      const now = serverNow();
      const hidden = now >= (r.hideAt || 0);
      box.classList.toggle("hidden-t", hidden);
      if (big) big.textContent = hidden ? "🙈" : Math.max(0, (now - (r.startedAt || now)) / 1000).toFixed(2);
    }
    // race / kart live runner positions
    if ((st.activeGame === "race" || st.activeGame === "kart") && document.querySelectorAll("#rmMiniStage .rms-runner[data-cid]").length) {
      document.querySelectorAll("#rmMiniStage .rms-runner[data-cid]").forEach(function (el) {
        const cid = el.dataset.cid;
        let prog = null;
        if (st.activeGame === "race") {
          const rc = (r.racers || []).find(function (x) { return x.clientId === cid; });
          if (rc) prog = (Number(rc.progress) || 0) * 100;
        } else {
          const ps = (r.players || {})[cid];
          if (ps) prog = Number(ps.progress) || 0;
        }
        if (prog != null) el.style.left = Math.min(100, Math.max(0, prog)) + "%";
      });
    }
    // 🥤 흔들기 큐를 미니 무대에도 실시간 반영
    if (st.activeGame === "shake" && st.phase === "playing") {
      const txt = document.getElementById("rmsShakeCueTxt");
      const fill = document.getElementById("rmsShakeFill");
      const box = document.getElementById("rmsShakeCue");
      if (txt && fill && box) {
        const diff = r.shakeDifficulty || "중";
        const now = serverNow();
        if (diff === "하") {
          txt.textContent = "🥤 자유롭게 흔드세요!";
          box.dataset.cue = "free";
          const span = Math.max(1, r.endsAt - r.startedAt);
          fill.style.width = Math.max(0, Math.min(100, ((now - r.startedAt) / span) * 100)) + "%";
        } else {
          const cue = shakeCueNow(r, now);
          if (cue) {
            const lb = { go: "🟢 지금 흔들어! +1", hold: "🟡 잠깐 멈춰! 0", fever: "⚡ 피버! +2", freeze: "🔴 멈춰! −2" };
            txt.textContent = lb[cue.k] || "…";
            box.dataset.cue = cue.k;
            const span = Math.max(1, cue.e - cue.s);
            fill.style.width = Math.max(0, Math.min(100, ((now - cue.s) / span) * 100)) + "%";
          }
        }
      }
    }
  }

  function remoteTick() {
    if (!state) return;
    updateNowAndButtons();
    updateLivePanel();
    tickMiniStage();
  }

  // ------------------------------------------------------------------ boot
  els.pinForm.addEventListener("submit", function (ev) {
    ev.preventDefault();
    const pin = els.pinInput.value.trim();
    if (!pin) { showPinError("PIN을 입력해 주세요."); return; }
    connectRemote(pin);
  });
  setInterval(remoteTick, 150);
  try {
    const savedPin = sessionStorage.getItem("qrrec_remote_pin");
    if (savedPin) {
      els.pinInput.value = savedPin;
      connectRemote(savedPin);
    }
  } catch (e) { /* ignore */ }
})();
