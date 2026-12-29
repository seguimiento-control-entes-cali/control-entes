# Validación del PR #280 · Aviso de requerimientos por ahora solo a Control Interno (script 68)

Validador distinto del implementador, 29-dic-2026. Rama `feat/avisos-solo-control-interno`, revisada desde 77cb9b5
(worktree propio `pruebas-ramas/validar-280`). No se tocó Supabase (ni prueba ni producción) y el PR no se unió.

**Veredicto: APROBADO CON CORRECCIONES (solo pruebas).** No encontré errores en el código de la función, del script
68, de la lectura previa, de la 3.0 ni del backend. Agregué tres pruebas para huecos que dejaban pasar mutaciones.

## 1. Lo revisado (diff completo frente a origin/main)

**(a) Con la casilla apagada no puede salir ningún correo a una dependencia ni a los administradores.**
- `enviarADependencias` devuelve true solo si el valor es exactamente `true` (`reglas.js:143`). Con false, null, sin
  columna (undefined), `'true'` o `1` devuelve false.
- La función calcula `aDependencias` una sola vez (`index.ts:95`). `grupos` sale solo de `planEnvio` (`index.ts:121`),
  que devuelve un `Map` vacío cuando `aDependencias` es false (`reglas.js:155`).
- El único lugar que envía a dependencias es el ciclo `for (const [id, g] of grupos)` (`index.ts:151`). Ahí también se
  reserva en `req_avisos` y se pone a los administradores en `cc`. Con el `Map` vacío, ese ciclo no corre: no hay envío,
  ni reserva «previo» o «vencido», ni `cc` a administradores, ni reintento.
- La copia a CI (`index.ts` §5) va solo a `copiaCi` y nunca lleva `cc`.
- Columna ausente: `faltaColumna68` reconoce el error de PostgREST solo si nombra la columna (`reglas.js:146-147`).
  En ese caso la función vuelve a leer sin la columna y la trata como false (`index.ts:90-95`). Cualquier otro error
  sigue respondiendo 500.
- La vista previa sigue mostrando la lista de dependencias (`porDependencia(elegidos)`), pero no envía ni reserva nada.
- Valor null: la base no lo acepta (`not null`, probado en PGlite) y la regla lo trata como apagado.

**(b) La copia a CI sigue saliendo y no se repite.**
- `hayCopia` sale de `plan.copia`, que solo existe si hay correo del enlace (`index.ts:139`, `reglas.js:156`).
- La reserva `copia_ci` usa el mismo `upsert ... ignoreDuplicates`. `elegirAvisos` excluye lo que ya se envió
  (`reglas.js:121`).
- La prueba simulada 10 lo confirma: 1 solo correo, al enlace, sin `cc`. Al encender la casilla, salen los de las
  dependencias y la copia no se repite.

**(c) Script 68.**
- Es una sola transacción, sin «drop» ni «truncate».
- Usa `add column if not exists`. La guarda inicial exige el 66 y aborta si la columna ya existe con otro tipo, nula o
  con otro valor por defecto. La guarda final exige la columna y el disparador de auditoría.
- Repetirlo no cambia nada (huella igual en PGlite).
- La verificación final era fiel, pero ninguna prueba lo comprobaba: ver §3.
- `solo_admin_escribe` solo comprueba que exista `config_write`. Que solo escriba el admin se prueba en PGlite.

**(d) La lectura previa es de solo lectura:** `select` y `query_to_xml` de un `count`, con la ruta
`/table/row/c` corregida en el PR #278.

**(e) 3.0 y backend.**
- La 3.0 envía el campo solo si la columna existe o si está en modo demo (`con68`, `PantallaConfiguracion.tsx`).
  Sin el 68, la tarjeta guarda como antes.
- El backend usa `_SQL_AVISOS_REQ_68` (una sola sentencia, por lo tanto una sola fila de auditoría) solo si se pide el
  campo. Si no, usa la sentencia del 66 (`repositorio_bd.py:64-73, 138-150`).
- La lectura `select c.*` filtra por `CAMPOS_CONFIGURACION`, así que una base sin el 68 no se rompe.
- `exclude_unset` en la vista previa conserva la paridad con una función anterior.

**(f) Auditoría (script 52).** El cambio del Super administrador agrega una fila a `audit_log` de `config`, y Control
Interno, secretario y anónimo no pueden cambiarla (PGlite, `avisos-solo-ci-68.test.mjs` §1). En el backend, la prueba
nueva confirma que es una fila por tarjeta.

## 2. Pruebas ejecutadas (salida real)

```
node tests/avisos-requerimientos.test.cjs            → OK: 133 verificaciones (132 antes de agregar el caso null)
node tests/avisos-requerimientos-funcion.test.mjs    → OK: 46 verificaciones
node tests/avisos-solo-ci-68.test.mjs (PGlite 0.5.15)→ OK: 40 verificaciones (33 antes de las pruebas nuevas)
CE_PROBAR_COMO=antes ... avisos-solo-ci-68           → falla (exit 1), como debe
node tests/avisos-requerimientos-66.test.mjs         → OK: 83 verificaciones
node tests/auditoria-configuracion-52.test.mjs       → OK: 33 verificaciones
pytest tests/unit/test_sistema_cuentas.py tests/contrato/test_contratos_sistema_cuentas.py → 106 passed
pytest tests/integracion/test_sistema_cuentas_api.py -k "configuracion or casilla" (PostgreSQL 17.12 portátil) → 8 passed
```

PGlite: no está en el repositorio y no instalé nada. Usé una copia ya existente de la misma versión que usa GitHub
(0.5.15, `pruebas.yml:20`), solo como biblioteca, mediante `CE_PGLITE`. No corrí `npm test` ni vitest completos
(por la temperatura del portátil). Para eso me apoyo en GitHub Actions.

## 3. Mutaciones (18)

| # | Mutación | Resultado |
|---|---|---|
| M1 | null o sin columna cuentan como encendido (`!== false`) | detectada (reglas) |
| M2 | `planEnvio` ignora la casilla | detectada (reglas) |
| M3 | `index.ts` arma `grupos` con `porDependencia` | detectada (función simulada) |
| M3b | igual, conservando el texto que busca la prueba de texto | detectada (función simulada) |
| M4 | `faltaColumna68` siempre false (sin el 68 responde 500) | detectada |
| M5 | sin la columna se envía a las dependencias | detectada (función simulada) |
| M6 | el 68 con `default true` | detectada (PGlite) |
| M7 | quitar la guarda del 66 | detectada (PGlite) |
| M8 | la copia a CI vuelve a decir «A cada dependencia se le envió» | detectada |
| M9 | `hayCopia` sin mirar el correo del enlace | detectada |
| M10 | `faltaColumna68` acepta cualquier error | detectada |
| M11 | quitar la guarda de «otra forma» | detectada (PGlite) |
| M12 | la lectura previa da «con el 68» sin el comentario | **no se detectaba** → prueba nueva → detectada |
| M13 | la verificación `columna_ok` vacía (siempre true) | **no se detectaba** → prueba nueva → detectada |
| M14 | `{avisos_req_a_dependencias: null}` cuenta como encendido | caso null agregado → detectada |
| B1 | el backend ignora el campo al guardar (responde 204 sin guardar) | **no se detectaba** (106 unit/contrato en verde) → prueba de integración nueva → detectada |
| B2 | el backend guarda siempre true | detectada por la prueba nueva |
| B3 | `limpiar_cambios` pierde el campo | detectada (unit) |

No hice mutaciones en la pantalla de la 3.0: la revisé leyendo el código, y la prueba de vitest del PR solo cubre los
textos y `tieneAvisosADependencias`.

## 4. Correcciones del validador (solo pruebas)

- `tests/avisos-solo-ci-68.test.mjs`: la verificación del final del 68 se corre sola sobre columnas de otra forma y
  debe dar `columna_ok` y `comentario_ok` en false. Caso nuevo: la columna con la forma correcta pero sin el comentario
  da «A MEDIAS» con `comentario_ok` false; el 68 la completa y después da «con el 68».
- `tests/avisos-requerimientos.test.cjs`: se agrega el caso `{ avisos_req_a_dependencias: null }`.
- `backend/tests/integracion/test_sistema_cuentas_api.py`: prueba nueva
  `test_el_admin_guarda_la_casilla_del_68_y_queda_en_la_auditoria`. Comprueba que la casilla se guarda en la base con
  la tarjeta, en una sola fila de auditoría; que la casilla sola no cambia lo demás; que los no admin reciben 403; y
  que se restaura el valor original.

## 5. Observaciones (no bloquean)

- O-1: en la vista previa, la tabla de dependencias se sigue mostrando con la casilla apagada. Hay una nota que lo
  explica, así que es intencional.
- O-2: con la casilla apagada, los vencidos de los últimos 7 días no se reservan. Si se enciende después, salen todos
  ese día. Es lo esperado y está probado en el caso 10.
- O-3: el nombre `solo_admin_escribe` de la verificación promete más de lo que comprueba (solo que exista la política).
