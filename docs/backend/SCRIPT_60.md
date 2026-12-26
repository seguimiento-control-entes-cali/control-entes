# Script 60 · Motivo obligatorio para cerrar un plan y para eliminar planes, hallazgos y acciones

Archivo: `supabase/60_motivo_cierre_y_eliminacion.sql`. Lectura previa: `supabase/consultas/lectura_previa_60.sql`.
Reversa: `supabase/consultas/deshacer_60.sql`. Prueba: `tests/motivo-cierre-eliminacion-60.test.mjs` (PGlite).

## Qué pidió Erika (20-dic-2026)

- «Cerrar un plan: … está bien, pero debe escribir por qué lo cierra.» Control Interno sigue cerrándolo (los mismos
  roles de hoy); lo nuevo es el motivo escrito.
- «Si alguien registra mal un hallazgo, … lo puede eliminar, pero debe colocar por qué lo elimina.» Lo mismo para el
  plan y la acción. Los roles y los estados en que se puede eliminar no cambian: nadie gana permisos.
- El motivo se exige en la pantalla **y en la base**, para que una llamada directa a la API no lo salte. Quién, cuándo,
  qué decía el registro y por qué quedan en la auditoría encadenada y se ven en la app.

Esto cierra la brecha B7 de `L-42` (`docs/datic/LIMITACIONES_Y_PENDIENTES.md`).

## Qué cambia en la base

1. **Cierre del plan** (parte A del script):
   - Columnas nuevas en `pm_planes`: `cierre_motivo`, `cierre_por`, `cierre_por_email` y `cierre_at`.
   - Disparador `trg_pm_z60_cierre_motivo` con la función `pm_planes_cierre_guard()` (`before insert or update`).
     - Al **entrar** a `cerrado` con usuario, exige un motivo de 10 a 1000 caracteres (sin contar espacios al inicio y
       al final). Anota quién (`auth.uid()` y su correo de `auth.users`) y cuándo.
     - Mientras sigue cerrado, esos cuatro datos no se cambian.
     - Al reabrir, se vacían. El cierre anterior queda en la auditoría.
   - El nombre `trg_pm_z60_…` no empieza por `trg_pm_planes_`: así no cambia el orden de los disparadores que revisan
     los scripts 40, 43 y 51.
2. **Eliminación con motivo** (parte B):
   - Tabla nueva `pm_motivos`:
     - Columnas: operación, tabla, registro, plan, descripción, motivo, usuario, correo, `txid` y fecha.
     - Solo la leen admin, alcalde y Control Interno (política `pm_motivos_read`). Nadie escribe en ella directamente.
     - Cada fila entra a `audit_log` por `audit_trigger`, que sí va en la copia de seguridad.
   - `pm_borrado_guard()` conserva sus tres reglas del script 13 y sigue sin `security definer`, con
     `search_path=public` (lo del 54). Al final, si hay usuario, anota el motivo con `pm_motivo_anotar`. Eso incluye lo
     que se va en cascada con su plan o su hallazgo.
     - Sin motivo (`pm.motivo_eliminar` vacío o corto), se rechaza con «Escriba el motivo de la eliminación (mínimo 10
       caracteres). Si la pantalla no lo pide, recargue la aplicación.».
     - `pm_motivo_anotar` solo anota dentro del disparador de borrado (`pg_trigger_depth() > 0`): llamada aparte (por la
       API o con SQL y el ajuste puesto a mano) responde «El motivo de una eliminación lo anota la base al eliminar, no se
       escribe aparte». Así no puede quedar un motivo de algo que no se borró (validador del #251).
   - Función nueva `pm_eliminar_con_motivo(p_tipo, p_id, p_motivo)`:
     - Es `security invoker`, así que borra con los permisos y la RLS de quien la llama.
     - Con `plan` llama a `pm_eliminar_plan`; con `hall` o `acc` hace el `delete`.
     - Si no borró nada, responde «No se eliminó: el registro no existe o su rol no puede eliminarlo».
3. **La papelera muestra el motivo** (parte C):
   - Función nueva `pm_papelera_con_motivo()`: es `pm_papelera()` del 20 más `motivo` y `motivo_por`.
   - Los lee de la auditoría, de la fila de `pm_motivos` de la misma transacción (`txid`).

4. **La copia de seguridad lleva `pm_motivos`** (parte D):
   - `respaldo_lote` (la del 56) admite también `pm_motivos`, como hizo el 56 con `descargas` (hallazgo AD-43: ninguna
     tabla de la base queda fuera de la copia). Mismos permisos: solo `service_role`; solo lee.
   - La función `respaldo` (`supabase/functions/respaldo/index.ts`) lista `pm_motivos` en `TABLAS`. Si se despliega
     antes que el 60, la copia sale igual, sin esa tabla, y deja en Salud del sistema el aviso «Copia SIN pm_motivos:
     falta ejecutar supabase/60_motivo_cierre_y_eliminacion.sql».

Sin usuario (SQL Editor, tareas del servidor) todo sigue como antes. «Importar Excel» y «Restaurar» de la papelera
(`pm.interno`) no cierran ni borran por esta vía.

Qué **no** cambia:

- las políticas existentes;
- los demás disparadores y su orden;
- `pm_eliminar_plan`, `pm_papelera`, `pm_restaurar` y `audit_trigger`;
- los datos.

El traslado (`pm_traslados`) no lleva motivo: no hizo parte del pedido.

## Protección

- Es una sola transacción. Si algo no es lo esperado, se detiene sin cambiar nada (los `raise exception` del inicio).
- `pm_borrado_guard` debe ser la del 13 (huella normalizada `6f3324a0…`) o la de este script (`f2660168…`). No puede
  ser `security definer` y sus tres disparadores del 13 deben estar activos.
- `respaldo_lote` debe ser la del 56 (`1697653f…`) o la de este script (`e6cc851d…`). Por eso el 60 va después del 56.
- Si ya existen columnas, tabla o disparador con el mismo nombre y otra forma, se detiene.
- Es idempotente: se puede repetir. El 54 se puede repetir después.
- Permisos de las funciones nuevas:
  - `revoke all … from public, anon, authenticated, service_role`, y después `grant execute` a `authenticated` (las
    que llama la app) y `service_role`;
  - `pm_borrado_guard` queda solo para `service_role`, como la dejó el 54.
- El texto no contiene la palabra que rechaza el conector de Supabase.
- Verificación final: 10 columnas que deben salir todas `true` (la décima, `copia_con_motivos`).

## Orden seguro de despliegue

La 3.0 publicada hoy no manda motivo. La 3.0 nueva puede encontrarse con una base sin el 60. Por eso:

1. **La 3.0 nueva funciona con y sin el 60.**
   - Averigua si la base tiene el 60 preguntando por `cierre_motivo` (`v60` en `datos()`).
   - Sin el 60, no pide motivo y elimina como siempre: la ventana avisa que falta el script.
   - La papelera usa `pm_papelera()` si no encuentra `pm_papelera_con_motivo`.
2. **La 3.0 vieja con el 60 en la base** no puede cerrar ni eliminar. Recibe el mensaje de la base, que pide escribir
   el motivo y, si la pantalla no lo pide, recargar la aplicación. Nada se borra ni se cierra sin motivo.
3. **El backend** (`backend/`) lee las columnas `cierre_*` y llama a las funciones nuevas: necesita el 60 en la base a la
   que se conecta (como ya pasa con el 43 y el 51).

Pasos, en este orden (estado: 1 a 4 hechos, el 4 en producción el 26-dic-2026; 4b hecho en prueba y en producción salvo
comprobar la copia siguiente con `pm_motivos`; falta el 5. Detalle: `docs/backend/EJECUCION_SCRIPT_60.md`):

| Paso | Qué                                                                                                                                                                    | Por qué                                                                                                                            |
| ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| 1    | Validar el PR con otro agente y unirlo con GitHub en verde.                                                                                                            | Regla de siempre.                                                                                                                  |
| 2    | En `control-entes-prueba`: `lectura_previa_60.sql` («antes del 60»), el 60 (10/10 `true`) y la lectura previa otra vez («con el 60»). Hacerlo **justo después de unir**. | Render de prueba se actualiza solo con `main` y su `/planes/datos` lee `cierre_*`: falla contra la base de prueba hasta este paso. |
| 3    | Publicar la 3.0 con `node scripts/publicar-pages.mjs`.                                                                                                                 | Sin el 60 en producción se comporta como hoy (no pide motivo).                                                                     |
| 4    | En producción: lectura previa, el 60 (10/10 `true`) y lectura previa después; conteos de planes, hallazgos, acciones y auditoría iguales, y 0 eslabones rotos.           | Desde aquí se exige el motivo.                                                                                                     |
| 4b   | Desplegar la función `respaldo` desde `main` (`index.ts` y `cifrado.js`, Verify JWT apagado como hoy), primero en prueba y luego en producción, guardando antes la versión actual. Comprobar: sin sesión 401 y la copia siguiente con `pm_motivos` en el conteo y sin aviso «Copia SIN». Requiere el «sí» de Erika (despliegue de una función). | Sin este paso la copia diaria sale sin `pm_motivos` y deja el aviso; no se pierde nada más. |
| 5    | Comprobar en la 3.0 con un caso ficticio en prueba: cerrar un plan con y sin motivo, eliminar un hallazgo con motivo y verlo en la papelera.                           | Por verificar con la app real.                                                                                                     |

El servidor de producción en Render (si ya existe cuando se ejecute el paso 4) debe tener desplegado un `main` que
incluya este PR antes de encender el grupo de planes.

## Cómo deshacerlo

`supabase/consultas/deshacer_60.sql` (solo con la aprobación de Erika):

- devuelve `pm_borrado_guard` a la del 13;
- **desactiva** (no quita) el disparador del cierre;
- conserva columnas, tabla, funciones y lo ya anotado, que siguen en la auditoría;
- deja `respaldo_lote` con `pm_motivos`: la tabla se conserva y la copia la sigue llevando.

Repetir el 60 lo deja como antes.

## Pruebas

- `tests/motivo-cierre-eliminacion-60.test.mjs`. La base es el 00 sin el 60, en dos versiones: completa y como
  producción (sin 24 ni 37). Cubre:
  - la lectura previa;
  - el script, su repetición y el 54 repetido después;
  - el cierre: sin motivo, corto, largo, con espacios, quién y cuándo, sin cambios después y al reabrir;
  - los borrados directos rechazados (DELETE por la API, `pm_eliminar_plan` sin motivo);
  - los roles: la dependencia borra su acción en borrador con motivo, otra dependencia no, la dependencia no elimina
    hallazgos, Control Interno no borra acciones sueltas y el alcalde no elimina planes;
  - la cascada con un motivo por registro y el mismo `txid`;
  - la papelera con motivo y la restauración;
  - quién lee `pm_motivos`;
  - la cadena de auditoría íntegra, la reversa y repetir;
  - `respaldo_lote` entrega `pm_motivos` y, si `respaldo_lote` no es la del 56 ni la del 60, el script se detiene sin
    cambiar nada.
- La copia: `tests/respaldo.test.cjs` (todas las tablas de la base en la copia, en `respaldo_lote` y en el instalador),
  `tests/respaldo-con-ids.test.mjs` (copia, daño y restauración con filas en `pm_motivos`) y
  `tests/copia-descargas-56.test.mjs` (el 56 se prueba sobre una base sin el 60 y el aviso nombra el script de cada tabla).
  - Con `CE_PROBAR_COMO=antes` debe fallar.
- La 3.0:
  - `frontend/pruebas/datos-planes-escritura.test.ts`: demostración y Supabase simulado;
  - `datos-planes-memoria.test.ts`: papelera con y sin el 60;
  - `datos-api-interruptor.test.ts`: rutas del backend.
- Backend:
  - `tests/unit/test_planes_escrituras.py`;
  - `tests/integracion/test_planes_escrituras_api.py`: cierre con motivo, eliminar con motivo, DELETE sin motivo
    rechazado y papelera con motivo;
  - contrato OpenAPI y matriz de permisos.
