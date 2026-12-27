#!/usr/bin/env python3
"""
🎮 MC 송명인 QR 레크리에이션 — FastAPI + WebSocket Stage Server
Single-room, real-time party recreation stage. No database required.
"""
from __future__ import annotations

import asyncio
import io
import json
import logging
import math
import os
import random
import re
import time
import uuid
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, Optional

import qrcode
from fastapi import FastAPI, Request, WebSocket, WebSocketDisconnect
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles

logger = logging.getLogger("qrrec")

BASE_DIR = Path(__file__).resolve().parent
PUBLIC_DIR = BASE_DIR / "public"
STATIC_DIR = PUBLIC_DIR / "static"

DEFAULT_TITLE = "MC 송명인 QR 레크리에이션"
HOST_PIN = os.environ.get("HOST_PIN", "1234")
COUNTDOWN_MS = int(os.environ.get("QRREC_COUNTDOWN_MS", "3000"))
MAX_PLAYERS = 500
# 정답 공개 후 다음 문제로 자동 넘김까지 대기 시간 (OX·초성 공통, 기본 5000ms)
AUTO_NEXT_DELAY_MS = int(os.environ.get("QRREC_AUTO_NEXT_DELAY_MS", "5000"))
# 럭키 드로우를 제외한 모든 게임의 결과는 1~5등(Top 5)으로 표시
TOP_RESULTS_N = 5
# 조용히 끊긴 모바일 연결을 빠르게 정리하기 위한 WebSocket 하트비트 (앱 레벨 ping/pong)
WS_PING_INTERVAL_S = float(os.environ.get("WS_PING_INTERVAL", "10"))
WS_PONG_TIMEOUT_S = float(os.environ.get("WS_PONG_TIMEOUT", "5"))
# 느린/끊긴 모바일 소켓 하나가 방 전체 브로드캐스트를 막지 않도록 전송에 상한 시간을 둔다
WS_SEND_TIMEOUT_S = float(os.environ.get("WS_SEND_TIMEOUT", "2.5"))
# 관객 브로드캐스트 적응형 주기(초) — 접속자 수가 많을수록 묶어서 덜 보낸다 (터치 수 ack 는 즉시 별도 전송)
BROADCAST_INTERVAL_SMALL_S = 0.055   # <= 80명
BROADCAST_INTERVAL_MID_S = 0.10      # <= 200명
BROADCAST_INTERVAL_LARGE_S = 0.15    # <= 350명
BROADCAST_INTERVAL_XL_S = 0.20       # > 350명 (최대 ~5회/초)
BROADCAST_INTERVAL_OVERRIDE_MS = int(os.environ.get("QRREC_BROADCAST_MS", "0"))
# 관객 럭키 드로우 후보 목록은 화면 연출용이라 참가자가 많으면 균등 샘플만 보낸다
AUDIENCE_LUCKY_SAMPLE_N = 64
TEAM_NAMES = {"A": "레드팀", "B": "블루팀"}
DEMO_NAMES = ["하늘", "바다", "구름", "별빛", "태양", "바람"]
DEMO_CHATS = ["가자!! 🔥", "레드팀 화이팅!", "블루팀 가즈아!", "두구두구…", "👏👏👏", "와 대박!", "집중 집중…", "10초 간다!", "멍멍! 🐶", "🎉🎉"]
STROOP_COLORS = [
    {"id": "red", "label": "빨강", "hex": "#ef4444"},
    {"id": "blue", "label": "파랑", "hex": "#3b82f6"},
    {"id": "green", "label": "초록", "hex": "#22c55e"},
    {"id": "yellow", "label": "노랑", "hex": "#eab308"},
    {"id": "purple", "label": "보라", "hex": "#a855f7"},
    {"id": "orange", "label": "주황", "hex": "#f97316"},
    {"id": "sky", "label": "하늘", "hex": "#38bdf8"},
    {"id": "pink", "label": "분홍", "hex": "#f472b6"},
]
# 🎨 색깔 눈치 게임 난이도 하/중/상 — 색 수(앞에서부터 사용) · 문제 수 · 제한 시간 · 오답 페널티 · 함정 비율 · 버튼 섞기
# 하: 4색(빨강·파랑·초록·노랑) · 6문제 · 30초 · 오답 +0.5초 · 절반은 글자=색(쉬움)
# 중(기본): 6색 · 8문제 · 25초 · 오답 +1초 · 전부 글자≠색 (기존과 동일)
# 상: 8색(하늘·분홍 추가) · 10문제 · 22초 · 오답 +2초 · 전부 함정 + 매 문제 버튼 위치 섞임
STROOP_DIFFICULTIES = ("하", "중", "상")
STROOP_DEFAULT_DIFFICULTY = "중"
STROOP_DIFF_CONFIG = {
    "하": {"color_indices": [0, 1, 2, 3], "total": 6, "duration_s": 30, "penalty_ms": 500, "mismatch": 0.5, "shuffle_buttons": False},
    "중": {"color_indices": [0, 1, 2, 3, 4, 5], "total": 8, "duration_s": 25, "penalty_ms": 1000, "mismatch": 1.0, "shuffle_buttons": False},
    "상": {"color_indices": [0, 1, 2, 3, 4, 5, 6, 7], "total": 10, "duration_s": 22, "penalty_ms": 2000, "mismatch": 1.0, "shuffle_buttons": True},
}
KOREAN_CHOSUNG = [
    "ㄱ", "ㄲ", "ㄴ", "ㄷ", "ㄸ", "ㄹ", "ㅁ", "ㅂ", "ㅃ", "ㅅ",
    "ㅆ", "ㅇ", "ㅈ", "ㅉ", "ㅊ", "ㅋ", "ㅌ", "ㅍ", "ㅎ",
]
GAMES = [
    {"key": "clicker", "icon": "⚡", "name": "터치터치", "tag": "스피드", "desc": "10초·30초 동안 제한 없이 연타! 난이도 하(고정)·중(이동 타깃)·상(작은 타깃+💣 폭탄)!", "color": "#facc15"},
    {"key": "ox", "icon": "⭕❌", "name": "OX 퀴즈", "tag": "퀴즈", "desc": "문제를 O/X로 맞히고 빠른 정답 보너스로 OX 포인트를 쌓아요! 탈락 없이 세트 끝까지!", "color": "#38bdf8"},
    {"key": "chosung", "icon": "🔤", "name": "초성 퀴즈", "tag": "퀴즈", "desc": "카테고리·난이도별 10문제 세트! 빠른 정답으로 초성 포인트를 쌓고 1~5등에 도전!", "color": "#fb923c"},
    {"key": "lucky", "icon": "🎲", "name": "럭키 드로우", "tag": "추첨", "desc": "접속자 중 추첨으로 행운의 주인공을 뽑아요!", "color": "#c084fc"},
    {"key": "balloon", "icon": "🎈", "name": "풍선 터뜨리기", "tag": "협동", "desc": "제한 시간 안에 펌프질! 100% 도달 시 팡! 시간 설정 가능.", "color": "#f472b6"},
    {"key": "reaction", "icon": "⏱️", "name": "눈감고 10초", "tag": "감각", "desc": "타이머가 3초 후 사라져요. 10.00초에 가장 가까운 승리!", "color": "#2dd4bf"},
    {"key": "stroop", "icon": "🎨", "name": "색깔 눈치 게임", "tag": "집중", "desc": "난이도 하(4색·6문제)·중(6색·8문제)·상(8색·10문제)! 글자 뜻이 아니라 글자 색과 같은 버튼을 빠르게!", "color": "#f87171"},
    {"key": "race", "icon": "🏃", "name": "경품 달리기 추첨", "tag": "추첨", "desc": "참가자들이 트랙을 달려 먼저 결승선을 통과한 1~5등!", "color": "#4ade80"},
    {"key": "dog", "icon": "🐶", "name": "강아지 부르기", "tag": "소리", "desc": "마이크 데시벨로 강아지를 부르거나 버튼 연타로 도전!", "color": "#fbbf24"},
    {"key": "kart", "icon": "🏎️", "name": "팀 카트 레이스", "tag": "팀전", "desc": "좌·우 3레인에서 부스터와 장애물을 피해 결승선까지!", "color": "#60a5fa"},
    {"key": "snowball", "icon": "❄️", "name": "눈싸움", "tag": "타이밍", "desc": "꾹 눌러 충전하고 발사! 움직이는 골든존에 맞히면 슈퍼 눈덩이!", "color": "#a5f3fc"},
    {"key": "bowling", "icon": "🎳", "name": "볼링", "tag": "스와이프", "desc": "3프레임 스와이프/터치 볼링으로 핀을 무너뜨려라!", "color": "#fdba74"},
    {"key": "decibel", "icon": "📢", "name": "데시벨 배틀", "tag": "소리", "desc": "마이크로 가장 큰 소리를 내어 최고 데시벨 Top 5에 도전!", "color": "#e879f9"},
    {"key": "minority", "icon": "🤔", "name": "소수결 눈치게임", "tag": "눈치", "desc": "A vs B 두 선택 중 소수가 고른 쪽이 승리! 5·7·10문제 세트, 소수파 +100P · 동점 전원 +50P!", "color": "#c084fc"},
    {"key": "shake", "icon": "🥤", "name": "폰 흔들기 배틀", "tag": "흔들기", "desc": "폰을 흔들어 점수를 쌓아라! 10·15·30초 · 난이도 하(자유 흔들기)·중(타이밍)·상(스피드 타이밍+피버)!", "color": "#34d399"},
]
GAME_MAP = {g["key"]: g for g in GAMES}
MINORITY_DEFAULT_DURATION = 10
MINORITY_POINT_MINORITY = 100
MINORITY_POINT_TIE = 50
MINORITY_SET_SIZES = (5, 7, 10)
SHAKE_DIFFICULTIES = ("하", "중", "상")
SHAKE_DEFAULT_DIFFICULTY = "중"
SHAKE_DEFAULT_DURATION = 15
SHAKE_DURATION_PRESETS = (10, 15, 30)
SHAKE_DEBOUNCE_MS = 110
# 폰 흔들기 타이밍 패턴 — started_at 기준으로 반복되는 결정적 스케줄(밴드·폰 화면이 같은 박자로 표시)
# 하: 자유 흔들기(패턴 없음 · 언제든 +1)
# 중: 🟢 GO 2.8초 → 🟡 HOLD 1.7초 반복 (GO +1 · HOLD 0)
# 상: 빠른 GO / ⚡ FEVER(2배) / 🔴 FREEZE(−2) / HOLD 반복 (1.2~1.6초 간격)
SHAKE_PATTERNS = {
    "하": [],
    "중": [("go", 2800), ("hold", 1700)],
    "상": [("go", 1600), ("fever", 1400), ("freeze", 1400), ("go", 1500), ("hold", 1200), ("fever", 1500), ("freeze", 1400)],
}
CLICKER_DIFFICULTIES = ("하", "중", "상")
CLICKER_DEFAULT_DIFFICULTY = "중"
CLICKER_PENALTY_MAX = 3


def normalize_clicker_difficulty(value: Any) -> str:
    """터치터치 난이도(하/중/상) 정규화 — 알 수 없으면 기본 '중'."""
    if isinstance(value, str):
        v = value.strip()
        if v in CLICKER_DIFFICULTIES:
            return v
        alias = {"low": "하", "easy": "하", "medium": "중", "normal": "중", "hard": "상", "high": "상"}
        if v.lower() in alias:
            return alias[v.lower()]
    return CLICKER_DEFAULT_DIFFICULTY


def normalize_stroop_difficulty(value: Any) -> str:
    """색깔 눈치 게임 난이도(하/중/상) 정규화 — 알 수 없으면 기본 '중'."""
    if isinstance(value, str):
        v = value.strip()
        if v in STROOP_DIFFICULTIES:
            return v
        alias = {"low": "하", "easy": "하", "medium": "중", "normal": "중", "hard": "상", "high": "상"}
        if v.lower() in alias:
            return alias[v.lower()]
    return STROOP_DEFAULT_DIFFICULTY


def normalize_shake_difficulty(value: Any) -> str:
    """폰 흔들기 난이도(하/중/상) 정규화 — 알 수 없으면 기본 '중'."""
    if isinstance(value, str):
        v = value.strip()
        if v in SHAKE_DIFFICULTIES:
            return v
        alias = {"low": "하", "easy": "하", "medium": "중", "normal": "중", "hard": "상", "high": "상"}
        if v.lower() in alias:
            return alias[v.lower()]
    return SHAKE_DEFAULT_DIFFICULTY


def clamp_db(value: Any) -> float:
    """데시벨 값 정규화 — 소프트웨어 상한(120 dB) 없음. 유한한 값이면 그대로, 하한만 30 dB.
    NaN/Infinity/숫자가 아닌 값은 30 dB로 무시한다."""
    try:
        v = float(value)
    except Exception:
        return 30.0
    if not math.isfinite(v):
        return 30.0
    return max(30.0, v)


def now_ms() -> int:
    return int(time.time() * 1000)


def clamp(v: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, v))


def clean_text(value: Any, max_len: int) -> str:
    if not isinstance(value, str):
        return ""
    return re.sub(r"\s+", " ", value).strip()[:max_len]


def norm_answer(value: str) -> str:
    return re.sub(r"\s+", "", value).lower()


def to_chosung(text: str) -> str:
    out = []
    for ch in text:
        code = ord(ch)
        if 0xAC00 <= code <= 0xD7A3:
            out.append(KOREAN_CHOSUNG[(code - 0xAC00) // 588])
        elif ch.isalnum():
            out.append(ch)
    return "".join(out)


def rand_int(a: int, b: int) -> int:
    return random.SystemRandom().randint(a, b)


def shuffle(items: list) -> list:
    out = list(items)
    random.SystemRandom().shuffle(out)
    return out


class Client:
    __slots__ = ("ws", "role", "client_id", "send_lock", "alive", "busy")

    def __init__(self, ws: WebSocket, role: str):
        self.ws = ws
        self.role = role
        self.client_id: Optional[str] = None
        self.send_lock = asyncio.Lock()
        self.alive = True
        self.busy = False  # 상태 브로드캐스트가 이 클라이언트로 전송 중인지

    async def send_text(self, text: str, timeout: float = WS_SEND_TIMEOUT_S) -> bool:
        if not self.alive:
            return False
        async with self.send_lock:
            if not self.alive:
                return False
            try:
                await asyncio.wait_for(self.ws.send_text(text), timeout)
                return True
            except Exception:
                # 전송 타임아웃/오류 → 이 소켓은 죽은 것으로 보고 닫아 수신 루프가 정리하게 한다
                self.alive = False
                try:
                    await self.ws.close(code=1013)
                except Exception:
                    pass
                return False

    async def send(self, payload: dict) -> None:
        if not self.alive:
            return
        text = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
        await self.send_text(text)

    def offer_text(self, text: str, timeout: float = WS_SEND_TIMEOUT_S) -> bool:
        """비차단 상태 브로드캐스트 — 이미 전송 중이면 이번 tick 은 건너뛰고 최신 상태로 자연 병합한다.
        느린 LTE 소켓 하나가 broadcast_now() 전체를 기다리게 하지 않는다."""
        if not self.alive or self.busy:
            return False
        self.busy = True
        asyncio.create_task(self._offer_send(text, timeout))
        return True

    async def _offer_send(self, text: str, timeout: float) -> None:
        try:
            await self.send_text(text, timeout)
        finally:
            self.busy = False


class Hub:
    def __init__(self):
        self.clients: set[Client] = set()
        self.hosts: set[Client] = set()
        self.remotes: set[Client] = set()
        self.audiences: set[Client] = set()
        self.player_sockets: dict[str, Client] = {}

        self.title: str = DEFAULT_TITLE
        self.mode: str = "individual"  # individual | team
        self.players: dict[str, dict] = {}
        self.next_draw_number: int = 1
        self.seen_clients: set[str] = set()
        self.active_game: Optional[str] = None
        self.phase: str = "idle"  # idle | playing | ended
        self.round: Optional[dict] = None
        self.config: dict = {"winner_count": 1, "exclude_winners": False}
        self.drawn: set[str] = set()
        self.winners_history: list[dict] = []
        self.board_messages: list[dict] = []
        self.demo_enabled: bool = False
        self.demo_task: Optional[asyncio.Task] = None
        self.demo_last_chat: int = 0

        # ⭕❌ OX 퀴즈 포인트 모드 (탈락 없음 · OX 세션 동안만 누적되는 별도 포인트)
        self.ox_points: dict[str, int] = {}
        self.ox_correct_counts: dict[str, int] = {}
        self.ox_rounds_played: int = 0
        self.ox_auto_next: bool = True

        # 🔤 초성 퀴즈 포인트 모드 (10문제 세트 · 탈락 없음)
        self.chosung_points: dict[str, int] = {}
        self.chosung_correct_counts: dict[str, int] = {}
        self.chosung_rounds_played: int = 0
        self.chosung_auto_next: bool = True

        # 🤔 소수결 눈치게임 포인트 모드 (5·7·10문제 세트 · 탈락 없음)
        self.minority_points: dict[str, int] = {}
        self.minority_correct_counts: dict[str, int] = {}
        self.minority_rounds_played: int = 0
        self.minority_auto_next: bool = True

        self.ui: dict = {
            "stageOnly": False, "qrBig": False, "freeBoard": False,
            "danmakuOn": True, "soundOn": True, "bgmOn": True, "clearDanmakuSeq": 0,
        }
        self.timers: dict[str, asyncio.Task] = {}
        self._dirty = asyncio.Event()
        self._broadcaster: Optional[asyncio.Task] = None

    # ------------------------------------------------------------------ lifecycle
    async def start(self) -> None:
        self._broadcaster = asyncio.create_task(self._broadcast_loop())

    async def stop(self) -> None:
        self.clear_timers()
        if self.demo_task:
            self.demo_task.cancel()
            self.demo_task = None
        if self._broadcaster:
            self._broadcaster.cancel()
            self._broadcaster = None

    def broadcast_interval_s(self) -> float:
        """접속 관객 수에 따른 적응형 브로드캐스트 주기 (많을수록 묶어서 보냄)."""
        if BROADCAST_INTERVAL_OVERRIDE_MS > 0:
            return BROADCAST_INTERVAL_OVERRIDE_MS / 1000.0
        n = len(self.audiences)
        if n > 350:
            return BROADCAST_INTERVAL_XL_S
        if n > 200:
            return BROADCAST_INTERVAL_LARGE_S
        if n > 80:
            return BROADCAST_INTERVAL_MID_S
        return BROADCAST_INTERVAL_SMALL_S

    async def _broadcast_loop(self) -> None:
        try:
            while True:
                await self._dirty.wait()
                self._dirty.clear()
                await asyncio.sleep(self.broadcast_interval_s())
                await self.broadcast_now()
        except asyncio.CancelledError:
            pass

    def queue_broadcast(self) -> None:
        self._dirty.set()

    # ------------------------------------------------------------------ sockets
    async def accept(self, ws: WebSocket, role: str, pin: str = "") -> None:
        if role == "remote":
            if pin != HOST_PIN:
                await ws.send_text(json.dumps({
                    "type": "remote:auth", "ok": False,
                    "message": "PIN이 올바르지 않습니다.",
                }, ensure_ascii=False))
                await ws.close(code=4401)
                return
            client = Client(ws, "remote")
            self.clients.add(client)
            self.remotes.add(client)
            await client.send({"type": "remote:auth", "ok": True})
            await client.send(self.host_state())
        elif role == "host":
            client = Client(ws, "host")
            self.clients.add(client)
            self.hosts.add(client)
            await client.send(self.host_state())
        else:
            client = Client(ws, "audience")
            self.clients.add(client)
            self.audiences.add(client)
            await self.send_audience_state(client)

        try:
            while True:
                try:
                    raw = await asyncio.wait_for(ws.receive_text(), timeout=WS_PING_INTERVAL_S)
                except asyncio.TimeoutError:
                    # 하트비트: 핑을 보내고 짧은 시간 안에 아무 응답(pong 등)이 없으면 끊긴 연결로 간주
                    await client.send({"type": "ping", "at": now_ms()})
                    try:
                        raw = await asyncio.wait_for(ws.receive_text(), timeout=WS_PONG_TIMEOUT_S)
                    except asyncio.TimeoutError:
                        break
                try:
                    msg = json.loads(raw)
                except Exception:
                    continue
                if not isinstance(msg, dict):
                    continue
                if msg.get("type") == "pong":
                    continue
                await self.handle_message(client, msg)
        except WebSocketDisconnect:
            pass
        except Exception:
            pass
        finally:
            await self.detach(client)

    def _player_went_offline(self, cid: str) -> None:
        """참가자가 나가거나 연결이 끊기면 즉시 오프라인으로 표시하고 진행 중 라운드 풀에서도 뺃다."""
        p = self.players.get(cid)
        if not p:
            return
        p["connected"] = False
        p["socket"] = None
        r = self.round
        if r and self.phase in ("countdown", "playing") and isinstance(r.get("active_ids"), list) and cid in r["active_ids"]:
            try:
                r["active_ids"].remove(cid)
            except ValueError:
                pass
            # 산출/진행 중인 OX 포인트 기준은 유지하되 퀴즈 적극 참여 목록에서는 제외
        self.queue_broadcast()

    async def player_leave(self, cid: str) -> bool:
        """`/api/leave` 및 `player:leave`용 — /host·/remote·관객 화면에 즉각 반영."""
        p = self.players.get(cid)
        if not p:
            return False
        was_connected = bool(p.get("connected"))
        sock = self.player_sockets.pop(cid, None)
        if sock is not None:
            if sock.client_id == cid:
                sock.client_id = None
            sock.alive = False
            self.clients.discard(sock)
            self.audiences.discard(sock)
            try:
                await sock.ws.close(code=1000)
            except Exception:
                pass
        self._player_went_offline(cid)
        return was_connected

    async def detach(self, client: Client) -> None:
        client.alive = False
        self.clients.discard(client)
        self.hosts.discard(client)
        self.remotes.discard(client)
        self.audiences.discard(client)
        cid = client.client_id
        if cid:
            if self.player_sockets.get(cid) is client:
                self.player_sockets.pop(cid, None)
                self._player_went_offline(cid)
            client.client_id = None

    async def handle_message(self, client: Client, msg: dict) -> None:
        typ = msg.get("type")
        req_id = msg.get("reqId")
        result: dict = {"ok": True}
        try:
            if typ == "player:join":
                result = await self.on_join(client, msg)
            elif typ == "player:leave":
                await self.on_leave(client)
                result = {"ok": True}
            elif typ == "player:team":
                result = self.on_switch_team(client, msg)
            elif typ == "chat:send":
                result = await self.on_chat(client, msg)
            elif typ == "board:post":
                result = await self.on_board(client, msg)
            elif typ == "room:title":
                result = self.on_title(client, msg)
            elif typ == "room:mode":
                result = self.on_mode(client, msg)
            elif typ == "room:config":
                result = self.on_config(client, msg)
            elif typ == "stage:ui":
                result = self.on_stage_ui(client, msg)
            elif typ == "game:select":
                result = self.on_select(client, msg)
            elif typ == "game:start":
                result = await self.on_start(client, msg)
            elif typ == "game:control":
                result = self.on_control(client, msg)
            elif typ == "game:action":
                result = await self.on_action(client, msg)
            elif typ == "game:winners:reset":
                result = self.on_reset_winners(client)
            elif typ == "ox:reset_points":
                result = self.on_ox_reset_points(client)
            elif typ == "ox:set_auto_next":
                result = self.on_set_auto_next(client, msg, "ox")
            elif typ == "ox:next":
                result = self.on_next_question(client, msg, "ox")
            elif typ == "chosung:reset_points":
                result = self.on_chosung_reset_points(client)
            elif typ == "chosung:set_auto_next":
                result = self.on_set_auto_next(client, msg, "chosung")
            elif typ == "chosung:next":
                result = self.on_next_question(client, msg, "chosung")
            elif typ == "minority:reset_points":
                result = self.on_minority_reset_points(client)
            elif typ == "minority:set_auto_next":
                result = self.on_set_auto_next(client, msg, "minority")
            elif typ == "minority:next":
                result = self.on_next_question(client, msg, "minority")
            elif typ == "demo:set":
                result = await self.on_demo(client, msg)
            elif typ == "host:sync":
                if client.role in ("host", "remote"):
                    await client.send(self.host_state())
                result = {"ok": True}
            else:
                result = {"ok": False, "message": "알 수 없는 요청입니다."}
        except Exception as exc:  # never kill a socket on one bad action
            logger.exception("RPC 처리 오류 (%s)", typ)
            result = {"ok": False, "message": f"요청 처리 오류: {exc}"}
        if req_id is not None:
            payload = dict(result)
            payload["type"] = "ack"
            payload["reqId"] = req_id
            await client.send(payload)

    # ------------------------------------------------------------------ state serializers
    def public_player(self, p: dict) -> dict:
        return {
            "id": p["client_id"], "name": p["name"], "team": p["team"],
            "connected": p["connected"],
            "drawNumber": p.get("draw_number", 0),
            "demo": bool(p.get("demo")),
            "oxPoints": int(self.ox_points.get(p["client_id"], 0)),
            "chosungPoints": int(self.chosung_points.get(p["client_id"], 0)),
            "minorityPoints": int(self.minority_points.get(p["client_id"], 0)),
        }

    def connected_ids(self) -> list[str]:
        return [cid for cid, p in self.players.items() if p["connected"]]

    def ox_points_map(self) -> dict[str, int]:
        return {cid: int(self.ox_points.get(cid, 0)) for cid in self.players}

    def _points_ranking(self, pts_map: dict[str, int], correct_map: dict[str, int]) -> list[dict]:
        rows = []
        for cid, p in self.players.items():
            rows.append({
                "clientId": cid, "name": p["name"], "team": p["team"],
                "demo": bool(p.get("demo")),
                "points": int(pts_map.get(cid, 0)),
                "correct": int(correct_map.get(cid, 0)),
                "_joined": int(p.get("joined_at", 0) or 0),
            })
        rows.sort(key=lambda x: (-x["points"], -x["correct"], x["_joined"], x["clientId"]))
        for i, row in enumerate(rows):
            row.pop("_joined", None)
            row["rank"] = i + 1
        return rows

    def ox_ranking(self) -> list[dict]:
        """OX 퀴즈 세션 포인트 순위 (1~5등 표시 및 내 순위용). 다른 게임과 완전히 분리된 OX 전용 포인트."""
        return self._points_ranking(self.ox_points, self.ox_correct_counts)

    def chosung_points_map(self) -> dict[str, int]:
        return {cid: int(self.chosung_points.get(cid, 0)) for cid in self.players}

    def chosung_ranking(self) -> list[dict]:
        """초성 퀴즈 세션 포인트 순위 (OX 와도 분리된 초성 전용 포인트)."""
        return self._points_ranking(self.chosung_points, self.chosung_correct_counts)

    def minority_points_map(self) -> dict[str, int]:
        return {cid: int(self.minority_points.get(cid, 0)) for cid in self.players}

    def minority_ranking(self) -> list[dict]:
        """소수결 눈치게임 세션 포인트 순위 (다른 퀴즈와 분리된 소수결 전용 포인트)."""
        return self._points_ranking(self.minority_points, self.minority_correct_counts)

    def base_state(self, now: int, ox_rows: Optional[list] = None, cs_rows: Optional[list] = None,
                   mn_rows: Optional[list] = None) -> dict:
        connected = sum(1 for p in self.players.values() if p["connected"])
        return {
            "title": self.title,
            "mode": self.mode,
            "activeGame": self.active_game,
            "phase": self.phase,
            "countdownEndsAt": (self.round.get("countdown_ends_at") if (self.phase == "countdown" and self.round) else None),
            "config": {
                "winnerCount": self.config["winner_count"],
                "excludeWinners": self.config["exclude_winners"],
            },
            "connectedCount": connected,
            "totalParticipants": len(self.seen_clients),
            "serverTime": now,
            "players": [self.public_player(p) for p in self.players.values()],
            "drawnCount": len(self.drawn),
            "drawnIds": [cid for cid in self.players if cid in self.drawn],
            "demoEnabled": self.demo_enabled,
            "oxPoints": self.ox_points_map(),
            "oxRanking": ox_rows if ox_rows is not None else self.ox_ranking(),
            "oxRoundsPlayed": self.ox_rounds_played,
            "oxAutoNext": bool(self.ox_auto_next),
            "autoNextDelayMs": AUTO_NEXT_DELAY_MS,
            "chosungPoints": self.chosung_points_map(),
            "chosungRanking": cs_rows if cs_rows is not None else self.chosung_ranking(),
            "chosungRoundsPlayed": self.chosung_rounds_played,
            "chosungAutoNext": bool(self.chosung_auto_next),
            "minorityPoints": self.minority_points_map(),
            "minorityRanking": mn_rows if mn_rows is not None else self.minority_ranking(),
            "minorityRoundsPlayed": self.minority_rounds_played,
            "minorityAutoNext": bool(self.minority_auto_next),
        }

    def state_round(self, now: int, host: bool) -> Optional[dict]:
        rd = self.serialize_round(now, host=host)
        if rd and not rd.get("preview") and self.phase == "ended" and self.round:
            standings = self.round_standings(self.round)
            if standings:
                rd["standings"] = standings
        return rd

    def host_state(self, now: Optional[int] = None, ox_rows: Optional[list] = None, cs_rows: Optional[list] = None,
                   mn_rows: Optional[list] = None) -> dict:
        now = now or now_ms()
        st = self.base_state(now, ox_rows=ox_rows, cs_rows=cs_rows, mn_rows=mn_rows)
        st["type"] = "host:state"
        st["round"] = self.state_round(now, host=True)
        st["winnersHistory"] = self.winners_history[-80:]
        st["boardMessages"] = self.board_messages[-60:]
        st["ui"] = dict(self.ui)
        return st

    # ------------------------------------------------------------------ /join(관객) 초경량 상태
    def audience_shared_state(self, now: int, ox_rows: list[dict], cs_rows: list[dict],
                              round_shared: Optional[dict], mn_rows: Optional[list[dict]] = None) -> dict:
        """모든 관객에게 똑같이 보내는 공용 부분 — 한 번만 직렬화한다.

        전체 players 배열, oxPoints/chosungPoints 맵, 전체 oxRanking/chosungRanking,
        라운드의 전체 참가자별 맵은 포함하지 않는다(필요한 건 각자 personal `me`/`my`로).
        """
        return {
            "type": "public:state",
            "title": self.title,
            "mode": self.mode,
            "activeGame": self.active_game,
            "phase": self.phase,
            "countdownEndsAt": (self.round.get("countdown_ends_at") if (self.phase == "countdown" and self.round) else None),
            "config": {
                "winnerCount": self.config["winner_count"],
                "excludeWinners": self.config["exclude_winners"],
            },
            "connectedCount": sum(1 for p in self.players.values() if p["connected"]),
            "totalParticipants": len(self.seen_clients),
            "playerCount": len(self.players),
            "serverTime": now,
            "drawnCount": len(self.drawn),
            "demoEnabled": self.demo_enabled,
            "oxRanking": ox_rows[:5],
            "oxRoundsPlayed": self.ox_rounds_played,
            "oxAutoNext": bool(self.ox_auto_next),
            "autoNextDelayMs": AUTO_NEXT_DELAY_MS,
            "chosungRanking": cs_rows[:5],
            "chosungRoundsPlayed": self.chosung_rounds_played,
            "chosungAutoNext": bool(self.chosung_auto_next),
            "minorityRanking": (mn_rows if mn_rows is not None else self.minority_ranking())[:5],
            "minorityRoundsPlayed": self.minority_rounds_played,
            "minorityAutoNext": bool(self.minority_auto_next),
            "round": round_shared,
        }

    def audience_round_shared(self, now: int, standings_map: dict, standing_total: int) -> tuple[Optional[dict], dict]:
        """관객용 가벼운 라운드(공용 정보) + 개인화에 필요한 컨텍스트를 반환한다."""
        r = self.round
        ctx: dict = {"standings": standings_map}
        if not r:
            return None, ctx
        if r.get("preview"):
            return {"key": r.get("key"), "preview": True}, ctx
        key = r.get("key")
        ended = self.phase == "ended"
        out: dict = {"key": key}

        if key == "clicker":
            counts = r.get("counts", {})
            order = self.ranked_players(counts)
            ctx["clicker_rank"] = {cid: i + 1 for i, cid in enumerate(order)}
            ctx["clicker_counts"] = counts
            out.update({
                "duration": r["duration"],
                "clickerDifficulty": r.get("clicker_difficulty", CLICKER_DEFAULT_DIFFICULTY),
                "startedAt": r["started_at"], "endsAt": r["ends_at"],
                "winners": r.get("winners", []), "summary": r.get("summary", ""),
            })

        elif key == "ox":
            counts = {"O": 0, "X": 0}
            for ans in r["answers"].values():
                counts[ans["choice"]] = counts.get(ans["choice"], 0) + 1
            revealed = bool(r["revealed"])
            awarded_pts = r.get("points_awarded", {}) or {}
            order_rows = r.get("correct_order_rows", []) or []
            top_rows = order_rows[:10]
            out.update({
                "question": r["question"],
                "correctOrder": (top_rows if revealed else []),
                "answer": r["answer"] if revealed else None,
                "explain": r.get("explain", "") if revealed else None,
                "category": r.get("category", ""), "level": r.get("level", ""),
                "deckPos": r.get("deck_pos", 0), "deckTotal": r.get("deck_total", 0),
                "hasNext": bool(r.get("has_next")),
                "nextPos": ((int(r.get("deck_pos") or 0) + 1) if r.get("has_next") else 0),
                "duration": r.get("duration", 10),
                "startedAt": r["started_at"], "endsAt": r["ends_at"],
                "revealed": revealed, "counts": counts,
                "answeredCount": len(r["answers"]),
                "pointsAwarded": ({row["clientId"]: int(row.get("points", 0)) for row in top_rows} if revealed else {}),
                "maxQuestionPoints": 150,
                "autoNext": bool(r.get("auto_next")),
                "autoNextAt": (r.get("auto_next_at") if (revealed and r.get("auto_next_at")) else None),
                "setComplete": bool(r.get("set_complete")),
                "winners": r.get("winners", []), "summary": r.get("summary", ""),
            })
            ctx["ox"] = {
                "answers": r["answers"],
                "order_map": {row["clientId"]: row for row in order_rows},
                "awarded": awarded_pts, "answer": r["answer"], "revealed": revealed,
            }

        elif key == "chosung":
            revealed = bool(r["revealed"])
            c_pts = r.get("points_awarded", {}) or {}
            c_order_rows = []
            for i, cid in enumerate(r.get("correct_order", []) or []):
                sub = r["submissions"].get(cid) or {}
                resp = max(0.0, (float(sub.get("at", r["started_at"])) - float(r["started_at"])) / 1000.0)
                p = self.players.get(cid)
                c_order_rows.append({
                    "clientId": cid, "name": p["name"] if p else "",
                    "order": i + 1, "responseMs": int(round(resp * 1000)),
                    "points": int(c_pts.get(cid, 0)),
                })
            top_rows = c_order_rows[:10]
            out.update({
                "chosung": r["chosung"], "hint": r["hint"],
                "answer": r["answer"] if revealed else None,
                "correctOrder": (top_rows if revealed else []),
                "category": r.get("category", ""), "level": r.get("level", ""),
                "deckPos": r.get("deck_pos", 0), "deckTotal": r.get("deck_total", 0),
                "hasNext": bool(r.get("has_next")),
                "nextPos": ((int(r.get("deck_pos") or 0) + 1) if r.get("has_next") else 0),
                "duration": r.get("duration", 15),
                "startedAt": r["started_at"], "endsAt": r["ends_at"],
                "revealed": revealed,
                "submittedCount": len(r["submissions"]),
                "correctCount": len(r["correct_order"]),
                "pointsAwarded": ({row["clientId"]: int(row.get("points", 0)) for row in top_rows} if revealed else {}),
                "maxQuestionPoints": 150,
                "autoNext": bool(r.get("auto_next")),
                "autoNextAt": (r.get("auto_next_at") if (revealed and r.get("auto_next_at")) else None),
                "setComplete": bool(r.get("set_complete")),
                "winners": r.get("winners", []), "summary": r.get("summary", ""),
            })
            ctx["chosung"] = {
                "submissions": r["submissions"], "revealed": revealed,
                "awarded": c_pts, "correct_ids": {cid: True for cid in (r.get("correct_order") or [])},
            }

        elif key == "lucky":
            chosen_records = r.get("chosen_records", [])
            if ended:
                revealed = r.get("winners", [])
            else:
                elapsed = now - r["started_at"]
                k = sum(1 for rel in r.get("reveal_times", []) if elapsed >= rel)
                revealed = [
                    {
                        "clientId": c.get("id"), "name": c.get("name"), "team": c.get("team"),
                        "drawNumber": c.get("drawNumber"), "revealed": True,
                    }
                    for c in chosen_records[:k]
                ]
            cands = r["candidates"]
            cand_count = len(cands)
            if cand_count > AUDIENCE_LUCKY_SAMPLE_N:
                # 화면 연출용 후보(최대 14개 공만 그려짐) — 전체 500명 목록 대신 균등 샘플만 보낸다
                step = cand_count / AUDIENCE_LUCKY_SAMPLE_N
                cands = [cands[int(i * step)] for i in range(AUDIENCE_LUCKY_SAMPLE_N)]
            out.update({
                "candidates": cands, "candidateCount": cand_count,
                "totalWinners": len(chosen_records),
                "firstDrawMs": r.get("first_draw_ms", 2500),
                "drawInterval": r.get("draw_interval", 1900),
                "revealTimes": r.get("reveal_times", []),
                "startedAt": r["started_at"], "endsAt": r["ends_at"],
                "winners": revealed, "summary": r.get("summary", ""),
            })

        elif key == "balloon":
            ctx["balloon_pumps"] = r["pumps"]
            out.update({
                "duration": r["duration"], "startedAt": r["started_at"],
                "endsAt": r["ends_at"], "teamMode": r["team_mode"],
                "pressure": r["pressure"], "popped": r["popped"],
                "poppedBy": r.get("popped_by"), "poppedByName": r.get("popped_by_name"),
                "poppedTeam": r.get("popped_team"), "winningTeam": r.get("winning_team"),
                "endReason": r.get("end_reason"),
                "winners": r.get("winners", []), "summary": r.get("summary", ""),
            })

        elif key == "reaction":
            ctx["reaction_stops"] = r["stops"]
            out.update({
                "startedAt": r["started_at"], "hideAt": r["hide_at"],
                "targetMs": 10000, "deadlineAt": r["deadline_at"],
                "stoppedCount": len(r["stops"]),
                "winners": r.get("winners", []), "summary": r.get("summary", ""),
            })

        elif key == "stroop":
            ctx["stroop_progress"] = r["progress"]
            out.update({
                "total": r["total"], "startedAt": r["started_at"],
                "endsAt": r["ends_at"],
                "stroopDifficulty": r.get("stroop_difficulty", STROOP_DEFAULT_DIFFICULTY),
                "penaltyMs": r.get("penalty_ms", 1000),
                "winners": r.get("winners", []), "summary": r.get("summary", ""),
            })

        elif key == "race":
            prog_list = []
            for i, rc in enumerate(r["racers"]):
                prog = 1.0 if ended else self.race_progress(r, rc, i, now)
                prog_list.append((rc["client_id"], round(prog, 4), rc["lane"]))
            ranked = sorted(prog_list, key=lambda item: -item[1])
            ctx["race_rank"] = {cid: i + 1 for i, (cid, _, _) in enumerate(ranked)}
            ctx["race_prog"] = {cid: (prog, lane) for cid, prog, lane in prog_list}
            out.update({
                "startedAt": r["started_at"], "endsAt": r["ends_at"],
                "duration": r.get("duration"),
                "winners": r.get("winners", []), "summary": r.get("summary", ""),
            })

        elif key == "dog":
            ctx["dog_levels"] = r["levels"]
            out.update({
                "startedAt": r["started_at"], "endsAt": r["ends_at"],
                "winners": r.get("winners", []), "summary": r.get("summary", ""),
            })

        elif key == "kart":
            ctx["kart_players"] = r["players"]
            out.update({
                "teamMode": r["team_mode"], "startedAt": r["started_at"],
                "endsAt": r["ends_at"],
                "winningTeam": r.get("winning_team"),
                "winners": r.get("winners", []), "summary": r.get("summary", ""),
            })

        elif key == "snowball":
            ctx["snowball"] = (r["throws"], r["scores"])
            out.update({
                "startedAt": r["started_at"], "endsAt": r["ends_at"],
                "maxThrows": r["max_throws"], "targetPeriod": r["target_period"],
                "winners": r.get("winners", []), "summary": r.get("summary", ""),
            })

        elif key == "bowling":
            ctx["bowl_players"] = r["players"]
            out.update({
                "startedAt": r["started_at"], "endsAt": r["ends_at"],
                "winners": r.get("winners", []), "summary": r.get("summary", ""),
            })

        elif key == "decibel":
            peaks = r["peaks"]
            # 관객 화면의 TOP 5 미니 목록은 이름이 필요하므로 상위 5명만 이름과 함께 보낸다
            top = []
            for cid, pk in sorted(peaks.items(), key=lambda it: -it[1]):
                if pk <= 0:
                    break
                p = self.players.get(cid)
                if not p:
                    continue
                top.append({"clientId": cid, "name": p["name"], "peak": round(pk, 1)})
                if len(top) >= 5:
                    break
            ctx["decibel"] = (peaks, r["latest"])
            out.update({
                "duration": r["duration"], "startedAt": r["started_at"],
                "endsAt": r["ends_at"], "top": top,
                "winners": r.get("winners", []), "summary": r.get("summary", ""),
            })

        elif key == "minority":
            revealed = bool(r["revealed"])
            choices = r.get("choices", {})
            counts = {"A": 0, "B": 0}
            if revealed:
                for ch in choices.values():
                    side = ch.get("choice")
                    if side in counts:
                        counts[side] += 1
            pa = r.get("points_awarded", {}) or {}
            # 관객에게는 상위 5명의 획득 포인트만 공유 (전체 500명 맵 전송 금지)
            top_pa = {row["clientId"]: int(pa.get(row["clientId"], 0)) for row in self.minority_ranking()[:5]}
            ctx["minority"] = {
                "choices": choices, "revealed": revealed, "awarded": pa,
                "results": r.get("result_map", {}) or {},
            }
            out.update({
                "question": r["question"], "a": r["a"], "b": r["b"],
                "category": r.get("category", ""),
                "deckPos": r.get("deck_pos", 0), "deckTotal": r.get("deck_total", 0),
                "hasNext": bool(r.get("has_next")),
                "nextPos": ((int(r.get("deck_pos") or 0) + 1) if r.get("has_next") else 0),
                "duration": r.get("duration", MINORITY_DEFAULT_DURATION),
                "startedAt": r["started_at"], "endsAt": r["ends_at"],
                "revealed": revealed,
                "counts": (counts if revealed else {"A": 0, "B": 0}),
                "answeredCount": len(choices),
                "minoritySide": (r.get("minority_side") if revealed else None),
                "tie": bool(r.get("tie")) if revealed else False,
                "unanimous": bool(r.get("unanimous")) if revealed else False,
                "pointsAwarded": (top_pa if revealed else {}),
                "autoNext": bool(r.get("auto_next")),
                "autoNextAt": (r.get("auto_next_at") if (revealed and r.get("auto_next_at")) else None),
                "setComplete": bool(r.get("set_complete")),
                "winners": r.get("winners", []), "summary": r.get("summary", ""),
            })

        elif key == "shake":
            scores = r.get("scores", {})
            top = []
            for cid in sorted(scores, key=lambda c: (-scores.get(c, 0), (self.players.get(c) or {}).get("joined_at", 0), c)):
                p = self.players.get(cid)
                if not p or scores.get(cid, 0) <= 0:
                    continue
                top.append({"clientId": cid, "name": p["name"], "score": int(scores[cid])})
                if len(top) >= 5:
                    break
            ctx["shake"] = {"scores": scores, "shakes": r.get("shakes", {})}
            out.update({
                "duration": r["duration"], "startedAt": r["started_at"], "endsAt": r["ends_at"],
                "shakeDifficulty": r.get("shake_difficulty", SHAKE_DEFAULT_DIFFICULTY),
                "pattern": r.get("pattern", []), "patternTotalMs": r.get("pattern_total_ms", 0),
                "top": top,
                "winners": r.get("winners", []), "summary": r.get("summary", ""),
            })

        if ended:
            out["standingTotal"] = standing_total
        return out, ctx

    def audience_my(self, cid: str, ctx: dict) -> dict:
        """관객 한 명에게만 필요한 작은 개인 라운드 정보(`my`)."""
        r = self.round
        my: dict = {}
        if r and not r.get("preview"):
            key = r.get("key")
            if key == "clicker":
                my = {
                    "count": int((ctx.get("clicker_counts") or {}).get(cid, 0)),
                    "rank": int((ctx.get("clicker_rank") or {}).get(cid, 0)),
                }
            elif key == "ox":
                c = ctx.get("ox") or {}
                a = (c.get("answers") or {}).get(cid)
                if c.get("revealed"):
                    row = (c.get("order_map") or {}).get(cid)
                    my = {
                        "choice": a["choice"] if a else None,
                        "correct": (a["choice"] == c.get("answer")) if a else None,
                        "points": int((c.get("awarded") or {}).get(cid, 0)),
                        "order": row["order"] if row else None,
                        "responseMs": row["responseMs"] if row else None,
                    }
                else:
                    my = {"choice": a["choice"] if a else None, "submitted": bool(a)}
            elif key == "chosung":
                c = ctx.get("chosung") or {}
                sub = (c.get("submissions") or {}).get(cid)
                if c.get("revealed"):
                    my = {
                        "submitted": sub is not None,
                        "correct": bool(sub.get("correct")) if sub else False,
                        "points": int((c.get("awarded") or {}).get(cid, 0)),
                    }
                else:
                    my = {"submitted": sub is not None, "correct": None}
            elif key == "balloon":
                my = {"pumps": int((ctx.get("balloon_pumps") or {}).get(cid, 0))}
            elif key == "reaction":
                my = {"stopped": cid in (ctx.get("reaction_stops") or {})}
            elif key == "stroop":
                st = (ctx.get("stroop_progress") or {}).get(cid) or {}
                my = {
                    "progress": st.get("progress", 0), "wrong": st.get("wrong", 0),
                    "finished": bool(st.get("finished")), "finishMs": st.get("finish_ms"),
                }
            elif key == "race":
                pr = (ctx.get("race_prog") or {}).get(cid)
                if pr:
                    my = {"progress": pr[0], "lane": pr[1], "rank": int((ctx.get("race_rank") or {}).get(cid, 0))}
            elif key == "dog":
                my = {"level": float((ctx.get("dog_levels") or {}).get(cid, 0.0))}
            elif key == "kart":
                ps = (ctx.get("kart_players") or {}).get(cid)
                if ps:
                    my = {
                        "lane": ps["lane"], "progress": round(ps["progress"], 2),
                        "finished": ps["finished"], "finishTime": ps.get("finish_time"),
                        "boosterReadyAt": ps["booster_ready_at"], "boosts": ps["boosts"],
                    }
            elif key == "snowball":
                throws_map, scores_map = ctx.get("snowball") or ({}, {})
                my = {"throws": int(throws_map.get(cid, 0)), "score": int(scores_map.get(cid, 0))}
            elif key == "bowling":
                ps = (ctx.get("bowl_players") or {}).get(cid)
                if ps:
                    my = {
                        "frame": ps["frame"], "roll": ps["roll"],
                        "remaining": ps["remaining"], "total": ps["total"], "done": ps["done"],
                    }
            elif key == "decibel":
                peaks, latest = ctx.get("decibel") or ({}, {})
                my = {"peak": round(float(peaks.get(cid, 0.0)), 1), "latest": round(float(latest.get(cid, 30.0)), 1)}
            elif key == "minority":
                c = ctx.get("minority") or {}
                ch = (c.get("choices") or {}).get(cid)
                choice = ch.get("choice") if isinstance(ch, dict) else None
                if c.get("revealed"):
                    my = {
                        "choice": choice, "submitted": bool(ch),
                        "points": int((c.get("awarded") or {}).get(cid, 0)),
                        "result": (c.get("results") or {}).get(cid, "none"),
                    }
                else:
                    my = {"choice": choice, "submitted": bool(ch)}
            elif key == "shake":
                sc = ctx.get("shake") or {}
                my = {
                    "score": int((sc.get("scores") or {}).get(cid, 0)),
                    "shakes": int((sc.get("shakes") or {}).get(cid, 0)),
                }
        stg = ctx.get("standings") or {}
        if cid in stg:
            my = dict(my)
            my["standing"] = stg[cid]
        return my

    def audience_state_text(self, cid: Optional[str], now: int, ox_rows: Optional[list[dict]] = None,
                            cs_rows: Optional[list[dict]] = None, mn_rows: Optional[list[dict]] = None) -> str:
        """관객 한 명 분의 public:state JSON 문자열을 만든다.

        공용 부분은 한 번만 직렬화해 재사용하고, 개인 부분(`me`·`my`)만 이어 붙인다.
        """
        ox_rows = ox_rows if ox_rows is not None else self.ox_ranking()
        cs_rows = cs_rows if cs_rows is not None else self.chosung_ranking()
        mn_rows = mn_rows if mn_rows is not None else self.minority_ranking()
        r = self.round
        standings_map: dict = {}
        standing_total = 0
        if r and not r.get("preview") and self.phase == "ended":
            stg = self.round_standings(r)
            standing_total = len(stg)
            standings_map = {row["clientId"]: row for row in stg}
        round_shared, ctx = self.audience_round_shared(now, standings_map, standing_total)
        shared = self.audience_shared_state(now, ox_rows, cs_rows, round_shared, mn_rows=mn_rows)
        shared_json = json.dumps(shared, ensure_ascii=False, separators=(",", ":"))
        ox_rank = {row["clientId"]: row["rank"] for row in ox_rows}
        cs_rank = {row["clientId"]: row["rank"] for row in cs_rows}
        mn_rank = {row["clientId"]: row["rank"] for row in mn_rows}
        return self._compose_audience_text(shared_json, cid, ctx, ox_rank, cs_rank, mn_rank)

    def _personal_audience_fragment(self, cid: Optional[str], ctx: dict, ox_rank: dict, cs_rank: dict,
                                    mn_rank: Optional[dict] = None) -> str:
        p = self.players.get(cid) if cid else None
        if not p:
            return '"me":null,"my":null'
        mn_rank = mn_rank or {}
        me = {
            "id": cid, "name": p["name"], "team": p["team"], "connected": p["connected"],
            "drawNumber": p.get("draw_number", 0), "demo": bool(p.get("demo")),
            "oxPoints": int(self.ox_points.get(cid, 0)), "oxRank": int(ox_rank.get(cid, 0)),
            "chosungPoints": int(self.chosung_points.get(cid, 0)), "chosungRank": int(cs_rank.get(cid, 0)),
            "minorityPoints": int(self.minority_points.get(cid, 0)), "minorityRank": int(mn_rank.get(cid, 0)),
        }
        my = self.audience_my(cid, ctx)
        personal_json = json.dumps({"me": me, "my": my}, ensure_ascii=False, separators=(",", ":"))
        return personal_json[1:-1]

    def _compose_audience_text(self, shared_json: str, cid: Optional[str], ctx: dict,
                               ox_rank: dict, cs_rank: dict, mn_rank: Optional[dict] = None) -> str:
        shared_inner = shared_json[1:-1]
        return "{" + shared_inner + "," + self._personal_audience_fragment(cid, ctx, ox_rank, cs_rank, mn_rank) + "}"

    async def send_audience_state(self, client: Client) -> None:
        now = now_ms()
        ox_rows = self.ox_ranking()
        cs_rows = self.chosung_ranking()
        mn_rows = self.minority_ranking()
        text = self.audience_state_text(client.client_id, now, ox_rows, cs_rows, mn_rows)
        await client.send_text(text)

    def public_state(self, now: Optional[int] = None) -> dict:
        """(진단용) 전체 공개 상태 스냅샷 — 실제 브로드캐스트에는 관객용 경량 상태를 사용한다."""
        now = now or now_ms()
        st = self.base_state(now)
        st["type"] = "public:state"
        st["round"] = self.state_round(now, host=False)
        return st

    # ------------------------------------------------------------------ own-rank standings (ended rounds)
    def round_standings(self, r: dict) -> list[dict]:
        """Full ranking of every round participant with their record (for `내 등수` on /join).

        Lucky draw has no ordered ranking (handled from `winners` on the client).
        """
        key = r.get("key")
        if key == "lucky":
            return []
        players = self.players
        active = [cid for cid in (r.get("active_ids") or []) if cid in players]

        def pool(extra_keys) -> list[str]:
            seen = []
            for cid in list(active) + [cid for cid in (extra_keys or []) if cid in players]:
                if cid not in seen and cid in players:
                    seen.append(cid)
            return seen

        def make_row(cid: str, rank: int, extra: str, **fields) -> dict:
            p = players[cid]
            row = {"rank": rank, "clientId": cid, "name": p["name"], "team": p["team"], "extra": extra}
            row.update(fields)
            return row

        def joined(cid: str) -> int:
            return players[cid]["joined_at"]

        try:
            if key == "clicker":
                counts = r.get("counts", {})
                cids = pool(counts.keys())
                cids.sort(key=lambda cid: (-counts.get(cid, 0), joined(cid), cid))
                return [make_row(cid, i + 1, f"{counts.get(cid, 0)}회", count=counts.get(cid, 0)) for i, cid in enumerate(cids)]

            if key == "ox":
                answers = r.get("answers", {})
                ans = r.get("answer")
                pts = r.get("points_awarded", {}) or {}
                started_at = r.get("started_at") or 0
                cids = pool(answers.keys())
                correct_ids = sorted(
                    [cid for cid in cids if cid in answers and answers[cid].get("choice") == ans],
                    key=lambda cid: (answers[cid].get("at", 10**18), cid),
                )
                wrong_ids = sorted(
                    [cid for cid in cids if cid in answers and answers[cid].get("choice") != ans],
                    key=lambda cid: (answers[cid].get("at", 10**18), cid),
                )
                none_ids = sorted([cid for cid in cids if cid not in answers], key=lambda cid: (joined(cid), cid))
                rows = []
                for i, cid in enumerate(correct_ids + wrong_ids + none_ids):
                    gain = int(pts.get(cid, 0))
                    if cid in correct_ids:
                        ch = answers[cid].get("choice")
                        order_no = correct_ids.index(cid) + 1
                        sec = max(0.0, (float(answers[cid].get("at", started_at)) - float(started_at)) / 1000.0) if started_at else 0.0
                        rows.append(make_row(cid, i + 1, f"정답 · {ch} · {order_no}번째 정답 · {sec:.1f}초 · +{gain}P",
                                              choice=ch, correct=True, order=order_no, responseSec=round(sec, 2), points=gain))
                    elif cid in answers:
                        ch = answers[cid].get("choice")
                        rows.append(make_row(cid, i + 1, f"오답 · {ch} · +0P", choice=ch, correct=False, points=0))
                    else:
                        rows.append(make_row(cid, i + 1, "미응답 · +0P", choice=None, correct=None, points=0))
                return rows

            if key == "chosung":
                subs = r.get("submissions", {})
                pts = r.get("points_awarded", {}) or {}
                cids = pool(subs.keys())
                correct_order = [cid for cid in r.get("correct_order", []) if cid in cids]
                wrong_ids = sorted(
                    [cid for cid in cids if cid in subs and not subs[cid].get("correct") and cid not in correct_order],
                    key=lambda cid: (subs[cid].get("at", 10**18), cid),
                )
                none_ids = sorted([cid for cid in cids if cid not in subs], key=lambda cid: (joined(cid), cid))
                rows = []
                c_started = r.get("started_at") or 0
                for i, cid in enumerate(correct_order + wrong_ids + none_ids):
                    gain = int(pts.get(cid, 0))
                    if cid in correct_order:
                        order_no = correct_order.index(cid) + 1
                        csec = max(0.0, (float(subs[cid].get("at", c_started)) - float(c_started)) / 1000.0) if c_started else 0.0
                        rows.append(make_row(cid, i + 1, f"정답 · {order_no}번째 정답 · {csec:.1f}초 · +{gain}P",
                                              correct=True, order=order_no, responseSec=round(csec, 2), submitted=True, points=gain))
                    elif cid in subs:
                        rows.append(make_row(cid, i + 1, f"오답 · {str(subs[cid].get('text', ''))[:18]} · +0P", correct=False, submitted=True, points=0))
                    else:
                        rows.append(make_row(cid, i + 1, "미제출 · +0P", correct=None, submitted=False, points=0))
                return rows

            if key == "balloon":
                pumps = r.get("pumps", {})
                cids = pool(pumps.keys())
                cids.sort(key=lambda cid: (-pumps.get(cid, 0), joined(cid), cid))
                return [make_row(cid, i + 1, f"{pumps.get(cid, 0)}펌프", pumps=pumps.get(cid, 0)) for i, cid in enumerate(cids)]

            if key == "reaction":
                stops = r.get("stops", {})
                cids = pool(stops.keys())
                stopped = sorted(
                    [cid for cid in cids if cid in stops],
                    key=lambda cid: (stops[cid]["diff"], stops[cid].get("at", 0), cid),
                )
                none_ids = sorted([cid for cid in cids if cid not in stops], key=lambda cid: (joined(cid), cid))
                rows = []
                for i, cid in enumerate(stopped + none_ids):
                    if cid in stops:
                        s = stops[cid]
                        el = round(s["elapsed"] / 1000.0, 3)
                        df = round(s["diff"] / 1000.0, 3)
                        rows.append(make_row(cid, i + 1, f"{el:.2f}초 · 오차 {df:.3f}초", elapsed=el, diff=df))
                    else:
                        rows.append(make_row(cid, i + 1, "STOP 미입력", elapsed=None, diff=None))
                return rows

            if key == "stroop":
                prog = r.get("progress", {})
                cids = pool(prog.keys())
                cids.sort(key=lambda cid: (
                    0 if prog[cid]["finished"] else 1,
                    prog[cid].get("finish_ms") or 10**18,
                    -prog[cid]["progress"],
                    prog[cid]["wrong"],
                    joined(cid), cid,
                ))
                total = r.get("total", 0)
                rows = []
                for i, cid in enumerate(cids):
                    s = prog[cid]
                    if s["finished"]:
                        sec = round((s.get("finish_ms") or 0) / 1000.0, 2)
                        extra = f"{s['progress']}/{total} 완주 · {sec:.2f}초 · 오답 {s['wrong']}"
                    else:
                        extra = f"{s['progress']}/{total} · 오답 {s['wrong']}"
                    rows.append(make_row(cid, i + 1, extra, progress=s["progress"], wrong=s["wrong"], finished=s["finished"], finishMs=s.get("finish_ms")))
                return rows

            if key == "race":
                racers = [rc for rc in r.get("racers", []) if rc.get("client_id") in players]
                racers.sort(key=lambda rc: (rc.get("finish_time", 10**18), rc["client_id"]))
                rows = []
                for i, rc in enumerate(racers):
                    ft = rc.get("finish_time") or 0
                    rows.append(make_row(rc["client_id"], i + 1, f"결승선 {ft / 1000.0:.2f}초", finishTime=round(ft / 1000.0, 2)))
                return rows

            if key == "dog":
                levels = r.get("levels", {})
                cids = pool(levels.keys())
                cids.sort(key=lambda cid: (-levels.get(cid, 0.0), joined(cid), cid))
                return [make_row(cid, i + 1, f"{round(levels.get(cid, 0.0), 1)}/100", level=round(levels.get(cid, 0.0), 1)) for i, cid in enumerate(cids)]

            if key == "kart":
                pls = r.get("players", {})
                cids = [cid for cid in pool(pls.keys()) if cid in pls]
                cids.sort(key=lambda cid: (
                    0 if pls[cid]["finished"] else 1,
                    pls[cid].get("finish_time") or 10**18,
                    -pls[cid]["progress"],
                    joined(cid), cid,
                ))
                rows = []
                for i, cid in enumerate(cids):
                    ps = pls[cid]
                    prog = round(ps["progress"], 1)
                    rows.append(make_row(cid, i + 1, f"{prog}% · 부스터 {ps.get('boosts', 0)}회", progress=prog, boosts=ps.get("boosts", 0), finished=ps["finished"]))
                return rows

            if key == "snowball":
                scores = r.get("scores", {})
                throws = r.get("throws", {})
                cids = pool(scores.keys())
                cids.sort(key=lambda cid: (-scores.get(cid, 0), throws.get(cid, 0), joined(cid), cid))
                return [make_row(cid, i + 1, f"{scores.get(cid, 0)}점 · {throws.get(cid, 0)}회 던짐", score=scores.get(cid, 0), throws=throws.get(cid, 0)) for i, cid in enumerate(cids)]

            if key == "bowling":
                pls = r.get("players", {})
                cids = [cid for cid in pool(pls.keys()) if cid in pls]
                cids.sort(key=lambda cid: (-pls[cid]["total"], 0 if pls[cid]["done"] else 1, joined(cid), cid))
                rows = []
                for i, cid in enumerate(cids):
                    ps = pls[cid]
                    frames = ps["frame"] if ps["done"] else min(3, ps.get("frame", 0) + 1)
                    rows.append(make_row(cid, i + 1, f"{ps['total']}핀 · {frames}/3프레임", total=ps["total"], frames=frames))
                return rows

            if key == "decibel":
                peaks = r.get("peaks", {})
                cids = pool(peaks.keys())
                cids.sort(key=lambda cid: (-peaks.get(cid, 0.0), joined(cid), cid))
                return [make_row(cid, i + 1, f"{round(peaks.get(cid, 0.0), 1):.1f} dB", peakDb=round(peaks.get(cid, 0.0), 1)) for i, cid in enumerate(cids)]

            if key == "minority":
                choices = r.get("choices", {}) or {}
                pa = r.get("points_awarded", {}) or {}
                res_map = r.get("result_map", {}) or {}
                cids = pool(choices.keys())
                cids.sort(key=lambda cid: (-int(pa.get(cid, 0)), 0 if cid in choices else 1, joined(cid), cid))
                rows = []
                for i, cid in enumerate(cids):
                    ch = (choices.get(cid) or {}).get("choice")
                    res = res_map.get(cid, "none")
                    gain = int(pa.get(cid, 0))
                    if res == "minority":
                        extra = f"소수파 {ch} 선택 · +{gain}P"
                    elif res == "tie":
                        extra = f"동점 보너스 {ch} · +{gain}P"
                    elif res == "majority":
                        extra = f"다수파 {ch} 선택 · +0P"
                    elif res == "same":
                        extra = f"전원 같은 선택 {ch} · +0P"
                    else:
                        extra = "미선택 · +0P"
                    rows.append(make_row(cid, i + 1, extra, choice=ch, result=res, points=gain))
                return rows

            if key == "shake":
                scores = r.get("scores", {}) or {}
                shakes = r.get("shakes", {}) or {}
                good = r.get("good", {}) or {}
                bad = r.get("bad", {}) or {}
                cids = pool(scores.keys())
                cids.sort(key=lambda cid: (-int(scores.get(cid, 0)), -int(shakes.get(cid, 0)), joined(cid), cid))
                rows = []
                for i, cid in enumerate(cids):
                    sc = int(scores.get(cid, 0))
                    sh = int(shakes.get(cid, 0))
                    extra = f"{sc}점 · 흔들기 {sh}회"
                    if int(bad.get(cid, 0)) > 0:
                        extra += f" · 감점 {int(bad.get(cid, 0))}회"
                    rows.append(make_row(cid, i + 1, extra, score=sc, shakes=sh, good=int(good.get(cid, 0)), bad=int(bad.get(cid, 0))))
                return rows
        except Exception:
            return []
        return []

    async def broadcast_now(self) -> None:
        now = now_ms()
        ox_rows = self.ox_ranking()
        cs_rows = self.chosung_ranking()
        mn_rows = self.minority_ranking()
        # /host · /remote: 전체 상태 그대로 — 한 번만 직렬화해 재사용하고 비차단으로 보낸다
        hs = self.host_state(now, ox_rows=ox_rows, cs_rows=cs_rows, mn_rows=mn_rows)
        host_text = json.dumps(hs, ensure_ascii=False, separators=(",", ":"))
        for c in list(self.hosts | self.remotes):
            if c.alive:
                c.offer_text(host_text)
        aud = [c for c in list(self.audiences) if c.alive]
        if not aud:
            return
        # 관객: 공용 부분은 한 번만 직렬화, 개인 조각(me·my)만 클라이언트별로 작게 이어 붙인다
        r = self.round
        standings_map: dict = {}
        standing_total = 0
        if r and not r.get("preview") and self.phase == "ended":
            stg = self.round_standings(r)
            standing_total = len(stg)
            standings_map = {row["clientId"]: row for row in stg}
        round_shared, ctx = self.audience_round_shared(now, standings_map, standing_total)
        shared_json = json.dumps(
            self.audience_shared_state(now, ox_rows, cs_rows, round_shared, mn_rows=mn_rows),
            ensure_ascii=False, separators=(",", ":"),
        )
        shared_inner = shared_json[1:-1]
        ox_rank = {row["clientId"]: row["rank"] for row in ox_rows}
        cs_rank = {row["clientId"]: row["rank"] for row in cs_rows}
        mn_rank = {row["clientId"]: row["rank"] for row in mn_rows}
        frag_cache: dict[Optional[str], str] = {}
        for c in aud:
            cid = c.client_id
            frag = frag_cache.get(cid)
            if frag is None:
                frag = self._personal_audience_fragment(cid, ctx, ox_rank, cs_rank, mn_rank)
                frag_cache[cid] = frag
            c.offer_text("{" + shared_inner + "," + frag + "}")

    async def broadcast_json(self, payload: dict) -> None:
        text = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
        for c in list(self.clients):
            if not c.alive:
                continue
            if c.role == "audience":
                c.offer_text(text)  # 관객이 바쁘면 다음 메시지로 자연스럽게 넘어감(방 전체 지연 방지)
            else:
                await c.send_text(text)

    async def emit_sfx(self, kind: str) -> None:
        payload = {"type": "sfx", "kind": kind, "at": now_ms()}
        text = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
        for c in list(self.hosts):
            if c.alive:
                await c.send_text(text)

    def serialize_round(self, now: int, host: bool) -> Optional[dict]:
        r = self.round
        if not r:
            return None
        if r.get("preview"):
            return {"key": r.get("key"), "preview": True}
        key = r.get("key")
        if key == "clicker":
            rows = []
            for cid, count in r["counts"].items():
                p = self.players.get(cid)
                if p:
                    rows.append({"clientId": cid, "name": p["name"], "team": p["team"], "count": count})
            rows.sort(key=lambda x: -x["count"])
            return {
                "key": key, "duration": r["duration"],
                "clickerDifficulty": r.get("clicker_difficulty", CLICKER_DEFAULT_DIFFICULTY),
                "startedAt": r["started_at"],
                "endsAt": r["ends_at"], "rows": rows,
                "winners": r.get("winners", []), "summary": r.get("summary", ""),
            }
        if key == "ox":
            counts = {"O": 0, "X": 0}
            for ans in r["answers"].values():
                counts[ans["choice"]] = counts.get(ans["choice"], 0) + 1
            awarded_pts = r.get("points_awarded", {}) or {}
            order_rows = r.get("correct_order_rows", []) or []
            order_map = {row["clientId"]: row for row in order_rows}
            answers = {
                cid: {
                    "choice": a["choice"],
                    "correct": (a["choice"] == r["answer"]) if r["revealed"] else None,
                    **({"points": int(awarded_pts.get(cid, 0))} if r["revealed"] else {}),
                    **({"order": order_map[cid]["order"], "responseMs": order_map[cid]["responseMs"]}
                       if (r["revealed"] and cid in order_map) else {}),
                }
                for cid, a in r["answers"].items()
            }
            return {
                "key": key, "question": r["question"],
                "correctOrder": (order_rows if r["revealed"] else []),
                "deck": (r.get("deck") or []) if host else [],
                "answer": r["answer"] if (r["revealed"] or host) else None,
                "explain": r.get("explain", "") if (r["revealed"] or host) else None,
                "category": r.get("category", ""),
                "level": r.get("level", ""),
                "deckPos": r.get("deck_pos", 0), "deckTotal": r.get("deck_total", 0),
                "hasNext": bool(r.get("has_next")),
                "nextPos": ((int(r.get("deck_pos") or 0) + 1) if r.get("has_next") else 0),
                "duration": r.get("duration", 10),
                "startedAt": r["started_at"], "endsAt": r["ends_at"],
                "revealed": r["revealed"], "counts": counts, "answers": answers,
                "answeredCount": len(r["answers"]),
                "pointsAwarded": ({cid: int(v) for cid, v in awarded_pts.items()} if r["revealed"] else {}),
                "maxQuestionPoints": 150,
                "autoNext": bool(r.get("auto_next")),
                "autoNextAt": (r.get("auto_next_at") if (r["revealed"] and r.get("auto_next_at")) else None),
                "setComplete": bool(r.get("set_complete")),
                "oxPoints": self.ox_points_map(),
                "oxRanking": self.ox_ranking()[:10],
                "oxRoundsPlayed": self.ox_rounds_played,
                "winners": r.get("winners", []), "summary": r.get("summary", ""),
            }
        if key == "chosung":
            c_pts = r.get("points_awarded", {}) or {}
            c_order_rows = []
            for i, cid in enumerate(r.get("correct_order", []) or []):
                sub = r["submissions"].get(cid) or {}
                resp = max(0.0, (float(sub.get("at", r["started_at"])) - float(r["started_at"])) / 1000.0)
                c_order_rows.append({"clientId": cid, "order": i + 1, "responseMs": int(round(resp * 1000)),
                                     "points": int(c_pts.get(cid, 0))})
            return {
                "key": key, "chosung": r["chosung"], "hint": r["hint"],
                "answer": r["answer"] if (r["revealed"] or host) else None,
                "correctOrder": (c_order_rows if r["revealed"] else []),
                "deck": (r.get("deck") or []) if host else [],
                "category": r.get("category", ""),
                "level": r.get("level", ""),
                "deckPos": r.get("deck_pos", 0), "deckTotal": r.get("deck_total", 0),
                "hasNext": bool(r.get("has_next")),
                "nextPos": ((int(r.get("deck_pos") or 0) + 1) if r.get("has_next") else 0),
                "duration": r.get("duration", 15),
                "startedAt": r["started_at"], "endsAt": r["ends_at"],
                "revealed": r["revealed"],
                "submittedCount": len(r["submissions"]),
                "correctCount": len(r["correct_order"]),
                "submissions": r["submissions"] if host else {},
                "submittedIds": [cid for cid in r["submissions"] if cid in self.players],
                "pointsAwarded": ({cid: int(v) for cid, v in c_pts.items()} if r["revealed"] else {}),
                "maxQuestionPoints": 150,
                "autoNext": bool(r.get("auto_next")),
                "autoNextAt": (r.get("auto_next_at") if (r["revealed"] and r.get("auto_next_at")) else None),
                "setComplete": bool(r.get("set_complete")),
                "chosungPoints": self.chosung_points_map(),
                "chosungRanking": self.chosung_ranking()[:10],
                "chosungRoundsPlayed": self.chosung_rounds_played,
                "winners": r.get("winners", []), "summary": r.get("summary", ""),
            }
        if key == "lucky":
            chosen_records = r.get("chosen_records", [])
            if self.phase == "ended":
                revealed = r.get("winners", [])
            else:
                elapsed = now - r["started_at"]
                k = sum(1 for rel in r.get("reveal_times", []) if elapsed >= rel)
                revealed = [
                    {
                        "clientId": c.get("id"), "name": c.get("name"), "team": c.get("team"),
                        "drawNumber": c.get("drawNumber"), "revealed": True,
                    }
                    for c in chosen_records[:k]
                ]
            return {
                "key": key, "candidates": r["candidates"],
                "totalWinners": len(chosen_records),
                "firstDrawMs": r.get("first_draw_ms", 2500),
                "drawInterval": r.get("draw_interval", 1900),
                "revealTimes": r.get("reveal_times", []),
                "startedAt": r["started_at"], "endsAt": r["ends_at"],
                "winners": revealed,
                "summary": r.get("summary", ""),
            }
        if key == "balloon":
            team_mode = r["team_mode"]
            return {
                "key": key, "duration": r["duration"], "startedAt": r["started_at"],
                "endsAt": r["ends_at"], "teamMode": team_mode,
                "pressure": r["pressure"], "pumps": r["pumps"],
                "popped": r["popped"], "poppedBy": r.get("popped_by"),
                "poppedByName": r.get("popped_by_name"),
                "poppedTeam": r.get("popped_team"),
                "winningTeam": r.get("winning_team"),
                "endReason": r.get("end_reason"),
                "winners": r.get("winners", []), "summary": r.get("summary", ""),
            }
        if key == "reaction":
            stops_public = {cid: {"stopped": True} for cid in r["stops"]}
            stops_host = {cid: {"elapsed": s["elapsed"], "diff": s["diff"]} for cid, s in r["stops"].items()}
            return {
                "key": key, "startedAt": r["started_at"], "hideAt": r["hide_at"],
                "targetMs": 10000, "deadlineAt": r["deadline_at"],
                "stops": stops_host if host else stops_public,
                "stoppedCount": len(r["stops"]),
                "winners": r.get("winners", []), "summary": r.get("summary", ""),
            }
        if key == "stroop":
            rows = []
            for cid, s in r["progress"].items():
                p = self.players.get(cid)
                if p:
                    rows.append({
                        "clientId": cid, "name": p["name"], "team": p["team"],
                        "progress": s["progress"], "wrong": s["wrong"],
                        "finished": s["finished"], "finishMs": s["finish_ms"],
                    })
            rows.sort(key=lambda x: (-int(x["finished"]), x["finishMs"] or 10**9, -x["progress"], x["wrong"]))
            return {
                "key": key, "total": r["total"], "startedAt": r["started_at"],
                "endsAt": r["ends_at"],
                "stroopDifficulty": r.get("stroop_difficulty", STROOP_DEFAULT_DIFFICULTY),
                "penaltyMs": r.get("penalty_ms", 1000),
                "rows": rows,
                "winners": r.get("winners", []), "summary": r.get("summary", ""),
            }
        if key == "race":
            ended = self.phase == "ended"
            racers = []
            for i, rc in enumerate(r["racers"]):
                prog = 1.0 if ended else self.race_progress(r, rc, i, now)
                racers.append({
                    "clientId": rc["client_id"], "name": rc["name"], "team": rc["team"],
                    "lane": rc["lane"], "progress": round(prog, 4),
                })
            return {
                "key": key, "startedAt": r["started_at"], "endsAt": r["ends_at"],
                "racers": racers, "winners": r.get("winners", []),
                "summary": r.get("summary", ""),
            }
        if key == "dog":
            return {
                "key": key, "startedAt": r["started_at"], "endsAt": r["ends_at"],
                "levels": r["levels"],
                "winners": r.get("winners", []), "summary": r.get("summary", ""),
            }
        if key == "kart":
            players_public = {
                cid: {
                    "lane": ps["lane"], "progress": round(ps["progress"], 2),
                    "finished": ps["finished"], "finishTime": ps.get("finish_time"),
                    "boosterReadyAt": ps["booster_ready_at"], "boosts": ps["boosts"],
                }
                for cid, ps in r["players"].items()
            }
            return {
                "key": key, "teamMode": r["team_mode"], "startedAt": r["started_at"],
                "endsAt": r["ends_at"], "players": players_public,
                "segments": r["segments"], "teamStats": self.kart_team_stats(r),
                "winningTeam": r.get("winning_team"),
                "winners": r.get("winners", []), "summary": r.get("summary", ""),
            }
        if key == "snowball":
            return {
                "key": key, "startedAt": r["started_at"], "endsAt": r["ends_at"],
                "maxThrows": r["max_throws"], "targetPeriod": r["target_period"],
                "throws": r["throws"], "scores": r["scores"], "shots": r["shots"][-30:],
                "winners": r.get("winners", []), "summary": r.get("summary", ""),
            }
        if key == "bowling":
            players_public = {}
            for cid, ps in r["players"].items():
                lr = ps.get("last_roll")
                players_public[cid] = {
                    "frame": ps["frame"], "roll": ps["roll"],
                    "remaining": ps["remaining"], "total": ps["total"],
                    "done": ps["done"],
                    "lastRoll": ({
                        "knocked": lr["knocked"], "remaining": lr["remaining"],
                        "frame": lr["frame"], "roll": lr["roll"], "at": lr["at"],
                        "power": lr.get("power"), "angle": lr.get("angle"),
                    } if lr else None),
                }
            return {
                "key": key, "startedAt": r["started_at"], "endsAt": r["ends_at"],
                "players": players_public, "winners": r.get("winners", []),
                "summary": r.get("summary", ""),
            }
        if key == "decibel":
            return {
                "key": key, "duration": r["duration"], "startedAt": r["started_at"],
                "endsAt": r["ends_at"], "peaks": r["peaks"], "latest": r["latest"],
                "winners": r.get("winners", []), "summary": r.get("summary", ""),
            }
        if key == "minority":
            revealed = bool(r["revealed"])
            choices = r.get("choices", {}) or {}
            counts = {"A": 0, "B": 0}
            if revealed:
                for ch in choices.values():
                    side = ch.get("choice")
                    if side in counts:
                        counts[side] += 1
            pa = r.get("points_awarded", {}) or {}
            return {
                "key": key, "question": r["question"], "a": r["a"], "b": r["b"],
                "category": r.get("category", ""),
                "deck": (r.get("deck") or []) if host else [],
                "deckPos": r.get("deck_pos", 0), "deckTotal": r.get("deck_total", 0),
                "hasNext": bool(r.get("has_next")),
                "nextPos": ((int(r.get("deck_pos") or 0) + 1) if r.get("has_next") else 0),
                "duration": r.get("duration", MINORITY_DEFAULT_DURATION),
                "startedAt": r["started_at"], "endsAt": r["ends_at"],
                "revealed": revealed,
                "counts": (counts if revealed else {"A": 0, "B": 0}),
                "answeredCount": len(choices),
                "minoritySide": (r.get("minority_side") if revealed else None),
                "tie": bool(r.get("tie")) if revealed else False,
                "unanimous": bool(r.get("unanimous")) if revealed else False,
                "pointsAwarded": ({cid: int(v) for cid, v in pa.items()} if revealed else {}),
                "autoNext": bool(r.get("auto_next")),
                "autoNextAt": (r.get("auto_next_at") if (revealed and r.get("auto_next_at")) else None),
                "setComplete": bool(r.get("set_complete")),
                "minorityPoints": self.minority_points_map() if host else None,
                "minorityRanking": self.minority_ranking()[:10] if host else None,
                "minorityRoundsPlayed": self.minority_rounds_played,
                "winners": r.get("winners", []), "summary": r.get("summary", ""),
            }
        if key == "shake":
            return {
                "key": key, "duration": r["duration"], "startedAt": r["started_at"], "endsAt": r["ends_at"],
                "shakeDifficulty": r.get("shake_difficulty", SHAKE_DEFAULT_DIFFICULTY),
                "pattern": r.get("pattern", []), "patternTotalMs": r.get("pattern_total_ms", 0),
                "scores": r["scores"], "shakes": r["shakes"], "good": r["good"], "bad": r["bad"],
                "winners": r.get("winners", []), "summary": r.get("summary", ""),
            }
        return None

    @staticmethod
    def race_progress(r: dict, rc: dict, idx: int, now: int) -> float:
        t = max(0, now - r["started_at"])
        raw = t / max(1, rc["finish_time"])
        if raw >= 1:
            return 1.0
        jitter = 0.014 * math.sin(t / 105.0 + idx * 1.7) * (1.0 - raw)
        return clamp(raw + jitter, 0.0, 1.0)

    # ------------------------------------------------------------------ timers
    def cancel_timer(self, name: str) -> None:
        task = self.timers.pop(name, None)
        if task and task is not asyncio.current_task() and not task.done():
            task.cancel()

    def clear_timers(self) -> None:
        for name in list(self.timers.keys()):
            self.cancel_timer(name)

    def set_timer(self, name: str, delay_ms: int, fn, broadcast: bool = True) -> None:
        self.cancel_timer(name)

        async def runner():
            try:
                await asyncio.sleep(max(0, delay_ms) / 1000.0)
            except asyncio.CancelledError:
                return
            self.timers.pop(name, None)
            try:
                fn()
            except Exception:
                logger.exception("타이머 처리 오류 (timer=%s)", name)
            finally:
                if broadcast:
                    self.queue_broadcast()

        self.timers[name] = asyncio.create_task(runner())

    def set_interval(self, name: str, interval_ms: int, fn) -> None:
        self.cancel_timer(name)

        async def runner():
            try:
                while True:
                    await asyncio.sleep(interval_ms / 1000.0)
                    fn()
                    self.queue_broadcast()
            except asyncio.CancelledError:
                return

        self.timers[name] = asyncio.create_task(runner())

    def round_timer(self, r: dict, name: str, delay_ms: int, fn) -> None:
        token = r.get("_token")
        if token != getattr(self.round, "get", lambda *_: None)("_token"):
            return
        self.set_timer(name, delay_ms, fn)

    # ------------------------------------------------------------------ players
    def unique_name(self, base: str, exclude_cid: Optional[str] = None) -> str:
        base = clean_text(base, 12) or "참가자"
        existing = {p["name"].lower() for cid, p in self.players.items() if cid != exclude_cid}
        if base.lower() not in existing:
            return base
        n = 2
        while True:
            suffix = str(n)
            candidate = (base[: max(1, 12 - len(suffix))] + suffix).strip()
            if candidate.lower() not in existing:
                return candidate
            n += 1
            if n > 999:
                return f"참가자{uuid.uuid4().hex[:4]}"

    def choose_team(self, requested: Any) -> str:
        if requested in ("A", "B"):
            return requested
        counts = {"A": 0, "B": 0}
        for p in self.players.values():
            counts[p["team"]] = counts.get(p["team"], 0) + 1
        return "A" if counts["A"] <= counts["B"] else "B"

    async def on_join(self, client: Client, msg: dict) -> dict:
        if len(self.players) >= MAX_PLAYERS and len(self.seen_clients) >= MAX_PLAYERS:
            return {"ok": False, "message": "참여 인원이 가득 찼습니다."}
        raw_cid = msg.get("clientId")
        cid = raw_cid if isinstance(raw_cid, str) and 6 <= len(raw_cid) <= 80 else f"anon-{uuid.uuid4().hex[:12]}"
        cid = re.sub(r"[^a-zA-Z0-9_\-]", "", cid)[:64] or f"anon-{uuid.uuid4().hex[:12]}"
        base_name = clean_text(msg.get("nickname"), 12) or "참가자"
        requested_team = msg.get("team")
        now = now_ms()
        existing = self.players.get(cid)
        note = ""
        if existing:
            new_name = self.unique_name(base_name, exclude_cid=cid)
            if new_name != base_name:
                note = f"이미 같은 이름이 있어 '{new_name}'(으)로 입장했어요."
            existing["name"] = new_name
            existing["connected"] = True
            existing["socket"] = client
            if self.phase != "playing" and requested_team in ("A", "B"):
                existing["team"] = requested_team
            player = existing
        else:
            name = self.unique_name(base_name)
            if name != base_name:
                note = f"이미 같은 이름이 있어 '{name}'(으)로 입장했어요."
            player = {
                "client_id": cid, "name": name, "team": self.choose_team(requested_team),
                "connected": True, "joined_at": now, "socket": client,
                "draw_number": self.next_draw_number,
            }
            self.next_draw_number += 1
            self.players[cid] = player
            self.seen_clients.add(cid)

        old = self.player_sockets.get(cid)
        if old and old is not client:
            old.client_id = None
        self.player_sockets[cid] = client
        client.client_id = cid

        await self.add_player_to_round(cid)
        self.queue_broadcast()
        await self.send_private_state(cid)
        await self.emit_sfx("join")
        return {"ok": True, "player": self.public_player(player), "message": note}

    async def on_leave(self, client: Client) -> None:
        await self.detach(client)
        self.queue_broadcast()

    def on_switch_team(self, client: Client, msg: dict) -> dict:
        cid = client.client_id
        if not cid or cid not in self.players:
            return {"ok": False, "message": "먼저 입장해 주세요."}
        if self.phase == "playing" and self.round and self.round.get("key") in ("kart", "balloon"):
            return {"ok": False, "message": "팀 대결 진행 중에는 팀을 바꿀 수 없어요."}
        team = msg.get("team")
        if team not in ("A", "B"):
            return {"ok": False, "message": "팀을 선택해 주세요."}
        self.players[cid]["team"] = team
        self.queue_broadcast()
        return {"ok": True, "team": team}

    async def add_player_to_round(self, cid: str) -> None:
        r = self.round
        if not r or self.phase != "playing" or cid not in self.players:
            return
        key = r["key"]
        p = self.players[cid]
        now = now_ms()
        if key == "clicker":
            r["counts"].setdefault(cid, 0)
        elif key == "balloon":
            r["pumps"].setdefault(cid, 0)
        elif key == "reaction":
            pass
        elif key == "stroop":
            r["progress"].setdefault(cid, {"progress": 0, "wrong": 0, "finished": False, "finish_ms": None})
        elif key == "dog":
            r["levels"].setdefault(cid, 0.0)
            r["energy"].setdefault(cid, 0.0)
        elif key == "kart":
            if cid not in r["players"]:
                team_stats = self.kart_team_stats(r)
                start_prog = team_stats.get(p["team"], {}).get("avg", 0.0) if r["team_mode"] else 0.0
                r["players"][cid] = {
                    "lane": 1, "progress": round(start_prog, 2), "finished": False,
                    "finish_time": None, "booster_ready_at": 0, "boosts": 0, "hit": set(),
                }
        elif key == "snowball":
            r["throws"].setdefault(cid, 0)
            r["scores"].setdefault(cid, 0)
        elif key == "bowling":
            if cid not in r["players"]:
                r["players"][cid] = self.new_bowling_player()
            if cid not in r.get("active_ids", []):
                r.setdefault("active_ids", []).append(cid)
        elif key == "decibel":
            r["peaks"].setdefault(cid, 0.0)
            r["latest"].setdefault(cid, 30.0)
            r["fallback"].setdefault(cid, 30.0)
            if cid not in r.get("active_ids", []):
                r.setdefault("active_ids", []).append(cid)
        elif key == "shake":
            r["scores"].setdefault(cid, 0)
            r["shakes"].setdefault(cid, 0)
            r["good"].setdefault(cid, 0)
            r["bad"].setdefault(cid, 0)
            if cid not in r.get("active_ids", []):
                r.setdefault("active_ids", []).append(cid)
        return

    async def send_private_state(self, cid: str) -> None:
        r = self.round
        if not r or self.phase != "playing" or r["key"] != "stroop":
            return
        state = r["progress"].get(cid)
        client = self.player_sockets.get(cid)
        if state and client:
            if state["finished"]:
                await client.send({
                    "type": "private:challenge", "game": "stroop", "finished": True,
                    "progress": state["progress"], "total": r["total"],
                })
            else:
                await self.send_stroop_challenge(cid)

    async def send_stroop_challenge(self, cid: str) -> None:
        r = self.round
        if not r or r["key"] != "stroop" or self.phase != "playing":
            return
        st = r["progress"].get(cid)
        client = self.player_sockets.get(cid)
        if not st or not client or st["finished"]:
            return
        idx = st["progress"]
        if idx >= r["total"]:
            return
        item = r["seq"][idx]
        word = STROOP_COLORS[item["word"]]["label"]
        ink = STROOP_COLORS[item["color"]]
        order = item.get("order") or r.get("color_indices") or list(range(len(STROOP_COLORS)))
        colors = [STROOP_COLORS[i] for i in order]
        await client.send({
            "type": "private:challenge", "game": "stroop", "index": idx,
            "total": r["total"], "word": word, "colorId": ink["id"],
            "colorHex": ink["hex"], "colors": colors,
            "difficulty": r.get("stroop_difficulty", STROOP_DEFAULT_DIFFICULTY),
            "penaltyMs": r.get("penalty_ms", 1000),
        })

    # ------------------------------------------------------------------ chat / board / room settings
    async def on_chat(self, client: Client, msg: dict) -> dict:
        cid = client.client_id
        if not cid or cid not in self.players:
            return {"ok": False, "message": "먼저 입장해 주세요."}
        text = clean_text(msg.get("text"), 80)
        if not text:
            return {"ok": False, "message": "메시지를 입력해 주세요."}
        p = self.players[cid]
        out = {
            "type": "chat:message", "id": uuid.uuid4().hex[:8],
            "clientId": cid, "name": p["name"], "team": p["team"],
            "text": text, "emoji": bool(msg.get("emoji")), "at": now_ms(),
        }
        await self.broadcast_json(out)
        return {"ok": True}

    async def on_board(self, client: Client, msg: dict) -> dict:
        cid = client.client_id
        if not cid or cid not in self.players:
            return {"ok": False, "message": "먼저 입장해 주세요."}
        text = clean_text(msg.get("text"), 120)
        if not text:
            return {"ok": False, "message": "자유 보드에 올릴 메시지를 입력해 주세요."}
        p = self.players[cid]
        out = {
            "type": "board:new", "id": uuid.uuid4().hex[:8], "clientId": cid,
            "name": p["name"], "team": p["team"], "text": text, "at": now_ms(),
        }
        self.board_messages.append(out)
        self.board_messages = self.board_messages[-120:]
        await self.broadcast_json(out)
        self.queue_broadcast()
        return {"ok": True, "message": "자유 보드에 등록했어요!"}

    def require_host(self, client: Client) -> Optional[dict]:
        if client.role not in ("host", "remote"):
            return {"ok": False, "message": "호스트 또는 리모컨만 사용할 수 있습니다."}
        return None

    def on_stage_ui(self, client: Client, msg: dict) -> dict:
        err = self.require_host(client)
        if err:
            return err
        for key in ("stageOnly", "qrBig", "freeBoard", "danmakuOn", "soundOn", "bgmOn"):
            if key in msg:
                self.ui[key] = bool(msg[key])
        if msg.get("clearDanmaku"):
            self.ui["clearDanmakuSeq"] = int(self.ui.get("clearDanmakuSeq", 0)) + 1
        self.queue_broadcast()
        return {"ok": True, "ui": dict(self.ui)}

    def on_title(self, client: Client, msg: dict) -> dict:
        err = self.require_host(client)
        if err:
            return err
        title = clean_text(msg.get("title"), 48) or DEFAULT_TITLE
        self.title = title
        self.queue_broadcast()
        return {"ok": True, "title": title}

    def on_mode(self, client: Client, msg: dict) -> dict:
        err = self.require_host(client)
        if err:
            return err
        mode = msg.get("mode")
        if mode not in ("individual", "team"):
            return {"ok": False, "message": "모드를 확인해 주세요."}
        self.mode = mode
        self.queue_broadcast()
        return {"ok": True, "mode": mode}

    def on_config(self, client: Client, msg: dict) -> dict:
        err = self.require_host(client)
        if err:
            return err
        if "winnerCount" in msg:
            try:
                wc = int(msg["winnerCount"])
            except Exception:
                wc = self.config["winner_count"]
            if wc not in (1, 2, 3):
                wc = clamp(wc, 1, 3)
            self.config["winner_count"] = int(wc)
        if "excludeWinners" in msg:
            self.config["exclude_winners"] = bool(msg["excludeWinners"])
        self.queue_broadcast()
        return {"ok": True, "config": self.config}

    def on_select(self, client: Client, msg: dict) -> dict:
        err = self.require_host(client)
        if err:
            return err
        game = msg.get("game")
        self.clear_timers()
        if not game or game not in GAME_MAP:
            self.active_game = None
            self.phase = "idle"
            self.round = None
        else:
            self.active_game = game
            self.phase = "idle"
            self.round = {"key": game, "preview": True}
        self.queue_broadcast()
        return {"ok": True, "activeGame": self.active_game, "phase": self.phase}

    def on_reset_winners(self, client: Client) -> dict:
        err = self.require_host(client)
        if err:
            return err
        self.drawn.clear()
        self.winners_history.clear()
        self.ox_points.clear()
        self.ox_correct_counts.clear()
        self.ox_rounds_played = 0
        self.chosung_points.clear()
        self.chosung_correct_counts.clear()
        self.chosung_rounds_played = 0
        self.minority_points.clear()
        self.minority_correct_counts.clear()
        self.minority_rounds_played = 0
        self.queue_broadcast()
        return {"ok": True, "message": "당첨자 목록과 OX·초성·소수결 포인트를 모두 초기화했어요.",
                "oxPoints": self.ox_points_map(), "oxRanking": self.ox_ranking(), "oxRoundsPlayed": 0,
                "chosungPoints": self.chosung_points_map(), "chosungRanking": self.chosung_ranking(), "chosungRoundsPlayed": 0,
                "minorityPoints": self.minority_points_map(), "minorityRanking": self.minority_ranking(), "minorityRoundsPlayed": 0}

    def on_ox_reset_points(self, client: Client) -> dict:
        err = self.require_host(client)
        if err:
            return err
        self.ox_points.clear()
        self.ox_correct_counts.clear()
        self.ox_rounds_played = 0
        self.queue_broadcast()
        return {"ok": True, "message": "🔄 OX 포인트를 초기화했어요! 새 OX 세트를 시작할 수 있어요.",
                "oxPoints": self.ox_points_map(), "oxRanking": self.ox_ranking(), "oxRoundsPlayed": 0}

    def on_chosung_reset_points(self, client: Client) -> dict:
        err = self.require_host(client)
        if err:
            return err
        self.chosung_points.clear()
        self.chosung_correct_counts.clear()
        self.chosung_rounds_played = 0
        self.queue_broadcast()
        return {"ok": True, "message": "🔄 초성 포인트를 초기화했어요! 새 초성 세트를 시작할 수 있어요.",
                "chosungPoints": self.chosung_points_map(), "chosungRanking": self.chosung_ranking(), "chosungRoundsPlayed": 0}

    def on_minority_reset_points(self, client: Client) -> dict:
        err = self.require_host(client)
        if err:
            return err
        self.minority_points.clear()
        self.minority_correct_counts.clear()
        self.minority_rounds_played = 0
        self.queue_broadcast()
        return {"ok": True, "message": "🔄 소수결 포인트를 초기화했어요! 새 소수결 세트를 시작할 수 있어요.",
                "minorityPoints": self.minority_points_map(), "minorityRanking": self.minority_ranking(), "minorityRoundsPlayed": 0}

    def _set_auto_next_flag(self, game: str, enabled: bool) -> None:
        if game == "ox":
            self.ox_auto_next = enabled
        elif game == "chosung":
            self.chosung_auto_next = enabled
        elif game == "minority":
            self.minority_auto_next = enabled

    def _schedule_auto_next(self, game: str, r: dict, nxt: dict, idx: int) -> None:
        if game == "ox":
            self.set_timer("autonext", AUTO_NEXT_DELAY_MS, lambda rr=r, nn=nxt, ii=idx: self._ox_auto_advance(rr, nn, ii))
        elif game == "chosung":
            self.set_timer("autonext", AUTO_NEXT_DELAY_MS, lambda rr=r, nn=nxt, ii=idx: self._chosung_auto_advance(rr, nn, ii))
        else:
            self.set_timer("autonext", AUTO_NEXT_DELAY_MS, lambda rr=r, nn=nxt, ii=idx: self._minority_auto_advance(rr, nn, ii))

    GAME_LABELS = {"ox": "OX", "chosung": "초성", "minority": "소수결"}

    def on_set_auto_next(self, client: Client, msg: dict, game: str) -> dict:
        err = self.require_host(client)
        if err:
            return err
        if game not in self.GAME_LABELS:
            return {"ok": False, "message": "지원하지 않는 게임입니다."}
        enabled = bool(msg.get("enabled", msg.get("autoNext")))
        self._set_auto_next_flag(game, enabled)
        # 진행 중이던 라운드가 정답 공개 후 자동 넘김 대기 중이면 즉시 취소 / 다시 ON이면 재예약
        r = self.round
        if r and not r.get("preview") and r.get("key") == game and self.active_game == game:
            if not enabled:
                self.cancel_timer("autonext")
                if r.get("auto_next_at"):
                    r["auto_next_at"] = None
                r["auto_next"] = False
            else:
                r["auto_next"] = True
                deck = r.get("deck") or []
                cur_idx = int(r.get("deck_pos") or 1) - 1
                if (self.phase == "ended" and r.get("revealed") and r.get("has_next")
                        and not r.get("auto_next_at") and 0 <= cur_idx + 1 < len(deck)):
                    r["auto_next_at"] = now_ms() + AUTO_NEXT_DELAY_MS
                    self._schedule_auto_next(game, r, deck[cur_idx + 1], cur_idx + 1)
        self.queue_broadcast()
        name = self.GAME_LABELS[game]
        return {"ok": True, "autoNext": enabled,
                "oxAutoNext": bool(self.ox_auto_next), "chosungAutoNext": bool(self.chosung_auto_next),
                "minorityAutoNext": bool(self.minority_auto_next),
                "message": (f"⏭️ {name} 자동 다음 문제 ON" if enabled else f"⏹ {name} 자동 다음 문제 OFF")}

    def on_next_question(self, client: Client, msg: dict, game: str) -> dict:
        """⏭ 다음 문제 (수동 모드 / 강제 넘김 안전 버튼).

        - ended: 대기 중인 자동 넘김 타이머를 취소하고 즉시 다음 문제를 시작합니다.
        - playing: 멈춘 타이머/자동 넘김을 기다리지 않고, 현재 문제를 먼저 공개·채점한 뒤
          곧바로 다음 문제를 시작합니다 (skip_countdown=True).
        - 마지막 문제면 세트 완료(setComplete) 상태로 마무리합니다.
        """
        err = self.require_host(client)
        if err:
            return err
        r = self.round
        name = self.GAME_LABELS.get(game, game)
        if not r or r.get("preview") or r.get("key") != game or self.active_game != game:
            return {"ok": False, "message": f"진행 중인 {name} 퀴즈가 없어요."}
        if self.phase == "countdown":
            return {"ok": False, "message": "카운트다운 중에는 다음 문제로 넘길 수 없어요."}
        if self.phase not in ("playing", "ended"):
            return {"ok": False, "message": f"진행 중인 {name} 퀴즈가 없어요."}
        forced = False
        if self.phase == "playing":
            # 진행 중에 눌러도 멈추지 않도록: 현재 문제를 먼저 공개·채점합니다.
            if game == "ox":
                self.reveal_ox(r)
            elif game == "chosung":
                self.finish_chosung(r)
            else:
                self.finish_minority(r)
            forced = True
            if self.round is not r or self.phase != "ended":
                return {"ok": False, "message": f"{name} 문제를 마무리하지 못해 다음 문제로 넘기지 못했어요."}
        # 대기 중인 자동 넘김 타이머가 있으면 취소하고 즉시(next_pos = current_pos + 1) 넘깁니다.
        self.cancel_timer("autonext")
        r["auto_next_at"] = None
        deck = r.get("deck") or []
        if not deck:
            self.queue_broadcast()
            return {"ok": False, "setComplete": False,
                    "message": f"이 {name} 문제는 단일 문제라 다음 문제가 없어요. 카테고리를 골라 새 세트를 시작하세요."}
        total = int(r.get("deck_total") or len(deck))
        cur_idx = int(r.get("deck_pos") or 1) - 1
        nxt_idx = cur_idx + 1
        if nxt_idx >= len(deck):
            # 마지막 문제 다음: 세트 완료 상태만 확정
            r["has_next"] = False
            r["set_complete"] = True
            self.queue_broadcast()
            return {"ok": False, "setComplete": True, "revealedLast": forced,
                    "message": f"🏁 {total}문제 세트 완료! 새 세트는 🔄 새 세트 시작으로 다시 시작하세요."}
        nxt = deck[nxt_idx]
        if game == "ox":
            cfg = {
                "question": nxt.get("q", ""), "answer": nxt.get("answer", "O"),
                "explain": nxt.get("explain", ""), "level": nxt.get("level", ""),
                "category": r.get("category", ""),
                "deckPos": nxt_idx + 1, "deckTotal": total,
                "duration": r.get("duration", 10),
                "deck": deck,
            }
        elif game == "chosung":
            ans = nxt.get("answer", "")
            cfg = {
                "answer": ans, "chosung": nxt.get("chosung", "") or to_chosung(ans),
                "hint": nxt.get("hint", ""), "level": nxt.get("level", ""),
                "category": r.get("category", ""),
                "deckPos": nxt_idx + 1, "deckTotal": total,
                "duration": r.get("duration", 15),
                "deck": deck,
            }
        else:
            cfg = {
                "question": nxt.get("q", ""), "a": nxt.get("a", "A"), "b": nxt.get("b", "B"),
                "category": r.get("category", ""),
                "deckPos": nxt_idx + 1, "deckTotal": total,
                "duration": r.get("duration", MINORITY_DEFAULT_DURATION),
                "deck": deck,
            }
        # 2번째 문제부터는 3초 카운트다운 없이 바로 시작 (자동 다음 문제와 동일)
        res = self.start_game(game, cfg, skip_countdown=True)
        if not res.get("ok"):
            self.queue_broadcast()
            return res
        return {"ok": True, "deckPos": nxt_idx + 1, "deckTotal": total, "forced": forced,
                "message": f"▶ 다음 문제 ({nxt_idx + 1}/{total}) 시작!"}

    # ------------------------------------------------------------------ demo mode (virtual participants)
    async def on_demo(self, client: Client, msg: dict) -> dict:
        err = self.require_host(client)
        if err:
            return err
        enabled = bool(msg.get("enabled"))
        if enabled == self.demo_enabled:
            return {"ok": True, "demoEnabled": self.demo_enabled, "message": "이미 그 상태입니다."}
        now = now_ms()
        if enabled:
            # If a round was mid-flight, reset it to preview so demo players join cleanly at the next start.
            if self.active_game and self.phase in ("countdown", "playing"):
                self.clear_timers()
                self.phase = "idle"
                self.round = {"key": self.active_game, "preview": True}
            for i, raw_name in enumerate(DEMO_NAMES):
                cid = f"demo-{i + 1}"
                if cid in self.players:
                    continue
                name = self.unique_name(raw_name)
                self.players[cid] = {
                    "client_id": cid, "name": name, "team": self.choose_team(None),
                    "connected": True, "joined_at": now + i,
                    "socket": None, "draw_number": self.next_draw_number, "demo": True,
                }
                self.next_draw_number += 1
                self.seen_clients.add(cid)
            self.demo_enabled = True
            self.demo_last_chat = 0
            if not self.demo_task or self.demo_task.done():
                self.demo_task = asyncio.create_task(self.demo_loop())
            self.queue_broadcast()
            asyncio.create_task(self.emit_sfx("join"))
            return {"ok": True, "demoEnabled": True, "message": "🤖 시연 참가자 6명이 입장했어요! 이제 인원 걱정 없이 모든 게임을 시연할 수 있어요."}

        # Disable: remove virtual players cleanly and reset any running demo round.
        demo_ids = [cid for cid, p in self.players.items() if p.get("demo")]
        for cid in demo_ids:
            self.players.pop(cid, None)
            self.seen_clients.discard(cid)
            self.drawn.discard(cid)
            self.player_sockets.pop(cid, None)
            self.ox_points.pop(cid, None)
            self.ox_correct_counts.pop(cid, None)
            self.chosung_points.pop(cid, None)
            self.chosung_correct_counts.pop(cid, None)
            self.minority_points.pop(cid, None)
            self.minority_correct_counts.pop(cid, None)
        if demo_ids:
            self.winners_history = [w for w in self.winners_history if w.get("clientId") not in demo_ids]
            self.board_messages = [m for m in self.board_messages if m.get("clientId") not in demo_ids]
        self.demo_enabled = False
        if self.demo_task:
            self.demo_task.cancel()
            self.demo_task = None
        if self.active_game and self.phase in ("countdown", "playing", "ended") and self.round:
            self.clear_timers()
            self.phase = "idle"
            self.round = {"key": self.active_game, "preview": True}
        self.queue_broadcast()
        return {"ok": True, "demoEnabled": False, "message": "🤖 시연 참가자를 모두 제거했어요. 이제 실제 관객과 진행하세요!"}

    async def demo_loop(self) -> None:
        try:
            while self.demo_enabled:
                await asyncio.sleep(0.14)
                if not self.demo_enabled:
                    break
                try:
                    await self.demo_step()
                except Exception:
                    logger.exception("시연 참가자 처리 오류")
        except asyncio.CancelledError:
            pass

    async def demo_step(self) -> None:
        now = now_ms()
        demo_ids = [cid for cid, p in self.players.items() if p.get("demo") and p.get("connected")]
        if not demo_ids:
            return
        # Occasional danmaku so the MC can demonstrate audience cheers too
        if now - self.demo_last_chat > 2200:
            self.demo_last_chat = now
            if random.random() < 0.82:
                cid = random.choice(demo_ids)
                p = self.players[cid]
                phrase = random.choice(DEMO_CHATS)
                await self.broadcast_json({
                    "type": "chat:message", "id": uuid.uuid4().hex[:8],
                    "clientId": cid, "name": p["name"], "team": p["team"],
                    "text": phrase, "emoji": len(phrase) <= 3, "at": now,
                })
        r = self.round
        if not r or self.phase != "playing":
            return
        key = r.get("key")
        plan = r.setdefault("demo_plan", {}) if key not in ("lucky", "race") else r.get("demo_plan", {})
        changed = False

        if key == "clicker":
            # 🤖 시연 참가자도 난이도에 맞춰 속도를 조절한다 (상한 없음).
            bot_diff = r.get("clicker_difficulty", CLICKER_DEFAULT_DIFFICULTY)
            bot_hi = 3 if bot_diff == "하" else (2 if bot_diff == "중" else 1)
            for cid in demo_ids:
                if cid in r["counts"]:
                    r["counts"][cid] = r["counts"].get(cid, 0) + rand_int(0, bot_hi)
            changed = True

        elif key == "ox":
            for cid in demo_ids:
                if cid in r["answers"]:
                    continue
                if cid not in plan:
                    plan[cid] = {
                        "ox_at": r["started_at"] + rand_int(500, 3600),
                        "ox_correct": (cid == demo_ids[0]) or (random.random() < 0.68),
                    }
                if now >= plan[cid]["ox_at"]:
                    correct_choice = r["answer"]
                    wrong_choice = "X" if correct_choice == "O" else "O"
                    choice = correct_choice if plan[cid].get("ox_correct") else wrong_choice
                    r["answers"][cid] = {"choice": choice, "at": now}
                    changed = True

        elif key == "chosung":
            wc_new = TOP_RESULTS_N
            for i, cid in enumerate(demo_ids):
                if cid in r["submissions"]:
                    continue
                if cid not in plan:
                    plan[cid] = {
                        "ch_at": r["started_at"] + 700 + i * 560 + rand_int(0, 300),
                        "ch_correct": i < wc_new,
                    }
                if now >= plan[cid]["ch_at"]:
                    correct = bool(plan[cid]["ch_correct"])
                    text = r["answer"] if correct else random.choice(["모르겠어요", "아닌데요?"])
                    r["submissions"][cid] = {"text": text, "correct": correct, "at": now}
                    if correct:
                        r["correct_order"].append(cid)
                    changed = True
            self._maybe_schedule_chosung_reveal(r)

        elif key == "balloon":
            for cid in demo_ids:
                if cid not in r["pumps"]:
                    r["pumps"][cid] = 0
                if random.random() < 0.095:
                    p = self.players[cid]
                    r["pumps"][cid] += 1
                    if r["team_mode"]:
                        team = p["team"]
                        r["pressure"][team] = clamp(r["pressure"].get(team, 0.0) + 2.2, 0.0, 100.0)
                        if r["pressure"][team] >= 100.0 and not r["popped"]:
                            r["popped"] = True
                            r["popped_by"] = cid
                            r["popped_by_name"] = p["name"]
                            r["popped_team"] = team
                            self.finish_balloon(r, "pop")
                            break
                    else:
                        r["pressure"]["ALL"] = clamp(r["pressure"].get("ALL", 0.0) + 2.2, 0.0, 100.0)
                        if r["pressure"]["ALL"] >= 100.0 and not r["popped"]:
                            r["popped"] = True
                            r["popped_by"] = cid
                            r["popped_by_name"] = p["name"]
                            self.finish_balloon(r, "pop")
                            break
                    changed = True

        elif key == "reaction":
            for i, cid in enumerate(demo_ids):
                if cid in r["stops"]:
                    continue
                if cid not in plan:
                    offset = 10000 + rand_int(-850, 850) + (i - 2) * 55
                    plan[cid] = {"stop_at": r["started_at"] + offset}
                if now >= plan[cid]["stop_at"]:
                    elapsed = now - r["started_at"]
                    diff = abs(elapsed - r["target_ms"])
                    r["stops"][cid] = {"elapsed": elapsed, "diff": diff, "at": now}
                    changed = True
                    if all(a in r["stops"] for a in r.get("active_ids", [])):
                        self.set_timer("main", 900, lambda rr=r: self.finish_reaction(rr))

        elif key == "stroop":
            sd = r.get("stroop_difficulty", STROOP_DEFAULT_DIFFICULTY)
            if sd == "하":
                lo_ms, hi_ms, wrong_p = 420, 820, 0.04
            elif sd == "상":
                lo_ms, hi_ms, wrong_p = 560, 1120, 0.26
            else:
                lo_ms, hi_ms, wrong_p = 360, 760, 0.12
            for cid in demo_ids:
                st = r["progress"].get(cid)
                if not st or st["finished"]:
                    continue
                if cid not in plan:
                    plan[cid] = {"stroop_next": now + rand_int(lo_ms, hi_ms)}
                if now >= plan[cid]["stroop_next"]:
                    plan[cid]["stroop_next"] = now + rand_int(lo_ms, hi_ms)
                    if random.random() < wrong_p:
                        st["wrong"] += 1
                    else:
                        st["progress"] += 1
                    if st["progress"] >= r["total"]:
                        st["finished"] = True
                        st["finish_ms"] = (now - r["started_at"]) + st["wrong"] * int(r.get("penalty_ms", 1000))
                        r["finish_order"].append(cid)
                        active = [a for a in r.get("active_ids", []) if a in r["progress"]]
                        if active and all(r["progress"][a]["finished"] for a in active):
                            self.set_timer("main", 850, lambda rr=r: self.finish_stroop(rr))
                    changed = True

        elif key == "dog":
            for i, cid in enumerate(demo_ids):
                if cid not in plan:
                    plan[cid] = {"dog_target": 52 + ((i * 13 + 7) % 46)}
                target = plan[cid]["dog_target"]
                cur = r["levels"].get(cid, 0.0)
                if now - r["started_at"] < 10800 and random.random() < 0.48:
                    r["levels"][cid] = min(float(target), cur + rand_int(2, 7))
                    changed = True

        elif key == "kart":
            for cid in demo_ids:
                ps = r["players"].get(cid)
                if not ps or ps["finished"]:
                    continue
                if cid not in plan:
                    plan[cid] = {"kart_next": now + rand_int(300, 800)}
                if now >= plan[cid]["kart_next"]:
                    plan[cid]["kart_next"] = now + rand_int(650, 1500)
                    if random.random() < 0.55:
                        ps["lane"] = int(clamp(ps["lane"] + random.choice([-1, 1]), 0, 2))
                        changed = True
                if now >= ps["booster_ready_at"] and random.random() < 0.045:
                    ps["booster_ready_at"] = now + 3500
                    ps["boosts"] += 1
                    self.kart_advance(r, ps, 6.0, now)
                    changed = True

        elif key == "snowball":
            for i, cid in enumerate(demo_ids):
                if r["throws"].get(cid, 0) >= r["max_throws"]:
                    continue
                if cid not in plan:
                    plan[cid] = {"snow_next": now + rand_int(500, 1600)}
                if now >= plan[cid]["snow_next"]:
                    plan[cid]["snow_next"] = now + rand_int(1500, 2700)
                    target = self.snow_target(r, now)
                    err = random.uniform(-15.0, 15.0)
                    if i == 0 and r["throws"].get(cid, 0) == 0:
                        err = random.uniform(-2.5, 2.5)
                    power = clamp(target + err, 0.0, 100.0)
                    diff = abs(power - target)
                    pts = 40 if diff <= 4.0 else (20 if diff <= 12.0 else 0)
                    r["throws"][cid] = r["throws"].get(cid, 0) + 1
                    r["scores"][cid] = r["scores"].get(cid, 0) + pts
                    p = self.players[cid]
                    r["shots"].append({
                        "clientId": cid, "name": p["name"], "team": p["team"],
                        "power": round(power, 1), "target": round(target, 1),
                        "points": pts, "golden": diff <= 4.0, "at": now,
                    })
                    r["shots"] = r["shots"][-60:]
                    active = [a for a in r.get("active_ids", []) if a in self.players]
                    if active and all(r["throws"].get(a, 0) >= r["max_throws"] for a in active):
                        self.set_timer("main", 700, lambda rr=r: self.finish_snowball(rr))
                    changed = True

        elif key == "bowling":
            for cid in demo_ids:
                ps = r["players"].get(cid)
                if not ps or ps["done"]:
                    continue
                if cid not in plan:
                    plan[cid] = {"bowl_next": now + rand_int(700, 1600)}
                if now >= plan[cid]["bowl_next"]:
                    plan[cid]["bowl_next"] = now + rand_int(900, 1700)
                    self.apply_bowling_roll(r, cid, random.uniform(-0.42, 0.42), random.uniform(0.62, 1.0), now)
                    changed = True
                    active = [a for a in r.get("active_ids", []) if a in self.players and self.players[a]["connected"]]
                    if active and all(r["players"].get(a, {}).get("done") for a in active):
                        self.set_timer("main", 750, lambda rr=r: self.finish_bowling(rr))

        elif key == "decibel":
            targets = plan.setdefault("decibel_targets", [126.8, 118.4, 109.2, 104.6, 100.1, 95.7])
            elapsed = max(0.0, (now - r["started_at"]) / 1000.0)
            ramp = min(1.0, elapsed / 5.2)
            for i, cid in enumerate(demo_ids):
                base = targets[i % len(targets)]
                val = 44.0 + (base - 44.0) * ramp + math.sin(now / 320.0 + i * 1.4) * 2.8
                val = max(30.0, val)
                r["latest"][cid] = round(val, 1)
                if val > r["peaks"].get(cid, 0.0):
                    r["peaks"][cid] = round(val, 1)
                changed = True

        elif key == "minority":
            # 🤖 시연 참가자: 일정 시간 뒤 A/B 선택 (일부는 같은 선택을 반복해 소수파가 생기도록)
            for i, cid in enumerate(demo_ids):
                if cid in r["choices"]:
                    continue
                if cid not in plan:
                    plan[cid] = {
                        "mn_at": r["started_at"] + 450 + i * 320 + rand_int(0, 420),
                        "mn_choice": "B" if i in (0, 3) else "A",
                    }
                if now >= plan[cid]["mn_at"] and now < r["ends_at"]:
                    r["choices"][cid] = {"choice": plan[cid]["mn_choice"], "at": now}
                    changed = True

        elif key == "shake":
            # 🤖 시연 참가자가 타이밍 큐에 맞춰 폰을 흔드는 것처럼 점수를 쌓는다
            diff = r.get("shake_difficulty", SHAKE_DEFAULT_DIFFICULTY)
            cue = self.shake_cue_at(r, now)
            kind = cue["k"] if cue else ("free" if diff == "하" else "hold")
            for i, cid in enumerate(demo_ids):
                if cid not in r["scores"]:
                    continue
                if cid not in plan:
                    plan[cid] = {"sh_nxt": now + rand_int(120, 300)}
                if now < plan[cid]["sh_nxt"]:
                    continue
                if diff == "하":
                    plan[cid]["sh_nxt"] = now + rand_int(170, 330)
                    r["scores"][cid] = r["scores"].get(cid, 0) + 1
                    r["shakes"][cid] = r["shakes"].get(cid, 0) + 1
                    r["good"][cid] = r["good"].get(cid, 0) + 1
                    changed = True
                elif kind == "go":
                    plan[cid]["sh_nxt"] = now + rand_int(160, 340)
                    r["scores"][cid] = r["scores"].get(cid, 0) + 1
                    r["shakes"][cid] = r["shakes"].get(cid, 0) + 1
                    r["good"][cid] = r["good"].get(cid, 0) + 1
                    changed = True
                elif kind == "fever":
                    plan[cid]["sh_nxt"] = now + rand_int(140, 300)
                    r["scores"][cid] = r["scores"].get(cid, 0) + 2
                    r["shakes"][cid] = r["shakes"].get(cid, 0) + 1
                    r["good"][cid] = r["good"].get(cid, 0) + 1
                    changed = True
                elif kind == "freeze":
                    # 가끔 멈추지 못하고 흔들어 −2 (0 밑으로는 내려가지 않음)
                    plan[cid]["sh_nxt"] = now + rand_int(180, 360)
                    if (now - r["started_at"]) > 500 and i % 2 == 0 and random.random() < 0.045:
                        cur = r["scores"].get(cid, 0)
                        if cur > 0:
                            r["scores"][cid] = max(0, cur - 2)
                        r["shakes"][cid] = r["shakes"].get(cid, 0) + 1
                        r["bad"][cid] = r["bad"].get(cid, 0) + 1
                        changed = True
                else:
                    plan[cid]["sh_nxt"] = now + rand_int(160, 320)

        if changed:
            self.queue_broadcast()

    # ------------------------------------------------------------------ game helpers
    def eligible_connected(self) -> list[dict]:
        out = []
        for p in self.players.values():
            if not p["connected"]:
                continue
            if self.config["exclude_winners"] and p["client_id"] in self.drawn:
                continue
            out.append(p)
        return out

    def clear_round_and_phase_playing(self, key: str, r: dict, now: int, skip_countdown: bool = False) -> None:
        # `now` is the scheduled round start time (3 seconds from the host's click),
        # or the current time when `skip_countdown` is True (auto-advanced next question).
        # 새 라운드가 검증을 통과한 뒤에만 기존 타이머를 정리합니다 (잘못된 설정으로 재시작을
        # 시도해도 진행 중인 라운드의 타이머가 지워져 멈추는 일이 없도록).
        self.clear_timers()
        self.active_game = key
        self.round = r
        r["_token"] = uuid.uuid4().hex
        r["started_at"] = now
        if skip_countdown:
            # ⏭️ 자동 다음 문제(2번째 문제부터)는 3초 카운트다운 없이 바로 playing 으로 진입
            r["countdown_started_at"] = None
            r["countdown_ends_at"] = None
            self.phase = "playing"
            self.enter_playing(r)
            return
        self.phase = "countdown"
        r["countdown_started_at"] = now - COUNTDOWN_MS
        r["countdown_ends_at"] = now
        self.set_timer("launch", COUNTDOWN_MS, lambda: self.launch_round(r), broadcast=False)

    def enter_playing(self, r: dict) -> None:
        r["playing_started_at"] = now_ms()
        key = r["key"]
        if key == "stroop":
            for cid in r.get("active_ids", []):
                asyncio.create_task(self.send_stroop_challenge(cid))
        elif key == "race":
            self.set_interval("tick", 100, lambda: None)
        elif key == "kart":
            r["last_tick"] = now_ms()
            self.set_interval("tick", 160, lambda: self.kart_tick(r))
        self.queue_broadcast()
        asyncio.create_task(self.emit_sfx("start"))

    def launch_round(self, r: dict) -> None:
        if self.round is not r or self.phase != "countdown":
            return
        self.phase = "playing"
        self.enter_playing(r)

    def begin_finish(self, r: dict, summary: str = "") -> bool:
        if self.round is not r or self.phase != "playing":
            return False
        self.phase = "ended"
        r["ended_at"] = now_ms()
        if summary:
            r["summary"] = summary
        self.clear_timers()
        self.queue_broadcast()
        return True

    def award(self, r: dict, entries: list[dict], track_drawn: bool = True) -> list[dict]:
        now = now_ms()
        awarded = []
        for e in entries:
            cid = e.get("client_id")
            p = self.players.get(cid)
            if not p:
                continue
            rec = {
                "clientId": cid, "name": p["name"], "team": p["team"],
            }
            for k, v in e.items():
                if k not in ("client_id", "points", "total_points"):
                    rec[k] = v
            awarded.append(rec)
            if track_drawn:
                self.drawn.add(cid)
                self.winners_history.append({
                    "clientId": cid, "name": p["name"], "team": p["team"],
                    "game": r["key"], "at": now,
                })
                self.winners_history = self.winners_history[-300:]
        r["winners"] = awarded
        return awarded

    def ranked_players(self, values: dict[str, float], desc: bool = True) -> list[str]:
        def key(cid: str):
            p = self.players.get(cid)
            jt = p["joined_at"] if p else 10**18
            return ((-values.get(cid, 0) if desc else values.get(cid, 0)), jt, cid)
        return sorted([cid for cid in values if cid in self.players], key=key)

    @staticmethod
    def _clean_ox_deck(raw: Any) -> list[dict]:
        out: list[dict] = []
        if isinstance(raw, list):
            for item in raw[:30]:
                if not isinstance(item, dict):
                    continue
                dq = clean_text(item.get("q"), 200)
                da = str(item.get("answer", "")).upper()
                if not dq or da not in ("O", "X"):
                    continue
                dlv = clean_text(item.get("level"), 8)
                out.append({
                    "q": dq, "answer": da,
                    "explain": clean_text(item.get("explain"), 160),
                    "level": dlv if dlv in ("하", "중", "상") else "",
                })
        return out

    @staticmethod
    def _clean_chosung_deck(raw: Any) -> list[dict]:
        out: list[dict] = []
        if isinstance(raw, list):
            for item in raw[:30]:
                if not isinstance(item, dict):
                    continue
                ans = clean_text(item.get("answer"), 40)
                if not ans:
                    continue
                cs = clean_text(item.get("chosung"), 30) or to_chosung(ans)
                dlv = clean_text(item.get("level"), 8)
                out.append({
                    "answer": ans, "chosung": cs,
                    "hint": clean_text(item.get("hint"), 90),
                    "level": dlv if dlv in ("하", "중", "상") else "",
                })
        return out

    @staticmethod
    def _clean_minority_deck(raw: Any) -> list[dict]:
        """🤔 소수결 눈치게임 덱 — [{q, a, b}] 최대 30문제."""
        out: list[dict] = []
        if isinstance(raw, list):
            for item in raw[:30]:
                if not isinstance(item, dict):
                    continue
                q = clean_text(item.get("q"), 200)
                if not q:
                    continue
                aa = clean_text(item.get("a"), 40) or "A 선택"
                bb = clean_text(item.get("b"), 40) or "B 선택"
                out.append({"q": q, "a": aa, "b": bb})
        return out

    @staticmethod
    def shake_pattern(difficulty: str) -> list[dict]:
        return [{"k": k, "ms": int(ms)} for k, ms in SHAKE_PATTERNS.get(difficulty, SHAKE_PATTERNS[SHAKE_DEFAULT_DIFFICULTY])]

    @staticmethod
    def shake_cue_at(r: dict, t: int) -> Optional[dict]:
        """서버 시각 t 기준 현재 흔들기 큐(go/hold/fever/freeze) — started_at 기준 결정적 스케줄."""
        pattern = r.get("pattern") or []
        if not pattern:
            return None
        start = r.get("started_at") or 0
        ends = r.get("ends_at") or 0
        if t < start or t >= ends:
            return None
        total = int(r.get("pattern_total_ms") or sum(p["ms"] for p in pattern))
        if total <= 0:
            return None
        elapsed = t - start
        cycle_start = start + (elapsed // total) * total
        off = elapsed % total
        acc = 0
        for p in pattern:
            ms = int(p["ms"])
            if off < acc + ms:
                return {"k": p["k"], "s": cycle_start + acc, "e": cycle_start + acc + ms}
            acc += ms
        return None

    # ------------------------------------------------------------------ game start
    async def on_start(self, client: Client, msg: dict) -> dict:
        err = self.require_host(client)
        if err:
            return err
        game = msg.get("game")
        cfg = msg.get("config") or {}
        if game not in GAME_MAP:
            return {"ok": False, "message": "게임을 먼저 선택해 주세요."}
        if not self.connected_ids():
            return {"ok": False, "message": "먼저 관객이 QR로 입장해야 시작할 수 있어요."}
        return self.start_game(game, cfg if isinstance(cfg, dict) else {})

    def start_game(self, game: str, cfg: dict, skip_countdown: bool = False) -> dict:
        # Every round starts with a synchronized 3-2-1 countdown, except auto-advanced
        # follow-up questions (skip_countdown=True), which go straight into `playing`.
        # All round times (started_at/ends_at) are based on `now`, the moment the round goes live.
        # NOTE: 기존 타이머 정리는 설정 검증을 통과한 뒤 clear_round_and_phase_playing 안에서 수행합니다.
        click_now = now_ms()
        delay_ms = 0 if skip_countdown else COUNTDOWN_MS
        now = click_now + delay_ms
        self.active_game = game
        active_ids = self.connected_ids()
        wc = self.config["winner_count"]

        if game == "clicker":
            try:
                duration = int(cfg.get("duration", 10))
            except Exception:
                duration = 10
            duration = int(clamp(duration, 5, 180))
            difficulty = normalize_clicker_difficulty(cfg.get("clickerDifficulty", cfg.get("difficulty")))
            r = {
                "key": "clicker", "duration": duration,
                "clicker_difficulty": difficulty, "started_at": now,
                "ends_at": now + duration * 1000, "counts": {cid: 0 for cid in active_ids},
                "active_ids": active_ids, "winners": [],
            }
            self.clear_round_and_phase_playing(game, r, now, skip_countdown=skip_countdown)
            self.set_timer("main", delay_ms + duration * 1000 + 30, lambda: self.finish_clicker(r))
            self.queue_broadcast()
            asyncio.create_task(self.emit_sfx("start"))
            return {"ok": True}

        if game == "ox":
            question = clean_text(cfg.get("question"), 200)
            answer = str(cfg.get("answer", "")).upper()
            if not question:
                return {"ok": False, "message": "OX 퀴즈 문제를 입력해 주세요."}
            if answer not in ("O", "X"):
                return {"ok": False, "message": "정답(O 또는 X)을 선택해 주세요."}
            explain = clean_text(cfg.get("explain"), 160)
            category = clean_text(cfg.get("category"), 40)
            level = clean_text(cfg.get("level"), 8)
            if level not in ("하", "중", "상"):
                level = ""
            try:
                duration = int(cfg.get("duration", 10))
            except Exception:
                duration = 10
            duration = int(clamp(duration, 3, 120))
            try:
                deck_pos = int(cfg.get("deckPos") or 0)
            except Exception:
                deck_pos = 0
            try:
                deck_total = int(cfg.get("deckTotal") or 0)
            except Exception:
                deck_total = 0
            clean_deck = self._clean_ox_deck(cfg.get("deck"))
            if clean_deck and deck_total <= 0:
                deck_total = len(clean_deck)
            if clean_deck and not (1 <= deck_pos <= len(clean_deck)):
                match_idx = next((i for i, it in enumerate(clean_deck) if it["q"] == question and it["answer"] == answer), -1)
                deck_pos = (match_idx + 1) if match_idx >= 0 else 1
            r = {
                "key": "ox", "question": question, "answer": answer,
                "explain": explain, "category": category, "level": level,
                "deck_pos": deck_pos, "deck_total": deck_total,
                "deck": clean_deck, "duration": duration,
                "auto_next": bool(self.ox_auto_next) if len(clean_deck) > 1 else False,
                "auto_next_at": None, "set_complete": False,
                "has_next": bool(clean_deck and 1 <= deck_pos < len(clean_deck)),
                "started_at": now, "ends_at": now + duration * 1000,
                "revealed": False, "answers": {}, "active_ids": active_ids, "winners": [],
            }
            self.clear_round_and_phase_playing(game, r, now, skip_countdown=skip_countdown)
            self.set_timer("main", delay_ms + duration * 1000 + 30, lambda: self.reveal_ox(r))
            self.queue_broadcast()
            asyncio.create_task(self.emit_sfx("start"))
            return {"ok": True}

        if game == "chosung":
            answer = clean_text(cfg.get("answer"), 40)
            hint = clean_text(cfg.get("hint"), 90)
            chosung = clean_text(cfg.get("chosung"), 30) or to_chosung(answer)
            if not answer:
                return {"ok": False, "message": "퀴즈 정답을 입력해 주세요."}
            if not chosung:
                return {"ok": False, "message": "초성을 입력하거나 한글 정답을 입력해 주세요."}
            category = clean_text(cfg.get("category"), 40)
            level = clean_text(cfg.get("level"), 8)
            if level not in ("하", "중", "상"):
                level = ""
            try:
                duration = int(cfg.get("duration", 15))
            except Exception:
                duration = 15
            duration = int(clamp(duration, 3, 120))
            try:
                deck_pos = int(cfg.get("deckPos") or 0)
            except Exception:
                deck_pos = 0
            try:
                deck_total = int(cfg.get("deckTotal") or 0)
            except Exception:
                deck_total = 0
            clean_deck = self._clean_chosung_deck(cfg.get("deck"))
            if clean_deck and deck_total <= 0:
                deck_total = len(clean_deck)
            if clean_deck and not (1 <= deck_pos <= len(clean_deck)):
                match_idx = next((i for i, it in enumerate(clean_deck) if it["answer"] == answer), -1)
                deck_pos = (match_idx + 1) if match_idx >= 0 else 1
            r = {
                "key": "chosung", "answer": answer, "hint": hint, "chosung": chosung,
                "category": category, "level": level,
                "deck_pos": deck_pos, "deck_total": deck_total,
                "deck": clean_deck, "duration": duration,
                "auto_next": bool(self.chosung_auto_next) if len(clean_deck) > 1 else False,
                "auto_next_at": None, "set_complete": False,
                "has_next": bool(clean_deck and 1 <= deck_pos < len(clean_deck)), "points_awarded": {},
                "started_at": now, "ends_at": now + duration * 1000,
                "revealed": False, "correct_order": [], "submissions": {},
                "active_ids": active_ids, "winners": [],
            }
            self.clear_round_and_phase_playing(game, r, now, skip_countdown=skip_countdown)
            self.set_timer("main", delay_ms + duration * 1000 + 30, lambda: self.finish_chosung(r))
            self.queue_broadcast()
            asyncio.create_task(self.emit_sfx("start"))
            return {"ok": True}

        if game == "lucky":
            cands = self.eligible_connected()
            if not cands:
                msg = "추첨 가능한 참여자가 없어요. '이미 뽑힌 사람 제외'를 끄거나 당첨자 목록을 초기화해 주세요." if self.config["exclude_winners"] else "접속 중인 참여자가 없어요."
                return {"ok": False, "message": msg}
            candidate_snaps = [self.public_player(p) for p in cands]
            chosen = shuffle(candidate_snaps)[: min(wc, len(cands))]
            first_draw_ms = 2500
            draw_interval = 1900
            reveal_times = [first_draw_ms + i * draw_interval for i in range(len(chosen))]
            duration = first_draw_ms + max(0, len(chosen) - 1) * draw_interval + 1200
            r = {
                "key": "lucky", "candidates": candidate_snaps,
                "chosen": [c["id"] for c in chosen],
                "chosen_records": [dict(c) for c in chosen],
                "first_draw_ms": first_draw_ms, "draw_interval": draw_interval,
                "reveal_times": reveal_times, "duration": duration,
                "started_at": now, "ends_at": now + duration, "winners": [],
            }
            self.clear_round_and_phase_playing(game, r, now, skip_countdown=skip_countdown)
            # Broadcast when each winning ball is revealed, then finish after a short celebration tail.
            for i, rel in enumerate(reveal_times):
                self.set_timer(f"reveal{i}", delay_ms + rel, lambda: None)
            self.set_timer("main", delay_ms + duration + 30, lambda: self.finish_lucky(r))
            self.queue_broadcast()
            asyncio.create_task(self.emit_sfx("start"))
            return {"ok": True}

        if game == "balloon":
            try:
                duration = int(cfg.get("duration", 30))
            except Exception:
                duration = 30
            duration = int(clamp(duration, 5, 180))
            team_mode = self.mode == "team"
            pressure = {"A": 0.0, "B": 0.0} if team_mode else {"ALL": 0.0}
            r = {
                "key": "balloon", "duration": duration, "started_at": now,
                "ends_at": now + duration * 1000, "team_mode": team_mode,
                "pressure": pressure, "pumps": {cid: 0 for cid in active_ids},
                "active_ids": active_ids, "popped": False, "end_reason": None, "winners": [],
            }
            self.clear_round_and_phase_playing(game, r, now, skip_countdown=skip_countdown)
            self.set_timer("main", delay_ms + duration * 1000 + 30, lambda: self.finish_balloon(r, "time"))
            self.queue_broadcast()
            asyncio.create_task(self.emit_sfx("start"))
            return {"ok": True}

        if game == "reaction":
            r = {
                "key": "reaction", "started_at": now, "hide_at": now + 3000,
                "target_ms": 10000, "deadline_at": now + 17000,
                "stops": {}, "active_ids": active_ids, "winners": [],
            }
            self.clear_round_and_phase_playing(game, r, now, skip_countdown=skip_countdown)
            self.set_timer("main", delay_ms + 17000 + 30, lambda: self.finish_reaction(r))
            self.queue_broadcast()
            asyncio.create_task(self.emit_sfx("start"))
            return {"ok": True}

        if game == "stroop":
            difficulty = normalize_stroop_difficulty(cfg.get("stroopDifficulty", cfg.get("difficulty")))
            dcfg = STROOP_DIFF_CONFIG[difficulty]
            color_indices = list(dcfg["color_indices"])
            total = int(dcfg["total"])
            duration_ms = int(dcfg["duration_s"]) * 1000
            seq = []
            for _ in range(total):
                wi = random.choice(color_indices)
                if random.random() < dcfg["mismatch"]:
                    ci = random.choice([c for c in color_indices if c != wi])
                else:
                    ci = wi
                order = list(color_indices)
                if dcfg["shuffle_buttons"]:
                    order = shuffle(order)
                seq.append({"word": wi, "color": ci, "order": order})
            r = {
                "key": "stroop", "seq": seq, "total": total, "started_at": now,
                "stroop_difficulty": difficulty, "penalty_ms": int(dcfg["penalty_ms"]),
                "color_indices": color_indices,
                "ends_at": now + duration_ms, "active_ids": active_ids,
                "progress": {
                    cid: {"progress": 0, "wrong": 0, "finished": False, "finish_ms": None}
                    for cid in active_ids
                },
                "finish_order": [], "winners": [],
            }
            self.clear_round_and_phase_playing(game, r, now, skip_countdown=skip_countdown)
            self.set_timer("main", delay_ms + duration_ms + 30, lambda: self.finish_stroop(r))
            self.queue_broadcast()
            asyncio.create_task(self.emit_sfx("start"))
            return {"ok": True}

        if game == "race":
            cands = [p for p in self.players.values() if p["connected"]]
            if not cands:
                return {"ok": False, "message": "접속 중인 참여자가 없어요."}
            shuffled = shuffle(cands)
            win_players = shuffled[: min(TOP_RESULTS_N, len(shuffled))]
            rest_players = shuffled[min(TOP_RESULTS_N, len(shuffled)):]
            racers = []
            winners_count = len(win_players)
            for i, p in enumerate(win_players):
                ft = 4700 + (i * 500 if winners_count > 1 else 0)
                racers.append({
                    "client_id": p["client_id"], "name": p["name"], "team": p["team"],
                    "lane": i % 6, "finish_time": ft, "winner": True,
                })
            for j, p in enumerate(rest_players):
                ft = 6400 + rand_int(0, 1500)
                racers.append({
                    "client_id": p["client_id"], "name": p["name"], "team": p["team"],
                    "lane": (winners_count + j) % 6, "finish_time": ft, "winner": False,
                })
            duration = max(7600, max(rc["finish_time"] for rc in racers) + 350)
            r = {
                "key": "race", "started_at": now, "ends_at": now + duration,
                "duration": duration, "racers": racers,
                "chosen": [p["client_id"] for p in win_players], "winners": [],
            }
            self.clear_round_and_phase_playing(game, r, now, skip_countdown=skip_countdown)
            self.set_timer("main", delay_ms + duration + 30, lambda: self.finish_race(r))
            self.queue_broadcast()
            asyncio.create_task(self.emit_sfx("start"))
            return {"ok": True}

        if game == "dog":
            duration = 15
            r = {
                "key": "dog", "started_at": now, "ends_at": now + duration * 1000,
                "levels": {cid: 0.0 for cid in active_ids},
                "energy": {cid: 0.0 for cid in active_ids},
                "last_at": {}, "active_ids": active_ids, "winners": [],
            }
            self.clear_round_and_phase_playing(game, r, now, skip_countdown=skip_countdown)
            self.set_timer("main", delay_ms + duration * 1000 + 30, lambda: self.finish_dog(r))
            self.queue_broadcast()
            asyncio.create_task(self.emit_sfx("start"))
            return {"ok": True}

        if game == "kart":
            duration = 28
            segments = []
            for idx, at in enumerate([12, 24, 36, 48, 60, 72, 84]):
                stype = "boost" if idx in (0, 2, 4, 6) else "hazard"
                segments.append({"at": at, "lane": rand_int(0, 2), "type": stype})
            # Ensure first segment is friendly and lanes are mixed
            r = {
                "key": "kart", "team_mode": self.mode == "team",
                "started_at": now, "ends_at": now + duration * 1000, "duration": duration,
                "players": {
                    cid: {"lane": 1, "progress": 0.0, "finished": False, "finish_time": None,
                          "booster_ready_at": 0, "boosts": 0, "hit": set()}
                    for cid in active_ids
                },
                "active_ids": active_ids, "segments": segments, "last_tick": now,
                "winners": [],
            }
            self.clear_round_and_phase_playing(game, r, now, skip_countdown=skip_countdown)
            self.set_timer("main", delay_ms + duration * 1000 + 30, lambda: self.finish_kart(r))
            self.queue_broadcast()
            asyncio.create_task(self.emit_sfx("start"))
            return {"ok": True}

        if game == "snowball":
            r = {
                "key": "snowball", "started_at": now, "ends_at": now + 20000,
                "max_throws": 5, "target_period": 4000,
                "throws": {cid: 0 for cid in active_ids},
                "scores": {cid: 0 for cid in active_ids},
                "shots": [], "active_ids": active_ids, "winners": [],
            }
            self.clear_round_and_phase_playing(game, r, now, skip_countdown=skip_countdown)
            self.set_timer("main", delay_ms + 20000 + 30, lambda: self.finish_snowball(r))
            self.queue_broadcast()
            asyncio.create_task(self.emit_sfx("start"))
            return {"ok": True}

        if game == "bowling":
            r = {
                "key": "bowling", "started_at": now, "ends_at": now + 45000,
                "players": {cid: self.new_bowling_player() for cid in active_ids},
                "active_ids": active_ids, "winners": [],
            }
            self.clear_round_and_phase_playing(game, r, now, skip_countdown=skip_countdown)
            self.set_timer("main", delay_ms + 45000 + 30, lambda: self.finish_bowling(r))
            self.queue_broadcast()
            asyncio.create_task(self.emit_sfx("start"))
            return {"ok": True}

        if game == "decibel":
            try:
                duration = int(cfg.get("duration", 15))
            except Exception:
                duration = 15
            duration = int(clamp(duration, 5, 60))
            r = {
                "key": "decibel", "duration": duration, "started_at": now,
                "ends_at": now + duration * 1000,
                "peaks": {cid: 0.0 for cid in active_ids},
                "latest": {cid: 30.0 for cid in active_ids},
                "fallback": {cid: 30.0 for cid in active_ids},
                "last_at": {}, "active_ids": active_ids, "winners": [],
            }
            self.clear_round_and_phase_playing(game, r, now, skip_countdown=skip_countdown)
            self.set_timer("main", delay_ms + duration * 1000 + 30, lambda: self.finish_decibel(r))
            self.queue_broadcast()
            asyncio.create_task(self.emit_sfx("start"))
            return {"ok": True}

        if game == "minority":
            question = clean_text(cfg.get("question"), 200)
            a_text = clean_text(cfg.get("a"), 40) or "A 선택"
            b_text = clean_text(cfg.get("b"), 40) or "B 선택"
            category = clean_text(cfg.get("category"), 40)
            deck = self._clean_minority_deck(cfg.get("deck"))
            try:
                deck_pos = int(cfg.get("deckPos") or 0)
            except Exception:
                deck_pos = 0
            try:
                deck_total = int(cfg.get("deckTotal") or 0)
            except Exception:
                deck_total = 0
            if deck and deck_total <= 0:
                deck_total = len(deck)
            if deck and not (1 <= deck_pos <= len(deck)):
                match_idx = next((i for i, it in enumerate(deck) if it["q"] == question), -1)
                deck_pos = (match_idx + 1) if match_idx >= 0 else 1
            if deck and 1 <= deck_pos <= len(deck):
                item = deck[deck_pos - 1]
                question, a_text, b_text = item["q"], item["a"], item["b"]
            if not question:
                return {"ok": False, "message": "소수결 질문을 입력하거나 카테고리를 골라 주세요."}
            try:
                duration = int(cfg.get("duration", MINORITY_DEFAULT_DURATION))
            except Exception:
                duration = MINORITY_DEFAULT_DURATION
            duration = int(clamp(duration, 3, 60))
            r = {
                "key": "minority", "question": question, "a": a_text, "b": b_text,
                "category": category,
                "deck_pos": deck_pos, "deck_total": deck_total, "deck": deck,
                "duration": duration,
                "auto_next": bool(self.minority_auto_next) if len(deck) > 1 else False,
                "auto_next_at": None, "set_complete": False,
                "has_next": bool(deck and 1 <= deck_pos < len(deck)),
                "started_at": now, "ends_at": now + duration * 1000,
                "revealed": False, "choices": {}, "active_ids": active_ids, "winners": [],
                "points_awarded": {}, "result_map": {}, "minority_side": None,
                "tie": False, "unanimous": False,
            }
            self.clear_round_and_phase_playing(game, r, now, skip_countdown=skip_countdown)
            self.set_timer("main", delay_ms + duration * 1000 + 30, lambda: self.finish_minority(r))
            self.queue_broadcast()
            asyncio.create_task(self.emit_sfx("start"))
            return {"ok": True}

        if game == "shake":
            try:
                duration = int(cfg.get("duration", SHAKE_DEFAULT_DURATION))
            except Exception:
                duration = SHAKE_DEFAULT_DURATION
            duration = int(clamp(duration, 5, 180))
            diff = normalize_shake_difficulty(cfg.get("shakeDifficulty", cfg.get("difficulty")))
            pattern = self.shake_pattern(diff)
            r = {
                "key": "shake", "duration": duration, "shake_difficulty": diff,
                "pattern": pattern, "pattern_total_ms": sum(p["ms"] for p in pattern),
                "started_at": now, "ends_at": now + duration * 1000,
                "scores": {cid: 0 for cid in active_ids},
                "shakes": {cid: 0 for cid in active_ids},
                "good": {cid: 0 for cid in active_ids},
                "bad": {cid: 0 for cid in active_ids},
                "last_at": {}, "active_ids": active_ids, "winners": [],
            }
            self.clear_round_and_phase_playing(game, r, now, skip_countdown=skip_countdown)
            self.set_timer("main", delay_ms + duration * 1000 + 30, lambda: self.finish_shake(r))
            self.queue_broadcast()
            asyncio.create_task(self.emit_sfx("start"))
            return {"ok": True}

        return {"ok": False, "message": "지원하지 않는 게임입니다."}

    # ================================================================== GAME: CLICKER
    def finish_clicker(self, r: dict) -> None:
        if self.round is not r or self.phase != "playing":
            return
        counts = r["counts"]
        if max(counts.values(), default=0) <= 0:
            self.begin_finish(r, "아무도 누르지 않았어요! 다음엔 더 빠르게! ⚡")
            asyncio.create_task(self.emit_sfx("buzz"))
            return
        order = self.ranked_players(counts)
        entries = []
        for i, cid in enumerate(order[: TOP_RESULTS_N]):
            entries.append({"client_id": cid, "count": counts[cid]})
        self.award(r, entries, track_drawn=False)
        self.begin_finish(r, "⚡ 터치터치 종료! 손가락이 가장 빠른 참가자를 확인하세요!")
        asyncio.create_task(self.emit_sfx("win"))

    # ================================================================== GAME: OX
    def _ox_auto_advance(self, r: dict, nxt: dict, idx: int) -> None:
        if self.round is not r or self.active_game != "ox":
            return
        total = int(r.get("deck_total") or len(r.get("deck") or []))
        cfg = {
            "question": nxt.get("q", ""), "answer": nxt.get("answer", "O"),
            "explain": nxt.get("explain", ""), "level": nxt.get("level", ""),
            "category": r.get("category", ""),
            "deckPos": idx + 1, "deckTotal": total,
            "duration": r.get("duration", 10),
            "deck": r.get("deck") or [],
        }
        # ⏭️ 자동 다음 문제(2번째 문제부터)는 3초 카운트다운을 건너뛰고 바로 시작
        res = self.start_game("ox", cfg, skip_countdown=True)
        if not res.get("ok"):
            self.queue_broadcast()

    def reveal_ox(self, r: dict) -> None:
        if self.round is not r or self.phase != "playing" or r["revealed"]:
            return
        r["revealed"] = True
        correct = [(cid, a) for cid, a in r["answers"].items() if a["choice"] == r["answer"] and cid in self.players]
        correct.sort(key=lambda item: item[1]["at"])  # stable: 같은 ms 동시 도착이면 먼저 처리(도착)된 순서 유지
        duration_ms = max(1, int(r["ends_at"] - r["started_at"]))

        # ⭕❌ OX 포인트 모드 (탈락 없음): 먼저 정답을 누른 순서대로 차등 지급 — 초성 퀴즈와 동일
        # 1번째 정답 +150P · 2번째 정답 +120P · 3번째 정답 +100P · 4번째 이후 정답 +80P · 오답/미응답 0P
        speed_table = [150, 120, 100]
        correct_order_rows: list[dict] = []
        for rank_idx, (cid, a) in enumerate(correct):
            gain = speed_table[rank_idx] if rank_idx < len(speed_table) else 80
            resp_ms = int(round(clamp(float(a["at"] - r["started_at"]), 0.0, float(duration_ms))))
            correct_order_rows.append({
                "clientId": cid, "name": (self.players.get(cid) or {}).get("name", ""),
                "order": rank_idx + 1, "responseMs": resp_ms, "points": gain,
            })
        entries = []
        for row in correct_order_rows[: TOP_RESULTS_N]:
            cid = row["clientId"]
            entries.append({
                "client_id": cid, "choice": r["answer"], "correct": True,
                "order": row["order"], "responseMs": row["responseMs"], "points": row["points"],
            })
        awarded = self.award(r, entries, track_drawn=False)
        r["correct_count"] = len(correct)
        r["correct_order_rows"] = correct_order_rows

        candidates = [cid for cid in r.get("active_ids", []) if cid in self.players]
        for cid in r["answers"]:
            if cid in self.players and cid not in candidates:
                candidates.append(cid)
        points_awarded: dict[str, int] = {cid: 0 for cid in candidates}
        for row in correct_order_rows:
            cid = row["clientId"]
            gain = int(row["points"])
            points_awarded[cid] = gain
            self.ox_points[cid] = int(self.ox_points.get(cid, 0)) + gain
            self.ox_correct_counts[cid] = int(self.ox_correct_counts.get(cid, 0)) + 1
        r["points_awarded"] = points_awarded
        self.ox_rounds_played += 1
        top_gain = max(points_awarded.values(), default=0)

        first = correct_order_rows[0] if correct_order_rows else None
        if not correct:
            summary = f"정답은 {r['answer']}! 아쉽게도 정답자가 없어요. 다음 문제에서 만회해요! 💪"
        elif first:
            summary = (f"정답은 {r['answer']}! 정답자 {len(correct)}명 · 먼저 누른 {first['name']}님 1번째 정답 +{first['points']}P"
                       f" ({first['responseMs'] / 1000:.1f}초)")
        else:
            summary = f"정답은 {r['answer']}! 정답자 {len(correct)}명 · 이번 문제 최고 +{top_gain}P"
        explain = r.get("explain") or ""
        if explain:
            summary = f"{summary} · 💡 {explain}"

        # ⏭️ 다음 문제: 덱에 다음 문제가 남아 있으면 has_next=True.
        # 자동 다음 문제 ON이면 5초 뒤 자동으로 이어서 출제하고,
        # OFF(수동 모드)이면 호스트가 ▶ 다음 문제(ox:next)를 누를 때 이어서 출제합니다.
        # 덱의 마지막 문제면 자동/수동 모두 세트 완료(set_complete)로 표시하고 최종 1~5등 요약을 붙입니다.
        deck = r.get("deck") or []
        cur_idx = int(r.get("deck_pos") or 1) - 1
        has_next = bool(deck and 0 <= cur_idx + 1 < len(deck))
        nxt = deck[cur_idx + 1] if (has_next and r.get("auto_next")) else None
        next_idx = (cur_idx + 1) if nxt is not None else -1
        set_complete = bool(deck and not has_next)
        r["has_next"] = has_next
        r["set_complete"] = set_complete
        if set_complete:
            top5 = [row for row in self.ox_ranking()[:5] if row["points"] > 0]
            total_q = r.get("deck_total") or len(deck)
            if top5:
                final_txt = " · ".join(f"{i + 1}위 {row['name']}({row['points']}P)" for i, row in enumerate(top5))
                summary += f" · 🏁 {total_q}문제 세트 완료! 🏆 OX 최종 1~5등: {final_txt}"
            else:
                summary += f" · 🏁 {total_q}문제 세트 완료!"
        self.begin_finish(r, summary)
        if nxt is not None:
            r["auto_next_at"] = now_ms() + AUTO_NEXT_DELAY_MS
            self.set_timer("autonext", AUTO_NEXT_DELAY_MS, lambda rr=r, nn=nxt, ii=next_idx: self._ox_auto_advance(rr, nn, ii))
        asyncio.create_task(self.emit_sfx("win" if correct else "buzz"))

    # ================================================================== GAME: CHOSUNG
    def _maybe_schedule_chosung_reveal(self, r: dict) -> None:
        """전원 제출 시 800ms 뒤 정답 공개 — 라운드당 딱 한 번만 예약합니다.

        시연 참가자 루프(0.14초 간격)가 조건을 매번 다시 확인하면서 set_timer('main', 800, ...)를
        반복 호출하면, 800ms 타이머와 라운드 제한 시간 타이머가 계속 취소·재시작되어
        라운드가 playing 상태에 영원히 머물렀습니다 (다음 문제로 넘어가지 않던 원인).
        """
        if r.get("revealed") or r.get("auto_finish_scheduled"):
            return
        active = [a for a in r.get("active_ids", []) if a in self.players]
        if active and all(a in r["submissions"] for a in active):
            r["auto_finish_scheduled"] = True
            self.set_timer("main", 800, lambda rr=r: self.finish_chosung(rr))

    def _chosung_auto_advance(self, r: dict, nxt: dict, idx: int) -> None:
        if self.round is not r or self.active_game != "chosung":
            return
        total = int(r.get("deck_total") or len(r.get("deck") or []))
        ans = nxt.get("answer", "")
        cfg = {
            "answer": ans, "chosung": nxt.get("chosung", "") or to_chosung(ans),
            "hint": nxt.get("hint", ""), "level": nxt.get("level", ""),
            "category": r.get("category", ""),
            "deckPos": idx + 1, "deckTotal": total,
            "duration": r.get("duration", 15),
            "deck": r.get("deck") or [],
        }
        # ⏭️ 자동 다음 문제(2번째 문제부터)는 3초 카운트다운을 건너뛰고 바로 시작 (OX 와 동일)
        res = self.start_game("chosung", cfg, skip_countdown=True)
        if not res.get("ok"):
            self.queue_broadcast()

    def finish_chosung(self, r: dict) -> None:
        if self.round is not r or self.phase != "playing":
            return
        r["revealed"] = True
        ordered_correct = sorted(
            [cid for cid in r.get("correct_order", []) if cid in self.players],
            key=lambda cid: r["submissions"].get(cid, {}).get("at", 10**18),
        )  # stable: 같은 ms 동시 제출이면 correct_order(도착) 순서 유지
        r["correct_order"] = ordered_correct
        r["correct_count"] = len(ordered_correct)
        order = ordered_correct[: TOP_RESULTS_N]
        entries = [{"client_id": cid} for cid in order if cid in self.players]
        awarded = self.award(r, entries, track_drawn=False)

        # 🔤 초성 포인트 모드: 빠른 정답 순으로 1위 +150P, 2위 +120P, 3위 +100P, 그 외 정답 +80P (오답/미제출 0P)
        candidates = [cid for cid in r.get("active_ids", []) if cid in self.players]
        for cid in r["submissions"]:
            if cid in self.players and cid not in candidates:
                candidates.append(cid)
        points_awarded: dict[str, int] = {cid: 0 for cid in candidates}
        speed_table = [150, 120, 100]
        for rank_idx, cid in enumerate(ordered_correct):
            gain = speed_table[rank_idx] if rank_idx < len(speed_table) else 80
            points_awarded[cid] = gain
            self.chosung_points[cid] = int(self.chosung_points.get(cid, 0)) + gain
            self.chosung_correct_counts[cid] = int(self.chosung_correct_counts.get(cid, 0)) + 1
        r["points_awarded"] = points_awarded
        self.chosung_rounds_played += 1
        top_gain = max(points_awarded.values(), default=0)
        if ordered_correct:
            summary = f"정답은 '{r['answer']}'! 정답자 {len(ordered_correct)}명 · 이번 문제 최고 +{top_gain}P"
            if awarded:
                summary += f" · 가장 빠른 정답자 {awarded[0]['name']}님 1등!"
        else:
            summary = f"정답은 '{r['answer']}'! 아쉽게도 정답자가 없어요. 다음 문제에서 만회해요! 💪"
        if r.get("hint"):
            summary += f" · 💡 {r['hint']}"

        # ⏭️ 다음 문제 (OX 와 동일): 자동 ON이면 5초 뒤 자동 출제, OFF(수동)이면 chosung:next 로 이어서 출제
        deck = r.get("deck") or []
        cur_idx = int(r.get("deck_pos") or 1) - 1
        has_next = bool(deck and 0 <= cur_idx + 1 < len(deck))
        nxt = deck[cur_idx + 1] if (has_next and r.get("auto_next")) else None
        next_idx = (cur_idx + 1) if nxt is not None else -1
        set_complete = bool(deck and not has_next)
        r["has_next"] = has_next
        r["set_complete"] = set_complete
        if set_complete:
            top5 = [row for row in self.chosung_ranking()[:5] if row["points"] > 0]
            total_q = r.get("deck_total") or len(deck)
            if top5:
                final_txt = " · ".join(f"{i + 1}위 {row['name']}({row['points']}P)" for i, row in enumerate(top5))
                summary += f" · 🏁 {total_q}문제 세트 완료! 🏆 초성 최종 1~5등: {final_txt}"
            else:
                summary += f" · 🏁 {total_q}문제 세트 완료!"
        self.begin_finish(r, summary)
        if nxt is not None:
            r["auto_next_at"] = now_ms() + AUTO_NEXT_DELAY_MS
            self.set_timer("autonext", AUTO_NEXT_DELAY_MS, lambda rr=r, nn=nxt, ii=next_idx: self._chosung_auto_advance(rr, nn, ii))
        asyncio.create_task(self.emit_sfx("win" if ordered_correct else "buzz"))

    # ================================================================== GAME: LUCKY
    def finish_lucky(self, r: dict) -> None:
        if self.round is not r or self.phase != "playing":
            return
        records = r.get("chosen_records") or []
        entries = []
        for rec in records:
            cid = rec.get("id")
            if cid in self.players:
                entries.append({
                    "client_id": cid,
                    "drawNumber": rec.get("drawNumber"),
                })
        self.award(r, entries)  # 🎲 럭키 드로우 당첨자만 drawn(이미 뽑힌 사람 제외) 풀에 기록
        names = ", ".join(w["name"] for w in r.get("winners", []))
        self.begin_finish(r, f"🎉 럭키 드로우 당첨! {names}" if names else "당첨자가 없어요.")
        asyncio.create_task(self.emit_sfx("win"))

    # ================================================================== GAME: BALLOON
    async def balloon_pump(self, cid: str, r: dict) -> dict:
        if self.phase != "playing" or self.round is not r or r["popped"]:
            return {"ok": False, "message": "풍선 게임이 진행 중이 아니에요."}
        now = now_ms()
        if now > r["ends_at"]:
            self.finish_balloon(r, "time")
            return {"ok": False, "message": "시간이 종료되었어요!"}
        p = self.players.get(cid)
        if not p:
            return {"ok": False, "message": "참가 정보를 찾을 수 없어요."}
        r["pumps"][cid] = r["pumps"].get(cid, 0) + 1
        if r["team_mode"]:
            team = p["team"]
            r["pressure"][team] = clamp(r["pressure"].get(team, 0.0) + 2.2, 0.0, 100.0)
            pressure_now = r["pressure"][team]
            if pressure_now >= 100.0:
                r["popped"] = True
                r["popped_by"] = cid
                r["popped_by_name"] = p["name"]
                r["popped_team"] = team
                self.finish_balloon(r, "pop")
        else:
            r["pressure"]["ALL"] = clamp(r["pressure"].get("ALL", 0.0) + 2.2, 0.0, 100.0)
            pressure_now = r["pressure"]["ALL"]
            if pressure_now >= 100.0:
                r["popped"] = True
                r["popped_by"] = cid
                r["popped_by_name"] = p["name"]
                self.finish_balloon(r, "pop")
        self.queue_broadcast()
        return {"ok": True, "pressure": pressure_now, "popped": r["popped"]}

    def finish_balloon(self, r: dict, reason: str = "time") -> None:
        if self.round is not r or self.phase != "playing":
            return
        r["end_reason"] = reason
        if r["team_mode"]:
            pa, pb = r["pressure"].get("A", 0.0), r["pressure"].get("B", 0.0)
            if r.get("popped_team"):
                win_team = r["popped_team"]
            elif pa > pb:
                win_team = "A"
            elif pb > pa:
                win_team = "B"
            else:
                win_team = "A"
            r["winning_team"] = win_team
            members = [cid for cid, p in self.players.items() if p["connected"] and p["team"] == win_team]
            entries = [{"client_id": cid} for cid in members]
            self.award(r, entries, track_drawn=False)
            if reason == "pop":
                summary = f"💥 팡! {r.get('popped_by_name') or TEAM_NAMES[win_team]}님이 풍선을 터뜨렸어요! {TEAM_NAMES[win_team]} 우승!"
            else:
                summary = f"⏰ {r['duration']}초 종료! {TEAM_NAMES[win_team]} 승리! 최종 압력 A {pa:.0f}% · B {pb:.0f}%"
            self.begin_finish(r, summary)
            asyncio.create_task(self.emit_sfx("pop" if reason == "pop" else "win"))
            return

        pressure = r["pressure"].get("ALL", 0.0)
        pumps = r["pumps"]
        top_pump = max(pumps.values(), default=0)
        if top_pump <= 0:
            self.begin_finish(r, f"⏰ {r['duration']}초 종료! 아무도 풍선을 펌프질하지 않았어요 😅")
            asyncio.create_task(self.emit_sfx("buzz"))
            return
        order = self.ranked_players(pumps)
        entries = []
        for i, cid in enumerate(order[: TOP_RESULTS_N]):
            entries.append({"client_id": cid, "pumps": pumps.get(cid, 0)})
        self.award(r, entries, track_drawn=False)
        if reason == "pop":
            summary = f"💥 팡! {r.get('popped_by_name') or '참가자'}님이 풍선을 터뜨렸어요! 최종 압력 100%"
        else:
            summary = f"⏰ {r['duration']}초 종료! 최종 압력 {pressure:.0f}% · 가장 많이 펌프질한 참가자가 1등!"
        self.begin_finish(r, summary)
        asyncio.create_task(self.emit_sfx("pop" if reason == "pop" else "win"))

    # ================================================================== GAME: REACTION 10 SEC
    def finish_reaction(self, r: dict) -> None:
        if self.round is not r or self.phase != "playing":
            return
        stops = r["stops"]
        if not stops:
            self.begin_finish(r, "아무도 STOP을 누르지 않았어요! 다음엔 10초를 세어 보세요 ⏱️")
            asyncio.create_task(self.emit_sfx("buzz"))
            return
        order = sorted(stops.items(), key=lambda kv: (kv[1]["diff"], kv[1]["at"], kv[0]))
        entries = []
        for i, (cid, s) in enumerate(order[: TOP_RESULTS_N]):
            if cid in self.players:
                entries.append({
                    "client_id": cid,
                    "elapsed": round(s["elapsed"] / 1000.0, 3),
                    "diff": round(s["diff"] / 1000.0, 3),
                })
        awarded = self.award(r, entries, track_drawn=False)
        if awarded:
            best = awarded[0]
            summary = f"⏱️ 10.00초에 가장 가까운 건 {best['name']}님! 기록 {best['elapsed']:.2f}초 (오차 {best['diff']:.3f}초)"
        else:
            summary = "STOP 기록이 없어요."
        self.begin_finish(r, summary)
        asyncio.create_task(self.emit_sfx("win"))

    # ================================================================== GAME: STROOP
    def finish_stroop(self, r: dict) -> None:
        if self.round is not r or self.phase != "playing":
            return
        prog = r["progress"]
        rows = []
        for cid, s in prog.items():
            if cid not in self.players:
                continue
            if s["finished"]:
                rows.append((0, s["finish_ms"] or 10**9, -s["progress"], s["wrong"], cid))
            else:
                rows.append((1, -s["progress"], s["wrong"], cid))
        # Normalize sort keys to tuples of same length
        def sort_key(item):
            if item[0] == 0:
                return (0, item[1], item[2], item[3], "")
            return (1, 0, item[1], item[2], item[3])
        rows.sort(key=sort_key)
        any_progress = any(s["progress"] > 0 for s in prog.values())
        entries = []
        if any_progress:
            for i, row in enumerate(rows[: TOP_RESULTS_N]):
                cid = row[-1]
                s = prog[cid]
                entries.append({
                    "client_id": cid,
                    "progress": s["progress"], "wrong": s["wrong"],
                    "finishMs": s["finish_ms"],
                })
        self.award(r, entries, track_drawn=False)
        if entries:
            summary = f"🎨 색깔 눈치 게임 종료! {len([1 for s in prog.values() if s['finished']])}명 완주!"
        else:
            summary = "아직 아무도 색을 고르지 않았어요!"
        self.begin_finish(r, summary)
        asyncio.create_task(self.emit_sfx("win"))

    # ================================================================== GAME: RACE
    def finish_race(self, r: dict) -> None:
        if self.round is not r or self.phase != "playing":
            return
        entries = []
        for i, cid in enumerate(r.get("chosen", [])):
            if cid in self.players:
                entries.append({"client_id": cid})
        self.award(r, entries, track_drawn=False)
        names = ", ".join(w["name"] for w in r.get("winners", []))
        summary = f"🏁 결승선 통과! 1~5등: {names} 🎉" if names else "결승선을 통과한 참가자가 없어요."
        self.begin_finish(r, summary)
        asyncio.create_task(self.emit_sfx("win"))

    # ================================================================== GAME: DOG CALL
    def finish_dog(self, r: dict) -> None:
        if self.round is not r or self.phase != "playing":
            return
        levels = r["levels"]
        if max(levels.values(), default=0) <= 0:
            self.begin_finish(r, "🐶 강아지가 아직 못 들었나 봐요… 아무도 소리를 내지 않았어요!")
            asyncio.create_task(self.emit_sfx("buzz"))
            return
        order = self.ranked_players(levels)
        entries = []
        for i, cid in enumerate(order[: TOP_RESULTS_N]):
            entries.append({
                "client_id": cid,
                "level": round(levels.get(cid, 0.0), 1),
            })
        awarded = self.award(r, entries, track_drawn=False)
        first = awarded[0]["name"] if awarded else ""
        self.begin_finish(r, f"🐶 멍! {first}님이 강아지를 가장 크게 불렀어요!")
        asyncio.create_task(self.emit_sfx("bark"))

    # ================================================================== GAME: KART
    def kart_team_stats(self, r: dict) -> dict:
        stats = {}
        for team in ("A", "B"):
            cids = [cid for cid in r["players"] if cid in self.players and self.players[cid]["team"] == team]
            if not cids:
                stats[team] = {"avg": 0.0, "count": 0, "finished": 0}
                continue
            avg = sum(r["players"][cid]["progress"] for cid in cids) / len(cids)
            stats[team] = {
                "avg": round(avg, 2), "count": len(cids),
                "finished": sum(1 for cid in cids if r["players"][cid]["finished"]),
            }
        return stats

    def kart_advance(self, r: dict, pstate: dict, delta: float, now: int) -> None:
        if pstate["finished"]:
            return
        old = pstate["progress"]
        new = min(100.0, old + delta)
        for idx, seg in enumerate(r["segments"]):
            if idx not in pstate["hit"] and old < seg["at"] <= new:
                pstate["hit"].add(idx)
                if pstate["lane"] == seg["lane"]:
                    if seg["type"] == "boost":
                        new = min(100.0, new + 7.0)
                    else:
                        new = max(0.0, new - 5.0)
        pstate["progress"] = new
        if new >= 100.0:
            pstate["finished"] = True
            pstate["finish_time"] = now

    def kart_tick(self, r: dict) -> None:
        if self.round is not r or self.phase != "playing":
            return
        now = now_ms()
        dt = clamp((now - r["last_tick"]) / 1000.0, 0.02, 0.40)
        r["last_tick"] = now
        base_speed = 5.8
        for cid, pstate in r["players"].items():
            if cid not in self.players or pstate["finished"]:
                continue
            self.kart_advance(r, pstate, base_speed * dt, now)
        if r["team_mode"]:
            stats = self.kart_team_stats(r)
            if (stats["A"]["count"] and stats["A"]["avg"] >= 100.0) or (stats["B"]["count"] and stats["B"]["avg"] >= 100.0) or now >= r["ends_at"]:
                self.finish_kart(r)
        else:
            finished_n = sum(1 for cid, ps in r["players"].items() if cid in self.players and ps["finished"])
            if finished_n >= TOP_RESULTS_N or now >= r["ends_at"]:
                self.finish_kart(r)

    def finish_kart(self, r: dict) -> None:
        if self.round is not r or self.phase != "playing":
            return
        now = now_ms()
        # Do a tiny final advance for time expiry? Keep current positions.
        if r["team_mode"]:
            stats = self.kart_team_stats(r)
            teams = [t for t in ("A", "B") if stats[t]["count"] > 0]
            if not teams:
                self.begin_finish(r, "카트 레이스 참가자가 없어요.")
                return
            def team_key(t):
                members = [cid for cid in r["players"] if cid in self.players and self.players[cid]["team"] == t]
                fin = [r["players"][cid]["finish_time"] for cid in members if r["players"][cid]["finish_time"]]
                avg_fin = (sum(fin) / len(fin)) if fin else 10**18
                return (-stats[t]["avg"], avg_fin, t)
            teams.sort(key=team_key)
            win_team = teams[0]
            r["winning_team"] = win_team
            members = [cid for cid, p in self.players.items() if p["connected"] and p["team"] == win_team]
            entries = [{"client_id": cid} for cid in members]
            self.award(r, entries, track_drawn=False)
            summary = f"🏎️ {TEAM_NAMES[win_team]} 우승! 평균 진행률 {stats[win_team]['avg']:.0f}%"
            self.begin_finish(r, summary)
            asyncio.create_task(self.emit_sfx("win"))
            return

        items = []
        for cid, ps in r["players"].items():
            if cid not in self.players:
                continue
            items.append((cid, ps))
        if not items:
            self.begin_finish(r, "카트 레이스 참가자가 없어요.")
            return
        items.sort(key=lambda it: (
            0 if it[1]["finished"] else 1,
            it[1]["finish_time"] or 10**18,
            -it[1]["progress"],
            self.players[it[0]]["joined_at"],
        ))
        entries = []
        for i, (cid, ps) in enumerate(items[: TOP_RESULTS_N]):
            entries.append({
                "client_id": cid,
                "progress": round(ps["progress"], 1), "boosts": ps["boosts"],
            })
        awarded = self.award(r, entries, track_drawn=False)
        first = awarded[0]["name"] if awarded else ""
        self.begin_finish(r, f"🏁 결승선 통과! {first}님이 1등으로 들어왔어요!")
        asyncio.create_task(self.emit_sfx("win"))

    # ================================================================== GAME: SNOWBALL
    @staticmethod
    def snow_target(r: dict, t: int) -> float:
        period = r["target_period"]
        phase = ((t - r["started_at"]) / period) * 2.0 * math.pi - math.pi / 2.0
        return 50.0 + 35.0 * math.sin(phase)

    def finish_snowball(self, r: dict) -> None:
        if self.round is not r or self.phase != "playing":
            return
        scores = r["scores"]
        if max(scores.values(), default=0) <= 0:
            self.begin_finish(r, "❄️ 눈덩이가 모두 빗나갔어요! 다음엔 골든존을 노려 보세요!")
            asyncio.create_task(self.emit_sfx("buzz"))
            return
        order = sorted(
            [cid for cid in scores if cid in self.players],
            key=lambda cid: (-scores.get(cid, 0), r["throws"].get(cid, 0), self.players[cid]["joined_at"], cid),
        )
        entries = []
        for i, cid in enumerate(order[: TOP_RESULTS_N]):
            if scores.get(cid, 0) <= 0:
                continue
            entries.append({
                "client_id": cid,
                "score": scores.get(cid, 0), "throws": r["throws"].get(cid, 0),
            })
        awarded = self.award(r, entries, track_drawn=False)
        first = awarded[0]["name"] if awarded else ""
        best_score = awarded[0]["score"] if awarded else 0
        self.begin_finish(r, f"❄️ 눈싸움 종료! {first}님이 {best_score}점으로 승리!")
        asyncio.create_task(self.emit_sfx("win"))

    # ================================================================== GAME: BOWLING
    @staticmethod
    def new_bowling_player() -> dict:
        return {
            "frame": 0, "roll": 1, "remaining": list(range(10)), "total": 0,
            "done": False, "last_roll": None,
        }

    def apply_bowling_roll(self, r: dict, cid: str, angle: float, power: float, now: int) -> Optional[dict]:
        ps = r["players"].get(cid)
        if not ps:
            ps = self.new_bowling_player()
            r["players"][cid] = ps
        if ps["done"]:
            return None
        angle = clamp(float(angle), -1.0, 1.0)
        power = clamp(float(power), 0.0, 1.0)
        remaining = list(ps["remaining"])
        if not remaining:
            remaining = list(range(10))
        if power < 0.12:
            down = 0
        else:
            accuracy = 1.0 - min(1.0, abs(angle)) * 0.75
            base = 10.0 * (power ** 0.65) * accuracy
            jitter = (random.random() - 0.5) * 1.8
            down = int(clamp(round(base + jitter), 0, len(remaining)))
        knocked = random.sample(remaining, down) if down else []
        new_remaining = [i for i in remaining if i not in knocked]
        frame_before, roll_before = ps["frame"], ps["roll"]
        ps["total"] += down
        # Advance frame/roll (3 frames, up to 2 rolls per frame)
        if len(new_remaining) == 0:
            ps["frame"] += 1
            ps["roll"] = 1
            ps["remaining"] = list(range(10)) if ps["frame"] < 3 else []
        elif roll_before == 1:
            ps["roll"] = 2
            ps["remaining"] = new_remaining
        else:
            ps["frame"] += 1
            ps["roll"] = 1
            ps["remaining"] = list(range(10)) if ps["frame"] < 3 else []
        if ps["frame"] >= 3:
            ps["done"] = True
            ps["remaining"] = []
        ps["last_roll"] = {
            "knocked": down, "remaining": new_remaining,
            "frame": frame_before, "roll": roll_before, "at": now,
            "power": round(power, 2), "angle": round(angle, 2),
        }
        return {
            "knocked": down, "remaining": new_remaining, "total": ps["total"],
            "frame": ps["frame"], "roll": ps["roll"], "done": ps["done"],
            "nextRemaining": ps["remaining"], "frameBefore": frame_before, "rollBefore": roll_before,
            "strike": down == len(remaining) and down == 10 and roll_before == 1,
        }

    def finish_bowling(self, r: dict) -> None:
        if self.round is not r or self.phase != "playing":
            return
        items = [(cid, ps) for cid, ps in r["players"].items() if cid in self.players]
        if not items:
            self.begin_finish(r, "볼링 참가자가 없어요.")
            return
        items.sort(key=lambda it: (
            -it[1]["total"],
            0 if it[1]["done"] else 1,
            self.players[it[0]]["joined_at"],
        ))
        entries = []
        for i, (cid, ps) in enumerate(items[: TOP_RESULTS_N]):
            if ps["total"] <= 0:
                continue
            entries.append({
                "client_id": cid,
                "total": ps["total"], "frames": ps["frame"],
            })
        awarded = self.award(r, entries, track_drawn=False)
        first = awarded[0]["name"] if awarded else ""
        best = awarded[0]["total"] if awarded else 0
        self.begin_finish(r, f"🎳 스트라이크! {first}님이 {best}핀으로 우승!" if awarded else "🎳 모두 거터… 다음 프레임엔 핀을 노려 보세요!")
        asyncio.create_task(self.emit_sfx("win" if entries else "buzz"))

    # ================================================================== GAME: DECIBEL
    def finish_decibel(self, r: dict) -> None:
        if self.round is not r or self.phase != "playing":
            return
        peaks = r["peaks"]
        # Top 5 always, regardless of winner-count toggle.
        eligible = [cid for cid in peaks if cid in self.players and peaks.get(cid, 0) > 0]
        if not eligible:
            self.begin_finish(r, "📢 아무도 소리를 내지 않았어요! 마이크를 켜거나 버튼으로 소리쳐 보세요!")
            asyncio.create_task(self.emit_sfx("buzz"))
            return
        eligible.sort(key=lambda cid: (-peaks.get(cid, 0.0), self.players[cid]["joined_at"], cid))
        entries = []
        for i, cid in enumerate(eligible[:5]):
            entries.append({
                "client_id": cid,
                "peakDb": round(peaks.get(cid, 0.0), 1), "rank": i + 1,
            })
        awarded = self.award(r, entries, track_drawn=False)
        top = awarded[0]
        self.begin_finish(r, f"📢 데시벨 배틀 종료! 1등 {top['name']}님 — {top['peakDb']:.1f} dB!")
        asyncio.create_task(self.emit_sfx("win"))

    # ================================================================== GAME: MINORITY
    def _minority_auto_advance(self, r: dict, nxt: dict, idx: int) -> None:
        if self.round is not r or self.active_game != "minority":
            return
        total = int(r.get("deck_total") or len(r.get("deck") or []))
        cfg = {
            "question": nxt.get("q", ""), "a": nxt.get("a", "A"), "b": nxt.get("b", "B"),
            "category": r.get("category", ""),
            "deckPos": idx + 1, "deckTotal": total,
            "duration": r.get("duration", MINORITY_DEFAULT_DURATION),
            "deck": r.get("deck") or [],
        }
        res = self.start_game("minority", cfg, skip_countdown=True)
        if not res.get("ok"):
            self.queue_broadcast()

    def finish_minority(self, r: dict) -> None:
        """🤔 소수결 눈치게임 공개·채점.

        - 적은 쪽(소수파)을 고른 사람만 +100P, 다수파 0P, 미선택 0P
        - A:B 동점 → 양쪽 모두 소수! 전원 +50P
        - 한쪽에 몰림(0명) → 아무도 소수가 아님! 전원 0P
        """
        if self.round is not r or self.phase != "playing" or r["revealed"]:
            return
        r["revealed"] = True
        choices = {
            cid: v for cid, v in (r.get("choices") or {}).items()
            if cid in self.players and isinstance(v, dict) and v.get("choice") in ("A", "B")
        }
        counts = {"A": 0, "B": 0}
        for v in choices.values():
            counts[v["choice"]] += 1
        na, nb = counts["A"], counts["B"]
        voters = na + nb
        candidates = [cid for cid in r.get("active_ids", []) if cid in self.players]
        for cid in choices:
            if cid in self.players and cid not in candidates:
                candidates.append(cid)
        points_awarded: dict[str, int] = {cid: 0 for cid in candidates}
        result_map: dict[str, str] = {cid: ("majority" if cid in choices else "none") for cid in candidates}
        winner_ids: list[str] = []
        r["tie"] = False
        r["unanimous"] = False
        r["minority_side"] = None

        if voters == 0:
            summary = "아무도 선택하지 않았어요! 다음 문제에서 눈치를 발휘해 보세요 🤔"
        elif na == nb:
            r["tie"] = True
            winner_ids = sorted(choices.keys(), key=lambda cid: (self.players[cid]["joined_at"], cid))
            for cid in winner_ids:
                points_awarded[cid] = MINORITY_POINT_TIE
                result_map[cid] = "tie"
            summary = f"🤝 동점! A {na}명 : B {nb}명 — 양쪽 모두 소수! 전원 +{MINORITY_POINT_TIE}P"
        elif na == 0 or nb == 0:
            r["unanimous"] = True
            side = "A" if na else "B"
            for cid in choices:
                result_map[cid] = "same"
            summary = f"😅 전원 같은 선택! {side} {counts[side]}명 : 0명 — 아무도 소수가 아니에요! 0P"
        else:
            side = "A" if na < nb else "B"
            other = "B" if side == "A" else "A"
            r["minority_side"] = side
            winner_ids = sorted(
                [cid for cid, v in choices.items() if v["choice"] == side],
                key=lambda cid: (self.players[cid]["joined_at"], cid),
            )
            for cid in winner_ids:
                points_awarded[cid] = MINORITY_POINT_MINORITY
                result_map[cid] = "minority"
            summary = (f"🤔 소수파 {side} 승리! {side} {counts[side]}명 vs {other} {counts[other]}명 — "
                       f"소수 {len(winner_ids)}명 +{MINORITY_POINT_MINORITY}P · 다수 0P")

        for cid, gain in points_awarded.items():
            if gain > 0:
                self.minority_points[cid] = int(self.minority_points.get(cid, 0)) + gain
                self.minority_correct_counts[cid] = int(self.minority_correct_counts.get(cid, 0)) + 1
        r["points_awarded"] = points_awarded
        r["result_map"] = result_map
        self.minority_rounds_played += 1

        entries = []
        for cid in winner_ids[: TOP_RESULTS_N]:
            if cid in self.players:
                entries.append({
                    "client_id": cid, "choice": choices[cid]["choice"],
                    "gain": int(points_awarded.get(cid, 0)),
                    "result": ("tie" if r["tie"] else "minority"),
                })
        self.award(r, entries, track_drawn=False)

        # ⏭️ 다음 문제 (OX·초성과 동일): 자동 ON이면 5초 뒤 자동 출제, OFF면 minority:next 로 이어서 출제
        deck = r.get("deck") or []
        cur_idx = int(r.get("deck_pos") or 1) - 1
        has_next = bool(deck and 0 <= cur_idx + 1 < len(deck))
        nxt = deck[cur_idx + 1] if (has_next and r.get("auto_next")) else None
        next_idx = (cur_idx + 1) if nxt is not None else -1
        set_complete = bool(deck and not has_next)
        r["has_next"] = has_next
        r["set_complete"] = set_complete
        if set_complete:
            top5 = [row for row in self.minority_ranking()[:5] if row["points"] > 0]
            total_q = r.get("deck_total") or len(deck)
            if top5:
                final_txt = " · ".join(f"{i + 1}위 {row['name']}({row['points']}P)" for i, row in enumerate(top5))
                summary += f" · 🏁 {total_q}문제 세트 완료! 🏆 소수결 최종 1~5등: {final_txt}"
            else:
                summary += f" · 🏁 {total_q}문제 세트 완료!"
        self.begin_finish(r, summary)
        if nxt is not None:
            r["auto_next_at"] = now_ms() + AUTO_NEXT_DELAY_MS
            self.set_timer("autonext", AUTO_NEXT_DELAY_MS, lambda rr=r, nn=nxt, ii=next_idx: self._minority_auto_advance(rr, nn, ii))
        asyncio.create_task(self.emit_sfx("win" if winner_ids else "buzz"))

    # ================================================================== GAME: SHAKE
    def shake_apply(self, r: dict, cid: str, now: int, source: str = "") -> dict:
        """폰 흔들기 1회 채점 — 서버 시각 기준 큐로득점/감점을 결정한다."""
        if now > r["ends_at"]:
            return {"ok": False, "message": "시간 종료!"}
        last = r.get("last_at", {}).get(cid, 0)
        if now - last < SHAKE_DEBOUNCE_MS:
            return {"ok": True, "ignored": True, "score": int(r["scores"].get(cid, 0)),
                    "shakes": int(r["shakes"].get(cid, 0))}
        r.setdefault("last_at", {})[cid] = now
        diff = r.get("shake_difficulty", SHAKE_DEFAULT_DIFFICULTY)
        cue = self.shake_cue_at(r, now)
        kind = cue["k"] if cue else ("free" if diff == "하" else "hold")
        cur = int(r["scores"].get(cid, 0))
        if diff == "하":
            gain = 1
        elif diff == "중":
            gain = 1 if kind == "go" else 0
        else:
            if kind == "go":
                gain = 1
            elif kind == "fever":
                gain = 2
            elif kind == "freeze":
                gain = -2
            else:
                gain = 0
        new = max(0, cur + gain)
        applied = new - cur
        r["scores"][cid] = new
        r["shakes"][cid] = int(r["shakes"].get(cid, 0)) + 1
        if gain > 0 and applied > 0:
            r["good"][cid] = int(r["good"].get(cid, 0)) + 1
        elif gain < 0:
            r["bad"][cid] = int(r["bad"].get(cid, 0)) + 1
        self.queue_broadcast()
        return {"ok": True, "gain": gain, "applied": applied, "score": new,
                "shakes": int(r["shakes"][cid]), "cue": kind, "source": source}

    def finish_shake(self, r: dict) -> None:
        if self.round is not r or self.phase != "playing":
            return
        scores = r["scores"]
        eligible = [cid for cid in scores if cid in self.players and scores.get(cid, 0) > 0]
        if not eligible:
            self.begin_finish(r, "🥤 아무도 흔들지 않았어요! 폰을 흔들거나 버튼을 눌러 점수를 쌓아 보세요!")
            asyncio.create_task(self.emit_sfx("buzz"))
            return
        eligible.sort(key=lambda cid: (-scores.get(cid, 0), -r["shakes"].get(cid, 0), self.players[cid]["joined_at"], cid))
        entries = []
        for cid in eligible[: TOP_RESULTS_N]:
            entries.append({
                "client_id": cid,
                "score": int(scores.get(cid, 0)), "shakes": int(r["shakes"].get(cid, 0)),
            })
        awarded = self.award(r, entries, track_drawn=False)
        top = awarded[0]
        self.begin_finish(r, f"🥤 폰 흔들기 종료! 1등 {top['name']}님 — {top['score']}점 (흔들기 {top['shakes']}회)")
        asyncio.create_task(self.emit_sfx("win"))

    # ------------------------------------------------------------------ game controls
    def on_control(self, client: Client, msg: dict) -> dict:
        err = self.require_host(client)
        if err:
            return err
        r = self.round
        if not r:
            return {"ok": False, "message": "진행 중인 게임이 없습니다."}
        action = msg.get("action", "")
        key = r["key"]
        if self.phase == "countdown":
            if action in ("finish", "cancel"):
                self.clear_timers()
                self.phase = "ended"
                r["ended_at"] = now_ms()
                r["winners"] = []
                r["summary"] = "호스트가 시작을 취소했어요."
                self.queue_broadcast()
                asyncio.create_task(self.emit_sfx("buzz"))
                return {"ok": True, "message": "시작을 취소했어요."}
            return {"ok": False, "message": "카운트다운 후에 사용할 수 있어요."}
        if self.phase == "ended":
            if action == "cancel_auto" and key in ("ox", "chosung", "minority") and r.get("auto_next_at"):
                self.cancel_timer("autonext")
                r["auto_next_at"] = None
                r["auto_next"] = False
                self.queue_broadcast()
                return {"ok": True, "message": "⏹ 자동 다음 문제 넘김을 멈췄어요."}
            return {"ok": False, "message": "진행 중인 게임이 없습니다."}
        if self.phase != "playing":
            return {"ok": False, "message": "진행 중인 게임이 없습니다."}
        if action == "finish":
            if key == "clicker":
                self.finish_clicker(r)
            elif key == "ox":
                self.reveal_ox(r)
            elif key == "chosung":
                self.finish_chosung(r)
            elif key == "lucky":
                self.finish_lucky(r)
            elif key == "balloon":
                self.finish_balloon(r, "manual")
            elif key == "reaction":
                self.finish_reaction(r)
            elif key == "stroop":
                self.finish_stroop(r)
            elif key == "race":
                self.finish_race(r)
            elif key == "dog":
                self.finish_dog(r)
            elif key == "kart":
                self.finish_kart(r)
            elif key == "snowball":
                self.finish_snowball(r)
            elif key == "bowling":
                self.finish_bowling(r)
            elif key == "decibel":
                self.finish_decibel(r)
            elif key == "minority":
                self.finish_minority(r)
            elif key == "shake":
                self.finish_shake(r)
            else:
                return {"ok": False, "message": "이 게임은 즉시 종료를 지원하지 않아요."}
            return {"ok": True, "message": "게임을 종료했어요."}
        if action == "reveal":
            if key == "ox":
                self.reveal_ox(r)
            elif key == "chosung":
                self.finish_chosung(r)
            elif key == "reaction":
                self.finish_reaction(r)
            elif key == "stroop":
                self.finish_stroop(r)
            elif key == "snowball":
                self.finish_snowball(r)
            elif key == "bowling":
                self.finish_bowling(r)
            elif key == "minority":
                self.finish_minority(r)
            else:
                return {"ok": False, "message": "공개할 내용이 없습니다."}
            return {"ok": True, "message": "결과를 공개했어요."}
        return {"ok": False, "message": "알 수 없는 컨트롤입니다."}

    # ------------------------------------------------------------------ game actions
    async def on_action(self, client: Client, msg: dict) -> dict:
        cid = client.client_id
        if not cid or cid not in self.players:
            return {"ok": False, "message": "먼저 입장해 주세요."}
        if self.phase == "countdown":
            return {"ok": False, "message": "카운트다운 중이에요! 3초 후에 시작합니다."}
        if self.phase != "playing" or not self.round:
            return {"ok": False, "message": "진행 중인 게임이 없어요."}
        r = self.round
        key = r["key"]
        data = msg.get("action") or {}
        if not isinstance(data, dict):
            return {"ok": False, "message": "잘못된 요청입니다."}
        atype = data.get("type", "")
        now = now_ms()

        # ---------------- CLICKER
        if key == "clicker":
            if atype not in ("click", "penalty"):
                return {"ok": False, "message": "지원하지 않는 동작입니다."}
            if now > r["ends_at"]:
                return {"ok": False, "message": "시간 종료!"}
            cur = r["counts"].get(cid, 0)
            if not isinstance(cur, int) or isinstance(cur, bool) or cur < 0:
                cur = 0
            if atype == "penalty":
                # 💣 상 난이도 폭탄 오터치 페널티 (자기 감점 — 1~3회만 허용)
                try:
                    amount = int(data.get("amount", 2))
                except Exception:
                    amount = 2
                amount = int(clamp(amount, 1, CLICKER_PENALTY_MAX))
                r["counts"][cid] = max(0, cur - amount)
            else:
                # 🚫 터치 수 상한 없음 — 시간 제한 안에서 무제한으로 증가한다.
                r["counts"][cid] = cur + 1
            self.queue_broadcast()
            return {"ok": True, "count": r["counts"][cid]}

        # ---------------- OX
        if key == "ox":
            if r["revealed"]:
                return {"ok": False, "message": "이미 정답이 공개되었어요."}
            if cid in r["answers"]:
                return {"ok": False, "message": "이미 답을 선택했어요."}
            choice = str(data.get("choice", "")).upper()
            if choice not in ("O", "X"):
                return {"ok": False, "message": "O 또는 X를 선택해 주세요."}
            r["answers"][cid] = {"choice": choice, "at": now}
            # ⏱️ 전원이 답해도 타이머를 끝까지 진행한 뒤 정답 공개 (조기 공개 없음; 호스트 수동 공개/종료는 가능)
            self.queue_broadcast()
            return {"ok": True, "choice": choice}

        # ---------------- CHOSUNG
        if key == "chosung":
            if r["revealed"]:
                return {"ok": False, "message": "이미 정답이 공개되었어요."}
            if cid in r["submissions"]:
                return {"ok": False, "message": "이미 제출했어요!"}
            text = clean_text(data.get("text"), 40)
            if not text:
                return {"ok": False, "message": "정답을 입력해 주세요."}
            correct = norm_answer(text) == norm_answer(r["answer"])
            rec = {"text": text, "correct": correct, "at": now}
            r["submissions"][cid] = rec
            in_winners = False
            points_preview = 0
            if correct:
                r["correct_order"].append(cid)
                rank_no = len(r["correct_order"])
                in_winners = rank_no <= TOP_RESULTS_N
                points_preview = 150 if rank_no == 1 else (120 if rank_no == 2 else (100 if rank_no == 3 else 80))
            # 전원 제출(정답·오답 포함) 시 자동으로 정답 공개 — 오답이어도 다음 문제에 그대로 참여 가능
            self._maybe_schedule_chosung_reveal(r)
            self.queue_broadcast()
            if correct:
                return {"ok": True, "correct": True, "inWinners": in_winners, "points": points_preview,
                        "message": f"정답! 🎉 (+{points_preview}P 예정)"}
            return {"ok": True, "correct": False, "points": 0, "message": "땡! 아쉽지만 다음 문제에서 만회해요!"}

        # ---------------- BALLOON
        if key == "balloon":
            if atype != "pump":
                return {"ok": False, "message": "펌프질 버튼을 눌러 주세요."}
            return await self.balloon_pump(cid, r)

        # ---------------- REACTION 10s
        if key == "reaction":
            if atype != "stop":
                return {"ok": False, "message": "STOP 버튼을 눌러 주세요."}
            if now < r["hide_at"]:
                return {"ok": False, "message": "아직 타이머가 보여요! 사라진 뒤에 STOP을 누르세요."}
            if now > r["deadline_at"]:
                return {"ok": False, "message": "제한 시간이 지났어요!"}
            if cid in r["stops"]:
                return {"ok": False, "message": "이미 STOP을 눌렀어요."}
            elapsed = now - r["started_at"]
            diff = abs(elapsed - r["target_ms"])
            r["stops"][cid] = {"elapsed": elapsed, "diff": diff, "at": now}
            if all(a in r["stops"] for a in r.get("active_ids", [])):
                self.set_timer("main", 900, lambda: self.finish_reaction(r))
            self.queue_broadcast()
            return {"ok": True, "stopped": True}

        # ---------------- STROOP
        if key == "stroop":
            if atype != "color":
                return {"ok": False, "message": "색 버튼을 눌러 주세요."}
            st = r["progress"].get(cid)
            if not st:
                return {"ok": False, "message": "참가 정보를 찾을 수 없어요."}
            if st["finished"]:
                return {"ok": False, "message": "이미 완주했어요!"}
            try:
                idx = int(data.get("index", -1))
            except Exception:
                idx = -1
            if idx != st["progress"]:
                await self.send_stroop_challenge(cid)
                return {"ok": False, "message": "문제가 바뀌었어요. 다시 확인해 주세요."}
            color_id = data.get("colorId")
            expected = STROOP_COLORS[r["seq"][st["progress"]]["color"]]["id"]
            if color_id == expected:
                st["progress"] += 1
                finished = st["progress"] >= r["total"]
                if finished:
                    st["finished"] = True
                    st["finish_ms"] = (now - r["started_at"]) + st["wrong"] * int(r.get("penalty_ms", 1000))
                    r["finish_order"].append(cid)
                    done_active = [a for a in r.get("active_ids", []) if a in r["progress"]]
                    if done_active and all(r["progress"][a]["finished"] for a in done_active):
                        self.set_timer("main", 850, lambda: self.finish_stroop(r))
                self.queue_broadcast()
                if finished:
                    await client.send({
                        "type": "private:challenge", "game": "stroop", "finished": True,
                        "progress": st["progress"], "total": r["total"],
                        "finishMs": st["finish_ms"],
                    })
                else:
                    await self.send_stroop_challenge(cid)
                return {"ok": True, "correct": True, "finished": finished, "progress": st["progress"]}
            st["wrong"] += 1
            self.queue_broadcast()
            return {"ok": True, "correct": False, "wrong": st["wrong"], "message": "앗! 글자 색을 다시 확인하세요."}

        # ---------------- RACE (spectator)
        if key == "race":
            return {"ok": False, "message": "달리기 추첨은 자동으로 진행됩니다!"}

        # ---------------- DOG CALL
        if key == "dog":
            if atype == "level":
                try:
                    val = clamp(float(data.get("value", 0)), 0.0, 100.0)
                except Exception:
                    val = 0.0
                last = r["last_at"].get(cid, 0)
                if now - last < 45:
                    return {"ok": True, "level": r["levels"].get(cid, 0.0), "ignored": True}
                r["last_at"][cid] = now
                if val > r["levels"].get(cid, 0.0):
                    r["levels"][cid] = val
                self.queue_broadcast()
                return {"ok": True, "level": r["levels"].get(cid, 0.0)}
            if atype == "pump":
                e = min(100.0, r["energy"].get(cid, 0.0) + 9.0)
                r["energy"][cid] = e
                if e > r["levels"].get(cid, 0.0):
                    r["levels"][cid] = e
                self.queue_broadcast()
                return {"ok": True, "level": r["levels"].get(cid, 0.0)}
            return {"ok": False, "message": "지원하지 않는 동작입니다."}

        # ---------------- KART
        if key == "kart":
            ps = r["players"].get(cid)
            if not ps:
                return {"ok": False, "message": "카트 정보를 찾을 수 없어요."}
            if ps["finished"]:
                return {"ok": False, "message": "이미 결승선을 통과했어요!"}
            if atype == "move":
                direction = int(data.get("dir", 0))
                if direction not in (-1, 1):
                    return {"ok": False, "message": "좌우 버튼을 눌러 주세요."}
                ps["lane"] = int(clamp(ps["lane"] + direction, 0, 2))
                self.queue_broadcast()
                return {"ok": True, "lane": ps["lane"]}
            if atype == "boost":
                if now < ps["booster_ready_at"]:
                    return {"ok": False, "message": "부스터 충전 중이에요!"}
                ps["booster_ready_at"] = now + 3500
                ps["boosts"] += 1
                self.kart_advance(r, ps, 6.0, now)
                self.queue_broadcast()
                return {"ok": True, "progress": round(ps["progress"], 1), "cooldownMs": 3500}
            return {"ok": False, "message": "지원하지 않는 동작입니다."}

        # ---------------- SNOWBALL
        if key == "snowball":
            if atype != "throw":
                return {"ok": False, "message": "눈덩이를 발사해 주세요."}
            if now > r["ends_at"]:
                return {"ok": False, "message": "시간 종료!"}
            used = r["throws"].get(cid, 0)
            if used >= r["max_throws"]:
                return {"ok": False, "message": "눈덩이를 모두 던졌어요!"}
            try:
                power = clamp(float(data.get("power", 0)), 0.0, 100.0)
            except Exception:
                power = 0.0
            target = self.snow_target(r, now)
            diff = abs(power - target)
            if diff <= 4.0:
                pts, golden = 40, True
            elif diff <= 12.0:
                pts, golden = 20, False
            else:
                pts, golden = 0, False
            r["throws"][cid] = used + 1
            r["scores"][cid] = r["scores"].get(cid, 0) + pts
            p = self.players[cid]
            r["shots"].append({
                "clientId": cid, "name": p["name"], "team": p["team"],
                "power": round(power, 1), "target": round(target, 1),
                "points": pts, "golden": golden, "at": now,
            })
            r["shots"] = r["shots"][-60:]
            if pts > 0:
                asyncio.create_task(self.emit_sfx("gold" if golden else "hit"))
            active = [a for a in r.get("active_ids", []) if a in self.players]
            if active and all(r["throws"].get(a, 0) >= r["max_throws"] for a in active):
                self.set_timer("main", 700, lambda: self.finish_snowball(r))
            self.queue_broadcast()
            return {
                "ok": True, "points": pts, "golden": golden,
                "score": r["scores"][cid], "throws": r["throws"][cid],
                "target": round(target, 1), "diff": round(diff, 1),
                "message": "🌟 골든존 슈퍼 눈덩이! +40" if golden else ("명중! +20" if pts else "빗나갔어요!"),
            }

        # ---------------- BOWLING
        if key == "bowling":
            if atype != "roll":
                return {"ok": False, "message": "스와이프해서 공을 굴려 주세요."}
            ps = r["players"].get(cid)
            if ps and ps["done"]:
                return {"ok": False, "message": "이미 3프레임을 모두 마쳤어요!"}
            try:
                angle = clamp(float(data.get("angle", 0)), -1.0, 1.0)
                power = clamp(float(data.get("power", 0)), 0.0, 1.0)
            except Exception:
                return {"ok": False, "message": "스와이프를 다시 해 주세요."}
            res = self.apply_bowling_roll(r, cid, angle, power, now)
            if res is None:
                return {"ok": False, "message": "이미 3프레임을 모두 마쳤어요!"}
            active = [a for a in r.get("active_ids", []) if a in self.players and self.players[a]["connected"]]
            if active and all(r["players"].get(a, {}).get("done") for a in active):
                self.set_timer("main", 750, lambda: self.finish_bowling(r))
            self.queue_broadcast()
            asyncio.create_task(self.emit_sfx("roll" if res["knocked"] else "gutter"))
            return {
                "ok": True, "knocked": res["knocked"], "remaining": res["remaining"],
                "total": res["total"], "frame": res["frame"], "roll": res["roll"],
                "done": res["done"], "nextRemaining": res["nextRemaining"],
                "message": "🎳 스트라이크!" if res["strike"] else (f"{res['knocked']}핀!" if res["knocked"] else "거터…"),
            }

        # ---------------- DECIBEL
        if key == "decibel":
            if atype == "db":
                # 🔓 120 dB 소프트웨어 상한 제거 — 유한한 값이면 그대로 기록(하한 30 dB만)
                val = round(clamp_db(data.get("value", 30)), 1)
                last = r["last_at"].get(cid, 0)
                if now - last < 40:
                    return {"ok": True, "peak": r["peaks"].get(cid, 0.0), "ignored": True}
                r["last_at"][cid] = now
                r["latest"][cid] = val
                if val > r["peaks"].get(cid, 0.0):
                    r["peaks"][cid] = val
                self.queue_broadcast()
                return {"ok": True, "peak": round(r["peaks"].get(cid, 0.0), 1)}
            if atype == "tap":
                # 버튼 폴백도 120 dB 상한 없음 — 계속 누르면 계속 상승
                last = r["last_at"].get(cid, 0)
                if now - last < 25:
                    return {"ok": True, "peak": round(r["peaks"].get(cid, 0.0), 1), "ignored": True}
                r["last_at"][cid] = now
                fb = round(r["fallback"].get(cid, 30.0) + 2.8, 1)
                r["fallback"][cid] = fb
                r["latest"][cid] = fb
                if fb > r["peaks"].get(cid, 0.0):
                    r["peaks"][cid] = fb
                self.queue_broadcast()
                return {"ok": True, "peak": round(r["peaks"].get(cid, 0.0), 1)}
            return {"ok": False, "message": "지원하지 않는 동작입니다."}

        # ---------------- MINORITY (소수결 눈치게임)
        if key == "minority":
            if atype != "choice":
                return {"ok": False, "message": "A 또는 B를 선택해 주세요."}
            if r["revealed"]:
                return {"ok": False, "message": "이미 공개되었어요."}
            side = str(data.get("choice", "")).upper()
            if side not in ("A", "B"):
                return {"ok": False, "message": "A 또는 B를 선택해 주세요."}
            if now > r["ends_at"]:
                return {"ok": False, "message": "시간 종료!"}
            # 타이머 종료 전까지는 자유롭게 바꿀 수 있다 (선택은 비공개 — 공개 때 소수파 승리!)
            r["choices"][cid] = {"choice": side, "at": now}
            self.queue_broadcast()
            return {"ok": True, "choice": side}

        # ---------------- SHAKE (폰 흔들기 배틀)
        if key == "shake":
            if atype != "shake":
                return {"ok": False, "message": "폰을 흔들거나 버튼을 눌러 주세요."}
            return self.shake_apply(r, cid, now, str(data.get("source") or ""))

        return {"ok": False, "message": "지원하지 않는 게임 동작입니다."}


hub = Hub()


@asynccontextmanager
async def lifespan(app: FastAPI):
    await hub.start()
    yield
    await hub.stop()


app = FastAPI(title="MC 송명인 QR 레크리에이션", lifespan=lifespan)
app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")

# ---------------------------------------------------------------------------
# 🔄 정적 자산 캐시 무효화 — HTML의 /static/style.css·*.js 에 ?v=<파일 mtime>을
# 자동으로 붙여, CSS/JS를 고쳐 배포하면 브라우저가 옛 파일을 계속 쓰는 일이 없게 함.
# (?v=가 붙은 요청은 오래 캐시해도 안전하고, 없는 요청은 no-cache로 재검증)
# ---------------------------------------------------------------------------
_STATIC_ASSET_RE = re.compile(r'((?:href|src)=")(/static/[A-Za-z0-9_./-]+\.(?:css|js))(")')


def _asset_version(rel_path: str) -> str:
    try:
        st = (STATIC_DIR / rel_path).stat()
        return f"{st.st_mtime_ns:x}"
    except OSError:
        return "0"


def _render_page(filename: str) -> HTMLResponse:
    html = (PUBLIC_DIR / filename).read_text(encoding="utf-8")

    def _repl(m: re.Match) -> str:
        url = m.group(2)
        rel = url[len("/static/"):]
        return f"{m.group(1)}{url}?v={_asset_version(rel)}{m.group(3)}"

    html = _STATIC_ASSET_RE.sub(_repl, html)
    return HTMLResponse(html, headers={
        "Cache-Control": "no-cache, no-store, must-revalidate",
        "Pragma": "no-cache",
    })


@app.middleware("http")
async def static_cache_headers(request: Request, call_next):
    response = await call_next(request)
    if request.url.path.startswith("/static/"):
        if request.query_params.get("v"):
            response.headers["Cache-Control"] = "public, max-age=31536000, immutable"
        else:
            response.headers["Cache-Control"] = "no-cache"
    return response


@app.get("/")
async def audience_index():
    return _render_page("index.html")


@app.get("/join")
async def join_page():
    return _render_page("index.html")


@app.get("/host")
async def host_page():
    return _render_page("host.html")


@app.get("/remote")
async def remote_page():
    return _render_page("remote.html")


@app.get("/api/health")
async def health():
    return {"ok": True, "games": len(GAMES), "activeGame": hub.active_game, "phase": hub.phase, "connectedCount": len(hub.connected_ids()), "autoNextDelayMs": AUTO_NEXT_DELAY_MS}


@app.post("/api/leave")
async def api_leave(request: Request):
    """관객 페이지가 닫힐 때 sendBeacon으로 호출 — 참가자를 즉시 오프라인 처리하고 상태를 방송한다."""
    raw = await request.body()
    cid = ""
    try:
        data = json.loads(raw.decode("utf-8") or "{}")
        if isinstance(data, dict):
            cid = str(data.get("clientId") or "")
    except Exception:
        cid = ""
    if not cid:
        cid = str(request.query_params.get("clientId") or "")
    cid = re.sub(r"[^a-zA-Z0-9_\-]", "", cid)[:64]
    removed = False
    if cid:
        removed = await hub.player_leave(cid)
    return {"ok": True, "clientId": cid, "removed": removed}


@app.get("/api/games")
async def games_api():
    return {"games": GAMES, "defaultTitle": DEFAULT_TITLE}


@app.get("/api/qr.png")
async def qr_png_real(text: str):
    value = clean_text(text, 500)
    if not value:
        return JSONResponse({"ok": False, "message": "QR에 담을 주소가 필요합니다."}, status_code=400)
    qr = qrcode.QRCode(
        version=None, error_correction=qrcode.constants.ERROR_CORRECT_M,
        box_size=12, border=2,
    )
    qr.add_data(value)
    qr.make(fit=True)
    img = qr.make_image(fill_color="#0d1024", back_color="#ffffff")
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return Response(
        content=buf.getvalue(), media_type="image/png",
        headers={"Cache-Control": "no-store, max-age=0"},
    )


@app.websocket("/ws")
async def websocket_endpoint(ws: WebSocket):
    role = ws.query_params.get("role", "audience")
    pin = ws.query_params.get("pin", "")
    await ws.accept()
    await hub.accept(ws, role, pin)


if __name__ == "__main__":
    import uvicorn
    port = int(os.environ.get("PORT", "3000"))
    uvicorn.run("server:app", host="0.0.0.0", port=port, reload=False)
