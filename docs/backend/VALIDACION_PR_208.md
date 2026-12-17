# Validación del PR #208 · PDF del expediente DATIC regenerado con `main` a4f2920

- **Rama y commit validados:** `docs/pdf-expediente-17dic`, 0ffb0ee (padre: `main` a4f2920).
- **Validador:** agente aparte (17-dic-2026), distinto del implementador. No se tocó Supabase ni `main`.
- **Cambios del PR** (`git diff --stat origin/main...origin/docs/pdf-expediente-17dic`): solo el PDF
  (1.191.896 → 1.210.991 bytes) y una fila de `docs/datic/REGISTRO_AGENTES.md`.

## Veredicto: VALIDADO

El PDF del PR es la versión ejecutiva que va a DATIC, se reproduce con el mismo comando y texto idéntico, los diagramas
están dibujados y las cifras de rutas coinciden con la app. Hay una observación baja (el HTML intermedio no está en
`.gitignore`), que no bloquea.

## 1. La duda de las páginas (49 frente a 207)

| PDF | Saltos `\f` de `pdftotext` | `/Type /Page` en el archivo | `/Count` de la raíz | SHA-256 |
|---|---|---|---|---|
| PR (0ffb0ee) | 49 | 49 | 49 | 4bee1f4a… |
| `origin/main` a4f2920 | 49 | — | 49 | becfc17a… |
| Escritorio, `Documento tecnico y presentacion/…para DATIC.pdf` (16-dic 00:36) | 49 | — | 49 | becfc17a… (igual a `main`) |

PDF del escritorio (`C:\Users\erika.torres\Desktop\Control de Entes - Entrega DATIC`, búsqueda con `find -iname "*.pdf"`):
el expediente vigente (49 págs.), 6 copias en `Versiones anteriores` (48, 49, 49, 55, 55 y 58 págs., 10 y 11-dic), 5 manuales
(8 a 35 págs.), 2 PDF de ejemplo de 1 pág. y la copia del repositorio (49 págs.). **Ningún PDF de 207 o 208 páginas en esa carpeta.**

Historia del PDF en git (`git log -- <pdf>` y `/Count` de cada versión): 171 págs. (8-dic), 178 (9-dic 9:39 a 10:26),
**208 (9-dic 13:01 a 13:06, d3938e8, 332b2a4, aa67041)**, y desde **f09e959 (9-dic 14:45) «Expediente DATIC ejecutivo de 70
páginas… La versión detallada sigue en docs/datic/*.md y se arma con el mismo script sobre docs/datic»** baja a 70, 68, 60 y
52-59 (10-dic) y 49 (desde feaf9f0, 16-dic).

Cómo se arma cada una (`scripts/expediente-pdf.mjs:9-10`): con la carpeta `docs/datic/pdf` sale la versión **ejecutiva**
(capítulos resumidos, sin anexo); con `docs/datic`, la versión **detallada** (documentos completos y `ANEXO_EVIDENCIAS.md`).
La de 207-211 hojas es la detallada (`docs/datic/VALIDACION_IMPRESION_10DIC.md:25` y `:62`: «versión detallada, 211 hojas»,
«de 6663d0c (207)»). El propio PDF lo declara: `docs/datic/pdf/RESUMEN_EJECUTIVO.md:5` «Versión ejecutiva. La versión
detallada y las evidencias están en el repositorio… `docs/datic/`».

**Conclusión:** la nota de «207 págs. con Anexo de evidencias» describe el PDF del 9-dic al mediodía, reemplazado el mismo
9-dic por la versión ejecutiva. El expediente que se entrega a DATIC desde entonces es la ejecutiva (es la del escritorio y la
de `main`). El PR regeneró la correcta, con el mismo número de páginas que la anterior (49). La versión detallada no se
regeneró en este PR (no se pidió); si se quiere entregar también, se arma con `docs/datic` como carpeta.

## 2. Reproducción del PDF

Comando (en el worktree del PR, salida en la carpeta temporal):
`node scripts/expediente-pdf.mjs docs/datic/pdf "<temporal>/regen.pdf" "<temporal>/mmd/node_modules/mermaid/dist/mermaid.min.js"`
→ «1211046 bytes written» (16 s). Comparación de `pdftotext` del PR y del regenerado: 49 páginas y 2.163 líneas cada uno;
`diff` → **0 líneas distintas** (ni siquiera fechas: el texto no lleva fecha de generación). Los bytes difieren (1.210.991 frente
a 1.211.046), lo esperable entre dos impresiones de Edge.

Texto del PDF del PR (`grep -c`): «graph TD» 0, «flowchart» 0, «sequenceDiagram» 0, «erDiagram» 0, «Syntax error» 0,
«Diagrama (Mermaid)» 0 (la nota que el script pone cuando NO dibuja, `scripts/expediente-pdf.mjs:164`), «CLAUDE.md» 0,
«PR #» 0; citas `archivo.ext:número` (md, sql, ts, tsx, py, js, mjs, cjs, json, yml) 0. La versión ejecutiva no tiene Anexo,
así que no hay citas en ninguna parte. Hay 7 bloques mermaid en `docs/datic/pdf/*.md` (ARQUITECTURA 3, FUNCIONALIDADES 2,
MODELO_DE_DATOS 2) y el HTML regenerado los trae como diagramas.

Cambios de texto frente a `main` (`diff` de `pdftotext`): scripts 49 (01-53) → 54 (01-56, sin 11 ni 35); 72 → 70 rutas;
pruebas 3.851/485 → 4.049/629; limitación abierta de Render que no se actualiza solo; flujos nuevos de GitHub Actions; 62
funciones, 36 security definer. Comprobado aquí: `ls supabase` da 54 scripts numerados (01-56 sin 11 ni 35). Las demás cifras
vienen de los `.md` fuente de a4f2920 (PR #193), no se recontaron en esta validación: por verificar en la validación del #193.

## 3. Rutas y operaciones

- `backend/openapi.json` (a4f2920): **70 rutas, 88 operaciones** (conteo con Node sobre `paths`).
- App en vivo (`uv run --offline python`, `openapi_de_referencia()` de `control_entes.herramientas.openapi`): **70 rutas, 88
  operaciones**; `python -m control_entes.herramientas.openapi --revisar` → «openapi.json está al día», salida 0.
- Decoradores `@router.get/post/put/patch/delete(` en `backend/src`: 88 (= operaciones).
- `backend/README.md:4` dice «70 rutas y 88 operaciones»; el PDF, «70 rutas y 88 operaciones». **Coinciden.** (`main`
  anterior decía 72 rutas: era el dato viejo, ya corregido en a4f2920.)

## 4. HTML intermedio

`git show --stat 0ffb0ee` lista solo 2 archivos (PDF y registro); `git ls-tree -r 0ffb0ee docs/datic | grep .html$` → nada.
**No está en el commit.** Observación baja: `git check-ignore` no lo ignora (código 1), y el script lo deja junto al PDF
(`scripts/expediente-pdf.mjs:3`); conviene agregarlo a `.gitignore` en un PR aparte para que no se suba por descuido.

## 5. Comprobaciones de GitHub de 0ffb0ee (API, 17-dic-2026 ~2:50 a. m., consulta final)

16 comprobaciones: **13 en verde** (pruebas ×2, frontend (UTC) ×2, frontend (America/Bogota) ×2, backend-puerta, cambios,
gitleaks, Trivy, npm audit (.), npm audit (frontend), pip-audit (backend)) y 3 omitidas por no aplicar (calidad, contenedor,
publicar: el PR no toca el backend). 0 fallas. (El «blocked» que mostró la API se leyó con comprobaciones aún en curso; su causa no se averiguó: por verificar.)
