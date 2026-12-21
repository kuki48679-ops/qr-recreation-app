#!/usr/bin/env python3
"""Browser-level UI smoke test using Playwright (optional dev dependency).

Runs headless Chromium against a temporary local server and checks the real
/host, /remote, and /join pages together: console errors, demo participants,
balloon 15/20/30/40/60 presets, unsynced countdown DOM, lucky lotto canvas/tray,
OX/clicker/decibel audience controllers, score-free round results, and remote ↔ host sync.
"""
from __future__ import annotations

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

            # 1. Host loads
            host.goto(BASE + "/host", wait_until="load")
            host.wait_for_selector(".game-card")
            assert host.locator(".game-card").count() == 13, "host game grid should have 13 games"
            assert "13종" in host.locator(".side-head").nth(0).inner_text()
            assert host.locator("#leaderboardList").count() == 0, "cumulative leaderboard card should be removed"
            assert host.locator("#btnResetScores").count() == 0, "score reset button should be removed"
            assert "실시간 순위" not in host.locator("body").inner_text(), "cumulative leaderboard title still present"
            assert "점수 초기화" not in host.locator("body").inner_text(), "점수 초기화 label still present"
            arcade_host = host.evaluate("""() => { const b = document.getElementById('arcadeBg'); if (!b) return null; const cs = getComputedStyle(b); return { count: b.querySelectorAll('.ab-emoji').length, pe: cs.pointerEvents, z: cs.zIndex, pos: cs.position, ticker: (document.querySelector('.arcade-ticker')?.innerText || '') }; }""")
            assert arcade_host and arcade_host["count"] >= 32 and arcade_host["pe"] == "none" and arcade_host["z"] == "0" and arcade_host["pos"] == "fixed", f"host arcade backdrop wrong: {arcade_host}"
            assert "INSERT COIN" in arcade_host["ticker"] and "PRESS START" in arcade_host["ticker"], f"host marquee missing: {arcade_host}"
            assert host.evaluate("document.querySelectorAll('.stage-wrap .arcade-bg-stage .ab-emoji').length") >= 16, "host stage arcade emoji layer missing"
            print("OK host loaded: 13 game cards, no cumulative leaderboard/score reset, arcade emoji backdrop + INSERT COIN marquee")

            # 2. Remote PIN login
            remote.goto(BASE + "/remote", wait_until="load")
            remote.wait_for_selector("#pinForm")
            remote.fill("#pinInput", "1234")
            remote.click("#pinForm button[type=submit]")
            remote.wait_for_selector("#remoteShell", state="visible", timeout=5000)
            remote.wait_for_selector(".remote-game-btn")
            assert remote.locator(".remote-game-btn").count() == 13, "remote should list 13 games"
            assert remote.locator("#rmLeaderboard").count() == 0 and remote.locator("#rmResetScores").count() == 0, "remote cumulative leaderboard/score reset should be removed"
            remote_body = remote.locator("body").inner_text()
            assert "전체 누적 순위" not in remote_body and "점수 초기화" not in remote_body, "remote still shows cumulative score UI"
            assert remote.locator("#rmLiveSection").count() == 1 and remote.locator("#rmRoundSection").count() == 1
            assert remote.evaluate("document.querySelectorAll('#arcadeBg .ab-emoji').length") >= 32, "remote arcade backdrop missing"
            print("OK remote PIN login + 13 games, no cumulative leaderboard/score reset, arcade backdrop")

            # 3. Demo mode ON via remote
            remote.click("#rmTDemo")
            host.wait_for_function("document.querySelector('#btnDemo').textContent.includes('OFF')", timeout=5000)
            host.wait_for_function("document.querySelectorAll('#participantChips .p-chip').length === 6", timeout=5000)
            assert host.locator("#participantChips .p-chip.demo").count() == 6
            print("OK demo mode ON: 6 chips on host")

            # 4. Audience join
            aud.goto(BASE + "/join", wait_until="load")
            aud.wait_for_selector("#nicknameInput")
            assert "INSERT COIN" in aud.locator("#joinScreen").inner_text(), "audience join coin line missing"
            assert aud.evaluate("document.querySelectorAll('#arcadeBg .ab-emoji').length") >= 32, "audience arcade backdrop missing"
            aud.fill("#nicknameInput", "UI테스터")
            aud.click("#btnJoin")
            aud.wait_for_selector("#audMain", state="visible", timeout=5000)
            aud.wait_for_function("document.querySelector('#audMyLottoBar').textContent.includes('내 추첨 번호')", timeout=3000)
            assert "로또 볼" in aud.locator("#audMyLottoBar").inner_text()
            assert aud.locator("#chatDock:not(.hidden)").count() == 1
            assert aud.locator("#ascScore").count() == 0, "audience cumulative score display should be removed"
            assert "내 점수" not in aud.locator(".aud-status-card").inner_text(), "audience 내 점수 label still shown"
            print("OK audience joined, own lotto ball visible (no 내 점수):", aud.locator("#audMyLottoBar").inner_text().replace("\n", " / "))

            # 5. Balloon config presets & countdown
            remote.click('.remote-game-btn[data-game="balloon"]')
            host.wait_for_function("document.querySelector('#configPanel').textContent.includes('풍선 제한 시간')", timeout=4000)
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
            print("OK balloon presets 15/20/30/40/60 + custom input")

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
            print("OK countdown overlay visible on host + audience, remote shows COUNTDOWN")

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
            assert remote.locator("#rmRoundResults .rrl-row.winner").count() >= 1, "remote ended round should mark winner badge"
            winner_text = remote.locator("#rmRoundResults .rrl-row.winner").first.inner_text()
            assert "🏆 당첨" in winner_text and "+" not in winner_text, f"remote winner badge should be 🏆 당첨 without +점수: {winner_text}"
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

            # 6. Lucky draw lotto machine (3 winners)
            remote.click('.remote-game-btn[data-game="lucky"]')
            host.wait_for_function("document.querySelector('#configPanel').textContent.includes('럭키 드로우')", timeout=3000)
            remote.click('#rmWinnerSeg button[data-wc="3"]')
            remote.click("#rmStart")
            host.wait_for_selector("#countdownOverlay", state="visible", timeout=2500)
            host.wait_for_selector("#lottoDrumCanvas", timeout=7000)
            host.wait_for_selector("#countdownOverlay", state="hidden", timeout=6500)
            aud.wait_for_selector("#audLottoRing", timeout=5000)
            aud.wait_for_selector("#audCountdown", state="hidden", timeout=3000)
            remote.wait_for_function("document.querySelector('#rnPhase').textContent === 'PLAYING'", timeout=3000)
            host.wait_for_selector(".lotto-slot.revealed", timeout=7000)
            host.screenshot(path=str(SHOTS / "host-lucky-lotto.png"))
            aud.screenshot(path=str(SHOTS / "audience-lucky-suspense.png"))
            # wait for all 3 slot reveals + end
            host.wait_for_function("document.querySelectorAll('.lotto-slot.revealed').length === 3", timeout=9000)
            host.wait_for_selector(".game-stage.gs-ended", timeout=7000)
            assert host.locator(".lotto-slot.revealed .lotto-ball").count() == 3
            assert "+200" not in host.locator(".lotto-tray").inner_text(), "lucky tray should not show +200점"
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

            # 7. 터치터치(clicker): rename + 10/30s presets + custom + actual tap on audience
            assert "터치터치" in host.locator('.game-card[data-game="clicker"]').inner_text()
            assert "광클" not in host.locator(".games-grid").inner_text()
            remote.click('.remote-game-btn[data-game="clicker"]')
            host.wait_for_function("document.querySelector('#configPanel').textContent.includes('터치터치 시간')", timeout=3000)
            assert "터치터치" in host.locator(".config-title").inner_text()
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
            print("OK 터치터치 rename + 10/30초 presets + custom 5~180초 on host & remote")
            remote.click("#rmStart")
            host.wait_for_selector("#countdownOverlay", state="visible", timeout=2500)
            aud.wait_for_selector("#btnAudClick", timeout=7000)
            # full-screen game mode during 터치터치 playing
            aud.wait_for_function("document.body.classList.contains('aud-game-mode')", timeout=1500)
            clicker_layout = aud.evaluate("""() => { const b = document.getElementById('btnAudClick').getBoundingClientRect(); return { sw: document.documentElement.scrollWidth, iw: window.innerWidth, btnH: Math.round(b.height), chat: getComputedStyle(document.getElementById('chatDock')).display }; }""")
            assert clicker_layout["chat"] == "none" and clicker_layout["sw"] <= clicker_layout["iw"], f"clicker game mode layout wrong: {clicker_layout}"
            assert clicker_layout["btnH"] >= 240, f"tap pad should fill the screen: {clicker_layout}"
            host.wait_for_selector("#countdownOverlay", state="hidden", timeout=6500)
            aud.wait_for_selector("#audCountdown", state="hidden", timeout=3000)
            for _ in range(4):
                aud.locator("#btnAudClick").tap()
            aud.wait_for_function("parseInt(document.querySelector('#audClickCount').textContent, 10) >= 4", timeout=2000)
            host.wait_for_function("parseInt(document.querySelector('#hostStage .clicker-hero')?.textContent || '0', 10) > 0", timeout=3000)
            host.screenshot(path=str(SHOTS / "host-clicker.png"))
            aud.screenshot(path=str(SHOTS / "audience-clicker.png"))
            remote.click("#rmStop")
            host.wait_for_selector(".game-stage.gs-ended", timeout=4000)
            remote.wait_for_function("document.querySelector('#rmLiveBadge').textContent === '종료'", timeout=4000)
            c_res = remote.locator("#rmRoundResults").inner_text()
            assert "회" in c_res and "🏆 당첨" in c_res and "+" not in c_res, f"remote clicker round result wrong (click count + 🏆 당첨, no points): {c_res}"
            assert "+100" not in host.locator(".winners-strip").inner_text(), "host clicker winner strip should not show +점수"
            aud.wait_for_selector("#audMyRank", timeout=4000)
            clicker_rank_text = aud.locator("#audMyRank").inner_text()
            assert "내 등수" in clicker_rank_text and "등" in clicker_rank_text and "명" in clicker_rank_text and "회" in clicker_rank_text, f"clicker own rank card wrong: {clicker_rank_text}"
            aud.wait_for_function("!document.body.classList.contains('aud-game-mode')", timeout=2000)
            assert aud.locator("#chatDock").is_visible(), "chat dock should return after clicker ended"
            print("OK clicker ended: own rank card (", clicker_rank_text.replace("\n", " / "), ")")
            print("OK 터치터치: audience taps reach host stage, remote result shows clicks + 🏆 당첨 (no points), remote stop")

            # 8. OX quiz input + answer + reveal from remote
            remote.click('.remote-game-btn[data-game="ox"]')
            host.wait_for_function("document.querySelector('#configPanel').textContent.includes('문제')", timeout=3000)
            remote.fill("#rmOxQuestion", "UI 테스트: 대한민국의 수도는 서울이다.")
            remote.click('#rmOxAnsSeg button[data-ans="O"]')
            remote.click("#rmStart")
            host.wait_for_selector("#countdownOverlay", state="visible", timeout=2500)
            aud.wait_for_selector("#btnOxO", timeout=7000)
            aud.wait_for_function("document.body.classList.contains('aud-game-mode')", timeout=1500)
            ox_layout = aud.evaluate("""() => { const o = document.getElementById('btnOxO').getBoundingClientRect(); return { sw: document.documentElement.scrollWidth, iw: window.innerWidth, oxH: Math.round(o.height), chat: getComputedStyle(document.getElementById('chatDock')).display }; }""")
            assert ox_layout["chat"] == "none" and ox_layout["sw"] <= ox_layout["iw"] and ox_layout["oxH"] >= 200, f"OX game mode layout wrong: {ox_layout}"
            host.wait_for_selector("#countdownOverlay", state="hidden", timeout=6500)
            aud.wait_for_selector("#audCountdown", state="hidden", timeout=3000)
            aud.locator("#btnOxO").tap()
            aud.wait_for_selector("#btnOxO.selected", timeout=3000)
            assert aud.locator("#btnOxO").is_disabled()
            assert "완료" in aud.locator("#audOxMsg").inner_text()
            aud.screenshot(path=str(SHOTS / "audience-ox.png"))
            remote.click("#rmRevealBtn")
            host.wait_for_selector(".game-stage.gs-ended", timeout=4000)
            assert "정답을 공개" in remote.locator("#rmRevealBtn").inner_text() or remote.locator("#rmRevealBtn").is_disabled()
            ox_res = remote.locator("#rmRoundResults").inner_text()
            assert "🏆 당첨" in ox_res and "+" not in ox_res, f"remote OX round result wrong: {ox_res}"
            aud.wait_for_selector("#audMyRank", timeout=3000)
            ox_rank_text = aud.locator("#audMyRank").inner_text()
            assert "내 등수" in ox_rank_text and "정답" in ox_rank_text and "O" in ox_rank_text, f"OX own rank card wrong: {ox_rank_text}"
            assert not aud.evaluate("document.body.classList.contains('aud-game-mode')"), "aud-game-mode should be off after OX ended"
            print("OK OX: remote question/answer inputs → audience 선택 → remote reveal (🏆 당첨, no points), own rank card shown")

            # 9. Decibel presets + fallback tap → Top 5 host
            remote.click('.remote-game-btn[data-game="decibel"]')
            host.wait_for_function("document.querySelector('#configPanel').textContent.includes('데시벨 배틀 시간')", timeout=3000)
            assert host.locator("#decibelDurPresets .preset-chip").all_inner_texts() == ["10초", "15초", "20초"]
            remote.click('#rmDecibelDurPresets .preset-chip[data-sec="10"]')
            remote.click("#rmStart")
            host.wait_for_selector("#countdownOverlay", state="visible", timeout=2500)
            aud.wait_for_selector("#btnDbTap", timeout=7000)
            aud.wait_for_function("document.body.classList.contains('aud-game-mode')", timeout=1500)
            assert aud.evaluate("getComputedStyle(document.getElementById('chatDock')).display === 'none' && document.documentElement.scrollWidth <= window.innerWidth"), "decibel game mode layout wrong"
            host.wait_for_selector("#countdownOverlay", state="hidden", timeout=6500)
            aud.wait_for_selector("#audCountdown", state="hidden", timeout=3000)
            aud.locator("#btnDbTap").tap()
            aud.locator("#btnDbTap").tap()
            host.wait_for_function("parseInt(document.querySelector('#hostStage .decibel-max-num')?.textContent || '0', 10) > 0", timeout=3000)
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
            assert "dB" in dec_result_text and "🏆 당첨" in dec_result_text, f"remote decibel round result wrong: {dec_result_text}"
            assert "점" not in dec_result_text and "+150점" not in dec_result_text, f"decibel result should not show cumulative points: {dec_result_text}"
            assert remote.locator("#rmLeaderboard").count() == 0, "remote overall cumulative leaderboard should be removed"
            assert host.locator(".t5-pts").count() == 0, "host decibel Top 5 should not show +점수"
            assert "+150" not in host.locator(".decibel-top5").inner_text()
            remote.screenshot(path=str(SHOTS / "remote-decibel-results.png"))
            aud.wait_for_selector("#audMyRank", timeout=3000)
            dec_rank_text = aud.locator("#audMyRank").inner_text()
            assert "내 등수" in dec_rank_text and "등" in dec_rank_text and "명" in dec_rank_text and "dB" in dec_rank_text, f"decibel own rank card wrong: {dec_rank_text}"
            aud.screenshot(path=str(SHOTS / "audience-decibel-result.png"))
            print("OK decibel battle: 10/15/20 presets, audience fallback tap, Top 5 on host + remote round result 1~5등 (no points), own rank card")

            # 10. Host header / remote stage toggles sync
            host.click("#btnStageOnly")
            host.wait_for_function("document.body.classList.contains('stage-only')", timeout=3000)
            remote.wait_for_function("document.querySelector('#rmTStageOnly').classList.contains('on')", timeout=3000)
            remote.click("#rmTStageOnly")
            host.wait_for_function("!document.body.classList.contains('stage-only')", timeout=3000)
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
            print("OK demo mode OFF cleanup keeps real participant")

            # 12. Free board post from audience
            aud.fill("#chatInput", "자유 보드 UI 테스트 🎉")
            aud.click("#btnBoardPost")
            host.click("#btnBoard")
            host.wait_for_selector("#freeBoardLayer", state="visible", timeout=3000)
            host.wait_for_selector(".board-card .bc-text", timeout=3000)
            assert "자유 보드 UI 테스트" in host.locator("#freeBoardLayer").inner_text()
            host.screenshot(path=str(SHOTS / "host-freeboard.png"))
            print("OK free board post from audience appears on host")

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
