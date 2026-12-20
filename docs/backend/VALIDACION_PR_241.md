# Validación del PR #241 · robot E2E con el backend propio en el runner («con_backend»)

Validador: agente distinto del implementador (20-dic-2026). Rama `feat/e2e-con-backend`, commit del implementador
b227c72. No se ejecutó nada en Supabase ni en Render y **no se corrió el robot contra la base** (`solo_preparar` = false):
esa corrida la lanza el coordinador.

**Veredicto: VALIDADO CON CORRECCIONES.** El diseño es sólido (una vuelta silenciosa a Supabase hace fallar el caso 9),
pero la revisión del tráfico tenía tres puntos ciegos, la contraseña podía quedar sin ocultar en un caso raro y a la
prueba le faltaban cuatro comprobaciones del flujo. Todo corregido, con pruebas que fallan sin la corrección.

## 1. Hallazgos corregidos

| # | Gravedad | Hallazgo | Corrección |
|---|---|---|---|
| H-1 | Media | `clasificar` descartaba como «no es de datos» toda petición a un servidor distinto del backend y de la base de prueba: una lectura a **producción**, a otro proyecto de Supabase o a Render no se contaba y el caso 9 salía bien. (Las guardas de la construcción ya impedían el caso esperable; faltaba la comprobación en vivo.) | Clase «ajena» para `*.supabase.*` y `*.onrender.com` (`trafico.mjs`, `OTRO_SERVIDOR`); una sola hace fallar el caso 9 |
| H-2 | Media | Solo se anotaban las peticiones **terminadas**: una vuelta a Supabase en curso cuando corre el caso 9 no se veía | `observar` guarda las que están en curso y el caso 9 espera hasta 10 s y cuenta las directas que sigan sin terminar (`porFueraSinTerminar`) |
| H-3 | Baja | Un 403 del backend al **escribir** se aceptaba igual que al leer, y los 403 no decían de qué cuenta eran | Un 403 al escribir es falla; los de lectura salen en el resumen con cuenta y ruta |
| H-4 | Baja | `::add-mask::` con la contraseña sin escapar: GitHub decodifica (según el formato de sus órdenes) `%25`, `%0D` y `%0A` en el texto de la orden, así que una contraseña con `%25` quedaría sin ocultar tal cual | `ordenesOcultar` escapa `%` (`backend-local.mjs`). Que el runner decodifique así: por verificar en la práctica (no se probó con un secreto real) |
| H-5 | Baja | La prueba no notaba: subir toda la carpeta `build` (con el registro del backend) al artefacto, apagar el backend solo si todo sale bien, ni condicionar la limpieza a otros casos | Cuatro comprobaciones nuevas en `tests/e2e-con-backend.test.mjs` |

El humo con navegador real (`humo-backend.mjs`) ensaya ahora H-1 y H-2. La primera vez falló (ejecución 50596534107): el
aviso de una petición recién hecha tarda en llegar del navegador; por eso la revisión da siempre medio segundo antes.

## 2. Preguntas del encargo

- **¿El caso 9 puede salir bien con datos directos?** No por las vías revisadas: Data API, `rpc`, Storage y
  `functions/v1` son «supabase» y cualquier tabla o función desconocida también (`trafico.mjs`, `deSupabase`). Quedan por
  fuera a propósito el ingreso, el perfil propio (`select=*` con `id`, sin `order`:
  `frontend/src/datos/supabase/index.ts:317`), el registro del ingreso (`:462`) y abrir un enlace ya firmado. La lista de
  cuentas usa `select('*').order('email')` (`:1206`) y sí cuenta.
- **¿Se pierden peticiones?** El escucha se instala en el contexto antes de abrir la página (cubre otras pestañas) y el
  service worker está bloqueado (`robot.mjs`, `serviceWorkers: 'block'`). La consulta previa (OPTIONS) no se cuenta; si
  falla, la petición queda con estado 0 y es falla. La 3.0 no usa tiempo real, `sendBeacon` ni workers propios
  (búsqueda en `frontend/src`, sin resultados); si algún día los usa, un WebSocket no se vería aquí.
- **Vueltas:** toda vuelta por fallo escribe en la consola (`combinar.ts:89`) y pide los datos a Supabase; «sin sesión»
  no avisa (`cliente.ts:133`), pero la petición directa la delata.
- **Guardas contra producción:** `revisarConfiguracion` exige la dirección exacta de prueba y un backend en 127.0.0.1;
  `revisarCadenaBd` rechaza producción en mayúsculas, codificada con `%` o en las opciones, y exige `ce_app` de la prueba.
- **Secretos:** la cadena solo llega a dos pasos, no al robot; el backend recibe una lista cerrada de variables. El
  artefacto es solo `build/e2e-resultados`; el registro del backend está en `build/e2e-backend` y no se sube.
  `trafico.json` trae método, ruta sin identificadores ni parámetros, estado, cuenta ficticia, caso y hora. En el
  registro de la ejecución 50595997493 no hay tokens (`eyJ…`) ni cadenas `postgresql://` (búsqueda: 0); esa ejecución no
  recibe los secretos: **repetir la búsqueda en la primera corrida real**.
- **Corrida programada:** sin `inputs`, `CE_E2E_BACKEND_URL` queda vacía, los pasos nuevos se omiten y `VITE_BACKEND_URL`
  vacía equivale a ausente (`frontend/src/config/entorno.ts:32-36`, `:71`). En el robot no se agrega el escucha ni los tres
  casos. La ejecución 50585606510 (sin `con_backend`) mostró los pasos nuevos omitidos. Los casos 1 a 7 sin backend no se
  repitieron con esta rama: **por verificar** en la próxima corrida programada.
- **Limpieza:** va al final, sin requisitos, por la API de Supabase (no necesita el backend) y cada caso atrapa sus
  errores. No corre si el trabajo se corta por tiempo (45 min); la corrida siguiente borra los planes «E2E …»
  (`prepararPlan`) y reactiva la cuenta objetivo. Igual que antes de este PR.
- **Permisos e inyección:** `contents: read`; las dos entradas son booleanas y ninguna se escribe dentro de un `run`.
- **Detector de secretos:** sin cambios en gitleaks ni en las reglas de `empaquetar-entrega.mjs` (solo el texto que
  describe `CE_PRUEBA_BD_URL`); la prueba arma la dirección ficticia por partes.

## 3. Mutaciones propias: 24, todas detectadas al final

Detectadas desde el comienzo por las pruebas del implementador: tabla desconocida sin contar, todo `profiles` como
identidad, `functions/v1` como ingreso, vuelta de la consola sin anotar, estado 0 como cancelada, servidor sin comparar,
`postgres` en vez de `ce_app`, backend con todo el entorno, backend remoto, casilla encendida por defecto, programada con
backend, cadena entregada al robot, escucha después de abrir la página, permiso de escritura y recorrido que acepta otra
clase (15).
Detectadas por las pruebas nuevas: quitar cada corrección de H-1 a H-4 (5), y las cuatro que antes pasaban sin notarse:
otro método sobre un enlace firmado, artefacto con toda la carpeta `build`, apagado sin `always()` y limpieza con
requisitos.

## 4. Salidas

- `node tests/e2e-con-backend.test.mjs`: `416 comprobaciones OK` (antes 374); `e2e-app-real`: `147 comprobaciones OK`
  (su parte de SQL se omite en local sin PGlite; corre en GitHub).
- «Pruebas de la app real», `solo_preparar` + `con_backend`: ejecución 50596868159, éxito
  (commit 3e38ba7): «los 10 módulos leen por el backend», «una petición directa en curso y otra a un proyecto ajeno
  quedan señaladas», «las mismas pantallas siguen por Supabase»; backend real sin base encendido y detenido en 78 ms.
- Batería completa: en GitHub (el equipo tiene poca memoria).

## 4b. Revisión con la función `gestion-cuentas` del PR #240 (main 793019c, unido a esta rama)

- El robot solo usa «activar» y «desactivar». Sus avisos no cambiaron («Cuenta activada…», «Cuenta desactivada: ya no puede
  ingresar.»), y se anotan con su propio nombre: los que pasan a `invitar`, `activar` o `enlace_clave` con
  `detalle.operacion` son `preparar`, `activar_invitar` y `clave_temporal` (`reglas.js`, `ACCION_REGISTRO`).
- Hueco que se cerró: la función responde bien aunque no pueda anotar la acción (agrega «no quedó anotada» al aviso) y el
  robot no lo miraba. Ahora el caso 6 lo exige y lee las dos filas en `cuentas_eventos`. Aplica también sin backend, es
  decir, en la corrida programada (único cambio en los casos de siempre).
- Los avisos de error nuevos («Quedó a medias…», «La cuenta NO quedó activada…») salen como error en la pantalla y
  `esperarAviso` falla con su texto.
- Por verificar en la corrida real: que la función desplegada en prueba (versión 3, dato del coordinador) anote así.

## 5. Por verificar en la corrida real

1. Los casos 1 a 10 contra `control-entes-prueba`: nada de los casos 8 a 10 se ha ejecutado con datos reales de la prueba.
2. Si alguna lectura sale «sin sesión» justo al ingresar, el caso 9 fallará: sería un hallazgo verdadero de la 3.0.
3. Las lecturas con 403 del resumen: confirmar que cada una sea la regla del rol.
4. Que el registro y el artefacto de esa corrida no traigan la cadena, tokens ni contraseñas.
5. Cuánto tarda en detenerse el backend con pestañas conectadas (sin ellas, 127 ms en la ejecución 50595997493).
