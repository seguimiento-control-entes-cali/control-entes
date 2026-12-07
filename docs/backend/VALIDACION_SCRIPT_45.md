# Validación independiente del script 45 (7-dic-2026)

Validador: agente aparte (no implementó el 45). PR #110, rama `fix/cuentas-nuevas-inactivas-45`, revisada sobre el commit
`b099210`. No se tocó Supabase (ni prueba ni producción): PostgreSQL real con PGlite (`CE_PGLITE` = carpeta `frontend`) y
PostgreSQL 17.12 portátil (127.0.0.1:54329, solo datos ficticios) para las pruebas del backend.

**Veredicto: APROBADO CON OBSERVACIONES.** Se encontró y corrigió un defecto (§2, D-1: GitHub estaba en rojo por las
pruebas del backend). El resto son observaciones que no bloquean (§6).

## 1. Qué cierra el 45

- S-2: `handle_new_user()` crea el perfil con `activo = false` para toda cuenta nueva (`45:113-126`); la versión del 01
  lo dejaba activo con correo @cali.gov.co (`01_schema.sql:66`). Las cuentas inactivas no tienen rol: `current_rol()` y
  `current_dep()` filtran por `activo` (`01_schema.sql:76-84`) y todas las políticas son `to authenticated` y piden rol
  (revisado con grep: ninguna `create policy` de los scripts 01 a 45 queda sin `to authenticated`, tampoco las de
  `storage.objects`, `00_instalar_todo.sql:405-3372`). Solo ve su perfil (`profiles_read`, `01_schema.sql:348-349`).
- Advisors: quita EXECUTE a PUBLIC y anon de las 11 funciones (`45:130-138`); las 5 de disparador también a authenticated;
  las 6 de sesión se conceden explícitamente a authenticated y service_role.

## 2. ¿Se rompe algo legítimo?

- **D-1 (alta para la unión, corregido en `c67fa2a`)**: `backend/tests/integracion/test_rol_aplicacion.py:182-235`
  (pytest contra PostgreSQL real, lo corre GitHub en «calidad») seguía esperando que `ce_app` ejecutara sin cambiar de rol
  las 6 funciones (lista `SECURITY_DEFINER_REVISADAS` y la prueba de `org_oficial`). Con el 45 en el 00 eso ya no pasa.
  En GitHub, sobre `b099210`: `calidad (UTC)`, `calidad (America/Bogota)` y `backend-puerta` = failure (API pública
  check-runs). Local antes de corregir: `3 failed, 48 passed`. Corrección: la lista queda vacía; prueba nueva de que sin
  `set local role authenticated` las 6 dan `permission denied for function …` y de que con authenticated siguen
  funcionando sin usuario (nulo, «Sin permiso», «Tu rol no puede escalar alertas»). Después: `51 passed`; batería
  completa del backend `1873 passed, 9 xfailed in 645.49s`; `ruff check` «All checks passed!», `ruff format --check`
  «121 files already formatted», `mypy` «Success: no issues found in 120 source files».
- Backend en ejecución: actúa con `set local role authenticated` (`backend/src/control_entes/core/contexto_bd.py:84`) y
  `perfiles_bd.py:27` llama a `current_rol()` dentro de ese contexto (`:51`): no le afecta.
- gestion-cuentas: escribe `profiles` con la llave de servicio y pone `activo = true` al invitar
  (`supabase/functions/gestion-cuentas/index.ts:109-111`), al activar (`:152`, `:241`) y al cambiar correo (`:179`);
  preparar deja `false` (`:136-138`). No llama a ninguna de las 11 por RPC (grep `rpc(` en `supabase/functions`: 0).
  Probado en PGlite (`tests/cuentas-nuevas-45.test.mjs:188-211`): invitar, activar con service_role y desactivar.
- Disparador de Auth: la documentación de PostgreSQL 17 (CREATE TRIGGER, Notes) solo exige EXECUTE sobre la función
  **al crear** el disparador («The user must also have EXECUTE privilege on the trigger function»); no dice nada del
  momento de dispararse. Comprobado en la práctica: en PGlite el rol `supabase_auth_admin` sin ningún permiso sobre
  funciones inserta en `auth.users` y el perfil se crea (`cuentas-nuevas-45.test.mjs:68-70,163,170`); y authenticated sin
  EXECUTE de `audit_trigger`, `firmar_decision` y `directorio_validar` sigue disparándolos (`:240-256`).
- Apps: la 2.6.2 y la 3.0 solo llaman por RPC a `escalar_requerimiento` y `verificar_cadena_auditoria` de estas 11
  (grep `rpc(` en `src/` y `frontend/src/`), siempre con sesión: authenticated las conserva. Ninguna usa `signUp`
  (grep: 0), así que ninguna pantalla depende del registro público.
- anon: `scripts/mantener-activo.mjs:19` llama a `hoy_colombia`, que no es security definer ni se toca; la autoprueba
  (`45:164-166`) y la prueba lo comprueban (también `fecha_colombia`).

## 3. Guardas, `drop`, idempotencia y verificación

- `grep -ic drop` → 0 en el 45, `lectura_previa_45.sql` y `deshacer_45.sql`. Una transacción: `begin` `45:60`, `commit` `45:169`.
- Huellas recalculadas por mí (md5 del cuerpo sin CR ni espacios al final de línea): 01 → `e86488a9…`, 45 → `6531d85c…`,
  cuerpo de la reversa → `e86488a9…`; iguales a las de `45:66`. Ningún otro script redefine `handle_new_user` (grep).
  CRLF y espacios: prueba 4d. Otra función security definer ejecutable por anon: se detiene (4b). Sin disparador: 4c.
  Versión desconocida: 4a.
- Idempotencia: repetir deja los mismos `proacl` y no agrega auditoría (`cuentas-nuevas-45.test.mjs:318-321`).
- Verificación final de 8 columnas (`45:174-203`), todas en true en las tres bases (con y sin privilegios por defecto de
  Supabase, y tras reversa y nueva aplicación).

## 4. Reversa `deshacer_45.sql`

Guarda de huella (`:14-23`), vuelve a la versión del 01 y devuelve EXECUTE a PUBLIC, anon, authenticated y service_role;
repetible; la batería «antes» pasa sobre la base deshecha y el 45 se vuelve a aplicar (`cuentas-nuevas-45.test.mjs:324-337`).
Se detiene si la función es desconocida (4e).

## 5. Pruebas ejecutadas (una a la vez) y mutaciones

| Prueba | Resultado |
|---|---|
| `cuentas-nuevas-45.test.mjs` | 251 verificaciones OK |
| `CE_PROBAR_COMO=antes` (expectativas de una base leídas sobre la otra) | falla en «S-2: el perfil nace activo/inactivo» (correcto) |
| `rls.test.mjs` | 173 OK |
| `rol-nulo-niega.test.mjs` | 130 OK |
| `rol-aplicacion.test.mjs` | 158 OK |
| `permisos-planes-39-40.test.mjs` | 716 OK |
| `prorrogas-escalar-44.test.mjs` | 255 OK |
| `auditoria-oculta-celular.test.mjs` | 54 OK |
| `instalador.test.cjs` | 53 OK |
| `node scripts/generar-instalador.mjs` | «6142 líneas», `git status` sin cambios (00 al día) |
| `npm run bd:huella:revisar` / `tipos:bd:revisar` | «Huella del esquema al día» / «tipos de la base al día (27 tablas, 3 vistas, 34 funciones)» |
| backend `pytest` completo (PostgreSQL 17.12) | 1873 passed, 9 xfailed |

Mutaciones (cada una con el 00 regenerado y deshecha con `git checkout -- supabase tests`; `git status` limpio al final):

| Mutación | Detectada por |
|---|---|
| M1 `handle_new_user` vuelve a activar @cali.gov.co | autoprueba «handle_new_user no quedó con la versión del 45» |
| M1' igual, ajustando además la huella en todos los archivos | prueba: «[con45] S-2: el perfil nace activo/inactivo» |
| M2 3b sin revocar a anon | autoprueba «anon todavía ejecuta public.…» |
| M4 sin la guarda de «otras funciones» | prueba 4b (el script cae en la autoprueba, no en la guarda) |
| M5 authenticated pierde las 6 | autoprueba «authenticated ya no ejecuta public.…» |
| M3 reversa sin conceder a anon | **no detectada**: mutación equivalente (con EXECUTE a PUBLIC, anon lo tiene igual; `has_function_privilege` da lo mismo) |

## 6. Observaciones (no bloquean)

1. Los privilegios por defecto de Supabase siguen dando EXECUTE a anon en toda función nueva (el 45 no cambia
   `alter default privileges`). Cada script futuro con una función security definer debe revocar a anon; si no, una
   nueva ejecución del 45 se detendría en su guarda (comportamiento seguro). Conviene un script aparte o una regla en
   la revisión.
2. `lectura_previa_45.sql:59-68` (consulta 6) puede listar falsos positivos: la acción `activar`/`desactivar` registra
   solo `{ id }` (`gestion-cuentas/index.ts:243`) y las cuentas anteriores al script 10 no tienen eventos. Es informativa
   y lo dice; revisar cada fila con Erika.
3. `deshacer_45.sql:39-42` concede a anon y authenticated de forma explícita; antes del 45, en una instalación sin
   privilegios por defecto, lo tenían solo por PUBLIC. El permiso efectivo es el mismo (por eso M3 es equivalente).
4. Encabezado del 45, línea 5: cita `01_schema.sql:56-69`; la función está en `:58-69` (56-57 son el comentario). Menor.
5. Por verificar (fuera del repositorio): la huella real de `handle_new_user` en producción y en `control-entes-prueba`
   (la lectura previa la da), y que invitar/preparar sigan con el registro público cerrado (ya anotado en `45:40-45`).
6. **Registro público abierto por decisión de Erika (7-dic-2026): el 45 es la única barrera.** Verificado de nuevo con
   ese foco en `cuentas-nuevas-45.test.mjs:157-179` (en las bases con 45, reaplicada y sin privilegios por defecto): la
   cuenta que crea Auth (`supabase_auth_admin`) con correo @cali.gov.co nace `activo = false`, `current_rol()` nulo, 0
   filas en entes, dependencias, config, directorio, requerimientos, pm_planes e histórico, y solo ve su perfil; con otro
   dominio también nace inactiva (`:180-187`); la invitación con service_role la activa con su rol y ve lo de su
   dependencia (`:188-211`). Riesgo residual (media, NO es del 45, es de `gestion-cuentas`): si alguien se registra
   primero con el correo de otra persona y después el Super administrador la «invita», `invitar` encuentra el perfil
   existente (`gestion-cuentas/index.ts:83-86,100-101`), NO envía invitación y lo activa (`:108-111`) con la contraseña
   que puso quien se registró. Que esa persona pueda entrar depende de que Auth exija confirmar el correo
   (`mailer_autoconfirm=false` en producción según el coordinador) y de si un enlace de recuperación posterior confirma el
   correo sin cambiar esa contraseña: **por verificar** en `control-entes-prueba`. Recomendación: que `invitar` rechace o
   avise cuando la cuenta ya existe en Auth sin `invited_at` y no está activa (revisar a mano antes de activarla), o
   cerrar el registro público.
