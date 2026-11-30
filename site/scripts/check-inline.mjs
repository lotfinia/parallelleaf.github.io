// Fails if any built page has an inline script, an inline style, or an event-handler attribute.
// The site's security policy (public/_headers, and the tools' own meta tags) allows scripts and styles from this
// site's files only, so anything inline would be blocked in the browser. Astro can inline small stylesheets,
// which astro.config.mjs turns off; this proves it stayed off. It also checks that Fair Roll's and Fair Copy's
// pages still carry their stricter policies. Run after `npm run build`.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const dist = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist');
if (!existsSync(dist)) {
  console.error('No dist/ folder. Run `npm run build` first.');
  process.exit(1);
}

function* pages(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* pages(path);
    else if (entry.name.endsWith('.html')) yield path;
  }
}

const problems = [];
let count = 0;
for (const file of pages(dist)) {
  count++;
  const html = readFileSync(file, 'utf8');
  const where = relative(dist, file);
  for (const m of html.matchAll(/<script\b[^>]*>/gi)) {
    if (!/\ssrc=/i.test(m[0])) problems.push(`${where}: inline script ${m[0]}`);
  }
  if (/<style\b/i.test(html)) problems.push(`${where}: inline <style> element`);
  for (const m of html.matchAll(/<[a-z][^>]*\sstyle="[^"]*"/gi)) problems.push(`${where}: style attribute in ${m[0].slice(0, 80)}`);
  for (const m of html.matchAll(/<[a-z][^>]*\son[a-z]+="[^"]*"/gi)) problems.push(`${where}: event handler in ${m[0].slice(0, 80)}`);
}

// The tools keep their own, stricter policies: no network requests of their own (connect-src 'none').
for (const tool of ['fair-roll', 'fair-copy']) {
  const file = join(dist, tool, 'index.html');
  if (!existsSync(file)) problems.push(`${tool}/index.html is missing`);
  else if (!/<meta http-equiv="Content-Security-Policy" content="[^"]*connect-src 'none'/.test(readFileSync(file, 'utf8'))) {
    problems.push(`${tool}/index.html: its security policy with connect-src 'none' is missing`);
  }
}

if (problems.length) {
  console.error(`${problems.length} problem${problems.length === 1 ? '' : 's'} the security policy would block:`);
  for (const p of problems) console.error(`  ${p}`);
  process.exit(1);
}
console.log(`No inline scripts, styles, or event handlers in ${count} pages, and Fair Roll and Fair Copy keep their own policies.`);
