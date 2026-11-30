// @ts-check
import { rmSync } from 'node:fs';
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import { loadEnv } from 'vite';

// The color switch in public/schemes/ is for development and preview links only, like the "Needs Parallel Leaf"
// notes, and Base.astro links it on the same builds. Everything in public/ is copied into every build, so production
// builds delete it afterward. If it ever ships anyway, check:notes fails on its data-todo.
const showTodos = loadEnv(process.env.NODE_ENV ?? 'production', process.cwd(), '').PUBLIC_SHOW_TODOS === 'true';
/** @type {import('astro').AstroIntegration} */
const previewOnly = {
  name: 'preview-only-switch',
  hooks: {
    'astro:build:done': ({ dir }) => {
      if (!showTodos) rmSync(new URL('schemes/', dir), { recursive: true, force: true });
    },
  },
};

export default defineConfig({
  // The real domain: canonical links, the sitemap, and check-links use it.
  site: 'https://parallelleaf.com',
  trailingSlash: 'always',
  devToolbar: { enabled: false },
  build: {
    // Every stylesheet stays a separate file. The site's security policy (public/_headers, and the tools' own
    // meta tags) allows styles from this site only, so an inlined <style> would be blocked.
    inlineStylesheets: 'never',
  },
  vite: {
    // Fair Copy's worker loads each language's code only when it's needed, which needs a module worker.
    worker: { format: 'es' },
  },
  // The 404 page isn't a real address, so it stays out of the sitemap.
  integrations: [sitemap({ filter: (page) => !page.endsWith('/404/') }), previewOnly],
});
