import { useState, type ReactNode } from 'react';
import { motion } from 'motion/react';
import { ArrowDown, ArrowRight, RotateCw } from 'lucide-react';
import _every from 'lodash/every';
import _map from 'lodash/map';
import { Button } from '@/components/ui/button';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { cn } from '@/lib/utils';
import { WidgetPanel } from '@components/WidgetPanel';
import {
  GATEWAY_PRIVATE_ADDRESS,
  PARTNER_HOST,
  PODS,
  callPartner,
  explainCall,
  gatewayAddress,
  translate,
  type EgressMode,
} from '@lib/net/nat';
import { CidrListEditor } from './shared/net/CidrListEditor';
import { NetMotion, useTransition } from './shared/net/motion';
import { SELECTED_ITEM } from './shared/net/styles';
import { Tip } from './shared/net/Tip';
import { VerdictBadge } from './shared/net/VerdictBadge';

const INITIAL_ALLOWLIST = ['203.0.113.10/32'];

const endpointText = ({ ip, port }: { ip: string; port: number }) => `${ip}:${port}`;

function Node({ title, children, className }: { title: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={cn('min-w-0 flex-1 rounded-sm border bg-background p-3', className)}>
      <h4 className="mb-1.5 text-base font-bold">{title}</h4>
      {children}
    </div>
  );
}

// The arrow between two nodes. It points right on a wide screen and down on a narrow one.
function Hop({ label }: { label: string }) {
  return (
    <div className="flex shrink-0 flex-row items-center justify-center gap-2 py-1 text-muted-foreground md:w-28 md:flex-col md:gap-0 md:py-0">
      <ArrowDown aria-hidden="true" className="size-5 md:hidden" />
      <ArrowRight aria-hidden="true" className="hidden size-5 md:block" />
      <span className="text-center text-xs leading-tight">{label}</span>
    </div>
  );
}

export default function NatEgress() {
  const transition = useTransition();
  const [mode, setMode] = useState<EgressMode>('static');
  const [restarts, setRestarts] = useState(0);
  const [allowlist, setAllowlist] = useState<string[]>(INITIAL_ALLOWLIST);
  const [notice, setNotice] = useState<string | null>(null);

  const address = gatewayAddress({ mode, restarts });
  const translations = translate({ pods: PODS, publicAddress: address });
  const calls = callPartner({ translations, allowlist });
  const allAccepted = _every(calls, (call) => call.outcome.accepted);
  const matched = _map(allowlist, (entry) => calls[0].outcome.accepted && calls[0].outcome.entry === entry.trim());

  const summary = allAccepted
    ? `All three pods reach the partner as ${address}, and the partner accepts them.`
    : `All three pods reach the partner as ${address}, and the partner rejects them. Add that address to the allowlist, or give the gateway a static address.`;

  return (
    <WidgetPanel
      title="NAT egress"
      description="Three pods with private addresses call a partner API through one gateway. Change the gateway or the partner's allowlist and watch the calls."
    >
      <NetMotion>
        <div className="grid gap-5 md:grid-cols-2">
          <div>
            <p className="mb-1.5 text-sm leading-none font-medium">Gateway public address</p>
            <div className="flex flex-wrap items-center gap-2">
              <ToggleGroup
                type="single"
                variant="outline"
                value={mode}
                onValueChange={(next) => {
                  if (!next) return;
                  setMode(next as EgressMode);
                  setNotice(null);
                }}
                aria-label="Gateway public address"
              >
                <ToggleGroupItem value="static" className={SELECTED_ITEM}>
                  Static
                </ToggleGroupItem>
                <ToggleGroupItem value="changing" className={SELECTED_ITEM}>
                  Changing
                </ToggleGroupItem>
              </ToggleGroup>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  const next = gatewayAddress({ mode, restarts: restarts + 1 });
                  setRestarts(restarts + 1);
                  setNotice(
                    next === address ? `The gateway restarted. Its public address stays ${next}.` : `The gateway restarted. Its public address is now ${next}.`,
                  );
                }}
              >
                <RotateCw aria-hidden="true" />
                Restart gateway
              </Button>
            </div>
            <p className="mt-2 text-sm text-muted-foreground">
              {mode === 'static'
                ? 'A reserved address. It stays the same through restarts.'
                : 'An address from a pool. A restart can give the gateway a different one.'}
            </p>
          </div>
          <div>
            <p className="mb-1.5 text-sm leading-none font-medium">Partner allowlist</p>
            <CidrListEditor entries={allowlist} onChange={setAllowlist} itemLabel="Allowed range" matches={matched} />
          </div>
        </div>

        <div className="mt-5 flex flex-col md:flex-row md:items-stretch">
          <Node title="Pods">
            <ul className="grid list-none gap-1">
              {_map(PODS, (pod) => (
                <li key={pod.name} className="leading-tight">
                  <span className="font-semibold">{pod.name}</span>
                  <br />
                  <span className="font-mono text-sm text-muted-foreground">{pod.ip}</span>
                </li>
              ))}
            </ul>
          </Node>
          <Hop label="Source is the pod's private address" />
          <Node
            title={
              <>
                <Tip tip="Network Address Translation. The gateway swaps each private source address for its own public one.">NAT</Tip> gateway
              </>
            }
          >
            <p className="text-sm text-muted-foreground">Private side</p>
            <p className="mb-1 font-mono">{GATEWAY_PRIVATE_ADDRESS}</p>
            <p className="text-sm text-muted-foreground">Public side</p>
            <motion.p
              key={address}
              initial={{ opacity: 0, x: -8 }}
              animate={{ opacity: 1, x: 0 }}
              transition={transition()}
              className="font-mono font-semibold"
            >
              {address}
            </motion.p>
          </Node>
          <Hop label="Source is the gateway's public address" />
          <Node title="Partner API">
            <p className="font-mono text-sm break-all">{PARTNER_HOST}</p>
            <p className="mt-1 text-sm text-muted-foreground">Accepts calls only from addresses on its allowlist.</p>
          </Node>
        </div>

        <ul className="mt-4 grid list-none gap-3 md:grid-cols-3">
          {_map(calls, ({ translation, outcome }) => (
            <li key={translation.pod.name} className="min-w-0 rounded-sm border bg-background p-3">
              <p className="font-semibold">{translation.pod.name}</p>
              <dl className="mt-1.5 grid gap-1.5 text-sm">
                <div>
                  <dt className="text-muted-foreground">Leaves the pod from</dt>
                  <dd className="font-mono">{endpointText(translation.before)}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Leaves the gateway from</dt>
                  <motion.dd key={endpointText(translation.after)} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={transition()} className="font-mono">
                    {endpointText(translation.after)}
                  </motion.dd>
                </div>
              </dl>
              <div className="mt-2 flex flex-wrap items-start gap-2 leading-snug">
                <motion.span key={`${outcome.accepted}`} initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={transition()}>
                  <VerdictBadge allowed={outcome.accepted}>{outcome.accepted ? 'Accepted' : 'Rejected'}</VerdictBadge>
                </motion.span>
                <span className="min-w-0 flex-1 basis-40 text-sm">{explainCall({ outcome, address: translation.after.ip })}</span>
              </div>
            </li>
          ))}
        </ul>

        <p role="status" aria-live="polite" className="mt-4 rounded-sm border-l-4 border-primary bg-background px-3 py-2 leading-snug">
          {notice && <>{notice} </>}
          {summary}
        </p>
      </NetMotion>
    </WidgetPanel>
  );
}
