# Camera (B)

- Implement `capture(): Promise<CaptureResult>` (type in `web/src/voice/deps.ts`) and swap `stubCapture`
  for it in `web/src/App.tsx`. A too dark frame returns `{ ok: false, reason: 'too_dark' }` without sending.
- Rear camera via getUserMedia. Send ONE JPEG as base64 without the `data:` prefix.
- Long edge and JPEG quality live in one module here and are imported everywhere else (capture, tests,
  eval). Start at long edge 1280 px, quality 0.85 [PROVISIONAL]; quality must not add artifacts that hide or
  imitate a faint stain. Settle the values with C's `eval.py` runs, not by preference.
- Brightness = mean luminance on a canvas; the threshold lives in one constant.
- Only if eval shows zone accuracy is poor: draw a labelled 3 by 3 grid before encoding and have C's prompt
  reference the labels.
- Step 2: live detections drive spoken framing hints (one per 2 s at most), using the `FrameIssue` codes.
  MediaPipe runs on-device only; host `hand_landmarker.task` in `web/public/models/`. Feature-detect everything.
