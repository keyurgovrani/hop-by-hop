#!/usr/bin/env node
// Checks the theme's contrast from the real values: the hex colours in src/styles/theme.css, the nine
// line colours in src/data/lines.ts, and the colour-mix percentages written in the CSS.
// Text needs 4.5:1. Lines, borders and fills need 3:1.
//
// Usage: node scripts/check-contrast.mjs        prints the table, exits 1 on any miss
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import _flatMap from 'lodash/flatMap.js';
import _map from 'lodash/map.js';
import _filter from 'lodash/filter.js';
import _find from 'lodash/find.js';
import _includes from 'lodash/includes.js';
import _max from 'lodash/max.js';
import _min from 'lodash/min.js';
import _values from 'lodash/values.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TEXT = 4.5;
const GRAPHIC = 3;

const readCss = (relativePath) => readFileSync(path.join(ROOT, relativePath), 'utf8');

const toRgb = (hex) => _map([1, 3, 5], (start) => parseInt(hex.slice(start, start + 2), 16));
const toHex = (rgb) => `#${_map(rgb, (channel) => Math.round(channel).toString(16).padStart(2, '0')).join('')}`;

// color-mix(in srgb, first <percent>%, second)
const mix = ({ first, second, percent }) => {
  const [firstRgb, secondRgb] = [toRgb(first), toRgb(second)];
  return toHex(_map(firstRgb, (channel, index) => (channel * percent + secondRgb[index] * (100 - percent)) / 100));
};

const luminance = (hex) => {
  const [red, green, blue] = _map(toRgb(hex), (channel) => {
    const unit = channel / 255;
    return unit <= 0.03928 ? unit / 12.92 : ((unit + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
};

const contrast = ({ foreground, background }) => {
  const [foregroundLuminance, backgroundLuminance] = [luminance(foreground), luminance(background)];
  return (_max([foregroundLuminance, backgroundLuminance]) + 0.05) / (_min([foregroundLuminance, backgroundLuminance]) + 0.05);
};

// The first percentage after `property:` in a CSS file, such as 80 in "color-mix(in srgb, var(--x) 80%, ...)".
const mixPercent = ({ css, property }) => {
  const match = new RegExp(`(?:^|[\\s;{])${property}:[^;]*?color-mix\\(in srgb, [^%]*? (\\d+)%`).exec(css);
  if (!match) throw new Error(`No color-mix percentage found for ${property}`);
  return Number(match[1]);
};

const tokensOf = ({ block, theme }) => {
  const read = (name) => new RegExp(`--hbh-${name}:\\s*(#[0-9a-fA-F]{6})`).exec(block)?.[1];
  const tokens = { page: read('page'), panel: read('panel'), ink: read('ink'), muted: read('muted'), rule: read('rule'), accent: read('accent'), code: read('code') };
  if (_includes(_values(tokens), undefined)) throw new Error(`Missing a ${theme} token in src/styles/theme.css`);
  return tokens;
};

export async function computeContrast() {
  const theme = readCss('src/styles/theme.css');
  const { LINES } = await import(pathToFileURL(path.join(ROOT, 'src/data/lines.ts')).href);
  const lineTextPercent = mixPercent({ css: theme, property: '--hbh-line-text' });
  const bulletPercent = mixPercent({ css: theme.slice(theme.indexOf('.hbh-bullet {')), property: 'background' });
  const hoverPercent = mixPercent({ css: theme, property: '--hbh-accent-hover' });
  const edgePercent = mixPercent({ css: theme, property: '--hbh-control-edge' });
  const washPercent = mixPercent({ css: theme, property: '--hbh-line-wash' });
  const destructivePercent = mixPercent({ css: readCss('src/styles/tailwind.css'), property: '--destructive' });
  const layout = readCss('src/styles/layout.css');
  const filledFocusPercent = mixPercent({ css: layout.slice(layout.indexOf('.hbh-button:focus-visible')), property: '--hbh-focus-tint' });
  // :root is the night map. The day map sits in the data-theme='light' block.
  const blocks = {
    dark: /:root\s*\{([^}]*)\}/.exec(theme)[1],
    light: /:root\[data-theme='light'\]\s*\{([^}]*)\}/.exec(theme)[1],
  };

  const rows = _flatMap(['light', 'dark'], (mode) => {
    const { page, panel, ink, muted, rule, accent, code } = tokensOf({ block: blocks[mode], theme: mode });
    const edge = mix({ first: muted, second: rule, percent: edgePercent });
    const colour = mode === 'light' ? 'day' : 'night';
    const lineOf = (id) => _find([...LINES], { id }).colour[colour];
    const toRow = ({ label, foreground, background, needs }) => ({ mode, label, foreground, background, needs, ratio: contrast({ foreground, background }) });
    const fixed = [
      { label: 'ink on page', foreground: ink, background: page, needs: TEXT },
      { label: 'ink on panel', foreground: ink, background: panel, needs: TEXT },
      { label: 'muted on page', foreground: muted, background: page, needs: TEXT },
      { label: 'muted on panel', foreground: muted, background: panel, needs: TEXT },
      { label: 'accent link on page', foreground: accent, background: page, needs: TEXT },
      { label: 'accent fill on page', foreground: accent, background: page, needs: GRAPHIC },
      { label: 'accent fill on panel', foreground: accent, background: panel, needs: GRAPHIC },
      { label: 'page-coloured label on accent fill', foreground: page, background: accent, needs: TEXT },
      { label: 'page-coloured label on hovered accent fill', foreground: page, background: mix({ first: accent, second: ink, percent: hoverPercent }), needs: TEXT },
      { label: 'page-coloured label on focused accent fill', foreground: page, background: mix({ first: ink, second: accent, percent: filledFocusPercent }), needs: TEXT },
      { label: 'destructive text on page', foreground: mix({ first: lineOf('security'), second: ink, percent: destructivePercent }), background: page, needs: TEXT },
      { label: 'destructive text on panel', foreground: mix({ first: lineOf('security'), second: ink, percent: destructivePercent }), background: panel, needs: TEXT },
      { label: 'ink on code', foreground: ink, background: code, needs: TEXT },
      { label: 'control edge on page', foreground: edge, background: page, needs: GRAPHIC },
      { label: 'control edge on panel', foreground: edge, background: panel, needs: GRAPHIC },
    ];
    const perLine = _flatMap([...LINES], (line) => {
      const lineColour = line.colour[colour];
      const lineText = mix({ first: lineColour, second: ink, percent: lineTextPercent });
      const wash = mix({ first: lineColour, second: page, percent: washPercent });
      return [
        { label: `${line.id} line on page`, foreground: lineColour, background: page, needs: GRAPHIC },
        { label: `${line.id} line text on page`, foreground: lineText, background: page, needs: TEXT },
        { label: `${line.id} line text on panel`, foreground: lineText, background: panel, needs: TEXT },
        { label: `${line.id} line text on wash`, foreground: lineText, background: wash, needs: TEXT },
        { label: `${line.id} bullet letter`, foreground: page, background: mix({ first: lineColour, second: ink, percent: bulletPercent }), needs: TEXT },
      ];
    });
    return _map([...fixed, ...perLine], toRow);
  });
  return { rows, failures: _filter(rows, (row) => row.ratio < row.needs) };
}

const isCli = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isCli) {
  const { rows, failures } = await computeContrast();
  const report = (row) => `${row.mode.padEnd(5)} ${row.label.padEnd(44)} ${row.foreground} on ${row.background}  ${row.ratio.toFixed(2).padStart(5)}:1  needs ${row.needs}:1  ${row.ratio >= row.needs ? 'ok' : 'FAIL'}`;
  console.log(_map(rows, report).join('\n'));
  console.log(failures.length === 0 ? `\n${rows.length} pairs checked. No problems.` : `\n${rows.length} pairs checked. ${failures.length} below the bar.`);
  process.exit(failures.length === 0 ? 0 : 1);
}
