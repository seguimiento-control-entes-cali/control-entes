# Backend · Control de Entes

API (FastAPI, Python 3.12) del backend. **Bloques A y B (parte 1): esqueleto y conexión a una base de PRUEBA con el usuario por transacción** (ver
[`docs/backend/PLAN_CONSTRUCCION.md`](../docs/backend/PLAN_CONSTRUCCION.md)). No toca Supabase ni la 2.6.2 / 3.0.

## Comandos (desde esta carpeta)

```bash
uv sync --locked                                   # instala las versiones exactas de uv.lock
uv run pytest                                      # pruebas (las de integración se omiten sin CE_PG_ADMIN_URL)
uv run ruff check && uv run ruff format --check    # lint y formato
uv run mypy                                        # tipos (--strict)
uv run lint-imports                                # reglas de capas
uv run python -m control_entes.herramientas.openapi            # regenera openapi.json
uv run python -m control_entes.herramientas.openapi --revisar  # solo comprueba que está al día
```

Pruebas de integración (PostgreSQL de PRUEBA, datos ficticios; nunca Supabase ni producción):

```bash
# usuario con permiso de crear bases y roles; cada ejecución crea y borra su propia base ce_prueba_<aleatorio>
CE_PG_ADMIN_URL=postgresql://postgres@127.0.0.1:54329/postgres uv run pytest
# CE_EXIGIR_BD=1 hace que falte la base sea un error y no una omisión (lo pone GitHub Actions)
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
| `src/control_entes/core/` | `config` (variables `CE_*`), `errores` (RFC 9457), `registro` (JSON + id de petición), `permisos` (niega por defecto), `sesion` (sesión simulada y rol efectivo), `bd` (pool asyncpg con el rol `ce_app`) y `contexto_bd` (**la única puerta** para actuar como un usuario: transacción explícita, claims locales, `set local role authenticated`) |
| `src/control_entes/modules/` | vacío: aquí irán los módulos (`api`, `aplicacion`, `dominio`, `infraestructura`) |
| `tests/` | `unit/` (incluye los candados de código `test_candados_sql.py` y `test_candados_codigo.py`), `contrato/`, `permisos/`, `integracion/` (PostgreSQL real; `carga/` llega después) |
| `openapi.json` | contrato versionado; una prueba falla si no coincide con la app |
| `Dockerfile` | imagen (usuario no root); se construye en GitHub Actions |
| `.env.example` | solo nombres de variables, sin secretos |

Instalación en el servidor: [`docs/backend/INSTALACION_SERVIDOR.md`](../docs/backend/INSTALACION_SERVIDOR.md).

## Reglas

- Cada ruta declara su acceso (`acceso_publico`, `acceso_sesion`, `acceso_cualquier_rol`, `acceso_roles`); sin
  declaración responde 403 y la aplicación no arranca.
- Nada de claves secretas (`service_role`, `sb_secret_…`) ni datos reales; el backend las rechaza al arrancar.
- Solo `core/contexto_bd.py` puede cambiar de rol o fijar claims; las consultas llevan sus valores por parámetros (`$1`, `$2`...). Un candado de pruebas lo vigila.
- Todavía sin conexión a Supabase ni a producción (bloque D, con aprobación de Erika). El rol `ce_app` lo crea `supabase/37_rol_aplicacion.sql` (sin contraseña: se fija aparte).
