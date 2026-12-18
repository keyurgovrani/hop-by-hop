import { describe, expect, it } from 'vitest';
import _chunk from 'lodash/chunk';
import _flatMap from 'lodash/flatMap';
import _map from 'lodash/map';
import { assignRanks, layoutFlow, wrapText } from './flowLayout';
import type { FlowLayout } from './flowLayout';
import { textWidth } from './textWidth';

const chain = [
  { id: 'browser', label: 'Browser' },
  { id: 'cdn', label: 'CDN' },
  { id: 'origin', label: 'Origin' },
];
const chainEdges = [
  { from: 'browser', to: 'cdn' },
  { from: 'cdn', to: 'origin' },
];

describe('wrapText', () => {
  it('wraps on word boundaries and keeps long words whole', () => {
    expect(wrapText({ text: 'Load balancer in front', maxChars: 12 })).toEqual(['Load', 'balancer in', 'front']);
    expect(wrapText({ text: 'internationalization', maxChars: 5 })).toEqual(['internationalization']);
  });
});

describe('assignRanks', () => {
  it('puts each node one rank after its latest parent', () => {
    const ranks = assignRanks({
      nodes: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }, { id: 'c', label: 'C' }],
      edges: [{ from: 'a', to: 'b' }, { from: 'b', to: 'c' }, { from: 'a', to: 'c' }],
    });
    expect(ranks).toEqual({ a: 0, b: 1, c: 2 });
  });

  it('ignores edges that run backwards in the node list', () => {
    const ranks = assignRanks({
      nodes: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }],
      edges: [{ from: 'a', to: 'b' }, { from: 'b', to: 'a' }],
    });
    expect(ranks).toEqual({ a: 0, b: 1 });
  });
});

describe('layoutFlow', () => {
  it('lays a chain out left to right on one line', () => {
    const layout = layoutFlow({ nodes: chain, edges: chainEdges });
    const [browser, cdn, origin] = layout.nodes;
    expect(browser.x).toBeLessThan(cdn.x);
    expect(cdn.x).toBeLessThan(origin.x);
    expect(new Set(layout.nodes.map((node) => node.y)).size).toBe(1);
    expect(layout.edges).toHaveLength(2);
    expect(layout.edges[0].path).toMatch(/^M[\d. ]+L[\d. ]+$/);
  });

  it('turns the same chain into a column', () => {
    const layout = layoutFlow({ nodes: chain, edges: chainEdges, direction: 'column' });
    const [browser, cdn, origin] = layout.nodes;
    expect(browser.y).toBeLessThan(cdn.y);
    expect(cdn.y).toBeLessThan(origin.y);
    expect(new Set(layout.nodes.map((node) => node.x)).size).toBe(1);
  });

  it('stacks nodes of the same rank and bends the edges', () => {
    const layout = layoutFlow({
      nodes: [...chain, { id: 'cache', label: 'Cache' }],
      edges: [...chainEdges, { from: 'cdn', to: 'cache' }],
    });
    const origin = layout.nodes.find((node) => node.id === 'origin');
    const cache = layout.nodes.find((node) => node.id === 'cache');
    expect(origin?.x).toBe(cache?.x);
    expect(origin?.y).not.toBe(cache?.y);
    expect(layout.edges[2].path).toContain('Q');
  });

  it('widens the gap to fit an edge label', () => {
    const plain = layoutFlow({ nodes: chain, edges: chainEdges });
    const labelled = layoutFlow({
      nodes: chain,
      edges: [{ from: 'browser', to: 'cdn', label: 'GET /api/orders over TLS' }, chainEdges[1]],
    });
    expect(labelled.nodes[1].x - labelled.nodes[0].x).toBeGreaterThan(plain.nodes[1].x - plain.nodes[0].x);
  });

  it('routes an edge that skips a rank below the nodes', () => {
    const layout = layoutFlow({ nodes: chain, edges: [...chainEdges, { from: 'browser', to: 'origin' }] });
    const lowestNodeEdge = Math.max(...layout.nodes.map((node) => node.y + node.height));
    expect(layout.height).toBeGreaterThan(lowestNodeEdge);
    expect(layout.edges[2].path.match(/Q/g)).toHaveLength(2);
  });

  it('draws a boundary around its nodes, with room for nested ones', () => {
    const layout = layoutFlow({
      nodes: chain,
      edges: chainEdges,
      boundaries: [
        { id: 'inner', label: 'Subnet', nodes: ['cdn'] },
        { id: 'outer', label: 'VPC', nodes: ['cdn', 'origin'] },
      ],
    });
    const [inner, outer] = layout.boundaries;
    const cdn = layout.nodes[1];
    expect(inner.x).toBeLessThan(cdn.x);
    expect(inner.x + inner.width).toBeGreaterThan(cdn.x + cdn.width);
    expect(outer.x).toBeLessThan(inner.x);
    expect(outer.y).toBeLessThan(inner.y);
    expect(layout.nodes.every((node) => node.x >= 0 && node.y >= 0)).toBe(true);
    expect(layout.boundaries.every((boundary) => boundary.x >= 0 && boundary.y >= 0)).toBe(true);
  });

  it('sizes a box from the measured width of its widest line', () => {
    const narrow = layoutFlow({ nodes: [{ id: 'a', label: 'Browser, 192.168.1.20:52814' }], edges: [] });
    const [box] = narrow.nodes;
    const widest = Math.max(...box.lines.map((line) => textWidth({ text: line, size: 14 })));
    expect(box.width).toBeGreaterThanOrEqual(widest + 2 * 14);
  });

  it('grows a boundary to hold its own label', () => {
    const layout = layoutFlow({
      nodes: [{ id: 'a', label: 'A' }],
      edges: [],
      boundaries: [{ id: 'b', label: 'Virtual private cloud, 10.0.0.0/16', nodes: ['a'] }],
    });
    expect(layout.boundaries[0].width).toBeGreaterThanOrEqual(textWidth({ text: 'Virtual private cloud, 10.0.0.0/16', size: 12 }) + 20);
  });

  it('keeps a node outside a boundary out of its border', () => {
    const nodes = [
      { id: 'edge', label: 'External store' },
      { id: 'config', label: 'ConfigMap' },
      { id: 'secret', label: 'Secret' },
      { id: 'pod', label: 'Pod' },
    ];
    const layout = layoutFlow({
      nodes,
      edges: [
        { from: 'edge', to: 'secret' },
        { from: 'secret', to: 'pod' },
        { from: 'config', to: 'pod' },
      ],
      boundaries: [{ id: 'ns', label: 'Namespace', nodes: ['config', 'secret', 'pod'] }],
    });
    const [boundary] = layout.boundaries;
    const stranger = layout.nodes.find((node) => node.id === 'edge');
    const apart =
      stranger!.y + stranger!.height <= boundary.y ||
      stranger!.y >= boundary.y + boundary.height ||
      stranger!.x + stranger!.width <= boundary.x ||
      stranger!.x >= boundary.x + boundary.width;
    expect(apart).toBe(true);
  });

  it('stacks several nodes pushed out of one boundary instead of overlapping them', () => {
    const layout = layoutFlow({
      nodes: [
        { id: 'a', label: 'A' },
        { id: 'b', label: 'B' },
        { id: 'c', label: 'C' },
        { id: 'd', label: 'D' },
      ],
      edges: [
        { from: 'a', to: 'b' },
        { from: 'b', to: 'c' },
        { from: 'b', to: 'd' },
      ],
      boundaries: [{ id: 'inside', label: 'Inside', nodes: ['a', 'b'] }],
    });
    const [first, second] = ['c', 'd'].map((id) => layout.nodes.find((node) => node.id === id)!);
    expect(Math.abs(first.y - second.y)).toBeGreaterThanOrEqual(first.height);
  });

  it('draws fan-out edges from one trunk and puts each label on its own leg', () => {
    const layout = layoutFlow({
      nodes: [
        { id: 'api', label: 'API' },
        { id: 'db', label: 'DB' },
        { id: 'cache', label: 'Cache' },
      ],
      edges: [
        { from: 'api', to: 'db', label: 'reads' },
        { from: 'api', to: 'cache', label: 'lookups' },
      ],
    });
    const [dbEdge, cacheEdge] = layout.edges;
    const riserOf = (path: string) => path.match(/Q[\d. ]+ ([\d.]+) /)?.[1];
    expect(dbEdge.path.match(/V|L/)).not.toBeNull();
    expect(riserOf(dbEdge.path)).toBe(riserOf(cacheEdge.path));
    expect(dbEdge.label!.y).not.toBe(cacheEdge.label!.y);
  });

  it('starts lane edges below the boundary border', () => {
    const layout = layoutFlow({
      nodes: chain,
      edges: [...chainEdges, { from: 'browser', to: 'origin', label: 'skip' }],
      boundaries: [{ id: 'all', label: 'All', nodes: ['browser', 'cdn', 'origin'] }],
    });
    const [boundary] = layout.boundaries;
    expect(layout.edges[2].label!.y - 14).toBeGreaterThan(boundary.y + boundary.height);
  });

  it('rejects unknown nodes and self loops', () => {
    expect(() => layoutFlow({ nodes: chain, edges: [{ from: 'browser', to: 'nowhere' }] })).toThrow(/unknown node "nowhere"/);
    expect(() => layoutFlow({ nodes: chain, edges: [{ from: 'cdn', to: 'cdn' }] })).toThrow(/points at itself/);
    expect(() =>
      layoutFlow({ nodes: chain, edges: [], boundaries: [{ id: 'b', label: 'B', nodes: ['ghost'] }] }),
    ).toThrow(/unknown node "ghost"/);
  });
});

interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

const overlaps = ({ first, second, slack = 0 }: { first: Box; second: Box; slack?: number }) =>
  first.left + slack < second.right && first.right - slack > second.left && first.top + slack < second.bottom && first.bottom - slack > second.top;

const contains = ({ outer, inner }: { outer: Box; inner: Box }) =>
  inner.left >= outer.left && inner.right <= outer.right && inner.top >= outer.top && inner.bottom <= outer.bottom;

// The corner points of a drawn path. The rounded corners stay within a few px of these.
const pathPoints = (path: string) =>
  _map(_chunk(path.match(/-?[\d.]+/g)!.map(Number), 2), ([x, y]) => ({ x, y }));

const segmentsOf = (path: string) => {
  const points = pathPoints(path);
  return points.slice(1).map((point, index) => ({ from: points[index], to: point }));
};

const segmentBox = ({ from, to }: ReturnType<typeof segmentsOf>[number]): Box => ({
  left: Math.min(from.x, to.x),
  right: Math.max(from.x, to.x),
  top: Math.min(from.y, to.y),
  bottom: Math.max(from.y, to.y),
});

// What the audit script looks for in the browser, computed from the layout alone.
function layoutProblems(layout: FlowLayout): string[] {
  const nodeBoxes = _map(layout.nodes, (node) => ({ id: node.id, left: node.x, right: node.x + node.width, top: node.y, bottom: node.y + node.height }));
  const labels = _flatMap(layout.edges, (edge) => {
    if (!edge.label) return [];
    const width = textWidth({ text: edge.label.text, size: 13 });
    const shiftLeft = { start: 0, middle: width / 2, end: width }[edge.label.anchor];
    const left = edge.label.x - shiftLeft;
    return [{ key: edge.key, text: edge.label.text, left, right: left + width, top: edge.label.y - 10, bottom: edge.label.y + 3 }];
  });
  const boundaryLabels = _map(layout.boundaries, (boundary) => ({
    text: boundary.label,
    left: boundary.x + 10,
    right: boundary.x + 10 + textWidth({ text: boundary.label, size: 12 }),
    top: boundary.y + 5,
    bottom: boundary.y + 19,
  }));
  const edgeSegments = _flatMap(layout.edges, (edge) => {
    const [from, to] = edge.key.split('->');
    return segmentsOf(edge.path).map((segment) => ({ key: edge.key, from, to, box: segmentBox(segment) }));
  });
  const problems: string[] = [];
  _forEachPair(labels, (first, second) => {
    if (overlaps({ first, second })) problems.push(`label "${first.text}" overlaps label "${second.text}"`);
  });
  labels.forEach((label) => {
    nodeBoxes.forEach((node) => overlaps({ first: label, second: node }) && problems.push(`label "${label.text}" sits on node ${node.id}`));
    boundaryLabels.forEach((other) => overlaps({ first: label, second: other }) && problems.push(`label "${label.text}" overlaps boundary label "${other.text}"`));
    layout.boundaries.forEach((boundary) => {
      const area = { left: boundary.x, right: boundary.x + boundary.width, top: boundary.y, bottom: boundary.y + boundary.height };
      if (overlaps({ first: label, second: area }) && !contains({ outer: area, inner: label })) problems.push(`boundary "${boundary.label}" cuts label "${label.text}"`);
    });
    edgeSegments.forEach((segment) => segment.key !== label.key && overlaps({ first: label, second: segment.box, slack: -0.5 }) && problems.push(`edge ${segment.key} crosses label "${label.text}"`));
  });
  edgeSegments.forEach((segment) => {
    nodeBoxes.forEach((node) => {
      if (node.id === segment.from || node.id === segment.to) return;
      if (overlaps({ first: segment.box, second: node, slack: 1 })) problems.push(`edge ${segment.key} runs through node ${node.id}`);
    });
    boundaryLabels.forEach((label) => overlaps({ first: segment.box, second: label, slack: -0.5 }) && problems.push(`edge ${segment.key} crosses boundary label "${label.text}"`));
  });
  _forEachPair(edgeSegments, (first, second) => {
    const related = first.from === second.from || first.to === second.to || first.from === second.to || first.to === second.from;
    const sharedWidth = Math.min(first.box.right, second.box.right) - Math.max(first.box.left, second.box.left);
    const sharedHeight = Math.min(first.box.bottom, second.box.bottom) - Math.max(first.box.top, second.box.top);
    const isAlong = (sharedWidth >= 24 && sharedHeight === 0) || (sharedHeight >= 24 && sharedWidth === 0);
    if (!related && isAlong) problems.push(`edge ${first.key} runs along edge ${second.key}`);
  });
  return problems;
}

function _forEachPair<Item>(items: readonly Item[], visit: (first: Item, second: Item) => void) {
  items.forEach((first, index) => items.slice(index + 1).forEach((second) => visit(first, second)));
}

// The five Flow diagrams a browser review found broken, with their real data.
const brokenLessons = {
  'ci-cannot-reach-the-cluster': {
    nodes: [
      { id: 'runner', label: 'Hosted runner', detail: 'new address every job' },
      { id: 'git', label: 'Deploy repository', detail: 'git.example.com' },
      { id: 'argocd', label: 'Argo CD', detail: 'runs in the cluster', highlight: true },
      { id: 'api', label: 'API server', detail: 'allows office and VPN only' },
    ],
    edges: [
      { from: 'runner', to: 'api', label: 'dropped' },
      { from: 'runner', to: 'git', label: 'commit new image tag' },
      { from: 'argocd', to: 'git', label: 'pull changes' },
      { from: 'argocd', to: 'api', label: 'apply from inside' },
    ],
    boundaries: [{ id: 'vpc', label: 'VPC', nodes: ['argocd', 'api'] }],
  },
  'works-on-my-laptop-times-out-from-the-pod': {
    nodes: [
      { id: 'laptop', label: 'Your laptop', detail: 'leaves as 192.0.2.10' },
      { id: 'pod', label: 'shop-api pod', detail: '10.244.1.17', highlight: true },
      { id: 'policy', label: 'Network policy', detail: 'egress rules' },
      { id: 'nat', label: 'NAT gateway', detail: 'leaves as 203.0.113.25' },
      { id: 'partner', label: 'rates.example.org', detail: 'allows 192.0.2.10 only' },
    ],
    edges: [
      { from: 'laptop', to: 'partner', label: 'allowed' },
      { from: 'pod', to: 'policy' },
      { from: 'policy', to: 'nat', label: 'only if a rule allows' },
      { from: 'nat', to: 'partner', label: 'dropped' },
    ],
    boundaries: [{ id: 'cluster', label: 'Kubernetes cluster', nodes: ['pod', 'policy'] }],
  },
  'follow-one-request': {
    direction: 'column' as const,
    nodes: [
      { id: 'browser', label: 'Browser', detail: 'fetch(/api/orders)' },
      { id: 'dns', label: 'DNS resolver', detail: 'shop.example.com is 203.0.113.50' },
      { id: 'edge', label: 'CDN edge and WAF', detail: '203.0.113.50, TLS ends here' },
      { id: 'lb', label: 'Load balancer', detail: 'public entry to the VPC' },
      { id: 'ingress', label: 'Ingress controller', detail: 'host and path rules' },
      { id: 'service', label: 'Service shop-api', detail: '10.96.14.20:80' },
      { id: 'pod', label: 'Pod shop-api', detail: '10.244.1.17:8080', highlight: true },
      { id: 'nat', label: 'NAT gateway', detail: 'egress IP 203.0.113.25' },
      { id: 'partner', label: 'payments-partner', detail: 'allows 203.0.113.25 only' },
    ],
    edges: [
      { from: 'browser', to: 'dns', label: 'look up the name' },
      { from: 'browser', to: 'edge', label: 'HTTPS' },
      { from: 'edge', to: 'lb', label: 'cache miss' },
      { from: 'lb', to: 'ingress' },
      { from: 'ingress', to: 'service', label: '/api' },
      { from: 'service', to: 'pod' },
      { from: 'pod', to: 'nat', label: 'call to the partner' },
      { from: 'nat', to: 'partner', label: 'source 203.0.113.25' },
    ],
    boundaries: [
      { id: 'vpc', label: 'VPC, 10.0.0.0/16', nodes: ['lb', 'ingress', 'service', 'pod', 'nat'] },
      { id: 'cluster', label: 'Kubernetes cluster', nodes: ['ingress', 'service', 'pod'] },
    ],
  },
  'deploying-to-kubernetes': {
    nodes: [
      { id: 'pipeline', label: 'CI pipeline', detail: 'commits the new tag' },
      { id: 'agent', label: 'Argo CD', detail: 'runs in the cluster', highlight: true },
      { id: 'repo', label: 'Deploy repository', detail: 'example-org/shop-deploy' },
      { id: 'api', label: 'API server' },
    ],
    edges: [
      { from: 'pipeline', to: 'repo', label: 'git push' },
      { from: 'agent', to: 'repo', label: 'fetch' },
      { from: 'agent', to: 'api', label: 'apply' },
    ],
    boundaries: [{ id: 'cluster', label: 'Cluster', nodes: ['agent', 'api'] }],
  },
  'a-partner-asks-for-your-ip': {
    nodes: [
      { id: 'browser', label: 'Browser' },
      { id: 'edge', label: 'CDN edge', detail: '203.0.113.50, inbound' },
      { id: 'lb', label: 'Load balancer' },
      { id: 'pod', label: 'shop-api pod', detail: '10.0.12.40', highlight: true },
      { id: 'nat', label: 'NAT gateway', detail: '203.0.113.25, outbound' },
      { id: 'partner', label: 'payments-partner', detail: 'checks the source address' },
    ],
    edges: [
      { from: 'browser', to: 'edge', label: 'request in' },
      { from: 'edge', to: 'lb' },
      { from: 'lb', to: 'pod' },
      { from: 'pod', to: 'nat', label: 'call out' },
      { from: 'nat', to: 'partner', label: 'source 203.0.113.25' },
    ],
    boundaries: [{ id: 'vpc', label: 'VPC, 10.0.0.0/16', nodes: ['lb', 'pod', 'nat'] }],
  },
};

describe('readable diagrams from real lessons', () => {
  Object.entries(brokenLessons).forEach(([lesson, flow]) => {
    it(`${lesson} has no overlapping labels and no edge through a box or a label`, () => {
      expect(layoutProblems(layoutFlow(flow))).toEqual([]);
    });
  });

  // The row layout is 1643px wide and scrolls at 1440px. The lesson can set direction="column".
  it('a-partner-asks-for-your-ip is readable and narrow as a column', () => {
    const layout = layoutFlow({ ...brokenLessons['a-partner-asks-for-your-ip'], direction: 'column' });
    expect(layoutProblems(layout)).toEqual([]);
    expect(layout.width).toBeLessThan(600);
  });
});
