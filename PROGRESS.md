# aWEARe: plan and progress

Who is working on what, what is next and what is left. Loaded into every Claude session via CLAUDE.md,
so keep it short: history goes to CHANGELOG.md.

## How to update
- **Status board**: update your row when you start a task, open a PR or merge.
- **Roadmap**: tick a box only when it meets the definition of done in CLAUDE.md.
- **Open questions**: add anything that needs a team decision. Once decided, delete it here and add it to
  the Decision log in CLAUDE.md.
- Every change also gets one line in CHANGELOG.md (use `/progress` in Claude Code).

## Status board (updated 2026-09-25)
| Role | Area | Current task | Branch | State |
|---|---|---|---|---|
| A | Voice & UX | Step 0: tap-to-talk, STT/TTS, flow, "επανάλαβε" | `main` | In main, talks to the `MOCK=1` api. Next: phone test with TalkBack |
| B | Camera | Step 0: capture, brightness check, JPEG | `b-camera` | Uncommitted: `capture()` wired in `App.tsx` (light check, sharpest of 5 frames, 1280 px / 0.85 JPEG, the flow's codes). Also on the branch, not used by the flow yet: guided scan, `takePhoto()`, torch, dev page. Not tested on a phone |
| C (same person as A and D, for now) | AI & stylist | Step 0: analyze prompt, stylist rules | `c/ai-core` | In progress |
| D (same person as A) | Backend | Step 0: scaffold, contract, MOCK mode, deploy | `main` | Contract v0.1, typed errors, check script and hooks in main. Left: HTTPS deploy |

## Next up (in order, each one unblocks others)
1. C: `api/ai/llm.py`, analyze prompt, `stylist.py`, called from `analyze()` and `recommend()` in `api/main.py` when `MOCK` is off.
2. B: test `capture()` on the phone (the app with `MOCK=1`, and `web/src/camera/dev/` to calibrate), then open
   the PR from `b-camera`.
3. D: HTTPS deploy (Vercel for web with `VITE_API_URL`, Render or Railway for api with `MOCK=1` and `ALLOWED_ORIGINS`).
4. A: phone test with TalkBack on the deployed URL.

## Roadmap (current: Step 0)
**Step 0: Core loop (demo must-have)**
- [ ] Scaffold, Pydantic contract + fixtures, MOCK mode, HTTPS deploy (D)
- [ ] Tap-to-talk, STT/TTS, flow state machine, "επανάλαβε" (A)
- [ ] Capture, brightness check, JPEG compression (B)
- [ ] Analyze prompt (type, color, pattern, count, stains + tip); stylist with the duplicate rule (C)
- [ ] End-to-end on a phone, eyes-free, mocks off (all)

**Step 1: Context**
- [ ] Weather + whole-day advice (D service, C prompt)
- [ ] Mood in the recommendation (A input, C prompt)
- [ ] Voice search "βρες μακρύ παντελόνι" → zone + tactile cue (A, C)
- [ ] Care-label symbols + wash temperature (B close-up mode, C prompt)
- [ ] "πιο αργά", "πιο γρήγορα", "σταμάτα", vibration (A)

**Step 2: Real-time & reliability**
- [ ] Live detection + framing hints: the "perfect photo" (B). Ultralytics YOLOE / YOLO-World, frames over
  WebSocket; brings back `bbox`, filled by the detector, never by the LLM
- [ ] Wrinkled → "θέλει σιδέρωμα"; inside-out via seams (C). Brings back `Garment.condition`
- [ ] Own dataset (Roboflow, our flat-lay photos) + fine-tune (B)
- [ ] Low confidence → offer a volunteer video call via Jitsi Meet iframe API (D, A)
- [ ] Hand guidance to the chosen item: MediaPipe HandLandmarker, VIDEO mode, on-device (B)

**Step 3: Memory & native app (after the hackathon):** favorites, a note per garment, Capacitor app.
Opt-in and on-device only (IndexedDB or SQLite + image embeddings): store embeddings + text, never images;
deletable by voice.

**Step 4: Platform & business (pitch only, don't build):** chat, community, ordering clothes, ads,
volunteer network (Supabase). Needs accounts + DB, so it must be a separate opt-in product. Suggestions
from the user's own clothes must never be influenced by sponsored content.

## Open questions
- Demo language (el-GR vs en-US) · LLM provider · YOLOE vs LLM-only counting · MediaPipe scope.
- Handwritten notes: "wrinkled / needs ironing" and "inside-out / seams" were read with some doubt, and
  "Μαζί όλα και…" was unreadable. Clarify and fix the Roadmap.
- A: a tap takes the photo in CAPTURE and moves to the next item in LOCATE, so voice commands there need
  press-and-hold. Check that TalkBack's double-tap-and-hold triggers it.
- B and A: guided scan. `startScan()` in `web/src/camera/scan.ts` guides while the phone is held over the
  clothes (brightness, tilt, shake), shoots by itself after 1 s of good frames and sends the sharpest of 5.
  The flow expects a tap and one `capture()`: agree whether auto-capture replaces the tap, and which codes the
  live hints use (`FrameIssue` has `too_dark` and `blurry`, nothing for tilt).
- A: `stubCapture` in `web/src/voice/devStubs.ts` is unused now that `App.tsx` calls B's `capture()`. Delete
  it, or keep it for testing without a camera.
