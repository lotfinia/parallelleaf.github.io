# parallelleaf.com

The website of Parallel Leaf LLC: an Astro site, served as static files by Cloudflare.

It moved from GitHub Pages on November 29, 2026 ([DEPLOYMENT.md](DEPLOYMENT.md)). A merge to `main` that touches `site/` or `wrangler.jsonc` deploys production; every other branch gets a preview link at `<branch>-parallelleaf-site.bob-74c.workers.dev`. GitHub Pages still serves the old copy from the frozen `github-pages` branch, as a fallback for anyone with stale DNS, until it's turned off (DEPLOYMENT.md, Phase 5, step 6).

## Layout

- `site/`: the Astro site
  - `src/pages/`: one file per page: `index.astro`, `web-design/`, `apps/`, `fair-roll/`, `privacy.astro` (served at `/privacy/`), and `404.astro`
  - `src/layouts/Base.astro`: the head, header, and footer that every page shares
  - `src/components/`:
    - `Header.astro`: the small mark and the Web design and Apps links, with the current page marked. Every page except home and 404 has it.
    - `Footer.astro`
    - `Todo.astro`: a dashed "Needs Parallel Leaf" note, shown only in development and on preview links, never in production
  - `public/`: files served exactly as they are:
    - `style.css`: the stylesheet every page links
    - `fonts/`: Urbanist (SIL Open Font License, see `fonts/OFL.txt`), self-hosted so no third party sees visitors' IP addresses
    - the mark, favicon, and touch icon, and in `assets/` the site's social card: the 1200×630 image shown when someone shares a link to any page but Fair Roll. Its source is `_tools/site-card.html`, made the same way as Fair Roll's (see below).
    - `fair-roll/`: Fair Roll's scripts, stylesheet, and social card (see below)
    - `_headers`: security headers for every response
    - `_redirects`: old addresses that changed in the move (`/privacy.html` to `/privacy/`)
  - `scripts/`: the Cloudflare build (`ci-build.mjs`) and the checks
- `wrangler.jsonc`: Cloudflare's config. The site is static files only, with no Worker code.
- `_tests/`, `_tools/`: Fair Roll's tests, its wordlist tool, and the sources of the two social cards. They aren't published.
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

That runs everything GitHub checks on each pull request: Astro's type checks, Fair Roll's tests, the production build, no dev notes in the build, every internal link, no inline code, and an accessibility scan of every page.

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

The colors are **Mist Band**, chosen on November 29, 2026 from a round of schemes built from the leaf-mark icons. The choice is Parallel Leaf's: change it with a new round, not in passing.

- A near-white page (`#F8FAF8`) with mist cards (`#EDF2EE`), deep-green text (`#10261F`), and one green accent (`#106F47`). They're tokens at the top of `style.css`. Fair Roll's own (its result panel, control borders, symbols, and warnings) are at the top of `fair-roll.css`.
- One deep-green band at the foot of every page. The contact section and the footer carry the `band` class, and the colors flip inside it.
- The mark is the mist icon, with a 1px ring so its tile shows on the page. The favicon, touch icon, and both social cards match it.
- The round's other schemes, and the original green, are in `_schemes/`.

## Fair Roll

Fair Roll is the passphrase and password generator at https://parallelleaf.com/fair-roll/. It's the only part of the site with JavaScript, and its scripts are plain files in `site/public/fair-roll/` with no dependencies and no build step. The page itself is `site/src/pages/fair-roll/index.astro`.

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
