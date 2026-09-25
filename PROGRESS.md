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
| A | Voice & UX | Steps 1, 2, 4 built | `main` | Everything in "What is built" below is in main and on Vercel. Next: phone test |
| B | Camera | Washing only for garments with a stain (for A) | `b/care-stained-only` | Built, all checks pass (189 api, 236 web tests), not yet heard on a phone. Camera preview and garment categories (contract v0.16) merged into main. Camera work (Steps 1, 2) in main. Next: phone test with TalkBack, stain photos |
| C (same person as A and D, for now) | AI & stylist | Steps 1, 2 built | `main` | Claude Haiku 4.5 by default (Gemini by env), day rules with gaps, outfit harmony, garment condition, stain cell, care plan in main. Next: a real run once the key is in Vercel |
| D (same person as A) | Backend | Step 4 built | `main` | Contract v0.10 (8 endpoints) in main and on Vercel; `/api/health` names the deployed commit |

## What is built (2026-09-25, all in `main` and on Vercel)
The whole flow, in the order the user meets it. Not yet ticked in the Roadmap until the phone test.
- **Start and permission**: one full-screen button, TalkBack double tap; a spoken permission step before the
  browser asks once for camera and microphone; skipped when already allowed.
- **Occasion, mood and place**: "δουλειά, κάτι άνετο" (mood with the occasion); then "σε ποια πόλη θα είσαι
  σήμερα" for today's weather (Open-Meteo, no key, no location permission), "παράλειψη" skips it.
- **Filming**: rear camera, a short video with a guided scan (light, tilt, shake) and a live view from a fast
  model (garment count, cut off, overlap, blur) spoken while filming; up to 4 sharp frames are sent. The
  screen shows what the camera sees, for sighted people around, whenever the camera is on.
- **Analysis**: category, colour, pattern, formality, tactile cue, zone, stain level (possible or likely,
  never "clean"), wrinkled or inside out; the list is read grouped by category, "ναι" or "όχι".
- **Recommendation**: the model proposes, code decides: occasion formality, the unstained twin, the
  unwrinkled twin, known ids only; without the model, rules alone. Then the day: today's weather first, a
  layer for a cool evening, an umbrella for rain, and what the clothes cannot cover ("δεν βλέπω κάτι πιο
  επίσημο", "δεν βλέπω πανωφόρι") as `gaps`.
- **Finding each item**: zone, tactile cue and condition ("Ίσως θέλει σιδέρωμα"), then MediaPipe hand
  guidance on the phone ("πιο αριστερά" … "εκεί είναι").
- **Commands from any step**: "επανάλαβε", "βοήθεια", "τέλος", "πιο αργά" / "πιο γρήγορα" (kept), "σταμάτα",
  "βρες …" / "πού είναι …", vibration next to the earcons.
- **Care label**: "ετικέτα": close-up, washing temperature and care symbols spoken, back where it was said.
- **Stain pointing**: "βρες τον λεκέ": hand to the garment, a close-up with a 5 by 5 grid, the model names
  the cell once, then the fingertip is guided there with a quickening beep, and the tip is spoken.
- **Washing instructions**: after the outfit, or on "πώς τα πλένω" / "πλυντήριο", only for the garments with a
  stain: how many washes, each load (colour group, temperature, detergent, garments), what stays out of the
  machine, stain advice, ironing. With no stain seen, nothing about washing.
- **A person helps**: "θέλω άνθρωπο", or after the second miss (an "όχι" to the list, or no clothes seen):
  a fresh video call link sent with the phone's share menu to someone the user chooses.
- **Shopping ideas (Step 4, B2B)**: after the last item, only if something was missing today, or on
  "αγορές": one partner offer per gap, cheapest first, at most three, with a disclosure first; never changes
  the outfit. Four example partners (`demo`) until real ones sign.
- **Profile, opt-in**: "θυμήσου με" keeps on the phone only counts of kinds of clothes and of gaps (never
  images or words); recurring gaps go to the shopping ideas; "ξέχασέ με" deletes it.
- **Session end**: "τέλος", the last step or 10 minutes idle wipes everything but the speech rate and the
  profile switch. Screen kept on during a session.
- **Backend** (`api/`): 8 endpoints (analyze, recommend, care-label, live, stain, care, shop, health), one
  Pydantic contract (v0.10), `MOCK=1` fixtures, typed errors, logs with timings and codes only. Gemini only
  (`gemini-3.8-flash`, fallback `gemini-3.5-flash`, live `gemini-3.5-flash-lite`), one retry after a short
  wait with time kept for the fallback. Stain eval (`ai.eval_stain`) and COCO export for our own detector.
- **Quality and deploy**: `python scripts/check.py` (130 api, 200 web tests, text rules), edit hooks, two
  Vercel projects deploying the owner's commits from `main`.

## Next up (in order, each one unblocks others)
1. All: test on the phone with TalkBack: the permission dialog, filming, the list, the day's weather, finding
   items, "ετικέτα", "βρες τον λεκέ", "πώς τα πλένω", the call, shopping ideas, "θυμήσου με". Then tick.
2. A, C, D: review and merge `b/garment-categories` (contract v0.15, 22 garment categories), then film
   sweaters, shorts, coats and accessories in the phone test.
3. B, C: label 30 or more close-ups of our own stained (and clean) clothes on the dataset page, run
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
- [ ] Care and laundry (C, A): after the outfit, every garment one by one with where it is, temperature,
  detergent, colour group and ironing, stain treatment with whether to rub it and "βρες τον λεκέ", then the
  machine loads (whites never with darks). Built on `c/care-plan` and `a/care-walkthrough`; not tested on a
  phone or with a real key. When Step 1 reads the care label, the label must override the model's guess.
- [ ] Live detection + framing hints: the "perfect photo" (B). Started early with a fast LLM on `b/live-mode`. Ultralytics YOLOE / YOLO-World, frames over
  WebSocket; brings back `bbox`, filled by the detector, never by the LLM
- [ ] Wrinkled → "θέλει σιδέρωμα"; inside-out via seams (C). Brings back `Garment.condition`. In main, not tested on real photos
- [ ] Own dataset (Roboflow, our flat-lay photos) + fine-tune (B). Started: `ml/stain_detector.ipynb` trains a
  MediaPipe stain detector in Colab on the CC0 Fabric Stain Dataset (plus our close-ups when we have them); the app
  tries it before the model in stain pointing once `stain_detector.tflite` is hosted. Next: run it, host the file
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
- Provider: Claude Haiku 4.5 is the default since 2026-09-25 (`ANTHROPIC_API_KEY` in the Vercel dashboard).
  Gemini stays as `LLM_PROVIDER=gemini`; its free tier is Unpaid Services, not allowed for EEA users.
- Hosting our own models: the hand model now loads from Google's URL, and the stain detector will be a
  `.tflite` that `scripts/guard_paths.py` keeps out of the repo. Our own URL, or allow it in `web/public/models/`?
- Handwritten notes: "wrinkled / needs ironing" and "inside-out / seams" were read with some doubt, and
  "Μαζί όλα και…" was unreadable. Clarify and fix the Roadmap.
- A: a tap takes the photo in CAPTURE and moves to the next item in LOCATE, so voice commands there need
  press-and-hold. Check that TalkBack's double-tap-and-hold triggers it.
