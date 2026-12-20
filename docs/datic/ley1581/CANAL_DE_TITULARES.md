# Canal de consultas y reclamos de los titulares · Control de Entes

> **Borrador para revisión de DATIC.** Incluye la propuesta técnica del §6. Nada de lo propuesto aquí está
> implementado en la aplicación.

## 1. Principio

Las solicitudes sobre datos personales de esta base entran por los **canales oficiales de atención de la Alcaldía**
(los mismos de las PQRSD), no por un canal paralelo. La aplicación no recibe solicitudes de personas externas: solo
apoya el registro y el cumplimiento de los plazos.

Canales publicados por la Alcaldía (https://www.cali.gov.co/participacion/publicaciones/136949/): virtual, telefónico
(195; +57 602 885 6173, 885 6174, 885 6178; línea nacional 01 8000 222 195), presencial (CAM, Avenida 2 Norte # 10-70)
y chat asistido. El correo `contactenos@cali.gov.co` aparece «temporalmente fuera de servicio».

**Por definir con DATIC:** el canal exacto y el área que recibe las solicitudes de datos personales según la
política de la Alcaldía (ver `POLITICA_APLICADA_A_LA_APP.md` §1). Mientras se define, el aviso de privacidad de la app
indica un correo institucional provisional (`AVISO_DE_PRIVACIDAD.md` §2); lo que llegue a él se radica según el §4.

## 2. Quién puede pedir

Decreto 1074 de 2015, art. 2.2.2.25.4.1: el titular (acreditando su identidad), sus causahabientes, su representante o
apoderado, y quien actúe por estipulación a favor de otro. Los derechos de niños, niñas y adolescentes los ejercen
quienes estén facultados para representarlos.

## 3. Plazos (Ley 1581 de 2012, arts. 14 y 15)

| Tipo | Paso | Plazo |
| --- | --- | --- |
| **Consulta** (conocer qué datos hay) | Respuesta | Máximo **10 días hábiles** contados desde la fecha de recibo |
| | Si no se puede responder a tiempo | Se informa el motivo y la nueva fecha, que no puede superar **5 días hábiles** más |
| **Reclamo** (corregir, actualizar, suprimir o señalar un incumplimiento) | Reclamo incompleto | Se requiere al interesado **dentro de los 5 días siguientes** al recibo; si pasan **2 meses** sin completarlo, se entiende que desistió |
| | Reclamo completo | Leyenda **«reclamo en trámite»** y el motivo en la base, en máximo **2 días hábiles**; se mantiene hasta decidir |
| | Respuesta | Máximo **15 días hábiles** contados desde el día siguiente a la fecha de recibo |
| | Si no se puede responder a tiempo | Se informa el motivo y la nueva fecha, que no puede superar **8 días hábiles** más |

El titular solo puede acudir a la SIC después de agotar la consulta o el reclamo (art. 16).

## 4. Procedimiento interno

1. **Recibir.** La solicitud llega por un canal oficial y queda radicada (número y fecha). Si llega a la Oficina de la
   Secretaría Privada por otra vía, se radica por el canal oficial el mismo día.
2. **Clasificar.** Consulta o reclamo; verificar la identidad o la representación (art. 2.2.2.25.4.1).
3. **Registrar** en el registro de solicitudes (§6) con la fecha límite calculada en días hábiles.
4. **Reclamo completo:** marcar la leyenda «reclamo en trámite» en los datos afectados en máximo 2 días hábiles.
5. **Buscar los datos del titular** en esta base (consulta de solo lectura que la dependencia administradora pide a
   DATIC o al administrador de la base): `profiles`, `accesos`, `directorio`, `dependencias`, `notificaciones`,
   `audit_log` (por el correo o el identificador del usuario) y textos libres que lo mencionen.
6. **Decidir** si procede la corrección o la supresión; si hay duda, DATIC pide concepto jurídico. La supresión no
   procede cuando hay deber legal de conservar (Decreto 1074 de 2015, art. 2.2.2.25.2.6), por ejemplo documentos
   sujetos a la TRD o la auditoría.
7. **Aplicar el cambio** por la aplicación (por ejemplo, corregir el nombre o el celular en el directorio). El cambio
   queda en la auditoría.
8. **Responder** por escrito dentro del plazo, por el mismo canal.
9. **Cerrar** el registro: quitar la leyenda, anotar la respuesta y la fecha.
10. **Semestralmente**, consolidar los reclamos recibidos. La Circular Única de la SIC (Título V, numeral 2.3) pide a
    los Responsables obligados a inscribirse en el RNBD actualizar el reporte de reclamos dentro de los 15 primeros
    días hábiles de febrero y agosto (ver `FICHA_RNBD.md`).

## 5. Qué ya existe en la aplicación que sirve para responder

| Necesidad | Lo que existe | Fuente |
| --- | --- | --- |
| Corregir nombre, correo o celular del directorio | Pantalla del directorio; la base solo deja escribir a admin y alcalde | `supabase/04_directorio_notificaciones.sql:39-40` |
| Saber qué se cambió y quién | Auditoría encadenada | `supabase/01_schema.sql:153-164` |
| Desactivar una cuenta | Función `gestion-cuentas`, acción `desactivar` (bloquea el ingreso en Auth) | `supabase/functions/gestion-cuentas/index.ts:438-462` |
| Registro de solicitudes de titulares | **No existe** | — |
| Leyenda «reclamo en trámite» | **No existe** | — |

## 6. Propuesta técnica para registrarlo en la app (sin implementar)

Requiere script nuevo numerado, ensayo en `control-entes-prueba`, validación por otro agente y pruebas en `tests/`.

1. **Tabla `solicitudes_titulares`** con: radicado, canal, fecha de recibo, tipo (consulta o reclamo), titular
   (correo o nombre), datos afectados (tabla y registro), estado (recibida, incompleta, en trámite, respondida,
   desistida), fecha límite calculada, prórroga (sí/no y nueva fecha), respuesta y fecha de respuesta.
   - RLS: solo admin y el rol que se defina con DATIC; nunca las dependencias.
   - Auditada con el disparador de auditoría existente.
2. **Fecha límite en días hábiles** con el calendario de festivos que la 3.0 ya usa en el navegador
   (`frontend/src/dominio/dias-habiles.ts`). La base no tiene una tabla de festivos (búsqueda de «festivo» en los
   scripts: solo comentarios); para calcular el plazo en el servidor habría que agregarla o calcularlo en el backend.
3. **Leyenda «reclamo en trámite»**: una vista o columna que marque los registros afectados mientras el reclamo esté
   abierto, visible para quien consulte ese dato en la app.
4. **Alertas**: aviso en el tablero de administración cuando falten 3 días hábiles para el vencimiento.
5. **Reporte semestral**: consulta que cuente los reclamos por tipo y semestre (insumo del RNBD).

## 7. Por verificar

- Canal y área oficiales para datos personales según el decreto de la política (DATIC).
- Si la Alcaldía ya tiene un sistema de PQRSD con registro y plazos que pueda usarse en lugar del §6 (DATIC); en ese
  caso la app solo necesita la leyenda «reclamo en trámite».
- Dónde se calcula la fecha límite (base o backend).
