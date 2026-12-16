# Validación de la revisión editorial del expediente ejecutivo para DATIC

> **Alcance:** este documento describe la rama `docs/expediente-editorial-10dic` (PR #179), cuyos cambios en
> `docs/datic/pdf/` y en el PDF **no** están en el expediente vigente. Sus páginas, huellas y citas (por ejemplo,
> `pdf/LIMITACIONES_Y_PENDIENTES.md`) corresponden a esa rama; se conserva como registro del trabajo.

Documento de trabajo (no forma parte del PDF). Validador independiente del PR #179, rama `docs/expediente-editorial-10dic`
(último commit del implementador 47ab2b7), comparada con su base `docs/expediente-al-dia-9dic` (34c3c01) mediante
`git diff 34c3c01..HEAD`. No se consultó Supabase: las versiones 7, 8 y 6 de las funciones y la verificación JWT apagada
vienen de la lectura del coordinador del 10-dic-2026.

**Veredicto: aprobado con correcciones** (dos correcciones pequeñas, hechas en el commit 01a0e9e).

## 1. Resultado por objetivo

| # | Objetivo | Resultado | Evidencia |
| --- | --- | --- | --- |
| 1 | Sin enlace a claude.ai; Edge Functions 4 en el repositorio / 3 desplegadas | Cumple | Texto del PDF: `claude.ai` 0 coincidencias. `pdf/RESUMEN_EJECUTIVO.md:28`, `pdf/INSTALACION_Y_MIGRACION.md:16`, `pdf/FUNCIONALIDADES.md:213-219` y la versión detallada (`RESUMEN_EJECUTIVO.md:24`, `PREGUNTAS_FRECUENTES_TI.md:29`, `INSTALACION_Y_MIGRACION.md:29`, `DOCUMENTO_DATIC.md:502`) dicen lo mismo. «Cada una valida la llamada por su cuenta» tiene respaldo: `respaldo/index.ts:66-77` y `resumen-semanal/index.ts:115-130` (clave `x-cron-clave` o sesión), `gestion-cuentas/index.ts:63-64` (`auth.getUser`, 401). |
| 2 | Arquitectura clara sin perder lo arquitectónico | Cumple | `pdf/ARQUITECTURA.md:8-20` (piezas; «los permisos se aplican en la base de datos»); `:145-149` (el backend ejecuta con la identidad del usuario: mismos permisos, reglas y auditoría; 8 días hábiles por grupos, interruptor y vuelta atrás). Diagramas (págs. 7 y 10 del PDF) sin nombres de funciones internas. |
| 3 | Pendientes reunidos en el cap. 8 sin pérdida | Cumple tras corrección | Toda línea quitada con «por verificar», «pendiente», «sin hacer», «no probado», etc. (`git diff -U0 34c3c01..HEAD -- docs/datic/pdf/ \| grep '^-'`) sigue en el cap. 8 §3 o en su capítulo. Pero el cap. 8 se presenta como «lista única» y le faltaban 5 «por verificar» técnicos que solo seguían en su capítulo (Deno, `ARQUITECTURA.md:160-162`; protección de `main` y demo, `CALIDAD_Y_PRUEBAS.md:62-65`; igualdad producción-repositorio y `pg_net`, `SEGURIDAD.md` §11 puntos 4 y 7): **corregido** (H-1). |
| 4 | Duplicados resueltos sin pérdida | Cumple tras corrección | Matriz: celda por celda, todo lo de `SEGURIDAD` §2.2 (base) está en `pdf/FUNCIONALIDADES.md:127-131` (se agregaron «corrige», «edita el directorio y notifica», «eventos del sistema» y «en Actividad, solo la suya»), coherente con `MATRIZ_PERMISOS_ROLES.md:103,128-129,171,177`. Depósitos: tabla única en `pdf/MODELO_DE_DATOS.md` §9 con los mismos tipos y tamaños. Secretos: tabla de `pdf/INSTALACION_Y_MIGRACION.md` §4 contiene todos los nombres de la tabla quitada de Seguridad §5. Gobierno §2.1 dejó de decir que las cuentas no están en ninguna copia y remite a Instalación §6, que solo nombraba `plantillas`: **corregido** (H-2). |
| 5 | Lo quitado sigue en la versión detallada | Cumple | `grep` en `docs/datic/*.md`: 5.80.7, vite-plugin-pwa, 4.1.12, eslint-plugin-boundaries, 0.165.0, 1.10.0, 2.15.1, 0.13.12, import-linter, python:3.12.16-slim, ghcr.io, `set local role`, BYPASSRLS, validarNuevo, errorRequerimiento, trg_req_cierre_guard, /salud/lista, net.http_post, 11.17.2, bd:huella, dias_rojo, ES256, «Data API pública», copia-externa.yml y frontend.yml: todos presentes (sobre todo en `ARQUITECTURA.md` y `DOCUMENTO_DATIC.md`). |
| 6 | Exactitud del texto nuevo | Cumple | `/prueba/` = demo sin Supabase: `frontend/src/datos/index.ts:16` (variante demo → `datosDemo`), `.github/workflows/publicar.yml:91-103` (sin dirección ni clave; aborta si aparece la de producción). Cuenta nueva con rol `enlace` e inactiva: `supabase/45_cuentas_nuevas_inactivas.sql:112-123`. Disparadores BEFORE: `43_registrar_suscripcion.sql:201-202`, `48_activar_solo_por_funcion.sql:119`, `51_suscripcion_dos_firmas.sql:222-223`; 21+2+12+3+9 = 47. «Paga la responsable» de Render: ya estaba en la versión detallada (`RESUMEN_EJECUTIVO.md:59`, `PREGUNTAS_FRECUENTES_TI.md:217` en 34c3c01). Plan Pro para contraseñas filtradas: `pdf/SEGURIDAD.md:63,234`. |
| 7 | Cifras coherentes | Cumple | Texto del PDF: «47 scripts» 3, «27 tablas» 3, «26 tablas» 3, «73 políticas (60 de tablas y 13…)» 1, «47 disparadores» 2, «72 rutas» 1, «88 operaciones» 1, «3.851» 2, «485» 2, «204 agentes» 2, «4 en el repositorio» 2, «3 desplegadas» 2; sin «70 rutas», «86 operaciones», «141» ni «155». |
| 8 | Sin términos prohibidos | Cumple | Texto del PDF final: claude.ai 0, CLAUDE.md 0, «PR #» 0, Vercel 0, «Mermaid 11» 0, «4 Edge Functions» 0. |
| 9 | PDF regenerado y revisado como imagen | Cumple | Regenerado desde 47ab2b7: 52 páginas y texto (`pdftotext -layout`) idéntico al PDF comprometido (`diff` sin salida). Las 52 páginas revisadas como imagen (45 ppp; el diagrama general a 70 ppp): diagramas legibles, índice correcto, tablas sin cortes graves. |
| 10 | Redacción | Cumple | En presente, sin fechas de corrección ni historial por script en el ejecutivo; términos (RLS, TOTP, MFA, aal2, JWKS, p95) explicados en su primera aparición. |

## 2. Hallazgos

- **H-1 (bajo, corregido):** el cap. 8 dice ser «la lista única de brechas y puntos por verificar», pero omitía 5 puntos
  técnicos. Se agregó un punto «Técnicos» en `pdf/LIMITACIONES_Y_PENDIENTES.md` §3.8 (título: «Por verificar con casos
  reales, normas y lecturas técnicas»). Los capítulos conservan sus secciones «Por verificar».
- **H-2 (bajo, corregido):** `pdf/INSTALACION_Y_MIGRACION.md` §6, «Huecos», ahora nombra también las cuentas (`auth.users`
  y sus factores MFA), como ya dice su §5.1.
- **O-1 (observación, previa al cambio):** la pág. 30 solo trae los títulos «5. Flujos de uso paso a paso» y «5.1»; el
  diagrama pasa a la pág. 31. Igual en la base (pág. 35 de 55, 26 palabras). Lo mismo con «5.2» al pie de la pág. 32.
  Arreglarlo exige tocar el generador (salto de página antes del título): no se hizo.
- **O-2 (observación, previa):** encabezado «Cantida d» partido en Modelo §2 y §6, y nombres de rol partidos en
  Funcionalidades §4 («Super admini strador»); ya señalado por el implementador.
- **O-3 (observación, versión detallada, fuera del alcance):** `docs/datic/MODELO_DE_DATOS.md:1356` aún dice que la cuenta
  nueva «solo queda activa si el correo es `@cali.gov.co`», texto anterior al script 45.
- **O-4 (menor, sin corregir):** en `pdf/INSTALACION_Y_MIGRACION.md` §3.5 la fila de `resumen-semanal` dice «Apagada» sin
  «(valida por su cuenta)», aunque la función sí valida la clave o la sesión (`resumen-semanal/index.ts:124-130`).

## 3. PDF final

- Archivo: `docs/datic/Control de Entes - Documentacion tecnica para DATIC.pdf` (commit 01a0e9e).
- 52 páginas; 1.158.436 bytes; SHA-256 `ba97a5870da227e489e3f97c553feaa4864d5ff99b103fc7c45176d844a83242` (la huella
  cambia en cada generación por la fecha interna del PDF).
- Diferencia de texto con el PDF del implementador: solo los dos cambios de H-1 y H-2 (`diff` de `pdftotext -layout`).
  Páginas 41 y 47 revisadas de nuevo como imagen.

## 4. Por verificar

- Las versiones desplegadas (7, 8 y 6) y la verificación JWT apagada en producción: este validador no consultó Supabase.
- Abrir el PDF en un lector de escritorio (Acrobat o Edge) además de las imágenes de poppler.
