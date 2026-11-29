// Accessibility scan of the built site with axe-core (WCAG 2.2 A and AA, plus best practices).
// Serves dist/ locally, opens every page in headless Chrome, and fails on any violation. The site has one light
// scheme, so the scan runs with the visitor's system set to dark, to prove the site ignores it. Reduced motion
// is on so pages are scanned in their settled state. A palette round's preview build can be scanned per scheme
// and per mode instead (SCHEMES and THEMES, below).
// Run after `npm run build`. Needs Google Chrome or Chromium; set CHROME_PATH if it isn't found.
// Talks to Chrome over its debugging protocol directly, so it adds no browser dependency.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

if (!existsSync(dist)) {
  console.error('No dist/ folder. Run `npm run build` first.');
  process.exit(1);
}
const axeSource = readFileSync(join(root, 'node_modules', 'axe-core', 'axe.min.js'), 'utf8');

// Every built page: dist/a/index.html -> /a/, and 404.html as itself.
function* walk(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) yield* walk(p);
    else if (e.name.endsWith('.html')) yield p.slice(dist.length).split('\\').join('/');
  }
}
const pages = [...walk(dist)].map((p) => (p.endsWith('/index.html') ? p.slice(0, -'index.html'.length) : p)).sort();

// SCHEMES scans every page once per scheme of a palette round (?scheme=<id>, read by public/schemes/scheme-switch.js).
// SCHEMES=all means as built plus every scheme in src/data/schemes.json; SCHEMES=,canopy names them (empty is as built).
// THEMES=light,dark scans each of those in both modes (?theme=, with the system set to match).
// Both need a preview build, which has the switch: `npm run check:schemes` builds one and scans everything.
const roundFile = join(root, 'src', 'data', 'schemes.json');
const schemes = process.env.SCHEMES === undefined ? [null]
  : process.env.SCHEMES === 'all' ? ['', ...JSON.parse(readFileSync(roundFile, 'utf8')).schemes.map((s) => s.id)]
  : process.env.SCHEMES.split(',').map((s) => s.trim());
const themes = process.env.THEMES === undefined ? [null] : process.env.THEMES.split(',').map((t) => t.trim()).filter(Boolean);

// A small static server that behaves like the Cloudflare assets setup: /x/ serves x/index.html,
// /x redirects to /x/, unknown paths get 404.html with a 404 status.
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif', '.woff2': 'font/woff2', '.woff': 'font/woff', '.xml': 'application/xml', '.txt': 'text/plain', '.ico': 'image/x-icon', '.json': 'application/json' };
const server = createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  let file = join(dist, path);
  if (!file.startsWith(dist)) return res.writeHead(403).end();
  if (existsSync(file) && statSync(file).isDirectory()) {
    if (!path.endsWith('/')) return res.writeHead(301, { location: path + '/' }).end();
    file = join(file, 'index.html');
  }
  if (!existsSync(file)) {
    res.writeHead(404, { 'content-type': TYPES['.html'] });
    return res.end(readFileSync(join(dist, '404.html')));
  }
  res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
  res.end(readFileSync(file));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

function findChrome() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const mac = ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium'];
  for (const p of mac) if (existsSync(p)) return p;
  for (const name of ['google-chrome-stable', 'google-chrome', 'chromium', 'chromium-browser']) {
    const r = spawnSync('which', [name], { encoding: 'utf8' });
    if (r.status === 0 && r.stdout.trim()) return r.stdout.trim();
  }
  return null;
}
const chromePath = findChrome();
if (!chromePath) {
  console.error('Google Chrome or Chromium not found. Install one, or set CHROME_PATH.');
  server.close();
  process.exit(1);
}

// Start Chrome and wait for its debugging port. A cold GitHub runner can take well over ten seconds
// to start Chrome, so wait up to 45 seconds, and try a second time with a fresh profile before
// giving up. Chrome's own error output is shown if it never comes up.
const chromeArgs = (profile) => {
  const args = ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--disable-dev-shm-usage', 'about:blank'];
  if (process.env.CI) args.unshift('--no-sandbox'); // GitHub's Ubuntu runners block Chrome's sandbox
  return args;
};
async function launchChrome(attempt) {
  const profile = mkdtempSync(join(tmpdir(), 'a11y-chrome-'));
  const proc = spawn(chromePath, chromeArgs(profile), { stdio: ['ignore', 'ignore', 'pipe'] });
  let stderr = '';
  proc.stderr.on('data', (d) => { stderr = (stderr + d).slice(-3000); });
  let exited = false;
  proc.on('exit', () => { exited = true; });
  const started = Date.now();
  while (Date.now() - started < 45000 && !exited) {
    try {
      const port = readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0];
      if (port) return { proc, profile, port };
    } catch {}
    await sleep(200);
  }
  proc.kill();
  try { rmSync(profile, { recursive: true, force: true }); } catch {}
  console.error(`Chrome didn't start (attempt ${attempt}, ${exited ? 'it exited' : 'timed out after 45s'}).${stderr ? `\nChrome said:\n${stderr.trim()}` : ''}`);
  return null;
}

let chrome;
let profile;
let ws;
let exitCode = 1;
try {
  const launched = (await launchChrome(1)) ?? (await launchChrome(2));
  if (!launched) throw new Error('Chrome did not start');
  ({ proc: chrome, profile } = launched);
  const { port } = launched;
  let target;
  for (let i = 0; i < 75 && !target; i++) {
    try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page'); } catch {}
    if (!target) await sleep(200);
  }
  if (!target) throw new Error('Chrome started but opened no page to drive');
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 0;
  const pending = new Map();
  const waiters = new Map();
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); }
    else if (d.method && waiters.has(d.method)) { waiters.get(d.method)(); waiters.delete(d.method); }
  };
  const send = (method, params = {}) => new Promise((res, rej) => {
    const i = ++id;
    pending.set(i, (d) => (d.error ? rej(new Error(`${method}: ${d.error.message}`)) : res(d.result)));
    ws.send(JSON.stringify({ id: i, method, params }));
  });
  const once = (event, ms) => new Promise((res) => { waiters.set(event, res); setTimeout(res, ms); });
  const evaluate = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  };

  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });

  const failures = [];
  for (const theme of themes) {
    await send('Emulation.setEmulatedMedia', { features: [
      { name: 'prefers-color-scheme', value: theme ?? 'dark' },
      { name: 'prefers-reduced-motion', value: 'reduce' },
    ] });
    for (const scheme of schemes) {
      const params = [scheme === null ? null : `scheme=${scheme}`, theme === null ? null : `theme=${theme}`].filter(Boolean);
      const label = [scheme === null ? null : scheme || 'as built', theme].filter(Boolean).join(', ');
      if (label) console.log(`\n${label[0].toUpperCase()}${label.slice(1)}`);
      for (const page of pages) {
        const loaded = once('Page.loadEventFired', 20000);
        await send('Page.navigate', { url: base + page + (params.length ? `?${params.join('&')}` : '') });
        await loaded;
        await evaluate('document.fonts.ready.then(() => new Promise(r => setTimeout(r, 250)))');
        const name = label ? `${label}: ${page}` : page;
        const applied = await evaluate('[document.documentElement.dataset.scheme || "", document.documentElement.dataset.theme || ""]');
        if ((scheme !== null && applied[0] !== scheme) || (theme !== null && applied[1] !== theme)) {
          failures.push(`${name}: the scheme or mode didn't apply. Is this a preview build (npm run build:preview)?`);
          console.log(`FAIL ${page}`);
          continue;
        }
        if (!(await evaluate('typeof axe !== "undefined"'))) await evaluate(axeSource);
        const violations = await evaluate(`axe.run(document, { runOnly: { type: 'tag', values: ${JSON.stringify(TAGS)} } }).then(r => r.violations.map(v => ({
          id: v.id, impact: v.impact, help: v.help,
          nodes: v.nodes.slice(0, 3).map(n => n.target.join(' ') + (n.any[0] && n.any[0].data && n.any[0].data.contrastRatio ? ' (' + n.any[0].data.fgColor + ' on ' + n.any[0].data.bgColor + ', ' + n.any[0].data.contrastRatio + ':1)' : '')),
          count: v.nodes.length,
        })))`);
        console.log(`${violations.length ? 'FAIL' : 'ok  '} ${page}`);
        for (const v of violations) {
          failures.push(`${name}: ${v.id} (${v.impact}, ${v.count}): ${v.help}\n      ${v.nodes.join('\n      ')}`);
        }
      }
    }
  }
  if (failures.length) {
    console.error(`\n${failures.length} accessibility violation${failures.length === 1 ? '' : 's'}:`);
    for (const f of failures) console.error(`  ${f}`);
  } else {
    const runs = (schemes[0] === null ? 1 : schemes.length) * (themes[0] === null ? 1 : themes.length);
    console.log(`\nNo accessibility violations on ${pages.length} pages${runs > 1 ? `, ${runs} times (${schemes[0] === null ? 1 : schemes.length} schemes, ${themes[0] === null ? 1 : themes.length} modes)` : ''} (axe ${axeSource.match(/axe v([\d.]+)/)?.[1] ?? ''}).`);
    exitCode = 0;
  }
} catch (e) {
  console.error(`Accessibility scan could not run: ${e.message}`);
} finally {
  try { ws?.close(); } catch {}
  chrome?.kill();
  server.close();
  await sleep(200);
  if (profile) try { rmSync(profile, { recursive: true, force: true }); } catch {}
}
process.exit(exitCode);
