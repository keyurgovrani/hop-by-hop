import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const fromRoot = (relativePath: string) => fileURLToPath(new URL(relativePath, import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      '@/': fromRoot('./src/'),
      '@components': fromRoot('./src/components'),
      '@lib': fromRoot('./src/lib'),
      '@data': fromRoot('./src/data'),
    },
  },
  test: { include: ['src/**/*.test.ts', 'scripts/**/*.test.mjs'] },
});
