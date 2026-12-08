# Validación de B-36 parte 4 · importación, papelera, prórrogas, informes, formulación y SIA (8-dic-2026)

Validador: agente aparte (no escribió el código). Rama validada `feat/backend-b36-p4`, commit `cebe8f5` (PR #134, ya
unida por el coordinador con main `c87ad02`, que trae la parte 3 y B-38). Rama de la validación: `validar/b36-p4`. No se
tocó `frontend/`, `src/`, `supabase/` ni Supabase; no se hizo merge de main (lo hace el coordinador). PostgreSQL portátil
`127.0.0.1:54329` ya estaba encendido y se dejó encendido.

## Veredicto: APROBADO con correcciones

Cada ruta llama a la función o tabla correcta, con los argumentos en el orden de la 3.0, siempre como el usuario, y sus
roles coinciden con lo que deja la base. Las reglas de Erika se cumplen (detalle en §2). Correcciones del validador (ninguna
cambia el comportamiento del backend):

1. **Hueco de prueba (corregido).** Quitar `fecha_corte` (o `fecha_inicio`) de la lista de fechas que revisa
   `revisar_carga` (`modules/planes/dominio/parte4.py:160`) NO lo detectaba ninguna prueba (mutación V4: `194 passed` y
   la integración `12 passed`). Una fecha inexistente en esos campos llegaría a `pm_importar`, que la convierte con
   `::date` (`supabase/39_alinear_permisos_planes.sql:354` y `:362`) y fallaría con el texto de PostgreSQL. Prueba nueva
   `test_validacion_cada_fecha_de_la_carga_que_no_existe_es_422_sin_llegar_a_la_base` (`backend/tests/unit/
   test_planes_parte4.py`, 6 casos: las 3 fechas del plan y las 3 de la acción): pasa sin mutar y falla con V4 y V4b.
2. **Finales de línea (forma).** `api/rutas_parte4.py` y `tests/unit/generar_paridad_importar.mjs` estaban guardados con
   CRLF (`git ls-files --eol`: `i/crlf`); los demás archivos nuevos y el 97 % de `backend/` están en LF (249 LF, 8 CRLF).
   Se pasaron a LF; `git diff --ignore-cr-at-eol` confirma que el contenido no cambió.

## 1. Lo que se repitió (salidas reales, 8-dic-2026, con el candado `pruebas.lock`)

Desde `backend/` en la rama del validador (cabeza `cebe8f5` + las correcciones):

| Revisión | Salida |
|---|---|
| `uv run ruff check .` | `All checks passed!` |
| `uv run ruff format --check .` | `242 files already formatted` |
| `uv run mypy` | `Success: no issues found in 241 source files` |
| `uv run lint-imports` | `Contracts: 4 kept, 0 broken.` |
| `openapi --revisar` | `openapi.json está al día.` |
| `esquema_conocido --revisar` | `core/esquema_conocido.py está al día con supabase/huella_esquema.json.` |
| `pytest tests/unit tests/contrato tests/permisos` (antes de las correcciones) | `2790 passed, 4 skipped, 9 xfailed in 215.51s` |
| ídem, después de las correcciones | ver §1.1 |
| `CE_EXIGIR_BD=1 pytest tests/integracion/test_planes_parte4_api.py` | `12 passed in 70.86s` |
| `CE_EXIGIR_BD=1 pytest tests/integracion/test_planes_avances_api.py` (parte 3) | `27 passed in 113.20s` |
| `CE_EXIGIR_BD=1 pytest tests/integracion/test_matriz_endpoint_rol_bd.py` | `85 passed in 91.53s` |
| `node backend/tests/unit/generar_paridad_importar.mjs` (con `CE_ESBUILD` del `frontend/node_modules` principal) | `Escrito backend\tests\unit\paridad_importar.json`; `git status --short` vacío: el archivo generado es idéntico al de la rama |

Las cifras de la suite sin base suben de `2043` (B36_PLANES §5.5, antes de unir la parte 3 y B-38) a `2790` por la unión
con main; la matriz con base, de `77` a `85` (las 8 filas de la parte 3).

### 1.1 Después de las correcciones

- Prueba nueva sola: `6 passed, 62 deselected in 0.34s`.
- Suite sin base completa: `2796 passed, 4 skipped, 9 xfailed in 218.97s` (= 2790 + los 6 casos nuevos; búsqueda de `(^| )[0-9]+ (failed|error)` en el registro: solo las 3 líneas de las mutaciones V4, V4b y V2).
- ruff, formato, mypy y `openapi --revisar`, repetidos: iguales a la tabla.

### 1.2 Matriz de permisos

`tests/permisos/matriz_esperada.py` tiene 85 `FilaMatriz(` (`grep -c`). Las 8 de la parte 3 (`:717` a `:783`: avances,
revisión del avance, subir documento, contenido, papelera del documento, purgar, inventario, descarga) y las 12 de la
parte 4 (`:789` a `:880`: importaciones, papelera, restauración, crear y actualizar prórroga, resolución, crear informe,
buscar informe, actualizar informe, envío, revisión de la formulación y SIA) están. `tests/contrato/test_openapi.py`
tiene las mismas 12 rutas de la parte 4.

## 2. Cada ruta contra la base (leído en los scripts vigentes)

| Ruta | Llama a (backend) | Firma y quién (base) | Roles de la ruta | ¿Coinciden? |
|---|---|---|---|---|
| `POST /importaciones` | `select public.pm_importar($1::jsonb)` (`infraestructura/parte4_bd.py:75`) | `pm_importar(p jsonb)` (39:270); rechaza a quien no es admin, CI, secretario o enlace (39:281-283) | admin, CI, secretario, enlace (`rutas_parte4.py:62`, `:78`) | Sí (el alcalde: 403 en la ruta y «Su rol no puede importar…» en la base) |
| `GET /papelera` | `select … from public.pm_papelera()` (`parte4_bd.py:76-79`) | filas solo si `current_rol()` ∈ admin, CI (20:317) | admin, CI (`rutas_parte4.py:61`, `:89`) | Sí |
| `POST /papelera/{id}/restauracion` | `pm_restaurar($1::bigint)` (`:80`) | solo admin, CI (20:341-343) | admin, CI | Sí |
| `POST/PUT /prorrogas` | insert/update de `pm_prorrogas` (`:44-61`) | `pm_pror_write` admin, CI (20:106-108); guarda del 44: nace «solicitada» (44:163-168) y solo cambian radicado/fecha de solicitud/observaciones (44:171-183) | admin, CI | Sí |
| `POST /prorrogas/{id}/resolucion` | `pm_resolver_prorroga($1::uuid, $2::text, $3::text, $4::date)` (`:81`) con (id, estado, radicado, fecha) (`:160`) | (p_id, p_estado, p_radicado, p_fecha) (44:93); solo admin, CI (44:100-102) | admin, CI | Sí; orden igual a la 3.0 (`frontend/src/datos/supabase/index.ts:774-785`) |
| `POST/PUT /informes` | insert/update de `pm_informes_avance` (`:62-74`) | `pm_inf_write` admin, CI (20:243-245) | admin, CI | Sí |
| `GET /informes/buscar` | `pm_buscar_informe($1::text, $2::text)` con (contraloría, número) (`:85-87`, `:180`) | (p_contraloria, p_numero) (39:251); cualquier cuenta con rol (39:263) | cualquier rol activo | Sí; orden igual a la 3.0 (`index.ts:710-713`) |
| `POST /hallazgos/{id}/envio` | `pm_enviar_formulacion($1::uuid)` (`:82`) | admin o la dependencia del hallazgo (36:113-115) | admin, secretario, enlace (`rutas_parte4.py:63`) | Sí |
| `POST /hallazgos/{id}/revision` | `pm_revisar_formulacion($1::uuid, $2::text, $3::text)` (`:83`) | admin, CI (40:259-261); nadie revisa lo que él envió (40:268-272) | admin, CI | Sí |
| `POST /{plan_id}/sia` | `pm_marcar_sia($1::uuid, $2::date)` (`:84`) | los 4 roles; la dependencia solo lo suyo (28:329-338) | admin, CI, secretario, enlace | Sí |

Ninguna otra definición posterior cambia estas funciones: `grep "create or replace function public.pm_(importar|papelera|
restaurar|resolver_prorroga|enviar_formulacion|revisar_formulacion|marcar_sia|buscar_informe)"` en los scripts 01 a 48
da como últimas: 39:270 (importar), 20:300 y 20:334 (papelera y restaurar), 44:93 (resolver), 36:104 (enviar), 40:252
(revisar), 28:323 (SIA) y 39:251 (buscar). El 47 no redefine ninguna (solo las menciona en comentarios, 47:39-40).

Reglas de Erika:

- **El Super administrador no reporta avances ni cambia causa/acciones**: esta parte no escribe avances ni columnas de
  formulación. La ruta de envío admite al admin porque la base lo admite (36:113); enviar no cambia causa ni acciones
  (36:126-128 solo pone estado, quién y cuándo) y lo que sí las cambiaría lo bloquea la guarda (40:149-156).
- **Nadie valida lo que él mismo envió (H3-A)**: la base lo niega (40:268-272); `formulacion_enviado_uid` lo llena la
  guarda (40:133). La integración lo ejercita: el admin envía y no puede validar; Control Interno sí
  (`test_nadie_valida_lo_que_el_mismo_envio_h3a`).
- **Prórrogas: las registra Control Interno, el admin de respaldo**: 44:100-102 y la ruta (admin, CI).
- **Un plan se suscribe solo con todo validado (H1)**: esta parte no suscribe planes (eso es `PUT /plan`, parte 2). La
  importación de admin/CI puede traer el plan suscrito: es la excepción decidida por Erika («Importar Excel», «sí así se
  queda», CLAUDE.md); la de la dependencia siempre queda en «formulacion» (39:325-326).

## 3. Seguridad

- **Siempre como el usuario**: todas las operaciones abren `TransaccionesDeUsuario.abrir()` (`parte4_bd.py:124-179`),
  que hace `set local role authenticated` con los claims del token (`core/contexto_bd.py:10-11`, `:84`). `grep
  service_role` en `modules/planes/`: sin resultados.
- **Cuerpos cerrados**: todos los modelos de entrada usan `extra="forbid", strict=True` (`api/esquemas_parte4.py:43`;
  las respuestas, `:227` y `:255`). Mutación M1 del implementador lo cubre.
- **Topes de la importación**: 500 hallazgos y 200 acciones por hallazgo en el modelo (`esquemas_parte4.py:86`, `:127`),
  5000 acciones en total y fechas reales en `revisar_carga` (`dominio/parte4.py:136-168`), `archivo` hasta 1000
  caracteres (`esquemas_parte4.py:125`).
- **Papelera sin fuga**: la ruta niega a secretario, enlace y alcalde (403) y la base les da lista vacía y les niega
  restaurar (probado llamando al repositorio con su sesión, `test_papelera_y_restauracion_sin_fuga_entre_dependencias`).
- **`/papelera` no la captura `GET /{plan_id}`**: `rutas.py:53` incluye la parte 4 antes de `GET /{plan_id}`
  (`rutas.py:346`). Mutación V2 (incluirla al final) la detecta la unidad (`3 failed`).
- **Búsqueda de informe sin correos**: `pm_buscar_informe` del 39 devuelve «dependencia / Control Interno / el Super
  administrador el DD/MM/AAAA» (39:255-258); la integración revisa que no haya «@».

## 4. Mutaciones propias (distintas de M1-M4 del implementador)

Cada una se aplicó con un guion, se corrieron `test_planes_parte4.py + test_contratos_planes_parte4.py + tests/permisos`
(«unidad») y la integración de la parte 4, y se restauró con `git checkout -- backend/src`. `git status --short` quedó
limpio al final de cada tanda.

| # | Mutación | Unidad | Integración p4 |
|---|---|---|---|
| V1 | `carga_recibida` con `model_dump()` (manda los valores por defecto que la 3.0 no envió) | `3 failed, 191 passed` | `12 passed` |
| V2 | Rutas de la parte 4 incluidas DESPUÉS de `GET /{plan_id}` | `3 failed, 197 passed` | — |
| V3 | `resolver_prorroga` con estado y radicado cruzados | `194 passed` | `2 failed, 10 passed` |
| V4 | `revisar_carga` sin `fecha_corte` | `194 passed` (NO detectada) → con la prueba nueva `1 failed, 199 passed` | `12 passed` |
| V4b | `revisar_carga` sin `fecha_inicio` (con la prueba nueva) | `1 failed, 199 passed` | — |
| V5 | Papelera sin convertir `audit_id` a texto | `194 passed` | `1 failed, 11 passed` |
| V6 | `buscar_informe` con contraloría y número cruzados | `194 passed` | `1 failed, 11 passed` |
| V7 | `revisar_formulacion` sin la observación | `194 passed` | `1 failed, 11 passed` |

(La unidad pasa de 194 a 200 casos por la prueba nueva.)

## 5. Hallazgos del implementador (§5.4 de B36_PLANES)

1. **CONFIRMADO.** `pm_importar` crea el hallazgo con la `dependencia_id` que trae la carga (39:338) y, cuando importa
   una dependencia, salta en silencio las acciones de otra (39:341-344, comentario «las demás las formula cada
   dependencia»). La integración lo comprueba (`test_la_dependencia_importa_solo_en_formulacion_sus_acciones_y_sin_avances`).
   Es igual en la 3.0 (misma función). Si es intencional lo decide Control Interno; queda para Erika.
2. **CONFIRMADO.** La búsqueda encuentra planes que la dependencia no ve (39:263 solo exige rol) y no expone correos
   (39:255-258). Es la intención del 39 para avisar del informe repetido (39:309).
3. **RESUELTO (era «por verificar»).** La 3.0 muestra el botón «Papelera» solo a quien `ctx.edita`
   (`frontend/src/features/planes/PantallaPlanes.tsx:534-547`), y `edita = EDITA.includes(perfil.rol)` (`:1868`) con
   `EDITA = ['admin', 'control_interno']` (`:97`). Por eso la diferencia 3 de §5.3 (403 para los demás roles) no cambia
   nada visible en la 3.0.

## 6. Hallazgos del validador

- **H-V1 (corregido)**: el hueco de la prueba de fechas (veredicto, punto 1).
- **H-V2 (media, transversal, YA conocido como O2 en DISENO_BACKEND §17, línea 1463, para `historico`)**: la importación no tiene tope de
  bytes del cuerpo. Con los topes por campo (`Texto` hasta 50 000 caracteres, `esquemas_escritura.py:22`, `:25`) y hasta
  500 × 200 acciones en el modelo, un cuerpo válido puede ser de cientos de MB, y el total de 5000 acciones se revisa
  DESPUÉS de leer y convertir todo el cuerpo (`aplicacion/parte4.py:47`). FastAPI lee el cuerpo antes de comprobar la
  sesión (O2). No se corrigió aquí (es transversal); propuesta para B-44: tope por `content-length` y lectura por trozos
  como `_cuerpo_con_limite` (`modules/catalogos/api/rutas.py:268-278`), o tope global en el proxy de DATIC.
- **H-V3 (observación)**: V1 solo la detecta la unidad (la integración pasa porque `pm_importar` usa `coalesce` y los
  valores por defecto del modelo coinciden con los de la función). Es suficiente: la prueba de paridad es la que debe
  fallar.
- **H-V4 (por verificar, menor)**: el camino «0 filas y el registro se ve → 403» de `actualizar` (`parte4_bd.py:136-137`)
  no se alcanza con los roles de la ruta (las políticas de lectura y escritura de prórrogas e informes dan lo mismo a
  admin y CI, 20:103-108 y 20:240-245); queda como defensa. La unidad lo cubre con el repositorio simulado.

## 7. Por verificar

- Paridad contra `control-entes-prueba` (B-41/B-43), no hecha (igual que en las partes anteriores).
- El script 43 («Registrar la suscripción») no existe; cuando se escriba, revisar `PlanImportado` y `PUT /plan`.
- Decisión de Control Interno sobre el hallazgo 1 de §5.

## 8. Para el coordinador

Unir `validar/b36-p4` en `feat/backend-b36-p4` (o en el PR #134): trae la prueba nueva, los 2 archivos en LF, este
documento y la marca de «validada» en `B36_PLANES.md`, `DISENO_BACKEND.md` §19.3 y `PLAN_CONSTRUCCION.md`. Después,
GitHub en verde antes de unir el PR.
