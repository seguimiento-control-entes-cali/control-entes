# Siguientes pasos y decisiones de DATIC · Control de Entes

Expediente técnico para DATIC · Estado al 9 de diciembre de 2026. Qué se le pide decidir a DATIC, qué le corresponde a cada
parte y la lista única de brechas y puntos por verificar del expediente. Los demás capítulos remiten a este.

## 1. Decisiones que se piden a DATIC

| Decisión                                                                                      | Cuándo                                              |
| --------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| Dónde vive la producción: A) Supabase de pago, B1) autoalojado, B2) PostgreSQL y backend propios | Por definir con DATIC en la reunión del 11-dic-2026 |
| Plan de Supabase (hoy producción está en el plan gratuito, sin acuerdo de servicio ni copias del proveedor) | Por definir con DATIC en la reunión del 11-dic-2026 |
| Dónde queda el backend: seguir en Render o pasar a servidores de la Alcaldía                  | Sin fecha fijada (decide DATIC)                     |
| Conexión de la 3.0 al backend: se hace por grupos en 8 días hábiles, después de la decisión de alojamiento | Después de la decisión                  |
| Correo SMTP (resumen semanal y avisos de planes, hoy apagados)                                | Sin fecha fijada (decide DATIC)                     |
| Integración con directorio activo y prueba de penetración externa, si DATIC las exige         | Sin fecha fijada (decide DATIC)                     |

## 2. Qué depende de quién

| Quién                          | Qué                                                                                                              |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| DATIC                          | Alojamiento de la producción y del backend, plan de Supabase, SMTP, dominio y TLS, monitoreo, soporte |
| Jurídica                       | Ley 1581, decreto de la política de datos, licencia, retención, quién ve el asunto completo, las 125 filas antiguas |
| Responsable del proyecto       | Secretos, configuración de autenticación, rol del backend en producción, MFA de supervisión, reglas de planes      |
| Equipo de desarrollo           | El resto                                                                                                         |

## 3. Brechas y pendientes, por tema

### 3.1 Alojamiento y plan

- Producción en el **plan gratuito** de Supabase: sin acuerdo de servicio ni copias del proveedor; una consulta dos veces al
  día evita que el proyecto se pause; la protección de contraseñas filtradas solo existe en el plan Pro. Precio del plan
  de pago: **por verificar**.
- Opción B1 (Supabase autoalojado): **no probada** y bloqueada por un cambio de código (la 3.0 solo acepta direcciones
  `*.supabase.co`; 1-2 días-persona). Por verificar: recursos del servidor, formato de la clave pública, claves de firma,
  `pg_cron`, `pg_net`, Vault y la librería de correo sin salida a internet.
- Backend en un servidor **provisional** de Render, que paga la responsable; el alojamiento definitivo lo decide DATIC.
- GitHub y Supabase se administran con la cuenta de la responsable; faltan cuentas institucionales y un custodio de
  secretos.

### 3.2 Correo

- **SMTP sin configurar:** el resumen semanal está apagado y `avisos-planes` no está desplegada. Falta la cuenta SMTP
  institucional de DATIC.

### 3.3 Backend

- **Sin conectar a la 3.0:** la interfaz habla directo con la Data API pública de Supabase; el objetivo es que el backend
  sea el único intermediario y luego desactivar esa API.
- El rol `ce_app` del backend solo existe en la base de prueba; llevarlo a producción exige decidir antes el riesgo de
  `pg_net` (capítulo 4, §9.5).
- Rendimiento: con 100 veces el volumen de hoy y 240 usuarios **no cumple todavía** la meta de 2 s; falta repetir la prueba
  de carga con el backend en Render.

### 3.4 Seguridad

- **Sin CSP** ni cabeceras de seguridad en la app publicada.
- Fuerza bruta, duración del token y mínimo de contraseña del servidor: dependen de Supabase Auth (**por verificar**).
- La auditoría no registra descargas de PDF ni cambios de `config`; la cadena no usa una clave secreta.
- pdf.js con una vulnerabilidad mitigada, sin actualizar; 15 funciones sin `search_path` fijo; escáner de secretos en la
  integración continua no implementado; `pip-audit` del backend por verificar.
- **Ley 1581 parcial** (detalle en el capítulo 4, §10.3).
- **Celular en claro** en el directorio: cifrado decidido, sin hacer; 125 filas antiguas de la auditoría conservan el número
  completo (deciden Jurídica y DATIC).
- Quién ve el asunto completo de un requerimiento: por decidir con Jurídica. Directorio activo: no integrado.
- Quién rota cada secreto y cada cuánto: por definir con DATIC.

### 3.5 Continuidad

- **RTO no medido ni acordado**; simulacro de recuperación no hecho.
- Restauración **en otro servidor nunca probada**; la restauración real de archivos está por verificar.
- Cuentas (`auth.users` y factores MFA) y plantillas de oficio **sin copia**; método para trasladar las cuentas
  conservando sus identificadores: por verificar.
- Copias dentro de Supabase sin cifrar; la frase de cifrado de la copia externa debe guardarse fuera de GitHub.

### 3.6 Instalación

- La instalación completa desde cero en un Supabase vacío y el alta del primer Super administrador **no se han ensayado**;
  no hay `docker-compose` para el backend.

### 3.7 Calidad

- **Cobertura no medida** en ninguna capa.
- La rama `main` no exige aprobación humana y los administradores pueden saltarse las reglas; se corrige al terminar.

### 3.8 Por verificar con casos reales, normas y lecturas técnicas

- En la app: cerrar un requerimiento con PDF, «Activar» una cuenta, cargar el plan firmado y registrar la suscripción.
- Texto oficial de la Res. 1000.30.00.24.043 de 2024 (calificación y prórrogas) y quién suscribe por delegación; número del
  decreto de la política de tratamiento de datos de la Alcaldía.
- Técnicos: versión de Deno de las Edge Functions; igualdad completa entre las políticas y funciones de producción y las
  del repositorio; regla de protección de `main` leída con una cuenta administradora; que la demo de la 3.0 aplique
  exactamente las mismas reglas que la base en todos los casos (hoy se prueba por muestras); que `ce_app` pueda de verdad
  enviar peticiones hacia afuera por `pg_net` (deducido, no probado).
