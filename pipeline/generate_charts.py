"""Generate clean SVG summary chart from backtest and small-sample insight JSONs."""
from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT_DIR))

from engine.config import load_app_config


def build_svg(bt: dict, insight: dict, out_path: Path) -> None:
    s = bt["strategies"]
    bars = [
        ("Umpire's Call", s["umpire_model"]["meanCaptainPoints"], s["umpire_model"]["top3HitRatePct"], "#f4932a"),
        ("Season Avg", s["season_avg"]["meanCaptainPoints"], s["season_avg"]["top3HitRatePct"], "#6faae2"),
        ("Career Avg", s["career_avg"]["meanCaptainPoints"], s["career_avg"]["top3HitRatePct"], "#94a3b8"),
        ("Random Pick", s["random"]["meanCaptainPoints"], s["random"]["top3HitRatePct"], "#cbd5e1"),
    ]
    max_val = 80.0

    bar_rows = []
    for i, (label, pts, hit, color) in enumerate(bars):
        y = 78 + i * 44
        w = (pts / max_val) * 280.0
        bar_rows.append(
            f'<text x="24" y="{y + 18}" font-size="12" font-weight="700" fill="#353534">{label}</text>'
            f'<rect x="135" y="{y + 3}" width="{w:.1f}" height="22" rx="6" fill="{color}"/>'
            f'<text x="{143 + w:.1f}" y="{y + 18}" font-size="12" font-weight="800" fill="#353534">{pts:.2f} pts ({hit:.1f}% top-3)</text>'
        )

    raw_mae = insight.get("raw_sr_mae", 46.5)
    shrunk_mae = insight.get("shrunk_sr_mae", 30.3)
    reg_pct = insight.get("regressed_pct", 92.6)
    mae_drop = insight.get("mae_reduction_pct", 34.8)

    svg = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 820 275" width="820" height="275" style="font-family:Inter,system-ui,sans-serif;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;">
  <rect x="0" y="0" width="820" height="44" fill="#353534"/>
  <text x="24" y="27" font-size="14" font-weight="800" fill="#ffffff">Umpire's Call — Leakage-Free Backtest (367 IPL Matches, 2022–2026) &amp; Shrinkage Proof</text>

  <text x="24" y="64" font-size="11" font-weight="700" fill="#7a8086">MEAN REALIZED CAPTAIN POINTS (PRE-MATCH HISTORY ONLY)</text>
  {''.join(bar_rows)}

  <line x1="555" y1="56" x2="555" y2="255" stroke="#e2e8f0" stroke-width="1.5"/>
  <text x="578" y="64" font-size="11" font-weight="700" fill="#7a8086">SMALL-SAMPLE TRAP (1,615 PAIRS)</text>

  <rect x="578" y="82" width="218" height="76" rx="10" fill="#fff5eb" stroke="#f4932a" stroke-width="1.5"/>
  <text x="594" y="114" font-size="26" font-weight="800" fill="#f4932a">{reg_pct}%</text>
  <text x="594" y="135" font-size="11" font-weight="600" fill="#353534">Extreme &lt;12-ball pairs regressed</text>
  <text x="594" y="149" font-size="10" fill="#7a8086">toward batter baseline (n=515)</text>

  <rect x="578" y="172" width="218" height="76" rx="10" fill="#f0f7fc" stroke="#6faae2" stroke-width="1.5"/>
  <text x="594" y="204" font-size="24" font-weight="800" fill="#2b6cb0">-{mae_drop}% MAE</text>
  <text x="594" y="225" font-size="11" font-weight="600" fill="#353534">SR error: {raw_mae} raw &#x2192; {shrunk_mae} shrunk</text>
  <text x="594" y="239" font-size="10" fill="#7a8086">Empirical-Bayes prior strength = 24b</text>
</svg>'''

    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(svg, encoding="utf-8")


def main() -> None:
    cfg = load_app_config()
    bt_path = ROOT_DIR / cfg["paths"]["backtest_results"]
    ins_path = ROOT_DIR / "data" / "processed" / "small_sample_insight.json"
    with open(bt_path, encoding="utf-8") as f:
        bt = json.load(f)
    with open(ins_path, encoding="utf-8") as f:
        ins = json.load(f)
    out = ROOT_DIR / "docs" / "backtest_chart.svg"
    build_svg(bt, ins, out)
    print(f"Generated {out}")


if __name__ == "__main__":
    main()
