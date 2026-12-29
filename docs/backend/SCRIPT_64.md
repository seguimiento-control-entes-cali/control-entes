# Script 64 · La siembra desde el histórico no repite lo registrado a mano en la app

Archivo: `supabase/64_sembrar_sin_duplicar.sql`. Lectura previa: `supabase/consultas/lectura_previa_64.sql`.
Reversa: `supabase/consultas/deshacer_64.sql`. Prueba: `tests/sembrar-sin-duplicar-64.test.mjs` (PGlite).

Estado: validado por otro agente y **ejecutado** en `control-entes-prueba` y en producción el 28-dic-2026, cada vez
después de su lectura previa: verificación 5/5 `true` en las dos bases. Prueba: 5:39-5:44 p. m.; producción: 5:48-6:02 p. m. (Erika en el SQL Editor). Conteos de producción antes del 64 y después del 63 (su lectura previa, 6:01 p. m., captura de Erika; el 64 solo reemplaza una función): 204 requerimientos,
auditoría de 551 filas y 0 eslabones rotos.

## Qué problema resuelve (hallazgo del validador del PR #265)

`docs/backend/VALIDACION_PR_265.md` §3, «`sembrar_desde_historico`»:

- La unicidad del radicado vale solo entre los requerimientos registrados en la app: índice
  `requerimientos_radicado_app_unq … where hist_key is null` (`supabase/12_operativo_desde_historico.sql:27-28`); el 12 quitó la
  única global (`:26`).
- `sembrar_desde_historico` (versión vigente: `supabase/22_fecha_colombia.sql:125-168`), que llama la carga del Excel de
  control (`supabase/58_candado_cargar_historico.sql:121`), solo evitaba repetir el enlace `hist_key` (`22:164`).
- Resultado: si alguien registró a mano 2026EE004812 y después el Excel trae ese radicado abierto, la siembra creaba otra fila
  con `hist_key`. En el histórico y los informes no había doble conteo (la 3.0 y el backend ya unen por número), pero la lista
  operativa (Requerimientos, Cargar respuesta ORFEO) mostraba el caso dos veces.

## Qué cambia

Solo `public.sembrar_desde_historico()`: antes de insertar, arma la lista de radicados registrados en la app (`hist_key`
nulo) y no siembra la fila abierta del histórico cuyo ORFEO de entrada **o** radicado del ente coincide con alguno. La
comparación es la de la app: `radicadoComparable` (`frontend/src/dominio/historico.ts:193-196`, `/\s+/g` y `toUpperCase`) y
`radicado_comparable` del backend (`backend/src/control_entes/modules/historico/dominio/modelos.py:252`). Es la misma regla de
unión de `completarHistorico` (`historico.ts:213-219`): manda lo registrado a mano y no se agrega otra fila.

«Sin espacios» quita en SQL la lista explícita de los espacios de `\s` de JavaScript
(`[\t\n\v\f\r \u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]`), no `[[:space:]]`, que depende de la configuración
regional de la base. Comprobado en PGlite contra JavaScript: BOM, espacios Unicode, `\x1c` y `\x85` dan el mismo resultado.

Lo demás queda **igual al 22**: firma, devuelve `integer`, comprobación del Super administrador, entes y dependencias que crea,
columnas y valores sembrados, `on conflict do nothing`, `security definer`, `search_path = public`, dueño y permisos (el mismo
`revoke … from public, anon` y `grant execute … to authenticated` del 12). No cambia datos, tablas, índices, políticas ni
`cargar_historico`. Va en el instalador 00.

### Qué no hace

- **No borra** los repetidos que ya existan. `lectura_previa_64.sql` los cuenta (`repetidos_hoy`, comparando las partes 2 y 3
  de `hist_key`). Si sale más de 0, qué hacer con ellos se decide aparte (sería borrar datos: pide el «sí» de Erika).
- No impide lo contrario: registrar a mano un radicado que ya se sembró desde el Excel. Eso es el registro de la app, no la
  siembra (por decidir aparte, si se quiere cerrar).

## Protección y huellas

Huella = md5 del código sin comentarios ni espacios (como el 58):

| Versión | Huella normalizada | md5(prosrc) |
|---|---|---|
| Script 22 (vigente hoy) | `85880bb460d82f457cbc38125d83c01f` | `446824683ec4fdda1678e334baca06cd` |
| Script 64 | `bbb176fa41a7bc16d332c302265125fc` | `a7e1eeb77f249ec56bf28bec333d1692` |

Si la función no es ninguna de las dos, el 64 (y su reversa) se detiene sin cambiar nada. Una sola transacción; se puede
repetir. Sin las palabras que el conector de Supabase rechaza. Verificación final: 5 columnas en `true`.

## Cómo se ejecuta

1. `lectura_previa_64.sql` en `control-entes-prueba`: `estado_funcion` «antes del 64», `{search_path=public}`, `integer`,
   `postgres`, permisos sin anon ni PUBLIC; anotar `repetidos_hoy`, conteos, auditoría y eslabones rotos.
2. El 64: 5/5 `true`.
3. `lectura_previa_64.sql` otra vez: «con el 64» y todo lo demás igual.
4. Lo mismo en producción, después de validar y unir.

Reversa (`deshacer_64.sql`, solo con aprobación de Erika): vuelve a la del 22 letra por letra.
