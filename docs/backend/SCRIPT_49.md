# Script 49 · Políticas RLS rápidas (hallazgo de la prueba de carga B-44)

Fecha: 8-dic-2026. PR #149, rama `fix/script-49-politicas-rls-rapidas`. Estado: implementado y probado en PGlite;
validado por otro agente con correcciones (`docs/backend/VALIDACION_SCRIPT_49.md`); **sin ejecutar** en Supabase (ni
`control-entes-prueba` ni producción).

Archivos:

- `supabase/49_politicas_rls_rapidas.sql` (el script).
- `supabase/consultas/lectura_previa_49.sql` (solo lectura, antes de ejecutar; ver §4).
- `supabase/consultas/deshacer_49.sql` (reversa; ver §6).
- `tests/politicas-rls-rapidas-49.test.mjs` (registrada en `tests/ejecutar-pruebas.cjs:19`).
- `supabase/00_instalar_todo.sql` y `supabase/huella_esquema.json` regenerados; `supabase/README.md`.

Todo lo que sigue sale de esos archivos y de la validación; lo que dependa del estado real de Supabase está marcado
**«por verificar al ejecutar»**.

## 1. Qué hace y por qué

**Problema.** La prueba de carga B-44 (`docs/backend/PRUEBA_CARGA_B44.md` §8.3, `docs/backend/VALIDACION_B44.md` §4)
comprobó con `explain analyze`, sobre 36 510 filas de histórico (volumen ×10), que la política `hist_read`
llama a `current_rol()` y `current_dep_name()` **una vez por cada fila**: 73 022 llamadas a `current_rol()` y 36 511 a
`current_dep_name()` para un secretario. Leer el histórico tardó 2169 ms y la consulta de organismos 3565 ms; con la
política escrita con `(select …)` las funciones se llaman de 1 a 4 veces y bajan a 18 y 19 ms
(`VALIDACION_B44.md:100-109`). Con carga, las consultas pasaban del límite de 8 s por sentencia y el backend respondía
5xx (`PRUEBA_CARGA_B44.md` §8.3, punto 3). La 3.0 lee las mismas tablas directo de Supabase con las mismas políticas
(`49_politicas_rls_rapidas.sql:9-11`), así que también se beneficia (**por verificar** con una medición real).

**Qué cambia.** En las políticas de los esquemas `public` y `storage`, cada llamada a `current_rol()`,
`current_dep()`, `current_dep_name()` y `auth.uid()` se envuelve en una subconsulta: `(select public.current_rol())`,
etc. PostgreSQL la calcula una sola vez por consulta (InitPlan) y reutiliza el valor (`49:15-17`). Se usa
`alter policy … using (…) with check (…)`: la política no se borra ni se crea, y conserva nombre, orden
(SELECT/INSERT/UPDATE/DELETE/ALL), roles (`authenticated`) y tipo (permisiva) (`49:17-19`).

**Cuántas.** Hay 73 políticas en `public` y `storage`: **71 cambian**; no cambian `pm_acc_read` (a propósito, ver §2.1)
y `soportes_ins_pm` (`with check (false)`, no llama ninguna función) (`49:34-36`; `VALIDACION_SCRIPT_49.md` punto 1).

**Por qué no cambia quién ve qué.** Las cuatro funciones no reciben argumentos y son STABLE
(`01_schema.sql:76-84`, `03_historico.sql:35-39`, `27_admin_exige_codigo.sql:28-42`; `auth.uid()` es de Supabase): dentro
de una consulta devuelven siempre lo mismo, así que calcularlas una vez o por fila da el mismo valor (`49:20-24`). El
resto de cada expresión queda letra por letra igual (`49:24-27`). No cambian tablas, columnas, funciones, disparadores,
permisos ni datos.

## 2. Mediciones y la excepción `pm_acc_read`

### 2.1 Por qué `pm_acc_read` se deja igual

PostgreSQL solo revisa la recursión de políticas cuando la política tiene subconsultas. Escribir en `pm_acciones`
recorre `pm_acc_ins/upd/del` → `EXISTS pm_hallazgos` → `pm_hall_read` → `EXISTS pm_acciones` → `pm_acc_read`
(`49:36-41`). Con `(select …)` en `pm_acc_read`, todo UPDATE, DELETE o INSERT en `pm_acciones` fallaría con «infinite
recursion detected in policy for relation "pm_acciones"»; lo detectó la prueba del implementador (commit 849d25c) y el
validador lo comprobó con una mutación (`VALIDACION_SCRIPT_49.md` §Mutaciones, punto 3). `pm_acciones` tiene pocas
filas (una por acción de un plan), así que su lectura fila por fila no pesa (`49:41-42`). El validador revisó el grafo
de todas las políticas con `EXISTS`: ese es el único ciclo (`VALIDACION_SCRIPT_49.md` §Recursión). La verificación del
49 comprueba que `pm_acc_read` siga sin subconsultas.

### 2.2 Mediciones de la validación

Medición propia del validador en PGlite 0.5.15 (no es Supabase; lo que se compara es la forma del plan y la
proporción), con 36 000 filas de histórico, 5000 requerimientos y 5000 objetos de `soportes`
(`VALIDACION_SCRIPT_49.md` §Rendimiento):

| Sesión · consulta | Antes del 49 | Con el 49 | InitPlan con el 49 | Filas iguales |
|---|---|---|---|---|
| secretario · `count(*)` histórico | 10 603 ms | 58 ms | 4 | sí (1800) |
| secretario · histórico agrupado por organismo | 10 979 ms | 44 ms | 4 | sí |
| admin sin código (aal1) · `count(*)` histórico | 13 737 ms | 23 ms | 4 | sí (0) |
| enlace · `count(*)` requerimientos | 1 046 ms | 7 ms | 4 | sí (250) |
| secretario · `count(*)` storage.objects | 2 314 ms | 20 ms | 21 | sí (250) |

Medición de B-44 que originó el hallazgo (base local con 36 510 filas, `VALIDACION_B44.md:100-103`):

| Consulta | Cuenta | Política actual | Con `(select …)` |
|---|---|---|---|
| histórico | admin | 960 ms | 89 ms |
| histórico | secretario | 2169 ms | 18 ms |
| organismos | admin | 921 ms | 33 ms |
| organismos | secretario | 3565 ms | 19 ms |

**Por verificar:** que con el 49 desaparezcan los 5xx con carga (hay que repetir la parte 2 de B-44;
`PRUEBA_CARGA_B44.md` §11) y los tiempos reales en Supabase. A ×100 la lectura completa del histórico sin páginas
seguirá pesando (`VALIDACION_B44.md:109-110`).

Pruebas del 49: `tests/politicas-rls-rapidas-49.test.mjs`, 1476 verificaciones (1469 del implementador + 7 del refuerzo
del validador), `npm test` en verde en UTC y America/Bogota (`VALIDACION_SCRIPT_49.md` §npm test). Equivalencia: 12
sesiones (roles con y sin código, dos dependencias, inactivo, sin perfil, anon) × las tablas con políticas, filas
visibles y UPDATE/DELETE/INSERT, antes, después, tras la reversa y tras reaplicar: idénticos; 5852 evaluaciones fila ×
sesión sin diferencias (`VALIDACION_SCRIPT_49.md` punto 2).

## 3. Qué protege la guardia

Antes de cambiar nada, el script (una sola transacción: `begin` en `49:50`, `commit` en `49:428`) revisa dentro del bloque `do`:

1. **Funciones** (`49:69-77`): `public.current_rol()`, `public.current_dep()`, `public.current_dep_name()` y
   `auth.uid()` existen y son STABLE (o IMMUTABLE). Si una es VOLATILE, aborta: calcularla una vez podría cambiar el
   resultado.
2. **Cada una de las 71 políticas** (`49:81-` y la lógica hasta `49:424`): debe existir con el mismo orden, roles
   (`authenticated`) y tipo (permisiva), y con el texto de «antes del 49» o el «del 49», comparando la huella md5 del
   texto de `pg_policies` (`qual` y `with_check`) sin espacios ni saltos de línea y sin el prefijo `public.`.
   Si una tiene otro texto, aborta con «no tiene el texto esperado» y las huellas halladas, **sin cambiar nada**.
3. **Solo cambia las que están «antes del 49»**; las que ya tienen el patrón las deja (se puede ejecutar más de una
   vez). Las órdenes se acumulan y se ejecutan recién después de revisar las 71 (todo o nada).
4. `pm_avisos_leer` se omite si no existe la tabla `pm_avisos` (script 24, que producción no tiene a propósito,
   `CLAUDE.md`), y el aviso final lo dice.
5. **No contiene la palabra «drop»** (el conector de Supabase rechaza toda orden que la tenga): comprobado con
   `grep -ci drop` sobre el 49, la lectura previa y la reversa (0 en cada uno) y exigido por la prueba
   (`tests/politicas-rls-rapidas-49.test.mjs:45-46`).

Bloqueo: `alter policy` toma un bloqueo exclusivo breve de cada tabla hasta el final de la transacción (milisegundos);
conviene ejecutarlo en un momento de poco uso (`49:42-43`).

Requiere los scripts 01 a 48 (`49:44-46`). Verificado por otro agente: aborta sin cambiar nada si el texto, los roles
o la volatilidad difieren; repetirlo no cambia nada; sin `pm_avisos` omite esa política y lo dice
(`VALIDACION_SCRIPT_49.md` punto 3).

## 4. Lectura previa (`supabase/consultas/lectura_previa_49.sql`, solo lectura)

Se ejecuta ANTES del 49, primero en `control-entes-prueba` y luego en producción, y se compara con esta tabla
(`lectura_previa_49.sql:2-3`). Tiene siete consultas:

| # | Consulta | Qué muestra | Esperado antes del 49 |
|---|---|---|---|
| 1 | `select version()` | Versión de PostgreSQL (el 49 usa `regexp_count`, PostgreSQL 15 o superior) | `PostgreSQL 17.x` en ambos proyectos (según `CLAUDE.md`: producción 17.11, prueba 17.11); **por verificar al ejecutar** |
| 2 | funciones | `auth.uid`, `public.current_dep`, `public.current_dep_name`, `public.current_rol`: argumentos, volatilidad, `security definer` | 4 filas, sin argumentos, volatilidad `s` en todas. Si alguna sale `v`, NO ejecutar. `security_definer`: por verificar (las `current_*` se definen `security definer`, `01_schema.sql:77`, `03_historico.sql:37`; `auth.uid()` es de Supabase) |
| 3 | estado de las 71 políticas, agrupado | `estado`, cuántas y cuáles | **Prueba:** una sola fila, `antes del 49` = 71 (si tiene `pm_avisos`, como indica `CLAUDE.md` por el script 24; **por verificar**). **Producción:** `antes del 49` = 70 y `tabla ausente` = 1 (`pm_avisos_leer`, porque producción no tiene `pm_avisos`) |
| 4 | detalle de las que NO están ni «antes» ni «con el 49» | Texto actual de `qual` y `with_check` | **0 filas**. Si aparece alguna (`FALTA`, `DISTINTA`), NO ejecutar: el 49 se detendría |
| 5 | otras políticas de `public` y `storage` que el 49 no conoce | Informativo (p. ej. creadas desde el panel) | **0 filas** si no hay políticas propias; la lista de «conocidas» incluye `pm_acc_read` y `soportes_ins_pm`. Si hay alguna que llame las funciones sin `(select …)`, la última fila de la verificación del 49 saldría false. **Por verificar al ejecutar** |
| 6 | quién ejecuta y si puede cambiar las políticas | `current_user`, tabla, dueño, `puede_cambiar` | `puede_cambiar = true` en todas las tablas. En Supabase `storage.objects` es de `supabase_storage_admin`; el 46 ya hizo `alter policy` sobre `storage.objects` en producción y en prueba (`46_soportes_por_dependencia.sql:81`; `CLAUDE.md`), por eso se espera true. **Por verificar al ejecutar** |
| 7 | conteos | histórico, directorio, requerimientos (informativo; el 49 no cambia datos) | **Por verificar al ejecutar.** Referencia de `CLAUDE.md`: producción con 204 requerimientos y 3651 filas de histórico en la copia del 5-dic; prueba con 0 filas de histórico y de directorio (estado del 4-dic, puede haber cambiado por la carga B-44). Deben salir iguales antes y después del 49 |

Después del 49 la consulta 3 debe dar una sola fila `con el 49` = 71 (prueba) o `con el 49` = 70 y `tabla ausente` = 1
(producción) (`lectura_previa_49.sql:8-10`).

## 5. Cómo ejecutarlo

Regla de `CLAUDE.md` (Supabase): primero `control-entes-prueba`, y solo si no hay errores y todas las verificaciones
salen bien, producción con su lectura previa. El script no contiene «drop», así que el conector no necesita ajuste.
Antes de cada ejecución se muestra qué script, en qué proyecto, riesgos y pruebas; después se anota el resultado real en
`CLAUDE.md` y en este documento.

**A. En `control-entes-prueba`**

1. Lectura previa (`lectura_previa_49.sql`): comparar con §4. Si algo no coincide, no ejecutar.
2. Ejecutar `supabase/49_politicas_rls_rapidas.sql`. Esperado (aviso del propio script, `49:424`):
   «Script 49: 71 políticas cambiadas, 0 ya tenían el patrón, 0 omitidas ().» (si la prueba tiene `pm_avisos`).
3. Verificación (la consulta del final del 49, solo lectura): **74 filas** (3 de resumen + 71 por política), todas con
   `ok = true`.
4. Lectura previa otra vez: `con el 49` = 71.
5. Repetir el 49: esperado «0 políticas cambiadas, 71 ya tenían el patrón» (idempotencia, `VALIDACION_SCRIPT_49.md`
   punto 3).
6. Ensayo de la reversa: `deshacer_49.sql` (su cabecera pide la aprobación expresa de Erika, `deshacer_49.sql:6`;
   **por verificar** si la autorización permanente de `CLAUDE.md` la cubre para un ensayo en prueba, y si no, pedirla).
   Verificación de la reversa: **72 filas** (1 de resumen + 71), todas `ok = true`; lectura previa: `antes del 49` = 71.
7. Volver a ejecutar el 49 y su verificación (74 filas `true`); dejar la prueba con el 49 puesto.
8. Comprobar con la app (3.0 o la 2.x retirada no): que cada rol sigue viendo lo mismo, y una escritura real de la
   dependencia (reportar un avance, formular) y de Control Interno: ver §7.

**B. En producción** (solo tras A completo y sin diferencias)

1. Lectura previa con lo de §4 para producción: `antes del 49` = 70, `tabla ausente` = 1, 0 filas en (4), PostgreSQL 17.x.
2. Ejecutar el 49. Esperado: «Script 49: 70 políticas cambiadas, 0 ya tenían el patrón, 1 omitidas (pm_avisos_leer).»
3. Verificación: 74 filas, todas `true`; la de `pm_avisos_leer` aparece como «(tabla ausente: omitida)» y cuenta como true.
   La fila «ninguna política de public ni storage llama las funciones fila por fila» sale true solo si no hay políticas
   propias en el panel (consulta 5 de la lectura previa).
4. Lectura previa de nuevo: `con el 49` = 70, `tabla ausente` = 1; conteos (7) iguales a los de antes.
5. Hacerlo en un momento de poco uso (bloqueo breve, §3). Anotar el resultado real en `CLAUDE.md`.

## 6. Cómo volver atrás

`supabase/consultas/deshacer_49.sql` devuelve las 71 políticas a su expresión de antes del 49 con `alter policy`
(sin borrar ni crear políticas; no cambia roles ni orden ni quién ve qué ni datos). Guardia: cada política debe estar con
el texto del 49 o ya con el de antes; si alguna tiene otro texto, se detiene sin cambiar nada; se puede ejecutar más de
una vez; volver a aplicar el 49 deja otra vez el patrón (`deshacer_49.sql:1-12`). Solo con la aprobación expresa de
Erika. Verificación al final: 72 filas, todas `ok = true`.

**Orden de las reversas (hallazgo V-0b de `VALIDACION_SCRIPT_49.md`): si se va a deshacer el 39 o el 46, se deshace
ANTES el 49.**

- `deshacer_46.sql` (`:16-23`) solo reconoce el texto de `soportes_read` sin envolver: tras el 49 se detiene sin cambiar
  nada (comprobado en la prueba).
- `deshacer_39.sql` (`:42-61`) no tiene protección de políticas: reescribiría `pm_acc_del`, `pm_planes_ins`,
  `pm_planes_upd`, `pm_hall_ins` y `pm_hall_del` con el texto anterior al 39, sin `(select …)`; los permisos quedarían como
  antes del 39, pero el 49 y su reversa ya no reconocerían esas 5 políticas y se detendrían.
- La verificación propia del 46 (`46_soportes_por_dependencia.sql:130`), si se vuelve a correr después del 49, sale
  false porque compara el texto (`VALIDACION_SCRIPT_49.md`, V-0b).
- Queda anotado en `supabase/README.md` (fila de `consultas/`).
- Es inferencia, **por verificar**: lo mismo valdría para cualquier script futuro que reescriba una de las 71 políticas;
  su protección y la del 49 compararían contra textos distintos.

## 7. Riesgos y por verificar

1. **Huellas en PostgreSQL 17.11 de Supabase.** Las huellas del 49 se calcularon con el texto que guarda PGlite 0.5.15.
   Falta comprobar que el texto de `pg_policies` de Supabase dé las mismas huellas, sobre todo en `storage.objects`
   (V-4 de la validación). Si no, la guardia se detiene sin cambiar nada (no hay daño) y la lectura previa (3 y 4) lo
   muestra antes de ejecutar. **Por verificar al ejecutar en prueba.**
2. **Escritura real de la dependencia.** La ausencia de recursión se probó con escrituras reales del Super
   administrador y de Control Interno; las escrituras del secretario y del enlace en planes quedaron rechazadas por las
   reglas (disparadores y RLS) igual que antes del 49. **Por verificar en `control-entes-prueba` con la app:** reportar
   un avance y formular como dependencia después del 49 (`VALIDACION_SCRIPT_49.md` §Recursión, último párrafo).
3. **Políticas propias de Supabase o del panel** que usen `auth.uid()` sin envolver: el 49 no las toca y la fila de
   resumen «ninguna política … fila por fila» saldría false; la consulta 5 de la lectura previa las lista (V-4).
4. **La huella ignora todos los espacios** (V-3): un cambio solo de espacios dentro de un literal pasaría la guardia;
   riesgo práctico nulo porque ninguna política del 49 tiene literales con espacios relevantes.
5. **Bloqueo exclusivo breve** por tabla durante el `alter policy` (milisegundos): ejecutar con poco uso.
6. **Tiempos reales.** Las mediciones son de PGlite y de una base local; los tiempos en Supabase (plan gratuito) y que
   con el 49 desaparezcan los 5xx de B-44 están **por verificar** repitiendo la prueba de carga después de ejecutarlo.
7. **Lo que el 49 no resuelve:** a ×100 la lectura completa del histórico sin páginas seguirá pesando
   (`VALIDACION_B44.md:109-110`); `pm_acc_read` sigue evaluándose fila por fila (poco peso, §2.1).
8. **Tras ejecutar:** actualizar `CLAUDE.md`, la huella del esquema de producción y la lista de «Qué falta» de
   `VALIDACION_SCRIPT_49.md`.
