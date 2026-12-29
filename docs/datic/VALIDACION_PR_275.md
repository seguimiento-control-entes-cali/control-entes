# Validación del PR #275: aviso de vencimiento de requerimientos (función `avisos-requerimientos`, scripts 66 y 67)

Validador distinto del autor, 29-dic-2026. Rama `feat/avisos-vencimiento-requerimientos`, recibida en 38fa211.
No se ejecutó nada en Supabase, no se desplegó ninguna función, no se publicó y no se unió el PR.

**Veredicto: VALIDADO CON CORRECCIONES.** El código cumple las decisiones de Erika del 28-dic-2026. No se encontró ningún
error en la función, en las reglas ni en los scripts. Las correcciones son de pruebas: había 4 reglas de la función que
ninguna prueba vigilaba. Además se agregó la lectura previa del 66, que faltaba.

Huellas (md5) de lo validado: `66_avisos_requerimientos.sql` aef5a6df…, `67_programar_avisos_requerimientos.sql`
043ff421…, `functions/avisos-requerimientos/index.ts` b7313184…, `reglas.js` d5849fa4… (los cuatro sin cambios del
validador) y `consultas/lectura_previa_66.sql` 3728cb62… (nueva).

## 1. Las decisiones de Erika frente al código

| Decisión (28-dic-2026) | Dónde se cumple |
|---|---|
| Sale de su correo por smtp.gmail.com:465 (SMTP_USER/SMTP_PASS) | `index.ts:122-123`, `:134`; prueba nueva: conexión `smtp.gmail.com:465` |
| A la dependencia y a ella («a los dos») | `reglas.js:158-164`: para = titular del directorio, copia = Super administradores activos @cali.gov.co (`:142-149`); `index.ts:161` |
| Copia a Control Interno con el correo de Configuración, no en el código | `66:67` (vacío por defecto), regla @cali.gov.co `66:72-73`; el código no trae ningún correo (`avisos-requerimientos.test.cjs` §7) |
| Copia a CI SOLO de requerimientos y SOLO a 2 días hábiles | `reglas.js:116` (`h === HABILES_ANTES`), `:25`; correo aparte `index.ts:178-205`; los vencidos nunca entran (`reglas.js:113-117`) |
| Días hábiles con festivos de Colombia y cambio de año | `reglas.js:42-86`; la prueba compara día por día 2024-2031 con la app y con avisos-planes (0 diferencias) y prueba 30-dic → 4-ene |
| Hora de Colombia | `reglas.js:88` (UTC-5, sin horario de verano) |
| Todo nace apagado | `66:66` (`default false`), `67:46` (`active := false`), demo `frontend/src/datos/demo/index.ts` (`avisos_req_activo: false`) |
| La casilla se revisa antes que los secretos SMTP | `index.ts:86` antes de `:122`; con la casilla apagada no exige SMTP (prueba nueva, caso 1) |
| Nunca dos veces lo mismo (salvo cambio de fecha) | regla única `66:89`; reserva con `ignoreDuplicates` `index.ts:129-131`; clave con la fecha límite `reglas.js:96` |
| Reserva → envío → liberar si falla | `index.ts:151-174` (dependencias) y `:183-202` (copia a CI) |
| avisos-planes no se toca | `git diff origin/main...HEAD -- supabase/functions/avisos-planes supabase/24_avisos_planes.sql supabase/25_programar_avisos.sql`: vacío |
| El 66 no depende del 24 | `66` solo nombra `pm_avisos` en la lista de la copia (`respaldo_lote` devuelve null si la tabla no existe, `66:146-148`) |

Otras revisiones del código:

- **Inyección en el correo**: el asunto es fijo (`reglas.js:205`, `:224`), los textos del requerimiento van escapados en el
  HTML (`reglas.js:171`, `:182-183`) y los destinatarios solo pasan si cumplen `^[a-z0-9._%+-]+@cali\.gov\.co$`
  (`reglas.js:26`, `:138`, `:146`, `:151`), que no admite saltos de línea. Sin hallazgos.
- **Requerimiento sin dependencia**: no puede existir: `requerimientos.dependencia_id` es `not null` (`01_schema.sql:94`)
  y ningún script lo cambia (búsqueda de `alter column dependencia_id` en `supabase/[0-9]*.sql`: sin resultados). El
  camino `sinDependencia` de `reglas.js:121` queda como defensa y no se ejerce.
- **Dependencia sin titular o inactiva**: el aviso va solo a los Super administradores (`reglas.js:158-163`;
  `index.ts:140-146`), con una nota en el correo (`reglas.js:202`).
- **Fecha límite pasada**: solo «vencido» desde el primer día hábil siguiente y por 7 días (`reglas.js:117`); nunca en la copia a CI.

## 2. denomailer 1.6.0 acepta listas en `to` y `cc` (duda abierta del PR): SÍ

Leído el código fuente de https://deno.land/x/denomailer@1.6.0 (descargado en la carpeta temporal, no en el repositorio):

- `config/mail/mod.ts:22-24`: `to: mailList`, `cc?: mailList`; `config/mail/email.ts:13-17`: `mailList` admite
  `string[]`; `email.ts:51-53`: `parseMailList` recorre la lista.
- `client/basic/client.ts:69-83`: un `RCPT TO` por cada dirección de `to` y de `cc`.
- `index.ts:161` pasa `to: a.para` (lista) y `cc: a.copia` (lista, solo si no está vacía); `index.ts:191` pasa `to` como texto.

Observaciones de la librería, sin efecto hoy:
- `config/mail/mod.ts:133`: si una dirección de `cc` no es válida, la librería REEMPLAZA `to` por las de `cc` (error de
  denomailer). No se alcanza: todas las direcciones ya pasaron la expresión @cali.gov.co de `reglas.js:26`, que es más
  estricta que la de la librería (`email.ts:20`).
- `client/basic/client.ts:107` y `:113`: el encabezado `To:`/`Cc:` une varias direcciones con «;» en vez de «,». La
  entrega no cambia (va por `RCPT`); cómo lo muestra Gmail con DOS o más Super administradores: **por verificar**. Con un
  solo administrador (Erika) no aplica.

## 3. Scripts 66 y 67

- Sin `drop` ni `truncate` (`grep -niE "drop|truncate"` en 66 y 67: sin resultados).
- Guardas antes de cambiar nada (`66:37-63`), idempotente (la prueba repite el 66 y compara la huella de tabla, columnas,
  reglas, permisos, política y disparador: iguales).
- Permisos: solo `select` para `authenticated` y política `admin`/`control_interno` (`66:95-102`); comprobación que aborta
  si la app puede escribir (`66:169-174`). Mutación propia (dar lectura al secretario) detectada.
- Auditoría: disparador de alta y baja (`66:107-112`); la liberación de una reserva queda en la cadena.
- `respaldo_lote` solo se amplía si es la del 60 (huella e6cc851d…) o ya la del 66 (`66:123-131`).
- Verificación final con 7 columnas (`66:190-210`).
- 67: tarea de lunes a viernes `5 12 * * 1-5` (7:05 a. m. de Colombia), siempre `active := false` (`67:46`), lee la
  bóveda, fuera del 00 (`scripts/generar-instalador.mjs:35`). Ojo: repetir el 67 después de encenderla la vuelve a apagar
  (es lo que dice su encabezado, `67:4`).
- **Base como producción con el 65** (`generar({ comoProduccion: true, tambienSin: ['66'] })`: trae el 37 y el 60 al 65,
  sin el 24): `respaldo_lote` antes e6cc851d… (la del 60) → 66 con 7/7 true → d9db29a9…; repetido 7/7 true. Queda como
  prueba permanente en `tests/avisos-requerimientos-66.test.mjs` (sección nueva, con la lectura previa).

## 4. 3.0 y backend

- Tarjeta (`frontend/src/features/configuracion/PantallaConfiguracion.tsx`, `AvisoRequerimientos`): casilla, correo del
  enlace validado con `validarCopiaControlInterno` (vacío o @cali.gov.co; `frontend/src/dominio/configuracion.ts`), último
  envío y vista previa. Demo: apagada y la vista previa responde «solo en demo».
- Vista previa en la función: solo admin activo y con código aal2 (`index.ts:73-77`). Backend:
  `GET /api/v1/sistema/avisos-requerimientos/vista-previa` con `acceso_roles(Rol.ADMIN)` (`backend/.../sistema/api/rutas.py`);
  guardar la configuración valida el correo igual que la 3.0 (`modelos.py`, `validar_copia_control_interno`).
- Observación baja (sin corregir): si el 66 no está instalado, la tarjeta dice que «se podrá activar cuando haya una cuenta
  de correo», cuando lo que falta es el script.

## 5. Pruebas ejecutadas en el equipo (salida real)

| Prueba | Resultado |
|---|---|
| `node tests/avisos-requerimientos.test.cjs` | `OK: 104 verificaciones` |
| `node tests/avisos-requerimientos-funcion.test.mjs` (nueva) | `OK: 29 verificaciones` |
| `CE_PGLITE=… node tests/avisos-requerimientos-66.test.mjs` | `OK: 66` antes de la sección nueva; `OK: 73` con ella |
| `node tests/instalador.test.cjs` | `OK: 76 verificaciones` |
| `node tests/respaldo.test.cjs` | `OK: 147 verificaciones` |
| `CE_PGLITE=… node tests/instalar-como-produccion.test.mjs` | `40 verificaciones OK` |
| `prettier --check "src/**/*.{js,css}"` (formato:revisar de la raíz) | `All matched files use Prettier code style!` |
| `vitest run pruebas/avisos-requerimientos.test.ts` (frontend) | `1 passed, 3 tests passed` |
| `uv run --offline pytest tests/unit/test_sistema_cuentas.py tests/unit/test_funciones_supabase.py` | `146 passed` |

No corrió en el equipo: `npm run lint` y `npm test` completos de la raíz. Los dos construyen la app con
`scripts/build.mjs`, y el control de privacidad de esta sesión rechazó la orden (lee `configuracion.json`, que trae un
correo). El PR no toca `src/` ni `public/` (`git diff --name-only origin/main...HEAD -- src/ public/`: 0 archivos). Esas
pruebas las corre GitHub: ver §8.

## 6. Mutaciones propias (cada una aplicada, probada y deshecha con `git checkout`)

| # | Mutación | Resultado |
|---|---|---|
| M1 | 2 → 3 días hábiles (`HABILES_ANTES`) | detectada (texto) |
| M2 | sin festivos en `esHabil` | detectada |
| M3 | copia a CI con `<= 2` en vez de `=== 2` | detectada |
| M4 | copia a CI también con los vencidos | detectada |
| M5 | enviar con la casilla apagada | **no detectada antes** → detectada por la prueba nueva |
| M6 | no liberar la reserva si falla el correo de una dependencia | **no detectada antes** → detectada |
| M6b | no liberar la reserva si falla la copia a CI | **no detectada antes** → detectada |
| M7 | quitar la copia al Super administrador | **no detectada antes** → detectada |
| M8 | enviar en día no hábil | **no detectada antes** → detectada |
| M9 | hoy en UTC en vez de Colombia | detectada |
| M10 | sin escapar el HTML | detectada |
| M11 | contar administradores inactivos | detectada |
| M12 | avisar requerimientos cerrados | detectada |
| M13 | poner a CI en copia del correo de la dependencia | detectada (prueba nueva) |
| M14 | vista previa sin exigir aal2 | detectada (prueba nueva) |
| M15 | exigir los secretos SMTP antes de la casilla | detectada (prueba nueva) |
| M16 | `ignoreDuplicates: false` | detectada (texto) |
| M17 | el secretario lee `req_avisos` (script 66) | detectada (PGlite) |
| M18 | auditoría sin las bajas (script 66) | detectada (PGlite) |
| M19 | sin la regla única (script 66) | detectada (PGlite) |

Por qué no se veían M5 a M8: la prueba de la función solo buscaba el texto con `indexOf`, que encuentra la primera
aparición. Por ejemplo, al quitar el `delete` del primer `catch`, todavía encontraba el del segundo.

## 7. Correcciones del validador (commit cdcc8e8 y el de este documento)

1. `tests/avisos-requerimientos-funcion.test.mjs` (nueva, en `tests/ejecutar-pruebas.cjs`). Ejecuta la función real (la
   versión unida de `scripts/funcion-para-pegar.mjs`) con Supabase, denomailer y la hora simulados en memoria, con el
   mismo método de `tests/gestion-cuentas.test.mjs`. Cubre: apagada; sábado y festivo; sin SMTP; correo a cada
   dependencia con copia al admin; copia aparte a CI, que solo trae el de 2 días hábiles; segunda corrida sin correos;
   falla de un correo (libera solo su reserva y reintenta al día hábil siguiente); falla de la copia a CI; CI vacío;
   vista previa (aal2 200, aal1 403, Control Interno 403, sin sesión 401).
2. `supabase/consultas/lectura_previa_66.sql` (solo lectura). Antes faltaba: los scripts 60 a 65 sí la tienen. Puede
   responder «antes del 66», «con el 66», «FALTA EL 60» o «A MEDIAS». También muestra `respaldo_lote`, las columnas, la
   casilla y el correo, si está el 24, las filas de `req_avisos`, los requerimientos, la auditoría y los eslabones rotos.
   Se probó sobre la base como producción.

## 8. GitHub

Head recibido 38fa211: 18 comprobaciones, todas `success` (publicar `skipped`, como siempre en un PR). La API pública de
check-runs se consultó el 29-dic-2026. El estado del head final está en el informe del validador. Si cambió, ver la
pestaña Checks del PR.

## 9. Por verificar o pendiente (no lo resuelve este PR)

1. **Antes de encender en control-entes-prueba («solo a tu correo»)**: en prueba, los Super administradores activos son
   cuentas `@ficticio.test`, y la función las descarta (`reglas.js:146`). Por eso, si no se hace nada, no habría copia al
   administrador y los avisos de dependencias sin titular no saldrían. Además, el aviso va al titular del directorio de
   cada dependencia. **Antes de activar la casilla hay que leer en prueba el directorio (correos @cali.gov.co) y los
   perfiles admin activos**: no debe quedar ningún correo real distinto al de Erika. Para la prueba, el correo de CI de
   Configuración puede ser el de ella. Por verificar.
2. En producción, cuántos Super administradores activos con @cali.gov.co hay: todos reciben la copia. Erika dijo «a
   ella». Por verificar con una lectura.
3. Faltan `docs/backend/SCRIPT_66.md` y `supabase/consultas/deshacer_66.sql`, como los tienen los scripts 60 a 65. La
   reversa necesitaría borrar la tabla, así que pide el «sí» de Erika.
4. El orden en Supabase lo deja el PR: lectura previa 66 → 66 (7/7) → lectura «con el 66» → desplegar `respaldo` desde
   main → desplegar `avisos-requerimientos` (verify_jwt false) → 67 (apagada); cada paso con sus reglas y sus «sí».
5. El «;» del encabezado `To:`/`Cc:` de denomailer cuando hay varias direcciones (§2).
6. Las cifras de rutas y operaciones de los documentos (75/93 → 76/94), al regenerar el PDF.
