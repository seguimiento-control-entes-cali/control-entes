# Validación de B-37 (módulos `sistema` y `cuentas`, reenvío a las funciones del servidor)

Validador: agente aparte (no escribió el código). Fecha: 7-dic-2026 (noche). Rama validada: `feat/backend-b37` en el
commit `71bcf32` (PR #124, borrador). Correcciones en la rama `validar/b37` (PR #127, borrador, hacia `feat/backend-b37`).

## Veredicto: APROBADO con correcciones

El diseño de seguridad es correcto y las protecciones están cubiertas por pruebas que fallan al quitarlas, salvo una
(redirecciones) cuya prueba no detectaba nada; se corrigió. La batería de GitHub del PR #124 estaba en ROJO por una
variable sin documentar; se corrigió. Las correcciones deben unirse a `feat/backend-b37` antes de unir el PR #124.

## 1. Correcciones (rama `validar/b37`)

| Commit | Qué | Prueba que falla sin la corrección |
|---|---|---|
| `0133819` | `CE_FUNCIONES_MODO` documentada en `backend/.env.example`. En GitHub, `calidad (UTC)` y `calidad (America/Bogota)` del commit 71bcf32 fallaban: `FAILED tests/unit/test_config.py::test_env_example_menciona_todas_las_variables_y_funciona - AssertionError: CE_FUNCIONES_MODO no está en .env.example` (`1 failed, 2453 passed, 6 skipped, 9 xfailed`); `backend-puerta` en failure. | Con el `.env.example` de 71bcf32: `1 failed, 34 passed`; con la corrección: `35 passed`. |
| `a8496f4` | `test_con_servidor_local_no_sigue_redirecciones` en `tests/unit/test_funciones_supabase.py` (B-37) **y** en `tests/unit/test_almacen_supabase.py` (B-34, ya en main, mismo defecto): la redirección apuntaba a un puerto cerrado (`127.0.0.1:9`) y, con 307, urllib no sigue un POST de todos modos; seguir la redirección daba el mismo 503 / `AlmacenNoDisponible`. Ahora apunta al MISMO servidor con 301/302/303/307/308 y se exige una sola ruta recibida. | Mutación `build_opener()` (sin `_SinRedireccion`, `core/almacen_supabase.py:155`): antes `234 passed` (NO detectada, tanto en funciones como en almacén: `64 passed`); ahora `6 failed, 4 passed` (301/302/303 en los dos archivos; 307/308 urllib no los sigue para POST). |
| `a8496f4` | Integración nueva `test_guardar_una_cuenta_ya_activa_y_desactivarla_por_la_base`: lo que el PATCH sí debe poder hacer con el script 48 instalado (true→true cambiando dependencia, true→false) y que reactivar por PATCH da 422 antes de llegar a la base. | Prueba de compatibilidad (pasa con y sin el 48; ver §3). |

## 2. Seguridad (revisión del código, con fuente)

1. **Cabeceras desde cero**: `FuncionesSupabase.invocar` arma solo `Content-Type`, `apikey` (clave publicable) y
   `Authorization: Bearer <token verificado>` (`core/funciones_supabase.py:166-170`). Ningún camino recibe cabeceras
   del cliente: las rutas pasan solo el usuario (`core/funciones.py:58-60`) y un cuerpo armado por el backend
   (`modules/cuentas/infraestructura/gestion_cuentas.py:37-45`, `modules/sistema/infraestructura/servidor.py:54-66`).
   Nunca `service_role`, `RESUMEN_CLAVE` ni `x-cron-clave` (búsqueda en el código: solo aparecen en comentarios).
2. **SSRF**: la dirección sale solo de `CE_SUPABASE_URL` + `/functions/v1` (`funciones_supabase.py:155-158`), validada
   con `_URL_BASE` (`:67-69`, https o http solo para localhost); el nombre de la función se limita a
   `FUNCIONES_PERMITIDAS` (`core/funciones.py:37-39`, comprobado en `funciones_supabase.py:161`). El nombre de la copia
   para el enlace se limita a `respaldo_[A-Za-z0-9._-]{0,100}.json.gz` (`modules/sistema/dominio/modelos.py:57`,
   `aplicacion/casos.py:76-77`).
3. **Redirecciones**: `_SinRedireccion` (`core/almacen_supabase.py:136-148`) devuelve `None`; la 3xx llega como
   respuesta y se traduce a 503 (`funciones_supabase.py:139`). Prueba corregida (§1).
4. **Token fuera de registros y errores**: los `registrar(...)` del adaptador solo llevan función, estado y motivo
   (`funciones_supabase.py:89`, `:127`, `:137`, `:177`; `motivo=str(exc)[:40]` es el nombre del tipo de error,
   `almacen_supabase.py:169`); `UsuarioFunciones.token` con `repr=False` (`core/funciones.py:55`). Pruebas
   `test_el_token_y_la_clave_temporal_nunca_van_al_registro` y `test_el_token_no_aparece_en_ningun_repr`.
5. **Apagado por defecto**: `funciones_modo="apagado"` (`core/config.py`, diff de B-37) → `FuncionesNoConectadas` (503,
   `core/funciones.py:69-73`); en modo `supabase` sin URL o clave, `Config.desde_entorno` no arranca y `crear_app`
   tampoco (`main.py`, `_funciones_de_config`).
6. **Solo admin**: las 4 rutas de `cuentas` y las de copias, resumen, avisos y eventos usan `acceso_roles(Rol.ADMIN)`
   (`modules/cuentas/api/rutas.py:97,116,133,150`; `modules/sistema/api/rutas.py`). La función vuelve a exigir admin
   activo con `aal2` (`supabase/functions/gestion-cuentas/index.ts:61-68`, `respaldo/index.ts:76-84`).
7. **Entrada cerrada**: `AccionEntrada` con `extra="forbid"` (`cuentas/api/rutas.py:56`); la acción la pone el backend
   y se quita de los datos (`gestion_cuentas.py:312`). Revisé los 7 llamados de la 3.0 (`PantallaCuentas.tsx:81-87`,
   `:179-184`, `:455-460`, `:570-575`, `:589-594`, `:608-613`, `:626`, `:637-642`; `cuentas.ts:123`): solo usan
   `id`, `correo`, `nombre`, `rol`, `dependencia`, todos admitidos. `clave_temporal` responde con
   `Cache-Control: no-store` (`rutas.py:136`).
8. **Topes**: 30/60/30/120 s (`funciones_supabase.py:55-61`) y 1 MiB (`:61`); límite por usuario 60 s copia y 30 s
   resumen (`sistema/api/rutas.py:58-59`).

**Diferencias declaradas con la 3.0** (`docs/backend/B37_SISTEMA_CUENTAS.md` §5): (1) mostrar el texto de error de la
función en vez de «Edge Function returned a non-2xx status code»: ACEPTABLE (los textos los escribe la función para la
persona, `responder({ error })`, y se cortan a 500 caracteres, `funciones_supabase.py:84`); (2) no copiar la regla
`/not found|404/` de la 3.0 (`frontend/src/datos/supabase/index.ts:975-977`), que tapa «La cuenta no existe.»:
ACEPTABLE y mejor; el caso «no desplegada» se sigue avisando cuando la pasarela responde 404 sin `{error}` (`:205-207`;
la forma real de esa respuesta: por verificar en B-43).

**El ajuste 403 → 404 de la prueba de integración** (commit 71bcf32): es CORRECTO y SEGURO. Solo afecta al
repositorio llamado SIN la ruta (defensa en profundidad); por la API un no-admin recibe 403 antes de tocar la base
(prueba `for clave in NO_ADMIN … == 403`, `tests/integracion/test_sistema_cuentas_api.py`). `select … for update`
exige también la política de UPDATE: con `profiles_upd` solo para admin (`01_schema.sql:350-351`) la fila no se ve y
el repositorio responde «La cuenta no existe.» sin cambiar nada (la prueba lo comprueba leyendo el rol después). La
3.0 en ese caso no da error (`index.ts:1009-1011`: un update sin filas no falla en PostgREST); el backend falla
cerrado. Sin riesgo.

## 3. Script 48 (PR #123) y el backend

- El 48 (`origin/fix/activar-solo-por-funcion-48`, `supabase/48_activar_solo_por_funcion.sql`) rechaza con 42501 el
  paso a activo salvo `service_role`/`postgres`/`supabase_admin`/superusuario. El backend escribe `profiles` como
  `authenticated` y NUNCA llega a intentar ese paso: `revisar_cambio` lo rechaza antes con 422
  (`modules/cuentas/dominio/modelos.py:81-82`), dentro de la misma transacción con la fila bloqueada
  (`infraestructura/repositorio_bd.py:77-90`). La acción «activar» va por `gestion-cuentas` (`rutas.py:107-121`),
  que escribe con la llave de servicio (lo dice el 48, líneas 18-20 del encabezado).
- Si el disparador llegara a saltar (no debería), el 42501 se traduce a 403 con el texto genérico «Tu rol no tiene
  permiso para esta operación» (`modules/cuentas/infraestructura/repositorio_bd.py:50-51`), no a 500. Observación menor: se pierde el texto propio
  del 48; no se cambió porque el backend ya da su 422 antes.
- **Probado**: la integración de B-37 con el 48 añadido al final del `00` de la rama (temporal, el `00` se restauró;
  `git status` limpio): `19 passed in 66.18s`. Sin el 48: `19 passed in 68.51s`. Las 19 incluyen la prueba nueva del §1.
- **Hallazgo para el PR #123**: el encabezado del 48 dice «El backend solo LEE profiles» (línea 36). Con B-37 ya no es
  cierto (el PATCH de cuentas escribe rol, dependencia y activo como `authenticated`); conviene corregir ese texto al
  unir. No cambia el comportamiento.

## 4. Mutaciones (con el candado; `scratchpad/vb37_mut.sh`, sobre `tests/unit/test_funciones_supabase.py`,
`tests/unit/test_sistema_cuentas.py`, `tests/contrato/test_contratos_sistema_cuentas.py` y `tests/permisos`)

| Mutación | Resultado |
|---|---|
| M1 cuentas sin chequeo de admin (`acceso_cualquier_rol`) | DETECTADA: 8 FAILED (roles no admin, matriz endpoint×rol) |
| M2 se manda una cabecera extra `x-cron-clave` | DETECTADA: 8 FAILED (paridad byte a byte con la 3.0) |
| M3 seguir redirecciones | NO DETECTADA en 71bcf32 (`234 passed`) → corregida en `a8496f4` (§1) |
| M4 sin la barrera de activar | DETECTADA: `1 failed, 233 passed` |
| M5 llamar sin token o sin rol | DETECTADA: `2 failed, 232 passed` |
| M6 `/acciones` admite campos extra | DETECTADA: `1 failed, 233 passed` |
| M7 clave temporal sin `no-store` | DETECTADA: `1 failed, 233 passed` |
| M8 el admin puede quitarse el rol | DETECTADA: `1 failed, 233 passed` |
| M9 nombre de función libre | DETECTADA: `1 failed, 233 passed` |

Cada archivo se restauró después de cada mutación (el guion lo copia y lo devuelve; `git status` al final solo mostró
la prueba nueva de integración).

## 5. Herramientas (local, con el candado, sobre 71bcf32 + la prueba nueva)

- `uv run mypy`: `Success: no issues found in 196 source files`.
- `uv run lint-imports`: `Contracts: 4 kept, 0 broken.`
- `uv run python -m control_entes.herramientas.openapi --revisar`: `openapi.json está al día.`
- `uv run python -m control_entes.herramientas.esquema_conocido --revisar`: `core/esquema_conocido.py está al día con supabase/huella_esquema.json.`
- `uv run ruff check` / `ruff format --check`: la primera corrida marcó `E501` en MI prueba nueva (no en el código de
  B-37); corregido con `ruff format` antes del commit; después: `All checks passed!` y `197 files already formatted`.
- `uv run pytest` completo con PostgreSQL portátil (`CE_PG_ADMIN_URL`, `CE_EXIGIR_BD=1`):
  `2405 passed, 9 xfailed in 1717.79s (0:28:37)` (con el `.env.example` corregido; antes de la corrección de
  redirecciones).
- GitHub, commit 71bcf32 (PR #124): `calidad (UTC)` failure, `calidad (America/Bogota)` failure (la misma prueba del
  `.env.example`), `backend-puerta` failure, `contenedor` y `publicar` skipped, `pruebas`, `frontend (UTC)`,
  `frontend (America/Bogota)` y `cambios` success. En la corrida de GitHub los pasos de `openapi --revisar` posteriores
  a pytest no corrieron por la falla; se corrieron en local (arriba). Resultado de GitHub con las correcciones (PR #127, commit 0bd3afd): `calidad (UTC)`, `calidad (America/Bogota)`,
  `backend-puerta`, `contenedor`, `cambios`, `pruebas`, `frontend (UTC)` y `frontend (America/Bogota)` success; `publicar` skipped.

## 6. Por verificar

1. Resultado de GitHub del PR #124 cuando reciba las correcciones (las del #127 ya están en verde).
2. Todo lo de `B37_SISTEMA_CUENTAS.md` §7 en `control-entes-prueba` (B-43): forma real del 404 de la pasarela, tiempos
   reales de las funciones, `metadata.size` del listado, las cuatro funciones con un admin real con `aal2`.
3. Que la integración siga en verde cuando el 48 entre al `00` de `main` (probado aquí añadiéndolo a mano).
4. Texto del encabezado del 48 sobre el backend (§3), a corregir en el PR #123.
