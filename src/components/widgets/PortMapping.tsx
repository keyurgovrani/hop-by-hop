import { useId, useState } from 'react';
import { Send } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import _compact from 'lodash/compact';
import _map from 'lodash/map';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';
import { WidgetPanel } from '@components/WidgetPanel';
import { ANY_PORT, NODE_PORT, traceDocker, traceService, type PortLimits, type PortParse, type PortProblem, type Trace } from '@lib/portMapping';
import { buildServiceManifest } from '@lib/serviceTypes';
import { ManifestView } from './shared/k8s/ManifestView';
import { usePortFields } from './shared/k8s/usePortFields';

const PROBLEM_TEXT: Record<PortProblem, (limits: PortLimits) => string> = {
  empty: () => 'Type a port number.',
  'not-a-number': () => 'Use digits only.',
  'out-of-range': ({ min, max }) => `Use a whole number from ${min} to ${max}.`,
};

const problemOf = (parse: PortParse) => (parse.ok ? undefined : parse.problem);

interface PortFieldProps {
  label: string;
  hint: string;
  text: string;
  parse: PortParse;
  limits: PortLimits;
  onChange: (text: string) => void;
}

function PortField({ label, hint, text, parse, limits, onChange }: PortFieldProps) {
  const id = useId();
  const problem = problemOf(parse);
  return (
    <div className="min-w-0">
      <Label htmlFor={id} className="mb-1">
        {label}
      </Label>
      <Input
        id={id}
        value={text}
        inputMode="numeric"
        autoComplete="off"
        aria-invalid={!!problem}
        aria-describedby={`${id}-note`}
        onChange={(event) => onChange(event.target.value)}
        className="font-mono"
      />
      <p id={`${id}-note`} className={cn('mt-1', problem ? 'text-destructive' : 'text-muted-foreground')}>
        {problem ? PROBLEM_TEXT[problem](limits) : hint}
      </p>
    </div>
  );
}

function TraceList({ trace, stale, sendCount }: { trace: Trace; stale: boolean; sendCount: number }) {
  const reduceMotion = useReducedMotion();
  const lastIndex = trace.hops.length - 1;
  return (
    <ol className={cn('list-none', stale && 'opacity-50')} aria-label="Path of one request">
      {_map(trace.hops, (hop, index) => {
        const fails = index === lastIndex && !trace.reaches;
        return (
          // The key restarts the fade-in each time the reader sends a request. Nothing moves before that.
          <motion.li
            key={`${sendCount}-${hop.id}`}
            initial={sendCount > 0 ? { opacity: 0.2 } : false}
            animate={{ opacity: 1 }}
            transition={reduceMotion ? { duration: 0 } : { duration: 0.3, delay: index * 0.4 }}
            className="relative pb-4 pl-11 last:pb-0"
          >
            <span
              aria-hidden="true"
              className={cn('absolute top-0 left-0 grid size-7 place-items-center rounded-full border-2 bg-card font-semibold', fails ? 'border-destructive' : 'border-primary')}
            >
              {index + 1}
            </span>
            {index < lastIndex && <span aria-hidden="true" className="absolute top-8 bottom-0 left-3.5 w-0.5 -translate-x-1/2 bg-primary" />}
            <p className="flex flex-wrap items-center gap-2 font-semibold">
              {hop.place}
              <Badge variant={fails ? 'destructive' : 'outline'}>
                {hop.usesName} {hop.number}
              </Badge>
            </p>
            <p className="mt-0.5 max-w-prose">{hop.says}</p>
          </motion.li>
        );
      })}
    </ol>
  );
}

// Each tab owns its send count, so opening a tab never replays the animation.
function TraceSection({ trace, valid }: { trace: Trace; valid: boolean }) {
  const [sendCount, setSendCount] = useState(0);
  const outcome = trace.reaches ? 'The request reaches the app.' : 'The request fails at the app.';
  return (
    <div className="mt-4">
      <div className="flex flex-wrap items-center gap-3">
        <Button size="sm" onClick={() => setSendCount(sendCount + 1)}>
          <Send aria-hidden="true" />
          Send a request
        </Button>
        <p role="status" aria-live="polite" className={cn('font-semibold', !valid && 'text-destructive')}>
          {valid ? outcome : 'Fix the port marked in red. Its step still shows the last valid number.'}
        </p>
      </div>
      <div className="mt-4">
        <TraceList trace={trace} stale={!valid} sendCount={sendCount} />
      </div>
    </div>
  );
}

export default function PortMapping() {
  const docker = usePortFields({ initial: { hostPort: 8080, containerPort: 80, appPort: 80 }, limits: { hostPort: ANY_PORT, containerPort: ANY_PORT, appPort: ANY_PORT } });
  const service = usePortFields({
    initial: { nodePort: 30080, port: 80, targetPort: 8080, appPort: 8080 },
    limits: { nodePort: NODE_PORT, port: ANY_PORT, targetPort: ANY_PORT, appPort: ANY_PORT },
  });

  const dockerErrorId = useId();
  const dockerProblems = _compact([
    docker.parsed.hostPort.ok ? undefined : (['hostPort', 'Host port', docker.parsed.hostPort] as const),
    docker.parsed.containerPort.ok ? undefined : (['containerPort', 'Container port', docker.parsed.containerPort] as const),
  ]);

  return (
    <WidgetPanel title="Port mapping" description="Edit the port numbers and follow one request to the container. Each step names the number it uses.">
      <Tabs defaultValue="docker">
        <TabsList>
          <TabsTrigger value="docker">Docker</TabsTrigger>
          <TabsTrigger value="kubernetes">Kubernetes</TabsTrigger>
        </TabsList>

        <TabsContent value="docker" className="mt-2">
          <p className="mb-2 text-muted-foreground">Change the two numbers in the command. The host port is the one you type in the browser.</p>
          <div className="flex flex-wrap items-center gap-2 rounded-md border bg-background p-3 font-mono">
            <span>docker run -p</span>
            <span className="inline-flex items-center gap-2">
              <Input
                aria-label="Host port"
                value={docker.texts.hostPort}
                inputMode="numeric"
                autoComplete="off"
                aria-invalid={!docker.parsed.hostPort.ok}
                aria-describedby={docker.parsed.hostPort.ok ? undefined : `${dockerErrorId}-hostPort`}
                onChange={(event) => docker.setText({ key: 'hostPort', text: event.target.value })}
                className="w-24"
              />
              <span aria-hidden="true">:</span>
              <Input
                aria-label="Container port"
                value={docker.texts.containerPort}
                inputMode="numeric"
                autoComplete="off"
                aria-invalid={!docker.parsed.containerPort.ok}
                aria-describedby={docker.parsed.containerPort.ok ? undefined : `${dockerErrorId}-containerPort`}
                onChange={(event) => docker.setText({ key: 'containerPort', text: event.target.value })}
                className="w-24"
              />
            </span>
            <span>shop-web</span>
          </div>
          {_map(dockerProblems, ([key, name, parse]) => (
            <p key={key} id={`${dockerErrorId}-${key}`} className="mt-1 text-destructive">
              {name}: {PROBLEM_TEXT[problemOf(parse)!](ANY_PORT)}
            </p>
          ))}
          <div className="mt-3 max-w-xs">
            <PortField
              label="The app in the container listens on port"
              hint="Set by the app, not by Docker."
              text={docker.texts.appPort}
              parse={docker.parsed.appPort}
              limits={ANY_PORT}
              onChange={(text) => docker.setText({ key: 'appPort', text })}
            />
          </div>
          <TraceSection trace={traceDocker(docker.numbers)} valid={docker.valid} />
        </TabsContent>

        <TabsContent value="kubernetes" className="mt-2">
          <p className="mb-2 text-muted-foreground">Change the three numbers in the Service. The nodePort is the one a client outside the cluster calls.</p>
          <div className="grid gap-3 sm:grid-cols-3">
            <PortField
              label="nodePort"
              hint="30000 to 32767, on every node."
              text={service.texts.nodePort}
              parse={service.parsed.nodePort}
              limits={NODE_PORT}
              onChange={(text) => service.setText({ key: 'nodePort', text })}
            />
            <PortField
              label="port"
              hint="Where the Service listens."
              text={service.texts.port}
              parse={service.parsed.port}
              limits={ANY_PORT}
              onChange={(text) => service.setText({ key: 'port', text })}
            />
            <PortField
              label="targetPort"
              hint="Where the pod listens."
              text={service.texts.targetPort}
              parse={service.parsed.targetPort}
              limits={ANY_PORT}
              onChange={(text) => service.setText({ key: 'targetPort', text })}
            />
          </div>
          <div className="mt-3 max-w-xs">
            <PortField
              label="The app in the pod listens on port"
              hint="Set by the app, not by Kubernetes."
              text={service.texts.appPort}
              parse={service.parsed.appPort}
              limits={ANY_PORT}
              onChange={(text) => service.setText({ key: 'appPort', text })}
            />
          </div>
          <TraceSection trace={traceService(service.numbers)} valid={service.valid} />
          <ManifestView
            className="mt-4"
            fileName="shop-api-service.yaml"
            yaml={buildServiceManifest({
              type: 'NodePort',
              service: { name: 'shop-api', nodePort: service.numbers.nodePort, port: service.numbers.port, targetPort: service.numbers.targetPort },
            })}
          />
        </TabsContent>
      </Tabs>
    </WidgetPanel>
  );
}
