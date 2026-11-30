// The open-source licenses Fair Copy has to pass on, built into /fair-copy/licenses.txt at build time
// (src/pages/fair-copy/licenses.txt.ts). It starts from the packages Fair Copy's code imports, follows their
// dependencies as Node would find them, and copies each one's license file. The tests check that every package
// Fair Copy imports is in PACKAGES, so a new one can't be left out.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

/** The packages that src/fair-copy/*.js imports. */
export const PACKAGES = [
  'jsonc-parser',
  'mdast-util-from-markdown',
  'mdast-util-frontmatter',
  'mdast-util-gfm',
  'mdast-util-mdx',
  'mdast-util-to-markdown',
  'micromark-extension-frontmatter',
  'micromark-extension-gfm',
  'micromark-extension-mdxjs',
  'sql-formatter',
];

/** Where Node would find a package from a folder: its node_modules, then each one above, up to the site. */
function find(name, from, root) {
  for (let dir = from; ; dir = dirname(dir)) {
    const candidate = join(dir, 'node_modules', name);
    if (existsSync(join(candidate, 'package.json'))) return candidate;
    if (dir === root || dirname(dir) === dir) return null;
  }
}

function repository(pkg) {
  const raw = typeof pkg.repository === 'string' ? pkg.repository : pkg.repository?.url;
  if (!raw) return pkg.homepage ?? '';
  if (/^[\w.-]+\/[\w.-]+$/.test(raw)) return `https://github.com/${raw}`;
  return raw.replace(/^git\+/, '').replace(/^github:/, 'https://github.com/').replace(/^git:\/\//, 'https://').replace(/\.git$/, '');
}

/**
 * Every package Fair Copy ships, with its license.
 * @param {string} root The site folder, which holds node_modules.
 */
export function collect(root) {
  const found = new Map();
  const queue = PACKAGES.map((name) => ({ name, from: root }));
  while (queue.length) {
    const { name, from } = /** @type {{ name: string, from: string }} */ (queue.shift());
    if (name.startsWith('@types/')) continue; // type definitions only: nothing of them ships
    const dir = find(name, from, root);
    if (!dir) throw new Error(`Fair Copy's licenses: can't find the package ${name} (needed from ${from})`);
    if (found.has(dir)) continue;
    const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
    const files = readdirSync(dir);
    const file = files.find((f) => /^(licen[cs]e|copying)/i.test(f));
    // A few older packages keep their copyright and license in a section of the readme instead.
    const readme = files.find((f) => /^readme/i.test(f));
    const section = !file && readme
      ? readFileSync(join(dir, readme), 'utf8').match(/^(?:#+ *)?licen[cs]e\b[\s\S]*/im)?.[0].trim() ?? null
      : null;
    found.set(dir, {
      name: pkg.name,
      version: pkg.version,
      license: typeof pkg.license === 'string' ? pkg.license
        : pkg.license?.type ?? pkg.licenses?.map((l) => l.type).join(' or ') ?? 'unknown',
      url: repository(pkg),
      text: file ? readFileSync(join(dir, file), 'utf8').trim() : section,
    });
    for (const dep of Object.keys(pkg.dependencies ?? {})) queue.push({ name: dep, from: dir });
  }
  return [...found.values()].sort((a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version));
}

/** @param {string} root */
export function licensesText(root) {
  const rule = '-'.repeat(72);
  const sections = collect(root).map((p) => [
    rule,
    `${p.name} ${p.version} (${p.license})`,
    p.url,
    '',
    p.text ?? `The package has no license file. Its package.json gives its license as ${p.license}.`,
  ].filter((line, i) => i !== 2 || line).join('\n'));
  return [
    'Fair Copy, https://parallelleaf.com/fair-copy/',
    '',
    'Fair Copy is built on the open-source packages below, and the packages they use.',
    'Each one’s license follows its name.',
    '',
    ...sections.map((s) => `${s}\n`),
  ].join('\n');
}
