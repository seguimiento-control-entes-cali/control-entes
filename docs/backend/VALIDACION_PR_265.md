# Validación del PR #265 · estados a hoy, registrados en el histórico y «Corregir» con motivo (script 62)

Validador independiente (no implementó el PR), 27-dic-2026. Rama `feat/estados-hoy-y-correccion`, revisada desde
bd5b1d4 (base main 25cb9dd). Nada se ejecutó en Supabase ni en Render; no se publicó ni se unió.

## Veredicto

**VALIDADO CON CORRECCIONES.** Cumple las tres decisiones de Erika del 27-dic-2026. Dos correcciones en el backend
(una de paridad, una prueba que faltaba), en el commit del validador 8497337, con GitHub en verde (§8).

## 1. Script 62 (`supabase/62_corregir_requerimiento.sql`)

| Comprobación | Resultado | Evidencia |
|---|---|---|
| Una transacción, protección previa que se detiene sin cambiar nada | Sí | 62:42-85 (tablas, funciones, `trg_audit_req`, `trg_req_cierre_guard`, restricción del 61, índice del 12, tipos de columnas, disparador ajeno) |
| Idempotente | Sí | `add column if not exists` 62:88-91; disparador solo si no existe 62:122-127; prueba «repetir el 62 da lo mismo» (tests/corregir-requerimiento-62.test.mjs:142-143) |
| Verificación final | 6 columnas en true | 62:233-253 |
| Lectura previa y reversa | Existen | `supabase/consultas/lectura_previa_62.sql`, `supabase/consultas/deshacer_62.sql` (desactiva el disparador y quita el permiso; conserva columnas) |
| `security definer` + `search_path` fijo | Sí (vacío) | 62:134; comprobado antes de confirmar 62:218-221 |
| `grant execute ... to authenticated` (regla del 55) | Sí | 62:212-213; anon sin permiso (62:222, prueba :166) |
| Solo admin con código (aal2) | Sí, por `current_rol()` = 'admin' | 62:145-147; prueba: CI, alcalde, secretario, enlace, admin sin código e inactivo rechazados (test :153-166) |
| Motivo 10-1000 | Sí | 62:148-153; prueba :187-189 |
| Auditoría con antes, después y motivo | Sí, en el mismo registro (`audit_trigger` del 41 guarda `cambios` {de, a}) | prueba :206-231 lee `cambios -> 'radicado' ->> 'de'/'a'` y el motivo |
| Campos corregibles = los de Erika | radicado, ente, dependencia, asunto, fecha de recibo y vencimiento | 62:192-198 |
| No toca cierre, quién cerró, ORFEO ni PDF | Sí | el update solo pone las columnas de arriba; `req_cierre_guard` (39:503-517) sigue; prueba :223-237 (cerrado corregido sigue cerrado con su PDF) |
| Update directo rechazado | Sí, datos corregibles, vigencia, `hist_key` y columnas de la corrección | 62:110-116; prueba :239-257 |
| «drop» / «truncate» | No contiene (ni lectura previa ni reversa) | `grep -i "drop\b\|truncate"` sin resultados; la prueba lo exige (test :33) |
| «tipo» no existe en `requerimientos` | Correcto | 01_schema.sql:88-117 no tiene `tipo`; el que existe es `entes.tipo` (01_schema.sql:27): al corregir el ente cambia su tipo |
| «Reabrir» no existe | Correcto | solo la nota de 39:502 («se hace por el SQL Editor»); `reabr` en frontend es de planes (demo/index.ts:317) |

**Flujos existentes que no se rompen** (leído en los scripts; la guarda solo actúa con usuario y en UPDATE de esas
columnas):

- `cerrar_requerimiento` cambia estado, ORFEO, fecha de cierre y PDF, no las columnas que guarda el 62. La prueba del 47
  (`instaladorSin(['47'])`, con el 62 dentro del 00) cierra con PDF y pasó en GitHub: «OK script 47 … 231 verificaciones».
- Escalar solo cambia `escalado_at` (44:149); prueba del 62 :259-262.
- `sembrar_desde_historico` solo INSERTA (12:51-71); en INSERT la guarda solo vacía las columnas de la corrección
  (62:103-108). `cargar_historico` borra (58:97-104), y el disparador no es de DELETE. La prueba del 58 (con el 62 en el
  00) pasó: «candado-historico-58.test.mjs: 39 verificaciones OK».
- Traslado de cuentas: `scripts/trasladar-cuentas/verificar.sql:45-46` suma `corregido_por`; desde ahora ese archivo
  **requiere el 62** (como ya requería el 60). La prueba «trasladar-cuentas: 94 verificaciones» pasó en GitHub.
- Cadena de auditoría: prueba :232 (0 eslabones rotos).

Pruebas de PGlite: **omitidas en el equipo** (no hay `@electric-sql/pglite` instalado y no se instaló nada). Se leyó la
salida de GitHub (job `pruebas` 161451392249 de bd5b1d4): «OK script 62: 111 verificaciones» en UTC y en
America/Bogota; «permisos-planes-39-40.test.mjs: 716», «rol-nulo-niega.test.mjs: 130», «formatos-radicado-61.test.mjs:
133», «OK script 55 … 1068», «OK: 71 verificaciones del instalador completo».

## 2. Estados a hoy

- 3.0: `alDiaDeHoy` (frontend/src/dominio/historico.ts) y backend `al_dia_de_hoy` (modelos.py): vencida si
  `fmax < hoy`; el día del vencimiento sigue en término; cerrados, respondidos y cerrados en la app no cambian.
- Hoy en Colombia: la 3.0 directa usa `hoy_colombia()` de la base y, si falla, `fechaColombia` (UTC−5 fijo,
  fechas.ts:44-46), no la zona del navegador; el backend usa `public.hoy_colombia()`.
- Bordes calculados en esta validación con el código del PR, mismo resultado en TypeScript (Node 24) y Python:

| (desde, hasta] | Días hábiles | Por qué |
|---|---|---|
| 2026-12-28 → 2026-12-28 (vence hoy) | 0 | en término |
| 2026-12-27 → 2026-12-28 (venció ayer, domingo) | 1 | |
| 2026-12-24 → 2026-12-28 | 1 | 25-dic festivo, fin de semana |
| 2026-12-31 → 2027-01-01 | 0 | 1-ene festivo |
| 2026-12-31 → 2027-01-04 | 1 | |
| 2026-12-31 → 2027-01-11 | 5 | Reyes 2027 (miércoles 6) pasa al lunes 11 |
| 2027-01-08 → 2027-01-12 | 1 | |

  Los festivos de 2027 se calculan con la regla (no son una lista fija): `festivosColombia(anio)` / `festivos_colombia`.
- Fecha inválida (2026-02-29): la 3.0 devuelve null y cuenta día por día; el backend lanza `ValueError` en
  `habiles_dia_por_dia` — igual que `habiles_entre` de main (día por día con `sumar_dias`). No viene de la base (columnas
  `date`). Previo al PR; no se cambió.

## 3. Unión por radicado

- Sin doble conteo y manda el Excel: `completarHistorico` / `completar_historico`; pruebas
  `historico-al-dia.test.ts` («sin doble conteo…», «manda el Excel…») y paridad en `paridad_historico.json`.
- **Corrección 1 (paridad).** `radicado_comparable` del backend usaba `\s` de Python, que no es el `\s` de JavaScript:
  comprobado con Node 24 y Python 3.12 en esta validación: `"\ufeff2026EE1"` → JS `"2026EE1"`, Python `"\ufeff2026EE1"`;
  `"\x1c2026EE1"` → JS lo deja (largo 8), Python lo quitaba; `\x85` igual. Ahora usa la misma lista de espacios de
  JavaScript (`_ESPACIOS_JS` en modelos.py) y hay prueba
  `test_radicado_comparable_quita_los_mismos_espacios_que_javascript` (falla con el `\s` anterior: 3 casos).
  Queda **por verificar**: el filtro previo en SQL (`_SQL_EN_EXCEL`, `[[:space:]]` de PostgreSQL) podría no quitar
  `\ufeff`; en ese caso extremo un radicado con esa marca en el Excel no se uniría en el camino armado en la base.
- **`sembrar_desde_historico` (pregunta del implementador).** Sí puede dejar DOS filas en `requerimientos` con el mismo
  radicado: la unicidad del radicado solo vale entre los registrados en la app (`requerimientos_radicado_app_unq … where
  hist_key is null`, 12:26-28; el 12 quitó la única global, 12:26), y la siembra solo evita repetir `hist_key`
  (12:70-71). Si alguien registró a mano 2026EE004812 y luego el Excel trae ese radicado abierto, la siembra crea otra
  fila con `hist_key`. **En el histórico y los informes no hay doble conteo** (la fila de la app se une a la del Excel).
  En la pantalla de Requerimientos (lista operativa) aparecerían las dos. Es anterior a este PR; no se corrigió aquí.
  Propuesta para el coordinador: un script que haga que la siembra salte radicados ya registrados en la app.

## 4. «Corregir» en la 3.0

- Botón solo si `perfil.rol === 'admin'` (PantallaRequerimientos.tsx, prop `corregir`); prueba de que otro rol no lo
  ve (`Requerimientos.test.tsx`) y mutación M7 detectada.
- Motivo obligatorio, campos = los de la decisión, texto «El estado, la respuesta ORFEO y el PDF de soporte no se
  corrigen aquí» (Corregir.tsx). Mensajes iguales a los de la base y el backend (`validarCorreccion` /
  `validar_correccion`). Sin el 62, la 3.0 avisa qué script falta (prueba `corregir-requerimiento.test.ts`).
- El botón se ve también en requerimientos que vienen del Excel con radicado de formato válido; al guardar, la base
  responde «viene del Excel de control» (62:158-160). Aceptable.

## 5. Compatibilidad del contrato `/historico/radicados`

- **3.0 publicada (25cb9dd) + backend nuevo:** sus tipos ya aceptan `rad`, `term`, `tiem` nulos (main
  frontend/src/dominio/historico.ts:35-55); los campos `hoy` y `regApp` sobran y se ignoran. Las pantallas que usan el
  histórico (Mando, Informe, Cumplimiento, Expediente en main) leen SOLO `historico.radicados()`, no suman la lista de
  requerimientos aparte: las filas `regApp` no se cuentan dos veces. Funciona (y ya mostraría estados a hoy).
- **3.0 nueva + backend viejo (25cb9dd, el real hasta un Manual Deploy):** la respuesta llega sin `hoy` ni filas de la
  app; `textoFechasHistorico` y `fechaDeEstados` caen al corte. No se rompe, pero **las decisiones 1 y 2 no se verían**
  para el grupo «lectura» (histórico va por el servidor: interruptor.ts:30). Orden recomendado: desplegar el backend
  primero (es compatible con la 3.0 publicada) y publicar la 3.0 después.
- `corregir` está en `ESCRITURAS` (datos/api/index.ts): con «solo_lectura» va directo a Supabase y necesita el 62.
- ETag/304 (#242): `VERSION_DE_LOS_CIERRES = 2` e incluye la fecha de hoy y lo de la app; mutación M5 (quitar `hoy` de
  la huella) detectada por `test_historico_condicional.py`/`test_historico.py`. Una etiqueta vieja no coincide: el
  primer pedido tras desplegar trae 200 con el cuerpo nuevo.
- Rendimiento con todas las filas abiertas marcadas a ×100: **por verificar** (sin cargas contra Supabase por la cuota).

## 6. Mutaciones propias (distintas de las del implementador)

Corridas de una en una, restaurando con `git checkout` después de cada una.

| # | Mutación | Prueba | Resultado |
|---|---|---|---|
| M1 | 3.0 `alDiaDeHoy`: `fmax < hoy` → `<=` | historico-al-dia.test.ts | detectada (1 falla) |
| M2 | 3.0 `completarHistorico`: no anotar radicados del Excel (doble conteo) | historico-al-dia.test.ts | detectada (2) |
| M3 | 3.0 `contarHabiles`: festivo `f > a` → `f >= a` | dias-habiles-rapido.test.ts | detectada (1) |
| M4 | backend `al_dia_de_hoy`: `<` → `<=` | test_historico.py | detectada (1) |
| M5 | backend huella ETag sin `app.hoy` | test_historico_condicional.py + test_historico.py | detectada (1) |
| M6 | backend `validar_correccion` sin comparar el asunto | test_requerimientos.py | detectada (1) |
| M7 | 3.0 «Corregir» para cualquier rol | Requerimientos.test.tsx | detectada (1) |
| M8 | backend `recortar` con filas `regApp` | test_historico_partes.py | **sobrevivía** (66 passed) → prueba nueva `test_con_registrados_en_la_app_los_dos_caminos_dan_la_misma_parte`: 2 fallas |
| M10 | 3.0 `validarCorreccion`: motivo mínimo 1 | corregir-requerimiento.test.ts | detectada (2) |
| M11 | backend `_datos_app` sin `if k in buscados` | — | equivalente: el filtro SQL ya limita las filas; solo cambia la etiqueta |

M8 importa: sin la prueba, un secretario (camino fila por fila, asunto oculto) y un administrador (camino armado en la
base) podrían recibir partes distintas. Mutaciones del SQL del 62: **no corridas** (sin PGlite en el equipo); la prueba
del 62 trae su modo `CE_PROBAR_COMO=antes` (debe fallar sin el 62), pero GitHub NO lo ejecuta (`CE_PROBAR_COMO` no
aparece en `.github/workflows/`): que falle sin el 62 queda **por verificar**.

## 7. Pruebas corridas en esta validación (equipo, de una en una)

- Frontend: `vitest run` de corregir-requerimiento, historico-al-dia, dias-habiles-rapido, datos-supabase-historico,
  historico-condicional → «Test Files 5 passed, Tests 36 passed».
- Backend: `pytest tests/unit/test_historico.py test_historico_partes.py test_historico_condicional.py
  test_requerimientos.py` → «270 passed» (antes de las correcciones); tras las correcciones `test_historico.py` +
  `test_historico_partes.py` → «145 passed»; `ruff check` «All checks passed!», `ruff format --check` «298 files
  already formatted», `mypy src` «Success: no issues found in 161 source files».
- No se corrió `npm test` completo ni la batería completa del backend en el equipo (memoria); se apoya en GitHub.

## 8. GitHub

- bd5b1d4 (último del implementador): 18 comprobaciones, todas `success` salvo `publicar` `skipped` (leído con la API).
- 8497337 (commit del validador, con las dos correcciones): 18 comprobaciones, 17 `success` y `publicar` `skipped`
  (leído con la API al terminar `pruebas`).

## 9. Por verificar

1. Filtro `[[:space:]]` de `_SQL_EN_EXCEL` frente a `\ufeff` (§3).
2. Rendimiento ×100 con todos los abiertos marcados (§5).
3. Duplicado operativo por `sembrar_desde_historico` (§3): decidir si se corrige con un script.
4. El 62 en `control-entes-prueba` y producción (lectura previa, 6/6 true, ensayo deshecho) — no ejecutado.
5. Vista previa del Excel («cambian») frente al cálculo a hoy, con un Excel real (nota del implementador).
