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
| A | Voice & UX | Step 0: tap-to-talk, STT/TTS, flow, "επανάλαβε" | `main` | In main. 36 tests pass, works in desktop Chrome with stubs. Next: phone test with TalkBack |
| B | Camera & CV | Step 0: capture, brightness check, JPEG | `b-camera` | Branch created, no commits yet |
| C | AI & stylist | Step 0: analyze prompt, stylist rules | none | Not started |
| D | Backend | Step 0: scaffold, contract, MOCK mode, deploy | `main` | Web scaffold (drafted by A) is in main without D's review. `api/` and the contract not started |

## Next up (in order, each one unblocks others)
1. D: review the web scaffold now in `main` (`web/`: package.json, vite.config.ts, tsconfig.json) and fix anything in a follow-up PR.
2. D: Pydantic contract, `contracts/fixtures/` and the `MOCK=1` api. Then A replaces the voice stubs with the api client.
3. B: `capture()` in `web/src/camera/`, returning `CaptureResult` from `web/src/voice/deps.ts`.
4. A: HTTPS tunnel and a phone test with TalkBack.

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
- A: TalkBack may read the `aria-live` mirror on top of our own TTS (double speech). Test on a phone; if it
  happens, set `LIVE_REGION` to `'off'` in `web/src/voice/VoiceScreen.tsx`.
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
