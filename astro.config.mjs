import react from '@astrojs/react';
import starlight from '@astrojs/starlight';
import { defineConfig } from 'astro/config';
import { LINES } from './src/data/lines.ts';

export default defineConfig({
  integrations: [
    starlight({
      title: 'Hop by Hop',
      description: 'Follow one request from your browser to a pod, and back.',
      favicon: '/favicon.svg',
      // One sidebar group per line folder, sorted by sidebar.order.
      sidebar: LINES.map((line) => ({ label: line.name, autogenerate: { directory: line.id } })),
      tableOfContents: false,
      lastUpdated: false,
      credits: false,
      customCss: [
        '@fontsource-variable/overpass/index.css',
        '@fontsource-variable/overpass-mono/index.css',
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
      },
      expressiveCode: {
        styleOverrides: {
          borderRadius: '4px',
          codeFontFamily: "'Overpass Mono Variable', ui-monospace, monospace",
          uiFontFamily: "'Overpass Variable', system-ui, sans-serif",
          frames: { shadowColor: 'transparent' },
        },
      },
    }),
    react(),
  ],
});
