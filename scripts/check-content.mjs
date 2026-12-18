// Usage: pnpm check:content <file-or-folder...>   check lessons (.mdx) and glossary files (.yaml)
//        pnpm check:content --links               check the whole site, including every internal link
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import _forEach from 'lodash/forEach.js';
import _map from 'lodash/map.js';
import _partition from 'lodash/partition.js';
import _some from 'lodash/some.js';
import _uniq from 'lodash/uniq.js';
import { runCheck } from './check-content-core.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [flags, targets] = _partition(process.argv.slice(2), (argument) => argument.startsWith('--'));
const links = flags.includes('--links');

if (_some(flags, (flag) => flag !== '--links') || (targets.length === 0 && !links)) {
  console.error('Usage: pnpm check:content <file-or-folder...>\n       pnpm check:content --links');
  process.exit(2);
}

const { checked, problems } = await runCheck({ root, paths: _map(targets, (target) => path.resolve(target)), links });

_forEach(problems, ({ file, reason }) => console.error(`${file}: ${reason}`));
const failedFiles = _uniq(_map(problems, 'file')).length;
console.log(
  problems.length === 0
    ? `Checked ${checked} files. No problems.`
    : `Checked ${checked} files. ${problems.length} problems in ${failedFiles} files.`,
);
process.exit(problems.length === 0 ? 0 : 1);
