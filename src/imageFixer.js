const fs = require('fs').promises;
const path = require('path');
const cheerio = require('cheerio');

class ImageFixer {
    constructor(outputDir, onProgress = () => {}) {
        this.outputDir = outputDir || path.join(__dirname, '../scrap-result');
        this.onProgress = onProgress;
    }

    async fixAllImages() {
        this.onProgress('🔍 Verificando y corrigiendo rutas de imágenes...');
        
        try {
            const htmlFiles = await this.findHtmlFiles(this.outputDir);
            this.onProgress(`📄 Encontrados ${htmlFiles.length} archivos HTML para procesar`);

            let totalImages = 0;
            let fixedImages = 0;

            for (const htmlFile of htmlFiles) {
                const result = await this.fixImagesInFile(htmlFile);
                totalImages += result.total;
                fixedImages += result.fixed;
            }

            this.onProgress(`✅ Proceso completado: ${fixedImages}/${totalImages} imágenes corregidas`);
            return { totalImages, fixedImages };
        } catch (error) {
            this.onProgress(`❌ Error: ${error.message}`);
            return { totalImages: 0, fixedImages: 0 };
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

    async fixImagesInFile(filePath) {
        try {
            const content = await fs.readFile(filePath, 'utf8');
            const $ = cheerio.load(content);
            
            let totalImages = 0;
            let fixedImages = 0;

            // Procesar todas las imágenes
            $('img[src]').each((i, el) => {
                totalImages++;
                const src = $(el).attr('src');
                
                if (src && !src.startsWith('data:')) {
                    const correctedSrc = this.correctImagePath(filePath, src);
                    if (correctedSrc !== src) {
                        $(el).attr('src', correctedSrc);
                        fixedImages++;
                        this.onProgress(`🖼️ Corregida: ${src} → ${correctedSrc}`);
                    }
                }
            });

            // Procesar imágenes en CSS background-image
            $('*').each((i, el) => {
                const style = $(el).attr('style');
                if (style && style.includes('background-image')) {
                    const correctedStyle = this.correctBackgroundImages(filePath, style);
                    if (correctedStyle !== style) {
                        $(el).attr('style', correctedStyle);
                        fixedImages++;
                        this.onProgress(`🎨 Corregido background-image en: ${path.relative(this.outputDir, filePath)}`);
                    }
                }
            });

            if (fixedImages > 0) {
                const processedContent = $.html();
                await fs.writeFile(filePath, processedContent);
                this.onProgress(`💾 Guardado: ${path.relative(this.outputDir, filePath)} (${fixedImages} correcciones)`);
            }

            return { total: totalImages, fixed: fixedImages };
        } catch (error) {
            this.onProgress(`❌ Error procesando ${filePath}: ${error.message}`);
            return { total: 0, fixed: 0 };
        }
    }

    correctImagePath(htmlFilePath, imagePath) {
        // Si ya es una ruta relativa correcta, mantenerla
        if (imagePath.startsWith('assets/img/')) {
            return imagePath;
        }

        // Si es una ruta absoluta que apunta a assets, convertirla
        if (imagePath.includes('/assets/img/')) {
            const assetMatch = imagePath.match(/\/assets\/img\/(.+)$/);
            if (assetMatch) {
                return `assets/img/${assetMatch[1]}`;
            }
        }

        // Si es una ruta relativa que necesita corrección
        if (imagePath.startsWith('../')) {
            const htmlDir = path.dirname(htmlFilePath);
            const relativeToOutput = path.relative(this.outputDir, htmlDir);
            
            if (relativeToOutput === '.') {
                // Página principal
                return imagePath.replace(/^\.\.\//, '');
            } else {
                // Páginas en subdirectorios
                const depth = relativeToOutput.split(path.sep).length;
                const prefix = '../'.repeat(depth);
                return imagePath.replace(/^\.\.\//, prefix);
            }
        }

        // Si es una ruta absoluta del sitio original, extraer solo el nombre del archivo
        if (imagePath.includes('/assets/')) {
            const filename = path.basename(imagePath);
            return `assets/img/${filename}`;
        }

        return imagePath;
    }

    correctBackgroundImages(htmlFilePath, styleContent) {
        // Buscar y corregir background-image en estilos
        return styleContent.replace(
            /background-image:\s*url\(['"]?([^'"]+)['"]?\)/g,
            (match, url) => {
                const correctedUrl = this.correctImagePath(htmlFilePath, url);
                return `background-image: url('${correctedUrl}')`;
            }
        );
    }

    async verifyImageFiles() {
        this.onProgress('🔍 Verificando archivos de imágenes...');
        
        try {
            const imgDir = path.join(this.outputDir, 'assets', 'img');
            const imageFiles = await this.listImageFiles(imgDir);
            
            this.onProgress(`📊 Total de imágenes disponibles: ${imageFiles.length}`);
            
            // Verificar que las imágenes más importantes estén presentes
            const importantImages = [
                'logo_small.png',
                'home-1.webp',
                'home-design.webp',
                'home-develop2.webp',
                'home-maintenance.webp',
                'home-data.webp'
            ];

            const missingImages = importantImages.filter(img => !imageFiles.includes(img));
            
            if (missingImages.length > 0) {
                this.onProgress(`⚠️ Imágenes faltantes: ${missingImages.join(', ')}`);
            } else {
                this.onProgress('✅ Todas las imágenes importantes están presentes');
            }

            return { total: imageFiles.length, missing: missingImages };
        } catch (error) {
            this.onProgress(`❌ Error verificando imágenes: ${error.message}`);
            return { total: 0, missing: [] };
        }
    }

    async listImageFiles(dir) {
        try {
            const files = await fs.readdir(dir);
            return files.filter(file => 
                /\.(jpg|jpeg|png|gif|svg|webp|ico|bmp)$/i.test(file)
            );
        } catch (error) {
            return [];
        }
    }
}

module.exports = { ImageFixer };
