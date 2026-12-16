# Plan de la revisión editorial del expediente ejecutivo para DATIC

> **Alcance:** este documento describe la rama `docs/expediente-editorial-10dic` (PR #179), cuyos cambios en
> `docs/datic/pdf/` y en el PDF **no** están en el expediente vigente. Sus páginas, huellas y citas (por ejemplo,
> `pdf/LIMITACIONES_Y_PENDIENTES.md`) corresponden a esa rama; se conserva como registro del trabajo.

Documento de trabajo (no forma parte del PDF). Rama `docs/expediente-editorial-10dic`, creada desde
`origin/docs/expediente-al-dia-9dic` (34c3c01). Fuentes del PDF: `docs/datic/pdf/*.md`; generador:
`scripts/expediente-pdf.mjs`. La versión detallada (`docs/datic/*.md`) conserva todo lo que salga del ejecutivo.

Punto de partida: PDF de 55 páginas, SHA-256 5667f104b83e2500f8476f3aeeea53baee5649bef6e30c33335219f1521629cd.
Regenerado sin cambios en esta rama: 55 páginas y texto extraído (pdftotext -layout) idéntico; la huella binaria cambia
(d0d44bd0…) por los metadatos de fecha del PDF.

## Resumen de hallazgos

- **Exactitud (alta):** enlace privado a claude.ai en MODELO_DE_DATOS; «4 Edge Functions» presentado como producción
  (en producción hay 3 desplegadas: respaldo, gestion-cuentas y resumen-semanal; avisos-planes solo está en el
  repositorio); verificación JWT de gestion-cuentas «por verificar» (está apagada); versión desplegada de cada función
  «por verificar».
- **Arquitectura:** vista general con detalles de bajo nivel (Vercel, JSON de salud); diagrama general sobrecargado;
  tablas de versiones de librerías y herramientas de desarrollo; flujos de petición con nombres de funciones internas;
  capacidades del backend mezcladas con brechas; mención de la versión de Mermaid; términos técnicos sin explicar.
- **Pendientes dispersos:** plan gratuito, SMTP, pg_net/ce_app, registro cerrado, Render, dos firmas, copias y celular se
  repiten en varios capítulos.
- **Duplicados:** matriz de roles (SEGURIDAD §2.2 y FUNCIONALIDADES §4), depósitos (tres lugares), secretos (dos lugares),
  historial por número de script (MODELO §2.1 y §6, RESUMEN).

## Fases

- [x] Fase 0 · Preparación: rama y worktree, PDF regenerado sin cambios, este plan.
- [x] Fase 1 · Exactitud: enlace claude.ai, Edge Functions 4 en repositorio / 3 en producción, JWT de gestion-cuentas,
      versiones desplegadas.
- [x] Fase 2 · Arquitectura: §1, diagrama general, §2 tecnologías, §2.5, §4, §5, §6, §7 y términos.
- [x] Fase 3 · Pendientes en un solo lugar (cap. 8) y remisiones en los demás capítulos.
- [x] Fase 4 · Duplicados: roles, depósitos, secretos, MODELO §2.1 y §6, RESUMEN.
- [x] Fase 5 · Regenerar el PDF, revisar las páginas como imagen, comprobaciones con grep, formato, commit, push y PR.
- [x] Fase 6 · Informe (`docs/datic/INFORME_REVISION_EDITORIAL_10DIC.md`).
