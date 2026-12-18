import _flatMap from 'lodash/flatMap';
import _forEach from 'lodash/forEach';
import _fromPairs from 'lodash/fromPairs';
import _groupBy from 'lodash/groupBy';
import _keyBy from 'lodash/keyBy';
import _map from 'lodash/map';
import _max from 'lodash/max';
import _mapValues from 'lodash/mapValues';
import _min from 'lodash/min';
import _sum from 'lodash/sum';
import _times from 'lodash/times';
import _values from 'lodash/values';
import { textWidth } from './textWidth';

export interface FlowNodeInput {
  id: string;
  label: string;
  detail?: string;
  highlight?: boolean;
}

export interface FlowEdgeInput {
  from: string;
  to: string;
  label?: string;
}

export interface FlowBoundaryInput {
  id: string;
  label: string;
  nodes: readonly string[];
}

export type FlowDirection = 'row' | 'column';

export interface PlacedFlowNode {
  id: string;
  lines: string[];
  detailLines: string[];
  x: number;
  y: number;
  width: number;
  height: number;
  /** Baseline of the first label line, and of the first detail line when there is one. */
  labelBaseline: number;
  detailBaseline: number;
  highlight: boolean;
}

export interface PlacedFlowEdge {
  key: string;
  path: string;
  label?: { text: string; x: number; y: number; anchor: 'start' | 'middle' };
}

export interface PlacedFlowBoundary {
  id: string;
  label: string;
  /** Ids of the nodes this boundary is meant to hold. */
  members: string[];
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface FlowLayout {
  width: number;
  height: number;
  nodes: PlacedFlowNode[];
  edges: PlacedFlowEdge[];
  boundaries: PlacedFlowBoundary[];
}

interface Point {
  x: number;
  y: number;
}

// Font sizes in diagram.css. Widths come from textWidth, not a per-character guess.
const LABEL_SIZE = 14;
const DETAIL_SIZE = 12;
const EDGE_LABEL_SIZE = 13;
const BOUNDARY_LABEL_SIZE = 12;
const BOUNDARY_LABEL_INSET = 10;
const MAX_LABEL_CHARS = 18;
const MAX_DETAIL_CHARS = 26;
const NODE_PAD_X = 14;
const NODE_PAD_Y = 12;
const LABEL_LINE_HEIGHT = 18;
const DETAIL_LINE_HEIGHT = 16;
const MIN_NODE_WIDTH = 112;
const MAIN_GAP = 56;
const CROSS_GAP = 24;
const EDGE_LABEL_ROOM = 28;
const BOUNDARY_PAD = 16;
const BOUNDARY_LABEL_ROW = 22;
const LANE_START = 20;
const LANE_GAP = 22;
const CORNER_RADIUS = 8;
const MARGIN = 6;
const MAX_CLEAR_PASSES = 6;
const RISER_INSET = 14;
const LANE_LABEL_CLEARANCE = 8;

// Greedy word wrap. A word longer than the limit keeps its own line.
export function wrapText({ text, maxChars }: { text: string; maxChars: number }): string[] {
  return text.split(/\s+/).reduce<string[]>((lines, word) => {
    const last = lines[lines.length - 1];
    if (last !== undefined && `${last} ${word}`.length <= maxChars) {
      return [...lines.slice(0, -1), `${last} ${word}`];
    }
    return [...lines, word];
  }, []);
}

// A node sits one rank after the latest node that points at it. Only edges that
// run forward in the node list count, so list nodes in the order the request travels.
export function assignRanks({
  nodes,
  edges,
}: {
  nodes: readonly FlowNodeInput[];
  edges: readonly FlowEdgeInput[];
}): Record<string, number> {
  const position = _keyBy(_map(nodes, (node, index) => ({ id: node.id, index })), 'id');
  const forwardEdges = edges.filter((edge) => position[edge.from].index < position[edge.to].index);
  const ranks: Record<string, number> = _fromPairs(_map(nodes, (node) => [node.id, 0]));
  // One pass per node is enough for the longest chain to settle.
  _times(nodes.length, () =>
    _forEach(forwardEdges, (edge) => {
      ranks[edge.to] = Math.max(ranks[edge.to], ranks[edge.from] + 1);
    }),
  );
  return ranks;
}

// A boundary that holds other boundaries needs more padding so the borders do not touch.
function boundaryLevels(boundaries: readonly FlowBoundaryInput[]): Record<string, number> {
  const levels: Record<string, number> = {};
  const levelOf = (boundary: FlowBoundaryInput): number => {
    if (boundary.id in levels) return levels[boundary.id];
    const inner = boundaries.filter(
      (other) =>
        other.id !== boundary.id &&
        other.nodes.length < boundary.nodes.length &&
        other.nodes.every((nodeId) => boundary.nodes.includes(nodeId)),
    );
    levels[boundary.id] = inner.length === 0 ? 0 : 1 + (_max(inner.map(levelOf)) ?? 0);
    return levels[boundary.id];
  };
  _forEach(boundaries, (boundary) => levelOf(boundary));
  return levels;
}

interface Spot {
  main: number;
  cross: number;
}

// A boundary is drawn around its members, so a node outside it that sits in the same span
// would end up inside the border. Push each such node clear along the cross axis.
export function clearBoundaries({
  placed,
  boundaries,
  room,
  mainSize,
  crossSize,
}: {
  placed: Record<string, Spot>;
  boundaries: readonly FlowBoundaryInput[];
  room: (boundary: FlowBoundaryInput) => number;
  mainSize: number;
  crossSize: number;
}): Record<string, Spot> {
  const next = _mapValues(placed, (spot) => ({ ...spot }));
  // Pushing one node clear can drop it into another boundary, so repeat until nothing moves.
  _times(MAX_CLEAR_PASSES, () => {
    _forEach(boundaries, (boundary) => {
      const members = _map(boundary.nodes, (id) => next[id]);
      const pad = room(boundary);
      const mainStart = (_min(_map(members, 'main')) ?? 0) - pad;
      const mainEnd = (_max(_map(members, 'main')) ?? 0) + mainSize + pad;
      const crossStart = (_min(_map(members, 'cross')) ?? 0) - pad;
      const crossEnd = (_max(_map(members, 'cross')) ?? 0) + crossSize + pad;
      _forEach(next, (spot, id) => {
        if (boundary.nodes.includes(id)) return;
        const crosses = spot.main < mainEnd && spot.main + mainSize > mainStart && spot.cross < crossEnd && spot.cross + crossSize > crossStart;
        if (!crosses) return;
        const isNearStart = spot.cross + crossSize / 2 < (crossStart + crossEnd) / 2;
        spot.cross = isNearStart ? crossStart - crossSize : crossEnd;
        // Keep going the same way past any node already waiting there.
        _forEach(next, (other, otherId) => {
          const isSame = otherId === id || other === spot;
          const shares = other.main < spot.main + mainSize && other.main + mainSize > spot.main && other.cross < spot.cross + crossSize + CROSS_GAP && other.cross + crossSize + CROSS_GAP > spot.cross;
          if (isSame || !shares) return;
          spot.cross = isNearStart ? other.cross - crossSize - CROSS_GAP : other.cross + crossSize + CROSS_GAP;
        });
      });
    });
  });
  return next;
}

function roundedPath(points: readonly Point[]): string {
  const format = (point: Point) => `${Math.round(point.x * 10) / 10} ${Math.round(point.y * 10) / 10}`;
  const towards = ({ from, to, distance }: { from: Point; to: Point; distance: number }): Point => {
    const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
    return { x: from.x + ((to.x - from.x) / length) * distance, y: from.y + ((to.y - from.y) / length) * distance };
  };
  const corners = points.slice(1, -1).map((corner, index) => {
    const before = points[index];
    const after = points[index + 2];
    const radius = Math.min(
      CORNER_RADIUS,
      Math.hypot(corner.x - before.x, corner.y - before.y) / 2,
      Math.hypot(after.x - corner.x, after.y - corner.y) / 2,
    );
    return `L${format(towards({ from: corner, to: before, distance: radius }))}Q${format(corner)} ${format(
      towards({ from: corner, to: after, distance: radius }),
    )}`;
  });
  return `M${format(points[0])}${corners.join('')}L${format(points[points.length - 1])}`;
}

export function layoutFlow({
  nodes,
  edges,
  boundaries = [],
  direction = 'row',
}: {
  nodes: readonly FlowNodeInput[];
  edges: readonly FlowEdgeInput[];
  boundaries?: readonly FlowBoundaryInput[];
  direction?: FlowDirection;
}): FlowLayout {
  const nodeIds = new Set(nodes.map((node) => node.id));
  _forEach(edges, (edge) => {
    _forEach([edge.from, edge.to], (id) => {
      if (!nodeIds.has(id)) throw new Error(`Flow edge ${edge.from} -> ${edge.to} uses unknown node "${id}"`);
    });
    if (edge.from === edge.to) throw new Error(`Flow edge ${edge.from} -> ${edge.to} points at itself`);
  });
  _forEach(boundaries, (boundary) =>
    _forEach(boundary.nodes, (id) => {
      if (!nodeIds.has(id)) throw new Error(`Flow boundary "${boundary.id}" uses unknown node "${id}"`);
    }),
  );

  const isRow = direction === 'row';
  const labelLines = nodes.map((node) => wrapText({ text: node.label, maxChars: MAX_LABEL_CHARS }));
  const detailLines = nodes.map((node) => (node.detail ? wrapText({ text: node.detail, maxChars: MAX_DETAIL_CHARS }) : []));
  const longest = (lines: string[][], size: number) =>
    _max(_flatMap(lines, (group) => group.map((line) => textWidth({ text: line, size })))) ?? 0;
  const nodeWidth = Math.max(
    MIN_NODE_WIDTH,
    Math.ceil(Math.max(longest(labelLines, LABEL_SIZE), longest(detailLines, DETAIL_SIZE))) + 2 * NODE_PAD_X,
  );
  const maxDetailRows = _max(detailLines.map((lines) => lines.length)) ?? 0;
  const nodeHeight =
    2 * NODE_PAD_Y +
    (_max(labelLines.map((lines) => lines.length)) ?? 1) * LABEL_LINE_HEIGHT +
    (maxDetailRows ? maxDetailRows * DETAIL_LINE_HEIGHT + 2 : 0);
  const mainSize = isRow ? nodeWidth : nodeHeight;
  const crossSize = isRow ? nodeHeight : nodeWidth;

  const ranks = assignRanks({ nodes, edges });
  const rankCount = (_max(_values(ranks)) ?? 0) + 1;
  const nodesByRank = _groupBy(nodes, (node) => ranks[node.id]);
  const levels = boundaryLevels(boundaries);
  const padOf = (boundary: FlowBoundaryInput) => BOUNDARY_PAD + levels[boundary.id] * (BOUNDARY_PAD + BOUNDARY_LABEL_ROW);
  const maxPad = _max(boundaries.map(padOf)) ?? 0;
  const roomMain = boundaries.length ? 2 * maxPad + (isRow ? 0 : BOUNDARY_LABEL_ROW) : 0;
  const roomCross = boundaries.length ? 2 * maxPad + (isRow ? BOUNDARY_LABEL_ROW : 0) : 0;

  // Space between ranks grows to fit the longest label on an edge that crosses it.
  const rankGaps = _times(Math.max(rankCount - 1, 0), (rank) => {
    const labelWidth =
      _max(
        edges
          .filter((edge) => edge.label && ranks[edge.from] === rank && ranks[edge.to] === rank + 1)
          .map((edge) => textWidth({ text: edge.label as string, size: EDGE_LABEL_SIZE })),
      ) ?? 0;
    // The label must also fit between the dashed borders of the boundaries on either side.
    return Math.max(MAIN_GAP + roomMain, isRow ? labelWidth + EDGE_LABEL_ROOM + roomMain : 0);
  });
  const mainStart = _times(rankCount, (rank) => rank * mainSize + _sum(rankGaps.slice(0, rank)));
  const crossStep = crossSize + CROSS_GAP + roomCross;
  const rankExtent = (rank: number) => (nodesByRank[rank]?.length ?? 0) * crossStep - CROSS_GAP - roomCross;
  const maxExtent = _max(_times(rankCount, rankExtent)) ?? 0;

  // Abstract coordinates: main runs along the ranks, cross runs across them.
  const centred: Record<string, Spot> = _fromPairs(
    _flatMap(nodesByRank, (rankNodes, rank) =>
      _map(rankNodes, (node, index) => [
        node.id,
        { main: mainStart[Number(rank)], cross: (maxExtent - rankExtent(Number(rank))) / 2 + index * crossStep },
      ]),
    ),
  );
  const placed = clearBoundaries({
    placed: centred,
    boundaries,
    room: (boundary) => padOf(boundary) + BOUNDARY_LABEL_ROW + CROSS_GAP / 2,
    mainSize,
    crossSize,
  });
  const crossEnd = (_max(_map(placed, (spot) => spot.cross)) ?? 0) + crossSize;
  const toPoint = ({ main, cross }: { main: number; cross: number }): Point =>
    isRow ? { x: main, y: cross } : { x: cross, y: main };

  const laneEdges = edges.filter((edge) => ranks[edge.to] - ranks[edge.from] > 1 || ranks[edge.to] < ranks[edge.from]);
  // Lanes start below the lowest boundary border, so a lane label never sits on the dashed line.
  const laneCross = (index: number) => crossEnd + (boundaries.length ? maxPad + LANE_LABEL_CLEARANCE : 0) + LANE_START + index * LANE_GAP;
  const nextRankEdges = edges.filter((edge) => ranks[edge.to] - ranks[edge.from] === 1);

  const placedEdges = edges.map((edge) => {
    const from = placed[edge.from];
    const to = placed[edge.to];
    const labelText = edge.label;
    const laneIndex = laneEdges.indexOf(edge);
    let corners: { main: number; cross: number }[];
    let labelAt: { main: number; cross: number };
    if (laneIndex >= 0) {
      const lane = laneCross(laneIndex);
      corners = [
        { main: from.main + mainSize / 2, cross: from.cross + crossSize },
        { main: from.main + mainSize / 2, cross: lane },
        { main: to.main + mainSize / 2, cross: lane },
        { main: to.main + mainSize / 2, cross: to.cross + crossSize },
      ];
      labelAt = { main: (corners[1].main + corners[2].main) / 2, cross: lane };
    } else if (ranks[edge.from] === ranks[edge.to]) {
      const downward = from.cross < to.cross;
      corners = [
        { main: from.main + mainSize / 2, cross: downward ? from.cross + crossSize : from.cross },
        { main: to.main + mainSize / 2, cross: downward ? to.cross : to.cross + crossSize },
      ];
      labelAt = { main: corners[0].main, cross: (corners[0].cross + corners[1].cross) / 2 };
    } else {
      const startMain = from.main + mainSize;
      const startCross = from.cross + crossSize / 2;
      const endCross = to.cross + crossSize / 2;
      const middle = (startMain + to.main) / 2;
      // In a row, an elbow's riser hugs the busier end, so edges that fan out (or in) share one trunk
      // and each label sits on its own straight leg.
      const joinsAtTarget =
        nextRankEdges.filter((other) => other.to === edge.to).length > nextRankEdges.filter((other) => other.from === edge.from).length;
      const riser = !isRow ? middle : joinsAtTarget ? to.main - RISER_INSET : startMain + RISER_INSET;
      corners =
        startCross === endCross
          ? [
              { main: startMain, cross: startCross },
              { main: to.main, cross: endCross },
            ]
          : [
              { main: startMain, cross: startCross },
              { main: riser, cross: startCross },
              { main: riser, cross: endCross },
              { main: to.main, cross: endCross },
            ];
      if (startCross === endCross) labelAt = { main: middle, cross: startCross };
      else if (!isRow) labelAt = { main: (middle + to.main) / 2, cross: endCross };
      else labelAt = joinsAtTarget ? { main: (startMain + riser) / 2, cross: startCross } : { main: (riser + to.main) / 2, cross: endCross };
    }
    const label = labelText
      ? {
          text: labelText,
          ...toPoint(isRow ? { main: labelAt.main, cross: labelAt.cross - 8 } : { main: labelAt.main, cross: labelAt.cross + 8 }),
          anchor: (isRow ? 'middle' : 'start') as 'middle' | 'start',
        }
      : undefined;
    return { key: `${edge.from}->${edge.to}`, points: corners.map(toPoint), label };
  });

  // Text is centred in the box. Baselines are offsets from the top of the box.
  const nodeRects = nodes.map((node, index) => {
    const contentHeight =
      labelLines[index].length * LABEL_LINE_HEIGHT +
      (detailLines[index].length ? detailLines[index].length * DETAIL_LINE_HEIGHT + 2 : 0);
    const top = (nodeHeight - contentHeight) / 2;
    return {
      id: node.id,
      ...toPoint(placed[node.id]),
      width: nodeWidth,
      height: nodeHeight,
      lines: labelLines[index],
      detailLines: detailLines[index],
      labelBaseline: top + 14,
      detailBaseline: top + labelLines[index].length * LABEL_LINE_HEIGHT + 2 + 12,
      highlight: Boolean(node.highlight),
    };
  });
  const rectsById = _keyBy(nodeRects, 'id');
  const boundaryRects = boundaries.map((boundary) => {
    const members = boundary.nodes.map((id) => rectsById[id]);
    const pad = padOf(boundary);
    const left = (_min(members.map((member) => member.x)) ?? 0) - pad;
    const top = (_min(members.map((member) => member.y)) ?? 0) - pad - BOUNDARY_LABEL_ROW;
    // The label sits inside the top edge, so a narrow boundary grows to hold it.
    const labelRoom = textWidth({ text: boundary.label, size: BOUNDARY_LABEL_SIZE }) + 2 * BOUNDARY_LABEL_INSET;
    const right = Math.max((_max(members.map((member) => member.x + member.width)) ?? 0) + pad, left + labelRoom);
    const bottom = (_max(members.map((member) => member.y + member.height)) ?? 0) + pad;
    return { id: boundary.id, label: boundary.label, members: [...boundary.nodes], x: left, y: top, width: right - left, height: bottom - top };
  });

  const labelBox = (label: NonNullable<(typeof placedEdges)[number]['label']>) => {
    const width = textWidth({ text: label.text, size: EDGE_LABEL_SIZE });
    const left = label.anchor === 'middle' ? label.x - width / 2 : label.x;
    return { left, right: left + width, top: label.y - 14, bottom: label.y + 4 };
  };
  const extents = [
    ..._map(nodeRects, (rect) => ({ left: rect.x, right: rect.x + rect.width, top: rect.y, bottom: rect.y + rect.height })),
    ..._map(boundaryRects, (rect) => ({ left: rect.x, right: rect.x + rect.width, top: rect.y, bottom: rect.y + rect.height })),
    ..._flatMap(placedEdges, (edge) => [
      ..._map(edge.points, (point) => ({ left: point.x, right: point.x, top: point.y, bottom: point.y })),
      ...(edge.label ? [labelBox(edge.label)] : []),
    ]),
  ];
  const shiftX = MARGIN - (_min(_map(extents, 'left')) ?? 0);
  const shiftY = MARGIN - (_min(_map(extents, 'top')) ?? 0);
  const shift = (point: Point): Point => ({ x: point.x + shiftX, y: point.y + shiftY });

  return {
    width: Math.ceil((_max(_map(extents, 'right')) ?? 0) + shiftX + MARGIN),
    height: Math.ceil((_max(_map(extents, 'bottom')) ?? 0) + shiftY + MARGIN),
    nodes: _map(nodeRects, (rect) => ({ ...rect, ...shift(rect) })),
    boundaries: _map(boundaryRects, (rect) => ({ ...rect, ...shift(rect) })),
    edges: _map(placedEdges, (edge) => ({
      key: edge.key,
      path: roundedPath(_map(edge.points, shift)),
      label: edge.label && { ...edge.label, ...shift(edge.label) },
    })),
  };
}
