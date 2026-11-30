// MDX for Fair Copy: MDX 3, with GitHub Flavored Markdown (tables, task lists, strikethrough, bare links) and YAML
// front matter, as most MDX sites use it. It's read by the parser MDX itself uses (micromark, with Acorn for the
// JavaScript), so what passes here parses in MDX 3. Nothing is compiled or run.
//
// Formatting writes the tree back out in one consistent style, then reads that back: the result replaces the text
// only if it means exactly the same thing.
import { fromMarkdown } from 'mdast-util-from-markdown';
import { frontmatterFromMarkdown, frontmatterToMarkdown } from 'mdast-util-frontmatter';
import { gfmFromMarkdown, gfmToMarkdown } from 'mdast-util-gfm';
import { mdxFromMarkdown, mdxToMarkdown } from 'mdast-util-mdx';
import { defaultHandlers, toMarkdown } from 'mdast-util-to-markdown';
import { frontmatter } from 'micromark-extension-frontmatter';
import { gfm } from 'micromark-extension-gfm';
import { mdxjs } from 'micromark-extension-mdxjs';
import { problemAt, problemAtLine } from './position.js';

/** @typedef {import('./position.js').Problem} Problem */
/** @typedef {import('mdast').Root} Root */
/** @typedef {import('mdast').Link} Link */

const REFUSED = 'Fair Copy couldn’t format this without changing what it says, so your text is as you left it.';

/** @param {string} text */
const parseTree = (text) => fromMarkdown(text, {
  extensions: [mdxjs(), gfm(), frontmatter(['yaml'])],
  mdastExtensions: [mdxFromMarkdown(), gfmFromMarkdown(), frontmatterFromMarkdown(['yaml'])],
});

/**
 * A parse error as a problem. micromark's errors carry a line and column, and some carry only a "place".
 * @param {string} text
 * @param {any} error
 * @returns {Problem}
 */
function toProblem(text, error) {
  const place = error?.place?.start ?? error?.place;
  const line = error?.line ?? place?.line;
  const column = error?.column ?? place?.column;
  let message = String(error?.reason ?? error?.message ?? error).trim();
  // Acorn reads the JavaScript. Its own words ("Unexpected token") say more than "Could not parse … with acorn".
  if (error?.ruleId === 'acorn' && error?.cause?.message) {
    const what = /esm/.test(error.source ?? '') ? 'This import or export' : 'This JavaScript expression';
    const cause = String(error.cause.message).replace(/\s*\(\d+:\d+\)$/, '');
    message = `${what} doesn’t parse: ${cause[0].toLowerCase()}${cause.slice(1)}`;
  }
  if (!/[.!?)]$/.test(message)) message += '.';
  message = message[0].toUpperCase() + message.slice(1);
  return typeof line === 'number' ? problemAtLine(text, line, column ?? 1, message) : problemAt(text, 0, message);
}

/**
 * @param {string} text
 * @returns {{ problems: Problem[], more: number }}
 */
export function check(text) {
  try {
    parseTree(text);
    return { problems: [], more: 0 };
  } catch (error) {
    return { problems: [toProblem(text, error)], more: 0 };
  }
}

/** A tree without positions or the parsed JavaScript (`data`), for comparing two parses. */
function strip(value) {
  if (Array.isArray(value)) return value.map(strip);
  if (value && typeof value === 'object') {
    const out = {};
    for (const key of Object.keys(value).sort()) if (key !== 'position' && key !== 'data') out[key] = strip(value[key]);
    return out;
  }
  return value;
}

/**
 * A link whose text is its own address, as GFM writes bare links: written back bare. MDX reads <https://…> as JSX,
 * so it can't be written that way, and the fallback is [https://…](https://…).
 * @param {Link} node
 */
function bareLink(node) {
  if (node.title || node.children.length !== 1 || node.children[0].type !== 'text') return null;
  const label = node.children[0].value;
  const bare = label === node.url || `http://${label}` === node.url || `mailto:${label}` === node.url;
  return bare && !/[\s<>()[\]{}*_`\\]/.test(label) ? label : null;
}

/**
 * @param {Root} tree
 * @param {boolean} bareLinks
 */
const write = (tree, bareLinks) => toMarkdown(tree, {
  extensions: [mdxToMarkdown(), gfmToMarkdown(), frontmatterToMarkdown(['yaml'])],
  bullet: '-',
  emphasis: '*',
  strong: '*',
  rule: '-',
  fence: '`',
  fences: true,
  listItemIndent: 'one',
  resourceLink: true,
  handlers: bareLinks ? {
    link(node, parent, state, info) {
      return bareLink(node) ?? defaultHandlers.link(node, parent, state, info);
    },
  } : {},
});

/**
 * @param {string} text
 * @returns {{ problems: Problem[], more: number, text?: string, refused?: string }}
 */
export function format(text) {
  let tree;
  try {
    tree = parseTree(text);
  } catch (error) {
    return { problems: [toProblem(text, error)], more: 0 };
  }
  const before = JSON.stringify(strip(tree));
  for (const bareLinks of [true, false]) {
    const formatted = write(tree, bareLinks).trimEnd();
    try {
      if (JSON.stringify(strip(parseTree(formatted))) === before) return { problems: [], more: 0, text: formatted };
    } catch {
      // The written text didn't parse: try the next way, or refuse.
    }
  }
  return { problems: [], more: 0, refused: REFUSED };
}
