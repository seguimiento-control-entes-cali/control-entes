# Validación de los PR #256 y #258

20-dic-2026. Validador independiente (no es quien los hizo). Sin tocar Supabase ni ejecutar flujos contra proyectos reales.
**La validación quedó incompleta:** el control automático de permisos del equipo bloqueó varias órdenes. Abajo se separa lo que se
ejecutó, lo que solo se leyó y lo que falta.

| PR | Veredicto |
|---|---|
| #256 copia externa con cifrado autenticado (`567b52b`) | **CON CORRECCIONES, sin aplicar.** El cifrado funciona; no unir hasta corregir H-1 a H-4 |
| #258 ensayo de recuperación (`c76ce03` + corrección `6d01177`) | **CON CORRECCIONES, una aplicada.** No unir sin una corrida del ensayo con ese cambio |

## 1. PR #256

### Ejecutado (Windows, Node 24.22.1, datos ficticios)

| Prueba | Resultado |
|---|---|
| Copia hecha con la orden exacta del flujo anterior (`openssl enc … -pass env:`), frase con `$` y comillas | Se abre idéntica, con el aviso del formato anterior |
| Cifrar y abrir con el programa nuevo, frase con ñ, tildes, `$` y comillas (3 MB) | Idéntica |
| Copia nueva cortada a 100.000 bytes | «No se pudo descifrar», salida 1 |
| Copia anterior con un byte cambiado en la mitad | «No se pudo descifrar la copia anterior», salida 1, sin archivo |
| Copia anterior creada con el `openssl` de Windows y frase con ñ y tildes | **No se abre** con el programa (ver H-5) |
| Unión de prueba de las dos ramas entre sí, y de #256 con `main` (`git merge-tree`) | Sin conflictos |

### Leído en el código, no ejecutado por el validador

- La frase va por variable de entorno; no pasa por argumentos y ningún mensaje la incluye.
- Si el cifrado falla, el paso termina ahí (`set -euo pipefail`), `ARCHIVO` no se define y el paso de subir no corre. La prueba del PR
  ejecuta ese paso con una frase corta, solo en Linux (GitHub, en verde).
- Las alertas siguen igual: el límite de 3 días y «Mantener encendida esta tarea» no cambian.

### Hallazgos (sin corregir)

| # | Gravedad | Qué pasa | Corrección propuesta |
|---|---|---|---|
| H-1 | Alta | Las instrucciones abren la copia en la raíz del repositorio, que es público. `copia/`, `copia.tar.gz` y `restaurar.sql` tienen datos reales sin cifrar y `.gitignore` no los cubre: un `git add` los subiría | Trabajar en `datos_privados/` (ya ignorada), agregar esos nombres a `.gitignore` y un paso final para borrarlos |
| H-2 | Media | Si la apertura falla y ya había un `copia.tar.gz` de otro día, ese archivo queda ahí (comprobado) y la línea siguiente, `tar xzf`, lo descomprime: se restauraría la copia equivocada | No reemplazar ni aceptar una salida que ya existe, y seguir a `tar` solo si salió «✓» |
| H-3 | Media | La salida se escribe directamente con su nombre definitivo: un disco lleno o un corte puede dejar un `.tar.gz` incompleto (por lectura) | Escribir en `<salida>.parcial`, comprobar y después cambiar el nombre |
| H-4 | Media | `docs/RESPALDOS.md`: no dice que GitHub entrega el artefacto dentro de un `.zip`, ni que las líneas van una por una (pegadas juntas, `Read-Host` puede tomar la siguiente como la frase; por lectura) | Agregarlo |
| H-5 | Baja | El `openssl` de este Windows lee las tildes de la frase de otra forma. Las copias del flujo se hicieron en Linux; por verificar allí con tildes | Recomendar siempre el programa de Node |
| H-6 | Baja | El encabezado del flujo creció 4 líneas y corre las citas `copia-externa.yml:NN` de `ANEXO_EVIDENCIAS.md` y otros | Acortarlo a las 13 líneas de antes |

### Falta

- Mutaciones propias sobre `cifrar-copia.mjs` y el flujo.
- Tamaños grandes: solo se probó con 3 MB. El programa guarda varias copias del archivo en memoria, así que el límite de 1,5 GB es
  dudoso (por lectura); la copia real pesaba 2,7 MB el 18-dic-2026.
- La primera copia real y abrirla con la frase real (ya anotado en L-21).

## 2. PR #258

### Corregido y subido (`6d01177`)

**Quien estaba retirado volvía a poder iniciar sesión.** «Desactivar» deja el perfil inactivo **y** bloquea el ingreso en Auth.
`recrear-desde-copia.mjs` creaba todas las cuentas sin ese bloqueo: la persona retirada podía pedir contraseña nueva y abrir sesión (el
perfil inactivo le seguía negando los datos). Ahora se crea bloqueada, con el mismo valor de `gestion-cuentas`. En el modo `trasladadas` no
pasaba: se exporta la fila completa. Los roles no cambian: vienen del perfil de la copia.

Se agregaron su prueba, una comprobación nueva en el ensayo (una persona retirada, con contraseña correcta, no entra), direcciones
engañosas para `recrear-desde-copia.mjs` y que `restaurar-archivos.mjs` no pida reemplazar archivos por defecto.
`ensayo-recuperacion: 45 comprobaciones OK`.

**Mutaciones propias: 13.** Al principio se notaron 11; con las pruebas agregadas, las 13.

### Revisado

- `restaurar-archivos.mjs` no quedó más débil contra producción: sigue exigiendo https, y sin https solo acepta este mismo equipo; la huella
  SHA-256 se sigue comprobando antes de subir y las claves nuevas ya no viajan en `Authorization`.
- El ensayo solo corre en GitHub Actions y con destino local, sin secretos de GitHub, y el cortafuegos se pone antes y se comprueba al final (lectura).
- Corrida 50723238317: los dos casos terminaron en `success` sobre `b248171`. No se pudo leer su registro línea por línea.

### Falta

- **Correr el ensayo con `6d01177`.** La comprobación nueva no se ha ejecutado contra un Auth real; hasta entonces no se sabe si la acepta.
  El flujo es solo manual y no está en `main`.
- **Daños provocados después de recuperar** (una fila, un archivo, un eslabón, un rol, una cuenta): no se ejecutaron. Por lectura, las
  huellas por tabla, `verificar_respaldo.sql`, `verificar.sql` y las huellas de archivos deberían notarlos; no está demostrado.
- `ENSAYO_RECUPERACION.md` todavía dice 11 comprobaciones (ahora son 12) y no aclara que los permisos del servidor nuevo salen del instalador, no de la copia.
