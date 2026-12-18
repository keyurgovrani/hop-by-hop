import type { Line } from '@data/lines';

// Emits --hbh-line-<id> for both maps from lines.ts, so a new line needs no CSS edit.
// Starlight starts dark, so :root is the night map and data-theme="light" is the day map.
export function lineColourCss(lines: readonly Line[]): string {
  const declare = (mode: 'day' | 'night') =>
    lines.map((line) => `--hbh-line-${line.id}:${line.colour[mode]};`).join('');
  return `:root{${declare('night')}}:root[data-theme='light']{${declare('day')}}`;
}
