import type { CSSProperties } from 'react';
import { strings, type Lang } from '../i18n';
import type { FlowState } from './flow';
import { chips, STEPS, stepOf, SWATCHES, type Step } from './screen';

/**
 * Our own TTS is the only speech channel. The on-screen transcript is for sighted helpers and is not
 * announced, otherwise TalkBack reads everything a second time. Flip to 'polite' to hand speech to the
 * screen reader instead.
 */
const LIVE_REGION: 'polite' | 'off' = 'off';

/** One line icon per step (24 by 24, stroked), and a hanger before the start and at the end. */
const ICONS: Record<Step | 'rest', string> = {
  rest: 'M12 7a2 2 0 1 1 2-2M12 7v2l-9 6.5a1.5 1.5 0 0 0 .9 2.5h16.2a1.5 1.5 0 0 0 .9-2.5L12 9',
  occasion: 'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3',
  scan: 'M4 8a2 2 0 0 1 2-2h2l1.5-2h5L16 6h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z',
  outfit:
    'M12 3l1.8 4.9L19 9.5l-5.2 1.6L12 16l-1.8-4.9L5 9.5l5.2-1.6zM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z',
  find: 'M8 13V5.5a1.5 1.5 0 0 1 3 0V12m0-1.5v-2a1.5 1.5 0 0 1 3 0V12m0-1a1.5 1.5 0 0 1 3 0v5a6 6 0 0 1-6 6h-1a6 6 0 0 1-5-2.7L3.7 16a1.5 1.5 0 0 1 2.5-1.7L8 17',
  care: 'M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z',
};

type Props = { state: FlowState; live: string; lang: Lang };

/**
 * What the screen shows the people around, over the voice button and never touched: the steps, a calm orb that
 * listens or works, the step's label, the garments by the numbers the user hears (the outfit and the one being
 * found marked), and what was said last. Hidden from TalkBack but the caption (LIVE_REGION).
 */
export function Stage({ state, live, lang }: Props) {
  const s = strings(lang);
  const label = state.listening ? s.listening : state.phase === 'IDLE' ? s.screen.start : s.buttonLabel[state.phase];
  const step = stepOf(state.phase);
  const at = step ? STEPS.indexOf(step) : -1;
  const shown = chips(state);

  return (
    <>
      <div className="stage" aria-hidden="true">
        <header className="stage-top">
          <p className="brand">
            a<b>WEAR</b>e
          </p>
          <ol className="steps">
            {STEPS.map((name, i) => (
              <li key={name} data-state={i < at ? 'done' : i === at ? 'now' : 'next'}>
                {s.screen.steps[name]}
              </li>
            ))}
          </ol>
        </header>

        <section className="core">
          <div className="orb">
            <span className="orb-ring" />
            <span className="orb-ring" />
            <svg className="orb-icon" viewBox="0 0 24 24">
              <path d={ICONS[step ?? 'rest']} />
            </svg>
          </div>
          <p className="label">{label}</p>
          {state.phase === 'IDLE' ? <p className="tagline">{s.screen.tagline}</p> : null}
          <p className="hint">
            {s.screen.tap} · {s.screen.hold}
          </p>
        </section>

        {shown.length ? (
          <ul className="garments">
            {shown.map((chip) => (
              <li
                key={chip.number}
                className="garment"
                data-outfit={chip.inOutfit || undefined}
                data-current={chip.current || undefined}
                data-stained={chip.stained || undefined}
              >
                <span className="garment-number">{chip.number}</span>
                <span
                  className="garment-swatch"
                  data-unknown={chip.family ? undefined : true}
                  style={
                    {
                      '--swatch': chip.family ? SWATCHES[chip.family] : undefined,
                    } as CSSProperties
                  }
                />
                <span className="garment-name">{s.garmentShort(chip.category, chip.color, chip.name)}</span>
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      <p className="caption" aria-live={LIVE_REGION} hidden={!live}>
        {live}
      </p>
    </>
  );
}
