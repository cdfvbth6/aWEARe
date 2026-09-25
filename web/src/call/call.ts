// Video call with someone the user chooses: a fresh, unguessable meet.jit.si room whose link is sent with
// the phone's own share menu, then opened as a full page. Embedded meet.jit.si calls end after 5 minutes
// (Jitsi's rule since 2023); a full page has no such limit and needs no account. Nothing is stored.

export const CALL_BASE_URL = 'https://meet.jit.si/';

export type ShareResult = { ok: true } | { ok: false; reason: 'cancelled' | 'unsupported' };

/** A room nobody can guess: 96 random bits. */
export function newRoomUrl(random: Uint8Array = crypto.getRandomValues(new Uint8Array(12))): string {
  const id = Array.from(random, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${CALL_BASE_URL}aweare-${id}`;
}

export interface Call {
  /** VoiceDeps.shareCall: a new room, sent through the share menu. Must start inside the tap. */
  share(message: string): Promise<ShareResult>;
  /** VoiceDeps.joinCall: opens the last shared room in place of the app. */
  join(): void;
}

export function createCall(): Call {
  let url: string | null = null;
  return {
    async share(message) {
      url = newRoomUrl();
      if (typeof navigator.share !== 'function') return { ok: false, reason: 'unsupported' };
      try {
        await navigator.share({ text: message, url });
        return { ok: true };
      } catch (err) {
        // AbortError: the user closed the menu. NotAllowedError: the tap was too long ago. Both: tap again.
        const name = err instanceof DOMException ? err.name : '';
        return { ok: false, reason: name === 'AbortError' || name === 'NotAllowedError' ? 'cancelled' : 'unsupported' };
      }
    },
    join() {
      if (url) window.location.assign(url);
    },
  };
}
