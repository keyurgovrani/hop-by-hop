import _find from 'lodash/find';
import _forEach from 'lodash/forEach';
import _map from 'lodash/map';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { buildPolicyManifest, evaluateCall, isolatingPolicies, NAMESPACES, PODS, PRESETS, type Policy, type Pod } from './networkPolicy';

const pod = (name: string): Pod => _find(PODS, { name }) as Pod;
const preset = (id: string): Policy => _find(PRESETS, { id })!.policy;

// Calls go through the same function the widget uses, with the presets the reader turns on.
function call({ on, from, to }: { on: string[]; from: string; to: string }) {
  return evaluateCall({ policies: _map(on, preset), namespaces: NAMESPACES, source: pod(from), target: pod(to) });
}

describe('with no policy', () => {
  it('allows every call between every pair of pods', () => {
    _forEach(PODS, (source) =>
      _forEach(PODS, (target) => {
        const verdict = evaluateCall({ policies: [], namespaces: NAMESPACES, source, target });
        expect(verdict.allowed).toBe(true);
        expect(verdict.egress.isolatedBy).toEqual([]);
        expect(verdict.ingress.isolatedBy).toEqual([]);
      }),
    );
  });
});

describe('default deny ingress', () => {
  const on = ['default-deny-ingress'];

  it('blocks calls into every pod in its own namespace and names the policy', () => {
    const verdict = call({ on, from: 'shop-web', to: 'shop-api' });
    expect(verdict.allowed).toBe(false);
    expect(verdict.blockedAt).toBe('Ingress');
    expect(verdict.ingress.isolatedBy).toEqual(['default-deny-ingress']);
    expect(verdict.ingress.allowedBy).toBeUndefined();
  });

  it('does not reach into other namespaces, because a policy is namespaced', () => {
    expect(call({ on, from: 'shop-web', to: 'metrics' }).allowed).toBe(true);
    expect(call({ on, from: 'shop-web', to: 'kube-dns' }).allowed).toBe(true);
  });

  it('still lets the pods in its namespace call out', () => {
    expect(call({ on, from: 'shop-api', to: 'metrics' }).allowed).toBe(true);
  });
});

describe('an allow policy on its own', () => {
  it('lets the named caller in', () => {
    const verdict = call({ on: ['allow-web-to-api'], from: 'shop-web', to: 'shop-api' });
    expect(verdict.allowed).toBe(true);
    expect(verdict.ingress.allowedBy).toEqual({ policy: 'allow-web-to-api', ruleNumber: 1 });
  });

  it('isolates the pod it selects, so metrics in another namespace is blocked', () => {
    const verdict = call({ on: ['allow-web-to-api'], from: 'metrics', to: 'shop-api' });
    expect(verdict.allowed).toBe(false);
    expect(verdict.blockedAt).toBe('Ingress');
    expect(verdict.ingress.isolatedBy).toEqual(['allow-web-to-api']);
  });

  it('blocks the same-namespace pod that is not named', () => {
    expect(call({ on: ['allow-web-to-api'], from: 'shop-db', to: 'shop-api' }).allowed).toBe(false);
  });

  it('leaves pods it does not select open, a pod with no policy accepts everything', () => {
    expect(call({ on: ['allow-web-to-api'], from: 'shop-web', to: 'shop-db' }).allowed).toBe(true);
    expect(call({ on: ['allow-web-to-api'], from: 'metrics', to: 'shop-web' }).allowed).toBe(true);
  });
});

describe('policies are additive', () => {
  const on = ['default-deny-ingress', 'allow-web-to-api', 'allow-api-to-db'];

  it('lets an allow rule win over a deny policy that selects the same pod', () => {
    const verdict = call({ on, from: 'shop-web', to: 'shop-api' });
    expect(verdict.allowed).toBe(true);
    expect(verdict.ingress.isolatedBy).toEqual(['default-deny-ingress', 'allow-web-to-api']);
    expect(verdict.ingress.allowedBy?.policy).toBe('allow-web-to-api');
  });

  it('allows the chain web to api to db and nothing else', () => {
    expect(call({ on, from: 'shop-api', to: 'shop-db' }).allowed).toBe(true);
    expect(call({ on, from: 'shop-web', to: 'shop-db' }).allowed).toBe(false);
    expect(call({ on, from: 'shop-db', to: 'shop-api' }).allowed).toBe(false);
    expect(call({ on, from: 'metrics', to: 'shop-api' }).allowed).toBe(false);
  });

  it('does not depend on the order the policies are listed in', () => {
    const reversed = call({ on: [...on].reverse(), from: 'shop-web', to: 'shop-api' });
    expect(reversed.allowed).toBe(true);
  });
});

describe('default deny egress with a DNS exception', () => {
  const on = ['default-deny-egress'];

  it('lets the shop pods reach DNS on port 53 through the exception', () => {
    const verdict = call({ on, from: 'shop-web', to: 'kube-dns' });
    expect(verdict.allowed).toBe(true);
    expect(verdict.egress.isolatedBy).toEqual(['default-deny-egress']);
    expect(verdict.egress.allowedBy).toEqual({ policy: 'default-deny-egress', ruleNumber: 1 });
  });

  it('blocks every other call out of the shop pods', () => {
    const verdict = call({ on, from: 'shop-web', to: 'shop-api' });
    expect(verdict.allowed).toBe(false);
    expect(verdict.blockedAt).toBe('Egress');
    expect(call({ on, from: 'shop-api', to: 'metrics' }).allowed).toBe(false);
  });

  it('leaves the monitoring pod alone and lets it call into the shop', () => {
    expect(call({ on, from: 'metrics', to: 'shop-api' }).allowed).toBe(true);
  });

  it('needs both ends to allow the call: an ingress allow does not undo an egress deny', () => {
    const verdict = call({ on: ['default-deny-egress', 'allow-web-to-api'], from: 'shop-web', to: 'shop-api' });
    expect(verdict.allowed).toBe(false);
    expect(verdict.blockedAt).toBe('Egress');
    expect(verdict.ingress.allowed).toBe(true);
  });

  it('reports the egress side first when both sides block', () => {
    const verdict = call({ on: ['default-deny-egress', 'default-deny-ingress'], from: 'shop-web', to: 'shop-api' });
    expect(verdict.blockedAt).toBe('Egress');
    expect(verdict.ingress.allowed).toBe(false);
  });
});

describe('selectors and ports', () => {
  const metrics = pod('metrics');
  const api = pod('shop-api');

  // One policy on shop-api whose ingress rules the test supplies.
  const decide = ({ from, ingress }: { from: Pod; ingress: NonNullable<Policy['ingress']> }) =>
    evaluateCall({
      policies: [{ name: 'allow-in', namespace: 'shop', podSelector: { app: 'shop-api' }, policyTypes: ['Ingress'], ingress }],
      namespaces: NAMESPACES,
      source: from,
      target: api,
    });

  it('matches only the policy namespace when a peer has just a podSelector', () => {
    const lookalike: Pod = { ...metrics, name: 'shop-web', labels: { app: 'shop-web' } }; // same labels as shop-web, but in monitoring
    expect(decide({ from: lookalike, ingress: [{ peers: [{ podSelector: { app: 'shop-web' } }] }] }).allowed).toBe(false);
  });

  it('reaches into another namespace with a namespaceSelector', () => {
    const peers = [{ namespaceSelector: { 'kubernetes.io/metadata.name': 'monitoring' } }];
    expect(decide({ from: metrics, ingress: [{ peers }] }).allowed).toBe(true);
  });

  it('combines a namespaceSelector and a podSelector in one entry with AND', () => {
    const both = [{ namespaceSelector: { 'kubernetes.io/metadata.name': 'monitoring' }, podSelector: { app: 'metrics' } }];
    const wrongLabel = [{ namespaceSelector: { 'kubernetes.io/metadata.name': 'monitoring' }, podSelector: { app: 'shop-web' } }];
    expect(decide({ from: metrics, ingress: [{ peers: both }] }).allowed).toBe(true);
    expect(decide({ from: metrics, ingress: [{ peers: wrongLabel }] }).allowed).toBe(false);
  });

  it('combines the same two selectors in separate entries with OR', () => {
    const either = [{ namespaceSelector: { 'kubernetes.io/metadata.name': 'monitoring' } }, { podSelector: { app: 'shop-web' } }];
    expect(decide({ from: metrics, ingress: [{ peers: either }] }).allowed).toBe(true);
  });

  it('checks the port: a rule for another port does not allow the call', () => {
    const peers = [{ podSelector: { app: 'shop-web' } }];
    expect(decide({ from: pod('shop-web'), ingress: [{ peers, ports: [{ protocol: 'TCP', port: 8080 }] }] }).allowed).toBe(true);
    expect(decide({ from: pod('shop-web'), ingress: [{ peers, ports: [{ protocol: 'TCP', port: 9999 }] }] }).allowed).toBe(false);
    expect(decide({ from: pod('shop-web'), ingress: [{ peers, ports: [{ protocol: 'UDP', port: 8080 }] }] }).allowed).toBe(false);
  });

  it('allows any peer when a rule lists none, and any port when it lists none', () => {
    expect(decide({ from: metrics, ingress: [{}] }).allowed).toBe(true);
  });

  it('names the number of the rule that allowed the call', () => {
    const verdict = decide({ from: pod('shop-web'), ingress: [{ peers: [{ podSelector: { app: 'nobody' } }] }, { peers: [{ podSelector: { app: 'shop-web' } }] }] });
    expect(verdict.ingress.allowedBy).toEqual({ policy: 'allow-in', ruleNumber: 2 });
  });
});

describe('isolatingPolicies', () => {
  it('lists the policies that select a pod for a direction, and none for a pod no policy selects', () => {
    const policies = _map(['default-deny-ingress', 'allow-web-to-api', 'default-deny-egress'], preset);
    const names = (pod: Pod, direction: 'Ingress' | 'Egress') => _map(isolatingPolicies({ policies, pod, direction }), 'name');
    expect(names(pod('shop-api'), 'Ingress')).toEqual(['default-deny-ingress', 'allow-web-to-api']);
    expect(names(pod('shop-api'), 'Egress')).toEqual(['default-deny-egress']);
    expect(names(pod('shop-web'), 'Ingress')).toEqual(['default-deny-ingress']);
    expect(names(pod('metrics'), 'Ingress')).toEqual([]);
    expect(names(pod('metrics'), 'Egress')).toEqual([]);
  });
});

describe('a pod calling itself', () => {
  it('is allowed even under default deny on both sides', () => {
    const verdict = call({ on: ['default-deny-ingress', 'default-deny-egress'], from: 'shop-api', to: 'shop-api' });
    expect(verdict).toMatchObject({ allowed: true, self: true });
  });
});

describe('buildPolicyManifest', () => {
  it.each(PRESETS)('writes $id as a networking.k8s.io/v1 NetworkPolicy in its namespace', ({ policy }) => {
    const manifest = parse(buildPolicyManifest({ policy }));
    expect(manifest.apiVersion).toBe('networking.k8s.io/v1');
    expect(manifest.kind).toBe('NetworkPolicy');
    expect(manifest.metadata).toEqual({ name: policy.name, namespace: 'shop' });
    expect(manifest.spec.policyTypes).toEqual(policy.policyTypes);
  });

  it('writes a default deny as an empty podSelector with no rules', () => {
    const { spec } = parse(buildPolicyManifest({ policy: preset('default-deny-ingress') }));
    expect(spec.podSelector).toEqual({});
    expect(spec).not.toHaveProperty('ingress');
  });

  it('writes the web to api rule with from and ports', () => {
    const { spec } = parse(buildPolicyManifest({ policy: preset('allow-web-to-api') }));
    expect(spec.podSelector).toEqual({ matchLabels: { app: 'shop-api' } });
    expect(spec.ingress).toEqual([{ from: [{ podSelector: { matchLabels: { app: 'shop-web' } } }], ports: [{ protocol: 'TCP', port: 8080 }] }]);
  });

  it('writes the DNS exception with both selectors in one to entry', () => {
    const { spec } = parse(buildPolicyManifest({ policy: preset('default-deny-egress') }));
    expect(spec.egress[0].to).toEqual([
      { namespaceSelector: { matchLabels: { 'kubernetes.io/metadata.name': 'kube-system' } }, podSelector: { matchLabels: { 'k8s-app': 'kube-dns' } } },
    ]);
    expect(spec.egress[0].ports).toEqual([
      { protocol: 'UDP', port: 53 },
      { protocol: 'TCP', port: 53 },
    ]);
  });
});
