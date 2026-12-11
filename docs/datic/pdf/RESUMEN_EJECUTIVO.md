# Resumen ejecutivo · Control de Entes

Expediente técnico para DATIC · Alcaldía de Santiago de Cali · **Estado al 9 de diciembre de 2026**.

Versión ejecutiva. La versión detallada y las evidencias están en el repositorio
`seguimiento-control-entes-cali/control-entes` (GitHub, sin datos reales ni secretos), carpeta `docs/datic/` (incluye `ANEXO_EVIDENCIAS.md`).

## 1. Qué es

Aplicación web instalable (PWA) para el seguimiento de los **requerimientos** que los entes de control (Contraloría,
Procuraduría, Personería y otros) dirigen a las dependencias de la Alcaldía, y de los **planes de mejoramiento** suscritos con
la Contraloría General de Santiago de Cali y la Contraloría General de la República. Reemplaza el Excel con seguimiento
por muestreo: cada requerimiento tiene responsable, plazo, semáforo, cierre con radicado ORFEO y PDF, y auditoría.

- **Usuarios:** cinco roles. Super administrador, Alcalde / Despacho y Control Interno ven todas las dependencias;
  Secretario(a) / Director(a) y Enlace operativo, solo la suya. Producción (conteo del 7-dic-2026): 32 perfiles, 4 activos.
- **Planes de mejoramiento:** todo hallazgo de la Contraloría es administrativo y puede tener además incidencia fiscal,
  disciplinaria, penal u otra; la app registra esa incidencia y sus traslados. El plan lleva **dos firmas** (representante
  legal y ordenador del gasto): la dependencia carga el PDF firmado y Control Interno registra la suscripción. Si
  el plan obtiene **menos de 80 puntos**, la Contraloría de Cali debe solicitar un proceso sancionatorio; la app
  calcula una calificación estimada para verlo a tiempo.

## 2. Arquitectura

| Pieza                                  | Estado                                                                                                                                                                                                                                                                      |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| App 3.0 (React + TypeScript)           | En uso, publicada en GitHub Pages (`/v3/`) y conectada directo a Supabase de producción                                                                                                                                                                                     |
| Base de datos y servicios              | Supabase, **plan gratuito** (sin acuerdo de servicio ni copias del proveedor): PostgreSQL 17.11 con RLS (seguridad por fila: la base filtra qué filas ve cada usuario), Auth con contraseña y TOTP (código de dos pasos), Storage privado, 3 Edge Functions desplegadas (4 en el repositorio); 47 scripts numerados (01 a 51, sin 11, 35, 42 ni 50). Copia diaria (14) y copia externa semanal cifrada |
| Backend propio (Python 3.12 + FastAPI) | **Construido y no conectado a la 3.0**: 72 rutas y 88 operaciones, en contenedor. Corre en preproducción en un servidor provisional de **Render** (`control-entes-backend-prueba`, Virginia, EE. UU.) con la base de prueba y datos ficticios                                |

La app se desarrolló con inteligencia artificial y **no usa IA al funcionar**; la construyeron **204 agentes al 9-dic-2026**
(implementadores, validadores y de análisis), con cada cambio validado por un agente distinto del que lo hizo.

## 3. Seguridad, calidad y pruebas

| Control              | Estado                                                                                                                                                   |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Permisos por rol     | Aplicados por la base (RLS), no solo por la pantalla; probados rol por rol en PostgreSQL real en cada cambio                                             |
| Auditoría encadenada | Encadenada con SHA-256, inalterable desde la aplicación y verificable                                                                                    |
| Cuentas y PDF        | Solo por invitación (registro público cerrado); toda cuenta nueva nace inactiva; cada cuenta lee solo los PDF de su dependencia                          |
| Pruebas automáticas  | 3.851 pruebas del backend y 485 de la 3.0, en verde; pruebas de la base en PostgreSQL real; cuatro comprobaciones obligatorias en GitHub. Cobertura: **no medida** |

**Abiertas:** sin CSP; Ley 1581 parcial; celular en claro (cifrado decidido, pendiente); restauración en otro servidor
no probada; riesgo de `pg_net` con el rol del backend en producción. Lista completa en el capítulo 8.

## 4. Rendimiento

Meta: **240 usuarios a la vez** (el triple de los unos 80 de hoy), respuesta menor de 2 s. Prueba de carga del 8-dic-2026
contra la base de prueba, con 2 procesos y 20 conexiones por proceso; falta repetirla con el backend en Render:

| Volumen de datos | Usuarios      | Resultado                                                                    |
| ---------------- | ------------- | ---------------------------------------------------------------------------- |
| Los de hoy       | 80, 150 y 240 | **Cumple** en 4 de 5 corridas (una de 150 no cumplió; causa no determinada) |
| 10 veces         | 240           | **Cumple** (p95 peor 0,546 s)                                                |
| 100 veces        | 240           | **No cumple todavía** (p95 de 6,5 a 10,2 s)                                  |

p95: el 95 % de las respuestas tardó menos que ese tiempo.

## 5. Qué se le pide a DATIC

1. **Decidir dónde vive la producción:** A) Supabase en la nube con plan de pago (precio **por verificar**); B1) Supabase
   autoalojado en un servidor de la Alcaldía (no probado); B2) PostgreSQL y backend propios (exige terminar el backend).
   **Hoy solo la opción A funciona sin desarrollo.**
2. **Decidir dónde queda el backend:** hoy corre en el servidor provisional de Render, que paga la responsable del proyecto.
3. Servidor (si B1 o B2), dominio con TLS, cuenta **SMTP** institucional (hoy los correos automáticos están apagados),
   custodio de secretos, RTO/RPO, monitoreo y soporte.
4. Revisión de Ley 1581 (DATIC, parte técnica; Jurídica, parte legal), directorio
   activo (hoy **no integrado**) y, con Jurídica, quién ve el asunto completo de un requerimiento.

**Siguientes pasos:** definir con DATIC (reunión del 11-dic-2026) dónde viven la producción y el backend; luego conectar
la 3.0 al backend por grupos, con interruptor y vuelta atrás (8 días hábiles).
