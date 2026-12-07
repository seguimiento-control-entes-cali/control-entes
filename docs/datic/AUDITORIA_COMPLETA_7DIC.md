# Auditoría completa del repositorio · 7-dic-2026

Mirada de un ingeniero de DATIC que recibe aplicaciones. **Solo lectura:** no se cambió código, scripts,
configuración ni Supabase. Base revisada: `origin/main` **cb15971** («Matriz de permisos por rol y módulo…», 7-dic-2026
00:55). Ramas abiertas del backend leídas sin unir: `feat/backend-b24-27` (b7e5132, PR #100) y `feat/backend-b30-31`
(8795ce5, PR #103). La rama `feat/backend-b32-33` existe solo en la carpeta local (apunta a 8795ce5, sin subir a GitHub).

**Capas evaluadas** (cada fila dice a cuál se refiere):

- **[2.6.2]** la app vieja: `src/` unida en un solo `index.html` (PWA).
- **[3.0]** la app nueva: `frontend/` (React + TypeScript), publicada en `/v3/`, conectada a Supabase directo.
- **[Backend]** `backend/` (FastAPI). **Aún no conectado a ninguna app**; en `main` solo tiene `GET /salud`.
- **[BD]** Supabase/PostgreSQL: scripts `supabase/01` a `41` (sin 11 ni 35 en el repositorio).

**Estados:** Completo · Parcial · Falta · **Por verificar** (cuando no se pudo comprobar con un archivo o un comando en esta
tarea). Las fuentes van como `archivo:línea`. Lo que no está en el repositorio (panel de Supabase, ajustes de GitHub) no
se afirma: queda «por verificar».

Esta auditoría **no repite** la ronda 1 del auditor DATIC (`docs/backend/AUDITORIA_DATIC.md`, hallazgos AD-1 a AD-26 y
F-1 a F-8): la usa como punto de partida, comprueba si cada hallazgo sigue vigente en cb15971 y agrega lo que pide este
encargo (13 puntos).

---

## 1. Estructura

| Elemento | Estado | Qué hay que hacer | Evidencia |
|---|---|---|---|
| Separación frontend / backend | **Completo** | Nada. | Carpetas raíz `frontend/`, `backend/`, `supabase/`, `src/` (`git ls-tree origin/main`); `README.md:55-56` las describe. |
| Organización por módulos [3.0] | **Completo** | Nada. | `frontend/src/features/` con 17 módulos (actividad, auditoria, catalogos, … planes, requerimientos, sesion); fronteras vigiladas por `eslint-plugin-boundaries` (`frontend/package.json`, devDependencies) y la prueba `frontend/pruebas/fronteras.test.ts`. |
| Organización por módulos [Backend] | **Parcial** | Unir los PR #100 (identidad, auditoría) y #103 (catálogos, directorio) cuando estén validados; faltan historico, actividad, cruces, archivo, requerimientos, planes, sistema/cuentas (B-32 a B-37). | En `main`, `backend/src/control_entes/modules/` solo tiene `__init__.py` (listado del árbol); en la rama `feat/backend-b30-31` hay `auditoria`, `catalogos`, `directorio`, `identidad`; `docs/backend/PLAN_CONSTRUCCION.md:81-84` y `:277-285` en `[ ]`. |
| Capas (controller / service / repository) [Backend] | **Completo (en diseño y candados) · Parcial (en código)** | Seguir el mismo patrón en cada módulo nuevo. | Contratos de import-linter: `backend/pyproject.toml:79-106` («api > aplicacion \| infraestructura > dominio»; dominio no conoce web ni base). En la rama b30-31 cada módulo trae `api/rutas.py` (controlador), `aplicacion/casos.py` (servicio), `infraestructura/repositorio_bd.py` (repositorio), `dominio/modelos.py`. |
| Capas [3.0] | **Completo** | Nada. | `frontend/src/` separa `features/` (pantallas), `dominio/`, `datos/contratos` (interfaces de repositorio), `datos/supabase` y `datos/demo` (implementaciones). |
| Capas [2.6.2] | **Parcial (aceptado)** | No invertir: la 2.6.2 se retira (no tiene módulos ES). | 22 archivos `src/js/NN-*.js` que comparten un solo ámbito (CLAUDE.md, «Qué es la aplicación»); capa de datos aparte en `src/js/04-capa-de-datos.js`. |
| Tipos compartidos | **Parcial** | Generar los modelos del backend (o validar su forma) a partir de `frontend/src/datos/contratos/index.ts` o del `openapi.json`, para que front y back no se separen. | [3.0] tipos de la base generados y revisados en CI: `frontend/package.json` scripts `tipos:bd` / `tipos:bd:revisar`, archivo `frontend/src/datos/supabase/tipos.generados.ts`. [Backend] solo se comparten los códigos de error (prueba B-04: `PLAN_CONSTRUCCION.md:55`). No hay un paquete de tipos común. |
| `.env.example` | **Completo** | Al conectar la base (bloque B), agregar las variables de conexión. | `backend/.env.example` (`CE_ENTORNO`, `CE_ORIGENES_PERMITIDOS`) y `frontend/.env.example` (`VITE_VARIANTE`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`). La 2.6.2 usa `configuracion.json` (solo clave pública). |
| README | **Completo** | Mantenerlo al día. | `README.md` (105 líneas, actualizado 5-dic), `backend/README.md`, `frontend/README.md`, `docs/README.md` (índice), `scripts/README.md`, `supabase/functions/README.md`, `tests/README.md`. |
| Orden del repositorio | **Parcial** | Fijar versiones de `etl/requirements.txt` o retirarlo en F8 (AD-26, abierto). Subir a GitHub la rama local `feat/backend-b32-33` (regla «Nada se pierde»). | `AUDITORIA_DATIC.md:96`; `git branch --list "*b32*"` muestra la rama local sin `origin/feat/backend-b32-33`. |

## 2. Base de datos

| Elemento | Estado | Qué hay que hacer | Evidencia |
|---|---|---|---|
| Migraciones versionadas | **Completo** | Nada (aprovechar para documentar a DATIC el método). | Scripts numerados `supabase/01` a `41` idempotentes, con verificación al final; instalador generado `supabase/00_instalar_todo.sql` (`scripts/generar-instalador.mjs`, prueba `tests/instalador.test.cjs`); huella del esquema `supabase/huella_esquema.json` revisada en CI (`frontend/package.json`, `bd:huella:revisar`); guiones de vuelta atrás `supabase/consultas/deshacer_28.sql`, `deshacer_39.sql`, `deshacer_40.sql`. No se usa el formato de migraciones de la CLI de Supabase (decisión de diseño, no defecto). |
| Seeds (datos iniciales y ficticios) | **Completo** | Nada. | `supabase/02_seed.sql` (catálogos de entes y dependencias); `tests/sql/datos_ficticios_respaldo.sql`; `datos/demo/` (datos ficticios de la demo). |
| Llaves foráneas | **Parcial** | Decidir P23 (llaves de `created_by`, `accesos.user_id`, etc. hacia `profiles`). | `requerimientos` con `references` a `entes` y `dependencias` (`supabase/01_schema.sql:92-93`); llaves de id en histórico, directorio y notificaciones (scripts 32 y 33, en producción según CLAUDE.md); prueba `tests/llaves-foraneas.test.mjs`. Pendiente P23 «Pendiente de decisión» (`docs/LEY_1581_README.md:213`). |
| Índices | **Completo (por verificar el rendimiento)** | Medirlos con la prueba de carga (B-44 / P28). | 34 `create index` en los scripts 01-41 (conteo con grep) más los índices de llaves del script 34 (55→73 en producción, CLAUDE.md); `tests/medir-p20-p22.test.mjs`. |
| Campos de auditoría en cada fila (creado_por, fecha_creacion, modificado_por, fecha_modificacion) | **Parcial** | Si DATIC lo exige, agregar `updated_at`/`updated_by` en `requerimientos` y planes con un script nuevo; hoy esa información está en `audit_log` (más completa, pero exige consultar la bitácora). | `requerimientos` tiene `created_by` y `created_at` pero **no** `updated_by`/`updated_at` (`01_schema.sql:89-104`); `profiles` solo `created_at` (`01_schema.sql:45-53`); `directorio` sí tiene `updated_by` (`00_instalar_todo.sql:551`). Cada cambio queda en `audit_log` con usuario, fecha y «de → a» (`01_schema.sql:153-164`, `:197-205`). |
| Borrado lógico | **Parcial (por diseño)** | Documentar a DATIC la regla: requerimientos no se borran; planes van a papelera restaurable desde la bitácora; documentos con `eliminado_at`. Definir con la TRD cuándo se borra de verdad (P11). | `requerimientos`: no existe política `for delete` (solo `req_read`, `req_ins`, `req_upd`, `01_schema.sql:354-362`): nadie la borra por la API. `archivo_documentos.eliminado_at`/`eliminado_por` (`00_instalar_todo.sql:2100-2101`); papelera y `pm_restaurar` (`00_instalar_todo.sql:2165-2259`). Planes, hallazgos y acciones sí tienen borrado físico (`28_planes_quien_hace_que.sql:214,236,258`), recuperable desde `audit_log`. |
| Copias de seguridad automáticas | **Completo (copia) · Falta (simulacro periódico y RTO)** | Acordar RTO con DATIC; simulacro de restauración programado (p. ej. trimestral); cifrar las copias de Supabase (P27). | Diaria: `supabase/38_respaldo_diario.sql`, `CONSERVAR = 14` (`supabase/functions/respaldo/index.ts:40`); externa semanal cifrada `.github/workflows/copia-externa.yml:15-18`; restauración `scripts/restaurar-respaldo.mjs` (probada una vez en `control-entes-prueba` el 7-nov, CLAUDE.md bloqueo 4). RPO de 1 día escrito (`docs/RESPALDOS.md:63`); RTO y simulacro «pendientes» (`RESPALDOS.md:64`). |
| Paridad repositorio ↔ producción | **Por verificar** | Nueva comparación de huellas de funciones (solo lectura) antes del bloque C (AD-15). | P-16: 5 funciones distintas (`docs/backend/PREGUNTAS_ABIERTAS.md:23`); los scripts 39/40 ajustaron `pm_revisar_avance` (commits a9731a9, d2f27b8). No se halló una comparación completa posterior. |
| RLS en todas las tablas | **Completo** | Nada. | Las 27 tablas `create table` de los scripts 01-41 tienen su `enable row level security` (recorrido con grep: 0 tablas sin RLS); 158 `create policy`. |
