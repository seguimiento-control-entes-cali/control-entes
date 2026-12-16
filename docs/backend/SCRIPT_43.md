# Script 43 · Registrar la suscripción del plan (nombre y cargo de quien firmó)

Implementador: agente del 8-dic-2026 (rama `feat/script-43-registrar-suscripcion`). **Sin validar**: lo valida otro agente.

## 1. Decisión que se cumple

Erika, 5-dic-2026 (CLAUDE.md, «Decisiones tras el informe del experto en Control Interno», punto 1): «Aprobar y
suscribir» pasa a **«Registrar la suscripción»**; se anota **nombre y cargo** de quien firmó el plan (representante
legal o delegado); la regla H1 sigue. Fundamento: Control Interno no aprueba ni refrenda (Ley 87 de 1993, art. 12,
parágrafo; `docs/datic/CONTROL_INTERNO_QUE_HACE.md`); por norma de la CGR suscribe el representante legal, para el
Distrito el alcalde (REG-ORG-0073 de 2026, art. 65, según `docs/datic/MATRIZ_PERMISOS_ROLES.md:198`; texto exacto **por
verificar**). Brecha que cierra: B1 / PB2 de la matriz (`MATRIZ_PERMISOS_ROLES.md:239-244`, `:302`, `:331`).

## 2. Cómo se suscribe hoy (leído en esta tarea)

- No hay función: la 3.0 hace un `update` directo de `pm_planes` con `estado = 'en_ejecucion'`, `fecha_suscripcion` y
  `radicado_orfeo` (`frontend/src/features/planes/Oficio.tsx:136-140`). El formulario «Editar plan» también puede pasar
  el plan a «En ejecución» con la lista de estados (`Formularios.tsx:147-150`, `:278-287`).
- Quién puede: la política `pm_planes_upd` deja escribir solo a `admin` y `control_interno`
  (`supabase/39_alinear_permisos_planes.sql:107-109`); `pm_planes_rol_guard` impide a la dependencia cambiar el estado
  (`28_planes_quien_hace_que.sql:73-90`). El alcalde no escribe planes.
- H1: `pm_planes_suscribir_guard` + `trg_pm_planes_suscribir_guard` (`40_suscribir_y_autovalidacion.sql:391-434`),
  `before insert or update of estado`; las funciones del módulo (`pm.interno`) y las sesiones sin usuario no pasan.
- Columnas: `pm_planes.fecha_suscripcion date not null` y `representante_legal text` (dato del informe, no de la firma)
  (`13_planes_mejoramiento.sql:26`, `:36`). No queda quién firmó ni quién registró.
- Auditoría: `trg_audit_pm_planes` (`13:171`) guarda toda fila cambiada en `audit_log`.
- 2.x: retirada desde el 20-nov-2026 (`src/index.html:5-23` redirige a /v3/); no se toca.

## 3. Qué hace el 43

1. **Columnas nuevas en `pm_planes`** (modo compatible, con valor por defecto; los planes de hoy quedan con vacío):
   `suscrito_nombre text not null default ''`, `suscrito_cargo text not null default ''`,
   `suscripcion_registrada_uid uuid` (quién la registró en la app) y `suscripcion_registrada_at timestamptz`. La fecha de
   la firma es la columna que ya existe, `fecha_suscripcion` (no se duplica).
2. **Función y disparador NUEVOS** (no reemplaza ninguno del 40): `pm_planes_suscripcion_guard()` y
   `trg_pm_suscripcion_registro`, `before insert or update of estado, fecha_suscripcion, suscrito_nombre, suscrito_cargo,
   suscripcion_registrada_uid, suscripcion_registrada_at`. El nombre NO empieza por `trg_pm_planes_` para no cambiar la
   verificación `orden_de_disparadores` del 40 (`40:536-539`), y en orden alfabético corre DESPUÉS de la guarda H1: la
   base muestra primero los bloqueos de H1 (mismos textos de hoy) y después lo del firmante. Reglas (con usuario y sin
   `pm.interno`):
   - al ENTRAR a «en ejecución»: nombre (5 a 200 caracteres) y cargo (3 a 200) obligatorios y fecha de suscripción no
     futura (`hoy_colombia()`); la base anota `suscripcion_registrada_uid = auth.uid()` y `_at = now()`;
   - en un plan suscrito o cerrado: el nombre y el cargo se pueden corregir, pero no dejar vacíos (los planes de antes,
     que están vacíos, no se tocan mientras nadie cambie esas columnas);
   - nadie escribe directo `suscripcion_registrada_uid` ni `_at`;
   - las funciones del módulo (importar Excel, restaurar de la papelera) y las sesiones sin usuario (SQL Editor) pasan
     como hoy: «Importar Excel» queda igual (decisión de Erika).
3. **Quién registra**: los mismos de hoy, Control Interno y el Super administrador como respaldo (política del 39, sin
   cambios). Registra una firma que hizo otro (representante legal o delegado): el texto de la 3.0 lo dice.
4. **Protección**: se detiene sin cambiar nada si falta el 40 (`pm_planes_suscribir_guard` y su disparador), si la función
   nueva ya existe con otra huella, si el disparador ya existe con otra función u otro tipo, o si alguna columna nueva ya
   existe con otro tipo. Autopruebas dentro de la transacción. Verificación final con columnas true/false. Sin la palabra
   prohibida del conector. Reversa: `supabase/consultas/deshacer_43.sql` (desactiva el disparador; las columnas quedan).

## 4. Compatibilidad

- **3.0 publicada hoy** (sin el cambio de pantalla): con el 43 instalado, «Aprobar y suscribir» y pasar a «En ejecución»
  desde «Editar plan» serían rechazados con el mensaje de la base («Indique el nombre de quien firmó…») hasta publicar la
  3.0 nueva. No daña datos. Por eso el cambio de pantalla va en este mismo PR.
- **3.0 nueva** (este PR): detecta si el 43 está instalado (`v43`, igual que `v19`/`v20`/`v28`) y solo entonces pide y
  envía nombre y cargo; sin el 43 funciona como hoy. Orden recomendado: publicar la 3.0 nueva y después ejecutar el 43.
- **Backend** (B-36, sin conectar): la LECTURA ya devuelve las 4 columnas (`modelos.py` COLUMNAS_PLANES,
  `repositorio_bd.py` _SQL_PLANES, `rutas.py` PlanRespuesta, `openapi.json` y `core/esquema_conocido.py` regenerados).
  La ESCRITURA (`ACTUALIZAR_PLAN`, `escrituras_bd.py`) todavía no acepta `suscrito_nombre`/`suscrito_cargo` y la
  respuesta de `/planes` no trae `v43`: si se encendiera el grupo de planes hacia el backend con el 43 instalado,
  «Registrar la suscripción» sería rechazado por la base con el mensaje del firmante. Paso siguiente (§6), antes de B-50.
- **2.x**: retirada; no aplica.

## 5. Riesgos

- Un plan cerrado de antes (sin firmante) que se reabra pedirá nombre y cargo: es lo que se busca.
- El texto exacto del art. 65 de la REG-ORG-0073 y el decreto de delegación de la Alcaldía siguen **por verificar**; el
  script no los cita como regla, solo pide nombre y cargo.

## 6. Lo hecho en la rama (8-dic-2026)

- `supabase/43_registrar_suscripcion.sql` (huella de la guarda `5fb8d024ab3cd656dbecd9e22473ad78`, sin la palabra
  prohibida del conector), `consultas/lectura_previa_43.sql`, `consultas/deshacer_43.sql`, 00 regenerado,
  `huella_esquema.json` y `tipos.generados.ts` regenerados, `supabase/README.md`.
- `tests/registrar-suscripcion-43.test.mjs` (PGlite, en `npm test`): reproduce la brecha en la base sin el 43; con el 43:
  datos obligatorios, límites, fecha futura, columnas protegidas, Control Interno y Super administrador registran,
  dependencia y alcalde no (RLS), H1 primero, planes de antes, SQL Editor y `pm.interno` pasan, auditoría guarda el
  nombre; verificación, repetición, lectura previa, reversa y volver a aplicar; mutación (sin el disparador la batería
  falla); protecciones (sin H1, función ajena, disparador ajeno, columna con otro tipo, reversa sin el 43) se detienen
  sin cambiar disparadores ni columnas; variante CRLF aceptada.
- 3.0: ventana «Registrar la suscripción del plan» (antes «Aprobar y suscribir»), con nombre (precargado con el
  representante legal del plan) y cargo de quien firmó y la nota de la Ley 87; «Editar plan» pide los mismos datos si el
  plan no está en formulación; `v43` decide si se piden y envían. Mismo diseño (clases `row2`, `field`, `hint`).
  Pruebas: `src/dominio/registrar-suscripcion.test.ts` y `src/app/PlanesOficio.test.tsx`.

## 7. Pendiente / pasos siguientes

- Validación por otro agente; luego `control-entes-prueba` y producción con lectura previa
  (`supabase/consultas/lectura_previa_43.sql`). Orden: publicar la 3.0 nueva y después ejecutar el 43.
- Backend: aceptar `suscrito_nombre` y `suscrito_cargo` en `ACTUALIZAR_PLAN` y devolver `v43` (B-36) antes de conectar
  el grupo de planes (B-50).
- Documentos que aún dicen «Aprobar y suscribir» (guion de la demo, presentación, matriz B1/PB2, FUNCIONALIDADES,
  PLANES_DE_MEJORAMIENTO, etc.; búsqueda `grep -rl "Aprobar y suscribir" docs`): actualizar cuando se una el PR.
- Mostrar en la ficha del plan y en las exportaciones quién firmó (opcional; hoy solo se guarda y se edita).
- Opcional (decisión de Erika): que «Importar Excel» lea nombre y cargo del archivo.
- Por verificar: texto exacto del art. 65 de la REG-ORG-0073 y decreto de delegación de la Alcaldía.

## 8. Firmante por defecto: el Alcalde (decisión de Erika del 8-dic-2026; agregado por el validador)

Decisión: los planes los firma el Alcalde (REG-ORG-0073 de 2026, art. 65; texto exacto **por verificar**). El firmante por
defecto es el Alcalde Distrital, con cargo «Alcalde Distrital de Santiago de Cali» y nombre configurable en Configuración;
otro firmante (un delegado) solo por excepción.

- **Base (43)**: dos columnas nuevas en `public.config`: `firmante_planes_nombre text not null default ''` y
  `firmante_planes_cargo text not null default 'Alcalde Distrital de Santiago de Cali'`, con la restricción
  `config_firmante_planes_largo` (hasta 200 caracteres). Las escribe solo el Super administrador (política `config_write`,
  `01_schema.sql:339`); las leen todos los roles activos (`config_read`, `01:338`). La guarda de `pm_planes` NO cambia
  (huella `5fb8d024…` igual): la base no impone el firmante por defecto, solo que haya nombre y cargo. Protección: se
  detiene si alguna de esas columnas ya existe con otro tipo. Verificación: columna nueva `firmante_por_defecto`.
- **3.0**: tarjeta «Quién firma los planes de mejoramiento» en Configuración (solo si la columna existe); la ventana
  «Registrar la suscripción del plan» propone ese firmante en campos de solo lectura y la casilla «Lo firmó otra persona
  (delegado): excepción» los habilita. Si el nombre del Alcalde no está configurado, la ventana lo dice y la base no deja
  registrar sin nombre (hay que configurarlo o marcar la excepción). «Editar plan» sigue con los campos libres (camino
  excepcional para corregir).
- **Backend** (validación, 8-dic-2026): `core/esquema_conocido.py` regenerado; la configuración (`sistema`) lee y guarda
  `firmante_planes_*` con las reglas de la 3.0; la escritura del plan acepta `suscrito_nombre`/`suscrito_cargo` y `v43`
  es `true` (hallazgo V-1 de `VALIDACION_SCRIPT_43.md`: sin esto, con el 43 instalado el backend no podía registrar una
  suscripción). Esto reemplaza lo dicho en §4 y §7 sobre la escritura pendiente del backend.
