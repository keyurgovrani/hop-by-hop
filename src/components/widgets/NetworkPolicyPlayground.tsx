import { useId, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import _compact from 'lodash/compact';
import _filter from 'lodash/filter';
import _find from 'lodash/find';
import _includes from 'lodash/includes';
import _isEmpty from 'lodash/isEmpty';
import _map from 'lodash/map';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { cn } from '@/lib/utils';
import { WidgetPanel } from '@components/WidgetPanel';
import {
  buildPolicyManifest,
  evaluateCall,
  isolatingPolicies,
  NAMESPACES,
  PODS,
  PRESETS,
  type Direction,
  type Policy,
  type Pod,
  type SideDecision,
} from '@lib/networkPolicy';
import { ManifestView } from './shared/k8s/ManifestView';
import { Tip } from './shared/k8s/Tip';
import { useAnswerTransition } from './shared/k8s/useAnswerTransition';

const codeClass = 'font-mono text-[0.9em]';

const PODS_BY_NAMESPACE = _map(NAMESPACES, (namespace) => ({ namespace, pods: _filter(PODS, { namespace: namespace.name }) }));

const labelsOf = (pod: Pod) => _map(pod.labels, (value, key) => `${key}=${value}`).join(', ');

function PolicyNames({ names }: { names: string[] }) {
  return (
    <>
      {_map(names, (name, index) => (
        <span key={name}>
          {index > 0 && (index === names.length - 1 ? ' and ' : ', ')}
          <code className={codeClass}>{name}</code>
        </span>
      ))}
    </>
  );
}

interface PodPickerProps {
  title: string;
  /** The direction this picker shows on each pod: Egress for the caller, Ingress for the target. */
  direction: Direction;
  value: string;
  policies: Policy[];
  onChange: (name: string) => void;
}

function PodPicker({ title, direction, value, policies, onChange }: PodPickerProps) {
  const headingId = useId();
  return (
    <div>
      <h4 id={headingId} className="mb-2 font-semibold">
        {title}
      </h4>
      <ToggleGroup
        type="single"
        variant="outline"
        spacing={2}
        value={value}
        onValueChange={(next) => next && onChange(next)}
        aria-labelledby={headingId}
        className="w-full flex-col items-stretch"
      >
        {_map(PODS_BY_NAMESPACE, ({ namespace, pods }) => (
          <div key={namespace.name} className="rounded-md border border-dashed p-2">
            <p className="mb-2 break-all">
              Namespace <strong>{namespace.name}</strong>
            </p>
            <div className="grid gap-1.5">
              {_map(pods, (pod) => {
                const limited = !_isEmpty(isolatingPolicies({ policies, pod, direction }));
                return (
                  <ToggleGroupItem
                    key={pod.name}
                    value={pod.name}
                    aria-label={`${pod.name}, labels ${labelsOf(pod)}, ${direction.toLowerCase()} ${limited ? 'limited by a policy' : 'open'}`}
                    className="h-auto w-full flex-col items-stretch gap-0 py-1.5 text-left whitespace-normal data-[state=on]:bg-primary data-[state=on]:text-primary-foreground"
                  >
                    <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                      <span className="font-semibold">{pod.name}</span>
                      <span className="font-mono text-xs break-all opacity-85">{labelsOf(pod)}</span>
                    </span>
                    <span className="text-xs">
                      {direction.toLowerCase()} {limited ? 'limited by a policy' : 'open'}
                    </span>
                  </ToggleGroupItem>
                );
              })}
            </div>
          </div>
        ))}
      </ToggleGroup>
    </div>
  );
}

function SideText({ direction, decision, pod }: { direction: Direction; decision: SideDecision; pod: Pod }) {
  const { isolatedBy, allowedBy } = decision;
  if (_isEmpty(isolatedBy)) {
    return (
      <>
        No policy selects {pod.name} for {direction.toLowerCase()}, so this end allows everything.
      </>
    );
  }
  const selects = isolatedBy.length === 1 ? 'selects' : 'select';
  if (allowedBy) {
    return (
      <>
        <PolicyNames names={isolatedBy} /> {selects} {pod.name}. Rule {allowedBy.ruleNumber} of <code className={codeClass}>{allowedBy.policy}</code> allows the call.
      </>
    );
  }
  return (
    <>
      <PolicyNames names={isolatedBy} /> {selects} {pod.name}, and none of {isolatedBy.length === 1 ? 'its rules allow' : 'their rules allow'} the call.
    </>
  );
}

function SideLine({ direction, decision, pod }: { direction: Direction; decision: SideDecision; pod: Pod }) {
  return (
    <div className={cn('border-l-4 py-1 pl-3', decision.allowed ? 'border-border' : 'border-destructive')}>
      <dt className="font-semibold">{direction === 'Egress' ? `Leaving ${pod.name}` : `Arriving at ${pod.name}`}</dt>
      <dd className="mt-0.5">
        <SideText direction={direction} decision={decision} pod={pod} />
      </dd>
    </div>
  );
}

export default function NetworkPolicyPlayground() {
  const [enabledIds, setEnabledIds] = useState<string[]>(['default-deny-ingress']);
  const [sourceName, setSourceName] = useState('shop-web');
  const [targetName, setTargetName] = useState('shop-api');
  const [chosenTab, setChosenTab] = useState<string>();
  const transition = useAnswerTransition();
  const togglesTitleId = useId();

  const policies = _map(_filter(PRESETS, ({ id }) => _includes(enabledIds, id)), 'policy');
  const source = _find(PODS, { name: sourceName }) as Pod;
  const target = _find(PODS, { name: targetName }) as Pod;
  const verdict = evaluateCall({ policies, namespaces: NAMESPACES, source, target });

  const blockingSide = verdict.blockedAt === 'Egress' ? verdict.egress : verdict.ingress;
  const decidingNames = verdict.self ? [] : verdict.blockedAt ? blockingSide.isolatedBy : _compact([verdict.egress.allowedBy?.policy, verdict.ingress.allowedBy?.policy]);
  const policyNames = _map(policies, 'name');
  const activeTab = chosenTab && _includes(policyNames, chosenTab) ? chosenTab : (decidingNames[0] ?? policyNames[0]);
  const callText = `${source.name} calls ${target.name} on ${target.protocol} ${target.port}`;

  const pickPod = (setter: (name: string) => void) => (name: string) => {
    setter(name);
    setChosenTab(undefined);
  };

  return (
    <WidgetPanel title="Network policy playground" description="Turn policies on, then pick a pod to call from and a pod to call. The result says which policy decided.">
      <h4 className="font-semibold" id={togglesTitleId}>
        Policies in the shop namespace
      </h4>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Button variant={_isEmpty(enabledIds) ? 'default' : 'outline'} aria-pressed={_isEmpty(enabledIds)} onClick={() => setEnabledIds([])}>
          No policy
        </Button>
        <ToggleGroup
          type="multiple"
          variant="outline"
          spacing={2}
          value={enabledIds}
          onValueChange={setEnabledIds}
          aria-labelledby={togglesTitleId}
          className="flex-wrap"
        >
          {_map(PRESETS, ({ id, label }) => (
            <ToggleGroupItem key={id} value={id} className="data-[state=on]:bg-primary data-[state=on]:text-primary-foreground">
              {label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>
      <p className="mt-3 max-w-prose text-muted-foreground">
        Each pod shows whether a policy limits what it sends (<Tip term="egress" tip="Traffic leaving a pod." />) or what it accepts (
        <Tip term="ingress" tip="Traffic arriving at a pod." />
        ).
      </p>

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <PodPicker title="Call from" direction="Egress" value={sourceName} policies={policies} onChange={pickPod(setSourceName)} />
        <PodPicker title="Call to" direction="Ingress" value={targetName} policies={policies} onChange={pickPod(setTargetName)} />
      </div>

      <div role="status" aria-live="polite" className="mt-4 bg-background px-4 py-3">
        <AnimatePresence initial={false}>
          <motion.div key={`${callText}-${verdict.allowed}-${enabledIds.join()}`} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={transition}>
            <p className="flex flex-wrap items-center gap-2 leading-snug">
              <Badge variant={verdict.allowed ? 'default' : 'destructive'}>{verdict.allowed ? 'Allowed' : 'Blocked'}</Badge>
              <span className="font-semibold">{callText}.</span>
            </p>
            {verdict.self ? (
              <p className="mt-2">A pod can always reach itself, so no policy applies.</p>
            ) : (
              <>
                {verdict.blockedAt && (
                  <p className="mt-2">
                    Stopped at the {verdict.blockedAt.toLowerCase()} of {verdict.blockedAt === 'Egress' ? source.name : target.name}.
                  </p>
                )}
                <dl className="mt-2 grid gap-2">
                  <SideLine direction="Egress" decision={verdict.egress} pod={source} />
                  <SideLine direction="Ingress" decision={verdict.ingress} pod={target} />
                </dl>
              </>
            )}
          </motion.div>
        </AnimatePresence>
      </div>
      <p className="mt-2 max-w-prose text-muted-foreground">
        Policies add up. A call goes through when some rule on each end allows it. A pod that no policy selects accepts everything.
      </p>

      <h4 className="mt-6 font-semibold">Manifest</h4>
      {_isEmpty(policies) ? (
        <p className="mt-1 text-muted-foreground">No policy is on, so nothing limits any call. Turn one on to see its manifest.</p>
      ) : (
        <Tabs value={activeTab} onValueChange={setChosenTab} className="mt-2">
          <TabsList className="h-auto max-w-full flex-wrap justify-start">
            {_map(policies, (policy) => (
              <TabsTrigger key={policy.name} value={policy.name} className="h-auto min-h-8 flex-none">
                {policy.name}
              </TabsTrigger>
            ))}
          </TabsList>
          {_map(policies, (policy) => (
            <TabsContent key={policy.name} value={policy.name}>
              <p className="mb-2">{_includes(decidingNames, policy.name) ? 'This policy decided the call.' : 'This policy did not decide the call.'}</p>
              <ManifestView fileName={`${policy.name}.yaml`} yaml={buildPolicyManifest({ policy })} />
            </TabsContent>
          ))}
        </Tabs>
      )}
    </WidgetPanel>
  );
}
