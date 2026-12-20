import { describe, expect, it } from 'vitest';
import { LINES } from '@data/lines';
import { lineColourCss } from './lineCss';

describe('lineColourCss', () => {
  it('declares every line for night on :root and for day under data-theme light', () => {
    const css = lineColourCss(LINES);
    expect(css).toContain(`:root{--hbh-line-network:#58C4DC;`);
    expect(css).toContain(`:root[data-theme='light']{--hbh-line-network:#087EA4;`);
    LINES.forEach((line) => expect(css.match(new RegExp(`--hbh-line-${line.id}:`, 'g'))).toHaveLength(2));
  });
});
