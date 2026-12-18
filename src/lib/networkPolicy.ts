import _filter from 'lodash/filter';
import _find from 'lodash/find';
import _flatMap from 'lodash/flatMap';
import _includes from 'lodash/includes';
import _isEmpty from 'lodash/isEmpty';
import _map from 'lodash/map';
import _matches from 'lodash/matches';
import _some from 'lodash/some';
import { stringify } from 'yaml';

export type Labels = Record<string, string>;
export type Direction = 'Ingress' | 'Egress';
export type Protocol = 'TCP' | 'UDP';

export interface Namespace {
  name: string;
  labels: Labels;
}

export interface Pod {
  name: string;
  namespace: string;
  labels: Labels;
  /** The port the pod listens on. A call to the pod always goes to this port. */
  port: number;
  protocol: Protocol;
}

/** One entry of a `from` or `to` list. Selectors in one entry combine with AND. Entries combine with OR. */
export interface Peer {
  namespaceSelector?: Labels;
  podSelector?: Labels;
}

export interface PortRule {
  protocol: Protocol;
  port: number;
}

/** No peers means any peer. No ports means any port. */
export interface Rule {
  peers?: Peer[];
  ports?: PortRule[];
}

export interface Policy {
  name: string;
  namespace: string;
  podSelector: Labels;
  policyTypes: Direction[];
  ingress?: Rule[];
  egress?: Rule[];
}

export interface SideDecision {
  /** Names of the policies that select the pod for this direction. Empty means nothing limits the pod. */
  isolatedBy: string[];
  /** The first rule that allows the call. Missing when the pod is not isolated or no rule allows it. */
  allowedBy?: { policy: string; ruleNumber: number };
  allowed: boolean;
}

export interface Verdict {
  allowed: boolean;
  /** The side that stopped the call. Missing when the call is allowed. */
  blockedAt?: Direction;
  egress: SideDecision;
  ingress: SideDecision;
  /** A pod reaching itself never crosses the network. */
  self: boolean;
}

const nameLabel = 'kubernetes.io/metadata.name';

export const NAMESPACES: Namespace[] = _map(['shop', 'monitoring', 'kube-system'], (name) => ({ name, labels: { [nameLabel]: name } }));

export const PODS: Pod[] = [
  { name: 'shop-web', namespace: 'shop', labels: { app: 'shop-web' }, port: 8080, protocol: 'TCP' },
  { name: 'shop-api', namespace: 'shop', labels: { app: 'shop-api' }, port: 8080, protocol: 'TCP' },
  { name: 'shop-db', namespace: 'shop', labels: { app: 'shop-db' }, port: 5432, protocol: 'TCP' },
  { name: 'metrics', namespace: 'monitoring', labels: { app: 'metrics' }, port: 9090, protocol: 'TCP' },
  { name: 'kube-dns', namespace: 'kube-system', labels: { 'k8s-app': 'kube-dns' }, port: 53, protocol: 'UDP' },
];

export interface Preset {
  id: string;
  label: string;
  policy: Policy;
}

export const PRESETS: Preset[] = [
  {
    id: 'default-deny-ingress',
    label: 'Default deny ingress',
    policy: { name: 'default-deny-ingress', namespace: 'shop', podSelector: {}, policyTypes: ['Ingress'] },
  },
  {
    id: 'allow-web-to-api',
    label: 'Allow web to api',
    policy: {
      name: 'allow-web-to-api',
      namespace: 'shop',
      podSelector: { app: 'shop-api' },
      policyTypes: ['Ingress'],
      ingress: [{ peers: [{ podSelector: { app: 'shop-web' } }], ports: [{ protocol: 'TCP', port: 8080 }] }],
    },
  },
  {
    id: 'allow-api-to-db',
    label: 'Allow api to db',
    policy: {
      name: 'allow-api-to-db',
      namespace: 'shop',
      podSelector: { app: 'shop-db' },
      policyTypes: ['Ingress'],
      ingress: [{ peers: [{ podSelector: { app: 'shop-api' } }], ports: [{ protocol: 'TCP', port: 5432 }] }],
    },
  },
  {
    id: 'default-deny-egress',
    label: 'Default deny egress, DNS allowed',
    policy: {
      name: 'default-deny-egress',
      namespace: 'shop',
      podSelector: {},
      policyTypes: ['Egress'],
      egress: [
        {
          peers: [{ namespaceSelector: { [nameLabel]: 'kube-system' }, podSelector: { 'k8s-app': 'kube-dns' } }],
          ports: [
            { protocol: 'UDP', port: 53 },
            { protocol: 'TCP', port: 53 },
          ],
        },
      ],
    },
  },
];

// An empty selector matches everything. Otherwise every label has to be present.
const hasLabels = ({ selector, labels }: { selector: Labels; labels: Labels }) => _matches(selector)(labels);

const selectsPod = ({ policy, pod }: { policy: Policy; pod: Pod }) => policy.namespace === pod.namespace && hasLabels({ selector: policy.podSelector, labels: pod.labels });

// A pod is isolated for a direction when any policy selects it and lists that direction.
export const isolatingPolicies = ({ policies, pod, direction }: { policies: Policy[]; pod: Pod; direction: Direction }) =>
  _filter(policies, (policy) => _includes(policy.policyTypes, direction) && selectsPod({ policy, pod }));

function peerMatches({ peer, policy, pod, namespaces }: { peer: Peer; policy: Policy; pod: Pod; namespaces: Namespace[] }): boolean {
  // Without a namespaceSelector, a peer means pods in the policy's own namespace only.
  const namespaceOk = peer.namespaceSelector
    ? hasLabels({ selector: peer.namespaceSelector, labels: _find(namespaces, { name: pod.namespace })?.labels ?? {} })
    : pod.namespace === policy.namespace;
  const podOk = !peer.podSelector || hasLabels({ selector: peer.podSelector, labels: pod.labels });
  return namespaceOk && podOk;
}

function decideSide({
  direction,
  policies,
  namespaces,
  source,
  target,
}: {
  direction: Direction;
  policies: Policy[];
  namespaces: Namespace[];
  source: Pod;
  target: Pod;
}): SideDecision {
  // Ingress protects the target and looks at the source. Egress is the other way round.
  const [pod, other] = direction === 'Ingress' ? [target, source] : [source, target];
  const isolating = isolatingPolicies({ policies, pod, direction });
  if (_isEmpty(isolating)) return open();

  const candidates = _flatMap(isolating, (policy) =>
    _map(direction === 'Ingress' ? policy.ingress : policy.egress, (rule, index) => ({ policy, rule, ruleNumber: index + 1 })),
  );
  const allowing = _find(candidates, ({ policy, rule }) => {
    const peerOk = _isEmpty(rule.peers) || _some(rule.peers, (peer) => peerMatches({ peer, policy, pod: other, namespaces }));
    // A call always goes to the port the target listens on.
    const portOk = _isEmpty(rule.ports) || _some(rule.ports, { protocol: target.protocol, port: target.port });
    return peerOk && portOk;
  });
  const isolatedBy = _map(isolating, 'name');
  return allowing ? { isolatedBy, allowedBy: { policy: allowing.policy.name, ruleNumber: allowing.ruleNumber }, allowed: true } : { isolatedBy, allowed: false };
}

const open = (): SideDecision => ({ isolatedBy: [], allowed: true });

// Both ends must allow the call. The policies on one end add up: any one rule that allows it is enough.
export function evaluateCall({ policies, namespaces, source, target }: { policies: Policy[]; namespaces: Namespace[]; source: Pod; target: Pod }): Verdict {
  if (source.name === target.name && source.namespace === target.namespace) {
    return { allowed: true, egress: open(), ingress: open(), self: true };
  }
  const egress = decideSide({ direction: 'Egress', policies, namespaces, source, target });
  const ingress = decideSide({ direction: 'Ingress', policies, namespaces, source, target });
  const blockedAt: Direction | undefined = !egress.allowed ? 'Egress' : !ingress.allowed ? 'Ingress' : undefined;
  return { allowed: !blockedAt, blockedAt, egress, ingress, self: false };
}

const selectorManifest = (labels: Labels) => (_isEmpty(labels) ? {} : { matchLabels: labels });

const peerManifest = (peer: Peer) => ({
  ...(peer.namespaceSelector ? { namespaceSelector: selectorManifest(peer.namespaceSelector) } : {}),
  ...(peer.podSelector ? { podSelector: selectorManifest(peer.podSelector) } : {}),
});

export function buildPolicyManifest({ policy }: { policy: Policy }): string {
  const ruleManifest = ({ rule, peerKey }: { rule: Rule; peerKey: 'from' | 'to' }) => ({
    ...(rule.peers ? { [peerKey]: _map(rule.peers, peerManifest) } : {}),
    ...(rule.ports ? { ports: rule.ports } : {}),
  });
  return stringify(
    {
      apiVersion: 'networking.k8s.io/v1',
      kind: 'NetworkPolicy',
      metadata: { name: policy.name, namespace: policy.namespace },
      spec: {
        podSelector: selectorManifest(policy.podSelector),
        policyTypes: policy.policyTypes,
        ...(policy.ingress ? { ingress: _map(policy.ingress, (rule) => ruleManifest({ rule, peerKey: 'from' })) } : {}),
        ...(policy.egress ? { egress: _map(policy.egress, (rule) => ruleManifest({ rule, peerKey: 'to' })) } : {}),
      },
    },
    { lineWidth: 0 },
  );
}
