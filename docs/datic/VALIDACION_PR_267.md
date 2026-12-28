# Validación del PR #267 · fallas de pantalla del 27-dic-2026

- Rama: `fix/fallas-pantalla-27dic`. Commit revisado: `2596f53` (implementador). Validador: agente distinto al
  implementador, 28-dic-2026.
- Alcance: (1) ORFEO largo que se montaba sobre «Organismo» en el Histórico; (2) «300 cambios registrados» en Actividad;
  (3) tarjeta del aviso diario que pedía «ejecute el 24».
- No se tocó Supabase, Render ni `main`.

## Veredicto

**VALIDADO CON CORRECCIONES.** El código del PR hace lo que dice y no cambia nada más del diseño. Una mutación
sobrevivía (el tope del adaptador de Supabase podía cambiar sin que fallara ninguna prueba): se agregó la prueba que
la detecta, y se precisó un comentario. No cambia el comportamiento.

## Revisión, punto por punto (leído en esta tarea)

### 1. Histórico: celda recortada

- `frontend/src/styles/base.css:66-71`: `.tbl td.celda-recortada { max-width: 20ch; overflow: hidden;
  text-overflow: ellipsis; white-space: nowrap; }`. Solo la usan 3 celdas de
  `frontend/src/features/historico/PantallaHistorico.tsx:182`, `:186` y `:197` (radicación del ente, ORFEO de
  entrada y ORFEO de respuesta); `grep celda-recortada` en `frontend/src` no da ningún otro uso: no afecta otras
  tablas.
- Causa de raíz, comprobada en los estilos de la 2.x que usa la 3.0: `src/css/03-componentes.css:231-235` pone
  `white-space: nowrap` a `.tbl td.mono` y `src/css/14-planes-de-mejoramiento.css:670-674` le pone `max-width: 20ch`
  sin `overflow: hidden`: la celda queda angosta, el texto no se parte y se sale a la columna vecina. La regla nueva
  añade justo lo que faltaba (ocultar y «…») y conserva los 20ch: el ancho de las columnas no cambia.
- Texto completo: `title` con el valor (`:182`, `:188`, `:199`; sin título cuando la celda dice «—»), y el detalle del
  radicado (clic o Enter en la fila) muestra los tres valores completos sin recorte
  (`PantallaHistorico.tsx:264-265` y `:272`, `dl.kv`).
- Celular: la tabla tiene `minWidth: 1180` dentro de `.tbl-wrap` con desplazamiento lateral
  (`PantallaHistorico.tsx:144-145`, `src/css/03-componentes.css:201-206`) y `src/css/10-celular.css` no tiene reglas de
  `.tbl` ni `td` (grep sin resultados): la vista móvil no cambia. En el celular no hay «pasar el cursor»; el número
  completo sigue en el detalle.
- Por verificar: la vista real en un navegador (no se construyó la 3.0 en modo demo con navegador en esta validación;
  las pruebas en jsdom no calculan anchos).

### 2. Actividad: tope de 300

- Supabase: `frontend/src/datos/supabase/index.ts:738-746`, `auditoria.eventos()` con `.order('id', { ascending:
  false }).limit(300)`.
- Backend: `backend/src/control_entes/modules/auditoria/dominio/modelos.py:10` `MAXIMO_EVENTOS: Final = 300`, que usa
  `aplicacion/casos.py:18` y pasa como `$1` a `infraestructura/repositorio_bd.py:19-23` (`order by a.id desc limit
  $1`). Los dos dan los mismos 300 más recientes (según lo que la política `audit_read` deje ver a cada rol).
- Indicador: `frontend/src/dominio/actividad.ts` `indicadorCambios(eventosLeidos)` usa `>= 300`.
  `PantallaActividad.tsx` lo calcula con `d.audit.length` (lo leído) y muestra como valor `cambios.length` (lo leído
  sin las filas de la tabla `audit_log`), así que el valor puede ser algo menor que 300 con la etiqueta «de los 300
  registros más recientes»: es exacto.
- Con menos de 300 leídos dice «Cambios registrados» (son todos los visibles): no miente.
- Con exactamente 300 en toda la auditoría: dice «Últimos cambios (de los 300 registros más recientes)», que es
  verdad, pero la nota agrega «los anteriores siguen guardados», que en ese caso único no aplica (no hay anteriores).
  Observación baja (O-1): sin contar el total no se puede distinguir; no se corrige.
- Si la lectura falla, `.catch(() => [])` (`PantallaActividad.tsx:53`) da 0 y «Cambios registrados»: igual que antes.
- «tiempo real»: `grep` en `frontend/src/features/actividad` y `frontend/src/features/historico`: sin resultados.

### 3. Configuración: aviso diario

- `PantallaConfiguracion.tsx`: `NotaAvisosSinInstalar` reemplaza el texto que pedía ejecutar el 24, el 25 y desplegar
  `avisos-planes`. El texto nuevo dice que está desactivado hasta tener cuenta de correo (SMTP) y no nombra scripts.
- Observación (O-2, fuera del alcance): otras tarjetas aún dicen «ejecute en Supabase el script …» cuando falta su parte
  en la base (`PantallaConfiguracion.tsx:178` script 14, `:365` script 16, `:424` script 17). En producción esos
  scripts están instalados, así que esas notas no se ven; se dejan.

## Corrección del validador

1. Prueba nueva en `frontend/src/app/FallasPantalla27dic.test.tsx`: «el tope de la pantalla es el mismo que piden
   Supabase y el backend». Lee del disco `datos/supabase/index.ts` (bloque `auditoria.eventos`) y `modelos.py` del
   backend y exige que los dos valgan `TOPE_EVENTOS_AUDITORIA`. Sin ella, cambiar `.limit(300)` no hacía fallar nada
   (M7).
2. Comentario de `TOPE_EVENTOS_AUDITORIA` en `frontend/src/dominio/actividad.ts`: cita también `modelos.py`, donde
   vive el 300 del backend (el repositorio solo recibe `$1`).

## Mutaciones (cada una aplicada, probada con `FallasPantalla27dic.test.tsx` y `Actividad.test.tsx`, y revertida)

| # | Mutación | Resultado |
|---|---|---|
| M1 | Quitar `celda-recortada` del ORFEO de entrada | detectada |
| M2 | Quitar `overflow: hidden` (primer intento) | inválida: tocó `.solo-lector` (`base.css:8`), no la regla nueva |
| M2bis | Quitar `overflow: hidden` de `.celda-recortada` | detectada |
| M3 | `>=` → `>` en `indicadorCambios` (con 300 exactos no avisaría) | detectada (2 pruebas) |
| M4 | Quitar la nota hacia Auditoría (`{false && …}`) | detectada |
| M5 | Quitar `title` del ORFEO de respuesta | detectada |
| M6 | Volver a la etiqueta fija «Cambios registrados» | detectada |
| M7 | `.limit(300)` → `.limit(500)` en el adaptador de Supabase | **sobrevivía** → detectada con la prueba nueva (M7bis) |
| M8 | Volver a poner «ejecute el script 24» en la nota | detectada |
| M9 | `MAXIMO_EVENTOS = 1000` en el backend | detectada con la prueba nueva |

## Ejecución (equipo de Erika, worktree `pruebas-ramas/validar-267`, con la corrección del validador)

- `node_modules`: la copia de la carpeta principal estaba vieja (boundaries 5 y Prettier 3.3.3, aunque el
  `package-lock.json` es igual): ESLint fallaba con «Could not find "no-unknown-dependencies" in plugin "boundaries"».
  Se usó la de `pruebas-ramas/estados-hoy-correccion` (boundaries 7.4.5, Prettier 3.10.3, las de GitHub).
- frontend `npx vitest run src/app/FallasPantalla27dic.test.tsx`: `Tests 7 passed (7)` (6 del implementador + 1 nueva).
- frontend `npm run formato:revisar`: «All matched files use Prettier code style!».
- frontend `npm run tipos` (`tsc -b --noEmit`): código de salida 0, sin mensajes.
- frontend `npm run lint`: código de salida 0 (solo el aviso conocido de boundaries sobre la opción `mode`).
- frontend `npx vitest run` completo: `Tests 1 failed | 926 passed (927)`. La única falla es
  `pruebas/fronteras.test.ts:13` «Test timed out in 30000ms» (arranque de ESLint con el portátil cargado); sola pasa:
  `npx vitest run pruebas/fronteras.test.ts src/app/FallasPantalla27dic.test.tsx src/app/Actividad.test.tsx` →
  `Tests 14 passed (14)`. El PR no toca esa prueba ni las fronteras; en GitHub pasa.
- raíz `npm run formato:revisar`: «All matched files use Prettier code style!».
- raíz `npm run lint`: construye `build/lint/index.html` y extrae `app.js` sin errores.
- raíz `npm test`: «Todas las pruebas pasaron en UTC y America/Bogota» (con las de PGlite omitidas: falta `CE_PGLITE`
  en el equipo).
- GitHub en `2596f53` (antes de la corrección): 16 comprobaciones en verde (pruebas, frontend UTC/Bogotá, calidad
  UTC/Bogotá, backend-puerta, contenedor, gitleaks, Trivy, pip-audit, npm audit) y `publicar` omitido. El resultado
  con el commit del validador va en el informe al coordinador.

## Pendientes

- Por verificar a ojo en un navegador real (con la 3.0 publicada o en modo demo): el «…» en las 3 columnas del
  Histórico y que «Organismo» ya no quede tapado. No se construyó ni se abrió en un navegador en esta validación.
- O-1 (baja): con exactamente 300 filas en toda la auditoría la nota dice «los anteriores siguen guardados».
- O-2 (fuera del alcance): las notas de los scripts 14, 16 y 17 en Configuración siguen pidiendo ejecutarlos si faltan.
