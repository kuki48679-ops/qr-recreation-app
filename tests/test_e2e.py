#!/usr/bin/env python3
"""End-to-end verification for 🎮 MC 송명인 QR 레크리에이션.

Starts a real uvicorn server in a subprocess, exercises HTTP & WebSocket flows,
all 15 games, 3-second countdown, balloon seconds, decibel Top 5, lotto lucky draw,
demo participants, MC remote (PIN), chat/board, score-free results, and cleans the server up afterwards.
"""
from __future__ import annotations

import asyncio
import json
import os
import subprocess
import sys
import time
import urllib.parse
import urllib.request
import uuid
from pathlib import Path

import websockets

ROOT = Path(__file__).resolve().parent.parent
PORT = int(os.environ.get("TEST_PORT", "8791"))
BASE = f"http://127.0.0.1:{PORT}"
WS_BASE = f"ws://127.0.0.1:{PORT}/ws"
# 🔤 초성 10문제 자동 진행 전용 두 번째 테스트 서버 (짧은 자동 넘김 지연으로 10문제 완주를 빠르게 검증)
PORT2 = int(os.environ.get("TEST_PORT2", "8792"))
BASE2 = f"http://127.0.0.1:{PORT2}"
WS_BASE2 = f"ws://127.0.0.1:{PORT2}/ws"
E2E_PART = os.environ.get("E2E_PART", "all").strip().lower()  # all | main | chosung_auto


class WSClient:
    def __init__(self, role: str, pin: str | None = None, ws_base: str | None = None):
        self.role = role
        self.pin = pin
        self.ws_base = ws_base or WS_BASE
        self.st: dict | None = None
        self.history: list[dict] = []
        self.events: list[dict] = []
        self._pending: dict[str, asyncio.Future] = {}
        self._n = 0
        self.ws = None
        self.task = None

    async def __aenter__(self):
        url = f"{self.ws_base}?role={self.role}"
        if self.pin is not None:
            url += f"&pin={self.pin}"
        self.ws = await websockets.connect(url, max_size=8 * 1024 * 1024, ping_interval=None)
        self.task = asyncio.create_task(self._recv())
        return self

    async def __aexit__(self, *args):
        try:
            await self.ws.close()
        except Exception:
            pass
        if self.task:
            self.task.cancel()

    async def _recv(self):
        try:
            async for raw in self.ws:
                try:
                    msg = json.loads(raw)
                except Exception:
                    continue
                mtype = msg.get("type")
                if mtype == "ping":
                    try:
                        await self.ws.send(json.dumps({"type": "pong"}))
                    except Exception:
                        pass
                    continue
                if mtype == "ack" and msg.get("reqId") in self._pending:
                    fut = self._pending.pop(msg["reqId"])
                    if not fut.done():
                        fut.set_result(msg)
                elif mtype in ("host:state", "public:state"):
                    self.st = msg
                    rd = msg.get("round") or {}
                    self.history.append({
                        "activeGame": msg.get("activeGame"), "phase": msg.get("phase"),
                        "deckPos": rd.get("deckPos"), "startedAt": rd.get("startedAt"),
                        "revealed": rd.get("revealed"), "serverTime": msg.get("serverTime"),
                    })
                else:
                    self.events.append(msg)
        except Exception:
            pass

    async def rpc(self, mtype: str, timeout: float = 6.0, **payload):
        self._n += 1
        rid = f"r{self._n}-{uuid.uuid4().hex[:6]}"
        fut = asyncio.get_event_loop().create_future()
        self._pending[rid] = fut
        await self.ws.send(json.dumps({**payload, "type": mtype, "reqId": rid}, ensure_ascii=False))
        return await asyncio.wait_for(fut, timeout)

    async def wait_state(self, pred, timeout: float = 8.0, label: str = "") -> dict:
        end = time.monotonic() + timeout
        last = None
        while time.monotonic() < end:
            if self.st is not None:
                last = self.st
                if pred(self.st):
                    return self.st
            await asyncio.sleep(0.035)
        phase = last.get("phase") if last else None
        game = last.get("activeGame") if last else None
        rd = (last or {}).get("round") or {}
        raise AssertionError(
            f"state wait timed out ({label}) phase={phase} game={game} deckPos={rd.get('deckPos')} "
            f"deckTotal={rd.get('deckTotal')} revealed={rd.get('revealed')} setComplete={rd.get('setComplete')}"
        )

    async def wait_event(self, pred, timeout: float = 6.0, label: str = "") -> dict:
        end = time.monotonic() + timeout
        while time.monotonic() < end:
            for ev in reversed(self.events):
                if pred(ev):
                    return ev
            await asyncio.sleep(0.05)
        raise AssertionError(f"event wait timed out ({label})")

    def now(self) -> int:
        assert self.st
        return int(self.st["serverTime"] + (time.time() * 1000 - self.st["serverTime"]) * 0)  # placeholder


def http_get(path: str) -> tuple[int, str, bytes]:
    with urllib.request.urlopen(BASE + path, timeout=5) as resp:
        return resp.status, resp.headers.get("content-type", ""), resp.read()


def assert_true(cond, msg):
    if not cond:
        raise AssertionError(msg)


async def run_tests():
    # ---------------------------------------------------------------- 1. HTTP routes
    print("1) HTTP routes & QR ...")
    for path, contains in [
        ("/", b"<html"),
        ("/join", b"<html"),
        ("/host", b"<html"),
        ("/remote", b"<html"),
    ]:
        status, ctype, body = http_get(path)
        assert_true(status == 200 and "text/html" in ctype and contains in body.lower(), f"GET {path} failed: {status} {ctype}")
    status, _, body = http_get("/api/health")
    health = json.loads(body)
    assert_true(status == 200 and health["ok"] and health["games"] == 15, f"health failed: {health}")
    assert_true(health.get("autoNextDelayMs") == 5000, f"health autoNextDelayMs should be 5000: {health}")
    status, _, body = http_get("/api/games")
    games_api = json.loads(body)["games"]
    assert_true(games_api[0]["key"] == "clicker" and games_api[0]["name"] == "터치터치", f"clicker rename failed: {games_api[0]}")
    assert_true(all(g["name"] != "광클 배틀" for g in games_api), "old clicker name still present")
    status, ctype, body = http_get("/api/qr.png?text=" + urllib.parse.quote("https://example.com/join"))
    assert_true(status == 200 and ctype.startswith("image/png") and len(body) > 500, "QR endpoint failed")
    print("   OK: /, /join, /host, /remote, /api/health (15 games), /api/qr.png, 터치터치 rename")

    # ---------------------------------------------------------------- 2. Remote PIN gate
    print("2) Remote PIN protection ...")
    raw = await websockets.connect(f"{WS_BASE}?role=remote&pin=9999", ping_interval=None)
    first = json.loads(await asyncio.wait_for(raw.recv(), 3))
    assert_true(first.get("type") == "remote:auth" and first.get("ok") is False, f"wrong PIN not rejected: {first}")
    try:
        await asyncio.wait_for(raw.wait_closed(), 3)
    except Exception:
        pass
    assert_true(getattr(raw, "close_code", None) in (4401, 1000, None), f"unexpected close code {getattr(raw, 'close_code', None)}")
    print("   OK: wrong PIN rejected with remote:auth ok=false")

    async with WSClient("host") as host, WSClient("remote", "1234") as remote, WSClient("audience") as aud:
        await host.wait_state(lambda s: True, label="host initial")
        await remote.wait_state(lambda s: True, label="remote initial")
        await asyncio.sleep(0.25)
        assert_true(any(e.get("type") == "remote:auth" and e.get("ok") for e in remote.events), "remote correct PIN auth failed")

        # ------------------------------------------------------------ 3. Join real player
        print("3) Player join + draw number ...")
        client_id = "test-client-" + uuid.uuid4().hex[:8]
        res = await aud.rpc("player:join", clientId=client_id, nickname="테스터", team="auto")
        assert_true(res.get("ok"), f"join failed: {res}")
        player0 = res["player"]
        assert_true(player0["name"] == "테스터" and player0.get("drawNumber", 0) >= 1, f"bad join player: {player0}")
        assert_true("score" not in player0, f"cumulative score should be removed from player: {player0}")
        await host.wait_state(lambda s: any(p["id"] == client_id for p in s["players"]), label="host sees real player")
        await aud.wait_state(lambda s: s["phase"] in ("idle", "countdown", "playing", "ended"), label="aud initial state")
        await aud.wait_state(lambda s: bool(s.get("me")) and s["me"]["id"] == client_id, label="aud me present")
        assert_true("players" not in aud.st and "oxPoints" not in aud.st and "leaderboard" not in aud.st,
                    "slim public state should not carry full players/points/leaderboard")
        assert_true("score" not in aud.st["me"], "me should not expose cumulative score")
        await asyncio.sleep(0.25)
        print(f"   OK: joined as {player0['name']} · lotto ball #{player0['drawNumber']}")

        # ------------------------------------------------------------ 4. Remote → host sync
        print("4) Remote control sync (title, config, UI toggles, mode, chat, board) ...")
        r = await remote.rpc("room:title", title="테스트 무대")
        assert_true(r["ok"], r)
        await host.wait_state(lambda s: s["title"] == "테스트 무대", label="title sync")
        r = await remote.rpc("room:config", winnerCount=2, excludeWinners=True)
        assert_true(r["ok"], r)
        await host.wait_state(lambda s: s["config"]["winnerCount"] == 2 and s["config"]["excludeWinners"] is True, label="config sync")
        await remote.rpc("room:config", winnerCount=1, excludeWinners=False)
        await host.wait_state(lambda s: s["config"]["winnerCount"] == 1 and s["config"]["excludeWinners"] is False, label="config restore")

        # UI toggles
        for key, value in [("stageOnly", True), ("qrBig", True), ("freeBoard", True), ("danmakuOn", False), ("soundOn", False)]:
            r = await remote.rpc("stage:ui", **{key: value})
            assert_true(r["ok"], r)
            await host.wait_state(lambda s, k=key, v=value: s["ui"][k] == v, label=f"ui {key}")
        seq_before = host.st["ui"]["clearDanmakuSeq"]
        r = await remote.rpc("stage:ui", clearDanmaku=True)
        assert_true(r["ok"] and r["ui"]["clearDanmakuSeq"] == seq_before + 1, r)
        await host.wait_state(lambda s: s["ui"]["clearDanmakuSeq"] == seq_before + 1, label="clear danmaku seq")
        for key, value in [("stageOnly", False), ("qrBig", False), ("freeBoard", False), ("danmakuOn", True), ("soundOn", True)]:
            await remote.rpc("stage:ui", **{key: value})
        await host.wait_state(lambda s: not s["ui"]["stageOnly"] and not s["ui"]["qrBig"] and not s["ui"]["freeBoard"] and s["ui"]["danmakuOn"] and s["ui"]["soundOn"], label="ui restore")

        await remote.rpc("room:mode", mode="team")
        await host.wait_state(lambda s: s["mode"] == "team", label="team mode")
        await aud.wait_state(lambda s: s["mode"] == "team", label="public team mode")
        await remote.rpc("room:mode", mode="individual")
        await host.wait_state(lambda s: s["mode"] == "individual", label="individual mode")

        r = await aud.rpc("chat:send", text="안녕하세요! 🎉", emoji=False)
        assert_true(r["ok"], r)
        ev = await host.wait_event(lambda e: e.get("type") == "chat:message" and e.get("text") == "안녕하세요! 🎉", label="chat event")
        assert_true(ev["name"] == "테스터", f"chat name wrong: {ev}")
        r = await aud.rpc("board:post", text="자유 보드 화이팅!")
        assert_true(r["ok"], r)
        ev = await host.wait_event(lambda e: e.get("type") == "board:new" and e.get("text") == "자유 보드 화이팅!", label="board event")
        await host.wait_state(lambda s: any(m.get("text") == "자유 보드 화이팅!" for m in s.get("boardMessages", [])), label="board state")
        print("   OK: title/config/UI/mode/chat/board synced to /host and /join")

        # ------------------------------------------------------------ 5. 3-second countdown + input block
        print("5) 3-second synchronized countdown + input blocking ...")
        r = await remote.rpc("game:select", game="clicker")
        assert_true(r["ok"], r)
        await host.wait_state(lambda s: s["activeGame"] == "clicker" and s["phase"] == "idle", label="select clicker")
        await aud.wait_state(lambda s: s["activeGame"] == "clicker" and s["phase"] == "idle", label="aud select clicker")
        r = await remote.rpc("game:start", game="clicker", config={"duration": 10})
        assert_true(r["ok"], r)
        hst = await host.wait_state(lambda s: s["activeGame"] == "clicker" and s["phase"] == "countdown", timeout=2, label="countdown start")
        cd_rem = hst["countdownEndsAt"] - hst["serverTime"]
        assert_true(0 < cd_rem <= 3000, f"countdown remaining unreasonable: {cd_rem}")
        ast = await aud.wait_state(lambda s: s["activeGame"] == "clicker" and s["phase"] == "countdown", timeout=2, label="aud countdown")
        assert_true(ast["phase"] == "countdown", "audience missing countdown phase")
        r = await aud.rpc("game:action", action={"type": "click"})
        assert_true(r["ok"] is False and "카운트다운" in r.get("message", ""), f"input not blocked during countdown: {r}")
        t0 = time.monotonic()
        hst = await host.wait_state(lambda s: s["activeGame"] == "clicker" and s["phase"] == "playing", timeout=5, label="countdown -> playing")
        elapsed_to_playing = time.monotonic() - t0
        assert_true(elapsed_to_playing >= 1.8, f"countdown too short? {elapsed_to_playing:.2f}s")
        for _ in range(3):
            r = await aud.rpc("game:action", action={"type": "click"})
            assert_true(r["ok"], r)
        await host.wait_state(lambda s: s["round"]["key"] == "clicker" and any(x["clientId"] == client_id and x["count"] == 3 for x in s["round"]["rows"]), label="clicks counted")
        await aud.wait_state(lambda s: s["phase"] == "playing" and (s.get("my") or {}).get("count") == 3, label="aud sees click count")
        r = await remote.rpc("game:control", action="finish")
        assert_true(r["ok"], r)
        hst = await host.wait_state(lambda s: s["phase"] == "ended", label="clicker ended")
        wins = hst["round"]["winners"]
        assert_true(len(wins) == 1 and wins[0]["clientId"] == client_id and wins[0].get("count") == 3 and "points" not in wins[0],
                    f"clicker winner wrong: {wins}")
        assert_true("leaderboard" not in hst and all("score" not in p for p in hst["players"]),
                    "host state should not carry cumulative scores after clicker")
        # reset controls
        await aud.wait_state(lambda s: s["phase"] == "ended", label="aud ended")
        aud_row = (aud.st.get("my") or {}).get("standing")
        assert_true(
            isinstance(aud_row, dict) and aud_row["clientId"] == client_id
            and aud_row["rank"] == 1 and aud_row.get("count") == 3 and aud_row["extra"] == "3회"
            and aud.st["round"].get("standingTotal") == 1 and "standings" not in aud.st["round"],
            f"clicker public own standing wrong: {aud_row}",
        )
        r = await remote.rpc("game:winners:reset")
        assert_true(r["ok"], r)
        await host.wait_state(lambda s: s["drawnCount"] == 0, label="winners reset")
        r = await remote.rpc("score:reset")
        assert_true(r.get("ok") is False, f"score:reset should no longer exist: {r}")
        print(f"   OK: countdown→playing ({elapsed_to_playing:.2f}s wait left), input rejected in countdown, clicks=3, no cumulative score, reset controls verified")

        # 터치터치(clicker) duration: 10/30 presets + custom 5~180s (clamped)
        async def clicker_duration_case(cfg_duration: int, expected: int):
            rr = await remote.rpc("game:start", game="clicker", config={"duration": cfg_duration})
            assert_true(rr["ok"], f"clicker start {cfg_duration} failed: {rr}")
            hs = await host.wait_state(lambda s: s["activeGame"] == "clicker" and s["phase"] == "playing", timeout=5, label=f"clicker {cfg_duration} playing")
            rd = hs["round"]
            assert_true(rd["duration"] == expected and abs((rd["endsAt"] - rd["startedAt"]) - expected * 1000) < 50,
                        f"clicker duration {cfg_duration} -> {rd['duration']} timing wrong (expected {expected})")
            rr = await remote.rpc("game:control", action="finish")
            assert_true(rr["ok"], rr)
            await host.wait_state(lambda s: s["activeGame"] == "clicker" and s["phase"] == "ended", timeout=4, label=f"clicker {cfg_duration} ended")
        await clicker_duration_case(30, 30)
        await clicker_duration_case(5, 5)
        await clicker_duration_case(999, 180)
        print("   OK: 터치터치 duration presets/custom — 30초, 5초(하한), 999→180초(상한) verified")

        # 터치터치(clicker): 999 터치 제한 해제(1,200회+) + 난이도(하/중/상, 기본 중) 동기화 + 폭탄 페널티
        print("5b) 터치터치 — 999 제한 해제(1,200회) + 난이도(하/중/상) + 폭탄 페널티 ...")
        await remote.rpc("game:select", game="clicker")
        await host.wait_state(lambda s: s["activeGame"] == "clicker" and s["phase"] == "idle", label="clicker cap idle")
        r = await remote.rpc("game:start", game="clicker", config={"duration": 30})
        assert_true(r["ok"], r)
        hst = await host.wait_state(lambda s: s["activeGame"] == "clicker" and s["phase"] == "playing", timeout=6, label="clicker cap playing")
        assert_true(hst["round"].get("clickerDifficulty") == "중", f"default clickerDifficulty should be 중: {hst['round'].get('clickerDifficulty')}")
        await aud.wait_state(lambda s: s["activeGame"] == "clicker" and s["phase"] == "playing" and (s.get("round") or {}).get("clickerDifficulty") == "중", timeout=2, label="aud clicker default difficulty")
        for _ in range(1200):
            r = await aud.rpc("game:action", action={"type": "click"})
            assert_true(r["ok"], r)
        assert_true(r["count"] == 1200, f"clicker count should pass 999 freely: {r}")
        hst = await host.wait_state(lambda s: s["round"]["key"] == "clicker" and any(x["clientId"] == client_id and x["count"] == 1200 for x in s["round"]["rows"]), timeout=4, label="clicker 1200 counts on host")
        await aud.wait_state(lambda s: (s.get("my") or {}).get("count") == 1200, timeout=2, label="aud sees 1200 counts")
        # 폭탄 페널티(-2) 후에도 상한 없이 계속 증가
        r = await aud.rpc("game:action", action={"type": "penalty", "amount": 2})
        assert_true(r["ok"] and r["count"] == 1198, f"clicker penalty wrong: {r}")
        r = await aud.rpc("game:action", action={"type": "penalty", "amount": 99})
        assert_true(r["ok"] and r["count"] == 1195, f"penalty amount should clamp to 1..3: {r}")
        for _ in range(5):
            r = await aud.rpc("game:action", action={"type": "click"})
        assert_true(r["ok"] and r["count"] == 1200, f"clicker should keep counting after penalty: {r}")
        r = await remote.rpc("game:control", action="finish")
        assert_true(r["ok"], r)
        hst = await host.wait_state(lambda s: s["phase"] == "ended" and s["activeGame"] == "clicker", timeout=4, label="clicker cap ended")
        wins = hst["round"].get("winners") or []
        assert_true(len(wins) == 1 and wins[0].get("count") == 1200, f"clicker 1200 winner count wrong: {wins}")

        async def clicker_diff_case(cfg, expected):
            rr = await remote.rpc("game:start", game="clicker", config={"duration": 10, **cfg})
            assert_true(rr["ok"], f"clicker diff start {cfg} failed: {rr}")
            hs = await host.wait_state(lambda s: s["activeGame"] == "clicker" and s["phase"] == "countdown" and (s.get("round") or {}).get("clickerDifficulty") == expected, timeout=2, label=f"clicker diff {cfg} host")
            assert_true(hs["round"].get("clickerDifficulty") == expected, f"host clickerDifficulty wrong for {cfg}: {hs['round'].get('clickerDifficulty')}")
            await aud.wait_state(lambda s: s["activeGame"] == "clicker" and s["phase"] == "countdown" and (s.get("round") or {}).get("clickerDifficulty") == expected, timeout=2, label=f"clicker diff {cfg} aud")
            rr = await remote.rpc("game:control", action="finish")
            assert_true(rr["ok"], rr)
            await host.wait_state(lambda s: s["phase"] == "ended", timeout=2, label=f"clicker diff {cfg} ended")
        await clicker_diff_case({"clickerDifficulty": "하"}, "하")
        await clicker_diff_case({"clickerDifficulty": "상"}, "상")
        await clicker_diff_case({"clickerDifficulty": "알수없음"}, "중")
        await clicker_diff_case({}, "중")
        print("   OK: 터치터치 999 제한 해제(1,200회·폭탄 후 재증가), 난이도 하/중/상 + 기본·알수없음→중 동기화 verified")

        # 🎨 색깔 눈치 게임(stroop): 난이도 하/중/상 + 완주 + 페널티 계산
        print("5c) 🎨 색깔 눈치 게임 — 난이도 하(4색·6문제·30초)/중(6색·8문제·25초)/상(8색·10문제·22초) ...")
        async def latest_stroop_challenge(timeout: float = 3.0) -> dict:
            end = time.monotonic() + timeout
            while time.monotonic() < end:
                chs = [e for e in aud.events if e.get("type") == "private:challenge" and e.get("game") == "stroop" and not e.get("finished")]
                if chs:
                    # wait until a challenge with a fresh index arrives (previous one is popped below)
                    ch = chs[-1]
                    aud.events.remove(ch)
                    return ch
                await asyncio.sleep(0.02)
            raise AssertionError("stroop challenge event timed out")

        await remote.rpc("game:select", game="stroop")
        await host.wait_state(lambda s: s["activeGame"] == "stroop" and s["phase"] == "idle", label="stroop difficulty idle")

        async def stroop_diff_case(diff, exp_colors, exp_total, exp_dur_s, exp_penalty_ms):
            rr = await remote.rpc("game:start", game="stroop", config={"stroopDifficulty": diff})
            assert_true(rr["ok"], f"stroop {diff} start failed: {rr}")
            hs = await host.wait_state(lambda s: s["activeGame"] == "stroop" and s["phase"] == "playing", timeout=5, label=f"stroop {diff} playing")
            rd = hs["round"]
            assert_true(rd.get("stroopDifficulty") == diff and rd.get("total") == exp_total and rd.get("penaltyMs") == exp_penalty_ms,
                        f"stroop {diff} round meta wrong: diff={rd.get('stroopDifficulty')} total={rd.get('total')} pen={rd.get('penaltyMs')}")
            assert_true(abs((rd["endsAt"] - rd["startedAt"]) - exp_dur_s * 1000) < 50, f"stroop {diff} duration wrong: {rd['endsAt'] - rd['startedAt']}")
            ast = await aud.wait_state(lambda s: s["activeGame"] == "stroop" and s["phase"] == "playing" and (s.get("round") or {}).get("stroopDifficulty") == diff, timeout=3, label=f"stroop {diff} audience")
            assert_true(ast["round"].get("total") == exp_total and ast["round"].get("penaltyMs") == exp_penalty_ms, f"audience stroop meta wrong: {ast['round']}")
            # 소탄 슬림 공유 payload에는 seq/정답이 누설되지 않는다
            assert_true("seq" not in ast["round"] and "word" not in ast["round"], f"slim audience payload leaked stroop seq: {list(ast['round'].keys())}")
            # 1문제 일부러 틀리고 나머지 전부 맞히며 완주
            ch = await latest_stroop_challenge()
            assert_true(len(ch.get("colors") or []) == exp_colors and ch.get("total") == exp_total and ch.get("difficulty") == diff,
                        f"stroop {diff} challenge wrong: colors={len(ch.get('colors') or [])} total={ch.get('total')} diff={ch.get('difficulty')}")
            assert_true(ch.get("penaltyMs") == exp_penalty_ms, f"challenge penaltyMs wrong: {ch}")
            orders = [tuple(c["id"] for c in ch["colors"])]
            ink_label = next(c["label"] for c in ch["colors"] if c["id"] == ch["colorId"])
            if diff == "중":
                assert_true(ch["word"] != ink_label, f"중 mode must always be a Stroop mismatch: word={ch['word']} ink={ink_label}")
            wrong_id = next(c["id"] for c in ch["colors"] if c["id"] != ch["colorId"])
            r = await aud.rpc("game:action", action={"type": "color", "index": ch["index"], "colorId": wrong_id})
            assert_true(r["ok"] and r.get("correct") is False and r.get("wrong") == 1, f"stroop {diff} wrong answer should count wrong: {r}")
            # 같은 문제를 다시 시도 — 이제 정답을 계속 눌러 완주
            for step in range(exp_total):
                r = await aud.rpc("game:action", action={"type": "color", "index": ch["index"], "colorId": ch["colorId"]})
                assert_true(r["ok"] and r.get("correct") is True and r.get("progress") == step + 1, f"stroop {diff} correct answer rejected at {step}: {r}")
                if r.get("finished"):
                    break
                ch = await latest_stroop_challenge()
                orders.append(tuple(c["id"] for c in ch["colors"]))
            assert_true(r.get("finished") is True and r.get("progress") == exp_total, f"stroop {diff} did not finish all {exp_total}: {r}")
            hs = await host.wait_state(lambda s: s["phase"] == "ended" and s["activeGame"] == "stroop", timeout=4, label=f"stroop {diff} auto ended")
            wr = hs["round"]["winners"]
            assert_true(wr and wr[0]["clientId"] == client_id and wr[0]["progress"] == exp_total and wr[0]["wrong"] == 1, f"stroop {diff} winner wrong: {wr}")
            # 오답 1개 → 페널티가 난이도별 0.5 / 1 / 2초 반영
            assert_true(wr[0]["finishMs"] >= exp_penalty_ms - 200, f"stroop {diff} penalty not applied: finishMs={wr[0]['finishMs']}")
            if diff == "상":
                assert_true(len(set(orders)) >= 2, f"상 mode should shuffle button order across questions: {orders[:3]}")
            print(f"   OK: 색깔 눈치 {diff} — {exp_colors}색 · {exp_total}문제 · {exp_dur_s}초 · 오답 +{exp_penalty_ms / 1000}초 · 완주 {wr[0]['finishMs'] / 1000:.2f}초")
            await remote.rpc("game:winners:reset")
            await host.wait_state(lambda s: s["drawnCount"] == 0, label=f"stroop {diff} winners reset")

        await stroop_diff_case("하", 4, 6, 30, 500)
        await stroop_diff_case("상", 8, 10, 22, 2000)
        await stroop_diff_case("중", 6, 8, 25, 1000)
        # 알 수 없는 값은 기본 중으로 정규화
        rr = await remote.rpc("game:start", game="stroop", config={"stroopDifficulty": "아무값"})
        assert_true(rr["ok"], rr)
        hs = await host.wait_state(lambda s: s["activeGame"] == "stroop" and s["phase"] == "playing" and s["round"].get("stroopDifficulty") == "중", timeout=5, label="stroop unknown->중")
        assert_true(hs["round"]["total"] == 8, "unknown stroop difficulty should default to 중 8문제")
        await remote.rpc("game:control", action="finish")
        await host.wait_state(lambda s: s["phase"] == "ended", timeout=3, label="stroop unknown ended")
        print("   OK: 색깔 눈치 난이도 동기화(/host·/remote·/join) · 알수없음→중 · 슬림 관객 payload 유지 verified")

        # ------------------------------------------------------------ 6. Real player mechanics
        print("6) Real-player mechanics (OX, 초성, 눈감고 10초, 풍선 pop & timer expiry, 데시벨 mic/fallback) ...")
        # OX
        await remote.rpc("game:select", game="ox")
        await host.wait_state(lambda s: s["activeGame"] == "ox" and s["phase"] == "idle", label="ox idle")
        ox_cfg = {
            "question": "대한민국의 수도는 서울이다.", "answer": "O",
            "explain": "서울은 대한민국의 수도예요.",
            "category": "🧠 생활·상식", "deckPos": 3, "deckTotal": 10,
        }
        r = await remote.rpc("game:start", game="ox", config=ox_cfg)
        assert_true(r["ok"], r)
        hst = await host.wait_state(lambda s: s["activeGame"] == "ox" and s["phase"] == "playing", timeout=5, label="ox playing")
        hr = hst["round"]
        assert_true(hr.get("explain") == ox_cfg["explain"] and hr.get("category") == ox_cfg["category"]
                    and hr.get("deckPos") == 3 and hr.get("deckTotal") == 10, f"ox deck/explain meta missing on host snapshot: {hr}")
        await aud.wait_state(lambda s: s["activeGame"] == "ox" and s["phase"] == "playing" and s["round"].get("deckPos") == 3, label="ox public playing")
        assert_true(aud.st["round"].get("answer") is None and aud.st["round"].get("explain") is None,
                    f"public OX state leaked answer/explain before reveal: {aud.st['round']}")
        r = await aud.rpc("game:action", action={"type": "choice", "choice": "O"})
        assert_true(r["ok"] and r["choice"] == "O", r)
        await host.wait_state(lambda s: s["round"].get("answers", {}).get(client_id, {}).get("choice") == "O", label="ox answer")
        await remote.rpc("game:control", action="finish")  # reveal
        hst = await host.wait_state(lambda s: s["phase"] == "ended" and s["activeGame"] == "ox", label="ox ended")
        assert_true(hst["round"]["revealed"] and hst["round"]["answer"] == "O", "ox not revealed")
        assert_true(hst["round"].get("explain") == ox_cfg["explain"] and ox_cfg["explain"] in hst["round"].get("summary", ""),
                    f"ox explain missing after reveal: {hst['round'].get('summary')}")
        assert_true(aud.st["round"].get("explain") == ox_cfg["explain"], "public OX state should expose explain after reveal")
        oxw = hst["round"]["winners"]
        assert_true(len(oxw) == 1 and oxw[0]["clientId"] == client_id and oxw[0].get("choice") == "O" and "points" not in oxw[0], f"ox winner wrong: {oxw}")
        # ⭕❌ OX 포인트 모드: 먼저 누른 정답 순서대로 1번째 +150P (초성과 동일)
        ox_gain = hst["round"]["pointsAwarded"].get(client_id, 0)
        assert_true(ox_gain == 150, f"ox first correct answer should earn exactly 150P: {ox_gain}")
        assert_true(hst["round"]["correctOrder"] and hst["round"]["correctOrder"][0]["clientId"] == client_id
                    and hst["round"]["correctOrder"][0]["order"] == 1 and hst["round"]["correctOrder"][0]["points"] == 150,
                    f"ox correctOrder wrong: {hst['round'].get('correctOrder')}")
        assert_true(hst["round"]["answers"][client_id].get("order") == 1 and "responseMs" in hst["round"]["answers"][client_id],
                    f"ox answer order/responseMs missing: {hst['round']['answers']}")
        assert_true(oxw and oxw[0].get("order") == 1 and "responseMs" in oxw[0] and "points" not in oxw[0],
                    f"ox winner order/responseMs missing: {oxw}")
        assert_true(hst["oxPoints"].get(client_id) == ox_gain and hst["oxRoundsPlayed"] >= 1,
                    f"oxPoints/oxRoundsPlayed wrong: {hst.get('oxPoints')} / {hst.get('oxRoundsPlayed')}")
        assert_true(hst["oxRanking"] and hst["oxRanking"][0]["clientId"] == client_id and hst["oxRanking"][0]["points"] == ox_gain,
                    f"ox ranking wrong: {hst['oxRanking']}")
        ast = await aud.wait_state(lambda s: s["activeGame"] == "ox" and s["phase"] == "ended", label="aud ox ended")
        assert_true(ast["me"]["oxPoints"] == ox_gain and ast["me"]["oxRank"] == 1 and ast["oxRanking"][0]["clientId"] == client_id,
                    "public OX points/ranking missing")
        assert_true(ast["my"]["points"] == ox_gain and ast["round"]["pointsAwarded"].get(client_id) == ox_gain,
                    f"public round points wrong: {ast.get('my')}")
        assert_true("P" in ast["my"]["standing"]["extra"] and "정답" in ast["my"]["standing"]["extra"],
                    f"ox own standing should include points: {ast.get('my')}")
        assert_true("oxEliminatedIds" not in hst and "oxEliminatedIds" not in ast, "OX elimination fields must not exist (points mode)")

        # Chosung
        await remote.rpc("game:select", game="chosung")
        await host.wait_state(lambda s: s["activeGame"] == "chosung" and s["phase"] == "idle", label="chosung idle")
        r = await remote.rpc("game:start", game="chosung", config={"chosung": "ㅅㅇㅌ", "hint": "대한민국의 수도", "answer": "서울"})
        assert_true(r["ok"], r)
        await host.wait_state(lambda s: s["activeGame"] == "chosung" and s["phase"] == "playing", timeout=5, label="chosung playing")
        await aud.wait_state(lambda s: s["activeGame"] == "chosung" and s["phase"] == "playing", label="aud chosung playing")
        r = await aud.rpc("game:action", action={"type": "submit", "text": "서울"})
        assert_true(r["ok"] and r.get("correct") is True, r)
        hst = await host.wait_state(lambda s: s["phase"] == "ended" and s["activeGame"] == "chosung", timeout=4, label="chosung auto end")
        assert_true(hst["round"]["winners"][0]["clientId"] == client_id, "chosung winner wrong")

        # Reaction 10s
        await remote.rpc("game:select", game="reaction")
        await host.wait_state(lambda s: s["activeGame"] == "reaction" and s["phase"] == "idle", label="reaction idle")
        r = await remote.rpc("game:start", game="reaction", config={})
        assert_true(r["ok"], r)
        hst = await host.wait_state(lambda s: s["activeGame"] == "reaction" and s["phase"] == "playing", timeout=5, label="reaction playing")
        r = await aud.rpc("game:action", action={"type": "stop"})
        assert_true(r["ok"] is False, f"reaction stop should be rejected during first 3s: {r}")
        hide_at = hst["round"]["hideAt"]
        wait_s = max(0.0, (hide_at - hst["serverTime"]) / 1000.0) + 0.15
        await asyncio.sleep(wait_s)
        r = await aud.rpc("game:action", action={"type": "stop"})
        assert_true(r["ok"] and r.get("stopped"), f"reaction stop failed after hide: {r}")
        hst = await host.wait_state(lambda s: s["activeGame"] == "reaction" and s["phase"] == "ended", timeout=4, label="reaction auto end")
        assert_true(hst["round"]["winners"][0]["clientId"] == client_id, "reaction winner wrong")
        assert_true(hst["round"]["stops"][client_id]["elapsed"] >= 3000, "reaction elapsed wrong")
        ast = await aud.wait_state(lambda s: s["activeGame"] == "reaction" and s["phase"] == "ended", timeout=3, label="aud reaction ended")
        rrow = (ast.get("my") or {}).get("standing")
        assert_true(
            isinstance(rrow, dict) and rrow["clientId"] == client_id and rrow["rank"] == 1
            and rrow.get("elapsed", 0) >= 3.0 and "오차" in rrow["extra"],
            f"reaction own standing wrong: {rrow}",
        )

        # Balloon — configured 40s preset recorded
        await remote.rpc("game:select", game="balloon")
        await host.wait_state(lambda s: s["activeGame"] == "balloon" and s["phase"] == "idle", label="balloon idle")
        r = await remote.rpc("game:start", game="balloon", config={"duration": 40})
        assert_true(r["ok"], r)
        hst = await host.wait_state(lambda s: s["activeGame"] == "balloon" and s["phase"] == "playing", timeout=5, label="balloon 40 playing")
        assert_true(hst["round"]["duration"] == 40 and abs((hst["round"]["endsAt"] - hst["round"]["startedAt"]) - 40000) < 50, f"balloon duration wrong: {hst['round']['duration']}")
        await aud.wait_state(lambda s: s["activeGame"] == "balloon" and s["phase"] == "playing" and s["round"]["duration"] == 40, label="aud balloon duration")
        # Pump to 46 times -> 101.2% -> pop ends early
        popped = False
        for i in range(50):
            res = await aud.rpc("game:action", action={"type": "pump"})
            if res.get("popped"):
                popped = True
                break
        assert_true(popped, "balloon did not pop after enough pumps")
        hst = await host.wait_state(lambda s: s["activeGame"] == "balloon" and s["phase"] == "ended", label="balloon popped end")
        assert_true(hst["round"]["popped"] is True and hst["round"]["endReason"] == "pop", f"balloon pop state wrong: {hst['round'].get('endReason')}")
        assert_true(hst["round"]["pressure"]["ALL"] >= 100 and "팡" in hst["round"]["summary"], "balloon pop summary wrong")
        assert_true(hst["round"]["winners"][0]["clientId"] == client_id and hst["round"]["winners"][0]["pumps"] == 46, f"balloon winner wrong: {hst['round']['winners']}")

        # Balloon — custom 5s timer expires -> final ranking by pressure
        r = await remote.rpc("game:start", game="balloon", config={"duration": 5})
        assert_true(r["ok"], r)
        hst = await host.wait_state(lambda s: s["activeGame"] == "balloon" and s["phase"] == "playing", timeout=6, label="balloon 5 playing")
        assert_true(hst["round"]["duration"] == 5 and abs((hst["round"]["endsAt"] - hst["round"]["startedAt"]) - 5000) < 50, "balloon 5s duration wrong")
        await aud.wait_state(lambda s: s["phase"] == "playing" and s["round"]["duration"] == 5, label="aud balloon 5s")
        await aud.rpc("game:action", action={"type": "pump"})
        await aud.rpc("game:action", action={"type": "pump"})
        hst = await host.wait_state(lambda s: s["activeGame"] == "balloon" and s["phase"] == "ended", timeout=9, label="balloon time end")
        assert_true(hst["round"]["endReason"] == "time", f"balloon time end reason wrong: {hst['round'].get('endReason')}")
        assert_true("5초" in hst["round"]["summary"] and hst["round"]["winners"][0]["clientId"] == client_id, f"balloon time summary/winner wrong: {hst['round'].get('summary')}")
        assert_true(hst["round"]["pressure"]["ALL"] < 100, "balloon time expiry should stop before 100%")
        ast = await aud.wait_state(lambda s: s["activeGame"] == "balloon" and s["phase"] == "ended", label="aud balloon 5s ended")
        brow = (ast.get("my") or {}).get("standing")
        assert_true(isinstance(brow, dict) and brow["clientId"] == client_id and brow["rank"] == 1 and brow.get("pumps") == 2, f"balloon own standing wrong: {brow}")

        # Decibel — real dB > 120 accepted (no 120 dB cap) + fallback tap > 120 + garbage guard, then Top 1 with one real player
        await remote.rpc("game:select", game="decibel")
        await host.wait_state(lambda s: s["activeGame"] == "decibel" and s["phase"] == "idle", label="decibel idle")
        r = await remote.rpc("game:start", game="decibel", config={"duration": 8})
        assert_true(r["ok"], r)
        await host.wait_state(lambda s: s["activeGame"] == "decibel" and s["phase"] == "playing", timeout=5, label="decibel playing")
        await aud.wait_state(lambda s: s["activeGame"] == "decibel" and s["phase"] == "playing", label="aud decibel playing")
        r = await aud.rpc("game:action", action={"type": "db", "value": 104.2})
        assert_true(r["ok"] and abs(r["peak"] - 104.2) < 0.05, r)
        # 📢 버튼 폴백: 계속 누르면 120 dB를 넘어 계속 상승 (상한 없음)
        await asyncio.sleep(0.06)
        for _ in range(36):
            r = await aud.rpc("game:action", action={"type": "tap"})
            await asyncio.sleep(0.03)
        assert_true(r["ok"] and r["peak"] > 120, f"decibel tap fallback should pass 120 dB: {r}")
        await asyncio.sleep(0.06)
        # 실제 dB 135.4 → 120으로 잘리지 않고 그대로 기록
        r = await aud.rpc("game:action", action={"type": "db", "value": 135.4})
        assert_true(r["ok"] and abs(r["peak"] - 135.4) < 0.05, f"dB 135.4 must not be clamped to 120: {r}")
        await asyncio.sleep(0.06)
        # 깨진 값(NaN/음수)은 무시되고 최고 기록을 덮어쓰지 않는다
        r = await aud.rpc("game:action", action={"type": "db", "value": "NaN"})
        assert_true(r["ok"] and abs(r["peak"] - 135.4) < 0.05, f"NaN dB must be ignored: {r}")
        await asyncio.sleep(0.06)
        r = await aud.rpc("game:action", action={"type": "db", "value": -50})
        assert_true(r["ok"] and abs(r["peak"] - 135.4) < 0.05, f"negative dB must not overwrite the peak: {r}")
        hst = await host.wait_state(lambda s: s["round"]["peaks"].get(client_id, 0) >= 135.4, label="decibel peak >120 recorded")
        assert_true(abs(hst["round"]["peaks"][client_id] - 135.4) < 0.05, f"host decibel peak was clamped: {hst['round']['peaks']}")
        await remote.rpc("game:control", action="finish")
        hst = await host.wait_state(lambda s: s["activeGame"] == "decibel" and s["phase"] == "ended", label="decibel ended")
        assert_true(len(hst["round"]["winners"]) == 1 and abs(hst["round"]["winners"][0]["peakDb"] - 135.4) < 0.2 and "points" not in hst["round"]["winners"][0], f"decibel real winner wrong: {hst['round']['winners']}")
        ast = await aud.wait_state(lambda s: s["activeGame"] == "decibel" and s["phase"] == "ended", label="aud decibel ended")
        drow = (ast.get("my") or {}).get("standing")
        assert_true(isinstance(drow, dict) and drow["clientId"] == client_id and drow["rank"] == 1 and abs(drow.get("peakDb", 0) - 135.4) < 0.2 and "135.4 dB" in drow["extra"], f"decibel own standing >120 wrong: {drow}")
        assert_true((ast.get("my") or {}).get("peak") is not None and abs(ast["my"]["peak"] - 135.4) < 0.2, f"audience my.peak >120 wrong: {ast.get('my')}")
        print("   OK: OX, 초성 auto-end, 눈감고 10초 guard, 풍선 40초/pop & 5초 time-expiry, 데시벨 104.2→135.4 dB(상한 없음)·버튼 폴백 120 돌파 verified")

        # ------------------------------------------------------------ 7. Demo mode
        print("7) 🤖 Demo mode (6 virtual participants) ...")
        await remote.rpc("game:winners:reset")
        r = await remote.rpc("demo:set", enabled=True)
        assert_true(r["ok"] and r.get("demoEnabled"), r)
        hst = await host.wait_state(lambda s: s["demoEnabled"] and sum(1 for p in s["players"] if p.get("demo")) == 6, label="demo enabled")
        demo_players = [p for p in hst["players"] if p.get("demo")]
        names = {p["name"] for p in demo_players}
        assert_true(names == {"하늘", "바다", "구름", "별빛", "태양", "바람"}, f"demo names wrong: {names}")
        assert_true(all(p["connected"] for p in demo_players), "demo players not connected")
        assert_true(len({p["drawNumber"] for p in hst["players"]}) == len(hst["players"]), "draw numbers not unique with demo")
        assert_true(hst["connectedCount"] == 7 and hst["totalParticipants"] == 7, f"counts with demo wrong: {hst['connectedCount']}/{hst['totalParticipants']}")
        # demo chat (danmaku) appears even before a round starts
        ev = await host.wait_event(lambda e: e.get("type") == "chat:message" and str(e.get("clientId", "")).startswith("demo-"), timeout=6, label="demo danmaku")
        print(f"   OK: {len(demo_players)} demo players joined + demo danmaku from {ev['name']}: {ev['text']}")

        async def start_playing(game, cfg=None):
            rr = await remote.rpc("game:start", game=game, config=cfg or {})
            assert_true(rr.get("ok"), f"{game} start failed: {rr}")
            await host.wait_state(lambda s: s["activeGame"] == game and s["phase"] == "countdown", timeout=2, label=f"{game} countdown")
            await host.wait_state(lambda s: s["activeGame"] == game and s["phase"] == "playing", timeout=5, label=f"{game} playing")

        async def finish_if_playing(game):
            if host.st and host.st["activeGame"] == game and host.st["phase"] == "playing":
                rr = await remote.rpc("game:control", action="finish")
                assert_true(rr.get("ok"), f"{game} finish failed: {rr}")
            hst = await host.wait_state(lambda s: s["activeGame"] == game and s["phase"] == "ended", timeout=5, label=f"{game} ended")
            rd = hst["round"]
            if game == "lucky":
                assert_true(not rd.get("standings"), f"lucky should use winners instead of numeric standings: {rd.get('standings')}")
                return hst
            # Every participant (not just winners) gets an own-rank standing with a record.
            stg = rd.get("standings")
            assert_true(isinstance(stg, list) and len(stg) >= 2, f"{game} ended round missing standings: {list(rd.keys())}")
            assert_true([x["rank"] for x in stg] == list(range(1, len(stg) + 1)), f"{game} standings ranks wrong: {[x['rank'] for x in stg]}")
            assert_true(all(x.get("clientId") and x.get("name") and isinstance(x.get("extra"), str) and x["extra"] for x in stg),
                        f"{game} standings rows incomplete: {stg}")
            me_row = next((x for x in stg if x["clientId"] == client_id), None)
            assert_true(me_row is not None, f"{game} standings missing real player: {stg}")
            ast = await aud.wait_state(lambda s: s["activeGame"] == game and s["phase"] == "ended" and (s.get("my") or {}).get("standing"), timeout=3, label=f"aud {game} standing")
            aud_row = ast["my"]["standing"]
            assert_true(aud_row is not None and aud_row["rank"] == me_row["rank"] and aud_row["extra"] == me_row["extra"],
                        f"{game} public own standing mismatch: host={me_row} aud={aud_row}")
            assert_true("standings" not in ast["round"] and ast["round"].get("standingTotal") == len(stg),
                        f"{game} public state should not carry full standings array: {list(ast['round'].keys())}")
            return hst

        # 1 clicker
        await remote.rpc("game:select", game="clicker")
        await host.wait_state(lambda s: s["activeGame"] == "clicker" and s["phase"] == "idle", label="demo clicker idle")
        await start_playing("clicker", {"duration": 10})
        await host.wait_state(lambda s: sum(x["count"] for x in s["round"]["rows"]) >= 3, timeout=4, label="demo clicker actions")
        await finish_if_playing("clicker")

        # 2 ox
        await remote.rpc("game:select", game="ox")
        await host.wait_state(lambda s: s["activeGame"] == "ox" and s["phase"] == "idle", label="demo ox idle")
        await start_playing("ox", {"question": "시연 OX 문제: 1+1=2 이다.", "answer": "O"})
        await host.wait_state(lambda s: len(s["round"]["answers"]) >= 2 and any(a["choice"] == s["round"]["answer"] for a in s["round"]["answers"].values()), timeout=6, label="demo ox answers incl correct")
        hst = await finish_if_playing("ox")
        assert_true(hst["round"]["revealed"] and len(hst["round"]["winners"]) >= 1, "demo ox winners/reveal missing")
        assert_true(any(v > 0 for k, v in (hst.get("oxPoints") or {}).items() if str(k).startswith("demo-")),
                    f"demo OX players should earn OX points: {hst.get('oxPoints')}")

        # 3 chosung
        await remote.rpc("game:select", game="chosung")
        await host.wait_state(lambda s: s["activeGame"] == "chosung" and s["phase"] == "idle", label="demo chosung idle")
        await start_playing("chosung", {"chosung": "ㅅㅇㅌ", "hint": "수도", "answer": "서울"})
        await host.wait_state(lambda s: s["round"]["submittedCount"] >= 1, timeout=5, label="demo chosung submissions")
        hst = await finish_if_playing("chosung")
        assert_true(len(hst["round"]["winners"]) >= 1, "demo chosung winners missing")

        # 4 lucky (lotto draw) — 3 winners
        await remote.rpc("game:select", game="lucky")
        await host.wait_state(lambda s: s["activeGame"] == "lucky" and s["phase"] == "idle", label="demo lucky idle")
        await remote.rpc("room:config", winnerCount=3, excludeWinners=False)
        await start_playing("lucky", {})
        hst = await host.wait_state(lambda s: s["activeGame"] == "lucky" and len(s["round"].get("winners", [])) >= 1, timeout=8, label="demo lucky first ball")
        assert_true(len(hst["round"]["candidates"]) >= 6 and all(c.get("drawNumber", 0) > 0 for c in hst["round"]["candidates"]), "lucky candidates missing draw numbers")
        await host.wait_state(lambda s: s["phase"] == "ended", timeout=10, label="demo lucky auto end")
        hst = host.st
        lw = hst["round"]["winners"]
        assert_true(len(lw) == 3 and len({w["drawNumber"] for w in lw}) == 3, f"lucky winners wrong: {lw}")
        assert_true(all("points" not in w and w.get("drawNumber", 0) > 0 for w in lw), f"lucky winner numbers wrong: {lw}")
        print(f"   OK: lucky lotto drew 3 balls: {[(w['drawNumber'], w['name']) for w in lw]}")
        await remote.rpc("room:config", winnerCount=1, excludeWinners=False)

        # 5 balloon 40s preset with demo pumps
        await remote.rpc("game:select", game="balloon")
        await host.wait_state(lambda s: s["activeGame"] == "balloon" and s["phase"] == "idle", label="demo balloon idle")
        await start_playing("balloon", {"duration": 40})
        hst = await host.wait_state(lambda s: s["round"]["duration"] == 40 and s["round"]["pressure"].get("ALL", 0) > 0, timeout=5, label="demo balloon pumps")
        assert_true(abs((hst["round"]["endsAt"] - hst["round"]["startedAt"]) - 40000) < 50, "demo balloon 40s timing wrong")
        await finish_if_playing("balloon")
        print("   OK: balloon 40s preset running with demo pumps and live countdown")

        # 6 reaction — wait for demo stops (they aim around 10.00s)
        await remote.rpc("game:select", game="reaction")
        await host.wait_state(lambda s: s["activeGame"] == "reaction" and s["phase"] == "idle", label="demo reaction idle")
        await start_playing("reaction", {})
        hst = await host.wait_state(lambda s: s["round"].get("stoppedCount", 0) >= 1, timeout=13, label="demo reaction stops")
        assert_true(any(str(cid).startswith("demo-") for cid in hst["round"]["stops"]), "no demo reaction stops")
        await finish_if_playing("reaction")

        # 7 stroop
        await remote.rpc("game:select", game="stroop")
        await host.wait_state(lambda s: s["activeGame"] == "stroop" and s["phase"] == "idle", label="demo stroop idle")
        await start_playing("stroop", {})
        await host.wait_state(lambda s: sum(r["progress"] for r in s["round"]["rows"]) >= 2, timeout=5, label="demo stroop progress")
        await finish_if_playing("stroop")

        # 8 race
        await remote.rpc("game:select", game="race")
        await host.wait_state(lambda s: s["activeGame"] == "race" and s["phase"] == "idle", label="demo race idle")
        await start_playing("race", {})
        await host.wait_state(lambda s: max((r["progress"] for r in s["round"]["racers"]), default=0) > 0.03, timeout=3, label="demo race motion")
        hst = await finish_if_playing("race")
        assert_true(len(hst["round"].get("winners", [])) >= 1, "demo race winners missing")

        # 9 dog
        await remote.rpc("game:select", game="dog")
        await host.wait_state(lambda s: s["activeGame"] == "dog" and s["phase"] == "idle", label="demo dog idle")
        await start_playing("dog", {})
        await host.wait_state(lambda s: max(s["round"]["levels"].values(), default=0) > 0, timeout=4, label="demo dog levels")
        await finish_if_playing("dog")

        # 10 kart
        await remote.rpc("game:select", game="kart")
        await host.wait_state(lambda s: s["activeGame"] == "kart" and s["phase"] == "idle", label="demo kart idle")
        await start_playing("kart", {})
        await host.wait_state(lambda s: max((p["progress"] for p in s["round"]["players"].values()), default=0) > 0.5, timeout=4, label="demo kart motion")
        await finish_if_playing("kart")

        # 11 snowball
        await remote.rpc("game:select", game="snowball")
        await host.wait_state(lambda s: s["activeGame"] == "snowball" and s["phase"] == "idle", label="demo snowball idle")
        await start_playing("snowball", {})
        await host.wait_state(lambda s: len(s["round"].get("shots", [])) >= 1 or max(s["round"].get("throws", {}).values(), default=0) >= 1, timeout=5, label="demo snowball throws")
        await finish_if_playing("snowball")

        # 12 bowling
        await remote.rpc("game:select", game="bowling")
        await host.wait_state(lambda s: s["activeGame"] == "bowling" and s["phase"] == "idle", label="demo bowling idle")
        await start_playing("bowling", {})
        await host.wait_state(lambda s: any(ps.get("lastRoll") for ps in s["round"]["players"].values()), timeout=5, label="demo bowling rolls")
        await finish_if_playing("bowling")

        # 13 decibel — Top 5 with peakDb & points
        await remote.rpc("game:select", game="decibel")
        await host.wait_state(lambda s: s["activeGame"] == "decibel" and s["phase"] == "idle", label="demo decibel idle")
        await start_playing("decibel", {"duration": 10})
        await host.wait_state(lambda s: max(s["round"]["peaks"].values(), default=0) > 50, timeout=4, label="demo decibel dB")
        await host.wait_state(lambda s: max(s["round"]["peaks"].values(), default=0) > 120, timeout=9, label="demo decibel dB > 120")
        hst = await finish_if_playing("decibel")
        winners = hst["round"]["winners"]
        assert_true(len(winners) == 5, f"decibel Top 5 expected, got {len(winners)}: {winners}")
        assert_true(all("points" not in w for w in winners), f"decibel winners should not carry points: {winners}")
        assert_true(all(w.get("peakDb", 0) > 0 for w in winners), "decibel peakDb missing")
        assert_true([w["peakDb"] for w in winners] == sorted([w["peakDb"] for w in winners], reverse=True), "decibel Top5 not sorted desc")
        assert_true(all(w.get("team") in ("A", "B") and w.get("name") for w in winners), "decibel winner team/name missing")
        print(f"   OK: decibel Top 5 → {[(w['name'], w['peakDb']) for w in winners]}")
        assert_true(winners[0]["peakDb"] > 120, f"demo decibel peak should exceed 120 dB without a cap: {winners}")

        # 14 minority — demo bots choose A/B, timer auto-reveals (no manual finish)
        await remote.rpc("game:select", game="minority")
        await host.wait_state(lambda s: s["activeGame"] == "minority" and s["phase"] == "idle", label="demo minority idle")
        mn_deck = [
            {"q": "시연 소수결 1: 짜장 vs 짬뽕", "a": "짜장", "b": "짬뽕"},
            {"q": "시연 소수결 2: 여름 vs 겨울", "a": "여름", "b": "겨울"},
        ]
        await remote.rpc("minority:reset_points")
        await start_playing("minority", {"question": mn_deck[0]["q"], "a": mn_deck[0]["a"], "b": mn_deck[0]["b"],
                                         "category": "시연", "deckPos": 1, "deckTotal": 2, "deck": mn_deck, "duration": 3})
        hst = await host.wait_state(lambda s: s["activeGame"] == "minority" and s["phase"] == "ended" and s["round"].get("deckPos") == 1,
                                    timeout=9, label="demo minority Q1 auto ended")
        rd = hst["round"]
        assert_true(rd["revealed"] is True and rd["answeredCount"] == 6 and sum(rd["counts"].values()) == 6,
                    f"demo minority Q1 should have 6 bot choices: answered={rd.get('answeredCount')} counts={rd.get('counts')}")
        assert_true(rd["minoritySide"] == "B" and rd["counts"] == {"A": 4, "B": 2}, f"demo minority Q1 minority side wrong: {rd.get('counts')} side={rd.get('minoritySide')}")
        assert_true(any(v > 0 for k, v in (hst.get("minorityPoints") or {}).items() if str(k).startswith("demo-")),
                    f"demo minority bots should earn points: {hst.get('minorityPoints')}")
        assert_true(rd.get("autoNextAt") and rd.get("hasNext") is True, "demo minority Q1 should schedule auto-next")
        r = await remote.rpc("minority:next")
        assert_true(r.get("ok") and r.get("deckPos") == 2, f"demo minority manual next to Q2 failed: {r}")
        hst = await host.wait_state(lambda s: s["activeGame"] == "minority" and s["phase"] == "playing" and s["round"].get("deckPos") == 2,
                                    timeout=4, label="demo minority Q2 playing")
        assert_true(hst["serverTime"] - hst["round"]["startedAt"] < 1200, "demo minority Q2 should start right away (skip countdown)")
        hst = await host.wait_state(lambda s: s["activeGame"] == "minority" and s["phase"] == "ended" and s["round"].get("deckPos") == 2,
                                    timeout=9, label="demo minority Q2 auto ended")
        assert_true(hst["round"].get("setComplete") is True and "2문제 세트 완료" in hst["round"].get("summary", ""),
                    f"demo minority should complete 2-question set: {hst['round'].get('summary')}")
        print("   OK: 🤖 시연 참가자 소수결 2문제 자동 진행 (선택→타이머 공개→자동 다음 문제→세트 완료)")

        # 15 shake — demo bots shake in sync with GO/FEVER cues
        await remote.rpc("game:select", game="shake")
        await host.wait_state(lambda s: s["activeGame"] == "shake" and s["phase"] == "idle", label="demo shake idle")
        await start_playing("shake", {"duration": 10, "shakeDifficulty": "중"})
        await host.wait_state(lambda s: s["activeGame"] == "shake" and s["phase"] == "playing" and max(s["round"].get("scores", {}).values(), default=0) >= 2,
                              timeout=6, label="demo shake scores")
        hst = await finish_if_playing("shake")
        sw = hst["round"]["winners"]
        assert_true(len(sw) >= 1 and all(w.get("score", 0) > 0 and w.get("shakes", 0) > 0 for w in sw), f"demo shake winners wrong: {sw}")
        assert_true([w["score"] for w in sw] == sorted([w["score"] for w in sw], reverse=True), f"shake winners not sorted: {sw}")
        assert_true(all(str(w["clientId"]).startswith("demo-") for w in sw[:2]), f"demo shake winners should include demo bots: {sw}")
        print(f"   OK: 🤖 시연 참가자 폰 흔들기 → Top {len(sw)} {[(w['name'], w['score']) for w in sw[:3]]}")
        print("   OK: all 15 games ran in demo mode with live virtual actions")

        # ------------------------------------------------------------ 8. Demo OFF cleanup
        print("8) Demo OFF cleanup ...")
        r = await remote.rpc("demo:set", enabled=False)
        assert_true(r["ok"] and r.get("demoEnabled") is False, r)
        hst = await host.wait_state(lambda s: not s["demoEnabled"] and not any(p.get("demo") for p in s["players"]), label="demo disabled")
        await asyncio.sleep(0.25)
        hst = host.st
        assert_true(len(hst["players"]) == 1 and hst["players"][0]["id"] == client_id, f"demo cleanup left players: {[p['name'] for p in hst['players']]}")
        assert_true(hst["connectedCount"] == 1 and hst["totalParticipants"] == 1, f"counts after demo off wrong: {hst['connectedCount']}/{hst['totalParticipants']}")
        assert_true(hst["phase"] == "idle", f"phase after demo off should reset to idle preview: {hst['phase']}")
        print("   OK: virtual participants removed, real player kept, counts restored")

        # final score-free check
        hst = host.st
        assert_true("leaderboard" not in hst and all("score" not in p for p in hst["players"]), "cumulative score still present")
        assert_true(all("points" not in w for w in hst.get("winnersHistory", [])), "winnersHistory still carries points")
        r = await remote.rpc("score:reset")
        assert_true(r.get("ok") is False, f"score:reset should be rejected: {r}")
        print("   OK: cumulative score system fully removed (no score/leaderboard/points; score:reset rejected)")

        # ------------------------------------------------------------ 9. OX 포인트 모드 (탈락 없음 · 멀티 라운드 누적)
        print("9) ⭕❌ OX points mode (no elimination, accumulation across rounds, ox:reset_points) ...")
        await remote.rpc("game:select", game="ox")
        await host.wait_state(lambda s: s["activeGame"] == "ox" and s["phase"] == "idle", label="ox pts idle")
        await aud.wait_state(lambda s: s["activeGame"] == "ox" and s["phase"] == "idle", label="aud ox pts idle")
        r = await remote.rpc("ox:reset_points")
        assert_true(r["ok"] and all(v == 0 for v in (r.get("oxPoints") or {}).values()) and r.get("oxRoundsPlayed") == 0, f"ox:reset_points failed: {r}")
        await host.wait_state(lambda s: s.get("oxRoundsPlayed") == 0 and all(v == 0 for v in (s.get("oxPoints") or {}).values()), label="ox pts cleared host")
        cid_a = "oxa-" + uuid.uuid4().hex[:8]
        cid_b = "oxb-" + uuid.uuid4().hex[:8]
        async with WSClient("audience") as aud_a, WSClient("audience") as aud_b:
            ra = await aud_a.rpc("player:join", clientId=cid_a, nickname="정답왕", team="auto")
            rb = await aud_b.rpc("player:join", clientId=cid_b, nickname="도전자", team="auto")
            assert_true(ra["ok"] and rb["ok"], f"extra ox players join failed: {ra} {rb}")
            await host.wait_state(
                lambda s: any(p["id"] == cid_a for p in s["players"]) and any(p["id"] == cid_b for p in s["players"]) and s["connectedCount"] == 3,
                label="ox 3 players ready")

            # --- Round 1: 테스터 정답, 정답왕 오답, 도전자 미응답 → 탈락 없음, 0P/획득P만 반영
            r = await remote.rpc("game:start", game="ox", config={
                "question": "OX 포인트 1번: 정답은 O", "answer": "O", "explain": "1번 해설", "deckPos": 1, "deckTotal": 10})
            assert_true(r["ok"], r)
            await host.wait_state(lambda s: s["activeGame"] == "ox" and s["phase"] == "playing" and s["round"].get("deckPos") == 1, timeout=6, label="ox pts r1 playing")
            r1 = await aud.rpc("game:action", action={"type": "choice", "choice": "O"})
            r2 = await aud_a.rpc("game:action", action={"type": "choice", "choice": "X"})
            assert_true(r1["ok"] and r2["ok"], f"ox r1 answers failed: {r1} {r2}")
            await remote.rpc("game:control", action="finish")
            hst = await host.wait_state(lambda s: s["activeGame"] == "ox" and s["phase"] == "ended", label="ox pts r1 ended")
            rd = hst["round"]
            pa = rd["pointsAwarded"]
            g1 = pa.get(client_id, 0)
            assert_true(g1 == 150, f"first correct answer should earn exactly 150P: {pa}")
            assert_true(pa.get(cid_a) == 0 and pa.get(cid_b) == 0, f"wrong/none should earn 0P: {pa}")
            assert_true(hst["oxPoints"].get(client_id) == g1 and hst["oxPoints"].get(cid_a, 0) == 0 and hst["oxPoints"].get(cid_b, 0) == 0,
                        f"oxPoints map wrong after r1: {hst['oxPoints']}")
            assert_true(hst["oxRoundsPlayed"] == 1, f"oxRoundsPlayed should be 1: {hst['oxRoundsPlayed']}")
            rk = hst["oxRanking"]
            assert_true(rk[0]["clientId"] == client_id and rk[0]["points"] == g1 and rk[0]["rank"] == 1,
                        f"ox ranking after r1 wrong: {rk}")
            assert_true(all(p.get("connected") for p in hst["players"]), "nobody should be removed/eliminated in OX points mode")
            assert_true("oxEliminatedIds" not in hst, "OX elimination field should not exist")
            await aud.wait_state(lambda s: s["activeGame"] == "ox" and s["phase"] == "ended" and s["round"].get("deckPos") == 1, label="aud ox r1 ended")

            # --- Round 2: 1라운드에서 틀리거나 미응답한 참가자도 그대로 참여 가능 (탈락 없음)
            r = await remote.rpc("game:start", game="ox", config={
                "question": "OX 포인트 2번: 정답은 X", "answer": "X", "explain": "2번 해설", "deckPos": 2, "deckTotal": 10})
            assert_true(r["ok"], r)
            await host.wait_state(lambda s: s["activeGame"] == "ox" and s["phase"] == "playing" and s["round"].get("deckPos") == 2, timeout=6, label="ox pts r2 playing")
            ra2 = await aud_a.rpc("game:action", action={"type": "choice", "choice": "X"})
            rb2 = await aud_b.rpc("game:action", action={"type": "choice", "choice": "X"})
            rt2 = await aud.rpc("game:action", action={"type": "choice", "choice": "X"})
            assert_true(ra2["ok"] and rb2["ok"] and rt2["ok"], f"everyone must be able to answer round 2 (no elimination): {ra2} {rb2} {rt2}")
            # 전원 응답해도 10초 타이머가 끝까지 진행된 뒤 정답 공개 (조기 공개 없음)
            hst = await host.wait_state(lambda s: s["activeGame"] == "ox" and s["phase"] == "playing" and s["round"].get("deckPos") == 2, timeout=3, label="ox pts r2 playing snapshot")
            r2_ends_at = hst["round"]["endsAt"]
            await asyncio.sleep(1.2)
            hst = await host.wait_state(lambda s: s["activeGame"] == "ox" and s["phase"] == "playing" and s["round"].get("deckPos") == 2 and not s["round"].get("revealed"), timeout=1.5, label="ox pts r2 still playing after everyone answered")
            t_early = time.monotonic()
            hst = await host.wait_state(lambda s: s["activeGame"] == "ox" and s["phase"] == "ended" and s["round"].get("deckPos") == 2, timeout=12, label="ox pts r2 auto ended (full 10s timer)")
            assert_true(hst["round"]["revealed"] is True, "ox round2 should auto-reveal after the full timer")
            assert_true(hst["serverTime"] >= r2_ends_at - 150,
                        f"ox round2 revealed early (before 10s timer ended): serverTime={hst['serverTime']} endsAt={r2_ends_at}")
            assert_true(time.monotonic() - t_early >= 5.0,
                        f"ox round2 ended too early after all-answered ({time.monotonic() - t_early:.2f}s left)")
            p2 = hst["round"]["pointsAwarded"]
            assert_true(p2.get(cid_a) == 150 and p2.get(cid_b) == 120 and p2.get(client_id) == 100,
                        f"round2 press-order points should be 150/120/100: {p2}")
            co2 = hst["round"].get("correctOrder") or []
            assert_true([c["clientId"] for c in co2][:3] == [cid_a, cid_b, client_id] and [c["order"] for c in co2][:3] == [1, 2, 3],
                        f"round2 correctOrder wrong: {co2}")
            assert_true(all(c["responseMs"] >= 0 for c in co2[:3]), f"round2 responseMs missing: {co2}")
            assert_true(hst["oxPoints"][client_id] == g1 + p2[client_id], f"points should accumulate: {hst['oxPoints']} vs {g1}+{p2[client_id]}")
            assert_true(hst["oxPoints"][cid_a] == p2[cid_a] and hst["oxPoints"][cid_b] == p2[cid_b], f"round2 accumulation wrong: {hst['oxPoints']}")
            assert_true(hst["oxRoundsPlayed"] == 2, f"oxRoundsPlayed should be 2: {hst['oxRoundsPlayed']}")
            total_after_r2 = hst["oxPoints"][client_id]

            # --- ox:reset_points → 모든 OX 포인트/진행 수 초기화
            r = await remote.rpc("ox:reset_points")
            assert_true(r["ok"], r)
            hst = await host.wait_state(lambda s: s.get("oxRoundsPlayed") == 0 and all(v == 0 for v in (s.get("oxPoints") or {}).values()), label="ox reset_points host")
            await aud.wait_state(lambda s: s.get("oxRoundsPlayed") == 0 and (s.get("me") or {}).get("oxPoints") == 0 and "oxPoints" not in s, label="ox reset_points public")
            assert_true("초기화" in r.get("message", ""), f"ox reset_points message missing: {r}")

            # --- Round 3 (초기화 후 새 세트): 정답왕만 오답 → 0P, 나머지 정답 누적, 여전히 전원 참여 가능
            r = await remote.rpc("game:start", game="ox", config={
                "question": "OX 포인트 3번: 정답은 O", "answer": "O", "explain": "3번 해설", "deckPos": 1, "deckTotal": 10})
            assert_true(r["ok"], r)
            await host.wait_state(lambda s: s["activeGame"] == "ox" and s["phase"] == "playing" and s["round"].get("deckPos") == 1 and s.get("oxRoundsPlayed") == 0, timeout=6, label="ox pts r3 playing")
            r3a = await aud_a.rpc("game:action", action={"type": "choice", "choice": "X"})
            r3b = await aud_b.rpc("game:action", action={"type": "choice", "choice": "O"})
            r3t = await aud.rpc("game:action", action={"type": "choice", "choice": "O"})
            assert_true(r3a["ok"] and r3b["ok"] and r3t["ok"], f"ox r3 answers failed: {r3a} {r3b} {r3t}")
            hst = await host.wait_state(lambda s: s["activeGame"] == "ox" and s["phase"] == "playing" and s["round"].get("deckPos") == 1 and not s["round"].get("revealed"), timeout=2, label="ox pts r3 playing snapshot")
            r3_ends_at = hst["round"]["endsAt"]
            await asyncio.sleep(1.0)
            hst = await host.wait_state(lambda s: s["activeGame"] == "ox" and s["phase"] == "playing" and not s["round"].get("revealed"), timeout=1.5, label="ox pts r3 still playing after everyone answered")
            hst = await host.wait_state(lambda s: s["activeGame"] == "ox" and s["phase"] == "ended" and s["round"].get("deckPos") == 1, timeout=12, label="ox pts r3 ended (full 10s timer)")
            assert_true(hst["serverTime"] >= r3_ends_at - 150,
                        f"ox round3 revealed early (before 10s timer ended): serverTime={hst['serverTime']} endsAt={r3_ends_at}")
            p3 = hst["round"]["pointsAwarded"]
            assert_true(p3.get(cid_a) == 0 and p3.get(cid_b) == 150 and p3.get(client_id) == 120,
                        f"round3 press-order points should be wrong 0P / 1st 150P / 2nd 120P: {p3}")
            assert_true(hst["oxPoints"][cid_a] == 0 and hst["oxPoints"][cid_b] == p3[cid_b] and hst["oxPoints"][client_id] == p3[client_id],
                        f"round3 accumulation after reset wrong: {hst['oxPoints']}")
            print(f"   OK: round1 tester +{g1}P / wrong+none 0P · round2 all answered → accumulated {total_after_r2}P · ox:reset_points cleared · round3 wrong player still answered")

            # --- 전체 초기화(game:winners:reset)도 OX 포인트를 함께 초기화
            r = await remote.rpc("game:winners:reset")
            assert_true(r["ok"], r)
            await host.wait_state(lambda s: s.get("oxRoundsPlayed") == 0 and all(v == 0 for v in (s.get("oxPoints") or {}).values()) and s.get("drawnCount") == 0,
                                  label="winners reset clears ox points")
            print("   OK: game:winners:reset also clears OX points")
        # 위 async with 종료 → aud_a/aud_b WebSocket 종료 → 즉시 오프라인 반영 확인
        await host.wait_state(lambda s: s["connectedCount"] == 1 and all(not p["connected"] for p in s["players"] if p["id"] in (cid_a, cid_b)),
                              timeout=1.5, label="extra WS clients disconnect reflected immediately")

        # ------------------------------------------------------------ 10. 즉시 나가기 반영 (/api/leave + WS disconnect)
        print("10) Immediate leave reflection (/api/leave beacon + WS disconnect + rejoin) ...")
        cid_c = "leave-" + uuid.uuid4().hex[:8]
        async with WSClient("audience") as aud_c:
            rc = await aud_c.rpc("player:join", clientId=cid_c, nickname="나가는사람", team="auto")
            assert_true(rc["ok"], f"leave test join failed: {rc}")
            hst = await host.wait_state(lambda s: s["connectedCount"] == 2 and any(p["id"] == cid_c and p["connected"] for p in s["players"]),
                                        timeout=3, label="leaver joined")
            orig_draw = next(p["drawNumber"] for p in hst["players"] if p["id"] == cid_c)
            # navigator.sendBeacon 스타일(text/plain 본문)로 POST /api/leave
            req = urllib.request.Request(
                BASE + "/api/leave", data=json.dumps({"clientId": cid_c}).encode("utf-8"), method="POST",
                headers={"Content-Type": "text/plain;charset=UTF-8"})
            with urllib.request.urlopen(req, timeout=3) as resp:
                lr = json.loads(resp.read().decode("utf-8"))
            assert_true(lr.get("ok") and lr.get("removed") is True, f"/api/leave response wrong: {lr}")
            t0 = time.monotonic()
            await host.wait_state(lambda s: s["connectedCount"] == 1 and any(p["id"] == cid_c and not p["connected"] for p in s["players"]),
                                  timeout=1.5, label="host reflects /api/leave immediately")
            await remote.wait_state(lambda s: s["connectedCount"] == 1 and any(p["id"] == cid_c and not p["connected"] for p in s["players"]),
                                    timeout=1.5, label="remote reflects /api/leave immediately")
            await aud.wait_state(lambda s: s["connectedCount"] == 1 and "players" not in s,
                                 timeout=1.5, label="public reflects /api/leave immediately")
            assert_true(time.monotonic() - t0 < 1.5, "leave reflection should be immediate")
            print(f"   OK: /api/leave reflected on host/remote/public in {int((time.monotonic()-t0)*1000)}ms")
        # /api/leave 이후 같은 clientId로 다시 입장 → 기존 입장명/입장번호 유지하며 재접속
        async with WSClient("audience") as aud_c2:
            rc2 = await aud_c2.rpc("player:join", clientId=cid_c, nickname="나가는사람", team="auto")
            assert_true(rc2["ok"] and rc2["player"]["name"] == "나가는사람" and rc2["player"].get("drawNumber") == orig_draw,
                        f"rejoin after leave should keep identity: {rc2}")
            await host.wait_state(lambda s: s["connectedCount"] == 2 and any(p["id"] == cid_c and p["connected"] for p in s["players"]),
                                  timeout=3, label="leaver rejoined with same identity")
            print("   OK: same clientId rejoin restored participant with same name/draw number")
        # WS 연결 자체가 닫혀도 즉시 반영 (WebSocketDisconnect)
        await host.wait_state(lambda s: s["connectedCount"] == 1 and any(p["id"] == cid_c and not p["connected"] for p in s["players"]),
                              timeout=1.5, label="WS disconnect reflected on host immediately")
        await remote.wait_state(lambda s: s["connectedCount"] == 1, timeout=1.5, label="WS disconnect reflected on remote immediately")
        # 알 수 없는 clientId는 조용히 ok 처리
        req = urllib.request.Request(BASE + "/api/leave", data=json.dumps({"clientId": "nobody-xyz"}).encode("utf-8"), method="POST",
                                     headers={"Content-Type": "application/json"})
        with urllib.request.urlopen(req, timeout=3) as resp:
            lr2 = json.loads(resp.read().decode("utf-8"))
        assert_true(lr2.get("ok") and lr2.get("removed") is False, f"unknown client leave response wrong: {lr2}")
        print("   OK: WS disconnect reflected immediately on host & remote; unknown /api/leave is a safe no-op")

        # ------------------------------------------------------------ 11. OX 난이도 · 10초 타이머 · 자동 다음 문제
        print("11) ⭕❌ OX difficulty(하/중/상) · 10s timer · auto-next · final 1~5등 ...")
        await remote.rpc("game:select", game="ox")
        await host.wait_state(lambda s: s["activeGame"] == "ox" and s["phase"] == "idle", label="ox adv idle")
        await aud.wait_state(lambda s: s["activeGame"] == "ox" and s["phase"] == "idle", label="aud ox adv idle")
        await remote.rpc("ox:reset_points")
        hst = await host.wait_state(lambda s: s.get("oxAutoNext") is True and s.get("oxRoundsPlayed") == 0, timeout=2, label="oxAutoNext default ON")
        assert_true(hst["oxAutoNext"] is True, "oxAutoNext should default ON")
        deck3 = [
            {"q": "OX 난이도 하 문제", "answer": "O", "explain": "하 해설", "level": "하"},
            {"q": "OX 난이도 중 문제", "answer": "X", "explain": "중 해설", "level": "중"},
            {"q": "OX 난이도 상 문제", "answer": "O", "explain": "상 해설", "level": "상"},
        ]
        base_cfg = {"question": deck3[0]["q"], "answer": deck3[0]["answer"], "explain": deck3[0]["explain"],
                    "category": "🤪 넌센스", "level": "하", "deckPos": 1, "deckTotal": 3, "deck": deck3, "duration": 3}
        r = await remote.rpc("game:start", game="ox", config=base_cfg)
        assert_true(r["ok"], r)
        # 1번 문제(수동 시작)는 기존처럼 3초 카운트다운 유지
        hst = await host.wait_state(lambda s: s["activeGame"] == "ox" and s["phase"] == "countdown" and s["round"].get("deckPos") == 1, timeout=3, label="ox adv r1 countdown")
        cd_rem = hst["countdownEndsAt"] - hst["serverTime"]
        assert_true(0 < cd_rem <= 3000, f"first OX question should keep 3s countdown: remaining={cd_rem}")
        hst = await host.wait_state(lambda s: s["activeGame"] == "ox" and s["phase"] == "playing", timeout=6, label="ox adv r1 playing")
        rd = hst["round"]
        assert_true(rd["duration"] == 3 and abs((rd["endsAt"] - rd["startedAt"]) - 3000) < 50,
                    f"OX deck duration should be 3s as configured: {rd.get('duration')} {rd.get('endsAt') - rd.get('startedAt')}")
        assert_true(rd["level"] == "하" and rd["deckPos"] == 1 and rd["deckTotal"] == 3 and rd["autoNext"] is True and rd["setComplete"] is False,
                    f"ox round1 meta wrong: level={rd.get('level')} pos={rd.get('deckPos')} total={rd.get('deckTotal')} autoNext={rd.get('autoNext')} setComplete={rd.get('setComplete')}")
        await aud.wait_state(lambda s: s["activeGame"] == "ox" and s["phase"] == "playing" and s["round"].get("deckPos") == 1 and s["round"].get("level") == "하", timeout=3, label="aud ox adv r1")
        r = await aud.rpc("game:action", action={"type": "choice", "choice": "O"})
        assert_true(r["ok"], r)
        # 정답 공개 버튼 없이 타이머가 끝나면 자동으로 정답 공개
        hst = await host.wait_state(lambda s: s["phase"] == "ended" and s["round"].get("deckPos") == 1, timeout=6, label="ox adv r1 auto ended (timer)")
        rd = hst["round"]
        assert_true(rd["revealed"] is True and rd["pointsAwarded"].get(client_id) == 150,
                    f"ox r1 auto-reveal/points wrong: revealed={rd.get('revealed')} pts={rd.get('pointsAwarded')}")
        assert_true(rd.get("correctOrder") and rd["correctOrder"][0]["order"] == 1 and rd["correctOrder"][0]["points"] == 150,
                    f"ox r1 correctOrder wrong: {rd.get('correctOrder')}")
        assert_true(hst.get("autoNextDelayMs") == 5000, f"autoNextDelayMs should be 5000: {hst.get('autoNextDelayMs')}")
        remaining = rd["autoNextAt"] - hst["serverTime"]
        assert_true(rd["autoNextAt"] and remaining > 0 and rd["setComplete"] is False,
                    f"ox autoNextAt should be scheduled after reveal: {rd.get('autoNextAt')} srv={hst['serverTime']}")
        assert_true(4500 <= remaining <= 5000,
                    f"ox auto-next delay should be ~5s after reveal: remaining={remaining}ms")
        print(f"   OK: OX auto-next delay {remaining}ms (autoNextDelayMs={hst.get('autoNextDelayMs')})")
        # 5초 뒤 자동으로 다음 문제(2/3)가 3초 카운트다운 없이 바로 시작
        mark = len(host.history)
        t_ended = time.monotonic()
        hst = await host.wait_state(lambda s: s["activeGame"] == "ox" and s["phase"] == "playing" and s["round"].get("deckPos") == 2, timeout=9, label="ox auto-next playing deckPos 2 (no countdown)")
        waited = time.monotonic() - t_ended
        assert_true(waited >= 4.0, f"OX auto-next should wait ~5s before advancing: waited={waited:.2f}s")
        assert_true(hst["serverTime"] >= rd["autoNextAt"], f"2nd OX question started before autoNextAt: {hst['serverTime']} < {rd['autoNextAt']}")
        rd = hst["round"]
        cd_entries = [e for e in host.history[mark:] if e["activeGame"] == "ox" and e["phase"] == "countdown" and e.get("deckPos") == 2]
        assert_true(not cd_entries, f"auto-next 2nd OX question must skip the 3s countdown: {cd_entries}")
        assert_true(0 <= hst["serverTime"] - rd["startedAt"] < 1500,
                    f"auto-next 2nd OX question should start immediately (no 3s countdown delay): lag={hst['serverTime'] - rd['startedAt']}ms")
        assert_true(rd["question"] == deck3[1]["q"] and rd["answer"] == "X" and rd["explain"] == "중 해설" and rd["level"] == "중",
                    f"auto-next question wrong: {rd.get('question')} / {rd.get('answer')} / {rd.get('level')}")
        assert_true(rd["duration"] == 3 and rd["autoNext"] is True, f"auto-next round should keep 3s & autoNext: {rd.get('duration')}")
        assert_true(abs((rd["endsAt"] - rd["startedAt"]) - 3000) < 50, f"auto-next round should run a full 3s timer: {rd['endsAt'] - rd['startedAt']}")
        assert_true(rd["revealed"] is False, "2nd OX question should start unrevealed")
        r = await aud.rpc("game:action", action={"type": "choice", "choice": "X"})
        assert_true(r["ok"], f"audience answer on 2/3 must be accepted: {r}")
        # 2/3 문제도 타이머 종료 시 자동으로 정답 공개
        hst = await host.wait_state(lambda s: s["phase"] == "ended" and s["round"].get("deckPos") == 2, timeout=6, label="ox adv r2 auto ended (timer)")
        rd = hst["round"]
        assert_true(rd["revealed"] is True and rd["pointsAwarded"].get(client_id) == 150,
                    f"ox r2 auto-reveal/points wrong: revealed={rd.get('revealed')} pts={rd.get('pointsAwarded')}")
        assert_true(hst["round"]["autoNextAt"] and hst["round"]["setComplete"] is False, "ox r2 should schedule autoNext")
        mark = len(host.history)
        hst = await host.wait_state(lambda s: s["activeGame"] == "ox" and s["phase"] == "playing" and s["round"].get("deckPos") == 3, timeout=12, label="ox auto-next playing deckPos 3 (no countdown)")
        rd = hst["round"]
        cd_entries = [e for e in host.history[mark:] if e["activeGame"] == "ox" and e["phase"] == "countdown" and e.get("deckPos") == 3]
        assert_true(not cd_entries, f"auto-next 3rd OX question must skip the 3s countdown: {cd_entries}")
        assert_true(0 <= hst["serverTime"] - rd["startedAt"] < 1500,
                    f"auto-next 3rd OX question should start immediately: lag={hst['serverTime'] - rd['startedAt']}ms")
        assert_true(rd["question"] == deck3[2]["q"] and rd["level"] == "상" and rd["deckTotal"] == 3, f"auto-next 3rd question wrong: {rd.get('question')}")
        # 마지막 문제(3/3): 정답 → 타이머 종료로 자동 공개 → setComplete & 최종 1~5등 요약, 더 이상 자동 넘김 없음
        r = await aud.rpc("game:action", action={"type": "choice", "choice": "O"})
        assert_true(r["ok"], f"audience answer on 3/3 must be accepted: {r}")
        hst = await host.wait_state(lambda s: s["phase"] == "ended" and s["round"].get("deckPos") == 3, timeout=6, label="ox adv r3 auto ended (timer)")
        rd = hst["round"]
        assert_true(rd["revealed"] is True and rd["pointsAwarded"].get(client_id) == 150,
                    f"ox r3 auto-reveal/points wrong: revealed={rd.get('revealed')} pts={rd.get('pointsAwarded')}")
        assert_true(rd["setComplete"] is True and not rd.get("autoNextAt"), f"last question should setComplete without autoNext: {rd.get('setComplete')} {rd.get('autoNextAt')}")
        assert_true("세트 완료" in rd["summary"] and "OX 최종 1~5등" in rd["summary"] and "1위" in rd["summary"],
                    f"ox set-complete summary missing final 1~5등: {rd['summary']}")
        assert_true(hst["oxPoints"].get(client_id) == 450, f"ox cumulative points should be 150*3=450: {hst['oxPoints']}")
        print(f"   OK: 3문제 덱 자동 진행 (3s 타이머 자동 공개 · 하→중→상) 완주 · 최종 요약: ...{rd['summary'][-64:]}")
        await asyncio.sleep(6.0)
        hst = await host.wait_state(lambda s: s["activeGame"] == "ox", timeout=1, label="ox after complete still")
        assert_true(hst["phase"] == "ended" and hst["round"].get("deckPos") == 3, f"set should not loop after last question: {hst['phase']} {hst['round'].get('deckPos')}")

        # ⚡ 먼저 누른 순서대로 차등 점수: 1번째 +150P · 2번째 +120P · 3번째 +100P · 4번째 이후 +80P · 오답/미응답 0P
        print("11b) OX press-order points 150/120/100/80 ...")
        op_cids = ["oxp" + str(i) + "-" + uuid.uuid4().hex[:6] for i in range(1, 5)]
        async with WSClient("audience") as op1, WSClient("audience") as op2, WSClient("audience") as op3, WSClient("audience") as op4:
            for idx, cl in enumerate((op1, op2, op3, op4)):
                rj = await cl.rpc("player:join", clientId=op_cids[idx], nickname=f"순서{idx + 1}", team="auto")
                assert_true(rj["ok"], f"ox order player join failed: {rj}")
            await host.wait_state(lambda s: all(any(p["id"] == c for p in s["players"]) for c in op_cids) and s["connectedCount"] == 5,
                                  timeout=4, label="ox order 5 players ready")
            r = await remote.rpc("game:start", game="ox", config={"question": "누가 제일 빠를까? 정답은 O", "answer": "O", "explain": "빠른 순서 점수", "duration": 5})
            assert_true(r["ok"], r)
            await host.wait_state(lambda s: s["activeGame"] == "ox" and s["phase"] == "playing", timeout=6, label="ox order playing")
            # 정답 순서: 테스터(1번째) → 순서1(2번째) → 순서2(3번째) → 순서3(4번째) / 순서4는 오답
            for cl, ch in ((aud, "O"), (op1, "O"), (op2, "O"), (op3, "O"), (op4, "X")):
                rr = await cl.rpc("game:action", action={"type": "choice", "choice": ch})
                assert_true(rr["ok"], f"ox order submit failed: {rr}")
                await asyncio.sleep(0.06)
            await remote.rpc("game:control", action="finish")
            hst = await host.wait_state(lambda s: s["activeGame"] == "ox" and s["phase"] == "ended", timeout=4, label="ox order ended")
            rd = hst["round"]
            pa = rd["pointsAwarded"]
            assert_true(pa.get(client_id) == 150 and pa.get(op_cids[0]) == 120 and pa.get(op_cids[1]) == 100 and pa.get(op_cids[2]) == 80 and pa.get(op_cids[3], 0) == 0,
                        f"press-order points should be 150/120/100/80/0: {pa}")
            co = rd.get("correctOrder") or []
            assert_true([c["clientId"] for c in co][:4] == [client_id, op_cids[0], op_cids[1], op_cids[2]]
                        and [c["order"] for c in co][:4] == [1, 2, 3, 4] and [c["points"] for c in co][:4] == [150, 120, 100, 80],
                        f"correctOrder rows wrong: {co}")
            assert_true(all(c["responseMs"] >= 0 for c in co[:4]) and co[0]["responseMs"] <= co[3]["responseMs"],
                        f"correctOrder response times wrong: {co}")
            assert_true("+150P" in rd["summary"] and "1번째 정답" in rd["summary"] and "초)" in rd["summary"],
                        f"ox summary should mention 1번째 정답 +150P and response time: {rd['summary']}")
            ast = await aud.wait_state(lambda s: s["activeGame"] == "ox" and s["phase"] == "ended", timeout=3, label="aud ox order ended")
            my_row = ast.get("my") or {}
            assert_true("1번째 정답" in my_row["standing"]["extra"] and "+150P" in my_row["standing"]["extra"] and "초" in my_row["standing"]["extra"],
                        f"ox own standing extra should include order/time/points: {my_row.get('standing')}")
            assert_true(my_row.get("order") == 1 and "responseMs" in my_row,
                        f"public answer order/responseMs missing: {my_row}")
            print(f"   OK: OX 먼저 누른 순서 점수 150/120/100/80 (+오답 0P) · correctOrder/반응시간 공개 확인")
        await host.wait_state(lambda s: s["connectedCount"] == 1, timeout=3, label="ox order extra players left")

        # 자동 넘김 취소: 정답 공개 후 대기 중 game:control cancel_auto → 다음 문제로 넘어가지 않음
        r = await remote.rpc("game:start", game="ox", config={**base_cfg, "deckTotal": 2, "deck": deck3[:2]})
        assert_true(r["ok"], r)
        await host.wait_state(lambda s: s["activeGame"] == "ox" and s["phase"] == "playing" and s["round"].get("deckPos") == 1, timeout=6, label="ox cancel-test playing")
        await aud.rpc("game:action", action={"type": "choice", "choice": "O"})
        await remote.rpc("game:control", action="finish")
        await host.wait_state(lambda s: s["phase"] == "ended" and s["round"].get("autoNextAt"), timeout=3, label="ox cancel-test ended w/ autoNextAt")
        r = await remote.rpc("game:control", action="cancel_auto")
        assert_true(r["ok"], f"cancel_auto should be allowed while waiting: {r}")
        await host.wait_state(lambda s: s["phase"] == "ended" and not s["round"].get("autoNextAt") and s["round"].get("autoNext") is False,
                              timeout=2, label="ox auto-next cancelled")
        await asyncio.sleep(6.0)
        assert_true((await host.wait_state(lambda s: s["activeGame"] == "ox", timeout=1, label="ox after cancel"))["phase"] == "ended",
                    "cancelled auto-next should not start next question")
        print("   OK: game:control cancel_auto cancels pending auto-next")

        # 자동 다음 문제 토글 OFF (수동 모드) → 자동으로 넘어가지 않고, ▶ 다음 문제(ox:next)로 2/3 → 3/3 → 세트 완료
        r = await remote.rpc("ox:set_auto_next", enabled=False)
        assert_true(r["ok"] and r.get("oxAutoNext") is False, f"ox:set_auto_next OFF failed: {r}")
        await host.wait_state(lambda s: s.get("oxAutoNext") is False, timeout=2, label="oxAutoNext OFF broadcast")
        r = await remote.rpc("game:start", game="ox", config={**base_cfg, "deckTotal": 3, "deck": deck3})
        assert_true(r["ok"], r)
        hst = await host.wait_state(lambda s: s["activeGame"] == "ox" and s["phase"] == "playing" and s["round"].get("deckPos") == 1, timeout=6, label="ox manual r1 playing")
        rd = hst["round"]
        assert_true(rd["autoNext"] is False and rd["hasNext"] is True and rd["nextPos"] == 2 and rd["setComplete"] is False,
                    f"manual OX r1 meta wrong: autoNext={rd.get('autoNext')} hasNext={rd.get('hasNext')} nextPos={rd.get('nextPos')} setComplete={rd.get('setComplete')}")
        # 진행 중(정답 공개 전)에도 ⏭ 다음 문제(ox:next)는 강제 넘김으로 동작합니다
        # (여기서는 수동 모드 ended 흐름을 이어서 확인하기 위해 진행 중 강제 넘김은 아래 12b 섹션에서 검증)
        await aud.rpc("game:action", action={"type": "choice", "choice": "O"})
        await remote.rpc("game:control", action="finish")
        hst = await host.wait_state(lambda s: s["phase"] == "ended" and s["round"].get("deckPos") == 1, timeout=3, label="ox manual r1 ended")
        rd = hst["round"]
        assert_true(not rd.get("autoNextAt"), "autoNext OFF should not schedule an auto-next timer")
        assert_true(rd.get("hasNext") is True and rd.get("nextPos") == 2 and rd.get("setComplete") is False,
                    f"manual OX r1 ended meta wrong: hasNext={rd.get('hasNext')} nextPos={rd.get('nextPos')} setComplete={rd.get('setComplete')}")
        await asyncio.sleep(5.6)
        hst = await host.wait_state(lambda s: s["activeGame"] == "ox", timeout=1, label="ox manual still ended after wait")
        assert_true(hst["phase"] == "ended" and hst["round"].get("deckPos") == 1, "manual OX must NOT auto-advance")
        # ▶ 다음 문제 (ox:next) on /remote → 2/3 문제가 3초 카운트다운 없이 바로 시작
        mark = len(host.history)
        r = await remote.rpc("ox:next")
        assert_true(r["ok"] and r.get("deckPos") == 2 and r.get("deckTotal") == 3, f"ox:next failed: {r}")
        hst = await host.wait_state(lambda s: s["activeGame"] == "ox" and s["phase"] == "playing" and s["round"].get("deckPos") == 2, timeout=3, label="ox manual r2 playing after next")
        rd = hst["round"]
        cd_entries = [e for e in host.history[mark:] if e["activeGame"] == "ox" and e["phase"] == "countdown" and e.get("deckPos") == 2]
        assert_true(not cd_entries, f"manual next 2nd question must skip countdown: {cd_entries}")
        assert_true(rd["question"] == deck3[1]["q"] and rd["answer"] == "X" and rd["level"] == "중" and rd["autoNext"] is False and rd["hasNext"] is True and rd["nextPos"] == 3,
                    f"manual next r2 wrong: {rd.get('question')} / {rd.get('answer')} / {rd.get('level')} autoNext={rd.get('autoNext')}")
        await aud.rpc("game:action", action={"type": "choice", "choice": "X"})
        await remote.rpc("game:control", action="finish")
        hst = await host.wait_state(lambda s: s["phase"] == "ended" and s["round"].get("deckPos") == 2, timeout=3, label="ox manual r2 ended")
        assert_true(hst["round"]["hasNext"] is True and hst["round"]["nextPos"] == 3 and not hst["round"].get("autoNextAt"),
                    f"manual OX r2 ended meta wrong: {hst['round'].get('hasNext')} {hst['round'].get('nextPos')} {hst['round'].get('autoNextAt')}")
        # /host 쪽에서도 같은 ▶ 다음 문제 (ox:next) → 3/3 마지막 문제
        mark = len(host.history)
        r = await host.rpc("ox:next")
        assert_true(r["ok"] and r.get("deckPos") == 3 and r.get("deckTotal") == 3, f"host ox:next failed: {r}")
        hst = await host.wait_state(lambda s: s["activeGame"] == "ox" and s["phase"] == "playing" and s["round"].get("deckPos") == 3, timeout=3, label="ox manual r3 playing after host next")
        rd = hst["round"]
        cd_entries = [e for e in host.history[mark:] if e["activeGame"] == "ox" and e["phase"] == "countdown" and e.get("deckPos") == 3]
        assert_true(not cd_entries, f"host manual next 3rd question must skip countdown: {cd_entries}")
        assert_true(rd["question"] == deck3[2]["q"] and rd["answer"] == "O" and rd["level"] == "상" and rd["hasNext"] is False and rd["setComplete"] is False,
                    f"manual next r3 wrong: {rd.get('question')} / {rd.get('level')} hasNext={rd.get('hasNext')}")
        await aud.rpc("game:action", action={"type": "choice", "choice": "O"})
        await remote.rpc("game:control", action="finish")
        hst = await host.wait_state(lambda s: s["phase"] == "ended" and s["round"].get("deckPos") == 3, timeout=3, label="ox manual r3 ended")
        rd = hst["round"]
        assert_true(rd.get("setComplete") is True and rd.get("hasNext") is False and not rd.get("autoNextAt"),
                    f"manual last question should setComplete: setComplete={rd.get('setComplete')} hasNext={rd.get('hasNext')} autoNextAt={rd.get('autoNextAt')}")
        assert_true("세트 완료" in rd["summary"] and "OX 최종 1~5등" in rd["summary"], f"manual set-complete summary missing: {rd['summary']}")
        r = await remote.rpc("ox:next")
        assert_true(not r["ok"] and r.get("setComplete") is True, f"ox:next on last question should report setComplete: {r}")
        await asyncio.sleep(0.5)
        hst = await host.wait_state(lambda s: s["activeGame"] == "ox", timeout=1, label="ox manual complete stays ended")
        assert_true(hst["phase"] == "ended" and hst["round"].get("deckPos") == 3, "last manual question must stay ended")
        print("   OK: 수동 모드(자동 OFF) — 자동 넘김 없음 → /remote ox:next(2/3) → /host ox:next(3/3, 카운트다운 생략) → 세트 완료 요약")
        r = await remote.rpc("ox:set_auto_next", enabled=True)
        assert_true(r["ok"] and r.get("oxAutoNext") is True, f"ox:set_auto_next ON failed: {r}")
        await host.wait_state(lambda s: s.get("oxAutoNext") is True, timeout=2, label="oxAutoNext ON broadcast")

        # 10초 타이머 종료(타임아웃) 시 자동으로 정답·해설 공개 (+ 커스텀 duration 클램프)
        r = await remote.rpc("game:start", game="ox", config={"question": "OX 타임아웃 테스트: 정답은 O", "answer": "O", "explain": "타임아웃 해설", "duration": 3})
        assert_true(r["ok"], r)
        hst = await host.wait_state(lambda s: s["activeGame"] == "ox" and s["phase"] == "playing", timeout=6, label="ox timeout playing")
        assert_true(hst["round"]["duration"] == 3 and hst["round"]["autoNext"] is False, f"custom duration/autoNext wrong: {hst['round'].get('duration')} autoNext={hst['round'].get('autoNext')}")
        t0 = time.monotonic()
        hst = await host.wait_state(lambda s: s["activeGame"] == "ox" and s["phase"] == "ended", timeout=6, label="ox timeout auto reveal")
        assert_true(hst["round"]["revealed"] is True and "타임아웃 해설" in hst["round"]["summary"], f"timeout should auto-reveal: {hst['round'].get('summary')}")
        print(f"   OK: timeout auto-revealed after {time.monotonic() - t0:.2f}s (3s duration)")

        # ------------------------------------------------------------ 12. 🔤 초성 퀴즈 — 카테고리·난이도 덱 · 포인트 · 자동 다음 문제
        print("12) 🔤 Chosung quiz — category/difficulty deck, points (150/120/100/80), auto-next, reset ...")
        await remote.rpc("game:select", game="chosung")
        await host.wait_state(lambda s: s["activeGame"] == "chosung" and s["phase"] == "idle", label="cs idle")
        await aud.wait_state(lambda s: s["activeGame"] == "chosung" and s["phase"] == "idle", label="aud cs idle")
        r = await remote.rpc("chosung:reset_points")
        assert_true(r["ok"] and all(v == 0 for v in (r.get("chosungPoints") or {}).values()) and r.get("chosungRoundsPlayed") == 0, f"chosung:reset_points failed: {r}")
        hst = await host.wait_state(lambda s: s.get("chosungAutoNext") is True and s.get("chosungRoundsPlayed") == 0, timeout=2, label="chosung initial state")
        assert_true(hst["chosungAutoNext"] is True, "chosungAutoNext should default ON")
        cid_ca = "csa-" + uuid.uuid4().hex[:8]
        cid_cb = "csb-" + uuid.uuid4().hex[:8]
        cs_deck = [
            {"answer": "사자", "chosung": "ㅅㅈ", "hint": "백수의 왕", "level": "하"},
            {"answer": "호랑이", "chosung": "ㅎㄹㅇ", "hint": "산속의 맹수", "level": "중"},
        ]
        async with WSClient("audience") as cs_a, WSClient("audience") as cs_b:
            assert_true((await cs_a.rpc("player:join", clientId=cid_ca, nickname="초성A", team="auto"))["ok"], "cs_a join failed")
            assert_true((await cs_b.rpc("player:join", clientId=cid_cb, nickname="초성B", team="auto"))["ok"], "cs_b join failed")
            await host.wait_state(lambda s: s["connectedCount"] == 3, timeout=3, label="cs 3 players")
            cs_cfg = {"answer": "사자", "chosung": "ㅅㅈ", "hint": "백수의 왕", "category": "🐾 동물", "level": "하",
                      "deckPos": 1, "deckTotal": 2, "deck": cs_deck}
            r = await remote.rpc("game:start", game="chosung", config=cs_cfg)
            assert_true(r["ok"], r)
            hst = await host.wait_state(lambda s: s["activeGame"] == "chosung" and s["phase"] == "countdown" and s["round"].get("deckPos") == 1, timeout=3, label="cs r1 countdown")
            assert_true(0 < hst["countdownEndsAt"] - hst["serverTime"] <= 3000, "first chosung question should keep 3s countdown")
            hst = await host.wait_state(lambda s: s["activeGame"] == "chosung" and s["phase"] == "playing", timeout=6, label="cs r1 playing")
            rd = hst["round"]
            assert_true(rd["duration"] == 15 and abs((rd["endsAt"] - rd["startedAt"]) - 15000) < 50, f"chosung default duration should be 15s: {rd.get('duration')}")
            assert_true(rd["level"] == "하" and rd["deckPos"] == 1 and rd["deckTotal"] == 2 and rd["autoNext"] is True and rd["setComplete"] is False,
                        f"chosung round1 meta wrong: level={rd.get('level')} pos={rd.get('deckPos')} total={rd.get('deckTotal')} autoNext={rd.get('autoNext')} setComplete={rd.get('setComplete')}")
            await aud.wait_state(lambda s: s["activeGame"] == "chosung" and s["phase"] == "playing" and s["round"].get("deckPos") == 1 and s["round"].get("level") == "하", timeout=3, label="aud cs r1")
            # 빠른 정답 순: 테스터(1위 +150) → 초성A(2위 +120) / 초성B 오답(0)
            r1 = await aud.rpc("game:action", action={"type": "submit", "text": "사자"})
            r2 = await cs_a.rpc("game:action", action={"type": "submit", "text": "사자"})
            r3 = await cs_b.rpc("game:action", action={"type": "submit", "text": "멍멍"})
            assert_true(r1["ok"] and r1.get("correct") and r1.get("points") == 150, f"chosung 1st correct should preview +150P: {r1}")
            assert_true(r2["ok"] and r2.get("correct") and r2.get("points") == 120, f"chosung 2nd correct should preview +120P: {r2}")
            assert_true(r3["ok"] and r3.get("correct") is False and r3.get("points") == 0, f"chosung wrong should be 0P: {r3}")
            # 전원 제출 → 자동 정답 공개(800ms)
            hst = await host.wait_state(lambda s: s["activeGame"] == "chosung" and s["phase"] == "ended" and s["round"].get("deckPos") == 1, timeout=4, label="cs r1 auto ended")
            rd = hst["round"]
            pa = rd["pointsAwarded"]
            assert_true(pa.get(client_id) == 150 and pa.get(cid_ca) == 120 and pa.get(cid_cb) == 0, f"chosung r1 points wrong: {pa}")
            assert_true(hst["chosungPoints"].get(client_id) == 150 and hst["chosungPoints"].get(cid_ca) == 120 and hst["chosungPoints"].get(cid_cb, 0) == 0,
                        f"chosungPoints map wrong: {hst['chosungPoints']}")
            assert_true(hst["chosungRoundsPlayed"] == 1, f"chosungRoundsPlayed should be 1: {hst['chosungRoundsPlayed']}")
            rk = hst["chosungRanking"]
            assert_true(rk[0]["clientId"] == client_id and rk[0]["points"] == 150 and rk[1]["clientId"] == cid_ca and rk[1]["points"] == 120,
                        f"chosung ranking wrong: {rk[:3]}")
            assert_true(rd["autoNextAt"] and rd["setComplete"] is False, "chosung r1 should schedule autoNext")
            cs_remaining = rd["autoNextAt"] - hst["serverTime"]
            assert_true(hst.get("autoNextDelayMs") == 5000 and 4500 <= cs_remaining <= 5000,
                        f"chosung auto-next delay should be ~5s: remaining={cs_remaining}ms autoNextDelayMs={hst.get('autoNextDelayMs')}")
            # 자동 다음 문제(2/2) → 5초 뒤 3초 카운트다운 없이 바로 시작 (OX 와 동일)
            mark = len(host.history)
            hst = await host.wait_state(lambda s: s["activeGame"] == "chosung" and s["phase"] == "playing" and s["round"].get("deckPos") == 2, timeout=12, label="cs auto-next playing deckPos 2 (no countdown)")
            rd = hst["round"]
            cd_entries = [e for e in host.history[mark:] if e["activeGame"] == "chosung" and e["phase"] == "countdown" and e.get("deckPos") == 2]
            assert_true(not cd_entries, f"chosung auto-next 2nd question must skip the 3s countdown: {cd_entries}")
            assert_true(0 <= hst["serverTime"] - rd["startedAt"] < 1500,
                        f"chosung auto-next 2nd question should start immediately: lag={hst['serverTime'] - rd['startedAt']}ms")
            assert_true(rd["chosung"] == "ㅎㄹㅇ" and rd["hint"] == "산속의 맹수" and rd["level"] == "중" and rd["answer"] == "호랑이",
                        f"chosung auto-next question wrong: {rd.get('chosung')} {rd.get('hint')} {rd.get('level')}")
            r = await aud.rpc("game:action", action={"type": "submit", "text": "호랑이"})
            assert_true(r["ok"] and r.get("correct") and r.get("points") == 150, f"chosung r2 submit wrong: {r}")
            await remote.rpc("game:control", action="finish")
            hst = await host.wait_state(lambda s: s["activeGame"] == "chosung" and s["phase"] == "ended" and s["round"].get("deckPos") == 2, timeout=4, label="cs r2 ended")
            rd = hst["round"]
            assert_true(rd["pointsAwarded"].get(client_id) == 150 and rd["pointsAwarded"].get(cid_ca) == 0, f"chosung r2 points wrong: {rd['pointsAwarded']}")
            assert_true(hst["chosungPoints"][client_id] == 300 and hst["chosungPoints"].get(cid_ca) == 120, f"chosung accumulation wrong: {hst['chosungPoints']}")
            assert_true(rd["setComplete"] is True and not rd.get("autoNextAt"), f"chosung last question should setComplete: {rd.get('setComplete')} {rd.get('autoNextAt')}")
            assert_true("세트 완료" in rd["summary"] and "초성 최종 1~5등" in rd["summary"], f"chosung final summary missing: {rd['summary']}")
            cco = rd.get("correctOrder") or []
            assert_true(len(cco) >= 1 and cco[0]["clientId"] == client_id and cco[0]["order"] == 1 and cco[0]["points"] == 150
                        and "responseMs" in cco[0], f"chosung correctOrder wrong: {cco}")
            assert_true(rd.get("deck") and rd["deck"][0].get("answer") == "사자" and rd.get("deckTotal") == 2,
                        f"host round should carry the deck for '새 세트 시작' after setComplete: {rd.get('deck')}")
            print(f"   OK: 초성 2문제 덱 자동 진행 · +150/+120/+0P 누적 300P · 최종 요약: ...{rd['summary'][-56:]}")
            # chosung:set_auto_next OFF/ON (OX 토글과 별개)
            r = await remote.rpc("chosung:set_auto_next", enabled=False)
            assert_true(r["ok"] and r.get("chosungAutoNext") is False and r.get("oxAutoNext") is True, f"chosung:set_auto_next OFF failed: {r}")
            await host.wait_state(lambda s: s.get("chosungAutoNext") is False and s.get("oxAutoNext") is True, timeout=2, label="chosungAutoNext OFF")
            # 수동 모드(자동 OFF): chosung:next 로도 2/2 문제를 이어서 출제하고 마지막 문제는 세트 완료
            r = await remote.rpc("game:start", game="chosung", config=cs_cfg)
            assert_true(r["ok"], r)
            hst = await host.wait_state(lambda s: s["activeGame"] == "chosung" and s["phase"] == "playing" and s["round"].get("deckPos") == 1, timeout=6, label="cs manual r1 playing")
            rd = hst["round"]
            assert_true(rd["autoNext"] is False and rd["hasNext"] is True and rd["nextPos"] == 2 and rd["setComplete"] is False,
                        f"manual chosung r1 meta wrong: autoNext={rd.get('autoNext')} hasNext={rd.get('hasNext')} nextPos={rd.get('nextPos')}")
            r = await aud.rpc("game:action", action={"type": "submit", "text": "사자"})
            assert_true(r["ok"], r)
            await remote.rpc("game:control", action="finish")
            hst = await host.wait_state(lambda s: s["activeGame"] == "chosung" and s["phase"] == "ended" and s["round"].get("deckPos") == 1, timeout=4, label="cs manual r1 ended")
            rd = hst["round"]
            assert_true(not rd.get("autoNextAt") and rd.get("hasNext") is True and rd.get("nextPos") == 2,
                        f"manual chosung r1 ended meta wrong: {rd.get('autoNextAt')} {rd.get('hasNext')} {rd.get('nextPos')}")
            await asyncio.sleep(1.2)
            hst = await host.wait_state(lambda s: s["activeGame"] == "chosung", timeout=1, label="cs manual still ended")
            assert_true(hst["phase"] == "ended" and hst["round"].get("deckPos") == 1, "manual chosung must NOT auto-advance")
            mark = len(host.history)
            r = await host.rpc("chosung:next")
            assert_true(r["ok"] and r.get("deckPos") == 2 and r.get("deckTotal") == 2, f"chosung:next failed: {r}")
            hst = await host.wait_state(lambda s: s["activeGame"] == "chosung" and s["phase"] == "playing" and s["round"].get("deckPos") == 2, timeout=3, label="cs manual r2 playing after next")
            rd = hst["round"]
            cd_entries = [e for e in host.history[mark:] if e["activeGame"] == "chosung" and e["phase"] == "countdown" and e.get("deckPos") == 2]
            assert_true(not cd_entries, f"manual chosung next must skip countdown: {cd_entries}")
            assert_true(rd["answer"] == "호랑이" and rd["chosung"] == "ㅎㄹㅇ" and rd["level"] == "중" and rd["autoNext"] is False and rd["hasNext"] is False,
                        f"manual chosung r2 wrong: {rd.get('answer')} {rd.get('chosung')} {rd.get('level')} autoNext={rd.get('autoNext')} hasNext={rd.get('hasNext')}")
            await remote.rpc("game:control", action="finish")
            hst = await host.wait_state(lambda s: s["activeGame"] == "chosung" and s["phase"] == "ended" and s["round"].get("deckPos") == 2, timeout=3, label="cs manual r2 ended")
            rd = hst["round"]
            assert_true(rd.get("setComplete") is True and rd.get("hasNext") is False and not rd.get("autoNextAt"),
                        f"manual chosung last question should setComplete: {rd.get('setComplete')} {rd.get('hasNext')}")
            assert_true("세트 완료" in rd["summary"] and "초성 최종 1~5등" in rd["summary"], f"manual chosung set-complete summary missing: {rd['summary']}")
            print("   OK: 초성 수동 모드(자동 OFF) — 자동 넘김 없음 → /host chosung:next(2/2, 카운트다운 생략) → 세트 완료 요약")
            r = await remote.rpc("chosung:set_auto_next", enabled=True)
            assert_true(r["ok"] and r.get("chosungAutoNext") is True, f"chosung:set_auto_next ON failed: {r}")
            # chosung:reset_points 초기화
            r = await remote.rpc("chosung:reset_points")
            assert_true(r["ok"] and all(v == 0 for v in (r.get("chosungPoints") or {}).values()) and r.get("chosungRoundsPlayed") == 0, f"chosung:reset_points failed: {r}")
            await host.wait_state(lambda s: s.get("chosungRoundsPlayed") == 0 and all(v == 0 for v in (s.get("chosungPoints") or {}).values()), label="chosung reset cleared")
            print("   OK: chosung:set_auto_next OFF/ON + chosung:reset_points cleared")
            # 단일 문제: 초성 자동 생성(서울→ㅅㅇ) · 타임아웃 자동 공개
            r = await remote.rpc("game:start", game="chosung", config={"answer": "서울", "hint": "대한민국의 수도", "duration": 3})
            assert_true(r["ok"], r)
            hst = await host.wait_state(lambda s: s["activeGame"] == "chosung" and s["phase"] == "playing", timeout=6, label="cs timeout playing")
            assert_true(hst["round"]["duration"] == 3 and hst["round"]["autoNext"] is False and hst["round"]["chosung"] == "ㅅㅇ",
                        f"custom chosung wrong: {hst['round'].get('duration')} {hst['round'].get('chosung')} autoNext={hst['round'].get('autoNext')}")
            hst = await host.wait_state(lambda s: s["activeGame"] == "chosung" and s["phase"] == "ended", timeout=6, label="cs timeout auto reveal")
            assert_true(hst["round"]["revealed"] is True and "서울" in hst["round"]["summary"], f"chosung timeout should reveal: {hst['round'].get('summary')}")
            # 한 문제 더 정답(+150P) → game:winners:reset 이 초성 포인트도 함께 초기화
            r = await remote.rpc("game:start", game="chosung", config={"answer": "부산", "hint": "제2의 도시", "duration": 8})
            assert_true(r["ok"], r)
            await host.wait_state(lambda s: s["activeGame"] == "chosung" and s["phase"] == "playing", timeout=6, label="cs reset-test playing")
            r = await aud.rpc("game:action", action={"type": "submit", "text": "부산"})
            assert_true(r["ok"] and r.get("points") == 150, f"chosung reset-test submit failed: {r}")
            await remote.rpc("game:control", action="finish")
            await host.wait_state(lambda s: s["activeGame"] == "chosung" and s["phase"] == "ended" and s.get("chosungPoints", {}).get(client_id, 0) == 150,
                                  timeout=4, label="cs reset-test ended")
            r = await remote.rpc("game:winners:reset")
            assert_true(r["ok"], r)
            await host.wait_state(lambda s: s.get("chosungRoundsPlayed") == 0 and all(v == 0 for v in (s.get("chosungPoints") or {}).values()),
                                  timeout=2, label="winners reset clears chosung points")
            print("   OK: timeout auto-reveal ( Seoul→ㅅㅇ ), game:winners:reset also clears chosung points")
        await host.wait_state(lambda s: s["connectedCount"] == 1, timeout=2, label="cs extras disconnected")

        # ------------------------------------------------------------ 12b. ⏭ 초성·OX 강제 넘김(안전 버튼) — playing / ended(5초 대기 중) / autoNext OFF / 마지막 문제
        print("12b) ⏭ Chosung·OX manual force-next (playing / 5s auto-next wait / autoNext OFF / last question) ...")
        await remote.rpc("game:select", game="chosung")
        await host.wait_state(lambda s: s["activeGame"] == "chosung" and s["phase"] == "idle", label="cs force idle")
        await aud.wait_state(lambda s: s["activeGame"] == "chosung" and s["phase"] == "idle", label="aud cs force idle")
        r = await remote.rpc("chosung:set_auto_next", enabled=True)
        assert_true(r["ok"] and r.get("chosungAutoNext") is True, f"cs force autoNext ON failed: {r}")
        await remote.rpc("chosung:reset_points")
        await host.wait_state(lambda s: s.get("chosungAutoNext") is True and s.get("chosungRoundsPlayed") == 0, timeout=2, label="cs force base state")
        cs_deck4 = [
            {"answer": "사과", "chosung": "ㅅㄱ", "hint": "빨간 과일", "level": "하"},
            {"answer": "바나나", "chosung": "ㅂㄴㄴ", "hint": "노란 과일", "level": "하"},
            {"answer": "포도", "chosung": "ㅍㄷ", "hint": "보라색 과일", "level": "중"},
            {"answer": "수박", "chosung": "ㅅㅂ", "hint": "여름 과일", "level": "중"},
        ]
        cs4_cfg = {"answer": cs_deck4[0]["answer"], "chosung": cs_deck4[0]["chosung"], "hint": cs_deck4[0]["hint"],
                   "category": "🍎 과일·채소", "level": cs_deck4[0]["level"],
                   "deckPos": 1, "deckTotal": 4, "deck": cs_deck4, "duration": 20}
        r = await remote.rpc("game:start", game="chosung", config=cs4_cfg)
        assert_true(r["ok"], r)
        await host.wait_state(lambda s: s["activeGame"] == "chosung" and s["phase"] == "playing" and s["round"].get("deckPos") == 1, timeout=6, label="cs force Q1 playing")
        r = await aud.rpc("game:action", action={"type": "submit", "text": "사과"})
        assert_true(r["ok"] and r.get("points") == 150, f"cs force Q1 submit failed: {r}")
        # (1) 진행 중(정답 공개 전) 강제 넘김 → 현재 문제를 공개·채점 후 2/4 즉시 시작(카운트다운 생략)
        mark = len(host.history)
        r = await remote.rpc("chosung:next")
        assert_true(r["ok"] and r.get("deckPos") == 2 and r.get("forced") is True, f"chosung:next during playing failed: {r}")
        hst = await host.wait_state(lambda s: s["activeGame"] == "chosung" and s["phase"] == "playing" and s["round"].get("deckPos") == 2, timeout=2, label="cs force Q2 playing")
        cd_entries = [e for e in host.history[mark:] if e["activeGame"] == "chosung" and e["phase"] == "countdown" and e.get("deckPos") == 2]
        assert_true(not cd_entries, f"force-next 2nd question must skip countdown: {cd_entries}")
        assert_true(hst["chosungPoints"].get(client_id) == 150 and hst["chosungRoundsPlayed"] == 1,
                    f"force-next during playing should reveal+award previous question: pts={hst.get('chosungPoints')} rounds={hst.get('chosungRoundsPlayed')}")
        assert_true(hst["round"]["autoNext"] is True and hst["round"]["hasNext"] is True and hst["round"]["nextPos"] == 3,
                    f"force-next Q2 meta wrong: autoNext={hst['round'].get('autoNext')} hasNext={hst['round'].get('hasNext')} nextPos={hst['round'].get('nextPos')}")
        # (2) 공개 직후 5초 자동 넘김 대기 중 강제 넘김 → 타이머를 취소하고 1.5초 안에 3/4 시작
        await remote.rpc("game:control", action="finish")
        hst = await host.wait_state(lambda s: s["phase"] == "ended" and s["round"].get("deckPos") == 2 and s["round"].get("autoNextAt"), timeout=3, label="cs force Q2 ended w/ autoNextAt")
        remain_ms = hst["round"]["autoNextAt"] - hst["serverTime"]
        assert_true(remain_ms > 3500, f"auto-next wait should still be pending ~5s: {remain_ms}ms")
        t0 = time.monotonic()
        r = await host.rpc("chosung:next")
        assert_true(r["ok"] and r.get("deckPos") == 3 and r.get("forced") is False, f"chosung:next during auto-next wait failed: {r}")
        hst = await host.wait_state(lambda s: s["activeGame"] == "chosung" and s["phase"] == "playing" and s["round"].get("deckPos") == 3, timeout=2, label="cs force Q3 playing")
        waited = time.monotonic() - t0
        assert_true(waited < 1.5, f"force-next during auto-next wait should skip the 5s wait: waited={waited:.2f}s")
        # (3) 자동 다음 문제 OFF(수동 모드) ended → 강제 넘김 4/4
        r = await remote.rpc("chosung:set_auto_next", enabled=False)
        assert_true(r["ok"] and r.get("chosungAutoNext") is False, f"cs force autoNext OFF failed: {r}")
        await remote.rpc("game:control", action="finish")
        hst = await host.wait_state(lambda s: s["phase"] == "ended" and s["round"].get("deckPos") == 3, timeout=3, label="cs force Q3 ended manual")
        assert_true(not hst["round"].get("autoNextAt"), "autoNext OFF should not schedule an auto-next timer")
        r = await host.rpc("chosung:next")
        assert_true(r["ok"] and r.get("deckPos") == 4 and r.get("deckTotal") == 4, f"chosung:next manual mode failed: {r}")
        hst = await host.wait_state(lambda s: s["activeGame"] == "chosung" and s["phase"] == "playing" and s["round"].get("deckPos") == 4, timeout=2, label="cs force Q4 playing")
        assert_true(hst["round"]["hasNext"] is False, "4/4 should be the last question")
        # (4) 마지막 문제(4/4) 진행 중 강제 넘김 → 마지막 문제를 공개하고 세트 완료
        r = await remote.rpc("chosung:next")
        assert_true(not r["ok"] and r.get("setComplete") is True and r.get("revealedLast") is True, f"force-next on last question while playing wrong: {r}")
        hst = await host.wait_state(lambda s: s["phase"] == "ended" and s["round"].get("setComplete") is True, timeout=2, label="cs force setComplete")
        assert_true(hst["round"]["revealed"] is True and "4문제 세트 완료" in hst["round"]["summary"], f"force-next last question should reveal & complete: {hst['round'].get('summary')}")
        r = await remote.rpc("chosung:set_auto_next", enabled=True)
        assert_true(r["ok"] and r.get("chosungAutoNext") is True, f"cs force autoNext ON restore failed: {r}")
        # (5) OX 도 같은 헬퍼 — 진행 중 ox:next → 현재 문제 공개 후 2/2 즉시 시작
        await remote.rpc("game:select", game="ox")
        await host.wait_state(lambda s: s["activeGame"] == "ox" and s["phase"] == "idle", label="ox force idle")
        ox_deck2 = [
            {"q": "OX 강제 넘김 1번 문제", "answer": "O", "explain": "1번 해설", "level": "하"},
            {"q": "OX 강제 넘김 2번 문제", "answer": "X", "explain": "2번 해설", "level": "중"},
        ]
        r = await host.rpc("game:start", game="ox", config={"question": ox_deck2[0]["q"], "answer": "O", "explain": "1번 해설", "level": "하",
                                                             "deckPos": 1, "deckTotal": 2, "deck": ox_deck2, "duration": 20})
        assert_true(r["ok"], r)
        await host.wait_state(lambda s: s["activeGame"] == "ox" and s["phase"] == "playing" and s["round"].get("deckPos") == 1, timeout=6, label="ox force Q1 playing")
        mark = len(host.history)
        r = await host.rpc("ox:next")
        assert_true(r["ok"] and r.get("deckPos") == 2 and r.get("forced") is True, f"ox:next during playing failed: {r}")
        hst = await host.wait_state(lambda s: s["activeGame"] == "ox" and s["phase"] == "playing" and s["round"].get("deckPos") == 2, timeout=2, label="ox force Q2 playing")
        cd_entries = [e for e in host.history[mark:] if e["activeGame"] == "ox" and e["phase"] == "countdown" and e.get("deckPos") == 2]
        assert_true(not cd_entries, f"ox force-next 2nd question must skip countdown: {cd_entries}")
        assert_true(hst["oxRoundsPlayed"] == 1, f"ox force-next should have revealed previous question: rounds={hst.get('oxRoundsPlayed')}")
        await remote.rpc("game:control", action="finish")
        await host.wait_state(lambda s: s["phase"] == "ended" and s["round"].get("deckPos") == 2, timeout=3, label="ox force Q2 ended")
        print("   OK: ⏭ 초성 강제 넘김 — 진행 중(공개+채점 후 즉시) · 5초 자동 넘김 대기 중 즉시 취소 · 수동 모드 · 마지막 문제 공개/세트 완료 · OX 동일 동작")
        # 복구: 초성으로 돌려 두고 13번 섹션 진행
        await remote.rpc("game:select", game="chosung")
        await host.wait_state(lambda s: s["activeGame"] == "chosung" and s["phase"] == "idle", label="cs restore idle")

        # ------------------------------------------------------------ 13. 1~5등 결과 (럭키 드로우 제외) · 럭키 드로우만 당첨 인원/제외
        print("13) Top-5 results for non-lucky games · lucky draw keeps winnerCount/excludeWinners ...")
        r = await remote.rpc("room:config", winnerCount=1, excludeWinners=False)
        assert_true(r["ok"], r)
        cid_d = "topa-" + uuid.uuid4().hex[:8]
        cid_e = "topb-" + uuid.uuid4().hex[:8]
        async with WSClient("audience") as aud_d, WSClient("audience") as aud_e:
            assert_true((await aud_d.rpc("player:join", clientId=cid_d, nickname="탑5-A", team="auto"))["ok"], "aud_d join failed")
            assert_true((await aud_e.rpc("player:join", clientId=cid_e, nickname="탑5-B", team="auto"))["ok"], "aud_e join failed")
            await host.wait_state(lambda s: s["connectedCount"] == 3, timeout=3, label="top5 3 players")
            await remote.rpc("game:select", game="clicker")
            await host.wait_state(lambda s: s["activeGame"] == "clicker" and s["phase"] == "idle", label="clicker top5 idle")
            r = await remote.rpc("game:start", game="clicker", config={"duration": 8})
            assert_true(r["ok"], r)
            await host.wait_state(lambda s: s["activeGame"] == "clicker" and s["phase"] == "playing", timeout=6, label="clicker top5 playing")
            for _ in range(2):
                await aud.rpc("game:action", action={"type": "click"})
            for _ in range(4):
                await aud_d.rpc("game:action", action={"type": "click"})
            await aud_e.rpc("game:action", action={"type": "click"})
            await host.wait_state(lambda s: len(s["round"].get("rows") or []) == 3 and s["round"]["rows"][0]["count"] == 4 and s["round"]["rows"][-1]["count"] == 1,
                                  timeout=3, label="clicker top5 clicks")
            await remote.rpc("game:control", action="finish")
            hst = await host.wait_state(lambda s: s["activeGame"] == "clicker" and s["phase"] == "ended", timeout=4, label="clicker top5 ended")
            wins = hst["round"]["winners"]
            assert_true(len(wins) == 3 and [w["clientId"] for w in wins] == [cid_d, client_id, cid_e] and [w["count"] for w in wins] == [4, 2, 1],
                        f"non-lucky game should return full Top 5 (3 here), not winnerCount=1: {wins}")
            assert_true(hst["drawnCount"] == 0 and not hst.get("winnersHistory") and not hst.get("drawnIds"),
                        f"non-lucky results must not go into prize-draw drawn pool: drawn={hst['drawnCount']} hist={hst.get('winnersHistory')}")
            # winnerCount=2 & excludeWinners=True 여도 비-럭키 게임은 3명 전원 Top 5 + drawn 풀 미반영
            await remote.rpc("room:config", winnerCount=2, excludeWinners=True)
            await host.wait_state(lambda s: s["config"]["winnerCount"] == 2 and s["config"]["excludeWinners"] is True, timeout=2, label="config wc2 exclude on")
            r = await remote.rpc("game:start", game="clicker", config={"duration": 8})
            assert_true(r["ok"], r)
            await host.wait_state(lambda s: s["activeGame"] == "clicker" and s["phase"] == "playing", timeout=6, label="clicker wc2 playing")
            for _ in range(3):
                await aud_d.rpc("game:action", action={"type": "click"})
            await aud.rpc("game:action", action={"type": "click"})
            await aud_e.rpc("game:action", action={"type": "click"})
            await remote.rpc("game:control", action="finish")
            hst = await host.wait_state(lambda s: s["activeGame"] == "clicker" and s["phase"] == "ended" and s["round"].get("winners"), timeout=4, label="clicker wc2 ended")
            assert_true(len(hst["round"]["winners"]) == 3 and hst["drawnCount"] == 0,
                        f"winnerCount=2 setting should not limit non-lucky results or add to drawn pool: {len(hst['round']['winners'])} drawn={hst['drawnCount']}")
            # 이제 럭키 드로우: winnerCount=2 → 2명 당첨 + drawn 2명, drawnIds 공개
            await remote.rpc("game:select", game="lucky")
            await host.wait_state(lambda s: s["activeGame"] == "lucky" and s["phase"] == "idle", label="lucky idle")
            r = await remote.rpc("game:start", game="lucky", config={})
            assert_true(r["ok"], r)
            hst = await host.wait_state(lambda s: s["activeGame"] == "lucky" and s["phase"] == "playing", timeout=6, label="lucky playing")
            assert_true(hst["round"]["totalWinners"] == 2, f"lucky should use winnerCount=2: {hst['round'].get('totalWinners')}")
            hst = await host.wait_state(lambda s: s["activeGame"] == "lucky" and s["phase"] == "ended", timeout=20, label="lucky ended 2 winners")
            assert_true(len(hst["round"]["winners"]) == 2 and hst["drawnCount"] == 2, f"lucky 2 winners wrong: {hst['round'].get('winners')} drawn={hst['drawnCount']}")
            first_two = {w["clientId"] for w in hst["round"]["winners"]}
            assert_true(len(hst.get("drawnIds") or []) == 2, f"drawnIds should list 2 lucky winners: {hst.get('drawnIds')}")
            # 다시 럭키 드로우: winnerCount=1, excludeWinners=True → 이전 당첨자 2명 제외, 후보 1명만
            await remote.rpc("room:config", winnerCount=1, excludeWinners=True)
            await host.wait_state(lambda s: s["config"]["winnerCount"] == 1, timeout=2, label="wc1")
            r = await remote.rpc("game:start", game="lucky", config={})
            assert_true(r["ok"], r)
            hst = await host.wait_state(lambda s: s["activeGame"] == "lucky" and s["phase"] == "playing", timeout=6, label="lucky2 playing")
            cands = [c["id"] for c in (hst["round"].get("candidates") or [])]
            assert_true(len(cands) == 1 and cands[0] not in first_two, f"lucky excludeWinners should exclude previous 2 winners: {cands} previous={first_two}")
            await remote.rpc("game:control", action="finish")
            await host.wait_state(lambda s: s["activeGame"] == "lucky" and s["phase"] == "ended", timeout=4, label="lucky2 ended")
            print("   OK: non-lucky games show Top 5 regardless of winnerCount & never feed drawn pool; lucky uses winnerCount + excludeWinners")
        await remote.rpc("room:config", winnerCount=1, excludeWinners=False)
        await host.wait_state(lambda s: s["connectedCount"] == 1, timeout=2, label="top5 extras disconnected")

    print("\n✅ MAIN E2E SECTIONS PASSED")


async def run_chosung_auto_tests():
    """🔤 초성 10문제 세트 자동 다음 문제 전체 흐름 — 짧은 지연의 별도 테스트 서버에서 빠르게 검증.

    - 호스트 설정(host:start) / 리모트 설정(remote:start) 각각 10문제 자동 완주 (조기 공개·타이머 공개·수동 공개 혼합)
    - 🤖 시연 참가자 6명 + 초성 2문제 덱: 수동 조작 없이 자동 공개 → 자동 다음 문제 → 세트 완료 (라이브 멈춤 원인 회귀 방지)
    - 빈 덱(단일 문제) 시작: 멈추지 않고 정상 종료 + chosung:next는 "단일 문제" 명확한 안내
    """
    print("14) 🔤 Chosung 10-question auto-next full flow (host config / remote config / demo bots / empty deck) ...")
    env = dict(os.environ)
    env["QRREC_AUTO_NEXT_DELAY_MS"] = "200"
    env["QRREC_COUNTDOWN_MS"] = "400"
    proc = subprocess.Popen(
        [sys.executable, "-m", "uvicorn", "server:app", "--host", "127.0.0.1", "--port", str(PORT2), "--log-level", "warning"],
        cwd=str(ROOT), stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, env=env,
    )
    try:
        started = False
        for _ in range(80):
            await asyncio.sleep(0.15)
            try:
                with urllib.request.urlopen(BASE2 + "/api/health", timeout=1) as resp:
                    if resp.status == 200:
                        health2 = json.loads(resp.read())
                        assert_true(health2.get("autoNextDelayMs") == 200, f"chosung test server autoNextDelayMs env not applied: {health2}")
                        started = True
                        break
            except AssertionError:
                raise
            except Exception:
                pass
        if not started:
            raise RuntimeError("chosung auto-next test server did not start in time")

        deck10 = [
            {"answer": a, "chosung": c, "hint": h, "level": l}
            for a, c, h, l in [
                ("사자", "ㅅㅈ", "백수의 왕", "하"), ("호랑이", "ㅎㄹㅇ", "산속의 맹수", "중"),
                ("토끼", "ㅌㄲ", "긴 귀", "하"), ("기린", "ㄱㄹ", "긴 목", "하"),
                ("펭귄", "ㅍㄱ", "남극의 새", "중"), ("다람쥐", "ㄷㄹㅈ", "도토리", "중"),
                ("고슴도치", "ㄱㅅㄷㅊ", "등에 가시", "상"), ("카멜레온", "ㅋㅁㄹㅇ", "색깔 변화", "상"),
                ("플라밍고", "ㅍㄹㅁㄱ", "분홍색 새", "상"), ("불가사리", "ㅂㄱㅅㄹ", "별 모양", "상"),
            ]
        ]

        async def run_flow(label: str, starter_role: str, endings: list[str]):
            cid = "csauto-" + uuid.uuid4().hex[:8]
            async with WSClient("audience", ws_base=WS_BASE2) as aud2, WSClient("host", ws_base=WS_BASE2) as host2, \
                    WSClient("remote", "1234", ws_base=WS_BASE2) as remote2:
                r = await aud2.rpc("player:join", clientId=cid, nickname="자동진행", team="auto")
                assert_true(r["ok"], f"{label} join failed: {r}")
                await host2.wait_state(lambda s: s["connectedCount"] == 1, timeout=3, label=f"{label} player")
                await remote2.rpc("game:select", game="chosung")
                await host2.wait_state(lambda s: s["activeGame"] == "chosung" and s["phase"] == "idle", timeout=3, label=f"{label} idle")
                await remote2.rpc("chosung:reset_points")
                r = await remote2.rpc("chosung:set_auto_next", enabled=True)
                assert_true(r["ok"] and r.get("chosungAutoNext") is True, f"{label} autoNext ON failed: {r}")
                await host2.wait_state(lambda s: s.get("chosungAutoNext") is True and s.get("chosungRoundsPlayed") == 0, timeout=2, label=f"{label} base")
                starter = host2 if starter_role == "host" else remote2
                cfg0 = {"answer": deck10[0]["answer"], "chosung": deck10[0]["chosung"], "hint": deck10[0]["hint"],
                        "category": "🐾 동물", "level": deck10[0]["level"],
                        "deckPos": 1, "deckTotal": 10, "deck": deck10, "duration": 3}
                r = await starter.rpc("game:start", game="chosung", config=cfg0)
                assert_true(r["ok"], f"{label} start failed: {r}")
                hst = await host2.wait_state(lambda s: s["activeGame"] == "chosung" and s["phase"] == "countdown" and s["round"].get("deckPos") == 1,
                                             timeout=3, label=f"{label} Q1 countdown")
                assert_true(0 < hst["countdownEndsAt"] - hst["serverTime"] <= 3000, f"{label} Q1 countdown unreasonable")
                hst = await host2.wait_state(lambda s: s["activeGame"] == "chosung" and s["phase"] == "playing" and s["round"].get("deckPos") == 1,
                                             timeout=5, label=f"{label} Q1 playing")
                mark = len(host2.history)
                for qi in range(1, 11):
                    kind = endings[qi - 1]
                    hst = await host2.wait_state(lambda s, q=qi: s["activeGame"] == "chosung" and s["phase"] == "playing" and s["round"].get("deckPos") == q,
                                                 timeout=6, label=f"{label} Q{qi} playing")
                    rd = hst["round"]
                    assert_true(rd["deckTotal"] == 10 and rd["autoNext"] is True and rd["setComplete"] is False,
                                f"{label} Q{qi} meta wrong: total={rd.get('deckTotal')} autoNext={rd.get('autoNext')} setComplete={rd.get('setComplete')}")
                    assert_true(rd["answer"] == deck10[qi - 1]["answer"] and rd["chosung"] == deck10[qi - 1]["chosung"] and rd["level"] == deck10[qi - 1]["level"],
                                f"{label} Q{qi} question mismatch: {rd.get('answer')} {rd.get('chosung')} {rd.get('level')}")
                    if qi > 1:
                        cd_entries = [e for e in host2.history[mark:] if e["activeGame"] == "chosung" and e["phase"] == "countdown" and e.get("deckPos") == qi]
                        assert_true(not cd_entries, f"{label} auto-next Q{qi} must skip countdown: {cd_entries}")
                        assert_true(0 <= hst["serverTime"] - rd["startedAt"] < 1200,
                                    f"{label} Q{qi} should start right after auto-next: lag={hst['serverTime'] - rd['startedAt']}ms")
                    if kind == "early":
                        r = await aud2.rpc("game:action", action={"type": "submit", "text": rd["answer"]})
                        assert_true(r["ok"], f"{label} Q{qi} submit failed: {r}")
                        hst = await host2.wait_state(lambda s, q=qi: s["activeGame"] == "chosung" and s["phase"] == "ended" and s["round"].get("deckPos") == q,
                                                     timeout=4, label=f"{label} Q{qi} early reveal (all submitted)")
                        assert_true(hst["round"]["revealed"] is True and hst["round"]["correctCount"] == 1,
                                    f"{label} Q{qi} early reveal wrong: {hst['round'].get('correctCount')}")
                    elif kind == "timer":
                        hst = await host2.wait_state(lambda s, q=qi: s["activeGame"] == "chosung" and s["phase"] == "ended" and s["round"].get("deckPos") == q,
                                                     timeout=8, label=f"{label} Q{qi} timer reveal")
                        assert_true(hst["round"]["revealed"] is True and hst["round"]["submittedCount"] == 0,
                                    f"{label} Q{qi} timer reveal wrong: submitted={hst['round'].get('submittedCount')}")
                    elif kind == "manual":
                        await asyncio.sleep(0.12)
                        r = await remote2.rpc("game:control", action="finish")
                        assert_true(r["ok"], f"{label} Q{qi} manual finish failed: {r}")
                        hst = await host2.wait_state(lambda s, q=qi: s["activeGame"] == "chosung" and s["phase"] == "ended" and s["round"].get("deckPos") == q,
                                                     timeout=3, label=f"{label} Q{qi} manual reveal")
                        assert_true(hst["round"]["revealed"] is True, f"{label} Q{qi} manual reveal missing")
                    else:
                        raise AssertionError(f"unknown ending kind {kind}")
                    rd = hst["round"]
                    if qi < 10:
                        assert_true(rd["hasNext"] is True and rd["nextPos"] == qi + 1 and rd["setComplete"] is False and rd.get("autoNextAt"),
                                    f"{label} Q{qi} should schedule auto-next: hasNext={rd.get('hasNext')} nextPos={rd.get('nextPos')} setComplete={rd.get('setComplete')} autoNextAt={rd.get('autoNextAt')}")
                        nxt = await host2.wait_state(lambda s, q=qi + 1: s["activeGame"] == "chosung" and s["phase"] == "playing" and s["round"].get("deckPos") == q,
                                                     timeout=5, label=f"{label} auto-next Q{qi + 1}")
                        assert_true(nxt["round"]["revealed"] is False, f"{label} auto-next Q{qi + 1} should start unrevealed")
                    else:
                        assert_true(rd["setComplete"] is True and rd["hasNext"] is False and not rd.get("autoNextAt"),
                                    f"{label} Q10 should setComplete without auto-next: setComplete={rd.get('setComplete')} hasNext={rd.get('hasNext')} autoNextAt={rd.get('autoNextAt')}")
                        assert_true("10문제 세트 완료" in rd["summary"] and "초성 최종 1~5등" in rd["summary"],
                                    f"{label} final summary missing: {rd.get('summary')}")
                        assert_true(hst["chosungRoundsPlayed"] == 10, f"{label} rounds played should be 10: {hst.get('chosungRoundsPlayed')}")
                await asyncio.sleep(0.5)
                assert_true(host2.st["phase"] == "ended" and host2.st["round"].get("deckPos") == 10,
                            f"{label} should stay ended at 10/10: {host2.st['phase']} {host2.st['round'].get('deckPos')}")
            print(f"   OK: {label} — 10문제 자동 완주 (early {endings.count('early')} · timer {endings.count('timer')} · manual {endings.count('manual')}) → 10/10 setComplete, 멈춤 없음")

        await run_flow("호스트 설정(host:start)", "host",
                       ["early", "timer", "manual", "early", "early", "manual", "early", "timer", "early", "early"])
        await run_flow("리모트 설정(remote:start)", "remote",
                       ["early", "early", "manual", "early", "timer", "early", "early", "early", "early", "early"])

        # 🤖 시연 참가자 6명 + 초성 2문제 덱: 수동 조작 없이 자동 공개 → 자동 다음 문제 → 세트 완료
        async with WSClient("host", ws_base=WS_BASE2) as host3, WSClient("remote", "1234", ws_base=WS_BASE2) as remote3:
            await remote3.rpc("game:select", game="chosung")
            await host3.wait_state(lambda s: s["activeGame"] == "chosung" and s["phase"] == "idle", timeout=3, label="demo cs idle")
            await remote3.rpc("chosung:reset_points")
            r = await remote3.rpc("chosung:set_auto_next", enabled=True)
            assert_true(r["ok"] and r.get("chosungAutoNext") is True, f"demo cs autoNext ON failed: {r}")
            r = await remote3.rpc("demo:set", enabled=True)
            assert_true(r["ok"] and r.get("demoEnabled"), f"demo enable failed: {r}")
            await host3.wait_state(lambda s: s["demoEnabled"] and sum(1 for p in s["players"] if p.get("demo")) == 6, timeout=4, label="demo cs 6 bots")
            demo_deck = [
                {"answer": "사자", "chosung": "ㅅㅈ", "hint": "백수의 왕", "level": "하"},
                {"answer": "호랑이", "chosung": "ㅎㄹㅇ", "hint": "산속의 맹수", "level": "중"},
            ]
            t0 = time.monotonic()
            r = await remote3.rpc("game:start", game="chosung", config={"answer": "사자", "chosung": "ㅅㅈ", "hint": "백수의 왕",
                                                                        "category": "🐾 동물", "level": "하",
                                                                        "deckPos": 1, "deckTotal": 2, "deck": demo_deck, "duration": 15})
            assert_true(r["ok"], r)
            hst = await host3.wait_state(lambda s: s["activeGame"] == "chosung" and s["phase"] == "ended" and s["round"].get("deckPos") == 1,
                                         timeout=12, label="demo cs Q1 auto ended (no manual finish)")
            assert_true(time.monotonic() - t0 < 11.0, f"demo chosung Q1 should auto-reveal without manual finish: {time.monotonic() - t0:.1f}s")
            assert_true(hst["round"]["revealed"] is True and hst["round"]["submittedCount"] == 6,
                        f"demo cs Q1 reveal wrong: submitted={hst['round'].get('submittedCount')} revealed={hst['round'].get('revealed')}")
            assert_true(hst["round"].get("autoNextAt") and hst["round"]["hasNext"] is True, "demo cs Q1 should schedule auto-next")
            hst = await host3.wait_state(lambda s: s["activeGame"] == "chosung" and s["phase"] == "playing" and s["round"].get("deckPos") == 2,
                                         timeout=5, label="demo cs Q2 auto started")
            assert_true(0 <= hst["serverTime"] - hst["round"]["startedAt"] < 1000,
                        f"demo cs Q2 should start right away: lag={hst['serverTime'] - hst['round']['startedAt']}")
            hst = await host3.wait_state(lambda s: s["activeGame"] == "chosung" and s["phase"] == "ended" and s["round"].get("deckPos") == 2,
                                         timeout=12, label="demo cs Q2 auto ended")
            assert_true(hst["round"].get("setComplete") is True and "2문제 세트 완료" in hst["round"]["summary"],
                        f"demo cs should complete 2-question set: {hst['round'].get('summary')}")
            assert_true(any(v > 0 for k, v in (hst.get("chosungPoints") or {}).items() if str(k).startswith("demo-")),
                        f"demo bots should earn chosung points: {hst.get('chosungPoints')}")
            await remote3.rpc("demo:set", enabled=False)
            await host3.wait_state(lambda s: not s["demoEnabled"], timeout=3, label="demo cs off")
            print(f"   OK: 🤖 시연 참가자 초성 2문제 자동 진행 — 수동 조작 없이 자동 공개→자동 다음 문제→2/2 세트 완료 ({time.monotonic() - t0:.1f}s)")

        # 빈 덱(단일 문제)으로 시작해도 멈추지 않고 명확히 안내
        async with WSClient("host", ws_base=WS_BASE2) as host4, WSClient("remote", "1234", ws_base=WS_BASE2) as remote4, \
                WSClient("audience", ws_base=WS_BASE2) as aud4:
            r = await aud4.rpc("player:join", clientId="csnod-" + uuid.uuid4().hex[:6], nickname="빈덱", team="auto")
            assert_true(r["ok"], r)
            await host4.wait_state(lambda s: s["connectedCount"] == 1, timeout=3, label="empty deck player")
            await remote4.rpc("game:select", game="chosung")
            await host4.wait_state(lambda s: s["activeGame"] == "chosung" and s["phase"] == "idle", timeout=3, label="empty deck idle")
            r = await remote4.rpc("game:start", game="chosung", config={"chosung": "ㅅㅇ", "hint": "수도", "answer": "서울",
                                                                        "deck": [], "deckTotal": 0, "duration": 5})
            assert_true(r["ok"], r)
            hst = await host4.wait_state(lambda s: s["activeGame"] == "chosung" and s["phase"] == "playing", timeout=4, label="empty deck playing")
            assert_true(hst["round"]["deckTotal"] == 0 and hst["round"]["autoNext"] is False and hst["round"]["hasNext"] is False,
                        f"empty deck meta wrong: total={hst['round'].get('deckTotal')} autoNext={hst['round'].get('autoNext')} hasNext={hst['round'].get('hasNext')}")
            r = await aud4.rpc("game:action", action={"type": "submit", "text": "서울"})
            assert_true(r["ok"], r)
            hst = await host4.wait_state(lambda s: s["phase"] == "ended", timeout=4, label="empty deck early ended")
            assert_true(hst["round"]["revealed"] is True and hst["round"].get("setComplete") is False,
                        f"empty deck single question ended wrong: {hst['round'].get('setComplete')}")
            r = await host4.rpc("chosung:next")
            assert_true(not r["ok"] and r.get("setComplete") is False and "단일 문제" in r.get("message", ""),
                        f"empty deck chosung:next should clearly report no next question: {r}")
            assert_true(host4.st["phase"] == "ended", "empty deck should not hang or restart")
            print("   OK: 빈 덱(단일 문제) 시작 — 정상 공개·종료 + chosung:next는 '단일 문제' 명확한 안내 (멈춤 없음)")
        print("   OK: 초성 10문제 자동 다음 문제 · 강제 넘김 · 시연 참가자 · 빈 덱 검증 완료")
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=6)
        except Exception:
            proc.kill()
        if proc.stdout:
            try:
                log2 = proc.stdout.read()
            except Exception:
                log2 = ""
            if log2 and ("Traceback" in log2 or "ERROR" in log2):
                print("--- chosung auto server log tail ---\n" + log2[-4000:])


async def run_new_games_tests():
    """🤔 소수결 눈치게임 + 🥤 폰 흔들기 배틀 전체 흐름 (별도 테스트 서버: 짧은 카운트다운·자동 넘김).

    - 소수결: 선택 변경 · 다수/소수 채점 · 동점(+50P) · 만장일치(0P) · 자동 다음 문제 · 마지막 문제 수동 넘김 → 세트 완료 최종 1~5등
              · 자동 OFF 수동 다음 문제 · 포인트 초기화 · 단일 직접 입력 문제
    - 흔들기: 10/15/30초 프리셋 · 하(자유 +1)/중(GO +1·HOLD 0)/상(GO +1·FEVER +2·FREEZE −2) 타이밍 큐 · 디바운스 · Top 5
    - 시연 참가자(🤖) 두 게임 자동 플레이
    """
    print("15) 🤔 소수결 눈치게임 + 🥤 폰 흔들기 배틀 (multi-round / timing cues / demo) ...")
    env = dict(os.environ)
    env["QRREC_AUTO_NEXT_DELAY_MS"] = "200"
    env["QRREC_COUNTDOWN_MS"] = "400"
    proc = subprocess.Popen(
        [sys.executable, "-m", "uvicorn", "server:app", "--host", "127.0.0.1", "--port", str(PORT2), "--log-level", "warning"],
        cwd=str(ROOT), stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, env=env,
    )
    try:
        started = False
        for _ in range(80):
            await asyncio.sleep(0.15)
            try:
                with urllib.request.urlopen(BASE2 + "/api/health", timeout=1) as resp:
                    if resp.status == 200:
                        started = True
                        break
            except Exception:
                pass
        if not started:
            raise RuntimeError("new-games test server did not start in time")

        def assert_true(cond, msg=""):
            if not cond:
                raise AssertionError(msg)

        def cue_at(rd: dict, t: int):
            pat = rd.get("pattern") or []
            if not pat:
                return None
            total = int(rd.get("patternTotalMs") or sum(p["ms"] for p in pat))
            el = t - int(rd["startedAt"])
            if el < 0 or t >= int(rd["endsAt"]):
                return None
            off = el % total
            acc = 0
            for p in pat:
                if off < acc + p["ms"]:
                    return p["k"], acc + p["ms"] - off
                acc += p["ms"]
            return None

        class Clock:
            def __init__(self, host):
                self.host = host
                self.sid = None
                self.wall = 0.0

            async def now(self) -> int:
                st = self.host.st or {}
                if id(st) != self.sid:
                    self.sid = id(st)
                    self.wall = time.time() * 1000
                    await asyncio.sleep(0.012)
                return int(st.get("serverTime", 0) + (time.time() * 1000 - self.wall))

        async def wait_cue(host, clock, kind: str, timeout: float = 14.0, min_remaining_ms: int = 230):
            end = time.monotonic() + timeout
            while time.monotonic() < end:
                st = host.st or {}
                rd = st.get("round") or {}
                if st.get("phase") == "playing" and rd.get("key") == "shake":
                    now = await clock.now()
                    c = cue_at(rd, now)
                    if c and c[0] == kind and c[1] >= min_remaining_ms:
                        return c
                await asyncio.sleep(0.03)
            raise AssertionError(f"shake cue '{kind}' not reached within {timeout}s")

        async with WSClient("host", ws_base=WS_BASE2) as host, WSClient("remote", "1234", ws_base=WS_BASE2) as remote, \
                WSClient("audience", ws_base=WS_BASE2) as a1, WSClient("audience", ws_base=WS_BASE2) as a2, \
                WSClient("audience", ws_base=WS_BASE2) as a3:
            await host.wait_state(lambda s: True, timeout=3, label="ng host")
            await remote.wait_state(lambda s: True, timeout=3, label="ng remote")
            cids = ["ng-1-" + uuid.uuid4().hex[:6], "ng-2-" + uuid.uuid4().hex[:6], "ng-3-" + uuid.uuid4().hex[:6]]
            for i, cl in enumerate((a1, a2, a3)):
                rr = await cl.rpc("player:join", clientId=cids[i], nickname=f"눈치{i + 1}", team="auto")
                assert_true(rr.get("ok"), f"ng join failed: {rr}")
            await host.wait_state(lambda s: s["connectedCount"] == 3, timeout=3, label="ng 3 players")
            clock = Clock(host)

            # ===================================================== MINORITY
            await remote.rpc("game:select", game="minority")
            await host.wait_state(lambda s: s["activeGame"] == "minority" and s["phase"] == "idle", timeout=3, label="mn idle")
            rr = await remote.rpc("minority:reset_points")
            assert_true(rr["ok"] and rr.get("minorityRoundsPlayed") == 0, f"minority reset failed: {rr}")

            deck = [
                {"q": "1번: 짜장 vs 짬뽕", "a": "짜장", "b": "짬뽕"},
                {"q": "2번: 동점 테스트", "a": "고양이", "b": "강아지"},
                {"q": "3번: 만장일치 테스트", "a": "찬성", "b": "반대"},
                {"q": "4번: 마지막 문제", "a": "왼쪽", "b": "오른쪽"},
            ]
            rr = await remote.rpc("game:start", game="minority", config={
                "question": deck[0]["q"], "a": deck[0]["a"], "b": deck[0]["b"], "category": "🧪 테스트",
                "deckPos": 1, "deckTotal": 4, "deck": deck, "duration": 3,
            })
            assert_true(rr["ok"], f"minority start failed: {rr}")
            await host.wait_state(lambda s: s["activeGame"] == "minority" and s["phase"] == "countdown", timeout=2, label="mn countdown")
            hst = await host.wait_state(lambda s: s["activeGame"] == "minority" and s["phase"] == "playing", timeout=4, label="mn playing")
            rd = hst["round"]
            assert_true(rd["question"] == deck[0]["q"] and rd["a"] == "짜장" and rd["b"] == "짬뽕", f"minority Q1 text wrong: {rd}")
            assert_true(rd["deckPos"] == 1 and rd["deckTotal"] == 4 and rd["hasNext"] is True and rd["autoNext"] is True, f"minority Q1 deck meta wrong: {rd}")
            assert_true(abs((rd["endsAt"] - rd["startedAt"]) - 3000) < 40, f"minority duration wrong: {rd['endsAt'] - rd['startedAt']}")
            assert_true(rd["revealed"] is False and rd["counts"] == {"A": 0, "B": 0} and rd["answeredCount"] == 0, f"minority should hide counts before reveal: {rd.get('counts')}")
            ast = await a1.wait_state(lambda s: s["activeGame"] == "minority" and s["phase"] == "playing" and (s.get("round") or {}).get("key") == "minority", timeout=3, label="mn aud playing")
            ard = ast["round"]
            assert_true(ard.get("question") == deck[0]["q"] and ard.get("counts") == {"A": 0, "B": 0}, f"aud minority round wrong: {ard}")
            assert_true("choices" not in ard and "players" not in ard and "players" not in ast and "minorityPoints" not in ast,
                        f"aud minority payload leaked full maps: {list(ard.keys())} / {list(ast.keys())}")
            # 선택 변경 자유 (a1: B → A) · a2 A · a3 B → A 2명 vs B 1명 → 소수파 B = a3 +100P
            r = await a1.rpc("game:action", action={"type": "choice", "choice": "B"})
            assert_true(r["ok"] and r["choice"] == "B", r)
            r = await a1.rpc("game:action", action={"type": "choice", "choice": "A"})
            assert_true(r["ok"] and r["choice"] == "A", f"minority choice change before timer end failed: {r}")
            assert_true((await a2.rpc("game:action", action={"type": "choice", "choice": "A"}))["ok"], "a2 choice failed")
            assert_true((await a3.rpc("game:action", action={"type": "choice", "choice": "B"}))["ok"], "a3 choice failed")
            hst = await host.wait_state(lambda s: s["activeGame"] == "minority" and s["phase"] == "ended" and s["round"].get("deckPos") == 1,
                                         timeout=8, label="mn Q1 ended")
            rd = hst["round"]
            assert_true(rd["revealed"] is True and rd["counts"] == {"A": 2, "B": 1} and rd["answeredCount"] == 3, f"minority Q1 counts wrong: {rd.get('counts')} answered={rd.get('answeredCount')}")
            assert_true(rd["minoritySide"] == "B" and rd["tie"] is False and rd["unanimous"] is False, f"minority Q1 side wrong: side={rd.get('minoritySide')} tie={rd.get('tie')}")
            assert_true(len(rd["winners"]) == 1 and rd["winners"][0]["clientId"] == cids[2] and rd["winners"][0]["gain"] == 100, f"minority Q1 winner wrong: {rd['winners']}")
            assert_true(rd["pointsAwarded"].get(cids[2]) == 100 and rd["pointsAwarded"].get(cids[0]) == 0 and rd["pointsAwarded"].get(cids[1]) == 0,
                        f"minority Q1 points wrong: {rd['pointsAwarded']}")
            assert_true("소수파 B 승리" in rd["summary"] and "+100P" in rd["summary"], f"minority Q1 summary wrong: {rd['summary']}")
            assert_true(rd.get("autoNextAt") and rd["hasNext"] is True, "minority Q1 should schedule auto-next")
            stg = {row["clientId"]: row for row in rd["standings"]}
            assert_true(stg[cids[2]]["rank"] == 1 and "소수파 B" in stg[cids[2]]["extra"] and "+100P" in stg[cids[2]]["extra"], f"minority Q1 standing wrong: {stg[cids[2]]}")
            assert_true("다수파 A" in stg[cids[0]]["extra"] and "0P" in stg[cids[0]]["extra"], f"minority majority standing wrong: {stg[cids[0]]}")
            ast = await a3.wait_state(lambda s: s["activeGame"] == "minority" and s["phase"] == "ended" and s["round"].get("deckPos") == 1, timeout=3, label="mn aud Q1 ended")
            assert_true((ast.get("my") or {}).get("choice") == "B" and ast["my"].get("points") == 100 and ast["my"].get("result") == "minority", f"a3 personal minority my wrong: {ast.get('my')}")
            assert_true((ast.get("me") or {}).get("minorityPoints") == 100 and (ast.get("me") or {}).get("minorityRank") == 1, f"a3 me minority points wrong: {ast.get('me')}")
            a1_st = await a1.wait_state(lambda s: s["activeGame"] == "minority" and s["phase"] == "ended" and s["round"].get("deckPos") == 1, timeout=3, label="mn aud a1 Q1 ended")
            assert_true((a1_st.get("my") or {}).get("points") == 0 and a1_st["my"].get("result") == "majority" and a1_st["my"].get("choice") == "A", f"a1 majority my wrong: {a1_st.get('my')}")
            assert_true("pointsAwarded" in ast["round"] and all(k in {cids[0], cids[1], cids[2]} for k in ast["round"]["pointsAwarded"]), "aud minority pointsAwarded should be small top map")

            # 자동 다음 문제 → Q2 (동점 테스트): a1 A, a2 B, a3 미선택 → 1:1 동점 → a1·a2 +50P
            hst = await host.wait_state(lambda s: s["activeGame"] == "minority" and s["phase"] == "playing" and s["round"].get("deckPos") == 2,
                                         timeout=4, label="mn Q2 auto playing")
            assert_true(hst["serverTime"] - hst["round"]["startedAt"] < 1000, f"minority Q2 auto-next should skip countdown: lag={hst['serverTime'] - hst['round']['startedAt']}")
            assert_true(hst["round"]["question"] == deck[1]["q"] and hst["round"]["a"] == "고양이", f"minority Q2 text wrong: {hst['round']}")
            assert_true((await a1.rpc("game:action", action={"type": "choice", "choice": "A"}))["ok"], "Q2 a1")
            assert_true((await a2.rpc("game:action", action={"type": "choice", "choice": "B"}))["ok"], "Q2 a2")
            hst = await host.wait_state(lambda s: s["activeGame"] == "minority" and s["phase"] == "ended" and s["round"].get("deckPos") == 2,
                                         timeout=8, label="mn Q2 ended")
            rd = hst["round"]
            assert_true(rd["counts"] == {"A": 1, "B": 1} and rd["tie"] is True and rd["minoritySide"] is None, f"minority Q2 tie wrong: counts={rd.get('counts')} tie={rd.get('tie')}")
            assert_true(rd["pointsAwarded"].get(cids[0]) == 50 and rd["pointsAwarded"].get(cids[1]) == 50 and rd["pointsAwarded"].get(cids[2]) == 0, f"minority tie points wrong: {rd['pointsAwarded']}")
            assert_true(len(rd["winners"]) == 2 and all(w["result"] == "tie" and w["gain"] == 50 for w in rd["winners"]), f"minority tie winners wrong: {rd['winners']}")
            assert_true("동점!" in rd["summary"] and "+50P" in rd["summary"], f"minority tie summary wrong: {rd['summary']}")
            assert_true(hst["minorityPoints"].get(cids[0]) == 50 and hst["minorityPoints"].get(cids[1]) == 50 and hst["minorityPoints"].get(cids[2]) == 100, f"minority totals after Q2 wrong: {hst['minorityPoints']}")
            ast2 = await a3.wait_state(lambda s: s["activeGame"] == "minority" and s["phase"] == "ended" and s["round"].get("deckPos") == 2, timeout=3, label="mn aud Q2 ended")
            assert_true((ast2.get("my") or {}).get("result") == "none" and ast2["my"].get("points") == 0, f"a3 non-voter wrong: {ast2.get('my')}")

            # Q3 만장일치: 모두 A → 전원 0P
            await host.wait_state(lambda s: s["activeGame"] == "minority" and s["phase"] == "playing" and s["round"].get("deckPos") == 3, timeout=4, label="mn Q3 playing")
            for cl in (a1, a2, a3):
                assert_true((await cl.rpc("game:action", action={"type": "choice", "choice": "A"}))["ok"], "Q3 choice")
            hst = await host.wait_state(lambda s: s["activeGame"] == "minority" and s["phase"] == "ended" and s["round"].get("deckPos") == 3,
                                         timeout=8, label="mn Q3 ended")
            rd = hst["round"]
            assert_true(rd["counts"] == {"A": 3, "B": 0} and rd["unanimous"] is True and rd["tie"] is False, f"minority Q3 unanimous wrong: counts={rd.get('counts')} unanimous={rd.get('unanimous')}")
            assert_true(len(rd["winners"]) == 0 and all(v == 0 for v in rd["pointsAwarded"].values()), f"minority unanimous should give 0P: {rd['pointsAwarded']}")
            assert_true("전원 같은 선택!" in rd["summary"] and "0P" in rd["summary"], f"minority unanimous summary wrong: {rd['summary']}")
            assert_true(hst["minorityPoints"].get(cids[0]) == 50 and hst["minorityPoints"].get(cids[2]) == 100, f"minority points should not change on unanimous: {hst['minorityPoints']}")

            # Q4 마지막 문제: 진행 중 ⏭ 수동 넘김(minority:next) → 현재 문제 공개·채점 후 세트 완료
            await host.wait_state(lambda s: s["activeGame"] == "minority" and s["phase"] == "playing" and s["round"].get("deckPos") == 4, timeout=4, label="mn Q4 playing")
            assert_true((await a1.rpc("game:action", action={"type": "choice", "choice": "B"}))["ok"], "Q4 a1")
            assert_true((await a2.rpc("game:action", action={"type": "choice", "choice": "B"}))["ok"], "Q4 a2")
            assert_true((await a3.rpc("game:action", action={"type": "choice", "choice": "A"}))["ok"], "Q4 a3")
            r = await remote.rpc("minority:next")
            assert_true(r.get("ok") is False and r.get("setComplete") is True and r.get("revealedLast") is True,
                        f"minority manual next on last question should reveal + complete set: {r}")
            hst = await host.wait_state(lambda s: s["activeGame"] == "minority" and s["phase"] == "ended" and s["round"].get("deckPos") == 4,
                                         timeout=3, label="mn Q4 ended")
            rd = hst["round"]
            assert_true(rd["minoritySide"] == "A" and rd["pointsAwarded"].get(cids[2]) == 100, f"minority Q4 scoring wrong: {rd.get('pointsAwarded')}")
            assert_true(rd["setComplete"] is True and rd["hasNext"] is False, f"minority Q4 setComplete wrong: {rd.get('setComplete')}")
            assert_true("4문제 세트 완료" in rd["summary"] and "소수결 최종 1~5등" in rd["summary"], f"minority final summary wrong: {rd['summary']}")
            assert_true(rd["minorityRoundsPlayed"] == 4, f"minority rounds played wrong: {rd.get('minorityRoundsPlayed')}")
            ranking = hst["minorityRanking"]
            assert_true(ranking[0]["clientId"] == cids[2] and ranking[0]["points"] == 200 and ranking[0]["correct"] == 2, f"minority final ranking #1 wrong: {ranking[:3]}")
            assert_true(ranking[1]["points"] == 50 and ranking[2]["points"] == 50, f"minority final ranking #2/#3 wrong: {ranking[:3]}")
            fin_aud = await a3.wait_state(lambda s: s["activeGame"] == "minority" and s["phase"] == "ended" and s["round"].get("deckPos") == 4, timeout=3, label="mn aud Q4 ended")
            assert_true(fin_aud["round"].get("setComplete") is True and (fin_aud.get("me") or {}).get("minorityPoints") == 200,
                        f"aud minority final state wrong: {fin_aud['round'].get('setComplete')} pts={(fin_aud.get('me') or {}).get('minorityPoints')}")
            assert_true(len(fin_aud.get("minorityRanking") or []) == 3 and fin_aud["minorityRanking"][0]["clientId"] == cids[2],
                        f"aud minority final ranking top wrong: {fin_aud.get('minorityRanking')}")
            print("   OK: 🤔 소수결 4문제 세트 — 선택 변경 · 소수파 +100P · 동점 +50P · 만장일치 0P · 자동/수동 다음 문제 · 세트 완료 최종 1~5등")

            # 자동 OFF + 수동 다음 문제 + 단일 직접 입력 문제 + 포인트 초기화
            r = await remote.rpc("minority:set_auto_next", enabled=False)
            assert_true(r["ok"] and r.get("minorityAutoNext") is False, f"minority auto-next OFF failed: {r}")
            hst = await host.wait_state(lambda s: s.get("minorityAutoNext") is False, timeout=2, label="mn autoNext off state")
            rr = await remote.rpc("game:start", game="minority", config={"question": "단일 문제: 아침 vs 저녁", "a": "아침", "b": "저녁",
                                                                        "category": "✍️ 직접 입력", "deckPos": 0, "deckTotal": 0, "deck": [], "duration": 3})
            assert_true(rr["ok"], f"minority custom single start failed: {rr}")
            hst = await host.wait_state(lambda s: s["activeGame"] == "minority" and s["phase"] == "playing" and s["round"].get("question") == "단일 문제: 아침 vs 저녁", timeout=4, label="mn custom playing")
            rd = hst["round"]
            assert_true(rd["deckTotal"] == 0 and rd["hasNext"] is False and rd["autoNext"] is False and rd["category"] == "✍️ 직접 입력", f"minority custom meta wrong: {rd}")
            await a1.rpc("game:action", action={"type": "choice", "choice": "A"})
            r = await remote.rpc("game:control", action="finish")
            assert_true(r["ok"], r)
            hst = await host.wait_state(lambda s: s["activeGame"] == "minority" and s["phase"] == "ended", timeout=3, label="mn custom ended")
            assert_true(hst["round"]["revealed"] is True and hst["round"]["unanimous"] is True, f"minority custom reveal wrong: {hst['round']}")
            r = await remote.rpc("minority:next")
            assert_true(r.get("ok") is False and r.get("setComplete") is False and "단일 문제" in r.get("message", ""), f"minority single next message wrong: {r}")
            r = await remote.rpc("minority:reset_points")
            assert_true(r["ok"] and r.get("minorityRoundsPlayed") == 0 and all(v == 0 for v in (r.get("minorityPoints") or {}).values()), f"minority reset points failed: {r}")
            await remote.rpc("minority:set_auto_next", enabled=True)
            print("   OK: 🤔 소수결 자동 OFF·수동 다음·단일 직접 입력·포인트 초기화")

            # ===================================================== SHAKE
            await remote.rpc("game:select", game="shake")
            await host.wait_state(lambda s: s["activeGame"] == "shake" and s["phase"] == "idle", timeout=3, label="shake idle")
            # (1) 하 · 10초 — 자유 흔들기 +1 · 디바운스
            rr = await remote.rpc("game:start", game="shake", config={"duration": 10, "shakeDifficulty": "하"})
            assert_true(rr["ok"], f"shake 하 start failed: {rr}")
            hst = await host.wait_state(lambda s: s["activeGame"] == "shake" and s["phase"] == "playing", timeout=4, label="shake 하 playing")
            rd = hst["round"]
            assert_true(rd["shakeDifficulty"] == "하" and rd["duration"] == 10 and abs((rd["endsAt"] - rd["startedAt"]) - 10000) < 40, f"shake 하 meta wrong: {rd}")
            assert_true(rd["pattern"] == [] and rd["patternTotalMs"] == 0, f"shake 하 should have no timing pattern: {rd.get('pattern')}")
            ast = await a1.wait_state(lambda s: s["activeGame"] == "shake" and s["phase"] == "playing" and (s.get("round") or {}).get("key") == "shake", timeout=3, label="shake aud playing")
            ard = ast["round"]
            assert_true(ard.get("shakeDifficulty") == "하" and ard.get("pattern") == [] and "top" in ard, f"aud shake round wrong: {ard}")
            assert_true("scores" not in ard and "shakes" not in ard and "players" not in ard and "players" not in ast, f"aud shake payload leaked score maps: {list(ard.keys())}")
            r = await a1.rpc("game:action", action={"type": "shake", "source": "tap"})
            assert_true(r["ok"] and r.get("gain") == 1 and r.get("score") == 1 and r.get("cue") == "free", f"shake 하 first shake wrong: {r}")
            r = await a1.rpc("game:action", action={"type": "shake", "source": "tap"})
            assert_true(r["ok"] and r.get("ignored") is True, f"shake debounce should ignore immediate repeat: {r}")
            await asyncio.sleep(0.14)
            r = await a1.rpc("game:action", action={"type": "shake", "source": "motion"})
            assert_true(r["ok"] and r.get("gain") == 1 and r.get("score") == 2 and r.get("shakes") == 2, f"shake 하 second shake wrong: {r}")
            r = await a2.rpc("game:action", action={"type": "shake", "source": "tap"})
            assert_true(r["ok"] and r.get("score") == 1, f"shake a2 wrong: {r}")
            await host.wait_state(lambda s: (s["round"].get("scores") or {}).get(cids[0]) == 2, timeout=2, label="shake scores host")
            r = await remote.rpc("game:control", action="finish")
            assert_true(r["ok"], r)
            hst = await host.wait_state(lambda s: s["activeGame"] == "shake" and s["phase"] == "ended", timeout=3, label="shake 하 ended")
            sw = hst["round"]["winners"]
            assert_true(len(sw) == 2 and sw[0]["clientId"] == cids[0] and sw[0]["score"] == 2 and sw[0]["shakes"] == 2 and sw[1]["clientId"] == cids[1] and sw[1]["score"] == 1,
                        f"shake 하 winners wrong: {sw}")
            assert_true("폰 흔들기 종료" in hst["round"]["summary"] and "2점" in hst["round"]["summary"], f"shake summary wrong: {hst['round']['summary']}")
            stg = {row["clientId"]: row for row in hst["round"]["standings"]}
            assert_true(stg[cids[0]]["rank"] == 1 and "2점" in stg[cids[0]]["extra"] and "흔들기 2회" in stg[cids[0]]["extra"], f"shake standing wrong: {stg[cids[0]]}")
            eaud = await a1.wait_state(lambda s: s["activeGame"] == "shake" and s["phase"] == "ended", timeout=3, label="shake aud ended")
            assert_true((eaud.get("my") or {}).get("score") == 2 and (eaud.get("my") or {}).get("standing", {}).get("rank") == 1, f"shake aud my wrong: {eaud.get('my')}")

            # (2) 중 · 15초 — GO +1 / HOLD 0 (서버 시각 기준 타이밍 큐)
            rr = await remote.rpc("game:start", game="shake", config={"duration": 15, "shakeDifficulty": "중"})
            assert_true(rr["ok"], f"shake 중 start failed: {rr}")
            hst = await host.wait_state(lambda s: s["activeGame"] == "shake" and s["phase"] == "playing" and s["round"].get("shakeDifficulty") == "중", timeout=4, label="shake 중 playing")
            rd = hst["round"]
            assert_true(rd["duration"] == 15 and abs((rd["endsAt"] - rd["startedAt"]) - 15000) < 40, f"shake 중 duration wrong: {rd}")
            assert_true(rd["pattern"] == [{"k": "go", "ms": 2800}, {"k": "hold", "ms": 1700}] and rd["patternTotalMs"] == 4500, f"shake 중 pattern wrong: {rd.get('pattern')} total={rd.get('patternTotalMs')}")
            ast = await a1.wait_state(lambda s: s["activeGame"] == "shake" and s["phase"] == "playing" and (s.get("round") or {}).get("shakeDifficulty") == "중", timeout=3, label="shake 중 aud")
            assert_true(ast["round"].get("pattern") == rd["pattern"] and ast["round"].get("patternTotalMs") == 4500, f"aud shake 중 pattern mismatch: {ast['round'].get('pattern')}")
            await wait_cue(host, clock, "go")
            await asyncio.sleep(0.03)
            r = await a1.rpc("game:action", action={"type": "shake", "source": "tap"})
            assert_true(r["ok"] and r.get("gain") == 1 and r.get("cue") == "go" and r.get("score") == 1, f"shake 중 GO shake should +1: {r}")
            await wait_cue(host, clock, "hold", timeout=6)
            await asyncio.sleep(0.03)
            r = await a2.rpc("game:action", action={"type": "shake", "source": "tap"})
            assert_true(r["ok"] and r.get("gain") == 0 and r.get("applied") == 0 and r.get("cue") == "hold" and r.get("score") == 0, f"shake 중 HOLD shake should 0 (no penalty): {r}")
            await wait_cue(host, clock, "go", timeout=7)
            await asyncio.sleep(0.03)
            r = await a3.rpc("game:action", action={"type": "shake", "source": "motion"})
            assert_true(r["ok"] and r.get("gain") == 1 and r.get("score") == 1, f"shake 중 second GO shake wrong: {r}")
            r = await remote.rpc("game:control", action="finish")
            assert_true(r["ok"], r)
            hst = await host.wait_state(lambda s: s["activeGame"] == "shake" and s["phase"] == "ended", timeout=3, label="shake 중 ended")
            sw = hst["round"]["winners"]
            assert_true(len(sw) == 2 and {w["clientId"] for w in sw} == {cids[0], cids[2]} and all(w["score"] == 1 for w in sw), f"shake 중 winners wrong: {sw}")
            assert_true(all(w["clientId"] != cids[1] for w in sw), "HOLD-only shaker should not be in winners")
            print("   OK: 🥤 흔들기 하(10초 자유 +1·디바운스) · 중(15초 GO +1 / HOLD 0) 큐 동기화")

            # (3) 상 · 30초 — GO +1 / FEVER +2 / FREEZE −2(0 미만 없음) / HOLD 0
            rr = await remote.rpc("game:start", game="shake", config={"duration": 30, "shakeDifficulty": "상"})
            assert_true(rr["ok"], f"shake 상 start failed: {rr}")
            hst = await host.wait_state(lambda s: s["activeGame"] == "shake" and s["phase"] == "playing" and s["round"].get("shakeDifficulty") == "상", timeout=4, label="shake 상 playing")
            rd = hst["round"]
            kinds = [p["k"] for p in rd["pattern"]]
            assert_true(rd["duration"] == 30 and abs((rd["endsAt"] - rd["startedAt"]) - 30000) < 40, f"shake 상 duration wrong: {rd}")
            assert_true(set(kinds) == {"go", "fever", "freeze", "hold"} and rd["patternTotalMs"] == 10000, f"shake 상 pattern wrong: {rd.get('pattern')} total={rd.get('patternTotalMs')}")
            await wait_cue(host, clock, "go")
            await asyncio.sleep(0.03)
            r = await a1.rpc("game:action", action={"type": "shake", "source": "tap"})
            assert_true(r["ok"] and r.get("gain") == 1 and r.get("score") == 1, f"shake 상 GO +1 wrong: {r}")
            await wait_cue(host, clock, "fever")
            await asyncio.sleep(0.03)
            r = await a2.rpc("game:action", action={"type": "shake", "source": "motion"})
            assert_true(r["ok"] and r.get("gain") == 2 and r.get("score") == 2 and r.get("cue") == "fever", f"shake 상 FEVER +2 wrong: {r}")
            await wait_cue(host, clock, "freeze")
            await asyncio.sleep(0.03)
            r = await a2.rpc("game:action", action={"type": "shake", "source": "tap"})
            assert_true(r["ok"] and r.get("gain") == -2 and r.get("applied") == -2 and r.get("score") == 0 and r.get("cue") == "freeze", f"shake 상 FREEZE −2 wrong: {r}")
            r = await a3.rpc("game:action", action={"type": "shake", "source": "tap"})
            assert_true(r["ok"] and r.get("gain") == -2 and r.get("applied") == 0 and r.get("score") == 0, f"shake 상 FREEZE clamp at 0 wrong: {r}")
            await wait_cue(host, clock, "go", timeout=8)
            await asyncio.sleep(0.03)
            r = await a1.rpc("game:action", action={"type": "shake", "source": "tap"})
            assert_true(r["ok"] and r.get("gain") == 1 and r.get("score") == 2, f"shake 상 second GO wrong: {r}")
            await wait_cue(host, clock, "hold", timeout=6)
            await asyncio.sleep(0.03)
            r = await a3.rpc("game:action", action={"type": "shake", "source": "tap"})
            assert_true(r["ok"] and r.get("gain") == 0 and r.get("cue") == "hold" and r.get("score") == 0, f"shake 상 HOLD 0 wrong: {r}")
            r = await remote.rpc("game:control", action="finish")
            assert_true(r["ok"], r)
            hst = await host.wait_state(lambda s: s["activeGame"] == "shake" and s["phase"] == "ended", timeout=3, label="shake 상 ended")
            sw = hst["round"]["winners"]
            assert_true(len(sw) == 1 and sw[0]["clientId"] == cids[0] and sw[0]["score"] == 2 and sw[0]["shakes"] == 2, f"shake 상 winner wrong: {sw}")
            assert_true((hst["round"].get("bad") or {}).get(cids[1], 0) == 1 and (hst["round"].get("bad") or {}).get(cids[2], 0) == 1, f"shake bad counts wrong: {hst['round'].get('bad')}")
            print("   OK: 🥤 흔들기 상(30초 스피드 타이밍 — GO +1 · 피버 +2 · 멈춰 −2/0 클램프 · HOLD 0)")

            # 잘못된 난이도 → 기본 중 · 잘못된 시간은 5~180초로 보정
            rr = await remote.rpc("game:start", game="shake", config={"duration": 1, "shakeDifficulty": "아무값"})
            assert_true(rr["ok"], f"shake default test start failed: {rr}")
            hst = await host.wait_state(lambda s: s["activeGame"] == "shake" and s["phase"] == "playing" and s["round"].get("shakeDifficulty") == "중", timeout=4, label="shake default playing")
            assert_true(hst["round"]["duration"] == 5, f"shake duration should clamp to 5: {hst['round'].get('duration')}")
            await remote.rpc("game:control", action="finish")
            await host.wait_state(lambda s: s["activeGame"] == "shake" and s["phase"] == "ended", timeout=3, label="shake default ended")
            print("   OK: 🥤 흔들기 기본값(난이도 중 · 시간 5~180 보정)")

            # 시연 참가자 두 게임 자동 플레이 (별도 서버: 카운트다운 400ms · 자동 넘김 200ms)
            rr = await remote.rpc("demo:set", enabled=True)
            assert_true(rr["ok"] and rr.get("demoEnabled"), f"ng demo on failed: {rr}")
            await host.wait_state(lambda s: s["demoEnabled"] and sum(1 for p in s["players"] if p.get("demo")) == 6, timeout=4, label="ng demo 6")
            rr = await remote.rpc("minority:reset_points")
            assert_true(rr["ok"], rr)
            demo_deck = [{"q": "시연1: 한식 vs 양식", "a": "한식", "b": "양식"}, {"q": "시연2: 산 vs 바다", "a": "산", "b": "바다"}]
            rr = await remote.rpc("game:start", game="minority", config={"question": demo_deck[0]["q"], "a": demo_deck[0]["a"], "b": demo_deck[0]["b"],
                                                                        "category": "시연", "deckPos": 1, "deckTotal": 2, "deck": demo_deck, "duration": 3})
            assert_true(rr["ok"], f"ng demo minority start failed: {rr}")
            hst = await host.wait_state(lambda s: s["activeGame"] == "minority" and s["phase"] == "ended" and s["round"].get("deckPos") == 1, timeout=10, label="ng demo mn Q1 auto")
            assert_true(hst["round"]["answeredCount"] == 6 and sum(hst["round"]["counts"].values()) == 6, f"ng demo mn Q1 bots did not choose: {hst['round'].get('answeredCount')} {hst['round'].get('counts')}")
            assert_true(any(v > 0 for k, v in (hst.get("minorityPoints") or {}).items() if str(k).startswith("demo-")), f"ng demo mn Q1 no bot points: {hst.get('minorityPoints')}")
            hst = await host.wait_state(lambda s: s["activeGame"] == "minority" and s["phase"] == "playing" and s["round"].get("deckPos") == 2, timeout=4, label="ng demo mn Q2 auto")
            hst = await host.wait_state(lambda s: s["activeGame"] == "minority" and s["phase"] == "ended" and s["round"].get("deckPos") == 2, timeout=10, label="ng demo mn Q2 ended")
            assert_true(hst["round"].get("setComplete") is True, f"ng demo mn should complete 2-question set: {hst['round'].get('setComplete')}")
            rr = await remote.rpc("game:start", game="shake", config={"duration": 10, "shakeDifficulty": "중"})
            assert_true(rr["ok"], f"ng demo shake start failed: {rr}")
            await host.wait_state(lambda s: s["activeGame"] == "shake" and s["phase"] == "playing" and max((s["round"].get("scores") or {}).values(), default=0) >= 2, timeout=8, label="ng demo shake scores")
            r = await remote.rpc("game:control", action="finish")
            assert_true(r["ok"], r)
            hst = await host.wait_state(lambda s: s["activeGame"] == "shake" and s["phase"] == "ended", timeout=3, label="ng demo shake ended")
            sw = hst["round"]["winners"]
            assert_true(len(sw) >= 1 and all(str(w["clientId"]).startswith("demo-") for w in sw), f"ng demo shake winners should be demo bots: {sw}")
            assert_true([w["score"] for w in sw] == sorted([w["score"] for w in sw], reverse=True), f"ng demo shake order wrong: {sw}")
            await remote.rpc("demo:set", enabled=False)
            await host.wait_state(lambda s: not s["demoEnabled"], timeout=3, label="ng demo off")
            print("   OK: 🤖 시연 참가자 6명 — 소수결 2문제 자동 완주 · 폰 흔들기 자동 점수/정렬")
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=6)
        except Exception:
            proc.kill()
        if proc.stdout:
            try:
                log2 = proc.stdout.read()
            except Exception:
                log2 = ""
            if log2 and ("Traceback" in log2 or "ERROR" in log2):
                print("--- new games server log tail ---\n" + log2[-4000:])


async def main():
    part = E2E_PART or "all"
    if part in ("all", "main"):
        print(f"Starting test server on {BASE} ...")
        proc = subprocess.Popen(
            [sys.executable, "-m", "uvicorn", "server:app", "--host", "127.0.0.1", "--port", str(PORT), "--log-level", "warning"],
            cwd=str(ROOT), stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True,
        )
        try:
            started = False
            for _ in range(80):
                await asyncio.sleep(0.15)
                try:
                    with urllib.request.urlopen(BASE + "/api/health", timeout=1) as resp:
                        if resp.status == 200:
                            started = True
                            break
                except Exception:
                    pass
            if not started:
                raise RuntimeError("server did not start in time")
            await run_tests()
        finally:
            proc.terminate()
            try:
                proc.wait(timeout=6)
            except Exception:
                proc.kill()
            log = ""
            if proc.stdout:
                try:
                    log = proc.stdout.read()
                except Exception:
                    pass
            if log and ("Traceback" in log or "ERROR" in log):
                print("--- server log tail ---\n" + log[-5000:])
    if part in ("all", "chosung_auto"):
        await run_chosung_auto_tests()
    if part in ("all", "new_games"):
        await run_new_games_tests()
    print("\n🎉 ALL E2E TESTS PASSED")


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except Exception as exc:
        import traceback
        traceback.print_exc()
        sys.exit(1)
