# Validación del script 56, la función `respaldo`, el arranque del backend y el instalador como producción

Validador independiente, 16-dic-2026, PR #195. Sin conexión a Supabase ni a Render: PostgreSQL real con PGlite, el código real de la
función `respaldo` con Supabase simulado, y la imagen del backend en GitHub Actions.

**Veredicto: aprobado con correcciones (ya aplicadas en la rama).** El script 56 y la función no necesitaron cambios; sí la
restauración, el arranque con varios procesos y el instalador.

| Archivo que se ejecuta o despliega | md5 |
| --- | --- |
| `supabase/56_copia_incluye_descargas.sql` | `2948065ac9f4454aefc36b29fb827f5e` |
| `supabase/functions/respaldo/index.ts` | `4422c38bab29735a6bd00aa6d08af629` |
| `supabase/functions/respaldo/cifrado.js` (sin cambios) | `fd7765fb75d868f1ea0c2d385ecd92a7` |

## Errores hallados y corregidos

1. **Una copia de producción no se podía restaurar en una instalación completa**, ni una copia anterior al script 43 en la base de
   hoy. La restauración ponía en NULL las columnas que la copia no trae y fallaba: `null value in column "avisos_activo" of relation
   "config" violates not-null constraint`. El defecto es anterior a este PR. La transacción se deshacía (la base no quedaba dañada),
   pero la copia no servía sin editar el SQL a mano. Ahora solo se escriben las columnas que trae la copia; las demás toman su valor
   por defecto.
2. **Al revés, se perdían datos en silencio:** si a la base le faltaba una columna de la copia, ese dato se descartaba sin avisar.
   Ahora se detiene antes de borrar nada y nombra las columnas; para descartarlas a propósito está `--sin-columnas`.
3. **Con `CE_PROCESOS=2`, un fallo al construir la aplicación dejaba el servidor vivo sin atender a nadie.** Reproducido con la
   biblioteca PyJWT rota: uvicorn reponía los procesos sin fin. Ahora el servidor termina con código 3. Con un proceso, que es el
   valor por defecto, no pasaba.
4. **Una opción mal escrita del instalador (`--como-producion`) generaba el completo**, con el 24 y el 37, y terminaba bien. Ahora se
   rechaza con código 2.
5. La prueba de los permisos del 56 no notaba que se quitara el `revoke`, y la de un proceso no notaba que se abrieran dos. Reforzadas.
   En Windows, las pruebas del arranque cortaban la consola de quien las corría; ya no.

## Lo comprobado

| Pregunta | Resultado |
| --- | --- |
| Ida y vuelta | Sin cifrar y cifrada: todas las tablas idénticas, contadores al día, cadena íntegra, descargas con su usuario y fecha originales |
| Copia como las de producción de antes del 43 (sin `descargas` ni `pm_avisos`) | Se restaura en la instalación completa y en la de producción; `descargas` queda como estaba y sale un aviso |
| Cuentas que ya no existen en `auth.users` | El perfil y las descargas conservan el uuid |
| ¿Puede quedar a medias? | No: una sola transacción, los disparadores se apagan solo dentro de ella y quedan encendidos al final. En `psql` se agrega `ON_ERROR_STOP=1`: sin él, la base tampoco cambia, pero la orden termina como si nada |
| Quién usa `respaldo_lote` | Solo `service_role`; `anon` y `authenticated` reciben «permission denied», antes y después del 55 |
| Orden con el 54 y el 55 | Probado 55→56, 56→55 y sin el 54: verificaciones en `true`. Sobre una base como producción con el 55 ya puesto, los permisos quedan idénticos a los de antes |
| ¿El 55 deja ciega la prueba del 56? | No: `respaldo_lote` ya existe (23) y conserva sus permisos. Además la prueba se los da a todos y se los quita a `service_role` antes de repetir el 56, y quitar el `revoke` la hace fallar |
| Repetición, guarda y reversa | Se repite; ante una función desconocida no cambia nada; la reversa devuelve la del 23 letra por letra. Sin «drop» ni «truncate» en ninguno de los tres archivos |
| Función nueva sin el 56 | La copia diaria sale completa menos `descargas` y deja un aviso. Con el 56 y la función anterior: nada cambia |
| Cifrado | La parte que cifra no cambia; la copia sale cifrada si existe `RESPALDO_CLAVE` |
| Tabla nueva sin copia | Con un script 57 de ensayo: falla `copia-descargas-56.test.mjs` aunque no se regenere la huella, y `respaldo.test.cjs` si se regenera |
| Backend sin `CE_PROCESOS` | Un proceso, puerto 8000 en todas las direcciones, sin cabecera `server`, código 2 si la configuración está mal y 3 si la base no responde. Los valores de proxy son los mismos de la orden anterior |
| Imagen con 512 MB y media CPU | 1 proceso: listo en 4 s, 46 MiB, se detiene en 0 s con código 0. 2 procesos: 9 s, 122 MiB, 1 s, código 0 |
| Proceso que muere | Se repone solo y el servicio sigue respondiendo (prueba nueva) |
| Monitor con 2 procesos | Lo cubre `backend/tests/contrato/test_monitor_procesos.py` (dos servidores reales que comparten la carpeta) |

## Mutaciones

Veinte cambios a propósito: 14 sobre la restauración, la función y el 56; 2 de una tabla nueva; 4 del arranque y del instalador. Dos no
se detectaban (punto 5) y ahora sí.

## Orden de despliegue

Primero en `control-entes-prueba`; si todo sale como se indica, lo mismo en producción.

1. `supabase/consultas/lectura_previa_56.sql` → `antes del 56`, `true`, `descargas`. Otro resultado: detenerse.
2. `supabase/56_copia_incluye_descargas.sql` → cuatro columnas en `true`.
3. Guardar la versión actual de la función `respaldo` (los dos archivos).
4. Desplegar `index.ts` y `cifrado.js` con *Verify JWT* apagado, como hoy: encendido, la tarea programada no podría entrar.
5. Sin sesión → 401.
6. Crear una copia (Configuración → «Crear copia ahora»): evento «Copia de seguridad creada» con formato 3 y `cifrada: true`, y
   **ningún** aviso «Copia SIN descargas» ni «SIN cifrar». `conteo.descargas` no basta: también dice 0 si la tabla se omitió.
7. Al día siguiente, revisar la copia de las 11:00 p. m.

**Volver atrás:** desplegar la versión guardada; si hace falta, `supabase/consultas/deshacer_56.sql`. Las copias hechas con `descargas` se
siguen restaurando.

**Backend:** al unir, Render despliega solo. No hay que tocar variables. Si la versión nueva no pasa `/salud`, por la vez anterior
(8-dic) Render mantiene la que estaba; se vuelve atrás con un despliegue del commit anterior.

## Riesgos y lo que falta

- La función no se ejecutó en el entorno de Supabase: lo comprueban los pasos 5 y 6 en la base de prueba.
- Cada copia manual ocupa uno de los 14 puestos y desplaza a la más antigua.
- `--como-produccion` trae también los scripts que aún no se han ejecutado en producción (hoy, al menos el 56).
- Con 2 procesos, si uno muere mientras la base no acepta conexiones, termina el servidor entero y lo levanta el contenedor o Render.
- Render con 2 procesos: por verificar. El valor por defecto es 1 y no cambia.
