import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import sitemap from '@astrojs/sitemap';
import tailwindcss from '@tailwindcss/vite';

import { BASE_PATH, SITE_URL } from './scripts/lib/site-address.mjs';

// Deployed to GitHub Pages as a project site by default. The publish workflow passes the real address
// (SITE_URL and BASE_PATH), so a renamed repository or a custom domain works without edits here.
export default defineConfig({
  site: SITE_URL,
  base: BASE_PATH || '/',
  trailingSlash: 'always',
  // Keep whitespace as written: the compressor drops the line break between text and an inline link.
  compressHTML: false,
  integrations: [react(), sitemap()],
  vite: {
    plugins: [tailwindcss()],
  },
});
