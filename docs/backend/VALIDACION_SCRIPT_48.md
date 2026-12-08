# Validación del script 48 · Activar una cuenta solo por la función gestion-cuentas (O1)

- Fecha: 7-dic-2026. Validador independiente (no escribió el 48).
- Rama validada: `fix/activar-solo-por-funcion-48`, commit `3bb1c5f` (sobre main `a5e3ebe`). Rama del validador:
  `validar/script-48`. El validador NO cambió código del 48: su rama solo agrega este informe.
- No se tocó Supabase (ni prueba ni producción).

## Veredicto: APROBADO

Sin correcciones al script, la lectura previa, la reversa ni la prueba. Quedan 4 observaciones (sección 5), ninguna
impide unirlo ni ejecutarlo; la V-3 (errores sin revisar en gestion-cuentas) debe quedar como tarea aparte.

## 1. Pruebas repetidas (salidas reales)

| Comando | Resultado |
|---|---|
| `npm run formato:revisar` | `All matched files use Prettier code style!` |
| `npm run lint` | sin errores (`✓ JavaScript extraído en build/lint/app.js`, ESLint sin salida) |
| `node tests/activar-solo-por-funcion-48.test.mjs` con CE_PGLITE, TZ=UTC | `194 verificaciones OK` |
| ídem, TZ=America/Bogota | `194 verificaciones OK` |
| `npm test` completo con CE_PGLITE (0 omitidas) | ver §1.1 |
| `node scripts/generar-instalador.mjs` | `✓ supabase/00_instalar_todo.sql: 6744 líneas` y `git status` sin cambios: el 00 de la rama es copia fiel |
| GitHub Actions en `3bb1c5f` | `pruebas`, `frontend (UTC)` y `frontend (America/Bogota)`: success (API check-runs). `frontend` corre `npm run verificar`, que incluye `bd:huella:revisar` (`frontend/package.json:18,23`): `huella_esquema.json` al día |

### 1.1 npm test completo

Primera corrida: falló SOLO por una verificación que el validador había agregado (ver §4); todo lo demás pasó en las dos
zonas. Se retiró esa verificación (commit en `validar/script-48`) y se repitió: resultado en §6.

## 2. Mutaciones (la prueba debe fallar sin la corrección)

Cada mutación se aplicó al 48 y al 00 con `sed`, se corrió la prueba y se restauró con `git checkout`.

| Mutación | Resultado |
|---|---|
| M1: agregar `'authenticated'` a la lista de `current_user` | El 00 NO instala: `Autoprueba 48 (activar por UPDATE) fallida: dio «NO SE RECHAZÓ». Se deshace todo.` |
| M2: quitar la condición (`or (tg_op = 'UPDATE')`, ningún UPDATE se revisa) | El 00 NO instala: misma autoprueba fallida |
| M3: dejar el disparador desactivado (`disable trigger` en el paso 3) | La prueba falla: `AssertionError: lectura previa después del 48` |
| Quitar el 48 entero (`CE_PROBAR_COMO=con48 CE_LISTAR_FALLAS=1`) | `Fallas (21)`: el admin activa por UPDATE, por INSERT con política abierta, por upsert y con otro rol; y al revés, con el 48 esas mismas operaciones salen 42501 |

Las mutaciones M1 y M2 las detecta la autoprueba del propio script (48:129-182) antes de la batería: es lo que se busca,
porque esa autoprueba también corre en Supabase.

## 3. Seguridad

### 3.1 Caminos para saltarse la guarda

| Camino | Resultado | Fuente |
|---|---|---|
| UPDATE de activo junto con otra columna | Rechazado: la guarda mira `new.activo`/`old.activo` sin importar las demás columnas | 48:99; prueba «admin activa la cuenta auto-registrada con rol y dependencia» |
| upsert (INSERT … ON CONFLICT DO UPDATE) | Rechazado (el BEFORE INSERT ve `activo = true`) | prueba «upsert que activa», 21 fallas sin el 48 |
| INSERT con activo = true | Sin política de INSERT ya lo niega la RLS; con una política abierta a propósito, la guarda lo rechaza | prueba §2 de la batería |
| Otro rol no superusuario (p. ej. bypassrls) | Rechazado | prueba «otro rol (sin ser superusuario) NO activa con el 48» |
| Funciones security definer que escriben profiles | Solo `handle_new_user`, que crea INACTIVO (`45_cuentas_nuevas_inactivas.sql:118-124`). `grep` de `update|insert into|merge into … profiles` en `supabase/[0-9]*.sql`: además solo `01_schema.sql:61` (versión vieja de handle_new_user, la reemplaza el 45) | grep del validador |
| SQL dinámico en funciones security definer | Único `execute format('insert into public.%I …')`: `pm_reinsertar` (`20_norma_cgsc_y_memoria.sql:284-296`), limitada a 7 tablas `pm_*` y sin EXECUTE para authenticated (`:297`). No alcanza profiles | grep del validador |
| Desactivar el disparador | Requiere ser dueño de la tabla; authenticated no lo es | PostgreSQL (`ALTER TABLE` exige dueño) |
| `set role` / `set_config('role', …)` desde una sesión de usuario | Ver V-1 (§5): no es un hueco del 48 | — |
| El backend | Solo LEE profiles: `grep` de `update|insert` + `profiles` en `backend/src`: 0 resultados | grep del validador |

### 3.2 `current_user` es la comprobación correcta

- PostgREST (documentación oficial, `docs/references/auth.rst` del repositorio PostgREST/postgrest, sección «JWT-Based
  User Impersonation»): «When a request contains a valid JWT with a role claim PostgREST will switch to the database role
  with that name for the duration of the HTTP request» y lo hace con `SET LOCAL ROLE user123;`. Por eso, dentro de una
  función NO security definer, `current_user` es el rol del token.
- Supabase (https://supabase.com/docs/guides/database/postgres/roles): `authenticated` «is the role which the API
  (PostgREST) will use when a user *is* signed in»; `service_role` «is used by the API (PostgREST) to bypass Row Level
  Security».
- Supabase (https://supabase.com/docs/guides/api/api-keys): «Secret keys authorize access to your project's data through
  the built-in `service_role` Postgres role»; la llave `service_role` heredada es «Legacy version of secret keys». Con
  esto queda respondido en la documentación el punto 1 de «Por verificar» de `docs/backend/SCRIPT_48.md` (también para
  `sb_secret_…`); la comprobación en el proyecto real sigue siendo la del §7.
- Una función security definer cambia `current_user` a su dueño también para los disparadores que provoca: por eso el
  48 lista esas funciones en la lectura previa (7) y por eso se revisó §3.1.

### 3.3 `search_path = ''`

La función solo usa `new`, `old`, `tg_op`, `current_user` (palabra reservada de SQL, no depende del search_path) y
`pg_catalog.pg_roles` calificado (48:96-111). Las 194 verificaciones pasan con esa configuración, y
`huella_esquema.json` registra `"search_path=\"\""`. No rompe nada.

## 4. Lo que NO se rompe

- **3.0, «Otras cuentas»**: `guardarOtraCuenta` (`frontend/src/dominio/cuentas.ts:107-124`) guarda con `activo: false`
  cuando hay que activar y luego llama a `gestionar('activar')`; `guardar` hace `update(c)` (`frontend/src/datos/supabase/index.ts:1009-1012`).
  Desactivar y guardar una cuenta ya activa siguen permitidos (pruebas «desactivar», «guardar una cuenta YA activa»,
  «Otras cuentas: …»). `PantallaCuentas.tsx:335-350` recarga la lista tras guardar. Si la lista estuviera vieja y alguien
  hubiera desactivado la cuenta en otra pestaña, el `update` con `activo = true` saldría 42501 y la 3.0 mostraría el
  texto de la guarda (`errorRequerimiento`, `index.ts:96-106`, cae en `ErrorDatos('otro', m)`): comportamiento correcto.
- **Gestión de cuentas / gestion-cuentas**: escribe profiles con el cliente `admin` (llave de servicio, `index.ts:57-59`)
  = `service_role`: pasa. Pruebas «gestion-cuentas invitar / activar / desactivar / volver a activar».
- **handle_new_user (45)**: crea inactivo; la guarda no actúa (prueba «45 sigue»).
- **backend**: solo lee; sus pruebas preparan cuentas como `postgres` superusuario (`backend/tests/integracion/preparar_bd.py:100-106`,
  `test_directorio_api.py:292-296`; imagen `postgres:17.12` con `CE_PG_ADMIN_URL` postgres, `.github/workflows/backend.yml:55-67`):
  pasan por `rolsuper`. El flujo backend corre en todo PR que toque `supabase/**` (`backend.yml:3-5,20`): **por verificar**
  en GitHub cuando se abra el PR (el validador no corrió la integración del backend en el portátil).
- **2.6.2**: activaba directo (`src/js/04-capa-de-datos.js:580`) pero está retirada (CLAUDE.md, hallazgo 3 de la matriz).

Nota del validador: intentó agregar una verificación «authenticated no toma service_role con `set_config('role', …)` /
`SET ROLE`». En PGlite falló (`set_config` devolvió `service_role`) porque PostgreSQL revisa el permiso de `SET ROLE`
contra el usuario de SESIÓN, y en PGlite la sesión es superusuario. La prueba no medía lo que pretendía y se retiró. De
ahí sale la observación V-1.

## 5. Observaciones (no bloquean)

- **V-1 (informativa, no es del 48).** El permiso de `SET ROLE` se revisa contra el usuario de sesión. En Supabase la
  sesión de PostgREST es `authenticator`, que según la documentación de Supabase «is used to validate a JWT and then»
  cambia al rol del token; para poder cambiar a `service_role` debe ser miembro de él (PostgREST: «GRANT user123 TO
  authenticator»). Si alguna función expuesta permitiera a una sesión ejecutar `set_config('role', …)` o `SET ROLE`,
  pasaría esta guarda… y también toda la RLS. Hoy ninguna lo hace: `grep set_config` en `supabase/[0-9]*.sql` solo
  encuentra `'pm.interno'` (13, 18, 19), y PostgREST no expone `pg_catalog`. Recomendación: mantener la regla «ninguna
  función de `public` llama `set_config('role', …)`» (se podría agregar a una prueba del esquema).
- **V-2 (baja).** La lectura previa (7) busca escrituras con una expresión sobre el texto literal; no ve SQL dinámico.
  Revisado a mano en §3.1 (solo `pm_reinsertar`, que no alcanza profiles). Sugerencia: además listar las funciones
  security definer con `execute` en su código.
- **V-3 (media, fuera del 48, ya anotada por el implementador).** `gestion-cuentas` no revisa el error de
  `admin.from('profiles').update(...)` en `index.ts:215` (activar_invitar), `:241` (cambiar correo, pone `activo: true`),
  `:306` y `:312` (desactivar/activar). Si una escritura fallara, la función respondería éxito. Con el 48 no deberían
  fallar (service_role), pero si algún día la función usara otra llave, «Activar» diría «listo» y la cuenta seguiría
  inactiva sin aviso. Tarea aparte: revisar `error` en las 4 y responder 500; requiere desplegar la función (aprobación).
- **V-4 (baja).** Los disparadores BEFORE se ejecutan por orden alfabético. Hoy el único BEFORE de profiles es el del 48
  (`trg_audit_profiles` es AFTER, `01_schema.sql:233`). Un disparador BEFORE futuro con nombre posterior que cambiara
  `activo` correría después de la guarda. La lectura previa (4) ya pide revisarlo; conviene recordarlo en el diseño.

## 6. Repetición final de `npm test` (con la prueba original)

`npm test` con `CE_PGLITE` sobre la rama del validador (código igual a `3bb1c5f`; solo cambia este informe), 7-dic-2026
20:45 a 21:05 aprox. Salida real (extracto):

```
activar-solo-por-funcion-48.test.mjs: 194 verificaciones OK        (UTC)
activar-solo-por-funcion-48.test.mjs: 194 verificaciones OK        (America/Bogota)
Todas las pruebas pasaron en UTC y America/Bogota.
npmtest exit=0
```

Ninguna suite se omitió (con `CE_PGLITE` las pruebas de PGlite corren; la del 48 imprime «se omite» solo sin esa
variable, `tests/activar-solo-por-funcion-48.test.mjs:14`).

## 7. Por verificar en Supabase real (lo hace quien ejecute, con la lectura previa)

1. Lectura previa (3): `estado_guarda = 'no existe'`; (4) solo `trg_audit_profiles`; (7) solo `handle_new_user`.
2. Lectura previa (8): si `postgres` puede tomar `authenticated` (si no, el 48 avisa con NOTICE y la autoprueba con
   sesión de usuario queda solo en PGlite).
3. Después del 48: verificación 6/6 true.
4. En la app (prueba y luego producción): «Activar» desde Gestión de cuentas y desde «Otras cuentas» (debe activar por la
   función); desactivar desde «Otras cuentas»; y un intento directo por la API con la sesión del Super administrador
   (debe salir 42501). Esto último confirma en el proyecto real que `current_user` es `authenticated` con PostgREST y
   `service_role` con la llave de la función.
5. Opcional (V-1): `select pg_has_role('authenticator', 'service_role', 'member')` para dejar anotado el estado.
