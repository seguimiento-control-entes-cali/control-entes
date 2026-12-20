# Guía · Ensayo de conexión LOCAL de la 3.0 con el backend de prueba

> Paso **a3** de [DIAGNOSTICO_CONEXION_18DIC.md](DIAGNOSTICO_CONEXION_18DIC.md) §5. Es para Claude y para Erika. Todo
> ocurre en el equipo y en los servicios de **prueba**: la base `control-entes-prueba`, el servidor de Render
> `control-entes-backend-prueba` y cuentas ficticias `@ficticio.test`. **No se publica nada, no se toca producción y la
> 3.0 que usan todos sigue igual.** Escrita el 18-dic-2026; lo marcado «por verificar» no se ha comprobado.

## 1. Qué se prueba y por qué

La 3.0 ya sabe hablar con el backend (B-50), pero eso nunca se ha probado con un **ingreso real**: el comparador B-51
corrió en bases gemelas de GitHub Actions con tokens fabricados (`B51_PARIDAD.md:123-135`). Este ensayo cubre lo que falta:
ingreso con contraseña y segundo factor, token real verificado por el backend con las claves públicas del proyecto
(`CE_AUTH_MODO=jwks`, puesto en el Render de prueba el 18-dic-2026), CORS, pantallas y la vuelta a Supabase cuando un
grupo se apaga (B-55).

Por qué no se usa la 3.0 publicada: la de producción usa la base de producción y el Render de prueba solo acepta
tokens de `control-entes-prueba` (el emisor sale de `CE_SUPABASE_URL`, `backend/src/control_entes/core/auth_config.py:86-99`).
Mezclarlas no funcionaría y solo llenaría «Salud del sistema» de producción con avisos (diagnóstico §4).

## 2. Las dos protecciones que impiden mezclar producción con prueba

1. **Guarda de la construcción** (`frontend/guarda-construccion.ts`, complemento `guardaConstruccion()` que
   `frontend/vite.config.ts` pone primero en `plugins`). Corre en **toda** construcción de la 3.0 (`npm run build` =
   `tsc -b && vite build`, `frontend/package.json`), es decir, en la publicación (`.github/workflows/publicar.yml:86`) y en
   este ensayo. Detiene la construcción si:
   - Supabase es de **producción** (`xnerfqmjgunqddpwpoep`) y `VITE_BACKEND_URL` es el backend de **prueba**
     (`backend-prueba`);
   - Supabase es de **prueba** (`znyodmfsuqegjhaknggt`) y el backend no es el de prueba ni uno local, o trae la dirección
     de producción;
   - la construcción usa la base de **prueba** y algún archivo construido trae la dirección de **producción**.
   Prueba: `frontend/pruebas/guarda-construccion.test.ts` (11 casos). Construcción real comprobada el 18-dic-2026:
   `vite build` con producción + backend de prueba termina con «Guarda de la construcción: … no se construye» y código 1.
2. **Script del ensayo** (`scripts/ensayo-conexion-local.mjs`): fija Supabase en `control-entes-prueba` (no se puede
   cambiar), solo acepta el backend de prueba o uno local, solo una clave `sb_publishable_…`, borra del entorno toda
   variable `VITE_*` heredada, construye en `build/ensayo-conexion/` (ignorada por git, `.gitignore`: `build/`), revisa que
   ningún archivo construido traiga la dirección de producción y sirve **solo** en `127.0.0.1`. No lee ni escribe
   `configuracion.json` (esa es la de producción). Prueba: `tests/ensayo-conexion-local.test.mjs` (29 verificaciones).

## 3. Antes del día del ensayo (Claude)

1. `origin/main` al día en la carpeta de trabajo y dependencias del frontend instaladas (`frontend/node_modules`).
2. Render de prueba en `main`: `GET https://control-entes-backend-prueba.onrender.com/salud` debe mostrar el `commit` de
   `origin/main` (paso a2 del diagnóstico; `backend/src/control_entes/core/config.py:116-120`) y
   `GET /api/v1/interruptor` debe responder `{"grupos":{}}` (todo apagado).
3. Clave **publicable** de `control-entes-prueba` (empieza por `sb_publishable_`; es pública por diseño, la misma que usa
   la variable de Actions `CE_PRUEBA_CLAVE_PUBLICABLE`, `.github/workflows/mantener-activo.yml:13`). La lee Claude en
   modo de solo lectura con el conector de Supabase (claves publicables del proyecto de prueba) o Erika la copia del
   panel: Project Settings → API Keys. **Nunca** la clave secreta.
4. Cuentas: las 7 `carga.b44.*@ficticio.test` (admin, alcalde, control interno, secretario y enlace de las dependencias
   1 y 2; `backend/tests/carga/sql/cuentas_carga_prueba.sql:9-11`, `:33-39`) y `admin2.prueba@ficticio.test` (admin con
   segundo factor, 8-dic-2026). **Las contraseñas no se escriben en esta guía ni en ningún archivo**: las tiene Erika.
   Qué cuentas tienen segundo factor: **por verificar** el día del ensayo (el administrador necesita `aal2` para ver datos).

## 4. Construir y servir (Claude, en el equipo)

En PowerShell, desde la carpeta del repositorio:

```powershell
$env:CE_PRUEBA_CLAVE_PUBLICABLE = 'sb_publishable_…'   # la de control-entes-prueba (pública)
node scripts/ensayo-conexion-local.mjs --servir
```

- Construye la 3.0 `institucional` con `VITE_SUPABASE_URL=https://znyodmfsuqegjhaknggt.supabase.co`, esa clave y
  `VITE_BACKEND_URL=https://control-entes-backend-prueba.onrender.com`, y la sirve en **http://127.0.0.1:5190/**.
- Al terminar de construir escribe «Revisión de la salida: N archivos, ninguno con la dirección de producción».
- Para servir otra vez sin reconstruir: `node scripts/ensayo-conexion-local.mjs --servir --sin-construir`. Otro puerto:
  `--puerto 5191` (entonces el origen de la sección 5 cambia igual). Backend local: `--backend http://127.0.0.1:8000`.
- Comprobado el 18-dic-2026 con una clave ficticia (solo para construir): 35 archivos, ninguno con la dirección de
  producción, y `http://127.0.0.1:5190/` respondió 200 con el título «Control de Entes 3.0». El ingreso real no se
  probó (clave ficticia).

## 5. Lo que cambia Erika en el Render de PRUEBA (con su «sí» de ese día)

Aunque es prueba, encender un grupo conecta una 3.0 con el backend; por eso se pide su «sí» ese día (diagnóstico §5).
En render.com → servicio **control-entes-backend-prueba** (nunca otro) → Environment:

1. **`CE_ORIGENES_PERMITIDOS`**: agregar `http://127.0.0.1:5190` separado por coma, sin quitar
   `https://seguimiento-control-entes-cali.github.io`. El backend admite `http://127.0.0.1` con puerto solo fuera de
   producción (`backend/src/control_entes/core/config.py:394`); no acepta comodines.
2. **`CE_GRUPOS_API`**: primero `lectura:solo_lectura`; al día siguiente, si todo salió bien, `lectura:completo`, y así
   por grupo (`requerimientos`, `planes`, `sistema_cuentas`; modos `completo` o `solo_lectura`,
   `backend/src/control_entes/core/config.py:69-78`; `frontend/src/datos/api/interruptor.ts:28-33`).
3. Guardar y esperar el despliegue. Si Render reinicia solo al guardar una variable: **por verificar** en ese momento.
4. Revisar (por verificar en el panel): `CE_ALMACEN_MODO`, `CE_FUNCIONES_MODO` y `CE_MONITOR_MODO`. Sin el modo
   `supabase` de almacén y funciones, la plantilla de oficio, los PDF y el grupo `sistema_cuentas` no se pueden ensayar
   (diagnóstico §2).

Comprobación de Claude después: `GET /api/v1/interruptor` muestra el grupo encendido. **Esto no afecta a la 3.0
publicada:** `configuracion.json` no trae `backendUrl`, así que la 3.0 de producción no lee este interruptor
(`frontend/src/datos/index.ts:24`; diagnóstico §1.2).

## 6. El ensayo (Erika ingresa; Claude mira)

Erika abre **http://127.0.0.1:5190/** en Edge o Chrome e ingresa con una cuenta ficticia. Claude anota cada caso.

| Grupo | Cuentas | Qué mirar |
|---|---|---|
| Ninguno encendido | cualquiera | Ingreso con contraseña y, si la cuenta lo tiene, segundo factor; la pantalla carga igual que la 3.0 publicada; en «Salud del sistema» no aparece «volvió a Supabase» |
| `lectura` | admin (`aal2`), control interno, secretario y enlace de dep 1 y 2 | Catálogos, directorio (celular completo o con los últimos 4 dígitos según el rol), histórico, auditoría, actividad y cruces: mismos datos que antes de encender; secretario y enlace solo ven lo suyo |
| `requerimientos` | enlace y secretario de dep 1 | Listar, cerrar con PDF ficticio, escalar; el de dep 2 no ve los de dep 1 |
| `planes` | enlace, control interno, admin | Formular, enviar, validar, reportar avance, prórroga, importar, papelera (B-52) |
| `sistema_cuentas` | admin2.prueba (`aal2`) | Configuración, cuentas, copias; requiere `CE_FUNCIONES_MODO=supabase` |

En cada grupo: (1) la red del navegador muestra pedidos a `control-entes-backend-prueba.onrender.com/api/v1/...` con
respuesta 200 (si responde 401 con una sesión real, el ensayo se detiene: es la prueba positiva de `jwks` que falta);
(2) «Configuración → Salud del sistema» no registra «el módulo … volvió a Supabase» (`frontend/src/datos/api/combinar.ts:90`);
(3) al final, `verificar_cadena_auditoria()` en `control-entes-prueba` devuelve ok (lectura de Claude).

**Vuelta atrás (B-55):** con la pestaña abierta, Erika quita `CE_GRUPOS_API` (lo deja vacío) y guarda. Claude mide en
cuánto tiempo la pestaña vuelve a Supabase: la 3.0 relee el interruptor cada 60 s (`interruptor.ts:37`) y un módulo que
falla queda apagado 5 min en esa pestaña (`interruptor.ts:39`). La medida real: **por verificar** en el ensayo.

## 7. Cómo apagar y dejar todo como estaba

1. Render de prueba: `CE_GRUPOS_API` vacío y quitar `http://127.0.0.1:5190` de `CE_ORIGENES_PERMITIDOS` (Erika).
2. Comprobar `GET /api/v1/interruptor` = `{"grupos":{}}` (Claude).
3. Detener el servidor local con Ctrl+C en la ventana donde corre.
4. En el navegador, la 3.0 de `127.0.0.1:5190` instaló su propio service worker; para quitarlo: borrar los datos del
   sitio `127.0.0.1:5190` en la configuración del navegador. No afecta a la 3.0 publicada (otro origen).
5. Borrar la carpeta `build/ensayo-conexion/` (es local e ignorada por git).
6. Anotar el resultado en `docs/backend/` (casos, tiempos, errores) y en CLAUDE.md, con su fecha.

## 8. Lo que este ensayo NO hace

- No publica ni cambia `configuracion.json`; no pone `backendUrl` en la 3.0 de producción.
- No usa la base de producción ni cuentas reales.
- No reemplaza el backend de producción: ese es otro servicio, con su propio «sí» (diagnóstico §5 (b)).

## 9. El mismo ensayo, automático (robot en GitHub Actions)

El robot de la app real ([PRUEBAS_APP_REAL.md](PRUEBAS_APP_REAL.md)) tiene una opción **«con_backend»**, apagada por
defecto. Con ella, la 3.0 se construye con la dirección de un backend que se enciende **dentro del mismo runner** con el
código de la rama, y hace los mismos casos con los 4 grupos en `completo`. No usa ni cambia Render, no publica nada y no
necesita a Erika. La corrida de lunes a viernes sigue sin backend.

### 9.1 Cómo se lanza

Actions → «Pruebas de la app real (E2E)» → Run workflow → rama → marcar **«Con el backend propio…»** (`con_backend`) y
dejar **sin** marcar `solo_preparar`. Por la API: `POST /repos/<repositorio>/actions/workflows/e2e-app-real.yml/dispatches`
con `{"ref":"<rama>","inputs":{"solo_preparar":"false","con_backend":"true"}}`.

- Antes: que nadie más use `control-entes-prueba` (por ejemplo, una prueba de carga). El flujo solo evita cruzarse
  consigo mismo (`concurrency`).
- Con `solo_preparar` **y** `con_backend` se ensaya todo el montaje **sin la base ni secretos**: construcción, humo con
  servidor y base simulados, y arranque y apagado del backend real sin base.

### 9.2 Cómo arranca el backend (`tests/e2e/app-real/backend-local.mjs`)

| Variable | Valor | De dónde |
|---|---|---|
| `CE_ENTORNO` / `CE_AUTH_MODO` | `prueba` / `jwks` | fijas |
| `CE_SUPABASE_URL`, `CE_SUPABASE_CLAVE_PUBLICABLE` | `control-entes-prueba` | variable pública existente |
| `CE_BD_URL` | secreto existente `CE_PRUEBA_BD_URL` (rol `ce_app`) | [GUIA_PRUEBA_REAL_B41.md](GUIA_PRUEBA_REAL_B41.md) |
| `CE_ALMACEN_MODO`, `CE_FUNCIONES_MODO` | `supabase` | fijas |
| `CE_ORIGENES_PERMITIDOS` | `http://127.0.0.1:5190` | la 3.0 local |
| `CE_GRUPOS_API` | los 4 grupos en `completo` | fija |

- Guardas antes de arrancar: la cadena debe ser de `ce_app` en `control-entes-prueba`, por el pooler en modo
  transacción y con cifrado; si nombra producción (también escrita con `%`), se detiene. Nunca se muestra, y la
  contraseña se oculta aparte en el registro de GitHub. El backend no hereda los secretos del robot.
- Al arrancar se comprueba: `/salud/lista` con base `ok`, los 4 grupos en el interruptor, CORS solo para la 3.0 local y
  401 sin sesión.

### 9.3 Cómo se demuestra que los datos pasaron por el backend

Que los casos salgan bien no lo demuestra: si el backend falla, la 3.0 sigue por Supabase sin que se note
(`frontend/src/datos/api/combinar.ts`). Por eso se anota cada petición que hace el **navegador**
(`tests/e2e/app-real/trafico.mjs`) y la corrida **falla** si ocurre cualquiera de estas cosas:

1. alguno de los 10 módulos no tiene al menos una lectura correcta por `/api/v1`, o alguna de las 5 cuentas no leyó nada
   por el backend;
2. falta por el backend alguna escritura ensayada: cargar Excel, guardar en el Directorio, crear y cerrar un
   requerimiento con PDF, registrar y resolver una prórroga, cargar el plan firmado, registrar la suscripción, y
   desactivar y activar una cuenta;
3. hay **una sola** petición de datos directa a Supabase (también si aún no tiene respuesta), un aviso «vuelve a
   Supabase directo», o una petición a otro proyecto de Supabase (producción, por ejemplo) o a Render;
4. el backend responde algo distinto de éxito (2xx, o 304 en el histórico si esa página ya tenía la lista), salvo 403 al **leer** (es la regla de permisos del rol; el resumen dice
   qué cuenta y qué ruta, para revisarlo);
5. el registro del propio servidor cuenta menos respuestas que el navegador, o trae errores no controlados.

Van directo a Supabase **a propósito** y no cuentan como falla: el ingreso (`/auth/v1`), el perfil propio y el registro
del ingreso (`identidad`, `frontend/src/datos/api/interruptor.ts`) y abrir un enlace firmado ya entregado.

El resumen de la corrida trae la tabla de peticiones por módulo y método; `trafico.json`, en el artefacto, trae el
detalle sin datos personales ni identificadores.

### 9.4 Casos que agrega

| Caso | Qué hace |
|---|---|
| 8. Los 10 módulos | El Super administrador abre 8 pantallas que, juntas, leen los 10 módulos, y pulsa «Verificar integridad» en Auditoría («Cadena íntegra.») |
| 9. Por dónde pasaron los datos | Las reglas de 9.3 sobre todo lo ocurrido desde el primer ingreso |
| 10. Vuelta atrás (B-55) | Con la pestaña abierta se **detiene el proceso** del backend. Sin recargar, se abren las mismas 8 pantallas por Supabase, se guarda en el Directorio, y la cuenta de enlace sigue leyendo. El resumen compara cuánto tardó cada pantalla antes y después |

### 9.5 Lo que NO ensaya

- Quitar un grupo del interruptor con el backend **vivo** (la 3.0 lo relee cada 60 s): aquí se apaga el proceso entero.
- Un backend **colgado** que no responde ni rechaza la conexión; la espera máxima la cubren las pruebas de
  `frontend/src/datos/api/`.
- Que el backend caiga justo mientras se guarda algo (la 3.0 avisa que no pudo confirmar): solo pruebas unitarias.
- Importar planes, papelera y reportar avances (parte de B-52). La formulación del plan que usa el caso 5 la prepara el
  robot por la API de Supabase, no por el backend.
- El service worker: el navegador del robot lo bloquea (`serviceWorkers: 'block'` en `robot.mjs`) para ver todas las
  peticiones. Que no guarde las respuestas del backend no se prueba aquí.
- Rendimiento: el backend y el navegador comparten un runner; los tiempos no son los de Render.

### 9.6 Primera corrida completa con backend (20-dic-2026, ejecución 50623169595, `main` 85ac0b8)

Resultado: 10 de 13 en verde. Los casos de uso (carga, directorio, cierre, prórroga, firmas, PM_01, cuentas) salieron bien
por el backend y el registro del servidor no trae errores. Fallaron los casos 8 y 9, y por eso no se corrió el 10. Causas,
leídas en `trafico.json` del artefacto de esa ejecución:

| Qué se vio | Causa | Corrección |
|---|---|---|
| Caso 8: el histórico «sin lectura» | El backend contestó 304 (la lista no cambió) y el robot solo aceptaba 2xx | `trafico.mjs`: 304 vale solo en el histórico y si esa página ya tenía la lista |
| Caso 9: cuatro vueltas a Supabase (planes, cuentas, directorio y catálogos) | **Falla de la 3.0.** El robot recargó la página con esas cuatro lecturas en curso. El navegador las cortó, la 3.0 lo tomó por caída del backend y, mientras la página moría, apagó el módulo, pidió a Supabase y quiso registrar el error. Cada vuelta ocurre 0 o 1 ms después del corte | `frontend/src/datos/api/pagina.ts` |
| 5 «canceladas» de más (204 y 304) | El navegador avisa dos veces la misma petición cuando la respuesta no trae cuerpo | `trafico.mjs`: se cuenta una vez |

A una persona le pasaría lo mismo al recargar o cerrar mientras algo carga. La página nueva empieza con todo encendido,
así que no perdía datos ni quedaba apagada; pero podían quedar errores falsos del backend en «Salud del sistema» (en esa
corrida no quedó ninguno en `eventos_sistema`, según la lectura del coordinador).

**Cómo decide ahora la 3.0.** Si una petición se corta y la página avisó que se iba (`pagehide` o `beforeunload`), espera
3 segundos antes de dar por caído el backend. Si la página se fue, esa espera nunca termina y no pasa nada. Si siguió
viva (una descarga, un enlace de correo, volver con «atrás»), vuelve a Supabase como siempre, una sola vez con esa
demora. Sin aviso de salida, la vuelta ante una caída real sigue siendo inmediata.

Medido en Edge: al recargar, las peticiones se cortan después de `pagehide`, y desde ahí la página ya no ejecuta
temporizadores. **Por verificar** en Firefox y Safari; si cortaran las peticiones al empezar a navegar y la página nueva
tardara más de 3 segundos, podría quedar un aviso falso.

La prueba de humo con servidor simulado cubre ahora el 304 y la recarga con peticiones en curso, sin la base.
Con esta corrección, la corrida completa contra una Supabase local dio 13 de 13 (ejecución 50642449108,
[E2E_SUPABASE_LOCAL.md](E2E_SUPABASE_LOCAL.md) §4). **Por verificar:** repetirla contra `control-entes-prueba`.
