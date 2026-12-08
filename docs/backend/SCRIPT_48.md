# Script 48 · Activar una cuenta solo por la función gestion-cuentas (observación O1)

Fecha: 7-dic-2026. Rama `fix/activar-solo-por-funcion-48`. Estado: implementado y probado en PGlite; **sin validar** por
otro agente y **sin ejecutar** en Supabase (ni prueba ni producción).

## Problema (O1, `docs/backend/VALIDACION_PR_113.md` §3)

`profiles_upd` (`supabase/01_schema.sql:350-351`) y `grant select, update on public.profiles … to authenticated`
(`01_schema.sql:379`) dejan al Super administrador escribir `activo = true` por la API, sin pasar por la acción `activar`
de `supabase/functions/gestion-cuentas/index.ts` (que antes llama a `asegurar`, `index.ts:309`).

## Diseño

- Disparador nuevo `trg_profiles_activar_guard`, BEFORE INSERT OR UPDATE por fila en `public.profiles`, con la función
  `public.profiles_activar_guard()` (NO security definer, `search_path = ''`).
- Solo actúa en el **paso a activo**: UPDATE con `old.activo` distinto de true y `new.activo = true`, o INSERT con
  `activo = true`.
- Deja pasar si `current_user` es `service_role` (gestion-cuentas, `index.ts:57-59`), `postgres` o `supabase_admin`, o si
  el rol actual es superusuario (instalación propia; la base de prueba del backend usa `postgres`,
  `.github/workflows/backend.yml:67`). Si no, error 42501 «Una cuenta inactiva solo se activa con «Activar» en Gestión de
  cuentas».
- Por qué `current_user` y no `auth.uid() is null` (el patrón de 39, 40 y 44): aquí hay que negar a `authenticated` aunque
  traiga usuario y dejar pasar a `service_role`, que no trae usuario.
- La función pierde EXECUTE para PUBLIC, anon y authenticated (como las funciones de disparador del 45).

## Qué sigue igual

- La 3.0 «Otras cuentas» guarda rol y dependencia con `activo = false` cuando hay que activar y luego llama a la
  función (`frontend/src/dominio/cuentas.ts:115-123`); desactivar escribe `activo = false` directo
  (`frontend/src/datos/supabase/index.ts:1009-1012`): permitido. Guardar una cuenta ya activa con `activo = true` tampoco
  es un paso a activo: permitido. **No hubo que cambiar el frontend.**
- La 2.6.2 activaba directo (`src/js/04-capa-de-datos.js:579-580`) pero está retirada (`src/index.html:5-23`).
- `handle_new_user` crea inactivo (45). El backend solo lee `profiles` (`backend/src/control_entes/core/perfiles_bd.py:27`,
  `modules/identidad/infraestructura/repositorio_bd.py:22`, `modules/actividad/infraestructura/repositorio_bd.py:38`); sus
  pruebas preparan las cuentas como `postgres` (`backend/tests/integracion/preparar_bd.py:100-106`).
- Restaurar una copia (`session_replication_role = replica`) no dispara el disparador.

## Archivos

- `supabase/48_activar_solo_por_funcion.sql` (huella de la función `11637ffcf7aa5e165626beb03545aa98`).
- `supabase/consultas/lectura_previa_48.sql`, `supabase/consultas/deshacer_48.sql` (desactiva el disparador; sin la
  palabra que rechaza el conector).
- `tests/activar-solo-por-funcion-48.test.mjs` (registrada en `tests/ejecutar-pruebas.cjs`).
- `supabase/00_instalar_todo.sql` y `supabase/huella_esquema.json` regenerados; `supabase/README.md`.

## Por verificar en Supabase real

1. Que PostgREST atienda la llave de `SUPABASE_SERVICE_ROLE_KEY` de las Edge Functions con `current_user = service_role`
   (documentado así por PostgREST para el rol del token; no comprobado en este proyecto). Con las llaves nuevas
   `sb_secret_…`: por verificar.
2. Que `postgres` del SQL Editor pueda tomar el rol `authenticated` (lectura previa (8)); si no, la autoprueba del 48 avisa
   con un NOTICE y esa parte queda cubierta solo por PGlite.
3. Que ninguna función security definer distinta de `handle_new_user` escriba `profiles` (lectura previa (7)).
4. En la app: activar una cuenta preparada desde «Otras cuentas» y desde Gestión de cuentas, y desactivarla.

## Observación encontrada (no corregida aquí)

`gestion-cuentas` no revisa el error de varias escrituras en `profiles` (`index.ts:215`, `:241`, `:306`, `:312`): si
alguna fallara, la función respondería como si hubiera funcionado. Con el 48 no deberían fallar (corren como
`service_role`), pero conviene revisar el error en cada una.

## Ejecución (Claude, 7-dic-2026 en la noche; autorización permanente de Erika para scripts validados)

Script de `origin/main` 0151090 (PR #123). El archivo tiene md5 fb74078c4472696585044ddaed4bbce4 y ninguna orden
«drop». Se ejecutó el bloque `begin … commit` sin los comentarios de cabecera y después la verificación.

| | control-entes-prueba | Producción (PostgreSQL 17.11) |
|---|---|---|
| Lectura previa | guarda «no existe»; solo `trg_audit_profiles`; la única security definer que escribe `profiles` es `handle_new_user`; `postgres` puede tomar el rol `authenticated` | igual; 32 perfiles (4 activos), auditoría con 513 filas y 0 eslabones rotos |
| Ejecución | sin error; la autoprueba no dejó tabla temporal | sin error |
| Verificación | 6/6 true | 6/6 true (la verificación compara con la huella 11637ffc… de la función, escrita en el script) |
| Después | 1 perfil, auditoría con 50 filas | 32 perfiles (4 activos), auditoría con 513 filas y 0 eslabones rotos, 204 requerimientos, 3 planes |

**Compatibilidad con la 3.0:** al activar una cuenta inactiva, `guardarOtraCuenta` escribe `activo = false` directo en
`profiles` y la activa por la acción «activar» de `gestion-cuentas` (`frontend/src/dominio/cuentas.ts:115-120`). La 2.x
está retirada.

**Por verificar en la app con un caso real:**
- «Activar» en Gestión de cuentas y en «Otras cuentas».
- Que un intento directo por la API con la sesión del administrador responda 42501.
