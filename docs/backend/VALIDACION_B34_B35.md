# Validación independiente de B-34 (Storage con el token del usuario) y B-35 (`/api/v1/requerimientos`)

Validador: agente independiente (7-dic-2026). Rama validada: `feat/backend-b34-35` (commit `07ca028`, base `b86071c`).
Rama de validación: `validar/b34-35` = esa rama + `origin/main` `0d23404` (trae el script 47) + una corrección propia.
No se tocó Supabase (prueba ni producción); todo corrió en el PostgreSQL portátil local (puerto 54329, datos ficticios).

## Veredicto: APROBADO CON CORRECCIONES

Lo afirmado por el implementador se comprobó y es cierto. Se encontró y corrigió **un defecto real** (la fecha del cierre
en formato distinto a `AAAA-MM-DD` esquivaba las revisiones y dejaba un PDF suelto que no se puede borrar). La
corrección va en esta rama con una prueba que falla sin ella. Quedan cosas «por verificar» que solo se pueden probar con
un Storage real (B-43), y nada de eso es culpa del código revisado.

## 0. Unión con main

`git merge origin/main` en el worktree `pruebas-ramas/validar-b34-35`: unión limpia, sin choques (commit `cace56f`).
`node scripts/generar-instalador.mjs` → «✓ supabase/00_instalar_todo.sql: 6542 líneas» y `git status` sin cambios: el 00
ya estaba al día y trae el 47 (`grep -c 47_soporte_path_propio supabase/00_instalar_todo.sql` → 1).

## (a) Pruebas repetidas (salidas reales)

| Comprobación | Resultado real |
|---|---|
| `uv run ruff check` | `All checks passed!` |
| `uv run ruff format --check` | `170 files already formatted` |
| `uv run mypy` | `Success: no issues found in 169 source files` |
| `uv run lint-imports` | `Contracts: 4 kept, 0 broken.` |
| `openapi --revisar` | `openapi.json está al día.` |
| `pytest tests/unit tests/permisos tests/contrato` (antes de mi corrección) | `1569 passed, 9 xfailed in 122.52s` (igual a lo afirmado) |
| mismo, con mi corrección (+7 pruebas) | `1576 passed, 9 xfailed in 223.16s` |
| `pytest tests/integracion/test_requerimientos_api.py -v` (`CE_EXIGIR_BD=1`) | `22 passed in 87.03s`; repetido con la corrección: `22 passed in 167.61s` |
| `test_matriz_endpoint_rol_bd.py` + `test_catalogos_api.py` | `77 passed` (= 35 + 42, como afirma) |
| integración completa `pytest tests/integracion` | `627 passed` (sin omitidas; ver §(a-bis)) |

**La variante del 47 NO se omite.** Con `CE_EXIGIR_BD=1` y `-v` salen `PASSED` (no `SKIPPED`):
`test_con_el_47_el_cierre_por_la_api_sigue_funcionando` y `test_con_el_47_un_pdf_ajeno_se_rechaza_en_la_base`
(`tests/integracion/test_requerimientos_api.py:411` y `:428`). La prueba toma `supabase/47_soporte_path_propio.sql` del
repositorio (`_script_47`, `:352-358`) y ahora lo encuentra porque el 47 está en main.
Matiz: como el 00 ya trae el 47, TODAS las pruebas de cierre de esa suite corren ahora sobre una base con el 47, no solo
las dos «variante».

**Aviso sobre una corrida de 4 fallas.** Una de las corridas de `unit + permisos + contrato` terminó con
`4 failed, 1572 passed, 9 xfailed in 17543.99s (4:52:23)`: ese tiempo no es real (la suite dura unos 2-4 minutos); el
equipo suspendió/saltó el reloj durante la corrida, y las pruebas con tiempos de espera (servidor local, límites de
frecuencia) fallaron por eso. No guardé cuáles eran. Repetida de inmediato: `1576 passed, 9 xfailed in 223.16s`, sin
fallas. Queda como **«por verificar»**: que no haya una prueba frágil frente a un reloj que salta (GitHub Actions lo dirá).

### (a-bis) Integración completa

`CE_PG_ADMIN_URL=postgresql://postgres@127.0.0.1:54329/postgres CE_EXIGIR_BD=1 uv run pytest tests/integracion -q -rs` (con mi corrección ya aplicada): `627 passed in 18850.66s (5:14:10)`, sin una sola omitida (con `CE_EXIGIR_BD=1` faltar la base sería error; `-rs` no listó omisiones). El tiempo del reloj no es fiable (el equipo suspendió la sesión varias veces durante la corrida; la suite real tardó unos 30 minutos de trabajo efectivo): por verificar solo en Actions.

## (b) El token nunca se registra ni se imprime; nunca `service_role`

- `ContextoAcceso.token` es `field(default=None, repr=False, compare=False)` (`core/permisos.py`, diff de la rama);
  `UsuarioAlmacen.token` igual (`core/almacen.py:90-96`); `PeticionHttp.cabeceras` y `.cuerpo` con `repr=False`
  (`core/almacen_supabase.py:118-119`).
- `grep -rn "\.token\|token=" src`: el token solo se usa en `core/almacen.py:103` (arma `UsuarioAlmacen`) y
  `core/almacen_supabase.py:240,243` (cabecera `Authorization`). Ningún `print(` en el servidor (solo en las
  herramientas de línea de comandos `openapi.py` y `esquema_conocido.py`).
- Los únicos registros del adaptador son `almacen_respuesta_inesperada` (operación, estado, `statusCode`[:16]) y
  `almacen_sin_respuesta` (operación y el NOMBRE del tipo de excepción, `[:40]`) (`almacen_supabase.py:208-214,261`);
  ninguno lleva token, ruta ni mensaje. `soporte_sin_borrar` sí lleva la ruta del PDF
  (`soportes_almacen.py:32`): es `<vigencia>/<radicado>_<hora>.pdf`, un radicado administrativo, no el token.
- Pruebas que lo ejercitan (pasan): `test_una_falla_de_red_es_503_y_no_registra_el_token` y
  `test_el_token_no_aparece_en_ningun_repr` (`tests/unit/test_almacen_supabase.py:290,301`).
- `service_role`: `grep -rn -i service_role src` solo da comentarios/rechazos (`config.py:3-5,180-197`,
  `supabase_auth.py:58`, `bd.py:11`, `sql_permitido.py:141`). `core/config.py` rechaza al arrancar cualquier variable
  `CE_*` con `sb_secret_`, el texto `service_role` o un JWT con ese rol (`config.py:179-200`). El adaptador usa
  `self._clave` = la clave publicable (`almacen_supabase.py:228,243`).
- Redirecciones: `_SinRedireccion.redirect_request` devuelve `None` (`almacen_supabase.py:135-147`); prueba
  `test_con_servidor_local_no_sigue_redirecciones` pasa.

## (c) Seguridad del endpoint de cierre

Fuente: `modules/requerimientos/api/rutas.py:180-221`, `dominio/modelos.py`, `aplicacion/casos.py:69-100`.

- **Tamaño máximo 10 MB**: `_pdf_con_limite` rechaza por `Content-Length` declarado y corta la lectura del flujo al pasar
  10 MB (`rutas.py:180-190`). Comprobé el caso SIN `Content-Length` (cuerpo por trozos, 12 MB): `chunked 12MB -> 413 El
  PDF supera los 10 MB` (el cliente envió `transfer-encoding: chunked`, sin `content-length`).
- **Tipo PDF**: `validar_cierre` exige `Content-Type` exactamente `application/pdf` y los 5 primeros bytes `%PDF-`
  (`modelos.py:224-229`); la subida a Storage usa siempre la constante `TIPO_PDF`, no el tipo que mande el cliente
  (`soportes_almacen.py:22`). El depósito además limita a `application/pdf` y 10 MB (`01_schema.sql:389-391`).
- **Ruta generada sin entrada del usuario**: `ruta_soporte(datos.radicado, datos.vigencia, reloj_ms())` con el radicado y
  la vigencia LEÍDOS DE LA BASE (`casos.py:93`) y la hora del servidor; el usuario solo manda el UUID del requerimiento
  (validado como UUID), el ORFEO (regex `^[0-9]{10,20}$`), la fecha y los bytes. El radicado pasa por
  `[^A-Za-z0-9._-]+ → _` y `[:60]` (`modelos.py:178-179`) y la ruta final se vuelve a validar con `ruta_valida` antes de
  armar la dirección (`almacen_supabase.py:252`).
- **Formato del 47** `^<vigencia>/[A-Za-z0-9._-]*_[0-9]+[.]pdf$` (`47_soporte_path_propio.sql:134`): la prueba
  `test_ruta_del_soporte_igual_a_la_3_0_y_valida_para_el_script_47` y la de integración con base con el 47 (la base
  acepta el cierre, el objeto queda con `owner` = la cuenta que cierra) lo confirman; `test_requerimientos_api.py:248`
  comprueba la ruta con `^2026/[A-Za-z0-9._-]*_[0-9]+[.]pdf$`.
- **Orden y falla de red**: primero una lectura corta como el usuario (404 si no lo ve; 422 si ya está cerrado; se repiten
  las revisiones de la pantalla), luego se sube SIN reemplazar (`x-upsert: false`), luego `cerrar_requerimiento`, sin
  llamadas de red dentro de una transacción. Si Storage no responde (red caída, tiempo agotado, 5xx, redirección,
  respuesta enorme) → `AlmacenNoDisponible` → 503 con `Retry-After: 5` y NO se llama a `cerrar_requerimiento`
  (`casos.py:94-96`). Si la base rechaza el cierre (`ErrorDeNegocio`) se intenta borrar el PDF; si falla otra cosa (p. ej.
  conexión cortada al confirmar) NO se borra, porque no se sabe si el cierre quedó (`casos.py:95-100`); lo cubre
  `test_si_falla_la_red_al_cerrar_no_se_borra_el_pdf`.
- **DEFECTO ENCONTRADO Y CORREGIDO.** `validar_cierre` compara las fechas como texto, pero la fecha se convierte con
  `date.fromisoformat`, que en Python 3.12 también acepta `20250101` y `2025-W01-1`. Salida real ANTES de la corrección
  (radicación `2025-03-01`, hoy `2026-12-07`):
  `2025-01-01 -> «anterior a la radicación»`, pero `20250101 -> None` (pasaba) y `2025-1-1 -> None`. Efecto: el PDF
  se subía, la base rechazaba el cierre («anterior a la radicación», `47_soporte_path_propio.sql:129`) y, como no hay política de borrado en
  «soportes», el PDF quedaba suelto (justo lo que la revisión previa quiere evitar). No hay riesgo de datos incorrectos
  (la base revisa la fecha), pero sí PDF huérfanos y un orden de revisiones distinto al de la 3.0.
  Corrección (raíz): `RX_FECHA_ISO = [0-9]{4}-[0-9]{2}-[0-9]{2}` con `fullmatch` en `validar_cierre`, tras comprobar
  que la fecha no esté vacía → `MENSAJE_FECHA_INVALIDA` (422, antes de subir). Pruebas nuevas
  `test_validacion_la_fecha_de_cierre_solo_es_aaaa_mm_dd` (5 casos: `20250101`, `2025-W01-1`, `2025-1-1`, dígitos de
  ancho completo, salto de línea final) y `test_validacion_una_fecha_en_otro_formato_no_sube_el_pdf`.
  Sin la corrección: `7 failed, 72 deselected`; con ella: `7 passed, 72 deselected`. La paridad con la 3.0 no cambia
  (el input `type=date` de la 3.0 siempre entrega `AAAA-MM-DD`; la prueba de paridad sigue pasando).
- Observaciones menores (no bloquean):
  1. Si Storage guarda el archivo pero la respuesta se pierde (tiempo agotado), el PDF queda suelto; un reintento usa otra
     ruta (hora en milisegundos). Mismo límite de la 3.0 y de que no haya política de borrado.
  2. `CE_SUPABASE_URL` solo se valida como `https://…` o `http://localhost`: cualquier servidor `https` sirve
     (`_URL_BASE`, `almacen_supabase.py:104-106`). Es configuración del administrador, no entrada del usuario.
  3. 401 de Storage se responde como 403 (`clasificar_error`, `:198-199`); para el usuario ya autenticado es aceptable.

## (d) Paridad con la 3.0

- Se regeneró `tests/unit/paridad_requerimientos.json` con `node backend/tests/unit/generar_paridad_requerimientos.mjs`
  (esbuild de `frontend/node_modules`) sobre el TypeScript de esta rama: el archivo salió IDÉNTICO (`git status` sin
  cambios). Además, `test_el_typescript_de_la_3_0_no_cambio_desde_que_se_genero_la_paridad` pasa.
- Contra `frontend/src/dominio/requerimientos.ts`: `rutaSoporte` (`:208-215`) = `ruta_soporte` (`modelos.py:174-179`);
  `validarNuevo` (`:150-164`) = `validar_nuevo` (misma lista de revisiones y textos; la de «radicado ya existe» la hace
  el índice único de la base); `validarCarga` (`:178-201`) = `validar_cierre` (mismo orden y textos).
- Contra `frontend/src/datos/supabase/index.ts`: lista (`:1015-1031`) ordena por `fecha_limite`, `id` y filtra por vigencia
  igual (`repositorio_bd.py:48-52`); crear (`:1033-1036`); cerrar en dos pasos con huella SHA-256, subida sin `upsert` y
  borrado del PDF si la base rechaza (`:1038-1057`); escalar (`:1060`); `urlSoporte` con 300 s (`:1064`);
  `errorRequerimiento` (`:96-106`) = textos de `MENSAJES_DE_RESTRICCION` y `SinPermiso`.
- **Diferencias a propósito** (documentadas en `rutas.py:14-17`, y las acepto): el PDF viaja como cuerpo
  `application/pdf` (la 3.0 admite también un nombre `.pdf`); la huella y la ruta las calcula el servidor con datos de la
  base (la 3.0 usa los del navegador); la lista devuelve solo los campos del contrato (la 3.0 pide `*`) y sin paginar (la
  3.0 pagina de a 1000); crear responde 201 con el id.

## (e) Matriz endpoint × rol contra las políticas RLS y `MATRIZ_PERMISOS_ROLES.md`

| Endpoint | Roles en la ruta | Fuente en la base (leída) | `MATRIZ_PERMISOS_ROLES.md` §3.1 |
|---|---|---|---|
| `GET ?vigencia=` | cualquier rol | `req_read` (`01_schema.sql:353-357`): admin, alcalde, control interno todo; secretario y enlace su dependencia | «Ver requerimientos» (:101) |
| `POST` | admin, enlace | `req_ins` (`01:358-361`): admin, o enlace en su dependencia | :102 |
| `POST /{id}/cierre` | admin, secretario, enlace | `cerrar_requerimiento` (47:116-118: `admin, secretario, enlace`; otra dependencia → error) y `soportes_ins` (`01:395-396`) | :104 y :108 |
| `POST /{id}/escalamientos` | admin, alcalde, control interno, enlace | `escalar_requerimiento` (`44:137-139`; enlace solo su dependencia) | :106 (secretario No) |
| `GET /soportes/enlace` | cualquier rol | `soportes_read` (46) decide por dependencia | :108 |

La matriz ejecutable (`tests/permisos/matriz_esperada.py`, filas B-35) coincide; las 35 filas por base (`test_matriz_endpoint_rol_bd`)
pasan. La ruta filtra el rol antes y la base lo vuelve a decidir (defensa en profundidad).

## (f) Nada cambió sin motivo

`git diff --stat origin/main..HEAD` (antes de mi corrección): 34 archivos, todos en `backend/` y `docs/backend/`
(`4543 insertions, 347 deletions`). Cero cambios en `frontend/`, `src/`, `supabase/`, `scripts/`, `public/`, `tests/`
(raíz) ni en el 00. Lo único llamativo: `backend/src/control_entes/main.py` (402 líneas) y
`backend/tests/contrato/test_openapi.py` (215) aparecen casi enteros cambiados porque en `main` tenían saltos de línea
CRLF (194 y 105 `\r`) y la rama los pasó a LF; con `git diff -w --ignore-cr-at-eol` `main.py` queda en `17 insertions,
3 deletions`. Es ruido de formato, no un cambio de lógica; sugiero dejarlo así (el resto del backend es LF).

## (g) El hallazgo de la política de borrado es CIERTO

`grep -n -i "on storage.objects" supabase/*.sql` (sin el 00): políticas de `storage.objects` en 01, 13, 17, 20, 29, 30,
39, 46. De borrado (`for delete`) solo hay dos: `archivo_borrar` (`20_norma_cgsc_y_memoria.sql:169-170`, depósito
`archivo`, admin) y `plantillas_borrar` (`30_proyectar_respuesta.sql:35-36`, depósito `plantillas`, admin). Para
`soportes` hay `soportes_read` (`01:393`, luego alterada en el 46), `soportes_ins` (`01:395`) y `soportes_ins_pm`
(`13:391`, alterada en el 39), y ninguna de `delete` ni `update`; el propio 46 lo dice (`46:25`). `grep "for all"` no
devuelve ninguna política de storage. Por tanto el borrado de compensación (`casos.py:98`) hoy no borra nada: el cierre
rechazado deja el PDF y queda `soporte_sin_borrar` en el registro. **Por verificar en producción**: que lo que hay en
Supabase coincida con los scripts (aquí solo se leyó el repositorio, regla de no tocar Supabase), y qué responde Storage
exactamente (el adaptador espera una lista vacía, `almacen_supabase.py:327-328`).
Sugerencia (decisión de Erika/DATIC, no se hizo): o bien una política de borrado de `soportes` acotada al dueño y a PDF
no registrados, o un trabajo de limpieza para los PDF sueltos.

## Lo que NO se pudo verificar (queda «por verificar»)

1. El adaptador contra un Storage REAL: aquí se probó con un transporte falso, un servidor HTTP local y un doble de Storage
   sobre PostgreSQL con las políticas RLS reales (`tests/integracion/storage_en_base_local.py`). Los códigos de estado y
   `statusCode` exactos de Storage, que `owner` sea el `sub` del token, qué devuelve `remove` sin política y el tiempo con
   10 MB: B-43 en `control-entes-prueba` (el propio docstring del adaptador lo anota, `almacen_supabase.py:38-41`).
2. Las rutas de la API de Storage están copiadas de `@supabase/storage-js` 2.118.0 (citas en el docstring del adaptador);
   no repetí esa lectura de `frontend/node_modules/@supabase/storage-js/dist/index.mjs`.
3. La fragilidad de las pruebas con tiempo ante un salto de reloj (ver (a)).
4. GitHub Actions en verde (no se ejecutó aquí).

## Cambios hechos en esta rama de validación

- `backend/src/control_entes/modules/requerimientos/dominio/modelos.py`: `RX_FECHA_ISO` y su uso en `validar_cierre`.
- `backend/tests/unit/test_requerimientos.py`: 7 casos nuevos (fallan sin la corrección).
- Este informe.
