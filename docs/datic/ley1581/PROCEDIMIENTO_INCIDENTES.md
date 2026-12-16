# Procedimiento de incidentes de seguridad con datos personales · Control de Entes

> **Borrador para revisión de DATIC.** Incluye la parte técnica (detección, contención y recuperación) y su
> encaje con la política de seguridad de la información de la Alcaldía (NTC ISO/IEC 27001). Complementa, no reemplaza,
> el procedimiento de incidentes que DATIC tenga para toda la Alcaldía.

## 1. Qué es un incidente y por qué se reporta

- La Ley 1581 de 2012 obliga al Responsable a informar a la SIC «cuando se presenten violaciones a los códigos de
  seguridad y existan riesgos en la administración de la información de los Titulares» (art. 17, literal n); al
  Encargado, igual (art. 18, literal k).
- La Circular Única de la SIC, Título V, numeral 2.1 literal f (ii), define incidente de seguridad como «la violación de
  los códigos de seguridad o la pérdida, robo y/o acceso no autorizado de información de una base de datos» del
  Responsable o del Encargado, y fija el plazo de reporte: **dentro de los quince (15) días hábiles siguientes al
  momento en que se detecten y sean puestos en conocimiento de la persona o área encargada de atenderlos**. Los
  Responsables obligados a inscribirse lo reportan en el RNBD; los no obligados y los Encargados, por el aplicativo del
  micrositio de la Delegatura de Protección de Datos o por los canales de la SIC. Fuente (versión 29-09-2022):
  https://sedeelectronica.sic.gov.co/sites/default/files/normatividad/092022/T%C3%ADtulo%20V%20Versi%C3%B3n%2029-09-2022.pdf
- La Alcaldía, como persona jurídica de naturaleza pública, está entre los obligados a inscribir sus bases (Decreto 1074
  de 2015, art. 2.2.2.26.1.2 literal b), por lo que el reporte va **en el RNBD** (ver `FICHA_RNBD.md`).

## 2. Roles

| Rol | Quién | Responsabilidad |
| --- | --- | --- |
| Responsable de la aplicación | Oficina de la Secretaría Privada y Despacho del Alcalde (administradora de Control de Entes) | Recibe el aviso, activa este procedimiento, toma las medidas de contención de la app, lleva el registro |
| Seguridad de la información | DATIC | Analiza, contiene a nivel de infraestructura, conserva evidencia, decide con el Responsable el cierre |
| Decisión del reporte | DATIC con el Responsable de la aplicación; piden concepto jurídico si lo consideran necesario | Define si hay que reportar a la SIC y comunicar a los titulares; revisa los textos |
| Quien reporta el incidente en el RNBD | Usuario de la Alcaldía con acceso al RNBD (**por verificar** quién es) | Hace el reporte dentro del plazo |
| Encargados | Supabase, GitHub, Render, proveedor de correo | Avisan según su DPA (ver `ENCARGADOS_Y_TRANSFERENCIA.md` §3) |

## 3. Detección: qué ya tiene la aplicación

| Señal | Cómo se ve | Fuente |
| --- | --- | --- |
| Alteración o borrado en la auditoría | `verificar_cadena_auditoria()` encuentra eslabones rotos en la cadena SHA-256 | `supabase/01_schema.sql:153-164`, `:248` |
| Fallas de copia, avisos o resúmenes | Filas con nivel `error` o `aviso` en `eventos_sistema` | `supabase/17_respaldos_y_monitoreo.sql:27-36`; `supabase/functions/respaldo/index.ts:69` |
| Cambios en cuentas (invitar, activar, desactivar) | Tabla `cuentas_eventos` | `supabase/10_cuentas.sql:7-13`; `supabase/functions/gestion-cuentas/index.ts:77-78` |
| Ingresos | Tabla `accesos` (quién y cuándo) | `supabase/05_actividad_informes.sql:6-10` |
| Avisos de seguridad del proveedor | «Advisors» del panel de Supabase | `docs/datic/SEGURIDAD.md` §9 |
| Reporte externo de vulnerabilidad | Reporte privado de GitHub (pestaña Security) | `SECURITY.md` |
| Copia externa que no llega | Alerta del flujo de la copia externa | `.github/workflows/copia-externa.yml`; `docs/RESPALDOS.md` |

## 4. Pasos

### 4.1 Recibir y registrar (el mismo día)

1. Anotar en el registro de incidentes (§6): fecha y hora de detección, quién lo detectó, qué se vio, sistemas y datos
   posiblemente afectados.
2. Avisar a DATIC. **Desde ese momento corre el plazo de 15 días hábiles** del reporte a la SIC.

### 4.2 Contener (en horas)

| Situación | Medida | Cómo, en esta app |
| --- | --- | --- |
| Cuenta comprometida o uso indebido | Desactivar la cuenta: bloquea el ingreso en Auth y marca el perfil inactivo | Gestión de cuentas → «Desactivar» (función `gestion-cuentas`, acción `desactivar`, `index.ts:298-307`; bloqueo de 876000 h, `reglas.js:28`). Ojo: desactivar desde «Otras cuentas» en la 3.0 escribe `activo = false` directo sin llamar a la acción `desactivar` (`frontend/src/dominio/cuentas.ts:115-121`), así que no bloquea el ingreso en Auth: usar la acción `desactivar` de Gestión de cuentas |
| Sesiones abiertas de esa cuenta | Cerrar sesiones | Panel de Supabase (Authentication → Users), por DATIC o el administrador |
| Clave o secreto expuesto | Rotar: claves del proyecto (API keys), `RESUMEN_CLAVE`, secretos SMTP, clave de cifrado de la copia externa (`RESPALDO_CLAVE_CIFRADO`), contraseña del rol del backend | Panel de Supabase y secretos de GitHub; **solo la persona autorizada escribe los valores nuevos** |
| Vulnerabilidad en la app | Corregir en rama con prueba, validar y publicar; si es grave, retirar la versión publicada | `SECURITY.md`; `scripts/publicar-pages.mjs` |
| Copia o archivo filtrado | Identificar qué copia (fecha) y quién la tuvo; si es la externa, está cifrada con AES-256 | `.github/workflows/copia-externa.yml:44-59` |

### 4.3 Conservar evidencia

Antes de corregir: exportar las filas relevantes de `audit_log`, `accesos`, `cuentas_eventos` y `eventos_sistema`, y
los registros del panel de Supabase del periodo. Guardarlas fuera del repositorio (nunca en GitHub) donde DATIC indique.

### 4.4 Recuperar

- Datos alterados o borrados: restaurar desde la copia diaria (se conservan 14, `supabase/functions/respaldo/index.ts:40`)
  o desde la copia externa, con `scripts/restaurar-respaldo.mjs` y `scripts/restaurar-archivos.mjs`, siguiendo
  `docs/RESPALDOS.md` («Restaurar»). Primero en `control-entes-prueba`.
- Verificar después: `verificar_cadena_auditoria()` sin eslabones rotos y conteos de tablas iguales a los esperados.

### 4.5 Evaluar y decidir (DATIC, con el Responsable de la aplicación)

- ¿Hubo violación de códigos de seguridad, pérdida, robo o acceso no autorizado a datos personales? Si sí, se reporta a
  la SIC aunque no se conozca aún todo el alcance; se completa después.
- ¿Qué titulares y qué datos? (ver inventario en `POLITICA_APLICADA_A_LA_APP.md` §4).
- ¿Se comunica a los titulares? La ley no fija en los textos leídos un plazo de comunicación al titular: **por
  verificar**; lo define DATIC, que pide concepto jurídico si lo considera necesario. Se recomienda comunicar cuando el
  incidente pueda afectarlos (por ejemplo, celulares o correos expuestos), con lo que pasó, qué datos, qué se hizo y
  qué pueden hacer.

### 4.6 Reportar a la SIC (dentro de 15 días hábiles desde la detección)

Por el RNBD, en el registro de la base de Control de Entes (si ya está inscrita; si no, inscribirla es requisito previo,
ver `FICHA_RNBD.md`). Lo que pide el formulario del RNBD: **por verificar** con el manual del usuario del RNBD en
sic.gov.co.

### 4.7 Cerrar

Registrar causa, medidas, fecha del reporte a la SIC, comunicaciones y lecciones; convertir cada debilidad en tarea
(`docs/datic/SEGURIDAD.md` §11).

## 5. Aviso de los encargados

Cada proveedor avisa según su DPA: Supabase, cuando sea posible, en 48 horas; GitHub, Render y Google «sin demora
indebida» (`ENCARGADOS_Y_TRANSFERENCIA.md` §3). El aviso llega al correo de la cuenta dueña de cada servicio: **por
verificar** que esos correos sean institucionales y que alguien los lea.

## 6. Registro de incidentes (plantilla)

| Campo | Valor |
| --- | --- |
| Número |  |
| Fecha y hora de detección / de conocimiento del área |  |
| Quién lo detectó y cómo |  |
| Descripción |  |
| Datos y titulares afectados (tipo y cantidad aproximada) |  |
| Medidas de contención (con hora) |  |
| Evidencia conservada (dónde) |  |
| Decisión del §4.5 (reportar sí/no; comunicar a titulares sí/no) |  |
| Fecha límite del reporte a la SIC (15 días hábiles) |  |
| Fecha y número del reporte en el RNBD |  |
| Comunicación a titulares (fecha y medio) |  |
| Causa raíz y tareas derivadas |  |
| Cierre (fecha, quién) |  |

## 7. Por verificar

- Procedimiento general de incidentes de DATIC y cómo se integra este.
- Quién tiene usuario en el RNBD para reportar incidentes y qué campos pide el formulario.
- Correos que reciben los avisos de incidentes de Supabase, GitHub y Render.
- Vigencia del numeral 2.1 literal f del Título V (versión leída: 29-09-2022).
