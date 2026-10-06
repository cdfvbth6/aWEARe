# aWEARe: plan and progress

Who is working on what, what is next and what is left. Loaded into every Claude session via CLAUDE.md,
so keep it short: history goes to CHANGELOG.md.

## How to update
- **Status board**: update your row when you start a task, open a PR or merge.
- **Roadmap**: tick a box only when it meets the definition of done in CLAUDE.md.
- **Open questions**: add anything that needs a team decision. Once decided, delete it here and add it to
  the Decision log in CLAUDE.md.
- Every change also gets one line in CHANGELOG.md (use `/progress` in Claude Code).

## Status board (updated 2026-10-06)
| Role | Area | Current task | Branch | State |
|---|---|---|---|---|
| A | Voice & UX | Steps 1, 2 built | `main` | Everything in "What is built" below is in main and on Vercel. Next: phone test with TalkBack |
| B | Camera | Accuracy experiment written up (for C) | `b/eval-scenes` | Holes and tears (v0.23) and the live view fix are in main. First accuracy run on main's api (`ml/eval_scenes/README.md`): kinds 98%, stains 78% (the misses on grey or shiny fabric), holes 1 in 6, stain cells 14/14, care labels 6/6. Next: holes and stains on grey in the analysis prompt, then the experiment again; weather and mood (`b/weather-mood`); phone test with TalkBack |
| C (same person as A and D, for now) | AI & stylist | The demo's settings back: 3 garments a photo, 2 photos, the stain found at once (4 s after the direction), Athens's weather | `main` | Gemini 3.8 Flash (paid key, in Vercel and `start.cmd`), garments told apart by their parts, stains, holes, ironing, outfit rules. The on-device version is set aside (not in the code; `aWEARe-on-device.txt` and the branch `c/on-device`). Next: our own photos of stained and creased clothes, `eval.py` and `eval_stain` |
| D (same person as A) | Backend | Step 1 built | `main` | Contract v0.23 (7 endpoints) in main and on Vercel (only `main` deploys); `start.cmd` for the computer |

## What is built (2026-09-26, all in `main` and on Vercel)
The whole flow, in the order the user meets it. Not yet ticked in the Roadmap until the phone test.
- **Start and permission**: one full-screen button, TalkBack double tap; a spoken permission step before the
  browser asks once for camera and microphone; skipped when already allowed.
- **Occasion, mood and place**: "δουλειά, κάτι άνετο" (mood with the occasion); then "σε ποια πόλη πας
  σήμερα" for today's weather (Open-Meteo, no key, no location permission), "παράλειψη" skips it; with no
  city, or one not found, Athens's weather, said with its name (the demo).
- **Filming**: rear camera, a short video with a guided scan (light, tilt, shake) and a live view from a fast
  model that names each garment as it comes into view and checks the framing; the front only (the back is off
  for now, `BACK_SIDE`). After the list, "Έχεις κι άλλα ρούχα;": a second photo, analysed on its own, and the
  outfit chosen from both. Our MediaPipe stain detector marks the first photo on the phone. The screen shows what
  the camera sees, for sighted people around.
- **Analysis** (Gemini 3.8 Flash): the parts that tell a garment apart first (hood, front opening, collar,
  lapels, knit, denim, leg length), then category, colour, pattern, fabric, formality, tactile cue, zone,
  stain level (possible or likely, never "clean"; every stain looked at again, zoomed in, before it is said),
  holes and tears, wrinkled or inside out. The list is read one by one, one short sentence each, with the side
  ("αριστερά", "στο κέντρο", "δεξιά") and every flaw at once, then straight on: "Έχεις κι άλλα ρούχα;", or after
  the second photo the outfit ("από την αρχή" films a wrong list again).
- **Recommendation**: the model proposes, code decides: occasion, the undamaged and unstained twin, the one
  that needs no ironing, one per category, no clash, known ids only; without the model, rules alone. "Διάλεξε
  το πουλόβερ αριστερά, το τζιν στο κέντρο και τα παπούτσια δεξιά.", then each chosen garment's flaw. Then the
  day: today's weather, a layer for a cool evening, an umbrella for rain, and what the clothes cannot cover.
- **After the outfit**: every stain of both photos, one at a time: where it is, then the hand guided onto a zone
  around the stain (as "βρες τον λεκέ" below); found, or a tap, "That is it" and on by itself: the washing said at
  once, then "Have a great day!" (straight there with no stain).
- **Commands from any step**: "επανάληψη" (heard even in a noisy room), "βοήθεια", "τέλος", "πιο αργά" / "πιο
  γρήγορα", "σταμάτα", "βρες …" / "πού είναι …", "ετικέτα", "πλύσιμο", "θέλω άνθρωπο"; vibration next to the
  earcons. A noisy recording goes on with what was heard.
- **Care label**: "ετικέτα": close-up, washing temperature and care symbols spoken, back where it was said.
- **Stain pointing**: "βρες τον λεκέ": where it is, a close-up (one camera session), Gemini names a cell of a 5 by
  5 grid; then the hand is guided to a zone around it (the fingertip or the palm, a tremor forgiven) with a
  quickening beep, and the tip is spoken; a tap while pointing counts as found. For the demo (`STAIN_ONCE`) it is
  tried once and "Πιο αριστερά." always comes before "Εκεί είναι", also when it did not work (no stain seen, no hand
  in time, a failure): it hides a failure, so turn it off after the demo.
- **Washing instructions**: asked for with the outfit, said at once after the stain, in few words, only for the
  garments with a stain: temperature, colour group, detergent, ironing, stain advice, and the loads with several.
- **A person helps**: "θέλω άνθρωπο", or after the second miss (an "όχι" to the list, or no clothes seen):
  a fresh video call link sent with the phone's share menu to someone the user chooses.
- **Session end**: "τέλος", the last step or 10 minutes idle wipes everything but the speech rate.
- **Backend** (`api/`): 7 endpoints (analyze, recommend, care-label, live, stain, care, health), contract
  v0.23, typed errors (any failure is said as "Δεν υπάρχει σύνδεση."), logs with timings and codes only, no
  sample answers. Gemini only (`gemini-3.8-flash`, fallback `gemini-3.7-flash`, live `gemini-3.5-flash-lite`).
  Version 2 (`start-v2.cmd`): api4.ai's garment detector as a second opinion.
- **Quality and deploy**: `python scripts/check.py` (206 api, 272 web tests, text rules), edit hooks; Vercel
  deploys only `main` (web and api); `start.cmd` runs the whole app on a computer.

## Next up (in order, each one unblocks others)
1. All: test on the phone with TalkBack, in English, with any clothes in one or more photos: the permission dialog, filming, the list, the
   day's weather, finding items, "ετικέτα", "βρες τον λεκέ", "πλύσιμο", the call. Then tick.
2. B, C: photos of our own stained, creased and holed clothes; run `python -m ai.eval` and
   `python -m ai.eval_stain`, then tune the stain thresholds and the second look (`ai/stain_check.py`).
3. C: try the live view at medium media resolution (half the cost) on real filming.

## Pending
- Stains (C): thresholds 0.5 / 0.7, effort, and `eval.py` on our own photos are parked until the team picks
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
- [ ] Care and laundry (C, A): after the outfit, every garment one by one with where it is, temperature,
  detergent, colour group and ironing, stain treatment with whether to rub it and "βρες τον λεκέ", then the
  machine loads (whites never with darks). Built on `c/care-plan` and `a/care-walkthrough`; not tested on a
  phone or with a real key. When Step 1 reads the care label, the label must override the model's guess.
- [ ] Live detection + framing hints: the "perfect photo" (B). Started early with a fast LLM on `b/live-mode`. Ultralytics YOLOE / YOLO-World, frames over
  WebSocket; brings back `bbox`, filled by the detector, never by the LLM
- [ ] Wrinkled → "θέλει σιδέρωμα"; inside-out via seams (C). Brings back `Garment.condition`. In main, not tested on real photos
- [ ] Own dataset (Roboflow, our flat-lay photos) + fine-tune (B). Started: `ml/stain_detector.ipynb` trains a
  MediaPipe stain detector in Colab on the CC0 Fabric Stain Dataset (plus our close-ups when we have them); the app
  tries it before the model in stain pointing: first model in `web/public/models/` (AP50 0.52). Next: phone test, our own close-ups
- [ ] Low confidence → offer a volunteer video call via Jitsi Meet iframe API (D, A). In main as a shared meet.jit.si link (the iframe ends after 5 min), offered on "θέλω άνθρωπο" or the second miss ("όχι" to the list, or no clothes seen); not tested on a phone
- [ ] Hand guidance to the chosen item: MediaPipe HandLandmarker, VIDEO mode, on-device (B). In main (zone level), not tested on a phone

**Step 3: Memory & native app (after the hackathon):** favorites, a note per garment, Capacitor app.
Opt-in and on-device only (IndexedDB or SQLite + image embeddings): store embeddings + text, never images;
deletable by voice.

**Step 4: Platform & business:**
Pitch only, don't build: chat, community, ordering clothes, ads,
volunteer network (Supabase). Needs accounts + DB, so it must be a separate opt-in product. Suggestions
from the user's own clothes must never be influenced by sponsored content.

## Open questions
- Provider: Gemini only since 2026-09-26. The key in Vercel must be a paid one (billing on): the free tier is
  Unpaid Services, which Google may use and which is not allowed for EEA users. Check it at `/api/health?ai=1`.
- Handwritten notes: "wrinkled / needs ironing" and "inside-out / seams" were read with some doubt, and
  "Μαζί όλα και…" was unreadable. Clarify and fix the Roadmap.
- A: a tap takes the photo in CAPTURE and moves to the next item in LOCATE, so voice commands there need
  press-and-hold. Check that TalkBack's double-tap-and-hold triggers it.
