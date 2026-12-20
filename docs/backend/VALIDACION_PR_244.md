# Validación del PR #244 · recargar no apaga el backend, y el robot acepta el 304 del histórico

Validador: agente distinto del implementador (20-dic-2026). Rama `fix/vuelta-falsa-al-recargar`, commit del implementador
e547bf5; correcciones en 9763e4d. No se ejecutó nada en Supabase ni en Render, ni los flujos `e2e-app-real.yml` y
`backend-carga.yml`.

**Veredicto: APTO CON CORRECCIONES.** Lo que dice resolver queda resuelto y la red de seguridad sigue igual de rápida ante
una caída real. Se corrigieron tres puntos; el más importante ya existía antes del PR.

## 1. Corregido

**V-1 (medio, anterior al PR) · Una respuesta a medias dejaba la pantalla en «Cargando…» sin límite.** El tiempo máximo
cubría hasta las cabeceras. Comprobado con un servidor real que envía `[` y se calla: a los 25 s seguía colgada
(`RESULTADO SIGUE COLGADA 25022 ms`), sin error ni vuelta a Supabase. Ahora el cuerpo se lee por partes con un límite de
15 s **sin recibir nada** (`leerCuerpo`, `frontend/src/datos/api/http.ts`; `TIEMPO_SIN_RECIBIR_MS`, `cliente.ts`):
una lectura vuelve a Supabase, una escritura dice «no se pudo confirmar» y no se repite, y una descarga larga que sigue
llegando no se corta. Pruebas: `frontend/pruebas/respuesta-detenida.test.ts`.

**V-2 (bajo) · Una espera que terminaba borraba un aviso de salida más nuevo.** Si la página avisaba en falso, y antes de
3 s se iba de verdad, el fin de la primera espera anulaba el segundo aviso y podía repetirse la vuelta falsa
(`pagina.ts`). Prueba agregada en `recargar-no-apaga.test.ts`.

**V-3 (bajo) · El robot aceptaba un 304 de la lista completa si la página solo había recibido una vigencia.** La 3.0
recuerda por dirección exacta; el robot ahora también (`tests/e2e/app-real/trafico.mjs`).

## 2. Qué se comprobó

| Pregunta | Resultado |
|---|---|
| Caída real sin aviso de salida | Vuelta inmediata (prueba (c); la mutación «esperar siempre» se detecta) |
| `beforeunload` falso (mailto, descarga) | Una espera de 3 s y la vuelta normal. En Edge, al apagar el servidor simulado: primera pantalla 3.108 ms, las demás 38 a 82 ms |
| Escrituras | Nunca se repiten solas: sin respuesta, con cuerpo detenido o con la página viva tras el aviso, «no se pudo confirmar» |
| Regreso con «atrás» (bfcache) | `pageshow` quita el aviso; lo pendiente termina |
| Temporizadores y oyentes | Tres oyentes por página, puestos una vez (`crearDatos` solo se llama en `arranque.ts:8`); cada temporizador de lectura se limpia (`getTimerCount()` = 0) |
| Cancelaciones propias | El cliente no recibe señales de TanStack Query ni de las pantallas: nada cambia. Salir sigue borrando lo recordado (`historico-condicional.test.ts`) |
| Sin `backendUrl` (la app publicada hoy) | `armarDatos` devuelve el objeto directo antes de crear el vigilante (`datos/index.ts`): ni oyentes ni cambios |
| Robot estricto | 304 en otra ruta, sin lista previa, tras recargar o de otra dirección: falla. Vuelta real, petición directa en curso y proyecto ajeno: se señalan |

## 3. Pruebas ejecutadas

- Cinco archivos de la capa de datos, en UTC y en America/Bogota: `Test Files 5 passed (5)`, `Tests 76 passed (76)`.
- `tests/e2e-con-backend.test.mjs`, en las dos zonas: `435 comprobaciones OK`.
- ESLint de lo tocado sin errores; Prettier y tipos, también en GitHub.
- Humo `humo-backend.mjs` en Edge, con backend y base simulados y sin salida a internet: `salida 0`. Con la espera de
  `pagina.ts` anulada falla como debe: «La página, al recargarse, dio por caído el backend: planes.datos… cuentas.lista…».
  Se usó la imitación de Playwright sobre Edge que preparó el implementador (Playwright no está instalado en el equipo).
- 21 mutaciones propias, las 21 detectadas: 8 de la espera y el interruptor, 7 del cliente (repetir escrituras, quitar el
  límite, ponerlo al total, no soltar la conexión, no limpiar el reloj) y 6 del robot.
- La batería completa y la paridad con el backend real la corre GitHub en el PR.

## 4. Por verificar

- Firefox y Safari: si cortan las peticiones antes de `pagehide` y la página nueva tarda más de 3 s, puede quedar un aviso
  falso (no se pierden datos). Solo se midió Edge.
- La corrida completa del robot contra `control-entes-prueba`: espera a que se reinicie la cuota de Supabase.
- El límite del cuerpo se probó con reloj simulado y con la `Response` de Node; no con un cuelgue en un navegador.
- Las respuestas que la 3.0 no lee (`respuesta: 'nada'`) no pasan por el límite: no hay nada que esperar.
