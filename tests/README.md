# tests/ · pruebas de la 2.6.2 y de la base de datos

`npm test` construye la app y corre `tests/ejecutar-pruebas.cjs`, que ejecuta 40 archivos de prueba en dos zonas
horarias, UTC y America/Bogota (listas `PRUEBAS` y `ZONAS` de ese archivo).

| Contenido | Qué es |
|---|---|
| `*.test.cjs`, `*.test.mjs` | Pruebas de reglas, planes, Excel, respaldo, instalador, funciones y permisos. Las que usan PostgreSQL real (PGlite) se omiten si no se indica `CE_PGLITE` (`tests/ejecutar-pruebas.cjs:11`; `tests/ayuda-pglite.mjs:1-3`) |
| `cargar-app.cjs` | Carga el código de `src/js/` en Node; lo usan estas pruebas y las de paridad de `frontend/pruebas/` |
| `ayuda-pglite.mjs` | Ayudas comunes para las pruebas con PGlite (no es una prueba) |
| `comparar-zonas-excel.cjs`, `comparar-versiones-xlsx.cjs`, `paridad-etl.cjs` | Herramientas **manuales** con los Excel reales (no las corre `npm test`); cada una explica su uso en sus primeras líneas |
| `e2e/recorrido.py` | Recorrido de punta a punta con Playwright, cada rol y cada botón (manual; ver `docs/GUIA_DESARROLLO.md`) |
| `fixtures/` | Plantilla vacía del Formulario 14 de la CGR para las pruebas de planes |
| `sql/` | Datos ficticios y verificación de la prueba de copia y restauración (solo para el proyecto de prueba) |

Las pruebas de la 3.0 están en `frontend/pruebas/` y las del backend en `backend/tests/`.
