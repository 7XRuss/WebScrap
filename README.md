# WebScrap - Clonador de Sitios Web

Herramienta Node.js + Express que clona sitios web completos de forma local usando Playwright. Incluye interfaz web en español, progreso en tiempo real, capturas de pantalla automáticas y galería visual.

## Características

- **Clonado completo**: Descarga HTML, CSS, JS, imágenes y otros assets conservando la estructura de rutas original
- **Interfaz web**: Panel de control en español con tema claro en `http://localhost:3000`
- **Progreso en tiempo real**: Log actualizado cada segundo durante el scraping
- **Capturas de pantalla automáticas**: PNG por cada página con metadata JSON
- **Galería HTML**: Vista visual de todas las capturas del sitio
- **Multi-sitio**: Cada dominio se guarda en su propia carpeta; los sitios anteriores se conservan
- **Lazy loading**: Scroll automático para disparar imágenes y contenido diferido

## Requisitos

- Node.js 14+
- npm

## Instalación

```bash
npm install
npx playwright install chromium
```

## Uso

```bash
npm start
```

Abre `http://localhost:3000`, ingresa la URL del sitio y hacé clic en **Iniciar Scraping**.

También podés usar los endpoints directamente:

| Endpoint | Descripción |
|---|---|
| `GET /scrape?url=<URL>` | Inicia el crawl completo del sitio |
| `GET /progress` | Log de progreso en tiempo real |
| `GET /screenshot?url=<URL>` | Captura manual de una URL |
| `GET /open-folder` | Abre la carpeta del último sitio en el Explorador |
| `GET /site/<dominio>/` | Sirve el sitio clonado localmente |

## Estructura de salida

Cada sitio scrapeado se guarda en `scrap-result/<dominio>/` preservando la estructura de rutas original:

```
scrap-result/
└── ejemplo.com/
    ├── index.html
    ├── wp-content/
    │   └── themes/...          # rutas originales preservadas
    ├── assets/
    └── screenshots/
        ├── gallery.html
        └── screenshot_report.json
```

## Estructura del proyecto

```
src/
├── index.js              # Servidor Express + UI
├── pageCollector.js      # Pipeline de crawl (módulo principal)
├── screenshotManager.js  # Capturas PNG + galería HTML
├── sitePostProcessor.js  # (legacy, no usado)
├── imageFixer.js         # (legacy, no usado)
├── localSaver.js         # (legacy, no usado)
└── scraper.js            # (legacy, no usado)
```

## Notas técnicas

- Las rutas de assets se preservan tal cual vienen de la URL original, lo que permite que referencias `url()` en CSS resuelvan correctamente sin reescritura adicional.
- Los `<a href>` internos se conservan como URLs absolutas en el HTML guardado para evitar que rutas relativas mal resueltas sobreescriban contenido válido.
- Solo puede correr un scrape a la vez (guard por `scrapeProgress.status`).
- Cada nuevo scrape del mismo dominio **borra** la carpeta anterior de ese dominio.
