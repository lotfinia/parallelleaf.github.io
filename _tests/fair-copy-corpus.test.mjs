// Fair Copy against real code from open-source projects, in _tests/corpus/. SOURCES.md there says where each
// file comes from, at which commit, and under which license. Run with the rest: node --test _tests/
//
// Every file is known to be valid, except JSONTestSuite's n_ files, which must be rejected, and its i_ files,
// which may go either way. For each valid file:
// - checking must find no problems, since a false alarm on good code is the worst thing a checker can do;
// - formatting must succeed, and formatting the result again must change nothing.
// What Fair Copy can't handle yet is in corpus/known-gaps.json, each with the way it fails and why. The test
// fails if anything else fails, and also if a listed file starts passing, so the list stays true.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

import * as json from '../site/src/fair-copy/json.js';
import * as m from '../site/src/fair-copy/m.js';
import * as mdx from '../site/src/fair-copy/mdx.js';
import * as sql from '../site/src/fair-copy/sql.js';

const corpus = join(dirname(fileURLToPath(import.meta.url)), 'corpus');
const gaps = JSON.parse(readFileSync(join(corpus, 'known-gaps.json'), 'utf8'));

/** Every file under a folder with one of the extensions, as paths relative to the corpus. */
function files(folder, extensions) {
  const out = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (extensions.some((e) => entry.name.endsWith(e))) out.push(relative(corpus, path).split('\\').join('/'));
    }
  };
  walk(join(corpus, folder));
  return out.sort();
}

/** How Fair Copy does on one valid file: 'pass', or the way it fails. */
async function outcome(language, text, options) {
  let checked;
  try {
    checked = await language.check(text, options);
  } catch (error) {
    return `crash in check: ${error instanceof Error ? error.message : error}`;
  }
  if (checked.problems.length) {
    const first = checked.problems[0];
    return `check: ${first.line}:${first.column} ${first.message}`;
  }
  let once;
  try {
    once = await language.format(text, options);
  } catch (error) {
    return `crash in format: ${error instanceof Error ? error.message : error}`;
  }
  if (once.problems.length) return `format found a problem: ${once.problems[0].message}`;
  if (once.refused) return 'refused';
  const twice = await language.format(once.text, options);
  if (twice.text !== once.text) return 'unstable';
  return 'pass';
}

/** The way a listed failure is named in known-gaps.json: "check", "refused", "unstable", or "crash". */
const kind = (result) => result.split(/[: ]/)[0];

/**
 * Runs Fair Copy over one source's files and compares the failures with known-gaps.json.
 * @param {string} folder
 * @param {string[]} extensions
 * @param {any} language
 * @param {object} options
 */
async function source(folder, extensions, language, options) {
  const unexpected = [];
  const fixed = [];
  let passed = 0;
  for (const file of files(folder, extensions)) {
    const text = readFileSync(join(corpus, file), 'utf8');
    const result = await outcome(language, text, options);
    const gap = gaps[file];
    if (result === 'pass') {
      passed++;
      if (gap) fixed.push(`${file} now passes: remove it from known-gaps.json`);
    } else if (!gap) {
      unexpected.push(`${file}: ${result}`);
    } else if (gap.fails !== kind(result)) {
      unexpected.push(`${file}: listed as failing "${gap.fails}", but got: ${result}`);
    }
  }
  assert.deepEqual([...unexpected, ...fixed], [], `${folder}: ${passed} files pass`);
}

test('corpus: T-SQL, from SqlScriptDOM’s test scripts', { timeout: 600000 }, () => source('tsql/SqlScriptDOM', ['.sql'], sql, { lang: 'tsql' }));
test('corpus: T-SQL, from Ola Hallengren’s maintenance solution', { timeout: 300000 }, () => source('tsql/ola-hallengren', ['.sql'], sql, { lang: 'tsql' }));
test('corpus: T-SQL, from the First Responder Kit', { timeout: 300000 }, () => source('tsql/first-responder-kit', ['.sql'], sql, { lang: 'tsql' }));
test('corpus: BigQuery, from bigquery-utils', { timeout: 300000 }, () => source('bigquery/bigquery-utils', ['.sql'], sql, { lang: 'bigquery' }));
test('corpus: Power Query M, from DataConnectors', { timeout: 300000 }, () => source('m/DataConnectors', ['.pq'], m, { indent: 4 }));
test('corpus: MDX, from Microsoft’s MDX reference', () => source('mdx/sql-docs', ['.mdx'], mdx, { keywords: 'upper' }));
test('corpus: MDX, from the Wide World Importers cube', () => source('mdx/wide-world-importers', ['.mdx'], mdx, { keywords: 'upper' }));

test('corpus: JSON, from JSONTestSuite', async () => {
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const unexpected = [];
  const fixed = [];
  let notText = 0;
  for (const file of files('json/JSONTestSuite', ['.json'])) {
    const name = file.split('/').pop() ?? '';
    // Fair Copy checks text, as pasted into a page, not bytes. A file that isn't UTF-8 can't be pasted as itself.
    let text;
    try {
      text = decoder.decode(readFileSync(join(corpus, file)));
    } catch {
      notText++;
      continue;
    }
    let result;
    if (name.startsWith('y_')) {
      result = await outcome(json, text, { indent: 2 });
    } else {
      try {
        const { problems } = json.check(text);
        json.format(text, { indent: 2 });
        result = name.startsWith('n_') && !problems.length ? 'accepted' : 'pass';
      } catch (error) {
        result = `crash: ${error instanceof Error ? error.message : error}`;
      }
    }
    const gap = gaps[file];
    if (result === 'pass' && gap) fixed.push(`${file} now passes: remove it from known-gaps.json`);
    else if (result !== 'pass' && !gap) unexpected.push(`${file}: ${result}`);
    else if (result !== 'pass' && gap.fails !== kind(result)) unexpected.push(`${file}: listed as failing "${gap.fails}", but got: ${result}`);
  }
  assert.ok(notText < 30, `${notText} files aren't UTF-8 text`);
  assert.deepEqual([...unexpected, ...fixed], []);
});

test('corpus: every known gap names a file that exists, a way it fails, and why', () => {
  for (const [file, gap] of Object.entries(gaps)) {
    if (file.startsWith('//')) continue;
    assert.doesNotThrow(() => readFileSync(join(corpus, file)), `${file} is in known-gaps.json but not in the corpus`);
    assert.ok(['check', 'refused', 'unstable', 'crash', 'accepted', 'format'].includes(gap.fails), `${file}: unknown way to fail, ${gap.fails}`);
    assert.ok(typeof gap.why === 'string' && gap.why.length > 10, `${file}: say why it fails`);
  }
});
