# Limitaciones y pendientes · Control de Entes

Expediente técnico para DATIC · Estado al 9 de diciembre de 2026. Lista de lo que **sigue vigente** (lo ya corregido no se
repite aquí), priorizada. Criterio: «prefiero mostrar una debilidad honesta que una afirmación falsa». La lista completa,
con su historia, esfuerzo estimado y fuentes, está en `docs/datic/LIMITACIONES_Y_PENDIENTES.md` del repositorio.

**Prioridad:** _Crítica_ = debe resolverse antes de declarar la aplicación lista para producción institucional; _Alta_ =
antes o durante la migración; _Media_ = deuda que se programa después.

## 1. Resumen

| Prioridad | Lo principal                                                                                                         |
| --------- | -------------------------------------------------------------------------------------------------------------------- |
| Crítica   | Plan gratuito de Supabase, Ley 1581, restauración y traslado de cuentas no probados, plantillas sin respaldo          |
| Alta      | Solo direcciones `*.supabase.co`, cuentas administradoras personales, `pg_net` y `ce_app`, CSP, cifrado del celular, SMTP, carga ×100, backend sin conectar |
| Media     | Cobertura, recorrido de pantallas, auditoría de `config`, MFA de supervisión, documentación y licencia               |

Ya corregidos en producción (no se repiten abajo): registro público cerrado y cuentas nuevas inactivas; PDF de soportes
por dependencia y ruta propia; funciones ejecutables sin sesión; activación de cuentas solo por la función; registro de la
suscripción con **dos firmas**.

## 2. Prioridad crítica

| Pendiente                                                                                                   | Responsable                    | Cuándo                                              |
| ----------------------------------------------------------------------------------------------------------- | ------------------------------ | --------------------------------------------------- |
| Producción en el **plan gratuito** de Supabase: sin acuerdo de servicio ni copias del proveedor             | DATIC                          | Por definir con DATIC en la reunión del 11-dic-2026 |
| **Ley 1581 incompleta:** aviso de privacidad, política aplicada, canal de titulares, contratos con encargados, procedimiento de incidentes | Jurídica, DATIC y Planeación | Por definir con Jurídica                 |
| **Restauración en otro servidor nunca probada**; RTO y simulacro no acordados; las cuentas de Auth no están en la copia | Equipo de desarrollo y DATIC | Antes de migrar                          |
| **Plantillas de oficio sin respaldo** (no están en ninguna copia)                                           | Equipo de desarrollo           | Sin fecha fijada                                    |

## 3. Prioridad alta

| Pendiente                                                                                                   | Responsable                       | Cuándo                                              |
| ----------------------------------------------------------------------------------------------------------- | --------------------------------- | --------------------------------------------------- |
| La 3.0 solo acepta direcciones `*.supabase.co`: la opción B1 exige un cambio de código                      | Equipo de desarrollo (si DATIC elige B1) | Después de la decisión de alojamiento        |
| Cuentas administradoras de GitHub y Supabase a nombre de una persona; traspaso a cuentas institucionales    | DATIC                             | Por definir con DATIC en la reunión del 11-dic-2026 |
| `pg_net` al alcance del rol `ce_app` del backend (decidir antes de llevarlo a producción)                    | DATIC                             | Antes de llevar `ce_app` a producción               |
| Sin CSP ni cabeceras de seguridad en la app publicada                                                       | Equipo de desarrollo; DATIC (proxy) | Sin fecha fijada                                  |
| Celular en claro (cifrado decidido, sin hacer); 125 filas antiguas de auditoría con celular completo        | Equipo de desarrollo; Jurídica y DATIC (las 125 filas) | Sin fecha fijada               |
| Revisión automática de dependencias y de secretos en CI                                                     | Equipo de desarrollo              | En preparación                                      |
| Correo SMTP no configurado (resumen semanal y avisos de planes apagados)                                    | DATIC (cuenta SMTP)               | Sin fecha fijada (decide DATIC)                     |
| Protección contra contraseñas filtradas apagada (solo en plan de pago)                                      | DATIC (plan)                      | Con la decisión del plan                            |
| Backend construido y sin conectar; alojamiento definitivo                                                   | DATIC (alojamiento); equipo (conexión) | Después de la decisión; conexión en 8 días hábiles |
| Prueba de carga: con 100 veces el volumen aún no cumple; repetirla con el backend en Render                 | Equipo de desarrollo              | En curso                                            |
| Monitoreo sin alertas a una persona                                                                         | DATIC (plataforma)                | Sin fecha fijada (decide DATIC)                     |
| Sin documento de operación y soporte (quién atiende, horario, tiempos)                                      | DATIC                             | Por definir con DATIC en la reunión del 11-dic-2026 |
| Igualdad completa entre producción y el repositorio por comprobar (3 funciones, scripts 27 a 31)           | Equipo de desarrollo              | Por verificar                                       |
| Instalación desde cero con todos los scripts nunca repetida en un Supabase vacío                           | Equipo de desarrollo              | Sin fecha fijada                                    |
| Copias dentro de Supabase sin cifrar; copia externa con cifrado no autenticado                             | Equipo de desarrollo              | Sin fecha fijada                                    |

## 4. Prioridad media

| Pendiente                                                                                  | Responsable                  | Cuándo                |
| ------------------------------------------------------------------------------------------ | ---------------------------- | --------------------- |
| Cobertura de pruebas no medida                                                             | Equipo de desarrollo         | Sin fecha fijada      |
| Sin recorrido automático de pantallas para la 3.0                                          | Equipo de desarrollo         | Sin fecha fijada      |
| MFA obligatorio solo para el Super administrador                                           | Responsable del proyecto     | Pendiente de decisión |
| `config` sin auditoría; descargas de PDF no registradas                                    | Equipo de desarrollo; Jurídica (descargas) | Sin fecha fijada |
| La huella del PDF la calcula el navegador                                                  | Equipo de desarrollo (backend) | Con la conexión del backend |
| Valores de Supabase Auth sin anotar (duración del token, mínimo de contraseña, intentos)   | Equipo de desarrollo         | Por verificar         |
| 15 funciones sin `search_path` fijo; `pg_net` en `public`                                  | Equipo de desarrollo         | Sin fecha fijada      |
| Sin aviso de cuentas pendientes de activar (hoy, revisión semanal manual)                  | Equipo de desarrollo         | Sin fecha fijada      |
| Brechas de norma en Planes: cerrar un plan sin requisito, la dependencia no propone prórrogas, nota «no aprueba ni refrenda» | Responsable con Control Interno | Pendiente de decisión |
| pdf.js con una vulnerabilidad mitigada; falta actualizarlo                                 | Equipo de desarrollo         | Sin fecha fijada      |
| Sin archivo `LICENSE`; titularidad del código                                              | Jurídica                     | Por definir con Jurídica |
| Enmascarado en el servidor: quién ve el asunto completo de un requerimiento                | Responsable con Jurídica     | Sin fecha fijada      |
| Retención documental según la TRD                                                          | Jurídica y archivo           | Sin fecha fijada      |
| Columnas de autor sin llave foránea; textos que duplican catálogos                         | Equipo de desarrollo         | Pendiente de decisión |
| Accesibilidad y contraste no medidos                                                       | Equipo de desarrollo         | Sin fecha fijada      |

## 5. Qué depende de quién

| Quién                          | Qué                                                                                                              |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| DATIC                          | Alojamiento de la producción y del backend, plan de Supabase, SMTP, dominio y TLS, monitoreo, soporte, cuentas institucionales, `pg_net` |
| Jurídica y Planeación          | Ley 1581, decreto de la política de datos, licencia, retención, quién ve el asunto completo, las 125 filas antiguas |
| Responsable del proyecto       | Secretos, configuración de autenticación, rol del backend en producción, MFA de supervisión, brechas de planes     |
| Equipo de desarrollo           | El resto                                                                                                         |

## 6. Pendientes por definir o por verificar

| Pendiente                                                                                     | Responsable                 | Cuándo                                              |
| --------------------------------------------------------------------------------------------- | --------------------------- | --------------------------------------------------- |
| Dónde vive la producción: A) Supabase de pago, B1) autoalojado, B2) PostgreSQL y backend propios | DATIC                    | Por definir con DATIC en la reunión del 11-dic-2026 |
| Precio del plan de pago de Supabase                                                           | DATIC                       | Por verificar                                       |
| Dónde queda el backend: seguir en Render o pasar a servidores de la Alcaldía                  | DATIC                       | Sin fecha fijada (decide DATIC)                     |
| Costo del plan de GitHub de la organización y del servidor definitivo                         | DATIC                       | Por definir con DATIC en la reunión del 11-dic-2026 |
| Fechas, participantes y resultados del piloto con Control Interno                             | DATIC con la responsable    | Por definir con DATIC en la reunión del 11-dic-2026 |
| Responsable y horario de soporte                                                              | DATIC                       | Por definir con DATIC en la reunión del 11-dic-2026 |
| Responsable de la revisión semanal de cuentas inactivas                                       | DATIC                       | Por definir con DATIC en la reunión del 11-dic-2026 |
| Administradores institucionales, custodio de secretos y rotación de llaves                    | DATIC                       | Por definir con DATIC en la reunión del 11-dic-2026 |
| Integración con directorio activo y prueba de penetración externa, si DATIC las exige         | DATIC                       | Sin fecha fijada (decide DATIC)                     |
| Número del decreto de la política de tratamiento de datos personales                          | Planeación                  | Por verificar                                       |
| Texto oficial de la Res. 1000.30.00.24.043 de 2024 y quién suscribe por delegación            | Control Interno y Jurídica  | Por verificar                                       |
| Casos reales en la app: cerrar con PDF, activar una cuenta, cargar el plan firmado y registrar la suscripción | Equipo de desarrollo | Por verificar                               |
