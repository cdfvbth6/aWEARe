# AI & stylist (C)

## Map
- `llm.py`: the only way to call a model. `complete()` returns a validated Pydantic object, retries once
  (invalid output or unavailable upstream) inside a 25 s deadline, and raises `AiError(code)`.
  The model is Google Gemini, key from `GEMINI_API_KEY` (whitespace cut; a missing key is `llm_failed` with a
  log line). Defaults: `gemini-3.8-flash` (`LLM_MODEL`), `gemini-3.7-flash` when it is busy
  (`LLM_FALLBACK_MODEL`), `gemini-3.5-flash-lite` for the live view (`LLM_LIVE_MODEL`). The JSON schema goes as
  `response_json_schema`, since `response_schema` refuses enums of numbers such as formality, without the
  keywords Gemini refuses (`REFUSED_SCHEMA_KEYWORDS`: a list's `maxItems` failed every live view with a 400);
  Pydantic still checks the answer. Every image goes at high media resolution (`llm.DETAIL`), except in the live
  view (`effort=None`, fast, default resolution).
  A 429 (quota) or 5xx (busy) counts as unavailable: after `BACKOFF_S`, one retry on the fallback model, then
  a typed error; the log keeps only the status, never Google's message. The first attempt leaves
  `FALLBACK_RESERVE_S` of the deadline for that retry, since a busy model can hang until the deadline. The
  deadline declared to Gemini is at least 10 s (a shorter one is a 400); how long we wait stays our own.
- Model chains: a busy (rate or daily limit) or missing (404) model hands over to the next newest, while time
  allows: `FALLBACK_MODELS` (3.7, 3.6, 3.5 Flash) after `MODEL`, `TTS_FALLBACK_MODELS` after `TTS_MODEL`; each
  model has its own limits. A refused request (400) is not handed over.
- `llm.synthesize`: the app's voice, `LLM_TTS_MODEL` (`gemini-3.8-flash-tts`), then `LLM_TTS_FALLBACK_MODELS`, with the prebuilt voice
  `LLM_VOICE` (Sulafat, warm); the text alone goes to the model (an instruction before it was read aloud too),
  raw PCM becomes WAV and the silence around the speech is cut. Its rate limit is about ten calls a minute.
- `schemas.py`: what the model returns (`LlmAnalysis`, `LlmProposal`), the stain thresholds (defined
  only here), and the Greek-only check for free text. Each garment starts with `cues`, the visible parts that
  tell it apart (hood, front zip, collar, lapels, knit, denim, fly, leg length), first in the schema so the
  category builds on them (Gemini keeps the schema's order); the analyze prompt has a guide per category.
- `detector.py`, version 2: with `FASHION_DETECTOR=api4ai` and `API4AI_KEY` (or `RAPIDAPI_KEY`), api4.ai's
  Fashion detector looks at the first frame (5 s at most) and its labels, scores and zones go into the
  analysis prompt as a second opinion. Any failure means no hints, as in version 1. `start-v2.cmd` runs it.
- `stain_check.py`: the second look at every stain before the user hears it. Each stain the analysis reports is
  looked at again on its own: the garment's column of two frames of its side (a crop, so details are bigger),
  low effort, one neutral question that names what is mistaken for a stain (`prompts/stain_check.md`: print,
  fold or shadow, glare, texture, lint, damage, nothing). Only a `stain` verdict keeps it; a look-alike drops it,
  and a mark that looks more like a stain than like any look-alike is a stain, small or faint too (asking for a
  clear stain missed real faint ones in the owner's test). A failed look or `not_in_view` keeps what the analysis said. The analysis leaves `stain_check.MIN_S` of
  its deadline for it; it runs in parallel, one call per stain, only when there is a stain or a mark.
- The phone's own stain detector (MediaPipe) is extra protection, never the judge, and never in the analysis
  prompt (a suggested stain is too easily "seen"): a mark at `STAIN_MARK_SURE_FROM` or more on the only garment in
  its zone, which the model judged unstained (`schemas.marked`), sends it to the second look, and only a stain
  seen there makes it a possible stain. In a test where a mark lay on every garment, the second look turned
  down all 27 with no stain (the old rule made each one a possible stain) and kept every real stain.
- `analyze.py`: video frames of the front, and optionally of the back (garments turned over in place) →
  `Inventory`, one call for both sides; `to_detected` never lets a stain be on an unseen back. Validates every base64 JPEG/PNG first (one bad frame is
  `bad_image`, the model is never called), sends them in order, then numbers garments with `assign_ids()`.
  The prompt counts each garment once across frames, takes zones from the first frame, and tells a stain
  (same spot in every frame) from glare (moves between frames).
- `analyze.EXPECTED_GARMENTS` (env, default 2 per photo for the pitch, 2 + 2 in two photos, 0 = off): an answer with another number of
  garments is asked again once, and the prompt says the number, so the model never invents or misses one.
  `analyze.DEMO_LAYOUT` (env, on unless `DEMO_LAYOUT=0`): the pitch shows one top and one bottom per photo; the
  prompt says so and an answer of another kind is asked again once. The second look (`stain_check.py`) checks each
  hole or tear too: one it does not see again is dropped, since it would keep a good garment out of the outfit.
- `llm.FIRST_TRY_MAX_S`: a first attempt never waits longer, so a model that hangs (a 504 after 15 s, seen in
  rehearsal) leaves the fallback enough time. Rehearsal (two photos of a top and jeans, a coffee in Athens): 4 of
  4 runs right, in English and in Greek, analysis 6 to 10 s, outfit 3 to 6 s.
- `live.py`: one live frame → `LiveView` (garment count and frame issues) with the fast model, 6 s, no retry.
- `stain.py`: one close-up with a numbered grid → `StainSpot` (cell, kind, tip), main model, low effort.
  A cell number is a code, like a zone: the only kind of position a prompt may ask for.
- `care.py`: inventory (text only) → advice per garment, main model, low effort; every garment must be
  covered or the model is asked again. `laundry.py`: pure rules on that advice: one colour group per load
  (whites never with darks), the load at its gentlest temperature, darks at most 30°, colours and lights
  40°, delicates 30° [PROVISIONAL], a wrinkled garment always ironed, no stain advice without a stain.
- `recommend.py`: the model proposes, `stylist.enforce()` decides; if the model fails, `stylist.rules_outfit()`.
  The weather is looked up while the model is asked: the prompt gets it if it came within `WEATHER_WAIT_S`, the
  day's rules always (before, the model waited for Open-Meteo, often 3 to 8 s).
- `stylist.py`: pure rules, no network: occasion → `Occasion`, a formality range and a kind of occasion
  (`read_occasion`, default for anything unmapped). The model
  proposes with its own taste; the rules then apply the owner's order for each place in the outfit (`_role`: a
  top for a top), `_standing`: a garment that suits the occasion (`suits`: for sport a t-shirt, shorts, leggings
  or a hoodie always, jeans, a shirt, a blazer, a dress or a skirt never; otherwise the model's `wear`, and without
  it the formality) and has no stain; only when there is none, one that suits it with the least stain; only when
  none suits it, one with no stain, and `day_rules` says nothing suits. The model's choice stays unless one ranks
  higher; the rationale then says why (`occasion`, `other_stain`, both: `flaw_occasion`). Then a damaged garment (a hole, a tear) gives way to an
  undamaged one and a stained one to an unstained one (`_flaw`: damage weighs more than any stain), first of the
  same category, else one for the same place in the outfit that suits the occasion at least as well (`_role`: a
  top for a top); a damaged garment with none is never proposed, left out and said so; a stained one with none
  stays, and the web points at its stain after the outfit, like every stain; when nothing can go out, a general idea for the occasion (`idea`, also after "nothing more
  formal"); a wrinkled one
  to its identical twin (the rationale says so, `twin_wrinkled`; without a twin it stays and the web says it may
  need ironing), one garment per category, a top with a bottom (or a one-piece) and shoes, and no clash (at most one pattern and one strong colour; neutrals
  and denim go with anything), fixed with a same-category garment or said as a warning. Where each category
  goes is in the groups at the top of `stylist.py`; accessories, socks and tights are never needed and never
  count for the occasion, and underwear is never part of an outfit. Clothes for home (`sleepwear`, or `wear` home alone) are left out for any occasion but staying
  home (`wearable`), and the rationale says so; when nothing else is left the outfit is empty, said
  honestly, with a gap. A swap that changes the look replaces the model's rationale. `rules_outfit` picks the
  combination that suits the occasion best, then with the least stain and fewest clashes, when the model fails. Then the day (`day_rules`): a layer for a cool evening (cardigan, jacket, blazer or coat), an
  umbrella for rain, and `gaps` when the clothes cannot cover the occasion's formality, the cold, the rain or
  a stain, each also said as a warning.
- `prompts/*.md`: one per call, filled by `prompts.load()`. `eval.py`: accuracy on our own photos.

## Rules
- Spoken free text is warm and natural, like a friend, addressing the user directly (a line in every prompt).
- Prompts never ask for coordinates (use `Zone`, or a cell of a drawn grid), ids, or prose frame problems (use `FrameIssue`), and
  never claim an item is clean: "no visible stain".
- The model reports `stain_score`; only `schemas.stain_level()` turns it into a `StainLevel`, and only
  `stain_check` may then drop it (a look-alike) or add a possible one (a mark it confirms).
- Analyze failures are typed errors (there is no rule-based image analysis); recommend always answers.
- Stay under the web client's 30 s: `llm.DEADLINE_S` covers every attempt.
- Effort per call is a constant in `analyze.py` / `recommend.py` [PROVISIONAL]; change it with eval data.
- Tests use a fake provider (`tests/test_ai.py`); never call the real api from tests.

## Stain eval and dataset
- `python -m ai.eval_stain_closeup --dataset DIR --api URL` (costs API calls): the same photos as close-ups
  with the app's grid (Pillow), sent to `/api/stain`: AUROC of "a cell was given", recall, specificity, hit
  and near against the dataset's boxes, and unsafe tips.
- `python -m ai.eval_stain_level --dataset DIR --api URL` (costs API calls, one per photo): stained or clean,
  on the Fabric Stain Dataset (Kaggle, CC0, outside the repo): AUROC of the stain level with a 95% bootstrap
  interval, precision and recall at "possible" and "likely", and the cleaning tips that break a safety rule
  (`tip_problems`: chlorine on wool, silk or colours, chlorine with ammonia or vinegar, hot water on a protein
  stain, a promise, no tip, too long). `--save` and `--answers` as in the occasion eval.
- `python -m ai.eval_stain` (costs API calls): labelled close-ups in `api/tests/fixtures/stains/`, made on
  the web dataset page (`web/src/camera/dev/stain.html`). Reports hit (a cell the stain touches), near
  (one cell away, within reach of a searching fingertip), missed, and false alarms on clean close-ups;
  appends to `eval_stain_runs.csv`. Run it after every change to `stain.md`, the effort or the grid.
- `python -m ai.stain_dataset coco OUT`: the same close-ups as COCO (`images/`, `labels.json`, id 0 the
  background) for MediaPipe Model Maker or Roboflow: the stain detector of our own.

## Eval (`python -m ai.eval --long-edge 1920 --quality 0.85`, from `api/`, costs API calls)
- Needs 15 to 30 photos of our own clothes in `api/tests/fixtures/` and `labels.json` there (format in
  the `eval.py` docstring), incl. two near-identical items, one of them stained.
- Reports count and category accuracy, stain precision and recall, and appends a row to
  `eval_runs.csv`. Run it after every prompt, threshold, effort or model change; it also settles B's
  image constants.
- `python -m ai.eval_occasion --dataset DIR --per-label 20` (costs API calls, one per photo): which garment
  suits which occasion, as AUROC per occasion, the overall AUROC over every garment and occasion together
  (`auroc_all`, with a 95% bootstrap interval over the photos), plus `home_leak` (clothes for home that would go out) and
  `kept_home`. Photos: ours in `api/tests/fixtures/occasion/` (occasions per photo in `labels.json`) and,
  outside the repo, the Clothing dataset (CC0), whose labels map to occasions in `SUITS` [PROVISIONAL].
  The score is the stylist's own (`mismatch`, `wearable`), so a rule change is measured too. It prints the
  photos that cost points; `--save FILE` keeps the answers (outside the repo) and `--answers FILE` scores
  them again with no model call, for a rule change. A new prompt or model needs a new run.
  `eval_occasion_labels.json`: occasions checked photo by photo for the 70 sampled dataset photos, which
  overrule `SUITS` (the dataset's labels are often wrong). Checked by Claude: a teammate should review it.

## Accuracy experiment (`ml/eval_scenes/`, about 116 calls)
- Every part that depends on the model at once (garments, colours, stains, holes, live view, stain pointing,
  care labels, washing, outfit rules), on frames of three real garments with stains and holes painted at known
  places. Its README has the method and the first run's results; run it after a prompt or model change.
