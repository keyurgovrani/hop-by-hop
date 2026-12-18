import type { ReactNode } from 'react';
import { TooltipProvider } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

interface WidgetPanelProps {
  title: string;
  /** One sentence under the title that says what the reader can do here. */
  description?: string;
  /** Use "h2" when the panel is a lesson section of its own, as the quiz is. */
  headingLevel?: 'h2' | 'h3';
  className?: string;
  children: ReactNode;
}

// The frame every interactive piece sits in, so widgets look alike. `hbh-ui` switches on the
// small reset in tailwind.css, `not-content` keeps Starlight's prose styles out, and the
// provider lets any widget use a Tooltip without wiring it up.
export function WidgetPanel({ title, description, headingLevel: Heading = 'h3', className, children }: WidgetPanelProps) {
  const headingSize = Heading === 'h2' ? 'text-(length:--sl-text-h2)' : 'text-(length:--sl-text-h3)';
  return (
    <TooltipProvider>
      <section aria-label={title} className={cn('hbh-ui not-content my-8 rounded-lg border bg-card p-4 text-card-foreground sm:p-5', className)}>
        <Heading className={cn(headingSize, 'leading-tight font-bold')}>{title}</Heading>
        {description && <p className="mt-1 text-muted-foreground">{description}</p>}
        <div className="mt-4">{children}</div>
      </section>
    </TooltipProvider>
  );
}
