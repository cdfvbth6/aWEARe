import { SHAKE_WINDOW_MS } from './config';

export interface MotionReading {
  /** Degrees away from lying flat; null until the orientation sensor reports. */
  tiltDeg: number | null;
  /** Peak rotation speed over the last SHAKE_WINDOW_MS, in degrees/s; null without a gyroscope. */
  rotationRate: number | null;
}

export interface MotionSensor {
  read(): MotionReading;
  stop(): void;
}

/**
 * Angle between the phone and lying flat, from DeviceOrientation beta and gamma (degrees).
 * Holding the phone over the clothes with the camera pointing down counts as flat: 0°.
 */
export function tiltFromFlat(beta: number, gamma: number): number {
  const rad = Math.PI / 180;
  const cos = Math.cos(beta * rad) * Math.cos(gamma * rad);
  return Math.acos(Math.min(1, Math.max(-1, cos))) / rad;
}

/**
 * Listens to the orientation and motion sensors. Android Chrome needs no permission; where
 * sensors are missing or blocked (desktop, iOS without permission) readings stay null and
 * guidance skips those checks.
 */
export function startMotion(): MotionSensor {
  let tiltDeg: number | null = null;
  let hasGyro = false;
  const rates: { t: number; v: number }[] = [];

  const onOrientation = (e: DeviceOrientationEvent) => {
    if (e.beta !== null && e.gamma !== null) tiltDeg = tiltFromFlat(e.beta, e.gamma);
  };
  const onMotion = (e: DeviceMotionEvent) => {
    const r = e.rotationRate;
    if (!r || r.alpha === null || r.beta === null || r.gamma === null) return;
    hasGyro = true;
    const now = performance.now();
    rates.push({ t: now, v: Math.hypot(r.alpha, r.beta, r.gamma) });
    while (rates.length > 0 && now - rates[0].t > SHAKE_WINDOW_MS) rates.shift();
  };
  window.addEventListener('deviceorientation', onOrientation);
  window.addEventListener('devicemotion', onMotion);

  return {
    read() {
      if (!hasGyro) return { tiltDeg, rotationRate: null };
      // A working gyroscope that sent nothing recently means the phone is still.
      const since = performance.now() - SHAKE_WINDOW_MS;
      const rotationRate = rates.reduce((peak, s) => (s.t >= since ? Math.max(peak, s.v) : peak), 0);
      return { tiltDeg, rotationRate };
    },
    stop() {
      window.removeEventListener('deviceorientation', onOrientation);
      window.removeEventListener('devicemotion', onMotion);
    },
  };
}
