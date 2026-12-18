import { describe, expect, it } from 'vitest';
import { mapScale } from './mapScale';

describe('mapScale', () => {
  it('keeps the drawn size when the container is wide enough', () => {
    expect(mapScale({ available: 1400, width: 1360 })).toBe(1);
    expect(mapScale({ available: 1360, width: 1360 })).toBe(1);
  });

  it('shrinks the map to the container width', () => {
    expect(mapScale({ available: 680, width: 1360 })).toBe(0.5);
  });
});
