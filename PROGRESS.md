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
| B | Camera | Step 0: capture, brightness check, JPEG | `b/live-mode` | Video capture (`b/video-scan`) plus live mode (`b/live-mode`): while filming, a fast model counts the garments and names what is cut off, and the shot waits for a clean frame. `check.py` passes (61 api, 87 web tests). Not tested on a phone, and the live model not yet with a real key |
| C (same person as A and D, for now) | AI & stylist | Step 0: analyze prompt, stylist rules | `main` | Analyze, recommend and stylist rules in main, tested with a fake model (48 api tests); `eval.py` ready. Next: a real run with an API key and our own photos |
| D (same person as A) | Backend | Step 0: scaffold, contract, MOCK mode, deploy | `d/contract-frames` | Contract v0.2 (analyze takes 1 to 4 video frames) on its branch, 53 api tests; `schema.ts` regenerated, `check.py` passes. Left: HTTPS deploy |

## Next up (in order, each one unblocks others)
1. C: first real run: set `ANTHROPIC_API_KEY`, run the api without `MOCK`, then take 15 to 30 photos of our own clothes with `labels.json` and run `python -m ai.eval`.
2. B and A: test `a/access-voice` (it carries `b/live-mode` and `b/rear-camera`) on the phone with TalkBack:
   the permission dialog is read, then filming, with `MOCK=1` and then with a real key (`npm run dev:phone`, and `web/src/camera/dev/` to calibrate `config.ts`). Then the PRs:
   `d/contract-frames`, `d/live-endpoint`, then `b/video-scan`, `b/live-mode`, `b/rear-camera`, `a/access-voice`.
3. D: paused until the team lifts it (CLAUDE.md > Deploy). Vercel deploy: create the two projects from CLAUDE.md > Deploy (api first, `MOCK=1`), then point `web/vercel.json` at the api URL if it is not `aweare-api.vercel.app`.
4. A: phone test with TalkBack now, without deploy: api with `MOCK=1`, then `npm run dev:phone` and open the Network URL on a phone on the same Wi-Fi.
5. B, C: **PRIORITY** stain pointing (Step 2) is built: test it on the phone ("βρες τον λεκέ" after the list),
   then label 30 or more close-ups of our own stained (and clean) clothes on the dataset page, run
   `python -m ai.eval_stain` with a real key, and tune the grid, the effort and the moved threshold.

## Roadmap (current: Step 0)
**Step 0: Core loop (demo must-have)**
- [ ] Scaffold, Pydantic contract + fixtures, MOCK mode, HTTPS deploy (D)
- [ ] Tap-to-talk, STT/TTS, flow state machine, "επανάλαβε" (A). Spoken permission step on `a/access-voice`
- [ ] Capture, brightness check, JPEG compression (B)
- [ ] Analyze prompt (type, color, pattern, count, stains + tip); stylist with the duplicate rule (C)
- [ ] End-to-end on a phone, eyes-free, mocks off (all)

**Step 1: Context**
- [ ] Weather + whole-day advice (D service, C prompt)
- [ ] Mood in the recommendation (A input, C prompt)
- [ ] Voice search "βρες μακρύ παντελόνι" → zone + tactile cue (A, C). Note: garment numbers ("το τρίτο", "λίστα", "πού ήμασταν")
  are on `a/garment-numbers`; a bare cardinal is deliberately not a number, so "βρες ένα τζιν" stays free
- [ ] Care-label symbols + wash temperature (B close-up mode, C prompt)
- [ ] "πιο αργά", "πιο γρήγορα", "σταμάτα", vibration (A)

**Step 2: Real-time & reliability**
- [ ] **PRIORITY, critical for the demo. Stain pointing (B, C):** the user points a finger and hears "πιο δεξιά",
  "πιο αριστερά", "πιο πάνω", "πιο κάτω" until it touches the stain, then the cleaning tip for that exact spot.
  Started by voice: "βρες τον λεκέ" or "βρες τον λεκέ στο γαλάζιο πουκάμισο". Two questions at every moment:
  where the finger is (MediaPipe, always) and where the stain is (Claude once, now; our own model, later).
  1. Locate the stain once (about 3 s): close-up, the phone about a hand's width above the garment. The app
     draws a numbered 5 by 5 grid on the frame and asks Claude which cell holds the stain: a cell code, never
     coordinates. The answer also gives the stain kind and the cleaning tip. A cell is about 3 cm on a sleeve.
  2. Guide in a loop, on the device, no model call: MediaPipe HandLandmarker follows the index fingertip
     against that cell; spoken directions plus a beep that quickens as it nears. If the phone moves (the
     gyroscope already measures it): "κράτα το κινητό σταθερό", and locate again if needed.
  3. Found: the fingertip reaches the cell, judged just before contact (the finger then hides the stain).
     The tip is spoken, hedged: "Μάλλον καφές. Ξέπλυνέ τον με κρύο νερό πριν το πλύσιμο." If the close-up
     shows no stain: "δεν βρίσκω τον λεκέ σε αυτή την εικόνα", never "it is clean".
  Later, after the demo: our own stain detector (MediaPipe Model Maker, a "stain" class trained on a few
  hundred photos of our clothes) replaces step 1 and finds the stain in every frame, on the device. Reuses
  `b/hand-guide`, the capture checks, and the close-up mode of Step 1.
  Status: steps 1 to 3 built on `c/stain-locate` (api) and `b/stain-pointing` (web), `MOCK=1` answers cell 8.
  Not tested on a phone or with a real key yet; the detector of our own is still to do.
  Data for both: the dataset page `web/src/camera/dev/stain.html` (`c/stain-dataset`) labels close-ups of
  our clothes; `python -m ai.eval_stain` measures step 1, `python -m ai.stain_dataset coco` exports them.
- [ ] Care and laundry (C, A): after the outfit, every garment one by one with where it is, temperature,
  detergent, colour group and ironing, stain treatment with whether to rub it and "βρες τον λεκέ", then the
  machine loads (whites never with darks). Built on `c/care-plan` and `a/care-walkthrough`; not tested on a
  phone or with a real key. When Step 1 reads the care label, the label must override the model's guess.
- [ ] Live detection + framing hints: the "perfect photo" (B). Started early with a fast LLM on `b/live-mode`. Ultralytics YOLOE / YOLO-World, frames over
  WebSocket; brings back `bbox`, filled by the detector, never by the LLM
- [ ] Wrinkled → "θέλει σιδέρωμα"; inside-out via seams (C). Brings back `Garment.condition`. Built on `c/garment-condition`, not tested on real photos
- [ ] Own dataset (Roboflow, our flat-lay photos) + fine-tune (B)
- [ ] Low confidence → offer a volunteer video call via Jitsi Meet iframe API (D, A). Built on `a/volunteer-call` as a shared meet.jit.si link (the iframe ends after 5 min), not tested on a phone
- [ ] Hand guidance to the chosen item: MediaPipe HandLandmarker, VIDEO mode, on-device (B). Built on `b/hand-guide` (zone level), not tested on a phone

**Step 3: Memory & native app (after the hackathon):** favorites, a note per garment, Capacitor app.
Opt-in and on-device only (IndexedDB or SQLite + image embeddings): store embeddings + text, never images;
deletable by voice.

**Step 4: Platform & business (pitch only, don't build):** chat, community, ordering clothes, ads,
volunteer network (Supabase). Needs accounts + DB, so it must be a separate opt-in product. Suggestions
from the user's own clothes must never be influenced by sponsored content.

## Open questions
- Demo language (el-GR vs en-US) · YOLOE vs LLM-only counting · MediaPipe scope.
- Hosting our own models: the hand model now loads from Google's URL, and the stain detector will be a
  `.tflite` that `scripts/guard_paths.py` keeps out of the repo. Our own URL, or allow it in `web/public/models/`?
- C: stain thresholds (0.35 / 0.7) and effort (analyze medium, recommend low) are guesses until `eval.py` has run on our photos.
- Handwritten notes: "wrinkled / needs ironing" and "inside-out / seams" were read with some doubt, and
  "Μαζί όλα και…" was unreadable. Clarify and fix the Roadmap.
- A: a tap takes the photo in CAPTURE and moves to the next item in LOCATE, so voice commands there need
  press-and-hold. Check that TalkBack's double-tap-and-hold triggers it.
