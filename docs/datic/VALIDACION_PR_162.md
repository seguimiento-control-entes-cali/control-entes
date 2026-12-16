# Validación del PR #162 · Script 51: registrar la suscripción con las dos firmas del PM_01 y el plan firmado

Validador independiente (agente Opus), 9-dic-2026. Rama `feat/suscripcion-dos-firmas`, recibida en `ddabb1b`; puesta al
día con `main` 0b78ef9 (PR #161) y corregida en esta validación (commits de esta rama posteriores a `ddabb1b`).
No se ejecutó nada en Supabase.

## 1. Veredicto

**VALIDADO CON CORRECCIONES.** El script 51 cumple la decisión de Erika del 8-dic-2026 (el plan vuelve a la dependencia,
la dependencia carga el PDF con las dos firmas, Control Interno o el Super administrador registran, H1 sigue, F14 con
una firma). Se corrigieron en la rama: la regla H3 que faltaba en el 51, una prueba de «PDF de otro plan», el formulario
«Editar plan» que no pedía las dos firmas, y el texto de la tarjeta «En firmas» con una base sin el 51.

## 2. Puesta al día con main

`main` 0b78ef9 (PR #161) chocaba en 2 archivos:

- `docs/datic/REGISTRO_AGENTES.md`: se conservaron las filas de ambos lados.
- `backend/tests/unit/paridad_planes_avances.json`: solo la huella de `frontend/src/dominio/planes.ts`; se regeneró con
  `backend/tests/unit/generar_paridad_planes_avances.mjs` (los casos no cambian, solo la huella: f42408a7…).

## 3. Script 51 (supabase/51_suscripcion_dos_firmas.sql)

| Punto | Resultado | Fuente |
| --- | --- | --- |
| Sin «drop» | Correcto (0 apariciones) | archivo completo |
| Idempotente | Correcto: repetido, 10/10 true y un solo disparador | prueba «repetir el 51» |
| Guardas de huella | Correcto: md5 sin CR ni espacios finales, como el 43; se detiene con función o disparador ajeno, columna de otro tipo o sin el 43 | 51:75-140; pruebas 4a-4f |
| security definer y search_path vacío | Correcto en las dos funciones; la verificación lo comprueba | 51:153, 51:235; verificación `security_definer_sin_ruta` |
| Permisos | Guarda: sin EXECUTE para public, anon y authenticated; carga: sin public ni anon, sí authenticated | 51:215-216, 51:294-295 |
| Rutas del PDF (reglas del 47) | Correcto: formato `<plan>/plan_firmado_<n>.pdf`, dueño = auth.uid(), no reusado; mismo mensaje | 51:270-276 |
| Quién registra | La política `pm_planes_upd` solo deja a admin y control_interno | 39:107-109 |
| H1 | Sigue antes (el disparador del 51 corre después por nombre); la carga también exige todo validado | 51:258-261; verificación `orden_del_40_intacto` |
| Verificación final | 10 columnas, todas true | 51:399 en adelante |
| deshacer_51 | Coherente: desactiva el disparador y quita EXECUTE a authenticated, conserva columna y documentos; se detiene si no es el 51 | consultas/deshacer_51.sql |
| Choque con el 50 (PR #158, sin unir) | Sin choque lógico: el disparador del 50 en `archivo_documentos` exige plan en que participa la dependencia, ruta en la carpeta del plan y dueño = auth.uid(), que la carga del 51 cumple. Comprobado: instalador con el 51 + el 50 del PR #158 encima → la batería completa del 51 pasa | 50.sql:222-252 (rama `feat/script-50-integridad-planes`) |

### Hallazgos y correcciones

- **H-1 (medio, CORREGIDO): faltaba la regla H3.** El Super administrador podía cargar el plan firmado (respaldo) y
  registrar él mismo la suscripción. Se agregó a la guarda: «Quien cargó el plan firmado no registra su suscripción: la
  registra Control Interno» (51, guarda `pm_planes_firmas_guard`, después de la comprobación del PDF). Huella nueva de la
  guarda: `bdb42f8902d91eae3d6222ae3ac4a3c7` (51, deshacer_51, lectura_previa_51, la prueba y SCRIPT_51.md); 00 y
  `huella_esquema.json` regenerados (`npm run bd:huella`). El 51 no se había ejecutado en ninguna base, así que cambiar
  la huella no deja nada atrás.
- **H-2 (bajo, CORREGIDO): una prueba no detectaba la regla «el PDF es de ESE plan»** (`d.plan_id = new.id`). Se agregó
  el caso: el PDF de un F14 enlazado al PM_01 por una función del módulo no sirve para registrar.
- **H-3 (bajo, prueba agregada):** Control Interno con una dependencia en su perfil tampoco carga el PDF (la mutación
  «Control Interno también carga» no se detectaba porque en la prueba Control Interno no tenía dependencia).
- **H-4 (medio, por decidir, no corregido):** después de `deshacer_51` la columna queda, así que la 3.0 sigue detectando
  el 51 (`v51`, frontend/src/datos/supabase/index.ts:628-629) y pide el PDF para registrar un PM_01, aunque la base ya no
  lo exige y la dependencia ya no puede cargarlo. Es decir: tras la reversa, Control Interno no podría registrar un PM_01
  desde la 3.0 hasta publicar una 3.0 que no pida el PDF. Recomendación: si alguna vez se usa la reversa, publicar ese
  mismo día una 3.0 con `v51` en false, o detectar el 51 por el permiso de la función. Anotar en SCRIPT_51.md §5.
- **H-5 (bajo, informativo):** si la base niega el permiso de la función (tras la reversa), el backend no borra el PDF
  subido: `plan_firmado.py:88` solo descarta con `ErrorDeNegocio` y `InsufficientPrivilegeError` sale como 403 genérico
  (escrituras_bd.py:197-200). Mismo comportamiento que el reporte de avances. Queda un archivo huérfano sin registro.

## 4. Mutaciones (PGlite, batería completa del 51 sobre una base con el 00)

26 mutaciones; antes de las correcciones 2 no se detectaban (M3 y M11); después, **26/26 detectadas**.

| # | Mutación | Resultado |
| --- | --- | --- |
| M1 | guarda: no exige ordenador al registrar | detectada |
| M2 | guarda: no exige el PDF | detectada |
| M3 | guarda: acepta el PDF de otro plan | no detectada → prueba agregada → detectada |
| M4 | guarda: PDF en la papelera vale | detectada |
| M5 | guarda: no comprueba el dueño del archivo | detectada |
| M6 | guarda: PM_01 solo por el formato nuevo (cambiar a F14 en el mismo paso) | detectada |
| M7 | guarda: enlace directo de `plan_firmado_doc_id` permitido | detectada |
| M8 | guarda: purga del PDF de un plan suscrito permitida | detectada |
| M9 | guarda: ordenador vacío en un plan suscrito | detectada |
| M10 | guarda: un plan nuevo nace con plan firmado | detectada |
| M11 | carga: Control Interno también carga | no detectada (equivalente sin dependencia) → prueba agregada → detectada |
| M12 | carga: el alcalde también carga | detectada |
| M13 | carga: cualquier dependencia | detectada |
| M14 | carga: sin exigir formulación | detectada |
| M15 | carga: sin exigir todo validado (H1) | detectada |
| M16 | carga: sin formato de ruta | detectada |
| M17 | carga: ruta reusada | detectada |
| M18 | carga: sin ordenador en PM_01 | detectada |
| M19 | carga: sin validar la huella | detectada |
| M20 | carga: sin validar el tamaño | detectada |
| M21 | política: secretario y enlace actualizan `pm_planes` | detectada |
| M22 | sin la regla H1 del 40 | detectada |
| M23 | carga: el enlace no carga | detectada |
| M24 | guarda: sin la regla H3 nueva | detectada |
| — | Las 2 mutaciones propias de la prueba (sin disparador, sin la regla del dueño) | detectadas |

La 3.0: las 2 pruebas nuevas de `frontend/src/app/PlanesFirmas.test.tsx` fallan sin los cambios de Formularios.tsx y
Oficio.tsx (comprobado volviendo esos dos archivos a la versión recibida: 2 fallas, 3 pasan).

## 5. La 3.0

- **Tolerancia (bloqueante si fallara): CORRECTA.** La lectura de planes no pide la columna nueva por nombre; `v51` se
  detecta por la columna y exige `v43` (frontend/src/datos/supabase/index.ts:628-629). Sin el 51 (producción hoy, que
  tampoco tiene el 43): no se exige la segunda firma (`bloqueosDosFirmas` devuelve vacío sin `v51`,
  frontend/src/dominio/plan-firmado.ts:98), no hay botón de carga (`puedeCargarPlanFirmado` exige `v51`) y
  `columnasInstaladas` nunca envía `plan_firmado_doc_id` (frontend/src/dominio/planes.ts). Prueba nueva: «sin el script
  51: …Control Interno registra como con el 43».
- **H-6 (bajo, CORREGIDO):** sin el 51 la tarjeta «En firmas» decía «carga aquí el PDF firmado» sin ofrecer cómo.
  Ahora solo lo dice con el 51 (Oficio.tsx, `TarjetaFirmas`).
- **H-7 (medio, CORREGIDO):** «Editar plan» permitía elegir «En ejecución» en un PM_01 sin ordenador ni PDF (solo
  revisaba H1); la base lo rechazaba con su mensaje. Ahora pide lo mismo que «Registrar la suscripción» al salir de
  formulación (con el ordenador y el formato que tiene el formulario); reabrir un plan cerrado no lo pide, como la base
  (Formularios.tsx, `bloqueosEjecucion`). Prueba nueva.
- Comentario de Formularios.tsx (antes línea 150-151): «Aprobar y suscribir» → «Registrar la suscripción». En pantalla
  no queda «Aprobar y suscribir» (solo en comentarios de pruebas antiguas, PlanesOficio.test.tsx:2 y :47, que comprueban
  que el botón NO existe).
- Estado «En firmas (dependencia)», carga por la dependencia, Control Interno con «Firma 1 · Representante legal» y
  «Firma 2 · Ordenador del gasto» y botón deshabilitado sin ordenador o sin PDF: cubiertos por PlanesFirmas.test.tsx.
  Diseño: mismas clases de la 2.x (`pm-note`, `pm-info`, `hint`, `pill`, `btn sm`); no se agregaron estilos.
- Observación sin corregir: la regla H3 nueva no se anticipa en la pantalla de registro; si el Super administrador cargó
  el PDF e intenta registrar, ve el mensaje claro de la base.

## 6. Backend

- Ruta `POST /api/v1/planes/{plan_id}/plan-firmado` (rutas_avances_documentos.py): roles admin, secretario y enlace
  (`acceso_roles`); tope de cuerpo `TAMANO_MAXIMO_SOPORTE` antes de leer (`_cuerpo_con_limite`) y anunciado en OpenAPI
  (`tope_de_cuerpo`); errores declarados en `contrato_openapi.py` (404 + subir sin reemplazar); la función está en la
  lista blanca (`sql_permitido.py`).
- Borra el PDF si la base lo rechaza con un error de negocio (plan_firmado.py:86-90); ver H-5.
- **Render (comprobado en el código):** el backend pide `p.plan_firmado_doc_id` por nombre en `_SQL_PLANES` y
  `_SQL_PLANES_DE_PLAN` (repositorio_bd.py:53-71). Si se une sin el 51 en `control-entes-prueba`, el despliegue
  automático NO falla (`/salud` no lee planes), pero `GET /api/v1/planes/datos` y las rutas que leen el plan responderían
  error de base (columna inexistente). La prueba real de GitHub (`tests/prueba_real`) no lee planes. Por eso: el 51 en
  prueba ANTES de unir.

## 7. Pruebas ejecutadas (salida real)

- `node tests/suscripcion-dos-firmas-51.test.mjs` (PGlite 0.5.15): recibido 322 OK; tras las correcciones
  **354 verificaciones OK**.
- Raíz: `npm run formato:revisar` «All matched files use Prettier code style!»; `npm run lint` sin errores;
  `npm test` con CE_PGLITE: «Todas las pruebas pasaron en UTC y America/Bogota.» (15 min 39 s; 0 omitidas;
  registrar-suscripcion-43 200 OK, suscripcion-dos-firmas-51 354 OK, permisos-planes-39-40 716 OK, instalador 59 OK).
- Frontend: `tipos:bd:revisar` (al día), `bd:huella:revisar` (al día), `formato:revisar`, `tipos` y `lint` sin errores;
  vitest: ver §8.
- Batería del 51 con el script 50 del PR #158 aplicado encima: pasa.

## 8. Vitest y GitHub

- vitest UTC: «Test Files 104 passed (104) · Tests 485 passed (485)». America/Bogota: «Test Files 104 passed (104) · Tests
  485 passed (485)». Sin fallas por tiempo de espera.
- Backend local (Python del entorno de la rama, con PYTHONPATH=src de esta copia): tests/unit/test_plan_firmado.py,
  tests/contrato y tests/permisos: «367 passed in 98.09s». La batería completa del backend (integración con PostgreSQL)
  se dejó a GitHub Actions por la memoria del equipo.
- GitHub Actions sobre c0f9f70 (las correcciones del 51 y de la 3.0): pruebas, frontend (UTC y America/Bogota), calidad
  (UTC y America/Bogota), contenedor, cambios y backend-puerta en success; publicar, skipped. El commit final del informe
  se revisa igual antes de entregar (ver el informe del validador al coordinador).

## 9. Pasos en Supabase (confirmados, con un ajuste)

1. **Antes de unir el PR**, en `control-entes-prueba` (autorización permanente: script validado): lectura previa
   `supabase/consultas/lectura_previa_51.sql`; ejecutar el 51 (10/10 true); repetirlo (10/10 true); lectura previa otra
   vez; auditoría con las mismas filas y 0 eslabones rotos. El 43 ya está en prueba (CLAUDE.md, 8-dic).
2. Unir el PR (Render despliega solo; comprobar `/salud/lista` y, con un usuario de prueba, `GET /api/v1/planes/datos`).
3. Producción: hoy NO tiene el 43 (su ejecución está DETENIDA por el rediseño de la firma, CLAUDE.md 8-dic). Orden:
   43 → (50 si se une) → 51, el mismo día, cada uno con su lectura previa. **Ajuste:** la huella de la guarda cambió a
   `bdb42f8902d91eae3d6222ae3ac4a3c7`; usar los archivos de esta rama (no copias anteriores).
4. Publicar la 3.0 con este cambio (sin el 51 funciona como antes; comprobado en §5).
5. Por verificar en la app con un caso real: la dependencia carga el PDF y Control Interno registra; el Super
   administrador que cargó el PDF no puede registrar.
