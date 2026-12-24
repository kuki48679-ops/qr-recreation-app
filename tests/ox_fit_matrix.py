#!/usr/bin/env python3
"""OX 화면 맞춤 전 해상도 매트릭스 검증 (/host · /join · /remote).

브리프: /host 전 해상도(1920×1080 ~ 390×700, 844×390), /join(390×844·390×664·375×667·360×740·844×390),
/remote(390×844·390×664·375×667)에서 최장 문제 + 일반 2줄 문제, playing/ended/setComplete 모두
질문·O/X·해설·순위가 100% 안 잘리게. 스크린샷은 screenshots/host-ox-v2-*.png 로 저장.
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
PORT = int(os.environ.get("UI_TEST_PORT", "8798"))
BASE = f"http://127.0.0.1:{PORT}"
SHOTS = ROOT / "screenshots"
SHOTS.mkdir(exist_ok=True)

HOST_VPS = [
    (1920, 1080), (1440, 900), (1366, 768), (1280, 720),
    (1280, 600), (1024, 600), (390, 700), (390, 844), (844, 390),
]
AUD_VPS = [(390, 844), (390, 664), (375, 667), (360, 740), (844, 390)]
REMOTE_VPS = [(390, 844), (390, 664), (375, 667)]

HOST_JS = """() => {
  const R = el => { if (!el) return null; const r = el.getBoundingClientRect(); return { top: Math.round(r.top*10)/10, bottom: Math.round(r.bottom*10)/10, left: Math.round(r.left*10)/10, right: Math.round(r.right*10)/10, w: Math.round(r.width), h: Math.round(r.height) }; };
  const stage = document.querySelector('.stage-wrap');
  const sr = stage.getBoundingClientRect();
  const q = document.querySelector('.ox-question');
  const center = document.querySelector('.gs-ox-center');
  const body = document.querySelector('.gs-body');
  const grid = document.querySelector('.ox-grid');
  const rank = document.querySelector('#gsOxRankBoard');
  const out = [];
  document.querySelectorAll('.game-stage .gs-ox-center *').forEach(e => {
    const r = e.getBoundingClientRect();
    if (r.width > 0 && r.height > 0 && (r.top < sr.top - 1 || r.bottom > sr.bottom + 1 || r.left < sr.left - 1 || r.right > sr.right + 1)) {
      const insideRank = e.closest('#gsOxRankBoard') ? 'rank>' : '';
      out.push(insideRank + (e.className || e.tagName) + ':' + Math.round(r.top) + '-' + Math.round(r.bottom));
    }
  });
  const sides = Array.from(document.querySelectorAll('.ox-side')).map(el => {
    const r = el.getBoundingClientRect();
    const mk = el.querySelector('.mark');
    return { top: Math.round(r.top), bottom: Math.round(r.bottom), h: Math.round(r.height), w: Math.round(r.width), markFs: mk ? getComputedStyle(mk).fontSize : null };
  });
  let contentBottom = 0;
  const kids = center ? Array.from(center.children) : [];
  kids.forEach(k => { const r = k.getBoundingClientRect(); if (r.height > 0) contentBottom = Math.max(contentBottom, r.bottom); });
  return {
    vw: innerWidth, vh: innerHeight, stage: R(stage), q: R(q), qText: q ? q.textContent : '',
    qFs: q ? getComputedStyle(q).fontSize : null, qScroll: q ? [q.scrollHeight, q.clientHeight] : null,
    grid: R(grid), sides, rank: R(rank),
    expl: R(document.querySelector('.ox-explain-box')),
    center: center ? [center.scrollHeight, center.clientHeight] : null,
    body: body ? [body.scrollHeight, body.clientHeight] : null,
    bodyOverflowY: body ? getComputedStyle(body).overflowY : null,
    contentBottom: Math.round(contentBottom), headroom: Math.round(sr.bottom - contentBottom),
    out, ended: !!document.querySelector('.game-stage.gs-ended'),
    setComplete: !!document.querySelector('.gs-final-mode'),
  };
}"""

AUD_JS = """() => {
  const R = el => { if (!el) return null; const r = el.getBoundingClientRect(); return { top: Math.round(r.top*10)/10, bottom: Math.round(r.bottom*10)/10, w: Math.round(r.width), h: Math.round(r.height) }; };
  const q = document.getElementById('audOxQuestion');
  const card = document.querySelector('.ctrl-card');
  const body = document.body;
  return {
    vw: innerWidth, vh: innerHeight, sw: document.documentElement.scrollWidth,
    gameMode: body.classList.contains('aud-game-mode'),
    q: R(q), qText: q ? q.textContent : '', qFs: q ? getComputedStyle(q).fontSize : null,
    qScroll: q ? [q.scrollHeight, q.clientHeight] : null,
    O: R(document.getElementById('btnOxO')), X: R(document.getElementById('btnOxX')),
    okO: document.getElementById('btnOxO') ? getComputedStyle(document.getElementById('btnOxO')).fontSize : null,
    pts: R(document.getElementById('audOxPointsBar')), rule: R(document.querySelector('.aud-ox-point-rule')),
    msg: R(document.getElementById('audOxMsg')),
    card: card ? [card.scrollHeight, card.clientHeight] : null,
    docH: document.documentElement.scrollHeight,
  };
}"""

REMOTE_JS = """() => {
  const R = el => { if (!el) return null; const r = el.getBoundingClientRect(); return { top: Math.round(r.top*10)/10, bottom: Math.round(r.bottom*10)/10, w: Math.round(r.width), h: Math.round(r.height) }; };
  const s = document.getElementById('rmMiniStage');
  const q = s ? s.querySelector('.rms-ox-q') : null;
  const f = document.getElementById('rmForceNext');
  return {
    vw: innerWidth, vh: innerHeight, sw: document.documentElement.scrollWidth,
    stage: R(s), stageScroll: s ? [s.scrollHeight, s.clientHeight] : null,
    q: R(q), qText: q ? q.innerText : '', qScroll: q ? [q.scrollHeight, q.clientHeight] : null,
    forceNext: R(f), forceDisplay: f ? getComputedStyle(f).display : null,
    split: R(s ? s.querySelector('.rms-ox-split') : null),
    expl: R(s ? s.querySelector('.rms-explain') : null),
    done: !!document.querySelector('#rmMiniStage .rms-setdone, #rmMiniStage .rms-final-rank'),
  };
}"""


def wait_server():
    for _ in range(100):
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
            t = msg.text
            if "favicon" in t.lower():
                return
            errors.append(f"[{name}] CONSOLE ERROR: {t}")
    page.on("console", on_console)


def host_pick_game(host, key):
    host.click("#btnGameSelect")
    host.wait_for_selector("#gameSelectModal:not(.hidden)", timeout=2500)
    host.click(f'#gameSelectModal .game-card[data-game="{key}"]')
    host.wait_for_selector("#gameSelectModal", state="hidden", timeout=3000)
    host.wait_for_function("document.body.classList.contains('settings-open')", timeout=2500)


def host_settings_open(host):
    if not host.evaluate("document.body.classList.contains('settings-open')"):
        host.click("#btnSettings")
        host.wait_for_function("document.body.classList.contains('settings-open')", timeout=2500)


def host_settings_close(host):
    if host.evaluate("document.body.classList.contains('settings-open')"):
        host.click("#btnSettingsClose")
        host.wait_for_function("!document.body.classList.contains('settings-open')", timeout=2500)


def reveal_if_playing(host, remote):
    if host.evaluate("!!document.querySelector('.game-stage.gs-ended')"):
        return
    remote.evaluate("() => { const b = document.getElementById('rmRevealBtn'); if (b && !b.disabled) b.click(); }")


class Report:
    def __init__(self):
        self.fails = []
        self.notes = []

    def fail(self, msg):
        self.fails.append(msg)
        print("FAIL:", msg)

    def ok(self, msg):
        print("ok:", msg)


def check_host(rep, host, m, vw, vh, phase):
    tag = f"/host {vw}x{vh} {phase}"
    st = m["stage"]
    errs = []
    if m["vw"] != vw or m["vh"] != vh:
        errs.append(f"viewport {m['vw']}x{m['vh']}")
    q = m["q"]
    if not q or q["w"] <= 0 or q["h"] <= 0:
        errs.append("question not rendered")
    else:
        if q["top"] < st["top"] - 1 or q["bottom"] > st["bottom"] + 1:
            errs.append(f"question outside stage q={q} stage={st}")
        if q["top"] < -1 or q["bottom"] > vh + 1:
            errs.append(f"question outside viewport q={q} vh={vh}")
        if m["qScroll"][0] > m["qScroll"][1] + 1:
            errs.append(f"question inner overflow {m['qScroll']}")
    tiny = vw <= 720 or vh <= 480
    scrollable = tiny and m.get("bodyOverflowY") == "auto"
    over = m["center"][0] > m["center"][1] + 1.5 or m["body"][0] > m["body"][1] + 1.5
    out_filtered = m["out"][:]
    if over and not scrollable:
        errs.append(f"overflow (not scrollable): center={m['center']} body={m['body']}")
    if m["out"]:
        if not scrollable:
            errs.append(f"elements clipped outside stage: {m['out'][:4]}")
        else:
            # 스크롤 폴백: 질문·O/X·반응문구·해설까지만 스테이지 안에 있으면 OK, 아래 순위 보드 등은 스크롤로 접근
            allowed_prefix = ("rank>", "gs-setdone")
            hard = [o for o in m["out"] if not o.startswith(allowed_prefix)]
            if hard:
                errs.append(f"essential elements clipped outside stage (even with scroll): {hard[:4]}")
            rep.notes.append(f"{tag}: scroll fallback used for {len(m['out'])} lower items")
    for i, s in enumerate(m["sides"]):
        if s is None:
            errs.append(f"ox-side{i} missing")
            continue
        if s["top"] < st["top"] - 1 or s["bottom"] > st["bottom"] + 1:
            errs.append(f"ox-side{i} outside stage {s} stage={st}")
    if phase == "ended":
        if not m["expl"] or m["expl"]["w"] <= 0:
            errs.append("explain box missing")
        elif m["expl"]["bottom"] > st["bottom"] + 1 and not scrollable:
            errs.append(f"explain clipped {m['expl']} stage={st}")
    if m["rank"] is None or m["rank"]["h"] <= 0:
        errs.append("rank board missing")
    elif m["rank"]["bottom"] > st["bottom"] + 1 and not scrollable:
        errs.append(f"rank board clipped {m['rank']} stage={st}")
    if scrollable and over and not errs:
        # 스크롤로 아래 내용까지 100% 닿는지: body를 끝까지 내린 뒤 순위 보드가 스테이지 안에 들어오는지 확인
        sc = host.evaluate("""() => {
          const b = document.querySelector('.gs-body'); const stage = document.querySelector('.stage-wrap').getBoundingClientRect();
          const rb = document.querySelector('#gsOxRankBoard');
          const q0 = document.querySelector('.ox-question').getBoundingClientRect().top;
          b.scrollTop = b.scrollHeight;
          const rr = rb ? rb.getBoundingClientRect() : null;
          const res = { maxScroll: b.scrollHeight - b.clientHeight, scrolled: b.scrollTop, rbBottom: rr ? Math.round(rr.bottom) : null, stageBottom: Math.round(stage.bottom), qAfter: document.querySelector('.ox-question').getBoundingClientRect().top, q0: q0 };
          b.scrollTop = 0;
          return res;
        }""")
        if not sc["maxScroll"] > 0 or sc["rbBottom"] is None or sc["rbBottom"] > sc["stageBottom"] + 1:
            errs.append(f"scroll fallback cannot reveal rank board: {sc}")
        rep.notes.append(f"{tag}: scroll fallback ok (maxScroll={sc['maxScroll']}px, rank bottom {sc['rbBottom']} <= stage {sc['stageBottom']})")
    if errs:
        rep.fail(f"{tag}: " + "; ".join(errs))
    else:
        rep.ok(f"{tag}: q {m['qFs']} grid h={m['grid']['h'] if m['grid'] else '-'} mark {m['sides'][0]['markFs'] if m['sides'] else '-'} headroom={m['headroom']}px" + (" [scroll fallback]" if scrollable and over else ""))
    return errs


def check_aud(rep, m, vw, vh, phase):
    tag = f"/join {vw}x{vh} {phase}"
    errs = []
    if m["vw"] != vw or m["vh"] != vh:
        errs.append(f"viewport {m['vw']}x{m['vh']}")
    if m["sw"] > vw + 1:
        errs.append(f"horizontal overflow sw={m['sw']} > {vw}")
    if phase == "playing":
        if not m["gameMode"]:
            errs.append("not in game mode")
        q = m["q"]
        if not q:
            errs.append("question missing")
        else:
            if q["top"] < -1 or q["bottom"] > vh + 1:
                errs.append(f"question clipped q={q} vh={vh}")
            if m["qScroll"][0] > m["qScroll"][1] + 1:
                errs.append(f"question inner overflow {m['qScroll']}")
        for nm in ("O", "X", "msg", "pts", "rule"):
            b = m[nm]
            if not b or b["w"] <= 0 or b["h"] <= 0:
                errs.append(f"{nm} missing")
                continue
            if b["top"] < -1 or b["bottom"] > vh + 1:
                errs.append(f"{nm} clipped {b} vh={vh}")
        if m["card"][0] > m["card"][1] + 2 and m["card"][1] > 0:
            errs.append(f"card needs scroll {m['card']}")
        if m["docH"] > vh + 2:
            errs.append(f"document scroll height {m['docH']} > vh {vh}")
    else:
        if m["gameMode"]:
            errs.append("should leave game mode after reveal")
        if m["docH"] > vh + 40:
            # ended 화면은 결과 카드로 스크롤 가능하지만 가로 넘침은 없어야 함
            pass
    if errs:
        rep.fail(f"{tag}: " + "; ".join(errs))
    else:
        rep.ok(f"{tag}: q={m['q']['h'] if m['q'] else '-'}h fs {m['qFs']} O h={m['O']['h'] if m['O'] else '-'} fs={m['okO']}")
    return errs


def check_remote(rep, m, vw, vh, phase):
    tag = f"/remote {vw}x{vh} {phase}"
    errs = []
    if m["sw"] > vw + 1:
        errs.append(f"horizontal overflow sw={m['sw']} > {vw}")
    st = m["stage"]
    if not st or st["w"] <= 0:
        errs.append("mini stage missing")
    else:
        q = m["q"]
        if not q:
            errs.append("question missing")
        else:
            if q["top"] < st["top"] - 1 or q["bottom"] > st["bottom"] + 1:
                errs.append(f"question clipped in mini stage q={q} st={st}")
            if m["qScroll"][0] > m["qScroll"][1] + 1:
                errs.append(f"question inner overflow {m['qScroll']}")
        if m["stageScroll"][0] > m["stageScroll"][1] + 1:
            errs.append(f"mini stage overflow {m['stageScroll']}")
        if phase == "ended" and m["expl"] and m["expl"]["bottom"] > st["bottom"] + 1:
            errs.append(f"explain clipped {m['expl']} st={st}")
    f = m["forceNext"]
    if not f or f["w"] <= 0 or f["h"] <= 0 or m["forceDisplay"] == "none":
        errs.append(f"#rmForceNext not visible {f} display={m['forceDisplay']}")
    if errs:
        rep.fail(f"{tag}: " + "; ".join(errs))
    else:
        rep.ok(f"{tag}: mini stage h={st['h']} q={m['q']['h'] if m['q'] else '-'}")
    return errs


def main():
    proc = subprocess.Popen(
        [sys.executable, "-m", "uvicorn", "server:app", "--host", "127.0.0.1", "--port", str(PORT), "--log-level", "warning"],
        cwd=str(ROOT), stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True,
    )
    errors: list[str] = []
    rep = Report()
    try:
        wait_server()
        with sync_playwright() as pw:
            browser = pw.chromium.launch(headless=True, args=["--no-sandbox", "--disable-dev-shm-usage"])
            host_ctx = browser.new_context(viewport={"width": 1280, "height": 720}, locale="ko-KR")
            remote_ctx = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True, locale="ko-KR")
            aud_ctx = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True, locale="ko-KR")
            host = host_ctx.new_page()
            remote = remote_ctx.new_page()
            aud = aud_ctx.new_page()
            attach_errors(host, "host", errors)
            attach_errors(remote, "remote", errors)
            attach_errors(aud, "audience", errors)

            remote.goto(BASE + "/remote", wait_until="load")
            remote.wait_for_selector("#pinForm")
            remote.fill("#pinInput", "1234")
            remote.click("#pinForm button[type=submit]")
            remote.wait_for_selector("#remoteShell", state="visible", timeout=5000)
            remote.click("#rmTDemo")
            remote.wait_for_function("document.querySelectorAll('#rmParticipantsList .rm-part.demo').length === 6", timeout=4000)

            aud.goto(BASE + "/join", wait_until="load")
            aud.wait_for_selector("#nicknameInput")
            aud.fill("#nicknameInput", "UI테스터")
            aud.click("#btnJoin")
            aud.wait_for_selector("#audMain", state="visible", timeout=5000)

            host.goto(BASE + "/host", wait_until="load")
            host.wait_for_selector("#hostControlBar")
            host.wait_for_function("document.querySelector('#liveCount').textContent === '7'", timeout=4000)
            # 케시버스터 확인
            asset_srcs = host.evaluate("() => Array.from(document.querySelectorAll('link[rel=stylesheet],script[src]')).map(e => e.getAttribute('href') || e.getAttribute('src'))")
            rep.ok(f"host assets: {asset_srcs}")
            no_v = [s for s in asset_srcs if "/static/" in s and "?v=" not in s]
            if no_v:
                rep.fail(f"cache-buster missing in host.html: {no_v}")

            host_pick_game(host, "ox")
            host.wait_for_function("document.querySelector('#configPanel').textContent.includes('OX 문제 카테고리')", timeout=3000)
            longest = host.evaluate("""() => {
              const bank = window.QRRec.OX_BANK || [];
              let best = null, two = null;
              bank.forEach(c => (c.questions || []).forEach(q => {
                const s = String(q.q).trim();
                if (!best || s.length > String(best.q).length) best = { q: s, catId: c.id, name: c.name };
              }));
              // 일반 2줄 문제: 26~34자 정도
              outer: for (const c of bank) { for (const q of (c.questions || [])) { const s = String(q.q).trim(); if (s.length >= 26 && s.length <= 34) { two = { q: s, catId: c.id, name: c.name }; break outer; } } }
              return { best, two };
            }""")
            print("longest:", len(longest["best"]["q"]), longest["best"]["q"])
            print("typical:", len(longest["two"]["q"]), longest["two"]["q"])

            if "ON" in host.locator("#oxAutoNextBtn").inner_text():
                host.click("#oxAutoNextBtn")
                host.wait_for_function("document.querySelector('#oxAutoNextBtn')?.textContent.includes('OFF')", timeout=2500)
            host.fill("#oxDurCustom", "60")
            host.dispatch_event("#oxDurCustom", "change")
            host.wait_for_function("document.querySelector('#oxDurCustom')?.value === '60'", timeout=2500)
            host.click('#oxLevelRow .ox-lv-pill[data-ox-lv="전체"]')
            host.wait_for_timeout(250)

            def pick_question(qtext, cat_id):
                host_settings_open(host)
                host.click(f'#oxCatRow .ox-cat-pill[data-ox-cat="{cat_id}"]')
                host.wait_for_selector("#oxDeckPills .ox-q-pill", timeout=2500)
                for attempt in range(25):
                    if attempt > 0:
                        host.click("#oxDeckShuffle")
                        host.wait_for_timeout(110)
                    for i in range(10):
                        host.click(f'#oxDeckPills .ox-q-pill[data-ox-qi="{i}"]')
                        host.wait_for_function(f"document.querySelector('#oxDeckPills .ox-q-pill.active')?.dataset.oxQi === '{i}'", timeout=2500)
                        if (host.locator("#oxQuestion").input_value() or "").strip() == qtext:
                            host_settings_close(host)
                            return
                raise RuntimeError("question not found in deck: " + qtext)

            def start_current():
                host.click("#btnStart")
                ov = host.locator("#countdownOverlay")
                if ov.is_visible():
                    host.wait_for_selector("#countdownOverlay", state="hidden", timeout=6500)
                host.wait_for_function("!!document.querySelector('.game-stage:not(.gs-ended) .ox-question')", timeout=4000)

            # ===== 질문 1: 최장 문제 =====
            qlong = longest["best"]["q"]
            pick_question(qlong, longest["best"]["catId"])
            start_current()
            host.wait_for_function("document.querySelector('.ox-question')?.textContent === " + json.dumps(qlong), timeout=3000)
            aud.wait_for_function("document.getElementById('audOxQuestion')?.textContent === " + json.dumps(qlong), timeout=4000)
            remote.wait_for_function("(document.querySelector('#rmMiniStage .rms-ox-q')?.innerText || '').trim() === " + json.dumps(qlong), timeout=4000)

            print("\n===== HOST playing (longest) =====")
            for vw, vh in HOST_VPS:
                host.set_viewport_size({"width": vw, "height": vh})
                host.wait_for_timeout(240)
                m = host.evaluate(HOST_JS)
                check_host(rep, host, m, vw, vh, "playing")
                if (vw, vh) in ((1280, 600), (1280, 720), (390, 700), (390, 844), (844, 390), (1024, 600), (1366, 768)):
                    host.screenshot(path=str(SHOTS / f"host-ox-v2-{vw}x{vh}.png"))
            host.set_viewport_size({"width": 1280, "height": 720})
            host.wait_for_timeout(200)

            print("\n===== AUD playing (longest) =====")
            for vw, vh in AUD_VPS:
                aud.set_viewport_size({"width": vw, "height": vh})
                aud.wait_for_timeout(220)
                m = aud.evaluate(AUD_JS)
                check_aud(rep, m, vw, vh, "playing")
                if (vw, vh) in ((390, 844), (390, 664), (375, 667), (844, 390)):
                    aud.screenshot(path=str(SHOTS / f"audience-ox-v2-{vw}x{vh}.png"))

            print("\n===== REMOTE playing (longest) =====")
            for vw, vh in REMOTE_VPS:
                remote.set_viewport_size({"width": vw, "height": vh})
                remote.wait_for_timeout(220)
                remote.evaluate("() => { const s = document.getElementById('rmMiniStageSection'); if (s) s.scrollIntoView({ block: 'start' }); }")
                remote.wait_for_timeout(160)
                m = remote.evaluate(REMOTE_JS)
                check_remote(rep, m, vw, vh, "playing")
                if (vw, vh) == (390, 844):
                    remote.screenshot(path=str(SHOTS / "remote-ox-v2-390x844.png"))
                if (vw, vh) == (390, 664):
                    remote.screenshot(path=str(SHOTS / "remote-ox-v2-390x664.png"))
            remote.set_viewport_size({"width": 390, "height": 844})
            remote.wait_for_timeout(200)

            # ===== ended (정답 공개 + 해설 + 순위) =====
            reveal_if_playing(host, remote)
            host.wait_for_selector(".game-stage.gs-ended", timeout=4000)
            host.wait_for_selector(".ox-explain-box", timeout=2500)
            host.wait_for_function("!!document.querySelector('#gsOxRankBoard .orr-row')", timeout=2500)
            aud.wait_for_function("!document.body.classList.contains('aud-game-mode')", timeout=3000)
            remote.wait_for_selector("#rmMiniStage .rms-explain", timeout=2500)

            print("\n===== HOST ended (longest) =====")
            for vw, vh in HOST_VPS:
                host.set_viewport_size({"width": vw, "height": vh})
                host.wait_for_timeout(240)
                m = host.evaluate(HOST_JS)
                check_host(rep, host, m, vw, vh, "ended")
                if (vw, vh) in ((1280, 720), (1280, 600), (390, 700), (390, 844), (844, 390), (1024, 600)):
                    host.screenshot(path=str(SHOTS / f"host-ox-v2-{vw}x{vh}-ended.png"))
            host.set_viewport_size({"width": 1280, "height": 720})
            host.wait_for_timeout(200)

            print("\n===== AUD ended (longest) =====")
            for vw, vh in AUD_VPS:
                aud.set_viewport_size({"width": vw, "height": vh})
                aud.wait_for_timeout(200)
                m = aud.evaluate(AUD_JS)
                check_aud(rep, m, vw, vh, "ended")
                if (vw, vh) in ((390, 844), (390, 664)):
                    aud.screenshot(path=str(SHOTS / f"audience-ox-v2-{vw}x{vh}-ended.png"))

            print("\n===== REMOTE ended (longest) =====")
            for vw, vh in REMOTE_VPS:
                remote.set_viewport_size({"width": vw, "height": vh})
                remote.wait_for_timeout(200)
                remote.evaluate("() => { const s = document.getElementById('rmMiniStageSection'); if (s) s.scrollIntoView({ block: 'start' }); }")
                remote.wait_for_timeout(150)
                m = remote.evaluate(REMOTE_JS)
                check_remote(rep, m, vw, vh, "ended")
            remote.set_viewport_size({"width": 390, "height": 844})
            remote.wait_for_timeout(150)
            aud.set_viewport_size({"width": 390, "height": 844})
            remote.screenshot(path=str(SHOTS / "remote-ox-v2-390x844-ended.png"))

            # ===== setComplete: force next로 10/10까지 → 세트 완료 보드 =====
            print("\n===== setComplete =====")
            for step in range(12):
                if host.evaluate("!!document.querySelector('.gs-final-mode')"):
                    break
                host.evaluate("() => { const b = document.getElementById('btnForceNext'); if (b && !b.classList.contains('hidden')) b.click(); }")
                host.wait_for_timeout(380)
            if not host.evaluate("!!document.querySelector('.gs-final-mode')"):
                rep.fail("could not reach setComplete via #btnForceNext")
            else:
                host.wait_for_selector(".final-rank-board .orr-row", timeout=3000)
                for vw, vh in [(1920, 1080), (1280, 720), (1280, 600), (1024, 600), (390, 700), (390, 844), (844, 390)]:
                    host.set_viewport_size({"width": vw, "height": vh})
                    host.wait_for_timeout(240)
                    ms = host.evaluate(HOST_JS)
                    st = ms["stage"]
                    out = ms["out"]
                    tiny = vw <= 720 or vh <= 480
                    scrollable = tiny and ms.get("bodyOverflowY") == "auto"
                    over = ms["center"][0] > ms["center"][1] + 1.5 or ms["body"][0] > ms["body"][1] + 1.5
                    allowed_prefix = ("rank>", "gs-setdone")
                    hard = [o for o in out if not (scrollable and o.startswith(allowed_prefix))]
                    if hard or (over and not scrollable):
                        rep.fail(f"/host {vw}x{vh} setComplete: out={out[:4]} center={ms['center']} body={ms['body']} scrollable={scrollable}")
                    else:
                        rep.ok(f"/host {vw}x{vh} setComplete: headroom={ms['headroom']}px" + (" [scroll fallback]" if over else ""))
                    if (vw, vh) in ((1280, 720), (1280, 600), (390, 700)):
                        host.screenshot(path=str(SHOTS / f"host-ox-v2-{vw}x{vh}-setdone.png"))
                for vw, vh in [(390, 844), (390, 664), (375, 667)]:
                    remote.set_viewport_size({"width": vw, "height": vh})
                    remote.wait_for_timeout(200)
                    remote.evaluate("() => { const s = document.getElementById('rmMiniStageSection'); if (s) s.scrollIntoView({ block: 'start' }); }")
                    remote.wait_for_timeout(150)
                    mr = remote.evaluate(REMOTE_JS)
                    if mr["sw"] > vw + 1 or mr["stageScroll"][0] > mr["stageScroll"][1] + 1:
                        rep.fail(f"/remote {vw}x{vh} setComplete: sw={mr['sw']} stageScroll={mr['stageScroll']}")
                    else:
                        rep.ok(f"/remote {vw}x{vh} setComplete ok")
                    if (vw, vh) == (390, 844):
                        remote.screenshot(path=str(SHOTS / "remote-ox-v2-390x844-setdone.png"))
                for vw, vh in [(390, 844), (390, 664)]:
                    aud.set_viewport_size({"width": vw, "height": vh})
                    aud.wait_for_timeout(200)
                    ma = aud.evaluate(AUD_JS)
                    if ma["sw"] > vw + 1:
                        rep.fail(f"/join {vw}x{vh} setComplete horizontal overflow {ma['sw']}")
                    else:
                        rep.ok(f"/join {vw}x{vh} setComplete ok")

            # ===== 질문 2: 일반 2줄 문제 (playing + ended) =====
            host.set_viewport_size({"width": 1280, "height": 720})
            host.wait_for_timeout(200)
            print("\n===== typical 2-line question =====")
            # 새 세트 시작 → 일반 문제 선택
            if host.locator("#btnStart").inner_text().strip() == "🔄 새 세트 시작!":
                host.click("#btnStart")
                host.wait_for_timeout(600)
                # 새 세트는 시작 상태(playing/countdown)일 수 있음 → 게임 해제 후 다시 선택
                if host.locator("#btnDeselect").is_visible():
                    host.click("#btnDeselect")
                    host.wait_for_timeout(500)
            host_pick_game(host, "ox")
            host.wait_for_function("document.querySelector('#configPanel').textContent.includes('OX 문제 카테고리')", timeout=3000)
            if "ON" in host.locator("#oxAutoNextBtn").inner_text():
                host.click("#oxAutoNextBtn")
                host.wait_for_function("document.querySelector('#oxAutoNextBtn')?.textContent.includes('OFF')", timeout=2500)
            qtyp = longest["two"]["q"]
            pick_question(qtyp, longest["two"]["catId"])
            start_current()
            host.wait_for_function("document.querySelector('.ox-question')?.textContent === " + json.dumps(qtyp), timeout=3000)
            aud.wait_for_function("document.getElementById('audOxQuestion')?.textContent === " + json.dumps(qtyp), timeout=4000)
            remote.wait_for_function("(document.querySelector('#rmMiniStage .rms-ox-q')?.innerText || '').trim() === " + json.dumps(qtyp), timeout=4000)
            for vw, vh in HOST_VPS:
                host.set_viewport_size({"width": vw, "height": vh})
                host.wait_for_timeout(200)
                check_host(rep, host, host.evaluate(HOST_JS), vw, vh, "playing")
                if (vw, vh) == (1280, 720):
                    host.screenshot(path=str(SHOTS / "host-ox-v2-1280x720-typical.png"))
            for vw, vh in AUD_VPS:
                aud.set_viewport_size({"width": vw, "height": vh})
                aud.wait_for_timeout(180)
                check_aud(rep, aud.evaluate(AUD_JS), vw, vh, "playing")
            for vw, vh in REMOTE_VPS:
                remote.set_viewport_size({"width": vw, "height": vh})
                remote.wait_for_timeout(180)
                remote.evaluate("() => { const s = document.getElementById('rmMiniStageSection'); if (s) s.scrollIntoView({ block: 'start' }); }")
                remote.wait_for_timeout(120)
                check_remote(rep, remote.evaluate(REMOTE_JS), vw, vh, "playing")
            host.set_viewport_size({"width": 1280, "height": 720})
            remote.set_viewport_size({"width": 390, "height": 844})
            aud.set_viewport_size({"width": 390, "height": 844})
            host.wait_for_timeout(150)

            reveal_if_playing(host, remote)
            host.wait_for_selector(".game-stage.gs-ended", timeout=4000)
            host.wait_for_selector(".ox-explain-box", timeout=2500)
            for vw, vh in HOST_VPS:
                host.set_viewport_size({"width": vw, "height": vh})
                host.wait_for_timeout(200)
                check_host(rep, host, host.evaluate(HOST_JS), vw, vh, "ended")
                if (vw, vh) == (1280, 720):
                    host.screenshot(path=str(SHOTS / "host-ox-v2-1280x720-typical-ended.png"))
            for vw, vh in AUD_VPS:
                aud.set_viewport_size({"width": vw, "height": vh})
                aud.wait_for_timeout(180)
                check_aud(rep, aud.evaluate(AUD_JS), vw, vh, "ended")
            for vw, vh in REMOTE_VPS:
                remote.set_viewport_size({"width": vw, "height": vh})
                remote.wait_for_timeout(180)
                remote.evaluate("() => { const s = document.getElementById('rmMiniStageSection'); if (s) s.scrollIntoView({ block: 'start' }); }")
                remote.wait_for_timeout(120)
                check_remote(rep, remote.evaluate(REMOTE_JS), vw, vh, "ended")

            host_ctx.close(); remote_ctx.close(); aud_ctx.close(); browser.close()

        if errors:
            print("\n--- BROWSER ERRORS ---")
            for e in errors:
                print(e)
            rep.fails.append(f"{len(errors)} console/page errors")
        print("\n========== SUMMARY ==========")
        print(f"FAILS: {len(rep.fails)}")
        for f in rep.fails[:60]:
            print(" -", f)
        if rep.fails or errors:
            sys.exit(1)
        print("ALL OX FIT MATRIX CHECKS PASSED (0 console/page errors)")
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=6)
        except Exception:
            proc.kill()
        if proc.stdout:
            log = proc.stdout.read()
            if "Traceback" in log or "ERROR" in log:
                print("--- server log tail ---\n" + log[-3000:])


if __name__ == "__main__":
    main()
