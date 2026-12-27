# Ejecución del script 60 (motivo obligatorio al cerrar y al eliminar)

Script: `supabase/60_motivo_cierre_y_eliminacion.sql` (PR #251, validado por otro agente; md5 del archivo
`984cd041334b2130fff6f687f9dd0935`; sin «drop» ni «truncate»). Consulta de control:
`supabase/consultas/lectura_previa_60.sql` (solo lectura).

## 1. Base de prueba (control-entes-prueba) — 20-dic-2026

Ejecutado por Claude con el conector de Supabase, con la autorización permanente para scripts validados.
Se ejecutó el texto del script de `begin;` a `commit;` sin cambios y después su consulta de verificación.

### Lectura previa (antes)

| Dato | Valor |
|---|---|
| estado_guarda_borrado | antes del 60 |
| guarda_config / guarda_definer | {search_path=public} / false |
| disparadores_borrado | 3 |
| columnas_cierre / tabla_motivos / disparador_cierre | 0 / false / false |
| estado_copia | la del 56 |
| planes cerrados / planes / hallazgos / acciones | 0 / 1 / 3 / 3 |
| auditoría / eslabones rotos | 1713 / 0 |

### Verificación del script

Las 10 columnas en `true`: columnas_cierre, disparador_cierre, guarda_borrado_con_motivo,
disparadores_borrado_activos, motivos_en_auditoria, motivos_solo_lectura, eliminar_con_motivo,
papelera_con_motivo, guardas_sin_execute, copia_con_motivos.

### Lectura posterior

«con el 60», `{search_path=public}`, definer false, 3 disparadores de borrado, 4 columnas de cierre, tabla de
motivos creada, copia «con el 60», disparador de cierre activo. Conteos iguales: 0 cerrados, 1 plan,
3 hallazgos, 3 acciones, auditoría 1713, 0 eslabones rotos.

### Ensayo con cuentas ficticias (todo dentro de un bloque que termina en error a propósito: se deshace solo)

Con `e2e.ci@ficticio.test` (Control Interno):

1. Cerrar el plan sin motivo → rechazado: «Escriba el motivo del cierre del plan (mínimo 10 caracteres)…».
2. Cerrar con motivo → cierra; la base anota el motivo y que lo cerró esa cuenta.
3. Cambiar el motivo después → rechazado: «El motivo del cierre se escribe al cerrar el plan y no se cambia después».
4. Eliminar con un motivo de 5 letras → rechazado (mínimo 10).
5. Llamar a `pm_motivo_anotar` por su cuenta → rechazado: «…lo anota la base al eliminar, no se escribe aparte».
6. Borrar una acción de un plan en ejecución → 0 filas (Control Interno no borra acciones; igual que antes del 60).

Con `e2e.admin@ficticio.test` (administradora, segundo factor):

7. Borrar sin motivo un hallazgo de un plan en formulación → rechazado: «Escriba el motivo de la eliminación…».
8. Eliminarlo con motivo → eliminado y 1 motivo anotado.
9. Eliminar el plan con motivo → eliminado y 2 motivos anotados; la papelera muestra el plan con su motivo y
   quién lo eliminó.
10. Hallazgo con avances → sigue sin poder eliminarse (regla del 13 intacta).
11. Escribir directo en `pm_motivos` → «permission denied» (solo lectura).
12. Las reglas anteriores siguen: un plan nuevo empieza en formulación; la administradora no borra acciones de
    un plan en ejecución («Las acciones las formula la dependencia…»).

Después del ensayo: 1 plan, 0 cerrados, 3 hallazgos, 3 acciones, 0 motivos, auditoría 1713, 0 eslabones rotos
(no quedó ningún resto).

## 2. Base real (producción, control-entes) — 26-dic-2026, 4:46-4:59 a. m.

Lo ejecutó Erika en el SQL Editor del panel (Edge), con el texto del script de `main` (md5 `984cd041…`). Se usó el
panel porque ese día el conector de Supabase de Claude estaba conectado a otra cuenta, ajena al proyecto. Fuente de
los valores: capturas del panel, 26-dic-2026.

Antes se cumplió lo que pide el encabezado del script (`supabase/60_motivo_cierre_y_eliminacion.sql:41`: publicar
antes la 3.0 que pide el motivo) y el orden de `docs/backend/SCRIPT_60.md` («Orden seguro de despliegue», paso 3): el
script 61 en las dos bases (`docs/backend/EJECUCION_SCRIPT_61.md`) y la 3.0 publicada desde main `933db68` (ejecución
#74, run 52131674250, «PUBLICADO Y VERIFICADO», 26-dic-2026 ~1:40 a. m.).

Lectura previa del 20-dic-2026 (solo lectura): igual a la esperada («antes del 60», 3 disparadores, 0 columnas,
copia «la del 56», 0 planes cerrados, 3 planes, 5 hallazgos, 7 acciones, auditoría 550, 0 eslabones rotos).

### Lectura previa (antes, 26-dic)

| Dato | Valor |
|---|---|
| estado_guarda_borrado | antes del 60 |
| guarda_config / guarda_definer | {search_path=public} / false |
| disparadores_borrado | 3 |
| columnas_cierre / tabla_motivos / disparador_cierre | 0 / false / false |
| estado_copia | la del 56 |
| planes cerrados / planes / hallazgos / acciones | 0 / 3 / 5 / 7 |
| auditoría / eslabones rotos | 550 / 0 |

### Verificación del script

Las 10 columnas en `true`: columnas_cierre, disparador_cierre, guarda_borrado_con_motivo,
disparadores_borrado_activos, motivos_en_auditoria, motivos_solo_lectura, eliminar_con_motivo,
papelera_con_motivo, guardas_sin_execute, copia_con_motivos.

### Lectura posterior

| Dato | Valor |
|---|---|
| estado_guarda_borrado | con el 60 |
| guarda_config / guarda_definer | {search_path=public} / false |
| disparadores_borrado | 3 |
| columnas_cierre / tabla_motivos / disparador_cierre | 4 / true / true |
| estado_copia | con el 60 |
| planes cerrados / planes / hallazgos / acciones | 0 / 3 / 5 / 7 |
| auditoría / eslabones rotos | 550 / 0 |

Conteos y auditoría iguales antes y después: el script no cambió datos. Desde aquí la base de producción exige el
motivo para cerrar un plan y para eliminar planes, hallazgos y acciones. El ensayo con cuentas ficticias se hizo solo en
prueba (sección 1): en producción solo hay datos reales.

## 3. Función `respaldo` en la base de prueba — 20-dic-2026

Después del 60 (el orden que pide `supabase/60_motivo_cierre_y_eliminacion.sql:21-23`), Claude desplegó en
control-entes-prueba la función `respaldo` de main 1e9ad1d (`index.ts` con `pm_motivos` en la lista de tablas;
`cifrado.js` sin cambios, md5 fd7765fb…): versión 9 → 10, ezbr `7efb2fcf…`, verify_jwt false como antes. Sin sesión
→ 401; con una clave falsa → 401. Volver atrás: desplegar la de 998d938 (ezbr `900aaa87…`). Por verificar: la copia
automática de prueba de las 11 p. m. con `pm_motivos` en el conteo y sin aviso «Copia SIN…».

## 4. Función `respaldo` en producción — 26-dic-2026, 5:03 a. m.

Con el «sí» de Erika del 20-dic-2026 y después del 60 en producción (sección 2), como pide
`supabase/60_motivo_cierre_y_eliminacion.sql:21-23`. Erika reemplazó en el panel (Edge Functions → `respaldo` → Code)
solo `index.ts` por el de main `1e9ad1d` (md5 `dfe732cb733443e09c88c00f36ed5004`, 191 líneas; trae `pm_motivos` en la
lista de tablas, `supabase/functions/respaldo/index.ts:47`; el de main `842d722` es el mismo archivo). `cifrado.js` no
cambió. El panel respondió «Successfully updated edge function» (capturas del panel, 26-dic-2026). Se hizo desde el
panel por la misma razón que el 60.

Comprobación de Claude con `curl`, justo después:

| Llamada | Resultado |
|---|---|
| POST sin sesión | 401 «Sesión no válida. Vuelve a ingresar.» |
| POST con `x-cron-clave` falsa | 401 «Sesión no válida. Vuelve a ingresar.» |
| POST con un token basura | 401 «Sesión no válida. Vuelve a ingresar.» |
| `/v3/` (la 3.0 publicada) | 200 |

Volver atrás: poner de nuevo el `index.ts` de `998d938` (md5 `4422c38bab29735a6bd00aa6d08af629`).

## 5. Por verificar

- La copia automática de producción de las 11 p. m. del 26-dic-2026: cifrada, con `pm_motivos` en el conteo y sin aviso
  «Copia SIN …» en Salud del sistema.
- La copia automática de prueba de las 11 p. m. con `pm_motivos` (sección 3).
- La versión y la huella (ezbr) que muestra el panel para la función de producción después del cambio: no se anotaron.
- Paso 5 de `docs/backend/SCRIPT_60.md`: en la 3.0, cerrar un plan con y sin motivo, eliminar un hallazgo con motivo y
  verlo en la papelera.
