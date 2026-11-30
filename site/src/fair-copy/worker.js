// Fair Copy's worker: checks and formats away from the page's main thread, so a long file never freezes the page.
// Each language's code loads from this site the first time it's needed. Nothing here makes any other request.
const LANGUAGES = {
  json: () => import('./json.js'),
  mdx: () => import('./mdx.js'),
  m: () => import('./m.js'),
  tsql: () => import('./sql.js'),
  bigquery: () => import('./sql.js'),
};

self.addEventListener('message', async ({ data }) => {
  const { id, action, lang, text, options } = data;
  let language;
  try {
    language = await LANGUAGES[lang]();
  } catch {
    // Usually a lost connection. The page says so.
    self.postMessage({ id, ok: false, stage: 'load' });
    return;
  }
  if (action === 'load') {
    self.postMessage({ id, ok: true });
    return;
  }
  try {
    const run = action === 'format' ? language.format : language.check;
    // Power Query's formatter answers asynchronously; the others straight away.
    self.postMessage({ id, ok: true, result: await run(text, { ...options, lang }) });
  } catch {
    self.postMessage({ id, ok: false, stage: 'run' });
  }
});
