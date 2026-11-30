# Handoff: parallelleaf.com

The website of Parallel Leaf LLC: an Astro site served by Cloudflare. Read this first in a new session.

<!-- status:start -->
## Status (30 November 2026)

- **State:** maintenance. The site moved from GitHub Pages to Cloudflare on 29 November 2026.
- **Live:** https://parallelleaf.com; previews at `<branch>-parallelleaf-site.bob-74c.workers.dev`.
- **In flight:** #9, the Claude review, accessibility, CI-fix and weekly QA workflows. The PR from `apps/fair-copy`: Fair Copy, a JSON, MDX, Power Query M, T-SQL, and BigQuery checker and formatter at `/fair-copy/` (README, Fair Copy). Before it merges, change the privacy policy's effective date to its launch day; a note on the preview link marks it.
- **Next:** DEPLOYMENT.md, Phase 6: raise HSTS after a quiet week, submit the sitemap, remove the wildcard TXT record.
- **Waiting on:** leave the records at Hover untouched until at least 6 December 2026.
- **Checks:** the "check" workflow (`npm run check:all`) on every PR, on GitHub's Linux runners only (public repo).
<!-- status:end -->

## Key files

- `README.md`: layout, colors, Fair Roll, Fair Copy, and the commands.
- `DEPLOYMENT.md`: the move from GitHub Pages to Cloudflare, phase by phase.
