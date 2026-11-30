// JSON for Fair Copy: strict JSON as RFC 8259 defines it. jsonc-parser (the parser in VS Code) does the checking,
// with its comments and trailing commas turned off, and the browser's own JSON.parse has to agree. Formatting only
// changes spaces and line breaks, so numbers too big for JavaScript and repeated keys come out exactly as written.
import { applyEdits, format as formatEdits, parse, ParseErrorCode as Code } from 'jsonc-parser';
import { problemAt } from './position.js';

/** @typedef {import('./position.js').Problem} Problem */

// The most problems one check lists. After the first few, they're usually knock-on effects of the first.
export const MAX_PROBLEMS = 20;

const MESSAGES = {
  [Code.InvalidSymbol]: 'JSON doesn’t allow this. A value is a string in double quotes, a number, true, false, null, an object, or an array.',
  [Code.InvalidNumberFormat]: 'JSON doesn’t allow a number written this way.',
  [Code.PropertyNameExpected]: 'Expected a property name in double quotes.',
  [Code.ValueExpected]: 'Expected a value.',
  [Code.ColonExpected]: 'Expected a colon after the property name.',
  [Code.CommaExpected]: 'Expected a comma.',
  [Code.CloseBraceExpected]: 'Expected a closing brace: }.',
  [Code.CloseBracketExpected]: 'Expected a closing bracket: ].',
  [Code.EndOfFileExpected]: 'Expected the end. JSON has one value at the top, and this comes after it.',
  [Code.InvalidCommentToken]: 'JSON doesn’t allow comments.',
  [Code.UnexpectedEndOfComment]: 'This comment never ends, and JSON doesn’t allow comments.',
  [Code.UnexpectedEndOfString]: 'This string never ends. It needs a closing double quote on the same line.',
  [Code.UnexpectedEndOfNumber]: 'This number ends too soon.',
  [Code.InvalidUnicode]: 'A \\u escape needs four hexadecimal digits.',
  [Code.InvalidEscapeCharacter]: 'JSON doesn’t allow this backslash escape.',
  [Code.InvalidCharacter]: 'A string can’t contain a tab, line break, or other control character. Write it as an escape, such as \\t or \\n.',
};

/** Where the last character before an offset is, skipping whitespace, or -1. */
function before(text, offset) {
  let i = offset - 1;
  while (i >= 0 && /\s/.test(text[i])) i--;
  return i;
}

/**
 * @param {string} text
 * @returns {{ problems: Problem[], more: number }}
 */
export function check(text) {
  /** @type {import('jsonc-parser').ParseError[]} */
  const errors = [];
  parse(text, errors, { disallowComments: true, allowTrailingComma: false, allowEmptyContent: false });
  const problems = [];
  for (const { error, offset } of errors) {
    const atCloser = (error === Code.ValueExpected || error === Code.PropertyNameExpected) && /[\]}]/.test(text[offset] ?? '');
    const previous = atCloser ? before(text, offset) : -1;
    // A missing value at a closing bracket is a real problem only straight after a colon or a comma. Anywhere
    // else, it's a knock-on effect of an earlier problem.
    if (atCloser && error === Code.ValueExpected && text[previous] !== ':' && text[previous] !== ',') continue;
    // A trailing comma shows up as a missing value or name at the closing bracket: point at the comma instead.
    const comma = atCloser && text[previous] === ',' ? previous : -1;
    // A number like 01 reads as 0, then a 1 that should have been a comma.
    const leadingZero = (error === Code.CommaExpected || error === Code.EndOfFileExpected) && /\d/.test(text[offset] ?? '')
      && /(^|[^\d.eE+-])-?0$/.test(text.slice(0, offset));
    let problem;
    if (comma !== -1) problem = problemAt(text, comma, 'JSON doesn’t allow a comma after the last item.');
    else if (leadingZero) problem = problemAt(text, offset - 1, 'JSON doesn’t allow a number to start with 0, unless it’s 0 or a decimal like 0.5.');
    else problem = problemAt(text, offset, MESSAGES[error] ?? 'JSON doesn’t allow this.');
    // After one problem, the rest of its line usually reports knock-on effects, so keep the first on each line.
    if (problems.at(-1)?.line !== problem.line) problems.push(problem);
  }
  if (!problems.length) {
    try {
      JSON.parse(text);
    } catch (e) {
      problems.push(problemAt(text, 0, `Your browser’s own JSON reader rejects this: ${e instanceof Error ? e.message : e}`));
    }
  }
  return { problems: problems.slice(0, MAX_PROBLEMS), more: Math.max(0, problems.length - MAX_PROBLEMS) };
}

/**
 * @param {string} text
 * @param {{ indent?: 2 | 4 | 'tab' }} [options]
 * @returns {{ problems: Problem[], more: number, text?: string, refused?: string }}
 */
export function format(text, { indent = 2 } = {}) {
  const checked = check(text);
  if (checked.problems.length) return checked;
  const tabs = indent === 'tab';
  const edits = formatEdits(text, undefined, { tabSize: tabs ? 4 : indent, insertSpaces: !tabs, eol: '\n', keepLines: false });
  const formatted = applyEdits(text, edits).trim();
  // Only spacing should have changed. If anything else did, keep the original.
  if (check(formatted).problems.length || JSON.stringify(JSON.parse(formatted)) !== JSON.stringify(JSON.parse(text))) {
    return { problems: [], more: 0, refused: 'Fair Copy couldn’t format this without changing it, so your text is as you left it.' };
  }
  return { problems: [], more: 0, text: formatted };
}
