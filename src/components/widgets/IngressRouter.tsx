import { useId, useRef, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { motion } from 'motion/react';
import _findIndex from 'lodash/findIndex';
import _includes from 'lodash/includes';
import _keys from 'lodash/keys';
import _map from 'lodash/map';
import _without from 'lodash/without';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { WidgetPanel } from '@components/WidgetPanel';
import {
  buildIngressManifest,
  matchIngress,
  parseRequestUrl,
  SERVICE_PORTS,
  validateRule,
  type IngressMatch,
  type IngressRule,
  type ParsedRequest,
  type PathType,
  type RuleReason,
  type ServiceName,
} from '@lib/ingressMatch';
import { ManifestView } from './shared/k8s/ManifestView';
import { useAnswerTransition } from './shared/k8s/useAnswerTransition';

const STARTER_RULES: IngressRule[] = [
  { id: 'rule-1', host: 'shop.example.com', path: '/', pathType: 'Prefix', service: 'shop-web' },
  { id: 'rule-2', host: 'shop.example.com', path: '/api', pathType: 'Prefix', service: 'shop-api' },
  { id: 'rule-3', host: 'shop.example.com', path: '/checkout', pathType: 'Exact', service: 'checkout' },
  { id: 'rule-4', host: '*.example.com', path: '/', pathType: 'Prefix', service: 'status-page' },
];

const URL_PROBLEMS = {
  empty: 'Type a URL, such as shop.example.com/api.',
  'no-host': 'Start with a host name, such as shop.example.com/api.',
  invalid: 'That is not a URL this widget can read. Try shop.example.com/api.',
};

const PATH_TYPES: PathType[] = ['Exact', 'Prefix'];
const SERVICE_NAMES = _keys(SERVICE_PORTS) as ServiceName[];

function describeMatch({ match, request, rules }: { match: IngressMatch; request: Extract<ParsedRequest, { ok: true }>; rules: IngressRule[] }) {
  const { backend } = match;
  const target = `${backend.service} on port ${backend.port}`;
  if (match.outcome === 'default') {
    const detail =
      match.reason === 'no-host' ? `No rule matches the host ${request.host}.` : `The rules for the host ${request.host} do not match the path ${request.path}.`;
    return { headline: `Goes to the default backend, ${target}.`, detail };
  }
  const { winner, matched } = match;
  const [, runnerUp] = matched;
  const numberOf = (rule: IngressRule) => _findIndex(rules, { id: rule.id }) + 1;
  const pair = runnerUp && `Rules ${numberOf(winner)} and ${numberOf(runnerUp)}`;
  const details: Record<RuleReason, string> = {
    'only-match': `Rule ${numberOf(winner)} is the only rule that matches.`,
    'longest-path': `${pair} both match. The longest path wins, and ${winner.path} is longer than ${runnerUp?.path}.`,
    'exact-over-prefix': `${pair} match the same path, ignoring a trailing slash. Exact beats Prefix.`,
    tie: `${pair} match in exactly the same way. This widget takes the first. A real controller may choose differently, so change one of them.`,
  };
  return { headline: `Goes to ${target}.`, detail: details[match.reason] };
}

interface RuleRowProps {
  rule: IngressRule;
  number: number;
  status: 'winner' | 'loser' | 'none';
  /** Shared by every row, so the bar slides to whichever row wins. Unique per widget. */
  markerId: string;
  autoFocus: boolean;
  onChange: (patch: Partial<IngressRule>) => void;
  onRemove: () => void;
}

function RuleRow({ rule, number, status, markerId, autoFocus, onChange, onRemove }: RuleRowProps) {
  const rowId = useId();
  const transition = useAnswerTransition();
  const problems = validateRule(rule);
  const fieldClass = 'min-w-0';
  const labelClass = 'mb-1 text-muted-foreground md:sr-only';
  return (
    <li className="relative border-b py-3 pl-4 last:border-b-0">
      {status === 'winner' && <motion.span layoutId={markerId} transition={transition} className="absolute inset-y-0 left-0 w-1 bg-primary" aria-hidden="true" />}
      <fieldset aria-label={`Rule ${number}`} className="grid min-w-0 gap-2 md:grid-cols-[1.5rem_minmax(0,1.5fr)_minmax(0,1fr)_7rem_9rem_auto] md:items-start">
        <span className="hidden pt-2 font-semibold md:block" aria-hidden="true">
          {number}
        </span>
        <div className={fieldClass}>
          <Label htmlFor={`${rowId}-host`} className={labelClass}>
            Rule {number} host
          </Label>
          <Input
            id={`${rowId}-host`}
            value={rule.host}
            placeholder="any host"
            autoFocus={autoFocus}
            spellCheck={false}
            autoComplete="off"
            autoCapitalize="none"
            aria-invalid={problems.host}
            aria-describedby={problems.host ? `${rowId}-host-problem` : undefined}
            onChange={(event) => onChange({ host: event.target.value })}
          />
        </div>
        <div className={fieldClass}>
          <Label htmlFor={`${rowId}-path`} className={labelClass}>
            Rule {number} path
          </Label>
          <Input
            id={`${rowId}-path`}
            value={rule.path}
            placeholder="/path"
            spellCheck={false}
            autoComplete="off"
            autoCapitalize="none"
            aria-invalid={problems.path}
            aria-describedby={problems.path ? `${rowId}-path-problem` : undefined}
            onChange={(event) => onChange({ path: event.target.value })}
          />
        </div>
        <div className={fieldClass}>
          <Label htmlFor={`${rowId}-type`} className={labelClass}>
            Rule {number} path type
          </Label>
          <Select value={rule.pathType} onValueChange={(pathType) => onChange({ pathType: pathType as PathType })}>
            <SelectTrigger id={`${rowId}-type`} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {_map(PATH_TYPES, (pathType) => (
                <SelectItem key={pathType} value={pathType}>
                  {pathType}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className={fieldClass}>
          <Label htmlFor={`${rowId}-service`} className={labelClass}>
            Rule {number} Service
          </Label>
          <Select value={rule.service} onValueChange={(service) => onChange({ service: service as ServiceName })}>
            <SelectTrigger id={`${rowId}-service`} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {_map(SERVICE_NAMES, (service) => (
                <SelectItem key={service} value={service}>
                  {service}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Button variant="ghost" size="icon" onClick={onRemove} aria-label={`Remove rule ${number}`} className="justify-self-end">
          <Trash2 aria-hidden="true" />
        </Button>
      </fieldset>
      {problems.host && (
        <p id={`${rowId}-host-problem`} className="mt-1 text-destructive">
          Rule {number} is skipped. A host is a name like shop.example.com or *.example.com, not an IP address.
        </p>
      )}
      {problems.path && (
        <p id={`${rowId}-path-problem`} className="mt-1 text-destructive">
          Rule {number} is skipped. A path starts with a slash and has no //, /./ or /../ in it.
        </p>
      )}
      {status !== 'none' && (
        <Badge variant={status === 'winner' ? 'default' : 'outline'} className="mt-2">
          {status === 'winner' ? 'Gets the request' : 'Also matches, but loses'}
        </Badge>
      )}
    </li>
  );
}

export default function IngressRouter() {
  const baseId = useId();
  const urlId = `${baseId}-url`;
  const resultId = `${baseId}-result`;
  const nextId = useRef(STARTER_RULES.length);
  const [rules, setRules] = useState<IngressRule[]>(STARTER_RULES);
  const [url, setUrl] = useState('shop.example.com/api/orders');
  // A new row takes focus. After a removal the focused button is gone, so focus moves to the heading.
  const [addedId, setAddedId] = useState('');
  const rulesHeading = useRef<HTMLHeadingElement>(null);

  const request = parseRequestUrl(url);
  const match = request.ok ? matchIngress({ rules, host: request.host, path: request.path }) : undefined;
  const result = request.ok && match ? describeMatch({ match, request, rules }) : undefined;
  const matchedIds = _map(match?.matched, 'id');

  const updateRule = ({ id, patch }: { id: string; patch: Partial<IngressRule> }) => setRules(_map(rules, (rule) => (rule.id === id ? { ...rule, ...patch } : rule)));
  const addRule = () => {
    nextId.current += 1;
    const id = `rule-${nextId.current}`;
    setAddedId(id);
    setRules([...rules, { id, host: '', path: '/', pathType: 'Prefix', service: 'shop-web' }]);
  };
  const removeRule = (rule: IngressRule) => {
    setRules(_without(rules, rule));
    rulesHeading.current?.focus();
  };

  return (
    <WidgetPanel title="Ingress router" description="Edit the rules, then type a URL to see which rule and Service get the request.">
      <div>
        <Label htmlFor={urlId} className="mb-1">
          Request URL
        </Label>
        <Input
          id={urlId}
          value={url}
          spellCheck={false}
          autoComplete="off"
          autoCapitalize="none"
          aria-invalid={!request.ok}
          aria-describedby={resultId}
          onChange={(event) => setUrl(event.target.value)}
          className="font-mono"
        />
      </div>

      <div id={resultId} role="status" aria-live="polite" className={cn('mt-3 border-l-4 bg-background px-4 py-3 leading-snug', request.ok ? 'border-primary' : 'border-destructive')}>
        {result ? (
          <>
            <p className="font-semibold">{result.headline}</p>
            <p className="mt-1">{result.detail}</p>
          </>
        ) : (
          <p>{request.ok ? '' : URL_PROBLEMS[request.problem]}</p>
        )}
      </div>

      <h4 ref={rulesHeading} tabIndex={-1} className="mt-6 font-semibold">
        Rules
      </h4>
      <div className="mt-1 hidden gap-2 border-b pb-1 pl-4 text-muted-foreground md:grid md:grid-cols-[1.5rem_minmax(0,1.5fr)_minmax(0,1fr)_7rem_9rem_auto]" aria-hidden="true">
        <span />
        <span>Host</span>
        <span>Path</span>
        <span>Path type</span>
        <span>Service</span>
        <span className="w-9" />
      </div>
      {rules.length === 0 ? (
        <p className="py-3 text-muted-foreground">No rules. Every request goes to the default backend.</p>
      ) : (
        <ul className="list-none">
          {_map(rules, (rule, index) => (
            <RuleRow
              key={rule.id}
              rule={rule}
              number={index + 1}
              markerId={`${baseId}-match`}
              status={match?.winner?.id === rule.id ? 'winner' : _includes(matchedIds, rule.id) ? 'loser' : 'none'}
              onChange={(patch) => updateRule({ id: rule.id, patch })}
              autoFocus={rule.id === addedId}
              onRemove={() => removeRule(rule)}
            />
          ))}
        </ul>
      )}
      <Button variant="outline" size="sm" onClick={addRule} className="mt-3">
        <Plus aria-hidden="true" />
        Add rule
      </Button>
      <p className="mt-3 max-w-prose text-muted-foreground">
        Kubernetes does not rank hosts against each other. This widget tries an exact host first, then a wildcard host, then rules with no host. It matches paths inside that group only.
      </p>

      <ManifestView className="mt-4" fileName="shop-ingress.yaml" yaml={buildIngressManifest({ rules })} />
      <p className="mt-2 max-w-prose text-muted-foreground">Most controllers set the default backend themselves, so a real manifest often leaves it out.</p>
    </WidgetPanel>
  );
}
