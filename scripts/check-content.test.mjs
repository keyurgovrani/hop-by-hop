import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import _map from 'lodash/map.js';
import _toPairs from 'lodash/toPairs.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runCheck } from './check-content-core.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const run = promisify(execFile);

const GOOD = `---
title: Good lesson
description: A lesson with nothing wrong.
sidebar:
  order: 1
---

import Term from '@components/Term.astro';

A <Term id="cidr">CIDR</Term> block. See [DNS](/network/dns/) and [the glossary](/glossary/#cidr).
`;

const files = {
  'src/components/Term.astro': '',
  'src/components/Quiz.tsx': '',
  'src/pages/glossary.astro': '',
  'src/content/glossary/a.yaml': '- id: cidr\n  term: CIDR\n  short: A range.\n  lesson: /network/good/\n',
  'src/content/glossary/b.yaml': '- id: cidr\n  term: CIDR again\n  short: A range.\n  lesson: /network/good/\n- id: dns\n  term: DNS\n  short: Names.\n  lesson: /network/dns/\n',
  'src/content/docs/network/good.mdx': GOOD,
  'src/content/docs/network/dns.mdx': GOOD.replace('order: 1', 'order: 2'),
  'src/content/docs/network/bad-frontmatter.mdx': '---\ntitle: No description\ninterchnge: [cloud]\ninterchange: [network]\n---\n\nBody.\n',
  'src/content/docs/network/bad-mdx.mdx': GOOD.replace('A <Term', 'Use <like-this> here. A <Term'),
  'src/content/docs/network/bad-imports.mdx': GOOD.replace("'@components/Term.astro'", "'@components/Missing.astro'") + '\n<Quiz />\n',
  'src/content/docs/network/bad-terms.mdx': GOOD + '\n<Term id="nat">NAT</Term> <Terms ids={[\'cidr\', \'nope\']} />\n',
  'src/content/docs/network/bad-link.mdx': GOOD.replace('order: 1', 'order: 3') + '\n[gone](/network/missing/)\n',
  'src/content/docs/network/bad-order.mdx': GOOD,
  'src/content/docs/mystery/lost.mdx': GOOD,
};

let root;

beforeAll(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), 'hbh-check-'));
  await Promise.all(
    _map(_toPairs(files), async ([name, content]) => {
      await mkdir(path.dirname(path.join(root, name)), { recursive: true });
      await writeFile(path.join(root, name), content);
    }),
  );
});

afterAll(() => rm(root, { recursive: true, force: true }));

const check = ({ name, links = false }) => runCheck({ root, paths: [path.join(root, name)], links });
const reasonsOf = async ({ name, links }) => _map((await check({ name, links })).problems, 'reason');

describe('lesson checks', () => {
  it('passes a good lesson', async () => {
    expect(await reasonsOf({ name: 'src/content/docs/network/good.mdx', links: true })).toEqual([]);
  });

  it('reports bad frontmatter', async () => {
    const reasons = await reasonsOf({ name: 'src/content/docs/network/bad-frontmatter.mdx' });
    expect(reasons.join('\n')).toMatch(/description/);
    expect(reasons.join('\n')).toMatch(/"interchnge"/);
    expect(reasons.join('\n')).toMatch(/sidebar\.order is required/);
    expect(reasons.join('\n')).toMatch(/own line "network"/);
  });

  it('reports an MDX syntax error with its line', async () => {
    const reasons = await reasonsOf({ name: 'src/content/docs/network/bad-mdx.mdx' });
    expect(reasons).toEqual([expect.stringMatching(/^MDX error at line 10,.*like-this/)]);
  });

  it('reports a missing import and a component that is not imported', async () => {
    const reasons = await reasonsOf({ name: 'src/content/docs/network/bad-imports.mdx' });
    expect(reasons).toContain('import "@components/Missing.astro" does not exist');
    expect(reasons).toContain('uses <Quiz> without importing it');
  });

  it('reports glossary ids that exist in no file', async () => {
    const reasons = await reasonsOf({ name: 'src/content/docs/network/bad-terms.mdx' });
    expect(reasons.join('\n')).toMatch(/glossary id "nat" is not in any file/);
    expect(reasons.join('\n')).toMatch(/glossary id "nope" is not in any file/);
  });

  it('reports a link to a page that does not exist, only with --links', async () => {
    const name = 'src/content/docs/network/bad-link.mdx';
    expect(await reasonsOf({ name })).toEqual([]);
    expect(await reasonsOf({ name, links: true })).toEqual(['link "/network/missing/" does not match any page']);
  });

  it('reports a lesson in a folder that is not a line', async () => {
    const reasons = await reasonsOf({ name: 'src/content/docs/mystery/lost.mdx' });
    expect(reasons[0]).toMatch(/folder "mystery" is not a line/);
  });
});

describe('glossary checks', () => {
  it('reports an id that appears in two files, once per file checked', async () => {
    const first = await check({ name: 'src/content/glossary/a.yaml' });
    const second = await check({ name: 'src/content/glossary/b.yaml' });
    expect(_map(first.problems, 'reason')[0]).toMatch(/defined more than once, in .*a\.yaml and .*b\.yaml/);
    expect(second.problems).toHaveLength(1);
  });
});

describe('whole site', () => {
  it('reports two lessons that share a sidebar.order and a glossary id in two files', async () => {
    const { problems } = await runCheck({ root, links: true });
    const reasons = _map(problems, 'reason').join('\n');
    expect(reasons).toMatch(/sidebar\.order 1 is also used by/);
    expect(reasons).toMatch(/defined more than once/);
  });
});

describe('command line', () => {
  const cli = (...args) => run('node', [path.join(repoRoot, 'scripts/check-content.mjs'), ...args], { cwd: repoRoot });

  it('exits 0 on the sample lesson', async () => {
    const { stdout } = await cli('src/content/docs/network/ip-addresses.mdx');
    expect(stdout).toMatch(/No problems/);
  });

  it('exits non-zero and names the file for a broken lesson', async () => {
    const broken = path.join(root, 'src/content/docs/network/bad-mdx.mdx');
    await expect(cli(broken)).rejects.toMatchObject({ code: 1, stderr: expect.stringContaining('lessons live at') });
  });
});
