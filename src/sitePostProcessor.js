const fs = require('fs').promises;
const path = require('path');
const cheerio = require('cheerio');

class SitePostProcessor {
    constructor(outputDir, onProgress = () => {}) {
        this.outputDir = outputDir;
        this.onProgress = onProgress;
    }

    async processAllPages() {
        this.onProgress('Iniciando post-procesamiento del sitio...');
        
        try {
            // Procesar todos los archivos HTML
            const htmlFiles = await this.findHtmlFiles(this.outputDir);
            this.onProgress(`Encontrados ${htmlFiles.length} archivos HTML para procesar`);

            for (const htmlFile of htmlFiles) {
                await this.processHtmlFile(htmlFile);
            }

            // Crear archivo de configuración para el servidor local
            await this.createLocalServerConfig();
            
            this.onProgress('Post-procesamiento completado exitosamente');
            return true;
        } catch (error) {
            this.onProgress(`Error en post-procesamiento: ${error.message}`);
            return false;
        }
    }

    async findHtmlFiles(dir) {
        const files = [];
        const items = await fs.readdir(dir, { withFileTypes: true });

        for (const item of items) {
            const fullPath = path.join(dir, item.name);
            
            if (item.isDirectory()) {
                const subFiles = await this.findHtmlFiles(fullPath);
                files.push(...subFiles);
            } else if (item.name.endsWith('.html')) {
                files.push(fullPath);
            }
        }

        return files;
    }

    async processHtmlFile(filePath) {
        try {
            const content = await fs.readFile(filePath, 'utf8');
            const $ = cheerio.load(content);
            
            // Corregir rutas de imágenes
            $('img[src]').each((i, el) => {
                const src = $(el).attr('src');
                if (src && !src.startsWith('data:')) {
                    const correctedSrc = this.correctAssetPath(filePath, src);
                    $(el).attr('src', correctedSrc);
                }
            });

            // Corregir rutas de CSS
            $('link[rel="stylesheet"]').each((i, el) => {
                const href = $(el).attr('href');
                if (href && !href.startsWith('data:')) {
                    const correctedHref = this.correctAssetPath(filePath, href);
                    $(el).attr('href', correctedHref);
                }
            });

            // Corregir rutas de JavaScript
            $('script[src]').each((i, el) => {
                const src = $(el).attr('src');
                if (src && !src.startsWith('data:')) {
                    const correctedSrc = this.correctAssetPath(filePath, src);
                    $(el).attr('src', correctedSrc);
                }
            });

            // Corregir rutas de fuentes
            $('link[rel="preload"], link[rel="prefetch"]').each((i, el) => {
                const href = $(el).attr('href');
                if (href && !href.startsWith('data:')) {
                    const correctedHref = this.correctAssetPath(filePath, href);
                    $(el).attr('href', correctedHref);
                }
            });

            // Corregir enlaces internos
            $('a[href]').each((i, el) => {
                const href = $(el).attr('href');
                if (href && (href.startsWith('/') || href.startsWith('./'))) {
                    const correctedHref = this.correctInternalLink(filePath, href);
                    $(el).attr('href', correctedHref);
                }
            });

            const processedContent = $.html();
            await fs.writeFile(filePath, processedContent);
            
            this.onProgress(`Procesado: ${path.relative(this.outputDir, filePath)}`);
        } catch (error) {
            this.onProgress(`Error procesando ${filePath}: ${error.message}`);
        }
    }

    correctAssetPath(htmlFilePath, assetPath) {
        // Si la ruta ya es relativa y apunta a assets, mantenerla
        if (assetPath.startsWith('assets/')) {
            return assetPath;
        }

        // Si es una ruta absoluta que apunta a assets, convertirla
        if (assetPath.includes('/assets/')) {
            const assetMatch = assetPath.match(/\/assets\/(.+)$/);
            if (assetMatch) {
                return `assets/${assetMatch[1]}`;
            }
        }

        // Para rutas relativas complejas, calcular la ruta correcta
        const htmlDir = path.dirname(htmlFilePath);
        const relativeToOutput = path.relative(this.outputDir, htmlDir);
        
        if (relativeToOutput === '.') {
            // Página principal
            return assetPath.replace(/^\.\.\//, '');
        } else {
            // Páginas en subdirectorios
            const depth = relativeToOutput.split(path.sep).length;
            const prefix = '../'.repeat(depth);
            return assetPath.replace(/^\.\.\//, prefix);
        }
    }

    correctInternalLink(htmlFilePath, internalLink) {
        // Convertir enlaces internos a rutas relativas
        const htmlDir = path.dirname(htmlFilePath);
        const relativeToOutput = path.relative(this.outputDir, htmlDir);
        
        // Limpiar el enlace interno
        let cleanLink = internalLink.replace(/^\//, '').replace(/^\.\//, '');
        
        // Si el enlace termina sin extensión, agregar .html
        if (!path.extname(cleanLink)) {
            cleanLink = cleanLink + '.html';
        }
        
        if (relativeToOutput === '.') {
            // Página principal
            return cleanLink;
        } else {
            // Páginas en subdirectorios
            const depth = relativeToOutput.split(path.sep).length;
            const prefix = '../'.repeat(depth);
            return prefix + cleanLink;
        }
    }

    async createLocalServerConfig() {
        const config = {
            port: 3001,
            root: this.outputDir,
            open: true,
            cors: true,
            headers: {
                'Access-Control-Allow-Origin': '*'
            }
        };

        const configPath = path.join(this.outputDir, 'server-config.json');
        await fs.writeFile(configPath, JSON.stringify(config, null, 2));
        
        // Crear script de inicio rápido
        const startScript = `
@echo off
echo Iniciando servidor local para el sitio clonado...
echo Puerto: 3001
echo URL: http://localhost:3001
echo.
echo Presiona Ctrl+C para detener el servidor
echo.
npx http-server "${this.outputDir}" -p 3001 -o
        `.trim();

        const scriptPath = path.join(this.outputDir, 'start-local-server.bat');
        await fs.writeFile(scriptPath, startScript);
        
        this.onProgress('Configuración de servidor local creada');
    }
}

module.exports = { SitePostProcessor };
