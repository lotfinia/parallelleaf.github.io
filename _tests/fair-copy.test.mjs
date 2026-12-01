// Fair Copy's checking and formatting, run with the rest: node --test _tests/
// The language modules are the same files the site bundles, so these test what ships.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import * as json from '../site/src/fair-copy/json.js';
import * as mdx from '../site/src/fair-copy/mdx.js';
import * as m from '../site/src/fair-copy/m.js';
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

test('JSON: deep nesting formats at any indent, and too deep to read is a problem, not a crash', () => {
  // jsonc-parser's own formatter wrote "undefined" into lines indented exactly 200 characters.
  const deep = '['.repeat(60) + '1' + ']'.repeat(60);
  const text = /** @type {string} */ (json.format(deep, { indent: 4 }).text);
  assert.ok(!text.includes('undefined'));
  assert.equal(JSON.stringify(JSON.parse(text)), JSON.stringify(JSON.parse(deep)));
  assert.match(found(json.check('['.repeat(100000)))[0], /^1:1 This is nested too deeply/);
});

test('JSON: invalid JSON isn’t formatted', () => {
  const result = json.format('{"a": 1,}', { indent: 2 });
  assert.equal(result.text, undefined);
  assert.equal(result.problems.length, 1);
});

/* MDX: Multidimensional Expressions, for Analysis Services cubes */

const mdxFound = (text) => found(mdx.check(text));
const mdxFormat = (text, options) => mdx.format(text, options).text;

test('MDX: valid queries have no problems, with a note on what was checked', () => {
  const result = mdx.check('SELECT {[Measures].[Sales Amount]} ON COLUMNS, NON EMPTY [Date].[Calendar Year].MEMBERS ON ROWS FROM [Adventure Works] WHERE ([Geography].[Country].&[United States])');
  assert.deepEqual(found(result), []);
  assert.equal(result.note, mdx.NOTE);
  assert.deepEqual(mdxFound('select [measures].[sls] on 0 from [SD]'), []);
  assert.deepEqual(mdxFound('SELECT FROM [Sales]'), []);
  assert.deepEqual(mdxFound('SELECT [a] ON AXIS(0) FROM [c]'), []);
  assert.deepEqual(mdxFound('WITH MEMBER [Measures].[M] AS [Measures].[A] + 1, FORMAT_STRING = "0.0" SET [S] AS {[x], [y]} SELECT [Measures].[M] ON 0, [S] ON 1 FROM [c]'), []);
  assert.deepEqual(mdxFound('SELECT [a] ON 0 FROM (SELECT {[Date].[Year].&[2024]} ON 0 FROM [Sales])'), []);
  assert.deepEqual(mdxFound("SELECT [odd]]name] ON 0 FROM [c] WHERE [x].&['it''s']"), []);
  assert.deepEqual(mdxFound('SCOPE([Measures].[R]); THIS = 1; END SCOPE;'), []);
});

test('MDX: unclosed and unmatched pieces are pointed out', () => {
  assert.deepEqual(mdxFound('select {[a], [b] on 0 from [c]'), ['1:8 This brace is never closed.']);
  assert.deepEqual(mdxFound('select ([a]} on 0 from [c]'), ['1:12 This brace closes the parenthesis opened at line 1, column 8. It closes with ).']);
  assert.deepEqual(mdxFound('select [a]) on 0 from [c]'), ['1:11 This closing parenthesis has no opening one.']);
  assert.deepEqual(mdxFound('select "open on 0 from [c]'), ['1:8 This string never ends. It needs a closing ".']);
  assert.deepEqual(mdxFound('select /* x on 0 from [c]'), ['1:8 This comment never ends. It needs a closing */.']);
  assert.deepEqual(mdxFound('select [a] on 0 from [c'), ['1:22 This bracketed name never ends. It needs a closing ].']);
});

test('MDX: a name missing its ] is caught where it starts', () => {
  assert.deepEqual(mdxFound('select [a on 0 from [c]'), ['1:8 This name runs on past the [ at line 1, column 21. Is a ] missing before it?']);
  assert.deepEqual(mdxFound('select [a on 0\nfrom [c]'), ['1:8 This name runs on to the next line. Is a ] missing at the end of line 1?']);
});

test('MDX: a query’s shape is checked', () => {
  assert.deepEqual(mdxFound('select [a] on 0'), ['1:1 This SELECT has no FROM. A query needs FROM and a cube, such as FROM [Sales].']);
  assert.deepEqual(mdxFound('select [a] on 0 from'), ['1:21 Expected a cube after FROM, such as [Sales].']);
  assert.deepEqual(mdxFound('select [a] on 0 from [c] where'), ['1:31 Expected a slicer after WHERE, such as ([Date].[Calendar Year].&[2024]).']);
  assert.deepEqual(mdxFound('select [a] from [c]'), ['1:11 Expected ON and an axis after this set, such as ON COLUMNS or ON 0.']);
  assert.deepEqual(mdxFound('select [a] on from [c]'), ['1:14 Expected an axis after ON, such as COLUMNS, ROWS, or 0.']);
  assert.match(mdxFound('select [a] on bananas from [c]')[0], /^1:15 This isn’t an axis/);
  assert.deepEqual(mdxFound('select [a] on 0, from [c]'), ['1:16 Nothing comes after this comma. Remove it, or add an axis.']);
  assert.deepEqual(mdxFound('with member [Measures].[x] [Measures].[a] + 1 select [Measures].[x] on 0 from [c]'), ['1:6 Expected AS after this member’s name, then its formula.']);
  assert.deepEqual(mdxFound('with select [a] on 0 from [c]'), ['1:1 Expected MEMBER or SET after WITH.']);
  assert.deepEqual(mdxFound('select [a] on 0 from (select [b] from [c])'), ['1:33 Expected ON and an axis after this set, such as ON COLUMNS or ON 0.']);
});

test('MDX: words in member paths, like .Members, are names, not keywords', () => {
  assert.deepEqual(mdxFound('select [Date].Members on 0, [x].[Set].On on 1 from [c]'), []);
});

test('MDX: formatting puts clauses, axes, and calculated members on their own lines', () => {
  assert.equal(mdxFormat('select [measures].[sls] on 0 from [SD]'), 'select\n  [measures].[sls] on 0\nfrom\n  [SD]');
  assert.equal(
    mdxFormat('with member [Measures].[Margin] as [Measures].[Sales] - [Measures].[Cost], format_string = "Percent" select {[Measures].[Sales], [Measures].[Margin]} on columns, non empty [Date].[Year].members on rows from [Adventure Works] where ([Geography].[Country].&[US])', { keywords: 'upper' }),
    [
      'WITH',
      '  MEMBER [Measures].[Margin] AS [Measures].[Sales] - [Measures].[Cost],',
      '    FORMAT_STRING = "Percent"',
      'SELECT',
      '  {[Measures].[Sales], [Measures].[Margin]} ON COLUMNS,',
      '  NON EMPTY [Date].[Year].MEMBERS ON ROWS',
      'FROM',
      '  [Adventure Works]',
      'WHERE',
      '  ([Geography].[Country].&[US])',
    ].join('\n'),
  );
});

test('MDX: long sets and calls split one item per line, and subselects are indented', () => {
  assert.equal(
    mdxFormat('select non empty crossjoin([Date].[Calendar Year].[Calendar Year].members, [Product].[Category].members) on 1 from (select {[Date].[Year].&[2023], [Date].[Year].&[2024]} on 0 from [Sales])', { indent: 4, keywords: 'upper' }),
    [
      'SELECT',
      '    NON EMPTY CROSSJOIN(',
      '        [Date].[Calendar Year].[Calendar Year].MEMBERS,',
      '        [Product].[Category].MEMBERS',
      '    ) ON 1',
      'FROM',
      '    (',
      '        SELECT',
      '            {[Date].[Year].&[2023], [Date].[Year].&[2024]} ON 0',
      '        FROM',
      '            [Sales]',
      '    )',
    ].join('\n'),
  );
});

test('MDX: comments stay where they were, and names and strings never change', () => {
  assert.equal(
    mdxFormat('-- top ten\nselect [Measures].[Sales] on 0, -- the measure\nhead([Customer].[Customer].members, 10) on 1 from [Sales]', { keywords: 'upper' }),
    '-- top ten\nSELECT\n  [Measures].[Sales] ON 0, -- the measure\n  HEAD([Customer].[Customer].MEMBERS, 10) ON 1\nFROM\n  [Sales]',
  );
  assert.equal(mdxFormat("select [select] on 0 from [c] where [x].&['from']", { keywords: 'lower' }), "select\n  [select] on 0\nfrom\n  [c]\nwhere\n  [x].&['from']");
});

test('MDX: signs, ranges, and keys are spaced as MDX is written', () => {
  assert.equal(mdxFormat('select {[Date].[2020] : [Date].[2023]} on 0 from [c] where [Measures].[x] * - 1'),
    'select\n  {[Date].[2020]:[Date].[2023]} on 0\nfrom\n  [c]\nwhere\n  [Measures].[x] * -1');
});

test('MDX: script statements get a line each, indented inside SCOPE … END SCOPE', () => {
  assert.equal(mdxFormat('scope([Measures].[R]); this = 1; end scope;', { keywords: 'upper' }), 'SCOPE([Measures].[R]);\n  THIS = 1;\nEND SCOPE;');
  assert.equal(
    mdxFormat('calculate; scope([Measures].[R]); scope([Date].[Year].&[2024]); this = 1; end scope; -- 2024\nthis = 2; end scope; freeze([Measures].[R]);', { keywords: 'upper' }),
    [
      'CALCULATE;',
      '',
      'SCOPE([Measures].[R]);',
      '  SCOPE([Date].[Year].&[2024]);',
      '    THIS = 1;',
      '  END SCOPE; -- 2024',
      '  THIS = 2;',
      'END SCOPE;',
      '',
      'FREEZE([Measures].[R]);',
    ].join('\n'),
  );
  assert.equal(mdxFormat('scope([a]); scope([b]); this = 1; end scope; end scope;', { indent: 'tab' }),
    'scope([a]);\n\tscope([b]);\n\t\tthis = 1;\n\tend scope;\nend scope;');
});

test('MDX: every SCOPE needs an END SCOPE', () => {
  assert.deepEqual(mdxFound('scope([a]); this = 1;'), ['1:1 This SCOPE has no END SCOPE.']);
  assert.deepEqual(mdxFound('this = 1; end scope;'), ['1:11 This END SCOPE has no SCOPE to close.']);
  assert.deepEqual(mdxFound('scope([a]); scope([b]); this = 1; end scope; end scope;'), []);
});

test('MDX: keywords, known functions, and flags take the case asked for, even after a dot', () => {
  const query = 'select order([Customer].[Customer].members, [Measures].[Sales], bdesc) dimension properties member_caption on 0 from [c] where [Date].[Year].currentmember.prevmember';
  assert.equal(mdxFormat(query, { keywords: 'upper' }),
    'SELECT\n  ORDER([Customer].[Customer].MEMBERS, [Measures].[Sales], BDESC) DIMENSION PROPERTIES MEMBER_CAPTION ON 0\nFROM\n  [c]\nWHERE\n  [Date].[Year].CURRENTMEMBER.PREVMEMBER');
  assert.equal(mdxFormat('SELECT TopCount([P].Members, 5) ON 0 FROM [c]', { keywords: 'lower' }), 'select\n  topcount([P].members, 5) on 0\nfrom\n  [c]');
  // A function of your own, after a dot, and an unknown word in a path, are left as written.
  assert.equal(mdxFormat('select MyLib.MyFunc([x]) on 0, [Date].Calendar on 1 from [c]', { keywords: 'upper' }),
    'SELECT\n  MyLib.MyFunc([x]) ON 0,\n  [Date].Calendar ON 1\nFROM\n  [c]');
});

test('MDX: formatting twice changes nothing more', () => {
  const once = mdxFormat('with set [S] as topcount([Product].[Product].members, 10, [Measures].[Sales]) select [S] on 0 from [c]');
  assert.equal(mdxFormat(/** @type {string} */ (once)), once);
});

test('MDX: a query with a problem isn’t formatted', () => {
  const result = mdx.format('select {[a] on 0 from [c]');
  assert.equal(result.text, undefined);
  assert.equal(result.problems.length, 1);
});

/* Power Query M */

const mFound = async (text) => found(await m.check(text));
const QUERY = 'let Source = Sql.Database("server", "database"), Sales = Source{[Schema="dbo",Item="Sales"]}[Data], #"Big Sales" = Table.SelectRows(Sales, each [Amount] > 100 and [Region] <> "West") in #"Big Sales"';

test('M: valid M has no problems', async () => {
  assert.deepEqual(await mFound(QUERY), []);
  assert.deepEqual(await mFound('[a = 1, b = {1, 2, 3}, c = (x) => x + 1]'), []);
  assert.deepEqual(await mFound('let x = try 1 / 0 otherwise null, y = if x = null then "none" else Text.From(x) in y'), []);
});

test('M: parse errors come at the token where the parser stopped', async () => {
  assert.deepEqual(await mFound('let x = 1\nx'), ['2:1 Expected either a comma or “in”.']);
  assert.deepEqual(await mFound('let x = (1 + 2 in x'), ['1:16 Expected a closing parenthesis, but “in” was found instead.']);
  assert.deepEqual(await mFound('let x = {1, 2 in x'), ['1:15 Expected either a comma or a closing brace.']);
  assert.deepEqual(await mFound('if a then b'), ['1:12 Expected “else”, but the query ends here.']);
  assert.deepEqual(await mFound('let x = "a" in'), ['1:15 Expected a value, but the query ends here.']);
  assert.deepEqual(await mFound('let x = 1 + in x'), ['1:13 Expected a value, but found “in”.']);
});

test('M: commas with nothing after them are pointed out at the comma', async () => {
  assert.deepEqual(await mFound('let x = 1, in x'), ['1:10 A comma can’t come right before “in”. Remove it, or add another step after it.']);
  assert.deepEqual(await mFound('[a = 1, ]'), ['1:7 Nothing comes after this comma. Remove it, or add another item after it.']);
});

test('M: unclosed strings, quoted names, and comments', async () => {
  assert.deepEqual(await mFound('let x = "unclosed in x'), ['1:9 This string never ends. It needs a closing ".']);
  assert.deepEqual(await mFound('let\n  x = #"unclosed\nin x'), ['2:7 This quoted name never ends. It needs a closing ".']);
  assert.deepEqual(await mFound('let x = /* open in x'), ['1:9 This comment never ends. It needs a closing */.']);
});

test('M: formatting puts each step on its own line, with the indent chosen', async () => {
  const expected = (unit) => [
    'let',
    `${unit}Source = Sql.Database("server", "database"),`,
    `${unit}Sales = Source{[Schema = "dbo", Item = "Sales"]}[Data],`,
    `${unit}#"Big Sales" = Table.SelectRows(Sales, each [Amount] > 100 and [Region] <> "West")`,
    'in',
    `${unit}#"Big Sales"`,
  ].join('\n');
  assert.equal((await m.format(QUERY, { indent: 2 })).text, expected('  '));
  assert.equal((await m.format(QUERY, { indent: 4 })).text, expected('    '));
  assert.equal((await m.format(QUERY, { indent: 'tab' })).text, expected('\t'));
});

test('M: formatting keeps comments and case', async () => {
  const { text } = await m.format('let /* first */ Source = #table({"A"}, {{1}}) // the table\nin Source', { indent: 2 });
  assert.match(/** @type {string} */ (text), /\/\* first \*\//);
  assert.match(/** @type {string} */ (text), /\/\/ the table/);
  assert.match(/** @type {string} */ (text), /#table\(\{"A"\}, \{\{1\}\}\)/);
});

test('M: formatting twice changes nothing more', async () => {
  const once = /** @type {string} */ ((await m.format(QUERY, { indent: 2 })).text);
  assert.equal((await m.format(once, { indent: 2 })).text, once);
});

test('M: text after a whole expression is pointed out where it starts', async () => {
  assert.deepEqual(await mFound('Replace with the M query'), ['1:9 Expected the end of the query, but found “with”. A query is one expression, such as a let … in.']);
});

test('M: invalid M isn’t formatted', async () => {
  const result = await m.format('let x = 1, in x', { indent: 2 });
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

test('SQL: a CASE with no END is reported at the CASE, where SQL Formatter stops', () => {
  assert.deepEqual(tsql('SELECT CASE WHEN a = 1 THEN 1 FROM t'), ['1:8 This CASE has no END.']);
  assert.deepEqual(tsql('SELECT a FROM t WHERE CASE'), ['1:23 This CASE has no END.']);
  assert.deepEqual(bq('SELECT CASE WHEN a THEN 1 END AS x,\n  CASE WHEN b THEN 2 FROM t'), ['2:3 This CASE has no END.']);
  // CASE in a string or a comment doesn't count.
  assert.deepEqual(tsql("SELECT 'case' AS a, /* case */ CASE WHEN b THEN 1 FROM t"), ['1:32 This CASE has no END.']);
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

test('SQL: T-SQL’s $ pseudo-columns, money, and sizes are read and kept as written', () => {
  assert.deepEqual(tsql('SELECT $identity, $rowguid FROM t WHERE CONTAINS(($identity), @a)'), []);
  assert.equal(sql.format('select cast($23.50 as money), $action from t', { lang: 'tsql' }).text,
    'select\n  cast($23.50 as money),\n  $action\nfrom\n  t');
  assert.equal(sql.format('create database d1 (maxsize=1gb, size = 5MB)', { lang: 'tsql' }).text, 'create database d1 (maxsize = 1gb, size = 5MB)');
});

test('SQL: joining table hints back up never changes strings or comments inside them', () => {
  const text = "CREATE EXTERNAL TABLE t (c int) WITH (LOCATION = 'a', TABLE_OPTIONS = N'{\"x\":\n[1]\n}')";
  const result = sql.format(text, { lang: 'tsql' });
  assert.equal(result.refused, undefined);
  assert.match(/** @type {string} */ (result.text), /N'\{"x":\n\[1\]\n\}'/);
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
