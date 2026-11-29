# Moving parallelleaf.com from GitHub Pages to Cloudflare

The site moves to Cloudflare Workers as static files, built from GitHub. Every branch gets a preview link, and a merge to `main` deploys production. The phases run in this order so email and the live site are never at risk at the same time. Mark each one done here as it's finished.

## Phase 1: DNS to Cloudflare, with the site unchanged ✅ November 29, 2026

- [x] All 15 records copied from Hover to Cloudflare, every A and CNAME set to **DNS only** (gray cloud), so GitHub Pages kept serving the site.
- [x] Both copies compared record by record before the switch, by asking each set of nameservers directly.
- [x] Nameservers changed at Hover to `magnolia.ns.cloudflare.com` and `ray.ns.cloudflare.com`. The registration stays at Hover and renews October 15, 2027. There's no DNSSEC and no CAA record.
- [x] After the switch: the .com registry and three public resolvers see Cloudflare, every record resolves as before, and a test email to and from contact@ passed SPF, DKIM (signed for parallelleaf.com), and DMARC.
- [ ] Leave every record at Hover untouched until at least December 6, 2026.
- [x] In Cloudflare, keep these off so the pages stay as built and the privacy policy stays true. All three were checked off on November 29; email address obfuscation was on by default and was turned off that day.
  - email address obfuscation (Scrape Shield), which adds a script to pages with email addresses
  - Web Analytics, Cloudflare's script-based analytics. Cloudflare turns it on by default for free-plan domains (since October 15, 2025), so it can be on without ever being set up. It was found on after the switch, adding a script from `static.cloudflareinsights.com` to every page (the site's security policy blocked it), and was turned off on November 29 in the domain's own Web Analytics settings. The account-level Web Analytics page doesn't show it. To check, load a page in a browser and look for that script: plain `curl` doesn't trigger it, and neither do preview links.
  - Bot Fight Mode and other bot-blocking features, which can set a cookie

  Cloudflare's built-in request statistics (visits by country, browser, operating system, device type, user agent, and data center) can't be turned off. The privacy policy's Hosting section describes them.

Mail is Fastmail: MX `us1`/`us2-smtp.messagingengine.com`, SPF, DKIM CNAMEs `fm1` to `fm3` (Fastmail rotates keys, so only one of the three holds a key at a time), and DMARC `p=none`. Google's verification is the CNAME `4areu57c23zx`.

**Never proxy the DKIM or Google records.** A proxied record answers with Cloudflare's own addresses instead of its target, so a proxied DKIM record makes every outgoing message fail DKIM. On November 29, all 10 A and CNAME records were found switched to Proxied after an attempt to add the domain to the Worker. They were set back to DNS only the same day, and the DKIM key resolved again. After any change in the DNS dashboard, check that the `fm1` to `fm3` and `4areu57c23zx` records still say DNS only.

## Phase 2: freeze the live copy ✅ November 29, 2026

- [x] `github-pages` branch made from `main`, and GitHub Pages switched to serve it. `main` can change without touching the live site.

## Phase 3: the Astro build (this branch, `astro`)

- [x] The site rebuilt in Astro from the client-site starter, without its forms, database, Turnstile, or color-scheme switch.
- [x] Every page's visible text, links, and link-preview tags match the live site, except the privacy policy's Hosting section, which now describes Cloudflare. Layout matches element for element at 1280px and 375px.
- [x] Security headers in `site/public/_headers`: HSTS (one day to start), `nosniff`, a referrer policy, and a site-wide content security policy with `frame-ancestors 'none'`. Fair Roll keeps its stricter policy in its own meta tag.
- [x] `/privacy.html` redirects to `/privacy/` (`site/public/_redirects`).
- [x] GitHub Actions runs `npm run check:all`'s checks on every pull request (`.github/workflows/check.yml`). Dependabot opens monthly update pull requests.

## Phase 4: Workers Builds and preview links ✅ November 29, 2026

The `astro` branch's preview is at https://astro-parallelleaf-site.bob-74c.workers.dev/. Every branch gets its own at `<branch>-parallelleaf-site.bob-74c.workers.dev`, and Cloudflare's bot comments the status on the pull request.

In the Cloudflare dashboard: **Workers & Pages → Create → Import a repository →** `lotfinia/parallelleaf.github.io`.

During setup:

- [ ] Project name `parallelleaf-site` (it must match `name` in `wrangler.jsonc`).
- [ ] Build command `npm ci && npm run build:ci`, deploy command `npx wrangler deploy`.
- [ ] Under advanced settings, **Path** `site`. The setup form calls it Path; after setup, Settings → Build calls the same field Root directory.
- [ ] The first production build fails, because `main` doesn't have the Astro site until the switch. That's expected: nothing deploys, and parallelleaf.com still points at GitHub Pages.

After setup, in the Worker's Settings → Builds. This Worker uses Cloudflare's newer previews model, so the section has two tabs, **Production** and **Previews Base**, each with its own settings. There's no "Branch control" row.

- [x] **Production tab:** production branch `main`, and build watch paths include `site/*, wrangler.jsonc`, so documentation-only merges don't rebuild production. The setup form has no field for watch paths.
- [x] **Previews Base tab:** **Builds for Preview branches** on (it was on by default), Preview command `npx wrangler preview`, watch paths `*`. Branch builds run from the repository root with nothing installed, which is why `wrangler.jsonc` sits at the root with its own `build.command`. `wrangler preview` also refuses to run unless `wrangler.jsonc` has a `previews` block, so it has an empty one.
- [x] **No "This project is disconnected from your Git account" banner.** While it showed, Cloudflare could clone for a manual build but never heard about pushes, so nothing built. Fix it with **Manage** next to the Git repository: in GitHub's settings for the Cloudflare Workers and Pages app, include `lotfinia/parallelleaf.github.io` under Repository access. Fixed November 29.

On the Worker's **Domains** tab, under Worker URL:

- [x] **Preview** (`*-parallelleaf-site.bob-74c.workers.dev`) switched on. Without it, preview branches build but produce no link. Cloudflare notes that anyone with a preview's address can visit it; previews are kept out of search engines by the pages' `noindex`, `robots.txt`, and an `X-Robots-Tag: noindex` header Cloudflare adds itself. "Enable Access" would put a login in front of them, and is left off.
- [ ] Leave **Production** (`parallelleaf-site.bob-74c.workers.dev`) off until Phase 5.
- **Don't use Add Domain before Phase 5.** Attaching parallelleaf.com is the switch itself. While the GitHub Pages records exist, Cloudflare refuses with "Hostname 'parallelleaf.com' already has externally managed DNS records," and deleting them first would take the site offline.

Then:

- [x] Check the Astro pull request's preview link page by page against the live site, at phone and desktop widths. Previews show the "Needs Parallel Leaf" notes; production never does. Checked November 29: every element's position and size match the live site at 1280px and 375px on home, Web design, Apps, and Fair Roll. The preview also works in Safari, and Fair Roll's Copy button works over HTTPS. The headers, the `/privacy.html` redirect, and Fair Roll all work on Cloudflare, with no console errors and no scripts added by Cloudflare.

Preview links answer unknown paths with a bare "Not found". Production serves the 404 page.

## Phase 5: the switch ✅ November 29, 2026

There's no need to wait for the November 29 nameserver change to finish spreading. A resolver that still remembers Hover gets the GitHub Pages copy, whose content is the same, and identical mail records. The one precaution is step 6: keep GitHub Pages on for a couple of days after the switch, so nobody gets a GitHub 404 instead.

1. [x] **Privacy policy, on the pull request before merging:** set the effective date in `site/src/pages/privacy.astro` to the switch date, and remove the "Needs Parallel Leaf" note under it. That way production's first deploy is final.
2. [x] **Indexing:** in the Worker's Settings → Builds → Production tab, add the build variable `PUBLIC_INDEXABLE=true`. Production only: never on Previews Base. Without it, every page says `noindex`.
3. [x] **Merge** the Astro pull request into `main` (#3, merged as `1878099`), and check in the Worker's Deployments that the production build succeeded. Keep its workers.dev address off: it was found switched on after the merge and was turned off, so the site isn't served at a second address. The preview link already showed the same build, apart from the notes and `noindex`.
4. [x] **DNS, in Cloudflare:**
   - Delete the four apex A records (`185.199.108–111.153`) and the `www` CNAME to `lotfinia.github.io`.
   - Attach `parallelleaf.com` to the Worker: Workers & Pages → `parallelleaf-site` → Domains → Add Domain.
   - Redirect `www`: add a proxied `www` record (CNAME `www` → `parallelleaf.com`, orange cloud), then a Redirect Rule named "Redirect www to parallelleaf.com". It matches the custom expression `(http.host eq "www.parallelleaf.com")` and redirects to the dynamic target `concat("https://parallelleaf.com", http.request.uri.path)`, with a 301, keeping the query string. Cloudflare's checker misreads a wildcard pattern like `http*://www…`, so don't use one.
   - Turn on **Always Use HTTPS** (SSL/TLS → Edge Certificates). Without it, `http://parallelleaf.com` serves pages over plain HTTP, where GitHub Pages used to redirect. It doesn't affect `maskwell` or the mail records, which aren't proxied. Done.
   - Leave every mail record, the Google records, and `maskwell` exactly as they are. Afterward, check that `fm1` to `fm3`, `4areu57c23zx`, and `maskwell` still say **DNS only**.
5. [x] **Check:** (all passed on November 29)
   - every page, the 404 page, and `/privacy.html` → `/privacy/`
   - `curl -I https://parallelleaf.com/` shows the HSTS and content security policy headers, and no `set-cookie` header
   - the pages have no `noindex`, and `robots.txt` allows everything and names the sitemap
   - Fair Roll works, including its Copy button
   - the page source has no `/cdn-cgi/` script that Cloudflare added
   - mail still arrives, and a reply still passes SPF, DKIM, and DMARC
6. [ ] **GitHub, on or after December 1:** turn off GitHub Pages for this repository (Settings → Pages). Delete the `github-pages` branch a week after that.
7. [ ] Optionally, rename the repository (for example to `parallelleaf.com`) and make it private. GitHub Pages was the only reason it had to be public.

## Phase 6: after the switch

- [ ] After a week without trouble, raise HSTS to a year: `max-age=31536000` in `site/public/_headers`.
- [ ] Check what Cloudflare's Security events shows for a blocked request against the privacy policy's Hosting paragraph, which says it can show details including the IP address. There's nothing to look at until Cloudflare serves the site.
- [ ] Search Console: submit `https://parallelleaf.com/sitemap-index.xml`.
- [ ] The wildcard TXT record (`*`, holding the Google verification string): check which method Search Console verified with, then delete it. It's probably a leftover, and it answers for any name that doesn't exist, which hides missing records.
- [x] `maskwell.parallelleaf.com` retired on November 29. It was a stub from the `maskwell-redirect` repository: only its home page redirected to maskwell.app, and its https never worked. Nothing depended on it (Maskwell's OAuth client, bundle identifier, and redirect URI all use maskwell.app or a URL scheme, and the app isn't in App Store Connect yet). The Cloudflare record was deleted first, then that repository's GitHub Pages site, so no record was ever left pointing at GitHub with nothing behind it.
- [ ] Keep the `/privacy.html` redirect for at least a year.
