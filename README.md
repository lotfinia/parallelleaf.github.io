# parallelleaf.com

Static site for Parallel Leaf LLC, served by GitHub Pages at https://parallelleaf.com.

- `index.html`: landing page, linking to the two pages below
- `web-design/`: the web design service, how a project runs and what every site includes
- `apps/`: the studio's own apps and tools (Maskwell, Fair Roll)
- `privacy.html`: website privacy policy
- Header: the Web design, Apps, Fair Roll, and privacy pages share a header with the small mark and two links (Web design, Apps). There's no build step, so it's copied into each of those four pages: change them together, and mark the current page's link with `aria-current="page"`. The home page and the 404 page don't have it, since their cards and link list already do that job.
- `style.css`: shared styles
- `fonts/`: Urbanist (SIL Open Font License, see `fonts/OFL.txt`), self-hosted so no third party sees visitors' IP addresses
- `CNAME`: custom domain for GitHub Pages
- `fair-roll/`: Fair Roll, the passphrase and password generator (see below)
- `_tools/`, `_tests/`: build and test scripts for the generator. GitHub Pages doesn't publish folders whose names start with an underscore.

## Fair Roll

Fair Roll is the passphrase and password generator at https://parallelleaf.com/fair-roll/. It's the only part of the site with JavaScript, and it has no dependencies and no build step.

- `index.html`: the page. Its content security policy allows files from this site only and forbids network requests (`connect-src 'none'`).
- `fair-roll.css`: styles on top of `style.css`
- `generator.js`: the logic, with no page code: unbiased random numbers from `crypto.getRandomValues`, passphrases, passwords, exact bit counts, time-to-guess estimates
- `app.js`: page code. Settings live in the URL fragment (after `#`), which browsers never send to the server. Generated values are never stored or put in the URL.
- `eff-large.js`: EFF's large wordlist (7,776 words, CC BY 4.0), generated from the source file. Don't edit it by hand.
- `social-card.png`: the 1200×630 image shown when someone shares a link. Its source is `_tools/social-card.html`: serve the site locally, open that page at exactly 1200×630, and save a screenshot over the PNG.

### Wordlist

Source: https://www.eff.org/files/2016/07/18/eff_large_wordlist.txt
SHA-256: `addd35536511597a02fa0a9ff1e5284677b8883b83e986e43f15a3db996b903e`

To regenerate it, download the file and run:

```bash
python3 -I _tools/wordlist-to-js.py eff_large_wordlist.txt fair-roll/eff-large.js
```

The script checks the list is complete, in dice order, and has no repeated words before writing anything. Four words contain a hyphen (drop-down, felt-tip, t-shirt, yo-yo). If hyphens aren't allowed, the generator rolls again for those, and the bit count uses the remaining 7,772 words.

### Tests

Needs Node 20 or later.

```bash
node --test _tests/
```
