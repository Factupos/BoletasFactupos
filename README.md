# BoletasFactupos (BoletasDG)

Página pública de la boleta (GitHub Pages) que genera una **imagen compartible** (WhatsApp, etc.)
y lee los datos de Google Sheets a través de una **API JSON en Apps Script**.
**Una sola página y una sola API para todas las empresas**: cada empresa tiene su libro, su clave y su tema.

```
/BoletasFactupos/<empresa>/?k=…&CD=…  ──GET ?api=1&cliente=<empresa>&…──▶ BoletaAPI ──▶ libro de esa empresa (solo lee)
   │                                                               ▲ CLIENTE_<empresa> = ID del libro|clave: SOLO aquí
   └─ GitHub Pages (site/ + una carpeta por empresa): estático, sin secretos
```

## Varias empresas

> **Centro de control:** `PANEL-FACTUPOS.cmd` (ventana) o `ALTA-EMPRESA.cmd` (consola) automatizan «Actualizar todas» (push, pruebas, página y BoletaAPI en la misma URL), el alta y la vuelta atrás de BoletaAPI. Ver `docs/PANEL.md`. La tabla de abajo es el procedimiento manual equivalente.

| Acción | Pasos |
|---|---|
| **Alta de una empresa** | 1) BoletaAPI → Propiedades del script → `CLIENTE_<nombre>` = `ID_DEL_LIBRO\|SECRET_KEY_DE_ESE_LIBRO` · 2) ejecutar `bdgVerificarInstalacion` (revisa todos los libros y muestra el valor para AppSheet) · 3) añadir `<nombre>` a `clientes.txt` y publicar (push) · 4) AppSheet de esa empresa: `Notificaciones[Script_Boleta]` = `https://factupos.github.io/BoletasFactupos/<nombre>/` |
| **Actualizar todas** | `git push` (página de todas) + BoletaAPI → *Gestionar implementaciones* → *Nueva versión* (API de todas). Dos pasos fijos, sean 2 o 50 empresas. |
| **Volver atrás** | *Gestionar implementaciones* → elegir la versión anterior (todas a la vez). |
| **Pausar una empresa** | Su `Notificaciones!AQ2` (como siempre), o borrar su propiedad `CLIENTE_<nombre>`. |

- `<nombre>`: minúsculas, números y guiones (máx. 32). No cambiarlo después: rompe los enlaces ya enviados.
- La cuenta de BoletaAPI (perezrifas8) debe tener acceso de lectura a cada libro.
- Tema, logo, afiche, mensaje y botón AY2 salen del libro de cada empresa. La caché del servidor y la copia del navegador van separadas por empresa.
- Capacidad: Apps Script admite ~30 ejecuciones simultáneas **por cuenta** (todas las empresas suman). Con la consulta en vivo cada ~20 s son unas 300 boletas abiertas a la vez; si se queda corto, subir `LIVE_EVERY_MS` (`site/assets/js/main.js`) o repartir empresas en otra cuenta.
- El parámetro se llama `cliente` (Apps Script rechaza `?c=` con error 400).
- Sin `cliente` (página raíz) se usa el libro principal `SPREADSHEET_ID` + `SECRET_KEY` (formato anterior, opcional).

### Migración desde `Boletatoyoclasicos`
GitHub **no redirige** las páginas al renombrar un repositorio. Para no romper los enlaces ya enviados:
1. GitHub → repositorio `Boletatoyoclasicos` → *Settings* → renombrar a `BoletasFactupos`. En local: `git remote set-url origin https://github.com/Factupos/BoletasFactupos.git`.
2. BoletaAPI: `BDG_PAGES_URL` = `https://factupos.github.io/BoletasFactupos/` y `CLIENTE_toyoclasicos` = mismo ID del libro y misma `SECRET_KEY` que hoy → *Nueva versión*.
3. Push → la nueva página queda en `/BoletasFactupos/toyoclasicos/`.
4. Crear un repositorio nuevo `Boletatoyoclasicos` solo con `migracion/Boletatoyoclasicos/index.html` y `404.html` (Pages desde la rama `main`): los enlaces viejos `?k=&CD=` / `?t=` se reenvían conservando sus parámetros.
5. AppSheet de Toyo: `Script_Boleta` = `https://factupos.github.io/BoletasFactupos/toyoclasicos/`; libro de Toyo (si usa `=BOLETA_ENLACE`): su `BDG_PAGES_URL` = la misma dirección.

## Enlace de la boleta

### Desde AppSheet (forma principal, igual que el sistema original)

`https://factupos.github.io/BoletasFactupos/<empresa>/?k=[HMAC]&CD=[Token]`

La fórmula de AppSheet no cambia: solo el valor de `Notificaciones[Script_Boleta]` pasa a ser
`https://factupos.github.io/BoletasFactupos/<empresa>/`. `k` es el HMAC del número (no se puede falsificar) y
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

### Varias boletas en un enlace (`?b=`, desde VendedoresGit)

`<URL de Notificaciones!AV2>?b=<números><firma>` lo genera «📲 Enviar» de VendedoresGit cuando se envían varias
boletas (especificación: `VendedoresGit/docs/ENLACE-VARIAS-BOLETAS.md`): 3 caracteres base62 por boleta y una firma
de 8 (HMAC-SHA256 de `BV1|números|CD de cada boleta` con la clave de la empresa). La empresa se elige igual que con `?k=`.

- **Todo o nada:** si una sola boleta cambió de dueño (H distinta), no existe o la firma no cuadra, no se muestra
  ninguna y el aviso es genérico (no dice cuál falló). H vacía solo con `BDG_LEGACY = si`, como `?k=` sin CD.
- **Tope: 500 boletas por enlace** (`BDG_MULTI_MAX` en Api.gs, el mismo de VendedoresGit). Una sola llamada a la API.
- Página: una casilla por boleta (cada una abre esa boleta sola, con su `?t=`), la ficha del participante si es el
  mismo en todas y los totales. Sin animaciones continuas.
- Imagen compartida: un talón con todas (hasta 6, cada una con su QR; más, casillas compactas y un QR del enlace
  completo) más el afiche B2, arriba o abajo según C7. El celular sale enmascarado («•••• 8508») y cada casilla lleva
  un código corto derivado, nunca el Token H.
- Una sola boleta (`?k=`, `?t=`) se ve y se comparte exactamente igual que antes.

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
| `Notificaciones!B7` | Tema 1–12: 1 Neón 2099 · 2 Imperio Dorado · 3 Carnaval Pop · 4 Aurora Boreal · 5 Fuego Volcánico · 6 Titanio Cromado · 7 Esmeralda Mística (verde) · 8 Atlántida (azul) · 9 Mil y Una Noches (naranja) · 10 Gran Premio (amarillo) · 11 Samurái Carmesí (rojo) · 12 Olimpo (dorado) (página + talón de la imagen; ver `site/assets/js/themes.js`) |
| `Notificaciones!C7` | **Opcional:** dónde va el talón del cliente en la imagen compartida: `Inferior` = debajo del afiche; vacío o `Superior` = arriba. El tamaño de la imagen es el mismo en ambos casos (se aplica en ~1 min) |
| `Notificaciones!AX2` | Dirección de la **página de vendedores** de la empresa (VendedoresGit), p. ej. `https://factuposvt-<empresa>.github.io/`. Con B10 = `Si` es la base del enlace del vendedor. **No** es AY2: AY2 suele ser otra página que no entiende `view`/`pv` |
| `Notificaciones!AY2` | Enlace https de la página para elegir más números → botón "¡Elige más números!" (vacío = sin botón; se relee cada ~2 min o con `bdgLimpiarCache`) |
| `Notificaciones!B8` | `No` desactiva términos |
| `Notificaciones!B10` | **Opcional:** `Si` (o `Sí`) → el botón "¡Elige más números!" abre la **página del vendedor** de esa boleta, en vez de AY2. Vendedor = cédula de `Numero_De_Rifas!C`, buscada en la hoja `Vendedores` (A cédula · C celular). Mismo enlace que genera VendedoresGit: `AX2?view=public&pv=<id público>&p=<celular>` (`pv` = HMAC de `PUB\|cédula` con la clave de boletas; la cédula nunca sale). Sin vendedor, vendedor que no está en `Vendedores`, B10 vacío/`No` o AX2 vacía → AY2 como siempre. El enlace llega ya armado con la boleta: el botón abre al instante (Vendedores en caché 10 min; `bdgLimpiarCache` la borra) |
| `Notificaciones!AQ2` | Fecha de control del servidor (vencida = pausado) |
| `Numero_De_Rifas` | A número · C vendedor (cédula) · D nombre · E teléfono · F dirección · H código · L abonos · M saldo |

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
   - `BDG_PAGES_URL` = `https://factupos.github.io/BoletasFactupos/`
   - `CLIENTE_<nombre>` = `ID_DEL_LIBRO|CLAVE` por cada empresa (CLAVE = la `SECRET_KEY` del script de ese libro).
   - Opcional, libro principal sin empresa: `SPREADSHEET_ID` + `SECRET_KEY`.
5. Ejecutar `bdgVerificarInstalacion` (autoriza permisos y comprueba libro, hojas y un enlace de prueba).
6. **Implementar → Nueva implementación → Aplicación web** · Ejecutar como: *Yo* · Acceso: *Cualquier usuario*.
   La cuenta del proyecto debe tener acceso al libro.

### 2. Proyecto del libro (opcional: solo para el formato compacto ?t=)
1. En el libro: **Extensiones → Apps Script → + Archivo → Script** `EnlacesLibro` → pegar `apps-script/dist/EnlacesLibro.gs`.
   No toca la app actual (no tiene `doGet`, no lee ni descarga nada); usa la constante `SECRET_KEY` que ya existe.
2. Propiedad del script `BDG_PAGES_URL` = la misma URL de la página.
3. En la hoja: `=BOLETA_ENLACE(A2; $Z$1; H2)` (A = número, Z1 = fecha de vencimiento, H = código).

### 3. GitHub Pages (repositorio `BoletasFactupos`)
1. Poner la URL `/exec` de BoletaAPI en `site/assets/config.js` → `API_URL`.
2. Subir el repositorio → **Settings → Pages → Source: GitHub Actions**.
   El workflow ejecuta las pruebas, crea `site/<empresa>/` para cada nombre de `clientes.txt` y solo publica si todo pasa.

## Desarrollo local

```bash
npm test          # 72 pruebas (incl. aislamiento entre empresas y centro de control): AppSheet k+CD, token, columna H, enlaces heredados, vencimiento (hora Bogotá), AQ2, importes, privacidad
npm run dev       # http://localhost:5173/dev → enlaces de prueba con datos ficticios (incluye la empresa ficticia /demo/)
DELAY=2000 npm run dev   # simula la latencia de Apps Script
```

El servidor local ejecuta el **código real de `apps-script/src`** dentro de un simulador de Apps Script (`dev/gas-runtime.mjs`)
sobre un libro ficticio (`dev/fixtures.mjs`). No toca el libro real.

## Rendimiento

- `boot.js` lanza la petición a la API antes de cargar CSS y módulos.
- El esqueleto se pinta al instante; en una segunda apertura se muestra la última versión mientras llega la nueva.
- Servidor: configuración en caché y fila de la boleta indexada (una lectura al libro por apertura).
- `?b=`: las filas se leen en bloques (contiguas = una sola lectura; 100 boletas seguidas = 1 lectura) y la
  posición de las filas queda en caché por enlace (`br:`), como `kr:` con `?k=`. Los valores (abonos, saldo, H) se
  leen del libro en cada consulta: siempre al día.
- La imagen se prepara en segundo plano con los datos frescos del servidor, así compartir es un solo toque (requisito
  de Safari). Siempre JPEG (la abre cualquier celular y app; antes Android enviaba WebP). Mientras llega la respuesta
  se adelantan módulos, fuentes y afiche; el encabezado E2 solo se descarga si hace falta (boleta dibujada).
- Afiche guardado en el dispositivo (Cache Storage `bdg-img-v1`, 6 h, se renueva solo pasada media hora): quien
  comparte muchas boletas de la misma rifa no lo vuelve a descargar.
- Service worker: red primero (siempre la última versión). Si la página sale de la copia (red lenta o sin conexión),
  toda la visita sale de la copia: nunca HTML de una versión con JS de otra. Los datos nunca se cachean en él.
- Navegadores sin `color-mix()` (Android con Chrome anterior a 2023): respaldos legibles en `app.css` (`@supports not`).

## Datos reales al compartir

- La imagen lleva siempre los datos del cliente: talón + afiche; si el afiche no baja (red móvil), un reintento y
  luego la boleta dibujada. Nunca el afiche solo (antes pasaba en Android con la red inestable).
- Solo se comparte lo que el servidor confirmó (`share.js` → `setGate`): con la copia guardada en pantalla el botón
  dice «Actualizando datos…»; sin respuesta del servidor, «Sin conexión · Reintentar» (no comparte).
- Al volver a la página tras más de 8 s (p. ej. después de registrar un abono) se reconfirma antes de compartir;
  al tocar con datos de más de 45 s, primero se reconfirman (`FRESH_MS`, `RECHECK_MS` en `main.js`).
- Pruebas: `tests/share.test.mjs` (botón y respaldos de la imagen) y `tests/sw.test.mjs` (service worker).

## Seguridad

- Ni el ID del libro ni la clave salen de Apps Script (hay una prueba que lo comprueba).
- `API_URL` no se puede cambiar por la URL (evita páginas falsas con datos inventados).
- CSP estricta, `no-referrer` (el token no se filtra a terceros), `noindex`, y los datos se pintan siempre con `textContent`.
- El proxy de imágenes solo sirve las URL que están en el libro (no acepta URL del cliente).
- Las boletas vencidas, pausadas o anuladas (columna H distinta o vacía) no devuelven datos personales.
- El código de la columna H nunca viaja legible: solo su huella, cifrada dentro del token.
- Firma de 80 bits: adivinar un enlace válido por fuerza bruta contra Apps Script es inviable.
- `?b=`: firma de unos 47 bits (formato de VendedoresGit), comparada en tiempo constante; también inviable de
  adivinar contra Apps Script (cada intento es una petición).
- Al anularse una boleta, la página borra también la copia guardada en la sesión del navegador.
- BoletaAPI tiene permiso de hojas de cálculo (lo exige `openById`), pero una prueba garantiza que el código no escribe.
