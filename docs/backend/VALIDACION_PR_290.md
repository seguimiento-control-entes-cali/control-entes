# Validación del PR #290 · «Conectar con ORFEO» (script 71)

Validador distinto del implementador. Rama `feat/boton-conectar-orfeo`, revisada desde el commit `5ee2814`
(base `origin/main` `f96ce02`). Fecha: 30-dic-2026. No se tocó Supabase, no se unió el PR y no se publicó nada.

**Veredicto: VALIDADO CON CORRECCIONES.** El script, las funciones, la tabla, la copia, la 3.0 y el backend hacen lo
que pidió Erika. No hay errores en el código de producción. Se agregaron 2 pruebas para cubrir 2 huecos y se
corrigió 1 frase de `SCRIPT_71.md` que daba un orden de despliegue incompleto.

## 1. Revisión del diff (52 archivos)

| Punto | Resultado | Fuente |
|---|---|---|
| `solicitar_revision_orfeo`: security definer, `search_path=''`, exige sesión y rol admin (con aal2, por `current_rol()` del 27) o control_interno; ejecutable por authenticated y service_role, no anon | Correcto | `71:142-172` |
| `tomar_solicitud_orfeo` y `terminar_solicitud_orfeo`: sin permiso para authenticated ni anon (solo service_role y el dueño) y segunda barrera `auth.uid()` nulo y rol distinto de authenticated/anon | Correcto | `71:175-194`, `:197-238` |
| La comprobación final del script aborta si authenticated/anon pueden ejecutar tomar o terminar, o escribir la tabla | Correcto | `71:565-575` |
| Índice único parcial `orfeo_solicitudes_una_activa` (una sola pendiente o en curso) y manejo de la carrera con `exception when unique_violation` | Correcto (probado con dos sesiones reales, §3) | `71:118-119`, `:160-168` |
| RLS: una sola política SELECT para authenticated con `current_rol() in ('admin','control_interno')`; sin políticas ni permisos de escritura; `revoke all` a public, anon y authenticated | Correcto | `71:121-130` |
| Auditoría encadenada con `audit_trigger` | Correcto | `71:132-139` |
| `revisar_cierre_orfeo` y `cerrar_con_orfeo` reponen el 70 IGUALES salvo el rol | Correcto: el `diff` de los dos cuerpos contra `70_cerrar_con_radicado_orfeo.sql` solo cambia la línea del rol y el texto del error (1 cambio por función). Mismos permisos (`70:344-345`, `:423-424` = `71:501-502` y su par) | `71:241-502` |
| `respaldo_lote`: el `diff` contra el 66 solo agrega `'orfeo_solicitudes'`; no se pierde ninguna tabla ni columna (las 30 del 66 siguen). El 56 no es la versión vigente (la reemplazaron el 60 y el 66) | Correcto | `71:521-552`, `66:133-163` |
| Guardas por huella: 70 o 71 para las dos funciones; 66 o 71 para la copia; tabla con sus 11 columnas; disparador propio | Correcto. Las huellas `251c35d9…`, `be155f4b…`, `ec69f07f…` coinciden con lo que la base calcula (la lectura previa dice «la del 71» en la prueba) | `71:63-95`, `:513-519` |
| Sin «drop» ni «truncate» en el 71, la lectura previa y la reversa | Correcto (`grep -ci` = 0 en los 3) | — |
| `lectura_previa_71`: estados «antes del 71», «con el 71», «revertido (deshacer_71)», «A MEDIAS», «sin el 70» | Correcto, pero sin prueba del caso «70 repetido después del 71» (ver §4, M16) | `lectura_previa_71.sql:24-40` |
| `deshacer_71`: solo quita a authenticated el permiso de pedir; conserva tabla e historia; el 70 repone el cierre solo admin | Correcto | `deshacer_71.sql:83-94` |
| PR #291 (script 72) no reemplaza `respaldo_lote` | Comprobado en `origin/feat/avisos-cada-5-dias` (grep sin resultados): no hay choque de huellas de la copia | — |
| Backend: rutas `POST /requerimientos/orfeo/solicitudes` y `GET …/ultima` con `acceso_roles(ADMIN, CONTROL_INTERNO)`; cierre ORFEO abierto a Control Interno; lista blanca con `solicitar_revision_orfeo` (no tomar ni terminar) | Correcto | `rutas.py` (diff), `sql_permitido.py:158` |
| 3.0: tarjeta solo si `PUEDEN_CONECTAR_ORFEO` (admin, control_interno); `null` para los demás; «Corregir» y «Reabrir» siguen solo de admin | Correcto | `TarjetaConectarOrfeo.tsx:34`, `:59`, `solicitud-orfeo.ts:31`, `PantallaRequerimientos.tsx:503`, `:628` |
| Aviso si falta el 71: función faltante (PGRST202/42883) y tabla faltante (42P01/PGRST205) → «Falta ejecutar … 71» | Correcto en el camino directo a Supabase. Por el backend: por verificar (con la tabla faltante el backend respondería un error de la base; no se probó) | `datos/supabase/index.ts` (diff) |

### Observaciones (no bloquean)

- **O-1 (corregida en el documento).** `SCRIPT_71.md` decía que sin el Manual Deploy «las rutas nuevas dan 404 y la
  3.0 vuelve sola a Supabase». Es cierto para la solicitud, pero NO para «Cerrar con ORFEO» de Control Interno: esa ruta
  ya existe en el backend real (era solo de admin) y respondería **403**, que la 3.0 trata como regla de negocio y no
  vuelve a Supabase (`frontend/src/datos/api/cliente.ts:3-4`, `:123-125`). Orden obligatorio: 71 en Supabase → Manual
  Deploy del backend real → publicar la 3.0. Corregido en `SCRIPT_71.md` §4 paso 4.
- **O-2.** Un Super administrador sin su código (aal1) vería la tarjeta (la condición es solo el rol), pero la base no le
  muestra filas y rechaza la solicitud. En la 3.0 el admin entra con el código; queda como detalle de pantalla.
- **O-3.** La carrera entre dos solicitudes no se puede probar en PGlite (una sola conexión). Se probó aparte en
  PostgreSQL 17.12 real (§3).

## 2. Salidas reales (equipo del validador)

| Comando | Resultado |
|---|---|
| `npm run formato:revisar` (raíz) | «All matched files use Prettier code style!» |
| `npm run lint` (raíz) | sin errores |
| `npm test` con `CE_PGLITE` (raíz, UTC y America/Bogota) | «Todas las pruebas pasaron en UTC y America/Bogota.», exit 0, 0 «OMITIDA» |
| `node tests/conectar-con-orfeo-71.test.mjs` | «OK script 71: 155 verificaciones» (antes de mis pruebas); 163 después |
| `CE_PROBAR_COMO=antes` | falla (AssertionError en «las 9 columnas de la verificación»), como debe |
| frontend `tipos:bd:revisar` | «tipos de la base al día (31 tablas, 3 vistas, 46 funciones)» |
| frontend `bd:huella:revisar` | «Huella del esquema al día con los scripts.» |
| frontend `formato:revisar`, `tipos` (tsc -b), `lint` | verdes (lint solo con el aviso conocido de boundaries `mode`) |
| frontend `vitest run` | «Test Files 147 passed (147) · Tests 969 passed (969)» |
| backend `ruff check`, `ruff format --check`, `mypy` | «All checks passed!», «300 files already formatted», «Success: no issues found in 299 source files» |
| backend `pytest` | «3681 passed, 887 skipped, 9 xfailed» (las omitidas necesitan la base local; en GitHub corren) |

**fronteras.test.ts y Planes.test.tsx.** Pasaron en la corrida completa y en 2 repeticiones aisladas cada una (6/6 y
4/4). En GitHub, `main` (f96ce02 y anteriores) está en verde y las corridas fallidas de esta rama (52764227048 a
52786620568) fallaron por formato, por las pruebas de la copia/instalador y por `test_base_local` (31 tablas), ya
corregidos por el implementador; ninguna por fronteras ni Planes. En una de mis mutaciones (M14c) falló
`Planes.test.tsx › el Informe ejecutivo incluye la sección de planes` con el equipo cargado: es compatible con una
falla intermitente por carga. Que fallen en `main`: no visto; intermitencia bajo carga: por verificar.

## 3. Carrera entre dos solicitudes (PostgreSQL 17.12 portátil, datos inventados)

Se cargaron la tabla, el índice y `solicitar_revision_orfeo` copiados tal cual del 71 (`71:99-120`, `:142-170`) con
`auth.uid()` y `current_rol()` simulados. Sesión A pide y espera 6 s sin confirmar; sesión B pide a los 2 s:

- B quedó esperando ~4 s (13:10:31 → 13:10:35) hasta que A confirmó, y devolvió `nueva = false` con el correo de A;
  al final: 1 solicitud, 1 activa.
- Mutación: sin el bloque `exception when unique_violation`, B falla con «duplicate key value violates unique
  constraint "orfeo_solicitudes_una_activa"». El manejo del 71 es necesario y funciona.

## 4. Mutaciones propias (distintas de las del implementador)

| # | Mutación | ¿Detectada? | Por |
|---|---|---|---|
| M1 | `grant execute` de `tomar_solicitud_orfeo` también a authenticated | Sí | la comprobación interna del 71 («Permisos inesperados… Se deshace todo») |
| M1b | M1 y además quitar esa comprobación y la columna de la verificación | Sí | prueba de conducta: «la app (authenticated) no puede ejecutar tomar» |
| M2 | `grant execute` de `terminar_solicitud_orfeo` a authenticated | Sí | comprobación interna del 71 |
| M3 | índice NO único (quitar «unique») | Sí | verificación `una_sola_activa` false |
| M4 | quitar `req_avisos` de `respaldo_lote` | Sí | huella de la copia / verificación `copia_con_solicitudes` |
| M5 | quitar `orfeo_solicitudes` de `TABLAS` en `functions/respaldo/index.ts` | Sí | `tests/respaldo.test.cjs` |
| M6 | el alcalde puede pedir (rol en la función y en la regla de la tabla) | Sí | «rol sin permiso no pide la revisión (4)» |
| M7 | la política de lectura incluye al alcalde | Sí | «la leen el Super administrador y Control Interno; … alcalde …, no» |
| M8 | quitar `auth.uid() is not null` en tomar | Sí | «con un usuario de sesión tampoco se toma (segunda barrera)» |
| M9 | `deshacer_71` sin el `revoke` | Sí | «la reversa quita el permiso de pedir» |
| M10 | dar `insert` de la tabla a authenticated (y quitar su comprobación) | Sí | verificación `app_solo_lee` |
| M11 | `terminar` sin la revisión de estado (termina dos veces) | Sí | «no se termina dos veces» |
| M12 | `cerrar_con_orfeo` también para secretario | Sí | guarda de huella al repetir el 71 |
| M13 | guardar la nota sin recortar | Sí | «terminada con cifras y nota recortada» |
| M14 | 3.0: `PUEDEN_CONECTAR_ORFEO` con secretario y enlace | Sí | `Requerimientos.test.tsx` (enlace) |
| M14b | 3.0: `PUEDEN_CONECTAR_ORFEO` con solo secretario | **NO** con las pruebas del PR → **prueba nueva** en `ConectarOrfeo.test.tsx` (secretaria y enlace sin tarjeta ni «Cerrar con ORFEO»): ahora Sí |
| M14c | tarjeta visible para el enlace | Sí (indirecto, `Planes.test.tsx`); el enlace no tiene Centro de mando (`menu.ts:30`) |
| M15 | backend: la ruta de solicitud también para el alcalde | Sí | `test_matriz_endpoint_rol.py` (3 fallas) |
| M16 | `lectura_previa_71`: «con el 71» sin comparar las huellas | **NO** con las pruebas del PR → **prueba nueva** en `tests/conectar-con-orfeo-71.test.mjs`: repetir el 70 después del 71 debe dar «A MEDIAS», Control Interno ya no cierra y repetir el 71 lo arregla (8 verificaciones): ahora Sí |
| M17 | `solicitar` sin el «Sin sesión» | Sí | «la API sin usuario no pide la revisión» |
| Carrera | sin `exception when unique_violation` | Sí | prueba manual de dos sesiones (§3); PGlite no puede |

## 5. Cambios del validador (commit propio)

- `tests/conectar-con-orfeo-71.test.mjs`: 70 repetido después del 71 → «A MEDIAS», Control Interno sin cierre, 71 otra
  vez → «con el 71» (155 → 163 verificaciones).
- `frontend/src/app/ConectarOrfeo.test.tsx`: secretaria y enlace sin «Conectar con ORFEO» ni «Cerrar con ORFEO».
- `docs/backend/SCRIPT_71.md`: orden del despliegue (O-1) y cifra de verificaciones.
- Este documento y la fila en `docs/datic/REGISTRO_AGENTES.md`.

Sin cambios en el 71, la lectura previa, la reversa ni la función respaldo. md5 (contenido de Git):

| Archivo | md5 |
|---|---|
| `supabase/71_conectar_con_orfeo.sql` | `6967fe7ce585a2eb4013191d1998c3ed` |
| `supabase/consultas/lectura_previa_71.sql` | `bba7753b7b420946fdc795f7523e4d66` |
| `supabase/consultas/deshacer_71.sql` | `adc72b9e52f66fc129e194733892246a` |
| `supabase/functions/respaldo/index.ts` | `e604d29be4f20ddd512228be24ab5547` |

## 6. Para ejecutar después (no lo hizo el validador)

1. `control-entes-prueba`: `lectura_previa_71` («antes del 71») → 71 (9/9 true) → lectura previa («con el 71», copia «la
   del 71», mismos conteos) → función respaldo de esta rama → ensayo deshecho.
2. Producción igual.
3. Manual Deploy de `control-entes-backend` **antes** de publicar la 3.0 (O-1).
4. Publicar la 3.0.
5. Si alguien repite el 70, repetir el 71.
