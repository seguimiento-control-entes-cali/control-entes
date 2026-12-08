# Flujos de GitHub Actions

| Flujo | Cuándo corre | Qué hace |
|---|---|---|
| `pruebas.yml` | Cada envío y PR | Formato, ESLint, `npm test` y construcción de la 2.6.2 |
| `frontend.yml` | Cada envío y PR | Verificaciones de la 3.0 y pruebas de la 2.x en UTC y America/Bogota |
| `backend.yml` | Envío o PR que cambie `backend/**` | Calidad, pruebas y contenedor del backend; publica la imagen solo desde `main` |
| `publicar.yml` | Solo a mano | Publica la 2.6.2, la 3.0 en `/v3/` y la app de prueba en `/prueba/` en GitHub Pages |
| `copia-externa.yml` | Lunes 7:00 a. m. de Colombia y a mano | Copia de datos y archivos, cifrada, como artefacto |
| `mantener-activo.yml` | 8:00 a. m. y 8:00 p. m. de Colombia y a mano | Consulta de solo lectura para que Supabase no se pause |
| `backend-prueba-real.yml` | Solo a mano | Pruebas reales de solo lectura del backend contra `control-entes-prueba` (B-43); secreto `CE_PRUEBA_BD_URL` (guía en `docs/backend/GUIA_PRUEBA_REAL_B41.md`) |

Comprobaciones obligatorias para unir a `main`: `pruebas`, `frontend (UTC)` y `frontend (America/Bogota)`
(consulta del 5-dic-2026 citada en `docs/backend/AUDITORIA_DATIC.md`, hallazgo F-2).
