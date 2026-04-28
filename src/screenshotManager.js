const fs = require('fs').promises;
const path = require('path');

class ScreenshotManager {
    constructor(outputDir, onProgress = () => {}) {
        this.screenshotsDir = path.join(outputDir, 'screenshots');
        this.onProgress = onProgress;
        this.screenshotCount = 0;
    }

    async initialize() {
        this.onProgress('Inicializando directorio de capturas de pantalla...');
        await fs.mkdir(this.screenshotsDir, { recursive: true });
    }

    async takeScreenshot(page, url, options = {}) {
        try {
            const urlObj = new URL(url);
            let filename = urlObj.pathname.replace(/\//g, '_').replace(/^_/, '') || 'home';
            filename = filename.replace(/[^a-zA-Z0-9_-]/g, '_');
            
            // Agregar timestamp para evitar conflictos
            const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
            const screenshotPath = path.join(this.screenshotsDir, `${filename}_${timestamp}.png`);
            
            this.onProgress(`Tomando captura de pantalla: ${url}`);
            
            // Configuración de la captura
            const screenshotOptions = {
                fullPage: options.fullPage !== false, // Por defecto captura página completa
                type: 'png',
                ...options
            };

            // Remover quality si es PNG
            if (screenshotOptions.type === 'png' && screenshotOptions.quality) {
                delete screenshotOptions.quality;
            }

            // Tomar la captura
            await page.screenshot({
                path: screenshotPath,
                ...screenshotOptions
            });

            this.screenshotCount++;
            this.onProgress(`Captura guardada: ${screenshotPath} (${this.screenshotCount} total)`);
            
            return {
                path: screenshotPath,
                url: url,
                timestamp: new Date().toISOString(),
                filename: path.basename(screenshotPath)
            };

        } catch (error) {
            this.onProgress(`Error al tomar captura de ${url}: ${error.message}`);
            return null;
        }
    }

    async takeScreenshotWithMetadata(page, url, metadata = {}) {
        const screenshot = await this.takeScreenshot(page, url);
        if (screenshot) {
            // Guardar metadata junto con la captura
            const metadataPath = screenshot.path.replace('.png', '.json');
            const fullMetadata = {
                ...screenshot,
                ...metadata,
                pageTitle: await page.title(),
                pageUrl: url,
                viewport: await page.viewportSize(),
                userAgent: await page.evaluate(() => navigator.userAgent)
            };
            
            await fs.writeFile(metadataPath, JSON.stringify(fullMetadata, null, 2));
            this.onProgress(`Metadata guardada: ${metadataPath}`);
        }
        return screenshot;
    }

    async createScreenshotReport() {
        try {
            const screenshots = await fs.readdir(this.screenshotsDir);
            const pngFiles = screenshots.filter(file => file.endsWith('.png'));
            
            const report = {
                totalScreenshots: pngFiles.length,
                screenshots: [],
                generatedAt: new Date().toISOString()
            };

            for (const file of pngFiles) {
                const metadataFile = file.replace('.png', '.json');
                const metadataPath = path.join(this.screenshotsDir, metadataFile);
                
                try {
                    const metadata = JSON.parse(await fs.readFile(metadataPath, 'utf8'));
                    report.screenshots.push({
                        filename: file,
                        url: metadata.pageUrl,
                        title: metadata.pageTitle,
                        timestamp: metadata.timestamp
                    });
                } catch (error) {
                    report.screenshots.push({
                        filename: file,
                        url: 'Unknown',
                        title: 'Unknown',
                        timestamp: 'Unknown'
                    });
                }
            }

            const reportPath = path.join(this.screenshotsDir, 'screenshot_report.json');
            await fs.writeFile(reportPath, JSON.stringify(report, null, 2));
            
            this.onProgress(`Reporte de capturas generado: ${reportPath}`);
            return report;

        } catch (error) {
            this.onProgress(`Error al generar reporte: ${error.message}`);
            return null;
        }
    }

    async createHTMLGallery() {
        try {
            const report = await this.createScreenshotReport();
            if (!report) return null;

            let htmlContent = `
<!DOCTYPE html>
<html lang="es">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Galería de Capturas - Mana Digital Scraper</title>
    <style>
        body {
            font-family: Arial, sans-serif;
            margin: 0;
            padding: 20px;
            background-color: #f5f5f5;
        }
        .header {
            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
            color: white;
            padding: 20px;
            border-radius: 10px;
            margin-bottom: 30px;
            text-align: center;
        }
        .stats {
            background: white;
            padding: 15px;
            border-radius: 8px;
            margin-bottom: 20px;
            box-shadow: 0 2px 4px rgba(0,0,0,0.1);
        }
        .gallery {
            display: grid;
            grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
            gap: 20px;
        }
        .screenshot-item {
            background: white;
            border-radius: 8px;
            overflow: hidden;
            box-shadow: 0 2px 8px rgba(0,0,0,0.1);
            transition: transform 0.2s;
        }
        .screenshot-item:hover {
            transform: translateY(-2px);
            box-shadow: 0 4px 12px rgba(0,0,0,0.15);
        }
        .screenshot-item img {
            width: 100%;
            height: 200px;
            object-fit: cover;
            border-bottom: 1px solid #eee;
        }
        .screenshot-info {
            padding: 15px;
        }
        .screenshot-title {
            font-weight: bold;
            margin-bottom: 8px;
            color: #333;
        }
        .screenshot-url {
            color: #666;
            font-size: 0.9em;
            margin-bottom: 5px;
            word-break: break-all;
        }
        .screenshot-time {
            color: #999;
            font-size: 0.8em;
        }
        .modal {
            display: none;
            position: fixed;
            z-index: 1000;
            left: 0;
            top: 0;
            width: 100%;
            height: 100%;
            background-color: rgba(0,0,0,0.9);
        }
        .modal-content {
            margin: auto;
            display: block;
            max-width: 90%;
            max-height: 90%;
            margin-top: 5%;
        }
        .close {
            position: absolute;
            top: 15px;
            right: 35px;
            color: #f1f1f1;
            font-size: 40px;
            font-weight: bold;
            cursor: pointer;
        }
    </style>
</head>
<body>
    <div class="header">
        <h1>📸 Galería de Capturas de Pantalla</h1>
        <p>Mana Digital Web Scraper - ${new Date().toLocaleDateString('es-ES')}</p>
    </div>

    <div class="stats">
        <h3>📊 Estadísticas</h3>
        <p><strong>Total de capturas:</strong> ${report.totalScreenshots}</p>
        <p><strong>Generado el:</strong> ${new Date(report.generatedAt).toLocaleString('es-ES')}</p>
    </div>

    <div class="gallery">
`;

            for (const screenshot of report.screenshots) {
                htmlContent += `
        <div class="screenshot-item" onclick="openModal('screenshots/${screenshot.filename}')">
            <img src="screenshots/${screenshot.filename}" alt="${screenshot.title}" loading="lazy">
            <div class="screenshot-info">
                <div class="screenshot-title">${screenshot.title}</div>
                <div class="screenshot-url">${screenshot.url}</div>
                <div class="screenshot-time">${new Date(screenshot.timestamp).toLocaleString('es-ES')}</div>
            </div>
        </div>
`;
            }

            htmlContent += `
    </div>

    <div id="imageModal" class="modal">
        <span class="close" onclick="closeModal()">&times;</span>
        <img class="modal-content" id="modalImage">
    </div>

    <script>
        function openModal(imageSrc) {
            const modal = document.getElementById('imageModal');
            const modalImg = document.getElementById('modalImage');
            modal.style.display = "block";
            modalImg.src = imageSrc;
        }

        function closeModal() {
            document.getElementById('imageModal').style.display = "none";
        }

        // Cerrar modal al hacer clic fuera de la imagen
        document.getElementById('imageModal').onclick = function(e) {
            if (e.target === this) {
                closeModal();
            }
        }
    </script>
</body>
</html>`;

            const galleryPath = path.join(this.screenshotsDir, 'gallery.html');
            await fs.writeFile(galleryPath, htmlContent);
            
            this.onProgress(`Galería HTML creada: ${galleryPath}`);
            return galleryPath;

        } catch (error) {
            this.onProgress(`Error al crear galería HTML: ${error.message}`);
            return null;
        }
    }
}

module.exports = { ScreenshotManager };
