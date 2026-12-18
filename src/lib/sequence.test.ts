import { describe, expect, it } from 'vitest';
import { layoutSequence, wrapToWidth } from './sequenceLayout';
import { textWidth } from './textWidth';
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

  it('wraps a label that is wider than its arrow and drops the arrow to fit the lines', () => {
    const label = 'GET the temporary credentials for the attached role with the session token';
    const layout = layoutSequence({
      actors,
      messages: [
        { from: 'browser', to: 'dns', label },
        { from: 'dns', to: 'browser', label: 'ok' },
      ],
    });
    const [long] = layout.messages;
    expect(long.labelLines.length).toBeGreaterThan(1);
    long.labelLines.forEach((line) => expect(textWidth({ text: line, size: 13 })).toBeLessThanOrEqual(190 - 24));
    // The extra label lines sit above the arrow, so the arrow drops to make room for them.
    expect(long.y).toBeGreaterThan(layout.headerHeight + 36);
  });

  it('widens the columns when one word is wider than the arrow', () => {
    const word = 'x'.repeat(40);
    const layout = layoutSequence({ actors, messages: [{ from: 'browser', to: 'dns', label: word }] });
    expect(layout.actors[1].x - layout.actors[0].x).toBeGreaterThan(190);
  });

  it('wraps a long actor name inside its box and grows the header', () => {
    const layout = layoutSequence({
      actors: [{ id: 'ns', label: 'example.com name server' }, { id: 'b', label: 'B' }],
      messages: [{ from: 'ns', to: 'b', label: 'ok' }],
    });
    expect(layout.actors[0].lines.length).toBeGreaterThan(1);
    layout.actors[0].lines.forEach((line) => expect(textWidth({ text: line, size: 14 })).toBeLessThanOrEqual(layout.actorWidth));
    expect(layout.headerHeight).toBeGreaterThan(40);
  });

  it('keeps a loop label inside the drawing width', () => {
    const layout = layoutSequence({ actors, messages: [{ from: 'dns', to: 'dns', label: 'look the name up in the local cache first' }] });
    const [loop] = layout.messages;
    const widest = Math.max(...loop.labelLines.map((line) => textWidth({ text: line, size: 13 })));
    expect(loop.labelX + widest).toBeLessThanOrEqual(layout.width);
  });

  it('rejects a message that names an unknown actor', () => {
    expect(() => layoutSequence({ actors, messages: [{ from: 'browser', to: 'ghost', label: 'x' }] })).toThrow(/ghost/);
  });
});

describe('wrapToWidth', () => {
  it('breaks on drawn width and keeps a long word whole', () => {
    expect(wrapToWidth({ text: 'one two three', maxWidth: 40, size: 13 }).length).toBeGreaterThan(1);
    expect(wrapToWidth({ text: 'internationalization', maxWidth: 10, size: 13 })).toEqual(['internationalization']);
  });
});
