# Validación · rama `docs/registro-cerrado` (registro público cerrado y sin ventana de fin de año)

- **Fecha:** 7-dic-2026. **Validador:** agente independiente (no escribió los cambios).
- **Base revisada:** `docs/registro-cerrado` en **610bfd9** contra `origin/main` **b86071c** (`git diff origin/main...HEAD`:
  15 archivos de `docs/datic` y `docs/presentacion`, 318 líneas agregadas y 221 quitadas).
- **Fuente de los hechos:** CLAUDE.md del proyecto (carpeta superior del repositorio), secciones «HALLAZGOS DE SEGURIDAD
  (7-dic-2026)», «SCRIPT 45», «RESPUESTAS de Erika» (punto b), «REGISTRO PÚBLICO CERRADO» y «SCRIPT 46»; el código de la
  rama (`supabase/`, `frontend/`, `supabase/functions/gestion-cuentas/`).
- No se tocó Supabase, no se regeneró el PDF y no se borró ningún archivo.

## Veredicto

**Aprobado con correcciones** (aplicadas en esta misma rama). Lo esencial del cierre coincide con CLAUDE.md: decisión
de Erika («okey entonces ciérralo», 7-dic-2026 ~8:30 a. m.), «Allow new users to sign up» apagado en prueba y producción,
`disable_signup: true`, HTTP 422 `signup_disabled`, «Send invitation» del panel probada en prueba (cuenta con
`invited_at` y perfil inactivo, rol `enlace`), `/v3/` responde 200, volver atrás = encender la misma opción. La ventana
19-dic/6-ene y 18-dic/7-ene ya no aparece como vigente en ningún documento revisado del expediente ni de la guía. Se
encontraron **3 afirmaciones sin fuente o exageradas** y **6 citas de línea desactualizadas**, todas corregidas.

## 1. Afirmaciones contra CLAUDE.md

| #   | Afirmación en la rama                                                                                                                                                                                                                      | Resultado                                                                                                                                                                                                                                                                                                              | Corrección                                                                                                                                                                                                                                                                                                |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A-1 | El registro responde con el texto «Signups not allowed for this instance» (SEGURIDAD §1.6, GOBIERNO §6.1, INSTALACION §3.4, evidencia)                                                                                                     | **Sin fuente.** CLAUDE.md anota solo «422 signup_disabled».                                                                                                                                                                                                                                                            | Se quitó el texto entre comillas en los 4 lugares; queda HTTP 422 `signup_disabled`.                                                                                                                                                                                                                      |
| A-2 | En producción «las cuentas no cambiaron (32, de ellas 4 activas)» después del cierre (SEGURIDAD, GOBIERNO, evidencia, GUION)                                                                                                               | **Sin fuente en CLAUDE.md para el momento del cierre.** El 32/4 está anotado en «SCRIPT 45» (antes y después del 45, ~7:00 a. m.), no en «REGISTRO PÚBLICO CERRADO» (~8:30 a. m.). El encargo del coordinador lo da como salida del cierre.                                                                            | Se dejó la cifra marcada **«dato del coordinador»** (convención ya usada en el expediente) y se quitó «sin cambios» donde no hay lectura que lo respalde. **Pendiente para el coordinador:** anotar en CLAUDE.md la lectura de cuentas posterior al cierre, si la hizo.                                   |
| A-3 | «La invitación sigue funcionando» / «Desde entonces las cuentas se crean solo por invitación desde Gestión de cuentas» (SEGURIDAD, GOBIERNO, PREGUNTAS_FRECUENTES_TI n.º 10, LIMITACIONES L-01, GUION bloque 5, PREGUNTAS_DIFICILES n.º 7) | **Exagerado.** Solo se probó «Send invitation» **desde el panel** en `control-entes-prueba`. Que «invitar» y «preparar» de `gestion-cuentas` funcionen con el registro cerrado está **por verificar** (lo dice el propio script: `supabase/45_cuentas_nuevas_inactivas.sql:40-45`). INSTALACION §3.4 ya lo decía bien. | Se precisó «desde el panel de Supabase» y se agregó «desde Gestión de cuentas, por verificar en prueba» en los 6 lugares. En PREGUNTAS_DIFICILES n.º 7 se quitó «y la invitación sigue funcionando» de la respuesta hablada y se agregó un «Cuidado» para que Erika no diga que ya se probó desde la app. |

Comprobado sin observaciones: fechas (7-dic-2026), «primero prueba y luego producción», Confirm email encendido y
manual linking/anonymous apagados, el 45 como segunda barrera, L-53 «unida en `main` b86071c y **sin desplegar**»
(`git branch -r --contains b86071c` incluye `origin/main`; no hay registro de despliegue en CLAUDE.md), A-4 resuelto (las
2 cuentas las creó Erika: CLAUDE.md, «DECISIONES de Erika (7-dic-2026, ~6:40 a. m.)», punto 2) y la nueva regla sin
ventana de fin de año (CLAUDE.md, «RESPUESTAS de Erika», punto b).

La descripción de L-53 coincide con el código: `asegurar` pone contraseña aleatoria y quita los factores a una cuenta que
no es de confianza (`supabase/functions/gestion-cuentas/index.ts:95-121`), «invitar» sobre una cuenta existente la
asegura y envía el enlace (`:126-167`), y `cuentaDeConfianza` está en `gestion-cuentas/reglas.js:33`.

## 2. Ventana y «registro abierto» como estado actual

Búsqueda de `19-dic`, `18-dic`, `6-ene`, `7-ene`, «registro … abierto», «sigue abierto» en `docs/datic` y
`docs/presentacion` (excluidos DOCUMENTO_DATIC, AUDITORIA\_\*, VALIDACION\_\*, ENCARGO\_\*): todas las apariciones que
quedan son **históricas** (en pasado o con «hasta el 7-dic»). Sin pendientes en el alcance.

**Fuera del alcance de la rama (se reportan, no se corrigieron):**

- `docs/ENTREGA_DATIC.md:217` (§9 «Condiciones vigentes», documento del 16-nov-2026) sigue diciendo «Sin cambios en
  producción del 19-dic-2026 al 6-ene-2027».
- `docs/backend/CONVIVENCIA_SIN_RIESGO.md:17`, `:119-120`, `docs/backend/PLAN_CONSTRUCCION.md:331` y
  `docs/migracion/README.md:469-473`: ya anotados como pendientes en CLAUDE.md («RESPUESTAS de Erika», punto b).
- Comentario del código `supabase/functions/gestion-cuentas/index.ts:12-14`: dice «el registro público de Auth sigue
  abierto». Ya no es cierto; conviene ajustarlo en un PR de código antes de desplegar L-53.
- Redacción «nace inactiva **y sin rol**» (varios documentos, también en `main`): el perfil nace con `rol = enlace`
  (valor por defecto; CLAUDE.md lo confirma en prueba) e inactivo; lo exacto es «sin permisos», porque `current_rol()` no
  devuelve rol a una cuenta inactiva (`supabase/27_admin_exige_codigo.sql:41`). No es un error de seguridad; se sugiere
  precisarlo en una pasada de estilo.
- Citas a `gestion-cuentas/index.ts` que quedaron corridas desde la unión del PR #113 en documentos que esta rama no
  tocó (por ejemplo `FUNCIONALIDADES.md:277-293`, `INSTALACION_Y_MIGRACION.md:266`, `:311`, `:391`,
  `SEGURIDAD.md:101`, `:118`, `MATRIZ_PERMISOS_ROLES.md:80`, `:173`): por revisar en la pasada final de citas.

## 3. Coherencia entre el expediente y la guía de Erika

GUION (bloque 5), CHULETA (S-2 y «Fechas»), PREGUNTAS_DIFICILES n.º 7 y n.º 9, FRASES_DE_APOYO (recuadro de fechas y
fila «Fallas S-1 y S-2») y EXPLICACION_SENCILLA dicen lo mismo que SEGURIDAD §1.6 / S-2, GOBIERNO §6.1 y LIMITACIONES
L-01: registro cerrado el 7-dic en prueba y producción, 45 como segunda barrera, cuentas solo por invitación, sin ventana
de fin de año. La única diferencia era A-3 (ya corregida en los dos lados). DATOS_POR_COMPLETAR ya no pide los n.º 14 y
15 y los explica en la sección C, en línea con AUDITORIA_EXPEDIENTE_DATIC («Estado posterior»).

## 4. Citas archivo:línea

Se comprobaron contra los archivos de la rama **58 citas distintas**: 53 en las líneas agregadas o movidas del diff
(incluidas las filas que Prettier reacomodó y toda la tabla A de DATOS_POR_COMPLETAR, cuyas citas apuntan a un
«COMPLETAR», «[día]» o «[fecha]»), 3 más de DATOS_POR_COMPLETAR (`GUION_PRESENTACION.md:276`, `:31-50`,
`RESUMEN_EJECUTIVO.md:16-17`) y 2 citas a `gestion-cuentas` de GOBIERNO fuera del diff, revisadas por cercanía
(§4 «Contener» y §6.2 revisión).

**Correctas: 52. Mal: 6, todas corregidas** (4 dentro del diff y 2 fuera). Además, 2 citas de DATOS_POR_COMPLETAR que
estaban bien se actualizaron porque la corrección A-3 agregó 2 líneas a PREGUNTAS_DIFICILES:

| Dónde                             | Decía                              | Real                                                                    | Ahora                         |
| --------------------------------- | ---------------------------------- | ----------------------------------------------------------------------- | ----------------------------- |
| GOBIERNO §6.2 «Cambiar titular»   | `gestion-cuentas/index.ts:163-188` | Esas líneas son el final de «invitar» y el inicio de «preparar»         | `:224-248` (`cambiar_correo`) |
| GOBIERNO §6.2 «Desactivar»        | `gestion-cuentas/index.ts:235-245` | Es `cambiar_correo`                                                     | `:297-307` (`desactivar`)     |
| GOBIERNO §4 «Contener»            | `gestion-cuentas/index.ts:235-245` | Igual                                                                   | `:297-307`                    |
| GOBIERNO §6.2 revisión            | `gestion-cuentas/index.ts:70-71`   | El registro en `cuentas_eventos` está en `:76-77`                       | `:76-77`                      |
| GOBIERNO §6.2 «Invitar usuario»   | `PantallaCuentas.tsx:651`          | La línea 651 es `})}`; el botón está en `:661`                          | `:661`                        |
| GOBIERNO §6.2 «Activar e invitar» | `PantallaCuentas.tsx:579-606`      | «Activar e invitar» está en `:616`, fuera del rango                     | `:579`, `:598`, `:616`        |
| DATOS_POR_COMPLETAR n.º 4         | `PREGUNTAS_DIFICILES.md:221`       | Correcta en 610bfd9; se corrió 2 líneas por el «Cuidado» agregado (A-3) | `:223`                        |
| DATOS_POR_COMPLETAR n.º 10        | `PREGUNTAS_DIFICILES.md:210`       | Igual                                                                   | `:212`                        |

Las 6 malas venían de `main` (el PR #113 corrió las líneas de `gestion-cuentas/index.ts` y `PantallaCuentas.tsx`);
la rama las tocó al reacomodar la tabla y no las actualizó.

## 5. Formato

- `npm run formato:revisar` (solo `src/`): «All matched files use Prettier code style!».
- `npx prettier --check` sobre los archivos de la rama: en 610bfd9, todos en verde; tras las correcciones, 3 archivos
  con tablas reacomodadas (`GOBIERNO_Y_OPERACION.md`, `LIMITACIONES_Y_PENDIENTES.md`, la evidencia) se pasaron por
  `prettier --write`; después, «All matched files use Prettier code style!» en todos, incluido este informe.

## 6. Pendientes que no son de esta rama

1. Probar en `control-entes-prueba` «Invitar» y «Preparar» de Gestión de cuentas con el registro cerrado (hoy por verificar).
2. Desplegar `gestion-cuentas` con L-53 (primero prueba) y, en el mismo PR, actualizar el comentario `index.ts:12-14`.
3. Anotar en CLAUDE.md, si existe, la lectura de cuentas posterior al cierre (A-2).
4. `docs/ENTREGA_DATIC.md:217` y los planes del backend con la ventana vieja.
