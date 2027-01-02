# Guía del paquete de entrega para DATIC

Para qué sirve: cuando le pidan «entregar todo», usted genera **un solo archivo .zip** con la aplicación completa (código,
app construida, base de datos, funciones, backend, manuales y expediente), revisado para que no lleve datos reales ni
claves, y con la huella de cada archivo para que DATIC compruebe que nada cambió por el camino.

Lo arma el programa `scripts/empaquetar-entrega.mjs`. Lo puede lanzar con un botón en GitHub (recomendado: el portátil no
trabaja) o en el equipo.

## 1. Cómo generarlo (botón en GitHub)

1. Entre a GitHub, repositorio `seguimiento-control-entes-cali/control-entes`, pestaña **Actions**.
2. A la izquierda, elija **«Paquete de entrega para DATIC»**.
3. Botón **«Run workflow»** → deje la rama `main` → **«Run workflow»**.
4. Espere a que el círculo quede en verde (unos minutos: corre las pruebas de la 3.0 y la construye).
5. Abra la ejecución y, abajo, en **Artifacts**, descargue `entrega-datic-<fecha>-<commit>`. Dentro está el `.zip`.
6. En el **resumen** de la ejecución queda escrita la huella SHA-256 del `.zip`: cópiela en el correo o el acta de entrega.

Para entregar, use siempre la rama `main`: el mismo flujo también corre solo en las solicitudes de cambios que tocan el
empaquetador, pero ese paquete es de prueba (se arma sobre la unión provisional del PR y se borra a los 7 días).
El artefacto lanzado a mano se guarda 90 días en GitHub. Si sale en rojo, no hay paquete: el resumen dice por qué (por ejemplo, un
archivo que no se puede entregar) y nada se publica ni se envía a ninguna parte.

### En el equipo (alternativa)

Con el repositorio al día y **sin cambios pendientes**: `node scripts/empaquetar-entrega.mjs`. Necesita las dependencias
de la 3.0 (`npm ci` dentro de `frontend/`). El resultado queda en `build/` (esa carpeta nunca se sube a GitHub).

**Documentos del repositorio privado.** El expediente técnico (PDF), `INSTALACION_Y_MIGRACION.md` y
`LIMITACIONES_Y_PENDIENTES.md` están desde el 2-ene-2027 en el repositorio PRIVADO
`seguimiento-control-entes-cali/control-entes-documentos` (misma ruta `docs/datic/…`). Para que el paquete los lleve, se da
la carpeta de una copia local de ese repositorio: `CE_DOCUMENTOS_PRIVADOS=../control-entes-documentos node
scripts/empaquetar-entrega.mjs`. Si falta uno de los tres, se detiene; pasan por la misma revisión de secretos, y el LEEME
anota el commit del privado. Sin la variable (así corre el botón de GitHub, porque el artefacto de un repositorio público
no debe llevar documentos privados), el paquete se arma sin ellos y el LEEME dice dónde están.

## 2. Qué contiene

| Carpeta | Qué es |
|---|---|
| `1-codigo-fuente/` | Todo el código del commit, sacado de git, sin `datos_privados/`, `pruebas-ramas/` ni archivos `.env` |
| `2-app-3.0/` | La 3.0 ya construida (la misma configuración con la que se publica), lista para copiar a un servidor web |
| `3-base-de-datos/` | El instalador de la base (`00_instalar_todo.sql`, comprobado igual al del repositorio), la versión «como producción» y los scripts que se ejecutan aparte |
| `4-funciones-supabase/` | Las 4 funciones del servidor (copias, cuentas, resumen semanal, avisos de planes) |
| `5-backend/` | El `Dockerfile`, la lista de variables (`.env.example`) y dónde está la imagen del contenedor |
| `6-documentos/` | Los 5 manuales (Word y PDF), las guías de despliegue, del servidor y de respaldos, y esta guía; el expediente técnico (PDF), `INSTALACION_Y_MIGRACION.md` y los pendientes solo si se da `CE_DOCUMENTOS_PRIVADOS` (sección 1) |
| `LEEME_ENTREGA.md` | El orden de instalación para la opción (a) y la (b), y la lista de variables y secretos: **solo los nombres**, dónde se ponen y quién los crea |
| `MANIFIESTO_SHA256.txt` | La huella de cada archivo; en Linux, DATIC la comprueba con `sha256sum -c MANIFIESTO_SHA256.txt` |

## 3. Qué revisa antes de entregar (si algo falla, no arma nada)

- Que lo empaquetado sea exactamente un commit (sin cambios a medio hacer).
- Que no haya claves secretas (`sb_secret_…`, la clave `service_role` u otro JWT, contraseñas dentro de una dirección,
  llaves privadas, tokens de GitHub o AWS). Usa las mismas excepciones revisadas del escáner de secretos de GitHub
  (`.gitleaks.toml`: la clave publicable y los JWT ficticios de las pruebas) y una lista corta de valores ficticios de
  las pruebas, uno por uno y por archivo (`PERMITIDOS_POR_ARCHIVO` en el programa).
- Que no haya copias de seguridad (`.json.gz`), archivos `.env`, carpetas de datos privados, llaves (`.pem`, `.key`…)
  ni Excel o CSV que no sean las 3 plantillas vacías aprobadas (se reconocen por su huella). Tampoco comprimidos (`.zip`, `.7z`,
  `.tar`, `.tgz`…) ni bases de datos sueltas (`.sqlite`, `.db`), que no se pueden revisar por dentro, salvo el paquete de
  SheetJS de las pruebas (`vendor/npm/xlsx-0.20.3.tgz`), aceptado por su huella.
- Que el instalador 00 esté al día.
- Que todas las variables y secretos que usa el código estén explicados en el LEEME (si aparece uno nuevo, se detiene).
- Al final, que el manifiesto y el `.zip` coincidan archivo por archivo.

Lo que **no** puede revisar por dentro: los PDF, las imágenes y las fuentes (no tienen texto legible). Los PDF se
generan de los documentos `.md` del repositorio, que sí se revisan. Los Word y Excel sí se abren y se revisan por dentro.

**Mismo commit, mismas huellas.** La única diferencia conocida: la 3.0 lleva escrita la fecha del día en que se
construye (`frontend/vite.config.ts:10`); si se arma otro día, cambian sus archivos, el manifiesto y el `.zip`.

## 4. Qué entregarle a DATIC

1. El `.zip` y, aparte (correo o acta), su huella SHA-256 del resumen de GitHub.
2. Nada más por correo. Los **secretos** (frase de las copias `RESPALDO_CLAVE`, clave del celular `ce_clave_celular`,
   contraseñas) **no van en el paquete**: se entregan en persona al custodio que designe DATIC, o DATIC crea los suyos
   en su instalación (cuadro de la sección 4 del `LEEME_ENTREGA.md`).
3. **No** entregar la carpeta del escritorio `Claves` ni nada de `datos_privados/`.
4. La demo y la app de prueba por roles (carpeta del escritorio «Control de Entes - Entrega DATIC», `Demo/`) no están en
   el paquete porque se arman en otras ramas; si DATIC las quiere, se entregan aparte (son datos ficticios).

## 5. Qué falta para la opción (b): instalarla en un servidor de la Alcaldía

Hoy **solo la opción (a) funciona sin desarrollo** (`docs/datic/INSTALACION_Y_MIGRACION.md:42` (repositorio privado control-entes-documentos)). Lo que el código amarra
hoy a Supabase en la nube, con su fuente:

| # | Qué amarra | Dónde está | Qué haría falta |
|---|---|---|---|
| 1 | **Dirección solo `https://<20 letras>.supabase.co`** (hallazgo L-54): con otra dirección la 3.0 no abre | `frontend/src/config/entorno.ts:62-63`; `scripts/mantener-activo.mjs:12`; `scripts/copia-externa.mjs:98`; `backend/src/control_entes/core/config.py:92` y `:231-233` | Aceptar una lista de dominios permitidos fijada al construir, con pruebas (`docs/datic/LIMITACIONES_Y_PENDIENTES.md` (repositorio privado control-entes-documentos), L-54; 1-2 días-persona según esa fila). Solo para B1 |
| 2 | **La clave pública debe ser `sb_publishable_…`** al publicar (la 3.0 acepta además una clave anónima antigua en formato JWT y rechaza la secreta) | `.github/workflows/publicar.yml:73-76`; `frontend/src/config/entorno.ts:64-70` | Por verificar qué formato de clave entrega un Supabase autoalojado (`docs/datic/INSTALACION_Y_MIGRACION.md` (repositorio privado control-entes-documentos) §2.2) |
| 3 | **Ingreso (Supabase Auth)**: contraseña, segundo factor, recuperación y enlaces | `frontend/src/datos/supabase/index.ts:340` (ingreso), `:361-365` (segundo factor), `:377` (recuperación), `:381` (enlaces); la base usa `auth.users` y `auth.uid()` (`supabase/01_schema.sql:46`, `:78`) | B1: lo trae Supabase. B2: hoy nadie valida contraseñas ni emite tokens; el backend solo los verifica (`docs/datic/INSTALACION_Y_MIGRACION.md:477` (repositorio privado control-entes-documentos)); diseño propuesto, sin implementar, en §5.2 |
| 4 | **Archivos (Supabase Storage)**: soportes, archivo y plantillas | `frontend/src/datos/supabase/index.ts:528`, `:852`, `:945`; políticas en `supabase/01_schema.sql:389-395` | B1: lo trae Supabase. B2: el backend tiene un adaptador de Storage apagado por defecto (`CE_ALMACEN_MODO`, `backend/.env.example`); falta un almacenamiento propio |
| 5 | **Funciones del servidor (Edge Functions, Deno)** | `frontend/src/datos/supabase/index.ts:221` y `:1219` (`functions.invoke`); las 4 funciones cargan `jsr:@supabase/supabase-js` (`supabase/functions/respaldo/index.ts:23`) y dos descargan `denomailer` de deno.land al arrancar (`supabase/functions/resumen-semanal/index.ts:21`; `avisos-planes/index.ts:20`) | B1: un servidor sin salida a internet necesita esas librerías en caché (por verificar, L-36). B2: rehacerlas en el backend |
| 6 | **Tareas programadas (`pg_cron` + `pg_net`)**: copia diaria | `supabase/21_programar_tareas_boveda.sql:17-18`, `:24-33`, `:57` | Por verificar que el Supabase autoalojado traiga esas extensiones (L-36); en B2, un programador del servidor |
| 7 | **Bóveda (Vault)**: dirección y clave de las tareas, clave del celular | `supabase/21_programar_tareas_boveda.sql:25-27`; `supabase/42_cifrado_celular.sql:57-61` | Por verificar en B1 (L-36); en B2, otro guardián de secretos y ajustar el 21 y el 42 |
| 8 | **El backend da servicio solo en parte**: la 3.0 lo usa hoy solo para el grupo «lectura» | `docs/backend/INSTALACION_SERVIDOR.md` §10 (`:399`) | Bloque E: encender los demás grupos, uno por día hábil, con aprobación por grupo (`docs/backend/GUIA_CONEXION_PASO_A_PASO.md` (repositorio privado control-entes-documentos) §3) |
| 9 | **Rol `ce_app` y `pg_net`** | `docs/datic/LIMITACIONES_Y_PENDIENTES.md` (repositorio privado control-entes-documentos), L-59 | Decisión de DATIC; `ce_app` ya está en producción |
| 10 | **Nunca se ha ensayado** una instalación autoalojada ni el instalador «como producción» en un proyecto vacío | `docs/datic/INSTALACION_Y_MIGRACION.md:50` (repositorio privado control-entes-documentos) («No probado»); `docs/datic/LIMITACIONES_Y_PENDIENTES.md` (repositorio privado control-entes-documentos), L-36 y L-56 | Un ensayo completo en un servidor de prueba antes de pasar datos |
| 11 | **Tareas de GitHub** que leen la dirección de producción | `scripts/copia-externa.mjs:98`; `scripts/mantener-activo.mjs:12` | Cambiar la dirección; `mantener-activo` solo existe por el plan gratuito y se puede apagar |
| 12 | **Correo SMTP** sin configurar | `docs/datic/LIMITACIONES_Y_PENDIENTES.md` (repositorio privado control-entes-documentos), L-11 | Cuenta de correo institucional de DATIC (`SMTP_USER`, `SMTP_PASS`) |

PostgreSQL con `pgcrypto` (`supabase/01_schema.sql:11`) no amarra: es una extensión estándar de PostgreSQL.

## 6. Pruebas del empaquetador

`tests/empaquetar-entrega.test.mjs` (corre con `npm test`): comprueba con archivos ficticios que se detiene ante cada
caso de la sección 3, que el `.zip` sale igual dos veces seguidas y que el manifiesto detecta un archivo cambiado, de
más o de menos.
