import { describe, expect, it } from 'vitest';
import { computeContrast } from './check-contrast.mjs';

describe('theme contrast', () => {
  it('keeps every text pair at 4.5:1 and every line, edge and fill at 3:1 in both themes', async () => {
    const { rows, failures } = await computeContrast();
    expect(rows.length).toBeGreaterThan(100);
    expect(failures.map((row) => `${row.mode} ${row.label} ${row.ratio.toFixed(2)}`)).toEqual([]);
  });
});
