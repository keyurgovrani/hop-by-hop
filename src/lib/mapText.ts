import _sumBy from 'lodash/sumBy';
import _maxBy from 'lodash/maxBy';

// Overpass is not available at build time, so label widths are estimated from character classes.
const NARROW = new Set("iljtfrI.,:;!|'() /-");
const WIDE = new Set('mwMW');

function charEm(char: string): number {
  if (NARROW.has(char)) return char === ' ' ? 0.27 : 0.32;
  if (WIDE.has(char)) return 0.9;
  if (/[A-Z]/.test(char)) return 0.66;
  if (/[0-9]/.test(char)) return 0.58;
  return 0.55;
}

export function estimateTextWidth({ text, fontSize, weight = 500 }: { text: string; fontSize: number; weight?: number }): number {
  const bold = weight >= 700 ? 1.06 : 1;
  return _sumBy([...text], charEm) * fontSize * bold * 1.04;
}

/** Greedy word wrap. A word longer than the limit stays whole. */
export function wrapLabel({ text, maxChars }: { text: string; maxChars: number }): string[] {
  return text.split(' ').reduce<string[]>((lines, word) => {
    const last = lines[lines.length - 1];
    if (last !== undefined && `${last} ${word}`.length <= maxChars) return [...lines.slice(0, -1), `${last} ${word}`];
    return [...lines, word];
  }, []);
}

export function widestLine({ lines, fontSize, weight }: { lines: readonly string[]; fontSize: number; weight?: number }): number {
  const widest = _maxBy(lines, (line) => estimateTextWidth({ text: line, fontSize, weight }));
  return widest === undefined ? 0 : estimateTextWidth({ text: widest, fontSize, weight });
}
