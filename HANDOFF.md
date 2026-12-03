# Handoff: parallelleaf.com

The website of Parallel Leaf LLC: an Astro site served by Cloudflare. Read this first in a new session.

<!-- status:start -->
## Status (December 3, 2026)

- **State:** maintenance. The site moved from GitHub Pages to Cloudflare on November 29, 2026.
- **Live:** https://parallelleaf.com; previews at `<branch>-parallelleaf-site.bob-74c.workers.dev`.
- **Tools:** Fair Roll at `/fair-roll/`, and Fair Copy at `/fair-copy/`, a JSON, MDX, Power Query M, T-SQL, and BigQuery checker and formatter, live since November 30, 2026 (README). The November 30 design critique's fixes shipped on December 1, 2026 in #12 (README, Fair Copy).
- **In flight:** a PR converting docs, code comments and UI strings to American English and US date format (December 3, 2026). #9, the Claude review, accessibility, CI-fix and weekly QA workflows, was closed without merging on December 1, 2026; its branch, `claude/qa-agents`, is still on GitHub.
- **Next:** DEPLOYMENT.md, Phase 5, step 6, due from December 1, 2026: turn off GitHub Pages, which still serves the `github-pages` branch, and delete that branch a week later. Then Phase 6: raise HSTS after a quiet week, submit the sitemap, remove the wildcard TXT record.
- **Waiting on:** leave the records at Hover untouched until at least December 6, 2026.
- **Checks:** the "check" workflow (`npm run check:all`) on every PR, on GitHub's Linux runners only (public repo).
<!-- status:end -->

## Key files

- `README.md`: layout, colors, Fair Roll, Fair Copy, and the commands.
- `DEPLOYMENT.md`: the move from GitHub Pages to Cloudflare, phase by phase.
