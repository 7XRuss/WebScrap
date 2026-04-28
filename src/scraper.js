
const fs = require('fs');
const path = require('path');
const axios = require('axios');
const { chromium } = require('playwright');
const cheerio = require('cheerio');

const BASE_URL = 'https://www.manadigital.com.ar';
const OUTPUT_DIR = path.join(__dirname, '..', 'output');
const ASSETS_DIR = path.join(OUTPUT_DIR, 'assets');

function ensureDir(dir) {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

function toLocalAsset(url) {
    const u = new URL(url);
    return path.join('assets', u.pathname.replace(/^\//, ''));
}

async function downloadAsset(url, localPath) {
    try {
        ensureDir(path.dirname(localPath));
        const response = await axios.get(url, { responseType: 'arraybuffer' });
        fs.writeFileSync(localPath, response.data);
    } catch (err) {
        // Silenciar errores de recursos faltantes
    }
}

async function scrapePage(page, url, visited) {
    await page.goto(url, { waitUntil: 'networkidle' });
    // Scroll para cargar imágenes lazy
    await page.evaluate(async () => {
        await new Promise(resolve => {
            let totalHeight = 0;
            const distance = 100;
            const timer = setInterval(() => {
                window.scrollBy(0, distance);
                totalHeight += distance;
                if (totalHeight >= document.body.scrollHeight) {
                    clearInterval(timer);
                    resolve();
                }
            }, 100);
        });
    });

    // Extraer recursos
    const html = await page.content();
    const $ = cheerio.load(html);

    // Descargar imágenes, CSS y JS
    const assetUrls = new Set();
    $('img[src],link[rel="stylesheet"][href],script[src]').each((_, el) => {
        const attr = el.name === 'link' ? 'href' : 'src';
        let assetUrl = $(el).attr(attr);
        if (assetUrl && !assetUrl.startsWith('data:')) {
            if (assetUrl.startsWith('/')) assetUrl = BASE_URL + assetUrl;
            if (assetUrl.startsWith(BASE_URL)) assetUrls.add(assetUrl);
        }
    });

    for (const assetUrl of assetUrls) {
        const localAssetPath = path.join(OUTPUT_DIR, toLocalAsset(assetUrl));
        await downloadAsset(assetUrl, localAssetPath);
    }

    // Reescribir rutas en el HTML
    $('img[src],link[rel="stylesheet"][href],script[src]').each((_, el) => {
        const attr = el.name === 'link' ? 'href' : 'src';
        let assetUrl = $(el).attr(attr);
        if (assetUrl && assetUrl.startsWith('/')) {
            $(el).attr(attr, toLocalAsset(BASE_URL + assetUrl));
        } else if (assetUrl && assetUrl.startsWith(BASE_URL)) {
            $(el).attr(attr, toLocalAsset(assetUrl));
        }
    });

    // Guardar HTML
    let filename = url === BASE_URL ? 'index.html' : url.replace(BASE_URL, '').replace(/^\//, '').replace(/\/$/, '') + '.html';
    filename = filename === '' ? 'index.html' : filename;
    const filePath = path.join(OUTPUT_DIR, filename);
    ensureDir(path.dirname(filePath));
    fs.writeFileSync(filePath, $.html());

    // Encontrar enlaces internos y seguirlos
    const links = [];
    $('a[href]').each((_, el) => {
        let href = $(el).attr('href');
        if (href && href.startsWith('/')) {
            const absUrl = BASE_URL + href;
            if (!visited.has(absUrl) && absUrl.startsWith(BASE_URL)) {
                links.push(absUrl);
            }
        }
    });

    return links;
}

async function scrapeSite() {
    ensureDir(OUTPUT_DIR);
    ensureDir(ASSETS_DIR);

    const browser = await chromium.launch();
    const page = await browser.newPage();
    const visited = new Set();
    const toVisit = [BASE_URL];

    while (toVisit.length > 0) {
        const url = toVisit.shift();
        if (visited.has(url)) continue;
        visited.add(url);
        try {
            const newLinks = await scrapePage(page, url, visited);
            for (const link of newLinks) {
                if (!visited.has(link) && !toVisit.includes(link)) {
                    toVisit.push(link);
                }
            }
        } catch (err) {
            // Silenciar errores de páginas individuales
        }
    }

    await browser.close();
}

module.exports = { scrapeSite };
