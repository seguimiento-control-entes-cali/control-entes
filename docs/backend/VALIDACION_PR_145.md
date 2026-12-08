# Validación del PR #145 · Revisión senior del backend (8-dic-2026)

Validador independiente (no escribió la revisión), 8-dic-2026. Rama `docs/revision-senior-backend-8dic`, commit
revisado `5fc749c`; todas las citas se compararon contra `main` 156b004 (worktree aparte en ese commit).

## Veredicto

**APROBADO CON CORRECCIONES.** Las más de 60 citas `archivo:línea` revisadas (lista abajo) apuntan a lo que dice el informe; los 12
hallazgos están sustentados por el código citado. Única corrección: el informe decía que la meta de 240 usuarios era
una propuesta sin confirmar; Erika la decidió el 8-dic-2026 (PR #144). Corregido en `REVISION_SENIOR_8DIC.md:178`
(tabla de RS-6) y `:265` (§4, punto 9).

## RS-1 · conteo propio de viajes a la base (lectura del código en 156b004)

Toda ruta con rol pasa por `Politica.__call__`: `core/permisos.py:139-140` llama `perfiles.obtener(sesion)`, que abre
`contexto_de_usuario(..., solo_lectura=True)` (`core/perfiles_bd.py:52-53`). Los datos se leen en OTRA transacción
(p. ej. `modules/requerimientos/infraestructura/repositorio_bd.py:104`). Cada `contexto_de_usuario`
(`core/contexto_bd.py:451-477`):

| # | Viaje | Fuente |
|---|---|---|
| 1 | `BEGIN` (con `readonly`) | `contexto_bd.py:456` |
| 2 | `set_config` de claims, sub y `statement_timeout` | `:457`, `:87-91` |
| 3 | `set local role authenticated` | `:458`, `:92` |
| 4 | identidad inicial (una consulta) | `:459` → `:333` |
| 5 | la consulta del llamador | — |
| 6-7 | verificación antes de confirmar: estado de transacción + `auth.uid()` | `:473` → `:335`, `:349` |
| 8 | `COMMIT` | salida de `conexion.transaction` |
| 9-11 | al devolver: `verificar_estado_limpio`, `discard all`, `verificar_tras_reinicio` | `core/bd.py:76-79`, `:107` |

11 por transacción × 2 transacciones = **22**, coincide con el informe. Que devolver la conexión espera el reinicio
también se comprobó en asyncpg 0.32.0 (versión de `backend/uv.lock:81-82`): `asyncpg/pool.py:1055`
(`await asyncio.shield(ch.release(timeout))`) y `:269-272` (`await self._con._reset()` y `await self._pool._reset(...)`;
el informe cita `:270-273`, una línea corrida, sin cambiar el sentido). El candado del histórico (`:460`) suma un
viaje solo en esa ruta. Nota: existe ya la rama `fix/backend-rs1-menos-viajes` (vista en `git fetch`), no revisada aquí.

## Citas verificadas contra 156b004 (más de 60)

Correctas: `core/permisos.py:210-219`, `:139-144`; `main.py:259-261`, `:228-241`; `core/bd.py:21`, `:52-68`, `:63-68`,
`:76-79`, `:105`; `core/contexto_bd.py:77`, `:87-92`, `:100-104`, `:278-282`, `:335`, `:338-342`, `:349`, `:359-405`,
`:451-454`, `:456-473`; `core/perfiles_bd.py:26-28`, `:52-53`, `:65-67`; `core/supabase_auth.py:52-62` (topes,
`crit/jku/jwk/x5u/x5c`), `:94-106` (sin redirección), `:151-169` (sin simétricas ni `d`, RSA ≥ 2048), `:333-359`
(`iss`, `aud`, `role`, `iat`, `nbf`, `sub`), `:56` (1024 entradas); `core/config.py:62-67`, `:106`;
`core/cabeceras_seguridad.py:32-34`; `core/transacciones.py:1-6`; `core/limite_frecuencia.py:1-13`, `:10-12`;
`core/registro.py:138-148`; `modules/requerimientos/aplicacion/casos.py:93-99` (solo `except ErrorDeNegocio`: RS-8
confirmado); las tres copias de lectura con tope (`catalogos/api/rutas.py:269-276`,
`planes/api/rutas_avances_documentos.py:120-127`, `requerimientos/api/rutas.py:187-198`: RS-10 confirmado);
`historico/infraestructura/repositorio_bd.py:122`; `backend/Dockerfile:41` (sin `--workers`), `:21` (`--no-dev`),
usuario 10001 (`:28-29`, `:34`); `backend/pyproject.toml:19` (`httpx2`), 4 contratos de `lint-imports`
(`grep -c` = 4); `tests/integracion/conftest.py:80-86` (pool de una conexión); las 5 pruebas de §2.1 (líneas 290, 253,
126, 307 y 1705 son las funciones descritas); `supabase/01_schema.sql:188` y `41_auditoria_oculta_celular.sql:119`
(`pg_advisory_xact_lock(727001)`); `docs/backend/PLAN_CONSTRUCCION.md:293`, `:296` (B-44 `[B]`);
`GUIA_PRUEBA_REAL_B41.md:75-84` (puerto 6543); `PREGUNTAS_ABIERTAS.md:13` (P-06), `:26` (P-18);
`HOJA_DE_RUTA_README.md:151` (P25); `DISENO_BACKEND.md:232-240` (métricas, §9), `§13.5` (5,3 ms, línea 459);
`INSTALACION_SERVIDOR.md:50`, `:75`, `:214-215`; `AUDITORIA_DATIC_BLOQUE_C.md:72` (AD-9), `:76` (AD-20).
Conteos de §5 repetidos: `core/*.py` = 5580 líneas, `sql_permitido.py` = 944, `test_candados_sql.py` = 1779;
`grep -rniE "metric|prometheus" src` solo da palabras de la lista blanca SQL (`asymmetric`, `symmetric`).

Matiz menor (no se cambió): `supabase/16_carga_excel.sql:31-32` es el disparador de auditoría de `historico_cargas`;
sustenta que la carga del histórico pasa por `audit_trigger` (y por tanto toma el candado), no el candado en sí.

## Por verificar (no se repitió)

- La batería completa (2951/4/9 en unitarias, contrato y permisos; 839 + 1 intermitente en integración; 61 al
  repetir): no se volvió a correr por la memoria del portátil. La cifra de integración (840 casos con PostgreSQL local)
  es distinta de la «111 integración» del expediente (`VALIDACION_PR_140.md:202`), que es otra selección; no se
  contradicen, pero conviene decir cuál es cuál al presentarlo.
- Comportamiento de Supavisor (RS-2), latencia real (RS-1, RS-6) y procedencia de `httpx2` (RS-11): como dice el informe.

## Pruebas

Solo documentos. `npm run formato:revisar` y `npm run lint` antes del push (salida en la entrega del validador).
