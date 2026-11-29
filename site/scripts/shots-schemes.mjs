// Comparison sheets for a palette round: every page, in as built and each scheme of src/data/schemes.json, side by
// side, at desktop (1280px) and phone (390px) widths. As built is shot in light mode, and the schemes in the round's
// mode (its `mode`, light unless it says dark). One PNG per page, in palette-sheets/ at the repository root
// (not committed). Needs a preview build, which has the switch: `npm run shots:schemes` builds one first.
// Needs Google Chrome or Chromium, like check-a11y.mjs, and talks to it over its debugging protocol directly.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
const out = join(root, '..', 'palette-sheets');
const shots = join(out, 'shots');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
if (!existsSync(dist)) { console.error('No dist/ folder. Run `npm run build:preview` first.'); process.exit(1); }
mkdirSync(shots, { recursive: true });

const round = JSON.parse(readFileSync(join(root, 'src', 'data', 'schemes.json'), 'utf8'));
const schemes = [{ name: 'As built', ...round.built, id: '' }, ...round.schemes];
const theme = (s) => (s.id ? round.mode ?? 'light' : 'light');
const WIDTHS = [{ id: 'desktop', width: 1280, height: 900, mobile: false }, { id: 'phone', width: 390, height: 844, mobile: true }];

function* walk(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) yield* walk(p);
    else if (e.name.endsWith('.html')) yield p.slice(dist.length).split('\\').join('/');
  }
}
const pages = [...walk(dist)].map((p) => (p.endsWith('/index.html') ? p.slice(0, -'index.html'.length) : p)).sort();
const slug = (page) => (page === '/' ? 'home' : page.replace(/^\/|\/$|\.html$/g, '').replace(/\//g, '-'));

const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.xml': 'application/xml', '.txt': 'text/plain', '.json': 'application/json' };
const server = createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  let file = join(dist, path);
  if (!file.startsWith(dist)) return res.writeHead(403).end();
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
  if (!existsSync(file)) { res.writeHead(404, { 'content-type': TYPES['.html'] }); return res.end(readFileSync(join(dist, '404.html'))); }
  res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
  res.end(readFileSync(file));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

const chromePath = process.env.CHROME_PATH
  ?? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium'].find(existsSync)
  ?? ['google-chrome-stable', 'google-chrome', 'chromium'].map((n) => spawnSync('which', [n], { encoding: 'utf8' }).stdout.trim()).find(Boolean);
if (!chromePath) { console.error('Google Chrome or Chromium not found. Set CHROME_PATH.'); process.exit(1); }
const profile = mkdtempSync(join(tmpdir(), 'shots-chrome-'));
const chrome = spawn(chromePath, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', 'about:blank'], { stdio: 'ignore' });

let ws;
try {
  let port;
  for (let i = 0; i < 225 && !port; i++) { try { port = readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch { await sleep(200); } }
  let target;
  for (let i = 0; i < 75 && !target; i++) { try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page'); } catch {} if (!target) await sleep(200); }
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
  const evaluate = async (expression) => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result.value;
  const open = async (url) => {
    const loaded = once('Page.loadEventFired', 20000);
    await send('Page.navigate', { url });
    await loaded;
    await evaluate('document.fonts.ready.then(() => Promise.all([...document.images].map(i => i.decode().catch(() => {})))).then(() => new Promise(r => setTimeout(r, 300)))');
  };
  const capture = async (file, w) => {
    const { cssContentSize: size } = await send('Page.getLayoutMetrics');
    const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width: w, height: Math.ceil(size.height), scale: 1 } });
    writeFileSync(file, Buffer.from(shot.data, 'base64'));
  };
  await send('Page.enable');
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });

  for (const w of WIDTHS) {
    await send('Emulation.setDeviceMetricsOverride', { width: w.width, height: w.height, deviceScaleFactor: 1, mobile: w.mobile });
    for (const s of schemes) {
      for (const page of pages) {
        await open(`${base}${page}?scheme=${s.id}&theme=${theme(s)}`);
        // The switch panel isn't part of the design. Hidden through the style object, which the page's policy allows.
        await evaluate('document.querySelectorAll(".pv-sw").forEach(e => e.style.display = "none")');
        await capture(join(shots, `${slug(page)}-${s.id || 'built'}-${w.id}.png`), w.width);
      }
      console.log(`shot ${w.id} ${s.name}`);
    }
  }

  // One sheet per page: a column per scheme, the desktop shot at half size above the phone shot at full size.
  await send('Emulation.setDeviceMetricsOverride', { width: 64 + schemes.length * 664, height: 1200, deviceScaleFactor: 1, mobile: false });
  for (const page of pages) {
    const cols = schemes.map((s) => `<figure><figcaption><b>${s.name}</b>${s.source ? `<span>${s.source.replace(/^From the /, '')}</span>` : '<span>The site as it ships</span>'}</figcaption>
      <img class="d" src="shots/${slug(page)}-${s.id || 'built'}-desktop.png"><img class="p" src="shots/${slug(page)}-${s.id || 'built'}-phone.png"></figure>`).join('');
    const html = `<!doctype html><meta charset="utf-8"><title>${page}</title><style>
      body{margin:0;padding:32px;background:#d9d9d6;font:15px/1.35 system-ui,sans-serif;color:#1b1b1b}
      h1{margin:0 0 24px;font-size:28px} h1 small{font-weight:500;color:#555;margin-left:12px;font-size:17px}
      .grid{display:flex;gap:24px;align-items:flex-start} figure{margin:0;width:640px;display:flex;flex-direction:column;gap:16px}
      figcaption{min-height:72px} figcaption b{display:block;font-size:22px} figcaption span{color:#555}
      img{display:block;box-shadow:0 1px 3px rgba(0,0,0,.25)} .d{width:640px} .p{width:390px}</style>
      <h1>${page === '/' ? 'Home' : page}<small>${round.title ?? 'Palette round'} · desktop at 1280px (shown at half size), phone at 390px</small></h1><div class="grid">${cols}</div>`;
    const sheet = join(out, `${slug(page)}.html`);
    writeFileSync(sheet, html);
    await open(pathToFileURL(sheet).href);
    await capture(join(out, `${slug(page)}.png`), Math.ceil(await evaluate('document.documentElement.scrollWidth')));
    rmSync(sheet);
    console.log(`sheet ${slug(page)}.png`);
  }
  console.log(`\nSheets in ${out}`);
} finally {
  try { ws?.close(); } catch {}
  chrome.kill();
  server.close();
  await sleep(200);
  try { rmSync(profile, { recursive: true, force: true }); } catch {}
}
