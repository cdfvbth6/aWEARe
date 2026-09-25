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
| A | Voice & UX | Step 1: speech controls, voice search, mood | `a/step1-*` | Step 0 closed. Working on Step 1 |
| B | Camera | Step 1: care-label close-up | none yet | Step 0 closed: video capture with spoken guidance in main |
| C (same person as A and D, for now) | AI & stylist | Step 1: mood and care-label prompts | none yet | Step 0 closed except stains (see Pending) |
| D (same person as A) | Backend | Step 1: `/api/care-label` | none yet | Step 0 closed: Vercel live, aweare.vercel.app + aweare-api.vercel.app |

## Next up (in order, each one unblocks others)
1. B, C, D: "ετικέτα" from any step: close-up of the care label → symbols and wash temperature as codes → spoken.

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
- [ ] Weather + whole-day advice (D service, C prompt)
- [ ] Mood in the recommendation (A input, C prompt). In main: said with the occasion; tick after a real run with the API key
- [ ] Voice search "βρες μακρύ παντελόνι" → zone + tactile cue (A, C). In main (matched in the app, no model call); tick after the phone test
- [ ] Care-label symbols + wash temperature (B close-up mode, C prompt)
- [ ] "πιο αργά", "πιο γρήγορα", "σταμάτα", vibration (A). In main; tick after the phone test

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
- Handwritten notes: "wrinkled / needs ironing" and "inside-out / seams" were read with some doubt, and
  "Μαζί όλα και…" was unreadable. Clarify and fix the Roadmap.
- C and all: Gemini (`LLM_PROVIDER=gemini`, branch `c/gemini-provider`) runs the real AI for free, but on the
  free tier Google may use what we send to improve its products. Fine for our own test photos, not for real
  users. Which provider does the demo use?
