// Keeps the screen on during a session: when it sleeps, the browser stops both speech APIs.
// Feature-detected; where it is missing the app works as before.

/** Requests a screen wake lock (and again whenever the page becomes visible); returns a release function. */
export function keepScreenOn(): () => void {
  if (typeof navigator === 'undefined' || !('wakeLock' in navigator)) return () => {};

  let sentinel: WakeLockSentinel | null = null;
  const request = () => {
    if (document.visibilityState !== 'visible') return;
    navigator.wakeLock.request('screen').then(
      (lock) => (sentinel = lock),
      () => {}, // denied (e.g. battery saver): nothing to tell the user
    );
  };

  request();
  document.addEventListener('visibilitychange', request);
  return () => {
    document.removeEventListener('visibilitychange', request);
    void sentinel?.release();
  };
}
