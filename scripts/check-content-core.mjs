// Checks for lesson MDX files and glossary YAML files. Plain Node, no Astro or Vite,
// so a run never touches .astro/ or dist/. The CLI is scripts/check-content.mjs.
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { docsSchema } from '@astrojs/starlight/schema';
import { compile, createProcessor } from '@mdx-js/mdx';
import { z } from 'astro/zod';
import _compact from 'lodash/compact.js';
import _filter from 'lodash/filter.js';
import _flatMap from 'lodash/flatMap.js';
import _flatten from 'lodash/flatten.js';
import _groupBy from 'lodash/groupBy.js';
import _isEmpty from 'lodash/isEmpty.js';
import _keys from 'lodash/keys.js';
import _map from 'lodash/map.js';
import _some from 'lodash/some.js';
import _sortBy from 'lodash/sortBy.js';
import _uniq from 'lodash/uniq.js';
import { parse as parseYaml } from 'yaml';
import { LINE_IDS } from '../src/data/lines.ts';
import { glossaryEntrySchema, lessonFields } from '../src/data/schema.ts';

const lessonSchema = docsSchema({ extend: lessonFields })({ image: () => z.any() });
const KNOWN_KEYS = _keys(lessonSchema.shape);
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/;
const ALIASES = { '@components/': 'src/components/', '@lib/': 'src/lib/', '@data/': 'src/data/' };
const IMPORT_EXTENSIONS = ['', '.ts', '.tsx', '.astro', '.mdx'];

const exists = (filePath) => stat(filePath).then(() => true, () => false);
const relativeTo = ({ root, filePath }) => path.relative(root, filePath).split(path.sep).join('/');
const asProblems = ({ file, reasons }) => _map(reasons, (reason) => ({ file, reason }));

async function listFiles({ directory, extensions }) {
  const names = await readdir(directory, { recursive: true }).catch(() => []);
  return _sortBy(_filter(names, (name) => _some(extensions, (extension) => name.endsWith(extension))));
}

// Glossary files: every `*.yaml` under src/content/glossary, parsed once per run.
async function loadGlossary({ root }) {
  const directory = path.join(root, 'src/content/glossary');
  const names = await listFiles({ directory, extensions: ['.yaml'] });
  const files = await Promise.all(
    _map(names, async (name) => {
      const file = `src/content/glossary/${name}`;
      try {
        const parsed = parseYaml(await readFile(path.join(directory, name), 'utf8')) ?? [];
        if (!Array.isArray(parsed)) return { file, entries: [], error: 'must be a list of entries' };
        return { file, entries: parsed };
      } catch (error) {
        return { file, entries: [], error: `is not valid YAML: ${error.message}` };
      }
    }),
  );
  const rows = _flatMap(files, ({ file, entries }) => _map(entries, (entry, index) => ({ file, index, entry })));
  const filesById = _groupBy(rows, (row) => String(row.entry?.id));
  return { files, rows, filesById };
}

function glossaryFileProblems({ glossary, file }) {
  const { error, entries } = glossary.files.find((candidate) => candidate.file === file);
  if (error) return [`glossary file ${error}`];
  return _flatMap(entries, (entry, index) => {
    const parsed = glossaryEntrySchema.safeParse(entry);
    const label = `entry ${index + 1} (${entry?.id})`;
    const schemaReasons = parsed.success
      ? []
      : _map(parsed.error.issues, (issue) => `${label} ${issue.path.join('.')}: ${issue.message}`);
    const owners = _uniq(_map(glossary.filesById[String(entry?.id)], 'file'));
    const duplicateReasons =
      glossary.filesById[String(entry?.id)].length > 1
        ? [`${label} is defined more than once, in ${owners.join(' and ')}`]
        : [];
    return [...schemaReasons, ...duplicateReasons];
  });
}

// Frontmatter: Starlight's own fields plus interchange and express, then the rules the schema cannot say.
function frontmatterProblems({ raw, line, slug }) {
  if (raw === undefined) return { data: {}, reasons: ['missing the frontmatter block at the top of the file'] };
  let data;
  try {
    data = parseYaml(raw) ?? {};
  } catch (error) {
    return { data: {}, reasons: [`frontmatter is not valid YAML: ${error.message}`] };
  }
  const parsed = lessonSchema.safeParse(data);
  const schemaReasons = parsed.success
    ? []
    : _map(parsed.error.issues, (issue) => `frontmatter ${issue.path.join('.') || '(root)'}: ${issue.message}`);
  const unknownReasons = _map(
    _filter(_keys(data), (key) => !KNOWN_KEYS.includes(key)),
    (key) => `frontmatter field "${key}" is not one Starlight or this site knows, so it would be ignored`,
  );
  const isIndex = slug === 'index';
  const reasons = _compact([
    ...schemaReasons,
    ...unknownReasons,
    LINE_IDS.includes(line) ? undefined : `folder "${line}" is not a line (lines: ${LINE_IDS.join(', ')})`,
    SLUG.test(slug) ? undefined : `file name "${slug}" must be lowercase words joined by hyphens`,
    isIndex || typeof data.sidebar?.order === 'number' ? undefined : 'frontmatter sidebar.order is required and sets the stop number',
    data.interchange?.includes(line) ? `interchange lists its own line "${line}"` : undefined,
    line === 'express' && data.express !== undefined
      ? 'pages in the express folder are not express stops, remove "express"'
      : undefined,
  ]);
  return { data, reasons };
}

function collect({ node, select }) {
  return [...select(node), ..._flatMap(node.children, (child) => collect({ node: child, select }))];
}

const attributeOf = ({ node, name }) => node.attributes?.find((attribute) => attribute.name === name)?.value;
const isJsx = (node) => node.type === 'mdxJsxFlowElement' || node.type === 'mdxJsxTextElement';

function importsOf(tree) {
  return _flatMap(_filter(tree.children, { type: 'mdxjsEsm' }), (node) =>
    _flatMap(node.data?.estree?.body, (statement) =>
      statement.type === 'ImportDeclaration'
        ? [{ source: statement.source.value, names: _map(statement.specifiers, (specifier) => specifier.local.name) }]
        : [],
    ),
  );
}

function declaredNamesOf(tree) {
  return _flatMap(_filter(tree.children, { type: 'mdxjsEsm' }), (node) =>
    _flatMap(node.data?.estree?.body, (statement) =>
      _map(statement.declaration?.declarations ?? [], (declaration) => declaration.id.name),
    ),
  );
}

async function importProblems({ root, tree }) {
  const imports = importsOf(tree);
  const missing = await Promise.all(
    _map(imports, async ({ source }) => {
      const alias = _keys(ALIASES).find((prefix) => source.startsWith(prefix));
      if (!alias) return undefined;
      const base = path.join(root, ALIASES[alias], source.slice(alias.length));
      const found = await Promise.all(_map(IMPORT_EXTENSIONS, (extension) => exists(base + extension)));
      return _some(found) ? undefined : `import "${source}" does not exist`;
    }),
  );
  const importedNames = _flatMap(imports, 'names');
  const available = [...importedNames, ...declaredNamesOf(tree)];
  const used = _uniq(
    collect({ node: tree, select: (node) => (isJsx(node) && /^[A-Z]/.test(node.name ?? '') ? [node.name.split('.')[0]] : []) }),
  );
  const unimported = _map(
    _filter(used, (name) => !available.includes(name)),
    (name) => `uses <${name}> without importing it`,
  );
  return _compact([...missing, ...unimported]);
}

// Term and Terms name glossary ids. Both must be written as plain string literals so they can be checked.
function termProblems({ tree, glossary }) {
  const ids = collect({
    node: tree,
    select: (node) => {
      if (!isJsx(node)) return [];
      if (node.name === 'Term') {
        const value = attributeOf({ node, name: 'id' });
        return [typeof value === 'string' ? value : undefined];
      }
      if (node.name === 'Terms') {
        const value = attributeOf({ node, name: 'ids' });
        const literals = value?.data?.estree?.body?.[0]?.expression?.elements;
        return _map(literals ?? [undefined], (element) => (element?.type === 'Literal' ? element.value : undefined));
      }
      return [];
    },
  });
  return _map(ids, (id) => {
    if (id === undefined) return 'Term and Terms ids must be plain strings, such as <Term id="cidr">';
    return glossary.filesById[id] ? undefined : `glossary id "${id}" is not in any file in src/content/glossary`;
  });
}

function internalLinksOf(tree) {
  return collect({
    node: tree,
    select: (node) => {
      const url = node.type === 'link' ? node.url : isJsx(node) ? attributeOf({ node, name: 'href' }) : undefined;
      return typeof url === 'string' ? [url] : [];
    },
  });
}

// A link we can check: starts with a single "/", minus the query and the hash.
const localTargetOf = (url) => (url.startsWith('/') && !url.startsWith('//') ? url.split(/[?#]/)[0] : undefined);

async function loadSite({ root }) {
  const docNames = await listFiles({ directory: path.join(root, 'src/content/docs'), extensions: ['.md', '.mdx'] });
  const pageNames = await listFiles({ directory: path.join(root, 'src/pages'), extensions: ['.astro', '.md', '.mdx'] });
  const toHref = (name) => {
    const withoutExtension = name.replace(/\.(mdx?|astro)$/, '').replace(/(^|\/)index$/, '');
    return `/${withoutExtension}${withoutExtension ? '/' : ''}`;
  };
  return {
    hrefs: new Set([..._map(docNames, toHref), ..._map(_filter(pageNames, (name) => !name.includes('[')), toHref)]),
    docNames,
  };
}

async function linkProblems({ root, tree, site }) {
  const targets = _compact(_map(internalLinksOf(tree), localTargetOf));
  const reasons = await Promise.all(
    _map(targets, async (target) => {
      const isFile = path.extname(target) !== '';
      const resolves = isFile
        ? await exists(path.join(root, 'public', target))
        : site.hrefs.has(target.endsWith('/') ? target : `${target}/`);
      return resolves ? undefined : `link "${target}" does not match any page`;
    }),
  );
  return _compact(reasons);
}

async function analyseLesson({ root, filePath, glossary, site, withLinks }) {
  const file = relativeTo({ root, filePath });
  const docsPath = path.relative(path.join(root, 'src/content/docs'), filePath).split(path.sep);
  if (docsPath[0] === '..' || docsPath.length !== 2) {
    return { file, data: {}, line: undefined, reasons: ['lessons live at src/content/docs/<line>/<slug>.mdx'] };
  }
  const [line, fileName] = docsPath;
  const slug = fileName.replace(/\.mdx?$/, '');
  const text = await readFile(filePath, 'utf8');
  const match = FRONTMATTER.exec(text);
  const raw = match?.[1];
  // Blank lines keep MDX error positions on the file's real line numbers.
  const body = match ? match[0].replace(/[^\n]/g, '') + text.slice(match[0].length) : text;
  const frontmatter = frontmatterProblems({ raw, line, slug });

  let tree;
  try {
    await compile(body, { format: 'mdx' });
    tree = createProcessor({ format: 'mdx' }).parse(body);
  } catch (error) {
    const where = error.line ? ` at line ${error.line}, column ${error.column}` : '';
    return { file, line, slug, data: frontmatter.data, reasons: [...frontmatter.reasons, `MDX error${where}: ${error.reason ?? error.message}`] };
  }
  const reasons = _compact([
    ...frontmatter.reasons,
    ...(await importProblems({ root, tree })),
    ...termProblems({ tree, glossary }),
    ...(withLinks ? await linkProblems({ root, tree, site }) : []),
  ]);
  return { file, line, slug, data: frontmatter.data, reasons };
}

// Two lessons that share a position in one list make the order depend on the title.
function duplicatePositionProblems({ lessons }) {
  const stations = _filter(lessons, (lesson) => lesson.slug !== undefined && lesson.slug !== 'index');
  const sharedPositions = ({ keyOf, describe }) =>
    _flatMap(
      _groupBy(_filter(stations, (lesson) => keyOf(lesson) !== undefined), keyOf),
      (group) => _flatMap(group, (lesson) => group.length > 1
        ? asProblems({ file: lesson.file, reasons: [`${describe(lesson)} is also used by ${_map(_filter(group, (other) => other !== lesson), 'file').join(' and ')}`] })
        : []),
    );
  return [
    ...sharedPositions({
      keyOf: (lesson) => (lesson.data.sidebar?.order === undefined ? undefined : `${lesson.line}:${lesson.data.sidebar.order}`),
      describe: (lesson) => `sidebar.order ${lesson.data.sidebar.order}`,
    }),
    ...sharedPositions({ keyOf: (lesson) => lesson.data.express, describe: (lesson) => `express stop ${lesson.data.express}` }),
  ];
}

/**
 * Checks lessons and glossary files and returns every problem found.
 * `paths` are absolute files or folders. With no paths the whole site is checked.
 */
export async function runCheck({ root, paths = [], links = false }) {
  const glossary = await loadGlossary({ root });
  const site = await loadSite({ root });
  const wholeSite = _isEmpty(paths);
  const existing = wholeSite ? [] : await Promise.all(_map(paths, (target) => exists(target)));
  const present = _filter(paths, (_target, index) => existing[index]);
  const targets = wholeSite
    ? [
        ..._map(site.docNames, (name) => path.join(root, 'src/content/docs', name)),
        ..._map(glossary.files, ({ file }) => path.join(root, file)),
      ]
    : _flatMap(await Promise.all(_map(present, (target) => expandPath(target))));
  // The 404 page is site chrome, not a lesson.
  const notFoundPage = path.join(root, 'src/content/docs/404.md');
  const lessonTargets = _filter(targets, (target) => /\.mdx?$/.test(target) && target !== notFoundPage);
  const glossaryTargets = _filter(targets, (target) => target.endsWith('.yaml'));
  const otherTargets = _filter(targets, (target) => !/\.(mdx?|yaml)$/.test(target));

  const lessons = await Promise.all(
    _map(lessonTargets, (filePath) => analyseLesson({ root, filePath, glossary, site, withLinks: links })),
  );
  const glossaryProblems = _flatMap(glossaryTargets, (filePath) => {
    const file = relativeTo({ root, filePath });
    const known = _some(glossary.files, { file });
    return asProblems({ file, reasons: known ? glossaryFileProblems({ glossary, file }) : ['is not in src/content/glossary'] });
  });
  const glossaryLinkProblems =
    links && wholeSite
      ? _flatMap(glossary.rows, ({ file, entry }) =>
          site.hrefs.has(entry?.lesson)
            ? []
            : asProblems({ file, reasons: [`entry (${entry?.id}) points at "${entry?.lesson}", which is not a page`] }),
        )
      : [];

  const problems = [
    ..._flatMap(paths.length ? _filter(paths, (_target, index) => !existing[index]) : [], (target) =>
      asProblems({ file: relativeTo({ root, filePath: target }), reasons: ['does not exist'] }),
    ),
    ..._flatMap(lessons, ({ file, reasons }) => asProblems({ file, reasons })),
    ...glossaryProblems,
    ..._flatMap(otherTargets, (target) =>
      asProblems({ file: relativeTo({ root, filePath: target }), reasons: ['is not an .mdx lesson or a .yaml glossary file'] }),
    ),
    ...(wholeSite ? duplicatePositionProblems({ lessons }) : []),
    ...glossaryLinkProblems,
  ];
  return { checked: targets.length, problems };
}

async function expandPath(target) {
  const info = await stat(target);
  if (!info.isDirectory()) return [target];
  const names = await listFiles({ directory: target, extensions: ['.mdx', '.md', '.yaml'] });
  return _map(names, (name) => path.join(target, name));
}
