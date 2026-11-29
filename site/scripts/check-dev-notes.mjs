// Fails if a dev-only "Needs Parallel Leaf" content note reached the production build.
// The Todo component renders `data-todo` and outputs nothing in production, so any match in
// dist/ means a gap note would ship to the public site. Run after `npm run build`.
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const dist = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const TEXT = /\.(html|xml|txt|js|css|json)$/;

function* files(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* files(path);
    else if (TEXT.test(entry.name)) yield path;
  }
}

let found = 0;
let scanned = 0;
try {
  for (const file of files(dist)) {
    scanned++;
    const text = readFileSync(file, 'utf8');
    const count = text.split('data-todo').length - 1;
    if (count) {
      found += count;
      console.error(`  ${relative(dist, file)}: ${count} dev note${count === 1 ? '' : 's'}`);
    }
  }
} catch (e) {
  if (e.code === 'ENOENT') {
    console.error('No dist/ folder. Run `npm run build` first.');
    process.exit(1);
  }
  throw e;
}

if (found) {
  console.error(`\n${found} "Needs Parallel Leaf" note${found === 1 ? '' : 's'} in the production build. Build without PUBLIC_SHOW_TODOS.`);
  process.exit(1);
}
console.log(`No dev notes in ${scanned} built files.`);
