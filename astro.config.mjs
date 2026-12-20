import react from '@astrojs/react';
import starlight from '@astrojs/starlight';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'astro/config';
import { LINES } from './src/data/lines.ts';

export default defineConfig({
  site: 'https://hop-by-hop.vercel.app',
  devToolbar: { enabled: false },
  vite: { plugins: [tailwindcss()] },
  integrations: [
    starlight({
      title: 'Hop by Hop',
      description: 'Follow one request from your browser to a pod, and back.',
      favicon: '/favicon.svg',
      // One sidebar group per line folder, sorted by sidebar.order.
      sidebar: LINES.map((line) => ({ label: line.name, items: [{ autogenerate: { directory: line.id } }] })),
      tableOfContents: false,
      lastUpdated: false,
      credits: false,
      customCss: [
        // Tailwind first, so its layer order is declared before Starlight's own layers.
        './src/styles/tailwind.css',
        './src/styles/fonts.css',
        './src/styles/theme.css',
        './src/styles/layout.css',
        './src/styles/lesson.css',
        './src/styles/diagram.css',
      ],
      components: {
        Head: './src/components/starlight/Head.astro',
        SiteTitle: './src/components/starlight/SiteTitle.astro',
        Sidebar: './src/components/starlight/Sidebar.astro',
        PageTitle: './src/components/starlight/PageTitle.astro',
        Pagination: './src/components/starlight/Pagination.astro',
        ThemeSelect: './src/components/starlight/ThemeSelect.astro',
      },
      expressiveCode: {
        styleOverrides: {
          borderRadius: '8px',
          codeFontFamily: 'var(--hbh-font-mono)',
          uiFontFamily: 'var(--hbh-font)',
          codeBackground: 'var(--hbh-code)',
          frames: {
            shadowColor: 'transparent',
            editorTabBarBackground: 'var(--hbh-panel)',
            terminalTitlebarBackground: 'var(--hbh-panel)',
          },
        },
      },
    }),
    react(),
  ],
});
