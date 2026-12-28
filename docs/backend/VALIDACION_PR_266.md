# Validación del PR #266 · «Reabrir» un requerimiento cerrado por error (script 63)

Validador independiente (no implementó el PR), 27/28-dic-2026. Rama `feat/reabrir-requerimiento`, revisada desde
1f12939 (base main 7cb9b6f). Nada se ejecutó en Supabase ni en Render; no se publicó ni se unió.

## Veredicto

**VALIDADO CON CORRECCIONES.** El script, la 3.0 y el backend cumplen las decisiones de Erika del 27-dic-2026 (reabrir:
solo Super administrador con código, motivo obligatorio, auditoría con antes y después; el PDF no se borra). No se halló
ningún error en el código del PR. Las correcciones son SOLO de pruebas: 8 mutaciones propias sobrevivían (7 del script y
1 de la 3.0) y se agregaron los casos que las detectan (commits 1df71bb y 7733e0c). Pendiente aparte: H-1 (§8).

## 1. Script 63 (`supabase/63_reabrir_requerimiento.sql`)

| Comprobación | Resultado | Evidencia |
|---|---|---|
| Una transacción; protección que se detiene sin cambiar nada | Sí | 63:53 `begin`; protección 63:56-86 (tablas, funciones 01/27/39/47, `trg_audit_req` y `trg_req_cierre_guard` activos, guarda del 39 con `req.interno`, tipos de columna, disparador ajeno) |
| Idempotente | Sí | `add column if not exists` 63:89-92; disparador solo si no existe 63:121-126; prueba «repetir el 63 da lo mismo» |
| `security definer` + `search_path` vacío | Sí | 63:131; comprobado antes de confirmar 63:172-181 y en la verificación 63:192-195 |
| Guarda sin `security definer`, sin execute para la app | Sí | 63:99 (`set search_path = ''`), 63:118-119, verificación 63:198-199 |
| Permisos: authenticated sí, anon no | Sí | 63:167-168; 63:177-179; prueba «sin sesión (anon) no puede ni llamarla» (con los permisos por defecto de Supabase simulados) |
| Solo Super administrador con código | Sí, por `current_rol()` | 63:140; `current_rol()` devuelve null para admin sin `aal2` (27:31-33) y para inactivo (27:41); prueba: CI, alcalde, secretario, enlace, admin sin código e inactivo rechazados |
| Motivo 10-1000 (recortado) | Sí | 63:134, 63:143-148; casos vacío, nulo, 9, 1001 y 1000 con espacios |
| Solo cerrados; id inexistente | Sí | 63:149-155 |
| Vacía ORFEO, fecha, ruta y huella; anota motivo, quién, correo y cuándo | Sí | 63:158-162 |
| Marcas `req.interno` / `req.reabrir` solo dentro de la función | Sí: `set_config(..., true)` (local a la transacción) y se apagan al terminar | 63:156-157, 63:164-165. No crea ajustes persistentes `req.%` (la regla del 37) |
| Columnas de la reapertura no se tocan por PATCH | Sí, las cuatro | guarda 63:98-117 (INSERT las vacía; UPDATE las rechaza con usuario) |
| Cierre directo sigue rechazado | Sí, la guarda del 39 no cambia | 39:503-518 |
| Cerrar otra vez con PDF nuevo (guarda del 47) | Sí | prueba: el reabierto se cierra con `2026/2026EE000005_3.pdf` de la misma cuenta; el ORFEO liberado cierra otro |
| PDF viejo | Se queda en el depósito; la fila deja de apuntarlo; la auditoría guarda la ruta | prueba «el PDF NO se borra del depósito» |
| Cadena de auditoría | Íntegra | prueba «la cadena de auditoría sigue íntegra» (0 eslabones rotos) |
| «drop» / «truncate» | No contiene (script, lectura previa ni reversa) | la prueba lo exige |

**Lectura previa** (`supabase/consultas/lectura_previa_63.sql`): «antes del 63», «con el 63» o «A MEDIAS»; cuenta
requerimientos, cerrados, del Excel, reabiertos (con `to_jsonb` para no fallar antes de las columnas), auditoría y
eslabones rotos. Correcta. Tras la reversa sale «A MEDIAS» (la guarda queda apagada): ahora la prueba lo fija.

**Reversa** (`supabase/consultas/deshacer_63.sql`): quita el permiso de la app y DESACTIVA la guarda; conserva columnas.
Mismo patrón que `deshacer_62.sql` (validado en el PR #265). Ver O-1.

## 2. 3.0

- Botón «Reabrir» solo si el detalle recibe `reabrir` (solo `perfil.rol === 'admin'`,
  `frontend/src/features/requerimientos/PantallaRequerimientos.tsx:590-597`) y el requerimiento está cerrado (:164).
- Ventana `frontend/src/features/requerimientos/Reabrir.tsx`: valida con `validarReapertura`
  (`frontend/src/dominio/requerimientos.ts`), manda el motivo recortado (Reabrir.tsx:32) y vuelve a leer requerimientos
  e histórico.
- Adaptadores: Supabase (`rpc('reabrir_requerimiento')`, `frontend/src/datos/supabase/index.ts:1471-1481`), backend
  (`POST /requerimientos/{id}/reapertura`, `frontend/src/datos/api/index.ts:265-270`, en el grupo de escrituras de
  requerimientos :41) y demo (mismas reglas, `frontend/src/datos/demo/index.ts:1662-1690`).

## 3. Backend

- Ruta `POST /api/v1/requerimientos/{id}/reapertura`, solo `Rol.ADMIN`
  (`backend/src/control_entes/modules/requerimientos/api/rutas.py:302-315`), cuerpo con `extra="forbid"`.
- Orden del caso de uso igual al de la base y la 3.0: motivo, existe (404), cerrado (422)
  (`.../aplicacion/casos.py:148-162`). La base repite todo.
- `reabrir_requerimiento` en la lista blanca (`core/sql_permitido.py:155`); columnas en `core/esquema_conocido.py:424-427`;
  errores de la ruta en `core/contrato_openapi.py:105-106`; `openapi.json` al día.
- Paridad B-51: escenarios en `frontend/pruebas/paridad/escenario.ts`, aceptadas y tolerancias ajustadas solo para
  `requerimientos.reabrir`.

## 4. Unión con main

`git merge-base --is-ancestor origin/main HEAD` verdadero, y `git diff --stat origin/main HEAD` es IGUAL a
`git diff --stat origin/main...HEAD`: la rama solo agrega lo suyo; no se perdió nada de main 7cb9b6f (por ejemplo
`supabase/62_corregir_requerimiento.sql` sin diferencias).

## 5. Mutaciones propias (distintas de M1-M10 del implementador)

| # | Mutación | Antes | Después de las pruebas nuevas |
|---|---|---|---|
| V1 | La guarda no protege `reabierto_por_email` | sobrevivía | detectada |
| V2 | La guarda no protege `reabierto_por` | sobrevivía | detectada |
| V3 | La función no apaga `req.interno` al terminar (en la misma transacción se podía reabrir otro con un update directo) | sobrevivía | detectada |
| V4 | Sin la protección de disparador ajeno | sobrevivía | detectada |
| V5 | Sin la protección de tipo de columna | sobrevivía | detectada |
| V6 | Sin la protección «guarda del 39 con req.interno» | sobrevivía | detectada |
| V7 | Control Interno también reabre | detectada | detectada |
| V8 | No anota `reabierto_at` | detectada | detectada |
| V9 | Lectura previa: «con el 63» sin mirar si la guarda está activa | sobrevivía | detectada |
| V10 | Guarda el motivo sin recortar | detectada | detectada |
| V11 | Sin `for update` | sobrevive | EQUIVALENTE en una sola sesión (el update de la función ya bloquea la fila; dos admin a la vez: el segundo ve «no está cerrado» o repite; no se prueba concurrencia en PGlite) |
| V12 | Guarda sin `search_path` fijo | detectada | detectada (la verificación del 63 lo exige, 63:198) |
| F1 | 3.0: «Reabrir» se ofrece a cualquier rol | sobrevivía (la prueba del enlace abre un requerimiento abierto, donde el botón nunca sale) | detectada (prueba nueva con Control Interno en uno cerrado) |
| F2 | 3.0: «Reabrir» también en abiertos | detectada | detectada |
| B1 | Backend: la ruta acepta también a Control Interno | detectada | detectada |

Pruebas agregadas: `tests/reabrir-requerimiento-63.test.mjs` §6b, §8 y el bloque final de protecciones (124 → 146
verificaciones); `frontend/src/app/Requerimientos.test.tsx` caso «Control Interno: en un requerimiento CERRADO no ve
«Reabrir»». Ayudante de mutaciones (fuera del repositorio): carpeta temporal del validador, `mut/mutar.mjs`.

## 6. Salidas reales (equipo del validador)

PGlite 0.5.15 (la misma de frontend/package.json y de .github/workflows/pruebas.yml:20), `CE_PGLITE` apuntando a
`frontend/` de la carpeta principal:

- `node tests/reabrir-requerimiento-63.test.mjs` sobre 1f12939: «OK script 63: 124 verificaciones»; con
  `CE_PROBAR_COMO=antes`: FALLA (como debe). Con las pruebas nuevas: «OK script 63: 146 verificaciones».
- `npm test` (raíz, con PGlite, 0 pruebas omitidas): «OK script 62: 111 verificaciones», «OK script 63: 146
  verificaciones» en las dos zonas; final «Todas las pruebas pasaron en UTC y America/Bogota.», salida 0.
- `npm run formato:revisar` y `npm run lint` (raíz): «All matched files use Prettier code style!», lint sin errores.
- frontend: `npm run tipos` (tsc) sin errores; `npm run lint` sin errores (solo el aviso de boundaries sobre `mode`);
  `npm run formato:revisar` en verde; `tipos:bd:revisar` «tipos de la base al día (29 tablas, 3 vistas, 41 funciones)»;
  `bd:huella:revisar` «Huella del esquema al día con los scripts.».
- frontend `npx vitest run` completo: «Tests 1 failed | 926 passed (927)»: falló
  `pruebas/fronteras.test.ts` a los 36,8 s por tiempo, con pytest corriendo a la vez; repetido solo: «Tests 6 passed (6)».
  `src/app/Requerimientos.test.tsx` con el caso nuevo: «Tests 5 passed (5)».
- backend (uv, Python 3.12, PostgreSQL 17.12 portátil en 127.0.0.1:54329, `CE_EXIGIR_BD=1`): `ruff check` «All checks
  passed!»; `ruff format --check` «299 files already formatted»; `mypy` «Success: no issues found in 298 source files»;
  `lint-imports` «Contracts: 4 kept, 0 broken.»; `openapi --revisar` «openapi.json está al día.»; `pytest` completo
  «1 failed, 4491 passed, 10 skipped, 9 xfailed in 2884.58s»: falló
  `test_historico_api.py::test_ad35_validador_dos_cargas_reales_por_la_api_la_segunda_recibe_409_al_instante` (prueba de
  tiempo, con vitest a la vez; no toca el 63); repetida junto con las de reabrir: «7 passed, 29 deselected».
- Mutación B1 (la ruta acepta también a Control Interno): detectada por
  `tests/permisos/test_matriz_endpoint_rol.py::test_la_tabla_cubre_exactamente_las_rutas_registradas_con_su_politica`.

## 7. Observaciones (bajas, sin corregir)

- **O-1** La reversa desactiva la guarda: mientras esté así, quien tenga UPDATE en requerimientos (la política
  `req_upd`, 01:362) podría escribir a mano las cuatro columnas de la reapertura (no reabrir: el cierre lo sigue
  protegiendo el 39). Es el mismo patrón del 62 y la auditoría lo registra. Mejor opción si alguna vez se usa la reversa:
  dejar la guarda activa y solo quitar el permiso.
- **O-2** `btrim` de la base solo quita espacios; la 3.0 (`trim`) y el backend (`strip`) quitan también saltos de línea y
  tabulaciones. Por la API directa, un motivo de 10 saltos de línea pasaría en la base. Igual que en el 60 y el 62
  (60:120, 62:137); solo el Super administrador llega ahí.
- **O-3** `scripts/trasladar-cuentas/verificar.sql` ahora lee `reabierto_por`: falla en una base sin el 63 (lo dice su
  comentario). Ejecutar el 63 en producción antes de usarlo.

## 8. GitHub

- 1f12939 (del implementador): todas las comprobaciones en verde.
- 1df71bb (pruebas nuevas del 63): todas en verde.
- 7733e0c (caso nuevo de la 3.0): todas en verde; «paridad» falló la primera vez con 1 diferencia sin explicar en
  `historico.radicados · al terminar · admin` a las 05:00:00 UTC (medianoche de Colombia: cambió el día en medio de la
  corrida); el commit no toca la paridad ni el histórico, y al repetir el trabajo pasó. **H-1 (pendiente, no del PR):** la
  comparación de paridad del histórico depende del día y falla si la corrida cruza la medianoche de Colombia; conviene fijar
  la fecha de la corrida (por verificar dónde se toma «hoy» en el escenario).
- Commit final del validador: ver el informe (este documento y el registro de agentes).
