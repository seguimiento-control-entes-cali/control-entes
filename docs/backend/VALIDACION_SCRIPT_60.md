# Validación del PR #251 · Script 60 (motivo para cerrar un plan y para eliminar plan, hallazgo o acción)

Validador independiente, 20-dic-2026. Rama `feat/motivo-cierre-eliminar`. Nada se ejecutó en Supabase ni en Render: todo
en PGlite (PostgreSQL real en el equipo) con datos ficticios, vitest y la batería de GitHub.

## Veredicto

**Aprobado con correcciones.** El diseño es correcto: el motivo lo exige la base (no solo la pantalla), lo anota con el
usuario que la base sabe (`auth.uid()`), en la misma transacción del borrado y dentro de la cadena de auditoría. Se halló
un hueco menor (motivo suelto con SQL crudo) y huecos de prueba; quedaron corregidos en la misma rama.

`supabase/60_motivo_cierre_y_eliminacion.sql` final: md5 `984cd041334b2130fff6f687f9dd0935` (texto del repositorio).

## Correcciones del validador

1. **`pm_motivo_anotar` aceptaba un motivo suelto.** Con el ajuste `pm.motivo_eliminar` puesto a mano (posible con SQL
   directo como `authenticated`, no por la API de Supabase, que no expone `set_config`), una cuenta anotaba en `pm_motivos`
   un «motivo» de un registro que no se borró (comprobado en PGlite: fila `registro_id = 'falso'` con el correo de la
   secretaría). Ahora la función se niega fuera del disparador de borrado (`pg_trigger_depth() = 0`) y la verificación
   final (`guardas_sin_execute`) lo comprueba. No cambia `pm_borrado_guard` ni su huella.
2. **Casos que la prueba no recorría** (`tests/motivo-cierre-eliminacion-60.test.mjs`, ahora 121 verificaciones):
   restaurar un plan **cerrado** desde la papelera (vuelve cerrado, con su motivo y quién lo cerró, sin pedir otro);
   «Importar Excel» de un plan cerrado sigue sin pedir motivo; el motivo no sirve para otro `DELETE` de la misma
   transacción; la papelera no atribuye a un borrado sin usuario el motivo de otra operación (búsqueda por `txid`, en
   transacciones confirmadas por separado); cerrar con la versión vieja (`updated_at`, PR #254) no cierra ni pide motivo
   y con la versión al día cierra con motivo.
3. **3.0:** pruebas nuevas `frontend/src/features/planes/Motivo.test.tsx` (botón habilitado solo con 10 caracteres sin
   bordes, motivo recortado, error de la base deja la ventana abierta, sin el 60 manda `undefined`, Cancelar) y
   `frontend/src/dominio/motivo-60.test.ts` (`columnasInstaladas`: sin el 60 el motivo no viaja; quién/cuándo nunca
   viajan; `errorMotivo`). Accesibilidad: la casilla del motivo lleva `required`, `aria-required`, `aria-invalid` y
   `aria-describedby` (ayuda y error); la del cierre, `required` y `aria-required`.
4. **Rama al día con `main`** (#249, #250, #252 con el 61, y #254): 00 regenerado, huella y tipos al día, paridad de
   planes del backend regenerada, README de `supabase/` con el 60 y el 61, `REGISTRO_AGENTES.md` con todas las filas.

## Mutaciones (23; todas detectadas al final)

| # | Dónde | Mutación | Resultado |
|---|---|---|---|
| 1 | cierre | no anotar `cierre_por` | detectada |
| 2 | cierre | permitir cambiar el motivo después | detectada |
| 3 | cierre | no vaciar al reabrir | detectada |
| 4 | cierre | quitar la excepción `pm_interno()` | **sobrevivía** → detectada con el caso del plan cerrado restaurado/importado |
| 5 | `pm_motivos_read` | la secretaría lee motivos | detectada |
| 6 | `pm_eliminar_con_motivo` | no avisar cuando no borró | detectada |
| 7 | papelera | sin el filtro por `txid` | **sobrevivía** → detectada con el caso de transacciones separadas |
| 8 | cierre | mínimo 1 carácter | detectada |
| 9 | `pm_motivo_anotar` | sin mínimo de largo | detectada |
| 10 | cierre | sin `cierre_at` | detectada |
| 11 | `pm_eliminar_con_motivo` | no limpiar el ajuste al final | **sobrevivía** → detectada (misma transacción) |
| 12 | `pm_motivo_anotar` | sin la guarda `pg_trigger_depth` nueva | detectada |
| 13-14 | `respaldo` y `respaldo_lote` | quitar `pm_motivos` de la lista | detectadas (`tests/respaldo.test.cjs`) |
| 15-21 | 3.0 | motivo fijo, sin RPC con motivo, sin la papelera de respaldo, sin recortar, botón siempre activo, ruta del backend, `columnasInstaladas` sin quitar el motivo | detectadas (la última **sobrevivía** → `motivo-60.test.ts`) |
| 22-23 | 3.0 | no quitar `cierre_por` en `columnasInstaladas`; ventana con motivo sin recortar | detectadas |

Equivalentes, no contadas: quitar `tg_op = 'INSERT' or` del cierre (en PostgreSQL `OLD` es nulo en un INSERT).

## Respuesta a cada punto

**¿Se puede saltar el motivo?** No por ningún camino con usuario:
- API directa: `PATCH` a cerrado sin motivo, `DELETE` directo y `pm_eliminar_plan` se rechazan (prueba §2-3).
- Cascada: cada hallazgo y acción que se va con su plan o hallazgo deja su motivo (prueba §4, 3 motivos, mismo `txid`).
- Papelera: restaurar no borra ni cierra; un plan cerrado vuelve con su motivo (caso nuevo). La reversa de una
  restauración no existe en la app.
- Importación: no borra; puede crear planes cerrados sin motivo, como antes (`pm.interno`; decisión del diseño).
- Backend: usa la misma función (`POST …/eliminacion`); el `DELETE` viejo lo rechaza la base.
- Roles: `pm_eliminar_con_motivo` es *security invoker* y `pm_eliminar_plan` conserva su control de rol: nadie gana
  permisos (alcalde no elimina planes, dependencia no elimina hallazgos, Control Interno no borra acciones sueltas).
- Sin usuario (SQL Editor, tareas del servidor) sigue sin pedirlo: es lo documentado.
- Límite conocido (anterior al 60): con SQL directo como `authenticated`, poner `pm.interno = '1'` salta las guardas de
  rol del 28 y también la del cierre. La API de Supabase no permite poner ese ajuste; el backend solo ejecuta su lista
  blanca de consultas.

**¿Motivo falso a nombre de otro o borrar motivos?** No: `usuario` sale de `auth.uid()` y el correo de `auth.users`;
`authenticated` no tiene INSERT/UPDATE/DELETE en `pm_motivos` (comprobado: «permission denied», también Control Interno);
el motivo suelto quedó cerrado (corrección 1). Cadena de auditoría: 0 eslabones rotos tras todos los casos.

**Orden de despliegue.**
- 3.0 publicada hoy + base con el 60: cerrar y eliminar fallan con «Escriba el motivo… si la pantalla no lo pide,
  recargue la aplicación»; nada se cierra ni se borra sin motivo; no se dañan datos.
- 3.0 nueva + base sin el 60: `v60` falso (no existe `cierre_motivo`), no pide motivo, `columnasInstaladas` no envía la
  columna (probado), elimina como antes y la papelera cae a `pm_papelera()` (probado).
- Backend: lee `cierre_*` y llama a `pm_papelera_con_motivo` (`repositorio_bd.py:53`, `rutas.py:68`): **necesita el 60
  en su base**. Render de prueba se despliega solo con `main`, así que entre la unión y el 60 en `control-entes-prueba`
  su `/planes` falla. Está en el paso 2 de `SCRIPT_60.md` («justo después de unir»): no aplazarlo.

**Copia de seguridad.** `respaldo_lote` del 60 admite todo lo del 56 más `pm_motivos`. En los cuatro órdenes: función
vieja + base vieja = igual que hoy; función vieja + base con 60 = copia sin `pm_motivos` (sin fallar; el motivo también
queda en `audit_log`, que sí va); función nueva + base sin 60 = copia completa salvo `pm_motivos`, con aviso que nombra
el 60 (`index.ts`, `SCRIPT_DE`); ambas nuevas = completa. Restaurar: copias viejas en una base con el 60 → `pm_motivos`
queda como estaba con aviso (`restaurar-respaldo.mjs:150-156`); una copia nueva en una base sin el 60 se detiene antes de
borrar y nombra la tabla y las columnas que faltan. `respaldo-con-ids` (96) y `copia-descargas-56` (67) en verde.

**Guardas por huella.** Recalculadas en PGlite sobre el 00 sin el 60: `pm_borrado_guard` = `6f3324a0878c9a3ce47efb50bb4b972c`
y `respaldo_lote` = `1697653f187d02a135d87fffa23cbb9f`, las que espera el script. Producción: la del 56 la comprobó la
verificación del 56 («4 de 4 en `true`», `EJECUCION_SCRIPT_56.md:11`, cuya primera columna compara esa huella).
`pm_borrado_guard` solo la define el 13 (el 54 cambia su configuración, no su texto); en producción **por verificar** con
`lectura_previa_60.sql` antes de ejecutar.

**«drop».** 0 apariciones en el 60, su lectura previa y su reversa (también en comentarios); la prueba lo comprueba.

**Ventana en celular y accesible.** Casilla al ancho de la ventana, la ventana pone el cursor en ella al abrir
(`superpuestos.tsx`), contador de caracteres con `aria-live`, error con `role="alert"` y asociado a la casilla. Por
verificar en un celular real.

## Por verificar

- Producción: `lectura_previa_60.sql` («antes del 60» y «la del 56») antes de ejecutar.
- En la 3.0 con un caso ficticio: cerrar con y sin motivo, editar un plan cerrado (no debe enviar el motivo; la rama
  `if (!cierra) delete o.cierre_motivo` de `Formularios.tsx` no tiene prueba de pantalla), eliminar con motivo y verlo en la
  papelera; la ventana en un celular.
- Bajo: el contador de la 3.0 cuenta unidades UTF-16 y la base caracteres; un motivo de solo emojis puede pasar en la
  pantalla y ser rechazado por la base (la base manda el aviso).
- Lint de la 3.0 no se pudo correr en el equipo (el `node_modules` local es anterior a boundaries 7); lo corre GitHub.
