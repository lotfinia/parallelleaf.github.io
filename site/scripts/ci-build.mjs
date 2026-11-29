// Builds the site for Cloudflare. Wrangler runs it from the repository root through the `build.command`
// in ../../wrangler.jsonc, before `wrangler deploy` (production), `wrangler preview` (branch previews), and
// `wrangler dev` (npm run preview, locally).
// Branch builds include the dashed "Needs Parallel Leaf" notes, so gaps can be reviewed on the preview link.
// main, and any build where the branch is unknown, builds the clean production site.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const site = join(dirname(fileURLToPath(import.meta.url)), '..');
const run = (cmd, args, env = process.env) => {
  const r = spawnSync(cmd, args, { cwd: site, stdio: 'inherit', env });
  if (r.status !== 0) process.exit(r.status ?? 1);
};

// Preview builds on Cloudflare start from a fresh clone with nothing installed.
if (!existsSync(join(site, 'node_modules', 'astro'))) run('npm', ['ci']);

const branch = process.env.WORKERS_CI_BRANCH ?? '';
const production = branch === '' || branch === 'main';
const env = { ...process.env };
if (!production) env.PUBLIC_SHOW_TODOS = 'true';

console.log(`Building the ${production ? 'production' : `preview (${branch})`} site`);
run('npx', ['astro', 'build'], env);
