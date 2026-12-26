interface TipProps {
  /** The abbreviation or cut-off text that shows on screen. */
  children: string;
  /** What it stands for, or the full text. */
  tip: string;
}

// `.hbh-term` in lesson.css draws the tooltip from data-tip on hover, focus or tap.
// aria-label carries the same words for screen readers. No title attribute, so no second box.
export function Tip({ children, tip }: TipProps) {
  return (
    <abbr
      tabIndex={0}
      role="note"
      aria-label={`${children}: ${tip}`}
      data-tip={tip}
      // Inside a <label>, a tap would focus the input and open the phone keyboard over the tooltip.
      onClick={(event) => event.preventDefault()}
      className="hbh-term decoration-current!"
    >
      {children}
    </abbr>
  );
}
