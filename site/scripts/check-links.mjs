// Checks every internal link in the built site: page links, assets, in-page anchors, the canonical
// and sitemap URLs on the site's own domain. Fails on anything that doesn't resolve to a file in
// dist/, on an anchor with no matching id, and on a page link without its trailing slash
// (astro.config sets trailingSlash: 'always'). Run after `npm run build`.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dist = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist');
// The site's own address, read from astro.config.mjs's `site`, so absolute links to it are checked too.
const SITE = (readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'astro.config.mjs'), 'utf8').match(/\bsite:\s*['"]([^'"]+)['"]/)?.[1] ?? '').replace(/\/$/, '');
if (!existsSync(dist)) {
  console.error('No dist/ folder. Run `npm run build` first.');
  process.exit(1);
}

function* walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(path);
    else yield path;
  }
}

// URL path for a built HTML file: dist/a/b/index.html -> /a/b/, dist/404.html -> /404.html
const urlFor = (file) => {
  const rel = file.slice(dist.length).split('\\').join('/');
  return rel.endsWith('/index.html') ? rel.slice(0, -'index.html'.length) : rel;
};
const decode = (s) => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'");

const pages = new Map(); // url path -> { file, ids }
for (const file of walk(dist)) {
  if (!file.endsWith('.html')) continue;
  const html = readFileSync(file, 'utf8');
  const ids = new Set([...html.matchAll(/\s(?:id|name)="([^"]+)"/g)].map((m) => decode(m[1])));
  pages.set(urlFor(file), { file, html, ids });
}

const problems = [];
let checked = 0;

function check(raw, fromUrl, where) {
  let ref = decode(raw.trim());
  if (!ref || ref === '#' || /^(mailto|tel|javascript|data|sms):/i.test(ref)) return;
  if (SITE && ref.startsWith(SITE)) ref = ref.slice(SITE.length) || '/';
  else if (/^([a-z][a-z0-9+.-]*:)?\/\//i.test(ref)) return; // another host
  const url = new URL(ref, `http://site${fromUrl}`);
  const path = decodeURIComponent(url.pathname);
  const hash = decodeURIComponent(url.hash.slice(1));
  checked++;

  let target;
  if (path.endsWith('/')) {
    target = pages.get(path);
    if (!target) return problems.push(`${where}: ${raw} (no page at ${path})`);
  } else {
    const file = join(dist, path);
    if (existsSync(file) && statSync(file).isFile()) {
      target = pages.get(path);
    } else if (pages.has(path + '/')) {
      return problems.push(`${where}: ${raw} (missing trailing slash; use ${path}/)`);
    } else {
      return problems.push(`${where}: ${raw} (no file at ${path})`);
    }
  }
  if (hash && target && !target.ids.has(hash)) problems.push(`${where}: ${raw} (no id "${hash}" on ${path})`);
}

for (const [url, { html }] of pages) {
  for (const m of html.matchAll(/\s(href|src|poster|action)="([^"]*)"/g)) {
    if (m[1] === 'action' && m[2].startsWith('#')) continue; // forms posting to an in-page anchor
    check(m[2], url, url);
  }
  for (const m of html.matchAll(/\ssrcset="([^"]*)"/g)) {
    for (const candidate of m[1].split(',')) check(candidate.trim().split(/\s+/)[0], url, `${url} (srcset)`);
  }
}

// Sitemaps list absolute URLs on the site's own domain; each must be a built page.
for (const file of walk(dist)) {
  if (!/sitemap.*\.xml$/.test(file)) continue;
  const where = file.slice(dist.length);
  for (const m of readFileSync(file, 'utf8').matchAll(/<loc>([^<]+)<\/loc>/g)) check(m[1], '/', where);
}

if (problems.length) {
  console.error(`${problems.length} broken internal link${problems.length === 1 ? '' : 's'}:`);
  for (const p of problems) console.error(`  ${p}`);
  process.exit(1);
}
console.log(`All ${checked} internal links resolve, across ${pages.size} pages.`);
