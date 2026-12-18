import _compact from 'lodash/compact';
import _every from 'lodash/every';
import _filter from 'lodash/filter';
import _groupBy from 'lodash/groupBy';
import _isEqual from 'lodash/isEqual';
import _map from 'lodash/map';
import _maxBy from 'lodash/maxBy';
import _orderBy from 'lodash/orderBy';
import _take from 'lodash/take';
import { stringify } from 'yaml';

export type PathType = 'Exact' | 'Prefix';

// Generic backends. A rule can only name one of these, so its port is always known.
export const SERVICE_PORTS = {
  'shop-web': 80,
  'shop-api': 8080,
  checkout: 8080,
  'status-page': 80,
} as const;

export type ServiceName = keyof typeof SERVICE_PORTS;

export interface Backend {
  service: string;
  port: number;
}

export const DEFAULT_BACKEND: Backend = { service: 'default-backend', port: 80 };

export interface IngressRule {
  id: string;
  /** Empty means the rule applies to every host. `*.example.com` covers one label. */
  host: string;
  path: string;
  pathType: PathType;
  service: ServiceName;
}

export type HostRank = 'exact' | 'wildcard' | 'any';

export type RuleReason = 'only-match' | 'longest-path' | 'exact-over-prefix' | 'tie';

export type DefaultReason = 'no-host' | 'no-path';

export type IngressMatch =
  | {
      outcome: 'rule';
      backend: Backend;
      winner: IngressRule;
      /** Rules that matched host and path, best first. */
      matched: IngressRule[];
      hostRank: HostRank;
      reason: RuleReason;
    }
  | {
      outcome: 'default';
      backend: Backend;
      winner?: undefined;
      matched: [];
      /** The host group that was searched. Missing when no rule matched the host. */
      hostRank?: HostRank;
      reason: DefaultReason;
    };

export type ParsedRequest = { ok: true; host: string; path: string } | { ok: false; problem: 'empty' | 'no-host' | 'invalid' };

// Kubernetes does not say how hosts rank against each other. The widget picks the most
// specific host first, then looks at paths inside that host only.
const HOST_RANK_ORDER: Record<HostRank, number> = { exact: 2, wildcard: 1, any: 0 };

const HOST_LABEL = /^[a-z0-9]([-a-z0-9]*[a-z0-9])?$/;
const IPV4_ADDRESS = /^((25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(25[0-5]|2[0-4]\d|1?\d?\d)$/;
// The API server refuses these in a path: empty, dot and dot-dot elements, an encoded slash.
const BAD_PATH_PART = /\/\/|\/\.\.?(\/|$)|%2f/i;

const normalizeHost = (host: string) => host.trim().toLowerCase();

function isValidHost(host: string): boolean {
  const name = host.startsWith('*.') ? host.slice(2) : host;
  return host === '' || (name.length <= 253 && _every(name.split('.'), (label) => HOST_LABEL.test(label)));
}

export function validateRule(rule: IngressRule): { host: boolean; path: boolean } {
  const host = normalizeHost(rule.host);
  return { host: !isValidHost(host) || IPV4_ADDRESS.test(host), path: !rule.path.startsWith('/') || BAD_PATH_PART.test(rule.path) };
}

// The API server rejects a bad rule, so the widget skips it for matching and for the manifest.
function activeRules(rules: IngressRule[]): IngressRule[] {
  return _filter(rules, (rule) => {
    const problems = validateRule(rule);
    return !problems.host && !problems.path;
  });
}

export function parseRequestUrl(text: string): ParsedRequest {
  const trimmed = text.trim();
  if (trimmed === '') return { ok: false, problem: 'empty' };
  // `new URL('http:///api')` reads "api" as a host, so a bare path is refused first.
  if (trimmed.startsWith('/')) return { ok: false, problem: 'no-host' };
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
  try {
    const url = new URL(withScheme);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return { ok: false, problem: 'invalid' };
    // Browsers and Node disagree about spaces in a host, so the host gets its own check.
    if (url.hostname === '' || url.hostname.startsWith('*') || !isValidHost(url.hostname)) return { ok: false, problem: 'invalid' };
    // hostname is lower case and has no port. pathname has no query or fragment.
    return { ok: true, host: url.hostname, path: url.pathname };
  } catch {
    return { ok: false, problem: 'invalid' };
  }
}

function hostMatch({ ruleHost, requestHost }: { ruleHost: string; requestHost: string }): HostRank | undefined {
  const host = normalizeHost(ruleHost);
  if (host === '') return 'any';
  if (host === requestHost) return 'exact';
  if (!host.startsWith('*.')) return undefined;
  const suffix = host.slice(1);
  const leading = requestHost.slice(0, requestHost.length - suffix.length);
  return requestHost.endsWith(suffix) && leading !== '' && !leading.includes('.') ? 'wildcard' : undefined;
}

const pathElements = (path: string) => _compact(path.split('/'));

function pathMatches({ rule, requestPath }: { rule: IngressRule; requestPath: string }): boolean {
  if (rule.pathType === 'Exact') return rule.path === requestPath;
  const prefix = pathElements(rule.path);
  return _isEqual(prefix, _take(pathElements(requestPath), prefix.length));
}

const toDefault = ({ reason, hostRank }: { reason: DefaultReason; hostRank?: HostRank }): IngressMatch => ({
  outcome: 'default',
  backend: DEFAULT_BACKEND,
  matched: [],
  hostRank,
  reason,
});

export function matchIngress({ rules, host, path }: { rules: IngressRule[]; host: string; path: string }): IngressMatch {
  const hostMatches = _compact(
    _map(activeRules(rules), (rule) => {
      const rank = hostMatch({ ruleHost: rule.host, requestHost: host });
      return rank && { rule, rank };
    }),
  );
  const best = _maxBy(hostMatches, ({ rank }) => HOST_RANK_ORDER[rank]);
  if (!best) return toDefault({ reason: 'no-host' });

  const inBestHost = _map(_filter(hostMatches, { rank: best.rank }), 'rule');
  // Matching works element by element, so the path with more elements wins. Exact beats Prefix at the same
  // element count. A trailing slash only breaks what is left. The sort is stable, so list order breaks a tie.
  const matched = _orderBy(
    _filter(inBestHost, (rule) => pathMatches({ rule, requestPath: path })),
    [(rule) => pathElements(rule.path).length, (rule) => (rule.pathType === 'Exact' ? 1 : 0), (rule) => rule.path.length],
    ['desc', 'desc', 'desc'],
  );
  const [winner, runnerUp] = matched;
  if (!winner) return toDefault({ reason: 'no-path', hostRank: best.rank });

  const reason: RuleReason = !runnerUp
    ? 'only-match'
    : pathElements(winner.path).length !== pathElements(runnerUp.path).length
      ? 'longest-path'
      : winner.pathType !== runnerUp.pathType
        ? 'exact-over-prefix'
        : winner.path.length !== runnerUp.path.length
          ? 'longest-path'
          : 'tie';
  return { outcome: 'rule', backend: { service: winner.service, port: SERVICE_PORTS[winner.service] }, winner, matched, hostRank: best.rank, reason };
}

export function buildIngressManifest({ rules }: { rules: IngressRule[] }): string {
  const hostGroups = _groupBy(activeRules(rules), (rule) => normalizeHost(rule.host));
  const manifestRules = _map(hostGroups, (group, host) => ({
    ...(host === '' ? {} : { host }),
    http: {
      paths: _map(group, (rule) => ({
        path: rule.path,
        pathType: rule.pathType,
        backend: { service: { name: rule.service, port: { number: SERVICE_PORTS[rule.service] } } },
      })),
    },
  }));
  return stringify(
    {
      apiVersion: 'networking.k8s.io/v1',
      kind: 'Ingress',
      metadata: { name: 'shop' },
      spec: {
        ingressClassName: 'nginx',
        defaultBackend: { service: { name: DEFAULT_BACKEND.service, port: { number: DEFAULT_BACKEND.port } } },
        ...(manifestRules.length > 0 ? { rules: manifestRules } : {}),
      },
    },
    { lineWidth: 0 },
  );
}
