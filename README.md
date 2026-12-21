# KnightScope

**Understand every move. Improve every game.**

KnightScope is a private, browser-powered chess analysis platform. It imports a player's public Chess.com games, PGN files, pasted PGN, or FEN positions, then uses **real Stockfish 19 Lite WebAssembly** to produce move-by-move analysis, move classifications, accuracy statistics, an evaluation graph, critical moments, opening identification, a full game report, and a "Practice Your Mistakes" trainer.

The engine runs inside the user's browser in Web Workers. In production, **Cloudflare Pages** serves the static application only, and a separate **Cloudflare API Worker** handles only the narrow, caching Chess.com data proxy — neither evaluates chess positions.

## Native Android app (Kotlin)

A native Kotlin / Jetpack Compose mobile app lives in [`android/`](android/README.md) with the same KnightScope concept and a distinct phone-first design:

- **Direct device → Chess.com fetching** — the app calls `api.chess.com` over HTTPS directly from the phone. No KnightScope server, proxy or account is involved; responses are cached locally and remain browsable offline.
- **Fully offline analysis** — a built-in pure-Kotlin alpha-beta engine (iterative deepening, quiescence, MultiPV, mate scores) reviews games, grades moves, powers FEN Studio, mistake practice and the Coach arena without a connection.
- **Feature set** — Chess.com browser, PGN import/export, FEN Studio, move classifications, accuracy report, evaluation graph, critical moments, Practice Your Mistakes, Coach arena with optional voice, local library, themes/board palettes, and local ENGINE settings.

See [`android/README.md`](android/README.md) for build and test commands (`./gradlew testDebugUnitTest`, `./gradlew assembleDebug`).

---

## Highlights

- **Local Stockfish WASM engine** — Stockfish 19 Lite with NNUE, UCI protocol, MultiPV, depth/time limits, mate scores, Skill Level, cancellation, restart, and automatic single-threaded fallback. No simulated or fabricated engine output anywhere.
- **Dual Workers** — a single-threaded live worker keeps interactive board analysis responsive, while a game-review worker (multi-threaded when cross-origin isolation permits) runs full-game reviews.
- **Progressive full-game review** — quick pass over every position → rank key moves → deeper MultiPV pass over key positions → classify every move, compute stats, critical moments, opening and report.
- **Background batch reviews** — multi-game queues run in a shared review Web Worker managed outside the route, persist checkpoints to IndexedDB, show a floating progress dock on every page, and keep advancing while you browse the library, read a review or use Coach mode.
- **Chess.com integration** — public player profile, ratings, country, avatar, monthly archives, searchable/filterable game list, single or multi-game selection, archive-wide batch queuing, and a per-tab cache that keeps the searched player’s profile/games until a different username is searched.
- **PGN import** — upload, drag-and-drop, paste, multi-game collections, strict validation, partial success with per-game error reporting, preserved comments/clock annotations/variations, and PGN export.
- **FEN Studio & board editor** — strict FEN validation (syntax, kings, checks, castling rights, pawn ranks), live analysis, best move and candidate lines, line exploration, copy FEN, PGN export, custom position creation by placing/moving pieces.
- **Interactive board** — click-to-move, pointer/touch drag-and-drop, legal-move highlighting, last-move/check/checkmate indication, promotion chooser, board flipping, annotations (arrows + square highlights, right-drag or arrow mode), undo/redo of explored lines, keyboard navigation, auto-play with adjustable speed (0.5× slow through 2× fast, default 1.2 s per move), synthesized chess move sounds (move, capture, castle, check, promotion, checkmate) with a mute toggle, copy FEN/PGN and PGN download.
- **Alternative exploration** — try any legal move without altering the main game; compare the original continuation with the live-evaluated alternative; undo/redo inside the line and return to the game in one click.
- **Full review dashboard** — accuracy, average centipawn loss, classification counts for both sides, opening, final evaluation, critical moments, synchronized evaluation graph / board / move list, and standalone HTML report export.
- **Practice Your Mistakes** — mistakes become training positions, the engine's move is hidden, each attempt is evaluated by Stockfish, feedback explains why the solution is better, original move consequence is shown, retries are unlimited, progress and first-try score persist locally.
- **Play Coach mode (`/coach`)** — play a live game against a local Stockfish bot at three strengths (Beginner, Club, Strong). Every move is graded; blunders and missed wins trigger a playful roast plus the better move and the exact future Stockfish sequence, including when that line would have forced checkmate. Coach feedback and lessons are read aloud automatically with browser speech synthesis (toggleable with **Coach voice**), plus **Listen to coach** / stop controls. Supports playing as White or Black, move history with classification icons, sound toggle and New game.
- **Coach mode** — a teaching layer for the analysis workspace and full review with Chess.com-style conversational coaching (and automatic voice narration when **Coach voice** is enabled): praise and encouragement after good moves, gentle “let’s find a better idea” prompts after mistakes, think-first questions with revealable answers, move-classification icons, opening guidance, a three-point game notebook and an optional **Listen to coach** speech-synthesis button. Also adds move sounds across analysis, review, practice, FEN Studio and the landing study.
- **Move classification icons** — Brilliant, Great, Best, Excellent, Good, Inaccuracy, Mistake, Blunder, Missed win, Missed opportunity and Forced each have a distinct icon in the move list, move insight card, review statistics/critical moments, practice list and coach lesson badge.
- **Analyzed-player orientation** — Chess.com games automatically put the looked-up player at the bottom of the board in analysis, review and game details; manual board flips are never overridden for that game.
- **Local-first storage** — games, analyses and reviewed-game tracking (`reviewedAt`, `lastViewedAt`) in IndexedDB, preferences and practice progress in `localStorage`. The library includes a dedicated **Reviewed games** shelf showing which analyses are done and whether you already opened each review. No accounts, no uploads, no analytics.
- **Premium responsive UI** — warm paper light theme, deep charcoal/emerald dark theme, four board palettes, display serif + clean sans typography, mobile-first workspace with section tabs and sticky bottom navigation.
- **First-paint loader** — a branded, inline-CSS loading screen appears immediately in the raw HTML while the JS/CSS bundles download, with a small watchdog script that surfaces a reload message if assets fail or take more than 12 seconds. Lazy route chunks use a matching branded fallback.
- **Split Cloudflare deployment** — static frontend on **Cloudflare Pages** (`dist/client`, `_headers`, `_redirects`), API-only **Cloudflare Worker** (`src/worker.ts`, CORS allow-list, no static assets), no D1/KV/R2/Durable Objects/Queues.

---

## Quick start

Requirements: Node.js ≥ 22.12 (tested on 22.23), pnpm 12+ (npm also works for the scripts), and a modern browser with WebAssembly.

```bash
pnpm install
pnpm dev          # http://localhost:5173 — Vite + local combined Worker for /api/*
```

`pnpm dev` and `pnpm preview` use `wrangler.local.jsonc` + `src/worker.local.ts` through `@cloudflare/vite-plugin` so local development has the same routes, headers and API handler as production. **That combined local setup is never deployed.** Production is built as two separate artifacts:

- `dist/client` → uploaded to **Cloudflare Pages** (pure static frontend).
- `src/worker.ts` + `wrangler.jsonc` → bundled and deployed by Wrangler as an **API-only Worker** (no `assets` binding).

### Scripts

| Script | What it does |
| --- | --- |
| `pnpm dev` | Vite dev server with the local combined Worker, SPA routes, and COOP/COEP headers. |
| `pnpm build` | Type-checks app + API Worker, builds the static Pages bundle in `dist/client` with `VITE_API_BASE_URL` from `.env.pages`, and clears any stale local Wrangler redirect. |
| `pnpm build:local` | Builds the local combined Worker + client for `pnpm preview` and the Playwright suite. |
| `pnpm preview` | Builds the local combined preview and serves it in workerd at port 4173. |
| `pnpm deploy` | Production build, `wrangler deploy` (API Worker), then `wrangler pages deploy dist/client --project-name knightscope --branch main` (static Pages). |
| `pnpm deploy:api` | Build + deploy only the API Worker. |
| `pnpm deploy:pages` | Build + deploy only the static Pages frontend. |
| `pnpm typecheck` | Strict TypeScript checks for `tsconfig.app.json` and `tsconfig.worker.json`. |
| `pnpm test` | Vitest unit, component, storage and Worker API tests. |
| `pnpm test:e2e` | Playwright tests against the local combined preview (real Stockfish WASM, real API handler). |
| `pnpm test:all` | `test` then `test:e2e`. |
| `pnpm engines:sync` | Re-copies the Stockfish WASM builds from `node_modules/stockfish` into `public/engines/stockfish`. |
| `pnpm openings:build` | Regenerates the compact opening map from the TSV files in `src/features/openings/data/`. |

All required commands from the brief are available with npm as well (`npm run dev`, `npm run build`, `npm run preview`, `npm run deploy`, `npm run typecheck`, `npm run test`).

---

## Routes

| Route | Purpose |
| --- | --- |
| `/` | Landing page: hero, interactive Opera Game board, quick analysis entry, how it works, feature bento, real sample evaluation graph, move classification guide, privacy architecture, formats, FAQ, CTA. |
| `/analyze` | Analysis studio with four entry tabs: Chess.com username, Upload PGN, Paste PGN, FEN position. Query params: `mode=chesscom|upload|paste|fen`, `username`, `fen`, `import=1` (draft hand-off). |
| `/analysis/:id` | Interactive analysis workspace: board + evaluation bar, move list, engine panel, variation exploration, engine settings dialog. Query params: `autostart=1`, `batch=1`, `ply=N`. |
| `/coach` | Coach mode arena: play a game against the local Stockfish bot, get roasted for blunders/misses and see the winning line you missed. |
| `/games` | Locally saved games & reviews library with search, status filter, sorting, export, delete, review/practice links. |
| `/games/:id` | Saved game details: final position preview, metadata, PGN headers, stored PGN, completed/partial analysis status, export, delete, remove analysis only. |
| `/review/:id` | Full game review dashboard. |
| `/practice/:id` | Practice Your Mistakes trainer. |
| `/settings` | Engine & analysis settings, appearance, board palettes, playback speed, move-sound and coach-mode toggles, privacy/local data management, about. |
| `*` | 404 page. |

Client-side routing works on direct navigation and refresh: Cloudflare Pages applies `public/_redirects` (`/* /index.html 200`) to serve the SPA shell for every route. The API Worker only answers `/api/*`.

---

## Architecture

```
┌──────────────────────────── User's browser (everything private) ────────────────────────────┐
│  React 19 + React Router 7 SPA (static Vite build, hosted on Cloudflare Pages)               │
│    ├─ chess.js 1.4 — rules, legal moves, PGN parsing, FEN handling, PGN generation           │
│    ├─ Live EngineClient ──► Web Worker: stockfish-19-lite-single.js  (+ .wasm, NNUE)         │
│    ├─ Review EngineClient ─► Web Worker: stockfish-19-lite.js (threads) or single fallback   │
│    ├─ Analysis pipeline — quick pass → key-move ranking → deep MultiPV pass → classification │
│    ├─ Recharts evaluation graph, custom SVG chessboard, first-paint loader + route fallback  │
│    └─ IndexedDB (`knightscope`: `games`, `analyses`) + localStorage (settings/practice)      │
└──────────────────────────────────────────────────────────────────────────────────────────────┘
        │ static document, JS/CSS, fonts, pieces, Stockfish WASM                │ JSON API + CORS (allowed Pages origins only)
        ▼                                                                        ▼
┌──────────────────────────────────────────────┐        ┌──────────────────────────────────────────────────────────────┐
│ Cloudflare Pages — static frontend only      │        │ Cloudflare Worker — API only (src/worker.ts)                  │
│ https://knightscope.pages.dev                │        │ https://knightscope.nahomdereje321.workers.dev                │
│  dist/client: HTML, JS/CSS, fonts, pieces,   │        │  /api/health                                                  │
│  Stockfish WASM, loader.js, theme-init.js,   │        │  /api/chesscom/{player,archives,games}                        │
│  _headers (COOP/COEP/CSP/cache), _redirects  │        │  validation · timeout · error mapping · Cache API · CORS      │
│  No Functions, no Worker script, no API code │        │  fixed URLs on https://api.chess.com/pub/... only · no assets │
└──────────────────────────────────────────────┘        └──────────────────────────────────────────────────────────────┘
```

Local development/preview (`pnpm dev`, `pnpm preview`, Playwright) uses `wrangler.local.jsonc` + `src/worker.local.ts` to serve the SPA and `/api/*` together. That config is not part of either production deployment.

Key module boundaries:

| Path | Responsibility |
| --- | --- |
| `src/features/engine/` | `EngineClient` (UCI over Worker, request queue, cancellation, restart), config presets/limits, hooks (`useLiveEvaluation`). |
| `src/features/game-analysis/` | Pure evaluation math, classification, stats, critical moments, graph data, PGN-independent analysis runner (`analyze-game.ts`), background batch runner (`review-runner.ts`, `batch-engine.ts`) and workspace hook. |
| `src/features/pgn/` | Multi-game splitter, header/move validation, draft hand-off, import panel. |
| `src/features/fen/` | FEN Studio, validation UX, editor board. |
| `src/features/openings/` | Generated local ECO opening map and detection. |
| `src/features/coach/` | Coach-mode lesson builder, conversational game notes and speech synthesis helpers. |
| `src/features/playback/` | Autoplay speed options and timing helpers. |
| `src/features/chesscom/` | Player/archive/game browser UI and single-user session cache. |
| `src/features/practice/` (route) | Mistake trainer state machine and persistence. |
| `src/features/game-review/` | Standalone HTML report generator. |
| `src/components/chessboard/` | Board rules UI, drag/click moves, promotion, annotations. |
| `src/components/analysis/`, `evaluation/` | Engine panel, candidate lines, eval bar, move list, move insight, evaluation graph, settings panel. |
| `src/lib/chess/` | FEN validation, board geometry, game tree, PGN export, Chess.com conversion, synthesized move sounds. |
| `src/lib/storage/` | IndexedDB wrapper + repository. |
| `src/workers/chesscom.ts` | API handler: validation, upstream fetch, caching, error mapping, CORS. |
| `src/worker.ts`, `src/worker.local.ts` | Production API-only Worker entry; local combined dev/preview entry (never deployed). |
| `public/loader.js`, `index.html` | First-paint loader markup/styles and its asset-failure watchdog. |
| `src/routes/` | Route components (including `coach.tsx` for the bot play arena). |

---

## Local Stockfish engine

Assets live in `public/engines/stockfish/` and are copied from the `stockfish@19.0.2` npm package:

- `stockfish-19-lite-single.js` + `.wasm` — single-threaded WASM + NNUE (~1.8 MB WASM), no SharedArrayBuffer needed.
- `stockfish-19-lite.js` + `.wasm` — multi-threaded WASM + NNUE, used only when `crossOriginIsolated === true` and `SharedArrayBuffer` exists.
- `COPYING.txt` — GPLv3 license text.

Engine assets are **not requested on landing**. They load only when the user starts a live analysis or a review.

### EngineClient behavior

- Creates the Worker lazily; `init()` performs `uci` → `uciok`, `setoption Hash`, optional `Threads`, `Skill Level`, `MultiPV`, then `isready` → `readyok`.
- If the multi-threaded build fails despite isolation, it terminates that Worker and retries with the single-threaded build (`fallbackFromMultithread: true`).
- `evaluate(fen, { depth, movetimeMs, multipv, skill, signal, onProgress })` serializes requests through a start gate; a newer request cancels the active search (`stop`, wait for `bestmove`, restart the Worker if it does not respond). Cancelled requests reject with `EngineAbortError`; stale search output can never leak into a newer request.
- Parses UCI `info` lines (depth, seldepth, multipv, cp/mate + bounds, nodes, nps, time, pv), handles terminal positions (`info depth 0 score mate 0` / `score cp 0`, `bestmove (none)`), and tracks download progress messages from the Emscripten worker.
- A hung search is restarted defensively via a watchdog.
- `restart()` terminates and re-initializes the Worker; `dispose()` releases WASM memory.
- UI never blocks: progress callbacks update depth/nodes/nps/time while the Worker searches.

### Presets and settings

| Preset | Live depth / time | Quick pass | Deep pass | Candidates |
| --- | --- | --- | --- | --- |
| Quick | 12 / 0.9 s | depth 7, 100 ms | depth 11, 350 ms, 4 key moves | 2 |
| Normal (default) | 15 / 1.6 s | depth 9, 180 ms | depth 14, 700 ms, 6 key moves | 3 |
| Deep | 18 / 3.2 s | depth 11, 350 ms | depth 17, 1.4 s, 10 key moves | 4 |
| Custom | any value in limits | editable | editable | 1–5 |

Advanced settings: threads (when available), multi-thread toggle, Skill Level 0–20, quick/deep depths and time limits, number of key moves for the deep pass. Every search stops at depth **or** time, whichever comes first. Interactive board analysis always uses the single-threaded worker so the UI stays responsive while the review worker runs.

### No fabricated output

- A position without a stored `PositionAnalysis` and no completed live result renders as `—` / pending (`aria-label="Engine evaluation pending"`), never as `0.00`.
- Partial search lines are explicitly labelled “Provisional lines — search in progress”.
- `PgnImportPanel` / `FenStudio` / practice flows never substitute a fake score. If Stockfish returns no evaluation line, the analysis runner throws instead of writing a placeholder.
- The landing sample graph is labelled as genuine Stockfish 19 Lite WASM output for the Opera Game; the values were generated with the same shipped engine (depth 12, 220 ms/position).

---

## Analysis methodology (summary)

See [`docs/METHODOLOGY.md`](docs/METHODOLOGY.md) for formulas, thresholds and precedence.

1. **Prepare** — rebuild every position from `initialFen` + SAN moves with chess.js; detect the opening from the local ECO book.
2. **Quick pass** — every position `0..N` at `quickDepth` / `quickMovetimeMs`, MultiPV 1.
3. **Select key moves** — rank moves by centipawn loss, win-probability drop and whether they change the expected result.
4. **Deep pass** — re-evaluate positions on both sides of the top key moves at `deepDepth` / `deepMovetimeMs` with `multipv` lines.
5. **Classify & explain** — classify every played move and build an explanation from the actual engine lines.
6. **Report** — compute accuracy, average centipawn loss, counts, critical moments and the opening report. Checkpoints are saved during the run; cancelled reviews can be resumed when settings match.

**Accuracy** is a win-probability estimate adapted from the open-source Lichess formula (`50 + 50·tanh(0.00184104·cp)`; per-move accuracy `103.1668·e^(−0.04354·drop) − 3.1669`, clamped 0–100, averaged over the player's moves). It is **not** Chess.com's proprietary accuracy metric and the UI says so wherever accuracy is shown.

**Classifications** are heuristic, context-aware and exclusive: Brilliant, Great, Best, Excellent, Good, Inaccuracy, Mistake, Blunder, Missed win, Missed opportunity, Forced. They consider evaluation loss, win-probability swing, legal-move availability, candidate spacing, whether a win/draw was thrown away, and PV sacrifice detection. The UI labels them as guidance, not objective truth.

---

## Chess.com API proxy (Cloudflare Worker)

Routes (only `GET`; all other methods → `405` with `Allow: GET`):

| Route | Upstream | Behavior |
| --- | --- | --- |
| `GET /api/chesscom/player/:username` | `/pub/player/{username}` + optional `/stats` and `/country/{code}` | Returns the raw public player fields plus normalized `playerId`, `profileUrl`, `countryCode`, `countryName`, `stats` (`bullet`, `blitz`, `rapid`, `daily`, `tactics`, `puzzle_rush`). Optional stats/country failures return `stats: null` rather than failing the profile. |
| `GET /api/chesscom/archives/:username` | `/pub/player/{username}/games/archives` | Normalized `{ archives: [{ year, month, label, url }] }`, newest first. Only `https://api.chess.com/...` URLs with a valid games path are accepted. |
| `GET /api/chesscom/games/:username/:year/:month` | `/pub/player/{username}/games/{year}/{month}` | Returns `{ games, fetchedAt }`. |
| `GET /api/health` | — | `{ status: "ok", service: "knightscope", version, time }` (no-store). |

Validation and resilience:

- Username must match `^[A-Za-z0-9_-]{2,50}$`; year 2007…current+1; month 1–12. Invalid params return `400` with a JSON error and never touch upstream.
- **No arbitrary URL is ever accepted.** Upstream URLs are built only from validated parts on `https://api.chess.com/pub`; archive URLs are parsed and checked against `api.chess.com`.
- Upstream timeout: 10 seconds (`AbortSignal.timeout`). Mappings: 404 → `player_not_found` / `archive_not_found`; 429 → `429 rate_limited` with `Retry-After`; 403/5xx/invalid JSON → `502 upstream_*`; timeout → `504 upstream_timeout`; network error → `502 upstream_unreachable`.
- **Cloudflare Cache API** stores successful JSON (`player` 1 h, `archives` 6 h, games 6 h or 15 min for the current month) through `ctx.waitUntil`. Responses carry `Cache-Control` for browser/CDN caching and `X-KnightScope-Cache: HIT|MISS`. Errors are `no-store` and never cached. If the Cache API is unavailable in a runtime, the proxy still works without it.
- Responses include `X-Content-Type-Options: nosniff`, `Cross-Origin-Resource-Policy: same-origin`, `Referrer-Policy: no-referrer`.
- **CORS**: the API Worker is called cross-origin by the static Pages frontend. `ALLOWED_ORIGINS` (in `wrangler.jsonc`) lists `https://knightscope.pages.dev` and `https://*.knightscope.pages.dev`; only matching origins receive `Access-Control-Allow-Origin` (plus `Vary: Origin` and `Access-Control-Expose-Headers: X-KnightScope-Cache, Retry-After`). Allowed `OPTIONS` preflights return `204` with `Access-Control-Allow-Methods: GET, OPTIONS`; disallowed preflights return `403 forbidden_origin`. CORS headers are added to every response, including errors and cache hits, while cached payloads stay origin-neutral.
- The proxy **only downloads public metadata/PGNs**. It has no evaluation logic and no write access to Chess.com.

Allowed response codes: `200`, `400`, `404`, `405`, `429`, `502`, `504`.

---

## Privacy & local persistence

- PGNs, FENs, moves and analysis results never leave the browser. There is no analytics, account system, or server-side evaluation endpoint.
- **IndexedDB `knightscope`** — `games` (keyPath `id`) and `analyses` (keyPath `gameId`, including `reviewedAt`/`lastViewedAt` review tracking). Deleting a game deletes its analysis in the same transaction; background batch checkpoints and completed reviews are saved here so they survive navigation and reloads.
- **localStorage** — `knightscope:theme`, `knightscope:settings:v1`, `knightscope:practice:v1:<gameId>`.
- **sessionStorage** — `knightscope:pgn-draft` (landing → analysis studio), `knightscope:analysis-queue` (batch queue for the current tab), `knightscope:chesscom-user-cache:v1` (searched Chess.com player, archives and monthly games; replaced as soon as another user is searched).
- Settings → Privacy & local data shows game/analysis counts and `navigator.storage.estimate()` usage; lets you download a JSON backup of games + analyses, and clear games, analyses, practice progress, and queue (engine/appearance settings are kept). The app can also remove only an analysis from the game details page.

Offline note: after the app and engine assets are loaded/cached, imported PGNs and FEN positions can be analyzed without a network connection. Chess.com username lookups require internet access.

---

## Cloudflare Pages + Workers deployment

Production is intentionally split into two deployments — the static frontend is **not** hosted in a Worker, and the Worker contains **only** API logic.

| Deployment | Platform | URL | Contents |
| --- | --- | --- | --- |
| `knightscope` (frontend) | **Cloudflare Pages** | **https://knightscope.pages.dev** | Pure static SPA: `dist/client` (HTML, hashed JS/CSS, self-hosted fonts, piece SVGs, Stockfish WASM, `loader.js`, `theme-init.js`, `_headers`, `_redirects`). No Pages Functions, no Worker script, no API code. |
| `knightscope` (API) | **Cloudflare Workers** | **https://knightscope.nahomdereje321.workers.dev** | API only: `src/worker.ts` bundled by Wrangler from `wrangler.jsonc`. No `assets` binding and no static files. Serves `/api/health` and `/api/chesscom/*`; `/` returns a JSON `404` explaining where the app lives. |

The two are connected by `VITE_API_BASE_URL=https://knightscope.nahomdereje321.workers.dev` in `.env.pages` (baked into the Pages JS bundles at build time) and the Worker's CORS allow-list.

### Configuration files

- **`wrangler.jsonc`** — production API Worker only: `name: "knightscope"`, `main: "src/worker.ts"`, compatibility date `2026-12-01`, observability, `vars.ALLOWED_ORIGINS`. **No `assets` field** and no D1/KV/R2/Durable Objects/Queues.
- **`public/_headers`** (applied by Pages) — COOP/COEP/CORP, strict CSP, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`; immutable cache for `/assets/*`; MIME types + cache for `/engines/stockfish/*`; CSP `connect-src 'self' https://knightscope.nahomdereje321.workers.dev` allows the API Worker call while keeping scripts/styles/images self-hosted.
- **`public/_redirects`** (Pages) — `/* /index.html 200` for SPA deep links on `/review/:id`, `/practice/:id`, `/settings`, etc.
- **`.env.pages`** — `VITE_API_BASE_URL` used by `vite build --mode pages`.
- **`wrangler.local.jsonc` + `src/worker.local.ts`** — local dev/preview/Playwright only: a combined Worker+assets configuration that serves the SPA through Vite and `/api/*` through the same handler. Vite only loads this when `KNIGHTSCOPE_LOCAL=1`; production builds do not include the Cloudflare Vite plugin, so no Worker script or redirect config is emitted into `dist/client`.
- **`scripts/clean-wrangler-redirect.mjs`** — removes any stale `.wrangler/deploy/config.json` left by a local plugin preview build before a production deploy.
- **`public/loader.js` + loader markup/styles in `index.html`** — first-paint loading screen with a 12 s slow-load message, asset-failure message and reload button.

### Build outputs

```
dist/client/                 # uploaded as-is to Cloudflare Pages (static only)
  index.html                 # includes the first-paint loader + inline loader CSS
  assets/                    # hashed JS/CSS + self-hosted fonts
  engines/stockfish/         # Stockfish 19 Lite WASM builds + COPYING.txt
  pieces/, favicon.svg, loader.js, theme-init.js, _headers, _redirects

src/worker.ts + wrangler.jsonc   # bundled by Wrangler into the API-only Worker
```

### Commands

```bash
pnpm install
pnpm build                    # static Pages bundle + typecheck (no Worker emitted to Pages)
pnpm preview                  # local combined preview in workerd, port 4173
pnpm exec wrangler deploy --dry-run   # validate API-only Worker bundle (no assets, ~19 KiB)

pnpm deploy:api               # build + wrangler deploy → API Worker
pnpm deploy:pages             # build + wrangler pages deploy dist/client --project-name knightscope --branch main
pnpm deploy                   # API Worker first, then Pages static frontend
```

The Pages project `knightscope` already exists (created once, with `--force`, to opt into the classic static Pages product instead of the CLI's default delegation to Workers). Future `pnpm deploy` runs do **not** use `--force`. Authentication is via `wrangler login` or `CLOUDFLARE_API_TOKEN` with Workers Scripts + Pages edit permissions. No bindings or extra Cloudflare resources are required.

### Live verification

- **https://knightscope.pages.dev** — `200 text/html` on `/`; deep links (`/review/...`, `/games`) return the SPA shell; CSP/COOP/COEP headers present; `crossOriginIsolated === true`; `loader.js`, WASM (`application/wasm`) and hashed bundles return `200`; live browser flow (landing → FEN Stockfish analysis → Chess.com username lookup via CORS API → PGN upload → full review → review page) passes with zero console/page errors.
- **https://knightscope.nahomdereje321.workers.dev** — `/` and static paths return JSON `404` (no static assets); `/api/health` returns `200`; `/api/chesscom/*` returns `200` with CORS for `https://knightscope.pages.dev` (`MISS` then `HIT` for the Cache API); preflight `OPTIONS` returns `204`; disallowed origins get no `Access-Control-Allow-Origin`; `favicon.svg` and engine WASM are not served by the Worker.
- **Build/tests** — `pnpm typecheck`, `pnpm test` (110 tests), `pnpm test:e2e` (20 tests against the local combined preview), `wrangler deploy --dry-run`, `pnpm deploy` (API Worker + Pages static deployment), and live post-deploy smoke tests all succeeded.

### Cross-origin isolation

Cloudflare Pages serves COOP/COEP on every document from `public/_headers`, so production is cross-origin isolated (`crossOriginIsolated === true`, `SharedArrayBuffer` available). If headers are stripped by a different host, the app detects the missing isolation and automatically loads the single-threaded Stockfish build. An end-to-end test serves `dist/client` from a plain static server with no COOP/COEP and confirms the single-threaded asset is used and analysis completes.

---

## Testing

### Unit, component, storage and Worker tests — `pnpm test` (110 tests)

- `tests/unit/fen-and-moves.test.ts` — strict FEN validation, castling/en passant/promotion, checkmate/stalemate, check square, UCI/PV conversion, board geometry, PGN export, Chess.com record conversion.
- `tests/unit/pgn-parser.test.ts` — multi-game splitting, standard headers, comments/clock annotations/variations preservation, mixed valid/invalid collections, SetUp/FEN, incomplete games, malformed/duplicate headers, long games, empty input.
- `tests/unit/classification.test.ts` — evaluation math, bounded eval bar, accuracy formula, forced moves, best/excellent/inaccuracy/mistake/blunder, missed win/opportunity, Great and Brilliant sacrifice cases, non-exaggeration in decided positions, stats, critical moments.
- `tests/unit/openings.test.ts` — bundled ECO book size, Opera Game, Najdorf, longest-prefix matching, header fallback, unknown.
- `tests/unit/storage.test.ts` — IndexedDB save/list/get/update semantics, analysis persistence, review tracking/last-opened timestamps, cascade deletion, clear all (fake-indexeddb).
- `tests/unit/engine-utils.test.ts` — UCI info parsing (cp, mate, bounds, terminal positions), UCI move parsing, presets/sanitising, effective threads, resume signature, graph data.
- `tests/unit/components.test.tsx` — `EvalBar` pending/value states, `MoveList` classifications and unclassified honest state, `Chessboard` click-to-move, illegal moves, checkmate overlay, promotion chooser.
- `tests/unit/coach.test.ts` & `tests/unit/coach-panel.test.tsx` — coach lessons for opening, strong moves, blunders, tactical cues, variations and game notes; reveal-answer interaction.
- `tests/unit/playback-sounds.test.ts` — playback speed timing/sanitising and move sound classification (move, capture, castle, check, promotion, checkmate).
- `tests/unit/chesscom-cache.test.ts` — username cache retention, replacement when another player is searched, sessionStorage persistence and corrupted-entry handling.
- `tests/unit/orientation.test.ts` — default bottom-side orientation for the analyzed player.
- `tests/unit/bot-coach.test.ts` — bot strength profiles, move-sequence formatting, blunder roasts, missed-win/checkmate explanations and good-move praise.
- `tests/unit/coach-speech.test.ts` — speech text building, browser speechSynthesis voice selection, play/stop behavior and unsupported-browser fallback.
- `tests/worker/chesscom-api.test.ts` — health, methods/routes, player/archives/games normalization, validation, encoded path attempts, 404/429/500/502/504 mappings, headers, SSRF-resistant fixed URLs, Cache API HIT/MISS behavior, CORS preflight/allow-list/wildcard/error-response behavior.

### Browser end-to-end tests — `pnpm test:e2e` (20 tests)

Playwright runs against `pnpm run preview` (local combined workerd preview, real API handler, real WASM) at a desktop viewport and a 390×844 touch-enabled mobile viewport. The suite uses a local Chromium when available (`PLAYWRIGHT_CHROMIUM_EXECUTABLE` overrides it). The deployed Pages + API Worker split is additionally verified with live smoke checks.

- Real single-threaded Stockfish Worker: UCI handshake, MultiPV 1–3, depth ≥ 8, score lines, mate-0 checkmate, `bestmove (none)`, `stop` cancellation latency.
- Real multi-threaded Stockfish Worker: cross-origin isolation, `SharedArrayBuffer`, Threads option max > 1, two threads, MultiPV 2, depth ≥ 8.
- Automatic single-threaded fallback served from a plain static server without COOP/COEP.
- FEN Studio: live evaluation, mate-in-one sample, play mating move, line restore, illegal FENs, side-not-to-move check, board editor placement/move, editor validation, custom position evaluation, clipboard FEN.
- PGN multi-game upload: two valid + one broken game, error report, batch queue auto-advancing between games, both analyses completed locally, library cards; separate check that navigating away mid-batch keeps analyses running in the background and updates the Reviewed games shelf.
- Pasted PGN → full local review → reload persistence → checkmate navigation → move insight → alternative variation + undo/redo + back to game → annotations + keyboard navigation + settings dialog.
- Full review page: graph/board/move-list synchronization, critical-moment cards, report HTML download, PGN download, documented methodology; practice mode: hidden solution, Stockfish-evaluated failed attempt, retry, solved score, persistence, next position; library details/export/delete.
- Chess.com integration against the live public API via the Worker: player profile, archives, games, filters, opponent search, selecting a game, starting analysis, stopping mid-run, saved partial progress, and invalid-username UI validation.
- Landing page content, lazy engine check (zero engine requests before starting analysis), interactive Opera Game study to checkmate, interactive sample graph, FAQ; mobile landing + mobile workspace (no horizontal overflow, board-first layout, engine/review tabs, sticky section navigation).
- Coach play arena: play a move against the local bot, receive coach feedback, wait for the bot reply, start a new game and switch to playing Black with an automatic bot opening move.
- First-paint loader: delays the entry JS bundle, confirms the branded `#initial-loader` is visible with status semantics, then releases the bundle and confirms the loader is removed once the landing page mounts.

```bash
pnpm test          # unit / component / storage / Worker
pnpm test:e2e      # production preview + real browser coverage
pnpm test:all
```

No external network is needed for unit tests. The Chess.com browser test uses the live public API; if you are offline, run the other E2E files individually (`pnpm exec playwright test tests/e2e/analysis-flow.spec.ts ...`).

---

## Project structure

```
.
├── public/
│   ├── _headers, _redirects, favicon.svg, theme-init.js, loader.js
│   ├── engines/stockfish/        # Stockfish 19 Lite WASM builds + license
│   └── pieces/                   # Cburnett SVG piece set
├── scripts/
│   ├── sync-engines.mjs          # copies Stockfish builds from node_modules
│   └── build-openings.mjs        # TSV → compact UCI opening map
├── src/
│   ├── app.tsx, main.tsx, worker.ts (API-only), worker.local.ts (dev/preview only)
│   ├── components/{analysis,chessboard,evaluation,layout,theme,ui,brand}/
│   ├── features/{chesscom,engine,fen,game-analysis,game-review,landing,openings,pgn,settings}/
│   ├── lib/{api,chess,storage,download.ts,hash.ts,utils.ts,analysis-queue.ts}
│   ├── routes/                   # home, analyze, analysis, games, game-detail, review, practice, settings, not-found
│   ├── styles/index.css          # Tailwind v4 theme tokens, light/dark, board palettes
│   └── workers/chesscom.ts       # Cloudflare Worker API implementation
├── tests/{unit,worker,e2e}/
├── docs/{METHODOLOGY.md, ARCHITECTURE.md}
├── wrangler.jsonc (API Worker), wrangler.local.jsonc (local only), .env.pages
├── vite.config.ts, vitest.config.ts, playwright.config.ts, components.json
└── package.json, tsconfig*.json, pnpm-lock.yaml, pnpm-workspace.yaml
```

---

## Assets, licenses & attribution

- **Stockfish.js 19** (Lite WASM + NNUE) © Chess.com, LLC and contributors; GPLv3. License text is shipped at `public/engines/stockfish/COPYING.txt`. Source: <https://github.com/nmrugg/stockfish.js>.
- **chess.js 1.4** (BSD license) — rules, legal move generation, PGN parsing and FEN handling. Source: <https://github.com/jhlywa/chess.js>.
- **Lichess chess-openings** — CC0 ECO opening database, converted into `src/features/openings/openings.generated.json`; raw TSV files and CC0 text are kept in `src/features/openings/data/`. Source: <https://github.com/lichess-org/chess-openings>.
- **Cburnett chess pieces** by Colin Burnett (CC BY-SA), from Lichess `public/piece/cburnett` (SVG files in `public/pieces/`).
- **Fonts** — Fraunces, Manrope and JetBrains Mono via Fontsource variable packages (SIL Open Font License 1.1).
- **Chess.com Published Data API** — public player/archive/game endpoints. KnightScope is independent and not affiliated with Chess.com. Chess.com is a trademark of Chess.com, LLC.
- **shadcn/ui conventions + Radix UI primitives**, Tailwind CSS, Lucide icons, Recharts, Sonner.

---

## Honest limitations

- KnightScope ships **Stockfish 19 Lite** (NNUE, ~1.7 MB WASM) rather than the ~95 MB full network build, so the first analysis is fast and mobile-friendly. It is very strong for human game review, but deep engine matches and tablebase-perfect endgames may need longer searches or the full build.
- Move classifications and accuracy are transparent heuristics; a different depth/time or engine can change a label near a threshold. They are not official Chess.com metrics.
- Interactive board analysis is always single-threaded. Full-game review uses multi-threading only when the browser is cross-origin isolated and supports SharedArrayBuffer; otherwise it runs the single-threaded build automatically.
- Practice positions come from mistake-level moves (or clear inaccuracies if there are none). The trainer accepts the top move or any move within 35 centipawns of the engine's evaluation at the configured live depth/time; a longer search may reveal an even better resource.
- Batch reviews run sequentially in the current tab and advance automatically; closing the tab stops the queue (partial positions are saved per game).
- The opening book identifies named prefixes from the Lichess ECO dataset; uncommon transpositions or unnamed lines fall back to PGN headers or “Unknown opening”.
- The FEN editor sets the en-passant field to `-`; paste a full FEN if you need an en-passant target square.
- Chess.com username lookups require internet access and depend on the public API being reachable; PGN and FEN analysis remain fully local.

## Releases

Android release APKs are built, signed, minified with R8 and attached to GitHub Releases automatically when a version tag is pushed:

```bash
git tag v1.0.0
git push origin v1.0.0
```

The workflow lives at `.github/workflows/android-release.yml` and uses the repository signing secrets documented in [`android/README.md`](android/README.md).
