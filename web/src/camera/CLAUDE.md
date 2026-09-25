# Camera (B)

- `capture(options)` in `video.ts` is `VoiceDeps.capture` (types in `web/src/voice/deps.ts`): it films with
  the guided scan (`scan.ts`), speaks what to fix through `onHint` (rate limits in `hints.ts`), takes the
  frames once the view is good or after `SCAN_TIMEOUT_MS`, and turns the camera off as soon as the signal
  aborts. A too dark frame returns `{ ok: false, reason: 'too_dark' }` without sending.
- `captureCloseUp()` in `closeup.ts` is `VoiceDeps.captureCloseUp` for care labels: no guided scan, the light
  check and the sharpest frames from full-resolution photos where the browser offers them.
- Rear camera via getUserMedia. Send one to `MAX_FRAMES` JPEG frames of the same view from the live video
  (limits in `api/models.py`), each as base64 without the `data:` prefix. The first frame sets the zones.
- Every tunable value lives in `config.ts` [PROVISIONAL]; calibrate on the demo phone with `dev/index.html`
  (`npm run dev:phone`, then open `/src/camera/dev/`). Long edge and JPEG quality must not add artifacts that
  hide or imitate a faint stain: settle them with C's `eval.py` runs, not by preference.
- Only if eval shows zone accuracy is poor: draw a labelled 3 by 3 grid before encoding and have C's prompt
  reference the labels.
- Step 2: live detections (a garment cut off, overlapping) add framing hints through the same `onHint`
  path (one per 2 s at most), using the `FrameIssue` codes.
  MediaPipe runs on-device only; host `hand_landmarker.task` in `web/public/models/`. Feature-detect everything.
