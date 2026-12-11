# Siguientes pasos y decisiones de DATIC · Control de Entes

Expediente técnico para DATIC · Estado al 9 de diciembre de 2026. Qué se le pide decidir a DATIC y qué le corresponde a cada
parte para los siguientes pasos.

## 1. Decisiones que se piden a DATIC

| Decisión                                                                                      | Cuándo                                              |
| --------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| Dónde vive la producción: A) Supabase de pago, B1) autoalojado, B2) PostgreSQL y backend propios | Por definir con DATIC en la reunión del 11-dic-2026 |
| Plan de Supabase (hoy producción está en el plan gratuito, sin acuerdo de servicio ni copias del proveedor) | Por definir con DATIC en la reunión del 11-dic-2026 |
| Dónde queda el backend: seguir en Render o pasar a servidores de la Alcaldía                  | Sin fecha fijada (decide DATIC)                     |
| Conexión de la 3.0 al backend: se hace por grupos en 8 días hábiles, después de la decisión de alojamiento | Después de la decisión                  |
| Correo SMTP (resumen semanal y avisos de planes, hoy apagados)                                | Sin fecha fijada (decide DATIC)                     |
| Cuentas administradoras de GitHub y Supabase: traspaso a cuentas institucionales              | Por definir con DATIC en la reunión del 11-dic-2026 |
| Administradores institucionales, custodio de secretos y rotación de llaves                    | Por definir con DATIC en la reunión del 11-dic-2026 |
| `pg_net` al alcance del rol `ce_app` del backend                                              | Antes de llevar `ce_app` a producción               |
| Costo del plan de GitHub de la organización y del servidor definitivo                         | Por definir con DATIC en la reunión del 11-dic-2026 |
| Responsable y horario de soporte; documento de operación                                      | Por definir con DATIC en la reunión del 11-dic-2026 |
| Responsable de la revisión semanal de cuentas inactivas                                       | Por definir con DATIC en la reunión del 11-dic-2026 |
| Fechas, participantes y resultados del piloto con Control Interno                             | Por definir con DATIC en la reunión del 11-dic-2026 |
| Integración con directorio activo y prueba de penetración externa, si DATIC las exige         | Sin fecha fijada (decide DATIC)                     |

## 2. Qué depende de quién

| Quién                          | Qué                                                                                                              |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| DATIC                          | Alojamiento de la producción y del backend, plan de Supabase, SMTP, dominio y TLS, monitoreo, soporte, cuentas institucionales, `pg_net` |
| Jurídica y Planeación          | Ley 1581, decreto de la política de datos, licencia, retención, quién ve el asunto completo, las 125 filas antiguas |
| Responsable del proyecto       | Secretos, configuración de autenticación, rol del backend en producción, MFA de supervisión, reglas de planes      |
| Equipo de desarrollo           | El resto                                                                                                         |
