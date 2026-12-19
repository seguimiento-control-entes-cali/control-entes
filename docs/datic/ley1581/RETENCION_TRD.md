# Retención y borrado de datos · Control de Entes

> **Borrador para revisión de DATIC.** Incluye la parte técnica del §5. Los plazos de este documento son una
> **propuesta**: los fija la Tabla de Retención Documental (TRD) de la dependencia, que se verifica con Gestión
> Documental de la Alcaldía. Nada de lo propuesto está implementado.

## 1. Normas que se aplican

| Norma | Lo que dice | Fuente |
| --- | --- | --- |
| Ley 594 de 2000, art. 11 | El Estado está obligado a la creación, organización, preservación y control de sus archivos | https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=4275 |
| Ley 594 de 2000, art. 15 | Los servidores públicos, al desvincularse, entregan los documentos y archivos a su cargo debidamente inventariados | ídem |
| Ley 594 de 2000, art. 19 | Las entidades pueden incorporar tecnologías de avanzada en la administración y conservación de sus archivos | ídem |
| Ley 594 de 2000, art. 24 | Es obligatorio para las entidades del Estado elaborar y adoptar sus tablas de retención documental | ídem |
| Decreto 1074 de 2015, art. 2.2.2.25.2.8 | Los datos se tratan solo el tiempo razonable y necesario para la finalidad; cumplida, se suprimen, salvo que se requieran para cumplir una obligación legal o contractual | https://cancilleria.gov.co/sites/default/files/Normograma/docs/decreto_1074_2015_pr025.htm |
| Decreto 1074 de 2015, art. 2.2.2.25.2.6 | La supresión no procede cuando el titular tenga un deber legal o contractual de permanecer en la base | ídem |

Consecuencia: los expedientes de requerimientos y de planes de mejoramiento son documentos de archivo de la Alcaldía y
se conservan lo que diga la TRD. Los datos que **no** son documento de archivo (por ejemplo, el registro de ingresos o
una copia de seguridad) se suprimen cuando dejan de ser necesarios.

## 2. Lo que hoy guarda la aplicación y cuánto tiempo

| Tipo de dato | Dónde | Hoy | Fuente |
| --- | --- | --- | --- |
| Requerimientos y su respuesta | `requerimientos`, PDF en el depósito `soportes` | Sin borrado por antigüedad | `supabase/01_schema.sql:89` |
| Histórico de requerimientos | `historico_requerimientos` | Se recarga por vigencia desde Excel (borra y reinserta la vigencia) | `supabase/16_carga_excel.sql:63` |
| Planes de mejoramiento | `pm_*` | Sin borrado por antigüedad; lo eliminado va a una papelera restaurable | `docs/RESPALDOS.md` («Papelera») |
| Archivo documental | `archivo_documentos` y depósito `archivo` | Papelera; solo el Super administrador elimina definitivamente | `supabase/20_norma_cgsc_y_memoria.sql:172` (tabla), `:204-205` (borrado definitivo solo admin), `:169-170` (archivo en Storage); `docs/RESPALDOS.md` |
| Cuentas de usuario | `profiles` y Auth | No se borran: se desactivan | `supabase/functions/gestion-cuentas/index.ts:298-307` |
| Ingresos | `accesos` | Sin borrado | `supabase/05_actividad_informes.sql:6-10` |
| Auditoría | `audit_log` | **Inmutable**: la base rechaza modificar o borrar filas | `supabase/01_schema.sql:153-164`, `:215` |
| Eventos del sistema | `eventos_sistema` | Sin borrado | `supabase/17_respaldos_y_monitoreo.sql:27-36` |
| Avisos enviados | `notificaciones` | Sin borrado | `supabase/04_directorio_notificaciones.sql:18-26` |
| Directorio del gabinete | `directorio` | Se actualiza al cambiar el titular | `supabase/04_directorio_notificaciones.sql:7-12` |
| Copias diarias | Depósito `respaldos` | Se conservan 14 | `supabase/functions/respaldo/index.ts:40` |
| Copia externa cifrada | Artefacto de GitHub Actions | 90 días | `.github/workflows/copia-externa.yml:59` |

## 3. Propuesta de retención por tipo de dato

| Tipo | Propuesta | Motivo | Quién confirma |
| --- | --- | --- | --- |
| Requerimientos, respuestas y soportes | Lo que fije la TRD para la serie documental correspondiente (por ejemplo, «Requerimientos de entes de control»); luego transferencia al archivo central o eliminación según la TRD | Son documentos de archivo (Ley 594, arts. 11 y 24) | Gestión Documental y DATIC |
| Planes de mejoramiento, avances y evidencias | Igual: serie documental de la TRD | Documentos de archivo; soporte ante la Contraloría | Gestión Documental |
| Auditoría (`audit_log`) | Mientras se conserven los registros que audita | Es la prueba de integridad de esos documentos; borrar filas rompe la cadena | DATIC |
| Cuentas inactivas | Conservar nombre y correo mientras la auditoría los cite; no reactivar sin invitación | Trazabilidad de quién hizo qué | DATIC |
| Registro de ingresos (`accesos`) | Propuesta: 2 años, luego suprimir | Seguridad; no es documento de archivo | DATIC (según su política de registros) |
| Eventos del sistema | Propuesta: 1 año | Monitoreo | DATIC |
| Avisos enviados (`notificaciones`) | Propuesta: 1 año, o conservar solo fecha, destinatario y requerimiento, sin el texto completo | Minimización: el texto completo y el celular no son necesarios después del aviso | DATIC |
| Directorio | Mientras la persona ocupe el cargo; al cambiar, se reemplaza | Calidad del dato (Ley 1581, art. 4 lit. d) | La dependencia administradora |
| Copias de seguridad | Como hoy: 14 diarias y externa de 90 días | Recuperación ante incidentes | DATIC |

**Choque entre supresión y auditoría inmutable:** si un titular pide suprimir un dato que está copiado en la auditoría
o en una copia de seguridad, se propone: (a) suprimir o corregir el dato en la tabla de trabajo; (b) dejar la copia en
la auditoría por el deber legal de conservar la prueba (art. 2.2.2.25.2.6), con acceso restringido a supervisión; (c)
las copias de seguridad lo pierden solas al rotar (14 días y 90 días). Es una pregunta abierta (punto P10 de
`docs/LEY_1581_README.md`): lo define DATIC, que pide concepto jurídico si lo considera necesario. Las filas antiguas
de auditoría con celular completo se deciden aparte (C9-b): las define DATIC, que pide concepto jurídico si lo considera necesario.

## 4. Datos que conviene no guardar (minimización)

- Texto completo de los avisos con el celular (`notificaciones.mensaje`, `telefono`).
- Datos de particulares escritos en el asunto: se pide a quien registra no copiar cédulas ni nombres de terceros que no
  sean necesarios.
- Excel y CSV de trabajo con datos reales: fuera del repositorio (`datos_privados/` está en `.gitignore`).

## 5. Qué haría la aplicación (propuesta técnica, sin implementar)

Cada punto es un script numerado nuevo, ensayado primero en `control-entes-prueba`, con prueba automática y validación
por otro agente. Ningún borrado de datos reales se ejecuta sin aprobación expresa.

1. **Tabla de plazos** (`retencion_plazos`): tipo de dato, plazo, acción (suprimir, anonimizar o transferir) y norma o
   código de la TRD que la sustenta. La llenan Gestión Documental y DATIC.
2. **Tarea programada de depuración** (desactivada hasta aprobar): borra o anonimiza solo lo que la tabla autoriza
   (`accesos`, `eventos_sistema`, texto de `notificaciones`), deja un evento en `eventos_sistema` y pasa por la
   auditoría.
3. **Reporte de vencimientos de retención** para Gestión Documental: qué expedientes cumplieron su tiempo en la gestión y
   deben transferirse al archivo central (exportación con huella SHA-256, como los informes de hoy).
4. **Auditoría:** no se borra. Si se decide ocultar datos de filas antiguas, se haría con una vista o con el
   enmascarado ya existente para el celular, sin tocar las filas, para no romper la cadena.
5. **Copias:** sin cambio (14 y 90 días).

## 6. Por verificar

- TRD vigente de la Oficina de la Secretaría Privada y Despacho del Alcalde y las series que cubren requerimientos de
  entes de control y planes de mejoramiento (Gestión Documental).
- Política de DATIC sobre retención de registros de acceso y de eventos.
- Decisión sobre la supresión frente a la auditoría (P10): DATIC, con concepto jurídico si lo considera necesario.
