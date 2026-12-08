# Pruebas integrales · 8-dic-2026 (noche)

Agente de pruebas integrales (QA). Encargo de Erika: «haz pruebas que todo funcione, no quiero sorpresas», después de
ejecutar en producción los scripts 39, 40, 41, 44, 45, 46, 47, 48 y 49 y de desplegar `gestion-cuentas` v8.
Base del repositorio: `origin/main` ccf4d49 («Script 49: políticas RLS rápidas (validado)»).

Reglas seguidas: en PRODUCCIÓN (`xnerfqmjgunqddpwpoep`) solo lectura: los roles se simularon con
`set_config('request.jwt.claims', …, true)` + `set local role authenticated` dentro de `begin … rollback`, y solo con
SELECT. En `control-entes-prueba` (`znyodmfsuqegjhaknggt`) las escrituras se hicieron con cuentas y datos ficticios
dentro de UNA transacción que terminó en ROLLBACK; los conteos de antes y después son iguales (sección 3). No se
escribieron secretos, no se cambió configuración, no se desplegó nada, no se tocó Auth. En este documento no hay correos,
nombres ni celulares: las cuentas se nombran por su rol y los 8 primeros caracteres de su id.

**Resumen: 117 comprobaciones (26 en producción, 72 pasos de flujo en prueba más la comparación de conteos, 15 de servicios y 3 de GitHub); las 117 dan el resultado correcto (una, la 2.30, después de una prueba complementaria que
explica la diferencia). No se encontró ningún error de SQL, ninguna recursión y ningún dato ajeno visible.
Hallazgos: 0 altos, 0 medios, 4 bajos o informativos (sección 6).**

---

## 1. Producción: qué ve cada rol (solo lectura)

Cuentas activas en `public.profiles` (32 perfiles): admin 66d1cd01, control_interno ee2e83ad (dep 3), secretario
85c6a93c (dep 2), enlace d98f6ad2 (dep 3). No hay ningún **alcalde** activo: ese rol queda **por verificar** con una
cuenta real (sus políticas son las mismas de admin y control interno en las listas `admin, alcalde, control_interno`).
También se probaron una cuenta admin **inactiva** (a23a0e01) y el rol `anon` (sin sesión).

Referencia (contada como `postgres`, que no pasa por la RLS): requerimientos 204, v_requerimientos 204, histórico 3651,
directorio 31, dependencias 30, entes 10, planes 3, hallazgos 5, acciones 7, avances 4, prórrogas 0,
archivo_documentos 7, soportes 1 objeto, respaldos 10 objetos, auditoría 513, notificaciones 34, config 1, perfiles 32,
eventos_sistema 14. De la dependencia 2: 1 requerimiento, 61 de histórico, 2 del directorio, 0 notificaciones, 0 de
planes. De la dependencia 3: 1 requerimiento, 62 de histórico, 1 del directorio, 2 notificaciones, 1 acción (dentro
de 1 plan y 1 hallazgo de otra dependencia), 0 avances.

| # | Tabla o vista | admin (aal2) | control_interno | secretario dep 2 | enlace dep 3 | Esperado | Resultado |
|---|---|---|---|---|---|---|---|
| A.1 | requerimientos | 204 | 204 | 1 (0 ajenos) | 1 (0 ajenos) | supervisión todo; dependencia solo lo suyo | OK |
| A.2 | v_requerimientos | 204 | 204 | 1 (0 ajenos) | 1 (0 ajenos) | igual a A.1 (vista security_invoker) | OK |
| A.3 | historico_requerimientos | 3651 | 3651 | 61 (0 ajenos) | 62 (0 ajenos) | igual a la referencia por dependencia | OK |
| A.4 | directorio | 31 | 31 | 2 (0 ajenos) | 1 (0 ajenos) | igual a la referencia | OK |
| A.5 | dependencias / entes | 30 / 10 | 30 / 10 | 30 / 10 | 30 / 10 | catálogos: todo rol activo | OK |
| A.6 | pm_planes | 3 | 3 | 0 | 1 | dep 3 ve el plan donde tiene una acción | OK |
| A.7 | pm_hallazgos | 5 | 5 | 0 | 1 | dep 3 ve el hallazgo de su acción | OK |
| A.8 | pm_acciones | 7 | 7 | 0 | 1 (0 ajenas) | solo las suyas | OK |
| A.9 | pm_avances | 4 | 4 | 0 | 0 | los 4 son de las dep 7 y 28 | OK |
| A.10 | pm_prorrogas | 0 | 0 | 0 | 0 | no hay prórrogas (0 en la referencia) | OK |
| A.11 | archivo_documentos | 7 | 7 | 0 | 0 | ninguno lo subió un secretario o enlace (0 en la referencia) | OK |
| A.12 | storage soportes | 1 | 1 | 0 | 0 | el único PDF es de un avance de la dep 7 (46) | OK |
| A.13 | storage respaldos | 10 | 0 | 0 | 0 | solo admin | OK |
| A.14 | audit_log | 513 | 513 | 0 | 0 | solo supervisión | OK |
| A.15 | notificaciones | 34 | 34 | 0 | 2 (0 ajenas) | igual a la referencia | OK |
| A.16 | config | 1 | 1 | 1 | 1 | todo rol activo | OK |
| A.17 | profiles | 32 | 32 | 1 | 1 | la dependencia solo su propio perfil | OK |
| A.18 | eventos_sistema | 14 | 0 | 0 | 0 | solo admin | OK |
| A.19 | v_cumplimiento_organismo / v_directorio_verificacion | 105 / 4 | 105 / 4 | 3 / 0 | 3 / 0 | vistas security_invoker, filtradas | OK |
| A.20 | verificar_cadena_auditoria() como control interno | — | (t, 513) | — | — | cadena íntegra | OK |

| # | Prueba de producción adicional | Esperado | Obtenido | Resultado |
|---|---|---|---|---|
| A.21 | admin activo SIN segundo factor (claims sin `aal2`) | `current_rol()` nulo, ve 0 (script 27) | rol nulo, 0 en todas las tablas, solo su perfil (1) | OK |
| A.22 | admin INACTIVO, aun con `aal2` | rol nulo, ve 0 | rol nulo, requerimientos 0, auditoría 0, soportes 0, perfil propio 1 | OK |
| A.23 | `anon` (sin sesión) en entes, dependencias, profiles, requerimientos, config | 0 filas | 0, 0, 0, 0, 0 | OK |
| A.24 | `anon` en audit_log, historico_requerimientos, v_cumplimiento_organismo | sin permiso | «permission denied» | OK |
| A.25 | REST sin sesión con la clave publicable: `/rest/v1/requerimientos` | lista vacía | HTTP 200 `[]` | OK |
| A.26 | Ningún error de SQL (recursión infinita, etc.) en las 20 lecturas × 6 identidades | ninguno | ninguno | OK |

Nota: `pm_acc_read` es la única política de lectura sin `(select …)`: el script 49 la deja así a propósito para evitar la
recursión de políticas al escribir en `pm_acciones` (`supabase/49_politicas_rls_rapidas.sql:28-34`). Se comprobó que
las lecturas no fallan.

---

## 2. control-entes-prueba: flujos completos con ROLLBACK

Cuentas ficticias creadas dentro de la transacción (correos `qa.*@ficticio.test`): enlace dep 1 (E1), secretario dep 1
(S1), enlace dep 2 (E2), control interno (CI, claims `aal2`), admin (AD, claims `aal2`) y una cuenta inactiva (IN). Se
insertaron como `postgres` en `auth.users`; el script 45 creó sus perfiles inactivos y se activaron como `postgres`
(lo que el 48 permite al SQL Editor). Dos PDF ficticios en `soportes`: uno de E2 y otro de S1. Cada paso se ejecutó como
`authenticated` con los claims de la cuenta, con una función temporal (`pg_temp.paso`) que devuelve `OK:<resultado>` o
`ERROR:<mensaje>`. El SQL completo está en el anexo (sección 7).

### 2.1 Requerimientos

| # | Paso | Esperado | Obtenido | Resultado |
|---|---|---|---|---|
| 0 | Las 6 cuentas nuevas nacen inactivas (45) | 6 | 6 | OK |
| 1.1 | E1 registra un requerimiento de su dependencia (vencido ayer) | OK | OK (id creado) | OK |
| 1.2 | E1 registra uno de OTRA dependencia | ERROR | new row violates row-level security policy | OK |
| 1.3 | E1 registra uno ya cerrado, sin PDF | ERROR | «Un requerimiento nuevo empieza abierto…» | OK |
| 1.4 | S1 (secretario) registra un requerimiento (`req_ins`: solo admin y enlace) | ERROR | violates row-level security policy | OK |
| 1.5 | E2 busca el requerimiento de dep 1 | 0 | 0 | OK |
| 1.6 | E2 escala el requerimiento ajeno (44) | ERROR | «El requerimiento no existe o ya está cerrado» | OK |
| 1.7 | CI escala el requerimiento atrasado | OK | OK | OK |
| 1.8 | E1 escala su propio requerimiento | OK | OK | OK |
| 1.9 | Quedan 2 alertas y `escalado_at` con valor | 2/true | 2/true | OK |
| 1.10 | E1 edita el requerimiento directo por la API (`req_upd`: solo admin) | 0 filas | 0 filas | OK |
| 1.11 | S1 cierra con el PDF de OTRA cuenta (47) | ERROR | «El PDF del soporte no es válido…» | OK |
| 1.12 | IN (inactiva) intenta cerrar | ERROR | «Tu rol no puede registrar respuestas ORFEO» | OK |
| 1.13 | E2 cierra el requerimiento ajeno | ERROR | «Este requerimiento pertenece a otra dependencia» | OK |
| 1.14 | S1 cierra con radicado ORFEO y su propio PDF | cerrado | cerrado | OK |
| 1.15 | CI escala el requerimiento ya cerrado | ERROR | «El requerimiento no existe o ya está cerrado» | OK |

### 2.2 Planes de mejoramiento

| # | Paso | Esperado | Obtenido | Resultado |
|---|---|---|---|---|
| 2.1 | E1 crea un plan (`pm_planes_ins`: admin y CI) | ERROR | violates row-level security policy | OK |
| 2.2 | CI crea el plan en formulación | OK | OK | OK |
| 2.3 | CI registra el hallazgo 1 (dep 1) | OK | OK | OK |
| 2.4 | El hallazgo nace en borrador y sin la causa que escribió CI | borrador, causa vacía | borrador, causa vacía | OK |
| 2.5 | E1 registra un hallazgo | ERROR | violates row-level security policy | OK |
| 2.6 | E1 formula la causa de sus 2 hallazgos | 2 filas | 2 filas | OK |
| 2.7 | E2 cambia la causa de un hallazgo ajeno | 0 filas | 0 filas | OK |
| 2.8 | E1 formula la acción del hallazgo 1 (meta 10) | OK | OK | OK |
| 2.9 | E1 formula la acción del hallazgo 2 | OK | OK | OK |
| 2.10 | E2 agrega una acción a un hallazgo ajeno | ERROR | «La acción no corresponde al plan de su hallazgo» (ver hallazgo QA-4) | OK |
| 2.11 | AD cambia la causa (40) | ERROR | «El análisis de causa lo formula la dependencia…» | OK |
| 2.12 | AD formula una acción (40) | ERROR | «Las acciones las formula la dependencia…» | OK |
| 2.13 | AD cambia el texto de una acción (40) | ERROR | «Las acciones las formula la dependencia…» | OK |
| 2.14 | CI suscribe con hallazgos sin validar (H1) | ERROR | «Faltan 2 hallazgo(s) por validar…: QA-1, QA-2.» | OK |
| 2.15 | E1 envía la formulación del hallazgo 1 | OK | OK | OK |
| 2.16 | E1 modifica el hallazgo ya enviado | ERROR | «El hallazgo ya fue enviado… no se puede modificar» | OK |
| 2.17 | E2 envía un hallazgo ajeno | ERROR | «Solo la dependencia responsable…» | OK |
| 2.18 | AD envía el hallazgo 2 (respaldo) | OK | OK | OK |
| 2.19 | AD valida lo que él mismo envió (H3) | ERROR | «No puede validar ni devolver una formulación que usted mismo envió…» | OK |
| 2.20 | E1 valida su propia formulación | ERROR | «Solo Control Interno o el Super administrador validan…» | OK |
| 2.21 | CI valida el hallazgo 1 | OK | OK | OK |
| 2.22 | CI suscribe con el hallazgo 2 sin validar (H1) | ERROR | «Faltan 1 hallazgo(s) por validar…: QA-2.» | OK |
| 2.23 | CI valida el hallazgo 2 | OK | OK | OK |
| 2.24 | E1 reporta avance con el plan aún en formulación | ERROR | «El plan aún no está suscrito…» | OK |
| 2.25 | CI suscribe con todo validado | 1 fila | 1 fila | OK |
| 2.26 | AD reporta un avance (40) | ERROR | «Los avances los reporta la dependencia responsable…» | OK |
| 2.27 | E2 reporta avance de una acción ajena | ERROR | «Solo puedes reportar avances de las acciones de tu dependencia» | OK |
| 2.28 | E1 reporta y pide autovalidarse (`p_validar`) | ERROR | «Un avance lo valida otra persona…» | OK |
| 2.29 | E1 reporta avance 6 de 10 con radicado ORFEO | OK | OK (id creado) | OK |
| 2.30 | E1 cambia el avance de la acción directo (hallazgo ya validado) | ERROR | 0 filas (bloqueado por la RLS, sin mensaje) | OK tras 2.30b-d |
| 2.30b | (complementaria) E1 crea una acción con avance 9 | se fuerza a 0 | 0.00 | OK |
| 2.30c | (complementaria) E1 cambia el avance directo con el hallazgo en borrador | ERROR | «El avance de una acción solo cambia validando un reporte de avance» | OK |
| 2.30d | (complementaria) CI cambia el avance directo | ERROR | el mismo mensaje | OK |
| 2.31 | CI valida el avance | OK | OK | OK |
| 2.32 | La acción queda con avance 6 | 6 | 6 | OK |
| 2.33 | E1 registra una prórroga | ERROR | violates row-level security policy | OK |
| 2.34 | CI registra una prórroga ya «concedida» directo (44) | ERROR | «Una prórroga se registra como «solicitada»…» | OK |
| 2.35 | CI registra la prórroga solicitada | OK | OK | OK |
| 2.36 | E1 edita la prórroga | 0 filas | 0 filas | OK |
| 2.37 | CI cambia el plazo pedido directo (44) | ERROR | «La respuesta de una prórroga se registra solo con su función…» | OK |
| 2.38 | E1 resuelve la prórroga | ERROR | «Solo el Super administrador o Control Interno registran prórrogas» | OK |
| 2.39 | CI registra la respuesta (concedida; avance 60 % > 50 %) | OK | OK | OK |
| 2.40 | La fecha fin de la acción pasa a la fecha pedida | 2027-02-16 | 2027-02-16 | OK |
| 2.41 | E1 ve el plan donde tiene hallazgos | 1 | 1 | OK |
| 2.42 | E2 no ve el plan ajeno | 0 | 0 | OK |

Sobre la 2.30: se esperaba un mensaje de error y PostgreSQL devolvió 0 filas, porque con el hallazgo ya validado la
política `pm_acc_upd` no deja a la dependencia tocar la acción (la fila no se cambia; la 2.32 confirma que el avance
quedó en el valor validado). Las pruebas 2.30b-d muestran que la guarda `pm_acciones_guard` también rechaza el cambio
cuando la política sí lo deja pasar. No es un hallazgo: el cambio queda bloqueado en los dos caminos.

### 2.3 Cuentas

| # | Paso | Esperado | Obtenido | Resultado |
|---|---|---|---|---|
| 3.1 | IN (inactiva) lee requerimientos, planes, dependencias, config y directorio | 0 | 0 | OK |
| 3.2 | AD activa una cuenta por la API directa (48) | ERROR | «Una cuenta inactiva solo se activa con «Activar» en Gestión de cuentas» | OK |
| 3.3 | E1 se cambia el rol a admin | 0 filas | 0 filas | OK |
| 3.4 | AD sin segundo factor (aal1) (27) | sin rol, 0 | sin rol, 0 | OK |
| 3.5 | E1 lee la auditoría | 0 | 0 | OK |

### 2.4 Auditoría

| # | Paso | Esperado | Obtenido | Resultado |
|---|---|---|---|---|
| 4.1 | Las escrituras dejaron filas de auditoría | más filas | +30 filas | OK |
| 4.2 | Hay filas de las 7 tablas escritas (requerimientos, alertas, planes, hallazgos, acciones, avances, prórrogas) | 7 | 7 | OK |
| 4.3 | El cierre quedó a nombre de la cuenta que cerró (no «sistema») | true | true | OK |
| 4.4 | `verificar_cadena_auditoria()` como CI, con las filas nuevas | (t, …) | (t, 96) | OK |
| 4.5 | Eslabones rotos / huellas distintas (consulta directa) | 0/0 | 0/0 | OK |
| 4.6 | AD intenta modificar la auditoría | ERROR | permission denied for table audit_log | OK |

## 3. control-entes-prueba: conteos antes y después (iguales)

| Dato | Antes | Después |
|---|---|---|
| auth.users / profiles / activos | 11 / 11 / 8 | 11 / 11 / 8 |
| requerimientos / alertas_log | 1 / 0 | 1 / 0 |
| planes / hallazgos / acciones / avances / prórrogas | 1 / 3 / 3 / 1 / 0 | 1 / 3 / 3 / 1 / 0 |
| audit_log (filas / id máximo) | 66 / 95 | 66 / 95 |
| storage.objects | 1 | 1 |
| dependencias / entes / eventos / cuentas_eventos / notificaciones | 30 / 10 / 0 / 1 / 0 | 30 / 10 / 0 / 1 / 0 |
| eslabones rotos / huellas distintas | 0 / 0 | 0 / 0 |
| restos «qa.» / «2026QA» / «2026/qa_ficticio» | — | 0 |

---

## 4. Servicios

| # | Prueba | Esperado | Obtenido | Resultado |
|---|---|---|---|---|
| C.1 | `GET …/control-entes/v3/` | 200 y carga el JS | 200 (857 bytes); `assets/index-BCl5_8re.js` 200, 1 050 751 bytes, `application/javascript` | OK |
| C.2 | El JS publicado apunta al proyecto de producción | solo `xnerfqmjgunqddpwpoep` | 1 mención, solo ese proyecto | OK |
| C.3 | `GET …/control-entes/` (raíz, 2.x retirada que redirige a /v3/) | 200 | 200 | OK |
| C.4 | Dirección vieja `sentisalud.github.io/control-entes/` | aviso de traslado | 200, título «La aplicación se trasladó · Control de Entes · Alcaldía de Cali»; huellas index abb3a562…, sw.js 04d03f33… (iguales a las del plan) | OK |
| C.5 | Render `/salud` | 200 ok | 200 `{"estado":"ok","version":"0.1.0"}` en 0,65 s | OK |
| C.6 | Render `/salud/lista` | base ok | 200 `{"estado":"lista","base":"ok"}` | OK |
| C.7 | Render `/api/v1/requerimientos` sin token | 401 | 401 | OK |
| C.8 | Producción `/auth/v1/settings` con la clave publicable | disable_signup true | `disable_signup:true`, `mailer_autoconfirm:false` | OK |
| C.9 | `gestion-cuentas` sin sesión | 401 | 401 «Sesión no válida» | OK |
| C.10 | Funciones desplegadas | gestion-cuentas v8 | gestion-cuentas v8 (ezbr b7d33477…), respaldo v7 (ezbr 90aad92e…), resumen-semanal v6; las 3 con verify_jwt false | OK (ver QA-3) |
| C.11 | cron.job | respaldo diario activo, resumen inactivo | jobid 2 `0 4 * * *` activo; jobid 1 `0 12 * * 1` inactivo | OK |
| C.12 | Últimas 3 corridas del respaldo | succeeded | 6, 7 y 8-dic 04:00 UTC: succeeded | OK |
| C.13 | Copia de anoche en el depósito `respaldos` | existe | `respaldo_2026-12-07_2300.json.gz`, 414 KB (8-dic 04:00:08 UTC); también 12-06 y 12-05 de 414 KB; 10 copias en total; eventos 12-14 «Copia de seguridad creada» (info) | OK |
| C.14 | Asesor de seguridad: nada nuevo grave | sin errores | 0 de nivel ERROR; 4 grupos WARN ya conocidos (sección 5) | OK |
| C.15 | Asesor de rendimiento tras el 49 | sin avisos de RLS por fila | 0 avisos `auth_rls_initplan`; quedan 7 WARN de políticas permisivas múltiples y 22 INFO de índices sin uso | OK |

## 5. GitHub

| # | Prueba | Esperado | Obtenido | Resultado |
|---|---|---|---|---|
| D.1 | Comprobaciones del último commit de main (ccf4d49) | todas en verde | 9/9 success: backend-puerta, publicar, contenedor, calidad (UTC), calidad (America/Bogota), frontend (UTC), frontend (America/Bogota), pruebas, cambios | OK |
| D.2 | Comprobaciones obligatorias de main | las 4 acordadas | pruebas, frontend (America/Bogota), frontend (UTC), backend-puerta | OK |
| D.3 | Últimas ejecuciones en main | en verde | Frontend 3.0, Pruebas y Backend de ccf4d49: success; 6 ejecuciones de «Backend · prueba de carga (B-44)» de 2505b7b: success | OK |

Asesor de seguridad de producción (8-dic-2026 23:40 UTC), todo nivel WARN y ya conocido:
- `function_search_path_mutable` (15): funciones de guarda y utilidades SIN security definer (pm_*_guard, req_cierre_guard,
  org_key, pm_touch, pm_interno…). Riesgo bajo; ver QA-2.
- `extension_in_public` (1): pg_net en `public` (ya anotado en CLAUDE.md; ce_app y pg_net se deciden con DATIC).
- `authenticated_security_definer_function_executable` (21): las funciones que la app llama por diseño (cerrar,
  escalar, planes, auditoría). No aparece ninguna ejecutable por `anon` (lo que quitó el 45).
- `auth_leaked_password_protection` (1): solo en plan Pro; se decide con DATIC (F-1).

---

## 6. Hallazgos

Ningún hallazgo alto ni medio. La aplicación, tal como está hoy en producción, da a cada rol exactamente lo que le toca.

| Id | Severidad | Hallazgo | Evidencia | Propuesta |
|---|---|---|---|---|
| QA-1 | Informativo | No hay ninguna cuenta **alcalde** activa en producción: ese rol no se pudo probar con una cuenta real. | `profiles`: admin 1+1 inactivo, control_interno 1, enlace 1, secretario 1 activo + 27 inactivos; 0 alcalde | Por verificar cuando exista una cuenta; sus políticas son las de supervisión. |
| QA-2 | Bajo | 15 funciones sin `search_path` fijo (asesor de Supabase). Ninguna es security definer, así que corren con los permisos de quien las llama. | `get_advisors` security, lint 0011 | Fijar `set search_path = public` en un script futuro (sin cambio de comportamiento). |
| QA-3 | Informativo | La función `respaldo` figura como **versión 7** en producción; CLAUDE.md anota la v6 del 5-dic. Su huella ezbr 90aad92e… es la misma anotada, así que el código es el mismo. | `list_edge_functions` | Por verificar quién y cuándo la volvió a publicar (posible redespliegue idéntico); anotarlo. |
| QA-4 | Bajo | Cuando una dependencia intenta agregar una acción a un hallazgo ajeno, el rechazo es correcto pero el mensaje es «La acción no corresponde al plan de su hallazgo» (la guarda no ve el hallazgo ajeno por la RLS), lo que puede confundir. | Paso 2.10 | Mensaje más claro en un script futuro o en la 3.0; no hay riesgo de datos. |
| QA-5 | Informativo | `anon` conserva permisos de tabla de Supabase (SELECT/INSERT/UPDATE/DELETE) en entes, dependencias, profiles, requerimientos, config y v_cumplimiento_organismo; la RLS no tiene políticas para `anon`, así que lee 0 filas y no puede escribir. | `has_table_privilege('anon', …)`; A.23 y A.25 | Quitar esos permisos en un script futuro (defensa en profundidad). |

Pendientes que no se pueden probar sin la app y una persona (siguen «por verificar», ya anotados en CLAUDE.md): crear y
resolver una prórroga real, cerrar un requerimiento con PDF real, «Activar» en Gestión de cuentas en producción, y la
primera fila nueva de auditoría con el celular oculto.

---

## 7. Anexo: SQL de los flujos en control-entes-prueba

Se ejecutó en una sola llamada `begin; … rollback;` (69 pasos) y una segunda de 3 pasos complementarios (2.30b-d) con la
misma función auxiliar. Función auxiliar:

```sql
create function pg_temp.paso(p_uid uuid, p_aal text, p_sql text) returns text language plpgsql as $f$
declare r text;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated', 'aal', p_aal)::text, true);
  execute 'set local role authenticated';
  begin
    execute p_sql into r;
    r := 'OK:' || coalesce(r, 'null');
  exception when others then
    r := 'ERROR:' || sqlerrm;
  end;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  return r;
end $f$;
```

Ejemplo de paso (1.11, cierre con PDF ajeno):

```sql
v := pg_temp.paso(s1, 'aal1', format($q$select (public.cerrar_requerimiento(%L, '9990000000001', %L,
       '2026/qa_ficticio_ajeno_1.pdf', repeat('a', 64))).estado$q$, r1, hoy));
```

Simulación de rol en producción (solo lectura):

```sql
begin;
select set_config('request.jwt.claims', json_build_object('sub', (select id from public.profiles where left(id::text, 8) = '<id>'),
       'role', 'authenticated', 'aal', 'aal2')::text, true);
set local role authenticated;
select json_build_object('req', (select count(*) from requerimientos), …);
rollback;
```
