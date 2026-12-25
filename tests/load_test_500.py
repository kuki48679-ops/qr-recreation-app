#!/usr/bin/env python3
"""🚀 500명 동시 접속 로컬 부하 테스트 (localhost 전용 — 절대 라이브 서버에 쏘지 않음)

- 500개의 관객 WebSocket(=player:join 완료) + /host 1 + /remote 1 을 로컬 uvicorn 에 연결
- 시나리오 A (OX 퀴즈): 500명이 동시에 O/X 제출 → 응답성, 관객 1인당 브로드캐스트 페이로드(KB),
  서버 CPU/RSS, 정확한 O/X 집계(합 500), 종료 후 개인 등수/포인트 전달 검증
- 시나리오 B (터치터치 clicker 버스트): 500명 × 10클릭/초 × 5초 = 25,000 이벤트 →
  이벤트 ack 지연 p50/p95, 상태 브로드캐스트 지연 p50/p95, 끊긴 연결, 총 MB/s, 서버 CPU/RSS

실행:
  .venv/bin/python tests/load_test_500.py
환경변수:
  LOAD_TEST_PORT(기본 8799), LOAD_TEST_CLIENTS(기본 500), LOAD_TEST_WORKERS(기본 4)
"""
from __future__ import annotations

import asyncio
import json
import multiprocessing as mp
import os
import queue
import subprocess
import sys
import time
import uuid
from pathlib import Path

import websockets

ROOT = Path(__file__).resolve().parent.parent
PORT = int(os.environ.get("LOAD_TEST_PORT", "8799"))
N_TOTAL = int(os.environ.get("LOAD_TEST_CLIENTS", "500"))
N_WORKERS = int(os.environ.get("LOAD_TEST_WORKERS", "4"))
BASE = f"http://127.0.0.1:{PORT}"
WS_BASE = f"ws://127.0.0.1:{PORT}/ws"
COUNTDOWN_MS = int(os.environ.get("LOAD_TEST_COUNTDOWN_MS", "1200"))
OX_DURATION_S = 5
CLICK_SECONDS = 5.0
CLICK_CPS = 10.0
RESULT_PATH = ROOT.parent / "work" / "load_test_500_result.json"


def pct(sorted_vals: list[float], p: float) -> float:
    if not sorted_vals:
        return 0.0
    if len(sorted_vals) == 1:
        return float(sorted_vals[0])
    k = (len(sorted_vals) - 1) * (p / 100.0)
    lo = int(k)
    hi = min(lo + 1, len(sorted_vals) - 1)
    frac = k - lo
    return float(sorted_vals[lo] * (1 - frac) + sorted_vals[hi] * frac)


def summ(vals: list[float]) -> dict:
    if not vals:
        return {"n": 0, "p50": 0.0, "p95": 0.0, "max": 0.0, "avg": 0.0}
    s = sorted(vals)
    return {"n": len(s), "p50": round(pct(s, 50), 2), "p95": round(pct(s, 95), 2),
            "max": round(s[-1], 2), "avg": round(sum(s) / len(s), 2)}


# --------------------------------------------------------------------------- load client
class LoadClient:
    def __init__(self, idx: int, cid: str, port: int, loop: asyncio.AbstractEventLoop):
        self.idx = idx
        self.cid = cid
        self.name = f"로드{idx:03d}"
        self.port = port
        self.loop = loop
        self.ws = None
        self.reader = None
        self.alive = False
        self.closing = False
        self.dropped = False
        self.error = ""
        self.pending: dict[str, tuple[float, asyncio.Future]] = {}
        self.n = 0
        self.state: dict | None = None
        self.reset_stats()

    def reset_stats(self) -> None:
        self.state_sizes: list[int] = []
        self.state_lat: list[float] = []
        self.ack_lat: list[float] = []
        self.ack_errors: list[str] = []
        self.bytes = 0
        self.state_count = 0
        self.phase_counts: dict[str, int] = {}

    async def connect(self) -> None:
        url = f"{WS_BASE}?role=audience"
        self.ws = await websockets.connect(
            url, max_size=16 * 1024 * 1024, ping_interval=None, compression=None, open_timeout=30)
        self.alive = True
        self.reader = asyncio.create_task(self._read())

    async def _read(self) -> None:
        try:
            async for raw in self.ws:
                nb = len(raw) if isinstance(raw, (bytes, bytearray)) else len(raw.encode("utf-8"))
                msg = json.loads(raw)
                t = msg.get("type")
                if t == "ping":
                    try:
                        await self.ws.send('{"type":"pong"}')
                    except Exception:
                        pass
                    continue
                if t == "ack":
                    rid = msg.get("reqId")
                    p = self.pending.pop(rid, None)
                    if p is not None:
                        ts, fut = p
                        self.ack_lat.append((time.monotonic() - ts) * 1000.0)
                        if msg.get("ok") is False:
                            self.ack_errors.append(str(msg.get("message") or "error"))
                        if fut is not None and not fut.done():
                            fut.set_result(msg)
                    continue
                if t == "public:state":
                    self.state_count += 1
                    self.bytes += nb
                    self.state_sizes.append(nb)
                    st_ms = msg.get("serverTime")
                    if isinstance(st_ms, (int, float)):
                        self.state_lat.append(time.time() * 1000.0 - st_ms)
                    ph = msg.get("phase") or "?"
                    self.phase_counts[ph] = self.phase_counts.get(ph, 0) + 1
                    self.state = msg
        except asyncio.CancelledError:
            pass
        except Exception as exc:
            if self.alive:
                self.error = f"{type(exc).__name__}: {exc}"
        finally:
            if self.alive and not self.closing:
                self.dropped = True
            self.alive = False

    async def rpc(self, typ: str, timeout: float = 30.0, **kw):
        self.n += 1
        rid = f"{self.idx}-{self.n}"
        fut = self.loop.create_future()
        self.pending[rid] = (time.monotonic(), fut)
        await self.ws.send(json.dumps({**kw, "type": typ, "reqId": rid}, ensure_ascii=False))
        return await asyncio.wait_for(fut, timeout)

    async def _send_click(self, futs: list[asyncio.Future]) -> bool:
        self.n += 1
        rid = f"{self.idx}-{self.n}"
        fut = self.loop.create_future()
        futs.append(fut)
        self.pending[rid] = (time.monotonic(), fut)
        try:
            await self.ws.send(json.dumps({"type": "game:action", "action": {"type": "click"}, "reqId": rid}))
            return True
        except Exception:
            self.dropped = True
            return False

    async def burst(self, seconds: float, cps: float) -> dict:
        n_ticks = int(round(seconds * cps))
        futs: list[asyncio.Future] = []
        sent = 0
        t0 = self.loop.time()
        start = time.monotonic()
        for i in range(n_ticks):
            target = t0 + i / cps
            wait = target - self.loop.time()
            if wait > 0:
                await asyncio.sleep(wait)
            if not self.alive:
                break
            if await self._send_click(futs):
                sent += 1
        unresolved = 0
        if futs:
            done, pending = await asyncio.wait(futs, timeout=25.0)
            unresolved = len(pending)
            for f in pending:
                f.cancel()
        return {"sent": sent, "unresolved": unresolved, "elapsed": time.monotonic() - start}

    async def close(self) -> None:
        self.closing = True
        try:
            if self.ws is not None:
                await self.ws.close()
        except Exception:
            pass
        if self.reader:
            self.reader.cancel()
        self.alive = False


# --------------------------------------------------------------------------- worker process
def _worker(idx: int, start_index: int, cids: list[str], port: int, in_q, out_q) -> None:
    import resource
    try:
        resource.setrlimit(resource.RLIMIT_NOFILE, (4096, 4096))
    except Exception:
        pass
    loop = asyncio.new_event_loop()
    asyncio.set_event_loop(loop)
    clients = [LoadClient(i, cid, port, loop) for i, cid in enumerate(cids)]

    async def handle(cmd: dict) -> None:
        action = cmd.get("cmd")
        if action == "connect":
            sem = asyncio.Semaphore(25)

            async def one(c: LoadClient) -> bool:
                async with sem:
                    try:
                        await c.connect()
                        res = await c.rpc("player:join", clientId=c.cid, nickname=c.name, team="auto", timeout=30)
                        if not res.get("ok"):
                            c.error = str(res.get("message"))
                            return False
                        return True
                    except Exception as exc:
                        c.error = f"{type(exc).__name__}: {exc}"
                        return False

            oks = await asyncio.gather(*(one(c) for c in clients))
            out_q.put({"worker": idx, "kind": "connected", "data": {
                "ok": sum(1 for x in oks if x), "total": len(clients),
                "errors": [c.error for c in clients if c.error][:5]}})
        elif action == "reset_metrics":
            for c in clients:
                c.reset_stats()
            out_q.put({"worker": idx, "kind": "reset_metrics", "data": {"ok": True}})
        elif action == "ox_choice":
            pattern = cmd.get("pattern", "even_o")

            async def submit(c: LoadClient, local_i: int) -> dict:
                global_i = start_index + local_i
                want_o = (global_i % 2 == 0) if pattern == "even_o" else (global_i % 2 == 1)
                choice = "O" if want_o else "X"
                try:
                    res = await c.rpc("game:action", action={"type": "choice", "choice": choice}, timeout=30)
                    return {"ok": bool(res.get("ok")), "choice": choice}
                except Exception as exc:
                    return {"ok": False, "choice": choice, "err": f"{type(exc).__name__}: {exc}"}

            t0 = time.monotonic()
            results = await asyncio.gather(*(submit(c, i) for i, c in enumerate(clients)))
            out_q.put({"worker": idx, "kind": "ox_choice", "data": {
                "ok": sum(1 for r in results if r["ok"]), "total": len(results),
                "O": sum(1 for r in results if r["ok"] and r["choice"] == "O"),
                "X": sum(1 for r in results if r["ok"] and r["choice"] == "X"),
                "wall_ms": round((time.monotonic() - t0) * 1000, 1),
                "errors": [r.get("err") for r in results if r.get("err")][:5]}})
        elif action == "burst":
            seconds = float(cmd.get("seconds", CLICK_SECONDS))
            cps = float(cmd.get("cps", CLICK_CPS))
            t0 = time.monotonic()
            results = await asyncio.gather(*(c.burst(seconds, cps) for c in clients))
            out_q.put({"worker": idx, "kind": "burst", "data": {
                "sent": sum(r["sent"] for r in results),
                "unresolved": sum(r["unresolved"] for r in results),
                "ack_errors": [e for c in clients for e in c.ack_errors][:5],
                "ack_error_count": sum(len(c.ack_errors) for c in clients),
                "wall_ms": round((time.monotonic() - t0) * 1000, 1),
                "dropped_now": sum(1 for c in clients if c.dropped or not c.alive)}})
        elif action == "snapshot":
            rows = []
            for c in clients:
                st = c.state or {}
                me = st.get("me") or {}
                my = st.get("my") or {}
                rows.append({
                    "cid": c.cid, "phase": st.get("phase"), "activeGame": st.get("activeGame"),
                    "standing": my.get("standing"), "oxPoints": me.get("oxPoints"), "oxRank": me.get("oxRank"),
                    "hasPlayers": "players" in st,
                    "bytes": c.state_sizes[-1] if c.state_sizes else 0})
            out_q.put({"worker": idx, "kind": "snapshot", "data": rows})
        elif action == "metrics":
            state_sizes: list[int] = []
            state_lat: list[float] = []
            ack_lat: list[float] = []
            phases: dict[str, int] = {}
            per_client_avg = []
            for c in clients:
                state_sizes.extend(c.state_sizes)
                state_lat.extend(c.state_lat)
                ack_lat.extend(c.ack_lat)
                per_client_avg.append(round(c.bytes / c.state_count / 1000.0, 2) if c.state_count else 0.0)
                for k, v in c.phase_counts.items():
                    phases[k] = phases.get(k, 0) + v
            out_q.put({"worker": idx, "kind": "metrics", "data": {
                "clients": len(clients),
                "dropped": sum(1 for c in clients if c.dropped or not c.alive),
                "alive": sum(1 for c in clients if c.alive),
                "bytes_total": sum(state_sizes),
                "state_count": len(state_sizes),
                "state_sizes_kb": [round(s / 1000.0, 3) for s in state_sizes],
                "state_lat": state_lat,
                "ack_lat": ack_lat,
                "phases": phases,
                "per_client_avg_kb": per_client_avg}})
        elif action == "close":
            await asyncio.gather(*(c.close() for c in clients), return_exceptions=True)
            out_q.put({"worker": idx, "kind": "closed", "data": {"ok": True}})

    async def main_loop() -> None:
        out_q.put({"worker": idx, "kind": "ready", "data": {"n": len(clients)}})
        while True:
            try:
                cmd = in_q.get_nowait()
            except queue.Empty:
                await asyncio.sleep(0.02)
                continue
            try:
                await handle(cmd)
            except Exception as exc:
                out_q.put({"worker": idx, "kind": "error", "data": {"cmd": cmd.get("cmd"), "err": f"{type(exc).__name__}: {exc}"}})
            if cmd.get("cmd") == "close":
                break

    loop.run_until_complete(main_loop())
    loop.close()


# --------------------------------------------------------------------------- host/remote client
class NodeClient:
    def __init__(self, role: str, pin: str = ""):
        self.role = role
        self.pin = pin
        self.ws = None
        self.reader = None
        self.pending: dict[str, asyncio.Future] = {}
        self.n = 0
        self.state: dict | None = None
        self.events: list[dict] = []
        self.state_sizes: list[int] = []
        self.state_times: list[float] = []

    async def connect(self) -> None:
        url = f"{WS_BASE}?role={self.role}" + (f"&pin={self.pin}" if self.pin else "")
        self.ws = await websockets.connect(url, max_size=16 * 1024 * 1024, ping_interval=None, compression=None)
        self.reader = asyncio.create_task(self._read())

    async def _read(self) -> None:
        try:
            async for raw in self.ws:
                msg = json.loads(raw)
                t = msg.get("type")
                if t == "ping":
                    try:
                        await self.ws.send('{"type":"pong"}')
                    except Exception:
                        pass
                    continue
                if t == "ack":
                    rid = msg.get("reqId")
                    fut = self.pending.pop(rid, None)
                    if fut is not None and not fut.done():
                        fut.set_result(msg)
                    continue
                if t in ("host:state", "public:state"):
                    nb = len(raw if isinstance(raw, (bytes, bytearray)) else raw.encode("utf-8"))
                    self.state = msg
                    self.state_sizes.append(nb)
                    self.state_times.append(time.time())
                else:
                    self.events.append(msg)
        except asyncio.CancelledError:
            pass
        except Exception:
            pass

    async def rpc(self, typ: str, timeout: float = 15.0, **kw):
        self.n += 1
        rid = f"{self.role}-{self.n}"
        fut = asyncio.get_event_loop().create_future()
        self.pending[rid] = fut
        await self.ws.send(json.dumps({**kw, "type": typ, "reqId": rid}, ensure_ascii=False))
        return await asyncio.wait_for(fut, timeout)

    async def wait_state(self, pred, timeout: float = 20.0, label: str = ""):
        end = time.monotonic() + timeout
        while time.monotonic() < end:
            st = self.state
            if st is not None and pred(st):
                return st
            await asyncio.sleep(0.02)
        st = self.state or {}
        raise TimeoutError(f"state wait timed out ({label}) phase={st.get('phase')} game={st.get('activeGame')} connected={st.get('connectedCount')}")

    async def close(self) -> None:
        try:
            await self.ws.close()
        except Exception:
            pass
        if self.reader:
            self.reader.cancel()


# --------------------------------------------------------------------------- resource helpers
def proc_cpu_seconds(pid: int) -> float:
    try:
        with open(f"/proc/{pid}/stat", "r") as f:
            data = f.read().rsplit(")", 1)[1].split()
        utime = int(data[11])
        stime = int(data[12])
        return (utime + stime) / os.sysconf("SC_CLK_TCK")
    except Exception:
        return 0.0


def proc_rss_mb(pid: int) -> float:
    try:
        with open(f"/proc/{pid}/status", "r") as f:
            for line in f:
                if line.startswith("VmRSS:"):
                    return round(int(line.split()[1]) / 1024.0, 1)
    except Exception:
        pass
    return 0.0


def http_health() -> dict:
    import urllib.request
    with urllib.request.urlopen(BASE + "/api/health", timeout=3) as r:
        return json.loads(r.read().decode("utf-8"))


def aggregate_metrics(worker_metrics: list[dict], wall_s: float) -> dict:
    sizes: list[float] = []
    lat: list[float] = []
    ack: list[float] = []
    phases: dict[str, int] = {}
    for m in worker_metrics:
        sizes.extend(m["state_sizes_kb"])
        lat.extend(m["state_lat"])
        ack.extend(m["ack_lat"])
        for k, v in m["phases"].items():
            phases[k] = phases.get(k, 0) + v
    clients = sum(m["clients"] for m in worker_metrics)
    states = len(sizes)
    bytes_total = sum(m["bytes_total"] for m in worker_metrics)
    return {
        "clients": clients,
        "alive": sum(m["alive"] for m in worker_metrics),
        "dropped": sum(m["dropped"] for m in worker_metrics),
        "broadcast_states_received": states,
        "broadcasts_per_client": round(states / max(1, clients), 2),
        "broadcasts_per_sec": round(states / max(1e-9, wall_s) / max(1, clients), 2),
        "state_payload_kb": {
            "avg": round(sum(sizes) / max(1, states), 3) if sizes else 0.0,
            "p50": summ(sizes)["p50"], "p95": summ(sizes)["p95"], "max": round(max(sizes), 3) if sizes else 0.0,
        },
        "state_latency_ms": summ(lat),
        "ack_latency_ms": summ(ack),
        "ack_count": len(ack),
        "bytes_total_mb": round(bytes_total / 1e6, 2),
        "mb_per_sec_total": round(bytes_total / 1e6 / max(1e-9, wall_s), 3),
        "kb_per_sec_per_client": round(bytes_total / max(1, clients) / 1000.0 / max(1e-9, wall_s), 2),
        "phases": phases,
    }


async def run() -> int:
    log_path = ROOT.parent / "work" / "load_test_500_server.log"
    log_path.parent.mkdir(parents=True, exist_ok=True)
    log_f = open(log_path, "w")
    env = os.environ.copy()
    env["QRREC_COUNTDOWN_MS"] = str(COUNTDOWN_MS)
    env["PORT"] = str(PORT)
    env["PYTHONUNBUFFERED"] = "1"
    import resource

    def _raise_fd():
        try:
            resource.setrlimit(resource.RLIMIT_NOFILE, (4096, 4096))
        except Exception:
            pass

    proc = subprocess.Popen(
        [sys.executable, "-m", "uvicorn", "server:app", "--host", "127.0.0.1", "--port", str(PORT),
         "--log-level", "warning"],
        cwd=str(ROOT), env=env, stdout=log_f, stderr=subprocess.STDOUT, preexec_fn=_raise_fd,
    )
    workers: list[mp.Process] = []
    in_qs: list = []
    out_q = None
    host = remote = None
    try:
        for _ in range(120):
            try:
                if http_health().get("ok"):
                    break
            except Exception:
                pass
            await asyncio.sleep(0.15)
        else:
            raise RuntimeError("local server did not start")
        base_rss = proc_rss_mb(proc.pid)
        print(f"[load] local server pid={proc.pid} port={PORT} RSS={base_rss}MB countdown={COUNTDOWN_MS}ms", flush=True)

        ctx = mp.get_context("fork")
        out_q = ctx.Queue()
        per = N_TOTAL // N_WORKERS
        counts = [per + (1 if i < N_TOTAL % N_WORKERS else 0) for i in range(N_WORKERS)]
        start = 0
        for w in range(N_WORKERS):
            cids = [f"load-{start + j:04d}-{uuid.uuid4().hex[:8]}" for j in range(counts[w])]
            iq = ctx.Queue()
            in_qs.append(iq)
            p = ctx.Process(target=_worker, args=(w, start, cids, PORT, iq, out_q), daemon=True)
            workers.append(p)
            p.start()
            start += counts[w]

        # wait ready
        ready = set()
        end = time.monotonic() + 30
        while len(ready) < N_WORKERS and time.monotonic() < end:
            try:
                item = out_q.get_nowait()
            except queue.Empty:
                await asyncio.sleep(0.02)
                continue
            if item.get("kind") == "ready":
                ready.add(item["worker"])
        if len(ready) < N_WORKERS:
            raise RuntimeError(f"workers not ready: {len(ready)}/{N_WORKERS}")

        async def send_cmd(cmd: dict, expect_kind: str, timeout: float = 60.0):
            for iq in in_qs:
                iq.put(cmd)
            replies: dict[int, dict] = {}
            errors: list = []
            end_t = time.monotonic() + timeout
            while len(replies) < N_WORKERS and time.monotonic() < end_t:
                try:
                    item = out_q.get_nowait()
                except queue.Empty:
                    await asyncio.sleep(0.02)
                    continue
                if item.get("kind") == expect_kind:
                    replies[item["worker"]] = item["data"]
                elif item.get("kind") == "error":
                    errors.append(item["data"])
            if len(replies) < N_WORKERS:
                raise TimeoutError(f"worker command {expect_kind} timed out ({len(replies)}/{N_WORKERS}) errors={errors}")
            return [replies[i] for i in range(N_WORKERS)]

        # connect host & remote
        host = NodeClient("host")
        remote = NodeClient("remote", "1234")
        await host.connect()
        await remote.connect()
        await host.wait_state(lambda s: True, 10, "host initial")
        await remote.wait_state(lambda s: True, 10, "remote initial")
        await asyncio.sleep(0.3)

        # connect 500 audience clients + join
        t_conn0 = time.monotonic()
        conn = await send_cmd({"cmd": "connect"}, "connected", timeout=120)
        joined_ok = sum(x["ok"] for x in conn)
        connect_errors = [e for x in conn for e in x.get("errors", [])][:8]
        print(f"[load] connected+joined {joined_ok}/{N_TOTAL} clients in {time.monotonic() - t_conn0:.1f}s errors={connect_errors}", flush=True)
        if joined_ok != N_TOTAL:
            raise RuntimeError(f"only {joined_ok}/{N_TOTAL} clients joined: {connect_errors}")
        await host.wait_state(lambda s: s.get("connectedCount") == N_TOTAL, 20, "connectedCount 500")
        print(f"[load] host connectedCount={N_TOTAL} · RSS={proc_rss_mb(proc.pid)}MB", flush=True)

        # MAX_PLAYERS=500 상한: 501번째 신규 참가자는 정중히 거절되어야 한다
        extra = NodeClient("audience")
        await extra.connect()
        extra_res = await extra.rpc("player:join", clientId=f"extra-{uuid.uuid4().hex[:8]}", nickname="초과참가자", team="auto", timeout=10)
        await extra.close()
        cap_rejected = (extra_res.get("ok") is False)
        print(f"[load] 501st join rejected={cap_rejected} message={extra_res.get('message')}", flush=True)

        result: dict = {"config": {"clients": N_TOTAL, "workers": N_WORKERS, "port": PORT,
                                    "countdown_ms": COUNTDOWN_MS, "host": f"local {BASE}"},
                        "max_players_cap_501st_rejected": cap_rejected}

        # ============================================================ Scenario A: OX 500 simultaneous
        print("\n=== Scenario A: OX quiz — 500 simultaneous O/X submissions ===", flush=True)
        host.state_sizes.clear(); host.state_times.clear()
        r = await remote.rpc("game:start", game="ox", config={
            "question": "부하 테스트 OX: 대한민국의 수도는 서울이다.", "answer": "O",
            "explain": "서울은 대한민국의 수도예요.", "duration": OX_DURATION_S})
        if not r.get("ok"):
            raise RuntimeError(f"ox start failed: {r}")
        await host.wait_state(lambda s: s.get("activeGame") == "ox" and s.get("phase") == "playing", 15, "ox playing")
        await send_cmd({"cmd": "reset_metrics"}, "reset_metrics")
        host.state_sizes.clear(); host.state_times.clear()
        await asyncio.sleep(0.3)
        t_ox0 = time.monotonic(); cpu_ox0 = proc_cpu_seconds(proc.pid)

        ox_res = await send_cmd({"cmd": "ox_choice", "pattern": "even_o"}, "ox_choice", timeout=60)
        choices_ok = sum(x["ok"] for x in ox_res)
        choices_wall = max(x["wall_ms"] for x in ox_res)
        print(f"[OX] 500 simultaneous choices sent: ok={choices_ok}/{N_TOTAL} "
              f"(O={sum(x['O'] for x in ox_res)}, X={sum(x['X'] for x in ox_res)}) wall={choices_wall:.0f}ms", flush=True)

        hst = await host.wait_state(lambda s: s.get("activeGame") == "ox" and s.get("phase") == "ended", 25, "ox ended")

        # wait until every audience client has the ended state with own standing
        async def all_ended_snapshot(timeout: float = 12.0):
            end_t = time.monotonic() + timeout
            last_rows = []
            while time.monotonic() < end_t:
                snaps = await send_cmd({"cmd": "snapshot"}, "snapshot", timeout=20)
                rows = [row for chunk in snaps for row in chunk]
                last_rows = rows
                if sum(1 for row in rows if row["phase"] == "ended" and row.get("standing")) == N_TOTAL:
                    return rows
                await asyncio.sleep(0.25)
            return last_rows

        snap_rows = await all_ended_snapshot()
        t_ox1 = time.monotonic(); cpu_ox1 = proc_cpu_seconds(proc.pid)
        ox_metrics_raw = await send_cmd({"cmd": "metrics"}, "metrics", timeout=30)
        ox_wall = t_ox1 - t_ox0
        ox_metrics = aggregate_metrics(ox_metrics_raw, ox_wall)

        rd = hst["round"]
        counts = rd["counts"]
        answered = rd["answeredCount"]
        standings = rd.get("standings") or []
        warnings: list[str] = []
        if counts.get("O", 0) + counts.get("X", 0) != N_TOTAL or answered != N_TOTAL:
            warnings.append(f"OX counts mismatch: counts={counts} answered={answered}")
        if len(standings) != N_TOTAL:
            warnings.append(f"host standings len={len(standings)} != {N_TOTAL}")
        rank_by_cid = {row["clientId"]: row for row in standings}
        ox_points = hst.get("oxPoints") or {}
        got_ended = sum(1 for row in snap_rows if row["phase"] == "ended" and row.get("standing"))
        mismatch_rows = []
        for row in snap_rows:
            exp = rank_by_cid.get(row["cid"])
            st = row.get("standing") or {}
            if exp is None or st.get("rank") != exp["rank"] or st.get("extra") != exp["extra"]:
                mismatch_rows.append({"cid": row["cid"], "got": st.get("rank"), "exp": exp.get("rank") if exp else None})
            elif row.get("oxPoints") != ox_points.get(row["cid"], 0):
                mismatch_rows.append({"cid": row["cid"], "oxPoints": row.get("oxPoints"), "exp": ox_points.get(row["cid"], 0)})
            if row.get("hasPlayers"):
                warnings.append(f"audience state leaked full players array for {row['cid']}")
                break
        if got_ended != N_TOTAL:
            warnings.append(f"ended snapshot received by {got_ended}/{N_TOTAL}")
        if mismatch_rows:
            warnings.append(f"personal rank/points mismatches: {len(mismatch_rows)} e.g. {mismatch_rows[:3]}")

        host_sizes_ox = [round(s / 1000.0, 1) for s in host.state_sizes]
        result["ox"] = {
            "duration_wall_s": round(ox_wall, 2),
            "choices_ok": choices_ok, "choices_wall_ms": choices_wall,
            "host_counts": counts, "host_answeredCount": answered,
            "host_standings_rows": len(standings),
            "ended_rank_delivered": got_ended,
            "personal_rank_mismatches": len(mismatch_rows),
            "audience_metrics": ox_metrics,
            "host_state_payload_kb": {"avg": round(sum(host_sizes_ox) / max(1, len(host_sizes_ox)), 1) if host_sizes_ox else 0,
                                      "max": max(host_sizes_ox) if host_sizes_ox else 0, "count": len(host_sizes_ox)},
            "server_cpu_pct": round((cpu_ox1 - cpu_ox0) / max(1e-9, ox_wall) * 100, 1),
            "server_rss_mb": proc_rss_mb(proc.pid),
            "warnings": warnings,
        }
        print(f"[OX] counts={counts} answered={answered} standings={len(standings)} · "
              f"ended+personal rank delivered {got_ended}/{N_TOTAL} · mismatches={len(mismatch_rows)}", flush=True)
        print(f"[OX] audience payload avg={ox_metrics['state_payload_kb']['avg']}KB "
              f"(max {ox_metrics['state_payload_kb']['max']}KB) · states/client={ox_metrics['broadcasts_per_client']} · "
              f"ack p50={ox_metrics['ack_latency_ms']['p50']}ms p95={ox_metrics['ack_latency_ms']['p95']}ms · "
              f"state lat p50={ox_metrics['state_latency_ms']['p50']}ms p95={ox_metrics['state_latency_ms']['p95']}ms", flush=True)
        print(f"[OX] total {ox_metrics['bytes_total_mb']}MB in {ox_wall:.1f}s = {ox_metrics['mb_per_sec_total']}MB/s aggregate · "
              f"CPU {result['ox']['server_cpu_pct']}% · RSS {result['ox']['server_rss_mb']}MB · dropped={ox_metrics['dropped']}", flush=True)

        # ============================================================ Scenario B: clicker burst
        print("\n=== Scenario B: clicker burst — 500 clients × 10 clicks/s × 5s = 25,000 events ===", flush=True)
        await send_cmd({"cmd": "reset_metrics"}, "reset_metrics")
        host.state_sizes.clear(); host.state_times.clear()
        r = await remote.rpc("game:start", game="clicker", config={"duration": 12})
        if not r.get("ok"):
            raise RuntimeError(f"clicker start failed: {r}")
        await host.wait_state(lambda s: s.get("activeGame") == "clicker" and s.get("phase") == "playing", 15, "clicker playing")
        await send_cmd({"cmd": "reset_metrics"}, "reset_metrics")
        host.state_sizes.clear(); host.state_times.clear()

        rss_peak = {"v": proc_rss_mb(proc.pid)}
        stop_poll = asyncio.Event()

        async def rss_poller():
            while not stop_poll.is_set():
                rss_peak["v"] = max(rss_peak["v"], proc_rss_mb(proc.pid))
                await asyncio.sleep(0.2)

        poller = asyncio.create_task(rss_poller())
        cpu_c0 = proc_cpu_seconds(proc.pid); rss_c0 = proc_rss_mb(proc.pid)
        t_c0 = time.monotonic()
        burst_res = await send_cmd({"cmd": "burst", "seconds": CLICK_SECONDS, "cps": CLICK_CPS}, "burst", timeout=90)
        t_c1 = time.monotonic(); cpu_c1 = proc_cpu_seconds(proc.pid); rss_c1 = proc_rss_mb(proc.pid)
        stop_poll.set(); await poller
        click_metrics_raw = await send_cmd({"cmd": "metrics"}, "metrics", timeout=30)
        c_wall = t_c1 - t_c0
        click_metrics = aggregate_metrics(click_metrics_raw, c_wall)

        hst2 = await host.wait_state(
            lambda s: s.get("activeGame") == "clicker" and s.get("phase") == "playing" and (s.get("round") or {}).get("rows"), 5, "clicker rows")
        sent_total = sum(x["sent"] for x in burst_res)
        ack_error_count = sum(x.get("ack_error_count", 0) for x in burst_res)
        # host 는 5Hz(200ms) 로 브로드캐스트되므로 마지막 클릭이 반영된 최신 상태까지 잠시 기다린다
        deadline = time.monotonic() + 5.0
        while time.monotonic() < deadline:
            rows_now = (host.state or {}).get("round", {}).get("rows") or []
            if sum(x["count"] for x in rows_now) >= sent_total:
                hst2 = host.state
                break
            await asyncio.sleep(0.05)
        rows2 = hst2["round"]["rows"]
        host_clicks = sum(x["count"] for x in rows2)
        unresolved = sum(x["unresolved"] for x in burst_res)
        burst_wall_ms = max(x["wall_ms"] for x in burst_res)
        cw: list[str] = []
        if ack_error_count:
            cw.append(f"{ack_error_count} click acks returned ok=false e.g. {[e for x in burst_res for e in x.get('ack_errors', [])][:3]}")
        if host_clicks != sent_total:
            cw.append(f"host click total {host_clicks} != sent {sent_total}")
        if len(rows2) != N_TOTAL:
            cw.append(f"host clicker rows {len(rows2)} != {N_TOTAL}")
        if unresolved:
            cw.append(f"{unresolved} click acks unresolved after 25s")
        if click_metrics["dropped"]:
            cw.append(f"{click_metrics['dropped']} sockets dropped during burst")
        host_times = host.state_times
        host_rate = 0.0
        if len(host_times) >= 2:
            host_rate = (len(host_times) - 1) / max(1e-9, host_times[-1] - host_times[0])
        host_sizes_c = [round(s / 1000.0, 1) for s in host.state_sizes]

        result["clicker"] = {
            "duration_wall_s": round(c_wall, 2),
            "burst_wall_ms": burst_wall_ms,
            "clicks_sent": sent_total, "clicks_acked_unresolved": unresolved,
            "click_ack_errors": ack_error_count,
            "clicks_per_sec_aggregate": round(sent_total / max(1e-9, burst_wall_ms / 1000.0), 0),
            "host_click_total": host_clicks, "host_rows": len(rows2),
            "audience_metrics": click_metrics,
            "host_state_payload_kb": {"avg": round(sum(host_sizes_c) / max(1, len(host_sizes_c)), 1) if host_sizes_c else 0,
                                      "max": max(host_sizes_c) if host_sizes_c else 0, "count": len(host_sizes_c)},
            "host_broadcasts_per_sec": round(host_rate, 2),
            "server_cpu_pct": round((cpu_c1 - cpu_c0) / max(1e-9, c_wall) * 100, 1),
            "server_rss_mb_start": rss_c0, "server_rss_mb_end": rss_c1, "server_rss_mb_peak": round(rss_peak["v"], 1),
            "warnings": cw,
        }
        print(f"[CLICK] sent={sent_total} in {burst_wall_ms:.0f}ms · host total={host_clicks} rows={len(rows2)} · "
              f"unresolved={unresolved} · dropped={click_metrics['dropped']}", flush=True)
        print(f"[CLICK] audience payload avg={click_metrics['state_payload_kb']['avg']}KB (max {click_metrics['state_payload_kb']['max']}KB) · "
              f"broadcasts/client={click_metrics['broadcasts_per_client']} ({click_metrics['broadcasts_per_sec']}/s) · "
              f"ack p50={click_metrics['ack_latency_ms']['p50']}ms p95={click_metrics['ack_latency_ms']['p95']}ms max={click_metrics['ack_latency_ms']['max']}ms", flush=True)
        print(f"[CLICK] state latency p50={click_metrics['state_latency_ms']['p50']}ms p95={click_metrics['state_latency_ms']['p95']}ms max={click_metrics['state_latency_ms']['max']}ms · "
              f"total {click_metrics['bytes_total_mb']}MB = {click_metrics['mb_per_sec_total']}MB/s aggregate ({click_metrics['kb_per_sec_per_client']}KB/s per client)", flush=True)
        print(f"[CLICK] host state {result['clicker']['host_state_payload_kb']['avg']}KB @ {host_rate:.2f}/s · "
              f"CPU {result['clicker']['server_cpu_pct']}% · RSS {rss_c0}→{rss_c1}MB (peak {rss_peak['v']}MB)", flush=True)

        # keep alive check: server still responsive, finish clicker
        try:
            fin = await remote.rpc("game:control", action="finish", timeout=5)
            await host.wait_state(lambda s: s.get("activeGame") == "clicker" and s.get("phase") == "ended", 5, "clicker ended")
            print(f"[load] after burst: finish ok={fin.get('ok')} · connectedCount={host.state.get('connectedCount')}", flush=True)
        except Exception as exc:
            cw.append(f"post-burst responsiveness issue: {exc}")
            print(f"[load] post-burst finish failed: {exc}", flush=True)

        result["after_burst_connected"] = host.state.get("connectedCount") if host.state else None
        result["server_rss_final_mb"] = proc_rss_mb(proc.pid)

        # close workers
        try:
            await send_cmd({"cmd": "close"}, "closed", timeout=15)
        except Exception:
            pass

        RESULT_PATH.parent.mkdir(parents=True, exist_ok=True)
        RESULT_PATH.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
        print(f"\n[load] saved -> {RESULT_PATH}", flush=True)
        all_warnings = result["ox"]["warnings"] + result["clicker"]["warnings"]
        if all_warnings:
            print("[load] WARNINGS: " + "; ".join(all_warnings), flush=True)
            return 2
        print("\n✅ 500-CLIENT LOAD TEST PASSED (OX + clicker burst)", flush=True)
        return 0
    finally:
        if host is not None:
            await host.close()
        if remote is not None:
            await remote.close()
        for p in workers:
            try:
                if p.is_alive():
                    p.terminate()
            except Exception:
                pass
        for p in workers:
            try:
                p.join(timeout=3)
            except Exception:
                pass
        try:
            proc.terminate()
            proc.wait(timeout=5)
        except Exception:
            try:
                proc.kill()
            except Exception:
                pass
        log_f.close()


def main() -> int:
    try:
        return asyncio.run(run())
    except Exception as exc:
        print(f"❌ LOAD TEST FAILED: {type(exc).__name__}: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
