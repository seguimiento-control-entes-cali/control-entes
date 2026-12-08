# Validación independiente de RS-1 (PR #147): menos viajes a la base por petición

Validador independiente (seguridad y rendimiento de Python/asyncpg/PostgreSQL), 8-dic-2026. No hizo el trabajo; repitió
todas las pruebas, buscó errores y aplicó 16 mutaciones. Rama `fix/backend-rs1-menos-viajes`, validada desde `fb4c8e6`
(con `origin/main` 9a55415 unido en `78a70ca`). Worktree `pruebas-ramas/val-rs1`. Todo lo que toca PostgreSQL corrió
con el candado de pruebas compartido y PostgreSQL 17 portátil (puerto 54329, `CE_EXIGIR_BD=1`).

## Veredicto

**APROBADO CON CORRECCIONES.** RS-1 no debilita el aislamiento entre usuarios: la identidad se sigue fijando solo
dentro de la transacción y se comprueba antes de cualquier código del llamador y antes de confirmar; la limpieza en
segundo plano es segura por cómo asyncpg 0.32.0 devuelve las conexiones. Se halló y corrigió un defecto (H-1, medio):
una escritura que fallaba respondía al usuario con la transacción todavía abierta (candados de filas y el de AD-35).

## 1. Seguridad: lo comprobado

| Punto | Evidencia | Resultado |
|---|---|---|
| (a) Solo `set local` y `set_config(..., true)` dentro de `BEGIN` explícito | `core/contexto_bd.py:93-97` (`begin` / `begin read only` / `set local role authenticated`), `:104-125` (los tres `set_config(..., true)`); candado de código `tests/unit/test_candados_sql.py` sin cambios en el PR (`git diff origin/main...` vacío para `tests/unit` y `core/sql_permitido.py`) y en verde (2977 pruebas de unit/contrato/permisos) | Cumple |
| (b) El CTE `materialized` obliga el orden; si fallara, niega | `:104-111`. Mutaciones M4 (rol después de fijar → `InsufficientPrivilegeError: permission denied for schema auth`) y M5 (`auth.uid()` leído ANTES de fijar) → la petición se niega y la prueba falla. Observación: con `set_config` (volátil) PostgreSQL nunca reescribe el CTE en línea, así que quitar `materialized` sería una mutación equivalente; la defensa real es que `auth.uid()` se compara en Python (`:377`) | Cumple (falla cerrado) |
| (c) Devolver en segundo plano no entrega la conexión sucia a otra petición | asyncpg 0.32.0 instalado (`.venv/Lib/site-packages/asyncpg/_version.py:17`), `pool.py:223-292`: `PoolConnectionHolder.release` hace `_con._reset()` (ROLLBACK si hay transacción) y `pool._reset` (`core/bd.py` `_al_devolver`: comprobación + `DISCARD ALL`) y SOLO al final `_release()` (`pool.py:349-366`), que hace `_queue.put_nowait`. Si el reset falla: `terminate()` y la excepción. `Pool.release` va en `asyncio.shield` (`:1055`). `Pool.close` espera `wait_until_released` (`:1091`). Mutación M10 (devolver a la cola sin reset) → falla `test_si_el_codigo_deja_estado_de_sesion_dentro_del_contexto_se_descarta_y_se_registra` | Cumple |
| (d) Lectura con COMMIT/ROLLBACK diferido no oculta escrituras ni errores | La lectura abre `begin read only` (`:94`): cualquier escritura (también en funciones `security definer`) falla en el camino con `ReadOnlySQLTransactionError` (M7 → falla `test_solo_lectura_impide_escribir`). La verificación final de identidad sigue en el camino (`:563`). La escritura espera su `COMMIT` (`:566-568`; M8 → falla). **Pero** la escritura que FALLA se deshacía en segundo plano: ver H-1 | Cumple tras H-1 |
| (e) Candados B-22b y lista blanca sin aflojar | Sin cambios en `core/sql_permitido.py` ni `tests/unit/test_candados_sql.py`; las sentencias nuevas son constantes de módulo en `core/contexto_bd.py` (único archivo autorizado) | Cumple |
| (f) Fugas entre usuarios | `test_ronda2_restos_y_cadenas.py` + `test_contexto_bd.py` + `test_viajes_por_peticion.py` + `test_historico_api.py` + `test_validacion_rs1.py`: **174 passed in 633.91s** | Cumple |
| Quitar la 2.ª comprobación tras `DISCARD ALL` | El esquema temporal se mira ahora antes (`:163`, `:423`); M9 (quitar esa comprobación) → falla `test_el_usuario_siguiente_no_ve_los_restos_del_anterior[funcion_temporal]` | Cumple |

### H-1 (MEDIA, corregido): la escritura que fallaba respondía con la transacción abierta

`contexto_de_usuario` mandaba a segundo plano el ROLLBACK de TODA transacción no confirmada (`fb4c8e6`
`core/contexto_bd.py:568-571`, comentario «Escritura que falló: igual, se deshace en segundo plano»). Efecto: el usuario
recibía el 4xx/5xx mientras la transacción seguía abierta con sus candados de filas y, en la carga del histórico, el
candado de aviso `(7270, 1)` de AD-35. Con el bucle de eventos ocupado, un reintento inmediato podía recibir un 409
«carga en curso» falso. `test_ad35_validador_una_carga_que_falla_a_la_mitad_suelta_el_candado`
(`tests/integracion/test_historico_api.py`) mira `pg_locks` justo después del 422 y pasaba solo porque la tarea
alcanzaba a correr antes (dependía del tiempo).

Corrección (`core/contexto_bd.py:569-587`): si la transacción no se confirmó y es de escritura (o lleva candado), se
deshace ANTES de responder (`_deshacer_ahora`; si falla, se registra y la devolución lo reintenta); la devolución se
programa SIEMPRE en un `finally`, también si ese ROLLBACK se cancela. Costo: 1 viaje solo en el camino del error; las
lecturas y las escrituras exitosas no cambian (cifras abajo, iguales).

Prueba nueva `tests/integracion/test_validacion_rs1.py` (retiene la devolución en segundo plano para que el resultado
no dependa del tiempo): **sin la corrección** (contexto_bd de `a64690b^`) → `FAILED
test_una_escritura_que_falla_suelta_sus_candados_antes_de_responder` (línea 65: el candado seguía tomado); **con la
corrección** → pasa. `test_la_lectura_sigue_terminando_en_segundo_plano` asegura que la corrección no le quita a RS-1
su ganancia (la lectura queda `idle in transaction` hasta la devolución).

### H-2 (BAJA, cubierto con prueba): la comparación en Python del perfil no tenía prueba

`leer_perfil_propio` compara la identidad en Python (`:607`). La mutación M11 (quitar esa línea) sobrevivió a 186
pruebas. No era un hueco explotable: la misma consulta filtra el perfil por `pr.id = f.sub::uuid and pr.id = auth.uid()`
(`:123-124`) y la RLS de `profiles`, así que sin coincidencia no hay perfil y se niega (403). Se agregó
`test_el_perfil_se_niega_si_la_base_no_reconoce_al_usuario` (hace que la base «devuelva» otro `uid` y exige
`IdentidadNoVerificada`).

### Observaciones (sin corregir)

- **O-1 conflicto de numeración**: el PR #143 (B-50, `origin/feat/frontend-b50-interruptor`) agrega también un `## 25.`
  en `docs/backend/DISENO_BACKEND.md` (línea 1946 de esa rama). Al unir el segundo de los dos habrá conflicto de texto
  y hay que renumerar uno. ACTUALIZADO: el PR #143 se unió a main (3dc16f8) durante esta validación; al traer main
  a la rama el conflicto se resolvió conservando las DOS secciones (B-50 primero, como en main; RS-1 después), así que
  hoy hay dos `## 25.`: falta renumerar la de RS-1 a §26 (y sus referencias «DISENO_BACKEND §25» en `core/contexto_bd.py`,
  `core/bd.py`, `tests/integracion/test_viajes_por_peticion.py` y este documento). No se renumeró aquí, por encargo.
- **O-2 candado de pruebas no atómico**: `scratchpad/con-candado.sh` comprueba (`while [ -e "$L" ]`) y luego crea el
  archivo: dos esperas pueden entrar a la vez al liberarse. Apoyo fuera del repositorio; se avisa al coordinador.
- **O-3** una petición cancelada a mitad de consulta deja la conexión en cancelación; el ROLLBACK fallará y asyncpg la
  descartará en el reset (registro `conexion_descartada` «contaminada»): seguro, pero el motivo del registro confunde.
  Igual que antes de RS-1 (por lectura del código; no probado).

## 2. Mutaciones (16; cada una sobre la rama con la corrección, restaurada con `git checkout` después)

Conjunto: `test_validacion_rs1`, `test_contexto_bd`, `test_ronda2_restos_y_cadenas`, `test_identidad_api`,
`test_token_a_base`, `test_rls_por_el_backend`, `test_viajes_por_peticion` (con `-x`).

| # | Mutación | Resultado |
|---|---|---|
| M1 | quitar `estado["uid"] != sub` | detectada: `test_si_el_codigo_cambia_el_usuario_dentro_del_contexto_no_se_confirma_nada` |
| M2 | quitar la comparación del rol | **sobrevive (equivalente)**: `ce_app` solo pertenece a `authenticated` (script 37); cualquier otro rol pierde el permiso sobre `auth` y la consulta falla igual (`InsufficientPrivilege` → niega) |
| M3 | `claim.sub` con `set_config(..., false)` (de sesión) | detectada: `test_tras_commit_la_conexion_vuelve_sin_rol_ni_claims` |
| M4 | `set local role` después de fijar | detectada (permission denied for schema auth) |
| M5 | leer `auth.uid()` antes de fijar | detectada (se niega) |
| M6 | no comparar el marcador de transacción | detectada: `test_una_cadena_con_la_identidad_restablecida_tambien_se_detecta[commit and chain]` |
| M7 | `begin` en vez de `begin read only` | detectada: `test_solo_lectura_impide_escribir` |
| M8 | no hacer COMMIT de la escritura | detectada |
| M9 | no mirar el esquema temporal | detectada: `...no_ve_los_restos_del_anterior[funcion_temporal]` |
| M10 | devolver a la cola sin reset | detectada |
| M11 | perfil sin comparación en Python | sobrevivió (186 passed) → prueba nueva (H-2); repetida: detectada, `FAILED test_el_perfil_se_niega_si_la_base_no_reconoce_al_usuario` (1 failed, 3 passed) |
| M12 | perfil de otro usuario en la consulta | detectada: `test_acceso_deja_una_fila_con_el_usuario_real[alcalde]` |
| M13 | sin verificación antes de confirmar | detectada: `test_si_el_codigo_cambia_de_rol_dentro_del_contexto_no_se_confirma_nada` |
| M14 | sin ROLLBACK explícito en `_devolver` | **sobrevive (equivalente)**: asyncpg `Connection._reset` hace ROLLBACK si hay transacción (`connection.py:1565`, `_reset`) |
| M15 | COMMIT de la lectura en el camino | detectada por la prueba nueva de rendimiento |
| M16 | quitar el ROLLBACK en el camino (H-1) | detectada: `test_una_escritura_que_falla_suelta_sus_candados_antes_de_responder` |

## 3. Rendimiento

`test_viajes_por_peticion.py` repetido (con la corrección): `yo: 8 viajes en el camino, 12 en total`;
`acceso: 12 / 19`; `entes: 12 / 20`. Iguales a lo que dice DISENO §25.2.

Latencia simulada (proxy del PR con 10 ms por sentido, pool de 2, mecanismo real de segundo plano, 2 de calentamiento
y 10 medidas; prueba del validador fuera del repositorio):

| Ruta | origin/main 9a55415 | Rama (con corrección) |
|---|---|---|
| `GET /api/v1/identidad/yo` | mediana 588 ms (481-640) | **136 ms** (94-172) |
| `GET /api/v1/catalogos/entes` | mediana 1040 ms (911-1142) | **171 ms** (140-208) |

Ojo: en Windows `asyncio.sleep` usa el reloj de 15,6 ms del bucle, así que los 10 ms simulados no son exactos (por eso
hay mínimos por debajo de 20 ms × viajes); las cifras absolutas difieren de las del implementador, la proporción
(4-6 veces menos) es la que vale.

## 4. Corrección de la prueba del histórico (reloj)

`time.get_clock_info('monotonic')` en este equipo: `GetTickCount64()`, `resolution=0.015625`; `perf_counter`:
`QueryPerformanceCounter()`, `1e-07`. El limitador compara `ahora - ultimo < intervalo` (`core/limite_frecuencia.py:59-62`)
con el reloj inyectable (`:44`); `RegistroDeLimitadores.obtener` usa el nombre del módulo (`:93`), así que el
`monkeypatch` de la prueba (`tests/integracion/test_historico_api.py:116`) sí lo reemplaza. Con intervalo de prueba
0,001 s, dos cargas en el mismo «tic» de 15,6 ms dan 0 → 429. En producción el intervalo es 30 s
(`modules/historico/api/rutas.py:46`): la resolución no importa. Correcta; no esconde un defecto.

## 5. Batería completa (salida real)

- `openapi --revisar`: «openapi.json está al día.»
- `ruff check`: 2 errores E501 en la prueba nueva del validador → corregidos con `ruff format`; luego «All checks passed!»
- `mypy`: «Success: no issues found in 265 source files»
- `lint-imports`: «Contracts: 4 kept, 0 broken.»
- `esquema_conocido --revisar`: «core/esquema_conocido.py está al día con supabase/huella_esquema.json.»
- `pytest tests/unit tests/contrato tests/permisos`: **2977 passed, 4 skipped, 9 xfailed in 363.47s**
- Integración completa (`pytest tests/integracion`, `CE_EXIGIR_BD=1`, rama con la corrección H-1): **847 passed in
  2157.30s (0:35:57)**, 0 fallas (recogida antes de agregar la prueba de H-2).
- `tests/integracion/test_validacion_rs1.py` completo (4 pruebas, con la de H-2): **4 passed in 37.57s**.
- Raíz: `npm run formato:revisar` → «All matched files use Prettier code style!» (salida 0); `npm run lint` → salida 0.
- Nota: `ruff`/`mypy` de la última edición de la prueba nueva se corrieron fuera del candado (no usan la base).
- GitHub Actions sobre el último envío: por verificar (no hay `gh` en este equipo).

## Por verificar

- Comportamiento con el pooler de Supabase en modo transacción (RS-2, B-43): la limpieza fuera de transacción puede ir
  a otra conexión del servidor.
- O-3 (cancelación a mitad de consulta) no se probó.
