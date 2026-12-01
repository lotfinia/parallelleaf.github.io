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
const suggestion = $('suggest');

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
// Edited since the last Format: Undo then also takes back those edits, and says so.
let edited = false;
// "Keep this language" was chosen: no more suggestions until the box is emptied or the language changes.
let kept = false;
// Whether the last Format went through the browser's own undo history (it does unless the text is very long).
let nativeHistory = false;
// The Format just undone, for Redo: the text from before it and the formatted text.
let formattedText = '';
let redoable = /** @type {{ before: string, after: string } | null} */ (null);
let guessTimer = 0;
// The largest file Open a file or a drop reads. Bigger ones are slow to check, and are rarely code.
const FILE_LIMIT = 20 * 1024 * 1024;
const APPLE = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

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
  // Settings live in the address, so a bookmark keeps them. Worth saying once they differ from the defaults.
  $('bookmark-hint').hidden = Object.entries(settings).every(([key, value]) => value === DEFAULTS[key]);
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
 * `extra` is put after the text, such as a Cancel button.
 * @param {{ state: 'ok' | 'checked' | 'empty' | 'problems' | 'stopped' | 'busy', title: string, text?: string, problems?: any[], more?: number, explain?: boolean, extra?: Node[] }} r
 */
function showReport({ state, title, text = '', problems = [], more = 0, explain = false, extra = [] }) {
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
  for (const node of extra) paragraph.append(' ', node);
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
  // Checking stops, or loses its place, at some problems, so fixing these can turn up more.
  const text = 'Fix these from the top, then check again: a problem can hide others after it.';
  showReport({ state: 'problems', title: plural(total, 'problem', 'problems'), text, problems: result.problems, more: result.more });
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
  nativeHistory = done;
  replacing = false;
  code.setSelectionRange(0, 0);
  code.scrollTop = 0;
  code.scrollLeft = 0;
  if (focused && focused !== code) focused.focus();
  updateCopy();
  updateLines();
}

/** If the top of the text box is above the screen, as after formatting a long text, scroll it back into view. */
function revealBox() {
  // After the browser has finished its own scrolling for the replaced text.
  requestAnimationFrame(() => {
    const top = code.parentElement.getBoundingClientRect().top;
    if (top >= 0) return;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollBy({ top: top - 16, behavior: reduce ? 'instant' : 'smooth' });
  });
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
  // Pressing Format or Check is a good moment to say the text looks like another language. It runs anyway.
  if (!quiet && text.trim()) suggest();
  if (!text.trim()) {
    if (quiet) hideReport();
    else {
      showReport({ state: 'empty', title: `Nothing to ${action}`, text: `Paste some ${name} first.` });
      say(`Nothing to ${action}. Paste some ${name} first.`);
    }
    return;
  }
  clearTimeout(busyTimer);
  busyTimer = setTimeout(() => {
    if (ticket !== latest) return;
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'link';
    cancel.textContent = 'Cancel';
    cancel.addEventListener('click', () => stopWorker(new Error('cancelled')));
    showReport({ state: 'busy', title: 'Working…', text: 'Long texts can take a few seconds.', extra: [cancel] });
    if (!quiet) cancel.focus();
  }, 400);
  const before = report.hidden ? '' : report.dataset.state;
  let result;
  try {
    result = await ask(action, text);
  } catch (error) {
    if (ticket !== latest) return;
    const reason = error instanceof Error ? error.message : '';
    const [title, message] = {
      timeout: ['Stopped', 'This was taking too long, so Fair Copy stopped. Try a smaller piece.'],
      cancelled: ['Stopped', 'You stopped it. Your text is as you left it.'],
      crashed: ['Something went wrong', `Fair Copy ran into a problem of its own with this ${name}. Your text is as you left it.`],
    }[reason] ?? ['Couldn’t load', `Fair Copy couldn’t load what it needs for ${name}. Check your connection, then try again.`];
    showReport({ state: 'stopped', title, text: message });
    say(`${title}. ${message}`);
    if (reason === 'cancelled') $(action).focus();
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
    // After edits, a new Format starts afresh from the edited text.
    if (original === null || edited) original = text;
    edited = false;
    redoable = null;
    replaceText(result.text);
    formattedText = result.text;
    showUndo();
    revealBox();
    showReport({ state: 'ok', title: 'Formatted', text: partial ? `Only ${changed} changed.` : `It’s valid ${name}.` });
    announcement = 'Formatted.';
  }
  if (!quiet) say(announcement);
  // A quiet re-check, while someone types, speaks up only when the result turns: problems appear or go away.
  else if (before !== report.dataset.state && (before === 'problems' || report.dataset.state === 'problems')) say(`Now: ${announcement}`);
}

function showUndo() {
  undoButton.hidden = original === null;
  undoButton.textContent = edited ? 'Undo formatting and later edits' : 'Undo formatting';
}

/** After the text went back to before a Format, by Undo formatting or by the browser's own undo. */
function undone(before, after) {
  redoable = { before, after };
  original = null;
  edited = false;
  showUndo();
  hideReport();
  say('Formatting undone.');
}

function redone() {
  if (!redoable) return;
  original = redoable.before;
  redoable = null;
  edited = false;
  showUndo();
  say('Formatting redone.');
}

/** Undo formatting: through the browser's own history when it can, so Redo works there too. */
function undo() {
  if (original === null) return;
  const before = original;
  const after = code.value;
  const focused = /** @type {HTMLElement | null} */ (document.activeElement);
  if (nativeHistory && !edited) {
    code.focus();
    try { document.execCommand('undo'); } catch { /* falls through to replacing the text */ }
    if (code.value === before) {
      if (focused && focused !== code && focused !== undoButton) focused.focus();
      else $('format').focus();
      return;
    }
  }
  replaceText(before);
  // A replaced text can't be redone through the browser, so Redo puts the formatted text back itself.
  nativeHistory = false;
  undone(before, after);
  if (!focused || focused === undoButton) $('format').focus();
}

function redo() {
  if (!redoable) return false;
  const { after } = redoable;
  if (nativeHistory) {
    const focused = /** @type {HTMLElement | null} */ (document.activeElement);
    code.focus();
    try { document.execCommand('redo'); } catch { /* falls through */ }
    if (focused && focused !== code) focused.focus();
    if (code.value === after) return true;
  }
  replaceText(after);
  redone();
  return true;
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
    suggestion.hidden = true;
    kept = false;
    clearTimeout(guessTimer);
    formatted = false;
    original = null;
    edited = false;
    redoable = null;
    showUndo();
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

code.addEventListener('input', (event) => {
  updateLines();
  if (replacing) return;
  // The browser's own undo and redo, Command-Z in the text box, can take back a Format or put it back.
  const kind = /** @type {InputEvent} */ (event).inputType;
  if (kind === 'historyUndo' && original !== null && code.value === original) {
    undone(original, formattedText);
    resetCopyButton();
    updateCopy();
    return;
  }
  if (kind === 'historyRedo' && redoable && code.value === redoable.after) {
    redone();
    resetCopyButton();
    updateCopy();
    return;
  }
  if (kind !== 'historyUndo' && kind !== 'historyRedo') redoable = null;
  formatted = false;
  // Undo formatting stays, and now also takes back these edits.
  if (original !== null && !edited) {
    edited = true;
    showUndo();
  }
  clearTimeout(guessTimer);
  if (!code.value.trim()) {
    kept = false;
    suggestion.hidden = true;
  } else if (/** @type {InputEvent} */ (event).inputType === 'insertFromPaste') suggest();
  // While typing, guess once typing pauses, and only once there's enough to go on: a lone { or SELECT isn't.
  else guessTimer = setTimeout(() => { if (enough(code.value)) suggest(); }, 500);
  resetCopyButton();
  updateCopy();
  // Once there's a report, it keeps up with the text: checked again when typing pauses.
  clearTimeout(recheckTimer);
  if (!report.hidden) recheckTimer = setTimeout(() => run('check', { quiet: true }), 500);
});

$('format').addEventListener('click', () => run('format'));
$('check').addEventListener('click', () => run('check'));

/* Keyboard: Command or Control and Return formats, with Shift it checks; Z undoes and redoes. */

$('shortcut-hint').textContent = APPLE
  ? 'Command-Return formats and Shift-Command-Return checks. Command-Z undoes, and Shift-Command-Z redoes.'
  : 'Control-Enter formats and Shift-Control-Enter checks. Control-Z undoes, and Control-Y redoes.';
copier.addEventListener('keydown', (event) => {
  if (!(APPLE ? event.metaKey : event.ctrlKey) || event.altKey || event.isComposing) return;
  const key = event.key.toLowerCase();
  if (key === 'enter') {
    event.preventDefault();
    run(event.shiftKey ? 'check' : 'format');
    return;
  }
  // Command-Z and Shift-Command-Z (Control-Z, and Control-Shift-Z or Control-Y, elsewhere) undo and redo the text,
  // a Format included, wherever focus is in the tool. In the text box the browser's own history does it, unless a
  // very long text was formatted without it.
  const isUndo = key === 'z' && !event.shiftKey;
  const isRedo = (key === 'z' && event.shiftKey) || (!APPLE && key === 'y' && !event.shiftKey);
  if (!isUndo && !isRedo) return;
  const inBox = event.target === code;
  if (isUndo) {
    // After edits, the shortcut takes back the last edit, as anywhere else; the Undo formatting button still
    // takes back everything since the Format.
    if (inBox && (nativeHistory || original === null || edited)) return;
    event.preventDefault();
    if (original !== null && !edited) undo();
    else historyStep('undo');
  } else {
    if (inBox && (nativeHistory || !redoable)) return;
    event.preventDefault();
    if (!redo()) historyStep('redo');
  }
});

/** Steps the text box's own history from outside it, keeping focus where it was. */
function historyStep(/** @type {'undo' | 'redo'} */ step) {
  const focused = /** @type {HTMLElement | null} */ (document.activeElement);
  code.focus();
  try { document.execCommand(step); } catch { /* nothing to step */ }
  if (focused && focused !== code) focused.focus();
}

/* Which language the text looks like, after a paste, an open, a pause in typing, or a Format or Check. A
   suggestion only: switching is up to the visitor. */

/** Enough text to guess from: two lines, or 40 characters that aren't spaces. */
const enough = (/** @type {string} */ text) => /\S[^\n]*\n[^\n]*\S/.test(text) || text.replace(/\s+/g, '').length >= 40;

/** @returns {keyof typeof LANGUAGES | null} */
function guess(text) {
  const start = text.trimStart().slice(0, 20000);
  if (/^[[{]/.test(start)) {
    if (/^\{\s*"/.test(start) || /^\[\s*[[{"\d\-tfn\]]/.test(start)) return 'json';
    // BigQuery's arrays and M's records also start with a bracket.
  }
  if (/^(let|section)\b/.test(start) && /\bin\b/.test(start)) return 'm';
  if (/\bON\s+(COLUMNS|ROWS|PAGES|AXIS\s*\(\s*\d+\s*\)|[0-4])\b/i.test(start) || /^\s*SCOPE\s*\(/im.test(start)) return 'mdx';
  if (/^(select|with|insert|update|delete|merge|create|alter|declare|drop)\b/i.test(start)) {
    if (/`[^`\n]+`|\b(STRUCT|ARRAY)\s*<|\bEXCEPT\s*\(|\bQUALIFY\b|^\s*#/im.test(start)) return 'bigquery';
    if (/\[[^\]\n]+\]\.\[|\bTOP\s*\(?\d|\bNOLOCK\b|@@|\bGO\s*$|\bNVARCHAR\b|\bDECLARE\s+@/im.test(start)) return 'tsql';
    return settings.lang === 'bigquery' || settings.lang === 'tsql' ? null : 'tsql';
  }
  return null;
}

function suggest() {
  const found = kept ? null : guess(code.value);
  if (!found || found === settings.lang) {
    suggestion.hidden = true;
    return;
  }
  // Already showing this suggestion: don't announce it again on every pause.
  if (!suggestion.hidden && $('suggest-switch').dataset.lang === found) return;
  const { name } = LANGUAGES[found];
  $('suggest-text').textContent = `This looks like ${name}.`;
  const button = $('suggest-switch');
  button.textContent = `Switch to ${name}`;
  button.dataset.lang = found;
  suggestion.hidden = false;
  say(`This looks like ${name}. Switch to ${name} is next to the language buttons.`);
}

$('suggest-switch').addEventListener('click', () => {
  const radio = /** @type {HTMLInputElement | null} */ (document.querySelector(`input[name="lang"][value="${$('suggest-switch').dataset.lang}"]`));
  if (!radio) return;
  radio.checked = true;
  radio.dispatchEvent(new Event('change'));
  code.focus();
});
$('suggest-dismiss').addEventListener('click', () => {
  kept = true;
  suggestion.hidden = true;
  code.focus();
});

/* Open a file, or drop one on the text box. It's read here in the browser; nothing is sent anywhere. */

/** @param {File} file */
async function load(file) {
  if (file.size > FILE_LIMIT) {
    showReport({ state: 'stopped', title: 'Not opened', text: `${file.name} is over 20 MB, too big for Fair Copy.` });
    say(`Not opened. ${file.name} is over 20 MB, too big for Fair Copy.`);
    return;
  }
  let text;
  try {
    text = await file.text();
  } catch {
    showReport({ state: 'stopped', title: 'Not opened', text: `Fair Copy couldn’t read ${file.name}.` });
    say(`Not opened. Fair Copy couldn’t read ${file.name}.`);
    return;
  }
  if (text.includes('\u0000')) {
    showReport({ state: 'stopped', title: 'Not opened', text: `${file.name} isn’t a text file.` });
    say(`Not opened. ${file.name} isn’t a text file.`);
    return;
  }
  original = null;
  edited = false;
  redoable = null;
  showUndo();
  replaceText(text);
  suggest();
  // Check it straight away, unless it looks like another language: then the visitor picks first.
  if (suggestion.hidden) run('check');
  else hideReport();
}

const picker = /** @type {HTMLInputElement} */ ($('file'));
$('open').addEventListener('click', () => picker.click());
picker.addEventListener('change', () => {
  const [file] = picker.files ?? [];
  picker.value = '';
  if (file) load(file);
});
const box = code.parentElement;
const hasFiles = (/** @type {DragEvent} */ event) => [...(event.dataTransfer?.types ?? [])].includes('Files');
box.addEventListener('dragover', (event) => {
  if (!hasFiles(event)) return;
  event.preventDefault();
  box.classList.add('dropping');
});
box.addEventListener('dragleave', () => box.classList.remove('dropping'));
box.addEventListener('drop', (event) => {
  box.classList.remove('dropping');
  const file = event.dataTransfer?.files?.[0];
  if (!file) return;
  event.preventDefault();
  load(file);
});
copyButton.addEventListener('click', copy);
code.addEventListener('scroll', syncGutter, { passive: true });
undoButton.addEventListener('click', undo);

window.addEventListener('hashchange', () => {
  settings = readFragment();
  showSettings();
  hideReport();
  suggestion.hidden = true;
});

settings = readFragment();
showSettings();
updateCopy();
updateLines();
copier.hidden = false;
// Load the chosen language's code now, so the first check is quick.
ask('load').catch(() => {});
