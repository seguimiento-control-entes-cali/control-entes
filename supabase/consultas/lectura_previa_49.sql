-- =====================================================================
-- Lectura previa del script 49 (SOLO LECTURA: no cambia nada). Se ejecuta ANTES del 49, primero en control-entes-prueba
-- y luego en producción, y se compara con lo esperado (docs/backend/SCRIPT_49.md §4).
-- Qué mirar:
--   (1) version_postgres: dato informativo (el 49 usa regexp_count en la verificación: PostgreSQL 15 o superior).
--   (2) funciones: current_rol, current_dep, current_dep_name (public) y uid (auth) deben existir, sin argumentos y con
--       volatilidad «s» (STABLE). Si alguna sale «v» (VOLATILE), NO ejecutar: el 49 se detendría.
--   (3) resumen por estado de las 72 políticas: antes del 49 debe salir solo «antes del 49» (72, o 71 + 1 «tabla ausente»
--       si no existe pm_avisos, como en producción). Después del 49, solo «con el 49». Si aparece «DISTINTA» o «FALTA»,
--       NO ejecutar: el 49 se detendría; revisar esa política con (4).
--   (4) detalle de las políticas que NO están en «antes del 49» ni «con el 49», con su texto actual.
--   (5) otras políticas de public y storage que el 49 no conoce (p. ej. creadas desde el panel): informativo. El 49 no las
--       toca; si llaman las funciones fila por fila, la última fila de la verificación del 49 saldría false.
--   (6) quién ejecuta y si puede cambiar las políticas: alter policy exige ser dueño de la tabla (o miembro del rol
--       dueño). Debe salir puede_cambiar = true en todas las tablas (en Supabase, storage.objects es de
--       supabase_storage_admin; el 46 ya hizo alter policy sobre storage.objects en producción: 46_soportes_por_dependencia.sql:81).
--   (7) conteos: filas de histórico y del directorio (informativo; el 49 no cambia datos).
-- =====================================================================
select version() as version_postgres;

-- (2) funciones
select n.nspname || '.' || p.proname as funcion, pg_get_function_identity_arguments(p.oid) as argumentos,
       p.provolatile as volatilidad, p.prosecdef as security_definer
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where (n.nspname = 'public' and p.proname in ('current_rol', 'current_dep', 'current_dep_name'))
    or (n.nspname = 'auth' and p.proname = 'uid')
 order by 1;

-- (3) y (4) estado de las 72 políticas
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
  select e.*, p.qual, p.with_check,
         case
           when to_regclass(format('%I.%I', e.esquema, e.tabla)) is null then 'tabla ausente'
           when p.policyname is null then 'FALTA'
           when p.cmd <> e.orden or p.roles <> array['authenticated']::name[] or p.permissive <> 'PERMISSIVE'
             then 'DISTINTA (orden, roles o tipo)'
           when md5(regexp_replace(regexp_replace(coalesce(p.qual, ''), '\s', '', 'g'), 'public\.', '', 'g')) = e.usando_antes
            and md5(regexp_replace(regexp_replace(coalesce(p.with_check, ''), '\s', '', 'g'), 'public\.', '', 'g')) = e.verif_antes
             then 'antes del 49'
           when md5(regexp_replace(regexp_replace(coalesce(p.qual, ''), '\s', '', 'g'), 'public\.', '', 'g')) = e.usando_nuevo
            and md5(regexp_replace(regexp_replace(coalesce(p.with_check, ''), '\s', '', 'g'), 'public\.', '', 'g')) = e.verif_nuevo
             then 'con el 49'
           else 'DISTINTA (texto)'
         end as estado
    from esperado e
    left join pg_policies p on p.schemaname = e.esquema and p.tablename = e.tabla and p.policyname = e.politica
)
select estado, count(*) as politicas, string_agg(politica, ', ' order by politica) as cuales
  from estado
 group by estado
 order by 1;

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
)
select e.esquema, e.tabla, e.politica, e.orden, p.cmd, p.roles, p.permissive, p.qual, p.with_check
  from esperado e
  left join pg_policies p on p.schemaname = e.esquema and p.tablename = e.tabla and p.policyname = e.politica
 where to_regclass(format('%I.%I', e.esquema, e.tabla)) is not null
   and (p.policyname is null
        or md5(regexp_replace(regexp_replace(coalesce(p.qual, ''), '\s', '', 'g'), 'public\.', '', 'g'))
           || md5(regexp_replace(regexp_replace(coalesce(p.with_check, ''), '\s', '', 'g'), 'public\.', '', 'g'))
           not in (e.usando_antes || e.verif_antes, e.usando_nuevo || e.verif_nuevo))
 order by 1, 2, 3;

-- (5) otras políticas de public y storage
with conocidas(politica) as (values
  ('acc_ins'),
  ('acc_read'),
  ('alertas_read'),
  ('archivo_doc_leer'),
  ('archivo_doc_leer_dep'),
  ('archivo_doc_papelera'),
  ('archivo_doc_purgar'),
  ('archivo_doc_subir'),
  ('archivo_doc_subir_dep'),
  ('audit_read'),
  ('config_read'),
  ('config_write'),
  ('cruce_read'),
  ('cruce_write'),
  ('cuentas_eventos_read'),
  ('deps_ins'),
  ('deps_read'),
  ('deps_upd'),
  ('dir_ins'),
  ('dir_read'),
  ('dir_upd'),
  ('entes_ins'),
  ('entes_read'),
  ('entes_upd'),
  ('eventos_leer'),
  ('eventos_revisar'),
  ('hcargas_read'),
  ('hist_read'),
  ('inf_ins'),
  ('inf_read'),
  ('notif_ins'),
  ('notif_read'),
  ('pm_acc_del'),
  ('pm_acc_ins'),
  ('pm_acc_read'),
  ('pm_acc_upd'),
  ('pm_av_read'),
  ('pm_avisos_leer'),
  ('pm_hall_del'),
  ('pm_hall_ins'),
  ('pm_hall_read'),
  ('pm_hall_upd'),
  ('pm_inf_read'),
  ('pm_inf_write'),
  ('pm_planes_del'),
  ('pm_planes_ins'),
  ('pm_planes_read'),
  ('pm_planes_upd'),
  ('pm_pror_read'),
  ('pm_pror_write'),
  ('pm_rest_read'),
  ('pm_tras_read'),
  ('pm_tras_write'),
  ('profiles_read'),
  ('profiles_upd'),
  ('req_ins'),
  ('req_read'),
  ('req_upd'),
  ('tema_read'),
  ('tema_write'),
  ('archivo_borrar'),
  ('archivo_leer'),
  ('archivo_leer_dep'),
  ('archivo_subir'),
  ('archivo_subir_dep'),
  ('plantillas_borrar'),
  ('plantillas_leer'),
  ('plantillas_reemplazar'),
  ('plantillas_subir'),
  ('respaldos_leer'),
  ('soportes_ins'),
  ('soportes_ins_pm'),
  ('soportes_read')
)
select p.schemaname, p.tablename, p.policyname, p.cmd, p.roles, p.qual, p.with_check
  from pg_policies p
 where p.schemaname in ('public', 'storage')
   and p.policyname not in (select politica from conocidas)
 order by 1, 2, 3;

-- (6) quién ejecuta y si puede cambiar las políticas de cada tabla
select current_user as quien, c.oid::regclass::text as tabla, pg_get_userbyid(c.relowner) as dueno,
       pg_has_role(current_user, c.relowner, 'MEMBER') as puede_cambiar
  from pg_class c
 where c.oid in (select format('%I.%I', schemaname, tablename)::regclass
                   from pg_policies where schemaname in ('public', 'storage'))
 order by 2;

-- (7) conteos informativos
select (select count(*) from public.historico_requerimientos) as historico,
       (select count(*) from public.directorio) as directorio,
       (select count(*) from public.requerimientos) as requerimientos;
