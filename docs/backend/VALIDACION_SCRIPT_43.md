# Validación del script 43 · «Registrar la suscripción» (PR #154)

Validador independiente, 8-dic-2026 (no escribió el código del implementador). Rama `feat/script-43-registrar-suscripcion`,
recibida en f4ac179; worktree propio `pruebas-ramas/val-43`. No se tocó Supabase.

## 1. Veredicto

**APROBADO CON CORRECCIONES** (hechas en esta validación, en la misma rama). El 43 cumple la decisión del 5-dic
(«Registrar la suscripción» con nombre y cargo de quien firmó; H1 intacta) y ahora también la del 8-dic (firma el
Alcalde por defecto). Se encontró un error real que la CI del backend no había mostrado en la rama (V-1, alto) y se
corrigió desde la raíz. Se puede unir cuando la CI del último commit esté en verde (estado en §6) y ejecutar en el
orden de §7.

## 2. Qué se revisó (con fuente)

- **Guarda** `pm_planes_suscripcion_guard` (`supabase/43_registrar_suscripcion.sql`, sección 3): con usuario y sin
  `pm.interno`, al ENTRAR a `en_ejecucion` exige nombre (5–200) y cargo (3–200) recortados, fecha no futura con
  `public.hoy_colombia()` (zona Colombia) y anota `suscripcion_registrada_uid = auth.uid()` y `_at = now()`; nadie
  escribe esas dos columnas (excepción si cambian); en plan suscrito o cerrado no se deja vacío el firmante; al
  INSERT con usuario las limpia. Huella `5fb8d024ab3cd656dbecd9e22473ad78` (recalculada por el validador con el mismo
  método: igual). No es security definer; sin EXECUTE para anon/authenticated. Sin la palabra `drop` (conteo 0).
- **H1 no se rompe**: el disparador `trg_pm_suscripcion_registro` corre después de `trg_pm_planes_suscribir_guard`
  (orden alfabético; verificación `orden_del_40_intacto`); la prueba lo comprueba (H1 primero).
- **Quién registra**: política `pm_planes_upd` solo `admin` y `control_interno` (`39_alinear_permisos_planes.sql:107-109`);
  la dependencia y el alcalde: 0 filas (prueba). Control Interno registra; el Super administrador de respaldo.
- **Otras rutas**: API directa = mismo `update` (cubierto por el disparador); «Importar Excel» (`39:315-329`) inserta
  con `pm.interno` y lista de columnas explícita: no puede traer `suscrito_*` ni `suscripcion_registrada_*` (por
  decisión de Erika los planes importados pueden entrar ya suscritos, con firmante vacío); restaurar de la papelera
  (`pm_reinsertar`, `20_norma_cgsc_y_memoria.sql:284-297`) reinserta la fila de la auditoría, no datos del navegador.
  Sin usuario (SQL Editor, tareas) pasa como hoy.
- **Columnas no falsificables**: `suscripcion_registrada_uid/at` solo las escribe la base (prueba y mutación M2/M3).
- **Compatibilidad 3.0**: bandera `v43` (`frontend/src/datos/supabase/index.ts`, consulta de la columna); sin el 43 no
  pide ni envía nada (prueba `registrar-suscripcion.test.ts`).
- **Backend**: ver V-1 y V-2.

## 3. Hallazgos

| Id | Severidad | Hallazgo | Estado |
|---|---|---|---|
| V-1 | **Alta** | Con el 43 instalado, el backend NO podía registrar una suscripción: `PUT /api/v1/planes/plan/{id}` no aceptaba `suscrito_nombre`/`suscrito_cargo` y la base respondía 422 «Indique el nombre de quien firmó…». La CI del backend lo detectó al poner la rama al día (`calidad (UTC)` del commit 3e9c3d6: `test_planes_escrituras_api.py::test_suscribir_solo_con_todo_validado_h1` FAILED, 1 failed / 3842 passed). En los commits del implementador (f4ac179, fd6d04d) el flujo del backend no corrió (solo `pruebas` y `frontend`; por qué: **por verificar**). | **Corregido** (18974ca): `ACTUALIZAR_PLAN` (`backend/src/control_entes/modules/planes/dominio/escrituras.py`) y `_SQL_ACTUALIZAR_PLAN` (`infraestructura/escrituras_bd.py`, parámetros $25 y $26) los escriben; `PlanCambios` los admite (hasta 200); `ESCRIBE_FIRMANTE_43 = True` (`api/rutas.py`). La prueba H1 ahora exige 422 sin firmante y 200 con firmante, nombre recortado por la base y `suscripcion_registrada_uid` = Control Interno. |
| V-2 | **Alta** (decisión) | La decisión de Erika del 8-dic (firma el Alcalde; cargo «Alcalde Distrital de Santiago de Cali»; nombre en Configuración; otro firmante solo por excepción) no estaba: la ventana proponía el `representante_legal` del informe. | **Implementado**: 43 agrega `config.firmante_planes_nombre` ('') y `config.firmante_planes_cargo` ('Alcalde Distrital de Santiago de Cali') con tope de 200 (`config_firmante_planes_largo`) y su protección/verificación; 3.0: tarjeta en Configuración (Super administrador) y ventana con el Alcalde en solo lectura y casilla de excepción; backend `sistema` lee y guarda esas columnas con las mismas reglas. La guarda de `pm_planes` no cambia (huella igual). |
| V-3 | Media | Orden de despliegue: el backend de `main` LEE las columnas del 43 (`repositorio_bd.py` `_SQL_PLANES`). Al unir, Render (`control-entes-backend-prueba`, despliegue automático desde `main`) y la prueba de carga B-44 parte 1 apuntan a `control-entes-prueba`, que aún no tiene el 43: `GET /api/v1/planes` fallaría (500) hasta ejecutarlo allí. Hoy sin efecto para usuarios (CE_AUTH_MODO apagado, la 3.0 no apunta al backend). | Documentado: ejecutar el 43 en `control-entes-prueba` en seguida de unir (§7). |
| V-4 | Media | La 3.0 al CREAR un plan mandaba `suscrito_nombre`/`suscrito_cargo` vacíos (con `v43`); por el backend (`PlanNuevo` cerrado) eso sería 422. | **Corregido**: al crear no se piden ni se envían (`Formularios.tsx`; un plan nuevo nace en formulación, H1); prueba en `PlanesOficio.test.tsx`. |
| V-5 | Baja (preexistente, del 40) | Un plan puede CREARSE directamente en estado `cerrado` con usuario (`pm_planes_suscribir_guard` solo bloquea `en_ejecucion` al insertar, `40:397-402`): no pasa por H1 ni por el firmante. Reabrirlo sí exige ambos. | Sin corregir; para una decisión aparte. |
| V-6 | Baja | En `tests/permisos-planes-39-40.test.mjs` el modo completo instala todo SIN el 43 (`instaladorSin(['43'])`). La convivencia 40+43 la cubre `registrar-suscripcion-43.test.mjs`. | Aceptado. |
| V-7 | Info | El backend no ofrece aún la pantalla «Editar plan» con firmante al crear ni exportaciones con el firmante (SCRIPT_43 §7). | Pendiente del plan. |

## 4. Mutaciones propias (todas detectadas)

Arnés: copia el 43, aplica la mutación, recalcula su huella en el 43, el 00, la lectura previa, la reversa y la prueba
(para que no la detecte solo la huella), regenera el 00 y corre `tests/registrar-suscripcion-43.test.mjs`.

| # | Mutación | Resultado |
|---|---|---|
| M0 | quitar «fecha no futura» | detectada (autoprueba del 43: «fecha futura… NO SE RECHAZÓ») |
| M1 | el INSERT no limpia quién registró | detectada («alta con usuario: quién registró queda vacío») |
| M2 | quitar la protección de `suscripcion_registrada_*` | detectada (autoprueba «columna protegida») |
| M3 | nombre mínimo 1 en vez de 5 | detectada («nombre de menos de 5 caracteres: rechazado») |
| M4 | sin recortar espacios | detectada (autoprueba «registrar») |
| M5 | corregir el firmante de un plan suscrito sin validar | detectada (autoprueba «vaciar el cargo») |
| M6 | 3.0: campos del firmante siempre editables | detectada (`PlanesOficio.test.tsx`: `expected [false,false] to deeply equal [true,true]`) |

Tras cada mutación: `git checkout` (árbol limpio, comprobado con `git status`).

## 5. Salidas reales (locales, portátil; solo las pruebas del 43 y de planes)

- `node tests/registrar-suscripcion-43.test.mjs` (CE_PGLITE, con el 49 instalado): **178 verificaciones OK** al poner la
  rama al día; **188 verificaciones OK** con las pruebas del validador (config por rol, topes y protección de tipo).
- `npx vitest run src/dominio/registrar-suscripcion.test.ts src/app/PlanesOficio.test.tsx`: **11 passed**; después del
  cambio de creación, `PlanesOficio.test.tsx`: **2 passed**. `Configuracion.test.tsx` y `pruebas/paridad-configuracion.test.ts`:
  **5 passed**.
- `npx tsc -b --noEmit`: 0; `npx eslint` (archivos tocados): 0; `prettier --check`: «All matched files use Prettier code
  style!»; `npm run bd:huella:revisar`: «Huella del esquema al día»; `npm run tipos:bd:revisar`: «tipos de la base al día».
- Backend: unidad + contrato **310 passed** (antes de V-1); tras V-1/V-2: `ruff check` «All checks passed!», `ruff format
  --check` «266 files already formatted», `mypy src` «Success: no issues found in 150 source files».
- CI de 18974ca: `calidad (UTC)` **3851 passed, 6 skipped, 9 xfailed**; frontend (UTC y Bogotá) success. Estado final en §6.

## 6. Estado de la CI en el último commit

Commit f97b557 (consultado con la API de GitHub): backend-puerta, calidad (UTC), calidad (America/Bogota), contenedor,
frontend (UTC) y frontend (America/Bogota) de los dos flujos, pruebas (los dos) y cambios: **success**; publicar: skipped
(manual). Este commit solo agrega esta línea al informe.

## 7. Pasos para ejecutarlo (prueba → publicar 3.0 → producción)

1. Unir el PR #154 con la CI en verde. Render redepliega solo.
2. **En seguida**, `control-entes-prueba`: `supabase/consultas/lectura_previa_43.sql` (antes: 0 columnas `suscri%` y 0
   `firmante_planes_%`; H1 del 40 presente), luego el 43 (sin `drop`; una transacción): las **8** columnas de la
   verificación en true. Repetirlo: sigue en true. Comprobar `/salud/lista` de Render.
3. Publicar la 3.0 con `node scripts/publicar-pages.mjs`. Con producción aún sin el 43, la 3.0 se comporta como hoy
   (`v43` false).
4. Producción: lectura previa (mismo estado que la prueba antes del 43; anotar conteos de planes y auditoría), el 43
   (8/8 true), lectura después (mismos conteos de planes; las autopruebas no dejan filas).
5. Erika (Super administrador) escribe el nombre del Alcalde en Configuración → «Quién firma los planes de
   mejoramiento». Mientras no lo haga, Control Interno solo puede registrar marcando la excepción.
6. Por verificar en la app con un caso real: registrar la suscripción de un plan (la base anota quién y cuándo).

## 8. Segundo validador (8-dic-2026, noche): revisión de las correcciones del primer validador

Agente distinto del implementador y del primer validador. Worktree propio `pruebas-ramas/val2-43`, recibido en `fe1d99c`.
Revisó los commits 3e9c3d6, 94e6682, 18974ca, f97b557 y fe1d99c. No tocó Supabase ni unió el PR.

**Veredicto: APROBADO CON CORRECCIONES** (solo pruebas nuevas; ni el 43 ni el código de la 3.0 o del backend cambian).

### 8.1 Lo comprobado ejecutando (salidas reales)

- Puesta al día con `main` (ccf4d49, con el 49): `origin/main` es ancestro de la rama; `node scripts/generar-instalador.mjs`
  → «00_instalar_todo.sql: 7652 líneas» y `git status` limpio (el 00 de la rama es idéntico al regenerado). Las únicas líneas
  quitadas respecto a `main` son reemplazos del propio 43 (topes 601 848 → 602 289, «Aprobar y suscribir», listas de
  `instaladorSin` que ahora incluyen el 43); nada del 49 se perdió. `npm run tipos:bd:revisar` → «tipos de la base al día
  (27 tablas, 3 vistas, 34 funciones)»; `npm run bd:huella:revisar` → «Huella del esquema al día con los scripts.»
- Script 43: 0 apariciones de «drop» en el 43, su lectura previa y su reversa. Huella de la guarda recalculada fuera de la
  base con el mismo método: `5fb8d024ab3cd656dbecd9e22473ad78` (igual). Orden: `trg_pm_planes_suscribir_guard` <
  `trg_pm_suscripcion_registro` en orden alfabético (H1 primero). Escritura de `config.firmante_*` solo para el Super
  administrador (`config_write`), lectura por todos los activos (prueba existente).
- `node tests/registrar-suscripcion-43.test.mjs` (PGlite): **188 verificaciones OK** al recibir la rama; **200** con las
  pruebas nuevas (TZ=UTC).
- Backend (`uv`, Python 3.12.16): `ruff check` «All checks passed!»; `ruff format --check` «267 files already formatted»;
  `mypy` «Success: no issues found in 266 source files»; `lint-imports` «Contracts: 4 kept, 0 broken»; `openapi --revisar`
  «openapi.json está al día»; `esquema_conocido --revisar` «al día con supabase/huella_esquema.json»;
  `pytest tests/unit tests/contrato` **2880 passed, 4 skipped, 9 xfailed**; integración con PostgreSQL 17 portátil
  (`test_planes_escrituras_api.py -k h1` y `test_esquema_conocido_en_bd.py`): **8 passed** (incluye 422 sin firmante y 200
  con firmante, nombre recortado y `suscripcion_registrada_uid` = Control Interno). La batería completa del backend no se
  repitió en el portátil (más de 1 h): la CI de fe1d99c la corrió en verde.
- Tope 602 289: coherente. 602 289 − 601 848 = 441 bytes = `"suscrito_nombre":` + 200 + comillas y coma (221) +
  `"suscrito_cargo":` + 200 + comillas y coma (220), con `Corto` = 200. Muy por debajo del tope por defecto (2 MiB).
- 3.0: `tsc -b --noEmit` salida 0; `eslint .` salida 0; `prettier --check` «All matched files use Prettier code style!»;
  `vitest run src/app/PlanesOficio.test.tsx` **4 passed** (2 nuevas).

### 8.2 Hallazgos

| Id | Severidad | Hallazgo | Estado |
|---|---|---|---|
| V2-1 | Baja (hueco de prueba) | El tope de 200 del **cargo** en `pm_planes` no tenía prueba: la mutación `length(new.suscrito_cargo) > 2000` (43:180) pasaba con 188 verificaciones OK. | **Corregido**: prueba «cargo de más de 200 caracteres: rechazado» (`tests/registrar-suscripcion-43.test.mjs`, bloque 1-bis). |
| V2-2 | Baja (hueco de prueba) | «Fecha no futura en hora de Colombia» solo se probaba con la zona de la sesión en UTC: si la guarda usara `current_date`, la prueba lo detectaba solo entre 7 p. m. y medianoche de Colombia. | **Corregido**: el bloque 1-bis cambia la zona de la sesión a UTC+14 (mañana en Colombia sigue siendo futura) y a UTC−12 (hoy en Colombia se acepta); juntas cubren las 24 horas. |
| V2-3 | Baja (hueco de prueba) | V-4 se declaró probado, pero `PlanesOficio.test.tsx` solo miraba que el campo no se VIERA al crear: quitar el `if (!p) { delete … }` de `Formularios.tsx:163-166` no hacía fallar ninguna prueba (la demo acepta cualquier columna). | **Corregido**: prueba «V-4: al crear un plan (con el 43) no se envían nombre ni cargo» con un espía sobre `planes.guardar`. |
| V2-4 | Baja (hueco de prueba) | No había prueba de pantalla de la 3.0 SIN el 43 (`v43 = false`) en la ventana «Registrar la suscripción». | **Corregido**: prueba «sin el 43 (v43 = false) … no pide quién firmó» (`Oficio.tsx:227`). |
| V2-5 | Baja (observación de diseño) | La fecha no futura se exige solo al ENTRAR a ejecución (43:185-188); después Control Interno o el Super administrador pueden cambiar `fecha_suscripcion` de un plan suscrito a una fecha futura sin rechazo. | Sin corregir: cambiar la regla es decisión aparte (afecta la edición de planes de antes). |
| V2-6 | Info | `CambiosConfiguracionEntrada` (backend, `sistema/api/rutas.py:94-95`) mide los 200 caracteres ANTES de quitar espacios; la 3.0 y la base, después. Un texto de 200 con espacios alrededor daría 422 en el backend. | Sin efecto práctico (la 3.0 envía el texto recortado); anotado. |
| — | — | V-3 del primer validador (Render y B-44 contra `control-entes-prueba` sin el 43 al unir) se confirma: ejecutar el 43 en prueba en seguida de unir. | Igual que §7. |

### 8.3 Mutaciones propias (todas detectadas; árbol restaurado con `git checkout` y `git status` limpio tras cada una)

Arnés: cambia el 43, recalcula su huella en el 43, la lectura previa, la reversa y la prueba, regenera el 00 y corre la prueba.

| # | Mutación | Resultado |
|---|---|---|
| A1 | quitar «fecha no futura» | autoprueba del 43: «fecha futura… NO SE RECHAZÓ» |
| A2 | quitar la protección de quién/cuándo registró | autoprueba «columna protegida… NO SE RECHAZÓ» |
| A3 | el INSERT no limpia quién registró | «alta con usuario: quién registró queda vacío» |
| A4 | tope del nombre 2000 | «nombre de más de 200 caracteres: rechazado» |
| A5 | tope del cargo 2000 | **sobrevivía** (188 OK); con la prueba nueva: «cargo de más de 200 caracteres: rechazado» |
| A6 | `current_date` en vez de `hoy_colombia()` (con la autoprueba ajustada para no delatarla) | «fecha de suscripción futura: rechazada» (a esta hora); el bloque 1-bis la cubre a cualquier hora |
| A7 | 3.0: enviar nombre y cargo al crear | prueba nueva V-4: «expected [...] to not include 'suscrito_nombre'» |
| A8 | 3.0: mostrar el firmante aunque falte el 43 | prueba nueva sin el 43: «expected <input id="pmApNom"…> to be null» |
| A9 | backend: quitar `suscrito_nombre`/`suscrito_cargo` de `ACTUALIZAR_PLAN` | ver 8.4 |

### 8.4 Mutación del backend (A9)

Quitar `"suscrito_nombre"` y `"suscrito_cargo"` de `ACTUALIZAR_PLAN` (`planes/dominio/escrituras.py`):
`test_planes_escrituras_api.py::test_suscribir_solo_con_todo_validado_h1` **falla** (`assert 500 == 422`: la consulta
espera los parámetros $25/$26). Restaurado con `git checkout` (árbol limpio).

### 8.5 Commits de esta validación y CI

- `b403add` (pruebas nuevas V2-1 a V2-4) y el commit de este informe y del registro de agentes, en la misma rama.
- CI de fe1d99c (API de GitHub): backend-puerta, contenedor, calidad (UTC y America/Bogota), cambios, frontend (UTC y
  America/Bogota, de los dos flujos) y pruebas: **success**; publicar: skipped. La CI del último commit: ver el informe
  final del agente (se consultó tras el push).
- Lo hecho por este validador (solo pruebas) lo debe revisar otro agente antes de unir (regla 4).
