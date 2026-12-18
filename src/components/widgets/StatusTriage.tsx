import { useState } from 'react';
import { motion } from 'motion/react';
import { Check } from 'lucide-react';
import _filter from 'lodash/filter';
import _find from 'lodash/find';
import _map from 'lodash/map';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { cn } from '@/lib/utils';
import { WidgetPanel } from '@components/WidgetPanel';
import { SYMPTOMS, triage, type HopState, type HopView, type SymptomId } from '@lib/net/statusTriage';
import { Jargon } from './shared/net/Jargon';
import { NetMotion, useTransition } from './shared/net/motion';
import { SELECTED_ITEM } from './shared/net/styles';

const STATE_WORD: Record<HopState, string | null> = {
  likely: 'Look here first',
  possible: 'Also check',
  'ruled-out': 'Ruled out',
  neutral: null,
};

function Station({ state }: { state: HopState }) {
  const transition = useTransition();
  return (
    <span
      aria-hidden="true"
      className={cn(
        'relative z-10 mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border-2 bg-background',
        state === 'neutral' && 'border-input',
        state === 'ruled-out' && 'border-muted-foreground text-muted-foreground',
        state === 'possible' && 'border-primary',
        state === 'likely' && 'border-primary',
      )}
    >
      {state === 'ruled-out' && <Check className="size-3" />}
      {state === 'likely' && <motion.span layoutId="triage-marker" transition={transition()} className="size-2.5 rounded-full bg-primary" />}
    </span>
  );
}

function PathRow({ view, isLast }: { view: HopView; isLast: boolean }) {
  const word = STATE_WORD[view.state];
  return (
    <li
      className={cn(
        'relative flex gap-3 rounded-sm px-2 py-1.5 transition-colors',
        view.state === 'likely' && 'bg-accent',
        view.state === 'ruled-out' && 'text-muted-foreground',
      )}
    >
      {!isLast && <span aria-hidden="true" className="absolute top-8 -bottom-1.5 left-[1.2rem] w-0.5 bg-border" />}
      <Station state={view.state} />
      <div className="min-w-0 leading-snug">
        <p>
          <span className={cn('font-semibold', view.state === 'ruled-out' && 'font-normal')}>
            <Jargon text={view.hop.label} />
          </span>
          {word && (
            <span className={cn('ml-2 text-sm', view.state === 'likely' ? 'font-semibold' : 'text-muted-foreground')}>{word}</span>
          )}
        </p>
        <p className="text-sm text-muted-foreground">{view.hop.detail}</p>
        {view.look && <p className="mt-0.5 text-sm">{view.look}</p>}
      </div>
    </li>
  );
}

export default function StatusTriage() {
  const transition = useTransition();
  const [symptomId, setSymptomId] = useState<SymptomId>('502');
  const { symptom, path } = triage({ symptomId });
  const likely = _find(path, { state: 'likely' });

  const pick = (next: string) => next && setSymptomId(next as SymptomId);
  const groupOf = (group: 'status' | 'connection') => _filter(SYMPTOMS, { group });

  return (
    <WidgetPanel
      title="Status triage"
      description="Pick what you see. The request path shows where to look first, what the symptom rules out and which command to run."
    >
      <NetMotion>
        <div className="grid gap-3 sm:grid-cols-[auto_1fr] sm:gap-x-4">
          <p className="text-sm leading-8 text-muted-foreground">HTTP status</p>
          <ToggleGroup type="single" variant="outline" spacing={2} value={symptomId} onValueChange={pick} aria-label="HTTP status" className="flex-wrap">
            {_map(groupOf('status'), (item) => (
              <ToggleGroupItem key={item.id} value={item.id} size="sm" className={SELECTED_ITEM}>
                {item.label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <p className="text-sm leading-8 text-muted-foreground">No response</p>
          <ToggleGroup type="single" variant="outline" spacing={2} value={symptomId} onValueChange={pick} aria-label="Connection or name error" className="flex-wrap">
            {_map(groupOf('connection'), (item) => (
              <ToggleGroupItem key={item.id} value={item.id} size="sm" className={SELECTED_ITEM}>
                {item.label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>

        <div role="status" aria-live="polite" className="mt-4">
          <motion.div key={symptom.id} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={transition()} className="rounded-sm border-l-4 border-primary bg-background px-3 py-2 leading-snug">
            <p>
              <strong className="font-mono">{symptom.sees}.</strong> {symptom.meaning}
            </p>
            {likely && (
              <p className="mt-1">
                Start at <strong>{likely.hop.label}</strong>.
              </p>
            )}
          </motion.div>
        </div>

        <div className="mt-4 grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div>
            <h4 className="mb-1.5 text-base font-bold">The request path</h4>
            <ol className="grid list-none gap-0.5" aria-label="Hops from the browser to the partner API">
              {_map(path, (view, index) => (
                <PathRow key={view.hop.id} view={view} isLast={index === path.length - 1} />
              ))}
            </ol>
          </div>
          <div className="grid content-start gap-4">
            <div>
              <h4 className="mb-1.5 text-base font-bold">What this rules out</h4>
              <ul className="grid list-none gap-1.5">
                {_map(symptom.ruledOut, (entry) => (
                  <li key={entry.because} className="flex gap-2 leading-snug">
                    <Check aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                    <span>{entry.because}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h4 className="mb-1.5 text-base font-bold">First command to run</h4>
              <pre className="overflow-x-auto rounded-sm border bg-background px-3 py-2 font-mono text-sm wrap-break-word whitespace-pre-wrap">
                <code>{symptom.command.run}</code>
              </pre>
              <p className="mt-1.5 leading-snug">{symptom.command.read}</p>
            </div>
          </div>
        </div>
      </NetMotion>
    </WidgetPanel>
  );
}
