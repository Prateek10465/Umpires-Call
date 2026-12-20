"""Unit tests for the 60-second Matchday Verdict builder."""
from __future__ import annotations

from engine.verdict import build_verdict


def _pick(name: str, pts: float, conf: str = "high", form: float = 65.0, career: float = 55.0) -> dict:
    return {
        "playerId": name,
        "expectedPoints": pts,
        "confidence": conf,
        "drivers": [
            {"label": "Recent form (last 10)", "value": form},
            {"label": "Shrunk career baseline", "value": career},
            {"label": "Venue adjustment", "value": 1.0},
            {"label": "Matchup edge", "value": 0.0},
        ],
    }


def test_verdict_clear_lock():
    picks = [_pick("V Suryavanshi", 85.3, "high", form=92.0), _pick("H Klaasen", 75.0, "high", form=78.0)]
    v = build_verdict(picks, {"bias": "Balanced"})
    assert v["status"] == "clear_lock"
    assert v["label"] == "Clear Lock"
    assert v["edgePts"] == 10.3
    assert "Form +14.0" in v["reason"]
    assert v["defaultTab"] == "cap"
    assert v["ctaLabel"] == "Lock & Copy"
    assert v["compareTarget"] == "H Klaasen"
    assert v["targetSeconds"] == 60


def test_verdict_slight_edge():
    picks = [_pick("B Sai Sudharsan", 98.2, "high", form=104.0), _pick("Shubman Gill", 94.5, "high", form=99.0)]
    v = build_verdict(picks)
    assert v["status"] == "slight_edge"
    assert v["edgePts"] == 3.7
    assert v["defaultTab"] == "cap"
    assert v["compareTarget"] == "Shubman Gill"


def test_verdict_close_call():
    picks = [_pick("KL Rahul", 85.0, "high"), _pick("C Green", 83.2, "medium")]
    v = build_verdict(picks)
    assert v["status"] == "coin_flip"
    assert v["label"] == "Close Call"
    assert v["edgePts"] == 1.8
    assert v["defaultTab"] == "why"
    assert v["compareTarget"] == "C Green"


def test_verdict_low_conf_downgrades_clear_lock():
    picks = [_pick("Rookie A", 80.0, "low"), _pick("Player B", 70.0, "high")]
    v = build_verdict(picks)
    assert v["status"] == "slight_edge"
    assert v["confidence"] == "low"


def test_verdict_empty():
    v = build_verdict([])
    assert v["status"] == "no_data"
