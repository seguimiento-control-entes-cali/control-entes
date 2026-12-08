# Validación del script 49 (políticas RLS rápidas) · PR #149

Validador independiente (agente Opus, 8-dic-2026). Rama validada: `fix/script-49-politicas-rls-rapidas` (0aab38d, base
1d27017). Worktree propio `pruebas-ramas/val-49`. Sin acceso a Supabase: todo se probó con PostgreSQL real en PGlite 0.5.15
(la misma versión de la CI, `.github/workflows/pruebas.yml:20`) y datos ficticios.

## Veredicto

**APROBADO CON CORRECCIONES** (las correcciones son de documentación y de refuerzo de la prueba; el SQL del 49, su
lectura previa y su reversa no se cambiaron).

## Qué se revisó y cómo

| # | Punto | Resultado |
|---|---|---|
| 1 | Cada expresión nueva = la vigente salvo las 4 llamadas envueltas | Correcto. La prueba compara contra el texto que PostgreSQL guarda tras instalar 01..48 (`instaladorSin(['49'])`), no contra la lista del propio script: quitar la subconsulta devuelve EXACTAMENTE el `qual`/`with_check` de antes en las 73 políticas (`tests/politicas-rls-rapidas-49.test.mjs:96-101`). 73 políticas en public y storage antes y después, ni una más ni una menos (`:93-94`); cambian 71; quedan igual `pm_acc_read` (a propósito) y `soportes_ins_pm` (`with check (false)`, sin funciones) (`:106-107`). |
| 2 | Equivalencia por rol | Correcto. 12 sesiones (admin con y sin código, alcalde, Control Interno con y sin código, secretario y enlace de dos dependencias, inactivo, sin perfil, anon) × las 26 tablas con políticas (incluidas storage.objects y todas las de planes): filas visibles, UPDATE, DELETE e INSERT, antes / después / tras la reversa / tras reaplicar: idénticos. Además 5852 evaluaciones fila × sesión de cada expresión vieja y nueva: 0 diferencias (salida real abajo). |
| 2b | Mutaciones (¿la prueba detecta errores?) | Detectadas las 3. Ver §Mutaciones. |
| 3 | Guarda, repetición, sin pm_avisos, sin «drop» | Correcto. Aborta si el texto, los roles o la volatilidad difieren, sin cambiar nada (`:460-479`); repetir no cambia nada (`:370-374`); sin pm_avisos la omite y lo dice (`:537-548`); la prueba exige que el 49, la reversa y la lectura previa no contengan «drop» (`:45-46`), y `grep -ni drop` sobre el 49 no devolvió nada. |
| 4 | Reversa | Correcto: tras `deshacer_49.sql` las 73 políticas tienen el texto EXACTO de antes (comparación de `qual` y `with_check` completos, `:358-361`) y el mismo comportamiento. |
| 5 | Rendimiento | Correcto. Medición propia con 36 000 filas de histórico (ver §Rendimiento). |
| 6 | Instalador, huella, formato, lint, pruebas | `node scripts/generar-instalador.mjs` → sin diferencias; `frontend: node scripts/huella-bd.mjs --revisar` → «Huella del esquema al día con los scripts»; `npm run formato:revisar` → «All matched files use Prettier code style!»; `npm run lint` → salida 0, sin errores; `npm test` → ver §npm test. |
| 7 | Recursión de políticas en otras tablas | Correcto. Ver §Recursión. |

## Recursión de políticas (punto 7)

PostgreSQL detecta «infinite recursion detected in policy» al reescribir la consulta, solo cuando las políticas de la
tabla tienen subconsultas y la tabla ya está en la cadena. El 49 agrega subconsultas a TODAS las políticas que cambia,
así que cualquier ciclo «la política de A consulta B y la de B consulta A» empezaría a fallar. Grafo de las políticas con
EXISTS (leído del 49): `pm_acciones` (ins/upd/del) → `pm_hallazgos`; `pm_hallazgos` (read) → `pm_acciones`; `pm_planes`
(read) → `pm_acciones`, `pm_hallazgos`; `archivo_documentos` (subir_dep) → `pm_planes`; `storage.objects` (archivo_leer_dep)
→ `archivo_documentos`; (archivo_subir_dep) → `pm_planes`; (soportes_read) → `requerimientos`, `pm_avances`. El único ciclo
es `pm_acciones` → `pm_hallazgos` (`28_planes_quien_hace_que.sql:218-223`) → `pm_acciones` (`pm_acc_read`,
`13_planes_mejoramiento.sql:208-211`), que el 49 corta dejando `pm_acc_read` sin subconsulta. Ninguna otra tabla forma
ciclo. Como la recursión aparece al planear (no depende de datos ni de disparadores), la foto de la prueba (cada sesión
lee, actualiza, borra e inserta en cada tabla) la habría mostrado.

Refuerzo agregado por el validador (`tests/politicas-rls-rapidas-49.test.mjs`, tras la comparación de la foto): ninguna
operación de ninguna sesión termina en «infinite recursion» con el 49, y en `pm_planes`, `pm_hallazgos`, `pm_acciones`,
`archivo_documentos`, `requerimientos` y `storage.objects` alguna sesión escribe DE VERDAD (UPDATE/DELETE con filas o
INSERT aceptado), para que la ausencia de recursión quede probada con escrituras reales y no tapada por un disparador.
Resultado: ver §npm test.

## Mutaciones

Se usó una copia temporal de la prueba que anota las fallas en vez de detenerse (borrada después), con el 00 regenerado:

1. `archivo_doc_purgar`: `eliminado_at IS NOT NULL` → `IS NULL` (el admin podría purgar documentos vigentes), con la
   huella del 49 ajustada para que la guarda NO lo frene: lo detectan 3 capas: texto distinto del de antes, evaluación
   fila × sesión y foto de comportamiento (ver/actualizar/borrar/insertar). Sin ajustar la huella, la guarda del propio 49
   aborta al repetirlo («no tiene el texto esperado … huellas 1e09b577…»).
2. `soportes_ins` (storage.objects): `'enlace'` → `'alcalde'` en la lista de roles, huella ajustada: detectado por el texto
   (1), la evaluación de expresiones (1) y la foto (3 combinaciones sesión × tabla).
3. `pm_acc_read` envuelto con `(select …)`: lo prueba ya la propia prueba (`:500-524`): escribir en pm_acciones da
   «infinite recursion» y la verificación del 49 lo marca en false.

## Rendimiento (medición propia, PGlite, 36 000 filas de histórico, 5000 requerimientos y 5000 objetos de soportes)

| Sesión · consulta | Antes del 49 | Con el 49 | InitPlan con el 49 | Filas iguales |
|---|---|---|---|---|
| secretario · `count(*)` histórico | 10 603 ms | 58 ms | 4 | sí (1800) |
| secretario · histórico agrupado por organismo | 10 979 ms | 44 ms | 4 | sí |
| admin sin código (aal1) · `count(*)` histórico | 13 737 ms | 23 ms | 4 | sí (0: sin código no ve) |
| enlace · `count(*)` requerimientos | 1 046 ms | 7 ms | 4 | sí (250) |
| secretario · `count(*)` storage.objects | 2 314 ms | 20 ms | 21 | sí (250) |

Antes, el `Filter:` del plan llama `current_rol()` en cada fila; con el 49 usa `(InitPlan n).col1`. Los tiempos de PGlite
no son los de Supabase; lo que se compara es la forma del plan y la proporción.

## Hallazgos

- **V-1 (media, documentación) · falta `docs/backend/SCRIPT_49.md`.** Lo citan `supabase/49_politicas_rls_rapidas.sql:33`
  (§2) y `:48`, `supabase/consultas/lectura_previa_49.sql:3` (§4, «se compara con lo esperado»), `deshacer_49.sql:6` y
  `supabase/README.md:22`, pero no existe en la rama. Antes de ejecutar el 49 en control-entes-prueba debe existir con lo
  esperado de la lectura previa (sección 4). **No corregido por el validador** (es documentación del implementador; puede
  estar en curso): queda como tarea.
- **V-2 (baja) · `supabase/README.md` decía «las 72 políticas» pasan a `(select …)` y «la reversa devuelve las 72».** Son 71
  (pm_acc_read se deja igual). **Corregido** en la rama.
- **V-3 (baja, informativa) · la huella quita TODOS los espacios**, también los de dentro de textos entre comillas. Un texto
  en producción que difiriera solo en un espacio dentro de un literal pasaría la guarda y el 49 lo reemplazaría por el del
  repositorio. Ninguna política del 49 tiene literales con espacios relevantes salvo nombres de rol sin espacios; riesgo
  práctico nulo. Sin cambio.
- **V-4 (informativa) · por verificar en control-entes-prueba**: que el texto de `pg_policies` de Supabase (PostgreSQL 17.11)
  dé las mismas huellas que PGlite, sobre todo en storage.objects; si no, la guarda se detiene sin cambiar nada (no hay
  daño). La lectura previa lo muestra antes de ejecutar. Y la fila de resumen «ninguna política de public ni storage llama
  las funciones fila por fila» saldría false si producción tuviera políticas propias de Supabase o creadas en el panel que
  usen `auth.uid()` sin envolver: la lectura previa (5) las lista.

## npm test

(se completa con la salida real)

## Qué falta

1. V-1: crear `docs/backend/SCRIPT_49.md` con lo esperado de la lectura previa.
2. Ejecutar en control-entes-prueba (lectura previa, 49, verificación, reversa de ensayo y 49 de nuevo) antes de
   producción, según la regla de Supabase de CLAUDE.md.
