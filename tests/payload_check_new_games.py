#!/usr/bin/env python3
"""🤔 소수결 · 🥤 폰 흔들기 — 500명 참가 상태에서 /join(public:state) payload 경량성 확인.

`load_test_500.py` 전체 부하 테스트 대신, 서버 Hub에 500명 참가자를 채우고
두 새 게임의 진행/종료 상태에서 관객 한 명 분 public:state 문자열 크기와
민감한 전체 맵(players·choices·scores·shakes·standings)이 빠졌는지 검사한다.
"""
from __future__ import annotations

import asyncio
import json
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
import server  # noqa: E402

N = 500
LIMIT_PLAYING_KB = 8.0
LIMIT_ENDED_KB = 12.0


def build_hub() -> tuple["server.Hub", list[str], int]:
    hub = server.Hub()
    now = server.now_ms()
    cids: list[str] = []
    for i in range(N):
        cid = f"load-{i:03d}"
        cids.append(cid)
        hub.players[cid] = {
            "id": cid, "client_id": cid, "name": f"참가자{i:03d}", "team": "A" if i % 2 == 0 else "B",
            "connected": True, "draw_number": i + 1, "demo": False, "joined_at": now + i,
            "last_seen": now,
        }
    return hub, cids, now


def kb(text: str) -> float:
    return round(len(text.encode("utf-8")) / 1000.0, 2)


def inspect(payload_text: str, label: str) -> dict:
    data = json.loads(payload_text)
    rd = data.get("round") or {}
    return {
        "label": label, "kb": kb(payload_text),
        "top_keys": sorted(data.keys()),
        "round_keys": sorted(rd.keys()),
        "has_players_top": "players" in data,
        "has_players_round": "players" in rd,
        "has_choices": "choices" in rd,
        "has_scores": "scores" in rd,
        "has_shakes": "shakes" in rd,
        "has_standings": "standings" in rd,
        "has_points_map": "minorityPoints" in data,
    }


async def main() -> int:
    ok = True
    hub, cids, now = build_hub()
    me = cids[7]

    # ------------------------------------------------------------ 🤔 소수결
    cfg = {
        "question": "탄산 하나만 고른다면?", "a": "콜라", "b": "사이다", "category": "🍜 음식·취향",
        "deckPos": 1, "deckTotal": 7, "duration": 10,
        "deck": [{"q": f"질문 {i}", "a": f"A{i}", "b": f"B{i}"} for i in range(7)],
    }
    res = hub.start_game("minority", cfg, skip_countdown=True)
    await asyncio.sleep(0)
    assert res.get("ok"), f"minority start failed: {res}"
    r = hub.round
    hub.phase = "playing"
    for i, cid in enumerate(cids):
        r["choices"][cid] = {"choice": "B" if i % 5 == 0 else "A", "at": now + 100}   # 100명 소수파
    now2 = server.now_ms()
    playing_txt = hub.audience_state_text(me, now2)
    info = inspect(playing_txt, "minority playing(500명, 100 vs 400)")
    assert not info["has_players_top"] and not info["has_players_round"], f"minority playing leaked players: {info}"
    assert not info["has_choices"] and not info["has_standings"] and not info["has_points_map"], f"minority playing leaked maps: {info}"
    assert info["kb"] <= LIMIT_PLAYING_KB, f"minority playing payload too big: {info['kb']}KB"
    top = (json.loads(playing_txt).get("round") or {}).get("counts", {})
    assert top == {"A": 0, "B": 0}, f"minority counts must stay hidden before reveal: {top}"
    print(f"OK minority playing  public:state = {info['kb']}KB (<= {LIMIT_PLAYING_KB}KB) · round keys={info['round_keys']}")
    ok = ok and True

    r["ended_at"] = server.now_ms()
    hub.finish_minority(r)
    ended_txt = hub.audience_state_text(me, server.now_ms())
    info_e = inspect(ended_txt, "minority ended(500명)")
    ed = json.loads(ended_txt)
    rd = ed["round"]
    assert not info_e["has_players_top"] and not info_e["has_players_round"] and not info_e["has_choices"] and not info_e["has_standings"]
    assert len(rd.get("minorityRanking") or []) <= 5, f"minorityRanking should be top 5 only: {len(rd.get('minorityRanking') or [])}"
    assert len(rd.get("pointsAwarded") or {}) <= 5, f"pointsAwarded should be top 5 only: {len(rd.get('pointsAwarded') or {})}"
    assert len(ed.get("minorityRanking") or []) <= 5, f"top minorityRanking should be top 5 only: {len(ed.get('minorityRanking') or [])}"
    assert info_e["kb"] <= LIMIT_ENDED_KB, f"minority ended payload too big: {info_e['kb']}KB"
    assert (ed.get("my") or {}).get("standing"), f"ended state must still carry own standing: {ed.get('my')}"
    print(f"OK minority ended    public:state = {info_e['kb']}KB (<= {LIMIT_ENDED_KB}KB) · ranking top5={len(rd.get('minorityRanking') or [])} · pointsAwarded={len(rd.get('pointsAwarded') or [])}")

    # ------------------------------------------------------------ 🥤 폰 흔들기
    hub = server.Hub()
    hub, cids, now = build_hub()
    me = cids[7]
    res = hub.start_game("shake", {"duration": 30, "shakeDifficulty": "상"}, skip_countdown=True)
    await asyncio.sleep(0)
    assert res.get("ok"), f"shake start failed: {res}"
    r = hub.round
    hub.phase = "playing"
    base = int(r["started_at"])
    # GO 박자(첫 1.6초) 안에서 500명 모두 흔들어 점수/횟수/감점 맵을 채운다
    for i, cid in enumerate(cids):
        hub.shake_apply(r, cid, base + 300 + i, source="tap")
    for i, cid in enumerate(cids):
        hub.shake_apply(r, cid, base + 1700 + i, source="motion")   # FEVER +2
    now3 = server.now_ms()
    playing_txt = hub.audience_state_text(me, now3)
    info = inspect(playing_txt, "shake playing(500명)")
    assert not info["has_players_top"] and not info["has_players_round"], f"shake playing leaked players: {info}"
    assert not info["has_scores"] and not info["has_shakes"] and not info["has_standings"], f"shake playing leaked score maps: {info}"
    assert info["kb"] <= LIMIT_PLAYING_KB, f"shake playing payload too big: {info['kb']}KB"
    sd = json.loads(playing_txt)["round"]
    assert len(sd.get("top") or []) <= 5, f"shake top list should be top 5 only: {len(sd.get('top') or [])}"
    assert isinstance(sd.get("pattern"), list) and sd.get("patternTotalMs") == 10000, f"shake pattern missing in shared state: {sd.get('patternTotalMs')}"
    print(f"OK shake playing     public:state = {info['kb']}KB (<= {LIMIT_PLAYING_KB}KB) · round keys={info['round_keys']} · top={len(sd.get('top') or [])}")

    hub.finish_shake(r)
    ended_txt = hub.audience_state_text(me, server.now_ms())
    info_e = inspect(ended_txt, "shake ended(500명)")
    ed = json.loads(ended_txt)
    assert not info_e["has_players_top"] and not info_e["has_players_round"] and not info_e["has_scores"] and not info_e["has_shakes"] and not info_e["has_standings"]
    assert len(ed["round"].get("winners") or []) <= 5
    assert info_e["kb"] <= LIMIT_ENDED_KB, f"shake ended payload too big: {info_e['kb']}KB"
    assert (ed.get("my") or {}).get("standing"), f"shake ended state must carry own standing: {ed.get('my')}"
    print(f"OK shake ended       public:state = {info_e['kb']}KB (<= {LIMIT_ENDED_KB}KB) · winners top5={len(ed['round'].get('winners') or [])}")

    # host/remote 상태는 전체 맵을 그대로(호스트만) — 크기 비교용 출력
    host_txt = json.dumps(hub.host_state(), ensure_ascii=False, separators=(",", ":"))
    print(f"INFO host:state(500명, shake ended) = {kb(host_txt)}KB (audience에게는 host:state를 보내지 않음)")
    print("\n✅ NEW GAMES 500-PLAYER SLIM PAYLOAD CHECK PASSED")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
