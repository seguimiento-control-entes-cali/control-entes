# Ensayo de recuperación en otro servidor

Responde a una pregunta: si se pierde el proyecto de Supabase, ¿las copias alcanzan para volver a tener la aplicación con sus
datos, sus archivos y sus usuarios? El ensayo hace una copia, **borra el servidor** y lo recupera en otro vacío.

Corre dentro de GitHub Actions, con datos ficticios y una Supabase que nace y muere en la corrida. No usa secretos y no hace ninguna
petición a los proyectos reales: un cortafuegos las corta y las cuenta, y la cuenta debe ser 0.

## 1. Cómo se corre

GitHub → **Actions** → «Ensayo de recuperación en otro servidor» → **Run workflow**. Tarda unos dos minutos y corre dos casos a la vez:

| Caso | Qué pasó con el servidor viejo | De dónde salen las cuentas |
|---|---|---|
| `trasladadas` | Todavía respondía y se alcanzó a exportar las cuentas | `scripts/trasladar-cuentas/exportar.sql` e `importar.sql`: misma contraseña y mismo segundo factor |
| `recreadas` | Se perdió sin aviso: solo quedan la copia y los archivos | `scripts/trasladar-cuentas/recrear-desde-copia.mjs`: mismo identificador, contraseña y segundo factor nuevos |

El resultado sale en la página de la corrida (Summary) y como artefacto por 90 días: tiempos, comprobaciones y huella de cada
tabla. Archivos: `.github/workflows/ensayo-recuperacion.yml`, `tests/recuperacion/`; prueba sin red: `tests/ensayo-recuperacion.test.mjs`.

## 2. Qué hace

1. **Servidor de origen.** Enciende una Supabase, la instala con `00_instalar_todo.sql` como producción (sin
   `pm_avisos`; con el 42 y el 57 aparte, y también el 37, que producción aún no tiene), crea 6 cuentas de los 5 roles y carga datos ficticios de un tamaño parecido al real: 3.651 filas del histórico, 205
   requerimientos, un plan, directorio con celulares cifrados y 25 archivos (4,8 MB).
2. **Copia.** Llama a la función `respaldo` real, que la cifra con una frase creada en esa corrida. Los archivos se bajan con el
   mismo programa de la copia externa (`scripts/copia-externa.mjs`).
3. **Pérdida.** Borra los contenedores y los discos del origen, y comprueba que no quedó nada.
4. **Recuperación**, en un servidor vacío, con el orden de `docs/datic/INSTALACION_Y_MIGRACION.md` (repositorio privado control-entes-documentos) §5: base (00) → clave de los celulares y
   42 → cuentas → `restaurar.sql` → `restaurar-archivos.mjs`. Antes intenta abrir la copia con otra frase y una copia con un bit
   cambiado: las dos se deben rechazar. **Los permisos del servidor nuevo (roles de la base, RLS, permisos de las funciones y
   depósitos) salen del instalador `00_instalar_todo.sql`, no de la copia**: la copia solo trae datos. Si el instalador de ese
   día no es el que corresponde a los datos, la restauración se detiene y nombra lo que falta.
5. **Comprobaciones** contra lo anotado antes de la pérdida: **13** (eran 11; el 20-dic se agregó la de la persona retirada y el
   26-dic la de daños provocados). Si una sola falla, la corrida sale en rojo.
6. **Daños provocados**, ya recuperado: una fila cambiada, un eslabón de la auditoría, el rol de una persona y una cuenta borrada
   (cada uno dentro de una transacción que se deshace), y un archivo reemplazado por otro (luego se devuelve el original). Cada daño
   lo debe notar su comprobación (huellas por tabla, `verificar_respaldo.sql`, `verificar.sql` y huellas SHA-256 de los archivos), y
   al final todo debe quedar igual.

Además, **copias dañadas** antes de restaurar (sin Docker, en PostgreSQL de prueba PGlite; `tests/restaurar-copia-danada.test.mjs`):
copia cortada, cifrada con un bit cambiado, con otra frase o sin frase, JSON incompleto, sin orden, sin los datos de una tabla, con el
texto de una tabla cortado o con basura al final, con una fila de menos, una de más o una que no es un objeto, con nombres de tabla inválidos o fuera del orden. Cada una
se detiene con un mensaje claro y **sin escribir `restaurar.sql`**. Tres que solo nota la base (una tabla o una columna que la base no
tiene y un dato que no acepta, en la penúltima tabla) detienen el SQL y la base queda **exactamente** como estaba. Dos cambios dentro
de la auditoría de la copia pasan al restaurar, pero `verificar_respaldo.sql` los nota: por eso siempre se verifica después.

## 3. Resultado

Ejecución [52132888313](https://github.com/seguimiento-control-entes-cali/control-entes/actions/runs/52132888313) (26-dic-2026,
rama temporal `validacion/ensayo-258-26dic` con el código de `feat/ensayo-recuperacion` y una copia del flujo disparada por
`push`, porque GitHub solo deja lanzar a mano los flujos que ya están en `main`; PostgreSQL 17.12, Supabase CLI 3.7.0): los dos
casos correctos, **13 de 13** comprobaciones en cada uno y **0** intentos de hablar con los proyectos reales o con Render. Copia de
4.262 registros en 28 tablas (148 KB cifrada). La corrida anterior, del 20-dic (`b248171`,
[50723238317](https://github.com/seguimiento-control-entes-cali/control-entes/actions/runs/50723238317)), tenía 11 comprobaciones.

**Tiempo de máquina, en segundos:**

| Paso | `trasladadas` | `recreadas` |
|---|---|---|
| Encender la Supabase nueva, con sus funciones | 10,2 | 10,0 |
| Instalar la base (00) y el cifrado del celular (42) | 0,8 | 0,7 |
| Cuentas | 0,1 | 0,7 |
| Datos: abrir la copia y ejecutar `restaurar.sql` | 0,3 | 0,3 |
| Archivos: comprobar huellas y subirlos | 0,5 | 0,4 |
| Contraseñas nuevas y segundo factor del administrador | no aplica | 1,1 |
| **Total** (lo que imprime el ensayo, redondeado) | **12** | **13** |

**Salida de las comprobaciones** (caso `recreadas`; en `trasladadas` son las mismas, con «su misma contraseña y el mismo segundo factor»):

```
OK    Conteo y huella de cada tabla, iguales: 28 tablas, 4262 filas
OK    Auditoría íntegra y con las mismas huellas (verificar_respaldo.sql): 315 registros, 0 huellas distintas, 0 eslabones rotos
OK    Cada cuenta con su perfil y sus autorías (verificar.sql): 7 cuentas, 468 autorías, 0 huérfanas
OK    Archivos iguales, uno por uno (SHA-256): 25 archivos
OK    Los 5 roles ingresan con contraseña nueva y ven lo mismo que antes: requerimientos que ve cada uno: admin 205, alcalde 205, ci 205, secretario 7, enlace 7
OK    Una contraseña equivocada no entra
OK    Quien estaba retirado sigue sin poder entrar, ni con una contraseña correcta
OK    Control Interno abre un PDF recuperado; el enlace no abre uno ajeno
OK    Los celulares cifrados se leen con la clave guardada aparte
OK    El Super administrador verifica la cadena de auditoría desde la API
OK    Los daños provocados se notan: una fila, un eslabón, un rol, una cuenta y un archivo: notados: fila, eslabón (1 roto), rol, cuenta, archivo; después, todo igual
OK    Se puede seguir trabajando: los consecutivos y la auditoría continúan
OK    El servidor nuevo hace su propia copia cifrada: 4264 registros, 148 KB

13 de 13 comprobaciones correctas. Tiempo de máquina: 13 s.
```

Copias dañadas (`tests/restaurar-copia-danada.test.mjs`, PGlite en GitHub Actions, misma rama temporal, corrida
[52132888301](https://github.com/seguimiento-control-entes-cali/control-entes/actions/runs/52132888301)): 57 verificaciones correctas; con los 3 casos que agregó el validador del 26-dic (fila de más y basura al final),
66 ([52141345876](https://github.com/seguimiento-control-entes-cali/control-entes/actions/runs/52141345876)).

## 4. Lo que hay que tener guardado fuera del servidor

Sin esto no se recupera todo, aunque la copia esté bien:

| Qué | Si falta |
|---|---|
| La última copia de datos y los archivos (copia externa, `docs/RESPALDOS.md`) | No hay qué restaurar |
| La frase `RESPALDO_CLAVE` y la frase de la copia externa | Las copias no se abren |
| La clave `ce_clave_celular` | Los celulares cifrados no se pueden leer; hay que escribirlos otra vez |
| El archivo de cuentas exportado (secreto) | Todos ponen contraseña nueva y el Super administrador inscribe de nuevo su segundo factor. Las cuentas **no están en ninguna copia automática** |
| Las hojas membretadas (depósito `plantillas`) | No están en la copia (L-06) |

## 5. Lo que este ensayo no demuestra

- **No es el tiempo total de recuperación (RTO).** Son segundos de máquina en un equipo de GitHub que ya bajó los programas. No
  cuenta decidir, buscar las frases, descargar la copia externa, crear el proyecto en la nube, poner los secretos y las tareas
  programadas, publicar la 3.0 apuntando al proyecto nuevo ni avisar a los usuarios. Ese tiempo se mide con personas y se
  acuerda con DATIC.
- **No se ha hecho en un proyecto de Supabase en la nube ni en un servidor de la Alcaldía.** Quedan por verificar allí: que la versión de Auth
  acepte crear cuentas con el identificador indicado (el programa se detiene si no), que el segundo factor trasladado sirva en
  un proyecto con otras claves, y los permisos del usuario del SQL Editor.
- **El correo.** El ensayo pone las contraseñas nuevas con un enlace pedido por la consola; en la realidad cada persona usa «¿Olvidó
  su contraseña?», que depende del correo y de sus límites de envío.
- **El sobre de la copia externa** se prueba aparte (L-21): aquí se usan la copia y los archivos ya sacados del paquete.
- **La pantalla.** Se comprueba por la API lo que ve cada rol; la 3.0 en el navegador la prueba el robot (`E2E_SUPABASE_LOCAL.md`).
