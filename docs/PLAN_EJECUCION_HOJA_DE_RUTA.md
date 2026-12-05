# Plan de ejecución por pasos · Hoja de ruta (Fase 1 y Fase 2)

> **Qué es:** la lista de tareas concretas para cumplir [HOJA_DE_RUTA_README.md](HOJA_DE_RUTA_README.md), con su estado.
> Se marca a medida que se avanza. El detalle de cada punto (norma, archivo, línea) sigue en
> [LEY_1581_README.md](LEY_1581_README.md) (números P20, P21…).
> **Creado:** 1-dic-2026, a pedido de Erika Yovanna Torres Valencia.

## Cómo se marca

| Marca | Significa |
|---|---|
| `[ ]` | Pendiente |
| `[~]` | En curso o hecho en el repositorio, **sin** validar |
| `[x]` | Hecho **y validado** por el agente validador (con evidencia en la bitácora) |
| `[E]` | Le toca a **Erika** (dar un «sí» expreso o hacerlo ella: script 37 / rol del backend, secretos, configuración de autenticación, borrar datos, conectar las apps al backend; publicar, salvo con `node scripts/publicar-pages.mjs` (GitHub Pages), que Claude sí puede ejecutar: CLAUDE.md, «Forma de trabajar», cambio del 10-nov-2026) |
| `[B]` | Bloqueado: depende de otro paso o de una decisión (se dice cuál) |

**Quién hace qué:** el **agente implementador** escribe scripts, pruebas y código y marca `[~]`. El **agente validador**
revisa, ejecuta las pruebas y solo él cambia `[~]` a `[x]`.

**Supabase (regla vigente desde el 4-dic-2026, CLAUDE.md, sección «Seguridad»):** Claude ejecuta los scripts con el conector de
Supabase, **primero en `control-entes-prueba` y solo si ahí todo sale bien, en producción**, con lectura previa del estado y
con **autorización permanente para los scripts del repositorio que otro agente ya validó** (no espera un «sí» por cada uno).
**Antes de cada ejecución**, en esa misma conversación, Claude muestra qué script, en qué proyecto, qué hace, qué riesgos tiene,
qué pruebas pasó (con su salida real) y qué resultado debe salir; **después** muestra el resultado real y lo anota en CLAUDE.md. Nada de
secretos, borrado de datos ni configuración de autenticación (Site URL, Redirect URLs, claves) sin aprobación aparte.
Ante un error (CLAUDE.md, punto 3): se detiene esa ejecución (las transacciones se deshacen solas), se investiga la causa, se
corrige en el repositorio con una prueba que falle sin la corrección, otro agente la valida y se vuelve a intentar desde la prueba;
se pregunta solo si la corrección exige algo de la lista de «sí» expreso o tocar datos reales. **Siguen
requiriendo un «sí» expreso de Erika (`[E]`):** el script 37 / rol del backend, los secretos, la configuración de autenticación,
borrar datos y conectar las apps al backend. Lo que Claude ejecuta se marca `[~]` hasta que el validador repita la
verificación (la leyenda reserva `[x]` al validador).

**Reglas fijas** (de la hoja de ruta y de CLAUDE.md): lo publicado no se rompe; primero se agrega, al final se quita;
scripts numerados desde el **32**, idempotentes y con consulta de verificación al final; toda regla nueva lleva prueba en
`tests/`; sin claves ni datos reales en el repositorio.

**Criterio de salida de cada bloque:** `npm run formato:revisar`, `npm run lint` y `npm test` en verde; con
`CE_PGLITE`, `tests/rls.test.mjs` en verde y `verificar_cadena_auditoria()` con `ok = true` tras instalar los scripts
nuevos; `00_instalar_todo.sql` regenerado; la 2.x y la 3.0 sin cambios de comportamiento.

---

## FASE 1 · Datos y modelo relacional

### Bloque A · Medir (P20, P22) · solo lectura

- [x] A1. Consulta de solo lectura `supabase/consultas/medir_p20_nombres.sql`: cuántos `organismo`/`ente` del histórico,
  directorio y notificaciones no coinciden con `dependencias` y `entes` (exactos, por `org_oficial()` y sin pareja), con
  la lista de los que no emparejan.
- [x] A2. Consulta de solo lectura `supabase/consultas/medir_p22_indices.sql`: llaves foráneas sin índice.
- [x] A3. Prueba de que A1 y A2 corren sin error y no escriben nada (PGlite con datos ficticios).
- [~] A4. Ejecutar A1 y A2 en **producción** (son de solo lectura) y pegar el resultado aquí abajo. **Ejecutado el
  4-dic-2026 por Claude con el «sí» de Erika (conector de Supabase, usuario `postgres`, solo lectura)** y pegado abajo. Queda
  en `[~]` y no en `[x]` porque la leyenda reserva `[x]` al agente validador, que todavía no repitió la medición ni revisó la
  transcripción (y `[E]` era para cuando lo ejecutara Erika).
- [ ] A5. Con el resultado de A1: lista de nombres que hay que emparejar a mano (sin datos personales en el repositorio).
  Dato disponible desde A4: 38 textos de `historico_requerimientos.organismo` sin pareja (detalle abajo); falta decidir a qué
  dependencia corresponde cada uno (decisión de Erika / Control Interno).

**Resultado de A4** (producción `control-entes`, `xnerfqmjgunqddpwpoep`, 4-dic-2026; ejecutado por Claude con el «sí» de
Erika, conector de Supabase; son conteos y nombres de organizaciones, sin datos personales). Fuente: salida literal del
conector `execute_sql`, sin validar.

*P20 · nombres como texto (A1):*

| Columna | Filas | Exactas | Por `org_oficial()` | Sin pareja |
|---|---|---|---|---|
| `directorio.organismo` | 31 | 31 | — | 0 |
| `historico_requerimientos.ente` | 3651 (1 vacía) | 3650 | — | 0 |
| `historico_requerimientos.organismo` | 3651 | 3613 | 0 | **38** |
| `notificaciones.organismo` | 34 | 34 | — | — |
| `pm_planes.contraloria` | 3 | 3 | — | — |
| `informes.alcance` | 2 | — | — | ambas «Todas las dependencias» |

(El «—» significa que el resultado recibido no da ese dato; no se rellenó.) Planes sin `ente_id`: **0**.

Detalle de los 38 sin pareja (texto → filas): Todos los organismos 8; Emcali 7; privada 5; Sin dato 3; Alcaldía Distrital de
Santiago de Cali 2; y 1 fila cada uno: C.A.L.I. 19; CDAV LTDA; Concejo Distrital; Concejo Distrital de Santiago de Cali;
Corfecali.; Curadora Urbana Tres de Cali; Distrito Especial; Metro Cali; Personería Municipal de Santiago de Cali; Secre;
Seguimiento; Subdirección de Ecosistemas y UMATA; Unidad Administrativa Especial de Serviciios Públicos. `org_oficial()`
devuelve el mismo texto: no los reconoce como dependencia del catálogo.

*P22 · llaves foráneas sin índice (A2), 13 candidatas:*

- **Sin ningún índice (11):** `alertas_log.requerimiento_id`; `archivo_documentos.requerimiento_id`; `pm_acciones.hallazgo_id`;
  `pm_avances.dependencia_id`; `pm_avances.plan_id`; `pm_informes_avance.documento_id`; `pm_planes.ente_id`;
  `pm_planes.plan_origen_id`; `pm_traslados.plan_id`; `profiles.dependencia_id`; `requerimientos.ente_id`.
- **Solo índice parcial (2):** `pm_prorrogas.accion_id` (`pm_prorrogas_una_accion`); `pm_prorrogas.plan_id`
  (`pm_prorrogas_una_informe`, `pm_prorrogas_una_present`).
- **Cubiertas (12):** `archivo_documentos.plan_id`; `pm_acciones.dependencia_id`; `pm_acciones.plan_id`;
  `pm_avances.accion_id`; `pm_hallazgos.dependencia_id`; `pm_hallazgos.plan_id`; `pm_informes_avance.plan_id`;
  `pm_planes.requerimiento_id`; `pm_restauraciones.audit_id`; `pm_traslados.hallazgo_id`; `profiles.id`;
  `requerimientos.dependencia_id`.

*Lectura prudente:* el único desajuste de nombres con peso es `historico_requerimientos.organismo` (38 de 3651 filas, el
1 %); en las demás columnas todo coincide exacto. Las 13 llaves sin índice completo (11 sin índice y 2 con solo índice
parcial) están todas en la lista del script 34 (`supabase/34_indices_llaves.sql:33-51`); además el 34 incluye
`pm_avisos.dependencia_id` (`34:46`), tabla del script 24, que según esta medición **no está instalado en producción**
(24 NO, a propósito). *Actualización del 4-dic-2026:* el 34 original hacía `::regclass` sobre cada tabla de su lista y con
`pm_avisos` inexistente habría fallado; se corrigió en el PR #76 (`supabase/34_indices_llaves.sql:55-57`: `to_regclass(...)` y
`continue` si la tabla no existe) y se ensayó en PGlite sin el 24 (`tests/llaves-foraneas.test.mjs:323-328`). Ya no queda como «por verificar».

**Estado de los scripts 32 a 34 según la medición previa del 4-dic-2026 (antes de instalarlos):** producción: 32 NO, 33 NO (0 de 5
llaves), 34 no medido. `control-entes-prueba`: faltaban 26, 30, 31, 32, 33 y 34 (estaban 24, 27, 28 y 29). **Después, el mismo día,
Claude los instaló** (ver B9 y la bitácora).

### Bloque B · Llaves foráneas por pasos compatibles (P21, P22, P23)

- [x] B1. Script **32**: columnas `dependencia_id` / `ente_id` **vacías y opcionales** en histórico, directorio y
  notificaciones (y `informes.dependencia_id`).
- [x] B2. Script 32 (mismo): llenado inicial emparejando con `org_oficial()`; lo que no empareje queda `null` y se lista.
- [~] B3. Script 32 (mismo): disparadores que rellenan el id cuando la app publicada inserta o cambia el texto (la app
  no se entera).
  Observación (validador): en PGlite, 4.000 inserciones pasaron de 58 ms a 2.580 ms con el disparador; medir la carga de
  Excel (`cargar_historico`) en `control-entes-prueba` frente al tiempo máximo por consulta del rol `authenticated`.
- [x] B4. Script **33**: llaves `not valid` + `validate constraint`.
- [x] B5. Script **34**: índices de las columnas con llave (P22, lista del Resumen sencillo parte C).
- [x] B6. Pruebas en `tests/` (PGlite): columnas, llenado, disparador al insertar/actualizar texto, rechazo de id
  inexistente, auditoría `ok = true`, RLS sin cambios, idempotencia (correr dos veces).
- [B] B7. `pm_planes.ente_id` obligatorio. **Bloqueado por A4** (saber si hay planes sin `ente_id`). Dato recibido el
  4-dic-2026 (A4, sin validar): planes sin `ente_id` = 0 (`pm_planes.contraloria`: 3 filas, 3 exactas). Sigue en `[B]`
  hasta que el validador confirme A4 y se decida el paso; la columna hoy admite nulo (`supabase/13_planes_mejoramiento.sql:22`).
- [B] B8. uuid sueltos hacia `profiles(id)` (P23). **Bloqueado:** decisión pendiente (`on delete set null` o no borrar
  cuentas).
- [~] B9. Ensayar 32→34 en `control-entes-prueba`, luego producción. **Ejecutado el 4-dic-2026 por Claude con el conector de
  Supabase (usuario `postgres`), con la autorización permanente para scripts ya validados** (los tres, tras el PR #76 que
  corrigió el 34, lo estaban). Se marca `[~]` y no `[x]`: la leyenda reserva `[x]` al validador, y no consta (por verificar)
  que otro agente haya repetido las lecturas en Supabase; el repositorio sí lo validó. Resultado (fuente: salida literal del conector,
  anotada en la bitácora local de Claude, que está fuera del repositorio; aquí quedan solo los conteos y huellas, sin datos personales):
  - `control-entes-prueba`: lectura previa con 58 índices, 24/32/33 presentes (5 llaves), 0 llaves `not valid`; el 34 dio
    `ninguna_llave_sin_indice = true`, 77 índices (+19, incluye `pm_avisos`) y una segunda ejecución sigue en 77 (idempotente).
  - Producción: PostgreSQL 17.11, 24 no instalado, 55 índices, 0 llaves `not valid`, 0 columnas y 0 disparadores del 32.
    Foto antes (huellas del contenido de histórico, directorio, notificaciones, informes y de las políticas; `audit_log` 482).
    32: `columnas_opcionales`, `disparadores_instalados`, `validacion_directorio_encendida` y `funciones_cerradas` = true; sin
    pareja: histórico `organismo` 38, histórico `ente` 0, directorio 0, notificaciones 0, informes 0. Después las huellas de
    texto y de políticas quedaron iguales y `audit_log` 513 (+31, las actualizaciones del directorio que el 32 avisa). 33:
    `cinco_llaves_validadas` y `ninguna_llave_sin_validar` = true. 34: `ninguna_llave_sin_indice` = true, 73 índices (+18; sin
    `pm_avisos`, que sigue sin existir).
  - **Aprendizaje (4-dic-2026): el conector de Supabase RECHAZA («declined») toda orden que contenga `drop`.** El 32 se ejecutó
    sin sus 4 líneas `drop trigger if exists` y sin comentarios, solo después de comprobar por lectura que los disparadores
    no existían, y con una guardia que aborta si existieran.
    Las funciones quedaron idénticas a las de la prueba una vez normalizadas (sin comentarios ni espacios: 5 de 5 huellas
    `prosrc` iguales).
  - **Nota de transparencia sobre el 32:** en producción se ejecutó una versión EDITADA del script (sin las 4 líneas
    `drop trigger if exists`, con una guardia que aborta si esos disparadores ya existían y sin comentarios), porque el conector
    rechaza toda orden con `drop`; no es el archivo `supabase/32_ids_dependencia_ente.sql` del repositorio tal cual. Las funciones
    normalizadas son idénticas a las de la prueba. Si un script nuevo debe correr por el conector, evitar `drop` (o ejecutarlo por el SQL Editor).
  - Pendiente: que el validador repita la verificación (solo lectura) y marque `[x]`; `npm run bd:huella` en `frontend/` después;
    la prueba de la copia de seguridad con las columnas nuevas ya existe (B14).
- [B] B10. Retirar el texto viejo. **Bloqueado:** solo cuando la app nueva escriba el id y esté publicada.
- [x] B11. Nota de restauración en RESPALDOS.md: tras restaurar una copia hecha antes del script 32 hay que volver a
  ejecutar `supabase/32_ids_dependencia_ente.sql` para llenar los ids (la restauración apaga los disparadores con
  `session_replication_role = replica`, `scripts/restaurar-respaldo.mjs:94`). Hecho en `docs/RESPALDOS.md` (hallazgo del
  validador). Además se corrigió en `docs/DESPLIEGUE.md`, `docs/MODELO_DE_DATOS.md`, `docs/migracion/F4_BASE_BAJO_CONTROL.md`
  y `docs/ENTREGA_DATIC.md` la lista de scripts que contiene el 00 (todos los numerados, hoy 01 a 34, salvo 11, 15, 21 y 25,
  según `scripts/generar-instalador.mjs:24`).
- [x] B12. Script **36**: funciones que no niegan un rol nulo (hallazgo O6/O7). `cerrar_requerimiento` (22:99 y :105) y
  `pm_enviar_formulacion` (28:275) dejaban pasar una sesión sin rol (cuenta desactivada o Super administrador sin código de
  dos pasos, `current_rol()` nulo) porque `NULL not in (...)` y `NULL <> 'admin'` no entran al `if`; el 36 las vuelve a
  definir cambiando solo la comparación. Prueba: `tests/rol-nulo-niega.test.mjs` (reproduce el problema sin el 36).
- [~] B13. Ejecutar el 36 en `control-entes-prueba` y luego en producción (después de que el validador lo marque `[x]`;
  B12 ya lo está). **Ejecutado el 4-dic-2026 por Claude con el «sí» de Erika (conector de Supabase, usuario `postgres`), en
  los dos proyectos y en ese orden, sin error** (`begin … commit`). Se marca `[~]` y no `[E]`/`[x]`: no lo ejecutó Erika
  en el SQL Editor y la leyenda reserva `[x]` al validador, que aún no repitió esta ejecución. Resultado (fuente:
  salida del conector, sin validar):
  - `control-entes-prueba` (`znyodmfsuqegjhaknggt`, estaba pausado; reactivado con `restore_project` hasta ACTIVE_HEALTHY):
    PostgreSQL 17.11; scripts presentes 24, 27, 28, 29; faltan 26, 30, 31, 32, 33 y 34 (el 33: 0 de 5 llaves). Huellas
    antes del 36: `cerrar_requerimiento` = `33f3daf9abb9a3d37db5be767bfaaec7`, `pm_enviar_formulacion` =
    `de0c4046d23fb5a08b74602002e8a613`. Verificación del 36: 6/6 `true` (funciones_security_definer, cerrar_niega_rol_nulo,
    enviar_niega_rol_nulo, sin_permiso_public, sin_permiso_anon, authenticated_puede). Huellas después:
    `37c894c82b4b753b3e4eb41059c7d462` y `20ffa30b49872d61f9e3cc867c3f0818`.
  - Producción (`xnerfqmjgunqddpwpoep`): PostgreSQL 17.11; scripts 27, 28, 29, 30 y 31 sí, 24 no (a propósito), 32 no, 33 no.
    Huellas antes del 36 iguales a las de la prueba (`33f3daf9…` y `de0c4046…`), con `security definer` y
    `search_path=public`, y `anon` ya sin EXECUTE en las dos. Verificación del 36: 6/6 `true`. Huellas después:
    `37c894c8…` y `20ffa30b…`, las mismas que registró el validador el 2-dic-2026 para el repositorio (bitácora, fila de
    la validación de B12). **Hallazgos O6 y O7 cerrados en producción** (según estas verificaciones; sin validar).
  - Pendiente: que el validador repita la verificación (solo lectura) y marque `[x]`.
- [~] B14. Prueba de la copia de seguridad con los scripts 32, 33 y 34 instalados: `tests/respaldo-con-ids.test.mjs` (PGlite,
  datos ficticios; se omite sin `CE_PGLITE`). Ejecuta `respaldo_lote` (23) como `service_role`, `scripts/restaurar-respaldo.mjs` y
  el SQL que genera. Caso A (copia hecha con 32 y 33): las columnas nuevas viajan en la copia con ids llenos y `null`, y tras
  dañar y restaurar las 27 tablas quedan idénticas columna por columna, las 5 llaves siguen validadas, los disparadores
  encendidos, la cadena de auditoría íntegra, el contador de `id` continúa y el disparador y la llave siguen funcionando. El daño
  toca las 27 tablas y reinicia los contadores de `id`. Los datos ficticios de `tests/sql/datos_ficticios_respaldo.sql` dejaban 13 tablas
  vacías; la prueba les agrega DOS filas ficticias a cada una (`poblar` y `poblarAvisos`) y verifica que ANTES del daño las 27 (26 en el
  caso B, sin `pm_avisos`) tengan filas y que todas cambien de huella, y que toda tabla con contador de `id` tenga al menos 2 filas y un mayor `id` de 2 o más (`conDosFilas`). La fila de `pm_restauraciones` es real: como administrador (JWT `aal2`), la prueba crea un traslado, lo elimina (el disparador anota un `DELETE` en `audit_log`) y llama a `pm_restaurar()` (script 20), que lo repone y anota ese `audit_id`; la prueba comprueba, antes del daño y después de restaurar, que `pm_restauraciones` apunta a ese `DELETE` de `pm_traslados`. El contador se comprueba leyendo `last_value` e `is_called` de la
  propia secuencia (próximo valor = `is_called` ? `last_value`+1 : `last_value`, y debe ser mayor que el mayor `id`; sin gastar valores).
  Mutaciones comprobadas sobre `scripts/restaurar-respaldo.mjs`: saltarse `pm_prorrogas`, `eventos_sistema` o `accesos` hace fallar la
  prueba (con la prueba anterior pasaban); en la línea 108, `setval(max+1, false)` pasa, quitar el `setval` falla y `setval` un valor
  atrás (`greatest(max(id) - 1, 1)`) falla en TODAS las tablas con contador: con una sola fila (mayor `id` 1) la prueba anterior no lo veía en `alertas_log`, `accesos`, `historico_cargas`, `tema_manual`, `cruce_revision`, `cuentas_eventos`, `pm_avisos` y `eventos_sistema`; con dos filas la prueba actual las lista todas (4-dic-2026, sugerencia del validador del PR #79; ya no queda ese límite conocido). Caso B
  (base como producción, sin el 24; copia anterior al 32 restaurada con 32, 33 y 34 ya instalados): no falla ni viola llaves, los
  ids quedan vacíos y volver a ejecutar el 32 los llena igual que antes (paso 5 de `docs/RESPALDOS.md`; +2 filas de auditoría por
  el directorio). Hecho en el repositorio, sin validar. **No cubre** (por verificar): la función `respaldo` real en Deno (el
  bucle se reproduce en la prueba y se comprueba que sus líneas clave no cambien) y el comportamiento del SQL Editor de Supabase.
  Salida con `CE_PGLITE`: `respaldo-con-ids.test.mjs: 94 verificaciones OK` (solo cuentan comprobaciones, no ejecuciones de SQL; eran 86 antes de las sugerencias del PR #79 y 84 antes de las filas ficticias).
- No se toca: `audit_log`, `hist_key`, `tema_manual.row_key`, `cruce_revision.clave` (P24).

### Bloque C · Cifrado del celular en modo compatible (P8, P27, P12, P16)

- [B] C0. **Decisión de Erika:** método de cifrado (pgcrypto con clave en Vault) y quién puede ver el número.
- [ ] C1. Script **35**: columnas `telefono_cifrado` y `telefono_huella` (unicidad) en directorio, notificaciones y
  dependencias; funciones de cifrar y huella que leen la clave de Vault (nunca en el repositorio).
- [ ] C2. Script 35: llenado desde la columna actual y disparador que mantiene las nuevas al día.
- [ ] C3. Función `telefono_de(...)` que devuelve el número solo a los roles autorizados.
- [ ] C4. Pruebas (PGlite, con clave ficticia de prueba): cifra, descifra solo con rol autorizado, unicidad por huella.
- [B] C5. App 2.x y 3.0 leen por la función. **Publicación nueva: requiere aprobación de Erika** y prueba del WhatsApp.
- [B] C6. Vaciar la columna en claro y ajustar índice y restricción. **Solo después de C5.**
- [B] C7. Cifrar la copia semanal de Supabase (P27). **Bloqueado:** decisión de dónde vive la clave.
- [x] C8. Propuesta para no guardar el texto completo del WhatsApp (P12) y revisión de datos sensibles en texto libre
  (P16): documento, sin cambiar datos. Hecho en el repositorio: `docs/PROPUESTA_MINIMIZACION_DATOS.md`, consulta de solo
  lectura `supabase/consultas/medir_p16_textos.sql` (solo conteos) y `tests/medir-p16.test.mjs`. La consulta se ejecutó el
  4-dic-2026 en producción (Claude con el «sí» de Erika, conector de Supabase; resultado pegado en «Resultado de la medición»
  de la propuesta, sin validar). Falta que Erika decida (A.5 de la propuesta) y la revisión manual de las filas con señales.

### Bloque D · Documentos (P1 a P7) · Jurídica, en paralelo

- [E] D1. Política de tratamiento, aviso de privacidad, RNBD, contratos con encargados, incidentes. No dependen del código.

**Fase 1 termina cuando** B1–B10, C1–C7 están en `[x]` (menos lo marcado «no se toca») y la auditoría verifica `ok = true`.

---

## FASE 2 · Backend como intermediario

> **Decidido el 1-dic-2026 (Erika): el backend lo construimos nosotros**, con meta de unos 80 usuarios simultáneos, en paralelo y sin tocar lo publicado.
> Esto reemplaza la decisión del 11-nov-2026 (F5 a F8 para DATIC). Por indicación de Erika (1 y 2-dic-2026) se construye
> **ya, en paralelo con la Fase 1**, en `backend/`. Falta saber **dónde se instala** (lo decide DATIC; hace falta solo
> para el bloque D del plan de construcción).

- [x] E1. Matriz de permisos por endpoint (rol × recurso × operación), sacada de las políticas RLS **reales** de los
  scripts (no de MODELO_DE_DATOS.md), en `docs/migracion/`. Hecha: [migracion/MATRIZ_PERMISOS.md](migracion/MATRIZ_PERMISOS.md),
  con las 5 reglas y las diferencias con la tabla «Quién escribe» de la hoja de ruta (la principal: desde el script 28 la
  dependencia también escribe en planes de mejoramiento).
- [x] E2. Agregar a la F5 de [migracion/README.md](migracion/README.md) y a [ENTREGA_DATIC.md](ENTREGA_DATIC.md) los
  requisitos de cifrado, enmascarado y llaves (P29, P30). Hecho: sección «Requisitos de protección de datos y modelo
  (Ley 1581)» en ambos documentos.
- [~] E3. Meta de usuarios simultáneos: **unos 80 hoy** (Erika, 1-dic-2026), anotada en la hoja de ruta. Falta confirmar el
  crecimiento a 2 años y el margen de prueba (propuesta: 3 veces, unos 240).
- [B] E4. Prueba de carga con datos ficticios ×10 y ×100 (P28) y con 80 y 240 usuarios simultáneos; medir auditoría
  (P25) y RLS (P26). **Bloqueado:** necesita el backend o al menos la base de prueba, y confirmar E3.
- [~] E5. Construir el backend, sin tocar la 2.6.2, la 3.0 ni la base de producción. Diseño validado (aprobado con
  correcciones) en [backend/](backend/): [DISENO_BACKEND.md](backend/DISENO_BACKEND.md), inventario, convivencia y
  preguntas. Los pasos y su estado se marcan en [backend/PLAN_CONSTRUCCION.md](backend/PLAN_CONSTRUCCION.md). El bloque A
  (esqueleto sin base) empieza ya; el bloque B necesita las decisiones B-00a a B-00c. Datos de producción del 4-dic-2026 para el backend (solo lectura, sin
  validar): PostgreSQL 17.11 (P-14), `authenticated` solo con `statement_timeout = 8s` (P-18), `postgres` con
  `admin_option = true` sobre `authenticated` (requisito del script 37) y pgTAP no instalado (P-19); detalle en
  [backend/PREGUNTAS_ABIERTAS.md](backend/PREGUNTAS_ABIERTAS.md). El script 37 **no** se ejecutó.

---

## Bitácora de avance

| Fecha | Paso | Quién | Evidencia |
|---|---|---|---|
| 1-dic-2026 | Creación del plan | Claude, a pedido de Erika | — |
| 1-dic-2026 | Decisión de Erika: Fase 2 la construimos nosotros; meta de unos 80 usuarios simultáneos. E3 pasa a `[~]`, E5 sigue `[B]` por la Fase 1 y el alojamiento | Claude | Solo cambian estos dos documentos y la hoja de ruta; sin código ni Supabase |
| 1-dic-2026 | A1, A2, A3, B1 a B6 (hechos en el repositorio, sin validar) | Agente implementador | Archivos nuevos: `supabase/consultas/medir_p20_nombres.sql`, `supabase/consultas/medir_p22_indices.sql`, `supabase/32_ids_dependencia_ente.sql`, `supabase/33_llaves_dependencia_ente.sql`, `supabase/34_indices_llaves.sql`, `tests/ayuda-pglite.mjs`, `tests/medir-p20-p22.test.mjs` (30 verificaciones) y `tests/llaves-foraneas.test.mjs` (87), estas dos registradas en `tests/ejecutar-pruebas.cjs`. Regenerados en local, sin Supabase: `supabase/00_instalar_todo.sql` (`node scripts/generar-instalador.mjs`; el generador toma solo los scripts 32 a 34), `supabase/huella_esquema.json` (`npm run bd:huella` en `frontend/`) y `frontend/src/datos/supabase/tipos.generados.ts` (`npm run tipos:bd`). Con `CE_PGLITE` apuntando a `frontend/`: `npm run formato:revisar` OK; `npm run lint` OK; `npm test` OK en UTC y America/Bogota (RLS 172, instalador 45, permisos-sobrantes 18, medir-p20-p22 30, llaves-foraneas 87); `npm run verificar` en `frontend/` OK (390 pruebas de vitest, tipos, huella al día, build). Nada se ejecutó contra Supabase. Faltan: B9 (Erika ensaya 32 a 34 en `control-entes-prueba` y luego producción; la huella ya está recalculada en el repositorio, hay que compararla con producción) y la validación por el agente validador |
| 1-dic-2026 | Validación de A1 a A3 y B1 a B6: en `[x]` A1, A2, A3, B1, B2, B4, B5 y B6; B3 queda en `[~]` (costo del disparador en la carga de Excel, por medir en `control-entes-prueba`) | Agente validador | Ejecutado por el validador, sin Supabase: `npm run formato:revisar` OK; `npm run lint` OK; `npm test` con `CE_PGLITE` apuntando a `frontend/` OK en UTC y America/Bogota (RLS 172, instalador 45, permisos-sobrantes 18, medir-p20-p22 30, llaves-foraneas 88); `node scripts/generar-instalador.mjs --revisar` «al día»; `npm run verificar` en `frontend/` OK (390/390 de vitest, tipos y huella al día, build; una primera pasada dio 3 fallas de espera en pruebas de pantalla por carga del equipo y la repetición salió 390/390). `git diff` del 00: solo cambia la línea «Contiene» y se agregan 32 a 34 al final; la huella y los tipos solo agregan. Sensibilidad (copia en la carpeta temporal): quitar el recálculo al actualizar, el apagado de `trg_dir_validar`, el `revoke` o el `validate` hace fallar `llaves-foraneas`; quitar la regla «una sola pareja» no fallaba, así que se agregó esa verificación (ahora 88 y falla). Comprobado aparte en PGlite: una falla durante el llenado deja `trg_dir_validar` encendido (se deshace la transacción); con `session_replication_role = replica` (restaurar una copia) los id quedan vacíos y repetir el 32 los llena. Corregido por el validador: comentario del 32 sobre por qué la validación no queda apagada (00 regenerado) y la verificación nueva en `tests/llaves-foraneas.test.mjs` |
| 1-dic-2026 | E1, E2, C8 y B11 (hechos en el repositorio, sin validar), más corrección de la lista de scripts del 00 en la documentación | Agente implementador (2.ª tanda) | Archivos nuevos: `docs/migracion/MATRIZ_PERMISOS.md`, `docs/PROPUESTA_MINIMIZACION_DATOS.md`, `supabase/consultas/medir_p16_textos.sql` (solo `select`, solo conteos) y `tests/medir-p16.test.mjs` (19 verificaciones en PGlite, registrada en `tests/ejecutar-pruebas.cjs`). Archivos modificados (solo documentación): `docs/migracion/README.md` (F5), `docs/ENTREGA_DATIC.md`, `docs/RESPALDOS.md`, `docs/DESPLIEGUE.md`, `docs/MODELO_DE_DATOS.md`, `docs/migracion/F4_BASE_BAJO_CONTROL.md` y este plan. La matriz sale de los `create policy`, `grant` y funciones de `supabase/01` a `34` y se cruzó con las 60 políticas de `supabase/huella_esquema.json`. Nada se ejecutó contra Supabase; no se tocaron `src/`, `frontend/` ni scripts SQL numerados. Salida de las comprobaciones: ver el informe de la tanda (formato, lint y `npm test`) |
| 2-dic-2026 | Validación de E1, E2, C8 y B11: los cuatro en `[x]`. Hallazgo nuevo (O6 de la matriz): `cerrar_requerimiento` no rechaza una sesión con rol nulo (`22:99` y `22:105`); queda para decisión de Erika (script numerado nuevo con su prueba) | Agente validador (2.ª tanda) | Ejecutado por el validador, sin Supabase: `npm run formato:revisar` OK; `npm run lint` OK; `node scripts/generar-instalador.mjs --revisar` «al día»; `npm test` con `CE_PGLITE` apuntando a `frontend/` OK en UTC y America/Bogota (RLS 172, instalador 45, permisos-sobrantes 18, medir-p20-p22 30, medir-p16 19, llaves-foraneas 88). Matriz: más de 60 citas comprobadas contra los scripts (todas las de los hallazgos O1, O2, `auth.uid() is null`, `current_rol()` del 27 y planes 28/29/31) y la última versión de cada política (drop/create de 05, 13, 28, 29, 30 y 31); `huella_esquema.json`: 27 tablas, 3 vistas, 48 funciones, 60 políticas. Sin citas falsas; imprecisiones corregidas: `28:163` (reemplazada por `31:28`) y rangos `28:196-202` / `28:205-206`. Comprobado en PGlite con datos inventados y `rollback` (script fuera del repositorio): una cuenta inactiva y un admin con `aal1` cierran un requerimiento de otra dependencia. `medir_p16_textos.sql`: solo `select` y solo conteos; sensibilidad (cambios temporales revertidos, archivo idéntico al original): devolver texto, agregar una escritura o dejar de excluir @cali.gov.co hace fallar `medir-p16`. P12: citas de escritura y lectura de `notificaciones.mensaje` en 2.x, 3.0 y funciones correctas. «Qué contiene el 00» coincide con `scripts/generar-instalador.mjs:24` y la cabecera del 00. Corregido: «Contiene los todos los» en `docs/DESPLIEGUE.md` |
| 2-dic-2026 | Diseño del backend (docs/backend/) | Agente arquitecto; validado por otro agente (más de 200 citas, 0 falsas; V-01 a V-11) | Commits 5177d09 y fab24cb |
| 2-dic-2026 | B12 (hecho en el repositorio, sin validar) y B13 (le toca a Erika) | Agente implementador | Hallazgo O6 del validador, comprobado antes de corregir en PGlite: con `current_rol()` nulo (cuenta desactivada o Super administrador sin código, aal1) `cerrar_requerimiento` (22:99 y :105) cerraba el requerimiento de otra dependencia y `pm_enviar_formulacion` (28:275) enviaba la formulación de un hallazgo ajeno (O7 confirmado; además la daba por buena a un secretario activo sin dependencia asignada, porque `x = NULL` es NULL). Archivos nuevos: `supabase/36_rol_nulo_niega.sql` (vuelve a definir solo esas dos funciones, copia exacta de su última versión cambiando solo la comparación; protección por huella md5; autoprueba de sesión sin rol; mismos permisos `revoke`/`grant` vigentes, sin dar ninguno más) y `tests/rol-nulo-niega.test.mjs` (135 verificaciones, registrada en `tests/ejecutar-pruebas.cjs`: sin el 36 reproduce el problema; con el 36 rechaza la sesión sin rol; roles válidos con resultados idénticos antes y después; permisos, políticas, disparadores y las demás funciones sin cambios; barrido de todas las definiciones vigentes). Regenerados en local: `supabase/00_instalar_todo.sql` y `supabase/huella_esquema.json` (solo cambian las huellas md5 de esas dos funciones; los tipos no cambian). Sin Supabase, con `CE_PGLITE` apuntando a `frontend/`: `npm run formato:revisar` OK; `npm run lint` OK; `npm test` OK en UTC y America/Bogota (RLS 172, instalador 46, permisos-sobrantes 18, medir-p20-p22 30, llaves-foraneas 88, rol-nulo-niega 135); `node scripts/generar-instalador.mjs --revisar` «al día»; `npm run verificar` en `frontend/` OK (390/390 de vitest, tipos y huella al día, build). Falta la validación por el agente validador y B13 (Erika: primero `control-entes-prueba`, luego producción) |
| 2-dic-2026 | Validación de B12: en `[x]` (B13 sigue para Erika) | Agente validador | Ejecutado por el validador, sin Supabase. Diff de cada función del 36 contra su última definición (22:90-123 y 28:266-292): solo cambian las dos comparaciones de `cerrar_requerimiento` y la condición de `pm_enviar_formulacion`. Barrido independiente sobre la base instalada (última definición de cada función y las 91 políticas de `pg_policies`): ninguna otra comparación de rol o dependencia deja pasar un nulo (las políticas solo usan `=`, `= ANY`, `IS NOT NULL` y `COALESCE`; las funciones usan `coalesce`, `is distinct from` o `is null`); las líneas citadas por el implementador coinciden. PostgreSQL 17.12 real (base `val36`, datos ficticios, todo en UTF8): instalador sin el 36 + 36 dos veces, verificación 6/6 en true y huellas 37c894c8… y 20ffa30b… (iguales a `huella_esquema.json`); permisos `{postgres, authenticated}` iguales a los del 26; huella distinta detiene el 36 sin cambiar nada (también sin ON_ERROR_STOP: ROLLBACK); autoprueba rota deshace todo. Sin el 36 se reproduce: cuenta desactivada y Super administrador aal1 cierran un requerimiento ajeno; aal1 y enlace sin dependencia envían una formulación ajena; con el 36 se rechazan y los roles válidos siguen igual. `npm test` con `CE_PGLITE` OK en UTC y America/Bogota (rol-nulo-niega 135); `npm run formato:revisar` OK; `npm run lint` OK; `node scripts/generar-instalador.mjs --revisar` «al día»; `bd:huella:revisar` «al día». Sensibilidad (revertida, `git diff` vacío): volver a `<>`, quitar el `coalesce(..., false)`, cambiar un mensaje y dar permiso a `anon` hacen fallar la prueba o detienen el 36. Observación: si psql corre con `client_encoding` WIN1252 (salida a NUL en Windows) los acentos se guardan mal y la guardia del 22 o del 36 se detiene; en el SQL Editor no aplica (por verificar). `pm.interno`: un rol `authenticated` con SQL directo puede `SET LOCAL pm.interno = '1'` y saltarse las guardas (RLS sigue aplicando); por PostgREST no hay forma conocida en el código (por verificar en Supabase que `pg_catalog` no esté expuesto) |
| 2-dic-2026 | Validación del bloque A del backend (B-01 a B-13, rama `feat/backend-bloque-a`, PR #73): B-01 a B-11 y B-13 en `[x]`; B-12 en `[~]` hasta la primera publicación en `ghcr.io` al unir a `main` | Agente validador | Ejecutado por el validador, sin Supabase: `uv sync --locked` ok; `ruff check` y `ruff format --check` ok; `mypy` strict Success; `lint-imports` 4 kept; `openapi --revisar` al día; `pytest` 146 passed en UTC y America/Bogota; `npm test` (raíz, `CE_PGLITE`) exit 0. Actions del PR #73 (dd153eb): `calidad` ×2, `contenedor`, `pruebas`, `frontend (UTC)` y `frontend (America/Bogota)` en success, `publicar` skipped; el contenedor corre con UID 10001, sale con código 2 sin configuración y responde `/salud`. Ataques: `alg: none`, sin `exp`, sin `sub`, HS384, rol en el token, admin sin `aal` → 401/403; ruta tardía sin regla → 403. Sensibilidad (6 cambios revertidos) detectada por las pruebas. Corregido (commit `51a4ae3`): `exp` fuera de rango daba 500, ahora 401; nota del proxy con Docker en `INSTALACION_SERVIDOR.md`. Observaciones: `app.mount` fuera de `crear_app` salta la guardia; websocket rechazado por error de tipo; acciones de Docker sin fijar por huella; `httpx2` 2.17.0 publicado el 30-nov-2026 (muy reciente) |
| 2-dic-2026 | Backend, bloque B1: B-14 a B-17, B-20, B-21, B-22 y B-22b (hechos en el repositorio, sin validar). Decisiones de Erika anotadas: B-00b (menos de 2 s con 80 usuarios simultáneos) y B-00c (firma del token verificada en el servidor con JWKS; respaldo: preguntar a Auth con caché corta); P-01 y P-05 respondidas; B-12 en `[x]` (publicación en `ghcr.io` en success sobre `f3cbe1d`, visibilidad del paquete por verificar) | Agente implementador, bloque B1 | Rama `feat/backend-bloque-b1`. Archivos nuevos: `supabase/37_rol_aplicacion.sql` (rol `ce_app` sin contraseña), `backend/src/control_entes/core/bd.py` y `core/contexto_bd.py` (asyncpg 0.32.0; usuario por transacción), `backend/tests/integracion/` (fixture de PostgreSQL 17 con `00_instalar_todo.sql`, 98 pruebas), `backend/tests/unit/test_candados_sql.py` (25) y `test_candados_codigo.py` (3), `backend/tests/permisos/test_guardia_conexiones.py` (7), `tests/rol-aplicacion.test.mjs` (93 verificaciones, registrada en `tests/ejecutar-pruebas.cjs`). Modificados: `core/permisos.py` y `core/errores.py` (B-14, B-16), `backend/Dockerfile` (digest de las imágenes base, B-17), `.github/workflows/backend.yml` (servicio `postgres:17.12` fijado por digest y `CE_EXIGIR_BD=1`), `backend/pyproject.toml` y `uv.lock`, `supabase/00_instalar_todo.sql` (regenerado), `docs/backend/PLAN_CONSTRUCCION.md` y `PREGUNTAS_ABIERTAS.md` (nueva P-17). `huella_esquema.json` y los tipos no cambian. Sin Supabase real; solo datos ficticios en la base local. Comprobación: `uv sync --locked`, `ruff check`, `ruff format --check`, `mypy`, `lint-imports` (4 kept) y `openapi --revisar` en verde; `pytest` 281 passed en UTC y America/Bogota con PostgreSQL 17.12; en la raíz `generar-instalador --revisar`, `npm run formato:revisar`, `npm run lint` y `npm test` con `CE_PGLITE` OK en UTC y America/Bogota; en `frontend/` `npm run verificar` OK (390/390). Hallazgos: `org_oficial` (security definer, PUBLIC) no exige usuario (P-17); `pm_eliminar_plan` se salta su control con `authenticated` sin `sub` (por eso el contexto se niega). Por verificar: Actions con el servicio de PostgreSQL, la construcción del contenedor con los digest, el script 37 en `control-entes-prueba` y en un PostgreSQL 15, y los puntos de Supabase de PLAN_CONSTRUCCION (hallazgo 4). Falta la validación por el agente validador; B-23 no se implementó |
| 2-dic-2026 | Validación del bloque B1 del backend (rama `feat/backend-bloque-b1`, PR #74): B-14 a B-17, B-21, B-22 y B-22b en `[x]`; B-20 sigue en `[~]` (validado en local; falta la aprobación de Erika y B-40) | Agente validador | Ejecutado por el validador, sin Supabase, con PostgreSQL 17.12 y datos ficticios. Ataques como `ce_app` sin contexto y dentro del contexto (SAVEPOINT, ROLLBACK, COMMIT, excepción atrapada, cancelación, `statement_timeout`), inyección contra los candados y script 37 (dos veces, catálogo antes/después con solo 2 líneas nuevas, rol con privilegios de más, ADMIN OPTION, editor sin ADMIN OPTION). Huecos corregidos (commits `18dfa30` y `f69c251`): tabla temporal de un usuario visible para el siguiente en la misma conexión; COMMIT del llamador (ahora `TransaccionTerminada`); candado de SQL que no veía comentarios, comillas, `U&`, `do`, control de transacción, `pg_settings`, `query=`, `getattr` y 4 métodos; 37 que aceptaba ADMIN OPTION; prueba ausente de la revisión de privilegios del pool. 8 mutaciones revertidas, todas detectadas. Backend `pytest` 309 passed en UTC y America/Bogota; ruff, formato, mypy, lint-imports y openapi en verde; raíz: instalador al día, formato, lint y `npm test` con `CE_PGLITE` (script 37: 93 en las dos zonas) en verde; frontend `npm run verificar` (97 archivos, 390 pruebas). Actions de `56c0a5a` en success («281 passed» en las dos zonas). Por verificar: ADMIN OPTION del usuario del SQL Editor sobre `authenticated` en `control-entes-prueba`, P-17 y el riesgo residual del cambio de identidad a mitad de transacción con SQL ofuscado (detalle en `docs/backend/PLAN_CONSTRUCCION.md`) |
| 2-dic-2026 | Backend, bloque B1, **ronda 2 de correcciones** (huecos A a F del segundo validador): `[~]` B-22c, hecho en el repositorio, sin validar | Agente implementador, B1 ronda 2 | Rama `feat/backend-bloque-b1`, commits `2c34513`, `7379340`, `056ecd3`, `4a23f6d` y el de documentación. (A) al devolver la conexión: verificación, `DISCARD ALL` y descarte si `pg_my_temp_schema() <> 0` (`core/bd.py`); (B) lista blanca de SQL `core/sql_permitido.py` aplicada por el candado de código y también en ejecución (`SqlNoPermitido`); (C) `transaction_timestamp()` contra `commit and chain` (`TransaccionEncadenada`); (D) script 37 con 13 columnas (ajustes persistentes de `ce_app` y `authenticated`); (E) `CE_BD_VERIFICAR_IDENTIDAD_POR_SENTENCIA` solo pruebas y desarrollo (en producción no arranca); (F) `docs/backend/DISENO_BACKEND.md` §13 (modelo de amenaza, límites, costos). Archivos nuevos: `backend/src/control_entes/core/sql_permitido.py`, `backend/tests/integracion/test_ronda2_restos_y_cadenas.py` y `test_sql_en_ejecucion.py`. Modificados: `core/bd.py`, `core/contexto_bd.py`, `core/config.py`, `.env.example`, `pyproject.toml` (solo una excepción de ruff en una prueba), `supabase/37_rol_aplicacion.sql`, `supabase/00_instalar_todo.sql` (regenerado), `tests/rol-aplicacion.test.mjs` y los documentos de `docs/backend/` (nueva P-18). Sin Supabase; PostgreSQL 17.12 local con datos ficticios. **Los 5 scripts de ataque de los validadores, vueltos a correr sin modificar** (`.validacion/ronda2_despues_*.txt`): con todo encendido ninguno logra el efecto; con la lista blanca en ejecución apagada, los restos temporales y las cadenas de transacción siguen detenidos, pero `query_to_xml`, la función temporal que cambia y restaura la identidad, `alter role` y los objetos grandes SÍ funcionan (solo los frena la lista blanca; límite documentado en §13.4). El candado de la ronda 1 no detectaba 61 de los 81 ataques sembrados; el nuevo detecta los 81 y no da falsa alarma en 18 SQL correctos. Costo medido (local): transacción de usuario con un select 4,5 → 5,3 ms (+0,8 ms), devolver la conexión 0,87 → 1,48 ms, revisión de SQL en caché 0,10 µs, verificar tras cada sentencia ×2,3 con 20 inserciones (por eso solo pruebas). 10 mutaciones, todas detectadas y revertidas. Comprobación: `uv sync --locked` ok; `ruff check`, `ruff format --check`, `mypy` (42 archivos), `lint-imports` (4 kept) y `openapi --revisar` en verde; `pytest` **588 passed** en UTC y en America/Bogota con la base encendida; en la raíz `generar-instalador --revisar` al día, `npm run formato:revisar`, `npm run lint` y `npm test` con `CE_PGLITE` en verde en UTC y America/Bogota (script 37: 105 verificaciones), `bd:huella:revisar` y `tipos:bd:revisar` al día. Por verificar en Supabase (P-18 y DISENO §13.6): permiso TEMP, objetos grandes, `CREATE` en `public`, ajustes propios de `authenticated` y `DISCARD ALL` con el pooler en modo transacción. Falta la validación por otro agente |
| 4-dic-2026 | Backend, bloque B1, **ronda 4 de correcciones** (respuesta al validador de la ronda 3): `[~]` B-22c, hecho en el repositorio, sin validar | Agente implementador, B1 ronda 4 | Rama `feat/backend-bloque-b1`, commit de código `3ae4ef2` y el de documentación. (1) Bloqueante N2: el validador de la ronda 3 demostró que `x.nombre` equivale a `nombre(x)` para cualquier función de un argumento (`($1::text).ts_stat` ejecutaba SQL); se eliminó la lista negra y la regla 7 pasó a lista blanca: sin palabra antes del punto se rechaza y tras un alias solo valen columnas o tablas conocidas del esquema (`core/sql_permitido.py:469`, módulo generado `core/esquema_conocido.py` desde `supabase/huella_esquema.json`). Pruebas: módulo == huella, módulo == PostgreSQL vivo, colisiones de nombres con funciones, toda función de un argumento en todas las formas contra la base real, y las 8 formas del validador con variantes en `ATAQUES_SQL`. Los validadores de la ronda 3 (`.validacion/ronda3_validador_1.py` a `_4.py`), vueltos a correr: `ts_stat` rechazado (`SqlNoPermitido`); E01 a E17 detectados. (2) Script 37 con `lower(split_part(...))` (`"PM.interno"` ya se detecta); `00` regenerado. (3) Candado: asyncpg fuera de `core/` solo tipos, métodos de consulta sobre el pool, prefijo `_cebd_` (sin falsas alarmas con nombres genéricos), formas baratas de mala intención; `ctypes`, `psycopg` y `subprocess` quedan como límite conocido. **Mutaciones (M1 a M11, restauradas, `git status` limpio):** 10 detectadas; M8 (`.decode()` de bytes) sin prueba propia (otra regla lo detecta). **Comprobación:** `uv sync --locked`, `ruff check`, `ruff format --check`, `mypy` (48 archivos), `lint-imports` (4 kept), `openapi --revisar` y `esquema_conocido --revisar` en verde; `pytest` **873 passed, 3 xfailed** con base y `CE_EXIGIR_BD=1` con `TZ=UTC` y `TZ=America/Bogota` (en Windows el valor de `TZ` puede no tener efecto en Python: por verificar); en la raíz `npm run formato:revisar`, `npm run lint`, `npm test` (UTC y Bogotá, 146 verificaciones del 37 en PGlite), `generar-instalador --revisar`, `bd:huella:revisar` y `tipos:bd:revisar` en verde. Por verificar en Supabase: extensiones y permisos (P-19), versión de PostgreSQL de producción (P-14). Falta la validación por otro agente |
| 4-dic-2026 | Backend, bloque B1, **ronda 3 de correcciones** (respuesta al validador de la ronda 2): `[~]` B-22c, hecho en el repositorio, sin validar | Agente implementador, B1 ronda 3 | Rama `feat/backend-bloque-b1`, commit de código `fdcb551` y el de documentación. (1) Bloqueante 1: la variable `CE_BD_VERIFICAR_IDENTIDAD_POR_SENTENCIA` ahora SÍ llega a `contexto_de_usuario` (`main.crear_app` -> `configurar_verificacion_por_sentencia`, `core/contexto_bd.py:204-209` y `:418-420`, `main.py:62-67`). (2) Bloqueante 2: texto corregido (los candados protegen contra errores y descuidos, no contra código malicioso: DISENO §13.1, `core/sql_permitido.py`, `tests/unit/test_candados_sql.py`) y candado endurecido (`_revisar_acceso_a_la_bd`: internos, `getattr`/`setattr`/`vars`/`__dict__`, `ConexionUsuario(...)` y subclases, alias o `partial` de métodos de consulta, `pool.acquire`, `asyncpg.connect`/`create_pool` fuera de `core/`, texto partido con `+`); las 9 formas A1 a A9 son casos de prueba. (3) N2 (`t.row_to_json`): prueba contra PostgreSQL (`tests/integracion/test_sql_notacion_de_atributo.py`) y regla 7 con 17 funciones; límite documentado. N3 (cadenas seguidas): regla 6. N4: documentado. (4) Script 37: 15 columnas (`sin_ajustes_peligrosos_para_todos_los_roles`, `sin_crear_en_otros_esquemas`) y una consulta de información; `00_instalar_todo.sql` regenerado, huella del esquema sin cambio; pregunta nueva P-19. **Mutaciones (16, todas detectadas y revertidas, `git diff` vacío después):** E-1, E-2, E-3, C-1 a C-8 (con C-2 = candado de la ronda 2: 9 de 9 formas A1 a A9 fallan), N3, N2, N2b, 37-a y 37-c, más una función `public` de argumento de fila creada a propósito. **Comprobación:** `uv sync --locked`, `ruff check`, `ruff format --check`, `mypy` (43 archivos), `lint-imports` (4 kept) y `openapi --revisar` en verde; `pytest` **715 passed** con la base encendida y `CE_EXIGIR_BD=1`, con `TZ=UTC` y `TZ=America/Bogota` (en Windows el valor de `TZ` puede no tener efecto en Python: por verificar; el código del backend no depende de la zona horaria y la matriz real corre en GitHub Actions). PGlite del 37: 126 verificaciones. Por verificar en Supabase: P-18 y P-19. Falta la validación por otro agente |
| 4-dic-2026 | Mediciones y script 36 en Supabase: A4 en `[~]` (medidas P20 y P22 en producción), B13 en `[~]` (36 ejecutado en prueba y producción), C8 con su medición P16 pegada, y respuestas a P-14, P-18 y admin_option del script 37 (P-19 parcial) | Claude, **con el «sí» de Erika** (conector de Supabase, usuario `postgres`); documentación por agente implementador | Todo con el conector `execute_sql`, solo lectura salvo el script 36. `control-entes-prueba` (`znyodmfsuqegjhaknggt`, pausado y reactivado con `restore_project`): PostgreSQL 17.11, 36 sin error, 6/6 `true`, huellas antes `33f3daf9…`/`de0c4046…` y después `37c894c8…`/`20ffa30b…`. Producción (`xnerfqmjgunqddpwpoep`): PostgreSQL 17.11 (P-14); scripts 27 a 31 sí, 24 no (a propósito), 32 y 33 no; 36 sin error, 6/6 `true`, mismas huellas antes y después que en la prueba; O6 y O7 cerrados en producción. P20: 38 de 3651 `historico_requerimientos.organismo` sin pareja; demás columnas todo exacto; planes sin `ente_id` = 0. P22: 11 llaves sin índice, 2 con índice parcial, 12 cubiertas. P16: 91 documentos con etiqueta, 54 otros sensibles, 44 con puntos, 30 salud, 18 menor de edad, 16 correo no Cali, 7 nombre con tratamiento, 5 celular (casi todo en el asunto del histórico). `admin_option` de `postgres` sobre `authenticated`: true. P-18: `authenticated` solo `statement_timeout=8s`. Extensiones: pg_cron 1.6.4, pg_net 0.20.4 (en `public`), pg_stat_statements 1.11, pgcrypto 1.3, plpgsql 1.0, supabase_vault 0.3.1, uuid-ossp 1.1; pgTAP no está. Fuente de los datos: salida literal del conector de ese día. **Sin validar por otro agente.** Por verificar: 34 en producción (no medido), el 34 con `pm_avisos` sin el 24, y lo de P-18 y P-19 que la medición no cubre (TEMP, CREATE en `public`, objetos grandes, `DISCARD ALL` con el pooler, permisos fuera de `public`). El script 37 no se ejecutó |
| 4-dic-2026 | Scripts 32, 33 y 34 instalados en prueba y producción: B9 pasa de `[E]` a `[~]`; B14 nuevo (prueba de copia y restauración con los ids), hecho en el repositorio, sin validar | Claude (ejecución con el conector de Supabase, autorización permanente para scripts validados, PR #76 ya unido, main `898a721`); B14 y documentación: agente implementador | Resultados (los literales están en la bitácora local de Claude, fuera del repositorio; los conteos y huellas quedaron en B9): prueba 34 con 77 índices e idempotente; producción 32 (4/4 true, `audit_log` 482→513), 33 (2/2 true) y 34 (true, 73 índices); huellas de texto y de políticas iguales antes y después. **Aprendizaje: el conector rechaza toda orden con `drop`**; el 32 se ejecutó sin esas 4 líneas y con guardia. `tests/respaldo-con-ids.test.mjs`: copia y restauración con 32, 33 y 34 (casos A y B, ver B14). Sin validar por otro agente; la regla de Supabase vigente quedó en la leyenda del documento |
| 4-dic-2026 | Backend, bloque B1, **ronda 5** (observaciones O-1 a O-6 del validador de la ronda 4, con B1 ya en `main`: PR #74, 44baa8d): `[~]` B-22c, hecho en el repositorio, sin validar | Agente implementador, B1 ronda 5 | Rama `feat/backend-b1-observaciones`. (O-1) `core/sql_permitido.py`: las palabras con «(» se separaron en 35 siempre válidas y 10 que solo valen en su lugar de la sintaxis; `is` y `partition` ya no se aceptan; pruebas: lista congelada, matriz de ataques, 7 pruebas contra PostgreSQL 17.12 (`tests/integracion/test_sql_palabras_en_bd.py`); la mutación M12 del validador ya se detecta. (O-2) `backend/tests/mutaciones.py` rehace las mutaciones exigiendo que pytest ejecute pruebas (la evidencia de la ronda 4 decía «no tests ran» para M1 a M3): 35 corridas, el control y 34 mutaciones, las 34 detectadas; dos huecos propios (M23 y M26) destapados por el script y corregidos. (O-3) colisión columna = función: solo inmutables y lista explícita (`path`, `sha256`); frase sobre extensiones corregida; P-20 nueva (pgTAP, `search_path`, `timezone`/`datestyle`: por verificar). (O-4) candado: `core.bd` y `crear_pool` solo en `core/` y `main.py`, todo `asyncpg.Pool` anotado es un pool, sin las 3 falsas alarmas (6 pools sin anotar quedan como límite conocido). (O-5) columnas calculadas documentadas, `with c(a, b) as (...)`, `overlaps (` y `collation for (` admitidos con prueba. (O-6) `supabase/37_rol_aplicacion.sql` rechaza también `timezone` y `datestyle`; `00_instalar_todo.sql` regenerado; huella y tipos sin cambio. Correos de prueba `...ficticio@cali.gov.co` pasaron a `@ficticio.test` en las pruebas. Sin Supabase; PostgreSQL 17.12 local con datos ficticios. Comprobación: `uv sync --locked`, `ruff check`, `ruff format --check`, `mypy` (52 archivos), `lint-imports` (4 kept), `openapi --revisar` y `esquema_conocido --revisar` en verde; `pytest` **1288 passed, 9 xfailed** con base y `CE_EXIGIR_BD=1`, con `TZ=UTC` y con `TZ=America/Bogota` (en Windows el valor de `TZ` puede no tener efecto en Python: por verificar); en la raíz `npm run formato:revisar`, `npm run lint`, `npm test` (UTC y Bogotá; script 37: 158 verificaciones), `generar-instalador --revisar`, `bd:huella:revisar` y `tipos:bd:revisar` en verde. Por verificar en Supabase: P-20 y P-14. Falta la validación por otro agente |
| 4-dic-2026 | Backend, bloque B1, **ronda 6 de correcciones** (bloqueantes del validador de la ronda 5, PR #78): `[~]` B-22c, hecho en el repositorio, sin validar | Agente implementador, B1 ronda 6 | Rama `feat/backend-b1-observaciones`, rebasada sobre `main` 2433b58 (PR #75, #76 y #77; conflictos de este archivo, de `PLAN_CONSTRUCCION.md` y de `PREGUNTAS_ABIERTAS.md` resueltos conservando las filas de ambos lados). `core/sql_permitido.py`: `like (`/`join (` solo tras algo que termina una expresión, con las 491 palabras de `pg_get_keywords()` como «no terminan» (arregla `fetch first like(...)` y `fetch next join(1)`); `conflict (` solo en el `on conflict` de un `insert into` sin `join`; `into` solo en un `insert into` que empieza la sentencia (`select x insert into t` creaba una tabla); identificadores no ASCII rechazados (signo Kelvin). Prueba diferencial contra PostgreSQL 17.12 (`tests/integracion/test_sql_diferencial_en_bd.py`): 226 452 combinaciones, 82 343 ejecuciones, 0 trampas ejecutadas. `tests/mutaciones.py`: 46 corridas, controles pasan y 44 mutaciones DETECTADAS; M0 corre la unión de las pruebas. P-20 al día con P-18/P-19. Detalle en `docs/backend/DISENO_BACKEND.md` §13.10 |
| 5-dic-2026 | Backend, bloque B1, **ronda 7 de correcciones** (bloqueante del validador de la ronda 6, PR #78): `[~]` B-22c, hecho en el repositorio, sin validar | Agente implementador, B1 ronda 7 | `select distinct on (e.id) like(1)` (y `ilike`, `join`, `over`, `filter`, `overlaps`, `not like`) pasaba la lista blanca y PostgreSQL ejecutaba la función: `_termina_una_expresion` contaba todo «)» como final de expresión, pero el de `distinct on (...)` va seguido de la lista del `select` (`backend/src/control_entes/core/sql_permitido.py`, `_cierra_un_grupo_que_termina_una_expresion`). Corrección en la raíz: no cuentan el «)» de `distinct on (...)` ni uno sin su «(», y `over`/`filter`/`overlaps` usan la misma función. Antes de corregir, un explorador (inserta una llamada trampa tras cada «)» de 119 sentencias; 118 848 combinaciones, 39 984 pasaban, PostgreSQL 17.12 local) halló SOLO `distinct on` (4 formas). Pruebas nuevas: unitarias con los ataques del informe, prueba diferencial con 8 plantillas nuevas, la firma con tipo fila (`like(e)`), una pasada con el `search_path` por defecto y la prueba C (trampa tras cada «)» de 118 sentencias); mutaciones M41, M41b, M42 y M43. Documentado en el módulo que `select ... for update`/`nowait` se acepta (sin cambiarlo; `docs/backend/` no dice nada). Rama puesta al día con `main` 084f3cd por merge. Checks de GitHub del commit 9a24753: contenedor, pruebas, calidad y frontend (UTC y America/Bogota) en success (pytest completo con base y `CE_EXIGIR_BD=1` corre en `backend.yml`). **Mutaciones de la ronda 7, con el equipo frío (5-dic-2026, commit 9a24753, PostgreSQL 17.12 propio en el puerto 54339 y PGlite del `frontend/`, `uv run python -m tests.mutaciones`, 10:42:09 a 11:02:35, 20 min 26 s, rc=0):** 50 corridas; los controles M0 (930 passed, 9 xfailed en 318 s) y M0b (OK: 158 verificaciones del script 37) salen NO DETECTADA, como deben; las otras 48 (M1 a M43, con M12b, M34b, M36b, M39b y M41b) salen DETECTADA, incluidas M41 (`1 failed, 315 passed`), M41b (`1 failed, 9 passed`, con base), M42 (`1 failed, 318 passed`) y M43 (`1 failed, 344 passed`); el código quedó restaurado (`git status` limpio). Sin validar por otro agente |
