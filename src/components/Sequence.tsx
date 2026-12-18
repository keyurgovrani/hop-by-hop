import { useId, useState, type KeyboardEvent } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import _map from 'lodash/map';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ACTOR_LINE_HEIGHT, LABEL_LINE_HEIGHT, layoutSequence } from '@lib/sequenceLayout';
import { clampStep, stepForKey } from '@lib/sequenceState';
import type { SequenceProps } from './types';

export default function Sequence({ title, caption, actors, messages }: SequenceProps) {
  const arrowId = `${useId().replace(/:/g, '')}-arrow`;
  const [step, setStep] = useState(0);
  const layout = layoutSequence({ actors, messages });
  const total = messages.length;
  const current = messages[step];

  const goTo = (target: number) => setStep(clampStep({ step: target, total }));

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const next = stepForKey({ key: event.key, step, total });
    if (next === undefined) return;
    event.preventDefault();
    setStep(next);
  };

  return (
    <figure
      className="hbh-figure hbh-sequence not-content"
      style={{ '--natural': `${layout.width}px` } as React.CSSProperties}
      role="group"
      aria-label={title}
      onKeyDown={onKeyDown}
    >
      <div className="hbh-figure-scroll">
        <svg
          className="hbh-svg"
          viewBox={`0 0 ${layout.width} ${layout.height}`}
          width={layout.width}
          height={layout.height}
          aria-hidden="true"
        >
          <defs>
            <marker id={arrowId} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="10" markerHeight="10" markerUnits="userSpaceOnUse" orient="auto-start-reverse">
              <path className="hbh-arrowhead" d="M0 1L9 5L0 9z" />
            </marker>
          </defs>
          {_map(layout.actors, (actor) => (
            <g key={actor.id}>
              <line className="hbh-lifeline" x1={actor.x} x2={actor.x} y1={layout.headerHeight} y2={layout.height} />
              <rect className="hbh-box" x={actor.x - layout.actorWidth / 2} y={2} width={layout.actorWidth} height={layout.headerHeight - 4} rx={4} />
              <text className="hbh-node-label" x={actor.x} y={layout.headerHeight / 2 + 5 - ((actor.lines.length - 1) * ACTOR_LINE_HEIGHT) / 2} textAnchor="middle">
                {_map(actor.lines, (line, lineIndex) => (
                  <tspan key={lineIndex} x={actor.x} dy={lineIndex === 0 ? 0 : ACTOR_LINE_HEIGHT}>
                    {line}
                  </tspan>
                ))}
              </text>
            </g>
          ))}
          {_map(layout.messages, (message, index) => (
            <g key={index} className="hbh-message" data-state={index < step ? 'past' : index === step ? 'current' : 'future'}>
              <path className="hbh-edge" d={message.path} markerEnd={`url(#${arrowId})`} />
              <text className="hbh-edge-label" x={message.labelX} y={message.labelY} textAnchor={message.labelAnchor}>
                {_map(message.labelLines, (line, lineIndex) => (
                  <tspan key={lineIndex} x={message.labelX} dy={lineIndex === 0 ? 0 : LABEL_LINE_HEIGHT}>
                    {line}
                  </tspan>
                ))}
              </text>
            </g>
          ))}
        </svg>
      </div>
      <div aria-live="polite" className="hbh-ui mt-3">
        <div className="flex flex-wrap items-center gap-3">
          {/* aria-disabled keeps keyboard focus on the button at either end of the list. */}
          <Button variant="outline" size="sm" onClick={() => goTo(step - 1)} aria-disabled={step === 0} className="aria-disabled:opacity-50">
            <ChevronLeft aria-hidden="true" />
            Previous
          </Button>
          <Badge variant="outline">
            Step {step + 1} of {total}
          </Badge>
          <Button variant="outline" size="sm" onClick={() => goTo(step + 1)} aria-disabled={step === total - 1} className="aria-disabled:opacity-50">
            Next
            <ChevronRight aria-hidden="true" />
          </Button>
        </div>
        <p className="mt-3 min-h-18 border-l-4 border-primary bg-card px-4 py-3 leading-snug">
          <strong>{/[.?!]$/.test(current.label) ? current.label : `${current.label}.`}</strong> {current.note}
        </p>
      </div>
      <figcaption>{caption}</figcaption>
      <p className="hbh-ui mt-2 text-sm text-muted-foreground">Arrow keys step through the messages.</p>
    </figure>
  );
}
