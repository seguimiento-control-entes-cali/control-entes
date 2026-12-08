# Validación del PR #141 · Expediente DATIC al día con `main` 156b004

Validador independiente (no hizo este trabajo), 8-dic-2026. Rama `docs/expediente-al-dia-8dic`, commit revisado
`382d24e`. Citas comparadas contra `main` 156b004 en un worktree aparte; nada se tomó del texto del PR.

## Veredicto

**APROBADO** (sin correcciones de fondo; observaciones menores abajo, ninguna es un error de cifra o de cita).

## Cifras (todas repetidas)

| Cifra del PR | Comprobación propia | Resultado |
|---|---|---|
| 70 rutas / 86 operaciones | node sobre `paths` de `backend/openapi.json` en 156b004 (get/post/put/patch/delete) | **70 / 86** |
| 401 y 403 en 84 de 86 operaciones; esquema `bearerAuth` (AUDITORIA §8, AD-32) | node: faltan solo `get /salud` y `get /salud/lista`; `securitySchemes` = `bearerAuth` | **Correcto** |
| 2951 passed, 4 skipped, 9 xfailed + 111 de integración | `docs/backend/VALIDACION_PR_140.md:202` (§7.1, pasada final) | **Correcto** (la línea es esa) |
| 140 PR creados, 138 unidos al corte 2026-12-08 14:33 UTC; 1 cerrado sin unir (#93); 1 abierto (#84) | API de GitHub con `gh.js` (paginado de 50): creados ≤ corte 140, unidos ≤ corte 138; #93 `closed`, `merged_at` null; #84 `open`, borrador; #140 unido 12:59:20 UTC; #141 creado 14:40 UTC (después del corte) | **Correcto** |
| 14 agentes después del cuarto corte; 155 en total; 156 registros = 141 + 1 excluido + 14; 4 implementadores, 6 validadores, 4 de análisis; 12 Opus y 2 Sonnet | Lectura de los 159 `agent-*.meta.json` de hoy (16:17 UTC). Los 14 de la tabla están, con su descripción; después vinieron 3 más (RS-1/RS-2, B-44 y este validador) = 156 + 3. Roles y modelos coinciden (Sonnet: «Validar auditoría DATIC bloque C» y «Validar PR #136 operación backend») | **Correcto** |
| PDF regenerado de 171 páginas | `pdftotext -layout`: 171 saltos de página (el de `main`: 164); tamaño 5 638 739 bytes | **Correcto** |

Sobre la hora de los agentes: la hora de modificación de los registros NO sirve como hora de creación (se reescriben;
p. ej. el de B-50 marca 16:08 UTC pero su primer commit es de 9:30 a. m. de Colombia). Que B-50 y la revisión senior
existían a las 9:30 a. m. y B-44 no, se comprobó con el primer commit de cada rama (9:30, 9:32 y 9:58 a. m. -05:00).

## Citas `archivo:línea` comprobadas contra 156b004 (más de 40, muestreo)

`INSTALACION_SERVIDOR.md`: `backend/Dockerfile:35`, `:36-37`, `:41`; `main.py:288-295`, `:265-269`, `:76-84`,
`:76-130` (fin del `/salud/lista` en `:128-130`), `:243-255`, `:259-261`, `:80`, `:274-275`, `:291-292`, `:240-241`;
`config.py:124-133`, `:127`, `:113-116`, `:135-142`, `:144-146`, `:148-150`, `:152-154`, `:35-38`, `:163-165`,
`:250-272`, `:88-93`; `core/bd.py:86-87`, `:98`; `modules/catalogos/api/rutas.py:299`;
`modules/requerimientos/api/rutas.py:221`; `modules/planes/api/rutas_avances_documentos.py:174`, `:225`;
`PLAN_CONSTRUCCION.md:292`, `:293`, `:294`, `:296`, `:298`, `:79`, `:314` (el archivo es idéntico en c261bed y 156b004).
`AUDITORIA_DATIC_BLOQUE_C.md` §8: `main.py:228-230`, `:94-130`, `:140`; `core/config.py:50-57`, `:58-67`, `:195-199`;
`core/bd.py:150-201`; `core/errores.py:83-89`; `core/contexto_bd.py:96-97`; `core/cabeceras_seguridad.py:34`;
`modules/actividad/infraestructura/repositorio_bd.py:61` (`isoformat()`); `DISENO_BACKEND.md:1848`;
`PLAN_CONSTRUCCION.md:295`, `:310`. **Todas correctas.** Conteo de citas cambiadas en la guía (diff por palabras):
48 retiradas y 49 agregadas, del orden de las 46 que declara el PR (la diferencia son tokens `:N` que no son citas).

## PDF frente a los `.md`

El PDF lo arma `scripts/expediente-pdf.mjs` con 10 documentos (`RESUMEN_EJECUTIVO` … `PREGUNTAS_FRECUENTES_TI`; no
incluye `DOCUMENTO_DATIC.md` ni `PRESENTACION_DATIC.md`). En el texto extraído aparecen los cambios de los 4 documentos
del PDF que el PR tocó: «70 rutas con 86 operaciones» (3 veces; entre ellas la tabla de ARQUITECTURA y la pregunta del backend de PREGUNTAS_FRECUENTES_TI),
«156b004» (8), «estado del backend revisado de nuevo con 156b004» (RESUMEN), L-13 con AD-27 … AD-8 (LIMITACIONES) y
«(70 rutas, 86 operaciones; endurecido tras la auditoría DATIC del bloque C…» (RESUMEN, partido en dos líneas). El PDF
de `main` no tiene ninguna de esas frases.

## Observaciones menores (no se cambiaron, para no desalinear el PDF)

1. `docs/datic/ARQUITECTURA.md:239` sigue diciendo «11 módulos en `main` (dc792c6…)». Es cierto también en 156b004
   (11 carpetas en `backend/src/control_entes/modules/`), así que solo es el hash de referencia; el propio encabezado del
   documento aclara que las demás citas son de f0c4519.
2. `REGISTRO_AGENTES.md`: dice que «los tres últimos no nombran modelo»; hoy esos registros SÍ traen
   `model: claude-opus-5-5`. Puede que el campo se haya escrito después de la lectura de las 9:30: **por verificar**
   (no cambia el conteo ni el modelo).
3. Cifras que cambiarán después del corte (NO son error del #141): B-50 (PR #143) lleva el backend a 71 rutas / 87
   operaciones; la meta de carga pasó a 240 usuarios el 8-dic (PR #144), y el expediente sigue con 80
   (`RESUMEN_EJECUTIVO.md:19`, `PREGUNTAS_FRECUENTES_TI.md:180-182`, `LIMITACIONES_Y_PENDIENTES.md:65`,
   `DOCUMENTO_DATIC.md:666` (664 en main), `PRESENTACION_DATIC.md:24`, `INSTALACION_Y_MIGRACION.md:55`, `:505`): actualizar y regenerar el
   PDF antes del 11-dic. El conteo de PR y de agentes también debe repetirse justo antes de la cita.
4. La cifra «111 de integración» es la selección de la validación del #140; la revisión senior (PR #145) corrió la
   batería de integración completa (839 + 1 intermitente). Conviene que el expediente diga a cuál se refiere cada una.

## Pruebas

Solo documentos y el PDF. `npm run formato:revisar` y `npm run lint` antes del push (salida en la entrega del validador).
