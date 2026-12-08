# Prueba de carga del backend (B-44)

> **Estado (8-dic-2026):** herramienta, flujo de GitHub Actions y guardas **hechos, sin validar por otro agente y sin
> correr a escala**. Solo se hizo un ensayo local muy pequeño (§10). **Ninguna cifra de la tabla de resultados (§8) está
> medida todavía: todas dicen «por medir».** Nada de este documento se ejecutó contra Supabase.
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

## 5. Preparación de `control-entes-prueba` para la parte 1 (NO hecha; requiere el «sí» de Erika)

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

Todas las celdas: **por medir** (nada se corrió a escala al escribir esto).

### 8.1 Parte 1 · `control-entes-prueba` (Nano, pooler, solo lectura)

| Usuarios | Workers × pool | p50 pantalla | p95 pantalla (peor) | p99 | máx. | 5xx/red | Peticiones/s | Conexiones `ce_app` máx. | ¿Cumple? |
|---|---|---|---|---|---|---|---|---|---|
| 80 | 1 × 10 | por medir | por medir | por medir | por medir | por medir | por medir | por medir | por medir |
| 150 | 1 × 10 | por medir | por medir | por medir | por medir | por medir | por medir | por medir | por medir |
| 240 | 1 × 10 | por medir | por medir | por medir | por medir | por medir | por medir | por medir | por medir |
| 240 | 2 × 10 | por medir | por medir | por medir | por medir | por medir | por medir | por medir | por medir |

JWKS público de prueba (5 descargas): por medir.

### 8.2 Parte 2 · base desechable (con escrituras)

| Usuarios | Volumen | p95 pantalla (peor) | p95 crear y cerrar | p95 reportar avance | 5xx/red | Espera por candado de auditoría (máx. sesiones) | `verificar_cadena_auditoria()` antes / después (s) | Cadena ok | ¿Cumple? |
|---|---|---|---|---|---|---|---|---|---|
| 80 | ×1 | por medir | por medir | por medir | por medir | por medir | por medir | por medir | por medir |
| 80 | ×10 | por medir | por medir | por medir | por medir | por medir | por medir | por medir | por medir |
| 80 | ×100 | por medir | por medir | por medir | por medir | por medir | por medir | por medir | por medir |
| 150 | ×1 / ×10 / ×100 | por medir | por medir | por medir | por medir | por medir | por medir | por medir | por medir |
| 240 | ×1 / ×10 / ×100 | por medir | por medir | por medir | por medir | por medir | por medir | por medir | por medir |

## 9. Qué debe hacer DATIC (lo decidirá el resultado)

Cada punto queda abierto hasta tener las cifras de §8; la regla para decidir está escrita desde ya:

1. **Plan de Supabase (P-06, F-1).** Si la parte 1 cumple §6 con 240 usuarios en Nano, el plan gratuito alcanza para
   la carga (no para la garantía de servicio ni las copias del proveedor, hallazgo F-1). Si no cumple, repetir con
   `workers`/`pool_max` distintos; si aun así no cumple, pasar a un tamaño mayor (Micro u otro) o instalar la base en
   el servidor de la Alcaldía, y repetir la prueba allí (§4.2).
2. **Tamaño del servidor del backend.** Los núcleos del runner salen en cada corrida (`nproc`). Si cumple con 1 copia, un servidor de 2 núcleos y 2 GB con 2 copias deja margen (estimación, **por verificar** en el
   servidor real con §4.2). Si el cuello es la CPU del backend (p95 alto con pocas conexiones activas), más copias.
3. **Copias (workers) y conexiones (pool).** La suma `copias × CE_BD_POOL_MAX` no debe pasar del límite del pooler
   (200 clientes en Nano y Micro) ni dejar sin aire a las demás conexiones (60 directas). Valor inicial: 2 copias × 10;
   ajustar con el máximo de conexiones activas medido.
4. **Proxy de la Alcaldía.** Debe permitir los topes de cuerpo del backend (2 MiB por defecto, importación 23,5 MB,
   histórico 48,8 MB, `CE_TOPE_CUERPO_BYTES`), mantener conexiones vivas (keep-alive) y un tiempo de espera de al menos
   30 s (el que usa la prueba por petición).
5. **Auditoría (P25 y P-28).** Si la parte 2 muestra sesiones esperando el candado `727001` y p95 de escrituras cerca de
   2 s con ×10 o ×100, evaluar verificar la cadena por tramos y revisar el límite de `POST /auditoria/verificar`; si no,
   se mantienen los valores provisionales.

## 10. Ensayo local muy pequeño (8-dic-2026)

Ver la sección «Ensayo local» al final de este documento: se anota con su salida real cuando termina.

## 11. Por verificar

* Que el flujo corra en verde en Actions (primera corrida con la etiqueta `prueba-carga`).
* Que el pooler de Supabase deje a `ce_app` leer `pg_stat_activity` (si no, la parte 1 sale sin conteo de conexiones).
* Cuentas de §5 en `control-entes-prueba` (requiere el «sí» de Erika) y el secreto `CE_PRUEBA_BD_URL` (lo crea Erika).
* Los pesos de la mezcla contra el uso real.
* Cuerpos en el tope de cada ruta (§7).
* Validación por otro agente (CLAUDE.md, regla 4).
