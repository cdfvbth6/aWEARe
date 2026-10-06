# Camera (B)

- `capture(options)` in `video.ts` is `VoiceDeps.capture` (types in `web/src/voice/deps.ts`): it films with
  the guided scan (`scan.ts`), speaks what to fix through `onHint` (rate limits in `hints.ts`: which way to move
  the phone for a garment cut off, or when every garment lies off to one side, `offCenter`), takes the
  frames once the view is good or after `SCAN_TIMEOUT_MS`, and turns the camera off as soon as the signal
  aborts. A too dark frame returns `{ ok: false, reason: 'too_dark' }` without sending.
- Permission (`access.ts`): `watchAccess` reads camera and microphone through the Permissions API, and
  `requestAccess` opens both at once (one browser dialog) and closes them at once. The voice flow decides
  when, so no dialog ever pops up in the middle of filming.
- Stain pointing (`stain.ts`, Roadmap Step 2 priority): one camera session for the close-up and the
  pointing, so the frame the stain was found on is the frame the fingertip is guided on. `scanOnce` takes
  one sharp frame, `grid.ts` draws the numbered `STAIN_GRID` grid on it, `/api/stain` answers the cell,
  and `followFingertip` (shared with LOCATE) guides the hand to `stainZone(cell)`: a zone of `STAIN_ZONE_SHARE`
  of the frame around the cell, since a cell alone was too small to find by touch (the owner's test). The hand is
  there when the index fingertip or the middle of the palm rests in it for `FOUND_HOLD_MS`, a moment outside
  (`FOUND_GRACE_MS`, a tremor) forgiven, for `STAIN_GUIDE_TIMEOUT_MS` at most. The tilt is watched: a phone that
  moved more than `STAIN_MOVED_TILT_DEG` hears "κράτα το κινητό σταθερό". With `keepOpen` (the demo's `STAIN_ONCE`) the
  camera goes on showing after the attempt, whatever came of it, until the flow leaves the stain and `STAIN_LINGER_MS`
  more (`keepShowing`), so the image plays while the hand is sent left and the stain is said found; the next stain
  pointing turns it off at once.
- Stain dataset page (`dev/stain.html`): a close-up of our own clothes, a box dragged around each stain,
  and three downloads (raw JPEG, the same with the grid, label JSON) for `api/tests/fixtures/stains/`.
- Live view (`live.ts`, wired in `App.tsx`): a 640 px frame to `/api/live` every 2.5 s, never two at once.
  Its framing problems become hints (`pickHint` in `hints.ts`: phone fixes first, then framing, then once
  "no garment yet"), and the automatic shot waits for a fresh clean view. Scan memory (`memory.ts`, in
  RAM only): each garment the live view sees is numbered once, in the order it came into view, and kept even
  after it leaves the frame; the model matches it to the ones named before (`seen`). New ones are named at
  once, never rate limited ("Ρούχο τρία, τζιν σκούρο μπλε."), and the live frames that brought them are
  kept until the shot: up to `SCAN_FRAMES_SENT`, those showing the most garments the shot does not, go with
  the analysis. In LOCATE and CARE (`guide` in `hand.ts`) the live view runs too: it finds the garment by its
  number wherever it is in the frame now, so the hand is guided to where it lies after the phone moved; out
  of view for `LOST_AFTER_VIEWS` fresh views in a row (a hand can hide it from one) it says to move the phone
  ('lost'), then 'spotted' when it is back. Without a live view, the zone the analysis gave. After
  two failures in a row it stops holding the shot back, so a bad network never blocks the capture.
- `captureCloseUp()` in `closeup.ts` is `VoiceDeps.captureCloseUp` for care labels: no guided scan, the light
  check and the sharpest frames from full-resolution photos where the browser offers them.

- Two captures per analysis, the front and then the back (garments turned over in place), `FRAMES_SENT` (2)
  frames each, so the model sees as many images as one side of four did.
- Rear camera via getUserMedia, never the selfie one on a phone: `openRearStream()` asks for
  `exact: 'environment'` first and falls back to `ideal` only on a device without a rear camera. Send one to `MAX_FRAMES` JPEG frames of the same view from the live video
  (limits in `api/models.py`), each as base64 without the `data:` prefix. The first frame sets the zones.
- Every tunable value lives in `config.ts` [PROVISIONAL]; calibrate on the demo phone with `dev/index.html`
  (`npm run dev:phone`, then open `/src/camera/dev/`). Long edge and JPEG quality must not add artifacts that
  hide or imitate a faint stain: settle them with C's `eval.py` runs, not by preference.
- Only if eval shows zone accuracy is poor: draw a labelled 3 by 3 grid before encoding and have C's prompt
  reference the labels.
- Step 2: an on-device detector could replace the live model for framing, through the same `onHint`
  path (one per 2 s at most), using the `FrameIssue` codes.
  Feature-detect everything.
- Hand guidance (`hand.ts`, LOCATE): MediaPipe HandLandmarker, VIDEO mode, on the device; the index
  fingertip gives the directions (`guideHint`), and it or the middle of the palm (`handPoints`) resting on the
  target is "εκεί είναι"; the user hears "πιο αριστερά" … "εκεί είναι".
  A hand held sideways or seen from its back is found less surely: the confidences are lowered to
  `HAND_MIN_CONFIDENCE`, and a fingertip missed for a moment is taken where it last was for `HAND_HOLD_MS`.
  The WASM is bundled from `@mediapipe/tasks-vision`; the model is loaded from `HAND_MODEL_URL` (Google)
  instead of `web/public/models/`, since `scripts/guard_paths.py` keeps model weights out of the repo.
  [PROVISIONAL] host it ourselves if the demo network is unreliable.
- `stainDetector.ts`: our own stain detector (MediaPipe ObjectDetector, model from `ml/stain_detector.ipynb`
  at `STAIN_MODEL_URL`), for the analysis photos (`stainMarks.ts` below): on the whole frame and on overlapping
  square tiles (`tiles`, sliced inference as in SAHI, since small stains are a few pixels at its input), merged to
  one detection per stain. It never sends a hand anywhere: it scored AP50 0.52 and is fooled by prints, shadows
  and glare, and stain pointing no longer narrows its zone with it (the owner wanted a bigger zone, not a point).
  Without the model file, or on any failure, it finds nothing.
- `stainMarks.ts`: the same detector on the analysis photos (the first frame of each side), on the phone, before
  they are sent: its stains go as `stain_marks` (side, zone, score). A sure one sends that garment to the api's
  second look (`api/ai/stain_check.py`), which alone decides; the marks never go into the analysis prompt. At most
  `STAIN_MARKS_MAX`, within `STAIN_MARKS_MS`, or none.
- Frames go at `MAX_LONG_EDGE` (1920 px): Gemini gets every image at high media resolution, and a small stain needs
  the pixels. The sharpest frame of a shot always goes: when it alone is over the shot's budget (`fitFrames`),
  the shot is sent at `FALLBACK_LONG_EDGE`. The stain close-up's budget is `CLOSEUP_MAX_B64_CHARS`.
- Preview (`preview.ts`, `CameraPreview.tsx`, in `App.tsx`): while any camera session is on, the whole frame is
  shown for the people around (the team, a sighted helper), from the stream `startCamera` opened. It is
  `aria-hidden` and lets taps through, so TalkBack and fingers only ever meet the voice button. Nothing is
  recorded.

