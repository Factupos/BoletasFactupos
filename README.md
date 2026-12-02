# BoletasDG

Página pública de la boleta (GitHub Pages) que genera una **imagen compartible** (WhatsApp, etc.)
y lee los datos del mismo libro de Google Sheets a través de una **API JSON en Apps Script**.

```
Navegador ──GET ?api=1&t=TOKEN──▶ Apps Script BoletaAPI ──▶ Google Sheets (solo lee)
   │                                  ▲ clave HMAC + ID del libro: SOLO aquí
   └─ GitHub Pages (site/): HTML/CSS/JS estático, sin secretos
```

## Enlace de la boleta

### Desde AppSheet (forma principal, igual que el sistema original)

`https://factupos.github.io/Boletatoyoclasicos/?k=[HMAC]&CD=[Token]`

La fórmula de AppSheet no cambia: solo el valor de `Notificaciones[Script_Boleta]` pasa a ser
`https://factupos.github.io/Boletatoyoclasicos/`. `k` es el HMAC del número (no se puede falsificar) y
`CD` es el Token de la **columna H**.

**Columna H:** la API compara el Token con el valor actual de la columna H (sin espacios ni ceros a la
izquierda). Si H está vacía o es distinta —por ejemplo, porque la boleta se reasignó y se cambió el
Token— la página muestra la alerta **"Boleta no válida"** y no enseña ningún dato. Cambiar H anula al
instante los enlaces anteriores. La fila se localiza por el Token (búsqueda directa) y se confirma con el HMAC.

### Formato compacto opcional (`?t=`, desde la hoja)

`?t=TOKEN` (27 caracteres) lleva número + vencimiento + huella del Token H, cifrados y firmados: además
de exigir H, permite **vencimiento** y no deja el Token visible en la URL. Requiere `EnlacesLibro.gs` en el script del libro:

```
=BOLETA_ENLACE(A2; "31/12/2026"; H2)         → enlace completo (fecha de vencimiento; "" = sin vencimiento; H = código)
=BOLETA_ENLACE(A2; $Z$1; H2)                 → misma fecha para todas, tomada de una celda (ej. Z1)
=BOLETA_ENLACE(A2:A500; $Z$1; H2:H500)       → toda la columna de una vez
=BOLETA_TOKEN(A2; $Z$1; H2)                  → solo el token
```

Los formatos débiles del sistema anterior están **desactivados**: `?k=&fe=` (fe sin firma permitía alargar
el vencimiento) y `?n=&cd=` (número visible + código corto adivinable). Solo si hiciera falta, se reactivan
con la propiedad del script `BDG_LEGACY = si`.

## Configuración del libro (igual que la app actual)

| Celda | Uso |
|---|---|
| `Configuracion!B2` | Nombre del negocio |
| `Notificaciones!B2` | Afiche de premios |
| `Notificaciones!D2` | Logo |
| `Notificaciones!E2` | Imagen de encabezado |
| `Notificaciones!F2` | Términos y condiciones (URL o hipervínculo) |
| `Notificaciones!B7` | Tema 1–6: 1 Neón 2099 · 2 Imperio Dorado · 3 Carnaval Pop · 4 Aurora Boreal · 5 Fuego Volcánico · 6 Titanio Cromado (página + talón de la imagen; ver `site/assets/js/themes.js`) |
| `Notificaciones!AY2` | Enlace https de la página para elegir más números → botón "¡Elige más números!" (vacío = sin botón; se relee cada ~2 min o con `bdgLimpiarCache`) |
| `Notificaciones!B8` | `No` desactiva términos |
| `Notificaciones!B9` | **Nuevo, opcional:** mensaje al compartir (variables `{numero} {nombre} {empresa} {abonos} {saldo} {estado} {vence} {enlace}`; `{estado}` solo aparece si hay saldo pendiente) |
| `Notificaciones!AQ2` | Fecha de control del servidor (vencida = pausado) |
| `Numero_De_Rifas` | A número · D nombre · E teléfono · F dirección · H código · L abonos · M saldo |

La configuración se guarda en caché 2 minutos. Para ver un cambio al instante: ejecutar `bdgLimpiarCache` en el editor.

## Puesta en marcha

El código fuente está en `apps-script/src/` (Token, Api, Enlaces, Main). `npm run build:gas` arma en
`apps-script/dist/` los archivos listos para pegar (el CI comprueba que estén al día).

### 1. Proyecto independiente **BoletaAPI** (la API)
1. **Configuración del proyecto** → marcar *Mostrar el archivo de manifiesto "appsscript.json"*.
2. Reemplazar `appsscript.json` por `apps-script/dist/appsscript.json`
   (zona Bogotá, V8, permisos: hojas de cálculo + descarga de imágenes; `openById` exige el permiso completo,
   pero el código nunca escribe: una prueba lo garantiza).
3. Reemplazar `Código.gs` por `apps-script/dist/BoletaAPI.gs`.
4. **Propiedades de la secuencia de comandos**:
   - `SPREADSHEET_ID` = ID del libro (queda solo en el servidor).
   - `SECRET_KEY` = la misma clave del proyecto actual del libro (así valen los enlaces nuevos y los `?k=`).
   - `BDG_PAGES_URL` = `https://factupos.github.io/Boletatoyoclasicos/`
5. Ejecutar `bdgVerificarInstalacion` (autoriza permisos y comprueba libro, hojas y un enlace de prueba).
6. **Implementar → Nueva implementación → Aplicación web** · Ejecutar como: *Yo* · Acceso: *Cualquier usuario*.
   La cuenta del proyecto debe tener acceso al libro.

### 2. Proyecto del libro (opcional: solo para el formato compacto ?t=)
1. En el libro: **Extensiones → Apps Script → + Archivo → Script** `EnlacesLibro` → pegar `apps-script/dist/EnlacesLibro.gs`.
   No toca la app actual (no tiene `doGet`, no lee ni descarga nada); usa la constante `SECRET_KEY` que ya existe.
2. Propiedad del script `BDG_PAGES_URL` = la misma URL de la página.
3. En la hoja: `=BOLETA_ENLACE(A2; $Z$1; H2)` (A = número, Z1 = fecha de vencimiento, H = código).

### 3. GitHub Pages (repositorio `Boletatoyoclasicos`)
1. Poner la URL `/exec` de BoletaAPI en `site/assets/config.js` → `API_URL`.
2. Subir el repositorio → **Settings → Pages → Source: GitHub Actions**.
   El workflow ejecuta las pruebas y solo publica si pasan.

## Desarrollo local

```bash
npm test          # 31 pruebas: AppSheet k+CD, token, columna H, enlaces heredados, vencimiento (hora Bogotá), AQ2, importes, privacidad
npm run dev       # http://localhost:5173/dev → enlaces de prueba con datos ficticios
DELAY=2000 npm run dev   # simula la latencia de Apps Script
```

El servidor local ejecuta el **código real de `apps-script/src`** dentro de un simulador de Apps Script (`dev/gas-runtime.mjs`)
sobre un libro ficticio (`dev/fixtures.mjs`). No toca el libro real.

## Rendimiento

- `boot.js` lanza la petición a la API antes de cargar CSS y módulos.
- El esqueleto se pinta al instante; en una segunda apertura se muestra la última versión mientras llega la nueva.
- Servidor: configuración en caché y fila de la boleta indexada (una lectura al libro por apertura).
- La imagen se prepara en segundo plano tras el primer pintado, así compartir es inmediato (requisito de Safari).
- Service worker: red primero (siempre la última versión) con caché de respaldo sin conexión; los datos nunca se cachean en él.

## Seguridad

- Ni el ID del libro ni la clave salen de Apps Script (hay una prueba que lo comprueba).
- `API_URL` no se puede cambiar por la URL (evita páginas falsas con datos inventados).
- CSP estricta, `no-referrer` (el token no se filtra a terceros), `noindex`, y los datos se pintan siempre con `textContent`.
- El proxy de imágenes solo sirve las URL que están en el libro (no acepta URL del cliente).
- Las boletas vencidas, pausadas o anuladas (columna H distinta o vacía) no devuelven datos personales.
- El código de la columna H nunca viaja legible: solo su huella, cifrada dentro del token.
- Firma de 80 bits: adivinar un enlace válido por fuerza bruta contra Apps Script es inviable.
- Al anularse una boleta, la página borra también la copia guardada en la sesión del navegador.
- BoletaAPI tiene permiso de hojas de cálculo (lo exige `openById`), pero una prueba garantiza que el código no escribe.
