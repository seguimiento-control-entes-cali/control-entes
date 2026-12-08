# Validación de B-36 parte 2 (escrituras de plan, hallazgo, acción y traslado)

- Rama validada: `feat/backend-b36-p2`, commit `d5d3d3e` (PR #128). Validación en la rama `validar/b36-p2`.
- Validador: agente aparte (no escribió el código), 7 y 8-dic-2026. Sin tocar `frontend/`, `src/`, `supabase/` ni Supabase.
- La unión con `main` (B-37 ya unido, PR #124) NO la hace este validador: la hace el coordinador después del veredicto.

## Veredicto

**APROBADO con correcciones.** Una corrección en la rama `validar/b36-p2` (commit `2c4cceb`): diferencia de
comportamiento con la 3.0 en la actualización de acciones (§2). Lo demás se verificó como lo declara el implementador,
con las salvedades de §5 (hallazgos de la base, sin corregir aquí) y §7 (por verificar).

## 1. Resultados reales

Calidad (rama de validación, 8-dic-2026):

```
uv run ruff check                                  -> All checks passed!
uv run ruff format --check                         -> 195 files already formatted
uv run mypy                                        -> Success: no issues found in 194 source files
uv run lint-imports                                -> Contracts: 4 kept, 0 broken.
python -m control_entes.herramientas.openapi --revisar          -> openapi.json está al día.
python -m control_entes.herramientas.esquema_conocido --revisar -> core/esquema_conocido.py está al día con supabase/huella_esquema.json.
```

GitHub, commit `d5d3d3e` (PR #128, consulta a la API de check-runs): backend-puerta success, contenedor success,
calidad (UTC) success, calidad (America/Bogota) success, frontend (UTC) success, frontend (America/Bogota) success,
pruebas success, cambios success, publicar skipped.

Pruebas locales con el candado del portátil (PostgreSQL portátil 54329, `CE_EXIGIR_BD=1`):

- Prueba nueva del validador SIN la corrección: `1 failed, 23 deselected` (422 «La Resolución 24.043 (artículo 12)…»).
- Con la corrección: `tests/integracion/test_planes_escrituras_api.py` + `tests/unit/test_planes_escrituras.py`:
  `91 passed in 91.00s`.
- Unitarias de escrituras + candados de SQL: `491 passed, 9 xfailed in 18.03s`.
- Batería completa: §6.

## 2. Corrección: la acción sin calificación no dispara `pm_calificacion_guard`

Causa. La actualización parcial del backend usa un SQL literal que asigna TODAS las columnas de la acción
(`col = case when 'col' = any($1) then $n else col end`, `infraestructura/escrituras_bd.py`). El disparador
`trg_pm_calificacion_guard` es `before insert or update of cal_cumplimiento, cal_efectividad`
(`supabase/20_norma_cgsc_y_memoria.sql:72`) y mira el valor NUEVO, no si cambió (20:63: `if new.cal_cumplimiento is
distinct from 1 and new.cal_efectividad is distinct from 1 then return new`). En PostgreSQL un disparador `update of`
se dispara si la columna está en el `set`, cambie o no. En la 3.0, `update(o)` de PostgREST (`frontend/src/datos/
supabase/index.ts:631-639`) solo nombra las columnas enviadas, así que la observación de Control Interno
(`Formularios.tsx:1043-1049`) o la verificación del DACI (`SeguimientoDaci.tsx:127`) no lo disparan.

Efecto. Una acción calificada con 1 cuando su plan era de otra resolución, cuyo plan pasa después a la Res. 24.043
(Control Interno cambia `resolucion` o `fecha_suscripcion` del plan: `pm_resolucion_de`, 20:46-56; ambas columnas están
en `PlanCambios`), quedaba bloqueada en el backend para la observación y la verificación del DACI (422), mientras que en
la 3.0 sí se guardan. La implementación lo daba por «inofensivo» solo para `trg_pm_planes_suscribir_guard`
(`B36_PLANES.md` §3.4 punto 4), que sí compara con el valor anterior (40:404).

Corrección (commit `2c4cceb`): `dominio/escrituras.py` agrega `CALIFICACION`, `ACTUALIZAR_ACCION_SIN_CALIFICACION` y
`columnas_al_actualizar()`; `infraestructura/escrituras_bd.py` agrega `_SQL_ACTUALIZAR_ACCION_SIN_CALIFICACION` (literal,
pasa la lista blanca) y lo usa cuando la actualización de la acción no trae `cal_cumplimiento` ni `cal_efectividad`.
Si se califica, se usa el SQL de siempre y la guarda actúa (la base decide).

Pruebas: `test_la_observacion_no_dispara_la_guarda_de_calificacion_si_no_se_califica` (integración; falla sin la
corrección, salida en §1 y mutación M6), `test_la_accion_sin_calificacion_no_nombra_las_columnas_de_la_guarda`,
`test_la_accion_usa_la_variante_sin_calificacion_solo_si_no_se_califica` (4 casos) y
`test_los_demas_tipos_nombran_todas_sus_columnas` (unitarias). El conteo de consultas `_SQL_` pasa de 16 a 17.

Otros disparadores por columna en las 4 tablas (búsqueda `update of` en `supabase/0*..4*.sql`): solo los dos
citados (20:72 y 40:429). Los demás (`pm_hallazgos_rol_guard`, `pm_acciones_rol_guard`, `pm_acciones_guard`,
`pm_planes_rol_guard`) son `before update` de fila y comparan con `is distinct from` (40:132-169, 40:193-245,
13:126-136, 28:73-90): no cambian por la asignación a sí mismas. `updated_at` sí se actualiza en cada `PUT`,
igual que con PostgREST (`pm_touch`, 13:114-118).

## 3. Revisión punto por punto

### 3.1 Columnas, reglas de la base y pruebas que fallan sin la protección

- Columnas que decide la base: `extra="forbid"` en los 8 cuerpos (`api/esquemas_escritura.py:38`); ninguna de
  `formulacion_*`, `sia_cargado_at`, `created_*`, `updated_at`, `avance`, `fecha_corte`, `fecha_fin_original` está en
  las tuplas (`test_las_columnas_existen_y_ninguna_la_llena_la_base`). `causa_documento` tampoco (la 3.0 no la envía:
  `Formulacion.tsx:295`).
- Cada columna aceptada la envía alguna pantalla de la 3.0 (revisado contra las 10 llamadas `planes.guardar` de plan,
  hall, acc y tras: `Evaluacion.tsx:120` y `:126-134`, `Formulacion.tsx:241`, `Formularios.tsx:180`, `:420`, `:572`,
  `:979`, `:1049`, `:1104`, `Oficio.tsx:60` y `:136-140`, `SeguimientoDaci.tsx:127`, `Traslados.tsx:145`).
- Dependencia y hallazgo enviado o validado: 40:157-159 (hallazgo) y `pm_acc_upd` 28:250-256 (acción).
- Super administrador y causa: 40:149-154 (cualquier estado); acciones: 40:193-210.
- H1: insert en ejecución rechazado (40:397-401) y entrada a ejecución con todo validado (40:404-422).
- Otra dependencia: `pm_hall_upd` 28:230-234, `pm_acc_upd`/`pm_acc_del` 28:250-256 y 39:96-100, lectura 28:216-222.
- Sin sesión 401 e inactivo 403: `test_sin_sesion_401_e_inactivo_403`.

Mutaciones propias (con el candado; cada una se deshizo con `git checkout`):

| Mutación | Resultado |
|---|---|
| M1 (primer intento, mal escrita: `if false and A or B…` no anulaba la regla por la precedencia de `and`/`or`) | 1 passed: mutación inválida, se repitió como M1b |
| M1b: el Super administrador sale antes de la regla de causa (40:149-154) | DETECTADA: `1 failed` (`test_el_super_administrador_no_cambia_la_formulacion`: respondió 200) |
| M2: H1 sin exigir hallazgos validados (cambio dentro del 40) | la instalación del 00 da error (`1 error`): la propia autoprueba del 40 la detecta antes de las pruebas del backend (por verificar el texto exacto); se repitió como M2b |
| M2b: disparador `trg_pm_planes_suscribir_guard` apagado al final del 00 | DETECTADA: `2 failed` (`test_un_plan_nuevo_no_nace_en_ejecucion_h1`, `test_suscribir_solo_con_todo_validado_h1`) |
| M3: la dependencia modifica un hallazgo enviado (3 lugares del 00) | `2 errors` en la instalación (igual que M2); se repitió como M3b |
| M3b: disparador `trg_pm_hallazgos_rol_guard` apagado al final del 00 | DETECTADA: `3 failed, 1 passed` (enviado, validado y Super administrador) |
| M4 backend: 0 filas → siempre 403 (revelaría que el registro ajeno existe) | DETECTADA: `2 failed` (`test_actualizar_o_borrar_lo_que_no_existe_es_404`, `test_otra_dependencia_no_escribe_lo_ajeno_y_no_lo_ve`) |
| M5 backend: cuerpos sin `extra="forbid"` | DETECTADA: `8 failed, 6 passed` (`test_cuerpo_con_columnas_ajenas…`) |
| M6 backend: sin la variante sin calificación (la corrección de §2) | DETECTADA: `1 failed` (422 de la Res. 24.043) |

### 3.2 «0 filas → 403/404»: no filtra información ni lee con privilegios

`_sin_filas` (`escrituras_bd.py`) consulta `exists (select 1 from <tabla> where id = $1)` en la MISMA transacción y con
la MISMA identidad (`set local role authenticated` de `TransaccionesDeUsuario`): devuelve 403 solo si las políticas de
LECTURA ya le muestran la fila (lo mismo que obtendría con un `GET`), y 404 tanto si no existe como si no la ve (la
prueba compara un registro ajeno y uno inexistente: ambos 404 con «El registro no existe»; M4 lo confirma). No hay
segunda lectura con privilegios. `DELETE /{plan_id}` mira la visibilidad como el usuario antes de llamar a
`pm_eliminar_plan` (security definer, 19:151-166, que vuelve a exigir admin o control interno, 19:154-156).
El texto engañoso de `pm_acciones_guard` (§5, H-2) tampoco filtra: da el mismo texto exista o no el hallazgo.

### 3.3 Paridad: las 3 diferencias declaradas

1. Ruta por tipo y cuerpo cerrado: aceptable. Todas las columnas que manda la 3.0 están (§3.1). Al conectar (bloque E)
   el adaptador debe mapear `guardar(tipo, datos, id)` a `POST`/`PUT /{tipo}`. Ojo para entonces: la 3.0 manda los
   campos opcionales siempre al crear (`VentanaPlan` con `''` en textos y `null` en `fecha_informe`,
   `requerimiento_id` y `fecha_radicacion_informe`, `Formularios.tsx:154-158` y `dominio/planes.ts:759`), lo que
   coincide con los esquemas; si en la base faltara un script (19, 20 o 28), la 3.0 quita columnas
   (`columnasInstaladas`, `dominio/planes.ts:744-764`) y el backend respondería 422 por faltar campos obligatorios al
   crear: no aplica a la base actual (todos instalados), anotado para el bloque E.
2. 409 por hallazgo repetido con el mismo texto de `errorPlanes`: aceptable (la 3.0 muestra `error.message`).
3. 403/404 cuando no cambia nada: mejora (la 3.0 decía «Acción actualizada» sin cambiar nada). Al conectar, el
   adaptador debe mostrar el `detail` como hoy muestra el mensaje.
4. NUEVA (corregida en §2): la guarda de calificación.

## 4. Citas de `B36_PLANES.md` §3 (muestra de 40, todas correctas)

Revisadas contra los archivos de la rama: 28:205-212 (`pm_planes_ins/upd`), 39:105-109, 39:110-113, 28:230-234,
28:244-248, 28:250-256, 39:96-100, 18:35-37, 19:151, 19:154-156, 19:159, 20:46-56, 20:59-73, 13:58
(`pm_hallazgos_numero_unq`), 13:82 (`pm_acciones_fechas_ok`), 13:126-131 (`pm_acciones_guard`), 40:159, 40:399,
40:404, 40:429, 40:197-205; `index.ts:631` (`guardar`), `:649` (`eliminar`), `:653` (`eliminarPlan`), `:96-106`
(`errorRequerimiento`), `:117-123` (`errorPlanes`); `contratos/index.ts:311-319`; `Formularios.tsx:122-181`,
`:398-420`, `:401-410`, `:523-572`, `:979`, `:1043-1049`, `:1104`; `Evaluacion.tsx:120`, `:126-134`; `Oficio.tsx:60`,
`:136-140`; `SeguimientoDaci.tsx:127`; `dominio/seguimiento-daci.ts:47-60`; `Traslados.tsx:132-145`. Matiz menor:
`Formulacion.tsx:295` es la firma `alGuardar` de `VentanaAnalisis`, no su inicio (correcto en sustancia).

## 5. Hallazgos (de la base, iguales en la 3.0; NO se corrigen aquí: exigen script nuevo y decisión)

- H-1 CONFIRMADO. Hallazgo agregado a mano sin dependencia: `VentanaHallazgo` no envía `dependencia_id`
  (`Formularios.tsx:401-410`) y solo el cargue lo llena (29:74-78). Sin ella la dependencia no crea acciones
  (`pm_acc_ins` exige `h.dependencia_id = current_dep()`, 28:244-248), Control Interno y el Super administrador
  tampoco (40:193-210 y 40:217-220), y nadie puede ponerle la dependencia por la app (no hay pantalla ni columna en
  `HallazgoCambios`, igual que en la 3.0). Para decidir con Erika y Control Interno.
- H-2 CONFIRMADO. Texto engañoso: `pm_acciones_guard` (13:126-131) no es security definer; su consulta del hallazgo
  corre con el RLS del usuario; para un hallazgo que no ve, devuelve NULL y responde «La acción no corresponde al plan de
  su hallazgo» antes de la política (`test_otra_dependencia_no_escribe_lo_ajeno_y_no_lo_ve`). No escribe ni filtra.
- H-3 CONFIRMADO. `obs_ci_at` y `daci_por` los fija el navegador (`Formularios.tsx:1046`, `seguimiento-daci.ts:58`) y la
  base no los comprueba para Control Interno ni el Super administrador (40:198-203, 40:222-226): Control Interno puede
  poner cualquier fecha u otro correo. Para la dependencia sí están bloqueados (40:236-243).
- H-4 NUEVO (análisis de código, por verificar con prueba). La dependencia, en borrador o devuelto, puede cambiar
  `plan_id`, `numero`, `descripcion`, `causa` y `efecto` de su hallazgo (`pm_hall_upd` solo mira la dependencia,
  28:230-234; la guarda solo bloquea estado y evaluación, 40:156-164), y `hallazgo_id`/`plan_id` de su acción (`with
  check` de `pm_acc_upd` solo mira la dependencia, 28:255-256; `pm_acciones_guard` exige que el hallazgo visible sea del
  mismo plan, 13:128-130). El backend acepta esas columnas porque la 3.0 las manda (formularios de admin y Control
  Interno). La 3.0 por PostgREST permite lo mismo. Propuesta para decidir: limitar en la base qué columnas cambia la
  dependencia (script nuevo).

## 6. Batería completa y mutaciones repetidas

Batería completa del backend en la rama `validar/b36-p2` (`2c4cceb` + informe), con el candado, PostgreSQL portátil
54329 y `CE_EXIGIR_BD=1` (8-dic-2026):

```
2499 passed, 10 skipped, 9 xfailed in 1632.73s (0:27:12)
```

Omitidas: 4 de `tests/prueba_real/test_conexion_real.py` (falta `CE_PRUEBA_BD_URL`, solo en el flujo manual) y 4 de
`tests/unit/test_flujo_prueba_real.py` (se ejecutan con bash en GitHub Actions); las otras 2 no quedaron en la parte
visible de la salida (por verificar cuáles; en `d5d3d3e` la batería de GitHub está en verde). Los 9 xfailed son los
límites conocidos del candado de SQL (`test_candados_sql.py`).

Mutaciones: 8 válidas, 8 detectadas (M1b, M2b, M3b, M4, M5, M6 y, en la instalación, M2 y M3); M1 era inválida.

## 7. Por verificar

- El texto exacto con que falla la instalación en M2 y M3 (las autopruebas del 40 son la causa probable).
- H-4 con una prueba en base.
- En producción, si existen acciones con calificación 1 en planes que hoy resuelven a la 24.043 (afectaría a la 3.0 y al
  backend al recalificar; a la observación ya no, tras §2). Solo lectura, cuando se decida.
- La unión con `main` (B-37) y la batería de GitHub después de unir: la hace el coordinador.
