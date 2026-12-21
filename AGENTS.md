# Repository Agent Instructions

## Commit after every successful implementation

- After completing any feature, bug fix, or refactor, run the relevant verification first (`pnpm typecheck`, relevant unit/e2e tests, or the full `pnpm test` / `pnpm test:e2e` suite when practical).
- If verification passes, create a git commit before finishing. Do not leave successful implementation work uncommitted.
- If verification fails, do not commit the broken work; fix it first or report the failure clearly.

## Commit grouping and messages

- Group changes by logical implementation: one commit per feature or fix, with related code, styles, and tests staged together.
- Keep unrelated changes out of the same commit. If a task naturally contains multiple independent implementations, split them into separate commits.
- Use clear conventional commit messages, for example:
  - `feat(coach): add bot play arena with blunder feedback`
  - `feat(analysis): add playback speed and move sounds`
  - `fix(storage): preserve review timestamps in IndexedDB`
  - `test(chesscom): cover user game caching`
  - `docs: update README for coach mode`
- Stage files explicitly rather than blindly running `git add .` when the working tree contains unrelated edits.

## Guardrails

- Do not commit `node_modules/`, `dist/`, `.wrangler/`, test artifacts, or local secret files (`.dev.vars`, credentials, tokens).
- Do not amend or rewrite existing commits unless the user explicitly asks.
- After committing, check `git status` and report the commit hash and message to the user.
