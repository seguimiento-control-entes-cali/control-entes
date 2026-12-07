# Validación del script 47 (PDF del soporte propio, riesgo residual del 46) · PR #114

Validador independiente (no lo implementó), 7-dic-2026. Rama `fix/soporte-path-propio-47`, recibida en 3a2b7ae (base
aab8def); puesta al día con `origin/main` ca3bf11 (unión 3cbf82e, sin choques: main solo traía documentos y
`scripts/expediente-pdf.mjs`). No se tocó Supabase (ni prueba ni producción): todo en PGlite con datos inventados.

## Veredicto

**APROBADO CON OBSERVACIONES.** El 47 cierra el riesgo de `VALIDACION_SCRIPT_46.md` §5 en las dos funciones, no cambia
nada más de ellas y no rompe el camino legítimo de la 3.0 ni de la 2.6.2. La prueba tenía **dos huecos** (2 de 8
mutaciones sobrevivían) y la protección «security definer» no se probaba de verdad; se corrigieron (sección 6). La
lectura previa ganó dos comprobaciones que el 47 necesita y que la prueba no puede simular (sección 7). El script 47 y su
reversa **no cambiaron**: sus huellas siguen siendo las del implementador.

## 1. Copia fiel de las funciones vigentes (diff línea a línea)

Se extrajeron `39_alinear_permisos_planes.sql:181-219` y `47_soporte_path_propio.sql:108-154` (cerrar_requerimiento), y
`40_suscribir_y_autovalidacion.sql:325-375` y `47:161-221` (pm_reportar_avance), y se compararon con `diff`:

```
cerrar_requerimiento:  25a26,33  (solo se AGREGAN 47:133-140: comentario + el bloque if … raise … end if)
pm_reportar_avance:    43a44,53  (solo se AGREGAN 47:204-213)
```

Ninguna línea de las versiones del 39 y del 40 cambia ni se mueve; lo nuevo va después de todas las revisiones y antes
del `update`/`insert`. Firma, `security definer`, `search_path = public` y permisos (47:156-157 = 39:487-488;
47:223-224 = 40:378-379) iguales. Ninguna otra función se reemplaza.

## 2. ¿Otro camino que escriba `soporte_path` con una ruta ajena?

Búsqueda de `soporte_path` en `supabase/*.sql` (sin el 00), `backend/`, `frontend/src`, `src/js` y `supabase/functions`:

- **Escriben**: solo `cerrar_requerimiento` (vigente: 47; antes 01:301, 22:116, 36:94, 39:211) y `pm_reportar_avance`
  (vigente: 47; antes 13:255, 22:195, 39:167, 40:370).
- `requerimientos`: `authenticated` tiene insert/update (01:378), pero el disparador `req_cierre_guard` (39:503-518)
  rechaza `soporte_path` no nulo al insertar y todo cambio de `soporte_path` al actualizar si hay usuario
  (`auth.uid()` no nulo) y no está la marca `req.interno` que solo pone `cerrar_requerimiento`.
- `pm_avances`: `authenticated` solo tiene SELECT (13:226); no hay políticas de escritura (13:222).
- `pm_restaurar` (20:334-373) copia filas de la bitácora; solo Super administrador o Control Interno: fuera del alcance.
- `backend/`: no llama a ninguna de las dos funciones salvo la lista de funciones permitidas
  (`backend/src/control_entes/core/sql_permitido.py:152,158`); no sube a «soportes» (el almacén real es B-34, aún no
  existe: `backend/src/control_entes/core/almacen.py:1-20`). **Nota para B-34**: debe subir con el token del usuario
  (como dice su diseño, `almacen.py:3-5`); si subiera con `service_role`, `owner` quedaría nulo y el 47 rechazaría ese
  PDF.
- `supabase/functions/respaldo/index.ts:127,129` solo LEE `soporte_path` para el inventario.
- `frontend/src/datos/demo/index.ts` escribe `soporte_path` solo en la demo local (sin Supabase).

Conclusión: no queda otro camino para un usuario normal.

## 3. Formato de ruta contra el código que sube

- 3.0, requerimiento: `frontend/src/datos/supabase/index.ts:1040` → `rutaSoporte` (`frontend/src/dominio/requerimientos.ts:208-215`):
  NFD, quita marcas diacríticas, reemplaza todo lo que no sea `[A-Za-z0-9._-]` por `_`, corta a 60 y arma
  `<vigencia>/<seguro>_<Date.now()>.pdf`. Siempre cumple `^<vigencia>/[A-Za-z0-9._-]*_[0-9]+[.]pdf$` (47:134), incluso con
  radicado vacío (`2026/_123.pdf`, por eso `*` y no `+`). Tildes, «ñ», espacios, barras y mayúsculas se aceptan: la
  prueba cierra el radicado `Rad 47/Ñandú` con la ruta `2026/Rad_47_Nandu_<hora>.pdf` (prueba, sección 7).
- 2.6.2: `src/js/04-capa-de-datos.js:393-398` (mismo saneamiento) y `src/js/19-planes-de-mejoramiento.js:840`.
- 3.0, avance: `frontend/src/datos/supabase/index.ts:662` → `pm/<plan>/<acción>_<Date.now()>.pdf`; cumple
  `^pm/<plan>/<acción>_[0-9]+[.]pdf$` (47:207). Los uuid llegan de la base en minúsculas, igual que `::text`.
- El regex de PostgreSQL es sensible a mayúsculas y `$` es fin de texto (un salto de línea final no pasa).

## 4. Flujo legítimo y reintentos

- Subida con `upsert: false` (`index.ts:663-666` y `:1043`; `04-capa-de-datos.js:401`): nunca reemplaza un objeto.
- Cada intento arma un nombre nuevo con `Date.now()` (index.ts:662 y :1040), así que reintentar tras un error no
  reutiliza la ruta. Un avance devuelto se reporta de nuevo subiendo otro PDF: la app no tiene forma de reusar el viejo
  (`reportar` solo arma ruta si hay archivo, `index.ts:661-667`).
- Tras un error la app intenta borrar el PDF (`index.ts:679` y `:1054`), pero «soportes» no tiene política de borrado
  (solo `soportes_read` 01:393/46:81, `soportes_ins` 01:395 y `soportes_ins_pm` 13:391, cerrada por 39:117): el objeto
  queda huérfano, con dueño = quien lo subió. Es anterior al 47 y no lo empeora (un huérfano propio sí se puede usar
  después, y es legítimo). Que Storage devuelva éxito sin borrar: **por verificar**.
- Super administrador: sube y cierra en la misma sesión → `owner` = su cuenta → pasa (prueba).

## 5. Huellas recalculadas (PGlite, scripts aplicados en orden)

Script propio del validador (carpeta temporal): 00 sin el 47 → huellas; luego las dos funciones reescritas con CRLF y
dos espacios al final de cada línea; luego el 47.

```
ANTES (00 sin 47):      cerrar 72cdc857b380ebc130aae2d32b59bf2f (cruda dfdde9a1…)  reportar e2deb0b76519667ad09f21eee788cc24 (cruda 78dfb855…)
ANTES con CRLF+espacios: mismas normalizadas 72cdc857… / e2deb0b7… (crudas 7d351c83… / cc56f44c…)
47 sobre la versión CRLF: {"funciones_security_definer":true,"huella_cerrar":true,"huella_reportar":true,"permisos_cerrar":true,"permisos_reportar":true,"storage_tiene_owner":true}
DESPUÉS y 00 completo:  cerrar 496adffa7773249c59097e68ce106af3 (cruda 2c44a9ca…)  reportar 1666d07794bfff07dc12c07e10e7c567 (cruda 8856b55d…)
```

Coinciden con 47:74-75, 47:238/241, la lectura previa y `deshacer_47.sql`; las crudas, con `huella_esquema.json`. La
normalización es la del 41/44/45 (quita CR y espacios/tabuladores al final de línea). 0 apariciones de «drop» en el 47,
su reversa y su lectura previa (`grep -ci`).

## 6. Mutaciones y defectos corregidos en esta validación

Cada mutación quita una comprobación, **recalcula la huella** y la reemplaza en el 47, la reversa y la lectura previa,
regenera el 00 y corre la prueba con `CE_LISTAR_FALLAS=1` (así solo la batería puede detectarla, no la guarda):

| Mutación | Antes de la corrección | Después |
|---|---|---|
| M1 cerrar: sin formato | detectada (6 fallas) | detectada |
| M2 cerrar: sin `owner = auth.uid()` | detectada (8) | detectada |
| M3 cerrar: sin «ya usada en requerimientos» | detectada (2) | detectada |
| M4 cerrar: sin «ya usada en pm_avances» | **NO detectada** | detectada (2) |
| M5 reportar: sin formato | detectada (4) | detectada |
| M6 reportar: sin `owner = auth.uid()` | **NO detectada** | detectada (6) |
| M7 reportar: sin «ya usada en requerimientos» | detectada (2) | detectada |
| M8 reportar: sin «ya usada en pm_avances» | detectada (2) | detectada |
| M9 guarda: sin `p.prosecdef` (47:91) | **NO detectada** | detectada |

Correcciones en `tests/soporte-path-propio-47.test.mjs`:

1. **(Media, hueco de la prueba)** M6: ningún caso de avance usaba una ruta con el formato correcto, sin registrar y de
   otra cuenta. Se agregaron 3 casos: PDF que subió un compañero de la misma dependencia, PDF de otra dependencia con
   radicado, objeto sin dueño.
2. **(Baja)** M4: caso «PDF propio ya anotado (a mano) en un avance no sirve para cerrar un requerimiento».
3. **(Baja)** M9: la prueba «sin security definer» corría sobre una función ya desconocida (la detenía la huella, y el
   regex aceptaba cualquiera de los dos mensajes). Ahora devuelve la versión del 47, le quita `security definer`, exige
   el mensaje exacto «no es security definer» y que la función no haya cambiado.
4. **(Media, supuesto no comprobado)** La revisión de `owner` solo sirve si no puede haber dos objetos con la misma ruta
   en el depósito. En Supabase eso lo garantiza un índice único sobre `(bucket_id, name)`; la tabla simulada de las
   pruebas no lo tenía. La prueba ahora lo crea (como en Supabase) y agrega el caso «crear una copia propia de la ruta
   ajena choca con el índice único». En el proyecto real: **por verificar** con la lectura previa (7).

5. **(Alta, rompía GitHub)** En 3a2b7ae fallaban `calidad (UTC)`, `calidad (America/Bogota)` y `backend-puerta`
   (paso «Pruebas»). Repetido en local: `backend/tests/unit/test_b27_sigue_al_js.py:35` fija la huella SHA-256 de
   `tests/rls.test.mjs` y el 47 lo cambió. Se revisó el cambio caso por caso: el JS (`tests/rls.test.mjs:172-174`) y el
   backend (`test_rls_por_el_backend.py:299-317`) hacen lo mismo (dejan el PDF con owner = secretario de A y cierran con
   `2026/soporte_1765000000000.pdf`); el total sigue en 173. Huella actualizada a `5c5def00…` con su historia.

Resultado: 197 → 231 verificaciones; `CE_PROBAR_COMO=antes` sigue fallando (54 fallas listadas), o sea, la prueba falla
sin la corrección.

## 7. Cambios en la lectura previa (`supabase/consultas/lectura_previa_47.sql`)

- (2) columna nueva `dueno_lee_objects` = `has_table_privilege(dueño, 'storage.objects', 'select')`: `bypassrls` no
  basta; sin el permiso SELECT todo cierre o avance con PDF fallaría con «permission denied». Probado en PGlite: con un
  dueño sin permiso sale `false`.
- (7) consulta nueva `unico_bucket_nombre`: índice único sobre `(bucket_id, name)`. Probado en PGlite: `false` sin el
  índice y `true` con él.

## 8. Riesgos que quedan (no bloquean)

- Dos llamadas simultáneas de la MISMA cuenta con el MISMO PDF propio podrían pasar las dos la revisión (b) (no hay
  índice único en `soporte_path`; los `for update` son sobre filas distintas). Solo afecta a archivos propios; gravedad
  baja.
- Rutas ya guardadas que no cumplan el formato: el 47 no toca datos; la lectura previa (5) las cuenta.
- La revisión (a) depende de que Storage anote `owner` al subir con sesión: verificado en producción el 7-dic para
  «soportes» 1/1 (CLAUDE.md, ejecución del 46, V-1); en `control-entes-prueba`, **por verificar** con una subida real.

## 9. Comandos y salidas reales (CE_PGLITE = carpeta `frontend`, de una en una)

```
node tests/soporte-path-propio-47.test.mjs         → OK script 47 (PDF del soporte propio): 231 verificaciones en PostgreSQL (PGlite)
node tests/permisos-planes-39-40.test.mjs          → permisos-planes-39-40.test.mjs: 716 verificaciones OK
node tests/rol-nulo-niega.test.mjs                 → rol-nulo-niega.test.mjs: 130 verificaciones OK
node tests/rls.test.mjs                            → OK: 173 verificaciones de permisos (RLS) rol por rol en PostgreSQL
node tests/soportes-por-dependencia-46.test.mjs    → OK script 46 (soportes por dependencia, S-1): 114 verificaciones en PostgreSQL (PGlite)
node tests/instalador.test.cjs                     → OK: 55 verificaciones del instalador completo (00_instalar_todo.sql)
node scripts/generar-instalador.mjs                → ✓ supabase/00_instalar_todo.sql: 6542 líneas (sin cambios frente a la rama)
npm run bd:huella (frontend)                       → huella sin cambios (53 funciones, 60 políticas)
node scripts/tipos-bd.mjs --revisar (frontend)     → tipos de la base al día (27 tablas, 3 vistas, 34 funciones)
npm run formato:revisar                            → All matched files use Prettier code style!
npm run lint                                       → sin errores
npm test                                           → Todas las pruebas pasaron en UTC y America/Bogota. (47: 231 en cada zona)
backend: ruff check / ruff format --check / mypy / lint-imports → All checks passed / 154 files already formatted / Success: no issues found in 153 source files / Contracts: 4 kept, 0 broken
backend pytest completo (CE_EXIGIR_BD=1, PostgreSQL 17 portátil) ANTES de la corrección 5 → 1 failed (test_b27_sigue_al_js), 2020 passed, 9 xfailed
backend pytest tests/integracion/test_rls_por_el_backend.py → 7 passed
backend pytest tests/unit/test_b27_sigue_al_js.py DESPUÉS de la corrección 5 → 3 passed; ruff check y format --check → All checks passed / 1 file already formatted
```


## 10. Comprobaciones de GitHub

En 3a2b7ae (rama recibida): calidad (UTC), calidad (America/Bogota) y backend-puerta en ROJO (paso «Pruebas»; causa en la sección 6, punto 5); frontend, pruebas y cambios en verde. En edbcefa (esta validación): en curso al entregar; POR VERIFICAR que queden en verde antes de unir.

## 11. Lista exacta para ejecutar en `control-entes-prueba` y después en producción

1. `supabase/consultas/lectura_previa_47.sql`, esperado:
   - (2) las dos funciones `cuantas` = 1, `estado` = «antes del 47», `security_definer` = true,
     `configuracion` = `{search_path=public}`, `dueno_bypassrls` = true, `dueno_lee_objects` = true;
   - (3) una fila `owner | uuid`;
   - (4) `objetos_sin_owner` bajo frente a `objetos_soportes` (producción el 7-dic: 1 objeto, con owner);
   - (5) anotar `req_fuera_de_formato`, `av_fuera_de_formato` y `hay_rutas_repetidas` (informativo);
   - (6) permisos: solo `postgres`, `authenticated` (y `service_role` si existía antes) con EXECUTE; sin `anon` ni PUBLIC;
   - (7) `unico_bucket_nombre` = true. **Si sale false, NO ejecutar.**
   Si algo no coincide, detenerse.
2. Ejecutar `supabase/47_soporte_path_propio.sql` (no contiene «drop»). Verificación final: las 6 columnas en true
   (`funciones_security_definer`, `huella_cerrar`, `huella_reportar`, `permisos_cerrar`, `permisos_reportar`,
   `storage_tiene_owner`).
3. Repetir la lectura previa: las dos funciones «dejada por el 47»; conteos de (4) y (5) iguales a los de antes.
4. Antes y después (producción): filas de `audit_log` y 0 eslabones rotos, 204 requerimientos, 3 planes (o los valores
   del día), sin cambios.
5. En prueba, ensayo de punta a punta con una cuenta ficticia (V-1): subir un PDF desde la 3.0 y cerrar un
   requerimiento → cierra; volver a usar esa ruta con otra cuenta o en otro requerimiento → «El PDF del soporte no es
   válido…». En producción, por verificar en la app con el primer cierre real.
6. Reversa solo con aprobación: `supabase/consultas/deshacer_47.sql` (todo en true; vuelve el riesgo §5 del 46).
