-- =====================================================================
-- REVERSA del script 49 (políticas RLS rápidas). SOLO si algo sale mal después de aplicarlo. Vuelve a dejar las 72
-- políticas con su expresión de antes del 49 (las llamadas a current_rol(), current_dep(), current_dep_name() y
-- auth.uid() sin la subconsulta), con `alter policy … using (…) with check (…)`: no se borra ni se crea ninguna
-- política, y no cambian sus roles ni su orden. Quién ve qué tampoco cambia (el 49 no lo cambió); solo vuelve la lentitud
-- con muchas filas (docs/backend/SCRIPT_49.md). No cambia datos. Requiere la aprobación expresa de Erika.
-- Guardia: cada política debe estar con el texto del 49 o ya con el de antes (huella md5 sin espacios ni «public.»); si
-- alguna tiene otro texto, se detiene SIN cambiar nada. Se puede ejecutar más de una vez. Volver a aplicar el 49 deja otra
-- vez el patrón.
-- Al final, la verificación: todas las filas deben salir con ok = true.
-- =====================================================================
begin;

set local search_path = public, pg_catalog;

do $$
declare
  r          record;
  v_hq       text;
  v_hw       text;
  v_orden    text;
  v_ordenes  text[] := '{}';
  v_ya       int := 0;
begin
  for r in
    select * from (values
    ('public', 'accesos', 'acc_ins', 'INSERT',                          -- 05_actividad_informes.sql:28
     'd41d8cd98f00b204e9800998ecf8427e', '7052742a9df243198d9a089f269811a2', 'd41d8cd98f00b204e9800998ecf8427e', '90d0bf00c5b837beca51db14c2959de8',
     null,
     $e$((user_id = auth.uid()) AND (current_rol() IS NOT NULL))$e$),
    ('public', 'accesos', 'acc_read', 'SELECT',                         -- 05_actividad_informes.sql:29
     '438a63dd3ca5dad54082fd9f93307027', 'd41d8cd98f00b204e9800998ecf8427e', '8faed779712feee7e2508ada37116006', 'd41d8cd98f00b204e9800998ecf8427e',
     $e$((current_rol() = ANY (ARRAY['admin'::text, 'alcalde'::text, 'control_interno'::text])) OR (user_id = auth.uid()))$e$,
     null),
    ('public', 'alertas_log', 'alertas_read', 'SELECT',                 -- 01_schema.sql:366
     '001211eaa404ee594c9d0973c74df4b3', 'd41d8cd98f00b204e9800998ecf8427e', 'ab2c1f02d10b5166b2df1fb80837bf37', 'd41d8cd98f00b204e9800998ecf8427e',
     $e$(current_rol() = ANY (ARRAY['admin'::text, 'alcalde'::text, 'control_interno'::text]))$e$,
     null),
    ('public', 'archivo_documentos', 'archivo_doc_leer', 'SELECT',      -- 20_norma_cgsc_y_memoria.sql:193
     'dcc9e68f315a128094c82674ccec3325', 'd41d8cd98f00b204e9800998ecf8427e', '3ed4653dd8ffbabd1bb6f0a2839fab3f', 'd41d8cd98f00b204e9800998ecf8427e',
     $e$(COALESCE(current_rol(), ''::text) = ANY (ARRAY['admin'::text, 'alcalde'::text, 'control_interno'::text]))$e$,
     null),
    ('public', 'archivo_documentos', 'archivo_doc_leer_dep', 'SELECT',  -- 29_planes_importa_dependencia.sql:124
     '8c5d5a2c61bb7539001e8cc51caf8f07', 'd41d8cd98f00b204e9800998ecf8427e', '49928777915a8ea6edc5e0dcd38f87fa', 'd41d8cd98f00b204e9800998ecf8427e',
     $e$((COALESCE(current_rol(), ''::text) = ANY (ARRAY['secretario'::text, 'enlace'::text])) AND (subido_por = auth.uid()))$e$,
     null),
    ('public', 'archivo_documentos', 'archivo_doc_papelera', 'UPDATE',  -- 20_norma_cgsc_y_memoria.sql:199
     '7f50090c3d09d37740afbb8101fb78cc', '7f50090c3d09d37740afbb8101fb78cc', '0509590de8f3daadf4802fe26667a740', '0509590de8f3daadf4802fe26667a740',
     $e$(COALESCE(current_rol(), ''::text) = ANY (ARRAY['admin'::text, 'control_interno'::text]))$e$,
     $e$(COALESCE(current_rol(), ''::text) = ANY (ARRAY['admin'::text, 'control_interno'::text]))$e$),
    ('public', 'archivo_documentos', 'archivo_doc_purgar', 'DELETE',    -- 20_norma_cgsc_y_memoria.sql:204
     '673e10ba3d6ded84753ed47ecdf5ea51', 'd41d8cd98f00b204e9800998ecf8427e', 'c5b055a798244908d5fd0553ae9c0d78', 'd41d8cd98f00b204e9800998ecf8427e',
     $e$((COALESCE(current_rol(), ''::text) = 'admin'::text) AND (eliminado_at IS NOT NULL))$e$,
     null),
    ('public', 'archivo_documentos', 'archivo_doc_subir', 'INSERT',     -- 20_norma_cgsc_y_memoria.sql:196
     'd41d8cd98f00b204e9800998ecf8427e', '7f50090c3d09d37740afbb8101fb78cc', 'd41d8cd98f00b204e9800998ecf8427e', '0509590de8f3daadf4802fe26667a740',
     null,
     $e$(COALESCE(current_rol(), ''::text) = ANY (ARRAY['admin'::text, 'control_interno'::text]))$e$),
    ('public', 'archivo_documentos', 'archivo_doc_subir_dep', 'INSERT', -- 29_planes_importa_dependencia.sql:119
     'd41d8cd98f00b204e9800998ecf8427e', '5dbf0afe837384d550faa11188963045', 'd41d8cd98f00b204e9800998ecf8427e', '864e10de780fe5a0402beebdb70c0132',
     null,
     $e$((COALESCE(current_rol(), ''::text) = ANY (ARRAY['secretario'::text, 'enlace'::text])) AND (subido_por = auth.uid()) AND (plan_id IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM pm_planes p
  WHERE (p.id = archivo_documentos.plan_id))))$e$),
    ('public', 'audit_log', 'audit_read', 'SELECT',                     -- 01_schema.sql:368
     '001211eaa404ee594c9d0973c74df4b3', 'd41d8cd98f00b204e9800998ecf8427e', 'ab2c1f02d10b5166b2df1fb80837bf37', 'd41d8cd98f00b204e9800998ecf8427e',
     $e$(current_rol() = ANY (ARRAY['admin'::text, 'alcalde'::text, 'control_interno'::text]))$e$,
     null),
    ('public', 'config', 'config_read', 'SELECT',                       -- 01_schema.sql:338
     'f0374458f999d63af7cdd4accaaf100d', 'd41d8cd98f00b204e9800998ecf8427e', 'b3edb0e3c6cb1056d0c63a08349f2e71', 'd41d8cd98f00b204e9800998ecf8427e',
     $e$(current_rol() IS NOT NULL)$e$,
     null),
    ('public', 'config', 'config_write', 'UPDATE',                      -- 01_schema.sql:339
     '75a77403573b35d60ce8a7c6ab2b47c7', '75a77403573b35d60ce8a7c6ab2b47c7', 'a194a9e9cfb1487e57cc650cfae18601', 'a194a9e9cfb1487e57cc650cfae18601',
     $e$(current_rol() = 'admin'::text)$e$,
     $e$(current_rol() = 'admin'::text)$e$),
    ('public', 'cruce_revision', 'cruce_read', 'SELECT',                -- 08_cruces_temas.sql:60
     'f0374458f999d63af7cdd4accaaf100d', 'd41d8cd98f00b204e9800998ecf8427e', 'b3edb0e3c6cb1056d0c63a08349f2e71', 'd41d8cd98f00b204e9800998ecf8427e',
     $e$(current_rol() IS NOT NULL)$e$,
     null),
    ('public', 'cruce_revision', 'cruce_write', 'ALL',                  -- 08_cruces_temas.sql:61
     '001211eaa404ee594c9d0973c74df4b3', '001211eaa404ee594c9d0973c74df4b3', 'ab2c1f02d10b5166b2df1fb80837bf37', 'ab2c1f02d10b5166b2df1fb80837bf37',
     $e$(current_rol() = ANY (ARRAY['admin'::text, 'alcalde'::text, 'control_interno'::text]))$e$,
     $e$(current_rol() = ANY (ARRAY['admin'::text, 'alcalde'::text, 'control_interno'::text]))$e$),
    ('public', 'cuentas_eventos', 'cuentas_eventos_read', 'SELECT',     -- 10_cuentas.sql:16
     '001211eaa404ee594c9d0973c74df4b3', 'd41d8cd98f00b204e9800998ecf8427e', 'ab2c1f02d10b5166b2df1fb80837bf37', 'd41d8cd98f00b204e9800998ecf8427e',
     $e$(current_rol() = ANY (ARRAY['admin'::text, 'alcalde'::text, 'control_interno'::text]))$e$,
     null),
    ('public', 'dependencias', 'deps_ins', 'INSERT',                    -- 01_schema.sql:344
     'd41d8cd98f00b204e9800998ecf8427e', '75a77403573b35d60ce8a7c6ab2b47c7', 'd41d8cd98f00b204e9800998ecf8427e', 'a194a9e9cfb1487e57cc650cfae18601',
     null,
     $e$(current_rol() = 'admin'::text)$e$),
    ('public', 'dependencias', 'deps_read', 'SELECT',                   -- 01_schema.sql:343
     'f0374458f999d63af7cdd4accaaf100d', 'd41d8cd98f00b204e9800998ecf8427e', 'b3edb0e3c6cb1056d0c63a08349f2e71', 'd41d8cd98f00b204e9800998ecf8427e',
     $e$(current_rol() IS NOT NULL)$e$,
     null),
    ('public', 'dependencias', 'deps_upd', 'UPDATE',                    -- 01_schema.sql:345
     '75a77403573b35d60ce8a7c6ab2b47c7', '75a77403573b35d60ce8a7c6ab2b47c7', 'a194a9e9cfb1487e57cc650cfae18601', 'a194a9e9cfb1487e57cc650cfae18601',
     $e$(current_rol() = 'admin'::text)$e$,
     $e$(current_rol() = 'admin'::text)$e$),
    ('public', 'directorio', 'dir_ins', 'INSERT',                       -- 04_directorio_notificaciones.sql:39
     'd41d8cd98f00b204e9800998ecf8427e', '9cea72a90c45babf138e6db10aaff08b', 'd41d8cd98f00b204e9800998ecf8427e', '63436a1b54cdffbb732367855556f7af',
     null,
     $e$(current_rol() = ANY (ARRAY['admin'::text, 'alcalde'::text]))$e$),
    ('public', 'directorio', 'dir_read', 'SELECT',                      -- 04_directorio_notificaciones.sql:36
     '00f9b2bc5e7687d6a6d9c48cd27def69', 'd41d8cd98f00b204e9800998ecf8427e', '0efb4b994fb977e14daa71d2b7fa1af1', 'd41d8cd98f00b204e9800998ecf8427e',
     $e$((current_rol() = ANY (ARRAY['admin'::text, 'alcalde'::text, 'control_interno'::text])) OR ((current_rol() = ANY (ARRAY['secretario'::text, 'enlace'::text])) AND (organismo = current_dep_name())))$e$,
     null),
    ('public', 'directorio', 'dir_upd', 'UPDATE',                       -- 04_directorio_notificaciones.sql:40
     '9cea72a90c45babf138e6db10aaff08b', '9cea72a90c45babf138e6db10aaff08b', '63436a1b54cdffbb732367855556f7af', '63436a1b54cdffbb732367855556f7af',
     $e$(current_rol() = ANY (ARRAY['admin'::text, 'alcalde'::text]))$e$,
     $e$(current_rol() = ANY (ARRAY['admin'::text, 'alcalde'::text]))$e$),
    ('public', 'entes', 'entes_ins', 'INSERT',                          -- 01_schema.sql:341
     'd41d8cd98f00b204e9800998ecf8427e', '75a77403573b35d60ce8a7c6ab2b47c7', 'd41d8cd98f00b204e9800998ecf8427e', 'a194a9e9cfb1487e57cc650cfae18601',
     null,
     $e$(current_rol() = 'admin'::text)$e$),
    ('public', 'entes', 'entes_read', 'SELECT',                         -- 01_schema.sql:340
     'f0374458f999d63af7cdd4accaaf100d', 'd41d8cd98f00b204e9800998ecf8427e', 'b3edb0e3c6cb1056d0c63a08349f2e71', 'd41d8cd98f00b204e9800998ecf8427e',
     $e$(current_rol() IS NOT NULL)$e$,
     null),
    ('public', 'entes', 'entes_upd', 'UPDATE',                          -- 01_schema.sql:342
     '75a77403573b35d60ce8a7c6ab2b47c7', '75a77403573b35d60ce8a7c6ab2b47c7', 'a194a9e9cfb1487e57cc650cfae18601', 'a194a9e9cfb1487e57cc650cfae18601',
     $e$(current_rol() = 'admin'::text)$e$,
     $e$(current_rol() = 'admin'::text)$e$),
    ('public', 'eventos_sistema', 'eventos_leer', 'SELECT',             -- 17_respaldos_y_monitoreo.sql:40
     '75a77403573b35d60ce8a7c6ab2b47c7', 'd41d8cd98f00b204e9800998ecf8427e', 'a194a9e9cfb1487e57cc650cfae18601', 'd41d8cd98f00b204e9800998ecf8427e',
     $e$(current_rol() = 'admin'::text)$e$,
     null),
    ('public', 'eventos_sistema', 'eventos_revisar', 'UPDATE',          -- 17_respaldos_y_monitoreo.sql:43
     '75a77403573b35d60ce8a7c6ab2b47c7', '75a77403573b35d60ce8a7c6ab2b47c7', 'a194a9e9cfb1487e57cc650cfae18601', 'a194a9e9cfb1487e57cc650cfae18601',
     $e$(current_rol() = 'admin'::text)$e$,
     $e$(current_rol() = 'admin'::text)$e$),
    ('public', 'historico_cargas', 'hcargas_read', 'SELECT',            -- 16_carga_excel.sql:26
     '001211eaa404ee594c9d0973c74df4b3', 'd41d8cd98f00b204e9800998ecf8427e', 'ab2c1f02d10b5166b2df1fb80837bf37', 'd41d8cd98f00b204e9800998ecf8427e',
     $e$(current_rol() = ANY (ARRAY['admin'::text, 'alcalde'::text, 'control_interno'::text]))$e$,
     null),
    ('public', 'historico_requerimientos', 'hist_read', 'SELECT',       -- 03_historico.sql:44
     '00f9b2bc5e7687d6a6d9c48cd27def69', 'd41d8cd98f00b204e9800998ecf8427e', '0efb4b994fb977e14daa71d2b7fa1af1', 'd41d8cd98f00b204e9800998ecf8427e',
     $e$((current_rol() = ANY (ARRAY['admin'::text, 'alcalde'::text, 'control_interno'::text])) OR ((current_rol() = ANY (ARRAY['secretario'::text, 'enlace'::text])) AND (organismo = current_dep_name())))$e$,
     null),
    ('public', 'informes', 'inf_ins', 'INSERT',                         -- 05_actividad_informes.sql:30
     'd41d8cd98f00b204e9800998ecf8427e', '79070fea6d7b3cbdc2d76bcd8c3000b5', 'd41d8cd98f00b204e9800998ecf8427e', '7d92a94c3371a8d40cfbc6120b42c996',
     null,
     $e$((generado_por = auth.uid()) AND (current_rol() IS NOT NULL))$e$),
    ('public', 'informes', 'inf_read', 'SELECT',                        -- 05_actividad_informes.sql:31
     '4c60d155d915fee463e6a852af6f4b79', 'd41d8cd98f00b204e9800998ecf8427e', '51772ace6c48d600b0183e026c1ea099', 'd41d8cd98f00b204e9800998ecf8427e',
     $e$((current_rol() = ANY (ARRAY['admin'::text, 'alcalde'::text, 'control_interno'::text])) OR (generado_por = auth.uid()))$e$,
     null),
    ('public', 'notificaciones', 'notif_ins', 'INSERT',                 -- 04_directorio_notificaciones.sql:46
     'd41d8cd98f00b204e9800998ecf8427e', '001211eaa404ee594c9d0973c74df4b3', 'd41d8cd98f00b204e9800998ecf8427e', 'ab2c1f02d10b5166b2df1fb80837bf37',
     null,
     $e$(current_rol() = ANY (ARRAY['admin'::text, 'alcalde'::text, 'control_interno'::text]))$e$),
    ('public', 'notificaciones', 'notif_read', 'SELECT',                -- 04_directorio_notificaciones.sql:43
     '00f9b2bc5e7687d6a6d9c48cd27def69', 'd41d8cd98f00b204e9800998ecf8427e', '0efb4b994fb977e14daa71d2b7fa1af1', 'd41d8cd98f00b204e9800998ecf8427e',
     $e$((current_rol() = ANY (ARRAY['admin'::text, 'alcalde'::text, 'control_interno'::text])) OR ((current_rol() = ANY (ARRAY['secretario'::text, 'enlace'::text])) AND (organismo = current_dep_name())))$e$,
     null),
    ('public', 'pm_acciones', 'pm_acc_del', 'DELETE',                   -- 39_alinear_permisos_planes.sql:96
     'a9226d7526e7b644e8a11d269d676189', 'd41d8cd98f00b204e9800998ecf8427e', '1a6574ffa570c3faef866c4920d496a3', 'd41d8cd98f00b204e9800998ecf8427e',
     $e$((current_rol() = 'admin'::text) OR ((current_rol() = ANY (ARRAY['secretario'::text, 'enlace'::text])) AND (dependencia_id = current_dep()) AND (EXISTS ( SELECT 1
   FROM pm_hallazgos h
  WHERE ((h.id = pm_acciones.hallazgo_id) AND (h.formulacion_estado = ANY (ARRAY['borrador'::text, 'devuelto'::text])))))))$e$,
     null),
    ('public', 'pm_acciones', 'pm_acc_ins', 'INSERT',                   -- 28_planes_quien_hace_que.sql:244
     'd41d8cd98f00b204e9800998ecf8427e', '1aafa9e0a9cd9e7a1309225c18fe1e37', 'd41d8cd98f00b204e9800998ecf8427e', '65485d3840f643468481ad27533fcd95',
     null,
     $e$((current_rol() = ANY (ARRAY['admin'::text, 'control_interno'::text])) OR ((current_rol() = ANY (ARRAY['secretario'::text, 'enlace'::text])) AND (dependencia_id = current_dep()) AND (EXISTS ( SELECT 1
   FROM pm_hallazgos h
  WHERE ((h.id = pm_acciones.hallazgo_id) AND (h.dependencia_id = current_dep()) AND (h.formulacion_estado = ANY (ARRAY['borrador'::text, 'devuelto'::text])))))))$e$),
    ('public', 'pm_acciones', 'pm_acc_read', 'SELECT',                  -- 13_planes_mejoramiento.sql:208
     'e607a935f3858554067f861fdd5d4aa2', 'd41d8cd98f00b204e9800998ecf8427e', '4e4902ea53c659634b6bbaa832c3ca6f', 'd41d8cd98f00b204e9800998ecf8427e',
     $e$((current_rol() = ANY (ARRAY['admin'::text, 'alcalde'::text, 'control_interno'::text])) OR ((current_rol() = ANY (ARRAY['secretario'::text, 'enlace'::text])) AND (dependencia_id = current_dep())))$e$,
     null),
    ('public', 'pm_acciones', 'pm_acc_upd', 'UPDATE',                   -- 28_planes_quien_hace_que.sql:250
     '8b81fcdc7b8a90617c277d33afb084b6', 'f344b07e1bc462a7d5f3f6fc73262f59', '1681b8f14cd32c0ef5e151cb1d06534c', '5f90a2918dff1d2cbb6bacc65bcd02ba',
     $e$((current_rol() = ANY (ARRAY['admin'::text, 'control_interno'::text])) OR ((current_rol() = ANY (ARRAY['secretario'::text, 'enlace'::text])) AND (dependencia_id = current_dep()) AND (EXISTS ( SELECT 1
   FROM pm_hallazgos h
  WHERE ((h.id = pm_acciones.hallazgo_id) AND (h.formulacion_estado = ANY (ARRAY['borrador'::text, 'devuelto'::text])))))))$e$,
     $e$((current_rol() = ANY (ARRAY['admin'::text, 'control_interno'::text])) OR ((current_rol() = ANY (ARRAY['secretario'::text, 'enlace'::text])) AND (dependencia_id = current_dep())))$e$),
    ('public', 'pm_avances', 'pm_av_read', 'SELECT',                    -- 13_planes_mejoramiento.sql:218
     'e607a935f3858554067f861fdd5d4aa2', 'd41d8cd98f00b204e9800998ecf8427e', '4e4902ea53c659634b6bbaa832c3ca6f', 'd41d8cd98f00b204e9800998ecf8427e',
     $e$((current_rol() = ANY (ARRAY['admin'::text, 'alcalde'::text, 'control_interno'::text])) OR ((current_rol() = ANY (ARRAY['secretario'::text, 'enlace'::text])) AND (dependencia_id = current_dep())))$e$,
     null),
    ('public', 'pm_avisos', 'pm_avisos_leer', 'SELECT',                 -- 24_avisos_planes.sql:36
     '47b917606f4354ebff59921b87fc1210', 'd41d8cd98f00b204e9800998ecf8427e', '63d33fb03faad0c22727f6be7985718f', 'd41d8cd98f00b204e9800998ecf8427e',
     $e$(current_rol() = ANY (ARRAY['admin'::text, 'control_interno'::text]))$e$,
     null),
    ('public', 'pm_hallazgos', 'pm_hall_del', 'DELETE',                 -- 39_alinear_permisos_planes.sql:112
     '47b917606f4354ebff59921b87fc1210', 'd41d8cd98f00b204e9800998ecf8427e', '63d33fb03faad0c22727f6be7985718f', 'd41d8cd98f00b204e9800998ecf8427e',
     $e$(current_rol() = ANY (ARRAY['admin'::text, 'control_interno'::text]))$e$,
     null),
    ('public', 'pm_hallazgos', 'pm_hall_ins', 'INSERT',                 -- 39_alinear_permisos_planes.sql:110
     'd41d8cd98f00b204e9800998ecf8427e', '47b917606f4354ebff59921b87fc1210', 'd41d8cd98f00b204e9800998ecf8427e', '63d33fb03faad0c22727f6be7985718f',
     null,
     $e$(current_rol() = ANY (ARRAY['admin'::text, 'control_interno'::text]))$e$),
    ('public', 'pm_hallazgos', 'pm_hall_read', 'SELECT',                -- 28_planes_quien_hace_que.sql:218
     '856a168af05d932288e2461ff1dce209', 'd41d8cd98f00b204e9800998ecf8427e', 'f041fd18fa557213d138c33a0fbe660a', 'd41d8cd98f00b204e9800998ecf8427e',
     $e$((current_rol() = ANY (ARRAY['admin'::text, 'alcalde'::text, 'control_interno'::text])) OR ((current_rol() = ANY (ARRAY['secretario'::text, 'enlace'::text])) AND ((dependencia_id = current_dep()) OR (EXISTS ( SELECT 1
   FROM pm_acciones a
  WHERE ((a.hallazgo_id = pm_hallazgos.id) AND (a.dependencia_id = current_dep())))))))$e$,
     null),
    ('public', 'pm_hallazgos', 'pm_hall_upd', 'UPDATE',                 -- 28_planes_quien_hace_que.sql:230
     'f344b07e1bc462a7d5f3f6fc73262f59', 'f344b07e1bc462a7d5f3f6fc73262f59', '5f90a2918dff1d2cbb6bacc65bcd02ba', '5f90a2918dff1d2cbb6bacc65bcd02ba',
     $e$((current_rol() = ANY (ARRAY['admin'::text, 'control_interno'::text])) OR ((current_rol() = ANY (ARRAY['secretario'::text, 'enlace'::text])) AND (dependencia_id = current_dep())))$e$,
     $e$((current_rol() = ANY (ARRAY['admin'::text, 'control_interno'::text])) OR ((current_rol() = ANY (ARRAY['secretario'::text, 'enlace'::text])) AND (dependencia_id = current_dep())))$e$),
    ('public', 'pm_informes_avance', 'pm_inf_read', 'SELECT',           -- 20_norma_cgsc_y_memoria.sql:240
     'dcc9e68f315a128094c82674ccec3325', 'd41d8cd98f00b204e9800998ecf8427e', '3ed4653dd8ffbabd1bb6f0a2839fab3f', 'd41d8cd98f00b204e9800998ecf8427e',
     $e$(COALESCE(current_rol(), ''::text) = ANY (ARRAY['admin'::text, 'alcalde'::text, 'control_interno'::text]))$e$,
     null),
    ('public', 'pm_informes_avance', 'pm_inf_write', 'ALL',             -- 20_norma_cgsc_y_memoria.sql:243
     '7f50090c3d09d37740afbb8101fb78cc', '7f50090c3d09d37740afbb8101fb78cc', '0509590de8f3daadf4802fe26667a740', '0509590de8f3daadf4802fe26667a740',
     $e$(COALESCE(current_rol(), ''::text) = ANY (ARRAY['admin'::text, 'control_interno'::text]))$e$,
     $e$(COALESCE(current_rol(), ''::text) = ANY (ARRAY['admin'::text, 'control_interno'::text]))$e$),
    ('public', 'pm_planes', 'pm_planes_del', 'DELETE',                  -- 28_planes_quien_hace_que.sql:214
     '47b917606f4354ebff59921b87fc1210', 'd41d8cd98f00b204e9800998ecf8427e', '63d33fb03faad0c22727f6be7985718f', 'd41d8cd98f00b204e9800998ecf8427e',
     $e$(current_rol() = ANY (ARRAY['admin'::text, 'control_interno'::text]))$e$,
     null),
    ('public', 'pm_planes', 'pm_planes_ins', 'INSERT',                  -- 39_alinear_permisos_planes.sql:105
     'd41d8cd98f00b204e9800998ecf8427e', '47b917606f4354ebff59921b87fc1210', 'd41d8cd98f00b204e9800998ecf8427e', '63d33fb03faad0c22727f6be7985718f',
     null,
     $e$(current_rol() = ANY (ARRAY['admin'::text, 'control_interno'::text]))$e$),
    ('public', 'pm_planes', 'pm_planes_read', 'SELECT',                 -- 28_planes_quien_hace_que.sql:196
     '9ec7d16adfdcd682ddce307752c668db', 'd41d8cd98f00b204e9800998ecf8427e', '282a49e293feb9cc0cbc316876bd64de', 'd41d8cd98f00b204e9800998ecf8427e',
     $e$((current_rol() = ANY (ARRAY['admin'::text, 'alcalde'::text, 'control_interno'::text])) OR ((current_rol() = ANY (ARRAY['secretario'::text, 'enlace'::text])) AND ((created_by = auth.uid()) OR (EXISTS ( SELECT 1
   FROM pm_hallazgos h
  WHERE ((h.plan_id = pm_planes.id) AND (h.dependencia_id = current_dep())))) OR (EXISTS ( SELECT 1
   FROM pm_acciones a
  WHERE ((a.plan_id = pm_planes.id) AND (a.dependencia_id = current_dep())))))))$e$,
     null),
    ('public', 'pm_planes', 'pm_planes_upd', 'UPDATE',                  -- 39_alinear_permisos_planes.sql:107
     '47b917606f4354ebff59921b87fc1210', '47b917606f4354ebff59921b87fc1210', '63d33fb03faad0c22727f6be7985718f', '63d33fb03faad0c22727f6be7985718f',
     $e$(current_rol() = ANY (ARRAY['admin'::text, 'control_interno'::text]))$e$,
     $e$(current_rol() = ANY (ARRAY['admin'::text, 'control_interno'::text]))$e$),
    ('public', 'pm_prorrogas', 'pm_pror_read', 'SELECT',                -- 20_norma_cgsc_y_memoria.sql:103
     'dcc9e68f315a128094c82674ccec3325', 'd41d8cd98f00b204e9800998ecf8427e', '3ed4653dd8ffbabd1bb6f0a2839fab3f', 'd41d8cd98f00b204e9800998ecf8427e',
     $e$(COALESCE(current_rol(), ''::text) = ANY (ARRAY['admin'::text, 'alcalde'::text, 'control_interno'::text]))$e$,
     null),
    ('public', 'pm_prorrogas', 'pm_pror_write', 'ALL',                  -- 20_norma_cgsc_y_memoria.sql:106
     '7f50090c3d09d37740afbb8101fb78cc', '7f50090c3d09d37740afbb8101fb78cc', '0509590de8f3daadf4802fe26667a740', '0509590de8f3daadf4802fe26667a740',
     $e$(COALESCE(current_rol(), ''::text) = ANY (ARRAY['admin'::text, 'control_interno'::text]))$e$,
     $e$(COALESCE(current_rol(), ''::text) = ANY (ARRAY['admin'::text, 'control_interno'::text]))$e$),
    ('public', 'pm_restauraciones', 'pm_rest_read', 'SELECT',           -- 20_norma_cgsc_y_memoria.sql:264
     '7f50090c3d09d37740afbb8101fb78cc', 'd41d8cd98f00b204e9800998ecf8427e', '0509590de8f3daadf4802fe26667a740', 'd41d8cd98f00b204e9800998ecf8427e',
     $e$(COALESCE(current_rol(), ''::text) = ANY (ARRAY['admin'::text, 'control_interno'::text]))$e$,
     null),
    ('public', 'pm_traslados', 'pm_tras_read', 'SELECT',                -- 18_planes_pdf_y_traslados.sql:32
     '001211eaa404ee594c9d0973c74df4b3', 'd41d8cd98f00b204e9800998ecf8427e', 'ab2c1f02d10b5166b2df1fb80837bf37', 'd41d8cd98f00b204e9800998ecf8427e',
     $e$(current_rol() = ANY (ARRAY['admin'::text, 'alcalde'::text, 'control_interno'::text]))$e$,
     null),
    ('public', 'pm_traslados', 'pm_tras_write', 'ALL',                  -- 18_planes_pdf_y_traslados.sql:35
     '47b917606f4354ebff59921b87fc1210', '47b917606f4354ebff59921b87fc1210', '63d33fb03faad0c22727f6be7985718f', '63d33fb03faad0c22727f6be7985718f',
     $e$(current_rol() = ANY (ARRAY['admin'::text, 'control_interno'::text]))$e$,
     $e$(current_rol() = ANY (ARRAY['admin'::text, 'control_interno'::text]))$e$),
    ('public', 'profiles', 'profiles_read', 'SELECT',                   -- 05_actividad_informes.sql:35
     '716f4563ed70bf91ceb4670296c958aa', 'd41d8cd98f00b204e9800998ecf8427e', 'f44f3f282dca775f7df34c5112376b65', 'd41d8cd98f00b204e9800998ecf8427e',
     $e$((id = auth.uid()) OR (current_rol() = ANY (ARRAY['admin'::text, 'alcalde'::text, 'control_interno'::text])))$e$,
     null),
    ('public', 'profiles', 'profiles_upd', 'UPDATE',                    -- 01_schema.sql:350
     '75a77403573b35d60ce8a7c6ab2b47c7', '75a77403573b35d60ce8a7c6ab2b47c7', 'a194a9e9cfb1487e57cc650cfae18601', 'a194a9e9cfb1487e57cc650cfae18601',
     $e$(current_rol() = 'admin'::text)$e$,
     $e$(current_rol() = 'admin'::text)$e$),
    ('public', 'requerimientos', 'req_ins', 'INSERT',                   -- 01_schema.sql:358
     'd41d8cd98f00b204e9800998ecf8427e', '5ea83706af32c5f64193be55799a7d9f', 'd41d8cd98f00b204e9800998ecf8427e', '753d4121696d7dc2919605b929f2e225',
     null,
     $e$((current_rol() = 'admin'::text) OR ((current_rol() = 'enlace'::text) AND (dependencia_id = current_dep())))$e$),
    ('public', 'requerimientos', 'req_read', 'SELECT',                  -- 01_schema.sql:354
     'e607a935f3858554067f861fdd5d4aa2', 'd41d8cd98f00b204e9800998ecf8427e', '4e4902ea53c659634b6bbaa832c3ca6f', 'd41d8cd98f00b204e9800998ecf8427e',
     $e$((current_rol() = ANY (ARRAY['admin'::text, 'alcalde'::text, 'control_interno'::text])) OR ((current_rol() = ANY (ARRAY['secretario'::text, 'enlace'::text])) AND (dependencia_id = current_dep())))$e$,
     null),
    ('public', 'requerimientos', 'req_upd', 'UPDATE',                   -- 01_schema.sql:362
     '75a77403573b35d60ce8a7c6ab2b47c7', '75a77403573b35d60ce8a7c6ab2b47c7', 'a194a9e9cfb1487e57cc650cfae18601', 'a194a9e9cfb1487e57cc650cfae18601',
     $e$(current_rol() = 'admin'::text)$e$,
     $e$(current_rol() = 'admin'::text)$e$),
    ('public', 'tema_manual', 'tema_read', 'SELECT',                    -- 08_cruces_temas.sql:58
     'f0374458f999d63af7cdd4accaaf100d', 'd41d8cd98f00b204e9800998ecf8427e', 'b3edb0e3c6cb1056d0c63a08349f2e71', 'd41d8cd98f00b204e9800998ecf8427e',
     $e$(current_rol() IS NOT NULL)$e$,
     null),
    ('public', 'tema_manual', 'tema_write', 'ALL',                      -- 08_cruces_temas.sql:59
     '001211eaa404ee594c9d0973c74df4b3', '001211eaa404ee594c9d0973c74df4b3', 'ab2c1f02d10b5166b2df1fb80837bf37', 'ab2c1f02d10b5166b2df1fb80837bf37',
     $e$(current_rol() = ANY (ARRAY['admin'::text, 'alcalde'::text, 'control_interno'::text]))$e$,
     $e$(current_rol() = ANY (ARRAY['admin'::text, 'alcalde'::text, 'control_interno'::text]))$e$),
    ('storage', 'objects', 'archivo_borrar', 'DELETE',                  -- 20_norma_cgsc_y_memoria.sql:169
     'adf335837f25fd455ac98c3798dddd96', 'd41d8cd98f00b204e9800998ecf8427e', 'df18649b288df497b10a8d3bff26b647', 'd41d8cd98f00b204e9800998ecf8427e',
     $e$((bucket_id = 'archivo'::text) AND (COALESCE(current_rol(), ''::text) = 'admin'::text))$e$,
     null),
    ('storage', 'objects', 'archivo_leer', 'SELECT',                    -- 20_norma_cgsc_y_memoria.sql:163
     'f17ffe9afa14950eb1d2225dabbc0d1e', 'd41d8cd98f00b204e9800998ecf8427e', '51299fe7cadc5abdc8a380d4b3140494', 'd41d8cd98f00b204e9800998ecf8427e',
     $e$((bucket_id = 'archivo'::text) AND (COALESCE(current_rol(), ''::text) = ANY (ARRAY['admin'::text, 'alcalde'::text, 'control_interno'::text])))$e$,
     null),
    ('storage', 'objects', 'archivo_leer_dep', 'SELECT',                -- 29_planes_importa_dependencia.sql:131
     '9976fca15210646fd6c9f01d3a87239b', 'd41d8cd98f00b204e9800998ecf8427e', 'd4515f78c07a8f1a05d77d09d9d86043', 'd41d8cd98f00b204e9800998ecf8427e',
     $e$((bucket_id = 'archivo'::text) AND (COALESCE(current_rol(), ''::text) = ANY (ARRAY['secretario'::text, 'enlace'::text])) AND (EXISTS ( SELECT 1
   FROM archivo_documentos d
  WHERE ((d.path = objects.name) AND (d.subido_por = auth.uid())))))$e$,
     null),
    ('storage', 'objects', 'archivo_subir', 'INSERT',                   -- 20_norma_cgsc_y_memoria.sql:166
     'd41d8cd98f00b204e9800998ecf8427e', '139d1146f6b2029130352226e0e2136d', 'd41d8cd98f00b204e9800998ecf8427e', '587d40ccfbe0532acd2d5534c9509249',
     null,
     $e$((bucket_id = 'archivo'::text) AND (COALESCE(current_rol(), ''::text) = ANY (ARRAY['admin'::text, 'control_interno'::text])))$e$),
    ('storage', 'objects', 'archivo_subir_dep', 'INSERT',               -- 29_planes_importa_dependencia.sql:127
     'd41d8cd98f00b204e9800998ecf8427e', '99dd04370debbe97e6bf07181ac10309', 'd41d8cd98f00b204e9800998ecf8427e', 'd0cfb74900d503d23edb455154d8d18e',
     null,
     $e$((bucket_id = 'archivo'::text) AND (COALESCE(current_rol(), ''::text) = ANY (ARRAY['secretario'::text, 'enlace'::text])) AND (EXISTS ( SELECT 1
   FROM pm_planes p
  WHERE ((p.id)::text = split_part(objects.name, '/'::text, 1)))))$e$),
    ('storage', 'objects', 'plantillas_borrar', 'DELETE',               -- 30_proyectar_respuesta.sql:35
     'e8fd77f416949c4b4797ee60616dc578', 'd41d8cd98f00b204e9800998ecf8427e', '8f0c0c72c7a77ea354b997fb9bd39652', 'd41d8cd98f00b204e9800998ecf8427e',
     $e$((bucket_id = 'plantillas'::text) AND (COALESCE(current_rol(), ''::text) = 'admin'::text))$e$,
     null),
    ('storage', 'objects', 'plantillas_leer', 'SELECT',                 -- 30_proyectar_respuesta.sql:25
     '379767391458638e5759e82bbe0c513e', 'd41d8cd98f00b204e9800998ecf8427e', 'a8da32b0121c9dd6e245a7b46d2406ce', 'd41d8cd98f00b204e9800998ecf8427e',
     $e$((bucket_id = 'plantillas'::text) AND (current_rol() IS NOT NULL))$e$,
     null),
    ('storage', 'objects', 'plantillas_reemplazar', 'UPDATE',           -- 30_proyectar_respuesta.sql:31
     'e8fd77f416949c4b4797ee60616dc578', 'e8fd77f416949c4b4797ee60616dc578', '8f0c0c72c7a77ea354b997fb9bd39652', '8f0c0c72c7a77ea354b997fb9bd39652',
     $e$((bucket_id = 'plantillas'::text) AND (COALESCE(current_rol(), ''::text) = 'admin'::text))$e$,
     $e$((bucket_id = 'plantillas'::text) AND (COALESCE(current_rol(), ''::text) = 'admin'::text))$e$),
    ('storage', 'objects', 'plantillas_subir', 'INSERT',                -- 30_proyectar_respuesta.sql:28
     'd41d8cd98f00b204e9800998ecf8427e', 'e8fd77f416949c4b4797ee60616dc578', 'd41d8cd98f00b204e9800998ecf8427e', '8f0c0c72c7a77ea354b997fb9bd39652',
     null,
     $e$((bucket_id = 'plantillas'::text) AND (COALESCE(current_rol(), ''::text) = 'admin'::text))$e$),
    ('storage', 'objects', 'respaldos_leer', 'SELECT',                  -- 17_respaldos_y_monitoreo.sql:22
     'd095f0e1e432f31d3c76174176bd55c9', 'd41d8cd98f00b204e9800998ecf8427e', 'cffaf53cc289b26255d17e18fef6cb12', 'd41d8cd98f00b204e9800998ecf8427e',
     $e$((bucket_id = 'respaldos'::text) AND (current_rol() = 'admin'::text))$e$,
     null),
    ('storage', 'objects', 'soportes_ins', 'INSERT',                    -- 01_schema.sql:395
     'd41d8cd98f00b204e9800998ecf8427e', '37115bd4b7dad19337f14afaada4b0b5', 'd41d8cd98f00b204e9800998ecf8427e', '7dfb735cb14cfe240fa57c5824e8929b',
     null,
     $e$((bucket_id = 'soportes'::text) AND (current_rol() = ANY (ARRAY['admin'::text, 'secretario'::text, 'enlace'::text])))$e$),
    ('storage', 'objects', 'soportes_read', 'SELECT',                   -- 46_soportes_por_dependencia.sql:81
     '7a9f1f306f7aaf61208912a8166558aa', 'd41d8cd98f00b204e9800998ecf8427e', '7f8a27192e93c9f05da9d477fd5bba81', 'd41d8cd98f00b204e9800998ecf8427e',
     $e$((bucket_id = 'soportes'::text) AND (current_rol() IS NOT NULL) AND ((current_rol() = 'admin'::text) OR (EXISTS ( SELECT 1
   FROM requerimientos r
  WHERE (r.soporte_path = objects.name))) OR (EXISTS ( SELECT 1
   FROM pm_avances v
  WHERE (v.soporte_path = objects.name))) OR (owner = auth.uid())))$e$,
     null)
    ) as v(esquema, tabla, politica, orden, usando_antes, verif_antes, usando_nuevo, verif_nuevo, usando, verificando)
  loop
    if to_regclass(format('%I.%I', r.esquema, r.tabla)) is null then
      if r.esquema = 'public' and r.tabla = 'pm_avisos' then
        continue;
      end if;
      raise exception 'No existe la tabla %.%. No se cambió nada.', r.esquema, r.tabla;
    end if;
    select md5(regexp_replace(regexp_replace(coalesce(p.qual, ''), '\s', '', 'g'), 'public\.', '', 'g')),
           md5(regexp_replace(regexp_replace(coalesce(p.with_check, ''), '\s', '', 'g'), 'public\.', '', 'g'))
      into v_hq, v_hw
      from pg_policies p
     where p.schemaname = r.esquema and p.tablename = r.tabla and p.policyname = r.politica
       and p.cmd = r.orden and p.roles = array['authenticated']::name[] and p.permissive = 'PERMISSIVE';
    if not found then
      raise exception 'La política % de %.% no existe o cambió de orden, roles o tipo. No se cambió nada.', r.politica, r.esquema, r.tabla;
    end if;
    if v_hq = r.usando_antes and v_hw = r.verif_antes then
      v_ya := v_ya + 1;
    elsif v_hq = r.usando_nuevo and v_hw = r.verif_nuevo then
      v_ordenes := v_ordenes || (format('alter policy %I on %I.%I', r.politica, r.esquema, r.tabla)
                                 || coalesce(' using (' || r.usando || ')', '')
                                 || coalesce(' with check (' || r.verificando || ')', ''));
    else
      raise exception 'La política % de %.% no tiene el texto del 49 ni el de antes: huellas % / %. No se cambió nada.',
        r.politica, r.esquema, r.tabla, v_hq, v_hw;
    end if;
  end loop;
  foreach v_orden in array v_ordenes loop
    execute v_orden;
  end loop;
  raise notice 'Reversa del 49: % políticas devueltas al texto de antes, % ya lo tenían.', coalesce(array_length(v_ordenes, 1), 0), v_ya;
end $$;

commit;

-- Verificación (solo lectura): todas las filas con ok = true.
with esperado(esquema, tabla, politica, orden, usando_antes, verif_antes, usando_nuevo, verif_nuevo) as (values
    ('public', 'accesos', 'acc_ins', 'INSERT',                          'd41d8cd98f00b204e9800998ecf8427e', '7052742a9df243198d9a089f269811a2', 'd41d8cd98f00b204e9800998ecf8427e', '90d0bf00c5b837beca51db14c2959de8'),
    ('public', 'accesos', 'acc_read', 'SELECT',                         '438a63dd3ca5dad54082fd9f93307027', 'd41d8cd98f00b204e9800998ecf8427e', '8faed779712feee7e2508ada37116006', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'alertas_log', 'alertas_read', 'SELECT',                 '001211eaa404ee594c9d0973c74df4b3', 'd41d8cd98f00b204e9800998ecf8427e', 'ab2c1f02d10b5166b2df1fb80837bf37', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'archivo_documentos', 'archivo_doc_leer', 'SELECT',      'dcc9e68f315a128094c82674ccec3325', 'd41d8cd98f00b204e9800998ecf8427e', '3ed4653dd8ffbabd1bb6f0a2839fab3f', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'archivo_documentos', 'archivo_doc_leer_dep', 'SELECT',  '8c5d5a2c61bb7539001e8cc51caf8f07', 'd41d8cd98f00b204e9800998ecf8427e', '49928777915a8ea6edc5e0dcd38f87fa', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'archivo_documentos', 'archivo_doc_papelera', 'UPDATE',  '7f50090c3d09d37740afbb8101fb78cc', '7f50090c3d09d37740afbb8101fb78cc', '0509590de8f3daadf4802fe26667a740', '0509590de8f3daadf4802fe26667a740'),
    ('public', 'archivo_documentos', 'archivo_doc_purgar', 'DELETE',    '673e10ba3d6ded84753ed47ecdf5ea51', 'd41d8cd98f00b204e9800998ecf8427e', 'c5b055a798244908d5fd0553ae9c0d78', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'archivo_documentos', 'archivo_doc_subir', 'INSERT',     'd41d8cd98f00b204e9800998ecf8427e', '7f50090c3d09d37740afbb8101fb78cc', 'd41d8cd98f00b204e9800998ecf8427e', '0509590de8f3daadf4802fe26667a740'),
    ('public', 'archivo_documentos', 'archivo_doc_subir_dep', 'INSERT', 'd41d8cd98f00b204e9800998ecf8427e', '5dbf0afe837384d550faa11188963045', 'd41d8cd98f00b204e9800998ecf8427e', '864e10de780fe5a0402beebdb70c0132'),
    ('public', 'audit_log', 'audit_read', 'SELECT',                     '001211eaa404ee594c9d0973c74df4b3', 'd41d8cd98f00b204e9800998ecf8427e', 'ab2c1f02d10b5166b2df1fb80837bf37', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'config', 'config_read', 'SELECT',                       'f0374458f999d63af7cdd4accaaf100d', 'd41d8cd98f00b204e9800998ecf8427e', 'b3edb0e3c6cb1056d0c63a08349f2e71', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'config', 'config_write', 'UPDATE',                      '75a77403573b35d60ce8a7c6ab2b47c7', '75a77403573b35d60ce8a7c6ab2b47c7', 'a194a9e9cfb1487e57cc650cfae18601', 'a194a9e9cfb1487e57cc650cfae18601'),
    ('public', 'cruce_revision', 'cruce_read', 'SELECT',                'f0374458f999d63af7cdd4accaaf100d', 'd41d8cd98f00b204e9800998ecf8427e', 'b3edb0e3c6cb1056d0c63a08349f2e71', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'cruce_revision', 'cruce_write', 'ALL',                  '001211eaa404ee594c9d0973c74df4b3', '001211eaa404ee594c9d0973c74df4b3', 'ab2c1f02d10b5166b2df1fb80837bf37', 'ab2c1f02d10b5166b2df1fb80837bf37'),
    ('public', 'cuentas_eventos', 'cuentas_eventos_read', 'SELECT',     '001211eaa404ee594c9d0973c74df4b3', 'd41d8cd98f00b204e9800998ecf8427e', 'ab2c1f02d10b5166b2df1fb80837bf37', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'dependencias', 'deps_ins', 'INSERT',                    'd41d8cd98f00b204e9800998ecf8427e', '75a77403573b35d60ce8a7c6ab2b47c7', 'd41d8cd98f00b204e9800998ecf8427e', 'a194a9e9cfb1487e57cc650cfae18601'),
    ('public', 'dependencias', 'deps_read', 'SELECT',                   'f0374458f999d63af7cdd4accaaf100d', 'd41d8cd98f00b204e9800998ecf8427e', 'b3edb0e3c6cb1056d0c63a08349f2e71', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'dependencias', 'deps_upd', 'UPDATE',                    '75a77403573b35d60ce8a7c6ab2b47c7', '75a77403573b35d60ce8a7c6ab2b47c7', 'a194a9e9cfb1487e57cc650cfae18601', 'a194a9e9cfb1487e57cc650cfae18601'),
    ('public', 'directorio', 'dir_ins', 'INSERT',                       'd41d8cd98f00b204e9800998ecf8427e', '9cea72a90c45babf138e6db10aaff08b', 'd41d8cd98f00b204e9800998ecf8427e', '63436a1b54cdffbb732367855556f7af'),
    ('public', 'directorio', 'dir_read', 'SELECT',                      '00f9b2bc5e7687d6a6d9c48cd27def69', 'd41d8cd98f00b204e9800998ecf8427e', '0efb4b994fb977e14daa71d2b7fa1af1', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'directorio', 'dir_upd', 'UPDATE',                       '9cea72a90c45babf138e6db10aaff08b', '9cea72a90c45babf138e6db10aaff08b', '63436a1b54cdffbb732367855556f7af', '63436a1b54cdffbb732367855556f7af'),
    ('public', 'entes', 'entes_ins', 'INSERT',                          'd41d8cd98f00b204e9800998ecf8427e', '75a77403573b35d60ce8a7c6ab2b47c7', 'd41d8cd98f00b204e9800998ecf8427e', 'a194a9e9cfb1487e57cc650cfae18601'),
    ('public', 'entes', 'entes_read', 'SELECT',                         'f0374458f999d63af7cdd4accaaf100d', 'd41d8cd98f00b204e9800998ecf8427e', 'b3edb0e3c6cb1056d0c63a08349f2e71', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'entes', 'entes_upd', 'UPDATE',                          '75a77403573b35d60ce8a7c6ab2b47c7', '75a77403573b35d60ce8a7c6ab2b47c7', 'a194a9e9cfb1487e57cc650cfae18601', 'a194a9e9cfb1487e57cc650cfae18601'),
    ('public', 'eventos_sistema', 'eventos_leer', 'SELECT',             '75a77403573b35d60ce8a7c6ab2b47c7', 'd41d8cd98f00b204e9800998ecf8427e', 'a194a9e9cfb1487e57cc650cfae18601', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'eventos_sistema', 'eventos_revisar', 'UPDATE',          '75a77403573b35d60ce8a7c6ab2b47c7', '75a77403573b35d60ce8a7c6ab2b47c7', 'a194a9e9cfb1487e57cc650cfae18601', 'a194a9e9cfb1487e57cc650cfae18601'),
    ('public', 'historico_cargas', 'hcargas_read', 'SELECT',            '001211eaa404ee594c9d0973c74df4b3', 'd41d8cd98f00b204e9800998ecf8427e', 'ab2c1f02d10b5166b2df1fb80837bf37', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'historico_requerimientos', 'hist_read', 'SELECT',       '00f9b2bc5e7687d6a6d9c48cd27def69', 'd41d8cd98f00b204e9800998ecf8427e', '0efb4b994fb977e14daa71d2b7fa1af1', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'informes', 'inf_ins', 'INSERT',                         'd41d8cd98f00b204e9800998ecf8427e', '79070fea6d7b3cbdc2d76bcd8c3000b5', 'd41d8cd98f00b204e9800998ecf8427e', '7d92a94c3371a8d40cfbc6120b42c996'),
    ('public', 'informes', 'inf_read', 'SELECT',                        '4c60d155d915fee463e6a852af6f4b79', 'd41d8cd98f00b204e9800998ecf8427e', '51772ace6c48d600b0183e026c1ea099', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'notificaciones', 'notif_ins', 'INSERT',                 'd41d8cd98f00b204e9800998ecf8427e', '001211eaa404ee594c9d0973c74df4b3', 'd41d8cd98f00b204e9800998ecf8427e', 'ab2c1f02d10b5166b2df1fb80837bf37'),
    ('public', 'notificaciones', 'notif_read', 'SELECT',                '00f9b2bc5e7687d6a6d9c48cd27def69', 'd41d8cd98f00b204e9800998ecf8427e', '0efb4b994fb977e14daa71d2b7fa1af1', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'pm_acciones', 'pm_acc_del', 'DELETE',                   'a9226d7526e7b644e8a11d269d676189', 'd41d8cd98f00b204e9800998ecf8427e', '1a6574ffa570c3faef866c4920d496a3', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'pm_acciones', 'pm_acc_ins', 'INSERT',                   'd41d8cd98f00b204e9800998ecf8427e', '1aafa9e0a9cd9e7a1309225c18fe1e37', 'd41d8cd98f00b204e9800998ecf8427e', '65485d3840f643468481ad27533fcd95'),
    ('public', 'pm_acciones', 'pm_acc_read', 'SELECT',                  'e607a935f3858554067f861fdd5d4aa2', 'd41d8cd98f00b204e9800998ecf8427e', '4e4902ea53c659634b6bbaa832c3ca6f', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'pm_acciones', 'pm_acc_upd', 'UPDATE',                   '8b81fcdc7b8a90617c277d33afb084b6', 'f344b07e1bc462a7d5f3f6fc73262f59', '1681b8f14cd32c0ef5e151cb1d06534c', '5f90a2918dff1d2cbb6bacc65bcd02ba'),
    ('public', 'pm_avances', 'pm_av_read', 'SELECT',                    'e607a935f3858554067f861fdd5d4aa2', 'd41d8cd98f00b204e9800998ecf8427e', '4e4902ea53c659634b6bbaa832c3ca6f', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'pm_avisos', 'pm_avisos_leer', 'SELECT',                 '47b917606f4354ebff59921b87fc1210', 'd41d8cd98f00b204e9800998ecf8427e', '63d33fb03faad0c22727f6be7985718f', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'pm_hallazgos', 'pm_hall_del', 'DELETE',                 '47b917606f4354ebff59921b87fc1210', 'd41d8cd98f00b204e9800998ecf8427e', '63d33fb03faad0c22727f6be7985718f', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'pm_hallazgos', 'pm_hall_ins', 'INSERT',                 'd41d8cd98f00b204e9800998ecf8427e', '47b917606f4354ebff59921b87fc1210', 'd41d8cd98f00b204e9800998ecf8427e', '63d33fb03faad0c22727f6be7985718f'),
    ('public', 'pm_hallazgos', 'pm_hall_read', 'SELECT',                '856a168af05d932288e2461ff1dce209', 'd41d8cd98f00b204e9800998ecf8427e', 'f041fd18fa557213d138c33a0fbe660a', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'pm_hallazgos', 'pm_hall_upd', 'UPDATE',                 'f344b07e1bc462a7d5f3f6fc73262f59', 'f344b07e1bc462a7d5f3f6fc73262f59', '5f90a2918dff1d2cbb6bacc65bcd02ba', '5f90a2918dff1d2cbb6bacc65bcd02ba'),
    ('public', 'pm_informes_avance', 'pm_inf_read', 'SELECT',           'dcc9e68f315a128094c82674ccec3325', 'd41d8cd98f00b204e9800998ecf8427e', '3ed4653dd8ffbabd1bb6f0a2839fab3f', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'pm_informes_avance', 'pm_inf_write', 'ALL',             '7f50090c3d09d37740afbb8101fb78cc', '7f50090c3d09d37740afbb8101fb78cc', '0509590de8f3daadf4802fe26667a740', '0509590de8f3daadf4802fe26667a740'),
    ('public', 'pm_planes', 'pm_planes_del', 'DELETE',                  '47b917606f4354ebff59921b87fc1210', 'd41d8cd98f00b204e9800998ecf8427e', '63d33fb03faad0c22727f6be7985718f', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'pm_planes', 'pm_planes_ins', 'INSERT',                  'd41d8cd98f00b204e9800998ecf8427e', '47b917606f4354ebff59921b87fc1210', 'd41d8cd98f00b204e9800998ecf8427e', '63d33fb03faad0c22727f6be7985718f'),
    ('public', 'pm_planes', 'pm_planes_read', 'SELECT',                 '9ec7d16adfdcd682ddce307752c668db', 'd41d8cd98f00b204e9800998ecf8427e', '282a49e293feb9cc0cbc316876bd64de', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'pm_planes', 'pm_planes_upd', 'UPDATE',                  '47b917606f4354ebff59921b87fc1210', '47b917606f4354ebff59921b87fc1210', '63d33fb03faad0c22727f6be7985718f', '63d33fb03faad0c22727f6be7985718f'),
    ('public', 'pm_prorrogas', 'pm_pror_read', 'SELECT',                'dcc9e68f315a128094c82674ccec3325', 'd41d8cd98f00b204e9800998ecf8427e', '3ed4653dd8ffbabd1bb6f0a2839fab3f', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'pm_prorrogas', 'pm_pror_write', 'ALL',                  '7f50090c3d09d37740afbb8101fb78cc', '7f50090c3d09d37740afbb8101fb78cc', '0509590de8f3daadf4802fe26667a740', '0509590de8f3daadf4802fe26667a740'),
    ('public', 'pm_restauraciones', 'pm_rest_read', 'SELECT',           '7f50090c3d09d37740afbb8101fb78cc', 'd41d8cd98f00b204e9800998ecf8427e', '0509590de8f3daadf4802fe26667a740', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'pm_traslados', 'pm_tras_read', 'SELECT',                '001211eaa404ee594c9d0973c74df4b3', 'd41d8cd98f00b204e9800998ecf8427e', 'ab2c1f02d10b5166b2df1fb80837bf37', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'pm_traslados', 'pm_tras_write', 'ALL',                  '47b917606f4354ebff59921b87fc1210', '47b917606f4354ebff59921b87fc1210', '63d33fb03faad0c22727f6be7985718f', '63d33fb03faad0c22727f6be7985718f'),
    ('public', 'profiles', 'profiles_read', 'SELECT',                   '716f4563ed70bf91ceb4670296c958aa', 'd41d8cd98f00b204e9800998ecf8427e', 'f44f3f282dca775f7df34c5112376b65', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'profiles', 'profiles_upd', 'UPDATE',                    '75a77403573b35d60ce8a7c6ab2b47c7', '75a77403573b35d60ce8a7c6ab2b47c7', 'a194a9e9cfb1487e57cc650cfae18601', 'a194a9e9cfb1487e57cc650cfae18601'),
    ('public', 'requerimientos', 'req_ins', 'INSERT',                   'd41d8cd98f00b204e9800998ecf8427e', '5ea83706af32c5f64193be55799a7d9f', 'd41d8cd98f00b204e9800998ecf8427e', '753d4121696d7dc2919605b929f2e225'),
    ('public', 'requerimientos', 'req_read', 'SELECT',                  'e607a935f3858554067f861fdd5d4aa2', 'd41d8cd98f00b204e9800998ecf8427e', '4e4902ea53c659634b6bbaa832c3ca6f', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'requerimientos', 'req_upd', 'UPDATE',                   '75a77403573b35d60ce8a7c6ab2b47c7', '75a77403573b35d60ce8a7c6ab2b47c7', 'a194a9e9cfb1487e57cc650cfae18601', 'a194a9e9cfb1487e57cc650cfae18601'),
    ('public', 'tema_manual', 'tema_read', 'SELECT',                    'f0374458f999d63af7cdd4accaaf100d', 'd41d8cd98f00b204e9800998ecf8427e', 'b3edb0e3c6cb1056d0c63a08349f2e71', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'tema_manual', 'tema_write', 'ALL',                      '001211eaa404ee594c9d0973c74df4b3', '001211eaa404ee594c9d0973c74df4b3', 'ab2c1f02d10b5166b2df1fb80837bf37', 'ab2c1f02d10b5166b2df1fb80837bf37'),
    ('storage', 'objects', 'archivo_borrar', 'DELETE',                  'adf335837f25fd455ac98c3798dddd96', 'd41d8cd98f00b204e9800998ecf8427e', 'df18649b288df497b10a8d3bff26b647', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('storage', 'objects', 'archivo_leer', 'SELECT',                    'f17ffe9afa14950eb1d2225dabbc0d1e', 'd41d8cd98f00b204e9800998ecf8427e', '51299fe7cadc5abdc8a380d4b3140494', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('storage', 'objects', 'archivo_leer_dep', 'SELECT',                '9976fca15210646fd6c9f01d3a87239b', 'd41d8cd98f00b204e9800998ecf8427e', 'd4515f78c07a8f1a05d77d09d9d86043', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('storage', 'objects', 'archivo_subir', 'INSERT',                   'd41d8cd98f00b204e9800998ecf8427e', '139d1146f6b2029130352226e0e2136d', 'd41d8cd98f00b204e9800998ecf8427e', '587d40ccfbe0532acd2d5534c9509249'),
    ('storage', 'objects', 'archivo_subir_dep', 'INSERT',               'd41d8cd98f00b204e9800998ecf8427e', '99dd04370debbe97e6bf07181ac10309', 'd41d8cd98f00b204e9800998ecf8427e', 'd0cfb74900d503d23edb455154d8d18e'),
    ('storage', 'objects', 'plantillas_borrar', 'DELETE',               'e8fd77f416949c4b4797ee60616dc578', 'd41d8cd98f00b204e9800998ecf8427e', '8f0c0c72c7a77ea354b997fb9bd39652', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('storage', 'objects', 'plantillas_leer', 'SELECT',                 '379767391458638e5759e82bbe0c513e', 'd41d8cd98f00b204e9800998ecf8427e', 'a8da32b0121c9dd6e245a7b46d2406ce', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('storage', 'objects', 'plantillas_reemplazar', 'UPDATE',           'e8fd77f416949c4b4797ee60616dc578', 'e8fd77f416949c4b4797ee60616dc578', '8f0c0c72c7a77ea354b997fb9bd39652', '8f0c0c72c7a77ea354b997fb9bd39652'),
    ('storage', 'objects', 'plantillas_subir', 'INSERT',                'd41d8cd98f00b204e9800998ecf8427e', 'e8fd77f416949c4b4797ee60616dc578', 'd41d8cd98f00b204e9800998ecf8427e', '8f0c0c72c7a77ea354b997fb9bd39652'),
    ('storage', 'objects', 'respaldos_leer', 'SELECT',                  'd095f0e1e432f31d3c76174176bd55c9', 'd41d8cd98f00b204e9800998ecf8427e', 'cffaf53cc289b26255d17e18fef6cb12', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('storage', 'objects', 'soportes_ins', 'INSERT',                    'd41d8cd98f00b204e9800998ecf8427e', '37115bd4b7dad19337f14afaada4b0b5', 'd41d8cd98f00b204e9800998ecf8427e', '7dfb735cb14cfe240fa57c5824e8929b'),
    ('storage', 'objects', 'soportes_read', 'SELECT',                   '7a9f1f306f7aaf61208912a8166558aa', 'd41d8cd98f00b204e9800998ecf8427e', '7f8a27192e93c9f05da9d477fd5bba81', 'd41d8cd98f00b204e9800998ecf8427e')
), estado as (
  select e.esquema, e.tabla, e.politica,
         to_regclass(format('%I.%I', e.esquema, e.tabla)) is null and e.tabla = 'pm_avisos' as omitida,
         coalesce(md5(regexp_replace(regexp_replace(coalesce(p.qual, ''), '\s', '', 'g'), 'public\.', '', 'g')) = e.usando_antes
           and md5(regexp_replace(regexp_replace(coalesce(p.with_check, ''), '\s', '', 'g'), 'public\.', '', 'g')) = e.verif_antes,
           false) as como_antes
    from esperado e
    left join pg_policies p on p.schemaname = e.esquema and p.tablename = e.tabla and p.policyname = e.politica
)
select '(resumen) las 72 políticas con el texto de antes del 49' as politica, bool_and(como_antes or omitida) as ok from estado
union all
select * from (select esquema || '.' || tabla || ' · ' || politica, como_antes or omitida from estado order by 1) s;
