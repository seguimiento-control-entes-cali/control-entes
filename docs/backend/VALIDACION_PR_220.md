# Validación del PR #220 · ejecución del script 58 y uv 0.13.17 en los documentos

Validador: agente distinto del que hizo el trabajo (18-dic-2026). Rama `docs/uv-0-13-17`, revisada desde e90da28.
En Supabase solo se ejecutaron consultas de lectura (`select`).

## Veredicto: VALIDADO CON CORRECCIONES

Las cifras de `EJECUCION_SCRIPT_58.md` son ciertas y los 5 documentos dicen uv 0.13.17. Una corrección menor fuera
del diff: `.github/dependabot.yml:6` seguía diciendo «el proyecto usa uv 0.13.14» (afirmación actual, no histórica);
cambiado a 0.13.17 (solo el comentario).

## 1. Cifras de `docs/backend/EJECUCION_SCRIPT_58.md` (repetidas por el validador)

Consulta única de solo lectura: `supabase/consultas/lectura_previa_58.sql` (líneas 10-28) + el `select` final de
`supabase/58_candado_cargar_historico.sql` (líneas 148-157) + la cadena de `supabase/consultas/lectura_previa_57.sql`
(consulta (3)) + conteos de `historico_requerimientos`, `historico_cargas`, `requerimientos` y `pm_planes`.

| Dato | control-entes-prueba (znyodmfsuqegjhaknggt) | Producción (xnerfqmjgunqddpwpoep) | Documento |
|---|---|---|---|
| estado_funcion | con el 58 | con el 58 | coincide |
| seguridad_definidor / configuracion / devuelve / dueno | true / {search_path=public} / jsonb / postgres | igual | coincide |
| permisos | authenticated, postgres, service_role | igual | coincide |
| cargas_en_curso | 0 | 0 | coincide |
| ultima_carga | null | 2026-12-02 02:31:57.837892+00 | coincide («sin cargas» / «2-dic 02:31 UTC») |
| funcion_del_58, toma_el_candado, authenticated_puede, anon_no_puede, public_no_puede | true ×5 | true ×5 | coincide (5/5) |
| histórico | 0 | 3651 | coincide |
| cargas | 0 | 4 | coincide |
| requerimientos | 1 | 204 | coincide (prueba no lo cita) |
| planes | 1 | 3 | coincide (prueba no lo cita) |
| auditoría: filas / eslabones rotos (última fila) | 66 / 0 (95) | 520 / 0 (554) | coincide |

Producción no cambió por el uso entre la ejecución y esta validación (mismos conteos).

md5 del script: `git show origin/main:supabase/58_candado_cargar_historico.sql | md5sum` →
`ef9e1d84aaea2627e592b77a27a40eb5`; el archivo de la rama da el mismo valor. Coincide con el documento.

No repetido (no se puede por lectura): el ensayo deshecho de la carga ficticia en prueba; queda como lo reporta el
ejecutor. Su resultado final (histórico 0, cargas 0, auditoría 66, 0 rotos) sí coincide con la lectura de hoy.

## 2. Redacción de estado

- `docs/backend/SCRIPT_58.md`: «Estado: validado por otro agente (`VALIDACION_SCRIPT_58.md`) y ejecutado en
  `control-entes-prueba` y en producción el 18-dic-2026 (`EJECUCION_SCRIPT_58.md`)». Correcto.
- `docs/backend/AUDITORIA_DATIC_BLOQUE_C.md:134`: «por ejecutar en Supabase» → «ejecutado en prueba y producción el
  18-dic-2026, `docs/backend/EJECUCION_SCRIPT_58.md`». Correcto; el archivo citado existe en la rama.

## 3. uv 0.13.17

- `backend/Dockerfile:10`: `FROM ghcr.io/astral-sh/uv:0.13.17@sha256:8378047194bd…`.
- `version:` de setup-uv: `backend-carga.yml:105` y `:162`, `backend-paridad.yml:49`, `backend-prueba-real.yml:66`,
  `backend.yml:78`, `vulnerabilidades.yml:53`: todas `'0.13.17'`.
- Los 5 documentos (`docs/backend/INSTALACION_SERVIDOR.md`, `docs/datic/ARQUITECTURA.md`, `docs/datic/DOCUMENTO_DATIC.md`,
  `docs/datic/INSTALACION_Y_MIGRACION.md`, `docs/datic/pdf/ARQUITECTURA.md`): el diff cambia solo 0.13.14 → 0.13.17.
- `grep -rn "0.13.14"` tras la corrección: solo `docs/backend/AUDITORIA_DATIC_2026-12-16.md` y
  `docs/backend/DEPENDABOT_18DIC.md` (registros históricos, se dejan).
- Menciones de 0.13.12 que quedan: `backend/pyproject.toml:26` (rango `uv_build>=0.13.12,<0.14.0`, válido) y notas del
  equipo local de 1-dic (DISENO_BACKEND.md:24, PLAN_CONSTRUCCION.md, DOCUMENTO_DATIC.md:549 y :821, validaciones
  antiguas): describen el uv instalado en el portátil, no la imagen; no se cambian. Si el portátil ya tiene otro uv:
  por verificar.

## 4. Correcciones hechas

- `.github/dependabot.yml:6`: comentario «uv 0.13.14» → «uv 0.13.17». Sin efecto en la configuración.
