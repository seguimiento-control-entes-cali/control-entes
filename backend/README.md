# Backend · Control de Entes

API (FastAPI, Python 3.12) del backend. **Construido y probado con datos ficticios** (la validación de B-22c por
otro agente sigue marcada pendiente en el plan): 11 módulos; 80 rutas y 98 operaciones en `openapi.json` (ver `docs/backend/PLAN_CONSTRUCCION.md` (repositorio privado control-entes-documentos)).
Todo lo que habla con Supabase viene apagado por defecto. La conexión a la base se probó contra `control-entes-prueba`
(flujo «Backend · prueba real») y corre en preproducción; el ingreso, los archivos y las
funciones del Supabase real, por verificar. La 3.0 en
uso lo usa por grupos (bloque E; hoy solo el grupo «lectura») y, si falla, vuelve sola a Supabase.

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
| `src/control_entes/main.py` | `crear_app` (monta los routers y no arranca si una ruta no declara su acceso), `GET /salud` y `app_desde_entorno` (lee las variables `CE_*`) |
| `src/control_entes/core/` | `config` y `auth_config` (las 32 variables `CE_*`), `errores` y `errores_bd` (RFC 9457), `registro` (JSON + id de petición), `permisos` (niega por defecto), `sesion` y `supabase_auth` (verificación del token por JWKS, apagada por defecto), `bd` (pool asyncpg con el rol `ce_app`), `contexto_bd` (**la única puerta** para actuar como un usuario: transacción explícita, claims locales, `set local role authenticated`), `transacciones`, `perfiles_bd`, `sql_permitido`, `esquema_conocido`, `limite_frecuencia`, `almacen` y `almacen_supabase` (Storage, `CE_ALMACEN_MODO`), `funciones` y `funciones_supabase` (Edge Functions, `CE_FUNCIONES_MODO`) |
| `src/control_entes/shared/` | `enmascarado` (enmascarado en el servidor, B-38) y `errores` |
| `src/control_entes/herramientas/` | `openapi` (regenera o revisa `openapi.json`) y `esquema_conocido` |
| `src/control_entes/modules/` | 11 módulos: `identidad`, `auditoria`, `catalogos`, `directorio`, `actividad`, `cruces`, `historico`, `requerimientos`, `sistema`, `cuentas` y `planes`; cada uno con las capas `api` (rutas y esquemas), `aplicacion` (casos de uso), `dominio` e `infraestructura` |
| `tests/` | `unit/` (incluye los candados de código `test_candados_sql.py` y `test_candados_codigo.py`), `contrato/`, `permisos/`, `integracion/` (PostgreSQL real) y `prueba_real/` (solo lectura contra `control-entes-prueba`, solo con el flujo manual `backend-prueba-real.yml`). La prueba de carga está en `carga/` |
| `openapi.json` | contrato versionado; una prueba falla si no coincide con la app |
| `Dockerfile` | imagen (usuario no root); se construye en GitHub Actions |
| `.env.example` | solo nombres de variables, sin secretos |

Instalación en el servidor: [`docs/backend/INSTALACION_SERVIDOR.md`](../docs/backend/INSTALACION_SERVIDOR.md).

## Reglas

- Cada ruta declara su acceso (`acceso_publico`, `acceso_sesion`, `acceso_cualquier_rol`, `acceso_roles`); sin
  declaración responde 403 y la aplicación no arranca.
- Nada de claves secretas (`service_role`, `sb_secret_…`) ni datos reales; el backend las rechaza al arrancar.
- Solo `core/contexto_bd.py` puede cambiar de rol o fijar claims; las consultas llevan sus valores por parámetros (`$1`, `$2`...). Un candado de pruebas lo vigila.
- Todavía sin conexión real a Supabase ni a producción: `CE_BD_URL` vacía y `CE_AUTH_MODO`, `CE_ALMACEN_MODO` y `CE_FUNCIONES_MODO` apagados por defecto (bloque D, con aprobación de Erika). El rol `ce_app` lo crea `supabase/37_rol_aplicacion.sql` (sin contraseña: se fija aparte); ejecutado en `control-entes-prueba` el 7-dic-2026, no en producción.
