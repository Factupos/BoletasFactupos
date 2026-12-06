# Centro de control de BoletasDG

> Plan aprobado el 2026-12-06 y construido. Referencia, solo de lectura: `C:\Factupos\VendedoresGit` (`PANEL-FACTUPOS.cmd`, `tools/panel/`, `tools/desplegar.js`, `tools/alta.js`).

## Uso rápido
- **Doble clic en `PANEL-FACTUPOS.cmd`.** Se abre una ventana con todas las empresas. La ventana negra minimizada es el panel: no la cierre mientras publica.
- **Doble clic en `ALTA-EMPRESA.cmd`.** Es el mismo flujo en consola, con un menú: 1) Actualizar todas · 2) Alta · 3) Estado · 4) Volver atrás · 5) Conectar BoletaAPI.
- **Primera vez, para publicar BoletaAPI desde aquí:**
  1. Active la API de Apps Script en <https://script.google.com/home/usersettings> con perezrifas8.
  2. En una terminal: `clasp login --user boletas` (con perezrifas8).
  3. En el panel, pulse **Conectar BoletaAPI** (o `node tools/desplegar.js configurar`). Localiza BoletaAPI por la implementación de `API_URL` y guarda `_produccion/boletaapi.json` (fuera de Git, sin claves).
- **Modo práctica:** `node tools/panel/servidor.js --demo`. Usa empresas y trabajos de muestra y no toca Google ni GitHub.
- **Desde una terminal:** `node tools/desplegar.js estado | publicar [--simular] | alta --nombre=X [--simular] | revertir --version=N | configurar | traer`.
- **Código:**
  - `tools/lib.js`: funciones puras y entorno real;
  - `tools/desplegar.js`: flujos;
  - `tools/panel/servidor.js`: servidor y seguridad;
  - `tools/panel/acciones.js`: lista cerrada;
  - `tools/panel/estado.js`;
  - `tools/panel/demo.js`;
  - `tools/panel/web/`.
- **Pruebas:** `tests/panel.test.mjs` (dentro de `npm test`).

## 1. En qué se parece y en qué no a VendedoresGit

| | VendedoresGit | BoletasDG |
|---|---|---|
| Servidor | Un Apps Script **por empresa** (adoptar o crear, revisar, actualizar uno por uno) | **Una sola BoletaAPI** para todas. Se actualiza una vez y sirve a todas |
| Página | Una organización de GitHub **por empresa** | **Un solo repositorio** (`Factupos/BoletasFactupos`), con una carpeta por empresa que sale de `clientes.txt` |
| Empresa | Registro `empresas.json` + proyecto + organización | `clientes.txt` (público) + propiedad `CLIENTE_<nombre>` = `ID_LIBRO\|CLAVE` (solo en BoletaAPI) |
| Clave | Se sube en `SecretoProyecto.gs` al publicar | Nunca pasa por este equipo: la escribe usted en Propiedades del script |

Por eso aquí **no hay «Actualizar» por empresa ni «Crear su página»**. Una publicación lleva el mismo código a todas las empresas a la vez. El alta se reduce a una propiedad y una línea de `clientes.txt`.

## 2. Qué muestra la ventana

**Arriba, «El código»:**
- commit local y si falta subirlo;
- si GitHub tiene cambios que este equipo no tiene (por ejemplo, `clientes.txt` editado en la web);
- cambios sin guardar;
- `dist/` al día.

**Arriba, «Publicado»:**
- **Página:** commit en línea, leído del `sw.js` público (`bdg-<sha8>`) y comparado con el local.
- **BoletaAPI:** versión de la implementación (`clasp list-deployments`) y si su código es igual a `apps-script/dist/BoletaAPI.gs`.
- **Pruebas de GitHub** del commit (`gh run list`).

**Una tarjeta por empresa** (de `clientes.txt`):
- **Página:** `https://factupos.github.io/BoletasFactupos/<nombre>/` responde (en línea / sin publicar).
- **API:** consulta pública `?api=1&cliente=<nombre>` **sin enlace de boleta**. Ya existe y no muestra secretos:
  - `invalid` **con** marca: propiedad bien y libro legible → «lista», con el nombre del negocio y el tema;
  - `invalid` **sin** marca: falta `CLIENTE_<nombre>` o está mal escrita;
  - `error`: la propiedad existe, pero perezrifas8 no puede abrir el libro (falta compartirlo).
- **Valor para AppSheet** (`Script_Boleta`), con botón **Copiar**.
- Botón ⟳ (o la tecla R): vuelve a consultar todo. Son solo lecturas, en paralelo, una ejecución de la API por empresa.

## 3. Botones

| Botón | Qué hace aquí | Automático | Manual (usted) |
|---|---|---|---|
| **Actualizar todas** | Lleva el commit actual a la página y a la API, **sin cambiar ninguna URL** | Ver §4 | Mantener presionado para confirmar |
| **Ensayo** | Hace todas las comprobaciones de verdad (git, `npm test`, `npm run check`, cuenta de clasp, revisión del editor de BoletaAPI) y muestra el plan. **No sube ni publica nada.** Si sale bien, aparece «Publicar de verdad» | Todo | Nada |
| **Nueva empresa** | Alta con un solo dato, el **nombre** (§5) | Validar el nombre, comprobar la API, añadir a `clientes.txt`, commit, push, esperar las pruebas y comprobar la página | Compartir el libro, crear la propiedad, pegar la URL en AppSheet |
| **Comprobar** (en la tarjeta) | Repite la consulta de esa empresa | Todo | — |
| **Volver atrás** | Solo la API: apunta la **misma implementación** a la versión anterior. Va desde el Historial (§6) | Todo | Mantener presionado |
| **Traer cambios** | `git pull --ff-only` cuando GitHub va por delante | Todo | Clic |
| **Historial** | Lo publicado desde este equipo (commit, versión de API antes y después, empresas dadas de alta), con «Volver atrás» | — | — |

No se incluyen «Quitar empresa» ni «Pausar». Pausar ya se hace con `Notificaciones!AQ2` del libro o borrando la propiedad. Quitar un nombre de `clientes.txt` rompe los enlaces ya enviados.

## 4. «Actualizar todas», paso a paso

Se detiene en el primer fallo, dice qué quedó hecho y, al repetir, sigue desde ese punto.

1. **Comprobaciones locales:**
   - sin cambios sin guardar;
   - nada pendiente de traer de GitHub;
   - `npm test` y `npm run check` en verde (este último incluye `dist/` al día).
2. **Cuenta de clasp = perezrifas8**, comparando la huella SHA-256 del correo con la de la configuración local. El correo nunca va a Git.
3. **Revisión de BoletaAPI** (solo lectura). Descarga a una carpeta temporal, fuera de Git:
   - lo publicado (`clasp pull --versionNumber N`);
   - lo que hay en el editor (`clasp pull`).

   Se detiene si el editor tiene cambios sin publicar o si el `deploymentId` no es el de `API_URL` (`site/assets/config.js`).
4. **GitHub:**
   - si hay commits sin subir: `git push`;
   - espera el workflow «Publicar en GitHub Pages» **de ese commit** (pruebas + publicación);
   - comprueba que `sw.js` en línea dice `bdg-<sha8>`.

   Si no hay nada que subir, se salta.
5. **BoletaAPI:**
   - si su código ya es igual a `dist/`, no se toca;
   - si no: `clasp push --force` con `dist/BoletaAPI.gs` y `dist/appsscript.json`, y luego `clasp create-deployment --deploymentId <el de API_URL>` → nueva versión en **la misma URL**.
   - Anota la versión anterior y la nueva en el Historial.
   - Si `appsscript.json` cambió de permisos, se detiene **antes** de publicar: hay que autorizar a mano en el editor (§7).
6. **Comprobación final:** la consulta de §2 a cada empresa, con un resumen de cuáles están listas, cuáles no y por qué.

**Orden:** página primero y API después, porque las pruebas de GitHub son la última barrera. Si fallan, la API no se toca. Entre los dos pasos hay un hueco de segundos en que la página nueva habla con la API anterior. Regla de desarrollo: **la API nueva debe aceptar la página anterior, y la página nueva tolerar la API anterior.**

## 5. «Nueva empresa»

Lo que pide el panel: **solo el nombre** (minúsculas, números y guiones, máx. 32, ni reservado ni repetido). Mientras se escribe, muestra la URL que tendrá. **El panel no pide ni muestra el ID del libro ni la clave.**

1. **Usted, en el libro de la empresa:** compartirlo con perezrifas8 como **Lector**.
2. **Usted, en BoletaAPI:** el panel abre *Configuración del proyecto* de BoletaAPI y ofrece **Copiar** con el *nombre* `CLIENTE_<nombre>`. Usted pega como valor `ID_DEL_LIBRO|SECRET_KEY` (la `SECRET_KEY` del script de ese libro). Para una empresa nueva, lo correcto es una clave propia, no la compartida.
3. **El panel espera** consultando `?api=1&cliente=<nombre>` hasta ver la marca. Muestra el **nombre del negocio** leído del libro para que usted confirme que es el libro correcto. No hace falta «Nueva versión»: la propiedad se lee en cada petición.
4. **Ensayo / Publicar:**
   - el ensayo enseña la línea que se añadirá a `clientes.txt`;
   - publicar (mantener presionado) hace commit «Alta de empresa `<nombre>`», `git push`, espera las pruebas y comprueba que la página responde.
5. **Usted, en AppSheet:** `Notificaciones[Script_Boleta]` = la URL de la empresa (botón **Copiar**).

**Orden:** primero la API (pasos 2 y 3) y después `clientes.txt`. Así nunca queda en línea una página que la API no reconoce.

## 6. Volver atrás

- **API:** `clasp create-deployment --deploymentId <el mismo> --versionNumber <anterior>`. Es instantáneo, afecta a todas las empresas a la vez y la URL no cambia.
- **Página (decisión: no se revierte desde el panel):** se corrige con un commit nuevo y «Actualizar todas». Nunca se vuelve a publicar un commit viejo, porque se perderían las empresas añadidas después.
- El Historial guarda la versión de la API antes y después de cada publicación, y su commit.
- **Consecuencia:** tras revertir la API, la página en línea puede ser más nueva que ella. Por eso rige la regla de compatibilidad de §4: la página nueva debe tolerar la API anterior.

## 7. Qué sigue siendo manual y por qué

| Manual | Por qué |
|---|---|
| Escribir `CLIENTE_<nombre>` (ID y clave) | Es lo único secreto. Automatizarlo obligaría a que la clave pasara por el panel, la línea de comandos y `clasp run`, que además exige un proyecto de Google Cloud propio e implementar BoletaAPI como «ejecutable de API». Más superficie a cambio de 30 segundos |
| Compartir cada libro con perezrifas8 | Lo hace el dueño del libro en Google Drive |
| Pegar `Script_Boleta` en AppSheet | AppSheet no tiene API para esto |
| Autorizar permisos nuevos de BoletaAPI | Google exige el clic «Permitir» en el editor (`bdgVerificarInstalacion` → ▶ Ejecutar). Solo cuando cambian los permisos de `appsscript.json` |
| Primera conexión de clasp con perezrifas8 | `clasp login --user boletas` (una vez) y activar la API de Apps Script en <https://script.google.com/home/usersettings> |
| Mantener presionado para publicar | Es la confirmación |

## 8. Cuentas

| Cuenta | Para qué | Quién la usa |
|---|---|---|
| **GitHub `Factupos`** (`gh`, ya autenticado) | Push, esperar las pruebas y revertir | El panel, tras su confirmación |
| **Google perezrifas8** | Dueña de BoletaAPI. La API se ejecuta como ella («Ejecutar como: yo») y gasta su cuota (≈30 ejecuciones simultáneas para todas las empresas) | El panel vía `clasp --user boletas`, comprobada por huella antes de cada publicación |
| **Cuentas dueñas de los libros** | Tienen el libro y la `SECRET_KEY` | Solo usted, para compartir el libro. El panel nunca las usa |

**Regla:** publicar BoletaAPI **solo** con perezrifas8. Con otra cuenta, la aplicación web podría pasar a ejecutarse como esa cuenta (otra cuota, sin acceso a los libros).

**Configuración local, fuera de Git:** `_produccion/boletaapi.json` con:
- `scriptId`;
- `deploymentId`, que debe coincidir con `API_URL`;
- perfil de clasp;
- huella de la cuenta.

No contiene claves ni IDs de libros. El Historial y los registros completos también van en `_produccion/`. Hay que añadir `_produccion/` a `.gitignore`.

## 9. Riesgos y cómo se cubren

| Riesgo | Cobertura |
|---|---|
| Crear otra implementación cambiaría la URL `/exec` y rompería **todas** las páginas | Solo se usa `--deploymentId` del `API_URL`. Si no coincide, se detiene. No existe acción «nueva implementación» |
| El primer `clasp push` reemplaza el archivo del editor (`Código.gs` → `BoletaAPI.gs`) y borra lo que no esté en `dist/` | Paso 3 de §4: la primera vez, el ensayo enseña la lista de archivos que se borran/añaden y pide confirmar aparte |
| Alguien editó BoletaAPI en el editor | El paso 3 lo detecta y se detiene |
| Cuenta de clasp equivocada | Huella antes de publicar |
| Permisos nuevos en `appsscript.json` | Se detiene antes de publicar y explica la autorización |
| `clientes.txt` editado en la web de GitHub | Bloqueo + «Traer cambios» |
| Dos publicaciones seguidas: el workflow cancela la anterior (`cancel-in-progress`) | Se espera el run **del commit propio** y se informa si quedó cancelado |
| Página y API desacopladas unos segundos | Regla de compatibilidad de §4. Las pruebas de `npm test` cubren el contrato |
| Fuga de secretos | El panel nunca los pide. La salida de clasp se filtra (`token\|secret`). La consulta de estado solo devuelve estado y marca. Pruebas: ningún archivo del panel ni del registro contiene un ID de libro |
| Cuota compartida | El estado hace una ejecución por empresa solo al pulsar ⟳. Nada en bucle salvo la espera del alta, cada 10 s y máx. 10 min |
| Renombrar o quitar una empresa rompe enlaces | El panel no lo ofrece |
| Uso del panel por otro programa | Igual que en la referencia: solo `127.0.0.1`, clave nueva en cada apertura, lista cerrada de acciones, una sola copia, se cierra solo, todo se muestra como texto |
| `SECRET_KEY` compartida Toyo/La Querendona (pendiente de rotar) | Fuera de este trabajo. El alta recomienda una clave propia por empresa |

## 10. Qué se construyó

- `PANEL-FACTUPOS.cmd` y `ALTA-EMPRESA.cmd` en la raíz.
- `tools/panel/`:
  - `servidor.js`, adaptado de la referencia (copia, no dependencia: cada proyecto es independiente);
  - `acciones.js`;
  - `estado.js`;
  - `demo.js` (modo práctica sin Google ni GitHub);
  - `web/`.
- `tools/desplegar.js` (`estado | publicar [--simular] | alta --nombre=X [--simular] | revertir`), que usan el panel y el asistente de consola.
- `tests/panel.test.mjs` en `npm test`:
  - validación de nombres;
  - lista cerrada de acciones;
  - `deploymentId` = `API_URL`;
  - filtro de secretos;
  - plan del ensayo con clasp/gh simulados.
- `.gitignore` + `_produccion/`, y el README «Varias empresas» apuntando al panel.
- Sin cambios en `apps-script/src` ni en `site/`.

## 11. Decisiones del propietario (2026-12-06)

1. `CLIENTE_<nombre>` se escribe **a mano** en BoletaAPI. El panel nunca recibe la clave.
2. `clasp login --user boletas` (perezrifas8) y la API de Apps Script los prepara el propietario. Hasta entonces, el panel muestra «BoletaAPI: sin conexión de clasp» con las instrucciones, y «Actualizar todas» solo puede hacer la parte de GitHub (lo dice antes de empezar).
3. «Volver atrás» = **solo la API** (§6).
4. Se construyen **los dos**: `PANEL-FACTUPOS.cmd` y `ALTA-EMPRESA.cmd`. Ambos usan la misma lógica de `tools/desplegar.js`.
