# Propuesta de orden del repositorio · Fase 1 (solo propuesta)

Pedido de Erika (5-dic-2026): el repositorio «perfectamente organizado, en la carpeta perfecta, con subcarpetas
perfectas, nada suelto ni por fuera», para entregarlo a DATIC.

**Estado: fase 2 EJECUTADA el 5-dic-2026 con el «sí» de Erika (ver §9).** En la fase 1 no se movió, renombró ni borró ningún archivo. Mover o borrar archivos del
repositorio requiere el «sí» de Erika sobre esta propuesta (CLAUDE.md, «Forma de trabajar»). Esta propuesta la
debe revisar otro agente antes de ejecutarla.

Base revisada: `origin/main` en `61ec4d9` («Unir PR #83: auditoría DATIC 1»), 507 archivos versionados
(`git ls-tree -r --name-only HEAD | wc -l`). Método: solo `git ls-tree`, `git grep`, `git log`, `git apply --check`
y lectura de archivos; no se ejecutaron builds ni pruebas.

---

## 1. Resumen para Erika

El repositorio ya está bastante ordenado: cada parte grande tiene su carpeta (`src/` y `public/` para la 2.6.2,
`frontend/` para la 3.0, `backend/`, `supabase/`, `tests/`, `docs/`). Encontré **4 archivos claramente fuera de
lugar** en la raíz y **1 archivo suelto** en `docs/`. Lo demás que parecía dudoso tiene una razón para estar donde
está (lo usa la construcción, la publicación, las pruebas o el texto de la propia app) y recomiendo **no moverlo**,
solo explicarlo con un README corto.

Qué propongo, en sencillo:

1. **Las 3 imágenes de la raíz** (`m_plan.png`, `m_resumen.png`, `m_sec.png`): son capturas de la demostración
   del módulo de planes (dicen «MODO DEMO» y «DATOS DE EJEMPLO»). Nadie las usa. Propongo moverlas a
   `docs/imagenes/demo-2x/` con nombres que digan qué muestran. Riesgo: ninguno.
2. **El parche `correccion_lector_planes_2.6.1.patch`**: es una corrección del lector de planes que **ya está
   incorporada** en el código (lo comprobé con `git apply`). Ya no sirve. Propongo **borrarlo** (requiere tu «sí»);
   queda guardado en el historial de git, así que no se pierde.
3. **`docs/tokens.json`** (los colores de la app en formato de datos): propongo pasarlo a `docs/diseno/`.
   Riesgo mínimo: solo lo mencionan 4 líneas de documentos.
4. **README cortos** para las carpetas que no tienen (la más importante: `frontend/`, que no tiene ninguno), y
   **actualizar el README principal**, que no menciona `frontend/` ni `backend/`.

Total: **4 archivos se mueven o renombran, 1 se borra (con tu «sí»), 0 archivos de código cambian de sitio**,
y se agregan unos 10 README nuevos. Nada de lo que corre (2.6.2, 3.0, backend, publicación) se toca.

No encontré claves, contraseñas ni datos reales en los archivos revisados para esta propuesta (las imágenes son
de la demo con datos ficticios; el parche es solo código).

---

## 2. Inventario por carpeta

Conteo de `git ls-tree -r --name-only HEAD` agrupado por primera carpeta: `.github` 6, `.vscode` 2, `backend` 59,
`datos` 2, `docs` 37 (29 + 8 manuales con tildes en el nombre), `etl` 6, `frontend` 227, `public` 4, `scripts` 10,
`src` 38, `supabase` 47, `tests` 29, `vendor` 26, y 14 archivos en la raíz.

| Carpeta o archivo | Qué es | ¿En su sitio? | Fuente |
|---|---|---|---|
| `.editorconfig`, `.eslintrc.json`, `.prettierrc.json`, `.gitignore` | Configuración estándar de editor, revisión y git | Sí (la raíz es su lugar habitual) | `git ls-tree` |
| `package.json`, `package-lock.json` | Herramientas de la 2.6.2 (Prettier, ESLint, SheetJS para pruebas) | Sí | `package.json:10-24` |
| `configuracion.json` | Dirección y clave pública de Supabase que lee la construcción | Sí; **no mover** | `scripts/build.mjs:40` |
| `CHANGELOG.md`, `README.md`, `LICENCIAS-TERCEROS.md` | Historial, portada, licencias de terceros | Sí | `README.md:91-96` |
| `m_plan.png`, `m_resumen.png`, `m_sec.png` | Capturas de la demo (planes) | **No** (ver §3) | `git grep` sin resultados |
| `correccion_lector_planes_2.6.1.patch` | Parche ya aplicado | **No** (ver §3) | `git apply --check -R` |
| `.github/workflows/` (6) | Pruebas, publicación, copia externa, mantener activo, backend, frontend | Sí | `.github/workflows/*.yml` |
| `.vscode/` (2) | Extensiones recomendadas y formato al guardar | Sí, se deja (ver §5) | `README.md:27` |
| `src/` (38) | Código de la 2.6.2: `index.html`, `css/01-14`, `js/01-21`, `assets/escudo.png` | Sí; **no mover** | `scripts/build.mjs:59-63,85` |
| `public/` (4) | Service worker, manifiesto, íconos de la 2.6.2 | Sí; **no mover** | `scripts/build.mjs:98` |
| `vendor/` (26) | Librerías sin internet (`web/`), SheetJS para npm (`npm/`), CSS de íconos para la demo de un solo archivo | Sí; **no mover** | `scripts/build.mjs:79,99`; `package.json:23`; `frontend/package.json:31` |
| `datos/demo/` (2) | Datos ficticios que la construcción incrusta en la demo | Sí; **no mover** | `scripts/build.mjs:69` |
| `etl/` (6) | ETL en Python (Excel de control → CSV), referencia del lector de la 2.x | Sí, se deja (ver §5) | `docs/DESPLIEGUE.md:17`; `docs/REGLAS_DE_NEGOCIO.md:4` |
| `scripts/` (10) | Construcción, servidor local, publicación, instalador, respaldos, copia externa | Sí | `package.json:10-18`; `.github/workflows/publicar.yml:49` |
| `supabase/` (47) | Scripts `00` a `37`, `consultas/`, `functions/`, `huella_esquema.json` | Sí; **no mover** | `scripts/generar-instalador.mjs:24` (vía `docs/DESPLIEGUE.md:9`); `backend/src/control_entes/herramientas/esquema_conocido.py:34` |
| `tests/` (29) | Pruebas de la 2.x y de SQL (PGlite), cargador compartido con la 3.0, herramientas manuales, e2e | Sí (con matiz, ver §5) | `tests/ejecutar-pruebas.cjs:8-11`; `frontend/pruebas/paridad-2x.test.ts:5` |
| `frontend/` (227) | La 3.0 (React/TypeScript), con sus `pruebas/`, `scripts/`, `plantillas/`, `public/` | Sí; sin README propio | `.github/workflows/frontend.yml:23-27` |
| `backend/` (59) | El backend (FastAPI), con README, Dockerfile, `openapi.json`, pruebas | Sí | `backend/README.md`; `.github/workflows/backend.yml:8-14,50` |
| `docs/` (37) | Documentos; subcarpetas `backend/`, `migracion/`, `manuales/` | Casi; `tokens.json` suelto | ver §3 |

Huecos de numeración en `supabase/` (no son desorden): el **11** no se versiona porque lleva datos reales
(`docs/DESPLIEGUE.md:6-7`); el **35** está reservado para el teléfono cifrado, aún por hacer
(`docs/PLAN_EJECUCION_HOJA_DE_RUTA.md:201-203`; `docs/backend/PLAN_CONSTRUCCION.md:22`).

---

## 3. Tabla de movimientos propuestos

| # | Origen | Destino | Qué es (leído) | Motivo | Referencias a ajustar | Riesgo |
|---|---|---|---|---|---|---|
| M1 | `m_plan.png` (352 080 bytes) | `docs/imagenes/demo-2x/planes-detalle-vista-supervision.png` | Captura de celular del detalle de un plan de la demo («MODO DEMO», «DATOS DE EJEMPLO»), con botones Editar plan y Eliminar y barra Mando/Expediente/Avisos/Informe (vista de un rol de supervisión o administración; el rol exacto se deduce de la barra, **por verificar**) | Archivo suelto en la raíz; entra desde el commit inicial `e5e4f0c` (28-oct-2026) y no ha cambiado | Ninguna en el repositorio (`git grep -F m_plan.png` vacío). Fuera del repositorio, `CLAUDE.md` del proyecto menciona «m_*.png son capturas de la demo» (sección «Plan de traslado de GitHub»): actualizar esa nota | Ninguno: no lo usa la construcción, la publicación, el service worker, las pruebas ni los workflows |
| M2 | `m_sec.png` (213 134 bytes) | `docs/imagenes/demo-2x/planes-detalle-vista-dependencia.png` | El mismo plan visto con barra «Mi dependencia/Requerim./ORFEO» (vista de la dependencia; **por verificar** el rol exacto) | Igual que M1 | Igual que M1 | Ninguno |
| M3 | `m_resumen.png` (249 640 bytes) | `docs/imagenes/demo-2x/planes-resumen.png` | Pantalla de inicio del módulo de planes de la demo (tarjetas Planes 2, Acciones 6, cumplimiento por dependencia) | Igual que M1 | Igual que M1 | Ninguno |
| M4 | `docs/tokens.json` (1 345 bytes) | `docs/diseno/tokens.json` | Colores de la app (azulCali, semáforo, etc.) «para una futura app nativa» | Único archivo que no es documento en la raíz de `docs/` | `docs/GUIA_DESARROLLO.md:118`; `docs/migracion/README.md:205`, `:331`, `:533` | Muy bajo: ningún código lo lee (`git grep tokens.json` solo halla esas 4 líneas de documentos; `frontend/src/styles/` tiene `base.css` y `diseno-2x.css`, no lo importa) |

### Requiere «sí» expreso para borrar

| # | Archivo | Qué es | Evidencia de que sobra | Referencias | Riesgo |
|---|---|---|---|---|---|
| B1 | `correccion_lector_planes_2.6.1.patch` (155 líneas, 6 585 bytes) | Parche de `src/js/19-planes-de-mejoramiento.js` (fechas 25 y 28-oct-2026): agrega `soloNombreCompleto` a `pmDepMatch` y la función `pmDepSigla` | **Ya está aplicado**: `git apply --check -R correccion_lector_planes_2.6.1.patch` termina sin error (el reverso aplica limpio) y `git apply --check` falla («patch does not apply»); en el código están `src/js/19-planes-de-mejoramiento.js:263` (`function pmDepMatch(txt, soloNombreCompleto)`), `:297` (`PM_DEP_CONECTORES`) y `:298` (`function pmDepSigla`) | Solo `docs/backend/AUDITORIA_DATIC.md:96` (hallazgo AD-26, que pide moverlo o retirarlo): al borrarlo, anotar allí «cerrado» con el SHA | Ninguno: no lo usa nada. Sigue en el historial (commit `e5e4f0c`). Alternativa si Erika prefiere no borrar: moverlo a `docs/historico/` |

Contenido sensible: **ninguno** en estos 5 archivos (las imágenes muestran datos de ejemplo de la demo; el parche
es código con un nombre de ejemplo en un comentario, el mismo que ya está en `src/js/19-planes-de-mejoramiento.js`).

---

## 4. Árbol objetivo

Solo cambia lo marcado con ✚ (nuevo) o ↦ (llega por movimiento). Todo lo demás queda igual.

```
control-entes/
├── README.md                 portada: qué es, inicio rápido, estructura (actualizar: falta frontend/ y backend/)
├── CHANGELOG.md              historial de versiones
├── LICENCIAS-TERCEROS.md     licencias de componentes de terceros (AD-21 pide completarlo; tarea aparte)
├── configuracion.json        Supabase y remitente de la 2.6.2 (lo lee scripts/build.mjs:40)
├── package.json / -lock      herramientas de la 2.6.2
├── .editorconfig .eslintrc.json .prettierrc.json .gitignore   configuración estándar
├── .vscode/                  extensiones recomendadas y formato al guardar (para quien abra el proyecto)
├── .github/workflows/        pruebas, publicación, copia externa, mantener activo, backend, frontend
│   └── README.md ✚           qué hace cada flujo, cuándo corre y cuáles son obligatorios
├── src/                      código de la 2.6.2 (un solo ámbito, no módulos ES)
│   ├── index.html, css/, js/, assets/
│   └── README.md ✚           orden de carga 01-21, «nunca editar dist/»
├── public/                   service worker, manifiesto e íconos de la 2.6.2
├── vendor/                   librerías sin internet
│   ├── web/  (LEEME.md ya existe: huellas)   ← se publica tal cual (scripts/build.mjs:99)
│   ├── npm/                  SheetJS 0.20.3 para npm (raíz y frontend/)
│   ├── iconos-y-fuentes-offline.css   solo para la demo de un archivo (build.mjs:79)
│   └── README.md ✚           qué es cada subcarpeta y quién la usa
├── datos/
│   ├── demo/                 datos ficticios de la demo de la 2.6.2
│   └── README.md ✚           «solo ficticios; los reales van en datos_privados/ (excluido de git)»
├── etl/                      ETL Python de la 2.x (README ya existe)
├── scripts/                  construcción, servidor local, publicación, instalador, respaldos
│   └── README.md ✚           una línea por script
├── supabase/                 base de datos
│   ├── 00 a 37               scripts numerados (00 generado; 11 no versionado; 35 reservado)
│   ├── consultas/            consultas de solo lectura y la reversa del 28
│   ├── functions/            funciones del servidor (avisos-planes, gestion-cuentas, respaldo, resumen-semanal)
│   ├── huella_esquema.json   huella del esquema (la usa el backend)
│   └── README.md ✚           numeración, exclusiones del 00, regla de ejecución (prueba → producción)
├── tests/                    pruebas de la 2.x y SQL (PGlite); cargador compartido con la 3.0
│   ├── e2e/, fixtures/, sql/
│   └── README.md ✚           qué corre `npm test` y qué es herramienta manual (comparar-*, paridad-etl)
├── frontend/                 la 3.0 (React + TypeScript + Vite)
│   └── README.md ✚           comandos, capas, variantes, publicación en /v3/
├── backend/                  backend FastAPI (README ya existe)
└── docs/
    ├── README.md ✚           índice de todos los documentos (por tema y por público)
    ├── *.md                  documentos generales (se quedan con su nombre: ver §5)
    ├── backend/              diseño, plan, inventario, instalación, auditoría DATIC
    ├── migracion/            plan de la 3.0, ADR, matriz de permisos, F4
    ├── manuales/             manuales Word y PDF
    ├── diseno/ ✚             ↦ tokens.json (colores de la app)
    └── imagenes/ ✚
        └── demo-2x/          ↦ las 3 capturas de la demo de planes
```

---

## 5. Lo que se recomienda NO mover (y por qué)

| Elemento | Por qué se queda | Fuente |
|---|---|---|
| `configuracion.json` en la raíz | Lo lee la construcción; moverlo exige tocar `build.mjs` y la publicación | `scripts/build.mjs:40` |
| `src/`, `public/`, `vendor/`, `datos/demo/` | Rutas fijas de la construcción y de lo que se publica | `scripts/build.mjs:59-63,69,79,85,98-99` |
| `vendor/npm/xlsx-0.20.3.tgz` | Lo instalan los dos `package.json` por ruta | `package.json:23`; `frontend/package.json:31` |
| Documentos de `docs/` con su nombre actual (también `HOJA_DE_RUTA_README.md` y `LEY_1581_README.md`, aunque el sufijo `_README` confunde) | Sus nombres están escritos en **scripts SQL ya ejecutados en producción** (`supabase/32_ids_dependencia_ente.sql:3-4`, `supabase/33_llaves_dependencia_ente.sql:3`) y en el `00` generado; `HOJA_DE_RUTA_README` aparece en 12 archivos y `LEY_1581_README` en 11 (`git grep -l`). `DESPLIEGUE.md`, `RESPALDOS.md` y `GUIA_DESARROLLO.md` los cita el **texto de la propia app** (`src/js/04-capa-de-datos.js:559`, `src/js/01-configuracion.js:8`, `frontend/src/features/configuracion/PantallaConfiguracion.tsx:134,206,372`, `frontend/src/datos/supabase/index.ts:980,1002`) y los workflows (`.github/workflows/copia-externa.yml:11`, `backend.yml:1`, `frontend.yml:1`). Renombrar obligaría a tocar SQL ejecutado y código: riesgo sin beneficio. Se resuelve con el índice `docs/README.md` | citadas |
| `supabase/huella_esquema.json` y `supabase/consultas/` | El backend y las pruebas leen esas rutas | `backend/src/control_entes/herramientas/esquema_conocido.py:34`; `tests/medir-p16.test.mjs` (lista en `tests/ejecutar-pruebas.cjs:11`); `docs/ENTREGA_DATIC.md:109` |
| `supabase/consultas/deshacer_28.sql` | Reversa del script 28 para emergencias (encabezado, líneas 1-7). Nadie la cita (`git grep deshacer_28` vacío): no se mueve, se explica en `supabase/README.md` | `supabase/consultas/deshacer_28.sql:1-7` |
| `tests/cargar-app.cjs` | Lo importan 25 archivos de `frontend/pruebas/` (`git grep -l`) con ruta `../../tests/cargar-app.cjs` | `frontend/pruebas/paridad-2x.test.ts:5`, `auditoria.test.ts:4`, `cargar-app.d.ts:2` |
| `tests/comparar-zonas-excel.cjs`, `tests/comparar-versiones-xlsx.cjs`, `tests/paridad-etl.cjs` | Son herramientas manuales con Excel reales (no están en la lista de `tests/ejecutar-pruebas.cjs:8-11`). Moverlas a `tests/herramientas/` sería más ordenado, pero exige cambiar `require('./cargar-app.cjs')` (`comparar-zonas-excel.cjs:21`, `comparar-versiones-xlsx.cjs:55`, `paridad-etl.cjs:9`) y **no se pueden probar sin los Excel reales**. Se recomienda dejarlas y explicarlas en `tests/README.md`. Si Erika prefiere moverlas: ajustar esas 3 líneas, sus textos de uso (`:2/:59`, `:3/:31`, `:4/:11`), `docs/DESPLIEGUE.md:104`, `docs/migracion/README.md:321`, `tests/excel-control.test.cjs:3` y la nota de `CLAUDE.md` del proyecto (fuera del repositorio) | citadas |
| `tests/e2e/recorrido.py` | Citado con esa ruta en `README.md:41`, `docs/GUIA_DESARROLLO.md:131,138` y su propio uso (`:8-9`) | citadas |
| `etl/` en la raíz | Citado como `etl/...` en `docs/DESPLIEGUE.md:17`, `docs/MODELO_DE_DATOS.md:42`, `docs/REGLAS_DE_NEGOCIO.md:4,29`, `docs/ARQUITECTURA.md:41,68`, `CHANGELOG.md:130`; se retira en F8 (`docs/backend/AUDITORIA_DATIC.md:96`). Fijar versiones de `etl/requirements.txt` (AD-26) es tarea aparte, no de orden | citadas |
| `.vscode/` versionado | Práctica habitual: recomienda extensiones (Prettier, ESLint, EditorConfig, Python) y fija UTF-8 y fin de línea; lo cita `README.md:27`. No tiene rutas personales ni secretos (`.vscode/settings.json`, 345 bytes, leído) | citadas |
| `docs/manuales/` con espacios y tildes en el nombre | Son los manuales de Erika en Word y PDF; solo se cita la carpeta (`docs/ENTREGA_DATIC.md:70`). Renombrarlos no aporta y podría romper enlaces que ella ya compartió (por verificar) | citada |
| `vendor/web/LEEME.md` (en vez de README.md) | Se publica junto con la app (`scripts/build.mjs:99` copia `vendor/web` completa) y lo cita `CLAUDE.md` del proyecto; renombrarlo cambia lo publicado. Se deja | citadas |

---

## 6. README nuevos propuestos (solo lista; no se crean en esta fase)

Carpetas que hoy no tienen README (`git ls-files | grep -i -E 'readme|leeme'` solo halla `README.md`,
`backend/README.md`, `docs/HOJA_DE_RUTA_README.md`, `docs/LEY_1581_README.md`, `docs/migracion/README.md`,
`etl/README.md` y `vendor/web/LEEME.md`):

1. `frontend/README.md` · **prioridad alta** (DATIC verá la 3.0 sin portada): comandos, capas, variantes,
   publicación en `/v3/`, enlace a `docs/migracion/README.md`.
2. `docs/README.md` · índice de documentos por público (Erika, DATIC, desarrollo) y aclaración de que los
   `*_README.md` de `docs/` son documentos, no portadas de carpeta.
3. `supabase/README.md` · numeración, `00` generado, excluidos (11, 15, 21, 25; `docs/DESPLIEGUE.md:6-8`),
   35 reservado, `consultas/` (incluida la reversa del 28), `functions/`, regla de ejecución.
4. `tests/README.md` · qué corre `npm test`, PGlite con `CE_PGLITE`, herramientas manuales, e2e, `fixtures/`, `sql/`.
5. `scripts/README.md` · una línea por cada uno de los 10 scripts.
6. `src/README.md` · orden de carga y advertencia de no editar `dist/`.
7. `vendor/README.md` · `web/`, `npm/` y el CSS de la demo de un solo archivo.
8. `datos/README.md` · solo datos ficticios.
9. `.github/workflows/README.md` · cada flujo y los checks obligatorios.
10. `docs/imagenes/README.md` y `docs/diseno/README.md` · una línea cada uno (si se aprueban M1 a M4).

Además, **actualizar** (no mover) `README.md`: la sección «Estructura» (`README.md:45-63`) no menciona
`frontend/` ni `backend/`; `README.md:37` dice «34 verificaciones» (la cifra actual: por verificar con `npm test`);
`README.md:58` lista solo 3 de los 10 scripts. Y `docs/DESPLIEGUE.md:6` y `docs/MODELO_DE_DATOS.md:4` dicen
«hoy del 01 al 34» aunque existen el 36 y el 37 (`git ls-tree`).

Otras observaciones (no son de orden, se reportan para no esconderlas):
- `.gitignore:8` exceptúa `datos_privados/LEEME.md`, pero ese archivo no está versionado (`git ls-files datos_privados`
  vacío). Se puede crear un `LEEME.md` sin datos que explique la carpeta, o quitar la excepción.
- `docs/ARQUITECTURA.md`, `docs/GUIA_DESARROLLO.md`, `docs/SEGURIDAD.md` y `docs/REGLAS_DE_NEGOCIO.md` no
  mencionan `frontend/` ni `backend/` (0 coincidencias de `frontend/`; último cambio 28-oct-2026): describen solo la
  2.x. Actualizarlos es tarea de documentación aparte.
- Falta `LICENSE` y `SECURITY.md` en la raíz (ya registrado como AD-21 y F-7 en `docs/backend/AUDITORIA_DATIC.md:91`
  y la fila F-7).

---

## 7. Plan de ejecución de la fase 2 (solo con el «sí» de Erika)

1. Rama nueva desde `origin/main` actualizada, por ejemplo `chore/orden-repositorio`, en `pruebas-ramas/`.
2. Movimientos con `git mv` (conservan el historial): M1, M2, M3, M4. Borrado B1 con `git rm` **solo si Erika dijo
   «sí» a borrar**; si no, `git mv` a `docs/historico/`.
3. Ajustar las referencias de la tabla del §3 (4 líneas por M4; la nota de AD-26 por B1) y la nota de `CLAUDE.md`
   del proyecto sobre `m_*.png`.
4. Crear los README del §6 y actualizar `README.md`. Comprobar con `git grep -n -F` de cada nombre viejo que no
   queda ninguna referencia (salvo bitácoras históricas, que se dejan como registro).
5. Commit en español por tema (movimientos, README) y `git push` de la rama en cada paso («en curso: …»).
6. Comprobación local: `npm run formato:revisar`, `npm run lint`, `npm test` (UTC y America/Bogota los corre el
   propio `npm test`) y, en `frontend/`, `npm run verificar`; mostrar la salida real. Aunque ningún archivo de código
   cambia, se corren porque así lo exige CLAUDE.md antes de cada push y unión.
7. PR con la tabla de movimientos; esperar en verde los checks obligatorios (`pruebas`, `frontend (UTC)`,
   `frontend (America/Bogota)`) y el de backend.
8. **Validación por otro agente**: repite las pruebas, busca referencias rotas con `git grep` y confirma que
   `scripts/build.mjs` produce el mismo `dist/institucional/index.html` antes y después (huella SHA-256 igual, porque
   ningún archivo que lee la construcción cambia).
9. Unir solo con la validación aprobada y los checks en verde. No hace falta publicar: nada de lo publicado cambia.

---

## 8. Registro

| Fecha | Qué | Quién | Evidencia |
|---|---|---|---|
| 5-dic-2026 | Fase 1: propuesta de orden (este documento). Sin mover ni borrar nada | Agente «ingeniero de configuración» (Claude) | `git ls-tree`, `git grep`, `git log`, `git apply --check` sobre `61ec4d9`; sin builds ni pruebas (cambio solo en `.md`). **Sin validar por otro agente** |

---

## 9. Ejecución de la fase 2 (5-dic-2026, con el «sí» de Erika)

Rama `docs/orden-repositorio` (PR #87), actualizada con `origin/main` (`420b446`) conservando todas las filas de la
bitácora.

| Hecho | Detalle |
|---|---|
| Movidos con `git mv` | `m_plan.png` → `docs/imagenes/demo-2x/planes-detalle-vista-supervision.png`; `m_sec.png` → `docs/imagenes/demo-2x/planes-detalle-vista-dependencia.png`; `m_resumen.png` → `docs/imagenes/demo-2x/planes-resumen.png`; `docs/tokens.json` → `docs/diseno/tokens.json` |
| Borrado con `git rm` | `correccion_lector_planes_2.6.1.patch` (ya incorporado; sigue en el historial, commit `e5e4f0c`) |
| Referencias ajustadas | `docs/GUIA_DESARROLLO.md:118`; `docs/migracion/README.md:205`, `:331`, `:533` |
| README nuevos | `frontend/`, `supabase/`, `tests/`, `scripts/`, `src/`, `vendor/`, `datos/`, `.github/workflows/`, `docs/` (índice), `docs/imagenes/`, `docs/diseno/` |
| Actualizados | `README.md` (estructura con `frontend/` y `backend/`; se retiró la cifra «34 verificaciones», que ya no era cierta: hoy son 19 archivos de prueba con sus propios conteos); `docs/DESPLIEGUE.md:6` y `docs/MODELO_DE_DATOS.md:4` («del 01 al 37; el 35 está reservado»); `docs/datic/DOCUMENTO_DATIC.md` §4 y §4.1 (mapa, y corrección: la plantilla `MEDE01.05.02.P019.F002` es el formato de análisis de causas, no un formulario de la CGR, según `frontend/scripts/preparar-formato-causas.mjs:1-3`); AD-26 en `docs/backend/AUDITORIA_DATIC.md:96` (parte cerrada) |
| Nombres viejos | `git grep` de `m_plan.png`, `m_sec.png`, `m_resumen.png`, `correccion_lector_planes` y `docs/tokens.json`: solo quedan en registros históricos (este documento, la bitácora, AD-26 y §4.1 del documento para DATIC, que cuentan el traslado) |
| Comprobación local | `npm run formato:revisar`: «All matched files use Prettier code style!» (salida 0). `npm run lint`: construcción demo y ESLint sin errores (salida 0). `npm test`: salida 0, «Todas las pruebas pasaron en UTC y America/Bogota.», 0 líneas `FALLA`; las 8 pruebas con PGlite quedaron OMITIDAS (sin `CE_PGLITE` en este equipo), las corren los flujos de GitHub según su configuración (por verificar en los checks del PR) |

No se tocó código, Supabase ni `main`. Falta la validación por otro agente.
