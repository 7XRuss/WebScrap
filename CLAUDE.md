# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
# Install dependencies
npm install

# Start the server (http://localhost:3000)
npm start

# Kill running server (Windows)
taskkill //F //IM node.exe
```

No test suite is configured (`npm test` exits with error).

## Architecture

This is a Node.js Express web scraper that clones websites locally using Playwright.

### Entry point: `src/index.js`
Express server on port 3000. Serves a light-themed web UI (español) and exposes these endpoints:
- `GET /scrape?url=<URL>` — triggers full site crawl; response includes `{ siteName }` (hostname without www)
- `GET /screenshot?url=<URL>` — manual screenshot capture
- `GET /progress` — real-time scraping log + `lastSite` field (polled every 1s from the UI)
- `GET /open-folder` — opens the last scraped site's folder in Windows Explorer
- `GET /site/*` — serves all scraped sites statically from `scrap-result/`

Global state: `scrapeProgress` object tracks `{ status, log, lastUpdate, lastSite }`. `lastSite` persists in memory across requests and is used by the frontend to restore quick-link URLs on page reload.

### Crawl pipeline (`src/pageCollector.js` → `PageCollector`)
1. Derives `siteName` from the URL hostname (strips `www.`), sets `outputDir = scrap-result/<siteName>/`
2. **Clears** that site's folder on each new crawl (destructive per-site reset — other sites are untouched)
3. Launches headless Chromium (viewport 1280×900), scrolls each page to trigger lazy loading
4. Extracts internal links from the **live DOM** via `page.evaluate()` **before** any HTML modification
5. Downloads all same-domain assets preserving the original URL path structure
6. Uses `cheerio` to rewrite asset references (`src`, `href`, `srcset`, `data-src`, `style` background-image, `video[poster]`) to relative local paths
7. Recursively processes CSS files for nested `url()` and `@import` references
8. After crawl: generates screenshot report and HTML gallery via `ScreenshotManager`

### Asset path strategy (key design decision)
Assets are saved at their **original URL pathname** (e.g., `https://site.com/assets/img/logo.png` → `scrap-result/site.com/assets/img/logo.png`). This means CSS-internal `url()` references resolve correctly without any path rewriting inside CSS files. Do **not** revert to flattening assets into `assets/css/`, `assets/img/` etc. — that was the old broken approach.

### Output structure
Each scraped site gets its own folder:
```
scrap-result/
└── fusionapps.com.ar/       # one folder per scraped domain
    ├── index.html
    ├── wp-content/          # original URL path preserved
    │   └── themes/...
    ├── assets/
    └── screenshots/
        ├── gallery.html
        └── screenshot_report.json
```

### Post-processing modules
- **`src/screenshotManager.js`** (`ScreenshotManager`): PNG screenshots per page with JSON metadata sidecars. Generates `screenshots/gallery.html` and `screenshot_report.json` inside the site folder.
- **`src/sitePostProcessor.js`** (`SitePostProcessor`): Legacy module — still exists but is **no longer called** from `PageCollector`. The new path-preserving strategy makes it unnecessary.
- **`src/imageFixer.js`** (`ImageFixer`): Legacy module — still exists and is still used by `index.js` for the removed `/fix-images` endpoint concept, but **not called** from `PageCollector` anymore.

### Unused/legacy files
- `src/localSaver.js` — old asset-saving approach, not imported anywhere in the main flow
- `src/scraper.js` — alternative scraper implementation, not imported by `index.js`

### Key behaviors
- `PageCollector.initialize()` wipes only `scrap-result/<siteName>/` — previous sites are preserved
- Only one scrape can run at a time (`scrapeProgress.status === 'running'` guard)
- Internal `<a href>` links are **not** rewritten in saved HTML (kept as original absolute URLs) — this prevents a critical bug where rewritten relative paths would be misinterpreted as crawl targets, causing 404 pages to overwrite valid content
- The UI frontend updates quick-links (Sitio clonado, Galería, Reporte JSON) dynamically after each scrape using `data.siteName` from the `/scrape` response
