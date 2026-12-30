# Validación del PR #283 · ORFEO en los avisos de requerimientos y sin la Oficina Privada en la copia a Control Interno

Validador distinto del implementador, 29-dic-2026. Rama `feat/orfeo-en-copia-ci`, commit revisado `c860bb7`. Sin Supabase.

## Veredicto

**VALIDADO CON UNA CORRECCIÓN (solo pruebas).** El código de la función no cambia. Se agregó una prueba que ata la
exclusión a los 30 nombres reales de dependencias (`supabase/02_seed.sql:18-47`): solo sale excluida la «Oficina de la
Secretaría Privada y Despacho del Alcalde». Sin ella sobrevivía la mutación M1 (excluir todo nombre con «privada»).

## Lo revisado (leído en esta tarea)

- `reglas.js`: `normalizarNombre` + `excluidaDeCopiaCi` buscan «secretaria privada» sin tildes, mayúsculas ni espacios
  dobles. Con los 30 nombres del 02, solo coincide la Oficina Privada (lo comprueba la prueba nueva). Un nombre que diga
  solo «Privada», «Oficina Privada» o «Despacho del Alcalde» NO se excluye: ante la duda, Control Interno recibe la copia.
- `elegirAvisos`: `enCopia` se aplica solo a `copiaCi` y `copiaCiVencido`; `previo`/`vencido` (dependencias) no cambian
  (M4 detectada). Lo excluido no entra en `plan.copia`/`plan.copiaVencido`, así que no se reserva en `req_avisos`
  (`index.ts:204-235` reserva solo esas listas).
- Sin dependencia (`dependencia_id` nulo o id sin fila): el nombre queda vacío → no excluido → sale en «Sin dependencia
  asignada», como antes.
- Si `dependencias` no carga: con error, la función responde 500 antes de elegir (`index.ts:120`); si viniera vacía sin
  error, no se excluiría nada (falla hacia enviar más, no menos). Observación baja, sin corrección.
- `orfeoDe`: 2.º campo de `hist_key`, armado como `vigencia|orfeo_entrada|radicacion_ente|organismo`
  (`supabase/12_operativo_desde_historico.sql:65`); la columna existe por `12:17` (`add column if not exists hist_key text`),
  incluida en el 00. Que exista en las dos bases: por verificar en Supabase (no se tocó); el 12 está en producción según
  el registro del proyecto y la función de prueba ya lee requerimientos. Casos: espacios recortados; comillas y HTML se
  escapan en el HTML (`esc`, probado: `ORFEO: sin número (&lt;b&gt;&quot;x&amp;)`); un `|` de más deja el 2.º campo igual
  (`2026|12|3|Org|extra` → `ORFEO 12`); un `|` DENTRO del orfeo partiría el valor (no se ha visto en los datos; bajo).
- Vista previa (backend `modules/sistema/api/rutas.py:163,370` y 3.0): mismas claves de respuesta; solo los conteos
  `copia_ci_requerimientos`/`copia_ci_vencidos` ya no cuentan la Oficina Privada. Contrato sin cambio.
- Nada más cambia: `planEnvio`, reservas, asunto, hora (67/69) y `aDependencias` intactos en el diff.

## Pruebas (salida real)

- `node tests/avisos-requerimientos.test.cjs` → `OK: 242 verificaciones` (236 antes de la prueba nueva).
- `node tests/avisos-requerimientos-funcion.test.mjs` → `OK: 77 verificaciones`.
- `formato:revisar` y `lint` del proyecto solo cubren `src/` y la app unida: estos archivos no entran. La batería completa
  corre en GitHub.

## Mutaciones propias (14; 14 detectadas tras la prueba nueva)

| # | Mutación | Resultado |
|---|---|---|
| M1 | excluir todo nombre con «privada» | sobrevivía → DETECTADA con la prueba nueva |
| M2 | copia_ci sin exclusión | detectada |
| M3 | vencidos de CI sin exclusión | detectada |
| M4 | excluir también de los avisos a dependencias | detectada |
| M5 | 3.er campo de hist_key | detectada |
| M6 | «número» solo si son todos dígitos | detectada |
| M7 | sin quitar tildes | detectada |
| M8 | sin minúsculas | detectada |
| M9 | select sin hist_key | detectada |
| M10 | index.ts sin pasar dependencias | detectada |
| M11 | vencidos sin ORFEO en la fila | detectada |
| M12 | sin recortar espacios del ORFEO | detectada |
| M13 | texto sin dígitos → «sin registrar» | detectada |
| M14 | includes → startsWith | detectada |

## Simulación del correo del 30-dic-2026 (datos ficticios)

12 vencidos abiertos con fecha límite 1, 4, 7 ×3, 21, 22 ×2, 23 ×2, 25 y 28-dic; uno de la Oficina Privada (id 904, 7-dic,
`2026EE999905`), tres con ORFEO «correo electronico» (uno en mayúsculas y con espacios), uno sin hist_key (registrado a
mano), uno con el campo vacío y uno sin dependencia. Dependencias apagadas, copia al enlace ficticio. Resultado:
11 filas (la Privada no sale), 0 grupos a dependencias; al día siguiente, con las reservas hechas, 0 repetidos.

```
copiaCi: 0 copiaVencido: 11 grupos dep: 0 ids: 900,901,902,903,905,906,907,908,909,910,911
ASUNTO: Copia: requerimientos vencidos sin respuesta | n: 11
Respetado(a) enlace de Control Interno:

Para su seguimiento, con corte al 30 dic 2026, le enviamos por dependencia los requerimientos de entes de control que ya se vencieron sin respuesta registrada (11), con los días que lleva vencido cada uno. Cada vencido se le informa una sola vez. Por ahora este aviso se envía solo a usted: las dependencias no lo reciben.

Departamento Administrativo de Hacienda Municipal · Vencidos sin respuesta (2):
- Contraloría General de Santiago de Cali, radicado 2026EE999903, ORFEO 202699990000000107: Asunto ficticio 3 (prueba del validador) (fecha límite 7 dic 2026; vencido hace 15 días hábiles (23 días calendario))
- Procuraduría Provincial de Cali, radicado 2026EE999909, ORFEO 202699990000000123: Asunto ficticio 9 (prueba del validador) (fecha límite 23 dic 2026; vencido hace 4 días hábiles (7 días calendario))

Secretaría de Gobierno · Vencidos sin respuesta (3):
- Contraloría General de Santiago de Cali, radicado 2026EE999901, ORFEO 202699990000000101: Asunto ficticio 1 (prueba del validador) (fecha límite 1 dic 2026; vencido hace 19 días hábiles (29 días calendario))
- Procuraduría Provincial de Cali, radicado 2026EE999904, ORFEO 202699990000000117: Asunto ficticio 4 (prueba del validador) (fecha límite 7 dic 2026; vencido hace 15 días hábiles (23 días calendario))
- Personería Municipal Santiago de Cali, radicado 2026EE999910, ORFEO: sin número (CORREO ELECTRONICO): Asunto ficticio 10 (prueba del validador) (fecha límite 23 dic 2026; vencido hace 4 días hábiles (7 días calendario))

Secretaría de Movilidad · Vencidos sin respuesta (2):
- Contraloría General de Santiago de Cali, radicado 2026EE999906, ORFEO: sin número (correo electronico): Asunto ficticio 6 (prueba del validador) (fecha límite 21 dic 2026; vencido hace 6 días hábiles (9 días calendario))
- Contraloría General de Santiago de Cali, radicado 2026EE999911, ORFEO: sin registrar: Asunto ficticio 11 (prueba del validador) (fecha límite 25 dic 2026; vencido hace 3 días hábiles (5 días calendario))

Secretaría de Salud Pública · Vencidos sin respuesta (3):
- Personería Municipal Santiago de Cali, radicado 2026EE999902, ORFEO: sin número (correo electronico): Asunto ficticio 2 (prueba del validador) (fecha límite 4 dic 2026; vencido hace 16 días hábiles (26 días calendario))
- Personería Municipal Santiago de Cali, radicado 2026EE999907, ORFEO 202699990000000122: Asunto ficticio 7 (prueba del validador) (fecha límite 22 dic 2026; vencido hace 5 días hábiles (8 días calendario))
- Procuraduría Provincial de Cali, radicado 2026EE999912, ORFEO 202699990000000128: Asunto ficticio 12 (prueba del validador) (fecha límite 28 dic 2026; vencido hace 2 días hábiles (2 días calendario))

Sin dependencia asignada · Vencidos sin respuesta (1):
- Contraloría General de Santiago de Cali, radicado 2026EE999908, ORFEO: sin registrar: Asunto ficticio 8 (prueba del validador) (fecha límite 22 dic 2026; vencido hace 5 días hábiles (8 días calendario))

El estado de cada caso se puede consultar en la aplicación Control de Entes (https://seguimiento-control-entes-cali.github.io/control-entes/v3/).

Cordialmente,
Despacho del Alcalde
Alcaldía Distrital de Santiago de Cali
Privada en texto: false | <script> en html: false
31-dic, tras reservar: (ninguno)
esc: ORFEO
pipe extra: ORFEO 12 | comillas: ORFEO: sin número ("correo")
```
