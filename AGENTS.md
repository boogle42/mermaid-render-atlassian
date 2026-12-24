# AGENTS.md — Mermaid Render for Jira, Confluence & Bitbucket

Chrome and Firefox (Manifest V3) browser extension that renders Mermaid code blocks as diagrams in Jira Cloud, Confluence Cloud, and Bitbucket Cloud.

- **Repo:** `https://github.com/boogle42/mermaid-render-atlassian` (public, MIT, default branch `main`)
- **Dependency:** Dev-only `mermaid` (`12.2.0`), vendored into `dist/<target>/vendor/` at build time

## Structure

```text
src/
├── background.js                     # Service worker: on-demand Mermaid injection & custom hosts
├── content/
│   ├── detect.js                     # Pure Mermaid source detection (classic IIFE, testable)
│   ├── live.js                       # "Open in Mermaid Live" link encoding helper (IIFE)
│   ├── viewer.js                     # Fullscreen zoom/pan viewer
│   ├── main.js                       # DOM scanning, rendering, theme watching
│   └── style.css                     # Diagram & toolbar styling
├── options/
│   ├── hosts.js                      # Pure host validation/parsing (classic IIFE, testable)
│   ├── options.html / options.css / options.js   # Settings UI + Ko-fi footer
├── icons/icon{16,32,48,128}.png      # Generated from scripts/icon.svg
└── manifest.json                     # Base MV3 manifest (transformed per target)
scripts/
├── build.mjs                         # Builds dist/chrome/ and dist/firefox/ + vendors Mermaid
├── package.mjs                       # Zips dist/<target>/ into store/out/
├── icons.mjs / icon.svg              # Generates PNG icons via rsvg-convert
├── store-images.sh                   # Headless Chrome screenshots & promo tile
├── cws.mjs                           # Chrome Web Store API v2 CLI
└── amo-sync.mjs                      # Firefox Add-ons (AMO) API v5 metadata & screenshot sync
store/
├── demo.html                         # Self-contained mock scenes for screenshots
├── listing.md                        # Paste-ready store listing, justifications, AMO reviewer notes
└── out/                              # Gitignored zips & rendered store images
test/
├── detect.test.js
├── hosts.test.js
├── live.test.js
└── manifest.test.js
```

## Key Invariants & Conventions

- **Chrome vs. Firefox Mermaid bundling:** `scripts/build.mjs` copies `mermaid.min.js` for Chrome, and copies the split ESM build (`vendor/mermaid.esm.min.mjs` + `vendor/chunks/mermaid.esm.min/*.mjs`, no `.map` files) for Firefox so every file stays under AMO's 5 MB parsing limit, declared in `web_accessible_resources`.
- **Firefox manifest transform:** Converts `background.service_worker` → `background.scripts` (`type: "module"`), shortens `name` to ≤ 45 chars (`"Mermaid Render: Jira, Confluence & Bitbucket"`), and sets `browser_specific_settings.gecko` (`id: "mermaid-render-atlassian@boogle42.github.io"`, `strict_min_version: "142.0"`, `data_collection_permissions: { required: ["none"] }`).
- **Cross-browser MV3:** Use `const api = globalThis.browser ?? globalThis.chrome;`. Content scripts use classic IIFEs attaching helpers to globals so they load without a bundler and import directly in `node --test`.
- **Security & privacy:** Mermaid runs locally with `securityLevel: 'strict'`; rendered SVGs are inserted via `DOMParser` + `document.importNode`. No network requests unless the user clicks **Open in Mermaid Live** (payload stays in the `#` URL fragment).
- **Support link:** Keep the **"Buy me a donut 🍩"** link (`https://ko-fi.com/jamiegoodfellow`) in `src/options/options.html`, `store/listing.md`, `README.md`, `.github/FUNDING.yml`, and `contributions_url` in `scripts/amo-sync.mjs`.
- **Public repo hygiene:** Never commit company/work URLs, internal tokens, `node_modules/`, `dist/`, or `store/out/`.

## Development & Testing

```sh
npm install                 # Install devDependency (mermaid)
npm test                    # Run manifest, detect, live, and host unit tests (node --test)
npm run build               # Build dist/chrome/ and dist/firefox/
npm run package             # Build and zip both store packages into store/out/
npm run icons               # Regenerate src/icons/*.png from scripts/icon.svg (needs rsvg-convert)
bash scripts/store-images.sh # Regenerate store screenshots & promo tile (needs Google Chrome)
```

- **Chrome:** Load `dist/chrome/` at `chrome://extensions` (**Developer mode** → **Load unpacked**). After edits, run `npm run build:chrome` and click reload (`↻`).
- **Firefox (142+):** Load `dist/firefox/manifest.json` at `about:debugging#/runtime/this-firefox`.

## Releasing a New Version

Store IDs:
- **Chrome Web Store:** `elmjlcohbkidocbmlkghepmkbnikeelo` (credentials: `~/.sidehustle/google-chrome-web-store.json`)
- **Firefox AMO:** `mermaid-render-atlassian@boogle42.github.io` (credentials: `~/.sidehustle/mozilla.credentials`)

Steps:
1. Bump `version` in **both** `package.json` and `src/manifest.json`.
2. Run `npm test` (checks version parity, Chrome/Firefox manifest invariants, and logic tests).
3. If UI/rendering changed, run `bash scripts/store-images.sh` and visually inspect `store/out/*.png`.
4. Commit and push `main` (`Jamie Goodfellow <boogle42@gmail.com>`).
5. **Chrome:** Run `npm run cws:publish`, then `npm run cws:status` to confirm `PENDING_REVIEW`.
6. **Firefox:** Run `npm run package:firefox` and upload `store/out/mermaid-render-atlassian-<version>-firefox.zip` via the [AMO Developer Hub](https://addons.mozilla.org/developers/). If listing copy, privacy policy, or screenshots changed, run `npm run amo:sync` (pass `-- --replace-previews` to replace existing images).
   - If AMO requests a source archive: `git archive -o store/out/mermaid-render-atlassian-<version>-source.zip HEAD` (build command: `npm ci && npm run build:firefox`).
7. Reload `dist/chrome/` in `chrome://extensions` to verify locally.

## Git Identity

Set repo-local identity before committing if global git config is a work email:

```sh
git config user.name "Jamie Goodfellow"
git config user.email "boogle42@gmail.com"
```
