# Data Dictionary

Source: `data/raw/bb-ipl-9b1f59/` (derived from [Cricsheet](https://cricsheet.org/) IPL data, ODC-By 1.0).  
Coverage: **1,243 matches** from **2008-04-18 to 2026-05-31** (19 IPL seasons).

## Files

### 1. `matches.csv` (1,243 rows)
One row per match; `match_id` is unique.

| Column | Type | Notes |
|---|---|---|
| `match_id` | int | Primary key |
| `season` | str | Cricsheet season label (`2007/08`, `2009`, `2009/10`, ..., `2026`) |
| `date` | str (YYYY-MM-DD) | Match date in IST; `date[:4]` gives calendar year (2008–2026) |
| `match_number` | int / null | League match number (blank for some playoffs) |
| `venue` | str | Ground name (41 distinct in `matches.csv`) |
| `city` | str / null | City name |
| `team1`, `team2` | str | Competing teams (19 distinct franchise names across eras) |
| `toss_winner` | str | Team winning toss |
| `toss_decision` | str | `bat` or `field` |
| `winner` | str / null | Winning team (blank for no-result) |
| `result` | str | Human-readable result |
| `winner_runs`, `winner_wickets` | int / null | Margin |
| `method` | str / null | `D/L` when Duckworth-Lewis applied |
| `player_of_match` | str / null | Player of the match |

### 2. `match_players.csv` (27,909 rows)
Playing squad per team per match; `(match_id, team, player)` is unique (812 distinct players).  
Note: Since 2023 (Impact Player era), teams may list 12 players in `match_players.csv`.

| Column | Type | Notes |
|---|---|---|
| `match_id` | int | Foreign key to `matches.csv` |
| `team` | str | Team name |
| `player` | str | Cricsheet player name (e.g. `V Kohli`, `CH Gayle`) |

### 3. `deliveries.csv` (295,732 rows)
One row per ball bowled.

| Column | Type | Notes |
|---|---|---|
| `match_id` | int | Foreign key to `matches.csv` |
| `season`, `date`, `venue` | str | Match metadata |
| `innings` | int | `1` or `2` for regular play; `3`–`6` are super overs (175 rows total, **excluded** from fantasy scoring) |
| `over` | int | `1` to `20` (1-indexed) |
| `ball_in_over` | int | `1` to `11` |
| `batting_team`, `bowling_team` | str | Team names |
| `batter`, `non_striker`, `bowler` | str | Player names |
| `runs_off_bat` | int | `0`–`6` |
| `extras`, `total_runs` | int | `0`–`7` |
| `wides`, `noballs`, `byes`, `legbyes`, `penalty` | int | Extra breakdown |
| `is_wicket` | int | `0` or `1` |
| `wicket_type` | str | `caught`, `bowled`, `run out`, `lbw`, `caught and bowled`, `stumped`, `retired hurt`, `hit wicket`, `obstructing the field`, `retired out` |
| `player_dismissed` | str | Dismissed batter |
| `fielder` | str | Fielder involved (empty for `caught and bowled`, where `bowler` takes the catch) |

## Known Data Caveats & Processing Rules

1. **No external player IDs:** The raw CSVs contain player names (`V Kohli`) without Cricsheet hex IDs or Cricinfo keys. We use a normalized slug/canonical name as `player_id` and maintain an alias mapping for browser page matching.
2. **No player roles or credits:** Roles (`WK`/`BAT`/`AR`/`BWL`) and provider credits are not present in the dataset. Roles are inferred heuristically from historical ball-by-ball participation (balls faced, overs bowled, stumpings) where needed. The mock accepts a complete local contest JSON to override roles and credits and set contest limits; no provider metadata feed is currently integrated.
3. **Direct-hit vs indirect run-outs:** `deliveries.csv` lists at most one `fielder` per `run out` and does not indicate direct hits. All run-outs are scored using the indirect run-out value (`+6`), documented in `config/scoring.json`.
4. **Super overs:** `innings > 2` (175 deliveries) are excluded from fantasy points, aggregates, and matchups per Dream11 rules.
5. **Franchise & venue renames:** Historical team names (e.g. `Royal Challengers Bangalore` -> `Royal Challengers Bengaluru`) and venue variants are preserved in raw tables and normalized via lookup where appropriate.
