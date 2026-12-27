#!/usr/bin/env python3
"""Browser-level UI smoke test using Playwright (optional dev dependency).

Runs headless Chromium against a temporary local server and checks the real
/host, /remote, and /join pages together: console errors, demo participants,
balloon 15/20/30/40/60 presets, unsynced countdown DOM, lucky lotto canvas/tray,
OX/clicker/decibel audience controllers, score-free round results, and remote ↔ host sync.
"""
from __future__ import annotations

import json
import os
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
PORT = int(os.environ.get("UI_TEST_PORT", "8796"))
BASE = f"http://127.0.0.1:{PORT}"
SHOTS = ROOT / "screenshots"
SHOTS.mkdir(exist_ok=True)


def wait_server():
    for _ in range(80):
        time.sleep(0.15)
        try:
            with urllib.request.urlopen(BASE + "/api/health", timeout=1) as r:
                if r.status == 200:
                    return
        except Exception:
            pass
    raise RuntimeError("server did not start")


def attach_errors(page, name, errors):
    page.on("pageerror", lambda exc: errors.append(f"[{name}] PAGEERROR: {exc}"))
    def on_console(msg):
        if msg.type == "error":
            text = msg.text
            if "favicon" in text.lower():
                return
            errors.append(f"[{name}] CONSOLE ERROR: {text}")
    page.on("console", on_console)


def host_settings_open(host):
    if not host.evaluate("document.body.classList.contains('settings-open')"):
        host.click("#btnSettings")
        host.wait_for_function("document.body.classList.contains('settings-open')", timeout=2500)


def host_settings_close(host):
    if host.evaluate("document.body.classList.contains('settings-open')"):
        host.click("#btnSettingsClose")
        host.wait_for_function("!document.body.classList.contains('settings-open')", timeout=2500)


def reveal_if_playing(host, remote):
    """아직 진행 중이면 리모컨 '정답 공개'를 누름 (데모 봇 전원 응답으로 이미 자동 공개된 경우는 건너뜀)"""
    if host.evaluate("!!document.querySelector('.game-stage.gs-ended')"):
        return
    remote.evaluate("() => { const b = document.getElementById('rmRevealBtn'); if (b && !b.disabled) b.click(); }")


def host_pick_game(host, key):
    """🎮 게임 선택 모달에서 게임 선택 → 모달 닫힘 + ⚙️ 설정 드로어 열림"""
    host.click("#btnGameSelect")
    host.wait_for_selector("#gameSelectModal:not(.hidden)", timeout=2500)
    host.click(f'#gameSelectModal .game-card[data-game="{key}"]')
    host.wait_for_selector("#gameSelectModal", state="hidden", timeout=3000)
    host.wait_for_function("document.body.classList.contains('settings-open')", timeout=2500)


def host_stage_fit(page, sel):
    """무대(.stage-wrap) 안에 sel 블록과 자식들이 잘리지 않고 들어오는지 확인"""
    return page.evaluate("""(sel) => {
      const stage = document.querySelector('.stage-wrap'); const sr = stage.getBoundingClientRect();
      const root = document.querySelector(sel);
      if (!root) return null;
      const r = root.getBoundingClientRect();
      const out = [];
      root.querySelectorAll('*').forEach(e => { const q = e.getBoundingClientRect(); if (q.width > 0 && q.height > 0 && (q.top < sr.top - 1 || q.bottom > sr.bottom + 1 || q.left < sr.left - 1 || q.right > sr.right + 1)) out.push((e.id || e.className || e.tagName) + ':' + Math.round(q.top) + '-' + Math.round(q.bottom)); });
      return { inside: r.top >= sr.top - 1 && r.bottom <= sr.bottom + 1 && r.left >= sr.left - 1 && r.right <= sr.right + 1, out: out.slice(0, 8), sh: root.scrollHeight, ch: root.clientHeight };
    }""", sel)




# ---------------------------------------------------------------------------
# ⭕❌ OX 화면 맞춤(클리핑) 검증 헬퍼 — /host · /join · /remote
# ---------------------------------------------------------------------------
OX_HOST_FIT_JS = """() => {
  const rect = el => { if (!el) return null; const r = el.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, w: r.width, h: r.height }; };
  const stage = document.querySelector('.stage-wrap');
  const sr = stage.getBoundingClientRect();
  const q = document.querySelector('.ox-question');
  const body = document.querySelector('.gs-body');
  const center = document.querySelector('.gs-ox-center');
  const timer = document.querySelector('.gs-timer');
  const grid = document.querySelector('.ox-grid');
  const sides = Array.from(document.querySelectorAll('.ox-side')).map(rect);
  const deckBadge = document.querySelector('.ox-deck-badge');
  const rank = document.querySelector('#gsOxRankBoard');
  const expl = document.querySelector('.ox-explain-box');
  const out = [];
  document.querySelectorAll('.game-stage .gs-ox-center *').forEach(e => {
    const r = e.getBoundingClientRect();
    if (r.width > 0 && r.height > 0 && (r.top < sr.top - 1 || r.bottom > sr.bottom + 1 || r.left < sr.left - 1 || r.right > sr.right + 1)) {
      out.push((e.className || e.tagName) + ':' + Math.round(r.top) + '-' + Math.round(r.bottom));
    }
  });
  return {
    vw: innerWidth, vh: innerHeight, stage: rect(stage),
    q: rect(q), qText: q ? q.textContent : '', qScroll: q ? [q.scrollHeight, q.clientHeight] : null,
    bodyScroll: body ? [body.scrollHeight, body.clientHeight] : null,
    centerScroll: center ? [center.scrollHeight, center.clientHeight] : null,
    timer: rect(timer), grid: rect(grid), sides, deck: deckBadge ? rect(deckBadge) : null,
    rank: rank ? rect(rank) : null, expl: expl ? rect(expl) : null,
    ended: !!document.querySelector('.game-stage.gs-ended'), out,
  };
}"""

OX_AUD_FIT_JS = """() => {
  const rect = el => { if (!el) return null; const r = el.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, w: r.width, h: r.height }; };
  const q = document.getElementById('audOxQuestion');
  const card = document.querySelector('.ctrl-card');
  return {
    vw: innerWidth, vh: innerHeight, sw: document.documentElement.scrollWidth,
    gameMode: document.body.classList.contains('aud-game-mode'),
    cardScroll: card ? [card.scrollHeight, card.clientHeight] : null,
    q: rect(q), qText: q ? q.textContent : '', qScroll: q ? [q.scrollHeight, q.clientHeight] : null,
    O: rect(document.getElementById('btnOxO')), X: rect(document.getElementById('btnOxX')),
    pts: rect(document.getElementById('audOxPointsBar')), rule: rect(document.querySelector('.aud-ox-point-rule')),
    msg: rect(document.getElementById('audOxMsg')),
  };
}"""

OX_REMOTE_FIT_JS = """() => {
  const rect = el => { if (!el) return null; const r = el.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, w: r.width, h: r.height }; };
  const s = document.getElementById('rmMiniStage');
  const q = s ? s.querySelector('.rms-ox-q') : null;
  const f = document.getElementById('rmForceNext');
  return {
    vw: innerWidth, vh: innerHeight, sw: document.documentElement.scrollWidth,
    stage: rect(s), stageScroll: s ? [s.scrollHeight, s.clientHeight] : null,
    q: rect(q), qText: q ? q.innerText : '', qScroll: q ? [q.scrollHeight, q.clientHeight] : null,
    forceNext: rect(f), forceDisplay: f ? getComputedStyle(f).display : null,
  };
}"""


def assert_ox_host_fit(host, vw, vh, q_text, phase):
    m = host.evaluate(OX_HOST_FIT_JS)
    tag = f"/host {vw}x{vh} {phase}"
    assert m["vw"] == vw and m["vh"] == vh, f"{tag}: viewport not applied: {m['vw']}x{m['vh']}"
    st = m["stage"]
    assert m["q"] is not None and m["qText"].strip() == q_text, f"{tag}: longest question text mismatch: {m['qText']!r}"
    boxes = [("question", m["q"]), ("timer", m["timer"]), ("ox-grid", m["grid"]), ("deck-badge", m["deck"]), ("rank-board", m["rank"])]
    boxes += [(f"ox-side{i}", b) for i, b in enumerate(m["sides"])]
    if phase == "ended":
        boxes.append(("explain", m["expl"]))
    for name, b in boxes:
        assert b is not None and b["w"] > 0 and b["h"] > 0, f"{tag}: {name} not rendered: {b}"
        assert b["top"] >= st["top"] - 1 and b["bottom"] <= st["bottom"] + 1, f"{tag}: {name} clipped outside stage: {b} vs stage {st}"
        assert b["left"] >= st["left"] - 1 and b["right"] <= st["right"] + 1, f"{tag}: {name} clipped horizontally: {b} vs stage {st}"
    assert m["qScroll"][0] <= m["qScroll"][1] + 1, f"{tag}: question text inner overflow: {m['qScroll']}"
    assert m["bodyScroll"][0] <= m["bodyScroll"][1] + 1.5, f"{tag}: gs-body overflow (content clipped): {m['bodyScroll']}"
    assert m["centerScroll"][0] <= m["centerScroll"][1] + 1.5, f"{tag}: gs-ox-center overflow (question pushed off): {m['centerScroll']}"
    assert m["out"] == [], f"{tag}: elements clipped outside stage: {m['out'][:5]}"
    assert m["ended"] == (phase == "ended"), f"{tag}: unexpected phase (ended={m['ended']})"


def assert_ox_aud_fit(aud, vw, vh, q_text, phase):
    m = aud.evaluate(OX_AUD_FIT_JS)
    tag = f"/join {vw}x{vh} {phase}"
    assert m["vw"] == vw and m["vh"] == vh, f"{tag}: viewport not applied: {m['vw']}x{m['vh']}"
    assert m["sw"] <= m["vw"], f"{tag}: horizontal overflow: {m['sw']} > {m['vw']}"
    if phase == "playing":
        assert m["gameMode"], f"{tag}: audience should be in full-screen game mode"
        assert m["q"] is not None and m["qText"].strip() == q_text, f"{tag}: longest question text mismatch: {m['qText']!r}"
        assert m["q"]["top"] >= -1 and m["q"]["bottom"] <= vh + 1 and m["q"]["w"] > 0, f"{tag}: question clipped in viewport: {m['q']} (vh={vh})"
        assert m["qScroll"][0] <= m["qScroll"][1] + 1, f"{tag}: question text inner overflow: {m['qScroll']}"
        for name in ("O", "X"):
            b = m[name]
            assert b and b["w"] > 0 and b["top"] >= -1 and b["bottom"] <= vh + 1, f"{tag}: {name} button clipped: {b}"
        for name in ("msg", "pts", "rule"):
            b = m[name]
            assert b and b["w"] > 0 and b["bottom"] <= vh + 1, f"{tag}: {name} clipped below viewport: {b}"
        assert m["cardScroll"][0] <= m["cardScroll"][1] + 2, f"{tag}: audience stage needs scrolling (should fit without scroll): {m['cardScroll']}"
    else:
        assert not m["gameMode"], f"{tag}: audience should leave game mode after reveal"
        layout = aud.evaluate("""() => { const c = document.querySelector('.aud-result-card'); return c ? [c.scrollWidth, c.clientWidth] : null; }""")
        assert layout and layout[0] <= layout[1] + 1, f"{tag}: audience result card horizontal overflow: {layout}"
        assert aud.locator("#audMyRank").is_visible(), f"{tag}: audience own rank card missing after reveal"


def assert_ox_remote_fit(remote, vw, vh, q_text, phase):
    m = remote.evaluate(OX_REMOTE_FIT_JS)
    tag = f"/remote {vw}x{vh} {phase}"
    assert m["sw"] <= m["vw"], f"{tag}: horizontal overflow: {m['sw']} > {m['vw']}"
    st = m["stage"]
    assert st is not None and st["w"] > 0, f"{tag}: mini stage missing"
    assert m["q"] is not None and m["qText"].strip() == q_text, f"{tag}: mini-stage question mismatch: {m['qText']!r}"
    assert m["q"]["top"] >= st["top"] - 1 and m["q"]["bottom"] <= st["bottom"] + 1, f"{tag}: question clipped inside mini stage: {m['q']} vs {st}"
    assert m["q"]["left"] >= st["left"] - 1 and m["q"]["right"] <= st["right"] + 1, f"{tag}: question clipped horizontally in mini stage: {m['q']} vs {st}"
    assert m["qScroll"][0] <= m["qScroll"][1] + 1, f"{tag}: mini-stage question inner overflow: {m['qScroll']}"
    assert m["stageScroll"][0] <= m["stageScroll"][1] + 1, f"{tag}: mini stage overflow (hidden clipping): {m['stageScroll']}"
    assert m["forceNext"] is not None and m["forceNext"]["w"] > 0 and m["forceNext"]["h"] > 0 and m["forceDisplay"] != "none", f"{tag}: #rmForceNext should be visible while OX deck is active: {m['forceNext']}"


def main():
    proc = subprocess.Popen(
        [sys.executable, "-m", "uvicorn", "server:app", "--host", "127.0.0.1", "--port", str(PORT), "--log-level", "warning"],
        cwd=str(ROOT), stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True,
    )
    errors: list[str] = []
    try:
        wait_server()
        with sync_playwright() as pw:
            browser = pw.chromium.launch(headless=True, args=["--no-sandbox", "--disable-dev-shm-usage"])
            host_ctx = browser.new_context(viewport={"width": 1440, "height": 900}, locale="ko-KR")
            remote_ctx = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True, locale="ko-KR")
            aud_ctx = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True, locale="ko-KR")

            host = host_ctx.new_page()
            remote = remote_ctx.new_page()
            aud = aud_ctx.new_page()
            attach_errors(host, "host", errors)
            attach_errors(remote, "remote", errors)
            attach_errors(aud, "audience", errors)

            # 1. Host loads — 클린 무대 레이아웃 + 🎮 게임 선택 모달 + ⚙️ 설정 드로어
            host.goto(BASE + "/host", wait_until="load")
            host.wait_for_selector("#hostControlBar")
            host.wait_for_function("document.querySelector('#btnGameSelect').textContent.includes('게임 선택') && document.querySelector('#btnGameSelect').textContent.includes('15종')", timeout=3000)
            assert host.locator("#sidebar").is_hidden(), "host sidebar should be hidden by default (clean stage)"
            stage_box = host.locator(".stage-wrap").bounding_box()
            assert stage_box and stage_box["width"] >= 1440 - 60, f"stage should fill viewport width: {stage_box}"
            assert host.locator("#hcbGameName").inner_text() == "게임을 선택하세요"
            assert host.locator("#btnSettings").is_visible() and host.locator("#btnStart").is_visible() and host.locator("#btnDeselect").is_visible()
            # 🎮 전체 게임 선택 모달
            host.click("#btnGameSelect")
            host.wait_for_selector("#gameSelectModal:not(.hidden)", timeout=2500)
            assert host.locator("#gameSelectModal .game-card").count() == 15, "game select modal should list 15 games"
            assert "전체 게임 선택" in host.locator("#gameSelectModal .modal-head").inner_text()
            assert host.locator("#gameSelectModal .game-card .gc-desc").count() == 15, "each game card should show a description"
            assert all(len(t.strip()) > 0 for t in host.locator("#gameSelectModal .game-card .gc-desc").all_inner_texts()), "empty description in game modal"
            assert host.locator("#gameSelectModal .game-card .gc-ico").count() == 15
            host.screenshot(path=str(SHOTS / "host-game-select-modal.png"))
            # 모달에서 게임 선택 → 모달 닫힘 + ⚙️ 설정 드로어 열림
            host.click('#gameSelectModal .game-card[data-game="balloon"]')
            host.wait_for_selector("#gameSelectModal", state="hidden", timeout=3000)
            host.wait_for_function("document.body.classList.contains('settings-open')", timeout=2500)
            host.wait_for_function("document.querySelector('#configPanel').textContent.includes('풍선 제한 시간')", timeout=3000)
            assert host.locator("#hcbGameName").inner_text() == "풍선 터뜨리기" and host.locator("#hcbPhase").inner_text() == "대기 중"
            host_settings_close(host)
            host.wait_for_function("!document.body.classList.contains('settings-open')", timeout=2000)
            host.click("#btnGameSelect")
            host.wait_for_selector("#gameSelectModal:not(.hidden)", timeout=2500)
            assert host.locator('#gameSelectModal .game-card[data-game="balloon"].active').count() == 1, "modal should highlight the current game"
            host.click('#gameSelectModal [data-close="gameSelectModal"]')
            host.wait_for_selector("#gameSelectModal", state="hidden", timeout=2500)
            assert host.locator("#leaderboardList").count() == 0, "cumulative leaderboard card should be removed"
            assert host.locator("#btnResetScores").count() == 0, "score reset button should be removed"
            assert "실시간 순위" not in host.locator("body").inner_text(), "cumulative leaderboard title still present"
            assert "점수 초기화" not in host.locator("body").inner_text(), "점수 초기화 label still present"
            arcade_host = host.evaluate("""() => { const b = document.getElementById('arcadeBg'); if (!b) return null; const cs = getComputedStyle(b); return { count: b.querySelectorAll('.ab-emoji').length, pe: cs.pointerEvents, z: cs.zIndex, pos: cs.position, ticker: (document.querySelector('.arcade-ticker')?.innerText || '') }; }""")
            assert arcade_host and arcade_host["count"] >= 32 and arcade_host["pe"] == "none" and arcade_host["z"] == "0" and arcade_host["pos"] == "fixed", f"host arcade backdrop wrong: {arcade_host}"
            assert "INSERT COIN" in arcade_host["ticker"] and "PRESS START" in arcade_host["ticker"], f"host marquee missing: {arcade_host}"
            assert host.evaluate("document.querySelectorAll('.stage-wrap .arcade-bg-stage .ab-emoji').length") >= 16, "host stage arcade emoji layer missing"
            print("OK host loaded: clean stage (sidebar hidden) + 🎮 게임 선택 modal (15 games + descriptions) + ⚙️ 설정 드로어, arcade backdrop")

            # 2. Remote PIN login
            remote.goto(BASE + "/remote", wait_until="load")
            remote.wait_for_selector("#pinForm")
            remote.fill("#pinInput", "1234")
            remote.click("#pinForm button[type=submit]")
            remote.wait_for_selector("#remoteShell", state="visible", timeout=5000)
            remote.wait_for_selector(".remote-game-btn")
            assert remote.locator(".remote-game-btn").count() == 15, "remote should list 15 games"
            assert remote.locator("#rmLeaderboard").count() == 0 and remote.locator("#rmResetScores").count() == 0, "remote cumulative leaderboard/score reset should be removed"
            remote_body = remote.locator("body").inner_text()
            assert "전체 누적 순위" not in remote_body and "점수 초기화" not in remote_body, "remote still shows cumulative score UI"
            assert remote.locator("#rmLiveSection").count() == 1 and remote.locator("#rmRoundSection").count() == 1
            assert remote.locator("#rmParticipantsSection").count() == 1 and "전체 참가자 명단" in remote.locator("#rmParticipantsSection").inner_text()
            assert remote.locator("#rmMiniStageSection").is_hidden(), "remote 📺 라이브 플레잉 화면 should be hidden before a game starts"
            assert remote.evaluate("document.querySelectorAll('#arcadeBg .ab-emoji').length") >= 32, "remote arcade backdrop missing"
            print("OK remote PIN login + 15 games, participant roster section, mini stage hidden, arcade backdrop")

            # 3. Demo mode ON via remote
            remote.click("#rmTDemo")
            host.wait_for_function("document.querySelector('#btnDemo').textContent.includes('OFF')", timeout=5000)
            host.wait_for_function("document.querySelectorAll('#participantChips .p-chip').length === 6", timeout=5000)
            assert host.locator("#participantChips .p-chip.demo").count() == 6
            remote.wait_for_function("document.querySelectorAll('#rmParticipantsList .rm-part').length === 6", timeout=4000)
            assert remote.locator("#rmParticipantsList .rm-part.demo").count() == 6
            assert "접속 6명 / 누적 6명" in remote.locator("#rmParticipantsMeta").inner_text(), remote.locator("#rmParticipantsMeta").inner_text()
            print("OK demo mode ON: 6 chips on host + remote 👥 명단 6명 (🤖 시연)")

            # 4. Audience join
            aud.goto(BASE + "/join", wait_until="load")
            aud.wait_for_selector("#nicknameInput")
            assert "INSERT COIN" in aud.locator("#joinScreen").inner_text(), "audience join coin line missing"
            assert aud.evaluate("document.querySelectorAll('#arcadeBg .ab-emoji').length") >= 32, "audience arcade backdrop missing"
            aud.fill("#nicknameInput", "UI테스터")
            aud.click("#btnJoin")
            aud.wait_for_selector("#audMain", state="visible", timeout=5000)
            aud.wait_for_function("document.querySelector('#audMyLottoBar').textContent.includes('내 로또 공')", timeout=3000)
            my_lotto_bar = aud.locator("#audMyLottoBar").inner_text()
            assert "UI테스터" in my_lotto_bar and my_lotto_bar.count("UI테스터") >= 2, f"own lotto bar should show entry name: {my_lotto_bar}"
            assert aud.locator("#chatDock:not(.hidden)").count() == 1
            assert aud.locator("#ascScore").count() == 0, "audience cumulative score display should be removed"
            assert "내 점수" not in aud.locator(".aud-status-card").inner_text(), "audience 내 점수 label still shown"
            remote.wait_for_function("document.querySelectorAll('#rmParticipantsList .rm-part').length === 7", timeout=4000)
            roster_txt = remote.locator("#rmParticipantsList").inner_text()
            assert "UI테스터" in roster_txt and "하늘" in roster_txt and "별빛" in roster_txt, f"remote roster missing participants: {roster_txt}"
            assert "접속 7명 / 누적 7명" in remote.locator("#rmParticipantsMeta").inner_text(), remote.locator("#rmParticipantsMeta").inner_text()
            assert remote.locator("#rmParticipantsList .rm-part.demo").count() == 6 and remote.locator("#rmParticipantsList .rm-part.online").count() == 7
            collapse_ok = remote.evaluate("""() => { const l = document.getElementById('rmParticipantsList'); const btn = document.getElementById('rmParticipantsToggle'); btn.click(); const c = l.classList.contains('collapsed'); btn.click(); return c && !l.classList.contains('collapsed'); }""")
            assert collapse_ok, "roster collapse toggle should collapse/expand the list"
            remote.screenshot(path=str(SHOTS / "remote-roster.png"))
            print("OK audience joined, own lotto ball visible (no 내 점수):", aud.locator("#audMyLottoBar").inner_text().replace("\n", " / "))
            print("OK remote 👥 전체 참가자 명단: 7명 (접속 7 / 누적 7), 🤖 시연·온라인 표시 + 접기 토글")

            # 5. Balloon config presets & countdown (⚙️ 설정 드로어 + 비-럭키 게임은 당첨 인원 숨김)
            remote.click('.remote-game-btn[data-game="balloon"]')
            host_settings_open(host)
            host.wait_for_function("document.querySelector('#configPanel').textContent.includes('풍선 제한 시간')", timeout=4000)
            assert host.locator("#winnerConfigBox").is_hidden(), "당첨 인원 controls should be hidden for non-lucky games on host"
            assert host.locator("#winnerConfigHint").is_visible(), "non-lucky hint should explain 1~5등 on host"
            assert remote.locator("#rmWinnerConfigBox").is_hidden(), "당첨 인원 controls should be hidden for non-lucky games on remote"
            assert remote.locator("#rmWinnerConfigHint").is_visible()
            preset_texts = host.locator("#balloonDurPresets .preset-chip").all_inner_texts()
            assert preset_texts == ["15초", "20초", "30초", "40초", "60초"], f"host balloon presets wrong: {preset_texts}"
            assert host.locator("#balloonDurPresets .preset-chip.active").inner_text() == "30초", "default balloon should be 30초"
            remote_presets = remote.locator("#rmBalloonDurPresets .preset-chip").all_inner_texts()
            assert remote_presets == ["15초", "20초", "30초", "40초", "60초"], f"remote balloon presets wrong: {remote_presets}"
            remote.click('#rmBalloonDurPresets .preset-chip[data-sec="40"]')
            assert remote.locator("#rmBalloonDurCustom").input_value() == "40"
            assert remote.locator("#rmBalloonDurLabel").inner_text() == "40초"
            # custom input works
            remote.fill("#rmBalloonDurCustom", "45")
            assert remote.locator("#rmBalloonDurPresets .preset-chip.active").count() == 0
            remote.click('#rmBalloonDurPresets .preset-chip[data-sec="40"]')
            assert remote.locator("#rmBalloonDurCustom").input_value() == "40"
            assert "상위 5명(1~5등)" in host.locator("#configPanel").inner_text(), "balloon config note should mention 1~5등"
            host_settings_close(host)
            print("OK balloon presets 15/20/30/40/60 + custom input · 비-럭키 게임은 당첨 인원/제외 숨김")

            remote.click("#rmStart")
            host.wait_for_selector("#countdownOverlay", state="visible", timeout=2500)
            cd_text = host.locator("#countdownOverlay").inner_text()
            assert "카운트다운" in cd_text, f"host countdown overlay text wrong: {cd_text}"
            aud.wait_for_selector("#audCountdown", state="visible", timeout=2000)
            assert aud.locator("#audCountdown .aud-cd-num").count() == 1
            # full-screen game mode kicks in already during countdown
            aud.wait_for_function("document.body.classList.contains('aud-game-mode')", timeout=1500)
            cd_layout = aud.evaluate("""() => ({ chat: getComputedStyle(document.getElementById('chatDock')).display, status: getComputedStyle(document.querySelector('.aud-status-card')).display, top: getComputedStyle(document.querySelector('.aud-topbar')).display })""")
            assert cd_layout == {"chat": "none", "status": "none", "top": "none"}, f"game mode should hide chat/status/topbar in countdown: {cd_layout}"
            remote.wait_for_function("document.querySelector('#rnPhase').textContent === 'COUNTDOWN'", timeout=2000)
            assert "후 시작" in remote.locator("#rnState").inner_text()
            assert "카운트다운 3·2·1" in remote.locator("#rmLiveBadge").inner_text()
            assert remote.locator("#rmRoundResults .rrl-row").count() == 0
            # 📺 리모컨 라이브 미니 무대: 카운트다운 3·2·1·START! 오버레이
            remote.wait_for_selector("#rmMiniStageSection:not(.hidden)", timeout=2000)
            remote.wait_for_selector("#rmMiniStage .rms-countdown", timeout=2000)
            assert "START!" in remote.locator("#rmMiniStage").inner_text() and "풍선" in remote.locator("#rmMiniStage").inner_text()
            remote.screenshot(path=str(SHOTS / "remote-mini-countdown.png"))
            print("OK countdown overlay visible on host + audience, remote shows COUNTDOWN + 📺 미니 무대 카운트다운")

            host.wait_for_selector('.game-stage[data-game="balloon"]', timeout=6000)
            host.wait_for_selector("#countdownOverlay", state="hidden", timeout=6500)
            aud.wait_for_selector("#btnAudPump", timeout=3000)
            # full-screen game mode: controller fills 100dvh, chat/status/topbar hidden, no horizontal overflow
            balloon_layout = aud.evaluate("""() => {
              const c = document.getElementById('controller').getBoundingClientRect();
              const b = document.getElementById('btnAudPump').getBoundingClientRect();
              return { sw: document.documentElement.scrollWidth, iw: window.innerWidth,
                       sh: document.documentElement.scrollHeight, ih: window.innerHeight,
                       cardH: Math.round(c.height), cardW: Math.round(c.width), pumpH: Math.round(b.height),
                       gameMode: document.body.classList.contains('aud-game-mode'),
                       chat: getComputedStyle(document.getElementById('chatDock')).display,
                       status: getComputedStyle(document.querySelector('.aud-status-card')).display,
                       top: getComputedStyle(document.querySelector('.aud-topbar')).display };
            }""")
            assert balloon_layout["gameMode"], "aud-game-mode class missing during balloon playing"
            assert balloon_layout["chat"] == "none" and balloon_layout["status"] == "none" and balloon_layout["top"] == "none", f"game mode chrome not hidden: {balloon_layout}"
            assert balloon_layout["sw"] <= balloon_layout["iw"], f"horizontal overflow in game mode: {balloon_layout}"
            assert balloon_layout["cardH"] >= balloon_layout["ih"] - 2 and abs(balloon_layout["cardW"] - balloon_layout["iw"]) <= 2, f"controller does not fill viewport: {balloon_layout}"
            assert balloon_layout["pumpH"] >= 180, f"pump pad should expand in game mode: {balloon_layout}"
            print("OK full-screen game mode (balloon): chrome hidden, controller fills viewport, no horizontal scroll")
            remote.wait_for_function("document.querySelector('#rnPhase').textContent === 'PLAYING'", timeout=3000)
            assert "40초" in host.locator("#roundInfoNote").inner_text(), "host note should show 40초"
            # remote live progress: phase badge + remaining time + balloon pressure chips
            assert "진행 중" in remote.locator("#rmLiveBadge").inner_text() and "남은" in remote.locator("#rmLiveBadge").inner_text()
            remote.wait_for_function("document.querySelectorAll('#rmLiveChips .rl-chip').length >= 1", timeout=3000)
            balloon_chips = remote.locator("#rmLiveChips").inner_text()
            assert "풍선 압력" in balloon_chips and "%" in balloon_chips, f"remote balloon live chips wrong: {balloon_chips}"
            # demo pumps should raise pressure
            host.wait_for_function("parseInt(document.querySelector('#hostStage .balloon-pressure-big, #hostStage .balloon-col .balloon-pressure-big')?.textContent || '0', 10) > 0", timeout=5000)
            # 📺 리모컨 미니 무대: 부풀어 오르는 풍선 + 실시간 %
            remote.wait_for_selector("#rmMiniStage .rms-balloon", timeout=3000)
            remote.wait_for_function("document.getElementById('rmsBalloon')?.style.getPropertyValue('--p') !== '' && document.getElementById('rmsBalloonPct')?.textContent.includes('%')", timeout=3000)
            assert "풍선 터뜨리기" in remote.locator("#rmMiniStage").inner_text()
            # remote round results (live 1~5등) with pump metric
            remote.wait_for_function("document.querySelectorAll('#rmRoundResults .rrl-row').length >= 1", timeout=4000)
            assert "펌프" in remote.locator("#rmRoundResults").inner_text()
            host.screenshot(path=str(SHOTS / "host-balloon-countdown.png"))
            host.screenshot(path=str(SHOTS / "host-balloon.png"))
            aud.screenshot(path=str(SHOTS / "audience-balloon.png"))
            remote.screenshot(path=str(SHOTS / "remote-balloon.png"))
            print("OK balloon stage live with demo pumps & countdown countdown timer")

            remote.click("#rmStop")
            host.wait_for_selector(".game-stage.gs-ended", timeout=4000)
            remote.wait_for_function("document.querySelector('#rmLiveBadge').textContent === '종료'", timeout=4000)
            assert remote.locator("#rmRoundResults .rrl-row.winner").count() >= 1, "remote ended round should highlight top rows"
            winner_text = remote.locator("#rmRoundResults .rrl-row.winner").first.inner_text()
            assert winner_text.strip().startswith("1") and "🏆 당첨" not in winner_text and "+" not in winner_text, f"non-lucky round result should show 1~5등 without 당첨 badge/points: {winner_text}"
            assert remote.locator("#rmMiniStage .rms-ended-ribbon").count() == 1, "remote mini stage should show ended ribbon"
            assert remote.locator("#rmRoundSummary").is_visible(), "remote ended round summary should be visible"
            assert "+100점" not in remote.locator("#rmRoundSummary").inner_text(), "team/round summary should not show +점수"
            remote.screenshot(path=str(SHOTS / "remote-balloon-results.png"))
            # audience ended screen: own rank card + chrome restored after game mode
            aud.wait_for_selector("#audMyRank", timeout=4000)
            my_rank_balloon = aud.locator("#audMyRank").inner_text()
            assert "내 등수" in my_rank_balloon and "등" in my_rank_balloon and "명" in my_rank_balloon and "펌프" in my_rank_balloon, f"balloon own rank card wrong: {my_rank_balloon}"
            aud.wait_for_function("!document.body.classList.contains('aud-game-mode')", timeout=2000)
            assert aud.locator("#chatDock").is_visible() and aud.locator(".aud-status-card").is_visible() and aud.locator(".aud-topbar").is_visible(), "audience chrome not restored after balloon ended"
            aud.screenshot(path=str(SHOTS / "audience-balloon-result.png"))
            print("OK balloon ended: own rank card shown (", my_rank_balloon.replace("\n", " / "), ") and normal header/chat restored")
            print("OK remote stop ended balloon round + remote shows round result (1~5등)")

            # 6. Lucky draw lotto machine (3 winners) — 당첨 인원/제외는 럭키 드로우에서만 표시
            remote.click('.remote-game-btn[data-game="lucky"]')
            host.wait_for_function("document.querySelector('#configPanel').textContent.includes('럭키 드로우')", timeout=3000)
            remote.wait_for_function("!document.getElementById('rmWinnerConfigBox').classList.contains('hidden')", timeout=3000)
            assert remote.locator("#rmWinnerConfigBox").is_visible() and remote.locator("#rmWinnerConfigHint").is_hidden()
            remote.click('#rmWinnerSeg button[data-wc="3"]')
            remote.click("#rmStart")
            host.wait_for_selector("#countdownOverlay", state="visible", timeout=2500)
            host.wait_for_selector("#lottoDrumCanvas", timeout=7000)
            host.wait_for_selector("#countdownOverlay", state="hidden", timeout=6500)
            # 🔤 큰 추첨함 캔버스 (참가자 폰에서 훨씬 커진 92vw 추첨함)
            aud.wait_for_selector("#audLottoCanvas", timeout=5000)
            aud.wait_for_function("document.body.classList.contains('aud-game-mode')", timeout=1500)
            aud_chamber = aud.evaluate("""() => { const c = document.getElementById('audLottoCanvas').getBoundingClientRect(); return { w: Math.round(c.width), h: Math.round(c.height), sw: document.documentElement.scrollWidth, iw: window.innerWidth }; }""")
            assert aud_chamber["w"] >= 300 and aud_chamber["h"] >= 300, f"audience lucky chamber should be much bigger: {aud_chamber}"
            assert aud_chamber["sw"] <= aud_chamber["iw"], f"audience lucky chamber overflow: {aud_chamber}"
            assert aud.locator("#audLottoDrumWrap canvas#audLottoCanvas").count() == 1
            aud.wait_for_selector("#audCountdown", state="hidden", timeout=3000)
            remote.wait_for_function("document.querySelector('#rnPhase').textContent === 'PLAYING'", timeout=3000)
            remote.wait_for_selector("#rmMiniStage .rms-lotto", timeout=3000)
            assert "럭키 드로우" in remote.locator("#rmMiniStage").inner_text()
            host.wait_for_selector(".lotto-slot.revealed", timeout=7000)
            # 🎱 뽑혀 나오는 모션: host·audience 캔버스 data-ejecting=1 + 방금 뽑힌 슬롯 just-drawn
            host.wait_for_function("document.getElementById('lottoDrumCanvas')?.dataset.ejecting === '1'", timeout=2500)
            aud.wait_for_function("document.getElementById('audLottoCanvas')?.dataset.ejecting === '1'", timeout=2500)
            assert host.locator(".lotto-slot.just-drawn .lotto-ball").count() == 1, "newest revealed slot should animate with just-drawn"
            host.screenshot(path=str(SHOTS / "host-lucky-lotto.png"))
            aud.screenshot(path=str(SHOTS / "audience-lucky-suspense.png"))
            print("OK lucky pop-out: host/audience canvas data-ejecting=1 + just-drawn slot + big audience chamber ({:.0f}x{:.0f})".format(aud_chamber["w"], aud_chamber["h"]))
            # wait for all 3 slot reveals + end
            host.wait_for_function("document.querySelectorAll('.lotto-slot.revealed').length === 3", timeout=9000)
            host.wait_for_selector(".game-stage.gs-ended", timeout=7000)
            assert host.locator(".lotto-slot.revealed .lotto-ball").count() == 3
            assert host.locator("#lottoDrumCanvas").get_attribute("width") == "900" and host.locator("#lottoDrumCanvas").get_attribute("height") == "800", "big lucky drum canvas missing"
            name_balls = host.locator(".lotto-slot.revealed .lotto-ball.name")
            assert name_balls.count() == 3, "lucky winner balls should show entry names"
            for _i in range(3):
                bt = name_balls.nth(_i).inner_text().strip()
                assert bt and not bt.startswith("#"), f"lucky ball should show entry name, not #number: {bt}"
            tray_text = host.locator(".lotto-tray").inner_text()
            assert "+200" not in tray_text and "로또 당첨 번호 #" not in tray_text and "#1, #2" not in tray_text, f"lucky tray still shows lucky-number copy: {tray_text}"
            remote.wait_for_function("document.querySelectorAll('.rl-lotto-item .lotto-ball.name').length === 3", timeout=4000)
            assert remote.locator(".rl-lotto-item .lotto-ball.name").count() == 3, "remote lucky winners should show entry-name balls"
            aud.wait_for_selector("#controller .winners-mobile-list, #controller .lotto-celebrate", timeout=3000)
            assert "+200" not in aud.locator("#controller").inner_text(), "audience lucky result should not show +200점"
            assert "🏆" in aud.locator("#controller").inner_text() or "당첨" in aud.locator("#controller").inner_text()
            aud.wait_for_selector("#audMyRank", timeout=3000)
            lucky_rank_text = aud.locator("#audMyRank").inner_text()
            assert ("미당첨" in lucky_rank_text and "당첨자" in lucky_rank_text) or ("내 등수" in lucky_rank_text and "당첨" in lucky_rank_text), f"lucky own-result card wrong: {lucky_rank_text}"
            assert not aud.evaluate("document.body.classList.contains('aud-game-mode')"), "aud-game-mode should be off after lucky ended"
            host.screenshot(path=str(SHOTS / "host-lucky-ended.png"))
            aud.screenshot(path=str(SHOTS / "audience-lucky-ended.png"))
            print("OK lucky lotto machine: 3 balls revealed into tray + audience results")

            # 7. 터치터치(clicker): host 🎮 게임 선택 모달로 선택 + 10/30s presets + custom + actual tap on audience
            host.click("#btnGameSelect")
            host.wait_for_selector("#gameSelectModal:not(.hidden)", timeout=2500)
            assert "터치터치" in host.locator('#gameSelectModal .game-card[data-game="clicker"]').inner_text()
            assert "광클" not in host.locator("#gameSelectModal").inner_text()
            host.click('#gameSelectModal .game-card[data-game="clicker"]')
            host.wait_for_selector("#gameSelectModal", state="hidden", timeout=3000)
            host.wait_for_function("document.body.classList.contains('settings-open')", timeout=2500)
            host.wait_for_function("document.querySelector('#configPanel').textContent.includes('터치터치 시간')", timeout=3000)
            assert "터치터치" in host.locator(".config-title").inner_text()
            assert "상위 5명(1~5등)" in host.locator("#configPanel").inner_text(), "clicker note should mention 1~5등"
            host_clicker_presets = host.locator("#clickerDurPresets .preset-chip").all_inner_texts()
            assert host_clicker_presets == ["10초", "30초"], f"host clicker presets wrong: {host_clicker_presets}"
            assert host.locator("#clickerDurPresets .preset-chip.active").inner_text() == "10초", "default clicker duration should be 10초"
            remote_clicker_presets = remote.locator("#rmClickerDurPresets .preset-chip").all_inner_texts()
            assert remote_clicker_presets == ["10초", "30초"], f"remote clicker presets wrong: {remote_clicker_presets}"
            assert remote.locator("#rmClickerDurCustom").get_attribute("min") == "5" and remote.locator("#rmClickerDurCustom").get_attribute("max") == "180"
            remote.click('#rmClickerDurPresets .preset-chip[data-sec="30"]')
            assert remote.locator("#rmClickerDurCustom").input_value() == "30"
            assert remote.locator("#rmClickerDurLabel").inner_text() == "30초"
            remote.fill("#rmClickerDurCustom", "7")
            assert remote.locator("#rmClickerDurPresets .preset-chip.active").count() == 0
            assert remote.locator("#rmClickerDurLabel").inner_text() == "7초"
            remote.fill("#rmClickerDurCustom", "3")  # out of range (5~180) -> not applied yet
            remote.locator("#rmClickerDurCustom").press("Tab")  # blur clamps to 5
            assert remote.locator("#rmClickerDurCustom").input_value() == "5"
            remote.click('#rmClickerDurPresets .preset-chip[data-sec="10"]')
            assert remote.locator("#rmClickerDurCustom").input_value() == "10"
            # 🎯 터치터치 난이도(하/중/상) UI — host·remote, 기본 중
            host_diff_chips = host.locator("#clickerDiffRow .preset-chip").all_inner_texts()
            assert host_diff_chips == ["하 · 고정 버튼", "중 · 이동 타깃", "상 · 작은 타깃 + 💣 폭탄"], f"host clicker diff chips wrong: {host_diff_chips}"
            assert host.locator("#clickerDiffRow .preset-chip.active").inner_text() == "중 · 이동 타깃", "default clicker difficulty should be 중"
            assert "터치 수 제한 없음" in host.locator("#configPanel").inner_text(), "clicker note should mention unlimited touches"
            assert remote.locator("#rmClickerDiffRow .preset-chip").count() == 3
            assert "중" in remote.locator("#rmClickerDiffLabel").inner_text()
            remote.click('#rmClickerDiffRow .preset-chip[data-diff="하"]')
            remote.wait_for_function("document.querySelector('#rmClickerDiffLabel').textContent.includes('하')", timeout=2000)
            remote.click('#rmClickerDiffRow .preset-chip[data-diff="중"]')
            remote.wait_for_function("document.querySelector('#rmClickerDiffLabel').textContent.includes('중')", timeout=2000)
            host_settings_close(host)
            # 🎵 BGM: bgm.js 로드 + ON/OFF 토글 + 볼륨 슬라이더 + remote 토글
            bgm_info = host.evaluate("() => ({ has: !!window.QRRecBGM, state: window.QRRecBGM ? window.QRRecBGM.getState() : null })")
            assert bgm_info["has"] and bgm_info["state"]["enabled"] is True, f"bgm.js should load enabled on /host: {bgm_info}"
            assert host.locator("#btnBgm").is_visible() and host.locator("#btnBgm").inner_text() == "🔊 BGM ON"
            assert host.locator("#bgmVolume").is_visible(), "BGM volume slider should be visible on host header"
            host.click("#btnBgm")
            host.wait_for_function("document.querySelector('#btnBgm').textContent.includes('BGM OFF')", timeout=2500)
            host.wait_for_function("window.QRRecBGM.isEnabled() === false", timeout=1500)
            host.click("#btnBgm")
            host.wait_for_function("document.querySelector('#btnBgm').textContent.includes('BGM ON')", timeout=2500)
            host.wait_for_function("window.QRRecBGM.isEnabled() === true", timeout=1500)
            host.evaluate("() => { const el = document.getElementById('bgmVolume'); el.value = '50'; el.dispatchEvent(new Event('input', { bubbles: true })); }")
            assert abs(host.evaluate("() => window.QRRecBGM.getVolume()") - 0.5) < 0.001, "BGM volume slider should set engine volume"
            host.evaluate("() => { const el = document.getElementById('bgmVolume'); el.value = '40'; el.dispatchEvent(new Event('input', { bubbles: true })); }")
            assert remote.locator("#rmTBgm").count() == 1 and remote.locator("#rmTBgm").is_visible(), "remote should have BGM toggle"
            host_settings_close(host)
            print("OK 터치터치: host 모달 선택 + 난이도 하/중/상 + 10/30초 presets + custom 5~180초 on host & remote")
            print("OK BGM: bgm.js 로드 · 🔊 BGM ON/OFF 토글 · 볼륨 슬라이더 · remote 토글 verified")
            remote.click("#rmStart")
            host.wait_for_selector("#countdownOverlay", state="visible", timeout=2500)
            host.wait_for_function("window.QRRecBGM.getState().mood === 'countdown'", timeout=2500)
            remote.wait_for_selector("#rmMiniStageSection:not(.hidden)", timeout=2000)
            remote.wait_for_selector("#rmMiniStage .rms-countdown", timeout=2000)
            assert "START!" in remote.locator("#rmMiniStage").inner_text()
            aud.wait_for_selector("#btnAudClick", timeout=7000)
            # full-screen game mode during 터치터치 playing — default 중(이동 타깃)
            aud.wait_for_function("document.body.classList.contains('aud-game-mode')", timeout=1500)
            clicker_layout = aud.evaluate("""() => {
              const b = document.getElementById('btnAudClick').getBoundingClientRect();
              const a = document.getElementById('tapArena').getBoundingClientRect();
              return { sw: document.documentElement.scrollWidth, iw: window.innerWidth,
                arenaW: Math.round(a.width), arenaH: Math.round(a.height),
                btnW: Math.round(b.width), btnH: Math.round(b.height),
                chat: getComputedStyle(document.getElementById('chatDock')).display,
                diff: document.getElementById('audClickDifficulty').textContent,
                countLabel: document.getElementById('audClickCountLabel').textContent };
            }""")
            assert clicker_layout["chat"] == "none" and clicker_layout["sw"] <= clicker_layout["iw"], f"clicker game mode layout wrong: {clicker_layout}"
            assert "난이도 중" in clicker_layout["diff"] and "타깃" in clicker_layout["diff"], f"audience clicker default should be 중 moving target: {clicker_layout}"
            assert clicker_layout["arenaH"] >= 300, f"tap arena should fill the screen: {clicker_layout}"
            assert 100 <= clicker_layout["btnW"] <= 210 and clicker_layout["btnH"] <= clicker_layout["arenaH"] - 40, f"중 mode target should be a compact moving target inside arena: {clicker_layout}"
            assert "제한 없음" in clicker_layout["countLabel"]
            host.wait_for_selector("#countdownOverlay", state="hidden", timeout=6500)
            host.wait_for_function("window.QRRecBGM.getState().mood === 'sprint' && window.QRRecBGM.getState().running === true", timeout=4000)
            aud.wait_for_selector("#audCountdown", state="hidden", timeout=3000)
            remote.wait_for_selector("#rmMiniStage .rms-bar-row", timeout=3000)
            assert "터치터치" in remote.locator("#rmMiniStage").inner_text()
            assert "난이도 중" in remote.locator("#rmMiniStage").inner_text(), "remote mini stage should show clicker difficulty"
            assert "난이도 중" in host.locator("#hostStage").inner_text(), "host stage should show clicker difficulty"
            # 중 모드: 3번 탭까지는 제자리, 4번째 탭에 타깃이 이동
            for _ in range(3):
                aud.locator("#btnAudClick").tap()
            aud.wait_for_function("parseInt(document.querySelector('#audClickCount').textContent, 10) >= 3", timeout=2000)
            box1 = aud.locator("#btnAudClick").bounding_box()
            aud.locator("#btnAudClick").tap()
            aud.wait_for_function("parseInt(document.querySelector('#audClickCount').textContent, 10) >= 4", timeout=2000)
            box2 = None
            jump_deadline = time.monotonic() + 3.0
            while time.monotonic() < jump_deadline:
                cand = aud.locator("#btnAudClick").bounding_box()
                if cand:
                    c1x = box1["x"] + box1["width"] / 2; c1y = box1["y"] + box1["height"] / 2
                    c2x = cand["x"] + cand["width"] / 2; c2y = cand["y"] + cand["height"] / 2
                    if abs(c2x - c1x) + abs(c2y - c1y) > 40:
                        box2 = cand
                        break
                time.sleep(0.08)
            assert box2 is not None, f"중 mode target should jump after 4 taps: {box1}"
            time.sleep(0.25)  # transition/animation settle
            assert aud.evaluate("parseInt(document.getElementById('audClickCount').textContent, 10)") == 4, "one tap must count exactly once (no double fire)"
            host.wait_for_function("parseInt(document.querySelector('#hostStage .clicker-hero')?.textContent || '0', 10) > 0", timeout=3000)
            host.screenshot(path=str(SHOTS / "host-bgm-clicker.png"))
            aud.screenshot(path=str(SHOTS / "audience-clicker-390.png"))
            host.screenshot(path=str(SHOTS / "host-clicker.png"))
            aud.screenshot(path=str(SHOTS / "audience-clicker.png"))
            remote.click("#rmStop")
            host.wait_for_selector(".game-stage.gs-ended", timeout=4000)
            remote.wait_for_function("document.querySelector('#rmLiveBadge').textContent === '종료'", timeout=4000)
            host.wait_for_function("window.QRRecBGM.getState().mood === 'ended'", timeout=2500)
            c_res = remote.locator("#rmRoundResults").inner_text()
            assert "회" in c_res and "🏆 당첨" not in c_res and "+" not in c_res, f"remote clicker round result should show 1~5등 (no 당첨 badge/points): {c_res}"
            assert "+100" not in host.locator(".winners-strip").inner_text(), "host clicker winner strip should not show +점수"
            aud.wait_for_selector("#audMyRank", timeout=4000)
            clicker_rank_text = aud.locator("#audMyRank").inner_text()
            assert "내 등수" in clicker_rank_text and "등" in clicker_rank_text and "명" in clicker_rank_text and "회" in clicker_rank_text, f"clicker own rank card wrong: {clicker_rank_text}"
            aud.wait_for_function("!document.body.classList.contains('aud-game-mode')", timeout=2000)
            assert aud.locator("#chatDock").is_visible(), "chat dock should return after clicker ended"
            print("OK clicker ended: own rank card (", clicker_rank_text.replace("\n", " / "), ")")
            print("OK 터치터치(중): 이동 타깃 4탭 후 점프 + 단일 탭 1회 인식 + BGM sprint + audience 390×844")

            # 7b. 터치터치 난이도 하(고정 버튼) / 상(작은 타깃 + 💣 폭탄) — /join 390×844 렌더링 + 폭탄 페널티
            remote.click('#rmClickerDiffRow .preset-chip[data-diff="하"]')
            remote.wait_for_function("document.querySelector('#rmClickerDiffLabel').textContent.includes('하')", timeout=2000)
            remote.click("#rmStart")
            aud.wait_for_selector("#btnAudClick", timeout=7000)
            aud.wait_for_function("document.body.classList.contains('aud-game-mode')", timeout=2000)
            aud.wait_for_selector("#audCountdown", state="hidden", timeout=4000)
            aud.wait_for_function("document.querySelector('#audClickDifficulty')?.textContent.includes('난이도 하')", timeout=2500)
            easy_layout = aud.evaluate("""() => {
              const b = document.getElementById('btnAudClick').getBoundingClientRect();
              const a = document.getElementById('tapArena').getBoundingClientRect();
              return { sw: document.documentElement.scrollWidth, iw: window.innerWidth,
                arenaW: Math.round(a.width), arenaH: Math.round(a.height), btnW: Math.round(b.width), btnH: Math.round(b.height) };
            }""")
            assert easy_layout["sw"] <= easy_layout["iw"], f"하 layout overflow: {easy_layout}"
            assert easy_layout["btnH"] >= 240, f"하(고정 버튼) should fill the arena/screen: {easy_layout}"
            aud.locator("#btnAudClick").tap()
            aud.locator("#btnAudClick").tap()
            aud.wait_for_function("parseInt(document.querySelector('#audClickCount').textContent, 10) >= 2", timeout=2000)
            time.sleep(0.3)
            assert aud.evaluate("parseInt(document.getElementById('audClickCount').textContent, 10)") == 2, "하: single taps should count exactly once (no double fire)"
            remote.click("#rmStop")
            host.wait_for_selector(".game-stage.gs-ended", timeout=4000)
            remote.wait_for_function("document.querySelector('#rmLiveBadge').textContent === '종료'", timeout=4000)
            aud.wait_for_function("!document.body.classList.contains('aud-game-mode')", timeout=2500)

            remote.click('#rmClickerDiffRow .preset-chip[data-diff="상"]')
            remote.wait_for_function("document.querySelector('#rmClickerDiffLabel').textContent.includes('상')", timeout=2000)
            remote.click("#rmStart")
            aud.wait_for_selector("#tapArena .tap-bomb", timeout=7000)
            aud.wait_for_selector("#audCountdown", state="hidden", timeout=4000)
            aud.wait_for_function("document.querySelector('#audClickDifficulty')?.textContent.includes('난이도 상')", timeout=2500)
            assert aud.locator("#tapArena .tap-bomb").count() == 2, "상 mode should render 2 bombs"
            hard_layout = aud.evaluate("""() => {
              const b = document.getElementById('btnAudClick').getBoundingClientRect();
              const a = document.getElementById('tapArena').getBoundingClientRect();
              return { sw: document.documentElement.scrollWidth, iw: window.innerWidth,
                arenaW: Math.round(a.width), arenaH: Math.round(a.height), btnW: Math.round(b.width), btnH: Math.round(b.height) };
            }""")
            assert hard_layout["sw"] <= hard_layout["iw"], f"상 layout overflow: {hard_layout}"
            assert hard_layout["btnW"] < easy_layout["btnW"] and hard_layout["btnW"] <= 160, f"상 target should be smaller than 하: {hard_layout}"
            aud.screenshot(path=str(SHOTS / "audience-clicker-390-hard.png"))
            aud.locator("#btnAudClick").tap()
            aud.locator("#btnAudClick").tap()
            aud.wait_for_function("parseInt(document.querySelector('#audClickCount').textContent, 10) >= 2", timeout=2000)
            aud.locator(".tap-bomb").first.tap()
            aud.wait_for_function("document.getElementById('audTapSpeed').textContent.includes('폭탄')", timeout=1500)
            aud.wait_for_function("parseInt(document.querySelector('#audClickCount').textContent, 10) === 0", timeout=2000)
            host.wait_for_function("Array.from(document.querySelectorAll('#hostStage .bar-row .br-val')).some(e => (e.textContent || '').trim() === '0회')", timeout=2500)
            aud.screenshot(path=str(SHOTS / "audience-clicker-390-hard-bomb.png"))
            remote.click("#rmStop")
            host.wait_for_selector(".game-stage.gs-ended", timeout=4000)
            remote.wait_for_function("document.querySelector('#rmLiveBadge').textContent === '종료'", timeout=4000)
            aud.wait_for_function("!document.body.classList.contains('aud-game-mode')", timeout=2500)
            print("OK 터치터치(하/상): 고정 버튼 풀스크린(>=240px) · 작은 타깃 + 💣 2개 · 폭탄 −2/0.9초 정지 · audience 390×844")
            print("OK 터치터치: audience taps reach host stage, remote mini stage bar race, result 1~5등 (no 당첨 badge/points), remote stop")

            # 7c. 🎨 색깔 눈치 게임 — 난이도 하(4색·6문제)/중(6색·8문제)/상(8색·10문제), /host · /remote · /join 배지 동기화
            host_pick_game(host, "stroop")
            host.wait_for_function("document.querySelector('#configPanel').textContent.includes('색깔 눈치 난이도')", timeout=3000)
            host_stroop_chips = host.locator("#stroopDiffRow .preset-chip").all_inner_texts()
            assert host_stroop_chips == ["하 · 4색 6문제", "중 · 6색 8문제", "상 · 8색 10문제"], f"host stroop diff chips wrong: {host_stroop_chips}"
            assert host.locator("#stroopDiffRow .preset-chip.active").inner_text() == "중 · 6색 8문제", "default stroop difficulty should be 중"
            assert "중 · 6색 8문제 (25초)" in host.locator("#stroopDiffNow").inner_text(), host.locator("#stroopDiffNow").inner_text()
            assert remote.locator("#rmStroopDiffRow .preset-chip").count() == 3, "remote stroop difficulty chips missing"
            assert "중" in remote.locator("#rmStroopDiffLabel").inner_text()
            host.screenshot(path=str(SHOTS / "host-color-difficulty.png"))
            remote.click('#rmStroopDiffRow .preset-chip[data-diff="상"]')
            remote.wait_for_function("document.querySelector('#rmStroopDiffLabel').textContent.includes('상 · 8색 10문제')", timeout=2000)
            time.sleep(0.45)  # preset-chip active transition settle
            assert remote.locator("#rmStroopDiffRow .preset-chip.active").inner_text() == "상 · 8색 10문제"
            # 칩 3개가 390px 한 줄에 들어가는지(줄바꿈으로 어색하게 넘치지 않는지) 확인
            remote_chip_rows = remote.evaluate("""() => {
              const chips = Array.from(document.querySelectorAll('#rmStroopDiffRow .preset-chip')).map(c => c.getBoundingClientRect());
              return { tops: chips.map(r => Math.round(r.top)), sw: document.documentElement.scrollWidth, iw: innerWidth };
            }""")
            assert len(set(remote_chip_rows["tops"])) == 1 and remote_chip_rows["sw"] <= remote_chip_rows["iw"], f"remote stroop chips should fit one row: {remote_chip_rows}"
            remote.screenshot(path=str(SHOTS / "remote-color-difficulty-390.png"))
            remote.click('#rmStroopDiffRow .preset-chip[data-diff="하"]')
            remote.wait_for_function("document.querySelector('#rmStroopDiffLabel').textContent.includes('하 · 4색 6문제')", timeout=2000)
            host_settings_close(host)
            remote.click("#rmStart")
            host.wait_for_selector("#countdownOverlay", state="visible", timeout=2500)
            host.wait_for_selector("#countdownOverlay", state="hidden", timeout=6500)
            aud.wait_for_selector("#audStroopDifficulty", timeout=4000)
            aud.wait_for_function("document.body.classList.contains('aud-game-mode')", timeout=2000)
            aud.wait_for_function("document.querySelector('#audStroopDifficulty')?.textContent.includes('난이도 하')", timeout=2500)
            aud.wait_for_function("document.querySelectorAll('#audStroopGrid button[data-color]').length === 4", timeout=3000)
            easy_stroop = aud.evaluate("""() => {
              const g = document.getElementById('audStroopGrid');
              const w = document.getElementById('audStroopWord').getBoundingClientRect();
              const btns = Array.from(g.querySelectorAll('button[data-color]')).map(b => b.getBoundingClientRect());
              return { sw: document.documentElement.scrollWidth, iw: innerWidth, vh: innerHeight,
                cols: g.dataset.cols, n: btns.length,
                gridCols: getComputedStyle(g).gridTemplateColumns.split(' ').length,
                wordTop: Math.round(w.top), wordBottom: Math.round(w.bottom),
                btnMaxBottom: Math.round(Math.max(...btns.map(r => r.bottom))),
                btnMinRight: Math.round(Math.min(innerWidth - Math.max(...btns.map(r => r.right)), 999)),
                btnW: Math.round(btns[0].width), btnH: Math.round(btns[0].height),
                diff: document.getElementById('audStroopDifficulty').textContent,
                pen: document.getElementById('audStroopPenalty').textContent };
            }""")
            assert easy_stroop["sw"] <= easy_stroop["iw"], f"stroop 하 horizontal overflow: {easy_stroop}"
            assert easy_stroop["n"] == 4 and easy_stroop["cols"] == "2" and easy_stroop["gridCols"] == 2, f"stroop 하 should show 4 colors in 2 columns: {easy_stroop}"
            assert easy_stroop["wordTop"] >= 0 and easy_stroop["btnMaxBottom"] <= easy_stroop["vh"] + 1 and easy_stroop["btnMinRight"] >= -1, f"stroop 하 clipped: {easy_stroop}"
            assert "난이도 하" in host.locator("#hostStage").inner_text() and "하 · 4색 6문제" in host.locator("#hostStage").inner_text(), f"host stage missing stroop diff badge: {host.locator('#hostStage').inner_text()[:120]}"
            assert "난이도 하" in remote.locator("#rmMiniStage").inner_text(), f"remote mini stage missing stroop diff: {remote.locator('#rmMiniStage').inner_text()[:120]}"
            assert "난이도" in remote.locator("#rmLiveChips").inner_text() and "하" in remote.locator("#rmLiveChips").inner_text(), "remote live chips missing stroop difficulty"
            # 글자 색과 같은 버튼 탭 → 2문제 정답 진행
            stroop_match_js = """() => {
              const w = document.getElementById('audStroopWord'), g = document.getElementById('audStroopGrid');
              if (!w || !g) return null;
              const wc = getComputedStyle(w).color;
              const b = Array.from(g.querySelectorAll('button[data-color]')).find(x => getComputedStyle(x).backgroundColor === wc);
              return b ? b.dataset.color : null;
            }"""
            for solved in (1, 2):
                match_cid = aud.evaluate(stroop_match_js)
                assert match_cid, f"stroop 하: no button matching word ink color (step {solved})"
                aud.locator(f'#audStroopGrid button[data-color="{match_cid}"]').tap()
                aud.wait_for_function("(n) => (document.getElementById('audStroopProg')?.textContent || '').trim().startsWith(n + '/')", arg=solved, timeout=2500)
                time.sleep(0.3)
            aud.screenshot(path=str(SHOTS / "audience-color-390.png"))
            host.screenshot(path=str(SHOTS / "host-color-playing.png"))
            remote.click("#rmStop")
            host.wait_for_selector(".game-stage.gs-ended", timeout=4000)
            remote.wait_for_function("document.querySelector('#rmLiveBadge').textContent === '종료'", timeout=4000)
            aud.wait_for_selector("#audMyRank", timeout=4000)
            stroop_rank = aud.locator("#audMyRank").inner_text()
            assert "내 등수" in stroop_rank and "/6" in stroop_rank and "오답" in stroop_rank, f"stroop 하 own rank should mention /6 progress: {stroop_rank}"
            aud.wait_for_function("!document.body.classList.contains('aud-game-mode')", timeout=2500)

            # 상(8색·10문제·버튼 섞임) — 4열×2행 + 뷰포트별 클리핑 점검
            remote.click('#rmStroopDiffRow .preset-chip[data-diff="상"]')
            remote.wait_for_function("document.querySelector('#rmStroopDiffLabel').textContent.includes('상 · 8색 10문제')", timeout=2000)
            remote.click("#rmStart")
            aud.wait_for_selector("#audStroopDifficulty", timeout=7000)
            aud.wait_for_function("document.querySelector('#audStroopDifficulty')?.textContent.includes('난이도 상')", timeout=2500)
            aud.wait_for_function("document.querySelectorAll('#audStroopGrid button[data-color]').length === 8", timeout=3000)
            hard_stroop = aud.evaluate("""() => {
              const g = document.getElementById('audStroopGrid');
              const btns = Array.from(g.querySelectorAll('button[data-color]')).map(b => b.getBoundingClientRect());
              return { sw: document.documentElement.scrollWidth, iw: innerWidth, vh: innerHeight,
                cols: g.dataset.cols, n: btns.length, gridCols: getComputedStyle(g).gridTemplateColumns.split(' ').length,
                btnMinW: Math.round(Math.min(...btns.map(r => r.width))), btnMinH: Math.round(Math.min(...btns.map(r => r.height))),
                btnMaxBottom: Math.round(Math.max(...btns.map(r => r.bottom))), btnMaxRight: Math.round(Math.max(...btns.map(r => r.right))),
                labelMax: Math.max(...Array.from(g.querySelectorAll('button')).map(b => b.scrollWidth - b.clientWidth)) };
            }""")
            assert hard_stroop["sw"] <= hard_stroop["iw"] and hard_stroop["n"] == 8 and hard_stroop["cols"] == "4" and hard_stroop["gridCols"] == 4, f"stroop 상 should show 8 colors in 4 columns: {hard_stroop}"
            assert hard_stroop["btnMaxRight"] <= hard_stroop["iw"] + 1 and hard_stroop["btnMaxBottom"] <= hard_stroop["vh"] + 1 and hard_stroop["labelMax"] <= 1, f"stroop 상 clipped/label overflow: {hard_stroop}"
            assert "난이도 상" in host.locator("#hostStage").inner_text() and "상 · 8색 10문제" in host.locator("#hostStage").inner_text(), "host stage missing 상 diff badge"
            assert "난이도 상" in remote.locator("#rmMiniStage").inner_text(), "remote mini stage missing 상 diff"
            time.sleep(1.1)  # /join START! 플래시(0.95초)가 사라진 뒤 촬영
            aud.screenshot(path=str(SHOTS / "audience-color-390-hard.png"))
            # /join 360·375·390 뷰포트에서 버튼·글자 잘림 없음
            for (vw, vh) in ((360, 740), (375, 667), (390, 844)):
                aud.set_viewport_size({"width": vw, "height": vh})
                time.sleep(0.12)
                chk = aud.evaluate("""() => {
                  const g = document.getElementById('audStroopGrid');
                  const w = document.getElementById('audStroopWord').getBoundingClientRect();
                  const btns = Array.from(g.querySelectorAll('button[data-color]')).map(b => b.getBoundingClientRect());
                  return { vw: innerWidth, vh: innerHeight, sw: document.documentElement.scrollWidth,
                    wordL: w.left, wordR: w.right, wordT: w.top, wordB: w.bottom,
                    maxR: Math.max(...btns.map(r => r.right)), maxB: Math.max(...btns.map(r => r.bottom)),
                    minW: Math.round(Math.min(...btns.map(r => r.width))) };
                }""")
                assert chk["sw"] <= chk["vw"], f"stroop 상 {vw}x{vh} horizontal overflow: {chk}"
                assert chk["wordL"] >= -1 and chk["wordR"] <= chk["vw"] + 1 and chk["wordT"] >= -1 and chk["wordB"] <= chk["vh"] + 1, f"stroop 상 {vw}x{vh} word clipped: {chk}"
                assert chk["maxR"] <= chk["vw"] + 1 and chk["maxB"] <= chk["vh"] + 1 and chk["minW"] >= 40, f"stroop 상 {vw}x{vh} buttons clipped: {chk}"
            aud.set_viewport_size({"width": 390, "height": 844})
            # /host 1280×720 · 1920×1080 무대 잘림 없음
            for (vw, vh) in ((1280, 720), (1920, 1080)):
                host.set_viewport_size({"width": vw, "height": vh})
                time.sleep(0.15)
                hchk = host.evaluate("""() => {
                  const st = document.querySelector('.game-stage').getBoundingClientRect();
                  const meta = document.querySelector('.stroop-meta-row').getBoundingClientRect();
                  const grid = document.querySelector('.stroop-grid').getBoundingClientRect();
                  return { vw: innerWidth, vh: innerHeight,
                    metaTop: meta.top, metaBottom: meta.bottom, gridTop: grid.top, gridBottom: grid.bottom,
                    stTop: st.top, stBottom: st.bottom, sw: document.documentElement.scrollWidth };
                }""")
                assert hchk["sw"] <= hchk["vw"], f"stroop 상 host {vw}x{vh} horizontal overflow: {hchk}"
                assert hchk["metaTop"] >= hchk["stTop"] - 1 and hchk["gridBottom"] <= hchk["stBottom"] + 1, f"stroop 상 host {vw}x{vh} clipped: {hchk}"
            host.set_viewport_size({"width": 1440, "height": 900})
            remote.click("#rmStop")
            host.wait_for_selector(".game-stage.gs-ended", timeout=4000)
            remote.wait_for_function("document.querySelector('#rmLiveBadge').textContent === '종료'", timeout=4000)
            aud.wait_for_function("!document.body.classList.contains('aud-game-mode')", timeout=2500)
            print("OK 색깔 눈치: 난이도 하/중/상 selector(host·remote) + 배지 동기화(host·remote·join) + 정답 탭 진행 + /join 360·375·390 & /host 1280·1440·1920 클리핑 없음")

            # 8. ⭕❌ OX: 카테고리(7) × 난이도(전체/하/중/상) 10문제 덱 + 10초 타이머 + 자동 다음 문제 + 포인트
            host_pick_game(host, "ox")
            host.wait_for_function("document.querySelector('#configPanel').textContent.includes('OX 문제 카테고리')", timeout=3000)
            assert host.locator("#oxCatRow .ox-cat-pill").count() == 7, "host OX should list 7 categories"
            bank_info = host.evaluate("""() => {
              const bank = window.QRRec.OX_BANK || [];
              return bank.map(c => {
                const lv = { '하': 0, '중': 0, '상': 0 }; const ans = { O: 0, X: 0 };
                const lvlAns = { '하': { O: 0, X: 0 }, '중': { O: 0, X: 0 }, '상': { O: 0, X: 0 } };
                (c.questions || []).forEach(q => { lv[q.level] = (lv[q.level] || 0) + 1; ans[q.answer] = (ans[q.answer] || 0) + 1; if (lvlAns[q.level] && lvlAns[q.level][q.answer] != null) lvlAns[q.level][q.answer] += 1; });
                return { id: c.id, icon: c.icon, name: c.name, total: (c.questions || []).length, lv, ans, lvlAns,
                  qs: (c.questions || []).map(q => q.q), bad: (c.questions || []).filter(q => !q.q || !"OX".includes(String(q.answer || "")) || !q.explain).length };
              });
            }""")
            assert len(bank_info) == 7, f"OX_BANK should have 7 categories: {[b['id'] for b in bank_info]}"
            assert all(b["id"] != "wonkwang" and "원광" not in b["name"] for b in bank_info), "원광대학교 category must be removed"
            for b in bank_info:
                assert b["total"] == 30 and b["lv"] == {"하": 10, "중": 10, "상": 10}, f"OX category {b['id']} should have 30 questions (10/10/10): {b}"
                assert b["ans"] == {"O": 15, "X": 15}, f"OX category {b['id']} should be balanced 15 O / 15 X: {b['ans']}"
                assert b["bad"] == 0, f"OX category {b['id']} has invalid questions: {b['bad']}"
            church = next(b for b in bank_info if b["id"] == "church")
            assert church["name"] == "기독교·교회" and church["icon"] == "✝️", f"church category label/icon wrong: {church}"
            assert church["lvlAns"] == {"하": {"O": 5, "X": 5}, "중": {"O": 5, "X": 5}, "상": {"O": 5, "X": 5}}, f"church category should be 5 O / 5 X per level: {church['lvlAns']}"
            assert max(len(q) for q in church["qs"]) <= 38, f"church questions should stay <= 38 chars for big stage fit: {max(len(q) for q in church['qs'])}"
            all_qs = [q for b in bank_info for q in b["qs"]]
            assert len(all_qs) == 210 and len(set(all_qs)) == 210, f"OX questions should be 210 unique: {len(all_qs)} / {len(set(all_qs))}"
            rev = [q for q in all_qs if "거꾸로" in q or "뒤집" in q or "반대로" in q]
            assert len(rev) <= 1, f"OX bank should have at most 1 거꾸로/뒤집/반대로 question: {rev}"
            assert host.locator("#oxLevelRow .ox-lv-pill").all_inner_texts() == ["전체", "하", "중", "상"], "host OX difficulty selector wrong"
            assert host.locator("#oxDurPresets .preset-chip").all_inner_texts() == ["5초", "10초", "15초", "20초"]
            assert host.locator("#oxDurPresets .preset-chip.active").inner_text() == "10초", "OX default duration should be 10초"
            assert host.locator("#oxDurCustom").input_value() == "10"
            assert host.locator("#oxAutoNextBtn").inner_text() == "⏭️ 자동 다음 문제: ON", "OX auto-next should default ON"
            assert host.locator("#oxResetPointsBtn").inner_text() == "🔄 OX 포인트 초기화 (새 세트 시작)"
            host.click('#oxCatRow .ox-cat-pill[data-ox-cat="family"]')
            host.wait_for_selector("#oxDeckPills .ox-q-pill", timeout=2500)
            assert host.locator("#oxDeckPills .ox-q-pill").count() == 10, "host OX deck should have 10 questions"
            assert "1/10" in host.locator(".ox-deck-info").inner_text()
            assert host.locator("#oxQLv").inner_text().startswith("난이도 ")
            assert (host.locator("#oxQuestion").input_value() or "").strip() and (host.locator("#oxExplain").input_value() or "").strip()
            host.click("#oxNextBtn")
            host.wait_for_function("document.querySelector('#oxDeckPills .ox-q-pill.active')?.textContent === '2'", timeout=2500)
            assert "2/10" in host.locator(".ox-deck-info").inner_text() and "▶ 다음 문제 (3/10)" in host.locator("#oxNextBtn").inner_text()
            host.click('#oxDeckPills .ox-q-pill[data-ox-qi="4"]')
            host.wait_for_function("document.querySelector('.ox-deck-info')?.textContent.includes('5/10')", timeout=2500)
            host.click("#oxDeckShuffle")
            host.wait_for_function("document.querySelector('.ox-deck-info')?.textContent.includes('1/10')", timeout=2500)
            # 난이도 필터: 하/중/상 각각 10문제 덱 + 난이도 배지
            for lv in ("하", "중", "상"):
                host.click(f'#oxLevelRow .ox-lv-pill[data-ox-lv="{lv}"]')
                host.wait_for_function(f"document.querySelector('#oxQLv')?.textContent === '난이도 {lv}'", timeout=2500)
                assert host.locator("#oxDeckPills .ox-q-pill").count() == 10, f"OX difficulty {lv} deck should have 10 questions"
                assert f"난이도 {lv}" in host.locator(".ox-deck-info").inner_text(), host.locator(".ox-deck-info").inner_text()
            host.click('#oxLevelRow .ox-lv-pill[data-ox-lv="전체"]')
            host.wait_for_function("document.querySelector('.ox-deck-info')?.textContent.includes('/10')", timeout=2500)
            host.click('#oxCatRow .ox-cat-pill[data-ox-cat="church"]')
            host.wait_for_function("document.querySelector('#oxCatRow .ox-cat-pill.active')?.dataset.oxCat === 'church'", timeout=2500)
            assert host.locator("#oxDeckPills .ox-q-pill").count() == 10, "church category should give a 10-question deck"
            assert "기독교·교회" in host.locator(".ox-deck-info").inner_text(), host.locator(".ox-deck-info").inner_text()
            assert (host.locator("#oxQuestion").input_value() or "").strip() and (host.locator("#oxExplain").input_value() or "").strip()
            host.screenshot(path=str(SHOTS / "host-ox-config.png"))
            host_settings_close(host)
            print("OK OX host: 7 categories × 30문제(하/중/상 각 10) · O/X 15:15 균형 · 중복 0 · 거꾸로 1개 이하 · 전체/하/중/상 10문제 덱, 10초 프리셋, 자동 다음 문제 ON, 포인트 초기화 버튼 · ✝️ 기독교·교회 30문제 추가")

            assert remote.locator("#rmOxCatRow .ox-cat-pill").count() == 7, "remote OX should list 7 categories"
            assert remote.locator('#rmOxCatRow .ox-cat-pill[data-ox-cat="wonkwang"]').count() == 0, "원광대학교 pill must be removed"
            remote.click('#rmOxCatRow .ox-cat-pill[data-ox-cat="church"]')
            remote.wait_for_function("document.querySelector('#rmOxCatRow .ox-cat-pill.active')?.dataset.oxCat === 'church'", timeout=2500)
            assert remote.locator("#rmOxDeckPills .ox-q-pill").count() == 10, "remote church category should give a 10-question deck"
            assert "기독교·교회" in remote.locator(".ox-deck-info").inner_text(), remote.locator(".ox-deck-info").inner_text()
            assert remote.evaluate("document.documentElement.scrollWidth <= window.innerWidth"), "remote OX config should not overflow horizontally on 390px"
            assert remote.locator("#rmOxLevelRow .ox-lv-pill").all_inner_texts() == ["전체", "하", "중", "상"]
            assert remote.locator("#rmOxDurPresets .preset-chip.active").inner_text() == "10초"
            assert remote.locator("#rmOxAutoNextBtn").inner_text() == "⏭️ 자동 다음 문제: ON"
            remote.click('#rmOxCatRow .ox-cat-pill[data-ox-cat="nonsense"]')
            remote.wait_for_selector("#rmOxDeckPills .ox-q-pill", timeout=2500)
            assert remote.locator("#rmOxDeckPills .ox-q-pill").count() == 10, "remote OX deck should have 10 questions"
            assert "넌센스" in remote.locator("#rmOxCatRow .ox-cat-pill.active").inner_text()
            # 원격에서도 난이도 '중' 선택 → 10문제 덱 + 난이도 배지
            remote.click('#rmOxLevelRow .ox-lv-pill[data-ox-lv="중"]')
            remote.wait_for_function("document.querySelector('#rmOxQLv')?.textContent === '난이도 중'", timeout=2500)
            assert remote.locator("#rmOxDeckPills .ox-q-pill").count() == 10
            assert "난이도 중" in remote.locator(".ox-deck-info").inner_text()
            q1 = remote.locator("#rmOxQuestion").input_value()
            ex1 = remote.locator("#rmOxExplain").input_value()
            assert q1.strip() and ex1.strip(), "selecting a category should auto-fill question + answer + explanation"
            assert "▶ 다음 문제 (2/10)" in remote.locator("#rmOxNextBtn").inner_text(), remote.locator("#rmOxNextBtn").inner_text()
            remote.click("#rmOxNextBtn")
            remote.wait_for_function("document.querySelector('#rmOxDeckPills .ox-q-pill.active')?.textContent === '2'", timeout=2500)
            q2 = remote.locator("#rmOxQuestion").input_value()
            assert q2 != q1 and "▶ 다음 문제 (3/10)" in remote.locator("#rmOxNextBtn").inner_text(), "다음 문제 button should advance to the next question"
            remote.click('#rmOxDeckPills .ox-q-pill[data-ox-qi="7"]')
            remote.wait_for_function("document.querySelector('.ox-deck-info')?.textContent.includes('8/10')", timeout=2500)
            deck_q = remote.locator("#rmOxQuestion").input_value().strip()
            deck_ex = remote.locator("#rmOxExplain").input_value().strip()
            deck_ans = remote.locator("#rmOxAnsSeg button.active").get_attribute("data-ans")
            assert deck_ans in ("O", "X"), "deck question should auto-fill the answer"
            print("OK OX remote: 난이도 '중' 10문제 덱 + next/pills — 8/10 문제 사용 (정답", deck_ans + ")")

            remote.click("#rmStart")
            host.wait_for_selector("#countdownOverlay", state="visible", timeout=2500)
            remote.wait_for_selector("#rmMiniStage .rms-countdown", timeout=2000)
            assert "START!" in remote.locator("#rmMiniStage").inner_text()
            aud.wait_for_selector("#btnOxO", timeout=7000)
            aud.wait_for_function("document.body.classList.contains('aud-game-mode')", timeout=1500)
            host.wait_for_function("window.QRRecBGM.getState().mood === 'quiz'", timeout=4000)
            host.wait_for_selector("#countdownOverlay", state="hidden", timeout=6500)
            aud.wait_for_selector("#audCountdown", state="hidden", timeout=3000)
            ox_layout = aud.evaluate("""() => {
              const q = document.getElementById('audOxQuestion');
              const o = document.getElementById('btnOxO').getBoundingClientRect();
              const x = document.getElementById('btnOxX').getBoundingClientRect();
              const qb = q ? q.getBoundingClientRect() : null;
              return { sw: document.documentElement.scrollWidth, iw: window.innerWidth, oxH: Math.round(o.height), oxW: Math.round(o.width),
                qText: q ? q.textContent : '', qVisible: !!(qb && qb.width > 0 && qb.height > 0 && qb.top >= 0 && qb.bottom <= window.innerHeight),
                qBottom: qb ? Math.round(qb.bottom) : 0, btnTop: Math.round(Math.min(o.top, x.top)), btnBottom: Math.round(Math.max(o.bottom, x.bottom)),
                scrollH: document.documentElement.scrollHeight, innerH: window.innerHeight, chat: getComputedStyle(document.getElementById('chatDock')).display };
            }""")
            assert ox_layout["chat"] == "none" and ox_layout["sw"] <= ox_layout["iw"], f"OX game mode layout wrong: {ox_layout}"
            assert 90 <= ox_layout["oxH"] <= 190, f"OX buttons should be compact (~112-156px), not full-height: {ox_layout}"
            assert ox_layout["qText"].strip() == deck_q and ox_layout["qVisible"], f"audience OX question should be visible above buttons: {ox_layout} deck_q={deck_q!r}"
            assert ox_layout["qBottom"] <= ox_layout["btnTop"] + 2, f"OX question should sit right above O/X buttons: {ox_layout}"
            assert ox_layout["btnBottom"] <= ox_layout["innerH"] and ox_layout["scrollH"] <= ox_layout["innerH"] + 2, f"OX question + buttons should fit one screen without scrolling: {ox_layout}"
            aud.screenshot(path=str(SHOTS / "audience-ox-question-390.png"))
            host_snap = host.evaluate("""() => ({
              cat: document.querySelector('.ox-cat-badge')?.textContent || '',
              lv: document.querySelector('.ox-level-badge')?.textContent || '',
              deck: document.querySelector('.ox-deck-badge')?.textContent || '',
              q: document.querySelector('.ox-question')?.textContent || '',
              expl: document.querySelectorAll('.ox-explain-box').length,
              timer: document.querySelector('#gsTimer')?.textContent || ''
            })""")
            assert "넌센스" in host_snap["cat"], host_snap
            assert "8/10" in host_snap["deck"], host_snap
            assert host_snap["lv"] == "난이도 중", f"host OX should show 난이도 중 badge: {host_snap}"
            assert deck_q in host_snap["q"], f"host OX question mismatch: {host_snap['q']}"
            assert host_snap["expl"] == 0, "explanation should only appear after reveal on host"
            assert host_snap["timer"] in ("10초", "9초", "8초"), f"OX timer should start from 10s: {host_snap['timer']}"
            remote_snap = remote.evaluate("""() => ({
              q: document.querySelector('#rmMiniStage .rms-ox-q')?.innerText || '',
              mini: document.querySelector('#rmMiniStage')?.innerText || '',
              timer: document.querySelector('#rmsTimerBig')?.textContent || '',
              expl: document.querySelectorAll('.rl-ox-explain').length,
              lq: document.querySelector('.rl-ox-q')?.innerText || ''
            })""")
            assert deck_q in remote_snap["q"], f"remote mini stage question missing: {remote_snap}"
            assert "난이도 중" in remote_snap["mini"] and "8/10" in remote_snap["mini"], remote_snap
            assert remote_snap["timer"] in ("10초", "9초", "8초"), f"remote mini timer should start from 10s: {remote_snap['timer']}"
            assert remote_snap["expl"] == 0, "explanation should only appear after reveal on remote"
            assert len(remote_snap["lq"]) > 3
            aud.wait_for_function("document.querySelector('#audOxPointsBar') && document.querySelector('.ox-level-badge.lv-중')", timeout=2000)
            host.screenshot(path=str(SHOTS / "host-ox-playing.png"))
            aud_btn = aud.locator("#btnOxX" if deck_ans == "X" else "#btnOxO")
            aud_btn.tap()
            aud.wait_for_selector("#btnOx%s.selected" % deck_ans, timeout=3000)
            assert aud_btn.is_disabled()
            assert "완료" in aud.locator("#audOxMsg").inner_text()
            aud.screenshot(path=str(SHOTS / "audience-ox.png"))
            reveal_if_playing(host, remote)
            host.wait_for_selector(".game-stage.gs-ended", timeout=4000)
            # 5초 뒤 자동으로 다음 문제(9/10)로 넘어가므로 공개 직후 한 번에 빠르게 확인
            host_snap = host.evaluate("""() => ({
              expl: document.querySelector('.ox-explain-box')?.innerText || '',
              banner: document.querySelector('.gs-autonext-banner')?.innerText || '',
              cd: document.querySelector('#gsOxAutoNext')?.textContent || '',
              rank: document.querySelector('#gsOxRankBoard')?.innerText || ''
            })""")
            assert deck_ex in host_snap["expl"], f"host explanation missing: {host_snap['expl']}"
            assert "자동 다음 문제" in host_snap["banner"], f"host auto-next banner missing: {host_snap['banner']}"
            ox_cd = float(host_snap["cd"] or 0)
            assert 0 < ox_cd <= 5.0, f"OX auto-next countdown should start from 5s: {host_snap['cd']!r}"
            assert "OX 포인트 순위" in host_snap["rank"], f"host OX rank board missing: {host_snap['rank']}"
            remote_snap = remote.evaluate("""() => ({
              expl: document.querySelector('.rl-ox-explain')?.innerText || '',
              ans: document.querySelector('.rl-ox-ans')?.innerText || '',
              auto: document.querySelectorAll('.rl-autonext').length,
              board: document.querySelector('#rmOxPointsBoard')?.innerText || '',
              res: document.querySelector('#rmRoundResults')?.innerText || '',
              mini: document.querySelector('#rmMiniStage')?.innerText || '',
              miniAuto: document.querySelectorAll('#rmMiniStage .rms-autonext').length
            })""")
            assert deck_ex in remote_snap["expl"], f"remote explanation missing: {remote_snap['expl']}"
            assert "정답은" in remote_snap["ans"]
            assert remote_snap["auto"] >= 1, "remote should show auto-next countdown"
            assert "P" in remote_snap["board"], f"remote OX points board missing: {remote_snap['board']}"
            assert "P" in remote_snap["res"] and "🏆 당첨" not in remote_snap["res"], f"remote OX result should show points ranking (no 당첨 badge): {remote_snap['res']}"
            assert "정답" in remote_snap["mini"] and deck_ex in remote_snap["mini"], f"remote mini stage should show revealed answer+explain: {remote_snap['mini']}"
            assert remote_snap["miniAuto"] == 1, "remote mini stage should show auto-next countdown"
            aud.wait_for_selector("#audMyRank", timeout=3000)
            ox_rank_text = aud.locator("#audMyRank").inner_text()
            assert "내 OX 포인트" in ox_rank_text and "정답" in ox_rank_text and deck_ans in ox_rank_text and "P" in ox_rank_text, f"OX own points card wrong: {ox_rank_text}"
            host.screenshot(path=str(SHOTS / "host-ox-points.png"))
            # ⏭️ 자동 다음 문제: 5초 후 자동으로 9/10 문제가 3초 카운트다운 없이 바로 시작
            host.evaluate("""() => {
              window.__cdShownAfterReveal = false;
              const ov = document.getElementById('countdownOverlay');
              const mo = new MutationObserver(() => { if (ov && !ov.classList.contains('hidden')) window.__cdShownAfterReveal = true; });
              mo.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
              window.__cdObs = mo;
            }""")
            host.wait_for_function("document.querySelector('.ox-deck-badge')?.textContent.includes('9/10')", timeout=9000)
            assert host.evaluate("() => window.__cdShownAfterReveal") is False, "auto-next 9/10 (2nd+ question) must skip the 3s countdown overlay"
            host.evaluate("() => { if (window.__cdObs) window.__cdObs.disconnect(); }")
            assert host.locator("#countdownOverlay").is_hidden(), "countdown overlay should stay hidden on auto-next"
            aud.wait_for_selector("#btnOxO", timeout=5000)
            remote.wait_for_function("(document.querySelector('#rmMiniStage')?.textContent || '').includes('9/10')", timeout=4000)
            assert "9/10" in host.locator(".ox-deck-badge").inner_text()
            ox_t2 = host.locator("#gsTimer").inner_text()
            assert ox_t2 in ("10초", "9초", "8초", "7초"), f"auto-next OX timer should start from ~10s: {ox_t2}"
            print(f"OK OX auto-next: 5초 대기({ox_cd:.1f}초 남음 배너) 후 카운트다운 없이 바로 9/10 문제 시작 (host/remote/audience 동기화)")
            # 9/10 자동 시작 후에도 /join OX 선택 잠금이 초기화되어 다시 탭 가능 + 문제·버튼 레이아웃 유지
            ox_q9 = host.locator(".ox-question").inner_text().strip()
            aud.wait_for_function("document.querySelector('#audOxQuestion')?.textContent === " + json.dumps(ox_q9), timeout=2500)
            assert aud.locator("#btnOxO").is_enabled() and aud.locator("#btnOxX").is_enabled(), "auto-advance must reset OX buttons for the next question"
            aud.locator("#btnOxO").tap()
            aud.wait_for_selector("#btnOxO.selected", timeout=2500)
            assert "완료" in aud.locator("#audOxMsg").inner_text()
            ox9_layout = aud.evaluate("""() => { const o = document.getElementById('btnOxO').getBoundingClientRect(); return { h: Math.round(o.height), sh: document.documentElement.scrollHeight, ih: window.innerHeight }; }""")
            assert 90 <= ox9_layout["h"] <= 190 and ox9_layout["sh"] <= ox9_layout["ih"] + 2, f"OX 2nd question layout wrong: {ox9_layout}"
            print("OK OX 9/10 auto-start: /join O/X 버튼 잠금 초기화·재탭 성공 + 컴팩트 레이아웃 유지")

            # ── 수동 모드(⏭️ 자동 다음 문제 OFF): 공개 후 자동으로 넘어가지 않고 ▶ 다음 문제 버튼으로 10/10 → 2/10 → 3/10 이어서 출제
            remote.click("#rmOxAutoNextBtn")
            remote.wait_for_function("document.querySelector('#rmOxAutoNextBtn').textContent.includes('OFF')", timeout=2500)
            host.wait_for_function("document.querySelector('#oxAutoNextBtn')?.textContent.includes('OFF')", timeout=2500)
            reveal_if_playing(host, remote)
            host.wait_for_selector(".game-stage.gs-ended", timeout=4000)
            host.wait_for_selector(".gs-manualnext-banner", timeout=2500)
            assert "▶ 다음 문제 (10/10)" in host.locator(".gs-manualnext-banner").inner_text(), host.locator(".gs-manualnext-banner").inner_text()
            assert host.locator("#btnStart").inner_text() == "▶ 다음 문제 (10/10)", host.locator("#btnStart").inner_text()
            remote.wait_for_function("document.querySelector('#rmStart').textContent === '▶ 다음 문제 (10/10)'", timeout=2500)
            assert remote.locator("#rmStart").inner_text() == "▶ 다음 문제 (10/10)" and remote.locator("#rmNext").inner_text() == "▶ 다음 문제 (10/10)"
            assert "▶ 다음 문제 (10/10)" in remote.locator("#rmLiveNote").inner_text(), remote.locator("#rmLiveNote").inner_text()
            assert remote.locator("#rmMiniStage .rms-manualnext").count() == 1
            time.sleep(1.3)
            assert host.locator(".game-stage.gs-ended").count() == 1 and "9/10" in host.locator(".ox-deck-badge").inner_text(), "manual OX must not auto-advance after reveal"
            # /host ▶ 다음 문제 클릭 → 10/10 문제가 3초 카운트다운 없이 바로 시작
            host.evaluate("""() => {
              window.__cdShownManual = false;
              const ov = document.getElementById('countdownOverlay');
              const mo = new MutationObserver(() => { if (ov && !ov.classList.contains('hidden')) window.__cdShownManual = true; });
              mo.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
              window.__cdObsManual = mo;
            }""")
            host.click("#btnStart")
            host.wait_for_function("document.querySelector('.ox-deck-badge')?.textContent.includes('10/10')", timeout=3000)
            assert host.evaluate("() => window.__cdShownManual") is False, "manual next 10/10 from /host must skip the 3s countdown overlay"
            host.evaluate("() => { if (window.__cdObsManual) window.__cdObsManual.disconnect(); }")
            host.wait_for_function("!!document.querySelector('.game-stage:not(.gs-ended)')", timeout=2500)
            remote.wait_for_function("(document.querySelector('#rmMiniStage')?.textContent || '').includes('10/10')", timeout=3000)
            aud.wait_for_selector("#btnOxO", timeout=3000)
            # 마지막 문제 공개 → 세트 완료 표시 (자동 넘김 없음)
            reveal_if_playing(host, remote)
            host.wait_for_selector(".game-stage.gs-ended", timeout=4000)
            host.wait_for_selector(".gs-setdone-banner", timeout=2500)
            assert "세트 완료" in host.locator(".gs-setdone-banner").inner_text()
            assert host.locator(".gs-manualnext-banner").count() == 0, "last question should show 세트 완료, not 다음 문제"
            assert "▶ 다음 문제" not in host.locator("#btnStart").inner_text(), host.locator("#btnStart").inner_text()
            remote.wait_for_selector("#rmMiniStage .rms-setdone", timeout=3000)
            assert "세트 완료" in remote.locator("#rmMiniStage .rms-setdone").inner_text()
            assert "▶ 다음 문제" not in remote.locator("#rmStart").inner_text()
            time.sleep(1.2)
            assert "10/10" in host.locator(".ox-deck-badge").inner_text() and host.locator(".game-stage.gs-ended").count() == 1, "set-complete must not auto-loop"
            # 🏆 세트 완료: /host · /remote · /join 모두에 최종 1~5등 보드가 크게 보여야 함
            host.wait_for_selector(".gs-final-title", timeout=2500)
            assert "OX 퀴즈 최종 1~5등" in host.locator(".gs-final-title").inner_text(), host.locator(".gs-final-title").inner_text()
            ox_final_text = host.locator("#gsOxRankBoard").inner_text()
            assert "OX 최종 1~5등" in ox_final_text and "OX 포인트 순위" in ox_final_text and "P" in ox_final_text and "🥇" in ox_final_text, ox_final_text
            ox_board_box = host.locator("#gsOxRankBoard").bounding_box()
            ox_stage_box = host.locator(".stage-wrap").bounding_box()
            assert ox_board_box and ox_stage_box and ox_board_box["y"] >= ox_stage_box["y"] and ox_board_box["y"] + ox_board_box["height"] <= ox_stage_box["y"] + ox_stage_box["height"] + 2, f"OX final board should be fully visible inside the stage: {ox_board_box} vs {ox_stage_box}"
            # 🖥 1280×720(노트북·프로젝터)에서도 세트 완료 최종 1~5등 보드가 무대 안에 100% 들어오는지 확인
            host.set_viewport_size({"width": 1280, "height": 720})
            host.wait_for_timeout(280)
            ox_final_720 = host.evaluate("""() => {
              const stage = document.querySelector('.stage-wrap').getBoundingClientRect();
              const center = document.querySelector('.gs-ox-center');
              const out = [];
              document.querySelectorAll('.game-stage .gs-ox-center *').forEach(e => {
                const r = e.getBoundingClientRect();
                if (r.width > 0 && r.height > 0 && (r.top < stage.top - 1 || r.bottom > stage.bottom + 1 || r.left < stage.left - 1 || r.right > stage.right + 1)) out.push((e.className || e.tagName) + ':' + Math.round(r.top) + '-' + Math.round(r.bottom));
              });
              return { stage: [Math.round(stage.top), Math.round(stage.bottom)], center: center ? [center.scrollHeight, center.clientHeight] : null, out };
            }""")
            assert ox_final_720["center"][0] <= ox_final_720["center"][1] + 1.5, f"OX final 1280×720 center overflow: {ox_final_720}"
            assert ox_final_720["out"] == [], f"OX final 1280×720 clipped elements: {ox_final_720['out'][:5]}"
            host.set_viewport_size({"width": 1440, "height": 900})
            host.wait_for_timeout(280)
            assert host.locator("#btnStart").inner_text() == "🔄 새 세트 시작!", host.locator("#btnStart").inner_text()
            remote.wait_for_selector("#rmMiniStage .rms-final-rank", timeout=3000)
            rm_final = remote.locator("#rmMiniStage").inner_text()
            assert "OX 최종 1~5등" in rm_final and "P" in rm_final and "정답" in rm_final, rm_final
            assert "OX 최종 1~5등" in (remote.locator("#rmLiveNote").inner_text() + remote.locator("#rmRoundResults").inner_text()), remote.locator("#rmLiveNote").inner_text()
            remote.screenshot(path=str(SHOTS / "remote-ox-setdone-390.png"))
            aud.wait_for_selector("#audMyRank", timeout=3000)
            aud_final_rank = aud.locator("#audMyRank").inner_text()
            assert "내 OX 포인트" in aud_final_rank and "최종" in aud_final_rank and "위" in aud_final_rank, aud_final_rank
            aud_final_card = aud.locator(".aud-result-card").inner_text()
            assert "OX 최종 1~5등" in aud_final_card and "P" in aud_final_card, aud_final_card
            aud.screenshot(path=str(SHOTS / "audience-ox-setdone-390.png"))
            host.screenshot(path=str(SHOTS / "host-ox-setdone.png"))
            host.screenshot(path=str(SHOTS / "host-ox-manual-setdone.png"))
            print("OK OX 세트 완료: /host 대형 '🏆 OX 퀴즈 최종 1~5등' 보드 · /remote 미니 무대 최종 순위 · /join 내 최종 순위 + TOP 5 표시")
            print("OK OX 수동 모드: 공개 후 자동 넘김 없음 → /host ▶ 다음 문제(10/10, 카운트다운 생략) → 세트 완료 표시")

            # /remote ▶ 다음 문제: 새 덱(1/10) → 2/10 → 3/10 연속 진행
            remote.click("#rmOxDeckShuffle")
            remote.wait_for_function("document.querySelector('.ox-deck-info')?.textContent.includes('1/10')", timeout=2500)
            remote.click("#rmStart")
            host.wait_for_selector("#countdownOverlay", state="visible", timeout=2500)
            host.wait_for_selector("#countdownOverlay", state="hidden", timeout=6500)
            aud.wait_for_selector("#btnOxO", timeout=7000)
            aud.wait_for_selector("#audCountdown", state="hidden", timeout=3000)
            host.wait_for_function("!!document.querySelector('.game-stage:not(.gs-ended)')", timeout=3000)
            reveal_if_playing(host, remote)
            host.wait_for_selector(".game-stage.gs-ended", timeout=4000)
            remote.wait_for_function("document.querySelector('#rmStart').textContent === '▶ 다음 문제 (2/10)'", timeout=3000)
            time.sleep(1.2)
            assert "1/10" in host.locator(".ox-deck-badge").inner_text() and host.locator(".game-stage.gs-ended").count() == 1, "manual OX 1/10 must not auto-advance"
            host.evaluate("""() => {
              window.__cdShownManual2 = false;
              const ov = document.getElementById('countdownOverlay');
              const mo = new MutationObserver(() => { if (ov && !ov.classList.contains('hidden')) window.__cdShownManual2 = true; });
              mo.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
              window.__cdObsManual2 = mo;
            }""")
            remote.click("#rmStart")
            host.wait_for_function("document.querySelector('.ox-deck-badge')?.textContent.includes('2/10')", timeout=3000)
            assert host.evaluate("() => window.__cdShownManual2") is False, "manual next 2/10 from /remote must skip the 3s countdown overlay"
            host.evaluate("() => { if (window.__cdObsManual2) window.__cdObsManual2.disconnect(); }")
            host.wait_for_function("!!document.querySelector('.game-stage:not(.gs-ended)')", timeout=2500)
            remote.wait_for_function("(document.querySelector('#rmMiniStage')?.textContent || '').includes('2/10')", timeout=3000)
            aud.wait_for_selector("#btnOxO", timeout=3000)
            reveal_if_playing(host, remote)
            host.wait_for_selector(".game-stage.gs-ended", timeout=4000)
            remote.wait_for_function("document.querySelector('#rmStart').textContent === '▶ 다음 문제 (3/10)'", timeout=3000)
            remote.click("#rmStart")
            host.wait_for_function("document.querySelector('.ox-deck-badge')?.textContent.includes('3/10')", timeout=3000)
            host.wait_for_function("!!document.querySelector('.game-stage:not(.gs-ended)')", timeout=2500)
            print("OK OX 수동 모드 /remote: 1/10 공개 후 자동 넘김 없음 → ▶ 다음 문제 2/10 → 3/10 연속 진행 (카운트다운 생략)")
            # 수동 모드 검증 끝 — 자동 다음 문제 다시 ON (이어지는 OFF 토글 테스트를 위해)
            remote.click("#rmOxAutoNextBtn")
            remote.wait_for_function("document.querySelector('#rmOxAutoNextBtn').textContent.includes('ON')", timeout=2500)
            host.wait_for_function("document.querySelector('#oxAutoNextBtn')?.textContent.includes('ON')", timeout=2500)

            # 🔄 OX 포인트 초기화 버튼 (리모컨) → host·remote 순위 초기화
            remote.click("#rmOxResetPointsBtn")
            remote.wait_for_function("document.querySelector('#rmOxPointsTopRows')?.textContent.includes('아직 OX 포인트가 없어요')", timeout=2500)
            host.wait_for_function("document.querySelector('#oxPointsTopRows')?.textContent.includes('아직 OX 포인트가 없어요')", timeout=2500)
            print("OK remote 🔄 OX 포인트 초기화 (새 세트 시작) button clears OX points on host & remote")

            # ⏭️ 자동 다음 문제 OFF 토글 (버튼 클릭 → 서버 상태 반영 → host/remote OFF)
            remote.click("#rmOxAutoNextBtn")
            remote.wait_for_function("document.querySelector('#rmOxAutoNextBtn').textContent.includes('OFF')", timeout=2500)
            host.wait_for_function("document.querySelector('#oxAutoNextBtn')?.textContent.includes('OFF')", timeout=2500)
            print("OK ⏭️ 자동 다음 문제 OFF 토글 (remote 클릭 → host 반영)")

            # manual custom question editing still supported (no deck/level badges, auto-next 없음)
            remote.fill("#rmOxQuestion", "UI 테스트: 대한민국의 수도는 서울이다.")
            remote.click('#rmOxAnsSeg button[data-ans="O"]')
            remote.fill("#rmOxExplain", "서울은 대한민국의 수도예요.")
            remote.once("dialog", lambda d: d.accept())  # 진행 중인 9/10 라운드를 멈추고 다시 시작 confirm 수락
            remote.click("#rmStart")
            host.wait_for_selector("#countdownOverlay", state="visible", timeout=2500)
            aud.wait_for_selector("#btnOxO", timeout=7000)
            host.wait_for_selector("#countdownOverlay", state="hidden", timeout=6500)
            aud.wait_for_selector("#audCountdown", state="hidden", timeout=3000)
            aud.locator("#btnOxO").tap()
            aud.wait_for_selector("#btnOxO.selected", timeout=3000)
            reveal_if_playing(host, remote)
            host.wait_for_selector(".game-stage.gs-ended", timeout=4000)
            assert "대한민국의 수도는 서울이다" in host.locator(".ox-question").inner_text()
            assert "서울은 대한민국의 수도예요." in host.locator(".ox-explain-box").inner_text()
            assert host.locator(".ox-cat-badge").count() == 0, "custom OX question should not show a deck category badge"
            assert host.locator(".ox-level-badge").count() == 0, "custom OX question should not show a difficulty badge"
            assert host.locator(".gs-autonext-banner").count() == 0, "custom single question should not auto-advance"
            remote.wait_for_function("(document.querySelector('.rl-ox-explain')?.textContent || '').includes('서울은 대한민국의 수도예요.')", timeout=4000)
            # 자동 다음 문제 다시 ON
            remote.click("#rmOxAutoNextBtn")
            remote.wait_for_function("document.querySelector('#rmOxAutoNextBtn').textContent.includes('ON')", timeout=2500)
            print("OK OX: manual custom question/answer/explanation editing still works")

            # 8a-2. ⏭️ OX 자동 다음 문제 ON: 3연속 자동 진행(1/10 → 2/10 → 3/10) — 1번만 3초 카운트다운, 2번째부터 생략,
            #       타이머 종료 시 자동 정답 공개(수동 버튼 없이) · 5초 뒤 자동 다음 문제 · /join 매 문제 재탭 성공
            remote.click('#rmOxCatRow .ox-cat-pill[data-ox-cat="life"]')
            remote.wait_for_function("document.querySelector('.ox-deck-info')?.textContent.includes('1/10')", timeout=2500)
            remote.fill("#rmOxDurCustom", "3")
            remote.dispatch_event("#rmOxDurCustom", "change")
            remote.wait_for_function("document.querySelector('#rmOxDurCustom')?.value === '3'", timeout=2500)
            remote.click("#rmOxResetPointsBtn")
            remote.wait_for_function("document.querySelector('#rmOxPointsTopRows')?.textContent.includes('아직 OX 포인트가 없어요')", timeout=2500)
            remote.click("#rmStart")
            host.wait_for_selector("#countdownOverlay", state="visible", timeout=2500)
            host.wait_for_selector("#countdownOverlay", state="hidden", timeout=6500)
            for qi in (1, 2, 3):
                host.wait_for_function(f"document.querySelector('.ox-deck-badge')?.textContent.includes('{qi}/10') && !!document.querySelector('.game-stage:not(.gs-ended)')", timeout=4000 if qi == 1 else 9000)
                aud.wait_for_selector("#audCountdown", state="hidden", timeout=2500)
                aud.wait_for_function("!!document.querySelector('#btnOxO') && !document.querySelector('#btnOxO').disabled", timeout=4000)
                ox_auto_q = host.locator(".ox-question").inner_text().strip()
                aud.wait_for_function("document.querySelector('#audOxQuestion')?.textContent === " + json.dumps(ox_auto_q), timeout=2500)
                ox_lay = aud.evaluate("""() => { const q = document.getElementById('audOxQuestion').getBoundingClientRect(); const o = document.getElementById('btnOxO').getBoundingClientRect(); return { h: Math.round(o.height), qBottom: Math.round(q.bottom), btnTop: Math.round(o.top), sh: document.documentElement.scrollHeight, ih: window.innerHeight }; }""")
                assert 90 <= ox_lay["h"] <= 190 and ox_lay["qBottom"] <= ox_lay["btnTop"] + 2 and ox_lay["sh"] <= ox_lay["ih"] + 2, f"OX auto Q{qi} layout wrong: {ox_lay}"
                aud.locator("#btnOxO").tap()
                aud.wait_for_selector("#btnOxO.selected", timeout=2500)
                assert "완료" in aud.locator("#audOxMsg").inner_text(), f"OX auto Q{qi} tap feedback missing"
                # 수동 공개 버튼 없이 타이머 종료 → 자동 정답 공개
                t_rev = time.monotonic()
                host.wait_for_selector(".game-stage.gs-ended", timeout=6500)
                assert time.monotonic() - t_rev >= 1.0, f"OX auto Q{qi} revealed suspiciously early"
                assert host.locator(".ox-explain-box").count() == 1 and host.locator("#gsOxRankBoard").is_visible(), f"OX auto Q{qi} reveal UI missing"
                ord_text = host.locator(".ox-order-line").inner_text()
                assert "1번째" in ord_text and "초" in ord_text and "+150P" in ord_text, f"OX auto Q{qi} reveal should show 1st +150P press order + response time: {ord_text}"
                gains = host.locator("#gsOxRankBoard .orr-gain").all_inner_texts()
                assert len(gains) >= 1 and all(g in ("+150P", "+120P", "+100P", "+80P", "+0P") for g in gains), f"OX auto Q{qi} rank board gains wrong: {gains}"
                if qi < 3:
                    host.wait_for_selector(".gs-autonext-banner", timeout=2500)
                    host.wait_for_function(f"document.querySelector('.ox-deck-badge')?.textContent.includes('{qi + 1}/10') && !!document.querySelector('.game-stage:not(.gs-ended)')", timeout=9000)
                    assert host.locator("#countdownOverlay").is_hidden(), f"OX auto-next Q{qi + 1} must skip the 3s countdown"
                    aud.wait_for_function("!!document.querySelector('#btnOxO') && !document.querySelector('#btnOxO').disabled", timeout=3000)
            print("OK OX 자동 진행 3연속: 1/10 카운트다운 → 타이머 종료 시 자동 정답 공개(수동 버튼 없이) → 5초 뒤 2/10·3/10 카운트다운 없이 자동 시작 · 매 문제 /join 재탭 성공 · 1번째 정답 +150P 표시")

            # 8b. 🔤 초성 퀴즈: 6 카테고리 × 난이도(전체/하/중/상) 10문제 덱 + 포인트 + 자동 다음 문제
            host_pick_game(host, "chosung")
            host.wait_for_function("document.querySelector('#configPanel').textContent.includes('초성 문제 카테고리')", timeout=3000)
            assert host.locator("#csCatRow .ox-cat-pill").count() == 6, "host chosung should list 6 categories"
            host_cats = host.locator("#csCatRow .ox-cat-pill").all_inner_texts()
            for nm in ("동물", "과일·채소", "음식·간식", "나라·지역", "영화·노래·예능", "사물·생활"):
                assert any(nm in t for t in host_cats), f"chosung category missing: {nm} in {host_cats}"
            assert host.locator("#csLevelRow .ox-lv-pill").all_inner_texts() == ["전체", "하", "중", "상"]
            assert host.locator("#csDurPresets .preset-chip").all_inner_texts() == ["10초", "15초", "20초"]
            assert host.locator("#csDurPresets .preset-chip.active").inner_text() == "15초"
            assert host.locator("#chosungAutoNextBtn").inner_text() == "⏭️ 자동 다음 문제: ON"
            assert host.locator("#chosungResetPointsBtn").inner_text() == "🔄 초성 포인트 초기화"
            host.click('#csCatRow .ox-cat-pill[data-cs-cat="animal"]')
            host.wait_for_selector("#csDeckPills .ox-q-pill", timeout=2500)
            assert host.locator("#csDeckPills .ox-q-pill").count() == 10
            assert "동물" in host.locator(".ox-deck-info").inner_text() and "1/10" in host.locator(".ox-deck-info").inner_text()
            for lv in ("하", "중", "상"):
                host.click(f'#csLevelRow .ox-lv-pill[data-cs-lv="{lv}"]')
                host.wait_for_function(f"document.querySelector('#csQLv')?.textContent === '난이도 {lv}'", timeout=2500)
                assert host.locator("#csDeckPills .ox-q-pill").count() == 10, f"chosung difficulty {lv} deck should have 10 questions"
            host.click('#csLevelRow .ox-lv-pill[data-cs-lv="전체"]')
            host.wait_for_function("document.querySelector('.ox-deck-info')?.textContent.includes('/10')", timeout=2500)
            host.click("#csNextBtn")
            host.wait_for_function("document.querySelector('#csDeckPills .ox-q-pill.active')?.textContent === '2'", timeout=2500)
            assert "2/10" in host.locator(".ox-deck-info").inner_text()
            host.click("#csDeckShuffle")
            host.wait_for_function("document.querySelector('.ox-deck-info')?.textContent.includes('1/10')", timeout=2500)
            host.screenshot(path=str(SHOTS / "host-chosung-config.png"))
            host_settings_close(host)
            print("OK 초성 host: 6 카테고리 + 난이도(전체/하/중/상) 10문제 덱 + 15초 프리셋 + 자동 다음 문제 ON + 포인트 초기화")

            assert remote.locator("#rmCsCatRow .ox-cat-pill").count() == 6
            remote.click('#rmCsCatRow .ox-cat-pill[data-cs-cat="food"]')
            remote.wait_for_selector("#rmCsDeckPills .ox-q-pill", timeout=2500)
            assert remote.locator("#rmCsDeckPills .ox-q-pill").count() == 10
            assert "음식·간식" in remote.locator("#rmCsCatRow .ox-cat-pill.active").inner_text()
            remote.click('#rmCsLevelRow .ox-lv-pill[data-cs-lv="상"]')
            remote.wait_for_function("document.querySelector('#rmCsQLv')?.textContent === '난이도 상'", timeout=2500)
            assert remote.locator("#rmCsDeckPills .ox-q-pill").count() == 10
            assert "난이도 상" in remote.locator(".ox-deck-info").inner_text()
            assert remote.locator("#rmCsDurPresets .preset-chip.active").inner_text() == "15초"
            remote.click('#rmCsDurPresets .preset-chip[data-cs-dur="10"]')
            assert remote.locator("#rmCsDurCustom").input_value() == "10"
            remote.click('#rmCsDurPresets .preset-chip[data-cs-dur="15"]')
            assert remote.locator("#rmCsDurCustom").input_value() == "15"
            remote.click('#rmCsDeckPills .ox-q-pill[data-cs-qi="7"]')
            remote.wait_for_function("document.querySelector('.ox-deck-info')?.textContent.includes('8/10')", timeout=2500)
            cs_q = remote.locator("#rmCsAnswer").input_value().strip()
            cs_hint = remote.locator("#rmCsHint").input_value().strip()
            cs_chars = remote.locator("#rmCsChars").input_value().strip()
            assert cs_q and cs_chars, "chosung deck should auto-fill answer + chosung"
            print("OK 초성 remote: 음식·간식 난이도 상 8/10 —", cs_q, cs_chars)
            remote.click("#rmStart")
            host.wait_for_selector("#countdownOverlay", state="visible", timeout=2500)
            remote.wait_for_selector("#rmMiniStage .rms-countdown", timeout=2000)
            assert "START!" in remote.locator("#rmMiniStage").inner_text()
            aud.wait_for_selector("#audChosungForm", timeout=7000)
            aud.wait_for_function("document.body.classList.contains('aud-game-mode')", timeout=1500)
            host.wait_for_selector("#countdownOverlay", state="hidden", timeout=6500)
            aud.wait_for_selector("#audCountdown", state="hidden", timeout=3000)
            host.wait_for_function("document.querySelector('.chosung-chars')?.textContent.includes(" + json.dumps(cs_chars) + ")", timeout=4000)
            assert "8/10" in host.locator(".ox-deck-badge").inner_text()
            assert host.locator(".ox-level-badge.lv-상").count() == 1, "host chosung should show 난이도 상 badge"
            assert host.locator("#gsChosungRankBoard").count() == 1
            assert aud.locator("#audChosungPointsBar").count() == 1, "audience chosung should show points bar"
            assert aud.locator(".ox-level-badge.lv-상").count() == 1, "audience chosung should show difficulty badge"
            remote.wait_for_selector("#rmMiniStage .rms-cs-chars", timeout=3000)
            assert cs_hint in remote.locator("#rmMiniStage").inner_text() and "음식·간식" in remote.locator("#rmMiniStage").inner_text()
            aud.fill("#audChosungInput", cs_q)
            aud.click("#audChosungSubmit")
            aud.wait_for_function("(document.querySelector('#audChosungMsg')?.textContent || '').includes('정답')", timeout=3000)
            cs_msg = aud.locator("#audChosungMsg").inner_text()
            assert any(x in cs_msg for x in ("+150P", "+120P", "+100P", "+80P")), f"chosung correct feedback should preview points: {cs_msg}"
            aud.screenshot(path=str(SHOTS / "audience-chosung.png"))
            reveal_if_playing(host, remote)
            host.wait_for_selector(".game-stage.gs-ended", timeout=4000)
            assert cs_q in host.locator(".chosung-answer-box").inner_text()
            assert "초성 포인트 순위" in host.locator("#gsChosungRankBoard").inner_text()
            host.wait_for_selector(".gs-autonext-banner", timeout=2000)
            cs_cd = float(host.locator("#gsChosungAutoNext").inner_text() or 0)
            assert 0 < cs_cd <= 5.0, f"chosung auto-next countdown should start from 5s: {cs_cd}"
            assert remote.locator(".rl-autonext").count() == 1
            aud.wait_for_selector("#audMyRank", timeout=3000)
            cs_rank_text = aud.locator("#audMyRank").inner_text()
            assert "내 초성 포인트" in cs_rank_text and "정답" in cs_rank_text and "P" in cs_rank_text, f"chosung own points card wrong: {cs_rank_text}"
            cs_remote_res = remote.locator("#rmRoundResults").inner_text()
            assert "P" in cs_remote_res and "🏆 당첨" not in cs_remote_res, f"chosung remote result should show points ranking: {cs_remote_res}"
            host.screenshot(path=str(SHOTS / "host-chosung-points.png"))
            # 리모컨에서 자동 다음 문제 OFF → 대기 중 자동 넘김 취소
            remote.click("#rmChosungAutoNextBtn")
            remote.wait_for_function("document.querySelector('#rmChosungAutoNextBtn').textContent.includes('OFF')", timeout=2500)
            host.wait_for_function("document.querySelector('#chosungAutoNextBtn')?.textContent.includes('OFF')", timeout=2500)
            host.wait_for_function("!document.querySelector('.gs-autonext-banner')", timeout=2000)
            print("OK 초성 플레이: 8/10 상 난이도 + 정답 제출 (" + cs_msg + ") + 공개 + 포인트 순위 + 자동 넘김 OFF 취소")

            # 자동 넘김 다시 ON + 커스텀 초성 문제(ㅅㅇ 서울) 수동 진행 + 포인트 초기화 버튼
            remote.click("#rmChosungAutoNextBtn")
            remote.wait_for_function("document.querySelector('#rmChosungAutoNextBtn').textContent.includes('ON')", timeout=2500)
            remote.fill("#rmCsAnswer", "서울")
            remote.fill("#rmCsHint", "대한민국의 수도")
            remote.fill("#rmCsChars", "ㅅㅇ")
            remote.click("#rmStart")
            host.wait_for_selector("#countdownOverlay", state="visible", timeout=2500)
            aud.wait_for_selector("#audChosungForm", timeout=7000)
            host.wait_for_selector("#countdownOverlay", state="hidden", timeout=6500)
            aud.wait_for_selector("#audCountdown", state="hidden", timeout=3000)
            assert host.locator(".ox-cat-badge").count() == 0, "custom chosung should not show category badge"
            assert "ㅅㅇ" in host.locator(".chosung-chars").inner_text()
            # 단일 문제(멀티 문제 세트가 아님) → ⏭ 수동 강제 넘김 버튼 숨김
            host.wait_for_function("document.querySelector('#btnForceNext')?.classList.contains('hidden')", timeout=2500)
            remote.wait_for_function("document.querySelector('#rmForceNextWrap')?.classList.contains('hidden')", timeout=2500)
            assert host.locator("#btnForceNext").is_hidden() and remote.locator("#rmForceNextWrap").is_hidden(), "single-question chosung should hide force-next buttons"
            aud.fill("#audChosungInput", "서울")
            aud.click("#audChosungSubmit")
            aud.wait_for_function("(document.querySelector('#audChosungMsg')?.textContent || '').includes('정답')", timeout=3000)
            reveal_if_playing(host, remote)
            host.wait_for_selector(".game-stage.gs-ended", timeout=4000)
            assert "서울" in host.locator(".chosung-answer-box").inner_text()
            assert host.locator(".gs-autonext-banner").count() == 0, "custom chosung (not a deck) should not auto-advance"
            remote.click("#rmChosungResetPointsBtn")
            remote.wait_for_function("document.querySelector('#rmChosungPointsTopRows')?.textContent.includes('아직 초성 포인트가 없어요')", timeout=2500)
            host.wait_for_function("document.querySelector('#chosungPointsTopRows')?.textContent.includes('아직 초성 포인트가 없어요')", timeout=2500)
            print("OK 초성: 커스텀 문제(ㅅㅇ 서울) 수동 진행 + 🔄 초성 포인트 초기화 버튼 동작")

            # 8c. 🔤 초성 퀴즈 10문제 세트 풀 진행: 매 문제 입력 초기화·정답 제출 → 10/10 세트 완료 →
            #     /host·/remote·/join 대형 '🏆 초성 퀴즈 최종 1~5등' 보드 + '새 세트 시작!' 이 1/10부터 다시 시작
            remote.click("#rmChosungAutoNextBtn")
            remote.wait_for_function("document.querySelector('#rmChosungAutoNextBtn').textContent.includes('OFF')", timeout=2500)
            host.wait_for_function("document.querySelector('#chosungAutoNextBtn')?.textContent.includes('OFF')", timeout=2500)
            remote.click('#rmCsCatRow .ox-cat-pill[data-cs-cat="animal"]')
            remote.wait_for_function("document.querySelector('.ox-deck-info')?.textContent.includes('1/10')", timeout=2500)
            remote.click("#rmChosungResetPointsBtn")
            remote.wait_for_function("document.querySelector('#rmChosungPointsTopRows')?.textContent.includes('아직 초성 포인트가 없어요')", timeout=2500)
            remote.click("#rmStart")
            host.wait_for_selector("#countdownOverlay", state="visible", timeout=2500)
            host.wait_for_selector("#countdownOverlay", state="hidden", timeout=6500)
            for qi in range(1, 11):
                if qi > 1:
                    remote.wait_for_function(f"document.querySelector('#rmStart').textContent === '▶ 다음 문제 ({qi}/10)'", timeout=3000)
                    remote.click("#rmStart")
                host.wait_for_function(f"document.querySelector('.ox-deck-badge')?.textContent.includes('{qi}/10') && !!document.querySelector('.game-stage:not(.gs-ended)')", timeout=4000)
                aud.wait_for_function("!!document.querySelector('#audChosungInput') && !document.querySelector('#audChosungInput').disabled", timeout=4000)
                cs_ans = remote.locator("#rmCsAnswer").input_value().strip()
                assert cs_ans, f"chosung deck answer missing at {qi}/10"
                aud.fill("#audChosungInput", cs_ans)
                aud.click("#audChosungSubmit")
                aud.wait_for_function("(document.querySelector('#audChosungMsg')?.textContent || '').includes('정답') || (document.querySelector('#audChosungMsg')?.textContent || '').includes('이미')", timeout=3000)
                reveal_if_playing(host, remote)
                host.wait_for_selector(".game-stage.gs-ended", timeout=4000)
            # 10/10 세트 완료
            host.wait_for_selector(".gs-setdone-banner", timeout=2500)
            host.wait_for_selector(".gs-final-title", timeout=2500)
            assert "초성 퀴즈 최종 1~5등" in host.locator(".gs-final-title").inner_text(), host.locator(".gs-final-title").inner_text()
            cs_final_text = host.locator("#gsChosungRankBoard").inner_text()
            assert "초성 최종 1~5등" in cs_final_text and "초성 포인트 순위" in cs_final_text and "P" in cs_final_text and "🥇" in cs_final_text, cs_final_text
            cs_box = host.locator("#gsChosungRankBoard").bounding_box()
            st_box = host.locator(".stage-wrap").bounding_box()
            assert cs_box and st_box and cs_box["y"] >= st_box["y"] and cs_box["y"] + cs_box["height"] <= st_box["y"] + st_box["height"] + 2, f"chosung final board should be fully visible in stage: {cs_box} vs {st_box}"
            assert host.locator("#btnStart").inner_text() == "🔄 새 세트 시작!", host.locator("#btnStart").inner_text()
            host.screenshot(path=str(SHOTS / "host-chosung-setdone.png"))
            remote.wait_for_selector("#rmMiniStage .rms-final-rank", timeout=3000)
            rm_cs_final = remote.locator("#rmMiniStage").inner_text()
            assert "초성 최종 1~5등" in rm_cs_final and "P" in rm_cs_final and "정답" in rm_cs_final, rm_cs_final
            assert "초성 최종 1~5등" in (remote.locator("#rmLiveNote").inner_text() + remote.locator("#rmRoundResults").inner_text())
            remote.screenshot(path=str(SHOTS / "remote-chosung-setdone-390.png"))
            aud.wait_for_selector("#audMyRank", timeout=3000)
            cs_final_rank = aud.locator("#audMyRank").inner_text()
            assert "내 초성 포인트" in cs_final_rank and "최종" in cs_final_rank and "위" in cs_final_rank and "P" in cs_final_rank, cs_final_rank
            cs_final_card = aud.locator(".aud-result-card").inner_text()
            assert "초성 최종 1~5등" in cs_final_card and "P" in cs_final_card, cs_final_card
            aud.screenshot(path=str(SHOTS / "audience-chosung-setdone-390.png"))
            print("OK 초성 10문제 세트 완주: 매 문제 /join 입력 초기화·정답 제출 → 10/10 세트 완료 → 대형 '🏆 초성 퀴즈 최종 1~5등' 보드 (host/remote/join) + '새 세트 시작' 버튼")
            # 🔄 새 세트 시작!: 10/10에서 다시 시작하면 새 10문제 덱 1/10부터 시작 (마지막 문제에 멈추지 않음)
            assert "🔄 새 세트 시작!" in remote.locator("#rmStart").inner_text(), remote.locator("#rmStart").inner_text()
            remote.click("#rmStart")
            host.wait_for_selector("#countdownOverlay", state="visible", timeout=2500)
            host.wait_for_selector("#countdownOverlay", state="hidden", timeout=6500)
            host.wait_for_function("document.querySelector('.ox-deck-badge')?.textContent.includes('1/10') && !!document.querySelector('.game-stage:not(.gs-ended)')", timeout=4000)
            assert "1/10" in remote.locator("#rmMiniStage").inner_text(), remote.locator("#rmMiniStage").inner_text()
            print("OK 초성 '새 세트 시작!': 세트 완료 후 다시 시작하면 새 10문제 덱 1/10부터 (마지막 문제에 멈추지 않음)")

            # 8d. ⏭ 수동 강제 넘김(안전 버튼) — OX·초성 멀티 문제 세트가 playing/ended 이면 자동 ON/OFF 무관하게
            #     /host(#btnForceNext)·/remote(#rmForceNext) 항상 표시되고, 한 번 탭으로 즉시 다음 문제로 넘어감
            # (지금: 초성 1/10 playing · 자동 다음 문제 OFF 상태)
            remote.wait_for_function("!document.querySelector('#rmForceNextWrap')?.classList.contains('hidden')", timeout=2500)
            host.wait_for_function("document.querySelector('#btnForceNext') && !document.querySelector('#btnForceNext').classList.contains('hidden')", timeout=2500)
            assert remote.locator("#rmForceNext").is_visible() and host.locator("#btnForceNext").is_visible(), "force-next button should be visible during playing (autoNext OFF)"
            assert remote.locator("#rmForceNext").inner_text() == "⏭ 다음 문제 (2/10)", remote.locator("#rmForceNext").inner_text()
            assert host.locator("#btnForceNext").inner_text() == "⏭ 다음 문제 (2/10)", host.locator("#btnForceNext").inner_text()
            cs_ans1 = remote.locator("#rmCsAnswer").input_value().strip()
            assert cs_ans1, "chosung Q1 answer missing"
            aud.wait_for_function("!!document.querySelector('#audChosungInput') && !document.querySelector('#audChosungInput').disabled", timeout=4000)
            aud.fill("#audChosungInput", cs_ans1)
            aud.click("#audChosungSubmit")
            aud.wait_for_function("(document.querySelector('#audChosungMsg')?.textContent || '').includes('정답')", timeout=3000)
            # (1) 진행 중(정답 공개 전) /remote 강제 넘김 1탭 → 현재 문제를 정리하고 2/10 바로 시작(카운트다운 없음)
            remote.click("#rmForceNext")
            host.wait_for_function("document.querySelector('.ox-deck-badge')?.textContent.includes('2/10') && !!document.querySelector('.game-stage:not(.gs-ended)')", timeout=2500)
            assert host.locator("#countdownOverlay").is_hidden(), "force-next next question should skip the 3s countdown"
            remote.wait_for_function("document.querySelector('#rmForceNext')?.textContent === '⏭ 다음 문제 (3/10)'", timeout=2500)
            host.wait_for_function("document.querySelector('#btnForceNext')?.textContent === '⏭ 다음 문제 (3/10)'", timeout=2500)
            print("OK ⏭ 초성 강제 넘김(진행 중·자동 OFF): /remote 1탭 → 2/10 즉시 시작(카운트다운 생략), host·remote 버튼 항상 표시")
            # (2) ended(수동 모드, 자동 OFF): 정답 공개 후에도 두 버튼 표시 → 스크린샷
            remote.evaluate("() => { const b = document.getElementById('rmRevealBtn'); if (b && !b.disabled) b.click(); }")
            host.wait_for_selector(".game-stage.gs-ended", timeout=4000)
            host.wait_for_function("document.querySelector('#btnForceNext')?.textContent === '⏭ 다음 문제 (3/10)'", timeout=2500)
            assert host.locator(".gs-autonext-banner").count() == 0, "autoNext OFF should not show auto-next banner"
            assert remote.locator("#rmForceNext").is_visible() and host.locator("#btnForceNext").is_visible(), "force-next button should be visible during ended (autoNext OFF)"
            host.screenshot(path=str(SHOTS / "host-chosung-manual-next.png"))
            remote.screenshot(path=str(SHOTS / "remote-chosung-manual-next-390.png"))
            # (3) 자동 다음 문제 ON(대기 중 재예약) → 5초 자동 넘김 대기 중에도 버튼 표시 · /host 1탭으로 즉시 3/10
            remote.click("#rmChosungAutoNextBtn")
            remote.wait_for_function("document.querySelector('#rmChosungAutoNextBtn').textContent.includes('ON')", timeout=2500)
            host.wait_for_selector(".gs-autonext-banner", timeout=2500)
            t_force1 = time.monotonic()
            host.click("#btnForceNext")
            host.wait_for_function("document.querySelector('.ox-deck-badge')?.textContent.includes('3/10') && !!document.querySelector('.game-stage:not(.gs-ended)')", timeout=2500)
            assert time.monotonic() - t_force1 < 2.5, f"force-next during auto-next wait too slow: {time.monotonic() - t_force1:.2f}s"
            assert host.locator("#countdownOverlay").is_hidden(), "force-next during auto-next wait must skip countdown"
            # (4) 자동 ON + 진행 중: /host 강제 넘김 1탭 → 4/10 즉시 시작
            host.wait_for_function("document.querySelector('#btnForceNext')?.textContent === '⏭ 다음 문제 (4/10)'", timeout=2500)
            host.click("#btnForceNext")
            host.wait_for_function("document.querySelector('.ox-deck-badge')?.textContent.includes('4/10') && !!document.querySelector('.game-stage:not(.gs-ended)')", timeout=2500)
            remote.wait_for_function("document.querySelector('#rmForceNext')?.textContent === '⏭ 다음 문제 (5/10)'", timeout=2500)
            print("OK ⏭ 초성 강제 넘김(ended·자동 ON): 자동 넘김 5초 대기 중 /host 1탭 → 즉시 3/10 · 진행 중 /host 1탭 → 4/10 (0 console/page errors)")

            # 진행 중인 새 세트를 정리(종료)한 뒤 다음 게임 테스트로 이동 — 다른 게임 선택 시 확인창이 뜨지 않도록
            remote.click("#rmStop")
            host.wait_for_selector(".game-stage.gs-ended", timeout=4000)

            # 9. Decibel presets + fallback tap → Top 5 host (+ 📺 remote mini stage)
            remote.click('.remote-game-btn[data-game="decibel"]')
            host_settings_open(host)
            host.wait_for_function("document.querySelector('#configPanel').textContent.includes('데시벨 배틀 시간')", timeout=3000)
            assert host.locator("#decibelDurPresets .preset-chip").all_inner_texts() == ["10초", "15초", "20초"]
            host_settings_close(host)
            # 60초 직접 입력 — 120 dB 돌파 폴백 탭(40번) 여유 시간 확보
            remote.fill("#rmDecibelDurCustom", "60")
            remote.locator("#rmDecibelDurCustom").press("Tab")
            assert remote.locator("#rmDecibelDurLabel").inner_text() == "60초", remote.locator("#rmDecibelDurLabel").inner_text()
            remote.click("#rmStart")
            host.wait_for_selector("#countdownOverlay", state="visible", timeout=2500)
            remote.wait_for_selector("#rmMiniStage .rms-countdown", timeout=2000)
            assert "START!" in remote.locator("#rmMiniStage").inner_text()
            aud.wait_for_selector("#btnDbTap", timeout=7000)
            aud.wait_for_function("document.body.classList.contains('aud-game-mode')", timeout=1500)
            assert aud.evaluate("getComputedStyle(document.getElementById('chatDock')).display === 'none' && document.documentElement.scrollWidth <= window.innerWidth"), "decibel game mode layout wrong"
            host.wait_for_selector("#countdownOverlay", state="hidden", timeout=6500)
            aud.wait_for_selector("#audCountdown", state="hidden", timeout=3000)
            host.wait_for_function("window.QRRecBGM.getState().mood === 'mic'", timeout=3000)  # 마이크 게임: 짧은 인트로 후 BGM 정지
            remote.wait_for_selector("#rmMiniStage .rms-sound-hero", timeout=3000)
            assert "데시벨 배틀" in remote.locator("#rmMiniStage").inner_text()
            # 🎤 마이크 허용 안내 카드 — 관객 폰(/join) 390×844 안에 깔끔히 보여야 함
            aud.wait_for_selector("#audMicGuide", state="visible", timeout=3000)
            guide_text = aud.locator("#audMicGuide").inner_text()
            for kw in ["마이크 허용 방법", "허용", "아이폰(Safari)", "AA", "웹 사이트 설정", "안드로이드(Chrome)",
                       "권한", "카톡", "다른 브라우저로 열기", "저장·녹음하지 않아요", "버튼으로 소리치기"]:
                assert kw in guide_text, f"decibel mic guide missing '{kw}': {guide_text}"
            assert aud.locator("#btnMicGuideToggle").is_hidden(), "mic guide toggle should stay hidden while guide auto-shows"
            gfit = aud.evaluate("""() => {
              const g = document.getElementById('audMicGuide');
              const r = g.getBoundingClientRect();
              const card = document.getElementById('controller');
              return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, vw: innerWidth, vh: innerHeight,
                       sw: document.documentElement.scrollWidth, cw: card.clientWidth, sh: card.scrollHeight, ch: card.clientHeight };
            }""")
            assert gfit["left"] >= -0.5 and gfit["right"] <= gfit["vw"] + 0.5, f"mic guide horizontal clipping: {gfit}"
            assert gfit["top"] >= -0.5 and gfit["bottom"] <= gfit["vh"] + 0.5, f"mic guide clipped vertically at 390×844: {gfit}"
            assert gfit["sw"] <= gfit["vw"], f"mic guide causes horizontal overflow: {gfit}"
            aud.screenshot(path=str(SHOTS / "audience-decibel-guide-390.png"))
            # 호스트 무대에도 한 줄 안내 배너
            assert host.locator(".decibel-mic-tip").count() == 1, "host decibel mic tip banner missing"
            host_tip = host.locator(".decibel-mic-tip").inner_text()
            assert "허용" in host_tip and "다른 브라우저로 열기" in host_tip, f"host mic tip text wrong: {host_tip}"
            aud.locator("#btnDbTap").tap()
            aud.locator("#btnDbTap").tap()
            host.wait_for_function("parseInt(document.querySelector('#hostStage .decibel-max-num')?.textContent || '0', 10) > 0", timeout=3000)
            # 🔓 데시벨 120 dB 상한 제거 — 버튼 폴백을 계속 누르면 120을 넘어 계속 상승
            for _ in range(40):
                aud.locator("#btnDbTap").tap()
                time.sleep(0.03)
            aud.wait_for_function("parseFloat(document.querySelector('#audDbPeak')?.textContent || '0') > 120", timeout=2500)
            aud.wait_for_function("(parseFloat(document.getElementById('audDbLive')?.textContent || '0') > 0)", timeout=1500)
            dec_over = aud.evaluate("""() => ({
              live: parseFloat(document.getElementById('audDbLive').textContent),
              peak: parseFloat(document.getElementById('audDbPeak').textContent),
              over: document.getElementById('audDbMeter').classList.contains('over-120'),
              labels: Array.from(document.querySelectorAll('.decibel-meter-labels span')).map(s => s.textContent).join(','),
            })""")
            assert dec_over["peak"] > 120, f"audience decibel peak should pass 120 dB: {dec_over}"
            assert dec_over["labels"] == "30,60,90,120,150", f"decibel meter labels should span 30~150: {dec_over}"
            # 호스트 무대도 120 dB 초과 숫자(데모 126.8 dB)를 그대로 표시 + over-120 강조
            host.wait_for_function("parseFloat(document.querySelector('#hostStage .decibel-max-num')?.textContent || '0') > 120", timeout=7000)
            host.wait_for_function("document.querySelector('#hostStage .decibel-max-num')?.classList.contains('over-120')", timeout=2500)
            assert host.locator(".decibel-scale-ticks").inner_text().split() == ["30", "60", "90", "120", "150"], f"host decibel ticks wrong: {host.locator('.decibel-scale-ticks').inner_text()}"
            aud.screenshot(path=str(SHOTS / "audience-decibel.png"))
            host.screenshot(path=str(SHOTS / "host-decibel.png"))
            remote.click("#rmStop")
            host.wait_for_selector(".game-stage.gs-ended", timeout=4000)
            host.wait_for_function("document.querySelectorAll('.decibel-top5-row').length === 5", timeout=3000)
            host.screenshot(path=str(SHOTS / "host-decibel-top5.png"))
            # remote shows final round Top 5 (1~5등) with dB metric + points, plus overall Top 5 below
            remote.wait_for_function("document.querySelector('#rmLiveBadge').textContent === '종료'", timeout=4000)
            remote.wait_for_function("document.querySelectorAll('#rmRoundResults .rrl-row').length === 5", timeout=4000)
            dec_result_text = remote.locator("#rmRoundResults").inner_text()
            assert "dB" in dec_result_text and "🏆 당첨" not in dec_result_text, f"remote decibel round result should show Top 5 (no 당첨 badge): {dec_result_text}"
            assert "점" not in dec_result_text and "+150점" not in dec_result_text, f"decibel result should not show cumulative points: {dec_result_text}"
            assert remote.locator("#rmMiniStage .rms-ended-ribbon").count() == 1
            assert remote.locator("#rmLeaderboard").count() == 0, "remote overall cumulative leaderboard should be removed"
            assert host.locator(".t5-pts").count() == 0, "host decibel Top 5 should not show +점수"
            assert "+150" not in host.locator(".decibel-top5").inner_text()
            remote.screenshot(path=str(SHOTS / "remote-decibel-results.png"))
            aud.wait_for_selector("#audMyRank", timeout=3000)
            dec_rank_text = aud.locator("#audMyRank").inner_text()
            assert "내 등수" in dec_rank_text and "등" in dec_rank_text and "명" in dec_rank_text and "dB" in dec_rank_text, f"decibel own rank card wrong: {dec_rank_text}"
            aud.screenshot(path=str(SHOTS / "audience-decibel-result.png"))
            print("OK decibel battle: 10/15/20 presets, audience fallback tap, Top 5 on host + remote round result 1~5등 (no points/당첨 badge), remote mini stage sound bars, own rank card")

            # 9b. 🎤 시작 전 허용 안내 강화 — 데시벨(idle) 마이크 가이드 (host·join) + 📱 흔들기 센서 가이드 (host·join)
            remote.click('.remote-game-btn[data-game="decibel"]')
            host.wait_for_selector("#hostDecibelIdleGuide", state="visible", timeout=3000)
            aud.wait_for_selector("#audMicGuide.mic-guide-hero", state="visible", timeout=3000)
            host.wait_for_function("document.querySelector('#hostDecibelIdleGuide').textContent.includes('시작 전 마이크 허용 방법')", timeout=2500)
            dec_host_guide = host.locator("#hostDecibelIdleGuide").inner_text()
            for kw in ["시작 전 마이크 허용 방법", "다른 브라우저로 열기", "마이크 허용하기", "허용", "아이폰 Safari", "안드로이드 Chrome", "소리 크기(dB)만 측정", "버튼으로 소리치기"]:
                assert kw in dec_host_guide, f"host decibel idle guide missing '{kw}': {dec_host_guide}"
            host.set_viewport_size({"width": 1280, "height": 720}); host.wait_for_timeout(280)
            ffit = host_stage_fit(host, "#hostDecibelIdleGuide")
            assert ffit and ffit["inside"] and not ffit["out"], f"host decibel idle guide clipped at 1280x720: {ffit}"
            host.screenshot(path=str(SHOTS / "host-decibel-idle-guide.png"))
            host.set_viewport_size({"width": 1280, "height": 600}); host.wait_for_timeout(280)
            ffit = host_stage_fit(host, "#hostDecibelIdleGuide")
            assert ffit and ffit["inside"] and not ffit["out"], f"host decibel idle guide clipped at 1280x600: {ffit}"
            host.set_viewport_size({"width": 1440, "height": 900}); host.wait_for_timeout(220)
            aud.wait_for_function("document.querySelector('#audMicGuide .mg-title').textContent.includes('시작 전 마이크 허용 방법')", timeout=2500)
            aud_dec_guide = aud.locator("#audMicGuide").inner_text()
            for kw in ["시작 전 마이크 허용 방법", "마이크 미연결", "마이크 허용하기", "허용", "아이폰(Safari)", "안드로이드(Chrome)", "카톡", "다른 브라우저로 열기", "저장·녹음하지 않아요", "버튼으로 소리치기"]:
                assert kw in aud_dec_guide, f"audience decibel idle guide missing '{kw}': {aud_dec_guide}"
            assert aud.locator("#btnMicAllowIdle").is_visible() and "마이크 허용하기" in aud.locator("#btnMicAllowIdle").inner_text()
            agfit = aud.evaluate("""() => { const g = document.getElementById('audMicGuide'); const r = g.getBoundingClientRect(); return { left: r.left, right: r.right, sw: document.documentElement.scrollWidth, vw: innerWidth }; }""")
            assert agfit["left"] >= -0.5 and agfit["right"] <= agfit["vw"] + 0.5 and agfit["sw"] <= agfit["vw"], f"audience decibel idle guide overflow: {agfit}"
            aud.screenshot(path=str(SHOTS / "audience-decibel-idle-guide-390.png"))
            print("OK 🎤 데시벨 시작 전 마이크 허용 안내 — /host 큰 안내판(1280×720·600 무잘림) + /join hero 카드(미연결 상태·큰 허용 버튼)")

            # 9c. 📱 폰 흔들기 — 시작 전 센서 허용 안내(host·join) → 허용 → 중 타이밍 플레이 → 상 큐 확인
            remote.click('.remote-game-btn[data-game="shake"]')
            host.wait_for_selector("#hostShakeIdleGuide", state="visible", timeout=3000)
            aud.wait_for_selector("#audShakeGuide.mic-guide-hero", state="visible", timeout=3000)
            host.wait_for_function("document.querySelector('#hostShakeIdleGuide').textContent.includes('시작 전 흔들기 센서 켜기')", timeout=2500)
            sh_host_guide = host.locator("#hostShakeIdleGuide").inner_text()
            for kw in ["시작 전 흔들기 센서 켜기", "흔들기 센서 허용하기", "아이폰(Safari)", "동작 및 방향 접근 허용", "카톡", "다른 브라우저로 열기", "🥤 흔들기!", "저장하지 않아요"]:
                assert kw in sh_host_guide, f"host shake idle guide missing '{kw}': {sh_host_guide}"
            host.set_viewport_size({"width": 1280, "height": 720}); host.wait_for_timeout(280)
            ffit = host_stage_fit(host, "#hostShakeIdleGuide")
            assert ffit and ffit["inside"] and not ffit["out"], f"host shake idle guide clipped at 1280x720: {ffit}"
            host.screenshot(path=str(SHOTS / "host-shake-idle-guide.png"))
            host.set_viewport_size({"width": 1280, "height": 600}); host.wait_for_timeout(280)
            ffit = host_stage_fit(host, "#hostShakeIdleGuide")
            assert ffit and ffit["inside"] and not ffit["out"], f"host shake idle guide clipped at 1280x600: {ffit}"
            host.set_viewport_size({"width": 1440, "height": 900}); host.wait_for_timeout(220)
            aud_sh_guide = aud.locator("#audShakeGuide").inner_text()
            for kw in ["흔들기 센서 허용 방법", "흔들기 센서 허용하기", "아이폰(Safari)", "동작 및 방향 접근 허용", "안드로이드(Chrome)", "권한", "카톡", "다른 브라우저로 열기", "저장하지 않아요", "🥤 흔들기!"]:
                assert kw in aud_sh_guide, f"audience shake idle guide missing '{kw}': {aud_sh_guide}"
            assert "센서 미연결" in aud.locator("#shakeStatusText").inner_text(), aud.locator("#shakeStatusText").inner_text()
            agfit = aud.evaluate("""() => { const g = document.getElementById('audShakeGuide'); const r = g.getBoundingClientRect(); return { left: r.left, right: r.right, sw: document.documentElement.scrollWidth, vw: innerWidth }; }""")
            assert agfit["left"] >= -0.5 and agfit["right"] <= agfit["vw"] + 0.5 and agfit["sw"] <= agfit["vw"], f"audience shake idle guide overflow: {agfit}"
            aud.screenshot(path=str(SHOTS / "audience-shake-idle-guide-390.png"))
            # 센서 허용 버튼 → 즉시 ✅ 센서 준비 완료 + 안내 카드 유지(단계 접힘)
            aud.locator("#btnShakeAllow").tap()
            aud.wait_for_function("document.querySelector('#shakeStatusText').textContent.includes('센서 준비 완료')", timeout=2500)
            assert aud.evaluate("document.getElementById('audShakeGuide').classList.contains('mic-granted') && document.getElementById('audShakeGuide').classList.contains('mic-guide-hero')"), "shake guide should stay visible (granted state) after permission"
            assert aud.locator("#shakeSensorTest").is_visible(), "shake sensor test bounce area should show after granting"
            print("OK 📱 흔들기 센서 허용 안내 — /host 큰 안내판(1280×720·600 무잘림) + /join hero 카드(허용 버튼 → 즉시 센서 준비 완료)")

            # 리모컨 흔들기 설정: 10/15/30초 프리셋 + 난이도 하/중/상
            assert remote.locator("#rmShakeDurPresets .preset-chip").all_inner_texts() == ["10초", "15초", "30초"], remote.locator("#rmShakeDurPresets").inner_text()
            diff_chips = remote.locator("#rmShakeDiffRow .preset-chip").all_inner_texts()
            assert len(diff_chips) == 3 and any("하" in t for t in diff_chips) and any("중" in t for t in diff_chips) and any("상" in t for t in diff_chips), f"remote shake difficulty chips wrong: {diff_chips}"
            assert "타이밍 흔들기" in remote.locator("#rmShakeDiffLabel").inner_text() and remote.locator("#rmShakeDurLabel").inner_text() == "15초"
            remote.click('#rmShakeDurPresets .preset-chip[data-sec="30"]')
            assert remote.locator("#rmShakeDurLabel").inner_text() == "30초" and remote.locator("#rmShakeDurCustom").input_value() == "30"
            remote.click('#rmShakeDurPresets .preset-chip[data-sec="15"]')
            assert remote.locator("#rmShakeDurLabel").inner_text() == "15초"
            remote.click('#rmShakeDurPresets .preset-chip[data-sec="30"]')
            assert remote.locator("#rmShakeDurLabel").inner_text() == "30초"
            remote.click("#rmStart")
            host.wait_for_selector("#countdownOverlay", state="visible", timeout=2500)
            remote.wait_for_selector("#rmMiniStage .rms-countdown", timeout=2000)
            host.wait_for_selector("#countdownOverlay", state="hidden", timeout=6500)
            aud.wait_for_selector("#btnShakeTap", timeout=3000)
            aud.wait_for_function("document.body.classList.contains('aud-game-mode')", timeout=1500)
            # 🟢 GO 큐: 무대·폰·리모컨 미니 무대가 같은 박자 (GO 박자 초반을 기다려 점수 탭까지 여유 확보)
            host.wait_for_function("""() => { const h = document.getElementById('gsShakeHero'); const f = document.getElementById('gsShakeBeatFill'); if (!h || h.dataset.cue !== 'go' || !f) return false; return parseFloat(f.style.width || '0') < 55; }""", timeout=5500)
            assert "지금 흔들어" in host.locator("#gsShakeCue").inner_text(), host.locator("#gsShakeCue").inner_text()
            aud.wait_for_function("document.getElementById('audShakeCueBox')?.dataset.cue === 'go'", timeout=1500)
            assert "지금 흔들어" in aud.locator("#audShakeCue").inner_text(), aud.locator("#audShakeCue").inner_text()
            remote.wait_for_function("document.getElementById('rmsShakeCue')?.dataset.cue === 'go'", timeout=1500)
            assert "흔들어" in remote.locator("#rmsShakeCueTxt").inner_text()
            host.wait_for_function("document.getElementById('gsShakeArena')?.dataset.cue === 'go'", timeout=1200)
            # GO 중 터치 폴백 버튼을 일정 간격(115ms, 서버 디바운스 110ms)으로 연타해 TOP 5 경쟁자들을 앞선다
            # (브라우저 안에서 예약 실행되므로 검증·스크린샷과 병행되어 GO 박자 안에 점수가 쌓인다)
            aud.evaluate("""() => {
              const btn = document.getElementById('btnShakeTap');
              let n = 0;
              const t = setInterval(() => {
                btn.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
                n += 1;
                if (n >= 16) clearInterval(t);
              }, 115);
            }""")
            # 🏁 TOP 5 달리기 트랙: 5개 레인 · 주자 SVG · 이름/점수 · 달리기 모션(running) · left transition
            assert host.locator(".shake-lane:not(.empty)").count() == 5, f"shake track should show 5 lanes: {host.locator('.shake-lane').count()}"
            assert host.locator(".shake-lane:not(.empty) .shake-runner .runner-svg").count() == 5, "each lane should have a runner sprite"
            for lane_txt in host.locator(".shake-lane:not(.empty)").all_inner_texts():
                assert "점" in lane_txt, f"shake lane should show live score: {lane_txt}"
            host_anim = host.evaluate("""() => {
              const lane = document.querySelector('.shake-lane:not(.empty)');
              const lf = lane.querySelector('.rs-leg-front'), lb = lane.querySelector('.rs-leg-back');
              const run = lane.querySelector('.shake-runner');
              const cs = getComputedStyle(lf), rs = getComputedStyle(run);
              return { name: cs.animationName, play: cs.animationPlayState, back: getComputedStyle(lb).animationName,
                       trans: rs.transitionProperty, transDur: rs.transitionDuration, runnerW: run.getBoundingClientRect().width };
            }""")
            assert host_anim["name"] == "shakeLegA" and host_anim["back"] == "shakeLegB" and host_anim["play"] == "running", f"runner stride animation should run during GO: {host_anim}"
            assert "left" in host_anim["trans"] and host_anim["runnerW"] >= 18, f"runner should animate & transition along the track: {host_anim}"
            host.wait_for_timeout(60)
            host.screenshot(path=str(SHOTS / "host-shake-playing-mid.png"))
            aud.wait_for_function("parseInt(document.getElementById('audShakeScore')?.textContent || '0', 10) >= 8", timeout=2500)
            host.wait_for_function("""() => { const lanes = Array.from(document.querySelectorAll('.shake-lane:not(.empty)')); const me = lanes.find(r => (r.querySelector('.shake-lane-name')?.textContent || '').includes('UI테스터')); return me && parseInt(me.querySelector('.sls-num')?.textContent || '0', 10) >= 2; }""", timeout=3500)
            host.wait_for_timeout(280)  # 추월 left transition 반영 대기
            # 스크린샷은 반드시 GO 박자(주자들이 달리는 순간)에 찍는다 — 박자가 넘어갔으면 다음 GO까지 대기
            host.wait_for_function("document.getElementById('gsShakeArena')?.dataset.cue === 'go'", timeout=5600)
            track_geo = host.evaluate("""() => {
              const lanes = Array.from(document.querySelectorAll('.shake-lane:not(.empty)'));
              const geo = lanes.map(l => { const run = l.querySelector('.shake-runner'), road = l.querySelector('.shake-road'); const rr = run.getBoundingClientRect(), rd = road.getBoundingClientRect();
                return { name: (l.querySelector('.shake-lane-name')?.textContent || ''), num: parseInt(l.querySelector('.sls-num')?.textContent || '0', 10), styleLeft: parseFloat(run.style.left), pct: (rr.left + rr.width / 2 - rd.left) / rd.width * 100, insideRoad: rr.left >= rd.left - 1 && rr.right <= rd.right + 1 }; });
              return { geo, cue: document.getElementById('gsShakeArena')?.dataset.cue };
            }""")
            me_geo = next((g for g in track_geo["geo"] if "UI테스터" in g["name"]), None)
            assert me_geo and me_geo["num"] >= 2 and me_geo["styleLeft"] > 2.5 and me_geo["pct"] > 3, f"UI테스터 runner should advance along the lane: {track_geo}"
            assert all(2.0 <= g["styleLeft"] <= 95.01 for g in track_geo["geo"]), f"runner progress must stay inside the track (no overflow): {track_geo}"
            assert all(g["insideRoad"] for g in track_geo["geo"]), f"runner should stay within its road: {track_geo}"
            assert track_geo["cue"] == "go", f"expected GO cue for runner screenshot: {track_geo}"
            host.screenshot(path=str(SHOTS / "host-shake-playing-run.png"))
            aud.screenshot(path=str(SHOTS / "audience-shake-playing-390.png"))
            # 🟡 HOLD 큐: 주자는 달리기를 멈추고 브레이크(스키드) 표시 · 흔들어도 0점 (점수 변화 없음)
            host.wait_for_function("""() => { const h = document.getElementById('gsShakeHero'); const f = document.getElementById('gsShakeBeatFill'); if (!h || h.dataset.cue !== 'hold' || !f) return false; return parseFloat(f.style.width || '0') < 25; }""", timeout=6000)
            host.wait_for_function("document.getElementById('gsShakeArena')?.dataset.cue === 'hold'", timeout=1200)
            host.wait_for_function("(() => { const lane = document.querySelector('.shake-lane:not(.empty)'); const b = lane && lane.querySelector('.runner-brake'); return !!b && parseFloat(getComputedStyle(b).opacity) > 0.5; })()", timeout=1000)
            hold_anim = host.evaluate("""() => {
              const lane = document.querySelector('.shake-lane:not(.empty)');
              const lf = lane.querySelector('.rs-leg-front'), brake = lane.querySelector('.runner-brake');
              return { play: getComputedStyle(lf).animationPlayState, brake: parseFloat(getComputedStyle(brake).opacity) };
            }""")
            assert hold_anim["play"] == "paused" and hold_anim["brake"] > 0.5, f"runners should pause & brake during HOLD: {hold_anim}"
            aud.wait_for_function("document.getElementById('audShakeCueBox')?.dataset.cue === 'hold'", timeout=1500)
            hold_txt = aud.locator("#audShakeCue").inner_text()
            assert "잠깐 멈춰" in hold_txt or "잠깐" in hold_txt or "지금은 0" in hold_txt, f"aud HOLD cue text wrong: {hold_txt}"
            go_score = int(aud.locator("#audShakeScore").inner_text())
            assert go_score >= 8, f"GO shake score too low: {go_score}"
            aud.locator("#btnShakeTap").tap()
            aud.wait_for_timeout(320)
            assert int(aud.locator("#audShakeScore").inner_text()) == go_score, "HOLD shake must not change score: before=%s after=%s cue=%s" % (go_score, aud.locator("#audShakeScore").inner_text(), aud.evaluate("document.getElementById('audShakeCueBox')?.dataset.cue"))
            assert "잠깐" in aud.locator("#audShakeFeedback").inner_text(), aud.locator("#audShakeFeedback").inner_text()
            assert host.evaluate("(() => { const r = document.querySelector('.shake-lanes'); return !r || r.scrollHeight <= r.clientHeight + 1; })()"), "host shake lanes overflow track at 1440x900"
            host.set_viewport_size({"width": 1280, "height": 720}); host.wait_for_timeout(250)
            ffit = host_stage_fit(host, ".game-stage[data-game='shake'] .gs-body")
            assert ffit and not ffit["out"], f"host shake stage clipped at 1280x720: {ffit}"
            assert host.evaluate("(() => { const r = document.querySelector('.shake-lanes'); return !r || r.scrollHeight <= r.clientHeight + 1; })()"), "host shake lanes overflow track at 1280x720"
            host.set_viewport_size({"width": 1280, "height": 600}); host.wait_for_timeout(250)
            ffit = host_stage_fit(host, ".game-stage[data-game='shake'] .gs-body")
            assert ffit and not ffit["out"], f"host shake stage clipped at 1280x600: {ffit}"
            assert host.evaluate("(() => { const r = document.querySelector('.shake-lanes'); return !r || r.scrollHeight <= r.clientHeight + 1; })()"), "host shake lanes overflow track at 1280x600"
            host.set_viewport_size({"width": 1440, "height": 900}); host.wait_for_timeout(200)
            remote.click("#rmStop")
            host.wait_for_selector(".game-stage.gs-ended[data-game='shake']", timeout=4000)
            # 🏁 ended: 최종 TOP 5가 결승선 통과 — 메달·이름·점수·흔들기 횟수 + 피니시 모션
            host.wait_for_function("document.querySelectorAll('.shake-lane.ended').length >= 1", timeout=3000)
            host.wait_for_timeout(760)  # 결승선 돌파 스퍼트 transition 완료 대기
            end_txt = host.locator("#gsShakeLanes").inner_text()
            assert "🥇" in end_txt and "점" in end_txt and "흔들기" in end_txt and "회" in end_txt, f"shake ended track should show medals, scores & shake counts: {end_txt}"
            medals = host.locator(".shake-lane.ended .shake-lane-medal").all_inner_texts()
            assert medals and medals[0] == "🥇" and len(medals) <= 5 and all(m in ["🥇", "🥈", "🥉", "4️⃣", "5️⃣"] for m in medals), f"shake ended medals wrong: {medals}"
            finish = host.evaluate("""() => {
              const lanes = Array.from(document.querySelectorAll('.shake-lane.ended'));
              const runs = lanes.map(l => { const run = l.querySelector('.shake-runner'); const rr = run.getBoundingClientRect(), rd = l.querySelector('.shake-road').getBoundingClientRect();
                return { finished: run.classList.contains('finished'), styleLeft: parseFloat(run.style.left), pct: (rr.left + rr.width / 2 - rd.left) / rd.width * 100, insideRoad: rr.left >= rd.left - 1 && rr.right <= rd.right + 1 }; });
              const inner = document.querySelector('.shake-lane.ended .runner-inner');
              return { count: lanes.length, runs, anim: getComputedStyle(inner).animationName, cue: document.getElementById('gsShakeArena')?.dataset.cue };
            }""")
            assert finish["count"] >= 1 and finish["cue"] == "ended" and finish["anim"] == "shakeFinishJump", f"shake finish animation missing: {finish}"
            assert all(r["finished"] and r["styleLeft"] >= 90 and r["pct"] >= 88 and r["insideRoad"] for r in finish["runs"]), f"final runners should cross the finish line: {finish}"
            sum_txt = host.locator(".gs-summary").inner_text()
            assert "폰 흔들기 종료" in sum_txt and "점" in sum_txt and "흔들기" in sum_txt, f"shake summary wrong: {sum_txt}"
            aud.wait_for_selector("#audMyRank", timeout=3000)
            sh_rank = aud.locator("#audMyRank").inner_text()
            assert "내 등수" in sh_rank and "명" in sh_rank and "점" in sh_rank, f"shake own rank card wrong: {sh_rank}"
            for vw, vh in ((1280, 720), (1280, 600), (1440, 900), (1920, 1080)):
                host.set_viewport_size({"width": vw, "height": vh}); host.wait_for_timeout(280)
                ffit = host_stage_fit(host, ".game-stage[data-game='shake'] .gs-body")
                assert ffit and not ffit["out"], f"host shake ended clipped at {vw}x{vh}: {ffit}"
                assert host.evaluate("(() => { const r = document.querySelector('.shake-lanes'); return !r || r.scrollHeight <= r.clientHeight + 1; })()"), f"host shake ended lanes overflow at {vw}x{vh}"
                if (vw, vh) == (1280, 720):
                    host.screenshot(path=str(SHOTS / "host-shake-ended-run.png"))
            host.set_viewport_size({"width": 1440, "height": 900}); host.wait_for_timeout(200)
            # 난이도 상 — 빠른 스피드 타이밍(GO/FEVER/FREEZE) 큐가 무대·폰에 동기화 + 피버 때 주자 가속
            remote.click('#rmShakeDiffRow .preset-chip[data-diff="상"]')
            remote.wait_for_function("document.querySelector('#rmShakeDiffLabel').textContent.includes('스피드')", timeout=2000)
            remote.click('#rmShakeDurPresets .preset-chip[data-sec="10"]')
            assert remote.locator("#rmShakeDurLabel").inner_text() == "10초"
            remote.click("#rmStart")
            host.wait_for_selector("#countdownOverlay", state="visible", timeout=2500)
            host.wait_for_selector("#countdownOverlay", state="hidden", timeout=6500)
            aud.wait_for_selector("#btnShakeTap", timeout=3000)
            host.wait_for_function("document.getElementById('gsShakeHero')?.dataset.cue === 'fever'", timeout=5000)
            host.wait_for_function("document.getElementById('gsShakeArena')?.dataset.cue === 'fever'", timeout=1200)
            fever_anim = host.evaluate("""() => { const lane = document.querySelector('.shake-lane:not(.empty)'); const lf = lane.querySelector('.rs-leg-front'); const cs = getComputedStyle(lf); return { play: cs.animationPlayState, dur: parseFloat(cs.animationDuration) }; }""")
            assert fever_anim["play"] == "running" and fever_anim["dur"] <= 0.21, f"runners should speed up during FEVER: {fever_anim}"
            aud.wait_for_function("document.getElementById('audShakeCueBox')?.dataset.cue === 'fever'", timeout=1200)
            ht = host.locator("#gsShakeCue").inner_text()
            at = aud.locator("#audShakeCue").inner_text()
            assert "피버" in ht and "피버" in at, f"상 피버 cue text mismatch host={ht} aud={at}"
            host.screenshot(path=str(SHOTS / "host-shake-speed-cue.png"))
            host.wait_for_function("document.getElementById('gsShakeHero')?.dataset.cue === 'freeze'", timeout=2600)
            host.wait_for_function("document.getElementById('gsShakeArena')?.dataset.cue === 'freeze'", timeout=1200)
            host.wait_for_function("(() => { const lane = document.querySelector('.shake-lane:not(.empty)'); const b = lane && lane.querySelector('.runner-brake'); return !!b && parseFloat(getComputedStyle(b).opacity) > 0.5; })()", timeout=1000)
            freeze_anim = host.evaluate("""() => { const lane = document.querySelector('.shake-lane:not(.empty)'); const lf = lane.querySelector('.rs-leg-front'); const brake = lane.querySelector('.runner-brake'); return { play: getComputedStyle(lf).animationPlayState, brake: parseFloat(getComputedStyle(brake).opacity) }; }""")
            assert freeze_anim["play"] == "paused" and freeze_anim["brake"] > 0.5, f"runners should freeze/brake during FREEZE: {freeze_anim}"
            aud.wait_for_function("document.getElementById('audShakeCueBox')?.dataset.cue === 'freeze'", timeout=1200)
            ht = host.locator("#gsShakeCue").inner_text()
            at = aud.locator("#audShakeCue").inner_text()
            assert "멈춰" in ht and "멈춰" in at, f"상 멈춰 cue text mismatch host={ht} aud={at}"
            remote.click("#rmStop")
            host.wait_for_selector(".game-stage.gs-ended[data-game='shake']", timeout=4000)
            print("OK 🥤 폰 흔들기 — 10/15/30초 프리셋 · 하/중/상 · GO/HOLD/FEVER/FREEZE 큐가 무대·폰·리모컨 동기화 · 터치 폴백 점수/결과")

            # 9d. 🤔 소수결 눈치게임 — 설정(카테고리·5/7/10문제·직접 입력) · 폰 A/B 선택 변경 · 공개 → 소수파 승리 · ⏭ 강제 넘김
            remote.click('.remote-game-btn[data-game="minority"]')
            host_settings_open(host)
            host.wait_for_function("document.querySelector('#configPanel').textContent.includes('소수결 질문 카테고리')", timeout=3000)
            assert host.locator("#mnTotalRow .mn-total-pill").all_inner_texts() == ["5문제", "7문제", "10문제"], host.locator("#mnTotalRow").inner_text()
            assert host.locator("#mnTotalRow .mn-total-pill.active").inner_text() == "7문제"
            assert host.locator("#mnCatRow .mn-cat-pill").count() == 7, host.locator("#mnCatRow .mn-cat-pill").count()
            assert host.locator("#mnDeckPills .ox-q-pill").count() == 7
            assert host.locator("#mnDurPresets .preset-chip").all_inner_texts() == ["5초", "10초", "15초"] and host.locator("#mnDurPresets .preset-chip.active").inner_text() == "10초"
            assert "소수결 포인트 순위" in host.locator("#minorityPointsBox").inner_text() and "ON" in host.locator("#minorityAutoNextBtn").inner_text()
            host.click('#mnTotalRow .mn-total-pill[data-mn-total="5"]'); host.wait_for_function("document.querySelectorAll('#mnDeckPills .ox-q-pill').length === 5", timeout=2500)
            host.click('#mnTotalRow .mn-total-pill[data-mn-total="10"]'); host.wait_for_function("document.querySelectorAll('#mnDeckPills .ox-q-pill').length === 10", timeout=2500)
            host.click('#mnCatRow [data-mn-cat="food"]'); host.wait_for_function("document.querySelector('#mnDeckPills .ox-deck-info, .mn-deck-box .ox-deck-info')?.textContent.includes('음식')", timeout=2500)
            host.click('#mnCatRow [data-mn-cat="__custom__"]'); host.wait_for_selector("#mnQuestion", state="visible", timeout=2500)
            host.fill("#mnQuestion", "테스트: 산 vs 바다"); host.fill("#mnA", "산"); host.fill("#mnB", "바다")
            host.click('#mnCatRow [data-mn-cat="all"]')
            host.wait_for_function("document.querySelectorAll('#mnDeckPills .ox-q-pill').length === 10", timeout=2500)
            host.click('#mnTotalRow .mn-total-pill[data-mn-total="7"]'); host.wait_for_function("document.querySelectorAll('#mnDeckPills .ox-q-pill').length === 7", timeout=2500)
            host_settings_close(host)
            assert remote.locator("#rmMnTotalRow .mn-total-pill").count() == 3 and remote.locator("#rmMinorityPointsBox").count() == 1
            remote.click("#rmStart")
            host.wait_for_selector("#countdownOverlay", state="visible", timeout=2500)
            host.wait_for_selector("#countdownOverlay", state="hidden", timeout=6500)
            host.wait_for_selector(".game-stage[data-game='minority'] .mn-side", timeout=3000)
            aud.wait_for_selector("#btnMnA", timeout=3000)
            aud.wait_for_selector("#btnMnB", timeout=3000)
            assert host.locator(".game-stage[data-game='minority'] .mn-side").count() == 2
            assert host.locator(".mn-question").inner_text().strip() != ""
            assert all("비밀" in t for t in host.locator(".mn-side .mn-cnt").all_inner_texts()), f"counts should stay hidden before reveal: {host.locator('.mn-side .mn-cnt').all_inner_texts()}"
            assert "비밀" in host.locator(".mn-verdict").inner_text() or "선택 완료" in host.locator(".mn-verdict").inner_text(), host.locator(".mn-verdict").inner_text()
            remote.wait_for_selector("#rmMiniStage .rms-mn-q", timeout=2500)
            assert remote.locator("#rmMiniStage .rms-mn-side").count() == 2 and "🤫" in remote.locator("#rmMiniStage").inner_text()
            aud.wait_for_function("document.getElementById('audMinorityQuestion')?.textContent.trim().length > 0", timeout=2500)
            afit = aud.evaluate("""() => { const c = document.getElementById('controller'); const a = document.getElementById('btnMnA').getBoundingClientRect(); const b = document.getElementById('btnMnB').getBoundingClientRect(); const q = document.getElementById('audMinorityQuestion').getBoundingClientRect(); return { sh: c.scrollHeight, ch: c.clientHeight, aTop: a.top, aBottom: a.bottom, bBottom: b.bottom, btnH: a.height, qTop: q.top, vh: innerHeight, sw: document.documentElement.scrollWidth, vw: innerWidth }; }""")
            assert afit["sh"] <= afit["ch"] + 2 and afit["bBottom"] <= afit["vh"] and afit["aBottom"] <= afit["vh"] and afit["btnH"] >= 120, f"audience minority should fit 390×844 without scrolling: {afit}"
            assert afit["sw"] <= afit["vw"] and afit["qTop"] >= 0, f"audience minority layout overflow: {afit}"
            host.wait_for_timeout(1300)
            host.screenshot(path=str(SHOTS / "host-minority-playing.png"))
            aud.screenshot(path=str(SHOTS / "audience-minority-390.png"))
            # 선택 자유 변경: A → B
            aud.locator("#btnMnA").tap()
            aud.wait_for_function("document.getElementById('btnMnA').classList.contains('selected') && document.getElementById('audMinorityMsg').textContent.includes('내 선택: A')", timeout=2500)
            aud.locator("#btnMnB").tap()
            aud.wait_for_function("document.getElementById('btnMnB').classList.contains('selected') && !document.getElementById('btnMnA').classList.contains('selected') && document.getElementById('audMinorityMsg').textContent.includes('내 선택: B')", timeout=2500)
            # /host 1280×600·720 클리핑 확인
            host.set_viewport_size({"width": 1280, "height": 720}); host.wait_for_timeout(250)
            ffit = host_stage_fit(host, ".mn-center")
            assert ffit and not ffit["out"] and ffit["sh"] <= ffit["ch"] + 2, f"host minority stage clipped at 1280x720: {ffit}"
            host.set_viewport_size({"width": 1280, "height": 600}); host.wait_for_timeout(250)
            ffit = host_stage_fit(host, ".mn-center")
            assert ffit and not ffit["out"] and ffit["sh"] <= ffit["ch"] + 2, f"host minority stage clipped at 1280x600: {ffit}"
            host.set_viewport_size({"width": 1440, "height": 900}); host.wait_for_timeout(200)
            # 공개 → 데모 봇 A 4명 vs (B 2명 + UI테스터 B) 3명 → 소수파 B 승리 +100P
            host.wait_for_function("document.querySelector('.mn-verdict.wait')?.textContent.includes('7명')", timeout=4000)
            remote.click("#rmStop")
            host.wait_for_selector(".game-stage.gs-ended[data-game='minority']", timeout=4000)
            host.wait_for_selector(".mn-verdict.win", timeout=3000)
            verdict = host.locator(".mn-verdict.win").inner_text()
            assert "소수파 B 승리" in verdict and "3명" in verdict and "+100P" in verdict, f"host minority verdict wrong: {verdict}"
            assert host.locator(".mn-side.a .mn-cnt").inner_text().strip() == "4명" and host.locator(".mn-side.b .mn-cnt").inner_text().strip() == "3명", f"host minority counts wrong: {host.locator('.mn-side .mn-cnt').all_inner_texts()}"
            assert host.locator(".mn-side.b.win").count() == 1 and host.locator(".mn-side.a.win").count() == 0
            board_txt = host.locator("#gsMinorityRankBoard").inner_text()
            assert "UI테스터" in board_txt and "+100P" in board_txt and "100" in board_txt, f"host minority rank board wrong: {board_txt}"
            host.wait_for_selector(".gs-autonext-banner", timeout=2500)
            assert host.locator("#btnForceNext").is_visible() and "(2/7)" in host.locator("#btnForceNext").inner_text(), host.locator("#btnForceNext").inner_text()
            host.screenshot(path=str(SHOTS / "host-minority-ended.png"))
            aud.wait_for_selector("#audMyRank", timeout=3000)
            mn_rank = aud.locator("#audMyRank").inner_text()
            assert "소수파 B 선택" in mn_rank and "+100 P" in mn_rank and "내 소수결 포인트" in mn_rank, f"audience minority own rank wrong: {mn_rank}"
            assert "소수파 B 승리" in aud.locator(".aud-result-card").inner_text() and aud.locator(".aud-ox-autonext-box").is_visible()
            aud.screenshot(path=str(SHOTS / "audience-minority-ended-390.png"))
            # ⏭ 강제 넘김 (ended·자동 넘김 대기 중): 즉시 2/7 시작 (카운트다운 생략)
            host.click("#btnForceNext")
            host.wait_for_function("document.querySelector('.game-stage[data-game=\"minority\"] .ox-deck-badge')?.textContent.includes('2/7') && !!document.querySelector('.game-stage[data-game=\"minority\"]:not(.gs-ended)')", timeout=3000)
            assert host.locator("#countdownOverlay").is_hidden(), "minority force next should skip countdown"
            aud.wait_for_function("document.getElementById('btnMnA') && !document.getElementById('btnMnA').classList.contains('selected') && document.getElementById('audMinorityMsg')?.textContent.includes('A 또는 B를 고르세요')", timeout=3000)
            remote.wait_for_function("document.querySelector('#rmMiniStage .rms-mn-q')?.textContent.trim().length > 0", timeout=2500)
            print("OK 🤔 소수결 눈치게임 — 카테고리·5/7/10문제·직접 입력 · A/B 선택 변경 · 소수파 B(+100P) 공개 · ⏭ 다음 문제(2/7) 즉시 시작")
            remote.click("#rmStop")
            host.wait_for_selector(".game-stage.gs-ended[data-game='minority']", timeout=4000)
            remote.click("#rmDeselect")
            host.wait_for_selector(".stage-waiting", state="visible", timeout=3000)

            # 10. Host header / remote stage toggles sync
            host.click("#btnStageOnly")
            host.wait_for_function("document.body.classList.contains('stage-only')", timeout=3000)
            assert host.locator("#hostControlBar").is_hidden(), "control bar should be hidden in stage-only mode"
            remote.wait_for_function("document.querySelector('#rmTStageOnly').classList.contains('on')", timeout=3000)
            remote.click("#rmTStageOnly")
            host.wait_for_function("!document.body.classList.contains('stage-only')", timeout=3000)
            assert host.locator("#hostControlBar").is_visible(), "control bar should be visible again after stage-only"
            remote.click("#rmShowQrNow")
            host.wait_for_selector("#qrModal", state="visible", timeout=3000)
            host.wait_for_selector("#countdownOverlay", state="hidden", timeout=6500)
            host.click('#qrModal [data-close="qrModal"]')
            host.wait_for_selector("#qrModal", state="hidden", timeout=3000)
            print("OK host/remote stage-only and QR modal sync")

            # 11. Demo OFF cleanup
            remote.click("#rmTDemo")
            host.wait_for_function("!document.querySelector('#btnDemo').textContent.includes('OFF')", timeout=4000)
            host.wait_for_function("document.querySelectorAll('#participantChips .p-chip').length === 1 && document.querySelector('#participantChips .p-chip').textContent.includes('UI테스터')", timeout=4000)
            remote.wait_for_function("document.querySelectorAll('#rmParticipantsList .rm-part').length === 1", timeout=4000)
            assert remote.locator("#rmParticipantsList").inner_text().strip().count("UI테스터") >= 1
            assert "접속 1명 / 누적 1명" in remote.locator("#rmParticipantsMeta").inner_text(), remote.locator("#rmParticipantsMeta").inner_text()
            print("OK demo mode OFF cleanup keeps real participant (remote roster back to 1)")

            # 11b. 나가기 즉각 반영: 새 관객 입장 → 페이지 이동(pagehide → /api/leave) → host 접속 수·remote 명단 즉시 반영
            aud2_ctx = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True, locale="ko-KR")
            aud2 = aud2_ctx.new_page()
            attach_errors(aud2, "audience2", errors)
            aud2.goto(BASE + "/join", wait_until="load")
            aud2.wait_for_selector("#nicknameInput")
            aud2.fill("#nicknameInput", "잠깐입장")
            aud2.click("#btnJoin")
            aud2.wait_for_selector("#audMain", state="visible", timeout=5000)
            remote.wait_for_function("document.querySelectorAll('#rmParticipantsList .rm-part').length === 2", timeout=4000)
            assert "잠깐입장" in remote.locator("#rmParticipantsList").inner_text()
            assert remote.locator("#rmParticipantsList .rm-part.online").count() == 2
            host.wait_for_function("document.querySelector('#liveCount').textContent === '2'", timeout=3000)
            t_leave = time.monotonic()
            aud2.goto("about:blank", wait_until="load")
            remote.wait_for_function("document.querySelectorAll('#rmParticipantsList .rm-part.online').length === 1", timeout=2500)
            assert remote.locator("#rmParticipantsList .rm-part.offline").count() == 1, f"leaver should turn offline immediately: {remote.locator('#rmParticipantsList').inner_text()}"
            assert "잠깐입장" in remote.locator("#rmParticipantsList .rm-part.offline").inner_text()
            assert "접속 1명 / 누적 2명" in remote.locator("#rmParticipantsMeta").inner_text(), remote.locator("#rmParticipantsMeta").inner_text()
            host.wait_for_function("document.querySelector('#liveCount').textContent === '1'", timeout=2500)
            leave_ms = int((time.monotonic() - t_leave) * 1000)
            aud2_ctx.close()
            print(f"OK 즉시 나가기 반영: 관객 페이지 이동(pagehide → /api/leave) → {leave_ms}ms 안에 host 접속 1명, remote 접속 1명/누적 2명 + 오프라인 표시")

            # 12. Free board post from audience
            aud.fill("#chatInput", "자유 보드 UI 테스트 🎉")
            aud.click("#btnBoardPost")
            host.click("#btnBoard")
            host.wait_for_selector("#freeBoardLayer", state="visible", timeout=3000)
            host.wait_for_selector(".board-card .bc-text", timeout=3000)
            assert "자유 보드 UI 테스트" in host.locator("#freeBoardLayer").inner_text()
            host.screenshot(path=str(SHOTS / "host-freeboard.png"))
            print("OK free board post from audience appears on host")

            # 13. ⭕❌ OX 최장 문제 화면 맞춤(클리핑) 검증
            #     /host 1280×720 · 1920×1080, /join 390×844 · 360×740 · 375×667, /remote 390×844
            #     playing(진행 중) · ended(정답 공개+해설) 모두에서 문제·타이머·진행 배지·O/X 버튼·해설·순위 보드가 잘리지 않는지 확인
            if host.evaluate("document.querySelector('#freeBoardLayer') && !document.querySelector('#freeBoardLayer').classList.contains('hidden')"):
                host.click("#btnBoard")
                host.wait_for_function("document.querySelector('#freeBoardLayer').classList.contains('hidden')", timeout=2500)
            host.set_viewport_size({"width": 1280, "height": 720})
            host.wait_for_timeout(200)
            host_pick_game(host, "ox")
            host.wait_for_function("document.querySelector('#configPanel').textContent.includes('OX 문제 카테고리')", timeout=3000)
            ox_longest = host.evaluate("""() => {
              const bank = window.QRRec.OX_BANK || [];
              let best = null;
              bank.forEach(c => (c.questions || []).forEach(q => { if (!best || String(q.q).length > String(best.q).length) best = { q: q.q, explain: q.explain || '', answer: q.answer, catId: c.id, catName: c.name }; }));
              return best;
            }""")
            assert ox_longest and len(ox_longest["q"]) >= 40, f"longest OX question missing: {ox_longest}"
            ox_long_q = ox_longest["q"].strip()
            print(f"OK OX 최장 문제({len(ox_long_q)}자, {ox_longest['catName']}): {ox_long_q}")
            if "ON" in host.locator("#oxAutoNextBtn").inner_text():
                host.click("#oxAutoNextBtn")
                host.wait_for_function("document.querySelector('#oxAutoNextBtn')?.textContent.includes('OFF')", timeout=2500)
            host.fill("#oxDurCustom", "60")
            host.dispatch_event("#oxDurCustom", "change")
            host.wait_for_function("document.querySelector('#oxDurCustom')?.value === '60'", timeout=2500)
            host.click('#oxLevelRow .ox-lv-pill[data-ox-lv="전체"]')
            host.wait_for_function("document.querySelector('.ox-deck-info')?.textContent.includes('/10')", timeout=2500)
            host.click(f'#oxCatRow .ox-cat-pill[data-ox-cat="{ox_longest["catId"]}"]')
            host.wait_for_selector("#oxDeckPills .ox-q-pill", timeout=2500)
            ox_long_qi = None
            for attempt in range(18):
                if attempt > 0:
                    host.click("#oxDeckShuffle")
                    host.wait_for_timeout(120)
                for i in range(10):
                    host.click(f'#oxDeckPills .ox-q-pill[data-ox-qi="{i}"]')
                    host.wait_for_function(f"document.querySelector('#oxDeckPills .ox-q-pill.active')?.dataset.oxQi === '{i}'", timeout=2500)
                    if (host.locator("#oxQuestion").input_value() or "").strip() == ox_long_q:
                        ox_long_qi = i
                        break
                if ox_long_qi is not None and ox_long_qi < 9:
                    break  # 10/10(마지막 문제)면 세트 완료가 되어 ended 검증이 불가하므로 다시 섞음
                ox_long_qi = None
            assert ox_long_qi is not None, "longest OX question not found in deck after shuffles"
            host_settings_close(host)
            host.click("#btnStart")
            host.wait_for_selector("#countdownOverlay", state="visible", timeout=2500)
            host.wait_for_selector("#countdownOverlay", state="hidden", timeout=6500)
            host.wait_for_function("document.querySelector('.ox-question')?.textContent === " + json.dumps(ox_long_q), timeout=3000)
            aud.wait_for_selector("#btnOxO", timeout=6000)
            aud.wait_for_function("document.getElementById('audOxQuestion')?.textContent === " + json.dumps(ox_long_q), timeout=3000)
            remote.wait_for_function("(document.querySelector('#rmMiniStage .rms-ox-q')?.innerText || '').trim() === " + json.dumps(ox_long_q), timeout=3000)
            # ── playing: /host 1280×720 · /join 390×844 (스크린샷) · /remote 390×844
            assert_ox_host_fit(host, 1280, 720, ox_long_q, "playing")
            assert_ox_aud_fit(aud, 390, 844, ox_long_q, "playing")
            assert_ox_remote_fit(remote, 390, 844, ox_long_q, "playing")
            host.screenshot(path=str(SHOTS / "host-ox-fit-1280.png"))
            aud.screenshot(path=str(SHOTS / "audience-ox-fit-390.png"))
            remote.evaluate("() => { const s = document.getElementById('rmMiniStageSection'); if (s) s.scrollIntoView({ block: 'start' }); }")
            remote.wait_for_timeout(200)
            remote.screenshot(path=str(SHOTS / "remote-ox-fit-390.png"))
            print("OK OX 화면 맞춤: /host 1280×720 playing — 최장 문제·타이머·진행 배지·O/X 카드·순위 보드 무대 안에 100% 표시")
            print("OK OX 화면 맞춤: /join 390×844 playing — 최장 문제·O/X 버튼·포인트 바 스크롤 없이 한 화면")
            print("OK OX 화면 맞춤: /remote 390×844 playing — 미니 무대 질문 잘림 없음 + ⏭ 다음 문제 버튼 표시")
            # ── /join 좁은 화면 360×740 · 375×667 (진행 중)
            aud.set_viewport_size({"width": 360, "height": 740})
            aud.wait_for_timeout(220)
            assert_ox_aud_fit(aud, 360, 740, ox_long_q, "playing")
            aud.set_viewport_size({"width": 375, "height": 667})
            aud.wait_for_timeout(220)
            assert_ox_aud_fit(aud, 375, 667, ox_long_q, "playing")
            aud.set_viewport_size({"width": 390, "height": 844})
            aud.wait_for_timeout(220)
            print("OK OX 화면 맞춤: /join 360×740 · 375×667 playing — 최장 문제도 스크롤·잘림 없이 표시")
            # ── /host 1920×1080 playing
            host.set_viewport_size({"width": 1920, "height": 1080})
            host.wait_for_timeout(280)
            assert_ox_host_fit(host, 1920, 1080, ox_long_q, "playing")
            print("OK OX 화면 맞춤: /host 1920×1080 playing — 무대 안에 100% 표시")
            # ── 정답 공개(ended + 해설 + 순위)
            remote.evaluate("() => { const b = document.getElementById('rmRevealBtn'); if (b && !b.disabled) b.click(); }")
            host.wait_for_selector(".game-stage.gs-ended", timeout=4000)
            host.wait_for_selector(".ox-explain-box", timeout=2500)
            aud.wait_for_function("!document.body.classList.contains('aud-game-mode')", timeout=3000)
            aud.wait_for_selector("#audMyRank", timeout=3000)
            remote.wait_for_selector("#rmMiniStage .rms-explain", timeout=2500)
            assert_ox_host_fit(host, 1920, 1080, ox_long_q, "ended")
            assert_ox_aud_fit(aud, 390, 844, ox_long_q, "ended")
            assert_ox_remote_fit(remote, 390, 844, ox_long_q, "ended")
            host.set_viewport_size({"width": 1280, "height": 720})
            host.wait_for_timeout(280)
            assert_ox_host_fit(host, 1280, 720, ox_long_q, "ended")
            host.screenshot(path=str(SHOTS / "host-ox-fit-1280-ended.png"))
            for aw, ah in ((360, 740), (375, 667)):
                aud.set_viewport_size({"width": aw, "height": ah})
                aud.wait_for_timeout(180)
                assert_ox_aud_fit(aud, aw, ah, ox_long_q, "ended")
            aud.set_viewport_size({"width": 390, "height": 844})
            aud.wait_for_timeout(180)
            print("OK OX 화면 맞춤: ended(정답 공개+해설+순위) — /host 1920×1080·1280×720, /join 390×844·360×740·375×667, /remote 390×844 무대/화면 안에 모두 표시")
            host.set_viewport_size({"width": 1440, "height": 900})
            host.wait_for_timeout(200)

            host_ctx.close(); remote_ctx.close(); aud_ctx.close(); browser.close()

        if errors:
            print("\n--- BROWSER ERRORS ---")
            for e in errors:
                print(e)
            raise SystemExit(1)
        print("\n🎉 ALL BROWSER UI SMOKE TESTS PASSED (0 console/page errors)")
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=6)
        except Exception:
            proc.kill()
        if proc.stdout:
            log = proc.stdout.read()
            if "Traceback" in log or "ERROR" in log:
                print("--- server log tail ---\n" + log[-4000:])


if __name__ == "__main__":
    main()
