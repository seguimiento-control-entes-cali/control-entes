# Ficha para el Registro Nacional de Bases de Datos (RNBD) · Control de Entes

> **Borrador para revisión de Jurídica.** DATIC revisa los campos técnicos (encargados, medidas de seguridad, forma de
> tratamiento). La inscripción la hace quien tenga el usuario de la Alcaldía en el RNBD.

## 1. ¿La Alcaldía está obligada a inscribir esta base?

**Sí, según los textos leídos.**

- Ley 1581 de 2012, art. 25: el RNBD es el directorio público de las bases de datos sujetas a tratamiento en el país;
  lo administra la SIC.
- Decreto 1074 de 2015, art. 2.2.2.26.1.2 (modificado por el Decreto 90 de 2018): deben inscribirse las bases de los
  Responsables que sean (a) sociedades y entidades sin ánimo de lucro con activos totales superiores a 100.000 UVT, y
  (b) **personas jurídicas de naturaleza pública**. El umbral de activos aplica solo al literal (a); para las entidades
  públicas no hay umbral. Fuente:
  https://cancilleria.gov.co/sites/default/files/Normograma/docs/decreto_1074_2015_pr026.htm
- Circular Única de la SIC, Título V, numeral 2.2: repite la obligación para «personas jurídicas de naturaleza pública»
  y remite al «Manual del Usuario del Registro Nacional de Bases de Datos» publicado en www.sic.gov.co.
- Plazo: las personas jurídicas de naturaleza pública debían inscribir sus bases a más tardar el 31 de enero de 2019; las
  bases creadas después **deben inscribirse dentro de los dos meses siguientes a su creación** (Decreto 1074 de 2015, art.
  2.2.2.26.3.1, modificado por el Decreto 90 de 2018).

**Por verificar con Jurídica:** si la Alcaldía ya inscribió una base que cubra esta aplicación (por ejemplo, una base de
«funcionarios» o de «gestión documental») o si Control de Entes se inscribe como base nueva. Como la aplicación ya está
en uso, si se trata como base nueva el plazo de dos meses estaría vencido: conviene inscribirla cuanto antes.

## 2. Información mínima que pide el registro

Decreto 1074 de 2015, art. 2.2.2.26.2.1: (1) identificación, ubicación y contacto del Responsable; (2) identificación,
ubicación y contacto de los Encargados; (3) canales para que los titulares ejerzan sus derechos; (4) nombre y
finalidad de la base; (5) forma de tratamiento (manual o automatizada); (6) política de tratamiento. La SIC puede pedir
información adicional. La Circular Única (Título V, numeral 2.1) agrega, entre otros: medidas de seguridad,
transmisión internacional (destinatario, país, si hay contrato de transmisión o declaración de conformidad) y reporte
de novedades (reclamos e incidentes).

## 3. Ficha lista para el responsable

| Campo | Valor propuesto | Estado |
| --- | --- | --- |
| **Responsable** | Alcaldía Distrital de Santiago de Cali | NIT: por completar |
| Dirección | Centro Administrativo Municipal (CAM), Avenida 2 Norte # 10-70, Santiago de Cali | Tomada de cali.gov.co |
| Teléfono | 195; +57 (602) 885 6173 | Tomado de cali.gov.co |
| Correo de contacto | Por definir (el general `contactenos@cali.gov.co` figura fuera de servicio) | Por definir |
| **Nombre de la base** | Control de Entes: requerimientos de entes de control y planes de mejoramiento | Propuesto |
| **Finalidad** | Registrar, asignar, hacer seguimiento y responder requerimientos de los entes de control y planes de mejoramiento; avisar vencimientos a los responsables; controlar el acceso; auditoría; informes de gestión | Propuesto (ver `POLITICA_APLICADA_A_LA_APP.md` §4) |
| **Forma de tratamiento** | Automatizada (aplicación web y base de datos), con documentos PDF | Propuesto |
| **Tipos de datos** | Identificación (nombre), contacto (correo institucional, celular), datos laborales (cargo, dependencia, rol), registros de actividad (ingresos y auditoría); posibles datos de terceros dentro de documentos | Propuesto; la clasificación exacta según las categorías del formulario: por verificar con el manual |
| **Titulares** | Servidores públicos y contratistas usuarios; titulares de dependencias y gabinete; titulares de entes de control; terceros citados en requerimientos | Propuesto |
| Cantidad aproximada de titulares | Cuentas de usuario (perfiles) más registros del directorio | Por completar con una consulta de conteo de solo lectura en producción |
| Datos sensibles / de menores | No se recolectan de forma directa | Por verificar en textos libres y PDF |
| **Encargados** | Supabase, Inc. (base, autenticación, archivos y funciones; Estados Unidos); GitHub, Inc. (código y copia externa cifrada; Estados Unidos y otros); proveedor del correo (por verificar). Render solo si se conecta a datos reales | Ver `ENCARGADOS_Y_TRANSFERENCIA.md` (domicilios y datos de contacto: por completar) |
| **Transmisión internacional** | Sí, a Estados Unidos (país incluido en el numeral 3.2 del Título V de la Circular Única, versión leída) | Contrato de transmisión o DPA: decisión de Jurídica |
| **Canales para titulares** | Canales oficiales de atención de la Alcaldía | Ver `CANAL_DE_TITULARES.md` |
| **Política de tratamiento** | Decreto de la Alcaldía que adopta la política (expedido el 23/08/2021 según cali.gov.co; número por verificar) | Por verificar |
| **Medidas de seguridad** | Control de acceso por rol (RLS en todas las tablas), cuentas solo por invitación, segundo factor del administrador, auditoría encadenada SHA-256, copias diarias y copia externa cifrada AES-256, transporte HTTPS | Detalle en `docs/datic/SEGURIDAD.md` |
| Área responsable de la base | Oficina de la Secretaría Privada y Despacho del Alcalde | Propuesto |
| Fecha de creación de la base | Por completar | Por completar |

## 4. Obligaciones después de inscribir

Circular Única de la SIC, Título V, numeral 2.3 (versión 29-09-2022):

- Actualizar **dentro de los primeros diez (10) días hábiles de cada mes** cuando haya cambios sustanciales (finalidad,
  Encargado, canales, tipos de datos, medidas de seguridad, política, transferencia o transmisión internacional).
  Ejemplo en esta app: si DATIC traslada la base a un servidor de la Alcaldía, cambia el Encargado y la transmisión.
- Actualizar **anualmente, entre el 2 de enero y el 31 de marzo**.
- Reportar los **reclamos** del semestre dentro de los **15 primeros días hábiles de febrero y agosto**.
- Reportar los **incidentes de seguridad** dentro de los **15 días hábiles** siguientes a su detección (ver
  `PROCEDIMIENTO_INCIDENTES.md`).

## 5. Por verificar

- Si la Alcaldía ya tiene usuario y bases inscritas en el RNBD, y si alguna cubre esta aplicación.
- Categorías exactas del formulario (manual del usuario del RNBD en sic.gov.co).
- NIT, correo de contacto, fecha de creación y conteo de titulares.
- Vigencia de los numerales 2.1 a 2.3 del Título V (versión leída: 29-09-2022).
