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

## 2. Base real (producción) — NO ejecutado todavía

Lectura previa del 20-dic-2026 (solo lectura): igual a la esperada («antes del 60», 3 disparadores, 0 columnas,
copia «la del 56», 0 planes cerrados, 3 planes, 5 hallazgos, 7 acciones, auditoría 550, 0 eslabones rotos).

El encabezado del script exige publicar antes la 3.0 que pide el motivo (`supabase/60_motivo_cierre_y_eliminacion.sql:41`).
Orden pendiente (`docs/backend/SCRIPT_60.md`, «Orden seguro de despliegue», pasos 3, 4, 4b y 5): publicar la 3.0 →
lectura previa → 60 en producción → lectura posterior → función `respaldo` desde main (primero en prueba y luego en
producción; requiere el «sí» de Erika) → comprobar con un caso ficticio en la 3.0. La función `respaldo` va DESPUÉS del
script, no antes (`supabase/60_motivo_cierre_y_eliminacion.sql:21-23`: al revés no se daña nada, la copia sale sin
`pm_motivos` y deja un aviso en Salud del sistema). La publicación de la 3.0 espera además el script 61
(formatos de radicado, que necesita el «sí» de Erika y el SQL Editor porque lleva «drop»:
`supabase/61_formatos_radicado.sql:89`).

## 3. Función `respaldo` en la base de prueba — 20-dic-2026

Después del 60 (el orden que pide `supabase/60_motivo_cierre_y_eliminacion.sql:21-23`), Claude desplegó en
control-entes-prueba la función `respaldo` de main 1e9ad1d (`index.ts` con `pm_motivos` en la lista de tablas;
`cifrado.js` sin cambios, md5 fd7765fb…): versión 9 → 10, ezbr `7efb2fcf…`, verify_jwt false como antes. Sin sesión
→ 401; con una clave falsa → 401. Volver atrás: desplegar la de 998d938 (ezbr `900aaa87…`). Por verificar: la copia
automática de prueba de las 11 p. m. con `pm_motivos` en el conteo y sin aviso «Copia SIN…». Producción: pendiente,
con el «sí» de Erika y después del 60 en producción.
