// @ts-check
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs').promises;
const axios = require('axios');
const cheerio = require('cheerio');
const { ScreenshotManager } = require('./screenshotManager');

class PageCollector {
    constructor(baseUrl, onProgress = () => {}) {
        this.baseUrl = new URL(baseUrl);
        // Nombre de carpeta basado en hostname (sin www.)
        const hostname = this.baseUrl.hostname.replace(/^www\./, '');
        this.siteName = hostname;
        this.outputDir = path.join(__dirname, '../scrap-result', hostname);
        this.browser = null;
        this.context = null;
        this.visitedPages = new Set();
        this.downloadedAssets = new Set();
        this.onProgress = onProgress;
        this.screenshotManager = new ScreenshotManager(this.outputDir, onProgress);

        this.http = axios.create({
            timeout: 30000,
            headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
                'Accept': '*/*',
                'Accept-Language': 'es-AR,es;q=0.9,en;q=0.8',
                'Accept-Encoding': 'gzip, deflate, br',
            },
            maxRedirects: 5,
            validateStatus: s => s >= 200 && s < 400
        });
    }

    /**
     * Maps a URL to a local filesystem path, preserving the original directory structure.
     * e.g. https://site.com/assets/img/logo.png -> scrap-result/assets/img/logo.png
     */
    urlToLocalPath(url) {
        const u = new URL(url);
        let p = u.pathname;

        // If path ends with / or has no file extension, treat as HTML page
        if (p.endsWith('/') || !path.extname(p)) {
            p = p.replace(/\/$/, '') + '/index.html';
        }

        // Sanitize path components (no traversal)
        const parts = p.split('/').filter(x => x.length > 0 && x !== '..' && x !== '.');
        if (parts.length === 0) parts.push('index.html');

        return path.join(this.outputDir, ...parts);
    }

    /**
     * Computes a relative path from one URL's local HTML file to another URL's local asset.
     */
    urlToRelativePath(fromPageUrl, toAssetUrl) {
        const fromLocal = this.urlToLocalPath(fromPageUrl);
        const toLocal = this.urlToLocalPath(toAssetUrl);
        return path.relative(path.dirname(fromLocal), toLocal).split(path.sep).join('/');
    }

    async initialize() {
        this.onProgress('Iniciando navegador...');
        this.browser = await chromium.launch({ headless: true });
        this.context = await this.browser.newContext({
            userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
            ignoreHTTPSErrors: true,
            viewport: { width: 1280, height: 900 }
        });
        this.context.setDefaultTimeout(60000);

        this.onProgress('Limpiando directorio de salida...');
        await fs.rm(this.outputDir, { recursive: true, force: true });
        await fs.mkdir(this.outputDir, { recursive: true });
        await this.screenshotManager.initialize();
    }

    async close() {
        if (this.browser) await this.browser.close();
    }

    /**
     * Downloads a single asset. If it is a CSS file, also processes its
     * internal url() and @import references to download nested assets.
     */
    async downloadAsset(url) {
        if (this.downloadedAssets.has(url)) return;
        this.downloadedAssets.add(url);

        const localPath = this.urlToLocalPath(url);
        this.onProgress(`Descargando: ${path.basename(url)}`);

        try {
            await fs.mkdir(path.dirname(localPath), { recursive: true });
            const res = await this.http.get(url, { responseType: 'arraybuffer' });

            if (!res.data || res.data.length === 0) {
                this.onProgress(`Respuesta vacía: ${url}`);
                return;
            }

            await fs.writeFile(localPath, res.data);

            // If this is a CSS file, extract and download its internal references
            const contentType = (res.headers['content-type'] || '').toLowerCase();
            const isCss = /\.css(\?.*)?$/i.test(url) || contentType.includes('text/css');
            if (isCss) {
                const cssText = Buffer.from(res.data).toString('utf8');
                await this.processCssAssets(url, cssText);
            }
        } catch (error) {
            this.onProgress(`Error descargando ${path.basename(url)}: ${error.message}`);
        }
    }

    /**
     * Scans CSS content for url() and @import references, downloads same-domain assets.
     * NOTE: We do NOT rewrite paths in the CSS file because we preserve the original
     * directory structure — relative paths in CSS already resolve correctly.
     */
    async processCssAssets(cssUrl, cssContent) {
        const promises = [];

        // Match url() references (images, fonts, other CSS)
        const urlRe = /url\(\s*['"]?([^'")\s#]+)['"]?\s*\)/g;
        let m;
        while ((m = urlRe.exec(cssContent)) !== null) {
            const ref = m[1];
            if (!ref || ref.startsWith('data:') || ref.startsWith('//')) continue;
            try {
                const abs = new URL(ref, cssUrl).href;
                const host = new URL(abs).hostname;
                if (host === this.baseUrl.hostname) {
                    promises.push(this.downloadAsset(abs));
                }
            } catch (e) { /* invalid URL, skip */ }
        }

        // Match @import statements
        const importRe = /@import\s+(?:url\(\s*['"]?([^'")\s]+)['"]?\s*\)|['"]([^'"]+)['"])/g;
        while ((m = importRe.exec(cssContent)) !== null) {
            const ref = m[1] || m[2];
            if (!ref) continue;
            try {
                const abs = new URL(ref, cssUrl).href;
                promises.push(this.downloadAsset(abs));
            } catch (e) { /* skip */ }
        }

        await Promise.all(promises);
    }

    /**
     * Processes a single page: scrolls, extracts assets, downloads them,
     * rewrites HTML with relative paths, saves to disk.
     */
    async processPage(page, pageUrl) {
        const localHtmlPath = this.urlToLocalPath(pageUrl);
        await fs.mkdir(path.dirname(localHtmlPath), { recursive: true });

        // Scroll page to trigger lazy-loaded content
        await page.evaluate(async () => {
            await new Promise(resolve => {
                let totalHeight = 0;
                const distance = 400;
                const timer = setInterval(() => {
                    window.scrollBy(0, distance);
                    totalHeight += distance;
                    if (totalHeight >= document.body.scrollHeight) {
                        clearInterval(timer);
                        setTimeout(resolve, 1500);
                    }
                }, 200);
            });
        });
        await page.waitForTimeout(2000);

        // Screenshot before processing
        await this.screenshotManager.takeScreenshotWithMetadata(page, pageUrl, {
            fullPage: true,
            backgroundCapture: true
        });

        // Extract internal links from the LIVE DOM before any HTML modification
        const internalLinks = await page.evaluate((origin) => {
            const ext = /\.(css|js|png|jpg|jpeg|gif|svg|webp|ico|pdf|zip|mp4|mp3|woff|woff2|ttf|eot|otf)$/i;
            return [...new Set(
                Array.from(document.querySelectorAll('a[href]'))
                    .map(a => { try { const u = new URL(a.href); u.hash = ''; return u.origin === origin && !ext.test(u.pathname) ? u.href : null; } catch(e) { return null; } })
                    .filter(Boolean)
            )];
        }, this.baseUrl.origin);

        const htmlContent = await page.content();
        const $ = cheerio.load(htmlContent);

        // Helper: resolve a potentially-relative href/src to absolute URL,
        // returns null if not same-domain or invalid
        const resolveSameDomain = (href) => {
            if (!href || href.startsWith('data:') || href.startsWith('blob:') || href.startsWith('#')) return null;
            try {
                const abs = new URL(href, pageUrl).href;
                const host = new URL(abs).hostname;
                return host === this.baseUrl.hostname ? abs : null;
            } catch (e) { return null; }
        };

        // --- Collect all assets that need to be downloaded ---
        const assetsToDownload = new Set();
        const collect = (href) => {
            const abs = resolveSameDomain(href);
            if (abs) assetsToDownload.add(abs);
        };

        $('link[rel="stylesheet"]').each((_, el) => collect($(el).attr('href')));
        $('link[href]').each((_, el) => collect($(el).attr('href'))); // favicons, preload, etc.
        $('script[src]').each((_, el) => collect($(el).attr('src')));
        $('img').each((_, el) => {
            collect($(el).attr('src'));
            // Parse srcset: "img-400.jpg 400w, img-800.jpg 800w"
            const srcset = $(el).attr('srcset') || '';
            srcset.split(',').forEach(part => collect(part.trim().split(/\s+/)[0]));
            collect($(el).attr('data-src'));
            collect($(el).attr('data-lazy-src'));
            collect($(el).attr('data-original'));
        });
        $('source').each((_, el) => {
            collect($(el).attr('src'));
            const srcset = $(el).attr('srcset') || '';
            srcset.split(',').forEach(part => collect(part.trim().split(/\s+/)[0]));
        });
        $('video').each((_, el) => {
            collect($(el).attr('poster'));
            collect($(el).attr('src'));
        });
        $('audio').each((_, el) => collect($(el).attr('src')));
        // Inline style background images
        $('[style]').each((_, el) => {
            const style = $(el).attr('style') || '';
            const re = /url\(\s*['"]?([^'")\s]+)['"]?\s*\)/g;
            let mm;
            while ((mm = re.exec(style)) !== null) collect(mm[1]);
        });

        this.onProgress(`Descargando ${assetsToDownload.size} assets de ${pageUrl}`);

        // Download all assets in parallel
        await Promise.all([...assetsToDownload].map(u => this.downloadAsset(u)));

        // --- Rewrite HTML attributes with correct relative paths ---
        const makeRel = (href) => {
            const abs = resolveSameDomain(href);
            if (!abs) return href;
            return this.urlToRelativePath(pageUrl, abs);
        };

        $('link[rel="stylesheet"]').each((_, el) => {
            const h = $(el).attr('href');
            if (h) $(el).attr('href', makeRel(h));
        });
        $('link[href]').each((_, el) => {
            const h = $(el).attr('href');
            if (h && !$(el).is('[rel="stylesheet"]')) {
                const r = makeRel(h);
                if (r !== h) $(el).attr('href', r);
            }
        });
        $('script[src]').each((_, el) => {
            const s = $(el).attr('src');
            if (s) $(el).attr('src', makeRel(s));
        });
        $('img').each((_, el) => {
            const src = $(el).attr('src');
            if (src) $(el).attr('src', makeRel(src));

            const srcset = $(el).attr('srcset');
            if (srcset) {
                const newSrcset = srcset.split(',').map(part => {
                    const [u, ...rest] = part.trim().split(/\s+/);
                    return [makeRel(u), ...rest].join(' ');
                }).join(', ');
                $(el).attr('srcset', newSrcset);
            }

            const dataSrc = $(el).attr('data-src');
            if (dataSrc) $(el).attr('data-src', makeRel(dataSrc));
            const lazyS = $(el).attr('data-lazy-src');
            if (lazyS) $(el).attr('data-lazy-src', makeRel(lazyS));
            const orig = $(el).attr('data-original');
            if (orig) $(el).attr('data-original', makeRel(orig));
        });
        $('source').each((_, el) => {
            const src = $(el).attr('src');
            if (src) $(el).attr('src', makeRel(src));
            const srcset = $(el).attr('srcset');
            if (srcset) {
                const newSrcset = srcset.split(',').map(part => {
                    const [u, ...rest] = part.trim().split(/\s+/);
                    return [makeRel(u), ...rest].join(' ');
                }).join(', ');
                $(el).attr('srcset', newSrcset);
            }
        });
        $('video').each((_, el) => {
            const poster = $(el).attr('poster');
            if (poster) $(el).attr('poster', makeRel(poster));
            const src = $(el).attr('src');
            if (src) $(el).attr('src', makeRel(src));
        });
        $('audio').each((_, el) => {
            const src = $(el).attr('src');
            if (src) $(el).attr('src', makeRel(src));
        });
        $('[style]').each((_, el) => {
            const style = $(el).attr('style') || '';
            const newStyle = style.replace(
                /url\(\s*['"]?([^'")\s]+)['"]?\s*\)/g,
                (match, u) => `url('${makeRel(u)}')`
            );
            if (newStyle !== style) $(el).attr('style', newStyle);
        });

        await fs.writeFile(localHtmlPath, $.html(), 'utf8');
        this.onProgress(`Página guardada: ${pageUrl}`);

        return internalLinks;
    }

    async crawl() {
        const queue = [this.baseUrl.href];
        const visited = new Set();
        const page = await this.context.newPage();

        while (queue.length > 0) {
            const url = queue.shift();
            if (!url) continue;

            let cleanUrl;
            try {
                const u = new URL(url);
                u.hash = '';
                cleanUrl = u.href;
            } catch (e) { continue; }

            if (visited.has(cleanUrl)) continue;
            visited.add(cleanUrl);

            this.onProgress(`Procesando: ${cleanUrl}`);
            try {
                await page.goto(cleanUrl, { waitUntil: 'networkidle', timeout: 45000 });
                const newLinks = await this.processPage(page, cleanUrl);
                this.onProgress(`${newLinks.length} enlaces encontrados en ${cleanUrl}`);

                for (const link of newLinks) {
                    if (!visited.has(link) && !queue.includes(link)) {
                        queue.push(link);
                    }
                }
            } catch (error) {
                this.onProgress(`Error en ${cleanUrl}: ${error.message}`);
            }
        }

        this.onProgress(`Crawling completado. ${visited.size} páginas procesadas.`);
        await page.close();

        this.onProgress('Generando reporte de capturas...');
        await this.screenshotManager.createScreenshotReport();
        await this.screenshotManager.createHTMLGallery();
        this.onProgress('¡Proceso completado exitosamente!');
    }
}

module.exports = { PageCollector };
