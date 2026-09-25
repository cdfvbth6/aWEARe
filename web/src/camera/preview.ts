// The camera's live picture for the people around: the team while testing, a sighted helper, someone with some
// sight left. startCamera shows the stream it opens and stopping hides it; CameraPreview.tsx draws it. It is a
// second view of the same stream: nothing is recorded or kept.

type Listener = (stream: MediaStream | null) => void;

let current: MediaStream | null = null;
const listeners = new Set<Listener>();

function publish(stream: MediaStream | null): void {
  current = stream;
  for (const listener of listeners) listener(stream);
}

/** The stream startCamera just opened. */
export function showPreview(stream: MediaStream): void {
  publish(stream);
}

/** A stream stopped. Only the one on show is hidden: a new session may open before the old one has stopped. */
export function hidePreview(stream: MediaStream): void {
  if (current === stream) publish(null);
}

/** Calls `listener` with the stream on show now and after every change; returns an unsubscribe. */
export function watchPreview(listener: Listener): () => void {
  listeners.add(listener);
  listener(current);
  return () => {
    listeners.delete(listener);
  };
}
