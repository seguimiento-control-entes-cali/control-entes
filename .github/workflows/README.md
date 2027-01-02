# Flujos de GitHub Actions

| Flujo | Cuándo corre | Qué hace |
|---|---|---|
| `pruebas.yml` | Cada envío y PR | Formato, ESLint, `npm test` y construcción de la 2.6.2 |
| `frontend.yml` | Cada envío y PR | Verificaciones de la 3.0 y pruebas de la 2.x en UTC y America/Bogota |
| `backend.yml` | Envío o PR que cambie `backend/**` | Calidad, pruebas y contenedor del backend; publica la imagen solo desde `main` |
| `publicar.yml` | Solo a mano | Publica la 2.6.2, la 3.0 en `/v3/` y la app de prueba en `/prueba/` en GitHub Pages |
| `copia-externa.yml` | Lunes 7:00 a. m. de Colombia y a mano | Copia de datos y archivos, cifrada con AES-256-GCM (`scripts/cifrar-copia.mjs`), como artefacto |
| `mantener-activo.yml` | 8:00 a. m. y 8:00 p. m. de Colombia y a mano | Consulta de solo lectura para que Supabase no se pause |
| `backend-prueba-real.yml` | Solo a mano | Pruebas reales de solo lectura del backend contra `control-entes-prueba` (B-43); secreto `CE_PRUEBA_BD_URL` (guía en `docs/backend/GUIA_PRUEBA_REAL_B41.md` (repositorio privado control-entes-documentos)) |
| `backend-paridad.yml` | PR que cambie `backend/**`, `frontend/src/datos/**` o el instalador, y a mano | Compara los dos caminos de la 3.0 (directo a Supabase y por el backend) sobre bases desechables del runner (B-51, `docs/backend/B51_PARIDAD.md`); sin secretos; no es obligatoria |
| `e2e-app-real.yml` | A mano (y lunes a viernes 6:30 a. m. de Colombia); **desactivado** desde el 20-dic-2026 por la cuota de Supabase | Robot de la 3.0 real contra `control-entes-prueba` (`docs/backend/PRUEBAS_APP_REAL.md` (repositorio privado control-entes-documentos)) |
| `e2e-app-real-local.yml` | Solo a mano | El mismo robot, sin y con el backend propio, contra una Supabase encendida dentro del runner; sin secretos ni peticiones a los proyectos reales (`docs/backend/E2E_SUPABASE_LOCAL.md`) |
| `ensayo-recuperacion.yml` | Solo a mano | Hace la copia con la función `respaldo` en una Supabase del runner con datos ficticios, borra ese servidor y lo recupera en otro vacío (base, cuentas, datos y archivos), con comprobaciones y tiempos; sin secretos ni peticiones a los proyectos reales (`docs/backend/ENSAYO_RECUPERACION.md`) |
| `secretos.yml` | Cada PR, envío a `main`, lunes 7:00 a. m. de Colombia y a mano | Escáner de secretos gitleaks (binario con SHA-256 fijado) sobre todo el historial; única excepción: la clave publicable `sb_publishable_` (`.gitleaks.toml`) |
| `vulnerabilidades.yml` | Cada PR, envío a `main`, lunes 7:00 a. m. de Colombia y a mano | `npm audit` (raíz y `frontend/`, con dependencias de desarrollo), `pip-audit` del backend (`uv.lock`) y Trivy (repositorio e imagen del backend); fallan con altas o críticas que tengan arreglo (`scripts/revisar-vulnerabilidades.mjs`) |
| `paquete-entrega.yml` | A mano y en los PR que cambian el empaquetador | Corre las pruebas de la raíz y de la 3.0, arma el paquete de entrega para DATIC (`scripts/empaquetar-entrega.mjs`), lo comprueba con `sha256sum -c` y lo deja como artefacto (90 días a mano, 7 en los PR); informa si existe la imagen del backend en ghcr.io. Sin secretos; no es obligatoria |

Comprobaciones obligatorias para unir a `main` (protección de la rama, consultada con la API de GitHub): `pruebas`,
`frontend (UTC)`, `frontend (America/Bogota)` y `backend-puerta`. `backend-puerta` corre siempre y solo exige las pruebas
pesadas del backend cuando el PR toca lo que ellas leen, así un PR sin cambios en el backend no queda bloqueado.
`secretos.yml` y `vulnerabilidades.yml` no son obligatorias por ahora: corren en todos los PR sin filtro de rutas, de
modo que pueden volverse obligatorias más adelante sin dejar PR «pendientes».
