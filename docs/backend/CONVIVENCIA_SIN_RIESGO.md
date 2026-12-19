# Convivencia sin riesgo · Construir el backend sin tocar lo que corre

> **Qué es:** cómo se construye y prueba el backend sin afectar la 2.6.2 (raíz) ni la 3.0 (`/v3/`), que hoy están en
> producción conectadas directo a Supabase; qué cambios de base hacen falta; cómo se conecta después la 3.0 (en semana
> y media, 8 días hábiles, en cuatro grupos; decisión de Erika del 5-dic-2026); cómo se vuelve atrás; y los criterios de salida de cada etapa.
> **Fecha:** 1-dic-2026 (§4.3 a §4.9, §5 y etapa E actualizados el 5-dic-2026 por decisión de Erika) · **Autor:** agente arquitecto (Claude). Fuentes con `archivo:línea`; lo no comprobado dice
> **«por verificar»**. Sin código ni SQL.

## 1. Reglas fijas

| Regla | Fuente |
|---|---|
| Lo publicado no se rompe; primero se agrega, al final se quita | `docs/HOJA_DE_RUTA_README.md:23-25` |
| Todo cambio de base es un script numerado nuevo, idempotente, con verificación; primero en `control-entes-prueba`. Lo ejecuta Claude con el conector de Supabase bajo la regla del 4-dic-2026 (autorización permanente para scripts ya validados); **siguen requiriendo «sí» expreso de Erika el script 37 / rol del backend, los secretos, la configuración de autenticación, borrar datos y conectar las apps al backend** | `docs/HOJA_DE_RUTA_README.md:27-30`; `docs/PLAN_EJECUCION_HOJA_DE_RUTA.md:21-29`; CLAUDE.md, «Seguridad» |
| Nada se ejecuta contra Supabase desde los agentes, **salvo lo que autorice la regla de Supabase de CLAUDE.md (4-dic-2026, «Seguridad»)**: allí se rigen cualquier lectura de producción que pidan la sombra (§4.6) o el informe diario (§4.9), siempre solo lectura. La sombra está **aprobada en principio por Erika (5-dic-2026)** con las condiciones de §4.6; el informe diario lee los registros del backend y, si alguna vez necesitara Supabase de producción, es solo lectura bajo esa regla | `docs/PLAN_EJECUCION_HOJA_DE_RUTA.md:21-29`; CLAUDE.md, «Seguridad» |
| Criterio de salida de cada paso: auditoría `ok = true`, `tests/rls.test.mjs` en verde, 2.x y 3.0 funcionan | `docs/HOJA_DE_RUTA_README.md:31-32` |
| ~~Sin cambios en producción del 19-dic-2026 al 6-ene-2027~~: ya no rige (Erika, 7-dic-2026: «voy a trabajar todo el tiempo») | CLAUDE.md, «RESPUESTAS de Erika (7-dic-2026, mañana)» |
| Backend en carpeta y rama aparte, solo datos ficticios y `control-entes-prueba`, conexión al final y reversible | CLAUDE.md, «Backend (decisión de Erika, 1-dic-2026)» |

## 2. Cómo se construye sin tocar producción

1. **Carpeta `backend/` nueva** en el monorepo (prevista en `docs/migracion/README.md:208`). No se cambia `src/`,
   `frontend/`, `supabase/` ni `tests/` mientras se construye el esqueleto.
2. **Tres ambientes de base, en este orden:**
   - **Sin base** (bloque B-0x del plan): pruebas unitarias y de forma de la API.
   - **PostgreSQL local** (17.12 portátil, `localhost:54329`, dato del coordinador): se instala `supabase/00_instalar_todo.sql`
     con los esquemas de Supabase simulados igual que `tests/ayuda-pglite.mjs:22-28` y `tests/rls.test.mjs:29-34`, más
     datos ficticios. Aquí se prueban RLS, permisos y auditoría a través del backend. Diferencia conocida: la versión de
     producción es **por verificar**; si difiere, lo que dependa de la versión (p. ej. cómo se declara un rol que
     «puede cambiarse pero no hereda») se prueba también en `control-entes-prueba`.
   - **`control-entes-prueba`** (proyecto de prueba, CLAUDE.md, bloqueo 5): solo con aprobación de Erika, para lo propio de
     Supabase (Auth real, pooler, Storage, prueba de carga).
   - **Producción:** el backend **no** se conecta a producción durante las etapas A a D. **Después de D** hay una sola excepción de lectura, el modo sombra (§4.6): solo lectura, nunca escrituras, y únicamente con «sí» expreso de Erika. La sombra está **aprobada en principio por Erika (5-dic-2026)**, y el día de encenderla Claude le muestra el estado y ella lo confirma (§4.6). La conexión con escrituras de usuarios solo ocurre en la etapa E, grupo por grupo, con aprobación de Erika.
3. **CI aparte:** un flujo nuevo de GitHub Actions para `backend/` (pruebas, tipos, formato, construcción del contenedor).
   Los flujos actuales (`.github/workflows/frontend.yml`, `pruebas.yml`, `publicar.yml`) no se tocan. Docker no está en el
   equipo; el contenedor se construye y prueba en Actions (dato del coordinador).
4. **El backend no se publica** en GitHub Pages ni cambia `scripts/publicar-pages.mjs`: es un servicio aparte cuyo
   alojamiento definitivo lo decide DATIC; mientras tanto, alojamiento propio (Erika, 8-dic-2026, P-15) (D-19, `docs/migracion/README.md:135`).

## 3. Cambios de base necesarios (aditivos; sin escribir SQL aquí)

**Numeración:** los scripts existentes llegan al 34 (`supabase/34_indices_llaves.sql`). El **35 ya está reservado** en el plan
para el cifrado del celular (C1, `docs/PLAN_EJECUCION_HOJA_DE_RUTA.md:69`) y el **36** para la corrección O6 de
`cerrar_requerimiento`, que no niega `current_rol()` nulo (`supabase/22_fecha_colombia.sql:99`, `:105`; hallazgo de la
validación de `docs/migracion/MATRIZ_PERMISOS.md`, en otra rama: **por verificar** en este repositorio cuando se una).
Por eso los del backend se proponen como **37 en adelante**, a confirmar (PREGUNTAS_ABIERTAS P-07). *(Corregido por el
agente validador, 1-dic-2026: antes decía «36 en adelante».)*

| Script propuesto | Qué hace | ¿Afecta lo publicado? | Cuándo |
|---|---|---|---|
| **37 · rol de la aplicación** | Crea el rol `ce_app`: con inicio de sesión, sin `BYPASSRLS`, sin permisos propios en tablas ni funciones, con permiso solo para cambiarse a `authenticated` sin heredar sus permisos (DISENO §4.2). **No incluye contraseña**: Erika la fija aparte en el SQL Editor y la guarda solo en los secretos del alojamiento. Verificación al final: rol existe, sin `BYPASSRLS`, sin permisos directos, puede cambiarse a `authenticated` | No: las apps usan `anon`/`authenticated` por la Data API; un rol nuevo sin permisos no les cambia nada | Etapa B, primero en `control-entes-prueba` |
| **38 · (solo si hace falta) permisos del pooler** | Lo que el pooler de Supabase requiera para un rol propio | No | **Por verificar** si hace falta |
| **(después) rol para tareas** | Solo cuando el worker reemplace las Edge Functions: rol con los permisos mínimos de `respaldo_lote` (hoy solo `service_role`, `supabase/23_respaldo_texto.sql:40-41`) y de escritura en `pm_avisos`, `config`, `eventos_sistema`. Alternativa: seguir usando la llave de servicio desde el worker | No | Etapa E |

**Lo que NO se cambia:** tablas, políticas, funciones RPC, disparadores, depósitos y tareas de pg_cron siguen iguales.
Después de cada script: regenerar el instalador (`node scripts/generar-instalador.mjs`) y la huella
(`npm run bd:huella` en `frontend/`), como pide `docs/migracion/F4_BASE_BAJO_CONTROL.md:20-22`. El rol nuevo **no
aparece** en la huella si esta solo describe `public` y los permisos de `anon`, `authenticated` y `service_role`
(`F4_BASE_BAJO_CONTROL.md:14`): por verificar si conviene agregarlo a la consulta de huella.

## 4. Cómo se conecta luego la 3.0: cuatro grupos en semana y media (8 días hábiles)

### 4.1 Lo que el código ya permite (verificado)
- `crearDatos` arma el objeto completo desde `datosSupabase(...)` (`frontend/src/datos/index.ts:11`).
- `Datos` es un objeto con **un repositorio independiente por módulo** (`frontend/src/datos/contratos/index.ts:374-386`).
- Por eso basta reemplazar **una propiedad** del objeto: `catalogos` por la implementación de API y el resto sigue en
  Supabase. El plan lo prevé así (`docs/migracion/README.md:277`, `:392-394`; ADR 0003 «se agrega `datos/api/` con los
  mismos contratos», `docs/migracion/adr/0003-capa-de-datos-delgada.md:22`).
- Las pantallas no importan `supabase-js` (regla de lint, ADR 0003 `:17-19`), así que el cambio no toca pantallas.

### 4.2 Lo que faltaba en el frontend (HECHO: B-50, PR #143, main 3dc16f8)
> **Estado al 18-dic-2026:** los tres puntos están hechos. `frontend/src/datos/api/` tiene el cliente HTTP
> (`cliente.ts`), una implementación por contrato (`index.ts`), el interruptor (`interruptor.ts`) y la vuelta a Supabase
> (`combinar.ts`); la dirección del backend es `VITE_BACKEND_URL` (`frontend/src/config/entorno.ts:13-16`, `:60`) y la
> lista de módulos se lee en tiempo de ejecución (§4.7). Sin `backendUrl` la 3.0 queda exactamente como hoy
> (`configuracion.json` no la trae). Lo de abajo es el texto original.
1. Carpeta `frontend/src/datos/api/` con un cliente HTTP y una implementación por contrato.
2. Una variable de entorno nueva, por ejemplo la dirección del backend y la lista de módulos que van por API. Hoy
   `config/entorno.ts` solo conoce `VITE_VARIANTE`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` y `VITE_REMITENTE`
   (`frontend/src/config/entorno.ts:29-34`). Con la lista vacía la 3.0 queda exactamente como hoy. *(Actualizado el
   5-dic-2026: la lista de módulos que van por API ya no se fija al construir sino en tiempo de ejecución, §4.7; la
   variable de entorno solo quedaría para la dirección del backend. Por diseñar, P-22.)*
3. En convivencia, la implementación de API **pide el token a la sesión de `supabase-js`** (que sigue haciendo el ingreso,
   `frontend/src/datos/supabase/index.ts:167`) y lo manda al backend. Así no se cambia el ingreso hasta el final.

### 4.3 Conexión en semana y media, cuatro grupos (decisión de Erika, 5-dic-2026)
**Cambio frente a la versión anterior de este documento (1-dic-2026):** antes se conectaba un módulo a la vez, con una
semana de observación cada uno. Erika decidió el 5-dic-2026 que la conexión de la 3.0 al backend se hace **en semana y
media (8 días hábiles)**, en cuatro grupos, con vigilancia por grupo. *(Esa misma decisión se había anotado primero como
«una semana», con un día de uso real por grupo; Erika la cambió el mismo 5-dic a 8 días hábiles.)* **Motivo escrito por
Erika:** dar a cada grupo **al menos dos días de uso real** para cubrir más picos, y a planes un día más. Lo que antes era
«una semana por módulo» se reparte así: la vigilancia larga pasa **antes** (comparación automática y modo sombra, §4.5 y
§4.6) y los procesos poco frecuentes se ensayan **antes** (§4.8), para que los días de uso real no sean la primera vez que
algo corre.

| Días hábiles | Grupo | Contratos de la 3.0 (`frontend/src/datos/contratos/index.ts:374-386`) | Tipo |
|---|---|---|---|
| 2 (días 1 y 2) | 1 · Lectura (con escrituras por decidir, ver nota) | `catalogos`, `auditoria`, `directorio`, `historico`, `actividad`, `cruces` | Sobre todo lectura; **también tienen escrituras** (ver la primera nota); riesgo bajo a medio |
| 2 (días 3 y 4) | 2 · Requerimientos | `requerimientos` (incluye archivo y cierre) | Escritura; cierre en dos pasos (PDF + función de la base) |
| 3 (días 5 a 7) | 3 · Planes | `planes` | Escritura; es el contrato más grande; **incluye un día con escrituras de avances y prórrogas** (cuál de los tres días: por definir) |
| 1 (día 8) | 4 · Sistema y cuentas | `sistema`, `cuentas` (proxy a las Edge Functions, plan B-37) | Funciones con privilegio |
| Aparte, al final | `auth` | `auth` (cookie httpOnly, D-21) | Cambia el ingreso; ver P-02 |

Total: 2 + 2 + 3 + 1 = **8 días hábiles**. A qué días de la semana caen (por ejemplo, lunes a viernes y lunes a miércoles
siguientes) se define al fijar la fecha (P-24). **Cada grupo se enciende solo después del informe diario de §4.9 y de la
aprobación de Erika.**

Notas:
- **El grupo 1 no es solo lectura (hallazgo del validador, ronda 2).** La decisión de Erika lo llamó «solo lectura», pero
  sus contratos tienen escrituras (`frontend/src/datos/contratos/index.ts`): `catalogos.guardarEnte` (:134) y
  `guardarDependencia` (:136); `directorio.guardar` (:154); `historico.cargarVigencias`, la carga del Excel con
  `cargar_historico` (:161-164); `actividad.registrarNotificacion` (:211); `cruces.guardarTema` (:229) y `guardarRevision`
  (:231). Como el interruptor es **por propiedad del objeto `Datos`** (§4.1, `contratos/index.ts:374-386`), encender un
  contrato manda **también esas escrituras** al backend y su registro de auditoría pasaría por el backend desde el día 1.
  Dos caminos, **decisión por verificar con Erika (P-24)**: (A) las escrituras van en el grupo 1, que entonces deja de ser
  «solo lectura» y su criterio incluye comparar y ensayar esas escrituras (§4.5, §4.8) y vigilar la auditoría; o (B) se
  separan: la implementación de API delega esas escrituras a Supabase directo hasta otro grupo. Hasta que Erika decida, el
  plan **no** afirma que el grupo 1 sea solo lectura.
- **`auth` queda aparte y al final**, como ya decía el plan (P-02 de `PREGUNTAS_ABIERTAS.md`: «Al final»): no entra en
  los 8 días, porque cambia el ingreso (MFA, invitaciones, recuperación) y es lo más delicado.
- **`identidad`** es el segundo contrato de la lista (`frontend/src/datos/contratos/index.ts:376`) y la decisión del
  5-dic no lo nombra en ningún grupo. **Por verificar con Erika** en qué grupo va (P-24 de `PREGUNTAS_ABIERTAS.md`);
  mientras no se decida, no se enciende.
- **Las fechas no se fijan todavía.** Los 8 días hábiles ya no tienen que evitar la ventana de fin de año ni la pausa por
  vacaciones, que dejaron de regir (Erika, 7-dic-2026: «voy a trabajar todo el tiempo»); sí deben evitar festivos que quiten un día hábil. Fecha **por definir** con Erika (P-24).
- **Riesgo declarado por Erika:** unos días de uso real **no cubren todos los picos** de uso (con dos días por grupo se
  cubren más que con uno, pero no todos). Lo compensan: el apagado automático (§4.7), la vuelta atrás en segundos (§5),
  la sombra previa (§4.6), el informe diario (§4.9) y que la 2.x sigue independiente. Además, el grupo 4 (día 8) no tiene
  un día hábil de vigilancia posterior dentro de la ventana: **por verificar** quién vigila el día siguiente y el fin de
  semana (P-24).
- **Sin cambios respecto a antes:** Erika aprueba **antes de encender cada grupo**; la 2.x **nunca** se conecta al
  backend (sigue directo a Supabase hasta su retiro, F8, `docs/migracion/README.md:641`); y mientras el backend
  conviva, la base no recibe cambios que solo el backend entienda (§5).
- Los módulos del plan que no son contratos (p. ej. `archivo`, `analitica`, `notificaciones`, `docs/migracion/README.md:627-628`)
  van con el grupo del contrato que los usa; **por verificar** la correspondencia exacta al armar B-56 a B-59.

### 4.4 Cada grupo se enciende desde la configuración, sin publicar la 3.0 de nuevo
Hasta el 4-dic, este documento decía que cada conexión era una publicación nueva. **Ya no.** Con el interruptor de §4.7:
- **Una sola publicación previa** (B-50) lleva a la 3.0 el código de `datos/api/` y la lectura del interruptor, con **todos
  los módulos apagados**: la 3.0 queda exactamente como hoy. Esa publicación sí requiere aprobación de Erika y
  `node scripts/publicar-pages.mjs` (CLAUDE.md, «Forma de trabajar»), y cambia `publicar.yml` (observación V-08,
  `docs/backend/DISENO_BACKEND.md:368`; las variables hoy salen de `.github/workflows/publicar.yml:66-72`).
- **Encender o apagar un grupo** durante los 8 días de conexión es cambiar el interruptor en tiempo de ejecución, sin PR ni
  publicación. Cada encendido sigue necesitando la aprobación de Erika, dada en esa conversación.
- Antes de encender el primer grupo deben estar el backend desplegado y probado en el alojamiento de preproducción (B-42): propio mientras DATIC decide el definitivo (Erika, 8-dic-2026, P-15).

### 4.5 Comparación automática previa (paridad)
Antes de conectar cualquier grupo, un programa ejecuta **las mismas operaciones** por el backend y **directo a Supabase**,
en `control-entes-prueba` con datos ficticios, y compara **respuesta por respuesta**, hasta una tolerancia acordada (orden de filas, formato de fechas, campos calculados). La paridad ya figuraba en el plan
(etapa C de §6: «pruebas de contrato, permisos y paridad»); aquí se vuelve además condición de salida de la etapa E. No toca
producción. Qué se compara y con qué tolerancia (orden, fechas, campos calculados): **por definir** en el paso B-51.

### 4.6 Modo sombra de solo lectura en producción (semanas previas)
Durante las semanas previas a los 8 días de conexión (mientras se terminan otros módulos; **no suma días a esos 8**), el
backend recibe **una copia de las consultas de LECTURA reales** de los usuarios y compara su respuesta con la de Supabase,
**sin que el usuario lo note ni dependa del backend**.
- **Solo lecturas. Nunca escrituras en sombra** (una escritura en sombra duplicaría datos o cierres).
- **Cómo se implementa: por diseñar** (P-21). No existe nada de esto en el código hoy.
- **Riesgos de privacidad y de carga: por verificar.** Una copia de consultas reales lleva datos personales a otro
  sistema y a su registro (ver `docs/LEY_1581_README.md`), y la sombra duplica las lecturas sobre la base con unos 80
  usuarios (meta P-05). Qué se guarda de la comparación (idealmente solo huellas y diferencias, sin datos personales) y qué
  carga se tolera se deciden antes de encender la sombra (P-21).
- **Decisión de Erika (5-dic-2026): aprobada EN PRINCIPIO,** con estas condiciones: (a) va **después del bloque D** (backend ya probado en `control-entes-prueba`) y antes de los 8 días de conexión; (b) **solo lectura, nunca escrituras**; (c) el informe diario lee los registros del backend, y si alguna vez necesitara leer Supabase de producción, es solo lectura y bajo la regla de Supabase de CLAUDE.md (4-dic-2026); (d) **el día de encenderla, Claude le muestra el estado y ella lo confirma**; (e) **si ese día no lo confirma, se hace en su lugar una comparación más larga en `control-entes-prueba`** (§4.5). Es decir, la aprobación es de principio: el encendido sigue necesitando su confirmación ese día.
- **En qué etapa va:** después de D y dentro de E, antes de los 8 días. No contradice la regla de §2 ni el criterio de D: no cambia lo que ve el usuario ni se conecta con escrituras, y solo empieza con la confirmación de Erika del día (d).
- **Pasos previos que exige la sombra (cada uno con su «sí»):** (1) el **script 37 / rol `ce_app` ejecutado en producción**, que según CLAUDE.md requiere «sí» expreso de Erika aparte (B-53b del plan); (2) **revisión previa de la Ley 1581** solo por DATIC (parte técnica, seguridad de la información, y la política de tratamiento que la Alcaldía ya tiene; decisión de Erika del 10 y 11-dic-2026: ni Planeación ni Jurídica; DATIC pide concepto jurídico si lo considera necesario), porque el alojamiento de la sombra recibiría copia de consultas con datos reales antes de la conexión: **por verificar con ellos** si lo aceptan y bajo qué condiciones; (3) la confirmación de Erika del día de encenderla.
- **Si Erika no lo confirma el día de encenderla:** la sombra no se hace y su lugar lo ocupa una comparación más larga en `control-entes-prueba` (más días de datos ficticios y de operaciones, §4.5), según la condición (e).
- Necesita el backend leyendo producción, lo que hoy **no está permitido** (CLAUDE.md, «Backend»: «nunca contra producción»
  hasta la conexión final): requiere la confirmación de Erika del día de encenderla (aprobada en principio el 5-dic-2026), y el rol `ce_app` no existe todavía en producción (script 37
  sin ejecutar).

### 4.7 Interruptor en tiempo de ejecución y monitor con apagado
> **8-dic-2026 (B-50; validado y unido el mismo día, PR #143, main 3dc16f8; apagado porque `configuracion.json` no trae `backendUrl`):** P-22 implementada: el interruptor vive en la configuración del servidor del backend (`CE_GRUPOS_API`) y la 3.0 lo lee con `GET /api/v1/interruptor`; si no responde, todo apagado; un módulo que falla vuelve solo a Supabase. Detalle: `DISENO_BACKEND.md` §25. Lo de abajo es el texto del 5-dic.

- **Interruptor por módulo,** leído **al abrir la app** (o cada cierto tiempo) desde un lugar que no dependa de publicar. Es
  la opción que V-08 dejó pendiente («un archivo que no quede en caché, como el `config.js` de la 2.x, o `config` en la
  base», `docs/backend/DISENO_BACKEND.md:368`). Hoy la elección se fija al construir (`frontend/src/datos/index.ts:7-12`,
  `frontend/src/config/entorno.ts:29-34`). Dónde vive y quién puede cambiarlo: **por diseñar** (P-22). Observación: la
  tabla `config` ya existe y solo el administrador la actualiza (`docs/backend/INVENTARIO.md:23`); si el monitor debe
  apagar solo, necesita algo que pueda escribir: **por verificar**, sin cambios de base que solo el backend entienda (§5).
- **Quién puede encender (riesgo):** si el interruptor viviera en `config`, **cualquier administrador de la app** podría encender un módulo sin el informe diario ni el «sí» de Erika. Por eso el diseño de P-22 debe exigir que encender sea una acción reservada (por ejemplo, al Super administrador) y **registrada en la auditoría**, mientras que **apagar** sea siempre posible y rápido; cómo se logra: **por diseñar**. Además, la regla de proceso sigue siendo que ningún grupo se enciende sin el informe de §4.9 y la aprobación de Erika.
- **Caché del interruptor (riesgo):** si el valor se lee de un archivo, el service worker de la 3.0 (`frontend/vite.config.ts:55-62`, sin reglas de caché en tiempo de ejecución) podría servir una copia vieja, y una pestaña que ya leyó «encendido» podría seguir enviando al backend aunque se apague. Por eso el valor debe leerse sin caché y con un valor seguro «todo apagado» si no se puede leer; qué pasa con una pestaña abierta que pierde el acceso al interruptor: **por verificar** (P-22, B-55).
- **Monitor automático con apagado:** vigila errores, lentitud (referencia: menos de 2 s con 240 usuarios, P-05) y que
  `verificar_cadena_auditoria()` devuelva ok (función existente: `supabase/00_instalar_todo.sql:260`). Si un módulo supera el
  límite, **apaga solo ese módulo** y la 3.0 vuelve a Supabase directo. **Umbrales: por definir** (P-23). Por qué canal
  se avisa al responsable: también por definir.

### 4.8 Ensayo previo de los procesos poco frecuentes
Unos días de uso real pueden no incluir procesos que casi nadie ejecuta. Por eso se ensayan **antes**, con datos ficticios en
`control-entes-prueba`, comparando backend contra Supabase directo: carga del Excel del histórico
(`cargar_historico`, `frontend/src/datos/contratos/index.ts:162`), cortes de planes (**por verificar** a qué operaciones se
refiere exactamente; el contrato usa `fecha_corte` en el avance, `:324`), prórrogas (`:344`), importación de planes
(`:335`) y papelera y restauración (`:367-370`). Cada ensayo debe dejar `verificar_cadena_auditoria()` en ok.

### 4.9 Informe diario durante los 8 días (decisión de Erika, 5-dic-2026)
Durante los 8 días hábiles, **agentes revisan cada mañana los registros del día anterior** y entregan **un informe diario a
Erika antes de encender el siguiente grupo**. El informe cubre, como mínimo: errores, lentitud, `verificar_cadena_auditoria()`
en ok y las diferencias de la comparación (§4.5, y la sombra de §4.6 si sigue activa). Un grupo no se enciende sin ese
informe del día anterior y sin la aprobación de Erika. **Por definir (P-25):** quién (qué agentes) lo hace, de dónde leen
los registros, formato, y qué pasa con el primer día (no hay día anterior de uso real: se usa el de la comparación previa).
Los agentes que preparan el informe no marcan su propio trabajo como validado (regla NO ALUCINAR de CLAUDE.md): un informe
dice «por verificar» en lo que no pudo comprobar.

**De dónde leen los agentes:** el informe lee los registros **del backend y del monitor** (errores, tiempos, resultado de la comparación). Si necesitara además leer Supabase de producción (por ejemplo `verificar_cadena_auditoria()` o `eventos_sistema`), sería **solo lectura y bajo la regla de Supabase de CLAUDE.md del 4-dic-2026** («Seguridad»), mostrando antes qué se lee y por qué; nunca escrituras. Esa lectura es la tensión con «Nada se ejecuta contra Supabase desde los agentes» (§1) y por eso §1 remite a esa regla. Cuál de las dos fuentes se usa queda en P-25.

## 5. Plan de vuelta atrás

| Qué falló | Cómo se vuelve | Tiempo |
|---|---|---|
| Un módulo conectado por API falla (o el monitor lo apaga solo) | **Apagar ese módulo en el interruptor de tiempo de ejecución (§4.7), sin publicar:** la 3.0 vuelve a `datos/supabase/` la próxima vez que lee el interruptor. *Antes del 5-dic-2026* la vuelta era quitarlo de la variable de entorno y publicar de nuevo; eso solo sigue valiendo si el interruptor mismo no responde. **Por verificar:** cuánto tarda en notar el cambio una pestaña ya abierta (depende de cada cuánto se lea el interruptor, P-22) | Segundos (por verificar: ensayarlo, B-55) |
| Todos los módulos fallan o el backend se cae entero | Apagar todos los módulos en el interruptor; el monitor lo hace solo si cae el backend. La 2.x nunca dependió del backend | Segundos (por verificar) |
| El interruptor mismo no responde o la 3.0 con el código de `datos/api/` falla | Interruptor leído con valor de seguridad «todo apagado» si no se puede leer (**por diseñar**, P-22); si aun así falla, lista vacía y publicar | Una publicación |
| Publicación nueva con errores | Volver al estado de la etiqueta anterior (existe el precedente `v3.0-piloto`, `docs/migracion/README.md:754`) **con un PR de reversión a `main`** y publicar: `scripts/publicar-pages.mjs` solo publica `origin/main` (`scripts/publicar-pages.mjs:24-30`, `:56`), no una etiqueta | Un PR + CI + una publicación |
| Script 37 con problema | El rol no tiene permisos; se puede eliminar con un script nuevo sin afectar las apps (lo ejecuta Erika) | Minutos |
| Auditoría con `ok = false` tras una prueba en `control-entes-prueba` | Detener; restaurar la copia del proyecto de prueba (procedimiento probado, CLAUDE.md bloqueo 4) | Horas |

Condición para que la vuelta atrás sea posible: **mientras el backend conviva, la base no recibe cambios que solo el
backend entienda** (nada de quitar políticas, columnas o funciones). Lo que se quite, se quita al final (F7-F8,
`docs/migracion/README.md:635-642`).

## 6. Criterios de salida por etapa

| Etapa | Qué se logra | Sale cuando (evidencia) |
|---|---|---|
| **A · Esqueleto sin base** | `backend/` con FastAPI, salud, errores, registro, matriz de permisos vacía que niega todo | Pruebas unitarias en verde en el equipo y en Actions; contenedor construido en Actions; `npm test` de la raíz y `npm run verificar` de `frontend/` sin cambios |
| **B · Base local** | Conexión como `ce_app` con usuario por transacción; módulos `identidad` y `auditoria` | Script 37 probado en PostgreSQL local (con el 36 de la corrección O6 ya instalado); matriz endpoint × rol en verde; misma matriz RLS que `tests/rls.test.mjs` a través del backend; auditoría con usuario real y `ok = true` |
| **C · Módulos** | Endpoints de la §11 de DISENO con paridad | Por módulo: pruebas de contrato, permisos y paridad en verde; 0 rutas sin regla; carga de 80, 150 y 240 usuarios con datos ficticios dentro de las metas acordadas (P-05) |
| **D · Prueba real** | Backend en `control-entes-prueba` + preproducción del alojamiento | Erika ejecutó el 37 en `control-entes-prueba`; ingreso real con `aal2`; carga real; la 2.x y la 3.0 de producción sin cambios (lo que ve el usuario no cambia; la sombra de solo lectura de §4.6, aprobada en principio por Erika el 5-dic-2026, empieza **después** de D y con su confirmación ese día) |
| **E · Conexión en semana y media (8 días hábiles), por cuatro grupos** | La 3.0 de producción usa el backend en cuatro grupos durante 8 días hábiles (§4.3): grupo 1 lectura (con escrituras por decidir, P-24) 2 días, grupo 2 requerimientos 2 días, grupo 3 planes 3 días (incluye un día con escrituras de avances y prórrogas), grupo 4 sistema y cuentas 1 día; `auth` aparte, al final | **Todo esto, con evidencia:** (1) comparación automática previa (§4.5) en verde en `control-entes-prueba`; (2) modo sombra de lectura (§4.6) en verde durante las semanas previas, con sus riesgos de privacidad y carga resueltos, **o, si el día de encenderla Erika no lo confirma, una comparación más larga en `control-entes-prueba` en su lugar (decisión de Erika del 5-dic-2026, P-21)**; (3) ensayos previos de los procesos poco frecuentes (§4.8) hechos; (4) interruptor y monitor con apagado (§4.7) probados, y vuelta atrás ensayada (apagar un módulo y volver a Supabase directo, sin publicar); (5) **los días hábiles de uso real de cada grupo sin errores, con el monitor vigilando** (2, 2, 3 y 1 días); (6) **informe diario de los agentes entregado a Erika antes de encender el siguiente grupo** (§4.9); (7) aprobación de Erika **antes de encender cada grupo** |
| **F · Cierre** (F7 del plan) | Data API pública desactivada, claves rotadas | Solo cuando la 2.x esté retirada **y** `mantener-activo` deje de depender de la Data API (`scripts/mantener-activo.mjs:19`) |
