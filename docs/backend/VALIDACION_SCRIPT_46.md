# Validación del script 46 (soportes por dependencia, hallazgo S-1) · PR #111

Validador independiente (no lo implementó), 7-dic-2026. Rama `fix/soportes-por-dependencia-46`, base 424a49f.
No se tocó Supabase (ni prueba ni producción): todo en PGlite con datos inventados.

## Veredicto

**APROBADO CON OBSERVACIONES.** La política cierra S-1 para las lecturas por la API (listar y leer un objeto concreto)
y no rompe ninguna lectura legítima del código del repositorio. Se corrigieron 2 defectos pequeños (sección 6). Quedan
2 puntos **por verificar en `control-entes-prueba` antes de producción** (sección 7, bloqueante el V-1) y un riesgo
residual de gravedad media con arreglo propuesto (sección 5).

## 1. Qué cambia (leído en el script)

- `46:81-91`: `alter policy soportes_read` (mismo nombre): rol activo **y** (admin, o requerimiento visible con
  `soporte_path = objects.name`, o avance visible con `soporte_path = objects.name`, o `owner = auth.uid()`).
- `46:94-95`: índices parciales `idx_req_soporte_path` e `idx_pm_av_soporte_path` (`create index if not exists`).
- `46:45-78`: guarda (política existe, SELECT/permisiva/authenticated, condición = la del 01 o la del 46 normalizada,
  columnas presentes, `storage.objects.owner` uuid). `46:102-122`: autoprueba como `authenticated` sin rol (se deshace).
- Una sola transacción: `begin` `46:42`, `commit` `46:124`. Verificación de solo lectura `46:129-146` (5 columnas).
- Reversa `consultas/deshacer_46.sql` con guarda (acepta 01 o 46); lectura previa `consultas/lectura_previa_46.sql`.

## 2. ¿Se rompe algo legítimo? (todos los lugares que leen o listan «soportes»)

Búsqueda: `grep -rn "soportes\b|createSignedUrl|.download(|.list(|soporte_path" src/js frontend/src supabase/functions scripts backend/src`.

| Lugar                                                                   | Operación                                                                                                                      | ¿Pasa con el 46?                                                                                                                                |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| 3.0 `frontend/src/datos/supabase/index.ts:1064` (`urlSoporte`)          | createSignedUrl del `soporte_path` de un requerimiento que la persona ve (`PantallaRequerimientos.tsx:108,120`)                | Sí: cláusula (b); el registro es visible por `req_read` (`01:354-357`)                                                                          |
| 3.0 `index.ts:850` (inventario, `ArchivosRespaldo.tsx:28,79`)           | download de cada `soporte_path` leído de `requerimientos`/`pm_avances` con la sesión (`index.ts:804-827`)                      | Sí: solo pide rutas de filas que ya ve, (b)/(c)                                                                                                 |
| 3.0 `index.ts:1040-1050` (cerrar) y `:660-678` (reportar avance)        | upload y luego RPC                                                                                                             | Subir no cambia (`soportes_ins`, `01:395-396`). Si Storage pide leer la fila recién subida, la cubre (d) **solo si `owner` se llena** (ver V-1) |
| 2.6.2 `src/js/04-capa-de-datos.js:624`                                  | createSignedUrl de `r.soporte_path` (`07-vistas-operacion.js:150`) y de `v.soporte_path` (`19-planes-de-mejoramiento.js:1714`) | Sí (b)/(c). La 2.x además está retirada (redirige a /v3/, CLAUDE.md)                                                                            |
| 2.6.2 `src/js/19-planes-norma-y-memoria.js:1147-1180`                   | inventario y download                                                                                                          | Igual que la 3.0                                                                                                                                |
| `.list('')` en `08-vistas…:815` e `index.ts:908`                        | depósito **respaldos**, no soportes                                                                                            | No aplica                                                                                                                                       |
| `supabase/functions/respaldo/index.ts:65-67,127-129`                    | clave de servicio                                                                                                              | service_role salta la RLS: no cambia                                                                                                            |
| `scripts/copia-externa.mjs:20,88`                                       | clave de servicio                                                                                                              | No cambia                                                                                                                                       |
| `backend/src/control_entes/core/almacen.py:1-20`                        | solo simula «plantillas»; el adaptador real (B-34) no existe                                                                   | No aplica hoy. B-34 deberá usar el token del usuario: heredará esta política                                                                    |
| Otras funciones (`avisos-planes`, `gestion-cuentas`, `resumen-semanal`) | no tocan «soportes» (grep sin coincidencias)                                                                                   | No aplica                                                                                                                                       |

Formato de rutas: la app arma la ruta UNA vez y la usa igual para subir y para `p_path`
(`04-capa-de-datos.js:398-409`; `19-planes-de-mejoramiento.js:840-853`; `index.ts:662-676`, `:1039-1049`;
`requerimientos.ts:208-215`). Las funciones la guardan tal cual (`soporte_path = p_path`, `36:94`, `39:211`; insert de
avances `40:370`). Sin barra inicial, sin cambio de mayúsculas. Ninguna otra columna apunta a «soportes» (grep de
`soporte_path` en `supabase/*.sql`: solo `requerimientos` `01:101` y `pm_avances` `13:94`). La demo guarda `file.name`
(`04-capa-de-datos.js:386`, `19-planes…:824`) pero no usa Storage.

Roles: Alcalde y Control Interno ven todos los registros (`req_read`, `pm_av_read` `13:218-221`) y por eso todos los
soportes registrados; **ya no ven los huérfanos** (subidos y no registrados): solo admin y quien los subió. Secretario y
enlace: los de su dependencia. Cambio de conducta esperado y deseable. Un PDF queda huérfano también si se borra su
registro (p. ej. un plan eliminado): entonces solo lo ve el admin. Lo cuantifica la lectura previa (4).

## 3. ¿Sigue abierto S-1 por otro camino?

- Otras políticas SELECT/ALL de `storage.objects`: `respaldos_leer` (17:22), `archivo_leer` (20:163),
  `archivo_leer_dep` (29:131), `plantillas_leer` (30:25): todas empiezan por `bucket_id = '<otro>'`. La verificación
  `46:137-142` y la lectura previa (columna `limita_a_su_deposito`) lo comprueban; en PGlite `otrasLimitadas: true`.
- `owner` falsificable: no hay política UPDATE en «soportes» (prueba: update devuelve 0 filas) y la columna la llena
  Storage con el token; el esquema `storage` no se expone por la API de datos — **por verificar** en el proyecto real
  (consulta P-6 abajo).
- Listar con prefijo: Storage lista con funciones del esquema `storage` (`search`, `list_objects_with_delimiter`…) y,
  en versiones recientes, una tabla `storage.prefixes`. Si alguna función fuera `security definer` o `prefixes` no
  tuviera RLS, podría revelar **nombres** (no contenido). **Por verificar** (consulta P-5).
- URL firmada ya emitida: vale 300 s para quien tenga el enlace (`index.ts:1064`). Inherente a Storage; no cambia.
- Riesgo residual de `p_path` ajeno: **confirmado** (sección 5).

## 4. Rendimiento

`explain` en PGlite como enlace (listar «soportes»): `Seq Scan on objects` con `SubPlan` →
`Index Scan using idx_req_soporte_path` e `Index Scan using idx_pm_av_soporte_path` (`Index Cond: soporte_path =
objects.name`). Los índices parciales se usan. En Supabase, `storage.objects` tiene su índice por depósito y nombre
(por verificar con P-4). Observación menor: `current_rol()` se evalúa por fila (función `stable security definer`,
`27:28-29`); con `(select public.current_rol())` se calcularía una vez por consulta. No se cambia: es el patrón de
todo el repositorio, la app no lista «soportes» (solo pide un objeto por vez) y cambiarlo exigiría tocar guarda,
verificación y reversa.

## 5. Riesgo residual declarado: `p_path` ajeno (gravedad MEDIA)

Reproducido en PGlite (script en la carpeta temporal del validador, `exp46.mjs`):

```
E4 enlace A ve el PDF de B antes:                          [{"n":0}]
E5 enlace A cierra SU requerimiento con p_path = PDF de B:  [ok, soporte_path = 2026/R-B_1.pdf]
E6 enlace A ve el PDF de B después:                         [{"n":1}]
```

`cerrar_requerimiento` y `pm_reportar_avance` aceptan cualquier ruta. Quien conozca la ruta exacta de un PDF ajeno
(no puede listarla tras el 46; incluye la hora en milisegundos) puede «colgarlo» de un registro suyo y leerlo, y deja
ese registro con un soporte equivocado. **Arreglo propuesto (script nuevo, p. ej. 47):** en ambas funciones (son
security definer), si `p_path` no es nulo exigir

1. que exista `storage.objects` con `bucket_id = 'soportes' and name = p_path and owner = auth.uid()`;
2. que ninguna otra fila de `requerimientos` ni `pm_avances` tenga ya ese `soporte_path`;
3. el formato esperado: `^<vigencia>/[A-Za-z0-9._-]+_[0-9]+\.pdf$` (requerimiento) y
   `^pm/<plan_id>/<accion_id>_[0-9]+\.pdf$` (avance).
   Antes, comprobar en el proyecto real que el dueño de esas funciones puede leer `storage.objects` (P-6:
   `rolbypassrls` de `postgres`): **por verificar**. Con guarda de huellas como el 44, prueba que falle sin el arreglo y
   validación aparte.

## 6. Defectos encontrados y corregidos en esta validación

1. **(Media, bloqueaba la ejecución por el conector)** `46:39` decía «No usa \`drop\`» y `deshacer_46.sql:6`
   «quitarlos exigiría \`drop\`». El conector de Supabase rechaza toda orden que contenga esa palabra (CLAUDE.md,
   regla de Supabase 6; el 44 tiene 0 apariciones, `VALIDACION_SCRIPT_44.md:27`). Reescritos sin la palabra; la prueba
   ahora lo exige para el 46, la reversa y la lectura previa (3 verificaciones nuevas).
2. **(Baja, hueco de la prueba)** La mutación «quitar `current_rol() is not null`» no la detectaba la batería (solo
   fallaba después, en la guarda al repetir). Se agregó el caso «cuenta inactiva no lee el PDF que ella misma subió»
   (+ un control). Ahora la mutación falla en la batería.
3. `00_instalar_todo.sql` regenerado (`node scripts/generar-instalador.mjs` → «✓ … 6085 líneas»).

## 7. Por verificar en el proyecto real (antes de producción)

- **V-1 (bloqueante):** que Storage llene `storage.objects.owner` al subir. En PGlite, un `insert … returning` sin
  `owner` como enlace da `new row violates row-level security policy` (E2), y con `owner` funciona (E1). Si la API de
  Storage lee la fila recién creada y `owner` quedara nulo, **secretario y enlace no podrían subir PDF** (el admin sí,
  por la cláusula (a)). Comprobar con P-3 y con una subida real de un enlace ficticio en la 3.0 contra
  `control-entes-prueba` después de aplicar el 46.
- **V-2:** P-5 y P-6 (funciones de listado, `storage.prefixes`, exposición del esquema y `bypassrls`).

## 8. Comandos y salidas reales

`CE_PGLITE=<…>/frontend`, una prueba a la vez:

| Comando                                                                    | Salida                                                                   |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| `node tests/soportes-por-dependencia-46.test.mjs` (424a49f)                | `OK script 46 …: 105 verificaciones`                                     |
| ídem tras las correcciones                                                 | `OK script 46 …: 114 verificaciones`                                     |
| `CE_PROBAR_COMO=con46 CE_LISTAR_FALLAS=1 …` (base sin 46 leída como con46) | `FALLAS (14)` (la prueba falla sin la corrección)                        |
| `node tests/rls.test.mjs`                                                  | `OK: 173 verificaciones de permisos (RLS)`                               |
| `node tests/rol-nulo-niega.test.mjs`                                       | `130 verificaciones OK`                                                  |
| `node tests/permisos-planes-39-40.test.mjs`                                | `716 verificaciones OK`                                                  |
| `node tests/prorrogas-escalar-44.test.mjs`                                 | `255 verificaciones OK`                                                  |
| `node tests/instalador.test.cjs` (antes y después de regenerar el 00)      | `OK: 53 verificaciones del instalador completo`                          |
| `cd frontend && npm run bd:huella:revisar`                                 | `Huella del esquema al día con los scripts.`                             |
| `cd frontend && npm run tipos:bd:revisar`                                  | `tipos de la base al día (27 tablas, 3 vistas, 34 funciones)`            |
| `npm run formato:revisar`                                                  | `All matched files use Prettier code style!`                             |
| `npm run lint`                                                             | salida 0                                                                 |
| `npm test`                                                                 | salida 0: «Todas las pruebas pasaron en UTC y America/Bogota.» (46: 114) |

Mutaciones propias (copia del 46 modificada en el cuerpo de la política y con la comparación final neutralizada, para
que la detección venga de la batería; luego `git checkout`/copia de respaldo y `git status` sin el 46 cambiado):

| Mutación                                                            | Primera falla                                                                            |
| ------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| M1 sin `or owner = auth.uid()`                                      | «Enlace de A: lo de A y lo que él subió»                                                 |
| M2 sin la cláusula de `pm_avances`                                  | «Alcalde: … los de todos los registros»                                                  |
| M3 admin → admin/alcalde/control_interno (supervisión ve huérfanos) | «Alcalde: … sin huérfanos»                                                               |
| M4 sin `current_rol() is not null`                                  | antes: solo la guarda al repetir; ahora: «Cuenta inactiva: no lee el PDF que ella subió» |
| M5 `r.soporte_path = objects.name` → `is not null`                  | «Alcalde: … los de todos los registros»                                                  |

## Prueba propuesta en control-entes-prueba

Para el coordinador, DESPUÉS de ejecutar el 46 en `control-entes-prueba`. Todo es de solo lectura o dentro de
`begin … rollback`; no cambia datos. Sustituir `<UID_…>` por ids de cuentas ficticias de la prueba (consulta P-0).

```sql
-- P-0 · cuentas ficticias por rol y dependencia (solo lectura)
select id, email, rol, dependencia_id, activo from public.profiles order by rol, dependencia_id;

-- P-1 · estado de la política (debe decir «dejada por el 46») y otras políticas: correr consultas/lectura_previa_46.sql

-- P-2 · lo que ve cada rol (repetir el bloque con cada <UID>: admin, alcalde, control_interno, secretario y enlace
--        de dos dependencias, y una cuenta inactiva). aal2 simula la sesión con código (current_rol, script 27).
begin;
select set_config('request.jwt.claim.sub', '<UID_ROL>', true),
       set_config('request.jwt.claims', json_build_object('sub', '<UID_ROL>', 'role', 'authenticated', 'aal', 'aal2')::text, true);
set local role authenticated;
select public.current_rol() as rol, public.current_dep() as dep;
select count(*) as objetos_visibles,
       count(*) filter (where exists (select 1 from public.requerimientos r where r.soporte_path = o.name)) as de_req_visibles,
       count(*) filter (where exists (select 1 from public.pm_avances v where v.soporte_path = o.name))     as de_avance_visibles,
       count(*) filter (where o.owner = auth.uid())                                                        as propios
  from storage.objects o where o.bucket_id = 'soportes';
-- Esperado: admin = todos; alcalde y control interno = los registrados; secretario/enlace = solo los de su dependencia
-- (+ los propios); inactivo = 0.
rollback;

-- P-3 · ¿Storage llena owner/owner_id? (V-1) Solo lectura
select count(*) as objetos, count(*) filter (where owner is null) as sin_owner,
       count(*) filter (where owner_id is null) as sin_owner_id,
       count(*) filter (where owner is not null and owner::text is distinct from owner_id) as owner_distinto
  from storage.objects where bucket_id = 'soportes';
-- Y una subida real desde la 3.0 con una cuenta ENLACE ficticia de la prueba (cerrar un requerimiento ficticio con PDF):
-- debe funcionar. Si falla con «row-level security», NO pasar a producción.

-- P-4 · índices de storage.objects (rendimiento)
select indexname, indexdef from pg_indexes where schemaname = 'storage' and tablename = 'objects';

-- P-5 · funciones de listado y tabla de prefijos (V-2)
select p.proname, p.prosecdef as security_definer
  from pg_proc p where p.pronamespace = 'storage'::regnamespace order by 1;
select c.relname, c.relrowsecurity from pg_class c
 where c.relnamespace = 'storage'::regnamespace and c.relkind = 'r' order by 1;
select tablename, policyname, cmd, roles::text, qual from pg_policies where schemaname = 'storage' and tablename <> 'objects';

-- P-6 · el esquema storage no se expone a la API de datos y el dueño de las funciones puede leer storage.objects
select rolname, rolbypassrls from pg_roles where rolname in ('postgres', 'authenticated', 'supabase_storage_admin');
select has_schema_privilege('authenticated', 'storage', 'usage') as authenticated_usa_storage;
-- (los esquemas expuestos se ven en el panel: Settings → API → Exposed schemas; anotar el valor)
```
