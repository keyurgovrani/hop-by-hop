import { cn } from '@/lib/utils';

interface TipProps {
  /** The abbreviation or cut-off text that shows on screen. */
  children: string;
  /** What it stands for, or the full text. */
  tip: string;
  className?: string;
}

// A CSS tooltip: the words sit in data-tip and the ::after box prints them on hover or focus.
// aria-label carries the same words for screen readers. No title attribute, so no second box.
export function Tip({ children, tip, className }: TipProps) {
  return (
    <abbr
      tabIndex={0}
      aria-label={`${children}: ${tip}`}
      data-tip={tip}
      className={cn(
        'relative underline decoration-dotted underline-offset-4',
        'after:pointer-events-none after:absolute after:bottom-full after:left-0 after:z-20 after:mb-1 after:hidden after:w-max after:max-w-56 after:rounded-sm after:bg-foreground after:px-2 after:py-1 after:text-xs after:leading-snug after:font-normal after:whitespace-normal after:text-background after:content-[attr(data-tip)]',
        'hover:after:block focus-visible:after:block',
        className,
      )}
    >
      {children}
    </abbr>
  );
}
