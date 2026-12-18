# Script 58 · Una sola carga del Excel de control a la vez, también desde la 3.0

Archivo: `supabase/58_candado_cargar_historico.sql`. Lectura previa: `supabase/consultas/lectura_previa_58.sql`.
Reversa: `supabase/consultas/deshacer_58.sql`. Prueba: `tests/candado-historico-58.test.mjs` (PGlite) y
`test_script58_la_carga_directa_como_la_3_0_respeta_el_candado_de_otra_sesion` en
`backend/tests/integracion/test_historico_api.py` (PostgreSQL real, dos sesiones; corre en GitHub).

Estado: validado por otro agente (`docs/backend/VALIDACION_SCRIPT_58.md`) y ejecutado en `control-entes-prueba` y en producción el 18-dic-2026 (`docs/backend/EJECUCION_SCRIPT_58.md`).

## Qué problema resuelve (hallazgo AD-35)

- El backend, antes de llamar a `cargar_historico`, toma el candado de aviso de transacción `(7270, 1)`
  (`CandadoDeAviso.CARGA_HISTORICO`, `backend/src/control_entes/core/contexto_bd.py:130-134`) y responde 409 «Hay otra carga
  del Excel de control en curso; intente de nuevo en unos segundos.» si otra copia lo tiene
  (`backend/src/control_entes/modules/historico/infraestructura/repositorio_bd.py`, `MENSAJE_CARGA_EN_CURSO` y `cargar`).
- La 3.0 llama a la función directamente desde el navegador (`frontend/src/datos/supabase/index.ts:700`,
  `sb.rpc('cargar_historico', …)`), sin pasar por el backend ni por su candado.
- `cargar_historico` (script 16) borra y vuelve a insertar las vigencias (`16_carga_excel.sql:63-76`) y siembra casos abiertos
  (`:106`). Dos cargas a la vez (la 3.0 y el backend, o dos navegadores) podían cruzarse.

## Qué cambia

Solo `public.cargar_historico(jsonb)`: justo después de comprobar que quien carga es el Super administrador, y antes de leer
o borrar nada, hace

```sql
if not pg_catalog.pg_try_advisory_xact_lock(7270, 1) then
  raise exception 'Hay otra carga del Excel de control en curso; intente de nuevo en unos segundos.';
end if;
```

Todo lo demás queda **igual al 16**: firma, cuerpo, `security definer`, `search_path = public`, devuelve `jsonb`, dueño
(`create or replace` lo conserva) y permisos (el mismo `revoke … from public, anon` y `grant execute … to authenticated` del 16;
no toca a `service_role`). No cambia datos, tablas, políticas ni disparadores. Va en el instalador 00.

### Por qué «intentar sin esperar» y no esperar el turno

- Es lo mismo que hace el backend: 409 inmediato, con el mismo mensaje. Las dos puertas se comportan igual.
- `pg_advisory_xact_lock` (con espera) dejaría a la segunda persona esperando sin límite propio y ocupando una conexión
  mientras dura la otra carga; y si al final entra, vuelve a reemplazar la misma vigencia sin que la persona sepa que hubo
  otra carga. Con el rechazo inmediato nadie queda bloqueado y la persona sabe qué pasó y que puede reintentar.
- El candado se suelta solo al terminar la transacción (bien o con error).
- Si la misma sesión ya lo tiene (el backend lo toma antes de llamar a la función), PostgreSQL lo vuelve a conceder: la carga
  por el backend no cambia (probado en PGlite, sección 1b, y por las pruebas AD-35 que ya existen en `test_historico_api.py`).
- La llave de dos enteros `(7270, 1)` no choca con el candado de la auditoría `pg_advisory_xact_lock(727001)` (un entero).

## Protección

- Si `cargar_historico` no es la del 16 ni la del 58, se detiene sin cambiar nada. Huella: md5 del código sin comentarios ni
  espacios (igual que el 56): del 16 `dea00bd67df25a653fbbae23e170b2a0`, del 58 `477f05308727d9840664e2cd1d8ee40e`.
  (md5 del texto completo, el que guarda `supabase/huella_esquema.json`: 16 `ceb9cf70…`, 58 `89517e4e…`.)
- Una sola transacción. Se puede repetir. Sin las palabras que el conector de Supabase rechaza.

## Cómo ejecutarlo (primero en `control-entes-prueba`, luego en producción)

1. `lectura_previa_58.sql`: debe decir `estado_funcion = antes del 58`, `seguridad_definidor = true`,
   `configuracion = {search_path=public}`, `devuelve = jsonb`, `dueno = postgres` y `cargas_en_curso = 0`. Anotar `permisos`.
   Si dice `DESCONOCIDA`, no ejecutar y avisar.
2. `58_candado_cargar_historico.sql`: la verificación final debe dar 5/5 true (`funcion_del_58`, `toma_el_candado`,
   `authenticated_puede`, `anon_no_puede`, `public_no_puede`).
3. `lectura_previa_58.sql` otra vez: `con el 58` y los demás campos (incluido `permisos`) IGUALES a los del paso 1.
4. Por verificar en la app: una carga del Excel de control desde la 3.0 sigue funcionando igual.

Reversa (solo si algo sale mal, con el «sí» de Erika): `deshacer_58.sql` devuelve la función del 16 letra por letra (4/4 true).

## Riesgos

- Bajo. Si una carga se queda colgada con la transacción abierta, las demás reciben el mensaje hasta que termine o se corte
  por el tiempo máximo de la sentencia (lo mismo que ya pasa con el backend).
- Si alguien reemplazara `cargar_historico` con otro script, perdería el candado: la lectura previa lo mostraría como
  `DESCONOCIDA` o `antes del 58`.

## Pruebas (18-dic-2026)

- `tests/candado-historico-58.test.mjs` (PGlite): 37 verificaciones OK en UTC y en America/Bogota (39 con la prueba agregada por el validador). Con
  `CE_PROBAR_COMO=antes` (base sin el 58) FALLA en «durante la carga, la propia transacción tiene el candado (7270, 1) en
  pg_locks» (0 !== 1). PGlite tiene una sola sesión: no puede simular otra sesión con el candado; eso lo cubre la prueba de
  PostgreSQL real.
- PostgreSQL 17.12 portátil (equipo, base temporal con `supabase_simulado.sql` y el 00, ya borrada): con una sesión que tenía
  el candado, la llamada como la 3.0 falló en 32 ms con «Hay otra carga del Excel de control en curso; intente de nuevo en
  unos segundos.» y 0 filas cargadas; al soltarse, la misma llamada cargó (1 fila) y quedaron 0 candados. Sin el 58 (tras
  `deshacer_58`) la misma llamada cargaba aunque la otra sesión tuviera el candado. El 58 se aplicó dos veces (5/5 true) y la
  lectura previa mostró los mismos dueño y permisos antes y después.
