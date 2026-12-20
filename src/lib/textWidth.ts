import _sumBy from 'lodash/sumBy';

// Advance widths of printable ASCII (space to ~) in Geist at weight 600, in 1/100 em.
// Measured in a browser with the real font. Weight 400 is about 4% narrower, so this errs wide.
const ADVANCE = [
  24, 24, 38, 55, 66, 82, 68, 19, 31, 31, 42, 57, 22, 42, 22, 51, 68, 43, 64,
  64, 64, 66, 62, 54, 64, 62, 31, 31, 55, 55, 55, 58, 94, 71, 70, 72, 71, 62,
  60, 73, 72, 29, 62, 67, 59, 90, 75, 76, 66, 76, 69, 67, 58, 70, 71, 99, 66,
  61, 58, 38, 49, 38, 45, 56, 27, 58, 62, 58, 62, 59, 43, 62, 60, 27, 31, 63,
  30, 89, 60, 60, 62, 62, 41, 55, 43, 60, 58, 84, 63, 57, 57, 40, 28, 40, 52,
];
const FALLBACK_ADVANCE = 60;

/** Width in px of `text` drawn at `size` px, close enough to size a box around it. */
export function textWidth({ text, size }: { text: string; size: number }): number {
  const hundredths = _sumBy([...text], (character) => ADVANCE[character.charCodeAt(0) - 32] ?? FALLBACK_ADVANCE);
  return (hundredths * size) / 100;
}
