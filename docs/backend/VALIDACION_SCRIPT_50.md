# Validación del script 50 · Integridad del hallazgo y de la acción (PR #158)

Fecha: 8-dic-2026. Validador independiente (Opus), distinto del implementador. Rama `feat/script-50-integridad-planes`,
revisada desde el commit 71c871e (base main ccf4d49), en un worktree propio (`pruebas-ramas/validar-50`). Sin tocar
Supabase, sin instalar programas, sin unir el PR. PGlite de la carpeta temporal (`CE_PGLITE`).

**Veredicto: APROBADO con una mejora de pruebas** (commit del validador 6111c91, en la misma rama; debe revisarlo otro
agente). El script es correcto: no se halló ningún error en `supabase/50_integridad_planes.sql`, `deshacer_50.sql` ni
`lectura_previa_50.sql`. La prueba del implementador dejaba pasar 5 mutaciones (todas variantes «el enlace en vez del
secretario», «hallazgo enviado en vez de validado» y dos bordes de M-1/M-2): se agregaron 5 casos y ahora las detecta.

## 1. Los hallazgos se reproducen sin el 50 y se corrigen con él

- `TZ=UTC node tests/integridad-planes-50.test.mjs` (71c871e): `OK: … 245 verificaciones` (50,9 s).
- `CE_PROBAR_COMO=antes CE_LISTAR_FALLAS=1` (71c871e): `FALLAS: 66` = 33 reglas × 2 bases con el 50 (A-1 ×4, A-2 ×10,
  A-3 ×2, M-1 ×3, M-2 ×6, B-1 ×6, B-2 ×2): cada hallazgo de la auditoría existe en la base de hoy y el 50 lo cambia.
- Con los casos del validador (6111c91): UTC `265 verificaciones`, America/Bogota `265 verificaciones`;
  `CE_PROBAR_COMO=antes`: `FALLAS: 76` (las 66 + 10 de los casos nuevos, 5 × 2 bases).

### Flujos legítimos de la 3.0 (leídos en el código, no rotos)

| Flujo (quién) | Qué escribe la 3.0 | ¿Lo frena el 50? |
| --- | --- | --- |
| Análisis de causa (dependencia) | solo `causa_metodo`, `causa_raiz`, `causa_detalle` (`frontend/src/features/planes/Formulacion.tsx:323`, `:241`) | No (lista blanca 50:154-158) |
| Editar hallazgo (solo admin/CI: `EDITA`, `PantallaPlanes.tsx:97`, `:1713-1727`) | mismo `plan_id` y textos (`Formularios.tsx:399-420`) | No: `plan_id` igual no cuenta; CI/admin pueden corregir el texto |
| Crear/editar acción (dependencia) | mismo `plan_id` y `hallazgo_id` (`Formularios.tsx:524-525`), sin `obs_ci*` ni `daci_*` | No (prueba «editar mandando el mismo plan y hallazgo») |
| Observación de CI | `obs_ci`, `obs_ci_estado`, `obs_ci_at` del navegador (`Formularios.tsx:1043-1049`) | No: la base reemplaza la fecha por `now()` |
| «Marcar atendida» | solo con `ctx.edita` = admin/CI (`PantallaPlanes.tsx:262-266`, `:1868`) | No: M-1 solo frena a la dependencia |
| Verificación del DACI (CI) | `daci_*` con `daci_por` = correo del navegador (`dominio/seguimiento-daci.ts:47-60`) | No: la base pone el correo de la sesión; una fecha futura se rechaza (riesgo ya anotado en SCRIPT_50 §5) |
| Calificación (CI) | `cal_cumplimiento`, `cal_efectividad` (`Formularios.tsx:979`) | No: conserva `obs_ci_at` y `daci_por` |
| Reportar avance con PDF, prórrogas, traslados, enviar/validar/devolver | funciones del módulo con `pm.interno` (00:1280, 2303, 3118-3165, 5195-5232, 5772) | No: el 50 deja pasar `pm_interno()` |
| Papelera / restaurar | `pm_restaurar` activa `pm.interno` (00:2267) y reinserta con INSERT; documentos: solo UPDATE de `eliminado_at` (`datos/supabase/index.ts:771-775`) | No (el disparador del archivo es solo INSERT) |
| Subir documento al archivo (dependencia) | primero sube a «archivo» con ruta `<plan>/<año>/…` (`dominio/planes-memoria.ts:70-75`), luego registra (`datos/supabase/index.ts:731-749`) | No: dueño = la sesión; la política `archivo_doc_subir_dep` ya exigía `plan_id` (29:118-122) |
| Backend (B-36) | sube con el token del usuario (`backend/src/control_entes/core/almacen_supabase.py:8`, `:244`) | No |
| Importar Excel (CI/admin) | planes suscritos y avances validados | No (prueba «el Super administrador importa un plan suscrito…») |

Sin claves foráneas `on delete set null` hacia `pm_hallazgos` (13:46, 18:11): ningún borrado en cascada dispara el
UPDATE del 50 con usuario.

## 2. Palabra prohibida, idempotencia, protecciones y reversa

- `grep -ci drop`: 0 en el 50, `deshacer_50.sql` y `lectura_previa_50.sql`.
- Foto del catálogo propia (funciones con huella, dueño, ACL y `proconfig`; disparadores con `tgtype` y estado; políticas;
  columnas; permisos de tablas; conteos), sobre el instalador sin el 50:
  - 50 dos veces: ambas 12/12 true; **diferencia entre la 1.ª y la 2.ª ejecución: ninguna**.
  - antes → con el 50: solo `pm_importar` (674747ef… → 630cde9b…, mismo `security definer`, `search_path=public` y ACL
    `{postgres=X, authenticated=X}`), 3 funciones nuevas (ACL solo postgres y service_role) y 3 disparadores activos.
    Políticas, columnas, permisos y datos: iguales.
  - `deshacer_50`: 4/4 true; antes → deshecho: `pm_importar` vuelve EXACTAMENTE a la huella cruda del 39 (674747ef…);
    quedan solo las 3 funciones (sin EXECUTE de usuarios) y los 3 disparadores en estado `D` (desactivados), como dice
    su encabezado (no se pueden borrar por la regla del conector). Nada más cambia.
- Protecciones probadas por el validador (además de las de la prueba): guarda de hallazgos del 40 desconocida, función
  nueva del 50 alterada, disparador `trg_pm_hallazgos_z50_integridad` con otra función, y `pm_importar` sin
  `security definer` → el 50 se detiene con su mensaje («No se cambió nada») en los 4 casos.

## 3. `pm_importar` = la del 39 salvo B-2

Diff del cuerpo de 39_alinear_permisos_planes.sql contra 50_integridad_planes.sql:263-384: solo (a) dos variables
`v_req` y `v_origen`, (b) el bloque B-2 que las anula para la dependencia (50:308-322), (c) su uso en el INSERT del plan
(50:336, :338) y (d) el `case` de la dependencia del hallazgo (50:348-350). Nada más. Ninguno de los scripts 40-49
redefine `pm_importar` (`grep -l`). Detalle menor sin efecto práctico: el `::uuid` de `v_req`/`v_origen` se evalúa al
declarar, antes de la revisión del rol; un texto que no es uuid da el mismo error que antes, solo antes.

## 4. Mutaciones propias (distintas de las 12 del implementador)

Sobre la sección del 50 en una copia del 00 (el 00 se restauró y `git status` quedó limpio tras cada ronda):

| Id | Mutación | Con la prueba del implementador (71c871e) | Con los casos del validador (6111c91) |
| --- | --- | --- | --- |
| V1 | archivo: sin exigir la carpeta `<plan_id>/` | detectada | detectada |
| V2 | archivo: el enlace se salta B-1 | **NO detectada** | detectada (B-1 validador) |
| V3 | A-1: CI cambia la dependencia también con el hallazgo **enviado** | **NO detectada** | detectada (A-1 validador) |
| V4 | A-2: el enlace se salta la lista blanca | **NO detectada** | detectada (A-2 validador) |
| V5 | M-1: el enlace cambia el estado de la observación | detectada | detectada |
| V6 | B-2: no revisa el plan de origen | detectada | detectada |
| V7 | M-2: `daci_por` del navegador si viene | detectada (por la autoprueba del propio script: «Autoprueba 50 (fecha y firma de la base) fallida») | detectada |
| V8 | M-2: quitar la verificación conserva la fecha enviada | **NO detectada** | detectada (M-2 validador) |
| V9 | M-1 al crear: solo mira el texto `obs_ci` | **NO detectada** | detectada (M-1 validador) |

Casos agregados en `tests/integridad-planes-50.test.mjs` (cada uno falla sin el 50 y con su mutación): A-1 con hallazgo
enviado; A-2 por el enlace; M-1 acción creada con `obs_ci_estado = 'atendida'` sin texto; M-2 quitar la verificación
con una fecha escrita; B-1 por el enlace con el archivo huérfano de CI.

## 5. Otras suites (UTC, rama 71c871e)

`rls.test.mjs` 173 OK · `rol-nulo-niega.test.mjs` 130 OK · `instalador.test.cjs` 58 OK ·
`permisos-planes-39-40.test.mjs` 716 OK. CI de GitHub en 71c871e: pruebas, calidad (UTC y Bogotá), frontend (UTC y
Bogotá), contenedor, backend-puerta, cambios: success (publicar: skipped).

## 6. Convivencia con el script 43 (PR #154)

- **Base de datos: no chocan.** El 43 trabaja en `pm_planes` (columnas `suscrito_*`, disparador
  `trg_pm_suscripcion_registro`, que deja pasar `pm_interno()`); no toca `pm_importar`, `pm_hallazgos`, `pm_acciones`
  ni las guardas del 40 (0 menciones de `pm_importar` en el 43). El 50 no toca `pm_planes`; sus autopruebas crean planes
  sin usuario (el 43 los deja pasar) y `pm_importar` corre con `pm.interno`.
- **Archivos: sí chocan** (`git merge-tree`): `00_instalar_todo.sql` (generado), `supabase/README.md`,
  `tests/ejecutar-pruebas.cjs`, `tests/permisos-planes-39-40.test.mjs`, `tests/rol-nulo-niega.test.mjs`,
  `docs/datic/REGISTRO_AGENTES.md`. `huella_esquema.json` se une solo y es igual a la regenerada (comprobado).
  Tipos de la 3.0: solo los cambia el 43.
- **Ensayo de unión** (worktree temporal `pruebas-ramas/validar-50-con43`, sin subir): resolución = conservar ambos;
  listas «antes» y «con39» de las pruebas con `'43'` y `'50'`; «con40» de 39-40 queda `instaladorSin(['43'])` (como
  en el 43); `node scripts/generar-instalador.mjs` → 8172 líneas; huella regenerada idéntica a la unida. Resultado de
  las suites: ver §6.1.
- **Orden recomendado:** unir primero el **43** (PR #154, ya validado y más antiguo), luego poner al día la rama del 50
  con main, resolver como arriba, regenerar el 00 (`node scripts/generar-instalador.mjs`) y la huella
  (`npm run bd:huella`), y repetir las suites con PGlite antes de unir el #158. En Supabase el orden es indiferente
  (ninguno exige al otro), pero se recomienda 43 → 50, igual que en el repositorio.

### 6.1 Suites con 43 + 50 unidos

43 (fe1d99c) + 50 (6111c91) unidos localmente, 00 regenerado, UTC, PGlite: `integridad-planes-50` 265 OK ·
`registrar-suscripcion-43` 188 OK · `instalador` 59 OK · `rls` 173 OK · `rol-nulo-niega` 130 OK ·
`permisos-planes-39-40` 716 OK. No se corrieron en local las pruebas del backend ni del frontend con la unión (las corre
GitHub Actions en el PR que ponga al día la rama): por verificar en esa CI.

## 7. Observaciones (no bloquean)

- O-1 (3.0, bajo): al importar, la dependencia ve y puede elegir OTRA dependencia para un hallazgo
  (`frontend/src/features/planes/Importar.tsx:96-101`, `:440-447`); con el 50 ese hallazgo queda sin dependencia sin
  que la pantalla lo diga. Avisarlo en la vista previa (Tarea 2 de la auditoría).
- O-2 (3.0, bajo, ya anotado por el implementador): el formulario del DACI no impide una fecha futura
  (`SeguimientoDaci.tsx:176-178`, `max="2100-12-31"`); la base la rechaza con mensaje claro.
- O-3 (backend, bajo): sigue aceptando `obs_ci_at` y `daci_por` en el cuerpo; la base los reemplaza (Tarea 2).
- O-4: la reversa deja las funciones y los disparadores desactivados (documentado; no hay forma sin la palabra
  prohibida). Si se deshace el 39 o el 40, antes se deshace el 50 (README).
- Por verificar en Supabase real (no se tocó): `storage.objects.owner` en subidas al depósito «archivo» (el 46 lo
  verificó para «soportes» y «archivo» en producción) y los mensajes en la 3.0.

## 8. Segunda validación: puesta al día con 43, 49, 51, 52 y 53 (16-dic-2026, commit aac1649)

Validador distinto del implementador y del primer validador. Sin tocar Supabase. **Veredicto: APROBADO**; el SQL no
necesita cambios y la prueba queda reforzada por este validador.

- **Cambio en el 50 desde 50e8e7b:** solo una frase del encabezado. Las huellas de las cuatro funciones coinciden con las
  del propio script.
- **Palabra que rechaza el conector:** 0 apariciones en el 50, `deshacer_50.sql` y `lectura_previa_50.sql`, comentarios
  incluidos.
- **Unión con main f023549:** la diferencia contra main solo contiene lo del 50. En README, REGISTRO_AGENTES y
  ejecutar-pruebas se conserva todo lo de ambos lados. Regenerar el 00 y la huella no deja diferencias.
- **Bases de hoy:** la prueba partía de una producción sin 52 ni 53 y con `pm_avisos`, que no es la real. Ahora parte de
  producción (sin 24, 37 ni 50) y de `control-entes-prueba` (sin el 50). En las dos: «antes del 50», 12/12 true, repetible,
  ninguna función, política ni disparador ajeno cambia, mismas filas en cada tabla, el flujo de dos firmas del 51 y la
  importación funcionan, y `deshacer_50` da todo true y permite volver a aplicarlo.
- **Salida (PGlite 0.5.15):** `integridad-planes-50` 503 verificaciones en UTC y en America/Bogota; con
  `CE_PROBAR_COMO=antes`, 80 fallas (la prueba falla sin la corrección). En UTC: instalador 62, 51 354, rls 173,
  rol-nulo-niega 130, permisos-planes-39-40 716, todas OK.

Mutaciones propias (con las huellas del script recalculadas, para que no las delate la huella):

| Id | Mutación | Prueba de aac1649 (bases corregidas) | Prueba reforzada |
| --- | --- | --- | --- |
| W1 | archivo: vale un objeto de cualquier depósito | **NO detectada** | detectada |
| W2 | archivo: exige la carpeta del año (rompe el 51) | detectada por el flujo del 51 | detectada |
| W3 | M-2: `daci_por` suelto no se conserva | detectada | detectada |
| W4 | M-2: `obs_ci_at` suelto no se conserva | detectada | detectada |
| W5 | A-1: no deja reasignar un hallazgo devuelto | **NO detectada** | detectada |
| W6 | archivo: no cuenta participar solo con una acción | **NO detectada** | detectada |
| W7 | archivo: no cuenta haber creado el plan | **NO detectada** | detectada |
| W8 | importar: pierde el plan de origen que la dependencia sí ve | **NO detectada** | detectada |
| W9 | importar: asigna a quien importa el hallazgo sin dependencia | detectada | detectada |
| W10 | hallazgos: no deja pasar las funciones del módulo (bloquea enviar la formulación) | **NO detectada** | detectada |
| W11 | acciones: no deja pasar las funciones del módulo | **NO detectada** | sin caso |
| W12 | importar: deja `pm.interno` encendido al terminar | **NO detectada** | detectada |

W11 queda sin caso en esta prueba: no se halló en ella una función del módulo cuyo resultado cambie con esa mutación.

Por verificar en Supabase real: `storage.objects.owner` al subir al depósito «archivo» desde la 3.0, y los mensajes en
pantalla.
