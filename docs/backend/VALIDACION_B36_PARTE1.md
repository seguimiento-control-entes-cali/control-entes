# Validación de B-36 parte 1 (lectura de planes)

Validador independiente (agente distinto del implementador), 7-dic-2026. Rama de validación `validar/b36-parte1`, creada
desde `origin/feat/backend-b36-planes` (commit `dd119a8`, que ya incluye `origin/main` a5e3ebe). Todo corrió en el
PostgreSQL portátil local (puerto 54329, datos ficticios, zona del equipo). No se tocó Supabase, ni `main`, ni se borró
ningún archivo. Rutas validadas: `GET /api/v1/planes/datos`, `GET /api/v1/planes` y `GET /api/v1/planes/{plan_id}`.

## Veredicto: APROBADO CON CORRECCIONES

El código de la lectura es correcto y no encontré ningún defecto de seguridad ni de paridad. Las «correcciones» son tres
cosas pequeñas, ya hechas en esta rama (sección 7): una prueba unitaria que faltaba (dos mutaciones de la lista
pasaban todas las pruebas SIN base de datos), una cita de línea imprecisa y el aviso de la cita de `CLAUDE.md`. Lo que
queda por verificar con Supabase real está en la sección 8.

## 1. Repetición de pruebas (salidas reales)

Comandos desde `backend/` con `uv` (el mismo orden que `.github/workflows/backend.yml:81-93`).

| Comprobación | Salida real |
|---|---|
| `uv run ruff check` | `All checks passed!` |
| `uv run ruff format --check` | `182 files already formatted` (commit `dd119a8`, antes de mis cambios) |
| `uv run mypy` | `Success: no issues found in 181 source files` |
| `uv run lint-imports` | `Contracts: 4 kept, 0 broken.` |
| `uv run python -m control_entes.herramientas.openapi --revisar` | `openapi.json está al día.` |
| `CE_EXIGIR_BD=1 uv run pytest tests/unit tests/permisos tests/contrato -q` (commit `dd119a8`, sin mis cambios) | `1652 passed, 9 xfailed in 160.65s (0:02:40)` (los 9 xfail son los «límites conocidos» de `test_candados_sql.py`, igual que dijo el implementador) |
| `CE_EXIGIR_BD=1 uv run pytest tests/integracion/test_planes_api.py -q` (base aparte, lista blanca de SQL encendida) | `40 passed in 105.29s (0:01:45)` |
| Integración completa (`CE_EXIGIR_BD=1 uv run pytest tests/integracion -q -rs`), una sola vez, al final | `670 passed in 1481.21s (0:24:41)`, sin ninguna omitida (`-rs` no listó omisiones; con `CE_EXIGIR_BD=1` faltar la base sería error). Mismo número que dijo el implementador (670). Corrida con mi rama (commit `dd119a8` + mi prueba nueva) |
| Suite sin base, de nuevo, con mi prueba nueva y al final | `1654 passed, 9 xfailed in 122.40s (0:02:02)`; `ruff check`: `All checks passed!`; `ruff format --check`: `182 files already formatted` |


## 2. Mutaciones (cada una debe hacer fallar alguna prueba)

Cada mutación se aplicó sobre una copia limpia del commit `dd119a8`, se corrió la prueba indicada y se restauró el
archivo con `git checkout`. Las salidas están en el scratchpad del validador (`vb36/*.txt`); aquí el resultado real.

| # | Mutación | Qué pruebas la atraparon (salida real) |
|---|---|---|
| M1 | **El detalle de un plan trae lo de TODOS los planes** (`repositorio_bd.py`, `detalle()` usa `_relacionados_todos(bd)` en lugar de `_relacionados_de(bd, plan)`; es la que el implementador no logró atrapar) | Integración: `5 failed, 35 passed in 83.69s`: `test_detalle_de_p1_trae_solo_lo_que_cada_rol_ve[admin]`, `[alcalde]`, `[ci]`, `[secB]` y `test_detalle_de_p3_para_b_trae_su_hallazgo`. Pruebas SIN base del implementador (`tests/unit` + `tests/contrato`): NO la atrapan (hueco real). Con mi prueba nueva `test_el_detalle_de_un_plan_solo_pide_lo_de_ese_plan`: `1 failed, 46 passed` (falla en `assert all(parametros == (UUID(plan),) ...)`). |
| M2a | **Lectura sin `set local role`**: `datos()` toma la conexión del pool directo (`self._transacciones._pool_de_la_app.acquire()`) | `tests/unit/test_candados_sql.py`: `2 failed, 422 passed, 9 xfailed in 61.04s`: `test_el_codigo_de_la_aplicacion_cumple_los_candados` y `test_un_archivo_prohibido_sembrado_en_una_copia_del_arbol_hace_fallar_la_revision`. El candado de código lo rechaza ANTES de llegar a la base. |
| M2b | La misma, pero con el pool conectado como administrador (para que lea con privilegios) | `40 errors in 130.19s`: el propio `crear_pool` lo rechaza: `ConexionNoPermitida: El backend debe conectarse como ce_app, no con otro rol.` (`core/bd.py`). Segunda barrera confirmada; la mutación no llega a leer. |
| M2c | La misma que M2a pero dejando leer TODO a `ce_app` en la base de la prueba (`grant select` y una política `using (true)` para `ce_app` en las 8 tablas; es una lectura «privilegiada» equivalente) y con el candado de código sin correr | Integración: `3 failed, 37 passed in 126.98s`: `test_datos_cada_rol_ve_solo_lo_suyo[secA]`, `[enlA]` y `[secB]` (ven lo que no es suyo). Es la prueba de DATOS (no la de código) la que atrapa la fuga. |
| M3a | **Quitar una tabla de `datos()`** (`prorrogas=[]` en `_relacionados_todos`) | Integración: `4 failed, 36 passed in 94.85s`: `test_datos_cada_rol_ve_solo_lo_suyo[admin]`, `[alcalde]`, `[ci]` y `test_datos_es_lo_mismo_que_postgrest_daria_a_la_supervision`. Pruebas sin base del implementador: NO la atrapan (hueco real). Con mi prueba nueva `test_datos_y_planes_leen_todo_lo_visible_sin_parametros`: `1 failed, 74 passed` (esperaba 9 consultas). |
| M3b | Quitar una tabla de la lista `TABLAS` (sin `INFORMES`) | Sin base: `3 failed, 68 passed`: `test_se_leen_las_mismas_tablas_y_con_el_mismo_orden_que_la_3_0`, `test_las_tablas_son_las_de_la_correspondencia` y `test_datos_y_planes_leen_todo_lo_visible_sin_parametros` (esta última, mía). |

Conclusión: las 3 mutaciones pedidas hacen fallar pruebas. Las del implementador solo cubrían M3b y las de columnas, tipos y
orden; M1 y M3a se atrapaban únicamente con la integración (que necesita base). Con la prueba nueva también las atrapa la
suite sin base, que es la que siempre corre en GitHub aunque falle la integración.

## 3. Seguridad (b)

Fuente: `backend/src/control_entes/modules/planes/infraestructura/repositorio_bd.py`, `api/rutas.py`,
`core/transacciones.py`, `core/contexto_bd.py`.

1. **Ninguna ruta lee sin el rol del usuario.** Las 3 rutas piden `acceso_cualquier_rol()` (`rutas.py`: `datos`, `planes`,
   `detalle`), y `RepositorioPlanesBd` solo recibe un `TransaccionesDeUsuario` (`repositorio_bd.py`, clase y
   `abrir(solo_lectura=True)` en `datos()`, `planes()` y `detalle()`). Busqué `pool`, `acquire` y `asyncpg.connect` en
   `modules/planes/`: ninguna coincidencia en el código fuente. Probado: M2a (candado de código), M2b (pool no `ce_app`)
   y M2c (prueba de datos) y mi prueba unitaria nueva (las tres operaciones abren con `solo_lectura=True`). Dentro de
   `contexto_de_usuario` el rol es `set local role authenticated` (`core/contexto_bd.py`, `_SQL_CAMBIAR_ROL`) con
   `request.jwt.claims` y `request.jwt.claim.sub`, y la base decide con las políticas.
2. **Enlace de otra dependencia y cuenta inactiva no ven nada.** Integración (`40 passed`): `secB` (otra dependencia) solo ve
   `P1` y `P3` con lo suyo (`ESPERADO["secB"]`), `enlA` no ve `P2` (lo creó el secretario de A, `pm_planes_read`, 28:199) y
   la cuenta inactiva recibe 403 en las 3 rutas (`test_la_cuenta_inactiva_no_ve_nada`); sin sesión, 401
   (`test_sin_sesion_es_401`). Revisé que el caso del enlace de OTRA dependencia con el mismo rol lo cubre `secB`
   (misma política para `secretario` y `enlace`: `28:196-203`, `28:218-224`, `13:208-221`); no existe una cuenta «enlace de B»
   en los datos ficticios, por eso lo anoto como cobertura por equivalencia de política, no por una prueba propia.
3. **El 404 no revela si el plan existe.** `repositorio_bd.detalle()` pide el plan con la identidad del usuario; si la RLS no
   lo deja ver devuelve `None` y `casos.detalle` lanza `NoEncontrado("El plan no existe")`: el mismo texto y código para un plan
   inexistente y para uno ajeno (`test_detalle_de_un_plan_ajeno_o_inexistente_es_404`: 7 casos, 4 de ellos 404 y en esos comprueba el texto). Un id que no
   es UUID da 422 (no revela nada de la base).
4. **Datos personales.** No hay columna de celular en ninguna de las 8 tablas (se comparó con `supabase/huella_esquema.json`:
   la búsqueda de `cel|tel|correo|email|cedula|nit` encontró solo `archivo_documentos.subido_email`, `pm_avances.reportado_email`,
   `pm_avances.revisado_email`, `pm_informes_avance.documento_id` y `pm_planes.nit`). El celular vive en `profiles` y estas rutas
   no lo leen. Los tres correos (institucionales de quien subió, reportó o revisó) SÍ salen en la respuesta; salen igual en la 3.0
   por PostgREST con `select('*')` (`frontend/src/datos/supabase/index.ts:566-581`), así que el backend no expone nada nuevo;
   los `created_by`, `reportado_por`, `revisado_por`, `subido_por` y `formulacion_enviado_uid` son UUID de usuario (también salen
   en PostgREST). Es candidato para el enmascarado de B-38 (P13), no un defecto de B-36 parte 1.
5. La lectura no escribe en la auditoría (`test_la_lectura_no_cambia_nada_ni_escribe_en_la_auditoria`).

## 4. Paridad con la 3.0 (c)

Fuentes leídas: `frontend/src/datos/contratos/index.ts:308-309` (`datos(): Promise<DatosPlanes>`),
`frontend/src/datos/supabase/index.ts:564-628` (`datos()`), `frontend/src/dominio/planes.ts:167-185` (`DatosPlanes`).

| Punto | 3.0 | Backend | Resultado |
|---|---|---|---|
| Tablas leídas | planes, hallazgos, acciones, avances, traslados, prórrogas, informes, documentos (`index.ts:584-606`) | `TABLAS` del módulo; `test_se_leen_las_mismas_tablas_y_con_el_mismo_orden_que_la_3_0` lee el TypeScript | igual |
| Columnas | `select('*')` (`index.ts:566-581`) | todas las columnas de `huella_esquema.json`, con su tipo y nulos (`test_las_columnas_del_backend_son_las_de_la_huella`, 8 tablas); cada fila == `to_jsonb(fila)` de PostgreSQL | igual |
| Orden | `.order(orden).order('id')`: planes `fecha_suscripcion`, hallazgos y acciones `orden`, el resto `created_at` | el SQL de cada tabla termina en `order by alias.<orden>, alias.id`; `test_el_sql_de_cada_tabla_trae_todas_sus_columnas_y_el_orden_de_la_3_0` (8 tablas × 2 consultas) y `test_el_orden_es_el_de_la_3_0` (integración, 8 listas) | igual |
| `v19`, `v20`, `v28`, `v31` | `true` si la columna o las tablas existen (`index.ts:596-615`) | siempre `true` (`rutas.py`, `SCRIPTS_19_20_28_31`); `test_las_columnas_que_la_3_0_pregunta_...` comprueba que las columnas existen en la huella; integración comprueba `(True, True, True, True)` | igual para el esquema con los scripts 01 a 47 |
| `traslados` | `null` si la lectura falla (`index.ts:588-593`) | nunca `null`; lista vacía para secretario y enlace (RLS) | compatible: la 3.0 acepta `Traslado[] \| null` y lista vacía (`planes.ts:173`) |
| Interfaz `DatosPlanes` | campos de `planes.ts:167-185` | `DatosPlanesRespuesta` tiene exactamente esos campos y todos `required` (`test_datos_es_el_datos_planes_de_la_3_0`) | igual |
| Interfaces por tabla | `Plan`, `Hallazgo`, ... | cada respuesta ⊇ interfaz y los campos obligatorios de la interfaz que son nulos en la base declaran `\| null` (`test_la_respuesta_cubre_la_interfaz_de_la_3_0`) | igual |
| Valores | `numeric` como número de JS; `timestamptz` ISO 8601 de PostgREST | `numeric` → `float`; hora con `marca_como_postgresql` (sin ceros a la derecha en los microsegundos); `test_datos_es_lo_mismo_que_postgrest_daria_a_la_supervision` compara las 8 tablas contra `to_jsonb` | igual |

Diferencias aceptadas: sin paginación (la 3.0 lee páginas de 1000; hoy producción tiene 3 planes, 5 hallazgos y 7 acciones según
CLAUDE.md, lectura previa del 39/40) y todo en una transacción de solo lectura (el 3.0 hace consultas separadas). Por verificar contra
PostgREST real: B-43 (ver sección 8).

## 5. Alcance del cambio y fines de línea (d)

- `git diff --name-only origin/main | grep -v -E '^(backend|docs/backend)/'` → vacío: solo se tocan `backend/` y `docs/backend/`
  (19 archivos, 3356 inserciones y 65 borrados; `git diff --stat origin/main`). `origin/main` sigue en a5e3ebe tras `git fetch`.
- Fines de línea: `git ls-files --eol` de los 19 archivos cambiados da `i/lf w/lf` en todos; `git diff --numstat origin/main` no
  muestra reescrituras completas (DISENO_BACKEND +28/-0, PLAN_CONSTRUCCION +1/-1, `matriz_esperada.py` +16/-1, `main.py` +2/-0).
  El error de CRLF que reconoció el implementador quedó corregido en el commit `3245b4d`. `git diff --check origin/main` sin salida.

## 6. Plan de las partes 2 a 4 (e)

Comprobé las citas de `B36_PLANES.md` §2 (más de 40 referencias archivo:línea; 10 al azar habrían bastado) contra los archivos, leyendo con `awk` las líneas citadas. Todas son exactas salvo una:

`28:196-203` (pm_planes_read), `28:205-212` (pm_planes_ins/upd), `28:218-224` (pm_hall_read), `28:226-234` (pm_hall_ins/upd),
`28:236` (pm_hall_del), `28:244-258` (pm_acc_ins/upd/del), `28:157-191` (pm_acciones_rol_guard y su disparador), `28:323` (pm_marcar_sia),
`39:105-112` (pm_planes_ins/upd y pm_hall_ins/del ajustadas), `39:96` (pm_acc_del), `39:117-118` (soportes_ins_pm cerrada),
`39:251` (pm_buscar_informe), `39:270` y `39:494` (pm_importar y su grant), `40:252` (pm_revisar_formulacion), `40:285`
(pm_revisar_avance), `47:161-224` (pm_reportar_avance con sus permisos), `36:104` (pm_enviar_formulacion), `44:93`
(pm_resolver_prorroga), `19:151` (pm_eliminar_plan), `01:395-396` (soportes_ins), `18:32-37` (pm_tras_read/write), `13:208-221`
(pm_acc_read y pm_av_read), `20:103-106`, `20:163-169`, `20:193-206`, `20:240-244`, `20:300` (pm_papelera) y `20:334` (pm_restaurar),
`29:119-133` y `29:124-125` (archivo_doc_subir_dep, archivo_doc_leer_dep, archivo_subir_dep, archivo_leer_dep); y las del frontend
`contratos/index.ts:311,317,319,321,332,334,336,338,340,342,344,351-353`, `index.ts:117,631,649,658,722,757,762,769,787`,
`planes-memoria.ts:38,50,70` y `planes-norma.ts:206,247,263`.

Una era imprecisa: **`40:154-157`** («guarda de formulación del 40»). Las líneas citadas son el cierre del bloque del Super
administrador y el inicio del de la dependencia; la guarda completa es `pm_hallazgos_rol_guard` (`40:102-173`): bloqueo al Super
administrador en `40:149-156` y a la dependencia en `40:157-160`. Corregido en `docs/backend/B36_PLANES.md` (§2 parte 2). La misma cita
aparece en `CLAUDE.md` (decisión del 5-dic sobre §2.3: «40:154-157»); no la toqué por ser archivo del coordinador: queda para que él la ajuste.

## 7. Correcciones hechas en esta rama

1. `backend/tests/unit/test_planes.py`: dos pruebas nuevas sin base de datos, con una conexión grabadora:
   `test_el_detalle_de_un_plan_solo_pide_lo_de_ese_plan` (falla con M1) y
   `test_datos_y_planes_leen_todo_lo_visible_sin_parametros` (falla con M3a y M3b). También comprueban que cada operación abre la
   transacción con `solo_lectura=True`. `47 passed` en ese archivo (antes 45).
2. `docs/backend/B36_PLANES.md`: la cita `40:154-157` corregida (sección 6).
3. Este informe.

## 8. Por verificar (no se pudo comprobar aquí)

- Que `/datos` sea igual a lo que PostgREST entrega a las mismas cuentas con Supabase real: la comparación local es con
  `to_jsonb` de PostgreSQL 17.12 (como dice el implementador, B-43). No lo repetí contra Supabase (instrucción: no tocar Supabase).
- Tamaño y tiempo de la respuesta con muchos planes (B-44).
- La cuenta «enlace de otra dependencia» no tiene prueba propia (solo `secB`, misma política; ver sección 3).
- No ejecuté el flujo de GitHub Actions: la lista de la sección 1 son las mismas órdenes pero en este equipo.

## 9. Hallazgo (f): horas con `isoformat()` en otros módulos

CONFIRMADO y SIN efecto en la 3.0; no lo corregí (otros módulos; solo reporte).

- `datetime.isoformat()` siempre escribe 6 cifras de microsegundos y PostgreSQL quita los ceros de la derecha. Medido con
  `marca_como_postgresql` frente a `isoformat`: `.160040` contra `.16004`; `.500000` contra `.5`; sin fracción cuando son 0 (iguales).
- Dónde: `modules/auditoria/infraestructura/repositorio_bd.py:29` (`_fecha`), `modules/actividad/infraestructura/repositorio_bd.py:61`,
  `modules/cruces/infraestructura/repositorio_bd.py:39` y `modules/requerimientos/infraestructura/repositorio_bd.py:76` (`_marca`, `escalado_at`);
  los demás `isoformat` de `src/` son de `date` (sin horas) o de la bitácora (`core/registro.py:40`).
- Efecto en la 3.0: la 3.0 solo muestra esas horas con `formatoFechaHora(s)` (`frontend/src/dominio/auditoria.ts:53-58`), que hace
  `new Date(s)` y lo formatea: las dos formas dan la misma hora. La única función que usa el TEXTO de `created_at` es
  `textoParaHuella` (`auditoria.ts:27-38`), y solo la llama la demo (`frontend/src/datos/demo/index.ts:700`); con Supabase la cadena
  la verifica el servidor (`verificar_cadena_auditoria()`, `01_schema.sql:262`) con `to_char(... 'YYYY-MM-DD"T"HH24:MI:SS.US')`
  (`01_schema.sql:173`), no con el texto del backend.
- Por tanto: diferencia de TEXTO sin diferencia de hora; riesgo bajo mientras la 3.0 no compare esas cadenas ni calcule huellas con
  ellas. Si se quiere paridad textual exacta con PostgREST, reutilizar `marca_como_postgresql` en esos cuatro módulos (decisión del coordinador).

## 10. Integración completa

`CE_PG_ADMIN_URL=postgresql://postgres@127.0.0.1:54329/postgres CE_EXIGIR_BD=1 uv run pytest tests/integracion -q -rs`: `670 passed in 1481.21s (0:24:41)` (21:29 a 21:54 del 7-dic-2026; el tiempo incluye la espera de turno entre agentes en el equipo). Son 40 de `test_planes_api.py` más los de los demás módulos; ninguna prueba falló ni se omitió.
