import { useEffect, useRef, useState } from 'react';
import { Play, RotateCcw, Pause, SkipForward } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import _filter from 'lodash/filter';
import _map from 'lodash/map';
import { Button } from '@/components/ui/button';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { cn } from '@/lib/utils';
import { WidgetPanel } from '@components/WidgetPanel';
import { buildRollout, STRATEGY_SUMMARY, type PodState, type RolloutPod, type Strategy, type Traffic, type Version } from '@lib/rollout';
import { clampStep } from '@lib/sequenceState';
import { useAnswerTransition } from './shared/k8s/useAnswerTransition';
import { usePrefersReducedMotion } from './shared/k8s/usePrefersReducedMotion';

const STRATEGIES: Array<{ value: Strategy; label: string }> = [
  { value: 'rolling', label: 'Rolling update' },
  { value: 'blue-green', label: 'Blue-green' },
  { value: 'canary', label: 'Canary' },
];

// What each strategy calls its old and new versions.
const VERSION_NAMES: Record<Strategy, Record<Version, string>> = {
  rolling: { v1: 'v1, old', v2: 'v2, new' },
  'blue-green': { v1: 'v1, blue', v2: 'v2, green' },
  canary: { v1: 'v1, stable', v2: 'v2, canary' },
};

const AUTOPLAY_MS = 1800;

// A solid border is a pod that takes requests. A dashed one does not. The state is written out too.
const POD_LOOK: Record<PodState, { label: string; className: string }> = {
  ready: { label: 'ready', className: 'border-primary bg-card' },
  starting: { label: 'starting', className: 'border-dashed border-primary bg-card text-muted-foreground' },
  terminating: { label: 'stopping', className: 'border-dashed border-muted-foreground bg-muted text-muted-foreground' },
};

function PodGroup({ title, pods }: { title: string; pods: RolloutPod[] }) {
  const transition = useAnswerTransition();
  const readyCount = _filter(pods, { state: 'ready' }).length;
  return (
    <div className="min-w-0 rounded-md border bg-background p-3">
      <h4 className="font-semibold">{title}</h4>
      <p className="text-muted-foreground">{readyCount === 1 ? '1 pod ready' : `${readyCount} pods ready`}</p>
      <ul className="mt-2 flex min-h-14 list-none flex-wrap gap-2" aria-label={`${title} pods`}>
        {/* The first render skips the enter animation, so nothing moves until the reader acts. */}
        <AnimatePresence initial={false}>
          {_map(pods, (pod) => (
            <motion.li
              key={pod.id}
              layout
              initial={{ opacity: 0, scale: 0.85 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.85 }}
              transition={transition}
              className={cn('rounded-md border-2 px-2.5 py-1.5 leading-tight', POD_LOOK[pod.state].className)}
            >
              <span className="block font-mono font-semibold">{pod.id}</span>
              <span className="block">{POD_LOOK[pod.state].label}</span>
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
    </div>
  );
}

function TrafficBar({ traffic }: { traffic: Traffic }) {
  const transition = useAnswerTransition();
  return (
    <div>
      <h4 className="font-semibold">Where requests go</h4>
      <div aria-hidden="true" className="mt-2 flex h-4 overflow-hidden rounded-sm border bg-background">
        <motion.div initial={false} animate={{ width: `${traffic.v1}%` }} transition={transition} className="bg-muted-foreground" />
        <motion.div initial={false} animate={{ width: `${traffic.v2}%` }} transition={transition} className="bg-primary" />
      </div>
      <p className="mt-1 flex justify-between gap-4">
        <span>
          <span aria-hidden="true" className="mr-1.5 inline-block size-2.5 rounded-sm bg-muted-foreground" />v1 gets {traffic.v1}%
        </span>
        <span>
          <span aria-hidden="true" className="mr-1.5 inline-block size-2.5 rounded-sm bg-primary" />v2 gets {traffic.v2}%
        </span>
      </p>
    </div>
  );
}

export default function RolloutStrategies() {
  const reduceMotion = usePrefersReducedMotion();
  const [strategy, setStrategy] = useState<Strategy>('rolling');
  const [stepIndex, setStepIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const resetButton = useRef<HTMLButtonElement>(null);

  const steps = buildRollout({ strategy });
  const step = steps[stepIndex];
  const atEnd = stepIndex === steps.length - 1;
  const isPlaying = playing && !atEnd && !reduceMotion;
  const names = VERSION_NAMES[strategy];
  const PlayIcon = isPlaying ? Pause : Play;
  const playLabel = isPlaying ? 'Pause' : atEnd ? 'Replay' : 'Play';

  useEffect(() => {
    if (!isPlaying) return;
    const timer = window.setInterval(() => setStepIndex((current) => clampStep({ step: current + 1, total: steps.length })), AUTOPLAY_MS);
    return () => window.clearInterval(timer);
  }, [isPlaying, steps.length]);

  const chooseStrategy = (next: Strategy) => {
    setStrategy(next);
    setStepIndex(0);
    setPlaying(false);
  };

  const stepForward = () => {
    setStepIndex(clampStep({ step: stepIndex + 1, total: steps.length }));
    // Step turns off on the last step, so keyboard focus moves to a button that still works.
    if (stepIndex + 1 === steps.length - 1) resetButton.current?.focus();
  };

  const togglePlay = () => {
    if (atEnd) setStepIndex(0);
    setPlaying(atEnd || !isPlaying);
  };

  const reset = () => {
    setStepIndex(0);
    setPlaying(false);
  };

  return (
    <WidgetPanel title="Rollout strategies" description="Pick a way to ship v2 and step through it. Watch the pods and where the requests go.">
      <ToggleGroup
        type="single"
        variant="outline"
        value={strategy}
        onValueChange={(next) => next && chooseStrategy(next as Strategy)}
        aria-label="Rollout strategy"
        className="flex-wrap"
      >
        {_map(STRATEGIES, ({ value, label }) => (
          <ToggleGroupItem key={value} value={value} className="data-[state=on]:bg-primary data-[state=on]:text-primary-foreground">
            {label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <p className="mt-2 text-muted-foreground">{STRATEGY_SUMMARY[strategy]}</p>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Button size="sm" onClick={togglePlay} disabled={reduceMotion}>
          <PlayIcon aria-hidden="true" />
          {playLabel}
        </Button>
        <Button size="sm" variant="outline" onClick={stepForward} disabled={atEnd}>
          <SkipForward aria-hidden="true" />
          Step
        </Button>
        <Button ref={resetButton} size="sm" variant="outline" onClick={reset}>
          <RotateCcw aria-hidden="true" />
          Reset
        </Button>
        <span className="text-muted-foreground">
          Step {stepIndex + 1} of {steps.length}
        </span>
      </div>
      {reduceMotion && <p className="mt-2 text-muted-foreground">Your system asks for less motion, so Play is off. Press Step to move on.</p>}

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <PodGroup title={names.v1} pods={_filter(step.pods, { version: 'v1' })} />
        <PodGroup title={names.v2} pods={_filter(step.pods, { version: 'v2' })} />
      </div>

      <div className="mt-4">
        <TrafficBar traffic={step.traffic} />
      </div>

      <div role="status" aria-live="polite" aria-atomic="true" className="mt-4 border-l-4 border-primary bg-background px-4 py-3 leading-snug">
        <p>{step.what}</p>
        <p className="mt-1.5 text-muted-foreground">
          <strong className="text-foreground">If you roll back now.</strong> {step.rollback}
        </p>
      </div>
    </WidgetPanel>
  );
}
