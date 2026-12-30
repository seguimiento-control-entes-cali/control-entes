# Script 70 · Cerrar con ORFEO (con el radicado de respuesta, o sin él si se respondió como anexo), sin PDF

Decisiones de Erika:

- 29-dic-2026: «necesito que sea sencillo». Cerrar los requerimientos que en ORFEO ya tienen radicado de respuesta sin
  descargar ni subir un PDF por cada uno. Solo la Super administradora, con motivo obligatorio y en la auditoría.
- 30-dic-2026: también se cierran los que se respondieron en ORFEO como ANEXO, sin radicado de salida, con una nota propia
  por línea.

Archivos:

- `supabase/70_cerrar_con_radicado_orfeo.sql`: el script.
- `supabase/consultas/lectura_previa_70.sql`: solo lectura; se corre antes y después.
- `supabase/consultas/deshacer_70.sql`: la reversa. Solo quita el permiso a la app y no cambia datos. Requiere el «sí» de Erika.
- `tests/cerrar-con-orfeo-70.test.mjs`: las pruebas en PostgreSQL real (PGlite), solo con datos INVENTADOS.

## Qué hace

1. **Revisión (`revisar_cierre_orfeo(lineas)`, solo lee).**
   - Cada línea trae `{entrada | id, salida, fecha?, nota?}`. Por cada una, la base busca el requerimiento ABIERTO y dice si
     se puede cerrar o por qué no.
   - Por **id**: un requerimiento de la app. Por **ORFEO de entrada**: cada número del 2.º campo de `hist_key`
     (`vigencia|ORFEO|radicado del ente|organismo`, 12:57-58), que puede traer DOS ORFEO separados por « - »: se compara con
     cada uno, no con el campo entero. Por **radicado**: uno registrado en la app, sin `hist_key`.
   - Estados posibles:
     - `lista`;
     - `no_encontrado`;
     - `ya_cerrado`;
     - `ambiguo`: el ORFEO está en más de un abierto y esa línea se rechaza;
     - `incompleta`;
     - `salida_mal_escrita`: de 10 a 20 dígitos, o `SIN_RADICADO`;
     - `nota_faltante`: sin radicado, la nota es obligatoria, de 10 a 1000;
     - `repetido`;
     - `salida_repetida`;
     - `salida_usada`: regla única `requerimientos_orfeo_unq`, 01:109;
     - `fecha_invalida`: futura o anterior al recibo.
   - Devuelve radicado, ente, dependencia, asunto y vigencia para la vista previa, y cuántas se cierran sin radicado
     (`sin_radicado`).
2. **Cierre (`cerrar_con_orfeo(lineas, motivo)`).**
   - El motivo general es obligatorio: de 10 a 1000 caracteres, sin contar los espacios en blanco de los lados (la lista del 65).
   - Si UNA línea no está `lista`, no cierra ninguna. Es una sola transacción y responde «Línea N (…): … No se cerró ninguno.».
   - Cada requerimiento queda así:
     - `estado = 'cerrado'`;
     - `orfeo_salida` = el radicado, o **nulo** si es `SIN_RADICADO`;
     - `fecha_cierre` = la fecha de la línea o hoy en Colombia;
     - sin PDF;
     - `cierre_orfeo_motivo`, `cierre_orfeo_nota`, `cierre_orfeo_por`, `cierre_orfeo_por_email` y `cierre_orfeo_at`.
   - La auditoría encadenada (41) guarda el antes y el después de cada dato y la nota.
3. **Quién.**
   - La Super administradora activa y con su código (`current_rol() = 'admin'`, 27).
   - TAMBIÉN sin usuario, como el 57: SQL Editor o conector de Supabase (postgres) o `service_role`. Ahí no se revisa el rol,
     pero el motivo y cada línea se revisan igual.
     - La auditoría queda como «sistema».
     - `cierre_orfeo_por_email = 'sistema'`.
     - Queda un evento `script-70` en `eventos_sistema` con cuántos cerró (y cuántos sin radicado) y cuáles.
   - Por la API sin usuario (`authenticated` o `anon` sin token) se rechaza con «Sin sesión».
   - La distinción se hace con `current_setting('role')`: **por verificar** en Supabase real con el SQL Editor y con el conector.
4. **Guarda (`trg_req_z70_cierre_orfeo`).**
   - Con usuario, las 5 columnas `cierre_orfeo_*` solo cambian por la función. Al insertar quedan vacías.
   - Para TODOS, también el SQL Editor, rechaza dejar un requerimiento cerrado sin radicado de salida y sin nota.
5. **Lo que no cambia.**
   - Políticas, `cerrar_requerimiento` (el cierre con PDF), guardas del 39, 62 y 63, la vista, la copia de seguridad y los datos.
   - La carga del Excel no reabre ni pisa lo cerrado así (`cargar_historico` 58:93-108 solo retira abiertos; `sembrar_desde_historico` 64 solo agrega). Probado.
   - «Reabrir» (63) funciona igual, también con uno cerrado sin radicado. Probado.

## Hallazgo: la regla del cierre del 01 no exigía el radicado

`requerimientos_cierre_ok` (01_schema.sql:112-116) dice:

```
(estado = 'abierto' and orfeo_salida is null and fecha_cierre is null)
or (estado = 'cerrado' and orfeo_salida ~ '^[0-9]{10,20}$' and fecha_cierre is not null)
```

Con `orfeo_salida` nulo, `orfeo_salida ~ …` da NULL, y PostgreSQL acepta un CHECK que da NULL. Por eso la base **nunca rechazó**
un cerrado sin radicado. Lo comprobó la prueba en PGlite: antes de la guarda, un `update` desde el SQL Editor cerró uno sin
radicado y sin nota sin error.

La app nunca lo hizo, porque `cerrar_requerimiento` exige el radicado. Por eso el cierre sin radicado NO necesitó cambiar la
regla: el 70 no lleva «drop» y se puede ejecutar con el conector. Para que el hueco no quede abierto, la guarda del 70 lo
rechaza para todos sin nota.

La lectura previa cuenta `cerrados_sin_radicado`. Si antes del 70 NO es 0, **no ejecutar** y avisar: la guarda rechazaría
cualquier cambio a esos requerimientos hasta que tengan nota.

## Orden de ejecución

1. `control-entes-prueba`: `lectura_previa_70.sql`, con el estado «antes del 70» y `cerrados_sin_radicado` en 0. Luego
   el 70, con sus 6 columnas en true. Luego la lectura otra vez: «con el 70», 5 columnas y los mismos conteos.
2. Producción: igual.
3. Lista real (64 pares al 30-dic-2026; la lista con datos reales NO va al repositorio).
   - Primero `select public.revisar_cierre_orfeo('[…]'::jsonb);` y revisar que todas salgan `lista`.
   - Después `select public.cerrar_con_orfeo('[…]'::jsonb, 'motivo');` en UNA sola llamada.
   - Formato de cada línea: `{"entrada": "<ORFEO>", "salida": "<radicado>"}` o
     `{"entrada": "<ORFEO>", "salida": "SIN_RADICADO", "nota": "Respondido en ORFEO como anexo…"}`.
   - Opcional en cada línea: `"fecha": "AAAA-MM-DD"`, con la fecha de la respuesta en ORFEO. Sin ella queda hoy, y eso
     cambia la oportunidad en los informes.

## En la aplicación y el backend

- **3.0 (solo Super administrador).**
  - Botón «Cerrar con ORFEO» en Requerimientos. Se pega la lista: `ORFEO<TAB>radicado`, `ORFEO<TAB>radicado<TAB>fecha` o
    `ORFEO<TAB>SIN_RADICADO<TAB>nota`. Separadores: tabulador, espacio, «;» o «,». Las líneas con «#» se ignoran.
  - «Revisar» muestra la vista previa en dos tablas: con radicado y sin radicado de salida (con su nota). Después vienen el
    motivo y «Cerrar N requerimientos». Solo se envían las filas válidas.
  - En el detalle de un abierto está «Cerrar con radicado ORFEO (sin PDF)», con una casilla para «sin radicado de salida».
  - El lector está en `frontend/src/dominio/cierre-orfeo.ts` y la ventana en `features/requerimientos/CerrarConOrfeo.tsx`.
- **Backend.**
  - Rutas `POST /api/v1/requerimientos/cierre-orfeo/revision` (lectura) y `POST /api/v1/requerimientos/cierre-orfeo`
    (escritura), solo para admin.
  - Con el grupo `requerimientos` en `solo_lectura`, cerrar va directo a Supabase. Con `completo` (así está el servidor
    real desde el 28-dic-2026) la revisión y el cierre pasan por el backend. Si el backend falla o todavía no tiene estas
    rutas (404 de ruta inexistente), la 3.0 apaga el grupo en esa pestaña, avisa y vuelve sola a Supabase
    (`frontend/src/datos/api/cliente.ts` `clasificar`, `combinar.ts`).
  - Orden al instalar (validador del PR #288): 70 en prueba → 70 en producción → Manual Deploy de `control-entes-backend`
    con este código → publicar la 3.0. Si la 3.0 sale antes que el backend, funciona, pero apaga el grupo
    `requerimientos` en la pestaña de quien use «Cerrar con ORFEO».

## Ejecución (Claude, 30-dic-2026, con el conector de Supabase; autorización permanente para scripts validados)

Antes de cada paso se comprobó con `list_projects` que el conector solo ve `control-entes` y `control-entes-prueba`.
Se ejecutó el cuerpo del script (líneas 63 a 469 de main 944ec57; sin el encabezado de comentarios). Las huellas
`md5(prosrc)` de las tres funciones en la base son IGUALES a las del archivo:
`cerrar_con_orfeo` d02d815276630be18b51853fb1e959a0, `req_cierre_orfeo_guard` 075118a9a3f19ae53a833701a1056cf7,
`revisar_cierre_orfeo` 3b8f23df9e52ed91d9ffbdabdabfc337.

- **Modo sin usuario (antes «por verificar»):** el conector llega como `postgres` con `current_setting('role')` = `none`
  y `auth.uid()` nulo, en prueba y en producción. El modo sin usuario funciona.
- **control-entes-prueba.** Lectura previa: «antes del 70», guardas del 39, auditoría y regla única en true,
  0 columnas, 6 requerimientos (1 abierto, 5 cerrados), 0 cerrados sin PDF, 0 cerrados sin radicado, auditoría 1819,
  0 eslabones rotos. El 70 → 6/6 true. Ensayo dentro de un bloque abortado a propósito (no quedó nada):
  motivo corto rechazado; SIN_RADICADO sin nota → `nota_faltante`; radicado «ABC» → `salida_mal_escrita`; cierre
  directo sin radicado ni nota → la guarda lo rechaza; cierre SIN_RADICADO con nota → 1 cerrado, orfeo_salida nulo,
  `cierre_orfeo_por_email` «sistema»; repetirlo → `ya_cerrado`; auditoría +1, 1 evento script-70, 0 eslabones rotos.
  Después: 6 requerimientos, 1 abierto, 0 cerrados con ORFEO, auditoría 1819, 0 eventos, 0 eslabones rotos.
- **Producción.** Lectura previa: «antes del 70», guardas en true, 170 requerimientos (170 abiertos), 0 cerrados,
  0 sin radicado, auditoría 616, 0 eslabones rotos. El 70 → 6/6 true. Después: los mismos conteos (no cambió datos).
- **Lista real (fuera del repositorio, `datos_privados/`):** 68 líneas (64 con radicado + 4 respondidas como anexo).
  En la revisión, cada línea llevó la fecha de la respuesta que muestra ORFEO (el archivo de la lista no trae la
  fecha de las 64 con radicado). La revisión dio 66 «lista» y 2 `fecha_invalida` (fecha
  de la respuesta anterior a la fecha de recibo de la app):
  - una se dejó por fuera: el documento de ORFEO se llama «primer requerimiento» y es anterior a la entrada, así
    que puede no ser la respuesta. Queda para que la revise Erika;
  - la otra es un «Oficio de respuesta» fechado dos días antes del recibo; ORFEO anota que se archivó «Tramitado y
    enviado por correo» dos días después del recibo, y se cerró con esa fecha.
- **Cierre:** `cerrar_con_orfeo` con 67 líneas en una sola llamada → 67 cerrados, 4 sin radicado de salida. Después:
  170 requerimientos, 103 abiertos (2024: 19, 2025: 48, 2026: 36), 67 cerrados con ORFEO, 4 sin radicado y los 4 con
  nota, auditoría 683 (+67, como «sistema»), 0 eslabones rotos, 1 evento script-70.
- Volver atrás un cierre: «Reabrir» (63) en la 3.0 con motivo, uno por uno.

## Por verificar

- En Supabase real: el modo sin usuario desde el SQL Editor (con el conector ya se comprobó el 30-dic-2026, sección
  «Ejecución»).
- Un mismo radicado de respuesta que contesta dos entradas lo bloquea la regla única `requerimientos_orfeo_unq` (01:109): una
  de las dos se cierra con otro radicado o como `SIN_RADICADO` con nota.
- El caso real de Bienestar Social con Bienes y Servicios (dos filas con el mismo ORFEO de entrada): sale `ambiguo` si las dos
  están abiertas.
- Corregir de raíz la regla `requerimientos_cierre_ok` (`orfeo_salida is not null and …`) exige un script aparte con «drop
  constraint», que se pega en el SQL Editor. La guarda del 70 ya cubre el caso mientras tanto.

## Huellas y pruebas (implementador, 30-dic-2026)

- md5 de los archivos tal como están en Git (saltos LF, sin BOM): `70_cerrar_con_radicado_orfeo.sql` b85830c4a7336efe316c701ff6e208c1
  (validador del PR #288: solo cambió el comentario «Hasta 500 líneas» → «Hasta 200», como hace el código; antes 3b6e76ad4a90a353adf14baba7c36d90),
  `consultas/lectura_previa_70.sql` aab0b347ef153083f9d75a35bfdf941d, `consultas/deshacer_70.sql` e171806b2984670e84cf18889a73cd91.
  Si un editor guarda el archivo con CRLF o BOM, la huella cambia: compárela sin ellos.
- `tests/cerrar-con-orfeo-70.test.mjs`: 277 verificaciones en PGlite (257 del implementador + 20 del validador, VALIDACION_PR_288.md). Con `CE_PROBAR_COMO=antes` falla, como debe.
- Mutaciones del script (programa del implementador, fuera del repositorio): 22 de 23 detectadas. La que no se detecta (no
  revisar «salida repetida» en las líneas SIN_RADICADO) es equivalente: esas líneas nunca entran en la lista de salidas.
- Validado por otro agente (VALIDACION_PR_288.md) y ejecutado el 30-dic-2026 en prueba y producción (sección «Ejecución»).
- Tope por llamado: 200 líneas (en la base, la 3.0 y el backend). Con 200, el cuerpo más grande de estas rutas (unos
  293 KB, solo ASCII) queda por debajo del de `PUT /api/v1/planes/{plan_id}`, y el tope de 2 MiB del backend lo cubre
  aunque todo el texto lleve tildes (DISENO_BACKEND §22.2). La lista real tiene 68 líneas.
