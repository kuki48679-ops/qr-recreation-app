/* 🎮 MC 송명인 QR 레크리에이션 — shared browser utilities */
(function () {
  "use strict";

  const TEAM_NAMES = { A: "레드팀", B: "블루팀" };
  const GAMES = [
    { key: "clicker", icon: "⚡", name: "터치터치", tag: "스피드", desc: "10초·30초 동안 제한 없이 연타! 난이도 하(고정)·중(이동 타깃)·상(작은 타깃+💣 폭탄)!", help: "호스트가 고른 난이도에 따라 고정 버튼(하) · 움직이는 타깃(중·기본) · 작은 타깃+💣 폭탄(상)을 한 손가락으로 연타하세요! 시간 안에 터치 수는 999 제한 없이 계속 올라가요!", color: "#facc15" },
    { key: "ox", icon: "⭕❌", name: "OX 퀴즈", tag: "퀴즈", desc: "난이도 하/중/상 10문제 세트 · 10초 타이머 · 자동 다음 문제! 먼저 누른 순서대로 150/120/100/80P!", help: "카테고리와 난이도(전체/하/중/상)를 고르면 10문제 세트가 자동 출제! 문제를 읽고 O 또는 X를 빠르게 선택하세요. 먼저 정답을 누른 순서대로 1번째 +150P · 2번째 +120P · 3번째 +100P · 4번째 이후 +80P · 오답/미응답 0P — 탈락 없이 1~5등을 노려요!", color: "#38bdf8" },
    { key: "chosung", icon: "🔤", name: "초성 퀴즈", tag: "퀴즈", desc: "동물·과일·음식·나라·영화·사물 카테고리 × 난이도 하/중/상! 10문제 세트로 초성 포인트를 쌓아요!", help: "카테고리와 난이도(전체/하/중/상)를 고르면 10문제 세트가 자동 출제! 초성과 힌트를 보고 정답을 입력하세요. 빠른 정답 순으로 1위 +150P · 2위 +120P · 3위 +100P · 그 외 정답 +80P!", color: "#fb923c" },
    { key: "lucky", icon: "🎲", name: "럭키 드로우", tag: "추첨", desc: "접속자 중 추첨으로 행운의 주인공을 뽑아요!", help: "참가자의 입장명이 적힌 로또 공이 추첨기에서 섞이고, 당첨 공이 하나씩 배출됩니다. 당첨 공의 주인공이 바로 당첨!", color: "#c084fc" },
    { key: "balloon", icon: "🎈", name: "풍선 터뜨리기", tag: "협동", desc: "제한 시간 안에 펌프질! 100% 도달 시 팡! 시간 설정 가능.", help: "펌프질 버튼을 눌러 풍선 압력을 100%로 만들거나, 제한 시간 안에 가장 많이 펌프질하세요!", color: "#f472b6" },
    { key: "reaction", icon: "⏱️", name: "눈감고 10초", tag: "감각", desc: "타이머가 3초 후 사라져요. 10.00초에 가장 가까운 승리!", help: "처음 3초 동안 타이머를 본 뒤 사라집니다. 시작부터 10.00초라고 생각될 때 STOP을 누르세요!", color: "#2dd4bf" },
    { key: "stroop", icon: "🎨", name: "색깔 눈치 게임", tag: "집중", desc: "난이도 하(4색·6문제)·중(6색·8문제)·상(8색·10문제)! 글자 뜻이 아니라 글자 색과 같은 버튼을 빠르게!", help: "글자의 뜻에 속지 말고, 글자가 칠해진 '색'과 같은 색 버튼을 빠르게 누르세요! 난이도는 호스트가 하/중/상 중에 고르며, 완주 시간 + 오답 페널티로 1~5등을 정해요!", color: "#f87171" },
    { key: "race", icon: "🏃", name: "경품 달리기 추첨", tag: "추첨", desc: "참가자들이 트랙을 달려 먼저 결승선을 통과한 1~5등!", help: "트랙 위의 내 이름을 찾아 응원하세요! 먼저 결승선을 통과한 상위 5명(1~5등)이 결과에 표시됩니다.", color: "#4ade80" },
    { key: "dog", icon: "🐶", name: "강아지 부르기", tag: "소리", desc: "마이크 데시벨로 강아지를 부르거나 버튼 연타로 도전!", help: "마이크를 켜고 강아지를 크게 부르거나, 조용한 곳에서는 멍멍 버튼을 연타하세요!", color: "#fbbf24" },
    { key: "kart", icon: "🏎️", name: "팀 카트 레이스", tag: "팀전", desc: "좌·우 3레인에서 부스터와 장애물을 피해 결승선까지!", help: "좌/우 버튼으로 3개 레인을 달리며 부스터를 줍고 장애물을 피하세요! 🚀 부스터는 3.5초마다 충전!", color: "#60a5fa" },
    { key: "snowball", icon: "❄️", name: "눈싸움", tag: "타이밍", desc: "꾹 눌러 충전하고 발사! 움직이는 골든존에 맞히면 슈퍼 눈덩이!", help: "버튼을 꾹 눌러 힘을 충전하고 손을 떼어 발사! 움직이는 골든존(±4)에 맞히면 슈퍼 눈덩이!", color: "#a5f3fc" },
    { key: "bowling", icon: "🎳", name: "볼링", tag: "스와이프", desc: "3프레임 스와이프/터치 볼링으로 핀을 무너뜨려라!", help: "레인을 위로 스와이프! 좌우 각도와 힘이 핀을 쓰러뜨립니다. 3프레임 동안 최다 핀을 노리세요!", color: "#fdba74" },
    { key: "decibel", icon: "📢", name: "데시벨 배틀", tag: "소리", desc: "마이크로 가장 큰 소리를 내어 최고 데시벨 Top 5에 도전! 120 dB 상한 없이 계속 올라가요!", help: "마이크를 켜고 가장 큰 소리를 질러 최고 dB를 기록하세요! 120 dB에서 멈추지 않고 계속 올라가며, 최고 데시벨 Top 5가 시상!", color: "#e879f9" },
    { key: "minority", icon: "🤔", name: "소수결 눈치게임", tag: "눈치", desc: "A vs B 두 선택 중 소수가 고른 쪽이 승리! 5·7·10문제 세트 · 소수파 +100P · 동점 전원 +50P!", help: "질문을 보고 A 또는 B 중 더 눈치 있는 선택을 고르세요! 타이머가 끝나기 전까지 자유롭게 바꿀 수 있고, 선택 현황은 공개 때 한꺼번에 보여요. 적은 쪽(소수파)을 고른 사람만 +100P · 정확히 동점이면 전원 +50P · 전원 같은 선택이면 0P!", color: "#c084fc" },
    { key: "shake", icon: "🥤", name: "폰 흔들기 배틀", tag: "흔들기", desc: "폰을 흔들어 점수를! 10·15·30초 · 난이도 하(자유)·중(타이밍)·상(스피드+피버)!", help: "폰을 흔들면 점수가 올라요! 하: 언제든 +1 · 중: 🟢 지금 흔들어!일 때만 +1 (🟡 잠깐 멈춰!는 0) · 상: 🟢 +1 · ⚡ 피버 +2 · 🔴 멈춰!에서 흔들면 −2! 센서가 안 되면 화면의 [🥤 흔들기!] 버튼으로 똑같이 참여!", color: "#34d399" },
  ];
  const GAME_MAP = {};
  GAMES.forEach(function (g) { GAME_MAP[g.key] = g; });

  function teamName(t) { return TEAM_NAMES[t] || "개인"; }
  function teamClass(t) { return t === "B" ? "team-b" : "team-a"; }

  function escapeHtml(v) {
    return String(v == null ? "" : v)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  function formatClock(date) {
    const d = date || new Date();
    return d.toLocaleTimeString("ko-KR", { hour12: false, hour: "2-digit", minute: "2-digit", second: "2-digit" });
  }

  function formatSec(totalSec) {
    const s = Math.max(0, Math.ceil(totalSec));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return m > 0 ? `${m}:${String(r).padStart(2, "0")}` : `${r}초`;
  }

  function formatSecPrecise(totalSec, digits) {
    if (totalSec < 0) totalSec = 0;
    return totalSec.toFixed(digits == null ? 2 : digits) + "초";
  }

  function normalizeNickname(name) {
    return String(name || "").replace(/\s+/g, " ").trim().slice(0, 12);
  }

  function getOrCreateClientId() {
    try {
      let id = localStorage.getItem("qrrec_client_id");
      if (!id || id.length < 8) {
        id = "c-" + (crypto.randomUUID ? crypto.randomUUID().replace(/-/g, "") : Date.now().toString(36) + Math.random().toString(36).slice(2, 12));
        localStorage.setItem("qrrec_client_id", id);
      }
      return id;
    } catch (e) {
      return "c-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 12);
    }
  }

  function joinUrl() {
    return location.origin + "/join";
  }

  function qrUrl(text, cacheBust) {
    return "/api/qr.png?text=" + encodeURIComponent(text) + (cacheBust ? "&_=" + Date.now() : "");
  }

  /* 10 bowling pins arranged 1-2-3-4 (front to back) */
  function pinDeckHtml(remaining, extraClass) {
    const rem = new Set((remaining || []).map(Number));
    const rows = [[0], [1, 2], [3, 4, 5], [6, 7, 8, 9]];
    let html = `<div class="pin-deck ${extraClass || ""}">`;
    rows.forEach(function (row) {
      html += '<div class="pin-row">';
      row.forEach(function (idx) {
        const standing = rem.has(idx);
        html += `<span class="pin ${standing ? "pin-up" : "pin-down"}" data-pin="${idx}"></span>`;
      });
      html += "</div>";
    });
    html += "</div>";
    return html;
  }

  function placementText(place) {
    const n = Number(place);
    return n + "위";
  }

  const LOTTO_COLORS = [
    { bg: "#f6c90e", fg: "#211800", ring: "#fff3a8", line: "rgba(255,255,255,0.96)" },
    { bg: "#2f7df6", fg: "#ffffff", ring: "#b7d4ff", line: "rgba(10,22,64,0.95)" },
    { bg: "#ff5a6e", fg: "#ffffff", ring: "#ffc2ca", line: "rgba(74,10,20,0.95)" },
    { bg: "#2f3b4c", fg: "#ffffff", ring: "#9ca9bd", line: "rgba(6,10,22,0.95)" },
    { bg: "#28b463", fg: "#ffffff", ring: "#a9f0c4", line: "rgba(8,56,30,0.95)" },
    { bg: "#ff8a2f", fg: "#2a1300", ring: "#ffd0a6", line: "rgba(255,255,255,0.96)" },
    { bg: "#9b5de5", fg: "#ffffff", ring: "#d8bfff", line: "rgba(38,14,78,0.95)" },
    { bg: "#18b8d4", fg: "#03202a", ring: "#a6efff", line: "rgba(255,255,255,0.96)" },
  ];
  function lottoColor(n) {
    const num = Math.max(1, Math.abs(Number(n) || 1));
    return LOTTO_COLORS[(num - 1) % LOTTO_COLORS.length];
  }
  function lottoBallHtml(n, cls, label) {
    const c = lottoColor(n);
    return `<span class="lotto-ball ${cls || ""}" style="--ball-bg:${c.bg};--ball-fg:${c.fg};--ball-ring:${c.ring}">${escapeHtml(label != null ? label : "#" + n)}</span>`;
  }
  // Entry-name ball: the participant's nickname is the centerpiece inside the lotto ball.
  // `size` is any CSS length (e.g. "clamp(86px, 8.4vw, 128px)"); the font size scales from it.
  function lottoNameMetrics(name) {
    const len = Array.from(String(name == null ? "" : name).trim()).length || 1;
    if (len <= 2) return { ratio: 0.37, wrap: false };
    if (len === 3) return { ratio: 0.28, wrap: false };
    if (len === 4) return { ratio: 0.22, wrap: false };
    if (len === 5) return { ratio: 0.175, wrap: false };
    if (len === 6) return { ratio: 0.145, wrap: false };
    if (len <= 9) return { ratio: 0.19, wrap: true };
    if (len <= 12) return { ratio: 0.16, wrap: true };
    return { ratio: 0.125, wrap: true };
  }
  function lottoNameBallHtml(n, name, cls, size) {
    const c = lottoColor(n);
    const label = String(name == null ? "" : name).trim() || "?";
    const m = lottoNameMetrics(label);
    const sizeCss = size || "64px";
    return `<span class="lotto-ball name${m.wrap ? " wrap" : ""} ${cls || ""}" title="${escapeHtml(label)}" style="--ball-bg:${c.bg};--ball-fg:${c.fg};--ball-ring:${c.ring};--ball-size:${sizeCss};--fs-ratio:${m.ratio}"><span class="lbn-in">${escapeHtml(label)}</span></span>`;
  }

  function getTeamColors() {
    return { A: "#ff4d6d", B: "#3b9dff" };
  }

  function toast(text, kind, ms) {
    let host = document.getElementById("toast");
    if (!host) {
      host = document.createElement("div");
      host.id = "toast";
      host.className = "toast-host";
      document.body.appendChild(host);
    }
    const el = document.createElement("div");
    el.className = "toast " + (kind || "info");
    el.textContent = text;
    host.appendChild(el);
    requestAnimationFrame(() => el.classList.add("show"));
    setTimeout(() => {
      el.classList.remove("show");
      setTimeout(() => el.remove(), 260);
    }, ms || 2600);
  }

  async function copyText(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (e) { /* fallback */ }
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      return ok;
    } catch (e) { return false; }
  }

  /* ------------------------------------------------------------------ WebSocket RPC client */
  class RT {
    constructor() {
      this.ws = null;
      this.connected = false;
      this._id = 0;
      this._pending = new Map();
      this._handlers = new Map();
      this._opts = null;
      this._reconnectTimer = null;
      this._manualClose = false;
      this._retry = 0;
      this._everOpened = false;
    }

    on(type, fn) {
      if (!this._handlers.has(type)) this._handlers.set(type, []);
      this._handlers.get(type).push(fn);
      return this;
    }

    _emit(type, data) {
      const fns = this._handlers.get(type);
      if (!fns) return;
      fns.forEach(function (fn) {
        try { fn(data); } catch (e) { console.error("handler", type, e); }
      });
    }

    connect(opts) {
      this._opts = Object.assign({ role: "audience", pin: "" }, opts || {});
      this._manualClose = false;
      return new Promise((resolve, reject) => {
        this._open(resolve, reject);
      });
    }

    _open(resolve, reject) {
      const opts = this._opts;
      const proto = location.protocol === "https:" ? "wss:" : "ws:";
      let url = `${proto}//${location.host}/ws?role=${encodeURIComponent(opts.role || "audience")}`;
      if (opts.pin) url += `&pin=${encodeURIComponent(opts.pin)}`;
      let ws;
      try { ws = new WebSocket(url); } catch (e) { reject(e); return; }
      this.ws = ws;
      let settled = false;

      ws.onopen = () => {
        this.connected = true;
        this._retry = 0;
        this._emit("connection", { connected: true, reconnected: this._everOpened });
        this._everOpened = true;
        // flush queued notifications
        const q = this._queue || [];
        this._queue = [];
        q.forEach((s) => { try { ws.send(s); } catch (e) {} });
        if (!settled) { settled = true; resolve(); }
      };

      ws.onmessage = (ev) => {
        let msg;
        try { msg = JSON.parse(ev.data); } catch (e) { return; }
        if (!msg || typeof msg !== "object") return;
        // 서버 하트비트(앱 레벨 ping) — 즉시 pong으로 응답해 끊긴 연결과 구분한다.
        if (msg.type === "ping") {
          try { ws.send(JSON.stringify({ type: "pong", at: Date.now() })); } catch (e) {}
          return;
        }
        if (msg.type === "ack" && msg.reqId != null) {
          const p = this._pending.get(msg.reqId);
          if (p) {
            this._pending.delete(msg.reqId);
            clearTimeout(p.timer);
            p.resolve(msg);
          }
          return;
        }
        this._emit(msg.type, msg);
      };

      ws.onerror = () => { /* onclose follows */ };

      ws.onclose = (ev) => {
        this.connected = false;
        this._emit("connection", { connected: false, code: ev.code });
        if (!settled) { settled = true; reject(new Error("connection closed")); }
        // reject all pending RPCs
        for (const [id, p] of this._pending) {
          clearTimeout(p.timer);
          p.reject(new Error("연결이 끊어졌어요."));
        }
        this._pending.clear();
        if (this._manualClose || !this._opts || this._opts.autoReconnect === false) return;
        // Auth failures (e.g. wrong remote PIN) must not loop.
        if (ev.code === 4401) {
          this._emit("auth:fail", { code: ev.code });
          return;
        }
        clearTimeout(this._reconnectTimer);
        const delay = Math.min(4000, 500 + this._retry * 650);
        this._retry += 1;
        this._reconnectTimer = setTimeout(() => { this._open(null, null); }, delay);
      };
    }

    close() {
      this._manualClose = true;
      clearTimeout(this._reconnectTimer);
      if (this.ws) { try { this.ws.close(); } catch (e) {} }
    }

    sendRaw(obj) {
      const text = JSON.stringify(obj);
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(text);
        return true;
      }
      if (!this._queue) this._queue = [];
      if (this._queue.length < 40) this._queue.push(text);
      return false;
    }

    rpc(type, payload, timeoutMs) {
      return new Promise((resolve, reject) => {
        if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
          reject(new Error("서버에 연결되어 있지 않아요."));
          return;
        }
        const reqId = "r" + (++this._id) + "-" + Date.now().toString(36);
        const timer = setTimeout(() => {
          this._pending.delete(reqId);
          reject(new Error("응답 시간이 초과되었어요."));
        }, timeoutMs || 7000);
        this._pending.set(reqId, { resolve, reject, timer });
        this.ws.send(JSON.stringify(Object.assign({}, payload || {}, { type, reqId })));
      });
    }

    notify(type, payload) {
      this.sendRaw(Object.assign({}, payload || {}, { type }));
    }
  }

  /* ------------------------------------------------------------------ arcade emoji wallpaper */
  const ARCADE_BG_EMOJIS = ["🕹️", "👾", "🎮", "🪙", "⭐", "⚡", "🏆", "🎲"];
  function mountArcadeBackdrop() {
    if (typeof document === "undefined" || !document.body || document.getElementById("arcadeBg")) return;
    const layer = document.createElement("div");
    layer.id = "arcadeBg";
    layer.className = "arcade-bg";
    layer.setAttribute("aria-hidden", "true");
    const cols = 9, rows = 7;
    let seed = 20261221;
    function rnd() { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; }
    let html = "";
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const emoji = ARCADE_BG_EMOJIS[Math.floor(rnd() * ARCADE_BG_EMOJIS.length)];
        const x = ((c + 0.5 + (rnd() - 0.5) * 0.85) / cols) * 100;
        const y = ((r + 0.5 + (rnd() - 0.5) * 0.85) / rows) * 100;
        const size = 30 + Math.round(rnd() * 42);
        const op = (0.12 + rnd() * 0.05).toFixed(2);
        const delay = (rnd() * 9).toFixed(2);
        const dur = (7 + rnd() * 7).toFixed(2);
        const rot = Math.round((rnd() - 0.5) * 36);
        html += `<span class="ab-emoji" style="left:${x.toFixed(1)}%;top:${y.toFixed(1)}%;font-size:${size}px;--ab-op:${op};--ab-rot:${rot}deg;--ab-dur:${dur}s;animation-delay:-${delay}s">${emoji}</span>`;
      }
    }
    layer.innerHTML = html;
    document.body.insertBefore(layer, document.body.firstChild);
  }

  // Extra arcade wallpaper layer inside the /host big stage (behind stage content, below QR/text).
  function mountStageArcadeBackdrop() {
    const stage = document.querySelector(".stage-wrap");
    if (!stage || stage.querySelector(".arcade-bg-stage")) return;
    const layer = document.createElement("div");
    layer.className = "arcade-bg arcade-bg-stage";
    layer.setAttribute("aria-hidden", "true");
    const cols = 5, rows = 4;
    let seed = 77123;
    function rnd() { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; }
    let html = "";
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const emoji = ARCADE_BG_EMOJIS[Math.floor(rnd() * ARCADE_BG_EMOJIS.length)];
        const x = ((c + 0.5 + (rnd() - 0.5) * 0.8) / cols) * 100;
        const y = ((r + 0.5 + (rnd() - 0.5) * 0.8) / rows) * 100;
        const size = 46 + Math.round(rnd() * 66);
        const op = (0.10 + rnd() * 0.06).toFixed(2);
        const delay = (rnd() * 9).toFixed(2);
        const dur = (8 + rnd() * 8).toFixed(2);
        const rot = Math.round((rnd() - 0.5) * 30);
        html += `<span class="ab-emoji" style="left:${x.toFixed(1)}%;top:${y.toFixed(1)}%;font-size:${size}px;--ab-op:${op};--ab-rot:${rot}deg;--ab-dur:${dur}s;animation-delay:-${delay}s">${emoji}</span>`;
      }
    }
    layer.innerHTML = html;
    stage.insertBefore(layer, stage.firstChild);
  }

  function mountAllArcadeBackdrops() {
    mountArcadeBackdrop();
    mountStageArcadeBackdrop();
  }

  window.QRRec = {
    TEAM_NAMES, GAMES, GAME_MAP, teamName, teamClass, escapeHtml, formatClock, formatSec, formatSecPrecise,
    normalizeNickname, getOrCreateClientId, joinUrl, qrUrl, pinDeckHtml, placementText,
    getTeamColors, toast, copyText, RT, LOTTO_COLORS, lottoColor, lottoBallHtml, lottoNameMetrics, lottoNameBallHtml,
    ARCADE_BG_EMOJIS, mountArcadeBackdrop, mountStageArcadeBackdrop, mountAllArcadeBackdrops,
  };

  if (typeof document !== "undefined" && document.body) mountAllArcadeBackdrops();
  else if (typeof document !== "undefined") document.addEventListener("DOMContentLoaded", mountAllArcadeBackdrops);
})();
