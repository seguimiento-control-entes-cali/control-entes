# Validación del PR #288 · Script 70 «Cerrar con ORFEO» (sin PDF)

Validador distinto del implementador, 30-dic-2026. Rama `feat/cerrar-con-radicado-orfeo`, partiendo de 4e470a5, en una
copia de trabajo propia (`pruebas-ramas/validar-288`). No se ejecutó nada en Supabase (ni prueba ni producción), no se
desplegó, no se publicó y no se unió el PR. No se usaron datos reales: todas las pruebas usan radicados inventados.

**Veredicto: APTO PARA UNIR, con correcciones.** Las correcciones son 3: pruebas nuevas para 6 mutaciones que nadie
detectaba, un comentario del script que contradecía al código y el orden de instalación en SCRIPT_70.md. El código SQL
no cambió.

## 1. Huellas

| Archivo | md5 anotado por el implementador | md5 tras la validación (LF, sin BOM) |
|---|---|---|
| `supabase/70_cerrar_con_radicado_orfeo.sql` | 3b6e76ad4a90a353adf14baba7c36d90 (coincidía) | **b85830c4a7336efe316c701ff6e208c1** |
| `supabase/consultas/lectura_previa_70.sql` | aab0b347ef153083f9d75a35bfdf941d (coincide) | aab0b347ef153083f9d75a35bfdf941d (sin cambio) |
| `supabase/consultas/deshacer_70.sql` | e171806b2984670e84cf18889a73cd91 (coincide) | e171806b2984670e84cf18889a73cd91 (sin cambio) |

Los tres archivos de 4e470a5 no tienen BOM (empiezan con `2d 2d 20`) ni CR. No tienen «drop» ni «truncate» (grep sin
resultados). El 70 cambió solo en la línea 24 del comentario («Hasta 500 líneas» → «Hasta 200»), porque el código
(70:201-203) y la 3.0 y el backend (`MAXIMO_LINEAS_ORFEO = 200`) usan 200. `00_instalar_todo.sql` se regeneró con
`node scripts/generar-instalador.mjs` (11783 líneas, solo cambia esa línea).

## 2. Revisión del script (lectura propia)

- **Roles.** `revisar_cierre_orfeo` (70:191-197) y `cerrar_con_orfeo` (70:364-370): con usuario exige
  `current_rol() = 'admin'`. Eso cubre la cuenta activa y el código de verificación (script 27). Control Interno,
  alcalde, secretario, enlace, admin sin código y admin inactivo reciben «Solo el Super administrador…». La prueba lo
  cubre (sección 2). anon recibe «permission denied», porque no tiene EXECUTE (70:344-345, 70:423-424). El script lo
  vuelve a comprobar antes de confirmar (70:435-438).
- **Modo sin usuario.** Se permite si `auth.uid()` es nulo y `current_setting('role')` no es `authenticated` ni `anon`
  (70:192, 70:365). Se revisaron las vías de la API:
  - PostgREST cambia el rol con `set local role`, y el cliente no puede fijar `request.jwt.claims` ni llamar
    `set_config`, porque `pg_catalog` no está expuesto.
  - El backend siempre hace `set local role authenticated` antes de fijar las variables
    (`backend/src/control_entes/core/contexto_bd.py:97`, `:105-106`).
  - `ce_app` sin `set role` no tiene EXECUTE: es miembro de `authenticated` con `inherit=false` (CLAUDE.md, script 37).

  La prueba confirma «Sin sesión» con `authenticated` y sin usuario (8b). Queda **por verificar** en Supabase real que el
  SQL Editor y el conector lleguen con un rol distinto de `authenticated`/`anon` (SCRIPT_70.md ya lo dice). La clave
  `service_role` también entra como «sistema»: es lo que se pidió, y esa clave no está en el navegador.
- **security definer y search_path vacío** en las dos funciones (70:164, 70:349). La guarda no es security definer
  (70:126) y no tiene EXECUTE para `authenticated` (70:151-152). La verificación final comprueba las dos cosas
  (70:452-463).
- **Solo abiertos.** Por id o por ORFEO, un requerimiento que no está «abierto» sale `ya_cerrado` (70:234-236,
  70:265-267). En el cierre se vuelve a mirar con `for update` (70:390-393). Solo se toca `public.requerimientos`.
- **Ambiguo y dos ORFEO en el mismo campo.** Cada número del 2.º campo de `hist_key` se compara por separado
  (70:248-249). Si hay más de un abierto, la línea sale `ambiguo` (70:254-256). Una línea que no está «lista» detiene el
  lote completo (70:378-383), así que es todo o nada.
- **Formato del radicado de respuesta.** El script exige de 10 a 20 dígitos (70:282), no exactamente 18. Es la misma
  regla de la base (`requerimientos_cierre_ok`, 01_schema.sql:112-116) y de `cerrar_requerimiento`. Ver O-2.
- **Motivo y nota.** Se recortan los espacios en blanco Unicode de los lados (la lista del 65; 70:220, 70:352-353):
  - el motivo debe tener de 10 a 1000 caracteres (70:371-376);
  - con SIN_RADICADO, la nota de cada línea es obligatoria, de 10 a 1000 caracteres (70:285-290);
  - un motivo vacío, nulo o hecho solo de espacios se rechaza (prueba, sección 4).
- **Guarda E** (70:129-132): rechaza un cerrado sin radicado de salida y sin nota, también desde el SQL Editor.
  `lectura_previa_70.sql:56` cuenta los casos previos (`cerrados_sin_radicado`), y SCRIPT_70.md pide no ejecutar el 70
  si ese número no es 0.
- **Tope:** 200 líneas (70:201-203).
- **Idempotencia:** la prueba ejecuta el 70 dos veces y compara la verificación.

## 3. Hallazgos y correcciones

| Id | Gravedad | Hallazgo | Corrección |
|---|---|---|---|
| V-1 | Media (prueba) | Mutación V2: contar también los CERRADOS al decidir «ambiguo» (`v_total > 1`) no la detectaba ninguna prueba. En la base real sí pasa: un ORFEO de entrada con una fila ya cerrada y otra abierta (el caso de Bienestar Social y Bienes y Servicios). Con esa mutación, el abierto quedaría «ambiguo» y no se podría cerrar | Prueba nueva (3b): se cierra uno de los dos, y la revisión del mismo ORFEO sale «lista» con el id del que sigue abierto |
| V-2 | Baja (prueba) | Bordes de fecha sin probar: la fecha de respuesta igual a la de recibo y la de mañana (mutaciones V4 y V5) | Prueba nueva (3b): igual al recibo = lista; hoy = lista; mañana = fecha_invalida |
| V-3 | Baja (prueba) | Borde del motivo sin probar: 9 caracteres frente a 10 (mutación V6) | Prueba nueva: 9 no cierra, 10 sí |
| V-4 | Baja (prueba) | Recibo futuro sin fecha de respuesta: la rama que lo impide (70:319-321) no estaba probada (mutación V13). La base no impide que `fecha_radicacion` sea futura, así que la rama sí se puede alcanzar | Prueba nueva con un requerimiento ficticio con recibo dentro de 5 días: sale fecha_invalida, «posterior a hoy» |
| V-5 | Baja (prueba) | No había prueba de que `cierre_orfeo_nota` quedara vacía al insertar (mutación V11), ni de que la guarda proteja `cierre_orfeo_nota` y `cierre_orfeo_motivo` ante un update a mano (mutación V17) | Se amplió el insert de la sección 8 con la nota, y se agregaron dos updates a mano (motivo y nota) que deben rechazarse |
| V-6 | Baja (documento) | El encabezado del 70 decía «Hasta 500 líneas», pero el código usa 200 | Comentario corregido y 00 regenerado. Huella nueva arriba |
| V-7 | Baja (documento) | SCRIPT_70.md decía que con `solo_lectura` el cierre va directo, pero el servidor real tiene `requerimientos:completo` desde el 28-dic. Con la 3.0 publicada antes de desplegar el backend, la ruta nueva da 404, la 3.0 apaga el grupo en esa pestaña y vuelve a Supabase (`frontend/src/datos/api/cliente.ts`: `clasificar` y `RUTA_INEXISTENTE`, :95; `combinar.ts:53-66`) | Se agregó el orden: 70 en prueba → 70 en producción → Manual Deploy del backend → publicar la 3.0 |

Observaciones que no bloquean (sin corregir):

- **O-1.** El ORFEO de entrada no se valida como número. Si alguien pega el texto «sin registrar», ese texto se compara
  con el campo de `hist_key`. Si solo hay un abierto con ese texto, la línea sale «lista». La vista previa muestra
  radicado, ente y asunto antes de cerrar, y solo la Super administradora puede hacerlo, así que el riesgo es bajo.
  Podría exigirse `^[0-9]{10,20}$` (o el formato del radicado de la app) en un cambio aparte.
- **O-2.** El radicado de respuesta acepta de 10 a 20 dígitos, no exactamente 18. Es coherente con la regla de la base
  (01:115) y con el cierre con PDF. Los de ORFEO de 2024-2026 tienen 18, así que pasan.
- **O-3.** Por verificar en Supabase real: el valor de `current_setting('role')` en el SQL Editor y en el conector.
  Si fuera `authenticated`, el modo sin usuario respondería «Sin sesión» sin cambiar nada (falla segura).
- **O-4.** Si la misma entrada se pega dos veces con sus dos números (`n1` y `n2` del mismo campo), las dos líneas
  encuentran el mismo requerimiento y salen «repetido», lo que detiene el lote. Es lo correcto (todo o nada), pero la
  lista debe llevar un solo número por requerimiento.

## 4. Mutaciones propias (copia fuera del repositorio: `scratchpad/val288`)

Cada mutación cambia el 70 en la copia y corre `tests/cerrar-con-orfeo-70.test.mjs` (PGlite 0.5.15, TZ=UTC).

| Mutación | Con la prueba de 4e470a5 | Con la prueba validada |
|---|---|---|
| V1 comparar el campo entero en lugar de cada número | detectada | detectada |
| V2 «ambiguo» cuenta también los cerrados | **no detectada** | detectada |
| V3 la API sin usuario solo rechaza `anon` (no `authenticated`) | detectada | detectada |
| V4 fecha futura permitida hasta mañana | **no detectada** | detectada |
| V5 fecha igual al recibo rechazada | **no detectada** | detectada |
| V6 motivo mínimo 9 | **no detectada** | detectada |
| V7 nota máxima 1001 | detectada | detectada |
| V8 la marca `req.cerrar_orfeo` no se apaga al final | detectada | detectada |
| V9 SIN_RADICADO distingue mayúsculas | detectada | detectada |
| V10 tope 201 | detectada | detectada |
| V11 al insertar no se vacía `cierre_orfeo_nota` | **no detectada** | detectada |
| V12 Control Interno también puede | detectada | detectada |
| V13 sin revisar el recibo futuro cuando no hay fecha | **no detectada** | detectada |
| V14 la guarda E solo con usuario (el SQL Editor quedaría libre) | detectada | detectada |
| V16 sin evento `script-70` en modo sistema | detectada | detectada |
| V17 la guarda no protege `cierre_orfeo_nota` | **no detectada** | detectada |

Resultado: 16 de 16 detectadas con la prueba validada (antes, 9 de 16). Una mutación adicional (V18, `salida_usada`
contando el propio requerimiento) es equivalente: un abierto siempre tiene `orfeo_salida` nulo (01:112-116).

## 5. Comandos y salidas reales (en `pruebas-ramas/validar-288`)

```
md5sum supabase/70_cerrar_con_radicado_orfeo.sql (4e470a5)   → 3b6e76ad4a90a353adf14baba7c36d90
TZ=UTC node tests/cerrar-con-orfeo-70.test.mjs (4e470a5)     → OK script 70: 257 verificaciones
TZ=UTC node tests/cerrar-con-orfeo-70.test.mjs (validado)    → OK script 70: 277 verificaciones
TZ=America/Bogota node tests/cerrar-con-orfeo-70.test.mjs    → OK script 70: 277 verificaciones
CE_PROBAR_COMO=antes node tests/cerrar-con-orfeo-70.test.mjs → exit=1 (falla, como debe)
npm run formato:revisar                                       → All matched files use Prettier code style!
npm run lint                                                  → lint=0
npm test (sin CE_PGLITE)                                      → Todas las pruebas pasaron en UTC y America/Bogota.
                                                                (instalador: OK 79 verificaciones)
frontend: npm run formato:revisar                             → All matched files use Prettier code style!
frontend: npm run lint / npm run tipos                        → lint=0 / tipos=0
frontend: npx vitest run pruebas/cierre-orfeo.test.ts src/app/Requerimientos.test.tsx
                                                              → Test Files 2 passed, Tests 17 passed
backend: uv run ruff check . / ruff format --check .          → All checks passed! / 300 files already formatted
backend: uv run mypy                                          → Success: no issues found in 299 source files
backend: uv run pytest -q tests/unit/test_requerimientos.py tests/contrato tests/permisos
                                                              → 568 passed in 137.56s
```

No se corrieron aquí la batería completa del backend ni la de PGlite de las demás pruebas, para cuidar la memoria del
portátil. Las corre GitHub Actions en el PR.

## 6. Pantalla de la 3.0

- «Cerrar con ORFEO» (lista) y «Cerrar con radicado ORFEO (sin PDF)» (detalle) solo aparecen con `perfil.rol ===
  'admin'` (`PantallaRequerimientos.tsx`, igual que «Corregir» y «Reabrir»). La prueba de `Requerimientos.test.tsx`
  confirma que otros roles no ven ninguno de los dos botones.
- La pantalla usa `Modal`, `btn`, `btn primary`, `field`, `hint`, `err`, `tbl-wrap` y `tbl`, las mismas clases del resto
  de la app. No trae estilos nuevos.
- Un admin sin código de verificación ve el botón, pero la base lo rechaza con un mensaje claro. Así funcionan también
  «Corregir» y «Reabrir».

## 7. SCRIPT_70.md

- El orden es correcto: lectura previa → 70 → lectura en `control-entes-prueba`, luego lo mismo en producción, y
  después la lista real. Se agregó el orden con el backend y la 3.0 (V-7).
- No trae datos reales: solo da formatos, con `<ORFEO>` y `<radicado>` como marcadores. La lista real sigue en
  `datos_privados/` (fuera de Git).
