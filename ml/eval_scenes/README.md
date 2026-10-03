# Accuracy experiment: garments, stains, holes and the rest

What the app gets right, what it misses, and how often it raises a false alarm, for every part that depends on
the model: garments, stains, holes, the live view, stain pointing, care labels, washing advice and the outfit
rules. The truth is known because the test set is built for it: real garment photos, with stains and holes
painted at known places.

First run: 2026-09-26, by B with Claude. Code measured: the `api/` of `main` at 94d250e. The run used `main` at
1200a05 with `b/garment-damage` and `b/live-view-schema`, which `main` has merged since; `api/` is the same, file
for file. Its files are in `runs/2026-09-26/`.

## Why
In the team's test a sock with a hole passed unnoticed, and stains were not reported. The evals in `api/ai/`
measure one thing each on one kind of photo: the stain level on fabric close-ups (which the analysis rarely even
calls a garment), the occasions, the stain cell. This experiment measures every part at once, on frames like the
app's, so a change to a prompt or a rule can be compared with numbers.

## The test set (`build.py`)
- **Photos**: the CC0 Clothing dataset, small version (`alexeygrigorev/clothing-dataset-small`, commit 1196151),
  test split, the first 8 photos of each of its 10 classes (dress, hat, longsleeve, outwear, pants, shirt, shoes,
  shorts, skirt, t-shirt): 80 photos. Each is fitted into 600 by 760 px (most are 400 px wide), so a garment
  covers about as many pixels as in a phone's frame of three garments.
- **Scenes**: 36 frames of 1920 by 1080 px, JPEG quality 85, like the app's analysis frames. Three different
  photos per frame, side by side (left, centre, right) on a plain surface. The truth for each garment: its
  dataset class, its place, its zone (`mid-left`, `center`, `mid-right`).
- **Flaws**, painted at a known place:
  - 18 stains: coffee, wine, grease and ink, each at three sizes (26, 46 and 76 px across), and 6 more. An
    irregular blot whose colour is multiplied into the fabric, so its texture shows through; coffee and wine have
    a darker rim, as a dried drop leaves.
  - 6 holes of 18 to 34 px: the surface under the garment shows through, with a darker frayed rim.
  - 12 scenes with nothing painted.
- **A flaw only goes where a sighted person would see it**:
  - inside the garment: a mask grows the surface in from the photo's border to every neighbour of nearly the
    same colour (a magic wand), and the flaw with a margin around it must lie outside that surface;
  - on even fabric, of a colour unlike every stretch of the photo's border;
  - visible: the mean change of colour it makes must be at least 35 of 255, or another garment is tried;
  - stains only on light garments without a busy print (a stain on black, or inside a print, is hidden from
    people too); holes on any garment;
  - at most 2 flaws per photo, so no garment dominates.
- **Live frames**: each scene at 640 px, JPEG quality 70, as `/api/live` gets them.
- **Close-ups** for stain pointing: a 480 by 270 crop around each stain, the stain up to 30% off centre, scaled to
  1920 by 1080 with the app's numbered 5 by 5 grid; and 8 close-ups of fabric with nothing painted.
- **Care labels**: 6 labels printed in words ("MACHINE WASH 30°C", "DO NOT BLEACH", "DRY FLAT"...), slightly turned
  and soft, with the symbol codes and temperature they stand for.
- Everything is seeded: the same photos give the same images, byte for byte, and the same truth.

## How it runs (`run.py`)
- In process, through the app's own functions, as the requests arrive from the web: `ai.analyze.analyze_frames`,
  `ai.live.look`, `ai.stain.locate_stain`, `ai.care_label.read_care_label`, `ai.care.plan_care` and
  `ai.recommend.recommend_outfit`. The analysis also keeps the model's raw `stain_score`, before the rules.
- Models: `gemini-3.8-flash` for everything but the live view, `gemini-3.5-flash-lite` for the live view.
- One front frame per scene (the app sends two per side, and the back).
- Washing advice and outfits run on the analysis' own inventories of 6 scenes, with the occasions "δουλειά",
  "καφές με φίλους", "γάμος", "βόλτα, κάτι άνετο", "βραδινή έξοδος" and "γυμναστήριο".
- 116 model calls, about 10 minutes. Each answer is saved as it arrives; a cut run goes on where it stopped.

## How it is scored (`score.py`)
- Each garment the model lists is matched to a place by the column of its zone.
- **Kind**: right when it is one the dataset class may be (the table in `score.py`: outwear may be a jacket, coat,
  blazer, cardigan or vest; pants may be trousers, jeans, leggings or sleepwear).
- **Colour**: the model's colour family against one measured from the pixels at the garment's centre. That
  measure turned out unreliable (the photos' warm light turns grey, khaki and mustard into brown), so the 57
  answers on plain garments were also checked by eye; both are below.
- **Stains**: seen when the painted garment's level is `possible` or `likely`; a false alarm when a garment with
  nothing painted has one; and the AUROC of the raw `stain_score`.
- **Holes**: seen when `damage` is not empty; a false alarm when a garment with no hole has one.
- **Stain pointing**: the right cell is one the stain's box touches (`ai.stain_dataset.cells`), within one cell
  is `ai.eval_stain.near`: the scoring of `ai.eval_stain`.
- **Care labels**: precision and recall of the symbols against the printed words, the whole label, the temperature.
- **Washing**: the wash group against the garment's colour family, with tolerance (grey may be dark or light).
- **Outfit**: on real answers, no unknown id, no two garments of one kind, no underwear, no stained garment while
  a clean one of its kind is left out, no Latin letters in the spoken rationale.
- Every rate has its 95% Wilson interval in brackets: the samples are small.

## Results of the first run
| Part | Result |
|---|---|
| Garments found | 108/108; the right count of 3 in 36/36 frames; none added |
| Kind (analysis) | 106/108 = 98% [93-99] |
| Zone | 108/108 |
| Colour family, plain garments, checked by eye | 49/57 = 86% [75-93] (against the pixel measure: 33/57) |
| Stains seen | 14/18 = 78% [55-91]: small 6/6, medium 3/6, large 5/6; wine 5/5, ink 4/4, coffee 3/5, grease 2/4 |
| Stain false alarms | 1/84 = 1% [0-6]; AUROC of the raw score 0.89 |
| Holes seen | 1/6 = 17% [3-56]; false alarms 0/102 |
| Live view, kind | 103/108 = 95% [90-98]; the right count in 36/36 frames |
| Stain pointing | a cell for 14/18 stains = 78% [55-91]; the right cell 14/14 = 100% [78-100]; a cell on clean fabric 1/8 |
| Care labels | 6/6 whole labels; symbols 27/27; temperature 6/6 |
| Washing | wash group fits the colour 17/18 = 94% [74-99] |
| Outfit rules | none broken in 6 real outfits |
| Time | analysis median 7.9 s (one frame), live view 1.6 s, stain pointing 3.5 s |

What the numbers show:
1. **Holes are the biggest gap**: only the largest (34 px) was reported, as "μεγάλη τρύπα χαμηλά στη δεξιά
   πλευρά". The holes of 18 to 30 px were not reported at all, not even as stains. This is the sock.
2. **Stains are missed on grey or shiny fabric**, where they look like shadows: all 4 misses are coffee and grease
   on a grey and a silver jacket, and grease on a light blue skirt. Every stain on other fabric was seen, the small
   ones too, with the right place ("στον καβάλο", "στο δεξί γόνατο"). The one false alarm was on a busy pink print.
3. **Stain pointing is exact when it answers**: 14 of 14 in the right cell. It missed the same grey and silver
   jackets, and took a black sewn patch on a sweater for "μικρός λεκές".
4. **Colours**: 16 of the 24 disagreements with the pixel measure were the measure's error. The model's own: a black
   leather cap called "σκούρο καφέ" (3 times) and another black hat (once), a pale blue t-shirt called "λευκό"
   (twice), beige shorts called "γκρι" (twice).
5. **Kinds**: the only analysis "error", twice, is a floral dress that looks like a nightgown, called sleepwear.
   The live view also called a hooded silver puffer a hoodie (twice) and a henley t-shirt a shirt.
6. **Outfits keep every rule checked**, but two odd inventories show a gap: with no bottom among the clothes,
   "καφές" proposed a shirt alone and "γυμναστήριο" a hat alone ("ιδανικό για αθλητική δραστηριότητα"), without
   saying what is missing. A wedding with only shorts and jackets was said honestly: too casual, a `more_formal` gap.
7. Before `b/live-view-schema`, every live view call failed with a 400: no garment was named while filming.

## Limits
- Painted flaws, not real ones: real stains soak in and fade unevenly, real holes fray.
- Dataset photos: 400 px, warm indoor light, three to a frame on a plain surface rather than a real flat lay, and
  one frame per scene. The phone gives more pixels per garment and two frames per side.
- Stains only on light garments without a busy print.
- Small samples, so wide intervals; the model is not deterministic, and a second run moves a few answers.
- The colour check by eye was one person's.
- Care labels printed in words only; labels with symbols alone are not tested.

## Run it again
The test set goes outside the repo, like the other evals' datasets. From the repo root:
```bash
# 1. The test set: any Python 3.10+ with Pillow and numpy; downloads the 80 photos the first time
python ml/eval_scenes/build.py --photos ../eval/photos --out ../eval/set
# 2. Through the api code: the api's Python, GEMINI_API_KEY in the environment (as start.cmd keeps it); ~116 calls
PYTHONPATH=api api/.venv/Scripts/python ml/eval_scenes/run.py --dir ../eval/set
# 3. The report (report.txt and report.json in the same folder), no model call
PYTHONPATH=api api/.venv/Scripts/python ml/eval_scenes/score.py --dir ../eval/set
```
`score.py --dir ml/eval_scenes/runs/2026-09-26` scores the first run again from its saved answers. After a change,
run 2 and 3 on a fresh copy of the set (or a new `--dir`) and compare the reports.

## The on-device version
`web/src/device/` finds garments by how they differ from the surface, so it is run on `flatlay/`: the same scenes,
each garment cut out of its photo's own background (the magic wand mask) onto the surface, with the same flaws at
the same places; a hole there shows that surface in the garment's shade. Stain pointing runs on `closeups_plain/`,
the same close-ups without the grid. Both are written by `build.py` beside the old outputs, which should stay the same
byte for byte (the flat lay's flaws are painted from a saved random state); not yet checked by a run. From the repo root, after step 1 above and `npm run gen:labels` in `web/` (once):
```bash
cd web && npm run eval:device -- --dir ../eval/set
python ml/eval_scenes/score.py --dir ../eval/set-device
```
No api and no key; the image model runs on the computer's CPU (q8, the precision the phone uses without WebGPU).
The washing and the outfit are not run: they are the API version's text calls. Its live view never names a kind
(by design, so "kind" there is 0), and the cut out is only as good as the magic wand: a white garment on a white
studio background loses parts of itself, which counts against the device, not the test.

