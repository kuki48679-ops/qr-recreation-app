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
    clicker: { duration: 10 },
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
    rmLiveSection: $("rmLiveSection"), rmLiveBadge: $("rmLiveBadge"), rmLiveIcon: $("rmLiveIcon"),
    rmLiveGame: $("rmLiveGame"), rmLiveTimer: $("rmLiveTimer"), rmLiveBarFill: $("rmLiveBarFill"),
    rmLiveNote: $("rmLiveNote"), rmLiveChips: $("rmLiveChips"), rmLiveExtra: $("rmLiveExtra"),
    rmRoundMeta: $("rmRoundMeta"), rmRoundResults: $("rmRoundResults"), rmRoundSummary: $("rmRoundSummary"),
  };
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
    updateLivePanel();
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
    els.rmLbMeta.textContent = "개인전 · 1~5등";
    const entries = lb.entries.slice(0, 5);
    els.rmLeaderboard.innerHTML = entries.length ? entries.map(function (e) {
      return `<div class="rlb-row ${e.rank <= 3 ? "top" + e.rank : ""}">
        <span class="rlb-rank">${e.rank}</span>
        <span class="rlb-name">${e.demo ? "🤖 " : ""}${escapeHtml(e.name)}${state.mode === "team" ? ` <span class="muted small">${teamName(e.team)}</span>` : ""}</span>
        <span class="rlb-score">${e.score}점</span>
      </div>`;
    }).join("") : `<div class="empty-note">아직 참가자가 없어요.<br>🤖 시연 참가자를 켜면 바로 테스트할 수 있어요!</div>`;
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
      map[w.clientId] = { order: i + 1, points: Number(w.points) || 0, data: w };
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
      points: opts.points || 0,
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
        { l: "최고 클릭", v: max + "회", tone: "yellow" },
        { l: "총 클릭", v: total + "회" },
        { l: "참가", v: list.length + "명" },
      ];
      out.rows = list.slice(0, 5).map(function (x) {
        const w = wm[x.clientId];
        return mkRow(x.clientId, pm, x.count + "회", {
          name: x.name, team: x.team, bar: max ? (x.count / max) * 100 : 0,
          winner: !!w, points: w ? w.points : 0,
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
      if (sum > 0) {
        out.extraHtml = `<div class="rl-split">
          <div class="rl-split-bar"><span style="width:${Math.round(o / sum * 100)}%"></span></div>
          <div class="rl-split-cap"><span>⭕ O ${o}표</span><span>❌ X ${x}표</span></div>
        </div>`;
      }
      if (r.revealed || isEnded) {
        out.rows = (r.winners || []).slice(0, 5).map(function (w) {
          return mkRow(w.clientId, pm, (w.choice === "X" ? "❌" : "⭕") + " 정답", {
            name: w.name, team: w.team, winner: true, points: w.points,
          });
        });
        if (!out.rows.length) out.boardNote = "정답 보너스 당첨자가 없어요.";
      } else {
        out.boardNote = "⏳ 정답을 공개하면 빠른 정답 1~3등이 여기에 표시됩니다.";
      }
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
          name: p ? p.name : "참가자", team: p ? p.team : null, winner: !!w, points: w ? w.points : 0,
        });
      });
      if (!out.rows.length) {
        out.boardNote = isEnded ? "정답자가 없어요." : ((r.submittedCount || 0) > 0 ? `아직 정답자가 없어요 · 제출 ${r.submittedCount}명` : "아직 제출한 참가자가 없어요.");
      }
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
        return `<span class="rl-lotto-item">${Q.lottoBallHtml(w.drawNumber != null ? w.drawNumber : "?", "sm")}<b>${escapeHtml(w.name)}</b><span class="rl-lotto-pts">+${w.points || 200}점</span></span>`;
      }).join("")}</div>` : "";
      out.rows = revealed.slice(0, 5).map(function (w) {
        return mkRow(w.clientId, pm, "#" + (w.drawNumber != null ? w.drawNumber : "?") + "번 공", {
          name: w.name, team: w.team, winner: true, points: w.points || 200,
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
          winner: !!w, points: w ? w.points : 0,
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
          name: x.name, team: x.team, winner: !!w, points: w ? w.points : 0,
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
        { l: "완주", v: finishedN + "명", tone: finishedN ? "cyan" : "" },
        { l: "최고", v: maxProg + "/" + total + "문제", tone: "yellow" },
        { l: "총 오답", v: wrongN + "회" },
      ];
      out.rows = list.slice(0, 5).map(function (x) {
        const w = wm[x.clientId];
        const metric = (x.finished && x.finishMs) ? `${(x.finishMs / 1000).toFixed(2)}초 완주` : `${x.progress || 0}/${total}문제${x.wrong ? ` · 오답 ${x.wrong}` : ""}`;
        return mkRow(x.clientId, pm, metric, {
          name: x.name, team: x.team, bar: total ? ((x.progress || 0) / total) * 100 : 0,
          winner: !!w, points: w ? w.points : 0,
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
          return mkRow(w.clientId, pm, "🏁 결승선 통과", { name: w.name, team: w.team, winner: true, points: w.points || 0 });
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
          name: x.name, team: x.team, bar: x.level, winner: !!w, points: w ? w.points : 0,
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
          name: x.name, team: x.team, bar: x.progress, winner: !!w, points: w ? w.points : 0,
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
          winner: !!w, points: w ? w.points : 0,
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
          winner: !!w, points: w ? w.points : 0,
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
          name: x.name, team: x.team, bar: x.peak > 0 ? Math.max(2, Math.min(100, ((x.peak - 30) / 90) * 100)) : 0,
          winner: !!w, points: w ? w.points : 0,
        });
      });
      if (!out.rows.length) out.boardNote = "참가자가 없어요.";
      else if (!(top && top.peak > 0)) out.boardNote = "아직 소리 기록이 없어요 — 마이크나 버튼으로 소리쳐 보세요!";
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
          ${row.winner && row.points ? `<span class="rrl-pts">🏆 +${row.points}점</span>` : ""}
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
      html += `<label class="field-label">⚡ 터치터치 시간 <b id="rmClickerDurLabel" style="color:var(--yellow)">${draft.clicker.duration}초</b></label>` + durationHtml("rmClickerDur", [10, 30], draft.clicker.duration, 5, 180) +
        `<div class="config-note"><b>10초·30초</b> 프리셋을 누르거나 5~180초 직접 입력! 가장 많이 누른 상위 ${state ? state.config.winnerCount : 1}명에게 100/60/40점.</div>`;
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

    if (key === "clicker") bindDuration("rmClickerDur", draft.clicker, 5, 180, "rmClickerDurLabel");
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
    updateLivePanel();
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
