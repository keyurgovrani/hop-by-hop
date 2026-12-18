import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Loader } from 'astro/loaders';
import { parse as parseYaml } from 'yaml';

// Loads every `*.yaml` file in `directory`. Each file is a list of entries,
// and the same id in two files fails the build.
export function glossaryLoader({ directory }: { directory: string }): Loader {
  return {
    name: 'glossary-yaml',
    load: async (context) => {
      const { config, store, parseData, logger, watcher } = context;
      const directoryPath = fileURLToPath(new URL(directory, config.root));

      const sync = async () => {
        store.clear();
        const fileNames = (await readdir(directoryPath)).filter((name) => name.endsWith('.yaml')).sort();
        const seen = new Map<string, string>();
        for (const fileName of fileNames) {
          const filePath = path.join(directoryPath, fileName);
          const entries = parseYaml(await readFile(filePath, 'utf8')) ?? [];
          if (!Array.isArray(entries)) throw new Error(`${fileName} must be a list of entries`);
          for (const rawEntry of entries) {
            const id = String(rawEntry?.id);
            if (seen.has(id)) throw new Error(`Glossary id "${id}" is in both ${seen.get(id)} and ${fileName}`);
            seen.set(id, fileName);
            const data = await parseData({ id, data: rawEntry, filePath });
            store.set({ id, data, filePath: path.relative(fileURLToPath(config.root), filePath) });
          }
        }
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
