// Power Query M for Fair Copy, the formula language of Power Query in Power BI, Excel, and Fabric. Microsoft's own
// parser and formatter read and write it (@microsoft/powerquery-parser and @microsoft/powerquery-formatter, the
// ones behind the Power Query extension for VS Code), so checking is exact: what passes here parses in Power Query.
// It doesn't know your data sources, columns, or functions, and nothing is run.
//
// M is case-sensitive, so there's no keyword case to change. Formatting is guarded like the other languages': the
// result replaces the text only if it has the same tokens and comments.
import { DefaultSettings as FormatDefaults, tryFormat } from '@microsoft/powerquery-formatter';
import { DefaultSettings, ResultUtils, TaskUtils } from '@microsoft/powerquery-parser';
import { problemAt } from './position.js';

/** @typedef {import('./position.js').Problem} Problem */

const REFUSED = 'Fair Copy couldn’t format this without changing more than its spacing, so your text is as you left it.';

const UNCLOSED = {
  Text: 'This string never ends. It needs a closing ".',
  QuotedIdentifier: 'This quoted name never ends. It needs a closing ".',
  MultilineComment: 'This comment never ends. It needs a closing */.',
};

/** The parser's message in plainer words: “in” for keyword <'in'>, and no list of every token it could have taken. */
function plain(/** @type {string} */ message) {
  let out = message
    .replace(/(?:an? )?keyword <'([^']+)'>/g, '“$1”')
    .replace(/right (parenthesis|brace|bracket)/g, 'closing $1')
    .replace(/left (parenthesis|brace|bracket)/g, 'opening $1')
    .replace(/ or closing (parenthesis|brace|bracket)/g, ' or a closing $1')
    .replace(/ <'[^']*'>/g, '')
    .replace(/the end-of-stream was reached instead/g, 'the query ends here')
    .replace(/^Expected to find /, 'Expected ')
    .trim();
  if (!/[.!?]$/.test(out)) out += '.';
  return out[0].toUpperCase() + out.slice(1);
}

/** The comma just before an offset, skipping spaces, or -1. */
function commaBefore(/** @type {string} */ text, /** @type {number} */ offset) {
  let i = offset - 1;
  while (i >= 0 && /\s/.test(text[i])) i--;
  return text[i] === ',' ? i : -1;
}

/**
 * The parser's error as a problem, at the token it stopped on, or the end of the text.
 * @param {string} text
 * @param {any} error
 * @returns {Problem}
 */
function toProblem(text, error) {
  // Tell the errors apart by their fields, not their class names, which minifying the bundle changes.
  const inner = error?.innerError ?? {};
  const token = inner.foundToken?.token ?? inner.foundToken;
  const found = token?.positionStart?.codeUnit;
  const offset = typeof found === 'number' ? found : (inner.graphemePosition?.codeUnit ?? text.trimEnd().length);

  // A whole expression was read, and more follows it: "Finished parsing but more tokens remain".
  const unused = inner.firstUnusedToken;
  if (typeof unused?.positionStart?.codeUnit === 'number') {
    return problemAt(text, unused.positionStart.codeUnit, `Expected the end of the query, but found “${unused.data}”. A query is one expression, such as a let … in.`);
  }

  if (inner.graphemePosition && UNCLOSED[inner.kind]) return problemAt(text, offset, UNCLOSED[inner.kind]);
  if (inner.kind === 'LetExpression' || inner.kind === 'DanglingComma') {
    const comma = commaBefore(text, offset);
    const message = inner.kind === 'LetExpression'
      ? 'A comma can’t come right before “in”. Remove it, or add another step after it.'
      : 'Nothing comes after this comma. Remove it, or add another item after it.';
    return problemAt(text, comma === -1 ? offset : comma, message);
  }
  if (Array.isArray(inner.expectedAnyTokenKinds)) {
    // The parser lists every kind of token a value could start with. "A value" says it.
    const what = token ? `but found “${token.data}”` : 'but the query ends here';
    return problemAt(text, offset, `Expected a value, ${what}.`);
  }
  return problemAt(text, offset, plain(String(error?.message ?? error)));
}

/**
 * @param {string} text
 * @returns {Promise<{ problems: Problem[], more: number }>}
 */
export async function check(text) {
  const task = await TaskUtils.tryLexParse(DefaultSettings, text);
  return task.resultKind === 'Error' ? { problems: [toProblem(text, task.error)], more: 0 } : { problems: [], more: 0 };
}

/** The text's tokens and comments, for comparing a formatted text with the original. */
function tokens(/** @type {string} */ text) {
  const lexed = TaskUtils.tryLex(DefaultSettings, text);
  if (lexed.resultKind === 'Error') return null;
  const { tokens: list, comments } = lexed.lexerSnapshot;
  return JSON.stringify([
    list.map((/** @type {any} */ t) => [t.kind, t.data]),
    comments.map((/** @type {any} */ c) => c.data.replace(/\s+/g, '')),
  ]);
}

/**
 * @param {string} text
 * @param {{ indent?: 2 | 4 | 'tab' }} [options]
 * @returns {Promise<{ problems: Problem[], more: number, text?: string, refused?: string }>}
 */
export async function format(text, { indent = 4 } = {}) {
  const checked = await check(text);
  if (checked.problems.length) return checked;
  const result = await tryFormat({
    ...FormatDefaults,
    newlineLiteral: '\n',
    indentationLiteral: indent === 'tab' ? '\t' : ' '.repeat(indent),
  }, text);
  if (ResultUtils.isError(result)) return { problems: [], more: 0, refused: REFUSED };
  const formatted = String(result.value).trimEnd();
  if (tokens(formatted) !== tokens(text)) return { problems: [], more: 0, refused: REFUSED };
  return { problems: [], more: 0, text: formatted };
}
