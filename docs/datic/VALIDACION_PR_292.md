# Validación del PR #292 · cambio de año (vigencia con que abren Tablero, Requerimientos y Reportes)

- Rama: `fix/vigencia-cambio-de-anio`, commit revisado `896c0ea` (3 commits sobre main `2188e82`).
- Validador: agente distinto del implementador (1-ene-2027), en su propia carpeta `pruebas-ramas/validar-292`.
- Veredicto: **VALIDADO CON CORRECCIONES** (una corrección de rendimiento, H-1, y pruebas nuevas).

## 1. Qué cambia el PR (leído en el diff)

- `frontend/src/features/requerimientos/comun.tsx`: `ProveedorVigencia` ya no abre con `anioActual()`; pide las listas
  por vigencia (`vigenciasAbiertos()`, el año en curso y los 5 anteriores, misma llave `['requerimientos', año]` que
  `useAbiertosTodasLasVigencias`) y fija UNA vez la vigencia inicial con `vigenciaPorDefecto` (la más reciente con
  datos; sin datos, el año en curso). Mientras decide, `useRequerimientosVivos` da `cargando`.
- `AvisoAnioNuevoSinDatos` (mismo archivo), puesto en `PantallaTablero.tsx` y `PantallaRequerimientos.tsx`: sale solo
  si la vigencia elegida es el año en curso, está vacía, no hay error y el año anterior tiene requerimientos.
- Pruebas: fecha fija en 9 archivos; dos casos de `Validacion250.test.tsx` cambiados; `VigenciaCambioDeAnio.test.tsx`
  nueva (5 casos). No toca `backend/`, ni el contrato, ni la paridad B-51, ni scripts SQL.

## 2. Hallazgos

### H-1 (media, CORREGIDO): el proveedor pedía las 6 listas en TODAS las pantallas y otra vez al volver a la ventana

`ProveedorVigencia` envuelve toda la aplicación (`Marco.tsx:132`), pero el selector de vigencia solo se muestra en
Tablero, Requerimientos y Reportes (`Marco.tsx:220`, `VISTAS_CON_VIGENCIA` en `dominio/requerimientos.ts:305`).
Con el PR tal cual, el Centro de mando, Planes, Directorio, etc. pedían las 6 listas de requerimientos al entrar y,
como las consultas quedaban observadas siempre (React Query vuelve a pedir al recuperar el foco de la ventana), otra vez
cada vez que la persona volvía a la ventana. Antes del PR, en el Centro de mando no se pedía ninguna (medido: 0
llamadas con el `comun.tsx` de main; 12 con el del PR tras entrar y volver una vez a la ventana). Con el grupo
«requerimientos» encendido en el servidor real, eso eran 6 GET /api/v1/requerimientos por foco y por persona, en
pantallas que no los usan.

Corrección (`comun.tsx:39-54`, `Marco.tsx:132`): `ProveedorVigencia` recibe `activa` (el Marco pasa
`VISTAS_CON_VIGENCIA.includes(vista)`) y las consultas llevan `enabled: activa && inicial === null && elegida === null`:
se piden solo en una pantalla con vigencia y solo hasta decidir. Después, cada pantalla sigue con sus propias consultas
como antes del PR. Prueba que falla sin la corrección: «fuera de Tablero, Requerimientos y Reportes no se piden las
listas…» en `src/app/Validacion292.test.tsx` (sin la corrección: `expected [2027, 2026, 2025, 2024, 2023, …(7)] to
deeply equal []`).

### H-2 (baja, sin cambio de código): `cargando` sin prueba durante la decisión

La mutación «quitar `decidiendo` de `cargando`» sobrevivía a las pruebas del PR: mientras la lista de 2026 tarda, la
pantalla mostraba un momento «0 de 0 requerimientos · vigencia 2027» y luego saltaba a 2026. El código del PR está
bien; faltaba la prueba. Agregada: «mientras se decide no se muestra la vigencia del año nuevo vacía» (2026 con 400 ms
de demora).

### H-3 (baja, refuerzo de prueba): `Validacion250` 1-ene-2027

El caso cambiado ya no comprobaba que los abiertos de 2026 estuvieran a la vista (antes se llegaba con «Ver vigencia
2026»). Se agregó que la tabla contenga radicados `2026EE…`. El otro caso (2 y 15 de enero) sigue cubriendo el botón
«Ver vigencia 2026» el 15-ene (cuando ya hay datos de 2027) y el caso `2026EE777001` en la tabla el 2-ene. Las dos
pruebas cambiadas no ocultan una regresión: reflejan la regla nueva (abrir en la vigencia más reciente con datos) y
la mutación M1 (volver a abrir en `anioActual()`) las hace fallar.

### H-4 (ajeno al PR, para revisar aparte): `npm audit` en rojo en GitHub

En el commit `896c0ea`, «npm audit (.)» y «npm audit (frontend)» terminaron en failure. Los `package-lock.json` del PR
son idénticos a los de main (comparados con `diff -q`), y en main `2188e82` esas comprobaciones salieron success el
30-dic-2026. `npm audit` local en `frontend/` hoy: 13 vulnerabilidades (11 moderadas, 2 altas), entre ellas `ws`
8.0.0-8.23.3 (GHSA-rx28-c24h-x234 y otras) y `terser` (GHSA-6jpm-p5cq-9q44), herramientas de desarrollo; raíz con
`--omit=dev`: 0. Son avisos publicados después del 30-dic, no un efecto del PR. Tarea aparte (actualizar dependencias
de desarrollo; instalar o subir librerías en el equipo pide el «sí» de Erika).

## 3. Casos revisados sin hallazgo (con prueba propia en `src/app/Validacion292.test.tsx`)

| Caso                                                               | Resultado                                                                                                                   |
| ------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| Falla la lista de un año viejo (2022)                              | decide igual y abre en 2026; no queda «cargando»                                                                            |
| Falla la lista de 2026                                             | abre en 2025 (la más reciente que respondió con datos)                                                                      |
| Vigencia elegida a mano, ir a Tablero y volver                     | se conserva 2025; no se reinicia                                                                                            |
| Enlace de la dependencia 21 sin nada de 2026 y con un caso de 2024 | abre en 2024 (solo cuenta lo que ve por RLS)                                                                                |
| Cambio de persona en la misma pestaña (enlace → admin)             | se decide de nuevo (Marco con `key={perfil.id}`, `App.tsx:209`, y caché borrada al salir, `App.tsx:44`): admin abre en 2026 |
| Lista de 2026 lenta                                                | no muestra 2027 vacío mientras decide                                                                                       |

Vuelta sola a Supabase cuando falla el backend: la decide `datos.requerimientos.lista` por dentro (capa de datos); para
el proveedor es una petición que termina bien o con error, y los dos casos de error de arriba muestran que la decisión
no se queda colgada (con el reintento por defecto de React Query, el peor caso es esperar los reintentos de una lista
que falla, unos segundos; luego se decide con las que respondieron).

## 4. Mutaciones (pruebas: VigenciaCambioDeAnio, Validacion292 y Validacion250, TZ=UTC)

| #   | Mutación en `comun.tsx`                                | Resultado                                                              |
| --- | ------------------------------------------------------ | ---------------------------------------------------------------------- |
| M1  | abrir en `anioActual()` en vez de `vigenciaPorDefecto` | detectada (8 fallan)                                                   |
| M2  | aviso sin la condición «año en curso»                  | detectada (1)                                                          |
| M3  | año anterior = vigencia − 2                            | detectada (3)                                                          |
| M4  | aviso sin comprobar datos del año anterior             | detectada (1)                                                          |
| M5  | `cargando` sin `decidiendo`                            | sobrevivía con las pruebas del PR; detectada con la prueba nueva (H-2) |
| M6  | decidir sin esperar las listas                         | detectada (8)                                                          |
| M7  | listas siempre activas (`enabled: true`)               | detectada (1, prueba de H-1)                                           |
| M8  | aviso aunque la vigencia tenga datos                   | detectada (1)                                                          |
| M9  | la elección manual no manda (`inicial ?? elegida`)     | detectada (6)                                                          |

Archivo restaurado después de cada mutación (`git diff` solo con la corrección).

## 5. Ejecuciones

- `frontend`: `TZ=UTC npm run verificar` → tipos de la base al día, huella al día, Prettier, tsc, ESLint, **149
  archivos, 987 pruebas pasadas**, build; salida 0. `TZ=America/Bogota npm run verificar` → igual, 149/987, salida 0.
  (Con la corrección H-1 y las pruebas nuevas; el refuerzo H-3 se agregó después y se corrió aparte: 3 archivos, 17
  pruebas, en UTC y en Bogotá.)
- Raíz: `npm run formato:revisar` salida 0, `npm run lint` salida 0, `npm test` salida 0 («Todas las pruebas pasaron en UTC y America/Bogota»; las pruebas que necesitan PGlite se omitieron porque no está CE_PGLITE en este equipo).
- GitHub en `896c0ea`: 16 comprobaciones; pruebas, frontend (UTC), frontend (America/Bogota), backend-puerta, gitleaks,
  Trivy y pip-audit success; npm audit (.) y (frontend) failure (H-4); contenedor, calidad y publicar skipped.
