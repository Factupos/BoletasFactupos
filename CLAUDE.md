# BoletasDG — reglas del proyecto

Página pública de boletas (GitHub Pages, `site/`) + API JSON en el proyecto Apps Script independiente BoletaAPI (fuente `apps-script/src`, archivos para pegar en `apps-script/dist` vía `npm run build:gas`).
Varias empresas: una sola página y una sola BoletaAPI. Empresa = `clientes.txt` + propiedad `CLIENTE_<nombre>` (`ID|clave`); `?cliente=` elige libro y clave (nunca `?c=`: Apps Script da 400), la caché va separada por empresa (`bdgCk_`). Ver README "Varias empresas".
Ver `README.md` para arquitectura, celdas del libro y despliegue.

- `site/` y `clientes.txt` son públicos: **nunca** poner ahí el ID del libro, la clave HMAC ni datos reales.
- La lógica de token, vencimiento, AQ2 e importes vive en `apps-script/src`; cualquier cambio exige `npm test` en verde.
- Probar en navegador con `npm run dev` (datos ficticios). No apuntar el dev al libro real.
- `_referencia/` = copia de la app Apps Script anterior (solo lectura, no se versiona).
- Fase actual: base funcional. El diseño visual (CSS y `ticket-image.js`) se rehará después; mantener la separación modelo (`model.js`) / vista.
- Al publicar cambios de `site/` el workflow cambia la versión del service worker automáticamente.
- Tras editar apps-script/src: `npm run build:gas` (el CI falla si dist/ está desactualizado). El libro usa EnlacesLibro.gs; la API, BoletaAPI.gs (cuenta perezrifas8).
