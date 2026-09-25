import { describe, expect, it } from 'vitest';
import { failureReason } from './camera';

describe('failureReason', () => {
  it('reports a blocked, missing or unreachable camera as no_camera', () => {
    for (const name of ['NotAllowedError', 'SecurityError', 'NotFoundError', 'OverconstrainedError']) {
      expect(failureReason(new DOMException('', name))).toBe('no_camera');
    }
    expect(failureReason(new TypeError('insecure context'))).toBe('no_camera');
  });

  it('reports anything else as error, so the user can tap again', () => {
    expect(failureReason(new DOMException('', 'NotReadableError'))).toBe('error');
    expect(failureReason(new Error('boom'))).toBe('error');
    expect(failureReason('boom')).toBe('error');
  });
});
