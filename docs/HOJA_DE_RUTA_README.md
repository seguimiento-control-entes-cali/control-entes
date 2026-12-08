# Hoja de ruta: seguridad de los datos, modelo relacional y backend · Control de Entes

> **Estado:** borrador de trabajo, 1-dic-2026. Recoge lo que decidió Erika Yovanna Torres Valencia en esta conversación.
> **Qué es:** el orden en que se hacen las cosas. El detalle de cada punto (norma, archivo, línea, estado) está en
> [LEY_1581_README.md](LEY_1581_README.md); aquí solo se ordena y se explica **cómo hacerlo sin romper lo publicado**.
> Los números **P8, P21…** son los de la agenda de ese documento.

## Lo que se decidió

1. **Fase 1, lo esencial:** cifrar los datos sensibles y **reestructurar el modelo relacional** (agregar las llaves
   foráneas que faltan), **sin afectar lo que ya está publicado**.
2. **Fase 2:** el **backend como intermediario**. La base de datos queda como lo que debe ser: almacenamiento.
3. El backend **restringe por rol cada endpoint**: quien no tiene el rol adecuado no puede llamar a ese endpoint.
4. Se diseña pensando en **seguridad, estabilidad, crecimiento y alta concurrencia de usuarios**.
5. **La Fase 2 la construimos nosotros** (decisión de Erika, 1-dic-2026). Esto **cambia** la decisión del 11-nov-2026
   (migración hasta la F4 y F5 a F8 como hoja de ruta para DATIC). Sigue en pie que **el alojamiento definitivo lo decide DATIC**
   (D-19; mientras tanto, alojamiento propio: Erika, 8-dic-2026) y que la Fase 1 va primero.
6. **Meta de carga: unos 80 usuarios simultáneos** (secretarios, despachos y enlaces de cada secretaría), dato dado por
   Erika el 1-dic-2026.
7. **Cifrado del celular (decisión de Erika, 5-dic-2026):** se cifra con pgcrypto, con la clave guardada en la bóveda de
   Supabase (Vault). Ven el número **completo** el **alcalde** y **control interno** (quienes envían las notificaciones) y
   el **admin como respaldo** (cuando quien envía es el alcalde o control interno). Los demás roles, con el número
   parcialmente oculto, con los últimos 4 dígitos visibles (propuesta de Claude, **confirmada por Erika el 5-dic-2026**).

## Reglas que valen en las dos fases

- **Lo publicado no se rompe.** Hoy conviven la 2.6.2 (raíz) y la 3.0 (`/v3/`) sobre la misma base de producción.
- **Primero lo que se agrega, al final lo que se quita.** Columnas nuevas, llaves nuevas, funciones nuevas. Lo viejo se
  retira solo cuando nadie lo usa.
- **Medir antes de cambiar** (consultas de solo lectura).
- **Todo cambio de la base es un script numerado nuevo** (desde el 32), idempotente y con consulta de verificación.
  Primero se ensaya en `control-entes-prueba`; **lo ejecuta Erika**. Ver [F4_BASE_BAJO_CONTROL.md](migracion/F4_BASE_BAJO_CONTROL.md):
  después de cada script se recalcula la huella del esquema (`npm run bd:huella` en `frontend/`) y la revisión de GitHub
  no deja unir el cambio sin ella.
- **Criterio de salida de cada paso:** `verificar_cadena_auditoria()` devuelve `ok = true`; las pruebas de las políticas
  de seguridad (`tests/rls.test.mjs`) siguen en verde; la 2.x y la 3.0 abren y funcionan.

---

## FASE 1 · Datos y modelo relacional

### 1.1 Medir (P20) · solo lectura, riesgo cero
Contar cuántos nombres de `organismo` y `ente` del histórico, el directorio y las notificaciones **no coinciden** con
`dependencias` y `entes`. Sin esto no se sabe cuánta limpieza hay.

### 1.2 Llaves foráneas sin afectar lo publicado (P21, P22, P23)
La clave del método: **la columna de texto vieja se queda**, de modo que la app publicada sigue escribiendo igual.

| Paso | Qué se hace | ¿Afecta lo publicado? |
|---|---|---|
| 1 | Agregar `dependencia_id` / `ente_id` **vacíos y opcionales** | No |
| 2 | Llenarlos emparejando el nombre escrito (con `org_oficial()`, que ya existe). Lo que no empareje se revisa a mano | No |
| 3 | Un disparador rellena el id solo cuando la app publicada inserta o cambia el texto | No: la app no se entera |
| 4 | Crear la llave como `not valid` y luego `validate constraint` (no bloquea la tabla) | No |
| 5 | Crear los índices de las columnas con llave (P22) | No |
| 6 | Cuando la app nueva escriba el id, retirar el texto viejo | Solo entonces, con versión nueva publicada |

Orden de prioridad: histórico, directorio y notificaciones (`dependencia_id`); histórico (`ente_id`); `pm_planes.ente_id`
obligatorio; uuid sueltos hacia `profiles(id)` (P23).
**No se toca** `audit_log` y **no se apunta** al `id` del histórico mientras la carga de Excel lo borre y reinserte (P24).

### 1.3 Cifrado de datos sensibles (P8, P27, P16)
Qué se cifra y por qué: Resumen sencillo del [README de la Ley 1581](LEY_1581_README.md) (parte A). Primero el **celular**
y las **copias de Supabase** (diarias desde el 5-dic-2026).

**Aviso honesto:** el cifrado **no puede ser totalmente invisible**, porque la app publicada lee el celular
directamente de la tabla y hoy hay un índice único sobre el número en claro (`ux_directorio_telefono`) y una restricción
de formato. Por eso se hace en modo compatible:

| Paso | Qué se hace | ¿Afecta lo publicado? |
|---|---|---|
| 1 | Columnas nuevas: celular cifrado y su **huella** (para mantener la unicidad). La clave va en **Vault**, nunca en el repositorio | No |
| 2 | Llenarlas desde la columna actual | No |
| 3 | Función del servidor que entrega el número descifrado **solo a los roles autorizados** | No |
| 4 | Versión nueva de la app (2.x y 3.0) que lee por esa función. **Aquí sí hay una publicación** y se prueba el envío de WhatsApp | Sí: con tu aprobación, versión nueva |
| 5 | Vaciar la columna de celular en claro y ajustar índice y restricción | Solo después del paso 4 |

Mientras tanto: **cifrar la copia de Supabase** (diaria) (P27), **no guardar el texto completo** del WhatsApp ni datos
personales innecesarios (P12) y **revisar si hay datos sensibles** en el texto libre y en los PDF de esta aplicación (P16).

### 1.4 Documentos de la Fase 1
Política de tratamiento, aviso de privacidad, RNBD, contratos con encargados (P1 a P7): los lleva Jurídica y avanzan **en
paralelo**; no dependen del código.

### Fase 1 termina cuando
- Todas las llaves de la parte B del Resumen sencillo están creadas y validadas (menos las marcadas «no»).
- El celular está cifrado y la columna en claro vaciada.
- Las copias están cifradas.
- La auditoría verifica `ok = true` y todas las pruebas están en verde.

---

## FASE 2 · Backend como intermediario

> **Alcance decidido el 1-dic-2026: la construimos nosotros.** La decisión del 11-nov-2026 había dejado el backend
> (F5 a F8 del plan de migración) como hoja de ruta para DATIC; esa parte queda reemplazada. Hoy **no existe código de
> backend** en el repositorio. Esta fase deja escrito **qué debe cumplir** ese backend y se construye **después de la
> Fase 1**. El plan técnico base es la sección 9 de [migracion/README.md](migracion/README.md).
> **Sigue abierto:** dónde se instala el backend. GitHub Pages solo sirve páginas estáticas; un backend necesita un
> servidor o servicio aparte, y el alojamiento definitivo lo decide DATIC (D-19); mientras tanto, alojamiento propio (Erika, 8-dic-2026, P-15).

### 2.1 Qué hace cada pieza

| Pieza | Responsabilidad |
|---|---|
| **Frontend** | Pantallas. No habla con la base. Solo con el backend |
| **Backend (FastAPI)** | **Reglas de negocio, permisos por rol, cifrado/descifrado, enmascarado, orquestación, tareas programadas** |
| **Base de datos** | **Almacena** y es la **última defensa**: llaves foráneas, `check`, `unique`, políticas RLS y la cadena de auditoría |

**Una observación mía, para que la decidas:** conviene que la base quede *simple* en lógica, pero **no «sin
restricciones»**. Las llaves foráneas, las restricciones, RLS y los disparadores de auditoría deben quedarse en la base,
aunque el backend también valide. Así, si un error del backend se salta una regla, la base lo rechaza. El plan actual
también lo dice: el backend se conecta con el rol `ce_app` **sin** `BYPASSRLS` y fija el usuario en cada transacción
(migracion/README.md §9.4). Lo que sí sale de la base son las reglas de negocio complejas y los envíos (RPC y Edge
Functions), que pasan al backend.

### 2.2 Permisos por rol en cada endpoint
Los roles que existen hoy son cinco ([01_schema.sql:50](../supabase/01_schema.sql#L50)): `admin`, `alcalde`,
`secretario`, `enlace` y `control_interno`. Reglas:

1. **Negar por defecto.** Un endpoint sin regla de rol explícita responde 403.
2. **La dependencia sale de la sesión, nunca del cuerpo de la petición.** Un secretario no puede pedir datos de otra
   dependencia cambiando un parámetro.
3. **El rol se verifica en el servidor en cada llamada**, no solo se oculta el botón en pantalla.
4. **Una prueba automática por cada par endpoint × rol**: cada rol no autorizado debe recibir 403. La matriz de la
   base (rol × tabla × operación) ya se prueba en `tests/rls.test.mjs` (89 verificaciones); la del backend se agrega
   encima.
5. **Todo intento denegado se registra** (rol, endpoint, hora), sin guardar datos personales.

Punto de partida de quién escribe, tomado de [MODELO_DE_DATOS.md](MODELO_DE_DATOS.md) (**verificar contra las políticas
reales antes de construir**):

| Recurso | Escribe |
|---|---|
| Cuentas (`profiles`) y catálogos (`entes`, `dependencias`) | admin |
| Requerimientos | admin y enlace (crear); cierre por función |
| Directorio | admin, alcalde |
| Notificaciones (bitácora) | admin, alcalde, control_interno |
| Tema manual y revisión de cruces | admin, alcalde, control_interno |
| Planes de mejoramiento (`pm_*`) | admin, control_interno; el avance solo por función |
| Auditoría | nadie (solo disparadores) |

### 2.3 Estabilidad, crecimiento y alta concurrencia
Cada punto trae algo que se **mide**; sin una meta no se sabe si alcanza.

| Tema | Qué se necesita |
|---|---|
| **Meta de carga** | **Hoy: unos 80 usuarios simultáneos** (dato de Erika, 1-dic-2026). **Decidido por Erika el 8-dic-2026: el backend debe aguantar 240 usuarios simultáneos** (3 veces los de hoy), con respuesta de menos de 2 segundos; la prueba de carga (B-44) mide 80, 150 y 240 |
| **Sin estado** | El backend no guarda nada en memoria; se pueden correr varias copias detrás de un balanceador |
| **Conexiones** | Usar el pooler de la base y un tope de conexiones por copia (el plan ya contempla el modo transacción) |
| **La auditoría no debe hacer fila** | Hoy cada escritura toma un candado global ([01_schema.sql:188](../supabase/01_schema.sql#L188)); medir y rediseñar (P25) |
| **Consultas** | Índices en las llaves (P22); paginación obligatoria; `current_rol()` envuelto en `(select …)` tras medir (P26) |
| **Protección** | Límite de peticiones por usuario, tiempos máximos y reintentos seguros (escrituras idempotentes) |
| **Tareas programadas** | Un solo ejecutor a la vez (candado en la base), para que dos copias no manden dos veces el mismo aviso |
| **Observabilidad** | Registro con identificador de petición, métricas, chequeo de salud |
| **Pruebas de carga** | Con datos ficticios a 10 y 100 veces el volumen actual (P28), antes de producción |
| **Alojamiento y plan de la base** | El definitivo lo decide DATIC (D-19); mientras tanto, alojamiento propio (Erika, 8-dic-2026, P-15). El plan gratuito de Supabase tiene límites: por verificar |

### 2.4 Orden de construcción (resumen del plan de migración)
`identidad` y `auditoria` primero, luego `catalogos`, `directorio`, `historico`, `analitica`, `archivo`,
`requerimientos`, `notificaciones`, `planes` y `respaldos`. Al terminar: se desactiva el acceso directo del navegador a
la base y se rotan las claves.

### 2.5 Lo que el plan técnico actual NO tiene y hay que agregarle (P29, P30)
- Cifrado de columnas y enmascarado de datos personales **en el servidor**.
- Las llaves foráneas: por eso la **Fase 1 va antes**, para que DATIC escriba el backend sobre un modelo ya ordenado.
- La matriz de permisos por endpoint de la sección 2.2.
- Metas de concurrencia de la sección 2.3.

---

## Preguntas abiertas

1. ~~¿La Fase 2 la construimos nosotros o sigue para DATIC?~~ **Respondida 1-dic-2026: la construimos nosotros.**
2. ~~¿Cuántos usuarios simultáneos?~~ **Respondida 1-dic-2026: unos 80 hoy.** **Meta decidida el 8-dic-2026: 240 simultáneos** (Erika).
3. ¿Estás de acuerdo con que la base conserve llaves, restricciones, RLS y auditoría (sección 2.1)?
4. ¿Quién aprueba el cifrado y el criterio de seguridad por parte de la Alcaldía (Jurídica, DATIC)?
5. ¿Dónde se instala el backend? El definitivo lo decide DATIC (D-19). **Mientras tanto (Erika, 8-dic-2026): en un alojamiento nuestro** (P-15 de `backend/PREGUNTAS_ABIERTAS.md`).
6. ~~¿Se actualiza `CLAUDE.md`?~~ **Respondida 1-dic-2026: actualizado** (secciones «Backend» y «NO ALUCINAR»).

## Bitácora

| Fecha | Cambio |
|---|---|
| 1-dic-2026 | Creación: orden de las dos fases, método compatible para llaves y cifrado, reglas de permisos por endpoint y de concurrencia |
| 1-dic-2026 | Erika decide: la Fase 2 la construimos nosotros y la meta es unos 80 usuarios simultáneos. Se actualizan decisiones, alcance de la Fase 2, meta de carga y preguntas abiertas (5 y 6 nuevas) |
