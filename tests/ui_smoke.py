#!/usr/bin/env python3
"""Browser-level UI smoke test using Playwright (optional dev dependency).

Runs headless Chromium against a temporary local server and checks the real
/host, /remote, and /join pages together: console errors, demo participants,
balloon 15/20/30/40/60 presets, unsynced countdown DOM, lucky lotto canvas/tray,
OX/clicker/decibel audience controllers, and remote ↔ host sync.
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
            assert "13종" in host.locator(".side-head").nth(1).inner_text()
            print("OK host loaded: 13 game cards")

            # 2. Remote PIN login
            remote.goto(BASE + "/remote", wait_until="load")
            remote.wait_for_selector("#pinForm")
            remote.fill("#pinInput", "1234")
            remote.click("#pinForm button[type=submit]")
            remote.wait_for_selector("#remoteShell", state="visible", timeout=5000)
            remote.wait_for_selector(".remote-game-btn")
            assert remote.locator(".remote-game-btn").count() == 13, "remote should list 13 games"
            print("OK remote PIN login + 13 games")

            # 3. Demo mode ON via remote
            remote.click("#rmTDemo")
            host.wait_for_function("document.querySelector('#btnDemo').textContent.includes('OFF')", timeout=5000)
            host.wait_for_function("document.querySelectorAll('#participantChips .p-chip').length === 6", timeout=5000)
            assert host.locator("#participantChips .p-chip.demo").count() == 6
            print("OK demo mode ON: 6 chips on host")

            # 4. Audience join
            aud.goto(BASE + "/join", wait_until="load")
            aud.wait_for_selector("#nicknameInput")
            aud.fill("#nicknameInput", "UI테스터")
            aud.click("#btnJoin")
            aud.wait_for_selector("#audMain", state="visible", timeout=5000)
            aud.wait_for_function("document.querySelector('#audMyLottoBar').textContent.includes('내 추첨 번호')", timeout=3000)
            assert "로또 볼" in aud.locator("#audMyLottoBar").inner_text()
            assert aud.locator("#chatDock:not(.hidden)").count() == 1
            print("OK audience joined, own lotto ball visible:", aud.locator("#audMyLottoBar").inner_text().replace("\n", " / "))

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
            remote.wait_for_function("document.querySelector('#rnPhase').textContent === 'COUNTDOWN'", timeout=2000)
            assert "후 시작" in remote.locator("#rnState").inner_text()
            print("OK countdown overlay visible on host + audience, remote shows COUNTDOWN")

            host.wait_for_selector('.game-stage[data-game="balloon"]', timeout=6000)
            host.wait_for_selector("#countdownOverlay", state="hidden", timeout=6500)
            aud.wait_for_selector("#btnAudPump", timeout=3000)
            remote.wait_for_function("document.querySelector('#rnPhase').textContent === 'PLAYING'", timeout=3000)
            assert "40초" in host.locator("#roundInfoNote").inner_text(), "host note should show 40초"
            # demo pumps should raise pressure
            host.wait_for_function("parseInt(document.querySelector('#hostStage .balloon-pressure-big, #hostStage .balloon-col .balloon-pressure-big')?.textContent || '0', 10) > 0", timeout=5000)
            host.screenshot(path=str(SHOTS / "host-balloon-countdown.png"))
            host.screenshot(path=str(SHOTS / "host-balloon.png"))
            aud.screenshot(path=str(SHOTS / "audience-balloon.png"))
            remote.screenshot(path=str(SHOTS / "remote-balloon.png"))
            print("OK balloon stage live with demo pumps & countdown countdown timer")

            remote.click("#rmStop")
            host.wait_for_selector(".game-stage.gs-ended", timeout=4000)
            print("OK remote stop ended balloon round")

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
            aud.wait_for_selector("#controller .winners-mobile-list, #controller .lotto-celebrate", timeout=3000)
            host.screenshot(path=str(SHOTS / "host-lucky-ended.png"))
            aud.screenshot(path=str(SHOTS / "audience-lucky-ended.png"))
            print("OK lucky lotto machine: 3 balls revealed into tray + audience results")

            # 7. Clicker actual tap on audience
            remote.click('.remote-game-btn[data-game="clicker"]')
            host.wait_for_function("document.querySelector('#configPanel').textContent.includes('배틀 시간')", timeout=3000)
            remote.click("#rmStart")
            host.wait_for_selector("#countdownOverlay", state="visible", timeout=2500)
            aud.wait_for_selector("#btnAudClick", timeout=7000)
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
            print("OK clicker: audience taps reach host stage, remote stop")

            # 8. OX quiz input + answer + reveal from remote
            remote.click('.remote-game-btn[data-game="ox"]')
            host.wait_for_function("document.querySelector('#configPanel').textContent.includes('문제')", timeout=3000)
            remote.fill("#rmOxQuestion", "UI 테스트: 대한민국의 수도는 서울이다.")
            remote.click('#rmOxAnsSeg button[data-ans="O"]')
            remote.click("#rmStart")
            host.wait_for_selector("#countdownOverlay", state="visible", timeout=2500)
            aud.wait_for_selector("#btnOxO", timeout=7000)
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
            print("OK OX: remote question/answer inputs → audience 선택 → remote reveal")

            # 9. Decibel presets + fallback tap → Top 5 host
            remote.click('.remote-game-btn[data-game="decibel"]')
            host.wait_for_function("document.querySelector('#configPanel').textContent.includes('데시벨 배틀 시간')", timeout=3000)
            assert host.locator("#decibelDurPresets .preset-chip").all_inner_texts() == ["10초", "15초", "20초"]
            remote.click('#rmDecibelDurPresets .preset-chip[data-sec="10"]')
            remote.click("#rmStart")
            host.wait_for_selector("#countdownOverlay", state="visible", timeout=2500)
            aud.wait_for_selector("#btnDbTap", timeout=7000)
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
            print("OK decibel battle: 10/15/20 presets, audience fallback tap, Top 5 on host")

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
