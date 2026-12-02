# Handoff BoletasDG — 2026-12-02

## Objetivo
Página pública de boleta en GitHub Pages (imagen compartible por WhatsApp) que lee el mismo libro vía API JSON de Apps Script. Fase actual: base funcional; luego rediseño visual.

## Hecho (verificado)
- API autocontenida `apps-script/BoletaApi.gs` (entrada `bdgHandleApi`, fórmulas `BOLETA_ENLACE`/`BOLETA_TOKEN`, token `?t=` 22 car. HMAC-SIV, legado `?k=&fe=`/`?k=&cd=`, AQ2, proxy de imágenes, caché) — commit 75e79bc.
- Front estático `site/` (boot.js prefetch, model/view/share/ticket-image/themes, sw.js, CSP) — commit 75e79bc.
- Probado en Chrome con `npm run dev` (datos ficticios): pagada, con saldo, vencida, token alterado, sin parámetros, textos largos; imagen 1080×~1990 JPEG ~200–250 KB con QR; proxy de imágenes sin CORS funciona.
- `.claude/settings.json` (plantilla FACTUPOS) + `.gitattributes` — commit cc25d5f.

## Decisiones
- Secreto e ID del libro solo en Apps Script → requisito del usuario (no visibles en navegador/consola).
- Canvas 2D propio en vez de html2canvas → imagen determinista y nítida en todos los móviles.
- Imagen pre-generada antes del toque → Safari exige navigator.share dentro del gesto.
- `?n=&fe=` rechazado → era falsificable en el sistema anterior.
- API_URL fijo en config.js (no por URL) → evita páginas falsas.
- SW solo en https → en localhost servía archivos viejos.

## Pruebas
- `npm test` → 22/22 pasaron (2026-12-02).
- `npm run check` → OK.
- Contra Apps Script real: NO ejecutadas (falta despliegue del usuario).

## Pendiente / siguiente paso
1. Usuario: pegar BoletaApi.gs, línea en doGet, Script Properties SECRET_KEY y BDG_PAGES_URL, nueva versión de la implementación (README §Puesta en marcha).
2. Usuario: confirmar usuario/nombre del repo GitHub y `gh auth login`; poner API_URL en `site/assets/config.js`.
3. Confirmar que Notificaciones!B9 está libre (mensaje al compartir).
4. Verificar CORS real de Apps Script y de imágenes de Drive.
5. Fase visual: rediseño CSS + `ticket-image.js`; bajar imagen a ~1080×1600 (límite SD de WhatsApp).

## Riesgos / no tocar
- git push, clasp push/deploy y crear repo: NO autorizados (pedir aprobación explícita).
- `_referencia/` contiene la app anterior con la clave en claro: no versionar (en .gitignore), no copiar.
- Recomendar migrar la clave HMAC del código a Script Properties.

```
rama: main | HEAD: cc25d5f Configuración FACTUPOS del proyecto y finales de línea LF
cambios sin commit (0):
últimos commits:
cc25d5f 2026-12-01 Configuración FACTUPOS del proyecto y finales de línea LF
75e79bc 2026-12-01 BoletasDG: página pública en GitHub Pages + API JSON en Apps Script
```
