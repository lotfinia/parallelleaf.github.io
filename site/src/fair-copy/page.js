// Page code for Fair Copy: the language switch, the text box, the buttons, and the report. The checking and
// formatting run in worker.js, away from the page. What you paste is never put in the address, storage, the title,
// or the console. Only the language and the formatting settings go in the address, after the #.

const $ = (/** @type {string} */ id) => /** @type {any} */ (document.getElementById(id));

// `partial`: Fair Copy can't fully check the language, so a clean check isn't a verdict: it says "No basic problems
// found", in the page's own color rather than the green of "Valid JSON", with a line on what it can't see.
// Those languages also have keywords whose case can be changed. `keywords` is that case until someone picks one:
// MDX capitalizes its keywords and function names, and SQL keeps them as written.
const LANGUAGES = {
  json: { name: 'JSON', partial: false, keywords: 'preserve' },
  mdx: { name: 'MDX', partial: true, keywords: 'upper' },
  m: { name: 'Power Query M', partial: false, keywords: 'preserve' },
  tsql: { name: 'T-SQL', partial: true, keywords: 'preserve' },
  bigquery: { name: 'BigQuery SQL', partial: true, keywords: 'preserve' },
};
// keywords: '' means the language's own default. A case someone picks applies to every language.
const DEFAULTS = Object.freeze({ lang: 'json', indent: '2', keywords: '' });
const CHOICES = { lang: Object.keys(LANGUAGES), indent: ['2', '4', 'tab'], keywords: ['preserve', 'upper', 'lower'] };
// A check or format that takes longer than this is stopped, and the worker started afresh.
const TIMEOUT_MS = 15000;
// The browser's own undo keeps formatting undoable, but it's slow to replace very long texts that way.
const NATIVE_UNDO_LIMIT = 200000;

const copier = $('copier');
const code = /** @type {HTMLTextAreaElement} */ ($('code'));
const report = $('report');
const copyButton = $('copy');
const undoButton = $('undo');
const gutter = $('gutter');

let settings = { ...DEFAULTS };
let worker = /** @type {Worker | null} */ (null);
let nextId = 1;
const waiting = new Map();
let latest = 0;
let original = /** @type {string | null} */ (null);
let replacing = false;
let recheckTimer = 0;
let copyTimer = 0;
let busyTimer = 0;
// The text box holds the result of a Format, so changing Indent or Keywords formats it again.
let formatted = false;
let lineCount = 1;

const lang = () => LANGUAGES[/** @type {keyof typeof LANGUAGES} */ (settings.lang)];
const keywordCase = () => settings.keywords || lang().keywords;
const plural = (n, one, many) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;

/* Settings <-> the address after the #. Only settings that differ from the defaults are written. */

function readFragment() {
  const params = new URLSearchParams(location.hash.slice(1));
  const next = { ...DEFAULTS };
  for (const key of Object.keys(DEFAULTS)) {
    const value = params.get(key);
    if (value !== null && CHOICES[key].includes(value)) next[key] = value;
  }
  return next;
}

function writeFragment() {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(settings)) if (value !== DEFAULTS[key]) params.set(key, value);
  const hash = params.toString();
  history.replaceState(null, '', hash ? `#${hash}` : location.pathname + location.search);
}

function showSettings() {
  for (const radio of document.querySelectorAll('input[name="lang"]')) radio.checked = radio.value === settings.lang;
  $('indent').value = settings.indent;
  $('keywords').value = keywordCase();
  const { name, partial } = lang();
  $('code-label').textContent = `${name} to check or format`;
  code.placeholder = `Paste ${name} here`;
  $('keywords-field').hidden = !partial;
}

/* The worker */

function stopWorker(error) {
  worker?.terminate();
  worker = null;
  for (const { reject, timer } of waiting.values()) {
    clearTimeout(timer);
    reject(error);
  }
  waiting.clear();
}

function startWorker() {
  worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  worker.addEventListener('message', ({ data }) => {
    const job = waiting.get(data.id);
    if (!job) return;
    waiting.delete(data.id);
    clearTimeout(job.timer);
    if (data.ok) job.resolve(data.result);
    else job.reject(new Error(data.stage === 'run' ? 'crashed' : 'failed'));
  });
  // A worker that can't start or load its code: usually a lost connection, or a browser without module workers.
  worker.addEventListener('error', (event) => {
    event.preventDefault();
    stopWorker(new Error('failed'));
  });
}

/**
 * @param {'load' | 'check' | 'format'} action
 * @param {string} [text]
 */
function ask(action, text = '') {
  if (!worker) startWorker();
  const id = nextId++;
  const options = { indent: settings.indent === 'tab' ? 'tab' : Number(settings.indent), keywords: keywordCase() };
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => stopWorker(new Error('timeout')), TIMEOUT_MS);
    waiting.set(id, { resolve, reject, timer });
    worker?.postMessage({ id, action, lang: settings.lang, text, options });
  });
}

/* The report */

function say(message) {
  const status = $('status');
  status.textContent = '';
  setTimeout(() => { status.textContent = message; }, 50);
}

function hideReport() {
  report.hidden = true;
  report.removeAttribute('data-state');
}

/**
 * `checked` is a clean check of a language Fair Copy can't fully check: not a problem, and not a verdict either.
 * `more` links to the page's list of what each check covers.
 * @param {{ state: 'ok' | 'checked' | 'empty' | 'problems' | 'stopped' | 'busy', title: string, text?: string, problems?: any[], more?: number, explain?: boolean }} r
 */
function showReport({ state, title, text = '', problems = [], more = 0, explain = false }) {
  clearTimeout(busyTimer);
  report.hidden = false;
  report.dataset.state = state;
  $('report-title').textContent = title;
  const paragraph = $('report-text');
  paragraph.textContent = text;
  if (explain) {
    const link = document.createElement('a');
    link.href = '#what-it-checks';
    link.textContent = 'What it checks';
    // The address after the # holds the settings, so this scrolls without changing it.
    link.addEventListener('click', (event) => {
      event.preventDefault();
      const heading = $('what-it-checks');
      heading.scrollIntoView({ block: 'start' });
      heading.focus({ preventScroll: true });
    });
    paragraph.append(' ', link);
  }
  paragraph.hidden = !text;
  const list = $('problems');
  list.replaceChildren(...problems.map((problem) => {
    const item = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'problem';
    const where = document.createElement('span');
    where.className = 'where';
    where.textContent = `Line ${problem.line}, column ${problem.column}`;
    const what = document.createElement('span');
    what.className = 'what';
    what.textContent = problem.message;
    button.append(where, ' ', what);
    button.addEventListener('click', () => goTo(problem.offset, problem.line));
    item.append(button);
    return item;
  }));
  list.hidden = !problems.length;
  const after = $('report-more');
  after.textContent = more ? `And ${plural(more, 'more problem', 'more problems')} after these.` : '';
  after.hidden = !more;
}

/** Where the problem at an offset ends: the rest of its word, or one character. */
function problemEnd(offset) {
  const word = /^[\p{L}\p{N}_$#@]+/u.exec(code.value.slice(offset, offset + 200));
  if (word) return offset + word[0].length;
  return offset < code.value.length && code.value[offset] !== '\n' ? offset + 1 : offset;
}

/** Selects the problem, so it's visible as well as where the cursor is, and scrolls it into view. */
function goTo(offset, line) {
  code.focus();
  let start = offset;
  let end = problemEnd(offset);
  // A problem at the very end of a line or the text, such as a missing bracket: select the character before it.
  if (end === start && start > 0 && code.value[start - 1] !== '\n') start -= 1;
  if (end === offset && start < offset) end = offset;
  code.setSelectionRange(start, end);
  const lineHeight = parseFloat(getComputedStyle(code).lineHeight) || 24;
  const top = (line - 1) * lineHeight;
  if (top < code.scrollTop || top > code.scrollTop + code.clientHeight - 2 * lineHeight) {
    code.scrollTop = Math.max(0, top - 2 * lineHeight);
  }
  code.scrollIntoView({ block: 'nearest' });
}

function showProblems(result) {
  const total = result.problems.length + result.more;
  const first = result.problems[0];
  showReport({ state: 'problems', title: plural(total, 'problem', 'problems'), problems: result.problems, more: result.more });
  return `${plural(total, 'problem', 'problems')}. Line ${first.line}, column ${first.column}: ${first.message}`;
}

/* Line numbers */

function updateLines() {
  let count = 1;
  for (let i = code.value.indexOf('\n'); i !== -1; i = code.value.indexOf('\n', i + 1)) count++;
  if (count !== lineCount || gutter.textContent === '') {
    lineCount = count;
    gutter.textContent = Array.from({ length: count }, (_, i) => i + 1).join('\n');
    gutter.parentElement.style.setProperty('--digits', String(String(count).length));
  }
  syncGutter();
}

function syncGutter() {
  gutter.style.transform = `translateY(${-code.scrollTop}px)`;
}

/** Replaces the text, keeping the browser's own undo where it can, and leaves focus where it was. */
function replaceText(text) {
  const focused = /** @type {HTMLElement | null} */ (document.activeElement);
  replacing = true;
  let done = false;
  if (text.length < NATIVE_UNDO_LIMIT && typeof document.execCommand === 'function') {
    code.focus();
    code.select();
    try { done = document.execCommand('insertText', false, text) && code.value === text; } catch { done = false; }
  }
  if (!done) code.value = text;
  replacing = false;
  code.setSelectionRange(0, 0);
  code.scrollTop = 0;
  code.scrollLeft = 0;
  if (focused && focused !== code) focused.focus();
  updateCopy();
  updateLines();
}

/* Checking and formatting */

/**
 * @param {'check' | 'format'} action
 * @param {{ quiet?: boolean }} [how] Quiet re-checks, while someone types, aren't announced.
 */
async function run(action, { quiet = false } = {}) {
  clearTimeout(recheckTimer);
  const text = code.value;
  const { name, partial } = lang();
  const ticket = ++latest;
  if (!text.trim()) {
    if (quiet) hideReport();
    else {
      showReport({ state: 'empty', title: `Nothing to ${action}`, text: `Paste some ${name} first.` });
      say(`Nothing to ${action}. Paste some ${name} first.`);
    }
    return;
  }
  clearTimeout(busyTimer);
  busyTimer = setTimeout(() => { if (ticket === latest) showReport({ state: 'busy', title: 'Working…' }); }, 400);
  let result;
  try {
    result = await ask(action, text);
  } catch (error) {
    if (ticket !== latest) return;
    const reason = error instanceof Error ? error.message : '';
    const [title, message] = {
      timeout: ['Stopped', 'This was taking too long, so Fair Copy stopped. Try a smaller piece.'],
      crashed: ['Something went wrong', `Fair Copy ran into a problem of its own with this ${name}. Your text is as you left it.`],
    }[reason] ?? ['Couldn’t load', `Fair Copy couldn’t load what it needs for ${name}. Check your connection, then try again.`];
    showReport({ state: 'stopped', title, text: message });
    say(`${title}. ${message}`);
    return;
  }
  // Something newer is on its way, or the text changed while this ran.
  if (ticket !== latest || code.value !== text) return;
  clearTimeout(busyTimer);

  let announcement;
  formatted = false;
  // What formatting may change, for a language Fair Copy can't fully check: it can't vouch for the code itself.
  const changed = keywordCase() === 'preserve' || settings.lang === 'm' ? 'the layout' : 'the layout and keyword case';
  if (result.problems.length) {
    announcement = showProblems(result);
  } else if (result.refused) {
    showReport({ state: 'stopped', title: 'Not formatted', text: result.refused });
    announcement = `Not formatted. ${result.refused}`;
  } else if (action === 'check') {
    if (partial) {
      showReport({ state: 'checked', title: 'No basic problems found', text: result.note, explain: true });
      announcement = `No basic problems found. ${result.note ?? ''}`;
    } else {
      showReport({ state: 'ok', title: `Valid ${name}` });
      announcement = `Valid ${name}.`;
    }
  } else if (result.text === text) {
    formatted = true;
    if (partial) showReport({ state: 'checked', title: 'Already formatted', text: 'Formatting it changes nothing.' });
    else showReport({ state: 'ok', title: 'Already formatted', text: `It’s valid ${name}, and formatting it changes nothing.` });
    announcement = 'Already formatted.';
  } else {
    formatted = true;
    // Formatting again after a change of Indent or Keywords keeps the text from before the first Format for Undo.
    if (original === null) original = text;
    replaceText(result.text);
    undoButton.hidden = false;
    showReport({ state: 'ok', title: 'Formatted', text: partial ? `Only ${changed} changed.` : `It’s valid ${name}.` });
    announcement = 'Formatted.';
  }
  if (!quiet) say(announcement);
}

function undo() {
  if (original === null) return;
  replaceText(original);
  original = null;
  undoButton.hidden = true;
  hideReport();
  $('format').focus();
  say('Formatting undone.');
}

/* Copy */

function updateCopy() {
  copyButton.disabled = !code.value;
}

function resetCopyButton() {
  clearTimeout(copyTimer);
  copyButton.textContent = 'Copy';
}

async function copy() {
  if (!code.value) return;
  try {
    await navigator.clipboard.writeText(code.value);
    copyButton.textContent = 'Copied';
    clearTimeout(copyTimer);
    copyTimer = setTimeout(resetCopyButton, 2000);
    say('Copied to the clipboard.');
  } catch {
    // No clipboard access (an old browser, or a page opened from disk): select the text instead.
    code.focus();
    code.select();
    say('Selected. Press Command-C or Control-C to copy.');
  }
}

/* Wiring */

function onSettingsChanged() {
  writeFragment();
  showSettings();
}

for (const radio of document.querySelectorAll('input[name="lang"]')) {
  radio.addEventListener('change', () => {
    if (!radio.checked) return;
    settings.lang = radio.value;
    onSettingsChanged();
    // A report about another language no longer applies.
    latest++;
    hideReport();
    formatted = false;
    original = null;
    undoButton.hidden = true;
    ask('load').catch(() => {});
  });
}
/** After a Format, a new Indent or Keywords setting applies to the text straight away. Undo still goes back to the start. */
function reformat() {
  if (formatted && !report.hidden) run('format');
}
$('indent').addEventListener('change', () => { settings.indent = $('indent').value; onSettingsChanged(); reformat(); });
$('keywords').addEventListener('change', () => { settings.keywords = $('keywords').value; onSettingsChanged(); reformat(); });
$('options').addEventListener('submit', (event) => event.preventDefault());

code.addEventListener('input', () => {
  updateLines();
  if (replacing) return;
  formatted = false;
  original = null;
  undoButton.hidden = true;
  resetCopyButton();
  updateCopy();
  // Once there's a report, it keeps up with the text: checked again when typing pauses.
  clearTimeout(recheckTimer);
  if (!report.hidden) recheckTimer = setTimeout(() => run('check', { quiet: true }), 500);
});

$('format').addEventListener('click', () => run('format'));
$('check').addEventListener('click', () => run('check'));
copyButton.addEventListener('click', copy);
code.addEventListener('scroll', syncGutter, { passive: true });
undoButton.addEventListener('click', undo);

window.addEventListener('hashchange', () => {
  settings = readFragment();
  showSettings();
  hideReport();
});

settings = readFragment();
showSettings();
updateCopy();
updateLines();
copier.hidden = false;
// Load the chosen language's code now, so the first check is quick.
ask('load').catch(() => {});
