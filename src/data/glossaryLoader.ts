import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Loader } from 'astro/loaders';
import _filter from 'lodash/filter';
import _find from 'lodash/find';
import _flatten from 'lodash/flatten';
import _groupBy from 'lodash/groupBy';
import _map from 'lodash/map';
import _sortBy from 'lodash/sortBy';
import _uniq from 'lodash/uniq';
import { parse as parseYaml } from 'yaml';

// Loads every `*.yaml` file in `directory`. Each file is a list of entries,
// and the same id in two files fails the build.
export function glossaryLoader({ directory }: { directory: string }): Loader {
  return {
    name: 'glossary-yaml',
    load: async (context) => {
      const { config, store, parseData, logger, watcher } = context;
      const rootPath = fileURLToPath(config.root);
      const directoryPath = fileURLToPath(new URL(directory, config.root));

      const readEntries = async (fileName: string) => {
        const filePath = path.join(directoryPath, fileName);
        const entries = parseYaml(await readFile(filePath, 'utf8')) ?? [];
        if (!Array.isArray(entries)) throw new Error(`${fileName} must be a list of entries`);
        return _map(entries, (entry) => ({ fileName, filePath, entry }));
      };

      const sync = async () => {
        store.clear();
        const fileNames = _sortBy(_filter(await readdir(directoryPath), (name) => name.endsWith('.yaml')));
        const rows = _flatten(await Promise.all(_map(fileNames, readEntries)));
        const repeated = _find(_groupBy(rows, ({ entry }) => String(entry?.id)), (group) => group.length > 1);
        if (repeated) {
          const files = _uniq(_map(repeated, 'fileName')).join(' and ');
          throw new Error(`Glossary id "${repeated[0].entry?.id}" is defined more than once, in ${files}`);
        }
        await Promise.all(
          _map(rows, async ({ filePath, entry }) => {
            const id = String(entry?.id);
            const data = await parseData({ id, data: entry, filePath });
            store.set({ id, data, filePath: path.relative(rootPath, filePath) });
          }),
        );
      };

      await sync();
      watcher?.add(directoryPath);
      watcher?.on('change', async (changedPath) => {
        if (!changedPath.startsWith(directoryPath)) return;
        logger.info('Reloading glossary');
        await sync().catch((error: Error) => logger.error(error.message));
      });
    },
  };
}
