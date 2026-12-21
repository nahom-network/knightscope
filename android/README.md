# KnightScope for Android

A native Kotlin / Jetpack Compose mobile app that carries the KnightScope concept — import games, analyze every move, review, practice mistakes and spar with a coach — with a phone-first design and an offline-first core.

## Highlights

- **Direct device → Chess.com fetching.** The app talks straight to the public Chess.com API (`https://api.chess.com/pub/player/...`) with OkHttp from the phone. There is **no KnightScope server, proxy or account** in between. Fetched profiles, archives and months are cached in Room, and when the network is unavailable the app falls back to that cache (`LoadOutcome.Cached`) so browsing still works offline.
- **Fully offline analysis.** The built-in **KnightScope Kotlin Engine** is a genuine on-device alpha-beta chess engine: iterative deepening, quiescence search, MVV-LVA / killer / history move ordering, piece-square evaluation, MultiPV root reporting and mate scores. It is written in pure Kotlin and needs no WASM, native libraries, network or cloud service. (It is not Stockfish — see `chess/ChessEngine.kt`.)
- **Complete chess rules.** `chess/ChessPosition.kt` implements legal move generation, castling, en passant, promotion, check/checkmate/stalemate, insufficient material, fifty-move rule, FEN, SAN, UCI and make/unmake. Verified with perft tests for the start position, Kiwipete and edge positions.
- **PGN import/export.** Multi-game PGN splitting, headers, comments/variation stripping, strict validation with per-game errors, custom starting FEN and canonical PGN export.
- **Game review pipeline.** Every position is evaluated once on-device, then every move is classified into Brilliant, Great, Best, Excellent, Good, Inaccuracy, Mistake, Blunder, Missed win, Missed opportunity or Forced, with accuracy, centipawn loss, win-probability drop, human explanations, critical moments and an opening from the bundled 3,800+ line ECO book.
- **Practice Your Mistakes.** Flagged mistakes become training positions. The engine grades each attempt; progress (solved / first-try) is persisted in Room.
- **Coach arena.** Play a bot at Beginner, Club or Strong level. Every player move is graded and answered with coaching feedback and the better line; coach feedback can be read aloud with Android TextToSpeech. Finished games can be saved to the local library.
- **FEN Studio.** Validate a FEN, evaluate up to three lines live, play out/undo variations on the board and save the position locally.
- **Local library & settings.** Room stores games, analyses, practice progress and Chess.com cache. DataStore stores theme, board palette, review preset, sound/voice and direct-import preferences. Compose UI has a distinct dark “Aurora” mobile identity with a light “Paper” theme, floating bottom dock, tactile cards and four board palettes.
- **No accounts, no uploads, no analytics.**

## Project layout

```
android/
├── settings.gradle.kts / build.gradle.kts / gradlew
├── app/build.gradle.kts
└── app/src/main/java/com/knightscope/mobile/
    ├── chess/                 Pure Kotlin domain: rules, engine, PGN, openings, classifier, analyzer
    │   ├── ChessPosition.kt   Legal moves, FEN, SAN, make/unmake, perft helper
    │   ├── ChessEngine.kt     Offline alpha-beta engine (MultiPV, mate scores, time limit)
    │   ├── PgnParser.kt       Multi-game PGN parser + PGN export in GameModels.kt
    │   ├── MoveClassifier.kt  Classification, accuracy, explanations
    │   ├── GameAnalyzer.kt    Progressive full-game review with checkpoints/resume
    │   └── OpeningBook.kt     Bundled ECO opening book loader
    ├── data/
    │   ├── remote/ChessComApi.kt      Direct HTTPS client to api.chess.com
    │   ├── local/AppDatabase.kt       Room entities, DAOs, database
    │   └── repo/Repositories.kt       Library/analysis/practice repos + cached Chess.com repo
    ├── viewmodel/             Home, Import, Analysis, Review, Practice, Coach view models
    └── ui/                    Compose theme, reusable components and screens
```

## Build & test

Requirements: JDK 17+ and the Android SDK with platform 35 and build-tools 35.

```bash
cd android
# local.properties must point at your Android SDK:
# sdk.dir=/path/to/Android/Sdk
./gradlew testDebugUnitTest      # JVM unit tests (chess, engine, PGN, analysis, Chess.com API/cache)
./gradlew assembleDebug          # debug APK -> app/build/outputs/apk/debug/app-debug.apk
```

The repository's `android/local.properties` is intentionally ignored by git; create your own before building. No emulator or device is required for the unit tests; the tests use JUnit, coroutines-test and MockWebServer.

## Offline vs online behaviour

| Feature | Offline | Online |
| --- | --- | --- |
| Chess.com search / archives / games | Cached months remain browsable (offline banner) | Direct HTTPS calls to `api.chess.com` from the device |
| PGN import & FEN studio | Yes | Not required |
| Analysis, reviews, board exploration | Yes (built-in Kotlin engine) | Not required |
| Practice mistakes & Coach arena | Yes (engine + saved progress) | Not required |
| Library, settings, openings book | Yes (Room + DataStore + bundled asset) | Not required |

## Design notes

The mobile UI deliberately differs from the web app's desktop workspace: a dark ink-and-lime “Aurora” theme by default (with a warm paper light theme), a floating rounded bottom dock, large touch targets, drag-or-tap board interaction with legal move dots, an evaluation strip above the board, swipeable/scrubbable evaluation graph in review, speech narration in Coach mode, and a compact card-based flow instead of desktop tabs. The same domain and product concepts are preserved.

## Engine honesty note

The web app uses Stockfish 19 Lite WASM. On Android this project ships a self-contained pure-Kotlin search engine (`ChessEngine.kt`) so that analysis works on every device and ABI entirely offline with no downloaded binaries. It is a real engine (not scripted evaluations), but it is not Stockfish and its playing strength/depth is correspondingly modest. The engine preset labels and review depths reflect that.

## Releases (signed + minified on tag push)

The GitHub Actions workflow [`.github/workflows/android-release.yml`](../.github/workflows/android-release.yml) builds and publishes the Android APK whenever a version tag is pushed:

```bash
git tag v1.0.0
git push origin v1.0.0
```

What the workflow does:

1. Derives `versionName` from the tag (`v1.2.3` → `1.2.3`) and `versionCode` from semver (`10203`).
2. Decodes the release keystore from the `ANDROID_KEYSTORE_BASE64` repository secret.
3. Runs the unit tests and `:app:assembleRelease` with R8 minification, resource shrinking and signing enabled.
4. Verifies the APK with `apksigner` and checks that it is not debuggable and that the R8 mapping file exists.
5. Creates the GitHub Release for the tag with:
   - `KnightScope-vX.Y.Z.apk`
   - `KnightScope-vX.Y.Z.apk.sha256`
   - `KnightScope-vX.Y.Z-mapping.txt`

Required repository secrets (configured on the repository, never committed):

| Secret | Purpose |
| --- | --- |
| `ANDROID_KEYSTORE_BASE64` | Base64-encoded PKCS12/JKS release keystore |
| `ANDROID_KEYSTORE_PASSWORD` | Keystore password |
| `ANDROID_KEY_ALIAS` | Signing key alias |
| `ANDROID_KEY_PASSWORD` | Signing key password |

Pre-release tags such as `v1.1.0-beta.1` are published as GitHub pre-releases. Unsigned builds can still be reproduced locally with `./gradlew :app:assembleRelease` when the signing environment variables are not set.
