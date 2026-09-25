// Test page for the camera module (role B): live guidance readings, capture stats and the frames sent.
// Used to calibrate config.ts on the demo phone and to shoot test fixtures of our own clothes.
// Dev-only strings, so no i18n here.

import { keepScreenOn } from '../../voice/wakeLock';
import { startCamera, type Camera } from '../camera';
import { canTakePhoto } from '../capture';
import { MAX_ROTATION_RATE, MAX_TILT_DEG, MIN_BRIGHTNESS, READY_HOLD_MS } from '../config';
import { startScan, type Scan } from '../scan';
import type { CaptureSource, GuidanceState, Shot } from '../types';

const el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const video = el<HTMLVideoElement>('video');
const startBtn = el<HTMLButtonElement>('start');
const shootBtn = el<HTMLButtonElement>('shoot');
const againBtn = el<HTMLButtonElement>('again');
const torchBtn = el<HTMLButtonElement>('torch');
const autoBox = el<HTMLInputElement>('auto');
const sourceSel = el<HTMLSelectElement>('source');
const info = el<HTMLPreElement>('info');
const live = el<HTMLPreElement>('live');
const result = el<HTMLPreElement>('result');
const img = el<HTMLImageElement>('photo');
const save = el<HTMLAnchorElement>('save');

let camera: Camera | null = null;
let scan: Scan | null = null;
let scanning = false;
let torchOn = false;
let shotStart = 0;

startBtn.onclick = async () => {
  startBtn.disabled = true;
  const res = await startCamera(video);
  if (!res.ok) {
    info.textContent = `Camera error: ${res.reason}`;
    startBtn.disabled = false;
    return;
  }
  camera = res.camera;
  keepScreenOn(); // the tester holds the phone still for a while; lasts until the page closes
  const s = camera.track.getSettings();
  info.textContent = [
    `camera:      ${s.width}×${s.height}, facing ${s.facingMode ?? '?'}`,
    `takePhoto(): ${canTakePhoto() ? 'yes' : 'no'}`,
    `torch:       ${camera.hasTorch ? 'yes' : 'no'}`,
  ].join('\n');
  startBtn.hidden = true;
  shootBtn.disabled = false;
  torchBtn.disabled = !camera.hasTorch;
  beginScan();
};

againBtn.onclick = beginScan;
autoBox.onchange = beginScan;
sourceSel.onchange = beginScan;

shootBtn.onclick = async () => {
  if (!scanning) beginScan();
  const r = await scan?.captureNow();
  if (r && !r.ok) result.textContent = `No shot: ${r.reason}`;
};

torchBtn.onclick = async () => {
  if (camera && (await camera.setTorch(!torchOn))) torchOn = !torchOn;
};

function beginScan(): void {
  if (!camera) return;
  scan?.stop();
  scanning = true;
  againBtn.hidden = true;
  scan = startScan(
    camera,
    {
      onState: showState,
      onShutter: () => {
        shotStart = performance.now();
      },
      onCaptured: showShot,
    },
    { shot: { source: sourceSel.value as CaptureSource }, autoCapture: autoBox.checked },
  );
}

const fmt = (v: number | null, unit: string) => (v === null ? 'n/a' : `${v.toFixed(0)}${unit}`);

function showState(s: GuidanceState): void {
  live.textContent = [
    `issue:       ${s.issue ?? 'none, ready'}`,
    `ready for:   ${Math.round(s.readyForMs)} / ${READY_HOLD_MS} ms`,
    `brightness:  ${s.brightness.toFixed(0)} (min ${MIN_BRIGHTNESS})`,
    `tilt:        ${fmt(s.tiltDeg, '°')} (max ${MAX_TILT_DEG}°)`,
    `rotation:    ${fmt(s.rotationRate, '°/s')} (max ${MAX_ROTATION_RATE}°/s)`,
  ].join('\n');
}

function showShot(s: Shot): void {
  scanning = false;
  const kb = s.framesB64.map((b64) => Math.round((b64.length * 3) / 4 / 1024));
  const frames = s.scores
    .map((score, i) => {
      const sent = s.chosen.indexOf(i);
      return sent < 0 ? score.toFixed(2) : `[${sent + 1}: ${score.toFixed(2)}]`;
    })
    .join(' ');
  result.textContent = [
    `source:      ${s.source}${s.source === sourceSel.value ? '' : ' (fallback)'}`,
    `jpeg:        ${s.framesB64.length} × ${s.width}×${s.height}, ${kb.join(' + ')} KB`,
    `brightness:  ${s.brightness.toFixed(0)}`,
    `frames:      ${frames}  ([n: score] = sent n-th)`,
    `took:        ${Math.round(performance.now() - shotStart)} ms`,
  ].join('\n');
  // The first frame sets the zones, so that is the one shown and saved as a fixture.
  const url = `data:image/jpeg;base64,${s.framesB64[0]}`;
  img.src = url;
  img.hidden = false;
  save.href = url;
  save.download = `fixture-${Date.now()}.jpg`;
  save.hidden = false;
  againBtn.hidden = false;
}
