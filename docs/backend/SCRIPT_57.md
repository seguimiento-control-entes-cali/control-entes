# Script 57 · completar la dependencia de los hallazgos validados con la de sus acciones

`supabase/57_completar_dependencia_hallazgos.sql` · lectura previa `supabase/consultas/lectura_previa_57.sql` · reversa
`supabase/consultas/deshacer_57.sql` · prueba `tests/completar-dependencia-57.test.mjs` (PGlite). **Validado ([VALIDACION_PR_210.md](VALIDACION_PR_210.md)) y ejecutado en prueba y producción el 18-dic-2026 ([EJECUCION_SCRIPT_57.md](EJECUCION_SCRIPT_57.md)).**


## Qué hace

Es el primer script que **cambia datos** de la base en uso y no su estructura. A cada hallazgo que cumpla las dos condiciones le
pone como dependencia responsable la de sus acciones:

1. está **validado** y su `dependencia_id` está vacía;
2. tiene al menos una acción, **todas** sus acciones tienen dependencia y es **la misma** en todas.

Es la misma «propuesta» de `supabase/consultas/hallazgos_sin_dependencia.sql` y respeta la regla del 55: la dependencia de un
hallazgo validado debe ser una de las que tienen acciones en él.

Solo cambia `dependencia_id`. `updated_at` lo pone el disparador de siempre (`pm_touch`, `13_planes_mejoramiento.sql:114-123`),
como en cualquier cambio. No toca el estado de la formulación, el texto, las acciones ni ningún otro hallazgo.

Los que no cumplen quedan como están y la verificación los lista en `sin_resolver` con el motivo: no validado, sin acciones,
acciones sin dependencia o acciones de varias dependencias. Esos los completa Control Interno en la 3.0 con «Asignar
dependencia», como dice el 55.

## Por qué

En producción hay hallazgos validados sin dependencia, en planes en ejecución. El 16-dic-2026 eran 5, con 7 acciones y una sola
dependencia por hallazgo (lectura del coordinador; está en `CLAUDE.md`, no la repetí en esta tarea). La base solo dejaba asignarla
en borrador o devuelto (`50_integridad_planes.sql:148-152`). El 55 abrió un camino, hallazgo por hallazgo, para Control Interno.
Erika autorizó el 17-dic-2026 («hazlo todo») completar esos datos directamente con un script validado.

**Diferencia con la propuesta del 55:** `SCRIPT_55.md` recomendaba que Control Interno los completara uno a uno, para que la
auditoría dijera quién lo decidió. Con el 57 la auditoría dice `sistema`. Para que se sepa qué pasó, el script deja además un
evento en `public.eventos_sistema` (origen `script-57`) con la lista exacta de hallazgos y dependencias. El Super administrador lo
ve en la app y la reversa lo usa.

## Cómo pasa las guardas sin usuario

Se ejecuta como `postgres` en el SQL Editor o con el conector, sin sesión de usuario: `auth.uid()` es nulo. Leí las guardas de
`pm_hallazgos` y sus disparadores. En el repositorio son 5: `13:123` (touch), `13:165` (borrado), `13:173` (auditoría),
`28:152` (rol) y `50:392` (integridad). En los scripts 41 a 56 no hay otros.

| Guarda | Qué hace sin usuario |
| --- | --- |
| `pm_hallazgos_rol_guard` (la vigente es la del 40, `40:102-173`) | En UPDATE, el bloque de estado de la formulación solo actúa `if not (public.pm_interno() or auth.uid() is null)`, y después `if public.pm_interno() or auth.uid() is null then return new; end if;`. Deja pasar |
| `pm_hallazgos_integridad_guard` (la del 55, `55:65-112`; la del 50 es igual en esto) | Primera regla: `if public.pm_interno() or auth.uid() is null then return new;`, con el comentario «lo que corre sin usuario (SQL Editor, tareas del servidor) pasan». Deja pasar |
| `audit_trigger` (la del 41, `41:109-146`) | Registra el cambio con `usuario = coalesce(auth.uid()::text, 'sistema')` y encadena la huella |

Es el camino que el propio sistema ya prevé para lo que corre sin usuario. **No se desactiva ningún disparador.** RLS no aplica
porque `postgres` es dueño de las tablas y ninguna tiene `force row level security` (`grep` sin resultados en `supabase/`).
Producción: dueño con bypassrls, lectura del 7-dic anotada en `CLAUDE.md`; no lo verifiqué en esta tarea.

## Protección

Si algo no coincide, se detiene sin cambiar nada. Todo va en una sola transacción.

- La sesión no tiene usuario (`auth.uid()` nulo). Con usuario, la regla del 55 lo impediría y la auditoría mezclaría dos caminos.
- `pm_hallazgos_rol_guard` es la del 40: huella normalizada `4b1713f5a01eecdc9570bd061eaca1ed`, la misma que exige el 50 (`50:75`).
- `pm_hallazgos_integridad_guard` es la del 50 (`d397f40f…`) o la del 55 (`56818cdc…`), las mismas huellas del 55 (`55:48-50`).
- Los disparadores de `pm_hallazgos` son exactamente esos 5, activos (`O`).
- La cadena de auditoría está íntegra antes de empezar. Se recorre con el mismo cálculo del 41 y con el candado 727001 de `audit_trigger`.
- Se completarían **como máximo 10**. Más que eso indicaría una base distinta de la esperada.

Antes de confirmar comprueba, y si algo falla deshace todo:

- solo cambió `dependencia_id` (y `updated_at`) y solo en esos hallazgos;
- ninguna acción cambió;
- cada uno quedó con la dependencia de sus acciones;
- hay exactamente una fila nueva de auditoría por hallazgo: `pm_hallazgos`, `UPDATE`, `sistema`, solo con `dependencia_id` (de
  nulo al valor) y `updated_at`;
- la cadena sigue íntegra.

## Verificación final

| Columna | Debe dar |
| --- | --- |
| `ninguno_resoluble_pendiente` | true |
| `cadena_auditoria_integra` | true (0 eslabones rotos, con `public.audit_hash`) |
| `disparadores_activos` | true (los 5) |
| `auditoria_de_esta_corrida` | true: filas de auditoría de `pm_hallazgos` desde el inicio de la corrida = completados |
| `estados_sin_cambio_de_esta_corrida` | true: ninguna de esas filas toca `formulacion_estado` |
| `completados` | cuántos completó (producción: 5, si la lectura previa lo confirma) |
| `sin_resolver` | lista «número · motivo» de lo que queda sin dependencia |

Las columnas «de esta corrida» y `completados` se leen de dos ajustes de sesión (`ce57.*`) que el script deja al terminar. Salen
vacías (null) si no había nada que completar o si la consulta se corre en otra sesión. Que el SQL Editor y el conector ejecuten
todo el texto en una sola sesión es **por verificar** en Supabase. En PGlite sí ocurre. Si salen null tras completar, se
confirma con la lectura previa (se_completarian = 0, huellas de estados y acciones iguales a las de antes) y con el evento `script-57`.

## Cómo ejecutarlo (lo hace el coordinador, no este agente)

1. **Validación** por otro agente (repetir la prueba, mutaciones).
2. **Prueba** (`control-entes-prueba`): `lectura_previa_57.sql`, las tres consultas. Esperado: guardas «la del 40» y «la del
   55»; disparadores = los 5 en `O`; `sesion_sin_usuario` true; `eslabones_rotos` 0. La prueba probablemente no tiene hallazgos
   así: `se_completarian` puede ser 0 y el 57 no hará nada. Por verificar. Para ensayarlo con datos, crear en una transacción que
   se deshace un plan y hallazgos ficticios como los de la prueba PGlite.
3. Ejecutar el 57 completo y revisar la verificación.
4. Repetir el 57: no cambia nada (`completados` null) y la lectura previa da lo mismo.
5. **Producción**: lectura previa. Debe decir `se_completarian` = 5 y la consulta (2) los 5 con «lo completa» y su dependencia
   (16-dic: 3, 28, 7, 22 y 22), con `dependencia_activa` = true y el plan de cada uno (el 57 también completa hallazgos de
   planes cerrados; en producción, el 16-dic, los 3 planes estaban en ejecución). Anotar `huella_estados`, `huella_acciones` y las filas de auditoría. Si algo difiere, detenerse.
6. Ejecutar el 57. Esperado: `completados` = 5; las booleanas en true; `sin_resolver` vacío o con lo que no cumple.
7. Lectura previa de nuevo: `se_completarian` 0; huellas de estados y acciones iguales; auditoría +5 filas; 0 eslabones rotos;
   `eventos_del_57` 1.

## Riesgos

- **Cambia datos reales** (5 filas en producción). La reversa existe, pero también cambia datos: pide el «sí» expreso de Erika.
- **Trazabilidad:** la auditoría dice `sistema`, no Control Interno. Se compensa con el evento `script-57` y esta nota. Si DATIC
  o Control Interno exigen la firma de una persona, el camino es el de la 3.0 («Asignar dependencia»).
- **Después del 57 nadie cambia esa dependencia desde la app.** La regla del 55 solo deja completarla si está vacía; la prueba lo
  comprueba con una sesión de Control Interno. Si una estuviera mal, se corrige con la reversa o en el SQL Editor.
- **Supuesto de negocio:** que la dependencia del hallazgo sea la de sus acciones cuando todas coinciden. Es la propuesta de la
  consulta del 55, aprobada por Erika para estos 5. Si un hallazgo tuviera acciones de varias dependencias, no se toca.
- **Guardas distintas en producción:** si alguien cambió una guarda o agregó un disparador, el 57 se detiene sin cambiar nada.
  Se ve antes en la lectura previa.

## Vuelta atrás

`supabase/consultas/deshacer_57.sql` lee los eventos `script-57` y deja otra vez sin dependencia **solo** los hallazgos que
siguen validados y con exactamente la dependencia que les puso el 57. Si alguien la cambió después, la respeta. También corre sin
usuario y queda auditada. Deja un evento `script-57-reversa`, se detiene si devolvería más de 10 o si la cadena está rota, y se
puede repetir.

## Instalador

El 57 **no va** en `00_instalar_todo.sql`. Corrige datos de una base en uso y en una vacía no haría nada. Se agregó a
`EXCLUIDOS` en `scripts/generar-instalador.mjs`, el 00 se regeneró (solo cambia la línea «No contiene») y
`tests/instalador.test.cjs` lo excluye igual. `huella_esquema.json` no cambia porque el esquema no cambia.

## Prueba

Ejecutar con `CE_PGLITE=<carpeta con node_modules/@electric-sql/pglite> node tests/completar-dependencia-57.test.mjs`.

Corre sobre dos bases: como producción (sin el 24 ni el 37) y con el 00 completo. Usa 8 hallazgos ficticios: 2 se completan y 6
no (varias dependencias, sin acciones, acción sin dependencia, ya con dependencia, enviado y borrador).

Comprueba:

- la lectura previa;
- la verificación del 57;
- que no cambia nada más;
- la auditoría como `sistema` y la cadena íntegra;
- el evento;
- la repetición sin cambios;
- que, con sesión, Control Interno ya no puede cambiar la dependencia puesta;
- la reversa: repetida, y respetando un cambio posterior;
- las protecciones: más de 10, con usuario, disparador desactivado o de más, guarda desconocida y cadena rota;
- (agregada por el validador) que si la auditoría no registra el cambio, el 57 lo deshace todo.

Validación del PR #210: `docs/backend/VALIDACION_PR_210.md`.

Con `CE_PROBAR_COMO=antes` (sin el 57) la prueba **falla**.
