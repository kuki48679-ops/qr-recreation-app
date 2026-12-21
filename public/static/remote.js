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
  let connectedOnce = false;

  const DRAFT_KEY = "qrrec_remote_draft_v1";
  let draft = {
    clicker: { duration: 12 },
    ox: { question: "", answer: "O" },
    chosung: { chosung: "", hint: "", answer: "" },
    balloon: { duration: 30 },
    decibel: { duration: 15 },
  };
  try {
    const saved = JSON.parse(localStorage.getItem(DRAFT_KEY) || "null");
    if (saved && typeof saved === "object") {
      Object.keys(draft).forEach(function (k) {
        if (saved[k] && typeof saved[k] === "object") draft[k] = Object.assign(draft[k], saved[k]);
      });
    }
  } catch (e) { /* ignore */ }
  function saveDraft() { try { localStorage.setItem(DRAFT_KEY, JSON.stringify(draft)); } catch (e) {} }

  const els = {
    pinScreen: $("pinScreen"), pinForm: $("pinForm"), pinInput: $("pinInput"),
    pinError: $("pinError"), pinErrorText: $("pinErrorText"), remoteShell: $("remoteShell"),
    remoteTitle: $("remoteTitle"), remoteConnDot: $("remoteConnDot"), remoteConnText: $("remoteConnText"),
    rsLive: $("rsLive"), rsTimer: $("rsTimer"), rsPhase: $("rsPhase"),
    rnIcon: $("rnIcon"), rnName: $("rnName"), rnState: $("rnState"), rnPhase: $("rnPhase"),
    rmStart: $("rmStart"), rmStop: $("rmStop"), rmDeselect: $("rmDeselect"), rmNext: $("rmNext"),
    rmGames: $("rmGames"), rmConfig: $("rmConfig"), rmConfigMeta: $("rmConfigMeta"),
    rmWinnerSeg: $("rmWinnerSeg"), rmExcludeToggle: $("rmExcludeToggle"),
    rmTStageOnly: $("rmTStageOnly"), rmTQrBig: $("rmTQrBig"), rmTFreeBoard: $("rmTFreeBoard"),
    rmTDanmaku: $("rmTDanmaku"), rmTSound: $("rmTSound"), rmClearDanmaku: $("rmClearDanmaku"),
    rmModeToggle: $("rmModeToggle"), rmModeNow: $("rmModeNow"), rmShowQrNow: $("rmShowQrNow"),
    rmTDemo: $("rmTDemo"), rmResetWinners: $("rmResetWinners"), rmResetScores: $("rmResetScores"),
    rmLeaderboard: $("rmLeaderboard"), rmLbMeta: $("rmLbMeta"), rmRevealBtn: null,
  };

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

    els.rmStart.addEventListener("click", startRound);
    els.rmNext.addEventListener("click", startRound);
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
     ["rmTDanmaku", "danmakuOn"], ["rmTSound", "soundOn"]].forEach(function (pair) {
      const btn = $(pair[0]), key = pair[1];
      btn.addEventListener("click", function () {
        const cur = state && state.ui ? !!state.ui[key] : false;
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
    els.rmResetScores.addEventListener("click", function () {
      if (!window.confirm("모든 참가자의 점수를 0점으로 초기화할까요?")) return;
      rt.rpc("score:reset").then(function (res) {
        toast(res.message || (res.ok ? "점수를 초기화했어요." : "초기화 실패"), res.ok ? "ok" : "err");
      }).catch(function (e) { toast(e.message, "err"); });
    });
  }

  // ------------------------------------------------------------------ state
  function handleState(st) {
    if (!st || st.type !== "host:state") return;
    state = st;
    serverOffset = st.serverTime - Date.now();
    els.remoteTitle.textContent = st.title;

    // Status tiles & actions
    els.rsLive.textContent = st.connectedCount;
    els.rmWinnerSeg.querySelectorAll("button").forEach(function (b) {
      b.classList.toggle("active", Number(b.dataset.wc) === Number(st.config.winnerCount));
    });
    els.rmExcludeToggle.checked = !!st.config.excludeWinners;
    els.rmConfigMeta.textContent = `당첨 ${st.config.winnerCount}명${st.config.excludeWinners ? " · 이전 당첨 제외" : ""}`;

    // Stage UI toggles
    const ui = st.ui || {};
    els.rmTStageOnly.classList.toggle("on", !!ui.stageOnly);
    els.rmTQrBig.classList.toggle("on", !!ui.qrBig);
    els.rmTFreeBoard.classList.toggle("on", !!ui.freeBoard);
    els.rmTDanmaku.classList.toggle("on", !!ui.danmakuOn);
    els.rmTSound.classList.toggle("on", !!ui.soundOn);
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
    updateLeaderboard();
    updateNowAndButtons();
  }

  function updateNowAndButtons() {
    if (!state) return;
    const st = state;
    const g = st.activeGame ? GAME_MAP[st.activeGame] : null;
    els.rnIcon.textContent = g ? g.icon : "🎮";
    els.rnName.textContent = g ? g.name : "게임을 선택하세요";

    let phaseLabel = "IDLE";
    let phaseText = "대기 중";
    let rnState = g ? "시작 버튼을 누르면 3초 카운트다운 후 시작합니다" : "아래 13개 게임 중 하나를 누르면 무대에 미리보기가 떠요";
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
    els.rmStart.textContent = startLabel;

    // Stop button
    const canStop = !!st.activeGame && (st.phase === "playing" || st.phase === "countdown");
    els.rmStop.disabled = !canStop;
    els.rmStop.textContent = st.phase === "countdown" ? "⏹ 시작 취소" : "⏹ 종료";

    els.rmDeselect.disabled = !st.activeGame;
    els.rmNext.disabled = noGame || st.phase === "countdown";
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

  function updateLeaderboard() {
    if (!state) return;
    const lb = state.leaderboard || { type: "individual", entries: [] };
    if (lb.type === "team") {
      els.rmLbMeta.textContent = "팀전 · 팀 점수";
      els.rmLeaderboard.innerHTML = lb.entries.map(function (e) {
        return `<div class="rlb-row ${e.rank === 1 ? "top1" : ""}">
          <span class="rlb-rank">${e.rank}</span>
          <span class="rlb-name">${escapeHtml(e.name)} <span class="muted small">(${e.connectedMembers}/${e.members}명)</span></span>
          <span class="rlb-score">${e.score}점</span>
        </div>`;
      }).join("") || `<div class="empty-note">참가자가 없어요.</div>`;
      return;
    }
    els.rmLbMeta.textContent = "개인전 · TOP 5";
    const entries = lb.entries.slice(0, 5);
    els.rmLeaderboard.innerHTML = entries.length ? entries.map(function (e) {
      return `<div class="rlb-row ${e.rank === 1 ? "top1" : ""}">
        <span class="rlb-rank">${e.rank}</span>
        <span class="rlb-name">${e.demo ? "🤖 " : ""}${escapeHtml(e.name)}${state.mode === "team" ? ` <span class="muted small">${teamName(e.team)}</span>` : ""}</span>
        <span class="rlb-score">${e.score}점</span>
      </div>`;
    }).join("") : `<div class="empty-note">아직 참가자가 없어요.<br>🤖 시연 참가자를 켜면 바로 테스트할 수 있어요!</div>`;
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
      html += `<label class="field-label">⚡ 배틀 시간 <b id="rmClickerDurLabel" style="color:var(--yellow)">${draft.clicker.duration}초</b></label>` + durationHtml("rmClickerDur", [10, 12, 15], draft.clicker.duration, 10, 15);
    } else if (key === "balloon") {
      html += `<label class="field-label">🎈 풍선 터뜨리기 제한 시간 <b id="rmBalloonDurLabel" style="color:var(--yellow)">${draft.balloon.duration}초</b></label>` +
        durationHtml("rmBalloonDur", [15, 20, 30, 40, 60], draft.balloon.duration, 5, 180) +
        `<div class="config-note">100% 도달 시 즉시 팡! 시간이 먼저 끝나면 최종 압력/순위로 우승자를 정해요. 기본 30초 · 40초·60초도 1탭!</div>`;
    } else if (key === "decibel") {
      html += `<label class="field-label">📢 데시벨 배틀 시간 <b id="rmDecibelDurLabel" style="color:var(--yellow)">${draft.decibel.duration}초</b></label>` +
        durationHtml("rmDecibelDur", [10, 15, 20], draft.decibel.duration, 5, 60) +
        `<div class="config-note">최고 데시벨 <b>Top 5</b> 시상 — 1등 +150 · 2등 +120 · 3등 +100 · 4등 +80 · 5등 +60점!</div>`;
    } else if (key === "ox") {
      html += `<label class="field-label" for="rmOxQuestion">❓ OX 문제</label>
        <textarea id="rmOxQuestion" maxlength="200" placeholder="예: 대한민국의 수도는 서울이다.">${escapeHtml(draft.ox.question)}</textarea>
        <label class="field-label">정답</label>
        <div class="seg" id="rmOxAnsSeg" style="width:100%">
          <button type="button" data-ans="O" class="${draft.ox.answer === "O" ? "active" : ""}" style="flex:1">⭕ O</button>
          <button type="button" data-ans="X" class="${draft.ox.answer === "X" ? "active" : ""}" style="flex:1">❌ X</button>
        </div>
        <button type="button" class="btn yellow block" id="rmRevealBtn" disabled>⭕❌ 정답 공개</button>
        <div class="config-note">정답자 전원 +30 · 빠른 정답 보너스 1등 +70 / 2등 +50 / 3등 +30. <b>시작 후 '정답 공개'</b>를 누르면 즉시 결과!</div>`;
    } else if (key === "chosung") {
      html += `<label class="field-label" for="rmChoChars">🔤 초성 <span class="muted">(비워두면 정답에서 자동 생성)</span></label>
        <input type="text" id="rmChoChars" maxlength="30" placeholder="예: ㅅㅇㅌ" value="${escapeHtml(draft.chosung.chosung)}">
        <label class="field-label" for="rmChoHint">💡 힌트</label>
        <input type="text" id="rmChoHint" maxlength="90" placeholder="예: 대한민국의 수도" value="${escapeHtml(draft.chosung.hint)}">
        <label class="field-label" for="rmChoAnswer">정답</label>
        <input type="text" id="rmChoAnswer" maxlength="40" placeholder="예: 서울" value="${escapeHtml(draft.chosung.answer)}">
        <button type="button" class="btn yellow block" id="rmRevealBtn" disabled>🔤 정답 공개</button>
        <div class="config-note">가장 먼저 맞힌 <b>1~3명</b>에게 100/60/40점! <b>시작 후 '정답 공개'</b>로 바로 마무리할 수 있어요.</div>`;
    } else {
      const notes = {
        lucky: "🎱 로또 추첨기! 참가자마다 <b>내 추첨 번호 #1, #2, #3…</b>이 자동 배정되고, 룰렛 대신 로또 공이 섞여 당첨 공이 트레이로 하나씩 나와요. 당첨 인원만큼 <b>+200점</b>.",
        reaction: "⏱️ 시작 후 <b>3초 동안 타이머 표시 → 사라짐</b>. 참가자가 10.00초에 가장 가깝게 STOP! 1~3등 100/60/40점.",
        stroop: "🎨 8문제! 글자 뜻이 아니라 <b>글자 색</b>과 같은 버튼을 빠르게. 완주 시간 + 오답당 1초 페널티.",
        race: "🏃 참가자 전원 달리기! 먼저 결승선을 통과한 <b>당첨 인원</b> 당첨. 100/60/40점.",
        dog: "🐶 15초 동안 마이크 데시벨 또는 버튼 연타로 강아지 부르기! 상위 1~3명 100/60/40점.",
        kart: "🏎️ 좌·우 3레인 카트 레이스! 💨부스터 / 🪨장애물. 팀전에서는 두 팀 평균 진행률로 우승 팀 결정.",
        snowball: "❄️ 20초 · 5번 던지기. 꾹 눌러 충전 후 발사! 골든존(±4)에 맞히면 <b>+40점</b>, 일반 존(±12)은 +20점.",
        bowling: "🎳 3프레임 스와이프 볼링! 최다 핀 상위 1~3명 100/60/40점.",
      };
      html += `<div class="config-note">${notes[key] || ""}</div>`;
    }
    el.innerHTML = html;

    if (key === "clicker") bindDuration("rmClickerDur", draft.clicker, 10, 15, "rmClickerDurLabel");
    if (key === "balloon") bindDuration("rmBalloonDur", draft.balloon, 5, 180, "rmBalloonDurLabel");
    if (key === "decibel") bindDuration("rmDecibelDur", draft.decibel, 5, 60, "rmDecibelDurLabel");
    if (key === "ox") {
      const q = document.getElementById("rmOxQuestion");
      q.addEventListener("input", function () { draft.ox.question = q.value.slice(0, 200); saveDraft(); });
      const seg = document.getElementById("rmOxAnsSeg");
      seg.querySelectorAll("button").forEach(function (b) {
        b.addEventListener("click", function () {
          draft.ox.answer = b.dataset.ans;
          seg.querySelectorAll("button").forEach(function (x) { x.classList.toggle("active", x === b); });
          saveDraft();
        });
      });
    }
    if (key === "chosung") {
      const c = document.getElementById("rmChoChars"), h = document.getElementById("rmChoHint"), a = document.getElementById("rmChoAnswer");
      c.addEventListener("input", function () { draft.chosung.chosung = c.value.slice(0, 30); saveDraft(); });
      h.addEventListener("input", function () { draft.chosung.hint = h.value.slice(0, 90); saveDraft(); });
      a.addEventListener("input", function () { draft.chosung.answer = a.value.slice(0, 40); saveDraft(); });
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
    if (key === "clicker") cfg = { duration: draft.clicker.duration };
    else if (key === "balloon") cfg = { duration: draft.balloon.duration };
    else if (key === "decibel") cfg = { duration: draft.decibel.duration };
    else if (key === "ox") cfg = { question: draft.ox.question, answer: draft.ox.answer };
    else if (key === "chosung") cfg = { chosung: draft.chosung.chosung, hint: draft.chosung.hint, answer: draft.chosung.answer };
    rt.rpc("game:start", { game: key, config: cfg }).then(function (res) {
      if (!res.ok) toast(res.message || "게임을 시작하지 못했어요.", "err");
    }).catch(function (e) { toast(e.message, "err"); });
  }

  // ------------------------------------------------------------------ live ticker
  function remoteTick() {
    if (!state) return;
    updateNowAndButtons();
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
