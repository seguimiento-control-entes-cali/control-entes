# Validación del PR #273 · Documentos para DATIC al día (28-dic-2026, noche)

Validador distinto del implementador. Rama `docs/al-dia-28dic-noche`, revisada desde `ab22bd6` (worktree aparte
`pruebas-ramas/validar-273`). Base: `origin/main` `be6c519`.

**Veredicto: aprobado con correcciones** (las correcciones están en esta misma rama; ver §4).

## 1. Cifras contra el código (comandos propios)

| Cifra que dicen los documentos | Comando | Salida | ¿Coincide? |
|---|---|---|---|
| 75 rutas y 93 operaciones | `node` sobre `backend/openapi.json` (claves de `paths`; métodos get/post/put/patch/delete) | `rutas 75 ops 93` | Sí |
| 61 scripts numerados, 01 a 64, sin 11, 35 ni 59 | `ls supabase/ \| grep -E '^[0-9]{2}_'` (sin el 00) | 61 números; faltan 11, 35 y 59 | Sí |
| 11 módulos del backend | `ls backend/src/control_entes/modules/` | actividad, auditoria, catalogos, cruces, cuentas, directorio, historico, identidad, planes, requerimientos, sistema | Sí |
| 29 tablas, 84 índices, 362 columnas, 70 funciones, 63 políticas, 58 disparadores, 131 restricciones, 72/87 permisos | `node` sobre `supabase/huella_esquema.json` (largo de cada lista) | 29, 84, 362, 70, 63, 58, 131, 72, 87 (y 3 vistas) | Sí |
| 41 `security definer`, todas con `search_path` | filtro `seguridad_definidor` y `configuracion` | `secdef 41 sin sp 0` | Sí |
| 29 llaves primarias y 33 foráneas; `descargas` y `pm_motivos` sin foráneas | filtro de `restricciones` | `pk 29 fk 33`; `descargas fk false pm_motivos fk false` | Sí |
| 25 disparadores de auditoría; tabla de tipos (25+2+10+3+10+3+2+3 = 58) | clasificación de los 58 disparadores por función | 25 con `audit_trigger()`; los 33 restantes caen en los tipos de `pdf/MODELO_DE_DATOS.md` §6 | Sí |
| Columnas de 60, 62 y 63; política de `pm_motivos` (admin, alcalde, Control Interno) | `grep` en `supabase/60_*.sql:9-10, 170-176`, `62_*.sql:88-91`, `63_*.sql:89-92` | coinciden | Sí |
| Tres formatos del radicado (61) | `supabase/61_*.sql:13-15` | `2026EE004812`, `E-2026-123456`, 16 dígitos | Sí |
| Instalador: excluidos 11, 15, 21, 25, 38, 42, 57; `--como-produccion` sin el 24 y con el 37 | `scripts/generar-instalador.mjs:9-16, 34-38` | coinciden; `ANEXO_EVIDENCIAS` cita bien `:9-16, 35-38` | Sí |
| Servidor real en `be6c519` con lectura y requerimientos completos | `curl` de solo lectura, 29-dic 01:42 UTC (8:42 p. m. de Colombia) | `/salud` commit `be6c5192…`; `/salud/lista` `{"estado":"lista","base":"ok"}`; interruptor `{"grupos":{"lectura":"completo","requerimientos":"completo"}}` | Sí |
| 3.0 publicada desde `be6c519` | API pública de GitHub, flujo `publicar.yml` | ejecución #77, run 52408641604, `be6c519`, success, 23:29 UTC (6:29 p. m.) | Sí |
| Modos `completo` / `solo_lectura` y módulos de cada grupo | `frontend/src/datos/api/interruptor.ts:10-34` | coinciden con lo que dicen ARQUITECTURA y PREGUNTAS_PREVISTAS | Sí |

## 2. Bitácora en los entregables

`grep` de `CLAUDE.md`, `PR #número` y «corregido el» en `docs/datic/pdf/*.md` y en los `docs/datic/*.md` del expediente
(RESUMEN_EJECUTIVO, ARQUITECTURA, LIMITACIONES, PRESENTACION, PREGUNTAS_FRECUENTES_TI, INSTALACION, GOBIERNO, ANEXO): **0** en
todos. Solo `docs/datic/DOCUMENTO_DATIC.md` tiene 25 `CLAUDE.md`, 11 `PR #` y 7 «corregido el», todos anteriores a este PR; el
propio documento dice ser histórico y no formar parte del PDF (`DOCUMENTO_DATIC.md:3-4`). Observación: el PR le cambió además
celdas del cuerpo (tablas y scripts) aunque su aviso dice «se conserva como historia; no se actualiza» (`:8`); los valores
nuevos son correctos, y el aviso de «Cifras vigentes» de las líneas 13-17 ya bastaba. No se revierte.

Las fechas que quedan en los entregables son de corte («Estado al 28 de diciembre», «al 27-dic-2026: 551 filas»), no de
corrección.

## 3. Hallazgos

| # | Gravedad | Dónde | Qué | Estado |
|---|---|---|---|---|
| V-1 | Media | `docs/backend/GUIA_CONEXION_PASO_A_PASO.md` §9, filas 7.2 y 8 | «Quién» y la hora decían «por verificar». Con las capturas de Erika revisadas por Claude: 63 y 64 en prueba 5:39-5:44 p. m. y en producción 5:48-6:02 p. m.; Manual Deploy a `be6c519` Live 6:06 p. m.; `CE_GRUPOS_API` cambiada ~7:13 p. m. y aplicada por un Manual Deploy a las 7:28 p. m. (dep-dcpfteei0phs73cqunh0); interruptor encendido 7:29:22 p. m.; registro de Render 7:54 p. m. con `GET /api/v1/requerimientos?vigencia=2021..2026`, admin, 200, 50-108 ms. Faltaba también la ejecución #77 de la 3.0 | Corregido |
| V-2 | Media | GUIA §9 fila 7.2; `docs/backend/SCRIPT_63.md:7-9`; `SCRIPT_64.md:6-8` | «Producción después: 204 requerimientos, auditoría 551, 0 eslabones rotos» sin fuente: no está en las capturas que recibió este validador; 551 es la cifra verificada tras el 62 (lectura posterior del 27-dic). Con el grupo lectura en uso la auditoría puede haber crecido | Marcado «por verificar»; completado después por Claude con la captura de la lectura previa del 64 en producción (6:01 p. m.: 204, 551, 0) |
| V-3 | Alta | `docs/datic/SEGURIDAD.md:20` | Decía «El rol `ce_app` (script 37) **no existe** en producción»: falso desde el 27-dic (GUIA §9 pasos 4 y 5.2) | Corregido |
| V-4 | Alta | `docs/datic/MODELO_DE_DATOS.md:1582` | Tabla de diferencias: «Script 37 … **No ejecutado**: el rol `ce_app` no existe en producción»: falso | Corregido |
| V-5 | Baja | `docs/datic/ANEXO_EVIDENCIAS.md:1250` | L-13 seguía «(grupo «lectura» en solo lectura)» | Corregido |
| V-6 | Baja | `docs/datic/pdf/SEGURIDAD.md:151` | «al 28-dic-2026: 551 filas»: la cifra verificada es del 27-dic | Cambiado a «al 27-dic-2026» |
| V-7 | Baja | `docs/datic/LIMITACIONES_Y_PENDIENTES.md` L-13 | La lista de los «11 módulos» juntaba «actividad y cruces» y daba 10 nombres | Corregido («actividad, cruces») |
| V-8 | Observación | GUIA §3, rutina paso 3 | El cambio de `CE_GRUPOS_API` de las 7:13 p. m. no quedó aplicado hasta el Manual Deploy de las 7:28 p. m. La causa no la sé (por verificar en *Events* de Render si se usó «Save» sin desplegar); conviene que la rutina diga comprobar el interruptor y, si no cambió, hacer *Manual Deploy* | Sin cambiar (anotado en la fila 8) |
| V-9 | Observación | `docs/presentacion/GUION_PRESENTACION.md:307` | Guion del 11-dic: «Hoy no está conectado». Es el guion de una cita ya hecha; falso si se reutiliza | Sin cambiar (fuera del PR) |
| V-10 | Observación | `docs/datic/SEGURIDAD.md:13-18`, `docs/datic/MODELO_DE_DATOS.md:42` (versiones largas) | Siguen con cifras de un corte anterior (28 tablas, 75 políticas, 55 disparadores). No van en el PDF; la versión del PDF (`pdf/`) sí está al día | Sin cambiar |
| V-11 | Observación | `docs/datic/PREGUNTAS_FRECUENTES_TI.md:132` | «550 filas» con su fuente (`EJECUCION_GESTION_CUENTAS_PR_240.md`); cierto en su fecha, hoy 551 | Sin cambiar |
| V-12 | Observación | `docs/datic/pdf/MODELO_DE_DATOS.md` §2.1 (62) | Corrige siete datos (`supabase/62_corregir_requerimiento.sql:9-17`); la decisión del 27-dic nombraba también el «tipo». El documento describe bien el código; la diferencia con la decisión es del script, no del documento | Sin cambiar |

## 4. Correcciones hechas en la rama

Archivos: `docs/backend/GUIA_CONEXION_PASO_A_PASO.md`, `docs/backend/SCRIPT_63.md`, `docs/backend/SCRIPT_64.md`,
`docs/datic/SEGURIDAD.md`, `docs/datic/MODELO_DE_DATOS.md`, `docs/datic/ANEXO_EVIDENCIAS.md`, `docs/datic/pdf/SEGURIDAD.md`,
`docs/datic/LIMITACIONES_Y_PENDIENTES.md`, `docs/datic/REGISTRO_AGENTES.md` (fila del validador) y este informe. El PDF no
se regeneró (fuera del encargo).

## 5. Pruebas

Ejecutadas en el worktree `pruebas-ramas/validar-273` tras `npm ci`:

- `npm run formato:revisar`: «All matched files use Prettier code style!»
- `npm run lint`: construye `build/lint/index.html` y ESLint termina sin errores ni avisos.
- `npm test` (UTC y America/Bogota, sin PGlite en el equipo: las pruebas de PostgreSQL salen «OMITIDA»): terminó con
  «1 prueba(s) fallaron»: `dependencia-y-funciones-55.test.mjs con TZ=UTC`, por «FATAL ERROR: … JavaScript heap out of
  memory» (el portátil tiene poca memoria libre), no por una afirmación. Repetida sola: `TZ=UTC` y `TZ=America/Bogota`,
  salida 0. En America/Bogota la batería completa no tuvo fallas. El PR no toca código: solo comentarios de
  `scripts/generar-instalador.mjs`; `node scripts/generar-instalador.mjs --revisar` → «supabase/00_instalar_todo.sql está
  al día»; «OK: 73 verificaciones del instalador completo» en las dos zonas.
