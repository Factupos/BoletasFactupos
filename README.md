# BoletasDG

Página pública de la boleta (GitHub Pages) que genera una **imagen compartible** (WhatsApp, etc.)
y lee los datos del mismo libro de Google Sheets a través de una **API JSON en Apps Script**.

```
Navegador ──GET ?api=1&t=TOKEN──▶ Apps Script (BoletaApi.gs) ──▶ Google Sheets
   │                                  ▲ clave HMAC + ID del libro: SOLO aquí
   └─ GitHub Pages (site/): HTML/CSS/JS estático, sin secretos
```

## Enlace de la boleta

`https://USUARIO.github.io/REPO/?t=TOKEN` — `TOKEN` (22 caracteres) lleva **número + vencimiento**
cifrados y firmados con HMAC‑SHA256. No se puede leer el número ni alterar la fecha:
cualquier cambio invalida el enlace. Se genera en la hoja con:

```
=BOLETA_ENLACE(A2; L2)                 → enlace completo (L2 = fecha de vencimiento; vacía = sin vencimiento)
=BOLETA_ENLACE(A2:A500; L2:L500)       → toda la columna de una vez
=BOLETA_TOKEN(A2; L2)                  → solo el token
```

Los enlaces antiguos `?k=…&fe=…` y `?k=…&cd=…` también funcionan en la página nueva
(solo cambiando la dirección base). `?n=…&fe=…` se rechaza a propósito: era falsificable.

## Configuración del libro (igual que la app actual)

| Celda | Uso |
|---|---|
| `Configuracion!B2` | Nombre del negocio |
| `Notificaciones!B2` | Afiche de premios |
| `Notificaciones!D2` | Logo |
| `Notificaciones!E2` | Imagen de encabezado |
| `Notificaciones!F2` | Términos y condiciones (URL o hipervínculo) |
| `Notificaciones!B7` | Tema 1–6 (neon, royal, candy, aurora, tropical, chrome) |
| `Notificaciones!B8` | `No` desactiva términos |
| `Notificaciones!B9` | **Nuevo, opcional:** mensaje al compartir (variables `{numero} {nombre} {empresa} {abonos} {saldo} {estado} {vence} {enlace}`) |
| `Notificaciones!AQ2` | Fecha de control del servidor (vencida = pausado) |
| `Numero_De_Rifas` | A número · D nombre · E teléfono · F dirección · H código · L abonos · M saldo |

La configuración se guarda en caché 2 minutos. Para ver un cambio al instante: ejecutar `bdgLimpiarCache` en el editor.

## Puesta en marcha

### 1. Apps Script
1. Abrir el proyecto actual → **+ Archivo → Script** → `BoletaApi` → pegar `apps-script/BoletaApi.gs`.
2. En `doGet(e)`, primera línea:
   ```js
   if (e && e.parameter && e.parameter.api) return bdgHandleApi(e);
   ```
3. **Configuración del proyecto → Propiedades de la secuencia de comandos**:
   - `SECRET_KEY` = la misma clave actual (así siguen valiendo los enlaces `?k=`). Después se puede borrar la constante del código.
   - `BDG_PAGES_URL` = `https://USUARIO.github.io/REPO/`
4. Ejecutar `bdgPrueba` una vez (autoriza permisos y muestra un ejemplo en el registro).
5. **Implementar → Gestionar implementaciones → Editar → Nueva versión** (misma URL /exec).
   Acceso: *Cualquier usuario*, ejecutar como: *Yo*.

### 2. GitHub Pages
1. Poner la URL `/exec` en `site/assets/config.js` → `API_URL`.
2. Subir el repositorio → **Settings → Pages → Source: GitHub Actions**.
   El workflow ejecuta las pruebas y solo publica si pasan.

## Desarrollo local

```bash
npm test          # 22 pruebas: token, enlaces heredados, vencimiento (hora Bogotá), AQ2, importes, privacidad
npm run dev       # http://localhost:5173/dev → enlaces de prueba con datos ficticios
DELAY=2000 npm run dev   # simula la latencia de Apps Script
```

El servidor local ejecuta el **`BoletaApi.gs` real** dentro de un simulador de Apps Script (`dev/gas-runtime.mjs`)
sobre un libro ficticio (`dev/fixtures.mjs`). No toca el libro real.

## Rendimiento

- `boot.js` lanza la petición a la API antes de cargar CSS y módulos.
- El esqueleto se pinta al instante; en una segunda apertura se muestra la última versión mientras llega la nueva.
- Servidor: configuración en caché y fila de la boleta indexada (una lectura al libro por apertura).
- La imagen se prepara en segundo plano tras el primer pintado, así compartir es inmediato (requisito de Safari).
- Service worker: la carcasa carga desde caché; los datos nunca se cachean en él.

## Seguridad

- Ni el ID del libro ni la clave salen de Apps Script (hay una prueba que lo comprueba).
- `API_URL` no se puede cambiar por la URL (evita páginas falsas con datos inventados).
- CSP estricta, `no-referrer` (el token no se filtra a terceros), `noindex`, y los datos se pintan siempre con `textContent`.
- El proxy de imágenes solo sirve las URL que están en el libro (no acepta URL del cliente).
- Las boletas vencidas o pausadas no devuelven datos personales.
