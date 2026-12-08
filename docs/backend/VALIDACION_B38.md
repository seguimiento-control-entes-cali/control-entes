# Validación de B-38 (enmascarado en el servidor)

Validador (agente aparte, no escribió el código), 8-dic-2026. Rama validada: `feat/backend-b38`, commit `82a30c7`
(PR #132, borrador). Rama del validador: `validar/b38`. Regla NO ALUCINAR: cada afirmación lleva su fuente leída en
esta tarea; lo no comprobado dice «por verificar».

## Veredicto

**APROBADO con correcciones.** El código de B-38 hace lo que dice; no encontré ninguna respuesta del backend que
entregue el celular completo a secretario o enlace. Las correcciones son de PRUEBAS (huecos de detección), no del
código de producción: el backend no se cambió.

## 1. Celular (decisión C0)

- Regla: `backend/src/control_entes/shared/enmascarado.py:44` (admin, alcalde, control interno) y `:57-62` (los demás,
  también rol desconocido o ausente, reciben `ocultar_celular`). `ocultar_celular` (`:47-54`) es la misma fórmula que
  `public.ocultar_celular` (`supabase/41_auditoria_oculta_celular.sql:79-83`: `repeat('*', greatest(length(p) - 4,
  0)) || right(p, 4)`, nulo → nulo, vacío → vacío).
- El rol sale del perfil, no del token (`core/permisos.py:13`, `:145`).
- Rutas que lo aplican: `GET /directorio/responsables` (`modules/directorio/api/rutas.py:90`),
  `GET /catalogos/dependencias` (`modules/catalogos/api/rutas.py:179`), `GET /actividad/notificaciones`
  (`modules/actividad/api/rutas.py:159`).

### ¿Hay otras respuestas con celular? (búsqueda completa)

- Columnas con celular en la base (`supabase/huella_esquema.json`): solo `telefono` de `dependencias` (:1057-1058),
  `directorio` (:1106-1107) y `notificaciones` (:1603-1604).
- Esquemas de `backend/openapi.json` con un campo parecido a celular (`tel|cel|phone|whats|movil`): en respuestas solo
  `ResponsableDirectorio.telefono`, `DependenciaRespuesta.telefono` y `NotificacionRespuesta.tel` (las tres
  enmascaradas); en entradas `DependenciaEntrada.telefono` y `NotificacionEntrada.tel`. Lo mismo en el `openapi.json`
  de `origin/main` 986224a (con B-36 parte 2, escrituras de planes): ninguna respuesta de planes lleva celular.
- `git grep` de `telefono|celular|tel|whatsapp|phone` en `backend/src` (rama y `origin/main` 986224a): fuera de
  actividad, catálogos y directorio solo aparecen comentarios (`modules/cuentas/__init__.py:9`, «nunca el celular»)
  y el canal «whatsapp» de requerimientos (un texto fijo, no un número).
- Otras vías revisadas:
  - Auditoría: `GET /auditoria/eventos` solo para admin, alcalde y control interno (`modules/auditoria/api/rutas.py:74-77`),
    que por C0 ven el número completo. Las 125 filas viejas con celular completo (CLAUDE.md, entrada del 41) solo las
    leen esos roles. P-27 sigue abierta.
  - Sistema: eventos, respaldos (descarga de la copia, que trae todas las tablas) y cargas son solo admin
    (`modules/sistema/api/rutas.py:270-387`, `acceso_roles(Rol.ADMIN)`; `GET /cargas` es de supervisión, `:393-400`, y la configuración general de cualquier rol, `:213-222`: ninguna lleva celular).
  - Cuentas: solo admin y sin celular (`modules/cuentas/__init__.py:9`).
  - Identidad (`/identidad/yo`): `profiles` no tiene celular (`modules/identidad/infraestructura/repositorio_bd.py:21`).
  - Escrituras: `PUT /directorio/responsables` es de admin y alcalde, y las dependencias solo las escribe admin: no
    vuelve a la base un número oculto.
- Conclusión: **ningún hueco**. Secretario y enlace no tienen otra vía en el backend para el número completo.
- Corrección del validador (guarda para el futuro): `tests/contrato/test_contratos_enmascarado.py::
  test_ninguna_respuesta_lleva_un_celular_fuera_de_las_tres_enmascaradas` recorre TODAS las respuestas de
  `openapi.json` (con esquemas anidados) y falla si aparece un campo de celular que no sea uno de los tres. Comprobado
  que falla: al quitar `NotificacionRespuesta.tel` de la lista conocida → «1 failed, 5 passed».
- Por verificar: el texto libre `mensaje` de la bitácora y `causa_detalle` de planes (`origin/main`,
  `modules/planes/api/rutas.py:98`) podrían traer un número escrito a mano. La 3.0 no pone el celular en el mensaje
  (`construirMensaje`/`mensajeDependencia` no usan `telefono`; búsqueda en `frontend/src`), pero el usuario puede
  editarlo (`frontend/src/features/notificaciones/Ventanas.tsx:117`). No es un hueco del enmascarado sino de datos
  escritos por supervisión.

## 2. Hallazgo para el bloque E (confirmado con fuentes; no se cambió el frontend)

`normalizarCelular` (`frontend/src/dominio/directorio.ts:35-40`) quita lo que no es dígito y exige `57` + 10 dígitos o
10 dígitos que empiezan en 3: «********2233» → «2233» → vacío. Por eso, con la 3.0 conectada al backend, secretario y
enlace no verán número ni podrán abrir WhatsApp en: `PantallaExpediente.tsx:231-236` (no muestra el número),
`PantallaAlertas.tsx:71-74` (celular vacío), `PantallaMando.tsx:527` (vacío) y `Oficio.tsx:243` (`telV` vacío; al
enviar por WhatsApp avisa «Ingresa un celular válido», `Oficio.tsx:257`). Es el efecto esperado de C0, pero la 3.0
debería mostrar el número oculto como texto en vez de nada: decisión de diseño para el bloque E (por verificar cuál
de esas pantallas ve de verdad un secretario o enlace).

## 3. Asunto: paridad con la 3.0 y la 2.x

- El generador real (`backend/tests/unit/generar_paridad_enmascarado.mjs`) ejecutado por el validador sobre `82a30c7`:
  `Escrito backend\tests\unit\paridad_enmascarado.json: 477 casos (180 con algo oculto)` y `git status` sin cambios:
  el archivo guardado es el que generan las funciones reales.
- Espacios de JavaScript: la lista `_ESPACIOS_JS` (`enmascarado.py:74-78`) tiene los mismos 25 caracteres que `\s`
  de Node en el plano básico (comparación hecha con `node` y `uv run python`: 9 a b c d 20 a0 1680 2000-200a 2028 2029
  202f 205f 3000 feff).
- Casos difíciles agregados al generador (42): U+0085, U+001C/U+001D, U+180E (espacios para Python pero no para
  JavaScript), U+2028/2029/202F/205F/1680, NBSP y U+200A entre «C.C.» y el número, tilde compuesta («Cédula»),
  mayúsculas con tildes y Ñ, números con puntos y espacios, dígitos de ancho completo, İ/Ş/ü/Ẽ, textos de más de
  3000 caracteres, y cada conector (de, del, la, las, los, y, e) entre nombres. Regenerado: **519 casos (209 con algo
  oculto)**; la 2.x y la 3.0 dieron lo mismo en todos (el generador se detiene si no) y el backend también (0
  distintos).
- Prueba aleatoria extra (no guardada en el repositorio): 6000 textos con piezas, espacios Unicode y caracteres al
  azar hasta U+3000, comparados con `maskPII` real: `6000 casos aleatorios; distintos: 0`.

## 4. Política del asunto (P-09)

- En uso `POLITICA_PARIDAD_HOY` (`enmascarado.py:197-200`, `:217`): todos los roles reciben completo en
  `historico.radicados` (`modules/historico/api/rutas.py:187-189`) y `requerimientos.lista`
  (`modules/requerimientos/api/rutas.py:147-149`); las dos rutas exigen rol efectivo (`acceso_cualquier_rol`), así que
  el rol nunca es nulo ahí. Antes de B-38 las dos rutas devolvían el valor tal cual (diff contra `origin/main`): nadie
  pierde ni gana datos.
- `POLITICA_P09_RECOMENDADA` (`:207-213`) da completo a supervisión y dependencia en las dos rutas: hoy es IGUAL a la
  paridad (SUPERVISION | DEPENDENCIA = los cinco roles, `:37-39`). Está bien documentado (`:202-206`), pero conviene
  decirlo claro a Erika: «apagarla» no cambia nada hoy; su efecto sería en informes o exportaciones del servidor, que
  aún no existen.
- Ruta no declarada → oculto (`:183-185`); lo prueban `test_una_ruta_no_declarada_oculta_el_asunto_a_todos` y la
  política vacía de `test_las_rutas_con_asunto_usan_la_politica_vigente`.

## 5. Mutaciones del validador

Cada una cambia una línea, corre `tests/unit/test_enmascarado.py tests/contrato/test_contratos_enmascarado.py` (MV1-MV7
también las integraciones, que sin base se omiten) y restaura con `git checkout -- src`. Salidas reales:

| Mutación | Resultado |
|---|---|
| MV1 un rol desconocido o ausente ve el celular completo (`if rol not in DEPENDENCIA`) | 6 failed: DETECTADA |
| MV2 el secretario entra en `ROLES_CELULAR_COMPLETO` | 3 failed: DETECTADA |
| MV3 `GET /directorio/responsables` sin la regla | 2 failed: DETECTADA |
| MV4 maskPII: documento desde 6 cifras (`{5,}` → `{6,}`) | 5 failed: DETECTADA |
| MV5 quitar U+3000 de los espacios de JavaScript | 60 failed: DETECTADA |
| MV6 una ruta no declarada entrega el asunto completo | 6 failed: DETECTADA |
| MV7 `ocultar_celular` deja 3 dígitos | 17 failed: DETECTADA |
| MV8 quitar «las» de CONN | con la paridad ORIGINAL: 548 passed (NO detectada); con los casos nuevos: 1 failed |
| MV9 agregar U+0085 a los espacios (como el `\s` de Python) | con la paridad ORIGINAL: 548 passed (NO detectada); con los casos nuevos: 1 failed |

MV8 y MV9 eran huecos de las pruebas: los cierran los casos agregados (commits de esta rama).

## 6. Calidad y GitHub

En la rama `validar/b38` (equipo de Erika, 8-dic-2026):

- `uv run ruff check`: All checks passed! · `ruff format --check`: 219 files already formatted · `mypy`: Success: no
  issues found in 218 source files · `lint-imports`: Contracts: 4 kept, 0 broken · `openapi --revisar`: openapi.json
  está al día · `esquema_conocido --revisar`: core/esquema_conocido.py está al día con supabase/huella_esquema.json.
- PR #132 en GitHub, commit `82a30c7` (scratchpad/checks.js): backend-puerta, contenedor, calidad (UTC), calidad
  (America/Bogota), pruebas, frontend (UTC), frontend (America/Bogota) y cambios: success; publicar: skipped.
- Pruebas locales del validador: ver §7.

## 7. Salidas de las pruebas

Con el candado de pruebas y PostgreSQL 17 portátil (127.0.0.1:54329), `CE_EXIGIR_BD=1` (ninguna prueba de base puede
omitirse), en `validar/b38` con los casos nuevos:

```
uv run pytest -q -p no:cacheprovider tests/unit/test_enmascarado.py tests/contrato   tests/integracion/test_enmascarado_api.py tests/integracion/test_directorio_api.py tests/integracion/test_catalogos_api.py
770 passed in 111.45s (0:01:51)
```

Sin base (unidad y contrato de B-38): `596 passed in 3.74s`. Mutación MV3 contra la base real
(`test_enmascarado_api.py`): `1 failed, 13 passed in 33.46s` (DETECTADA). Tras cada mutación, `git status` limpio.

## 8. Por verificar

1. Texto libre (`mensaje` de notificaciones, `causa_detalle` de planes) con un número escrito a mano (§1).
2. Qué pantallas de la 3.0 ve de verdad un secretario o enlace y cómo mostrar el número oculto en el bloque E (§2).
3. La corrida completa de 918 pruebas del implementador no la repetí entera en el equipo (875 s); la repite GitHub
   Actions sobre la rama (§6) y aquí se corrieron las pruebas de B-38 con base real (§7).
4. P-09 y P-27 siguen siendo decisión de Erika con Jurídica (`docs/backend/PREGUNTAS_ABIERTAS.md:16`, `:35`).
