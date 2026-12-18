// Geometry for the transit map: rounded octilinear paths, points along them, and rotated boxes
// for collision tests. Pure functions only. Units are map pixels, y grows downward.
import _every from 'lodash/every';
import _find from 'lodash/find';
import _flatMap from 'lodash/flatMap';
import _forEach from 'lodash/forEach';
import _map from 'lodash/map';
import _some from 'lodash/some';
import _times from 'lodash/times';

export interface Point {
  x: number;
  y: number;
}

/** A point on a path plus the direction of travel there, in radians. */
export interface Pose extends Point {
  heading: number;
}

interface LinePiece {
  kind: 'line';
  from: Point;
  to: Point;
  start: number;
  length: number;
  heading: number;
}

interface ArcPiece {
  kind: 'arc';
  center: Point;
  radius: number;
  /** Angle of the arc's first point as seen from the centre. */
  startAngle: number;
  /** Signed sweep. Positive turns clockwise on screen. */
  sweep: number;
  start: number;
  length: number;
  heading: number;
}

type Piece = LinePiece | ArcPiece;

export interface RoundedPath {
  /** SVG path data. */
  d: string;
  length: number;
  pieces: readonly Piece[];
}

const EPSILON = 1e-9;

const distance = (from: Point, to: Point) => Math.hypot(to.x - from.x, to.y - from.y);
const unit = (from: Point, to: Point): Point => {
  const length = distance(from, to);
  return { x: (to.x - from.x) / length, y: (to.y - from.y) / length };
};
const round = (value: number) => Math.round(value * 100) / 100;
const fmt = (point: Point) => `${round(point.x)} ${round(point.y)}`;

/** True when a segment runs horizontally, vertically or at exactly 45 degrees. */
export function isOctilinear({ from, to }: { from: Point; to: Point }): boolean {
  const dx = Math.abs(to.x - from.x);
  const dy = Math.abs(to.y - from.y);
  return dx === 0 || dy === 0 || dx === dy;
}

// Where each corner starts and stops rounding. The radius shrinks when a neighbouring
// segment is too short to hold the full curve.
function cornerAt({ before, vertex, after, radius }: { before: Point; vertex: Point; after: Point; radius: number }) {
  const incoming = unit(before, vertex);
  const outgoing = unit(vertex, after);
  const cross = incoming.x * outgoing.y - incoming.y * outgoing.x;
  const dot = incoming.x * outgoing.x + incoming.y * outgoing.y;
  const turn = Math.acos(Math.max(-1, Math.min(1, dot)));
  if (Math.abs(cross) < EPSILON || turn < EPSILON) return undefined;
  const room = Math.min(distance(before, vertex), distance(vertex, after)) / 2;
  const trim = Math.min(radius * Math.tan(turn / 2), room);
  const fitted = trim / Math.tan(turn / 2);
  const side = Math.sign(cross);
  const entry = { x: vertex.x - incoming.x * trim, y: vertex.y - incoming.y * trim };
  const exit = { x: vertex.x + outgoing.x * trim, y: vertex.y + outgoing.y * trim };
  const center = { x: entry.x - side * incoming.y * fitted, y: entry.y + side * incoming.x * fitted };
  return { entry, exit, center, radius: fitted, turn: side * turn };
}

export function roundedPath({ points, radius }: { points: readonly Point[]; radius: number }): RoundedPath {
  if (points.length < 2) return { d: '', length: 0, pieces: [] };
  const corners = _map(points, (vertex, index) =>
    index === 0 || index === points.length - 1
      ? undefined
      : cornerAt({ before: points[index - 1], vertex, after: points[index + 1], radius }),
  );
  const pieces: Piece[] = [];
  let travelled = 0;
  let cursor = points[0];
  const lineTo = (target: Point) => {
    const length = distance(cursor, target);
    if (length > EPSILON) {
      pieces.push({ kind: 'line', from: cursor, to: target, start: travelled, length, heading: Math.atan2(target.y - cursor.y, target.x - cursor.x) });
      travelled += length;
    }
    cursor = target;
  };
  const dParts = [`M${fmt(points[0])}`];
  _forEach(corners, (corner, index) => {
    if (!corner) return;
    lineTo(corner.entry);
    const length = corner.radius * Math.abs(corner.turn);
    const startAngle = Math.atan2(corner.entry.y - corner.center.y, corner.entry.x - corner.center.x);
    const heading = Math.atan2(points[index].y - points[index - 1].y, points[index].x - points[index - 1].x);
    pieces.push({ kind: 'arc', center: corner.center, radius: corner.radius, startAngle, sweep: corner.turn, start: travelled, length, heading });
    travelled += length;
    cursor = corner.exit;
    dParts.push(`L${fmt(corner.entry)}`, `A${round(corner.radius)} ${round(corner.radius)} 0 0 ${corner.turn > 0 ? 1 : 0} ${fmt(corner.exit)}`);
  });
  lineTo(points[points.length - 1]);
  dParts.push(`L${fmt(points[points.length - 1])}`);
  return { d: dParts.join(''), length: travelled, pieces };
}

/** The point `at` map pixels along the path, clamped to its ends. */
export function poseAt({ path, at }: { path: RoundedPath; at: number }): Pose {
  if (path.pieces.length === 0) return { x: 0, y: 0, heading: 0 };
  const clamped = Math.max(0, Math.min(path.length, at));
  const piece = _find(path.pieces, (candidate) => clamped <= candidate.start + candidate.length + EPSILON) ?? path.pieces[path.pieces.length - 1];
  const local = clamped - piece.start;
  if (piece.kind === 'line') {
    const along = piece.length === 0 ? 0 : local / piece.length;
    return {
      x: piece.from.x + (piece.to.x - piece.from.x) * along,
      y: piece.from.y + (piece.to.y - piece.from.y) * along,
      heading: piece.heading,
    };
  }
  const angle = piece.startAngle + piece.sweep * (local / piece.length);
  return {
    x: piece.center.x + piece.radius * Math.cos(angle),
    y: piece.center.y + piece.radius * Math.sin(angle),
    heading: piece.heading + piece.sweep * (local / piece.length),
  };
}

/** Distances along a path for `count` stations spread evenly, ends included. One station sits mid-path. */
export function evenOffsets({ count, length }: { count: number; length: number }): number[] {
  if (count <= 0) return [];
  if (count === 1) return [length / 2];
  return _times(count, (index) => (length * index) / (count - 1));
}

/** The path as short straight chords, for collision tests. Arcs become a few chords each. */
export function pathChords({ path }: { path: RoundedPath }): Array<{ from: Point; to: Point }> {
  return _flatMap(path.pieces, (piece) => {
    if (piece.kind === 'line') return [{ from: piece.from, to: piece.to }];
    const steps = Math.max(2, Math.ceil(Math.abs(piece.sweep) / (Math.PI / 8)));
    const pointOnArc = (step: number) => {
      const angle = piece.startAngle + (piece.sweep * step) / steps;
      return { x: piece.center.x + piece.radius * Math.cos(angle), y: piece.center.y + piece.radius * Math.sin(angle) };
    };
    return _times(steps, (step) => ({ from: pointOnArc(step), to: pointOnArc(step + 1) }));
  });
}

/** A rotated rectangle. `angle` is in radians. */
export interface Box {
  x: number;
  y: number;
  halfWidth: number;
  halfHeight: number;
  angle: number;
}

export function chordBox({ from, to, thickness }: { from: Point; to: Point; thickness: number }): Box {
  return {
    x: (from.x + to.x) / 2,
    y: (from.y + to.y) / 2,
    halfWidth: distance(from, to) / 2,
    halfHeight: thickness / 2,
    angle: Math.atan2(to.y - from.y, to.x - from.x),
  };
}

function cornersOf({ x, y, halfWidth, halfHeight, angle }: Box): Point[] {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return _map(
    [
      [-halfWidth, -halfHeight],
      [halfWidth, -halfHeight],
      [halfWidth, halfHeight],
      [-halfWidth, halfHeight],
    ],
    ([offsetX, offsetY]) => ({ x: x + offsetX * cos - offsetY * sin, y: y + offsetX * sin + offsetY * cos }),
  );
}

export function boundsOf(box: Box) {
  const corners = cornersOf(box);
  const xs = _map(corners, 'x');
  const ys = _map(corners, 'y');
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
}

/** Separating-axis test. `gap` is the clear space required between the boxes. */
export function boxesOverlap({ first, second, gap = 0 }: { first: Box; second: Box; gap?: number }): boolean {
  const grown = (box: Box): Box => ({ ...box, halfWidth: box.halfWidth + gap / 2, halfHeight: box.halfHeight + gap / 2 });
  const [left, right] = [grown(first), grown(second)];
  const axes = _flatMap([left, right], (box) => [
    { x: Math.cos(box.angle), y: Math.sin(box.angle) },
    { x: -Math.sin(box.angle), y: Math.cos(box.angle) },
  ]);
  const leftCorners = cornersOf(left);
  const rightCorners = cornersOf(right);
  return _every(axes, (axis) => {
    const project = (corners: Point[]) => _map(corners, (corner) => corner.x * axis.x + corner.y * axis.y);
    const [leftProjected, rightProjected] = [project(leftCorners), project(rightCorners)];
    return Math.max(...leftProjected) >= Math.min(...rightProjected) && Math.max(...rightProjected) >= Math.min(...leftProjected);
  });
}

/** A round or pill-shaped station: every point within `radius` of the segment. A dot has `from` equal to `to`. */
export interface Capsule {
  from: Point;
  to: Point;
  radius: number;
}

const toLocal = ({ point, box }: { point: Point; box: Box }): Point => {
  const [offsetX, offsetY] = [point.x - box.x, point.y - box.y];
  const [cos, sin] = [Math.cos(-box.angle), Math.sin(-box.angle)];
  return { x: offsetX * cos - offsetY * sin, y: offsetX * sin + offsetY * cos };
};

function distanceToSegment({ point, from, to }: { point: Point; from: Point; to: Point }): number {
  const [spanX, spanY] = [to.x - from.x, to.y - from.y];
  const lengthSquared = spanX * spanX + spanY * spanY;
  const along = lengthSquared === 0 ? 0 : Math.min(1, Math.max(0, ((point.x - from.x) * spanX + (point.y - from.y) * spanY) / lengthSquared));
  return Math.hypot(point.x - (from.x + along * spanX), point.y - (from.y + along * spanY));
}

const orientation = ({ first, second, third }: { first: Point; second: Point; third: Point }) =>
  Math.sign((second.x - first.x) * (third.y - first.y) - (second.y - first.y) * (third.x - first.x));

const segmentsCross = ({ from, to, start, end }: { from: Point; to: Point; start: Point; end: Point }) =>
  orientation({ first: from, second: to, third: start }) !== orientation({ first: from, second: to, third: end }) &&
  orientation({ first: start, second: end, third: from }) !== orientation({ first: start, second: end, third: to });

/** Shortest gap between a capsule's outline and a box. Zero or less means they touch. */
export function capsuleBoxGap({ capsule, box }: { capsule: Capsule; box: Box }): number {
  const [from, to] = [toLocal({ point: capsule.from, box }), toLocal({ point: capsule.to, box })];
  const { halfWidth, halfHeight } = box;
  const corners = [
    { x: -halfWidth, y: -halfHeight },
    { x: halfWidth, y: -halfHeight },
    { x: halfWidth, y: halfHeight },
    { x: -halfWidth, y: halfHeight },
  ];
  const insideBox = (point: Point) => Math.abs(point.x) <= halfWidth && Math.abs(point.y) <= halfHeight;
  const crossesEdge = _some(corners, (corner, index) => segmentsCross({ from, to, start: corner, end: corners[(index + 1) % 4] }));
  if (insideBox(from) || insideBox(to) || crossesEdge) return -capsule.radius;
  const toBox = (point: Point) => Math.hypot(Math.max(Math.abs(point.x) - halfWidth, 0), Math.max(Math.abs(point.y) - halfHeight, 0));
  const nearest = Math.min(toBox(from), toBox(to), ..._map(corners, (corner) => distanceToSegment({ point: corner, from, to })));
  return nearest - capsule.radius;
}
