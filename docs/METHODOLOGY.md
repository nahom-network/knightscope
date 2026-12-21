# KnightScope — Analysis Methodology

This document describes exactly how KnightScope turns Stockfish UCI output into the numbers, labels and moments shown in a review. All formulas live in `src/features/game-analysis/` and are covered by unit tests.

> KnightScope's accuracy and classifications are transparent heuristics. They are **not** Chess.com's proprietary accuracy or move-rating system, and they are not presented as objective truth.

---

## 1. Engine scores and coordinate systems

Stockfish reports scores from the **side to move's** point of view. KnightScope converts every score to **White's point of view** (`WhiteEval`):

- Centipawn: `cpWhite = turn === 'w' ? cp : -cp`
- Mate: `mateWhite = turn === 'w' ? mate : -mate`, with `winner = 'w' | 'b'`; `score mate 0` means the side to move is already checkmated, so the winner is the other side.
- For numeric comparisons, mates map to signed centipawns:
  `cp = sign × (10000 − min(|mate|, 100) × 10)`, where the sign comes from `winner` (or `mate` when no winner is set).
- Mover-perspective values are obtained by negating for Black.

### Display

| Situation | Display |
| --- | --- |
| Centipawn `+135` | `+1.35` |
| Centipawn `−85` | `-0.85` |
| White mates in 5 | `M5` (compact) / `+M5` (with sign) |
| Black mates in 4 | `-M4` |
| Checkmate (`mate 0`) | `#` |

### Evaluation bar

The vertical bar is driven by a bounded win-probability curve, not raw centipawns:

```
winProbabilityWhite(cp) = 50 + 50 × tanh(0.00184104 × cp)
```

- `+1.00` → ~59.1% White share; `+3.00` → ~74.7%; `+10.00` → ~97.6%; mates go to 100% / 0%.
- Extra centipawns at large advantages cannot push the bar dramatically further, so `+50` does not look meaningfully different from `+10`.
- The bar flips with the board (White's share is on White's side). A pending search is shown as a neutral pulsing bar with `…` and `aria-label="Engine evaluation pending"`; an unanalyzed position shows `—` (“No engine evaluation yet”).

---

## 2. Expected score, accuracy and centipawn loss

For the player who moved (`mover`), before and after evaluations are converted to the mover's POV (negating Black's values), then to numeric centipawns (mates clamped as above).

```
expected(moverCp) = 50 + 50 × tanh(0.00184104 × moverCp)      // percent
drop              = max(0, expected(before) − expected(after)) // percentage points

moveAccuracy = clamp(103.1668 × exp(−0.04354 × drop) − 3.1669, 0, 100)
cpLoss       = clamp(beforeMover − afterMover, 0, 1000)
```

- **Player accuracy** = arithmetic mean of their per-move accuracies (moves with no evaluation are never invented; a completed review evaluates every ply).
- **Average centipawn loss (ACL)** = arithmetic mean of `cpLoss` over the player's moves (each move capped at 1000).
- Accuracy is adapted from the open-source Lichess win-probability accuracy formula. Centipawn loss is reported separately so a lost position or a huge forced-mate swing does not distort the headline accuracy.
- A move with zero win-probability drop gets 100.0% accuracy.

Examples covered by tests:

| Before → after (mover POV) | Drop | Accuracy |
| --- | --- | --- |
| `+20 → +20` | 0 | 100.0% |
| `+20 → −50` | ~7.3 pts | ~76% |
| `+50 → −80` | ~14.3 pts | ~58% |
| `0 → −400` | ~32.5 pts | ~15% |
| `−800 → −1200` | ~3.8 pts | ~83% |

---

## 3. Move classifications

There are eleven exclusive categories. Precedence matters: the first matching rule wins. A move can also carry **tags** (e.g. `missed_draw`, `sacrifice`, `only_move`) shown as chips.

### Preconditions

- `legalMoves` = number of legal moves in the position before the move, from chess.js.
- `bestLine` = first candidate line for the position before the move; `secondLine` = second candidate if MultiPV ≥ 2.
- `playedIsBest` = played UCI move equals the engine's top move.
- `loss` = capped centipawn loss (0–1000); `drop` = win-probability drop for the mover.
- `beforeMover` / `afterMover` are centipawn values in the mover's POV.
- `beforeMateFor` / `afterMateFor` = the evaluation is a forced mate for the mover.

### Rule order

1. **Forced** — `legalMoves ≤ 1`. Tag `only_legal_move`. Explanation: only legal move.
2. **Missed win** — `(beforeMover ≥ 200 and afterMover < 100 and loss ≥ 80)` **or** `(beforeMateFor and not afterMateFor and afterMover < 250 and drop ≥ 10)`. Tags `missed_win` (+ `missed_mate` when a forced mate was missed).
3. **Missed opportunity** — `beforeMover ≥ 80 and beforeMover < 200 and afterMover < 60 and loss ≥ 55`. Tag `missed_opportunity`.
4. **Brilliant** — a sound sacrifice:
   - **Sacrifice detection** (`detectSacrifice`): replay up to 12 plies of the engine PV from the position before the move; after each opponent reply (plies 2, 4, …), compare the mover's on-board material with the starting material. A sacrifice is detected when material drops by at least **1.9 pawns** (a piece or exchange; a single pawn is not enough).
   - The played move must be the engine's top move, `loss ≤ 20`, `afterMover ≥ 100`, `beforeMover < 400` **or** the mover already had a forced mate, and at least one of: candidate gap ≥ 80 cp, evaluation improved by ≥ 70 cp from before to after, or only one line exists.
   - Tag `sacrifice` (and `only_move` when the gap is large). This prevents ordinary engine-best moves from being labelled Brilliant.
5. **Great** — played the top move, `loss ≤ 20`, not Brilliant, and either:
   - **Only move**: second candidate exists, candidate gap = `afterMover − secondMoverCp ≥ 150`, and (`beforeMover ≥ 150` or (`beforeMover ≥ −80` and `secondMoverCp ≤ beforeMover − 150`)); tag `only_move`.
   - **Delivers forced mate**: `afterMateFor` and not `beforeMateFor`, with no second mating candidate at an equivalent score.
6. **Best** — played the engine's top move.
7. **Low-stakes guard** — if the move is not best:
   - dominant-before `≥ 500 cp` **and** dominant-after `≥ 400 cp`, or hopeless-before `≤ −600 cp` **and** hopeless-after `≤ −500 cp`: classify **Good** regardless of raw centipawn loss. Example: `+9.00 → +6.00` is still completely winning, and `−8.00 → −12.00` was already lost; neither is called a Mistake/Blunder.
8. Error severity (when not covered above):
   - **Blunder** — `(loss ≥ 300 and drop ≥ 12)` **or** `drop ≥ 25` **or** `(beforeMover ≥ −80 and afterMover ≤ −300 and loss ≥ 150)` (a non-losing position becomes clearly losing). Tag `missed_draw` if a roughly equal position (`before ≥ −80`) becomes losing (`after ≤ −300`).
   - **Mistake** — `(loss ≥ 120 and drop ≥ 6)` **or** `drop ≥ 12`.
   - **Inaccuracy** — `(loss ≥ 50 and drop ≥ 3)` **or** `drop ≥ 5`.
9. **Excellent** — `loss ≤ 25` (and not the top move).
10. **Good** — everything else.

### Notes

- A move is only **Best** when it matches the engine's chosen UCI move. A different move with a tiny loss is **Excellent**, not Best.
- The Win-probability drop requirement in addition to centipawn loss is deliberate: it keeps classifications meaningful in already-decided positions.
- The engine strength setting (Skill Level below 20) weakens the engine and therefore reduces the authority of its classifications; the UI warns about this in Advanced settings.

---

## 4. Full-game analysis pipeline

`runGameAnalysis()` in `src/features/game-analysis/analyze-game.ts`:

1. **Prepare** — build `fens[0..N]` and move contexts with chess.js; detect the opening; reuse any valid seed positions from a previous partial run.
2. **Quick pass** — evaluate every position `0..N` at `quickDepth` / `quickMovetimeMs`, MultiPV 1. Each result stores raw UCI lines, best move, depth, nodes, nps, time and pass type (`quick`).
3. **Key-move selection** — for each move compute quick-pass `loss` and `drop`; a move is a candidate when `loss ≥ 25` or `drop ≥ 2`. Score = `loss × 0.5 + drop × 22`; take the top `deepMoves`. Both positions around each selected move join the deep set.
4. **Deep pass** — evaluate each unique key position at `deepDepth` / `deepMovetimeMs` with `multipv` candidates; the deep result replaces the quick result for that ply.
5. **Classify** — for every move, build candidate line views from the position before it, compute metrics, classify (Section 3), and generate a plain-English explanation that cites the actual evaluations, best move and candidate gap.
6. **Aggregate** — player stats per side, critical moments, opening report, progress = 100%.

Progress is reported per stage:

| Stage | Approx. progress range | Detail reported |
| --- | --- | --- |
| Preparing | 0–2% | engine loading, UCI ready, thread mode |
| Quick pass | 2–62% | position i/N, depth reached / limit, nodes |
| Deep pass | 62–92% | key position i/M, depth reached |
| Classifying | 92–99% | report assembly |
| Complete | 100% | total duration |

**Cancellation**: the AbortSignal triggers `EngineClient` stop, the in-flight search rejects with `EngineAbortError`, and the latest checkpoint is saved with `status: 'cancelled'` and the partial `positions`. **Resume** is offered only when the stored configuration signature (`quickDepth`, `quickMovetimeMs`, `deepDepth`, `deepMovetimeMs`, `deepMoves`, `multipv`, `skill`) matches the current settings; quick/deep results that do not match are not reused.

---

## 5. Critical moments

`extractCriticalMoments(moves)` picks up to six cards, using each ply at most once:

1. **Missed win** — first move classified `missed_win`.
2. **Biggest blunder / biggest swing** — among moves classified `blunder`, `mistake`, `missed_win`, `missed_opportunity` or with `drop ≥ 8`, the one with the largest `cpLoss`.
3. **First turning point** — the earliest move in that same serious-error set.
4. **Missed opportunity** — first move classified `missed_opportunity`.
5. **Missed draw** — first move tagged `missed_draw` whose ply was not already used.
6. **Strong defense** — among moves with `beforeMover ≤ −40`, `loss ≤ 10` and classification `best`/`great`/`brilliant`, the one in the most difficult position (lowest before evaluation).
7. **Momentum shift** — the move with the largest win-probability drop, if its ply is not already used.

Cards include a title, move number/SAN, before → after White-POV evaluations, classification and a short description.

---

## 6. Opening identification

- A bundled book of 3,865 unique move sequences from the Lichess `chess-openings` dataset (CC0) is generated by `scripts/build-openings.mjs` into `src/features/openings/openings.generated.json` as `[eco, name, uciPath, sanPath]`.
- Identification uses the longest UCI prefix of the actual game moves (`matchOpeningByUci`, checked deepest-first up to 32 plies). This means the move sequence — not a stale or missing PGN tag — decides the name.
- If no prefix matches, PGN `ECO`/`Opening` headers are used as a fallback (`source: 'headers'`); otherwise the result is “Unknown opening”.
- The full name (e.g. “Sicilian Defense: Najdorf Variation, English Attack”) is split into base name and variation for display.

---

## 7. Evaluation graph

`buildGraphPoints(positions, moves, criticalPlies, totalMoves)` creates one point per evaluated ply that exists:

- x = ply (ticks formatted as move numbers); y = White-POV evaluation in pawns, clamped to `[−8.35, +8.35]`; mates sit on the ±8.35 edge and remain labelled in tooltips/summaries.
- Missing positions are skipped, so the graph can be rendered progressively during a review.
- Clicking a point (or chart background) selects the nearest ply; the review page and workspace pass that ply to the board, evaluation bar, move insight and move list.
- Dot colours: gold for mates/checkmates, classification colour for errors / Brilliant / Great / missed chances, otherwise green when White is ahead or neutral when not.
- The same data shape drives the landing page's interactive sample graph (real engine values for the Opera Game).

---

## 8. Practice Your Mistakes

Training positions are built from the completed review:

1. Select moves classified `blunder`, `mistake`, `missed_win` or `missed_opportunity` that have a best move; if none exist, fall back to up to four `inaccuracy` moves with `cpLoss ≥ 50`.
2. Rank by `cpLoss × 0.55 + winProbDrop × 22 + 120` for blunders; take the top 12.
3. De-duplicate identical before-positions and order the selected positions by their occurrence in the game.

For each position the trainer:

- Shows the position before the mistake with the side to move at the bottom; the best move and its evaluation are **not** displayed.
- Accepts a move on the board, then evaluates the resulting position with the live single-threaded engine (MultiPV 1, current settings).
- Converts the result to the mover's POV and computes `attemptLoss = max(0, beforeMover − attemptMover)` (capped 1000).
- **Solved** when the attempt matches the engine's top UCI move **or** `attemptLoss ≤ 35` centipawns (35 cp = tolerance for alternative strong moves).
- A failed attempt shows a non-solution evaluation and offers unlimited **Try again** attempts or **Show the best move** (revealed solutions do not count as solved).
- After solving/revealing it shows the engine's move, principal variation, candidate alternatives, why it is better, the original game move and its before → after evaluations.
- History (`solved`, `firstTry`, `revealed` indices) persists in `localStorage` per game. Score = solved / total; “First try” = solved on attempt 1; “After retry” = solved later; “Solutions seen” = revealed without solving.

---

## 9. Report export

`buildReviewReportHtml()` produces a self-contained, printable HTML document (inline CSS, no scripts or external assets) containing the game overview, accuracy cards, full player statistics table, opening, critical moments, every move with classification/evaluation/loss/best move/explanation, engine configuration and the methodology notes. It is generated entirely in the browser and downloaded with a `blob:` URL.
