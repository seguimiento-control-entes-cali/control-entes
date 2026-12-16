# Política de tratamiento aplicada a Control de Entes

> **Borrador para revisión de DATIC.** Incluye la parte técnica (medidas de seguridad, encargados y ubicación de
> los datos). Este documento no reemplaza la Política de Tratamiento de Datos Personales de la Alcaldía: explica cómo
> se aplica a la base de datos de esta aplicación. Donde la política de la Alcaldía diga algo distinto, prevalece la
> política.

## 1. Política de la Alcaldía que se aplica

| Punto | Lo verificado | Fuente |
| --- | --- | --- |
| Existe una política de tratamiento de datos personales de la Alcaldía | Sí. La página de la Alcaldía publica «Política de Tratamiento de Datos Personales» y «Política de Seguridad de la Información» | https://www.cali.gov.co/tic/publicaciones/1344/polticas-seguridad-de-la-informacin/ |
| Acto que la adopta | Un **decreto** «sobre la adopción de la política de tratamiento de datos personales de la Alcaldía de Santiago de Cali», con fecha de expedición 23/08/2021 según la ficha del portal | https://www.cali.gov.co/publicaciones/169402/participacion-y-consulta-ciudadana-de-proyectos-normas-politicas-o-programa/ |
| Número del decreto | **Por verificar.** La ficha no muestra el número y el PDF responde «403 Forbidden» a la descarga automática; se debe abrir en un navegador y anotar el número | misma página |
| La Administración aplica NTC ISO/IEC 27001 | La página de políticas dice que la Administración Central implementa la NTC ISO/IEC 27001 dentro de su sistema de gestión | página de políticas (arriba) |
| Canales de atención a la ciudadanía | Virtual, telefónico (195; +57 602 885 6173, 885 6174, 885 6178; 01 8000 222 195), presencial (CAM, Avenida 2 Norte # 10-70) y chat. El correo `contactenos@cali.gov.co` figura como «temporalmente fuera de servicio» | https://www.cali.gov.co/participacion/publicaciones/136949/ |

Contenido de la política que falta confirmar contra el texto del decreto (por verificar con DATIC, no se pudo leer el
PDF): área que atiende consultas y reclamos de datos personales, finalidades generales, transferencia internacional y
vigencia de las bases de datos.

## 2. Marco legal verificado

| Norma | Lo que se aplica aquí | Texto oficial consultado |
| --- | --- | --- |
| Ley 1581 de 2012, art. 3 | Definiciones de Responsable (decide sobre la base y el tratamiento) y Encargado (trata por cuenta del Responsable) | Gestor normativo de Función Pública: https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=49981 |
| Ley 1581, art. 4 literal g | Principio de seguridad: medidas técnicas, humanas y administrativas | ídem |
| Ley 1581, art. 8 | Derechos del titular | ídem |
| Ley 1581, art. 10 literal a | No se requiere autorización para información requerida por entidad pública en ejercicio de sus funciones legales | ídem |
| Ley 1581, art. 12 | Deber de informar al titular | ídem |
| Ley 1581, arts. 14 y 15 | Consultas: 10 días hábiles, prórroga de hasta 5. Reclamos: 15 días hábiles, prórroga de hasta 8; leyenda «reclamo en trámite» en máximo 2 días hábiles | ídem |
| Ley 1581, art. 16 | El titular debe agotar la consulta o el reclamo ante el Responsable antes de acudir a la SIC | ídem |
| Ley 1581, art. 17 literales d, k, n | Seguridad; manual interno de políticas y procedimientos; informar a la SIC las violaciones a los códigos de seguridad | ídem |
| Ley 1581, art. 26 | Transferencia internacional solo a países con nivel adecuado, salvo excepciones | ídem |
| Decreto 1074 de 2015, arts. 2.2.2.25.3.1 a 2.2.2.25.3.3 | Contenido de la política y del aviso de privacidad | https://cancilleria.gov.co/sites/default/files/Normograma/docs/decreto_1074_2015_pr025.htm |
| Decreto 1074 de 2015, arts. 2.2.2.25.2.6 y 2.2.2.25.2.8 | La supresión no procede si hay deber legal de permanecer en la base; los datos se tratan solo el tiempo razonable y necesario | ídem |
| Decreto 1074 de 2015, arts. 2.2.2.25.5.1 y 2.2.2.25.5.2 | Transmisión a Encargados: no requiere informar ni consentimiento si hay contrato de transmisión con las cláusulas mínimas | https://cancilleria.gov.co/sites/default/files/Normograma/docs/decreto_1074_2015_pr026.htm |
| Ley 1712 de 2014, arts. 9 lit. c, 6 lit. c y 18 lit. a | Publicar directorio con cargo, correo y teléfono del despacho; información clasificada; intimidad «bajo las limitaciones propias que impone la condición de servidor público» | https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=56882 |

Nota: el portal de Función Pública advierte que no garantiza la vigencia de los textos; está por verificar con el
Diario Oficial o SUIN-Juriscol. En particular, la misma página indica que la Ley 1712 de 2014 fue modificada por la Ley
2195 de 2022: por verificar que los literales citados (arts. 6 lit. c, 9 lit. c y 18 lit. a) sigan vigentes.

## 3. Identificación de la base de datos

| Campo | Valor propuesto |
| --- | --- |
| Nombre de la base | «Control de Entes: requerimientos de entes de control y planes de mejoramiento» |
| Responsable | Alcaldía Distrital de Santiago de Cali (persona jurídica de naturaleza pública) |
| Dependencia que la administra | Oficina de la Secretaría Privada y Despacho del Alcalde |
| Forma de tratamiento | Automatizada (aplicación web y base de datos PostgreSQL en Supabase), con documentos PDF cargados |
| Encargados | Ver `ENCARGADOS_Y_TRANSFERENCIA.md` |

## 4. Titulares, datos y finalidad

| Titulares | Datos | Finalidad | Base legal propuesta (por confirmar con DATIC) | Fuente en el código |
| --- | --- | --- | --- | --- |
| Servidores y contratistas con cuenta | Correo @cali.gov.co, nombre, rol, dependencia, estado de la cuenta | Dar acceso por rol y dependencia | Función legal (art. 10 lit. a) y relación con la entidad | `supabase/01_schema.sql:45-53` |
| Los mismos | Fecha y hora de cada ingreso | Seguridad y trazabilidad | Principio de seguridad (art. 4 lit. g) | `supabase/05_actividad_informes.sql:6-10` |
| Los mismos | Quién creó o cambió cada registro, con copia del registro | Auditoría verificable (cadena SHA-256) | Art. 4 lit. g; art. 17 lit. d | `supabase/01_schema.sql:153-164`, `:248` |
| Los mismos | Correos de quien reporta y revisa avances | Trazabilidad de planes de mejoramiento | Función legal | `supabase/13_planes_mejoramiento.sql:98-101` |
| Administradores | Acciones sobre cuentas (invitar, activar, desactivar) | Trazabilidad de la gestión de cuentas | Art. 4 lit. g | `supabase/10_cuentas.sql:7-13` |
| Titulares de dependencias y gabinete | Nombre, cargo, correo, celular | Avisar vencimientos (correo y WhatsApp) y dirigir comunicaciones | Función legal; datos del cargo (Ley 1712, art. 9 lit. c, por confirmar si el celular entra ahí) | `supabase/01_schema.sql:32-37`; `supabase/04_directorio_notificaciones.sql:7-26` |
| Titulares de los entes de control | Nombre y cargo | Proyectar respuestas | Función legal | `supabase/30_proyectar_respuesta.sql:15-16` |
| Particulares citados por el ente | Lo que traiga el asunto o el PDF | Atender el requerimiento | Función legal del ente que pide | `requerimientos.asunto`, `historico_requerimientos.asunto` (`docs/datic/SEGURIDAD.md` §10.1) |

No hay columnas de cédula, dirección de residencia ni fecha de nacimiento; datos sensibles o de menores solo podrían
llegar dentro de textos libres o PDF (`docs/datic/SEGURIDAD.md` §10.1).

## 5. Quién es quién

| Papel | Quién | Qué hace |
| --- | --- | --- |
| Responsable del tratamiento | Alcaldía Distrital de Santiago de Cali | Decide para qué y cómo se tratan los datos |
| Dependencia que administra la aplicación | Oficina de la Secretaría Privada y Despacho del Alcalde | Gestiona cuentas, atiende con el canal institucional las solicitudes sobre esta base, lleva el registro de incidentes |
| Revisión de los borradores | DATIC | Revisa aviso, base legal propuesta, plazos y contratos; pide concepto jurídico si lo considera necesario |
| Revisión técnica | DATIC | Seguridad de la información (NTC ISO/IEC 27001), alojamiento, encargados tecnológicos |
| Encargados | Supabase, GitHub, Render (solo preproducción con datos ficticios), proveedor de correo | Tratan datos por cuenta de la Alcaldía (ver `ENCARGADOS_Y_TRANSFERENCIA.md`) |

## 6. Derechos y plazos

| Trámite | Plazo (Ley 1581) | Cómo se cumple en esta base |
| --- | --- | --- |
| Consulta (conocer sus datos) | 10 días hábiles; si no se puede, se informa el motivo y la nueva fecha, máximo 5 días hábiles más (art. 14) | La dependencia administradora extrae los datos del titular (ver `CANAL_DE_TITULARES.md` §4) |
| Reclamo (corregir, actualizar, suprimir) | Reclamo incompleto: se requiere al interesado dentro de los 5 días siguientes; desiste si pasan 2 meses sin completarlo. Completo: leyenda «reclamo en trámite» en máximo 2 días hábiles; respuesta en 15 días hábiles, prórroga de hasta 8 (art. 15) | Ver `CANAL_DE_TITULARES.md` |
| Supresión | No procede si hay deber legal de conservar (Decreto 1074 de 2015, art. 2.2.2.25.2.6) | La auditoría y los expedientes de requerimientos se rigen por la TRD (ver `RETENCION_TRD.md`) |
| Queja ante la SIC | Después de agotar consulta o reclamo (art. 16) | — |

## 7. Medidas de seguridad de esta base (resumen técnico para DATIC)

Detalle y evidencia en `docs/datic/SEGURIDAD.md`. En resumen:

- Seguridad a nivel de fila (RLS) en todas las tablas: cada dependencia ve lo suyo; supervisión ve todo
  (`docs/datic/SEGURIDAD.md` §3).
- Cuentas solo por invitación con correo @cali.gov.co; registro público cerrado; segundo factor para el administrador
  (`docs/datic/SEGURIDAD.md` §1).
- Auditoría encadenada con SHA-256 que detecta cambios o borrados (`supabase/01_schema.sql:153-164`, función
  `verificar_cadena_auditoria`, `:248`); el celular se guarda oculto en la auditoría nueva
  (`supabase/41_auditoria_oculta_celular.sql`).
- Copia diaria en Supabase (se conservan 14, `supabase/functions/respaldo/index.ts:40`) y copia externa semanal
  cifrada con AES-256 en GitHub Actions, retenida 90 días (`.github/workflows/copia-externa.yml:50`, `:59`).
- Pendientes con gravedad: `docs/datic/SEGURIDAD.md` §10.3 (cifrado del celular, enmascarado en el servidor, cifrado
  de las copias de Supabase, retención).

## 8. Vigencia de la base

La base existe mientras la Alcaldía gestione requerimientos de entes de control y planes de mejoramiento con esta
aplicación. Los plazos de conservación de cada tipo de dato se proponen en `RETENCION_TRD.md` y dependen de la Tabla de
Retención Documental.

## 9. Por verificar

- Número del decreto que adopta la política y texto vigente (abrir el PDF de la ficha del §1 en un navegador).
- Área de la Alcaldía que atiende consultas y reclamos de datos personales según la política.
- Si la excepción del art. 10 lit. a cubre a todos los grupos de titulares del §4 (DATIC, con concepto jurídico si lo
  considera necesario).
- Si el celular de los secretarios es dato de contacto del cargo (Ley 1712, art. 9 lit. c) o dato personal privado
  (DATIC, con concepto jurídico si lo considera necesario).
