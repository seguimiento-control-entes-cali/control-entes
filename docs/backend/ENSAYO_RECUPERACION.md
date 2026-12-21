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
4. **Recuperación**, en un servidor vacío, con el orden de `docs/datic/INSTALACION_Y_MIGRACION.md` §5: base (00) → clave de los celulares y
   42 → cuentas → `restaurar.sql` → `restaurar-archivos.mjs`. Antes intenta abrir la copia con otra frase y una copia con un bit
   cambiado: las dos se deben rechazar.
5. **Comprobaciones** contra lo anotado antes de la pérdida. Si una sola falla, la corrida sale en rojo.

## 3. Resultado

Ejecución [50723238317](https://github.com/seguimiento-control-entes-cali/control-entes/actions/runs/50723238317) (código
`b248171`, PostgreSQL 17.12, Supabase CLI 3.7.0): los dos casos correctos, **11 de 11** comprobaciones en cada uno y 0 peticiones a los
proyectos reales. Copia de 4.261 registros en 28 tablas (148 KB cifrada).

**Tiempo de máquina, en segundos:**

| Paso | `trasladadas` | `recreadas` |
|---|---|---|
| Encender la Supabase nueva, con sus funciones | 9,0 | 9,6 |
| Instalar la base (00) y el cifrado del celular (42) | 0,5 | 0,7 |
| Cuentas | 0,1 | 0,6 |
| Datos: abrir la copia y ejecutar `restaurar.sql` | 0,2 | 0,3 |
| Archivos: comprobar huellas y subirlos | 0,4 | 0,4 |
| Contraseñas nuevas y segundo factor del administrador | no aplica | 1,1 |
| **Total** | **10** | **13** |

**Salida de las comprobaciones** (caso `recreadas`; en `trasladadas` son las mismas, con «su misma contraseña y el mismo segundo factor»):

```
OK    Conteo y huella de cada tabla, iguales: 28 tablas, 4261 filas
OK    Auditoría íntegra y con las mismas huellas (verificar_respaldo.sql): 315 registros, 0 huellas distintas, 0 eslabones rotos
OK    Cada cuenta con su perfil y sus autorías (verificar.sql): 6 cuentas, 468 autorías, 0 huérfanas
OK    Archivos iguales, uno por uno (SHA-256): 25 archivos
OK    Los 5 roles ingresan con contraseña nueva y ven lo mismo que antes: requerimientos que ve cada uno: admin 205, alcalde 205, ci 205, secretario 7, enlace 7
OK    Una contraseña equivocada no entra
OK    Control Interno abre un PDF recuperado; el enlace no abre uno ajeno
OK    Los celulares cifrados se leen con la clave guardada aparte
OK    El Super administrador verifica la cadena de auditoría desde la API
OK    Se puede seguir trabajando: los consecutivos y la auditoría continúan
OK    El servidor nuevo hace su propia copia cifrada: 4263 registros, 148 KB

11 de 11 comprobaciones correctas. Tiempo de máquina: 13 s.
```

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
