import { describe, expect, it } from 'vitest';
import { shouldFlipTip } from './tooltipFlip';

describe('term tooltip flip', () => {
  it('stays put when the tooltip fits to the right', () => {
    expect(shouldFlipTip({ left: 300, tipWidth: 320, viewportWidth: 1024 })).toBe(false);
    expect(shouldFlipTip({ left: 704, tipWidth: 320, viewportWidth: 1024 })).toBe(false);
  });

  it('flips when the right edge would cut it off', () => {
    expect(shouldFlipTip({ left: 705, tipWidth: 320, viewportWidth: 1024 })).toBe(true);
    expect(shouldFlipTip({ left: 850, tipWidth: 320, viewportWidth: 1024 })).toBe(true);
  });
});
