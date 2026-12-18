import { describe, expect, it } from 'vitest';
import { boxesOverlap, capsuleBoxGap, chordBox, evenOffsets, isOctilinear, pathChords, poseAt, roundedPath } from './mapShapes';

const corner = [
  { x: 0, y: 0 },
  { x: 100, y: 0 },
  { x: 100, y: 100 },
];

describe('roundedPath', () => {
  it('cuts a right angle short by the curve and keeps both ends', () => {
    const path = roundedPath({ points: corner, radius: 20 });
    expect(path.length).toBeCloseTo(200 - 40 + (Math.PI / 2) * 20, 5);
    expect(poseAt({ path, at: 0 })).toMatchObject({ x: 0, y: 0 });
    expect(poseAt({ path, at: path.length })).toMatchObject({ x: 100, y: 100 });
  });

  it('keeps every point on the curve one radius from its centre', () => {
    const path = roundedPath({ points: corner, radius: 20 });
    const middle = poseAt({ path, at: 80 + (Math.PI / 4) * 20 });
    expect(Math.hypot(middle.x - 80, middle.y - 20)).toBeCloseTo(20, 5);
    expect(middle.heading).toBeCloseTo(Math.PI / 4, 5);
  });

  it('turns a 45 degree bend with the same rules', () => {
    const path = roundedPath({ points: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 200, y: 100 }], radius: 30 });
    const end = poseAt({ path, at: path.length });
    expect(end).toMatchObject({ x: 200, y: 100 });
    expect(end.heading).toBeCloseTo(Math.PI / 4, 5);
  });

  it('shrinks the radius when the segments are too short', () => {
    const path = roundedPath({ points: [{ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 20, y: 20 }], radius: 50 });
    expect(path.length).toBeGreaterThan(0);
    expect(path.d).not.toContain('NaN');
  });

  it('gives an empty path for fewer than two points and a safe pose', () => {
    const path = roundedPath({ points: [{ x: 5, y: 5 }], radius: 10 });
    expect(path).toMatchObject({ d: '', length: 0 });
    expect(poseAt({ path, at: 10 })).toEqual({ x: 0, y: 0, heading: 0 });
  });

  it('makes chords that follow the path', () => {
    const path = roundedPath({ points: corner, radius: 20 });
    const chords = pathChords({ path });
    expect(chords[0].from).toEqual({ x: 0, y: 0 });
    expect(chords[chords.length - 1].to).toEqual({ x: 100, y: 100 });
  });
});

describe('evenOffsets', () => {
  it('spreads stations over the whole path with both ends used', () => {
    expect(evenOffsets({ count: 3, length: 100 })).toEqual([0, 50, 100]);
  });
  it('puts a single station mid-path and nothing for none', () => {
    expect(evenOffsets({ count: 1, length: 100 })).toEqual([50]);
    expect(evenOffsets({ count: 0, length: 100 })).toEqual([]);
  });
});

describe('isOctilinear', () => {
  it('accepts horizontal, vertical and 45 degree segments only', () => {
    expect(isOctilinear({ from: { x: 0, y: 0 }, to: { x: 5, y: 0 } })).toBe(true);
    expect(isOctilinear({ from: { x: 0, y: 0 }, to: { x: 0, y: 5 } })).toBe(true);
    expect(isOctilinear({ from: { x: 0, y: 0 }, to: { x: 5, y: -5 } })).toBe(true);
    expect(isOctilinear({ from: { x: 0, y: 0 }, to: { x: 5, y: 4 } })).toBe(false);
  });
});

describe('boxesOverlap', () => {
  const flat = { x: 0, y: 0, halfWidth: 50, halfHeight: 5, angle: 0 };
  it('tells a rotated box that clears a flat one from one that cuts it', () => {
    const rising = chordBox({ from: { x: 60, y: -10 }, to: { x: 120, y: -70 }, thickness: 10 });
    const crossing = chordBox({ from: { x: 20, y: 40 }, to: { x: 20, y: -40 }, thickness: 10 });
    expect(boxesOverlap({ first: flat, second: rising })).toBe(false);
    expect(boxesOverlap({ first: flat, second: crossing })).toBe(true);
  });
  it('counts a near miss as an overlap when a gap is required', () => {
    const near = { x: 0, y: 12, halfWidth: 50, halfHeight: 5, angle: 0 };
    expect(boxesOverlap({ first: flat, second: near })).toBe(false);
    expect(boxesOverlap({ first: flat, second: near, gap: 4 })).toBe(true);
  });
});

describe('capsuleBoxGap', () => {
  const flat = { x: 0, y: 0, halfWidth: 50, halfHeight: 5, angle: 0 };
  const dot = (x: number, y: number) => ({ from: { x, y }, to: { x, y }, radius: 10 });
  it('measures from the outline of a dot, not its bounding square', () => {
    expect(capsuleBoxGap({ capsule: dot(0, 25), box: flat })).toBeCloseTo(10);
    expect(capsuleBoxGap({ capsule: dot(0, 12), box: flat })).toBeLessThan(0);
  });
  it('reads a pill as the whole stretch between its ends', () => {
    const upright = { from: { x: 0, y: 20 }, to: { x: 0, y: 60 }, radius: 10 };
    expect(capsuleBoxGap({ capsule: upright, box: flat })).toBeCloseTo(5);
    const through = { from: { x: 0, y: -40 }, to: { x: 0, y: 40 }, radius: 10 };
    expect(capsuleBoxGap({ capsule: through, box: flat })).toBeLessThan(0);
  });
});
