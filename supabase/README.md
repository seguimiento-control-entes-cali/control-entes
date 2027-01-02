# supabase/ · base de datos (PostgreSQL en Supabase)

| Contenido | Qué es |
|---|---|
| `01_…sql` a `67_…sql` (el 59 se cerró sin unir; el 67 programa una tarea y no va en el 00) | Scripts numerados, en orden. Cada cambio de base es un script nuevo, idempotente y con consulta de verificación al final |
| `00_instalar_todo.sql` | **Generado**, no se edita a mano: `node scripts/generar-instalador.mjs`. Une todos los `NN_*.sql` en una sola transacción, salvo los de `EXCLUIDOS` (`scripts/generar-instalador.mjs:32`): 11 (datos reales), 15 (ya no hace nada), 21, 25 y 38 (programan tareas; se ejecutan aparte), 42 (cifrado del celular: necesita el secreto `ce_clave_celular` de Vault; ver `docs/backend/SCRIPT_42_CIFRADO_CELULAR.md` (repositorio privado control-entes-documentos)), 57 (completa datos de una base en uso) y 67 (programa la tarea del aviso de requerimientos, siempre desactivada) |
| `consultas/` | Consultas de solo lectura (`huella_esquema.sql`, `medir_p16_textos.sql`, `medir_p20_nombres.sql`, `medir_p22_indices.sql`) y `lectura_previa_39_40.sql` (solo lectura, antes de ejecutar el 39 y el 40), `deshacer_39.sql` y `deshacer_40.sql` (reversas de los scripts 39 y 40: se ejecutan solo con la aprobación de Erika, primero el 40), `lectura_previa_42.sql` y `deshacer_42.sql` (lectura previa y reversa del 42; la reversa apaga sus disparadores y vacía las columnas cifradas, sin tocar `telefono`; repetir el 42 lo deja como antes), `lectura_previa_44.sql` y `deshacer_44.sql` (lectura previa y reversa del 44; si se deshace el 39, antes se deshace el 44), `lectura_previa_45.sql` y `deshacer_45.sql` (lectura previa y reversa del 45; la reversa vuelve a abrir los hallazgos), `lectura_previa_46.sql` y `deshacer_46.sql` (lectura previa y reversa del 46; la reversa vuelve a abrir el hallazgo S-1), `lectura_previa_47.sql` y `deshacer_47.sql` (lectura previa y reversa del 47; la reversa vuelve a abrir el riesgo de la ruta ajena; si se deshace el 39 o el 40, antes se deshace el 47), `lectura_previa_43.sql` y `deshacer_43.sql` (lectura previa y reversa del 43; la reversa desactiva el disparador y conserva las columnas), `lectura_previa_48.sql` y `deshacer_48.sql` (lectura previa y reversa del 48; la reversa desactiva el disparador y vuelve a abrir la observación O1), `lectura_previa_51.sql` y `deshacer_51.sql` (lectura previa y reversa del 51; la reversa desactiva el disparador, quita a authenticated la carga del PDF y conserva la columna), `lectura_previa_49.sql` y `deshacer_49.sql` (lectura previa y reversa del 49; la reversa devuelve las 71 políticas a su texto de antes, sin cambiar quién ve qué; si se deshace el 39 o el 46, antes se deshace el 49: la reversa del 46 no reconoce la política envuelta y se detiene, y la del 39 la reescribiría y dejaría al 49 y a su reversa sin reconocer esas políticas), `lectura_previa_50.sql` y `deshacer_50.sql` (lectura previa y reversa del 50; la reversa desactiva sus tres disparadores y devuelve `pm_importar` a la versión del 39; si se deshace el 39 o el 40, antes se deshace el 50), `lectura_previa_52.sql` y `deshacer_52.sql` (lectura previa y reversa del 52; la reversa desactiva los dos disparadores de `config`), `lectura_previa_53.sql` y `deshacer_53.sql` (lectura previa y reversa del 53; la reversa quita los permisos de registrar y conserva la tabla y lo registrado), `lectura_previa_54.sql` y `deshacer_54.sql` (lectura previa y reversa del 54; la reversa devuelve los permisos de antes; si se repite un script que reemplaza alguna de sus 11 funciones, se repite el 54), `lectura_previa_55.sql` y `deshacer_55.sql` (lectura previa y reversa del 55; si se deshace el 50, antes se deshace el 55), `hallazgos_sin_dependencia.sql` (hallazgos sin dependencia y cómo se completa cada uno), `lectura_previa_57.sql` y `deshacer_57.sql` (lectura previa y reversa del 57; la reversa solo devuelve los hallazgos que siguen con la dependencia que puso el 57 y pide el «sí» de Erika), `lectura_previa_58.sql` y `deshacer_58.sql` (lectura previa y reversa del 58; la reversa devuelve `cargar_historico` a la del 16, letra por letra), `lectura_previa_60.sql` y `deshacer_60.sql` (lectura previa y reversa del 60; la reversa devuelve `pm_borrado_guard` a la del 13 y desactiva el disparador del cierre, y conserva columnas, tabla, funciones y lo anotado), `lectura_previa_61.sql` y `deshacer_61.sql` (lectura previa y reversa del 61; la reversa se detiene si ya hay radicados «E-2026-123456» o de 16 dígitos creados en la app), `lectura_previa_62.sql` y `deshacer_62.sql` (lectura previa y reversa del 62; la reversa quita a authenticated la función de corregir, deja los datos corregibles como antes del 62 y la guarda activa sobre las columnas de la corrección, y conserva las columnas y lo anotado), `lectura_previa_63.sql` y `deshacer_63.sql` (lectura previa y reversa del 63; la reversa quita a authenticated la función de reabrir y deja la guarda activa sobre las columnas de la reapertura, y conserva las columnas, lo anotado y los requerimientos que ya se reabrieron), `lectura_previa_64.sql` y `deshacer_64.sql` (lectura previa y reversa del 64; la lectura previa cuenta los repetidos que ya hubiera; la reversa devuelve `sembrar_desde_historico` a la del 22, letra por letra), `lectura_previa_65.sql` y `deshacer_65.sql` (lectura previa y reversa del 65; la lectura previa cuenta los motivos ya guardados sin texto; la reversa devuelve sus cinco funciones a las del 60, 62 y 63, letra por letra, y conserva la restricción nueva de `pm_motivos`) y `pdf_sueltos.sql` (archivos de «soportes» y «archivo» que ningún registro usa), y `deshacer_28.sql`, la reversa del script 28 para emergencias (solo con aprobación expresa) |
| `functions/` | Funciones del servidor: `avisos-planes`, `avisos-requerimientos`, `gestion-cuentas`, `respaldo`, `resumen-semanal` |
| `huella_esquema.json` | Huella del esquema calculada desde los scripts (`npm run bd:huella` en `frontend/`); la usan el frontend y el backend (`backend/src/control_entes/herramientas/esquema_conocido.py:34`) |

Huecos en la numeración: el 11 no se versiona porque lleva datos reales (`docs/DESPLIEGUE.md:6-7`); el 35 está
reservado para el teléfono cifrado, aún por hacer (`docs/PLAN_EJECUCION_HOJA_DE_RUTA.md` (repositorio privado control-entes-documentos), tareas C1 y C2). El 42 (cifrado del
celular) existe y no se ha ejecutado en ninguna base: exige crear antes el secreto `ce_clave_celular` en Vault
(`docs/backend/SCRIPT_42_CIFRADO_CELULAR.md` (repositorio privado control-entes-documentos)).
El 43 («Registrar la suscripción», decisión de Erika del 5-dic-2026; `docs/backend/SCRIPT_43.md` (repositorio privado control-entes-documentos)): `pm_planes` guarda nombre y
cargo de quien firmó el plan y quién registró la suscripción en la app y cuándo; al pasar el plan a «en ejecución» con sesión
de usuario se exigen nombre y cargo (disparador `trg_pm_suscripcion_registro`, después de la regla H1 del 40). Requiere el 40.
El 51 (las dos firmas del PM_01, decisión de Erika del 8-dic-2026; `docs/backend/SCRIPT_51.md` (repositorio privado control-entes-documentos)): con todos los hallazgos
validados el plan vuelve a la dependencia, que carga el PDF firmado con `pm_cargar_plan_firmado` (columna nueva
`pm_planes.plan_firmado_doc_id`); en un PM_01 la suscripción solo se registra con el nombre del ordenador del gasto y ese PDF
(disparador `trg_pm_suscripcion_registro_firmas`, después del 43). Requiere el 43; se deja el 43 sin cambios.
El 46 (hallazgo S-1 de `docs/datic/SEGURIDAD.md` (repositorio privado control-entes-documentos)): los PDF del depósito `soportes` solo los lee quien ve el requerimiento
o el avance al que pertenecen, el Super administrador (también los huérfanos) y quien los subió; no depende del 45.
El 47 (riesgo residual del 46, `docs/backend/VALIDACION_SCRIPT_46.md` (repositorio privado control-entes-documentos) §5): `cerrar_requerimiento` y `pm_reportar_avance`
solo aceptan un PDF que la misma cuenta subió al depósito `soportes` (owner), con el formato de ruta de la app y que
ningún otro registro usa; sin PDF todo sigue igual. Requiere el 39 y el 40; se recomienda después del 46.
El 48 (observación O1 de `docs/backend/VALIDACION_PR_113.md` (repositorio privado control-entes-documentos) §3): una cuenta inactiva solo pasa a activa por la función
`gestion-cuentas` (service_role) o por el dueño de la base; con sesión de usuario, ni el Super administrador la activa
escribiendo en `profiles` (disparador `trg_profiles_activar_guard`). Desactivar y cambiar rol o dependencia siguen igual.
El 49 (hallazgo de la prueba de carga B-44, `docs/backend/SCRIPT_49.md` (repositorio privado control-entes-documentos)): 71 de las 72 políticas RLS que llaman `current_rol()`,
`current_dep()`, `current_dep_name()` o `auth.uid()` pasan a `(select …)`, para que PostgreSQL las calcule una vez por
consulta y no una vez por fila (`pm_acc_read` se deja igual a propósito: con la subconsulta, escribir en `pm_acciones` daría
«infinite recursion»). Quién ve y quién hace qué no cambia; usa `alter policy` (no borra ni crea políticas).
El 50 (auditoría experta de planes, `docs/backend/SCRIPT_50.md` (repositorio privado control-entes-documentos)): integridad del hallazgo y de la acción. La dependencia solo
cambia su análisis de causa (no el texto de la Contraloría), nadie pasa hallazgos ni acciones a otro plan u hallazgo, la
dependencia del hallazgo la asignan Control Interno o el Super administrador en borrador o devuelto, la observación de Control
Interno la cierra Control Interno, la base pone la fecha de la observación y quién verificó el DACI, los documentos de la
dependencia exigen plan, requerimiento y archivo propios, y `pm_importar` no deja que una dependencia asigne hallazgos a
otra. Tres disparadores nuevos (`…_z50_integridad`) y `pm_importar`; no toca políticas (las del 49 siguen igual).
El 52 (hallazgo S-3 de `docs/datic/SEGURIDAD.md` (repositorio privado control-entes-documentos)): los cambios de ajustes de `config` entran a la auditoría encadenada con
`audit_trigger` (disparadores `trg_audit_config` y `trg_audit_config_upd`); las marcas de ejecución de las funciones
(`*_ultimo` y sus detalles) no, porque ya quedan en `eventos_sistema`. Requiere el 01 (y el 41 para el celular oculto).
El 53 (S-3, segunda parte): tabla `descargas` auditada y función `registrar_descarga(p_deposito, p_ruta)`, `security invoker`,
que solo registra objetos de Storage que quien llama puede leer según las políticas vigentes de cada depósito. La 3.0 la
llama antes de cada descarga. Requiere 01, 27 y 41. El 52 y el 53 se ejecutaron en prueba y en
producción el 16-dic-2026 (`docs/backend/EJECUCION_SCRIPTS_52_53.md` (repositorio privado control-entes-documentos)).
El 54 (QA-2 y QA-5; `docs/backend/SCRIPT_54.md` (repositorio privado control-entes-documentos)): permisos mínimos. `anon` queda sin permisos sobre tablas, vistas y
secuencias; las cuentas con sesión, solo con leer, insertar, actualizar y borrar (sin vaciar tablas, que no pasa por las
políticas ni por la auditoría); lo mismo para lo que se cree después. Las 11 funciones de disparador quedan con
`search_path` fijo y sin ejecución directa. Requiere 01 a 51. Ejecutado en prueba y en producción
(`docs/backend/EJECUCION_SCRIPT_54.md` (repositorio privado control-entes-documentos)), igual que el 50 (`docs/backend/EJECUCION_SCRIPT_50.md` (repositorio privado control-entes-documentos)).
El 55 (`docs/backend/SCRIPT_55.md` (repositorio privado control-entes-documentos)): Control Interno o el Super administrador pueden completar la dependencia que le falta a un
hallazgo validado (de vacía a una de las que tienen acciones en él, sin cambiar otro dato). Y **toda función nueva nace sin
ejecución para la app**: el script que la cree debe darla de forma expresa (`grant execute on function … to authenticated`).
Requiere 01 a 50.

Script 45 (7-dic-2026): toda cuenta nueva nace inactiva (la activa el Super administrador en Gestión de cuentas) y anon
ya no ejecuta funciones security definer. Recomendaciones que el 45 NO hace:
- Registro público de Supabase Auth: está CERRADO en la configuración de los dos proyectos (`docs/datic/GOBIERNO_Y_OPERACION.md` (repositorio privado control-entes-documentos)
  §6.1). Las cuentas nacen solo por invitación; el 45 es la segunda barrera. En una instalación nueva hay que cerrarlo a mano
  (`docs/datic/INSTALACION_Y_MIGRACION.md` (repositorio privado control-entes-documentos) §3.4).
- Fijar `search_path`: lo hizo el 54 en las 11 funciones de disparador. Quedan 4 a propósito (`org_key`, `pm_interno`,
  `pm_misma_operacion` y `pm_resolucion_de`): son SQL que PostgreSQL expande en línea y fijarlo lo impide; ninguna es
  security definer.
- Las 21 funciones security definer que authenticated puede ejecutar son las RPC del negocio (revisan el rol por dentro)
  y las 6 que usan las políticas y la app: se dejan; el asesor las marca como aviso.

El 56 (AD-43): `respaldo_lote()` admite la tabla `descargas` (53) y así entra en la copia de seguridad. Va **antes** de desplegar la
función `respaldo`; detalle en [docs/RESPALDOS.md](../docs/RESPALDOS.md). Toda tabla nueva debe entrar en la copia o en la lista de
exclusiones con su razón: lo exige `tests/respaldo.test.cjs`.

El 57 completa datos, no esquema: pone a los hallazgos validados sin dependencia la de sus acciones cuando todas son de la misma
(sin usuario, auditado, con un evento `script-57` para la reversa). No va en el 00; detalle en
`docs/backend/SCRIPT_57.md` (repositorio privado control-entes-documentos).

El 58 (AD-35 para la 3.0): `cargar_historico` toma al empezar el mismo candado de aviso que el backend (7270, 1); si otra
sesión está cargando, se detiene al instante con «Hay otra carga del Excel de control en curso; intente de nuevo en unos
segundos.». El resto de la función, sus permisos, dueño, `security definer` y `search_path` quedan iguales al 16. Va en el 00;
detalle en `docs/backend/SCRIPT_58.md` (repositorio privado control-entes-documentos).

El 60 (decisión de Erika del 20-dic-2026): cerrar un plan y eliminar un plan, hallazgo o acción exigen un motivo de 10 a
1000 caracteres, también por la API. El cierre anota quién y cuándo en `pm_planes` (`cierre_*`). Cada eliminación anota su
motivo en `pm_motivos`, cuyas filas entran a la auditoría encadenada. `pm_eliminar_con_motivo` borra con los permisos de
quien llama y `pm_papelera_con_motivo` muestra el motivo en la papelera. Roles y estados, iguales. Va en el 00; orden de
despliegue en `docs/backend/SCRIPT_60.md` (repositorio privado control-entes-documentos).

El 61: la restricción `requerimientos_radicado_fmt` acepta los tres formatos del radicado de entrada (2026EE004812,
E-2026-123456 y 16 dígitos seguidos), los mismos de `FORMATOS_RADICADO` de la 3.0 y del backend. Quita y vuelve a crear la
restricción en una sola transacción (PostgreSQL no deja cambiarla de otra forma): va en el SQL Editor, no con el conector, y con
el «sí» de Erika. Va en el 00; detalle en `docs/backend/SCRIPT_61.md` (repositorio privado control-entes-documentos).

El 62 (decisión de Erika del 27-dic-2026): solo el Super administrador (activo y con su código) corrige un requerimiento
registrado en la app, con motivo de 10 a 1000 caracteres: radicado, ente, dependencia, asunto, fecha de recibo y de
vencimiento, con la función `corregir_requerimiento`. La base anota quién y cuándo (`correccion_motivo`, `corregido_*`) y la
auditoría encadenada guarda en el mismo registro el antes, el después y el motivo. Una escritura directa de esos datos se
rechaza. El estado de cierre, el ORFEO de salida y el PDF no se corrigen. Sin la palabra que el conector rechaza. Va en el 00;
detalle en `docs/backend/SCRIPT_62.md` (repositorio privado control-entes-documentos).

El 63 (decisión de Erika del 27-dic-2026: «un cierre errado se reabre con motivo»): solo el Super administrador (activo y con
su código) reabre un requerimiento cerrado, con motivo de 10 a 1000 caracteres, con la función `reabrir_requerimiento`. Vuelven
a quedar vacíos el ORFEO de salida, la fecha de cierre y la ruta y huella del PDF; el PDF no se borra del depósito. La base
anota quién y cuándo (`reapertura_motivo`, `reabierto_*`) y la auditoría encadenada guarda en el mismo registro el antes, el
después y el motivo. Vale para los registrados en la app y para los del Excel cerrados en la app. Se puede cerrar otra vez con
un PDF nuevo. Sin la palabra que el conector rechaza. Va en el 00; detalle en
`docs/backend/SCRIPT_63.md` (repositorio privado control-entes-documentos).

El 64 (hallazgo del validador del PR #265): `sembrar_desde_historico` (la que llama la carga del Excel de control) ya no
siembra un caso abierto del histórico cuyo ORFEO de entrada o radicado del ente, sin espacios y en mayúsculas (la misma regla
de unión de la 3.0), ya está registrado a mano en la app. Lo demás de la siembra queda igual. No borra los repetidos que ya
hubiera (la lectura previa los cuenta). Sin las palabras que el conector rechaza. Va en el 00; detalle en
`docs/backend/SCRIPT_64.md` (repositorio privado control-entes-documentos).

El 65 (observación O-2 del PR #266): cerrar un plan, eliminar un plan, hallazgo o acción, corregir y reabrir un requerimiento
recortan el motivo quitando al principio y al final todo espacio en blanco (saltos de línea, tabuladores y los espacios
Unicode que quitan trim() de JavaScript y strip() de Python), no solo el espacio común: un motivo de solo saltos de línea ya
no pasa por la API directa. Mismos mensajes, permisos y seguridad; restricción nueva en `pm_motivos` con la misma regla. Si se
repite el 60, el 62 o el 63, se repite el 65 después. Sin las palabras que el conector rechaza. Va en el 00; detalle en
`docs/backend/SCRIPT_65.md` (repositorio privado control-entes-documentos). Ejecutado en prueba y en producción el 29-dic-2026.

El 66 (decisión de Erika del 28-dic-2026): aviso de vencimiento de REQUERIMIENTOS por correo, con su propia casilla
`config.avisos_req_activo` (apagada por defecto) y el correo del enlace de Control Interno en `config.avisos_req_copia_ci`
(vacío por defecto; solo un correo @cali.gov.co; lo escribe el Super administrador en Configuración). La tabla
`req_avisos` anota cada aviso enviado (requerimiento, tipo previo/vencido/copia_ci y fecha límite, única) para no repetirlo;
la leen solo el Super administrador y Control Interno y no la escribe ninguna cuenta de la app (solo la función
`avisos-requerimientos`). No depende del 24 (producción no tiene `pm_avisos`). `req_avisos` entra en la copia de seguridad
(el 66 amplía `respaldo_lote` del 60, como el 60 hizo con `pm_motivos`): sin ella, tras restaurar una copia se repetirían
avisos ya enviados. Después del 66 se vuelve a desplegar la función `respaldo`; si el 60 no está, el 66 no toca la copia
(`copia_con_avisos` en false) y basta repetirlo después del 60. Sin las palabras que el conector rechaza.
Va en el 00. El 67 programa la tarea `avisos-requerimientos` de lunes a viernes 8:00 a. m. de Colombia (`0 13 * * 1-5`; antes 7:05), SIEMPRE
desactivada (igual que el 25); no va en el 00. Detalle en `docs/backend/SCRIPT_66.md` (repositorio privado control-entes-documentos).
Ejecutado en control-entes-prueba el 29-dic-2026; producción pendiente.

El 68 (decisión de Erika del 29-dic-2026): por ahora el aviso de vencimiento de requerimientos va SOLO al enlace de Control
Interno. Agrega `config.avisos_req_a_dependencias` (false por defecto = solo Control Interno; true = también a cada dependencia
con copia al Super administrador, como el 66). Solo el Super administrador la cambia y queda en la auditoría. Requiere el 66.
Sin la columna, la función `avisos-requerimientos` también envía solo a Control Interno. Va en el 00; sin reversa (basta
dejar la columna en true o false). Detalle en `docs/backend/SCRIPT_68.md` (repositorio privado control-entes-documentos). Sin ejecutar.

El 69 (decisión de Erika del 29-dic-2026): la copia al enlace de Control Interno trae también los requerimientos VENCIDOS sin
respuesta (los del mes; a inicios de mes, también los de la última semana del anterior), con su dependencia y los días que
lleva vencido cada uno, una sola vez por fecha límite. Cambia solo la restricción `req_avisos_tipo_check` para aceptar el tipo
`copia_ci_vencido`; no cambia datos ni enciende las dependencias. Requiere el 66 y el 68. Lleva «drop constraint»: se pega
en el SQL Editor. Va en el 00. Detalle en `docs/backend/SCRIPT_69.md` (repositorio privado control-entes-documentos). Sin ejecutar.

El 70 (decisión de Erika del 29 y 30-dic-2026): «Cerrar con ORFEO». La Super administradora (o el SQL Editor y el conector, sin
usuario, como el 57) cierra uno o varios requerimientos ABIERTOS con el radicado ORFEO de respuesta, SIN PDF, con un motivo
obligatorio, todo o nada (`revisar_cierre_orfeo` y `cerrar_con_orfeo`). Un ORFEO de entrada se busca en cada número del 2.º
campo de `hist_key` (puede traer dos separados por « - »). Si se respondió como ANEXO, sin radicado de salida, la línea lleva
`SIN_RADICADO` y una nota obligatoria: queda `orfeo_salida` nulo y la nota en `cierre_orfeo_nota`. Agrega 5 columnas
`cierre_orfeo_*` y la guarda `trg_req_z70_cierre_orfeo`, que además rechaza para todos un cerrado sin radicado y sin nota
(la regla `requerimientos_cierre_ok` del 01 no lo impedía). No cambia datos. Sin «drop»: va con el conector. Lectura previa:
`consultas/lectura_previa_70.sql`; reversa: `consultas/deshacer_70.sql`. Va en el 00. Detalle en
`docs/backend/SCRIPT_70.md` (repositorio privado control-entes-documentos). Sin ejecutar.

El 71 (pedido de Erika del 30-dic-2026): «Conectar con ORFEO». Tabla `orfeo_solicitudes` (cola de revisiones de ORFEO,
una sola activa a la vez, con auditoría; entra en la copia diaria: `respaldo_lote` del 66 con la tabla nueva, y después se
vuelve a desplegar la función `respaldo`). El Super
administrador con su código y Control Interno la piden desde el Centro de mando (`solicitar_revision_orfeo`); el asistente
la toma y la termina SIN USUARIO, desde el SQL Editor o el conector (`tomar_solicitud_orfeo` y
`terminar_solicitud_orfeo`, solo service_role y sin usuario). Además abre «Cerrar con ORFEO» del 70 a Control Interno
(`revisar_cierre_orfeo` y `cerrar_con_orfeo` reemplazadas, con guarda de huella que acepta solo la versión del 70 o la
del 71). Requiere el 70. Si se vuelve a ejecutar el 70, ejecutar el 71 después. No cambia datos. Sin «drop»: va con el
conector. Lectura previa: `consultas/lectura_previa_71.sql`; reversa: `consultas/deshacer_71.sql`. Va en el 00. Detalle
en `docs/backend/SCRIPT_71.md` (repositorio privado control-entes-documentos). Sin ejecutar.

El 72 (decisión de Erika del 30-dic-2026): la copia al enlace de Control Interno deja de mandar a diario los vencidos sin
respuesta y los «Ya respondidos»: van en UN resumen cada 5 días calendario desde el último resumen enviado (si ese día no es
hábil, el siguiente día hábil); lo que vence en 2 días hábiles sigue saliendo el día que toca, en el mismo correo si coincide.
Agrega `config.avisos_req_ultimo_resumen` (date, vacía). No cambia datos. Requiere el 66 y el 68. Sin «drop»: va con el
conector. Lectura previa: `consultas/lectura_previa_72.sql`; reversa: `consultas/deshacer_72.sql`. Va en el 00. Detalle en
`docs/backend/SCRIPT_72.md` (repositorio privado control-entes-documentos). Sin ejecutar.

Instalar como está producción, sin el 24 (el 37 va: se ejecutó en producción el 27-dic-2026): `node scripts/generar-instalador.mjs --como-produccion`.

Cómo se ejecutan (regla de las instrucciones del proyecto): primero en `control-entes-prueba`, después en
producción, con lectura previa y verificación. Instalación y orden: [docs/DESPLIEGUE.md](../docs/DESPLIEGUE.md);
copias: [docs/RESPALDOS.md](../docs/RESPALDOS.md); tablas: [docs/MODELO_DE_DATOS.md](../docs/MODELO_DE_DATOS.md).
