# Script 51 · Las dos firmas del plan de mejoramiento y el plan firmado

Implementador: agente del 8/9-dic-2026 (rama `feat/suscripcion-dos-firmas`). **Sin validar**: lo valida otro agente.
**No se ha ejecutado en Supabase** (ni en prueba ni en producción): lo hace el coordinador después de la validación.

## 1. Por qué (decisión de Erika del 8-dic-2026)

Cuando Control Interno valida todos los hallazgos, el plan **vuelve a la dependencia**: la dependencia imprime el PM_01,
lo firman **el secretario (ordenador del gasto)** y **el Alcalde (representante legal)**, y la dependencia carga el PDF
firmado. El Despacho del Alcalde no imprime ni gestiona la firma: solo consulta. Control Interno revisa y **registra**
la suscripción (no aprueba ni refrenda: Ley 87 de 1993, art. 12, parágrafo). El Super administrador, como respaldo.

Fundamento (dictamen validado `docs/datic/FLUJO_FIRMA_PLAN_MEJORAMIENTO.md`, rama `docs/flujo-firma-planes`): el PM_01 de
la Contraloría General de Santiago de Cali (Res. 1000.30.00.24.043 de 2024) trae dos firmas, la del representante legal
y la del ordenador del gasto (rótulo vigente desde el 24-feb-2025: «…ordenador del gasto del organismo, secretaría,
unidad, departamento, entidad o Anexidad»); el art. 4 de esa resolución hace responsables de suscribir al representante
legal junto con las secretarías. En la CGR (F14, SIRECI/SIMEJORA) suscribe solo el representante legal.

El 43 (ya ejecutado en `control-entes-prueba`, detenido en producción) registra **un solo firmante**
(`suscrito_nombre`, `suscrito_cargo`). Faltaba la segunda firma y el PDF firmado.

## 2. Ruta elegida: script nuevo (51), el 43 queda igual

- El 43 ya corrió en `control-entes-prueba` (8-dic-2026, 8/8 true). Si se corrigiera el 43, su guarda de huellas
  (43: función `pm_planes_suscripcion_guard`, huella `5fb8d024…`) ya no reconocería lo instalado en prueba y prueba y
  producción quedarían con versiones distintas del 43.
- Con un script aparte, los dos ambientes hacen **lo mismo en el mismo orden**: 43 → 51. La verificación del 43 sigue
  saliendo en true después del 51 (se prueba en `tests/suscripcion-dos-firmas-51.test.mjs`).
- La primera firma es la del 43 (`suscrito_nombre`/`suscrito_cargo`, por defecto el Alcalde). La segunda usa la columna
  que ya existe `pm_planes.ordenador_gasto` (`13_planes_mejoramiento.sql:27`). Solo se agrega **una** columna:
  `pm_planes.plan_firmado_doc_id` (uuid, llave a `archivo_documentos`), porque el registro debe apuntar al documento
  exacto que cargó la dependencia y `archivo_documentos.tipo` tiene una lista cerrada (`20_norma_cgsc_y_memoria.sql:176`)
  que no se puede ampliar sin quitar la restricción (orden con «drop», que el conector de Supabase rechaza): el documento
  se guarda con `tipo = 'soporte'` y nombre «Plan de mejoramiento firmado.pdf».

## 3. Qué hace el 51 (`supabase/51_suscripcion_dos_firmas.sql`)

1. **Protecciones** (bloque `do` antes de `begin`): exige tablas y columnas, `storage.objects.owner` uuid, las funciones
   `pm_interno`, `current_rol`, `current_dep`, el 43 aplicado (función y disparador), y que lo que ya exista del 51 sea
   reconocible por su huella. Si algo no cuadra, se detiene sin cambiar nada.
2. **Columna** `pm_planes.plan_firmado_doc_id` (`51:141`), nula, `on delete set null`, con su índice
   `idx_pm_planes_plan_firmado_doc_id` (regla del 34: toda llave foránea con índice; mismo nombre que le daría el 34).
3. **Disparador** `trg_pm_suscripcion_registro_firmas` (BEFORE INSERT OR UPDATE OF estado, formato, ordenador_gasto,
   plan_firmado_doc_id; corre después de H1 del 40 y del 43 por orden alfabético) con `pm_planes_firmas_guard()`:
   - nadie pone ni cambia `plan_firmado_doc_id` directo («El plan firmado lo carga la dependencia desde la aplicación»);
   - al registrar la suscripción de un **PM_01** (formulación → en ejecución) exige el nombre del ordenador del gasto
     (5 a 200 caracteres) y el PDF vigente: documento del plan, en el depósito `archivo`, que subió la misma cuenta que lo
     registró (`owner = subido_por`) y fuera de la papelera;
   - en un plan suscrito PM_01 no se puede vaciar el ordenador del gasto;
   - F14 y «OTRO»: no exige nada nuevo (basta el representante legal del 43);
   - con `pm.interno` (funciones del módulo, importación) o sin sesión (SQL Editor, `service_role`) no interviene.
4. **Función** `pm_cargar_plan_firmado(plan, ruta, sha256, tamaño, ordenador)` (`51:225-285`, security definer): la llama la
   3.0 después de subir el PDF al depósito `archivo`. Solo la dependencia que participa en el plan (secretario o enlace con
   un hallazgo o una acción de su dependencia, o que creó el plan) o el Super administrador; Control Interno no la carga.
   Exige el plan en formulación con todos los hallazgos validados; ruta `<plan>/plan_firmado_<número>.pdf`, objeto subido
   por la misma cuenta y no usado por otro documento (las mismas reglas del 47); crea el documento y enlaza el plan.
5. Permisos: la guarda solo para `service_role`; la carga para `authenticated` y `service_role` (no `anon`).
6. Autopruebas dentro de la transacción y **verificación final de 10 columnas** que deben salir todas `true`:
   `columna_plan_firmado`, `llave_al_archivo`, `indice_de_la_llave`, `huella_guarda_firmas`, `huella_carga`, `security_definer_sin_ruta`,
   `disparador_activo`, `permisos_de_ejecucion`, `h1_y_43_siguen`, `orden_del_40_intacto`.

Huellas (md5 normalizado, como los demás scripts): `pm_planes_firmas_guard` `bdb42f8902d91eae3d6222ae3ac4a3c7`,
`pm_cargar_plan_firmado` `75100d2bedd0d5f8c3023729b3e80813`. El archivo no contiene la palabra «drop».

Compatibilidad: planes antiguos y suscritos no cambian; un plan cerrado que se reabre no pide el PDF; la importación
(`pm.interno`) sigue igual. Con el script 50 (PR #158, sin unir) no choca: el 51 no inserta en `archivo_documentos` por la
API sino dentro de su función, con la ruta `<plan>/…` y `subido_por = auth.uid()`, que es lo que el 50 exige.

## 4. La 3.0

- Estado que se muestra **«En firmas (dependencia)»** (sin columna nueva: plan en formulación con todos los hallazgos
  validados) en la lista y en la ficha (`frontend/src/dominio/plan-firmado.ts`).
- La dependencia ve la tarjeta **«Planes para firmar»** en *Mis acciones de mejora* y, en la ficha, la nota de qué
  hacer y el botón **«Cargar el plan firmado»** (nombre del ordenador del gasto + PDF de hasta 10 MB, que empiece por
  `%PDF-`) (`frontend/src/features/planes/Oficio.tsx`: `TarjetaFirmas`, `VentanaPlanFirmado`).
- Control Interno, en **«Registrar la suscripción»**, ve «Firma 1 · Representante legal» (la del 43), «Firma 2 · Ordenador
  del gasto» y el PDF (con botón *Ver*); el botón queda deshabilitado con los mismos mensajes de la base si falta algo.
- La 3.0 detecta el 51 por la columna (`v51`); sin el 51 instalado funciona como antes.
- Backend: lee la columna nueva (`modelos.py`, `repositorio_bd.py`, `rutas.py`), anuncia `v51` en `/planes/datos` y
  tiene la ruta `POST /api/v1/planes/{plan_id}/plan-firmado?ordenador_gasto=` (cuerpo = el PDF; admin, secretario y
  enlace; `aplicacion/plan_firmado.py`): revisa el PDF, 404 si el usuario no ve el plan, sube a «archivo» con el token
  del usuario y llama a `pm_cargar_plan_firmado`; si la base lo rechaza, intenta borrar el PDF. La 3.0 la usa cuando el
  grupo de planes está encendido (`frontend/src/datos/api/index.ts`). Por eso el backend exige el 51 en la base a la que
  se conecte (como ya exigía el 43).
- No se tocaron `planes-exportar.ts`, `plantilla-cgsc.ts` ni el rótulo «Ordenador del gasto…» de `Formularios.tsx`
  (los trabaja otro agente en `fix/plantilla-oficial-pm01`).

## 5. Cómo se ejecuta en Supabase (lo hace el coordinador, después de la validación)

**IMPORTANTE (backend en Render):** el servicio `control-entes-backend-prueba` se despliega solo desde `main` y apunta a
`control-entes-prueba`. Con esta rama el backend lee `pm_planes.plan_firmado_doc_id`: si el PR se une ANTES de ejecutar el
51 en `control-entes-prueba`, `/api/v1/planes/datos` del backend fallaría (columna inexistente). Ejecutar el 51 en prueba
antes de unir el PR (o en la misma sesión, antes de que Render termine el despliegue). La 3.0 publicada no usa el backend.

Orden: **primero `control-entes-prueba`, después producción**. En producción, el 43 debe estar ejecutado antes (y, si se
une, el 50 en su orden); el mismo día, después, el 51. Publicar la 3.0 con este cambio **después** del 51 (sin el 51 la
3.0 nueva funciona como antes, así que también puede ir antes).

1. **Lectura previa** `supabase/consultas/lectura_previa_51.sql` (solo lectura). Esperado antes del 51: (2) `guarda_43`
   «dejada por el 43» y su disparador `O`; (3) las dos funciones «no existe» (si sale «DESCONOCIDA», **no** ejecutar);
   (4) los disparadores BEFORE de `pm_planes` del 40 y del 43, activos; (5) 0 filas; (6) las 5 columnas; (7) dueño con
   `bypassrls` true; (8) informativo; (9) 0 documentos.
2. **Ejecutar** `supabase/51_suscripcion_dos_firmas.sql` completo (no tiene «drop»). Resultado esperado: la verificación
   final con las **10 columnas en `true`**.
3. **Repetir** el 51 (es idempotente): de nuevo 10/10 `true`.
4. **Lectura previa otra vez**: (3) «dejada por el 51»; (4) además `trg_pm_suscripcion_registro_firmas` activo; (5) uuid
   y nula; conteos de planes iguales a los de antes; 0 restos de las autopruebas (uid `…f051`).
5. Auditoría: mismas filas que antes (el 51 no cambia datos) y 0 eslabones rotos.
6. Solo si en prueba todo salió bien: producción con la misma secuencia (lectura previa, 51, verificación, lectura).
7. Por verificar en la app con un caso real: la dependencia carga el PDF y Control Interno registra la suscripción.

**Volver atrás**: `supabase/consultas/deshacer_51.sql` (desactiva el disparador, quita a `authenticated` la carga del PDF,
conserva la columna y los documentos; verificación de 4 columnas en `true`). Se ejecuta solo con aprobación.
Ojo (validación del PR #162, H-4): la columna queda, así que la 3.0 sigue detectando el 51 (`v51`) y pide el PDF para
registrar un PM_01; tras la reversa, publicar ese mismo día una 3.0 con `v51` en false (o Control Interno no podrá
registrar un PM_01 desde la 3.0).

## 6. Pruebas (en la rama)

- `tests/suscripcion-dos-firmas-51.test.mjs` (PGlite): quién carga (dependencia sí, otra dependencia, Control Interno,
  Despacho y sin sesión no), cuándo (solo con todo validado), PDF ajeno, inexistente, fuera de formato y reutilizado,
  registro sin ordenador y sin PDF (con el orden de los mensajes), F14 con una sola firma, planes viejos, papelera y
  purga, repetición, lectura previa, reversa y vuelta a aplicar, mutaciones (disparador desactivado, sin la comprobación
  del dueño) y la variante con fin de línea CRLF. Las pruebas del 43, del 39-40 y de «rol nulo» instalan sin el 51.
- 3.0: `frontend/src/dominio/plan-firmado.test.ts` y `frontend/src/app/PlanesFirmas.test.tsx` (fallan sin el cambio:
  comprobado quitando los bloqueos de las dos firmas y la etiqueta «En firmas»).
- Backend: `tests/integracion/test_planes_escrituras_api.py::test_suscribir_solo_con_todo_validado_h1` ahora recorre
  las dos firmas (ordenador y PDF) antes de registrar; `tests/integracion/test_planes_avances_api.py` (pruebas `test_51_*`:
  roles, otra dependencia 404, plan suscrito, ordenador, PDF falso, carga con la cuenta como dueña y `v51`);
  `tests/unit/test_plan_firmado.py`; matriz de permisos, contrato OpenAPI y topes de cuerpo con la ruta nueva.

## 7. Pendiente

- Validación por otro agente; ejecución en Supabase por el coordinador.
- Al desplegar el backend con esta rama, la base a la que apunte (hoy control-entes-prueba en Render) debe tener el 51.
- Restaurar desde la papelera un plan cuyo PDF firmado ya se purgó: la llave queda nula (`on delete set null`) y el plan
  suscrito conserva su registro; no se probó en la 3.0 (por verificar).
- Práctica interna por confirmar con Control Interno: quién recoge la firma del Alcalde (dictamen §5).
