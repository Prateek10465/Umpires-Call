# Existing work and the gap

Research date: 20 Dec 2026. Method: web searches over fantasy-cricket tools, app stores, extension stores, GitHub and arXiv. **Not exhaustive.** Wherever we write "we did not find", it means exactly that.

## 1. What already exists

### Direct competitors (AI captain and team picks)

| Tool | Format | What it offers | Where it falls short for a fantasy player deciding in the moment |
|---|---|---|---|
| Statz (statz.ai) | Web app (free and Pro), Telegram | AI-projected Dream11 XI per match with captain and vice-captain, projected points and reasoning; per-player projections adjusted for venue, form, matchups and confirmed lineups; Rate My Team; Grand League vs small-league builds; AI assistant | Separate site, not inside the pages where users build teams; method not inspectable; we did not see small-sample confidence labels or a public, rerunnable backtest |
| CricAI (cricai.vercel.app) | Free web tool (IPL 2026) | AI team builder using recent form, venue stats and head-to-head matchups; captain picks | Separate site; no disclosed uncertainty handling or backtest that we saw |
| CricInclusive | iOS app | AI captain and vice-captain, team builder, AI chatbot, head-to-head and ground stats, role mapping across several fantasy platforms | App outside the fantasy flow; no disclosed backtest that we saw |
| Quick Cricket Stats - AI Teams | iOS app | Last-10 stats and batter/bowler matchup stats for lineup players; AI teams | Raw matchup numbers with no disclosed shrinkage |
| Cricket.com (Criclytics) | App and site | Stats library, venue insights, fantasy tools | Own platform; not an overlay on other sites |
| AI-prediction blogs and bots | Content | Daily "AI-predicted" captain picks, some with probabilities | No inspectable method; static content |

### Stats pages and extensions

| Tool | What it offers | Falls short because |
|---|---|---|
| ESPNcricinfo compare pages | Raw head-to-head records between cricketers | Raw samples with no reliability signal; no fantasy points |
| Cricinfo Tweaks (extension) | Graphs on Cricinfo player stats pages | Descriptive only; no fantasy points, matchups or advice |
| Cricket Scorecard extension (Hotstar overlay) | Live scorecard overlay | No fantasy angle |
| Criq (extension) | Live scores and AI match predictions | Predicts matches, not player-level fantasy value |
| Score tickers (CrikZle, Cricket Score Bar, official ESPNcricinfo extension) | Scores and news | No decision support |

### Research and prior art (we build on it; we do not claim to have invented it)

- FanCric (arXiv 2410.01307): LLM multi-agent framework for Dream11 teams, evaluated against crowd entries and a single-prompt baseline.
- Dream11 researchers' reinforcement-learning team-selection paper (arXiv 2412.19215).
- Multi-agent LLM cricket team selection (MSc project using LangGraph over an SQL database of 1,169 IPL matches).
- Many ML points-prediction projects (random forests, SVMs, LSTMs; Kaggle Dream11 points datasets; integer-programming lineups).
- Matchup statistics: ESPNcricinfo analysis of matchups by phase and bowling type; analysts' warnings that T20 batter-vs-bowler samples are tiny; a 2026 arXiv paper on empirical-Bayes (James-Stein) shrinkage per factor; baseball's Bayesian hierarchical log5 matchup models.

### Format precedent

- FantasyPros browser extension (US fantasy football, about 500,000 Chrome users) injects rankings, matchup analysis and advice into Yahoo, ESPN and NFL.com league pages. The overlay pattern is proven for fantasy players. We did not find a cricket equivalent for Indian fantasy workflows.

## 2. What is table stakes (do not claim as novel)

AI captain and vice-captain picks, team builders, form, venue and head-to-head inputs, AI chat assistants, Grand League vs small-league modes.

## 3. The gap we address

1. **In-page delivery** on the sites users already use, instead of another tab, app or Telegram channel.
2. **Uncertainty-aware matchups:** shrunk estimates, a visible confidence label and an expected-points interval, so a six-ball sample is not presented as fact.
3. **Reproducible, leakage-free backtest** in the repo, compared with simple baselines, that anyone can rerun.
4. **Grounded, validated explanations:** every number in the rationale must come from the engine's evidence; "why not X?" counterfactual answers.
5. **Transparent, versioned scoring rules** with a verified flag per value, because platform rule variants conflict.

## 4. Claims to avoid

- "First AI captain picker" or "no tool does this".
- "Nobody tracks results" (at least one competitor has a results tracker for betting tips).
- Any accuracy claim before our own backtest produces it.
