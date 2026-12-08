# Validación independiente del PR #108 (7-dic-2026)

Rama `chore/seguridad-dependencias` (commit revisado 26d15b3): `SECURITY.md` y `.github/dependabot.yml`. Agente
validador distinto del autor; solo lectura de la rama y de `origin/main` 0eca619, sin tocar Supabase ni ajustes de
GitHub.

## `.github/dependabot.yml`

- `npx prettier --check SECURITY.md .github/dependabot.yml`: «All matched files use Prettier code style!».
- `version: 2` y cinco entradas en `updates` (`dependabot.yml:4-42`). Ecosistemas `npm`, `uv`, `docker` y
  `github-actions`: la referencia de opciones de GitHub
  (https://docs.github.com/en/code-security/dependabot/working-with-dependabot/dependabot-options-reference) menciona
  `uv`, Docker y GitHub Actions, y para Actions pide «use the value `/`», como `dependabot.yml:36`.
- Las carpetas existen en la rama: `/` (`package.json`, `package-lock.json`), `/frontend` (`package.json`,
  `package-lock.json`), `/backend` (`pyproject.toml`, `uv.lock`, `Dockerfile` con 3 `FROM` fijados por digest,
  `backend/Dockerfile:10,12,26`).
- `groups` bien formados: identificador (`raiz`, `frontend`, `backend`, `acciones`) con `patterns: ['*']`
  (`dependabot.yml:11-13,19-21,27-29,40-42`); los identificadores cumplen la regla de la referencia (empiezan y terminan
  con letra).
- Que la versión 0.13.12 de uv del proyecto sea leída por Dependabot: **por verificar** en GitHub tras unir (pestaña
  Insights → Dependency graph → Dependabot).

## `SECURITY.md`

- Sin datos personales: no hay nombres de personas, correos, teléfonos ni cédulas; el responsable figura como oficina
  (`SECURITY.md:4`).
- Afirmaciones comprobadas: versión del backend 0.1.0 (`backend/pyproject.toml:3`) y de la app 2.6.2
  (`package.json:3`); RLS probada rol por rol (`tests/rls.test.mjs`, que la CI corre con PGlite,
  `.github/workflows/pruebas.yml:15-21`); bitácora que no se puede editar ni borrar (`supabase/01_schema.sql:219-226`);
  única clave publicable y `datos_privados/` y `.env` ignorados (`.gitignore:7,14`); demo con datos ficticios
  (`npm run dev`, CLAUDE.md «Comandos»). «La dirección vieja muestra solo el aviso de traslado»: según CLAUDE.md (paso 2
  del retiro de sentisalud, 6-dic-2026), no comprobable desde el repositorio.
- **Por verificar:** que el reporte privado de vulnerabilidades esté activado en el repositorio (Settings → Code
  security); `SECURITY.md:19-22` ya ofrece una alternativa si no aparece. El plazo de 5 días hábiles
  (`SECURITY.md:30`) es un compromiso de servicio: confirmarlo con la responsable y con DATIC.

## Observaciones (no se corrigieron: no son defectos pequeños de este PR)

1. **Choque con el PR #84:** la rama `ci/revision-vulnerabilidades` también crea `.github/dependabot.yml` (semanal,
   con etiquetas). Al unir uno, el otro tendrá conflicto: decidir cuál queda y cerrar o ajustar el otro.
2. **SheetJS no lo actualizará Dependabot:** `xlsx` se instala desde un archivo local (`package.json:23`,
   `frontend/package.json:31`, `file:…/vendor/npm/xlsx-0.20.3.tgz`); su revisión sigue siendo manual (y cada cambio exige
   las comparaciones en dos zonas horarias de CLAUDE.md).
3. **Hallazgo F-3 solo en parte:** Dependabot actualiza las versiones de las acciones, pero no las fija por huella SHA;
   `pruebas.yml:10-11` sigue con `actions/checkout@v4` por etiqueta. F-3 queda abierto.
4. Los grupos con `'*'` juntan en un solo PR cambios mayores y menores; si un PR mensual rompe pruebas, conviene separar
   las versiones mayores (opción `update-types` de los grupos).

## Veredicto

**APROBADO CON OBSERVACIONES** (resolver el choque con el PR #84 antes de unir).

## Ajuste tras la validación (7-dic-2026, Claude coordinador)

Por la observación 1 (choque con el PR #84): se quitó `.github/dependabot.yml` de este PR. El PR #84
(`ci/revision-vulnerabilidades`) ya traía un Dependabot más completo (semanal, etiquetas, prefijo de commit) y el flujo
de revisión de vulnerabilidades; queda como el único. Este PR solo agrega `SECURITY.md`, que ahora remite al #84.
