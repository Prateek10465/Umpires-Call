"""Pure 60-second Matchday Verdict builder for the 'One-minute experience' twist.

Distills ranked CaptainPick outputs into a single instant action call (Clear Lock /
Slight Edge / Coin Flip) so a user arriving right before lock gets the answer in
seconds—before diving into Why Not? or My XI.
"""
from __future__ import annotations

from typing import Any

from engine.config import load_app_config


def build_verdict(
    ranked_picks: list[dict[str, Any]],
    venue_profile: dict[str, Any] | None = None,
    cfg: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Compute a grounded, scannable 60-second verdict from ranked picks."""
    app_cfg = cfg or load_app_config()
    v_cfg = app_cfg.get("verdict", {})
    clear_lock_pts = float(v_cfg.get("clear_lock_edge_pts", 6.0))
    slight_edge_pts = float(v_cfg.get("slight_edge_pts", 2.5))
    target_seconds = int(v_cfg.get("target_seconds", 60))

    if not ranked_picks:
        return {
            "status": "no_data",
            "label": "No Data",
            "headline": "Open a supported IPL match to get your 60s call.",
            "edgePts": 0.0,
            "confidence": "low",
            "reason": "",
            "defaultTab": "cap",
            "compareTarget": None,
            "ctaLabel": "Copy 60s Call",
            "targetSeconds": target_seconds,
        }

    top = ranked_picks[0]
    runner_up = ranked_picks[1] if len(ranked_picks) > 1 else None
    top_pts = float(top["expectedPoints"])
    top_name = top["playerId"]
    top_conf = top.get("confidence", "medium")

    if runner_up is None:
        return {
            "status": "clear_lock",
            "label": "Clear Lock",
            "headline": f"Lock {top_name} (C)",
            "edgePts": top_pts,
            "confidence": top_conf,
            "reason": f"{top_pts:.1f} proj pts · {top_conf} conf",
            "defaultTab": "cap",
            "compareTarget": None,
            "ctaLabel": "Lock & Copy",
            "targetSeconds": target_seconds,
        }

    ru_name = runner_up["playerId"]
    ru_pts = float(runner_up["expectedPoints"])
    edge = round(top_pts - ru_pts, 1)

    if edge >= clear_lock_pts and top_conf == "high":
        status = "clear_lock"
        label = "Clear Lock"
        headline = f"Lock {top_name} (C) — +{edge:.1f} pts ahead"
        default_tab = "cap"
        cta_label = "Lock & Copy"
    elif edge >= slight_edge_pts:
        status = "slight_edge"
        label = "Slight Edge"
        headline = f"Lean {top_name} over {ru_name} (+{edge:.1f})"
        default_tab = "cap"
        cta_label = "Copy 60s Call"
    else:
        status = "coin_flip"
        label = "Close Call"
        headline = f"{top_name} vs {ru_name} ({edge:.1f} pt gap)"
        default_tab = "why"
        cta_label = "Copy 60s Call"

    # Pick the single strongest grounded driver difference vs runner-up
    top_drivers = {d["label"]: float(d["value"]) for d in top.get("drivers", [])}
    ru_drivers = {d["label"]: float(d["value"]) for d in runner_up.get("drivers", [])}
    best_driver = ""
    best_diff = 0.0
    for k, v in top_drivers.items():
        diff = v - ru_drivers.get(k, 0.0)
        if abs(diff) > abs(best_diff):
            best_diff = diff
            best_driver = k

    reason_parts = [f"{top_conf.capitalize()} conf"]
    if best_driver and abs(best_diff) >= 0.5:
        short_lbl = (
            best_driver.replace("Recent form (last 10)", "Form")
            .replace("Shrunk career baseline", "Career")
            .replace("Venue adjustment", "Venue")
            .replace("Matchup edge", "H2H")
        )
        sign = "+" if best_diff > 0 else ""
        reason_parts.append(f"{short_lbl} {sign}{best_diff:.1f}")
    if venue_profile and venue_profile.get("bias"):
        reason_parts.append(venue_profile["bias"])

    return {
        "status": status,
        "label": label,
        "headline": headline,
        "edgePts": edge,
        "confidence": top_conf,
        "reason": " · ".join(reason_parts),
        "defaultTab": default_tab,
        "compareTarget": ru_name,
        "ctaLabel": cta_label,
        "targetSeconds": target_seconds,
    }
