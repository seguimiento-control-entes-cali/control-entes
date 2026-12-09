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
