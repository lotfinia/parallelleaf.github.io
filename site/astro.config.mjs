// @ts-check
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

export default defineConfig({
  // The real domain: canonical links, the sitemap, and check-links use it.
  site: 'https://parallelleaf.com',
  trailingSlash: 'always',
  devToolbar: { enabled: false },
  build: {
    // Every stylesheet stays a separate file. The site's security policy (public/_headers, and Fair Roll's own
    // meta tag) allows styles from this site only, so an inlined <style> would be blocked.
    inlineStylesheets: 'never',
  },
  // The 404 page isn't a real address, so it stays out of the sitemap.
  integrations: [sitemap({ filter: (page) => !page.endsWith('/404/') })],
});
