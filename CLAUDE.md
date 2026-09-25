# aWEARe — CLAUDE.md

<!--
Notes for humans (block-level HTML comments are stripped before Claude reads this file, so they cost no context):
- Everything tagged [PROVISIONAL] can change. When a decision changes, update the Decision log at the bottom.
- Keep this file under ~200 lines. Once code exists, trim what Claude can read from the code
  (layout, dependency lists) and keep rules, pitfalls and rationale.
- Each teammate adds a git-ignored CLAUDE.local.md with one line, e.g. "My role: A (Voice & UX)".
- From the handwritten notes: "wrinkled / needs ironing" and "inside-out / seams" were read with some doubt,
  and "Μαζί όλα και…" was unreadable. Clarify and edit the Roadmap.
-->

## What we're building
aWEARe is a voice-first AI stylist for blind and visually impaired people. The user says the occasion and
lays clothes on a surface. The app photographs them, identifies and counts them, checks for stains, confirms
by voice, recommends an outfit with a short rationale (preferring the cleaner of two similar items) and helps
the user find each item by position and touch. Nothing is kept between sessions.
Built by a team of 4 at Open Hackathon Athens: a reliable demo beats extra features.

## Before every task
- Read the teammate's role (A/B/C/D) from CLAUDE.local.md. If it's missing, ask before editing.
- Edit only that role's area (see Layout); D may touch everything during the Step 0 scaffold.
  If another area needs a change, say so and propose it instead of making it.
- Prioritize the lowest unfinished Step in the Roadmap; work on later Steps only when asked.
- For changes spanning more than one file, propose a short plan first.
- If a [PROVISIONAL] choice looks wrong, raise it; don't switch silently.

## Golden rules (IMPORTANT)
1. Eyes-free: everything works without looking at the screen. Every state change is spoken or has an earcon.
2. Zero retention: no database, no accounts, no analytics SDKs. Never write user images or transcripts
   to disk or logs. (Test fixtures of our own clothes are fine.)
3. Never silent for more than 2 s: speak progress ("Αναλύω τα ρούχα…") or play an earcon.
4. Short speech: max 2 sentences per utterance; details only when the user asks.
5. Honest uncertainty: below the confidence threshold say "πιθανός λεκές"; never present guesses as facts.
6. Hard rules live in code, not prompts: cleaner-duplicate choice, stained-item filter, id validation.
7. API keys only in backend env vars: never in `web/`, never committed. Keep `.env.example` current.
8. The contract (`api/models.py` + `contracts/fixtures/`) is shared: change it only in its own PR,
   and regenerate the web types and update the fixtures in that same PR.
9. Suggestions from the user's own clothes must never be influenced by sponsored content (future Steps).

## Layout & ownership
```
contracts/fixtures/   mock responses served when MOCK=1               → D
web/                  React + Vite + TypeScript
  src/voice/          STT, TTS, commands, flow state machine          → A
  src/i18n/           ALL user-facing strings (el, en)                → A
  src/camera/         capture, brightness, framing, MediaPipe         → B
  src/api/            generated types + typed client                  → D
api/                  FastAPI, Python 3.11+
  main.py, models.py  routes, MOCK mode, Pydantic contract            → D
  services/           weather and other external APIs                 → D
  ai/                 LLM adapter, prompts/, stylist rules, eval.py   → C
  cv/                 live detection, YOLO (Step 2)                   → B
```
With 3 people: C also owns D's backend, B owns deploy.

## Stack [PROVISIONAL]
| Area | Choice | Step |
|---|---|---|
| Frontend | React + Vite + TypeScript in the phone browser (demo: Android + Chrome) | 0 |
| Speech | Web Speech API (SpeechRecognition) + speechSynthesis, lang from config | 0 |
| Backend | FastAPI, Pydantic v2, httpx | 0 |
| Vision LLM | One multimodal LLM behind `api/ai/llm.py`; env `LLM_PROVIDER`, `LLM_MODEL` | 0 |
| Types | Pydantic is the source of truth; `openapi-typescript` generates `web/src/api/schema.ts` | 0 |
| Deploy | Vercel (web), Render or Railway (api). Camera and mic need HTTPS | 0 |
| Weather | Open-Meteo (no API key) + browser Geolocation | 1 |
| Haptics | Vibration API: Android only, feature-detect | 1 |
| Live detection | Ultralytics YOLOE / YOLO-World (open vocabulary), fine-tune later; frames over WebSocket | 2 |
| Hand guidance | MediaPipe `@mediapipe/tasks-vision` HandLandmarker, VIDEO mode, on-device | 2 |
| Dataset | Roboflow to annotate our own flat-lay photos | 2 |
| Volunteer call | Jitsi Meet iframe API | 2 |
| Native app | Capacitor around the same web app | 3 |
| On-device memory | IndexedDB or SQLite + image embeddings (MediaPipe ImageEmbedder or CLIP) | 3 |
| Platform | Supabase (Postgres + Auth). Do NOT build during the hackathon | 4 |

## App flow (`web/src/voice/flow.ts`, useReducer; XState only if it gets complex)
IDLE → ASK_OCCASION → CAPTURE → ANALYZING → CONFIRM → RECOMMEND → LOCATE → DONE
- CAPTURE: check brightness before the shot; if too dark, speak a hint and don't send.
- CONFIRM: read the inventory grouped by category; "ναι" continues, "όχι" re-captures.
- LOCATE: per item, position + tactile cue: "Το γαλάζιο πουκάμισο, πάνω αριστερά, με κουμπάκια στον γιακά."
- DONE: wipe all session state. Same on "τέλος" and after 10 min idle [PROVISIONAL].
- Commands in every state: "επανάλαβε", "βοήθεια", "τέλος" (Step 0); "πιο αργά", "σταμάτα", "βρες …" (Step 1).

## API contract v0 [PROVISIONAL]
- `POST /api/analyze` `{image_b64, lang}` → `Inventory`
- `POST /api/recommend` `{occasion, mood?, weather?, inventory, lang}` → `Recommendation`
- `GET /api/weather?lat=&lon=` → `{now_c, min_c, max_c, evening_c, rain_prob}` (Step 1)
- `POST /api/care-label` `{image_b64, lang}` → `{symbols, wash_temp_c?, spoken}` (Step 1)
- `GET /api/health`. With `MOCK=1` every endpoint returns `contracts/fixtures/`, so web never waits for AI.
```ts
type Garment = {
  id: string;                    // "g1", "g2"… stable within one session
  category: string;              // enum: shirt | tshirt | trousers | jeans | jacket | dress | skirt | shoes | other
  color: string;                 // free text: "navy blue"
  pattern: string;               // enum: solid | striped | checked | printed | other
  formality: 1 | 2 | 3 | 4 | 5;  // 1 home/gym … 5 formal
  tactile_cue: string;           // what the hand can feel: "buttons on the collar", "zipper", "knitted"
  position: { label: string; bbox: [number, number, number, number] }; // "top-left"; bbox normalized 0–1
  stain: { present: boolean; confidence: number; location?: string; kind?: string };
  cleaning_tip?: string;
  condition?: { wrinkled?: boolean; inside_out?: boolean }; // Step 2
};
type Inventory = { items: Garment[]; count: number; frame_issues: string[] }; // e.g. "item cut off at right edge"
type Recommendation = { outfit: string[]; rationale: string; warnings: string[]; alternatives?: string[][] };
```
Enums stay English and are translated in `web/src/i18n/`. Free-text fields come back in the request's `lang`.

## Voice & UX (A)
- One full-screen button with an aria-label; it must work with TalkBack double-tap. Any tap stops TTS.
- Mirror everything spoken into an `aria-live="polite"` region.
- No hard-coded strings: everything goes through `web/src/i18n/`. Default lang `el-GR` [PROVISIONAL].
- Earcons in `web/public/sounds/`: listening, working, done, error.
- Read counts grouped: "Βλέπω 7 ρούχα: 3 μπλούζες, 2 παντελόνια και 2 ζακέτες."
- Never comment on the user's body or appearance.

## Camera & CV (B)
- Rear camera via getUserMedia. Send ONE JPEG, long edge ≤ 1600 px, quality ≈ 0.8 [PROVISIONAL].
- Brightness = mean luminance on a canvas; the threshold lives in one constant.
- Step 2: live detections drive spoken framing hints ("ένα ρούχο κόβεται δεξιά"), at most one hint per 2 s.
- MediaPipe runs on-device only; host `hand_landmarker.task` in `web/public/models/`. Feature-detect everything.

## AI & stylist (C)
- Every LLM call goes through `api/ai/llm.py` (provider-agnostic). Prompts live in `api/ai/prompts/*.md`.
- Always ask for JSON matching the Pydantic model; validate; on failure retry once, then fall back to rules.
- Stylist rules in code: occasion → allowed formality range; among similar items (same category, similar color)
  pick the lowest stain confidence; never pick a stained item when a clean one of the same category exists
  (if forced, add a warning); every outfit id must exist in the inventory.
- `rationale`: ≤ 2 sentences; says when a cleaner duplicate was chosen and why.
- Step 1: weather (min/max/evening) and mood go into the recommend prompt; care labels get their own prompt.

## Backend & privacy (D)
- Stateless FastAPI. Images arrive as base64 in JSON and stay in memory. Don't use multipart `UploadFile`:
  it can spool large uploads to a temp file on disk.
- Never log request bodies, image data or transcripts; log only timings and error types.
- CORS: allow only the web origin(s) from env.
- Keep `MOCK=1` working at all times: it's how the other three unblock themselves.

## Roadmap (current: Step 0)
**Step 0 — Core loop (demo must-have)**
- [ ] Scaffold, Pydantic contract + fixtures, MOCK mode, HTTPS deploy (D)
- [ ] Tap-to-talk, STT/TTS, flow state machine, "επανάλαβε" (A)
- [ ] Capture, brightness check, JPEG compression (B)
- [ ] Analyze prompt (type, color, pattern, count, stains + tip); stylist with cleaner-duplicate rule (C)
- [ ] End-to-end on a phone, eyes-free, mocks off (all)

**Step 1 — Context**
- [ ] Weather + whole-day advice (D service, C prompt)
- [ ] Mood in the recommendation (A input, C prompt)
- [ ] Voice search "βρες μακρύ παντελόνι" → position + tactile cue (A, C)
- [ ] Care-label symbols + wash temperature (B close-up mode, C prompt)
- [ ] "πιο αργά", "σταμάτα", vibration (A)

**Step 2 — Real-time & reliability**
- [ ] Live detection + framing hints: the "perfect photo" (B)
- [ ] Wrinkled → "θέλει σιδέρωμα"; inside-out via seams (C)
- [ ] Own dataset + fine-tune (B)
- [ ] Low confidence → offer a volunteer video call via Jitsi (D, A)
- [ ] MediaPipe hand guidance to the chosen item (B)

**Step 3 — Memory & native app (after the hackathon):** favorites, a note per garment, Capacitor app.
Opt-in and on-device only: store embeddings + text, never images; deletable by voice.

**Step 4 — Platform & business (pitch only, don't build):** chat, community, ordering clothes, ads,
volunteer network. Needs accounts + DB, so it must be a separate opt-in product.

## Git workflow
- Branch per task: `a/voice-flow`, `c/stylist-rules`. Small PRs, squash-merge, `main` always deployable.
- Conventional commits: `feat(voice): …`, `fix(api): …`.
- Before a PR: lint and tests pass; Roadmap checkboxes and Decision log updated if needed.
- Never commit `.env`, photos of real users, or model weights over 50 MB.

## Commands (fill in after the scaffold)
```bash
cd web && npm install && npm run dev -- --host   # phone needs HTTPS: tunnel (cloudflared/ngrok) or Vercel preview
cd web && npx openapi-typescript http://localhost:8000/openapi.json -o src/api/schema.ts
cd api && python -m venv .venv && . .venv/bin/activate && pip install -r requirements.txt
cd api && MOCK=1 uvicorn main:app --reload --port 8000
cd api && pytest
```

## Testing & definition of done
- `api/tests/fixtures/`: 15–30 photos of our own clothes, incl. two near-identical items, one of them stained.
- `api/ai/eval.py` runs the fixtures and prints count / category / stain accuracy. Run it after every prompt change.
- Done = works end-to-end on Android Chrome with TalkBack on and eyes off the screen, speaks loading and
  error states, persists nothing, and the contract and fixtures are updated if shapes changed.

## Decision log
- 2026-09-25: web app (not native) for the hackathon; FastAPI; one vision LLM behind an adapter; no DB. [PROVISIONAL]
- Open: demo language (el-GR vs en-US) · LLM provider · YOLOE vs LLM-only counting · MediaPipe scope.
