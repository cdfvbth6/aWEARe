import { describe, expect, it } from 'vitest';
import { hidePreview, showPreview, watchPreview } from './preview';

const stream = (id: string) => ({ id }) as MediaStream;

describe('camera preview', () => {
  it('shows the open stream to every watcher, also one that comes later, until it stops', () => {
    const a = stream('a');
    const seen: (MediaStream | null)[] = [];
    const later: (MediaStream | null)[] = [];
    const stop = watchPreview((s) => seen.push(s));
    showPreview(a);
    const stopLater = watchPreview((s) => later.push(s));
    hidePreview(a);
    stop();
    stopLater();
    expect(seen).toEqual([null, a, null]);
    expect(later).toEqual([a, null]);
  });

  it('a session that stops late never hides the next one', () => {
    const [old, next] = [stream('old'), stream('next')];
    showPreview(old);
    showPreview(next);
    hidePreview(old);
    const seen: (MediaStream | null)[] = [];
    watchPreview((s) => seen.push(s))();
    expect(seen).toEqual([next]);
    hidePreview(next);
  });
});
