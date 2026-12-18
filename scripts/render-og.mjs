#!/usr/bin/env node
// Renders public/og.png, the 1200 by 630 link preview image, from an HTML page drawn here.
// It uses the day palette, the Overpass font from node_modules and the line colours in src/data/lines.ts.
//
// Usage: node scripts/render-og.mjs [--out public/og.png] [--html /tmp/og.html]
// Playwright comes from the repo's node_modules, PLAYWRIGHT_CORE, or the global @playwright/cli install.
import { createRequire } from 'node:module';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import _keyBy from 'lodash/keyBy.js';
import _map from 'lodash/map.js';
import _mapValues from 'lodash/mapValues.js';
import _sortBy from 'lodash/sortBy.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WIDTH = 1200;
const HEIGHT = 630;
const PAGE = '#ffffff';
const INK = '#0f2233';
const MUTED = '#51606f';

function readFlags(argv) {
  const flags = {};
  argv.forEach((token, index) => {
    if (token.startsWith('--')) flags[token.slice(2)] = argv[index + 1];
  });
  return flags;
}

function loadPlaywright() {
  const requireFromRepo = createRequire(path.join(ROOT, 'package.json'));
  const candidates = [process.env.PLAYWRIGHT_CORE, 'playwright-core', '/opt/homebrew/lib/node_modules/@playwright/cli/node_modules/playwright-core'].filter(Boolean);
  for (const candidate of candidates) {
    try {
      return requireFromRepo(candidate);
    } catch {
      // try the next candidate
    }
  }
  throw new Error('playwright-core not found. Set PLAYWRIGHT_CORE to its folder.');
}

// The newest Chromium that Playwright already downloaded, for when its own pinned revision is missing.
function findChromium() {
  const cache = path.join(homedir(), 'Library/Caches/ms-playwright');
  if (!existsSync(cache)) return undefined;
  const folders = readdirSync(cache).filter((name) => /^chromium-\d+$/.test(name));
  const newest = _sortBy(folders, (name) => Number(name.split('-')[1])).pop();
  if (!newest) return undefined;
  const app = path.join(cache, newest, 'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing');
  return existsSync(app) ? app : undefined;
}

// The nine line colours (day palette), read from the one file that owns them.
async function loadLines() {
  const { LINES } = await import(pathToFileURL(path.join(ROOT, 'src/data/lines.ts')).href);
  return LINES;
}

// The map is a bundle of nine parallel tracks, one per line, that bends down and back up.
// Every track is one polyline. Interchange stations are pills that span two neighbouring tracks.
const MAP = { left: 72, right: 1128, top: 372, gap: 19, bendDown: 30, bendAt: [330, 800], run: 44 };

function trackPath({ row, start, end }) {
  const y = MAP.top + row * MAP.gap;
  const [first, second] = MAP.bendAt;
  const points = [
    [start, y],
    [first, y],
    [first + MAP.run, y + MAP.bendDown],
    [second, y + MAP.bendDown],
    [second + MAP.run, y],
    [end, y],
  ];
  return _map(points, ([x, py], index) => `${index === 0 ? 'M' : 'L'}${x} ${py}`).join(' ');
}

// Where a track sits at a given x, so a station dot lands on the line.
function trackY({ row, x }) {
  const y = MAP.top + row * MAP.gap;
  const [first, second] = MAP.bendAt;
  if (x <= first) return y;
  if (x < first + MAP.run) return y + ((x - first) / MAP.run) * MAP.bendDown;
  if (x <= second) return y + MAP.bendDown;
  if (x < second + MAP.run) return y + MAP.bendDown - ((x - second) / MAP.run) * MAP.bendDown;
  return y;
}

// start and end are x positions. stops are x positions of stations on that track.
const TRACKS = [
  { id: 'network', start: 72, end: 1128, stops: [150, 250, 480, 620, 900, 1020] },
  { id: 'containers', start: 72, end: 1060, stops: [180, 420, 700, 980] },
  { id: 'kubernetes', start: 72, end: 1128, stops: [210, 340, 560, 760, 940, 1060] },
  { id: 'cloud', start: 72, end: 1000, stops: [120, 300, 520, 860, 960] },
  { id: 'security', start: 72, end: 1128, stops: [240, 450, 660, 880, 1090] },
  { id: 'identity', start: 72, end: 940, stops: [160, 380, 600, 820] },
  { id: 'delivery', start: 72, end: 1128, stops: [200, 400, 740, 1000] },
  { id: 'operations', start: 72, end: 1060, stops: [140, 340, 580, 790, 1040] },
  { id: 'express', start: 72, end: 1128, stops: [100, 230, 380, 540, 700, 850, 990, 1100] },
];

// Pairs of neighbouring tracks that meet at one station, as [upperTrackId, x].
const INTERCHANGES = [
  ['kubernetes', 340],
  ['network', 480],
  ['containers', 700],
  ['security', 660],
  ['delivery', 400],
  ['kubernetes', 940],
  ['operations', 790],
  ['cloud', 300],
];

function mapSvg(lines) {
  const colourOf = _mapValues(_keyBy(lines, 'id'), (line) => line.colour.day);
  const rowOf = _mapValues(_keyBy(_map(TRACKS, (track, row) => ({ ...track, row })), 'id'), 'row');
  const strokes = _map(TRACKS, (track, row) => {
    const d = trackPath({ row, start: track.start, end: track.end });
    if (track.id === 'express') {
      // The express route is a double line: ink with a white core.
      return `<path d="${d}" stroke="${INK}" stroke-width="12"/><path d="${d}" stroke="${PAGE}" stroke-width="4"/>`;
    }
    return `<path d="${d}" stroke="${colourOf[track.id]}" stroke-width="12"/>`;
  }).join('');
  const dots = _map(TRACKS, (track, row) =>
    _map(track.stops, (x) => `<circle cx="${x}" cy="${trackY({ row, x })}" r="6" fill="${PAGE}" stroke="${INK}" stroke-width="3"/>`).join(''),
  ).join('');
  const pills = _map(INTERCHANGES, ([upper, x]) => {
    const row = rowOf[upper];
    const top = trackY({ row, x }) - 11;
    const bottom = trackY({ row: row + 1, x }) + 11;
    return `<rect x="${x - 11}" y="${top}" width="22" height="${bottom - top}" rx="11" fill="${PAGE}" stroke="${INK}" stroke-width="3.5"/>`;
  }).join('');
  return `<svg width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}" style="position:absolute;inset:0" fill="none" stroke-linecap="round" stroke-linejoin="round">${strokes}${dots}${pills}</svg>`;
}

function page({ lines, fontData }) {
  return `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face{font-family:'Overpass';src:url(data:font/woff2;base64,${fontData}) format('woff2');font-weight:100 900}
html,body{margin:0;width:${WIDTH}px;height:${HEIGHT}px;background:${PAGE};font-family:'Overpass',sans-serif;color:${INK};overflow:hidden}
.stage{position:relative;width:${WIDTH}px;height:${HEIGHT}px}
h1{position:absolute;left:72px;top:60px;margin:0;font-size:112px;line-height:1.05;font-weight:800;letter-spacing:-2px}
p{position:absolute;left:72px;top:196px;width:820px;margin:0;font-size:44px;line-height:1.2;font-weight:500;color:${MUTED}}
</style></head><body><div class="stage"><h1>Hop by Hop</h1><p>Follow one request from your browser to a pod, and back.</p>${mapSvg(lines)}</div></body></html>`;
}

async function main() {
  const flags = readFlags(process.argv.slice(2));
  const out = path.resolve(ROOT, flags.out ?? 'public/og.png');
  const fontFile = path.join(ROOT, 'node_modules/@fontsource-variable/overpass/files/overpass-latin-wght-normal.woff2');
  const html = page({ lines: await loadLines(), fontData: readFileSync(fontFile).toString('base64') });
  if (flags.html) writeFileSync(flags.html, html);

  const { chromium } = loadPlaywright();
  const browser = await chromium.launch({ headless: true, executablePath: findChromium() });
  try {
    const browserPage = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: 1 });
    await browserPage.setContent(html);
    await browserPage.evaluate(() => document.fonts.ready);
    await browserPage.screenshot({ path: out, clip: { x: 0, y: 0, width: WIDTH, height: HEIGHT } });
  } finally {
    await browser.close();
  }
  console.log(`wrote ${path.relative(ROOT, out)}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
