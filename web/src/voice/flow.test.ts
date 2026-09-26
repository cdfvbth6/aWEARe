import { describe, expect, it } from 'vitest';
import { el } from '../i18n/el';
import { initialState, isBusy, transition, type Effect, type FlowEvent, type FlowState } from './flow';
import { DEFAULT_RATE } from './rate';
import { DEMO_CARE_PLAN, DEMO_INVENTORY, DEMO_RECOMMENDATION } from './testData';
import type { Inventory, Recommendation } from './types';

/** Runs events in order and returns the final state plus the effects of the last event. */
/** Most tests start with camera and microphone already allowed; 'access' below covers the rest. */
function run(events: FlowEvent[], from: FlowState = initialState('el', { seq: 0, rate: DEFAULT_RATE, access: 'granted', profile: false })) {
  let state = from;
  let effects: Effect[] = [];
  for (const event of events) ({ state, effects } = transition(state, event));
  return { state, effects };
}

const spoken = (effects: Effect[]) =>
  effects.flatMap((effect) => (effect.type === 'speak' ? effect.texts : []));
const find = <T extends Effect['type']>(effects: Effect[], type: T) =>
  effects.find((effect): effect is Extract<Effect, { type: T }> => effect.type === type);

const TAP: FlowEvent = { type: 'TAP' };
const heard = (...alternatives: string[]): FlowEvent => ({ type: 'HEARD', alternatives });

const toPlace: FlowEvent[] = [TAP, TAP, heard('βραδινή έξοδος')];
const toCapture: FlowEvent[] = [...toPlace, TAP, heard('παράλειψη')];
const FRONT: FlowEvent = { type: 'CAPTURED', framesB64: ['front1', 'front2'] };
const BACK: FlowEvent = { type: 'CAPTURED', framesB64: ['back1', 'back2'] };
/** Front, turn the clothes over, back: then the analysis. */
const toAnalyzing: FlowEvent[] = [...toCapture, TAP, FRONT, TAP, BACK];
const toConfirm: FlowEvent[] = [...toAnalyzing, { type: 'ANALYZED', requestId: 1, inventory: DEMO_INVENTORY }];
const toLocate: FlowEvent[] = [
  ...toConfirm,
  TAP,
  heard('ναι'),
  { type: 'RECOMMENDED', requestId: 2, recommendation: DEMO_RECOMMENDATION },
];

describe('happy path', () => {
  it('first tap asks for the occasion', () => {
    const { state, effects } = run([TAP]);
    expect(state.phase).toBe('ASK_OCCASION');
    expect(spoken(effects)).toEqual([el.askOccasion]);
  });

  it('a tap in ASK_OCCASION opens the mic and stops TTS first', () => {
    const { state, effects } = run([TAP, TAP]);
    expect(state.listening).toBe(true);
    expect(effects.map((e) => e.type)).toEqual(['stopSpeech', 'listen']);
  });

  it('the heard occasion is echoed back, then the city is asked', () => {
    const { state, effects } = run(toPlace);
    expect(state.phase).toBe('ASK_PLACE');
    expect(state.occasion).toBe('βραδινή έξοδος');
    expect(spoken(effects)).toEqual([`${el.occasionAck('βραδινή έξοδος')} ${el.askPlace}`]);
  });

  it('"παράλειψη" goes on to CAPTURE without a place', () => {
    const { state, effects } = run(toCapture);
    expect(state.phase).toBe('CAPTURE');
    expect(state.place).toBeNull();
    expect(spoken(effects)).toEqual([el.captureInstructions]);
  });

  it('a tap in CAPTURE films; the frames go to analyze but are never stored', () => {
    const afterTap = run([...toCapture, TAP]);
    expect(find(afterTap.effects, 'capture')).toBeDefined();
    expect(isBusy(afterTap.state)).toBe(true);

    const { state, effects } = run(toAnalyzing);
    expect(state.phase).toBe('ANALYZING');
    expect(find(effects, 'analyze')).toMatchObject({ frontB64: ['front1', 'front2'], backB64: ['back1', 'back2'] });
    expect(JSON.stringify(state)).not.toContain('front1');
    expect(JSON.stringify(state)).not.toContain('back1');
    expect(spoken(effects)).toEqual([el.analyzing]);
  });

  it('speaks live guidance while filming, without changing what "επανάλαβε" repeats', () => {
    const filming = run([...toCapture, TAP]);
    const hints: [FlowEvent, string][] = [
      [{ type: 'CAPTURE_HINT', hint: { kind: 'fix', issue: 'tilted' } }, el.captureHints.tilted],
      [{ type: 'CAPTURE_HINT', hint: { kind: 'frame', issue: 'cut_off_left' } }, el.frameIssues.cut_off_left],
      [{ type: 'CAPTURE_HINT', hint: { kind: 'empty' } }, el.liveEmpty],
      [{ type: 'CAPTURE_HINT', hint: { kind: 'recording' } }, el.captureHints.recording],
    ];
    for (const [event, text] of hints) {
      const { state, effects } = run([event], filming.state);
      expect(spoken(effects)).toEqual([text]);
      expect(state.lastSpoken).toEqual(filming.state.lastSpoken);
      expect(state.capturing).toBe(true);
    }
  });

  it('ignores guidance that arrives after filming ended', () => {
    const { effects } = run([...toAnalyzing, { type: 'CAPTURE_HINT', hint: { kind: 'fix', issue: 'shaky' } }]);
    expect(effects).toEqual([]);
  });

  it('reads the garments one by one with their numbers, never "I see five", and asks for confirmation', () => {
    const { state, effects } = run(toConfirm);
    expect(state.phase).toBe('CONFIRM');
    expect(spoken(effects)).toEqual([
      el.inventoryIntro,
      ...DEMO_INVENTORY.items.map((item, i) => el.inventoryItem(item, i + 1)),
      el.numberingNote,
      el.confirmQuestion,
    ]);
  });

  it('"ναι" asks for a recommendation with the occasion and inventory', () => {
    const { state, effects } = run([...toConfirm, TAP, heard('ναι')]);
    expect(state.phase).toBe('RECOMMEND');
    expect(find(effects, 'recommend')).toMatchObject({
      requestId: 2,
      occasion: 'βραδινή έξοδος',
      inventory: DEMO_INVENTORY,
    });
  });

  it('speaks the outfit with its rationale, then guides item by item', () => {
    const { state, effects } = run(toLocate);
    expect(state.phase).toBe('LOCATE');
    expect(spoken(effects)).toEqual([
      `Το ρούχο δύο, πουκάμισο γαλάζιο, ταιριάζει με το ρούχο τέσσερα, τζιν σκούρο μπλε και το ρούχο πέντε, παπούτσια λευκά. ${DEMO_RECOMMENDATION.rationale}`,
      el.locatePrompt(2),
    ]);

    const first = run([TAP], state);
    // The demo's chosen shirt is the wrinkled twin without a stain: its condition is said when it is found.
    expect(spoken(first.effects)).toEqual([
      'Ρούχο δύο: το πουκάμισο, γαλάζιο, πάνω δεξιά, με κουμπάκια στον γιακά. Ίσως θέλει σιδέρωμα.',
    ]);
  });

  it('after the last item goes on to how to wash the clothes with a stain, and only those', () => {
    const { state, effects } = run([...toLocate, TAP, TAP, TAP, TAP]);
    expect(state.phase).toBe('CARE');
    expect(spoken(effects)).toEqual([el.careAfterOutfit]);
    expect(find(effects, 'care')?.inventory.items.map((item) => item.id)).toEqual(['g1']); // the stained shirt
    expect(isBusy(state)).toBe(true);
  });
});

describe('global commands', () => {
  it('"επανάλαβε" repeats the last prompt without changing phase', () => {
    const { state, effects } = run([...toConfirm, TAP, heard('επανάλαβε')]);
    expect(state.phase).toBe('CONFIRM');
    expect(spoken(effects)).toEqual(spoken(run(toConfirm).effects));
  });

  it('"επανάλαβε" is not overwritten by error messages', () => {
    const { effects } = run([...toConfirm, TAP, heard('ίσως'), TAP, heard('επανάλαβε')]);
    expect(spoken(effects)).toEqual(spoken(run(toConfirm).effects));
  });

  it('"βοήθεια" speaks the help for the current phase', () => {
    const { effects } = run([TAP, TAP, heard('βοήθεια')]);
    expect(spoken(effects)).toEqual([el.help.ASK_OCCASION]);
  });

  it('"τέλος" wipes everything, even mid-analysis', () => {
    const { state, effects } = run([...toAnalyzing, { type: 'LONG_PRESS' }, heard('τέλος')]);
    expect(state.phase).toBe('DONE');
    expect(state.occasion).toBeNull();
    expect(spoken(effects)).toEqual([el.goodbye]);
  });

  it('long press opens the mic for commands in CAPTURE, and "τράβα" starts filming', () => {
    const { effects } = run([...toCapture, { type: 'LONG_PRESS' }, heard('τράβα')]);
    expect(find(effects, 'capture')).toBeDefined();
  });
});

describe('errors and stale results', () => {
  it('"όχι" goes back to CAPTURE and drops the inventory', () => {
    const { state } = run([...toConfirm, TAP, heard('όχι')]);
    expect(state.phase).toBe('CAPTURE');
    expect(state.inventory).toBeNull();
  });

  it('too dark: stays in CAPTURE and says why', () => {
    const { state, effects } = run([...toCapture, TAP, { type: 'CAPTURE_FAILED', reason: 'too_dark' }]);
    expect(state.phase).toBe('CAPTURE');
    expect(state.capturing).toBe(false);
    expect(spoken(effects)).toEqual([el.tooDark]);
  });

  it('ignores an analysis that arrives after the user ended the session', () => {
    const ended = run([...toAnalyzing, { type: 'LONG_PRESS' }, heard('τέλος'), TAP, TAP, heard('δουλειά'), TAP]);
    const late = transition(ended.state, { type: 'ANALYZED', requestId: 1, inventory: DEMO_INVENTORY });
    expect(late.state).toBe(ended.state);
    expect(late.effects).toEqual([]);
  });

  it('no clothes: back to CAPTURE', () => {
    const empty = { items: [], frame_issues: [] };
    const { state } = run([...toAnalyzing, { type: 'ANALYZED', requestId: 1, inventory: empty }]);
    expect(state.phase).toBe('CAPTURE');
  });

  it('mentions the first frame issue, translated from its code', () => {
    const inventory: Inventory = { ...DEMO_INVENTORY, frame_issues: ['cut_off_right', 'blurry'] };
    const { effects } = run([...toAnalyzing, { type: 'ANALYZED', requestId: 1, inventory }]);
    expect(spoken(effects)).toContain(el.frameIssues.cut_off_right);
    expect(spoken(effects)).not.toContain(el.frameIssues.blurry);
  });

  it.each(['timeout', 'network', 'bad_image', 'upstream_unavailable'] as const)(
    'analyze failure "%s": says what happened, asks to film again',
    (code) => {
      const { state, effects } = run([...toAnalyzing, { type: 'ANALYZE_FAILED', requestId: 1, code }]);
      expect(state.phase).toBe('CAPTURE');
      expect(spoken(effects)).toEqual([`${el.failures[code]} ${el.retryAnalyze}`]);
      expect(effects).toContainEqual({ type: 'earcon', name: 'error' });
    },
  );

  it('drops outfit ids that are not in the inventory', () => {
    const recommendation = { ...DEMO_RECOMMENDATION, outfit: ['g2', 'g99'] };
    const { state } = run([
      ...toConfirm,
      TAP,
      heard('ναι'),
      { type: 'RECOMMENDED', requestId: 2, recommendation },
    ]);
    expect(state.recommendation?.outfit).toEqual(['g2']);
  });

  it('recommend failure returns to CONFIRM so "ναι" retries', () => {
    const { state } = run([...toConfirm, TAP, heard('ναι'), { type: 'RECOMMEND_FAILED', requestId: 2, code: 'timeout' }]);
    expect(state.phase).toBe('CONFIRM');
    expect(state.inventory).toEqual(DEMO_INVENTORY);
    expect(state.lastSpoken).toEqual([`${el.failures.timeout} ${el.retryRecommend}`]);
  });

  it('no speech: explains and stays put', () => {
    const { state, effects } = run([TAP, TAP, { type: 'LISTEN_FAILED', reason: 'no-speech' }]);
    expect(state.phase).toBe('ASK_OCCASION');
    expect(state.listening).toBe(false);
    expect(spoken(effects)).toEqual([el.didntHear]);
  });

  it('idle timeout wipes the session', () => {
    const { state } = run([...toConfirm, { type: 'IDLE_TIMEOUT' }]);
    expect(state.phase).toBe('IDLE');
    expect(state.inventory).toBeNull();
  });
});

describe('speech controls', () => {
  const HOLD: FlowEvent = { type: 'LONG_PRESS' };

  it('"πιο αργά" slows down, confirms, then repeats what was said', () => {
    const { state, effects } = run([...toConfirm, HOLD, heard('πιο αργά')]);
    expect(state.phase).toBe('CONFIRM');
    expect(state.rate).toBeCloseTo(0.9);
    const types = effects.map((e) => e.type);
    expect(types.indexOf('setRate')).toBeLessThan(types.indexOf('speak')); // the confirmation already sounds slower
    expect(spoken(effects)).toEqual([el.slower, ...spoken(run(toConfirm).effects)]);
  });

  it('stops at the limits and says so', () => {
    const fastest = run([TAP, ...Array.from({ length: 4 }, () => [HOLD, heard('πιο γρήγορα')]).flat()]);
    expect(fastest.state.rate).toBeCloseTo(1.7);
    expect(spoken(fastest.effects)).toEqual([el.fastest]);
    expect(find(fastest.effects, 'setRate')).toBeUndefined();
  });

  it('the rate survives "τέλος", the session does not', () => {
    const { state } = run([TAP, HOLD, heard('πιο αργά'), HOLD, heard('τέλος')]);
    expect(state.phase).toBe('DONE');
    expect(state.rate).toBeCloseTo(0.9);
    expect(state.occasion).toBeNull();
  });

  it('"σταμάτα" only silences, and keeps the phase', () => {
    const { state, effects } = run([...toConfirm, HOLD, heard('σταμάτα')]);
    expect(state.phase).toBe('CONFIRM');
    expect(effects).toEqual([{ type: 'stopSpeech' }]);
  });

  it('"σταμάτα" while filming stops the camera and says how to restart', () => {
    const { state, effects } = run([...toCapture, TAP, HOLD, heard('σταμάτα')]);
    expect(state.capturing).toBe(false);
    expect(spoken(effects)).toEqual([el.captureStopped]);
    // Frames that still arrive from the aborted camera are ignored.
    expect(transition(state, { type: 'CAPTURED', framesB64: ['late'] }).effects).toEqual([]);
  });
});

describe('voice search', () => {
  const HOLD: FlowEvent = { type: 'LONG_PRESS' };

  it('"βρες" reads where the garment is, and "επανάλαβε" repeats it', () => {
    const { state, effects } = run([...toLocate, HOLD, heard('βρες τα παπούτσια')]);
    expect(state.phase).toBe('LOCATE');
    expect(spoken(effects)).toEqual([el.locateItem(DEMO_INVENTORY.items[4], 5)]);
    const again = run([HOLD, heard('επανάλαβε')], state);
    expect(spoken(again.effects)).toEqual(spoken(effects));
  });

  it('counts first when several match', () => {
    const { effects } = run([...toConfirm, TAP, heard('πού είναι το γαλάζιο πουκάμισο')]);
    const texts = spoken(effects);
    expect(texts[0]).toBe(el.foundMany(2));
    expect(texts).toHaveLength(3);
  });

  it('works even in long sentences, which never count as short commands', () => {
    const { effects } = run([...toConfirm, TAP, heard('βρες μου σε παρακαλώ το σκούρο μπλε τζιν')]);
    expect(spoken(effects)[0]).toContain('το τζιν, σκούρο μπλε');
  });

  it('before any video: says so', () => {
    const { effects } = run([...toCapture, HOLD, heard('βρες το τζιν')]);
    expect(spoken(effects)).toEqual([el.nothingSeenYet]);
  });

  it('nothing found: says so and keeps the phase', () => {
    const { state, effects } = run([...toConfirm, TAP, heard('βρες το καπέλο')]);
    expect(state.phase).toBe('CONFIRM');
    expect(spoken(effects)).toEqual([el.foundNone]);
  });
});

describe('care label', () => {
  const HOLD: FlowEvent = { type: 'LONG_PRESS' };
  const LABEL = { readable: true, wash_temp_c: 30, symbols: ['machine_wash', 'no_bleach'] } as const;
  const toLabel = [...toConfirm, HOLD, heard('ετικέτα')];
  const toReading = [...toLabel, TAP, { type: 'CAPTURED', framesB64: ['label'] } as FlowEvent];

  it('"ετικέτα" from any step asks for the close-up and remembers where we were', () => {
    const { state, effects } = run(toLabel);
    expect(state.phase).toBe('LABEL');
    expect(state.labelReturn?.phase).toBe('CONFIRM');
    expect(spoken(effects)).toEqual([el.labelInstructions]);
  });

  it('a tap takes the close-up (no guided scan) and the frames go to readLabel', () => {
    expect(find(run([...toLabel, TAP]).effects, 'captureCloseUp')).toBeDefined();
    const { state, effects } = run(toReading);
    expect(state.phase).toBe('READING_LABEL');
    expect(isBusy(state)).toBe(true);
    expect(find(effects, 'readLabel')).toMatchObject({ framesB64: ['label'] });
  });

  it('reads temperature and symbols, then goes back with the inventory intact', () => {
    const readId = run(toReading).state.pendingRequest!;
    const { state, effects } = run([...toReading, { type: 'LABEL_READ', requestId: readId, label: { ...LABEL, symbols: [...LABEL.symbols] } }]);
    expect(state.phase).toBe('CONFIRM');
    expect(state.inventory).toEqual(DEMO_INVENTORY);
    expect(state.labelReturn).toBeNull();
    expect(spoken(effects)).toEqual([
      'Η ετικέτα λέει: πλύσιμο έως 30 βαθμούς, πλύσιμο στο πλυντήριο και όχι χλωρίνη.',
      el.labelBack,
    ]);
  });

  it('an unreadable label keeps the close-up step', () => {
    const readId = run(toReading).state.pendingRequest!;
    const { state, effects } = run([
      ...toReading,
      { type: 'LABEL_READ', requestId: readId, label: { readable: false, symbols: [] } },
    ]);
    expect(state.phase).toBe('LABEL');
    expect(spoken(effects)).toEqual([el.labelUnreadable]);
  });

  it('a failed read says why and keeps the close-up step', () => {
    const readId = run(toReading).state.pendingRequest!;
    const { state, effects } = run([...toReading, { type: 'LABEL_FAILED', requestId: readId, code: 'timeout' }]);
    expect(state.phase).toBe('LABEL');
    expect(spoken(effects)).toEqual([`${el.failures.timeout} ${el.retryLabel}`]);
  });

  it('"πίσω" goes back and repeats what was said there', () => {
    const { state, effects } = run([...toLabel, HOLD, heard('πίσω')]);
    expect(state.phase).toBe('CONFIRM');
    expect(spoken(effects)).toEqual(spoken(run(toConfirm).effects));
  });

  it('without camera access yet: the access step comes first', () => {
    const { state, effects } = run([{ type: 'LONG_PRESS' }, heard('ετικέτα')], initialState('el'));
    expect(state.phase).toBe('ACCESS');
    expect(find(effects, 'requestAccess')).toBeDefined();
  });

  it('not while the app is busy', () => {
    const { state, effects } = run([...toAnalyzing, HOLD, heard('ετικέτα')]);
    expect(state.phase).toBe('ANALYZING');
    expect(spoken(effects)).toEqual([el.stillWorking]);
  });

  it('a label result after "τέλος" is ignored', () => {
    const readId = run(toReading).state.pendingRequest!;
    const ended = run([...toReading, HOLD, heard('τέλος')]).state;
    expect(transition(ended, { type: 'LABEL_READ', requestId: readId, label: { ...LABEL, symbols: [] } }).effects).toEqual([]);
  });
});

describe('access', () => {
  const unknown = initialState('el');
  const types = (effects: Effect[]) => effects.map((effect) => effect.type);

  it('before the browser asks, says what is coming, and asks only after that speech', () => {
    const { state, effects } = run([TAP], unknown);
    expect(state.phase).toBe('ACCESS');
    expect(spoken(effects)).toEqual([el.accessPrompt]);
    expect(types(effects)).toEqual(['stopSpeech', 'speak', 'requestAccess']);
    expect(isBusy(state)).toBe(false); // no working ticks over the browser's dialog
  });

  it('once allowed, goes on to the occasion', () => {
    const { state, effects } = run([TAP, { type: 'ACCESS_RESULT', granted: true }], unknown);
    expect(state.phase).toBe('ASK_OCCASION');
    expect(state.access).toBe('granted');
    expect(spoken(effects)).toEqual([el.askOccasion]);
  });

  it('refused: says how to allow it, and a tap asks the browser again', () => {
    const refused = run([TAP, { type: 'ACCESS_RESULT', granted: false }], unknown);
    expect(refused.state.phase).toBe('ACCESS');
    expect(spoken(refused.effects)).toEqual([el.accessDenied]);
    const retry = run([TAP], refused.state);
    expect(types(retry.effects)).toEqual(['stopSpeech', 'earcon', 'requestAccess']);
  });

  it('a tap while the browser is asking only stops our speech', () => {
    const asking = run([TAP], unknown).state;
    const { state, effects } = run([TAP], asking);
    expect(types(effects)).toEqual(['stopSpeech']);
    expect(state.requestingAccess).toBe(true);
  });

  it('already refused in the browser: says how to allow it without asking', () => {
    const { state, effects } = run([{ type: 'ACCESS_STATE', access: 'denied' }, TAP], unknown);
    expect(state.phase).toBe('ACCESS');
    expect(spoken(effects)).toEqual([el.accessDenied]);
    expect(types(effects)).not.toContain('requestAccess');
  });

  it('allowed in the site settings while waiting: carries on without a tap', () => {
    const { state, effects } = run(
      [{ type: 'ACCESS_STATE', access: 'denied' }, TAP, { type: 'ACCESS_STATE', access: 'granted' }],
      unknown,
    );
    expect(state.phase).toBe('ASK_OCCASION');
    expect(spoken(effects)).toEqual([el.askOccasion]);
  });

  it('already allowed: never asks, even after "τέλος" wipes the session', () => {
    const { state } = run([{ type: 'ACCESS_STATE', access: 'granted' }, TAP, TAP, heard('τέλος'), TAP], unknown);
    expect(state.phase).toBe('ASK_OCCASION');
  });

  it('ignores a late answer from the browser', () => {
    const { state, effects } = run([{ type: 'ACCESS_RESULT', granted: true }], unknown);
    expect(state.phase).toBe('IDLE');
    expect(effects).toEqual([]);
  });
});

describe('place and weather', () => {
  const WEATHER = { place: 'Θεσσαλονίκη', now_c: 19, min_c: 12, max_c: 21, evening_c: 13, rain_prob: 10 };
  const withPlace: FlowEvent[] = [...toPlace, TAP, heard('στη Θεσσαλονίκη')];

  it('the city is echoed and sent with the recommendation request', () => {
    const { state, effects } = run(withPlace);
    expect(state.phase).toBe('CAPTURE');
    expect(state.place).toBe('στη Θεσσαλονίκη');
    expect(spoken(effects)[0]).toContain('στη Θεσσαλονίκη');
    const asked = run([
      ...withPlace,
      TAP,
      FRONT, TAP, BACK,
      { type: 'ANALYZED', requestId: 1, inventory: DEMO_INVENTORY },
      TAP,
      heard('ναι'),
    ]);
    expect(find(asked.effects, 'recommend')).toMatchObject({ place: 'στη Θεσσαλονίκη' });
  });

  it('the weather is said first, then the outfit and its warnings', () => {
    const toAsked: FlowEvent[] = [
      ...withPlace,
      TAP,
      FRONT, TAP, BACK,
      { type: 'ANALYZED', requestId: 1, inventory: DEMO_INVENTORY },
      TAP,
      heard('ναι'),
    ];
    const recommendation = { ...DEMO_RECOMMENDATION, warnings: ['Πάρε ομπρέλα.'], weather: WEATHER };
    const { effects } = run([...toAsked, { type: 'RECOMMENDED', requestId: 2, recommendation }]);
    const texts = spoken(effects);
    expect(texts[0]).toBe('Καιρός, Θεσσαλονίκη: σήμερα από 12 έως 21 βαθμούς, το βράδυ 13.');
    expect(texts[2]).toBe('Πάρε ομπρέλα.');
  });

  it('a city whose weather was not found is said, and the outfit still comes', () => {
    const toAsked: FlowEvent[] = [
      ...withPlace,
      TAP,
      FRONT, TAP, BACK,
      { type: 'ANALYZED', requestId: 1, inventory: DEMO_INVENTORY },
      TAP,
      heard('ναι'),
    ];
    const { state, effects } = run([...toAsked, { type: 'RECOMMENDED', requestId: 2, recommendation: DEMO_RECOMMENDATION }]);
    expect(state.phase).toBe('LOCATE');
    expect(spoken(effects)[0]).toBe(el.weatherUnknown);
  });

  it('without a place nothing about the weather is said', () => {
    const { effects } = run(toLocate);
    expect(spoken(effects)).not.toContain(el.weatherUnknown);
  });
});

describe('hand guidance', () => {
  const locating = () => run([...toLocate, TAP]);

  it('each item found by voice also starts guiding the hand to its zone', () => {
    const { state, effects } = locating();
    expect(state.guiding).toBe(true);
    expect(find(effects, 'guide')).toMatchObject({ type: 'guide', zone: 'top-right', number: 2, lang: 'el' });
    // The next item guides to its own zone.
    expect(find(run([TAP], state).effects, 'guide')).toMatchObject({ zone: DEMO_INVENTORY.items[3].zone });
  });

  it('speaks directions, and "found" ends the guidance', () => {
    const { state } = locating();
    const left = run([{ type: 'GUIDE_HINT', hint: 'left' }], state);
    expect(spoken(left.effects)).toEqual([el.guideHints.left]);
    expect(left.state.lastSpoken).toEqual(state.lastSpoken); // "επανάλαβε" still repeats the location
    const found = run([{ type: 'GUIDE_HINT', hint: 'found' }], state);
    expect(spoken(found.effects)).toEqual(['Εκεί είναι το ρούχο δύο, το πουκάμισο. Πάτα για το επόμενο.']);
    expect(found.state.guiding).toBe(false);
  });

  it('says to move the phone when the garment is out of view, and goes on once it is back', () => {
    const { state } = locating();
    const lost = run([{ type: 'GUIDE_HINT', hint: 'lost' }], state);
    expect(spoken(lost.effects)).toEqual([el.guideHints.lost]);
    expect(lost.state.guiding).toBe(true);
    expect(spoken(run([{ type: 'GUIDE_HINT', hint: 'spotted' }], lost.state).effects)).toEqual([el.guideHints.spotted]);
  });

  it('ignores directions once guidance ended', () => {
    const { state } = locating();
    const ended = run([{ type: 'GUIDE_HINT', hint: 'found' }, { type: 'GUIDE_HINT', hint: 'left' }], state);
    expect(ended.effects).toEqual([]);
  });

  it('"τέλος" ends the guidance with the session', () => {
    // In LOCATE a tap is "next item": commands are spoken with press and hold.
    const { state } = run([{ type: 'LONG_PRESS' }, heard('τέλος')], locating().state);
    expect(state.phase).toBe('DONE');
    expect(state.guiding).toBe(false);
  });
});

describe('hand guidance with the other commands', () => {
  const HOLD: FlowEvent = { type: 'LONG_PRESS' };
  const guided = () => run([...toLocate, TAP]).state;

  it('"ετικέτα" stops the guidance first, so the close-up can have the camera', () => {
    const { state } = run([HOLD, heard('ετικέτα')], guided());
    expect(state.phase).toBe('LABEL');
    expect(state.guiding).toBe(false);
  });

  it('"σταμάτα" also ends the guidance', () => {
    const { state } = run([HOLD, heard('σταμάτα')], guided());
    expect(state.guiding).toBe(false);
    expect(state.phase).toBe('LOCATE');
  });

  it('"θέλω άνθρωπο" ends the guidance before the call', () => {
    const { state } = run([HOLD, heard('θέλω άνθρωπο')], guided());
    expect(state.phase).toBe('CALL');
    expect(state.guiding).toBe(false);
  });
});


describe('video call', () => {
  const types = (effects: Effect[]) => effects.map((effect) => effect.type);
  const ask = (state: FlowState, ...words: string[]) => run([{ type: 'LONG_PRESS' }, heard(...words)], state);

  it('"θέλω άνθρωπο" offers a call from any step, and stops what was running', () => {
    const filming = run([...toCapture, TAP]).state;
    const { state, effects } = ask(filming, 'θέλω άνθρωπο');
    expect(state.phase).toBe('CALL');
    expect(state.capturing).toBe(false); // the camera turns off
    expect(spoken(effects)).toEqual([el.callOffer]);
  });

  it('the second "όχι" to the inventory offers a call instead of filming again', () => {
    const once = run([...toConfirm, TAP, heard('όχι')]);
    expect(once.state.phase).toBe('CAPTURE');
    const again = run(
      [TAP, FRONT, TAP, BACK, { type: 'ANALYZED', requestId: 2, inventory: DEMO_INVENTORY }, TAP, heard('όχι')],
      once.state,
    );
    expect(again.state.phase).toBe('CALL');
    expect(spoken(again.effects)).toEqual([el.callOfferAfterMisses]);
  });

  it('seeing no clothes counts as a miss too: the second one offers a call', () => {
    const empty = { ...DEMO_INVENTORY, items: [] };
    const once = run([...toCapture, TAP, FRONT, TAP, BACK, { type: 'ANALYZED', requestId: 1, inventory: empty }]);
    expect(once.state.phase).toBe('CAPTURE');
    expect(spoken(once.effects)).toEqual([el.noClothes]);
    const again = run([TAP, FRONT, TAP, BACK, { type: 'ANALYZED', requestId: 2, inventory: empty }], once.state);
    expect(again.state.phase).toBe('CALL');
    expect(spoken(again.effects)).toEqual([el.callOfferAfterMisses]);
  });

  it('an analysis that fails on the network is not a miss', () => {
    const failed = run([...toCapture, TAP, FRONT, TAP, BACK, { type: 'ANALYZE_FAILED', requestId: 1, code: 'network' }]);
    expect(failed.state.misses).toBe(0);
  });

  it('a tap opens the share menu inside the tap, then a tap joins after wiping the session', () => {
    const offered = ask(run([...toCapture]).state, 'εθελοντής').state;
    const sharing = run([TAP], offered);
    expect(find(sharing.effects, 'shareCall')).toEqual({ type: 'shareCall', message: el.callMessage });
    expect(run([TAP], sharing.state).effects).toEqual([{ type: 'stopSpeech' }]); // menu open: nothing else
    const shared = run([{ type: 'CALL_SHARED' }], sharing.state);
    expect(spoken(shared.effects)).toEqual([el.callShared]);
    const joining = run([TAP], shared.state);
    expect(joining.state.phase).toBe('DONE');
    expect(joining.state.occasion).toBeNull();
    expect(spoken(joining.effects)).toEqual([el.callJoining]);
    expect(types(joining.effects).at(-1)).toBe('joinCall');
  });

  it('a closed share menu can be tried again; "όχι" goes back to filming', () => {
    const offered = ask(run([...toCapture]).state, 'εθελοντής').state;
    const failed = run([TAP, { type: 'CALL_SHARE_FAILED', reason: 'cancelled' }], offered);
    expect(spoken(failed.effects)).toEqual([el.callNotShared]);
    expect(find(run([TAP], failed.state).effects, 'shareCall')).toBeDefined();
    const back = ask(failed.state, 'όχι');
    expect(back.state.phase).toBe('CAPTURE');
    expect(spoken(back.effects)).toEqual([el.captureInstructions]);
  });
});

describe('stain pointing', () => {
  const types = (effects: Effect[]) => effects.map((effect) => effect.type);
  const ask = (state: FlowState, ...words: string[]) => run([{ type: 'LONG_PRESS' }, heard(...words)], state);
  const confirming = () => run(toConfirm).state;
  const stained = DEMO_INVENTORY.items.find((item) => item.stain.level === 'likely')!;

  it('"βρες τον λεκέ" says where the stain is and guides the hand to that garment', () => {
    const { state, effects } = ask(confirming(), 'βρες τον λεκέ');
    expect(state.phase).toBe('STAIN');
    expect(state.stain).toMatchObject({ step: 'toGarment', returnTo: 'CONFIRM', garment: { id: stained.id } });
    expect(spoken(effects)).toEqual([el.stainIntro(stained, 1)]);
    expect(find(effects, 'guide')).toMatchObject({ type: 'guide', zone: stained.zone });
  });

  it('the hand on the garment asks for the close-up, and a tap takes it', () => {
    const toGarment = ask(confirming(), 'λεκές').state;
    const ready = run([{ type: 'GUIDE_HINT', hint: 'found' }], toGarment);
    expect(ready.state.stain?.step).toBe('ready');
    expect(spoken(ready.effects)).toEqual([el.stainCloseup(stained)]);
    const framing = run([TAP], ready.state);
    expect(find(framing.effects, 'pointStain')).toEqual({ type: 'pointStain', garment: stained, lang: 'el' });
    // Found by touch instead: a tap skips the guidance to the garment.
    expect(run([TAP], toGarment).state.stain?.step).toBe('ready');
  });

  it('locating keeps ticking, then guides the fingertip and speaks the tip on touch', () => {
    const framing = run([TAP, TAP], ask(confirming(), 'λεκές').state).state;
    const locating = run([{ type: 'STAIN_LOCATING' }], framing);
    expect(spoken(locating.effects)).toEqual([el.stainSearching]);
    expect(isBusy(locating.state)).toBe(true);
    const pointing = run([{ type: 'STAIN_LOCATED', kind: 'καφές', tip: 'Κρύο νερό από την ανάποδη.' }], locating.state);
    expect(spoken(pointing.effects)).toEqual([el.stainPoint]);
    expect(spoken(run([{ type: 'STAIN_HINT', hint: 'left' }], pointing.state).effects)).toEqual([el.guideHints.left]);
    expect(spoken(run([{ type: 'STAIN_HINT', hint: 'moved' }], pointing.state).effects)).toEqual([el.stainMoved]);
    const touched = run([{ type: 'STAIN_HINT', hint: 'found' }], pointing.state);
    expect(spoken(touched.effects)).toEqual(['Εκεί είναι, μάλλον καφές. Κρύο νερό από την ανάποδη.']);
    // A tap goes back to where the user was.
    const back = run([TAP], touched.state);
    expect(back.state.phase).toBe('CONFIRM');
    expect(back.state.stain).toBeNull();
  });

  it('no stain on the close-up is said honestly, and a tap looks again', () => {
    const locating = run([TAP, TAP, { type: 'STAIN_LOCATING' }], ask(confirming(), 'λεκές').state).state;
    const ended = run([{ type: 'STAIN_ENDED', outcome: 'not_found' }], locating);
    expect(spoken(ended.effects)).toEqual([el.stainNotFound]);
    expect(types(run([TAP], ended.state).effects)).toContain('pointStain');
  });

  it('"όχι" stops and goes back; without a stained garment or a list it only says so', () => {
    const toGarment = ask(confirming(), 'λεκές').state;
    expect(ask(toGarment, 'όχι').state.phase).toBe('CONFIRM');
    const clean = { ...DEMO_INVENTORY, items: DEMO_INVENTORY.items.filter((item) => item.stain.level === 'none') };
    const noStain = run([...toAnalyzing, { type: 'ANALYZED', requestId: 1, inventory: clean }]).state;
    expect(spoken(ask(noStain, 'λεκές').effects)).toEqual([el.stainNone]);
    expect(spoken(ask(run(toCapture).state, 'λεκές').effects)).toEqual([el.needsInventory]);
  });

  it('ignores a late event from a session that was stopped', () => {
    const toGarment = ask(confirming(), 'λεκές').state;
    const back = ask(toGarment, 'όχι').state;
    expect(run([{ type: 'STAIN_LOCATED', kind: null, tip: null }], back).effects).toEqual([]);
  });
});

describe('stain pointing with the Step 1 commands', () => {
  const HOLD: FlowEvent = { type: 'LONG_PRESS' };
  const pointing = () => run([HOLD, heard('βρες τον λεκέ')], run(toConfirm).state).state;

  it('"βρες μακρύ παντελόνι" is still a search, "βρες τον λεκέ" is not', () => {
    expect(pointing().phase).toBe('STAIN');
    expect(run([HOLD, heard('βρες μακρύ παντελόνι')], run(toConfirm).state).state.phase).not.toBe('STAIN');
  });

  it('"σταμάτα" ends the pointing and its camera, back where it started', () => {
    const { state } = run([HOLD, heard('σταμάτα')], pointing());
    expect(state.stain).toBeNull();
    expect(state.phase).toBe('CONFIRM');
  });

  it('"ετικέτα" ends the pointing first, and the label returns where the pointing started', () => {
    const { state } = run([HOLD, heard('ετικέτα')], pointing());
    expect(state.phase).toBe('LABEL');
    expect(state.stain).toBeNull();
    expect(state.labelReturn?.phase).toBe('CONFIRM');
  });
});

describe('shopping ideas (Step 4) and the on-device profile', () => {
  const HOLD: FlowEvent = { type: 'LONG_PRESS' };
  const withGaps: Recommendation = { ...DEMO_RECOMMENDATION, gaps: [{ kind: 'rain' }] };
  const locating = (recommendation: Recommendation = withGaps, profile = false) =>
    run(
      [...toConfirm, TAP, heard('ναι'), { type: 'RECOMMENDED', requestId: 2, recommendation }],
      initialState('el', { seq: 0, rate: DEFAULT_RATE, access: 'granted', profile }),
    ).state;
  // After the last item the care walk runs (garments, then loads); its end is where shopping is offered.
  const pastLastItem = (state: FlowState) => {
    let step = run(Array(state.recommendation!.outfit.length + 1).fill(TAP), state);
    step = run([{ type: 'CARED', requestId: step.state.seq, plan: DEMO_CARE_PLAN }], step.state);
    while (step.state.phase === 'CARE') step = run([TAP], step.state);
    return step;
  };
  const OFFERS = {
    demo: true,
    offers: [
      { partner: 'Ψιχάλα', name: 'ομπρέλα τσέπης', color: 'μαύρη', category: null, price_eur: 14, reason: 'rain' as const },
      { partner: 'Λινό και Μαλλί', name: 'σακάκι', color: null, category: 'blazer' as const, price_eur: 119.5, reason: 'more_formal' as const },
    ],
  };

  it('with nothing missing today the session ends as before', () => {
    const { state, effects } = pastLastItem(locating(DEMO_RECOMMENDATION));
    expect(state.phase).toBe('DONE');
    expect(spoken(effects)).toEqual([el.allDone]);
  });

  it('something missing: offered after the last item, a tap asks the partners with the gaps', () => {
    const offered = pastLastItem(locating());
    expect(offered.state.phase).toBe('SHOP');
    expect(spoken(offered.effects)).toEqual([el.shopOffer]);
    const asked = run([TAP], offered.state);
    expect(find(asked.effects, 'shop')).toEqual({ type: 'shop', requestId: 4, gaps: [{ kind: 'rain' }], lang: 'el' });
    expect(isBusy(asked.state)).toBe(true);
  });

  it('the disclosure comes before the first offer, then a tap per offer, then the end', () => {
    const asked = run([TAP], pastLastItem(locating()).state);
    const first = run([{ type: 'SHOPPED', requestId: 4, suggestions: OFFERS }], asked.state);
    expect(spoken(first.effects)).toEqual([
      el.shopDisclosure(true),
      'Ομπρέλα τσέπης, μαύρη, από «Ψιχάλα», 14 ευρώ, για τη βροχή.',
    ]);
    const second = run([TAP], first.state);
    expect(spoken(second.effects)).toEqual(['Σακάκι, από «Λινό και Μαλλί», 119,50 ευρώ, για πιο επίσημες περιστάσεις.']);
    expect(run([TAP], second.state).state.phase).toBe('DONE');
  });

  it('"αγορές" works during LOCATE, never as an occasion, and "όχι" ends', () => {
    const asked = run([HOLD, heard('αγορές')], locating());
    expect(asked.state.phase).toBe('SHOP');
    expect(find(asked.effects, 'shop')).toBeDefined();
    const occasion = run([TAP, TAP, heard('ψώνια')]).state;
    expect(occasion.phase).toBe('ASK_PLACE');
    const offered = pastLastItem(locating()).state;
    expect(run([HOLD, heard('όχι')], offered).state.phase).toBe('DONE');
  });

  it('no offers, or a failure that can be retried', () => {
    const asked = run([TAP], pastLastItem(locating()).state);
    expect(spoken(run([{ type: 'SHOPPED', requestId: 4, suggestions: { demo: true, offers: [] } }], asked.state).effects)).toEqual([el.shopNone]);
    const failed = run([{ type: 'SHOP_FAILED', requestId: 4, code: 'network' }], asked.state);
    expect(failed.state.shop?.step).toBe('offer');
    expect(find(run([TAP], failed.state).effects, 'shop')).toBeDefined();
  });

  it('"θυμήσου με" turns the profile on, which then notes clothes and gaps; "ξέχασέ με" deletes it', () => {
    const on = run([HOLD, heard('θυμήσου με')], run(toConfirm).state);
    expect(on.state.profile).toBe(true);
    expect(find(on.effects, 'profile')).toEqual({ type: 'profile', on: true });
    expect(spoken(on.effects)).toEqual([el.profileOn]);
    const confirmed = run([TAP, heard('ναι')], on.state);
    expect(find(confirmed.effects, 'rememberClothes')).toEqual({ type: 'rememberClothes', inventory: DEMO_INVENTORY });
    const recommended = run([{ type: 'RECOMMENDED', requestId: 2, recommendation: withGaps }], confirmed.state);
    expect(find(recommended.effects, 'rememberGaps')).toEqual({ type: 'rememberGaps', gaps: [{ kind: 'rain' }] });
    const off = run([HOLD, heard('ξέχασέ με')], recommended.state);
    expect(off.state.profile).toBe(false);
    expect(find(off.effects, 'profile')).toEqual({ type: 'profile', on: false });
  });

  it('without the profile nothing is noted, and the flag survives the end of a session', () => {
    const confirmed = run([TAP, heard('ναι')], run(toConfirm).state);
    expect(find(confirmed.effects, 'rememberClothes')).toBeUndefined();
    const kept = run([HOLD, heard('τέλος')], locating(withGaps, true)).state;
    expect(kept.profile).toBe(true);
  });

  it('with the profile on, the partners are offered even on a day with no gaps (recurring ones)', () => {
    expect(pastLastItem(locating(DEMO_RECOMMENDATION, true)).state.phase).toBe('SHOP');
  });
});

describe('care', () => {
  const toCareLoading = [...toLocate, TAP, TAP, TAP, TAP];
  const cared = () => {
    const loading = run(toCareLoading).state;
    return run([{ type: 'CARED', requestId: loading.pendingRequest!, plan: DEMO_CARE_PLAN }], loading);
  };
  const ask = (state: FlowState, ...words: string[]) => run([{ type: 'LONG_PRESS' }, heard(...words)], state);

  it('first says the label has the last word, then the first garment, stain and all, and guides the hand', () => {
    const { state, effects } = cared();
    const [g1] = DEMO_INVENTORY.items; // the stained shirt
    const care = DEMO_CARE_PLAN.garments[0];
    expect(spoken(effects)).toEqual([el.careLabelNote, el.careItem(g1, care, 1), el.careStain(care), el.careFindStain(g1)]);
    expect(find(effects, 'guide')).toMatchObject({ type: 'guide', zone: g1.zone });
    expect(state.care).toMatchObject({ step: 'item', index: 0 });
  });

  it('a tap moves to the next garment, and after the last one come the loads, then goodbye', () => {
    let { state } = cared();
    for (let i = 1; i < DEMO_CARE_PLAN.garments.length; i++) {
      const next = run([TAP], state);
      expect(spoken(next.effects)[0]).toBe(el.careItem(DEMO_INVENTORY.items[i], DEMO_CARE_PLAN.garments[i], i + 1));
      state = next.state;
    }
    const loads = run([TAP], state);
    expect(spoken(loads.effects)).toEqual(el.careLoads(DEMO_CARE_PLAN, DEMO_INVENTORY.items));
    const done = run([TAP], loads.state);
    expect(done.state.phase).toBe('DONE');
    expect(spoken(done.effects)).toEqual([el.allDone]);
    expect(done.state.inventory).toBeNull();
    expect(done.state.care).toBeNull();
  });

  it('"βρες τον λεκέ" in CARE finds the stain of the garment being talked about, then comes back', () => {
    const { state } = cared(); // on g1, the stained shirt
    const stain = ask(state, 'βρες τον λεκέ');
    expect(stain.state.stain).toMatchObject({ garment: { id: 'g1' }, returnTo: 'CARE' });
    const back = ask(stain.state, 'όχι');
    expect(back.state.phase).toBe('CARE');
    expect(back.state.care).toMatchObject({ step: 'item', index: 0 });
  });

  it('"πλύσιμο" starts it from any step with an inventory', () => {
    const { state, effects } = ask(run(toConfirm).state, 'πλύσιμο');
    expect(state.phase).toBe('CARE');
    expect(spoken(effects)).toEqual([el.careIntro]);
  });

  const noStain = (state: FlowState): FlowState => ({
    ...state,
    inventory: { ...state.inventory!, items: state.inventory!.items.filter((item) => item.stain.level === 'none') },
  });

  it('with no stain seen, the outfit is followed by the end of the day, not by washing', () => {
    const { state, effects } = run([TAP, TAP, TAP, TAP], noStain(run(toLocate).state));
    expect(find(effects, 'care')).toBeUndefined();
    expect(state.phase).toBe('DONE');
    expect(spoken(effects)).toEqual([el.allDone]);
  });

  it('"πλύσιμο" with no stain seen says so, and asks for no plan', () => {
    const { state, effects } = ask(noStain(run(toConfirm).state), 'πλύσιμο');
    expect(state.phase).toBe('CONFIRM');
    expect(spoken(effects)).toEqual([el.careNoStain]);
    expect(find(effects, 'care')).toBeUndefined();
  });

  it('a failed plan says so, and a tap asks again', () => {
    const loading = run(toCareLoading).state;
    const failed = run([{ type: 'CARE_FAILED', requestId: loading.pendingRequest!, code: 'timeout' }], loading);
    expect(spoken(failed.effects)).toEqual([`${el.failures.timeout} ${el.careRetry}`]);
    expect(find(run([TAP], failed.state).effects, 'care')).toBeDefined();
  });
});

describe('garment numbers and the session memory', () => {
  const ask = (state: FlowState, ...words: string[]) => run([{ type: 'LONG_PRESS' }, heard(...words)], state);
  const items = DEMO_INVENTORY.items;
  const caring = () => {
    const loading = run([...toLocate, TAP, TAP, TAP, TAP]).state;
    return run([{ type: 'CARED', requestId: loading.pendingRequest!, plan: DEMO_CARE_PLAN }], loading).state;
  };

  it('"λίστα" reads the garments one by one with their numbers', () => {
    const { effects } = ask(run(toConfirm).state, 'λίστα');
    expect(spoken(effects)).toEqual(items.map((item, i) => el.inventoryItem(item, i + 1)));
  });

  it('a number in CONFIRM says that garment and guides the hand to it', () => {
    const { state, effects } = ask(run(toConfirm).state, 'το τρίτο');
    expect(spoken(effects)).toEqual([el.locateItem(items[2], 3)]);
    expect(find(effects, 'guide')).toMatchObject({ type: 'guide', zone: items[2].zone });
    expect(state.current).toBe(items[2].id);
    expect(state.phase).toBe('CONFIRM');
    // Found: no "tap for the next one" here, a tap would not move on.
    expect(spoken(run([{ type: 'GUIDE_HINT', hint: 'found' }], state).effects)).toEqual([el.guideHere]);
  });

  it('a number that is not there says how many there are', () => {
    const { effects } = ask(run(toConfirm).state, 'το έβδομο');
    expect(spoken(effects)).toEqual([el.noSuchGarment(items.length)]);
  });

  it('in CARE a number moves the walk to that garment, and a tap carries on from there', () => {
    const at4 = ask(caring(), 'γύρνα στο τέταρτο');
    expect(at4.state.care).toMatchObject({ step: 'item', index: 3 });
    expect(spoken(at4.effects)[0]).toBe(el.careItem(items[3], DEMO_CARE_PLAN.garments[3], 4));
    expect(spoken(run([TAP], at4.state).effects)[0]).toBe(el.careItem(items[4], DEMO_CARE_PLAN.garments[4], 5));
  });

  it('in LOCATE a garment outside the outfit is shown, and said to be outside it', () => {
    const locating = run([...toLocate, TAP]).state; // outfit g2, g4, g5
    const { effects } = ask(locating, 'το πρώτο');
    expect(spoken(effects)).toEqual([el.locateItem(items[0], 1), el.notInOutfit]);
  });

  it('"πού ήμασταν" and the end of a detour go back to the garment the user was on', () => {
    const onThird = ask(run(toConfirm).state, 'το τρίτο').state;
    expect(spoken(ask(onThird, 'πού ήμασταν').effects)).toEqual([el.locateItem(items[2], 3)]);
    // From CARE on the first garment to the stain and back: the first garment again.
    const stain = ask(caring(), 'βρες τον λεκέ').state;
    const back = ask(stain, 'όχι');
    expect(back.state.phase).toBe('CARE');
    expect(spoken(back.effects)[0]).toBe(el.careItem(items[0], DEMO_CARE_PLAN.garments[0], 1));
  });

  it('before any garment, "πού ήμασταν" says so', () => {
    expect(spoken(ask(run(toConfirm).state, 'πού ήμασταν').effects)).toEqual([el.nowhereYet]);
  });

  it('the memory is wiped with the session', () => {
    const onThird = ask(run(toConfirm).state, 'το τρίτο').state;
    expect(ask(onThird, 'τέλος').state.current).toBeNull();
  });
});

describe('both sides', () => {
  const ask = (state: FlowState, ...words: string[]) => run([{ type: 'LONG_PRESS' }, heard(...words)], state);
  const flipping = () => run([...toCapture, TAP, FRONT]);

  it('after the front, asks to turn every garment over for the back', () => {
    const { state, effects } = flipping();
    expect(state.phase).toBe('FLIP');
    expect(spoken(effects)).toEqual([el.flipInstructions]);
    expect(find(run([TAP], state).effects, 'capture')).toBeDefined();
  });

  it('a failed back capture keeps the front and asks again', () => {
    const failed = run([TAP, { type: 'CAPTURE_FAILED', reason: 'too_dark' }], flipping().state);
    expect(failed.state.phase).toBe('FLIP');
    expect(failed.state.frontFrames).toEqual(['front1', 'front2']);
    expect(spoken(failed.effects)).toEqual([el.tooDark]);
  });

  it('"προσπέρασε" analyses the front alone, and says so honestly with the inventory', () => {
    const skipped = ask(flipping().state, 'προσπέρασε');
    expect(find(skipped.effects, 'analyze')).toMatchObject({ frontB64: ['front1', 'front2'], backB64: [] });
    const { effects } = run([{ type: 'ANALYZED', requestId: 1, inventory: DEMO_INVENTORY }], skipped.state);
    expect(spoken(effects)).toContain(el.frontOnlyNote);
  });

  it('with both sides, no "front only" note', () => {
    expect(spoken(run(toConfirm).effects)).not.toContain(el.frontOnlyNote);
  });

  it('a new session never keeps the front of the last one', () => {
    expect(ask(flipping().state, 'τέλος').state.frontFrames).toBeNull();
  });
});

describe('no outfit', () => {
  it('says why before the usual line, for example that all the clothes are for home', () => {
    const rationale = 'Αυτά που βλέπω είναι ρούχα για το σπίτι, όχι για έξω.';
    const recommendation = { ...DEMO_RECOMMENDATION, outfit: [], rationale, warnings: [] };
    const toAsked: FlowEvent[] = [...toConfirm, TAP, heard('ναι')];
    const { state, effects } = run([...toAsked, { type: 'RECOMMENDED', requestId: 2, recommendation }]);
    expect(state.phase).toBe('DONE');
    expect(spoken(effects)).toEqual([`${rationale} ${el.noOutfit}`]);
  });
});

describe('scan memory', () => {
  const jeans = { number: 1, category: 'jeans', color: 'σκούρο μπλε' } as const;
  const shirt = { number: 2, category: 'shirt', color: 'γαλάζιο' } as const;
  const named = (...garments: (typeof jeans | typeof shirt)[]): FlowEvent => ({
    type: 'CAPTURE_HINT',
    hint: { kind: 'garments', garments: [...garments] },
  });

  it('names each garment as it comes into view and remembers it for the session', () => {
    const filming = run([...toCapture, TAP]);
    expect(find(filming.effects, 'capture')).toMatchObject({ seen: [], lang: 'el' });
    const { state, effects } = run([named(jeans), named(shirt)], filming.state);
    expect(spoken(effects)).toEqual(['Ρούχο δύο, πουκάμισο γαλάζιο.']);
    expect(state.seen).toEqual([jeans, shirt]);
    expect(state.lastSpoken).toEqual(filming.state.lastSpoken); // "επανάλαβε" still repeats the instructions
  });

  it('the back and the analysis get the memory, and the scan frames of the front', () => {
    const front: FlowEvent = { type: 'CAPTURED', framesB64: ['front1'], scanB64: ['scan1'] };
    const flipping = run([...toCapture, TAP, named(jeans, shirt), front]);
    expect(find(run([TAP], flipping.state).effects, 'capture')).toMatchObject({ seen: [jeans, shirt] });
    const { state, effects } = run([TAP, BACK], flipping.state);
    expect(find(effects, 'analyze')).toMatchObject({ scanB64: ['scan1'], seen: [jeans, shirt] });
    expect(JSON.stringify(state)).not.toContain('scan1');
  });

  it('after the analysis the list is the memory, and a new session forgets it', () => {
    const confirming = run(toConfirm).state;
    expect(confirming.seen.map((g) => g.number)).toEqual([1, 2, 3, 4, 5]);
    expect(confirming.seen[3]).toEqual({ number: 4, category: 'jeans', color: 'σκούρο μπλε' });
    expect(run([{ type: 'LONG_PRESS' }, heard('τέλος')], confirming).state.seen).toEqual([]);
  });

  it('a garment of kind "other" keeps its name in the memory, and the list is not said "from the top left"', () => {
    const watch = { ...DEMO_INVENTORY.items[0], category: 'other', name: 'ρολόι', color: 'χρυσό' } as const;
    const inventory: Inventory = { ...DEMO_INVENTORY, items: [watch] };
    const { state, effects } = run([...toAnalyzing, { type: 'ANALYZED', requestId: 1, inventory }]);
    expect(state.seen).toEqual([{ number: 1, category: 'other', name: 'ρολόι', color: 'χρυσό' }]);
    expect(spoken(effects).slice(0, 2)).toEqual(['Σου τα λέω ένα ένα.', 'Ρούχο ένα: ρολόι χρυσό, πάνω αριστερά.']);
  });
});

describe('noisy room', () => {
  it('"ναι" followed by other voices still confirms the list', () => {
    const { state } = run([...toConfirm, TAP, heard('ναι και μετά πάμε για φαγητό όλοι μαζί')]);
    expect(state.phase).toBe('RECOMMEND');
  });

  it('an occasion that starts like a command is still the occasion', () => {
    const { state } = run([TAP, TAP, heard('γρήγορα γιατί έχω δουλειά σε λίγο')]);
    expect(state.occasion).toBe('γρήγορα γιατί έχω δουλειά σε λίγο');
  });
});
