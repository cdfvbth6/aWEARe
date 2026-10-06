// Tunable constants of the camera module, all in one place.
// [PROVISIONAL] values must be calibrated on the demo phone with the dev page (dev/index.html).

/** Resolution asked from the camera; the phone returns the closest it supports. */
export const VIDEO_IDEAL_WIDTH = 1920;
export const VIDEO_IDEAL_HEIGHT = 1080;

/**
 * Long edge of the JPEGs sent to the model (analysis, stain close-up, care label), in px. Never upscaled. Gemini
 * sees every image at a fixed token budget (1120 tokens at high media resolution, api/ai/llm.py DETAIL), so more
 * pixels than it keeps add upload time, not detail; the phone's 1920 px video frame is kept whole since a small
 * stain is only a few pixels. [PROVISIONAL] compare 1280 and 1920 px with eval_stain, see CLAUDE.md here.
 */
export const MAX_LONG_EDGE = 1920;
/** The sharpest frame always goes: when it alone is over its upload budget, the shot is sent at this long edge. */
export const FALLBACK_LONG_EDGE = 1280;
/** JPEG quality, 0 to 1. [PROVISIONAL] see CLAUDE.md here. */
export const JPEG_QUALITY = 0.85;

/** Mean luminance (0 to 255) below which a frame is too dark to send. [PROVISIONAL] */
export const MIN_BRIGHTNESS = 50;
/** Side of the tiny square used to measure brightness. */
export const BRIGHTNESS_SAMPLE_SIZE = 64;

/** After the camera starts, exposure and focus need this long before a frame is judged or sent. */
export const WARMUP_MS = 600;
/** Video frames taken per shot (about a second of video); the FRAMES_SENT sharpest are sent. [PROVISIONAL] */
export const BURST_FRAMES = 8;
/** Gap between burst frames, so each one catches a different moment of hand shake and glare. */
export const BURST_INTERVAL_MS = 100;
/**
 * Frames sent per side (front, then back) to /api/analyze, sharpest first: two sides of two frames cost the
 * model what one side of four did. At most MAX_FRAMES in api/models.py (an api test checks). [PROVISIONAL]
 */
export const FRAMES_SENT = 2;
/**
 * Scan memory (`memory.ts`): live frames sent again with the analysis, where garments came into view that the
 * shot may miss, each at most SCAN_FRAME_MAX_B64_CHARS. At most MAX_SCAN_FRAMES in api/models.py, and with both
 * sides under MAX_IMAGES_B64_CHARS (an api test checks). [PROVISIONAL]
 */
export const SCAN_FRAMES_SENT = 2;
export const SCAN_FRAME_MAX_B64_CHARS = 100_000;
/** Garments remembered in a session: MAX_SEEN in api/models.py (an api test checks). */
export const MAX_SEEN = 30;
/**
 * The least sharp frames of one side are dropped while its JPEGs together exceed this many base64 characters.
 * Both sides together stay below MAX_IMAGES_B64_CHARS in api/models.py (an api test checks).
 */
export const MAX_UPLOAD_B64_CHARS = 1_900_000;
/** Photos per shot with takePhoto() (full sensor resolution, but slower). [PROVISIONAL] */
export const PHOTO_BURST = 2;

/** Long edge of the copy used to score sharpness; much smaller would hide blur. */
export const SHARPNESS_SAMPLE_EDGE = 1024;
/** Frames are compared region by region on a GRID × GRID grid. */
export const SHARPNESS_GRID = 4;

/** Guided scan: how often one frame is checked (about 5 times per second). */
export const GUIDANCE_INTERVAL_MS = 200;
/** Brightness change between two checks above which exposure is still adjusting. [PROVISIONAL] */
export const MAX_BRIGHTNESS_DRIFT = 22;
/** Largest angle (degrees) between the phone and lying flat that still counts as level. [PROVISIONAL] */
export const MAX_TILT_DEG = 30; // a hand held phone, not a tripod (20 still asked to steady it too often)
/** Rotation speed (degrees/s) above which the phone counts as shaking. [PROVISIONAL] */
export const MAX_ROTATION_RATE = 45; // a hand's tremor is fine: the sharpest burst frame is sent
/** Window over which the peak rotation speed is taken, in ms. */
export const SHAKE_WINDOW_MS = 300;
/** Every check must pass for this long before the guided scan shoots by itself. */
export const READY_HOLD_MS = 250;
/** Spoken guidance: at most one hint this often (web/src/camera/CLAUDE.md). */
export const HINT_INTERVAL_MS = 2000;
/** The same hint again only after this long, so an unfixed problem is repeated but not nagged. */
export const HINT_REPEAT_MS = 7000;
/** Without a good view by then, shoot anyway and let analyze report the frame issues. [PROVISIONAL] */
export const SCAN_TIMEOUT_MS = 6000;

/** Live view: one small frame to /api/live this often, never two at once. [PROVISIONAL] */
export const LIVE_INTERVAL_MS = 2500;
/** A live view of a frame older than this no longer describes what the camera sees. */
export const LIVE_MAX_AGE_MS = 4000;
/** After this many failures in a row the live view is off and no longer holds the shot back. */
export const LIVE_MAX_FAILURES = 2;
/** Live frames only need to show the framing: small and fast. Under MAX_LIVE_IMAGE_B64_CHARS in api/models.py. */
export const LIVE_LONG_EDGE = 640;
export const LIVE_JPEG_QUALITY = 0.7;

/**
 * Hand guidance in LOCATE. MediaPipe's hand model is a static file loaded from Google when LOCATE first
 * guides a hand, not committed here (scripts/guard_paths.py keeps model weights out of the repo); it runs
 * on the device and no frame leaves the phone.
 */
export const HAND_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
/** One hand detection this often (about 10 per second). */
export const GUIDE_DETECT_INTERVAL_MS = 100;
/** A moving hand needs quicker words than a camera being framed. [PROVISIONAL] */
export const GUIDE_HINT_INTERVAL_MS = 1200;
export const GUIDE_REPEAT_MS = 2500;
/** No "I do not see your hand" while the camera starts and the hand comes into view. */
export const NO_HAND_GRACE_MS = 3000;
/**
 * MediaPipe finds a hand seen from the side less surely than an open one: below its default 0.5, so a hand held
 * sideways or seen from its back is still followed. [PROVISIONAL] tune on the phone.
 */
export const HAND_MIN_CONFIDENCE = 0.3;
/** A fingertip missed for a moment (a hand turning) is taken where it last was for this long, not "no hand". */
export const HAND_HOLD_MS = 700;
export const NO_HAND_REPEAT_MS = 6000;
/** The fingertip or the palm must rest on the target this long to count as found. [PROVISIONAL] */
export const FOUND_HOLD_MS = 400;
/** A hand that leaves the target for no longer than this (a tremor, a missed frame) still counts as resting there. */
export const FOUND_GRACE_MS = 400;
/** Without a hand on the garment by then, the camera turns off; the spoken location still stands. */
export const GUIDE_TIMEOUT_MS = 60_000;
/** Stain pointing: without the hand on the stain by then, it goes on as found (`STAIN_ONCE` in the flow). */
export const STAIN_GUIDE_TIMEOUT_MS = 20_000;
/**
 * With `keepOpen` (the demo), the stain's camera goes on showing this long after the flow leaves the stain: the image
 * still plays while "Εκεί είναι" is said. A new stain pointing turns it off at once. [PROVISIONAL]
 */
export const STAIN_LINGER_MS = 2500;
/**
 * LOCATE with the live view on: a garment is lost from the frame only after this many fresh views in a row did
 * not show it, since the hand reaching for it can hide it from one view. [PROVISIONAL]
 */
export const LOST_AFTER_VIEWS = 2;

/**
 * Stain pointing. The close-up gets a numbered STAIN_GRID by STAIN_GRID grid, cells 1.. row by row from the
 * top left; must equal STAIN_GRID in api/models.py (an api test checks).
 */
export const STAIN_GRID = 5;
/** The stain close-up, one frame with the grid: MAX_CLOSEUP_B64_CHARS in api/models.py (an api test checks). */
export const CLOSEUP_MAX_B64_CHARS = 1_500_000;
/**
 * The hand is guided to a zone around the stain, this share of the frame wide and high and centred on the model's
 * cell (two cells of the grid), not to the cell alone: a point was too small to find by touch. [PROVISIONAL]
 */
export const STAIN_ZONE_SHARE = 0.4;
/** The phone moved away from where the stain was located: more tilt than this since the close-up. [PROVISIONAL] */
export const STAIN_MOVED_TILT_DEG = 10;
/** How often "κράτα το κινητό σταθερό" at most. */
export const STAIN_MOVED_REPEAT_MS = 4000;
/** Proximity beep: every BEEP_FAR_MS when the fingertip is far, quickening to BEEP_NEAR_MS next to the stain. */
export const BEEP_FAR_MS = 900;
export const BEEP_NEAR_MS = 120;

/**
 * Our own stain detector (MediaPipe Model Maker, trained by ml/stain_detector.ipynb), tried on the close-up
 * before the model is asked. The file is served from web/public/models/ once the team decides to host it there;
 * until then the request fails and stain pointing asks the model as before. [PROVISIONAL]
 */
export const STAIN_MODEL_URL = '/models/stain_detector.tflite';
/** A detection below this is ignored. Tune with ai.eval_stain. [PROVISIONAL] */
export const STAIN_MIN_SCORE = 0.5;
/** Stain marks on the analysis photos (stainMarks.ts): at most this many, and no longer than this, or none. */
export const STAIN_MARKS_MAX = 12; // = MAX_STAIN_MARKS in api/models.py (an api test checks)
export const STAIN_MARKS_MS = 3000; // [PROVISIONAL] the user hears "Αναλύω τα ρούχα…" meanwhile
/**
 * The detector sees a frame at its 384 px input, where a small stain is a few pixels, and it found none of the small
 * ones on the public dataset. So it also looks at overlapping square tiles, each STAIN_TILE_SHARE of the frame's short
 * side and overlapping by STAIN_TILE_OVERLAP, and the detections are merged (sliced inference, SAHI: Akyon et al.
 * 2022). A 1920 by 1080 close-up is 8 tiles and the whole frame. [PROVISIONAL]
 */
export const STAIN_TILE_SHARE = 0.6;
export const STAIN_TILE_OVERLAP = 0.2;
/** Two detections are one stain when this share of the smaller box lies inside the other (a stain cut by a tile edge). */
export const STAIN_SAME_OVERLAP = 0.5;

