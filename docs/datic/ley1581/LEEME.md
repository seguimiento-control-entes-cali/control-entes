# Protección de datos personales (Ley 1581 de 2012) · Borradores para revisión

> **Borradores para revisión de DATIC** (política de seguridad de la información de la Alcaldía, NTC ISO/IEC 27001). El
> aviso se apoya en la política de tratamiento que la Alcaldía ya tiene; DATIC pide concepto jurídico si lo considera
> necesario. Ninguno es un concepto jurídico ni está aprobado. Lo marcado «por verificar» o «por definir» se completa
> antes de usar el texto.

Estos borradores aterrizan, para la aplicación Control de Entes, la Política de Tratamiento de Datos Personales que la
Alcaldía de Santiago de Cali tiene publicada. Desarrollan los puntos P1 a P7 y P10-P11 de la agenda general
(`docs/LEY_1581_README.md`) y la sección 10 de `docs/datic/SEGURIDAD.md`.

## Índice

| N.º | Documento | Para qué sirve |
| --- | --- | --- |
| 1 | [AVISO_DE_PRIVACIDAD.md](AVISO_DE_PRIVACIDAD.md) | Texto completo y versión corta para la pantalla de ingreso, con los elementos mínimos del art. 2.2.2.25.3.3 del Decreto 1074 de 2015 |
| 2 | [POLITICA_APLICADA_A_LA_APP.md](POLITICA_APLICADA_A_LA_APP.md) | Cómo se aplica la política de la Alcaldía a esta base: datos, finalidades, papeles, derechos y plazos |
| 3 | [CANAL_DE_TITULARES.md](CANAL_DE_TITULARES.md) | Procedimiento de consultas (10 días hábiles) y reclamos (15), leyenda «reclamo en trámite» y propuesta técnica de registro |
| 4 | [ENCARGADOS_Y_TRANSFERENCIA.md](ENCARGADOS_Y_TRANSFERENCIA.md) | Supabase, GitHub, Render y correo: acuerdos de tratamiento (DPA), ubicación y transmisión internacional a Estados Unidos |
| 5 | [PROCEDIMIENTO_INCIDENTES.md](PROCEDIMIENTO_INCIDENTES.md) | Detección, contención, recuperación y reporte a la SIC en 15 días hábiles |
| 6 | [FICHA_RNBD.md](FICHA_RNBD.md) | Datos para inscribir la base en el Registro Nacional de Bases de Datos |
| 7 | [RETENCION_TRD.md](RETENCION_TRD.md) | Propuesta de retención y borrado por tipo de dato, alineada con la Ley 594 de 2000 y la TRD |

## Qué decide cada quien

| Quién | Decide | Documentos |
| --- | --- | --- |
| **DATIC** (revisa los siete borradores) | Texto del aviso y, con concepto jurídico si lo considera necesario, las preguntas legales abiertas: base legal por grupo de titulares (art. 10 lit. a); si los DPA bastan como contrato de transmisión; reporte a la SIC y comunicación a titulares ante un incidente; supresión frente a la auditoría; si el celular del gabinete es dato del cargo | 1, 2, 3, 4, 5, 7 |
| **DATIC** (parte técnica) | Medidas de seguridad y su encaje con la NTC ISO/IEC 27001; proveedor de correo; región y configuración de Supabase; integración con su procedimiento de incidentes; retención de registros técnicos; alojamiento definitivo (que cambia los encargados) | 2, 4, 5, 6, 7 |
| **Gestión Documental** | TRD de las series de requerimientos y planes de mejoramiento | 7 |
| **La responsable de la aplicación** (Oficina de la Secretaría Privada y Despacho del Alcalde) | Lleva los borradores a revisión; designa el canal y el buzón; pide la inscripción en el RNBD; aplica en la app lo aprobado; lleva los registros de solicitudes e incidentes | Todos |

## Estado de cada punto

| Punto | Estado | Lo que falta |
| --- | --- | --- |
| Política de la Alcaldía | Existe y está publicada en cali.gov.co (decreto expedido el 23/08/2021 según la ficha del portal) | **Número del decreto: por verificar** (el PDF no se pudo descargar de forma automática); leer el texto y ajustar los borradores |
| Aviso de privacidad | Construido en la 3.0 con su prueba (ingreso y «Mi cuenta»), con correo provisional | Buzón institucional definitivo, versión y acto de la política, revisión de DATIC |
| Canal de consultas y reclamos | Procedimiento en borrador | Canal oficial; registro (sistema de PQRSD existente o tabla nueva) |
| Encargados y transmisión | Análisis en borrador; Estados Unidos figura con nivel adecuado en la Circular Única (versión leída 29-09-2022) | Decisión sobre DPA (E1-E8 del documento 4); vigencia de la lista |
| Incidentes | Procedimiento en borrador | Integrarlo con el de DATIC; quién reporta en el RNBD |
| RNBD | Ficha en borrador; la Alcaldía está obligada como persona jurídica de naturaleza pública | Saber si ya hay una base inscrita que la cubra; NIT, conteos y categorías del formulario |
| Retención | Propuesta en borrador | TRD vigente; decisión sobre auditoría (P10) |

## Fuentes oficiales consultadas

- Ley 1581 de 2012: https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=49981 (la página de la Secretaría
  del Senado no respondió al momento de la consulta).
- Decreto 1074 de 2015, capítulos 25 y 26 (Normograma de Cancillería):
  https://cancilleria.gov.co/sites/default/files/Normograma/docs/decreto_1074_2015_pr025.htm y
  https://cancilleria.gov.co/sites/default/files/Normograma/docs/decreto_1074_2015_pr026.htm
- Circular Única de la SIC, Título V (versión 29-09-2022):
  https://sedeelectronica.sic.gov.co/sites/default/files/normatividad/092022/T%C3%ADtulo%20V%20Versi%C3%B3n%2029-09-2022.pdf
- Circular Externa 003 de 2025 de la SIC (cláusulas contractuales modelo):
  https://sedeelectronica.sic.gov.co/sites/default/files/normativa/Circular%20Externa%20003%20de%202025.pdf
- Ley 1712 de 2014: https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=56882
- Ley 594 de 2000: https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=4275
- Alcaldía de Cali: https://www.cali.gov.co/tic/publicaciones/1344/polticas-seguridad-de-la-informacin/,
  https://www.cali.gov.co/publicaciones/169402/participacion-y-consulta-ciudadana-de-proyectos-normas-politicas-o-programa/ y
  https://www.cali.gov.co/participacion/publicaciones/136949/
- Proveedores: https://supabase.com/legal/dpa, https://supabase.com/docs/guides/auth/auth-smtp,
  https://github.com/customer-terms/github-data-protection-agreement,
  https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement, https://render.com/dpa,
  https://cloud.google.com/terms/data-processing-addendum/

El gestor normativo de Función Pública advierte que no garantiza la vigencia de los textos: está por
verificar con el Diario Oficial o SUIN-Juriscol.
