# Handoff BoletasDG — 2026-12-02 13:29 (BoletasFactupos: varias empresas + fe= original en producción)

## Objetivo
Una sola página (repo Factupos/BoletasFactupos) y una sola BoletaAPI para todas las empresas: alta rápida y actualización masiva. Cerrado y comprobado.

## Hecho (verificado)
- Producción = f559ece (CI success, SW `bdg-f559ecea`). Empresas activas: `toyoclasicos`, `laquerendona` → `https://factupos.github.io/BoletasFactupos/<empresa>/`.
- API: `?cliente=<empresa>` → `bdgUseClient_` (apps-script/src/Api.gs) lee `CLIENTE_<empresa>` = `ID_LIBRO|CLAVE`; clave propia (`bdgSecret_`, Token.gs), libro propio (`bdgSs_`), caché separada (`bdgCk_`). Sin cliente = libro principal (SPREADSHEET_ID), opcional.
- Página: `<meta name="bdg-client">` generado por `dev/build-clients.mjs` desde `clientes.txt` (workflow); localStorage, tema y SW separados por empresa.
- Repo renombrado Boletatoyoclasicos → BoletasFactupos; `Factupos/Boletatoyoclasicos` = solo redirección (Pages legacy, rama main) a /toyoclasicos/ (copia en `migracion/`).
- BoletaAPI publicada por el usuario con el código de afa3792; propiedades OK (`BDG_PAGES_URL` = raíz /BoletasFactupos/, CLIENTE_toyoclasicos, CLIENTE_laquerendona).
- README "Varias empresas" = guía de alta y actualización. `BDG_LEGACY=si` activo en BoletaAPI: `?k=&fe=` (fe = base64url de ddmmaaaa, p. ej. ayer `MDExMjIwMjY`, o firmado; 6720 fechas iguales al decodificador original; el usuario NO quiere otras variables dentro de fe) → vencida/válida comprobado en producción; fe firmado alterado → invalid; `?n=&fe=` sigue bloqueado.

## Decisiones
- Empresa en la ruta → la fórmula de AppSheet no cambia, solo `Script_Boleta`.
- Parámetro `cliente`, nunca `c` → Apps Script responde 400 a `?c=` (comprobado en producción; prueba lo impide).
- Alta hecha por el usuario editando `clientes.txt` en la web de GitHub → al empezar sesión, `git pull`.
- No rotar la SECRET_KEY compartida por Toyo y La Querendona → rompería enlaces enviados; empresas nuevas con clave propia.

## Pruebas
- `npm test` → 47/47 pasaron (tests/clients.test.mjs: aislamiento, caché, desconocidos, aviso sin clave, generador, redirección). CI 46 (la de claves reales se salta sin _referencia/).
- `npm run check` → OK (dist/ al día).
- Producción (curl, solo estado/marca): toyoclasicos ok (TOYOCLASICOS · chrome); laquerendona ok (LA QUERENDONA · royal); cliente inexistente → invalid sin marca; enlace viejo /Boletatoyoclasicos/?k=&CD= → /BoletasFactupos/toyoclasicos/ ok (Chrome).

## Pendiente / siguiente paso
1. Nada obligatorio.
2. Próxima "Nueva versión" de BoletaAPI: pegar `apps-script/dist/BoletaAPI.gs` de f559ece (aviso sin repetir la clave si CLIENTE_* está mal).
3. Rotar la SECRET_KEY compartida (quedó escrita en el chat; el usuario la cambiará luego: rompe enlaces enviados; actualizar CLIENTE_* en BoletaAPI; una clave por empresa). Menor: api.test.mjs '777' puede fallar por azar ~1 %.

## Riesgos / no tocar
- `git push` bloqueado para Claude: el usuario usa `! git push`. BoletaAPI la publica el usuario (perezrifas8). Commits: `git -c user.name=yensramos -c user.email=yensramos@gmail.com`.
- IDs y claves solo en propiedades de BoletaAPI; nunca en repo ni chat (`clientes.txt` y `site/` son públicos). Toyo y La Querendona comparten SECRET_KEY: entre ellas solo separa el código H.
- No renombrar una empresa ya usada (rompe sus enlaces). Límite ~30 ejecuciones simultáneas por cuenta, todas las empresas suman.

```
rama: main | HEAD = origin: f559ece bdgVerificarInstalacion: aviso claro si CLIENTE_* no abre el libro
sin commit: solo .claude/handoff*.md
f559ece aviso claro si CLIENTE_* no abre el libro · a668a01 Update clientes.txt (laquerendona, web)
afa3792 Varias empresas en una sola página y una sola BoletaAPI (BoletasFactupos)
```
