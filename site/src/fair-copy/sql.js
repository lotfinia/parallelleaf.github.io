// T-SQL and BigQuery for Fair Copy. SQL Formatter (sql-formatter) does the formatting. Nothing that runs in a
// browser checks SQL the way SQL Server or BigQuery do, so the checking is limited and says so:
// - Fair Copy's own scan, below, finds unclosed strings, quoted names, and comments, and unmatched parentheses
//   (and in BigQuery, brackets), with a clear message at the right place.
// - Anything SQL Formatter then can't read is reported where it stopped, or at the CASE that has no END.
// The scan also guards the formatting: the result replaces the text only if nothing but spacing, and the case of
// keywords when asked, has changed.
import { bigquery, formatDialect, transactsql } from 'sql-formatter';
import { offsetOf, problemAt, problemAtLine } from './position.js';

/** @typedef {import('./position.js').Problem} Problem */
/** @typedef {'tsql' | 'bigquery'} Dialect */
/** @typedef {{ open: string, close: string, doubled?: boolean, backslash?: boolean, unclosed: string }} Quote */

const DIALECTS = { tsql: transactsql, bigquery };

// T-SQL that SQL Formatter's T-SQL doesn't read: $ pseudo-columns ($identity, $rowguid, $node_id, $action), money
// literals ($23, $1.50), and sizes (5MB, 1GB). As custom parameters, they're kept exactly as written.
const TSQL_TOKENS = [
  { regex: String.raw`\$[A-Za-z_][A-Za-z0-9_]*` },
  { regex: String.raw`\$[0-9]+(?:\.[0-9]+)?` },
  { regex: String.raw`[0-9]+(?:[kKmMgGtT][bB])` },
];

// One line, shown under a clean check. The page adds a link to the full list of what's checked.
export const NOTE = 'A basic check: it doesn’t know your tables or columns, or every rule of the language, so SQL that passes here can still fail.';

const REFUSED = 'Fair Copy couldn’t format this without changing more than its spacing, so your text is as you left it.';

/** @type {Record<Dialect, Quote[]>} Longest first, so ''' is found before '. */
const QUOTES = {
  // T-SQL doubles a quote to escape it: 'it''s', [odd]]name], "say ""hi""".
  tsql: [
    { open: "'", close: "'", doubled: true, unclosed: 'This string never ends. It needs a closing \'.' },
    { open: '"', close: '"', doubled: true, unclosed: 'This quoted name never ends. It needs a closing ".' },
    { open: '[', close: ']', doubled: true, unclosed: 'This bracketed name never ends. It needs a closing ].' },
  ],
  // BigQuery escapes with a backslash, in strings and in `quoted names`, and has triple-quoted strings.
  bigquery: [
    { open: "'''", close: "'''", backslash: true, unclosed: 'This string never ends. It needs a closing \'\'\'.' },
    { open: '"""', close: '"""', backslash: true, unclosed: 'This string never ends. It needs a closing """.' },
    { open: "'", close: "'", backslash: true, unclosed: 'This string never ends. It needs a closing \' on the same line.' },
    { open: '"', close: '"', backslash: true, unclosed: 'This string never ends. It needs a closing " on the same line.' },
    { open: '`', close: '`', backslash: true, unclosed: 'This quoted name never ends. It needs a closing `.' },
  ],
};

/**
 * Splits SQL into spaces, comments, quoted strings and names, and everything else, one character at a time, and
 * notes what's left open.
 * @param {string} text
 * @param {Dialect} dialect
 */
export function scan(text, dialect) {
  const bq = dialect === 'bigquery';
  /** @type {{ type: 'space' | 'line-comment' | 'block-comment' | 'quoted' | 'other', start: number, end: number }[]} */
  const tokens = [];
  /** @type {Problem[]} */
  const problems = [];
  /** @type {{ char: string, start: number }[]} */
  const open = [];
  const n = text.length;
  let i = 0;
  while (i < n) {
    const start = i;
    const c = text[i];
    if (/\s/.test(c)) {
      while (i < n && /\s/.test(text[i])) i++;
      tokens.push({ type: 'space', start, end: i });
      continue;
    }
    if (text.startsWith('--', i) || (bq && c === '#')) {
      const end = text.indexOf('\n', i);
      i = end === -1 ? n : end;
      tokens.push({ type: 'line-comment', start, end: i });
      continue;
    }
    if (text.startsWith('/*', i)) {
      // T-SQL comments nest; BigQuery's don't.
      let depth = 1;
      i += 2;
      while (i < n && depth > 0) {
        if (!bq && text.startsWith('/*', i)) { depth++; i += 2; }
        else if (text.startsWith('*/', i)) { depth--; i += 2; }
        else i++;
      }
      if (depth > 0) problems.push(problemAt(text, start, 'This comment never ends. It needs a closing */.'));
      tokens.push({ type: 'block-comment', start, end: i });
      continue;
    }
    const quote = QUOTES[dialect].find((q) => text.startsWith(q.open, i));
    if (quote) {
      i += quote.open.length;
      let closed = false;
      while (i < n) {
        if (quote.backslash && text[i] === '\\') { i += 2; continue; }
        if (text.startsWith(quote.close, i)) {
          if (quote.doubled && text.startsWith(quote.close, i + quote.close.length)) { i += 2 * quote.close.length; continue; }
          i += quote.close.length;
          closed = true;
          break;
        }
        i++;
      }
      if (!closed) {
        problems.push(problemAt(text, start, quote.unclosed));
        i = n;
      }
      tokens.push({ type: 'quoted', start, end: Math.min(i, n) });
      continue;
    }
    if (c === '(' || (bq && c === '[')) open.push({ char: c, start });
    else if (c === ')' || (bq && c === ']')) {
      const match = c === ')' ? '(' : '[';
      if (open.at(-1)?.char === match) open.pop();
      else problems.push(problemAt(text, start, c === ')' ? 'This closing parenthesis has no opening one.' : 'This closing bracket has no opening one.'));
    }
    i++;
    tokens.push({ type: 'other', start, end: i });
  }
  for (const { char, start } of open) {
    problems.push(problemAt(text, start, char === '(' ? 'This parenthesis is never closed.' : 'This bracket is never closed.'));
  }
  problems.sort((a, b) => a.offset - b.offset);
  return { tokens, problems };
}

/**
 * The SQL with everything that formatting may change taken out: spaces, and the spacing in comments. Line comments
 * keep their line break, since joining the next line to one would comment it out. With `foldCase`, everything but
 * strings and quoted names is lowercased, for when keyword case was changed.
 * @param {string} text
 * @param {Dialect} dialect
 * @param {boolean} foldCase
 */
function essence(text, dialect, foldCase) {
  let out = '';
  for (const { type, start, end } of scan(text, dialect).tokens) {
    const s = text.slice(start, end);
    if (type === 'space') continue;
    if (type === 'line-comment') out += `${s.replace(/\s+/g, '')}\n`;
    else if (type === 'block-comment') out += s.replace(/\s+/g, '');
    else if (type === 'quoted') out += s;
    else out += foldCase ? s.toLowerCase() : s;
  }
  return out;
}

/**
 * SQL Formatter lays out T-SQL's table hints, WITH (NOLOCK), and BigQuery's WITH OFFSET as if WITH began a new
 * clause. This puts them back beside what they belong to. Only spacing changes, which the guard confirms.
 * @param {string} text Formatted SQL
 * @param {Dialect} dialect
 */
export function tidy(text, dialect) {
  if (dialect === 'bigquery') {
    return text.replace(/\n[ \t]*(with)\n[ \t]*(offset)\b(?:\n[ \t]*(as)\b)?/gi, (_, w, o, a) => ` ${w} ${o}${a ? ` ${a}` : ''}`);
  }
  // Strings, quoted names, and comments are never touched: only the spaces between them.
  const shielded = scan(text, dialect).tokens.filter((t) => t.type !== 'space' && t.type !== 'other');
  const shieldAt = (/** @type {number} */ i) => {
    let lo = 0;
    let hi = shielded.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (shielded[mid].end <= i) lo = mid + 1;
      else if (shielded[mid].start > i) hi = mid - 1;
      else return shielded[mid];
    }
    return null;
  };
  // A CTE's WITH is followed by its name, so WITH and then a parenthesis is a hint.
  let out = '';
  let last = 0;
  for (const m of text.matchAll(/\n[ \t]*(with)\n[ \t]*\(/gi)) {
    if (m.index < last || shieldAt(m.index + 1)) continue;
    const open = m.index + m[0].length - 1;
    let depth = 0;
    let close = -1;
    let lineComment = false;
    for (let i = open; i < text.length && close === -1; i++) {
      const shield = shieldAt(i);
      if (shield) {
        lineComment ||= shield.type === 'line-comment';
        i = shield.end - 1;
      } else if (text[i] === '(') depth++;
      else if (text[i] === ')' && --depth === 0) close = i;
    }
    // A line comment in the hints needs its line break, so those are left as they are.
    if (close === -1 || lineComment) continue;
    let hints = '';
    for (let i = open; i <= close; i++) {
      const shield = shieldAt(i);
      if (shield) {
        hints += text.slice(i, shield.end);
        i = shield.end - 1;
      } else if (/\s/.test(text[i])) {
        let j = i;
        while (j <= close && /\s/.test(text[j])) j++;
        if (hints.at(-1) !== '(' && text[j] !== ')') hints += ' ';
        i = j - 1;
      } else hints += text[i];
    }
    out += `${text.slice(last, m.index)} ${m[1]} ${hints}`;
    last = close + 1;
  }
  return out + text.slice(last);
}

/**
 * The CASE left open where SQL Formatter stopped, if there is one: CASE and END outside strings, quoted names, and
 * comments, counted up to that point. Only used once SQL Formatter has already failed, so a BEGIN … END block can
 * at worst hide an open CASE, never invent one.
 * @param {string} text
 * @param {Dialect} dialect
 * @param {number} stop
 */
function openCase(text, dialect, stop) {
  let words = '';
  for (const { type, start, end } of scan(text, dialect).tokens) {
    words += type === 'other' || type === 'space' ? text.slice(start, end) : ' '.repeat(end - start);
  }
  const open = [];
  for (const m of words.slice(0, stop).matchAll(/(?<![\w@#$])(case|end)(?![\w@#$])/gi)) {
    if (m[1].toLowerCase() === 'case') open.push(m.index);
    else open.pop();
  }
  return open.at(-1) ?? -1;
}

/**
 * SQL Formatter's error as a problem. Its tokenizer says `Unexpected "…" at line 1 column 8`, and its parser
 * `Parse error at token: FROM at line 1 column 31`.
 * @param {string} text
 * @param {unknown} error
 * @returns {Problem}
 */
function toProblem(text, error, dialect) {
  const message = error instanceof Error ? error.message : String(error);
  const where = message.match(/at line (\d+) column (\d+)/);
  const line = where ? Number(where[1]) : 1;
  const column = where ? Number(where[2]) : 1;
  const token = message.match(/^Parse error at token: (.*?) at line/)?.[1];
  const unexpected = message.match(/^Parse error: Unexpected "(.{0,24})/)?.[1]?.trim();
  let said;
  if (token === '«EOF»') said = 'The SQL ends before a statement does. Something at the end is probably unfinished.';
  else if (token) said = `Fair Copy can’t follow the SQL from “${token}” on. Something just before it is probably missing or unfinished.`;
  else if (unexpected) said = `Fair Copy doesn’t recognize “${unexpected}” here.`;
  else said = 'Fair Copy can’t read the SQL from here.';
  if (token) {
    const unfinished = openCase(text, dialect, offsetOf(text, line, column));
    if (unfinished !== -1) return problemAt(text, unfinished, 'This CASE has no END.');
  }
  return problemAtLine(text, line, column, said);
}

/**
 * @param {string} text
 * @param {{ lang: Dialect, indent?: 2 | 4 | 'tab', keywords?: 'preserve' | 'upper' | 'lower' }} options
 */
function run(text, { lang, indent = 2, keywords = 'preserve' }) {
  const { problems } = scan(text, lang);
  if (problems.length) return { problems };
  try {
    const formatted = formatDialect(text, {
      dialect: DIALECTS[lang],
      ...(lang === 'tsql' ? { paramTypes: { custom: TSQL_TOKENS } } : {}),
      tabWidth: indent === 'tab' ? 4 : indent,
      useTabs: indent === 'tab',
      keywordCase: keywords,
      dataTypeCase: keywords,
      functionCase: keywords,
    });
    return { problems: [], formatted: tidy(formatted, lang) };
  } catch (error) {
    return { problems: [toProblem(text, error, lang)] };
  }
}

/**
 * @param {string} text
 * @param {{ lang: Dialect }} options
 * @returns {{ problems: Problem[], more: number, note?: string }}
 */
export function check(text, { lang }) {
  const { problems } = run(text, { lang });
  return problems.length ? { problems, more: 0 } : { problems: [], more: 0, note: NOTE };
}

/**
 * @param {string} text
 * @param {{ lang: Dialect, indent?: 2 | 4 | 'tab', keywords?: 'preserve' | 'upper' | 'lower' }} options
 * @returns {{ problems: Problem[], more: number, text?: string, refused?: string, note?: string }}
 */
export function format(text, options) {
  const { problems, formatted } = run(text, options);
  if (problems.length || formatted === undefined) return { problems, more: 0 };
  const foldCase = (options.keywords ?? 'preserve') !== 'preserve';
  if (essence(formatted, options.lang, foldCase) !== essence(text, options.lang, foldCase)) {
    return { problems: [], more: 0, refused: REFUSED };
  }
  return { problems: [], more: 0, text: formatted.trimEnd(), note: NOTE };
}
