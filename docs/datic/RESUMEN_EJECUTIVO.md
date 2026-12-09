# Resumen ejecutivo · Control de Entes

Expediente técnico para DATIC · Alcaldía de Santiago de Cali · Oficina de la Secretaría Privada y Despacho del Alcalde ·
**Estado al 9 de diciembre de 2026**. El detalle y las fuentes están en los demás documentos de esta carpeta; el archivo y las
líneas de cada dato, en el «Anexo: evidencias».

## 1. Qué es

Aplicación web instalable (PWA) para el seguimiento de los **requerimientos** que los entes de control (Contraloría,
Procuraduría, Personería y otros) dirigen a las dependencias de la Alcaldía, y de los **planes de mejoramiento** suscritos con
la Contraloría General de Santiago de Cali y la Contraloría General de la República. Antes se llevaba en un Excel de Control
Interno con seguimiento por muestreo. Hoy cada requerimiento tiene responsable, fecha límite, semáforo, cierre con radicado
ORFEO y PDF, y auditoría encadenada (`FUNCIONALIDADES.md` §3 y §5).

- **Usuarios:** cinco roles fijados en la base. Super administrador, Alcalde / Despacho y Control Interno ven todas las
  dependencias; Secretario(a) / Director(a) y Enlace operativo, solo la suya (`supabase/01_schema.sql`).
- **Cuentas en producción** (conteo del 7-dic-2026): 32 perfiles, 4 activos (uno por rol: Super administrador, Control
  Interno, secretario y enlace); 27 cuentas de secretario preparadas e inactivas y 1 de Super administrador inactiva.
- **Piloto con Control Interno:** preparado (recorrido de 71 pantallas con los cinco roles). Fechas, participantes y
  resultados: **por definir con DATIC en la reunión del 11-dic-2026**.
- **Planes de mejoramiento:** el plan lleva dos firmas (representante legal y ordenador del gasto); la dependencia carga el
  PDF firmado y Control Interno registra la suscripción (scripts 43 y 51).

## 2. Arquitectura

| Pieza                      | Estado                                                                                                              |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| App 3.0 (React + TypeScript) | **Única en uso**, publicada en `/v3/` de GitHub Pages y conectada directo a Supabase de producción. Es la que se entrega |
| App 2.6.2 (JavaScript)     | **Retirada:** la dirección principal redirige a `/v3/` (`src/index.html`)                                            |
| Base de datos y servicios  | Supabase, **plan gratuito** (sin acuerdo de servicio ni copias del proveedor): PostgreSQL 17.11 con RLS en las 26 tablas, Auth con contraseña y TOTP, Storage privado y 4 Edge Functions |
| Backend propio (Python 3.12 + FastAPI) | **Construido y no conectado a la 3.0**: 72 rutas y 88 operaciones (`backend/openapi.json`), en contenedor. Corre en preproducción en un servidor provisional de Render (`control-entes-backend-prueba`, Virginia, EE. UU.) con la base de prueba y datos ficticios |
| Base de datos (scripts)    | 47 scripts numerados del 01 al 51, sin 11, 35, 42 ni 50; idempotentes y con verificación final                        |
| Copias de seguridad        | Diaria (14 copias) en Supabase y externa semanal cifrada en GitHub                                                   |
| Entrega y pruebas          | GitHub (repositorio, Actions y Pages); **no se usa Vercel**                                                          |

Versiones exactas en `ARQUITECTURA.md` §2: React 18.3.1, TypeScript 5.8.3, Vite 6.4.5, supabase-js 2.118.0, FastAPI 0.165.0.
La app se desarrolló con inteligencia artificial y **no usa IA al funcionar** (`GOBIERNO_Y_OPERACION.md` §11); el trabajo lo
hicieron 204 agentes al 9-dic-2026 (implementadores, validadores y de análisis), con la cadena de control de `GOBIERNO_Y_OPERACION.md` §5.

## 3. Seguridad

| Control                                        | Estado                                                                                                         |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Permisos                                       | Aplicados por la base (RLS), no solo por la pantalla; probados rol por rol en PostgreSQL real en cada cambio     |
| Auditoría                                      | Encadenada con SHA-256, inalterable desde la aplicación y verificable (el dueño de la base podría alterarla; por eso se verifica la cadena) |
| Cuentas                                        | Solo por invitación (registro público cerrado); toda cuenta nueva nace inactiva y la activa un administrador   |
| Soportes (PDF)                                 | Cada cuenta lee solo los de su dependencia (script 46); rutas ajenas rechazadas (script 47)                    |
| Dependencias                                   | 0 vulnerabilidades de `npm audit` en lo que llega al navegador; pdf.js 3.11.174 con la CVE-2024-4367 mitigada (`isEvalSupported: false`, L-43) |
| Cambios                                        | Cuatro comprobaciones obligatorias en GitHub para unir cambios                                                |

**Abiertas** (lista priorizada en `LIMITACIONES_Y_PENDIENTES.md`): sin CSP; Ley 1581 parcial; el celular sigue en claro (cifrado
decidido, pendiente); restauración en otro servidor y traslado de cuentas nunca probados; riesgo de `pg_net` al llevar el rol
`ce_app` del backend a producción (L-59).

## 4. Calidad y pruebas

Pruebas automáticas en GitHub en cada cambio (reglas, base de datos con PGlite, 3.0 en dos zonas horarias, backend con
contenedor) y trabajo `backend-puerta` obligatorio. Cada cambio lo hace un agente implementador en una rama y lo valida otro
distinto, que repite las pruebas y busca errores (`CALIDAD_Y_PRUEBAS.md`). Cobertura de pruebas: **no medida**.

## 5. Rendimiento

Meta: **240 usuarios a la vez** (el triple de las unas 80 personas de hoy) con respuesta menor de 2 s. Prueba de carga del
8-dic-2026 contra la base de prueba (mismo plan que producción), con 2 procesos del backend y 20 conexiones por proceso:

| Volumen de datos            | Usuarios           | Resultado                                                                    |
| --------------------------- | ------------------ | ---------------------------------------------------------------------------- |
| Los de hoy                  | 80, 150 y 240      | **Cumple** en 4 de 5 corridas (una de 150 no cumplió; causa no determinada)   |
| 10 veces                    | 240                | **Cumple** tras el script 49 (p95 peor 0,546 s)                               |
| 100 veces                   | 240                | **No cumple todavía** (p95 de 6,5 a 10,2 s; 1.667 de 14.760 respuestas 5xx)  |

Falta repetir la prueba con el backend en Render. Detalle en `LIMITACIONES_Y_PENDIENTES.md` L-14.

## 6. Qué se le pide a DATIC

1. **Decidir dónde vive la producción:** A) Supabase en la nube con plan de pago (precio **por verificar**); B1) Supabase
   autoalojado en un servidor de la Alcaldía (no probado; exige cambiar código y ensayar); B2) PostgreSQL y backend propios
   (exige terminar el backend). **Hoy solo la opción A funciona sin desarrollo.**
2. **Decidir dónde queda el backend:** hoy corre en el servidor provisional de Render, que paga la responsable del proyecto.
3. Servidor (si B1 o B2), dominio institucional con certificado TLS y cuenta **SMTP** institucional (hoy los correos
   automáticos están apagados por falta de ella).
4. Custodio de secretos, RTO/RPO y simulacro, monitoreo, responsable de soporte y ventana de mantenimiento.
5. Revisión de Ley 1581 (DATIC, parte técnica; Planeación, decreto de la política, número **por verificar**), decisión sobre
   directorio activo (hoy **no integrado**) y, con Jurídica, quién ve el asunto completo de un requerimiento (P-09) y el
   contenido de la auditoría (P-27).

## 7. Siguientes pasos

| Paso                                                                                  | Responsable          | Cuándo                                   |
| ------------------------------------------------------------------------------------- | -------------------- | ---------------------------------------- |
| Definir dónde vive la producción y el backend                                         | DATIC con la responsable | Por definir con DATIC en la reunión del 11-dic-2026 |
| Conectar la 3.0 al backend, por grupos, con interruptor y vuelta atrás (8 días hábiles) | Equipo de desarrollo | Después de la decisión de alojamiento     |
| Cerrar la prueba de carga con 100 veces el volumen y repetirla con el backend en Render | Equipo de desarrollo | En curso                                 |
| Ensayo completo del traslado (base, archivos, plantillas y cuentas) en un servidor de prueba | DATIC y equipo | Antes de tocar producción                |
