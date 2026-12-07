# Guía paso a paso: contraseña de ce_app y secreto de GitHub para la prueba real (B-40, B-41 y B-43)

Fecha: 7-dic-2026. Para: Erika. Solo para el proyecto de PRUEBA `control-entes-prueba` (nunca producción).

## Antes de empezar: qué es esto y en qué orden va

1. **Claude** ejecuta el script 37 en `control-entes-prueba` (paso B-40, con tu «sí» del 7-dic-2026), después de que
   otro agente lo valide. Antes corre la lectura previa `supabase/consultas/lectura_previa_37.sql` (solo lectura).
   El 37 crea el rol `ce_app` **sin contraseña**: nadie puede entrar con él todavía.
2. **Tú** le pones la contraseña a `ce_app` (sección 1). Claude no la ve ni la escribe (regla de seguridad).
3. **Tú** guardas la cadena de conexión como secreto de GitHub (sección 2).
4. **Tú o Claude** corren el flujo «Backend · prueba real» (sección 3). Ese flujo solo LEE: no cambia nada en la base.

Lo que nunca debe pasar: escribir la contraseña en un archivo, un correo, un chat (tampoco con Claude) o un documento.
Solo va en dos lugares: el SQL Editor (una vez) y el secreto de GitHub.

## 1. Crear la contraseña y ponérsela a ce_app

### 1.1 Crear una contraseña larga y aleatoria (en tu equipo)

1. Abre **Windows PowerShell** (menú Inicio → escribe «PowerShell» → Enter).
2. Copia y pega esta línea completa y presiona Enter:

   ```powershell
   $b = New-Object byte[] 32; [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); -join ($b | ForEach-Object { $_.ToString('x2') })
   ```

3. Sale una línea de **64 letras y números** (solo 0-9 y a-f). Esa es la contraseña.
   - Se genera con el generador criptográfico de Windows (.NET `RandomNumberGenerator`), no con un dado ni a mano.
   - Solo tiene letras y números a propósito: la documentación de Supabase pide «codificar» los símbolos especiales
     de la contraseña dentro de la cadena de conexión (página «Postgres Roles»); sin símbolos no hay que codificar
     nada y no hay errores al pegarla.
4. Déjala en la ventana de PowerShell mientras haces los pasos 1.2 y 2 (no la guardes en un archivo). Al terminar,
   cierra PowerShell.

### 1.2 Ponérsela a ce_app en el SQL Editor de control-entes-prueba

1. Entra a Supabase y abre el proyecto **control-entes-prueba** (fíjate bien en el nombre arriba a la izquierda: NO
   `control-entes`, que es producción).
2. Menú de la izquierda → **SQL Editor** → **New query** (consulta nueva, en blanco).
3. Pega esta línea y reemplaza `ESCRIBA_AQUI_LA_CONTRASENA` por la contraseña del paso 1.1 (deja las comillas
   simples):

   ```sql
   alter role ce_app password 'ESCRIBA_AQUI_LA_CONTRASENA';
   ```

4. Presiona **Run**. Debe responder «Success. No rows returned».
   - Si dice que el rol `ce_app` no existe: el paso B-40 (script 37) todavía no se ha ejecutado; avísale a Claude.
5. **Borra** el texto de esa consulta del editor (Ctrl+A y Supr) y **no la guardes** como consulta guardada
   («snippet»). Si el panel la guardó solo en el historial o en la lista de consultas, elimínala de ahí. Si Supabase
   guarda o no un historial de lo ejecutado en el SQL Editor: **por verificar**; por eso se borra a mano.
6. Si el panel muestra el aviso «Potential issues» o pide confirmar, es por el tipo de orden: puedes confirmar.

Nota (por verificar en Supabase): no se sabe si el registro interno de la base guarda el texto de las órdenes `alter
role ... password`. Si DATIC lo exige, la contraseña de producción (paso B-53b, más adelante) se puede fijar de otra
forma; para la base de prueba, con datos ficticios, este método basta.

## 2. Crear el secreto en GitHub

### 2.1 Armar la cadena de conexión (en el Bloc de notas, sin guardar el archivo)

1. En el panel de **control-entes-prueba**, botón **Connect** (arriba). Elige la conexión **Transaction pooler**
   (el «pooler compartido» en «modo transacción»; el nombre exacto de la opción en el panel: por verificar, la
   documentación de Supabase solo dice «Click Connect, choose the method»).
2. Copia de ahí el **servidor (host)**. Termina en `.pooler.supabase.com`. La documentación de Supabase dice que se
   copie del panel y no se arme a mano, porque lleva un número interno («Connect to your database»).
3. Arma esta cadena reemplazando las dos partes en MAYÚSCULAS:

   ```
   postgresql://ce_app.znyodmfsuqegjhaknggt:LA_CONTRASENA@EL_SERVIDOR:6543/postgres?sslmode=require
   ```

   - `ce_app.znyodmfsuqegjhaknggt` es el usuario: para un rol propio por el pooler compartido, la documentación de
     Supabase dice «If you connect as a custom role through the shared pooler, the username is [ROLE].[PROJECT-REF]»
     (página «Connect to your database»). `znyodmfsuqegjhaknggt` es la referencia de control-entes-prueba (CLAUDE.md).
   - `6543` es el puerto del modo transacción (misma página).
   - `sslmode=require` obliga a que la conexión vaya cifrada.
   - Nunca debe aparecer `xnerfqmjgunqddpwpoep` (producción): si aparece, el flujo se detiene solo.

### 2.2 Guardarla en GitHub

Pasos de la documentación de GitHub («Using secrets in GitHub Actions»), en el repositorio
`seguimiento-control-entes-cali/control-entes`:

1. Entra al repositorio en GitHub.
2. Debajo del nombre del repositorio, clic en **Settings**.
3. En la barra de la izquierda, sección «Security»: **Secrets and variables** → **Actions**.
4. Pestaña **Secrets**.
5. Botón **New repository secret**.
6. **Name** (nombre exacto, en mayúsculas): `CE_PRUEBA_BD_URL`
7. **Secret**: pega la cadena completa del paso 2.1 (sin espacios al inicio ni al final).
8. Botón **Add secret**.

GitHub no vuelve a mostrar el valor (solo deja reemplazarlo). Borra la cadena del Bloc de notas y ciérralo sin guardar.

Es el **único** secreto que necesita este flujo.

## 3. Correr la prueba real

Requisito: el flujo debe estar en `main` (documentación de GitHub: «To trigger the `workflow_dispatch` event, your
workflow must be in the default branch»). Queda en `main` cuando se una el PR de esta rama, tras su validación.

1. Repositorio en GitHub → pestaña **Actions**.
2. A la izquierda, clic en **Backend · prueba real**.
3. Botón **Run workflow** → rama `main` → **Run workflow**.
4. Espera unos minutos. Verde = todo bien. Rojo = abre la ejecución y lee el paso que falló:
   - «Falta el secreto CE_PRUEBA_BD_URL»: no se creó el secreto o el nombre no es exacto.
   - «DETENIDO: la cadena apunta a PRODUCCIÓN» o «no es la de control-entes-prueba»: se copió la cadena equivocada.
   - «password authentication failed»: la contraseña de la cadena no coincide con la del paso 1.2. La base de
     conocimiento de Supabase avisa que, tras cambiar una contraseña, el pooler puede tardar un poco en tomarla:
     espera unos minutos y vuelve a correrlo antes de cambiar nada.
   - Cualquier otro error: cópialo a Claude (el mensaje de error no trae la contraseña: GitHub oculta los secretos en
     los registros).

Qué comprueba (todo de SOLO LECTURA, con un usuario inventado; archivo `backend/tests/prueba_real/test_conexion_real.py`):
que el pooler entrega la sesión como `ce_app` sin privilegios; que sin cambiar de rol no lee tablas ni ejecuta
funciones privilegiadas; que solo puede cambiarse a `authenticated`; que `auth.uid()` devuelve el usuario fijado; y que
el pool del backend funciona por el pooler, incluida la reutilización de la conexión.

## 4. Si hay que deshacerlo

- Quitarle el acceso a la prueba: borrar el secreto en GitHub (Settings → Secrets and variables → Actions → el secreto →
  Remove) o cambiar la contraseña de `ce_app` repitiendo la sección 1.
- Dejar `ce_app` inerte en la base: `supabase/consultas/deshacer_37.sql` (lo ejecuta Claude con tu aprobación).
