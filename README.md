# Toma de datos PV

App web para apuntar en el móvil o la tablet los datos de una prueba de vigilancia de grupos diésel.

- Funciona sin cobertura una vez abierta la primera vez.
- Se instala como app (Android: menú ⋮ › Instalar aplicación; iPhone/iPad: Safari › Compartir › Añadir a pantalla de inicio).
- Los datos se guardan solo en el aparato (localStorage). No hay servidor ni cuentas.
- Exporta cada PV a Excel (.xlsx) y hace copias de seguridad en .json.

## Ficheros
- `index.html`: la página. `app.js`: toda la lógica (fuera del HTML para que la CSP prohíba scripts en línea).
- `sw.js`: funcionamiento sin conexión. **Al cambiar cualquier fichero, sube `CACHE` (`toma-pv-v1` → `v2`)** o los aparatos seguirán con la versión vieja.
- `manifest.webmanifest`, `icons/`: instalación.
- `vendor/xlsx.full.min.js`: SheetJS 0.18.5 (Apache-2.0), para el Excel.
- `fonts/`: Barlow, Barlow Condensed e IBM Plex Mono (SIL OFL).

## Probar en local
`python3 -m http.server 8000` y abrir http://localhost:8000
