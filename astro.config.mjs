import {defineConfig} from 'astro/config';
import {origin} from './src/data/site.mjs';

export default defineConfig({
  site: origin,
  output: 'static',
  trailingSlash: 'always',
  publicDir: './.cache/public',
  compressHTML: true,
  build: { inlineStylesheets: 'never' },
  vite: { build: { assetsInlineLimit: 0 } },
  devToolbar: { enabled: false },
  server: { host: '127.0.0.1' },
});
