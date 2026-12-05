# Plan para alinear lo que la BASE permite con lo que la PANTALLA muestra · Planes de mejoramiento

- Pedido de Erika (5-dic-2026): «arréglalos… debe concordar lo que hace con lo que muestra». Sobre H1: «revísalo, debe
  ser perfecto, funcionar perfecto y tener congruencia en los roles».
- Criterio: los permisos por rol acordados con Control Interno el 17-nov-2026 (memoria «planes-quien-hace-que»):
  si el rol DEBE poder hacerlo, la pantalla lo muestra; si NO debe, la base lo niega.
- **FASE 1: solo plan.** No se cambió código, base ni Supabase. Autor: agente arquitecto (Claude). **Sin validar**:
  lo debe revisar otro agente antes de implementar.
- Todas las citas son `archivo:línea` de `origin/main` en el commit `61ec4d9` (5-dic-2026), leídas en esta tarea.
  Las de la matriz y del informe de validación del PR #88 se volvieron a leer en este commit.
- **Ronda 2 (5-dic-2026)**, tras la validación del PR #89 (`pruebas-ramas/informes/validacion-pr89.md`, «no apruebo
  todavía»): rama al día con `origin/main` `420b446`. Entre `61ec4d9` y `420b446` cambiaron, de lo citado, solo
  pruebas (correos ficticios a `@ficticio.test` y casos nuevos del backend); las citas que se movieron se corrigieron
  (`tests/rol-aplicacion.test.mjs`). Correcciones: H1 actúa en cualquier entrada a ejecución, cierra «Nuevo plan» ya en
  ejecución y el plan sin hallazgos (§1.3-§1.5); H10 dice dónde va la regla y qué pruebas se repiten (§9); H3-A cierra
  el cambio del Super administrador a un hallazgo enviado (§2.2); cascada de H4 (§4); lista de pruebas (§11); efectos
  sobre la 2.6.0 (§14); H9 y H11 (§0); el «38 reservado», por verificar (§0).
- Trabajo ligero: solo lectura de archivos y `git`; no se corrieron pruebas, compilaciones ni PostgreSQL (hay otro
  agente con pruebas pesadas). Por eso todo lo que dependa de ejecutar algo queda «por verificar».

---

## 0. Resumen para Erika (en sencillo)

| # | Qué pasa hoy | Qué se propone | Dónde se cambia | Decisión |
|---|---|---|---|---|
| H1 | Se puede «Aprobar y suscribir» un plan aunque Control Interno no haya validado todos sus hallazgos | Que **nadie** pueda suscribirlo mientras falte validar un hallazgo; el aviso dice cuáles | Base + pantalla 3.0 | **Falta su «sí»** (recomendado: bloquear) |
| H2 | La base deja a Control Interno reportar avances (la pantalla no) y no revisa que el plan esté suscrito ni el hallazgo validado | La base lo niega a Control Interno y exige plan suscrito y hallazgo validado | Base (+ limpieza en 3.0) | Acordado |
| H3 | El Super administrador puede enviar y validar su propio trabajo | Que nadie valide lo que él mismo envió o reportó | Base + pantalla 3.0 | **Falta su «sí»** (recomendado: bloquear) |
| H4 | La base deja a Control Interno borrar acciones (la pantalla no) | La base lo niega; borrar un hallazgo completo sigue funcionando | Base | Acordado |
| H5 | La base deja a la dependencia crear planes y hallazgos «a mano» (la pantalla solo por el cargue del informe) | Solo por el cargue del informe | Base | Acordado |
| H6 | La dependencia puede subir y ver sus documentos en la base, pero la pantalla le oculta la pestaña | Mostrarle la pestaña «Documentos» (solo los suyos, sin papelera) | Pantalla 3.0 | Acordado |
| H7 | El mensaje dice «Solo Control Interno…» pero también deja al Super administrador | Corregir el texto | Base + demo | Acordado |
| H8 | El aviso de informe repetido muestra el **correo** de quien lo cargó | Mostrar la dependencia (o «Control Interno») y la fecha, sin correo | Base | Acordado |
| H10 | La base no exige soporte al reportar avance ni PDF al cerrar un requerimiento (solo la pantalla) | La base también lo exige | Base | Acordado |
| H12 | Las cuentas ficticias de la demo usan el dominio real `@cali.gov.co` | Dominio reservado de ejemplo `@ejemplo.test` | Demo 3.0 + pruebas | Acordado, con un ajuste (§H12) |

Lo más importante:

1. **Nada de esto daña datos.** Las reglas nuevas se aplican hacia adelante: no cambian planes, hallazgos ni avances
   que ya existen.
2. **La 2.x ya está retirada** (salida de emergencia `?version=2` vencida el 5-dic-2026, `src/index.html:6-23`). Los
   cambios de la base solo le quitarían a Control Interno, en la 2.x, cosas que ya no debe hacer. **Pero** hay una
   copia vieja de la 2.x (la 2.6.0) en `sentisalud.github.io` conectada a producción (memoria «enlaces-correo-filtro»):
   quien entre por ahí verá los efectos que se detallan en §14. Recomendación: retirar esa copia (decisión suya; no es
   nuestro repositorio) o avisar a Control Interno antes de ejecutar en producción.
3. Se proponen **dos scripts nuevos**: el **39** con lo acordado (H2, H4, H5, H7, H8, H10) y el **40** con H1 y H3
   (solo cuando usted elija). Número provisional: el 35 es del cifrado del celular (`supabase/36_rol_nulo_niega.sql:34`)
   y el 37 es el rol del backend. Que la rama `feat/respaldo-diario` haya reservado el 38 me lo dijo el coordinador,
   pero esa rama no tiene un script 38 ni lo menciona en sus documentos (revisión del validador): **por verificar**.
   No cambia nada, porque al unir se usa el siguiente número libre.
4. H9 y H11 de la matriz no piden ningún cambio de código ni de base (H9: la memoria coincide con el código; H11: es
   un texto del guion de la demo).
5. Ninguno usa la palabra que el conector de Supabase rechaza: las políticas se cambian con `alter policy` y el
   disparador nuevo se crea solo si no existe.

---

## 1. H1 a fondo: «Aprobar y suscribir» con hallazgos sin validar

### 1.1 El ciclo real del plan, paso a paso, en el código vigente

| Paso | Quién lo hace | Qué cambia | Fuente |
|---|---|---|---|
| 1a. Cargar el informe de la Contraloría (PDF del informe final) | Dependencia (secretario o enlace), Control Interno o Super administrador | Se crea el plan **en formulación** y sus hallazgos en **borrador** | Pantalla: «Cargar informe de la Contraloría» (dependencia) `frontend/src/features/planes/PantallaPlanes.tsx:929`; «Importar Excel» (A y C) `:537`. El lector del PDF arma el plan con `estado: 'formulacion'` `frontend/src/dominio/planes-importar.ts:566`. Base: `pm_importar` deja «formulación» si es la dependencia `supabase/29_planes_importa_dependencia.sql:65`; hallazgos nuevos en borrador `28_planes_quien_hace_que.sql:111-112` |
| 1b. Importar un plan YA formulado (Excel PM_01 o F14 de un plan suscrito antes) | Control Interno o Super administrador | Plan **en ejecución** y hallazgos **validados** desde el inicio | `planes-importar.ts:752` (`estado: 'en_ejecucion'`); `29:65`; `28:104-108` (importado por función: si el plan no está en formulación, el hallazgo queda «validado») |
| 2. Asignar hallazgos ajenos a su dependencia | Control Interno (traslados) | `dependencia_id` del hallazgo | `18_planes_pdf_y_traslados.sql:35-37` (escritura A y C) |
| 3. Formular: análisis de causa (5 porqués, espina de pescado, árbol) y acciones | Solo la dependencia dueña del hallazgo, en borrador o devuelto (el Super administrador corrige) | Columnas `causa_*` y filas de `pm_acciones` | Pantalla: `frontend/src/dominio/formulacion.ts:40-52` (`puedeFormular`); botón «Acción» `features/planes/Formulacion.tsx:143-147`. Base: guarda del hallazgo `28:134-147`; Control Interno no crea ni reescribe acciones `31_seguimiento_daci_metas.sql:31-45` |
| 4. Enviar a Control Interno | La dependencia dueña (o el Super administrador) | `formulacion_estado = 'enviado'`, `formulacion_enviado_por` (correo), fecha | `36_rol_nulo_niega.sql:104-130` (vigente); requisitos: método, causa raíz ≥ 10 caracteres y al menos una acción `36:119-124` |
| 5. Validar o devolver (devolver exige observación) | Control Interno o Super administrador | `formulacion_estado = 'validado'` o `'devuelto'` | `28:295-320`; pantalla `formulacion.ts:55-56`, `Formulacion.tsx:170-190` |
| 6. Anotar el cargue en el SIA Contralorías | Dependencia (sus hallazgos validados), Control Interno o Super administrador | `sia_cargado_at` | `28:323-342` |
| 7. **Aprobar y suscribir** | **Control Interno o Super administrador** (`ctx.edita`), con el plan en formulación | `pm_planes.estado = 'en_ejecucion'`, `fecha_suscripcion`, `radicado_orfeo` | Botón `PantallaPlanes.tsx:1548-1551` (`EDITA` = A y C, `:97`); ventana `features/planes/Oficio.tsx:128-157`; base: actualizar el plan solo A y C `28:207-212` (la dependencia no cambia el estado `28:78-83`) |
| 8. Ejecutar y reportar avances | La dependencia, con plan suscrito y hallazgo validado (solo en pantalla) | `pm_avances` | Pantalla `PantallaPlanes.tsx:225-229`; base `22_fecha_colombia.sql:170-204` (no lo exige: ver H2) |
| 9. Validar avances, calificar, verificar metas, registrar la evaluación de la Contraloría | Control Interno o Super administrador | `pm_avances`, `cal_*`, `daci_*`, `eval_cgsc*` | `19_planes_calificacion_cgsc.sql:116-150`; `31:37-45`; `28:138-141` |

**Qué hace exactamente «Aprobar y suscribir» (paso 7):**

- Quién lo ve: solo Control Interno y el Super administrador, con el plan en formulación y el script 19 instalado
  (`PantallaPlanes.tsx:1548`).
- Qué revisa antes (bloqueos): que el plan tenga acciones, que ningún hallazgo esté sin acciones y que no haya
  observaciones de Control Interno pendientes (`frontend/src/dominio/planes-oficio.ts:62-65`). **No revisa
  `formulacion_estado`.** La 2.x revisa lo mismo (`src/js/19-planes-de-mejoramiento.js:1380-1381`).
- Qué cambia en la base: un `update` directo del plan con `estado = 'en_ejecucion'`, la fecha de suscripción y el
  radicado (`Oficio.tsx:136-140`); la base no tiene ninguna regla sobre los hallazgos al pasar a ejecución (la guarda
  del plan solo frena a la dependencia, `28:77-83`).
- Consecuencias: los plazos empiezan a contar (las acciones de planes en formulación no cuentan para vencimientos,
  `frontend/src/dominio/planes.ts:707-710`), se habilita «Reportar avance» (`PantallaPlanes.tsx:224-229`) y, si el
  plan tiene un oficio abierto, ofrece registrar la respuesta (`Oficio.tsx:144-151`).
- **Hay un segundo camino al mismo resultado:** «Editar plan» tiene el selector «Estado» con «En ejecución»
  (`features/planes/Formularios.tsx:271-279`) y no pasa por ningún bloqueo. Por eso la regla tiene que estar en la
  base, no solo en la ventana de aprobar.

**Qué pasa después con los hallazgos no validados de un plan ya suscrito:**

- Se pueden seguir formulando, enviando y validando: ni la guarda del hallazgo (`28:134-137`), ni
  `pm_enviar_formulacion` (`36:116-124`), ni `pm_revisar_formulacion` (`28:306-313`) miran el estado del plan.
- La pantalla no deja reportar avances de esas acciones (`reportarHabilitado`, `formulacion.ts:77-78`, usado en
  `PantallaPlanes.tsx:229`), pero la base sí lo permite hoy (H2).
- Efecto real: el plan queda «en ejecución» y sus plazos corren para acciones que Control Interno aún no aprobó.

### 1.2 Contraste con el proceso acordado

- Memoria «planes-quien-hace-que» (respuestas de Control Interno, 17-nov-2026): «(1) CI VALIDA o DEVUELVE las
  acciones propuestas para ajuste; **validado, la dependencia carga el PM en SIA Contralorías**». El orden es:
  formular → validar → SIA. Suscribir con hallazgos sin validar contradice ese orden.
- El propio código lo dice: «orden del proceso: formular → enviar → validar → ejecutar y reportar»
  (`formulacion.ts:74-75`) y la ayuda del estado validado: «Formulación validada: la dependencia puede cargarlo en el
  SIA Contralorías» (`formulacion.ts:27-31`).
- `docs/PLANES_DE_MEJORAMIENTO.md:60-82` está **desactualizado**: aún dice «Formulan y editan: `admin` y
  `control_interno`» (`:80`), anterior al script 28. Hay que actualizarlo en la misma entrega (§9).
- No hay en el repositorio un documento oficial que diga si «suscribir» va antes o después del cargue en el SIA
  (por verificar con Control Interno; ver la pregunta de §1.4).

### 1.3 Casos reales que una regla estricta podría romper (leídos en código y semillas, sin consultar producción)

| Caso | ¿Lo rompe la regla propuesta? | Cómo se maneja |
|---|---|---|
| Planes que **ya** están en ejecución con hallazgos sin validar | No | La regla mira solo la **entrada** a «en ejecución» (desde cualquier otro estado). Lo que ya está en ejecución no se toca. Antes de ejecutar en producción se cuenta, solo lectura, cuántos hay (consulta en §12) |
| Planes importados antes del script 28 | No | Sus hallazgos quedaron «validado» por el valor por defecto `28:33` y ya están en ejecución |
| Plan YA formulado que Control Interno importa desde Excel (paso 1b) | No | Entra directo en ejecución (es un `insert`, no un cambio de estado) y sus hallazgos quedan validados (`28:104-108`) |
| Restaurar desde la papelera | No | `pm_restaurar` vuelve a insertar con `pm.interno` (`20_norma_cgsc_y_memoria.sql:354-367`); la regla es sobre `update` y además se salta con `pm.interno` |
| Hallazgo que la Contraloría retira | No | No existe un estado «retirado»; hoy se elimina el hallazgo (papelera, A y C, `PantallaPlanes.tsx:1718-1722`). Eliminado, ya no cuenta |
| Hallazgo agregado a un plan que ya está en ejecución (por ejemplo, un traslado o uno nuevo de Control Interno) | No | Queda en borrador (`28:111-112`), se formula y valida después; mientras tanto no se le reportan avances (con H2, tampoco en la base) |
| Prórrogas | No | Se piden sobre acciones de planes en ejecución (`22:206-225`); no cambian el estado del plan |
| Devolver el plan a «en formulación» con «Editar plan» y volver a suscribir | No | Volver a suscribir exige lo mismo; es lo correcto |
| Pasar un plan de «en formulación» a «cerrado» (por ejemplo, la Contraloría archivó el proceso) | No | Se permite cerrarlo. Pero **no** se puede usar como atajo: el selector «Estado» de «Editar plan» ofrece los tres estados (`Formularios.tsx:271-279`, opciones de `frontend/src/dominio/planes.ts:34-38`), y «formulación → cerrado → en ejecución» saltaría una regla que solo mirara el paso directo (hallazgo del validador del PR #89). Por eso la regla actúa en **cualquier entrada** a «en ejecución»: `new.estado = 'en_ejecucion' and old.estado is distinct from 'en_ejecucion'` |
| Reabrir un plan cerrado (cerrado → en ejecución) | Sí, si tiene hallazgos sin validar o sin acciones | Es coherente: un plan en ejecución debe tener todo validado. Los planes viejos (hallazgos «validado» por el 28) se reabren sin problema, salvo que tengan un hallazgo sin acciones |
| Crear con «Nuevo plan» un plan que ya nace «en ejecución» y después agregarle hallazgos | Hoy sí lo permite; se propone cerrarlo | Hoy «Nuevo plan» propone «en ejecución» por defecto (`Formularios.tsx:119`, `:134`). Al crearlo no tiene hallazgos, así que ninguna regla de conteo lo frena; luego los hallazgos que agrega Control Interno entran en borrador (`28:111-112`) y los plazos corren; los que agrega el Super administrador entran **validados sin formular** (`28:104-108`: si el plan no está en formulación). Propuesta (ver §1.5): un plan creado desde la app nace en formulación; para registrar un plan ya suscrito está «Importar Excel» (función del módulo, `pm.interno`) |
| Plan sin hallazgos (o con un hallazgo sin acciones) | Hoy la base lo deja pasar a ejecución | La ventana de aprobar lo frena (`planes-oficio.ts:63-64`), pero «Editar plan» no. Propuesta: la base exige al menos un hallazgo y que cada hallazgo tenga al menos una acción, con los mismos textos de la pantalla |
| Corrección de datos por el Super administrador | Sí, a propósito | Si de verdad hace falta, se hace con un script revisado (las funciones del módulo activan `pm.interno`) o validando los hallazgos; no desde la pantalla |

### 1.4 Recomendación para H1 (una sola)

**Bloquear en la base y en la pantalla, para todos los roles (también el Super administrador), toda entrada de un
plan a «en ejecución» (venga de «en formulación», de «cerrado» o al crearlo) mientras el plan no tenga hallazgos,
tenga un hallazgo sin acciones o tenga algún hallazgo que no esté «validado».** Un plan creado desde la app nace
siempre en formulación.

- Mensaje (igual en base y pantalla): «Faltan N hallazgo(s) por validar por Control Interno: 3, 5. Valídelos antes de
  suscribir el plan.»
- El cargue en el SIA **no** bloquea; se muestra como aviso amarillo («N hallazgos validados aún sin anotar el cargue
  en el SIA»). Pregunta para Control Interno (no bloquea este plan): ¿el plan se suscribe antes o después de cargarlo
  en el SIA? Si es después, el aviso se puede volver bloqueo con un cambio pequeño.

Alternativas que se consideraron:

| Alternativa | A favor | En contra |
|---|---|---|
| **A. Bloquear en base y pantalla, todos los roles (recomendada)** | Concuerda con el proceso acordado; cubre también «Editar plan»; nadie la salta desde la pantalla | El Super administrador ya no puede suscribir «a la fuerza»; tendría que validar o pedir a Control Interno |
| B. Bloquear solo en la pantalla (ventana de aprobar) | Cambio mínimo, sin script | «Editar plan» la salta (`Formularios.tsx:271-279`); la base seguiría permitiéndolo: es justo el tipo de diferencia que se quiere eliminar |
| C. Bloquear, pero dejar pasar al Super administrador | Flexibilidad para corregir | Rompe la congruencia de roles que pidió Erika; con H3 el Super administrador tampoco debe aprobar su propio trabajo |
| D. Dejar igual y solo avisar | Ningún riesgo de bloquear un trabajo | No arregla nada: el plan corre plazos sin acciones aprobadas |

### 1.5 Cambio exacto de H1

**Base (script 40, sección H1).** Función nueva de disparador y disparador nuevo (no reemplaza ningún objeto), para
`insert` y para `update` del estado:

```sql
create or replace function public.pm_planes_suscribir_guard()
returns trigger language plpgsql as $$
declare v_n int; v_lista text;
begin
  if public.pm_interno() or auth.uid() is null then return new; end if;
  -- Un plan creado desde la app nace en formulación (para un plan ya suscrito: «Importar Excel», que usa pm.interno)
  if tg_op = 'INSERT' then
    if new.estado = 'en_ejecucion' then
      raise exception 'Un plan nuevo empieza en formulación. Para registrar un plan ya suscrito use «Importar Excel».';
    end if;
    return new;
  end if;
  -- Cualquier ENTRADA a ejecución (desde formulación, desde cerrado, en uno o en dos pasos)
  if new.estado = 'en_ejecucion' and old.estado is distinct from 'en_ejecucion' then
    if not exists (select 1 from public.pm_hallazgos where plan_id = new.id) then
      raise exception 'El plan no tiene hallazgos: no se puede poner en ejecución.';
    end if;
    select count(*), string_agg(numero, ', ' order by orden, numero) into v_n, v_lista
      from public.pm_hallazgos h
     where h.plan_id = new.id and not exists (select 1 from public.pm_acciones a where a.hallazgo_id = h.id);
    if v_n > 0 then
      raise exception 'Hallazgos sin acciones: %. Formule sus acciones antes de suscribir el plan.', v_lista;
    end if;
    select count(*), string_agg(numero, ', ' order by orden, numero) into v_n, v_lista
      from public.pm_hallazgos where plan_id = new.id and formulacion_estado <> 'validado';
    if v_n > 0 then
      raise exception 'Faltan % hallazgo(s) por validar por Control Interno: %. Valídelos antes de suscribir el plan.',
        v_n, v_lista;
    end if;
  end if;
  return new;
end $$;
do $$ begin
  if not exists (select 1 from pg_trigger where tgname = 'trg_pm_planes_suscribir_guard'
                   and tgrelid = 'public.pm_planes'::regclass) then
    create trigger trg_pm_planes_suscribir_guard before insert or update of estado on public.pm_planes
      for each row execute function public.pm_planes_suscribir_guard();
  end if;
end $$;
```

- Cubre los tres caminos: «Aprobar y suscribir» (`Oficio.tsx:136-140`), «Editar plan» (`Formularios.tsx:271-279`) y
  la API directa (es la misma tabla), y también el atajo en dos pasos pasando por «cerrado».
- El importador (`pm_importar`, `29:53`) y la papelera (`pm_restaurar`, `20:354`) activan `pm.interno`: no les aplica.
  La restauración de copias usa `session_replication_role = replica` (`scripts/restaurar-respaldo.mjs:94`): los
  disparadores no corren.
- Mismo script, sección H1, en la guarda del hallazgo (`create or replace` de `pm_hallazgos_rol_guard`, copia de
  `28:96-150`): hoy un hallazgo que el **Super administrador** agrega a mano a un plan que no está en formulación queda
  «validado» sin formular (`28:105-108`). Propuesta: esa validación automática solo para las funciones del módulo y
  las tareas sin usuario (`public.pm_interno() or auth.uid() is null`); el Super administrador sigue el camino de
  todos (borrador, `28:111-114`). El importador no cambia (usa `pm.interno`).
- Funciones nuevas: sin `current_date` (usar `public.hoy_colombia()` si hiciera falta una fecha); lo exige
  `tests/fecha-colombia.test.cjs:66-75` para toda definición vigente.

- `auth.uid() is null` (SQL Editor, tareas del servidor) y `pm.interno` (funciones del módulo) pasan, igual que en las
  guardas del 28 (`28:77`, `:105`, `:123`). `pm_hallazgos.numero` y `orden` existen (`13_planes_mejoramiento.sql:47`, `:55`).
- Verificación final: el disparador existe y una prueba dentro de la transacción (plan ficticio en formulación con un
  hallazgo en borrador, como en `36`) debe fallar con el mensaje; si no falla, se deshace todo.

**Pantalla 3.0:**
- `frontend/src/dominio/planes-oficio.ts:53-66` (`revisionAprobacion`): agregar el bloqueo con el mismo texto, contando
  `estadoDe(h) !== 'validado'` (`formulacion.ts:34-35`) solo si `d.v28`; y el aviso amarillo del SIA.
- `features/planes/Oficio.tsx:185-188`: el mensaje verde dice «Todos los hallazgos tienen acciones…»; cambiar a
  «Todos los hallazgos están validados y tienen acciones…».
- `features/planes/Formularios.tsx:271-279`: la misma regla para **cualquier** entrada a «En ejecución» (también
  desde «Cerrado»): si `revisionAprobacion` tiene bloqueos, no ofrecer «En ejecución» y mostrar la nota con los mismos
  textos. Al crear (`p` nulo), el estado por defecto pasa de `'en_ejecucion'` a `'formulacion'` (`Formularios.tsx:119`,
  `:134`) y «En ejecución» no se ofrece. La base lo niega de todos modos.
- Demo (`frontend/src/datos/demo/index.ts:229-305`): mismas reglas al guardar el plan (crear y cambiar de estado) y al
  agregar un hallazgo como Super administrador.

**2.6.2:** retirada; no se cambia. Si alguien la usa, la base rechaza con el mensaje y la 2.x lo muestra con
`pmErr` → `dbErr` (`src/js/19-planes-de-mejoramiento.js:974-980`).

**Pruebas:** `tests/rls.test.mjs` (bloque del 28, `:208-275`): suscribir con un hallazgo en borrador → error con
«Faltan 1 hallazgo(s)»; **camino en dos pasos: formulación → cerrado (bien) → en ejecución (error)**; reabrir un plan
cerrado con todo validado → bien; plan sin hallazgos → error; hallazgo sin acciones → error; crear un plan «en
ejecución» desde la app (Control Interno y Super administrador) → error; crearlo en formulación → bien; validar y
suscribir → bien; Super administrador también rechazado; plan importado por Control Interno ya en ejecución → bien;
hallazgo agregado a mano por el Super administrador a un plan en ejecución → queda en borrador; `update` de otro campo
de un plan en ejecución con hallazgos sin validar → bien (la regla no mira planes ya suscritos).
`tests/fecha-colombia.test.cjs:66-75` debe seguir pasando (funciones nuevas sin `current_date`). Vitest: `pruebas/paridad-planes-oficio.test.ts:79-94` agrega el caso nuevo y
se marca como diferencia intencional con la 2.x (como hizo el commit `a44c4ee`).

---

## 2. H3 a fondo: el Super administrador valida su propio trabajo

### 2.1 Verificación

- Formulación: el Super administrador puede formular (`formulacion.ts:45`), enviar (`36:113`, condición
  `v_rol = 'admin'`) y validar (`28:302`) el mismo hallazgo; `pm_revisar_formulacion` no compara
  `formulacion_enviado_por` con quien revisa (`28:295-320`).
- Avances: `pm_reportar_avance` valida de inmediato si quien reporta es A o C y pide `p_validar` (`22:200-202`), y
  `pm_revisar_avance` no compara `reportado_por` con quien revisa (`19:116-138`). La casilla «Validar de inmediato»
  aparece a quien edita planes (`features/planes/Formularios.tsx:833-838`).
- El comentario del dominio dice «nadie se valida a sí mismo» (`formulacion.ts:3`): para el Super administrador no es
  cierto.
- **Quién queda afectado en la práctica:** Control Interno nunca envía formulaciones (`36:113`) y, con H2, tampoco
  reporta avances. Por eso la regla solo cambia algo para el **Super administrador**. Cuántas cuentas de Control
  Interno hay: por verificar (no se consultó producción).

### 2.2 Las dos variantes, listas para elegir

| | **Variante A · Bloquear (recomendada)** | Variante B · Dejar igual |
|---|---|---|
| Regla | Nadie valida ni devuelve lo que él mismo envió o reportó | El Super administrador puede hacerlo todo, «para corregir» (`28:16`) |
| Base (script 40, sección H3) | `pm_revisar_formulacion`: si `lower(h.formulacion_enviado_por) = lower(v_mail)` y no está vacío → «No puede validar ni devolver una formulación que usted mismo envió: la revisa otra persona de Control Interno». `pm_revisar_avance`: si `v.reportado_por = auth.uid()` → «Un avance no lo valida quien lo reportó». `pm_reportar_avance`: si `p_validar` → «Un avance lo valida otra persona: envíelo y Control Interno lo revisa» (se deja el parámetro para no cambiar la firma) | Ningún cambio en la base |
| Pantalla 3.0 | Quitar la casilla «Validar de inmediato» (`Formularios.tsx:833-838`); en `Formulacion.tsx:170-190` no mostrar «Validar/Devolver» si `h.formulacion_enviado_por` es el correo de la sesión; en «Revisar avance» (`PantallaPlanes.tsx:324-331`) no mostrarlo si el avance lo reportó la misma cuenta (`reportado_email`, columna de `13:99`) | Corregir el comentario `formulacion.ts:3` («…salvo el Super administrador, que corrige») y el texto de la casilla |
| Demo | `datos/demo/index.ts:830-843` y la revisión de avances, misma regla | Sin cambio |
| DATIC / demo guiada | «Nadie se valida a sí mismo» (segregación de funciones) se puede afirmar | No afirmar «nadie se valida a sí mismo»; decir «el Super administrador puede corregir, y todo queda en la bitácora» |
| A favor | Congruencia total de roles; control clásico de separación de funciones que DATIC revisará | Cero riesgo de dejar algo sin quién lo valide |
| En contra | Si solo existe una cuenta de Control Interno y está ausente, lo que envió el Super administrador espera | Contradice el principio que se va a presentar |

**Recomendación: Variante A.** Afecta solo al Super administrador y el Super administrador no es quien formula
(formula la dependencia) ni quien valida (valida Control Interno).

**Hueco que la variante A debe cerrar también (validador del PR #89):** el Super administrador puede **modificar** el
análisis de causa o las acciones de un hallazgo que la dependencia ya envió (la guarda lo deja pasar: `28:123` para el
hallazgo y `31:28-30` para la acción) y después validarlo. No valida «su envío», pero sí su propio cambio. Propuesta en
el script 40 (variante A): mientras un hallazgo está «enviado», **nadie** cambia su análisis de causa
(`causa_metodo`, `causa_raiz`, `causa_documento`, `causa_detalle`) ni crea, cambia o borra sus acciones, tampoco el
Super administrador. Si hay que corregir, Control Interno lo devuelve y se corrige en «devuelto». Cambio:
`create or replace` de `pm_hallazgos_rol_guard` (copia de `28:96-150`, la misma de la sección H1) y de
`pm_acciones_rol_guard` (copia de `31:22-64`): antes de la salida temprana del Super administrador (`28:123`,
`31:28-30`), comprobar el estado «enviado» del hallazgo. Las funciones del módulo (`pm.interno`) y las tareas sin
usuario siguen pasando. Prueba: Super administrador cambia la causa raíz de un hallazgo enviado → error; agrega una
acción a un hallazgo enviado → error; en «devuelto» → bien.

**Nota para el documento de DATIC (no es un cambio):** los avances que trae un archivo importado por Control Interno o
el Super administrador entran ya «validados» por quien importa (`29:99-104`). Es la carga de la historia de planes que
ya estaban en ejecución (la dependencia no los trae, `29:99`), no una autovalidación de trabajo nuevo; queda en la
bitácora con la observación «Importado del archivo …» (`29:101-104`).

**2.6.2:** retirada. Si se usara, «Validar de inmediato» (`src/js/19-planes-de-mejoramiento.js:2449`) daría el error
de la base. Sin cambio.

**Pruebas (variante A):** `tests/rls.test.mjs`: admin envía y luego valida → error; admin envía y Control Interno
valida → bien; admin reporta avance y lo valida → error; `p_validar = true` → error. Vitest: la casilla ya no aparece
(`pruebas/paridad-planes-formularios.test.ts`, por verificar qué caso cubre la casilla).

---

## 3. H2 · Control Interno puede reportar avances en la base

**Verificación.** `pm_reportar_avance` vigente es la del 22 (`22_fecha_colombia.sql:170-204`; no hay versión
posterior: búsqueda de `pm_reportar_avance` en `supabase/`, solo 13, 22 y el 00 generado). Niega al Alcalde (`22:183`) y
a la dependencia ajena (`22:184-186`); **no** niega a Control Interno y **no** revisa el estado del plan ni del
hallazgo. La pantalla 3.0 oculta el botón a Control Interno con `ctx.rol !== 'control_interno'`
(`PantallaPlanes.tsx:227` y `:402`), aunque la regla del dominio `puedeReportar` sí lo incluye
(`frontend/src/dominio/planes.ts:702-705`). `pm_avances` no tiene política de escritura: solo lectura
(`13_planes_mejoramiento.sql:217-226`), así que la función es el único camino.

**Base (script 39).** `create or replace` de `pm_reportar_avance` (misma firma, copia de `22:170-204`) cambiando solo:
- rol: `if coalesce(v_rol, '') not in ('admin','secretario','enlace') then raise exception 'Los avances los reporta la
  dependencia responsable; Control Interno los valida';`
- estado: `if (select estado from pm_planes where id = v_a.plan_id) = 'formulacion' then raise exception 'El plan aún
  no está suscrito: los avances se reportan cuando esté en ejecución';`
- hallazgo: `if coalesce((select formulacion_estado from pm_hallazgos where id = v_a.hallazgo_id), 'validado') <>
  'validado' then raise exception 'Podrá reportar avances cuando Control Interno valide la formulación de este
  hallazgo';` (mismo texto de la pantalla, `PantallaPlanes.tsx:316`).
- más el soporte obligatorio de H10.
- Opcional en el mismo script (recomendado): la política `soportes_ins_pm` (`13:390-392`) solo existe para que Control
  Interno suba soportes de avances. Con H2 ya no se usa: `alter policy soportes_ins_pm on storage.objects with check
  (false)` con un comentario que explique por qué. Por verificar que el usuario del SQL Editor puede alterar políticas
  de `storage.objects` (sí pudo crearlas: scripts 13, 20 y 29 en producción).

**Pantalla 3.0.** Quitar `control_interno` de `puedeReportar` (`planes.ts:702-705`) y dejar de repetir
`ctx.rol !== 'control_interno'` en `PantallaPlanes.tsx:227` y `:402`. Ajustar `pruebas/paridad-planes-formularios.test.ts:174`
(espera `true` para Control Interno) como diferencia intencional con la 2.x. Demo: `datos/demo/index.ts:775-782` usa
`puedeReportar`, queda alineada sola; agregar plan suscrito y hallazgo validado.

**2.6.2.** `pmCanReport` incluye a quien edita, o sea a Control Interno (`src/js/19-planes-de-mejoramiento.js:84-85`):
en la 2.x Control Interno sí tiene el botón. **No es bloqueante** porque la 2.x está retirada (`src/index.html:6-21`),
**salvo** la copia de `sentisalud.github.io` (ver §0, punto 2). Desde la 2.x tampoco se revisa el estado del hallazgo:
la base daría el mensaje.

**Pruebas.** `tests/rls.test.mjs`: Control Interno reporta → error; dependencia con plan en formulación → error; con
hallazgo enviado → error; con plan suscrito y hallazgo validado → bien; Alcalde → error (ya existe la regla). Revisar
`tests/fecha-colombia.test.cjs` (usa `pm_reportar_avance`; por verificar qué comprueba).

---

## 4. H4 · Control Interno puede borrar acciones en la base

**Verificación.** La guarda vigente es la del 31 (`31_seguimiento_daci_metas.sql:22-67`) y deja pasar el borrado de
Control Interno (`31:33`); la política `pm_acc_del` lo permite (`28:257-262`). La pantalla solo muestra la papelera de
la acción a quien formula (`PantallaPlanes.tsx:361-385`, condición `puedeFormular` en `:361`). La demo sí lo deja
(`datos/demo/index.ts:735-738`: con `id` y sin cambios, `guardadoPermitido` no frena a Control Interno).

**Cuidado (por qué no basta con cambiar la guarda):** las acciones se borran en cascada al borrar su hallazgo o su
plan (`13:63-64`, `on delete cascade`), y Control Interno **sí** debe poder borrar hallazgos (`28:236-239`; botón
`PantallaPlanes.tsx:1718-1722`). En la cascada el disparador de la acción sí se ejecuta; si la guarda negara el borrado
a Control Interno, también fallaría borrar un hallazgo.

**Base (script 39).** Solo la política, sin tocar la guarda:
```sql
alter policy pm_acc_del on public.pm_acciones
  using (public.current_rol() = 'admin'
         or (public.current_rol() in ('secretario','enlace') and dependencia_id = public.current_dep()
             and exists (select 1 from public.pm_hallazgos h where h.id = hallazgo_id
                          and h.formulacion_estado in ('borrador','devuelto'))));
```
Un `delete` directo de Control Interno deja de ver la fila (0 filas borradas). La cascada del hallazgo no pasa por la
política (las acciones referenciales de llaves foráneas no aplican RLS: por verificar en PGlite con la prueba de abajo)
y la guarda la deja pasar (`31:33`). Se actualiza el comentario de la guarda en la documentación del script.

**Pantalla 3.0.** Nada que mostrar (ya no hay botón). Demo: en `datos/demo/index.ts:735-738`, negar `eliminar('acc')`
a Control Interno con el texto «Las acciones las formula la dependencia; Control Interno las valida o las devuelve».

**2.6.2.** `pmDelete` deja borrar a quien edita (`src/js/19-planes-de-mejoramiento.js:769-784`, botón en `:4720-4728`).
Con la base nueva, Control Interno vería «Acción eliminada» sin que se borre nada (0 filas, sin error). No bloqueante
(2.x retirada); mismo aviso de `sentisalud`.

**Pruebas.** `tests/rls.test.mjs`: Control Interno `delete` de una acción → 0 filas; Control Interno borra el hallazgo
→ se borran sus acciones (cascada); dependencia borra su acción en borrador → bien; en validado → 0 filas.

**Prueba de que la cascada no pasa por RLS (pedida por el validador).** La idea era probarla HOY con `pm_avances`, que
no tiene política de borrado (`13:220-222`). No se puede por la pantalla ni con una cuenta: la guarda de borrado
impide borrar una acción o un hallazgo con avances (`13:147-160`), y la única forma de borrar un plan con avances es
`pm_eliminar_plan`, que es `security definer` y borra los avances antes (`19:151-165`), así que ahí no hay RLS que
probar. Se prueba entonces con el mismo caso de H4, en dos tiempos: (1) ANTES del 39, en PGlite, una cuenta de Control
Interno borra un hallazgo con una acción sin avances y la acción desaparece (hoy `pm_acc_del` lo permite); (2)
DESPUÉS del 39, el mismo borrado sigue funcionando aunque `pm_acc_del` ya no nombre a Control Interno y el `delete`
directo de la acción da 0 filas. Si (2) falla, la cascada SÍ pasa por RLS y hay que cambiar el enfoque (guarda con
excepción para la cascada) antes de seguir.

---

## 5. H5 · La dependencia puede crear planes y hallazgos directamente en la base

**Verificación.** `pm_planes_ins` admite a secretario y enlace (`28:204-206`) y `pm_hall_ins` admite hallazgos de su
dependencia (`28:225-228`). La pantalla solo ofrece a la dependencia el cargue del informe (`PantallaPlanes.tsx:929`);
«Nuevo plan» y «Agregar hallazgo» exigen `ctx.edita` (`:533-541`, `:1503-1509`). Revisado además, con la misma lógica:
- `pm_planes_upd` deja a la dependencia actualizar el plan que creó mientras está en formulación (`28:207-212`); en la
  3.0 todas las escrituras del plan exigen `edita` (`Formularios.tsx:174`, `Oficio.tsx:56-60`, `Oficio.tsx:136-140`,
  `Evaluacion.tsx:120`).
- `pm_hall_del` deja a la dependencia borrar su hallazgo en borrador o devuelto (`28:235-239`); en la pantalla el
  borrado del hallazgo es solo con `edita` (`PantallaPlanes.tsx:1700-1722`).
- La dependencia SÍ debe seguir actualizando sus hallazgos (análisis de causa: `Formulacion.tsx:233`); eso no cambia.

**Base (script 39).**
```sql
alter policy pm_planes_ins on public.pm_planes
  with check (public.current_rol() in ('admin','control_interno'));
alter policy pm_planes_upd on public.pm_planes
  using (public.current_rol() in ('admin','control_interno'))
  with check (public.current_rol() in ('admin','control_interno'));
alter policy pm_hall_ins on public.pm_hallazgos
  with check (public.current_rol() in ('admin','control_interno'));
alter policy pm_hall_del on public.pm_hallazgos
  using (public.current_rol() in ('admin','control_interno'));
```
`pm_importar` sigue funcionando para la dependencia: es `security definer` (`29:17`) y las tablas no tienen RLS
forzado (`supabase/huella_esquema.json`, `rls_forzado: false`), así que su `insert` no pasa por estas políticas (por
verificar en PGlite con la prueba de abajo). La lectura `pm_planes_read` sigue con `created_by = auth.uid()` (`28:199`)
para que la dependencia vea el plan que cargó aunque aún no tenga hallazgos suyos.

**Pantalla 3.0.** Nada. Demo: `datos/demo/index.ts:288-292` deja a la dependencia crear planes con `guardar('plan')`
sin id, y `:293-297` crear hallazgos: negar ambos (solo por `importar`, `:1015`).

**2.6.2.** `pmSave` solo deja a quien edita (`src/js/19-planes-de-mejoramiento.js:730-731`): la 2.x nunca usó este
permiso de la dependencia. Sin cambio, sin riesgo.

**Pruebas.** `tests/rls.test.mjs:215-219` hoy **usa** este permiso para preparar el flujo del 28 (la dependencia
inserta el plan y el hallazgo a mano): hay que preparar con `pm_importar` de `secA` o con el admin y convertir los
pasos 0, 2 y 3 en «error». Agregar: dependencia `update` del plan → 0 filas; dependencia `delete` de su hallazgo →
0 filas; `pm_importar` de la dependencia → bien (ya existe, `:304`). Vitest: `pruebas/datos-planes-dependencia.test.ts`
(por verificar si crea planes a mano en la demo).

---

## 6. H6 · Documentos del plan: mostrar la pestaña a la dependencia

**Verificación.** La base deja a la dependencia subir documentos a los planes que ve y ver solo los que ella subió
(`29:116-133`); no la deja enviarlos a la papelera (`20:198-201`, solo A y C). La 3.0 oculta la pestaña a secretario y
enlace (`PantallaPlanes.tsx:1283-1289`). La capa de datos ya lo soporta: Supabase lee `archivo_documentos` con RLS
(`datos/supabase/index.ts:602-607`) y la demo filtra los suyos (`datos/demo/index.ts:654-656`) y le deja subir
(`:871-884`). El informe validado por el PR #88 confirmó que la dependencia ya sube un documento por otra vía (la copia
del informe al importar).

**Base.** Ningún cambio.

**Pantalla 3.0.**
- `PantallaPlanes.tsx:1283-1289`: mostrar la pestaña también a secretario y enlace, con el título «Mis documentos» y
  una nota «Aquí ve solo los documentos que usted subió».
- `features/planes/Memoria.tsx:70-170` (`TabDocumentos`): separar dos permisos: `puedeSubir` (A, C, secretario y
  enlace) para «Subir documento» (`:115-118`) y `edita` (A y C) para «Enviar a la papelera» (`:160-168`).
- `PantallaPlanes.tsx:1441-1444`: pasar `puedeSubir`.

**2.6.2.** Oculta la pestaña igual (`src/js/19-planes-de-mejoramiento.js:1581-1586`). Retirada: sin cambio.

**Pruebas.** Vitest: la dependencia ve la pestaña, sube un documento en la demo y no ve «papelera»; Control Interno ve
todo como antes. `tests/rls.test.mjs:319-326` ya prueba la base.

---

## 7. H7 · Texto «Solo Control Interno…»

**Verificación.** `pm_revisar_formulacion` deja a A y C (`28:302`) y dice «Solo Control Interno valida o devuelve la
formulación» (`28:303`). Igual la demo (`datos/demo/index.ts:834-835`).

**Base (script 39).** `create or replace` de `pm_revisar_formulacion` (copia de `28:295-320`) con el texto «Solo Control
Interno o el Super administrador validan o devuelven la formulación». Si Erika elige H3-A, el script 40 vuelve a
reemplazar esta función con la regla de §2 (mismo texto).

**Pantalla 3.0.** `datos/demo/index.ts:835`, mismo texto. **2.6.2:** no tiene formulación (búsqueda de
`pm_revisar_formulacion` en `src/js`: sin resultados). **Pruebas:** `tests/rls.test.mjs:249` busca `/Solo Control
Interno/`: sigue coincidiendo con el texto nuevo.

---

## 8. H8 · El aviso de informe repetido muestra el correo de quien lo cargó

**Verificación.** `pm_buscar_informe` devuelve `coalesce(pr.email, '')` como `creado_por` a cualquier rol activo
(`28:345-355`); la pantalla lo muestra a la dependencia: «…, por {creado_por}» (`features/planes/Importar.tsx:244-246`).
`pm_importar` también lo pone en su error (`29:43-50`). Ya estaba registrado como O3 en
`docs/migracion/MATRIZ_PERMISOS.md:108` y `:230`.

**Base (script 39).** Sin cambiar las columnas que devuelve la función (cambiarlas exigiría borrarla y crearla de
nuevo, que el conector rechaza y que rompería el contrato de la app: `datos/contratos/index.ts:363-366`,
`datos/supabase/index.ts:710-720`):
- `pm_buscar_informe` (copia de `28:345-355`): `creado_por` pasa a ser «quién y cuándo», sin correo:
  ```sql
  coalesce(case when pr.rol in ('secretario','enlace') then d.nombre
                when pr.rol = 'control_interno' then 'Control Interno'
                when pr.rol = 'admin' then 'el Super administrador' end, 'otra cuenta')
    || ' el ' || to_char((p.created_at at time zone 'America/Bogota')::date, 'DD/MM/YYYY')
  ```
  con `left join public.dependencias d on d.id = pr.dependencia_id` (`profiles.rol` y `profiles.dependencia_id`:
  `01_schema.sql:45-54`; `pm_planes.created_at`: `13:22`). Limitación: usa el rol y la dependencia **actuales** de la
  cuenta, no los del día del cargue.
- `pm_importar` (copia de `29:16-111`): el mensaje pasa a «Este informe ya fue cargado (plan «%», por % el %). Pida a
  Control Interno que le asigne sus hallazgos.» con la misma etiqueta.

**Pantalla 3.0.** Ningún cambio obligatorio: «…, por Secretaría de Salud Pública el 12/11/2026» se lee bien
(`Importar.tsx:246`). Demo: ya devuelve `creado_por: ''` (`datos/demo/index.ts:860-870`); poner la misma etiqueta para
que la demo muestre lo mismo que la app real.

**Backend.** Las columnas de la función no cambian, así que `backend/src/control_entes/core/esquema_conocido.py`
(columnas de funciones) queda igual; la huella de la función sí cambia (ver §10).

**Pruebas.** `tests/rls.test.mjs:240` y `:268`: además de encontrar el plan, comprobar que `creado_por` **no** contiene
`@` y sí contiene la fecha. Prueba del mensaje de `pm_importar` repetido, sin `@`.

---

## 9. H10 · La base no exige soporte

**Verificación.**
- Avance: `pm_reportar_avance` acepta `p_orfeo = ''` y `p_path = null` (`22:171-172`, `22:194-198`). La pantalla exige
  PDF o radicado (`frontend/src/dominio/planes.ts:688`; 2.x `src/js/19-planes-de-mejoramiento.js:2481-2482`).
- Cierre de requerimiento: `cerrar_requerimiento` vigente es la del 36 (`36_rol_nulo_niega.sql:68-101`) con
  `p_path default null` (`36:69`). La 3.0 siempre sube el PDF (`datos/supabase/index.ts:1039-1052`;
  `features/requerimientos/PantallaCarga.tsx:69`) y la 2.6.2 también lo exige (`src/js/07-vistas-operacion.js:294`).

**Base (script 39).**

**Dónde va la revisión nueva (obligatorio, para no cambiar los mensajes de error que ya esperan las pruebas):**
DESPUÉS de todas las revisiones actuales y justo antes de escribir.
- En `cerrar_requerimiento`: después de rol, existencia, dependencia, estado, radicado y fechas
  (`36_rol_nulo_niega.sql:77-89`) y antes del `update` (`36:90-95`).
- En `pm_reportar_avance`: después de las revisiones de rol, dependencia, fecha, cantidad, descripción y avance
  pendiente (`22_fecha_colombia.sql:182-192`; con H2, también después de las nuevas de plan suscrito y hallazgo
  validado) y antes del `insert` (`22:194-198`).
- Así, una llamada sin ruta de un rol sin permiso sigue recibiendo «Tu rol no puede registrar respuestas ORFEO», que es
  lo que esperan `backend/tests/integracion/test_contexto_bd.py:575-610` y `tests/rol-nulo-niega.test.mjs:163-168`
  (requerimiento inexistente, radicado mal, fecha futura).

- En `pm_reportar_avance` (la misma de H2): radicado, si viene, de 10 a 20 dígitos (como la pantalla); y «al menos uno»:
  ```sql
  if coalesce(trim(p_orfeo), '') <> '' and trim(p_orfeo) !~ '^[0-9]{10,20}$' then
    raise exception 'El radicado ORFEO debe tener entre 10 y 20 dígitos'; end if;
  if coalesce(trim(p_orfeo), '') = ''
     and (p_path is null or p_path not like 'pm/' || v_a.plan_id || '/%' or coalesce(p_hash, '') !~ '^[0-9a-f]{64}$') then
    raise exception 'Adjunta el PDF del soporte o indica el radicado ORFEO'; end if;
  ```
  La ruta `pm/<plan>/<acción>_<hora>.pdf` es la que usan la 3.0 (`datos/supabase/index.ts:662`) y la 2.x
  (`src/js/19-planes-de-mejoramiento.js:840`); la huella es hexadecimal en minúsculas de 64 caracteres
  (`frontend/src/dominio/huella-archivo.ts:10-14`, `src/js/02-utilidades.js:56-60`).
- `cerrar_requerimiento` (copia de `36:68-101`, misma firma): `if p_path is null or p_path not like v_req.vigencia ||
  '/%' or coalesce(p_hash, '') !~ '^[0-9a-f]{64}$' then raise exception 'Adjunta el soporte en PDF'; end if;`
  (ruta de `frontend/src/dominio/requerimientos.ts:208-215` y `src/js/04-capa-de-datos.js:392-398`).
- Refuerzo opcional, por verificar: comprobar que el archivo existe en `storage.objects` (depósito `soportes`). Depende
  de que el dueño de la función pueda leer `storage.objects` en Supabase y de cómo lo simula PGlite
  (`tests/rls.test.mjs:9`). Se deja para una segunda pasada.

**Pantalla.** Sin cambios (ya lo exigen). **2.6.2:** ya lo exige en las dos (citas arriba): sin riesgo.

**2.6.0 de `sentisalud`:** corrección a la ronda 1 (decía que no estaba en el repositorio): sí está, en el commit
`e5e4f0c` (`package.json` 2.6.0). Exige el PDF al cerrar (`e5e4f0c:src/js/07-vistas-operacion.js:294`), lo sube a
`${vigencia}/…` (`e5e4f0c:src/js/04-capa-de-datos.js:398`) y en avances exige PDF o radicado
(`e5e4f0c:src/js/19-planes-de-mejoramiento.js:2421-2423`) con ruta `pm/<plan>/…` (`:781`). H10 no la afecta. Que lo
publicado en `sentisalud` sea idéntico a ese commit: por verificar.

**Pruebas que se repiten (y deben seguir pasando sin cambiar sus mensajes esperados):**
`backend/tests/integracion/test_contexto_bd.py:575-610` (llama `cerrar_requerimiento` sin ruta y espera el error de
rol) y `tests/rol-nulo-niega.test.mjs:163-168` (inexistente, ya cerrado, radicado mal, fecha futura). Con la revisión
en el lugar indicado arriba sus errores no cambian. Lo que SÍ cambia en `tests/rol-nulo-niega.test.mjs`: los cierres que
esperan salir bien no llevan ruta y hay que agregarles ruta y huella ficticias: el ayudante `cerrar` (`:96-99`, se
espera `estado: 'cerrado'` para admin, secretario y enlace en `:175-176`) y el primer cierre de «cerrar ya cerrado»
(`:165`); el segundo (`:166`) sigue dando «ya está cerrado». `tests/rls.test.mjs:165-169`: el cierre bueno de
`secA` (`:168-169`) pasa a llevar ruta y huella ficticias, y se agrega «sin PDF → error». Avance: sin soporte → error;
radicado de 5 dígitos → error; con PDF → bien; con radicado válido → bien.

---

## 10. H12 · Correos ficticios con dominio institucional en la demo

**Verificación.** Cuentas demo `*.demo@cali.gov.co` (`frontend/src/datos/demo/index.ts:53-94`), lista de ingreso de la
demo (`features/sesion/PantallaIngreso.tsx:14-18`), semilla `secretario.demo@cali.gov.co` en
`formulacion_enviado_por` (`datos/demo/planes-semilla.ts:309`; además no coincide con la cuenta
`secretaria.demo@…`) y nueve titulares `responsable.ejemploN@cali.gov.co` en el directorio de la demo
(`datos/demo/directorio-semilla.ts:50-106`). En total, `demo@cali.gov.co` aparece 122 veces en 48 archivos (casi todos
pruebas). La 2.x tiene sus propias cuentas demo (`src/js/04-capa-de-datos.js`).

**Ajuste necesario a la propuesta del coordinador:** la app **exige** el dominio `@cali.gov.co` en el directorio y en
las cuentas (`frontend/src/dominio/directorio.ts:48-54` `normalizarCorreo`; `dominio/cuentas.ts:79` y `:89`;
`dominio/configuracion.ts:28-34`). Si solo se cambia el dominio de los datos ficticios, la demo mostraría «titular
incompleto» y no dejaría preparar cuentas: la demo dejaría de mostrar lo que hace la app real.

**Recomendación.**
1. Dominio reservado para ejemplos `ejemplo.test` (el nombre `.test` está reservado y nunca existe en internet):
   cuentas `admin.demo@ejemplo.test`, etc.; semilla y directorio igual (y corregir `secretario` → `secretaria`).
   Alternativa equivalente: `ficticio.test`, que el repositorio ya usa desde `420b446` en las pruebas de la base
   (`tests/rls.test.mjs:54`, `tests/rol-nulo-niega.test.mjs`, `backend/tests/integracion/preparar_bd.py:93`); usar el
   mismo dominio en todo el repositorio es más ordenado. Lo decide el implementador; ambos son seguros.
2. Aceptar ese dominio **solo en la variante demo**, sin que las funciones puras dependan del entorno (observación
   del validador): `normalizarCorreo` (`dominio/directorio.ts:49-54`) y `CORREO_CALI` (`dominio/configuracion.ts:28`)
   reciben el dominio extra como parámetro desde la capa de datos de la demo; no leen `VITE_VARIANTE`, cuyo valor por
   defecto es «demo» (`frontend/src/config/entorno.ts:29`). En la variante institucional nada cambia; una prueba lo
   comprueba. La base y la función `gestion-cuentas` siguen exigiendo `@cali.gov.co` (`supabase/07_correo_institucional.sql:39`;
   `supabase/functions/gestion-cuentas/index.ts:95`, citas del validador): aunque la pantalla aceptara otro dominio por
   error, la app real no lo guardaría.
3. Reemplazo en las 48 pruebas con un solo cambio mecánico y revisión del diff.
4. La 2.x: retirada; no se cambia.
5. Por verificar en la pasada técnica de la demo: que «Notificar» por correo en la demo no abra un correo a un buzón
   real (hoy apuntaría a `@cali.gov.co`).

Alternativa: dejar `@cali.gov.co` y confirmar con DATIC que esos buzones no existen. Más simple, pero depende de un
tercero y el guion no podría decir «datos 100 % ficticios».

---

## 11. Archivos y objetos que cambian, en resumen

**Script 39 · `supabase/39_alinear_permisos_planes.sql`** (provisional) · una sola transacción, idempotente:
1. Protección, como el 36 (`36:38-66`): cada función que se reemplaza debe tener una huella conocida (la vigente o la
   que deja este script) y seguir siendo `security definer` con `search_path=public`; si no, se detiene sin cambiar
   nada. Funciones: `pm_reportar_avance` (22), `cerrar_requerimiento` (36), `pm_revisar_formulacion` (28),
   `pm_buscar_informe` (28), `pm_importar` (29). Las huellas se calculan en PGlite al implementar y se comparan, solo
   lectura, con prueba y producción antes de ejecutar.
2. `alter policy` de `pm_acc_del`, `pm_planes_ins`, `pm_planes_upd`, `pm_hall_ins`, `pm_hall_del` (y opcional
   `soportes_ins_pm`).
3. `create or replace` de las cinco funciones; permisos reaplicados tal cual (`22`/`13:380-387`, `26:17-18`,
   `28:357-360`, `29:113-114`), sin dar ninguno más.
4. Verificación final, todo `true`: textos de las políticas nuevas (`pg_policies`), huellas nuevas, y pruebas dentro
   de la transacción con una cuenta ficticia simulada (como `36`): Control Interno no reporta, sin soporte no reporta,
   sin PDF no cierra, `pm_buscar_informe` sin `@`. Si alguna falla, se deshace todo.
5. Sin la palabra que rechaza el conector, tampoco en comentarios.
6. Reversa: `supabase/consultas/deshacer_39.sql` (vuelve a las versiones de 22, 28, 29 y 36 y a los textos de las
   políticas del 28), como `deshacer_28.sql`.

**Script 40 · `supabase/40_suscribir_y_autovalidacion.sql`** (solo tras la decisión de Erika): H1 (§1.5) y, si elige
A, H3 (§2.2). Mismas protecciones; reemplaza `pm_revisar_formulacion` (la del 39), `pm_revisar_avance` (19) y
`pm_reportar_avance` (la del 39).

**Lo que hay que regenerar en el repositorio** (comandos ya usados en la bitácora del 1-dic, fila de A1 a B6):
`node scripts/generar-instalador.mjs` (el 00 incluye todo script numerado salvo 11, 15, 21 y 25,
`scripts/generar-instalador.mjs:23-33`); `npm run bd:huella` en `frontend/` (`supabase/huella_esquema.json` guarda las
huellas de funciones y los textos de políticas); el generador de `backend/.../core/esquema_conocido.py`
(`backend/src/control_entes/herramientas/esquema_conocido.py`); `npm run tipos:bd` (las firmas no cambian: por
verificar que el archivo quede igual).

**Pruebas que se rompen si no se ajustan (además de las de cada hallazgo):**
- `tests/rol-nulo-niega.test.mjs:110-121` instala todo **sin el 36** y espera que `cerrar_requerimiento` tenga la
  huella del 22. Con el 39 instalado, la huella sería la del 39 y la prueba fallaría. Ajuste: instalar sin el 36 y sin
  los scripts posteriores (`instaladorSin(['36','39','40'])` o «hasta el 34»). **No afecta producción**, solo la
  prueba.
- Volver a ejecutar el 36 después del 39 se detiene sin cambiar nada (su protección no reconocerá la huella nueva de
  `cerrar_requerimiento`). Es el comportamiento correcto; se anota en el encabezado del 39.
- `tests/rol-nulo-niega.test.mjs:96-99`, `:165`: cierres válidos sin ruta (H10, §9).
- `backend/tests/integracion/test_contexto_bd.py:575-610`: debe seguir dando «Tu rol no puede registrar respuestas
  ORFEO» (H10 va después de las revisiones de rol; §9).
- `tests/rls.test.mjs:214-219`: prepara el flujo con inserciones de la dependencia que H5 niega (§5).
- `pruebas/paridad-planes-formularios.test.ts:174` (H2) y `pruebas/paridad-planes-oficio.test.ts:79-94` (H1).
- Pruebas de «Nuevo plan» que esperen el estado por defecto «en ejecución» (H1): por verificar al implementar.
- `tests/rol-aplicacion.test.mjs:151-156` y `backend/tests/integracion/test_rol_aplicacion.py:204-208` dejan fuera los
  disparadores (revisión del validador); los `create or replace` conservan permisos: no deberían cambiar (se repiten).

**Pruebas nuevas que no pueden faltar (lista del validador del PR #89):**
1. H1 en dos pasos: formulación → cerrado → en ejecución, con hallazgos sin validar → error (§1.5).
2. H10 en el backend: `test_contexto_bd.py:575-610` repetida tal cual, sin cambiar el mensaje esperado (§9).
3. Cascada de H4: antes y después del 39, Control Interno borra un hallazgo y sus acciones se van; por qué no se puede
   usar `pm_avances` para esto (§4).
4. Funciones nuevas sin `current_date`: `tests/fecha-colombia.test.cjs:66-75` ya lo revisa para toda definición
   vigente; se repite y debe pasar.

---

## 12. Orden de ejecución y esfuerzo

1. **Implementación** en `fix/alinear-permisos-planes` (agente implementador): script 39, reversa, pruebas
   (`tests/rls.test.mjs`, `tests/rol-nulo-niega.test.mjs`, vitest), regeneraciones, cambios de la 3.0 (H2 limpieza,
   H4 y H5 en la demo, H6, H7 demo, H8 demo, H12) y `docs/PLANES_DE_MEJORAMIENTO.md:60-82` al día. Commit y push en
   cada paso. ≈ 1,5 días de agente.
2. **Validación** por otro agente que repite las pruebas y busca errores. ≈ 0,5 día.
3. **Decisión de Erika sobre H1 y H3** → script 40 con sus pruebas y su validación. ≈ 0,5 día + 0,5 día.
4. **`control-entes-prueba`**: lectura previa (huellas de las cinco funciones, textos de las cinco políticas), script
   39, verificación todo `true`; luego 40. Regla de Supabase del 4-dic-2026 (autorización permanente para scripts ya
   validados).
5. **Producción**: lectura previa (huellas iguales a las de prueba; y, solo lectura, cuántos planes en formulación
   tienen hallazgos sin validar, para saber a quién le aparecerá el bloqueo de H1:
   `select p.id, count(*) filter (where h.formulacion_estado <> 'validado') from pm_planes p join pm_hallazgos h on
   h.plan_id = p.id where p.estado = 'formulacion' group by p.id`), script 39, verificación; después 40.
   **Antes:** avisar a Control Interno y decidir sobre la copia de `sentisalud.github.io` (§0, punto 2).
6. **Publicar la 3.0** con `node scripts/publicar-pages.mjs`. La base puede ir primero sin riesgo: todo lo que niega,
   la 3.0 ya no lo ofrece, y la 3.0 ya manda PDF y soporte; lo nuevo de pantalla (H1 bloqueo, H6) llega al publicar.

Riesgos que quedan:
- Que la copia de `sentisalud` siga en uso por Control Interno (errores nuevos para ellos).
- Lo «por verificar»: cascada sin RLS (H4), `pm_importar` sin RLS (H5), alterar políticas de `storage.objects` (H2
  opcional), que lo publicado en `sentisalud` sea el commit `e5e4f0c`. Lo técnico se comprueba en PGlite y en
  `control-entes-prueba` antes de producción.
- H1 puede dejar planes en formulación «atascados» si Control Interno no valida: es lo que el proceso pide, pero
  conviene que la bandeja «Pendientes de su revisión» (`PantallaPlanes.tsx:550`) quede a la vista.

## 13. Otros hallazgos vistos al pasar (no se corrigen aquí; se reportan)

- `soportes_read` deja a cualquier rol activo leer **todos** los soportes (`01_schema.sql:393-394`); ya estaba en los
  pendientes de la auditoría del 20-nov (memoria «pendientes-21-nov»: «soportes_read por dependencia»).
- `docs/PLANES_DE_MEJORAMIENTO.md:62-81` describe los permisos de antes del script 28.
- La semilla de la demo usa `secretario.demo@…` donde la cuenta es `secretaria.demo@…` (§10).

## 14. Efectos exactos sobre la 2.6.0 de `sentisalud.github.io`

La 2.6.0 está en el repositorio en el commit `e5e4f0c` («Estado inicial: Control de Entes 2.6.0»). Que sea idéntica a
lo publicado en `sentisalud` (construido el 25-oct-2026): **por verificar**. Con ese código:

| Acción en la 2.6.0 | Hoy | Con el 39 | Con el 40 |
|---|---|---|---|
| Control Interno «Reportar avance» | Tiene el botón (`e5e4f0c:src/js/19-planes-de-mejoramiento.js:84-85`, `pmCanReport` incluye a quien edita) y funciona | Error de la base: «Los avances los reporta la dependencia responsable…» (H2) | Igual |
| Control Interno borra una acción | `pmDelete` (`e5e4f0c:…19…:710-724`) la borra | La base borra **0 filas sin error**: la 2.6.0 no revisa filas y dirá «Acción eliminada»; al recargar la acción vuelve a aparecer (H4). Es el efecto más confuso: avisar | Igual |
| Dependencia reporta avance en un plan en formulación o de un hallazgo sin validar | Funciona (la 2.6.0 no conoce la formulación) | Error de la base (H2), que es lo correcto. Los planes anteriores al 28 tienen hallazgos «validado» (`28:33`) y siguen funcionando | Igual |
| Avance sin soporte / cierre sin PDF | La 2.6.0 ya los exige (§9) | Sin efecto (H10) | Igual |
| «Aprobar y suscribir» | Existe (`e5e4f0c:…19…:1333-1336`) | Sin cambio | Error de H1 si hay hallazgos sin validar. La 2.6.0 no tiene formulación: esos hallazgos solo se pueden validar en la 3.0 |
| «Validar de inmediato» al reportar | Casilla para quien edita (`e5e4f0c:…19…:2390`) | Control Interno ya no reporta (H2) | Error con H3-A |
| Crear plan con «Nuevo plan» ya en ejecución | Funciona | Sin cambio | Error de H1 («Un plan nuevo empieza en formulación…») |

Conclusión: ninguno de estos efectos daña datos, pero dos confunden (el borrado que no borra y los errores nuevos de
Control Interno). Por eso, antes del 39 en producción: retirar la copia de `sentisalud` o avisar a Control Interno
(§0, punto 2; decisión de Erika).
