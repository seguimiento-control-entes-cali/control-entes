# Validación del PR #263 (rama `fix/arreglos-3-0-26dic`)

Validador distinto del implementador, 27-dic-2026. Worktree nuevo `pruebas-ramas/validar-263` desde
`origin/fix/arreglos-3-0-26dic` 8073875 (al día con main ac49629). No se tocó Supabase, no se unió ni se publicó.

**Veredicto: APROBADO CON CORRECCIONES** (solo pruebas nuevas y dos arreglos de documentos; el código de la app no
se cambió).

## 1. Qué se revisó, línea por línea

| Cambio | Lo comprobado |
|---|---|
| `frontend/src/shared/lib/pestana.ts:11-23` (nuevo) | Pide la pestaña antes de esperar el enlace (`:12`), le quita el acceso a la app (`:13`), si el enlace falla la cierra y deja seguir el error (`:16-20`), si el navegador no dio la pestaña o la persona la cerró usa el `window.open(url, '_blank', 'noopener')` de antes (`:21-22`). Un error lanzado sin promesa también queda dentro del `try` (`:16-17`). No deja pestañas huérfanas en ninguno de los caminos: vacía solo existe mientras llega el enlace y se cierra si falla. |
| `frontend/src/features/planes/VerPdf.tsx:20-30` | Mismo comportamiento que la versión de main (que tenía la lógica en línea), ahora por el ayudante; sigue el candado `ocupado`. |
| `frontend/src/features/requerimientos/PantallaRequerimientos.tsx:114-122` | «Ver soporte» usa el ayudante directamente dentro del clic (`:131`), sin `await` previo. El botón sigue oculto en la demo (`:130`; la demo lanza error en `urlSoporte`, `datos/demo/index.ts:1617-1620`). `Detalle` se exporta solo para la prueba (`:81`); el lint no lo marca. |
| `frontend/src/shared/ui/superpuestos.tsx:50-71` | El efecto de Escape sigue con sus dependencias (`:60`); el foco pasa a un efecto propio que solo depende de `abierto` (`:65-71`). Se buscaron todos los usos de `Modal`: 48 en 25 archivos (`grep "<Modal"`), todos con la misma interfaz; no cambia ninguna propiedad ni estilo. |
| `frontend/src/features/notificaciones/Ventanas.tsx:95-129` | `generado` guarda el último texto armado (`:96`); `reemplazar` pregunta solo si la casilla difiere de él y del texto nuevo (`:108`); las tres acciones (`elegirContacto :113-119`, `elegirPlantilla :120-124`, `cambiarVig :125-129`) no cambian nada si la persona no acepta. Los `select` son controlados (`:244`, `:259`), así que vuelven solos al valor anterior. La única otra escritura de `msg` es la casilla misma (`:332`). |
| `docs/datic/REVISION_POR_ROL_20DIC.md` | Citas comprobadas: `lectura.ts:485` (y `:428-431`, `hoy` = corte), `historico.ts:79-103`, `notificaciones.ts:64`, `supabase/index.ts:766-797` y `:785`, `contratos/index.ts:243-268`, `rutas.py:156-248` (un GET y cuatro POST: `:156`, `:187`, `:207`, `:232`, `:248`), `MATRIZ_PERMISOS_ROLES.md:103`. **Corregida** una: la de las alertas preventivas era `notificaciones.ts:76` y el filtro está en `:75`. |

## 2. Mutaciones propias

Cada una se aplicó sola, se corrió la prueba del área y se devolvió el archivo (`git status` limpio después).

| # | Mutación | Resultado |
|---|---|---|
| M1 | Quitar `opener = null` | Detectada (2 fallas) |
| M2 | No cerrar la pestaña vacía si el enlace falla | Detectada |
| M3 | Tragarse el error (no avisar) | Detectada |
| M4 | Quitar el respaldo cuando no hay pestaña | Detectada |
| M5 | Ignorar la pestaña y abrir siempre después | Detectada |
| M6 | «Ver soporte» como en main (abre tras esperar) | Detectada (3 fallas) |
| M7 | Foco que también depende de `preguntar` | Detectada |
| M8 | Foco que también depende de `intentarCerrar` (como main) | Detectada |
| M9 | Sin foco al abrir | Detectada |
| M10 | Ignorar la respuesta de `confirm` | Detectada |
| M11 | Preguntar siempre | Detectada |
| M12 | No preguntar nunca (como main) | Detectada |
| M13 | No actualizar `generado` al reemplazar | **Sobrevivía** → detectada con la prueba nueva |
| M14 | `elegirContacto` sin la guarda | **Sobrevivía** → detectada con la prueba nueva |
| M15 | La vigencia cambia aunque no acepte | Detectada |
| M16 | La plantilla cambia aunque no acepte | Detectada |
| M17 | Quitar `msg !== nuevo` | Sobrevive: solo agrega una pregunta de más si lo escrito a mano es idéntico al texto nuevo; caso casi imposible, sin pérdida de datos. Se deja así |
| M18 | No mirar si la persona cerró la pestaña | Detectada con la prueba nueva |
| M19 | Pedir el enlace antes que la pestaña | Detectada con la prueba nueva |

## 3. Correcciones hechas por el validador

1. `frontend/src/app/Notificaciones.test.tsx`: (a) al final de la prueba de la falla 15, otro cambio sin
   correcciones a mano no vuelve a preguntar (mata M13); (b) prueba nueva: con el mensaje corregido, volver a elegir
   el destinatario y no aceptar no borra el mensaje ni el celular escrito (mata M14; con el código de main falla).
2. `frontend/src/shared/lib/pestana.test.ts` (nuevo, 4 casos): orden pestaña → enlace, pestaña cerrada por la
   persona, error lanzado sin promesa y navegador sin pestaña con enlace fallido.
3. `REVISION_POR_ROL_20DIC.md`: cita `:76` → `:75`. `REGISTRO_AGENTES.md`: a la fila del implementador le faltaba
   la columna «Rama / PR»; se completó y se agregó la del validador.

## 4. Observaciones (no bloquean)

- O-1: con el ratón, al pulsar «Seguir editando» el botón desaparece y el cursor queda en la página, no en la
  casilla (en main volvía a la primera casilla). Con Escape el cursor se queda donde estaba. Efecto pequeño.
- O-2: en ventanas de varios pasos que siguen abiertas al cambiar de paso, el cursor ya no se mueve solo a la primera
  casilla del paso nuevo (en main se movía solo si la pantalla de atrás se redibujaba, es decir, por casualidad).
- O-3: «Ver soporte» no tiene el candado `ocupado` de «Ver PDF»: un doble clic abre dos pestañas (igual que en main).
- O-4: Prettier 3.10.3 marca 9 archivos del frontend que este PR no toca (`src/datos/demo/index.ts`,
  `src/dominio/cuentas.ts` y 7 de `pruebas/`); el frontend fija Prettier 3.3.3 (`frontend/package.json:46`) y con
  esa versión todo pasa. Los 10 archivos del PR pasan con las dos versiones.

## 5. Ejecuciones (salida real)

- Frontend: Prettier 3.3.3 (`npm run formato:revisar`) «All matched files use Prettier code style!»; Prettier 3.10.3
  sobre los archivos del PR, igual; `npm run tipos` sin errores; `npm run lint` sin errores (solo el aviso de
  `boundaries` sobre `mode`); `npx vitest run`: 137 archivos, **900 pruebas pasadas**, ya con las pruebas nuevas (además se corrieron
  aparte `pestana.test.ts` y `Notificaciones.test.tsx`: 9/9).
- Raíz: `npm run formato:revisar` «All matched files use Prettier code style!»; `npm run lint` sin errores; `npm test` salida 0, «Todas las pruebas pasaron en UTC y America/Bogota.» (72 líneas OMITIDA por falta de PGlite en el equipo, como en validaciones anteriores; GitHub sí las corre).
- GitHub (commit 8073875, antes de las correcciones): 13 comprobaciones en verde (pruebas, frontend UTC y Bogotá,
  backend-puerta, gitleaks, npm audit, pip-audit, Trivy, cambios) y 3 omitidas por diseño (publicar, calidad,
  contenedor); `mergeable_state` clean.

## 6. GitHub después de las correcciones

Commit del validador 815782a (pruebas nuevas e informe). Al subirlo, el PR quedó en conflicto con main b354163 (#262,
solo documentos) en `REGISTRO_AGENTES.md`: resuelto en d82f4d1 conservando las cuatro filas. En d82f4d1: 16
comprobaciones, 13 en verde (pruebas, frontend UTC y Bogotá, backend-puerta, gitleaks, npm audit x2, pip-audit, Trivy,
cambios) y 3 omitidas por diseño; `mergeable_state` clean. Este informe se completó en un commit posterior que solo
toca este archivo.
