# Script 50 · Integridad del hallazgo y de la acción (planes de mejoramiento)

Fecha: 8-dic-2026; puesto al día con main f023549 (scripts 43, 49, 51, 52 y 53) el 16-dic-2026. Rama
`feat/script-50-integridad-planes`. Estado: validado por otro agente sobre ccf4d49 (`VALIDACION_SCRIPT_50.md`); la puesta
al día (§9) está validada por un segundo validador (misma ficha, §8); **sin ejecutar** en Supabase (ni `control-entes-prueba` ni producción).

Archivos:

- `supabase/50_integridad_planes.sql` (el script; no contiene la palabra prohibida por el conector).
- `supabase/consultas/lectura_previa_50.sql` (solo lectura, antes de ejecutar).
- `supabase/consultas/deshacer_50.sql` (reversa).
- `tests/integridad-planes-50.test.mjs` (registrada en `tests/ejecutar-pruebas.cjs`).
- `supabase/00_instalar_todo.sql` y `supabase/huella_esquema.json` regenerados; tipos de la 3.0 sin cambios
  (`frontend/scripts/tipos-bd.mjs --revisar`: «al día»); `supabase/README.md`.
- Pruebas ajustadas: `tests/permisos-planes-39-40.test.mjs`, `tests/rol-nulo-niega.test.mjs` (sus bases «antes»
  excluyen el 50), `tests/rls.test.mjs` y `backend/tests/integracion/test_rls_por_el_backend.py` (el paso 8 del flujo
  ahora sube primero el archivo al depósito, como hace la app).

## 1. Qué corrige (origen: auditoría experta del módulo de planes, §3 y §7 tarea 1)

Reproducido ANTES del 50 en PGlite (main ccf4d49) con la prueba nueva: `CE_PROBAR_COMO=antes` da 66 fallas (cada falla
es una regla que hoy la base no cumple). Con el 50: 0 fallas.

| Id  | Qué pasaba (antes del 50)                                                                                           | Qué hace el 50                                                                                                     |
| --- | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| A-1 | Control Interno o el Super administrador cambiaban la dependencia de un hallazgo enviado o validado.                | Solo Control Interno o el Super administrador, y solo con el hallazgo en borrador o devuelto.                      |
| A-2 | La dependencia reescribía número, descripción, causa, efecto, connotación, cuantía, macroproceso del informe.       | La dependencia solo cambia `causa_metodo`, `causa_raiz`, `causa_documento`, `causa_detalle`. Nadie pasa un hallazgo a otro plan. |
| A-3 | La dependencia pasaba su acción (borrador/devuelto) a un hallazgo validado o a otro plan suyo.                      | Nadie (con usuario, fuera de las funciones del módulo) cambia `plan_id` ni `hallazgo_id` de una acción.            |
| M-1 | La dependencia marcaba «atendida» la observación de Control Interno, o creaba la acción con observación escrita.   | `obs_ci_estado` y la observación al crear: solo Control Interno o el Super administrador.                          |
| M-2 | `obs_ci_at`, `daci_por` y `daci_fecha` los ponía el navegador sin comprobación.                                     | La base pone `obs_ci_at` (ahora) y `daci_por` (correo de la sesión); `daci_fecha` no puede ser futura (si falta, hoy). |
| B-1 | La dependencia registraba en `archivo_documentos` un requerimiento ajeno y la ruta de un archivo ajeno, y lo leía. | Plan en el que participa, requerimiento de su dependencia, ruta `<plan_id>/…` de un objeto del depósito `archivo` que subió ella. |
| B-2 | `pm_importar` por una dependencia enlazaba requerimientos/planes de origen ajenos y asignaba hallazgos a otra dependencia. | Si ella no los ve, quedan vacíos; un hallazgo de otra dependencia queda sin dependencia (lo asigna Control Interno). |

No reproducidos (ya los frenaba la base): B-1 «plan que no ve» (la subconsulta de la política pasa por la RLS; ahora
sale un mensaje claro) y A-3 hacia el hallazgo de OTRA dependencia (lo frena la guarda del 13: «La acción no corresponde
al plan de su hallazgo»).

Lo que importan Control Interno y el Super administrador no cambia (decisión de Erika: «Importar Excel» puede traer
planes ya suscritos y avances validados; la prueba lo comprueba). Control Interno y el Super administrador siguen
corrigiendo la descripción del hallazgo (decisión de Erika: corregir el texto no obliga a revalidar). El Super
administrador sigue sin cambiar causa ni acciones (40, intacto). H14 no se toca.

## 2. Cómo

- Tres disparadores BEFORE por fila, con «z50» en el nombre para correr DESPUÉS de los del 13 y el 40 (orden
  alfabético): `trg_pm_hallazgos_z50_integridad` (UPDATE), `trg_pm_acciones_z50_integridad` (INSERT o UPDATE) y
  `trg_archivo_doc_z50_integridad` (INSERT). Los mensajes existentes no cambian.
- Las dos guardas de planes NO son security definer (usan el rol de quien hace el cambio); la de `archivo_documentos`
  SÍ (lee `storage.objects` y los planes sin la RLS de quien registra), con `search_path` vacío. Sin EXECUTE para
  PUBLIC, anon ni authenticated.
- Igual que las guardas del 40, dejan pasar las funciones del módulo (`pm.interno`) y lo que corre sin usuario.
- Una sola función reemplazada: `pm_importar` (copia exacta de 39:270-371 con el cambio de B-2).
- No toca políticas (las 71 del 49 y `pm_acc_read` quedan iguales) ni datos existentes: las reglas valen hacia adelante.

## 3. Protección (el script se detiene sin cambiar nada si algo no coincide)

Huellas md5 del código (sin CR; cruda o sin espacios al final de línea):

| Objeto                              | Huellas aceptadas                                                                                     |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `pm_importar` (antes)               | 39: cruda 674747ef175345c06f160954e727a949, normalizada 6a296d9f6f714701fa5ac54e7c28db6a              |
| `pm_importar` (con el 50)           | normalizada 2b48ce1412c24b79263bf48dff093d7c                                                          |
| `pm_hallazgos_rol_guard` (40)       | 680257d178e2a23968a80b6e58420c7c / 4b1713f5a01eecdc9570bd061eaca1ed                                   |
| `pm_acciones_rol_guard` (40)        | f82e28da6fbe0ed8ca1e31678027ef0f / 0ee0889fa8d0fe42ea7754a0ab7a38a9                                   |
| `pm_hallazgos_integridad_guard`     | d397f40f53ed4bfecef474a8442f9644                                                                      |
| `pm_acciones_integridad_guard`      | a9b876d8a8a7f013f73870b71d1e1bbe                                                                      |
| `archivo_doc_integridad_guard`      | 834d531702a458ea7ffee7314025ab5d                                                                      |

Además: `pm_importar` security definer con `search_path=public`; si los disparadores ya existen, su tipo debe ser el
del 50; `storage.objects` debe tener la columna `owner`. Al final, autopruebas dentro de la transacción y una consulta
de verificación de 12 columnas que deben salir todas en `true`.

## 4. Pruebas locales (salida real, PGlite, portátil de Erika)

- `tests/integridad-planes-50.test.mjs`: 245 verificaciones OK en UTC y en America/Bogota. Incluye: batería sobre la
  base «antes» (debe fallar), aplicar el 50, repetirlo (idempotente), deshacer, comprobar que vuelve al estado anterior,
  deshacer otra vez, reaplicar, y la protección ante un `pm_importar` o una guarda del 40 desconocidos.
- Otras (UTC): permisos-planes-39-40 716 OK; rls 173 OK; rol-nulo-niega 130 OK; instalador 58 OK; 46 117 OK; 47 231 OK;
  44 255 OK; 45 251 OK; rol-aplicacion (37) 198 OK; 49 1476 OK.
- Mutaciones: ver §7.
- La batería completa (frontend, backend con PostgreSQL real) la corre GitHub Actions.

## 5. Compatibilidad

- 3.0: al editar una acción manda el mismo `plan_id`/`hallazgo_id` (`frontend/src/features/planes/Formularios.tsx:524-525`):
  no cuenta como cambio. El análisis de causa manda solo `causa_*` (`frontend/src/features/planes/Formulacion.tsx:323`).
  La observación manda `obs_ci_at` y el DACI manda `daci_por`: la base los reemplaza por los suyos. Los documentos del
  archivo se suben al depósito antes de registrarlos, con ruta `<plan>/<año>/…`.
- Backend: sube con el token del usuario (dueño = el usuario) y la misma forma de ruta; pasa los cambios tal cual.
- Riesgo conocido: la 3.0 no impide elegir una `daci_fecha` futura; la base la rechaza con «La fecha de la verificación
  del DACI no puede ser posterior a hoy» (el usuario verá el error). Mejorar el formulario en un PR aparte.

## 6. Ejecución (cuando esté validado)

1. `control-entes-prueba`: `lectura_previa_50.sql` → última fila `estado` = «antes del 50». Ejecutar el 50 → 12/12 true.
   Repetirlo → 12/12 true. Lectura previa → «con el 50».
2. Producción: lectura previa → «antes del 50» (si sale DESCONOCIDA, detenerse); 50 → 12/12 true; conteos de planes,
   hallazgos, acciones, auditoría y eslabones rotos iguales antes y después.
3. Reversa: `deshacer_50.sql` desactiva los tres disparadores y devuelve `pm_importar` a la del 39 (4/4 true).

## 7. Mutaciones

12 mutaciones sobre la sección del 50 en el 00 (base «con50» de la prueba), una a la vez, UTC; el 00 quedó con su
huella original al terminar. **12 de 12 detectadas**:

- Por la batería de la prueba: M2 dependencia en cualquier estado (3 fallas), M3 la dependencia cambia la descripción
  (1), M5 la dependencia cierra la observación (2), M6 fecha de la observación del navegador (1), M8 sin revisar el
  dueño del archivo (2), M9 requerimiento de otra dependencia (1), M10 importar asigna a otra dependencia (1), M11
  importar enlaza requerimiento ajeno (1).
- Por las autopruebas del propio script (la instalación se deshace): M1 hallazgo a otro plan, M4 acción a otro
  hallazgo, M7 daci_por del navegador, M12 fecha futura del DACI («Autoprueba 50 (…) fallida… Se deshace todo»).

## 8. Por verificar

- Reasignar la dependencia de un hallazgo en borrador que ya tiene acciones de la dependencia anterior: las acciones
  quedan con la dependencia vieja (comportamiento previo, no cambiado). Decisión de Control Interno.
- Hallazgo sin dependencia (creado a mano o por B-2): nadie le puede crear acciones hasta que Control Interno le asigne
  dependencia (hallazgo ya reportado en `VALIDACION_B36_PARTE2.md`).
- Comportamiento en Supabase real (owner de `storage.objects`, mensajes en la 3.0): al ejecutar en prueba.

## 9. Convivencia con 43, 49, 51, 52 y 53 (puesta al día con main f023549)

En producción y en `control-entes-prueba` están el 43, el 49, el 51, el 52 y el 53; el 50 se ejecuta **al final**. El cuerpo
del 50 no cambió (solo una frase de su encabezado): ningún otro script toca lo que él cambia ni las guardas que reconoce.

| Script | Qué toca | Cruce con el 50 |
| --- | --- | --- |
| 43 | `pm_planes` (columnas, `trg_pm_suscripcion_registro`), `config` | Ninguno |
| 49 | Texto de 71 políticas (`alter policy`) | Ninguno: el 50 no cambia políticas |
| 51 | `pm_planes` (`trg_pm_suscripcion_registro_firmas`) y `pm_cargar_plan_firmado` | **Sí:** esa función inserta en `archivo_documentos` antes de poner `pm.interno`, así que pasa por `trg_archivo_doc_z50_integridad`. Es compatible: mismo criterio de participación, ruta `<plan>/plan_firmado_<ms>.pdf` dentro de la carpeta del plan y mismo dueño |
| 52 | `config` (dos disparadores de auditoría) | Ninguno |
| 53 | Tabla `descargas` y `registrar_descarga` | Ninguno |

Lo comprueba la última sección de `tests/integridad-planes-50.test.mjs`, que parte de dos bases: producción (instalador
sin 24, 37 ni 50: no tiene `pm_avisos` ni `ce_app`) y `control-entes-prueba` (sin el 50). En cada una: lectura previa
«antes del 50», 50 en true, huellas de las demás funciones, políticas y disparadores iguales, mismas filas por tabla, la
batería completa, el flujo del 51 (carga el secretario, el enlace o el Super administrador; registra Control Interno),
repetición de 52, 53, 49, 51 y 50, y `deshacer_50`.

Si en el futuro se endurece la regla de la ruta (por ejemplo, exigir la carpeta del año), el 51 dejaría de poder cargar el
plan firmado: la prueba lo detecta.

Observación ajena al 50: el **43 no se puede repetir con el 51 puesto** (con o sin el 50). Su autoprueba (e) suscribe un
PM_01 sin la segunda firma y el 51 la rechaza: la transacción se deshace y no cambia nada. Si hiciera falta, primero
`deshacer_51`, luego el 43 y después el 51.
