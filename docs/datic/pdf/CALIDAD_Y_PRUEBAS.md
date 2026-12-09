# Calidad y pruebas · Control de Entes

Expediente técnico para DATIC · Estado al 9 de diciembre de 2026. Qué pruebas automáticas existen, cuántas son, cómo se
controla cada cambio y qué falta. El detalle archivo por archivo está en `docs/datic/CALIDAD_Y_PRUEBAS.md` del repositorio.

## 1. Resumen

| Capa                                    | Herramienta                          | Cantidad y resultado                                                   | Corre en GitHub                         |
| --------------------------------------- | ------------------------------------ | ---------------------------------------------------------------------- | --------------------------------------- |
| Base de datos, reglas y scripts         | Node y **PostgreSQL real** (PGlite)  | 25 archivos de prueba, cada uno con sus verificaciones; en verde       | Sí, en cada cambio                      |
| App 3.0 (`frontend/`)                   | Vitest                               | **485 pruebas** en 104 archivos; en verde en UTC y America/Bogota      | Sí, en cada cambio                      |
| Backend (`backend/`)                    | pytest con PostgreSQL 17 real        | **3.851 pruebas**; en verde                                            | Sí, cuando cambia el backend            |
| Prueba de carga                         | Generador de carga en GitHub Actions | 80, 150 y 240 usuarios cumplen con los datos de hoy (4 de 5 corridas); ×10 cumple; ×100 aún no | A mano |

- **Cobertura (porcentaje de código probado): no medida** en ninguna capa.
- **Lo más fuerte:** las reglas de permisos se prueban en PostgreSQL real, **rol por rol**, en cada cambio, y cada script de
  base que cambia permisos trae una prueba que **falla sin la corrección**.
- **Lo más débil:** sin cobertura medida y sin recorrido automático de pantallas para la 3.0.

## 3. Cómo se controla cada cambio

1. Un agente implementador hace el cambio en una **rama**, con sus pruebas.
2. Un **validador distinto** repite las pruebas, busca errores y hace pruebas de mutación (cambia el código a propósito para
   comprobar que las pruebas lo detectan).
3. Las **cuatro comprobaciones obligatorias** de GitHub deben estar en verde para unir a `main`.
4. Un **auditor** revisa cada bloque como lo haría DATIC; sus hallazgos se vuelven tareas.
5. Los cambios de base se ejecutan **primero en la base de prueba** y después en producción, con lectura previa y
   verificación al final.
6. Todo queda en GitHub.

Además, el backend tiene candados automáticos: una prueba falla si alguien arma SQL con texto, si el cambio de identidad en
la base aparece fuera de su único lugar permitido, o si una ruta queda sin regla de permisos (se niega por defecto).

## 4. Cobertura: no medida

No hay medición de cobertura. Propuesta: `@vitest/coverage-v8` en la 3.0 y `pytest-cov` en el backend, primero como dato
informativo en la integración continua y luego con un umbral (instalar estas herramientas requiere la aprobación de la
responsable). El SQL se cubre con la prueba antes y después de cada script y con la matriz de permisos.

## 5. Integración continua (GitHub Actions)

### 5.1 Flujos

| Flujo                    | Cuándo corre                   | Qué hace                                                                                      |
| ------------------------ | ------------------------------ | --------------------------------------------------------------------------------------------- |
| Pruebas                  | Cada envío y solicitud de cambios | Formato, ESLint, pruebas en UTC y America/Bogota, base en PostgreSQL real                  |
| Frontend 3.0             | Cada envío y solicitud de cambios | Tipos, huella del esquema, pruebas y construcción en dos zonas horarias                    |
| Backend                  | Siempre (`backend-puerta`)     | ruff, mypy estricto, import-linter, pytest con PostgreSQL 17, contenedor sin privilegios e imagen en `ghcr.io` |
| Publicar en GitHub Pages | Solo a mano                    | Corre todas las pruebas y publica                                                             |
| Mantener activo          | Dos veces al día               | Evita que el proyecto gratuito de Supabase se pause                                           |
| Copia externa cifrada    | Lunes 7:00 a. m.               | Copia cifrada fuera de Supabase                                                               |

### 5.2 Comprobaciones obligatorias para unir a `main`

**`pruebas`**, **`frontend (UTC)`**, **`frontend (America/Bogota)`** y **`backend-puerta`**. Mientras dura el desarrollo no
se exige aprobación humana y los administradores pueden saltarse las reglas; se corrige al terminar.

## 6. Herramientas de calidad

Prettier y ESLint (con fronteras entre capas) en la 3.0; ruff, mypy estricto e import-linter en el backend; TypeScript en
modo estricto; huella del esquema de la base comparada en cada cambio.

## 8. Debilidades que deben volverse tareas

| Debilidad                                              | Gravedad                         | Propuesta                                         |
| ------------------------------------------------------ | -------------------------------- | ------------------------------------------------- |
| Cobertura no medida                                    | Media                            | Empezar informativa en CI                         |
| Sin recorrido automático de pantallas para la 3.0      | Media                            | Crear uno y llevarlo a CI                         |
| Revisión automática de dependencias en CI              | Media                            | Activarla y agregar `pip-audit` al backend        |
| Algunos flujos sin permisos mínimos ni acciones fijadas por huella | Media                | Igualarlos al flujo del backend                   |
| Protección de `main` sin aprobación humana             | Media (decidido así por ahora)   | Exigir aprobación al terminar el desarrollo       |

## 9. Por verificar

1. Regla de protección de `main` leída con una cuenta administradora.
2. Que la demo de la 3.0 aplique exactamente las mismas reglas que la base en todos los casos (se prueba por muestras).
