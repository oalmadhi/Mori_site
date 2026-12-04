import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import tailwindcss from '@tailwindcss/vite';

// Deployed to GitHub Pages as a project site by default. Override both values
// (for example SITE_URL=https://example.com BASE_PATH=/) when a custom domain is used.
const site = process.env.SITE_URL ?? 'https://oalmadhi.github.io';
const base = process.env.BASE_PATH ?? '/Mori_site';

export default defineConfig({
  site,
  base,
  trailingSlash: 'always',
  // Keep whitespace as written: the compressor drops the line break between text and an inline link.
  compressHTML: false,
  integrations: [react()],
  vite: {
    plugins: [tailwindcss()],
  },
});
