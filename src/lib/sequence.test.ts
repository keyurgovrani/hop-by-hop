import { describe, expect, it } from 'vitest';
import { layoutSequence } from './sequenceLayout';
import { clampStep, stepForKey } from './sequenceState';

describe('stepForKey', () => {
  it('moves with the arrow keys and stops at both ends', () => {
    expect(stepForKey({ key: 'ArrowRight', step: 0, total: 3 })).toBe(1);
    expect(stepForKey({ key: 'ArrowRight', step: 2, total: 3 })).toBe(2);
    expect(stepForKey({ key: 'ArrowLeft', step: 0, total: 3 })).toBe(0);
    expect(stepForKey({ key: 'End', step: 0, total: 3 })).toBe(2);
    expect(stepForKey({ key: 'Home', step: 2, total: 3 })).toBe(0);
  });

  it('ignores other keys', () => {
    expect(stepForKey({ key: 'a', step: 1, total: 3 })).toBeUndefined();
  });
});

describe('clampStep', () => {
  it('keeps the step inside the list', () => {
    expect(clampStep({ step: 9, total: 3 })).toBe(2);
    expect(clampStep({ step: -1, total: 0 })).toBe(0);
  });
});

describe('layoutSequence', () => {
  const actors = [
    { id: 'browser', label: 'Browser' },
    { id: 'dns', label: 'DNS resolver' },
  ];

  it('places actors in columns and one message per row', () => {
    const layout = layoutSequence({
      actors,
      messages: [
        { from: 'browser', to: 'dns', label: 'A example.com?' },
        { from: 'dns', to: 'browser', label: '192.0.2.10' },
      ],
    });
    expect(layout.actors[1].x).toBeGreaterThan(layout.actors[0].x);
    expect(layout.messages[1].y).toBeGreaterThan(layout.messages[0].y);
    expect(layout.messages[0].path).toMatch(/^M\d+ \d+H\d+$/);
  });

  it('draws a message to the same actor as a loop', () => {
    const layout = layoutSequence({ actors, messages: [{ from: 'dns', to: 'dns', label: 'check cache' }] });
    expect(layout.messages[0].labelAnchor).toBe('start');
  });

  it('rejects a message that names an unknown actor', () => {
    expect(() => layoutSequence({ actors, messages: [{ from: 'browser', to: 'ghost', label: 'x' }] })).toThrow(/ghost/);
  });
});
