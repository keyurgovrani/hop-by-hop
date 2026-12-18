import { useEffect, useId, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowDown, ArrowUp, Plus, RotateCcw, Send, X } from 'lucide-react';
import _map from 'lodash/map';
import _reject from 'lodash/reject';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { cn } from '@/lib/utils';
import { WidgetPanel } from '@components/WidgetPanel';
import {
  PRESETS,
  buildPacket,
  describePacket,
  explainExchange,
  isDefaultDeny,
  moveRule,
  newRule,
  rowOutcomes,
  sendPacket,
  validateRule,
  type Action,
  type Direction,
  type Packet,
  type PacketProtocol,
  type PresetId,
  type Rule,
  type RuleProtocol,
} from '@lib/net/firewall';
import { NetMotion, useTransition } from './shared/net/motion';
import { SELECTED_ITEM } from './shared/net/styles';
import { Tip } from './shared/net/Tip';
import { VerdictBadge } from './shared/net/VerdictBadge';

interface PacketForm {
  direction: Direction;
  protocol: PacketProtocol;
  port: string;
  address: string;
}

const INITIAL_FORM: PacketForm = { direction: 'inbound', protocol: 'tcp', port: '443', address: '192.0.2.50' };

// Columns of one rule on a wide screen. A narrow screen stacks the fields two to a line.
const RULE_COLUMNS = '@min-[46rem]:grid-cols-[1.25rem_5.5rem_7.25rem_5rem_7.5rem_minmax(8.5rem,1fr)_auto]';

const addressLabel = (direction: Direction) => (direction === 'inbound' ? 'Source address' : 'Destination address');

function Cell({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn('min-w-0', className)}>
      <span aria-hidden="true" className="mb-1 block text-xs text-muted-foreground @min-[46rem]:hidden">
        {label}
      </span>
      {children}
    </div>
  );
}

interface RuleRowProps {
  rule: Rule;
  number: number;
  baseId: string;
  count: number;
  role: 'request' | 'reply' | null;
  checked: boolean;
  sentSomething: boolean;
  animationKey: number;
  onChange: (patch: Partial<Rule>) => void;
  onMove: (offset: number) => void;
  onRemove: () => void;
}

function RuleRow({ rule, number, baseId, count, role, checked, sentSomething, animationKey, onChange, onMove, onRemove }: RuleRowProps) {
  const transition = useTransition();
  const problems = validateRule(rule);
  const hasProblem = problems.ports !== null || problems.cidr !== null;
  const usesPorts = rule.protocol === 'tcp' || rule.protocol === 'udp';
  const name = `Rule ${number}`;
  const decided = role !== null;
  // The deciding rule gets a coloured left edge and a word, so the result never rests on colour alone.
  const status = !sentSomething ? null : decided ? (role === 'request' ? 'Request matched here' : 'Reply matched here') : checked ? 'No match' : 'Not reached';

  return (
    <motion.li
      layout="position"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={transition()}
      className={cn(
        'rounded-sm border border-l-4 bg-background p-2',
        decided && rule.action === 'allow' && 'border-primary bg-accent',
        decided && rule.action === 'deny' && 'border-destructive',
      )}
    >
      <div className={cn('grid grid-cols-2 items-end gap-2 @min-[46rem]:items-center', RULE_COLUMNS)}>
        <span className="col-span-2 text-sm font-semibold @min-[46rem]:col-span-1">
          <span className="@min-[46rem]:hidden">{name}</span>
          <span aria-hidden="true" className="hidden @min-[46rem]:inline">
            {number}
          </span>
        </span>
        <Cell label="Action">
          <Select value={rule.action} onValueChange={(value) => onChange({ action: value as Action })}>
            <SelectTrigger size="sm" className="w-full" aria-label={`${name} action`}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="allow">Allow</SelectItem>
              <SelectItem value="deny">Deny</SelectItem>
            </SelectContent>
          </Select>
        </Cell>
        <Cell label="Direction">
          <Select value={rule.direction} onValueChange={(value) => onChange({ direction: value as Direction })}>
            <SelectTrigger size="sm" className="w-full" aria-label={`${name} direction`}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="inbound">Inbound</SelectItem>
              <SelectItem value="outbound">Outbound</SelectItem>
            </SelectContent>
          </Select>
        </Cell>
        <Cell label="Protocol">
          <Select value={rule.protocol} onValueChange={(value) => onChange({ protocol: value as RuleProtocol })}>
            <SelectTrigger size="sm" className="w-full" aria-label={`${name} protocol`}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="tcp">TCP</SelectItem>
              <SelectItem value="udp">UDP</SelectItem>
              <SelectItem value="icmp">ICMP</SelectItem>
              <SelectItem value="any">Any</SelectItem>
            </SelectContent>
          </Select>
        </Cell>
        <Cell label="Port">
          <Input
            value={usesPorts ? rule.ports : rule.protocol === 'icmp' ? 'n/a' : 'all'}
            onChange={(event) => onChange({ ports: event.target.value })}
            disabled={!usesPorts}
            aria-label={`${name} port or port range`}
            aria-invalid={problems.ports !== null}
            aria-describedby={problems.ports ? `${baseId}-${rule.id}-ports-error` : undefined}
            spellCheck={false}
            autoComplete="off"
            className="h-8 font-mono @min-[46rem]:text-sm"
          />
        </Cell>
        <Cell label={rule.direction === 'inbound' ? 'Source range' : 'Destination range'} className="col-span-2 @min-[46rem]:col-span-1">
          <Input
            value={rule.cidr}
            onChange={(event) => onChange({ cidr: event.target.value })}
            aria-label={`${name} ${rule.direction === 'inbound' ? 'source' : 'destination'} range`}
            aria-invalid={problems.cidr !== null}
            aria-describedby={problems.cidr ? `${baseId}-${rule.id}-cidr-error` : undefined}
            spellCheck={false}
            autoComplete="off"
            className="h-8 font-mono @min-[46rem]:text-sm"
          />
        </Cell>
        <div className="col-span-2 flex justify-end gap-1 @min-[46rem]:col-span-1">
          <Button
            id={`${baseId}-${rule.id}-up`}
            variant="ghost"
            size="icon-sm"
            aria-label={`Move ${name.toLowerCase()} up`}
            aria-disabled={number === 1}
            className="aria-disabled:opacity-40"
            onClick={() => number > 1 && onMove(-1)}
          >
            <ArrowUp aria-hidden="true" />
          </Button>
          <Button
            id={`${baseId}-${rule.id}-down`}
            variant="ghost"
            size="icon-sm"
            aria-label={`Move ${name.toLowerCase()} down`}
            aria-disabled={number === count}
            className="aria-disabled:opacity-40"
            onClick={() => number < count && onMove(1)}
          >
            <ArrowDown aria-hidden="true" />
          </Button>
          <Button variant="ghost" size="icon-sm" aria-label={`Remove ${name.toLowerCase()}`} onClick={onRemove}>
            <X aria-hidden="true" />
          </Button>
        </div>
      </div>
      {(hasProblem || status) && (
        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm @min-[46rem]:pl-7">
          {problems.ports && (
            <p id={`${baseId}-${rule.id}-ports-error`} className="text-destructive">
              {problems.ports.message}
            </p>
          )}
          {problems.cidr && (
            <p id={`${baseId}-${rule.id}-cidr-error`} className="text-destructive">
              {problems.cidr.message}
            </p>
          )}
          {hasProblem && <p className="text-muted-foreground">This rule is skipped until you fix it.</p>}
          {status && (
            <motion.span
              key={`${animationKey}-${status}`}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={transition({ delay: number * 0.07 })}
              className={cn(decided ? 'font-semibold' : 'text-muted-foreground')}
            >
              {status}
              {decided && (rule.action === 'allow' ? '. Allowed.' : '. Denied.')}
            </motion.span>
          )}
        </div>
      )}
    </motion.li>
  );
}

export default function FirewallSimulator() {
  const baseId = useId();
  const transition = useTransition();
  const [presetId, setPresetId] = useState<PresetId>('stateful');
  const [rules, setRules] = useState<Rule[]>(PRESETS.stateful.rules);
  const [form, setForm] = useState<PacketForm>(INITIAL_FORM);
  const [sent, setSent] = useState<{ packet: Packet; count: number } | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const refocus = useRef<{ id: string; control: 'up' | 'down' } | null>(null);

  const preset = PRESETS[presetId];
  const exchange = sent ? sendPacket({ rules, packet: sent.packet, stateful: preset.stateful }) : null;
  const outcomes = exchange ? rowOutcomes({ rules, exchange }) : null;
  const explanation = exchange ? explainExchange({ rules, exchange }) : null;
  const defaultDecided = exchange !== null && (isDefaultDeny(exchange.request) || (exchange.reply !== null && isDefaultDeny(exchange.reply.decision)));

  // Moving a row re-inserts its node, which drops focus. Put it back on the button the reader used.
  useEffect(() => {
    if (!refocus.current) return;
    document.getElementById(`${baseId}-${refocus.current.id}-${refocus.current.control}`)?.focus();
    refocus.current = null;
  }, [rules, baseId]);

  const choosePreset = (next: PresetId) => {
    setPresetId(next);
    setRules(PRESETS[next].rules);
  };

  const updateRule = (id: string, patch: Partial<Rule>) => setRules((current) => _map(current, (rule) => (rule.id === id ? { ...rule, ...patch } : rule)));

  const send = () => {
    const built = buildPacket(form);
    setFormError(built.ok ? null : built.error.message);
    if (built.ok) setSent({ packet: built.value, count: (sent?.count ?? 0) + 1 });
  };

  return (
    <WidgetPanel title="Firewall simulator" description="Edit the rules, then send a packet. Rules are read from the top, and the first match decides.">
      <NetMotion>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <ToggleGroup
            type="single"
            variant="outline"
            value={presetId}
            onValueChange={(next) => next && choosePreset(next as PresetId)}
            aria-label="Firewall preset"
          >
            <ToggleGroupItem value="stateful" className={SELECTED_ITEM}>
              Stateful
            </ToggleGroupItem>
            <ToggleGroupItem value="stateless" className={SELECTED_ITEM}>
              Stateless
            </ToggleGroupItem>
          </ToggleGroup>
          <Button variant="outline" size="sm" onClick={() => choosePreset(presetId)}>
            <RotateCcw aria-hidden="true" />
            Reset rules
          </Button>
        </div>
        <p className="mt-2 text-muted-foreground">{preset.blurb}</p>

        <div className="mt-4">
          <div className={cn('mb-1 hidden gap-2 pr-2 pl-3 text-sm text-muted-foreground @min-[46rem]:grid', RULE_COLUMNS)}>
            <span>#</span>
            <span>Action</span>
            <span>Direction</span>
            <span>Protocol</span>
            <span>Port</span>
            <span>
              <Tip tip="The source range for an inbound rule and the destination range for an outbound rule.">Address</Tip>
            </span>
            <span className="w-24" />
          </div>
          <ol className="grid list-none gap-2" aria-label="Firewall rules, read from the top">
            <AnimatePresence initial={false}>
              {_map(rules, (rule, index) => (
                <RuleRow
                  key={rule.id}
                  rule={rule}
                  number={index + 1}
                  baseId={baseId}
                  count={rules.length}
                  role={outcomes?.[index].role ?? null}
                  checked={outcomes?.[index].checked ?? false}
                  sentSomething={outcomes !== null}
                  animationKey={sent?.count ?? 0}
                  onChange={(patch) => updateRule(rule.id, patch)}
                  onMove={(offset) => {
                    refocus.current = { id: rule.id, control: offset < 0 ? 'up' : 'down' };
                    setRules(moveRule({ rules, id: rule.id, offset }));
                  }}
                  onRemove={() => {
                    setRules(_reject(rules, { id: rule.id }));
                    addButton.current?.focus();
                  }}
                />
              ))}
            </AnimatePresence>
            <li
              className={cn(
                'rounded-sm border border-l-4 border-dashed bg-background p-2 text-sm',
                defaultDecided && 'border-solid border-destructive',
              )}
            >
              <span className="font-semibold">Default deny.</span> A packet that no rule matches is dropped.
              {defaultDecided && <strong className="ml-2">This packet landed here.</strong>}
            </li>
          </ol>
          <Button
            ref={addButton}
            variant="outline"
            size="sm"
            className="mt-2"
            onClick={() => setRules([...rules, newRule({ rules })])}
          >
            <Plus aria-hidden="true" />
            Add rule
          </Button>
        </div>

        <div className="mt-6 border-t pt-4">
          <h4 className="mb-2 text-base font-bold">Send a test packet</h4>
          <form
            className="grid grid-cols-2 items-end gap-3 @min-[46rem]:grid-cols-[8rem_7rem_7rem_minmax(8.5rem,1fr)_auto]"
            onSubmit={(event) => {
              event.preventDefault();
              send();
            }}
          >
            <div>
              <Label htmlFor={`${baseId}-direction`} className="mb-1.5">
                Direction
              </Label>
              <Select value={form.direction} onValueChange={(value) => setForm({ ...form, direction: value as Direction })}>
                <SelectTrigger id={`${baseId}-direction`} className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="inbound">Inbound</SelectItem>
                  <SelectItem value="outbound">Outbound</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor={`${baseId}-protocol`} className="mb-1.5">
                Protocol
              </Label>
              <Select value={form.protocol} onValueChange={(value) => setForm({ ...form, protocol: value as PacketProtocol })}>
                <SelectTrigger id={`${baseId}-protocol`} className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="tcp">TCP</SelectItem>
                  <SelectItem value="udp">UDP</SelectItem>
                  <SelectItem value="icmp">ICMP</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor={`${baseId}-port`} className="mb-1.5">
                Port
              </Label>
              <Input
                id={`${baseId}-port`}
                value={form.protocol === 'icmp' ? 'n/a' : form.port}
                disabled={form.protocol === 'icmp'}
                onChange={(event) => setForm({ ...form, port: event.target.value })}
                spellCheck={false}
                autoComplete="off"
                className="font-mono"
              />
            </div>
            <div className="col-span-2 @min-[46rem]:col-span-1">
              <Label htmlFor={`${baseId}-address`} className="mb-1.5">
                {addressLabel(form.direction)}
              </Label>
              <Input
                id={`${baseId}-address`}
                value={form.address}
                onChange={(event) => setForm({ ...form, address: event.target.value })}
                aria-invalid={formError !== null}
                aria-describedby={formError ? `${baseId}-form-error` : undefined}
                spellCheck={false}
                autoComplete="off"
                className="font-mono"
              />
            </div>
            <Button type="submit" className="col-span-2 @min-[46rem]:col-span-1">
              <Send aria-hidden="true" />
              Send packet
            </Button>
          </form>
          {formError && (
            <p id={`${baseId}-form-error`} className="mt-2 text-sm text-destructive">
              {formError}
            </p>
          )}
        </div>

        <div role="status" aria-live="polite" className="mt-4 min-h-24">
          {sent && exchange && explanation ? (
            <motion.div key={`${sent.count}-${explanation.request}-${explanation.reply}`} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={transition()}>
              <p className="mb-2 text-sm text-muted-foreground">{describePacket(sent.packet)}</p>
              <ul className="grid gap-2">
                <li className="flex flex-wrap items-start gap-2 leading-snug">
                  <VerdictBadge allowed={exchange.request.action === 'allow'}>Request {exchange.request.action === 'allow' ? 'allowed' : 'denied'}</VerdictBadge>
                  <span className="min-w-0 flex-1 basis-60">{explanation.request}</span>
                </li>
                {exchange.reply && explanation.reply && (
                  <li className="flex flex-wrap items-start gap-2 leading-snug">
                    <VerdictBadge allowed={exchange.reply.decision.action === 'allow'}>
                      Reply {exchange.reply.decision.action === 'allow' ? 'allowed' : 'denied'}
                    </VerdictBadge>
                    <span className="min-w-0 flex-1 basis-60">{explanation.reply}</span>
                  </li>
                )}
              </ul>
            </motion.div>
          ) : (
            <p className="text-muted-foreground">Send a packet to see which rule decides.</p>
          )}
        </div>
      </NetMotion>
    </WidgetPanel>
  );
}
