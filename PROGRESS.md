# aWEARe: plan and progress

The one place for the plan, who is working on what, what is left, and every change.
Read it before you start a task. Update it in the same PR as your change.

## How to update
- **Status board**: update your row when you start a task, open a PR or merge.
- **Roadmap**: tick a box only when it meets the definition of done in CLAUDE.md.
- **Changelog**: one line per change, appended at the end:
  `YYYY-MM-DD · role · branch · what changed and why`.
  If two branches both appended lines, keep both when you merge.
- **Open questions**: add anything that needs a team decision. Once decided, delete it here and add it to
  the Decision log in CLAUDE.md.

## Status board (updated 2026-09-25)
| Role | Area | Current task | Branch | State |
|---|---|---|---|---|
| A | Voice & UX | Step 0: tap-to-talk, STT/TTS, flow, "επανάλαβε" | `main` | In main. Talks to the real `MOCK=1` api (camera still stubbed). Next: phone test with TalkBack |
| B | Camera & CV | Step 0: capture, brightness check, JPEG | `b-camera` | Branch created, no commits yet |
| C | AI & stylist | Step 0: analyze prompt, stylist rules | none | Not started. The api answers 503 without `MOCK=1` until `api/ai/` exists |
| D (same person as A) | Backend | Step 0: scaffold, contract, MOCK mode, deploy | `d/api-mock` | Contract, fixtures, `MOCK=1` api, typed web client done; 9 api tests. Left: HTTPS deploy |

## Next up (in order, each one unblocks others)
1. C: `api/ai/llm.py` + analyze prompt + stylist rules, called from `analyze()` and `recommend()` in `api/main.py` when `MOCK` is off.
2. B: `capture()` in `web/src/camera/`, returning `CaptureResult` from `web/src/voice/deps.ts`; then swap `stubCapture` in `web/src/App.tsx`.
3. D: HTTPS deploy (Vercel for web with `VITE_API_URL`, Render or Railway for api with `MOCK=1` and `ALLOWED_ORIGINS`).
4. A: phone test with TalkBack on the deployed URL.

## Roadmap (current: Step 0)
**Step 0: Core loop (demo must-have)**
- [ ] Scaffold, Pydantic contract + fixtures, MOCK mode, HTTPS deploy (D)
- [ ] Tap-to-talk, STT/TTS, flow state machine, "επανάλαβε" (A)
- [ ] Capture, brightness check, JPEG compression (B)
- [ ] Analyze prompt (type, color, pattern, count, stains + tip); stylist with cleaner-duplicate rule (C)
- [ ] End-to-end on a phone, eyes-free, mocks off (all)

**Step 1: Context**
- [ ] Weather + whole-day advice (D service, C prompt)
- [ ] Mood in the recommendation (A input, C prompt)
- [ ] Voice search "βρες μακρύ παντελόνι" → position + tactile cue (A, C)
- [ ] Care-label symbols + wash temperature (B close-up mode, C prompt)
- [ ] "πιο αργά", "σταμάτα", vibration (A)

**Step 2: Real-time & reliability**
- [ ] Live detection + framing hints: the "perfect photo" (B)
- [ ] Wrinkled → "θέλει σιδέρωμα"; inside-out via seams (C)
- [ ] Own dataset + fine-tune (B)
- [ ] Low confidence → offer a volunteer video call via Jitsi (D, A)
- [ ] MediaPipe hand guidance to the chosen item (B)

**Step 3: Memory & native app (after the hackathon):** favorites, a note per garment, Capacitor app.
Opt-in and on-device only: store embeddings + text, never images; deletable by voice.

**Step 4: Platform & business (pitch only, don't build):** chat, community, ordering clothes, ads,
volunteer network. Needs accounts + DB, so it must be a separate opt-in product.

## Open questions
- Demo language (el-GR vs en-US) · LLM provider · YOLOE vs LLM-only counting · MediaPipe scope.
- Handwritten notes: "wrinkled / needs ironing" and "inside-out / seams" were read with some doubt, and
  "Μαζί όλα και…" was unreadable. Clarify and fix the Roadmap.
- A: a tap takes the photo in CAPTURE and moves to the next item in LOCATE, so voice commands there need
  press-and-hold. Check that TalkBack's double-tap-and-hold triggers it.

## Changelog
- 2026-09-25 · setup · `main` · Repo created with CLAUDE.md, README and .gitignore.
- 2026-09-25 · A for D · `d/web-scaffold` · Minimal Vite + React + TypeScript + vitest scaffold in `web/`, LF line endings via .gitattributes. Drafted by A to unblock the voice work; D to review.
- 2026-09-25 · A · `a/voice-flow` · Flow state machine, voice commands, el/en strings, 36 tests. Removed "έξοδος" from the end commands because it collided with the occasion "βραδινή έξοδος".
- 2026-09-25 · A · `a/voice-flow` · TTS, one-shot STT, WebAudio earcons, full-screen voice button. Camera and api are stubbed behind `VoiceDeps` until B and D land.
- 2026-09-25 · A · `a/voice-flow` · Replaced dash-line dividers in flow.ts comments (no double dashes rule).
- 2026-09-25 · docs · `docs/progress` · Added PROGRESS.md and moved the Roadmap and open questions here from CLAUDE.md. New CLAUDE.md rules: single source of truth, no bloat, log every change here, no double dashes.
- 2026-09-25 · A · `main` · Squash-merged `docs/progress`, `d/web-scaffold` and `a/voice-flow` into main at the team's request, before D's review of the scaffold.
- 2026-09-25 · D · `d/api-mock` · FastAPI api: Pydantic contract v0 (`api/models.py`), fixtures, `MOCK=1`, CORS from env, timing-only logs, 422 errors never echo the input, 9 tests. The same person now covers A and D.
- 2026-09-25 · D · `d/api-mock` · Web: `src/api/schema.ts` generated from the contract (`npm run gen:api`) and a typed client with a 30 s timeout. Voice now imports its types from `src/api` and its test data from `contracts/fixtures/` (one source each); analyze/recommend stubs removed. `frame_issues` and `warnings` made required, as in the contract.
- 2026-09-25 · D · `main` · Squash-merged `d/api-mock` into main.
- 2026-09-25 · D · `d/contract-v0.1` · Contract v0.1 from the improvements review: real enums (unknown category or pattern becomes `other`), no stored `count`, backend assigns ids in reading order (`assign_ids`), `zone` enum instead of `position`/`bbox`, `frame_issues` as codes, stain `level` instead of a float, typed `ApiError {code, retryable}` on every failure (incl. 413 for oversized bodies and 500 crashes), Step 1 and 2 fields removed. 19 api tests.
- 2026-09-25 · A · `d/contract-v0.1` · Voice speaks one phrase per frame issue and per failure code, zones translated in i18n, duplicate category list removed from i18n. Fixture rationale no longer claims an item is clean. 41 web tests.
- 2026-09-25 · A · `a/voice-hardening` · First tap now speaks without a second tap on mobile (no delay after cancel unless speech was playing); voice picked after `voiceschanged`; screen Wake Lock during a session; speech rate 1.1; own TTS is the only speech channel (`aria-live` off, decided in one constant). 43 web tests.
