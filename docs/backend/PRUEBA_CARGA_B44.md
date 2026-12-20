# Prueba de carga del backend (B-44)

> **Estado (8-dic-2026):** herramienta, flujo de GitHub Actions y guardas **hechos, sin validar por otro agente**.
> La **parte 2** (base desechable) **sí se corrió** en Actions el 8-dic-2026: corrida 48091131296, commit `b0eaddb`,
> 9 trabajos (80/150/240 usuarios × volumen ×1/×10/×100), resultados en §8.2 y hallazgos en §8.3. La **parte 1**
> (`control-entes-prueba`, solo lectura) **sí se corrió** el 8-dic-2026 (7 corridas, resultados en §8.1) y la parte 2 se
> repitió con el commit `ccf4d49` (§8.2b). La parte 1 leyó `control-entes-prueba`; ninguna corrida tocó producción.
>
> **Estado (20-dic-2026):** la **parte 3** (servidor real de prueba en Render, solo lectura) **se corrió** con pocos datos
> (§12), con un volumen ficticio igual al de producción y con el de dentro de 5 años (§12.1). Con 240 usuarios y el volumen
> de **hoy**, cumple. Con el de **5 años**, pidiendo la lista completa del histórico cada vez, **no cumple** (p95 peor de
> 2,18 y 2,33 s; meta: menos de 2 s); pidiendo solo la vigencia en curso, o con la lectura condicional que usará la 3.0 al leer
> del backend (`ETag`/304), cumple. Los datos ficticios ya se **limpiaron** de `control-entes-prueba`.
> **El flujo está desactivado** y no se lanzan más cargas contra esa base hasta comprobar que la transferencia del plan
> gratuito se reinició (§4.3).
>
> Rama `feat/backend-b44-prueba-carga`. Paso B-44 de [PLAN_CONSTRUCCION.md](PLAN_CONSTRUCCION.md); diseño en
> [DISENO_BACKEND.md](DISENO_BACKEND.md) §8 («Concurrencia para unos 80 usuarios»); preguntas P28 y P25 de
> [`docs/LEY_1581_README.md`](../LEY_1581_README.md) (líneas 212 y 215) y P-06 y P-28 de
> [PREGUNTAS_ABIERTAS.md](PREGUNTAS_ABIERTAS.md).

## 1. En pocas palabras

* **Meta (decisión de Erika, 8-dic-2026):** el backend debe atender **240 personas a la vez** (3 veces las ~80 de hoy)
  con respuesta **menor de 2 segundos** por pantalla (B-00b). Se mide con **80, 150 y 240** usuarios.
* **Pregunta que responde:** ¿aguanta el **plan gratuito de Supabase** (Nano) o hace falta otro tamaño o el servidor de
  la Alcaldía? ¿Cuántas copias del backend y cuántas conexiones por copia?
* **Dos partes**, las dos en GitHub Actions (nunca en el portátil, nunca contra producción):
  1. **Concurrencia real, solo lectura,** contra `control-entes-prueba` (mismo plan Nano que producción) por el pooler.
  2. **Volumen y escrituras** en una base PostgreSQL **desechable** del propio runner, con datos ficticios ×1, ×10 y
     ×100 y verificación de la cadena de auditoría al final.

Datos del plan (documentación oficial de Supabase «Compute and Disk», leída por el coordinador el 8-dic-2026):

| Plan | CPU | Memoria | Conexiones directas máx. | Clientes del pooler máx. |
|---|---|---|---|---|
| Gratuito = **Nano** | compartida | hasta 0,5 GB | 60 | 200 |
| Micro (~10 USD/mes) | 2 núcleos ARM compartidos | 1 GB | 60 | 200 |

## 2. Qué se prueba y dónde

| | Parte 1 · «real» | Parte 2 · «local» |
|---|---|---|
| Base | `control-entes-prueba` (`znyodmfsuqegjhaknggt`), plan Nano | PostgreSQL 17.12 en un contenedor del runner, se destruye al terminar |
| Conexión | Pooler de Supabase en modo transacción (puerto 6543), rol `ce_app` (secreto `CE_PRUEBA_BD_URL`, el mismo de B-43) | Directa al contenedor, rol `ce_app` con contraseña aleatoria en memoria |
| Datos | Los que tenga la base de prueba (hoy muy pocos: §5) | Ficticios ×1, ×10 o ×100 del volumen de producción (`backend/tests/carga/sql/volumen_ficticio.sql`) |
| Operaciones | **Solo lectura** (solo `GET`) | Lecturas **y** escrituras: registrar acceso, crear y cerrar un requerimiento con PDF, reportar un avance |
| Backend | `control_entes.main:app_desde_entorno` **tal cual** se instala | El mismo, con el almacén de archivos simulado sobre la base (`tests/integracion/storage_en_base_local.py`) |
| Mide | Latencia real hasta el Nano por el pooler, límite de conexiones, comportamiento con 80/150/240 | Efecto del volumen (P28), espera por el candado de la auditoría `727001` (P25), `verificar_cadena_auditoria()` |
| Cuándo | A mano, con el secreto y las cuentas de §5 | A mano o con la etiqueta `prueba-carga` en una solicitud de cambios |

Archivos:

* `backend/tests/carga/ejecutar.py` — la herramienta (orquesta todo; `--help` explica cada opción).
* `backend/tests/carga/escenario.py` — las pantallas, sus peticiones y sus pesos.
* `backend/tests/carga/sesiones.py` — llave de prueba y JWKS local (§3).
* `backend/tests/carga/guardas.py` — las barreras contra producción.
* `backend/tests/carga/medicion.py` — percentiles, errores, peticiones por segundo y muestreo de conexiones.
* `backend/tests/carga/preparar_local.py`, `servidor_local.py`, `sql/volumen_ficticio.sql` — la parte 2.
* `backend/tests/carga/sql/cuentas_carga_prueba.sql` — preparación de la parte 1 (**no ejecutado**, §5).
* `.github/workflows/backend-carga.yml` — el flujo de Actions.
* `backend/tests/unit/test_carga_b44.py` — pruebas de las guardas, las sesiones, la medición y el flujo.

Herramienta: **sin dependencias nuevas**. Usa `httpx2` (ya en el grupo `dev` de `backend/pyproject.toml`), `asyncio`,
`asyncpg` y `uvicorn` (ya en las dependencias), y la ayuda de llaves de las pruebas de B-23 (`tests/ayudas_auth.par_ec`,
que usa `cryptography`, ya en `uv.lock` por `pyjwt[crypto]`).

## 3. Sesiones de prueba (sin cuentas ni contraseñas reales) y su guarda

**Cómo valida hoy el backend el token** (`backend/src/control_entes/core/supabase_auth.py`, B-23): con
`CE_AUTH_MODO=jwks` descarga las claves públicas del proyecto (JWKS) desde `CE_AUTH_JWKS_URL` (por defecto
`<CE_SUPABASE_URL>/auth/v1/.well-known/jwks.json`, `core/auth_config.py`), las guarda en memoria y las renueva cada
600 s sin bloquear a nadie; cada petición se verifica **localmente**: firma ES256/RS256, `iss`, `aud`, `role`,
`iat`, `nbf`, `exp` y `sub` (`supabase_auth.py`, `_verificar_local` y `_sesion_de`). El rol y la dependencia **no**
salen del token: se leen del perfil en la base (`core/perfiles_bd.py`).

**Cómo genera sesiones la prueba** (`backend/tests/carga/sesiones.py`):

1. En cada corrida se crea **en memoria** un par de llaves EC P-256 con un `kid` aleatorio (`carga-<16 hex>`). La llave
   privada no se escribe en disco ni se imprime y desaparece al terminar el proceso.
2. La llave **pública** se publica como JWKS en `http://127.0.0.1:<puerto>/jwks.json`, dentro del runner.
3. El backend arranca con `CE_ENTORNO=prueba`, `CE_AUTH_MODO=jwks` y `CE_AUTH_JWKS_URL` apuntando a ese JWKS local: es
   el **verificador real**, sin ningún atajo de código; solo cambia de dónde salen las claves.
4. Cada usuario virtual recibe un token con los mismos claims de Supabase (`iss` = `<proyecto>/auth/v1`, `aud` y
   `role` = `authenticated`, `aal` = `aal2`, `is_anonymous` = `false`) y el `sub` de una cuenta ficticia. Antes de
   empezar, la herramienta llama `GET /api/v1/identidad/yo` con cada cuenta y descarta las que no tengan perfil activo.

**Por qué es imposible activarlo en producción** (cuatro barreras independientes):

| Barrera | Dónde | Prueba que falla si se quita |
|---|---|---|
| Un JWKS `http://localhost` se rechaza con `CE_ENTORNO=produccion` (ya existía) | `core/auth_config.py`, `_url_permitida` | `tests/unit/test_carga_b44.py::test_jwks_local_con_produccion_no_arranca` (último caso) |
| **Nueva:** un JWKS local se rechaza si `CE_SUPABASE_URL` o `CE_BD_URL` nombran el proyecto de producción (`xnerfqmjgunqddpwpoep`), también escrito con `%`, aunque digan `CE_ENTORNO=prueba` | `core/auth_config.py`, `_toca_produccion` | `test_jwks_local_con_produccion_no_arranca` (tres primeros casos) |
| La herramienta se detiene antes de crear la llave si `CE_ENTORNO=produccion`, si cualquier variable `CE_*` nombra producción, si la parte 1 no trae la cadena de `control-entes-prueba` (misma guarda de B-43) o si la parte 2 no usa un servidor local | `tests/carga/guardas.py` | `test_guardas_*` y `test_la_fabrica_de_la_parte_2_se_niega_con_produccion` |
| El flujo de Actions vuelve a revisar la cadena (y oculta la contraseña) antes de instalar nada; la parte 1 nunca corre en solicitudes de cambios | `.github/workflows/backend-carga.yml` | `test_la_parte_real_nunca_corre_en_pull_request_y_es_la_unica_con_el_secreto` |

Límite de la barrera nueva (validación B-44, `VALIDACION_B44.md` §2): reconoce producción por su identificador en el
texto. Si un servidor tuviera `CE_ENTORNO` distinto de `produccion` y llegara a la base de producción por una
dirección IP o un dominio propio (sin el identificador), solo quedaría la primera barrera. Por eso la regla de
operación es que el servidor de producción **siempre** tenga `CE_ENTORNO=produccion`.

Además, un token firmado con la llave de prueba **no sirve en ningún otro lado**: ni Supabase ni otro backend conocen
esa llave (prueba: `test_el_verificador_real_acepta_el_token_de_prueba_y_rechaza_otra_llave`).

**Qué parte del costo real queda FUERA de la medición y cómo se estima:**

* **Verificar la firma:** queda DENTRO. En producción también se verifica localmente con la llave en memoria (mismo
  código, mismo algoritmo ES256).
* **Bajar el JWKS de Supabase Auth:** queda fuera (aquí se baja de 127.0.0.1). Ocurre **una vez cada 600 s por copia**
  (`jwks_intervalo_s`, `core/auth_config.py`) y nunca bloquea una petición (`DISENO_BACKEND.md` §14.3). Se estima
  con la parte 1, que mide 5 descargas del JWKS **público** de `control-entes-prueba` (dato «JWKS público… (ms)» del
  resumen): su costo repartido entre las peticiones de 10 minutos es despreciable. **Por medir.**
* **Respaldo `/auth/v1/user`** (`CE_AUTH_MODO=jwks_con_respaldo`): no se mide; no hace falta mientras el proyecto
  use claves asimétricas (P-26 (1) respondida). Si se encendiera, cada token nuevo costaría una llamada a Supabase Auth
  (caché de 30 s).
* **Ingreso, renovación del token y código de dos pasos:** los hace el navegador directamente con Supabase Auth, no el
  backend; no entran en esta prueba.

## 4. Cómo se dispara y cómo repetirla en otro servidor

### 4.1 En GitHub Actions

* **A mano:** Actions → «Backend · prueba de carga (B-44)» → *Run workflow*. Entradas: `parte` (local, real, ambas),
  `usuarios` (80, 150, 240), `duracion` (segundos de meseta; por defecto 300), `factor` (1, 10, 100), `workers`,
  `pool_max` y `cuentas` (solo parte real). **Requisito de GitHub:** el botón aparece cuando el archivo del flujo ya
  está en `main`; mientras viva solo en la rama no se puede lanzar a mano.
* **Con etiqueta (solo parte 2):** en una solicitud de cambios, poner la etiqueta `prueba-carga`. Corre la matriz
  completa: 80, 150 y 240 usuarios × volumen ×1, ×10 y ×100 (9 trabajos, de a 3 en paralelo, 300 s de meseta cada
  uno). No usa secretos y **no alarga** las solicitudes normales: sin la etiqueta no corre (`backend.yml` no se tocó).
* **Resultado:** cada trabajo escribe una tabla en el resumen de la ejecución (*Summary*) y el JSON completo en su
  registro (paso «Resultado completo (JSON)»).

### 4.2 En el servidor de DATIC (o cualquier equipo Linux con PostgreSQL de prueba)

Requisitos: Python 3.12 con `uv`, el repositorio, y un PostgreSQL 17 **de prueba** donde el usuario pueda crear bases y
roles. Desde `backend/`:

```bash
uv sync --locked
export CE_PG_ADMIN_URL=postgresql://postgres:<clave de prueba>@127.0.0.1:5432/postgres   # SOLO un servidor de prueba
uv run python -m tests.carga.ejecutar --parte local --usuarios 240 --factor 10 --duracion 300 \
       --workers 2 --pool-max 10 --salida resultado.json
```

Para la parte 1 contra la base de prueba de la Alcaldía, la guarda de hoy solo acepta `control-entes-prueba`: medir
contra otra base exige ajustar `tests/carga/guardas.py` con su propia regla (no se hace sin decisión).
`--pausa-min`/`--pausa-max` cambian el ritmo de cada usuario; `--exigir-criterio` hace que el comando termine con
código 3 si no se cumple §6 (útil para automatizar).

### 4.3 Antes de lanzar: estimar la transferencia

El plan gratuito de Supabase da **5 GB de transferencia de salida por ciclo a toda la organización**: prueba y producción
la comparten. El 20-dic-2026 iba en 5,288 GB (106 %), de los cuales producción usó solo 0,07 GB; el resto es casi todo de
`control-entes-prueba`. Por eso `backend-carga.yml` y `e2e-app-real.yml` están desactivados en GitHub. Regla:

1. Leer en el panel de Supabase (*Usage* → *Egress*) cuánto queda y cuándo termina el ciclo. El actual cierra el
   25-dic-2026: no activar los flujos antes del 26, y solo si el consumo aparece reiniciado.
2. Calcular **antes** de cada corrida: *lecturas de cada pantalla × tamaño de su respuesta*, y sumar. Ejemplo (cálculo, no
   medición): con el volumen de 5 años, 240 usuarios y `historico = completo`, unas 1.460 lecturas del histórico × 0,61 MB de
   promedio ≈ **0,9 GB en una sola corrida de 6 minutos**, sin contar las demás pantallas.
3. No lanzar si la suma de las corridas previstas no cabe con holgura en lo que queda. Producción va primero.
4. Para volumen o repeticiones, usar la parte 2 (base desechable del runner): no pasa por Supabase. Mientras el flujo
   esté desactivado, tampoco corre.
5. Al terminar, leer otra vez el consumo y anotarlo junto al resultado.

Ojo: según Supabase, quien ya agotó el periodo de gracia y vuelve a pasarse queda restringido sin una nueva espera
(https://supabase.com/docs/guides/platform/billing-faq, «Fair Use Policy»). Si ese periodo ya empezó o terminó: por
verificar en el panel.

El ejemplo sale de §12.1: 1.679 lecturas del histórico en 21.237 peticiones, llevadas a las 18.510 de la corrida completa;
43 usuarios de supervisión con 2.990.782 bytes y 197 de dependencia con 94.194 bytes.

## 5. Preparación de `control-entes-prueba` para la parte 1 (HECHA el 8-dic-2026; los pasos quedan para repetirla)

La parte 1 necesita cuentas **activas** en la base de prueba: el backend lee el rol del perfil, y sin perfil activo
todo responde 403 (`core/perfiles_bd.py`). Hoy la base de prueba tiene una sola cuenta, inactiva (CLAUDE.md, 7-dic:
invitación de prueba con perfil inactivo); **por verificar** al momento de correr. Pasos propuestos:

1. En el panel de `control-entes-prueba` (Authentication → Users → *Add user* → *Create new user*, con
   *Auto Confirm User*): crear 7 cuentas `carga.b44.{admin,alcalde,ci,sec1,enl1,sec2,enl2}@ficticio.test` con
   contraseña aleatoria. **Por verificar** que así no se envía ningún correo con el registro público cerrado.
2. Ejecutar `backend/tests/carga/sql/cuentas_carga_prueba.sql` en el SQL Editor de **prueba**: les da rol y
   dependencia, las activa y lista sus ids. Se detiene sin cambiar nada si la base tiene datos que no son de PRUEBA.
3. Pasar esos ids en la entrada `cuentas` del flujo. (No son secretos: sin la llave de la corrida no sirven para nada;
   igual quedan visibles en la ejecución, por eso son cuentas ficticias.)
4. Opcional, con otro «sí»: cargar volumen ×1 en prueba con `sql/volumen_ficticio.sql` (deja filas permanentes en la
   auditoría de prueba). Sin él, la parte 1 mide la red y el pooler con muy pocos datos y la parte 2 mide el volumen.

Deshacer: borrar las 7 cuentas en el mismo panel (requiere el «sí»; las filas de auditoría quedan).

## 6. Criterio de éxito y mezcla de uso

**Criterio (B-00b, por pantalla, en la meseta):** p95 **< 2 s** y **0 %** de respuestas 5xx o sin respuesta. Una
respuesta 4xx no es falla del servidor, pero se reporta por ruta (una 4xx alta indica un problema del escenario).

**Pantalla** = el grupo de peticiones que la 3.0 lanza a la vez al abrirla; su tiempo es el de la más lenta. Pesos
(estimación, **por verificar** con el uso real): requerimientos 30, planes 20, inicio 10 (perfil y catálogos),
histórico 10, directorio 8, detalle de un plan 6, actividad 5, supervisión 4 y auditoría 4 (solo admin, alcalde y
Control Interno), cruces 3. Parte 2 además: registrar acceso 3, crear y cerrar requerimiento 4 (admin y enlace),
reportar avance 3 (secretario y enlace).

**Ritmo:** cada usuario abre una pantalla, espera entre 3 y 7 s (al azar) y abre otra; todos entran en 60 s (rampa) y
luego se mide la **meseta** (300 s por defecto). Es más exigente que el uso real (una persona suele tardar más entre
pantallas). Cuentas: en la parte 2, un secretario y dos enlaces por dependencia más 2 administradores, 2 alcaldes y
3 de Control Interno (97 cuentas con las 30 dependencias del instalador); en la parte 1, las 7 de §5, repartidas en
turno entre los usuarios virtuales.

**Conexiones:** cada 2 s se cuenta en `pg_stat_activity` (solo lectura): sesiones totales, las de `ce_app`, las
activas y las que esperan un candado (y entre ellas el `advisory` de la auditoría). La cuenta incluye la conexión del
propio medidor. En la parte 1, si el pooler no deja leer esa vista, el resumen lo dice y la prueba sigue.

## 7. Qué NO mide esta prueba (dicho con claridad)

* **Storage y Edge Functions** (PDF de soportes, respaldos, correo, cuentas): en el runner están apagados (503) y su
  costo es de Supabase. En la parte 2 el cierre usa un doble de Storage sobre la base que **no** representa su costo.
* **La red real** entre los equipos de la Alcaldía y el servidor (el cliente de carga corre en el mismo runner que el
  backend). En la parte 1 sí está la red del runner (Estados Unidos) a Supabase (East US).
* **El navegador** (dibujar la pantalla, la 3.0 bajando todo por páginas) ni GitHub Pages.
* **Cuerpos en el tope de cada ruta** (2 MiB por defecto, importación 23,5 MB, histórico 48,8 MB; nota de B-44 en
  PLAN_CONSTRUCCION): **por hacer** en una ronda siguiente; hoy la mezcla usa cuerpos normales.
* **Varias máquinas:** todo (backend y cliente de carga) corre en un solo runner de GitHub, que comparten la CPU;
  núcleos y memoria del runner: **por verificar** en cada corrida (el flujo imprime `nproc` y `free -m`).

## 8. Resultados

### 8.1 Parte 1 · `control-entes-prueba` (Nano, pooler, solo lectura) · MEDIDO el 8-dic-2026

Condiciones: 7 cuentas ficticias `carga.b44.*@ficticio.test` (creadas por Erika en el panel de prueba el 8-dic) y el
secreto `CE_PRUEBA_BD_URL` (rol `ce_app`, pooler `aws-0-us-east-1`, puerto 6543). El backend y el generador de carga
corren en el MISMO runner de GitHub; la base es la de prueba en la nube (mismo plan Nano que producción). Rampa de
60 s y meseta de 300 s. Fuente: las corridas de Actions indicadas (resultados anotados el mismo día en el CLAUDE.md
del proyecto).

| Corrida | Commit | Usuarios | Workers × pool | p95 por pantalla (rango) | 5xx o sin respuesta (de cuántas) | Peticiones/s | ¿Cumple? |
|---|---|---|---|---|---|---|---|
| 48134639784 | 9a55415 (sin RS-1) | 80 | 1 × 10 | 9,7-10,4 s (p50 ~8,5 s) | 21 de 2630 | 8,56 | NO |
| 48160066007 | 2505b7b (con RS-1) | 80 | 1 × 10 | 8,1-9,4 s (p50 ~7 s) | 5 de 2984 | 9,75 | NO |
| 48163855876 | 2505b7b | 80 | 2 × 20 | 0,51-1,07 s | 0 de 6581 | 21,4 | **SÍ** |
| 48165457173 | 2505b7b | 150 | 2 × 20 | 10,5-11,5 s (p50 ~10 s) | 99 de 4519 | 14,63 | NO (atípica) |
| 48168539343 | 2505b7b | 150 | 2 × 20 | 0,11-0,25 s | 0 de 13 370 | 43,58 | **SÍ** |
| 48169931808 | 2505b7b | 150 | 2 × 20 | 0,69-1,0 s | 0 de 12 345 | 40,26 | **SÍ** |
| 48166960293 | 2505b7b | 240 | 2 × 20 | 0,13-0,26 s | 0 de 21 286 | 69,37 | **SÍ** |

Lectura:

* Con **1 copia del backend y 10 conexiones** no cumple ni con 80 usuarios (con y sin RS-1). La base de prueba llegó a
  26 conexiones en total y el backend usó 11 (su pool era de 10). Al pasar a **2 copias × 20 conexiones** la misma
  carga cumple. Como **se cambiaron a la vez las copias y el tamaño del pool**, estas corridas no permiten decir cuál
  de los dos cambios pesó más: la fila apunta al servidor del backend (proceso único y/o pool de 10) y no a la base,
  pero no se probó 2 × 10 ni 1 × 20 (por verificar).
* Con **2 copias y 20 conexiones por copia** cumplen 4 de las 5 corridas (80, 150, 150 y 240). La corrida 48165457173
  (150) no cumplió; su causa no está determinada (el backend y el generador comparten la CPU del runner: por verificar).
  Los textos de error de esa corrida son 503 «La base de datos no está disponible; intente de nuevo».
* **Recomendación para el servidor:** 2 procesos (`CE_PROCESOS=2`) y `CE_BD_POOL_MAX=20`. La memoria que exige cada
  proceso y el valor por defecto están en `INSTALACION_SERVIDOR.md` §4.1.

### 8.2 Parte 2 · base desechable (con escrituras) · MEDIDO el 8-dic-2026

Fuente: corrida de Actions **48091131296** (etiqueta `prueba-carga` en el PR #142, commit `b0eaddb`). Los 9
trabajos terminaron en verde; el trabajo queda en verde aunque no se cumpla el criterio, porque el flujo mide y no
bloquea.

Condiciones, iguales en los 9 trabajos:

* runner de GitHub con `nproc` = 4 y unos 16 GB de memoria (`free -m`: 15 982 MB);
* **1 copia del backend con pool de 10 conexiones**;
* rampa de 60 s, meseta de 300 s y pausa de 3 a 7 s entre pantallas;
* backend, cliente de carga y PostgreSQL 17.12 en la misma máquina.

Los tiempos van en segundos. La columna «p95 pantalla (peor)» es la pantalla de lectura con el p95 más alto.

| Usuarios | Volumen | p95 pantalla (peor) | p95 crear y cerrar | p95 reportar avance | 5xx/red (de cuántas) | Peticiones/s | Conexiones activas máx. / promedio (pool 10) | Esperas por candado (máx.) | `verificar_cadena_auditoria()` antes / después (s) | Cadena ok | ¿Cumple? |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 80 | ×1 | 0,629 (directorio) | 0,115 | 0,042 | 0 de 6983 | 22,76 | 5 / 1,02 | 0 | 0,008 / 0,011 | sí | **SÍ** |
| 80 | ×10 | 15,437 (directorio) | 14,37 | 9,732 | 512 de 3128 | 10,03 | 10 / 8,87 | 0 | 0,036 / 0,037 | sí | NO |
| 80 | ×100 | 16,165 (histórico) | 19,12 | 11,889 | 983 de 2747 | 8,76 | 10 / 9,2 | 0 | 0,19 / 0,174 | sí | NO |
| 150 | ×1 | 0,524 (directorio) | 0,093 | 0,04 | 0 de 13 413 | 43,83 | 8 / 1,55 | 0 | 0,007 / 0,011 | sí | **SÍ** |
| 150 | ×10 | 16,685 (histórico) | 19,177 | 12,975 | 2270 de 5167 | 16,48 | 10 / 9,33 | 0 | 0,037 / 0,038 | sí | NO |
| 150 | ×100 | 16,382 (histórico) | 16,841 | 11,492 | 3083 de 5150 | 16,46 | 10 / 9,37 | 0 | 0,168 / 0,174 | sí | NO |
| 240 | ×1 | 1,212 (histórico) | 1,026 | 0,261 | 0 de 20 556 | 67,05 | 10 / 4,36 | 0 | 0,006 / 0,011 | sí | **SÍ** |
| 240 | ×10 | 15,81 (histórico) | 17,848 | 12,708 | 4408 de 8315 | 26,75 | 10 / 9,29 | 0 | 0,025 / 0,025 | sí | NO |
| 240 | ×100 | 17,147 (directorio) | 17,745 | 13,362 | 6334 de 7898 | 25,13 | 10 / 9,4 | 0 | 0,298 / 0,296 | sí | NO |

**Tamaño de cada base**, según el conteo real al prepararla:

| Volumen | Requerimientos | Filas de histórico | Planes | Filas de auditoría | Preparación |
|---|---|---|---|---|---|
| ×1 | 204 | 3651 | 3 | 493 | de 1,0 a 1,4 s |
| ×10 | 2040 | 36 510 | 30 | 3427 | de 7,2 a 11,9 s |
| ×100 | 20 400 | 365 100 | 300 | 32 767 | de 22,7 a 43,5 s |

En los 9 trabajos la base se borró al terminar.

**Detalle por pantalla con el volumen ×1 (p95 en s):**

* Con 240 usuarios:

  | Pantalla | p95 |
  |---|---|
  | Requerimientos | 0,374 |
  | Planes | 0,3 |
  | Inicio | 0,279 |
  | Directorio | 1,193 |
  | Histórico | 1,212 |
  | Crear y cerrar | 1,026 |
  | Registrar acceso | 0,251 |

* Con 80 y 150 usuarios, ninguna pantalla pasó de 0,63 s.

**Respuestas 4xx (no son fallas del backend):**

* `plan_detalle`:
  * En la corrida medida, las cuentas de secretario y enlace pedían planes de otras dependencias, y el backend
    respondía 404/403 como debe. Ejemplo: 251 de 271 con 80 usuarios y volumen ×1.
  * La herramienta se corrigió en `372abcf`: cada cuenta pide solo planes que puede ver (todos para admin, alcalde
    y Control Interno; los de su dependencia para las demás).
  * **Por medir** de nuevo con esa corrección.
* `reportar_avance`:
  * La base rechaza un segundo avance mientras haya uno pendiente de validar: «Esta acción ya tiene un avance
    pendiente de validar» (`supabase/47_soporte_path_propio.sql:194`).
  * Con pocas acciones por dependencia, casi todos los intentos chocan con esa regla: 74 de 77 con 240 usuarios y
    volumen ×1.
  * Es la regla de negocio, no un error. Por eso, con ×1, el p95 de «reportar avance» mide sobre todo el rechazo y
    no la escritura completa.

### 8.2b Parte 2 repetida tras RS-1 y el script 49 · MEDIDO el 8-dic-2026 (noche)

Commit `ccf4d49` (main con RS-1, B-50 y el script 49 incluido en el 00). Misma máquina de Actions; **2 copias del
backend y 20 conexiones por copia**; 240 usuarios; rampa 60 s y meseta 300 s.

| Corrida | Volumen | p95 pantalla (peor) | 5xx (de cuántas) | Peticiones/s | Conexiones del backend máx. (activas) | ¿Cumple? |
|---|---|---|---|---|---|---|
| 48195219361 | ×10 (36 510 histórico, 2040 requerimientos) | 0,546 s (histórico) | 0 de 21 258 | 69,31 | 40 (5) | **SÍ** |
| 48196552958 | ×100 (365 100 histórico, 20 400 requerimientos) | 10,23 s (crear y cerrar); lecturas 6,5-9,8 s | 1667 de 14 760 | 48,18 | 40 (38 activas en el pico; promedio 6,6), hasta 6 esperando candado | NO |

* Las 366 respuestas 4xx de la corrida ×10 y 60 de la ×100 son la regla «Esta acción ya tiene un avance pendiente de
  validar» (esperadas, ver arriba).
* Comparación honesta con §8.2: el antes (×10, p95 15,81 s) se midió con 1 copia y 10 conexiones y sin RS-1 (commit
  `b0eaddb`, que no incluye `2505b7b`); el después (0,546 s) con 2 copias, 20 conexiones, RS-1 y el 49. **Se
  cambiaron cuatro cosas a la vez** (copias, pool, RS-1 y script 49), así que estas corridas no separan cuánto aporta
  cada una. Lo que sí hay de forma independiente es la medición del validador sobre el 49 (políticas RLS evaluadas
  fila por fila, docs/backend/SCRIPT_49.md).
* **Con ×100 todavía no cumple:** el backend llegó a 38 de sus 40 conexiones activas en el pico (promedio de activas
  6,6) y hubo hasta 6 sesiones esperando el candado de auditoría. Los errores de esa corrida son 503 «La base de datos
  no está disponible» y 500 «Error interno» (en histórico y en crear requerimiento). Siguiente tarea de rendimiento
  (por investigar: consultas sin paginar o sin índice a ese volumen, y la CPU compartida del runner).

### 8.2c Volumen ×100 corregido · MEDIDO el 18-dic-2026

Detalle, causa y corridas en `docs/backend/RENDIMIENTO_X100.md`. Causa: `GET /historico/radicados` de supervisión (lista
completa, 365 100 filas y 117,7 MB) se armaba fila por fila en Python y bloqueaba el bucle de eventos (6,7 s por
petición en frío). Ahora la arma PostgreSQL (1,8 s en frío, mismo contenido). Con ×100, 240 usuarios, 2 copias y 20
conexiones (corrida `50274524130`): 0 respuestas 5xx de 21 119 (antes 1667 de 14 760), 68,88 peticiones/s y p95 < 0,41 s
en 12 de 13 pantallas; el histórico queda en 2,067 s por las respuestas de 117 MB de supervisión (bajarlo exige cambiar
el contrato: por decidir). Con ×1 (corrida `50274565408`) cumple: p95 peor 0,051 s. Repetición del validador (`50283925242`, mismo
código): 0 5xx de 20 803, histórico p95 2,758 s y máx. 7,756 s (cerca del límite de 8 s por sentencia;
`docs/backend/VALIDACION_PR_226.md` §7).

### 8.2d Histórico por vigencia con ×100 · MEDIDO el 18-dic-2026

Detalle en `docs/backend/RENDIMIENTO_X100.md` §5. `GET /historico/radicados` acepta `vigencia`, `desde` y `limite`
(opcionales; sin ellos, la respuesta de siempre). Con supervisión pidiendo solo la vigencia en curso (19,55 MB en vez de
117,7 MB), ×100, 240 usuarios, 2 copias y 20 conexiones (corrida `50346883174`, opción `historico=por-vigencia`):
**CUMPLE**: 0 respuestas 5xx de 21 149, 68,97 peticiones/s, p95 peor pantalla 0,599 s (histórico; máx. 1,326 s). Antes
(`50283925242`, lista completa): histórico p95 2,758 s y máx. 7,756 s. Repetición del validador (`50354697298`,
mismo código): CUMPLE, 0 5xx de 21 072, histórico p95 0,681 s; la petición por vigencia de supervisión sola tuvo p95
1,49 s y máx. 2,138 s (`docs/backend/VALIDACION_PR_228.md` §6). La 3.0 todavía no pide por vigencia (lee de
Supabase): ese cambio va con la conexión al backend.

### 8.3 Hallazgos de la parte 2

1. **Con el volumen de hoy (×1) el backend cumple la meta de 240 usuarios** con 1 copia y 10 conexiones, en un
   runner de 4 núcleos:
   * 0 errores 5xx;
   * p95 de 1,212 s en la peor pantalla (histórico).

   El margen es corto: 1,2 s está por debajo de 2 s, pero no muy lejos. Directorio e histórico son las pantallas
   más lentas con todas las cargas.
2. **Con ×10 y ×100 no cumple con ninguna carga, ni siquiera con 80 usuarios.**
   * La causa es el volumen, no la cantidad de usuarios: con 80 usuarios y ×10 ya hay 512 respuestas 5xx.
   * El pool queda lleno: 10 de 10 conexiones activas, con promedio cercano a 9.
   * Las demás pantallas esperan conexión. Por eso inicio, planes y requerimientos también suben a 7-10 s.
3. **Qué lo causa: COMPROBADO por el validador con `explain analyze` (`docs/backend/VALIDACION_B44.md` §4).**

   En esas corridas, los registros del servidor muestran «canceling statement due to statement timeout». Es el
   límite de 8 s por sentencia (`backend/src/control_entes/core/contexto_bd.py:75`). El contexto del error está en
   `current_rol()`/`current_dep_name()` y aparece en las dos consultas que leen **todo** el histórico:
   * `backend/src/control_entes/modules/historico/infraestructura/repositorio_bd.py:48-53`: lee toda la tabla, sin
     límite ni páginas, ordenada por id;
   * `backend/src/control_entes/modules/directorio/infraestructura/repositorio_bd.py:26-27`: recorre el histórico
     agrupado por organismo.

   La política `hist_read` (`supabase/00_instalar_todo.sql:504-508`) llama a `current_rol()` y `current_dep_name()`
   sin el patrón `(select …)`. (Las dos consultas leen `historico_requerimientos`; la política `dir_read`, `:575-576`,
   es de la tabla `directorio`, de 30 filas, y no influye.)
   * Comprobado (validador, base local ×10, 36 510 filas): PostgreSQL llama `current_rol()` UNA VEZ POR FILA (36 512
     llamadas con admin; 73 022, más 36 511 de `current_dep_name()`, con un secretario). Sin carga, leer el histórico
     tarda 0,96 s (admin) y 2,17 s (secretario); la consulta de organismos, 0,92 s y 3,56 s. Con la misma política
     escrita con `(select …)` las funciones se llaman de 1 a 4 veces y las cuatro bajan a 89, 18, 33 y 19 ms.
   * La 3.0 hace hoy la misma consulta contra Supabase. Si el histórico crece 10 veces, la 3.0 tendría el mismo
     problema (**por verificar**).
4. **Auditoría (P25 y P-28):**
   * En los 9 trabajos la cadena quedó íntegra antes y después (`ok`).
   * En ninguna de las ~185 muestras por trabajo hubo sesiones esperando un candado, ni el de auditoría `727001` ni
     otro.
   * Verificar la cadena entera tardó 0,3 s como máximo, con 32 767 filas (×100).

   Con estos datos, **el candado de auditoría no es el cuello de botella**, y todavía no hace falta verificar la
   cadena por tramos.

## 9. Qué debe hacer DATIC

Con lo medido hasta hoy (parte 2 en §8.2 y §8.2b; parte 1 en §8.1):

1. **Plan de Supabase (P-06, F-1).** **Por decidir** con DATIC. Dato nuevo (§8.1): contra `control-entes-prueba` (Nano)
   y con 2 copias × 20 conexiones, 4 de 5 corridas cumplieron con 80, 150 y 240 usuarios; una de 150 no. La regla:
   * Si cumple §6 con 240 usuarios en Nano, el plan gratuito alcanza para la carga. No alcanza para la garantía de
     servicio ni para las copias del proveedor (hallazgo F-1).
   * Si no cumple, se repite con otros `workers`/`pool_max`.
   * Si aun así no cumple, hay que pasar a un tamaño mayor (Micro u otro) o instalar la base en el servidor de la
     Alcaldía, y repetir la prueba allí (§4.2).
2. **Tamaño del servidor del backend.**
   * Lo medido en la base desechable del runner (§8.2): con el volumen de hoy, **1 copia del backend con 10
     conexiones** atiende 240 usuarios con p95 de 1,2 s. Contra `control-entes-prueba` (§8.1) esa misma configuración
     NO cumplió ni con 80 usuarios. La máquina tenía 4 núcleos y 16 GB, compartidos con la base y el cliente de carga.
   * Recomendación inicial: 2 núcleos y 2 GB con 2 copias, para tener margen y no depender de una sola copia. Es
     una estimación, **por verificar** en el servidor real con §4.2.
3. **Copias (workers) y conexiones (pool).**
   * La suma `copias × CE_BD_POOL_MAX` no debe pasar del límite del pooler (200 clientes en Nano y Micro) ni dejar
     sin aire a las demás conexiones (60 directas).
   * Valor inicial: 2 copias × 20 (la configuración que cumplió en §8.1); 2 × 20 = 40 conexiones, dentro de los 60
     directos y los 200 clientes del pooler.
   * Con ×1 y 240 usuarios el máximo medido fue 10 activas (promedio 4,36): el pool de 10 se llenó en algún
     momento. Con 2 copias × 10 queda margen.
4. **Antes de que el histórico crezca (ver §8.3).**
   * Más conexiones o más copias **no** resuelven el volumen ×10, porque cada consulta del histórico pasa de 8 s.
   * Hace falta una corrección de diseño, con su propio script numerado, prueba y validación. No es tarea de DATIC
     sino del equipo, pero DATIC debe saberlo. La corrección incluye:
     * páginas en `/historico/radicados` y en el directorio, en vez de leer toda la tabla;
     * el patrón `(select public.current_rol())` en la política `hist_read` (la que pesa, medido por el validador) y,
       por coherencia, en `dir_read`;
     * un índice por `organismo`.
   * Después, repetir esta prueba con ×10 y ×100.
   * Hoy el histórico de producción tiene 3651 filas (el ×1): **no bloquea la puesta en marcha**, pero sí el
     crecimiento.
5. **Proxy de la Alcaldía.** Debe:
   * permitir los topes de cuerpo del backend (`CE_TOPE_CUERPO_BYTES`: 2 MiB por defecto, importación 23,5 MB,
     histórico 48,8 MB);
   * mantener conexiones vivas (keep-alive);
   * esperar al menos 30 s por petición (el tiempo que usa la prueba).
6. **Auditoría (P25 y P-28).** Con lo medido (§8.3, punto 4) se mantienen los valores provisionales:
   * el candado `727001` no produjo esperas;
   * la verificación completa tarda menos de 0,3 s, con 100 veces el volumen de hoy.

## 10. Ensayo local muy pequeño (8-dic-2026)

**Corrido** el 8-dic-2026 a las 16:05 UTC, en el portátil. Era solo para comprobar que la herramienta funciona de
punta a punta: no mide capacidad.

Condiciones:

* 5 usuarios, rampa de 5 s, meseta de 20 s y pausa de 1 a 2 s;
* volumen ×1, con PostgreSQL 17 local en el puerto 54329;
* bajo el candado que comparten los agentes, después de esperar unos 65 minutos a que lo soltaran otros agentes.

Salida real (resumen):

* «Base lista en 15.9 s», con 204 requerimientos, 3651 filas de histórico, 493 de auditoría y 97 cuentas usables.
* «Cumple el criterio: SÍ»: 89 peticiones en la meseta (4,13 por s), 0 respuestas 5xx y 0 respuestas 4xx.
* El peor p95 fue el de directorio, 0,827 s; el de histórico, 0,615 s.
* Cadena de auditoría `ok` antes y después: 493 filas, 0,053 s / 0,065 s.
* `salida=0`.

Lo que **no** cubrió este ensayo:

* En 20 s con 5 usuarios **no salió ninguna escritura** (el volumen quedó igual antes y después). Las escrituras sí
  se midieron en Actions (§8.2).

Después del ensayo, el servidor local no tiene ninguna base `ce_carga_*`: la base desechable se borró
(`psql … select datname from pg_database`).

## 11. Por verificar

* Parte 1 contra `control-entes-prueba`: HECHA el 8-dic-2026 (§8.1). Repetida con el backend en el servidor de prueba de
  Render, no en el runner: HECHA el 19 y el 20-dic-2026 (§12 y §12.1).
* CPU y memoria del servidor de Render durante la carga (panel, *Metrics*): sin leer (§12.1).
* Limpiar de `control-entes-prueba` los datos ficticios de 5 años: HECHO el 20-dic-2026 (§12.1).
* Cuánta transferencia de Supabase gasta de verdad cada corrida: sin medir (§4.3).
* El pooler de Supabase SÍ dejó a `ce_app` leer `pg_stat_activity`: las 7 corridas de §8.1 traen conteo de
  conexiones (`error: null`).
* Que la corrección `(select …)` de `hist_read` (medida por el validador, sin carga) quite también las respuestas 5xx
  con carga ×10 y ×100: repetir la parte 2 con el script que la aplique.
* Repetir la parte 2 con la corrección de `plan_detalle` (`372abcf`) y, más adelante, con 2 copias del backend.
* Los pesos de la mezcla contra el uso real.
* Cuerpos en el tope de cada ruta (§7).
* Validación por otro agente (CLAUDE.md, regla 4): hecha el 8-dic-2026, `docs/backend/VALIDACION_B44.md`.

## 12. Parte 3 · servidor REAL de prueba en Render (solo lectura) · MEDIDO el 19-dic-2026

**Para qué.** Las partes 1 y 2 levantan el backend DENTRO del runner de GitHub (el generador y el backend comparten
CPU, §11). Antes de encender el servidor propio para todos hay que medir el servidor de verdad:
`https://control-entes-backend-prueba.onrender.com` (Render Starter, 0,5 CPU y 512 MB; lee `control-entes-prueba`;
`CE_AUTH_MODO=jwks`, verifica la firma ES256 del token de Supabase de prueba). Meta: 240 usuarios a la vez, p95 < 2 s.

**Cómo se lanza.** Primero, la estimación de §4.3 (hoy el flujo está desactivado). Actions → «Backend · prueba de carga (B-44)» → Run workflow (el archivo debe estar en `main`):

| Entrada | Valor |
|---|---|
| `parte` | `render` |
| `usuarios` | `80`, luego `150`, luego `240` (una corrida cada vez; revisar cada una antes de la siguiente) |
| `duracion` | `300` (meseta; la herramienta se niega si la corrida no termina 5 min antes de que venza el token) |
| `historico` | `completo`, `por-vigencia` o `condicional` (qué hace cada uno: §12.1) |
| `url_render` | por defecto `https://control-entes-backend-prueba.onrender.com` |

`factor`, `workers`, `pool_max` y `cuentas` no se usan en esta parte (los procesos y conexiones son los del servidor).
En el equipo: `uv run python -m tests.carga.ejecutar --parte render --usuarios 80 --duracion 300` (con las mismas
variables que el flujo).

**Qué hace, en orden** (`backend/tests/carga/ejecutar.py`, `_correr_render` y `_carga_render`; reglas en
`backend/tests/carga/render.py` y `backend/tests/carga/guardas.py`):

1. Guardas, ANTES de cualquier petición: la dirección debe ser `https://<servicio>.onrender.com`, sin usuario, puerto,
   ruta ni consulta, con «prueba» o «ensayo» en el nombre y sin «prod», y el servicio debe estar en la lista CERRADA
   `SERVICIOS_RENDER_PERMITIDOS` de `guardas.py` (hoy solo `control-entes-backend-prueba`; el servicio de ensayos del
   paso b3 se agrega con su nombre exacto cuando exista). Así ningún servicio ajeno con «prueba» en el nombre recibe los
   tokens. Ni la dirección ni ninguna variable `CE_*` puede nombrar el proyecto de producción (también codificado con
   `%`); la clave debe ser la PUBLICABLE de prueba.
2. Inicia sesión UNA vez por cuenta ficticia del robot E2E (secretario, enlace, Control Interno, alcalde; el Super
   administrador solo si está `CE_E2E_TOTP_ADMIN`, con el segundo paso TOTP; si falla, se mide sin él). Solo
   `@ficticio.test`. Cada token se oculta con `::add-mask::` apenas llega y nunca se imprime; las claves de
   `CE_CARGA_RENDER_CUENTAS` también se ocultan una por una (GitHub oculta el JSON entero, no cada clave). El emisor
   del token debe ser control-entes-prueba. Si el segundo paso o el emisor fallan, la sesión que ya se abrió se cierra
   antes de detenerse.
3. Comprueba el servidor: `/salud` con el commit desplegado (si no, se detiene), `/salud/lista` con la base «ok» y un
   `GET /api/v1/identidad/yo` por cuenta. **Un 401 detiene todo** con el mensaje «no acepta los tokens de
   control-entes-prueba»: el servidor no verifica con las llaves de prueba (y por eso un servidor de producción, que
   verifica con las de producción, nunca recibiría la carga).
4. Reparte los tokens entre los usuarios virtuales (usuario n → cuenta n mod cuentas; cada cuenta con ⌊u/c⌋ o ⌈u/c⌉
   usuarios) y lanza la mezcla de LECTURAS del §6 (sin escrituras: el cliente que habla con Render rechaza cualquier
   método que no sea GET antes de enviarlo).
5. Cierra SOLO las sesiones de esta corrida (`/auth/v1/logout?scope=local`), también si algo falla.
6. Comparte la cola de GitHub con el robot E2E (`concurrency: e2e-app-real`): usan las mismas cuentas y no corren a
   la vez. Nunca corre en una solicitud de cambios.

**Ojo con el tope por persona (AD-36).** Con pocas cuentas, muchos usuarios virtuales gastan la MISMA reserva. El tope
por defecto es 600 peticiones por minuto por persona (`backend/src/control_entes/core/config.py`, `ConfigLimites`);
las variables de Render no lo cambian (por verificar en el panel). Con la mezcla del §6 (≈ 1,5 peticiones por pantalla
y una pantalla cada 5 s en promedio): 80 usuarios en 4 cuentas ≈ 360 por minuto por cuenta (cabe); 150 ≈ 684 y 240 ≈
1.080 (NO caben). La herramienta lo calcula y avisa antes de la carga, y si hubo respuestas 429 marca la corrida como
**no válida** (midió el tope, no el servidor). Para 150 y 240 hacen falta más cuentas ficticias: el secreto opcional
`CE_CARGA_RENDER_CUENTAS` (JSON `[{"correo": "…@ficticio.test", "clave": "…"}]`; solo cuentas ficticias activas de
control-entes-prueba). Con 8 cuentas, 240 usuarios ≈ 540 por minuto por cuenta.

**Riesgos y cómo se recupera.**

* El servidor de prueba tiene 0,5 CPU y 512 MB. Si no tiene `CE_PROCESOS` (por verificar en el panel), corre con UN
  proceso (`backend/src/control_entes/servidor.py`, `PROCESOS_POR_DEFECTO = 1`); en la parte 1, con 1 copia y 10
  conexiones, no se cumplió ni con 80 usuarios, y con 2 copias × 20 conexiones sí (§8.1; recomendación
  `CE_PROCESOS=2` y `CE_BD_POOL_MAX=20`). Con ×100, una respuesta de 117 MB del histórico completo de supervisión sube
  el proceso a ~390 MB y en Render Starter no caben dos a la vez (RENDIMIENTO_X100.md, líneas 147-150); con el volumen
  de `control-entes-prueba` (pequeño) no debería pasar, pero si la memoria se agota, Render reinicia el servicio solo (por verificar en sus registros) y la corrida mostrará respuestas 5xx o sin
  respuesta mientras vuelve.
* Es el servidor de PRUEBA: la 3.0 publicada no lo usa (sin `backendUrl`), así que una caída no afecta a los usuarios.
  Si no vuelve solo: panel de Render → Manual Deploy → «Deploy latest commit» o «Restart service».
* La carga cuenta en el plan de Render (ancho de banda) y en `control-entes-prueba` (Nano, plan gratuito).

**Resultados (19-dic-2026, flujo lanzado desde main fd05979; servidor con el commit 9243dfd; 300 s de meseta tras
60 s de rampa; histórico completo; 17 cuentas ficticias usables: 7 secretario, 7 enlace, 1 Control Interno, 1 alcalde y
1 Super administrador, es decir, las 5 del robot E2E + 12 de `CE_CARGA_RENDER_CUENTAS`; 0 respuestas 429). El servidor
corre con UN proceso solo si el panel de Render no tiene `CE_PROCESOS` (la lista de variables anotada el 8-dic no la
trae; por verificar en el panel: los registros de la prueba no muestran el número de procesos).**
Las tres CUMPLEN (p95 < 2 s y 0 % de 5xx en todas las pantallas):

| Usuarios | Ejecución | Peticiones (por s) | 5xx / 4xx | p95 peor pantalla | Máximo | Peticiones/min por cuenta (estimación de la herramienta, peor caso; promedio medido) |
|---|---|---|---|---|---|---|
| 80 | 50489268569 | 7.080 (23,1) | 0 / 0 | 0,337 s (inicio) | 0,491 s | ~90 (≈ 83) |
| 150 | 50489993705 | 13.496 (44,0) | 0 / 0 | 0,143 s (planes) | 0,322 s | ~162 (≈ 159) |
| 240 | 50490712831 | 21.451 (69,9) | 0 / 0 | 0,324 s (plan_detalle) | 1,102 s (requerimientos) | ~270 (≈ 252) |

Con 240 usuarios, p50 de 0,086-0,146 s y p99 de 0,345-0,596 s según la pantalla. Con 80 usuarios el p95 de la peor
pantalla (0,337 s) salió más alto que con 150 (0,143 s); la causa no se midió (hipótesis: servidor sin calentar; por
verificar). La estimación por cuenta es la que calcula la herramienta (⌈usuarios/cuentas⌉ × pantallas por minuto ×
peticiones por pantalla); el promedio medido es peticiones de la meseta ÷ 17 cuentas ÷ 5 minutos. Además, la
comprobación previa (paso 3) pasó con las 17 cuentas (5 roles) y las tres corridas terminaron sin 401 (un 401 las habría
detenido, paso 3): el servidor con `CE_AUTH_MODO=jwks` ACEPTA tokens reales de control-entes-prueba (prueba positiva de
jwks). El registro imprime `identidad/yo` con 200 solo para Control Interno y enlace; para los otros roles la prueba es
que la corrida no se detuvo.

**Límites de esta medición (por verificar antes de encender para todos).** (1) `control-entes-prueba` tiene muy pocos
datos (la cifra «histórico 2 filas el 19-dic» está por verificar: no consta en el repositorio ni en los registros; lo que sí
consta es que `GET /historico/radicados` devolvió 772 bytes por petición en la calibración; producción tiene 3.651
filas, CLAUDE.md y `EJECUCION_SCRIPT_49.md:97`): las respuestas son mucho más pequeñas que las de producción. Esta
medición NO prueba nada sobre producción: el servidor de Render de prueba lee `control-entes-prueba`. El volumen de
producción (×1) se midió en la parte 2 con el backend en el runner, no en Render. Antes de encender en producción
conviene repetir 240 contra el servidor de producción con datos reales, o cargar en `control-entes-prueba` un histórico
ficticio del tamaño de producción (esto último, HECHO: §12.1). (2) La memoria del servidor no se midió (Render la muestra en Metrics). (3) Solo
lecturas: las escrituras se midieron en la parte 2.

### 12.1 Repetir la parte 3 con un volumen FICTICIO igual al de producción, hoy y a 5 años · MEDIDO el 19 y el 20-dic-2026

#### Resultados

Ocho corridas del flujo «Backend · prueba de carga (B-44)», parte `render`, lanzadas desde `main`: 300 s de meseta tras
60 s de rampa, solo lecturas, 17 cuentas ficticias (7 secretario, 7 enlace, 1 Control Interno, 1 alcalde y 1 Super
administrador). En todas, **0 respuestas 5xx o sin respuesta, 0 respuestas 4xx y 0 respuestas 429**. Cifras leídas de los
registros de GitHub Actions el 20-dic-2026; hora de inicio en Colombia.

| Volumen (filas del histórico) | Usuarios | Histórico | Ejecución | Inicio | Commit del servidor | Peticiones (por s) | p95 peor pantalla | Máximo | ¿Cumple? (p95 < 2 s) |
|---|---|---|---|---|---|---|---|---|---|
| Hoy (3.651) | 240 | completo | 50512120647 | 19-dic 11:37 a. m. | 9243dfd | 21.415 (69,9) | 0,409 s (supervision) | 0,745 s | **Sí** |
| Hoy (3.651) | 240 | por-vigencia | 50512863968 | 19-dic 11:45 a. m. | 9243dfd | 21.559 (70,3) | 0,331 s (planes) | 0,873 s | **Sí** |
| 5 años (8.651) | 80 | completo | 50585462697 | 20-dic 12:21 a. m. | fd2701b | 7.198 (23,5) | 0,409 s (historico) | 0,622 s | **Sí** |
| 5 años (8.651) | 150 | completo | 50586149947 | 20-dic 12:29 a. m. | fd2701b | 13.079 (42,6) | 0,538 s (historico y planes) | 1,162 s | **Sí** |
| 5 años (8.651) | 240 | completo | 50583292322 | 19-dic 11:56 p. m. | fd2701b | 18.510 (60,3) | 2,327 s (inicio) | 9,478 s | **No** |
| 5 años (8.651) | 240 | completo | 50584709637 | 20-dic 12:12 a. m. | fd2701b | 18.722 (61,0) | 2,182 s (inicio) | 4,168 s | **No** |
| 5 años (8.651) | 240 | por-vigencia | 50584018190 | 20-dic 12:04 a. m. | fd2701b | 19.694 (64,3) | 1,592 s (supervision) | 5,474 s | **Sí** |
| 5 años (8.651) | 240 | condicional | 50604892173 | 20-dic 4:00 a. m. | f4bbd33 | 21.237 (69,4) | 0,298 s (supervision) | 0,878 s | **Sí** |

Entre 9243dfd y fd2701b no cambió el código del backend (`backend/src`), solo archivos de prueba; f4bbd33 trae la lectura
condicional (PR #242). El tamaño cargado se ve en la comprobación previa de cada corrida: la lista completa de Control
Interno pesó 1.260.687 bytes (hoy) y 2.990.782 bytes (5 años); la de un enlace, 39.919 y 94.194 bytes.

**Qué mide cada modo** (`backend/tests/carga/escenario.py` y `ejecutar.py`):

* `completo`: cada vez que un usuario virtual abre la pantalla del histórico vuelve a bajar **toda** la lista que su rol
  puede ver. Es más pesado que el uso real: la 3.0 guarda la lista 5 minutos en la pestaña.
* `por-vigencia`: Control Interno, alcalde y Super administrador piden solo la vigencia en curso; las dependencias siguen
  pidiendo su lista completa. La 3.0 **no** usa este modo.
* `condicional`: la lista completa, como la pide la 3.0 cuando lea del backend. La **primera** vez que cada usuario
  virtual abre el histórico recibe la lista entera; guarda la etiqueta (`ETag`) y en las siguientes la envía
  (`If-None-Match`). Como nada cambió, el servidor responde 304, sin cuerpo. Las demás pantallas se piden igual que en
  los otros modos.

**Cómo leer el resultado «condicional».** Mide sobre todo a quien **ya tiene la lista en la pestaña**: en la meseta, de
1.679 lecturas del histórico, 1.528 fueron 304 y solo 151 bajaron la lista completa. Por eso:

* **No** demuestra qué pasa si los 240 cargan la lista completa al mismo tiempo (por ejemplo, todos abriendo la aplicación
  en el mismo minuto). Para la carga completa repetida valen las corridas `completo`, que con 240 usuarios y 5 años **no**
  cumplen; y tampoco ellas la piden todos en el mismo instante (entradas repartidas en 60 s y pausas de 3 a 7 s).
* La primera lectura de cada sesión, y la de cada recarga de la página, sigue siendo la lista completa.
* Nadie cargó datos ni cerró requerimientos durante la prueba. Cada cambio que afecte lo que un usuario ve hace que su
  siguiente lectura vuelva a ser completa.
* Es **una** sola corrida. La comparación con `completo` se hizo unas 4 horas después y con otra versión del servidor.
* La lista de todas las dependencias solo la reciben las 3 cuentas de supervisión (de 42 a 44 de los 240 usuarios
  virtuales); las demás reciben la parte de su dependencia. Esto vale para los tres modos.

**Causa probable del «No» (por verificar).** En las corridas `completo` con 5 años se vuelven lentas **todas** las pantallas
(p50 de 0,65 a 1,03 s), no solo el histórico. Es lo que se espera cuando se agota un recurso común del servidor: lo más
probable es la CPU del plan Starter (0,5 CPU), al armar y enviar muchas veces la lista completa. **No está comprobado**:
falta mirar la CPU en *Metrics* del panel de Render. La **memoria** tampoco se midió.

**Margen.** Con 5 años, el modo `por-vigencia` cumple, pero con poco margen (1,592 s) y máximos de hasta 5,474 s.

**Qué no prueban.** Son datos ficticios en `control-entes-prueba`, solo lecturas y sin navegador; nada de esto se midió en
producción. El tamaño a 5 años supone 1.000 registros al año (dato de Erika) y que directorio y planes no crecen.

**Estado de los datos ficticios: LIMPIOS.** El volumen de hoy se cargó y se limpió el 19-dic-2026; el de 5 años se limpió el
20-dic-2026, con la aprobación de la responsable, con `backend/tests/carga/sql/limpiar_volumen_produccion_prueba.sql`.
Resultado anotado por el coordinador: `limpio_ok = true`; totales de vuelta a los de antes de cargar (2 requerimientos, 2
filas del histórico, 1 del directorio y 1 plan); auditoría con 1.638 registros y 0 eslabones rotos. La auditoría pasó de
1.132 a 1.638: los 506 que se esperaban para esa limpieza (ver «Lo que no se deshace»).

#### Cómo se preparó

**Para qué.** Quitar el límite (1) de arriba sin tocar producción: `control-entes-prueba` recibe por un rato un volumen
inventado del tamaño del de producción (o del que tendrá con los años), se repite la carga contra Render y después se
borra.

**Archivos** (no son cambios de esquema; por eso no están en `supabase/`):

* `backend/tests/carga/sql/volumen_produccion_prueba.sql` · CARGA. Inserta, con una MARCA, los requerimientos y el
  histórico del tamaño elegido (tabla de abajo), 31 filas del directorio (sin celular), 3 planes en ejecución, 5
  hallazgos validados con dependencia, 7 acciones y 7 avances validados (las cifras de producción anotadas en
  CLAUDE.md; la de avances está por verificar en producción). Reparte todo entre las dependencias activas, así cada
  secretario o enlace ficticio ve su parte por RLS. Al final: `analyze` de esas tablas y una consulta con los años,
  las filas marcadas, `volumen_ok` y los totales.
* `backend/tests/carga/sql/limpiar_volumen_produccion_prueba.sql` · LIMPIEZA. Borra SOLO lo marcado (y los hallazgos,
  acciones, avances y alertas que cuelgan de ello), sea cual sea el tamaño cargado, y termina con `limpio_ok` y los
  totales. Se puede repetir.
* `tests/volumen-produccion-prueba.test.mjs` · prueba en PostgreSQL real (PGlite) sobre una base como
  `control-entes-prueba` (instalador 00 + script 42 + bóveda simulada + filas propias). Corre con `npm test`.

**Tamaños.** Dato de Erika (19-dic-2026): entran unos 1.000 registros al año. El parámetro de sesión `ce_carga.anios`
(0 a 10; vacío = 0) suma por cada año 1.000 filas al histórico y 56 requerimientos (204 / 3.651 × 1.000 ≈ 56, la
proporción de hoy). Directorio, planes, hallazgos, acciones y avances no crecen (cómo crecen está por verificar). Las
fechas de recibo del histórico se reparten en los (3 + años) × 365 días que terminan el 15-nov-2026, así la respuesta
más tardía (recibo + 30 días) cae a más tardar el 15-dic-2026: ninguna fecha queda en el futuro.

| Tamaño | `ce_carga.anios` | Requerimientos | Histórico | Cómo se elige |
|---|---|---|---|---|
| Hoy | `0` (o nada) | 204 | 3.651 | ejecutar el script tal cual |
| A 5 años | `5` | 484 | 8.651 | en la MISMA ejecución, antes del script: `select set_config('ce_carga.anios', '5', false);` |

**La marca.** Requerimientos: asunto que empieza por «[CARGA B-44 ficticio]» y radicado `AAAAZZnnnnnnnn`. Histórico:
asunto con la misma marca. Directorio: nombre con la marca y cargo terminado en «· carga B-44». Planes: ejercicio con la
marca (hallazgos, acciones y avances se identifican por su plan).

**Guardas** (se detienen con su mensaje SIN cambiar nada; todo va en una transacción):

1. La bóveda debe nombrar `control-entes-prueba`: `vault.decrypted_secrets`, secreto `ce_proyecto_url` con
   `znyodmfsuqegjhaknggt`. Con el de producción (`xnerfqmjgunqddpwpoep`), con otro proyecto, sin ese secreto o sin
   bóveda, se detiene. El valor no se imprime (es una dirección, no una clave).
2. Más de 100 requerimientos o más de 500 filas del histórico SIN la marca = base del tamaño de producción → se detiene.
3. Solo la carga: si ya hay filas marcadas, se detiene («ejecute primero la limpieza»); `ce_carga.anios` fuera de 0-10
   o que no sea un número entero, también.
4. Solo la limpieza: si un plan o un documento SIN marca está ligado a una fila marcada (`pm_planes.requerimiento_id`,
   `pm_planes.plan_origen_id`, `archivo_documentos.plan_id` o `requerimiento_id`, llaves «on delete set null»), se
   detiene: borrar lo marcado le cambiaría ese dato a una fila sin marca.

Ninguno de los dos archivos contiene las palabras que el conector de Supabase rechaza.

**Lo que no se deshace.** La auditoría (`audit_log`) es una cadena de huellas y NO se borra: la carga le agrega una
fila por cada requerimiento, fila del directorio, plan, hallazgo, acción y avance, y la limpieza otra por cada borrado
auditado (el directorio no audita el borrado y el histórico no tiene auditoría). Por vuelta: hoy 257 + 226 = 483 filas;
a 5 años 537 + 506 = 1.043. La auditoría de `control-entes-prueba` crecerá eso cada vez.

**Orden de uso** (lo ejecuta el coordinador, después de que otro agente valide los archivos; producción NUNCA):

1. Lectura previa en `control-entes-prueba` (solo lectura): conteos de `requerimientos`, `historico_requerimientos`,
   `directorio`, `pm_planes` y `audit_log`, y que no haya filas con la marca. Anotarlos.
2. Tamaño HOY: ejecutar `volumen_produccion_prueba.sql`. Debe salir `anios = 0`, `volumen_ok = true` y los totales =
   lectura previa + 204 / 3.651 / 31 / 3.
3. Correr el flujo «Backend · prueba de carga (B-44)» con `parte = render`: 80, 150 y 240 usuarios (como arriba, una
   corrida cada vez y revisarla antes de la siguiente). En 240, una corrida con `historico = completo` y otra con
   `por-vigencia`. Anotar los resultados en una sección nueva, sin borrar la de arriba.
4. Ejecutar `limpiar_volumen_produccion_prueba.sql`: `limpio_ok = true` y totales iguales a la lectura previa (salvo
   `audit_log`).
5. Tamaño A 5 AÑOS: `select set_config('ce_carga.anios', '5', false);` + el script, en una sola ejecución. Debe salir
   `anios = 5`, 484 requerimientos y 8.651 filas del histórico marcadas y `volumen_ok = true`. Repetir el paso 3 (como
   mínimo 240 con `completo` y con `por-vigencia`) y el paso 4.
6. Si algo falla entre 2 y 5, la limpieza se puede ejecutar en cualquier momento: borra solo lo marcado.

**Probado en PGlite** (`tests/volumen-produccion-prueba.test.mjs`): con los dos tamaños, conteos marcados iguales a
los esperados, filas propias intactas, cadena de auditoría íntegra antes y después y limpieza que deja cada tabla con el
mismo conteo y la misma huella de filas que antes; además, con el tamaño de hoy, RLS del histórico por secretario,
segunda carga detenida y repetición de la limpieza sin cambios; a 5 años, fechas de recibo y de respuesta en el pasado (9
vigencias, 2018 a 2026); con el tamaño de hoy, ninguna fecha en el futuro, la guarda 4 de la limpieza y filas propias
de planes (hallazgo, acción y avance) y una alerta propia que la limpieza no toca (validador, VALIDACION_PR_239.md); valores no válidos de `ce_carga.anios` detenidos; y las guardas (producción, otro proyecto, sin secreto,
sin bóveda, 101 requerimientos, 501 filas del histórico) sin cambiar nada. Con `CE_MUTAR=sin_guarda`,
`sin_guarda_limpieza`, `sin_tamano`, `sin_produccion`, `sin_crecimiento` o `sin_rango_anios` la prueba falla. No cubre
lo propio de Supabase (bóveda real, permisos del SQL Editor, que `set_config` y el script vayan en la misma sesión del
SQL Editor): eso se ve en la lectura previa y en la primera ejecución en `control-entes-prueba` (por verificar).
