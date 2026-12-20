"""Tests for grounded AI explainer, validator, and counterfactual Q&A."""
from __future__ import annotations

from ai.ask import answer_why_not
from ai.explain import explain, validate_grounded_numbers


SAMPLE_PICK_1 = {
    "playerId": "V Kohli",
    "team": "Royal Challengers Bengaluru",
    "expectedPoints": 62.4,
    "low": 38.0,
    "high": 86.8,
    "rank": 1,
    "confidence": "high",
    "matchesPlayed": 250,
    "drivers": [
        {"label": "Recent form (last 10)", "value": 68.5},
        {"label": "Shrunk career baseline", "value": 54.0},
        {"label": "Venue adjustment", "value": 3.2},
        {"label": "Matchup edge", "value": 1.1},
    ],
}

SAMPLE_PICK_2 = {
    "playerId": "TM Head",
    "team": "Sunrisers Hyderabad",
    "expectedPoints": 55.1,
    "low": 29.0,
    "high": 81.2,
    "rank": 2,
    "confidence": "high",
    "matchesPlayed": 35,
    "drivers": [
        {"label": "Recent form (last 10)", "value": 58.0},
        {"label": "Shrunk career baseline", "value": 51.0},
        {"label": "Venue adjustment", "value": 1.5},
        {"label": "Matchup edge", "value": 0.0},
    ],
}


def test_number_validator_catches_hallucinated_numbers():
    evidence = {"pick": SAMPLE_PICK_1, "matchups": []}
    assert validate_grounded_numbers("V Kohli projects 62.4 pts (recent form 68.5).", evidence)
    assert not validate_grounded_numbers("V Kohli projects 99.9 pts with a 185.2 strike rate.", evidence)


def test_offline_explain_and_counterfactual():
    res = explain(SAMPLE_PICK_1, api_key=None)
    assert res["grounded"] is True
    assert "62.4" in res["text"]

    why_not = answer_why_not("TM Head", [SAMPLE_PICK_1, SAMPLE_PICK_2])
    assert "55.1" in why_not
    assert "7.3" in why_not
    assert "V Kohli" in why_not
