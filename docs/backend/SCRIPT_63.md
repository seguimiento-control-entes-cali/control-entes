# Script 63 · Reabrir un requerimiento cerrado por error (solo el Super administrador, con motivo)

Archivo: `supabase/63_reabrir_requerimiento.sql`. Lectura previa: `supabase/consultas/lectura_previa_63.sql`.
Reversa: `supabase/consultas/deshacer_63.sql`. Prueba: `tests/reabrir-requerimiento-63.test.mjs` (PGlite; con
`CE_PROBAR_COMO=antes` comprueba que falla sin el script).

Estado: **ejecutado** en `control-entes-prueba` y en producción el 28-dic-2026, cada vez después de su lectura previa:
verificación 6/6 `true` en las dos bases. Prueba: 5:39-5:44 p. m.; producción: 5:48-6:02 p. m. (Erika en el SQL Editor). Conteos de producción después (lectura previa del 64, 6:01 p. m., captura de Erika): 204 requerimientos, auditoría de 551 filas y 0 eslabones
rotos. La 3.0 publicada desde `be6c519` trae el botón «Reabrir».

## Qué decidió Erika (27-dic-2026)

- «Un cierre errado se reabre con motivo.»
- Corregir y reabrir los hace solo el Super administrador, con motivo, y la auditoría guarda el antes y el después.
- El 62 (corregir) no toca el estado de cierre, quién cerró, el ORFEO de salida ni el PDF: para eso es este script.

## Cómo funciona hoy el cierre (lo que este script deshace)

- `cerrar_requerimiento` (versión vigente del 47, `supabase/47_soporte_path_propio.sql:108-154`) cambia cinco datos:
  `estado = 'cerrado'`, `orfeo_salida`, `fecha_cierre`, `soporte_path` y `soporte_hash` (47:144-146). Marca
  `req.interno` durante su update para pasar la guarda del 39 (47:143, :149).
- La guarda `req_cierre_guard` (39:503-518) rechaza, con usuario, toda escritura directa de esos cinco datos.
- La regla `requerimientos_cierre_ok` (01:112-116) exige: abierto = sin ORFEO y sin fecha de cierre.
- «Quién cerró» no es una columna de `requerimientos` (01:88-117): está en la auditoría (`audit_log.usuario`).
- No mira `hist_key`: cierra igual los registrados en la app y los que vinieron del Excel (sembrados por
  `sembrar_desde_historico`, que los crea abiertos: 12:51-71).

## Qué cambia en la base

1. Columnas nuevas en `requerimientos`, nulas: `reapertura_motivo`, `reabierto_por`, `reabierto_por_email` y
   `reabierto_at` (la última reapertura). Los requerimientos de hoy no cambian. Volver a cerrar no las borra.
2. Función nueva `public.reabrir_requerimiento(p_id uuid, p_motivo text)`:
   - `security definer`, `search_path` vacío, `grant execute` a `authenticated` y `service_role` (regla del 55).
   - Exige `current_rol() = 'admin'` (Super administrador activo y con código de verificación, script 27), como el 62.
   - Motivo de 10 a 1000 caracteres, sin contar espacios al inicio y al final (mismos límites del 62).
   - Solo si está cerrado: si no, «Este requerimiento no está cerrado: no hay nada que reabrir.».
   - Deja abiertos los cinco datos del cierre: `estado = 'abierto'` y `orfeo_salida`, `fecha_cierre`, `soporte_path` y
     `soporte_hash` vacíos. Pasa la guarda del 39 con la misma marca `req.interno` que usa `cerrar_requerimiento`.
   - No cambia los datos del 62 (radicado, ente, dependencia, asunto, fechas, vigencia, `hist_key`), así que la guarda
     del 62 lo deja pasar sin otra marca. `escalado_at` se conserva.
3. Disparador nuevo `trg_req_z63_reapertura` (función `req_reapertura_guard()`): con usuario, las cuatro columnas de la
   reapertura solo cambian dentro de la función (marca `req.reabrir`). Una escritura directa se rechaza y pide usar
   «Reabrir». Al registrar uno nuevo quedan vacías. Sin usuario (SQL Editor), igual que antes.

## El PDF y la auditoría

- El PDF **no se borra** del depósito `soportes`: la fila deja de apuntarlo.
- La auditoría encadenada (`audit_trigger` del 41) guarda en el mismo registro UPDATE el antes y el después de cada
  dato que cambió: estado, ORFEO, fecha de cierre, ruta y huella del PDF, y el motivo. Lo comprueba la prueba PGlite.
- `supabase/consultas/pdf_sueltos.sql` marca ese PDF como «conservar: tuvo registro», porque lee
  `cambios -> soporte_path -> de` de la auditoría.

## Cerrar otra vez

- `cerrar_requerimiento` funciona igual tras reabrir: solo rechaza el que ya está cerrado (47:126).
- El ORFEO anterior queda libre (regla única `requerimientos_orfeo_unq`, 01:109): puede cerrar el requerimiento al que
  sí correspondía. Lo comprueba la prueba.
- El PDF anterior: el 47 rechaza un PDF que ya usa otro registro (47:137). Tras reabrir, ninguno lo usa, así que el 47
  no lo cuenta como «usado». Decisión: **no** se cambia `cerrar_requerimiento`, porque:
  - la app siempre sube un PDF nuevo con su propia ruta al cerrar (`rutaSoporte` con la hora:
    `frontend/src/dominio/requerimientos.ts`, y `cerrar` en `frontend/src/datos/supabase/index.ts`; el backend igual);
  - el 47 exige además que el PDF lo haya subido la misma cuenta que cierra (47:135-136);
  - cambiar el 47 obligaría a reemplazar una función ya ejecutada en producción, sin un caso que lo pida.
  Por eso, en la práctica, el nuevo cierre usa otro PDF. Reusar el anterior solo sería posible con una llamada directa
  de la misma cuenta que lo subió, y la auditoría conserva los dos cierres.

## Requerimientos del Excel

Aplica a todos los cerrados: los registrados en la app y los del Excel cerrados en la app. Todo cierre lo hizo la app
(o el SQL Editor), así que todo cierre errado se puede reabrir. Al reabrir uno del Excel:

- conserva su `hist_key`;
- el histórico deja de aplicarle el cierre de la app (la 3.0 y el backend solo aplican los `estado = 'cerrado'`);
- la próxima carga del Excel lo trata como cualquier abierto sembrado: si el Excel ya no lo trae abierto, la carga lo
  retira (`cargar_historico`, 58:93-108), salvo que tenga alertas.

## Qué no cambia

Las políticas, `cerrar_requerimiento`, la guarda del 39, la guarda del 62, `escalar_requerimiento`, la vista
`v_requerimientos`, la copia de seguridad (`requerimientos` ya va completa), el traslado de cuentas (se agregó
`reabierto_por` al inventario de `scripts/trasladar-cuentas/verificar.sql`) y los datos.

## Lo que lo usa

- 3.0: botón «Reabrir» en el detalle de un requerimiento cerrado, solo para el Super administrador
  (`frontend/src/features/requerimientos/Reabrir.tsx`, `PantallaRequerimientos.tsx`).
- Contrato `requerimientos.reabrir(id, motivo)` (`frontend/src/datos/contratos/index.ts`), con los adaptadores de
  Supabase, del backend (interruptor) y de la demo. Revisión de la ventana: `validarReapertura`.
- Backend: `POST /api/v1/requerimientos/{id}/reapertura` `{motivo}` (204), solo admin, en el orden de la base: motivo,
  existe (404), cerrado (422). Paridad: `reaperturas` en `backend/tests/unit/paridad_requerimientos.json` y el
  escenario B-51 (`frontend/pruebas/paridad/escenario.ts`).

## Orden para ejecutarlo

1. Validación por otro agente.
2. El 62 puede ir antes o después: el 63 no lo necesita (lo comprueba la prueba sin el 62).
3. `lectura_previa_63.sql` en `control-entes-prueba`, el 63 y su verificación (6 columnas en `true`).
4. Ensayo deshecho con una cuenta admin ficticia: reabrir uno cerrado y cerrarlo otra vez con un PDF nuevo.
5. Lo mismo en producción, con lectura previa.
6. Publicar la 3.0 después del 63. Sin el 63, «Reabrir» responde «Falta ejecutar en Supabase el script
   supabase/63_reabrir_requerimiento.sql».

## Pendiente

- Por verificar en Supabase real: que la marca `req.reabrir` no choque con ningún ajuste persistente (la lectura del 37
  rechaza ajustes `req.%` a nivel de rol o base: `37_rol_aplicacion.sql:196-199`; el 63 solo la fija dentro de la
  transacción).
