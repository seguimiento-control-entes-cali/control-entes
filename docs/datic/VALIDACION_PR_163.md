# Validación del PR #163: fecha de suscripción en planes en formulación

- **Rama:** `fix/semilla-plan-en-formulacion`.
- **Commit validado:** d97aaaf.
- **Corrección del validador:** en esta misma rama; el commit se nombra en el mensaje del commit.
- **Validador:** agente revisor independiente de la demo para DATIC (no escribió el código del PR).
- **Fecha:** 9-dic-2026.

**Veredicto: VALIDADO CON CORRECCIONES.** El criterio del PR es correcto. Faltaban dos lugares que mostraban la misma fecha; los corregí en esta rama con su prueba.

## 1. Qué cambia el PR (diff leído contra main)

- `frontend/src/features/planes/PantallaPlanes.tsx:1271-1272`: la cabecera del plan deja vacía la «Fecha de suscripción» cuando `p.estado === 'formulacion'`. La lista `info` omite los pares con valor vacío (filtro en PantallaPlanes.tsx:1281).
- `frontend/src/app/PlanesCabecera.test.tsx`: prueba nueva.
- No se cambian datos. La semilla sigue con `fecha_suscripcion: dia(5)` (`frontend/src/datos/demo/planes-semilla.ts:260`), porque la columna es `not null` (`supabase/13_planes_mejoramiento.sql:36`).

## 2. ¿Es correcto el criterio `estado === 'formulacion'`?

Sí, con lo que existe hoy en producción.

**Estados posibles.** `pm_planes.estado` admite solo `formulacion`, `en_ejecucion` y `cerrado` (`supabase/13_planes_mejoramiento.sql:37`). El frontend usa los mismos tres en `ESTADO_PLAN` (`frontend/src/dominio/planes.ts:34-38`).

**Cómo se registra la suscripción.**
- Un plan creado desde la app nace en formulación. Si se intenta crearlo en ejecución, la base lo rechaza (`supabase/40_suscribir_y_autovalidacion.sql:397-401`).
- Entrar a ejecución exige tener acciones y todos los hallazgos validados (40:404-422, regla H1). Esa entrada es el registro de la suscripción.
- «Importar Excel» puede crear planes ya suscritos, porque usa `pm.interno` (40:395-396). Así lo decidió Erika (§1.4 del plan de permisos).

**Mismo criterio que el resto de la 3.0.**
- El botón «Registrar la suscripción» solo aparece con `p.estado === 'formulacion'` (PantallaPlanes.tsx:1567).
- Las fechas de informe semestral se calculan solo fuera de formulación (`frontend/src/dominio/planes-norma.ts:56`).

**Alternativa descartada.** `suscripcion_registrada_at` serviría de criterio, pero llega con el script 43. Producción todavía no lo tiene y el tipo la marca opcional (`frontend/src/dominio/planes.ts:76-77`). Los planes importados o anteriores al 43 no la tendrían.

**¿Hay otros estados sin suscripción registrada?** No con datos coherentes. Hay dos casos límite, de prioridad baja, que se dejan anotados sin cambiar nada:

1. **Un plan puede pasar de formulación a cerrado sin haberse suscrito.**
   - El formulario ofrece «Cerrado» (`frontend/src/features/planes/Formularios.tsx:296-305`).
   - La guarda H1 solo vigila la entrada a `en_ejecucion` (40:404).
   - Si pasa, el plan cerrado mostraría una fecha de suscripción que nunca se registró.
   - Se decide con Control Interno si ese paso debe bloquearse. Sería un script nuevo, no este PR.
2. **Un plan puede devolverse de ejecución a formulación.** En ese caso la fecha se oculta aunque hubo suscripción. Es coherente con «todavía no está suscrito».

## 3. Corrección del validador (en esta rama)

El coordinador pidió revisar la tarjeta de la lista «Suscrito el …» (PantallaPlanes.tsx:642 en d97aaaf). Sí mostraba la fecha en un plan en formulación. Encontré otro lugar con el mismo problema: «Mis acciones de mejora» (PantallaPlanes.tsx:991 en d97aaaf). Esa vista agrupa todas las acciones de la dependencia, también las de planes en formulación, porque `porPlan` se arma con `acc` y no con `enCurso`.

Cambios:
- **Tarjeta de la lista** (PantallaPlanes.tsx:642-644): en formulación se quita «Suscrito el … ·» y quedan «N hallazgos · N acciones». La píldora «En formulación» ya está en la misma tarjeta.
- **«Mis acciones de mejora»** (PantallaPlanes.tsx:992-996): en formulación dice «En formulación» en lugar de la fecha.
- **Prueba** `PlanesCabecera.test.tsx`: pasa a tener 3 casos (cabecera, tarjeta de la lista y «Mis acciones» del enlace), cada uno contrastado con un plan suscrito.

Pendiente: ninguno de los tres lugares mira la exportación PM_01. El formato oficial exige la fecha (casilla B8, `frontend/src/dominio/planes-exportar.ts:170`), así que no se tocó.

## 4. Pruebas ejecutadas (salida real, frontend con Vitest 4.1.12, una a una)

**La prueba falla sin el cambio.** Se reemplazó solo en local el archivo `PantallaPlanes.tsx` y se volvió a correr la prueba:

| Versión de `PantallaPlanes.tsx` | Resultado |
|---|---|
| La de `main` | `Tests  3 failed (3)`. Cabecera: «expected <small></small> to be null». Tarjeta: «not to match /Suscrito el/». «Mis acciones»: «expected 'CGSCSuscrito el 14/12/2026…' to match /En formulación/». |
| La de d97aaaf (solo la cabecera) | `Tests  2 failed \| 1 passed (3)`. Fallan los dos lugares que agrega el validador. |
| La corregida | `Tests  3 passed (3)`. |

**Pruebas afectadas, una por una, con la corrección:**

| Archivo | Pruebas |
|---|---|
| Mando | 2/2 |
| Planes | 4/4 |
| PlanesCabecera | 3/3 |
| PlanesEdicion | 4/4 |
| PlanesExportar | 4/4 |
| PlanesFormulacion | 3/3 |
| PlanesImportar | 2/2 |
| PlanesMemoria | 1/1 |
| PlanesNorma | 1/1 |
| PlanesOficio | 4/4 |
| PlanesPermisos | 5/5 |
| PlanesSugerencias | 2/2 |
| **Total** | **35/35** |

**Otras comprobaciones:**
- Prettier: «All matched files use Prettier code style!».
- ESLint sin avisos (rc 0) en los dos archivos.
- `tsc -b --noEmit` rc 0.
- Raíz:
  - `npm run formato:revisar`: rc 0.
  - `npm run lint`: rc 0.
  - `npm test`: rc 0, «Todas las pruebas pasaron en UTC y America/Bogota».
  - En local se omiten las pruebas con PGlite, porque falta `CE_PGLITE`; las corre GitHub.

**GitHub Actions en d97aaaf (consulta a la API, 9-dic):**
- En verde: `pruebas`, `frontend (UTC)`, `frontend (America/Bogota)`, `backend-puerta` y `cambios`.
- Omitidos: `publicar`, `calidad` y `contenedor`.
- Estado de unión: `clean`.
- Tras el commit del validador hay que volver a mirar los checks antes de unir.

## 5. En la demo (armado 6b26b7d9…, que lleva la misma línea de la cabecera)

Medido en la 3.9 a 1280x600, 1366x657 y 390x844: la cabecera del plan «En formulación» ya no muestra la fecha de suscripción. Capturas en `scratchpad\revision3\capturas_val2\`, fuera del repositorio.

Queda en pantalla el recuadro de la norma con «aplicada según la fecha de suscripción» (`frontend/src/features/planes/Norma.tsx:176`). No muestra ninguna fecha, así que se deja igual (observación baja).
