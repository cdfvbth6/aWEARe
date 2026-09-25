// Stain dataset page (roles B and C): close-ups of our own clothes with a box around each stain, for
// `python -m ai.eval_stain` and the stain detector of our own. Dev-only strings, so no i18n here.
// Label format: api/ai/stain_dataset.py. Nothing is uploaded: the files are downloaded on this device.

import { keepScreenOn } from '../../voice/wakeLock';
import { startCamera, type Camera } from '../camera';
import { drawGrid } from '../grid';
import { encodeJpeg } from '../jpeg';
import { scanOnce } from '../scan';
import { boxFromDrag, type Box } from './boxes';

const el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const video = el<HTMLVideoElement>('video');
const startBtn = el<HTMLButtonElement>('start');
const shootBtn = el<HTMLButtonElement>('shoot');
const undoBtn = el<HTMLButtonElement>('undo');
const saveBtn = el<HTMLButtonElement>('save');
const category = el<HTMLSelectElement>('category');
const color = el<HTMLInputElement>('color');
const canvas = el<HTMLCanvasElement>('image');
const status = el<HTMLPreElement>('status');

/** The close-up as the app would send it (grid drawn on the same frame) and without the grid, for training. */
let closeUp: { raw: string; grid: string; photo: ImageBitmap } | null = null;
let boxes: Box[] = [];
let camera: Camera | null = null;

startBtn.onclick = async () => {
  startBtn.disabled = true;
  const opened = await startCamera(video);
  if (!opened.ok) {
    status.textContent = `Camera error: ${opened.reason}`;
    startBtn.disabled = false;
    return;
  }
  camera = opened.camera;
  keepScreenOn();
  startBtn.hidden = true;
  shootBtn.disabled = false;
};

shootBtn.onclick = async () => {
  if (!camera) return;
  shootBtn.disabled = true;
  status.textContent = 'Hold still…';
  const shot = await scanOnce(
    camera,
    { onState: (s) => (status.textContent = `Hold still… ${s.issue ?? 'ready'}`) },
    { shot: { frames: 1 } },
    new AbortController().signal,
  );
  shootBtn.disabled = false;
  if (!shot.ok) {
    status.textContent = `No close-up: ${shot.reason}`;
    return;
  }
  const raw = shot.shot.framesB64[0];
  const photo = await createImageBitmap(await (await fetch(`data:image/jpeg;base64,${raw}`)).blob());
  // Re-encoded from the saved JPEG, so a little softer than what the app sends: eval results lean pessimistic.
  const grid = (await encodeJpeg(photo, undefined, undefined, drawGrid)).b64;
  closeUp?.photo.close();
  closeUp = { raw, grid, photo };
  boxes = [];
  canvas.width = photo.width;
  canvas.height = photo.height;
  canvas.hidden = false;
  redraw();
  status.textContent = 'Drag a box around each stain. No box: a clean close-up.';
};

let dragFrom: { x: number; y: number } | null = null;
const point = (e: PointerEvent) => {
  const r = canvas.getBoundingClientRect();
  return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
};
canvas.onpointerdown = (e) => {
  dragFrom = point(e);
  canvas.setPointerCapture(e.pointerId);
};
canvas.onpointermove = (e) => {
  if (dragFrom) redraw(boxFromDrag(dragFrom, point(e)));
};
canvas.onpointerup = (e) => {
  if (!dragFrom) return;
  const box = boxFromDrag(dragFrom, point(e));
  dragFrom = null;
  if (box) boxes.push(box);
  redraw();
};

undoBtn.onclick = () => {
  boxes.pop();
  redraw();
};

saveBtn.onclick = () => {
  if (!closeUp) return;
  const name = `stain-${Date.now()}`;
  const label = {
    image: `${name}.jpg`,
    grid_image: `${name}-grid.jpg`,
    width: closeUp.photo.width,
    height: closeUp.photo.height,
    category: category.value,
    color: color.value.trim(),
    stains: boxes,
  };
  download(label.image, `data:image/jpeg;base64,${closeUp.raw}`);
  download(label.grid_image, `data:image/jpeg;base64,${closeUp.grid}`);
  const json = new Blob([JSON.stringify(label, null, 1)], { type: 'application/json' });
  download(`${name}.json`, URL.createObjectURL(json));
  status.textContent = `Saved ${name}: ${boxes.length} stain(s). Take the next close-up.`;
};

function redraw(draft: Box | null = null): void {
  if (!closeUp) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.drawImage(closeUp.photo, 0, 0);
  ctx.lineWidth = Math.max(2, canvas.width / 300);
  const drawn: [Box, string][] = boxes.map((box) => [box, '#ff3b30']); // saved boxes red, the one being dragged yellow
  if (draft) drawn.push([draft, '#ffcc00']);
  for (const [box, style] of drawn) {
    ctx.strokeStyle = style;
    ctx.strokeRect(box.x * canvas.width, box.y * canvas.height, box.w * canvas.width, box.h * canvas.height);
  }
  undoBtn.disabled = boxes.length === 0;
  saveBtn.disabled = false;
}

function download(filename: string, href: string): void {
  const a = document.createElement('a');
  a.href = href;
  a.download = filename;
  a.click();
}
