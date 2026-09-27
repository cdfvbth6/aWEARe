# Backend & privacy (D)

## Contract v0.25 (`models.py`, the only definition of every shape)
- v0.25: a garment's `zone` is where its top lies (collar, waistband, hanger), and `from_left` is its place from
  the left among the garments of its photo, so garments hanging side by side are said left and right.
- A garment has `category` (28 kinds, with `sleepwear`, `socks`, `underwear`, `swimwear` and accessories), a `name` only
  for `other` ("γυαλιά ηλίου", in the analysis, the live view and the scan memory), `formality` 1 to 5 (how dressy) and
  `wear`: the kinds of occasion it suits (home, sport, casual, work, evening, formal), from the model; empty
  when unknown.
- `POST /api/analyze` `{images_b64, back_images_b64, lang}` → `Inventory`. `back_images_b64` (optional) is the
  same view with every garment turned over where it lay; `Stain.side` is then front or back, and without it
  always front. Both sides share one size limit. One to `MAX_FRAMES` frames of the same view from a
  short video; zones refer to the first. All frames together stay under `MAX_IMAGES_B64_CHARS`, below
  Vercel's 4.5 MB body limit. Also optional: `scan_images_b64`, at most `MAX_SCAN_FRAMES` live-sized frames
  where garments came into view that the shot may miss, and `seen`, the scan memory (`SeenGarment`s by
  number): the model gives each garment's `seen_as`, and the named ones come first in that order, so
  "ρούχο τρία" of the scan is g3. Numbers the web never sent, or used twice, count as new (`known_numbers`).
  Also optional: `stain_marks`, at most `MAX_STAIN_MARKS` stains our on-device detector marked (side, zone,
  score): a sure one only asks for a second look at that garment (`ai/stain_check.py`), never goes into the prompt.
- `POST /api/recommend` `{occasion, inventory, lang, place?}` → `Recommendation` (+ `weather`: the place said, or
  when none was said or found the weather nearby (`weather.NEARBY`, Νέα Ιωνία) with an empty `place`, which the
  web says with no name; `services/weather.py`, Open-Meteo, no key, best effort, the place never logged)
  and `gaps`: codes for what the clothes could not cover today (`ai/stylist.day_rules`).
- `POST /api/care-label` `{images_b64, lang}` → `CareLabel {readable, wash_temp_c?, symbols}`; symbols are codes
- `POST /api/live` `{image_b64, seen, lang}` → `LiveView {garments, frame_issues, garment_count}`: one small
  frame while the user films, and while the hand is guided in LOCATE and CARE, answered by a fast model within
  6 s and never retried. Each garment is its category, colour words, `zone` in this frame and `seen_as`, the number of a garment in `seen` (the scan memory the web keeps)
  or null when new; `garment_count` is computed. No stains, no details.
- `POST /api/stain` `{image_b64, garment, lang}` → `StainSpot {cell, kind, cleaning_tip}`: a close-up with a
  numbered `STAIN_GRID` by `STAIN_GRID` grid drawn by the web; `cell` is a code, null when no stain is visible.
- `POST /api/care` `{inventory, lang}` → `CarePlan {garments, loads}`: per garment the wash group, temperature,
  detergent, ironing and, for a stain, whether to rub it and how to treat it; `loads` are built by code.
- `POST /api/speak` `{text, lang}` → `audio/wav`: one utterance in Gemini's voice (`llm.synthesize`), at most
  `MAX_SPEAK_CHARS`, the silence around the speech cut. The text is never logged. The web plays the fixed phrases
  from files made once (`web/public/voice/`, `npm run gen:voice`) and asks this for the rest.
- `GET /api/health` → `{status, commit, ai, key}`: `commit` is the deployed commit (Vercel's
  `VERCEL_GIT_COMMIT_SHA`, short), so a push can be checked from outside. With `?ai=1`, `ai` is an `AiStatus`
  code from one tiny model call cached for a minute (`llm.check_ai()`): `ok`, `no_key`, `malformed_key`,
  `invalid_key`, `no_credits`, `no_access`, `model_not_found`, `busy`, `bad_request`, `unreachable`; and `key`
  is the key the backend has, masked: its last 4 characters and its length, as AI Studio lists keys. Never
  more of it.
- Every failure: non 2xx with `ApiError {code, retryable}`, built by `error_response()`. Never a stack trace,
  never the request echoed back. A new `ErrorCode` needs a phrase in both languages in `web/src/i18n/`.
- Enums stay English and are translated in `web/src/i18n/`. Free-text fields come back in the request's
  `lang`, e.g. "σκούρο μπλε", never "navy blue".
- The backend numbers garments with `assign_ids()` in reading order; ids from the model are ignored.
- `Garment.condition`: codes (`wrinkled`, `inside_out`), only what is clearly visible. Said with the list, with
  the outfit (the web's `outfitNote`) and in LOCATE.
- `Garment.damage`: a hole, tear or broken part the model clearly sees, what and where in the request's `lang`
  ("τρύπα στη φτέρνα"); null when none is visible. Said in the list with "better not wear it"; the stylist
  never proposes such a garment when another can take its place (`ai/stylist.py`).
- `Garment.color_family` and `Garment.fabric` (also the texture) are codes for matching outfits in code;
  `color` stays the everyday name that is spoken. An unknown colour family becomes `multi`, a strong one.
- Step 2 fields still to come (bbox) are added in the PR that uses them.
- Changing the contract: edit `models.py`, run the api, `npm run gen:api` in `web/`, update the fixtures and
  the i18n phrases, then `python scripts/check.py`. See `.claude/commands/contract.md`.

## Rules
- Stateless FastAPI. Images arrive as base64 in JSON and stay in memory. Don't use multipart `UploadFile`:
  it can spool large uploads to a temp file on disk. Bodies over `MAX_BODY_BYTES` are refused unread (413).
- Log only through `logs.log_request()` (route, status, duration, error code, error type). `print` is banned
  by ruff. Never log bodies, images or transcripts.
- CORS: allow only the web origin(s) from `ALLOWED_ORIGINS`.
- Any upstream call (LLM, weather) times out before the web client's 30 s (`API_TIMEOUT_MS` in
  `web/src/api/client.ts`) and maps to `ErrorCode.TIMEOUT`, so the user hears an error instead of waiting.
- No MOCK mode: the app never answers with sample data. Tests use `tests/samples.py` and a fake model.
