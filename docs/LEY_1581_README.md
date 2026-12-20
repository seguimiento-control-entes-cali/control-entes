# Protección de datos y ajustes del modelo (Ley 1581 de 2012) · Control de Entes

> **Estado:** borrador de trabajo, creado el 1-dic-2026 (Erika Yovanna Torres Valencia, Secretaría Privada y Despacho del Alcalde).
> **Para qué sirve:** es la lista viva y general de todo lo que vamos encontrando: lo que la aplicación ya hace, lo que falta
> para cumplir la Ley 1581 y lo que hay que corregir en el modelo de datos. Si quieres lo más corto, lee solo el
> **Resumen sencillo** (abajo). Cada hallazgo nuevo se agrega en la sección 6 y se anota en la sección 9.
> (El nombre del archivo se dejó igual para no romper los enlaces.)
> **El orden en que se hace todo está en [HOJA_DE_RUTA_README.md](HOJA_DE_RUTA_README.md)** (Fase 1: cifrado y modelo
> relacional; Fase 2: backend).

## Resumen sencillo

### A. Qué datos se van a cifrar, por qué y qué ley lo pide

**Una aclaración honesta:** ninguna norma que yo conozca dice «cifre la columna tal». La Ley 1581 exige **seguridad
proporcional al riesgo**: principio de seguridad (**art. 4, literal g**) y deber del Responsable de conservar la información
«con las condiciones de seguridad necesarias para impedir su adulteración, pérdida, consulta, uso o acceso no autorizado o
fraudulento» (**art. 17, literal d**). El cifrado es la medida usual para los datos más delicados. DATIC debe
confirmar este criterio.

| Prioridad | Dato | Dónde está hoy | ¿Cifrar? | Por qué | Norma |
|---|---|---|---|---|---|
| 1 | **Celular** | `directorio.telefono`, `notificaciones.telefono`, `dependencias.telefono` | **Sí** | Es el dato personal de contacto más delicado; está repetido en 3 tablas y en cada copia de seguridad | Ley 1581, art. 4 g y art. 17 d |
| 1 | **Copias de seguridad semanales** de Supabase (`.json.gz`) | Depósito `respaldos` | **Sí** (cifradas con AES-256-GCM desde el 11-dic-2026) | Contienen todos los datos de la base. `.gz` comprime, no cifra; las copias nuevas van además cifradas (`RESPALDOS.md`) | Art. 17 d |
| 2 | **Correos** | `profiles.email`, `dependencias.correo`, `pm_avisos.correo` y `copia`, `reportado_email`, `revisado_email` | **Recomendado**, pero primero reducir las copias | Casi todos son @cali.gov.co (riesgo menor). Se repiten en varias tablas: conviene guardarlos una vez y cifrar ese único lugar | Art. 4 g y art. 17 d |
| 2 | **Documentos PDF** (soportes y archivo documental) | Depósitos `soportes` y `archivo` | **Por verificar** | Contienen lo que tenga cada PDF. No he comprobado si el depósito de Supabase cifra en reposo | Art. 17 d |
| 3 | **Documentos o nombres de particulares dentro del texto** | `requerimientos.asunto`, `historico_requerimientos.asunto`, `observaciones`, `notificaciones.mensaje` | **No cifrar la columna.** Sí minimizar y enmascarar en el servidor | Es texto libre que se busca y se lista en pantalla; cifrarlo lo dejaría inservible. Lo correcto es no guardar el dato personal innecesario | Art. 4 b (finalidad) y art. 4 g |
| 1 | **Datos sensibles o de menores** (salud, orientación política, origen étnico, etc.) | No los encontré en columnas propias. Podrían venir en un PDF o en un texto libre | **Sí, siempre**, si aparecen | Tienen tratamiento restringido | Art. 5, 6 y 7 |
| — | Contraseñas | Supabase Auth | Ya las protege Supabase (no están en nuestras tablas) | Tomado de cómo funciona Supabase; no lo verifiqué en su documentación | Art. 4 g |
| — | **No cifrar:** nombres de funcionarios en su cargo, fechas, radicados, estados, accesos, huellas SHA-256 | Varias | No | Cifrarlos rompería búsquedas y la auditoría. Los datos del cargo público suelen ser públicos: **por verificar con DATIC** (Ley 1712 de 2014) | — |

**Dos cuidados técnicos al cifrar el celular** (verificados en el código):
- La clave de cifrado va en la bóveda (Vault) de Supabase, **no** en una tabla ni en el repositorio.
- Hoy el celular tiene un índice único (`ux_directorio_telefono`, [04_directorio_notificaciones.sql](../supabase/04_directorio_notificaciones.sql)) y la app envía WhatsApp con ese número. Al cifrar, la unicidad se garantiza con una huella aparte y el número solo se descifra en el servidor, para quien tenga permiso.

### B. Dónde se deben agregar llaves foráneas

Una llave foránea (FK) hace que la base **rechace** un dato que no existe en el catálogo. Apoya el principio de calidad del
dato (**art. 4, literal d**) y el derecho a rectificar (**art. 8, literal b**): se corrige el nombre en un solo lugar, no en cuatro.
Detalle y figura: página «Relaciones del modelo de datos» (ver sección 6, grupo D).

| Prioridad | Tabla y columna hoy | Llave que falta | Apunta a | Nota |
|---|---|---|---|---|
| **Alta** | `historico_requerimientos.organismo` (texto) | `dependencia_id` | `dependencias(id)` | Antes hay que **medir** cuántos nombres no tienen pareja exacta |
| **Alta** | `directorio.organismo` (texto) | `dependencia_id` | `dependencias(id)` | Hoy lo cuida un disparador, no la estructura |
| **Alta** | `notificaciones.organismo` (texto) | `dependencia_id` | `dependencias(id)` | Destinatario y teléfono pueden quedar como «fotografía» del envío |
| **Alta** | `historico_requerimientos.ente` (texto) | `ente_id` | `entes(id)` | Igual: medir antes |
| Media | `pm_planes.contraloria` (texto) y `ente_id` (opcional) | Hacer `ente_id` **obligatorio** | `entes(id)` | Retirar el texto como fuente de verdad |
| Media | `informes.alcance` (texto) | `dependencia_id` (vacío = todas) | `dependencias(id)` | — |
| Media | `accesos.user_id`, `informes.generado_por`, y los `created_by`, `reportado_por`, `revisado_por`, `subido_por`, `enviado_por`, `updated_by` (uuid sueltos) | Llave | `profiles(id)` | Con `on delete set null` o, mejor, desactivar cuentas y no borrarlas |
| Baja | `pm_avances (accion_id, plan_id)` y `pm_acciones (hallazgo_id, plan_id)` | Llave compuesta | `pm_acciones (id, plan_id)` y `pm_hallazgos (id, plan_id)` | Hoy el plan de la acción lo vigila un disparador; el del avance no encontré quién lo vigile |
| **NO agregar** | `audit_log.usuario` y `registro_id` | — | — | La auditoría debe sobrevivir aunque se borre el registro o la cuenta |
| **NO todavía** | `requerimientos.hist_key`, `tema_manual.row_key`, `cruce_revision.clave` (claves de texto) | — | `historico_requerimientos(id)` | **No se puede apuntar al `id` del histórico**: la carga de Excel borra y reinserta por vigencia ([16_carga_excel.sql:63](../supabase/16_carga_excel.sql#L63)) y los `id` cambian. `hist_key` existe justo para que «los cierres sobrevivan a una recarga» ([12_operativo_desde_historico.sql:9-10](../supabase/12_operativo_desde_historico.sql#L9-L10)). Primero hay que cargar el histórico por «actualizar o insertar» y no por «borrar y volver a insertar» |

### C. Para que aguante muchos usuarios: las llaves solas no bastan

Con unos 4.300 registros y pocos usuarios **hoy no hay problema**. Estos son los puntos que se sentirían primero al crecer
(verificados en los scripts; hay que **medir** antes de cambiar nada):

1. **Índices en las columnas con llave.** PostgreSQL no los crea solo. Según los scripts, no aparecen índices para: `requerimientos.ente_id`, `alertas_log.requerimiento_id`, `profiles.dependencia_id`, `pm_planes.ente_id`, `pm_planes.plan_origen_id`, `pm_avances.plan_id`, `pm_avances.dependencia_id`, `pm_avisos.dependencia_id`, `pm_traslados.plan_id`, `pm_informes_avance.documento_id`, `archivo_documentos.requerimiento_id` (y `pm_prorrogas.plan_id` y `accion_id` solo con índices parciales). Se confirma en producción con una consulta de solo lectura (ver P22).
2. **La auditoría hace fila.** Cada escritura en una tabla auditada toma el mismo candado global ([01_schema.sql:188](../supabase/01_schema.sql#L188), `pg_advisory_xact_lock(727001)`). Con muchas personas escribiendo a la vez, todas esperan turno. Además `verificar_cadena_auditoria()` recorre toda la tabla ([01_schema.sql:260](../supabase/01_schema.sql#L260)): cuanto más crezca `audit_log`, más tarda.
3. **Las políticas de seguridad (RLS)** llaman `current_rol()` directamente en cientos de lugares (149 veces en el instalador). Supabase recomienda envolverlo en `(select …)` para que se calcule una vez por consulta y no por fila. Por medir.
4. **Plan de Supabase.** El proyecto es gratuito (`.github/workflows/mantener-activo.yml`). Sus límites de conexiones y almacenamiento: por verificar.

### D. Orden seguro para las llaves foráneas (cuando se apruebe)

1. **Medir** (solo lectura): cuántos nombres del histórico, directorio y notificaciones no coinciden con `dependencias` o `entes`.
2. Agregar la columna nueva **vacía y opcional**; llenarla con el emparejamiento; revisar lo que no coincida a mano.
3. Crear la llave como `not valid` y después `validate constraint` (no bloquea la tabla).
4. Ajustar la app (2.x y `frontend/` de la 3.0) para escribir el id.
5. Cada paso es un **script numerado nuevo** (desde el 32), idempotente, con consulta de verificación. Primero se ensaya en `control-entes-prueba`. Lo ejecutas tú.
> **Aviso importante:** este documento NO es concepto jurídico. Las partes legales (secciones 1 y 2) son un resumen para
> orientar el trabajo y las revisa DATIC, que pide concepto jurídico si lo considera necesario, antes de tomarlas como definitivas.
> Lo que dice sobre el código fue verificado en los archivos citados (ruta y línea).

Marcas que se usan en todo el documento:
**Hecho** = existe y se verificó · **Parcial** = existe pero incompleto · **Pendiente** = falta hacerlo ·
**Por verificar** = no se sabe todavía, hay que preguntar o comprobar.

---

## 1. Normas que se deben tener presentes (vigencia y texto por verificar)

| Norma | De qué trata, en una línea |
|---|---|
| Ley 1581 de 2012 | Régimen general de protección de datos personales (habeas data). |
| Decreto 1377 de 2013 | Reglamenta la ley: autorización, aviso de privacidad, políticas de tratamiento, transmisiones. Hoy está compilado en el Decreto Único 1074 de 2015. |
| Decreto 886 de 2014 | Registro Nacional de Bases de Datos (RNBD). También compilado en el Decreto 1074 de 2015. |
| Superintendencia de Industria y Comercio (SIC) | Autoridad de control. Su Circular Única (título sobre protección de datos) trae instrucciones, entre ellas las del RNBD. |
| Ley 1712 de 2014 | Transparencia y acceso a la información pública: convive con la 1581 y hay que armonizarlas. |
| Tabla de Retención Documental (TRD) de la Alcaldía | No es una norma general, es un instrumento propio: define cuánto tiempo se guarda cada documento. Se necesita para decidir plazos de supresión. |

## 2. Lo esencial de la Ley 1581 (resumen para orientarse)

- **Principios (art. 4):** legalidad, finalidad, libertad, veracidad, transparencia, acceso y circulación restringida,
  seguridad y confidencialidad.
- **Derechos del titular (art. 8):** conocer, actualizar y rectificar sus datos; pedir prueba de la autorización; ser
  informado del uso; presentar quejas ante la SIC; revocar la autorización o pedir la supresión (con límites si hay
  deber legal de conservar el dato); acceder gratis a sus datos.
- **Deberes del Responsable (art. 17):** entre otros, garantizar el ejercicio de los derechos, conservar prueba de la
  autorización cuando se necesite, informar la finalidad, **proteger los datos con medidas de seguridad**, tramitar
  consultas y reclamos, y avisar a la SIC si hay violaciones a los códigos de seguridad.
- **Plazos de respuesta:** consultas, 10 días hábiles (prórroga de 5); reclamos, 15 días hábiles (prórroga de 8)
  (arts. 14 y 15).
- **Datos sensibles (art. 5) y de niños, niñas y adolescentes (art. 7):** tratamiento restringido; hay que saber si la
  app los recibe.
- **Autorización (art. 9) y excepciones (art. 10):** no se exige autorización cuando una entidad pública pide la
  información en ejercicio de sus funciones legales. Qué datos de la app caen en esa excepción: **Por verificar** con DATIC.
- **RNBD (art. 25):** inscripción de las bases de datos. Si aplica a la Alcaldía y desde cuándo: **Por verificar**.
- **Transferencia y transmisión internacional (art. 26 y decreto reglamentario):** relevante porque Supabase aloja la
  base en East US (`docs/datic/PREGUNTAS_FRECUENTES_TI.md`, pregunta 16). Qué se necesita para ese caso: **Por verificar** con DATIC.

## 3. Quién es quién (por confirmar con DATIC)

| Papel | Quién sería | Estado |
|---|---|---|
| **Responsable del tratamiento** | Alcaldía Distrital de Santiago de Cali (decide para qué se usan los datos) | Por verificar (¿la Alcaldía como entidad o una dependencia específica?) |
| **Encargado del tratamiento** (trata datos por cuenta del Responsable) | Supabase (base de datos, archivos, funciones, correos de acceso); GitHub (publica la app y guarda las copias cifradas de los lunes); proveedor del correo SMTP (aún no configurado, pendiente de DATIC) | Por verificar (contrato o términos con cada uno) |
| **Área o persona que atiende consultas y reclamos** | No definida | Pendiente |

## 4. Inventario de datos personales que la app tiene hoy

Verificado leyendo los scripts SQL y el código. **No incluye los datos que dependan del contenido de los PDF o de lo que
escriban los usuarios en campos libres** (ver filas marcadas con ⚠).

| Dato | Tabla y campo | De quién | Archivo y línea | Quién lo ve (por RLS) |
|---|---|---|---|---|
| Correo y nombre de la cuenta | `profiles.email`, `profiles.nombre` | Funcionarios y contratistas con cuenta | [01_schema.sql:47-48](../supabase/01_schema.sql#L47-L48) | Cada uno el suyo; admin, alcalde y control interno todos (ver [MODELO_DE_DATOS.md](MODELO_DE_DATOS.md)) |
| Nombre del secretario, correo y teléfono de la dependencia | `dependencias.secretario_nombre`, `correo`, `telefono` | Titulares de dependencias | [01_schema.sql:34-37](../supabase/01_schema.sql#L34-L37) | Usuarios activos |
| Nombre y celular de secretarios y directores | `directorio.nombre`, `directorio.telefono` | Gabinete | [04_directorio_notificaciones.sql:11-12](../supabase/04_directorio_notificaciones.sql#L11-L12) | Supervisión todo; otros su dependencia |
| Destinatario, teléfono y texto del WhatsApp enviado | `notificaciones.destinatario`, `telefono`, `mensaje` | Gabinete | [04_directorio_notificaciones.sql:18-27](../supabase/04_directorio_notificaciones.sql#L18-L27) | Igual que el directorio |
| Quién ingresó y cuándo | `accesos.user_id`, `created_at` | Usuarios | [00_instalar_todo.sql](../supabase/00_instalar_todo.sql) (tabla `accesos`) | Supervisión; cada uno el suyo |
| Responsable de cada acción de un plan | `pm_acciones.responsable` | Funcionarios | [13_planes_mejoramiento.sql:66](../supabase/13_planes_mejoramiento.sql#L66) | Supervisión todo; otros su dependencia |
| Correo de aviso y de copia | `pm_avisos.correo`, `copia` | Secretarios y Control Interno | [24_avisos_planes.sql:28-29](../supabase/24_avisos_planes.sql#L28-L29) | Supervisión |
| Quién reportó y revisó un avance | `pm_avances.reportado_por`, `revisado_por`, `reportado_email`, `revisado_email` | Funcionarios | [13_planes_mejoramiento.sql:98-100](../supabase/13_planes_mejoramiento.sql#L98-L100) | Supervisión todo; otros su dependencia |
| ⚠ Asunto de cada requerimiento | `requerimientos.asunto`, `historico_requerimientos.asunto` | Puede traer nombres o documentos de **particulares** escritos en el asunto | [01_schema.sql](../supabase/01_schema.sql), [03_historico.sql](../supabase/03_historico.sql) | Por dependencia (histórico: supervisión todo) |
| ⚠ Copia de cada registro en la auditoría | `audit_log.payload` y `cambios` | Cualquiera de los anteriores | [01_schema.sql:159-160](../supabase/01_schema.sql#L159-L160) | Supervisión |
| ⚠ Documentos PDF (soportes, planes, archivo documental) | Depósitos `soportes`, `archivo` de Supabase Storage | Lo que contenga cada PDF | [DESPLIEGUE.md](DESPLIEGUE.md) | Por reglas del depósito |
| ⚠ Copias de seguridad | Archivo `.json.gz` semanal (12 se conservan) y copia externa cifrada de GitHub (90 días) | Todo lo anterior | [RESPALDOS.md](RESPALDOS.md) | Quien tenga acceso a la copia |
| ⚠ Excel y CSV de trabajo | `datos_privados/`, `etl/` | Todo lo anterior | [etl/README.md](../etl/README.md) | Quien use ese equipo |

**Lo que NO se encontró** (verificado con búsqueda en `supabase/`): no hay cédula, dirección ni fecha de nacimiento como
columnas propias, ni cifrado de columnas (`pgp_sym_*`, `crypt(`, `hmac(`: 0 resultados). Un documento de ciudadano
solo podría aparecer escrito dentro de un asunto o de un PDF.

## 5. Medidas de seguridad que ya existen

| Medida | Dónde está | Estado |
|---|---|---|
| Cada dependencia solo ve lo suyo (RLS en todas las tablas) | [SEGURIDAD.md](SEGURIDAD.md); pruebas de políticas en `tests/rls.test.mjs` (89 verificaciones) | Hecho |
| Cuentas por invitación, solo correos @cali.gov.co | [SEGURIDAD.md](SEGURIDAD.md) | Hecho |
| Verificación en dos pasos obligatoria para el Super administrador | [ENTREGA_DATIC.md](ENTREGA_DATIC.md) línea 121 | Parcial (otros roles: no) |
| Contraseña mínima de 10 caracteres con letras y números | [SEGURIDAD.md](SEGURIDAD.md) | Hecho |
| Ocultar nombres y documentos de particulares en pantalla, informes y exportaciones (`maskPII`) | [10-historico-y-directorio-datos.js:395](../src/js/10-historico-y-directorio-datos.js#L395) | Parcial: lo hace el navegador; el dato completo llega al navegador de quien tiene permiso |
| Auditoría inmutable con cadena SHA-256 | [01_schema.sql:149-270](../supabase/01_schema.sql#L149-L270) | Hecho |
| Huella SHA-256 de cada PDF y de cada informe | [04-capa-de-datos.js:374](../src/js/04-capa-de-datos.js#L374), [16-informe-ejecutivo.js:320](../src/js/16-informe-ejecutivo.js#L320) | Hecho |
| La app solo lleva la clave pública; las secretas están en la bóveda y en secretos de GitHub | [ENTREGA_DATIC.md](ENTREGA_DATIC.md) línea 127 | Hecho |
| Copia diaria en Supabase (desde el 5-dic-2026) y copia externa cifrada AES-256 | [RESPALDOS.md:125-138](RESPALDOS.md#L125-L138) | Hecho |
| Datos reales fuera del repositorio (`datos_privados/` en `.gitignore`) | [.gitignore](../.gitignore) | Hecho |
| Cifrado de columnas (celular, correo, documento) | — | Pendiente (ver P8) |

## 6. Agenda de ajustes (la lista viva)

Orden sugerido: primero lo que no depende de programar (documentos y decisiones), después lo técnico.
Al cerrar un punto, cambiar su estado y anotar la fecha en la sección 9.

### A. Documentos y trámites (los revisa DATIC; Erika los pide y los lleva)

| N.º | Qué se necesita | Quién | Estado |
|---|---|---|---|
| P1 | **Política de Tratamiento de Datos Personales** de la Alcaldía: confirmar si ya existe una general y si cubre esta app, o si hay que hacer un anexo | DATIC | Por verificar |
| P2 | **Aviso de privacidad** visible en la pantalla de ingreso y donde se pidan datos (cuentas, directorio) | DATIC revisa el texto | Construido en la 3.0 (ingreso y «Mi cuenta»), con correo provisional; sin revisión de DATIC |
| P3 | **Base legal por grupo de titulares**: funcionarios con cuenta, gabinete en el directorio, particulares citados en los asuntos. Definir en cada caso si se trata por función legal (excepción del art. 10) o si se necesita autorización | DATIC, con concepto jurídico si lo considera necesario | Pendiente |
| P4 | **Registro Nacional de Bases de Datos**: confirmar si la Alcaldía ya lo hizo, qué bases inscribió y si esta app es una base nueva o parte de una ya inscrita | DATIC | Por verificar |
| P5 | **Canal de consultas y reclamos** con responsable, formato y registro de plazos (10 y 15 días hábiles) | DATIC / Atención al ciudadano | Pendiente |
| P6 | **Contratos o términos con los encargados**: Supabase, GitHub y el proveedor de correo. Incluye la **transmisión/transferencia internacional**, porque la base está en East US | DATIC | Por verificar |
| P7 | **Procedimiento de incidentes de seguridad**: quién decide, a quién se avisa y cuándo se informa a la SIC | DATIC | Pendiente |

### B. Ajustes técnicos (los hace Claude con aprobación de Erika; todo lo de Supabase lo ejecuta ella)

| N.º | Qué se necesita | Por qué | Estado |
|---|---|---|---|
| P8 | **Cifrar el celular** (`directorio.telefono`, `notificaciones.telefono`, `dependencias.telefono`) con `pgcrypto` y la clave en Vault; y decidir sobre los correos. Qué se cifra y qué no: ver Resumen sencillo, parte A. Hay que cuidar el índice único del teléfono y el envío de WhatsApp | Seguridad (art. 4 g y art. 17 d) | Pendiente de decisión |
| P9 | **Guardar fuera de Supabase la huella del último eslabón de la auditoría** (por ejemplo cada lunes, junto con la copia externa) | Detectar una cadena reconstruida por un administrador. La fórmula no usa clave secreta | Pendiente de decisión |
| P10 | **Decidir qué pasa con `audit_log` ante una rectificación o supresión.** Es inmutable por diseño y guarda copia completa del registro en `payload` | Choque entre auditoría inmutable y derecho de supresión; se resuelve con DATIC y con la TRD | Pendiente de decisión |
| P11 | **Plazos de conservación y borrado**: accesos, notificaciones, auditoría, copias (12 semanales; 90 días la externa). Hoy no hay borrado por antigüedad | Principio de finalidad y supresión | Pendiente (depende de la TRD) |
| P12 | **Minimizar lo que se guarda**: revisar si `notificaciones.mensaje` debe conservar el texto completo y si `asunto` necesita poder traer datos de particulares | Principio de finalidad | Pendiente |
| P13 | **Enmascarar en el servidor y no solo en el navegador** (vista o función que devuelva el asunto ya oculto a quien no necesita el dato completo) | Hoy lo hace `maskPII` en el navegador | Pendiente de decisión |
| P14 | **Verificación en dos pasos para más roles** (hoy solo el Super administrador) | Seguridad | Pendiente de decisión |
| P15 | **Módulo o registro de solicitudes de titulares** (consulta, rectificación, supresión) con fecha límite y estado | Cumplir los plazos del art. 14 y 15 | Pendiente (depende de P5) |
| P16 | **Revisar si hay datos sensibles o de menores** en los textos libres (asunto, observaciones) y en los PDF de esta aplicación | Inventario de la sección 4 | Por verificar |
| P17 | **Revisar el contenido de los PDF y Excel**: reglas para no subir documentos con datos innecesarios; qué hacer con los CSV de `etl/` | Principio de minimización | Pendiente |
| P18 | **Prueba automática** para cada medida técnica nueva (regla de este repositorio: toda regla nueva lleva su prueba en `tests/`) | Calidad | Se aplica cuando se haga cada punto |

### C. Decisión de entrega a DATIC (afecta varios puntos de arriba)

| N.º | Qué se necesita | Estado |
|---|---|---|
| P19 | En el documento de las dos opciones para DATIC (seguir con Supabase o instalar en el servidor de la Alcaldía) agregar el efecto en protección de datos: con Supabase hay transmisión internacional (P6); en el servidor propio no, pero la seguridad pasa a ser de la Alcaldía. Ver [ENTREGA_DATIC.md](ENTREGA_DATIC.md) sección 7 | Pendiente |

### D. Modelo relacional y escala (hallazgos del 1-dic-2026; nada de esto está hecho)

Todo lo de esta tabla toca Supabase: se entrega como script numerado nuevo, se ensaya en `control-entes-prueba` y lo ejecuta Erika.

| N.º | Qué se necesita | Por qué | Estado |
|---|---|---|---|
| P20 | **Medir, solo lectura:** cuántos nombres de `organismo` y `ente` del histórico, del directorio y de las notificaciones no coinciden con `dependencias` y `entes` | Es el paso previo a cualquier llave; dice cuánta limpieza hay | Pendiente (Claude prepara la consulta, Erika la ejecuta) |
| P21 | **Llaves de texto a id** (parte B del Resumen sencillo, prioridad alta y media): `dependencia_id` y `ente_id` en histórico, directorio y notificaciones; `ente_id` obligatorio en `pm_planes` | Calidad del dato (art. 4 d), corrección en un solo lugar (art. 8 b), menos duplicación | Pendiente de aprobación (depende de P20) |
| P22 | **Índices en columnas con llave:** consulta de solo lectura en producción que liste las llaves sin índice y, según el resultado, un script de índices (lista en Resumen sencillo, parte C) | Joins y borrados rápidos al crecer | Pendiente |
| P23 | **Llaves de los uuid sueltos hacia `profiles(id)`** (`accesos.user_id`, `created_by`, `reportado_por`, etc.) | Integridad de «quién hizo qué» | Pendiente de decisión |
| P24 | **Cambiar la carga de Excel del histórico** de «borrar y reinsertar» ([16_carga_excel.sql:63](../supabase/16_carga_excel.sql#L63)) a «actualizar o insertar» | Mientras los `id` cambien en cada carga, `hist_key`, `tema_manual` y `cruce_revision` no pueden apuntar por id | Pendiente de decisión |
| P25 | **Auditoría y escala:** el candado global (`01_schema.sql:188`) y la verificación completa (`:260`). Evaluar verificar por tramos y medir cuánto espera cada escritura | Muchas personas escribiendo a la vez | Pendiente (medir primero) |
| P26 | **RLS:** envolver `current_rol()` en `(select …)` en las políticas, **después de medir** | Rendimiento en tablas grandes | Pendiente (medir primero) |
| P27 | **Cifrar las copias de Supabase** (diarias desde el 5-dic-2026) | Contienen toda la base (art. 17 d) | Hecho: AES-256-GCM desde el 11-dic-2026 (`RESPALDOS.md`) |
| P28 | **Prueba de carga con datos ficticios** (10 y 100 veces el volumen actual) en el proyecto de prueba, antes de decidir P25 y P26 | No cambiar nada «a ciegas» | Pendiente |
| P29 | **El plan del backend FastAPI no menciona la Ley 1581.** El plan ([docs/migracion/README.md](migracion/README.md) §9 y fases F5 a F8) no trae cifrado de columnas, enmascarado en el servidor ni llaves foráneas (busqué «1581», «cifr», «pgcrypto», «datos personales», «llave foránea» y «normaliz»: solo aparece la cookie cifrada y `maskPII` en el navegador). Hay que agregar estos requisitos (P8, P13, P21) a la F5 y a la entrega a DATIC | El backend es donde DATIC cifraría, enmascararía y fijaría el usuario por transacción | Pendiente (anotar en [ENTREGA_DATIC.md](ENTREGA_DATIC.md)) |
| P30 | **Normalizar la base (P20 y P21) antes de que DATIC arme el backend.** Los repositorios y modelos del backend se escriben sobre las tablas; si las llaves por texto siguen, quedan escritas en el código | Es más barato corregir el esquema antes de la F5 que después | Pendiente de decisión |
| P31 | **Aclarar el alcance:** el FastAPI (F5 y F6) **no** se construye en este trabajo (decisión del 11-nov-2026: hasta F4 y entrega a DATIC). Alojamiento (D-19) lo decide DATIC | Evitar que se dé por hecho que ya existe | Hecho (verificado el 1-dic-2026: no hay código de backend en el repositorio) |

## 7. Preguntas abiertas para DATIC

1. ¿La Alcaldía ya tiene Política de Tratamiento de Datos y un Oficial o área responsable? ¿Cuál es?
2. ¿Quién figura como Responsable del tratamiento para esta aplicación?
3. ¿Esta app necesita inscripción propia en el RNBD o se incluye en una base ya inscrita?
4. ¿Alcanza la excepción de autorización por función legal para los funcionarios, el directorio y los particulares
   citados en los asuntos?
5. ¿Qué exige el uso de Supabase en East US (transmisión internacional)? ¿Se necesita contrato o cláusulas?
6. ¿Cuánto tiempo manda la TRD que se conserven los requerimientos, planes, accesos y auditoría?
7. Si un titular pide suprimir su dato y ese dato está en la auditoría inmutable o en copias, ¿qué se hace?
8. ¿Hay datos sensibles o de menores en los textos libres o en los PDF de esta aplicación?

## 8. Cómo se usa este documento

- Un punto nuevo se agrega al final de su tabla, con el siguiente número «P» libre. No se renumera lo existente.
- Un punto cerrado no se borra: cambia a **Hecho** y se anota en la sección 9 con la fecha y la evidencia (commit, correo,
  concepto jurídico).
- Lo que dependa de un concepto jurídico se escribe tal cual se emita, con el nombre de quien lo emitió y la fecha.
- Nada de lo que toque Supabase se ejecuta sin que Erika lo apruebe (regla del proyecto).

## 9. Bitácora de cambios del documento

| Fecha | Cambio | Quién |
|---|---|---|
| 1-dic-2026 | Creación: marco normativo, inventario de datos verificado en el código, medidas existentes y agenda P1 a P19 | Claude, a pedido de Erika |
| 1-dic-2026 | Se agregan P29 a P31: el plan del backend FastAPI (F5 a F8, para DATIC) no contempla Ley 1581, cifrado ni llaves foráneas | Claude, a pedido de Erika |
| 1-dic-2026 | Se vuelve el documento general de hallazgos. Se agrega el Resumen sencillo (datos a cifrar y norma, llaves foráneas por agregar, escala, orden seguro) y la agenda D (P20 a P28). Se ajusta P8. Hallazgo: `requerimientos` sí se enlaza con el histórico por la clave de texto `hist_key`, por diseño, porque el histórico se recarga borrando filas | Claude, a pedido de Erika |
