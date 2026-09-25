import type { HandLandmarker } from '@mediapipe/tasks-vision';
import { describe, expect, it, vi } from 'vitest';
import type { LiveView, Zone } from '../api/client';
import { BEEP_FAR_MS, BEEP_NEAR_MS, GUIDE_DETECT_INTERVAL_MS, LOST_AFTER_VIEWS } from './config';
import { cellRect, type Rect } from './grid';
import { beepInterval, followFingertip, guideHint, isLost, track, zoneRect, type Tracked } from './hand';

describe('guideHint to a zone', () => {
  it('is found anywhere inside the zone', () => {
    expect(guideHint({ x: 0.9, y: 0.1 }, zoneRect('top-right'))).toBe('found');
    expect(guideHint({ x: 0.5, y: 0.5 }, zoneRect('center'))).toBe('found');
    expect(guideHint({ x: 0.34, y: 0.66 }, zoneRect('center'))).toBe('found');
  });

  it('points left or right when the hand is beside the zone', () => {
    expect(guideHint({ x: 0.1, y: 0.1 }, zoneRect('top-right'))).toBe('right');
    expect(guideHint({ x: 0.9, y: 0.5 }, zoneRect('mid-left'))).toBe('left');
  });

  it('points up or down when the hand is above or below it (up is the top of the frame)', () => {
    expect(guideHint({ x: 0.5, y: 0.9 }, zoneRect('top-center'))).toBe('up');
    expect(guideHint({ x: 0.1, y: 0.1 }, zoneRect('bottom-left'))).toBe('down');
  });

  it('moves along the axis where the hand is further off', () => {
    expect(guideHint({ x: 0.2, y: 0.95 }, zoneRect('top-center'))).toBe('up'); // far below, a little to the left
    expect(guideHint({ x: 0.05, y: 0.7 }, zoneRect('mid-right'))).toBe('right'); // far left, a little too low
  });

  it('says there is no hand when none is seen', () => {
    expect(guideHint(null, zoneRect('center'))).toBe('noHand');
  });
});

describe('guideHint to a stain cell', () => {
  it('guides to one fifth of the frame', () => {
    const cell8 = cellRect(8); // row 2, column 3 of 5
    expect(guideHint({ x: 0.5, y: 0.3 }, cell8)).toBe('found');
    expect(guideHint({ x: 0.5, y: 0.1 }, cell8)).toBe('down');
    expect(guideHint({ x: 0.75, y: 0.3 }, cell8)).toBe('left');
  });
});

describe('beepInterval', () => {
  const cell = cellRect(13); // the middle of the frame

  it('is quickest on the stain and slowest far from it', () => {
    expect(beepInterval({ x: 0.5, y: 0.5 }, cell)).toBe(BEEP_NEAR_MS);
    expect(beepInterval({ x: 0, y: 0 }, cell)).toBe(BEEP_FAR_MS);
  });

  it('quickens as the fingertip nears', () => {
    const far = beepInterval({ x: 0.1, y: 0.5 }, cell);
    const near = beepInterval({ x: 0.35, y: 0.5 }, cell);
    expect(near).toBeLessThan(far);
  });
});

describe('finding the garment again', () => {
  const view = (garments: { zone: Zone; seen_as: number | null }[]): LiveView => ({
    garments: garments.map((g) => ({ category: 'shirt', color: 'άσπρο', ...g })),
    frame_issues: [],
    garment_count: garments.length,
  });

  it('follows the garment to where the live view sees it now', () => {
    const moved = track({ zone: 'top-left', misses: 0 }, view([{ zone: 'bottom-right', seen_as: 2 }]), 2);
    expect(moved).toEqual({ zone: 'bottom-right', misses: 0 });
  });

  it('calls it lost only after two views without it (a hand can hide it from one), and finds it again', () => {
    expect(LOST_AFTER_VIEWS).toBe(2);
    let tracked: Tracked = track({ zone: 'center', misses: 0 }, view([]), 2);
    expect(isLost(tracked)).toBe(false);
    tracked = track(tracked, view([{ zone: 'center', seen_as: 3 }]), 2);
    expect(isLost(tracked)).toBe(true);
    expect(track(tracked, view([{ zone: 'top-left', seen_as: 2 }]), 2)).toEqual({ zone: 'top-left', misses: 0 });
  });

  it('says to move the phone while the garment is out of view, and when it is back', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'performance'] });
    vi.stubGlobal('HTMLMediaElement', { HAVE_CURRENT_DATA: 2 });
    const video = { readyState: 4 } as unknown as HTMLVideoElement;
    const landmarker = { detectForVideo: () => ({ landmarks: [] }) } as unknown as HandLandmarker;
    let rect: Rect | null = null;
    const hints: string[] = [];
    const controller = new AbortController();
    const done = followFingertip(video, landmarker, () => rect, { onHint: (h) => hints.push(h), signal: controller.signal });
    await vi.advanceTimersByTimeAsync(GUIDE_DETECT_INTERVAL_MS);
    expect(hints).toEqual(['lost']);
    rect = zoneRect('center');
    await vi.advanceTimersByTimeAsync(GUIDE_DETECT_INTERVAL_MS);
    expect(hints).toEqual(['lost', 'spotted']);
    controller.abort();
    expect(await done).toBe('aborted');
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });
});
