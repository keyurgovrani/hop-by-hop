import _sumBy from 'lodash/sumBy';

// Advance widths of printable ASCII (space to ~) in Overpass at weight 600, in 1/100 em.
// Measured in a browser with the real font. Weight 400 is about 2% narrower, so this errs wide.
const ADVANCE = [
  25, 29, 43, 70, 60, 86, 70, 23, 36, 36, 55, 64, 24, 41, 24, 51, 65, 39, 61,
  60, 64, 61, 61, 53, 62, 61, 24, 24, 64, 64, 64, 51, 83, 70, 68, 64, 70, 62,
  57, 68, 71, 29, 55, 69, 56, 81, 71, 72, 64, 73, 68, 61, 60, 70, 67, 85, 65,
  67, 64, 39, 51, 39, 64, 49, 55, 55, 57, 53, 57, 55, 35, 57, 58, 27, 27, 55,
  28, 87, 58, 56, 57, 57, 41, 48, 39, 58, 54, 74, 56, 56, 53, 38, 29, 38, 64,
];
const FALLBACK_ADVANCE = 60;

/** Width in px of `text` drawn at `size` px, close enough to size a box around it. */
export function textWidth({ text, size }: { text: string; size: number }): number {
  const hundredths = _sumBy([...text], (character) => ADVANCE[character.charCodeAt(0) - 32] ?? FALLBACK_ADVANCE);
  return (hundredths * size) / 100;
}
