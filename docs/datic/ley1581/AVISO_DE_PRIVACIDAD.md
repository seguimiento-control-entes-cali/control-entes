# Aviso de privacidad · Control de Entes

> **Construido en la 3.0; DATIC no lo ha revisado ni aprobado.** Se apoya en la política de tratamiento que la Alcaldía
> ya tiene publicada. El texto de la aplicación está en un solo archivo, `frontend/src/dominio/aviso-privacidad.ts`, y
> debe decir lo mismo que los §2 y §3. El correo para datos personales es provisional.

## 1. Para qué sirve este aviso y qué norma lo pide

- La Ley 1581 de 2012, art. 12, obliga al Responsable a informar al titular: (a) el tratamiento y su finalidad; (b) el
  carácter facultativo de responder preguntas sobre datos sensibles o de niños, niñas y adolescentes; (c) sus derechos;
  (d) la identificación, dirección física o electrónica y teléfono del Responsable.
- El Decreto 1074 de 2015, art. 2.2.2.25.3.2, prevé el aviso de privacidad cuando no es posible poner a disposición del
  titular la política completa; el aviso informa que la política existe y cómo consultarla, a más tardar al recolectar
  los datos.
- El art. 2.2.2.25.3.3 del mismo decreto fija el contenido mínimo del aviso:
  1. Nombre o razón social y datos de contacto del Responsable.
  2. Tratamiento al que se someterán los datos y su finalidad.
  3. Derechos del titular.
  4. Mecanismos para conocer la política de tratamiento y sus cambios sustanciales, y cómo consultarla.
  Si se recogen datos sensibles, el aviso debe decir que responder esas preguntas es facultativo. Divulgar el aviso no
  exime de dar a conocer la política.

La tabla del §4 muestra cómo el texto del §2 cumple cada elemento.

## 2. Texto completo (enlace «Aviso de privacidad» en la pantalla de ingreso y en «Mi cuenta»)

> **Aviso de privacidad · Control de Entes**
>
> **Responsable del tratamiento.** Alcaldía Distrital de Santiago de Cali, Centro Administrativo Municipal (CAM),
> Avenida 2 Norte # 10-70, Santiago de Cali. Teléfono 195 y +57 (602) 885 6173. Dependencia que administra esta
> aplicación: Oficina de la Secretaría Privada y Despacho del Alcalde. Correo para asuntos de datos personales:
> erika.torres@cali.gov.co.
>
> **Datos de quien usa la aplicación.** De los servidores públicos y contratistas que la usan: nombre, correo
> institucional (@cali.gov.co), rol, dependencia, contraseña (se guarda protegida: nadie puede leerla) y, si la activan,
> la clave de la verificación en dos pasos. También queda el registro de sus ingresos (fecha y hora, navegador y dirección
> IP, que es el número de la conexión a internet), de los archivos que descargan, de las acciones que realizan (auditoría)
> y de los errores de la aplicación mientras la usan.
>
> **Datos de otras personas.** De los titulares de dependencias y del gabinete: nombre, cargo, correo y número de celular
> institucional o de contacto. De quienes firman los planes de mejoramiento y de los responsables de sus acciones: nombre
> y cargo. De los titulares de los entes de control: nombre y cargo. Los documentos y textos de los requerimientos y de
> los planes pueden contener datos de otras personas cuando el ente de control o la dependencia los incluye.
>
> **Para qué.** Para registrar, asignar, hacer seguimiento y responder los requerimientos de los entes de control y los
> planes de mejoramiento de la Alcaldía; avisar a los responsables (correo y WhatsApp) sobre vencimientos; controlar el
> acceso por rol y dependencia y proteger las cuentas; dejar constancia verificable de quién hizo qué (auditoría); generar informes de gestión
> y conservar los documentos según las normas de archivo.
>
> **Sus derechos.** Conocer, actualizar y rectificar sus datos; pedir prueba de la autorización cuando esta sea
> necesaria; ser informado del uso de sus datos; presentar quejas ante la Superintendencia de Industria y Comercio
> después de agotar la consulta o el reclamo ante la Alcaldía; pedir la supresión o revocar la autorización cuando
> proceda (no procede si existe un deber legal de conservar el dato); y acceder gratis a sus datos.
>
> **Cómo ejercerlos.** Escriba a erika.torres@cali.gov.co. Las consultas se responden en máximo 10 días hábiles y los
> reclamos en máximo 15 días hábiles. Si hace falta más tiempo, le informaremos el motivo y la nueva fecha: hasta 5 días
> hábiles más para las consultas y hasta 8 para los reclamos (Ley 1581 de 2012, arts. 14 y 15).
>
> **Política de tratamiento.** Puede consultar la Política de Tratamiento de Datos Personales de la Alcaldía de Santiago
> de Cali en la página [Políticas de seguridad de la información y protección de datos
> personales](https://www.cali.gov.co/tic/publicaciones/1344/polticas-seguridad-de-la-informacin/) (cali.gov.co). Los
> cambios sustanciales de la política o de este aviso se informan en la pantalla de ingreso.
>
> **Datos sensibles.** La aplicación no pide datos sensibles ni datos de niños, niñas o adolescentes. Si un documento
> que usted carga los contiene, solo se tratan para la finalidad del requerimiento.
>
> Aviso de privacidad · Versión 1

## 3. Versión corta de la pantalla de ingreso

> La Alcaldía de Santiago de Cali trata sus datos (nombre, correo y registro de actividad y, según el caso, cargo y
> celular) para gestionar los requerimientos de los entes de control y los planes de mejoramiento, conforme a la Ley
> 1581 de 2012. Conozca sus derechos y la política de tratamiento en el **Aviso de privacidad** (enlace).

Dice «según el caso» porque de quien solo usa la aplicación no se guardan cargo ni celular (`supabase/01_schema.sql:45-53`).

## 4. Comprobación de los elementos mínimos (art. 2.2.2.25.3.3 del Decreto 1074 de 2015)

| Elemento | Dónde está en el texto del §2 | Estado |
| --- | --- | --- |
| 1. Responsable y datos de contacto | «Responsable del tratamiento» | Completo; el correo es provisional |
| 2. Tratamiento y finalidad | «Datos de quien usa la aplicación», «Datos de otras personas» y «Para qué» | Completo; finalidades por confirmar con DATIC |
| 3. Derechos del titular | «Sus derechos» | Completo (Ley 1581, art. 8) |
| 4. Mecanismos para conocer la política | «Política de tratamiento» | Completo: enlaza la página oficial; versión y acto que adopta la política, por verificar |
| Datos sensibles (facultativo) | «Datos sensibles» | La app no los pide; por verificar si aparecen en PDF o textos libres (`docs/LEY_1581_README.md` (repositorio privado control-entes-documentos), punto P16) |

## 5. De dónde salen los datos que se nombran (código)

| Dato del aviso | Tabla y columna | Fuente |
| --- | --- | --- |
| Nombre, correo, rol, dependencia de quien usa la app | `profiles.email`, `nombre`, `rol`, `dependencia_id`, `activo` | `supabase/01_schema.sql:45-53` |
| Registro de ingresos | `accesos.user_id`, `created_at` | `supabase/05_actividad_informes.sql:6-10` |
| Dirección IP y navegador de cada ingreso | `auth.sessions.ip` y `user_agent`; la IP también en `auth.mfa_challenges` y, para algunos eventos, en `auth.audit_log_entries` (tablas propias de Supabase Auth, no de los scripts) | Código público de Supabase Auth: `migrations/20231027141322_add_session_refresh_columns.up.sql`, `internal/models/refresh_token.go` (https://github.com/supabase/auth); documentación: https://supabase.com/docs/guides/auth/audit-logs |
| Contraseña y verificación en dos pasos | `auth.users.encrypted_password` (solo la huella bcrypt) y `auth.mfa_factors.secret` | Supabase Auth: https://supabase.com/docs/guides/auth/password-security; `migrations/20221003041349_add_mfa_schema.up.sql` del mismo código público |
| Errores de la aplicación | `eventos_sistema.usuario` (correo), `mensaje`, `detalle` | `supabase/17_respaldos_y_monitoreo.sql:27-36`, `:50-63` |
| Archivos que descarga | `descargas.usuario`, `ruta`, `creado` | `supabase/53_registro_descargas.sql:71-77` |
| Auditoría (quién hizo qué) | `audit_log.usuario`, `payload`, `cambios` | `supabase/01_schema.sql:153-164` |
| Titular de cada dependencia | `dependencias.secretario_nombre`, `correo`, `telefono`, `cargo_remitente` | `supabase/01_schema.sql:32-37`, `supabase/30_proyectar_respuesta.sql:17` |
| Directorio del gabinete | `directorio.nombre`, `cargo`, `telefono`, `correo` (celular también cifrado) | `supabase/04_directorio_notificaciones.sql:7-12`, `supabase/07_correo_institucional.sql:8`, `supabase/42_cifrado_celular.sql:98-100` |
| Firmantes de los planes | `pm_planes.representante_legal`, `ordenador_gasto`, `suscrito_nombre`, `suscrito_cargo`; `config.firmante_planes_nombre`, `firmante_planes_cargo` | `supabase/13_planes_mejoramiento.sql:26-27`, `supabase/43_registrar_suscripcion.sql:121-122`, `:134-136` |
| Responsable de cada acción | `pm_acciones.responsable` (texto libre) | `supabase/13_planes_mejoramiento.sql:66` |
| Avisos enviados | `notificaciones.destinatario`, `telefono`, `correo`, `mensaje` | `supabase/04_directorio_notificaciones.sql:18-26`, `supabase/07_correo_institucional.sql:13` |
| Titular del ente de control | `entes.titular_nombre`, `titular_cargo` | `supabase/30_proyectar_respuesta.sql:15-16` |
| Avisos por WhatsApp | Enlace `https://wa.me/<número>?text=…` que abre WhatsApp en el equipo del usuario | `frontend/src/dominio/notificaciones.ts:131-133`, `frontend/src/dominio/requerimientos.ts:238`, `frontend/src/features/directorio/PantallaDirectorio.tsx:284` |
| Correo de avisos | Funciones `resumen-semanal` y `avisos-planes` (servidor SMTP de Gmail; sin configurar en producción) | `supabase/functions/resumen-semanal/index.ts:176`, `supabase/functions/avisos-planes/index.ts:116` |

## 6. Dónde está en la aplicación

- **Pantallas de la 3.0:** debajo del formulario de ingreso (`frontend/src/features/sesion/PantallaIngreso.tsx`), el texto
  corto del §3 con el enlace que abre el texto completo del §2; el mismo enlace en «Mi cuenta y seguridad»
  (`frontend/src/features/sesion/MiCuenta.tsx`). La ventana es la misma del resto de la app
  (`frontend/src/features/sesion/AvisoPrivacidad.tsx`) y se cierra con Escape. Los usuarios lo ven cuando se publica la
  versión de la 3.0 que lo trae.
- **Un solo archivo:** el texto, la versión y los dos datos que pueden cambiar (el correo y el enlace de la política) están
  en `frontend/src/dominio/aviso-privacidad.ts`. Para cambiar el correo provisional se edita solo el campo `correo` de ese
  archivo, se sube `VERSION_AVISO` y se actualiza este documento.
- **Salvaguarda:** si el correo o el enlace quedan vacíos o no son de cali.gov.co, el aviso completo se oculta: nunca se ve
  un texto a medias. Lo comprueban `frontend/src/dominio/aviso-privacidad.test.ts` y
  `frontend/src/app/AvisoPrivacidad.test.tsx`, que también prueban que el enlace existe y abre el texto.
- **Sin conexión:** el texto viene dentro de la aplicación y se lee sin internet; la página de la política, que se abre en
  una pestaña nueva, sí la necesita.
- **Versión del aviso:** «Versión 1», visible al pie del texto completo, para poder demostrar qué texto estaba vigente.
- **Autorización:** según el art. 10, literal a, de la Ley 1581, no se requiere autorización para información requerida
  por una entidad pública en ejercicio de sus funciones legales. Si esa excepción cubre a cada grupo de titulares
  (usuarios, gabinete, titulares de entes, particulares citados) está por verificar (`docs/LEY_1581_README.md` (repositorio privado control-entes-documentos), punto
  P3): lo define DATIC, que pide concepto jurídico si lo considera necesario. Si se concluye que se necesita
  autorización para algún grupo, la app tendría que guardar la prueba (quién aceptó, qué versión y cuándo), lo que es
  un cambio de base de datos con script nuevo.

## 7. Por verificar

- Buzón institucional definitivo para datos personales: el correo del aviso es provisional (el correo
  `contactenos@cali.gov.co` aparece en cali.gov.co como «temporalmente fuera de servicio»).
- Versión vigente y acto administrativo que adopta la política. La página enlazada (consultada el 20-dic-2026) se titula
  «Políticas de seguridad de la información y protección de datos personales», trae el adjunto «Politica Tratamiento Datos
  Personales.pdf» con la descripción «2020» y fecha de publicación 08/11/2024; el PDF no se pudo leer de forma automática
  (respuesta 403). El aviso no los nombra (ver `docs/datic/ley1581/POLITICA_APLICADA_A_LA_APP.md` (repositorio privado control-entes-documentos) §1).
- Si la excepción del art. 10, literal a, cubre a todos los grupos de titulares (DATIC, con concepto jurídico si lo considera
  necesario).
- Si la aplicación debe nombrar a WhatsApp y a Gmail en el aviso (DATIC, con `docs/datic/ley1581/ENCARGADOS_Y_TRANSFERENCIA.md` (repositorio privado control-entes-documentos)).
- Revisión de este texto por DATIC.
