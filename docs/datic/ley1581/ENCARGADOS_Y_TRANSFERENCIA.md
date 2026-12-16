# Encargados del tratamiento y transmisión internacional · Control de Entes

> **Borrador para revisión de DATIC.** Incluye la parte técnica (servicios, ubicación de los datos y configuración).
> Este documento no es un concepto jurídico: ordena la información verificada para definir qué se firma o se acepta.
> DATIC pide concepto jurídico si lo considera necesario.

## 1. Conceptos que se aplican

- **Encargado:** quien trata datos personales por cuenta del Responsable (Ley 1581 de 2012, art. 3).
- **Transmisión** (Responsable en Colombia → Encargado, dentro o fuera del país) y **transferencia** (envío a otro
  Responsable): el Decreto 1074 de 2015, art. 2.2.2.25.5.1, dice que las transmisiones internacionales entre
  Responsable y Encargado no requieren informar al titular ni su consentimiento **si existe un contrato** en los
  términos del art. 2.2.2.25.5.2. Ese contrato debe señalar el alcance del tratamiento y las actividades del Encargado,
  y como mínimo obligarlo a: tratar los datos según los principios que los tutelan, salvaguardar la seguridad de las
  bases de datos y guardar confidencialidad.
- **Ley 1581, art. 26:** prohíbe transferir datos a países que no tengan niveles adecuados de protección, salvo las
  excepciones de sus literales a) a f) o una declaración de conformidad de la SIC.
- **Circular Única de la SIC, Título V, numeral 3.2** (versión publicada por la SIC con fecha 29-09-2022): incluye a
  **Estados Unidos de América** entre los países con nivel adecuado. Su parágrafo primero exige, aun así, que el
  Responsable pueda demostrar medidas apropiadas y efectivas (responsabilidad demostrada). Su parágrafo cuarto permite
  la transmisión a esos países en los términos que rigen la transferencia. Fuente:
  https://sedeelectronica.sic.gov.co/sites/default/files/normatividad/092022/T%C3%ADtulo%20V%20Versi%C3%B3n%2029-09-2022.pdf
- **Circular Externa 003 de 2025 de la SIC** (19 de diciembre de 2025): da instrucciones sobre las cláusulas
  contractuales modelo de la Red Iberoamericana de Protección de Datos (RIPD), incluido el «Acuerdo Modelo …entre
  Responsable y Encargado» para transmisiones internacionales. Su suscripción es **facultativa**, no sustituye el art. 26
  y puede usarse como medida adicional. Fuente:
  https://sedeelectronica.sic.gov.co/sites/default/files/normativa/Circular%20Externa%20003%20de%202025.pdf

**Por verificar:** que la lista del numeral 3.2 siga igual hoy. La versión leída es la de 29-09-2022; la Circular 003 de
2025 se refiere a la lista pero no la modifica (leída completa en su parte de instrucciones). La versión vigente
del Título V se confirma en la sede electrónica de la SIC.

## 2. Servicios que tratan datos de esta aplicación

| Servicio | Qué datos tiene | Dónde | Papel propuesto | Fuente de la ubicación |
| --- | --- | --- | --- | --- |
| **Supabase** (base PostgreSQL, Auth, Storage, funciones) | Todos los de la base: cuentas, directorio, requerimientos, planes, auditoría, PDF y copias diarias | Estados Unidos, región East US (por confirmar en el panel) | Encargado (transmisión internacional) | `docs/datic/ARQUITECTURA.md:50`; `docs/datic/DOCUMENTO_DATIC.md:498` |
| **GitHub** (código, GitHub Pages, GitHub Actions) | El código no tiene datos reales (`datos_privados/` en `.gitignore`). La **copia externa semanal** sí: base y archivos, cifrados con AES-256 antes de subirse, retenidos 90 días | Estados Unidos y otros países (declaración de privacidad de GitHub) | Encargado respecto de la copia cifrada; la clave no está en GitHub en claro (secreto de Actions) | `.github/workflows/copia-externa.yml:44-59` |
| **Render** (backend de preproducción) | Hoy solo la base de prueba `control-entes-prueba` con **datos ficticios**; no trata datos reales | Estados Unidos, región Virginia del servicio `control-entes-backend-prueba` (por confirmar en el panel de Render) | Encargado **solo si** se conecta a producción (requiere aprobación aparte) | Configuración del servicio en Render; el repositorio no la documenta |
| **Correo de la aplicación** (resúmenes y avisos) | Correos y nombres de destinatarios, contenido de los avisos | Servidor SMTP de Gmail (`smtp.gmail.com`); **sin configurar en producción** (faltan los secretos SMTP) | Encargado si se activa (proveedor del correo @cali.gov.co) | `supabase/functions/resumen-semanal/index.ts:176`; `supabase/functions/avisos-planes/index.ts:116` |
| **Correo de Supabase Auth** (invitaciones y recuperación de contraseña) | Correo del usuario y enlace de acceso | **Por verificar** en el panel (Authentication → SMTP). La documentación de Supabase dice que su servidor por defecto es solo para pruebas, entrega solo a miembros del equipo del proyecto y permite 2 mensajes por hora | Encargado: el proveedor que esté configurado | https://supabase.com/docs/guides/auth/auth-smtp |
| **WhatsApp** (enlace `wa.me`) | Número del destinatario y texto del aviso | Lo abre el usuario en su propio equipo | **Por definir con DATIC**: la app no envía nada a WhatsApp; el usuario lo envía desde su cuenta | `frontend/src/dominio/notificaciones.ts:131-133` |

## 3. Acuerdos de tratamiento de datos (DPA) de cada proveedor

| Proveedor | Documento | Cómo se celebra | Lo relevante | Notificación de incidentes |
| --- | --- | --- | --- | --- |
| Supabase | Data Processing Addendum: https://supabase.com/legal/dpa | El DPA «supplements and forms part of the Supabase Terms of Service». Según su sección 12.2, aceptar el acuerdo equivale a firmar las cláusulas tipo; si se necesita una copia firmada aparte, cómo pedirla (¿desde el panel de la organización?): **por verificar** (el texto del DPA no describe ese procedimiento) | Lista de subencargados: https://supabase.com/legal/customer-resources/subprocessor-list (aviso con 30 días de cambios propuestos, solo si el cliente se suscribe a las notificaciones: sección 6.3); borrado de datos del cliente en 30 días tras la terminación, registros del sistema hasta 365 días; incorpora las cláusulas tipo de la UE (Decisión 2021/914) | «where feasible, within forty-eight (48) hours» (sección 10.1) |
| GitHub | GitHub Data Protection Agreement: https://github.com/customer-terms/github-data-protection-agreement | Aplica a los «Online Services» prestados «under a written and executed agreement». **Por verificar** si cubre una organización en plan gratuito; la declaración general de privacidad (https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement) dice que GitHub trata datos en Estados Unidos y otros lugares | Transferencias a Estados Unidos y otros países, incluidos subprocesadores (sección 7.A) | «without undue delay» (sección 6.A), sin plazo en horas |
| Render | Data Processing Addendum: https://render.com/dpa | Se incorpora a los términos del servicio; no requiere firma aparte | Subencargados en https://render.com/trust (aviso con 10 días); mecanismo de transferencia: Data Privacy Framework y, en su defecto, cláusulas tipo de la UE | «without undue delay» (sección 8.6) |
| Google (si el correo @cali.gov.co es Google Workspace) | Cloud Data Processing Addendum: https://cloud.google.com/terms/data-processing-addendum/ | Se incorpora al contrato de Google con la entidad desde que se acepta. **Por verificar con DATIC** si la Alcaldía usa Google Workspace y si ya lo aceptó | Datos en cualquier país donde Google o sus subprocesadores tengan instalaciones, según los compromisos del contrato | «promptly and without undue delay» (sección 7.2.1) |

Observación para la revisión: los DPA de estos proveedores están escritos para el RGPD europeo y no mencionan la Ley
1581. Cubren en lo sustancial las tres obligaciones mínimas del art. 2.2.2.25.5.2 (principios, seguridad,
confidencialidad), pero **que basten como contrato de transmisión en los términos colombianos está por verificar**: lo
define DATIC, que pide concepto jurídico si lo considera necesario. Si no bastan, la Circular 003 de 2025 ofrece el
modelo RIPD Responsable-Encargado como anexo adicional (facultativo).

## 4. Análisis de la transmisión internacional (propuesta para revisión de DATIC)

1. **Es transmisión, no transferencia:** Supabase, GitHub, Render y el proveedor de correo tratan los datos por cuenta
   de la Alcaldía y no deciden sobre ellos.
2. **Destino con nivel adecuado:** Estados Unidos está en la lista del numeral 3.2 de la Circular Única (versión leída).
   Por eso no se necesita declaración de conformidad de la SIC, siempre que la lista siga vigente.
3. **Aun así se necesita:** el contrato de transmisión del art. 2.2.2.25.5.2 (o la aceptación del DPA, si se
   concluye que es suficiente) y la evidencia de responsabilidad demostrada (parágrafo primero del numeral 3.2): este
   expediente de seguridad (`docs/datic/SEGURIDAD.md`), las pruebas de RLS y la auditoría.
4. **RNBD:** la información de la transmisión internacional (destinatario, país, si hay contrato) se declara en el
   registro de la base (Circular Única, Título V, numeral 2.1 literal e; ver `FICHA_RNBD.md`).
5. **Alternativa:** si DATIC aloja la base en servidores de la Alcaldía en Colombia, desaparece la transmisión
   internacional de la base (la copia externa en GitHub seguiría siéndolo si se mantiene).

## 5. Qué debe firmar, aceptar o decidir la Alcaldía

| N.º | Acción | Quién | Estado |
| --- | --- | --- | --- |
| E1 | Decidir si los DPA de los proveedores bastan como contrato de transmisión (art. 2.2.2.25.5.2) | DATIC, con concepto jurídico si lo considera necesario | Pendiente |
| E2 | Dejar constancia de la aceptación del DPA de Supabase a nombre de la Alcaldía (el DPA se acepta con los términos; si se pide una copia firmada, cómo obtenerla es por verificar) | Representante autorizado de la Alcaldía, con revisión de DATIC | Pendiente; procedimiento para obtener copia firmada por verificar |
| E3 | Confirmar si el GitHub DPA cubre la organización gratuita o si se necesita un plan con contrato; si no, decidir sobre la copia externa cifrada | DATIC | Pendiente |
| E4 | Render: el DPA rige por los términos; formalizar solo si el backend llega a tratar datos reales | DATIC | No aplica hoy (datos ficticios) |
| E5 | Proveedor del correo (Auth e informes): confirmar qué servidor envía hoy las invitaciones y si es el de la Alcaldía | DATIC | Por verificar |
| E6 | Decidir si el aviso de privacidad nombra a los encargados y el país | DATIC | Pendiente |
| E7 | Decidir sobre WhatsApp (envío desde la cuenta del funcionario) | DATIC | Pendiente |
| E8 | Confirmar la lista vigente del numeral 3.2 de la Circular Única | DATIC | Por verificar |

## 6. Por verificar

- Región exacta en el panel de Supabase (el repositorio dice East US; DATIC puede confirmarlo en Project Settings).
- Servidor de correo configurado en Supabase Auth de producción.
- Si la Alcaldía usa Google Workspace para @cali.gov.co y ha aceptado el Cloud Data Processing Addendum.
- Cobertura del GitHub DPA para organizaciones gratuitas.
- Vigencia de la lista de países del numeral 3.2.
