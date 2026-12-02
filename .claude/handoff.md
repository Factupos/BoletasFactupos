# Handoff BoletasDG — 2026-12-02

## Objetivo
Boleta pública en GitHub Pages (imagen compartible) + API JSON en Apps Script independiente BoletaAPI (cuenta perezrifas8). Base funcional EN PRODUCCIÓN; siguiente fase: diseño visual.

## Hecho (verificado)
- Producción: `https://factupos.github.io/Boletatoyoclasicos/` con API real (`site/assets/config.js` API_URL /exec) — commit 63df840; boleta 0000 TOYOCLASICOS carga (state=ok, imagen lista) en Chrome.
- BoletaAPI publicada; `bdgVerificarInstalacion` OK (libro, hoja, enlace, status ok). API: CORS `*`, ~3,4 s en frío; imágenes imgur/iili.io con CORS (canvas sin proxy).
- Manifiesto con scope `spreadsheets` (openById no admite readonly) + prueba de que BoletaAPI no escribe — f6ec7a2.
- SW red-primero (antes servía config.js viejo tras publicar) — add34d9; en vivo `bdg-add34d9e` activo.

## Decisiones
- BoletaAPI independiente (no toca la app actual) → riesgo cero en producción.
- SW network-first con respaldo de caché a 3 s → todos ven la versión nueva tras cada deploy.
- `npm test` con rutas explícitas → compatible con Node 22/24 del CI.

## Pruebas
- `npm test` → 27/27 pasaron. `npm run check` → OK.
- CI GitHub Actions (build+deploy) → success en d1e836c, 63df840, add34d9.
- Compartir nativo en celular (WhatsApp con texto): NO probado por Claude (lo prueba el usuario).

## Pendiente / siguiente paso
1. Usuario: probar en celular `…/Boletatoyoclasicos/?t=naWtIa0dZPkOpzk5uwfK7g` → Compartir → WhatsApp.
2. Usuario: pegar `apps-script/dist/EnlacesLibro.gs` en el script del libro + propiedad BDG_PAGES_URL; usar `=BOLETA_ENLACE(A2; L2)`.
3. Confirmar Notificaciones!B9 libre (mensaje al compartir); F2 términos vacío/desactivado.
4. Fase visual: contraste del número sobre E2 (imagen con texto/bandera); imagen ~1080×1600 (hoy 1862 px alto).

## Riesgos / no tocar
- `git push` bloqueado para Claude (deny del proyecto): lo ejecuta el usuario con `! git push`.
- Cambios de API: editar `apps-script/src`, `npm run build:gas`, el usuario pega dist y hace *Nueva versión* (misma /exec).
- `_referencia/` tiene la clave en claro: no versionar. clasp NO autorizado.

```
rama: main | HEAD: add34d9 Service worker: red primero (versión nueva tras cada publicación)
últimos: add34d9 SW red primero · 63df840 conectar API · f6ec7a2 scope spreadsheets · d1e836c CI Node
```
