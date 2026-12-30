# Validación del PR #289 (anotar la ejecución del script 70)

Validador (Sonnet), 30-dic-2026. Solo lectura en Supabase (únicamente `select`). El conector mostró solo `control-entes`
(`xnerfqmjgunqddpwpoep`) y `control-entes-prueba` (`znyodmfsuqegjhaknggt`).

## Veredicto

Apto para unir, con tres correcciones de redacción ya hechas en esta rama. Las huellas y los conteos del documento
coinciden con las bases.

## Archivo del repositorio

`supabase/70_cerrar_con_radicado_orfeo.sql` (igual a `origin/main`, md5 b85830c4a7336efe316c701ff6e208c1, sin CR, 469
líneas, `begin;` en la línea 63). md5 del cuerpo entre `$$` de cada función, calculado con Node:

| Función                  | md5                              |
| ------------------------ | -------------------------------- |
| `req_cierre_orfeo_guard` | 075118a9a3f19ae53a833701a1056cf7 |
| `revisar_cierre_orfeo`   | 3b8f23df9e52ed91d9ffbdabdabfc337 |
| `cerrar_con_orfeo`       | d02d815276630be18b51853fb1e959a0 |

## Consultas en las dos bases

| Comprobación                                                                              | Prueba               | Producción                                         |
| ----------------------------------------------------------------------------------------- | -------------------- | -------------------------------------------------- |
| `md5(prosrc)` de las 3 funciones                                                          | iguales al archivo   | iguales al archivo                                 |
| `search_path=""`; definer en `cerrar_con_orfeo` y `revisar_cierre_orfeo`, no en la guarda | sí                   | sí                                                 |
| Estado (mismas condiciones de `lectura_previa_70.sql`)                                    | con el 70            | con el 70                                          |
| Verificación final del script (6 columnas)                                                | 6/6 true             | 6/6 true                                           |
| `guarda_cierre_del_39`, `auditoria_req`, `orfeo_unico`                                    | true                 | true                                               |
| Columnas de cierre ORFEO                                                                  | 5                    | 5                                                  |
| Requerimientos / abiertos / cerrados                                                      | 6 / 1 / 5            | 170 / 103 / 67                                     |
| Cerrados con `cierre_orfeo_at`                                                            | 0                    | 67                                                 |
| Cerrados sin `orfeo_salida` / con nota                                                    | 0 / no aplica        | 4 / 4                                              |
| Filas de `audit_log` / eslabones rotos                                                    | 1819 / 0             | 683 / 0                                            |
| Eventos `script-70`                                                                       | 0                    | 1 (cerrados 67, sin_radicado 4, usuario «sistema») |
| `current_user` / `current_setting('role')` / `auth.uid()` nulo                            | postgres / none / sí | postgres / none / sí                               |

`lectura_previa_70.sql` se corrió con sus condiciones y conteos reescritos en una consulta equivalente, no pegando el
archivo tal cual.

Producción, además:

- Abiertos por vigencia: 2024: 19, 2025: 48, 2026: 36.
- Las últimas 67 filas de `audit_log` son todas `UPDATE` de `requerimientos` con usuario «sistema», del 30-dic-2026
  09:20:26 UTC. No hubo filas posteriores (683 = 616 + 67).
- Los 67 cerrados tienen `cierre_orfeo_por` vacío, correo «sistema» y ningún PDF. El evento trae fecha en las 67 líneas.
- Ningún cierre tiene fecha anterior al recibo; uno tiene fecha de recibo + 2 días (el caso del «Oficio de respuesta»
  que describe el documento).
- La lista de `datos_privados/` tiene 68 líneas de datos: 64 con radicado y 4 `SIN_RADICADO` con nota.

## Documento

- Sin números de 12 cifras o más (`grep -E '[0-9]{12,}'`): no hay radicados reales.
- `npx prettier --check docs/backend/SCRIPT_70.md`: en verde.

## Correcciones hechas

1. Decía que las 68 líneas de `datos_privados/` llevaban cada una la fecha de la respuesta; las 64 con radicado no la
   traen en ese archivo. Se redactó como fecha usada en la revisión.
2. «Por verificar» seguía listando el modo sin usuario del conector, ya comprobado. Queda solo el del SQL Editor.
3. «La lista real tiene 64» pasó a 68 líneas.

## Por verificar (no se puede comprobar después de los hechos)

- La lectura previa («antes del 70», 616 filas) y el ensayo en prueba dentro de un bloque abortado.
- El resultado de la revisión (66 «lista» y 2 `fecha_invalida`) y lo que ORFEO muestra de esos dos casos.
