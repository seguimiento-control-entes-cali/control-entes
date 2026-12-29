# Resumen ejecutivo · Control de Entes

Expediente técnico para DATIC · Alcaldía de Santiago de Cali · **Estado al 28 de diciembre de 2026**.

Versión ejecutiva. La versión detallada y las evidencias están en el repositorio
`seguimiento-control-entes-cali/control-entes` (GitHub, sin datos reales ni secretos), carpeta `docs/datic/` (incluye `ANEXO_EVIDENCIAS.md`).

## 1. Qué es

Aplicación web instalable (PWA) para el seguimiento de los **requerimientos** que los entes de control (Contraloría,
Procuraduría, Personería y otros) dirigen a las dependencias de la Alcaldía, y de los **planes de mejoramiento** suscritos con
la Contraloría General de Santiago de Cali y la Contraloría General de la República. Reemplaza el Excel con seguimiento
por muestreo: cada requerimiento tiene responsable, plazo, semáforo, cierre con radicado ORFEO y PDF, y auditoría.

- **Usuarios:** cinco roles. Super administrador, Alcalde / Despacho y Control Interno ven todas las dependencias;
  Secretario(a) / Director(a) y Enlace operativo, solo la suya. Producción (conteo del 7 de diciembre de 2026): 32 perfiles, 4 activos.
- **Planes de mejoramiento:** todo hallazgo de la Contraloría es administrativo y puede tener además incidencia fiscal,
  disciplinaria, penal u otra; la app registra esa incidencia y sus traslados. El plan lleva **dos firmas** (representante
  legal y ordenador del gasto): la dependencia carga el PDF firmado y Control Interno registra la suscripción (scripts 43 y
  51). Si el plan obtiene **menos de 80 puntos**, la Contraloría de Cali debe solicitar un proceso sancionatorio; la app
  calcula una calificación estimada para verlo a tiempo.

## 2. Arquitectura

| Pieza                                  | Estado                                                                                                                                                                                                                                        |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| App 3.0 (React + TypeScript)           | En uso, publicada en GitHub Pages (`/v3/`) y conectada a Supabase de producción; lo de los grupos encendidos (lectura y requerimientos) pasa por el backend propio                                                                                                                                   |
| Base de datos y servicios              | Supabase: PostgreSQL 17.11 con RLS, Auth con contraseña y TOTP, Storage privado, 3 funciones del servidor (Edge Functions); 61 scripts numerados (01 a 64, sin 11, 35 ni 59). Copia diaria cifrada (14) y copia externa semanal cifrada   |
| Backend propio (Python 3.12 + FastAPI) | **Conectado a la 3.0 por grupos**: 75 rutas y 93 operaciones, en contenedor. La 3.0 usa el servidor propio `control-entes-backend` (**Render**, Virginia, EE. UU.) con la base de producción; hoy están encendidos, con lectura y escritura, los grupos «lectura» y «requerimientos»; planes y sistema y cuentas se encienden uno por día hábil. Si el servidor falla, la 3.0 vuelve sola a Supabase. Un segundo servidor, `control-entes-backend-prueba`, queda para ensayos con datos ficticios |

La app se desarrolló con inteligencia artificial y **no usa IA al funcionar**; la construyeron **270 agentes al 17-dic-2026**
(implementadores, validadores y de análisis), con cada cambio validado por un agente distinto del que lo hizo.

## 3. Seguridad, calidad y pruebas

| Control              | Estado                                                                                                                                   |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Permisos por rol     | Aplicados por la base (RLS), no solo por la pantalla; probados rol por rol en PostgreSQL real en cada cambio                             |
| Auditoría encadenada | Encadenada con SHA-256, inalterable desde la aplicación y verificable                                                                    |
| Cuentas y PDF        | Solo por invitación (registro público cerrado); toda cuenta nueva nace inactiva; cada dependencia lee solo sus propios PDF               |
| Pruebas automáticas  | 4.049 pruebas del backend y 629 de la 3.0, en verde; pruebas de la base en PostgreSQL real; cuatro comprobaciones obligatorias en GitHub |

## 4. Rendimiento

Meta: **240 usuarios a la vez** (el triple de los unos 80 usuarios previstos), respuesta menor de 2 s. Prueba de carga del 8-dic-2026
contra la base de prueba, con 2 procesos y 20 conexiones por proceso:

| Volumen de datos | Usuarios      | Resultado                                                        |
| ---------------- | ------------- | ---------------------------------------------------------------- |
| Los de hoy       | 80, 150 y 240 | **Cumple** en 4 de 5 corridas (p95 de 1,07 s o menos)            |
| 10 veces         | 240           | **Cumple** (p95 peor 0,546 s; base desechable en GitHub Actions) |

## 5. Lo que se pide a DATIC

**Decidir dónde se aloja la aplicación en producción**: seguir en Supabase en la nube (con un plan de pago) o pasar a
servidores de la Alcaldía, y dónde queda el backend propio, que hoy corre en servidores provisionales de Render. Hoy la aplicación
funciona en Supabase en la nube; para las otras opciones el repositorio trae la guía de instalación y el traslado de
datos y cuentas, y los ajustes se dimensionan con la opción que se elija.
