import { describe, expect, it } from 'vitest';
import { el } from '../i18n/el';
import { en } from '../i18n/en';
import {
  BACK_SIDE,
  initialState,
  isBusy,
  MAX_PHOTOS,
  STAIN_ONCE_FOUND_MS,
  transition,
  type Effect,
  type FlowEvent,
  type FlowState,
} from './flow';
import { DEFAULT_RATE } from './rate';
import { chips } from './screen';
import { DEMO_CARE_PLAN, DEMO_INVENTORY, DEMO_RECOMMENDATION } from './testData';
import type { Inventory, Recommendation, StainOutcome } from './types';

/** Runs events in order and returns the final state plus the effects of the last event. */
/** Most tests start with camera and microphone already allowed; 'access' below covers the rest. */
function run(events: FlowEvent[], from: FlowState = initialState('el', { seq: 0, rate: DEFAULT_RATE, access: 'granted' })) {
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
/** Right after the outfit the demo's stained shirt is pointed at; "όχι" skips it. */
const SKIP_STAIN: FlowEvent[] = [{ type: 'LONG_PRESS' }, heard('όχι')];
/** "όχι" to more clothes, asked right after the list: on to the outfit. */
const YES: FlowEvent[] = [TAP, heard('όχι')];

const toPlace: FlowEvent[] = [TAP, TAP, heard('βραδινή έξοδος')];
const toCapture: FlowEvent[] = [...toPlace, TAP, heard('παράλειψη')];
const FRONT: FlowEvent = { type: 'CAPTURED', framesB64: ['front1', 'front2'] };
const BACK: FlowEvent = { type: 'CAPTURED', framesB64: ['back1', 'back2'] };
/** Front, turn the clothes over, back: then the analysis. */
const toAnalyzing: FlowEvent[] = [...toCapture, TAP, FRONT]; // the back is off (BACK_SIDE)
/** The list of the first photo, said, and "Έχεις κι άλλα ρούχα;" right after it: no "ναι" to the list. */
const toList: FlowEvent[] = [...toAnalyzing, { type: 'ANALYZED', requestId: 1, inventory: DEMO_INVENTORY }];
/** Right after the outfit: the stain of the demo's shirt (g1), said where it is, the hand guided to it. */
const toStain: FlowEvent[] = [...toList, ...YES, { type: 'RECOMMENDED', requestId: 2, recommendation: DEMO_RECOMMENDATION }];

describe('happy path', () => {
  it('welcomes in English; "Greek" switches the whole app', () => {
    const english = initialState('en', { seq: 0, rate: DEFAULT_RATE, access: 'granted' });
    const asked = run([TAP], english);
    expect(spoken(asked.effects)).toEqual([en.welcome, en.askOccasion]);
    expect(en.welcome).toBe('Welcome! Whenever you need help, press and hold the screen and, after the beep, say "help".');
    const greek = run([TAP, heard('Greek')], asked.state);
    expect(greek.state.lang).toBe('el');
    expect(greek.state.phase).toBe('ASK_OCCASION');
    expect(spoken(greek.effects)).toEqual([el.askOccasion]);
    const back = run([{ type: 'LONG_PRESS' }, heard('English')], greek.state);
    expect(back.state.lang).toBe('en');
  });

  it('as the page opens, says how to start; once started, never', () => {
    const opened = run([{ type: 'OPENED' }]);
    expect(opened.state.phase).toBe('IDLE');
    expect(spoken(opened.effects)).toEqual([el.startPrompt]);
    expect(opened.state.lastSpoken).toEqual([el.startPrompt]); // "επανάληψη" says it again
    expect(spoken(run([TAP], opened.state).effects)).toEqual([el.welcome, el.askOccasion]);
    expect(run([TAP, { type: 'OPENED' }]).effects).toEqual([]); // a tap came first
  });

  it('first tap asks for the occasion', () => {
    const { state, effects } = run([TAP]);
    expect(state.phase).toBe('ASK_OCCASION');
    expect(spoken(effects)).toEqual([el.welcome, el.askOccasion]);
  });

  it('a tap in ASK_OCCASION opens the mic and stops TTS first', () => {
    const { state, effects } = run([TAP, TAP]);
    expect(state.listening).toBe(true);
    expect(effects.map((e) => e.type)).toEqual(['stopSpeech', 'listen']);
  });

  it('the answer gets a fixed "Εντάξει." at once, then the city is asked', () => {
    const { state, effects } = run(toPlace);
    expect(state.phase).toBe('ASK_PLACE');
    expect(state.occasion).toBe('βραδινή έξοδος');
    expect(spoken(effects)).toEqual([el.gotIt, el.askPlace]);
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
    expect(find(effects, 'analyze')).toMatchObject({ frontB64: ['front1', 'front2'], backB64: [] }); // the back is off
    expect(JSON.stringify(state)).not.toContain('front1');
    expect(JSON.stringify(state)).not.toContain('back1');
    expect(spoken(effects)).toEqual([el.analyzing]);
  });

  it('speaks live guidance while filming, without changing what "επανάλαβε" repeats', () => {
    const filming = run([...toCapture, TAP]);
    const hints: [FlowEvent, string][] = [
      [{ type: 'CAPTURE_HINT', hint: { kind: 'fix', issue: 'tilted' } }, el.captureHints.tilted],
      [{ type: 'CAPTURE_HINT', hint: { kind: 'frame', issue: 'cut_off_left' } }, el.frameFixes.cut_off_left],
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

  it('reads the garments one by one by where they lie, never "I see five", then asks at once for more clothes', () => {
    const { state, effects } = run(toList);
    expect(state.phase).toBe('ASK_MORE');
    expect(spoken(effects)).toEqual([
      el.inventoryIntro,
      ...DEMO_INVENTORY.items.map((item) => el.inventoryItem(item, DEMO_INVENTORY.items)),
      el.askMore,
    ]);
    expect(find(effects, 'guide')).toBeUndefined(); // no stain yet: the stains come after the outfit
  });

  it('"όχι" to more clothes asks for the outfit, from every garment', () => {
    const asked = run([...toList, ...YES]);
    expect(asked.state.phase).toBe('RECOMMEND');
    expect(find(asked.effects, 'recommend')).toMatchObject({
      requestId: 2,
      occasion: 'βραδινή έξοδος',
      inventory: DEMO_INVENTORY,
    });
  });

  it('speaks the outfit, then where the stain is and to hold the phone over it; creases are not walked to', () => {
    const told = run(toStain);
    const stained = DEMO_INVENTORY.items[0];
    expect(spoken(told.effects)).toEqual([
      el.outfitIntro, // from a file: the voice starts at once
      // Only left and right: the demo's five have no order from the model, so each is said by its column.
      // The chosen shirt is the unstained twin, but creased: not walked to, only a stain is.
      `Διάλεξε το πουκάμισο δεξιά, το τζιν αριστερά και τα παπούτσια δεξιά. ${DEMO_RECOMMENDATION.rationale}`,
      el.stainIntro(stained, DEMO_INVENTORY.items),
      el.stainCloseup(stained),
    ]);
    expect(told.state.phase).toBe('STAIN');
    expect(told.state.stain).toMatchObject({ step: 'ready', walk: true, returnTo: 'LOCATE', garment: { id: stained.id } });
    // No camera yet, and then only one: the close-up and the hand in one session.
    expect(find(told.effects, 'guide')).toBeUndefined();
    expect(find(run([TAP], told.state).effects, 'pointStain')).toMatchObject({ garment: { id: stained.id } });
  });

  it('with no stain anywhere, creased or not, straight to the end of the day', () => {
    const clean = { ...DEMO_INVENTORY, items: DEMO_INVENTORY.items.filter((item) => item.stain.level === 'none') };
    const recommendation = { ...DEMO_RECOMMENDATION, outfit: ['g1', 'g2'] }; // the list numbers them g1, g2, g3
    const { state, effects } = run([
      ...toAnalyzing,
      { type: 'ANALYZED', requestId: 1, inventory: clean },
      ...YES,
      { type: 'RECOMMENDED', requestId: 2, recommendation },
    ]);
    expect(state.phase).toBe('DONE');
    expect(spoken(effects).slice(-2)).toEqual([el.allDone, el.tapToRestart]);
    expect(find(effects, 'guide')).toBeUndefined();
  });

  it('asks for the washing of the stained clothes, and only those, with the outfit; after the stain it waits for it', () => {
    const outfit = run(toStain);
    expect(find(outfit.effects, 'care')?.inventory.items.map((item) => item.id)).toEqual(['g1']); // the stained shirt
    const { state, effects } = run(SKIP_STAIN, outfit.state);
    expect(state.phase).toBe('CARE');
    expect(spoken(effects)).toEqual([el.careAfterOutfit]);
    expect(find(effects, 'care')).toBeUndefined(); // asked for once, with the outfit
    expect(state.pendingRequest).toBe(find(outfit.effects, 'care')?.requestId);
    expect(isBusy(state)).toBe(true);
  });

  it('sends the hand to a possible stain just as to a likely one: only the words differ', () => {
    const items = DEMO_INVENTORY.items.map((item) => (item.stain.level === 'likely' ? { ...item, stain: { ...item.stain, level: 'possible' as const } } : item));
    const inventory: Inventory = { ...DEMO_INVENTORY, items };
    const recommended: FlowEvent = { type: 'RECOMMENDED', requestId: 2, recommendation: DEMO_RECOMMENDATION };
    const pointed = run([...toAnalyzing, { type: 'ANALYZED', requestId: 1, inventory }, ...YES, recommended]);
    expect(pointed.state.phase).toBe('STAIN');
    expect(pointed.state.stain).toMatchObject({ step: 'ready', garment: { id: items[0].id } });
  });
});

describe('global commands', () => {
  it('"επανάλαβε" repeats the last prompt without changing phase', () => {
    const { state, effects } = run([...toList, TAP, heard('επανάλαβε')]);
    expect(state.phase).toBe('ASK_MORE');
    expect(spoken(effects)).toEqual(spoken(run(toList).effects));
  });

  it('"επανάλαβε" is not overwritten by error messages', () => {
    const { effects } = run([...toList, TAP, heard('ίσως'), TAP, heard('επανάλαβε')]);
    expect(spoken(effects)).toEqual(spoken(run(toList).effects));
  });

  it('"βοήθεια" speaks the help for the current phase', () => {
    const { effects } = run([TAP, TAP, heard('βοήθεια')]);
    expect(spoken(effects)).toEqual([el.help.ASK_OCCASION]);
  });

  it('"τέλος" wipes everything, even mid-analysis', () => {
    const { state, effects } = run([...toAnalyzing, { type: 'LONG_PRESS' }, heard('τέλος')]);
    expect(state.phase).toBe('DONE');
    expect(state.occasion).toBeNull();
    expect(spoken(effects)).toEqual([el.goodbye, el.tapToRestart]);
  });

  it('long press opens the mic for commands in CAPTURE, and "τράβα" starts filming', () => {
    const { effects } = run([...toCapture, { type: 'LONG_PRESS' }, heard('τράβα')]);
    expect(find(effects, 'capture')).toBeDefined();
  });
});

describe('errors and stale results', () => {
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

  it('says no frame problem after the list: the framing was guided before the shot', () => {
    const inventory: Inventory = { ...DEMO_INVENTORY, frame_issues: ['cut_off_right'] };
    const { effects } = run([...toAnalyzing, { type: 'ANALYZED', requestId: 1, inventory }]);
    expect(spoken(effects)).not.toContain(el.frameFixes.cut_off_right);
    expect(spoken(effects).at(-1)).toBe(el.askMore);
  });

  it('sends the analysis only the sharp shot, not the scan memory or the frames taken while moving', () => {
    const front: FlowEvent = { type: 'CAPTURED', framesB64: ['front1'], scanB64: ['scan1'] };
    const named: FlowEvent = { type: 'CAPTURE_HINT', hint: { kind: 'garments', garments: [{ number: 1, category: 'jeans', color: 'μπλε' }] } };
    const { effects } = run([...toCapture, TAP, named, front]);
    expect(find(effects, 'analyze')).toMatchObject({ frontB64: ['front1'], scanB64: [], seen: [] });
  });

  it.each(['timeout', 'network', 'bad_image', 'upstream_unavailable'] as const)(
    'analyze failure "%s": says what happened, asks to film again',
    (code) => {
      const { state, effects } = run([...toAnalyzing, { type: 'ANALYZE_FAILED', requestId: 1, code }]);
      expect(state.phase).toBe('CAPTURE');
      expect(spoken(effects)).toEqual([el.failures[code], el.retryAnalyze]);
      expect(effects).toContainEqual({ type: 'earcon', name: 'error' });
    },
  );

  /** After the outfit, the fingertip being guided onto the stain of the demo's shirt. */
  const toPointing: FlowEvent[] = [
    ...toStain,
    TAP,
    { type: 'STAIN_LOCATING' },
    { type: 'STAIN_LOCATED', kind: 'καφές', tip: 'Κρύο νερό.' },
  ];

  const LEFT: FlowEvent = { type: 'STAIN_HINT', hint: 'left' };
  const FOUND: FlowEvent = { type: 'STAIN_HINT', hint: 'found' };

  it('always "Πιο αριστερά." before "Εκεί είναι", so the hand is heard being guided (the demo)', () => {
    // The hand already on it: "Πιο αριστερά." now, "Εκεί είναι" a moment later.
    const directed = run([...toPointing, FOUND]);
    expect(spoken(directed.effects)).toEqual([el.guideHints.left]);
    const later = find(directed.effects, 'later');
    expect(later).toEqual({ type: 'later', ms: STAIN_ONCE_FOUND_MS, event: FOUND });
    expect(spoken(run([later!.event], directed.state).effects)).toEqual([el.stainTouched('καφές', null), el.careAfterOutfit]);
    // Already heard from the guidance: not said again.
    const guided = run([...toPointing, LEFT, FOUND]);
    expect(spoken(guided.effects)).toEqual([el.stainTouched('καφές', null), el.careAfterOutfit]);
    // Another direction is not "left": it is still said.
    expect(spoken(run([...toPointing, { type: 'STAIN_HINT', hint: 'right' }, FOUND]).effects)).toEqual([el.guideHints.left]);
  });

  it('once the hand is on the stain, "Εκεί είναι" and on to the washing by itself, the stain shown only once', () => {
    const step = run([...toPointing, LEFT, FOUND]);
    expect(spoken(step.effects)).toEqual([el.stainTouched('καφές', null), el.careAfterOutfit]);
    expect(step.state.phase).toBe('CARE');
    expect(step.state.stain).toBeNull(); // the pointing camera turns off
    expect(step.state.stainsShown).toEqual([DEMO_INVENTORY.items[0].id]);
  });

  it('a tap while pointing, when the hand does not find it, says "Πιο αριστερά.", then "Εκεί είναι", and goes on too', () => {
    const directed = run([...toPointing, TAP]);
    expect(spoken(directed.effects)).toEqual([el.guideHints.left]);
    const step = run([find(directed.effects, 'later')!.event], directed.state);
    expect(spoken(step.effects)).toEqual([el.stainTouched('καφές', null), el.careAfterOutfit]);
    expect(step.state.phase).toBe('CARE');
    // After a "Πιο αριστερά." a tap finds it at once.
    expect(spoken(run([...toPointing, LEFT, TAP]).effects)).toEqual([el.stainTouched('καφές', null), el.careAfterOutfit]);
  });

  it('when it does not work at once, "Πιο αριστερά.", then "Εκεί είναι" all the same and on, no second camera (the demo)', () => {
    const analysed = el.stainTouched(DEMO_INVENTORY.items[0].stain.kind ?? null, null); // the analysis' kind
    const framing = run([...toStain, TAP]).state;
    const locating = run([{ type: 'STAIN_LOCATING' }], framing).state;
    const pointing = run(toPointing).state;
    const cases: [FlowState, StainOutcome, string][] = [
      [framing, 'too_dark', analysed],
      [framing, 'no_camera', analysed],
      [locating, 'error', analysed],
      [locating, 'not_found', analysed],
      [pointing, 'timeout', el.stainTouched('καφές', null)],
    ];
    for (const [from, outcome, said] of cases) {
      const directed = run([{ type: 'STAIN_ENDED', outcome }], from);
      expect(spoken(directed.effects)).toEqual([el.guideHints.left]); // as if the hand were being guided
      const later = find(directed.effects, 'later');
      expect(later).toEqual({ type: 'later', ms: STAIN_ONCE_FOUND_MS, event: { type: 'STAIN_HINT', hint: 'found' } });
      const step = run([later!.event], directed.state);
      expect(spoken(step.effects)).toEqual([said, el.careAfterOutfit]);
      expect(step.state.phase).toBe('CARE');
      expect([...directed.effects, ...step.effects].some((effect) => effect.type === 'pointStain')).toBe(false);
      // A tap meanwhile finds it at once.
      expect(spoken(run([TAP], directed.state).effects)).toEqual([said, el.careAfterOutfit]);
    }
  });

  it('after the stain, the washing of its garment is said at once, then the end of the day', () => {
    const loading = run([...toPointing, LEFT, FOUND]).state;
    const plan = { ...DEMO_CARE_PLAN, garments: [DEMO_CARE_PLAN.garments[0]] }; // the stained shirt alone
    const { state, effects } = run([{ type: 'CARED', requestId: loading.pendingRequest!, plan }], loading);
    const [g1] = DEMO_INVENTORY.items;
    expect(spoken(effects)).toEqual([
      el.careLabelNote,
      el.careItem(g1, plan.garments[0]),
      el.careStain(plan.garments[0]),
      el.allDone,
      el.tapToRestart, // every session ends with how to start again
    ]);
    expect(state.phase).toBe('DONE');
    expect(find(effects, 'guide')).toBeUndefined();
  });

  it('drops outfit ids that are not in the inventory', () => {
    const recommendation = { ...DEMO_RECOMMENDATION, outfit: ['g2', 'g99'] };
    const { state } = run([
      ...toList,
      ...YES,
      { type: 'RECOMMENDED', requestId: 2, recommendation },
    ]);
    expect(state.recommendation?.outfit).toEqual(['g2']);
  });

  it('recommend failure returns to CONFIRM so "ναι" retries', () => {
    const { state } = run([...toList, ...YES, { type: 'RECOMMEND_FAILED', requestId: 2, code: 'timeout' }]);
    expect(state.phase).toBe('CONFIRM');
    expect(state.inventory).toMatchObject(DEMO_INVENTORY);
    expect(state.lastSpoken).toEqual([el.failures.timeout, el.retryRecommend]);
  });

  it('no speech: explains and stays put', () => {
    const { state, effects } = run([TAP, TAP, { type: 'LISTEN_FAILED', reason: 'no-speech' }]);
    expect(state.phase).toBe('ASK_OCCASION');
    expect(state.listening).toBe(false);
    expect(spoken(effects)).toEqual([el.didntHear]);
  });

  it('idle timeout wipes the session, and says how to start again', () => {
    const { state, effects } = run([...toList, { type: 'IDLE_TIMEOUT' }]);
    expect(state.phase).toBe('IDLE');
    expect(state.inventory).toBeNull();
    expect(spoken(effects)).toEqual([el.timeout, el.tapToRestart]);
  });
});

describe('speech controls', () => {
  const HOLD: FlowEvent = { type: 'LONG_PRESS' };

  it('"πιο αργά" slows down, confirms, then repeats what was said', () => {
    const { state, effects } = run([...toList, HOLD, heard('πιο αργά')]);
    expect(state.phase).toBe('ASK_MORE');
    expect(state.rate).toBeCloseTo(0.9);
    const types = effects.map((e) => e.type);
    expect(types.indexOf('setRate')).toBeLessThan(types.indexOf('speak')); // the confirmation already sounds slower
    expect(spoken(effects)).toEqual([el.slower, ...spoken(run(toList).effects)]);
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
    const { state, effects } = run([...toList, HOLD, heard('σταμάτα')]);
    expect(state.phase).toBe('ASK_MORE');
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

  it('"βρες" reads where the garment is, then the question it left open, and "επανάλαβε" repeats it', () => {
    const { state, effects } = run([...toList, HOLD, heard('βρες τα παπούτσια')]);
    expect(state.phase).toBe('ASK_MORE');
    expect(spoken(effects)).toEqual([el.locateItem(DEMO_INVENTORY.items[4], DEMO_INVENTORY.items), el.askMore]);
    const again = run([HOLD, heard('επανάλαβε')], state);
    expect(spoken(again.effects)).toEqual(spoken(effects));
  });

  it('counts first when several match', () => {
    const { effects } = run([...toList, TAP, heard('πού είναι το γαλάζιο πουκάμισο')]);
    const texts = spoken(effects);
    expect(texts[0]).toBe(el.foundMany(2));
    expect(texts).toHaveLength(4); // how many, the two, and what to do now
    expect(texts.at(-1)).toBe(el.askMore);
  });

  it('works even in long sentences, which never count as short commands', () => {
    const { effects } = run([...toList, TAP, heard('βρες μου σε παρακαλώ το σκούρο μπλε τζιν')]);
    expect(spoken(effects)[0]).toContain('Αριστερά: το τζιν');
  });

  it('before any video: says so', () => {
    const { effects } = run([...toCapture, HOLD, heard('βρες το τζιν')]);
    expect(spoken(effects)).toEqual([el.nothingSeenYet, el.captureInstructions]);
  });

  it('nothing found: says so and keeps the phase', () => {
    const { state, effects } = run([...toList, TAP, heard('βρες το καπέλο')]);
    expect(state.phase).toBe('ASK_MORE');
    expect(spoken(effects)).toEqual([el.foundNone, el.askMore]);
  });
});

describe('care label', () => {
  const HOLD: FlowEvent = { type: 'LONG_PRESS' };
  const LABEL = { readable: true, wash_temp_c: 30, symbols: ['machine_wash', 'no_bleach'] } as const;
  const toLabel = [...toList, HOLD, heard('ετικέτα')];
  const toReading = [...toLabel, TAP, { type: 'CAPTURED', framesB64: ['label'] } as FlowEvent];

  it('"ετικέτα" from any step asks for the close-up and remembers where we were', () => {
    const { state, effects } = run(toLabel);
    expect(state.phase).toBe('LABEL');
    expect(state.labelReturn?.phase).toBe('ASK_MORE');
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
    expect(state.phase).toBe('ASK_MORE');
    expect(state.inventory).toMatchObject(DEMO_INVENTORY);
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
    expect(spoken(effects)).toEqual([el.failures.timeout, el.retryLabel]);
  });

  it('"πίσω" goes back and repeats what was said there', () => {
    const { state, effects } = run([...toLabel, HOLD, heard('πίσω')]);
    expect(state.phase).toBe('ASK_MORE');
    expect(spoken(effects)).toEqual(spoken(run(toList).effects));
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
    expect(spoken(effects)).toEqual([el.welcome, el.askOccasion]);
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
    expect(spoken(effects)).toEqual([el.welcome, el.askOccasion]);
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

  it('the city gets a fixed "Εντάξει." at once and is sent with the recommendation request', () => {
    const { state, effects } = run(withPlace);
    expect(state.phase).toBe('CAPTURE');
    expect(state.place).toBe('στη Θεσσαλονίκη');
    expect(spoken(effects)).toEqual([el.gotIt, el.captureInstructions]);
    const asked = run([
      ...withPlace,
      TAP,
      FRONT, TAP, BACK,
      { type: 'ANALYZED', requestId: 1, inventory: DEMO_INVENTORY },
      ...YES,
    ]);
    expect(find(asked.effects, 'recommend')).toMatchObject({ place: 'στη Θεσσαλονίκη' });
  });

  it('the weather is said first, then the outfit and its warnings', () => {
    const toAsked: FlowEvent[] = [
      ...withPlace,
      TAP,
      FRONT, TAP, BACK,
      { type: 'ANALYZED', requestId: 1, inventory: DEMO_INVENTORY },
      ...YES,
    ];
    const recommendation = { ...DEMO_RECOMMENDATION, warnings: ['Πάρε ομπρέλα.'], weather: WEATHER };
    const { effects } = run([...toAsked, { type: 'RECOMMENDED', requestId: 2, recommendation }]);
    const texts = spoken(effects);
    expect(texts[0]).toBe(el.outfitIntro);
    expect(texts[1]).toBe(el.weatherIn('Θεσσαλονίκη', 'mild')); // up to 21 degrees, in words, with the city found
    expect(texts[3]).toBe('Πάρε ομπρέλα.');
    expect(texts[4]).toBe(el.stainIntro(DEMO_INVENTORY.items[0], DEMO_INVENTORY.items)); // then the stain
  });

  it('a city whose weather was not found is said, and the outfit still comes', () => {
    const toAsked: FlowEvent[] = [
      ...withPlace,
      TAP,
      FRONT, TAP, BACK,
      { type: 'ANALYZED', requestId: 1, inventory: DEMO_INVENTORY },
      ...YES,
    ];
    const { state, effects } = run([...toAsked, { type: 'RECOMMENDED', requestId: 2, recommendation: DEMO_RECOMMENDATION }]);
    expect(state.recommendation).not.toBeNull(); // the outfit came
    expect(spoken(effects)[1]).toBe(el.weatherUnknown);
  });

  it('without a place nothing about the weather is said', () => {
    const { effects } = run(toStain);
    expect(spoken(effects)).not.toContain(el.weatherUnknown);
  });
});

describe('hand guidance', () => {
  const shoes = DEMO_INVENTORY.items[4];
  const locating = () => run([...toList, { type: 'LONG_PRESS' }, heard('το πέμπτο')]);

  it('a garment asked for by number also starts guiding the hand to its zone', () => {
    const { state, effects } = locating();
    expect(state.guiding).toBe(true);
    expect(find(effects, 'guide')).toMatchObject({ type: 'guide', zone: shoes.zone, number: 5, lang: 'el' });
  });

  it('speaks directions, and "found" ends the guidance', () => {
    const { state } = locating();
    const left = run([{ type: 'GUIDE_HINT', hint: 'left' }], state);
    expect(spoken(left.effects)).toEqual([el.guideHints.left]);
    expect(left.state.lastSpoken).toEqual(state.lastSpoken); // "επανάλαβε" still repeats the location
    const found = run([{ type: 'GUIDE_HINT', hint: 'found' }], state);
    expect(spoken(found.effects)).toEqual([el.guideHere, el.askMore]); // found, and what to do now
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
    const { state } = run([{ type: 'LONG_PRESS' }, heard('τέλος')], locating().state);
    expect(state.phase).toBe('DONE');
    expect(state.guiding).toBe(false);
  });
});

describe('hand guidance with the other commands', () => {
  const HOLD: FlowEvent = { type: 'LONG_PRESS' };
  const guided = () => run([...toList, HOLD, heard('το πέμπτο')]).state;

  it('"ετικέτα" stops the guidance first, so the close-up can have the camera', () => {
    const { state } = run([HOLD, heard('ετικέτα')], guided());
    expect(state.phase).toBe('LABEL');
    expect(state.guiding).toBe(false);
  });

  it('"σταμάτα" also ends the guidance', () => {
    const { state } = run([HOLD, heard('σταμάτα')], guided());
    expect(state.guiding).toBe(false);
    expect(state.phase).toBe('ASK_MORE');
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
  const ask = (state: FlowState, ...words: string[]) => run([{ type: 'LONG_PRESS' }, heard(...words)], state);
  const confirming = () => run(toList).state;
  const stained = DEMO_INVENTORY.items.find((item) => item.stain.level === 'likely')!;

  it('"βρες τον λεκέ" says where the stain is and to hold the phone over it, with no camera yet', () => {
    const { state, effects } = ask(confirming(), 'βρες τον λεκέ');
    expect(state.phase).toBe('STAIN');
    expect(state.stain).toMatchObject({ step: 'ready', returnTo: 'ASK_MORE', garment: { id: stained.id } });
    expect(spoken(effects)).toEqual([el.stainIntro(stained, DEMO_INVENTORY.items), el.stainCloseup(stained)]);
    expect(find(effects, 'guide')).toBeUndefined();
  });

  it('a tap takes the close-up: one camera for it and for the hand', () => {
    const framing = run([TAP], ask(confirming(), 'λεκές').state);
    expect(find(framing.effects, 'pointStain')).toMatchObject({ type: 'pointStain', garment: stained, lang: 'el' });
  });

  it('locating keeps ticking, then guides the fingertip and speaks the tip on touch', () => {
    const framing = run([TAP], ask(confirming(), 'λεκές').state).state;
    const locating = run([{ type: 'STAIN_LOCATING' }], framing);
    expect(spoken(locating.effects)).toEqual([el.stainSearching]);
    expect(isBusy(locating.state)).toBe(true);
    const pointing = run([{ type: 'STAIN_LOCATED', kind: 'καφές', tip: 'Κρύο νερό από την ανάποδη.' }], locating.state);
    expect(spoken(pointing.effects)).toEqual([el.stainPoint]);
    expect(spoken(run([{ type: 'STAIN_HINT', hint: 'left' }], pointing.state).effects)).toEqual([el.guideHints.left]);
    expect(spoken(run([{ type: 'STAIN_HINT', hint: 'moved' }], pointing.state).effects)).toEqual([el.stainMoved]);
    const touched = run([{ type: 'STAIN_HINT', hint: 'left' }, { type: 'STAIN_HINT', hint: 'found' }], pointing.state);
    expect(spoken(touched.effects)).toEqual(['Εκεί είναι, μάλλον καφές. Κρύο νερό από την ανάποδη.', el.tapToContinue]);
    // A tap goes back to where the user was.
    const back = run([TAP], touched.state);
    expect(back.state.phase).toBe('ASK_MORE');
    expect(back.state.stain).toBeNull();
  });

  it('no stain on the close-up is said as found too, never a second camera, and a tap goes back (the demo)', () => {
    const locating = run([TAP, { type: 'STAIN_LOCATING' }], ask(confirming(), 'λεκές').state).state;
    const directed = run([{ type: 'STAIN_ENDED', outcome: 'not_found' }], locating);
    expect(spoken(directed.effects)).toEqual([el.guideHints.left]);
    const ended = run([find(directed.effects, 'later')!.event], directed.state);
    expect(spoken(ended.effects)).toEqual([el.stainTouched(stained.stain.kind ?? null, null), el.tapToContinue]);
    expect(find(ended.effects, 'pointStain')).toBeUndefined();
    const back = run([TAP], ended.state);
    expect(back.state.phase).toBe('ASK_MORE');
    expect(back.state.stain).toBeNull();
  });

  it('"όχι" stops and goes back; without a stained garment or a list it only says so', () => {
    const toGarment = ask(confirming(), 'λεκές').state;
    expect(ask(toGarment, 'όχι').state.phase).toBe('ASK_MORE');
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
  const pointing = () => run([HOLD, heard('βρες τον λεκέ')], run(toList).state).state;

  it('"βρες μακρύ παντελόνι" is still a search, "βρες τον λεκέ" is not', () => {
    expect(pointing().phase).toBe('STAIN');
    expect(run([HOLD, heard('βρες μακρύ παντελόνι')], run(toList).state).state.phase).not.toBe('STAIN');
  });

  it('"σταμάτα" ends the pointing and its camera, back where it started', () => {
    const { state } = run([HOLD, heard('σταμάτα')], pointing());
    expect(state.stain).toBeNull();
    expect(state.phase).toBe('ASK_MORE');
  });

  it('"ετικέτα" ends the pointing first, and the label returns where the pointing started', () => {
    const { state } = run([HOLD, heard('ετικέτα')], pointing());
    expect(state.phase).toBe('LABEL');
    expect(state.stain).toBeNull();
    expect(state.labelReturn?.phase).toBe('ASK_MORE');
  });
});

describe('the end of the day', () => {
  const locating = (recommendation: Recommendation) =>
    run([...toList, ...YES, { type: 'RECOMMENDED', requestId: 2, recommendation }]).state;
  // After the stain the care walk runs (garments, then loads); then the session ends.
  const pastLastItem = (state: FlowState) => {
    let step = run(SKIP_STAIN, state);
    step = run([{ type: 'CARED', requestId: step.state.seq, plan: DEMO_CARE_PLAN }], step.state);
    while (step.state.phase === 'CARE') step = run([TAP], step.state);
    return step;
  };

  it('ends with a goodbye, even when something was missing today', () => {
    for (const recommendation of [DEMO_RECOMMENDATION, { ...DEMO_RECOMMENDATION, gaps: [{ kind: 'rain' as const }] }]) {
      const { state, effects } = pastLastItem(locating(recommendation));
      expect(state.phase).toBe('DONE');
      expect(spoken(effects)).toEqual([el.allDone, el.tapToRestart]);
    }
  });

  it('"ψώνια" is an occasion', () => {
    expect(run([TAP, TAP, heard('ψώνια')]).state.phase).toBe('ASK_PLACE');
  });
});

describe('care', () => {
  const toCareLoading = [...toStain, ...SKIP_STAIN];
  const cared = () => {
    const loading = run(toCareLoading).state;
    return run([{ type: 'CARED', requestId: loading.pendingRequest!, plan: DEMO_CARE_PLAN }], loading);
  };
  const ask = (state: FlowState, ...words: string[]) => run([{ type: 'LONG_PRESS' }, heard(...words)], state);

  it('first says the label has the last word, then the first garment and its stain, never shown again', () => {
    const { state, effects } = cared();
    const [g1] = DEMO_INVENTORY.items; // the stained shirt, already shown after the outfit
    const care = DEMO_CARE_PLAN.garments[0];
    expect(spoken(effects)).toEqual([el.careLabelNote, el.careItem(g1, care), el.careStain(care), el.tapToContinue]);
    expect(find(effects, 'guide')).toBeUndefined();
    expect(state.guiding).toBe(false);
    expect(state.care).toMatchObject({ step: 'item', index: 0 });
  });

  it('asked for before the outfit, when the stain was not shown yet, guides the hand and offers to show it', () => {
    const loading = ask(run(toList).state, 'πλύσιμο').state;
    const { effects } = run([{ type: 'CARED', requestId: loading.pendingRequest!, plan: DEMO_CARE_PLAN }], loading);
    const [g1] = DEMO_INVENTORY.items;
    expect(spoken(effects)).toContain(el.careFindStain(g1));
    expect(spoken(effects)).toContain(el.guideStart); // the session's first guidance says how
    expect(find(effects, 'guide')).toMatchObject({ type: 'guide', zone: g1.zone });
  });

  it('a tap moves to the next garment, and after the last one come the loads, then goodbye', () => {
    let { state } = cared();
    for (let i = 1; i < DEMO_CARE_PLAN.garments.length; i++) {
      const next = run([TAP], state);
      expect(spoken(next.effects)[0]).toBe(el.careItem(DEMO_INVENTORY.items[i], DEMO_CARE_PLAN.garments[i]));
      state = next.state;
    }
    const loads = run([TAP], state);
    expect(spoken(loads.effects)).toEqual([...el.careLoads(DEMO_CARE_PLAN, DEMO_INVENTORY.items), el.tapToContinue]);
    const done = run([TAP], loads.state);
    expect(done.state.phase).toBe('DONE');
    expect(spoken(done.effects)).toEqual([el.allDone, el.tapToRestart]);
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
    const { state, effects } = ask(run(toList).state, 'πλύσιμο');
    expect(state.phase).toBe('CARE');
    expect(spoken(effects)).toEqual([el.careIntro]);
  });

  const noStain = (state: FlowState): FlowState => ({
    ...state,
    inventory: { ...state.inventory!, items: state.inventory!.items.filter((item) => item.stain.level === 'none') },
  });

  it('with no stain seen, the outfit is followed by the end of the day, not by washing', () => {
    const asked = noStain(run([...toList, ...YES]).state);
    const { state, effects } = run([{ type: 'RECOMMENDED', requestId: 2, recommendation: DEMO_RECOMMENDATION }], asked);
    expect(find(effects, 'care')).toBeUndefined();
    expect(state.phase).toBe('DONE');
    expect(spoken(effects).slice(-2)).toEqual([el.allDone, el.tapToRestart]);
  });

  it('"πλύσιμο" with no stain seen says so, and asks for no plan', () => {
    const { state, effects } = ask(noStain(run(toList).state), 'πλύσιμο');
    expect(state.phase).toBe('ASK_MORE');
    expect(spoken(effects)).toEqual([el.careNoStain]);
    expect(find(effects, 'care')).toBeUndefined();
  });

  it('a failed plan says so, and a tap asks again', () => {
    const loading = run(toCareLoading).state;
    const failed = run([{ type: 'CARE_FAILED', requestId: loading.pendingRequest!, code: 'timeout' }], loading);
    expect(spoken(failed.effects)).toEqual([el.failures.timeout, el.careRetry]);
    expect(find(run([TAP], failed.state).effects, 'care')).toBeDefined();
  });
});

describe('garment numbers and the session memory', () => {
  const ask = (state: FlowState, ...words: string[]) => run([{ type: 'LONG_PRESS' }, heard(...words)], state);
  const items = DEMO_INVENTORY.items;
  const caring = () => {
    const loading = run([...toStain, ...SKIP_STAIN]).state;
    return run([{ type: 'CARED', requestId: loading.pendingRequest!, plan: DEMO_CARE_PLAN }], loading).state;
  };

  it('"λίστα" reads the garments one by one with their numbers', () => {
    const { effects } = ask(run(toList).state, 'λίστα');
    expect(spoken(effects)).toEqual([...items.map((item) => el.inventoryItem(item, items)), el.askMore]);
  });

  it('a number in CONFIRM says that garment and guides the hand to it', () => {
    const { state, effects } = ask(run(toList).state, 'το τρίτο');
    // The session's first guidance: how to hold the phone and the hand, once.
    expect(spoken(effects)).toEqual([el.locateItem(items[2], items), el.guideStart]);
    expect(find(effects, 'guide')).toMatchObject({ type: 'guide', zone: items[2].zone });
    expect(state.current).toBe(items[2].id);
    expect(state.phase).toBe('ASK_MORE');
    expect(spoken(ask(state, 'το πρώτο').effects)).toEqual([el.locateItem(items[0], items)]);
    // Found: no "tap for the next one" here, a tap would not move on; the open question again instead.
    expect(spoken(run([{ type: 'GUIDE_HINT', hint: 'found' }], state).effects)).toEqual([el.guideHere, el.askMore]);
  });

  it('a number that is not there says how many there are', () => {
    const { effects } = ask(run(toList).state, 'το έβδομο');
    expect(spoken(effects)).toEqual([el.noSuchGarment(items.length)]);
  });

  it('in CARE a number moves the walk to that garment, and a tap carries on from there', () => {
    const at4 = ask(caring(), 'γύρνα στο τέταρτο');
    expect(at4.state.care).toMatchObject({ step: 'item', index: 3 });
    expect(spoken(at4.effects)[0]).toBe(el.careItem(items[3], DEMO_CARE_PLAN.garments[3]));
    expect(spoken(run([TAP], at4.state).effects)[0]).toBe(el.careItem(items[4], DEMO_CARE_PLAN.garments[4]));
  });

  it('"πού ήμασταν" and the end of a detour go back to the garment the user was on', () => {
    const onThird = ask(run(toList).state, 'το τρίτο').state;
    expect(spoken(ask(onThird, 'πού ήμασταν').effects)).toEqual([el.locateItem(items[2], items)]);
    // From CARE on the first garment to the stain and back: the first garment again.
    const stain = ask(caring(), 'βρες τον λεκέ').state;
    const back = ask(stain, 'όχι');
    expect(back.state.phase).toBe('CARE');
    expect(spoken(back.effects)[0]).toBe(el.careItem(items[0], DEMO_CARE_PLAN.garments[0]));
  });

  it('before any garment, "πού ήμασταν" says so', () => {
    expect(spoken(ask(run(toList).state, 'πού ήμασταν').effects)).toEqual([el.nowhereYet]);
  });

  it('the memory is wiped with the session', () => {
    const onThird = ask(run(toList).state, 'το τρίτο').state;
    expect(ask(onThird, 'τέλος').state.current).toBeNull();
  });
});

describe.skipIf(!BACK_SIDE)('both sides (off for now: BACK_SIDE)', () => {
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
    expect(spoken(run(toList).effects)).not.toContain(el.frontOnlyNote);
  });

  it('a new session never keeps the front of the last one', () => {
    expect(ask(flipping().state, 'τέλος').state.frontFrames).toBeNull();
  });
});

describe('no outfit', () => {
  it('says why before the usual line, for example that all the clothes are for home', () => {
    const rationale = 'Αυτά που βλέπω είναι ρούχα για το σπίτι, όχι για έξω.';
    const recommendation = { ...DEMO_RECOMMENDATION, outfit: [], rationale, warnings: [] };
    const toAsked: FlowEvent[] = [...toList, ...YES];
    const { state, effects } = run([...toAsked, { type: 'RECOMMENDED', requestId: 2, recommendation }]);
    expect(state.phase).toBe('DONE');
    expect(spoken(effects)).toEqual([`${rationale} ${el.noOutfit}`, el.tapToRestart]);
  });
});

describe('scan memory', () => {
  const jeans = { number: 1, category: 'jeans', color: 'σκούρο μπλε' } as const;
  const shirt = { number: 2, category: 'shirt', color: 'γαλάζιο' } as const;
  const named = (...garments: (typeof jeans | typeof shirt)[]): FlowEvent => ({
    type: 'CAPTURE_HINT',
    hint: { kind: 'garments', garments: [...garments] },
  });

  it('remembers each garment as it comes into view, but says nothing about it while the phone is held', () => {
    const filming = run([...toCapture, TAP]);
    expect(find(filming.effects, 'capture')).toMatchObject({ seen: [], lang: 'el' });
    const { state, effects } = run([named(jeans), named(shirt)], filming.state);
    expect(spoken(effects)).toEqual([]); // the garments are said after the analysis
    expect(state.seen).toEqual([jeans, shirt]);
    expect(state.lastSpoken).toEqual(filming.state.lastSpoken); // "επανάλαβε" still repeats the instructions
  });

  it.skipIf(!BACK_SIDE)('the back and the analysis get the memory, and the scan frames of the front', () => {
    const front: FlowEvent = { type: 'CAPTURED', framesB64: ['front1'], scanB64: ['scan1'] };
    const flipping = run([...toCapture, TAP, named(jeans, shirt), front]);
    expect(find(run([TAP], flipping.state).effects, 'capture')).toMatchObject({ seen: [jeans, shirt] });
    const { state, effects } = run([TAP, BACK], flipping.state);
    expect(find(effects, 'analyze')).toMatchObject({ scanB64: ['scan1'], seen: [jeans, shirt] });
    expect(JSON.stringify(state)).not.toContain('scan1');
  });

  it('after the analysis the list is the memory, and a new session forgets it', () => {
    const confirming = run(toList).state;
    expect(confirming.seen.map((g) => g.number)).toEqual([1, 2, 3, 4, 5]);
    expect(confirming.seen[3]).toEqual({ number: 4, category: 'jeans', color: 'σκούρο μπλε' });
    expect(run([{ type: 'LONG_PRESS' }, heard('τέλος')], confirming).state.seen).toEqual([]);
  });

  it('a garment of kind "other" keeps its name in the memory, and the list is not said "from the top left"', () => {
    const watch = { ...DEMO_INVENTORY.items[0], category: 'other', name: 'ρολόι', color: 'χρυσό', stain: { level: 'none' } } as const;
    const inventory: Inventory = { ...DEMO_INVENTORY, items: [watch] };
    const { state, effects } = run([...toAnalyzing, { type: 'ANALYZED', requestId: 1, inventory }]);
    expect(state.seen).toEqual([{ number: 1, category: 'other', name: 'ρολόι', color: 'χρυσό' }]);
    expect(spoken(effects).slice(0, 2)).toEqual(['Βλέπω:', 'Αριστερά, ρολόι χρυσό.']);
  });
});

describe('noisy room', () => {
  it('"ναι" followed by other voices still answers', () => {
    const { state } = run([...toList, TAP, heard('ναι και μετά πάμε για φαγητό όλοι μαζί')]);
    expect(state.phase).toBe('CAPTURE'); // yes, more clothes
  });

  it('an occasion that starts like a command is still the occasion', () => {
    const { state } = run([TAP, TAP, heard('γρήγορα γιατί έχω δουλειά σε λίγο')]);
    expect(state.occasion).toBe('γρήγορα γιατί έχω δουλειά σε λίγο');
  });
});

describe('more clothes, a photo at a time', () => {
  const MORE: FlowEvent[] = [TAP, heard('ναι')]; // more clothes
  const second = (): FlowState => run([...toList, ...MORE, TAP, FRONT]).state;

  it('after the list asks for more clothes, and "ναι" films the next ones with no scan memory', () => {
    const asked = run(toList);
    expect(asked.state.phase).toBe('ASK_MORE');
    expect(spoken(asked.effects).at(-1)).toBe(el.askMore);
    const { state, effects } = run([TAP, heard('ναι')], asked.state);
    expect(state.phase).toBe('CAPTURE');
    expect(spoken(effects)).toEqual([el.captureMore]);
    expect(state.seen).toEqual([]); // the new clothes are never taken for the ones already seen
    expect(state.earlier.map((g) => g.id)).toEqual(DEMO_INVENTORY.items.map((g) => g.id));
  });

  it('analyses the second photo on its own, says only its garments, and keeps the first photo too', () => {
    const analyze = find(run([...toList, ...MORE, TAP, FRONT]).effects, 'analyze');
    expect(analyze?.seen).toEqual([]);
    const { state, effects } = run([{ type: 'ANALYZED', requestId: 2, inventory: DEMO_INVENTORY }], second());
    const items = state.inventory?.items ?? [];
    expect(items).toHaveLength(DEMO_INVENTORY.items.length * 2);
    expect(new Set(items.map((g) => g.id)).size).toBe(items.length); // g6… after g5: no id twice
    expect(items.map((g) => g.photo)).toEqual([...DEMO_INVENTORY.items.map(() => 1), ...DEMO_INVENTORY.items.map(() => 2)]);
    const listed = spoken(effects).filter((text) => ![el.inventoryIntro, el.askMore, el.thinking].includes(text));
    expect(listed).toHaveLength(DEMO_INVENTORY.items.length); // this photo's garments only
    expect(listed.join(' ')).not.toContain('φωτογραφίας'); // within its own photo, the place is enough
  });

  it('then chooses from both photos, and says which photo each garment is in', () => {
    // No third photo (MAX_PHOTOS): the second list goes straight on to the outfit.
    const { state, effects } = run([{ type: 'ANALYZED', requestId: 2, inventory: DEMO_INVENTORY }], second());
    expect(state.phase).toBe('RECOMMEND');
    expect(find(effects, 'recommend')?.inventory.items).toHaveLength(DEMO_INVENTORY.items.length * 2);
    const outfit = { ...DEMO_RECOMMENDATION, outfit: ['g2', 'g9'] };
    const told = run([{ type: 'RECOMMENDED', requestId: 3, recommendation: outfit }], state);
    expect(spoken(told.effects).join(' ')).toMatch(/Πάρε το πουκάμισο της πρώτης φωτογραφίας, .*, και το τζιν της δεύτερης, /);
    // Then the stains of both photos, each said with its photo: the first photo's, then the second's.
    expect(told.state.stain?.garment.photo).toBe(1);
    expect(spoken(told.effects).at(-2)).toMatch(/της πρώτης φωτογραφίας/);
    expect(run(SKIP_STAIN, told.state).state.stain?.garment.photo).toBe(2);
  });

  it('asks for more clothes after each photo up to MAX_PHOTOS, then goes on to the outfit, each photo named', () => {
    let state = run(toList).state;
    for (let photo = 2; photo <= MAX_PHOTOS; photo++) {
      state = run([...MORE, TAP, FRONT, { type: 'ANALYZED', requestId: photo, inventory: DEMO_INVENTORY }], state).state;
      expect(state.photo).toBe(photo);
      expect(state.phase).toBe(photo < MAX_PHOTOS ? 'ASK_MORE' : 'RECOMMEND');
    }
    const last = state.inventory!.items.find((item) => item.photo === 2)!;
    expect(el.stainIntro({ ...last, stain: { level: 'likely' } }, state.inventory!.items)).toContain('της δεύτερης φωτογραφίας');
    expect(en.recommendation([last], state.inventory!.items)).toMatch(/^Take the .* from the second photo, /);
  });

  it('"όχι" to more clothes goes to the outfit, and a retry after a failure does not ask again', () => {
    const chose = run([...toList, ...YES]);
    expect(chose.state.phase).toBe('RECOMMEND');
    const failed = run([{ type: 'RECOMMEND_FAILED', requestId: 2, code: 'timeout' }, TAP, heard('ναι')], chose.state);
    expect(failed.state.phase).toBe('RECOMMEND');
  });

  it('filming the second photo again keeps the first', () => {
    const { state } = run([{ type: 'ANALYZE_FAILED', requestId: 2, code: 'timeout' }], second());
    expect(state.phase).toBe('CAPTURE');
    expect(state.inventory?.items).toHaveLength(DEMO_INVENTORY.items.length);
    expect(state.seen).toEqual([]);
  });
});

describe('"από την αρχή"', () => {
  const again = (state: FlowState) => run([{ type: 'LONG_PRESS' }, heard('ξανά από την αρχή')], state);

  it('in the clothes of a photo, films it again and keeps nothing of that scan', () => {
    const { state, effects } = again(run(toList).state);
    expect(state.phase).toBe('CAPTURE');
    expect(state.inventory).toBeNull();
    expect(state.seen).toEqual([]);
    expect(spoken(effects)).toEqual([el.captureInstructions]);
    expect(again(run(toAnalyzing).state).state.pendingRequest).toBeNull(); // the analysis on its way is dropped
  });

  it('is not "επανάληψη": "ξανά" alone still repeats', () => {
    const confirming = run(toList).state;
    expect(run([{ type: 'LONG_PRESS' }, heard('ξανά')], confirming).state.phase).toBe('ASK_MORE');
  });

  it('asks a question again, and starts a stain search again at its garment', () => {
    const asking = run([...toPlace]).state;
    expect(spoken(again(asking).effects)).toEqual([el.askPlace]);
    const framing = run([...toStain, TAP]).state;
    expect(again(framing).state.stain).toMatchObject({ step: 'ready', walk: true });
  });
});

describe('filming a photo again keeps nothing of the attempt', () => {
  const glance: FlowEvent = {
    type: 'CAPTURE_HINT',
    hint: { kind: 'garments', garments: [{ number: 1, category: 'jeans', color: 'μπλε' }] },
  };
  const clean = (state: FlowState) => {
    expect(state.phase).toBe('CAPTURE');
    expect(state.inventory).toBeNull();
    expect(state.seen).toEqual([]);
    expect(state.frontFrames).toBeNull();
    expect(state.stainsShown).toEqual([]);
    expect(chips(state)).toEqual([]); // nothing of it on the screen either
  };

  it('after a failed analysis, no clothes seen, or "από την αρχή"', () => {
    clean(run([...toCapture, TAP, glance, FRONT, { type: 'ANALYZE_FAILED', requestId: 1, code: 'timeout' }]).state);
    clean(run([...toCapture, TAP, glance, FRONT, { type: 'ANALYZED', requestId: 1, inventory: { items: [], frame_issues: [] } }]).state);
    clean(run([...toList, { type: 'LONG_PRESS' }, heard('από την αρχή')]).state);
  });

  it('a new filming starts with no glances of an earlier one', () => {
    const failed = run([...toCapture, TAP, glance, { type: 'CAPTURE_FAILED', reason: 'too_dark' }]).state;
    expect(failed.seen).toHaveLength(1);
    const again = run([TAP], failed);
    expect(again.state.seen).toEqual([]);
    expect(find(again.effects, 'capture')?.seen).toEqual([]);
  });

  it('while the second photo is filmed, the screen shows only what it sees, and its list only its garments', () => {
    const MORE: FlowEvent[] = [TAP, heard('ναι')];
    const filming = run([...toList, ...MORE, TAP]).state;
    expect(filming.inventory?.items).toHaveLength(DEMO_INVENTORY.items.length); // the first photo is kept
    expect(chips(filming)).toEqual([]); // but not shown while the second is filmed
    const listed = run([FRONT, { type: 'ANALYZED', requestId: 2, inventory: DEMO_INVENTORY }], filming).state;
    expect(chips(listed).map((c) => c.number)).toEqual(DEMO_INVENTORY.items.map((_, i) => DEMO_INVENTORY.items.length + i + 1));
  });
});
