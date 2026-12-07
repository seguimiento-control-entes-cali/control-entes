# Conteos de producción (xnerfqmjgunqddpwpoep) · 7-dic-2026, ~2:50 a. m. · solo lectura (Claude, conector de Supabase)

Consulta ejecutada después del script 44 (sobre `pg_tables`, `pg_policies`, `pg_proc`, `pg_indexes`, `pg_trigger`,
`pg_roles`, `pg_extension`, `information_schema.columns` y `storage.buckets`):

| Dato                                                    | Producción                                            | Repositorio (`supabase/huella_esquema.json`) | Explicación                                               |
| ------------------------------------------------------- | ----------------------------------------------------- | -------------------------------------------- | --------------------------------------------------------- |
| Tablas en `public`                                      | 26                                                    | 27                                           | Falta `pm_avisos`: el script 24 no se instaló a propósito |
| Políticas RLS en `public`                               | 59                                                    | 60                                           | Falta `pm_avisos_leer` (script 24)                        |
| Políticas en `storage.objects`                          | 13                                                    | 13 (grep en el `00`)                         | Iguales                                                   |
| Funciones en `public`                                   | 53                                                    | 53                                           |                                                           |
| Índices en `public`                                     | 73                                                    | 77                                           | Faltan los 4 de `pm_avisos`                               |
| Disparadores en tablas de `public`                      | 43                                                    | 44                                           | Falta `trg_audit_pm_avisos`                               |
| Columnas `avisos_*` en `config`                         | ninguna                                               | 4                                            | Script 24 no instalado                                    |
| Rol `ce_app` (script 37, backend)                       | no existe                                             | definido en el 37                            | El 37 requiere el «sí» expreso de Erika; no ejecutado     |
| `pgcrypto`                                              | 1.3                                                   | —                                            |                                                           |
| Depósitos de Storage                                    | archivo, plantillas, respaldos, soportes              | 4                                            | Iguales                                                   |
| `directorio_validar`, `cargar_historico`, `pm_importar` | existen                                               | existen                                      |                                                           |
| Script 44                                               | ejecutado (8/8 true; `trg_pm_prorrogas_guard` activo) | incluido                                     | Ver CLAUDE.md, «Noche del 6 al 7-dic-2026»                |

## Cuentas (perfiles) en producción · 7-dic-2026, ~3:10 a. m. · solo lectura, conteos sin datos personales

Consulta agregada sobre `public.profiles` unida a `auth.users` (por rol y estado):

| Rol                         | Activas | Inactivas |
| --------------------------- | ------- | --------- |
| admin (Super administrador) | 1       | 1         |
| control_interno             | 1       | 0         |
| secretario                  | 1       | 27        |
| enlace                      | 1       | 0         |
| alcalde (Despacho)          | 0       | 0         |
| **Total**                   | **4**   | **28**    |

Total de perfiles: 32. Las 27 cuentas de secretario inactivas están preparadas (acción «preparar» de
`supabase/functions/gestion-cuentas/index.ts`, que las deja con `activo: false`) y la más reciente es del 20-nov-2026.
El único enlace activo entró por invitación (`auth.users.invited_at` no nulo); ninguna cuenta activa nació del registro
público (hallazgo S-2).

## Registro público de Supabase Auth · 7-dic-2026 · solo lectura

`GET https://xnerfqmjgunqddpwpoep.supabase.co/auth/v1/settings` (endpoint público, con la clave publicable):
`disable_signup: false`, `mailer_autoconfirm: false`, `external.email: true`. Es decir: a esa hora el registro público
estaba ABIERTO y exigía confirmar el correo (hallazgo S-2 confirmado; corrección en el script 45). **Se cerró ese mismo
día** (ver «Notas posteriores», «Registro público cerrado»).

## Notas posteriores · 7-dic-2026

- **Script 45 ejecutado** (dato del coordinador, 7-dic-2026): unido a `main` (PR #110, e16397e) y ejecutado en
  `control-entes-prueba` y en producción con 8/8 verificaciones en verdadero
  (`supabase/45_cuentas_nuevas_inactivas.sql:171-203`; validación en `docs/backend/VALIDACION_SCRIPT_45.md`). Producción
  antes y después: 32 perfiles (4 activos), 513 filas de auditoría, 0 eslabones rotos, 204 requerimientos, 3 planes. Desde
  entonces toda cuenta nueva nace inactiva y `anon` ya no ejecuta ninguna función `security definer`. (A esa hora el
  registro público seguía abierto; se cerró después, ver «Registro público cerrado».)
- **Cuentas activas sin invitación** (hallazgo A-4 de `AUDITORIA_EXPEDIENTE_DATIC.md`): de las 4 activas, solo la del
  enlace tiene `invited_at`. Las otras 2 sin invitación (Control Interno, 17-nov; un secretario, 20-nov) las creó la
  responsable del proyecto, según ella confirmó el 7-dic-2026. Esta lectura no permite distinguir si se crearon desde el
  panel o desde la app; la frase «ninguna cuenta activa nació del registro público» descansa en la confirmación de la
  responsable, no solo en la lectura (punto resuelto en `docs/presentacion/DATOS_POR_COMPLETAR.md`, sección C).
- **Script 46 ejecutado** (dato del coordinador, 7-dic-2026 ~7:40 a. m.): unido a `main` (PR #111, aab8def) y ejecutado en
  `control-entes-prueba` y en producción con 5/5 verificaciones en verdadero (`supabase/46_soportes_por_dependencia.sql`;
  validación en `docs/backend/VALIDACION_SCRIPT_46.md`). En prueba, ensayo con 4 cuentas ficticias dentro de una
  transacción deshecha: el administrador ve 2 PDF; el enlace de la dependencia 1 solo el de su requerimiento; el de la
  dependencia 2 solo el suyo; una cuenta inactiva, 0. En producción, simulación de solo lectura con las cuentas activas: el
  único PDF lo ven el administrador y Control Interno; el enlace y el secretario de otras dependencias no. Storage sí llena
  `owner` en las subidas con sesión. Riesgo residual (medio): `p_path` ajeno en `cerrar_requerimiento` y
  `pm_reportar_avance` → script 47 propuesto (`docs/backend/VALIDACION_SCRIPT_46.md` §5). Con esto S-1 y S-2 quedan
  corregidos en producción.
- **Registro público cerrado** (Erika: «okey entonces ciérralo», 7-dic-2026 ~8:30 a. m.; fuente: CLAUDE.md del proyecto,
  «REGISTRO PÚBLICO CERRADO»). Claude, en el panel con la cuenta de la organización: Authentication → Sign In / Providers
  → «Allow new users to sign up» **apagado**, primero en `control-entes-prueba` y después en producción; lo demás igual
  (Confirm email encendido; manual linking y anonymous sign-ins apagados). Verificación, salidas:

  | Comprobación                                      | `control-entes-prueba`                                                                                          | Producción (`xnerfqmjgunqddpwpoep`)           |
  | ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
  | `GET /auth/v1/settings` (con la clave publicable) | `disable_signup: true`                                                                                          | `disable_signup: true`                        |
  | Intento de registro con un correo ficticio        | HTTP 422, `signup_disabled`                                                                                     | HTTP 422, `signup_disabled`                   |
  | «Send invitation» desde el panel                  | Funciona: cuenta invitada con `invited_at` con valor y perfil **inactivo**, rol `enlace` (script 45 confirmado) | No consta que se probara en producción        |
  | App publicada `/v3/`                              | —                                                                                                               | Responde 200                                  |
  | Cuentas                                           | Queda la cuenta invitada de la prueba (proyecto de prueba)                                                      | 32 perfiles, 4 activos (dato del coordinador) |

  Desde entonces las cuentas se crean **solo por invitación** (Gestión de cuentas). Volver atrás: encender la misma
  opción. S-2 queda cerrado de raíz; el script 45 sigue como segunda barrera y la corrección de L-53 en `gestion-cuentas`
  (PR #113, `main` b86071c) está unida pero **sin desplegar** (por desplegar, primero en prueba).
