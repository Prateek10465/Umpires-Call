"""Counterfactual Q&A ('Why not X as captain?') grounded in CaptainPick outputs."""
from __future__ import annotations

from typing import Any


def answer_why_not(target_player: str, ranked_picks: list[dict[str, Any]]) -> str:
    """Explain why target_player is ranked below the #1 captain pick using engine outputs."""
    if not ranked_picks:
        return "Not enough data: no ranked players available for this match."

    top = ranked_picks[0]
    match = next(
        (p for p in ranked_picks if p["playerId"].lower() == target_player.lower() or target_player.lower() in p["playerId"].lower()),
        None,
    )
    if not match:
        return f"Not enough data: '{target_player}' is not in the active match squad."

    if match["playerId"] == top["playerId"]:
        return (
            f"{match['playerId']} is already the #1 captain pick at {match['expectedPoints']} pts "
            f"[{match['low']}–{match['high']}, {match['confidence']} confidence]."
        )

    gap = round(top["expectedPoints"] - match["expectedPoints"], 1)
    top_drivers = {d["label"]: d["value"] for d in top.get("drivers", [])}
    m_drivers = {d["label"]: d["value"] for d in match.get("drivers", [])}

    diffs = []
    for label, t_val in top_drivers.items():
        if label in m_drivers:
            d = round(float(t_val) - float(m_drivers[label]), 1)
            if abs(d) >= 1.0:
                diffs.append(f"{label} ({t_val} vs {m_drivers[label]})")

    diff_text = "; ".join(diffs) if diffs else "slightly lower overall composite score"
    return (
        f"{match['playerId']} is ranked #{match['rank']} ({match['expectedPoints']} pts, "
        f"range {match['low']}–{match['high']}, {match['confidence']} confidence), "
        f"{gap} pts behind #{1} {top['playerId']} ({top['expectedPoints']} pts). "
        f"Main gaps: {diff_text}."
    )
