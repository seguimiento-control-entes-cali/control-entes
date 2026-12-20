# Revisión de la 3.0 por roles (20-dic-2026)

Un revisor recorrió la 3.0 por roles sobre `origin/main` 905b33e y anotó estas fallas. El coordinador comprobó en el
código las 1 a 6. El texto del informe se copia tal cual; la sección «Estado» de abajo dice qué se corrigió y en qué
rama.

## Informe del revisor (tal cual)

1 ALTA Control Interno no puede abrir el PDF de soporte de un avance: PantallaPlanes.tsx:187-202 muestra solo «PDF» (usado en :476, :1397, :1504); la 2.x tenía openPdf (src/js/19-planes-de-mejoramiento.js:1714); urlSoporte solo se usa en PantallaRequerimientos.tsx:108. Corrección: botón «Ver PDF» con urlSoporte, también en «Revisar avance».

2 ALTA «Cargar respuesta ORFEO» cierra otro requerimiento si la búsqueda no encuentra nada (reproducido: 2026EE999999 → 0 de 8, guardó y cerró 2026EE004937). PantallaCarga.tsx:47-52, :56-72.

3 ALTA (1-ene) Alertas, Tablero, Requerimientos y Cargar ORFEO abren en el año en curso y ocultan vencidos del año anterior (reproducido con 4-ene-2027). comun.tsx:12-16, :43-49; PantallaAlertas.tsx:27-35; PantallaCarga.tsx:37-45.

4 ALTA (1-ene) Años 2024-2026 escritos a mano: PantallaMando.tsx:145, :489; dominio/mando.ts:164; dominio/expediente.ts:104; PantallaHistorico.tsx:84; PantallaCumplimiento.tsx:63, :176, :219; dominio/cumplimiento.ts:31, :63; PantallaInforme.tsx:297, :329; dominio/informe.ts:169, :204; notificaciones/Ventanas.tsx:32, :88, :385; PantallaActividad.tsx:70.

5 ALTA Al publicar una versión, la página se recarga sola y se pierde lo escrito (reproducido). app/arranque.ts:27-39 (main.tsx:10) contradice version-nueva.tsx:38-48.

6 ALTA «1.000» se guarda como 1 en metas y avances (reproducido); «300.000.000» da error. dominio/planes.ts:614-626; Formularios.tsx:529, :869, :1034-1039. La misma función lee Excel: hacer una aparte para lo escrito a mano; revisar metas ya guardadas.

7 MEDIA Clic fuera de la ventana o Escape borra lo escrito sin preguntar (reproducido en Nuevo requerimiento y Análisis de causa). superpuestos.tsx:24-60; sin beforeunload.

8 MEDIA Doble clic en Guardar crea la acción dos veces (reproducido). Formularios.tsx:924; igual Calificación :1330 y Revisar avance.

9 MEDIA Un requerimiento mal registrado no se corrige desde la app (contratos/index.ts:235-262); «Nuevo» preelige el primer ente y la primera dependencia (PantallaRequerimientos.tsx:231-232). La base sí deja corregir al admin (MATRIZ_PERMISOS_ROLES.md:103).

10 MEDIA Dos personas editan lo mismo en planes y gana la última sin aviso (datos/supabase/index.ts:818-835). Deducido.

11 MEDIA Centro de mando, Expediente y WhatsApp usan el estado de la última carga del Excel, no la fecha de hoy (historico.ts:97; excel-control/lectura.ts:482-499; notificaciones.ts:74-82).

12 MEDIA Lo registrado a mano no entra en los informes y puede quedar doble al llegar el Excel (reproducido: 2026EE777777 → Histórico 0 de 2.568; 22_fecha_colombia.sql:125-172; 12_operativo_desde_historico.sql:27).

13 BAJA Requerimientos en celular: filtros «Todo/Todo/Toda» sin rótulo, botón Cerrar tapa el radicado, fecha límite fuera de vista.

14 BAJA Filas de Requerimientos no abren con teclado (PantallaRequerimientos.tsx:460).

15 BAJA WhatsApp: cambiar vigencia o plantilla borra lo corregido a mano (Ventanas.tsx:95-111).

Preguntas para Erika: A formato de radicado distinto a 2026EE004812 (dominio/requerimientos.ts:143; el script 12 dice formatos libres); B «Cumplimiento» con dos significados (requerimientos.ts:265); C el secretario no ve «Alertas» y su enlace sí (menu.ts; MATRIZ:214).

Salió bien: festivos (incluido el traslado del 9-jul), conteos de Tablero/Alertas/Reportes/ORFEO cuadran, Cumplimiento = Centro de mando (2.417, 39,6 %), menús por rol, 375 px sin desborde, avances aceptan 80,5 y 80.5, botones de avance/hallazgo/plan se apagan al guardar, nadie valida lo que envió.

No probado: importar Excel completo, exportar, proyectar respuesta, prórrogas, firmas, cierre de plan; botones de Informe, Cuentas, Configuración, Cruces, Auditoría y Actividad.

## Estado

Rama `fix/fallas-revision-20dic` (sin validar todavía por otro agente). Las fallas 1, 6, 8 y 10 (planes) y las
descargas las trabaja otro agente en otras ramas.

| Falla | Estado en esta rama | Dónde |
|---|---|---|
| 2 | Corregida: si la búsqueda no encuentra nada, no hay caso elegido, la lista dice «Ningún caso coincide» y el botón queda apagado; antes de guardar se lee «Se cerrará el requerimiento …» con ente, dependencia, vigencia y días | `casoACerrar` en `dominio/requerimientos.ts`; `PantallaCarga.tsx` |
| 3 | Corregida: Alertas y Cargar respuesta ORFEO muestran los abiertos del año en curso y los cinco anteriores (ya no muestran el selector de vigencia); Tablero y Requerimientos avisan «Hay N requerimientos abiertos de 2026» con el botón «Ver vigencia 2026»; el selector agrega toda vigencia con abiertos. La base no filtra por año: la app pide la lista por vigencia (`.eq(vigencia, …)` en `datos/supabase/index.ts`, `GET /requerimientos?vigencia=` en el backend), así que se consulta cada año (misma caché) | `useAbiertosTodasLasVigencias` y `AvisoAbiertosOtrasVigencias` en `features/requerimientos/comun.tsx` |
| 4 | Corregida: las vigencias salen de los datos más el año en curso de Colombia, en un solo lugar (`dominio/vigencias.ts`); por defecto, la más reciente con datos. Cambiados: Centro de mando, Expediente, Histórico, Cumplimiento (selector y columnas por año), Informe (selector, periodo, narrativa, registro y fuente), WhatsApp, Actividad y el subtítulo del menú del Histórico | `dominio/vigencias.ts` y las pantallas citadas |
| 5 | Corregida: la página solo se recarga sola si no se pierde nada (nada escrito ni elegido en un campo y ninguna ventana abierta) y además acaba de abrirse (primer minuto, cuando ocurría la doble recarga) o está oculta; en cualquier otro caso queda el aviso «Actualizar ahora» | `shared/lib/escritura.ts`, `app/arranque.ts`, `features/navegacion/version-nueva.tsx` |
| 7 | Corregida (protección general): con algo escrito en una ventana, Escape, la × y tocar afuera preguntan «¿Salir sin guardar?» («Seguir editando» / «Salir sin guardar»). Los botones propios de cada ventana no cambian. Sin `beforeunload` (preguntaría también después de guardar) | `shared/ui/superpuestos.tsx` |
| 9 | Parcial: en «Nuevo requerimiento» el ente y la dependencia empiezan en «Seleccione…» (el enlace parte de su dependencia) y sin elegir no se guarda. Corregir un requerimiento mal registrado desde la app: pendiente | `PantallaRequerimientos.tsx`; robot E2E ajustado (`tests/e2e/app-real/robot.mjs`) |
| 13 | Corregida: en el celular los filtros tienen un ancho mínimo (dos por fila), el botón Cerrar queda solo con el ícono y la fecha límite aparece debajo del estado | `src/css/14-planes-de-mejoramiento.css`, `PantallaRequerimientos.tsx` |
| 14 | Corregida: las filas de Requerimientos se recorren con Tab y se abren con Enter o espacio | `PantallaRequerimientos.tsx` |
| 11, 12, 15 | Pendientes (no se tocaron) | — |
| A | Respondida por Erika (20-dic-2026): además de 2026EE004812 se aceptan «E-2026-123456» y 16 dígitos seguidos sin letras. Hecho en la 3.0 y en el backend, con los formatos en un solo lugar en cada capa. **FALTA LA BASE**: la restricción `requerimientos_radicado_fmt` (`supabase/12_operativo_desde_historico.sql:24-25`, antes `01_schema.sql:110`) solo acepta `^[0-9]{4}[A-Z]{2}[0-9]{4,10}# Revisión de la 3.0 por roles (20-dic-2026)

Un revisor recorrió la 3.0 por roles sobre `origin/main` 905b33e y anotó estas fallas. El coordinador comprobó en el
código las 1 a 6. El texto del informe se copia tal cual; la sección «Estado» de abajo dice qué se corrigió y en qué
rama.

## Informe del revisor (tal cual)

1 ALTA Control Interno no puede abrir el PDF de soporte de un avance: PantallaPlanes.tsx:187-202 muestra solo «PDF» (usado en :476, :1397, :1504); la 2.x tenía openPdf (src/js/19-planes-de-mejoramiento.js:1714); urlSoporte solo se usa en PantallaRequerimientos.tsx:108. Corrección: botón «Ver PDF» con urlSoporte, también en «Revisar avance».

2 ALTA «Cargar respuesta ORFEO» cierra otro requerimiento si la búsqueda no encuentra nada (reproducido: 2026EE999999 → 0 de 8, guardó y cerró 2026EE004937). PantallaCarga.tsx:47-52, :56-72.

3 ALTA (1-ene) Alertas, Tablero, Requerimientos y Cargar ORFEO abren en el año en curso y ocultan vencidos del año anterior (reproducido con 4-ene-2027). comun.tsx:12-16, :43-49; PantallaAlertas.tsx:27-35; PantallaCarga.tsx:37-45.

4 ALTA (1-ene) Años 2024-2026 escritos a mano: PantallaMando.tsx:145, :489; dominio/mando.ts:164; dominio/expediente.ts:104; PantallaHistorico.tsx:84; PantallaCumplimiento.tsx:63, :176, :219; dominio/cumplimiento.ts:31, :63; PantallaInforme.tsx:297, :329; dominio/informe.ts:169, :204; notificaciones/Ventanas.tsx:32, :88, :385; PantallaActividad.tsx:70.

5 ALTA Al publicar una versión, la página se recarga sola y se pierde lo escrito (reproducido). app/arranque.ts:27-39 (main.tsx:10) contradice version-nueva.tsx:38-48.

6 ALTA «1.000» se guarda como 1 en metas y avances (reproducido); «300.000.000» da error. dominio/planes.ts:614-626; Formularios.tsx:529, :869, :1034-1039. La misma función lee Excel: hacer una aparte para lo escrito a mano; revisar metas ya guardadas.

7 MEDIA Clic fuera de la ventana o Escape borra lo escrito sin preguntar (reproducido en Nuevo requerimiento y Análisis de causa). superpuestos.tsx:24-60; sin beforeunload.

8 MEDIA Doble clic en Guardar crea la acción dos veces (reproducido). Formularios.tsx:924; igual Calificación :1330 y Revisar avance.

9 MEDIA Un requerimiento mal registrado no se corrige desde la app (contratos/index.ts:235-262); «Nuevo» preelige el primer ente y la primera dependencia (PantallaRequerimientos.tsx:231-232). La base sí deja corregir al admin (MATRIZ_PERMISOS_ROLES.md:103).

10 MEDIA Dos personas editan lo mismo en planes y gana la última sin aviso (datos/supabase/index.ts:818-835). Deducido.

11 MEDIA Centro de mando, Expediente y WhatsApp usan el estado de la última carga del Excel, no la fecha de hoy (historico.ts:97; excel-control/lectura.ts:482-499; notificaciones.ts:74-82).

12 MEDIA Lo registrado a mano no entra en los informes y puede quedar doble al llegar el Excel (reproducido: 2026EE777777 → Histórico 0 de 2.568; 22_fecha_colombia.sql:125-172; 12_operativo_desde_historico.sql:27).

13 BAJA Requerimientos en celular: filtros «Todo/Todo/Toda» sin rótulo, botón Cerrar tapa el radicado, fecha límite fuera de vista.

14 BAJA Filas de Requerimientos no abren con teclado (PantallaRequerimientos.tsx:460).

15 BAJA WhatsApp: cambiar vigencia o plantilla borra lo corregido a mano (Ventanas.tsx:95-111).

Preguntas para Erika: A formato de radicado distinto a 2026EE004812 (dominio/requerimientos.ts:143; el script 12 dice formatos libres); B «Cumplimiento» con dos significados (requerimientos.ts:265); C el secretario no ve «Alertas» y su enlace sí (menu.ts; MATRIZ:214).

Salió bien: festivos (incluido el traslado del 9-jul), conteos de Tablero/Alertas/Reportes/ORFEO cuadran, Cumplimiento = Centro de mando (2.417, 39,6 %), menús por rol, 375 px sin desborde, avances aceptan 80,5 y 80.5, botones de avance/hallazgo/plan se apagan al guardar, nadie valida lo que envió.

No probado: importar Excel completo, exportar, proyectar respuesta, prórrogas, firmas, cierre de plan; botones de Informe, Cuentas, Configuración, Cruces, Auditoría y Actividad.

## Estado

Rama `fix/fallas-revision-20dic` (sin validar todavía por otro agente). Las fallas 1, 6, 8 y 10 (planes) y las
descargas las trabaja otro agente en otras ramas.

| Falla | Estado en esta rama | Dónde |
|---|---|---|
| 2 | Corregida: si la búsqueda no encuentra nada, no hay caso elegido, la lista dice «Ningún caso coincide» y el botón queda apagado; antes de guardar se lee «Se cerrará el requerimiento …» con ente, dependencia, vigencia y días | `casoACerrar` en `dominio/requerimientos.ts`; `PantallaCarga.tsx` |
| 3 | Corregida: Alertas y Cargar respuesta ORFEO muestran los abiertos del año en curso y los cinco anteriores (ya no muestran el selector de vigencia); Tablero y Requerimientos avisan «Hay N requerimientos abiertos de 2026» con el botón «Ver vigencia 2026»; el selector agrega toda vigencia con abiertos. La base no filtra por año: la app pide la lista por vigencia (`.eq(vigencia, …)` en `datos/supabase/index.ts`, `GET /requerimientos?vigencia=` en el backend), así que se consulta cada año (misma caché) | `useAbiertosTodasLasVigencias` y `AvisoAbiertosOtrasVigencias` en `features/requerimientos/comun.tsx` |
| 4 | Corregida: las vigencias salen de los datos más el año en curso de Colombia, en un solo lugar (`dominio/vigencias.ts`); por defecto, la más reciente con datos. Cambiados: Centro de mando, Expediente, Histórico, Cumplimiento (selector y columnas por año), Informe (selector, periodo, narrativa, registro y fuente), WhatsApp, Actividad y el subtítulo del menú del Histórico | `dominio/vigencias.ts` y las pantallas citadas |
| 5 | Corregida: la página solo se recarga sola si no se pierde nada (nada escrito ni elegido en un campo y ninguna ventana abierta) y además acaba de abrirse (primer minuto, cuando ocurría la doble recarga) o está oculta; en cualquier otro caso queda el aviso «Actualizar ahora» | `shared/lib/escritura.ts`, `app/arranque.ts`, `features/navegacion/version-nueva.tsx` |
| 7 | Corregida (protección general): con algo escrito en una ventana, Escape, la × y tocar afuera preguntan «¿Salir sin guardar?» («Seguir editando» / «Salir sin guardar»). Los botones propios de cada ventana no cambian. Sin `beforeunload` (preguntaría también después de guardar) | `shared/ui/superpuestos.tsx` |
| 9 | Parcial: en «Nuevo requerimiento» el ente y la dependencia empiezan en «Seleccione…» (el enlace parte de su dependencia) y sin elegir no se guarda. Corregir un requerimiento mal registrado desde la app: pendiente | `PantallaRequerimientos.tsx`; robot E2E ajustado (`tests/e2e/app-real/robot.mjs`) |
| 13 | Corregida: en el celular los filtros tienen un ancho mínimo (dos por fila), el botón Cerrar queda solo con el ícono y la fecha límite aparece debajo del estado | `src/css/14-planes-de-mejoramiento.css`, `PantallaRequerimientos.tsx` |
| 14 | Corregida: las filas de Requerimientos se recorren con Tab y se abren con Enter o espacio | `PantallaRequerimientos.tsx` |
| 11, 12, 15 | Pendientes (no se tocaron) | — |
 para los registrados a mano: hace falta un script nuevo (otro PR, otro agente). Mientras no se ejecute, un radicado en los formatos nuevos pasa la pantalla y la base lo rechaza. **No publicar la 3.0 con este cambio antes del script.** Supuesto por confirmar: «E-» + año + 6 dígitos (como el ejemplo) | `FORMATOS_RADICADO` en `dominio/requerimientos.ts` y en `backend/…/requerimientos/dominio/modelos.py` |
| B | Respondida por Erika (20-dic-2026, «si»): en Tablero y Reportes la cifra cerrados ÷ total se llama «% cerrados»; el título de Reportes pasa a «Consolidado de requerimientos». «Cumplimiento por secretaría» no cambia. El CSV no traía la cifra. **Pendiente**: el Manual de módulos (`docs/manuales/3. Manual de módulos.docx` y `.pdf`) dice «porcentaje de cumplimiento» en el Tablero | `PantallaTablero.tsx`, `PantallaReportes.tsx` |
| C | Pendiente: pregunta para Erika | — |
