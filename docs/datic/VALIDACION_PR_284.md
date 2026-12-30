# Validación del PR #284 · expediente DATIC al 29-dic-2026

Validador distinto del editor. Rama `docs/pdf-al-dia-29dic`, commit revisado `529450a` (base `main` `d6d7941`). Alcance:
capítulos `docs/datic/pdf/*.md` y el PDF `docs/datic/Control de Entes - Documentacion tecnica para DATIC.pdf`.
Sin tocar Supabase ni Render.

## 1. Veredicto

**VALIDADO CON CORRECCIONES.** Las cifras nuevas del editor son correctas frente al repositorio. Quedaban cifras viejas en
capítulos que el editor no tocó (resumen de pruebas, versiones y el capítulo de calidad completo con fecha del
16-dic); se corrigieron y el PDF se regeneró.

## 2. Cifras comprobadas con comandos propios

| Cifra del expediente | Fuente y comando | Resultado |
| --- | --- | --- |
| 66 scripts, 01 a 69, sin 11, 35 ni 59 | `ls supabase/[0-9][0-9]_*.sql` (67 archivos con el 00) | Correcta |
| 76 rutas y 94 operaciones | `backend/openapi.json`, `paths` y métodos get/post/put/patch/delete | 76 y 94: correcta |
| 30 tablas en el repositorio (29 en producción, sin `pm_avisos`), todas con RLS | `supabase/huella_esquema.json` → `tablas` | 30, todas `rls: true`: correcta |
| 375 columnas, 138 restricciones, 89 índices, 59 disparadores, 64 políticas, 73/87 permisos | huella: largo de cada lista | Correctas |
| 30 llaves primarias y 35 foráneas | huella → `restricciones` con `PRIMARY KEY` / `FOREIGN KEY` | 30 y 35: correcta |
| 26 de 59 disparadores de auditoría, en 25 tablas (24 en producción) | huella → disparadores con `audit_trigger()` | 26 disparadores en 25 tablas, incluidas `pm_avisos` y `req_avisos`: correcta |
| Diagrama: 28 tablas + `auth_users`, 35 asociaciones | bloques `mermaid` de `MODELO_DE_DATOS.md` | 29 clases y 35 relaciones en cada bloque; `config` 1+18, `requerimientos` 3+22 y `req_avisos` 3+5 columnas, iguales a la huella |
| Política de `req_avisos`: la leen admin y Control Interno | huella → `req_avisos_leer` | Correcta |
| Aviso a la dependencia con copia a los Super administradores; copia aparte a Control Interno; secretos `RESUMEN_CLAVE`, `SMTP_USER`, `SMTP_PASS`, `SITIO_URL` | `supabase/functions/avisos-requerimientos/index.ts:4-7`, `:66-69`, `:117`, `:144-145` | Correcta |
| Tarea a las 8:00 a. m., lunes a viernes, creada apagada | `supabase/67_programar_avisos_requerimientos.sql:47-50` (`0 13 * * 1-5`, `active := false`) | Correcta (encendida en producción: hecho confirmado por el coordinador) |
| Vencidos «del mes» en la copia | `supabase/functions/avisos-requerimientos/reglas.js:20-23`, `:98-104` | Correcta; precisión: desde el menor entre el día 1 del mes y hoy menos 7 días |
| Rendimiento (hoy, ×10, ×100, 5 años) | `docs/backend/PRUEBA_CARGA_B44.md` §8.2c, §8.2d y tabla de §12.1 (líneas 610-617) | Correctas salvo «menor de 0,42 s»: la fuente dice «< 0,41 s» (corregido) |
| Cuota L-64: 5,288 GB (106 %), producción 0,07 GB, ciclo 25-nov a 25-dic | `docs/datic/LIMITACIONES_Y_PENDIENTES.md:70` | Correcta |
| Pruebas de carga y robot contra la base de prueba detenidos | API de GitHub, estado de flujos: `backend-carga.yml` y `e2e-app-real.yml` `disabled_manually` | Correcta |

## 3. Correcciones del validador

| Capítulo | Antes | Después | Fuente |
| --- | --- | --- | --- |
| `RESUMEN_EJECUTIVO.md` | 4.049 pruebas del backend y 629 de la 3.0 | 4.520 y 948 | Registros de GitHub Actions de `main` `d6d7941`: Backend `52641832262` «4520 passed, 6 skipped, 9 xfailed» en las dos zonas; Frontend 3.0 `52641831954` «Test Files 144 passed», «Tests 948 passed» en las dos zonas |
| `RESUMEN_EJECUTIVO.md` | ×100: 12 de 13 pantallas con p95 menor de 0,42 s | menor de 0,41 s | `PRUEBA_CARGA_B44.md` §8.2c |
| `ARQUITECTURA.md` §2 | Vite 6.4.5; FastAPI 0.165.0; ruff 0.17.6 | 6.4.6; 0.168.0; 0.17.7 | `frontend/package.json:49`; `backend/uv.lock` (versiones resueltas) |
| `ARQUITECTURA.md` §2.4 | Faltaban 5 flujos | Se agregan `e2e-app-real`, `e2e-app-real-local`, `ensayo-recuperacion`, `paquete-entrega` y `render-al-dia` | `.github/workflows/` (disparadores leídos en cada archivo) |
| `FUNCIONALIDADES.md` §3.4 | Histórico: «vigencias 2024 a 2026» (años fijos, ya no es así) | Todas las vigencias de los Excel cargados más el año en curso | `frontend/src/dominio/vigencias.ts:1-24` |
| `CALIDAD_Y_PRUEBAS.md` | Estado al 16-dic; 43 archivos; 629 pruebas en 114 archivos; 4.049 pruebas; carga solo hasta ×10; sin robot, ensayo de recuperación ni Render al día | Estado al 29-dic; 69 archivos (`tests/ejecutar-pruebas.cjs`: 22 + 47); 948 en 144 archivos; 4.520 (6 omitidas, 9 fallos esperados); carga con ×100 y 5 años; 3 flujos nuevos | Mismos registros de GitHub Actions; `tests/ejecutar-pruebas.cjs`; flujos |

Revisado sin cambios: SEGURIDAD (30 tablas, 77 políticas, 25 tablas con auditoría, más de 600 filas y 0 eslabones
rotos), GOBIERNO (29 tablas en producción), INSTALACION (4 funciones; la columna «Apagada» de §3.5 es la verificación
JWT del panel, no el estado del aviso), MODELO_DE_DATOS. Sin texto viejo contradictorio: 0 apariciones en los capítulos
de «61 scripts», «01-64», «75 rutas», «93 operaciones», «7:05», «551», «3 Edge Functions», «28 de diciembre» ni
«sin dependencias». Sin «PR #», «CLAUDE.md», PQRS ni correos o nombres nuevos (solo el crédito de autoría aprobado).

## 4. PDF

- Antes (commit `529450a`): 53 páginas, SHA-256 `daf2f445fd522ebbd854f07686decf6d79aee990796b59852f0a4ffb43953df3`
  (recalculado); su texto (`pdftotext`) traía las mismas cifras viejas que los capítulos: era el generado desde ellos.
- Regenerado con `node scripts/expediente-pdf.mjs docs/datic/pdf "docs/datic/Control de Entes - Documentacion tecnica para DATIC.pdf" <mermaid.min.js>`:
  **53 páginas**, 1.299.745 bytes, SHA-256 **`c5a3c1d9b2d910514a994336d6c6dbbf7aef35a15f3559b13b9bc795893d3659`**.
- Diagramas: 7 bloques `mermaid` (3 en arquitectura, 2 en funcionalidades, 2 en modelo de datos) dibujados: el texto del
  PDF no contiene «classDiagram», «flowchart», «sequenceDiagram» ni «Error Mermaid», y sí las etiquetas de los dibujos
  (por ejemplo «lee y escribe como ce_app» y `req_avisos`).
- El `.html` intermedio queda fuera de Git (`.gitignore`).

## 5. Pendientes (no bloquean)

1. `docs/datic/CALIDAD_Y_PRUEBAS.md` (versión detallada, fuera del PDF) sigue con las cifras del 16-dic (629, 4.049).
2. `RESUMEN_EJECUTIVO.md:16` cita un conteo de perfiles del 7-dic (32 perfiles, 4 activos): por verificar si se actualiza.
3. «4 Edge Functions en producción» (sin `avisos-planes`): coincide con lo documentado; no se listó el panel (por verificar).
4. Quedan activos en GitHub tres flujos temporales de otras ramas (`temp-ensayo-26dic`, `temp-mutaciones-258`,
   `validar-246`); no están en `main`.
