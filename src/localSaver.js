const fs = require('fs').promises;
const path = require('path');
const axios = require('axios');

async function saveLocalCopy(data) {
    // Primero, limpiar el directorio de salida si existe
    const outputDir = path.join(__dirname, '../scrap-result');
    try {
        await fs.rm(outputDir, { recursive: true, force: true });
    } catch (error) {
        // Ignorar errores si el directorio no existe
    }

    // Crear la estructura de directorios
    const assetsDir = path.join(outputDir, 'assets');
    const cssDir = path.join(assetsDir, 'css');
    const jsDir = path.join(assetsDir, 'js');
    const imgDir = path.join(assetsDir, 'img');

    // Crear directorios nuevos
    await fs.mkdir(outputDir, { recursive: true });
    await fs.mkdir(assetsDir, { recursive: true });
    await fs.mkdir(cssDir, { recursive: true });
    await fs.mkdir(jsDir, { recursive: true });
    await fs.mkdir(imgDir, { recursive: true });

    // Guardar HTML con estilos procesados
    const modifiedHtml = await processAndSaveAssets(data.html, data.assets, assetsDir);
    await fs.writeFile(path.join(outputDir, 'index.html'), modifiedHtml);
}

async function processAndSaveAssets(html, assets, assetsDir) {
    let modifiedHtml = html;

    for (const assetUrl of assets) {
        try {
            const url = new URL(assetUrl);
            const filename = path.basename(url.pathname);
            let subDir = 'assets';
            
            // Determinar el subdirectorio basado en el tipo de archivo
            if (filename.match(/\.(css|scss)$/i)) {
                subDir = 'assets/css';
            } else if (filename.match(/\.(js|jsx|ts)$/i)) {
                subDir = 'assets/js';
            } else if (filename.match(/\.(jpg|jpeg|png|gif|svg|webp)$/i)) {
                subDir = 'assets/img';
            }
            
            const localPath = path.join(subDir, filename);
            
            // Descargar y guardar el asset
            try {
                console.log(`Descargando asset: ${assetUrl}`);
                const response = await axios({
                    url: assetUrl,
                    responseType: 'arraybuffer',
                    headers: {
                        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'
                    },
                    timeout: 30000, // 30 segundos timeout
                    maxRedirects: 5
                });
                
                const fullPath = path.join(__dirname, '..', localPath);
                console.log(`Guardando asset en: ${fullPath}`);
                await fs.writeFile(fullPath, response.data);
                
                // Actualizar HTML con la ruta local
                const escapedUrl = assetUrl.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                console.log(`Reemplazando ${escapedUrl} con ${localPath}`);
                modifiedHtml = modifiedHtml.replace(new RegExp(escapedUrl, 'g'), localPath);
            } catch (downloadError) {
                console.error('Error al descargar asset:', {
                    url: assetUrl,
                    error: downloadError.message,
                    stack: downloadError.stack
                });
            }
        } catch (error) {
            console.error(`Error processing asset ${assetUrl}:`, error.message);
        }
    }

    return modifiedHtml;
}

module.exports = { saveLocalCopy };
