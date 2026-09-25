// Camera and microphone permission, asked once at the start of a session and announced by voice first,
// so no system dialog pops up in the middle of the flow. Nothing is recorded while asking.
import type { Access } from '../voice/types';
import { errorName, openRearStream } from './camera';

type Known = Exclude<Access, 'unknown'>;
const NAMES = ['camera', 'microphone'] as const;

/** Denied if either is, granted only if both are; anything else means the browser will ask. */
export function combine(states: PermissionState[]): Known {
  if (states.includes('denied')) return 'denied';
  return states.every((state) => state === 'granted') ? 'granted' : 'prompt';
}

/**
 * VoiceDeps.watchAccess: the permission now and after every change (e.g. the user allowed it in the site
 * settings). Where the Permissions API cannot tell, 'prompt': asking once more is harmless.
 */
export function watchAccess(onChange: (access: Known) => void): () => void {
  let stopped = false;
  const statuses: PermissionStatus[] = [];
  const report = () => {
    if (!stopped) onChange(combine(statuses.map((status) => status.state)));
  };
  if (!navigator.permissions?.query) {
    onChange('prompt');
    return () => {};
  }
  Promise.all(NAMES.map((name) => navigator.permissions.query({ name: name as PermissionName }))).then(
    (result) => {
      statuses.push(...result);
      for (const status of result) status.addEventListener('change', report);
      report();
    },
    () => {
      if (!stopped) onChange('prompt');
    },
  );
  return () => {
    stopped = true;
    for (const status of statuses) status.removeEventListener('change', report);
  };
}

/**
 * VoiceDeps.requestAccess: opens the rear camera and the microphone together, which makes the browser ask
 * once, and closes them at once. False only when the user refused; any other failure (no camera, camera
 * busy) is left to the capture, which already has a phrase for it.
 */
export async function requestAccess(): Promise<boolean> {
  if (!navigator.mediaDevices?.getUserMedia) return true;
  try {
    const stream = await openRearStream(true);
    for (const track of stream.getTracks()) track.stop();
    return true;
  } catch (err) {
    const name = errorName(err);
    return name !== 'NotAllowedError' && name !== 'SecurityError';
  }
}
