# On-device version (C, with A for the wiring)

The same app with no image leaving the phone: `VITE_VISION=device` (set by `python scripts/dev.py --device` or
`start-device.cmd`) makes `App.tsx` use `deviceDeps` (`deps.ts`), which keeps the api only for words: the outfit and
its colours (`/api/recommend`), the washing (`/api/care`) and the voice (`/api/speak`). Everything that sees is here:
the analysis, the live framing, the stain's spot and the care label. Vercel never sets it, so the deployed app is the
API version, and Vite leaves this folder out of its build. Local only for now (the owner's decision).

## How it sees (`analyze.ts`, the same `Inventory` as `/api/analyze`)
1. Garments (`segment.ts`): on a 256 px copy, the surface's colours are learnt from the frame's border (k-means,
   two colours for a striped bedspread), every pixel far from them is a garment's, the mask is closed and opened,
   what it encloses is filled (a hole stays part of its garment), and each connected piece is one garment. A
   garment cut off at a corner covers up to a quarter of the border: `SURFACE_MIN_SHARE` keeps it from being
   taken for the surface. Garments must not touch each other: two that touch are one piece.
2. The light: a nearly grey surface (a white sheet under warm light) makes the white balance (`whiteBalance`).
3. What each one is (`embed.ts`, `classify.ts`, `prompts.ts`): the garment cut out on white, square, as a product
   photo, goes to Marqo-FashionSigLIP (Apache-2.0) through Transformers.js: WebGPU at q4f16 (54 MB) where the
   browser has it, else WebAssembly at q8 (94 MB), downloaded once from Hugging Face and kept by the browser. Its
   vector is compared with the vectors of short product descriptions (`prompts.ts`), made once by
   `npm run gen:labels` into `public/models/fashion-labels.json`, so the phone runs only the image half. The kind,
   its variant (sneakers, suit trousers, a polo), the pattern and the fabric; below `MIN_KIND_PROBABILITY` it is
   "other", never a guess. Denim trousers are jeans.
4. What the kind tells (`rules.ts`): formality, occasions (`wear`) and what the hand feels, refined by the variant
   and the fabric (silk dresses up, sporty fabric down; a fabric cue never over a part such as a hood).
5. Colour (`color.ts`): k-means on the garment's inner pixels at 1024 px, the biggest cluster named by CIEDE2000
   against a palette (`PALETTE`), the second one only for a stripe, a check or a print; words in `i18n/vision.ts`,
   agreeing with the noun in Greek.
6. Stains and holes (`defects.ts`): the garment's own colours are learnt (a print's too); a compact blob unlike
   all of them and darker than the fabric is a stain (coffee, wine, oil, ink and dirt all darken; glare and a white
   logo are lighter); one that looks like the surface, as light or up to `HOLE_SHADE` darker, round rather than a
   long gap, is a hole. Kept only when the second frame shows it at the same spot (glare moves); with one frame a
   stain is at most "possible", and "likely" needs the contrast of `STAIN_LIKELY_FROM`. On a printed garment no
   stain is said rather than a false one. No kind and no tip: the device cannot tell coffee from oil.
7. Pairs (shoes, socks, gloves) lying apart become one garment; zones, `from_left`, cut off edges and the ids as
   the api numbers them (`place.ts`).

## The rest
- Live framing (`look.ts`): the segmentation alone on every live frame: where the garments lie and which edge cuts
  one off, so the shot waits for a clean view. What they are waits for the analysis. Hand guidance uses the
  analysis's zone, with no live view (a hand in the frame would look like one more garment).
- Stain pointing (`locate.ts`): the close-up without the grid (`pointStain(locate, options, false)` in
  `camera/stain.ts`), the strongest mark unlike the fabric, answered as a cell of `STAIN_GRID`, or none.
- Care label (`label.ts`): Tesseract.js reads the printed words in English and Greek, the temperature only with
  degrees, symbols by the words beside them. Pictograms alone are not read: the label is said unreadable.
- Failing: the model downloaded once; offline the first time it is "no connection", later it works offline.
- Every tunable value is in `config.ts`, [PROVISIONAL] until `npm run eval:device` settles it.

## Measuring
- Unit tests on synthetic scenes (`testData.ts`): `npm test`, no network, no model.
- `npm run eval:device -- --dir ../eval/set` runs this version on the accuracy test set of `ml/eval_scenes/`
  (its `flatlay/` scenes and `closeups_plain/`), on the computer's CPU, and writes rows `score.py` reads, so both
  versions are scored the same way. Needs `npm run gen:labels` first. See `ml/eval_scenes/README.md`.
