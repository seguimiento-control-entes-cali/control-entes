# Script 71 · «Conectar con ORFEO»

Pedido de Erika (30-dic-2026): un botón «Conectar con ORFEO» en el Centro de mando. Solo lo tienen la Super
administradora y Control Interno. Además, Control Interno también puede usar «Cerrar con ORFEO» (script 70).

Archivos (md5 al abrir el PR):

| Archivo | md5 |
|---|---|
| `supabase/71_conectar_con_orfeo.sql` | `6967fe7ce585a2eb4013191d1998c3ed` |
| `supabase/consultas/lectura_previa_71.sql` | `bba7753b7b420946fdc795f7523e4d66` |
| `supabase/consultas/deshacer_71.sql` | `adc72b9e52f66fc129e194733892246a` |

Estado: **sin ejecutar** en `control-entes-prueba` y en producción.

## 1. Cómo funciona

La aplicación **no** entra a ORFEO. No guarda contraseñas de ORFEO y el servidor no abre ninguna conexión hacia ORFEO.
La revisión la hace el asistente en el equipo de la administradora, con su cuenta de ORFEO abierta en Chrome. Mientras
DATIC no autorice una consulta de solo lectura a ORFEO (`docs/datic/SOLICITUD_CONSULTA_ORFEO.md`), es la única
forma de hacerlo sin guardar contraseñas en el servidor.

1. **Pedir.** La persona pulsa «Conectar con ORFEO» en el Centro de mando. La 3.0 llama a
   `solicitar_revision_orfeo()` (71:139-169), directo a Supabase o por el backend con
   `POST /api/v1/requerimientos/orfeo/solicitudes`. La función:
   - deja una fila «pendiente» en `orfeo_solicitudes`, con quién la pidió, su correo, su rol y la hora;
   - si ya hay una en cola o en curso, la devuelve y no crea otra, porque el índice único
     `orfeo_solicitudes_una_activa` (71:115) lo impide aunque se intente por SQL.
2. **Tomar.** El asistente ejecuta `select public.tomar_solicitud_orfeo();` (71:172-191) sin usuario, desde el
   conector de Supabase o el SQL Editor. La solicitud pasa a «en curso» y se le pone la hora de inicio.
3. **Revisar y cerrar.** El asistente busca en ORFEO, en Chrome y con la sesión de la administradora, la respuesta de
   los requerimientos abiertos. Los que ya tienen radicado de respuesta los cierra con `cerrar_con_orfeo(lineas, motivo)`
   del 70, sin usuario. Cada cierre queda en la auditoría como «sistema», con su motivo.
4. **Terminar.** El asistente ejecuta `select public.terminar_solicitud_orfeo(id, revisados, cerrados, nota);`
   (71:194-235):
   - con `'terminada'`, exige las cifras y que `cerrados ≤ revisados`;
   - con `'fallida'`, exige una nota de al menos 10 caracteres que diga por qué.
5. **Ver.** La tarjeta lee la última fila (política `orfeo_solicitudes_leer`, 71:122) y muestra:
   - «En cola»;
   - «Revisando»;
   - «Listo: N revisados, N cerrados»;
   - «No se pudo: nota».

   También muestra la fecha y quién la pidió. Mientras la solicitud está activa, vuelve a mirar cada minuto.

**Límite honesto:** si el equipo de la administradora está apagado, o no hay una sesión del asistente abierta con
Chrome y el conector, la solicitud queda «En cola» hasta la próxima sesión. La revisión periódica cada 5 días es una
tarea programada de la sesión de Claude, no de la aplicación.

## 2. Quién puede qué (lo decide la base, no la pantalla)

| Acción | Quién | Dónde lo exige la base |
|---|---|---|
| Pedir (`solicitar_revision_orfeo`) | Super administrador con su código (aal2, `current_rol`, script 27) y Control Interno | 71:150 |
| Leer la cola | Los mismos dos roles | Política 71:122; `select` para authenticated, nada más (71:126-127) |
| Tomar y terminar | Solo sin usuario (`auth.uid()` nulo y rol distinto de authenticated/anon), y solo `service_role` tiene el permiso | 71:190-191 y 71:234-235, más la barrera interna de cada función |
| Escribir la tabla a mano desde la app | Nadie: no hay `insert`, `update` ni `delete` para authenticated | 71:126 |
| «Cerrar con ORFEO» (`revisar_cierre_orfeo` y `cerrar_con_orfeo`) | Super administrador con su código, Control Interno y sin usuario. Lo demás del 70 no cambia: motivo, validaciones, todo o nada y auditoría | 71:270 y 71:443 |

Las dos funciones del 70 se reemplazan con una guarda de huella. Solo se reemplazan si son exactamente la versión del
70 o la del 71 (md5 del cuerpo sin comentarios ni espacios):

| Función | Huella del 70 | Huella del 71 |
|---|---|---|
| `revisar_cierre_orfeo` | `154e18e4…` | `ec69f07f…` |
| `cerrar_con_orfeo` | `2fcd185e…` | `be155f4b…` |

Si se vuelve a ejecutar el 70, Control Interno pierde el cierre: hay que ejecutar el 71 después.

## 3. Copia de seguridad

`orfeo_solicitudes` **sí** va en la copia diaria: toda tabla de la base va en la copia (AD-43; lo exigen
`tests/respaldo.test.cjs` y `tests/copia-descargas-56.test.mjs`). El 71 hace lo mismo que el 60 con `pm_motivos` y el 66
con `req_avisos` (parte E, sección 7b del script):

- reemplaza `respaldo_lote` solo si es la del 66 (huella `d9db29a9…`) o ya la del 71 (`251c35d9024b088c0a177980db190210`),
  con `orfeo_solicitudes` en su lista; mismos permisos (solo `service_role`);
- si es otra, no la toca: la columna `copia_con_solicitudes` de la verificación sale en false y basta repetir el 71;
- `supabase/functions/respaldo/index.ts` ya incluye la tabla. Después del 71 hay que volver a desplegar la función
  `respaldo` (primero en prueba). Si la función se despliega antes del 71, la copia sale con el aviso «Copia SIN
  orfeo_solicitudes». Si el 71 va antes que la función, la copia sigue saliendo sin la tabla y sin aviso hasta desplegarla.
- Cada solicitud y su resultado quedan además en `audit_log` (disparador `trg_audit_orfeo_solicitudes`).

## 4. Orden de ejecución

1. Antes: el 70 instalado (lo está en prueba y en producción desde el 30-dic-2026, `SCRIPT_70.md`).
2. `control-entes-prueba`:
   1. Ejecutar `lectura_previa_71`: debe decir «antes del 71».
   2. Ejecutar el 71: las 9 columnas deben salir en true.
   3. Ejecutar `lectura_previa_71` otra vez: debe decir «con el 71» y la copia «la del 71», con los mismos conteos.
   4. Desplegar la función `respaldo` de main (guardando antes la versión actual) y comprobar que sin sesión responde
      401 y que una copia manual cuenta `orfeo_solicitudes`.
   5. Hacer un ensayo dentro de una transacción deshecha: pedir como Control Interno ficticio, tomar, terminar y cerrar
      un ficticio.
3. Producción: los mismos pasos, también la función `respaldo`. Sin «drop» ni «truncate»: va con el conector.
4. Backend real: Manual Deploy, ANTES de publicar la 3.0. Sin él, las rutas nuevas de la solicitud dan 404 y la 3.0
   vuelve sola a Supabase en esa pestaña; pero «Cerrar con ORFEO» de Control Interno NO vuelve a Supabase: el backend
   viejo lo rechaza con 403 (la ruta existe y era solo de admin) y la 3.0 muestra ese error
   (frontend/src/datos/api/cliente.ts:3-4, :123-125). Validación del PR #290.
5. Publicar la 3.0.

Si la 3.0 se publica antes del 71, el botón y la tarjeta muestran «Falta ejecutar en Supabase el script
supabase/71_conectar_con_orfeo.sql».

## 5. Volver atrás

`consultas/deshacer_71.sql` pide el «sí» de Erika:
- quita a authenticated el permiso de pedir;
- conserva la tabla y su historia.

Para que «Cerrar con ORFEO» vuelva a ser solo del Super administrador, se ejecuta de nuevo el 70.

## 6. Pruebas

- `tests/conectar-con-orfeo-71.test.mjs`, con PGlite, en dos bases: como producción (sin el 24) y el 00 completo.
  Resultado: 163 verificaciones (155 del implementador + 8 del validador: el 70 repetido después del 71). Con `CE_PROBAR_COMO=antes`, la prueba falla.
- Pruebas de la 3.0: `frontend/src/app/ConectarOrfeo.test.tsx` y `frontend/src/app/Requerimientos.test.tsx`.
- Backend: matriz de permisos (`tests/permisos/matriz_esperada.py`), contrato OpenAPI, topes de cuerpo y conteo de
  errores (95 operaciones con sesión).
