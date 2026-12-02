# BoletasDG — reglas del proyecto

Página pública de boletas (GitHub Pages, `site/`) + API JSON en Apps Script (`apps-script/BoletaApi.gs`).
Ver `README.md` para arquitectura, celdas del libro y despliegue.

- `site/` es estático y público: **nunca** poner ahí el ID del libro, la clave HMAC ni datos reales.
- La lógica de token, vencimiento, AQ2 e importes vive en `BoletaApi.gs`; cualquier cambio exige `npm test` en verde.
- Probar en navegador con `npm run dev` (datos ficticios). No apuntar el dev al libro real.
- `_referencia/` = copia de la app Apps Script anterior (solo lectura, no se versiona).
- Fase actual: base funcional. El diseño visual (CSS y `ticket-image.js`) se rehará después; mantener la separación modelo (`model.js`) / vista.
- Al publicar cambios de `site/` el workflow cambia la versión del service worker automáticamente.
