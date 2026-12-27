/* ==========================================================================
   📱 MC 송명인 QR 레크리에이션 — Audience Mobile Controller (/ & /join)
   ========================================================================== */
(function () {
  "use strict";
  const Q = window.QRRec;
  const { GAMES, GAME_MAP, escapeHtml, teamName, formatSec, toast } = Q;
  const clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };
  const STROOP_FALLBACK = [
    { id: "red", label: "빨강", hex: "#ef4444" }, { id: "blue", label: "파랑", hex: "#3b82f6" },
    { id: "green", label: "초록", hex: "#22c55e" }, { id: "yellow", label: "노랑", hex: "#eab308" },
    { id: "purple", label: "보라", hex: "#a855f7" }, { id: "orange", label: "주황", hex: "#f97316" },
    { id: "sky", label: "하늘", hex: "#38bdf8" }, { id: "pink", label: "분홍", hex: "#f472b6" },
  ];

  const $ = function (id) { return document.getElementById(id); };
  const rt = new Q.RT();

  let state = null;
  let serverOffset = 0;
  let prevPhase = null;
  let audStartFlashUntil = 0;
  let lastCdNum = null, lastCdGame = null;
  let clientId = Q.getOrCreateClientId();
  let joined = false;
  let joinedName = "";
  let joinedTeam = "auto";
  let me = null;
  let currentCtxKey = "__none__";
  let lastStartedAt = null;
  let myLottoSig = "";
  let connected = false;

  const local = {};
  function resetRoundLocal() {
    local.clickCount = 0;
    local.tapTapTimes = [];
    local.tapFreezeUntil = 0;
    local.tapAccepted = 0;
    local.tapPointerId = null;
    local.tapDiff = null;
    local.oxChoice = null;
    local.oxRoundKey = null;
    local.chosungBusy = false; local.chosungResult = null;
    local.reactionStopped = false;
    local.stroopChallenge = null; local.stroopLocked = false; local.stroopFinished = false;
    local.snowCharging = false; local.snowChargeStart = 0; local.snowBusy = false; local.snowResult = null;
    local.bowlBusy = false; local.bowlDone = false; local.bowlDrag = null; local.bowlResultMsg = "";
    local.dogLevel = 0;
    local.dbLive = 30; local.dbPeak = 0;
    local.micGuideOpen = false;
    local.kartCooldownUntil = 0;
    local.lottoCelebrateSig = ""; local.lottoWinnersSig = "";
    local.mnChoice = null; local.mnPending = false;
    local.shakeScore = 0; local.shakeShakes = 0; local.shakeLastSend = 0;
    local.shakeGuideOpen = false; local.shakeMotionCount = 0;
  }
  resetRoundLocal();
  local.leaveSent = false;

  // 나가기(탭 닫기·다른 페이지로 이동) 시 즉시 서버에 알림 — 느린 TCP 종료를 기다리지 않는다.
  function leaveBeacon() {
    if (!joined || !clientId || local.leaveSent) return;
    local.leaveSent = true;
    try {
      const payload = JSON.stringify({ clientId: clientId });
      if (navigator.sendBeacon) {
        navigator.sendBeacon("/api/leave", payload);
      } else if (window.fetch) {
        fetch("/api/leave", { method: "POST", body: payload, headers: { "Content-Type": "application/json" }, keepalive: true }).catch(function () {});
      }
    } catch (e) { /* ignore */ }
    stopAudLottoDrum();
    try { rt.close(); } catch (e) { /* ignore */ }
  }

  const mic = { active: false, status: "off", error: "", stream: null, ctx: null, analyser: null, buf: null, raf: 0, game: null, lastSend: 0, smooth: 30 };
  // 📱 폰 흔들기 동작 센서 (DeviceMotion) 상태
  const shakeSensor = { status: "off", error: "", listening: false, lastMag: null, lastShakeAt: 0, events: 0 };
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

  // DOM refs
  const els = {
    audTitle: $("audTitle"), audConnText: $("audConnText"), audWho: $("audWho"), connDot: $("connDot"),
    audMeChip: $("audMeChip"), audMeAva: $("audMeAva"), audMeName: $("audMeName"),
    joinScreen: $("joinScreen"), joinForm: $("joinForm"), nicknameInput: $("nicknameInput"),
    joinTeamWrap: $("joinTeamWrap"), joinTeamPick: $("joinTeamPick"), joinLiveCount: $("joinLiveCount"),
    joinRoomMode: $("joinRoomMode"), btnJoin: $("btnJoin"),
    audMain: $("audMain"), ascIco: $("ascIco"), ascTitle: $("ascTitle"), ascSub: $("ascSub"),
    audMyLottoBar: $("audMyLottoBar"), controller: $("controller"),
    audCountdown: $("audCountdown"), chatDock: $("chatDock"), chatEmojiRow: $("chatEmojiRow"),
    chatInput: $("chatInput"), btnChatSend: $("btnChatSend"), btnBoardPost: $("btnBoardPost"),
  };

  function serverNow() { return Date.now() + serverOffset; }
  function isPlaying(key) { return !!state && state.activeGame === key && state.phase === "playing" && state.round && !state.round.preview; }
  function setText(id, text) {
    const el = document.getElementById(id);
    if (el && el.textContent !== String(text)) el.textContent = String(text);
  }
  function setHtmlIfChanged(el, html) {
    if (el && el._lastHtml !== html) { el._lastHtml = html; el.innerHTML = html; }
  }

  // ------------------------------------------------------------------ boot & join
  function initJoin() {
    try {
      const savedName = localStorage.getItem("qrrec_nickname") || "";
      const savedTeam = localStorage.getItem("qrrec_team") || "auto";
      els.nicknameInput.value = savedName;
      joinedTeam = ["auto", "A", "B"].includes(savedTeam) ? savedTeam : "auto";
    } catch (e) { /* ignore */ }
    updateTeamPick();
    els.joinForm.addEventListener("submit", function (ev) {
      ev.preventDefault();
      const name = Q.normalizeNickname(els.nicknameInput.value) || "참가자";
      if (!els.nicknameInput.value.trim()) { toast("닉네임을 입력해 주세요!", "warn"); els.nicknameInput.focus(); return; }
      doJoin(name);
    });
    els.joinTeamPick.addEventListener("click", function (ev) {
      const b = ev.target.closest("button[data-team]");
      if (!b) return;
      joinedTeam = b.dataset.team;
      try { localStorage.setItem("qrrec_team", joinedTeam); } catch (e) {}
      updateTeamPick();
    });
    els.audMeChip.addEventListener("click", editNickname);

    els.chatEmojiRow.addEventListener("click", function (ev) {
      const b = ev.target.closest("button[data-emoji]");
      if (!b) return;
      sendChat(b.dataset.emoji, true);
    });
    els.btnChatSend.addEventListener("click", sendChatFromInput);
    els.chatInput.addEventListener("keydown", function (ev) { if (ev.key === "Enter") { ev.preventDefault(); sendChatFromInput(); } });
    els.btnBoardPost.addEventListener("click", postBoardFromInput);

    window.addEventListener("pointerup", function () { releaseSnowball(); }, { passive: true });
    window.addEventListener("pointercancel", function () { releaseSnowball(); }, { passive: true });
    window.addEventListener("pagehide", leaveBeacon);
    window.addEventListener("beforeunload", leaveBeacon);
    window.addEventListener("pageshow", function (ev) {
      if (ev.persisted && joined) {
        local.leaveSent = false;
        connected = false;
        rt.connect({ role: "audience" }).then(function () {
          connected = true;
          els.connDot.classList.remove("off");
          els.audConnText.textContent = "연결됨";
          rejoinSilently();
        }).catch(function () {});
      }
    });
  }

  function updateTeamPick() {
    els.joinTeamPick.querySelectorAll("button[data-team]").forEach(function (b) {
      b.classList.toggle("active", b.dataset.team === joinedTeam);
    });
  }

  function doJoin(name) {
    if (!connected) { toast("서버에 연결 중이에요. 잠시 후 다시 시도해 주세요.", "warn"); return; }
    els.btnJoin.disabled = true;
    els.btnJoin.textContent = "⏳ 입장 중…";
    rt.rpc("player:join", { clientId: clientId, nickname: name, team: joinedTeam }).then(function (res) {
      els.btnJoin.disabled = false;
      els.btnJoin.textContent = "🎮 입장하기";
      if (!res.ok) { toast(res.message || "입장하지 못했어요.", "err"); return; }
      joined = true;
      joinedName = res.player.name;
      me = res.player;
      local.leaveSent = false;
      try { localStorage.setItem("qrrec_nickname", joinedName); } catch (e) {}
      if (res.message) toast(res.message, "warn", 3200);
      els.joinScreen.classList.add("hidden");
      els.audMain.classList.remove("hidden");
      els.chatDock.classList.remove("hidden");
      els.audWho.style.display = "flex";
      updateHeaderMe();
      updateStatusCard();
      toast(`입장 완료! 🎱 내 입장명 '${me.name}' 공으로 참여해요.`, "ok", 2800);
      currentCtxKey = "__none__";
      if (state) handleState(state);
    }).catch(function (e) {
      els.btnJoin.disabled = false;
      els.btnJoin.textContent = "🎮 입장하기";
      toast(e.message || "입장하지 못했어요.", "err");
    });
  }

  function rejoinSilently() {
    if (!joined) return;
    rt.rpc("player:join", { clientId: clientId, nickname: joinedName || els.nicknameInput.value || "참가자", team: joinedTeam }).then(function (res) {
      if (res.ok) {
        joinedName = res.player.name;
        me = res.player;
        local.leaveSent = false;
        updateHeaderMe();
        updateStatusCard();
        currentCtxKey = "__none__";
        if (state) handleState(state);
      }
    }).catch(function () {});
  }

  function editNickname() {
    if (!joined) return;
    const current = me ? me.name : joinedName;
    const input = window.prompt("새 닉네임을 입력하세요 (최대 12자)", current);
    if (input == null) return;
    const name = Q.normalizeNickname(input);
    if (!name) { toast("닉네임을 입력해 주세요.", "warn"); return; }
    rt.rpc("player:join", { clientId: clientId, nickname: name, team: me ? me.team : joinedTeam }).then(function (res) {
      if (!res.ok) { toast(res.message || "변경하지 못했어요.", "err"); return; }
      joinedName = res.player.name;
      me = res.player;
      try { localStorage.setItem("qrrec_nickname", joinedName); } catch (e) {}
      toast(res.message || "닉네임을 바꿨어요!", "ok");
      updateHeaderMe();
    }).catch(function (e) { toast(e.message, "err"); });
  }

  function updateHeaderMe() {
    if (!me) return;
    els.audMeName.textContent = me.name;
    els.audMeAva.textContent = (me.name || "?").slice(0, 1);
    els.audMeAva.className = "avatar-dot " + (me.team === "B" ? "team-b" : "team-a");
  }

  function updateJoinView() {
    if (!state) return;
    els.audTitle.textContent = state.title;
    els.joinLiveCount.textContent = state.connectedCount;
    els.joinRoomMode.textContent = state.mode === "team" ? "팀전" : "개인전";
    els.joinTeamWrap.style.display = state.mode === "team" ? "block" : "none";
    els.audTitle.title = state.title;
  }

  // ------------------------------------------------------------------ connection
  function connect() {
    rt.on("public:state", handleState);
    rt.on("private:challenge", handleChallenge);
    rt.on("connection", function (c) {
      connected = !!c.connected;
      els.connDot.classList.toggle("off", !connected);
      els.audConnText.textContent = connected ? "연결됨" : "재연결 중…";
      if (connected && joined) {
        if (c.reconnected) rejoinSilently();
      }
    });
    rt.connect({ role: "audience" }).then(function () {
      connected = true;
      els.connDot.classList.remove("off");
      els.audConnText.textContent = "연결됨";
      if (joined) rejoinSilently();
    }).catch(function () {
      els.audConnText.textContent = "연결 재시도 중…";
    });
  }

  function handleState(st) {
    if (!st || st.type !== "public:state") return;
    state = st;
    serverOffset = st.serverTime - Date.now();
    document.title = st.title + " · 관객 참여";
    els.audTitle.textContent = st.title;
    updateJoinView();

    // Countdown transition -> brief START! flash
    if (prevPhase === "countdown" && st.phase === "playing") {
      audStartFlashUntil = Date.now() + 950;
      lastCdNum = null;
    }
    prevPhase = st.phase;
    updateGameMode(st);
    updateAudCountdown();

    if (!joined) return;
    // 경량 관객 상태: 전체 players 배열 대신 내 개인 정보(st.me)만 온다
    if (st.me) {
      me = Object.assign({}, me || {}, st.me);
    }
    updateHeaderMe();
    updateStatusCard();
    updateMyLottoBar();

    if (!me) return;
    const started = st.round && !st.round.preview && st.round.startedAt ? st.round.startedAt : null;
    if (started && started !== lastStartedAt) {
      lastStartedAt = started;
      resetRoundLocal();
    } else if (!started) {
      lastStartedAt = null;
    }
    // ⭕❌ OX: 자동 다음 문제(ended → playing, 카운트다운 생략)로 바로 넘어가도 이전 문제의 선택 잠금이 남지 않도록
    // 라운드 시작 시각 기준으로 한 번 더 확인해 초기화한다.
    if (st.activeGame === "ox" && st.phase === "playing" && st.round && !st.round.preview) {
      const roundKey = st.round.startedAt || 0;
      const myAns = st.my && st.my.choice;
      if (local.oxRoundKey !== roundKey) {
        local.oxRoundKey = roundKey;
        if (!myAns) local.oxChoice = null;
      }
    }

    const ctxKey = [st.activeGame || "lobby", st.phase, started || 0].join("|");
    if (ctxKey !== currentCtxKey) {
      currentCtxKey = ctxKey;
      // 🎤 사전 허용한 마이크는 같은 게임의 idle·countdown·playing 동안 유지 (ended 또는 다른 게임으로 바뀌면 종료)
      const micGameActive = (st.activeGame === "dog" || st.activeGame === "decibel") && st.phase !== "ended";
      if (!(micGameActive && mic.active && mic.game === st.activeGame)) stopMic();
      renderController();
      if (st.activeGame === "decibel") updateMicUi();
      if (st.activeGame === "shake") updateShakeUi();
    }
    if (st.activeGame === "minority" && st.phase === "playing" && st.round && !st.round.preview) {
      const roundKey = st.round.startedAt || 0;
      if (local.mnRoundKey !== roundKey) { local.mnRoundKey = roundKey; local.mnChoice = null; local.mnPending = false; }
      const sc = st.my && st.my.choice;
      if (sc && (local.mnChoice == null || local.mnChoice === sc)) local.mnChoice = sc;
    }
    updateControllerDynamic();
    syncMicGuide();
    syncShakeGuide();
    updateAudCountdown();
  }

  function updateStatusCard() {
    if (!me) return;
    if (!state) return;
    const g = state.activeGame ? GAME_MAP[state.activeGame] : null;
    els.ascIco.textContent = g ? g.icon : "🎮";
    els.ascTitle.textContent = g ? g.name : "입장 완료!";
    let sub = "큰 화면을 보며 기다려 주세요!";
    if (state.phase === "countdown") sub = "⏳ 곧 시작합니다! 3… 2… 1…";
    else if (state.phase === "playing") sub = "🟢 진행 중! 화면의 컨트롤러를 사용하세요";
    else if (state.phase === "ended") sub = "🏁 라운드 종료! 결과를 확인하세요";
    else if (g) sub = "다음 게임 미리보기 · 잠시만 기다려 주세요";
    else sub = "호스트가 게임을 고르는 중이에요";
    els.ascSub.textContent = sub;
  }

  // Full-screen game mode on /join during countdown & playing:
  // hides the top status card + bottom chat dock so the controller fills 100dvh.
  function updateGameMode(st) {
    const on = !!(joined && st && st.activeGame && (st.phase === "countdown" || st.phase === "playing"));
    if (document.body.classList.contains("aud-game-mode") !== on) {
      document.body.classList.toggle("aud-game-mode", on);
    }
  }

  function updateMyLottoBar() {
    if (!me) { els.audMyLottoBar.classList.add("hidden"); return; }
    const n = me.drawNumber || 1;
    const myName = me.name || joinedName || "참가자";
    const inLucky = state && state.activeGame === "lucky";
    const sig = n + "|" + myName + "|" + (inLucky ? "1" : "0");
    if (sig === myLottoSig) return;
    myLottoSig = sig;
    els.audMyLottoBar.classList.remove("hidden");
    els.audMyLottoBar.innerHTML = `<div class="aud-lotto-own" style="margin-bottom:0">
      ${Q.lottoNameBallHtml(n, myName, "", "64px")}
      <div style="min-width:0">
        <div class="alo-label">내 로또 공</div>
        <div class="alo-num">${escapeHtml(myName)}</div>
        <div class="alo-sub">${inLucky ? "🎱 지금 럭키 드로우에 내 입장명으로 참여 중!" : "럭키 드로우가 시작되면 내 입장명 공으로 자동 추첨!"}</div>
      </div>
    </div>`;
  }

  // ------------------------------------------------------------------ countdown overlay
  function updateAudCountdown() {
    const ov = els.audCountdown;
    if (!state || !state.activeGame) { ov.classList.add("hidden"); return; }
    if (state.phase === "countdown" && state.countdownEndsAt) {
      const rem = Math.max(0, state.countdownEndsAt - serverNow());
      const num = Math.max(1, Math.ceil(rem / 1000));
      if (num !== lastCdNum || state.activeGame !== lastCdGame) {
        lastCdNum = num; lastCdGame = state.activeGame;
        const g = GAME_MAP[state.activeGame] || { icon: "🎮", name: "" };
        ov.dataset.mode = "count";
        ov.innerHTML = `<div class="live-eyebrow">🎬 게임 시작 준비!</div>
          <div class="aud-cd-num">${num}</div>
          <div class="aud-cd-game">${g.icon} ${escapeHtml(g.name)}</div>
          <div class="aud-cd-sub">잠깐만 기다려 주세요! 곧 시작합니다</div>
          ${state.activeGame === "decibel" ? `<div class="aud-cd-mictip">🎤 마이크 <b>'허용'</b>을 미리 눌러두세요!</div>` : state.activeGame === "shake" ? `<div class="aud-cd-mictip">📱 흔들기 센서를 미리 허용해 두세요!</div>` : ""}`;
      }
      ov.classList.remove("hidden");
      return;
    }
    if (Date.now() < audStartFlashUntil && state.phase === "playing") {
      if (ov.dataset.mode !== "go") {
        ov.dataset.mode = "go";
        const g = GAME_MAP[state.activeGame] || { icon: "🎮", name: "" };
        ov.innerHTML = `<div class="aud-cd-num go">START!</div>
          <div class="aud-cd-game">${g.icon} ${escapeHtml(g.name)}</div>
          <div class="aud-cd-sub">지금 시작합니다! 🎉</div>`;
      }
      ov.classList.remove("hidden");
      return;
    }
    ov.classList.add("hidden");
    ov.dataset.mode = "";
    lastCdNum = null; lastCdGame = null;
  }

  // ------------------------------------------------------------------ controller templates
  function ctrlHead(g, timerHtml) {
    return `<div class="ctrl-head"><h2><span>${g.icon}</span>${escapeHtml(g.name)}</h2>${timerHtml || ""}</div>`;
  }

  // 🎤 데시벨 게임 — 비기술 관객도 바로 따라 하는 마이크 허용 안내 (hero: 시작 전 큰 안내 카드)
  function micGuideHtml(opts) {
    opts = opts || {};
    const hero = !!opts.hero;
    return `<div class="mic-guide${hero ? " mic-guide-hero" : ""}" id="audMicGuide" role="note" aria-label="마이크 허용 방법">
      <div class="mg-title">${hero ? "🎤 시작 전 마이크 허용 방법" : "🎤 마이크 허용 방법"}</div>
      ${hero ? `<div class="mic-status mg-status" id="micStatusBox"><span class="ms-dot"></span><span id="micStatusText"></span></div>
      <button type="button" class="big-action pink mic-allow-big" id="btnMicAllowIdle">🎤 마이크 허용하기</button>` : ""}
      <div class="mg-step"><span class="mg-num">1</span><span><b>권한 요청</b> 창이 뜨면 <b class="mg-yes">허용</b>을 눌러주세요!</span></div>
      <div class="mg-step"><span class="mg-num">2</span><span>팝업이 안 뜨거나 이미 막혔다면:</span></div>
      <div class="mg-os"><b>📱 아이폰(Safari)</b> 주소창 왼쪽 <b>AA</b> → <b>웹 사이트 설정</b> → <b>마이크</b> → <b>허용</b> → 새로고침</div>
      <div class="mg-os"><b>🤖 안드로이드(Chrome)</b> 주소창 왼쪽 <b>🔒</b> → <b>권한</b> → <b>마이크</b> → <b>허용</b> → 새로고침</div>
      <div class="mg-os"><b>💬 카톡에서 열었다면</b> 오른쪽 아래 <b>⋮</b> → <b>다른 브라우저로 열기</b>(Safari·Chrome)</div>
      <div class="mg-safe">🔒 소리 크기(dB)만 측정해요. 음성은 저장·녹음하지 않아요.</div>
      <div class="mg-fallback">마이크가 안 켜지면 아래 <b>📢 버튼으로 소리치기</b>로 참여!</div>
    </div>`;
  }

  function syncMicGuide() {
    const guide = document.getElementById("audMicGuide");
    if (!guide) { if (els.controller) els.controller.classList.remove("mic-guide-open"); return; }
    const toggle = document.getElementById("btnMicGuideToggle");
    const hero = guide.classList.contains("mic-guide-hero");
    const autoOpen = !mic.active;  // 마이크가 꺼져 있거나 거부·오류 상태면 항상 크게 보여 준다
    const open = hero ? true : (autoOpen || !!local.micGuideOpen);
    guide.classList.toggle("hidden", !open);
    guide.classList.toggle("mic-granted", !!mic.active);
    if (toggle) {
      toggle.classList.toggle("hidden", autoOpen);
      toggle.textContent = open ? "🎤 마이크 설정법 닫기" : "🎤 마이크 설정법";
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
    }
    if (els.controller) els.controller.classList.toggle("mic-guide-open", open);
  }

  // 📱 폰 흔들기 게임 — 시작 전 센서 허용 안내 카드 (아이폰·안드로이드·카톡·터치 폴백)
  function shakeGuideHtml(hero) {
    return `<div class="mic-guide shake-guide${hero ? " mic-guide-hero shake-guide-hero" : ""}" id="audShakeGuide" role="note" aria-label="흔들기 센서 허용 방법">
      <div class="mg-title">📱 흔들기 센서 허용 방법</div>
      <div class="mic-status mg-status" id="shakeStatusBox"><span class="ms-dot"></span><span id="shakeStatusText">🔴 센서 미연결 — 아래 버튼을 눌러 주세요</span></div>
      <button type="button" class="big-action cyan shake-allow-big" id="btnShakeAllow">📱 흔들기 센서 허용하기</button>
      <div class="shake-sensor-test" id="shakeSensorTest">🎉 흔들림 감지됨! <b id="shakeSensorTestN">0</b>회</div>
      <div class="mg-step"><span class="mg-num">1</span><span>위 <b>버튼을 탭</b> → 팝업에서 <b class="mg-yes">허용</b>을 눌러 주세요!</span></div>
      <div class="mg-os"><b>📱 아이폰(Safari)</b> 팝업에서 <b>‘동작 및 방향 접근 허용’</b> 선택 <span class="mg-sub">(안 뜨면 설정 → Safari → 동작 및 방향 접근)</span></div>
      <div class="mg-os"><b>🤖 안드로이드(Chrome)</b> 보통 자동 허용 <span class="mg-sub">(안 되면 주소창 왼쪽 🔒 → 권한 → 센서)</span></div>
      <div class="mg-os"><b>💬 카톡에서 열었다면</b> 오른쪽 아래 <b>⋮ → 다른 브라우저로 열기</b>로 이동</div>
      <div class="mg-safe">🔒 움직임 세기만 잠깐 계산해요. 저장하지 않아요.</div>
      <div class="mg-fallback">센서가 안 되거나 PC면 화면의 큰 <b>[🥤 흔들기!]</b> 터치 버튼으로 똑같이 참여!</div>
    </div>`;
  }

  function syncShakeGuide() {
    const guide = document.getElementById("audShakeGuide");
    if (!guide) { if (els.controller) els.controller.classList.remove("shake-guide-open"); return; }
    const toggle = document.getElementById("btnShakeGuideToggle");
    const hero = guide.classList.contains("mic-guide-hero");
    const autoOpen = shakeSensor.status !== "on";
    const open = hero ? true : (autoOpen || !!local.shakeGuideOpen);
    guide.classList.toggle("hidden", !open);
    guide.classList.toggle("mic-granted", shakeSensor.status === "on");
    if (toggle) {
      toggle.classList.toggle("hidden", autoOpen);
      toggle.textContent = open ? "📱 센서 설정법 닫기" : "📱 센서 설정법";
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
    }
    if (els.controller) els.controller.classList.toggle("shake-guide-open", open);
  }

  function updateShakeUi() {
    const box = document.getElementById("shakeStatusBox"), txt = document.getElementById("shakeStatusText"), btn = document.getElementById("btnShakeAllow");
    if (!box || !txt) return;
    box.classList.remove("on", "err");
    if (shakeSensor.status === "on") {
      box.classList.add("on");
      txt.textContent = "✅ 센서 준비 완료! 흔들어 보세요!";
    } else if (shakeSensor.status === "requesting") {
      txt.textContent = "⏳ 센서 권한을 요청하고 있어요… 팝업에서 '허용'을 눌러 주세요.";
    } else if (shakeSensor.status === "err") {
      box.classList.add("err");
      txt.textContent = shakeSensor.error || "센서를 사용할 수 없어요. 아래 [🥤 흔들기!] 버튼으로 참여해 주세요!";
    } else if (shakeSensor.status === "unsupported") {
      box.classList.add("err");
      txt.textContent = shakeSensor.error || "이 기기/브라우저는 동작 센서가 없어요. 아래 [🥤 흔들기!] 버튼으로 참여해 주세요!";
    } else {
      txt.textContent = "🔴 센서 미연결 — 아래 [📱 흔들기 센서 허용하기] 버튼을 눌러 주세요";
    }
    if (btn) {
      btn.disabled = shakeSensor.status === "requesting";
      btn.textContent = shakeSensor.status === "on" ? "✅ 센서 준비 완료!" : (shakeSensor.status === "requesting" ? "⏳ 권한 요청 중…" : "📱 흔들기 센서 허용하기");
    }
    syncShakeGuide();
  }

  async function enableShakeSensor() {
    if (shakeSensor.status === "requesting") return;
    if (typeof window.DeviceMotionEvent === "undefined") {
      shakeSensor.status = "unsupported";
      shakeSensor.error = "이 기기/브라우저는 동작 센서를 지원하지 않아요. 아래 [🥤 흔들기!] 버튼으로 참여해 주세요!";
      updateShakeUi();
      return;
    }
    shakeSensor.status = "requesting";
    updateShakeUi();
    try {
      // iOS 13+ Safari 에서만 requestPermission()으로 사용자 제스처 안에서 권한을 요청한다.
      // Android Chrome·데스크톱은 보통 자동 허용이라 바로 리스너를 붙인다.
      const ua = navigator.userAgent || "";
      const isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
      if (isIOS && typeof DeviceMotionEvent.requestPermission === "function") {
        const res = await DeviceMotionEvent.requestPermission();
        if (res !== "granted") {
          shakeSensor.status = "err";
          shakeSensor.error = "센서 권한이 거부되었어요. 설정 → Safari → 동작 및 방향 접근을 허용하거나, 아래 [🥤 흔들기!] 버튼으로 참여해 주세요!";
          updateShakeUi();
          return;
        }
      }
      attachMotion();
    } catch (e) {
      shakeSensor.status = "err";
      shakeSensor.error = "센서 권한을 요청하지 못했어요. 아래 [🥤 흔들기!] 버튼으로 참여해 주세요!";
      updateShakeUi();
    }
  }

  function attachMotion() {
    if (!shakeSensor.listening) {
      window.addEventListener("devicemotion", onDeviceMotion, { passive: true });
      shakeSensor.listening = true;
    }
    shakeSensor.status = "on";
    shakeSensor.lastMag = null;
    shakeSensor.lastShakeAt = 0;
    shakeSensor.events = 0;
    updateShakeUi();
  }

  // 가속도 변화량으로 한 번의 흔들기만 감지 (책상에 놓인 정지 상태의 미세 진동은 무시)
  function onDeviceMotion(ev) {
    shakeSensor.events += 1;
    let strength = 0;
    const a = ev.accelerationIncludingGravity;
    if (a && typeof a.x === "number") {
      const mag = Math.sqrt((a.x || 0) * (a.x || 0) + (a.y || 0) * (a.y || 0) + (a.z || 0) * (a.z || 0));
      if (shakeSensor.lastMag != null) strength = Math.abs(mag - shakeSensor.lastMag);
      shakeSensor.lastMag = mag;
    }
    const lin = ev.acceleration;
    if (lin && typeof lin.x === "number") {
      const lm = Math.sqrt((lin.x || 0) * (lin.x || 0) + (lin.y || 0) * (lin.y || 0) + (lin.z || 0) * (lin.z || 0));
      if (lm > strength) strength = lm;
    }
    if (strength < 7) return;
    const now = Date.now();
    if (now - shakeSensor.lastShakeAt < 120) return;
    shakeSensor.lastShakeAt = now;
    registerShake("motion");
  }

  function registerShake(source) {
    const testEl = document.getElementById("shakeSensorTest");
    if (testEl) {
      testEl.classList.remove("bump"); void testEl.offsetWidth; testEl.classList.add("bump");
      const n = document.getElementById("shakeSensorTestN");
      if (n) setText("shakeSensorTestN", (local.shakeMotionCount = (local.shakeMotionCount || 0) + 1));
    }
    if (!isPlaying("shake")) return;
    const now = Date.now();
    if (now - (local.shakeLastSend || 0) < 80) return;
    local.shakeLastSend = now;
    rt.rpc("game:action", { action: { type: "shake", source: source } }).then(function (res) {
      if (!res || !res.ok || res.ignored) return;
      local.shakeScore = Number(res.score) || 0;
      local.shakeShakes = Number(res.shakes) || 0;
      showShakeFeedback(res);
    }).catch(function () {});
  }

  function showShakeFeedback(res) {
    const fb = document.getElementById("audShakeFeedback");
    const scoreEl = document.getElementById("audShakeScore");
    const shEl = document.getElementById("audShakeShakes");
    if (scoreEl) scoreEl.textContent = String(res.score);
    if (shEl) shEl.textContent = "흔들기 " + (res.shakes || 0) + "회";
    const diff = (state && state.round && state.round.shakeDifficulty) || "중";
    let txt = "0", cls = "zero";
    if (res.gain > 0) { txt = "+" + res.gain; cls = "gain"; }
    else if (res.gain < 0) { txt = "−2"; cls = "minus"; }
    else if (diff === "중") { txt = "🟡 잠깐!"; cls = "zero"; }
    if (fb) {
      fb.textContent = txt;
      fb.className = "shake-feedback " + cls + " pop";
      setTimeout(function () { fb.className = "shake-feedback " + cls; }, 260);
    }
    const box = document.getElementById("audShakeCueBox");
    if (box) {
      box.classList.remove("hit-ok", "hit-bad", "hit-zero");
      if (res.gain > 0) box.classList.add("hit-ok");
      else if (res.gain < 0) box.classList.add("hit-bad");
      else box.classList.add("hit-zero");
      setTimeout(function () { box.classList.remove("hit-ok", "hit-bad", "hit-zero"); }, 240);
    }
    if (res.gain < 0 && navigator.vibrate) { try { navigator.vibrate(80); } catch (e) {} }
  }
  function autoTimer(round, mode) {
    const now = serverNow();
    const rem = round.endsAt ? Math.max(0, (round.endsAt - now) / 1000) : 0;
    const attrs = mode === "off" ? `data-mode="off"` : `data-ends-at="${round.endsAt || 0}"`;
    return `<span class="ctrl-timer" id="audCtrlTimer" ${attrs}>${round.endsAt ? formatSec(rem) : ""}</span>`;
  }

  function renderController() {
    const card = els.controller;
    stopAudLottoDrum();
    if (!state || !state.activeGame) {
      card.innerHTML = `<div class="ctrl-hero-icon">🎮</div>
        <div class="ctrl-wait-title">게임을 기다리는 중!</div>
        <div class="ctrl-wait-sub">큰 화면을 보고 있으면 호스트가 게임을 시작할 때<br>이 화면의 컨트롤러가 자동으로 바뀝니다.<br>아래에서 응원 탄막과 이모지도 보내 보세요!</div>
        <div class="hint-box ctrl-hint-box" style="text-align:center">💬 응원 메시지 · 👏 이모지 · 📋 자유 보드</div>`;
      return;
    }
    const g = GAME_MAP[state.activeGame];
    const r = state.round || {};
    if (state.phase === "ended") {
      card.innerHTML = resultsHtml(state, r);
      return;
    }
    if (state.phase === "idle" || state.phase === "countdown" || r.preview) {
      const headHtml = ctrlHead(g, `<span class="ctrl-timer">${state.phase === "countdown" ? "3초 후 시작" : "대기 중"}</span>`);
      if (state.activeGame === "decibel") {
        // 🎤 시작 전 — 마이크 허용 안내 카드를 맨 위에 크게!
        card.innerHTML = `${headHtml}
          ${micGuideHtml({ hero: true })}
          <div class="ctrl-hero-icon">${g.icon}</div>
          <div class="ctrl-wait-title">${escapeHtml(g.name)}</div>
          <div class="ctrl-desc" style="text-align:center">${escapeHtml(g.desc)}</div>
          <div class="ctrl-hint-box"><b>🎮 하는 방법</b><br>${escapeHtml(g.help)}</div>
          <div class="ctrl-hint-box" style="text-align:center;border-color:rgba(255,216,77,.35);background:rgba(255,216,77,.08);color:#ffe89a">호스트가 <b>🏁 시작</b>을 누르면 <b>3 → 2 → 1 → START!</b> 카운트다운 후 자동으로 시작돼요!</div>`;
        updateMicUi();
        return;
      }
      if (state.activeGame === "shake") {
        // 📱 시작 전 — 흔들기 센서 허용 안내 카드를 맨 위에 크게!
        card.innerHTML = `${headHtml}
          ${shakeGuideHtml(true)}
          <div class="ctrl-hero-icon">${g.icon}</div>
          <div class="ctrl-wait-title">${escapeHtml(g.name)}</div>
          <div class="ctrl-desc" style="text-align:center">${escapeHtml(g.desc)}</div>
          <div class="ctrl-hint-box"><b>🎮 하는 방법</b><br>${escapeHtml(g.help)}</div>
          <div class="ctrl-hint-box" style="text-align:center;border-color:rgba(255,216,77,.35);background:rgba(255,216,77,.08);color:#ffe89a">호스트가 <b>🏁 시작</b>을 누르면 <b>3 → 2 → 1 → START!</b> 카운트다운 후 자동으로 시작돼요!</div>`;
        updateShakeUi();
        return;
      }
      let extra = "";
      if (state.activeGame === "lucky" && me) {
        extra = `<div class="ctrl-hint-box" style="text-align:center">🎱 내 입장명 <b>${escapeHtml(me.name || joinedName || "")}</b> 공이 로또 추첨기에 들어가요.</div>`;
      }
      card.innerHTML = `${headHtml}
        <div class="ctrl-hero-icon">${g.icon}</div>
        <div class="ctrl-wait-title">${escapeHtml(g.name)}</div>
        <div class="ctrl-desc" style="text-align:center">${escapeHtml(g.desc)}</div>
        <div class="ctrl-hint-box"><b>🎮 하는 방법</b><br>${escapeHtml(g.help)}</div>
        ${extra}
        <div class="ctrl-hint-box" style="text-align:center;border-color:rgba(255,216,77,.35);background:rgba(255,216,77,.08);color:#ffe89a">호스트가 <b>🏁 시작</b>을 누르면 <b>3 → 2 → 1 → START!</b> 카운트다운 후 자동으로 시작돼요!</div>`;
      return;
    }
    // playing
    card.innerHTML = playingHtml(state.activeGame, state, r);
    bindPlayingEvents(state.activeGame);
    if (state.activeGame === "lucky" && state.phase === "playing") {
      setTimeout(function () { if (state && state.activeGame === "lucky" && state.phase === "playing") mountAudLottoDrum(); }, 0);
    }
    updateControllerDynamic();
    if (state.activeGame === "stroop") applyStroopChallenge();
  }

  function playingHtml(key, st, r) {
    const g = GAME_MAP[key];
    const mine = clientId;

    if (key === "clicker") {
      local.clickCount = Math.max(local.clickCount || 0, (st.my && st.my.count) || 0);
      const diff = (r.clickerDifficulty === "하" || r.clickerDifficulty === "상") ? r.clickerDifficulty : "중";
      const diffDesc = diff === "하" ? "고정 버튼 · 한 손가락으로 연타!"
        : diff === "상" ? "작은 타깃 + 💣 폭탄을 피하세요!"
        : "움직이는 타깃을 따라 치세요!";
      const bombs = diff === "상"
        ? `<button type="button" class="tap-bomb" data-bomb="0" aria-label="폭탄 피하기">💣</button><button type="button" class="tap-bomb" data-bomb="1" aria-label="폭탄 피하기">💣</button>`
        : "";
      return `${ctrlHead(g, autoTimer(r))}
        <div class="tap-diff-row">
          <span class="tap-diff-badge diff-${diff}" id="audClickDifficulty">난이도 ${diff} · ${diffDesc}</span>
          <span class="tap-speed" id="audTapSpeed"></span>
        </div>
        <div class="tap-counter"><span id="audClickCount">${local.clickCount}</span><small id="audClickCountLabel">내 터치 수${diff === "하" ? "" : " · 타깃을 따라가세요!"} · 제한 없음 ∞</small></div>
        <div class="tap-arena diff-${diff}" id="tapArena">
          <button type="button" class="big-action green tap-target" id="btnAudClick" aria-label="빨리 눌러">⚡<span class="tt-label">터치!</span></button>
          ${bombs}
        </div>
        <div class="ctrl-my-rank" id="audClickRank">지금부터 마구 연타하세요!</div>`;
    }

    if (key === "ox") {
      const myPts = Number((st.me && st.me.oxPoints) || 0);
      const myRank = (st.me && st.me.oxRank) || "-";
      return `${ctrlHead(g, autoTimer(r))}
        ${(r.category || r.deckPos || r.level) ? `<div class="ox-meta aud-ox-meta" style="margin-bottom:2px">${r.category ? `<span class="ox-cat-badge">${escapeHtml(r.category)}</span>` : ""}${r.level ? `<span class="ox-level-badge lv-${r.level}">난이도 ${r.level}</span>` : ""}${r.deckPos ? `<span class="ox-deck-badge">${r.deckPos}/${r.deckTotal || 10} 문제</span>` : ""}</div>` : ""}
        <div class="aud-ox-question" id="audOxQuestion">${escapeHtml(r.question)}</div>
        <div class="ox-buttons">
          <button type="button" class="ox-btn o" id="btnOxO" data-choice="O"><span>⭕</span><span class="ob-count" id="oxCountO">0명</span></button>
          <button type="button" class="ox-btn x" id="btnOxX" data-choice="X"><span>❌</span><span class="ob-count" id="oxCountX">0명</span></button>
        </div>
        <div id="audOxMsg" class="ox-result-tag">빠르게 O 또는 X를 선택하세요!</div>
        <div class="aud-ox-points-bar" id="audOxPointsBar">
          <span class="aop-pts">🏆 내 OX 포인트 <b id="audOxMyPoints">${myPts}</b> P</span>
          <span class="aop-rank">현재 <b id="audOxMyRank">${myRank}</b>위 <small>/ ${st.playerCount || 0}명</small></span>
        </div>
        <div id="audOxExplain" class="ox-explain-box hidden" style="width:100%;margin-top:6px;font-size:13px;padding:8px 10px"></div>
        <div class="aud-ox-point-rule">먼저 누른 순서대로 1번째 <b>+150P</b> · 2번째 <b>+120P</b> · 3번째 <b>+100P</b> · 4번째 이후 <b>+80P</b> · 오답/미응답 0P · ⏭️ 자동 넘김 ${st.oxAutoNext ? "ON" : "OFF"}</div>`;
    }

    if (key === "chosung") {
      const already = !!(st.my && st.my.submitted);
      local.chosungResult = local.chosungResult || (already ? { submitted: true, correct: null, message: "이미 제출했어요! 결과를 기다려 주세요." } : null);
      const csPts = Number((st.me && st.me.chosungPoints) || 0);
      const csRank = (st.me && st.me.chosungRank) || "-";
      return `${ctrlHead(g, autoTimer(r))}
        ${(r.category || r.level || r.deckPos) ? `<div class="ox-meta" style="margin-bottom:2px">${r.category ? `<span class="ox-cat-badge">${escapeHtml(r.category)}</span>` : ""}${r.level ? `<span class="ox-level-badge lv-${r.level}">난이도 ${r.level}</span>` : ""}${r.deckPos ? `<span class="ox-deck-badge">${r.deckPos}/${r.deckTotal || 10} 문제</span>` : ""}</div>` : ""}
        <div class="aud-ox-points-bar" id="audChosungPointsBar">
          <span class="aop-pts">🏆 내 초성 포인트 <b id="audChosungMyPoints">${csPts}</b> P</span>
          <span class="aop-rank">현재 <b id="audChosungMyRank">${csRank}</b>위 <small>/ ${st.playerCount || 0}명</small></span>
        </div>
        <div class="chosung-prompt-big">${escapeHtml(r.chosung)}</div>
        ${r.hint ? `<div class="chosung-hint-mob">💡 ${escapeHtml(r.hint)}</div>` : ""}
        <div class="small muted" style="text-align:center;margin-bottom:6px" id="audChosungCounts">제출 ${r.submittedCount}명 · 정답 ${r.correctCount}명</div>
        <form id="audChosungForm" class="chosung-form" autocomplete="off">
          <input type="text" id="audChosungInput" maxlength="40" placeholder="정답을 입력하세요!" enterkeyhint="send" ${local.chosungResult ? "disabled" : ""}>
          <button type="submit" class="btn primary" id="audChosungSubmit" ${local.chosungResult ? "disabled" : ""}>제출</button>
        </form>
        <div id="audChosungMsg" class="ctrl-my-rank" style="font-size:14px;margin-top:8px"></div>
        <div class="aud-ox-point-rule">1위 <b>+150P</b> · 2위 <b>+120P</b> · 3위 <b>+100P</b> · 그 외 정답 <b>+80P</b> · ⏭️ 자동 넘김 ${st.chosungAutoNext ? "ON" : "OFF"}</div>`;
    }

    if (key === "lucky") {
      const cands = r.candidates || [];
      return `${ctrlHead(g, `<span class="ctrl-timer" id="audLottoTimer">🎱 ${(r.winners || []).length}/${r.totalWinners || 1}</span>`)}
        <div class="aud-lotto-stage" id="audLottoStage">
          <div class="lotto-suspense" id="audLottoSuspense">공이 섞이는 중… 두구두구!<span class="ls-dots"> 🎱</span></div>
          <div class="aud-lotto-chamber" id="audLottoDrumWrap">
            <canvas id="audLottoCanvas" width="900" height="900" aria-label="럭키 드로우 추첨함"></canvas>
          </div>
          <div id="audLottoCelebrate" class="aud-lotto-celebrate"></div>
          <div id="audLottoWinners" class="aud-lotto-winners"></div>
        </div>
        <div class="ctrl-hint-box aud-lotto-hint" style="text-align:center">🎱 추첨함에서 <b>입장명 로또 공</b>이 뽑혀 나와요! 당첨 공의 주인공이 바로 당첨!</div>`;
    }

    if (key === "balloon") {
      const team = r.teamMode;
      return `${ctrlHead(g, autoTimer(r))}
        <div class="gauge-block">
          <div class="gauge-label"><span id="audBalloonLabel">풍선 압력</span><b id="audBalloonPct">0%</b></div>
          <div class="gauge-track ${team && me && me.team === "B" ? "team-b" : ""}"><div class="gauge-fill ${team && me && me.team === "B" ? "team-b" : ""}" id="audBalloonFill" style="width:0%"></div></div>
          <div class="small muted" id="audBalloonOther" style="text-align:right;margin-top:4px"></div>
        </div>
        <button type="button" class="big-action pink" id="btnAudPump" style="min-height:136px;font-size:32px">🎈 펌프질!</button>
        <div class="ctrl-my-rank" id="audBalloonHint">빠르게 펌프질해서 100%를 채우거나, 제한 시간 안에 가장 많이 누르세요!</div>`;
    }

    if (key === "reaction") {
      return `${ctrlHead(g, `<span class="ctrl-timer" style="color:var(--muted)">10.00초 도전</span>`)}
        <div class="ctrl-desc" style="text-align:center">타이머가 <b>3초 후 사라집니다.</b><br>시작부터 <b>10.00초</b>라고 생각될 때 STOP!</div>
        <div class="reaction-countdown-mini" id="audReactionViewTimer">0.00</div>
        <div class="ctrl-wait-sub" id="audReactionHint" style="margin-bottom:10px">타이머를 잘 보고 계세요!</div>
        <button type="button" class="big-action red reaction-stopbtn" id="btnAudStop" disabled>잠시 후 STOP!</button>
        <div class="ctrl-my-rank" id="audReactionStatus" style="font-size:14px"></div>`;
    }

    if (key === "stroop") {
      const sdiff = (r.stroopDifficulty === "하" || r.stroopDifficulty === "상") ? r.stroopDifficulty : "중";
      const pen = (Number(r.penaltyMs) || 1000) / 1000;
      const sdesc = sdiff === "하" ? "4색 · 글자=색 절반 · 6문제" : (sdiff === "상" ? "8색 · 버튼 섞임 · 10문제" : "6색 함정 · 8문제");
      return `${ctrlHead(g, autoTimer(r))}
        <div class="tap-diff-row">
          <span class="tap-diff-badge diff-${sdiff}" id="audStroopDifficulty">난이도 ${sdiff} · ${sdesc}</span>
          <span class="tap-speed">오답당 +${pen}초</span>
        </div>
        <div class="stroop-progress-line"><span>내 진행 <b id="audStroopProg">0/${r.total}</b></span><span id="audStroopPenalty">오답 0 · 페널티 +0.0초</span></div>
        <div class="stroop-word" id="audStroopWord" style="color:var(--muted);font-size:42px">문제 준비 중…</div>
        <div id="audStroopMsg" class="ctrl-my-rank" style="margin-top:0">잠시만요…</div>
        <div class="stroop-btn-grid" id="audStroopGrid"></div>
        <div class="ctrl-hint-box" style="text-align:center">글자의 <b>뜻</b>이 아니라 <b>글자의 색</b>과 같은 버튼을 빠르게!</div>`;
    }

    if (key === "race") {
      return `${ctrlHead(g, autoTimer(r))}
        <div class="ctrl-hero-icon">🏃‍♂️💨</div>
        <div class="ctrl-wait-title">내 카트가 달리고 있어요!</div>
        <div class="my-progress-big" id="audRacePos">0%</div>
        <div class="gauge-track"><div class="gauge-fill" id="audRaceBar" style="width:0%"></div></div>
        <div class="ctrl-wait-sub" id="audRaceInfo" style="margin-top:9px">큰 화면에서 내 이름을 찾아 응원하세요!</div>`;
    }

    if (key === "dog") {
      return `${ctrlHead(g, autoTimer(r))}
        <div class="dog-mobile-emoji">🐶</div>
        <div class="ctrl-wait-sub">강아지를 가장 크게 불러 보세요!</div>
        <div class="dog-mobile-level">내 소리 <b id="audDogLevel">0</b> / 100</div>
        <div class="mic-status" id="micStatusBox"><span class="ms-dot"></span><span id="micStatusText"></span></div>
        <button type="button" class="btn cyan block" id="btnMicToggle" style="min-height:50px;font-size:15px;border-radius:14px">🎤 마이크 켜기</button>
        <button type="button" class="big-action yellow" id="btnDogPump" style="margin-top:9px;min-height:78px;font-size:23px">🐶 멍멍! 버튼 연타</button>
        <div class="ctrl-hint-box" style="text-align:center">마이크가 안 되거나 조용한 곳에서는 <b>🐶 버튼</b>을 연타해도 똑같이 참여돼요!</div>`;
    }

    if (key === "kart") {
      return `${ctrlHead(g, autoTimer(r))}
        <div class="ctrl-wait-sub" style="margin-bottom:0">3레인을 달려 💨부스터를 먹고 🪨장애물을 피하세요!</div>
        <div class="my-progress-big"><span id="audKartProgress">0</span>%</div>
        <div class="gauge-track"><div class="gauge-fill" id="audKartFill" style="width:0%"></div></div>
        <div class="lane-mini" id="audKartLanes">
          <div class="lm-cell" data-lane="0">⬅️ 왼쪽</div>
          <div class="lm-cell" data-lane="1">가운데</div>
          <div class="lm-cell" data-lane="2">오른쪽 ➡️</div>
        </div>
        <div class="kart-controls">
          <button type="button" class="k-left" id="audKartLeft">⬅️</button>
          <button type="button" class="k-boost" id="audKartBoost">🚀 부스터</button>
          <button type="button" class="k-right" id="audKartRight">➡️</button>
        </div>
        <div class="ctrl-my-rank" id="audKartInfo">좌우로 장애물을 피하고, 부스터는 3.5초마다 충전!</div>`;
    }

    if (key === "snowball") {
      const throwsUsed = (st.my && st.my.throws) || 0;
      return `${ctrlHead(g, autoTimer(r))}
        <div class="snow-throw-stats"><span>눈덩이 점수 <b id="audSnowScore">${(st.my && st.my.score) || 0}</b>점</span><span>던진 눈덩이 <b id="audSnowThrows">${throwsUsed}</b>/<span id="audSnowMax">${r.maxThrows}</span></span></div>
        <div class="snow-mobile-field">
          <div class="smf-zone" id="audSnowTargetZone" style="left:50%">HIT +20</div>
          <div class="smf-gold" id="audSnowGoldZone" style="left:50%">⭐<span class="sr-only">GOLD +40</span></div>
        </div>
        <div class="charge-track"><div class="charge-fill" id="audChargeFill"></div><div class="charge-num" id="audChargeNum">0%</div></div>
        <button type="button" class="big-action cyan" id="btnAudThrow" style="min-height:88px;font-size:22px">❄️ 꾹 눌러 충전 → 떼면 발사!</button>
        <div class="ctrl-my-rank" id="audSnowMsg" style="font-size:14px">타이밍을 맞춰 ⭐골든존에 던져 보세요!</div>`;
    }

    if (key === "bowling") {
      return `${ctrlHead(g, autoTimer(r))}
        <div class="bowl-stats-row">
          <div class="bowl-stat-pill">프레임 <b><span id="audBowlFrame">1</span>/3</b></div>
          <div class="bowl-stat-pill">굴림 <b id="audBowlRoll">1</b></div>
          <div class="bowl-stat-pill">내 핀 <b id="audBowlTotal">0</b></div>
        </div>
        <div class="bowl-mobile-lane" id="audBowlLane">
          <div id="audBowlPins">${Q.pinDeckHtml([0, 1, 2, 3, 4, 5, 6, 7, 8, 9])}</div>
          <div class="bowl-aim" id="audBowlAim"></div>
          <div class="bowl-ball-visual" id="audBowlBall"></div>
          <div class="bowl-swipe-hint" id="audBowlHint">↑ 위로 스와이프! 좌우로 기울여 각도 조절</div>
        </div>
        <div class="ctrl-my-rank" id="audBowlMsg" style="font-size:14px">3프레임 동안 최대 2번씩, 총 핀 수로 승부!</div>`;
    }

    if (key === "minority") {
      const myChoice = local.mnChoice || (st.my && st.my.choice) || null;
      const pts = Number((st.me && st.me.minorityPoints) || 0);
      const rank = (st.me && st.me.minorityRank) || "-";
      return `${ctrlHead(g, autoTimer(r))}
        ${(r.category || r.deckPos) ? `<div class="ox-meta aud-ox-meta" style="margin-bottom:2px">${r.category ? `<span class="ox-cat-badge">${escapeHtml(r.category)}</span>` : ""}${r.deckPos ? `<span class="ox-deck-badge">${r.deckPos}/${r.deckTotal || 5} 문제</span>` : ""}</div>` : ""}
        <div class="aud-ox-points-bar" id="audMinorityPointsBar">
          <span class="aop-pts">🏆 내 소수결 포인트 <b id="audMinorityMyPoints">${pts}</b> P</span>
          <span class="aop-rank">현재 <b id="audMinorityMyRank">${rank}</b>위 <small>/ ${st.playerCount || 0}명</small></span>
        </div>
        <div class="aud-ox-question mn-aud-question" id="audMinorityQuestion">${escapeHtml(r.question)}</div>
        <div class="mn-buttons">
          <button type="button" class="mn-btn a ${myChoice === "A" ? "selected" : ""}" id="btnMnA" data-choice="A"><span class="mnb-key">A</span><span class="mnb-label">${escapeHtml(r.a)}</span><span class="mnb-count" id="mnCountA">🤫</span></button>
          <button type="button" class="mn-btn b ${myChoice === "B" ? "selected" : ""}" id="btnMnB" data-choice="B"><span class="mnb-key">B</span><span class="mnb-label">${escapeHtml(r.b)}</span><span class="mnb-count" id="mnCountB">🤫</span></button>
        </div>
        <div id="audMinorityMsg" class="ctrl-my-rank" style="font-size:14px">${myChoice ? `내 선택: ${myChoice} · 타이머 전까지 바꿀 수 있어요!` : "A 또는 B를 고르세요! 공개 때 소수파가 승리!"}</div>
        <div class="aud-ox-point-rule">적은 쪽(소수파)을 고른 사람만 <b>+100P</b> · 동점이면 전원 <b>+50P</b> · 한쪽에 몰리면 0P · 선택 <b id="audMinorityAnswered">${r.answeredCount || 0}</b>명</div>`;
    }

    if (key === "shake") {
      const diff = (r.shakeDifficulty === "하" || r.shakeDifficulty === "상") ? r.shakeDifficulty : "중";
      const dname = diff === "하" ? "자유 흔들기" : (diff === "상" ? "스피드 타이밍" : "타이밍 흔들기");
      const ddesc = diff === "하" ? "언제 흔들어도 +1!" : (diff === "상" ? "🟢 +1 · ⚡ 피버 +2 · 🔴 멈춰! −2" : "🟢 지금 흔들어! +1 · 🟡 잠깐 멈춰! 0");
      const score = Math.max(0, Number((st.my && st.my.score) || local.shakeScore || 0));
      const shakes = Number((st.my && st.my.shakes) || local.shakeShakes || 0);
      local.shakeScore = score; local.shakeShakes = shakes;
      return `${ctrlHead(g, autoTimer(r))}
        <div class="tap-diff-row">
          <span class="tap-diff-badge diff-${diff}" id="audShakeDifficulty">난이도 ${diff} · ${dname}</span>
          <span class="tap-speed" id="audShakeShakes">흔들기 ${shakes}회</span>
        </div>
        <div class="shake-cue-box" id="audShakeCueBox" data-diff="${diff}" data-cue="idle">
          <div class="shake-cue-main" id="audShakeCue">${diff === "하" ? "🥤 자유롭게 흔드세요!" : "박자 준비…"}</div>
          <div class="shake-cue-sub" id="audShakeCueSub">${diff === "하" ? "언제 흔들어도 +1!" : ddesc}</div>
          <div class="shake-beat-bar"><div class="shake-beat-fill" id="audShakeBeatFill" style="width:0%"></div></div>
        </div>
        <div class="shake-score-row"><div class="shake-score-big"><span id="audShakeScore">${score}</span><small>점</small></div><div class="shake-feedback zero" id="audShakeFeedback">${ddesc}</div></div>
        <button type="button" class="big-action green shake-tap-btn" id="btnShakeTap">🥤 흔들기!</button>
        ${shakeSensor.status === "on" ? "" : `<div class="small muted" style="text-align:center;margin-top:6px;font-weight:800">📱 아이폰은 위 [흔들기 센서 허용하기] 버튼 → <b>'허용'</b> · 카톡은 <b>다른 브라우저로 열기</b> · 안 되면 위 버튼으로 참여!</div>`}
        ${shakeGuideHtml(false)}
        <button type="button" class="mic-guide-toggle hidden" id="btnShakeGuideToggle" aria-expanded="false" aria-controls="audShakeGuide">📱 센서 설정법</button>`;
    }

    if (key === "decibel") {
      return `${ctrlHead(g, autoTimer(r))}
        <div class="decibel-topline"><span class="decibel-peak-num" id="audDbLive">30.0</span><span class="decibel-peak-unit">dB</span></div>
        <div class="decibel-peak-caption">실시간 내 목소리</div>
        <div class="decibel-meter-big" id="audDbMeter"><div class="needle" id="audDbNeedle" style="left:0%"></div></div>
        <div class="decibel-meter-labels"><span>30</span><span>60</span><span>90</span><span>120</span><span>150</span></div>
        <div class="decibel-peak-caption" style="color:#ffe28a;font-size:13px">🏆 내 최고 기록 <b id="audDbPeak" style="color:var(--yellow);font-family:var(--mono);font-size:20px">0.0</b> dB</div>
        <div class="mic-status" id="micStatusBox"><span class="ms-dot"></span><span id="micStatusText"></span></div>
        ${micGuideHtml()}
        <button type="button" class="mic-guide-toggle hidden" id="btnMicGuideToggle" aria-expanded="false" aria-controls="audMicGuide">🎤 마이크 설정법</button>
        <button type="button" class="btn cyan block" id="btnMicToggle" style="min-height:52px;font-size:16px;border-radius:14px">🎤 마이크 켜기</button>
        <button type="button" class="big-action pink" id="btnDbTap" style="margin-top:9px;min-height:76px;font-size:21px">📢 버튼으로 소리치기!</button>
        <div class="small muted" style="text-align:center;margin-top:7px">최고 데시벨 Top 5 시상!</div>
        <div class="decibel-top-mini" id="audDbTop"></div>`;
    }

    return `${ctrlHead(g, autoTimer(r))}<div class="empty-note">준비 중…</div>`;
  }

  function lottoRingHtml(cands) {
    if (!cands.length) return "";
    let sample = cands.slice();
    if (sample.length > 8) {
      const step = sample.length / 8, out = [];
      for (let i = 0; i < 8; i++) out.push(sample[Math.floor(i * step)]);
      sample = out;
    }
    const n = sample.length;
    return sample.map(function (c, i) {
      const ang = (i / n) * Math.PI * 2 - Math.PI / 2;
      const xPct = 50 + Math.cos(ang) * 33;
      const yPct = 50 + Math.sin(ang) * 33;
      const col = Q.lottoColor(c.drawNumber);
      const label = String(c.name || "").trim() || "?";
      const m = Q.lottoNameMetrics(label);
      return `<span class="lotto-ball name${m.wrap ? " wrap" : ""}" style="left:calc(${xPct.toFixed(1)}% - 19px);top:calc(${yPct.toFixed(1)}% - 19px);--ball-bg:${col.bg};--ball-fg:${col.fg};--ball-ring:${col.ring};--ball-size:38px;--fs-ratio:${m.ratio}"><span class="lbn-in">${escapeHtml(label)}</span></span>`;
    }).join("");
  }

  // ------------------------------------------------------------------ results screen
  function winnerExtraAud(w, key, round) {
    if (key === "clicker" && w.count != null) return w.count + "회";
    if (key === "balloon" && w.pumps != null) return w.pumps + "펌프";
    if (key === "reaction" && w.elapsed != null) return `${Number(w.elapsed).toFixed(2)}초 · 오차 ${Number(w.diff).toFixed(3)}초`;
    if (key === "dog" && w.level != null) return w.level + "/100";
    if (key === "kart" && w.progress != null) return w.progress + "%";
    if (key === "snowball" && w.score != null) return w.score + "점";
    if (key === "bowling" && w.total != null) return w.total + "핀";
    if (key === "decibel" && w.peakDb != null) return Number(w.peakDb).toFixed(1) + " dB";
    if (key === "stroop" && w.progress != null) return w.progress + "/" + ((round && round.total) || 8) + "문제";
    if (key === "shake" && w.score != null) return w.score + "점 · 흔들기 " + (w.shakes || 0) + "회";
    if (key === "minority" && w.choice) return (w.result === "tie" ? "동점" : "소수파") + " " + w.choice + " · +" + Number(w.gain || 0) + "P";
    return "";
  }

  function resultsHtml(st, r) {
    const key = r.key;
    const g = GAME_MAP[key] || { icon: "🏁", name: "게임" };
    const winners = r.winners || [];
    let body = "";

    if (key === "lucky") {
      const mine = winners.find(function (w) { return w.clientId === clientId; });
      if (mine) {
        body += `<div class="lotto-celebrate">
          ${Q.lottoNameBallHtml(mine.drawNumber, mine.name, "xl", "136px")}
          <div class="lc-title">🎉 내 입장명이 뽑혔어요!</div>
          <div class="lc-sub">${escapeHtml(mine.name)}님 럭키 드로우 당첨! 🎉</div>
        </div>`;
      }
      body += `<div class="winners-mobile-list">${winners.map(function (w, i) {
        return `<div class="winner-mobile-row ${i === 0 ? "top" : ""} ${w.clientId === clientId ? "me" : ""}">
          <span class="wmr-rank">${i + 1}</span>
          ${Q.lottoNameBallHtml(w.drawNumber, w.name, "sm-name", "44px")}
          <span class="wmr-name">${escapeHtml(w.name)}${w.clientId === clientId ? " (나)" : ""}</span>
        </div>`;
      }).join("") || `<div class="empty-note">당첨자가 없어요.</div>`}</div>`;
    } else if (key === "ox") {
      const total = Number(r.deckTotal) || 0, pos = Number(r.deckPos) || 0;
      const setDone = !!r.setComplete || (total > 0 && pos >= total);
      const ranking = (st.oxRanking || []).slice(0, 5);
      const gains = r.pointsAwarded || {};
      const oxOrd = {};
      (r.correctOrder || []).forEach(function (o) { oxOrd[o.clientId] = o; });
      body += `<div class="aud-ox-ranking-card ${setDone ? "final" : ""}">
        <div class="aorc-title">${setDone ? `🏆 OX 최종 1~5등 <small>· ${total || (r.deckTotal || 10)}문제 세트 완료</small>` : "🏆 OX 포인트 순위 · TOP 5"}</div>
        ${ranking.map(function (q, i) {
          const g = Number(gains[q.clientId] || 0);
          const o = oxOrd[q.clientId];
          return `<div class="aorc-row ${i === 0 ? "top" : ""} ${q.clientId === clientId ? "me" : ""}">
            <span class="aorc-rank">${i === 0 ? "🥇" : (i === 1 ? "🥈" : (i === 2 ? "🥉" : (i + 1)))}</span>
            <span class="aorc-name">${escapeHtml(q.name)}${q.clientId === clientId ? " (나)" : ""}</span>
            ${o ? `<span class="aorc-order">${o.order}번째 · ${(Number(o.responseMs || 0) / 1000).toFixed(1)}초</span>` : ""}
            ${g > 0 ? `<span class="aorc-gain">+${g}P</span>` : ""}
            <b class="aorc-pts">${Number(q.points || 0)}P</b>
          </div>`;
        }).join("") || `<div class="empty-note">참가자가 없어요.</div>`}
      </div>`;
      if (setDone) body += `<div class="aud-ox-setdone">🏁 ${total || (r.deckTotal || 10)}문제 세트 완료! 🏆 OX 최종 1~5등 — 새 세트는 호스트가 <b>🔄 새 세트 시작</b>으로 이어서 시작해요.</div>`;
      if (r.autoNextAt) body += `<div class="aud-ox-autonext-box">⏭️ 자동 다음 문제 <b id="audOxAutoNext" data-at="${r.autoNextAt}">…</b>초 후 시작!</div>`;
      if (winners.length && !setDone) {
        body += `<div class="winners-mobile-list">${winners.map(function (w, i) {
          const g2 = Number(gains[w.clientId] || 0);
          return `<div class="winner-mobile-row ${i === 0 ? "top" : ""} ${w.clientId === clientId ? "me" : ""}">
            <span class="wmr-rank">${w.order || (i + 1)}</span>
            <span class="wmr-name">${escapeHtml(w.name)}${w.clientId === clientId ? " (나)" : ""}</span>
            <span class="wmr-extra">정답 ${w.choice || ""}${w.responseMs != null ? ` · ${(Number(w.responseMs) / 1000).toFixed(1)}초` : ""}${g2 > 0 ? " · +" + g2 + "P" : ""}</span>
          </div>`;
        }).join("")}</div>`;
      }
    } else if (key === "chosung") {
      const total = Number(r.deckTotal) || 0, pos = Number(r.deckPos) || 0;
      const setDone = !!r.setComplete || (total > 0 && pos >= total);
      const ranking = (st.chosungRanking || []).slice(0, 5);
      const gains = r.pointsAwarded || {};
      const csOrd = {};
      (r.correctOrder || []).forEach(function (o) { csOrd[o.clientId] = o; });
      body += `<div class="aud-ox-ranking-card cs-ranking-card ${setDone ? "final" : ""}">
        <div class="aorc-title">${setDone ? `🏆 초성 최종 1~5등 <small>· ${total || (r.deckTotal || 10)}문제 세트 완료</small>` : "🏆 초성 포인트 순위 · TOP 5"}</div>
        ${ranking.map(function (q, i) {
          const g = Number(gains[q.clientId] || 0);
          const o = csOrd[q.clientId];
          return `<div class="aorc-row ${i === 0 ? "top" : ""} ${q.clientId === clientId ? "me" : ""}">
            <span class="aorc-rank">${i === 0 ? "🥇" : (i === 1 ? "🥈" : (i === 2 ? "🥉" : (i + 1)))}</span>
            <span class="aorc-name">${escapeHtml(q.name)}${q.clientId === clientId ? " (나)" : ""}</span>
            ${o ? `<span class="aorc-order">${o.order}번째 · ${(Number(o.responseMs || 0) / 1000).toFixed(1)}초</span>` : ""}
            ${g > 0 ? `<span class="aorc-gain">+${g}P</span>` : ""}
            <b class="aorc-pts">${Number(q.points || 0)}P</b>
          </div>`;
        }).join("") || `<div class="empty-note">참가자가 없어요.</div>`}
      </div>`;
      if (setDone) body += `<div class="aud-ox-setdone">🏁 ${total || (r.deckTotal || 10)}문제 세트 완료! 🏆 초성 최종 1~5등 — 새 세트는 호스트가 <b>🔄 새 세트 시작</b>으로 이어서 시작해요.</div>`;
      if (r.autoNextAt) body += `<div class="aud-ox-autonext-box">⏭️ 자동 다음 문제 <b id="audOxAutoNext" data-at="${r.autoNextAt}">…</b>초 후 시작!</div>`;
      const mySubs = (r.correctOrder || []);
      if (mySubs.length && !setDone) {
        body += `<div class="winners-mobile-list">${mySubs.map(function (w) {
          const g2 = Number(w.points || gains[w.clientId] || 0);
          return `<div class="winner-mobile-row top ${w.clientId === clientId ? "me" : ""}">
            <span class="wmr-rank">${w.order || w.rank}</span>
            <span class="wmr-name">${escapeHtml(w.name || "")}${w.clientId === clientId ? " (나)" : ""}</span>
            <span class="wmr-extra">정답 ${escapeHtml(r.answer || "")}${g2 > 0 ? " · +" + g2 + "P" : ""}</span>
          </div>`;
        }).join("")}</div>`;
      }
    } else if (key === "minority") {
      const total = Number(r.deckTotal) || 0, pos = Number(r.deckPos) || 0;
      const setDone = !!r.setComplete || (total > 0 && pos >= total);
      const ranking = (st.minorityRanking || []).slice(0, 5);
      const gains = r.pointsAwarded || {};
      const winMap = {};
      winners.forEach(function (w) { winMap[w.clientId] = w; });
      body += `<div class="aud-ox-ranking-card mn-ranking-card ${setDone ? "final" : ""}">
        <div class="aorc-title">${setDone ? `🏆 소수결 최종 1~5등 <small>· ${total || 5}문제 세트 완료</small>` : "🏆 소수결 포인트 순위 · TOP 5"}</div>
        ${ranking.map(function (q, i) {
          const w = winMap[q.clientId];
          const g = Number(gains[q.clientId] != null ? gains[q.clientId] : (w ? w.gain : 0)) || 0;
          return `<div class="aorc-row ${i === 0 ? "top" : ""} ${q.clientId === clientId ? "me" : ""}">
            <span class="aorc-rank">${i === 0 ? "🥇" : (i === 1 ? "🥈" : (i === 2 ? "🥉" : (i + 1)))}</span>
            <span class="aorc-name">${escapeHtml(q.name)}${q.clientId === clientId ? " (나)" : ""}</span>
            ${w ? `<span class="aorc-order">${w.result === "tie" ? "동점" : "소수파"} ${escapeHtml(w.choice || "")}</span>` : ""}
            ${g > 0 ? `<span class="aorc-gain">+${g}P</span>` : ""}
            <b class="aorc-pts">${Number(q.points || 0)}P</b>
          </div>`;
        }).join("") || `<div class="empty-note">참가자가 없어요.</div>`}
      </div>`;
      if (setDone) body += `<div class="aud-ox-setdone">🏁 ${total || 5}문제 세트 완료! 🏆 소수결 최종 1~5등 — 새 세트는 호스트가 <b>🔄 새 세트 시작</b>으로 이어서 시작해요.</div>`;
      if (r.autoNextAt) body += `<div class="aud-ox-autonext-box">⏭️ 자동 다음 문제 <b id="audOxAutoNext" data-at="${r.autoNextAt}">…</b>초 후 시작!</div>`;
      if (r.summary) body += `<div class="mn-round-verdict">${escapeHtml(r.summary)}</div>`;
      if (winners.length && !setDone) {
        body += `<div class="winners-mobile-list">${winners.map(function (w, i) {
          return `<div class="winner-mobile-row ${i === 0 ? "top" : ""} ${w.clientId === clientId ? "me" : ""}">
            <span class="wmr-rank">${i + 1}</span>
            <span class="wmr-name">${escapeHtml(w.name)}${w.clientId === clientId ? " (나)" : ""}</span>
            <span class="wmr-extra">${w.result === "tie" ? "동점" : "소수파"} ${escapeHtml(w.choice || "")} · +${Number(w.gain || 0)}P</span>
          </div>`;
        }).join("")}</div>`;
      }
    } else if (key === "decibel") {
      body += `<div class="winners-mobile-list">${winners.map(function (w, i) {
        return `<div class="winner-mobile-row ${i === 0 ? "top" : ""} ${w.clientId === clientId ? "me" : ""}">
          <span class="wmr-rank">${i + 1}</span>
          <span class="wmr-name">${escapeHtml(w.name)}${w.clientId === clientId ? " (나)" : ""} <span class="team-pill ${w.team === "B" ? "team-b" : "team-a"}">${teamName(w.team)}</span></span>
          <span class="wmr-extra">${Number(w.peakDb).toFixed(1)} dB</span>
        </div>`;
      }).join("") || `<div class="empty-note">기록된 데시벨이 없어요.</div>`}</div>`;
      if (winners.some(function (w) { return Number(w.peakDb) > 120; })) body += `<div class="small muted" style="text-align:center;margin-top:6px">🔥 120 dB 돌파! 상한 없이 계속 올라가요.</div>`;
    } else if ((key === "kart" || key === "balloon") && r.winningTeam && winners.length > 3) {
      const names = winners.map(function (w) { return w.name; });
      body += `<div class="ctrl-hint-box" style="text-align:center;font-size:17px;color:#ffe79a">🏆 ${teamName(r.winningTeam)} 우승!</div>
        <div class="small muted" style="text-align:center;margin-top:7px;line-height:1.6">${escapeHtml(names.join(", "))}</div>`;
    } else if (winners.length) {
      body += `<div class="winners-mobile-list">${winners.map(function (w, i) {
        const extra = winnerExtraAud(w, key, r);
        return `<div class="winner-mobile-row ${i === 0 ? "top" : ""} ${w.clientId === clientId ? "me" : ""}">
          <span class="wmr-rank">${i + 1}</span>
          <span class="wmr-name">${escapeHtml(w.name)}${w.clientId === clientId ? " (나)" : ""}</span>
          ${extra ? `<span class="wmr-extra">${escapeHtml(extra)}</span>` : ""}
        </div>`;
      }).join("")}</div>`;
    } else {
      body += `<div class="empty-note">이번 라운드에는 당첨자가 없어요.</div>`;
    }

    return `${ctrlHead(g, `<span class="ctrl-timer" style="color:var(--muted)">라운드 종료</span>`)}
      <div class="ctrl-wait-title aud-result-title">${g.icon} ${escapeHtml(g.name)} 결과</div>
      ${myRankCardHtml(r)}
      <div class="aud-result-card">${body}</div>
      <div class="ctrl-summary">${escapeHtml(r.summary || "라운드가 끝났어요!")}</div>
      <div class="ctrl-hint-box" style="text-align:center">다음 게임이 시작되면 이 화면이 자동으로 바뀝니다! 🎮</div>`;
  }

  // Prominent own-rank badge/card for every participant at round end (내 등수 N등 / M명 · 내 기록).
  function myRankCardHtml(r) {
    const key = r.key;
    const winners = r.winners || [];

    if (key === "lucky") {
      const myIdx = winners.findIndex(function (w) { return w.clientId === clientId; });
      const totalCand = r.candidateCount || (r.candidates || []).length || winners.length;
      if (myIdx >= 0) {
        const rank = myIdx + 1;
        return `<div class="my-rank-card first" id="audMyRank">
          <div class="mrc-kicker">🎉 내가 ${rank}등! 🏆 당첨!</div>
          <div class="mrc-rank">🏅 내 등수: <b>${rank}등</b> <span>/ ${totalCand}명 중</span></div>
          <div class="mrc-record">🎱 내 입장명 <b>${escapeHtml(me ? me.name : "")}</b> 공이 럭키 드로우에 당첨!</div>
        </div>`;
      }
      return `<div class="my-rank-card" id="audMyRank">
        <div class="mrc-kicker">🎈 아쉽지만 이번엔 미당첨 (당첨자 ${winners.length}명)</div>
        <div class="mrc-rank"><span>내 입장명 ${escapeHtml(me ? me.name : "")} · 총 ${totalCand}명 중</span></div>
        <div class="mrc-record">다음 추첨을 노려 보세요!</div>
      </div>`;
    }

    if (key === "ox") {
      const mine = state.my || {};
      const gained = Number(mine.points || (r.pointsAwarded || {})[clientId] || 0);
      const totalPts = Number((state.me && state.me.oxPoints) || 0);
      const rank = (state.me && state.me.oxRank) || "-";
      const totalN = state.playerCount || 0;
      const myRow = mine.standing;
      const extra = myRow ? myRow.extra : "";
      const submitted = !!(mine.choice || mine.submitted);
      let kicker, cls = "";
      if (mine.correct === true) {
        kicker = `🎉 정답! +${gained} P 획득!${mine.order ? ` · ${mine.order}번째 · ${(Number(mine.responseMs || 0) / 1000).toFixed(1)}초` : ""}`;
        cls = "first";
      }
      else if (!submitted) { kicker = "⌛ 미응답 · +0 P — 다음 문제에서 만회해요!"; }
      else { kicker = "❌ 오답 · +0 P — 다음 문제에서 만회해요!"; }
      return `<div class="my-rank-card ox-points-card ${cls}" id="audMyRank">
        <div class="mrc-kicker">${kicker}</div>
        <div class="mrc-rank">🏆 내 OX 포인트: <b>${totalPts} P</b> · ${r.setComplete ? "최종 " : ""}<b>${rank}위</b> <span>/ ${totalN}명 중</span></div>
        ${extra ? `<div class="mrc-record">${escapeHtml(extra)}</div>` : ""}
      </div>`;
    }

    if (key === "chosung") {
      const totalPts = Number((state.me && state.me.chosungPoints) || 0);
      const rank = (state.me && state.me.chosungRank) || "-";
      const totalN = state.playerCount || 0;
      const myRow = state.my && state.my.standing;
      const gain = Number(((r.pointsAwarded || {})[clientId]) || (state.my && state.my.points) || 0);
      const extra = myRow ? myRow.extra : "";
      let kicker, cls = "";
      if (myRow && myRow.correct === true) { kicker = `🎉 정답! +${gain} P 획득!`; cls = "first"; }
      else if (myRow && myRow.correct === false) { kicker = "❌ 오답 · +0 P — 다음 문제에서 만회해요!"; }
      else { kicker = "⌛ 미제출 · +0 P — 다음 문제에서 만회해요!"; }
      return `<div class="my-rank-card ox-points-card ${cls}" id="audMyRank">
        <div class="mrc-kicker">${kicker}</div>
        <div class="mrc-rank">🏆 내 초성 포인트: <b>${totalPts} P</b> · ${r.setComplete ? "최종 " : ""}<b>${rank}위</b> <span>/ ${totalN}명 중</span></div>
        ${extra ? `<div class="mrc-record">${escapeHtml(extra)}</div>` : ""}
      </div>`;
    }

    if (key === "minority") {
      const mine = state.my || {};
      const ch = local.mnChoice || mine.choice;
      const res = mine.result || "none";
      const gained = Number(mine.points || 0);
      const totalPts = Number((state.me && state.me.minorityPoints) || 0);
      const rank = (state.me && state.me.minorityRank) || "-";
      const totalN = state.playerCount || 0;
      const myRow = mine.standing;
      const extra = myRow ? myRow.extra : "";
      let kicker, cls = "";
      if (res === "minority") { kicker = `🎉 소수파 ${ch || ""} 선택! +${gained} P 획득!`; cls = "first"; }
      else if (res === "tie") { kicker = `🤝 동점! 양쪽 모두 소수 — +${gained} P!`; cls = "top"; }
      else if (res === "same") { kicker = `😅 전원 같은 선택 (${ch || ""}) · +0 P`; }
      else if (res === "majority") { kicker = `❌ 다수파 ${ch || ""} 선택 · +0 P — 다음엔 소수를 노려요!`; }
      else { kicker = "⌛ 미선택 · +0 P — 다음 문제에서 눈치를 발휘해요!"; }
      return `<div class="my-rank-card ox-points-card ${cls}" id="audMyRank">
        <div class="mrc-kicker">${kicker}</div>
        <div class="mrc-rank">🏆 내 소수결 포인트: <b>${totalPts} P</b> · ${r.setComplete ? "최종 " : ""}<b>${rank}위</b> <span>/ ${totalN}명 중</span></div>
        ${extra ? `<div class="mrc-record">${escapeHtml(extra)}</div>` : ""}
      </div>`;
    }

    const row = state.my && state.my.standing;
    const total = r.standingTotal || 0;
    if (!row) {
      return `<div class="my-rank-card" id="audMyRank">
        <div class="mrc-kicker">🏅 내 등수</div>
        <div class="mrc-rank"><span>이번 라운드 순위 정보가 없어요</span></div>
      </div>`;
    }
    const rank = row.rank;
    const extra = row.extra || winnerExtraAud(row, key, r);
    const isWinner = winners.some(function (w) { return w.clientId === clientId; });
    let kicker;
    if (r.winningTeam) {
      kicker = rank === 1 ? "🥇 내가 1등!" : (rank === 2 ? "🥈 내가 2등!" : (rank === 3 ? "🥉 내가 3등!" : "🏅 내 등수"));
    } else if (rank === 1) {
      kicker = "🥇 내가 1등!";
    } else if (rank === 2) {
      kicker = "🥈 내가 2등!";
    } else if (rank === 3) {
      kicker = "🥉 내가 3등!";
    } else if (isWinner) {
      kicker = `🎉 내가 ${rank}등! (1~5등)`;
    } else {
      kicker = "🎯 이번 라운드 내 기록";
    }
    let teamLine = "";
    if (r.winningTeam && me && me.team) {
      const won = me.team === r.winningTeam;
      teamLine = `<div class="mrc-team">${won ? "🏆" : "💪"} ${teamName(me.team)} ${won ? "우승!" : "아쉽게 2위"} · 우승 팀 ${teamName(r.winningTeam)}</div>`;
    }
    const cls = (isWinner && !r.winningTeam) || rank === 1 ? "first" : (rank <= 3 ? "top" : "");
    return `<div class="my-rank-card ${cls}" id="audMyRank">
      <div class="mrc-kicker">${kicker}</div>
      <div class="mrc-rank">🏅 내 등수: <b>${rank}등</b> <span>/ ${total}명 중</span></div>
      ${extra ? `<div class="mrc-record">${escapeHtml(extra)}</div>` : ""}
      ${teamLine}
    </div>`;
  }

  // ------------------------------------------------------------------ bind playing events
  function bindPlayingEvents(key) {
    const card = els.controller;
    if (key === "clicker") {
      const arena = document.getElementById("tapArena");
      const btn = document.getElementById("btnAudClick");
      if (!arena || !btn) return;
      const r = state.round || {};
      const diff = (r.clickerDifficulty === "하" || r.clickerDifficulty === "상") ? r.clickerDifficulty : "중";
      local.tapDiff = diff;
      local.tapAccepted = 0;
      local.tapTapTimes = [];
      local.tapFreezeUntil = 0;
      local.tapPointerId = null;
      local.tapPending = 0;
      local.tapPenaltyEpoch = 0;
      const bombs = diff === "상" ? Array.prototype.slice.call(arena.querySelectorAll(".tap-bomb")) : [];
      const JUMP_EVERY = diff === "상" ? 3 : 4;
      const FREEZE_MS = 900;
      const PENALTY = 2;

      function recentRate() {
        const nowMs = Date.now();
        local.tapTapTimes = (local.tapTapTimes || []).filter(function (t) { return nowMs - t <= 1500; });
        return local.tapTapTimes.length / 1.5;
      }
      function frozen() { return Date.now() < (local.tapFreezeUntil || 0); }
      function updateSpeedLabel() {
        const el = document.getElementById("audTapSpeed");
        if (!el) return;
        if (frozen()) {
          el.classList.add("freeze");
          el.textContent = `💥 폭탄! ${Math.max(0, (local.tapFreezeUntil - Date.now()) / 1000).toFixed(1)}초 정지`;
        } else {
          el.classList.remove("freeze");
          const rate = recentRate();
          el.textContent = rate > 0 ? `⚡ ${rate.toFixed(1)}회/초` : "";
        }
      }
      function placeTarget(initial) {
        const W = arena.clientWidth, H = arena.clientHeight;
        if (W < 20 || H < 20) return;
        if (diff === "하") {
          btn.style.left = ""; btn.style.top = ""; btn.style.width = ""; btn.style.height = "";
          return;
        }
        const rate = recentRate();
        let size;
        if (diff === "상") {
          const base = Math.max(78, Math.min(124, Math.min(W, H) * 0.30));
          size = Math.round(base * (1 - Math.min(0.22, rate * 0.016)));
        } else {
          const base = Math.max(116, Math.min(186, Math.min(W, H) * 0.44));
          size = Math.round(base * (1 - Math.min(0.22, rate * 0.014)));
        }
        size = Math.max(64, Math.min(size, W - 12, H - 12));
        const maxX = Math.max(0, W - size), maxY = Math.max(0, H - size);
        let x = Math.round(maxX / 2), y = Math.round(maxY / 2);
        if (!initial) {
          const curX = parseFloat(btn.style.left) || 0, curY = parseFloat(btn.style.top) || 0;
          const curS = parseFloat(btn.style.width) || size;
          const cx = curX + curS / 2, cy = curY + curS / 2;
          const minDist = Math.hypot(W, H) * 0.28;
          for (let i = 0; i < 12; i++) {
            const tx = Math.round(Math.random() * maxX), ty = Math.round(Math.random() * maxY);
            x = tx; y = ty;
            if (Math.hypot(tx + size / 2 - cx, ty + size / 2 - cy) >= minDist) break;
          }
        }
        btn.style.width = size + "px";
        btn.style.height = size + "px";
        btn.style.left = x + "px";
        btn.style.top = y + "px";
        if (!initial) {
          btn.classList.remove("jump"); void btn.offsetWidth; btn.classList.add("jump");
        }
        bombs.forEach(function (b, i) {
          const bs = Math.max(52, Math.min(68, Math.round(size * 0.46)));
          b.style.width = bs + "px"; b.style.height = bs + "px";
          const bMaxX = Math.max(0, W - bs), bMaxY = Math.max(0, H - bs);
          let bx = 0, by = 0;
          for (let k = 0; k < 24; k++) {
            bx = Math.round(Math.random() * bMaxX); by = Math.round(Math.random() * bMaxY);
            const dTarget = Math.hypot(bx + bs / 2 - (x + size / 2), by + bs / 2 - (y + size / 2));
            const other = bombs[i === 0 ? 1 : 0];
            const ox = other ? (parseFloat(other.style.left) || 0) : null;
            const oy = other ? (parseFloat(other.style.top) || 0) : null;
            const dOther = ox == null ? 9999 : Math.hypot(bx - ox, by - oy);
            if (dTarget > (size + bs) * 0.62 && dOther > bs * 1.15) break;
          }
          b.style.left = bx + "px"; b.style.top = by + "px";
        });
      }
      function registerTap() {
        local.tapTapTimes.push(Date.now());
        local.tapAccepted += 1;
        local.tapPending = (local.tapPending || 0) + 1;
        const epoch = local.tapPenaltyEpoch || 0;
        local.clickCount += 1;
        setText("audClickCount", local.clickCount);
        rt.rpc("game:action", { action: { type: "click" } }).then(function (res) {
          local.tapPending = Math.max(0, (local.tapPending || 0) - 1);
          if (!res || !res.ok || res.count == null) return;
          if ((local.tapPenaltyEpoch || 0) !== epoch) return; // 그 사이 폭탄 페널티가 있으면 페널티 ack가 최종값을 맞춘다
          local.clickCount = Math.max(local.clickCount, res.count + (local.tapPending || 0));
          setText("audClickCount", local.clickCount);
        }).catch(function () {
          local.tapPending = Math.max(0, (local.tapPending || 0) - 1);
        });
        if (diff !== "하" && local.tapAccepted % JUMP_EVERY === 0) placeTarget(false);
        updateSpeedLabel();
      }
      function claimPointer(ev) {
        // 한 번에 한 손가락(주 포인터)만 인정 — 멀티터치 보조 손가락·오른쪽/휠 클릭 무시
        if (ev.isPrimary === false) return false;
        if (ev.pointerType === "mouse" && ev.button !== 0) return false;
        ev.preventDefault();
        if (local.tapPointerId != null) return false;
        local.tapPointerId = ev.pointerId;
        return true;
      }
      btn.addEventListener("pointerdown", function (ev) {
        if (!claimPointer(ev)) return;
        if (!isPlaying("clicker")) return;
        if (frozen()) { updateSpeedLabel(); return; }
        registerTap();
      });
      btn.addEventListener("keydown", function (ev) {
        if ((ev.key === "Enter" || ev.key === " ") && !ev.repeat) {
          ev.preventDefault();
          if (!isPlaying("clicker") || frozen()) return;
          registerTap();
        }
      });
      bombs.forEach(function (b) {
        b.addEventListener("pointerdown", function (ev) {
          if (!claimPointer(ev)) return;
          if (!isPlaying("clicker") || frozen()) return;
          local.tapFreezeUntil = Date.now() + FREEZE_MS;
          local.tapPenaltyEpoch = (local.tapPenaltyEpoch || 0) + 1;
          const epoch = local.tapPenaltyEpoch;
          local.tapPending = 0;
          local.clickCount = Math.max(0, (local.clickCount || 0) - PENALTY);
          setText("audClickCount", local.clickCount);
          rt.rpc("game:action", { action: { type: "penalty", amount: PENALTY } }).then(function (res) {
            if (res && res.ok && res.count != null && (local.tapPenaltyEpoch || 0) === epoch) {
              local.clickCount = res.count;
              setText("audClickCount", local.clickCount);
            }
          }).catch(function () {});
          arena.classList.add("frozen");
          b.classList.remove("hit"); void b.offsetWidth; b.classList.add("hit");
          placeTarget(false);
          updateSpeedLabel();
        });
      });
      placeTarget(true);
      updateSpeedLabel();
      return;
    }

    if (key === "ox") {
      const o = document.getElementById("btnOxO"), x = document.getElementById("btnOxX");
      [o, x].forEach(function (b) {
        if (b) b.addEventListener("click", function () { submitOx(b.dataset.choice); });
      });
      return;
    }

    if (key === "chosung") {
      const form = document.getElementById("audChosungForm");
      if (form) form.addEventListener("submit", function (ev) {
        ev.preventDefault();
        submitChosung(document.getElementById("audChosungInput").value);
      });
      return;
    }

    if (key === "balloon") {
      const btn = document.getElementById("btnAudPump");
      if (btn) {
        btn.addEventListener("pointerdown", function (ev) {
          ev.preventDefault();
          if (!isPlaying("balloon") || (state.round && state.round.popped)) return;
          btn.classList.add("pressed");
          rt.notify("game:action", { action: { type: "pump" } });
        });
        ["pointerup", "pointercancel", "pointerleave"].forEach(function (evName) {
          btn.addEventListener(evName, function () { btn.classList.remove("pressed"); });
        });
      }
      return;
    }

    if (key === "reaction") {
      const btn = document.getElementById("btnAudStop");
      if (btn) btn.addEventListener("click", function () {
        if (!isPlaying("reaction") || local.reactionStopped || btn.disabled) return;
        btn.disabled = true;
        rt.rpc("game:action", { action: { type: "stop" } }).then(function (res) {
          if (!res.ok) {
            toast(res.message || "아직 누를 수 없어요!", "warn");
            updateReactionTick();
            return;
          }
          local.reactionStopped = true;
          updateReactionTick();
          toast("기록 완료! 🎯", "ok", 1400);
        }).catch(function (e) { toast(e.message, "err"); });
      });
      return;
    }

    if (key === "stroop") {
      const grid = document.getElementById("audStroopGrid");
      if (grid) grid.addEventListener("click", function (ev) {
        const b = ev.target.closest("button[data-color]");
        if (!b || local.stroopLocked || local.stroopFinished) return;
        submitStroop(b.dataset.color);
      });
      return;
    }

    if (key === "dog") {
      const micBtn = document.getElementById("btnMicToggle");
      if (micBtn) micBtn.addEventListener("click", function () { toggleMic("dog"); });
      const pump = document.getElementById("btnDogPump");
      if (pump) {
        pump.addEventListener("pointerdown", function (ev) {
          ev.preventDefault();
          if (!isPlaying("dog")) return;
          pump.classList.add("pressed");
          local.dogLevel = Math.min(100, (local.dogLevel || 0) + 9);
          setText("audDogLevel", Math.round(local.dogLevel));
          rt.notify("game:action", { action: { type: "pump" } });
        });
        ["pointerup", "pointercancel", "pointerleave"].forEach(function (evName) {
          pump.addEventListener(evName, function () { pump.classList.remove("pressed"); });
        });
      }
      updateMicUi();
      return;
    }

    if (key === "kart") {
      const left = document.getElementById("audKartLeft"), right = document.getElementById("audKartRight"), boost = document.getElementById("audKartBoost");
      if (left) left.addEventListener("pointerdown", function (ev) { ev.preventDefault(); sendKartMove(-1); });
      if (right) right.addEventListener("pointerdown", function (ev) { ev.preventDefault(); sendKartMove(1); });
      if (boost) boost.addEventListener("pointerdown", function (ev) { ev.preventDefault(); sendKartBoost(boost); });
      return;
    }

    if (key === "snowball") {
      const btn = document.getElementById("btnAudThrow");
      if (btn) btn.addEventListener("pointerdown", function (ev) {
        ev.preventDefault();
        if (!isPlaying("snowball") || local.snowBusy || local.snowCharging) return;
        const r = state.round;
        if (((state.my && state.my.throws) || 0) >= r.maxThrows) return;
        local.snowCharging = true;
        local.snowChargeStart = serverNow();
        btn.classList.add("pressed");
        btn.textContent = "❄️ 충전 중… 손을 떼면 발사!";
      });
      return;
    }

    if (key === "bowling") {
      const lane = document.getElementById("audBowlLane");
      if (lane) {
        lane.addEventListener("pointerdown", function (ev) { bowlDown(ev, lane); });
        lane.addEventListener("pointermove", function (ev) { bowlMove(ev, lane); });
        lane.addEventListener("pointerup", function (ev) { bowlUp(ev, lane); });
        lane.addEventListener("pointercancel", function (ev) { bowlCancel(ev, lane); });
      }
      return;
    }

    if (key === "minority") {
      [document.getElementById("btnMnA"), document.getElementById("btnMnB")].forEach(function (b) {
        if (!b) return;
        b.addEventListener("click", function () { submitMinority(b.dataset.choice); });
      });
      return;
    }
    if (key === "shake") {
      const btn = document.getElementById("btnShakeTap");
      if (btn) btn.addEventListener("pointerdown", function (ev) { ev.preventDefault(); registerShake("tap"); });
      updateShakeUi();
      updateShakeCueUi();
      return;
    }
    if (key === "decibel") {
      const micBtn = document.getElementById("btnMicToggle");
      if (micBtn) micBtn.addEventListener("click", function () { toggleMic("decibel"); });
      const guideBtn = document.getElementById("btnMicGuideToggle");
      if (guideBtn) guideBtn.addEventListener("click", function () {
        local.micGuideOpen = !local.micGuideOpen;
        syncMicGuide();
      });
      const tap = document.getElementById("btnDbTap");
      if (tap) {
        tap.addEventListener("pointerdown", function (ev) {
          ev.preventDefault();
          if (!isPlaying("decibel")) return;
          tap.classList.add("pressed");
          rt.notify("game:action", { action: { type: "tap" } });
        });
        ["pointerup", "pointercancel", "pointerleave"].forEach(function (evName) {
          tap.addEventListener(evName, function () { tap.classList.remove("pressed"); });
        });
      }
      updateMicUi();
      return;
    }
  }

  // ------------------------------------------------------------------ per-game actions
  function submitOx(choice) {
    if (!isPlaying("ox") || local.oxChoice) return;
    const ans = state.my || {};
    if (ans.choice) return;
    local.oxChoice = choice;
    updateOxDynamic();
    rt.rpc("game:action", { action: { type: "choice", choice: choice } }).then(function (res) {
      if (!res.ok) {
        local.oxChoice = null;
        updateOxDynamic();
        toast(res.message || "선택하지 못했어요.", "err");
      } else {
        local.oxChoice = res.choice;
        updateOxDynamic();
      }
    }).catch(function (e) { local.oxChoice = null; updateOxDynamic(); toast(e.message, "err"); });
  }

  function updateOxDynamic() {
    if (!state || !state.round || state.activeGame !== "ox") return;
    const r = state.round;
    const mine = state.my || {};
    const selected = local.oxChoice || mine.choice || null;
    const oBtn = document.getElementById("btnOxO"), xBtn = document.getElementById("btnOxX");
    if (!oBtn || !xBtn) return;
    const locked = !!selected || !!r.revealed;
    [oBtn, xBtn].forEach(function (b) {
      const ch = b.dataset.choice;
      b.classList.toggle("selected", selected === ch);
      b.classList.toggle("dim", locked && selected && selected !== ch);
      b.disabled = locked;
    });
    setText("oxCountO", ((r.counts && r.counts.O) || 0) + "명");
    setText("oxCountX", ((r.counts && r.counts.X) || 0) + "명");
    const msg = document.getElementById("audOxMsg");
    if (msg) {
      if (r.revealed) {
        const orderTxt = mine.order ? ` · ${mine.order}번째 정답 · ${(Number(mine.responseMs || 0) / 1000).toFixed(1)}초` : "";
        msg.textContent = `정답은 ${r.answer}!${orderTxt}`;
        msg.style.color = "var(--green)";
      }
      else if (selected) { msg.textContent = `${selected} 선택 완료! 정답 공개를 기다려 주세요`; msg.style.color = "var(--yellow)"; }
      else { msg.textContent = "빠르게 O 또는 X를 선택하세요!"; msg.style.color = ""; }
    }
    setText("audOxMyPoints", Number((state.me && state.me.oxPoints) || 0));
    setText("audOxMyRank", (state.me && state.me.oxRank) || "-");
    const exBox = document.getElementById("audOxExplain");
    if (exBox) {
      if (r.revealed && r.explain) {
        exBox.classList.remove("hidden");
        exBox.innerHTML = `<span class="oeb-tag">💡 해설</span><span class="oeb-text">${escapeHtml(r.explain)}</span>`;
      } else {
        exBox.classList.add("hidden");
        exBox.innerHTML = "";
      }
    }
  }

  function submitChosung(raw) {
    if (!isPlaying("chosung") || local.chosungBusy || local.chosungResult) return;
    const text = String(raw || "").trim();
    if (!text) { toast("정답을 입력해 주세요.", "warn"); return; }
    local.chosungBusy = true;
    const input = document.getElementById("audChosungInput"), btn = document.getElementById("audChosungSubmit");
    if (input) input.disabled = true; if (btn) { btn.disabled = true; btn.textContent = "제출 중…"; }
    rt.rpc("game:action", { action: { type: "submit", text: text } }).then(function (res) {
      local.chosungBusy = false;
      if (!res.ok) {
        local.chosungResult = { submitted: true, correct: null, message: res.message || "제출할 수 없어요." };
      } else {
        local.chosungResult = { submitted: true, correct: !!res.correct, message: res.message || (res.correct ? "정답! 🎉" : "땡!") };
      }
      updateChosungDynamic();
      if (res.ok) toast(local.chosungResult.message, local.chosungResult.correct ? "ok" : "warn", 2200);
    }).catch(function (e) {
      local.chosungBusy = false;
      if (input) input.disabled = false; if (btn) { btn.disabled = false; btn.textContent = "제출"; }
      toast(e.message, "err");
    });
  }

  function updateChosungDynamic() {
    if (!state || !state.round || state.activeGame !== "chosung") return;
    const r = state.round;
    setText("audChosungCounts", `제출 ${r.submittedCount || 0}명 · 정답 ${r.correctCount || 0}명`);
    setText("audChosungMyPoints", String(Number((state.me && state.me.chosungPoints) || 0)));
    setText("audChosungMyRank", String((state.me && state.me.chosungRank) || "-"));
    const res = local.chosungResult;
    const input = document.getElementById("audChosungInput"), btn = document.getElementById("audChosungSubmit"), msg = document.getElementById("audChosungMsg");
    if (res) {
      if (input) input.disabled = true;
      if (btn) { btn.disabled = true; btn.textContent = "제출 완료"; }
      if (msg) {
        msg.textContent = res.message || "제출 완료!";
        msg.style.color = res.correct ? "var(--green)" : (res.correct === false ? "#ff9aa0" : "var(--yellow)");
      }
    }
  }

  // ------------------------------------------------------------------ audience lucky lotto chamber (big canvas + pop-out motion)
  let audLottoRaf = 0;
  function stopAudLottoDrum() {
    if (audLottoRaf) { cancelAnimationFrame(audLottoRaf); audLottoRaf = 0; }
  }

  function mountAudLottoDrum() {
    const canvas = document.getElementById("audLottoCanvas");
    if (!canvas) return;
    stopAudLottoDrum();
    const ctx = canvas.getContext("2d");
    const W = canvas.width, H = canvas.height;
    const CX = W * 0.5, CY = H * 0.43, R = W * 0.355;
    const CH_X = CX + R * 0.33, CH_W = R * 0.25, CH_TOP = CY + R * 0.50, CH_BOT = H * 0.925;
    const NAME_FONT = "'Pretendard', 'Pretendard Variable', 'Apple SD Gothic Neo', 'Noto Sans KR', 'Malgun Gothic', sans-serif";
    const EJECT_MS = 1000;
    function clampV(v, a, b) { return Math.max(a, Math.min(b, v)); }
    function lerp(a, b, t) { return a + (b - a) * t; }
    function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }
    function easeOutBack(t) { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); }
    function setFont(px) { ctx.font = "900 " + px.toFixed(1) + "px " + NAME_FONT; }

    function fitName(name, rad) {
      const chars = Array.from(String(name == null ? "" : name).trim() || "★");
      const text = chars.join("");
      const maxW = rad * 1.46;
      let fs = rad * 0.78;
      setFont(fs);
      if (ctx.measureText(text).width <= maxW) return { fs: fs, lines: [text] };
      fs = rad * 0.62;
      setFont(fs);
      while (fs > rad * 0.4 && ctx.measureText(text).width > maxW) { fs -= rad * 0.03; setFont(fs); }
      if (ctx.measureText(text).width <= maxW) return { fs: fs, lines: [text] };
      const mid = Math.ceil(chars.length / 2);
      const lines = [chars.slice(0, mid).join(""), chars.slice(mid).join("")];
      const lineMaxW = rad * 1.34;
      fs = rad * 0.56;
      setFont(fs);
      function widest() { return Math.max(ctx.measureText(lines[0]).width, ctx.measureText(lines[1] || "").width); }
      while (fs > rad * 0.18 && widest() > lineMaxW) { fs -= rad * 0.025; setFont(fs); }
      return { fs: fs, lines: lines.filter(function (s) { return s.length; }) };
    }

    let balls = [], fits = [], builtLen = -1, ballRad = 0, maxD = 0;

    function rebuild() {
      const r = (state && state.round) || {};
      const winners = r.winners || [];
      const revealedNums = new Set(winners.map(function (w) { return Number(w.drawNumber); }));
      let pool = (r.candidates || []).slice();
      if (pool.length > 14) {
        const step = pool.length / 14, sample = [];
        for (let i = 0; i < 14; i++) sample.push(pool[Math.floor(i * step)]);
        pool = sample;
      }
      let list = pool.filter(function (c) { return !revealedNums.has(Number(c.drawNumber)); });
      if (list.length < 4) list = pool.slice();
      if (!list.length) { for (let i = 1; i <= 10; i++) list.push({ drawNumber: i, decoy: true }); }
      let extra = 1;
      const used = new Set(list.map(function (b) { return Number(b.drawNumber); }));
      while (list.length < 11 && extra < 90) {
        if (!used.has(extra)) { list.push({ drawNumber: extra, decoy: true }); used.add(extra); }
        extra += 1;
      }
      balls = list;
      const n = balls.length;
      ballRad = clampV(R * (0.225 - n * 0.0045), R * 0.14, R * 0.2);
      maxD = Math.max(12, R - ballRad - 8);
      fits = balls.map(function (b) { return b.decoy ? fitName("★", ballRad) : fitName(b.name, ballRad); });
      builtLen = winners.length;
    }

    function drawBall(x, y, rad, num, fit, glow) {
      const c = Q.lottoColor(num);
      ctx.save();
      if (glow) {
        const gl = ctx.createRadialGradient(x, y, rad * 0.55, x, y, rad * 1.6);
        gl.addColorStop(0, "rgba(255,225,125,0.65)");
        gl.addColorStop(0.55, "rgba(255,200,80,0.28)");
        gl.addColorStop(1, "rgba(255,200,80,0)");
        ctx.beginPath(); ctx.arc(x, y, rad * 1.6, 0, Math.PI * 2);
        ctx.fillStyle = gl; ctx.fill();
      }
      ctx.beginPath(); ctx.arc(x, y + rad * 0.2, rad * 0.96, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(0,0,0,0.30)"; ctx.fill();
      const g = ctx.createRadialGradient(x - rad * 0.36, y - rad * 0.42, rad * 0.06, x, y, rad * 1.02);
      g.addColorStop(0, "rgba(255,255,255,0.98)");
      g.addColorStop(0.2, c.ring);
      g.addColorStop(0.5, c.bg);
      g.addColorStop(0.86, c.bg);
      g.addColorStop(1, "rgba(0,0,0,0.52)");
      ctx.beginPath(); ctx.arc(x, y, rad, 0, Math.PI * 2);
      ctx.fillStyle = g; ctx.fill();
      ctx.lineWidth = Math.max(3, rad * 0.12);
      ctx.strokeStyle = glow ? "rgba(255,240,170,0.98)" : "rgba(255,255,255,0.86)";
      ctx.stroke();
      ctx.beginPath(); ctx.arc(x, y, rad * 0.82, 0, Math.PI * 2);
      ctx.lineWidth = Math.max(1.5, rad * 0.035); ctx.strokeStyle = "rgba(255,255,255,0.20)"; ctx.stroke();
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
      ctx.beginPath(); ctx.ellipse(x - rad * 0.33, y - rad * 0.45, rad * 0.26, rad * 0.14, -0.5, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(255,255,255,0.55)"; ctx.fill();
      ctx.restore();
    }

    function drawChute(t, active) {
      const x0 = CH_X - CH_W / 2;
      ctx.save();
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(x0, CH_TOP, CH_W, CH_BOT - CH_TOP, CH_W * 0.42);
      else ctx.rect(x0, CH_TOP, CH_W, CH_BOT - CH_TOP);
      const tube = ctx.createLinearGradient(x0, 0, x0 + CH_W, 0);
      tube.addColorStop(0, "rgba(10,16,40,0.94)");
      tube.addColorStop(0.5, "rgba(36,48,96,0.94)");
      tube.addColorStop(1, "rgba(10,16,40,0.94)");
      ctx.fillStyle = tube; ctx.fill();
      ctx.lineWidth = active ? 7 : 5;
      ctx.strokeStyle = active ? "rgba(255,236,150,0.98)" : "rgba(255,216,77,0.8)";
      ctx.stroke();
      ctx.save(); ctx.clip();
      for (let k = 0; k < 4; k++) {
        const span = CH_BOT - CH_TOP + 70;
        const yy = CH_TOP - 40 + ((t * 360 + k * (span / 4)) % span);
        const lg = ctx.createLinearGradient(0, yy, 0, yy + 36);
        lg.addColorStop(0, "rgba(255,236,150,0)");
        lg.addColorStop(0.5, "rgba(255,236,150," + (active ? 0.72 : 0.42) + ")");
        lg.addColorStop(1, "rgba(255,236,150,0)");
        ctx.fillStyle = lg; ctx.fillRect(x0 + CH_W * 0.2, yy, CH_W * 0.6, 36);
      }
      ctx.restore();
      // mouth portal ring
      ctx.beginPath(); ctx.ellipse(CH_X, CH_BOT - 2, CH_W * 0.62, 14, 0, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(8,12,30,0.95)"; ctx.fill();
      ctx.lineWidth = 5; ctx.strokeStyle = active ? "rgba(255,240,160,1)" : "rgba(255,216,77,0.85)"; ctx.stroke();
      ctx.restore();
    }

    function drawEject(eject) {
      const u = eject.u, w = eject.w;
      const P0 = { x: CX + R * 0.16, y: CY + R * 0.36 };
      const P1 = { x: CH_X, y: CH_TOP + 24 };
      const P2 = { x: CH_X, y: CH_BOT - 88 };
      const P3 = { x: CH_X + 2, y: CH_BOT - 34 };
      const mouthY = CH_BOT - 26;
      let x, y, scale, alpha = 1;
      if (u < 0.24) {
        const p = easeOutCubic(u / 0.24);
        x = lerp(P0.x, P1.x, p); y = lerp(P0.y, P1.y, p);
        scale = 0.8 + 0.12 * p;
      } else if (u < 0.56) {
        const p = (u - 0.24) / 0.32;
        x = lerp(P1.x, P2.x, p); y = lerp(P1.y, P2.y, p);
        scale = 0.92 + 0.12 * p;
      } else if (u < 0.82) {
        const p = (u - 0.56) / 0.26;
        const e = easeOutBack(p);
        x = lerp(P2.x, P3.x, e); y = lerp(P2.y, P3.y, e);
        scale = 1.04 + 0.3 * Math.sin(Math.PI * Math.min(1, p * 1.15));
      } else {
        const p = (u - 0.82) / 0.18;
        x = P3.x; y = P3.y - Math.sin(p * Math.PI) * 14;
        scale = 1.26 - 0.1 * p;
        alpha = 1 - p * 0.55;
      }
      if (u > 0.54) {
        const bp = Math.min(1, (u - 0.54) / 0.36);
        ctx.save();
        for (let k = 0; k < 2; k++) {
          const rr = ballRad * (0.72 + bp * (1.25 + k * 0.5));
          ctx.beginPath(); ctx.arc(CH_X, mouthY, rr, 0, Math.PI * 2);
          ctx.lineWidth = 9 - k * 3;
          ctx.strokeStyle = "rgba(255,228,125," + Math.max(0, (0.82 - bp * 0.78 - k * 0.16)) + ")";
          ctx.stroke();
        }
        for (let k = 0; k < 12; k++) {
          const a = (k / 12) * Math.PI * 2 + 0.4;
          const dist = ballRad * (0.55 + bp * 1.5);
          const sx = CH_X + Math.cos(a) * dist;
          const sy = mouthY + Math.sin(a) * dist * 0.8;
          ctx.beginPath(); ctx.arc(sx, sy, Math.max(2, 8 * (1 - bp)), 0, Math.PI * 2);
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
      const st = state;
      const r = st && st.round;
      if (!st || st.activeGame !== "lucky" || st.phase !== "playing" || !r) { audLottoRaf = 0; return; }
      const still = document.getElementById("audLottoCanvas");
      if (!still) { audLottoRaf = 0; return; }
      const winners = r.winners || [];
      if (builtLen !== winners.length) rebuild();
      const nowS = serverNow();
      const t = (nowS - (r.startedAt || nowS)) / 1000;
      let eject = null;
      const times = r.revealTimes || [];
      if (winners.length && times.length) {
        const idx = winners.length - 1;
        const at = (r.startedAt || 0) + Number(times[idx] || 0);
        const el = nowS - at;
        if (el >= -40 && el <= EJECT_MS) eject = { w: winners[idx], u: clampV(el / EJECT_MS, 0, 1) };
      }
      still.dataset.ejecting = eject ? "1" : "0";
      ctx.clearRect(0, 0, W, H);

      // chamber back + chrome ring + glass
      ctx.save();
      ctx.beginPath(); ctx.arc(CX, CY, R + 22, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(6,10,28,0.92)"; ctx.fill();
      const ringG = ctx.createLinearGradient(CX - R, CY - R, CX + R, CY + R);
      ringG.addColorStop(0, "#fff4bd"); ringG.addColorStop(0.3, "#ffd84d");
      ringG.addColorStop(0.55, "#ff7a4f"); ringG.addColorStop(0.8, "#c084fc"); ringG.addColorStop(1, "#39e5ff");
      ctx.beginPath(); ctx.arc(CX, CY, R + 10, 0, Math.PI * 2);
      ctx.lineWidth = 16; ctx.strokeStyle = ringG; ctx.stroke();
      ctx.beginPath(); ctx.arc(CX, CY, R, 0, Math.PI * 2);
      const glass = ctx.createRadialGradient(CX - R * 0.3, CY - R * 0.36, R * 0.08, CX, CY, R * 1.08);
      glass.addColorStop(0, "rgba(178,221,255,0.36)");
      glass.addColorStop(0.5, "rgba(45,66,150,0.36)");
      glass.addColorStop(1, "rgba(4,8,24,0.92)");
      ctx.fillStyle = glass; ctx.fill();
      ctx.lineWidth = 4; ctx.strokeStyle = "rgba(255,255,255,0.42)"; ctx.stroke();
      for (let k = 0; k < 4; k++) {
        const a = t * (0.85 + k * 0.18) + k * 1.7;
        ctx.beginPath(); ctx.arc(CX, CY, R * (0.34 + k * 0.14), a, a + 0.9);
        ctx.strokeStyle = "rgba(255,255,255," + (0.14 + k * 0.03) + ")";
        ctx.lineWidth = 8; ctx.lineCap = "round"; ctx.stroke();
      }
      ctx.restore();

      // swirling name balls
      for (let i = 0; i < balls.length; i++) {
        const b = balls[i];
        const dir = i % 2 === 0 ? 1 : -1;
        const speed = (1.05 + (i % 5) * 0.14) * dir;
        const ang = i * 2.399963 + t * speed;
        const ring = 0.34 + 0.58 * ((i * 0.61803398875) % 1);
        const wob = 0.92 + 0.08 * Math.sin(t * (1.0 + (i % 4) * 0.18) + i * 1.7);
        const rad = maxD * ring * wob;
        drawBall(CX + Math.cos(ang) * rad, CY + Math.sin(ang) * rad, ballRad, b.drawNumber, fits[i], false);
      }

      // golden exit chute + ejection pop-out animation
      drawChute(t, !!eject);
      if (eject) drawEject(eject);

      audLottoRaf = requestAnimationFrame(frame);
    }
    audLottoRaf = requestAnimationFrame(frame);
  }

  function updateLuckyDynamic() {
    if (!state || !state.round || state.activeGame !== "lucky") return;
    const r = state.round;
    const revealed = r.winners || [];
    const total = r.totalWinners || 1;
    const mineWin = revealed.find(function (w) { return w.clientId === clientId; });
    setText("audLottoTimer", `🎱 ${revealed.length}/${total}`);
    const susp = document.getElementById("audLottoSuspense");
    const celebrate = document.getElementById("audLottoCelebrate");
    const winnersBox = document.getElementById("audLottoWinners");
    if (susp) {
      susp.innerHTML = revealed.length >= total
        ? "당첨 공이 모두 나왔어요! 🎉"
        : `공이 섞이는 중… 두구두구! <span class="ls-dots">🎱</span>`;
    }
    if (celebrate) {
      const sig = mineWin ? ("win:" + mineWin.clientId + ":" + mineWin.drawNumber) : "";
      if (celebrate.dataset.sig !== sig) {
        celebrate.dataset.sig = sig;
        celebrate.classList.toggle("show", !!mineWin);
        celebrate.innerHTML = mineWin ? `<div class="lotto-celebrate">
          ${Q.lottoNameBallHtml(mineWin.drawNumber, mineWin.name, "xl", "136px")}
          <div class="lc-title">🎉 내 입장명이 뽑혔어요!</div>
          <div class="lc-sub">${escapeHtml(mineWin.name)}님 럭키 드로우 당첨! 🎉</div>
        </div>` : "";
      }
    }
    if (winnersBox) {
      const wHtml = revealed.map(function (w, i) {
        const isNew = i === revealed.length - 1;
        return `<div class="aud-lotto-winner ${isNew ? "just" : ""} ${w.clientId === clientId ? "me" : ""}">
          ${Q.lottoNameBallHtml(w.drawNumber, w.name, "", "42px")}
          <span class="alw-name">${escapeHtml(w.name)}${w.clientId === clientId ? " (나)" : ""}</span>
        </div>`;
      }).join("");
      if (winnersBox._lastHtml !== wHtml) { winnersBox._lastHtml = wHtml; winnersBox.innerHTML = wHtml; }
    }
  }

  function updateBalloonDynamic() {
    if (!state || !state.round || state.activeGame !== "balloon") return;
    const r = state.round;
    const teamMode = r.teamMode;
    let val = 0, label = "함께 풍선 압력", other = "";
    if (teamMode && me) {
      const myTeam = me.team;
      val = (r.pressure && r.pressure[myTeam]) || 0;
      const otherTeam = myTeam === "A" ? "B" : "A";
      label = `${teamName(myTeam)} 풍선 압력`;
      other = `상대 ${teamName(otherTeam)} ${Math.round((r.pressure && r.pressure[otherTeam]) || 0)}%`;
    } else {
      val = (r.pressure && r.pressure.ALL) || 0;
    }
    val = Math.round(val);
    setText("audBalloonLabel", label);
    setText("audBalloonPct", val + "%");
    setText("audBalloonOther", other);
    const fill = document.getElementById("audBalloonFill");
    if (fill) fill.style.width = val + "%";
    const btn = document.getElementById("btnAudPump"), hint = document.getElementById("audBalloonHint");
    if (btn) {
      btn.disabled = !!r.popped || state.phase !== "playing";
      btn.textContent = r.popped ? "💥 팡!" : "🎈 펌프질!";
    }
    if (hint) {
      const myPumps = (state.my && state.my.pumps) || 0;
      hint.textContent = r.popped ? `💥 팡! 풍선이 터졌어요! 내 펌프질 ${myPumps}회`
        : `내 펌프질 ${myPumps}회 · ${r.duration}초 안에 100%를 노려요!`;
    }
  }

  function updateReactionTick() {
    if (!state || !state.round || state.activeGame !== "reaction" || state.phase !== "playing") return;
    const r = state.round;
    const now = serverNow();
    const btn = document.getElementById("btnAudStop"), viewTimer = document.getElementById("audReactionViewTimer"),
      hint = document.getElementById("audReactionHint"), status = document.getElementById("audReactionStatus");
    const stopped = local.reactionStopped || !!(state.my && state.my.stopped);
    const beforeHide = now < r.hideAt;
    const afterDeadline = now > r.deadlineAt;
    if (viewTimer) {
      viewTimer.style.display = beforeHide ? "" : "none";
      if (beforeHide) viewTimer.textContent = ((now - r.startedAt) / 1000).toFixed(2);
    }
    if (hint) {
      hint.textContent = beforeHide ? "타이머를 잘 보고 계세요! 3초 후 사라집니다" : (afterDeadline ? "시간이 지났어요!" : "🙈 타이머 숨김! 10.00초라고 생각될 때 STOP!");
    }
    if (btn) {
      btn.disabled = stopped || beforeHide || afterDeadline;
      btn.textContent = stopped ? "기록 완료!" : (beforeHide ? "잠시 후 STOP!" : (afterDeadline ? "시간 종료" : "STOP! 지금!"));
    }
    if (status) {
      const count = r.stoppedCount || 0;
      status.textContent = stopped ? `기록 완료! 함께 도전 중 ${count}명`
        : beforeHide ? `아직 타이머가 보여요 · 도전 ${count}명`
        : afterDeadline ? "제한 시간이 지났어요" : `지금이 10.00초라고 생각되면 눌러요! · 도전 ${count}명`;
    }
  }

  function handleChallenge(msg) {
    if (!msg || msg.game !== "stroop") return;
    local.stroopChallenge = msg;
    if (msg.finished) local.stroopFinished = true;
    applyStroopChallenge();
  }

  function applyStroopChallenge() {
    if (!state || state.activeGame !== "stroop" || state.phase !== "playing") return;
    const grid = document.getElementById("audStroopGrid"), word = document.getElementById("audStroopWord"), msg = document.getElementById("audStroopMsg");
    if (!grid || !word) return;
    const ch = local.stroopChallenge;
    if (!ch) {
      word.textContent = "문제 준비 중…"; word.style.color = "var(--muted)"; word.style.fontSize = "42px";
      if (msg) msg.textContent = "잠시만요…";
      grid.innerHTML = "";
      return;
    }
    if (ch.finished) {
      local.stroopFinished = true; local.stroopLocked = false;
      word.textContent = "🎉 완주!"; word.style.color = "var(--yellow)"; word.style.fontSize = "";
      if (msg) msg.textContent = `완주! 페널티 포함 기록 ${(Number(ch.finishMs || 0) / 1000).toFixed(2)}초`;
      grid.innerHTML = "";
      return;
    }
    local.stroopFinished = false;
    local.stroopLocked = false;
    word.textContent = ch.word;
    word.style.color = ch.colorHex;
    word.style.fontSize = "";
    if (msg) { msg.textContent = "글자 색과 같은 버튼을 누르세요!"; msg.style.color = ""; }
    const colors = ch.colors && ch.colors.length ? ch.colors : STROOP_FALLBACK;
    const cols = colors.length <= 4 ? 2 : (colors.length <= 6 ? 3 : 4);
    grid.style.gridTemplateColumns = "repeat(" + cols + ", 1fr)";
    grid.dataset.cols = String(cols);
    grid.innerHTML = colors.map(function (c) {
      return `<button type="button" class="stroop-color-btn" data-color="${c.id}" style="background:${c.hex}">${escapeHtml(c.label)}</button>`;
    }).join("");
  }

  function submitStroop(colorId) {
    if (!isPlaying("stroop") || !local.stroopChallenge || local.stroopChallenge.finished || local.stroopLocked) return;
    const ch = local.stroopChallenge;
    const idx = ch.index;
    local.stroopLocked = true;
    const grid = document.getElementById("audStroopGrid");
    if (grid) grid.querySelectorAll("button").forEach(function (b) { b.disabled = true; });
    const msg = document.getElementById("audStroopMsg");
    rt.rpc("game:action", { action: { type: "color", index: idx, colorId: colorId } }).then(function (res) {
      const current = local.stroopChallenge;
      const stillSame = current && current.index === idx && !current.finished;
      if (!res.ok) {
        if (stillSame) { local.stroopLocked = false; if (grid) grid.querySelectorAll("button").forEach(function (b) { b.disabled = false; }); }
        toast(res.message || "다시 시도해 주세요.", "warn", 1400);
        return;
      }
      if (!res.correct) {
        if (stillSame) {
          local.stroopLocked = false;
          if (grid) grid.querySelectorAll("button").forEach(function (b) { b.disabled = false; });
        }
        if (msg) { msg.textContent = "앗! 글자의 '색'을 다시 확인하세요!"; msg.style.color = "#ff9aa0"; }
        return;
      }
      if (res.finished) {
        local.stroopFinished = true;
        if (msg) msg.textContent = "완주했습니다! 🎉";
      }
    }).catch(function (e) {
      local.stroopLocked = false;
      const grid2 = document.getElementById("audStroopGrid");
      if (grid2) grid2.querySelectorAll("button").forEach(function (b) { b.disabled = false; });
      toast(e.message, "err");
    });
  }

  function updateStroopProgress() {
    if (!state || !state.round || state.activeGame !== "stroop") return;
    const my = state.my;
    if (my) {
      const pen = (Number(state.round.penaltyMs) || 1000) / 1000;
      setText("audStroopProg", `${my.progress}/${state.round.total}`);
      setText("audStroopPenalty", `오답 ${my.wrong} · 페널티 +${(my.wrong * pen).toFixed(1)}초`);
      if (my.finished && !local.stroopChallenge) {
        local.stroopFinished = true;
        const word = document.getElementById("audStroopWord");
        if (word) { word.textContent = "🎉 완주!"; word.style.color = "var(--yellow)"; }
      }
    }
  }

  function updateRaceDynamic() {
    if (!state || !state.round || state.activeGame !== "race") return;
    const r = state.round;
    const my = state.my;
    if (!my) return;
    const pct = Math.round((my.progress || 0) * 1000) / 10;
    setText("audRacePos", `${Math.floor(pct)}%`);
    const bar = document.getElementById("audRaceBar");
    if (bar) bar.style.width = clamp(pct, 0, 100) + "%";
    const info = document.getElementById("audRaceInfo");
    if (info) {
      const rank = my.rank || 1;
      info.textContent = `내 트랙 ${my.lane + 1}레인 · 현재 ${rank}위 · 응원해 주세요!`;
    }
  }

  function updateDogDynamic() {
    if (!state || !state.round || state.activeGame !== "dog") return;
    const lv = (state.my && state.my.level) || 0;
    local.dogLevel = Math.max(local.dogLevel || 0, lv);
    setText("audDogLevel", Math.round(local.dogLevel));
    updateMicUi();
  }

  function updateKartDynamic() {
    if (!state || !state.round || state.activeGame !== "kart") return;
    const ps = state.my;
    if (!ps) return;
    const prog = clamp(Math.round(ps.progress || 0), 0, 100);
    setText("audKartProgress", prog);
    const fill = document.getElementById("audKartFill");
    if (fill) fill.style.width = prog + "%";
    document.querySelectorAll("#audKartLanes .lm-cell").forEach(function (cell) {
      cell.classList.toggle("mine", Number(cell.dataset.lane) === ps.lane);
    });
    // Server-time cooldown -> local cooldown
    if (ps.boosterReadyAt) {
      const localUntil = ps.boosterReadyAt - serverOffset;
      if (localUntil > Date.now() - 500) local.kartCooldownUntil = Math.max(local.kartCooldownUntil || 0, localUntil);
    }
    const info = document.getElementById("audKartInfo");
    if (info) info.textContent = ps.finished ? "🏁 결승선 통과! 완주했어요!" : `현재 ${ps.lane + 1}레인 · 부스터 ${ps.boosts || 0}회 사용`;
    updateKartCooldownUi();
  }

  function updateKartCooldownUi() {
    if (!state || state.activeGame !== "kart" || state.phase !== "playing" || !state.round) return;
    const ps = state.my;
    const boost = document.getElementById("audKartBoost");
    if (!boost || !ps) return;
    const remMs = Math.max(0, (local.kartCooldownUntil || 0) - Date.now());
    boost.disabled = ps.finished || remMs > 0;
    boost.textContent = ps.finished ? "🏁 완주" : (remMs > 0 ? `⏳ ${(remMs / 1000).toFixed(1)}초` : "🚀 부스터");
    ["audKartLeft", "audKartRight"].forEach(function (id) {
      const b = document.getElementById(id);
      if (b) b.disabled = !!ps.finished;
    });
  }

  function sendKartMove(dir) {
    if (!isPlaying("kart")) return;
    rt.rpc("game:action", { action: { type: "move", dir: dir } }).then(function (res) {
      if (!res.ok) toast(res.message || "움직이지 못했어요.", "warn", 1000);
    }).catch(function (e) { toast(e.message, "err", 1400); });
  }

  function sendKartBoost(btn) {
    if (!isPlaying("kart")) return;
    if ((local.kartCooldownUntil || 0) > Date.now()) return;
    btn.disabled = true;
    rt.rpc("game:action", { action: { type: "boost" } }).then(function (res) {
      if (!res.ok) { toast(res.message || "아직 충전 중이에요!", "warn", 1000); updateKartCooldownUi(); return; }
      local.kartCooldownUntil = Date.now() + (res.cooldownMs || 3500);
      updateKartCooldownUi();
      updateKartDynamic();
    }).catch(function (e) { updateKartCooldownUi(); toast(e.message, "err", 1400); });
  }

  function computeSnowTarget(r, t) {
    const period = r.targetPeriod || 4000;
    const phase = ((t - r.startedAt) / period) * 2 * Math.PI - Math.PI / 2;
    return 50 + 35 * Math.sin(phase);
  }

  function updateSnowTargets() {
    if (!state || !state.round || state.activeGame !== "snowball" || state.phase !== "playing") return;
    const target = computeSnowTarget(state.round, serverNow());
    const z1 = document.getElementById("audSnowTargetZone"), z2 = document.getElementById("audSnowGoldZone");
    if (z1) z1.style.left = target + "%";
    if (z2) z2.style.left = target + "%";
  }

  function updateSnowChargeUi() {
    if (!state || state.activeGame !== "snowball" || state.phase !== "playing") return;
    const fill = document.getElementById("audChargeFill"), num = document.getElementById("audChargeNum");
    if (!fill || !num) return;
    let val = 0;
    if (local.snowCharging) {
      const elapsed = Math.max(0, serverNow() - local.snowChargeStart);
      val = clamp((elapsed / 1050) * 100, 0, 100);
    }
    fill.style.width = val + "%";
    num.textContent = Math.round(val) + "%";
  }

  function releaseSnowball() {
    if (!local.snowCharging) return;
    local.snowCharging = false;
    const btn = document.getElementById("btnAudThrow");
    const elapsed = Math.max(0, serverNow() - local.snowChargeStart);
    if (btn) btn.classList.remove("pressed");
    if (!isPlaying("snowball")) return;
    if (elapsed < 100) {
      const msg = document.getElementById("audSnowMsg");
      if (msg) msg.textContent = "꾹 눌러 충전한 뒤 손을 떼어 발사하세요!";
      updateSnowChargeUi();
      if (btn) btn.textContent = "❄️ 꾹 눌러 충전 → 떼면 발사!";
      return;
    }
    const power = Math.round(clamp((elapsed / 1050) * 100, 0, 100) * 10) / 10;
    local.snowBusy = true;
    updateSnowChargeUi();
    if (btn) { btn.disabled = true; btn.textContent = "발사 중…"; }
    rt.rpc("game:action", { action: { type: "throw", power: power } }).then(function (res) {
      local.snowBusy = false;
      if (!res.ok) {
        toast(res.message || "발사하지 못했어요.", "warn");
        updateSnowDynamic();
        return;
      }
      local.snowResult = { message: res.message, points: res.points, golden: res.golden };
      const scoreEl = document.getElementById("audSnowScore"), throwEl = document.getElementById("audSnowThrows");
      if (scoreEl) scoreEl.textContent = res.score;
      if (throwEl) throwEl.textContent = res.throws;
      updateSnowDynamic();
      if (res.points > 0) toast(res.message, res.golden ? "ok" : "info", 1300);
    }).catch(function (e) {
      local.snowBusy = false;
      toast(e.message, "err");
      updateSnowDynamic();
    });
  }

  function updateSnowDynamic() {
    if (!state || !state.round || state.activeGame !== "snowball") return;
    const r = state.round;
    const used = (state.my && state.my.throws) || 0;
    setText("audSnowScore", (state.my && state.my.score) || 0);
    setText("audSnowThrows", used);
    setText("audSnowMax", r.maxThrows);
    const btn = document.getElementById("btnAudThrow"), msg = document.getElementById("audSnowMsg");
    const maxed = used >= r.maxThrows;
    if (btn) {
      if (!local.snowCharging && !local.snowBusy) {
        btn.disabled = maxed || state.phase !== "playing";
        btn.textContent = maxed ? "❄️ 눈덩이 완료!" : "❄️ 꾹 눌러 충전 → 떼면 발사!";
      }
      if (maxed) btn.disabled = true;
    }
    if (msg) {
      if (local.snowResult) msg.textContent = local.snowResult.message;
      else if (maxed) msg.textContent = "모든 눈덩이를 던졌어요! 결과를 기다려요.";
      else msg.textContent = "타이밍을 맞춰 ⭐골든존(+40)을 노려 보세요!";
    }
    updateSnowTargets();
    updateSnowChargeUi();
  }

  function bowlDown(ev, lane) {
    if (!isPlaying("bowling") || local.bowlBusy) return;
    const ps = state.my;
    if (ps && ps.done) return;
    ev.preventDefault();
    try { lane.setPointerCapture(ev.pointerId); } catch (e) {}
    local.bowlDrag = { pointerId: ev.pointerId, startX: ev.clientX, startY: ev.clientY, dx: 0, dy: 0 };
    lane.style.cursor = "grabbing";
  }

  function updateBowlAim(lane, angle, power) {
    const aim = document.getElementById("audBowlAim"), ball = document.getElementById("audBowlBall"), hint = document.getElementById("audBowlHint");
    if (aim) {
      aim.style.display = "block";
      aim.style.left = (50 + angle * 34) + "%";
      aim.style.transform = `rotate(${angle * 24}deg)`;
      aim.style.height = (30 + power * 110) + "px";
    }
    if (ball) ball.style.left = (50 + angle * 32) + "%";
    if (hint) hint.textContent = `각도 ${angle > 0 ? "오른쪽" : angle < 0 ? "왼쪽" : "가운데"} ${Math.abs(Math.round(angle * 100))}% · 힘 ${Math.round(power * 100)}%`;
  }

  function bowlMove(ev, lane) {
    if (!local.bowlDrag || local.bowlDrag.pointerId !== ev.pointerId) return;
    ev.preventDefault();
    const dx = ev.clientX - local.bowlDrag.startX;
    const dy = ev.clientY - local.bowlDrag.startY;
    local.bowlDrag.dx = dx; local.bowlDrag.dy = dy;
    const angle = clamp(dx / (lane.clientWidth * 0.5), -1, 1);
    const power = clamp(-dy / (lane.clientHeight * 0.58), 0, 1);
    updateBowlAim(lane, angle, power);
  }

  function bowlUp(ev, lane) {
    if (!local.bowlDrag || local.bowlDrag.pointerId !== ev.pointerId) return;
    const drag = local.bowlDrag;
    local.bowlDrag = null;
    lane.style.cursor = "";
    const aim = document.getElementById("audBowlAim"), ball = document.getElementById("audBowlBall"), hint = document.getElementById("audBowlHint");
    if (aim) aim.style.display = "none";
    if (ball) ball.style.left = "50%";
    const dy = ev.clientY - drag.startY;
    const dx = ev.clientX - drag.startX;
    if (dy > -30) {
      if (hint) hint.textContent = "↑ 위로 스와이프해 주세요! 좌우로 기울이면 각도가 바뀝니다";
      return;
    }
    const angle = clamp(dx / (lane.clientWidth * 0.5), -1, 1);
    const power = clamp(-dy / (lane.clientHeight * 0.58), 0.12, 1);
    if (!isPlaying("bowling") || local.bowlBusy) return;
    local.bowlBusy = true;
    if (hint) hint.textContent = "🎳 공 굴리는 중…";
    rt.rpc("game:action", { action: { type: "roll", angle: angle, power: power } }).then(function (res) {
      local.bowlBusy = false;
      if (!res.ok) {
        toast(res.message || "굴리지 못했어요.", "err", 1400);
        updateBowlingDynamic();
        return;
      }
      local.bowlResultMsg = res.message || "굴렸어요!";
      local.bowlDone = !!res.done;
      const msg = document.getElementById("audBowlMsg"), pins = document.getElementById("audBowlPins"), statFrame = document.getElementById("audBowlFrame"),
        statRoll = document.getElementById("audBowlRoll"), statTotal = document.getElementById("audBowlTotal"), h = document.getElementById("audBowlHint");
      if (pins) pins.innerHTML = Q.pinDeckHtml(res.remaining);
      if (statTotal) statTotal.textContent = res.total;
      if (statFrame) statFrame.textContent = res.done ? "3" : (res.frame + 1);
      if (statRoll) statRoll.textContent = res.done ? "-" : res.roll;
      if (msg) { msg.textContent = res.message; msg.style.color = res.knocked ? "var(--yellow)" : "var(--muted)"; }
      if (h) h.textContent = res.done ? "3프레임 완료! 결과를 기다려 주세요 🎉" : "다음 공을 위로 스와이프하세요!";
    }).catch(function (e) {
      local.bowlBusy = false;
      toast(e.message, "err");
      updateBowlingDynamic();
    });
  }

  function bowlCancel(ev, lane) {
    if (!local.bowlDrag) return;
    local.bowlDrag = null;
    lane.style.cursor = "";
    const aim = document.getElementById("audBowlAim"), ball = document.getElementById("audBowlBall");
    if (aim) aim.style.display = "none";
    if (ball) ball.style.left = "50%";
    updateBowlingDynamic();
  }

  function updateBowlingDynamic() {
    if (!state || !state.round || state.activeGame !== "bowling") return;
    const r = state.round;
    const ps = state.my;
    if (!ps) return;
    setText("audBowlFrame", ps.done ? "3" : Math.min(3, (ps.frame || 0) + 1));
    setText("audBowlRoll", ps.done ? "-" : (ps.roll || 1));
    setText("audBowlTotal", ps.total || 0);
    const pins = document.getElementById("audBowlPins"), hint = document.getElementById("audBowlHint"), msg = document.getElementById("audBowlMsg");
    if (pins && !local.bowlDrag && !local.bowlBusy) {
      pins.innerHTML = Q.pinDeckHtml(ps.remaining || []);
    }
    if (hint) {
      hint.style.display = ps.done ? "none" : "";
      if (!local.bowlBusy && !local.bowlDrag) {
        hint.textContent = ps.done ? "" : "↑ 위로 스와이프! 좌우로 기울여 각도 조절";
      }
    }
    if (msg && ps.done) {
      msg.textContent = "3프레임 완료! 결과를 기다려 주세요 🎉";
    } else if (msg && local.bowlResultMsg) {
      msg.textContent = local.bowlResultMsg;
    }
  }

  // ------------------------------------------------------------------ 🤔 minority (소수결) / 🥤 shake (폰 흔들기)
  function submitMinority(choice) {
    if (!isPlaying("minority")) return;
    const prev = local.mnChoice;
    local.mnChoice = choice;
    local.mnPending = true;
    updateMinorityDynamic();
    rt.rpc("game:action", { action: { type: "choice", choice: choice } }).then(function (res) {
      local.mnPending = false;
      if (!res.ok) {
        if (res.message) toast(res.message, "warn", 1400);
        local.mnChoice = prev;
        updateMinorityDynamic();
      }
    }).catch(function (e) {
      local.mnPending = false;
      local.mnChoice = prev;
      updateMinorityDynamic();
      toast(e.message || "선택을 보내지 못했어요.", "err", 1400);
    });
  }

  function updateMinorityDynamic() {
    if (!state || !state.round || state.activeGame !== "minority") return;
    const r = state.round;
    const mine = local.mnChoice || (state.my && state.my.choice) || null;
    ["A", "B"].forEach(function (ch) {
      const b = document.getElementById(ch === "A" ? "btnMnA" : "btnMnB");
      if (b) b.classList.toggle("selected", mine === ch);
    });
    setText("audMinorityAnswered", r.answeredCount || 0);
    const msg = document.getElementById("audMinorityMsg");
    if (msg) {
      const txt = mine ? `내 선택: ${mine} · 타이머 전까지 바꿀 수 있어요!` : "A 또는 B를 고르세요! 공개 때 소수파가 승리!";
      if (msg.textContent !== txt) msg.textContent = txt;
    }
    setText("audMinorityMyPoints", Number((state.me && state.me.minorityPoints) || 0));
    setText("audMinorityMyRank", (state.me && state.me.minorityRank) || "-");
  }

  function updateShakeDynamic() {
    if (!state || !state.round || state.activeGame !== "shake") return;
    const mine = state.my || {};
    const fresh = Date.now() - (local.shakeLastSend || 0) > 600;
    if (mine.score != null && (fresh || !local.shakeScore)) local.shakeScore = Math.max(0, Number(mine.score) || 0);
    if (mine.shakes != null && (fresh || !local.shakeShakes)) local.shakeShakes = Number(mine.shakes) || 0;
    setText("audShakeScore", local.shakeScore || 0);
    setText("audShakeShakes", "흔들기 " + (local.shakeShakes || 0) + "회");
    updateShakeCueUi();
  }

  function updateShakeCueUi() {
    if (!state || state.activeGame !== "shake" || state.phase !== "playing" || !state.round || state.round.preview) return;
    const r = state.round;
    const diff = (r.shakeDifficulty === "하" || r.shakeDifficulty === "상") ? r.shakeDifficulty : "중";
    const box = document.getElementById("audShakeCueBox");
    const main = document.getElementById("audShakeCue");
    const sub = document.getElementById("audShakeCueSub");
    const fill = document.getElementById("audShakeBeatFill");
    if (!box || !main || !fill) return;
    const now = serverNow();
    if (diff === "하") {
      if (main.textContent !== "🥤 자유롭게 흔드세요!") main.textContent = "🥤 자유롭게 흔드세요!";
      if (sub && sub.textContent !== "언제 흔들어도 +1!") sub.textContent = "언제 흔들어도 +1!";
      if (box.dataset.cue !== "free") box.dataset.cue = "free";
      const span = Math.max(1, r.endsAt - r.startedAt);
      fill.style.width = Math.max(0, Math.min(100, ((now - r.startedAt) / span) * 100)) + "%";
      return;
    }
    const cue = shakeCueNow(r, now);
    if (!cue) return;
    const labels = {
      go: ["🟢 지금 흔들어!", "흔들면 +1!"],
      hold: ["🟡 잠깐 멈춰!", "지금은 0점 — 잠시 쉬어요"],
      fever: ["⚡ 피버 타임! 2배!", "흔들면 +2!!"],
      freeze: ["🔴 멈춰! (FREEZE)", "흔들면 −2! 꼭 멈추세요!"],
    };
    const lb = labels[cue.k] || ["…", ""];
    if (main.textContent !== lb[0]) {
      main.textContent = lb[0];
      box.classList.remove("cue-pop"); void box.offsetWidth; box.classList.add("cue-pop");
    }
    if (sub && sub.textContent !== lb[1]) sub.textContent = lb[1];
    if (box.dataset.cue !== cue.k) box.dataset.cue = cue.k;
    const span = Math.max(1, cue.e - cue.s);
    fill.style.width = Math.max(0, Math.min(100, ((now - cue.s) / span) * 100)) + "%";
  }

  function updateDecibelDynamic() {
    if (!state || !state.round || state.activeGame !== "decibel") return;
    const r = state.round;
    const mine = state.my || {};
    const peak = Number(mine.peak || 0);
    if (!mic.active) {
      local.dbLive = Number(mine.latest) || 30;
      local.dbPeak = Math.max(local.dbPeak || 0, peak);
    } else {
      local.dbPeak = Math.max(local.dbPeak || 0, peak);
    }
    setText("audDbPeak", (Math.max(local.dbPeak || 0, peak)).toFixed(1));
    if (!mic.active) {
      // 미터 눈금 30~150 dB, 120 dB를 넘어도 숫자는 상한 없이 계속 올라간다
      const live = Math.max(30, Number(local.dbLive) || 30);
      setText("audDbLive", live.toFixed(1));
      const needle = document.getElementById("audDbNeedle");
      if (needle) needle.style.left = clamp((live - 30) / 120 * 100, 0, 100) + "%";
      const liveEl = document.getElementById("audDbLive");
      if (liveEl) liveEl.classList.toggle("over-120", live > 120);
      const meterEl = document.getElementById("audDbMeter");
      if (meterEl) meterEl.classList.toggle("over-120", live > 120);
    }
    const items = (r.top || []).map(function (x) {
      return { id: x.clientId, name: x.name || "참가자", peak: Number(x.peak || 0) };
    }).filter(function (x) { return x.peak > 0; }).slice(0, 5);
    const topEl = document.getElementById("audDbTop");
    if (topEl) {
      topEl.innerHTML = items.map(function (x, i) {
        return `<div class="decibel-mini-row" style="${x.id === clientId ? "border:1px solid rgba(255,216,77,.5)" : ""}">
          <span class="dmr-rank">${i + 1}</span>
          <span class="dmr-name">${escapeHtml(x.name)}${x.id === clientId ? " (나)" : ""}</span>
          <span class="dmr-db">${x.peak.toFixed(1)} dB</span>
        </div>`;
      }).join("");
    }
    updateMicUi();
  }

  // ------------------------------------------------------------------ microphones
  function updateMicUi() {
    const box = document.getElementById("micStatusBox"), textEl = document.getElementById("micStatusText"), btn = document.getElementById("btnMicToggle");
    const allowBtn = document.getElementById("btnMicAllowIdle");
    const playingDecibel = !!(state && state.activeGame === "decibel" && state.phase === "playing");
    if (!box || !textEl) return;
    box.classList.remove("on", "err");
    if (mic.status === "on") {
      box.classList.add("on");
      textEl.textContent = playingDecibel ? "🟢 마이크 ON — 실시간 소리를 측정 중이에요!" : "✅ 마이크 준비 완료! 시작하면 바로 소리를 측정해요.";
    } else if (mic.status === "requesting") {
      textEl.textContent = "⏳ 마이크 권한을 요청하고 있어요… 팝업에서 '허용'을 눌러 주세요.";
    } else if (mic.status === "err") {
      box.classList.add("err");
      textEl.textContent = mic.error || "마이크를 사용할 수 없어요. 아래 버튼으로 참여해 주세요!";
    } else {
      textEl.textContent = "🔴 마이크 미연결 — 아래 [🎤 마이크 허용하기] 버튼을 눌러 주세요.";
    }
    if (btn) {
      btn.disabled = mic.status === "requesting";
      btn.textContent = mic.active ? "⏹ 마이크 끄기" : (mic.status === "requesting" ? "⏳ 권한 요청 중…" : "🎤 마이크 켜기");
    }
    if (allowBtn) {
      allowBtn.disabled = mic.status === "requesting";
      allowBtn.textContent = mic.active ? "✅ 마이크 준비 완료!" : (mic.status === "requesting" ? "⏳ 권한 요청 중…" : "🎤 마이크 허용하기");
    }
    syncMicGuide();
  }

  function toggleMic(game) {
    if (mic.active) { stopMic(); toast("마이크를 껐어요. 아래 버튼으로 계속 참여할 수 있어요.", "info", 1600); return; }
    startMic(game);
  }

  function stopMic() {
    if (mic.raf) { cancelAnimationFrame(mic.raf); mic.raf = 0; }
    if (mic.stream) {
      try { mic.stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
    }
    if (mic.ctx) {
      try { mic.ctx.close().catch(function () {}); } catch (e) {}
    }
    mic.active = false; mic.status = "off"; mic.error = "";
    mic.stream = null; mic.ctx = null; mic.analyser = null; mic.buf = null; mic.game = null; mic.smooth = 30; mic.lastSend = 0;
    updateMicUi();
  }

  async function startMic(game) {
    if (mic.status === "requesting") return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      mic.active = false; mic.status = "err";
      mic.error = "이 브라우저 또는 HTTP 연결에서는 마이크를 사용할 수 없어요. HTTPS로 접속하거나 아래 버튼으로 참여해 주세요!";
      updateMicUi();
      return;
    }
    mic.status = "requesting"; mic.error = "";
    updateMicUi();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
      // If user left the game while permission prompt was open, stop the stream immediately.
      // 🎤 데시벨은 시작 전(idle·countdown)에 미리 허용해 둘 수 있다 (같은 게임이 ended 되거나 바뀌면 종료).
      const sameGameCtx = state && state.activeGame === game && state.phase !== "ended" && state.activeGame !== null;
      if (!sameGameCtx) {
        try { stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
        mic.status = "off"; updateMicUi();
        return;
      }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) {
        try { stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
        mic.status = "err"; mic.error = "이 브라우저에서는 Web Audio 마이크 분석을 지원하지 않아요. 아래 버튼으로 참여해 주세요!";
        updateMicUi(); return;
      }
      const ctx = new AC();
      try { if (ctx.state === "suspended") ctx.resume().catch(function () {}); } catch (e) {}
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      analyser.smoothingTimeConstant = 0.55;
      src.connect(analyser);
      const buf = new Float32Array(analyser.fftSize);
      mic.active = true; mic.status = "on"; mic.error = "";
      mic.stream = stream; mic.ctx = ctx; mic.analyser = analyser; mic.buf = buf;
      mic.game = game; mic.lastSend = 0; mic.smooth = 30;
      updateMicUi();
      scheduleMicLoop();
    } catch (err) {
      mic.active = false; mic.status = "err";
      const nm = err && err.name ? err.name : "";
      if (nm === "NotAllowedError" || nm === "SecurityError") {
        mic.error = "마이크 권한이 거부되었어요. 주소창의 자물쇠/권한 설정에서 허용하거나, 아래 버튼으로 참여해 주세요!";
      } else if (nm === "NotFoundError" || nm === "DevicesNotFoundError") {
        mic.error = "마이크를 찾을 수 없어요. 아래 버튼으로 참여해 주세요!";
      } else {
        mic.error = "마이크를 켜지 못했어요. HTTPS 연결인지 확인하거나 아래 버튼으로 참여해 주세요!";
      }
      updateMicUi();
    }
  }

  function scheduleMicLoop() {
    if (mic.raf) cancelAnimationFrame(mic.raf);
    mic.raf = requestAnimationFrame(micLoop);
  }

  function micLoop() {
    if (!mic.active) return;
    const analyser = mic.analyser, buf = mic.buf;
    if (!analyser || !buf) return;
    analyser.getFloatTimeDomainData(buf);
    let sum = 0;
    for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
    const rms = Math.sqrt(sum / buf.length);
    const dbfs = 20 * Math.log10(Math.max(rms, 1e-7));
    // 🔓 데시벨 상한 없음: -60 dBFS=30, 0 dBFS=135 dB, 그 이상(클리핑)도 계속 상승 (1.75 dB / dBFS)
    const db = Math.max(30, 30 + (clamp(dbfs, -60, 20) + 60) * 1.75);
    mic.smooth = Math.max(db, mic.smooth * 0.8 + db * 0.2);
    const now = serverNow();
    if (state && state.activeGame === mic.game && state.phase === "playing" && now - mic.lastSend >= 80) {
      mic.lastSend = now;
      if (mic.game === "decibel") {
        const val = Math.round(mic.smooth * 10) / 10;
        local.dbLive = val;
        local.dbPeak = Math.max(local.dbPeak || 0, val);
        setText("audDbLive", val.toFixed(1));
        setText("audDbPeak", (local.dbPeak || 0).toFixed(1));
        const needle = document.getElementById("audDbNeedle");
        if (needle) needle.style.left = clamp((val - 30) / 120 * 100, 0, 100) + "%";
        const liveEl = document.getElementById("audDbLive");
        if (liveEl) liveEl.classList.toggle("over-120", val > 120);
        const meterEl = document.getElementById("audDbMeter");
        if (meterEl) meterEl.classList.toggle("over-120", val > 120);
        rt.notify("game:action", { action: { type: "db", value: val } });
      } else if (mic.game === "dog") {
        const level = clamp(((mic.smooth - 30) / 105) * 100, 0, 100);
        local.dogLevel = Math.max(local.dogLevel || 0, level);
        setText("audDogLevel", Math.round(local.dogLevel));
        rt.notify("game:action", { action: { type: "level", value: Math.round(local.dogLevel * 10) / 10 } });
      }
    }
    mic.raf = requestAnimationFrame(micLoop);
  }

  // ------------------------------------------------------------------ dynamic updates dispatcher
  function updateControllerDynamic() {
    if (!state || !state.activeGame || state.phase !== "playing" || !state.round) return;
    switch (state.activeGame) {
      case "clicker": {
        // 터치 수는 이 클라이언트의 낙관적 증가 + 서버 ack 값으로 관리한다(브로드캐스트 row로 되돌리지 않음).
        const myRank = (state.my && state.my.rank) || 0;
        const rankEl = document.getElementById("audClickRank");
        if (rankEl) rankEl.textContent = myRank > 0 ? `현재 ${myRank}위 · ${local.clickCount}회 · 계속 연타!` : "지금부터 마구 연타하세요!";
        break;
      }
      case "ox": updateOxDynamic(); break;
      case "chosung": updateChosungDynamic(); break;
      case "lucky": updateLuckyDynamic(); break;
      case "balloon": updateBalloonDynamic(); break;
      case "reaction": updateReactionTick(); break;
      case "stroop": updateStroopProgress(); break;
      case "race": updateRaceDynamic(); break;
      case "dog": updateDogDynamic(); break;
      case "kart": updateKartDynamic(); break;
      case "snowball": updateSnowDynamic(); break;
      case "bowling": updateBowlingDynamic(); break;
      case "decibel": updateDecibelDynamic(); break;
      case "minority": updateMinorityDynamic(); break;
      case "shake": updateShakeDynamic(); break;
      default: break;
    }
  }

  // ------------------------------------------------------------------ chat / board
  function sendChat(text, isEmoji) {
    if (!joined) return;
    const msg = String(text || "").trim();
    if (!msg) { toast("메시지를 입력해 주세요.", "warn", 1400); return; }
    rt.rpc("chat:send", { text: msg.slice(0, 80), emoji: !!isEmoji }).then(function (res) {
      if (!res.ok) toast(res.message || "메시지를 보내지 못했어요.", "err", 1600);
    }).catch(function (e) { toast(e.message, "err", 1600); });
  }

  function sendChatFromInput() {
    const input = els.chatInput;
    const text = input.value.trim();
    if (!text) { input.focus(); return; }
    sendChat(text, false);
    input.value = "";
    input.focus();
  }

  function postBoardFromInput() {
    const input = els.chatInput;
    const text = input.value.trim();
    if (!text) { toast("자유 보드에 올릴 메시지를 입력해 주세요!", "warn", 1800); input.focus(); return; }
    rt.rpc("board:post", { text: text.slice(0, 120) }).then(function (res) {
      if (!res.ok) toast(res.message || "자유 보드에 올리지 못했어요.", "err", 1800);
      else { toast(res.message || "자유 보드에 등록했어요! 📋", "ok", 1800); input.value = ""; }
    }).catch(function (e) { toast(e.message, "err", 1800); });
  }

  // ------------------------------------------------------------------ local 60ms ticker
  function audTick() {
    updateAudCountdown();
    const anEl = document.getElementById("audOxAutoNext");
    if (anEl) {
      const at = Number(anEl.dataset.at || 0);
      if (at) anEl.textContent = Math.max(0, (at - serverNow()) / 1000).toFixed(1);
    }
    if (!state || !state.round || state.phase !== "playing") return;
    // generic controller countdown timer
    const tEl = document.getElementById("audCtrlTimer");
    if (tEl && tEl.dataset.mode !== "off" && tEl.dataset.endsAt) {
      const endsAt = Number(tEl.dataset.endsAt);
      if (endsAt) tEl.textContent = formatSec(Math.max(0, (endsAt - serverNow()) / 1000));
    }
    const key = state.activeGame;
    if (key === "reaction") updateReactionTick();
    else if (key === "snowball") { updateSnowTargets(); if (local.snowCharging) updateSnowChargeUi(); }
    else if (key === "kart") updateKartCooldownUi();
    else if (key === "clicker") updateClickerTick();
    else if (key === "shake") { updateShakeCueUi(); updateShakeDynamic(); }
    else if (key === "minority") updateMinorityDynamic();
  }

  function updateClickerTick() {
    const arena = document.getElementById("tapArena");
    if (!arena) return;
    const sp = document.getElementById("audTapSpeed");
    const left = (local.tapFreezeUntil || 0) - Date.now();
    if (left > 0) {
      arena.classList.add("frozen");
      if (sp) {
        sp.classList.add("freeze");
        const txt = `💥 폭탄! ${Math.max(0, left / 1000).toFixed(1)}초 정지`;
        if (sp.textContent !== txt) sp.textContent = txt;
      }
    } else if (arena.classList.contains("frozen")) {
      arena.classList.remove("frozen");
      if (sp) {
        sp.classList.remove("freeze");
        local.tapTapTimes = [];
        sp.textContent = "";
      }
    }
  }

  window.addEventListener("pointerup", function (ev) {
    if (local.tapPointerId === ev.pointerId) local.tapPointerId = null;
  }, true);
  window.addEventListener("pointercancel", function (ev) {
    if (local.tapPointerId === ev.pointerId) local.tapPointerId = null;
  }, true);

  // ------------------------------------------------------------------ boot
  // 위임 클릭 핸들러 — idle/playing 어디서든 재생성되는 허용 버튼들
  document.addEventListener("click", function (ev) {
    const t = ev.target && ev.target.closest ? ev.target.closest("#btnMicAllowIdle, #btnShakeAllow, #btnShakeGuideToggle") : null;
    if (!t) return;
    if (t.id === "btnMicAllowIdle") {
      toggleMic("decibel");
    } else if (t.id === "btnShakeAllow") {
      enableShakeSensor();
    } else if (t.id === "btnShakeGuideToggle") {
      local.shakeGuideOpen = !local.shakeGuideOpen;
      syncShakeGuide();
    }
  });
  initJoin();
  connect();
  setInterval(audTick, 60);
})();
