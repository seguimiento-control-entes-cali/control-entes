# Convivencia sin riesgo · Construir el backend sin tocar lo que corre

> **Qué es:** cómo se construye y prueba el backend sin afectar la 2.6.2 (raíz) ni la 3.0 (`/v3/`), que hoy están en
> producción conectadas directo a Supabase; qué cambios de base hacen falta; cómo se conecta después la 3.0, módulo por
> módulo; cómo se vuelve atrás; y los criterios de salida de cada etapa.
> **Fecha:** 1-dic-2026 · **Autor:** agente arquitecto (Claude). Fuentes con `archivo:línea`; lo no comprobado dice
> **«por verificar»**. Sin código ni SQL.

## 1. Reglas fijas

| Regla | Fuente |
|---|---|
| Lo publicado no se rompe; primero se agrega, al final se quita | `docs/HOJA_DE_RUTA_README.md:18-20` |
| Todo cambio de base es un script numerado nuevo, idempotente, con verificación; lo ejecuta Erika, primero en `control-entes-prueba` | `docs/HOJA_DE_RUTA_README.md:22-25` |
| Nada se ejecuta contra Supabase desde los agentes | `docs/PLAN_EJECUCION_HOJA_DE_RUTA.md:19-20` |
| Criterio de salida de cada paso: auditoría `ok = true`, `tests/rls.test.mjs` en verde, 2.x y 3.0 funcionan | `docs/HOJA_DE_RUTA_README.md:26-27` |
| Sin cambios en producción del 19-dic-2026 al 6-ene-2027 | `docs/migracion/README.md:469-470` |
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
   - **Producción:** el backend **no** se conecta a producción hasta la etapa D y con aprobación expresa.
3. **CI aparte:** un flujo nuevo de GitHub Actions para `backend/` (pruebas, tipos, formato, construcción del contenedor).
   Los flujos actuales (`.github/workflows/frontend.yml`, `pruebas.yml`, `publicar.yml`) no se tocan. Docker no está en el
   equipo; el contenedor se construye y prueba en Actions (dato del coordinador).
4. **El backend no se publica** en GitHub Pages ni cambia `scripts/publicar-pages.mjs`: es un servicio aparte cuyo
   alojamiento decide DATIC (D-19, `docs/migracion/README.md:135`).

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

## 4. Cómo se conecta luego la 3.0, módulo por módulo

### 4.1 Lo que el código ya permite (verificado)
- `crearDatos` arma el objeto completo desde `datosSupabase(...)` (`frontend/src/datos/index.ts:11`).
- `Datos` es un objeto con **un repositorio independiente por módulo** (`frontend/src/datos/contratos/index.ts:374-386`).
- Por eso basta reemplazar **una propiedad** del objeto: `catalogos` por la implementación de API y el resto sigue en
  Supabase. El plan lo prevé así (`docs/migracion/README.md:277`, `:392-394`; ADR 0003 «se agrega `datos/api/` con los
  mismos contratos», `docs/migracion/adr/0003-capa-de-datos-delgada.md:22`).
- Las pantallas no importan `supabase-js` (regla de lint, ADR 0003 `:17-19`), así que el cambio no toca pantallas.

### 4.2 Lo que falta en el frontend (para la etapa D; no se hace ahora)
1. Carpeta `frontend/src/datos/api/` con un cliente HTTP y una implementación por contrato.
2. Una variable de entorno nueva, por ejemplo la dirección del backend y la lista de módulos que van por API. Hoy
   `config/entorno.ts` solo conoce `VITE_VARIANTE`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` y `VITE_REMITENTE`
   (`frontend/src/config/entorno.ts:29-34`). Con la lista vacía la 3.0 queda exactamente como hoy.
3. En convivencia, la implementación de API **pide el token a la sesión de `supabase-js`** (que sigue haciendo el ingreso,
   `frontend/src/datos/supabase/index.ts:167`) y lo manda al backend. Así no se cambia el ingreso hasta el final.

### 4.3 Orden sugerido de conexión
Primero lo de **solo lectura y bajo riesgo**, después escrituras, al final lo de cuentas y archivos:
1. `catalogos` (lecturas), `auditoria` (eventos y verificación).
2. `directorio`, `historico` (lectura), `actividad`, `cruces`.
3. `requerimientos` (incluye archivo y cierre), `planes` por partes (lectura → escrituras → documentos → importación).
4. `sistema` y `cuentas` (proxy a Edge Functions).
5. `auth` (cookie httpOnly, D-21) — último, porque cambia el ingreso.

La 2.x **no** se conecta al backend: sigue directo a Supabase hasta su retiro (F8, `docs/migracion/README.md:616`).

### 4.4 Cada conexión es una publicación nueva de la 3.0
Requiere aprobación de Erika, la publicación con `node scripts/publicar-pages.mjs` (CLAUDE.md, «Forma de trabajar») y,
antes, el backend desplegado y probado en el alojamiento que defina DATIC.

## 5. Plan de vuelta atrás

| Qué falló | Cómo se vuelve | Tiempo |
|---|---|---|
| Un módulo conectado por API falla | Quitar ese módulo de la lista de la variable de entorno y volver a publicar la 3.0: vuelve a `datos/supabase/` | Una publicación |
| El backend se cae entero | Lista vacía y publicar; la 2.x nunca dependió del backend | Una publicación |
| Publicación nueva con errores | Volver al estado de la etiqueta anterior (existe el precedente `v3.0-piloto`, `docs/migracion/README.md:729`) **con un PR de reversión a `main`** y publicar: `scripts/publicar-pages.mjs` solo publica `origin/main` (`scripts/publicar-pages.mjs:24-30`, `:56`), no una etiqueta | Un PR + CI + una publicación |
| Script 37 con problema | El rol no tiene permisos; se puede eliminar con un script nuevo sin afectar las apps (lo ejecuta Erika) | Minutos |
| Auditoría con `ok = false` tras una prueba en `control-entes-prueba` | Detener; restaurar la copia del proyecto de prueba (procedimiento probado, CLAUDE.md bloqueo 4) | Horas |

Condición para que la vuelta atrás sea posible: **mientras el backend conviva, la base no recibe cambios que solo el
backend entienda** (nada de quitar políticas, columnas o funciones). Lo que se quite, se quita al final (F7-F8,
`docs/migracion/README.md:610-617`).

## 6. Criterios de salida por etapa

| Etapa | Qué se logra | Sale cuando (evidencia) |
|---|---|---|
| **A · Esqueleto sin base** | `backend/` con FastAPI, salud, errores, registro, matriz de permisos vacía que niega todo | Pruebas unitarias en verde en el equipo y en Actions; contenedor construido en Actions; `npm test` de la raíz y `npm run verificar` de `frontend/` sin cambios |
| **B · Base local** | Conexión como `ce_app` con usuario por transacción; módulos `identidad` y `auditoria` | Script 37 probado en PostgreSQL local (con el 36 de la corrección O6 ya instalado); matriz endpoint × rol en verde; misma matriz RLS que `tests/rls.test.mjs` a través del backend; auditoría con usuario real y `ok = true` |
| **C · Módulos** | Endpoints de la §11 de DISENO con paridad | Por módulo: pruebas de contrato, permisos y paridad en verde; 0 rutas sin regla; carga de 80 usuarios con datos ficticios dentro de las metas acordadas (P-05) |
| **D · Prueba real** | Backend en `control-entes-prueba` + preproducción del alojamiento | Erika ejecutó el 37 en `control-entes-prueba`; ingreso real con `aal2`; carga real; la 2.x y la 3.0 de producción sin cambios |
| **E · Conexión por módulos** | La 3.0 de producción usa el backend módulo a módulo | Una semana sin errores por módulo; vuelta atrás ensayada; aprobación de Erika en cada paso |
| **F · Cierre** (F7 del plan) | Data API pública desactivada, claves rotadas | Solo cuando la 2.x esté retirada **y** `mantener-activo` deje de depender de la Data API (`scripts/mantener-activo.mjs:19`) |
