// Runs the pure flow (flow.ts) against the browser: speech, mic, earcons, camera and api.
// The reducer is driven through a ref instead of useReducer so each transition's effects run exactly once.
import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiFailure, type FailureCode } from '../api/client';
import { strings, type Lang } from '../i18n';
import type { CaptureResult, VoiceDeps } from './deps';
import { createEarcons } from './earcons';
import { vibrate } from './haptics';
import {
  initialState,
  isBusy,
  isPointingStain,
  STAIN_ONCE,
  transition,
  type Effect,
  type FlowEvent,
  type FlowState,
} from './flow';
import { DEFAULT_RATE } from './rate';
import { createListener } from './stt';
import { createSpeaker } from './tts';
import { createVoice, fixedPhrases, loadPhrases, soundAllowed, utterances } from './voice';
import type { GuideHint } from './types';
import { keepScreenOn } from './wakeLock';

export const IDLE_TIMEOUT_MS = 10 * 60 * 1000; // [PROVISIONAL]
/** WCAG 2.2.1: the wipe is announced this long before, and a tap carries on. */
export const IDLE_WARNING_MS = 30 * 1000;
/** Golden rule 3: never silent for more than 2 s while waiting. */
export const WORKING_TICK_MS = 1500;

/** `reader`: screen reader mode (reader.ts), where the app's own voice is quiet and the screen reader speaks. */
export function useVoiceFlow(deps: VoiceDeps, lang: Lang, reader = false) {
  const [state, setState] = useState<FlowState>(() => initialState(lang, { seq: 0, rate: DEFAULT_RATE, access: 'unknown' }));
  const [live, setLive] = useState('');
  /** How many times the app spoke: a new utterance is a new line for the screen reader, even with the same words. */
  const [said, setSaid] = useState(0);
  const stateRef = useRef(state);
  const depsRef = useRef(deps);
  depsRef.current = deps;

  /** Voice, listening and earcons per language, made when that language is first used ("Greek", "English"). */
  const ios = useRef(new Map<Lang, ReturnType<typeof createIo>>());
  const ioFor = useCallback((l: Lang) => {
    let io = ios.current.get(l);
    if (!io) {
      io = createIo(l, depsRef.current.voice);
      ios.current.set(l, io);
    }
    return io;
  }, []);
  ioFor(lang);
  /** The running capture; aborted as soon as the flow stops capturing, so the camera never stays on. */
  const filming = useRef<AbortController | null>(null);
  /** The running hand guidance in LOCATE; aborted on the next item or when guidance ends. */
  const guiding = useRef<AbortController | null>(null);
  /** The running stain pointing camera session; aborted when a new one starts or the flow moves on. */
  const pointing = useRef<AbortController | null>(null);

  const dispatch = useCallback((event: FlowEvent) => {
    const { state: next, effects } = transition(stateRef.current, event);
    stateRef.current = next;
    setState(next);
    for (const effect of effects) run(effect);
  }, []);

  /** Runs one camera session; aborting the previous one first, so only one camera is ever open. */
  const startCamera = useCallback(
    (open: (signal: AbortSignal) => Promise<CaptureResult>) => {
      filming.current?.abort();
      const controller = new AbortController();
      filming.current = controller;
      // A session that was stopped (a restart, a new filming) says nothing more: its frames and garments are gone.
      open(controller.signal).then(
        (result) => {
          if (controller.signal.aborted) return;
          dispatch(
            result.ok
              ? { type: 'CAPTURED', framesB64: result.framesB64, scanB64: result.scanB64 }
              : { type: 'CAPTURE_FAILED', reason: result.reason },
          );
        },
        () => {
          if (!controller.signal.aborted) dispatch({ type: 'CAPTURE_FAILED', reason: 'error' });
        },
      );
    },
    [dispatch],
  );

  const run = useCallback(
    (effect: Effect) => {
      const { speaker, listener, earcons, fixed } = ioFor(stateRef.current.lang);
      const api = depsRef.current;
      switch (effect.type) {
        case 'speak':
          setLive(effect.texts.join(' '));
          setSaid((n) => n + 1);
          if (!reader) {
            const lines = utterances(effect.texts, fixed);
            if (speaker.say) speaker.say(lines);
            else lines.forEach((text) => speaker.speak(text));
          }
          break;
        case 'prepare':
          // Cut as each will be said (on its own, later), so what is made now is what plays then.
          if (!reader) speaker.prepare?.(effect.texts.flatMap((text) => utterances([text], fixed)));
          break;
        case 'stopSpeech':
          // Every language's voice: after a switch, the old one may still be speaking.
          ios.current.forEach((io) => io.speaker.cancel());
          break;
        case 'setRate':
          speaker.setRate(effect.rate);
          break;
        case 'earcon':
          earcons.play(effect.name);
          vibrate(effect.name);
          break;
        case 'listen':
          earcons.play('listening');
          vibrate('listening');
          void listener.listen().then((result) =>
            dispatch(
              result.ok
                ? { type: 'HEARD', alternatives: result.alternatives }
                : { type: 'LISTEN_FAILED', reason: result.reason },
            ),
          );
          break;
        case 'stopListening':
          ios.current.forEach((io) => io.listener.abort());
          break;
        case 'capture':
          startCamera((signal) =>
            api.capture({
              onHint: (hint) => {
                if (!signal.aborted) dispatch({ type: 'CAPTURE_HINT', hint }); // never an old filming's garments
              },
              signal,
              seen: effect.seen,
              lang: effect.lang,
            }),
          );
          break;
        case 'captureCloseUp':
          startCamera((signal) => api.captureCloseUp({ signal }));
          break;
        case 'readLabel':
          api.readLabel({ images_b64: effect.framesB64, lang: effect.lang }).then(
            (label) => dispatch({ type: 'LABEL_READ', requestId: effect.requestId, label }),
            (error: unknown) =>
              dispatch({ type: 'LABEL_FAILED', requestId: effect.requestId, code: failureCode('care-label', error) }),
          );
          break;
        case 'guide': {
          guiding.current?.abort();
          const controller = new AbortController();
          guiding.current = controller;
          const onHint = (hint: GuideHint) => dispatch({ type: 'GUIDE_HINT', hint });
          void speaker
            .idle()
            .then(() => {
              if (controller.signal.aborted) return;
              const options = { onHint, signal: controller.signal, seen: effect.seen, lang: effect.lang };
              return api.guide({ zone: effect.zone, number: effect.number }, options);
            })
            // Guidance is extra help: the spoken location still stands, so a failure is only logged.
            .catch(() => console.warn('hand guidance unavailable'));
          break;
        }
        case 'care':
          api.care({ inventory: effect.inventory, lang: effect.lang }).then(
            (plan) => dispatch({ type: 'CARED', requestId: effect.requestId, plan }),
            (error: unknown) =>
              dispatch({ type: 'CARE_FAILED', requestId: effect.requestId, code: failureCode('care', error) }),
          );
          break;
        case 'later':
          // An event the flow sends itself a moment after what it is saying ends ("Πιο αριστερά.", then time for the
          // hand); one that no longer fits by then is dropped by the flow.
          void speaker.idle().then(() => setTimeout(() => dispatch(effect.event), effect.ms));
          break;
        case 'pointStain': {
          pointing.current?.abort();
          const controller = new AbortController();
          pointing.current = controller;
          const { signal } = controller;
          // Events from an aborted session would describe a stain on a frame that is gone: drop them.
          const send = (event: FlowEvent) => {
            if (!signal.aborted) dispatch(event);
          };
          api
            .pointStain(effect.garment, effect.lang, {
              onFix: (issue) => send({ type: 'STAIN_FIX', issue }),
              onLocating: () => send({ type: 'STAIN_LOCATING' }),
              onLocated: (spot) => send({ type: 'STAIN_LOCATED', kind: spot.kind, tip: spot.cleaning_tip }),
              onHint: (hint) => send({ type: 'STAIN_HINT', hint }),
              onBeep: () => {
                if (!signal.aborted) earcons.play('near');
              },
              signal,
              keepOpen: STAIN_ONCE,
            })
            .then(
              (outcome) => send({ type: 'STAIN_ENDED', outcome }),
              () => send({ type: 'STAIN_ENDED', outcome: 'error' }),
            );
          break;
        }
        case 'shareCall':
          // Synchronous up to navigator.share(): the share menu opens only inside the tap.
          void api
            .shareCall(effect.message)
            .then(
              (result) => dispatch(result.ok ? { type: 'CALL_SHARED' } : { type: 'CALL_SHARE_FAILED', reason: result.reason }),
              () => dispatch({ type: 'CALL_SHARE_FAILED', reason: 'unsupported' }),
            );
          break;
        case 'joinCall':
          void speaker.idle().then(() => api.joinCall());
          break;
        case 'requestAccess':
          // After our own speech, so TalkBack reads the browser's dialog on its own.
          void speaker
            .idle()
            .then(() => api.requestAccess())
            .then(
              (granted) => dispatch({ type: 'ACCESS_RESULT', granted }),
              () => dispatch({ type: 'ACCESS_RESULT', granted: false }),
            );
          break;
        case 'analyze':
          api
            .analyze({
              images_b64: effect.frontB64,
              back_images_b64: effect.backB64,
              scan_images_b64: effect.scanB64,
              seen: effect.seen,
              lang: effect.lang,
            })
            .then(
            (inventory) => dispatch({ type: 'ANALYZED', requestId: effect.requestId, inventory }),
            (error: unknown) =>
              dispatch({ type: 'ANALYZE_FAILED', requestId: effect.requestId, code: failureCode('analyze', error) }),
          );
          break;
        case 'care':
          api.care({ inventory: effect.inventory, lang: effect.lang }).then(
            (plan) => dispatch({ type: 'CARED', requestId: effect.requestId, plan }),
            (error: unknown) =>
              dispatch({ type: 'CARE_FAILED', requestId: effect.requestId, code: failureCode('care', error) }),
          );
          break;
        case 'recommend':
          api.recommend({ occasion: effect.occasion, place: effect.place, inventory: effect.inventory, lang: effect.lang }).then(
            (recommendation) => dispatch({ type: 'RECOMMENDED', requestId: effect.requestId, recommendation }),
            (error: unknown) =>
              dispatch({ type: 'RECOMMEND_FAILED', requestId: effect.requestId, code: failureCode('recommend', error) }),
          );
          break;
      }
    },
    [dispatch, reader],
  );

  // Keep ticking while waiting on the camera or the backend.
  const busy = isBusy(state);
  useEffect(() => {
    if (!busy) return;
    const id = setInterval(() => ioFor(stateRef.current.lang).earcons.play('working'), WORKING_TICK_MS);
    return () => clearInterval(id);
  }, [busy, ioFor]);

  // Know the permission before the first tap, so a user who already allowed it is never asked again.
  useEffect(() => depsRef.current.watchAccess((access) => dispatch({ type: 'ACCESS_STATE', access })), [dispatch]);

  // As the page opens, say how to start when the browser allows a sound before a touch; else the screen reader says
  // it (the page title and the focused button, VoiceScreen). Never in reader mode, where that would say it twice.
  useEffect(() => {
    if (reader) return;
    let open = true;
    void soundAllowed().then((allowed) => allowed && open && dispatch({ type: 'OPENED' }));
    return () => {
      open = false;
    };
  }, [dispatch, reader]);

  // Any way out of the capture (frames taken, failure, "τέλος", idle timeout) turns the camera off.
  const capturing = state.capturing;
  useEffect(() => {
    if (capturing) return;
    filming.current?.abort();
    filming.current = null;
  }, [capturing]);

  // Guidance ends ("found", "τέλος", idle timeout): the camera turns off.
  const guidingNow = state.guiding;
  useEffect(() => {
    if (guidingNow) return;
    guiding.current?.abort();
    guiding.current = null;
  }, [guidingNow]);

  // Stain pointing ends (touched, "όχι", "τέλος", idle timeout): the camera turns off.
  const pointingNow = isPointingStain(state);
  useEffect(() => {
    if (pointingNow) return;
    pointing.current?.abort();
    pointing.current = null;
  }, [pointingNow]);

  // Screen stays on from the first tap until the session ends.
  const inSession = state.phase !== 'IDLE' && state.phase !== 'DONE';
  useEffect(() => (inSession ? keepScreenOn() : undefined), [inSession]);

  // Wipe the session after inactivity; any state change restarts the timer.
  useEffect(() => {
    if (state.phase === 'IDLE') return;
    const warning =
      state.phase === 'DONE'
        ? undefined
        : setTimeout(() => run({ type: 'speak', texts: [strings(stateRef.current.lang).timeoutWarning] }), IDLE_TIMEOUT_MS - IDLE_WARNING_MS);
    const id = setTimeout(() => dispatch({ type: 'IDLE_TIMEOUT' }), IDLE_TIMEOUT_MS);
    return () => {
      clearTimeout(warning);
      clearTimeout(id);
    };
  }, [state, dispatch, run]);

  useEffect(
    () => () => {
      ios.current.forEach((io) => {
        io.speaker.cancel();
        io.listener.abort();
      });
      filming.current?.abort();
      guiding.current?.abort();
      pointing.current?.abort();
    },
    [],
  );

  return {
    state,
    live,
    said,
    tap: useCallback(() => dispatch({ type: 'TAP' }), [dispatch]),
    longPress: useCallback(() => dispatch({ type: 'LONG_PRESS' }), [dispatch]),
  };
}

function createIo(lang: Lang, voice: VoiceDeps['voice']) {
  const s = strings(lang);
  const browser = createSpeaker(s.speechLang);
  const earcons = createEarcons();
  // Gemini's voice when the app has it (the fixed phrases from files), the browser's as its fallback; the working
  // tick while a sentence is being made.
  const speaker = voice
    ? createVoice((text) => voice(text, lang), browser, loadPhrases(lang), undefined, () => earcons.play('working'))
    : browser;
  return {
    speaker,
    /** The phrases with files: said on their own, never joined with others (see `utterances`). */
    fixed: new Set(fixedPhrases(s)),
    listener: createListener(s.speechLang),
    earcons,
  };
}

/** Logs the code only: never request data, images or transcripts (golden rule 2). */
function failureCode(call: string, error: unknown): FailureCode {
  const code = error instanceof ApiFailure ? error.code : 'internal';
  console.warn(`${call} failed: ${code}`);
  return code;
}
