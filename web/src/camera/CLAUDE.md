# Camera (B)

- `capture(options)` in `video.ts` is `VoiceDeps.capture` (types in `web/src/voice/deps.ts`): it films with
  the guided scan (`scan.ts`), speaks what to fix through `onHint` (rate limits in `hints.ts`), takes the
  frames once the view is good or after `SCAN_TIMEOUT_MS`, and turns the camera off as soon as the signal
  aborts. A too dark frame returns `{ ok: false, reason: 'too_dark' }` without sending.
- Rear camera via getUserMedia. Send one to `MAX_FRAMES` JPEG frames of the same view from the live video
  (limits in `api/models.py`), each as base64 without the `data:` prefix. The first frame sets the zones.
- Long edge and JPEG quality live in one module here and are imported everywhere else (capture, tests,
  eval). Start at long edge 1280 px, quality 0.85 [PROVISIONAL]; quality must not add artifacts that hide or
  imitate a faint stain. Settle the values with C's `eval.py` runs, not by preference.
- Brightness = mean luminance on a canvas; the threshold lives in one constant.
- Only if eval shows zone accuracy is poor: draw a labelled 3 by 3 grid before encoding and have C's prompt
  reference the labels.
- Step 2: live detections (a garment cut off, overlapping) add framing hints through the same `onHint`
  path (one per 2 s at most), using the `FrameIssue` codes.
  MediaPipe runs on-device only; host `hand_landmarker.task` in `web/public/models/`. Feature-detect everything.
