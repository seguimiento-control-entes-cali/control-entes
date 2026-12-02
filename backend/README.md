# Backend · Control de Entes

API (FastAPI, Python 3.12) del backend. **Bloque A: esqueleto sin base de datos** (ver
[`docs/backend/PLAN_CONSTRUCCION.md`](../docs/backend/PLAN_CONSTRUCCION.md)). No toca Supabase ni la 2.6.2 / 3.0.

## Comandos (desde esta carpeta)

```bash
uv sync --locked                                   # instala las versiones exactas de uv.lock
uv run pytest                                      # pruebas
uv run ruff check && uv run ruff format --check    # lint y formato
uv run mypy                                        # tipos (--strict)
uv run lint-imports                                # reglas de capas
uv run python -m control_entes.herramientas.openapi            # regenera openapi.json
uv run python -m control_entes.herramientas.openapi --revisar  # solo comprueba que está al día
```

Arranque local (con las variables de `.env.example`):

```bash
CE_ENTORNO=desarrollo CE_ORIGENES_PERMITIDOS=http://localhost:5173 \
  uv run uvicorn --factory control_entes.main:app_desde_entorno --port 8000
# http://127.0.0.1:8000/salud   (y /docs solo en desarrollo)
```

## Qué hay

| Carpeta / archivo | Qué es |
|---|---|
| `src/control_entes/main.py` | `crear_app` y `GET /salud` |
| `src/control_entes/core/` | `config` (variables `CE_*`), `errores` (RFC 9457), `registro` (JSON + id de petición), `permisos` (niega por defecto), `sesion` (sesión simulada y rol efectivo) |
| `src/control_entes/modules/` | vacío: aquí irán los módulos (`api`, `aplicacion`, `dominio`, `infraestructura`) |
| `tests/` | `unit/`, `contrato/`, `permisos/` (las carpetas `integracion/` y `carga/` llegan con el bloque B) |
| `openapi.json` | contrato versionado; una prueba falla si no coincide con la app |
| `Dockerfile` | imagen (usuario no root); se construye en GitHub Actions |
| `.env.example` | solo nombres de variables, sin secretos |

Instalación en el servidor: [`docs/backend/INSTALACION_SERVIDOR.md`](../docs/backend/INSTALACION_SERVIDOR.md).

## Reglas

- Cada ruta declara su acceso (`acceso_publico`, `acceso_sesion`, `acceso_cualquier_rol`, `acceso_roles`); sin
  declaración responde 403 y la aplicación no arranca.
- Nada de claves secretas (`service_role`, `sb_secret_…`) ni datos reales; el backend las rechaza al arrancar.
- Todavía sin conexión a ninguna base ni a Supabase (bloque B, con aprobación de Erika).
