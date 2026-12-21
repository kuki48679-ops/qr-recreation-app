#!/usr/bin/env python3
"""End-to-end verification for 🎮 MC 송명인 QR 레크리에이션.

Starts a real uvicorn server in a subprocess, exercises HTTP & WebSocket flows,
all 13 games, 3-second countdown, balloon seconds, decibel Top 5, lotto lucky draw,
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


class WSClient:
    def __init__(self, role: str, pin: str | None = None):
        self.role = role
        self.pin = pin
        self.st: dict | None = None
        self.events: list[dict] = []
        self._pending: dict[str, asyncio.Future] = {}
        self._n = 0
        self.ws = None
        self.task = None

    async def __aenter__(self):
        url = f"{WS_BASE}?role={self.role}"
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
                if mtype == "ack" and msg.get("reqId") in self._pending:
                    fut = self._pending.pop(msg["reqId"])
                    if not fut.done():
                        fut.set_result(msg)
                elif mtype in ("host:state", "public:state"):
                    self.st = msg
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
        raise AssertionError(f"state wait timed out ({label}) phase={phase} game={game}")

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
    assert_true(status == 200 and health["ok"] and health["games"] == 13, f"health failed: {health}")
    status, _, body = http_get("/api/games")
    games_api = json.loads(body)["games"]
    assert_true(games_api[0]["key"] == "clicker" and games_api[0]["name"] == "터치터치", f"clicker rename failed: {games_api[0]}")
    assert_true(all(g["name"] != "광클 배틀" for g in games_api), "old clicker name still present")
    status, ctype, body = http_get("/api/qr.png?text=" + urllib.parse.quote("https://example.com/join"))
    assert_true(status == 200 and ctype.startswith("image/png") and len(body) > 500, "QR endpoint failed")
    print("   OK: /, /join, /host, /remote, /api/health (13 games), /api/qr.png, 터치터치 rename")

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
        assert_true(any(p["id"] == client_id for p in aud.st["players"]), "public state missing player")
        assert_true(all("score" not in p for p in aud.st["players"]) and "leaderboard" not in aud.st,
                    "public state should not expose cumulative score/leaderboard")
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
        await aud.wait_state(lambda s: s["phase"] == "playing" and any(x["clientId"] == client_id and x["count"] == 3 for x in s["round"]["rows"]), label="aud sees click count")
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
        stg = aud.st["round"].get("standings")
        assert_true(
            isinstance(stg, list) and len(stg) == 1 and stg[0]["clientId"] == client_id
            and stg[0]["rank"] == 1 and stg[0].get("count") == 3 and stg[0]["extra"] == "3회",
            f"clicker public standings wrong: {stg}",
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
        rstg = ast["round"].get("standings") or []
        assert_true(
            len(rstg) == 1 and rstg[0]["clientId"] == client_id and rstg[0]["rank"] == 1
            and rstg[0].get("elapsed", 0) >= 3.0 and "오차" in rstg[0]["extra"],
            f"reaction standings wrong: {rstg}",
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
        bstg = ast["round"].get("standings") or []
        assert_true(len(bstg) == 1 and bstg[0]["clientId"] == client_id and bstg[0]["rank"] == 1 and bstg[0].get("pumps") == 2, f"balloon standings wrong: {bstg}")

        # Decibel — real dB + fallback tap, then Top 1 with one real player
        await remote.rpc("game:select", game="decibel")
        await host.wait_state(lambda s: s["activeGame"] == "decibel" and s["phase"] == "idle", label="decibel idle")
        r = await remote.rpc("game:start", game="decibel", config={"duration": 8})
        assert_true(r["ok"], r)
        await host.wait_state(lambda s: s["activeGame"] == "decibel" and s["phase"] == "playing", timeout=5, label="decibel playing")
        await aud.wait_state(lambda s: s["activeGame"] == "decibel" and s["phase"] == "playing", label="aud decibel playing")
        r = await aud.rpc("game:action", action={"type": "db", "value": 104.2})
        assert_true(r["ok"] and r["peak"] >= 104.2, r)
        r = await aud.rpc("game:action", action={"type": "tap"})
        assert_true(r["ok"] and r["peak"] >= 104.2, r)
        await host.wait_state(lambda s: s["round"]["peaks"].get(client_id, 0) >= 104.2, label="decibel peak recorded")
        await remote.rpc("game:control", action="finish")
        hst = await host.wait_state(lambda s: s["activeGame"] == "decibel" and s["phase"] == "ended", label="decibel ended")
        assert_true(len(hst["round"]["winners"]) == 1 and abs(hst["round"]["winners"][0]["peakDb"] - 104.2) < 0.2 and "points" not in hst["round"]["winners"][0], f"decibel real winner wrong: {hst['round']['winners']}")
        ast = await aud.wait_state(lambda s: s["activeGame"] == "decibel" and s["phase"] == "ended", label="aud decibel ended")
        dstg = ast["round"].get("standings") or []
        assert_true(len(dstg) == 1 and dstg[0]["clientId"] == client_id and dstg[0]["rank"] == 1 and abs(dstg[0].get("peakDb", 0) - 104.2) < 0.2 and "dB" in dstg[0]["extra"], f"decibel standings wrong: {dstg}")
        print("   OK: OX, 초성 auto-end, 눈감고 10초 guard, 풍선 40초/pop & 5초 time-expiry, 데시벨 104.2 dB peak")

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
            ast = await aud.wait_state(lambda s: s["activeGame"] == game and s["phase"] == "ended" and s["round"].get("standings"), timeout=3, label=f"aud {game} standings")
            aud_row = next((x for x in ast["round"]["standings"] if x["clientId"] == client_id), None)
            assert_true(aud_row is not None and aud_row["rank"] == me_row["rank"] and aud_row["extra"] == me_row["extra"],
                        f"{game} public standings mismatch: host={me_row} aud={aud_row}")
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
        hst = await finish_if_playing("decibel")
        winners = hst["round"]["winners"]
        assert_true(len(winners) == 5, f"decibel Top 5 expected, got {len(winners)}: {winners}")
        assert_true(all("points" not in w for w in winners), f"decibel winners should not carry points: {winners}")
        assert_true(all(w.get("peakDb", 0) > 0 for w in winners), "decibel peakDb missing")
        assert_true([w["peakDb"] for w in winners] == sorted([w["peakDb"] for w in winners], reverse=True), "decibel Top5 not sorted desc")
        assert_true(all(w.get("team") in ("A", "B") and w.get("name") for w in winners), "decibel winner team/name missing")
        print(f"   OK: decibel Top 5 → {[(w['name'], w['peakDb']) for w in winners]}")
        print("   OK: all 13 games ran in demo mode with live virtual actions")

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

    print("\n🎉 ALL E2E TESTS PASSED")


async def main():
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


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except Exception as exc:
        import traceback
        traceback.print_exc()
        sys.exit(1)
