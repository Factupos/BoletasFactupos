# Handoff BoletasDG — 2026-12-06 18:31 (centro de control: PANEL-FACTUPOS.cmd + ALTA-EMPRESA.cmd)

## Objetivo
Flujo de administración como VendedoresGit, adaptado a una sola página + una sola BoletaAPI. Plan aprobado (docs/PANEL.md) y construido; SIN commit.

## Hecho (verificado)
- tools/lib.js (puras + entorno real), tools/desplegar.js (estado|publicar|alta|revertir|configurar|traer|menu), tools/panel/{servidor,acciones,estado,demo}.js + web/.
- PANEL-FACTUPOS.cmd (puerto 4884; demo 4885) y ALTA-EMPRESA.cmd (menú). _produccion/ en .gitignore. dev/build-clients.mjs exporta RESERVED.
- Estado de una empresa = GET público ?api=1&cliente=X sin token: invalid+brand = lista; invalid sin brand = falta CLIENTE_; error = no abre el libro (comprobado en producción: toyoclasicos y laquerendona «lista»).
- `node tools/desplegar.js estado` real: página f559ecea al día; BoletaAPI «no conectada» (falta clasp).
- Panel --demo revisado en Chrome: tarjetas, ensayo Actualizar todas, ensayo alta con negocio y botón mantener; sin errores de consola.

## Decisiones
- CLIENTE_<nombre> a mano → la clave nunca pasa por el panel.
- Volver atrás = solo BoletaAPI (misma implementación, --versionNumber) → página se corrige con commit nuevo.
- Orden Actualizar todas: GitHub (pruebas+Pages) antes de API → si fallan pruebas la API no se toca.
- Alta bloquea si hay commits sin publicar → el alta solo publica clientes.txt.
- Primer clasp push reemplaza Código.gs → exige --reemplazar-archivos (casilla en el panel).
- Cambios en .claude/ y *.md no bloquean publicar.

## Pruebas
- `npm test` → 72/72 pasaron (una corrida tuvo 1 fallo esporádico no localizado; 8× panel.test y 25× api.test limpias; probable el '777' conocido).
- `npm run check` → dist/ al día.
- Hold-to-publish real y publicación real: NO ejecutados.

## Pendiente / siguiente paso
1. Usuario: revisar y pedir commit (no hecho).
2. Usuario: activar API de Apps Script (perezrifas8), `clasp login --user boletas`, luego «Conectar BoletaAPI».
3. Primer «Actualizar todas» con ensayo: verá el reemplazo Código.gs → BoletaAPI.gs (y llevará f559ece a la API).
4. Formato real de `clasp list-deployments`/`pull` (clasp 3.4.1) sin probar contra BoletaAPI: revisar el primer ensayo.

## Riesgos / no tocar
- push, publicación y clasp: los hace el usuario desde el panel; nada autorizado a Claude.
- Nunca crear otra implementación de BoletaAPI (cambiaría API_URL de todas).
- SECRET_KEY compartida Toyo/Querendona sigue pendiente de rotar.

```
rama: main | HEAD: f559ece | sin commit: .gitignore README.md dev/build-clients.mjs package.json .claude/*
nuevos: ALTA-EMPRESA.cmd PANEL-FACTUPOS.cmd docs/ tests/panel.test.mjs tools/
f559ece bdgVerificarInstalacion: aviso claro si CLIENTE_* no abre el libro
a668a01 Update clientes.txt
afa3792 Varias empresas en una sola página y una sola BoletaAPI
```
