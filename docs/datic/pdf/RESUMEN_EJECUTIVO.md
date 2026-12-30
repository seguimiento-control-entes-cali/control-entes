# Resumen ejecutivo · Control de Entes

Expediente técnico para DATIC · Alcaldía de Santiago de Cali · **Estado al 29 de diciembre de 2026**.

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
| Base de datos y servicios              | Supabase: PostgreSQL 17.11 con RLS, Auth con contraseña y TOTP, Storage privado, 4 funciones del servidor (Edge Functions) en producción; 66 scripts numerados (01 a 69, sin 11, 35 ni 59). Copia diaria cifrada (14) y copia externa semanal cifrada   |
| Backend propio (Python 3.12 + FastAPI) | **Conectado a la 3.0 por grupos**: 76 rutas y 94 operaciones, en contenedor. La 3.0 usa el servidor propio `control-entes-backend` (**Render**, Virginia, EE. UU.) con la base de producción; hoy están encendidos, con lectura y escritura, los grupos «lectura» y «requerimientos»; planes y sistema y cuentas se encienden uno por día hábil. Si el servidor falla, la 3.0 vuelve sola a Supabase. Un segundo servidor, `control-entes-backend-prueba`, queda para ensayos con datos ficticios |
| Avisos de vencimiento                  | Correo automático desde la cuenta institucional, de lunes a viernes a las 8:00 a. m. Hoy va **solo al enlace de Control Interno**: los requerimientos que vencen en 2 días hábiles y los vencidos sin respuesta del mes, cada uno una sola vez. El aviso a las dependencias está construido y **apagado** |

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

Meta: **240 usuarios a la vez** (el triple de los unos 80 usuarios previstos), respuesta menor de 2 s (p95). Pruebas de carga con datos
ficticios, sin tocar producción: en una base desechable de GitHub Actions (2 procesos y 20 conexiones por proceso) y
contra el servidor de ensayos en Render (plan Starter, solo lecturas):

| Volumen de datos                       | Usuarios      | Resultado                                                                                                                                     |
| -------------------------------------- | ------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Los de hoy                             | 80, 150 y 240 | **Cumple** en 4 de 5 corridas en GitHub Actions (p95 de 1,07 s o menos); contra Render, 240 usuarios: p95 peor 0,409 s                        |
| 10 veces                               | 240           | **Cumple** (p95 peor 0,546 s; GitHub Actions)                                                                                                 |
| 100 veces (365.100 filas de histórico) | 240           | 0 errores del servidor; 12 de 13 pantallas con p95 menor de 0,42 s. El histórico completo de supervisión **no cumple** (2,07 a 2,76 s); pidiendo la vigencia en curso **cumple** (p95 0,60 a 0,68 s) |
| A 5 años (8.651 filas de histórico)    | 240           | Contra Render: pidiendo la lista completa cada vez **no cumple** (2,18 y 2,33 s); con la lectura condicional que usa la 3.0 (`ETag`, respuesta 304 si nada cambió) **cumple** (p95 peor 0,298 s); con 80 y 150 usuarios cumple también la lista completa |

## 5. Lo que se pide a DATIC

**Decidir dónde se aloja la aplicación en producción**: seguir en Supabase en la nube (con un plan de pago) o pasar a
servidores de la Alcaldía, y dónde queda el backend propio, que hoy corre en servidores provisionales de Render. Hoy la aplicación
funciona en Supabase en la nube; para las otras opciones el repositorio trae la guía de instalación y el traslado de
datos y cuentas, y los ajustes se dimensionan con la opción que se elija.

**Riesgo que pesa en esa decisión: la cuota del plan gratuito.** Supabase gratuito permite 5 GB de transferencia de salida
por ciclo para **toda la organización**, que comparten la base de prueba y la de producción. En el ciclo del 25 de
noviembre al 25 de diciembre de 2026 se usaron 5,288 GB (106 %): la aplicación en producción, solo 0,07 GB; el resto, las
pruebas de carga y automáticas contra la base de prueba. Si la cuota se supera, Supabase puede restringir también
producción (solo lectura o pausa). Medida tomada: pruebas pesadas detenidas y estimación de la transferencia antes de
cada prueba. Un plan de pago, o separar prueba y producción en organizaciones distintas, lo resuelve.
