import { strings, type Lang } from '../i18n';
import type { FlowState } from './flow';
import { readerHref } from './reader';
import { chips, STEPS, stepOf } from './screen';

type Props = { state: FlowState; live: string; said: number; lang: Lang; reader: boolean };

/**
 * For screen readers, never shown (WCAG 1.3.1, 4.1.3): the step, the garments by number, and what the app said
 * last, in a live region that speaks only in reader mode. One pixel big at the top left, so touching anywhere still
 * lands on the voice button, and swiping from it reaches all this. Then the reader mode switch, shown on focus.
 */
export function ReaderView({ state, live, said, lang, reader }: Props) {
  const s = strings(lang);
  const step = stepOf(state.phase);
  const shown = chips(state);

  return (
    <>
      <section className="sr-only">
        {step ? <p>{s.screen.stepOf(STEPS.indexOf(step) + 1, STEPS.length, s.screen.steps[step])}</p> : null}
        {shown.length ? (
          <ul aria-label={s.screen.garments}>
            {shown.map((chip) => (
              <li key={chip.number}>{s.garmentFull(chip)}</li>
            ))}
          </ul>
        ) : null}
        {/* A new paragraph per utterance, so the same words said twice are read twice. */}
        <div role="log" aria-live={reader ? 'polite' : 'off'}>
          {live ? <p key={said}>{live}</p> : null}
        </div>
      </section>
      <a className="reader-switch" href={readerHref(!reader)}>
        {reader ? s.screen.readerOff : s.screen.readerOn}
      </a>
    </>
  );
}
