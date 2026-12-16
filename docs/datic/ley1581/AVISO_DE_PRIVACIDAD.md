# Aviso de privacidad · Control de Entes

> **Borrador para revisión de DATIC.** Se apoya en la política de tratamiento que la Alcaldía ya tiene. Ningún texto de
> este borrador se muestra en la aplicación hasta que DATIC termine su revisión. Lo que aparece como «por verificar» no
> se debe publicar sin completarlo.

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

## 2. Texto completo (para un enlace «Aviso de privacidad» en la pantalla de ingreso y en «Mi cuenta»)

> **Aviso de privacidad · Control de Entes**
>
> **Responsable del tratamiento.** Alcaldía Distrital de Santiago de Cali, Centro Administrativo Municipal (CAM),
> Avenida 2 Norte # 10-70, Santiago de Cali. Teléfono 195 y +57 (602) 885 6173. Dependencia que administra esta
> aplicación: Oficina de la Secretaría Privada y Despacho del Alcalde. Correo para asuntos de datos personales:
> [POR DEFINIR: buzón institucional que DATIC y la Oficina designen].
>
> **Qué datos tratamos.** De los servidores públicos y contratistas que usan la aplicación: nombre, correo institucional
> (@cali.gov.co), rol, dependencia y el registro de sus ingresos y de las acciones que realizan (auditoría). De los
> titulares de dependencias y del gabinete: nombre, cargo, correo y número de celular institucional o de contacto. De
> los titulares de los entes de control: nombre y cargo. Los documentos y textos de los requerimientos pueden contener
> datos de otras personas cuando el ente de control los incluye.
>
> **Para qué.** Para registrar, asignar, hacer seguimiento y responder los requerimientos de los entes de control y los
> planes de mejoramiento de la Alcaldía; avisar a los responsables (correo y WhatsApp) sobre vencimientos; controlar el
> acceso por rol y dependencia; dejar constancia verificable de quién hizo qué (auditoría); generar informes de gestión
> y conservar los documentos según las normas de archivo.
>
> **Sus derechos.** Conocer, actualizar y rectificar sus datos; pedir prueba de la autorización cuando esta sea
> necesaria; ser informado del uso de sus datos; presentar quejas ante la Superintendencia de Industria y Comercio
> después de agotar la consulta o el reclamo ante la Alcaldía; pedir la supresión o revocar la autorización cuando
> proceda (no procede si existe un deber legal de conservar el dato); y acceder gratis a sus datos.
>
> **Cómo ejercerlos.** Por los canales de atención de la Alcaldía [POR DEFINIR: canal exacto, ver
> `CANAL_DE_TITULARES.md`]. Las consultas se responden en máximo 10 días hábiles y los reclamos en máximo 15 días
> hábiles, prorrogables en los términos de la Ley 1581 de 2012 (arts. 14 y 15).
>
> **Política de tratamiento.** Puede consultar la Política de Tratamiento de Datos Personales de la Alcaldía de
> Santiago de Cali en [POR DEFINIR: enlace público que DATIC confirme; hoy se publica en
> https://www.cali.gov.co/tic/publicaciones/1344/polticas-seguridad-de-la-informacin/]. Los cambios sustanciales de la
> política o de este aviso se informan en esta misma pantalla.
>
> **Datos sensibles.** La aplicación no pide datos sensibles ni datos de niños, niñas o adolescentes. Si un documento
> que usted carga los contiene, solo se tratan para la finalidad del requerimiento.

## 3. Versión corta para la pantalla de ingreso (2-3 líneas)

> La Alcaldía de Santiago de Cali trata sus datos (nombre, correo, cargo, celular y registro de actividad) para
> gestionar los requerimientos de los entes de control y los planes de mejoramiento, conforme a la Ley 1581 de 2012.
> Conozca sus derechos y la política de tratamiento en el **Aviso de privacidad** (enlace).

Variante de 2 líneas, si el espacio no alcanza:

> Sus datos se tratan para gestionar requerimientos de entes de control y planes de mejoramiento (Ley 1581 de 2012).
> **Aviso de privacidad y sus derechos** (enlace).

## 4. Comprobación de los elementos mínimos (art. 2.2.2.25.3.3 del Decreto 1074 de 2015)

| Elemento | Dónde está en el texto del §2 | Estado |
| --- | --- | --- |
| 1. Responsable y datos de contacto | «Responsable del tratamiento» | Falta el buzón de datos personales (por definir) |
| 2. Tratamiento y finalidad | «Qué datos tratamos» y «Para qué» | Completo; finalidades por confirmar con DATIC |
| 3. Derechos del titular | «Sus derechos» | Completo (Ley 1581, art. 8) |
| 4. Mecanismos para conocer la política | «Política de tratamiento» | Falta confirmar el enlace oficial vigente |
| Datos sensibles (facultativo) | «Datos sensibles» | La app no los pide; por verificar si aparecen en PDF o textos libres (`docs/LEY_1581_README.md`, punto P16) |

## 5. De dónde salen los datos que se nombran (código)

| Dato del aviso | Tabla y columna | Fuente |
| --- | --- | --- |
| Nombre, correo, rol, dependencia de quien usa la app | `profiles.email`, `nombre`, `rol`, `dependencia_id`, `activo` | `supabase/01_schema.sql:45-53` |
| Registro de ingresos | `accesos.user_id`, `created_at` | `supabase/05_actividad_informes.sql:6-10` |
| Auditoría (quién hizo qué) | `audit_log.usuario`, `payload`, `cambios` | `supabase/01_schema.sql:153-164` |
| Titular de cada dependencia | `dependencias.secretario_nombre`, `correo`, `telefono` | `supabase/01_schema.sql:32-37` |
| Directorio del gabinete | `directorio.nombre`, `telefono` | `supabase/04_directorio_notificaciones.sql:7-12` |
| Avisos enviados | `notificaciones.destinatario`, `telefono`, `mensaje` | `supabase/04_directorio_notificaciones.sql:18-26` |
| Titular del ente de control | `entes.titular_nombre`, `titular_cargo` | `supabase/30_proyectar_respuesta.sql:15-16` |
| Avisos por WhatsApp | Enlace `https://wa.me/<número>?text=…` que abre WhatsApp en el equipo del usuario | `frontend/src/dominio/notificaciones.ts:131-133`, `frontend/src/dominio/requerimientos.ts:238` |
| Correo de avisos | Funciones `resumen-semanal` y `avisos-planes` (servidor SMTP de Gmail; sin configurar en producción) | `supabase/functions/resumen-semanal/index.ts:176`, `supabase/functions/avisos-planes/index.ts:116` |

## 6. Dónde va en la aplicación (propuesta técnica, sin implementar)

- **3.0:** debajo del formulario de `frontend/src/features/sesion/PantallaIngreso.tsx`, el texto corto del §3 con un
  enlace que abre el texto completo del §2 en una ventana; el mismo enlace en «Mi cuenta»
  (`frontend/src/features/sesion/MiCuenta.tsx`). El texto se guarda en un solo archivo de la app para cambiarlo sin
  tocar pantallas, y lleva su prueba automática (que el enlace exista y abra el texto).
- **Versión del aviso:** se recomienda numerar el aviso (por ejemplo «versión 1») y mostrar la versión al pie, para
  poder demostrar qué texto estaba vigente en cada momento.
- **Autorización:** según el art. 10, literal a, de la Ley 1581, no se requiere autorización para información requerida
  por una entidad pública en ejercicio de sus funciones legales. Si esa excepción cubre a cada grupo de titulares
  (usuarios, gabinete, titulares de entes, particulares citados) está por verificar (`docs/LEY_1581_README.md`, punto
  P3): lo define DATIC, que pide concepto jurídico si lo considera necesario. Si se concluye que se necesita
  autorización para algún grupo, la app tendría que guardar la prueba (quién aceptó, qué versión y cuándo), lo que es
  un cambio de base de datos con script nuevo.

## 7. Por verificar

- Buzón o canal institucional para datos personales (el correo `contactenos@cali.gov.co` aparece en cali.gov.co como
  «temporalmente fuera de servicio»).
- Enlace oficial vigente de la Política de Tratamiento de Datos Personales y número del decreto que la adopta (ver
  `POLITICA_APLICADA_A_LA_APP.md` §1).
- Si la excepción del art. 10, literal a, cubre a todos los grupos de titulares (DATIC, con concepto jurídico si lo considera
  necesario).
- Si la aplicación debe nombrar a WhatsApp y a Gmail en el aviso (DATIC, con `ENCARGADOS_Y_TRANSFERENCIA.md`).
