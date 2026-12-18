// An abbreviation or shortened text with a CSS tooltip. `.hbh-term` in lesson.css draws the
// tooltip from data-tip, so the title attribute stays unused. aria-label carries the same text.
interface TipProps {
  term: string;
  tip: string;
  /** Spoken text. Defaults to the term followed by its explanation. */
  label?: string;
}

export function Tip({ term, tip, label = `${term}: ${tip}` }: TipProps) {
  return (
    <abbr className="hbh-term" tabIndex={0} role="note" aria-label={label} data-tip={tip}>
      {term}
    </abbr>
  );
}
