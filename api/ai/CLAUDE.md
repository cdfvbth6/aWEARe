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
- The phone's own stain detector (MediaPipe) is extra protection, never the judge: the model judges every
  garment on its own first, and only then gets the marks as a last check (`analyze.stain_hints`). After it,
  `schemas.apply_marks`: a mark at `STAIN_MARK_SURE_FROM` or more on the only garment in its zone, which the model
  judged unstained, makes it a possible stain. Never more than possible, never less than the model saw.
- `analyze.py`: video frames of the front, and optionally of the back (garments turned over in place) →
  `Inventory`, one call for both sides; `to_detected` never lets a stain be on an unseen back. Validates every base64 JPEG/PNG first (one bad frame is
  `bad_image`, the model is never called), sends them in order, then numbers garments with `assign_ids()`.
  The prompt counts each garment once across frames, takes zones from the first frame, and tells a stain
  (same spot in every frame) from glare (moves between frames).
- `analyze.EXPECTED_GARMENTS` (env, default 3 for the pitch, 0 = off): an answer with another number of
  garments is asked again once, and the prompt says the number, so the model never invents or misses one.
- `live.py`: one live frame → `LiveView` (garment count and frame issues) with the fast model, 6 s, no retry.
- `stain.py`: one close-up with a numbered grid → `StainSpot` (cell, kind, tip), main model, low effort.
  A cell number is a code, like a zone: the only kind of position a prompt may ask for.
- `care.py`: inventory (text only) → advice per garment, main model, low effort; every garment must be
  covered or the model is asked again. `laundry.py`: pure rules on that advice: one colour group per load
  (whites never with darks), the load at its gentlest temperature, darks at most 30°, colours and lights
  40°, delicates 30° [PROVISIONAL], a wrinkled garment always ironed, no stain advice without a stain.
- `recommend.py`: the model proposes, `stylist.enforce()` decides; if the model fails, `stylist.rules_outfit()`.
- `stylist.py`: pure rules, no network: occasion → `Occasion`, a formality range and a kind of occasion
  (`read_occasion`, default for anything unmapped). The model
  proposes with its own taste; the rules only make sure a damaged garment (a hole, a tear) gives way to an
  undamaged one of the same category and a stained one to an unstained one (`_flaw`: damage weighs more than
  any stain; else it stays and the web says its flaw with the outfit, `outfitNote`, which has the words for
  each kind of garment; a damaged accessory, pair of socks or tights is left out and said so), a wrinkled one
  to its identical twin (the rationale says so, `twin_wrinkled`; without a twin it stays and the web says it may
  need ironing), one garment per category, a top with a bottom (or a one-piece) and shoes, and no clash (at most one pattern and one strong colour; neutrals
  and denim go with anything), fixed with a same-category garment or said as a warning. Where each category
  goes is in the groups at the top of `stylist.py`; accessories, socks and tights are never needed and never
  count for the occasion, and underwear is never part of an outfit. Clothes for home (`sleepwear`, or `wear` home alone) are left out for any occasion but staying
  home (`wearable`), and the rationale says so; when nothing else is left the outfit is empty, said
  honestly, with a gap. Otherwise fit never overrules the model: `mismatch` (formality distance, plus
  `WEAR_MISS` for the wrong kind) only ranks what the rules pick, and a swap that changes the look replaces
  its rationale. `rules_outfit` picks the combination with the least stain and fewest clashes when the model
  fails. Then the day (`day_rules`): a layer for a cool evening (cardigan, jacket, blazer or coat), an
  umbrella for rain, and `gaps` when the clothes cannot cover the occasion's formality, the cold, the rain or
  a stain, each also said as a warning.
- `prompts/*.md`: one per call, filled by `prompts.load()`. `eval.py`: accuracy on our own photos.

## Rules
- Spoken free text is warm and natural, like a friend, addressing the user directly (a line in every prompt).
- Prompts never ask for coordinates (use `Zone`, or a cell of a drawn grid), ids, or prose frame problems (use `FrameIssue`), and
  never claim an item is clean: "no visible stain".
- The model reports `stain_score`; only `schemas.stain_level()` turns it into a `StainLevel`.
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
