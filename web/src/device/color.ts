// Colour on the device: CIE Lab, colour difference (CIEDE2000 for naming, the plain distance for speed), a
// seeded k-means, and the nearest named colour. No model: the pixels of the garment are enough.
import type { ColorFamily } from '../api/client';
import type { ColorKey } from '../i18n/vision';

export type Lab = [number, number, number];

const LINEAR = Array.from({ length: 256 }, (_, i) => {
  const c = i / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});
const EPSILON = 216 / 24389;
const KAPPA = 24389 / 27;
const f = (t: number) => (t > EPSILON ? Math.cbrt(t) : (KAPPA * t + 16) / 116);

/** sRGB 0..255 to CIE Lab under D65, written at `out[at]`, `out[at + 1]`, `out[at + 2]`: no array per pixel. */
export function labInto(out: Float32Array | number[], at: number, r: number, g: number, b: number): void {
  const R = LINEAR[r];
  const G = LINEAR[g];
  const B = LINEAR[b];
  const fx = f((0.4124564 * R + 0.3575761 * G + 0.1804375 * B) / 0.95047);
  const fy = f(0.2126729 * R + 0.7151522 * G + 0.072175 * B);
  const fz = f((0.0193339 * R + 0.119192 * G + 0.9503041 * B) / 1.08883);
  out[at] = 116 * fy - 16;
  out[at + 1] = 500 * (fx - fy);
  out[at + 2] = 200 * (fy - fz);
}

/** sRGB 0..255 to CIE Lab under D65. */
export function toLab(r: number, g: number, b: number): Lab {
  const lab: Lab = [0, 0, 0];
  labInto(lab, 0, r, g, b);
  return lab;
}

export function hexToLab(hex: string): Lab {
  const n = parseInt(hex.slice(1), 16);
  return toLab((n >> 16) & 255, (n >> 8) & 255, n & 255);
}

/** The plain distance in Lab (CIE76): fast, for pixels (Math.hypot is several times slower). */
export function distance(a: Lab, b: Lab): number {
  const dL = a[0] - b[0];
  const da = a[1] - b[1];
  const db = a[2] - b[2];
  return Math.sqrt(dL * dL + da * da + db * db);
}

/** The distance from the pixel at `lab[i * 3]` to a colour, without an array per pixel. */
export function distanceAt(lab: Float32Array, i: number, c: Lab): number {
  const dL = lab[i * 3] - c[0];
  const da = lab[i * 3 + 1] - c[1];
  const db = lab[i * 3 + 2] - c[2];
  return Math.sqrt(dL * dL + da * da + db * db);
}

export const chroma = (lab: Lab): number => Math.hypot(lab[1], lab[2]);

const rad = (deg: number) => (deg * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;

/** CIEDE2000 (Sharma, Wu and Dalal 2005): how different two colours look, for naming them. */
export function deltaE2000([L1, a1, b1]: Lab, [L2, a2, b2]: Lab): number {
  const C1 = Math.hypot(a1, b1);
  const C2 = Math.hypot(a2, b2);
  const Cm = (C1 + C2) / 2;
  const G = 0.5 * (1 - Math.sqrt(Cm ** 7 / (Cm ** 7 + 25 ** 7)));
  const a1p = (1 + G) * a1;
  const a2p = (1 + G) * a2;
  const C1p = Math.hypot(a1p, b1);
  const C2p = Math.hypot(a2p, b2);
  const h = (b: number, a: number) => (b === 0 && a === 0 ? 0 : (deg(Math.atan2(b, a)) + 360) % 360);
  const h1p = h(b1, a1p);
  const h2p = h(b2, a2p);
  const dLp = L2 - L1;
  const dCp = C2p - C1p;
  let dhp = 0;
  if (C1p * C2p !== 0) {
    dhp = h2p - h1p;
    if (dhp > 180) dhp -= 360;
    else if (dhp < -180) dhp += 360;
  }
  const dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin(rad(dhp / 2));
  const Lpm = (L1 + L2) / 2;
  const Cpm = (C1p + C2p) / 2;
  let hpm = h1p + h2p;
  if (C1p * C2p !== 0) {
    if (Math.abs(h1p - h2p) <= 180) hpm = (h1p + h2p) / 2;
    else hpm = h1p + h2p < 360 ? (h1p + h2p + 360) / 2 : (h1p + h2p - 360) / 2;
  }
  const T =
    1 -
    0.17 * Math.cos(rad(hpm - 30)) +
    0.24 * Math.cos(rad(2 * hpm)) +
    0.32 * Math.cos(rad(3 * hpm + 6)) -
    0.2 * Math.cos(rad(4 * hpm - 63));
  const dTheta = 30 * Math.exp(-(((hpm - 275) / 25) ** 2));
  const Rc = 2 * Math.sqrt(Cpm ** 7 / (Cpm ** 7 + 25 ** 7));
  const Sl = 1 + (0.015 * (Lpm - 50) ** 2) / Math.sqrt(20 + (Lpm - 50) ** 2);
  const Sc = 1 + 0.045 * Cpm;
  const Sh = 1 + 0.015 * Cpm * T;
  const Rt = -Math.sin(rad(2 * dTheta)) * Rc;
  return Math.sqrt((dLp / Sl) ** 2 + (dCp / Sc) ** 2 + (dHp / Sh) ** 2 + Rt * (dCp / Sc) * (dHp / Sh));
}

export type Cluster = { center: Lab; share: number };

/**
 * k-means in Lab, seeded so the same pixels always give the same colours: the first centre is the mean, each
 * next one the point farthest from those chosen. Clusters by size, biggest first.
 */
export function kmeans(points: Lab[], k: number, iterations = 12): Cluster[] {
  if (points.length === 0) return [];
  const mean = (list: Lab[]): Lab => {
    const s = list.reduce<Lab>((acc, p) => [acc[0] + p[0], acc[1] + p[1], acc[2] + p[2]], [0, 0, 0]);
    return [s[0] / list.length, s[1] / list.length, s[2] / list.length];
  };
  const centers: Lab[] = [mean(points)];
  while (centers.length < Math.min(k, points.length)) {
    let far = points[0];
    let best = -1;
    for (const p of points) {
      const d = Math.min(...centers.map((c) => distance(p, c)));
      if (d > best) [best, far] = [d, p];
    }
    if (best <= 0) break;
    centers.push(far);
  }
  let groups: Lab[][] = [];
  for (let it = 0; it < iterations; it++) {
    groups = centers.map(() => []);
    for (const p of points) {
      let nearest = 0;
      for (let c = 1; c < centers.length; c++) if (distance(p, centers[c]) < distance(p, centers[nearest])) nearest = c;
      groups[nearest].push(p);
    }
    groups.forEach((g, c) => {
      if (g.length) centers[c] = mean(g);
    });
  }
  return centers
    .map((center, c) => ({ center, share: groups[c].length / points.length }))
    .filter((cluster) => cluster.share > 0)
    .sort((a, b) => b.share - a.share);
}

/** What each named colour looks like on fabric in a photo, and its family for the outfit rules. */
const PALETTE: Record<Exclude<ColorKey, 'multi'>, { hex: string; family: ColorFamily }> = {
  white: { hex: '#F2F2EE', family: 'white' },
  cream: { hex: '#EEE3C8', family: 'white' },
  beige: { hex: '#D4BF9C', family: 'beige' },
  camel: { hex: '#BF9461', family: 'beige' },
  light_grey: { hex: '#C4C4C2', family: 'grey' },
  grey: { hex: '#8A8A88', family: 'grey' },
  dark_grey: { hex: '#4B4B4B', family: 'grey' },
  black: { hex: '#1D1D1F', family: 'black' },
  brown: { hex: '#7A4E2D', family: 'brown' },
  dark_brown: { hex: '#47301F', family: 'brown' },
  navy: { hex: '#1F2944', family: 'navy' },
  blue: { hex: '#2F5DA8', family: 'blue' },
  light_blue: { hex: '#9CC3E6', family: 'blue' },
  teal: { hex: '#2A6E73', family: 'blue' },
  turquoise: { hex: '#3DB5AE', family: 'blue' },
  green: { hex: '#3C8A3E', family: 'green' },
  dark_green: { hex: '#24452C', family: 'green' },
  olive: { hex: '#6A6A2F', family: 'green' },
  khaki: { hex: '#A69D69', family: 'beige' },
  mint: { hex: '#A6DABF', family: 'green' },
  lime: { hex: '#B6D633', family: 'green' },
  yellow: { hex: '#E9C93B', family: 'yellow' },
  mustard: { hex: '#C7A027', family: 'yellow' },
  orange: { hex: '#E07A2D', family: 'orange' },
  coral: { hex: '#EF7F6E', family: 'orange' },
  red: { hex: '#C0282D', family: 'red' },
  burgundy: { hex: '#6D1F2A', family: 'red' },
  pink: { hex: '#F1A5C0', family: 'pink' },
  fuchsia: { hex: '#D5398A', family: 'pink' },
  purple: { hex: '#6A3F9F', family: 'purple' },
  lilac: { hex: '#B8A1D5', family: 'purple' },
};
const NAMED = Object.entries(PALETTE).map(([key, { hex, family }]) => ({
  key: key as Exclude<ColorKey, 'multi'>,
  family,
  lab: hexToLab(hex),
}));

/** The named colour that looks closest (CIEDE2000), and its family. */
export function nameColor(lab: Lab): { key: ColorKey; family: ColorFamily } {
  let best = NAMED[0];
  for (const c of NAMED) if (deltaE2000(lab, c.lab) < deltaE2000(lab, best.lab)) best = c;
  return { key: best.key, family: best.family };
}

/** The family of a named colour: "multi" for several. */
export const familyOf = (key: ColorKey): ColorFamily => (key === 'multi' ? 'multi' : PALETTE[key].family);
