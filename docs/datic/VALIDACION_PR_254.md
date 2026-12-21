# Validación del PR #254 · fallas 1, 6, 8 y 10 de planes (revisión por roles del 20-dic-2026)

Rama `fix/fallas-planes-20dic`. Validador distinto del implementador. Fuente de las fallas:
`docs/datic/REVISION_POR_ROL_20DIC.md` (filas 1, 6, 8 y 10). Nada se ejecutó contra Supabase ni Render reales; la consulta
`supabase/consultas/numeros_planes_sospechosos.sql` solo se revisó (no se corrió en ninguna base).

## Veredicto

**Aprobado con dos correcciones** (commits propios en la misma rama). La rama se puso al día con `origin/main` (choque
solo en `tests/ejecutar-pruebas.cjs`: se conservaron las dos líneas, la consulta de números y el script 61).

## Errores encontrados y corregidos

| # | Falla | Qué pasaba | Corrección |
|---|---|---|---|
| V-1 | 6 | `numeroEscrito('0.250')` daba **250** (y «0.500» → 500): la regla de miles aceptaba un primer grupo «0», que en la escritura colombiana nunca existe; quien escribe «0.250» quiere 0,25 | El primer grupo de miles empieza en 1-9 (`frontend/src/dominio/planes.ts`, `MILES`); «0.250» → 0,25, «0.250,5» → no es número. 20 casos nuevos en `numero-escrito.test.ts` |
| V-2 | 1 | «Ver PDF» abría la pestaña DESPUÉS de esperar dos viajes a la red (`registrar_descarga` y la firma del enlace). Chrome y Edge solo permiten abrir una pestaña unos segundos después del clic y Safari de iPhone casi nada: con red lenta la pestaña se bloquea sin aviso (con `noopener` `window.open` devuelve `null` y no se puede detectar) | `VerPdf.tsx` abre la pestaña vacía en el mismo clic, le quita el acceso a la app (`opener = null`) y le pone el enlace al llegar; si el enlace falla, la cierra y avisa; si el navegador no dio la pestaña, se intenta como antes. 2 pruebas nuevas |

Además: prueba nueva de la falla 8 (tras un error al guardar la acción se puede reintentar). Paridad de planes del
backend regenerada (`backend/tests/unit/paridad_planes_avances.json`: solo cambia la huella de `planes.ts`, los casos
no cambian).

## Respuesta a cada punto

### Falla 6 · números escritos a mano
- Casos probados (`numero-escrito.test.ts`): «1.000» → 1000; «1.000,5» → 1000,5; «1,5» → 1,5; «1.5» → 1,5;
  «0,25» → 0,25; «300.000.000» → 300000000; «1.000.000,00» → 1000000; «12.5%» → 12,5; «12,5 %» → 12,5;
  «-1.000» → −1000; «- 2,5» → −2,5; «  1.000  » → 1000; «$1.000» y «$ 2.500.000» → sin el signo; «1 000 000» → 1000000;
  «1,500» → 1,5; «0.250» → 0,25 (corregido). No son número: «1.00.0», «1..000», «1,2,3», «0.250,5», «1.000.», «1,».
- **Cambio de comportamiento a propósito**: «1.500» antes (regla del Excel, `pmNum` de la 2.x, `src/js/19-planes-de-mejoramiento.js:236`,
  igual a `numero()` de la 3.0) era 1,5 y ahora es 1500. Es lo que pide la falla (punto = miles). Mitigación ya
  presente: bajo el campo se ve «Se guardará: 1.500» y en el avance el porcentaje de la meta y el aviso «supera la
  meta» (`Formularios.tsx`, `VentanaAvance`). Quien quiera 1,5 escribe «1,5» (o «1.5», un solo punto sin grupo de 3).
- Decimales: las columnas son `numeric(14,2)` (cantidad, avance) y `numeric(18,2)` (cuantía)
  (`supabase/13_planes_mejoramiento.sql:53`, `:72`, `:77`, `:91`); la base redondea a 2 decimales, igual que antes,
  y el texto «Se guardará» muestra 2 decimales como máximo.
- La 2.x tenía la misma falla (usaba `pmNum` en `:2010` y `:2382`): la 3.0 se aparta a propósito solo en lo escrito a mano.
- Importación de Excel **sin cambio**: `planes-importar.ts` sigue usando `numero()` (líneas 767, 841, 860, 867, 880),
  que no se tocó.
- Consulta `numeros_planes_sospechosos.sql`: revisada (solo `select`, no cambia nada); lista cuantías entre 0 y 1.000,
  cantidades/avances con decimales y metas con número en miles distinto. No se ejecutó. Que haya datos mal guardados en
  producción: **por verificar** con esa lectura.

### Falla 10 · dos personas editan
- `updated_at` cambia en TODA actualización por disparador `before update ... for each row`:
  `pm_touch` en `pm_planes` y `pm_hallazgos` (`supabase/13_planes_mejoramiento.sql:113-123`) y `pm_acciones_guard`
  en `pm_acciones` (`:125-145`, `new.updated_at := now()` en `:140`). Las columnas son `not null default now()`
  (`:41`, `:57`, `:81`): nunca es nulo en la base. Si el formulario no trae versión (dato viejo o demo), se guarda como
  antes, sin comparar.
- Disparador del propio guardado: el `update` con el filtro de versión no toca la fila si no coincide, así que el
  disparador no corre; si coincide, corre una sola vez y la ventana se cierra. Si el guardado falla por otro motivo
  (número repetido, fechas), la transacción se deshace, la versión sigue válida y se puede reintentar sin falso aviso.
  En «Editar hallazgo» con cambio de dependencia, primero se escriben las acciones (otra tabla, sin disparador sobre el
  hallazgo: ninguna función de `supabase/` actualiza `pm_hallazgos` desde un disparador de acciones) y después el hallazgo.
- Aviso sin pérdida pero quizá sin necesidad (aceptado, conservador): si Control Interno valida un avance mientras el
  Super administrador tiene abierta la acción, el avance cambia la fila (`updated_at`) y al guardar sale el aviso de
  conflicto aunque el formulario no toque el avance. No se pierde nada; hay que reabrir y repetir.
- Backend y demo: el adaptador del backend (`frontend/src/datos/api/index.ts:323-329`) y la demo **no** comparan
  versión (lo dice el PR). Con el grupo «planes» encendido en el servidor propio, la protección no existe hasta que el
  PUT del backend la reciba: **pendiente antes de encender ese grupo**. El formato de `updated_at` del backend
  (`modules/planes/dominio/modelos.py`, `marca_como_postgresql`) es el mismo que el de PostgREST (paridad B-51), así que
  leer del backend y escribir en Supabase (modo «solo_lectura») no da falsos avisos.
- Sin versión siguen: análisis de causa de la dependencia (`Formulacion.tsx:241`), calificación, observación, Norma,
  Oficio y Evaluación (escriben campos sueltos).

### Falla 1 · «Ver PDF»
- Quién lo ve: el botón sale donde se ve el avance (tabla de avances y «Revisar avance»), salvo en la demo. La política
  `soportes_read` (`supabase/49_politicas_rls_rapidas.sql:381-387`) deja leer el PDF de un avance a quien ve la fila de
  `pm_avances` (con su RLS): quien ve el botón puede ver el PDF.
- La descarga se registra: `urlSoporte` llama primero a `registrar_descarga` (`frontend/src/datos/supabase/index.ts`,
  `urlSoporte`; `supabase/53_registro_descargas.sql:136-155`); por el backend, `POST /requerimientos/soportes/enlace`
  registra antes de firmar (`backend/.../requerimientos/aplicacion/casos.py:111-116`).
- Ventana emergente: corregida (V-2). **Por verificar** en un navegador real con sesión: no se probó en Edge sin ventana
  porque la demo no tiene PDF (el botón no aparece) y no se usó Supabase real.
- Recomendación (no tocada, fuera de este PR): «Ver soporte» de Requerimientos (`PantallaRequerimientos.tsx:113-119`)
  tiene el mismo patrón de abrir después de esperar.

### Falla 8 · doble clic
- `useUnaVez` pone la marca antes de cualquier espera (`useRef`), así que dos clics o Enter repetido sobre el botón (que
  el navegador convierte en clics) guardan una sola vez; los botones no están dentro de un `<form>`, así que Enter en
  un campo no envía. Tras un error, `finally` suelta la marca y se puede reintentar (prueba nueva).
- «Nuevo plan» y «Editar hallazgo» siguen con su propio `ocupado` (estado de React, que se aplica antes del siguiente
  clic en React 18); no se reprodujo doble creación ahí.

## Mutaciones (propias, 7/7 detectadas)

| Mutación | Resultado |
|---|---|
| M1 miles con primer grupo «0» (regla vieja) | detectada |
| M2 abrir la pestaña después de esperar el enlace | detectada |
| M3 no cerrar la pestaña si el enlace falla | detectada |
| M4 no quitar `opener` | detectada |
| M5 el candado de `useUnaVez` no se suelta | detectada |
| M6 la acción no envía la versión | detectada |
| M7 el avance se lee sin `numeroEscrito` | detectada |

## Pruebas ejecutadas en el equipo (salida real)
- `npx vitest run src/dominio/numero-escrito.test.ts`: 47 passed.
- `npx vitest run src/features/planes/Formularios.test.tsx`: 9 passed.
- `uv run pytest tests/contrato/test_contratos_planes.py tests/unit/test_planes.py`: 75 passed.
- `tsc --noEmit`: sin errores; Prettier (3.3.3 local) sin cambios. Batería completa: en GitHub (ver el PR).
