# Handoff: parallelleaf.com

The website of Parallel Leaf LLC: an Astro site served by Cloudflare. Read this first in a new session.

<!-- status:start -->
## Status (30 November 2026)

- **State:** maintenance. The site moved from GitHub Pages to Cloudflare on 29 November 2026.
- **Live:** https://parallelleaf.com; previews at `<branch>-parallelleaf-site.bob-74c.workers.dev`.
- **Tools:** Fair Roll at `/fair-roll/`, and Fair Copy at `/fair-copy/`, a JSON, MDX, Power Query M, T-SQL, and BigQuery checker and formatter, live since 30 November 2026 (README).
- **In flight:** #9, the Claude review, accessibility, CI-fix and weekly QA workflows; Fair Copy fixes from the 30 November design critique (honest verdict for partly checked languages, options beside Format, line numbers, wider editor) plus the follow-up red-flag fixes (keyboard shortcut, open or drop a file, language suggestion, bookmark hint, Cancel, clearer CASE message, Undo after edits), and Fair Copy on the home page's Apps card, whose eyebrows are gone; plus small polish (dimmed mark in dark mode, seamless band, balanced last lines, "Power Query M" pill, a real disabled-button look, the text box scrolled back into view after Format).
- **Next:** DEPLOYMENT.md, Phase 6: raise HSTS after a quiet week, submit the sitemap, remove the wildcard TXT record.
- **Waiting on:** leave the records at Hover untouched until at least 6 December 2026.
- **Checks:** the "check" workflow (`npm run check:all`) on every PR, on GitHub's Linux runners only (public repo).
<!-- status:end -->

## Key files

- `README.md`: layout, colors, Fair Roll, Fair Copy, and the commands.
- `DEPLOYMENT.md`: the move from GitHub Pages to Cloudflare, phase by phase.
