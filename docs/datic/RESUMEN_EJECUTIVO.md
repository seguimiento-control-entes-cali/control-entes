# Resumen ejecutivo · Control de Entes

Expediente técnico para DATIC · Alcaldía de Santiago de Cali · **Estado al 16 de diciembre de 2026**. Fuentes: «Anexo: evidencias».

## 1. Qué es

Aplicación web instalable (PWA) para el seguimiento de los **requerimientos** que los entes de control (Contraloría,
Procuraduría, Personería y otros) dirigen a las dependencias de la Alcaldía, y de los **planes de mejoramiento** suscritos con
la Contraloría General de Santiago de Cali y la Contraloría General de la República. Antes se llevaba en un Excel de Control
Interno con seguimiento por muestreo. Hoy cada requerimiento tiene responsable, plazo, semáforo, cierre con radicado ORFEO y PDF, y
auditoría encadenada (`FUNCIONALIDADES.md`).

- **Usuarios:** cinco roles. Super administrador, Alcalde / Despacho y Control Interno ven todas las dependencias;
  Secretario(a) / Director(a) y Enlace operativo, solo la suya (`supabase/01_schema.sql`). Producción (conteo del 7-dic-2026):
  32 perfiles, 4 activos.
- **Planes de mejoramiento:** el plan lleva dos firmas (representante legal y ordenador del gasto); la dependencia carga el
  PDF firmado y Control Interno registra la suscripción (scripts 43 y 51).

## 2. Arquitectura

| Pieza                                  | Estado                                                                                                                                                                              |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| App 3.0 (React + TypeScript)           | **Única en uso**, publicada en `/v3/` de GitHub Pages (no se usa Vercel) y conectada a Supabase de producción; las lecturas del grupo encendido pasan por el backend propio. La 2.6.2 está **retirada** y redirige a `/v3/`                  |
| Base de datos y servicios              | Supabase, **plan gratuito** (sin acuerdo de servicio ni copias del proveedor): PostgreSQL 17.11 con RLS en todas las tablas (29 en el repositorio, 28 en producción), Auth con contraseña y TOTP, Storage privado, 4 Edge Functions en el repositorio (3 en producción, sin `avisos-planes`); 61 scripts numerados (01 a 64, sin 11, 35 ni 59). Copia diaria cifrada (14) y copia externa semanal cifrada en GitHub |
| Backend propio (Python 3.12 + FastAPI) | **Conectado a la 3.0 por grupos**: 75 rutas y 93 operaciones (`backend/openapi.json`), en contenedor. La 3.0 usa el servidor propio `control-entes-backend` (Render, Virginia, EE. UU.) con la base de producción; hoy están encendidos, con lectura y escritura, los grupos «lectura» y «requerimientos»; planes y sistema y cuentas se encienden uno por día hábil. Si el servidor falla, la 3.0 vuelve sola a Supabase. Un segundo servidor, `control-entes-backend-prueba`, queda para ensayos con la base de prueba y datos ficticios |

La app se desarrolló con inteligencia artificial y **no usa IA al funcionar** (`GOBIERNO_Y_OPERACION.md` §11); la hicieron
270 agentes al 17-dic-2026 (implementadores, validadores y de análisis).

## 3. Seguridad, calidad y pruebas

| Control               | Estado                                                                                                                                  |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Permisos por rol      | Aplicados por la base (RLS), no solo por la pantalla; probados rol por rol en PostgreSQL real en cada cambio                              |
| Auditoría encadenada  | Encadenada con SHA-256, inalterable desde la aplicación y verificable (el dueño de la base podría alterarla; por eso se verifica la cadena) |
| Cuentas y archivos PDF | Solo por invitación (registro público cerrado); toda cuenta nueva nace inactiva y la activa un administrador; cada cuenta lee solo los PDF de su dependencia (scripts 45 a 47) |
| Pruebas automáticas   | En GitHub en cada cambio (reglas, base con PGlite, 3.0, backend); cuatro comprobaciones obligatorias, entre ellas `backend-puerta`. Cada cambio lo hace un agente y lo valida otro distinto (`CALIDAD_Y_PRUEBAS.md`). La 3.0 tiene 610 pruebas y el backend 3.949, en verde. Cobertura: **no medida** |

**Abiertas** (`LIMITACIONES_Y_PENDIENTES.md`): sin CSP; Ley 1581 parcial; el celular sigue en claro (cifrado del
script 42 ejecutado en modo compatible; el dato queda oculto solo cuando se retire la columna en claro); restauración y traslado de cuentas a otro servidor
probados solo con datos ficticios en PostgreSQL, no en un servidor real; riesgo de `pg_net` con el rol
`ce_app` del backend, ya en producción (L-59).

## 4. Rendimiento

Meta: **240 usuarios a la vez** (el triple de los unos 80 de hoy), respuesta menor de 2 s. Prueba de carga del 8-dic-2026
contra la base de prueba, con 2 procesos y 20 conexiones por proceso en la máquina de GitHub, y del 19 y 20-dic-2026 contra el servidor de prueba
en Render (datos ficticios, solo lecturas; L-14):

| Volumen de datos | Usuarios      | Resultado                                                                   |
| ---------------- | ------------- | --------------------------------------------------------------------------- |
| Los de hoy       | 80, 150 y 240 | **Cumple** en 4 de 5 corridas (una de 150 no cumplió; causa no determinada)  |
| 10 veces         | 240           | **Cumple** tras el script 49 (p95 peor 0,546 s)                              |
| 100 veces        | 240           | El histórico completo **no cumple** (p95 de 2,07 y 2,76 s; 0 respuestas 5xx); por vigencia, sí |
| Los de hoy, en Render | 240      | **Cumple** (p95 peor 0,409 s)                                                |
| 5 años, en Render | 80 y 150     | **Cumple** (p95 peor 0,409 y 0,538 s)                                        |
| 5 años, en Render | 240          | **No cumple** si cada vez se baja la lista completa (2,33 y 2,18 s); **cumple** si no se vuelve a bajar lo que no cambió, como hará la 3.0 al leer del backend (0,298 s; una corrida) |

## 5. Qué se le pide a DATIC

1. **Decidir dónde vive la producción:** A) Supabase en la nube con plan de pago (precio **por verificar**); B1) Supabase
   autoalojado en un servidor de la Alcaldía (no probado); B2) PostgreSQL y backend propios (exige terminar el backend).
   **Hoy solo la opción A funciona sin desarrollo.**
2. **Decidir dónde queda el backend:** hoy corre en servidores provisionales de Render, que paga la responsable del proyecto.
3. Servidor (si B1 o B2), dominio con TLS, cuenta **SMTP** institucional (hoy los correos automáticos están apagados),
   custodio de secretos, RTO/RPO, monitoreo y soporte.
4. Revisión de los borradores de Ley 1581, directorio activo (hoy **no integrado**) y quién ve el asunto completo de un requerimiento (P-09).

**Siguientes pasos:** definir con DATIC dónde vive la producción y el backend y las fechas del
piloto con Control Interno; terminar de encender los grupos del backend (requerimientos, planes, sistema y cuentas), uno
por día hábil, con interruptor y vuelta atrás. Por hacer: medir la CPU y la
memoria del servidor de Render durante la carga (L-14).
