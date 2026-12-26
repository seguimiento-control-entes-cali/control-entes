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

## 3. Correcciones del 26-dic-2026 (implementador; con la autorización de Erika del 26-dic: «si te autorizo»)

Por validar por otro agente. Datos y frases ficticios; nada contra Supabase real.

### PR #256 (rama `fix/copia-externa-autenticada`)

| # | Cómo quedó | Dónde | Prueba que lo detecta |
|---|---|---|---|
| H-1 | `descifrar` se niega a escribir dentro del repositorio salvo en `datos_privados/` («No se abre dentro del repositorio…»); `.gitignore` cubre `/copia/`, `copia*.tar.gz`, `*.tar.gz.enc`, `*.parcial` y `restaurar*.sql`; la guía trabaja todo en `datos_privados\` (también `tar -C` y `--salida` de `restaurar.sql`) y termina con un paso 5 de borrado y `git status` | `scripts/cifrar-copia.mjs` (`expuestaEnElRepositorio`), `.gitignore`, `docs/RESPALDOS.md` «Copia externa cifrada» | `tests/cifrar-copia.test.mjs` §8 y §9 (incluye `git check-ignore` de 6 nombres) |
| H-2 | `cifrar` y `descifrar` no reemplazan un archivo existente («Ya existe… podría ser la copia de otro día»); segunda barrera al renombrar; la guía dice seguir a `tar` solo si salió «✓» | `principal` y `escribirSinMedias` | §6 |
| H-3 | Se escribe `<salida>.parcial` (con `fsync`), se comprueba y solo entonces se renombra; si algo falla se borra el `.parcial` | `escribirSinMedias` | §7 (corte simulado, `.parcial` viejo, nada a medias) |
| H-4 | La guía dice que el artefacto llega en `copia-control-entes-cifrada.zip` (extraerlo primero) y que las líneas de PowerShell se escriben una por una | `docs/RESPALDOS.md` pasos 1 y 2 | §9 |
| H-5 | **Reproducido** en este equipo (OpenSSL 3.5.9): el `openssl` nativo de Windows (Git `ucrt64`) toma la frase en **Windows-1252**; el de msys (`/usr/bin/openssl`) y el de Linux, en UTF-8. Causa corregida: para las copias anteriores el programa prueba UTF-8 y, si la frase tiene tildes o ñ, Windows-1252, y avisa cuál sirvió. Vector fijo hecho con el `openssl` de Windows dentro de la prueba (corre también en Linux) y prueba con el `openssl` del equipo y frase con tildes (en GitHub, el de Linux). Por verificar: frase escrita en la ventana de `cmd` (página 850), no reproducida | `bytesWindows1252`, `formasDeLaFrase`, `descifrarAnterior` | §4 |
| H-6 | Encabezado del flujo otra vez de 13 líneas y la orden de cifrado en las líneas 50-51 (como el `openssl` de antes): las citas `copia-externa.yml:4, 9-10, 14, 17, 32-33, 44, 46, 50, 55, 59` vuelven a ser ciertas; `ANEXO_EVIDENCIAS.md:747` cita `:50`; `DOCUMENTO_DATIC.md` con checkout y upload-artifact v7 | `.github/workflows/copia-externa.yml` | §5 (comprueba cada línea citada) |

Las copias del método viejo se siguen abriendo (vector de `openssl` de Linux, el de Windows y el `openssl` del equipo).

Resultados en este equipo (Windows, Node 24.22.1):
- `node tests/cifrar-copia.test.mjs` → `cifrar-copia: 94 verificaciones correctas`.
- **Mutaciones: 18/18 detectadas** (cada una rompe una corrección y la prueba falla): sin negarse a salida existente (2 variantes),
  escribir directo, no borrar el `.parcial`, renombrar antes de comprobar, guarda de repositorio apagada (3 variantes), solo UTF-8,
  tabla Windows-1252 corrida, sin aviso, encabezado con una línea más, guía sin `.zip`, sin «una por una», abriendo en la raíz,
  sin borrado, `.gitignore` sin `*.parcial` y sin `restaurar*.sql`. Programa en `scratchpad/mutar256.cjs` (fuera del repositorio).

### PR #258 (rama `feat/ensayo-recuperacion`)

| Pendiente | Cómo quedó | Evidencia |
|---|---|---|
| Correr el ensayo con `6d01177` | Hecho en la rama temporal `validacion/ensayo-258-26dic` (copia del flujo `temp-ensayo-26dic.yml` disparada por `push`: GitHub solo lanza a mano flujos que están en `main`). La comprobación del validador **pasa contra un Auth real**: «Quien estaba retirado sigue sin poder entrar, ni con una contraseña correcta» → OK (`user_banned`) | Corrida [52132888313](https://github.com/seguimiento-control-entes-cali/control-entes/actions/runs/52132888313): `trasladadas` 13 de 13 y `recreadas` 13 de 13; «0 intentos de hablar con *.supabase.co, *.onrender.com, *.pooler.supabase.com» |
| Daños provocados después de recuperar | Comprobación nueva en `tests/recuperacion/ensayo.mjs`: fila cambiada, eslabón de la auditoría, rol, cuenta borrada (cada uno en una transacción que se deshace) y un archivo reemplazado y devuelto. Todos notados y todo igual al final | Misma corrida: «notados: fila, eslabón (1 roto), rol, cuenta, archivo; después, todo igual». La primera corrida (52131964720) falló por un error de esta comprobación (rutas con espacios), corregido en `9b71104` |
| Copias dañadas (la prueba de daños en PGlite) | `scripts/restaurar-respaldo.mjs` ahora se detiene con mensaje claro, sin traza y sin escribir `restaurar.sql` ante: `.gz` cortado, JSON incompleto, sin orden, tabla con conteo > 0 sin datos, texto de tabla cortado, conteo que no cuadra, fila que no es objeto, nombre de tabla inválido, tabla fuera del orden; el SQL se escribe en `.parcial` y se renombra. Prueba nueva `tests/restaurar-copia-danada.test.mjs` (registrada en `ejecutar-pruebas.cjs`): 14 daños antes del SQL (incluye cifrada con bit cambiado, otra frase, sin frase y cortada), 3 que detiene la base dejándola **idéntica** (huella de todas las tablas) y 2 de auditoría que nota `verificar_respaldo.sql`; al final la copia buena devuelve la base exacta | Corrida [52132888301](https://github.com/seguimiento-control-entes-cali/control-entes/actions/runs/52132888301): «restaurar-copia-danada: 57 verificaciones correctas». **Mutaciones 12/12** (11 las detecta la prueba nueva; quitar `begin;` no se nota en PGlite porque una orden de varias sentencias ya va en una transacción implícita, y la detecta `tests/respaldo.test.cjs:52`) |
| Documento: 11 → 12 comprobaciones; permisos del instalador | `docs/backend/ENSAYO_RECUPERACION.md`: ahora **13** (retirada + daños), resultado nuevo con tiempos reales, y aclara que roles, RLS y permisos salen de `00_instalar_todo.sql`, no de la copia | Commit `86bf396` |

Efecto en otra prueba: `tests/copia-descargas-56.test.mjs` (caso 7b) borraba los datos de tres tablas pero dejaba su conteo, cosa que la
función real no hace (sin la tabla anota conteo 0, `supabase/functions/respaldo/index.ts:140`); con la regla nueva esa copia es «dañada».
Se ajustó el dato de la prueba (borra también el conteo, como ya hacía su línea 176) en `cccdfab`; lo que prueba no cambia.

Locales (Windows): `node tests/ensayo-recuperacion.test.mjs` → 45 comprobaciones OK; `node tests/respaldo.test.cjs` → 145
verificaciones. La prueba PGlite se omite en este equipo (no tiene PGlite; no se instaló nada) y corrió en GitHub.

Rama temporal `validacion/ensayo-258-26dic`: solo trae los dos flujos `temp-*.yml` y `.github/temp-mutar-258.cjs` encima del código
del PR; **no se une a `main`**; queda en GitHub para que el validador repita la corrida (borrarla después: por decidir).
La rama local vieja `validacion/ensayo-256-258` (c1cb0b0, solo la unión de las dos ramas del 20-dic) no se subió ni se usó.

### Fuera de estos PR, visto en GitHub (no se esconde)

«Vulnerabilidades» sale en rojo en las dos ramas desde hoy por **avisos nuevos** de `npm audit` en el frontend: `jsdom` y `parse5`
(altos, con arreglo; dependencias de desarrollo). No lo causan estos cambios (en `main` 933db68 estaba en verde el 21-dic, antes de los
avisos); no es una comprobación obligatoria para unir. Hay que actualizar esas dependencias en un PR aparte.

## 4. Validación del 26-dic-2026 (validador distinto del implementador)

Con la autorización de Erika del 26-dic (corregir, copias dañadas, mutaciones y rama temporal en GitHub, con datos ficticios). Nada
contra Supabase real: todo en este equipo (Windows, Node 24.22.1) o dentro de GitHub Actions (Supabase y PGlite que nacen y mueren en
la corrida). No se unió ni se publicó nada.

| PR | Veredicto |
|---|---|
| #256 copia externa autenticada (`52ee26b`) | **VALIDADO CON CORRECCIONES** (una falla real en la guarda de H-1, corregida) |
| #258 ensayo de recuperación (`21f34bc`) | **VALIDADO CON CORRECCIONES** (sin cambios en los programas; faltaban 3 pruebas) |

### 4.1 PR #256: H-1 a H-6, comprobados uno por uno

| # | ¿Quedó corregido? | Cómo se comprobó |
|---|---|---|
| H-1 | Sí, **con un hueco que se cerró** (abajo, F-1) | `expuestaEnElRepositorio` (`scripts/cifrar-copia.mjs:115-125`) y la negativa en `principal` (`:173-177`); `git check-ignore` de los 6 nombres; la guía trabaja solo en `datos_privados\` (`docs/RESPALDOS.md`, pasos 1-5) |
| H-2 | Sí | `principal` se niega antes de leer (`:169-172`) y `escribirSinMedias` vuelve a mirar antes de renombrar (`:144`); prueba §6 |
| H-3 | Sí | escribe `<salida>.parcial` con `fsync` y renombra solo tras comprobar; si falla borra el `.parcial` (`:131-150`); prueba §7 y mutación V11 |
| H-4 | Sí | guía, pasos 1 y 2 (`.zip` y «una por una»); prueba §9 |
| H-5 | Sí | `formasDeLaFrase`/`descifrarAnterior` prueban UTF-8 y Windows-1252 (`:58-98`); vector del openssl de Windows en la prueba §4; mutación V7 |
| H-6 | Sí | líneas citadas de `copia-externa.yml` (4, 9-10, 14, 17, 32-33, 44, 46, 50, 55, 59) comprobadas por la prueba §5 |

Otras comprobaciones pedidas: una frase equivocada o un archivo alterado se rechazan con «No se pudo descifrar…» y salida 1, sin dejar
archivo ni `.parcial` y sin escribir la frase en pantalla (prueba §2, §6 y mutación V2); el flujo recibe la frase solo por variable de
entorno y la única impresión es `ls -lh` del archivo cifrado (`copia-externa.yml:44-54`); si el cifrado falla, el paso se detiene y no
se define `ARCHIVO` (prueba Linux «si no se puede cifrar…», mutación V14). La copia sin cifrar que queda en `$RUNNER_TEMP` si el
cifrado falla muere con el equipo de GitHub (lectura; no se sube).

**Errores hallados y corregidos (commit `52ee26b`):**

- **F-1 (media, H-1 no cerrado del todo).** La guarda tomaba como «fuera del repositorio» cualquier ruta relativa que empezara por dos
  puntos (`rel.startsWith('..')`). Comprobado: `..copia.tar.gz` y `..datos/copia.tar.gz` **dentro** del repositorio devolvían «no
  expuesta» y `git check-ignore` no los cubre, así que la copia abierta se podía subir. Ahora solo cuentan `..` y `../…`. Además, en
  Linux `DATOS_PRIVADOS/` (mayúsculas) ya no se acepta: git no la ignora allí (en Windows y macOS sí).
- **F-2 (baja).** La comprobación «la copia recién cifrada se abre igual» no tenía prueba (mutación V4 sobrevivía en el diseño): se
  separó en `comprobarCifrada` (exportada) y se prueba con una copia dañada: no se guarda ni queda `.parcial`.
- **F-3 (baja, guía).** La orden de `openssl` para copias anteriores reemplaza sin avisar un `copia.tar.gz` existente y, con «bad
  decrypt», deja un archivo a medias (H-2 por esa vía). La guía ahora lo advierte; la prueba exige que su `-out` vaya a `datos_privados/`.
- Prueba agregada para los bordes 0xA0 y 0xFF de Windows-1252.

`node tests/cifrar-copia.test.mjs` → `cifrar-copia: 104 verificaciones correctas` (Windows); en Linux (GitHub) 110.

**Mutaciones propias (14, distintas de las 18 del implementador):** 12 en Windows con `scratchpad/mutar256v.cjs` (fuera del
repositorio) y 4 en Linux (job `mutaciones-256-linux` de la rama temporal, corrida
[52141345876](https://github.com/seguimiento-control-entes-cali/control-entes/actions/runs/52141345876); V10 corre en los dos).
Detectadas 13: V1 sin CRC de gzip en copias anteriores, V2 la frase en el mensaje de error, V3 el «..» de F-1, V4 comprobación tras
cifrar siempre buena, V5 `.gitignore` sin `/copia/`, V6 sin `*.tar.gz.enc`, V7 Windows-1252 sin 0xA0, V8 guía con `openssl -out` en
la raíz, V9 sin aviso de frase faltante, V10 mayúsculas en Linux, V11 sin borrar el `.parcial`, V12 el flujo sin borrar lo que va
sin cifrar (solo en Linux), V14 el flujo que sube la copia sin cifrar si falla el cifrado. **Equivalente:** V13 (quitar `set -euo
pipefail`): GitHub ya corre los pasos con `bash -e` y el paso no tiene tuberías; por eso no cambia nada.

### 4.2 PR #258

**Corridas citadas, leídas con la API (registro línea por línea):**

| Corrida | Commit | Resultado |
|---|---|---|
| 52132888313 (ensayo) | `8cde705` | success; `recreadas` y `trasladadas`: 13 de 13, 0 intentos hacia los proyectos reales |
| 52135357271 (ensayo) | `733d1be` | success; las dos 13 de 13 («Quien estaba retirado sigue sin poder entrar…» OK; daños «fila, eslabón (1 roto), rol, cuenta, archivo; después, todo igual») |
| 52132888301 (mutaciones) | `8cde705` | success; restaurar-copia-danada 57, 12/12 mutaciones |
| 52135357321 (mutaciones) | `733d1be` | success; 12/12, y la prueba del 56 sin mutar en verde |

Repetidas por el validador en la rama temporal con el último código: ensayo 52139529063 (`2fbfeed`) y 52141345880 (`ef4a671`, con la
prueba nueva): las dos en success, 13 de 13 en los dos casos y 0 intentos; mutaciones 52141345876: las 12 del implementador siguen
detectadas.

**Lógica revisada (lectura):**

- **Copias reales válidas no se rechazan.** La función real anota `conteo[t] = filas.length` aunque la tabla no exista y no la pone en
  `tablas_texto` (`supabase/functions/respaldo/index.ts:136-140`); `restaurar-respaldo.mjs:115` solo detiene si el conteo es **mayor
  que 0** y faltan los datos. Así pasan: producción sin `pm_avisos` (el ensayo instala «como producción, sin `pm_avisos`» y restaura
  28 de las 29 tablas: lo ejerce con la función real), copias viejas sin `descargas` ni `pm_motivos` (sin esas tablas en el orden ni
  en el conteo; prueba del 56, secciones 3 y 7) y la función nueva sobre una base sin el 56 (sección 7 con el código real de la
  función). La mutación N2 (`> 0` → `>= 0`) la detecta la prueba del 56. El conteo sale de las mismas filas leídas, así que no puede
  diferir por escrituras simultáneas (`index.ts:112-140`).
- **Caso 7b de `copia-descargas-56`** (`cccdfab`): correcto. Sin el cambio, la prueba falla con «nombra estas tablas pero no trae sus
  datos» (mutación de control N10); con él prueba lo mismo de antes (columnas que la base no tiene).
- **Persona inactiva bloqueada:** `recrear-desde-copia.mjs:71` usa `BLOQUEO` de `gestion-cuentas/reglas.js:28` (876000h, el de
  «Desactivar»); comprobado contra Auth real en el ensayo (OK en los dos casos). Observación baja: una cuenta que **ya existía** en el
  destino con el mismo uuid se deja igual (`:60-65`) aunque la copia la tenga inactiva; en el flujo normal no pasa (se crea en un
  servidor vacío y la primera vez ya queda bloqueada).

**Error hallado (pruebas incompletas, sin cambio en los programas; commits `cec204f` y `21f34bc`):** de 11 mutaciones propias
sobrevivieron 3: N3 (no notar una comilla suelta al final del texto de una tabla), N4 (notar solo filas de **menos**, no de más) y N8
(no notar un cierre `]` de más). El programa ya las detiene, pero ninguna prueba lo exigía. Se agregaron tres casos a
`tests/restaurar-copia-danada.test.mjs` (fila repetida, `]` de más, `"` suelta) → 66 verificaciones, y el documento del ensayo los
nombra.

**Mutaciones propias (11, distintas de las 12 del implementador), corrida 52141345876: 11/11 detectadas** (antes de las pruebas
nuevas, 8/11 en 52139528985): N1 deja el `.parcial` con los datos, N2 rechaza tablas ausentes con conteo 0, N3, N4, N5 bloqueo de
24 h, N6 y N7 aceptar `http://localhost.<otro>` en `restaurar-archivos` y `recrear-desde-copia`, N8, N9 gzip cortado leído a medias
(`finishFlush`), N10 control de `cccdfab`, N11 perfiles sin correo válido. Programa: `.github/temp-mutar-258-validador.cjs` de la
rama temporal.

### 4.3 Los dos PR juntos y con `main`

`git merge-tree` con `main` 933db68: #256 + main, #258 + main y #256 + #258 sin conflictos (los dos tocan `docs/RESPALDOS.md`,
`INSTALACION_Y_MIGRACION.md`, `LIMITACIONES_Y_PENDIENTES.md`, `EXPLICACION_SENCILLA.md`, `scripts/README.md` y
`tests/ejecutar-pruebas.cjs` en partes distintas). En la unión de los dos, la guía sigue abriendo todo en `datos_privados/` (revisado
con `git grep` sobre el árbol unido).

### 4.4 Locales y GitHub

- `prettier --check "src/**/*.{js,css}"` (3.10.3, el de `boundaries-7`): «All matched files use Prettier code style!» en las dos ramas.
  Los archivos tocados por el validador también pasan Prettier.
- **`npm run lint` no se pudo correr aquí:** el control de permisos del equipo bloqueó `scripts/build.mjs` (lee `configuracion.json`,
  que trae un correo). No se intentó por otra vía. Ninguno de los dos PR toca `src/`; el lint lo corre GitHub en «Pruebas».
- GitHub: en `52ee26b` (#256) y `cec204f` (#258) Pruebas, Frontend 3.0, Backend y Secretos en verde; «Vulnerabilidades» en rojo por
  `jsdom`/`parse5` (otro agente lo atiende). Leída la protección de `main` con la API: las obligatorias son `pruebas`,
  `frontend (America/Bogota)`, `frontend (UTC)` y `backend-puerta`; «Vulnerabilidades» **no** es obligatoria.

### 4.5 Por verificar

- La primera copia externa real con el programa nuevo y abrirla con la frase real (L-21).
- Frase escrita en la ventana de `cmd` (página 850) para copias anteriores hechas a mano (no reproducido).
- Tamaños grandes (cerca de 1,5 GB): no probado.
- El ensayo en un proyecto de Supabase en la nube (ya anotado en `ENSAYO_RECUPERACION.md` §5).
- La rama temporal `validacion/ensayo-258-26dic` sigue en GitHub (no se une a `main`); borrarla requiere decisión.
