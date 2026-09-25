# AI & stylist (C)

## Wiring
- Every LLM call goes through `llm.py` (provider-agnostic). Prompts live in `prompts/*.md`.
- `analyze()` and `recommend()` in `api/main.py` call into this package when `MOCK` is off.
- Use the provider's structured output or tool schema generated from the Pydantic models
  (`DetectedGarment`, `Recommendation`); prompts never contain hand-written JSON as the contract.
- Validate; on failure retry once. Then: analyze returns `ErrorCode.LLM_INVALID_JSON` or `LLM_FAILED`
  (there is no rule-based image analysis); recommend falls back to the stylist rules.
- Pass the model's garments through `assign_ids()` from `models.py`; never trust ids from the model.
- The stain confidence threshold that maps the model's score to `StainLevel` is defined once, here.
- When `lang` is `el`, Latin letters in `color`, `tactile_cue`, `rationale` or `cleaning_tip` fail validation
  and trigger the retry: Greek TTS reads English words badly.
- Upstream timeout shorter than the web client's 30 s, mapped to `ErrorCode.TIMEOUT`.

## Prompt rules
- Never ask for coordinates (use `Zone`) and never ask for ids.
- Frame problems come back as `FrameIssue` codes, not prose.
- Never claim an item is clean; the rationale says "δεν βλέπω λεκέ" / "no stain visible".

## Stylist rules (pure functions in `stylist.py`, no network, tested)
- Occasion → allowed formality range, with an explicit mapping table and a default range for anything
  unmapped (never raises).
- Among similar items (same category, similar color) prefer the lower stain level; never pick a stained
  item when an unstained one of the same category exists (if forced, add a warning).
- Every outfit id must exist in the inventory.
- `rationale`: ≤ 2 sentences; says when the duplicate without a visible stain was chosen.
- Step 1: weather (min/max/evening) and mood go into the recommend prompt; care labels get their own prompt.

## Eval (`eval.py`)
- Fixtures: 15 to 30 photos of our own clothes in `api/tests/fixtures/`, incl. two near-identical items,
  one of them stained.
- Reports count accuracy, category accuracy, stain precision and stain recall separately (a missed stain
  is worse than a false one), and appends a row to `eval_runs.csv`: model, prompt hash, image long edge,
  quality, metrics. Run it after every prompt or model change; it also settles B's image constants.
