# B-38 · Enmascarado en el servidor (celular C0 y política del asunto)

Rama `feat/backend-b38`, desde `origin/main` f0c4519 (7-dic-2026). Implementador; **validado por otro agente** con correcciones de pruebas (`docs/backend/VALIDACION_B38.md` (repositorio privado control-entes-documentos)).
No toca la 2.x (`src/`), la 3.0 (`frontend/`), `supabase/` ni Supabase. No cambia la base: el enmascarado es solo de la
respuesta del backend.

## 1. Qué decidió Erika y qué no

| Tema | Estado | Fuente |
|---|---|---|
| Celular: completo para alcalde y control interno (envían las notificaciones) y admin como respaldo; secretario y enlace, los últimos 4 dígitos | **Decidido** (C0, 5-dic-2026) | `CLAUDE.md` («Cifrado del celular»); `docs/PLAN_EJECUCION_HOJA_DE_RUTA.md` (repositorio privado control-entes-documentos), bloque C, C0 |
| Asunto: ¿quién ve el texto completo (con nombres o documentos de particulares)? | **Pendiente** (P-09) | `docs/backend/PREGUNTAS_ABIERTAS.md` (repositorio privado control-entes-documentos), P-09 |
| Auditoría: ¿quién ve el contenido de cada evento (`payload`, `cambios`)? | **Pendiente** (P-27) | `docs/backend/PREGUNTAS_ABIERTAS.md` (repositorio privado control-entes-documentos), P-27 |

## 2. Celular

- **Función pura:** `backend/src/control_entes/shared/enmascarado.py` → `ocultar_celular`, `celular_para_rol`,
  `celular_texto_para_rol`. Roles con el número completo: `ROLES_CELULAR_COMPLETO = {admin, alcalde, control_interno}`.
  Un rol desconocido o ausente lo recibe oculto (negar por defecto).
- **Formato (decisión técnica con fuente):** el MISMO que la base ya usa en la auditoría desde el script 41,
  `public.ocultar_celular` (`supabase/41_auditoria_oculta_celular.sql:78-83`): un `*` por cada carácter menos los 4
  últimos. `573001112233` → `********2233`; vacío → vacío; nulo → nulo; 4 caracteres o menos quedan iguales (igual que
  `right(p, 4)`). Se eligió para que la auditoría y la API muestren el número oculto de la misma manera. Se prueba
  contra la función real de la base (`tests/integracion/test_enmascarado_api.py`). Si se prefiere otro formato
  («•••• ••• 1234»), es un cambio de una línea y de sus pruebas: **por revisar con Erika** si el formato le sirve en
  pantalla.
- **Dónde se aplica (búsqueda de `telefono` y `tel` en `backend/src/control_entes/modules/`, 7-dic-2026):**

| Ruta | Campo | Archivo |
|---|---|---|
| `GET /api/v1/directorio/responsables` | `telefono` | `modules/directorio/api/rutas.py` |
| `GET /api/v1/catalogos/dependencias` | `telefono` | `modules/catalogos/api/rutas.py` |
| `GET /api/v1/actividad/notificaciones` | `tel` | `modules/actividad/api/rutas.py` |

  Son las tres columnas de celular del plan C1 (`directorio.telefono`, `notificaciones.telefono`,
  `dependencias.telefono`; `docs/LEY_1581_README.md` (repositorio privado control-entes-documentos), P8). `cuentas` no devuelve celular
  (`modules/cuentas/__init__.py:9`). `auditoria` devuelve `payload` y `cambios`: desde el script 41 las filas nuevas
  ya traen el celular oculto, y las 125 filas viejas con celular completo (CLAUDE.md, decisión C9-b) solo las ven
  admin, alcalde y control interno (`audit_read`, `supabase/01_schema.sql:368-369`), que por C0 ven el número completo:
  no hay que enmascarar nada ahí por el celular.
- **Escrituras:** escribir el directorio es solo de admin y alcalde; las dependencias, solo admin; la bitácora, solo
  supervisión. Todos ellos reciben el número completo: nunca vuelve a la base un número oculto.
- **Cuando exista el script 42** (cifrado con pgcrypto y la clave en Vault, C1-C3): cambiará la FUENTE del número
  (columna cifrada o función `telefono_de`), pero la regla de quién ve qué es la misma; `celular_para_rol` se mantiene
  como segunda barrera.

## 3. Asunto (`maskPII`)

- **Copia fiel:** `ocultar_datos_personales` = `ocultarDatosPersonales` de la 3.0 (`frontend/src/dominio/historico.ts:201-254`)
  = `maskPII` de la 2.x (`src/js/10-historico-y-directorio-datos.js:395`).
- **Paridad generada desde las funciones reales:** `backend/tests/unit/generar_paridad_enmascarado.mjs` compila la 3.0
  con esbuild, carga el texto de `maskPII` de la 2.x, corre las dos con 477 casos (77 fijos: cédulas en sus formas,
  nombres tras «peticionario», «señora», «menor de edad», vacíos, nulo, espacios de JavaScript como ` ` y `　`,
  emoji, `ſ`, `ı`, signo Kelvin; y 400 combinaciones deterministas) y se detiene si la 2.x y la 3.0 difieren (no
  difirieron). Guarda la huella SHA-256 del TEXTO de cada función: si alguien la cambia, la prueba falla.
  Salida real: `Escrito backend\tests\unit\paridad_enmascarado.json: 477 casos (180 con algo oculto)`.
- **Traducción de las expresiones de JavaScript a Python** (sin la bandera `u`, JavaScript usa reglas que Python no
  trae por defecto): `\s` → la lista de espacios de ECMAScript; `\d` → `[0-9]`; `\b` y la bandera `i` con `re.ASCII`
  (en JavaScript sin `u`, una letra no ASCII nunca se iguala con una ASCII: `ſ` no es `s`, `ı` no es `i`, el signo
  Kelvin no es `k`); las letras no ASCII con mayúscula se escriben con sus dos formas (`[eéÉ]`, `[ñÑn]`); `$` → `\Z`.
- **Política por ruta y por rol** (`PoliticaAsunto` en el mismo archivo). Rutas que devuelven el asunto:
  `historico.radicados` (`GET /api/v1/historico/radicados`, campo `asu`) y `requerimientos.lista`
  (`GET /api/v1/requerimientos?vigencia=`, campo `asunto`). Una ruta no declarada lo entrega oculto (negar por defecto).
  - `POLITICA_PARIDAD_HOY` (**vigente**): todos los roles reciben el asunto completo de las filas que la base les deja
    ver, igual que hoy la base a la 3.0. Nadie cambia lo que ve.
  - `POLITICA_P09_RECOMENDADA` (**APAGADA**, probada): la opción recomendada de P-09, «supervisión y la dependencia
    dueña ven completo; informes y exportaciones, enmascarados como hoy».
  - Cambiar la vigente exige la decisión de Erika sobre P-09 y un PR (no es una variable de entorno, a propósito).
- **Dónde la 3.0 lo oculta siempre (en el navegador, a todos los roles):** detalle del histórico
  (`frontend/src/features/historico/PantallaHistorico.tsx:228`), cruces (`PantallaCruces.tsx:159` y `:470`),
  expediente de la dependencia (`PantallaExpediente.tsx:380`) y las exportaciones (`frontend/src/dominio/historico.ts:284`,
  `cruces.ts:303`, `expediente.ts:212`). La pantalla de requerimientos no lo oculta (búsqueda de `ocultarDatosPersonales`
  en `frontend/src`, 7-dic-2026).

## 4. Pruebas (salidas reales en la sección 7)

| Tipo | Archivo | Qué prueba |
|---|---|---|
| Unidad y rutas sin base | `backend/tests/unit/test_enmascarado.py` | huellas de las dos funciones; 477 casos de paridad; celular (formato y cada rol); política (paridad, recomendada, ruta no declarada); las 5 rutas aplican la regla (casos de uso reemplazados) |
| Contrato | `backend/tests/contrato/test_contratos_enmascarado.py` | los campos enmascarados siguen siendo `string` en `openapi.json` |
| Integración (PostgreSQL de prueba) | `backend/tests/integracion/test_enmascarado_api.py` | paridad con `public.ocultar_celular` del 41; cada rol en directorio, dependencias y notificaciones; la base guarda el número completo; asunto con datos ficticios llega completo |
| Ajustadas | `test_directorio_api.py`, `test_catalogos_api.py` | ahora esperan los 4 últimos dígitos para secretario y enlace |
| Matriz endpoint × rol | sin cambios | los códigos de respuesta por rol no cambian (solo el contenido de un campo) |

## 5. Diferencias con la 3.0 (a propósito)

1. **Celular:** hoy la 3.0 recibe el número completo para todo rol que ve la fila (`dir_read`, `notif_read`,
   `deps_read`). Con el backend, secretario y enlace reciben `********2233`. Efecto en la 3.0 cuando se conecte (bloque
   E): `normalizarCelular` (`frontend/src/dominio/directorio.ts:35-40`) devuelve vacío para un número oculto, así que
   en el expediente (`PantallaExpediente.tsx:231-236`), alertas (`PantallaAlertas.tsx:71-73`), centro de mando
   (`PantallaMando.tsx:527`) y oficio de planes (`Oficio.tsx:243`) esos roles no verán el número ni el botón de
   WhatsApp. **Hallazgo para el bloque E:** la 3.0 debe mostrar el texto oculto tal cual en lugar de esconderlo
   (cambio en `frontend/`, fuera de este encargo).
2. **Asunto:** ninguna (paridad).

## 6. Hallazgos y por verificar

- **H-1 (P-09):** con la RLS de hoy, la opción recomendada de P-09 entrega lo mismo que la paridad en las dos rutas
  actuales: secretario y enlace solo reciben filas de su dependencia (`hist_read`, `supabase/03_historico.sql:44-48`;
  `req_read`, `supabase/01_schema.sql:354-357`), o sea, siempre son la «dependencia dueña». Su efecto real está en
  informes y exportaciones, que hoy genera el navegador (y la 3.0 ya los oculta siempre). Si Erika quisiera que el
  servidor oculte el asunto a algún rol, habría que escribir otra política (p. ej. ocultarlo a la dependencia en el
  histórico): **decisión de Erika con Jurídica**.
- **H-2 (P-27):** la auditoría (`GET /api/v1/auditoria/...`) entrega `payload` y `cambios` completos, que copian la
  fila auditada (incluido el `asunto` de requerimientos). B-38 no los toca: P-27 sigue pendiente con su opción
  recomendada (dejar la paridad; si se decide enmascarar, se hace en la respuesta del backend sin tocar la cadena).
- **Por verificar:** si `notificaciones.mensaje` (texto libre) puede traer un celular escrito
  (`docs/PLAN_EJECUCION_HOJA_DE_RUTA.md` (repositorio privado control-entes-documentos), C9, «fuera del alcance»); el backend no lo oculta.
- **Por verificar:** que el formato `********2233` le sirva a Erika en pantalla.

## 7. Salidas reales

Equipo de Erika, 7 y 8-dic-2026; PostgreSQL 17 portátil en 54329 con `CE_EXIGIR_BD=1` (con el candado de pruebas).

- Generador: `Escrito backend\tests\unit\paridad_enmascarado.json: 477 casos (180 con algo oculto)` (la 2.x y la 3.0
  dieron lo mismo en los 477).
- Corrida final (`pytest tests/unit/test_enmascarado.py tests/contrato tests/permisos` más la integración de
  enmascarado, directorio, catálogos, actividad y cruces, histórico, requerimientos y matriz en base):
  **918 passed in 875.54s**, 0 omitidas, 0 fallas.
- `ruff check`: All checks passed; `ruff format --check`: 218 files already formatted; `mypy`: Success, 218 source
  files; `lint-imports`: 4 kept, 0 broken; `openapi --revisar`: al día; `esquema_conocido --revisar`: al día.
- Mutaciones (cada una cambia una línea, corre las pruebas y restaura con git; todas quedaron «restaurado»):

| Id | Mutación | Pruebas | Resultado |
|---|---|---|---|
| MB1 | el secretario ve el celular completo | unidad / integración | 2 failed / 6 failed: DETECTADA |
| MB2 | el enlace ve el celular completo | unidad / integración | 2 failed / 5 failed: DETECTADA |
| MB3 | `maskPII` corta en 5 nombres en vez de 6 | unidad (paridad) | 1 failed: DETECTADA |
| MB4 | un documento exige 6 cifras en vez de 5 | unidad (paridad) | 3 failed: DETECTADA |
| MB5 | sin `re.ASCII` (reglas de Python, no de JavaScript) | unidad (paridad) | 1 failed: DETECTADA |
| MB6 | celular con 3 dígitos visibles | unidad | 17 failed: DETECTADA |
| MB7 | la paridad oculta el asunto a la dependencia | unidad | 6 failed: DETECTADA |
| MB8-MB10 | directorio, dependencias o notificaciones sin aplicar la regla | unidad | 2 failed cada una: DETECTADAS |
| MB11 | el histórico usa otra política que la vigente | unidad | 5 failed: DETECTADA |

Para MB1 y MB2 se excluyó la prueba que compara la lista literal de roles (`-k "not los_roles_de_la_politica"`): así
se comprueba que las pruebas de comportamiento también lo notan. La primera versión de las pruebas de integración
calculaba lo esperado con la misma lista del código y NO detectaba MB1/MB2 (14 passed): se corrigió escribiendo la
decisión C0 a mano en las pruebas. Las pruebas de integración de MB3-MB11 no se corrieron (bastó la unidad).
