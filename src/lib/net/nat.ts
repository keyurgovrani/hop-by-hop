import _find from 'lodash/find';
import _map from 'lodash/map';
import _some from 'lodash/some';
import { evaluateAllowlist, parseIpv4 } from './cidr';

/** A static gateway keeps one public address. A changing one gets a new address each time it restarts. */
export type EgressMode = 'static' | 'changing';

export interface Endpoint {
  ip: string;
  port: number;
}

export interface Pod {
  name: string;
  ip: string;
  /** The high port the pod's connection uses on its own side. */
  port: number;
}

/** One connection as the gateway rewrites it: the pod's private source becomes the gateway's public source. */
export interface Translation {
  pod: Pod;
  before: Endpoint;
  after: Endpoint;
}

export type CallOutcome =
  | { accepted: true; entry: string }
  | { accepted: false; reason: 'not-listed' | 'empty-list' };

export interface Call {
  translation: Translation;
  outcome: CallOutcome;
}

export const PODS: Pod[] = [
  { name: 'shop-api-1', ip: '10.0.1.11', port: 41234 },
  { name: 'shop-api-2', ip: '10.0.1.12', port: 52817 },
  { name: 'checkout-1', ip: '10.0.2.8', port: 38090 },
];

export const GATEWAY_PRIVATE_ADDRESS = '10.0.0.5';
export const PARTNER_HOST = 'api.payments-partner.example';
export const STATIC_ADDRESS = '203.0.113.10';
export const CHANGING_ADDRESSES = ['203.0.113.41', '203.0.113.87', '203.0.113.152'];

// Gateways hand out public ports from a high range, one per connection.
const FIRST_PUBLIC_PORT = 32768;

export function gatewayAddress({ mode, restarts }: { mode: EgressMode; restarts: number }): string {
  return mode === 'static' ? STATIC_ADDRESS : CHANGING_ADDRESSES[restarts % CHANGING_ADDRESSES.length];
}

export function translate({ pods, publicAddress }: { pods: readonly Pod[]; publicAddress: string }): Translation[] {
  return _map(pods, (pod, index) => ({
    pod,
    before: { ip: pod.ip, port: pod.port },
    after: { ip: publicAddress, port: FIRST_PUBLIC_PORT + index },
  }));
}

/** The partner sees only the translated source. It accepts the call when an allowlist entry contains that address. */
export function callPartner({ translations, allowlist }: { translations: readonly Translation[]; allowlist: readonly string[] }): Call[] {
  return _map(translations, (translation) => {
    const parsed = parseIpv4(translation.after.ip);
    const rows = parsed.ok ? evaluateAllowlist({ entries: allowlist, address: parsed.value }) : [];
    const match = _find(rows, 'matches');
    if (match) return { translation, outcome: { accepted: true, entry: match.entry.trim() } };
    const hasValidEntry = _some(rows, (row) => row.cidr.ok);
    return { translation, outcome: { accepted: false, reason: hasValidEntry ? 'not-listed' : 'empty-list' } };
  });
}

/** One sentence that says why the partner accepted or rejected the call. */
export function explainCall({ outcome, address }: { outcome: CallOutcome; address: string }): string {
  if (outcome.accepted) return `${address} is inside ${outcome.entry} on the allowlist.`;
  return outcome.reason === 'empty-list'
    ? 'The allowlist has no valid range, so no address is allowed.'
    : `${address} is not inside any range on the allowlist.`;
}
