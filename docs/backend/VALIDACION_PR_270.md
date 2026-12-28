# Validación del PR #270: «hoy» fijo en la comparación B-51 (paridad)

Validador distinto al implementador, 28-dic-2026. Rama `fix/paridad-medianoche` (recibida en 253eb13), puesta al día
con `origin/main` 0bdf067 y luego da9e954 (PR #269), con las filas de `docs/datic/REGISTRO_AGENTES.md` conservadas y
sin marcas de conflicto.

## Veredicto

**VALIDADO CON UNA CORRECCIÓN MENOR** (validación de `CE_PARIDAD_HOY`, sin efecto en GitHub, donde esa variable no se
usa). El arreglo ataca la causa, no esconde diferencias y no toca la aplicación, el backend de producción, las
tolerancias ni Supabase.

## 1. Qué cambia (comprobado en el diff contra main)

Solo el arnés de pruebas y documentos: `backend/tests/paridad/bases.py`, `backend/tests/paridad/ejecutar.py` (un
mensaje), la prueba nueva `backend/tests/integracion/test_paridad_hoy_fijo.py`, `docs/backend/B51_PARIDAD.md` y el
registro. `git diff origin/main...HEAD --stat -- frontend` no muestra archivos: no cambia la 3.0 ni
`frontend/pruebas/paridad/tolerancias.ts`.

## 2. La causa es la que dice el PR

- `supabase/22_fecha_colombia.sql:59-62`: `hoy_colombia()` = `fecha_colombia(now())`; `now()` es la hora de inicio de
  la transacción.
- Camino directo: `frontend/src/datos/supabase/index.ts:805-809` pide `rpc('hoy_colombia')` a su base.
- Camino del backend: `backend/src/control_entes/modules/historico/infraestructura/repositorio_bd.py:173` y `:218-220`
  lo pide a la otra base gemela, en su propia transacción.
- Las dos gemelas son copias (`create database … template`, `bases.py`) pero cada una tiene su reloj: si las
  peticiones caen a lados distintos de las 05:00 UTC, `hoy` y `ret` difieren un día. El artefacto citado (ejecución
  52227713340) no lo abrí: **por verificar** por mí; la explicación es coherente con el código leído.

## 3. Revisión pedida

1. **No esconde diferencias reales.** No se agrega tolerancia: `hoy` y `ret` se siguen comparando exactos
   (`tolerancias.ts` no menciona `hoy`; la única mención en `frontend/pruebas/paridad/ejecutar.ts:89-91` es para decidir
   si una respuesta está «vacía» y ya existía). Los dos caminos siguen ejecutando todo el cálculo de estados (Python
   `al_dia_de_hoy`, `historico/dominio/modelos.py:257-262`; TypeScript `alDiaDeHoy`, `frontend/src/dominio/historico.ts:204`)
   y la vista `v_requerimientos` (`dias_restantes`, semáforo), con la misma fecha de entrada en los dos lados, como
   cualquier otro dato ficticio. Las validaciones «fecha no futura» de la base (`p_fecha > public.hoy_colombia()`, p. ej.
   00_instalar_todo.sql:2473, :2550) también usan la fecha fija en los dos lados.
2. **Sin inyección por `CE_PARIDAD_HOY`.** A la orden SQL solo llega la salida de `_fecha`, que exige una fecha válida.
   Hallazgo V-1 (bajo, corregido): con `len(valor) == 10` + `date.fromisoformat` pasaban formatos que no son AAAA-MM-DD:
   `2026-W52-1` (10 caracteres, semana ISO, Python 3.12 lo convierte en 2026-12-21 sin avisar). Nunca era inyección (se
   devolvía `isoformat()`), pero contradecía «exactamente AAAA-MM-DD». Ahora solo vale si `isoformat()` devuelve
   exactamente lo escrito; la prueba suma `20261227`, `2026-W52-1` y `2026-12-27T00`. La variable no está en ningún
   flujo de GitHub (`grep CE_PARIDAD_HOY .github` sin resultados): solo se usa a mano.
3. **Permisos y `fecha_colombia`.** `create or replace` conserva dueño y permisos (los de 22:64-65); la prueba lo comprueba
   con un rol propio (`has_function_privilege`) y que PUBLIC sigue sin ejecutarla. Misma firma, `stable` y
   `search_path=""`. `fecha_colombia` no se reemplaza y la prueba revisa la medianoche (04:59:59 y 05:00:00 UTC).
4. **Producción no tiene el error.** En el backend, una petición del histórico lee la fecha UNA vez (`_datos_app`,
   `repositorio_bd.py:218-220`) dentro de la misma transacción de solo lectura que las filas (`leer`, `leer_json`,
   `leer_json_parte`, `repositorio_bd.py:256-310`), y esa misma fecha entra en la etiqueta (ETag) junto con los cierres:
   `huella_de_cierres` incluye `app.hoy` (`historico/dominio/modelos.py:429-439`). Al pasar la medianoche cambia la
   etiqueta y el cliente recibe la lista nueva, no un 304 con estados de ayer. En la base, `now()` es fijo dentro de
   una transacción, así que dos llamadas a `hoy_colombia()` en la misma petición dan lo mismo. La 3.0 directa lee la
   fecha en una llamada aparte de las filas, pero las filas no dependen de la fecha: sin efecto. El error era solo del
   arnés (dos bases y dos relojes en paralelo).

## 4. Pruebas repetidas por el validador (salidas reales)

PostgreSQL 17.12 portátil (`C:\Users\erika.torres\Herramientas`, 127.0.0.1:54329, solo datos ficticios), uv del mismo
lugar, `CE_EXIGIR_BD=1`.

| Prueba | Resultado |
|---|---|
| `pytest tests/integracion/test_paridad_hoy_fijo.py` (antes de la corrección) | 5 passed in 39.35s |
| `pytest tests/unit tests/contrato tests/integracion` (rama al día con 0bdf067) | 4374 passed, 4 skipped, 9 xfailed in 1839.67s |
| `pytest tests/integracion/test_paridad_hoy_fijo.py` (con V-1) | 5 passed in 46.43s |
| `ruff check .` / `ruff format --check .` | All checks passed! / 300 files already formatted |
| `mypy` | Success: no issues found in 299 source files |
| `lint-imports` | Contracts: 4 kept, 0 broken |
| `npm run formato:revisar` / `npm run lint` | All matched files use Prettier code style! / sin errores |
| `npm test` | «Todas las pruebas pasaron en UTC y America/Bogota.» (las de PGlite, omitidas: falta PGlite en el equipo) |

La comparación completa (Docker, Storage real) solo corre en GitHub: ver §6.

Total de mutaciones: 10 (M1-M9 y M7b); 1 sobrevivía (M7) y quedó cubierta.

## 5. Mutaciones propias (sobre `tests/paridad/bases.py`)

| # | Mutación | Resultado |
|---|---|---|
| M1 | `fijar_hoy` no ejecuta el reemplazo | detectada (2 failed) |
| M2 | la función fija queda `volatile` | detectada (1 failed) |
| M3 | sin `set search_path = ''` | detectada (1 failed) |
| M4 | `_fecha` devuelve el texto sin validar | detectada (1 failed) |
| M5 | `llenar` ya no llama a `fijar_hoy` | detectada (1 failed) |
| M6 | se ignora la fecha pedida | detectada (1 failed) |
| M7 | sin el límite de 10 caracteres | **sobrevivía** → V-1; sobre el código corregido (M7b, aceptar lo que `fromisoformat` entienda) detectada |
| M8 | la función «fija» sigue leyendo `now()` | detectada (2 failed) |
| M9 | volver a la comprobación por longitud | detectada (1 failed) |

## 6. GitHub

`npm test` local: en §4. GitHub en c0b9918 (rama al día con da9e954, con V-1): todas las comprobaciones en «success», incluida **paridad** (job 161633776632 de la ejecución 52266825194), las dos «pruebas», «calidad» y «frontend» en UTC y America/Bogota, gitleaks, Trivy, pip-audit y npm audit; «publicar» aparece «skipped» (no publica desde un PR). Este commit solo agrega este párrafo; su resultado lo comprueba quien una el PR.

## 7. Observaciones (no bloquean)

- O-1: con `CE_PARIDAD_HOY` anterior a las fechas del escenario (`frontend/pruebas/paridad/escenario.ts`, cierres del
  2026-11-28, suscripción del 2026-11-15) las escrituras se rechazarían «por fecha futura» en los dos lados: la
  paridad seguiría igual pero probaría menos. Usar fechas posteriores a 2026-11-28.
- O-2: el límite que el propio PR deja anotado (`B51_PARIDAD.md`, año de la ruta de documentos con el reloj de cada
  proceso, `frontend/src/datos/supabase/index.ts:1079`) sigue abierto; solo puede pasar cruzando el 31-dic a medianoche.
