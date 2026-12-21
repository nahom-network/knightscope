# KnightScope — Architecture Notes

## Runtime topology

```
Browser (client)
  React 19 + React Router 7 static SPA (served by Cloudflare Pages)
    │
    ├─ Live EngineClient ──── Worker: /engines/stockfish/stockfish-19-lite-single.js (from Pages)
    │                           UCI, NNUE, interactive evaluations, FEN studio, practice attempts
    │
    ├─ Review EngineClient ── Worker: /engines/stockfish/stockfish-19-lite.js      (if cross-origin isolated)
    │                         Worker: /engines/stockfish/stockfish-19-lite-single.js (fallback)
    │                           full-game quick/deep passes
    │
    ├─ IndexedDB "knightscope": games, analyses
    ├─ localStorage: settings, theme, practice history per game
    └─ sessionStorage: PGN draft handoff, batch analysis queue

Cloudflare Pages — static frontend ONLY (https://knightscope.pages.dev)
  └─ dist/client: index.html (+ first-paint loader), assets/*, engines/stockfish/*, pieces/*,
     loader.js, theme-init.js, _headers, _redirects (/* /index.html 200). No Functions, no Worker script.

Cloudflare Worker — API ONLY (https://knightscope.nahomdereje321.workers.dev, src/worker.ts)
  ├─ /api/*              → handleChesscomApi() (validation, fixed upstream URLs, Cache API, errors, CORS)
  ├─ OPTIONS /api/*      → 204 CORS preflight for allowed Pages origins (403 otherwise)
  └─ everything else     → JSON 404 (no assets binding, no static files)
```

- **Static frontend on Pages**: HTML, hashed JS/CSS, fonts, piece SVGs, Stockfish JS/WASM, `loader.js`, `_headers` and `_redirects` are hosted by Cloudflare Pages only. `public/_headers` sets COOP/COEP/CSP/caching; `public/_redirects` provides SPA deep-link fallback.
- **API-only Worker**: production `wrangler.jsonc` has no `assets` field; `src/worker.ts` only routes `/api/*` and returns a JSON 404 elsewhere. It never serves HTML/JS/WASM.
- **Cross-origin API**: the Pages bundles are built with `vite build --mode pages`, which loads `.env.pages` (`VITE_API_BASE_URL=https://knightscope.nahomdereje321.workers.dev`). `src/lib/api/chesscom.ts` prefixes all API paths with that base. The Worker allow-lists `https://knightscope.pages.dev` and `https://*.knightscope.pages.dev` via `ALLOWED_ORIGINS` and adds CORS headers to every API response (including errors and cache hits) for allowed origins.
- **Local combined preview is not production**: `wrangler.local.jsonc` + `src/worker.local.ts` + `KNIGHTSCOPE_LOCAL=1` give `pnpm dev`, `pnpm preview` and Playwright one local process with SPA + `/api/*`. Production `pnpm build` skips the Cloudflare Vite plugin and builds only the static `dist/client`; Wrangler bundles `src/worker.ts` separately for the API Worker.
- **First-paint loader**: `index.html` contains the loader markup and inline CSS so something branded appears before JS/CSS downloads. `public/loader.js` is a tiny same-origin watchdog: after 12 s it reveals a slow-load message and reload button; resource errors on `<script>`/`<link>` reveal a failure message. `App` dispatches `knightscope:ready` on mount so the watchdog is cleared. React replaces the loader on first commit; lazy route chunks show a matching branded `RouteFallback`.
- **No server-side chess**: no route accepts a FEN/PGN for evaluation. The Worker has no chess library import.
- **Visibility-aware UI**: interactive live searches are aborted while the tab is hidden and restarted on return; autoplay pauses when hidden. Full-game reviews keep running in their Worker (checkpoints remain persisted), so switching tabs does not waste completed analysis.
- **COOP/COEP**: `public/_headers` (Pages) sets both on `/*` so every document is cross-origin isolated. All subresources are same-origin (fonts, pieces, WASM, JS/CSS) — including the Stockfish workers and WASM, which are served by Pages. Chess.com avatars are the only cross-origin images and carry `Cross-Origin-Resource-Policy: cross-origin` and `Access-Control-Allow-Origin: *`. The API call uses CORS mode to the allowed Worker origin, which is compatible with COEP `require-corp`; CSP `connect-src` lists `'self'` and the exact API Worker origin. Inline scripts are avoided so the CSP needs no `unsafe-inline` for scripts (only `wasm-unsafe-eval` and inline styles for React/Recharts/the loader).

## Engine client state machine

```
idle ──init()──► loading ──uciok/readyok──► ready
                    │                         │
                    │ error                   │ evaluate()
                    ▼                         ▼
                   error ◄── watchdog ──── searching ──bestmove──► ready
                                              │
                                   cancel/stop/supersede
                                              ▼
                                      ready (after `stop` + bestmove) or idle (worker replaced)
```

- `init()` is memoized (`initPromise`) and creates the Worker lazily.
- A start gate (`startGate`) serializes entering a search. The newest request increments `latestRequestId`; queued obsolete requests reject immediately with `EngineAbortError`.
- Before starting a search, an active search is aborted: it is marked aborted, rejected, sent `stop`, and awaited. If `bestmove` does not arrive within 2.5 s, the Worker is torn down so stale output cannot be mistaken for the next search.
- `onProgress` snapshots come from accumulated `info` lines keyed by MultiPV, so partial candidates can be shown without being treated as final.
- A watchdog (movetime or 45 s + 20 s) restarts a stuck Worker and rejects the search.
- Worker errors reject pending UCI handshake waiters and the active search; a later `init()`/retry boots a fresh Worker.

## Analysis persistence and checkpoints

`useGameAnalysis(gameId)` coordinates IndexedDB and the analysis runner:

- Loads game + analysis; a stored `running` record left behind by a closed tab is normalized to `cancelled` (“interrupted”) so it can be resumed.
- `startAnalysis({ resume })` acquires a module-level review engine (recreated if thread preference changes), builds an AbortController, and runs `runGameAnalysis`.
- Runner callbacks update the live UI at most every ~110 ms and write checkpoints to IndexedDB at most every ~1.2 s and on every stage transition; the final record is awaited and saved with `status: 'complete'`.
- On cancellation or failure, the latest checkpoint is saved as `cancelled`/`error`. The partial `positions` map is valid seed data for a later resume if the config signature matches.
- The batch engine is terminated on unmount (when idle) or after a cancelled/failed run finishes, releasing WASM memory. The live single-threaded engine is reused across navigations to avoid reloading WASM.

## Batch queue

`sessionStorage["knightscope:analysis-queue"]` holds `{ id, title }[]` for games waiting after the current one.

- Selecting multiple PGN games or Chess.com games saves all selected games, stores `[rest...]` in the queue, and opens the first with `?autostart=1&batch=1`.
- When the workspace sees a completed review in batch mode, it shifts the next entry once (guarded by a ref keyed by game id + completion timestamp), shows the queue banner, and navigates to the next game after 1.6 s.
- When the queue is empty, it is cleared and a “Batch review complete” toast appears. The user can cancel the queue from the banner at any point.

## Storage schema

IndexedDB `knightscope` v1:

- `games` (keyPath `id`), indexes `updatedAt`, `createdAt` — `GameRecord` plus optional `openCount`: source, headers, PGN, initialFen, SAN moves, result, player names/ratings, time control/class, ECO/opening, event/site/date, sourceUrl/playedAt, timestamps, optional `chesscom` metadata.
- `analyses` (keyPath `gameId`), index `updatedAt` — `AnalysisRecord`: config snapshot, engine info, status, positions keyed by ply, classified moves, stats, opening, critical moments, progress, methodology notes, timestamps/duration.

Deleting a game deletes both records in one readwrite transaction (`dbDeleteGameWithAnalysis`). “Remove analysis only” deletes just the `analyses` entry.

## Main modules

| Module | Notes |
| --- | --- |
| `features/engine/engine-client.ts` | Pure UCI Worker client; `parseUciInfo` is exported for tests. |
| `features/engine/engine-hooks.ts` | `useLiveEvaluation(fen, config, enabled)` — debounced 30 ms, cancels on cleanup, only exposes results whose FEN matches the current position. |
| `features/game-analysis/analyze-game.ts` | Progressive pipeline, checkpoints, classification assembly. |
| `features/game-analysis/classify.ts` | Heuristic classifier + sacrifice detection + explanations. |
| `features/game-analysis/evaluation.ts` | Formatting, win probability, accuracy, eval-bar percentage, line views. |
| `features/chesscom/chesscom-browser.tsx` | Player card, archive year/month picker, games with filters/search/sort, selection, batch launching; uses API client only. |
| `features/pgn/parser.ts` | PGN chunk splitter, header parser/sanitizer, chess.js validation, record construction. |
| `features/fen/fen-studio.tsx` | FEN input/paste, live analysis, line exploration, exports, board editor. |
| `routes/analysis.tsx` | Workspace controller: view ply, variation state, annotations, live/stored display selection, mobile tabs, auto-start, batch advancement, keyboard shortcuts. |
| `routes/review.tsx` | Full report dashboard with synchronized graph/board/list and exports. |
| `routes/practice.tsx` | Mistake trainer state machine and localStorage history. |
| `components/chessboard/chessboard.tsx` | Pointer-event driven board (mouse + touch); maps display coordinates to the fixed FEN grid for either orientation. |
| `workers/chesscom.ts` | Worker API handler; fully unit tested with mocked upstream fetch + fake Cache API. |

## Security notes

- No `dangerouslySetInnerHTML`; the exported report HTML escapes every dynamic value (`escapeHtml`) and contains no scripts.
- API usernames are validated and `encodeURIComponent`-ed; Worker paths are split before decoding and validated. Only `https://api.chess.com/pub/...` is ever fetched.
- API responses set `Cache-Control`; errors are never cached.
- Pages CSP restricts scripts to self + `wasm-unsafe-eval`, workers to self/blob, images to self/data/blob/Chess.com CDN, connections to self + the API Worker origin. The API Worker only adds CORS headers for allow-listed Pages origins; cached responses stay origin-neutral and CORS is applied per request.
- All user-controlled rendered text goes through React escaping.
