# Handoff BoletasDG — 2026-12-02

## Objetivo
Boleta pública en GitHub Pages (imagen compartible) + API JSON en proyecto Apps Script independiente BoletaAPI (cuenta perezrifas8). Fase: base funcional; después rediseño visual.

## Hecho (verificado)
- Repo público `github.com/Factupos/Boletatoyoclasicos`, Pages vía Actions → `https://factupos.github.io/Boletatoyoclasicos/` responde 200 (run 46784681119: build+deploy success, SW `bdg-d1e836c9`).
- Página publicada muestra "La página aún no está conectada al servidor (API_URL)" (esperado), sin errores de consola.
- API modular `apps-script/src` (Main/Token/Api/Enlaces + appsscript.json solo lectura); `dist/BoletaAPI.gs` y `dist/EnlacesLibro.gs` para pegar — commits 9814fbf, 57d76d9.
- gh conectado como Factupos con scopes repo+workflow; credential helper de gh configurado.

## Decisiones
- BoletaAPI independiente (no tocar doGet de la app actual) → riesgo cero en producción.
- EnlacesLibro.gs en el script del libro → custom functions requieren script vinculado; usa la constante SECRET_KEY existente.
- Test de privacidad lee valores reales de `_referencia/` (no versionado) → no publicar fragmentos del ID/clave.
- `npm test` con rutas explícitas → `node --test tests/` falla en Node 22 de CI.

## Pruebas
- `npm test` → 26/26 pasaron (local Node 26 y CI Node 24).
- `npm run check` → OK (dist al día).
- Contra Apps Script real: NO ejecutadas (pendiente publicación del usuario).

## Pendiente / siguiente paso
1. Usuario: en BoletaAPI pegar dist/appsscript.json + dist/BoletaAPI.gs; propiedades SPREADSHEET_ID, SECRET_KEY, BDG_PAGES_URL=https://factupos.github.io/Boletatoyoclasicos/; ejecutar bdgVerificarInstalacion; implementar Web App (Yo / Cualquier usuario).
2. Recibir URL /exec → poner en `site/assets/config.js` API_URL → commit → usuario `! git push`.
3. Probar enlace real (CORS de Apps Script y de imágenes Drive en canvas/proxy).
4. Usuario: EnlacesLibro.gs en el script del libro + propiedad BDG_PAGES_URL; `=BOLETA_ENLACE(A2; L2)`.
5. Confirmar Notificaciones!B9 libre. Fase visual: imagen ~1080×1600.

## Riesgos / no tocar
- `git push` bloqueado para Claude por settings del proyecto: lo ejecuta el usuario con `!` (no modificar el deny).
- clasp push/deploy NO autorizados. `_referencia/` tiene la clave en claro: no versionar.
- La cuenta perezrifas8 debe tener acceso al libro.

```
rama: main | HEAD: d1e836c CI: pruebas con rutas explícitas (Node 22/24) y acciones v5
últimos commits: d1e836c CI · 57d76d9 renombrado Boletatoyoclasicos · f281492 URL pública · 9814fbf BoletaAPI independiente
```
