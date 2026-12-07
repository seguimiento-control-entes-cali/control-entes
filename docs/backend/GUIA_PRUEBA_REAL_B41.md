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
Solo va en UN lugar: el secreto de GitHub. Al SQL Editor va su huella SCRAM, no la contraseña (sección 1).

## 1. Crear la contraseña y ponérsela a ce_app

### 1.1 Crear la contraseña y su «huella» SCRAM (en tu equipo)

Por qué así (validación del 7-dic-2026): lo que se escribe en el SQL Editor puede quedar en su historial, y Supabase
solo oculta la contraseña en el registro de la base cuando la orden sale bien; si falla (por ejemplo, porque `ce_app`
aún no existe), el registro de errores la guarda en claro (base de conocimiento de Supabase «Provisioning Postgres role
credentials without exposing them in logs»; esa página también pide no dejar secretos en el historial del SQL Editor).
Por eso al SQL Editor NO va la contraseña: va su **huella SCRAM-SHA-256**, que PostgreSQL acepta tal cual y de la que
no se puede sacar la contraseña (64 caracteres aleatorios). La contraseña solo va al secreto de GitHub.

1. Abre **Windows PowerShell** (menú Inicio → escribe «PowerShell» → Enter).
2. Copia y pega este bloque completo y presiona Enter:

   ```powershell
   $r = [Security.Cryptography.RandomNumberGenerator]::Create()
   $b = New-Object byte[] 32; $r.GetBytes($b); $clave = -join ($b | ForEach-Object { $_.ToString('x2') })
   $sal = New-Object byte[] 16; $r.GetBytes($sal)
   $kdf = New-Object Security.Cryptography.Rfc2898DeriveBytes($clave, $sal, 4096, [Security.Cryptography.HashAlgorithmName]::SHA256)
   $h = New-Object Security.Cryptography.HMACSHA256 -ArgumentList (,$kdf.GetBytes(32))
   $ck = $h.ComputeHash([Text.Encoding]::ASCII.GetBytes('Client Key')); $sk = $h.ComputeHash([Text.Encoding]::ASCII.GetBytes('Server Key'))
   $st = [Security.Cryptography.SHA256]::Create().ComputeHash($ck)
   'alter role ce_app password ''SCRAM-SHA-256$4096:' + [Convert]::ToBase64String($sal) + '$' + [Convert]::ToBase64String($st) + ':' + [Convert]::ToBase64String($sk) + ''';'
   ```

3. Sale **una línea** que empieza por `alter role ce_app password 'SCRAM-SHA-256$4096:`. Esa es la orden para el SQL
   Editor (lleva la huella, no la contraseña).
   - La contraseña queda solo en la ventana, en la variable `$clave` (64 letras y números, 0-9 y a-f, del generador
     criptográfico de Windows). La verás en el paso 2.1 escribiendo `$clave` y Enter.
   - Solo letras y números a propósito: la documentación de Supabase pide «codificar» los símbolos especiales de la
     contraseña dentro de la cadena de conexión (página «Postgres Roles»); sin símbolos no hay que codificar nada.
   - Comprobado por el validador (7-dic-2026, PostgreSQL 17.12 local): con la misma sal, este cálculo da exactamente la
     huella que calcula PostgreSQL y la que calcula Python por su cuenta, y PostgreSQL la guarda tal cual.
4. **No cierres PowerShell** hasta terminar la sección 2 (si la cierras, se pierde la contraseña y hay que repetir 1.1
   y 1.2). No la guardes en un archivo.

### 1.2 Ponerle la huella a ce_app en el SQL Editor de control-entes-prueba

1. Entra a Supabase y abre el proyecto **control-entes-prueba** (fíjate bien en el nombre arriba a la izquierda: NO
   `control-entes`, que es producción).
2. Menú de la izquierda → **SQL Editor** → **New query** (consulta nueva, en blanco).
3. Pega la línea `alter role ce_app password 'SCRAM-SHA-256$4096:…';` del paso 1.1, tal cual.
4. Presiona **Run**. Debe responder «Success. No rows returned».
   - Si dice que el rol `ce_app` no existe: el paso B-40 (script 37) todavía no se ha ejecutado; avísale a Claude.
     Como la orden lleva la huella y no la contraseña, el error no deja la contraseña en ningún registro.
5. Borra el texto del editor (Ctrl+A y Supr) y no lo guardes como consulta guardada («snippet»). No es un secreto,
   pero así no queda nada suelto. Si Supabase guarda un historial de lo ejecutado: **por verificar**; con la huella
   da igual.
6. Si el panel muestra el aviso «Potential issues» o pide confirmar, es por el tipo de orden: puedes confirmar.

Importante: quien tenga la contraseña de `ce_app` puede entrar a la base de prueba y hacerse pasar por CUALQUIER usuario
de la app (así funciona el backend: él fija el usuario de cada petición). Trátala igual que la llave `service_role`.
Además, como cualquier rol que inicia sesión, puede leer la cola de pg_net (`docs/backend/VALIDACION_SCRIPT_37.md`).

## 2. Crear el secreto en GitHub

### 2.1 Armar la cadena de conexión (en el Bloc de notas, sin guardar el archivo)

1. En el panel de **control-entes-prueba**, botón **Connect** (arriba). Elige la conexión **Transaction pooler**
   (el «pooler compartido» en «modo transacción»; el nombre exacto de la opción en el panel: por verificar, la
   documentación de Supabase solo dice «Click Connect, choose the method»).
2. Copia de ahí el **servidor (host)**. Termina en `.pooler.supabase.com`. La documentación de Supabase dice que se
   copie del panel y no se arme a mano, porque lleva un número interno («Connect to your database»).
3. En la ventana de PowerShell del paso 1.1 escribe `$clave` y Enter: sale la contraseña. Arma esta cadena
   reemplazando las dos partes en MAYÚSCULAS:

   ```
   postgresql://ce_app.znyodmfsuqegjhaknggt:LA_CONTRASENA@EL_SERVIDOR:6543/postgres?sslmode=require
   ```

   - `ce_app.znyodmfsuqegjhaknggt` es el usuario: para un rol propio por el pooler compartido, la documentación de
     Supabase dice «If you connect as a custom role through the shared pooler, the username is [ROLE].[PROJECT-REF]»
     (página «Connect to your database»). `znyodmfsuqegjhaknggt` es la referencia de control-entes-prueba (CLAUDE.md).
   - `6543` es el puerto del modo transacción (misma página).
   - `sslmode=require` obliga a que la conexión vaya cifrada (el flujo rechaza la cadena sin esa opción).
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
Cierra también la ventana de PowerShell.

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
   - Cualquier otro error: cópialo a Claude. El registro no debe traer la contraseña: GitHub oculta el secreto
     completo, el flujo oculta además la contraseña sola (`::add-mask::`) y pytest corre con `--tb=short` (sin los
     argumentos de las funciones). Si aun así vieras la contraseña: no la copies, avisa a Claude y cámbiala
     (repite las secciones 1 y 2).
   - El repositorio es público: los registros de Actions los puede leer cualquiera (por eso esas barreras).

Qué comprueba (todo de SOLO LECTURA, con un usuario inventado; archivo `backend/tests/prueba_real/test_conexion_real.py`):
que el pooler entrega la sesión como `ce_app` sin privilegios; que sin cambiar de rol no lee tablas ni ejecuta
funciones privilegiadas; que solo puede cambiarse a `authenticated`; que `auth.uid()` devuelve el usuario fijado; y que
el pool del backend funciona por el pooler, incluida la reutilización de la conexión.

## 4. Si hay que deshacerlo

- Quitarle el acceso a la prueba: borrar el secreto en GitHub (Settings → Secrets and variables → Actions → el secreto →
  Remove) o cambiar la contraseña de `ce_app` repitiendo las secciones 1 y 2.
- Dejar `ce_app` inerte en la base: `supabase/consultas/deshacer_37.sql` (lo ejecuta Claude con tu aprobación).
