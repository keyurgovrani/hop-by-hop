import { describe, expect, it } from 'vitest';
import { assignRanks, layoutFlow, wrapText } from './flowLayout';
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
