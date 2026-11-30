// MDX for Fair Copy: Multidimensional Expressions, the query language of Analysis Services cubes, not Markdown
// with JSX. No open-source library reads MDX in the browser, so this file is Fair Copy's own:
// - a tokenizer, which also finds unclosed [names], strings, and comments, and unmatched braces and parentheses;
// - checks on each query's shape: a SELECT needs a FROM and a cube, each axis an ON, each WITH MEMBER or SET an AS,
//   and in a script, each SCOPE an END SCOPE;
// - a formatter in SQL Formatter's style: clauses on their own lines, one axis or formula per line, and sets,
//   tuples, and calls longer than a line split one item per line. Script statements get a line each, indented
//   inside SCOPE … END SCOPE. The page asks for UPPERCASE keywords and function names unless told otherwise.
// Formatting is guarded like SQL's: the result replaces the text only if it has the same tokens, apart from the
// case of keywords and function names when asked. Names in brackets and strings are never changed.
import { problemAt } from './position.js';

/** @typedef {import('./position.js').Problem} Problem */
/** @typedef {{ type: 'word' | 'name' | 'string' | 'number' | 'line-comment' | 'block-comment' | 'punct' | 'op' | 'other', text: string, start: number, fn?: boolean, unary?: boolean }} Token */
/** @typedef {{ type: 'group', open: Token, close: Token, items: Item[] }} Group */
/** @typedef {Token | Group} Item */

export const NOTE = 'Fair Copy finds unclosed names, strings, comments, braces, and parentheses; queries missing a FROM, an axis’s ON, or a calculated member’s AS; and a SCOPE with no END SCOPE. It doesn’t know your cube’s dimensions and measures, or every MDX function, so a query that passes here can still fail.';

const REFUSED = 'Fair Copy couldn’t format this without changing more than its spacing, so your text is as you left it.';

// The Keywords setting changes the case of the words in these three lists, wherever they are, and of any other
// function called with parentheses, unless it follows a dot (MyAssembly.MyFunction() is left as written). MDX
// doesn't care about case, so none of this changes what a query means.
const KEYWORDS = new Set([
  'SELECT', 'FROM', 'WHERE', 'WITH', 'MEMBER', 'SET', 'CELL', 'CALCULATION', 'PROPERTIES', 'DIMENSION', 'AS', 'ON',
  'NON', 'EMPTY', 'COLUMNS', 'ROWS', 'PAGES', 'SECTIONS', 'CHAPTERS', 'AXIS', 'AND', 'OR', 'NOT', 'XOR', 'IS', 'NULL',
  'CASE', 'WHEN', 'THEN', 'ELSE', 'END', 'IF', 'CREATE', 'ALTER', 'DROP', 'SCOPE', 'THIS', 'CURRENTCUBE', 'CALCULATE',
  'FORMAT_STRING', 'SOLVE_ORDER', 'VISIBLE', 'NON_EMPTY_BEHAVIOR', 'SESSION', 'GLOBAL', 'HIDDEN', 'DRILLTHROUGH',
  'MAXROWS', 'FIRSTROWSET', 'RETURN', 'EXISTING', 'FREEZE', 'FOR', 'CUBE',
]);
// The MDX functions in Microsoft's reference, including the ones written after a dot, such as .Members.
const FUNCTIONS = new Set([
  'ADDCALCULATEDMEMBERS', 'AGGREGATE', 'ALLMEMBERS', 'ANCESTOR', 'ANCESTORS', 'ASCENDANTS', 'AVG', 'BOTTOMCOUNT',
  'BOTTOMPERCENT', 'BOTTOMSUM', 'CALCULATIONCURRENTPASS', 'CALCULATIONPASSVALUE', 'CHILDREN', 'CLOSINGPERIOD',
  'COALESCEEMPTY', 'CORRELATION', 'COUNT', 'COUSIN', 'COVARIANCE', 'COVARIANCEN', 'CROSSJOIN', 'CURRENT',
  'CURRENTMEMBER', 'CURRENTORDINAL', 'CUSTOMDATA', 'DATAMEMBER', 'DEFAULTMEMBER', 'DESCENDANTS', 'DIMENSIONS',
  'DISTINCT', 'DISTINCTCOUNT', 'DRILLDOWNLEVEL', 'DRILLDOWNLEVELBOTTOM', 'DRILLDOWNLEVELTOP', 'DRILLDOWNMEMBER',
  'DRILLDOWNMEMBERBOTTOM', 'DRILLDOWNMEMBERTOP', 'DRILLUPLEVEL', 'DRILLUPMEMBER', 'ERROR', 'EXCEPT', 'EXISTS',
  'EXTRACT', 'FILTER', 'FIRSTCHILD', 'FIRSTSIBLING', 'GENERATE', 'HEAD', 'HIERARCHIZE', 'HIERARCHY', 'IIF',
  'INTERSECT', 'ISANCESTOR', 'ISEMPTY', 'ISGENERATION', 'ISLEAF', 'ISSIBLING', 'ITEM', 'KPIGOAL', 'KPISTATUS',
  'KPITREND', 'KPIVALUE', 'KPIWEIGHT', 'KPICURRENTTIMEMEMBER', 'KPIPARENT', 'LAG', 'LASTCHILD', 'LASTPERIODS',
  'LASTSIBLING', 'LEAD', 'LEAVES', 'LEVEL', 'LEVELS', 'LINKMEMBER', 'LINREGINTERCEPT', 'LINREGPOINT', 'LINREGR2',
  'LINREGSLOPE', 'LINREGVARIANCE', 'LOOKUPCUBE', 'MAX', 'MEASUREGROUPMEASURES', 'MEDIAN', 'MEMBERS', 'MEMBERTOSTR',
  'MIN', 'MTD', 'NAME', 'NAMETOSET', 'NEXTMEMBER', 'NONEMPTY', 'NONEMPTYCROSSJOIN', 'OPENINGPERIOD', 'ORDER',
  'ORDINAL', 'PARALLELPERIOD', 'PARENT', 'PERIODSTODATE', 'PREDICT', 'PREVMEMBER', 'QTD', 'RANK', 'ROLLUPCHILDREN',
  'ROOT', 'SETTOARRAY', 'SETTOSTR', 'SIBLINGS', 'STDDEV', 'STDDEVP', 'STDEV', 'STDEVP', 'STRIPCALCULATEDMEMBERS',
  'STRTOMEMBER', 'STRTOSET', 'STRTOTUPLE', 'STRTOVALUE', 'SUBSET', 'SUM', 'TAIL', 'TOGGLEDRILLSTATE', 'TOPCOUNT',
  'TOPPERCENT', 'TOPSUM', 'TUPLETOSTR', 'UNION', 'UNIQUENAME', 'UNKNOWNMEMBER', 'UNORDER', 'USERNAME', 'VALIDMEASURE',
  'VALUE', 'VAR', 'VARIANCE', 'VARIANCEP', 'VARP', 'VISUALTOTALS', 'WTD', 'YTD',
]);
// Flags that functions take, such as Order's BDESC, and the intrinsic member and cell properties.
const FLAGS = new Set([
  'ASC', 'DESC', 'BASC', 'BDESC', 'SELF', 'AFTER', 'BEFORE', 'BEFORE_AND_AFTER', 'SELF_AND_AFTER', 'SELF_AND_BEFORE',
  'SELF_BEFORE_AFTER', 'ALL', 'RECURSIVE', 'INCLUDE_CALC_MEMBERS', 'EXCLUDEEMPTY', 'INCLUDEEMPTY', 'POST',
  'MEMBER_CAPTION', 'MEMBER_NAME', 'MEMBER_UNIQUE_NAME', 'MEMBER_KEY', 'MEMBER_TYPE', 'MEMBER_VALUE',
  'PARENT_UNIQUE_NAME', 'PARENT_LEVEL', 'LEVEL_NUMBER', 'LEVEL_UNIQUE_NAME', 'HIERARCHY_UNIQUE_NAME',
  'CHILDREN_CARDINALITY', 'FORMATTED_VALUE', 'CELL_ORDINAL', 'FORE_COLOR', 'BACK_COLOR', 'FONT_NAME', 'FONT_SIZE',
  'FONT_FLAGS', 'LANGUAGE', 'ACTION_TYPE', 'UPDATEABLE', 'CAPTION', 'DISPLAY_FOLDER', 'ASSOCIATED_MEASURE_GROUP',
  'SCOPE_ISOLATION',
]);
const KNOWN = (/** @type {string} */ upper) => KEYWORDS.has(upper) || FUNCTIONS.has(upper) || FLAGS.has(upper);
const AXES = new Set(['COLUMNS', 'ROWS', 'PAGES', 'SECTIONS', 'CHAPTERS']);
// A set, tuple, or call longer than this is split one item per line.
const WIDTH = 60;

const WORD = /[\p{L}_$][\p{L}\p{N}_$]*/uy;
const NUMBER = /(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/y;

/* Tokens */

/**
 * Splits MDX into tokens, leaving out spaces, and notes what's left open.
 * @param {string} text
 * @returns {{ tokens: Token[], problems: Problem[] }}
 */
export function tokenize(text) {
  /** @type {Token[]} */
  const tokens = [];
  /** @type {Problem[]} */
  const problems = [];
  /** @type {{ char: string, start: number }[]} */
  const open = [];
  const n = text.length;
  let i = 0;
  const push = (/** @type {Token['type']} */ type, /** @type {number} */ start) => tokens.push({ type, text: text.slice(start, i), start });
  const operand = () => {
    const last = tokens.at(-1);
    return last && (last.type === 'word' || last.type === 'name' || last.type === 'number' || last.type === 'string'
      || (last.type === 'punct' && (last.text === ')' || last.text === '}')));
  };
  while (i < n) {
    const start = i;
    const c = text[i];
    if (/\s/.test(c)) { i++; continue; }
    if (text.startsWith('--', i) || text.startsWith('//', i)) {
      const end = text.indexOf('\n', i);
      i = end === -1 ? n : end;
      push('line-comment', start);
      continue;
    }
    if (text.startsWith('/*', i)) {
      const end = text.indexOf('*/', i + 2);
      if (end === -1) problems.push(problemAt(text, start, 'This comment never ends. It needs a closing */.'));
      i = end === -1 ? n : end + 2;
      push('block-comment', start);
      continue;
    }
    // [Names] escape a ] by doubling it, and strings their quote: [odd]]name], "say ""hi""".
    if (c === '[' || c === '"' || c === "'") {
      const close = c === '[' ? ']' : c;
      i++;
      let closed = false;
      while (i < n) {
        if (text[i] === close) {
          if (text[i + 1] === close) { i += 2; continue; }
          i++;
          closed = true;
          break;
        }
        i++;
      }
      if (!closed) {
        problems.push(problemAt(text, start, c === '['
          ? 'This bracketed name never ends. It needs a closing ].'
          : `This string never ends. It needs a closing ${c}.`));
      } else if (c === '[') {
        // A name missing its ] runs on to the next name's ]. A [ or a line break inside one gives that away.
        const inside = text.slice(start + 1, i - 1);
        const stray = inside.search(/[[\n]/);
        if (stray !== -1) {
          const { line, column } = problemAt(text, start + 1 + stray, '');
          problems.push(problemAt(text, start, inside[stray] === '['
            ? `This name runs on past the [ at line ${line}, column ${column}. Is a ] missing before it?`
            : `This name runs on to the next line. Is a ] missing at the end of line ${line}?`));
        }
      }
      push(c === '[' ? 'name' : 'string', start);
      continue;
    }
    WORD.lastIndex = i;
    const word = WORD.exec(text);
    if (word) {
      i += word[0].length;
      push('word', start);
      continue;
    }
    NUMBER.lastIndex = i;
    const number = c === '.' && operand() ? null : NUMBER.exec(text);
    if (number) {
      i += number[0].length;
      push('number', start);
      continue;
    }
    if (['<>', '<=', '>='].includes(text.slice(i, i + 2))) {
      i += 2;
      push('op', start);
      continue;
    }
    if ('+-*/^<>='.includes(c)) {
      i++;
      push('op', start);
      continue;
    }
    if ('{}(),.;:&'.includes(c)) {
      if (c === '(' || c === '{') open.push({ char: c, start });
      else if (c === ')' || c === '}') {
        const top = open.at(-1);
        const match = c === ')' ? '(' : '{';
        if (!top) {
          problems.push(problemAt(text, start, c === ')' ? 'This closing parenthesis has no opening one.' : 'This closing brace has no opening one.'));
        } else {
          open.pop();
          if (top.char !== match) {
            const { line, column } = problemAt(text, top.start, '');
            problems.push(problemAt(text, start, c === ')'
              ? `This parenthesis closes the set opened with { at line ${line}, column ${column}. A set closes with }.`
              : `This brace closes the parenthesis opened at line ${line}, column ${column}. It closes with ).`));
          }
        }
      }
      i++;
      push('punct', start);
      continue;
    }
    if (c === ']') problems.push(problemAt(text, start, 'This closing bracket has no opening one.'));
    i++;
    push('other', start);
  }
  for (const { char, start } of open) {
    problems.push(problemAt(text, start, char === '(' ? 'This parenthesis is never closed.' : 'This brace is never closed.'));
  }
  problems.sort((a, b) => a.offset - b.offset);
  return { tokens, problems };
}

/**
 * Nests the tokens inside each ( ) and { } pair. Only called once the pairs match.
 * @param {Token[]} tokens
 * @returns {Item[]}
 */
function nest(tokens) {
  /** @type {Item[]} */
  const root = [];
  /** @type {{ items: Item[], group: Group | null }[]} */
  const stack = [{ items: root, group: null }];
  for (const t of tokens) {
    if (t.type === 'punct' && (t.text === '(' || t.text === '{')) {
      /** @type {Group} */
      const group = { type: 'group', open: t, close: t, items: [] };
      stack.at(-1)?.items.push(group);
      stack.push({ items: group.items, group });
    } else if (t.type === 'punct' && (t.text === ')' || t.text === '}')) {
      const top = stack.pop();
      if (top?.group) top.group.close = t;
    } else {
      stack.at(-1)?.items.push(t);
    }
  }
  return root;
}

const isComment = (/** @type {Item} */ t) => t.type === 'line-comment' || t.type === 'block-comment';
const isPunct = (/** @type {Item | undefined} */ t, /** @type {string} */ text) => t?.type === 'punct' && t.text === text;
const afterDot = (/** @type {Item[]} */ items, /** @type {number} */ i) => isPunct(items[i - 1], '.');
/** A keyword at items[i], not part of a member path such as [Date].Members. */
const isKeyword = (/** @type {Item[]} */ items, /** @type {number} */ i, /** @type {string} */ word) =>
  items[i]?.type === 'word' && /** @type {Token} */ (items[i]).text.toUpperCase() === word && !afterDot(items, i);
const hasKeyword = (/** @type {Item[]} */ items, /** @type {string} */ word) => items.some((_, i) => isKeyword(items, i, word));
const isCall = (/** @type {Item[]} */ items, /** @type {number} */ i) => {
  const next = items[i + 1];
  return next?.type === 'group' && next.open.text === '(';
};

/* Checks */

/**
 * Checks one query's shape, and the subselects inside it.
 * @param {Item[]} items
 * @param {string} text
 * @param {Problem[]} problems
 */
function checkQuery(items, text, problems) {
  const sig = items.filter((t) => !isComment(t));
  for (const t of sig) if (t.type === 'group' && t.open.text === '(' && hasKeyword(t.items, 'SELECT')) checkQuery(t.items, text, problems);
  const find = (/** @type {string} */ word, from = 0) => sig.findIndex((_, i) => i >= from && isKeyword(sig, i, word));
  const startOf = (/** @type {Item} */ t) => (t.type === 'group' ? t.open.start : t.start);
  const endOf = (/** @type {Item} */ t) => (t.type === 'group' ? t.close.start + 1 : t.start + t.text.length);
  const select = find('SELECT');
  if (select === -1) return;

  const withAt = find('WITH');
  if (withAt !== -1 && withAt < select) {
    const formulas = [];
    for (let i = withAt + 1; i < select; i++) {
      if (isKeyword(sig, i, 'MEMBER') || isKeyword(sig, i, 'SET') || (isKeyword(sig, i, 'CELL') && isKeyword(sig, i + 1, 'CALCULATION'))) formulas.push(i);
    }
    if (!formulas.length) problems.push(problemAt(text, startOf(sig[withAt]), 'Expected MEMBER or SET after WITH.'));
    formulas.forEach((start, k) => {
      const end = formulas[k + 1] ?? select;
      const kind = /** @type {Token} */ (sig[start]).text.toUpperCase();
      const as = sig.findIndex((_, i) => i > start && i < end && isKeyword(sig, i, 'AS'));
      if (as === -1) problems.push(problemAt(text, startOf(sig[start]), `Expected AS after this ${kind === 'SET' ? 'set' : 'member'}’s name, then its formula.`));
      else if (as === start + 1 && kind !== 'CELL') problems.push(problemAt(text, startOf(sig[as]), `Expected a name between ${kind} and AS.`));
      else if (as === end - 1) problems.push(problemAt(text, startOf(sig[as]), 'Expected a formula after AS.'));
    });
  }

  const from = find('FROM', select + 1);
  if (from === -1) {
    problems.push(problemAt(text, startOf(sig[select]), 'This SELECT has no FROM. A query needs FROM and a cube, such as FROM [Sales].'));
  } else {
    const cube = sig[from + 1];
    if (!cube || isKeyword(sig, from + 1, 'WHERE') || isPunct(cube, ';')) {
      problems.push(problemAt(text, endOf(sig[from]), 'Expected a cube after FROM, such as [Sales].'));
    }
    const where = find('WHERE', from + 1);
    if (where !== -1 && (where === sig.length - 1 || isPunct(sig[where + 1], ';'))) {
      problems.push(problemAt(text, endOf(sig[where]), 'Expected a slicer after WHERE, such as ([Date].[Calendar Year].&[2024]).'));
    }
  }

  // The axes: sets separated by commas, each ending ON an axis. SELECT FROM [Cube], with no axes, is allowed.
  const axes = sig.slice(select + 1, from === -1 ? sig.length : from);
  if (!axes.length) return;
  /** @type {{ items: Item[], comma: Item | null }[]} */
  const parts = [{ items: [], comma: null }];
  for (const t of axes) {
    if (isPunct(t, ',')) parts.push({ items: [], comma: t });
    else parts.at(-1)?.items.push(t);
  }
  for (const { items: part, comma } of parts) {
    if (!part.length) {
      if (comma) problems.push(problemAt(text, startOf(comma), 'Nothing comes after this comma. Remove it, or add an axis.'));
      continue;
    }
    const on = part.findIndex((_, i) => isKeyword(part, i, 'ON'));
    if (on === -1) {
      problems.push(problemAt(text, endOf(/** @type {Item} */ (part.at(-1))), 'Expected ON and an axis after this set, such as ON COLUMNS or ON 0.'));
    } else if (on === 0) {
      problems.push(problemAt(text, startOf(part[0]), 'Expected a set before ON.'));
    } else if (on === part.length - 1) {
      problems.push(problemAt(text, endOf(part[on]), 'Expected an axis after ON, such as COLUMNS, ROWS, or 0.'));
    } else {
      const axis = part[on + 1];
      const named = axis.type === 'word' && AXES.has(axis.text.toUpperCase());
      const numbered = axis.type === 'number' || (isKeyword(part, on + 1, 'AXIS') && isCall(part, on + 1));
      if (!named && !numbered) {
        problems.push(problemAt(text, startOf(axis), 'This isn’t an axis. Use COLUMNS, ROWS, PAGES, SECTIONS, CHAPTERS, AXIS(n), or a number from 0.'));
      }
    }
  }
}

/** Splits items into statements at semicolons. */
function statements(/** @type {Item[]} */ items) {
  /** @type {Item[][]} */
  const out = [[]];
  for (const t of items) {
    if (isPunct(t, ';')) out.push([]);
    else out.at(-1)?.push(t);
  }
  return out;
}

/**
 * @param {string} text
 * @returns {{ problems: Problem[], more: number, note?: string }}
 */
export function check(text) {
  const { tokens, problems } = tokenize(text);
  if (problems.length) return { problems, more: 0 };
  /** @type {Problem[]} */
  const shape = [];
  /** @type {Token[]} */
  const scopes = [];
  for (const statement of statements(nest(tokens))) {
    // In a script, each SCOPE needs an END SCOPE, and they nest.
    const sig = statement.filter((t) => !isComment(t));
    if (isKeyword(sig, 0, 'SCOPE')) scopes.push(/** @type {Token} */ (sig[0]));
    else if (isKeyword(sig, 0, 'END') && isKeyword(sig, 1, 'SCOPE') && !scopes.pop()) {
      shape.push(problemAt(text, /** @type {Token} */ (sig[0]).start, 'This END SCOPE has no SCOPE to close.'));
    }
    checkQuery(statement, text, shape);
  }
  for (const scope of scopes) shape.push(problemAt(text, scope.start, 'This SCOPE has no END SCOPE.'));
  shape.sort((a, b) => a.offset - b.offset);
  return shape.length ? { problems: shape, more: 0 } : { problems: [], more: 0, note: NOTE };
}

/* Formatting */

/** Whether a space goes between two tokens on a line. */
function space(/** @type {Token | null} */ prev, /** @type {Token} */ next) {
  if (!prev) return false;
  if (next.type === 'line-comment' || next.type === 'block-comment') return true;
  if (prev.unary) return false;
  if (prev.type === 'punct' && ['(', '{', '.', '&', ':'].includes(prev.text)) return false;
  if (next.type === 'punct' && [')', '}', ',', '.', ';', ':'].includes(next.text)) return false;
  if (next.type === 'punct' && next.text === '(' && prev.fn) return false;
  return true;
}

/** + and - are signs, not sums, at the start or after an operator, an opening, a comma, or a keyword. */
function unaryAfter(/** @type {Token | null} */ prev) {
  if (!prev) return true;
  if (prev.type === 'op') return true;
  if (prev.type === 'punct') return ['(', '{', ',', ':'].includes(prev.text);
  return prev.type === 'word' && !prev.fn && KEYWORDS.has(prev.text.toUpperCase());
}

class Writer {
  /**
   * @param {string} unit One level of indent.
   * @param {'preserve' | 'upper' | 'lower'} keywords
   * @param {string} source The text being formatted, for where its line comments sat.
   * @param {boolean} [flat] Everything on one line, to measure a group.
   */
  constructor(unit, keywords, source, flat = false) {
    this.unit = unit;
    this.keywords = keywords;
    this.source = source;
    this.flat = flat;
    /** @type {{ level: number, text: string }[]} */
    this.lines = [];
    this.level = 0;
    this.text = '';
    /** @type {Token | null} */
    this.prev = null;
  }

  /** Starts a new line at a level. A line with nothing on it yet just moves. */
  nl(/** @type {number} */ level) {
    if (this.flat) return;
    if (this.text) this.lines.push({ level: this.level, text: this.text.trimEnd() });
    this.text = '';
    this.level = level;
    this.prev = null;
  }

  blank() {
    if (this.flat) return;
    this.nl(this.level);
    if (this.lines.length && this.lines.at(-1)?.text !== '') this.lines.push({ level: 0, text: '' });
  }

  /** @param {string} str @param {Token} first @param {Token} last */
  write(str, first, last) {
    if (this.text && space(this.prev, first)) this.text += ' ';
    this.text += str;
    this.prev = last;
  }

  /** A token, in the case asked for if it's a keyword or a function, and with its sign spacing. */
  token(/** @type {Item[]} */ items, /** @type {number} */ i) {
    let t = /** @type {Token} */ (items[i]);
    if (t.type === 'word') {
      const call = isCall(items, i);
      const dotted = afterDot(items, i);
      const upper = t.text.toUpperCase();
      const keyword = KEYWORDS.has(upper);
      let shown = t.text;
      if (this.keywords !== 'preserve' && (KNOWN(upper) || (call && !dotted))) shown = this.keywords === 'upper' ? upper : t.text.toLowerCase();
      t = { ...t, fn: call && (dotted || !keyword || ['AXIS', 'SCOPE', 'FREEZE'].includes(upper)) };
      this.write(shown, t, t);
      return;
    }
    if (t.type === 'op' && (t.text === '-' || t.text === '+') && unaryAfter(this.prev)) t = { ...t, unary: true };
    this.write(t.text, t, t);
    // Nothing can follow a line comment on its line.
    if (t.type === 'line-comment' && !this.flat) this.nl(this.level);
  }

  item(/** @type {Item[]} */ items, /** @type {number} */ i) {
    const t = items[i];
    if (t.type === 'group') this.group(t);
    else this.token(items, i);
  }

  /** A set, tuple, or call: on one line if it fits, or else one item per line. A subselect always gets lines. */
  group(/** @type {Group} */ g) {
    const subselect = g.open.text === '(' && hasKeyword(g.items, 'SELECT');
    if (this.flat) {
      this.write(g.open.text, g.open, g.open);
      g.items.forEach((_, i) => this.item(g.items, i));
      this.write(g.close.text, g.close, g.close);
      return;
    }
    const flat = new Writer(this.unit, this.keywords, this.source, true);
    flat.group(g);
    const comments = JSON.stringify(g).includes('"line-comment"');
    if (!subselect && !comments && flat.text.length <= WIDTH) {
      this.write(flat.text, g.open, g.close);
      return;
    }
    const base = this.level;
    this.write(g.open.text, g.open, g.open);
    // A line comment just after the opening stays beside it.
    const items = [g.open, ...g.items];
    let i = this.trailing(items, 0) + 1;
    this.nl(base + 1);
    if (subselect) {
      this.statement(items.slice(i), base + 1);
    } else {
      for (; i < items.length; i++) {
        const t = items[i];
        if (isPunct(t, ',')) {
          this.write(',', /** @type {Token} */ (t), /** @type {Token} */ (t));
          i += this.trailing(items, i);
          this.nl(base + 1);
        } else this.item(items, i);
      }
    }
    this.nl(base);
    this.write(g.close.text, g.close, g.close);
  }

  /**
   * A line comment that sat on the same line as items[i] stays on that line, before the break that follows.
   * Returns how many items it took: 0 or 1.
   */
  trailing(/** @type {Item[]} */ items, /** @type {number} */ i) {
    const t = items[i];
    const next = items[i + 1];
    if (this.flat || next?.type !== 'line-comment') return 0;
    const end = t.type === 'group' ? t.close.start + 1 : t.start + t.text.length;
    if (this.source.slice(end, next.start).includes('\n')) return 0;
    this.write(next.text, next, next);
    return 1;
  }

  /**
   * Queries and script statements. In a query, WITH, SELECT, FROM, and WHERE start lines, with their contents
   * indented. In a script, statements end with semicolons and get a line each, and the ones between SCOPE and
   * END SCOPE are indented a level. Statements outside any SCOPE have a blank line between them.
   */
  statement(/** @type {Item[]} */ items, /** @type {number} */ outer) {
    let clause = '';
    let depth = 0;
    let base = outer;
    let starting = true;
    let opens = false;
    for (let i = 0; i < items.length; i++) {
      const t = items[i];
      const next = items.slice(i + 1).find((x) => !isComment(x));
      const nextWord = next?.type === 'word' && !isPunct(items[i + 1], '.') ? next.text.toUpperCase() : '';
      if (starting && !isComment(t)) {
        starting = false;
        if (isKeyword(items, i, 'SCOPE')) opens = true;
        else if (isKeyword(items, i, 'END') && nextWord === 'SCOPE') depth = Math.max(0, depth - 1);
        base = outer + depth;
        this.nl(base);
      }
      if (t.type === 'word' && !afterDot(items, i)) {
        const word = t.text.toUpperCase();
        if (['WITH', 'SELECT', 'FROM', 'WHERE'].includes(word)) {
          this.nl(base);
          this.token(items, i);
          i += this.trailing(items, i);
          this.nl(base + 1);
          clause = word;
          continue;
        }
        if (word === 'CELL' && nextWord === 'PROPERTIES') {
          this.nl(base);
          this.token(items, i);
          clause = 'CELL';
          continue;
        }
        if (clause === 'WITH' && (word === 'MEMBER' || word === 'SET' || (word === 'CELL' && nextWord === 'CALCULATION'))) {
          this.nl(base + 1);
          this.token(items, i);
          continue;
        }
      }
      if (isPunct(t, ',') && (clause === 'SELECT' || clause === 'WITH')) {
        this.write(',', /** @type {Token} */ (t), /** @type {Token} */ (t));
        i += this.trailing(items, i);
        // Another axis, or another property of a calculated member, such as FORMAT_STRING.
        this.nl(clause === 'SELECT' ? base + 1 : base + 2);
        continue;
      }
      if (isPunct(t, ';')) {
        this.write(';', /** @type {Token} */ (t), /** @type {Token} */ (t));
        i += this.trailing(items, i);
        if (opens) depth++;
        if (depth === 0) this.blank();
        this.nl(outer + depth);
        clause = '';
        starting = true;
        opens = false;
        continue;
      }
      this.item(items, i);
    }
  }

  done() {
    this.nl(0);
    while (this.lines.at(-1)?.text === '') this.lines.pop();
    return this.lines.map((l) => (l.text ? this.unit.repeat(l.level) + l.text : '')).join('\n');
  }
}

/** Whether two texts have the same tokens. With `foldCase`, words may differ in case. Comments may differ in spacing. */
function sameTokens(/** @type {string} */ a, /** @type {string} */ b, /** @type {boolean} */ foldCase) {
  const x = tokenize(a).tokens;
  const y = tokenize(b).tokens;
  if (x.length !== y.length) return false;
  return x.every((t, k) => {
    const u = y[k];
    if (t.type !== u.type) return false;
    if (t.type === 'word' && foldCase) return t.text.toLowerCase() === u.text.toLowerCase();
    if (isComment(t)) return t.text.replace(/\s+/g, '') === u.text.replace(/\s+/g, '');
    return t.text === u.text;
  });
}

/**
 * @param {string} text
 * @param {{ indent?: 2 | 4 | 'tab', keywords?: 'preserve' | 'upper' | 'lower' }} [options]
 * @returns {{ problems: Problem[], more: number, text?: string, refused?: string, note?: string }}
 */
export function format(text, { indent = 2, keywords = 'preserve' } = {}) {
  const checked = check(text);
  if (checked.problems.length) return checked;
  const writer = new Writer(indent === 'tab' ? '\t' : ' '.repeat(indent), keywords, text);
  writer.statement(nest(tokenize(text).tokens), 0);
  const formatted = writer.done();
  if (!sameTokens(text, formatted, keywords !== 'preserve')) return { problems: [], more: 0, refused: REFUSED };
  return { problems: [], more: 0, text: formatted, note: NOTE };
}
