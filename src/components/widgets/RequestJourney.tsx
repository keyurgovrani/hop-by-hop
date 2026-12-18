import { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import _map from 'lodash/map';
import { motion, useReducedMotion } from 'motion/react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { WidgetPanel } from '@components/WidgetPanel';
import { HOPS, packetPosition, stepOfHop } from '@lib/requestJourney';
import { clampStep } from '@lib/sequenceState';

export { HOPS };

export default function RequestJourney() {
  const [step, setStep] = useState(0);
  const reduceMotion = useReducedMotion();
  const total = HOPS.length;
  const hop = HOPS[step];

  const goTo = (target: number) => setStep(clampStep({ step: target, total }));

  return (
    <WidgetPanel title="One request, hop by hop" description="Step a request from your browser to a partner's API. Each hop shows what it reads from the request.">
      <Tabs value={hop.id} onValueChange={(id) => setStep(stepOfHop(id))}>
        <TabsList aria-label="Hops" className="h-auto w-full flex-wrap justify-start gap-1 group-data-[orientation=horizontal]/tabs:h-auto">
          {_map(HOPS, (tabHop) => (
            <TabsTrigger key={tabHop.id} value={tabHop.id} className="h-auto flex-none px-3 py-1.5">
              {tabHop.name}
            </TabsTrigger>
          ))}
        </TabsList>

        {/* The track repeats the tab list as a picture, so screen readers skip it. */}
        <div aria-hidden="true" className="relative mx-4 my-5 h-5">
          <span className="absolute inset-x-0 top-1/2 h-2 -translate-y-1/2 rounded-full border-2 border-(--hbh-line-express) bg-background" />
          {_map(HOPS, (trackHop, index) => (
            <span
              key={trackHop.id}
              data-passed={index <= step || undefined}
              className="absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-(--hbh-line-express) bg-background data-passed:bg-(--hbh-line-express)"
              style={{ left: `${packetPosition({ step: index, total })}%` }}
            />
          ))}
          <motion.span
            className="absolute top-1/2 size-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-background bg-(--hbh-line-network)"
            initial={false}
            animate={{ left: `${packetPosition({ step, total })}%` }}
            transition={reduceMotion ? { duration: 0 } : { type: 'spring', stiffness: 260, damping: 30 }}
          />
        </div>

        <div aria-live="polite">
          {_map(HOPS, (panelHop) => (
            <TabsContent key={panelHop.id} value={panelHop.id}>
              {/* The grid sits on an inner div. A display class on TabsContent would override its hidden attribute. */}
              <div className="grid gap-4 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
                <div>
                  <h4 className="text-(length:--sl-text-h4) leading-tight font-bold">{panelHop.name}</h4>
                  <p className="mt-2 max-w-prose leading-snug">{panelHop.note}</p>
                  <Button asChild variant="outline" size="sm" className="mt-3 text-foreground no-underline">
                    <a href={panelHop.href}>Read the lesson "{panelHop.lesson}"</a>
                  </Button>
                </div>
                <dl className="self-start rounded-lg border bg-background p-3">
                  <dt className="text-sm text-muted-foreground">What this hop reads</dt>
                  <dd className="mt-1">
                    <Badge variant="secondary">{panelHop.reads.field}</Badge>
                    <span className="mt-2 block font-mono text-sm break-words">{panelHop.reads.value}</span>
                  </dd>
                </dl>
              </div>
            </TabsContent>
          ))}
        </div>
      </Tabs>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        {/* aria-disabled keeps keyboard focus on the button at either end of the journey. */}
        <Button variant="outline" size="sm" onClick={() => goTo(step - 1)} aria-disabled={step === 0} className="aria-disabled:opacity-50">
          <ChevronLeft aria-hidden="true" />
          Previous hop
        </Button>
        <Badge variant="outline">
          Hop {step + 1} of {total}
        </Badge>
        <Button variant="outline" size="sm" onClick={() => goTo(step + 1)} aria-disabled={step === total - 1} className="aria-disabled:opacity-50">
          Next hop
          <ChevronRight aria-hidden="true" />
        </Button>
      </div>
    </WidgetPanel>
  );
}
