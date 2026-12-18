import _map from 'lodash/map';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { buildIngressManifest, matchIngress, parseRequestUrl, validateRule, type IngressRule, type PathType, type ServiceName } from './ingressMatch';

let counter = 0;
const rule = (path: string, pathType: PathType, service: ServiceName = 'shop-web', host = ''): IngressRule => ({
  id: `rule-${(counter += 1)}`,
  host,
  path,
  pathType,
  service,
});

// Rules run through the same URL parser the widget uses, so a test reads like the reader's input.
function route({ rules, url }: { rules: IngressRule[]; url: string }) {
  const request = parseRequestUrl(url);
  if (!request.ok) throw new Error(`bad test url: ${url}`);
  return matchIngress({ rules, host: request.host, path: request.path });
}

describe('path matching, from the rows in the Kubernetes Ingress docs', () => {
  const matchesRow: Array<[PathType, string, string, boolean]> = [
    ['Prefix', '/', '/anything/at/all', true],
    ['Exact', '/foo', '/foo', true],
    ['Exact', '/foo', '/bar', false],
    ['Exact', '/foo', '/foo/', false],
    ['Exact', '/foo/', '/foo', false],
    ['Prefix', '/foo', '/foo', true],
    ['Prefix', '/foo', '/foo/', true],
    ['Prefix', '/foo/', '/foo', true],
    ['Prefix', '/foo/', '/foo/', true],
    ['Prefix', '/aaa/bb', '/aaa/bbb', false],
    ['Prefix', '/aaa/bbb', '/aaa/bbb', true],
    ['Prefix', '/aaa/bbb/', '/aaa/bbb', true],
    ['Prefix', '/aaa/bbb', '/aaa/bbb/', true],
    ['Prefix', '/aaa/bbb', '/aaa/bbb/ccc', true],
    ['Prefix', '/aaa/bbb', '/aaa/bbbxyz', false],
    ['Prefix', '/foo/bar', '/foo/barbaz', false],
    ['Prefix', '/foo/bar', '/foo/bar/baz', true],
  ];

  it.each(matchesRow)('%s %s against %s matches: %s', (pathType, rulePath, requestPath, expected) => {
    const match = matchIngress({ rules: [rule(rulePath, pathType)], host: 'shop.example.com', path: requestPath });
    expect(match.outcome === 'rule').toBe(expected);
  });

  it('is case sensitive', () => {
    expect(matchIngress({ rules: [rule('/Foo', 'Exact')], host: 'shop.example.com', path: '/foo' }).outcome).toBe('default');
    expect(matchIngress({ rules: [rule('/Foo', 'Prefix')], host: 'shop.example.com', path: '/foo/bar' }).outcome).toBe('default');
  });
});

describe('precedence between rules', () => {
  const nested = [rule('/', 'Prefix', 'shop-web'), rule('/aaa', 'Prefix', 'shop-api'), rule('/aaa/bbb', 'Prefix', 'checkout')];

  it('gives the longest matching path priority', () => {
    expect(route({ rules: nested, url: 'shop.example.com/aaa/ccc' }).backend.service).toBe('shop-api');
    expect(route({ rules: nested, url: 'shop.example.com/aaa/bbb' }).backend.service).toBe('checkout');
    expect(route({ rules: nested, url: 'shop.example.com/ccc' }).backend.service).toBe('shop-web');
  });

  it('counts the trailing slash in the length, so /foo/ beats /foo', () => {
    const rules = [rule('/foo', 'Prefix', 'shop-web'), rule('/foo/', 'Prefix', 'shop-api')];
    const match = route({ rules, url: 'shop.example.com/foo' });
    expect(match.backend.service).toBe('shop-api');
    expect(match.reason).toBe('longest-path');
  });

  it('compares paths by element, so Exact /foo beats Prefix /foo/ for /foo', () => {
    const rules = [rule('/foo/', 'Prefix', 'shop-web'), rule('/foo', 'Exact', 'checkout')];
    const match = route({ rules, url: 'shop.example.com/foo' });
    expect(match.backend.service).toBe('checkout');
    expect(match.reason).toBe('exact-over-prefix');
  });

  it('prefers Exact over Prefix at the same path, in either list order', () => {
    const exactFirst = route({ rules: [rule('/foo', 'Exact', 'shop-api'), rule('/foo', 'Prefix', 'shop-web')], url: 'shop.example.com/foo' });
    const prefixFirst = route({ rules: [rule('/foo', 'Prefix', 'shop-web'), rule('/foo', 'Exact', 'shop-api')], url: 'shop.example.com/foo' });
    expect(exactFirst.backend.service).toBe('shop-api');
    expect(prefixFirst.backend.service).toBe('shop-api');
    expect(prefixFirst.reason).toBe('exact-over-prefix');
  });

  it('does not let the Exact rule capture paths below it', () => {
    const rules = [rule('/foo', 'Exact', 'shop-api'), rule('/foo', 'Prefix', 'shop-web')];
    expect(route({ rules, url: 'shop.example.com/foo/bar' }).backend.service).toBe('shop-web');
  });

  it('reports a tie when two rules are identical, and lists the first one as the winner', () => {
    const rules = [rule('/same', 'Prefix', 'shop-api'), rule('/same', 'Prefix', 'checkout')];
    const match = route({ rules, url: 'shop.example.com/same' });
    expect(match.reason).toBe('tie');
    expect(match.winner?.service).toBe('shop-api');
  });

  it('reports only-match when one rule matches', () => {
    expect(route({ rules: nested, url: 'shop.example.com/zzz' }).reason).toBe('only-match');
  });
});

describe('the default backend', () => {
  it('takes a request that matches no path', () => {
    const match = route({ rules: [rule('/aaa', 'Prefix')], url: 'shop.example.com/ccc' });
    expect(match.outcome).toBe('default');
    expect(match.backend).toEqual({ service: 'default-backend', port: 80 });
    expect(match.reason).toBe('no-path');
  });

  it('takes a request when there are no rules at all', () => {
    const match = route({ rules: [], url: 'shop.example.com/' });
    expect(match.outcome).toBe('default');
    expect(match.reason).toBe('no-host');
  });

  it('takes a request for a host that no rule names', () => {
    const match = route({ rules: [rule('/', 'Prefix', 'shop-web', 'shop.example.com')], url: 'other.example.org/' });
    expect(match.outcome).toBe('default');
    expect(match.reason).toBe('no-host');
  });
});

describe('hosts', () => {
  it('matches a host rule only for that host, and ignores case and port', () => {
    const rules = [rule('/', 'Prefix', 'shop-api', 'shop.example.com')];
    expect(route({ rules, url: 'SHOP.Example.com:8443/x' }).outcome).toBe('rule');
    expect(route({ rules, url: 'blog.example.com/x' }).outcome).toBe('default');
  });

  it.each([
    ['bar.example.com', true],
    ['baz.bar.example.com', false],
    ['example.com', false],
  ])('applies a wildcard host to %s: %s', (host, expected) => {
    const rules = [rule('/', 'Prefix', 'shop-api', '*.example.com')];
    expect(route({ rules, url: `${host}/` }).outcome === 'rule').toBe(expected);
  });

  it('lets a rule with no host take any host', () => {
    expect(route({ rules: [rule('/', 'Prefix', 'shop-web')], url: 'anything.example.org/x' }).outcome).toBe('rule');
  });

  it('ranks an exact host above a wildcard above no host, before it looks at paths', () => {
    const rules = [
      rule('/long/path', 'Prefix', 'checkout'),
      rule('/', 'Prefix', 'status-page', '*.example.com'),
      rule('/', 'Prefix', 'shop-api', 'shop.example.com'),
    ];
    expect(route({ rules, url: 'shop.example.com/long/path' }).backend.service).toBe('shop-api');
    expect(route({ rules, url: 'blog.example.com/long/path' }).backend.service).toBe('status-page');
    expect(route({ rules, url: 'blog.example.org/long/path' }).backend.service).toBe('checkout');
  });

  it('does not fall through to a lower host group when the best host has no matching path', () => {
    const rules = [rule('/api', 'Prefix', 'shop-api', 'shop.example.com'), rule('/', 'Prefix', 'shop-web')];
    const match = route({ rules, url: 'shop.example.com/other' });
    expect(match.outcome).toBe('default');
    expect(match.hostRank).toBe('exact');
  });
});

describe('parseRequestUrl', () => {
  it('reads a URL with or without a scheme and drops the port, query and fragment', () => {
    expect(parseRequestUrl('https://Shop.Example.com:8443/api/orders?id=7#top')).toEqual({ ok: true, host: 'shop.example.com', path: '/api/orders' });
    expect(parseRequestUrl('shop.example.com')).toEqual({ ok: true, host: 'shop.example.com', path: '/' });
    expect(parseRequestUrl('  shop.example.com/api  ')).toEqual({ ok: true, host: 'shop.example.com', path: '/api' });
  });

  it.each([
    ['', 'empty'],
    ['   ', 'empty'],
    ['/api/orders', 'no-host'],
    ['ftp://shop.example.com/x', 'invalid'],
    ['shop example.com/x', 'invalid'],
    ['shop%20example.com/x', 'invalid'],
    ['sh*p.example.com/x', 'invalid'],
    ['http://', 'invalid'],
    ['shop.example.com:notaport/x', 'invalid'],
    ['*.example.com/', 'invalid'],
  ])('refuses %j', (text, problem) => {
    expect(parseRequestUrl(text)).toEqual({ ok: false, problem });
  });
});

describe('validateRule and skipped rules', () => {
  it('flags a path with no leading slash and a bad host', () => {
    expect(validateRule(rule('api', 'Prefix'))).toEqual({ host: false, path: true });
    expect(validateRule(rule('/', 'Prefix', 'shop-web', 'shop*.example.com'))).toEqual({ host: true, path: false });
    expect(validateRule(rule('/', 'Prefix', 'shop-web', '*'))).toEqual({ host: true, path: false });
    expect(validateRule(rule('/', 'Prefix', 'shop-web', 'not a host'))).toEqual({ host: true, path: false });
    expect(validateRule(rule('/', 'Prefix', 'shop-web', '*.example.com'))).toEqual({ host: false, path: false });
    expect(validateRule(rule('/', 'Prefix', 'shop-web', ''))).toEqual({ host: false, path: false });
  });

  it.each(['//foo', '/a//b', '/a/./b', '/a/../b', '/a/.', '/a/..', '/%2f', '/a%2Fb'])('flags the path %j that the API server refuses', (path) => {
    expect(validateRule(rule(path, 'Prefix')).path).toBe(true);
  });

  it.each(['/', '/api/v1', '/.well-known/x', '/a.b/c..d', '/a/b/'])('accepts the path %j', (path) => {
    expect(validateRule(rule(path, 'Prefix')).path).toBe(false);
  });

  it('flags an IP address and a label longer than 63 characters as a host', () => {
    expect(validateRule(rule('/', 'Prefix', 'shop-web', '198.51.100.7')).host).toBe(true);
    expect(validateRule(rule('/', 'Prefix', 'shop-web', `${'a'.repeat(64)}.example.com`)).host).toBe(true);
    expect(validateRule(rule('/', 'Prefix', 'shop-web', `${'a'.repeat(63)}.example.com`)).host).toBe(false);
  });

  it('does not match or write a rule the API server would reject', () => {
    const rules = [rule('api', 'Prefix', 'shop-api'), rule('/', 'Prefix', 'shop-web')];
    expect(route({ rules, url: 'shop.example.com/api' }).backend.service).toBe('shop-web');
    const written = parse(buildIngressManifest({ rules }));
    expect(written.spec.rules).toHaveLength(1);
  });
});

describe('buildIngressManifest', () => {
  const rules = [
    rule('/', 'Prefix', 'shop-web', 'shop.example.com'),
    rule('/api', 'Prefix', 'shop-api', 'shop.example.com'),
    rule('/', 'Prefix', 'status-page', '*.example.com'),
    rule('/healthz', 'Exact', 'checkout'),
  ];

  it('writes a networking.k8s.io/v1 Ingress with one rule per host and a default backend', () => {
    const manifest = parse(buildIngressManifest({ rules }));
    expect(manifest.apiVersion).toBe('networking.k8s.io/v1');
    expect(manifest.kind).toBe('Ingress');
    expect(manifest.spec.defaultBackend.service).toEqual({ name: 'default-backend', port: { number: 80 } });
    expect(_map(manifest.spec.rules, 'host')).toEqual(['shop.example.com', '*.example.com', undefined]);
    expect(manifest.spec.rules[0].http.paths).toEqual([
      { path: '/', pathType: 'Prefix', backend: { service: { name: 'shop-web', port: { number: 80 } } } },
      { path: '/api', pathType: 'Prefix', backend: { service: { name: 'shop-api', port: { number: 8080 } } } },
    ]);
  });

  it('quotes a wildcard host so YAML does not read it as an alias', () => {
    expect(buildIngressManifest({ rules })).toContain('host: "*.example.com"');
  });

  it('leaves out rules when the list is empty and keeps the default backend', () => {
    const manifest = parse(buildIngressManifest({ rules: [] }));
    expect(manifest.spec).not.toHaveProperty('rules');
    expect(manifest.spec.defaultBackend).toBeDefined();
  });
});
