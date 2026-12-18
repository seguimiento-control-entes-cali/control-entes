# Validación del script 58 (PR #218) · candado de `cargar_historico`

Validador: agente distinto del autor, 18-dic-2026. Rama `feat/script-58-candado-historico`, commit revisado `a24d544`.
Archivo validado: `supabase/58_candado_cargar_historico.sql`, md5 `ef9e1d84aaea2627e592b77a27a40eb5` (sin cambios del
validador). Nada se ejecutó que cambie Supabase: solo consultas de lectura.

**Veredicto: VALIDADO CON UNA CORRECCIÓN DE PRUEBAS** (una prueba nueva; el script no cambia).

## 1. Cuerpo igual al vigente salvo el candado

- `diff` entre `16_carga_excel.sql:34-128` y `58_candado_cargar_historico.sql:42-143`: la única diferencia son las líneas
  60-66 del 58 (4 de comentario y el `if not pg_catalog.pg_try_advisory_xact_lock(7270, 1) then raise exception … end if;`).
  Firma `(p jsonb)`, `returns jsonb`, `security definer`, `set search_path = public`, el `revoke … from public, anon` y el
  `grant execute … to authenticated` son los mismos del 16.
- Ningún script posterior reemplaza la función: `grep cargar_historico supabase/[0-9]*.sql` solo la encuentra en el 16, el
  58 y una consulta de verificación del 37 (`37_rol_aplicacion.sql:174`, solo lectura). El `alter function … set
  search_path` del 54 (`54_permisos_minimos.sql:86`) solo alcanza funciones sin argumentos (`%I()`), no a esta. Los
  `alter default privileges` del 54 y 55 no afectan a funciones ya creadas, y `create or replace` conserva dueño y permisos.
- El candado va después de la comprobación de rol y antes de las validaciones, lecturas y el borrado. Observación menor:
  la sección `declare` ya lee el correo de `profiles` (`58:46`) antes del candado; es solo una lectura y no cambia nada.

## 2. Lectura de solo lectura en prueba y producción (18-dic-2026)

Consulta: md5 normalizado (la misma expresión de `58:32`), md5 crudo, `prosecdef`, `proconfig`, dueño y `proacl`.

| Base | Huella normalizada | md5 crudo | security definer | proconfig | dueño | proacl |
|---|---|---|---|---|---|---|
| control-entes-prueba | `dea00bd67df25a653fbbae23e170b2a0` | `0225495f…` | true | `{search_path=public}` | postgres | postgres, authenticated, service_role (X) |
| producción | `dea00bd67df25a653fbbae23e170b2a0` | `637388ab…` | true | `{search_path=public}` | postgres | postgres, authenticated, service_role (X) |

- La huella normalizada de las DOS bases es la del 16 que acepta la guarda (`58:37`): **no bloquea la ejecución**.
- Los md5 crudos difieren del repositorio (`ceb9cf70…`) solo en espacios o comentarios (la normalizada coincide); por eso
  la guarda usa la normalizada. Consecuencia: `deshacer_58` deja el texto del repositorio, no el texto crudo de producción
  (idéntico salvo espacios/comentarios).
- Ninguna de las dos tiene aún el candado (`position('7270' in prosrc)` = false).
- Huellas recalculadas por el validador desde los archivos (node, misma normalización): 16 cruda `ceb9cf70…`, normalizada
  `dea00bd6…`; 58 cruda `89517e4e49a1409fb306a0842b94dad8` (= la nueva de `huella_esquema.json`), normalizada `477f0530…`.

## 3. Mensaje en la 3.0 y reentrada en el backend

- 3.0: `frontend/src/datos/supabase/index.ts:699-709` llama a `sb.rpc('cargar_historico')`; el texto del error no contiene
  «cargar_historico», así que pasa por `errorRequerimiento` (`index.ts:152-162`), cuyo último caso devuelve el mensaje tal
  cual; `VentanaExcel.tsx:157-159` lo muestra con `avisar(mensaje, 'error')`. La persona verá «Hay otra carga del Excel de
  control en curso; intente de nuevo en unos segundos.». Deducido del código; **por verificar en el navegador**.
- Backend: `contexto_bd.py:538-545` toma el candado con `_SQL_TOMAR_CANDADO` en la MISMA conexión y transacción (después
  de `_empezar_como_usuario`), y `repositorio_bd.py:123-124` llama a la función dentro de ese mismo `async with`. Por eso
  la función pide el candado en la misma sesión que ya lo tiene y PostgreSQL lo concede de nuevo; la prueba PGlite
  (sección 1b) lo comprueba. El mensaje del 58 es idéntico a `MENSAJE_CARGA_EN_CURSO` (`repositorio_bd.py:60`); la prueba
  lo compara leyendo el archivo.
- Prueba de dos sesiones en PostgreSQL real: `test_script58_…` (`backend/tests/integracion/test_historico_api.py`), que
  corre en el trabajo `calidad` de `backend.yml` con el servicio postgres 17.12. No pude leer el registro de esa ejecución
  (sin `gh` en este equipo): que no se haya omitido queda **por verificar**; el trabajo terminó en `success`.

## 4. Mutaciones (en la copia del validador; regenerando el 00 en cada una y restaurando; md5 comprobado después)

| Mutación | Resultado |
|---|---|
| M1 quitar el candado | DETECTADA («el 58 usa el mismo mensaje del 409 del backend») |
| M2 `(7270, 1)` → `(7270, 2)` | DETECTADA («durante la carga, la propia transacción tiene el candado (7270, 1)») |
| M3 `pg_try_advisory_lock` (de sesión) en vez de `_xact_` | DETECTADA («al confirmar, el candado se suelta solo») |
| M4 quitar el `grant execute … to authenticated` | **NO DETECTADA** → prueba nueva (abajo); ya DETECTADA |
| M5 cambiar la huella del 58 en la guarda | DETECTADA (la repetición se detiene: «no es la del script 16 ni la del 58») |
| M6 cambiar la huella del 16 en la guarda | DETECTADA |

Tras cada mutación: `git checkout -- supabase/` y md5 del 58 = `ef9e1d84aaea2627e592b77a27a40eb5`; 00 = `ec1336ac…`.

Corrección: en `tests/candado-historico-58.test.mjs` (sección 3) se quita la ejecución a `authenticated` y se comprueba que
el 58 la devuelve (5/5 true) y que los permisos quedan iguales a los de antes. Sin el grant la verificación da
`authenticated_puede = false` y la prueba falla.

## 5. Instalador, huella, reversa y palabras prohibidas

- `node scripts/generar-instalador.mjs --revisar`: «supabase/00_instalar_todo.sql está al día». `tests/instalador.test.cjs`:
  68 verificaciones OK.
- `huella_esquema.json`: solo cambia el md5 de `cargar_historico` a `89517e4e…`, igual al calculado del 58.
- `deshacer_58.sql`: el bloque de la función es idéntico letra por letra al 16 (`diff` sin diferencias); misma guarda; la
  prueba comprueba md5(prosrc) = `ceb9cf70…` tras la reversa.
- `grep -i -E "drop|truncate"` en el 58, `deshacer_58` y `lectura_previa_58`: 0 resultados.

## 6. Ejecuciones del validador

- `CE_PGLITE=<frontend con PGlite 0.5.15> node tests/candado-historico-58.test.mjs`: 37 verificaciones OK (antes de la
  corrección) y **39 OK** después. `CE_PROBAR_COMO=antes`: FALLA en «durante la carga, la propia transacción tiene el
  candado (7270, 1) en pg_locks» (correcto). Solo en la zona del equipo; GitHub corre UTC y America/Bogota.
- `npm run formato:revisar` («All matched files use Prettier code style!») y `npm run lint` sin errores (no cubren
  `tests/*.mjs`). No se corrió `npm test` completo (poca memoria).
- GitHub en `a24d544`: 17 comprobaciones `success` (backend-puerta, calidad UTC y America/Bogota, paridad, contenedor,
  frontend ×2, pruebas, npm audit ×2, Trivy, gitleaks, pip-audit, cambios) y `publicar` omitido; PR abierto, `mergeable`
  clean. Las comprobaciones del commit del validador quedan por mirar.

## Pendiente antes de ejecutar

Lectura previa (`lectura_previa_58.sql`) en prueba y producción el mismo día (debe decir «antes del 58» y
`cargas_en_curso = 0`), luego el 58 (5/5 true) y repetir la lectura previa. Por verificar en la app: una carga real desde la
3.0 sigue funcionando y el mensaje se ve con dos cargas a la vez.
