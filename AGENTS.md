# Zentsu website

This repository is the Jekyll source for `zentsu.app`. It is an independent repository inside the
Zentsu workspace and deploys to Cloudflare Pages.

## Validation and deployment

- After a push, run `npm run verify:live`. It waits for the deploy run that ships HEAD, then checks status, canonical, title, sitemap entry and App Store link on the changed and core pages (`--help`).
- Register a new Dial guide with `python3 scripts/register-dial-guide.py --lang <lang> --slug <slug> --title <list title>`; it edits `_data/dial_guides.yml`, `_data/alternates.yml` and `dialGuideGroups`, then builds and runs `validate:site`.
- Run `npm test` before committing. It builds the site, validates generated HTML, checks internal
  links and fragments, verifies app visibility, and checks sitemap invariants. `npm test` also runs
  the Node unit tests, the 33-locale Dial validator, and the Playwright functional and axe suites
  against a wrangler-served build; `npm run test:visual` compares full-page screenshots against
  baselines recorded on macOS and is run locally before a push that changes the Dial page or its CSS;
  `npm run test:visual:update` re-records after an intended visual change, and the diff of the PNGs
  is reviewed like code.
- Every Playwright run serves the site on its own free port. Set `SITE_PORT` to pin one. The visual
  scripts run one worker, and `tests/support/visual.mjs` freezes animations and transitions and waits
  for web fonts and two animation frames before each capture. Write new visual specs against that
  helper.
- A push to `main` deploys live. Review the diff before pushing; no founder confirmation is needed (DEC-2026-09-05-founder-gates-retired in the umbrella repo).
- Do not edit generated files under `_site/`.

## Sources of truth

- Press prices live in `_config.yml`. Never hardcode a price in page copy.
- Dial prices live in `_data/dial_prices.yml`, keyed by site language. The
  language-to-storefront map and price notes live in `_data/dial_storefronts.yml`.
  After an App Store Connect price change, run `npm run sync:dial-prices` (or
  `python3 scripts/sync-dial-prices.py`). Do not invent or hand-edit amounts.
- App visibility and card data live in `_data/apps.yml`.
- Shared metadata and resource links live in `_includes/head-common.html`.
- Customer-facing copy follows `../brandVoice.md`.

## Notes

- `_notes/<id>.md` holds one short text post, for example `_notes/2026-12-07-jp-1.md`. Front matter:
  `post_id` (equal to the file name), `lang` (`en`, `ja` or `zh-Hant`), `market` (`en`, `jp` or
  `tw`), `date` (ISO 8601 with seconds and a UTC offset) and `source` (the URL the facts came from).
  The body is plain text and is published exactly as written, with its line breaks. Markdown and
  Liquid in it are not interpreted.
- The `zentsu-notes` gem in `_gems/zentsu-notes/` renders them. The site builds in the github-pages
  gem's safe mode, which ignores `_plugins/`, so the plugin loads through the Gemfile's
  `jekyll_plugins` group. It gives each note its URL (`/notes/<id>/`, `/ja/notes/<id>/`,
  `/zh-hant/notes/<id>/`) and gives each language that has a note an index and an RSS feed
  (`feed.xml` beside the index). A language with no notes has no index, feed, sitemap entry or footer
  link.
- A note that breaks the contract fails the build with the file name and the reason. A note dated
  later than the build is left out with a warning and appears in the first build after its date.
- Interface words, URL prefixes, date formats and the App Store campaign token for each market live
  in `_data/notes.yml`. The store link is built by `dial-guide/store-url.html`.

## Privacy and external resources

- Do not make a blanket claim that every app stores data only on-device. Coil uses the user's
  private iCloud database, and Dial can use private CloudKit for specified core records.
- Keep the general privacy page scoped to information Zentsu receives, then link to the app-specific
  policies for local storage and Apple service details.
- Site fonts are self-hosted under `assets/fonts/`. Keep the matching license files when updating
  them. Do not restore requests to Google Fonts or another font CDN.

## Apple marketing artwork

- `assets/download-on-the-mac-app-store.svg` is Apple's unmodified black English Mac App Store
  badge from
  `https://developer.apple.com/app-store/marketing/guidelines/images/badge-download-on-the-mac-app-store.svg`.
  Its SHA-256 is `15111cd04380b58d95307dcb07f0b6b06304dbc7504c57fd9cdbf0a2f78e3a92`.
- Do not edit, optimize, recolor, crop, or recreate that file. Keep one badge on the Press page,
  render it at least 40 CSS pixels high, and preserve clear space equal to one-quarter of its
  height.

## Structure

- Every page includes `_includes/head-common.html` inside its own `head` element.
- Shared layout rules belong in `shared.css`; product-specific rules belong in their existing
  stylesheet.
- Add redirects through `_redirects` and verify their canonical destination in the generated site.
