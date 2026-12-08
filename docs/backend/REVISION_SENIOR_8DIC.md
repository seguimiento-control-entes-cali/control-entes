# Revisión senior independiente del backend (8-dic-2026)

> Revisor: un agente de Claude que **no construyó** este backend, con tres miradas: arquitecto de software,
> desarrollador experto en Python/FastAPI/PostgreSQL e ingeniero de sistemas y de datos. Revisó `origin/main` 156b004
> (PR #140) en la rama `docs/revision-senior-backend-8dic`. No cambió código, no tocó Supabase ni secretos.
> Cada afirmación lleva su fuente (archivo:línea leído en esta tarea) o la salida real de un comando (§5). Lo que no se
> pudo comprobar dice «por verificar». Los hallazgos que ya estaban en auditorías anteriores (AD-xx) se citan, no se
> repiten.

## 1. Veredicto para Erika (en sencillo)

**¿Está bien construido?** Sí. El backend está construido con cuidado profesional: el código está ordenado por capas,
todas las rutas niegan por defecto, nunca usa la llave maestra de Supabase, se conecta con un rol sin privilegios
(`ce_app`) y deja que la base (RLS) siga siendo la última defensa. Las pruebas son muchas y de verdad (no de adorno):
en este equipo pasaron 3790 de 3791 (la única falla fue intermitente y pasó al repetirla: RS-12; salidas en §5), y varias atacan el sistema a propósito.

**¿Está listo para mostrarlo a DATIC el 11-dic?** Sí, **como backend construido y probado en local, pendiente de la
prueba real y de la prueba de carga**. Es honesto presentarlo así. Lo que **no** se puede decir todavía es que
aguanta a 80 (ni a 240) usuarios en menos de 2 segundos: eso nunca se ha medido, y esta revisión encontró un motivo
concreto para medirlo pronto (RS-1: cada pantalla hace unas 22 idas y vueltas a la base, una detrás de otra; si el
servidor queda lejos de Supabase, eso solo puede pasar de 2 segundos).

**¿Qué falta para producción?** En orden: (1) la prueba real contra `control-entes-prueba` (B-41/B-43: falta la
contraseña de `ce_app` y el secreto; AD-29); (2) reducir las idas y vueltas por petición (RS-1) y medir con la prueba de
carga (B-44) para 80 y para 240 usuarios; (3) decidir con DATIC dónde corre el backend y en qué plan de Supabase (F-1,
P-06), porque de eso dependen la latencia y el número de conexiones; (4) métricas y alertas (RS-5); (5) el bloque E
(interruptor, comparación, monitor, vuelta atrás: AD-30).

| Área | Calificación | En una frase |
|---|---|---|
| Arquitectura (capas, módulos, contrato, configuración, contenedor) | **Sólido** | Capas vigiladas por una herramienta, contrato OpenAPI al día, configuración que no arranca si está mal |
| Calidad del código y pruebas | **Sólido** | Tipado estricto sin errores, 0 avisos de estilo, pruebas que atacan de verdad; algo de duplicación menor |
| Seguridad | **Sólido** (con «por verificar» en Supabase real) | Rol sin privilegios, identidad por transacción verificada, SQL con parámetros y lista blanca, topes y cabeceras |
| Rendimiento y capacidad (80 / 240 usuarios) | **Débil** (no medido y con un costo fijo alto por petición) | 22 viajes a la base por petición, 2 transacciones por petición, 1 proceso, 10 conexiones: hay que medir y recortar |
| Integridad de datos y concurrencia | **Aceptable con observaciones** | Transacciones cortas y candados correctos; la auditoría encadenada pone en fila todas las escrituras |
| Observabilidad y operación | **Aceptable con observaciones** | Registro JSON con id de petición y salud con base; faltan métricas, alertas y guía de copias/réplicas |
| Probado contra Supabase real | **Débil** (pendiente, no por culpa del código) | Nada probado aún contra el proyecto real: pooler, token `aal2`, Storage, funciones (B-43) |

## 2. Fortalezas (con evidencia)

1. **Negar por defecto, comprobado al arrancar.** Una guardia global responde 403 a toda ruta sin regla
   (`backend/src/control_entes/core/permisos.py:210-219`) y la aplicación **no arranca** si alguna ruta no declara su
   acceso (`backend/src/control_entes/main.py:259-261`).
2. **Rol de conexión sin privilegios, verificado en cada conexión.** El pool rechaza cualquier conexión que no sea
   `ce_app` o que sea superusuario o tenga `BYPASSRLS` (`core/bd.py:52-68`).
3. **Identidad del usuario por transacción, nunca por sesión.** Solo `set local` y `set_config(..., true)`
   (`core/contexto_bd.py:87-92`), comprobación de `auth.uid()` y del rol al empezar y antes de confirmar
   (`core/contexto_bd.py:456-473`), detección de `commit and chain` con `transaction_timestamp()`
   (`core/contexto_bd.py:338-342`), y conexión revisada y limpiada con `DISCARD ALL` al volver al pool
   (`core/bd.py:76-79`, `core/contexto_bd.py:359-405`). Los módulos no pueden tocar el pool
   (`core/transacciones.py:1-6`; candado de código en `tests/unit/test_candados_sql.py`).
4. **SQL siempre con parámetros y con lista blanca en ejecución.** Las consultas son constantes (ej.
   `modules/requerimientos/infraestructura/repositorio_bd.py:48-63`) y cada texto se revisa antes de enviarse
   (`core/contexto_bd.py:278-282`).
5. **La base sigue mandando.** El rol efectivo lo calcula la propia base (`current_rol()`), y si Python y la base no
   coinciden se niega (`core/perfiles_bd.py:26-28`, `:65-67`). Una cuenta desactivada queda fuera en la siguiente
   petición porque el perfil se lee en cada petición (`core/permisos.py:139-144`).
6. **Validación del token seria.** Firma con JWKS en memoria y renovación sin bloquear, sin seguir redirecciones, con
   topes de tamaño, rechazo de `crit/jku/jwk/x5u/x5c`, de claves simétricas o con material privado y de RSA < 2048
   (`core/supabase_auth.py:52-62`, `:94-106`, `:151-169`, `:188-269`); revisa `iss`, `aud`, `role`, `iat`, `nbf`, `sub`
   (`core/supabase_auth.py:333-359`).
7. **Configuración que falla cerrada.** Rechaza claves secretas, valida cada variable y no arranca con valores
   inválidos (`core/config.py:119-199`); la cadena de la base no se imprime (`core/config.py:106`).
8. **Topes de cuerpo y cabeceras de seguridad globales** (AD-27 y AD-37 cerrados): `backend/src/control_entes/main.py:228-241`,
   `core/cabeceras_seguridad.py:32-34`.
9. **Capas vigiladas por herramienta**: `lint-imports` con 4 contratos (`backend/pyproject.toml:79-111`), salida
   «4 kept, 0 broken» (§5).
10. **Contenedor reproducible y sin root**: imágenes fijadas por digest, usuario 10001, sin claves dentro
    (`backend/Dockerfile:10-41`).
11. **Pruebas que prueban de verdad** (muestra al azar de 5, §2.1).

### 2.1 Cinco pruebas tomadas al azar (`shuf` con semilla fija) y mi juicio

| Prueba | Qué hace | Juicio |
|---|---|---|
| `tests/integracion/test_ronda2_restos_y_cadenas.py:290` | Con PostgreSQL real, inserta, lanza `commit and chain` y comprueba que se detecta y que no se confirma nada más; documenta qué sí quedó | **Fuerte**: ataca la base real y es honesta con el límite |
| `tests/unit/test_historico.py:253` | 11 cuerpos mal formados (campo extra, fecha imposible, entero fuera de rango, texto enorme…) → 422 antes de tocar la base | **Buena**: casos de borde reales |
| `tests/contrato/test_contratos_planes_parte4.py:126` | Compara el modelo de importación con la interfaz TypeScript de la 3.0 y con el texto de `pm_importar` del script 39 | **Buena** (paridad real), pero **frágil**: lee TypeScript y SQL con expresiones regulares; un cambio de formato rompe la prueba sin error real |
| `tests/unit/test_sql_palabras_con_parentesis.py:307` | La lista blanca no confunde la lista de columnas de una CTE con una llamada a función | Correcta; prueba el analizador propio (ver RS-9) |
| `tests/unit/test_candados_sql.py:1705` | El candado de código no da falsas alarmas con formas legítimas | Correcta; prueba la herramienta de vigilancia, no el negocio |

Conclusión: las pruebas de negocio y de seguridad son sólidas; una parte grande del total vigila las propias
herramientas de defensa (lista blanca y candados de código), lo cual está bien pero infla la cifra de «pruebas».

## 3. Hallazgos

Severidad: **crítica** (bloquea), **alta** (resolver antes de producción), **media** (antes del bloque E o al crecer),
**baja** (mejora).

### RS-1 · Alta · Cada petición hace unas 22 idas y vueltas a la base, una detrás de otra

- **Evidencia** (conteo por lectura del código):
  - Toda ruta con rol abre **dos** transacciones: una para leer el perfil (`core/permisos.py:139-140` →
    `core/perfiles_bd.py:52-53`) y otra para los datos (ej. `modules/requerimientos/infraestructura/repositorio_bd.py:104`).
  - Cada transacción (`core/contexto_bd.py:451-477`): `BEGIN` (1) · fijar claims (2, `:457`) · `set local role` (3,
    `:458`) · identidad inicial (4, `:459`) · la consulta (5) · verificación final en dos consultas (6 y 7, `:473` →
    `:335` y `:349`) · `COMMIT` (8) · al devolver: estado limpio, `DISCARD ALL` y verificación (9 a 11,
    `core/bd.py:76-79`).
  - Devolver la conexión **espera** ese reinicio dentro de la misma petición: asyncpg 0.32.0
    `asyncpg/pool.py:1055` (`await asyncio.shield(ch.release(timeout))`) y `:270-273` (`await self._pool._reset(...)`).
  - Total ≈ 11 × 2 = **22 viajes secuenciales** por petición (más los de escrituras con varias sentencias).
- **Riesgo.** En local cada viaje cuesta décimas de milisegundo (DISENO §13.5: 5,3 ms por transacción). En la red real
  cada viaje cuesta la latencia entre el servidor del backend y Supabase (región East US, según CLAUDE.md). Ejemplo
  ilustrativo, **no medido**: con 50 ms por viaje serían ≈ 1,1 s por petición solo de viajes; con 90 ms, ≈ 2 s, y una
  pantalla de la 3.0 que pida varias cosas lo multiplica. La meta de B-00b (< 2 s por pantalla) queda en riesgo si el
  backend se instala en Cali y la base sigue en Estados Unidos. La latencia real: **por verificar** (B-43/B-44).
- **Recomendación** (sin quitar ninguna defensa): (a) leer el perfil **dentro** de la misma transacción de datos
  (una transacción por petición, como pide DISENO §4.2 «Transacción por petición»); (b) juntar claims, rol e identidad
  inicial en una sola sentencia (`set_config('role', 'authenticated', true)` equivale a `set local role`; comprobarlo
  con prueba); (c) en producción, una sola consulta de verificación antes de confirmar; (d) con el pooler en modo
  transacción, el reinicio al devolver no aporta (ver RS-2) y se puede quitar o reducir a una sentencia; (e) instalar
  el backend lo más cerca posible de la base (decisión con DATIC). Objetivo razonable: ≤ 8 viajes por petición.
  Medirlo antes y después con la prueba de carga (B-44).

### RS-2 · Media · El reinicio de conexiones está pensado para conexiones de sesión, pero el plan usa el pooler en modo transacción

- **Evidencia.** El secreto previsto apunta al pooler de transacción, puerto 6543
  (`docs/backend/PLAN_CONSTRUCCION.md:293`; `docs/backend/GUIA_PRUEBA_REAL_B41.md:75-84`). El reinicio
  (`core/bd.py:76-79`) corre `select …`, `discard all` y otra comprobación **fuera** de una transacción. En modo
  transacción, cada sentencia fuera de transacción puede ir a otra conexión real del servidor (comportamiento general de
  los poolers en modo transacción; el de Supavisor de Supabase: **por verificar**). El propio código lo reconoce:
  «Con el pooler de Supabase en modo transacción, por verificar» (`core/bd.py:21`) y P-18 deja abierto «`DISCARD ALL`
  con el pooler en modo transacción» (`docs/backend/PREGUNTAS_ABIERTAS.md:26`).
- **Riesgo.** No hay fuga de identidad (todo lo del usuario es local a la transacción, que es lo que realmente
  protege), pero la comprobación «la conexión volvió limpia» deja de comprobar lo que dice y cuesta 3 viajes (RS-1).
  También por verificar: si Supavisor acepta `DISCARD ALL` y el parámetro de arranque `application_name`
  (`core/bd.py:105`).
- **Recomendación.** Decidir con B-43: o conexión directa / pooler de **sesión** (el reinicio sí tiene sentido), o
  pooler de **transacción** con un modo de reinicio mínimo. Añadir a `backend/tests/prueba_real/` una prueba de
  `DISCARD ALL` y de `application_name` por el pooler.

### RS-3 · Media · La auditoría encadenada pone en fila TODAS las escrituras, y el backend alarga el tiempo en la fila

- **Evidencia.** `audit_trigger` toma `pg_advisory_xact_lock(727001)` en cada escritura auditada
  (`supabase/01_schema.sql:188`; igual en `supabase/41_auditoria_oculta_celular.sql:119`) y lo suelta solo al
  confirmar. Con el backend, después de la escritura vienen la verificación final (2 viajes) y el `COMMIT` (1 viaje)
  (`core/contexto_bd.py:472-473`), así que el candado se sostiene ≈ 3 viajes más que hoy con PostgREST (estimación por
  lectura; **por medir**). La carga del histórico sostiene el candado toda su transacción
  (`modules/historico/infraestructura/repositorio_bd.py:122`; `supabase/16_carga_excel.sql:31-32`).
- **Riesgo.** El máximo de escrituras auditadas por segundo de TODA la aplicación ≈ 1 / (tiempo con el candado). Con
  80 usuarios que sobre todo leen, probablemente alcanza; con 240 o en picos (cierre de mes, importaciones) se forma
  fila y aparecen esperas largas o el límite de 8 s por sentencia. Ya está identificado como P25
  (`docs/HOJA_DE_RUTA_README.md:151`).
- **Recomendación.** Medir en B-44 el tiempo de espera del candado (`pg_locks` / `pg_stat_activity` con
  `wait_event = 'advisory'`); aplicar RS-1(c) para soltarlo antes; a mediano plazo, un rediseño de la cadena (P25) con
  script nuevo y su propia validación.

### RS-4 · Media · Un solo proceso y operaciones pesadas dentro del mismo bucle

- **Evidencia.** El contenedor arranca uvicorn sin `--workers` (`backend/Dockerfile:41`): un solo proceso de Python.
  La validación de cuerpos JSON grandes (importación hasta 23,5 MB, histórico hasta 48,8 MB; CLAUDE.md, AD-27) se
  hace con Pydantic dentro del bucle de eventos (forma estándar de FastAPI). Los límites de frecuencia y el candado del
  histórico entre copias ya existen (`core/limite_frecuencia.py:1-13`, `core/contexto_bd.py:100-104`), así que el
  diseño **sí** admite varias copias.
- **Riesgo.** Mientras se valida una importación grande, las demás peticiones de esa copia esperan (tiempo **por
  medir**). Con 240 usuarios, un proceso puede quedarse corto de CPU (por medir).
- **Recomendación.** Correr al menos 2 copias (o `--workers 2`) detrás del proxy, con
  `CE_BD_POOL_MAX` repartido (RS-6); en B-44 medir una importación de 23 MB en paralelo con lecturas normales.
  Documentar en `docs/backend/INSTALACION_SERVIDOR.md` cuántas copias y por qué.

### RS-5 · Media · Faltan métricas (las pide el propio diseño)

- **Evidencia.** DISENO §9 pide «Métricas: peticiones, errores y latencia por ruta; espera del pool; tiempo en el
  candado de auditoría (P25)» (`docs/backend/DISENO_BACKEND.md:232-240`). En `src/` no hay métricas (búsqueda de
  `metric`/`prometheus` sin resultados reales, §5). Hay registro JSON con duración por petición
  (`core/registro.py:138-148`), que sirve, pero no hay espera del pool ni conexiones en uso.
- **Riesgo.** El monitor con apagado automático (B-53) y el informe diario (B-55b) no tendrán de dónde leer la espera
  del pool ni la saturación; un 503 por pool lleno solo se verá como 503.
- **Recomendación.** Registrar al menos: tiempo de espera de `pool.acquire`, conexiones en uso/libres
  (`pool.get_size()`, `pool.get_idle_size()`), y 503 por pool lleno con su propio evento. Un endpoint de métricas
  solo interno, si DATIC lo pide.

### RS-6 · Media · Capacidad para 80 y para 240 usuarios: qué aguanta y qué limita

Esta sección responde al encargo del coordinador. Nada de esto está medido: B-44 está `[B]`
(`docs/backend/PLAN_CONSTRUCCION.md:296`).

| Pieza | Valor hoy (fuente) | 80 usuarios (meta B-00b) | 240 usuarios (meta decidida por Erika el 8-dic-2026, PR #144; antes propuesta en `docs/HOJA_DE_RUTA_README.md:148` de 156b004) |
|---|---|---|---|
| Conexiones por copia | `CE_BD_POOL_MIN=1`, `CE_BD_POOL_MAX=10`, espera máx. 5 s y luego 503 (`core/config.py:62-67`, `core/contexto_bd.py:77`, `:451-454`) | Cada petición ocupa una conexión durante ≈ 22 viajes (RS-1). Capacidad ≈ 10 / (22 × latencia): con 1 ms ≈ 450 peticiones/s (sobra); con 50 ms ≈ 9 peticiones/s (**justo**: 80 personas abriendo pantallas a la vez generan picos mayores). Por medir | Con 50 ms de latencia y sin RS-1 **no alcanza** con 10 conexiones; hará falta RS-1 y/o más conexiones o copias |
| Conexiones en Supabase | Límite del plan gratuito: **por verificar** (P-06, `docs/backend/PREGUNTAS_ABIERTAS.md:13`) | 1-2 copias × 10 = 10-20 conexiones del pooler: probablemente dentro de cualquier plan (por verificar) | 3-4 copias × 10-20 = 30-80: **por verificar** contra el límite del plan; la suma de máximos no debe pasarlo (`docs/backend/INSTALACION_SERVIDOR.md:75`) |
| Candado de auditoría | Global, `01_schema.sql:188` (RS-3) | Probablemente suficiente (pocas escrituras); medir | Riesgo de fila en picos; medir y aplicar RS-1(c) |
| Validación del token | ES256 local con claves en memoria; renovación en segundo plano (`core/supabase_auth.py:209-226`, `:311-329`) | No limita (cálculo de firma en microsegundos; sin red por petición) | No limita; la caché del respaldo HS256 tiene tope de 1024 entradas (`:56`), solo si se enciende el respaldo |
| Procesos de Python | 1 (`Dockerfile:41`) | Probablemente suficiente si las cargas grandes son raras (por medir) | Usar 2-4 copias o `--workers` (RS-4); los límites de frecuencia son por copia (`core/limite_frecuencia.py:10-12`) |
| Memoria del contenedor | «1 CPU y 512 MB para ensayar; 80 usuarios por verificar» (`docs/backend/INSTALACION_SERVIDOR.md:50`) | Una importación de 23,5 MB como JSON ocupa varias veces su tamaño al convertirse en objetos de Python (por medir) | Dos cargas grandes a la vez en una copia de 512 MB pueden no caber (por medir); topes de cuerpo ya existen (AD-27) |
| Listas sin paginar | La 3.0 recibe listas completas (`modules/requerimientos/infraestructura/repositorio_bd.py:6-9`); hoy 204 requerimientos y 3651 filas de histórico (CLAUDE.md) | Bien con los volúmenes de hoy | Bien; con datos ×10 o ×100 (P28) medir tamaño de respuesta y memoria |

**Qué medir en B-44** (además de lo que ya pide el plan): latencia real backend ↔ Supabase (un `select 1` cronometrado
desde el servidor candidato); p50/p95 de una pantalla normal con 80 y con 240 usuarios; espera de `pool.acquire`;
espera en el candado `727001`; memoria y CPU por copia con una importación de 23,5 MB en paralelo; número de 503 por
pool lleno. Repetir después de RS-1.

### RS-7 · Baja · El registro de peticiones no dice quién ni desde dónde

- **Evidencia.** La línea de cada petición registra id, método, ruta, estado, duración y rol (`core/registro.py:138-148`),
  sin identificador del usuario ni dirección de origen. uvicorn solo confía en `X-Forwarded-*` de 127.0.0.1 si no se
  configura `FORWARDED_ALLOW_IPS` (`docs/backend/INSTALACION_SERVIDOR.md:214-215`).
- **Riesgo.** Ante un incidente (p. ej. muchos 403 seguidos) no se puede saber qué cuenta ni qué equipo fue sin cruzar
  con otros registros. La auditoría de la base sí guarda el usuario de cada cambio, pero no las lecturas.
- **Recomendación.** Registrar una huella no reversible del `sub` (p. ej. HMAC con clave del servidor) y la IP de origen
  real (con `FORWARDED_ALLOW_IPS` del proxy de DATIC). Decidirlo con DATIC por Ley 1581 (dato personal en el registro).

### RS-8 · Baja · Un PDF puede quedar suelto si el cierre falla por algo que no es de negocio

- **Evidencia.** El cierre sube el PDF y solo lo borra si la base lo rechaza con un error de negocio
  (`modules/requerimientos/aplicacion/casos.py:93-99`, `except ErrorDeNegocio`). Si la falla es un 503 (pool lleno),
  la red o un error inesperado, el archivo queda en Storage sin registro. Complementa AD-39 (que solo cubre el caso de
  negocio registrado).
- **Recomendación.** Usar `except Exception` (o `finally` con bandera de éxito) para el borrado compensatorio, sin
  tapar el error original; prueba con un repositorio que lance `BdNoDisponible`.

### RS-9 · Baja · Mucha maquinaria defensiva propia que habrá que mantener

- **Evidencia.** `core/sql_permitido.py` (944 líneas: analizador léxico y lista blanca de SQL propios) y los candados de
  código (`tests/unit/test_candados_sql.py`, más de 1700 líneas) protegen contra SQL escrito por el propio equipo.
  Conteo de líneas en §5.
- **Riesgo.** No es un error: es defensa en profundidad bien probada. Pero es código hecho a la medida, sin una
  biblioteca que lo respalde; quien herede el proyecto en DATIC tendrá que entenderlo para agregar una consulta nueva
  (si la lista blanca la rechaza, el error se ve en ejecución como `SqlNoPermitido`).
- **Recomendación.** Una guía corta «cómo agregar una consulta» en `backend/README.md` (qué permite la lista blanca y
  cómo se prueba). No quitarla antes de la entrega.

### RS-10 · Baja · Duplicación menor entre módulos

- **Evidencia.** Tres copias de la lectura de cuerpo con tope: `modules/catalogos/api/rutas.py:269-276`,
  `modules/planes/api/rutas_avances_documentos.py:120-127`, `modules/requerimientos/api/rutas.py:187-198` (AD-27 pidió
  unificarlas; sigue igual). Conversores `_fecha`/`_texto`/`_marca` repetidos en 7 repositorios (§5), relacionado con
  AD-33 (formato de fechas distinto entre módulos).
- **Recomendación.** Mover a `core/` o `shared/` una sola versión con su prueba, junto con AD-33.

### RS-11 · Baja · Sin medición de cobertura ni escáner de dependencias (siguen abiertos)

- **Evidencia.** AD-20 (sin `pytest-cov`) y AD-9 (sin Dependabot, `pip-audit` ni escáner de imagen) siguen abiertos
  (`docs/backend/AUDITORIA_DATIC_BLOQUE_C.md:72`, `:76`). La dependencia de pruebas `httpx2` 2.17.0 está fijada por huella
  en `backend/uv.lock` y viene de PyPI; su procedencia (mantenedor, relación con `httpx`) **por verificar**. Es solo de
  desarrollo (`backend/pyproject.toml:19`), no va en la imagen (`Dockerfile:21`, `--no-dev`).
- **Recomendación.** `pip-audit` (o `uv` equivalente) en `backend.yml` y medir cobertura una vez para el expediente.

### RS-12 · Baja · Una prueba de integración falló una vez y pasó al repetirla (intermitente)

- **Evidencia.** En la batería completa (§5) falló
  `tests/integracion/test_ronda2_restos_y_cadenas.py::test_el_usuario_siguiente_no_ve_los_restos_del_anterior[funcion_temporal]`
  con `BdNoDisponible` en `core/contexto_bd.py:454` (el usuario B no consiguió conexión en 5 s). Esa prueba usa un pool de
  **una** conexión (`tests/integracion/conftest.py:80-86`); el usuario A crea una función temporal, la conexión se descarta
  (registro `conexion_descartada`, motivo `contaminada`) y el pool debe abrir otra. Al repetir el archivo solo:
  **61 passed** (§5). Interpretación (no comprobada): en un equipo cargado (la batería tardó 50 min) reabrir la conexión
  pasó de los 5 s de espera (`core/contexto_bd.py:77`).
- **Riesgo.** Para las pruebas: un rojo falso en GitHub de vez en cuando. Para producción: cuando el pool descarta una
  conexión, la siguiente petición paga una conexión nueva completa (con Supabase remoto: TLS, autenticación y la
  comprobación `init` de `core/bd.py:63-68`); con el pool lleno eso se traduce en 503.
- **Recomendación.** En la prueba, dar más espera o dos conexiones; en operación, medir en B-44 el tiempo de abrir una
  conexión por el pooler real y fijar `CE_BD_POOL_MIN` mayor que 1 para tener conexiones de reserva.

## 4. Por verificar (no se supuso nada)

1. Latencia real entre el servidor candidato del backend y Supabase (RS-1, RS-6).
2. Comportamiento de Supavisor en modo transacción con `DISCARD ALL`, `application_name` y sentencias fuera de
   transacción (RS-2; P-18).
3. Límite de conexiones del plan de Supabase y si se mantiene el gratuito (P-06, F-1).
4. Tiempo real de espera en el candado `727001` con carga (RS-3; P25).
5. CPU y memoria por copia con 80 y 240 usuarios y con importaciones grandes (RS-4, RS-6).
6. Que `set_config('role', 'authenticated', true)` se comporte igual que `set local role` en Supabase (RS-1 b).
7. `iss`/`aud` reales, Storage y Edge Functions reales (P-26, AD-29, B-43).
8. Procedencia del paquete `httpx2` (RS-11).
9. ~~Que 240 usuarios sea la meta de crecimiento.~~ **Confirmado:** Erika la decidió el 8-dic-2026 (240 simultáneos con < 2 s; prueba con 80, 150 y 240; PR #144). Corrección del validador del PR #145.

## 5. Salidas reales de los comandos (8-dic-2026, equipo de Erika)

Todas desde `backend/` de esta rama (main 156b004), con `/c/Users/erika.torres/Herramientas/uv/uv.exe` y el candado de pruebas;
PostgreSQL 17.12 portátil en 127.0.0.1:54329 con `CE_EXIGIR_BD=1`.

```
== ruff check
All checks passed!
== ruff format --check
254 files already formatted
== mypy
Success: no issues found in 253 source files
== lint-imports
Contracts: 4 kept, 0 broken.
== python -m control_entes.herramientas.openapi --revisar
openapi.json está al día.
== python -m control_entes.herramientas.esquema_conocido --revisar
core/esquema_conocido.py está al día con supabase/huella_esquema.json.
== pytest tests/unit tests/contrato tests/permisos
2951 passed, 4 skipped, 9 xfailed in 478.03s (0:07:58)
== CE_EXIGIR_BD=1 pytest tests/integracion
FAILED tests/integracion/test_ronda2_restos_y_cadenas.py::test_el_usuario_siguiente_no_ve_los_restos_del_anterior[funcion_temporal]
  (srccontrol_entescorecontexto_bd.py:454: BdNoDisponible; registro: "conexion_descartada", "motivo": "contaminada")
1 failed, 839 passed in 2971.33s (0:49:31)
== repetición: CE_EXIGIR_BD=1 pytest tests/integracion/test_ronda2_restos_y_cadenas.py
61 passed in 202.84s (0:03:22)
```

Los 9 `xfailed` son límites conocidos y documentados del candado de código (p. ej. «pool con otro nombre sin anotar»,
`tests/unit/test_candados_sql.py`). Los 4 `skipped` no se detallaron en la salida (`-q`).

Otras comprobaciones de esta revisión:

```
openapi.json: 70 rutas, 86 operaciones (node, conteo de paths y métodos)
asyncpg instalado: 0.32.0 (.venv/Lib/site-packages/asyncpg-*.dist-info/METADATA)
asyncpg/pool.py:1055  return await asyncio.shield(ch.release(timeout))   # devolver espera el reinicio (RS-1)
grep -rni "metric|prometheus" src  -> solo palabras de la lista blanca SQL y "asimetricas" (RS-5)
wc -l core/*.py -> 5580 líneas; core/sql_permitido.py 944; tests/unit/test_candados_sql.py 1779 (RS-9)
supabase/01_schema.sql:188  perform pg_advisory_xact_lock(727001);   -- serializa la cadena (RS-3)
backend/Dockerfile:41  CMD ["uvicorn", "--factory", ..., "--no-server-header"]  (sin --workers, RS-4)
```
