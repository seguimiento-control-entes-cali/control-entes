# Validación del PR #269 · documentos al día del 28-dic-2026

Validador distinto al implementador. Rama `docs/al-dia-28dic`, commit revisado ac4907d, comparado con `origin/main`
c48086d. Solo lectura de Supabase: ninguna. Lecturas públicas GET a Render y a la API pública de GitHub.

## Veredicto

**Validado con correcciones.** Las cifras nuevas del PR son correctas; faltaban hechos en la tabla §9 de la guía de
conexión y quedaban cifras de tablas y de la versión de FastAPI que contradecían la huella y el `uv.lock`. Las
correcciones van en el commit de esta validación.

## 1. Comprobaciones

| # | Qué | Cómo se comprobó | Resultado |
|---|---|---|---|
| 1 | 75 rutas y 93 operaciones | `git show origin/main:backend/openapi.json` contado con Node: 75 rutas, 93 operaciones (requerimientos 7, planes 39, sistema 11, cuentas 4, catálogos 10, actividad 6, cruces 4, directorio 3, auditoría 2, histórico 2, identidad 2, interruptor 1, `/salud` 1, `/salud/lista` 1). El `openapi.json` de la rama es idéntico al de main | Correcto |
| 2 | 61 scripts (01-64 sin 11, 35 y 59) | `ls supabase` con prefijo de dos cifras distinto de 00: 61 números; faltan 11, 35 y 59 | Correcto |
| 2b | Lo que no trae el instalador 00 | `scripts/generar-instalador.mjs:32`: `EXCLUIDOS` = 11, 15, 21, 25, 38, 42 y 57 | Correcto |
| 3 | Cifras de la huella | `supabase/huella_esquema.json`: 29 tablas, 3 vistas, 84 índices, 362 columnas, 70 funciones, 58 disparadores, 63 políticas, 131 restricciones, 72 permisos sobre tablas, 87 de ejecución | Correcto en `MODELO_DE_DATOS.md`; otros documentos seguían con 28/27 tablas (corregido, §2) |
| 4 | Ensayo de recuperación 13/13 | `docs/backend/ENSAYO_RECUPERACION.md:53` («13 de 13 … en cada uno»), `:67` (total 12 y 13 s), `:86` | Correcto («12-13 s de máquina» coincide) |
| 5 | Conexión y vuelta sola a Supabase | `frontend/src/datos/api/interruptor.ts:4-5` (sin respuesta, todo apagado), `:29-34` (grupo lectura = catálogos, auditoría, directorio, histórico, actividad, cruces), `:38` (60 s), `:40` (enfriamiento 5 min); `combinar.ts:1-9` (lectura se repite en Supabase; escritura sin respuesta no se repite), `:79-99` (registro en Salud del sistema); `configuracion.json:5` (`backendUrl`). GET 28-dic: `/api/v1/interruptor` → `{"grupos":{"lectura":"solo_lectura"}}`, `/salud` commit 7cb9b6f, `/salud/lista` base ok | Correcto. Cita `combinar.ts:76-97` del PR: la función va de :79 a :99 (diferencia menor, se deja) |
| 6 | Tabla §9 de `GUIA_CONEXION_PASO_A_PASO.md` | Contra el registro de la sesión de trabajo y la API de GitHub (ejecuciones de `publicar.yml`: #75 = run 52203303393 desde 25cb9dd; #76 = run 52222231158 desde 7cb9b6f, ambas success) | Pasos 4 (4:09 p. m., 15 columnas true), 5 (5:11 p. m.), 5.2 (6:12-6:32 p. m.) y 7 (9:44 p. m.) correctos. **Faltaban**: el número de ejecución #75 en el paso 6, y el script 62 (prueba y producción), el Manual Deploy de 7cb9b6f y la publicación #76. Agregados (fila 7.1). Ningún secreto en la tabla (sin contraseñas, cadenas de conexión ni claves) |
| 7 | Que nada contradiga | Búsqueda de cifras viejas en `docs/datic`, `docs/presentacion` y la guía | Corregido lo de §2; quedan pendientes en §3 |
| 8 | Marcas de conflicto | `git grep '^<<<<<<<\|^>>>>>>> \|^=======$'` en la rama: 0. En `origin/main`, `REGISTRO_AGENTES.md` tiene 1 marca (la limpia esta rama y también el PR #267) | Correcto |

Palabras vetadas en los entregables tocados («tiempo real», «PR #», otros proyectos): 0. `CLAUDE.md` aparece solo en
`docs/datic/demo/PREGUNTAS_PREVISTAS_DATIC.md`, guía interna de preparación que ya citaba así; se corrigieron dos números
de línea que no correspondían (`:432-440` → `:601`; `:604-608` → `:766-774`).

## 2. Correcciones hechas

- `docs/backend/GUIA_CONEXION_PASO_A_PASO.md` §9: ejecución #75 en el paso 6; fila 7.1 (script 62 en prueba y en
  producción, con la lectura previa de producción no hecha y la posterior sin cambios de datos; Manual Deploy 7cb9b6f;
  3.0 publicada desde 7cb9b6f, ejecución #76).
- `docs/backend/SCRIPT_62.md:7`: decía «sin ejecutar»; ahora dice dónde y con qué resultado se ejecutó.
- Tablas: 29 en el repositorio y 28 en producción (la huella cuenta 29, con `pm_motivos` del 60, ya en producción, y
  `pm_avisos` sin instalar a propósito) en `ARQUITECTURA.md:68`, `RESUMEN_EJECUTIVO.md:24`, `SEGURIDAD.md:37` y `:497`,
  `PRESENTACION_DATIC.md:143`, `ANEXO_EVIDENCIAS.md:1101`, `INSTALACION_Y_MIGRACION.md:377`,
  `pdf/GOBIERNO_Y_OPERACION.md:12` y `presentacion/CHULETA.md:19-20` (que además decía 27/26, 53 funciones y scripts 01-44).
- FastAPI 0.168.0 (`backend/uv.lock`, `name = "fastapi"`, `version = "0.168.0"`) en `PREGUNTAS_FRECUENTES_TI.md:30`,
  `ARQUITECTURA.md:77` y `PRESENTACION_DATIC.md:121` (decían 0.165).

## 3. Queda por hacer (no se corrigió aquí)

- `docs/datic/pdf/MODELO_DE_DATOS.md:67-68` y `§5` («Las 28 tablas»): el diagrama y la lista no traen `pm_motivos`;
  hay que redibujar al regenerar el PDF.
- `docs/datic/SEGURIDAD.md:13-18` y `pdf/SEGURIDAD.md:7`: resultado de una auditoría de configuración con cifras de su
  fecha (28 tablas, 75 políticas); se dejan como medición fechada; conviene repetirla.
- Documentos viejos con 26/27 tablas: `DOCUMENTO_DATIC.md:632`, `presentacion/EXPLICACION_SENCILLA.md:100` y `:194`.
- `docs/backend/SCRIPT_63.md:7` y `SCRIPT_64.md:6` dicen «sin ejecutar» (y el 64, «sin validar», aunque está unido):
  ejecución en Supabase **por verificar**.
- Código, fuera de este PR: `scripts/generar-instalador.mjs:34` sigue poniendo el 37 en `SIN_INSTALAR_EN_PRODUCCION`,
  aunque el 37 ya está en producción (afecta solo la simulación «como producción» de las pruebas).
- Fila 1 de la tabla §9 (cuota de Supabase): sin registro; queda «por anotar».

## 4. Pruebas

Ver la salida en el informe del validador (formato y `npm test` corridos en esta rama tras las correcciones).
