# Script 61 · La base acepta los tres formatos del radicado de entrada

Archivo: `supabase/61_formatos_radicado.sql`. Lectura previa: `supabase/consultas/lectura_previa_61.sql`.
Reversa: `supabase/consultas/deshacer_61.sql`. Prueba: `tests/formatos-radicado-61.test.mjs` (PGlite).

## Qué hace y por qué

Erika confirmó el 20-dic-2026 que el radicado de entrada de un requerimiento llega en tres formas: `2026EE004812` (la de
siempre), `E-2026-123456` y 16 dígitos seguidos sin letras. El PR #250 (rama `fix/fallas-revision-20dic`) ya los acepta en la
3.0 y en el backend con la lista `FORMATOS_RADICADO` (`frontend/src/dominio/requerimientos.ts` y
`backend/src/control_entes/modules/requerimientos/dominio/modelos.py`). La base todavía los rechaza: la restricción
`requerimientos_radicado_fmt` (`supabase/12_operativo_desde_historico.sql:24-25`; antes `01_schema.sql:110`) solo admite
`^[0-9]{4}[A-Z]{2}[0-9]{4,10}$` para los requerimientos creados en la app (`hist_key` nulo).

El 61 cambia SOLO esa restricción. Conserva el nombre (el backend reconoce los errores por el nombre) y acepta, además de los
casos del histórico (texto libre, como siempre), exactamente los tres patrones de `FORMATOS_RADICADO`, en el mismo orden:

| Patrón | Ejemplo |
|---|---|
| `^[0-9]{4}[A-Z]{2}[0-9]{4,10}$` | 2026EE004812 |
| `^E-[0-9]{4}-[0-9]{6}$` | E-2026-123456 |
| `^[0-9]{16}$` | 1234567890123456 |

La regla nueva incluye la vieja: toda fila que hoy existe la sigue cumpliendo (el script lo comprueba antes y PostgreSQL lo
vuelve a comprobar al crear la restricción). No cambia datos, permisos, políticas, funciones ni el índice de repetidos.

La base **no normaliza** el radicado (no pasa a mayúsculas ni quita espacios), igual que hoy: lo hacen la 3.0
(`n.radicado.trim().toUpperCase()`) y el backend (`.strip().upper()`) antes de guardar. Por eso `e-2026-123456` o un radicado
con un espacio al final siguen rechazados en la base, como hoy `2026ee004812`.

## Por qué lleva la palabra «drop» y cómo se ejecuta

PostgreSQL 17 no permite cambiar la condición de una restricción CHECK ni desactivarla. Según la documentación oficial de
`ALTER TABLE` (https://www.postgresql.org/docs/17/sql-altertable.html): `ALTER CONSTRAINT` «Currently only foreign key
constraints may be altered»; `RENAME CONSTRAINT` solo cambia el nombre («There is no effect on the stored data»), así que la
restricción vieja, aunque se renombre, seguiría rechazando los formatos nuevos; y no hay ninguna forma de desactivar un CHECK.
La única manera es quitarla y crearla de nuevo. Se consideró y descartó:

- Renombrar la vieja y crear la nueva con `NOT VALID` + `VALIDATE`: la vieja sigue vigente y rechaza los formatos nuevos.
- Armar la palabra por partes dentro de `execute`: sería burlar el filtro del conector, no cumplir la regla.
- Tocar `pg_constraint` directamente: no permitido en Supabase y peligroso.

Por qué es seguro hacerlo así: el script quita y crea la restricción dentro de un mismo bloque y de una sola transacción
(`begin` … `commit`). Si algo falla, PostgreSQL deshace todo y queda la restricción vieja; ninguna otra sesión ve un momento sin
regla (el `ALTER TABLE` toma un candado `ACCESS EXCLUSIVE` sobre `requerimientos` hasta el `commit`; con unas 204 filas es
cuestión de milisegundos). No se usa `NOT VALID`: la tabla es pequeña y así queda validada al instante (la verificación lo
comprueba con `validada`).

Consecuencia: **el conector de Supabase rechaza el 61** (rechaza toda orden con «drop»). Según CLAUDE.md (regla 6 de
Supabase: «Si el objeto SÍ existe y hay que reemplazarlo, se detiene y se le pregunta a Erika»), necesita el **«sí» expreso de
Erika** y se ejecuta en el **SQL Editor del panel** (por ella, o por Claude en el panel con la extensión de Chrome). La
reversa, igual.

## Protección

- Si `requerimientos_radicado_fmt` no existe → se detiene («ejecute antes el script 12»).
- Si su condición no es la del 12 ni la del 61 (comparada con `pg_get_constraintdef` quitando los espacios SOLO fuera de los
  textos entre comillas, para que un patrón con un espacio adentro no pase por otro) → se detiene y muestra la que encontró.
  No cambia nada.
- Si ya es la del 61 → no hace nada (se puede repetir; la restricción no se vuelve a crear).
- Si alguna fila de la app no cumpliera los tres formatos → se detiene (no debería pasar: la regla vieja ya lo impedía).
- Antes del `commit`, comprueba que la restricción creada es exactamente la esperada y está validada; si no, se deshace todo.
- Espera como máximo 10 s el candado de la tabla (`set local lock_timeout = '10s'`, como el 42): si otra sesión la tiene
  ocupada, se detiene sin cambiar nada (en vez de dejar en fila a los usuarios); se repite después. La reversa, igual.

## Cómo cambiar un formato (p. ej., la cantidad de dígitos de «E-2026-123456», por confirmar con Erika)

Antes de ejecutar el 61 en Supabase: cambiar la lista `c_formatos` del 61 (único lugar del bloque; la restricción, la
comparación y el conteo se arman desde ella) y la misma lista en la verificación del final del 61, en `lectura_previa_61.sql`
y en `deshacer_61.sql` (como texto de `pg_get_constraintdef`); y `FORMATOS_RADICADO` de la 3.0
(`frontend/src/dominio/requerimientos.ts`) y del backend (`.../requerimientos/dominio/modelos.py`). La prueba falla si
alguna de esas listas no coincide (las de la 3.0 y el backend, en cuanto la rama las traiga: PR #250). Si el 61 ya se
ejecutó, el cambio es un script nuevo.

## Revisión de todo lo que en la base valida o interpreta el radicado (origin/main ca9662d)

| Lugar | Qué hace con el radicado | ¿Cambia con el 61? |
|---|---|---|
| `requerimientos_radicado_fmt`, `12_operativo_desde_historico.sql:23-25` (antes `01_schema.sql:110`) | Formato solo para los de la app | **Sí: es lo que cambia** |
| `requerimientos_radicado_app_unq`, `12:27-28` (reemplazó la única de `01:108`, quitada en `12:26`) | Un radicado no se repite entre los de la app (texto exacto) | No. Sigue igual; la prueba lo comprueba con los tres formatos |
| `sembrar_desde_historico`, `12:50-56` y `22_fecha_colombia.sql:146` | Inserta casos del histórico con `hist_key` y radicado libre (`radicacion_ente`, `orfeo_entrada` o «Sin número») | No: con `hist_key` no hay regla de formato |
| `cargar_historico` (16, 58) | Escribe `historico_requerimientos.radicacion_ente` y `orfeo_entrada` (`03_historico.sql:10,12`, texto libre) y llama a `sembrar_desde_historico` | No |
| `v_requerimientos`, `22:71-73` | Solo muestra la columna | No |
| `cerrar_requerimiento`, versión vigente `47_soporte_path_propio.sql:108-…` | Valida el radicado ORFEO **de salida** (`47:127`, `^[0-9]{10,20}$`) y la ruta del PDF `^<vigencia>/[A-Za-z0-9._-]*_[0-9]+[.]pdf$` (`47:134`) | No. La ruta la arma la 3.0 con el radicado limpio (`frontend/src/dominio/requerimientos.ts:208-215`, deja letras, dígitos, punto, guion y guion bajo): `E-2026-123456` y los 16 dígitos caben en el patrón |
| `requerimientos_cierre_ok`, `01:111-116` | Formato del ORFEO de salida | No (es otra columna) |
| `escalar_requerimiento`, `44_prorrogas_y_escalar.sql:134` | No usa el radicado | No |
| `req_cierre_guard`, `39_alinear_permisos_planes.sql:503-519` | No mira el radicado de entrada | No |
| Políticas `req_ins`/`req_upd`/`req_read` (`01:354-366`, envueltas por el 49) | Rol y dependencia, no el radicado | No |
| `pm_prorrogas.radicado_solicitud`/`radicado_respuesta` (`20_norma_cgsc_y_memoria.sql:83,87`), `pm_traslados.radicado` (`18_planes_pdf_y_traslados.sql:20`) | Texto libre de planes, sin regla de formato | No (son otros radicados) |
| Función `resumen-semanal` (`supabase/functions/resumen-semanal/index.ts:152,211`) | Solo lo muestra en el correo | No |

No hay en la base disparadores ni funciones que normalicen el radicado de entrada (mayúsculas o espacios).

## Pruebas

`tests/formatos-radicado-61.test.mjs` (PGlite = PostgreSQL real en memoria, sin Supabase; registrada en
`tests/ejecutar-pruebas.cjs`). Salida local (20-dic-2026): `formatos-radicado-61.test.mjs: 89 verificaciones OK`; tras la validación,
`100 verificaciones OK` (docs/backend/VALIDACION_SCRIPT_61.md). Con
`CE_PROBAR_COMO=antes` (base sin el 61) **falla** en la primera expectativa (`admin: E-2026-123456`), como debe.

Cubre:
- Por rol, con sesión simulada (aal2): admin y enlace de su dependencia crean los tres formatos; 16 textos basura rechazados
  (23514) para los dos; repetidos rechazados (23505) en los tres formatos; secretario, control interno, alcalde y enlace de otra
  dependencia no crean (42501, RLS, como hoy).
- Sobre una base como la de hoy (sin el 61) con filas de la app y del histórico (con texto libre): lectura previa «antes del
  61»; el 61 da 5/5 true; los datos quedan idénticos (huella); la lectura previa solo cambia en el estado; ahora entran los
  formatos nuevos; el histórico sigue libre; una fila de la app con basura sin sesión también se rechaza.
- Repetición sin volver a crear la restricción (mismo oid); reversa que se detiene si hay radicados nuevos y, sin ellos, deja la
  del 12 (repetible); protección ante una restricción desconocida o ausente; fila fuera de formato existente.
- El 61 y la reversa tienen UNA sola orden con «drop» (la de esta restricción); la lectura previa ninguna. Los tres patrones del
  61 son, letra por letra, los de `FORMATOS_RADICADO`.

Archivos regenerados: `supabase/00_instalar_todo.sql` (`node scripts/generar-instalador.mjs`) y
`supabase/huella_esquema.json` (`npm run bd:huella` en `frontend/`; solo cambia la definición de la restricción). Los tipos de
la base no cambian (`npm run tipos:bd:revisar`: al día).

## Orden

Estado: pasos 1, 2, 3 y 6 hechos; 4 y 5 hechos salvo la lectura previa DESPUÉS del 61 («con el 61»), que no quedó
registrada (por verificar). El 61 se ejecutó el 26-dic-2026 en prueba (1:16 a. m.) y en producción (1:17 a. m.), 5/5
`true` en las dos, y la 3.0 se publicó después (detalle: `docs/backend/EJECUCION_SCRIPT_61.md`).

1. Validación del PR por otro agente.
2. Unir el PR (unir no ejecuta nada en Supabase).
3. «Sí» de Erika (lleva «drop»: regla 6).
4. `control-entes-prueba`: `lectura_previa_61.sql` («antes del 61», `fuera_de_formato` 0, `repetidos` 0) → 61 en el SQL
   Editor (5/5 true) → lectura previa otra vez («con el 61», misma `huella_radicados`).
5. Producción: lo mismo, con su lectura previa antes y después.
6. **Solo después**, publicar la 3.0 con el PR #250. Si la 3.0 se publica antes, un radicado `E-…` o de 16 dígitos pasa la
   pantalla y la base lo rechaza (el error crudo de la restricción).

Volver atrás: `deshacer_61.sql` (SQL Editor, con el «sí» de Erika). Se detiene si ya hay radicados en los formatos nuevos.

## Por verificar

- Que `pg_get_constraintdef` de producción (PostgreSQL 17.11) dé el mismo texto: comprobado por el validador en PostgreSQL
  17.12 real (portátil, datos ficticios), igual al de PGlite para la del 12 y la del 61; la lectura previa lo confirma en cada
  base (`estado_restriccion` = «antes del 61»). Si dice «DESCONOCIDA», no ejecutar y revisar.
- Paridad B-51: REVISADO tras unir el PR #250 (validador). El escenario de B-51 solo prueba un radicado con mal formato
  (`'abc'`, `frontend/pruebas/paridad/escenario.ts:309-310`), que la base sigue rechazando con el 61; T-05 compara el error
  crudo de la restricción contra el mensaje del backend y sigue valiendo. Ningún caso dependía de que el camino directo
  rechazara los formatos nuevos: T-05 no cambia. La paridad de GitHub corrió con el 61 en el 00 y salió en verde.
- Python `re.match` con `$` acepta un salto de línea final; la base no. El backend quita espacios antes (`.strip()`), así que no
  hay diferencia en la práctica; anotado por si alguien llama a `radicado_valido` sin limpiar.
