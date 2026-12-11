"""Classifier and engine tests on fixture landmarks (generated from the illustration geometry).
These check the logic without a webcam; real-camera accuracy still has to be checked live."""
import json
from pathlib import Path

import pytest

from backend.app import create_app
from backend.gesture_engine import (FIST, NO_HAND, OPEN_PALM, PINCH, POINT, THUMBS_UP, TWO_FINGER,
                                    GestureEngine, classify, extract_features)

POSES = json.loads((Path(__file__).parent / "fixtures" / "poses.json").read_text())


@pytest.mark.parametrize("name", [POINT, PINCH, OPEN_PALM, TWO_FINGER, THUMBS_UP, FIST])
def test_each_pose_is_classified(name):
    label, conf = classify(extract_features(POSES[name], aspect=1.0))
    assert label == name and conf >= 0.35


def feed(engine, name, start, frames=12, dt=0.033):
    events, res = [], None
    for i in range(frames):
        res = engine.process(POSES[name], aspect=1.0, now=start + i * dt)
        events += res["events"]
    return res, events, start + frames * dt


def test_stable_gesture_needs_agreement_and_click_fires_once():
    eng = GestureEngine()
    res, _, t = feed(eng, POINT, 0.0)
    assert res["gesture"] == POINT and res["cursor"] is not None
    res, ev, t = feed(eng, PINCH, t, frames=30)           # long pinch -> exactly one click
    assert res["gesture"] == PINCH and [e["type"] for e in ev].count("click") == 1


def test_click_cooldown_suppresses_rapid_repeat():
    eng = GestureEngine()
    _, _, t = feed(eng, POINT, 0.0)
    _, ev1, t = feed(eng, PINCH, t, frames=8)
    _, _, t = feed(eng, POINT, t, frames=8)
    _, ev2, t = feed(eng, PINCH, t, frames=8)             # re-pinch well inside 0.7 s
    assert [e["type"] for e in ev1] == ["click"]
    assert "click" not in [e["type"] for e in ev2] and "suppressed" in [e["type"] for e in ev2]


def test_palm_pauses_cursor_and_fist_resets_after_hold():
    eng = GestureEngine()
    res, _, t = feed(eng, POINT, 0.0)
    before = res["cursor"]
    res, ev, t = feed(eng, OPEN_PALM, t)
    assert res["state"] == "paused" and res["cursor"] == before and "pause" in [e["type"] for e in ev]
    res, ev, t = feed(eng, FIST, t, frames=30)
    assert [e["type"] for e in ev].count("reset") == 1


def test_thumbs_up_confirms_once():
    eng = GestureEngine()
    _, ev, _ = feed(eng, THUMBS_UP, 0.0, frames=40)
    assert [e["type"] for e in ev].count("confirm") == 1


def test_no_hand_and_low_score():
    eng = GestureEngine()
    for i in range(10):
        res = eng.process(None, now=i * 0.033)
    assert res["gesture"] == NO_HAND and res["hand"] is False
    eng = GestureEngine()
    for i in range(10):
        res = eng.process(POSES[POINT], aspect=1.0, score=0.2, now=i * 0.033)
    assert res["gesture"] != POINT                          # weak detections are ignored


def test_api_end_to_end():
    client = create_app().test_client()
    sid = "test-session-1234"
    assert client.get("/api/health").get_json()["status"] == "running"
    assert client.post("/api/session/start", json={"session_id": sid}).status_code == 200
    for _ in range(8):
        r = client.post("/api/gesture", json={"session_id": sid, "hand": True, "landmarks": POSES[OPEN_PALM],
                                              "aspect": 1.0, "score": 0.9})
    assert r.get_json()["gesture"] == OPEN_PALM
    a = client.get(f"/api/analytics?session_id={sid}").get_json()
    assert a["by_gesture"]["OPEN_PALM"] == 1 and a["total_gestures"] == 1 and a["frames_processed"] == 8
    assert client.post("/api/gesture", json={"session_id": sid, "hand": True, "landmarks": [[0, 0]]}).status_code == 400
    assert client.post("/api/gesture", json={"session_id": "x"}).status_code == 400
    assert client.get("/api/nope").status_code == 404
