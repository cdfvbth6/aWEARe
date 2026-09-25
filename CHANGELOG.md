# Changelog

Append only, one line per change, newest at the end: `YYYY-MM-DD · role · branch · what changed and why`.
Git merges this file with `merge=union`, so parallel branches never conflict here. Not loaded into Claude's
context; read it when you need history.

- 2026-09-25 · setup · `main` · Repo created with CLAUDE.md, README and .gitignore.
- 2026-09-25 · A for D · `d/web-scaffold` · Minimal Vite + React + TypeScript + vitest scaffold in `web/`, LF line endings via .gitattributes. Drafted by A to unblock the voice work; D to review.
- 2026-09-25 · A · `a/voice-flow` · Flow state machine, voice commands, el/en strings, 36 tests. Removed "έξοδος" from the end commands because it collided with the occasion "βραδινή έξοδος".
- 2026-09-25 · A · `a/voice-flow` · TTS, one-shot STT, WebAudio earcons, full-screen voice button. Camera and api are stubbed behind `VoiceDeps` until B and D land.
- 2026-09-25 · A · `a/voice-flow` · Replaced dash-line dividers in flow.ts comments (no double dashes rule).
- 2026-09-25 · docs · `docs/progress` · Added PROGRESS.md and moved the Roadmap and open questions there from CLAUDE.md. New CLAUDE.md rules: single source of truth, no bloat, log every change, no double dashes.
- 2026-09-25 · A · `main` · Squash-merged `docs/progress`, `d/web-scaffold` and `a/voice-flow` into main at the team's request, before D's review of the scaffold.
- 2026-09-25 · D · `d/api-mock` · FastAPI api: Pydantic contract v0 (`api/models.py`), fixtures, `MOCK=1`, CORS from env, timing-only logs, 422 errors never echo the input, 9 tests. The same person now covers A and D.
- 2026-09-25 · D · `d/api-mock` · Web: `src/api/schema.ts` generated from the contract (`npm run gen:api`) and a typed client with a 30 s timeout. Voice now imports its types from `src/api` and its test data from `contracts/fixtures/` (one source each); analyze/recommend stubs removed. `frame_issues` and `warnings` made required, as in the contract.
- 2026-09-25 · D · `main` · Squash-merged `d/api-mock` into main.
- 2026-09-25 · D · `d/contract-v0.1` · Contract v0.1 from the improvements review: real enums (unknown category or pattern becomes `other`), no stored `count`, backend assigns ids in reading order (`assign_ids`), `zone` enum instead of `position`/`bbox`, `frame_issues` as codes, stain `level` instead of a float, typed `ApiError {code, retryable}` on every failure (incl. 413 for oversized bodies and 500 crashes), Step 1 and 2 fields removed. 19 api tests.
- 2026-09-25 · A · `d/contract-v0.1` · Voice speaks one phrase per frame issue and per failure code, zones translated in i18n, duplicate category list removed from i18n. Fixture rationale no longer claims an item is clean. 41 web tests.
- 2026-09-25 · A · `a/voice-hardening` · First tap now speaks without a second tap on mobile (no delay after cancel unless speech was playing); voice picked after `voiceschanged`; screen Wake Lock during a session; speech rate 1.1; own TTS is the only speech channel (`aria-live` off, decided in one constant). 43 web tests.
- 2026-09-25 · D · `d/tooling` · CLAUDE.md split by directory (voice, camera, api, api/ai); only three IMPORTANT rules left; ownership rule rewritten to match practice; Step 2 to 4 tools and the sponsored content rule moved to the Roadmap. PROGRESS.md imported into every session, history moved to CHANGELOG.md (`merge=union`).
- 2026-09-25 · D · `d/tooling` · `python scripts/check.py` (ruff, pytest, tsc, vitest, text rules); `scripts/check_file.py` enforces no em dashes or double hyphens, no Greek strings outside i18n, no "clean" claims; `scripts/guard_paths.py` refuses `.env` and model weights; both wired as Claude Code hooks. `api/logs.py` is the only log entry point, `print` banned by ruff. `/progress` and `/contract` commands.
- 2026-09-25 · D · `main` · Squash-merged `d/contract-v0.1`, `a/voice-hardening` and `d/tooling` into main. The same person takes C (AI) for now, since nobody has started it.
- 2026-09-25 · C · `c/ai-core` · AI layer: `llm.py` (Anthropic `claude-opus-5`, structured output from Pydantic, refusal fallback, one retry within 25 s, typed `AiError`), analyze prompt with stain score → level thresholds in `schemas.py`, Greek-only check on free text, image validated before any model call, `stylist.py` pure rules with a rules-only fallback, `eval.py` with stain precision and recall. `GarmentBase` split out of the contract without changing its shape. 48 api tests, all with a fake model.
- 2026-09-25 · C · `main` · Squash-merged `c/ai-core` into main.
- 2026-09-25 · D · `d/phone-https` · Deleted the branches already squashed into main. `npm run dev:phone` serves HTTPS on the local network with a self-signed certificate (`@vitejs/plugin-basic-ssl`), so the phone test with camera, mic and TalkBack needs no deploy or tunnel.
- 2026-09-25 · D · `d/vercel` · Vercel setup: `api/vercel.json` (maxDuration 30), `api/.python-version` 3.14, `web/vercel.json` proxying `/api/*` to the api project. Fixtures moved from `contracts/fixtures/` to `api/fixtures/` (an api project only bundles its own folder). Runtime and dev requirements split so pytest and ruff stay out of the deployed bundle.
