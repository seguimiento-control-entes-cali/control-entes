# Instalación del backend en el servidor · guía para DATIC

> **Para quién:** el equipo de DATIC de la Alcaldía. **Estado al 16 de diciembre de 2026:** construido y
> probado con datos ficticios: 11 módulos de negocio, 75 rutas y 93 operaciones (sección 1). Todo lo que conecta con Supabase
> (base, sesión, archivos y funciones) viene **apagado por defecto**. La conexión a la base se probó contra
> `control-entes-prueba` y corre en preproducción; el ingreso, los archivos y las funciones del Supabase real, **por verificar**
> (sección 10). La 3.0 ya lo usa por grupos (hoy solo lecturas, en `control-entes-backend` de Render) y, si falla, vuelve
> sola a Supabase (`frontend/src/datos/api/combinar.ts:1-9`).
> **Regla:** lo que depende del servidor de la Alcaldía o de Supabase y no se pudo comprobar dice **«por verificar»**.
> Las citas de línea del código son del 8-dic-2026 y pueden haberse corrido unas líneas; el nombre del archivo es el que manda.

## 1. Qué es y qué hace hoy

- Es un servicio web (FastAPI, Python 3.12) que escucha en el puerto 8000 (`backend/Dockerfile:35`, `:41`).
- Arranque: `python -m control_entes.servidor` (`CMD` de `backend/Dockerfile`), que abre uvicorn sin la cabecera `server` y con los procesos de `CE_PROCESOS` (sección 4.1). Lee las
  variables `CE_*` del entorno y, si hay un error, explica cuál y sale con código 2 (`backend/src/control_entes/main.py:288-295`,
  `:265-269`).
- Rutas (contrato versionado `backend/openapi.json`, que una prueba compara con la app): **75 rutas y 93 operaciones**,
  contadas sobre `paths` de ese archivo:

| Módulo (carpeta `backend/src/control_entes/modules/`) | Prefijo                     | Operaciones |
| ----------------------------------------------------- | --------------------------- | ----------- |
| (salud, en `main.py:76-130`)                          | `/salud`, `/salud/lista`    | 2           |
| `identidad` | `/api/v1/identidad` | 2 |
| (interruptor de la 3.0, en `main.py`) | `/api/v1/interruptor` | 1 |
| `auditoria`                                           | `/api/v1/auditoria`         | 2           |
| `catalogos`                                           | `/api/v1/catalogos`         | 10          |
| `directorio`                                          | `/api/v1/directorio`        | 3           |
| `actividad`                                           | `/api/v1/actividad`         | 6           |
| `cruces`                                              | `/api/v1/cruces`            | 4           |
| `historico`                                           | `/api/v1/historico`         | 2           |
| `requerimientos`                                      | `/api/v1/requerimientos`    | 7           |
| `sistema`                                             | `/api/v1/sistema`           | 11          |
| `cuentas`                                             | `/api/v1/cuentas`           | 4           |
| `planes`                                              | `/api/v1/planes` | 39 |
| **Total**                                             |                             | **93** |

  Los prefijos salen de `modules/*/api/rutas.py` (por ejemplo `modules/planes/api/rutas.py:51`); los routers se montan
  en `main.py:243-255`. Si alguna ruta no declara su regla de acceso, la aplicación **no arranca** (`main.py:259-261`).
- Toda ruta, salvo `/salud`, `/salud/lista` y `/api/v1/interruptor`, exige sesión (`core/permisos.py:5`, `main.py:80`). Con la configuración por defecto (`CE_AUTH_MODO=apagado`) el backend
  **rechaza todo token** (`core/auth_config.py:4-6`, `main.py:274-275`): instalado tal cual, solo responde `/salud`.
- El backend **no crea ni cambia tablas**: no tiene sentencias de esquema (búsqueda de `create table`, `alter table` y
  `create function` en `backend/src`: 0 archivos). La base se maneja solo con los scripts numerados de `supabase/`.
- Las aplicaciones en uso (la 3.0; la 2.x está retirada) **no dependen de él**: instalarlo o apagarlo no las afecta. La
  conexión de la 3.0 es el bloque E (sección 10).

## 2. Requisitos del servidor

| Requisito         | Detalle                                                                                                                                                                                                                                        |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sistema           | Linux x86_64 (recomendado). Windows Server: por verificar.                                                                                                                                                                                     |
| Memoria y CPU     | Para ensayar el despliegue basta con 1 CPU y 512 MB (por verificar en el servidor). Para 240 usuarios simultáneos (meta; hoy unos 80) la configuración que cumplió es **2 procesos y 20 conexiones por proceso** (`docs/backend/PRUEBA_CARGA_B44.md` (repositorio privado control-entes-documentos) §9); con un solo proceso, contra la base de prueba, 80 usuarios no cumplieron. Cómo se enciende: sección 4.                                                            |
| Puerto            | 8000 (dentro del servidor). Hacia afuera se publica solo por HTTPS (sección 6).                                                                                                                                                                |
| Salida a internet | Para instalar: sí (ghcr.io o PyPI). En funcionamiento: solo si se enciende algún modo `supabase`/`jwks` (llama a `https://<proyecto>.supabase.co`) o si la base está fuera del servidor. Con todo apagado no sale a ninguna parte.              |
| Base de datos     | PostgreSQL con los scripts de `supabase/` y el rol `ce_app` (`supabase/37_rol_aplicacion.sql`). El pool abre por defecto de 1 a 10 conexiones (`core/bd.py:86-87`), ajustable con `CE_BD_POOL_MIN` y `CE_BD_POOL_MAX` (AD-38, `core/config.py:58-67`; ver la tabla de variables), sin caché de sentencias preparadas (`core/bd.py:104`, para el pooler). |
| Camino con Docker | Docker Engine o equivalente. Versión mínima: por verificar.                                                                                                                                                                                    |
| Camino sin Docker | Python 3.12 (`pyproject.toml:5`) y `uv` 0.13.17 (las versiones con las que se probó; `Dockerfile:10`).                                                                                                                                         |
| Hora del servidor | Con la hora correcta (NTP): la validación del token mira vencimiento y emisión. Los registros salen en UTC.                                                                                                                                   |

## 3. Variables de entorno

El backend lee el entorno en un solo lugar: `main.py:291-292` (`Config.desde_entorno` y `ConfigAuth.desde_entorno`).
Son **33 variables `CE_*`** (10 son del monitor, [B53_MONITOR_Y_APAGADO.md](B53_MONITOR_Y_APAGADO.md) §5): 23 en `backend/src/control_entes/core/config.py:27-63` y 10 en
`backend/src/control_entes/core/auth_config.py:26-35`. Todas están en `backend/.env.example` con su explicación.
**Nunca** se escriben valores secretos en el repositorio.

### 3.1 Generales (`core/config.py`)

| Variable                                  | Obligatoria | Por defecto                     | Efecto                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ----------------------------------------- | ----------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `CE_ENTORNO`                              | Sí          | (ninguno: sin ella no arranca)  | `desarrollo`, `prueba` o `produccion` (`config.py:124-133`). `/docs` y `/openapi.json` solo existen en `desarrollo` (`config.py:113-116`).                                                                                                                                                                                                                                                                                                                                                   |
| `CE_ORIGENES_PERMITIDOS`                  | Sí          | (ninguno: sin ella no arranca)  | Direcciones de la **aplicación web** que pueden llamar al backend (CORS), separadas por comas; sin comodines; en `produccion` solo `https://` (`config.py:135-142`, `:232-247`). La variable debe existir; puede ir vacía (ningún origen permitido) (`config.py:136-142`).                                                                                                                                                                                                                                                                                                         |
| `CE_SUPABASE_URL`                         | No          | vacía                           | `https://<proyecto>.supabase.co` (`config.py:144-146`). La necesitan `CE_AUTH_MODO`, `CE_ALMACEN_MODO` y `CE_FUNCIONES_MODO` cuando no están apagados.                                                                                                                                                                                                                                                                                                                                    |
| `CE_SUPABASE_CLAVE_PUBLICABLE`            | No          | vacía                           | La clave **publicable** (`sb_publishable_…`), la misma que ya es pública en la app (`config.py:148-150`). La necesitan el almacén, las funciones y `jwks_con_respaldo`.                                                                                                                                                                                                                                                                                                                    |
| `CE_BD_URL`                               | No          | vacía                           | **SECRETO.** `postgresql://ce_app:<clave>@<servidor>:<puerto>/<base>` (`config.py:35-38`, `:163-165`). Sin ella el backend arranca, nadie tiene perfil (403) y las rutas que usan la base responden 503 (`main.py:11-13`, `core/transacciones.py:60-62`). Si se pone y la base no acepta la conexión, o el rol no es `ce_app` (o es privilegiado), **no arranca** (`main.py:138-140`). Nunca se imprime (`config.py:106`).                                                                  |
| `CE_BD_POOL_MIN`                          | No          | `1`                             | AD-38 (8-dic-2026, §24 de `docs/backend/DISENO_BACKEND.md` (repositorio privado control-entes-documentos), validado: `docs/backend/VALIDACION_PR_140.md` (repositorio privado control-entes-documentos)): conexiones a la base que el grupo (pool) mantiene abiertas en cada copia del backend; entero de 0 a 50 (`config.py:58-67`, `:195-199`, `:219-230`). Se pasa a `crear_pool` al arrancar (`main.py:140`). Valor de antes: 1 fijo en el código.                                                                                                                                                                                  |
| `CE_BD_POOL_MAX`                          | No          | `10`                            | AD-38: máximo de conexiones a la base por copia; entero de 1 a 100 y no menor que `CE_BD_POOL_MIN` (si no, **no arranca** con un mensaje que nombra la variable, nunca su valor). Con varias copias, la suma de los máximos no debe pasar del límite de conexiones del pooler de la base (plan gratuito de Supabase: **por verificar**, P-06). Se ajusta con la prueba de carga (B-44). Valor de antes: 10 fijo.                                                                           |
| `CE_PROCESOS` | No | `1` | Procesos que atienden dentro del mismo servidor; entero de 1 a 8 (si no, **no arranca** y el mensaje nombra la variable). Cada proceso abre su propio grupo de conexiones: el total es `CE_PROCESOS × CE_BD_POOL_MAX`. Manda sobre `WEB_CONCURRENCY`. Cuándo subirlo: sección 4.1. |
| `CE_MONITOR_ENCENDIDO_EL` | No | vacía | H-4: encender sin consola los grupos de `CE_GRUPOS_API`; fecha y hora de Colombia, `2026-12-28 07:30`. Vale solo para un arranque entre 5 minutos antes y 20 después ([B53_MONITOR_Y_APAGADO.md](B53_MONITOR_Y_APAGADO.md) §6.1). |
| `CE_GRUPOS_API`                           | No          | vacía (todo apagado)            | B-50 (§25 de `docs/backend/DISENO_BACKEND.md` (repositorio privado control-entes-documentos)): interruptor de la 3.0, `grupo:modo` separados por comas (grupos `lectura`, `requerimientos`, `planes`, `sistema_cuentas`; modos `completo` o `solo_lectura`). La 3.0 lo lee sin publicar con `GET /api/v1/interruptor`. Un grupo o modo desconocido, sin modo o repetido: **no arranca** (el mensaje nombra la variable, nunca su valor). Encender exige el informe diario y el «sí» de Erika; apagar: quitar el grupo y reiniciar, o detener el backend (la 3.0 vuelve sola a Supabase en un minuto como máximo). |
| `CE_MONITOR_MODO`, `CE_MONITOR_DIRECTORIO` y límites `CE_MONITOR_*` | No | `apagado` | B-53: apaga solo el grupo que falla. Variables, carpeta y pasos en [B53_MONITOR_Y_APAGADO.md](B53_MONITOR_Y_APAGADO.md) |
| `CE_TOPE_CUERPO_BYTES`                    | No          | `2097152` (2 MB)                | O2 (§22): tope en bytes del cuerpo de las rutas que no declaran uno propio; entre 65536 y 67108864 (`config.py:50-57`, `:185-193`). Faltaba en esta tabla (se agrega el 8-dic-2026).                                                                                                                                                                                                                                                                                                       |
| `CE_LIMITE_USUARIO_MINUTO`, `CE_LIMITE_USUARIO_RAFAGA`, `CE_LIMITE_IP_MINUTO`, `CE_LIMITE_IP_RAFAGA` | No | `600`, `300`, `600`, `1500` | AD-36 (§26.3 de `docs/backend/DISENO_BACKEND.md` (repositorio privado control-entes-documentos)): tope general de peticiones por persona y, sin sesión válida, por dirección IP; por proceso. Por minuto, de 120 a 1000000; seguidas, de 100 a 1000000. Pasado el tope, 429 con `Retry-After`. |
| `CE_PROXIES_CONFIABLES` | No | `0` | AD-36: cuántos servidores intermedios PROPIOS agregan `X-Forwarded-For` delante del backend (0 a 5; sección 6). |
| `CE_ALMACEN_MODO`                         | No          | `apagado`                       | `apagado` = 503 a todo lo que usa archivos (plantillas, PDF de soporte, enlaces temporales; `core/almacen.py:158-162`); `supabase` = API de Storage del proyecto **con el token de cada usuario** (`config.py:39-43`, `:167-173`; `main.py:153-160`). Con `supabase` hacen falta las dos variables de Supabase o no arranca.                                                                                                                                                             |
| `CE_FUNCIONES_MODO`                       | No          | `apagado`                       | `apagado` = 503 a las rutas que usan las funciones del servidor (`core/funciones.py:69-73`); `supabase` = reenvía a las Edge Functions `gestion-cuentas`, `respaldo`, `resumen-semanal` y `avisos-planes` con el token del usuario y la clave publicable, nunca la llave de servicio (`config.py:44-49`, `:175-183`; `main.py:163-169`). Con `supabase` hacen falta las dos variables de Supabase o no arranca.                                                                       |
| `CE_NIVEL_REGISTRO`                       | No          | `INFO`                          | `DEBUG`, `INFO`, `WARNING`, `ERROR` o `CRITICAL` (`config.py:152-154`).                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `CE_BD_VERIFICAR_IDENTIDAD_POR_SENTENCIA` | No          | `0` (apagada)                   | SOLO `desarrollo` y `prueba`: comprueba el usuario de la base después de CADA consulta (una consulta más por sentencia). Acepta `1/true/si/sí` y `0/false/no` (`config.py:68-69`, `:156-161`). En `produccion` encendida = **no arranca** (`config.py:160-161`, `main.py:194-196`).                                                                                                                                                                                                     |

### 3.2 Validación del token de sesión (`core/auth_config.py`, B-23)

Con `CE_AUTH_MODO=apagado` las otras nueve se ignoran (`auth_config.py:77-80`). Los rangos fuera de límite o los
valores no válidos detienen el arranque (`auth_config.py:138-152`).

| Variable                    | Por defecto                                          | Efecto                                                                                                                                                                                                      |
| --------------------------- | ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `CE_AUTH_MODO`              | `apagado`                                            | `apagado` (rechaza todo token), `jwks` (verifica la firma con las claves públicas del proyecto) o `jwks_con_respaldo` (además pregunta a Supabase Auth con caché corta) (`auth_config.py:21-22`, `:72-80`). Necesita `CE_SUPABASE_URL`; el respaldo, también la clave publicable (`:82-86`). Necesita `pyjwt[crypto]`, que la imagen trae (`pyproject.toml:9`; si faltara, no arranca: `main.py:272-285`). |
| `CE_AUTH_EMISOR`            | `<CE_SUPABASE_URL>/auth/v1`                          | `iss` esperado (`auth_config.py:88-90`).                                                                                                                                                                    |
| `CE_AUTH_AUDIENCIA`         | `authenticated`                                      | `aud` esperado (`auth_config.py:91-93`).                                                                                                                                                                    |
| `CE_AUTH_JWKS_URL`          | `<CE_SUPABASE_URL>/auth/v1/.well-known/jwks.json`    | Dónde están las claves públicas. Solo `https://` (`http://localhost` fuera de producción) (`auth_config.py:95-97`, `:124-125`).                                                                              |
| `CE_AUTH_ALGORITMOS`        | `ES256,RS256`                                        | Subconjunto de `ES256,RS256`; HS256 nunca (`auth_config.py:23-24`, `:128-135`).                                                                                                                             |
| `CE_AUTH_JWKS_INTERVALO_S`  | `600`                                                | Renovación de las claves en segundo plano; de 60 a 3600 s (`auth_config.py:100`).                                                                                                                           |
| `CE_AUTH_JWKS_MAX_EDAD_S`   | `3600`                                               | Edad máxima de las claves sin poder renovarlas; desde el intervalo hasta 86400 s (`auth_config.py:101`).                                                                                                    |
| `CE_AUTH_JWKS_ESPERA_MIN_S` | `30`                                                 | Espera mínima entre descargas ante una clave desconocida o una falla; de 5 a 600 s (`auth_config.py:102`).                                                                                                  |
| `CE_AUTH_TOLERANCIA_S`      | `30`                                                 | Tolerancia del reloj; de 0 a 120 s (`auth_config.py:103`). Según `backend/.env.example:61`, aplica a `nbf` e `iat` y no a `exp`.                                                                             |
| `CE_AUTH_RESPALDO_CACHE_S`  | `30`                                                 | Caché del respaldo por token; de 1 a 60 s (`auth_config.py:104`).                                                                                                                                           |

Estado de `CE_AUTH_MODO`: los dos proyectos firman con ES256, así que el modo indicado es `jwks`; **no encender** antes de confirmarlo
con un token real y de resolver la clave *standby* (P-26; `iss` y `aud` de la base de prueba coinciden con los valores por
defecto, `docs/backend/PREGUNTAS_ABIERTAS.md:34` (repositorio privado control-entes-documentos);
`docs/backend/PLAN_CONSTRUCCION.md:80` (repositorio privado control-entes-documentos)).

### 3.3 Cuáles son secretas y qué protege el arranque

- **Secreta:** solo `CE_BD_URL` (lleva la contraseña de `ce_app`). Va en el archivo de variables del servidor con
  permisos de solo lectura para el administrador; nunca en el repositorio ni en la imagen.
- **No secretas:** todas las demás (la clave publicable ya es pública en la app).
- Si **cualquier** variable `CE_*` trae una clave de servicio (`sb_secret_…`, el texto `service_role` o un JWT con ese
  rol), el backend **se niega a arrancar** y dice cuál variable es, sin mostrar el valor (`config.py:250-272`).
- Si falta algo, se detiene con un mensaje en español y código de salida 2, por ejemplo
  `Falta la variable CE_ENTORNO (valores: desarrollo, prueba, produccion)` (`config.py:127`, `main.py:265-269`).
- Variables que no son `CE_*` pero cambian el comportamiento: `FORWARDED_ALLOW_IPS` (uvicorn, sección 6) y
  `HTTPS_PROXY` / `NO_PROXY` (sección 6.1).

- **Cruces (H-3).** No arranca si `CE_BD_URL`, `CE_SUPABASE_URL`, `CE_AUTH_EMISOR` o `CE_AUTH_JWKS_URL` nombran proyectos de Supabase distintos; si el
  proyecto de producción no va con `CE_ENTORNO=produccion`; ni si `produccion` usa `control-entes-prueba`. Dice qué variables chocan, sin
  valores. Una base propia de la Alcaldía o un proyecto nuevo no se rechazan; si la cadena no nombra un proyecto, no hay con qué
  compararla y hay que revisarla a mano (`core/destino_bd.py`).
- **Cifrado de la base (H-7).** Si la base está en otro equipo, la conexión va cifrada: sin `sslmode` se exige `require`; con `disable`, `allow` o
  `prefer` no arranca. Un PostgreSQL de la Alcaldía en otro equipo o en otro contenedor debe tener TLS (sirve un certificado propio: `require`
  cifra, pero no comprueba quién es el servidor; para eso, `verify-full`). En el mismo equipo (`localhost`, `127.0.0.1`) no se exige.

### 3.4 Orden de encendido (de menos a más riesgo)

Cada paso se enciende solo cuando el anterior funciona y fue probado en `control-entes-prueba` (bloque D):

1. Solo `CE_ENTORNO` y `CE_ORIGENES_PERMITIDOS`: el backend responde `/salud` y niega todo lo demás.
2. `CE_BD_URL` (rol `ce_app`): abre el pool al arrancar; si el rol o la conexión fallan, no arranca.
3. `CE_AUTH_MODO=jwks` (con `CE_SUPABASE_URL`): empieza a aceptar sesiones reales. Requiere P-26 (2) y (3).
4. `CE_ALMACEN_MODO=supabase` (con la clave publicable): archivos con el token del usuario.
5. `CE_FUNCIONES_MODO=supabase`: funciones del servidor (cuentas, respaldos, resumen, avisos).

**Apagar o volver atrás:** quitar la variable (o ponerla en `apagado`) y reiniciar el contenedor. Como el backend no
cambia el esquema (sección 1), apagar un modo no deja nada a medias en la base: las rutas afectadas vuelven a responder
503 (o 403 sin perfiles).

## 4. Camino A · con Docker (recomendado)

**Cómo se construye.** El flujo `.github/workflows/backend.yml` se dispara en toda solicitud de cambios y en todo envío a `main` (`backend.yml:2-13`); los trabajos pesados solo corren si cambió `backend/**` o algo que sus pruebas leen (`:20-43`, `:97`). Esos trabajos son: lint, formato, tipos, reglas de capas, pruebas en UTC y America/Bogota (con un PostgreSQL 17 de servicio) y
`openapi.json` al día (`:41-93`); luego construye la imagen sin publicarla y comprueba que no corre como administrador, que sin
configuración sale con código 2 y que con `CE_ENTORNO=prueba` responde `/salud` (`:95-134`). **Solo en un envío a
`main`** la publica en `ghcr.io/seguimiento-control-entes-cali/control-entes/backend` con las etiquetas `sha-<commit>` y
`latest` (`:136-167`). El trabajo `backend-puerta` es la comprobación obligatoria de `main` (`:170-181`; agregada a las reglas de `main` el 5-dic-2026 y verificada con la API de GitHub).

**La imagen** (`backend/Dockerfile`): tres etapas con bases fijadas por huella (`:10-12`, `:26`); dependencias exactas
de `uv.lock` sin herramientas de desarrollo (`:20-24`); usuario sin privilegios `ce` (uid 10001, `:28-34`); comprobación
de salud interna cada 30 s contra `/salud` (`:36-37`); sin ninguna clave dentro (`:38-39`).

**Antes de empezar: la imagen exige credencial.** Se publica en cada envío a `main`, pero el 16-dic-2026 `ghcr.io` negó una
descarga sin cuenta (HTTP 401): el `docker pull` del paso 1 falla tal cual. Dos salidas, a elegir con DATIC: que la
administradora de la organización haga público el paquete, o entregar al servidor un token de solo lectura
(`read:packages`) y hacer `docker login ghcr.io`. Mientras tanto la imagen se puede construir en el servidor con
`docker build backend/`.

Pasos (ejemplo; ajuste las rutas):

```bash
# 1. Descargar una versión concreta (mejor que latest, para poder volver atrás)
docker pull ghcr.io/seguimiento-control-entes-cali/control-entes/backend:sha-XXXXXXX

# 2. Crear un archivo de variables en el servidor (NO en el repositorio), por ejemplo /etc/control-entes/backend.env
#    con las variables de la sección 3.  Permisos: solo lectura para el administrador (lleva CE_BD_URL).

# 3. Arrancar
docker run -d --name control-entes-backend --restart unless-stopped \
  --env-file /etc/control-entes/backend.env \
  -p 127.0.0.1:8000:8000 \
  ghcr.io/seguimiento-control-entes-cali/control-entes/backend:sha-XXXXXXX

# 4. Comprobar
curl -fsS http://127.0.0.1:8000/salud
```

**Para uso real, no para ensayo:** la imagen arranca por defecto **un solo proceso** con un pool de 10 conexiones. Para la meta
de 240 usuarios ponga `CE_PROCESOS=2` y `CE_BD_POOL_MAX=20` en el archivo de variables (sección 4.1); no hace falta cambiar el
comando del contenedor. Son hasta 40 conexiones a la base: compruebe el límite del servidor.

`docker ps` debe mostrar `healthy`. Si el contenedor se detiene enseguida, `docker logs control-entes-backend` muestra
qué variable falta o está mal (sin valores).

### 4.1 Cuántos procesos atienden (`CE_PROCESOS`)

| Servidor | `CE_PROCESOS` | `CE_BD_POOL_MAX` | Conexiones a la base (máximo) |
|---|---|---|---|
| Ensayo: 512 MB y media CPU | `1` (por defecto) | `10` (por defecto) | 10 |
| Uso real: 1 GB de memoria o más y 1 CPU o más | `2` | `20` | 40 |

La fila de uso real es la configuración con la que cumplieron 4 de las 5 corridas de carga de 80 a 240 usuarios
(`docs/backend/PRUEBA_CARGA_B44.md` (repositorio privado control-entes-documentos) §8.1). El valor por defecto es 1 por la memoria, medida dentro de la imagen con un límite de
512 MB y media CPU, sin base conectada (trabajo `contenedor` de `backend.yml`, que repite la medición en cada cambio):

| Medida | Memoria |
|---|---|
| 1 proceso en reposo, según Docker | 46 MiB |
| 2 procesos en reposo, según Docker (unos 50 MiB cada uno, más el que los vigila) | 122 MiB |
| Pico de un proceso con una carga del histórico como la de hoy (3.650 filas, 2,9 MiB) | 74 MiB |
| Pico de un proceso con la carga más grande permitida (50.000 filas, 46,3 MiB) | 332 MiB |

Con 2 procesos, dos cargas máximas al mismo tiempo no caben en 512 MB; con 1 proceso tampoco, pero queda más margen para
el resto. Por eso 2 procesos se usan desde 1 GB. Lo que suman las conexiones a la base y el uso continuo: por verificar en
el servidor.

**Cómo subir a 2:** en el servidor de 1 GB o más, poner `CE_PROCESOS=2` y `CE_BD_POOL_MAX=20` y reiniciar. En el registro
debe aparecer dos veces «Application startup complete». **Volver atrás:** quitar las dos variables y reiniciar.

Lo que cambia con más de un proceso:
- **Conexiones:** el total es `CE_PROCESOS × CE_BD_POOL_MAX`; no debe pasar del límite del pooler de la base (P-06).
- **Límites de frecuencia:** cada proceso cuenta los suyos, así que el límite real se multiplica por el número de procesos.
- **Monitor (B-53):** funciona si los procesos comparten `CE_MONITOR_DIRECTORIO`, como pasa en un mismo servidor; cada
  uno cuenta sus errores ([B53_MONITOR_Y_APAGADO.md](B53_MONITOR_Y_APAGADO.md)).
- **Errores al arrancar:** una variable mal escrita detiene el servidor con código 2 y una base que no acepta la conexión,
  con código 3, sea cual sea el número de procesos. Si un proceso cae después, se repone solo; si al reponerse la base no
  acepta la conexión, termina el servidor entero con código 3 y lo vuelve a levantar el contenedor (`--restart unless-stopped`)
  o el servicio que lo aloja.

## 5. Camino B · sin Docker (Python 3.12 + uv)

```bash
# 1. Obtener el código (rama/etiqueta que indique el equipo de desarrollo)
git clone https://github.com/seguimiento-control-entes-cali/control-entes.git
cd control-entes/backend

# 2. Instalar exactamente las versiones del archivo uv.lock (sin herramientas de desarrollo)
uv sync --locked --no-dev

# 3. Variables de entorno (archivo fuera del repositorio) y arranque
set -a; . /etc/control-entes/backend.env; set +a
uv run --no-dev python -m control_entes.servidor --host 127.0.0.1 --port 8000
```

Para dejarlo como servicio permanente (systemd u otro): por verificar con DATIC; el comando de arranque es el de arriba
y debe correr con un usuario sin privilegios.

## 6. HTTPS con proxy inverso

El backend habla HTTP simple dentro del servidor; **el proxy inverso** (nginx, Apache, IIS o el que use DATIC) pone el
certificado HTTPS y reenvía a `127.0.0.1:8000`. Ejemplo (nginx; por verificar contra el proxy real):

```nginx
location / {
    proxy_pass http://127.0.0.1:8000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_set_header X-Forwarded-Proto $scheme;
    # Tope del cuerpo de cada petición: ver la nota de abajo antes de fijar el valor.
    client_max_body_size 55m;
}
```

Tope de cuerpo: el propio backend corta con 413 las subidas de archivos que pasan de su límite: plantilla Word 5 MB
(`modules/catalogos/api/rutas.py:299`, `modules/catalogos/dominio/modelos.py:24`), PDF de soporte 10 MB al cerrar un requerimiento
(`modules/requerimientos/api/rutas.py:221`, `modules/requerimientos/dominio/modelos.py:30`), PDF de avance 10 MB y documento del
archivo documental 50 MB (`modules/planes/api/rutas_avances_documentos.py:174`, `:225`; `modules/planes/dominio/avances_documentos.py:40-41`).
En las demás, `core/tope_cuerpo.py` corta con 413 antes de leer: 2 MiB por defecto (`CE_TOPE_CUERPO_BYTES`), 23,5 MB en la
importación de planes y 48,8 MB en el histórico. Los depósitos de Supabase que el backend simula admiten 5, 10 y 50 MB (`core/almacen.py:200-254`; el límite
real de cada depósito en Supabase: por verificar en B-43). Por eso el ejemplo usa `55m`: un margen sobre el mayor tope de archivo (50 MB).
Es un valor de ejemplo para que DATIC lo ajuste: no se probó contra un nginx real. Con el proxy, una petición más grande se corta antes de llegar al backend.

Importante: uvicorn solo confía en las cabeceras `X-Forwarded-*` de las direcciones que se le indiquen; por defecto
`127.0.0.1` y `::1` (verificado en `uvicorn --help` de la versión instalada, 2-dic-2026). Si el proxy está en otro equipo
o en otro contenedor, defina la variable `FORWARDED_ALLOW_IPS` con **la dirección del proxy** (nunca `*` en producción).
Con Docker (camino A), aunque el proxy esté en el mismo servidor, dentro del contenedor la petición suele llegar desde
la puerta de enlace de la red de Docker y no desde `127.0.0.1`; qué dirección exacta ve el contenedor: **por verificar**
en el servidor (por ejemplo con `docker network inspect bridge`, campo `Gateway`).
**Dirección de quien se conecta (AD-36).** Solo se usa para el tope de peticiones sin sesión. Use UNA de las dos formas: si
uvicorn ya confía en el proxy (párrafo anterior), deje `CE_PROXIES_CONFIABLES=0`; si el proxy no tiene una dirección fija
(contenedores, Render), ponga el número exacto de intermediarios que agregan la cabecera. Uno de más dejaría que un cliente
inventara su dirección. Cuántos hay en la Alcaldía: **por verificar con DATIC**.
Con `FORWARDED_ALLOW_IPS=*` uvicorn creería la primera dirección de la cabecera, que escribe el cliente: el arranque lo ignora y lo avisa.
**En Render, dejar `CE_PROXIES_CONFIABLES=0` (H-12).** Su documentación no dice cuántos intermediarios agregan la cabecera. Un artículo suyo
dice que el tráfico pasa por Cloudflare y por sus balanceadores (<https://render.com/articles/how-render-handles-ddos-attacks>) y otro, que
Render agrega la dirección del visitante a lo que ya venía y que hay que comprobar cada caso
(<https://render.com/articles/how-to-proxy-analytics-through-your-own-domain>). Con 0 no se puede falsear nada. El efecto es pequeño: quienes no
tienen sesión válida pueden compartir un solo tope, y esas peticiones se rechazan de todos modos; a quien tiene sesión se le cuenta
aparte.

**Registros del proxy (AD-34).** El backend no recibe textos en la dirección, solo identificadores, la vigencia y el nombre de
una copia de seguridad. El proxy no debe guardar los cuerpos ni la cabecera `Authorization`.

La dirección que debe aparecer en `CE_ORIGENES_PERMITIDOS` es la de la **aplicación web** (no la del backend).

### 6.1 Proxy de SALIDA (si el servidor de la Alcaldía solo sale a internet por un proxy)

Con `CE_AUTH_MODO=jwks` el backend descarga las claves públicas de Supabase (`…/auth/v1/.well-known/jwks.json`) y, con
`jwks_con_respaldo`, consulta `…/auth/v1/user`. Lo hace con la biblioteca estándar de Python (`urllib`,
`backend/src/control_entes/core/supabase_auth.py:112-113`, `build_opener`), que **respeta las variables de entorno
`HTTPS_PROXY` y `NO_PROXY`** (observación O2 del validador de B-23). Comprobado el 5-dic-2026 en el equipo de
desarrollo con Python 3.12.16: con `HTTPS_PROXY=http://proxy.ficticio.test:3128` el abridor incluye un `ProxyHandler`
con `{'https': 'http://proxy.ficticio.test:3128', 'no': 'localhost'}` y `proxy_bypass('localhost')` da `True`.
Por tanto: si DATIC exige proxy de salida, defina `HTTPS_PROXY` (y `NO_PROXY` para las direcciones internas) en el
entorno del backend; si NO hay proxy, asegúrese de que esas variables no queden definidas por error en el servidor (el
backend enviaría por ahí la descarga de claves y, con el respaldo, el token del usuario). En Windows, sin variables,
Python también puede leer el proxy configurado en el sistema (por verificar en el servidor real). La conexión a la base
(`CE_BD_URL`, asyncpg) NO usa estas variables. Las llamadas a Storage y a las Edge Functions (`CE_ALMACEN_MODO`,
`CE_FUNCIONES_MODO`) usan `urllib.request.build_opener` (`core/almacen_supabase.py:155`; las funciones reutilizan esa misma
función, `core/funciones_supabase.py:41`), el mismo mecanismo que arriba, así que en principio también respetan `HTTPS_PROXY`; no se
probó con un proxy real (por verificar). Proxy real de la Alcaldía: **por verificar con DATIC**.

## 7. Ruta de salud

| Ruta              | Qué responde                         | Uso                                                                                                    |
| ----------------- | ------------------------------------ | ------------------------------------------------------------------------------------------------------ |
| `GET /salud`      | `200 {"estado":"ok","version":"…"}`  | «Vivo»: el proceso responde. Pública, no necesita sesión ni consulta la base (`main.py:76-84`). La usa el `HEALTHCHECK` del contenedor (`backend/Dockerfile:36-37`). |
| `GET /salud/lista` | `200 {"estado":"lista","base":"ok"}` · `503 {"estado":"no_lista","base":"falla"}` (con `Retry-After: 5`) · sin `CE_BD_URL`: `200 {"estado":"lista","base":"no_configurada"}` en desarrollo y prueba, **`503 {"estado":"no_lista","base":"no_configurada"}` en `produccion`** (8-dic-2026, §24, validado: `docs/backend/VALIDACION_PR_140.md` (repositorio privado control-entes-documentos); sin `Retry-After`) | «Listo» (AD-31, 8-dic-2026, validado: `docs/backend/VALIDACION_PR_139.md` (repositorio privado control-entes-documentos)): la base responde `select 1` con la conexión de `ce_app` en menos de 2 s (`main.py:94-130`, `core/bd.py:150-167`). Pública, sin sesión, sin versión ni detalles del error. Las peticiones simultáneas comparten una sola prueba y su resultado vale 1 s (`core/bd.py:170-201`): la ruta usa como mucho una conexión a la vez. Sin `CE_BD_URL` dice `no_configurada` (forma de arranque admitida: las rutas que usan la base responden 503); en `CE_ENTORNO=produccion` ese caso responde **503** (`main.py:122-125`), porque los balanceadores miran el código y no el cuerpo: una copia de producción sin base sale del reparto sola. Para el proxy y el monitor: solo `base = "ok"` es «listo para producción». |

El `HEALTHCHECK` del contenedor sigue mirando `/salud` (vivo) a propósito: si mirara `/salud/lista`, una caída de la
base marcaría el contenedor como dañado y un orquestador podría reiniciarlo sin que eso arregle nada. El proxy o el
monitor (B-53) usan `/salud/lista` para dejar de enviarle tráfico mientras la base no responda. Qué componentes más
debería revisar (claves JWKS cargadas, almacén, funciones): por decidir (AD-31 pedía también esos; hoy solo la base).

`version` sale del paquete (`core/config.py:88-93`); hoy `0.1.0` (`backend/pyproject.toml:3`). Mostrarla en una ruta
pública es el hallazgo AD-25 (riesgo bajo, `docs/backend/AUDITORIA_DATIC.md:95` (repositorio privado control-entes-documentos)); `/salud/lista` no la muestra.
Cualquier otra ruta sin sesión válida responde 401/403 (o 404 si no existe) en formato de error estándar
(`application/problem+json`) con un `id_peticion`; las que necesitan algo apagado responden 503 (sección 3). Desde
AD-41 (8-dic-2026, validado) el 404 de una dirección inexistente y el 405 de un método no admitido también salen en
español con ese mismo formato (`core/errores.py`, `detalle_en_espanol`).

### 7.1 Cabeceras de seguridad (AD-37, 8-dic-2026, validado: `docs/backend/VALIDACION_PR_139.md` (repositorio privado control-entes-documentos))

Toda respuesta del backend, también los errores (401, 403, 404, 405, 413, 422, 500, 503) y la respuesta previa de
CORS, lleva (`core/cabeceras_seguridad.py`, el intermedio más externo, `main.py:240-241`):

- `X-Content-Type-Options: nosniff`;
- `Referrer-Policy: no-referrer`;
- `Cache-Control: no-store` (si una ruta fija el suyo, se respeta).

La cabecera `server: uvicorn` no se envía: la apaga `control_entes.servidor`, que es el arranque del contenedor y
del camino B (sección 5).

`Strict-Transport-Security` (HSTS) **no** la pone el backend: solo tiene efecto sobre HTTPS y el HTTPS lo termina el
proxy de DATIC (sección 6). Debe ponerla el proxy, por ejemplo en nginx
`add_header Strict-Transport-Security "max-age=31536000" always;` (valor por acordar con DATIC; no se probó contra un
proxy real). Tampoco se pone `Content-Security-Policy`: el backend no sirve páginas (solo JSON y archivos como descarga);
la única es `/docs`, apagada en producción, que carga Swagger desde un CDN
(`fastapi/openapi/docs.py:79`, versión instalada) y se rompería con una política estricta.

## 8. Registros (logs)

- El backend escribe en la salida estándar **una línea JSON por petición** (más algunos eventos propios, como la apertura del pool,
  `core/bd.py:98`): hora (UTC), método, **plantilla** de la ruta,
  estado, duración, rol e `id_peticion`. Con Docker: `docker logs control-entes-backend`.
- **No** registra datos personales: ni parámetros de consulta, ni cuerpos, ni la cabecera `Authorization`, ni el
  mensaje de los errores internos.
- Cada respuesta trae la cabecera `X-Request-ID`; el mismo id sale en el registro y en el cuerpo de los errores: con
  ese número se rastrea un problema.
- Rotación y conservación de los registros: por verificar con DATIC.

### 8.1 Archivos que quedan sin registro en Storage (AD-39)

Un archivo se sube ANTES de escribir en la base (la base exige que ya exista). Si la base rechaza la operación (por
ejemplo, un ORFEO que ya se usó) o se corta la red a mitad, el archivo queda en el depósito sin que ningún registro lo
use. No daña nada: nadie lo ve en la aplicación (script 46: solo el administrador y quien lo subió) y ocupa espacio.

**Cómo se detectan.** (1) En los registros, los eventos `soporte_sin_borrar` y `archivo_de_planes_sin_borrar`. (2) Una
vez al mes, con esta consulta en el SQL Editor; solo lee:

```sql
select o.bucket_id as deposito, o.name as ruta, o.created_at as subido, o.owner as cuenta,
       exists (select 1 from public.audit_log a
                where a.accion = 'DELETE' and a.payload->>'soporte_path' = o.name) as en_papelera
  from storage.objects o
 where o.bucket_id in ('soportes', 'archivo')
   and o.created_at < now() - interval '1 day'
   and not exists (select 1 from public.requerimientos r
                    where o.bucket_id = 'soportes' and r.soporte_path = o.name)
   and not exists (select 1 from public.pm_avances v
                    where o.bucket_id = 'soportes' and v.soporte_path = o.name)
   and not exists (select 1 from public.archivo_documentos d
                    where o.bucket_id = 'archivo' and d.path = o.name)
 order by o.created_at;
```

Los de menos de un día no salen: pueden ser de una operación en curso. `en_papelera = true` es el soporte de un avance
eliminado que todavía se puede restaurar: **no se borra**. La consulta la prueba
`backend/tests/integracion/test_planes_avances_api.py` tal como está escrita aquí.

Esta es la versión corta, para la revisión mensual. Antes de proponer borrar algo use `supabase/consultas/pdf_sueltos.sql`, que
además reconoce lo que alguna vez tuvo registro o alguien descargó.

**Qué hacer con ellos: decisión pendiente de Erika y DATIC.** Recomendación: dejarlos (son pocos, y borrar un PDF no se
puede deshacer) y revisar la lista cada mes; si se decide limpiar, lo hace el administrador uno por uno desde el panel
de Storage, con la lista guardada como constancia y solo los de `en_papelera = false`. Nunca con un `delete` sobre
`storage.objects`: quita el registro y deja el archivo. No se propone una política que deje borrar soportes a las
cuentas de la aplicación: hoy ninguna puede, y eso protege la evidencia de las respuestas.

## 9. Actualizar y volver a la versión anterior

**Con Docker**
1. Anote la etiqueta que corre hoy (`docker inspect --format '{{.Config.Image}}' control-entes-backend`).
2. `docker pull …:sha-NUEVA`; detenga y borre el contenedor (`docker rm -f control-entes-backend`) y arranque el nuevo
   con el mismo archivo de variables y la etiqueta nueva.
3. Compruebe `GET /salud` (la `version` y el estado).
4. **Para volver atrás:** repita el paso 2 con la etiqueta anotada en el paso 1. Como las etiquetas `sha-…` no cambian,
   la versión anterior sigue disponible. Por eso no se recomienda arrancar siempre con `latest`.

**Sin Docker**
1. Anote el commit actual (`git rev-parse HEAD`).
2. `git fetch` y `git checkout <commit nuevo>`; `uv sync --locked --no-dev`; reinicie el servicio.
3. Volver atrás: `git checkout <commit anotado>`, `uv sync --locked --no-dev` y reiniciar.

**Con la base conectada:** el backend no cambia el esquema (sección 1), así que cambiar de versión del backend no exige
tocar la base. Los datos que los usuarios escribieron a través del backend quedan en la base y no se deshacen al volver
atrás. Si una versión nueva del backend necesita un script nuevo de `supabase/`, ese script se ejecuta aparte, con su
propia lectura previa y su reversa, según las reglas del repositorio.

## 10. Lo que falta (no da servicio todavía)

Fuente: `docs/backend/PLAN_CONSTRUCCION.md` (repositorio privado control-entes-documentos).

| Pendiente                                                                                                    | Estado y dónde está                                                                                                                                                                                                       |
| ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pruebas reales contra `control-entes-prueba` (B-43) | La parte de base de datos pasó (6 pruebas, flujo manual `.github/workflows/backend-prueba-real.yml`). Faltan el ingreso real con `aal2`, los archivos y las funciones del Supabase real. |
| Dónde se enciende el servicio de verdad, tamaño y copias (B-42)                                              | Preproducción provisional en Render con la base de prueba; el definitivo lo decide DATIC. |
| Prueba de carga con 80, 150 y 240 usuarios (B-44)                                                            | Cumple con los datos de hoy en 4 de 5 corridas y con 10 veces más; con 100 veces, el histórico completo no. En el servidor de prueba de Render, 240 usuarios cumplen con el volumen de hoy (§12.1). Falta medir el servidor definitivo (`docs/backend/PRUEBA_CARGA_B44.md` (repositorio privado control-entes-documentos) §8 y §12.1). |
| Validación de B-22c (rondas 2 a 4 del candado de SQL y del cambio de usuario por transacción) | Sigue `[~]`: «falta la validación por otro agente» (`docs/backend/PLAN_CONSTRUCCION.md:79` (repositorio privado control-entes-documentos); hallazgo AD-12, `docs/backend/AUDITORIA_DATIC.md:82` (repositorio privado control-entes-documentos)). |
| Rol `ce_app` en producción (B-53b)                                                                           | Requiere la aprobación expresa de la responsable (`docs/backend/PLAN_CONSTRUCCION.md:314` (repositorio privado control-entes-documentos)).                                                                                                                                                           |
| Conexión de la aplicación 3.0 al backend (bloque E)                                                          | Sin empezar: semana y media (8 días hábiles), cuatro grupos de módulos, con aprobación de la responsable por grupo (`docs/backend/PLAN_CONSTRUCCION.md:298-306` (repositorio privado control-entes-documentos), B-50 en `:310`; `docs/backend/CONVIVENCIA_SIN_RIESGO.md` (repositorio privado control-entes-documentos) §4).                                            |

Hasta entonces, instalar este backend sirve para ensayar el despliegue (descarga, arranque, HTTPS, vigilancia y vuelta
atrás), no para dar servicio a los usuarios.
