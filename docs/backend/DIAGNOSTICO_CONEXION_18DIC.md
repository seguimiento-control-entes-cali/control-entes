# Diagnóstico · Conexión de la 3.0 al backend (18-dic-2026)

> Diagnóstico de **solo lectura**, hecho por un agente arquitecto sobre `origin/main` **9243dfd** (18-dic-2026). No se
> tocó Supabase, Render, secretos ni código. Cada afirmación lleva su fuente leída en esta tarea; lo que no se pudo
> comprobar en el repositorio dice «por verificar». **Validado con correcciones por otro agente el 18-dic-2026**
> (ver «Validación» al final).

## Resumen en cinco líneas

1. La capa `frontend/src/datos/api/` **ya existe** (B-50): cliente HTTP, los 10 contratos conectables, interruptor leído
   en tiempo de ejecución y vuelta automática a Supabase. Está **apagada** porque `configuracion.json` no trae `backendUrl`.
2. Los 10 contratos de los 4 grupos tienen implementación por API y prueba; `auth` e `identidad` nunca van al backend.
3. El servidor de Render es de **prueba**: valida tokens con el JWKS y el emisor de `control-entes-prueba` y lee esa base.
   Un token de producción sería rechazado (401) y la 3.0 volvería sola a Supabase: no se dañan datos, pero no sirve.
4. **Para producción hace falta un backend de producción aparte** (otro servicio, no el de prueba): script 37 en
   producción, `CE_BD_URL` de producción, `CE_ENTORNO=produccion`, y decisiones P-23/P-24/P-25, Ley 1581 y P-15.
5. Lo que puede hacerse ya, sin tocar producción: el **ensayo completo** con una 3.0 construida contra
   `control-entes-prueba` y el Render de prueba, con cuentas ficticias (B-52 y B-55 con servidor real).

---

## 1. ¿Qué hay hoy en la 3.0?

### 1.1 `frontend/src/datos/api/` existe y está completa para los cuatro grupos

| Archivo | Qué hace | Fuente |
|---|---|---|
| `datos/api/cliente.ts` | Cliente HTTP a `<backendUrl>/api/v1`. Envía `Authorization: Bearer <token>`, `cache: 'no-store'`, `credentials: 'omit'`. Clasifica errores: 401, ruta inexistente, 413, 422 de contrato y 503 del propio backend son `FalloBackend` «seguro de repetir»; 403/404/409/422 de negocio son `ErrorDatos` (se muestran igual que hoy). Tiempo máximo 15 s lectura / 120 s escritura | `cliente.ts:74-75`, `:100-118`, `:125`, `:131-134`, `:149-157` |
| `datos/api/index.ts` | Una ruta del backend por método de los 10 contratos; lista de escrituras por módulo (`ESCRITURAS`) | `index.ts:28`, `:34-61`, `:104-464` |
| `datos/api/interruptor.ts` | Lee `GET /api/v1/interruptor` sin sesión ni caché; cada 60 s; espera 3 s; si falla, **todo apagado**; un módulo que falla queda apagado 5 min en esa pestaña | `interruptor.ts:9-10` (tipos), `:28-33` (grupos), `:37-39`, `:45-55`, `:87-106`, `:109-127` |
| `datos/api/combinar.ts` | Por cada llamada: módulo apagado → Supabase igual que hoy; encendido → backend; `FalloBackend` seguro → se repite en Supabase; escritura sin respuesta → **no** se repite («no se pudo confirmar»); registra la vuelta en Configuración → Salud por Supabase directo (`registrar_error_app`), una vez por módulo cada 5 min | `combinar.ts:31-73`, `:79-98` |
| `datos/index.ts` | Sin `backendUrl` devuelve **exactamente** el objeto de Supabase; con ella arma API + interruptor + avisador. El token es el de la sesión de supabase-js | `datos/index.ts:22-28`; `datos/supabase/index.ts:61-64` (`tokenDeAcceso`) |

### 1.2 De dónde sale la dirección del backend y qué valor tiene hoy

- La 3.0 la toma de `VITE_BACKEND_URL` al construir (`frontend/src/main.tsx:32`), validada por `leerBackendUrl`: solo
  `https://…` o `http://localhost|127.0.0.1`; un valor malo deja el backend desactivado, no detiene la app
  (`frontend/src/config/entorno.ts:32-38`, `:60`, `:71`). La demo nunca usa backend (`entorno.ts:58-59`).
- En la publicación, `publicar.yml` la arma desde `configuracion.json` → `backendUrl`; vacía = desactivado; si no empieza
  por `https://`, no publica (`.github/workflows/publicar.yml:77-84`). La app de prueba `/prueba/` la borra
  (`publicar.yml:97`).
- **Valor hoy en producción: vacío.** `configuracion.json` solo trae `supabaseUrl` (producción `xnerfqmjgunqddpwpoep`),
  `supabaseAnonKey` y `remitente`, sin `backendUrl` (`configuracion.json:1-5`). Lo confirma `PLAN_CONSTRUCCION.md:311`.
  Consecuencia: la 3.0 publicada **no** llama al backend ni lee el interruptor.
- CSP: `main` no tiene CSP (ninguna coincidencia de `connect-src` en `frontend/`, `scripts/`, `.github/`). La rama
  `fix/seguridad-app-10dic` (PR #168, **no unida**, 320f145) ya agrega `backendUrl` a `connect-src`
  (`frontend/pruebas/csp.test.ts:25-34` de esa rama). Si se une antes de conectar, no bloquea al backend.

## 2. Contratos de la 3.0 frente al backend

Contratos: `frontend/src/datos/contratos/index.ts:382-394`. Grupos: `interruptor.ts:28-33` (= CONVIVENCIA §4.3).
Prueba común del frontend: `frontend/pruebas/datos-api-interruptor.test.ts` (25 casos en 3 bloques `describe`); el caso de `:292` comprueba que
**todos los métodos de los 10 módulos** tienen implementación y que su ruta existe en `backend/openapi.json`. Paridad
B-51: 1.520 comparaciones, 0 diferencias sin explicar, 0 abiertas (`docs/backend/B51_PARIDAD.md:13-20`, `:105-107`).

| Grupo | Contrato | ¿API? | Rutas del backend (`datos/api/index.ts`) | Pruebas | Qué falta |
|---|---|---|---|---|---|
| — | `auth` | No, a propósito | — (supabase-js) | `datos-api-interruptor.test.ts:150` | B-59b, al final (cookie httpOnly) |
| — | `identidad` | No, a propósito | — | `:150` | Decidir grupo (P-24 (2)); hoy nunca va al backend (`interruptor.ts:10`) |
| 1 | `catalogos` | Sí (8 métodos) | `/catalogos/entes`, `/catalogos/dependencias`, `/catalogos/configuracion`, `/catalogos/dependencias/{id}/plantilla`, `/catalogos/plantillas` (`:106-155`) | `:194`, `:240`; `backend/tests/contrato/test_contratos_catalogos_directorio.py` | Plantilla de oficio usa Storage: requiere `CE_ALMACEN_MODO=supabase` en el servidor (valor en Render: por verificar) |
| 1 | `directorio` | Sí | `/directorio/organismos`, `/directorio/responsables` (`:156-172`) | ídem + `test_contratos_enmascarado.py` | Celular oculto: la API rechaza guardar un número oculto (`:84-90`) |
| 1 | `historico` | Sí | `GET /historico/radicados`, `POST /historico/cargas` (`:173-184`) | `test_contratos_actividad_cruces_historico.py` | La 3.0 pide la lista **completa** (`:174`, contrato `:160`); las partes `vigencia/desde/limite` del PR #228 (`backend/.../historico/api/rutas.py:191-215`) no las usa la 3.0: todas sus pantallas necesitan todas las vigencias; en su lugar pide la lista con `ETag` y no la vuelve a bajar si no cambió (`RENDIMIENTO_X100.md` §6) |
| 1 | `auditoria` | Sí | `/auditoria/eventos`, `POST /auditoria/verificar` (`:185-188`) | contrato y paridad | — |
| 1 | `actividad` | Sí | `/actividad/perfiles`, `/accesos`, `/notificaciones`, `/informes` (`:189-215`) | contrato | — |
| 1 | `cruces` | Sí | `/cruces/temas`, `/cruces/revisiones` (`:216-225`) | contrato | — |
| 2 | `requerimientos` | Sí | `/requerimientos`, `/{id}/cierre`, `/{id}/escalamientos`, `/soportes/enlace` (`:226-254`) | `test_contratos_requerimientos.py` | Storage real (cierre con PDF) solo probado en paridad con disco local (`B51_PARIDAD.md:123-131`): ensayo real pendiente |
| 3 | `planes` | Sí (24 métodos) | `/planes/...` (datos, CRUD por tipo `:95-102`, avances, revisión, importaciones, documentos, prórrogas, inventario, envío/revisión de formulación, SIA, plan firmado, papelera) (`:316-462`) | `test_contratos_planes*.py` (4 archivos), `:702`, `:728` | B-52 (ensayo de importación, prórrogas, papelera) |
| 4 | `sistema` | Sí | `/sistema/configuracion`, `/errores`, `/resumen/prueba`, `/avisos/vista-previa`, `/respaldos`, `/eventos`, `/cargas` (`:277-315`) | `test_contratos_sistema_cuentas.py`, `:573` | Requiere `CE_FUNCIONES_MODO=supabase` (valor en Render: por verificar); Edge Functions solo probadas con dobles (`B51_PARIDAD.md:126-128`) |
| 4 | `cuentas` | Sí | `/cuentas`, `/cuentas/acciones`, `/{id}/clave-temporal`, `PATCH /cuentas/{id}` (`:255-276`) | ídem | Ídem; ensayo real con `gestion-cuentas` |

Lo que **ninguna** prueba cubre todavía (`B51_PARIDAD.md:123-135`): tokens reales (ingreso, MFA, vencimiento,
renovación), Edge Functions reales, Storage S3, red/CORS/pooler y pantallas. Eso es exactamente el ensayo de §5 (a).

## 3. Preguntas P-21 a P-25 y tareas abiertas del bloque E

### 3.1 Preguntas (`docs/backend/PREGUNTAS_ABIERTAS.md`)

| N.º | Estado según el repositorio | Fuente |
|---|---|---|
| P-21 sombra en producción | Aprobada en principio; **forma sin diseñar**; necesita 37 en producción y revisión Ley 1581. Alternativa (e): comparación más larga en prueba | `PREGUNTAS_ABIERTAS.md:29` |
| P-22 interruptor | **Resuelta e implementada** (`CE_GRUPOS_API` + `GET /api/v1/interruptor`; B-50 unido). El texto de la fila aún dice «sin validar ni unir» (desactualizado) | `:30`; `PLAN_CONSTRUCCION.md:311`; `backend/src/control_entes/main.py:157-170`; `core/config.py:69-78` |
| P-23 umbrales del monitor | Valores **propuestos**, sin decidir; quién recibe el aviso y por qué canal, sin decidir | `:31` |
| P-24 calendario | **Abierta**: fechas, grupo de `identidad`, vigilancia del día siguiente al 8, cuál día de planes lleva avances/prórrogas, y si las escrituras del grupo 1 van (A) o se separan (B). El código ya admite ambas: `completo` (A) o `solo_lectura` (B) por grupo (`interruptor.ts:24-26`; `combinar.ts:49-50`) | `:32` |
| P-25 informe diario | **Abierta**: quién, de dónde lee, formato | `:33` |
| P-26 (relacionada) | (1), (2), (5) respondidas para prueba. `CE_AUTH_MODO=jwks` ya está puesto en el Render de prueba desde el 18-dic-2026 (con «sí» de Erika; comprobación del coordinador, ver §4); falta la prueba positiva con una sesión real de `control-entes-prueba` | `:34` |

### 3.2 Tareas B-5x (`docs/backend/PLAN_CONSTRUCCION.md:309-324`)

| Paso | Estado | Qué falta |
|---|---|---|
| B-50 | `[x]` | Nada en código; falta poner `backendUrl` cuando haya backend de producción |
| B-51 | `[x]` | Corrió sobre bases gemelas en Actions, no contra `control-entes-prueba` |
| B-52 | `[ ]` | Ensayo de procesos poco frecuentes en `control-entes-prueba` |
| B-53 | `[~]` | Ensayo con servidor real; umbrales P-23 |
| B-53b | `[E]` | Script 37 en producción («sí» expreso) + decisión pg_net con DATIC (`docs/backend/VALIDACION_SCRIPT_37.md:11`, `:21`, §4) |
| B-54 | `[ ]` | Sombra (o su alternativa) |
| B-55 | `[~]` | Vuelta atrás con servidor real y medir cuánto tarda una pestaña abierta |
| B-55b | `[ ]` | Informe diario (P-25) |
| B-56 a B-59 | `[E]` | Encendido de cada grupo con «sí» de Erika |
| B-59b | `[ ]` | `auth` al final |
| B-42 | `[~]` | Preproducción en Render (prueba); definitivo con DATIC (`PLAN_CONSTRUCCION.md:294`) |

Textos desactualizados encontrados (para corregir en un PR de documentos): `PLAN_CONSTRUCCION.md:304-306` dice «nada de
esto existe en el código hoy»; `CONVIVENCIA_SIN_RIESGO.md:71-79` (§4.2, «no se hace ahora») y `:167` (§4.7, «sin validar
ni unir»); `PREGUNTAS_ABIERTAS.md:30` (P-22 «sin validar ni unir»); `CONVIVENCIA_SIN_RIESGO.md` §4.6 y
`PREGUNTAS_ABIERTAS.md:29` nombran a **Planeación** para Ley 1581, que ya no va (decisión de Erika del 10-dic, en CLAUDE.md;
`docs/datic/ley1581/LEEME.md:3-6` ya dice «solo DATIC»).

## 4. CORS, sesión y qué pasaría hoy con la 3.0 de producción

- **CORS.** El backend acepta solo los orígenes de `CE_ORIGENES_PERMITIDOS`, sin comodines, sin credenciales, métodos
  GET/POST/PUT/PATCH/DELETE y cabeceras `Authorization`, `Content-Type` y la del id de petición
  (`backend/src/control_entes/main.py:300-307`; `core/config.py:385-400`). `http://localhost`/`127.0.0.1` con puerto se
  admite **solo fuera de producción** (`config.py:96`, `:394`). Que el Render de prueba tenga
  `https://seguimiento-control-entes-cali.github.io`: así lo anota CLAUDE.md (8-dic), **no está en el repositorio: por
  verificar en el panel**. Un ensayo con la 3.0 local exige agregar el origen local a esa variable.
- **Token.** La 3.0 envía el token de acceso de la sesión de supabase-js en cada pedido (`datos/index.ts:25`;
  `datos/supabase/index.ts:61-64`; `cliente.ts:131-134`). Sin sesión no pregunta al backend (`cliente.ts:132-133`).
- **A quién cree el backend en modo `jwks`.** Emisor por defecto = `<CE_SUPABASE_URL>/auth/v1` y JWKS =
  `<CE_SUPABASE_URL>/auth/v1/.well-known/jwks.json` (`core/auth_config.py:86-99`). Rechaza un `kid` que no esté en ese JWKS
  (`core/supabase_auth.py:312-322`) y un `iss` distinto (`:336-337`). Solo ES256/RS256 (`auth_config.py:25`). Con
  `CE_SUPABASE_URL` = `control-entes-prueba` (CLAUDE.md, 8-dic; «por verificar» en el panel), **solo acepta tokens de
  prueba**. **Comprobación del coordinador (18-dic-2026):** `CE_AUTH_MODO=jwks` está puesto en el Render de prueba desde
  el 18-dic-2026 (lo puso Erika con su «sí»); sin token → 401, token basura → 401, firma falsa ES256 con `kid`
  inexistente → 401. Falta la prueba **positiva** con una sesión real de `control-entes-prueba` (dentro del ensayo a3).
- **Estado del Render de prueba hoy (comprobación del coordinador del 18-dic-2026, repetida por el validador con una
  lectura pública el mismo día):** `/salud` responde `commit` `9243dfda8491eb9a06740c89cf5f422879f388e2`, igual a
  `origin/main`; `/api/v1/interruptor` responde `{"grupos":{}}` (todo apagado). El paso a2 está cumplido para hoy y
  se repite antes de cada ensayo.
- **Consecuencia si hoy se encendiera un grupo para la 3.0 de producción** (es decir, si se publicara `backendUrl` =
  Render de prueba y se pusiera `CE_GRUPOS_API`):
  1. Cada pedido del grupo llevaría un token de **producción** → el backend lo rechaza (otra clave `kid` y otro `iss`) →
     401 (`supabase_auth.py:7`, `:322`, `:337`). El `iss` distinto es seguro (en prueba es
     `https://znyodmfsuqegjhaknggt.supabase.co/auth/v1`, `PREGUNTAS_ABIERTAS.md:34`; el emisor por defecto sale de
     `CE_SUPABASE_URL`, `auth_config.py:92`); que el `kid` también sea distinto es lo esperable (cada proyecto publica
     su propia clave, `PREGUNTAS_ABIERTAS.md:34`), pero está **por verificar**: basta el `iss` para el rechazo.
  2. La 3.0 trata el 401 como fallo seguro de repetir (`cliente.ts:109-110`): repite en Supabase, apaga el módulo 5 min
     en esa pestaña y **escribe un evento «el módulo volvió a Supabase» en `eventos_sistema` de producción**, uno por
     módulo cada 5 min por pestaña (`combinar.ts:49-66`, `:79-98`); la base además corta en 20 eventos por usuario
     por hora (`supabase/17_respaldos_y_monitoreo.sql:48-58`). Los usuarios verían sus datos correctos, con más
     espera y ruido en «Salud del sistema».
  3. Nunca verían datos de la base de prueba: el token se rechaza antes de tocar la base. Aunque se aceptara, el usuario
     de producción no existe en la base de prueba.
  4. Si Render tarda o cae, cada lectura del interruptor espera hasta 3 s cada 60 s (`interruptor.ts:37-38`, `:109-117`).
  5. El interruptor es **uno por servidor** (`main.py:157-170`): si la 3.0 de producción y un ensayo apuntaran al mismo
     Render, encender un grupo para el ensayo lo encendería también para producción. **Regla propuesta:** el servidor de
     prueba nunca se escribe en `configuracion.json`; producción tendrá su propio servicio.
  6. La 2.x no entra en esto: está retirada y redirige a `/v3/` (`src/index.html:5-23`) y su código (`src/js/`) no
     tiene ninguna llamada al backend. **La 2.x nunca se conecta al backend.**
  En resumen: hoy **no hay daño posible** porque `configuracion.json` no trae `backendUrl`; pero conectar producción al
  Render de prueba no funcionaría y solo generaría ruido. Hace falta un backend de producción.

## 5. Orden propuesto para llegar a encender el grupo 1 en producción

### (a) Puede hacerse ya, sin tocar producción

| # | Tarea | Archivos | Riesgo | Prueba de salida |
|---|---|---|---|---|
| a1 | PR de documentos: corregir los textos desactualizados de §3.2 (B-50 hecho, P-22 resuelta, Ley 1581 solo DATIC) | `PLAN_CONSTRUCCION.md`, `CONVIVENCIA_SIN_RIESGO.md`, `PREGUNTAS_ABIERTAS.md` | Nulo | Validador con grep de cada cita |
| a2 | Confirmar que Render corre `main` (`/salud` muestra el commit, `core/config.py:116-120`; AD-62) antes de cada ensayo. **Hoy cumplido** (9243dfd, §4) | — (lectura de `/salud`) | Nulo | `commit` de `/salud` = SHA de `main` |
| a3 | **Guía y script del ensayo completo**: construir la 3.0 `institucional` con `VITE_SUPABASE_URL`/clave publicable de **prueba** y `VITE_BACKEND_URL` = Render de prueba, servirla en `http://127.0.0.1:<puerto>` (nunca publicarla); lista de casos por grupo y rol con las cuentas ficticias de prueba | nuevo `docs/backend/GUIA_ENSAYO_CONEXION.md` y, si hace falta, un script en `scripts/` (no toca `publicar.yml`) | Bajo: es local; la guarda de `publicar.yml` no se toca | Revisión de otro agente; el build falla si la URL no es de prueba (agregar comprobación: que `VITE_SUPABASE_URL` no contenga `xnerfqmjgunqddpwpoep`) |
| a4 | Histórico: lectura condicional (`ETag`/304) en el backend y en `datos/api` en vez de las partes por vigencia (`RENDIMIENTO_X100.md` §6; hecho: PR #242 validado y unido; medido en Render el 20-dic-2026, `PRUEBA_CARGA_B44.md` §12.1) | `frontend/src/datos/api/index.ts`, contrato | Medio (paridad) | B-51 en verde + caso nuevo |
| a5 | B-52 y B-55 con servidor real, dentro del ensayo a3 | registros en `docs/backend/` | Bajo (base de prueba, datos ficticios) | `verificar_cadena_auditoria()` ok; apagar un grupo en Render y medir cuándo vuelve la pestaña |

Pasos de a3 que necesitan a Erika (son de prueba, no de producción; los hace ella en el panel y, como encienden la
conexión de una 3.0 con el backend aunque sea de prueba y local, se le pide su «sí» ese día): agregar el origen local a
`CE_ORIGENES_PERMITIDOS` y poner `CE_GRUPOS_API=lectura:solo_lectura` (luego `completo`) en el Render de prueba; confirmar
`CE_ALMACEN_MODO`/`CE_FUNCIONES_MODO` y `CE_MONITOR_MODO` ahí (por verificar). Ingreso con cuenta ficticia y MFA real
cubre lo que B-51 no cubre (tokens reales).

### (b) Exige un «sí» expreso de Erika

| # | Tarea | Archivos / lugar | Riesgo | Prueba de salida |
|---|---|---|---|---|
| b1 | Decisiones P-23 (umbrales y canal de aviso), P-24 (fechas, A o B para el grupo 1, `identidad`) y P-25 (informe) | `PREGUNTAS_ABIERTAS.md`, `B53_MONITOR_Y_APAGADO.md` | Nulo (decisión) | Anotado en el repositorio |
| b2 | Script 37 (rol `ce_app`) en **producción**, con lectura previa igual a la de prueba, **después** de decidir con DATIC el riesgo pg_net | `supabase/37_*.sql` (sin cambios), registro en `docs/backend/` | Medio: rol nuevo; nadie entra sin contraseña | 16/16 true como en prueba; auditoría íntegra |
| b3 | Contraseña de `ce_app` en producción (la fija Erika) y **servicio de Render de producción aparte**: `CE_ENTORNO=produccion`, `CE_SUPABASE_URL` y clave publicable de producción, `CE_BD_URL` de producción (secreto), `CE_AUTH_MODO=jwks`, `CE_ORIGENES_PERMITIDOS` solo github.io, `CE_ALMACEN_MODO`/`CE_FUNCIONES_MODO`, monitor, `CE_GRUPOS_API` **vacío** | Panel de Render; `docs/backend/INSTALACION_SERVIDOR.md` | Alto si se mezcla con prueba; mitigado con servicio aparte y grupos vacíos | `/salud/lista` base ok; `/api/v1/interruptor` = `{"grupos":{}}`; sin token 401 |
| b4 | Publicar la 3.0 con `backendUrl` = backend de **producción** (todo apagado: igual que hoy) | `configuracion.json` (PR), `publicar-pages.mjs` | Bajo: con grupos vacíos no cambia nada, salvo leer el interruptor (hasta 3 s si el backend no responde) | Publicación verificada; misma pantalla; red: solo `GET /interruptor` |
| b5 | Encender grupo 1 (`lectura:solo_lectura` o `completo` según P-24) tras informe del día | `CE_GRUPOS_API` del servicio de producción | Medio; vuelta atrás = quitar el grupo y reiniciar (`config.py:69-72`) o apagado del monitor | 2 días sin errores, auditoría ok, informe B-55b |

### (c) Depende de DATIC o de la Ley 1581

| # | Tarea | Fuente | Por qué bloquea |
|---|---|---|---|
| c1 | Alojamiento: P-15 dice «propio mientras DATIC decide»; servicio de producción en Render = un encargado más con datos reales | `PREGUNTAS_ABIERTAS.md:22`; `docs/datic/ley1581/ENCARGADOS_Y_TRANSFERENCIA.md` | Antes de pasar datos reales: revisión Ley 1581 (la hace **solo DATIC**, `docs/datic/ley1581/LEEME.md:3-6`; ni Jurídica ni Planeación) y aviso a DATIC (P-15) |
| c2 | Aviso de privacidad en la 3.0: borrador listo, **no está en la app** (0 coincidencias de «privacidad» en `frontend/src`) | `docs/datic/ley1581/AVISO_DE_PRIVACIDAD.md`; `docs/LEY_1581_README.md` P2 | Exigido antes de pasar datos reales al backend |
| c3 | Riesgo pg_net de `ce_app` (puede ejecutar `net.*` por PUBLIC) | `VALIDACION_SCRIPT_37.md` §4 | Decidir con DATIC antes de b2 |
| c4 | Sombra (B-54) o, en su lugar, comparación larga en prueba. Condiciones de Erika (P-21): después del bloque D, **solo lectura, nunca escrituras**, con el 37 en producción (b2) y la revisión Ley 1581 de DATIC, y **confirmada por ella el mismo día** de encenderla; si ese día no la confirma, comparación más larga en prueba | `PREGUNTAS_ABIERTAS.md:29`; `PLAN_CONSTRUCCION.md:316` | Condición (2) de la etapa E (`CONVIVENCIA_SIN_RIESGO.md` §6) |

**Orden recomendado:** a1 → a2 → a3 + a5 (ensayo completo en prueba, con los ajustes de Render de prueba) → b1 → c3 →
b2 → c1 + c2 (aviso de privacidad publicado en la 3.0 con revisión de DATIC) → b3 → b4 → c4 → b5. Ningún paso de (b) se
hace sin su «sí» de ese día; el grupo 1 no se enciende sin el informe de B-55b. La 2.x queda fuera de todo el orden.

## Validación (otro agente, 18-dic-2026)

Validador distinto del autor, sobre la rama `docs/diagnostico-conexion-18dic` (commit 9c0086a, base `origin/main`
9243dfd), leyendo cada archivo en esta tarea. Solo lectura: no se tocó Supabase, Render (salvo dos lecturas públicas
`GET` de `/salud` y `/api/v1/interruptor`), secretos ni código de la app.

**Citas revisadas.** El documento original trae 113 referencias a líneas o secciones (algunas repetidas). Se revisaron
todas las de código (`frontend/src/datos/api/cliente.ts`, `index.ts`, `interruptor.ts`, `combinar.ts`,
`frontend/src/datos/index.ts`, `datos/supabase/index.ts`, `config/entorno.ts`, `main.tsx`, `contratos/index.ts`,
`.github/workflows/publicar.yml`, `configuracion.json`, `backend/src/control_entes/main.py`, `core/config.py`,
`core/auth_config.py`, `core/supabase_auth.py`, `modules/historico/api/rutas.py`, la prueba
`frontend/pruebas/datos-api-interruptor.test.ts` y `csp.test.ts` de la rama `fix/seguridad-app-10dic`) y las de
documentos (`PLAN_CONSTRUCCION.md`, `PREGUNTAS_ABIERTAS.md`, `CONVIVENCIA_SIN_RIESGO.md`, `B51_PARIDAD.md`,
`VALIDACION_SCRIPT_37.md`, `ley1581/LEEME.md`, `LEY_1581_README.md`). **Todas existen y dicen lo afirmado, salvo 3:**

| # | Decía | Corrección | Fuente |
|---|---|---|---|
| 1 | La prueba común tiene «28 casos» | 25 casos `it(` en 3 bloques `describe` (28 era la suma de ambos) | `grep -cE "^\s*it\("` = 25 |
| 2 | `core/config.py:69-80` para el interruptor | `:69-78` (79-80 ya son del monitor) | `config.py:79-82` |
| 3 | `core/config.py:383-398` para los orígenes CORS | `:385-400` (`_validar_origenes`) | `config.py:385-400` |

**Puntos clave confirmados.** (1) La 3.0 publicada no llama al backend: `configuracion.json:1-5` no trae `backendUrl`,
`publicar.yml:79` la arma desde ahí y vacía = desactivado; `datos/index.ts:24` devuelve el objeto de Supabase sin
cambios. `scripts/publicar-pages.mjs:15` usa ese `publicar.yml`. (2) Vuelta a Supabase: `cliente.ts:109-110` (401 =
seguro de repetir), `combinar.ts:49-66` (apaga el módulo y repite), `interruptor.ts:99-103` (sin respuesta = todo
apagado). (3) CORS sin comodines ni credenciales (`main.py:300-307`, `config.py:392-394`). (4) Modo `jwks`: emisor y
JWKS salen de `CE_SUPABASE_URL` (`auth_config.py:86-99`), `kid` desconocido y `iss` distinto se rechazan
(`supabase_auth.py:321-322`, `:336-337`). (5) Interruptor uno por servidor: sale de `config.grupos_api` del proceso
(`main.py:170`). (6) La consecuencia de conectar producción al Render de prueba (401 → vuelta a Supabase + eventos en
`eventos_sistema` de producción) es correcta; se agregó el tope de 20 por hora de `registrar_error_app`.

**Contra las decisiones de Erika (CLAUDE.md).** El orden no contradice ninguna: conectar la 3.0 (b4, b5) y el 37 en
producción (b2) están en (b) con «sí» expreso; la Ley 1581 la revisa solo DATIC (§3.2 ya marcaba como desactualizado
nombrar a Planeación). Se agregó: (a) en c4, las condiciones de la sombra (solo lectura, después del bloque D,
confirmada por Erika ese día; si no, comparación más larga en prueba); (b) en c1, «solo DATIC»; (c) que la 2.x nunca
se conecta (`src/index.html:5-23`; sin llamadas al backend en `src/js/`); (d) que el encendido de grupos para el
ensayo a3 en el Render de prueba se hace con el «sí» de Erika, por prudencia, aunque no toque producción.

**Datos nuevos agregados** (comprobación del coordinador del 18-dic-2026; `/salud` e interruptor repetidos por el
validador el mismo día con `curl`): Render en `9243dfda…` = `origin/main`; `/api/v1/interruptor` = `{"grupos":{}}`;
`CE_AUTH_MODO=jwks` puesto desde el 18-dic con sin token / token basura / firma falsa → 401.

**Queda por verificar:** que el `kid` de producción sea distinto del de prueba (no cambia la conclusión: el `iss` ya
basta); los valores de `CE_ALMACEN_MODO`, `CE_FUNCIONES_MODO`, `CE_MONITOR_MODO` y `CE_ORIGENES_PERMITIDOS` en el
panel de Render; la prueba positiva de `jwks` con una sesión real de prueba.

**Veredicto: VÁLIDO CON CORRECCIONES** (3 citas corregidas, datos del 18-dic y condiciones de Erika agregados).
