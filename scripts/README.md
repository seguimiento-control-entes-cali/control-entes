# scripts/ · herramientas de la 2.6.2 y de operación

| Script | Qué hace |
|---|---|
| `build.mjs` | Une `src/` en un solo `index.html` (variantes institucional, demo y privada); lo usan `npm run build` y `npm test` |
| `servidor.mjs` | Servidor local con recarga (`npm run dev`) |
| `extraer-js.mjs` | Extrae el JavaScript construido para revisarlo con ESLint (`npm run lint`) |
| `publicar-pages.mjs` | Lanza la publicación de `main` en GitHub Pages y comprueba el sitio (única forma autorizada de publicar) |
| `comprobar-backend.mjs` | Antes de publicar: si `configuracion.json` trae `backendUrl`, exige que esté en la lista cerrada `frontend/backends-autorizados.json`, que el servidor responda, que dé permiso (CORS) solo al sitio publicado y que tenga interruptor. Sin `backendUrl` no hace nada. Lo usan `publicar-pages.mjs` y `publicar.yml` |
| `render-al-dia.mjs` | Revisa a diario que los servidores de Render corran el último backend en verde y que su base responda (`.github/workflows/render-al-dia.yml`) |
| `generar-instalador.mjs` | Genera `supabase/00_instalar_todo.sql` |
| `funcion-para-pegar.mjs` | Une una función del servidor con sus archivos para pegarla en el panel de Supabase |
| `restaurar-respaldo.mjs` | Convierte una copia `.json.gz` en un SQL de restauración (ver `docs/RESPALDOS.md`) |
| `restaurar-archivos.mjs` | Restaura los PDF y documentos desde el ZIP de archivos |
| `copia-externa.mjs` | Descarga la copia y los archivos para la copia cifrada semanal (`.github/workflows/copia-externa.yml`) |
| `cifrar-copia.mjs` | Cifra la copia externa (AES-256-GCM, el esquema de la función `respaldo`) y abre tanto las nuevas como las anteriores de `openssl`. La frase va en `RESPALDO_CLAVE_CIFRADO`. Pruebas: `tests/cifrar-copia.test.mjs` |
| `mantener-activo.mjs` | Consulta diaria para que el proyecto gratuito de Supabase no se pause (`.github/workflows/mantener-activo.yml`) |
| `detectar-cambios-backend.mjs` | Dice si una solicitud de cambios o un envío toca `backend/**` (trabajo `cambios` de `.github/workflows/backend.yml`, hallazgo AD-11); ante la duda responde que sí. Pruebas: `tests/detectar-cambios-backend.test.mjs` |
| `trasladar-cuentas/` | Traslado de las cuentas de acceso a otro servidor conservando uuid, contraseñas (bcrypt) y segundo factor: `exportar.sql` (origen, solo lectura), `armar-importar.mjs` + plantilla `importar.sql` (destino, idempotente), `verificar.sql` (origen y destino), `recrear-desde-copia.mjs` (si el origen se perdió: crea las cuentas con su mismo uuid a partir de los perfiles de la copia; la contraseña y el segundo factor se ponen de nuevo) y `esquema_minimo_sin_supabase.sql` (servidor propio). El JSON exportado y el SQL armado son SECRETOS. Procedimiento: `docs/datic/INSTALACION_Y_MIGRACION.md` (repositorio privado control-entes-documentos) §5.2-§5.3. Pruebas: `tests/trasladar-cuentas.test.mjs`, `tests/ensayo-recuperacion.test.mjs` |
| `empaquetar-entrega.mjs` | Arma el paquete de entrega para DATIC en `build/entrega-datic-<fecha>-<commit>/` y su .zip (código, 3.0 construida, base, funciones, backend, documentos, `LEEME_ENTREGA.md` y `MANIFIESTO_SHA256.txt`); se detiene ante cambios sin commit, secretos o archivos que no se pueden entregar. En GitHub: flujo «Paquete de entrega para DATIC». Guía: `docs/datic/GUIA_PAQUETE_ENTREGA.md`. Pruebas: `tests/empaquetar-entrega.test.mjs` |

Los scripts de la 3.0 están en `frontend/scripts/`.
