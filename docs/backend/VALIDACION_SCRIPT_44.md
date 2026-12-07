# Validación independiente del script 44 (7-dic-2026)

Validador: agente aparte (no implementó el 44). PR #107, rama `fix/prorrogas-y-escalar-44`, revisada sobre el commit
`1fe1fe1`. No se tocó Supabase (ni prueba ni producción): todo en PostgreSQL real con PGlite (`CE_PGLITE` = carpeta
`frontend`), con datos inventados.

**Veredicto: APROBADO CON OBSERVACIONES** (ninguna bloquea; ver §6). Se agregó a la prueba un caso que faltaba (§5).

## 1. Qué cierra el 44 (B11 y B12 de `docs/datic/MATRIZ_PERMISOS_ROLES.md`, main, líneas 283-296)

- B11: disparador nuevo `trg_pm_prorrogas_guard` (`supabase/44_prorrogas_y_escalar.sql:153-207`). Con usuario y sin
  `pm.interno`: crear solo «solicitada» sin respuesta y con `created_by` forzado (`44:163-169`); modificar solo radicado y
  fecha de la solicitud y observaciones mientras está «solicitada» (`44:171-184`); borrar solo una «solicitada», y solo
  Control Interno o quien la registró (`44:186-197`); cascadas de plan, hallazgo o acción pasan (`44:187-190`).
- B12: `escalar_requerimiento` filtra por `current_dep()` cuando el rol es enlace (`44:142-147`).

## 2. Comparación con las versiones anteriores (diff real)

- `pm_resolver_prorroga`: `diff <(sed -n 450,482p 39_*.sql) <(sed -n 93,127p 44_*.sql)` da solo dos líneas añadidas:
  `perform set_config('pm.interno', '1', true);` antes del `update public.pm_prorrogas` y `perform set_config('pm.interno', '', true);`
  después (`44:122` y `44:126`). Permisos de ejecución iguales a `39:497-498` (`44:129-130`).
- `escalar_requerimiento`: frente a `19:103-113`, el único cambio es la condición del `if not exists` (más 2 líneas de
  comentario). No hay `grant` ni `revoke` (create or replace conserva los permisos; la prueba lo compara con `proacl`).

## 3. Revisión del texto del script y las consultas

- Palabra `drop`: `grep -ic drop` → 0 en `44_prorrogas_y_escalar.sql`, `consultas/deshacer_44.sql` y
  `consultas/lectura_previa_44.sql`.
- Una sola transacción: `begin;` en `44:52` y `commit;` en `44:294` (2 coincidencias en total); la verificación final
  (`44:299-321`) es de solo lectura y trae 8 columnas (la prueba lo exige).
- Guardas de huella (`44:57-87`): aceptan solo la del 39/19 o la del 44; además exigen security definer y
  `search_path=public`, y que un disparador con ese nombre use la función del 44. Las pruebas 3a (escalar distinta),
  3b (resolver del 22) y 3c (CRLF y espacios al final de línea) lo cubren.
- Reversa `deshacer_44.sql`: guarda de huellas (`:13-29`), desactiva el disparador ANTES de volver a la función del 39
  (`:32-37`), sin `drop`. `deshacer_39.sql` ahora se detiene si la guarda del 44 sigue activa (diff en `:35-39`). La prueba
  3d ejecuta deshacer_40 → deshacer_39 (se detiene) → deshacer_44 → deshacer_39 (funciona) y luego crea y resuelve una prórroga.
- Instalador y huella: `node scripts/generar-instalador.mjs` → «✓ supabase/00_instalar_todo.sql: 5939 líneas» y
  `git status` sin cambios (el 00 estaba al día). `npm run bd:huella:revisar` (en `frontend/`) → «Huella del esquema al
  día con los scripts.» `npm run tipos:bd:revisar` → «tipos de la base al día (27 tablas, 3 vistas, 34 funciones)».
- Flujo de las apps: la 3.0 inserta con `estado: 'solicitada'` (`frontend/src/features/planes/Norma.tsx:307-318`) por
  `insert(...).select('id')` (`frontend/src/datos/supabase/index.ts:641-645`); la 2.6.2 igual
  (`src/js/19-planes-norma-y-memoria.js:357-371`). Ninguna manda `created_by`, radicado ni fecha de respuesta. Ambas
  resuelven con `pm_resolver_prorroga` (`index.ts:776`, `19-planes-norma-y-memoria.js:433`).

## 4. Pruebas ejecutadas (una a la vez)

| Comando | Salida real |
|---|---|
| `node tests/prorrogas-escalar-44.test.mjs` (commit 1fe1fe1) | `243 verificaciones OK` |
| `node tests/permisos-planes-39-40.test.mjs` | `716 verificaciones OK` |
| `node tests/rls.test.mjs` | `OK: 173 verificaciones de permisos (RLS) rol por rol en PostgreSQL` |
| `node tests/rol-nulo-niega.test.mjs` | `130 verificaciones OK` |
| `node tests/instalador.test.cjs` | `OK: 52 verificaciones del instalador completo (00_instalar_todo.sql)` |
| `node tests/prorrogas-escalar-44.test.mjs` (con el caso nuevo) | `255 verificaciones OK` |
| `CE_PROBAR_COMO=con44 CE_LISTAR_FALLAS=1` (base sin el 44) | 21 fallas (antes 18; +3 del caso nuevo) |
| `npm run formato:revisar` | `All matched files use Prettier code style!` |

Intentos propios de saltarse la guarda (script aparte en la carpeta temporal, mismas bases que la prueba):

| Intento | Sin el 44 | Con el 44 |
|---|---|---|
| Upsert `on conflict (id) do update set estado='concedida', …` | pasa (queda concedida) | rechazado, queda «solicitada» |
| Upsert que inserta «concedida» (`on conflict do nothing`) | pasa | rechazado |
| Admin crea con `created_by` de Control Interno | queda el ajeno | queda el del admin |
| Resuelta «negada» → «solicitada» | pasa | «La prórroga ya fue resuelta: no se modifica» |
| `radicado_respuesta` en una solicitada | pasa | rechazado |
| `created_at` en una solicitada (update) | pasa | rechazado |
| `created_at` inventado al crear | pasa | **pasa** (observación O1) |
| Alcalde o enlace crean | RLS lo niega | RLS lo niega (sin cambios) |
| Control Interno borra en lote una solicitada y una resuelta | borra las 2 | rechazado, quedan las 2 |
| Update sin cambio real en una resuelta | pasa | pasa (no es cambio) |
| Admin borra el plan directo (`delete from pm_planes`) con una concedida | cascada | cascada (sin cambios) |
| `pm.interno` después de `pm_resolver_prorroga` | `''` | `''` |
| Upsert sobre una resuelta (`do update set observaciones`) | pasa | rechazado |

## 5. Mutaciones (cada una se deshizo con `git checkout -- supabase`; `git status` limpio después)

Se cambió el 44, se regeneró el 00 y se corrió `node tests/prorrogas-escalar-44.test.mjs`:

| Mutación | Resultado |
|---|---|
| M1: escalar sin el filtro de dependencia (`or true`) | falla: «[con44] B12: el enlace de A escala el requerimiento de B» |
| M2: quitar `'estado'` de la lista protegida (`44:179`) | con 1fe1fe1 solo fallaba la huella; ningún caso de comportamiento cambiaba SOLO el estado (todos llevaban también `fecha_respuesta`). Con el caso nuevo: falla «[con44] B11: Control Interno cambia SOLO el estado por la API» |
| M3: quitar `set_config('pm.interno','1')` antes de registrar la respuesta (`44:122`) | falla: «Control Interno concede con pm_resolver_prorroga» (error de la guarda) |
| M4: quitar la regla «resuelta no se borra» (`44:191-193`) | el instalador se detiene en la autoprueba: «Autoprueba B11 (borrar resuelta) fallida» |
| M5: quitar `new.created_by := auth.uid()` | falla: «B11: el Super administrador registra una prórroga a nombre de otra cuenta» |

Caso nuevo agregado (`tests/prorrogas-escalar-44.test.mjs`, tras «Tocar solo updated_at»): cambiar solo el estado,
upsert que marca «concedida» y upsert que crea «concedida». 3 verificaciones por batería (12 en total).

## 6. Observaciones (ninguna bloquea)

- O1 (baja): al CREAR, `created_at` se puede poner a mano (solo admin y Control Interno, que son quienes pasan
  `pm_pror_write`, `20:106-108`). La guarda fuerza `created_by` pero no `created_at` (`44:163-168`). La auditoría guarda la
  hora real. Si se quiere, forzar `new.created_at := now()` en un script futuro (cambia la huella de la guarda).
- O2 (informativa): la regla de cascada del borrado (`44:187-190`) mira `pm_planes` y `pm_acciones` con los permisos del
  usuario (la guarda no es security definer). Hoy está bien porque solo admin y Control Interno escriben y ambos ven todo
  (`pm_planes_read` y `pm_acc_read`: `00_instalar_todo.sql:3027-3028` y `:1198-1200`). Si algún día se restringe esa
  lectura, un padre oculto se tomaría como «ya borrado». Tenerlo presente.
- O3 (informativa): la rama va 18 commits detrás de `origin/main` (0eca619), con 3 propios; `git merge-tree` no muestra
  conflictos. Los cambios de main fuera de `backend/` son documentos, un workflow y `scripts/detectar-cambios-backend.mjs`.
- O4 (por verificar): el backend (rol del script 37) no escribe hoy en `pm_prorrogas` (en `origin/main` solo aparece en
  `backend/src/control_entes/core/esquema_conocido.py:328`); cuando se conecte, sus escrituras con usuario pasarán por la guarda.
- Mi intento «enlace escala un requerimiento cerrado propio» no fue válido (error en mi consulta de preparación); el
  mensaje para cerrado es el mismo que en la versión del 19, sin probar aparte.
