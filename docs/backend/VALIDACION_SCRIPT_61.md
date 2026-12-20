# Validación del script 61 (PR #252, rama `feat/script-61-radicados`)

Validador independiente, 20-dic-2026. Revisado desde `ced4cbf` (script md5 `5befdb941c07ea25edd9c89735fff0bb`). Sin
Supabase ni Render: PGlite (prueba del repositorio) y un PostgreSQL **17.12 real** portátil
(`C:\Users\erika.torres\Herramientas\postgresql-17`, base desechable propia en la carpeta temporal, puerto 54361, datos
ficticios).

## Veredicto

**Aprobado con correcciones.** El script del implementador funcionaba (en PostgreSQL 17.12 dio 5/5 true y se pudo repetir),
pero su guarda podía aceptar una restricción distinta de la del 12, y la lista de formatos estaba escrita en muchos sitios.
Corregido en esta rama; md5 final del 61: `ec07041a870eb8f1fd01196ac081b2fa`.

## 1. ¿Hay forma de hacerlo sin «drop» en PostgreSQL 17?

No. Fuente: documentación oficial de PostgreSQL 17 incluida en la distribución 17.12
(`postgresql-17/doc/src/sgml/html/sql-altertable.html`, la misma de https://www.postgresql.org/docs/17/sql-altertable.html):

- `ALTER CONSTRAINT`: «This form alters the attributes of a constraint that was previously created. Currently only foreign
  key constraints may be altered.»
- `VALIDATE CONSTRAINT` solo valida una restricción `NOT VALID`; `NOT VALID` solo evita revisar las filas existentes: «The
  constraint will still be enforced against subsequent inserts or updates».
- `RENAME CONSTRAINT` solo cambia el nombre.

Comprobado en 17.12: `alter table … alter constraint requerimientos_radicado_fmt not deferrable` → «is not a foreign key
constraint»; `… not enforced` → error de sintaxis (no existe en 17; llegó en 18).

Alternativas consideradas y descartadas: (a) otra restricción `NOT VALID`, un dominio o un disparador: todas las restricciones
CHECK de una fila se exigen a la vez, así que agregar algo nunca afloja la del 12: lo único que la afloja es quitarla;
(b) renombrar la vieja: sigue vigente; (c) tocar `pg_constraint`: no permitido en Supabase y sin garantías; (d) armar la palabra
por partes en un `execute`: burlaría la regla del conector. Conclusión del implementador confirmada: va en el SQL Editor con el
«sí» de Erika (CLAUDE.md, regla 6 de Supabase).

## 2. Transacción, guardas y PostgreSQL 17 frente a 18

- Siempre hay regla: el `drop` y el `add` van en el mismo bloque y en `begin … commit`; un error deshace todo. Comprobado.
- `pg_get_constraintdef` en **17.12 real** escribe exactamente el mismo texto que PGlite para la del 12 y la del 61
  (`CHECK (((hist_key IS NOT NULL) OR (radicado ~ '^[0-9]{4}[A-Z]{2}[0-9]{4,10}$'::text) …))`). No se detendría sin motivo.
- **ERROR encontrado (corregido):** la comparación quitaba TODOS los espacios, también los de adentro de los patrones. Una
  restricción `… radicado ~ '^[0-9]{4} [A-Z]{2}[0-9]{4,10}$'` (otra regla) se confundía con la del 12 y el 61 original la
  reemplazaba sin avisar: comprobado en 17.12 con el script original. Ahora solo se quitan los espacios fuera de las comillas
  (`\s+(?=([^']*'[^']*')*[^']*$)`) en el 61, la reversa y la lectura previa; esa restricción da «DESCONOCIDA» y ambos se
  detienen. Comprobado en 17.12 y en la prueba (caso 2b).
- **Mejoras (hechas):** (1) comprobación ANTES del `commit` de que la restricción creada es exactamente la esperada y está
  validada (61 y reversa); (2) `set local lock_timeout = '10s'` (como el 42): si otra sesión tiene ocupada la tabla, se detiene
  sin cambiar nada en vez de dejar en fila a los usuarios. Comprobado en 17.12: con otra sesión leyendo dentro de una
  transacción, el 61 se detuvo a los 11 s con «canceling statement due to lock timeout» y la restricción siguió siendo la del 12.
- Caso nuevo en la prueba: la del 12 marcada `NOT VALID` con filas buenas → el 61 la reemplaza y queda validada.

## 3. Formatos iguales a FORMATOS_RADICADO (PR #250) y fáciles de cambiar

Leídos en `origin/fix/fallas-revision-20dic`: `frontend/src/dominio/requerimientos.ts:151-155` y
`backend/src/control_entes/modules/requerimientos/dominio/modelos.py:52-56`: `^[0-9]{4}[A-Z]{2}[0-9]{4,10}$`,
`^E-[0-9]{4}-[0-9]{6}$`, `^[0-9]{16}$`, en ese orden. Iguales a los del 61.

Para que la cantidad de dígitos (por confirmar con Erika) sea fácil de cambiar: el bloque del 61 tiene ahora UNA lista
(`c_formatos`) de la que se arman la restricción, la comparación y el conteo. Quedan copias, a propósito, en la verificación
del 61, la lectura previa y la reversa (identifican estados). La prueba falla si alguna difiere, y compara además con
`FORMATOS_RADICADO` de la 3.0 y del backend en cuanto la rama los traiga (comprobado contra los archivos del PR #250: iguales).
Instrucciones en `SCRIPT_61.md` («Cómo cambiar un formato»).

## 4. Filas actuales, repetidos, RLS y reversa

Cubiertos por la prueba del implementador (revisada): filas de la app y del histórico siguen pasando con huella de datos igual;
repetidos rechazados (23505) en los tres formatos; admin y enlace crean, secretario, control interno, alcalde y enlace de otra
dependencia no (42501); la reversa se detiene si ya hay radicados nuevos y, sin ellos, deja la del 12 y se repite. En 17.12 real:
61 dos veces (5/5 true, la segunda «ya es la del 61»), `E-2026-123456` y 16 dígitos entran, `E-2026-12345` se rechaza; reversa
detenida con radicados nuevos y aplicada (2/2 true, repetible) sin ellos; lectura previa «antes del 61».

## 5. Mutaciones (13/13 detectadas)

| # | Mutación | Resultado |
|---|---|---|
| M1 | quitar el patrón de 16 dígitos de `c_formatos` | detectada (lista ≠ FORMATOS_RADICADO) |
| M2 | verificación con `{5,6}` | detectada |
| M3 | el 61 vuelve a quitar todos los espacios | detectada (caso 2b) |
| M4 | la lectura previa quita todos los espacios | detectada (caso 2b) |
| M5 | sin `and convalidated` en la comprobación final | detectada (revisión del texto) |
| M6 | sin la guarda de filas fuera de formato | detectada |
| M7 | reversa sin la guarda de radicados nuevos | detectada |
| M8 | reversa sin `lock_timeout` | detectada (revisión del texto) |
| M9 | el 61 no se detiene si ya está | detectada |
| M10 | `and` en vez de `or` | detectada |
| M11 | `hist_key is null` | detectada |
| M12 | comprobación final de la reversa contra la del 61 | detectada |
| M13 | sin la comprobación final del 61 | detectada (revisión del texto) |

M5, M8 y M13 solo se detectan por el texto: PGlite tiene una sola conexión (no puede simular el candado) y con el script
correcto la comprobación final nunca falla. El candado se probó a mano en 17.12 (punto 2).

## 6. Resultados

- `node tests/formatos-radicado-61.test.mjs` (PGlite 0.5.15): `100 verificaciones OK` (antes 89).
- `CE_PROBAR_COMO=antes`: falla en «admin: E-2026-123456», como debe.
- `node scripts/generar-instalador.mjs`: 00 regenerado (9558 líneas); `node tests/instalador.test.cjs`: 69 verificaciones OK.
- `huella_esquema.json`: la definición de la restricción es letra por letra la misma (comprobado en 17.12), así que no cambia;
  `bd:huella:revisar` no se pudo correr en el equipo (sin `node_modules` en `frontend/`): lo confirma GitHub.
- Formato: `prettier --check "src/**/*.{js,css}"` (3.10.3) en verde; esta rama no toca `src/`.

## 7. Después de unir el PR #250 (main 72e18e3)

- Rama puesta al día con main (choque solo en REGISTRO_AGENTES.md: se conservaron todas las filas).
- `FORMATOS_RADICADO` unido: `frontend/src/dominio/requerimientos.ts:151-155` y `modelos.py:52-56`, iguales al 61; la prueba
  ahora los compara de verdad (antes la rama no los traía).
- Caso nuevo en la prueba: los 30 bordes de la 3.0 y del backend (`radicado-formatos.test.ts`, `generar_paridad_requerimientos.mjs`,
  incluidos los de 7 dígitos, sufijos, espacios internos y guion largo), limpios como los deja la app: la base acepta
  exactamente lo que acepta `FORMATOS_RADICADO`. Prueba: `133 verificaciones OK`.
- T-05 de B-51: no cambia (ver SCRIPT_61.md, «Por verificar»). `vitest run` de `paridad-comparador`, `paridad-requerimientos` y
  `radicado-formatos`: 51 pruebas en verde.
- 00 regenerado sobre el main nuevo (sin cambios: main no tocó `supabase/`); `bd:huella:revisar` «Huella del esquema al día
  con los scripts» y `tipos:bd:revisar` al día (28 tablas, 3 vistas, 36 funciones).

## Por verificar

- En `control-entes-prueba` y producción: la lectura previa debe decir «antes del 61» (solo con el «sí» de Erika).
- La cantidad de dígitos de «E-2026-123456» con Erika (hoy 6).
- Python `re.match` con `$` acepta un salto de línea final (PR #250; `fullmatch` sería más estricto); la base no lo acepta.
