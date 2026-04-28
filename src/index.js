const express = require('express');
const path = require('path');
const { PageCollector } = require('./pageCollector');
const { ScreenshotManager } = require('./screenshotManager');
const { ImageFixer } = require('./imageFixer');

const app = express();
const PORT = process.env.PORT || 3000;

// Global state for progress tracking
let scrapeProgress = {
    status: 'idle',
    log: [],
    lastUpdate: null,
    lastSite: null
};

// Manejar errores no capturados
process.on('unhandledRejection', (error) => {
    console.error('Error no manejado:', error);
});

// Página principal
app.get('/', (req, res) => {
    const html = `<!DOCTYPE html>
<html lang="es">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>WebScrap</title>
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Unbounded:wght@700;900&family=DM+Sans:opsz,wght@9..40,300;9..40,400;9..40,500;9..40,600&family=JetBrains+Mono:wght@400;500&display=swap" rel="stylesheet">
    <style>
        :root {
            --bg:           #f1f5f9;
            --surface:      #ffffff;
            --surface-2:    #f8fafc;
            --border:       #e2e8f0;
            --border-focus: rgba(37,99,235,.35);
            --accent:       #2563eb;
            --accent-glow:  rgba(37,99,235,.18);
            --accent-dim:   rgba(37,99,235,.07);
            --text:         #0f172a;
            --text-2:       #64748b;
            --text-3:       #94a3b8;
            --red:          #ef4444;
            --red-dim:      rgba(239,68,68,.08);
            --green-dim:    rgba(34,197,94,.1);
            --term-bg:      #0f1117;
            --term-border:  #1e2a3e;
            --term-text:    #6ee7b7;
            --sans:         'DM Sans', sans-serif;
            --mono:         'JetBrains Mono', monospace;
            --display:      'Unbounded', sans-serif;
            --ease-out:     cubic-bezier(0.23, 1, 0.32, 1);
            --ease-in-out:  cubic-bezier(0.77, 0, 0.175, 1);
        }

        *, *::before, *::after { margin: 0; padding: 0; box-sizing: border-box; }

        html { background: var(--bg); }

        body {
            font-family: var(--sans);
            background: var(--bg);
            color: var(--text);
            min-height: 100vh;
            overflow-x: hidden;
        }

        /* Subtle grid overlay */
        body::after {
            content: '';
            position: fixed;
            inset: 0;
            background-image:
                linear-gradient(rgba(37,99,235,.04) 1px, transparent 1px),
                linear-gradient(90deg, rgba(37,99,235,.04) 1px, transparent 1px);
            background-size: 36px 36px;
            pointer-events: none;
            z-index: 0;
        }

        /* Ambient top glow */
        body::before {
            content: '';
            position: fixed;
            top: -140px;
            left: 50%;
            transform: translateX(-50%);
            width: 700px;
            height: 340px;
            background: radial-gradient(ellipse, rgba(37,99,235,.07) 0%, transparent 70%);
            pointer-events: none;
            z-index: 0;
        }

        .app {
            position: relative;
            z-index: 1;
            max-width: 860px;
            margin: 0 auto;
            padding: 56px 24px 96px;
        }

        /* ── Header ── */
        .header {
            margin-bottom: 52px;
            opacity: 0;
            transform: translateY(18px);
            animation: fade-up 560ms var(--ease-out) forwards;
        }

        .badge {
            display: inline-flex;
            align-items: center;
            gap: 8px;
            padding: 4px 11px;
            background: var(--accent-dim);
            border: 1px solid rgba(37,99,235,.18);
            border-radius: 4px;
            font-family: var(--mono);
            font-size: 10px;
            color: var(--accent);
            letter-spacing: .1em;
            text-transform: uppercase;
            margin-bottom: 22px;
        }

        .badge-dot {
            width: 6px;
            height: 6px;
            border-radius: 50%;
            background: var(--accent);
            animation: blink-dot 2.4s ease infinite;
        }

        @keyframes blink-dot {
            0%,100% { opacity: 1; }
            50%      { opacity: .25; }
        }

        h1 {
            font-family: var(--display);
            font-size: clamp(30px, 5.5vw, 52px);
            font-weight: 900;
            line-height: 1.08;
            letter-spacing: -.025em;
            color: var(--text);
            margin-bottom: 14px;
        }

        h1 em {
            font-style: normal;
            color: var(--accent);
        }

        .header-sub {
            font-size: 15px;
            font-weight: 300;
            color: var(--text-2);
            line-height: 1.65;
            max-width: 480px;
        }

        /* ── Cards ── */
        .card {
            background: var(--surface);
            border: 1px solid var(--border);
            border-radius: 14px;
            padding: 28px 28px 24px;
            margin-bottom: 14px;
            opacity: 0;
            transform: translateY(18px);
            animation: fade-up 560ms var(--ease-out) forwards;
            box-shadow: 0 1px 3px rgba(15,23,42,.06), 0 4px 16px rgba(15,23,42,.04);
        }

        .card:nth-child(2) { animation-delay: 70ms; }
        .card:nth-child(3) { animation-delay: 140ms; }
        .card:nth-child(4) { animation-delay: 210ms; }
        .card:nth-child(5) { animation-delay: 280ms; }

        @keyframes fade-up {
            to { opacity: 1; transform: translateY(0); }
        }

        .card-label {
            display: flex;
            align-items: center;
            gap: 10px;
            font-family: var(--mono);
            font-size: 10px;
            color: var(--text-3);
            letter-spacing: .12em;
            text-transform: uppercase;
            margin-bottom: 18px;
        }

        .card-label::before {
            content: '';
            display: block;
            width: 18px;
            height: 1px;
            background: var(--text-3);
            flex-shrink: 0;
        }

        /* ── Input + Row ── */
        .input-row {
            display: flex;
            gap: 10px;
            align-items: stretch;
        }

        .url-input {
            flex: 1;
            min-width: 0;
            background: var(--bg);
            border: 1px solid var(--border);
            border-radius: 9px;
            padding: 12px 16px;
            font-family: var(--mono);
            font-size: 13px;
            color: var(--text);
            outline: none;
            transition:
                border-color 180ms ease,
                box-shadow 180ms ease;
        }

        .url-input::placeholder { color: var(--text-3); }

        .url-input:focus {
            border-color: var(--border-focus);
            box-shadow: 0 0 0 3px var(--accent-dim);
        }

        /* ── Buttons ── */
        .btn {
            flex-shrink: 0;
            padding: 12px 22px;
            border: none;
            border-radius: 9px;
            font-family: var(--sans);
            font-size: 13px;
            font-weight: 600;
            letter-spacing: .01em;
            cursor: pointer;
            transition:
                transform 150ms var(--ease-out),
                box-shadow 150ms var(--ease-out),
                background 150ms ease,
                border-color 150ms ease,
                color 150ms ease;
        }

        .btn:active { transform: scale(0.97); }

        .btn-primary {
            background: var(--accent);
            color: #081a0e;
        }

        .btn-primary:disabled {
            background: var(--text-3);
            color: var(--surface);
            cursor: not-allowed;
        }

        .btn-primary:disabled:active { transform: none; }

        .btn-ghost {
            background: var(--surface-2);
            color: var(--text-2);
            border: 1px solid var(--border);
        }

        @media (hover: hover) and (pointer: fine) {
            .btn-primary:not(:disabled):hover {
                box-shadow: 0 0 22px var(--accent-glow);
            }
            .btn-ghost:hover {
                border-color: var(--border-focus);
                color: var(--accent);
            }
        }

        /* ── Status row ── */
        .status-row {
            display: flex;
            align-items: center;
            gap: 8px;
            margin-top: 13px;
            font-family: var(--mono);
            font-size: 11px;
            color: var(--text-3);
        }

        .status-dot {
            width: 6px;
            height: 6px;
            border-radius: 50%;
            background: var(--text-3);
            transition: background 300ms ease, box-shadow 300ms ease;
            flex-shrink: 0;
        }

        .status-dot.running {
            background: var(--accent);
            box-shadow: 0 0 8px var(--accent);
            animation: pulse-dot 1.6s ease infinite;
        }

        @keyframes pulse-dot {
            0%,100% { opacity: 1; box-shadow: 0 0 6px var(--accent); }
            50%      { opacity: .6; box-shadow: 0 0 14px var(--accent); }
        }

        /* ── Result messages ── */
        .msg {
            margin-top: 13px;
            padding: 11px 15px;
            border-radius: 8px;
            font-size: 13px;
            line-height: 1.55;
            animation: fade-up 220ms var(--ease-out) both;
        }

        .msg a { color: var(--accent); font-weight: 600; text-decoration: none; }

        .msg-ok {
            background: var(--green-dim);
            border: 1px solid rgba(74,222,128,.2);
            color: #86efac;
        }

        .msg-err {
            background: var(--red-dim);
            border: 1px solid rgba(248,113,113,.2);
            color: #fca5a5;
        }

        /* ── Terminal ── */
        .terminal {
            background: var(--term-bg);
            border: 1px solid var(--term-border);
            border-radius: 10px;
            overflow: hidden;
        }

        .term-bar {
            display: flex;
            align-items: center;
            gap: 6px;
            padding: 9px 14px;
            background: #161b27;
            border-bottom: 1px solid var(--term-border);
        }

        .term-circle {
            width: 10px;
            height: 10px;
            border-radius: 50%;
            flex-shrink: 0;
        }

        .term-circle:nth-child(1) { background: #ff5f57; }
        .term-circle:nth-child(2) { background: #febc2e; }
        .term-circle:nth-child(3) { background: #28c840; }

        .term-title {
            flex: 1;
            text-align: center;
            font-family: var(--mono);
            font-size: 11px;
            color: #3d4f6e;
            margin-left: -46px;
        }

        #progress {
            padding: 16px 20px;
            font-family: var(--mono);
            font-size: 12px;
            line-height: 1.85;
            color: var(--term-text);
            min-height: 110px;
            max-height: 300px;
            overflow-y: auto;
            white-space: pre-wrap;
            word-break: break-all;
            scrollbar-width: thin;
            scrollbar-color: #1e2a3e transparent;
        }

        #progress:empty::after {
            content: '> esperando instrucciones_';
            color: #3d4f6e;
            animation: cursor-blink 1.1s step-end infinite;
        }

        @keyframes cursor-blink {
            0%,100% { opacity: 1; }
            50%      { opacity: 0; }
        }

        /* ── Quick links grid ── */
        .links-grid {
            display: grid;
            grid-template-columns: repeat(auto-fill, minmax(170px, 1fr));
            gap: 10px;
        }

        .link-card {
            background: var(--surface-2);
            border: 1px solid var(--border);
            border-radius: 10px;
            padding: 16px;
            text-decoration: none;
            cursor: pointer;
            display: block;
            transition:
                border-color 180ms ease,
                transform 200ms var(--ease-out),
                background 180ms ease,
                box-shadow 180ms ease;
        }

        .link-card:active { transform: scale(0.98); }

        @media (hover: hover) and (pointer: fine) {
            .link-card:hover {
                border-color: rgba(37,99,235,.3);
                background: var(--accent-dim);
                transform: translateY(-3px);
                box-shadow: 0 4px 14px rgba(37,99,235,.1);
            }
        }

        .link-icon {
            font-size: 22px;
            margin-bottom: 10px;
            display: block;
        }

        .link-name {
            font-size: 12px;
            font-weight: 600;
            color: var(--text);
            display: block;
            margin-bottom: 2px;
        }

        .link-hint {
            font-size: 11px;
            color: var(--text-2);
            display: block;
            font-family: var(--mono);
        }

        /* ── Scrollbar ── */
        ::-webkit-scrollbar       { width: 4px; }
        ::-webkit-scrollbar-track { background: transparent; }
        ::-webkit-scrollbar-thumb { background: #cbd5e1; border-radius: 2px; }

        /* ── Responsive ── */
        @media (max-width: 480px) {
            .app { padding: 36px 16px 72px; }
            .card { padding: 22px 18px 18px; }
            .input-row { flex-direction: column; }
            .btn { width: 100%; }
        }
    </style>
</head>
<body>
<div class="app">

    <header class="header">
        <div class="badge">
            <span class="badge-dot"></span>
            WebScrap v1.0
        </div>
        <h1>Clona cualquier<br><em>sitio web.</em></h1>
        <p class="header-sub">Extrae, descarga y replica sitios web completos con capturas de pantalla automáticas.</p>
    </header>

    <div class="card">
        <div class="card-label">01 &mdash; Scraping completo</div>
        <div class="input-row">
            <input type="url" id="targetUrl" class="url-input" placeholder="https://ejemplo.com" required>
            <button id="startButton" class="btn btn-primary" onclick="startScraping()">Iniciar</button>
        </div>
        <div class="status-row">
            <span class="status-dot" id="statusDot"></span>
            <span id="statusText">inactivo</span>
        </div>
        <div id="result"></div>
    </div>

    <div class="card">
        <div class="card-label">02 &mdash; Captura manual</div>
        <div class="input-row">
            <input type="url" id="manualUrl" class="url-input" placeholder="https://ejemplo.com">
            <button class="btn btn-ghost" onclick="takeManualScreenshot()">Capturar</button>
        </div>
        <div id="manualResult"></div>
    </div>

    <div class="card">
        <div class="card-label">03 &mdash; Log en tiempo real</div>
        <div class="terminal">
            <div class="term-bar">
                <div class="term-circle"></div>
                <div class="term-circle"></div>
                <div class="term-circle"></div>
                <span class="term-title">scraper.log</span>
            </div>
            <pre id="progress"></pre>
        </div>
    </div>

    <div class="card">
        <div class="card-label">04 &mdash; Accesos rápidos</div>
        <div class="links-grid">
            <a id="linkSitio" href="#" target="_blank" class="link-card">
                <span class="link-icon">&#127760;</span>
                <span class="link-name">Sitio clonado</span>
                <span class="link-hint" id="hintSitio">sin scraping aún</span>
            </a>
            <a id="linkGaleria" href="#" target="_blank" class="link-card">
                <span class="link-icon">&#128247;</span>
                <span class="link-name">Galería</span>
                <span class="link-hint" id="hintGaleria">sin scraping aún</span>
            </a>
            <a id="linkReporte" href="#" target="_blank" class="link-card">
                <span class="link-icon">&#128203;</span>
                <span class="link-name">Reporte JSON</span>
                <span class="link-hint" id="hintReporte">Metadata</span>
            </a>
            <a href="#" onclick="abrirCarpeta(); return false;" class="link-card">
                <span class="link-icon">&#128193;</span>
                <span class="link-name">Abrir carpeta</span>
                <span class="link-hint">scrap-result/</span>
            </a>
        </div>
    </div>

</div>

<script>
    let progressInterval;

    function actualizarLinks(siteName) {
        if (!siteName) return;
        document.getElementById('linkSitio').href   = '/site/' + siteName + '/index.html';
        document.getElementById('hintSitio').textContent = siteName;
        document.getElementById('linkGaleria').href  = '/site/' + siteName + '/screenshots/gallery.html';
        document.getElementById('hintGaleria').textContent = siteName;
        document.getElementById('linkReporte').href  = '/site/' + siteName + '/screenshots/screenshot_report.json';
        document.getElementById('hintReporte').textContent = siteName;
    }

    // Al cargar la página, restaurar links del último scraping
    (async () => {
        try {
            const res  = await fetch('/progress');
            const data = await res.json();
            if (data.lastSite) actualizarLinks(data.lastSite);
        } catch(e) {}
    })();

    async function fetchProgress() {
        try {
            const res = await fetch('/progress');
            const data = await res.json();
            const el = document.getElementById('progress');
            el.textContent = data.log.join('\\n');
            el.scrollTop = el.scrollHeight;
        } catch (e) {
            console.error('Error fetching progress:', e);
        }
    }

    async function startScraping() {
        const btn      = document.getElementById('startButton');
        const result   = document.getElementById('result');
        const dot      = document.getElementById('statusDot');
        const status   = document.getElementById('statusText');
        const progress = document.getElementById('progress');
        const url      = document.getElementById('targetUrl').value.trim();

        if (!url) {
            result.innerHTML = '<div class="msg msg-err">Por favor ingresa una URL válida.</div>';
            return;
        }
        try { new URL(url); } catch (e) {
            result.innerHTML = '<div class="msg msg-err">URL inválida. Ejemplo: https://ejemplo.com</div>';
            return;
        }

        btn.disabled = true;
        dot.classList.add('running');
        status.textContent = 'procesando...';
        result.innerHTML = '<div class="msg msg-ok">Proceso iniciado. Esto puede tardar varios minutos.</div>';
        progress.textContent = '';
        progressInterval = setInterval(fetchProgress, 1000);

        try {
            const res  = await fetch('/scrape?url=' + encodeURIComponent(url));
            const data = await res.json();
            if (data.success) {
                actualizarLinks(data.siteName);
                result.innerHTML = '<div class="msg msg-ok">Scraping completado — guardado en <strong>' + data.siteName + '</strong>. <a href="/site/' + data.siteName + '/index.html" target="_blank">Ver sitio &rarr;</a></div>';
            } else {
                throw new Error(data.error || 'Error desconocido');
            }
        } catch (e) {
            result.innerHTML = '<div class="msg msg-err">Error: ' + e.message + '</div>';
        } finally {
            btn.disabled = false;
            dot.classList.remove('running');
            status.textContent = 'inactivo';
            clearInterval(progressInterval);
            await fetchProgress();
        }
    }

    async function fixImages() {
        const result = document.getElementById('result');
        result.innerHTML = '<div class="msg msg-ok">Corrigiendo rutas de imágenes...</div>';
        try {
            const res  = await fetch('/fix-images');
            const data = await res.json();
            if (data.success) {
                result.innerHTML = '<div class="msg msg-ok">' +
                    data.result.fixedImages + ' de ' + data.result.totalImages +
                    ' imágenes corregidas.</div>';
            } else {
                throw new Error(data.error || 'Error desconocido');
            }
        } catch (e) {
            result.innerHTML = '<div class="msg msg-err">Error: ' + e.message + '</div>';
        }
    }

    async function abrirCarpeta() {
        try {
            const res = await fetch('/open-folder');
            const data = await res.json();
            if (!data.success) throw new Error(data.error);
        } catch (e) {
            alert('No se pudo abrir la carpeta: ' + e.message);
        }
    }

    async function takeManualScreenshot() {
        const result = document.getElementById('manualResult');
        const url    = document.getElementById('manualUrl').value.trim();
        if (!url) {
            result.innerHTML = '<div class="msg msg-err">Por favor ingresa una URL válida.</div>';
            return;
        }
        result.innerHTML = '<div class="msg msg-ok">Tomando captura...</div>';
        try {
            const res  = await fetch('/screenshot?url=' + encodeURIComponent(url));
            const data = await res.json();
            if (data.success) {
                result.innerHTML = '<div class="msg msg-ok">Guardada: ' + data.screenshot.filename +
                    ' — <a href="/screenshots/gallery.html" target="_blank">Ver galería &rarr;</a></div>';
            } else {
                throw new Error(data.error || 'Error desconocido');
            }
        } catch (e) {
            result.innerHTML = '<div class="msg msg-err">Error: ' + e.message + '</div>';
        }
    }
</script>
</body>
</html>`;

    res.send(html);
});

// Endpoint to get progress
app.get('/progress', (req, res) => {
    res.json(scrapeProgress);
});

// Servir archivos estáticos del sitio clonado
app.use('/site', express.static(path.join(__dirname, '../scrap-result')));
app.use('/screenshots', express.static(path.join(__dirname, '../scrap-result/screenshots')));
app.use(express.json());

// Ruta para iniciar el scraping
app.get('/scrape', async (req, res) => {
    const { url } = req.query;

    if (!url) {
        return res.status(400).json({ error: 'URL parameter is required' });
    }

    try {
        new URL(url);
    } catch (e) {
        return res.status(400).json({ error: 'Invalid URL format' });
    }

    if (scrapeProgress.status === 'running') {
        return res.status(400).json({ error: 'Scraping process is already running.' });
    }

    scrapeProgress.status = 'running';
    scrapeProgress.log = ['Starting scrape...'];
    scrapeProgress.lastUpdate = Date.now();

    const onProgress = (message) => {
        console.log(message);
        scrapeProgress.log.push(message);
        scrapeProgress.lastUpdate = Date.now();
    };

    const collector = new PageCollector(url, onProgress);

    try {
        await collector.initialize();
        await collector.crawl();

        onProgress('Scraping completed successfully.');
        scrapeProgress.lastSite = collector.siteName;
        res.json({
            success: true,
            message: 'Sitio web clonado exitosamente',
            siteName: collector.siteName
        });

    } catch (error) {
        console.error('Error durante el scraping:', error);
        onProgress(`Error during scraping: ${error.message}`);
        res.status(500).json({
            success: false,
            error: error.message || 'Error desconocido durante el scraping'
        });
    } finally {
        await collector.close();
        scrapeProgress.status = 'idle';
        onProgress('Process finished.');
    }
});

// Endpoint para corregir imágenes
app.get('/fix-images', async (req, res) => {
    try {
        const outputDir = path.join(__dirname, '../scrap-result');
        const imageFixer = new ImageFixer(outputDir, (message) => {
            console.log(message);
        });

        const result = await imageFixer.fixAllImages();
        const verification = await imageFixer.verifyImageFiles();

        res.json({
            success: true,
            message: 'Corrección de imágenes completada',
            result: result,
            verification: verification
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

// Endpoint para abrir la carpeta del sitio clonado en el Explorador de Windows
app.get('/open-folder', (req, res) => {
    const { exec } = require('child_process');
    const siteName = scrapeProgress.lastSite;
    const folderPath = siteName
        ? path.join(__dirname, '../scrap-result', siteName)
        : path.join(__dirname, '../scrap-result');
    exec(`explorer "${folderPath.replace(/\//g, '\\')}"`, (error) => {
        if (error) {
            return res.status(500).json({ success: false, error: error.message });
        }
        res.json({ success: true, folder: folderPath });
    });
});

// Endpoint para captura de pantalla manual
app.get('/screenshot', async (req, res) => {
    const { url } = req.query;

    if (!url) {
        return res.status(400).json({ error: 'URL parameter is required' });
    }

    try {
        const { chromium } = require('playwright');

        const outputDir = path.join(__dirname, '../scrap-result');
        const screenshotManager = new ScreenshotManager(outputDir, console.log);
        await screenshotManager.initialize();

        const browser = await chromium.launch({ headless: true });
        const context = await browser.newContext({
            userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36',
            ignoreHTTPSErrors: true,
        });

        const page = await context.newPage();
        await page.goto(url, { waitUntil: 'networkidle' });

        const screenshot = await screenshotManager.takeScreenshotWithMetadata(page, url, {
            manual: true,
            requestedAt: new Date().toISOString()
        });

        await browser.close();

        if (screenshot) {
            res.json({
                success: true,
                screenshot: {
                    filename: screenshot.filename,
                    path: screenshot.path,
                    url: screenshot.url,
                    timestamp: screenshot.timestamp
                },
                galleryUrl: '/screenshots/gallery.html'
            });
        } else {
            res.status(500).json({ error: 'Failed to take screenshot' });
        }

    } catch (error) {
        console.error('Error taking screenshot:', error);
        res.status(500).json({ error: error.message });
    }
});

app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});
