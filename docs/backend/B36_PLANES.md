# B-36 · Módulo `planes` del backend

Rama `feat/backend-b36-planes`, creada desde `feat/backend-b34-35` (a04df80, ya validada; mismo contenido que el PR
#119 unido a main). No toca la 2.x, la 3.0, los scripts de `supabase/` ni Supabase. Implementador del 7-dic-2026;
partes 1, 2 y 3 validadas por otro agente (`docs/backend/VALIDACION_B36_PARTE1.md` (repositorio privado control-entes-documentos), `_PARTE2.md`, `_PARTE3.md`).

El módulo se hace en 4 partes (`docs/backend/PLAN_CONSTRUCCION.md` (repositorio privado control-entes-documentos), fila B-36): (1) lectura, (2) escrituras, (3) avances y
documentos, (4) importación, papelera, prórrogas y formulación. Este archivo cuenta la parte 1 (§1), la parte 2 (§3, escrituras;
validada), la parte 3 (§4, validada), la parte 4 (§5, validada: `docs/backend/VALIDACION_B36_PARTE4.md` (repositorio privado control-entes-documentos)) y el plan original de las partes 3 y 4 (§2).

## 1. Parte 1 · lectura (hecha)

### 1.1 Rutas (`backend/src/control_entes/modules/planes/api/rutas.py`, prefijo `/api/v1/planes`)

| Ruta | Contrato de la 3.0 | Acceso de la ruta | La base decide |
|---|---|---|---|
| `GET /datos` → `DatosPlanes` | `datos()` (`frontend/src/datos/contratos/index.ts:308-309`) | cualquier rol activo | políticas de lectura de cada tabla (abajo) |
| `GET ""` → lista de planes | no está en el contrato (para las partes 2 a 4 y la conexión por grupos) | cualquier rol activo | `pm_planes_read` (28:196-203) |
| `GET /{plan_id}` → el plan con lo suyo | no está en el contrato | cualquier rol activo | si la RLS no deja ver el plan: 404 «El plan no existe» (no se distingue de uno inexistente) |

La lectura va SIEMPRE como el usuario: `RepositorioPlanesBd` usa `TransaccionesDeUsuario.abrir(solo_lectura=True)`
(`core/transacciones.py`), que hace `set local role authenticated` con los claims del token. No hay ninguna lectura con
privilegios. Todas las tablas de una respuesta se leen en UNA transacción de solo lectura (ven el mismo momento).

Políticas de lectura que recortan las filas (leídas el 7-dic-2026; 39, 40 y 44 solo cambian escrituras):

| Tabla | Política | Supervisión (admin, alcalde, control interno) | Secretario y enlace |
|---|---|---|---|
| `pm_planes` | `pm_planes_read` (`28_planes_quien_hace_que.sql:196-203`) | todo | los que crearon, o con un hallazgo o una acción de su dependencia |
| `pm_hallazgos` | `pm_hall_read` (`28:218-224`) | todo | los de su dependencia o con acciones suyas |
| `pm_acciones` | `pm_acc_read` (`13_planes_mejoramiento.sql:208-211`) | todo | las de su dependencia |
| `pm_avances` | `pm_av_read` (`13:218-221`) | todo | los de su dependencia |
| `pm_traslados` | `pm_tras_read` (`18_planes_pdf_y_traslados.sql:32-33`) | todo | nada (lista vacía) |
| `pm_prorrogas` | `pm_pror_read` (`20_norma_cgsc_y_memoria.sql:103-104`) | todo | nada |
| `pm_informes_avance` | `pm_inf_read` (`20:240-241`) | todo | nada |
| `archivo_documentos` | `archivo_doc_leer` (`20:193-194`) y `archivo_doc_leer_dep` (`29_planes_importa_dependencia.sql:124-125`) | todo (también la papelera) | solo los que subió esa cuenta |

### 1.2 Decisiones (con su fuente)

- **Todas las columnas, como `select *`.** La 3.0 lee cada tabla con `select('*')`
  (`frontend/src/datos/supabase/index.ts:566-581`) y sus pantallas usan columnas que NO están en las interfaces de
  `frontend/src/dominio/planes.ts`: `ente_id` y `plan_origen_id` del plan (`dominio/planes-norma.ts:247` y `:263`),
  `fecha_vencimiento_anterior` de la prórroga (`planes-norma.ts:206`). Por eso cada respuesta trae todas las columnas
  de `supabase/huella_esquema.json`, con su tipo y sus nulos, y `extra="forbid"`: una columna nueva sin revisar hace
  fallar la respuesta (500) en lugar de colarse o perderse.
- **Mismo orden que la 3.0**: `todo(tabla, orden)` ordena por la columna y luego por `id` (`index.ts:574-576` y
  `:584-606`): planes por `fecha_suscripcion`; hallazgos y acciones por `orden`; el resto por `created_at`.
- **Mismos valores que PostgREST**: `uuid` → texto; `date` → `AAAA-MM-DD`; `timestamptz` → ISO 8601 con zona;
  `numeric` → número (no texto; la 3.0 lo recibe como número de JavaScript, con la precisión de `float`); `jsonb` → el
  objeto; `text[]` → lista (`dominio/modelos.py`, `valor_json`). La prueba de integración compara cada fila con
  `to_jsonb(fila)` de PostgreSQL (lo que arma PostgREST) con la zona UTC de Supabase.
- **`v19`, `v20`, `v28`, `v31` siempre `true`**: la 3.0 los averigua preguntando por una columna
  (`index.ts:596-615`). El backend trabaja sobre el esquema conocido de los scripts del repositorio
  (`core/esquema_conocido.py`; `tests/integracion/test_esquema_conocido_en_bd.py` comprueba que la base lo tiene), que
  ya incluye 19, 20, 28 y 31. La prueba de contrato comprueba que existen las columnas por las que pregunta la 3.0.
- **`traslados` nunca es `null`**: la tabla existe (script 18) y a la dependencia la RLS le da una lista vacía (en la
  3.0 también llega vacía: la consulta no falla, solo no trae filas).
- **Sin paginación**: la 3.0 lee por páginas de 1000; aquí cada tabla se lee de una vez (DISENO_BACKEND §8,
  «Paginación»). Hoy producción tiene 3 planes, 5 hallazgos y 7 acciones (CLAUDE.md, lectura previa del 39/40).
- **Sin generador `.mjs` de paridad**: la lectura no repite ninguna función pura de la 3.0. La paridad se prueba
  leyendo el TypeScript (`tests/unit/test_planes.py`: mismas tablas y mismo orden que `todo(...)`).

### 1.3 Pruebas (salidas reales en DISENO_BACKEND §19)

- `tests/unit/test_planes.py`: paridad de tablas y orden con la 3.0, el SQL de cada tabla trae todas sus columnas y el
  orden, conversión de cada tipo, errores de esquema (tipo o valor inesperado, nulo donde no se admite), casos de uso
  (404 del detalle).
- `tests/contrato/test_contratos_planes.py`: columnas = huella; respuesta = todas las columnas con su tipo JSON y
  nulos; respuesta ⊇ interfaz de la 3.0; `DatosPlanesRespuesta` = interfaz `DatosPlanes`; rutas en `openapi.json`.
- `tests/permisos/matriz_esperada.py`: 3 filas nuevas (las 3 rutas × 10 perfiles), sin base y con base.
- `tests/integracion/test_planes_api.py`: base APARTE con datos ficticios (3 planes, traslado, prórroga, informe,
  3 documentos de 3 cuentas distintas); cada rol ve solo lo suyo en `/datos`, en la lista y en el detalle; el enlace
  de A no ve el plan que creó el secretario de A; nadie de A ve el plan de B; la cuenta inactiva recibe 403; cada fila
  es igual a `to_jsonb` de la base; leer no escribe en la auditoría.

### 1.4 Por verificar

- Con Supabase real (`control-entes-prueba`, B-43): que la respuesta de `/datos` sea igual a la de PostgREST para las
  mismas cuentas (aquí se compara con `to_jsonb` en PostgreSQL local, no con PostgREST).
- Tamaño de la respuesta y tiempo con muchos planes (B-44, prueba de carga).
- Si la 3.0 usa alguna otra columna fuera de sus interfaces: se revisaron `planes-norma.ts` y las pantallas con
  búsqueda de texto; como el backend manda todas, no se pierde ninguna.

## 2. Plan de las partes 2 a 4 (la parte 2 ya está HECHA: §3; la parte 3, HECHA: §4; la parte 4, HECHA: §5)

Reglas para las tres: mismas capas y candados; toda escritura con `TransaccionesDeUsuario.abrir()` (escritura) como el
usuario; la base decide con sus políticas y funciones `security definer` (nunca se repiten sus reglas como única
barrera); errores con los textos de `errorPlanes` de la 3.0 (`frontend/src/datos/supabase/index.ts:117`) y los de
la base tal cual (422); el backend NUNCA escribe en `audit_log` (lo hacen los disparadores). Cada parte con sus pruebas
de unidad, contrato, matriz y su integración en base aparte, y validada por otro agente antes de la siguiente.
Las funciones de `public` ya están en la lista blanca de `core/sql_permitido.py` (comprobado con `grep` el 7-dic-2026).

### Parte 2 · escrituras de plan, hallazgo, acción, traslado (tablas) · HECHA el 7-dic-2026 (§3, validada)

| Ruta propuesta | Contrato | Hoy en la 3.0 | Quién (la base) |
|---|---|---|---|
| `POST /planes/{tipo}` (crear) y `PUT /planes/{tipo}/{id}` (actualizar), `tipo` ∈ `plan`, `hall`, `acc`, `tras` | `guardar(tipo, datos, id?)` (`contratos:311-315`) | `insert`/`update` en `TABLA_PLANES[tipo]` (`index.ts:631-648`) | plan: `pm_planes_ins`/`pm_planes_upd` (28:205-212, ajustadas por 39:105-109); hallazgo: `pm_hall_ins`/`pm_hall_upd` (28:226-234, 39:110-111); acción: `pm_acc_ins`/`pm_acc_upd` (28:244-256); traslado: `pm_tras_write` (18:35-37) |
| `DELETE /planes/{tipo}/{id}`, `tipo` ∈ `hall`, `acc`, `tras` | `eliminar` (`contratos:317`) | `delete` (`index.ts:649-652`) | `pm_hall_del` (28:236, 39:112), `pm_acc_del` (28:258, 39:96), `pm_tras_write` |
| `DELETE /planes/{id}` | `eliminarPlan` (`contratos:319`) | RPC `pm_eliminar_plan(p_id uuid)` (`19:151`) | la función |

Cuerpo: NO un diccionario libre como en la 3.0 (`Record<string, unknown>`), sino un modelo cerrado por tipo con las
columnas que las pantallas escriben (`features/planes/Formularios.tsx`, `Formulacion.tsx`, `Norma.tsx`) y `extra=
"forbid"`; las columnas que llena la base (`id`, `created_*`, `updated_at`, `formulacion_*` de la función) quedan fuera.
`pror` e `inf` también van por `guardar` en la 3.0: se dejan para la parte 4 (prórrogas) y la parte 3 (informes). Guardas
que deciden: disparadores `pm_acciones_rol_guard` (28:157-191), la guarda de formulación del 40 (`pm_hallazgos_rol_guard`, 40:102-173; bloquea a la dependencia en 40:157-160 y al Super administrador en 40:149-156) y H1 del
40 (suscribir solo con todo validado). Pruebas clave: la dependencia no cambia causa/acciones de un hallazgo enviado o
validado (40); el Super administrador no cambia la formulación (decisión de Erika del 5-dic, CLAUDE.md); restricciones
`pm_hallazgos_numero_unq` y `pm_acciones_fechas_ok` → textos de `errorPlanes`.

### Parte 3 · avances y documentos (Storage + RPC, como B-35) · HECHA el 8-dic-2026 (§4, validada; citas de esta tabla verificadas contra los scripts el 8-dic-2026)

| Ruta propuesta | Contrato | Hoy | Quién |
|---|---|---|---|
| `POST /planes/acciones/{id}/avances` (cuerpo PDF opcional + datos en la dirección o `multipart`, a decidir con B-44 como en B-35) | `reportar` (`contratos:321-331`) | Storage «soportes» en `pm/<plan>/<acción>_<hora>.pdf` + RPC `pm_reportar_avance(p_accion, p_fecha, p_cantidad, p_descripcion, p_orfeo, p_path, p_hash, p_validar)` (`47:161-224`; `index.ts:658-683`) | la función: solo la dependencia (39/40: el Super administrador ya no reporta); con el 47 el PDF debe ser propio, sin uso y con el formato; subida por `soportes_ins` (01:395-396; `soportes_ins_pm` cerrada por 39:117-118) |
| `POST /planes/avances/{id}/revision` | `revisar` (`contratos:332`) | RPC `pm_revisar_avance(p_id, p_estado, p_observacion)` (`40:285`) | la función (Control Interno; nadie valida lo que envió) |
| `POST /planes/documentos` (archivo + meta) | `subirDocumento` (`contratos:336`) | Storage «archivo» (`rutaDocumento`) + insert en `archivo_documentos` (`index.ts:722-756`) | `archivo_subir`/`archivo_doc_subir` (20:166, 20:196) y `_dep` (29:119-133) |
| `GET /planes/documentos/{id}/contenido` | `contenidoDocumento` (`contratos:338`) | descarga de «archivo» (`index.ts:757-761`) | `archivo_leer` (20:163) y `archivo_leer_dep` (29:131) |
| `PATCH /planes/documentos/{id}` `{papelera: bool}` | `moverDocumento` (`contratos:340`) | update `eliminado_at` (`index.ts:762-768`) | `archivo_doc_papelera` (20:199) |
| `DELETE /planes/documentos/{id}` | `purgarDocumento` (`contratos:342`) | delete + borrar de «archivo» (`index.ts:769-773`) | `archivo_doc_purgar` (20:204, solo admin y solo en papelera) y `archivo_borrar` (20:169) |
| `GET /planes/archivos/inventario` y `POST /planes/archivos/contenido` `{deposito, path}` | `inventarioArchivos`, `descargarArchivo` (`contratos:351-353`) | lecturas de 3 tablas y descarga (`index.ts:787-852`) | políticas de cada tabla y depósito |

Reglas de la 3.0 a copiar con paridad (generador `.mjs`, como B-35): `revisarDocumento`, `contenidoNoCoincide` y
`rutaDocumento` (`frontend/src/dominio/planes-memoria.ts:38`, `:50` y `:70`), la
ruta del soporte del avance y la huella. Borrado compensatorio: igual que en B-35, «soportes» no tiene política de
borrado (DISENO §18.2, HALLAZGO): el PDF de un avance rechazado quedaría suelto; se anota en el registro técnico.

### Parte 4 · importación, papelera, prórrogas, formulación y SIA · HECHA el 8-dic-2026 (§5, validada)

| Ruta propuesta | Contrato | RPC (script vigente) | Quién |
|---|---|---|---|
| `POST /planes/importaciones` | `importar(carga)` (`contratos:334`) | `pm_importar(p jsonb)` (`39:270`, grant 39:494) | la función (decisión de Erika: los importados pueden entrar suscritos y con avances validados) |
| `GET /planes/papelera` | `papelera()` | `pm_papelera()` (`20:300`) | la función |
| `POST /planes/papelera/{audit_id}/restauracion` | `restaurar(auditId)` | `pm_restaurar(p_audit_id bigint)` (`20:334`) | la función |
| `POST /planes/prorrogas` y `PUT /planes/prorrogas/{id}` | `guardar('pror', …)` | insert/update en `pm_prorrogas` | `pm_pror_write` (20:106) + `trg_pm_prorrogas_guard` (44) |
| `POST /planes/prorrogas/{id}/resolucion` | `resolverProrroga` (`contratos:344-349`) | `pm_resolver_prorroga(p_id, p_estado, p_radicado, p_fecha)` (`44:93`) | Control Interno; admin de respaldo |
| `POST /planes/informes` y `PUT /planes/informes/{id}` | `guardar('inf', …)` | insert/update en `pm_informes_avance` | `pm_inf_write` (20:243) |
| `POST /planes/hallazgos/{id}/envio` | `enviarFormulacion` | `pm_enviar_formulacion(p_hallazgo)` (`36:104`) | la dependencia del hallazgo |
| `POST /planes/hallazgos/{id}/revision` | `revisarFormulacion` | `pm_revisar_formulacion(p_hallazgo, p_estado, p_observacion)` (`40:252`) | Control Interno (H3-A) |
| `POST /planes/{id}/sia` | `marcarSia` | `pm_marcar_sia(p_plan, p_fecha)` (`28:323`) | la función |
| `POST /planes/informes/buscar` `{contraloria, numero}` | `buscarInforme` | `pm_buscar_informe(p_contraloria, p_numero)` (`39:251`) | la función |

Atención en la parte 4: `pm_importar` recibe la `CargaPlan` de la 3.0 (`frontend/src/dominio/planes-importar.ts`): el
modelo de entrada se arma con sus campos y topes de tamaño, y la prueba de paridad usa el lector de Excel de la 3.0.
`pm_papelera` y `pm_restaurar` leen `audit_log`: probar que una dependencia no recupera nada ajeno. «Registrar la
suscripción» (script 43, aún no escrito) cambiará la parte 2 o la 4: revisar el contrato cuando se una.

## 3. Parte 2 · escrituras de plan, hallazgo, acción y traslado (hecha el 7-dic-2026, validada por otro agente: `docs/backend/VALIDACION_B36_PARTE2.md` (repositorio privado control-entes-documentos))

Rama `feat/backend-b36-p2` (desde la parte 1; unida con `origin/main` 0207747, PR #126). No toca la 2.x, la 3.0,
`supabase/` ni Supabase.

### 3.1 Rutas (`modules/planes/api/rutas.py`, prefijo `/api/v1/planes`)

| Ruta | Roles en la ruta (= políticas de la base) | Respuesta | En la 3.0 |
|---|---|---|---|
| `POST` (sin más ruta), `PUT /{plan_id}` | admin, control interno (`pm_planes_ins`/`upd`, 28:205-212 y 39:105-109) | 201 / 200 `{"id"}` | `guardar('plan', …)` (`index.ts:631-647`) |
| `DELETE /{plan_id}` | admin, control interno | 204 | `eliminarPlan` → RPC `pm_eliminar_plan` (`index.ts:653-656`, 19:151) |
| `POST /hallazgos`, `DELETE /hallazgos/{id}` | admin, control interno (`pm_hall_ins`/`del`, 39:110-113) | 201 / 204 | `guardar('hall')`, `eliminar('hall')` (`index.ts:649-652`) |
| `PUT /hallazgos/{id}` | los 4 roles (`pm_hall_upd`, 28:230-234) | 200 | `guardar('hall', …, id)` |
| `POST /acciones`, `PUT /acciones/{id}` | los 4 roles (`pm_acc_ins`/`upd`, 28:244-256) | 201 / 200 | `guardar('acc')` |
| `DELETE /acciones/{id}` | admin, secretario, enlace (`pm_acc_del`, 39:96-100) | 204 | `eliminar('acc')` |
| `POST /traslados`, `PUT /traslados/{id}`, `DELETE /traslados/{id}` | admin, control interno (`pm_tras_write`, 18:35-37) | 201 / 200 / 204 | `guardar('tras')`, `eliminar('tras')` |

El rol de la ruta es una barrera ADICIONAL (defensa en profundidad); la que decide es la base: toda escritura va en
`TransaccionesDeUsuario` de escritura como el usuario (`set local role authenticated` y sus claims), con las políticas
RLS y los disparadores `pm_acciones_rol_guard` y `pm_hallazgos_rol_guard` (40), la guarda H1 del 40 y
`pm_calificacion_guard` (20:59-73). El backend no escribe en `audit_log` (lo escriben los disparadores; la prueba lo comprueba).

### 3.2 Decisiones

- Cuerpos cerrados por tipo (`api/esquemas_escritura.py`, `extra="forbid"`, `strict=True`) con SOLO las columnas que
  escriben las pantallas de la 3.0 (`Formularios.tsx`, `Formulacion.tsx`, `Norma.tsx`, `Evaluacion.tsx`); la prueba de
  contrato busca cada columna en esas fuentes y compara tipos y nulos con la huella (`supabase/huella_esquema.json`).
  Al crear, todas las columnas son obligatorias (la 3.0 siempre las manda); al actualizar, solo cambian las recibidas
  (`model_fields_set`); un `null` explícito se guarda si la columna lo admite y si no da 422 «El campo X no puede quedar vacío».
- SQL literal y en la lista blanca: la actualización parcial usa `col = case when 'col' = any($1::text[]) then $n else col end`.
- 0 filas actualizadas o borradas → en la misma transacción, ¿el usuario ve la fila? sí → 403 «Tu rol no tiene permiso
  para esta operación»; no → 404 «El registro no existe» (`DELETE /{plan_id}`: «El plan no existe»).
- Errores: `pm_hallazgos_numero_unq` (13:58) → 409 «Ya existe un hallazgo con ese número en el plan»;
  `pm_acciones_fechas_ok` (13:82) → 422 «La fecha de terminación no puede ser anterior a la de inicio» (los dos textos
  de `errorPlanes`, `index.ts:117-123`); `raise exception` de disparadores y funciones → 422 con el texto de la base
  tal cual; política RLS que rechaza la fila → 403; llave foránea → 422 «El plan, el hallazgo, la dependencia o el
  oficio indicado no existe»; número fuera de rango → 422.

### 3.3 Diferencias con la 3.0 (para la conexión, bloque E)

1. Una ruta por tipo en vez de `guardar(tipo, …)` con un diccionario libre; columnas desconocidas o que llena la base → 422.
2. Hallazgo con número repetido: 409 (en la 3.0, `ErrorDatos('otro')`); mismo texto.
3. Actualizar o borrar lo que no se ve o no existe: 403/404. En la 3.0, PostgREST con 0 filas NO da error: p. ej. la
   dependencia que edita una acción de un hallazgo enviado ve «Acción actualizada» sin que nada cambie
   (`index.ts:633-639` no revisa filas). El backend sí avisa.
4. `pror` e `inf` siguen fuera (partes 3 y 4, §2).

### 3.4 Hallazgos (para decidir; no se cambió nada fuera de B-36)

1. **Hallazgo creado a mano sin dependencia**: el formulario de hallazgo de la 3.0 no envía `dependencia_id`
   (`Formularios.tsx:401-410`) y solo el cargue del informe lo llena (18, 29). Sin él, la dependencia no puede crear
   acciones (`pm_acc_ins` exige `h.dependencia_id = current_dep()`, 28:244-248) y el Super administrador tampoco
   (40, «Las acciones las formula la dependencia…»). Resuelto el 16-dic-2026: la ventana pide la dependencia y el
   backend la acepta (`docs/backend/DEPENDENCIA_DEL_HALLAZGO.md` (repositorio privado control-entes-documentos)).
2. **Texto engañoso para otra dependencia**: si una dependencia intenta crear una acción en un hallazgo ajeno, la
   frena primero `pm_acciones_guard` (13:126-131), cuya consulta corre con el RLS del usuario, no ve el hallazgo y
   responde «La acción no corresponde al plan de su hallazgo». No escribe nada. El backend lo traduce (422) a «No se
   guardó la acción: no tiene permiso para agregarla a ese hallazgo…», la frase de la 3.0.
3. `obs_ci_at` y `daci_por` los manda el navegador, igual que en la 3.0; la base no los comprueba.
4. `trg_pm_planes_suscribir_guard` (`update of estado`) se dispara en toda actualización de plan del backend, porque
   el SQL literal asigna todas las columnas (inofensivo: el valor no cambia).
5. Hallado al probar: el plan de la prueba es de la Res. 24.043 (20:46-56) y `pm_calificacion_guard` rechaza el 1;
   el backend devuelve su texto tal cual (422).
6. Fuera de B-36: `C:\Users\erika.torres\Herramientas\pg-prueba.log` pesa 438 MB (PostgreSQL portátil).

### 3.5 Pruebas (salidas reales, 7-dic-2026, PostgreSQL portátil 54329, `CE_EXIGIR_BD=1`)

- Nuevas: `tests/unit/test_planes_escrituras.py`, `tests/contrato/test_contratos_planes_escrituras.py`,
  `tests/integracion/test_planes_escrituras_api.py` (23 pruebas en base propia con datos ficticios: sin sesión 401 e
  inactivo 403; H1; la dependencia no cambia causa/acciones de un hallazgo enviado o validado; el Super administrador
  no cambia la formulación pero sí califica; Control Interno observa, verifica y evalúa pero no formula; otra
  dependencia no escribe lo ajeno; 409/422 con los textos de `errorPlanes`; borrar plan con la función; traslados) y
  12 filas nuevas en `tests/permisos/matriz_esperada.py`.
- Sin base: `uv run pytest tests/unit tests/contrato tests/permisos` → `1769 passed, 4 skipped, 9 xfailed in 192.49s`.
- Integración: `tests/integracion/test_planes_escrituras_api.py tests/integracion/test_matriz_endpoint_rol_bd.py
  tests/integracion/test_planes_api.py` → `113 passed in 175.84s`. (Corrida anterior: 2 fallas de la PRUEBA, no del
  código: calificación 1 en un plan 24.043 y el texto del hallazgo 2 de §3.4; corregidas.)
- `ruff check` «All checks passed!»; `ruff format --check` «195 files already formatted»; `mypy` «no issues found in
  194 source files»; `lint-imports` «4 kept, 0 broken»; `openapi --revisar` «openapi.json está al día»;
  `esquema_conocido --revisar` «está al día con supabase/huella_esquema.json».
- Mutaciones (cada una restaurada después; `git status` limpio): quitar `extra="forbid"`, quitar `strict`, dar a
  control interno el borrado de acciones, dar a secretario las rutas de supervisión, aceptar nulos en columnas no
  nulas, quitar los textos de `errorPlanes`, quitar la traducción RLS → 403 (todas detectadas por las pruebas de
  unidad: 1 fallo cada una) y responder siempre 404 con 0 filas (detectada por la integración: `1 failed, 11 passed`).

### 3.6 Por verificar

- Paridad con la 3.0 contra `control-entes-prueba` (B-41/B-43), no hecha.
- El hallazgo 1 de §3.4 (decisión de negocio).
- «Registrar la suscripción» (script 43, sin escribir) cambiará las columnas de `PUT /{plan_id}`.

## 4. Parte 3 · avances y documentos (hecha el 8-dic-2026, validada por otro agente: `docs/backend/VALIDACION_B36_PARTE3.md` (repositorio privado control-entes-documentos))

Rama `feat/backend-b36-p3` (desde la parte 2 validada; unida con `origin/main` 986224a, que trae la parte 2 y B-37).
No toca la 2.x, la 3.0, `supabase/` ni Supabase. Archivos nuevos en `backend/src/control_entes/modules/planes/`:
`dominio/avances_documentos.py` (reglas puras y protocolos), `aplicacion/avances_documentos.py` (casos de uso),
`infraestructura/avances_documentos_bd.py` (SQL literal como el usuario), `infraestructura/archivos_almacen.py`
(depósitos con el token del usuario, reutiliza `core/almacen.py` de B-34) y `api/rutas_avances_documentos.py`.
Cambio pequeño en `core/almacen.py`: reglas simuladas del depósito «archivo» (20:154-170 y 29:127-133).

### 4.1 Rutas (prefijo `/api/v1/planes`)

| Ruta | Roles de la ruta (barrera adicional; decide la base) | Qué hace |
|---|---|---|
| `POST /acciones/{accion_id}/avances` | secretario, enlace (47:175-177) | cuerpo = datos y PDF opcional (DISENO §26.2); sube a «soportes» `pm/<plan>/<acción>_<ms>.pdf` y llama `pm_reportar_avance` (47:161-221); 201 `{id, hash}` |
| `POST /avances/{avance_id}/revision` | admin, control interno (40:291-293) | `pm_revisar_avance`; nadie valida lo que reportó (40:298-300); 204 |
| `POST /documentos` | admin, control interno, secretario, enlace (20:166-167, 29:119-133) | cuerpo = datos y archivo (DISENO §26.2); sube a «archivo» con `rutaDocumento` e inserta en `archivo_documentos`; 201 `{id}` |
| `GET /documentos/{id}/contenido` | cualquier rol activo (20:163-164, 29:131-133) | descarga como adjunto con `nosniff` |
| `PATCH /documentos/{id}` `{papelera}` | admin, control interno (20:199-201) | papelera / restaurar; 204 |
| `DELETE /documentos/{id}` | admin (20:203-205, 20:169-170) | purgar: solo si está en la papelera (422 si no); borra la fila y después el archivo; 204 |
| `GET /archivos/inventario` | cualquier rol activo | inventario de soportes de requerimientos, de avances y documentos (lo que el usuario ve) |
| `POST /archivos/contenido` `{deposito, path, uso}` | cualquier rol activo | descarga de «soportes» o «archivo» con el token del usuario; antes deja el registro de descargas (script 53), salvo con `uso=verificacion` (comprobar la huella no es descargar; solo Super administrador, los demás 403); ruta fuera de formato → 422 |

El inventario va en `/archivos/inventario` y no en `/archivos` del plan de §2 porque las rutas de un solo segmento
tras `/api/v1/planes` las captura `GET /{plan_id}` (parte 1).

### 4.2 Decisiones (con su fuente)

1. Formato de subida igual que B-35: los datos y el archivo, juntos en el cuerpo (DISENO §26.2); sin `multipart`
   porque `python-multipart` no está en `backend/pyproject.toml`. Textos acotados a 2000 caracteres.
2. Antes de subir el PDF se repiten las comprobaciones de la base que no dependen del archivo (plan en formulación,
   hallazgo no validado, acción pendiente: 47:184-195) para no dejar un PDF suelto en los casos comunes; la base
   sigue decidiendo (las 47 reglas de propiedad, uso y formato de la ruta: 47:206-212).
3. Borrado compensatorio: si la base rechaza (`ErrorDeNegocio`), se intenta borrar el archivo con el token del
   usuario; «soportes» no tiene política de borrado y en «archivo» solo borra el admin (20:169-170), así que en la
   práctica queda y se anota `archivo_de_planes_sin_borrar` en el registro técnico (sin el nombre del archivo).
4. Purgar: primero la fila (`archivo_doc_purgar`, solo admin y solo en papelera: 20:203-205), después el archivo solo
   si la fila se borró.
5. Reglas copiadas con paridad (generador `tests/unit/generar_paridad_planes_avances.mjs` sobre el TypeScript de la
   3.0 con esbuild → `paridad_planes_avances.json`): `revisarDocumento`, `contenidoNoCoincide`, `rutaDocumento`
   (`frontend/src/dominio/planes-memoria.ts:38`, `:50-68`, `:70-75`), validación del avance y ruta del soporte.
6. Textos de error: los de la 3.0 y los de la base tal cual; textos propios del backend solo para lo que la 3.0 no
   tiene (documento inexistente, «solo en papelera», ruta inválida, archivo inexistente).

### 4.3 Diferencias con la 3.0 (para la conexión, bloque E)

- `subido_email` sale de `profiles` (la 3.0 usa el correo de Auth); `eliminado_at` lo pone la base con `now()` (la
  3.0, el reloj del navegador).
- El contenido del documento se pide por id del documento, no por la ruta que manda el cliente.
- `descargarArchivo` responde 404 donde la 3.0 devuelve `null`; un cuerpo vacío en el avance se trata como «sin PDF».
- El inventario sale ordenado por id (la 3.0 no ordena) y los errores de lectura se informan (la 3.0 los traga).
- Fechas del avance solo en ISO `AAAA-MM-DD` (años 1990-2100); `fechaPlan` de la 3.0 acepta más formatos.

### 4.4 Hallazgos (para decidir; no se cambió nada fuera de B-36)

1. Un PDF en «soportes» queda suelto si la base rechaza después de subirlo (sin política de borrado, igual que B-35).
   Comprobado en la integración con una descripción de 6 emojis: la 3.0 cuenta 12 unidades UTF-16 y la base 6
   caracteres, así que pasa la validación del navegador y la rechaza la base después de la subida.
2. En «archivo» solo el admin borra: lo que suba control interno o una dependencia y la base rechace queda suelto.
3. `purgarDocumento` de la 3.0 borra el archivo aunque el `delete` de la fila haya afectado 0 filas
   (`frontend/src/datos/supabase/index.ts:769-773`); el backend no.

### 4.5 Pruebas (salidas reales, 8-dic-2026, PostgreSQL portátil, `CE_EXIGIR_BD=1`)

- Nuevas: `tests/unit/test_planes_avances_documentos.py`, `tests/contrato/test_contratos_planes_avances.py`,
  `tests/integracion/test_planes_avances_api.py` (base propia con datos ficticios y Storage simulado con las políticas
  reales de `storage.objects`: el admin NO reporta; la dependencia sí; Control Interno revisa; nadie valida lo que él
  mismo reportó; PDF ajeno, reusado y fuera de formato rechazados; otra dependencia no ve ni descarga; purgar solo
  admin y solo en papelera; sin sesión 401; inactivo 403) y 8 filas nuevas en `tests/permisos/matriz_esperada.py`.
- Antes de unir con main: unidad `136 passed`; contrato `6 passed`; integración `26 passed in 129.10s`.
- Después de unir con `origin/main` 986224a: sin base `uv run pytest tests/unit tests/contrato tests/permisos` →
  `2104 passed, 4 skipped, 9 xfailed in 240.23s`; integración `tests/integracion/test_planes_avances_api.py
  tests/integracion/test_matriz_endpoint_rol_bd.py` → `99 passed in 259.90s`; `ruff check` «All checks passed!»;
  `ruff format --check` «230 files already formatted»; `mypy` «no issues found in 229 source files»; `lint-imports`
  «4 kept, 0 broken»; `openapi --revisar` «al día»; `esquema_conocido --revisar` «al día».
- Hallado al unir: el modelo `RevisionEntrada` de esta parte chocaba de nombre con el de `cruces`; FastAPI renombraba
  los dos esquemas y fallaba `test_las_firmas_de_cruces_son_las_que_usa_el_cuerpo` (`1 failed, 2102 passed`). Se
  renombró a `RevisionAvanceEntrada` y una prueba nueva de contrato impide otro choque (con el nombre viejo falla:
  `1 failed, 6 passed`).
- Mutaciones (cada una restaurada con `git checkout`): admin admitido en reportar (1 falla, integración); sin la
  comprobación de plan en formulación (1, unidad); purgar borra el archivo antes de comprobar (4); descarga sin
  `ruta_valida` (1, integración); sin revisar la cabecera `%PDF-` (2); `txt` con `strip` de Python (1); subir
  documento sin comprobar que el plan se ve (1, integración). 7 de 7 detectadas.

### 4.6 Por verificar

- Storage real (owner, borrar sin política, códigos de error) en `control-entes-prueba`: B-43.
- Largo máximo de la dirección con uvicorn y el proxy de DATIC: B-44.
- Paridad contra la 3.0 conectada a la prueba (B-41/B-43), no hecha.

## 5. Parte 4 · importación, papelera, prórrogas, informes, formulación y SIA (hecha el 8-dic-2026, validada por otro agente: `docs/backend/VALIDACION_B36_PARTE4.md` (repositorio privado control-entes-documentos))

Rama `feat/backend-b36-p4` (desde `origin/main` 986224a, con la parte 2 unida; la parte 3, PR #133, NO está en esta
rama). No toca la 2.x, la 3.0, `supabase/` ni Supabase. Archivos nuevos: `modules/planes/dominio/parte4.py`,
`aplicacion/parte4.py`, `infraestructura/parte4_bd.py`, `api/esquemas_parte4.py`, `api/rutas_parte4.py`; en los
compartidos solo se agregó: `api/rutas.py` incluye `rutas_parte4` justo después de crear el `router` (ANTES de
`GET /{plan_id}`, para que `GET /papelera` no se tome como el id de un plan), `openapi.json` regenerado,
`tests/contrato/test_openapi.py` (12 rutas) y `tests/permisos/matriz_esperada.py` (12 filas al final).

### 5.1 Rutas (prefijo `/api/v1/planes`; siempre como el usuario, la base decide)

| Ruta | Roles en la ruta | Llama a (script vigente) | Respuesta |
|---|---|---|---|
| `POST /importaciones` | admin, control interno, secretario, enlace | `pm_importar(p jsonb)` (39:270-371) | 201 `{"id"}` |
| `GET /papelera` | admin, control interno | `pm_papelera()` (20:300-332; filas solo a ellos, 20:317) | lista |
| `POST /papelera/{audit_id}/restauracion` | admin, control interno | `pm_restaurar(bigint)` (20:334-375) | `{"resumen"}` |
| `POST /prorrogas`, `PUT /prorrogas/{id}` | admin, control interno | insert/update en `pm_prorrogas` (`pm_pror_write` 20:106-108 + guarda del 44, 44:153-198) | 201 / 200 `{"id"}` |
| `POST /prorrogas/{id}/resolucion` | admin, control interno | `pm_resolver_prorroga(uuid, text, text, date)` (44:93-127) | 204 |
| `POST /informes`, `PUT /informes/{id}` | admin, control interno | insert/update en `pm_informes_avance` (`pm_inf_write` 20:243-245) | 201 / 200 `{"id"}` |
| `POST /informes/buscar` `{contraloria, numero}` | cualquier rol activo | `pm_buscar_informe(text, text)` (39:251-267) | lista |
| `POST /hallazgos/{id}/envio` | admin, secretario, enlace | `pm_enviar_formulacion(uuid)` (36:104-130) | 204 |
| `POST /hallazgos/{id}/revision` | admin, control interno | `pm_revisar_formulacion(uuid, text, text)` (40:252-282) | 204 |
| `POST /{plan_id}/sia` | admin, control interno, secretario, enlace | `pm_marcar_sia(uuid, date)` (28:323-342) | `{"hallazgos"}` |

El rol de la ruta es una barrera adicional; la prueba de integración comprueba además que la BASE niega lo mismo
llamando al repositorio con la sesión de la cuenta (sin pasar por la ruta): papelera vacía y «Solo el Super
administrador o Control Interno restauran desde la papelera» (20:342) para secretarios; «Solo el Super administrador o
Control Interno registran prórrogas» (44:101); «Solo la dependencia responsable del hallazgo envía su formulación»
(36:114) para Control Interno; «Solo Control Interno o el Super administrador validan o devuelven la formulación» (40:260).

### 5.2 Decisiones

- **Importación**: cuerpo cerrado (`extra="forbid"`, `strict=True`) armado con las interfaces `AccionCarga`,
  `HallazgoCarga`, `CargaPlan` y `PlanImp` de `frontend/src/dominio/planes-importar.ts` más las llaves que agregan
  `Importar.tsx` (`requerimiento_id`, `fecha_radicacion_informe`) y `planes-norma.ts` (`resolucion`, `plan_origen_id`);
  la prueba de contrato lee esas fuentes y además comprueba que `pm_importar` (39) lee cada llave aceptada. Topes:
  500 hallazgos, 200 acciones por hallazgo y 5000 acciones en total (`dominio/parte4.py`); `archivo` máx. 1000
  caracteres; fechas que no existen en el calendario → 422 antes de ir a la base. Se envía a la base SOLO lo recibido
  (`model_dump(exclude_unset=True)`), como JSON. `cantidad` admite `null` (el `NaN` de la 3.0 llega así en JSON).
- **Paridad con la 3.0**: `tests/unit/generar_paridad_importar.mjs` arma con el TypeScript REAL (`leerLibroPlan` +
  `cargaImportacion` sobre la hoja PM_01 ficticia de `frontend/pruebas/datos-planes-importar.test.ts`, y `cargaNuevoPlan`
  sobre la semilla de la demo) 3 cargas en `tests/unit/paridad_importar.json`, con la huella SHA-256 de las 3 fuentes.
  La unidad comprueba que el backend las acepta tal cual; la integración importa `excel_pm01` y `nuevo_plan` en la base.
- **Prórrogas e informes**: columnas exactamente las que manda `guardar('pror'|'inf', …)` en `Norma.tsx`; actualización
  parcial con SQL literal (`case when 'col' = any($1)`), igual que la parte 2; 0 filas → 403 si se ve, 404 si no.
  Errores traducidos (`MENSAJES_DE_RESTRICCION_P4`): `pm_prorrogas_una_accion` / `_una_present` / `_una_informe` → 409
  «Ya existe una prórroga para este caso: solo se permite una vez»; `pm_informes_avance_plan_id_corte_key` (20:236) → 409
  «Ya existe un registro con esos datos»; los `check` → 422 con su texto; `raise exception` → 422 con el texto de la base.
- **Resolución y SIA**: la fecha se convierte ANTES de pedir la conexión (una fecha inexistente da 422, no 503).
- **Papelera**: `audit_id` (bigint) viaja como TEXTO, igual que `ElementoPapelera.audit_id: string`
  (`planes-memoria.ts:95-102`); la ruta de restauración lo recibe como entero entre 1 y el máximo de bigint.
- **H3-A**: la ruta de revisión admite al Super administrador (respaldo), y la base le niega validar lo que él mismo
  envió (40:271); la prueba lo ejercita.
- **Script 43** («Registrar la suscripción»): NO existe en el repositorio; no se inventó. Cuando se escriba, revisar
  `PlanImportado` (si `pm_importar` cambia) y las columnas de `PUT /{plan_id}` (parte 2).

### 5.3 Diferencias con la 3.0 (para la conexión, bloque E)

1. Una ruta por operación en vez de `guardar('pror'|'inf', …)` y RPC sueltas; llaves desconocidas → 422.
2. `PUT` de prórroga o informe que no cambia filas → 403/404 (en la 3.0, PostgREST con 0 filas no avisa).
3. `GET /papelera` → 403 para secretario, enlace y alcalde (en la 3.0 la base les devolvería una lista vacía, 20:317).
4. Prórroga repetida → 409 con texto propio (en la 3.0, el error de índice único de PostgREST).
5. `plan_origen_id` debe ser UUID: la semilla de la DEMO usa «pm-demo-1»; con datos reales siempre es UUID. La paridad
   lo reemplaza por un UUID ficticio.

### 5.4 Hallazgos (no se cambió nada fuera de B-36)

1. Al importar como dependencia, `pm_importar` SALTA en silencio las acciones de otra dependencia (39:341-344, con el
   comentario «las demás las formula cada dependencia») pero crea el hallazgo igual, con la dependencia que traiga la
   carga (39:338): queda un hallazgo sin acciones para que la otra dependencia formule las suyas. La integración lo
   confirma (la acción de la dependencia B no entra). Parece intencional; igual en la 3.0 (misma función).
2. La búsqueda de informe repetido encuentra planes que la dependencia no ve (es la intención del 39, para avisar
   «Este informe ya fue cargado…», 39:309); devuelve el nombre de quien lo cargó, sin correo (la prueba revisa que no
   haya «@»).
3. Por verificar: en qué pantalla y para qué roles muestra la 3.0 el botón «Papelera» (`PantallaPlanes.tsx:542-546`,
   condición `ctx.d.v20`).

### 5.5 Pruebas (salidas reales, 8-dic-2026, PostgreSQL portátil 54329, `CE_EXIGIR_BD=1`, con el candado)

- Nuevas: `tests/unit/test_planes_parte4.py` (62), `tests/contrato/test_contratos_planes_parte4.py` (23),
  `tests/integracion/test_planes_parte4_api.py` (12, base aparte `ce_planes_p4_<hex>` con datos ficticios: sin sesión
  401 e inactivo 403; importación de Control Interno igual a la carga de la 3.0 con avance validado; nuevo plan del
  art. 12 enlazado; la dependencia importa en formulación, sin avances ni acciones ajenas; otra dependencia no repite
  el informe; papelera sin fuga entre dependencias (ruta y base) y restauración con su texto; prórroga solo
  «solicitada», editable solo en radicado/fecha de solicitud/observaciones, resuelta por Control Interno con cambio del
  plazo y fecha original, art. 16 y «negada» por el admin; informes 409/422/404; envío solo por la dependencia del
  hallazgo; devolución con observación; nadie valida lo propio (H3-A); SIA solo de lo suyo para la dependencia).
- Integración: `test_planes_parte4_api.py` → `12 passed in 90.27s`; `test_matriz_endpoint_rol_bd.py` → `77 passed in 86.06s`.
- Sin base (`tests/unit tests/contrato tests/permisos`): `2043 passed, 4 skipped, 9 xfailed in 215.44s`.
- `ruff check` «All checks passed!»; `ruff format --check` «230 files already formatted»; `mypy` «Success: no issues
  found in 229 source files»; `lint-imports` «4 kept, 0 broken»; `openapi --revisar` «openapi.json está al día»;
  `esquema_conocido --revisar` «está al día con supabase/huella_esquema.json».
- Mutaciones (cada una restaurada con `git checkout` del archivo; `git status` limpio al final). Resultados de
  `unidad+contrato+permisos` / integración de la parte 4:
  M1 cuerpos abiertos (`extra="ignore"`): `14 failed, 172 passed`;
  M2 papelera abierta a los 4 roles: `6 failed, 180 passed` / `1 failed, 11 passed`;
  M3 sin traducir la prórroga repetida: `1 failed, 185 passed` / `1 failed, 11 passed`;
  M4 Control Interno en la ruta de envío: `5 failed, 181 passed` / `1 failed, 11 passed`.

### 5.6 Por verificar

- Paridad contra `control-entes-prueba` (B-41/B-43), no hecha.
- La unión con la parte 3 (PR #133) y con main 12f2838 (B-38) la hace el coordinador; repetir las pruebas después.
- El hallazgo 1 de §5.4 y el script 43.
