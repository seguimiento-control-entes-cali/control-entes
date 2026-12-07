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
