# Chuleta · Control de Entes · DATIC, 11-dic-2026

**Para Erika.** Una página. Datos al 7-dic-2026; los que cambian se confirman el jueves 10-dic con Claude.

**Direcciones** · App en uso (3.0, datos reales): `https://seguimiento-control-entes-cali.github.io/control-entes/v3/`
(la dirección principal lleva sola a `/v3/`; la 2.x está retirada desde el 20-nov) · App de prueba (datos ficticios,
**para la demostración**): `…/control-entes/prueba/` · Repositorio público:
`https://github.com/seguimiento-control-entes-cali/control-entes` · Publicación: **GitHub Pages**, **no Vercel**.

| Pieza           | Qué y versión                                                                              |
| --------------- | ------------------------------------------------------------------------------------------ |
| App 3.0         | React 18.3.1 · TypeScript 5.8.3 · Vite 6.4.5 · supabase-js 2.118.0 · PWA instalable        |
| Base y usuarios | Supabase, **plan gratuito**, región Este de EE. UU. · PostgreSQL 17.11 · Auth con TOTP     |
| Archivos        | 4 depósitos privados: soportes, archivo, respaldos, plantillas                             |
| Funciones       | 4 en el código (Deno): respaldo, gestion-cuentas, resumen (apagado), avisos (no instalado) |
| Backend propio  | Python 3.12 · FastAPI 0.168.0 · Docker · **11 módulos; conectado a la 3.0 por grupos, hoy solo lecturas** |
| Código          | GitHub · 4 comprobaciones obligatorias para unir cambios                                   |

**Base de datos** · **29 tablas** en el repositorio y **28 en producción** (falta `pm_avisos`: el script 24, avisos
diarios de planes, no se instaló a propósito) · RLS en **todas** las tablas · 70 funciones · 61 scripts, `01` a `64`.
Producción (7-dic): **204** requerimientos · **3** planes · **5** hallazgos · **7** acciones · **513** registros de
auditoría, **0** eslabones rotos · **32** cuentas, **4** activas (27 de secretarios preparadas e inactivas y 1 de administrador inactiva).

**Roles (5)**: Super administrador · Alcalde / Despacho · Control Interno (los tres ven todo) · Secretario(a) /
Director(a) · Enlace operativo (los dos, solo su dependencia).

**Seguridad: lo que está**

- Código de dos pasos obligatorio para el Super administrador, exigido por la base.
- Permisos por rol y dependencia en la base · nadie valida lo que él mismo envió.
- Auditoría encadenada SHA-256, que no se puede editar ni borrar.
- Cierre de requerimientos solo con radicado ORFEO y PDF con huella.
- Solo la clave publicable en el código · `npm audit`: **0** en las librerías del navegador (pdf.js: 1 conocida,
  mitigada) · Supabase: 54 avisos, todos de advertencia, **ninguno de error**.
- Copia **diaria** 11:00 p. m. (se guardan 14) + copia **externa cifrada** AES-256 cada lunes (90 días).

**Seguridad: lo que falta (dígalo de frente)**

- **S-2** registro público abierto: **cerrada de raíz el 7-dic** (script 45 en prueba y producción, 8/8: toda cuenta nueva
  nace inactiva; y **registro público cerrado** en prueba y producción: un registro de prueba responde 422; **las cuentas
  se crean solo por invitación**) · **S-1** PDF de soportes legibles por cualquier cuenta activa vía API:
  **corregida el 7-dic** (script 46 en prueba y producción, 5/5). Queda: ruta ajena exacta en dos funciones (script 47).
- Sin CSP · Ley 1581 parcial · sin prueba de carga · cobertura no medida · restaurar en otro servidor: ensayado solo dentro de GitHub Actions con datos ficticios (13 de 13
  comprobaciones; `docs/backend/ENSAYO_RECUPERACION.md` §3), falta un servidor real y el tiempo de recuperación con DATIC.

**Piloto con Control Interno** · Preparado el 17-nov-2026: 71 pantallas recorridas con los 5 roles, sin errores; plan
de 10 pruebas en el Manual 1. Resultados: [COMPLETAR POR ERIKA: fechas, participantes, pruebas, errores, visto bueno].

**Cómo se construyó**: primera versión en julio de 2026 · **270 agentes de IA** al 17-dic (95 escriben, 117 validan, 58
analizan/auditan) · ningún agente valida su propio trabajo · Erika dirige y aprueba.

**Usuarios de la demostración** (ficticios; contraseña y código salen en la pantalla de ingreso de la app de prueba):
Super administrador · Alcalde y Despacho · Control Interno · Secretario(a) de Salud Pública · Enlace de Salud Pública.

**Lo que pido a DATIC**: (1) dónde vive la producción: Supabase de pago, Supabase en servidor de la Alcaldía, o base y
servidor propios (**hoy solo la primera funciona sin desarrollo**; la segunda exige un ajuste de código y un ensayo; la
tercera, terminar el backend) · (2) dónde va el backend y quién lo opera · (3) correo SMTP institucional · (4) revisión Ley 1581 e ISO
27001 · (5) RPO/RTO, custodio de claves, monitoreo y soporte · un responsable técnico y fecha de seguimiento.

**Fechas**: sin ventana cerrada de fin de año (usted trabaja todo el tiempo); todo cambio en producción va primero en
prueba, con lectura previa y verificación.

---

<sub>Fuentes: `docs/datic/ARQUITECTURA.md` §1, §2, §3; `src/index.html:5-23`; `.github/workflows/publicar.yml`
(`/prueba/`); `docs/datic/evidencias/produccion_conteos_2026-12-07.md` (tablas, funciones, cuentas); CLAUDE.md, «EJECUTADOS
EN PRODUCCIÓN» y «HALLAZGOS DE SEGURIDAD (7-dic-2026)»; `supabase/45_cuentas_nuevas_inactivas.sql` y `docs/backend/VALIDACION_SCRIPT_45.md`;
`supabase/46_soportes_por_dependencia.sql`; `docs/backend/VALIDACION_SCRIPT_46.md`; `docs/datic/SEGURIDAD.md` §0, §2.1, §8, §9; `docs/datic/DOCUMENTO_DATIC.md` §8.4, §9,
§10; `docs/datic/FUNCIONALIDADES.md` §6.1; `docs/datic/LIMITACIONES_Y_PENDIENTES.md` L-13; `docs/datic/CALIDAD_Y_PRUEBAS.md`
§1, §4, §5.2; `docs/datic/INSTALACION_Y_MIGRACION.md` §5, §6, §8; `docs/migracion/README.md:752`; Manual 1 §3.4;
`docs/datic/REGISTRO_AGENTES.md` («Cifra»); `CHANGELOG.md:193`; `frontend/src/features/sesion/PantallaIngreso.tsx:12-18`.</sub>
