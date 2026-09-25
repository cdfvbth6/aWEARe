# Camera (B)

- `capture()` in `capture.ts` is `VoiceDeps.capture` (wired in `web/src/App.tsx`): opens the rear camera,
  waits for exposure, checks the light, keeps the sharpest of a short burst, sends ONE JPEG as base64 without
  the `data:` prefix and turns the camera off. A too dark frame returns `{ ok: false, reason: 'too_dark' }`
  without sending. It returns only the flow's failure codes and produces no user-facing text.
- Every tunable value lives in `config.ts` [PROVISIONAL]; calibrate on the demo phone with `dev/index.html`
  (`npm run dev:phone`, then open `/src/camera/dev/`). Long edge and JPEG quality must not add artifacts that
  hide or imitate a faint stain: settle them with C's `eval.py` runs, not by preference.
- Only if eval shows zone accuracy is poor: draw a labelled 3 by 3 grid before encoding and have C's prompt
  reference the labels.
- Step 2: live detections drive spoken framing hints (one per 2 s at most), using the `FrameIssue` codes.
  MediaPipe runs on-device only; host `hand_landmarker.task` in `web/public/models/`. Feature-detect everything.
