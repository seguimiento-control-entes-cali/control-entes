# Validación del PR #285 · «Ya respondidos» en la copia a Control Interno

Validador distinto del implementador (29-dic-2026). Rama `feat/copia-ci-respondidos`, recibida en fcd0bb8 (main 727771d).
Función `supabase/functions/avisos-requerimientos` (index.ts y reglas.js). No se tocó Supabase ni se desplegó nada.

**Veredicto: VALIDADO CON CORRECCIONES** (4 hallazgos corregidos en la misma rama, cada uno con una prueba que falla sin la
corrección). El diseño del implementador es correcto en lo esencial; las correcciones evitan que un respondido se pierda sin
aviso en casos de borde reales.

## 1. Lo que se comprobó en el código (fuentes leídas en esta tarea)

| Punto | Fuente | Resultado |
|---|---|---|
| Columnas de `audit_log`: `id`, `tabla`, `registro_id` (texto), `accion`, `usuario`, `payload` jsonb, `cambios` jsonb, `created_at` timestamptz | `supabase/01_schema.sql:153-164` | Son las que pide la función (index.ts, consulta de `audit_log`) |
| `accion` = `tg_op` ('INSERT'/'UPDATE'/'DELETE'); en DELETE `payload = to_jsonb(old)` (fila completa, con `hist_key`, `vigencia` y `estado`); en UPDATE `cambios = {campo: {de, a}}` | `01_schema.sql:192-207` (el 41 solo pasa payload y cambios por `audit_ocultar_celular`, que toca la clave `telefono`: `41_auditoria_oculta_celular.sql:137-138`) | Coincide con lo que lee `elegirRespondidos` |
| La tabla `requerimientos` está auditada en INSERT, UPDATE y DELETE | `01_schema.sql:228-229` | Sí |
| `created_at` es `clock_timestamp()` tomado al ENTRAR al disparador, ANTES del candado de la cadena | `01_schema.sql:187-189` | Origen de los hallazgos V-2 y V-3 |
| Lectura con service_role: `audit_log` solo revoca a anon y authenticated | `01_schema.sql:371`; ningún otro script revoca a service_role (grep) | Sin bloqueo; la función `respaldo` ya la lee igual (`functions/respaldo/index.ts:50`, `:131`). Permiso real de service_role en producción: por verificar por lectura |
| Columnas del histórico: `oportunidad` con los 6 valores; respondidas = «A tiempo», «Tardía», «Respondida (sin fecha para medir)» | `03_historico.sql:8-31` | `RESPONDIDA_EXCEL` correcto |
| Llave del histórico = `vigencia::text|coalesce(orfeo_entrada,'')|coalesce(radicacion_ente,'')|organismo` | `16_carga_excel.sql:81-82`, `12_operativo_desde_historico.sql:65` | `claveHistorico` igual |
| La carga del Excel BORRA los requerimientos abiertos que el Excel ya no trae abiertos | `16_carga_excel.sql:78-94` (y `58_candado_cargar_historico.sql:101-102`) | Coincide con la regla (b) |
| `estado` solo 'abierto' o 'cerrado'; reabrir (63) pone `estado = 'abierto'` y borra `orfeo_salida` | `01_schema.sql:98`, `63_reabrir_requerimiento.sql:159` | Un reabierto no sale (la fila actual ya no está cerrada) |
| Corregir (62) no cambia `estado` | `62_corregir_requerimiento.sql` (campos corregibles en CLAUDE.md, decisión del 27-dic) | No genera «respondido» |
| `in()` con valores que tienen paréntesis: supabase-js los pone entre comillas | `frontend/node_modules/@supabase/postgrest-js/dist/index.mjs:1490,1714-1720` (versión 2.118.0; la función usa 2.45.4: mismo comportamiento por verificar en esa versión) | «Respondida (sin fecha para medir)» viaja bien |
| Zona horaria: piso por defecto = 00:00 de Colombia (05:00 UTC) del inicio de la ventana | `reglas.js`, `desdeRespondidos` | Correcto |
| Sin respondidos el correo es idéntico al de main 727771d | Comparación propia: `armarCopiaCi` de main y de la rama en 16 casos (con y sin vencidos, con y sin por vencer, con y sin sitio, a dependencias sí/no, Privada, sin dependencia) y `armarCorreo` | 16/16 huellas SHA-256 iguales; `armarCorreo` igual |
| Asuntos ASCII y cortos | prueba del implementador (`tests/avisos-requerimientos.test.cjs`, sección 13) | Sí |

## 2. Hallazgos y correcciones

- **V-1 (media) · El histórico se leía con `range(0, 9999)`.** PostgREST de Supabase devuelve como máximo «Max rows»
  (1000 por defecto) aunque se pidan más, sin error. Con ~1000 casos al año (dato de Erika del 19-dic), una sola vigencia
  puede pasar de 1000 respondidos: los que quedaban después de la fila 1000 no salían y, como el último envío avanzaba, se
  perdían para siempre. Corrección: lectura por páginas de 1000 ordenadas por `id`. Prueba: caso 26 de
  `tests/avisos-requerimientos-funcion.test.mjs` (1501 filas; el simulador ahora corta en 1000 como Supabase).
- **V-2 (media) · El último envío era la hora exacta de la lectura.** `created_at` es la hora del disparador, no la del
  commit: una transacción todavía abierta al leer (p. ej. una carga del Excel) deja filas con `created_at` anterior que no
  se ven, y la ejecución siguiente ya no las buscaba. También influye la diferencia de reloj entre la función y la base.
  Corrección: se lee hasta la hora menos 5 minutos (`reglas.js`, `MARGEN_LECTURA_MS` y `marcaLectura`); lo de los últimos 5
  minutos sale al día siguiente. Prueba: caso 27.
- **V-3 (baja) · Con más de 1000 cambios, la auditoría se ordenaba por `id`.** El `id` sigue el orden del candado y
  `created_at` se toma antes del candado (`01_schema.sql:187-189`), así que no siempre van en el mismo orden; el último envío
  quedaba en el `created_at` de la fila 1000 por `id` y un cierre con `id` mayor y hora menor se perdía. Corrección: orden por
  `created_at` y luego `id`. Prueba: caso 28.
- **V-4 (baja) · El último envío podía retroceder** (dos ejecuciones con menos de 5 minutos, o el primer envío tras instalar
  esta versión cuando el anterior guardó la hora sin margen). Corrección: nunca queda antes del punto desde el que se leyó.
  Prueba: caso 29.
- Prueba nueva en `tests/avisos-requerimientos.test.cjs`: el borrado de un requerimiento que ya estaba **cerrado** no sale
  como respondido aunque el histórico lo tenga respondido (la mutación M15 no la detectaba ninguna prueba).

## 3. Mutaciones propias (15; todas detectadas)

| # | Mutación | Detectada por |
|---|---|---|
| M1 | Histórico sin páginas (`range(0, 9999)`) | función (caso 26) y texto |
| M2 | Sin margen de lectura | función (27) y texto |
| M3 | Auditoría ordenada solo por `id` | función (28) y texto |
| M4 | El último envío puede retroceder | función (29) |
| M5 | Un reabierto cuenta como respondido | reglas |
| M6 | La Privada no se excluye | reglas y función |
| M7 | «Sin respuesta (vencida)» cuenta como respondida | reglas y función |
| M8 | Sin piso del último envío | reglas |
| M9 | Avanza el último envío aunque falle el correo | reglas y función |
| M10 | Sin tope de «hoy» en la ventana | reglas |
| M11 | Avanza aunque falle la lectura de la auditoría | función |
| M12 | Se repite el mismo requerimiento | reglas |
| M13 | Intro distinta sin respondidos | reglas y función |
| M14 | Llave del histórico con «null» en texto | reglas |
| M15 | Borrado sin exigir que estuviera abierto | reglas (prueba nueva de este validador) |

## 4. Ejecuciones (salida real)

- `node tests/avisos-requerimientos.test.cjs` → `OK: 306 verificaciones del aviso de vencimiento de requerimientos`.
- `node tests/avisos-requerimientos-funcion.test.mjs` → `OK: 104 verificaciones de la función avisos-requerimientos ejecutada (simulada)`.
- `prettier --check "src/**/*.{js,css}"` → `All matched files use Prettier code style!` (Prettier 3.3.3 del equipo; GitHub usa 3.10.3).
- lint → `JavaScript extraído en build/lint/app.js` y ESLint sin problemas.
- `npm test` (con main 222622e unida a la rama, sin conflictos) → `Todas las pruebas pasaron en UTC y America/Bogota.`, salida 0,
  0 fallas; 86 líneas «OMITIDA» (43 por zona) por falta de PGlite en el equipo (CE_PGLITE): esas las corre GitHub.

## 5. Observaciones sin corregir (decisiones de diseño, para Erika o el coordinador)

- O-1: solo entran los respondidos con fecha límite en la ventana de vencidos (`desdeVencidosCi(hoy)` .. hoy). Un
  requerimiento que salió en «Vencen en 2 días hábiles» y se respondió antes de vencer NO se informa como respondido.
- O-2: si el correo de Control Interno está vacío, los respondidos de ese día no se guardan para después (no hay a quién
  enviarlos) y el último envío avanza.
- O-3: cuando un envío con respondidos falla, «Último envío» en Configuración sigue mostrando la fecha anterior (el detalle
  sí dice los errores).
- O-4: en la base real falta comprobar por lectura que las filas DELETE de la carga del 29-dic traen `hist_key` y `vigencia`
  en el payload (por el código deben traerlos: `01_schema.sql:193`).

## 6. GitHub y archivos finales

md5 sin CR: `index.ts` 3220f6ccce589d74ec194e7762bc5c4b, `reglas.js` e7ea46fe3613c21f4785267b337f38e6. En 939c993 (primera
corrección) las comprobaciones de GitHub que ya habían terminado estaban en verde (12 «success»; «pruebas» y «contenedor» en
curso). Estado del commit final: en el informe del validador. El PR no se une aquí.
