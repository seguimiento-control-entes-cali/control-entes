# Calidad y pruebas · Control de Entes

Expediente técnico para DATIC · Estado al 29 de diciembre de 2026. Qué pruebas automáticas existen, cuántas son, cómo se
controla cada cambio. El detalle archivo por archivo está en `docs/datic/CALIDAD_Y_PRUEBAS.md` del repositorio.

## 1. Resumen

| Capa                            | Herramienta                          | Cantidad y resultado                                                                    | Corre en GitHub              |
| ------------------------------- | ------------------------------------ | --------------------------------------------------------------------------------------- | ---------------------------- |
| Base de datos, reglas y scripts | Node y **PostgreSQL real** (PGlite)  | 69 archivos de prueba, cada uno con sus verificaciones; en verde                        | Sí, en cada cambio           |
| App 3.0 (`frontend/`)           | Vitest                               | **948 pruebas** en 144 archivos; en verde en UTC y America/Bogota                       | Sí, en cada cambio           |
| Backend (`backend/`)            | pytest con PostgreSQL 17 real        | **4.520 pruebas** (6 omitidas y 9 fallos esperados marcados); en verde                                                             | Sí, cuando cambia el backend |
| Prueba de carga                 | Generador de carga en GitHub Actions | 80, 150 y 240 usuarios cumplen con los datos de hoy y 240 con 10 veces más; con 100 veces más y a 5 años, el histórico completo es el punto débil (detalle en el resumen ejecutivo) | A pedido                     |

- **Lo más fuerte:** las reglas de permisos se prueban en PostgreSQL real, **rol por rol**, en cada cambio, y cada script de
  base que cambia permisos trae una prueba que **falla sin la corrección**.

## 2. Cómo se controla cada cambio

1. Un agente implementador hace el cambio en una **rama**, con sus pruebas.
2. Un **validador distinto** repite las pruebas, busca errores y hace pruebas de mutación (cambia el código a propósito para
   comprobar que las pruebas lo detectan).
3. Las **cuatro comprobaciones obligatorias** de GitHub deben estar en verde para unir a `main`.
4. Un **auditor** revisa cada bloque; sus hallazgos se vuelven tareas.
5. Los cambios de base se ejecutan **primero en la base de prueba** y después en producción, con lectura previa y
   verificación al final.
6. Todo queda en GitHub.

Además, el backend tiene candados automáticos: una prueba falla si alguien arma SQL con texto, si el cambio de identidad en
la base aparece fuera de su único lugar permitido, o si una ruta queda sin regla de permisos (se niega por defecto).

## 3. Integración continua (GitHub Actions)

### 3.1 Flujos

| Flujo                    | Cuándo corre                      | Qué hace                                                                                                       |
| ------------------------ | --------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Pruebas                  | Cada envío y solicitud de cambios | Formato, ESLint, pruebas en UTC y America/Bogota, base en PostgreSQL real                                      |
| Frontend 3.0             | Cada envío y solicitud de cambios | Tipos, huella del esquema, pruebas y construcción en dos zonas horarias                                        |
| Backend                  | Siempre (`backend-puerta`)        | ruff, mypy estricto, import-linter, pytest con PostgreSQL 17, contenedor sin privilegios e imagen en `ghcr.io` |
| Publicar en GitHub Pages | A pedido                          | Corre todas las pruebas y publica                                                                              |
| Mantener activo          | Dos veces al día                  | Evita que el proyecto gratuito de Supabase se pause                                                            |
| Copia externa cifrada | Lunes 7:00 a. m. | Copia cifrada fuera de Supabase |
| Secretos | Cada envío, cada solicitud de cambios y cada lunes | gitleaks sobre todo el historial: ningún secreto entra al repositorio |
| Vulnerabilidades | Cada envío a `main`, cada solicitud de cambios y cada lunes | `npm audit`, `pip-audit` y Trivy (repositorio e imagen del backend) |
| Backend · paridad de caminos | Cuando cambia el backend, la base o la capa de datos | Compara la 3.0 directa a Supabase con la 3.0 por el backend: respuesta, rechazos, filas y auditoría |
| Backend · prueba real y prueba de carga | A pedido | Conexión a la base de prueba y medición con 80, 150 y 240 usuarios |
| Pruebas de la app real (E2E) | A pedido | Robot que recorre la 3.0 real con cuentas ficticias, contra la base de prueba o contra una Supabase encendida dentro de GitHub Actions |
| Ensayo de recuperación | A pedido | Restaura una copia en otro servidor con datos ficticios y comprueba el resultado |
| Render al día | Todos los días, 7:00 a. m. | Avisa si el servidor de Render quedó atrás del último `main` en verde |

### 3.2 Comprobaciones obligatorias para unir a `main`

**`pruebas`**, **`frontend (UTC)`**, **`frontend (America/Bogota)`** y **`backend-puerta`**.

## 4. Herramientas de calidad

Prettier y ESLint (con fronteras entre capas) en la 3.0; ruff, mypy estricto e import-linter en el backend; TypeScript en
modo estricto; huella del esquema de la base comparada en cada cambio.
