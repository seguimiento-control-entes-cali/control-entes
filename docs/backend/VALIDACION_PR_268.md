# Validación del PR #268 · Script 64 (la siembra no repite un radicado registrado a mano)

Validador: agente distinto del implementador, 28-dic-2026. Rama `fix/script-64-sembrar-sin-duplicar`, revisada desde el
commit c1472d7 (al día con main 7cb9b6f). Worktree propio `pruebas-ramas/validar-268`. PGlite 0.5.15 (la copia de
`pruebas-ramas/script-64/frontend`). Nada se ejecutó en Supabase.

## Veredicto: VALIDADO CON CORRECCIONES

La regla es correcta y equivale a la de la 3.0 y del backend. Se corrigió un problema de rendimiento (H-1) que, con el
volumen que se espera, volvía la carga del Excel lenta. Las correcciones están en esta misma rama.

## Lo que se comprobó (con la fuente leída en esta tarea)

1. **Reemplaza la función del 22, y solo cambia la siembra.** `diff` del cuerpo de `22_fecha_colombia.sql:125-168` con
   `64_sembrar_sin_duplicar.sql:49-107`: lo único nuevo es el CTE `en_app` (64:71-75) y la condición `not exists` sobre él
   (64:96-103, tras la corrección H-1). Firma, `returns integer`, `security definer`, `set search_path = public`, la comprobación del Super
   administrador, entes y dependencias, columnas, valores y `on conflict do nothing` son iguales. El revoke y el grant
   (64:108-109) son los del 12. Sin `drop` ni `truncate` (lo comprueba la prueba en sus 3 archivos).
2. **Equivale a la regla de JavaScript.** `radicadoComparable` (frontend/src/dominio/historico.ts:193-196) hace
   `.replace(/\s+/g, '')` y `.toUpperCase()`; el backend usa la lista explícita `_ESPACIOS_JS` (backend/src/control_entes/
   modules/historico/dominio/modelos.py:249-254). El 64 usa esa misma lista (64:72). Prueba propia: 3.000 cadenas al azar
   con los 25 caracteres de espacio dudosos (los de `\s` de JS, más \x1c-\x1f, \x85, \u200b, \u180e y \u2060) y letras
   (incluidas «ñ», «é», «i»): **0 diferencias** entre PostgreSQL (con el patrón leído del script) y `radicadoComparable`.
   Única diferencia conocida: `upper` de PostgreSQL y `toUpperCase` de JS difieren en letras como «ß» (PG «ẞ», JS «SS»).
   No afecta: los radicados de la app solo pueden ser ASCII (restricción `requerimientos_radicado_fmt`, 12:24-25 y 61), así
   que una coincidencia solo puede darse con texto que quede en ASCII.
   La regla de unión también coincide en el alcance: la 3.0 compara el radicado de lo registrado en la app con el ORFEO de
   entrada y el radicado del ente de cada fila del Excel, sin mirar vigencia ni estado (historico.ts:242-252 y :263-264); el 64 igual.
3. **No deja de sembrar casos legítimos.**
   - Vacíos y nulos: la 3.0 descarta las claves vacías (`.filter(Boolean)`, historico.ts:245); el 64 no las descarta, pero
     no hace falta: un registrado en la app nunca tiene radicado vacío (`radicado not null`, 01:91, y la restricción de
     formato). Prueba propia con filas abiertas de ORFEO/radicado nulos, vacíos, solo espacios y «Sin número»: sin el 64 y
     con el 64 se siembran las mismas, salvo la que de verdad coincide (« e-2026-000001\t»).
   - Lo ya sembrado (hist_key con valor) no bloquea a otra fila del Excel: `en_app` filtra `hist_key is null` (64:74). No
     había prueba que lo cubriera de forma directa (ver M5): se agregó.
   - Observación ajena al 64 (viene del 22): dos filas abiertas con ORFEO y radicado nulos o vacíos y el mismo organismo y
     vigencia producen la misma `hist_key` (22:159, `coalesce(…, '')`) y solo se siembra una. No se cambia aquí.
4. **La guarda de huella detecta la del 22 y aborta ante otra.** Huella normalizada de la del 22 calculada en PGlite con
   el 00 sin el 64: `85880bb460d82f457cbc38125d83c01f`, la que acepta 64:41. La prueba cambia un texto de la función y el
   64 y su reversa se detienen sin tocarla (mutaciones M6 y M7 detectadas). Límite conocido de este método (igual que el
   58): la huella quita también los espacios dentro de los textos entre comillas.
5. **deshacer_64** deja la función del 22 letra por letra (`md5(prosrc)` = `446824683ec4fdda1678e334baca06cd`, el de
   huella_esquema.json antes del 64), se puede repetir y se puede volver a aplicar el 64 (M10 detectada).
6. **cargar_historico (58) sigue igual.** El 64 no la toca; su candado `pg_try_advisory_xact_lock(7270, 1)` sigue en la
   función instalada por el 00 y ella llama a la siembra (58:121). La prueba carga un Excel por `cargar_historico` y el
   abierto que ya está en la app no entra (`abiertos_nuevos` 1). La prueba de integración del backend
   (backend/tests/integracion/test_historico_api.py, nueva) hace lo mismo por la API; corre en GitHub.
7. **Instalador 00 y huella_esquema.** `node scripts/generar-instalador.mjs` no deja diferencias y
   `node frontend/scripts/huella-bd.mjs --revisar` dice «Huella del esquema al día con los scripts» (antes y después de las
   correcciones).

## Hallazgos

### H-1 (media, CORREGIDO) · La siembra crecía como histórico × registrados en la app

`where a.k in (orfeo, radicado)` (64:98-99 en c1472d7) no se puede resolver con tabla hash: el plan era un
**Nested Loop Anti Join** que recalcula las expresiones por cada par. Medido en PGlite (misma máquina, datos ficticios,
mitad de las filas abiertas en los dos estados que se siembran):

| Histórico | En la app | Sin el 64 | 64 de c1472d7 | 64 corregido |
|---|---|---|---|---|
| 3.651 | 300 | 2,2-2,9 s | 9,1-10,3 s | 3,5 s |
| 36.510 | 300 | 16,8 s | **143,6 s** | 17,5 s |
| 36.510 | 3.000 | 13,6 s | no medido (crecería ~10×) | 16,5 s |

(PGlite es más lento que PostgreSQL de Supabase; lo que importa es la proporción. Hoy producción tiene 0 registrados en la
app, así que el problema no se notaba aún; entran ~1.000 datos al año.) Corrección: dos `not exists` de igualdad, uno por
cada número (64:96-103). El plan pasa a dos **Hash Anti Join**. Mismo resultado: la prueba del PR pasa igual. Huella
nueva del 64 `bbb176fa41a7bc16d332c302265125fc` (md5(prosrc) `a7e1eeb77f249ec56bf28bec333d1692`), cambiada en el 64,
`deshacer_64.sql`, `lectura_previa_64.sql` y SCRIPT_64.md; 00 y huella_esquema.json regenerados. La versión de c1472d7
nunca se ejecutó en Supabase, por eso la guarda ya no la acepta. Prueba nueva 2b: mira el plan con los bucles anidados
desactivados; **falla con la versión de c1472d7** («la comparación con los registrados en la app no es un bucle
anidado») y pasa con la corregida.

### H-2 (baja, CORREGIDO) · Dos comportamientos sin prueba de comportamiento

- M5 (`en_app` sin `hist_key is null`) solo la detectaba de rebote la prueba nueva del plan. Prueba nueva: una fila del
  Excel con el número de un caso SEMBRADO («OFICIO 7») se siembra.
- M12 (el ORFEO de entrada quita \x1c, que JS no quita) solo la detectaba la huella. Prueba nueva: ORFEO
  «2026EE004812\x1c» se siembra (como ya se probaba con el radicado del ente, S3).

## Mutaciones (sobre el SQL; cada una con el 00 regenerado y la prueba completa)

| # | Mutación | Resultado |
|---|---|---|
| M1 | ORFEO de entrada con `lower` | Detectada (no se siembra R1) |
| M2 | Radicado del ente sin `upper` | Detectada (R2) |
| M3 | `en_app` con `\s` de PostgreSQL | Detectada solo por la huella. Equivalente en la práctica: los radicados de la app no tienen espacios (restricción de formato) |
| M4 | ORFEO sin la bandera `g` | Detectada (R3) |
| M5 | `en_app` sin `hist_key is null` | Detectada; con la prueba nueva, por comportamiento |
| M6 | La guarda no acepta la del 22 | Detectada |
| M7 | Guarda desactivada | Detectada (no rechaza la función ajena) |
| M8 | `grant` también a anon | Detectada (verificación 5/5) |
| M9 | Sin `security definer` | Detectada (verificación 5/5) |
| M10 | Reversa con un texto distinto | Detectada |
| M11 | Radicado del ente sin quitar el BOM | Detectada (R2) |
| M12 | ORFEO quita \x1c | Antes solo por la huella; con la prueba nueva, detectada por comportamiento |
| M13 | Sin el `not exists` de hist_key del 22 | Detectada solo por la huella. Equivalente: el índice único `requerimientos_hist_key_unq` (12:18-19) y `on conflict do nothing` dan lo mismo |
| — | Versión de c1472d7 (H-1) | Detectada por la prueba nueva 2b |

## Salidas

- `node tests/sembrar-sin-duplicar-64.test.mjs` (CE_PGLITE): en c1472d7 «52 verificaciones OK»; con las correcciones
  «55 verificaciones OK» (3 verificaciones nuevas: 2 del plan y 1 de lo sembrado/\x1c).
- `CE_PROBAR_COMO=antes`: falla en «no se siembra R1: su número ya está registrado en la app» (la prueba detecta el
  problema sin el 64).
- `npm run formato:revisar`: «All matched files use Prettier code style!». `npm run lint`: sin errores.
- `npm test` con CE_PGLITE (tras la puesta al día con main 629ae36, PGlite 0.5.15, 0 pruebas omitidas): «Todas las pruebas pasaron
  en UTC y America/Bogota.»; la del 64 da 55 verificaciones OK en las dos zonas. Formato y lint en verde en ese mismo estado.

## Puesta al día con main (PR #266, script 63, unido en 629ae36)

La rama se unió con origin/main 629ae36. Choques: `supabase/00_instalar_todo.sql`, `supabase/README.md` y
`tests/ejecutar-pruebas.cjs` (`huella_esquema.json` y `REGISTRO_AGENTES.md` se unieron solos). Resolución: en README quedan
las dos entradas (fila «01 a 64», consultas del 63 y del 64, párrafos del 63 y del 64); en ejecutar-pruebas, las pruebas del
63 y del 64; el 00 se regeneró con `node scripts/generar-instalador.mjs` (10.519 líneas, secciones 63 y 64) y la huella con
`node frontend/scripts/huella-bd.mjs`; el registro conserva todas las filas. El 63 no redefine `sembrar_desde_historico`.
Después: `sembrar-sin-duplicar-64.test.mjs` 55 verificaciones OK y `reabrir-requerimiento-63.test.mjs` 146 OK.

## Pendientes

- Ejecutar en Supabase: primero `control-entes-prueba` con `lectura_previa_64.sql` (anotar `repetidos_hoy`), después
  producción. La huella del 22 en producción no se ha leído: por verificar en la lectura previa («antes del 64»).
- Tiempo real de la siembra en Supabase con el volumen de hoy: por verificar.
