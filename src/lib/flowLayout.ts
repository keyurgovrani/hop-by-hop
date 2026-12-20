import _flatMap from 'lodash/flatMap';
import _filter from 'lodash/filter';
import _find from 'lodash/find';
import _forEach from 'lodash/forEach';
import _fromPairs from 'lodash/fromPairs';
import _groupBy from 'lodash/groupBy';
import _keyBy from 'lodash/keyBy';
import _map from 'lodash/map';
import _max from 'lodash/max';
import _mapValues from 'lodash/mapValues';
import _min from 'lodash/min';
import _minBy from 'lodash/minBy';
import _partition from 'lodash/partition';
import _range from 'lodash/range';
import _reduce from 'lodash/reduce';
import _sum from 'lodash/sum';
import _some from 'lodash/some';
import _sortBy from 'lodash/sortBy';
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

export type LabelAnchor = 'start' | 'middle' | 'end';

export interface PlacedFlowEdge {
  key: string;
  path: string;
  label?: { text: string; x: number; y: number; anchor: LabelAnchor };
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
const TRACK_STEP = 10;
const LABEL_END_MARGIN = 12;
const MIN_LABEL_SEGMENT = 16;
const LABEL_BOX_PAD = 2;
const BOUNDARY_LABEL_CLEARANCE = 8;
const MAX_LABEL_SEARCH_STEPS = 5000;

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

interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

interface LabelSpot {
  x: number;
  y: number;
  anchor: LabelAnchor;
}

const boxesOverlap = ({ first, second }: { first: Box; second: Box }) =>
  first.left < second.right && first.right > second.left && first.top < second.bottom && first.bottom > second.top;

const boxContains = ({ outer, inner }: { outer: Box; inner: Box }) =>
  inner.left >= outer.left && inner.right <= outer.right && inner.top >= outer.top && inner.bottom <= outer.bottom;

const growBox = ({ box, by }: { box: Box; by: number }): Box => ({
  left: box.left - by,
  right: box.right + by,
  top: box.top - by,
  bottom: box.bottom + by,
});

// The area an edge label covers, from its measured text width.
function labelBoxOf({ text, spot }: { text: string; spot: LabelSpot }): Box {
  const width = textWidth({ text, size: EDGE_LABEL_SIZE });
  const left = spot.anchor === 'middle' ? spot.x - width / 2 : spot.anchor === 'end' ? spot.x - width : spot.x;
  return { left, right: left + width, top: spot.y - 14, bottom: spot.y + 4 };
}

// Places for a label along its own edge: above a straight leg (centred, then near either end)
// or beside an upright leg (a few heights along it, on either side). Longer legs come first.
function labelSpotsAlong({ points }: { points: readonly Point[] }): LabelSpot[] {
  const lengthOf = ({ start, end }: { start: Point; end: Point }) => Math.hypot(end.x - start.x, end.y - start.y);
  const legs = _sortBy(
    _filter(
      _map(points.slice(1), (end, index) => ({ start: points[index], end })),
      (leg) => lengthOf(leg) >= MIN_LABEL_SEGMENT,
    ),
    (leg) => -lengthOf(leg),
  );
  const [flatLegs, uprightLegs] = _partition(legs, (leg) => leg.start.y === leg.end.y);
  const flat = _flatMap(flatLegs, ({ start, end }): LabelSpot[] => {
    const left = Math.min(start.x, end.x);
    const right = Math.max(start.x, end.x);
    const y = start.y - 8;
    return [
      { x: (left + right) / 2, y, anchor: 'middle' },
      { x: left + LABEL_END_MARGIN, y, anchor: 'start' },
      { x: right - LABEL_END_MARGIN, y, anchor: 'end' },
    ];
  });
  const upright = _flatMap(uprightLegs, ({ start, end }) =>
    _flatMap([0.5, 0.25, 0.75], (fraction): LabelSpot[] => {
      const y = start.y + (end.y - start.y) * fraction + 4;
      return [
        { x: start.x + 8, y, anchor: 'start' },
        { x: start.x - 8, y, anchor: 'end' },
      ];
    }),
  );
  return [...flat, ...upright];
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
  const crossStart = _min(_map(placed, (spot) => spot.cross)) ?? 0;
  const laneClearance = boundaries.length ? maxPad + LANE_LABEL_CLEARANCE : 0;
  // Lanes start past the outermost boundary border, so a lane label never sits on the dashed line.
  const laneCrossBelow = (index: number) => crossEnd + laneClearance + LANE_START + index * LANE_GAP;
  const laneCrossAbove = (index: number) =>
    crossStart - laneClearance - (boundaries.length ? BOUNDARY_LABEL_ROW : 0) - LANE_START - index * LANE_GAP;
  // A lane leaves a box on the side facing it. Another box of the same rank on that side is in the way.
  const isBlocked = ({ id, side }: { id: string; side: 'above' | 'below' }) => {
    const spot = placed[id];
    return _some(
      placed,
      (other, otherId) =>
        otherId !== id &&
        other.main < spot.main + mainSize &&
        other.main + mainSize > spot.main &&
        (side === 'below' ? other.cross >= spot.cross + crossSize : other.cross + crossSize <= spot.cross),
    );
  };
  const isClear = (edge: FlowEdgeInput, side: 'above' | 'below') =>
    !isBlocked({ id: edge.from, side }) && !isBlocked({ id: edge.to, side });
  const sideOf = (edge: FlowEdgeInput) => (!isClear(edge, 'below') && isClear(edge, 'above') ? 'above' : 'below');
  const lanesBySide = _groupBy(laneEdges, sideOf);
  const nextRankEdges = edges.filter((edge) => ranks[edge.to] - ranks[edge.from] === 1);

  // Edges that fan out of one box (or into one) share a trunk. Each trunk gets its own riser track,
  // so the trunks of unrelated edges never run along each other.
  const joinsAtTarget = (edge: FlowEdgeInput) =>
    _filter(nextRankEdges, (other) => other.to === edge.to).length > _filter(nextRankEdges, (other) => other.from === edge.from).length;
  const centreCross = (id: string) => placed[id].cross + crossSize / 2;
  const trunkKey = (edge: FlowEdgeInput) => `${ranks[edge.from]}:${joinsAtTarget(edge) ? `to:${edge.to}` : `from:${edge.from}`}`;
  const trunks = _groupBy(
    _filter(nextRankEdges, (edge) => centreCross(edge.from) !== centreCross(edge.to)),
    trunkKey,
  );
  const tracks: Record<string, number> = {};
  const claimed: { side: string; track: number; start: number; end: number }[] = [];
  _forEach(trunks, (trunk, key) => {
    const crosses = _flatMap(trunk, (edge) => [centreCross(edge.from), centreCross(edge.to)]);
    const start = _min(crosses) ?? 0;
    const end = _max(crosses) ?? 0;
    const side = key.split(':').slice(0, 2).join(':');
    const track =
      _find(_range(claimed.length + 1), (candidate) =>
        !_some(claimed, (other) => other.side === side && other.track === candidate && other.start < end && other.end > start),
      ) ?? 0;
    claimed.push({ side, track, start, end });
    tracks[key] = track;
  });

  const placedEdges = edges.map((edge) => {
    const from = placed[edge.from];
    const to = placed[edge.to];
    const labelText = edge.label;
    const laneSide = laneEdges.includes(edge) ? sideOf(edge) : undefined;
    let corners: { main: number; cross: number }[];
    let labelAt: { main: number; cross: number };
    if (laneSide) {
      const isAbove = laneSide === 'above';
      const laneIndex = lanesBySide[laneSide].indexOf(edge);
      const lane = isAbove ? laneCrossAbove(laneIndex) : laneCrossBelow(laneIndex);
      const exit = (spot: Spot) => spot.cross + (isAbove ? 0 : crossSize);
      corners = [
        { main: from.main + mainSize / 2, cross: exit(from) },
        { main: from.main + mainSize / 2, cross: lane },
        { main: to.main + mainSize / 2, cross: lane },
        { main: to.main + mainSize / 2, cross: exit(to) },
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
      const isJoining = joinsAtTarget(edge);
      const track = (tracks[trunkKey(edge)] ?? 0) * TRACK_STEP;
      const riser = !isRow ? middle : isJoining ? to.main - RISER_INSET - track : startMain + RISER_INSET + track;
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
      else labelAt = isJoining ? { main: (startMain + riser) / 2, cross: startCross } : { main: (riser + to.main) / 2, cross: endCross };
    }
    const label = labelText
      ? {
          text: labelText,
          ...toPoint(isRow ? { main: labelAt.main, cross: labelAt.cross - 8 } : { main: labelAt.main, cross: labelAt.cross + 8 }),
          anchor: (isRow ? 'middle' : 'start') as LabelAnchor,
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
  const grownBoundaryRects = boundaries.map((boundary) => {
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

  const arrowBoxes = _flatMap(placedEdges, (edge) =>
    _map(edge.points.slice(1), (end, index) => {
      const start = edge.points[index];
      return {
        key: edge.key,
        box: { left: Math.min(start.x, end.x), right: Math.max(start.x, end.x), top: Math.min(start.y, end.y), bottom: Math.max(start.y, end.y) },
      };
    }),
  );
  const boundaryLabelBox = (rect: { label: string; x: number; y: number }): Box => ({
    left: rect.x + BOUNDARY_LABEL_INSET,
    right: rect.x + BOUNDARY_LABEL_INSET + textWidth({ text: rect.label, size: BOUNDARY_LABEL_SIZE }),
    top: rect.y + 5,
    bottom: rect.y + 20,
  });
  const boxOf = (rect: { x: number; y: number; width: number; height: number }): Box => ({
    left: rect.x,
    right: rect.x + rect.width,
    top: rect.y,
    bottom: rect.y + rect.height,
  });
  // An arrow that enters a boundary from above can land on its label. Grow the border outwards
  // so the label slides left of the arrow, unless that would swallow a box or cut another border.
  const boundaryRects = _map(grownBoundaryRects, (rect) => {
    const labelBox = boundaryLabelBox(rect);
    const hits = _filter(arrowBoxes, ({ box }) => boxesOverlap({ first: labelBox, second: growBox({ box, by: BOUNDARY_LABEL_CLEARANCE }) }));
    if (hits.length === 0) return rect;
    const slide = _max(_map(hits, ({ box }) => labelBox.right - (box.left - BOUNDARY_LABEL_CLEARANCE))) ?? 0;
    const wider = { ...rect, x: rect.x - slide, width: rect.width + slide };
    const swallowsBox = _some(nodeRects, (node) => !rect.members.includes(node.id) && boxesOverlap({ first: boxOf(wider), second: boxOf(node) }));
    const cutsBorder = _some(
      grownBoundaryRects,
      (other) =>
        other.id !== rect.id &&
        boxesOverlap({ first: boxOf(wider), second: boxOf(other) }) &&
        !boxContains({ outer: boxOf(wider), inner: boxOf(other) }) &&
        !boxContains({ outer: boxOf(other), inner: boxOf(wider) }),
    );
    return slide > 0 && !swallowsBox && !cutsBorder ? wider : rect;
  });

  // Each label goes to the first spot on its own edge that touches no box, no other label, no border and no other arrow.
  const obstacles = {
    nodes: _map(nodeRects, (node) => growBox({ box: boxOf(node), by: LABEL_BOX_PAD })),
    boundaryLabels: _map(boundaryRects, boundaryLabelBox),
    boundaries: _map(boundaryRects, boxOf),
  };
  const spotsByEdge = _map(placedEdges, (edge) => (edge.label ? [edge.label, ...labelSpotsAlong({ points: edge.points })] : []));
  // An edge with few places to put its label chooses first, so it is not left with none.
  const order = _filter(
    _sortBy(_range(placedEdges.length), (index) => spotsByEdge[index].length),
    (index) => Boolean(placedEdges[index].label),
  );
  const crowding = ({ index, spot, taken }: { index: number; spot: LabelSpot; taken: readonly Box[] }) => {
    const box = labelBoxOf({ text: placedEdges[index].label!.text, spot });
    return (
      _filter(taken, (other) => boxesOverlap({ first: box, second: other })).length +
      _filter(obstacles.nodes, (node) => boxesOverlap({ first: box, second: node })).length +
      _filter(obstacles.boundaryLabels, (other) => boxesOverlap({ first: box, second: other })).length +
      _filter(obstacles.boundaries, (area) => boxesOverlap({ first: box, second: area }) && !boxContains({ outer: area, inner: box })).length +
      _filter(arrowBoxes, (arrow) => arrow.key !== placedEdges[index].key && boxesOverlap({ first: box, second: arrow.box })).length
    );
  };
  // Backtracking, because one label parked mid-leg can leave its neighbour no room. The step
  // budget keeps a hopeless diagram from searching for long.
  let steps = MAX_LABEL_SEARCH_STEPS;
  const fill = ({ depth, taken }: { depth: number; taken: readonly Box[] }): LabelSpot[] | undefined => {
    if (depth === order.length) return [];
    const index = order[depth];
    return _reduce<LabelSpot, LabelSpot[] | undefined>(
      spotsByEdge[index],
      (found, spot) => {
        if (found || steps-- <= 0 || crowding({ index, spot, taken }) > 0) return found;
        const rest = fill({ depth: depth + 1, taken: [...taken, labelBoxOf({ text: placedEdges[index].label!.text, spot })] });
        return rest && [{ x: spot.x, y: spot.y, anchor: spot.anchor }, ...rest];
      },
      undefined,
    );
  };
  // With no way to clear every label, each takes the spot where it is least crowded.
  const leastCrowded = () =>
    _reduce(
      order,
      (chosen, index) => {
        const taken = _map(chosen, (spot, other) => labelBoxOf({ text: placedEdges[Number(other)].label!.text, spot }));
        return { ...chosen, [index]: _minBy(spotsByEdge[index], (spot) => crowding({ index, spot, taken }))! };
      },
      {} as Record<number, LabelSpot>,
    );
  const cleared = fill({ depth: 0, taken: [] });
  const chosenSpots: Record<number, LabelSpot> = cleared ? _fromPairs(_map(order, (index, depth) => [index, cleared[depth]])) : leastCrowded();
  const placedLabelEdges = _map(placedEdges, (edge, index) => ({
    ...edge,
    label: edge.label && { text: edge.label.text, x: chosenSpots[index].x, y: chosenSpots[index].y, anchor: chosenSpots[index].anchor },
  }));

  const extents = [
    ..._map(nodeRects, (rect) => boxOf(rect)),
    ..._map(boundaryRects, (rect) => boxOf(rect)),
    ..._flatMap(placedLabelEdges, (edge) => [
      ..._map(edge.points, (point) => ({ left: point.x, right: point.x, top: point.y, bottom: point.y })),
      ...(edge.label ? [labelBoxOf({ text: edge.label.text, spot: edge.label })] : []),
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
    edges: _map(placedLabelEdges, (edge) => ({
      key: edge.key,
      path: roundedPath(_map(edge.points, shift)),
      label: edge.label && { ...edge.label, ...shift(edge.label) },
    })),
  };
}
