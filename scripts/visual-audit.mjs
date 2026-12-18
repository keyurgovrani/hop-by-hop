#!/usr/bin/env node
// Visual audit of every lesson page, in a real browser.
//
// What it does: opens each lesson at 1440px and 390px wide, in the day and night themes, and
// prints one line per problem: console errors, page overflow, elements wider than their
// container, diagram text outside its box or on top of other text, arrows drawn over each
// other or through labels, tiny diagram text and text below WCAG contrast.
//
// Usage (build first, then serve with `pnpm preview --port <free-port>`):
//   node scripts/visual-audit.mjs --base http://127.0.0.1:4391
//   node scripts/visual-audit.mjs --only network/dns --out /tmp/audit.json
//   node scripts/visual-audit.mjs --shots /tmp/shots --shot-pages network/dns,cloud/vpc
//
// Flags: --base, --only <substring[,substring]>, --out <json file>, --shots <dir>,
// --shot-pages <list>, --all (home, line and glossary pages too), --concurrency <n>.
// Playwright comes from the repo's node_modules, or from PLAYWRIGHT_CORE (path to playwright-core),
// or from the global @playwright/cli install.
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import _countBy from 'lodash/countBy.js';
import _groupBy from 'lodash/groupBy.js';
import _map from 'lodash/map.js';
import _orderBy from 'lodash/orderBy.js';
import _partition from 'lodash/partition.js';
import _sortBy from 'lodash/sortBy.js';
import _uniqBy from 'lodash/uniqBy.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const VIEWPORTS = [
  { name: '1440', width: 1440, height: 900 },
  { name: '390', width: 390, height: 844 },
];
const THEMES = ['light', 'dark'];

function parseArgs(argv) {
  const flags = {};
  argv.forEach((token, index) => {
    if (!token.startsWith('--')) return;
    const next = argv[index + 1];
    flags[token.slice(2)] = next === undefined || next.startsWith('--') ? true : next;
  });
  return {
    base: flags.base || 'http://127.0.0.1:4321',
    only: flags.only ? String(flags.only).split(',') : [],
    out: flags.out,
    shots: flags.shots,
    shotPages: flags['shot-pages'] ? String(flags['shot-pages']).split(',') : [],
    all: Boolean(flags.all),
    concurrency: Number(flags.concurrency || VIEWPORTS.length * THEMES.length),
  };
}

function loadPlaywright() {
  const requireFromRepo = createRequire(path.join(ROOT, 'package.json'));
  const candidates = [
    process.env.PLAYWRIGHT_CORE,
    'playwright-core',
    '/opt/homebrew/lib/node_modules/@playwright/cli/node_modules/playwright-core',
  ].filter(Boolean);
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

// Lesson pages are the dist folders two levels deep: dist/<line>/<slug>/index.html.
function listPages({ all }) {
  const dist = path.join(ROOT, 'dist');
  const found = [];
  const walk = (folder, depth) => {
    for (const name of readdirSync(folder)) {
      const full = path.join(folder, name);
      if (!statSync(full).isDirectory() || name.startsWith('_') || name === 'pagefind') continue;
      if (existsSync(path.join(full, 'index.html')) && (all || depth === 2)) {
        found.push(`/${path.relative(dist, full)}/`);
      }
      walk(full, depth + 1);
    }
  };
  walk(dist, 1);
  return all ? ['/', ...found] : found;
}

// Runs inside the page, so it is plain DOM code with no imports.
// eslint-disable-next-line no-undef
function auditInPage({ tinyTextPx }) {
  const problems = [];
  const colourCanvas = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  colourCanvas.canvas.width = colourCanvas.canvas.height = 1;
  const colourCache = new Map();

  const parseColour = (css) => {
    if (colourCache.has(css)) return colourCache.get(css);
    if (css === 'none' || css === 'transparent') return { red: 0, green: 0, blue: 0, alpha: 0 };
    colourCanvas.clearRect(0, 0, 1, 1);
    colourCanvas.fillStyle = '#000';
    colourCanvas.fillStyle = css;
    colourCanvas.fillRect(0, 0, 1, 1);
    const [red, green, blue, alpha] = colourCanvas.getImageData(0, 0, 1, 1).data;
    const parsed = { red, green, blue, alpha: alpha / 255 };
    colourCache.set(css, parsed);
    return parsed;
  };
  const over = ({ top, bottom }) => ({
    red: top.red * top.alpha + bottom.red * (1 - top.alpha),
    green: top.green * top.alpha + bottom.green * (1 - top.alpha),
    blue: top.blue * top.alpha + bottom.blue * (1 - top.alpha),
    alpha: 1,
  });
  const luminance = (colour) => {
    const channel = (value) => {
      const unit = value / 255;
      return unit <= 0.03928 ? unit / 12.92 : ((unit + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * channel(colour.red) + 0.7152 * channel(colour.green) + 0.0722 * channel(colour.blue);
  };
  const ratio = (first, second) => {
    const [light, dark] = [luminance(first), luminance(second)].sort((left, right) => right - left);
    return (light + 0.05) / (dark + 0.05);
  };
  const hex = (colour) =>
    `#${[colour.red, colour.green, colour.blue].map((value) => Math.round(value).toString(16).padStart(2, '0')).join('')}`;

  const describe = (element) => {
    if (!element) return '?';
    const classes = typeof element.className === 'string' ? element.className : element.getAttribute('class') || '';
    const label = `${element.localName}${element.id ? `#${element.id}` : ''}${classes ? `.${classes.trim().split(/\s+/).slice(0, 2).join('.')}` : ''}`;
    const text = (element.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40);
    const figure = element.closest && element.closest('figure');
    const title = figure && figure.querySelector('svg title, [aria-label]');
    const where = title ? ` in figure "${(title.textContent || title.getAttribute('aria-label') || '').slice(0, 40)}"` : '';
    return `${label}${text ? ` "${text}"` : ''}${where}`;
  };
  const add = (type, element, detail) => problems.push({ type, element: describe(element), detail });
  const rectOf = (element) => element.getBoundingClientRect();
  const overlapArea = (first, second) =>
    Math.max(0, Math.min(first.right, second.right) - Math.max(first.left, second.left)) *
    Math.max(0, Math.min(first.bottom, second.bottom) - Math.max(first.top, second.top));
  const contains = ({ outer, inner, slack }) =>
    inner.left >= outer.left - slack && inner.right <= outer.right + slack && inner.top >= outer.top - slack && inner.bottom <= outer.bottom + slack;
  const centre = (rect) => ({ x: (rect.left + rect.right) / 2, y: (rect.top + rect.bottom) / 2 });
  const holdsPoint = ({ rect, point }) => point.x >= rect.left && point.x <= rect.right && point.y >= rect.top && point.y <= rect.bottom;
  const isGone = (element) => {
    const style = getComputedStyle(element);
    return style.display === 'none' || style.visibility === 'hidden' || element.getClientRects().length === 0;
  };

  // 1. Page overflow.
  const root = document.documentElement;
  if (root.scrollWidth > root.clientWidth + 1) {
    add('page-overflow', root, `scrollWidth ${root.scrollWidth} > viewport ${root.clientWidth}`);
  }

  // 2. Elements wider than their container, and scroll areas that scroll sideways.
  const viewportWidth = root.clientWidth;
  const clipsX = (element) => /(auto|scroll|hidden|clip)/.test(getComputedStyle(element).overflowX);
  const nearestClipper = (element) => {
    for (let parent = element.parentElement; parent && parent !== document.body && parent !== root; parent = parent.parentElement) {
      if (clipsX(parent)) return parent;
    }
    return undefined;
  };
  const insideSvg = (element) => element.closest('svg') !== null && element.localName !== 'svg';
  for (const element of document.body.querySelectorAll('*')) {
    if (insideSvg(element) || ['script', 'style', 'noscript'].includes(element.localName)) continue;
    const style = getComputedStyle(element);
    if (style.display === 'none' || style.display === 'contents' || style.position === 'fixed' || style.position === 'absolute') continue;
    const rect = rectOf(element);
    if (rect.width === 0 || rect.height === 0) continue;
    if (['auto', 'scroll'].includes(style.overflowX) && element.scrollWidth > element.clientWidth + 1 && element !== document.body) {
      const isCode = element.matches('pre, .expressive-code, .expressive-code *');
      const isFigure = element.classList.contains('hbh-figure-scroll');
      const isTable = element.localName === 'table' || element.querySelector(':scope > table');
      // On a phone a figure or table may scroll inside its own box. On a desktop screen it may not.
      const phoneFallback = viewportWidth < 600 && (isFigure || isTable);
      const type = isFigure ? 'figure-scrolls-sideways' : isTable ? 'table-scrolls-sideways' : 'scrolls-sideways';
      if (!isCode) add(phoneFallback ? `info:${type}` : type, element, `content ${element.scrollWidth}px in ${element.clientWidth}px`);
    }
    if (nearestClipper(element)) continue;
    if (rect.right > viewportWidth + 1 || rect.left < -1) {
      add('wide-element', element, `spans ${Math.round(rect.left)} to ${Math.round(rect.right)} in a ${viewportWidth}px viewport`);
      continue;
    }
    const parent = element.parentElement;
    if (!parent || parent === document.body || parent === root) continue;
    const parentRect = rectOf(parent);
    if (getComputedStyle(parent).display === 'contents') continue;
    // Wide figures break out of the text column on purpose; their own scroll box handles the rest.
    if (element.matches('starlight-theme-select select, figure.hbh-figure')) continue;
    if (rect.right > parentRect.right + 5 || rect.left < parentRect.left - 5) {
      add('wider-than-container', element, `${Math.round(rect.width)}px inside a ${Math.round(parentRect.width)}px ${parent.localName}`);
    }
  }

  // 3. Diagram checks, for Flow, Sequence and hand-drawn Figure SVG.
  const diagramSvgs = [...document.querySelectorAll('figure.hbh-figure svg')].filter((svg) => !svg.classList.contains('hbh-sprite') && !isGone(svg));
  for (const svg of diagramSvgs) {
    const svgRect = rectOf(svg);
    const matrix = svg.getScreenCTM();
    const scale = matrix ? matrix.a : 1;
    const texts = [...svg.querySelectorAll('text')]
      .filter((text) => (text.textContent || '').trim() && !isGone(text))
      .map((text) => ({ element: text, rect: rectOf(text) }));
    const shapes = [...svg.querySelectorAll('rect, ellipse, circle')]
      .filter((shape) => !isGone(shape) && !shape.closest('marker, defs'))
      .map((shape) => ({ element: shape, rect: rectOf(shape), isBoundary: shape.classList.contains('hbh-boundary') || getComputedStyle(shape).strokeDasharray !== 'none' }))
      .filter((shape) => shape.rect.width > 4 && shape.rect.height > 4 && shape.rect.width * shape.rect.height < svgRect.width * svgRect.height * 0.85);
    const boxes = shapes.filter((shape) => !shape.isBoundary);
    const boundaries = shapes.filter((shape) => shape.isBoundary);

    for (const text of texts) {
      const textCentre = centre(text.rect);
      const container = boxes
        .filter((box) => holdsPoint({ rect: box.rect, point: textCentre }))
        .sort((left, right) => left.rect.width * left.rect.height - right.rect.width * right.rect.height)[0];
      if (container && !contains({ outer: container.rect, inner: text.rect, slack: 1 })) {
        const overflow = Math.round(Math.max(text.rect.right - container.rect.right, container.rect.left - text.rect.left, text.rect.bottom - container.rect.bottom, container.rect.top - text.rect.top));
        add('text-outside-box', text.element, `sticks out of its box by ${overflow}px`);
      }
      if (!contains({ outer: svgRect, inner: text.rect, slack: 1 })) add('text-clipped', text.element, 'runs past the svg edge');
      if (!container) {
        for (const box of boxes) {
          if (overlapArea(text.rect, box.rect) > 4) add('label-on-box', text.element, `overlaps the box at ${Math.round(box.rect.left)},${Math.round(box.rect.top)}`);
        }
      }
      for (const boundary of boundaries) {
        const touches = overlapArea(text.rect, boundary.rect) > 0;
        if (touches && !contains({ outer: boundary.rect, inner: text.rect, slack: -1 })) {
          add('boundary-cuts-text', text.element, 'the dashed border runs through this text');
        }
      }
      const fontSize = parseFloat(getComputedStyle(text.element).fontSize) * scale;
      if (fontSize < tinyTextPx) add('tiny-text', text.element, `drawn at ${fontSize.toFixed(1)}px`);
    }
    for (let first = 0; first < texts.length; first++) {
      for (let second = first + 1; second < texts.length; second++) {
        const left = texts[first].rect;
        const right = texts[second].rect;
        const shrink = (rect) => ({ left: rect.left + 1, right: rect.right - 1, top: rect.top + 2, bottom: rect.bottom - 2 });
        if (overlapArea(shrink(left), shrink(right)) > 2) {
          add('text-overlap', texts[first].element, `overlaps "${(texts[second].element.textContent || '').trim().slice(0, 30)}"`);
        }
      }
    }
    for (let first = 0; first < boxes.length; first++) {
      for (let second = first + 1; second < boxes.length; second++) {
        const nested = contains({ outer: boxes[first].rect, inner: boxes[second].rect, slack: 1 }) || contains({ outer: boxes[second].rect, inner: boxes[first].rect, slack: 1 });
        if (!nested && overlapArea(boxes[first].rect, boxes[second].rect) > 16) add('boxes-overlap', boxes[first].element, 'overlaps another box');
      }
    }
    for (const box of boxes) {
      for (const boundary of boundaries) {
        const touches = overlapArea(box.rect, boundary.rect) > 0;
        if (touches && !contains({ outer: boundary.rect, inner: box.rect, slack: 1 })) add('boundary-cuts-box', box.element, 'the dashed border runs through this box');
      }
    }
    // Flow tags nodes and boundaries, so a boundary holding a node it does not list is caught here.
    for (const boundary of boundaries) {
      const members = (boundary.element.dataset.members || '').split(' ').filter(Boolean);
      if (!members.length) continue;
      for (const box of boxes) {
        const nodeId = box.element.closest('[data-node-id]')?.dataset.nodeId;
        if (!nodeId) continue;
        const inside = contains({ outer: boundary.rect, inner: box.rect, slack: 1 });
        if (inside && !members.includes(nodeId)) add('boundary-holds-stranger', box.element, `sits inside "${boundary.element.dataset.label}" but is not listed in it`);
        if (!inside && members.includes(nodeId)) add('boundary-misses-member', box.element, `is listed in "${boundary.element.dataset.label}" but sits outside it`);
      }
    }

    // Arrows: sampled screen-space points of every drawn path with an arrowhead.
    const arrows = [...svg.querySelectorAll('path[marker-end], line[marker-end], polyline[marker-end]')]
      .filter((arrow) => !isGone(arrow) && typeof arrow.getTotalLength === 'function')
      .map((arrow) => {
        const length = arrow.getTotalLength();
        const arrowMatrix = arrow.getScreenCTM();
        const step = 3;
        const points = [];
        for (let at = 0; at <= length; at += step) {
          const point = arrow.getPointAtLength(at);
          points.push({
            x: arrowMatrix.a * point.x + arrowMatrix.c * point.y + arrowMatrix.e,
            y: arrowMatrix.b * point.x + arrowMatrix.d * point.y + arrowMatrix.f,
            at,
            length,
          });
        }
        const [from, to] = (arrow.dataset.edge || '').split('->');
        return { element: arrow, points, from, to, group: arrow.closest('g') };
      });
    for (const arrow of arrows) {
      const hit = new Set();
      for (const point of arrow.points) {
        for (const text of texts) {
          if (arrow.group && arrow.group !== svg && arrow.group.contains(text.element) && arrow.group.querySelectorAll('path').length === 1) continue;
          if (hit.has(text.element)) continue;
          const inner = { left: text.rect.left + 1, right: text.rect.right - 1, top: text.rect.top + 2, bottom: text.rect.bottom - 2 };
          if (holdsPoint({ rect: inner, point })) {
            hit.add(text.element);
            add('arrow-through-text', arrow.element, `crosses "${(text.element.textContent || '').trim().slice(0, 30)}"`);
          }
        }
      }
    }
    const cells = new Map();
    arrows.forEach((arrow, arrowIndex) => {
      for (const point of arrow.points) {
        if (point.at < 16 || point.length - point.at < 16) continue;
        const key = `${Math.round(point.x / 3)},${Math.round(point.y / 3)}`;
        const owners = cells.get(key) || new Set();
        owners.add(arrowIndex);
        cells.set(key, owners);
      }
    });
    const sharedSamples = new Map();
    for (const owners of cells.values()) {
      const list = [...owners];
      for (let first = 0; first < list.length; first++) {
        for (let second = first + 1; second < list.length; second++) {
          const key = `${list[first]}:${list[second]}`;
          sharedSamples.set(key, (sharedSamples.get(key) || 0) + 1);
        }
      }
    }
    for (const [key, count] of sharedSamples) {
      const [first, second] = key.split(':').map(Number);
      const left = arrows[first];
      const right = arrows[second];
      // Arrows that fan out of one node or into one node share a trunk on purpose.
      const related = left.from && (left.from === right.from || left.to === right.to);
      if (!related && count >= 8) add('arrows-overlap', left.element, `runs along another arrow for about ${count * 3}px`);
    }
    // Sequence labels wider than the arrow they sit on.
    for (const message of svg.querySelectorAll('.hbh-message')) {
      const label = message.querySelector('text');
      const arrowPath = message.querySelector('path');
      if (!label || !arrowPath) continue;
      const labelRect = rectOf(label);
      const arrowRect = rectOf(arrowPath);
      if (arrowRect.width > 60 && labelRect.width > arrowRect.width + 2) {
        add('label-wider-than-arrow', label, `label ${Math.round(labelRect.width)}px on a ${Math.round(arrowRect.width)}px arrow`);
      }
    }
  }

  // 4. Contrast.
  const effectiveBackground = ({ start }) => {
    const layers = [];
    for (let element = start; element; element = element.parentElement) {
      const style = getComputedStyle(element);
      // Gradients hide the real backdrop, except the scroll-edge shadows, which only touch the edges.
      const isScrollShadow = element.classList.contains('hbh-figure-scroll');
      if (style.backgroundImage !== 'none' && !style.backgroundImage.startsWith('url(') && !isScrollShadow) return undefined;
      const colour = parseColour(style.backgroundColor);
      if (colour.alpha > 0) layers.push(colour);
      if (colour.alpha === 1) break;
    }
    let result = { red: 255, green: 255, blue: 255, alpha: 1 };
    for (const layer of layers.reverse()) result = over({ top: layer, bottom: result });
    return result;
  };
  const opacityOf = (element) => {
    let opacity = 1;
    for (let current = element; current; current = current.parentElement) opacity *= Number(getComputedStyle(current).opacity);
    return opacity;
  };
  const seen = new Map();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!(node.nodeValue || '').trim()) continue;
    const owner = node.parentElement;
    if (!owner || ['script', 'style', 'noscript', 'title', 'desc'].includes(owner.localName) || isGone(owner)) continue;
    if (owner.closest('[disabled], [aria-disabled="true"], .sr-only, [hidden]')) continue;
    const ownerRect = rectOf(owner);
    if (ownerRect.width < 3 || ownerRect.height < 3) continue;
    const style = getComputedStyle(owner);
    const isSvgText = owner.closest('svg') !== null;
    let foreground = parseColour(isSvgText ? style.fill : style.color);
    let background;
    if (isSvgText) {
      const textCentre = centre(ownerRect);
      const box = [...owner.ownerSVGElement.querySelectorAll('rect')]
        .filter((candidate) => holdsPoint({ rect: rectOf(candidate), point: textCentre }) && parseColour(getComputedStyle(candidate).fill).alpha > 0)
        .sort((left, right) => rectOf(left).width * rectOf(left).height - rectOf(right).width * rectOf(right).height)[0];
      const boxFill = box && parseColour(getComputedStyle(box).fill);
      const base = effectiveBackground({ start: owner.ownerSVGElement });
      background = boxFill && base ? over({ top: { ...boxFill, alpha: boxFill.alpha * Number(getComputedStyle(box).fillOpacity) }, bottom: base }) : base;
    } else {
      background = effectiveBackground({ start: owner });
    }
    if (!background) continue;
    // Text faded to nothing, such as a diagram part the picked option hides, is not on screen.
    if (opacityOf(owner) < 0.05) continue;
    const alpha = foreground.alpha * opacityOf(owner);
    foreground = over({ top: { ...foreground, alpha }, bottom: background });
    const fontSize = parseFloat(style.fontSize) * (isSvgText ? scaleOf(owner) : 1);
    const isBold = Number(style.fontWeight) >= 700;
    const isLarge = fontSize >= 24 || (fontSize >= 18.66 && isBold);
    const needed = isLarge ? 3 : 4.5;
    const actual = ratio(foreground, background);
    if (actual + 0.005 < needed) {
      const key = `${describe(owner).replace(/ "[^"]*"/, '')}|${hex(foreground)}|${hex(background)}`;
      const existing = seen.get(key);
      if (existing) existing.count += 1;
      else seen.set(key, { owner, actual, needed, foreground: hex(foreground), background: hex(background), count: 1 });
    }
  }
  function scaleOf(element) {
    const matrix = element.ownerSVGElement && element.ownerSVGElement.getScreenCTM();
    return matrix ? matrix.a : 1;
  }
  for (const entry of seen.values()) {
    add('low-contrast', entry.owner, `${entry.actual.toFixed(2)}:1 needs ${entry.needed}:1 (${entry.foreground} on ${entry.background})${entry.count > 1 ? ` x${entry.count}` : ''}`);
  }
  return problems;
}

async function auditOne({ config, pagePath, options }) {
  const { viewport, theme, page } = config;
  const consoleProblems = [];
  const onConsole = (message) => {
    if (message.type() === 'error') consoleProblems.push({ type: 'console-error', element: 'console', detail: message.text().slice(0, 200) });
  };
  const onPageError = (error) => consoleProblems.push({ type: 'page-error', element: 'window', detail: String(error.message).slice(0, 200) });
  const onResponse = (response) => {
    if (response.status() >= 400 && response.url().startsWith(options.base)) {
      consoleProblems.push({ type: 'http-error', element: response.url().replace(options.base, ''), detail: `status ${response.status()}` });
    }
  };
  page.on('console', onConsole);
  page.on('pageerror', onPageError);
  page.on('response', onResponse);
  try {
    await page.goto(`${options.base}${pagePath}`, { waitUntil: 'load' });
    // client:visible islands only hydrate once scrolled into view, so walk down the page first.
    await page.evaluate(async () => {
      for (let top = 0; top < document.body.scrollHeight; top += window.innerHeight / 2) {
        window.scrollTo(0, top);
        await new Promise((resolve) => setTimeout(resolve, 40));
      }
      window.scrollTo(0, 0);
    });
    await page.waitForFunction(() => document.querySelectorAll('astro-island[ssr]').length === 0, null, { timeout: 5000 }).catch(() => {
      consoleProblems.push({ type: 'hydration-timeout', element: 'astro-island', detail: 'an island never hydrated' });
    });
    await page.evaluate(() => document.fonts.ready);
    const actualTheme = await page.evaluate(() => document.documentElement.dataset.theme);
    if (actualTheme !== theme) consoleProblems.push({ type: 'theme-not-applied', element: 'html', detail: `wanted ${theme}, got ${actualTheme}` });
    const found = await page.evaluate(auditInPage, { tinyTextPx: 9 });
    if (options.shots && options.shotPages.some((fragment) => pagePath.includes(fragment))) {
      const file = path.join(options.shots, `${pagePath.replace(/\//g, '_').replace(/^_|_$/g, '')}__${viewport.name}-${theme}.png`);
      await page.screenshot({ path: file, fullPage: true });
    }
    return [...consoleProblems, ...found].map((problem) => ({ ...problem, page: pagePath, viewport: viewport.name, theme }));
  } finally {
    page.off('console', onConsole);
    page.off('pageerror', onPageError);
    page.off('response', onResponse);
  }
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const { chromium } = loadPlaywright();
  const executablePath = findChromium();
  const browser = await chromium.launch({ headless: true, executablePath });
  const pages = listPages({ all: options.all }).filter((pagePath) => !options.only.length || options.only.some((fragment) => pagePath.includes(fragment)));
  if (options.shots) mkdirSync(options.shots, { recursive: true });

  const configs = [];
  for (const viewport of VIEWPORTS) {
    for (const theme of THEMES) {
      const context = await browser.newContext({ viewport, colorScheme: theme });
      await context.addInitScript((value) => localStorage.setItem('starlight-theme', value), theme);
      configs.push({ viewport, theme, context, page: await context.newPage() });
    }
  }
  const all = [];
  // Each worker takes one browser config and walks every page with it.
  let cursor = 0;
  const workers = Array.from({ length: Math.max(1, options.concurrency) }, async () => {
    for (let slot = cursor++; slot < configs.length; slot = cursor++) {
      const config = configs[slot];
      for (const pagePath of pages) {
        try {
          all.push(...(await auditOne({ config, pagePath, options })));
        } catch (error) {
          all.push({ type: 'audit-failed', element: 'script', detail: String(error.message).slice(0, 200), page: pagePath, viewport: config.viewport.name, theme: config.theme });
        }
      }
    }
  });
  await Promise.all(workers);
  await browser.close();

  const everything = _orderBy(all, ['type', 'page', 'viewport', 'theme']);
  everything.forEach((problem) =>
    console.log(`${problem.type} | ${problem.page} | ${problem.viewport}px ${problem.theme} | ${problem.element} | ${problem.detail}`),
  );
  // "info:" lines are phone fallbacks that are allowed to scroll. They are listed but not counted as problems.
  const [info, ordered] = _partition(everything, (problem) => problem.type.startsWith('info:'));
  console.log(`\nInfo lines (not counted): ${info.length}`);
  const byType = _countBy(ordered, 'type');
  const pagesByType = _map(_groupBy(ordered, 'type'), (group, type) => [type, _uniqBy(group, 'page').length]);
  console.log('\nTotals by problem type (lines, pages affected):');
  _orderBy(Object.entries(byType), [([, count]) => count], ['desc']).forEach(([type, count]) => {
    console.log(`  ${type.padEnd(26)} ${String(count).padStart(6)}  ${String(Object.fromEntries(pagesByType)[type]).padStart(4)} pages`);
  });
  const perPage = _orderBy(
    _map(_groupBy(ordered, 'page'), (group, page) => ({ page, count: group.length })),
    ['count'],
    ['desc'],
  );
  console.log(`\nTotal problem lines: ${ordered.length} across ${perPage.length} of ${pages.length} pages (${configs.length} browser configs)`);
  console.log('Worst 15 pages:', perPage.slice(0, 15).map((entry) => `${entry.page} (${entry.count})`).join(', '));
  if (options.out) writeFileSync(options.out, JSON.stringify({ totals: byType, problems: everything }, null, 1));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
