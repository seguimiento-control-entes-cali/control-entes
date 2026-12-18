# Validación del PR #214 (rama `docs/pendientes-18dic`, f024ddd)

Validador distinto del implementador, 18-dic-2026. Resultado: **VALIDADO**, sin correcciones al contenido.

| # | Comprobación | Resultado |
|---|---|---|
| 1 | Diff contra `origin/main` (7c06684): 13 archivos, +27/−15 | Cada cambio coincide con su fuente; nada borrado sin razón. `REGISTRO_AGENTES.md`: +1 fila, 0 borradas. |
| 2 | Scripts `supabase/NN_*.sql` en `origin/main` (sin el 00) | 55 archivos, del 01 al 57 sin 11 ni 35. El 57 está en `EXCLUIDOS` de `scripts/generar-instalador.mjs:32` («completa datos de una base en uso»); la lista de excluidos de `pdf/MODELO_DE_DATOS.md` coincide con esa línea (11, 15, 21, 25, 38, 42, 57). |
| 3 | PR de la diapositiva 11 (API de GitHub, contados al 18-dic-2026 06:08 UTC por `created_at`, `merged_at`, `closed_at`) | 213 PR: 185 unidos, 16 cerrados sin unir, 12 abiertos (10 de Dependabot: #169, #176, #200-#207; y #152, #168). Correcto a esa hora; el #214 se creó después (06:10:55 UTC). |
| 4 | Producción, solo lectura (`public.eventos_sistema`, `public.pm_hallazgos`) | Evento 26: info, «Copia de seguridad creada», 18-dic 04:00:13 UTC (17-dic 11 p. m. en Colombia), `respaldo_2026-12-17_2300.json.gz`, 416 KB, cifrada true, formato 3, conteo con `descargas: 0` (los eventos 24 y 25 no traían esa clave). Después solo el evento 27 (script-57, info); 0 avisos de «sin descargas». `pm_hallazgos`: 5 filas, 0 con `dependencia_id` nulo. Confirma L-60, `RESPALDOS.md`, `EJECUCION_SCRIPT_56.md`, `DEPENDENCIA_DEL_HALLAZGO.md` y `SCRIPT_55.md`. |
| 5 | PDF del expediente | SHA-256 `c007a526…5b470c` igual al esperado; 49 páginas (pdftotext). «270»: 2 veces; «204 agentes», «141», «PR #», «CLAUDE.md»: 0; «55 scripts»/«01 a 57»: presentes; «54 scripts», «01 a 56», «01-56»: 0; «graph», «flowchart», «sequenceDiagram», «erDiagram», «Error Mermaid»: 0 (diagramas dibujados). Las cifras del texto coinciden con `docs/datic/pdf/*.md` de la rama; no fue necesario regenerarlo. |
| 6 | `.gitignore` | `scripts/expediente-pdf.mjs:303` escribe el HTML con el nombre del PDF cambiando `.pdf` por `.html`; la regla nueva excluye exactamente `docs/datic/Control de Entes - Documentacion tecnica para DATIC.html`. |
| 7 | Formato y lint locales | `npm run formato:revisar`: «All matched files use Prettier code style!»; `npm run lint`: sin errores. `npm test` completo no se corrió (poca memoria; lo cubre GitHub). |
| 8 | Comprobaciones de GitHub en f024ddd | En verde: backend-puerta, gitleaks, cambios, npm audit (2), pip-audit, Trivy, frontend (UTC) y (America/Bogota); omitidas por no aplicar: publicar, contenedor, calidad. `pruebas`: en curso al cerrar esta validación (por verificar antes de unir). |

Observación menor (no bloquea): `docs/datic/ANEXO_EVIDENCIAS.md:1262` cita para L-60 solo el código; la evidencia de producción
está en `docs/RESPALDOS.md` y `docs/backend/EJECUCION_SCRIPT_56.md`.
