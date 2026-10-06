# aWEARe: CLAUDE.md

<!--
Notes for humans (block-level HTML comments are stripped before Claude reads this file, so they cost no context):
- Shared rules only. Area rules live next to the code and load only when Claude works there:
  web/src/voice/CLAUDE.md (A), web/src/camera/CLAUDE.md (B), api/ai/CLAUDE.md (C), api/CLAUDE.md (D).
- Everything tagged [PROVISIONAL] can change. When a decision changes, update the Decision log at the bottom.
- Each teammate adds a git-ignored CLAUDE.local.md with one line, e.g. "My role: A (Voice & UX)".
- Status and plan: PROGRESS.md (imported below). History: CHANGELOG.md (not imported, append only).
-->

@PROGRESS.md

## What we're building
aWEARe is a voice-first AI stylist for blind and visually impaired people. The user says the occasion and
lays clothes on a surface. The app photographs them, identifies and counts them, checks for stains, confirms
by voice, recommends an outfit with a short rationale (preferring, of two similar items, the one with no
visible stain) and helps the user find each item by position and touch. Nothing is kept between sessions.
Built by a team of 4 at Open Hackathon Athens: a reliable demo beats extra features.

## Before every task
- Read the teammate's role (A/B/C/D) from CLAUDE.local.md. If it's missing, ask before editing.
- Work in that role's area (see Layout). A change in another area is fine when its owner agrees or is the
  same person; say so before making it, and name the role in the CHANGELOG.md line.
- Prioritize the lowest unfinished Step in the Roadmap; work on later Steps only when asked.
- For changes spanning more than one file, propose a short plan first.
- If a [PROVISIONAL] choice looks wrong, raise it; don't switch silently.

## Never break (IMPORTANT)
1. Zero retention: no database, no accounts, no analytics SDKs. Never write user images or transcripts
   to disk or logs. (Test fixtures of our own clothes are fine.)
2. Hard rules live in code, not prompts: duplicate choice, stained-item filter, id validation.
3. API keys only in backend env vars: never in `web/`, never committed. Keep `api/.env.example` current.

## Product rules
- Eyes-free: everything works without looking at the screen. Every state change is spoken or has an earcon.
- Never silent for more than 2 s: speak progress ("Αναλύω τα ρούχα…") or play an earcon.
- Short speech: max 2 sentences per utterance; details only when the user asks.
- Honest uncertainty: stain level "possible" is spoken as "πιθανός λεκές"; never present guesses as facts,
  and never claim an item is clean: say "δεν βλέπω λεκέ".
- The contract (`api/models.py` + `api/tests/samples/`) is shared: change it only in its own PR, and in
  that PR regenerate `web/src/api/schema.ts` and update the fixtures. Details in api/CLAUDE.md.

## Code & docs rules
- Single source of truth: every type, constant, string, rule and doc fact lives in exactly one place;
  everything else imports it or links to it. Never copy it. If you find a duplicate, merge it into one.
- No bloat: write only what the current task needs. No speculative abstractions, unused options,
  dead or commented-out code. Delete what is no longer used.
- Log every change: append a line to CHANGELOG.md in the same commit, and update PROGRESS.md
  (Status board, Next up, Roadmap) if they changed.
- No em dashes and no double hyphens in any text: docs, comments, UI strings, commit and PR messages.
  Use a colon, comma or period instead. CLI flags such as `--host` are code, not text.
- `scripts/check_file.py` enforces the text rules after every Claude edit (hook in `.claude/settings.json`).

## Layout & ownership
```
web/                  React + Vite + TypeScript
  src/voice/          STT, TTS, commands, flow state machine          → A
  src/i18n/           ALL user-facing strings (el, en)                → A
  src/camera/         capture, brightness, framing                    → B
  src/call/           video call link to someone the user chooses     → D
  src/api/            generated types + typed client                  → D
api/                  FastAPI, Python 3.11+
  main.py, models.py  routes, Pydantic contract, logs.py             → D
  ai/                 LLM adapter, prompts/, stylist rules, eval.py   → C
scripts/              check.py, check_file.py, guard_paths.py         → D
ml/                   stain detector notebook (Colab), eval_scenes/   → B, C
```
With 3 people: C also owns D's backend, B owns deploy.

## Stack [PROVISIONAL]
| Area | Choice | Step |
|---|---|---|
| Frontend | React + Vite + TypeScript in the phone browser (demo: Android + Chrome) | 0 |
| Speech | Web Speech API (SpeechRecognition) in; Gemini's voice out (`/api/speak`, phrase files), speechSynthesis as fallback | 0 |
| Backend | FastAPI, Pydantic v2, httpx | 0 |
| Vision LLM | Google Gemini 3.8 Flash (paid key), 3.5 Flash-Lite for live, behind `api/ai/llm.py`; env `GEMINI_API_KEY` | 0 |
| Types | Pydantic is the source of truth; `openapi-typescript` generates `web/src/api/schema.ts` | 0 |
| Deploy | Vercel (web), Render or Railway (api). Camera and mic need HTTPS | 0 |
| Weather | Open-Meteo (no API key) + browser Geolocation | 1 |
| Haptics | Vibration API: Android only, feature-detect | 1 |
Later Steps list their tools in the Roadmap.

## Git workflow
- Branch per task: `a/voice-flow`, `c/stylist-rules`. Small PRs, squash-merge, `main` always deployable.
- Conventional commits: `feat(voice): …`, `fix(api): …`.
- Never commit `.env`, photos of real users, or model weights over 50 MB (the edit hook refuses them).

## Commands
```bash
python scripts/check.py   # ruff, pytest, tsc, vitest, text rules: must pass before a task is called done
python scripts/dev.py     # the whole app on this computer (api + web), or double-click start.cmd; --phone for HTTPS on the Wi-Fi
cd web && npm install && npm run dev
cd web && npm run dev:phone   # HTTPS on the Wi-Fi (self-signed): open the Network URL on the phone
cd web && npm run gen:api   # api must be running; regenerates src/api/schema.ts from api/models.py
cd api && python -m venv .venv && . .venv/bin/activate && pip install -r requirements-dev.txt   # Windows: .venv\Scripts\activate
cd api && uvicorn main:app --reload --port 8000 --no-access-log   # needs GEMINI_API_KEY in the environment
```
`--no-access-log`: uvicorn's access log records client IPs and query strings; our own log keeps only timings.

## Deploy (Vercel, two projects from this repo, Git push deploys)
- `aweare-api`: Root Directory `api`, FastAPI preset (entrypoint `main.py`), config in `api/vercel.json`,
  Python from `api/.python-version`, runtime deps only from `api/requirements.txt`. Env: `GEMINI_API_KEY`
  (paid, billing on), set in the Vercel dashboard, never in the repo.
- Hobby plan: Vercel deploys only commits authored by the owner (`cdfvbth6`). Pushes by others wait until
  the owner merges or redeploys them.
- Only `main` deploys (`git.deploymentEnabled` in both `vercel.json`): the Hobby plan allows 100 deployments a
  day, and every branch push used to count, even the blocked ones. Each push to `main` costs two (web, api), so
  push to `main` in batches, never to test something (run `python scripts/dev.py` instead), and never click
  Redeploy in a loop. Branches are for review only.
- `aweare`: Root Directory `web`, Vite preset. `web/vercel.json` proxies `/api/*` to the api project, so
  the browser sees one origin (no CORS, no `VITE_API_URL`).

## Definition of done
`python scripts/check.py` passes, and the feature works end-to-end on Android Chrome with TalkBack on and
eyes off the screen, speaks loading and error states, persists nothing, and the contract and fixtures are
updated if shapes changed.

## Decision log
- 2026-09-25: web app (not native) for the hackathon; FastAPI; one vision LLM behind an adapter; no DB. [PROVISIONAL]
- 2026-09-25: status and plan live in PROGRESS.md, history in CHANGELOG.md.
- 2026-09-25: contract v0.1: zones instead of coordinates, codes instead of free text for frame issues and
  errors, stain level instead of a float, ids assigned by the backend.
- 2026-09-25: own TTS is the only speech channel; the on-screen transcript is not announced.
- 2026-09-25: cross-area edits are allowed with the owner's agreement and recorded in CHANGELOG.md.
- 2026-09-25: Vercel with two projects (web, api) and a `/api` proxy; Services is beta. Fixtures moved to `api/fixtures/` so the api project bundles them.
- 2026-09-25: Step 0 closed by the team (phone test, API key, camera calibration, open questions). Stain tuning parked as Pending.
- 2026-09-25: Step 1 UX: mood is said together with the occasion (no extra question); "ετικέτα" works from any step.
- 2026-09-25: contract v0.3: `/api/care-label` returns care symbols as codes (said by i18n) and only temperatures printed on labels.
- 2026-09-25: contract v0.5: the user says where they will be; `/api/recommend` looks up today's weather for that
  place (Open-Meteo) and returns it. No location permission, no coordinates from the phone.
- 2026-09-25: Google Gemini is the only model provider (free tier): `gemini-3.8-flash`, and `gemini-3.5-flash-lite`
  for the live view. Anthropic removed. The free tier may use what we send, so only our own test photos. [PROVISIONAL]
- 2026-09-25: video instead of a photo. Contract v0.2: analyze takes 1 to 4 frames of the same view from the
  live video (the model gets images, not video); zones from the first frame. Live spoken feedback while
  filming comes after, as short HTTP calls (no WebSocket on Vercel).
- 2026-09-25: contract v0.4, live mode: `/api/live` gets one small frame every few seconds and a fast model
  (`LLM_LIVE_MODEL`) returns the garment count and frame issues. The capture waits for a clean frame, and
  goes on without it if live fails. [PROVISIONAL]
- 2026-09-25: camera and microphone are asked for once, at the start, announced by voice first; no browser
  dialog in the middle of the flow. The phone always opens the rear camera.
- 2026-09-25: hand guidance in LOCATE with MediaPipe on the device, towards the item's zone. The hand model
  is loaded from Google's URL, not committed (guard_paths keeps weights out). [PROVISIONAL]
- 2026-09-25: a person helps through a video call: a fresh meet.jit.si room, its link sent with the phone's
  share menu to someone the user chooses, opened as a full page (embedded meet.jit.si ends after 5 min).
  Offered on "θέλω άνθρωπο" and after the second wrong inventory. No volunteer network yet (Step 4).
- 2026-09-25: filming is a tap, then the guided scan shoots by itself once the view is good; live hints use
  their own codes (`CaptureHint`), not `FrameIssue`. `stubCapture` deleted.
- 2026-09-25: stain pointing is a priority. Gemini locates the stain once as a cell of a numbered grid (a
  code, not coordinates), MediaPipe guides the fingertip on the device; our own stain detector (MediaPipe
  Model Maker) later. Steps in PROGRESS.md > Roadmap > Step 2.
- 2026-09-25: the user asked for Step 4 now: B2B shopping ideas from partner stores (`/api/shop`, `api/shop/`),
  for the day's gaps found by the stylist rules (occasion, weather, a stain). Only after the outfit and on
  request, a disclosure before the first offer, ranked by price, never touching the outfit. Partners are
  examples (`demo`) until signed. [PROVISIONAL]
- 2026-09-25: an opt-in profile on the phone ("θυμήσου με", deleted by "ξέχασέ με"): counts of kinds of
  clothes and of gaps, never images or words, sent only as gap codes to `/api/shop`. No accounts, no
  database: zero retention on our side still holds. [PROVISIONAL]

- 2026-09-25: after the outfit, the app walks through every garment for washing (CARE) and ends with the
  machine loads. The model advises per garment; the laundry rules and the loads are code. The care label
  always has the last word. Spoken text is warm and natural, like a friend, never gendered for the user.
- 2026-09-25: every garment has a number for the session (its place in the inventory, from the top left):
  said with it everywhere, asked for by it, and remembered as where the user is. Session memory only.
- 2026-09-25: outfits match in colour, pattern and texture: the model gets style guidance and the codes
  `color_family` and `fabric`; code only fixes clashes (two patterns, two strong colours) and stains, and
  never overrules the model for formality alone, so the rationale always names what the user wears.
- 2026-09-25: the model provider is Anthropic again, Claude Haiku 4.5 for every call, at the owner's request
  (the Gemini free tier was busy and may use what we send). Gemini stays as `LLM_PROVIDER=gemini`. [PROVISIONAL]
- 2026-09-25: Claude Sonnet 5 for analyze, recommend, care, labels and stains, since Haiku misread garments in
  the owner's test; Haiku 4.5 stays for the live view and as the fallback when Sonnet is busy. [PROVISIONAL]
- 2026-09-25: both sides of the clothes: a second capture after turning them over, one analysis for both,
  two frames per side to keep the latency. Skipping the back is allowed and said honestly.
- 2026-09-25: clothes for home never go out: pyjamas were proposed for a coffee. Category `sleepwear`, and
  contract v0.15 `wear`: the kinds of occasion a garment suits, from the model. Sleepwear, or wear home alone,
  stays home whatever the model chose (a rule in code); formality 1 alone did not tell (the first eval kept
  3 in 10 everyday garments home). The kind of occasion then ranks what the rules pick, never overrules.
- 2026-09-25: stains, Step 2 first (no own photos yet, and no fine-tuning of Sonnet or new OpenAI users): our own
  MediaPipe detector, trained in Colab (`ml/stain_detector.ipynb`) on the CC0 Fabric Stain Dataset, tried on the
  close-up before the model is asked. Combining it with a better Sonnet prompt (Step 1) comes later. [PROVISIONAL]
- 2026-09-25: contract v0.15, more garment categories, since sweaters, shorts or coats were heard as a
  "μπλούζα", a "παντελόνι" or a "ζακέτα": knitwear, four layers ("jacket" is now μπουφάν, "cardigan" the
  ζακέτα), shorts, leggings, a jumpsuit and accessories. Accessories are never needed for an outfit. [PROVISIONAL]
- 2026-09-26: scan memory, contract v0.17: while filming, the live view names each garment once, by the number
  it keeps all session, and remembers it after it leaves the frame (web RAM only, category and colour words).
  The analysis gets that memory and the few live frames showing garments the shot missed, and keeps the
  numbers: "ρούχο δύο" of the camera is "ρούχο δύο" of the list. [PROVISIONAL]
- 2026-09-26: finding a garment again, contract v0.18: the live view gives each garment's zone in its frame, and
  the hand guidance runs it too, so the hand goes to where garment N lies now, after the phone moved; out of
  view it asks to move the phone slowly. One fast model call every 2.5 s while guiding. [PROVISIONAL]
- 2026-09-26: our stain detector (`stain_detector.tflite`, float16, 6.9 MB, from `ml/stain_detector.ipynb`) is served
  from `web/public/models/`, the one folder `scripts/guard_paths.py` allows `.tflite` in; bigger or other
  weights still stay out of the repo. First model on the public Fabric Stain Dataset: AP50 0.52, ARmax10 0.40.
- 2026-09-26: Google Gemini only, with a paid key, at the owner's request: Sonnet invented garments. Anthropic
  removed. `gemini-3.8-flash` (the newest stable Flash) for everything but the live view, which stays on
  `gemini-3.5-flash-lite`; every other image at high media resolution for small stains and label symbols.
  The paid tier does not let Google use what we send. [PROVISIONAL]
- 2026-09-26: contract v0.19, `socks` and `underwear`: socks were heard as shoes, since the model must pick a
  category and shoes was the closest. The analyze prompt gives cues against common mix-ups and asks for the
  colour the garment is, not the light on it. Neither is ever part of the outfit. [PROVISIONAL]
- 2026-09-26: contract v0.19, since a sock was heard as a striped shirt and clothes being worn were listed: socks,
  tights, underwear (never part of an outfit), swimwear and gloves, and a `name` for "other" ("γυαλιά ηλίου")
  instead of forcing a kind. The live view names a kind only when it can tell and says it plainly, never "μάλλον",
  which only leaves a blind user in doubt; when unsure, the colour alone. It leaves out clothes being worn, and
  the analysis no longer takes its names on trust. [PROVISIONAL]
- 2026-09-26: washing instructions only for the garments with a stain (possible or likely), after the outfit and
  on "πλύσιμο" alike, since the walk went through the clothes just put on too. With no stain seen, the day
  ends without them and "πλύσιμο" says so. [PROVISIONAL]
- 2026-09-26: shopping ideas from partner stores (`/api/shop`, `api/shop/`, the SHOP step) and the profile that
  fed them ("θυμήσου με") removed at the owner's request: no shops or orders in the app. `gaps` stay, said as
  warnings. Nothing is kept between sessions again. Contract v0.20.
- 2026-09-26: no MOCK mode and no sample answers in the app, at the owner's request: without the model, or when
  anything fails, the app says there is no connection. The samples live on only as test data
  (`api/tests/samples/`). Contract v0.21: `Health` has no `mock`.
- 2026-09-26: the model tells garments apart by their parts: every garment starts with `cues` (hood, front
  opening, collar, lapels, knit, denim, fly, leg length), written before the category, and the analyze prompt
  has a guide per category built on the Fashionpedia ontology's parts. Version 2 (`start-v2.cmd`): the
  api4.ai Fashion detector gives Gemini a second opinion on the first frame; off unless switched on. [PROVISIONAL]
- 2026-09-26: our MediaPipe stain detector also looks at the analysis photos, on the phone, and its marks go to
  the model as spots to check (contract v0.22 `stain_marks`), at the owner's request: before, it ran only on
  "βρες τον λεκέ". The model decides. [PROVISIONAL]
- 2026-09-26: Gemini judges the whole photo on its own; MediaPipe is only extra protection, at the owner's
  request. Its marks come after the model's own judgment, as a last check, and a very sure mark on a garment the
  model called unstained makes it "πιθανός λεκές", never more. [PROVISIONAL]
- 2026-09-26: contract v0.23 (after v0.22's stain marks), holes and tears, since a sock with a hole went unnoticed in the team's test:
  `Garment.damage` says what and where ("τρύπα στη φτέρνα"), the list says it at once with "better not wear it",
  and the stylist rules put damage before any stain: a damaged garment gives way to an undamaged one of its kind,
  a damaged accessory, pair of socks or tights stays out, said so, and a main garment with no other stays with a
  warning. [PROVISIONAL]
- 2026-09-26: at most three garments per view on the demo's stage, so a garment's place is its side ("αριστερά",
  "στο κέντρο", "δεξιά"), the full zone only when another garment shares that side; the outfit says what to pick:
  "Διάλεξε το πουλόβερ αριστερά, το τζιν στο κέντρο και τα παπούτσια δεξιά." At the owner's request.
- 2026-09-26: Gemini's voice instead of the browser's robotic one, and very short sentences, for a demo that fits
  a 2.5 minute pitch, at the owner's request. The fixed phrases are files made once (`npm run gen:voice`), the
  rest asked of `/api/speak` and joined into few calls (the speech model allows about ten a minute); anything
  slow or failed is said by the browser's voice. "ναι" to a list with a stain first says where it is and guides
  the fingertip to it (MediaPipe), obvious or not, then the outfit. Contract v0.24. [PROVISIONAL]
- 2026-09-26: the demo is in English (`DEFAULT_LANG`, `?lang=el` for Greek), in this order: the questions, the
  clothes, what it sees, "is that right?", the outfit, then the stain (said where it is, the fingertip guided
  onto it), then finding each garment. Exactly three garments are laid out: `EXPECTED_GARMENTS` asks the model
  again when it counts another number. At the owner's request, for the pitch. [PROVISIONAL]
- 2026-09-27: at the owner's request, garments are said by where they lie ("Αριστερά: το τζιν"), never by number;
  the same Gemini voice everywhere (fixed phrases first, the first sentence alone, a tick while waiting, one retry,
  the browser's voice only after 10 s or two failures); the stain is searched for by itself only when likely;
  "no connection" only when the network failed, else "Δεν τα κατάφερα αυτή τη φορά. Μπορείς να το ξαναστείλεις;".
  [PROVISIONAL]
- 2026-09-27: stains said only when seen twice, at the owner's request (it saw stains that were not there). The
  phone's detector no longer makes a stain by itself nor goes into the prompt; the analysis prompt says what a
  stain is and what only looks like one; "possible" starts at 0.5; each stain gets a second, zoomed, neutral look
  (`api/ai/stain_check.py`), which alone may confirm a detector's mark; stain pointing no longer tells the model a
  stain is there, and the detector never guides a hand alone. Test with look-alikes (the phone's shadow, glare,
  prints, folds, hairs) and a mark on every garment: 0 of 27 garments with no stain reported (the old rule: 27),
  4 of 9 real stains found (3 before). [PROVISIONAL]
- 2026-09-27: a stained or damaged garment gives way to another that suits the occasion as well, of its kind or
  for the same place in the outfit (a t-shirt for a shirt); a damaged one is never proposed (left out, said so);
  a stained or creased one with none to replace it stays, with "remove the stain / iron it before you wear it";
  when nothing can go out, a general idea for the occasion. At the owner's request. [PROVISIONAL]
- 2026-09-27: more clothes, a photo at a time, at the owner's request: after the first list "Έχεις κι άλλα ρούχα;", a
  second photo analysed on its own (never all the clothes in one call, so no mixing up), its own list and flaws,
  then the outfit from both photos' garments as text; places name their photo. The back of the clothes is off
  (`BACK_SIDE = false`), the code kept. [PROVISIONAL]
- 2026-09-27: the stains of each photo are pointed at right after its list ("ναι"), before more clothes or the
  outfit, instead of after the outfit, at the owner's request. [PROVISIONAL]
- 2026-09-27: the demo lays out 4 garments in two photos, 2 + 2 (`EXPECTED_GARMENTS` 2 per photo); the logo on the
  first screen; while filming only directions for the phone ("λίγο πιο αριστερά", "κράτα το σταθερό"), never what
  it sees: the garments are said after the analysis. At the owner's request. [PROVISIONAL]
- 2026-09-27: at the owner's request: after the outfit only the garments that need something are walked to (with
  none, the washing or the end of the day); "Να συνεχίσουμε;" instead of "σωστά;"; "από την αρχή" redoes the current
  step keeping nothing of it; the weather said in words from a file and looked up while the model is asked; the
  hand followed when held sideways; English city answers ("I'm going to Athens") found; the logo at the end too.
  [PROVISIONAL]
- 2026-09-27: hardened for the pitch, at the owner's request, with no change to what the app does: one top and one
  bottom per photo (`DEMO_LAYOUT`), the analysis only on the sharp shot (`SCAN_MEMORY = false`), holes looked at
  twice, no frame problem said after the list, and a first model attempt capped (`FIRST_TRY_MAX_S`) so a hung
  model falls back in time. Rehearsed 4 of 4 right. [PROVISIONAL]
- 2026-09-27: at the owner's request: filming is easier (a hand held phone: tilt up to 20°, a small tremor, 0.6 s
  steady; only a cut-off garment holds the shot back; at most 10 s) and says which way to move the phone when the
  clothes lie off to one side; places in the simplest words ("πάνω", "κάτω"); the weather with the city's name
  when found, else Νέα Ιωνία's said with no name; no "next" after the last garment that needs something. [PROVISIONAL]
- 2026-09-27: contract v0.25, at the owner's request: places from one garment to the other (zone at a garment's top,
  `from_left` for its order), so garments hanging at the same height are left and right, never top and bottom; the
  outfit names each garment's photo ("Πάρε το τζιν από την πρώτη φωτογραφία, αριστερά."); the pitch's layout is
  asked again once, then the top and the bottom of the answer are kept instead of refusing the photo. [PROVISIONAL]
- 2026-09-27: places are only left or right (by `from_left`, else the column), never up or down, at the owner's request.
- 2026-09-27: stains are pointed at the end, after the outfit, at the owner's request: every stain of both photos,
  one at a time, the fingertip guided onto it, then the washing. Nothing else is walked to after the outfit
  (no creases, no "remove the stain first" note). Replaces "the stains of each photo right after its list". [PROVISIONAL]
- 2026-09-27: Greek is the default language again (`DEFAULT_LANG`), at the owner's request; `?lang=en` or "English"
  switches to English.
- 2026-09-27: the owner's order for each place in the outfit (jeans were chosen for the gym next to shorts, and a
  stained t-shirt must never go out when a clean one suits): a garment that suits the occasion and has no stain;
  only when there is none, one that suits it with the least stain (pointed at after the outfit); only when none
  suits it, one with no stain, said so. Colours, weather and creases decide only among those. For sport a t-shirt,
  shorts, leggings or a hoodie always suit, jeans, a shirt, a blazer, a dress or a skirt never. In code
  (`_standing` in `api/ai/stylist.py`) and in the recommend prompt. Replaces "never overrules the model for
  formality alone". [PROVISIONAL]
- 2026-09-27: stain pointing aims at a zone around the stain (`STAIN_ZONE_SHARE` of the frame around the model's
  cell), not a point, and the hand is there when the fingertip or the palm rests in it, a tremor forgiven; our
  detector no longer narrows the target. Found, or a tap while pointing (found by touch, or given up), says
  "Εκεί είναι" with the tip, and after the outfit the day goes on by itself: the washing said at once, then the
  end. At the owner's request. [PROVISIONAL]
- 2026-09-27: what is said at once is said together, at the owner's request: it starts once all of it is ready
  and runs on with no gap, instead of a first word and silence while the rest loaded; the sentences between fixed
  phrases are one call. While the hand is on its way to a stain: "Φέρε το χέρι σου κάτω από το κινητό.", never
  "I do not see your hand" before "Εκεί είναι". [PROVISIONAL]
- 2026-09-27: stain pointing is one camera session, tried once, at the owner's request: where the stain is and the
  close-up at once (no hand guidance to the garment first, which opened the camera twice), and for the pitch
  (`STAIN_ONCE` in `web/src/voice/flow.ts`) anything that does not work at once (no stain on the close-up, a failed
  close-up or answer, no hand on it in 20 s) is said as found, and "Εκεί είναι" always comes after a "Πιο
  αριστερά." (said 2.5 s before it when the guidance had not said one), so the hand is heard being guided, and
  the day goes on. It hides a failure from the user: turn it off after the pitch. [PROVISIONAL]
- 2026-09-27: a shorter pitch, at the owner's request: no "ναι" to a list (straight to "Έχεις κι άλλα ρούχα;", or
  after the last photo to the outfit; "από την αρχή" films a wrong list again), every phrase cut to the least
  that still says it, the washing in few words with nothing left out and asked for with the outfit so it is said
  at once, and a breath between lines for a more natural voice. [PROVISIONAL]
- 2026-09-27: filming settles faster, at the owner's request: tilt up to 30°, a stronger tremor, 0.25 s steady, the
  same hint again after 7 s, at most 6 s before it shoots anyway; the sharpest burst frame is still sent. [PROVISIONAL]
- 2026-10-02: after the pitch, at the owner's request: English by default, every word said and shown (`DEFAULT_LANG`;
  `?lang=el` or "Greek" for Greek), and nothing hardcoded for the pitch: no number or kind of garment expected
  (`EXPECTED_GARMENTS`, `DEMO_LAYOUT` removed), no stain said as found when it was not and no made up "Πιο
  αριστερά." (`STAIN_ONCE` removed: what does not work is said honestly), no weather of a place of ours (Νέα Ιωνία,
  `NEARBY` removed: none without the user's city), and more clothes up to `MAX_PHOTOS` 5 photos instead of 2.
  Replaces the pitch's entries above where they differ. [PROVISIONAL]
- 2026-10-02: every wait for a tap says so, last, at the owner's request (the users cannot see the screen): a question
  says how to answer it ("Tap and tell me.", "Tap and say yes or no."), anything else "Tap to continue.", an end
  "Tap to restart."; after a list, a search or a garment found, the step's open question again (`nextStep`).
- 2026-10-06: the demo's settings back, at the owner's request, so the demo works the same every time: exactly
  `EXPECTED_GARMENTS` 3 garments per photo, of any kind and colour (another count asked again once, then the
  answer kept, never refused; no top and bottom expected, no colours or kinds named), `MAX_PHOTOS` 2, `STAIN_ONCE`
  ("Πιο αριστερά." then "Εκεί είναι", also when the pointing did not work: it hides a failure, turn it off after the
  demo), and Athens's weather, said with its name, when no city is said or it is not found (`ATHENS`; not Νέα
  Ιωνία). English stays the default. Replaces the 2026-10-02 entry where they differ. The on-device version is set
  aside, out of the code. [PROVISIONAL]
- 2026-10-07: with `STAIN_ONCE`, "Εκεί είναι" comes 4 s after "Πιο αριστερά." has been said (`STAIN_ONCE_FOUND_MS`,
  timed from the end of the words, not their start), at the owner's request: time for the hand to move. [PROVISIONAL]
- 2026-10-07: with `STAIN_ONCE` the stain's camera keeps showing from the close-up until "Εκεί είναι" has been said
  (`keepOpen`, `STAIN_LINGER_MS`), at the owner's request: it went off when the attempt ended, and the hand was sent
  left with no image. [PROVISIONAL]
