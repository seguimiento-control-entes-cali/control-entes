# Validación del PR #116 (PDF del expediente DATIC con el registro cerrado)

Validador independiente, 7-dic-2026. Rama del PR: `docs/pdf-registro-cerrado`, commit `caf3fa2`. Base: `origin/main` `d122a44`.
Todo lo de abajo sale de comandos ejecutados en esta tarea; lo que no se pudo comprobar está marcado «por verificar».

## Veredicto: APROBADO

## 1. El PR solo cambia el PDF
- `git rev-parse origin/main` = `d122a44218a3…` y `git merge-base origin/main HEAD` = el mismo commit (el PR sale directo de main).
- `git diff --stat origin/main...HEAD`: «1 file changed»: `docs/datic/Control de Entes - Documentacion tecnica para DATIC.pdf | Bin 5408266 -> 5457511 bytes`. Ningún otro archivo.

## 2. Regeneración propia
Comando (desde el worktree, que es main d122a44 + el PDF; los .md son los de main):
`node scripts/expediente-pdf.mjs docs/datic "<temporal>/regen.pdf" "<scratchpad>/mmd/node_modules/mermaid/dist/mermaid.min.js"` (56 s, sin error; solo avisos de Edge sobre el administrador de tareas).

| | PDF del PR | PDF regenerado |
|---|---|---|
| Bytes | 5.457.511 | 5.457.494 |
| Páginas (objetos `/Type /Page`) | 164 | 164 |
| MediaBox 612x792 (vertical) | 157 | 157 |
| MediaBox 792x612 (horizontal) | 7 | 7 |
| Streams internos (descomprimidos, sha1) | 176 | 176, de los cuales 175 idénticos |

El único stream distinto se atribuye a metadatos y fechas internas (por verificar cuál es; no se inspeccionó). El conteo de páginas lo hice leyendo el PDF con un script de node (no hay Python ni lector de PDF).

## 3. Diagramas Mermaid (Edge headless, `--dump-dom --allow-file-access-from-files --virtual-time-budget=30000` sobre el HTML intermedio)
- Bloques `class="mermaid"` en el HTML de origen: 7.
- SVG dibujados (`aria-roledescription`): 3 `sequence`, 2 `flowchart-v2`, 2 `er` = 7. `<svg id="mermaid-…">`: 7.
- «Syntax error» en el DOM: 0. El párrafo rojo de error (`<p style="color:red">Error Mermaid`) solo aparece como texto dentro del propio script, no como contenido renderizado.
- Coincide con lo que afirmó el coordinador (7 diagramas, 0 errores).

## 4. Contenido corresponde a main d122a44
En el HTML intermedio (generado desde los .md de main): `signup_disabled` aparece 7 veces; `disable_signup` 17; «por verificar» 77; `Signups not allowed`: 0 (en main esa frase solo está en `VALIDACION_REGISTRO_CERRADO.md`, que no forma parte de los 10 capítulos del script). Las frases de `docs/datic/SEGURIDAD.md:178` (HTTP 422 `signup_disabled`) y `:182` («Que "invitar" y "preparar" de Gestión de cuentas … funcionen con el registro cerrado: **por verificar** en prueba») están en el HTML. Cuentas «solo por invitación desde Gestión de cuentas» también (SEGURIDAD.md:178-182).
Limitación: el texto dentro del PDF está comprimido; la comprobación de contenido se hizo sobre el HTML que lo genera, y el PDF se enlazó con él por la igualdad de 175 de 176 streams y de páginas/orientación. Revisión visual página a página: por verificar.

## 5. Secretos y datos reales (sobre el HTML intermedio)
- `eyJ`: 0. Cadenas tipo JWT (tres segmentos largos): 0. `RESUMEN_CLAVE=`: 0.
- `service_role`: 14 apariciones, todas como nombre de rol o regla («rechaza `service_role`», «solo la ejecuta `service_role`»), sin valor de clave.
- `sb_secret`: 6, todas como prefijo `sb_secret_` en la descripción del hallazgo S-5 (la construcción no lo rechaza); sin valor.
- `sb_publishable_`: 6, todas como `sb_publishable_…` (prefijo, sin valor).
- Celulares (3 + 9 dígitos, con o sin separadores): 0.
- Correos: solo `vite-plugin-pwa@1.1.0`, `postgres@127.0.0.1`, `checkout@11d5960` (versiones/usuario técnico, no personas).
- Identificadores de proyecto Supabase: `xnerfqmjgunqddpwpoep` (2) y `znyodmfsuqegjhaknggt` (1): no son secretos y ya están en CLAUDE.md del repositorio público; los deja pasar el validador, la decisión de publicarlos en un PDF para DATIC es de Erika.

## Por verificar
- Revisión visual página a página del PDF (orden, cortes de tablas, legibilidad de los 7 diagramas en papel).
- Qué stream interno difiere entre el PDF del PR y el regenerado (1 de 176).
- Búsqueda de secretos directamente en el texto del PDF (se hizo en el HTML del que sale).
