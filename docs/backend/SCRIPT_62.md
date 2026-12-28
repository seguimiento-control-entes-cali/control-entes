# Script 62 · Corregir un requerimiento mal registrado (solo el Super administrador, con motivo)

Archivo: `supabase/62_corregir_requerimiento.sql`. Lectura previa: `supabase/consultas/lectura_previa_62.sql`.
Reversa: `supabase/consultas/deshacer_62.sql`. Prueba: `tests/corregir-requerimiento-62.test.mjs` (PGlite; con
`CE_PROBAR_COMO=antes` comprueba que falla sin el script).

Estado: ejecutado el 27-dic-2026 en `control-entes-prueba` (6/6 true, mismos conteos) y en producción (verificación en true; la lectura previa no se hizo y se reemplazó por una lectura posterior con `lectura_previa_62.sql`: «con el 62», 204 requerimientos, 0 corregidos, 0 eslabones rotos). Registro: `docs/backend/GUIA_CONEXION_PASO_A_PASO.md` §9, fila 7.1.

## Qué decidió Erika (27-dic-2026)

Falla 9 de `docs/datic/REVISION_POR_ROL_20DIC.md`: un requerimiento registrado a mano con un dato equivocado no se
podía corregir desde la aplicación.

- Solo el Super administrador corrige, con su código de verificación.
- Se corrigen: radicado, ente, dependencia, asunto, fecha de recibo y vencimiento.
- El motivo es obligatorio. La auditoría guarda el antes, el después y el porqué.
- No se corrigen: el estado de cierre, quién cerró, el ORFEO de salida ni el PDF de soporte.
- Reabrir un requerimiento cerrado por error **no existe** hoy (ni en la base ni en la app). Queda pendiente y no se
  inventa aquí.

## Qué cambia en la base

1. Columnas nuevas en `requerimientos`, nulas: `correccion_motivo`, `corregido_por`, `corregido_por_email` y
   `corregido_at`. Los requerimientos de hoy no cambian.
2. Función nueva `public.corregir_requerimiento(p_id, p_radicado, p_ente_id, p_dependencia_id, p_asunto,
   p_fecha_radicacion, p_fecha_limite, p_motivo)`:
   - `security definer`, `search_path` vacío, `grant execute` a `authenticated` y `service_role` (regla del 55).
   - Exige `current_rol() = 'admin'` (Super administrador activo y con código de verificación, script 27).
   - Motivo de 10 a 1000 caracteres, sin contar espacios al inicio y al final.
   - Solo requerimientos registrados en la app (`hist_key` nulo). Los que vienen del Excel de control responden «Este
     requerimiento viene del Excel de control: corríjalo en el Excel y vuelva a cargarlo.».
   - Mismos formatos de radicado del 61. El radicado no puede estar en otro requerimiento de la app (índice
     `requerimientos_radicado_app_unq` del 12).
   - Dependencia activa si se cambia; fecha de recibo no futura (`hoy_colombia()` del 22); vencimiento no anterior al
     recibo.
   - Sin cambios responde «No hay cambios para guardar.».
3. Disparador nuevo `trg_req_z62_correccion` (función `req_correccion_guard()`):
   - Con usuario, esos datos, el enlace con el histórico, la vigencia y las columnas de la corrección solo cambian dentro
     de la función (marca `req.corregir`).
   - Una escritura directa por la API se rechaza y pide usar «Corregir».
   - Sin usuario (SQL Editor, tareas del servidor), igual que antes.
   - Al registrar uno nuevo, las columnas de la corrección quedan vacías.
4. La auditoría encadenada (`audit_trigger` del 41) ya guarda en cada UPDATE el valor anterior y el nuevo de cada campo.
   Por eso el mismo registro de auditoría guarda el antes, el después, el motivo y quién lo escribió.

Qué no cambia: las políticas, la restricción del 61, el índice del 12, `cerrar_requerimiento`, escalar, la vista
`v_requerimientos`, la copia de seguridad y los datos.

## Lo que lo usa

- 3.0: botón «Corregir» en el detalle del requerimiento, solo para el Super administrador
  (`frontend/src/features/requerimientos/Corregir.tsx`, `PantallaRequerimientos.tsx`).
- Contrato `requerimientos.corregir(id, c)` (`frontend/src/datos/contratos/index.ts`), con el adaptador de Supabase
  (llama a la función) y el de la demo.
- Backend: `POST /api/v1/requerimientos/{id}/correccion` (204), solo admin, con la misma revisión que la 3.0
  (`validar_correccion`, paridad en `backend/tests/unit/paridad_requerimientos.json`).

## Orden para ejecutarlo

1. Validación por otro agente.
2. `lectura_previa_62.sql` en `control-entes-prueba`, el 62 y su verificación (6 columnas en `true`).
3. Ensayo deshecho con una cuenta admin ficticia.
4. Lo mismo en producción, con lectura previa.
5. Publicar la 3.0 después del 62. Sin el 62, «Corregir» responde «Falta ejecutar en Supabase el script
   supabase/62_corregir_requerimiento.sql».

## Pendiente

- «Tipo» de requerimiento: la tabla no tiene esa columna (`supabase/01_schema.sql:89-117`). No se corrige.
- Reabrir un requerimiento cerrado por error.
