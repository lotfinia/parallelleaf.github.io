# parallelleaf.com

The website of Parallel Leaf LLC: an Astro site, served as static files by Cloudflare.

It moved from GitHub Pages on November 29, 2026 ([DEPLOYMENT.md](DEPLOYMENT.md)). A merge to `main` that touches `site/` or `wrangler.jsonc` deploys production; every other branch gets a preview link at `<branch>-parallelleaf-site.bob-74c.workers.dev`. GitHub Pages still serves the old copy from the frozen `github-pages` branch, as a fallback for anyone with stale DNS, until it's turned off (DEPLOYMENT.md, Phase 5, step 6).

## Layout

- `site/`: the Astro site
  - `src/pages/`: one file per page: `index.astro`, `web-design/`, `apps/`, `fair-roll/`, `fair-copy/` (with `licenses.txt.ts`, which builds its licenses file), `privacy.astro` (served at `/privacy/`), and `404.astro`
  - `src/layouts/Base.astro`: the head, header, and footer that every page shares
  - `src/fair-copy/`: Fair Copy's code (see below), which Astro bundles
  - `src/data/schemes.json`: the schemes of an open palette round, for the preview-only color switch. Empty between rounds.
  - `src/components/`:
    - `Header.astro`: the small mark and the Web design and Apps links, with the current page marked. Every page except home and 404 has it.
    - `Footer.astro`
    - `Todo.astro`: a dashed "Needs Parallel Leaf" note, shown only in development and on preview links, never in production
  - `public/`: files served exactly as they are:
    - `style.css`: the stylesheet every page links
    - `fonts/`: Urbanist (SIL Open Font License, see `fonts/OFL.txt`), self-hosted so no third party sees visitors' IP addresses
    - the mark, favicon, and touch icon, and in `assets/` the site's social card: the 1200×630 image shown when someone shares a link to any page but Fair Roll. Its source is `_tools/site-card.html`, made the same way as Fair Roll's (see below).
    - `fair-roll/`: Fair Roll's scripts, stylesheet, and social card (see below)
    - `fair-copy/`: Fair Copy's stylesheet
    - `schemes/`: the color switch for development and preview links (see Colors). Production builds leave it out.
    - `_headers`: security headers for every response
    - `_redirects`: old addresses that changed in the move (`/privacy.html` to `/privacy/`)
  - `scripts/`: the Cloudflare build (`ci-build.mjs`) and the checks
- `wrangler.jsonc`: Cloudflare's config. The site is static files only, with no Worker code.
- `_tests/`, `_tools/`: Fair Roll's and Fair Copy's tests, Fair Copy's corpus of real code (`_tests/corpus/`) and the tool that rebuilds it, Fair Roll's wordlist tool, and the sources of the two social cards. They aren't published.
- `_schemes/`: the archive of color schemes from palette rounds, including the site's original green. It isn't published.
- `DEPLOYMENT.md`: the move from GitHub Pages to Cloudflare, phase by phase.

## Working on it

Needs Node 26 (`site/.node-version`). The accessibility check also needs Google Chrome or Chromium.

```bash
cd site && npm install
```

```bash
npm run dev
```

That serves the site at http://localhost:4321, with the "Needs Parallel Leaf" notes showing.

```bash
npm run check:all
```

That runs everything GitHub checks on each pull request: Astro's type checks, Fair Roll's and Fair Copy's tests, the production build, no dev notes in the build, every internal link, no inline code, and an accessibility scan of every page in light and dark mode.

During a palette round, `npm run check:schemes` scans every page in every scheme, in both modes, and `npm run shots:schemes` makes comparison sheets of every page at desktop and phone widths, in `palette-sheets/` (not committed).

```bash
npm run preview
```

That builds the site and serves it under Cloudflare's local runtime, so `_headers`, `_redirects`, and the 404 page behave as they will in production.

## Conventions

- American English, with the Oxford comma.
- **No inline scripts, styles, or event handlers.** The security policy in `_headers` allows files from this site only, so anything inline would be blocked. `npm run check:inline` fails the build if any appears. `astro.config.mjs` stops Astro from inlining stylesheets.
- **Page links end in a slash** (`/apps/`, not `/apps`). `npm run check:links` enforces it.
- **Search engines:** every build says `noindex` unless the build variable `PUBLIC_INDEXABLE=true` is set. Only Cloudflare's production build sets it (DEPLOYMENT.md, Phase 5), so preview links never get indexed.

## Colors

The colors are **Mist Band** in light mode and **Canopy** in dark mode, both chosen on November 29, 2026 from palette rounds. The site follows the visitor's system setting, with no switch of its own. The choice is Parallel Leaf's: change it with a new round, not in passing.

- **Light, Mist Band:** a near-white page (`#F8FAF8`) with mist cards (`#EDF2EE`), deep-green text (`#10261F`), and one green accent (`#106F47`).
- **Dark, Canopy:** the band's deep green (`#10261F`) as the page, lighter green cards (`#1B3229`), mist text (`#EDF2EE`), and the band's mint (`#92DFA7`) as the accent. Fair Roll's warnings turn from orange to rose, because a light orange beside the mint reads as one color for red-green color-blind visitors.
- The colors are tokens at the top of `style.css`, and Fair Roll's own (its result panel, control borders, symbols, and warnings) are at the top of `fair-roll.css`. Each one that changes between modes is `light-dark(<light>, <dark>)`. Browsers without `light-dark()` (Safari before 17.5, Chrome before 123, and Firefox before 120) get the light values only.
- One deep-green band at the foot of every page. The contact section and the footer carry the `band` class, and the colors flip inside it. In dark mode the band is a step darker than the page (`#05110D`).
- The browser's toolbar follows the page: `theme-color` is `#F8FAF8` in light mode and `#10261F` in dark. Printing is always black on white.
- The mark is the mist icon in both modes, with a 1px ring so its tile shows on the page. The favicon, touch icon, and both social cards match it.
- **Checking dark mode:** development and preview links have a dashed color switch in the corner with Light, Dark, and Auto buttons, so any page can be checked in either mode without changing the system setting. Auto, the default, follows the system again, and `?theme=light`, `?theme=dark`, or `?theme=auto` in any address picks one. Its label collapses it. During a palette round it also lists the round's schemes. Its files are `public/schemes/` and `src/data/schemes.json`, and production builds leave it out.
- Every past round's schemes, and the original green, are in `_schemes/`.

## Fair Roll

Fair Roll is the passphrase and password generator at https://parallelleaf.com/fair-roll/. Its scripts are plain files in `site/public/fair-roll/` with no dependencies and no build step. The page itself is `site/src/pages/fair-roll/index.astro`.

- The page keeps its own content security policy in a meta tag, which is stricter than the site's: it forbids network requests (`connect-src 'none'`). `npm run check:inline` fails if that tag goes missing.
- `generator.js`: the logic, with no page code: unbiased random numbers from `crypto.getRandomValues`, passphrases, passwords, exact bit counts, and time-to-guess estimates
- `app.js`: page code. Settings live in the URL fragment (after `#`), which browsers never send to the server. Generated values are never stored or put in the URL.
- `fair-roll.css`: styles on top of `style.css`
- `eff-large.js`: EFF's large wordlist (7,776 words, CC BY 4.0), generated from the source file. Don't edit it by hand.
- `social-card.png`: the 1200×630 image shown when someone shares a link. Its source is `_tools/social-card.html`. To regenerate it, serve the repository root (for example `python3 -m http.server` from the root), open `/_tools/social-card.html` at exactly 1200×630, and save a screenshot over the PNG.

### Wordlist

Source: https://www.eff.org/files/2016/07/18/eff_large_wordlist.txt
SHA-256: `addd35536511597a02fa0a9ff1e5284677b8883b83e986e43f15a3db996b903e`

To regenerate it, download the file and run this from the repository root:

```bash
python3 -I _tools/wordlist-to-js.py eff_large_wordlist.txt site/public/fair-roll/eff-large.js
```

The script checks the list is complete, in dice order, and has no repeated words before writing anything. Four words contain a hyphen (drop-down, felt-tip, t-shirt, yo-yo). If hyphens aren't allowed, the generator rolls again for those, and the bit count uses the remaining 7,772 words.

### Tests

```bash
cd site && npm test
```

## Fair Copy

Fair Copy is the JSON, MDX, Power Query M, T-SQL, and BigQuery checker and formatter at https://parallelleaf.com/fair-copy/. Unlike Fair Roll, it's built on open-source packages, so its code lives in `site/src/fair-copy/` and Astro bundles it. The page is `site/src/pages/fair-copy/index.astro`, and its stylesheet is `site/public/fair-copy/fair-copy.css`, whose controls match Fair Roll's.

- Like Fair Roll's, the page keeps its own content security policy in a meta tag, with `connect-src 'none'`, and `npm run check:inline` fails if it goes missing.
- `page.js`: page code. Settings (language, indent, and keyword case) live in the URL fragment. What's pasted is never stored or put in the URL. Indent and Keywords sit beside Format, and changing one after a Format formats again (Undo still restores the text from before the first Format). The text box has line numbers, and a problem in the report selects the text it points at. For MDX, T-SQL, and BigQuery, which Fair Copy can only partly check, a clean check reads "No basic problems found" in the text color, not the green of "Valid JSON", with a one-line caveat (`NOTE` in `mdx.js` and `sql.js`) and a link to What it checks. Command-Return (Control-Enter elsewhere) formats and Shift with it checks; Command-Z and Shift-Command-Z (Control-Z and Control-Y or Control-Shift-Z elsewhere) undo and redo anywhere in the tool, a Format included, through the browser's own history where it was used and through Fair Copy's otherwise (texts over 200,000 characters); a file can be opened or dropped on the box (read locally, up to 20 MB); text that looks like another language gets a "This looks like JSON" suggestion, never an automatic switch, after a paste, an open, a pause in typing once there are two lines or 40 characters, or a Format or Check, until "Keep this language" is chosen or the box is emptied; a quiet re-check while typing is announced only when problems appear or go away; a job running past 400 ms can be cancelled; and Undo formatting stays after edits, relabelled to say it takes them back too.
- `worker.js`: does the checking and formatting in a Web Worker, so long files don't freeze the page. Each language's code loads the first time it's chosen. A job that takes over 15 seconds is stopped.
- `json.js`: strict JSON (RFC 8259) with [jsonc-parser](https://github.com/microsoft/node-jsonc-parser), with `JSON.parse` as a second opinion. Formatting is Fair Copy's own, token by token, and changes whitespace only: jsonc-parser's formatter writes `undefined` into any line indented exactly 200 characters.
- `mdx.js`: MDX as in Multidimensional Expressions, the query language of Analysis Services cubes (not Markdown with JSX). No library reads it in the browser, so this is Fair Copy's own: a tokenizer that also finds unclosed names, strings, comments, braces, and parentheses; checks that each `SELECT` has `FROM` and a cube, each axis `ON` and an axis, and each `WITH MEMBER` or `SET` an `AS`, and that each `SCOPE` in a script has an `END SCOPE`; and a formatter in SQL Formatter's style, which indents inside `SCOPE` … `END SCOPE`. Keywords, the MDX functions in Microsoft's reference (even after a dot, like `.Members`), and flags like `BDESC` change case with the Keywords setting, which for MDX starts at UPPERCASE (`page.js`, `LANGUAGES`). Formatting only replaces the text if the result has the same tokens, apart from that case.
- `m.js`: Power Query M, checked and formatted by Microsoft's [Power Query parser and formatter](https://github.com/microsoft/powerquery-language-services), the ones behind its VS Code extension. M is case-sensitive, so the Keywords setting doesn't apply. The same token comparison guards formatting. The parser bundles its error messages in about 40 languages; `astro.config.mjs` leaves all but US English (`template.json`) out of the worker's bundle, which halves it.
- `sql.js`: T-SQL and BigQuery, formatted by [SQL Formatter](https://github.com/sql-formatter-org/sql-formatter). Checking is limited, and the page says so: Fair Copy's own scan finds unclosed strings, quoted names, comments, and parentheses, and SQL Formatter reports what it can't follow, at the CASE that has no END when one is left open. The same scan guards formatting: only spacing, and keyword case when chosen, may change.
- `licenses.js`: the open-source licenses, built into `/fair-copy/licenses.txt`. Its `PACKAGES` must list every package Fair Copy's code imports; the tests fail if one is missing.

Download sizes, gzipped, on November 30, 2026: the page's own code is 3 KB, JSON 5 KB, MDX 5 KB, SQL 22 KB, and Power Query M 78 KB.

### Tests

```bash
cd site && npm test
```

Fair Copy's tests are in `_tests/fair-copy.test.mjs`, beside Fair Roll's. `_tests/fair-copy-corpus.test.mjs` also runs Fair Copy over about 1,400 files of real code from open-source projects, in `_tests/corpus/`. Valid code must check with no problems and format the same way twice, and JSONTestSuite's invalid files must be rejected. What Fair Copy can't handle yet is in `_tests/corpus/known-gaps.json`, each with a reason, and the test fails if anything else fails or a listed file starts passing. `_tests/corpus/SOURCES.md` says where each file comes from, and `_tools/fair-copy-corpus.py` rebuilds them from the same commits.
