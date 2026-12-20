# Pruebas de la app real con navegador automático (E2E)

Un robot abre la 3.0 de verdad en un navegador (Chromium, con Playwright), contra la base de prueba
`control-entes-prueba` (https://znyodmfsuqegjhaknggt.supabase.co), con cuentas **ficticias** `@ficticio.test`.
Hace las acciones de punta a punta, como una persona, y revisa el resultado en la pantalla **y** en la base. Para
revisar la base usa la sesión de cada cuenta, así que las reglas RLS aplican igual que en la app.

- Corre **solo en GitHub Actions**: `.github/workflows/e2e-app-real.yml`, a mano (Actions → «Pruebas de la app real
  (E2E)» → Run workflow) y de lunes a viernes a las 6:30 a. m. de Colombia. Nada se instala en el portátil.
  **Desactivado desde el 20-dic-2026**, también el horario, por la cuota de transferencia de Supabase (§2).
- **Sin gastar esa cuota:** los mismos casos corren contra una Supabase encendida dentro del runner, con
  `e2e-app-real-local.yml`. Qué cubre y qué no: [E2E_SUPABASE_LOCAL.md](E2E_SUPABASE_LOCAL.md).
- **Nunca** toca producción, Render ni la página publicada. Tiene dos guardas: `revisar-entorno.mjs` y la revisión de
  la construcción (`scripts/ensayo-conexion-local.mjs`, `revisarSalida`). Si algo trae la dirección de producción, se
  detiene antes de abrir el navegador.
- La 3.0 se construye en el runner con `VITE_SUPABASE_URL` de prueba y **sin** `VITE_BACKEND_URL`, así que va
  directo a Supabase (`frontend/src/config/entorno.ts`). Se sirve en `http://127.0.0.1:5190/` con `vite preview`.
- Opción **«con_backend»** (apagada por defecto): los mismos casos, más tres, con la 3.0 conectada al backend propio
  encendido dentro del runner. Demuestra por dónde pasaron los datos y ensaya la vuelta atrás. Está explicada en
  [GUIA_ENSAYO_CONEXION_LOCAL.md](GUIA_ENSAYO_CONEXION_LOCAL.md) §9.

## 1. Qué prueba cada caso

El orden es el de `tests/e2e/app-real/robot.mjs` (`PASOS`). Si un caso falla, los que dependen de él se marcan
«omitido».

| Caso | Quién | Qué hace en pantalla | Qué comprueba en la base |
|---|---|---|---|
| Ingreso | las 5 cuentas | Correo y contraseña; el Super administrador, además, el código de 6 dígitos de la app autenticadora | Rol, activa y dependencia de cada perfil |
| 3. Cargar un Excel | Super administrador | Configuración → «Cargar Excel de control» → archivo ficticio `E2E Control Vigencia 2019.xlsx` (2 radicados «Cerrado») → «Cargar vigencia 2019» → «Excel cargado» | La vigencia 2019 del histórico tiene exactamente los 2 registros de esta corrida |
| 1. Directorio | Super administrador; luego las 5 | Directorio del gabinete → Secretaría de Turismo → nombre y celular nuevos → Guardar → «Directorio actualizado». Control Interno lo ve en pantalla | El número quedó guardado; `telefono_cifrado` y `telefono_huella` con valor (obligatorio: `telefono_de` usa la columna en claro si falta el cifrado, `42_cifrado_celular.sql:221`); `telefono_de` da el número completo a admin, alcalde y Control Interno, y `********1234` a secretario y enlace; la última fila de auditoría es la de este cambio y no guarda el número |
| 2. Cerrar con PDF | Enlace | Requerimientos → Nuevo (radicado ficticio) → «Cargar respuesta ORFEO» → ORFEO y PDF → «Guardar y marcar en verde» | Cerrado con ese ORFEO y la fecha de hoy; la huella SHA-256 guardada es la del PDF; el PDF del depósito `soportes` es el mismo |
| Preparar el plan | Control Interno (API) | — | Crea un PM_01 ficticio «E2E …» en formulación, con fecha de radicación del informe = hoy. Antes borra planes «E2E» de corridas que no terminaron |
| 4. Prórroga | Control Interno | Abre el plan → «Prórroga» (presentación, art. 15) → fecha máxima que muestran los requisitos → «Registrar solicitud» → «Resolver prórroga» → Concedida → Guardar | Una prórroga de presentación, concedida, con la fecha nueva y el radicado de respuesta |
| 5. Dos firmas | Enlace y Control Interno (API); luego Secretario y Control Interno (pantalla) | Por la API: Control Interno crea el hallazgo, la dependencia formula la causa y la acción y envía, Control Interno valida. En pantalla: el secretario abre «Mis acciones de mejora» → «En firmas (dependencia)» → «Cargar el plan firmado» (ordenador del gasto + PDF). Control Interno → «Registrar la suscripción» (ve «Firma 2 · Ordenador del gasto»), marca la excepción y escribe un firmante ficticio | Plan con el documento firmado y el ordenador; la huella del documento es la del PDF; después, plan «en ejecución» con el firmante |
| 7. PM_01 | Control Interno | Abre el plan → «Exportar formato» → PM_01_CGSC → «Descargar Excel» | Nombre del SIA Contralorías; `revisar_xlsx.py` (zip íntegro, XML bien formado, partes y relaciones que existen); **LibreOffice sin pantalla** lo abre y lo convierte a CSV con los datos del plan; SheetJS lo lee |
| 6. Cuentas | Super administrador | Cuentas y roles → «Otras cuentas» → `e2e.objetivo` → Activo: No → Guardar; luego Activo: Sí → Guardar | Perfil inactivo y **ingreso bloqueado en Auth** (`user_banned`); después, activo y vuelve a ingresar |
| Errores de JavaScript | todas | — | Ningún error sin capturar en la app durante toda la corrida |

Además, una **prueba de humo** (`humo.mjs`) corre siempre, sin cuentas: la pantalla de ingreso carga sin errores y
solo habla con `127.0.0.1` y `znyodmfsuqegjhaknggt.supabase.co`, y LibreOffice abre la plantilla oficial
`frontend/plantillas/FORMATO_202001_PM_CGSC_base.xlsx`.

También corre siempre una **prueba de humo con la demostración** (`humo-demo.mjs`): la 3.0 construida con
`VITE_VARIANTE=demo` (datos ficticios en el navegador, sin Supabase) en `127.0.0.1:5191`. Ingresa como el Super
administrador de la demo; pasa el Excel ficticio de la vigencia 2019 por el lector real (lee 2 registros y deja
cargarlo, pero no se carga); comprueba que «Otras cuentas» tiene «Activo <correo>» y «Guardar» por fila; y exporta el
PM_01 de un plan de la demo, que pasa por `revisar_xlsx.py` y por LibreOffice. Así los selectores del robot se
comprueban en cada corrida aunque falten las cuentas. Con «solo_preparar» activado, el flujo hace solo estas dos
pruebas de humo.

### Caso 6 y el PR #232

Hoy (main `d780fba`) «Otras cuentas» desactiva escribiendo `activo = false` en `profiles`
(`frontend/src/dominio/cuentas.ts:112-129`). No llama a la función, por eso `banned_until` queda vacío y la persona
todavía puede iniciar sesión (hallazgo del 8-dic). El PR #232 hace que desactivar pase por `gestion-cuentas`
(acción «desactivar», `supabase/functions/gestion-cuentas/index.ts:299-308`). La prueba ya espera ese
comportamiento: acepta el aviso «Cuenta desactivada» (#232) o «Cuenta actualizada» (hoy), pero exige que el
ingreso quede bloqueado. Siempre vuelve a activar la cuenta, así queda como estaba.

Actualización (validador, 19-dic-2026): el #232 ya está unido (main `b2b047b`) y esta rama lo trae. Como el robot
construye la 3.0 desde la rama, el caso 6 ya usa «desactivar» de la función. Comprobado contra la base de prueba con la
función del PR #240 (ejecución 50624066906): al desactivar, el ingreso queda bloqueado en Auth; al activar, vuelve a entrar.

Con la función del PR #240, el caso comprueba además que las dos acciones queden en `cuentas_eventos` («desactivar» y
«activar», hechas por la cuenta del Super administrador) y que el aviso no diga «no quedó anotada». Los nombres que esa
función guarda distinto (`preparar`, `activar_invitar` y `clave_temporal`, con el real en `detalle.operacion`) no los usa
el robot.

## 2. Cómo se corre

**Antes de lanzar, estimar la transferencia.** Cada corrida gasta de los 5 GB por ciclo del plan gratuito de Supabase, que se
comparten con producción. Mirar en el panel (*Usage* → *Egress*) cuánto queda y no lanzar si no cabe con holgura; no repetir
corridas sin necesidad y preferir «solo_preparar» cuando baste. Cuánto gasta una corrida completa: por verificar (leer el
consumo antes y después). El flujo se vuelve a activar desde el 26-dic-2026 y solo si el consumo aparece reiniciado. Regla
completa: [PRUEBA_CARGA_B44.md](PRUEBA_CARGA_B44.md) §4.3.

1. Actions → «Pruebas de la app real (E2E)» → Run workflow (rama `main`). Con «solo_preparar» activado, no usa
   cuentas ni toca datos.
2. El resumen de la corrida trae una tabla con cada caso (OK / FALLA / OMITIDO) y su detalle. El artefacto
   `e2e-app-real-<corrida>` (14 días) guarda el resumen, una captura de pantalla de cada falla y el PM_01 ficticio
   exportado.
3. Si falta un secreto o la variable pública, el paso «Secretos y variables» se detiene con la lista exacta de lo
   que falta. No se abre el navegador ni se toca la base.

El flujo se instala dentro del runner: Playwright `1.49.1` con Chromium (`npm install --prefix $RUNNER_TEMP/pw`) y,
si no viene en la imagen, `libreoffice-calc` (apt).

## 3. Cuentas y secretos (los crea el coordinador)

Las cuentas se crean **solo en `control-entes-prueba`**. Las contraseñas van **solo** a los secretos de GitHub del
repositorio (Settings → Secrets and variables → Actions). Nunca van al repositorio, a documentos ni a mensajes.

| Correo | Rol | Dependencia | Segundo factor | Secreto de la contraseña |
|---|---|---|---|---|
| `e2e.admin@ficticio.test` | admin (Super administrador) | — | **Sí (TOTP, obligatorio: aal2)** | `CE_E2E_CLAVE_ADMIN` + `CE_E2E_TOTP_ADMIN` |
| `e2e.alcalde@ficticio.test` | alcalde | — | No | `CE_E2E_CLAVE_ALCALDE` |
| `e2e.ci@ficticio.test` | control_interno | — | No | `CE_E2E_CLAVE_CI` |
| `e2e.secretario@ficticio.test` | secretario | Secretaría de Turismo | No | `CE_E2E_CLAVE_SECRETARIO` |
| `e2e.enlace@ficticio.test` | enlace | Secretaría de Turismo | No | `CE_E2E_CLAVE_ENLACE` |
| `e2e.objetivo@ficticio.test` | enlace (la que se desactiva y activa) | Secretaría de Turismo | No | `CE_E2E_CLAVE_OBJETIVO` |

Variable pública (ya existe; la usa `mantener-activo.yml`): `CE_PRUEBA_CLAVE_PUBLICABLE` (`sb_publishable_…` de
`control-entes-prueba`).

Pasos:

1. Panel de `control-entes-prueba` → Authentication → Users → «Add user» → «Create new user», con «Auto Confirm
   User», para las 6 cuentas. Cada una con su contraseña (mínimo 10 caracteres, con letras y números).
2. SQL Editor de `control-entes-prueba`: `tests/e2e/app-real/sql/preparar_cuentas_e2e.sql`. Crea «Secretaría de
   Turismo» si no existe, da roles y dependencia, activa las cuentas y marca `e2e.objetivo` como cuenta de confianza
   (`ce_cuenta_segura`). Así, al activarla, la función no le reinicia la contraseña ni le manda correo. Si la base
   parece producción, se detiene. La consulta final debe dar 6 filas activas.
3. Segundo factor del Super administrador (una sola vez):
   `CE_PRUEBA_CLAVE_PUBLICABLE=… CE_E2E_CLAVE_ADMIN=… node tests/e2e/app-real/inscribir-totp.mjs <archivo fuera del repositorio>`.
   Inscribe la app autenticadora por la API de Auth y guarda el secreto TOTP (base32) **solo** en ese archivo, sin
   imprimirlo. Ese valor va al secreto `CE_E2E_TOTP_ADMIN`; después se borra el archivo. El robot genera el código de
   6 dígitos con ese secreto (RFC 6238, `comun.mjs: codigoTotp`, probado con los vectores del RFC en
   `tests/e2e-app-real.test.mjs`).
4. Crear los 7 secretos de la tabla y correr el flujo a mano.

Por qué una dependencia oficial: el Directorio solo lista organismos que el lector del Excel reconoce y que son de
nivel Secretaría, Departamento, UAE o Despacho (`frontend/src/dominio/directorio.ts:5` y `:128-134`). Además,
`telefono_de` solo le muestra el número oculto al secretario y al enlace de la **misma** dependencia
(`supabase/42_cifrado_celular.sql`, función `telefono_de`). Se puede cambiar con la variable `CE_E2E_DEPENDENCIA`;
en ese caso hay que cambiar también el SQL.

## 4. Qué deja en la base de prueba

Todo lo que crea lleva la marca «E2E <fecha> <hora> #<corrida>».

- **Se borra al terminar:** el plan ficticio, con su hallazgo, su acción y su prórroga (`pm_eliminar_plan`, como
  Control Interno). Si falla, lo borra la corrida siguiente.
- **Queda y se reutiliza (no crece):** la vigencia 2019 del histórico, que cada corrida reemplaza con sus 2 registros,
  y la fila de Secretaría de Turismo en el directorio, que cada corrida actualiza.
- **Queda y crece (1 por corrida):** el requerimiento cerrado con su PDF en `soportes`, el PDF del plan firmado y el
  PM_01 archivado en el depósito `archivo`. Sus fichas en `archivo_documentos` quedan sin plan.
- **No se borra nunca:** `audit_log`, porque la cadena de auditoría no se rompe. Crece con cada cambio del robot
  (directorio, requerimiento, plan, hallazgo, acción, prórroga, perfiles; cuántas filas por corrida: por verificar en
  la primera corrida real).
- **Con «con_backend»:** lo mismo, más un segundo cambio de la fila de Secretaría de Turismo en el directorio (el que se
  guarda con el backend apagado), con su registro de auditoría. El aviso «volvió a Supabase» que la 3.0 mandaría a
  `eventos_sistema` en la vuelta atrás se intercepta en el navegador: no llega a la base.
- **Sesiones:** al terminar, el robot cierra la sesión de cada cuenta ficticia (`/auth/v1/logout`), para que no
  se acumulen sesiones vivas en `auth.sessions`.

Con una corrida por día hábil son unas 250 filas al año en requerimientos y otras tantas en `archivo_documentos`, más
los PDF de los depósitos y la auditoría. Propuesta del validador (19-dic-2026), por decidir: (a) bajar la corrida
programada a una por semana (lunes) mientras no haga falta más, lo que deja ~50 al año; o (b) una limpieza aparte,
solo de lo que lleva la marca «E2E», con tope (por ejemplo, conservar los últimos 30). Borrar datos requiere el «sí»
de Erika; la auditoría no se toca.

## 5. Lo que queda para una persona

- **Abrir el PM_01 en Microsoft Excel** y confirmar que no pide «reparar», y luego imprimirlo. LibreOffice y la
  revisión de estructura detectan zip dañado, XML mal formado y partes o relaciones faltantes. Excel es más
  estricto en otras cosas, como estilos, validaciones de datos o nombres definidos. El robot deja el archivo
  exportado en el artefacto de la corrida para abrirlo.
- Ver en un celular real las ventanas y la barra del celular.
- Ver que el correo de recuperación o de invitación llega. El robot no usa correos: la cuenta objetivo es de
  confianza.

## 6. Resultado y por verificar

**Corrida completa del 19-dic-2026** contra `control-entes-prueba`, con las cuentas ficticias (ejecución 50473570221, `main`
3b07edf): los 10 pasos en OK. Comprobó el ingreso de los 5 roles, la carga de la vigencia 2019 (2 registros), el celular
cifrado visto según el rol, el cierre con PDF, la prórroga, las dos firmas, el PM_01 abierto con LibreOffice, desactivar y
activar una cuenta, y el borrado del plan ficticio ya suscrito.

**Repetida el 20-dic-2026** con la función `gestion-cuentas` nueva (v3, PR #240): en verde (ejecución 50624066906, `main`
85ac0b8; `EJECUCION_GESTION_CUENTAS_PR_240.md`).

Queda por verificar:

- La opción «con_backend» contra la base de prueba, hasta el final. La primera corrida (20-dic-2026, ejecución 50623169595,
  `main` 85ac0b8) dio 10 de 13: todos los casos de uso en OK por el backend, pero fallaron el 8 (el robot no aceptaba el 304
  del histórico) y el 9 (al recargar con lecturas en curso, la 3.0 creía caído el backend), y no se corrió el 10. Causas y
  correcciones en [GUIA_ENSAYO_CONEXION_LOCAL.md](GUIA_ENSAYO_CONEXION_LOCAL.md) §9.6. Falta repetirla,
  después de que se reinicie la cuota de transferencia de Supabase (25-dic-2026). Contra una Supabase local ya dio 13 de 13
  (ejecución 50642449108, [E2E_SUPABASE_LOCAL.md](E2E_SUPABASE_LOCAL.md) §4).
