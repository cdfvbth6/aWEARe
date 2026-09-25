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
| A | Voice & UX | Step 1, 2, 4 | `main` | Step 1 speech controls, call on misses, stain pointing merged, shopping ideas and the opt-in profile in main. Next: phone test |
| B | Camera | Step 1: care-label close-up | `main` | Live mode (a fast model checks the framing while filming), rear camera only, permission step and `captureCloseUp()` in main. Next: phone test with TalkBack |
| C (same person as A and D, for now) | AI & stylist | Step 1 done | `main` | Mood, care-label, live and weather prompts, and the weather rules, in main. Next: phone test with the key |
| D (same person as A) | Backend | Step 4 | `main` | Contract v0.9 (stain cell, gaps, `/api/shop` with example partners) in main and on Vercel |

## Next up (in order, each one unblocks others)
1. All: test on the phone with TalkBack and the API key: the permission dialog, live mode while filming, speech controls, "βρες", mood, "ετικέτα", the city and weather. Then tick the Step 1 boxes.
2. B, C: **PRIORITY** stain pointing (Step 2) is built: test it on the phone ("βρες τον λεκέ" after the list),
   then label 30 or more close-ups of our own stained (and clean) clothes on the dataset page, run
   `python -m ai.eval_stain` with a real key, and tune the grid, the effort and the moved threshold.

## Pending
- Stains (C): thresholds 0.35 / 0.7, effort, and `eval.py` on our own photos are parked until the team picks
  it up again. Stain detection keeps working with the current guesses.

## Roadmap (current: Step 1)
**Step 0: Core loop (demo must-have)**
- [x] Scaffold, Pydantic contract + fixtures, MOCK mode, HTTPS deploy (D)
- [x] Tap-to-talk, STT/TTS, flow state machine, "επανάλαβε" (A)
- [x] Capture, brightness check, JPEG compression (B)
- [x] Analyze prompt (type, color, pattern, count, stains + tip); stylist with the duplicate rule (C). Stain tuning: Pending
- [x] End-to-end on a phone, eyes-free, mocks off (all)

**Step 1: Context**
- [ ] Weather + whole-day advice (D service, C prompt). In main: the user says the city, Open-Meteo, jacket and umbrella rules; tick after the phone test
- [ ] Mood in the recommendation (A input, C prompt). In main: said with the occasion; tick after a real run with the API key
- [ ] Voice search "βρες μακρύ παντελόνι" → zone + tactile cue (A, C). In main (matched in the app, no model call); tick after the phone test
- [ ] Care-label symbols + wash temperature (B close-up mode, C prompt). In main: "ετικέτα" from any step; tick after the phone test
- [ ] "πιο αργά", "πιο γρήγορα", "σταμάτα", vibration (A). In main; tick after the phone test

**Step 2: Real-time & reliability**
- [ ] **PRIORITY, critical for the demo. Stain pointing (B, C):** the user points a finger and hears "πιο δεξιά",
  "πιο αριστερά", "πιο πάνω", "πιο κάτω" until it touches the stain, then the cleaning tip for that exact spot.
  Started by voice: "βρες τον λεκέ" or "βρες τον λεκέ στο γαλάζιο πουκάμισο". Two questions at every moment:
  where the finger is (MediaPipe, always) and where the stain is (Gemini once, now; our own model, later).
  1. Locate the stain once (about 3 s): close-up, the phone about a hand's width above the garment. The app
     draws a numbered 5 by 5 grid on the frame and asks Gemini which cell holds the stain: a cell code, never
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
- [ ] Live detection + framing hints: the "perfect photo" (B). Started early with a fast LLM on `b/live-mode`. Ultralytics YOLOE / YOLO-World, frames over
  WebSocket; brings back `bbox`, filled by the detector, never by the LLM
- [ ] Wrinkled → "θέλει σιδέρωμα"; inside-out via seams (C). Brings back `Garment.condition`. In main, not tested on real photos
- [ ] Own dataset (Roboflow, our flat-lay photos) + fine-tune (B)
- [ ] Low confidence → offer a volunteer video call via Jitsi Meet iframe API (D, A). In main as a shared meet.jit.si link (the iframe ends after 5 min), offered on "θέλω άνθρωπο" or the second miss ("όχι" to the list, or no clothes seen); not tested on a phone
- [ ] Hand guidance to the chosen item: MediaPipe HandLandmarker, VIDEO mode, on-device (B). In main (zone level), not tested on a phone

**Step 3: Memory & native app (after the hackathon):** favorites, a note per garment, Capacitor app.
- [ ] Opt-in profile on the phone ("θυμήσου με", "ξέχασέ με"): counts only (A). In main, asked for early; tick after the phone test
Opt-in and on-device only (IndexedDB or SQLite + image embeddings): store embeddings + text, never images;
deletable by voice.

**Step 4: Platform & business:**
- [ ] B2B shopping ideas for the day's gaps (occasion, weather, stain), from partner stores (D, A, C). In main
  with example partners (`demo`), asked for early; next: real partners and their feeds, then tick
Pitch only, don't build: chat, community, ordering clothes, ads,
volunteer network (Supabase). Needs accounts + DB, so it must be a separate opt-in product. Suggestions
from the user's own clothes must never be influenced by sponsored content.

## Open questions
- Gemini free tier, needs a team decision: the Gemini API terms allow only Paid Services for apps offered to
  users in the EEA (Greece included), the UK or Switzerland, and forbid personal information in Unpaid
  Services (which Google may use and have people review). The free tier is also served last under load: on
  2026-09-25 it answered 503, 504 and 429 for minutes on end (`model ...` lines in the Vercel logs). Billing
  on the same Google project keeps the key and fixes all three; until then, only the team's own test photos.
- Hosting our own models: the hand model now loads from Google's URL, and the stain detector will be a
  `.tflite` that `scripts/guard_paths.py` keeps out of the repo. Our own URL, or allow it in `web/public/models/`?
- Handwritten notes: "wrinkled / needs ironing" and "inside-out / seams" were read with some doubt, and
  "Μαζί όλα και…" was unreadable. Clarify and fix the Roadmap.
- A: a tap takes the photo in CAPTURE and moves to the next item in LOCATE, so voice commands there need
  press-and-hold. Check that TalkBack's double-tap-and-hold triggers it.
