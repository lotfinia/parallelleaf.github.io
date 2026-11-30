// Fair Copy's checking and formatting, run with the rest: node --test _tests/
// The language modules are the same files the site bundles, so these test what ships.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import * as json from '../site/src/fair-copy/json.js';
import * as mdx from '../site/src/fair-copy/mdx.js';
import * as sql from '../site/src/fair-copy/sql.js';
import { PACKAGES, licensesText } from '../site/src/fair-copy/licenses.js';

const site = join(dirname(fileURLToPath(import.meta.url)), '..', 'site');
/** "line:column message" for each problem, which reads well in a failure. */
const found = ({ problems }) => problems.map((p) => `${p.line}:${p.column} ${p.message}`);
const where = ({ problems }) => problems.map((p) => `${p.line}:${p.column}`);

/* JSON */

test('JSON: valid JSON has no problems', () => {
  assert.deepEqual(found(json.check('{"a": [1, 2.5e3, -0, true, null], "b": {"c": "\\u00e9\\n"}}')), []);
  assert.deepEqual(found(json.check('"just a string"')), []);
});

test('JSON: a trailing comma is pointed out at the comma', () => {
  assert.deepEqual(found(json.check('{"a": 1,}')), ['1:8 JSON doesn’t allow a comma after the last item.']);
  assert.deepEqual(where(json.check('[1, 2,\n]')), ['1:6']);
});

test('JSON: what strict JSON forbids is a problem', () => {
  const first = (text) => found(json.check(text))[0];
  assert.match(first("{'a': 1}"), /^1:2 JSON doesn’t allow this/);
  assert.match(first('{"a": NaN}'), /^1:7 JSON doesn’t allow this/);
  assert.equal(first('// note\n{}'), '1:1 JSON doesn’t allow comments.');
  assert.equal(first('{"a": 01}'), '1:7 JSON doesn’t allow a number to start with 0, unless it’s 0 or a decimal like 0.5.');
  assert.match(first('{"a": "tab\there"}'), /^1:7 A string can’t contain a tab/);
  assert.equal(first('{"a": "\\x"}'), '1:7 JSON doesn’t allow this backslash escape.');
  assert.match(first('{} {}'), /^1:4 Expected the end/);
  assert.equal(first('{"a" 1}'), '1:6 Expected a colon after the property name.');
  assert.equal(first('[1 2]'), '1:4 Expected a comma.');
  assert.equal(first('{"a": 1'), '1:8 Expected a closing brace: }.');
});

test('JSON: one problem per line, since the rest of a line is usually knock-on effects', () => {
  assert.equal(json.check("{'a': 1}").problems.length, 1);
  assert.deepEqual(where(json.check('{\n  "a": 1,\n  "b": 2,\n}')), ['3:9']);
  assert.deepEqual(where(json.check('{\n  "count": 01\n}')), ['2:12']);
  assert.deepEqual(found(json.check('{"a": }')), ['1:7 Expected a value.']);
});

test('JSON: formatting indents as chosen and changes nothing else', () => {
  const text = '{"big": 12345678901234567890123, "a": [1,2,{"b":null}], "a": 2}';
  assert.equal(json.format(text, { indent: 2 }).text,
    '{\n  "big": 12345678901234567890123,\n  "a": [\n    1,\n    2,\n    {\n      "b": null\n    }\n  ],\n  "a": 2\n}');
  assert.equal(json.format('[1]', { indent: 4 }).text, '[\n    1\n]');
  assert.equal(json.format('  [1,2]  ', { indent: 'tab' }).text, '[\n\t1,\n\t2\n]');
});

test('JSON: invalid JSON isn’t formatted', () => {
  const result = json.format('{"a": 1,}', { indent: 2 });
  assert.equal(result.text, undefined);
  assert.equal(result.problems.length, 1);
});

/* MDX */

const DOC = `---
title: Hello
---

import { Chart } from '../components/Chart.jsx'
export const meta = { draft: true }

# Hello {meta.draft ? 'draft' : 'live'}

Some __strong__ text, ~~gone~~, and a bare link https://example.com/docs.

* one
* two

- [x] done

| a | b |
|---|---|
| 1 | 2 |

<Chart data={[1, 2, 3]} title="Sales">
  Some **children**
</Chart>
`;

test('MDX: a document with front matter, imports, JSX, expressions, and GFM has no problems', () => {
  assert.deepEqual(found(mdx.check(DOC)), []);
});

test('MDX: parse errors come with the line and column', () => {
  assert.deepEqual(found(mdx.check('Hello {unclosed')),
    ['1:16 Unexpected end of file in expression, expected a corresponding closing brace for `{`.']);
  assert.match(found(mdx.check('<!-- an HTML comment -->'))[0], /^1:2 .*to create a comment in MDX, use `\{\/\* text \*\/\}`/);
  assert.deepEqual(found(mdx.check('import x from')), ['1:14 This import or export doesn’t parse: unexpected token.']);
  assert.deepEqual(found(mdx.check('{1 +}')), ['1:5 This JavaScript expression doesn’t parse: unexpected token.']);
  assert.match(found(mdx.check('a\n\n<div>\n\n*x*\n\n</span>'))[0], /^7:1 Unexpected closing tag `<\/span>`/);
});

test('MDX: formatting writes one style, and keeps front matter, JSX, and bare links', () => {
  const { text, problems } = mdx.format(DOC);
  assert.deepEqual(problems, []);
  assert.match(text, /^---\ntitle: Hello\n---\n/);
  assert.match(text, /^- one\n- two$/m);
  assert.match(text, /Some \*\*strong\*\* text/);
  assert.match(text, /a bare link https:\/\/example\.com\/docs\./);
  assert.match(text, /^<Chart data=\{\[1, 2, 3\]\} title="Sales">$/m);
  assert.match(text, /^\| a \| b \|$/m);
});

test('MDX: formatting twice changes nothing more', () => {
  const once = mdx.format(DOC).text;
  assert.equal(mdx.format(/** @type {string} */ (once)).text, once);
});

test('MDX: invalid MDX isn’t formatted', () => {
  const result = mdx.format('Hello {unclosed');
  assert.equal(result.text, undefined);
  assert.equal(result.problems.length, 1);
});

/* SQL */

const tsql = (text) => found(sql.check(text, { lang: 'tsql' }));
const bq = (text) => found(sql.check(text, { lang: 'bigquery' }));

test('SQL: valid T-SQL and BigQuery have no problems, with a note on what was checked', () => {
  const result = sql.check("SELECT TOP (10) [o].[Id], N'it''s' AS s FROM dbo.Orders o JOIN #tmp t ON t.Id = o.Id WHERE o.Total > @n", { lang: 'tsql' });
  assert.deepEqual(found(result), []);
  assert.equal(result.note, sql.NOTE);
  assert.deepEqual(bq("SELECT a, ARRAY_AGG(STRUCT(b, c)) AS s, [1, 2] AS arr FROM `proj.ds.tbl`, UNNEST(items) WHERE x = 'it\\'s' # comment\nQUALIFY ROW_NUMBER() OVER (PARTITION BY a ORDER BY ts DESC) = 1"), []);
});

test('SQL: unclosed and unmatched parentheses', () => {
  assert.deepEqual(tsql('SELECT (a, b FROM t'), ['1:8 This parenthesis is never closed.']);
  assert.deepEqual(tsql('SELECT a FROM t WHERE (x = 1))'), ['1:30 This closing parenthesis has no opening one.']);
  assert.deepEqual(tsql("SELECT a FROM t WHERE b = ')' AND c = '('"), []);
  assert.deepEqual(bq('SELECT [1, 2 FROM t'), ['1:8 This bracket is never closed.']);
});

test('SQL: unclosed strings, quoted names, and comments', () => {
  assert.deepEqual(tsql("SELECT 'unclosed FROM t"), ["1:8 This string never ends. It needs a closing '."]);
  assert.deepEqual(tsql('SELECT [a FROM t'), ['1:8 This bracketed name never ends. It needs a closing ].']);
  assert.deepEqual(tsql('SELECT a /* open comment FROM t'), ['1:10 This comment never ends. It needs a closing */.']);
  assert.deepEqual(tsql('SELECT a /* x /* nested */ still a comment */ FROM t'), []);
  assert.deepEqual(bq('SELECT a /* x /* not nested */ FROM t'), []);
  assert.deepEqual(bq('SELECT `a FROM t'), ['1:8 This quoted name never ends. It needs a closing `.']);
  assert.deepEqual(bq("SELECT '''two\nlines''' AS s"), []);
});

test('SQL: # is a temp table in T-SQL and a comment in BigQuery', () => {
  assert.deepEqual(tsql('SELECT * FROM #tmp WHERE (a = 1'), ['1:26 This parenthesis is never closed.']);
  assert.deepEqual(bq('SELECT a # (\nFROM t'), []);
});

test('SQL: what SQL Formatter can’t follow is reported where it stopped', () => {
  assert.deepEqual(tsql('SELECT CASE WHEN a = 1 THEN 1 FROM t'),
    ['1:31 Fair Copy can’t follow the SQL from “FROM” on. Something just before it is probably missing or unfinished.']);
});

test('SQL: formatting puts clauses on their own lines, with the indent and keyword case chosen', () => {
  const result = sql.format('select a,b -- note\nfrom t where c in (1,2) /* end */', { lang: 'tsql', indent: 4, keywords: 'upper' });
  assert.equal(result.text, 'SELECT\n    a,\n    b -- note\nFROM\n    t\nWHERE\n    c IN (1, 2) /* end */');
  assert.equal(sql.format('SELECT a FROM t', { lang: 'bigquery', indent: 'tab' }).text, 'SELECT\n\ta\nFROM\n\tt');
  assert.equal(sql.format('select A from T', { lang: 'bigquery', keywords: 'preserve' }).text, 'select\n  A\nfrom\n  T');
});

test('SQL: T-SQL table hints and BigQuery’s WITH OFFSET stay beside what they belong to', () => {
  const format = (text, lang) => sql.format(text, { lang }).text;
  assert.equal(format('select a from dbo.t o with (nolock) join l with (nolock, index(ix)) on l.id = o.id', 'tsql'),
    'select\n  a\nfrom\n  dbo.t o with (nolock)\n  join l with (nolock, index (ix)) on l.id = o.id');
  assert.equal(format('update t with (rowlock) set a = 1', 'tsql'), 'update t with (rowlock)\nset\n  a = 1');
  assert.equal(format('with cte as (select 1 as a) select a from cte', 'tsql'),
    'with\n  cte as (\n    select\n      1 as a\n  )\nselect\n  a\nfrom\n  cte');
  assert.equal(format('select x, off from unnest([1, 2]) as x with offset as off', 'bigquery'),
    'select\n  x,\n  off\nfrom\n  unnest ([1, 2]) as x with offset as off');
});

test('SQL: SQL with a problem isn’t formatted', () => {
  const result = sql.format('SELECT (a FROM t', { lang: 'tsql' });
  assert.equal(result.text, undefined);
  assert.equal(result.problems.length, 1);
});

/* Licenses */

test('licenses: every package Fair Copy imports is credited', () => {
  const dir = join(site, 'src', 'fair-copy');
  const imported = new Set();
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.js') && f !== 'licenses.js')) {
    for (const m of readFileSync(join(dir, file), 'utf8').matchAll(/^import .* from '([^'.][^']*)';$/gm)) imported.add(m[1]);
  }
  assert.ok(imported.size > 0);
  for (const name of imported) assert.ok(PACKAGES.includes(name), `${name} is imported but missing from PACKAGES in licenses.js`);
});

test('licenses: each package’s license is included', () => {
  const text = licensesText(site);
  for (const name of PACKAGES) assert.match(text, new RegExp(`^${name} \\d`, 'm'));
  assert.doesNotMatch(text, /has no license file/);
});
