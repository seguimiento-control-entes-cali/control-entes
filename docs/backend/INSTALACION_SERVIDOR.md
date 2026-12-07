# Instalación del backend en el servidor · guía para DATIC

> **Para quién:** el equipo de DATIC de la Alcaldía. **Estado:** bloque A (esqueleto). El backend **todavía no se
> conecta a ninguna base de datos**: hoy solo responde que está vivo (`/salud`). Esta guía deja listo el servidor para
> cuando lleguen los bloques siguientes (ver «Lo que falta», al final).
> **Regla:** lo que depende del servidor de la Alcaldía y no se pudo comprobar dice **«por verificar»**.
> **Fecha:** 2-dic-2026 · **Autor:** agente implementador (Claude), a pedido de Erika.

## 1. Qué es y qué NO hace todavía

- Es un servicio web (FastAPI) que se instala en un servidor y escucha en el puerto 8000.
- Hoy ofrece una sola ruta pública: `GET /salud` → `{"estado":"ok","version":"0.1.0"}`.
- **No** guarda datos, **no** se conecta a Supabase ni a PostgreSQL, **no** necesita ninguna clave secreta.
- Las aplicaciones en uso (la 2.6.2 y la 3.0) **no dependen de él**: instalarlo o apagarlo no las afecta.

## 2. Requisitos del servidor

| Requisito | Detalle |
|---|---|
| Sistema | Linux x86_64 (recomendado). Windows Server: por verificar. |
| Memoria y CPU | Para el bloque A basta con 1 CPU y 512 MB. Para unos 80 usuarios simultáneos: por verificar con la prueba de carga (paso B-44). |
| Puerto | 8000 (dentro del servidor). Hacia afuera se publica solo por HTTPS (sección 6). |
| Salida a internet | Para instalar: sí (Docker Hub / ghcr.io o PyPI). En funcionamiento, el bloque A no necesita salir a ninguna parte. |
| Camino con Docker | Docker Engine o equivalente. Versión mínima: por verificar. |
| Camino sin Docker | Python 3.12 y `uv` 0.13.12 (las versiones con las que se probó). |
| Hora del servidor | Con la hora correcta (NTP). Los registros salen en UTC. |

## 3. Variables de entorno (solo nombres)

Están en `backend/.env.example` con su explicación. **Nunca** se escriben valores secretos en el repositorio.

| Variable | ¿Obligatoria? | Para qué sirve |
|---|---|---|
| `CE_ENTORNO` | Sí | `desarrollo`, `prueba` o `produccion`. En `produccion` no se ofrece `/docs` ni `/openapi.json`. |
| `CE_ORIGENES_PERMITIDOS` | Sí | Direcciones de la app web que pueden llamar al backend, separadas por comas. Sin comodines; en producción solo `https://`. |
| `CE_SUPABASE_URL` | No (bloque A) | Dirección del proyecto de Supabase (`https://<proyecto>.supabase.co`). |
| `CE_SUPABASE_CLAVE_PUBLICABLE` | No (bloque A) | La clave **publicable** (`sb_publishable_…`), la misma que ya es pública. |
| `CE_ALMACEN_MODO` | No (desde B-34) | `apagado` (por defecto: las rutas de archivos, plantillas y PDF de soporte, responden 503) o `supabase` (Supabase Storage **con el token de cada usuario**: las políticas de `storage.objects` deciden, como hoy en la 3.0; nunca con una clave de servicio). Con `supabase` hacen falta `CE_SUPABASE_URL` y `CE_SUPABASE_CLAVE_PUBLICABLE`; si faltan, el backend no arranca. Rutas y errores reales de Storage: por verificar en `control-entes-prueba` (B-43) antes de encenderlo (`DISENO_BACKEND.md` §18). |
| `CE_AUTH_MODO` | No | `apagado` (por defecto: el backend rechaza todo token), `jwks` (verifica la firma con las claves públicas del proyecto) o `jwks_con_respaldo` (además pregunta a Supabase Auth con caché corta). Necesita `CE_SUPABASE_URL` (y la clave publicable para el respaldo) (la biblioteca `pyjwt[crypto]` ya viene en la imagen desde el 5-dic-2026, `DISENO_BACKEND.md` §14.8). Los dos proyectos firman con ES256 (P-26 (1)): el modo indicado es `jwks`. No encender antes de confirmar `iss`/`aud` reales (P-26 (2)) y de la validación de B-23. Otras `CE_AUTH_*` (emisor, audiencia, JWKS, algoritmos, tiempos): ver `backend/.env.example`. |
| `CE_NIVEL_REGISTRO` | No | `DEBUG`, `INFO` (por defecto), `WARNING`, `ERROR` o `CRITICAL`. |
| `CE_BD_VERIFICAR_IDENTIDAD_POR_SENTENCIA` | No | `0` (por defecto) o `1`. SOLO `desarrollo` y `prueba`: comprueba el usuario de la base después de CADA consulta (cuesta una consulta más por sentencia, unas 2,3 veces más lento con 20 inserciones). En `produccion` el backend no arranca si está en `1`. La aplicación la aplica al armarse (`crear_app`) a todas las transacciones de usuario. |
| `CE_BD_URL` | No (desde B-24) | Conexión a la base con el rol `ce_app` (`supabase/37_rol_aplicacion.sql`): `postgresql://ce_app:<clave>@<servidor>:<puerto>/<base>`. **Es un secreto** (lleva la contraseña): solo en el entorno del servidor o el archivo de variables de Docker, nunca en el repositorio; el backend nunca la imprime. Sin ella el backend arranca, pero las rutas que necesitan la base responden 503. Si se pone y la base no acepta la conexión, o el rol no es `ce_app` (o es superusuario o tiene `BYPASSRLS`), el backend **no arranca**. Servidor, puerto y si se pasa por el pooler de Supabase: por verificar en B-43 (no se ha conectado a ningún Supabase). |

Protección: si cualquier variable `CE_*` trae una clave de servicio (`sb_secret_…`, el texto `service_role` o un token
con ese rol), el backend **se niega a arrancar** y dice cuál variable es (sin mostrar el valor).

Si falta algo, el arranque se detiene con un mensaje en español y código de salida 2, por ejemplo:
`Falta la variable CE_ENTORNO (valores: desarrollo, prueba, produccion)`.

## 4. Camino A · con Docker (recomendado)

La imagen se construye y se publica sola en GitHub cuando se une un cambio de `backend/` a `main`
(flujo `.github/workflows/backend.yml`). Nombre de la imagen: `ghcr.io/seguimiento-control-entes-cali/control-entes/backend`.
Etiquetas: `latest` (la más reciente) y `sha-<7 primeros caracteres del commit>` (una por cada versión).

Pendientes de verificar por Erika/DATIC (no se pudieron comprobar desde el equipo de desarrollo):
- que la primera publicación en `ghcr.io` haya ocurrido (aparece en la pestaña «Packages» del repositorio);
- que el paquete esté **visible** para el servidor: si el repositorio es público, el paquete puede quedar privado por
  defecto en GitHub; en ese caso hay que cambiar su visibilidad a pública o dar un token de solo lectura
  (`read:packages`) al servidor. **Por verificar** cuál prefiere DATIC.

Pasos (ejemplo; ajuste las rutas):

```bash
# 1. Descargar una versión concreta (mejor que latest, para poder volver atrás)
docker pull ghcr.io/seguimiento-control-entes-cali/control-entes/backend:sha-XXXXXXX

# 2. Crear un archivo de variables en el servidor (NO en el repositorio), por ejemplo /etc/control-entes/backend.env
#    con las variables de la sección 3.  Permisos: solo lectura para el administrador.

# 3. Arrancar
docker run -d --name control-entes-backend --restart unless-stopped \
  --env-file /etc/control-entes/backend.env \
  -p 127.0.0.1:8000:8000 \
  ghcr.io/seguimiento-control-entes-cali/control-entes/backend:sha-XXXXXXX

# 4. Comprobar
curl -fsS http://127.0.0.1:8000/salud
```

La imagen corre con un usuario sin privilegios (no `root`), trae una comprobación de salud interna
(`docker ps` muestra `healthy`) y no contiene ninguna clave.

## 5. Camino B · sin Docker (Python 3.12 + uv)

```bash
# 1. Obtener el código (rama/etiqueta que indique el equipo de desarrollo)
git clone https://github.com/seguimiento-control-entes-cali/control-entes.git
cd control-entes/backend

# 2. Instalar exactamente las versiones del archivo uv.lock (sin herramientas de desarrollo)
uv sync --locked --no-dev

# 3. Variables de entorno (archivo fuera del repositorio) y arranque
set -a; . /etc/control-entes/backend.env; set +a
uv run --no-dev uvicorn --factory control_entes.main:app_desde_entorno --host 127.0.0.1 --port 8000
```

Para dejarlo como servicio permanente (systemd u otro): por verificar con DATIC; el comando de arranque es el de arriba
y debe correr con un usuario sin privilegios.

## 6. HTTPS con proxy inverso

El backend habla HTTP simple dentro del servidor; **el proxy inverso** (nginx, Apache, IIS o el que use DATIC) pone el
certificado HTTPS y reenvía a `127.0.0.1:8000`. Ejemplo de lo que debe reenviar (nginx; por verificar contra el proxy real):

```nginx
location / {
    proxy_pass http://127.0.0.1:8000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_set_header X-Forwarded-Proto $scheme;
}
```

Importante: uvicorn solo confía en las cabeceras `X-Forwarded-*` de las direcciones que se le indiquen; por defecto
`127.0.0.1` y `::1` (verificado en `uvicorn --help` de la versión instalada). Si el proxy está en otro equipo o en otro
contenedor, defina la variable `FORWARDED_ALLOW_IPS` con **la dirección del proxy** (nunca `*` en producción).
Con Docker (camino A), aunque el proxy esté en el mismo servidor, dentro del contenedor la petición suele llegar desde
la puerta de enlace de la red de Docker y no desde `127.0.0.1`; qué dirección exacta ve el contenedor: **por verificar**
en el servidor (por ejemplo con `docker network inspect bridge`, campo `Gateway`).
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
(`CE_BD_URL`, asyncpg) NO usa estas variables. Proxy real de la Alcaldía: **por verificar con DATIC**.

## 7. Ruta de salud

| Ruta | Qué responde | Uso |
|---|---|---|
| `GET /salud` | `200 {"estado":"ok","version":"…"}` | Vigilancia: «el proceso está vivo». No necesita sesión ni consulta ninguna base. |
| `GET /salud/lista` | (aún no existe) | Llegará con el bloque B: comprobará que llega a la base. **No** se usará contra producción sin aprobación. |

Cualquier otra ruta responde 401/403/404 en formato de error estándar (`application/problem+json`) con un `id_peticion`.

## 8. Registros (logs)

- El backend escribe **una línea JSON por petición** en la salida estándar: hora (UTC), método, **plantilla** de la ruta,
  estado, duración, rol e `id_peticion`. Con Docker: `docker logs control-entes-backend`.
- **No** registra datos personales: ni parámetros de consulta, ni cuerpos, ni la cabecera `Authorization`, ni el
  mensaje de los errores internos.
- Cada respuesta trae la cabecera `X-Request-ID`; el mismo id sale en el registro y en el cuerpo de los errores: con
  ese número se rastrea un problema.
- Rotación y conservación de los registros: por verificar con DATIC.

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

En el bloque A no hay datos ni cambios de base: actualizar o volver atrás no pierde nada.

## 10. Lo que falta (no se instala todavía)

| Pendiente | Dónde está |
|---|---|
| Conexión a una base real (rol `ce_app`) | El código existe desde B-24 (`CE_BD_URL`) y se prueba solo contra PostgreSQL local con datos ficticios; contra `control-entes-prueba` necesita la aprobación de Erika y el script 37 ahí (B-40, B-43). |
| Validación real de la sesión (Supabase) | B-23, depende de la decisión P-01 (`PREGUNTAS_ABIERTAS.md`). |
| Módulos de negocio (requerimientos, planes, etc.) | Bloque C. |
| Dónde se enciende el servicio de verdad (servidor de la Alcaldía u otro), tamaño y copias | Bloque D (B-42), decisión de Erika con DATIC. |
| Conexión de la aplicación 3.0 al backend | Bloque E: en semana y media (8 días hábiles), cuatro grupos de módulos, con 2, 2, 3 y 1 días de uso real, vigilancia, informe diario y aprobación de Erika antes de encender cada uno (decisión del 5-dic-2026; `CONVIVENCIA_SIN_RIESGO.md` §4.3). |

Hasta entonces, instalar este backend sirve para ensayar el despliegue (descarga, arranque, HTTPS, vigilancia y
vuelta atrás), no para dar servicio a los usuarios.
