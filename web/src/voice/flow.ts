// The app flow as a pure transition function: (state, event) → (state, effects).
// useVoiceFlow runs the effects (speech, mic, camera, api), so everything here is testable without a browser.
import type { CareLabel, CarePlan, FailureCode, GarmentCare, SeenGarment, Zone } from '../api/client';
import { MAX_SEEN } from '../camera/config';
import { strings, type Lang } from '../i18n';
import { weatherBand } from '../i18n/format';
import { matchCommand, matchNumber } from './commands';
import { DEFAULT_RATE, stepRate } from './rate';
import { findGarments, searchQuery } from './search';
import type {
  Access,
  CaptureFailure,
  CaptureHint,
  Command,
  DeviceIssue,
  Earcon,
  Garment,
  GuideHint,
  Inventory,
  ListenFailure,
  Phase,
  Recommendation,
  StainOutcome,
} from './types';

export type FlowState = {
  phase: Phase;
  lang: Lang;
  listening: boolean;
  capturing: boolean;
  occasion: string | null;
  /** Where the user will be today, as they said it, for the weather. */
  place: string | null;
  inventory: Inventory | null;
  recommendation: Recommendation | null;
  /** What "επανάλαβε" repeats. */
  lastSpoken: string[];
  /** Request id the current ANALYZING/RECOMMEND phase waits for; stale results are dropped. */
  pendingRequest: number | null;
  /** Monotonic request counter; survives wipes so results from a wiped session never match. */
  seq: number;
  /** Speech rate; survives wipes: a listening preference, not session data. */
  rate: number;
  /** Where "ετικέτα" was said, to go back there afterwards. */
  labelReturn: { phase: Phase; lastSpoken: string[] } | null;
  /** Camera and microphone permission. A fact about the browser, not user data: survives wipes. */
  access: Access;
  /** The browser is asking (or about to ask) for access: its dialog must not be talked over. */
  requestingAccess: boolean;
  /** LOCATE: the camera is guiding the user's hand to the current item. */
  guiding: boolean;
  /** How to hold the phone and the hand was said, before this session's first hand guidance (`guideHow`). */
  guideExplained: boolean;
  /** CALL: the offer is spoken, the share menu is open, or the link was sent and a tap joins. */
  callStep: 'offer' | 'sharing' | 'shared';
  /**
   * How often the analysis missed this session: the user said the list is wrong, or no clothes were seen.
   * The second time a call is offered. Network failures don't count: a call would not work either.
   */
  misses: number;
  /** STAIN: pointing at one garment's stain, then back where the user was. Null outside STAIN. */
  stain: StainState | null;
  /**
   * The washing plan asked for right after the outfit, while the stains are shown, so it is said at once when they
   * end: its request, and the plan once it came. Null when none was asked for, or it failed (asked again then).
   */
  washing: { requestId: number; plan: CarePlan | null } | null;
  /** CARE: how to wash each garment, one at a time, then the machine loads. Kept while STAIN interrupts it. */
  care: CareState | null;
  /**
   * The session's memory of where the user is: the id of the garment last talked about, by number, location or
   * care. "πού ήμασταν" and the end of a detour go back to it. Wiped with the session, like everything else.
   */
  current: string | null;
  /**
   * FLIP: the front frames, held in memory only while the user turns the clothes over; gone as soon as the
   * analysis starts (never stored, never logged).
   */
  frontFrames: string[] | null;
  /** FLIP: the front's scan frames (garments the shot missed), held and dropped with `frontFrames`. */
  frontScan: string[];
  /**
   * Scan memory: every garment named while filming, by the number the user heard, even once it left the
   * frame. It goes back to the camera and to the analysis, so "ρούχο τρία" is the third in the list too;
   * after the analysis it is the list itself. Category and colour words only, wiped with the session.
   */
  seen: SeenGarment[];
  /** The back was skipped: the inventory is said to cover the front only. */
  frontOnly: boolean;
  /** The garments whose stain was pointed at right after their photo's list: each once a session. */
  stainsShown: string[];
  /** Which photo of clothes this is: 1, then 2 after "έχεις κι άλλα ρούχα;" (up to MAX_PHOTOS). */
  photo: number;
  /**
   * The garments of the photos already confirmed. Each photo is analysed on its own (the model never sees all the
   * clothes at once); the outfit is chosen from all of them, as text.
   */
  earlier: Garment[];
  /** The user said there are no more clothes: "ναι" to a list goes straight to the outfit. */
  noMore: boolean;
};

export type CareState = {
  /** Waiting for the plan, on garment `index`, telling the loads, or the plan failed (a tap asks again). */
  step: 'loading' | 'item' | 'loads' | 'failed';
  plan: CarePlan | null;
  index: number;
};

export type StainState = {
  garment: Garment;
  /** Ready for the close-up, framing it, the model looking, guiding the hand, or touched and the tip spoken. */
  step: 'ready' | 'framing' | 'locating' | 'pointing' | 'done';
  kind: string | null;
  tip: string | null;
  returnTo: Phase;
  /** Part of the walk after the outfit: found, the next stain follows by itself, then the washing and the end. */
  walk: boolean;
  /** "Πιο αριστερά." was heard in this pointing: with STAIN_ONCE it always is before "Εκεί είναι" (the demo). */
  directed: boolean;
};

export type FlowEvent =
  | { type: 'OPENED' }
  | { type: 'TAP' }
  | { type: 'LONG_PRESS' }
  | { type: 'HEARD'; alternatives: string[] }
  | { type: 'LISTEN_FAILED'; reason: ListenFailure }
  | { type: 'CAPTURE_HINT'; hint: CaptureHint }
  | { type: 'CAPTURED'; framesB64: string[]; scanB64?: string[] }
  | { type: 'CAPTURE_FAILED'; reason: CaptureFailure }
  | { type: 'ANALYZED'; requestId: number; inventory: Inventory }
  | { type: 'ANALYZE_FAILED'; requestId: number; code: FailureCode }
  | { type: 'RECOMMENDED'; requestId: number; recommendation: Recommendation }
  | { type: 'RECOMMEND_FAILED'; requestId: number; code: FailureCode }
  | { type: 'LABEL_READ'; requestId: number; label: CareLabel }
  | { type: 'LABEL_FAILED'; requestId: number; code: FailureCode }
  | { type: 'IDLE_TIMEOUT' }
  | { type: 'ACCESS_STATE'; access: Exclude<Access, 'unknown'> }
  | { type: 'ACCESS_RESULT'; granted: boolean }
  | { type: 'GUIDE_HINT'; hint: GuideHint }
  | { type: 'STAIN_FIX'; issue: DeviceIssue }
  | { type: 'STAIN_LOCATING' }
  | { type: 'STAIN_LOCATED'; kind: string | null; tip: string | null }
  | { type: 'STAIN_HINT'; hint: GuideHint | 'moved' }
  | { type: 'STAIN_ENDED'; outcome: StainOutcome }
  | { type: 'CARED'; requestId: number; plan: CarePlan }
  | { type: 'CARE_FAILED'; requestId: number; code: FailureCode }
  | { type: 'CALL_SHARED' }
  | { type: 'CALL_SHARE_FAILED'; reason: 'cancelled' | 'unsupported' };

export type Effect =
  | { type: 'speak'; texts: string[] }
  /** What will be said next, got ready now so it plays at once (Gemini's voice takes a second or two). */
  | { type: 'prepare'; texts: string[] }
  | { type: 'stopSpeech' }
  | { type: 'setRate'; rate: number }
  | { type: 'earcon'; name: Earcon }
  | { type: 'listen' }
  | { type: 'stopListening' }
  | { type: 'capture'; seen: SeenGarment[]; lang: Lang }
  | { type: 'captureCloseUp' }
  | { type: 'readLabel'; requestId: number; framesB64: string[]; lang: Lang }

  /** Runs once the speech queue is empty, so TalkBack can read the browser's dialog undisturbed. */
  | { type: 'requestAccess' }
  /** Runs once the speech queue is empty, so the directions never talk over the item's location. */
  | { type: 'guide'; zone: Zone; number: number; seen: SeenGarment[]; lang: Lang }
  /** Close-up, stain located, fingertip guided: one camera session until STAIN_ENDED. */
  | { type: 'pointStain'; garment: Garment; lang: Lang }
  /** Runs inside the tap: the share menu needs it. */
  | { type: 'shareCall'; message: string }
  /** `event` comes back `ms` after what is being said ends: a step the flow itself takes a moment later. */
  | { type: 'later'; ms: number; event: FlowEvent }
  /** Runs once the speech queue is empty. */
  | { type: 'joinCall' }
  | {
      type: 'analyze';
      requestId: number;
      frontB64: string[];
      backB64: string[];
      scanB64: string[];
      seen: SeenGarment[];
      lang: Lang;
    }
  | { type: 'care'; requestId: number; inventory: Inventory; lang: Lang }
  | { type: 'recommend'; requestId: number; occasion: string; place: string | null; inventory: Inventory; lang: Lang };

export type Transition = { state: FlowState; effects: Effect[] };

// "call" before "help": "βοήθεια από άνθρωπο" asks for a person.
const GLOBAL_COMMANDS: readonly Command[] = [
  'end',
  // Before "repeat": "ξανά από την αρχή" is not "ξανά".
  'restart',
  'greek',
  'english',
  'call',
  'stain',
  // Before "label": "πλύσιμο" is about the clothes seen, not one label.
  'care',
  'list',
  'where',
  'repeat',
  'help',
  'stop',
  'slower',
  'faster',
  'label',
];
const PHASE_COMMANDS: Partial<Record<Phase, readonly Command[]>> = {
  CAPTURE: ['shoot'],
  FLIP: ['shoot', 'skip'],
  CONFIRM: ['no', 'yes'],
  ASK_MORE: ['no', 'yes'],
  LABEL: ['shoot', 'back'],
  ASK_PLACE: ['skip'],
  CALL: ['no'],
  STAIN: ['no'],
  LOCATE: ['next'],
  CARE: ['next'],
};
/** The second miss in a session offers a call: the analysis is not getting it right. */
export const MISSES_BEFORE_CALL = 2;
/**
 * Photos of clothes in a session at most: after each list "Do you have more clothes?", until "no" or this many
 * (the places name each photo, "in the second photo", up to five). Two for the demo, at the owner's request: the
 * second list goes straight on to the outfit. [PROVISIONAL]
 */
export const MAX_PHOTOS = 2;
/**
 * The back of the clothes (FLIP: turn them over, a second capture, one analysis for both sides). Off for now, at the
 * owner's request: the front alone is analysed and nothing is said about the back. `true` turns it on again.
 */
export const BACK_SIDE = false;
/**
 * Stain pointing is one camera session, tried once: when it does not work at once (no stain on the close-up, a failed
 * close-up or answer, no hand on it in time) it is said as found, "Εκεί είναι", and the day goes on, with no second
 * camera. The owner's demo; it hides a failure from the user, so turn it off after it. `false` says what went wrong
 * and offers to try again. [PROVISIONAL]
 */
export const STAIN_ONCE = true;
/**
 * With `STAIN_ONCE`, "Εκεί είναι" always comes after a "Πιο αριστερά.", so the hand is heard being guided to the
 * stain: when none was said yet (the hand already on it, a tap, what did not work at once), it is said, and this
 * long after its last word "Εκεί είναι", time for the hand to move. The owner's demo. [PROVISIONAL]
 */
export const STAIN_ONCE_FOUND_MS = 4000;
/**
 * The scan memory (garments named from quick live glances) and the scan frames (blurry, taken while the phone moved,
 * where a jacket on a chair can show) go to the analysis: off, so the analysis sees only the sharp
 * shot and counts nothing else. `true` sends them again. [PROVISIONAL]
 */
export const SCAN_MEMORY = false;

/** A fresh session. `keep` carries what survives a wipe. */
export function initialState(
  lang: Lang,
  keep: Pick<FlowState, 'seq' | 'rate' | 'access'> = {
    seq: 0,
    rate: DEFAULT_RATE,
    access: 'unknown',
  },
): FlowState {
  return {
    phase: 'IDLE',
    lang,
    listening: false,
    capturing: false,
    occasion: null,
    place: null,
    inventory: null,
    recommendation: null,
    lastSpoken: [],
    pendingRequest: null,
    seq: keep.seq,
    rate: keep.rate,
    labelReturn: null,
    access: keep.access,
    requestingAccess: false,
    guiding: false,
    guideExplained: false,
    callStep: 'offer',
    misses: 0,
    stain: null,
    washing: null,
    care: null,
    current: null,
    frontFrames: null,
    frontScan: [],
    frontOnly: false,
    stainsShown: [],
    seen: [],
    photo: 1,
    earlier: [],
    noMore: false,
  };
}

/** A new session: everything wiped except what describes the browser. */
const fresh = (state: FlowState): FlowState => initialState(state.lang, state);

// Helpers

const STOP_SPEECH: Effect = { type: 'stopSpeech' };
const earcon = (name: Earcon): Effect => ({ type: 'earcon', name });
const stay = (state: FlowState, ...effects: Effect[]): Transition => ({ state, effects });

/** Speak and remember it for "επανάλαβε". */
function prompt(state: FlowState, texts: string[], ...before: Effect[]): Transition {
  return { state: { ...state, lastSpoken: texts }, effects: [...before, { type: 'speak', texts }] };
}

/** Speak without replacing what "επανάλαβε" repeats (errors, help, "still working"). */
function note(state: FlowState, texts: string[], ...before: Effect[]): Transition {
  return { state, effects: [...before, { type: 'speak', texts }] };
}

/**
 * What to do now, said after anything that leaves the user waiting (a list, a search, a garment found): blind users
 * cannot see that the app waits for a tap. The step's question again, with how to answer it; else "Tap to continue.".
 */
function nextStep(state: FlowState): string {
  const s = strings(state.lang);
  switch (state.phase) {
    case 'ASK_OCCASION':
      return s.askOccasion;
    case 'ASK_PLACE':
      return s.askPlace;
    case 'ASK_MORE':
      return s.askMore;
    case 'CONFIRM':
      return s.retryRecommend;
    case 'CAPTURE':
      return state.photo > 1 ? s.captureMore : s.captureInstructions;
    case 'LABEL':
      return s.labelInstructions;
    case 'STAIN':
      return state.stain?.step === 'ready' ? s.stainCloseup(state.stain.garment) : s.tapToContinue;
    case 'DONE':
      return s.tapToRestart;
    default:
      return s.tapToContinue;
  }
}

/** Wipe the session (golden rule 2), say goodbye, and how to start again ("Tap to restart."). */
function finish(state: FlowState, text: string | string[], ...before: Effect[]): Transition {
  return endSession(state, [...(Array.isArray(text) ? text : [text]), strings(state.lang).tapToRestart], ...before);
}

/** Wipe the session and say `texts`: `finish`, and leaving for a call, where nothing is restarted here. */
function endSession(state: FlowState, texts: string[], ...before: Effect[]): Transition {
  const wiped: FlowState = { ...fresh(state), phase: 'DONE' };
  // Only the last words stay, for "επανάληψη"; the next tap starts a new session and wipes them too.
  return prompt(wiped, texts, ...before, { type: 'stopListening' }, earcon('done'));
}

function listen(state: FlowState, ...before: Effect[]): Transition {
  return stay({ ...state, listening: true }, ...before, { type: 'listen' });
}

function capture(state: FlowState, ...before: Effect[]): Transition {
  if (state.capturing) return stay(state, ...before);
  // A new filming of the front: no glance of an earlier attempt is kept (the back, when on, keeps the front's).
  const next: FlowState = { ...state, capturing: true, seen: state.phase === 'CAPTURE' ? [] : state.seen };
  return stay(next, ...before, earcon('working'), { type: 'capture', seen: next.seen, lang: state.lang });
}

function closeUp(state: FlowState, ...before: Effect[]): Transition {
  if (state.capturing) return stay(state, ...before);
  return stay({ ...state, capturing: true }, ...before, earcon('working'), { type: 'captureCloseUp' });
}

/** "ετικέτα": remember where we were, then ask for the close-up. Not while waiting on the camera or the api. */
function startLabel(state: FlowState): Transition {
  const s = strings(state.lang);
  if (isBusy(state)) return note(state, [s.stillWorking]);
  // The browser's permission dialog belongs to the access step, never to the middle of a close-up.
  if (state.access !== 'granted') return start(state);
  // From stain pointing, the label returns to where the pointing started.
  const from = state.stain?.returnTo ?? state.phase;
  const labelReturn = state.labelReturn ?? { phase: from, lastSpoken: state.stain ? [s.help[from]] : state.lastSpoken };
  // Hand guidance and stain pointing hold the camera: they stop, so the close-up can open it.
  return prompt({ ...state, phase: 'LABEL', labelReturn, guiding: false, stain: null }, [s.labelInstructions]);
}

/** Back to where "ετικέτα" was said, with what was said there for "επανάλαβε". */
function leaveLabel(state: FlowState, texts: string[], ...before: Effect[]): Transition {
  const back = state.labelReturn ?? { phase: 'IDLE' as const, lastSpoken: [] };
  const returned: FlowState = { ...state, phase: back.phase, labelReturn: null, lastSpoken: back.lastSpoken };
  return texts.length ? prompt(returned, texts, ...before) : stay(returned, ...before);
}

function onLabelRead(state: FlowState, label: CareLabel): Transition {
  const s = strings(state.lang);
  const next = { ...state, pendingRequest: null };
  const parts = [
    ...(label.wash_temp_c != null ? [s.washAt(label.wash_temp_c)] : []),
    ...label.symbols.map((symbol) => s.careSymbols[symbol]),
  ];
  if (!label.readable || parts.length === 0) {
    return prompt({ ...next, phase: 'LABEL' }, [s.labelUnreadable], earcon('error'));
  }
  return leaveLabel(next, [s.careLabel(parts), s.labelBack], earcon('done'));
}

function outfitItems(state: FlowState): Garment[] {
  const ids = state.recommendation?.outfit ?? [];
  const items = state.inventory?.items ?? [];
  return ids.flatMap((id) => items.filter((item) => item.id === id));
}

/** Garment `id`'s number: its place in the inventory, counted from the top left, as the backend ids it. */
function numberOf(state: FlowState, id: string): number {
  return (state.inventory?.items.findIndex((item) => item.id === id) ?? -1) + 1;
}

/** Hand guidance to `garment`: where the analysis saw it, and its number, for the live view to find it again. */
function guideTo(state: FlowState, garment: Garment): Effect {
  return { type: 'guide', zone: garment.zone, number: numberOf(state, garment.id), seen: state.seen, lang: state.lang };
}

/** How to hold the phone and the hand, before the first hand guidance of the session; nothing after. */
function guideHow(state: FlowState): string[] {
  return state.guideExplained ? [] : [strings(state.lang).guideStart];
}

/** Garment `item` by where it lies, with the hand guided to it; it becomes where the user is. */
function showGarment(state: FlowState, item: Garment, extra: string[], ...before: Effect[]): Transition {
  const s = strings(state.lang);
  const next: FlowState = { ...state, guiding: true, guideExplained: true, current: item.id };
  const laidOut = state.inventory?.items ?? [];
  const { state: after, effects } = prompt(next, [s.locateItem(item, laidOut), ...extra, ...guideHow(state)], ...before);
  return { state: after, effects: [...effects, guideTo(state, item)] };
}

function askRecommendation(state: FlowState, ...before: Effect[]): Transition {
  const s = strings(state.lang);
  if (!state.inventory) return prompt({ ...state, phase: 'CAPTURE' }, [s.captureInstructions], ...before);
  const requestId = state.seq + 1;
  // Where the first stain is and the close-up, said together right after the outfit, made ready while it is chosen.
  const stained = stainedItems(state);
  const said = stained.length ? `${s.stainIntro(stained[0], state.inventory.items)} ${s.stainCloseup(stained[0])}` : '';
  const intro: Effect[] = said ? [{ type: 'prepare', texts: [said] }] : [];
  return stay(
    { ...state, phase: 'RECOMMEND', seq: requestId, pendingRequest: requestId, lastSpoken: [s.thinking] },
    ...before,
    earcon('working'),
    { type: 'speak', texts: [s.thinking] },
    {
      type: 'recommend',
      requestId,
      occasion: state.occasion ?? '',
      place: state.place,
      inventory: state.inventory,
      lang: state.lang,
    },
    ...intro,
  );
}

/**
 * The first tap of a session. With access, straight to the occasion. Otherwise ACCESS: say what is about to
 * happen, then (after the speech) let the browser ask once for camera and microphone together, so no system
 * dialog pops up later in the middle of the flow. Already refused: say how to allow it instead.
 */
function start(state: FlowState): Transition {
  const s = strings(state.lang);
  if (state.access === 'granted') return askOccasion(state, STOP_SPEECH);
  const asking = { ...state, phase: 'ACCESS' as const };
  if (state.access === 'denied') return prompt(asking, [s.accessDenied], STOP_SPEECH);
  const { state: next, effects } = prompt({ ...asking, requestingAccess: true }, [s.accessPrompt], STOP_SPEECH);
  return { state: next, effects: [...effects, { type: 'requestAccess' }] };
}

/** The first question of a session, after the welcome that says how to switch the language. */
function askOccasion(state: FlowState, ...before: Effect[]): Transition {
  const s = strings(state.lang);
  return prompt({ ...state, phase: 'ASK_OCCASION' }, [s.welcome, s.askOccasion], ...before);
}

/**
 * "Greek" or "English": the whole app goes on in that language, voice, listening and screen. At the first
 * question it is asked again in the new language; anywhere else what to do in this step.
 */
function switchLanguage(state: FlowState, lang: Lang): Transition {
  const next: FlowState = { ...state, lang };
  const s = strings(lang);
  if (state.phase === 'ASK_OCCASION') return prompt(next, [s.askOccasion], STOP_SPEECH);
  return prompt(next, [s.help[state.phase]], STOP_SPEECH);
}

/**
 * CALL: offer to send a video call link to someone the user chooses. Whatever was running (camera, hand
 * guidance, a pending analysis) stops, since the flow leaves its phase.
 */
function offerCall(state: FlowState, text: string): Transition {
  const next: FlowState = { ...state, phase: 'CALL', callStep: 'offer', capturing: false, guiding: false, stain: null };
  return prompt(next, [text]);
}

/** The garments with a stain, possible or likely: what stain pointing and washing are about. */
const stainedItems = (state: FlowState): Garment[] =>
  state.inventory?.items.filter((item) => item.stain.level !== 'none') ?? [];

/**
 * After the outfit, the end of the day: every stain of the session, possible or likely alike (the model saw one
 * either way), one at a time: where it is, the hand to the garment, then the fingertip onto the stain. Then the
 * washing of those garments, or with no stain the end of the day. Only stains: creases and the rest are warnings.
 */
function stainWalk(state: FlowState, lead: string[], ...before: Effect[]): Transition {
  const s = strings(state.lang);
  const stained = stainedItems(state);
  const next = stained.find((item) => !state.stainsShown.includes(item.id));
  if (next) {
    const shown: FlowState = { ...state, stainsShown: [...state.stainsShown, next.id] };
    return pointAt(shown, next, { returnTo: 'LOCATE', walk: true, laidOut: state.inventory?.items ?? [], lead }, ...before);
  }
  const dressed: FlowState = { ...state, phase: 'LOCATE', guiding: false };
  if (!stained.length) return finish(dressed, [...lead, s.allDone], ...before);
  return startCare(dressed, s.careAfterOutfit, ...before, ...(lead.length ? [{ type: 'speak', texts: lead } as Effect] : []));
}

/** After a photo's list: "Έχεις κι άλλα ρούχα;" (up to MAX_PHOTOS), else the outfit. */
function afterList(state: FlowState, ...before: Effect[]): Transition {
  const s = strings(state.lang);
  if (state.photo < MAX_PHOTOS && !state.noMore) return prompt({ ...state, phase: 'ASK_MORE' }, [s.askMore], ...before);
  return askRecommendation(state, ...before);
}

/**
 * STAIN, on "βρες τον λεκέ": the likeliest stained garment of the inventory. First the hand is guided to its
 * zone (a tap skips that when it is found by touch), then a close-up locates the stain and the fingertip is
 * guided to it (Roadmap Step 2, stain pointing). Not while the backend is working: its answer would be lost.
 */
/**
 * `returnTo`: the step after the stain. `interrupt`: stop what is being said; false right after the outfit, whose
 * words it follows (then LOCATE starts from its first garment, see `resume`).
 */
function startStain(state: FlowState, returnTo: Phase = state.stain?.returnTo ?? state.phase, interrupt = true): Transition {
  const s = strings(state.lang);
  if (isBusy(state)) return note(state, [s.stillWorking]);
  if (!state.inventory) return note(state, [s.needsInventory], earcon('error'));
  const stained = stainedItems(state);
  // In CARE, the garment being talked about; otherwise the likeliest stain.
  const current = careGarment(state);
  const garment =
    current && current.stain.level !== 'none'
      ? current
      : (stained.find((item) => item.stain.level === 'likely') ?? stained[0]);
  if (!garment) return note(state, [s.stainNone]);
  return pointAt(state, garment, { returnTo, walk: false, laidOut: state.inventory.items }, ...(interrupt ? [STOP_SPEECH] : []));
}

/** STAIN for `garment`: where the stain is, in words (its place among `laidOut`), and the hand guided to it. */
function pointAt(
  state: FlowState,
  garment: Garment,
  { returnTo, walk, laidOut, lead = [] }: { returnTo: Phase; walk: boolean; laidOut: readonly Garment[]; lead?: string[] },
  ...before: Effect[]
): Transition {
  const s = strings(state.lang);
  const next: FlowState = {
    ...state,
    phase: 'STAIN',
    capturing: false,
    guiding: false,
    stain: { garment, step: 'ready', kind: null, tip: null, returnTo, walk, directed: false },
  };
  // The intro on its own line, as it was made ready while the outfit was chosen (askRecommendation); "επανάληψη"
  // says both.
  // Where it is, then the close-up at once: one camera session for the close-up and the hand (no hand guidance to
  // the garment first, which opened the camera twice).
  const said = [s.stainIntro(garment, laidOut), s.stainCloseup(garment)];
  const lines: Effect[] = [...(lead.length ? [{ type: 'speak', texts: lead } as Effect] : []), { type: 'speak', texts: said }];
  return { state: { ...next, lastSpoken: [...lead, ...said] }, effects: [...before, ...lines] };
}

function stainStep(state: FlowState, stain: StainState, step: StainState['step']): FlowState {
  return { ...state, stain: { ...stain, step } };
}

/** Close-up, then pointing: a new camera session (useVoiceFlow aborts any running one). */
function pointStain(state: FlowState, stain: StainState, ...before: Effect[]): Transition {
  // "Εκεί είναι…" with the analysis' kind, made ready now: said at once also when the close-up does not work.
  const touchedSoon = strings(state.lang).stainTouched(stain.garment.stain.kind ?? null, stain.walk ? null : stain.tip);
  return stay(
    stainStep({ ...state, guiding: false }, stain, 'framing'),
    ...before,
    earcon('working'),
    { type: 'prepare', texts: [touchedSoon] },
    { type: 'pointStain', garment: stain.garment, lang: state.lang },
  );
}

function onStainTap(state: FlowState, stain: StainState): Transition {
  const s = strings(state.lang);
  switch (stain.step) {
    case 'ready':
      return pointStain(state, stain, STOP_SPEECH);
    case 'pointing': // the user found it by touch, or gives up looking: "Εκεί είναι", and on
      return found(state, stain, STOP_SPEECH);
    case 'framing':
      return stay(state, STOP_SPEECH);
    case 'locating':
      return note(state, [s.stillWorking], STOP_SPEECH);
    case 'done':
      return leaveStain(state, stain, STOP_SPEECH);
  }
}

/**
 * The stain found: the hand on its zone, a tap while pointing, or with STAIN_ONCE what did not work at once. With
 * STAIN_ONCE "Πιο αριστερά." is always heard first (the owner's demo: the hand is heard being guided), and when it
 * was not yet, it is said now and "Εκεί είναι" comes STAIN_ONCE_FOUND_MS later (a tap meanwhile brings it at once).
 */
function found(state: FlowState, stain: StainState, ...before: Effect[]): Transition {
  if (!STAIN_ONCE || stain.directed) return touched(state, stain, ...before);
  const next: FlowState = { ...state, stain: { ...stain, step: 'pointing', directed: true } };
  const later: Effect = { type: 'later', ms: STAIN_ONCE_FOUND_MS, event: { type: 'STAIN_HINT', hint: 'found' } };
  return note(next, [strings(state.lang).guideHints.left], ...before, later);
}

/**
 * The hand on the stain's zone, or a tap while pointing: "Εκεί είναι" with the tip. After the outfit the day goes on
 * by itself (the next stain, the washing, the end); a search the user asked for waits for a tap to go back.
 */
function touched(state: FlowState, stain: StainState, ...before: Effect[]): Transition {
  const s = strings(state.lang);
  // The kind the close-up gave, else the one the analysis gave (a close-up that did not work).
  const kind = stain.kind ?? stain.garment.stain.kind ?? null;
  // After the outfit the washing says how to treat it, so the tip is not said twice.
  if (stain.walk) {
    return leaveStain(state, stain, ...before, earcon('done'), { type: 'speak', texts: [s.stainTouched(kind, null)] });
  }
  const said = s.stainTouched(kind, stain.tip);
  return prompt(stainStep(state, stain, 'done'), [said, s.tapToContinue], ...before, earcon('done'));
}

function leaveStain(state: FlowState, stain: StainState, ...before: Effect[]): Transition {
  const left: FlowState = { ...state, phase: stain.returnTo, guiding: false, stain: null };
  // After the outfit: the next stain, then the washing or the end of the day.
  if (stain.walk) return stainWalk(left, [], ...before);
  return resume(left, ...before);
}

/**
 * Back where the user was, from the session's memory: the garment they were on is said again, with the hand
 * guided to it, and a tap carries on from there. Without one, what to do in this step.
 */
function resume(state: FlowState, ...before: Effect[]): Transition {
  const s = strings(state.lang);
  const care = state.care;
  if (state.phase === 'CARE' && care?.step === 'item' && care.plan) return careItem(state, care.plan, care.index, ...before);
  const current = state.inventory?.items.find((item) => item.id === state.current);
  if (current) return showGarment(state, current, [], ...before);
  return prompt(state, [s.help[state.phase]], ...before);
}

/**
 * "το τρίτο", "νούμερο τρία": garment `n` of the inventory. In CARE and LOCATE the walk carries on from it, so
 * the user can go back to any garment; elsewhere it is said and the hand guided to it.
 */
function goToGarment(state: FlowState, n: number): Transition {
  const s = strings(state.lang);
  const items = state.inventory?.items ?? [];
  const item = items[n - 1];
  if (!item) return note(state, [s.noSuchGarment(items.length)], earcon('error'));
  const plan = state.care?.plan;
  const careIndex = plan?.garments.findIndex((care) => care.id === item.id) ?? -1;
  if (state.phase === 'CARE' && plan && careIndex >= 0) return careItem(state, plan, careIndex);
  if (state.phase === 'LOCATE') {
    const inOutfit = outfitItems(state).some((outfit) => outfit.id === item.id);
    return showGarment(state, item, inOutfit ? [] : [s.notInOutfit]);
  }
  return showGarment(state, item, []);
}

/** Where garment numbers can be asked for: steps with an inventory and nothing in the way. */
const NUMBERED_PHASES: readonly Phase[] = ['CONFIRM', 'ASK_MORE', 'LOCATE', 'CARE'];

function onStainEnded(state: FlowState, stain: StainState, outcome: StainOutcome): Transition {
  const s = strings(state.lang);
  if (outcome === 'found' || outcome === 'aborted') return stay(state); // "found" was already spoken
  // Tried once (the owner's demo): anything else still gets a direction, "Πιο αριστερά.", and a moment later is
  // found ("Εκεί είναι", then on), with no second camera; a tap meanwhile finds it at once.
  if (STAIN_ONCE) return found(state, stain);
  // No stain on the close-up: said so, never "clean", and the day goes on where it was.
  if (outcome === 'not_found') return leaveStain(state, stain, { type: 'speak', texts: [s.stainNotFound] }, earcon('done'));
  // No hand on it in time: said so, never "found", and a tap goes on.
  if (outcome === 'timeout') return note(stainStep(state, stain, 'done'), [s.stainTimeout], earcon('error'));
  const messages: Record<Exclude<StainOutcome, 'found' | 'aborted' | 'not_found' | 'timeout'>, string> = {
    too_dark: s.tooDark,
    no_camera: s.noCamera,
    error: s.stainError,
  };
  return note(stainStep(state, stain, 'ready'), [messages[outcome]], earcon('error'));
}

/**
 * CARE: ask for the plan of the garments with a stain; the rest need no washing today. From the end of LOCATE,
 * or "πλύσιμο" at any step with an inventory.
 */
function startCare(state: FlowState, text: string, ...before: Effect[]): Transition {
  const s = strings(state.lang);
  if (isBusy(state)) return note(state, [s.stillWorking]);
  if (!state.inventory) return note(state, [s.needsInventory], earcon('error'));
  const items = stainedItems(state);
  if (items.length === 0) return note(state, [s.careNoStain], ...before);
  // Asked for right after the outfit: said at once when it came, else its answer is waited for, not asked again.
  const early = state.washing;
  if (early?.plan) return sayWashing({ ...state, stain: null, guiding: false }, early.plan, [text], ...before);
  const requestId = early ? early.requestId : state.seq + 1;
  const next: FlowState = {
    ...state,
    phase: 'CARE',
    capturing: false,
    guiding: false,
    stain: null,
    care: { step: 'loading', plan: null, index: -1 },
    seq: Math.max(state.seq, requestId),
    pendingRequest: requestId,
  };
  const { state: after, effects } = prompt(next, [text], ...before, earcon('working'));
  if (early) return { state: after, effects };
  const inventory = { ...state.inventory, items };
  return { state: after, effects: [...effects, { type: 'care', requestId, inventory, lang: state.lang }] };
}

/**
 * The washing plan, said. After the outfit's stain walk (every stain shown) it is said at once, briefly, and the
 * day ends; otherwise ("πλύσιμο" before the outfit) one garment a tap, the hand guided to each.
 */
function sayWashing(state: FlowState, plan: CarePlan, lead: string[], ...before: Effect[]): Transition {
  const s = strings(state.lang);
  const next: FlowState = { ...state, pendingRequest: null, washing: null };
  if (plan.garments.length === 0) return finish(next, [...lead, s.allDone], ...before);
  if (plan.garments.every((care) => state.stainsShown.includes(care.id))) {
    return finish(next, [...lead, s.careLabelNote, ...washingSaid(state, plan), s.allDone], ...before);
  }
  return careItem(next, plan, 0, ...before, { type: 'speak', texts: [...lead, s.careLabelNote] });
}

/** What the washing plan says, garment by garment and then the loads (with more than one garment): its own words. */
function washingSaid(state: FlowState, plan: CarePlan): string[] {
  const items = state.inventory?.items ?? [];
  const said = plan.garments.flatMap((care) => {
    const garment = items.find((item) => item.id === care.id);
    return garment ? careSaid(state, care, garment) : [];
  });
  return plan.garments.length > 1 ? [...said, ...strings(state.lang).careLoads(plan, items)] : said;
}

/** The garment CARE is on, if any. */
function careGarment(state: FlowState): Garment | null {
  const care = state.care;
  const id = care?.step === 'item' ? care.plan?.garments[care.index]?.id : undefined;
  return state.inventory?.items.find((item) => item.id === id) ?? null;
}

/** Garment `index` of the plan: how to wash it, the stain if any, and the hand guided to it. */
function careItem(state: FlowState, plan: CarePlan, index: number, ...before: Effect[]): Transition {
  const s = strings(state.lang);
  const advice: GarmentCare | undefined = plan.garments[index];
  const garment = state.inventory?.items.find((item) => item.id === advice?.id);
  if (!advice || !garment) return careLoads({ ...state, guiding: false }, plan, ...before);
  // A stain is shown once: after the outfit's walk its washing is only said, with no hand guidance (see careSaid).
  const shown = state.stainsShown.includes(garment.id);
  const next: FlowState = {
    ...state,
    guiding: !shown,
    guideExplained: state.guideExplained || !shown,
    current: garment.id,
    care: { step: 'item', plan, index },
  };
  const how = shown ? [] : guideHow(state);
  const { state: after, effects } = prompt(next, [...careSaid(state, advice, garment), ...how, s.tapToContinue], ...before);
  return { state: after, effects: shown ? effects : [...effects, guideTo(state, garment)] };
}

/**
 * One garment's washing, in words. "βρες τον λεκέ" is offered only for a stain not shown yet ("πλύσιμο" before the
 * outfit): after the outfit's walk the user can still ask for it, but is never sent to it again.
 */
function careSaid(state: FlowState, advice: GarmentCare, garment: Garment): string[] {
  const s = strings(state.lang);
  const texts = [s.careItem(garment, advice)];
  if (advice.stain_care) texts.push(s.careStain(advice));
  if (advice.stain_care && !state.stainsShown.includes(garment.id)) texts.push(s.careFindStain(garment));
  return texts;
}

/** After the last garment: which ones go in the machine together, and what never mixes. */
function careLoads(state: FlowState, plan: CarePlan, ...before: Effect[]): Transition {
  const s = strings(state.lang);
  const items = state.inventory?.items ?? [];
  const next: FlowState = { ...state, guiding: false, care: { step: 'loads', plan, index: plan.garments.length } };
  return prompt(next, [...s.careLoads(plan, items), s.tapToContinue], ...before, earcon('done'));
}

function onCareTap(state: FlowState, care: CareState): Transition {
  const s = strings(state.lang);
  switch (care.step) {
    case 'loading':
      return note(state, [s.stillWorking], STOP_SPEECH);
    case 'failed':
      return startCare(state, s.careIntro, STOP_SPEECH);
    case 'item':
      return care.plan ? careItem(state, care.plan, care.index + 1, STOP_SPEECH) : stay(state, STOP_SPEECH);
    case 'loads':
      return finish(state, strings(state.lang).allDone, STOP_SPEECH);
  }
}

/** What to do with the phone while filming: directions only, never what it sees (that comes after the analysis). */
function hintText(lang: Lang, hint: Exclude<CaptureHint, { kind: 'garments' }>): string {
  const s = strings(lang);
  switch (hint.kind) {
    case 'fix':
      return s.captureHints[hint.issue];
    case 'frame':
      return s.frameFixes[hint.issue];
    case 'empty':
      return s.liveEmpty;
    case 'recording':
      return s.captureHints.recording;
  }
}

// Events

function onTap(state: FlowState): Transition {
  const s = strings(state.lang);
  // Any tap stops TTS; a tap while listening just closes the mic.
  if (state.listening) return stay({ ...state, listening: false }, STOP_SPEECH, { type: 'stopListening' });

  switch (state.phase) {
    case 'IDLE':
    case 'DONE':
      return start(fresh(state));
    case 'ACCESS':
      // Asking already: a tap only stops our speech, so the browser's dialog is heard.
      if (state.requestingAccess) return stay(state, STOP_SPEECH);
      return stay({ ...state, requestingAccess: true }, STOP_SPEECH, earcon('working'), { type: 'requestAccess' });
    case 'ASK_OCCASION':
    case 'ASK_PLACE':
    case 'CONFIRM':
    case 'ASK_MORE':
      return listen(state, STOP_SPEECH);
    case 'CAPTURE':
    case 'FLIP':
      return capture(state, STOP_SPEECH);
    case 'ANALYZING':
    case 'RECOMMEND':
      return note(state, [s.stillWorking], STOP_SPEECH);
    case 'LOCATE':
      return stainWalk(state, [], STOP_SPEECH);
    case 'STAIN':
      return state.stain ? onStainTap(state, state.stain) : stay(state, STOP_SPEECH);
    case 'CARE':
      return state.care ? onCareTap(state, state.care) : stay(state, STOP_SPEECH);
    case 'CALL':
      if (state.callStep === 'sharing') return stay(state, STOP_SPEECH);
      if (state.callStep === 'shared') {
        // Leaving for the call: the session is wiped first, as on "τέλος".
        const { state: done, effects } = endSession(state, [s.callJoining], STOP_SPEECH);
        return { state: done, effects: [...effects, { type: 'joinCall' }] };
      }
      return stay({ ...state, callStep: 'sharing' }, STOP_SPEECH, { type: 'shareCall', message: s.callMessage });

    case 'LABEL':
      return closeUp(state, STOP_SPEECH);
    case 'READING_LABEL':
      return note(state, [s.stillWorking], STOP_SPEECH);
  }
}

function onLongPress(state: FlowState): Transition {
  if (state.listening) return stay({ ...state, listening: false }, STOP_SPEECH, { type: 'stopListening' });
  return listen(state, STOP_SPEECH);
}

/** At most this many garments are read out for one search. */
export const MAX_SEARCH_RESULTS = 3;

function onSearch(state: FlowState, query: string): Transition {
  const s = strings(state.lang);
  if (!state.inventory) return note(state, [s.nothingSeenYet, nextStep(state)], earcon('error'));
  const found = findGarments(state.inventory.items, query, s.search);
  if (found.length === 0) return note(state, [s.foundNone, nextStep(state)], earcon('error'));
  const places = found
    .slice(0, MAX_SEARCH_RESULTS)
    .map((item) => s.locateItem(item, state.inventory?.items ?? []));
  const said = found.length > 1 ? [s.foundMany(found.length), ...places] : places;
  return prompt(state, [...said, nextStep(state)], earcon('done'));
}

function onHeard(state: FlowState, alternatives: string[]): Transition {
  const s = strings(state.lang);
  // "βρες …" carries its own words, so it is checked before the short commands; "βρες τον λεκέ" is not a search.
  const query = searchQuery(alternatives, s.search.prefixes);
  if (query !== null && matchCommand(alternatives, s.commands, ['stain']) === null) return onSearch(state, query);
  const allowed = [...GLOBAL_COMMANDS, ...(PHASE_COMMANDS[state.phase] ?? [])];
  // Other voices may come with a command, except where the user says content (the occasion, the place).
  const noisy = state.phase !== 'ASK_OCCASION' && state.phase !== 'ASK_PLACE';
  const command = matchCommand(alternatives, s.commands, allowed, noisy);

  switch (command) {
    case 'end':
      return finish(state, s.goodbye);
    case 'restart':
      return restartStep(state);
    case 'greek':
    case 'english':
      return switchLanguage(state, command === 'greek' ? 'el' : 'en');
    case 'repeat':
      return note(state, state.lastSpoken.length ? state.lastSpoken : [s.help[state.phase]]);
    case 'help':
      return note(state, [s.help[state.phase]]);
    case 'stop':
      // Silence; a filming or guiding camera turns off too (useVoiceFlow aborts it when the flag drops).
      if (state.stain?.walk) return leaveStain(state, state.stain, STOP_SPEECH); // on with the walk
      if (state.stain) return stay({ ...state, phase: state.stain.returnTo, guiding: false, stain: null }, STOP_SPEECH);
      return state.capturing
        ? note({ ...state, capturing: false }, [s.captureStopped], STOP_SPEECH)
        : stay({ ...state, guiding: false }, STOP_SPEECH);
    case 'slower':
    case 'faster': {
      const rate = stepRate(state.rate, command === 'faster' ? 1 : -1);
      if (rate === null) return note(state, [command === 'faster' ? s.fastest : s.slowest]);
      // The new rate applies from this confirmation on; then what the user may have missed.
      const confirm = command === 'faster' ? s.faster : s.slower;
      return note({ ...state, rate }, [confirm, ...state.lastSpoken], { type: 'setRate', rate });
    }
    case 'yes':
      if (state.phase === 'CONFIRM') return afterList(state); // more clothes or the outfit; stains after the outfit
      if (state.phase === 'ASK_MORE') return captureMore(state);
      return askRecommendation(state);
    case 'call':
      return offerCall(state, s.callOffer);
    case 'stain':
      return startStain(state);
    case 'care':
      return state.phase === 'CARE' ? note(state, state.lastSpoken) : startCare(state, s.careIntro);
    case 'list':
      if (!state.inventory) return note(state, [s.needsInventory], earcon('error'));
      return prompt(state, [...state.inventory.items.map((item, _, all) => s.inventoryItem(item, all)), nextStep(state)]);
    case 'where':
      if (!state.current && state.phase !== 'CARE' && state.phase !== 'LOCATE') return note(state, [s.nowhereYet]);
      return resume({ ...state, guiding: false });
    case 'no': {
      if (state.phase === 'STAIN' && state.stain) return leaveStain(state, state.stain);
      if (state.phase === 'ASK_MORE') return askRecommendation({ ...state, noMore: true }); // choose from these
      const misses = state.phase === 'CONFIRM' ? state.misses + 1 : state.misses;
      // Filming this photo again, from scratch: the garments of the earlier photos stay.
      const next: FlowState = { ...rescan(state), misses };
      if (state.phase === 'CONFIRM' && misses >= MISSES_BEFORE_CALL) {
        return offerCall(next, s.callOfferAfterMisses);
      }
      return prompt(next, [s.captureInstructions]);
    }
    case 'next':
      if (state.phase === 'CARE' && state.care) return onCareTap(state, state.care);
      if (state.phase === 'LOCATE') return stainWalk(state, []);
      return note(state, [s.help[state.phase]]);
    case 'shoot':
      return state.phase === 'LABEL' ? closeUp(state) : capture(state);
    case 'label':
      return startLabel(state);
    case 'back':
      return leaveLabel(state, state.labelReturn?.lastSpoken ?? []);
    case 'skip':
      // In FLIP: analyse the front alone, and say so with the inventory. In ASK_PLACE: no weather.
      if (state.phase === 'FLIP') {
        return state.frontFrames ? analyzeSides(state, state.frontFrames, []) : note(state, [s.didntUnderstand]);
      }
      return prompt({ ...state, phase: 'CAPTURE', place: null }, [s.captureInstructions]);
    case null:
      break;
  }

  if (state.inventory && NUMBERED_PHASES.includes(state.phase)) {
    const n = matchNumber(alternatives, s.numbers);
    if (n !== null) return goToGarment(state, n);
  }

  switch (state.phase) {
    case 'ASK_OCCASION': {
      const occasion = alternatives[0]?.trim();
      if (!occasion) return note(state, [s.didntHear], earcon('error'));
      return prompt({ ...state, phase: 'ASK_PLACE', occasion }, [s.gotIt, s.askPlace]);
    }
    case 'ASK_PLACE': {
      const place = alternatives[0]?.trim();
      if (!place) return note(state, [s.didntHear], earcon('error'));
      return prompt({ ...state, phase: 'CAPTURE', place }, [s.gotIt, s.captureInstructions]);
    }
    case 'CONFIRM':
      return note(state, [s.yesOrNo], earcon('error'));
    default:
      return note(state, [s.didntUnderstand], earcon('error'));
  }
}

function onListenFailed(state: FlowState, reason: ListenFailure): Transition {
  const s = strings(state.lang);
  const messages: Record<Exclude<ListenFailure, 'aborted'>, string> = {
    'no-speech': s.didntHear,
    'not-allowed': s.micDenied,
    unsupported: s.sttUnsupported,
    network: s.listenError,
    error: s.listenError,
  };
  if (reason === 'aborted') return stay(state);
  return note(state, [messages[reason]], earcon('error'));
}

function onCaptureFailed(state: FlowState, reason: CaptureFailure): Transition {
  const s = strings(state.lang);
  const messages: Record<CaptureFailure, string> = {
    too_dark: s.tooDark,
    no_camera: s.noCamera,
    error: s.captureError,
  };
  return note({ ...state, capturing: false }, [messages[reason]], earcon('error'));
}

/** One analysis for both sides (or the front only). The frames leave the state here: nothing keeps them. */
function analyzeSides(state: FlowState, frontB64: string[], backB64: string[]): Transition {
  const s = strings(state.lang);
  const requestId = state.seq + 1;
  return stay(
    {
      ...state,
      phase: 'ANALYZING',
      frontFrames: null,
      frontScan: [],
      frontOnly: BACK_SIDE && backB64.length === 0, // said only when the back could have been filmed
      seq: requestId,
      pendingRequest: requestId,
    },
    earcon('working'),
    { type: 'speak', texts: [s.analyzing] },
    {
      type: 'analyze',
      requestId,
      frontB64,
      backB64,
      scanB64: SCAN_MEMORY ? state.frontScan : [],
      seen: SCAN_MEMORY ? state.seen : [],
      lang: state.lang,
    },
  );
}

/**
 * "ξανά από την αρχή": the step the user is on, from its beginning, keeping nothing it made. In the clothes of a
 * photo (filming, the list, "έχεις κι άλλα;") that photo is filmed again with no scan memory, the earlier photos
 * kept; a stain search starts again at the garment; the walk and the washing from their first garment; a
 * question is asked again. Whatever was running (camera, hand guidance, an answer awaited) stops.
 */
function restartStep(state: FlowState): Transition {
  const s = strings(state.lang);
  const quiet: FlowState = { ...state, capturing: false, guiding: false, pendingRequest: null };
  switch (state.phase) {
    case 'IDLE':
    case 'ACCESS':
    case 'DONE':
      return start(fresh(state));
    case 'ASK_OCCASION':
      return prompt({ ...quiet, occasion: null }, [s.askOccasion], STOP_SPEECH);
    case 'ASK_PLACE':
      return prompt({ ...quiet, place: null }, [s.askPlace], STOP_SPEECH);
    case 'CAPTURE':
    case 'FLIP':
    case 'ANALYZING':
    case 'CONFIRM':
    case 'ASK_MORE': {
      return prompt(rescan(quiet), [state.photo > 1 ? s.captureMore : s.captureInstructions], STOP_SPEECH);
    }
    case 'STAIN': {
      const stain = state.stain;
      if (!stain) return askRecommendation(quiet, STOP_SPEECH);
      return pointAt(quiet, stain.garment, { returnTo: stain.returnTo, walk: stain.walk, laidOut: state.inventory?.items ?? [] }, STOP_SPEECH);
    }
    case 'RECOMMEND':
      return askRecommendation(quiet, STOP_SPEECH);
    case 'LOCATE':
      return stainWalk({ ...quiet, stainsShown: [] }, [], STOP_SPEECH);
    case 'CARE':
      return state.care?.plan
        ? careItem(quiet, state.care.plan, 0, STOP_SPEECH)
        : startCare({ ...quiet, care: null }, s.careIntro, STOP_SPEECH);
    case 'LABEL':
    case 'READING_LABEL':
      return prompt({ ...quiet, phase: 'LABEL' }, [s.labelInstructions], STOP_SPEECH);
    case 'CALL':
      return offerCall(quiet, s.callOffer);
  }
}

/**
 * This photo filmed again, whoever asked (the user's "όχι" or "από την αρχή", a failed analysis, no clothes seen):
 * nothing of the attempt is kept, in memory or on the screen (its garments, the live glances, its frames, its
 * stains already shown). The photos confirmed before it stay.
 */
function rescan(state: FlowState): FlowState {
  const earlier = new Set(state.earlier.map((g) => g.id));
  return {
    ...state,
    phase: 'CAPTURE',
    capturing: false,
    pendingRequest: null,
    inventory: kept(state),
    seen: [],
    frontFrames: null,
    frontScan: [],
    frontOnly: false,
    stainsShown: state.stainsShown.filter((id) => earlier.has(id)),
  };
}

/** The garments of the photos confirmed before this one, as an inventory; null before the first. */
function kept(state: FlowState): Inventory | null {
  return state.earlier.length ? { items: state.earlier, frame_issues: [] } : null;
}

/**
 * "Ναι, έχω κι άλλα": this photo's garments are kept, and the next photo starts with no scan memory, so the camera
 * and the analysis never take the new clothes for the ones already seen.
 */
function captureMore(state: FlowState): Transition {
  const s = strings(state.lang);
  const next: FlowState = {
    ...state,
    phase: 'CAPTURE',
    photo: state.photo + 1,
    earlier: state.inventory?.items ?? [],
    seen: [],
    frontOnly: false,
  };
  return prompt(next, [s.captureMore]);
}

function onAnalyzed(state: FlowState, analysed: Inventory): Transition {
  const s = strings(state.lang);
  const next = { ...state, pendingRequest: null };
  // This photo's garments, numbered after the earlier photos' (g4, g5…) and marked with their photo.
  const fresh = analysed.items.map((item, i) => ({ ...item, id: `g${state.earlier.length + i + 1}`, photo: state.photo }));
  const inventory: Inventory = { ...analysed, items: [...state.earlier, ...fresh] };
  if (fresh.length === 0) {
    const missed: FlowState = { ...rescan(next), misses: state.misses + 1 };
    if (missed.misses >= MISSES_BEFORE_CALL) return offerCall(missed, s.callOfferAfterMisses);
    return prompt(missed, [s.noClothes], earcon('error'));
  }

  // This photo's garments one by one, each by where it lies in it: no "I see three garments", no numbers.
  const texts = [
    s.inventoryIntro,
    ...fresh.map((item, _, all) => s.inventoryItem(item, all)),
    ...(state.frontOnly ? [s.frontOnlyNote] : []),
  ];
  // From now on the list is the memory: a new capture keeps these numbers.
  const seen = inventory.items
    .slice(0, MAX_SEEN)
    .map((item, i) => ({ number: i + 1, category: item.category, name: item.name, color: item.color }));
  // No "yes" to the list: straight on to more clothes, or the outfit; "start over" films it again.
  const listed: FlowState = { ...next, inventory, seen };
  if (listed.photo < MAX_PHOTOS && !listed.noMore) return prompt({ ...listed, phase: 'ASK_MORE' }, [...texts, s.askMore], earcon('done'));
  return askRecommendation(listed, earcon('done'), { type: 'speak', texts });
}

function onRecommended(state: FlowState, recommendation: Recommendation): Transition {
  const s = strings(state.lang);
  const next: FlowState = { ...state, pendingRequest: null, recommendation };
  // Ids are validated server-side too (golden rule 6); unknown ids are dropped here.
  const items = outfitItems(next);
  // No outfit: the rationale says why (all for home, all damaged), then a general idea of what would suit.
  if (items.length === 0) {
    return finish(next, [recommendation.rationale, ...recommendation.warnings, s.noOutfit].filter(Boolean).join(' '));
  }

  const laidOut = next.inventory?.items ?? [];
  const summary = [s.recommendation(items, laidOut), recommendation.rationale].filter(Boolean).join(' ');
  // A fixed opening and the day's weather in words, both from files: the voice starts at once, in the same voice,
  // while the outfit is made. The warnings after it build on the weather.
  // The city the user named, when it was found; said so when it was not; nothing without one.
  const w = recommendation.weather;
  const weather = w ? [s.weatherIn(w.place, weatherBand(w))] : state.place ? [s.weatherUnknown] : [];
  const lead = [s.outfitIntro, ...weather, summary, ...recommendation.warnings];
  const validated = { ...recommendation, outfit: items.map((item) => item.id) };
  // Out of RECOMMEND first: what follows (the washing, the end) must not take the app for still busy.
  const located: FlowState = { ...next, phase: 'LOCATE', recommendation: validated };
  // Then the stains, the hand guided onto each, or the end of the day. The washing of the stained garments is asked
  // for now, while they are shown, so it is said at once when they end.
  const stained = stainedItems(located);
  if (!stained.length) return stainWalk(located, lead, earcon('done'));
  const requestId = located.seq + 1;
  const asking: FlowState = { ...located, seq: requestId, washing: { requestId, plan: null } };
  const inventory = { ...(located.inventory as Inventory), items: stained };
  return stainWalk(asking, lead, earcon('done'), { type: 'care', requestId, inventory, lang: state.lang });
}

export function transition(state: FlowState, event: FlowEvent): Transition {
  const s = strings(state.lang);
  const waitingFor = (phase: Phase, requestId: number) =>
    state.phase === phase && state.pendingRequest === requestId;

  switch (event.type) {
    case 'OPENED':
      // The page opened and the browser lets it speak before a touch: how to start, since nothing shows it.
      return state.phase === 'IDLE' ? prompt(state, [s.startPrompt]) : stay(state);
    case 'TAP':
      return onTap(state);
    case 'LONG_PRESS':
      return onLongPress(state);

    case 'HEARD':
      if (!state.listening) return stay(state);
      return onHeard({ ...state, listening: false }, event.alternatives);
    case 'LISTEN_FAILED':
      if (!state.listening) return stay(state);
      return onListenFailed({ ...state, listening: false }, event.reason);

    case 'CAPTURE_HINT':
      // Live guidance while filming; not what "επανάλαβε" repeats.
      if (!state.capturing) return stay(state);
      if (event.hint.kind === 'garments') {
        // Remembered for the analysis, but not said: the user is holding the phone, and the list comes after.
        const known = new Set(state.seen.map((g) => g.number));
        return stay({ ...state, seen: [...state.seen, ...event.hint.garments.filter((g) => !known.has(g.number))] });
      }
      return note(state, [hintText(state.lang, event.hint)]);
    case 'CAPTURED': {
      if (!state.capturing) return stay(state);
      if (state.phase === 'LABEL') {
        const requestId = state.seq + 1;
        return stay(
          { ...state, phase: 'READING_LABEL', capturing: false, seq: requestId, pendingRequest: requestId },
          earcon('working'),
          { type: 'speak', texts: [s.readingLabel] },
          { type: 'readLabel', requestId, framesB64: event.framesB64, lang: state.lang },
        );
      }
      if (state.phase === 'CAPTURE') {
        if (!BACK_SIDE) {
          return analyzeSides({ ...state, capturing: false, frontScan: event.scanB64 ?? [] }, event.framesB64, []);
        }
        // The front is in: now the back, since a stain can be behind.
        return prompt(
          { ...state, phase: 'FLIP', capturing: false, frontFrames: event.framesB64, frontScan: event.scanB64 ?? [] },
          [s.flipInstructions],
          earcon('done'),
        );
      }
      if (state.phase !== 'FLIP' || !state.frontFrames) return stay(state);
      return analyzeSides({ ...state, capturing: false }, state.frontFrames, event.framesB64);
    }
    case 'CAPTURE_FAILED':
      if (!state.capturing) return stay(state);
      return onCaptureFailed(state, event.reason);

    case 'ANALYZED':
      if (!waitingFor('ANALYZING', event.requestId)) return stay(state);
      return onAnalyzed(state, event.inventory);
    case 'ANALYZE_FAILED':
      if (!waitingFor('ANALYZING', event.requestId)) return stay(state);
      // The frames are never kept, so every analyze failure means filming again.
      return prompt(rescan(state), [s.failures[event.code], s.retryAnalyze], earcon('error'));

    case 'RECOMMENDED':
      if (!waitingFor('RECOMMEND', event.requestId)) return stay(state);
      return onRecommended(state, event.recommendation);
    case 'RECOMMEND_FAILED':
      if (!waitingFor('RECOMMEND', event.requestId)) return stay(state);
      return prompt({ ...state, phase: 'CONFIRM', pendingRequest: null }, [s.failures[event.code], s.retryRecommend], earcon('error'));

    case 'LABEL_READ':
      if (!waitingFor('READING_LABEL', event.requestId)) return stay(state);
      return onLabelRead(state, event.label);
    case 'LABEL_FAILED':
      if (!waitingFor('READING_LABEL', event.requestId)) return stay(state);
      return prompt({ ...state, phase: 'LABEL', pendingRequest: null }, [s.failures[event.code], s.retryLabel], earcon('error'));

    case 'IDLE_TIMEOUT':
      if (state.phase === 'IDLE') return stay(state);
      return note(fresh(state), [s.timeout, s.tapToRestart], STOP_SPEECH, { type: 'stopListening' });

    case 'ACCESS_STATE': {
      const next = { ...state, access: event.access };
      // Allowed in the site settings while we waited: carry on without another tap.
      if (state.phase === 'ACCESS' && !state.requestingAccess && event.access === 'granted') return askOccasion(next);
      return stay(next);
    }
    case 'GUIDE_HINT':
      // Directions are not what "επανάλαβε" repeats; "found" ends the guidance for this item.
      if (!state.guiding) return stay(state);
      if (event.hint === 'found') {
        // Walking the outfit or the washing: a tap moves on; the garment was named just before.
        const garment = state.inventory?.items.find((item) => item.id === state.current);
        const walking = (state.phase === 'LOCATE' || state.phase === 'CARE') && garment;
        const texts = walking ? [s.garmentFound] : [s.guideHere, nextStep(state)];
        return note({ ...state, guiding: false }, texts, earcon('done'));
      }
      return note(state, [s.guideHints[event.hint]]);

    case 'STAIN_FIX':
      if (state.stain?.step !== 'framing') return stay(state);
      return note(state, [s.captureHints[event.issue]]);
    case 'STAIN_LOCATING':
      if (state.stain?.step !== 'framing') return stay(state);
      return note(stainStep(state, state.stain, 'locating'), [s.stainSearching]);
    case 'STAIN_LOCATED': {
      if (state.stain?.step !== 'locating') return stay(state);
      // "Εκεί είναι…" is made ready while the hand is guided (after the outfit without the tip, left to the washing).
      const touchedSoon: Effect = { type: 'prepare', texts: [s.stainTouched(event.kind, state.stain.walk ? null : event.tip)] };
      return prompt(
        { ...state, stain: { ...state.stain, step: 'pointing', kind: event.kind, tip: event.tip } },
        [s.stainPoint],
        earcon('done'),
        touchedSoon,
      );
    }
    case 'STAIN_HINT': {
      const stain = state.stain;
      if (stain?.step !== 'pointing') return stay(state);
      if (event.hint === 'found') return found(state, stain);
      const directed: FlowState = event.hint === 'left' ? { ...state, stain: { ...stain, directed: true } } : state;
      return note(directed, [event.hint === 'moved' ? s.stainMoved : s.guideHints[event.hint]]);
    }
    case 'STAIN_ENDED':
      if (!state.stain || !isPointingStain(state)) return stay(state);
      return onStainEnded(state, state.stain, event.outcome);
    case 'CARED': {
      if (waitingFor('CARE', event.requestId)) return sayWashing(state, event.plan, []);
      if (state.washing?.requestId !== event.requestId) return stay(state);
      // Asked for early, while the stains are shown: kept, and its words made ready, for when they end.
      const washing = { requestId: event.requestId, plan: event.plan };
      return stay({ ...state, washing }, { type: 'prepare', texts: [washingSaid(state, event.plan).join(' ')] });
    }
    case 'CARE_FAILED':
      if (!waitingFor('CARE', event.requestId)) {
        // The early one failed: asked for again when the stains end.
        return state.washing?.requestId === event.requestId ? stay({ ...state, washing: null }) : stay(state);
      }
      // A tap asks again, anew: not for the early one that failed.
      if (state.washing?.requestId === event.requestId) state = { ...state, washing: null };
      return note(
        { ...state, pendingRequest: null, care: { step: 'failed', plan: null, index: -1 } },
        [s.failures[event.code], s.careRetry],
        earcon('error'),
      );
    case 'CALL_SHARED':
      if (state.phase !== 'CALL' || state.callStep !== 'sharing') return stay(state);
      return prompt({ ...state, callStep: 'shared' }, [s.callShared], earcon('done'));
    case 'CALL_SHARE_FAILED':
      if (state.phase !== 'CALL' || state.callStep !== 'sharing') return stay(state);
      return note(
        { ...state, callStep: 'offer' },
        [event.reason === 'cancelled' ? s.callNotShared : s.callUnsupported],
        earcon('error'),
      );
    case 'ACCESS_RESULT':
      if (!state.requestingAccess) return stay(state);
      if (event.granted) return askOccasion({ ...state, access: 'granted', requestingAccess: false });
      return prompt({ ...state, access: 'denied', requestingAccess: false }, [s.accessDenied], earcon('error'));
  }
}

/** Phases where the app is waiting on the backend and must keep making sound (golden rule 3). */
export const isBusy = (state: FlowState) =>
  state.capturing ||
  state.phase === 'ANALYZING' ||
  state.phase === 'RECOMMEND' ||
  state.phase === 'READING_LABEL' ||
  // Phase-checked: a command may leave CARE while the answer is still coming.
  (state.phase === 'CARE' && state.care?.step === 'loading') ||
  state.stain?.step === 'locating';

/** A stain pointing camera session should be running: useVoiceFlow aborts it as soon as this turns false. */
export const isPointingStain = (state: FlowState) =>
  state.stain?.step === 'framing' || state.stain?.step === 'locating' || state.stain?.step === 'pointing';
