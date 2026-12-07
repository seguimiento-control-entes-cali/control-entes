# Datos por completar antes de la cita con DATIC (11-dic-2026)

**Para Erika.** Todos los espacios «[COMPLETAR]» de la guía de presentación (`docs/presentacion/`) y del expediente
técnico (`docs/datic/`), en un solo lugar. Lista revisada el 7-dic-2026 (búsqueda de «COMPLETAR» en las dos carpetas).

Cómo usarla: responda la pregunta de cada fila. Con su respuesta, Claude escribe el dato en el archivo y la línea que se
indican. Si un dato no lo tiene el viernes, **no lo diga**: use una frase de `FRASES_DE_APOYO.md` §1 y comprométase a
enviarlo por escrito.

## A. Datos que solo usted tiene

| #   | Dónde va (archivo:línea)                                                                             | Pregunta para usted                                                                                                                                                                               |
| --- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `docs/presentacion/GUION_PRESENTACION.md:270`; `CHULETA.md:46`; `docs/datic/RESUMEN_EJECUTIVO.md:18` | ¿Qué pruebas del piloto hizo Control Interno, entre qué fechas, cuántas personas participaron, qué errores encontraron y si firmaron el visto bueno?                                              |
| 2   | `docs/presentacion/PREGUNTAS_DIFICILES.md:70`                                                        | ¿Quién autorizó desarrollar la aplicación y usarla con datos reales (cargo, fecha y si hay un acto administrativo o un correo)?                                                                   |
| 3   | `docs/presentacion/PREGUNTAS_DIFICILES.md:32`                                                        | ¿Por qué se eligió Supabase al comienzo (julio de 2026)? ¿Alguna vez se le pidió un servidor a DATIC? Si sí: ¿cuándo y qué respondieron?                                                          |
| 4   | `docs/presentacion/PREGUNTAS_DIFICILES.md:221`; `docs/datic/PREGUNTAS_FRECUENTES_TI.md:210`          | ¿La organización de GitHub `seguimiento-control-entes-cali` tiene hoy algún costo (plan gratuito o de pago)? El costo de un servidor propio lo puede dar DATIC.                                   |
| 5   | `docs/datic/PREGUNTAS_FRECUENTES_TI.md:259`                                                          | ¿Con qué nombre y cargo quiere figurar como quien desarrolló la aplicación?                                                                                                                       |
| 6   | `docs/datic/PREGUNTAS_FRECUENTES_TI.md:279`                                                          | ¿Jurídica ya dio concepto sobre la licencia y la titularidad del código? Si no, ¿se lo pedimos antes del viernes o lo dejamos como pendiente?                                                     |
| 7   | `docs/datic/PREGUNTAS_FRECUENTES_TI.md:178`                                                          | ¿Hay ya un responsable y un horario de soporte acordados? (Lo normal es que se defina con DATIC en la cita; si es así, se deja como «por acordar en la cita».)                                    |
| 8   | `docs/presentacion/GUION_PRESENTACION.md:283`; `FRASES_DE_APOYO.md:13-14`, `:105`, `:110`            | ¿Qué fecha se compromete a enviar por escrito las respuestas pendientes? Sugerido: dos días hábiles (martes 15-dic-2026). Ya no hay ventana cerrada de fin de año (decisión suya del 7-dic-2026). |
| 9   | (Opcional) `docs/presentacion/GUION_PRESENTACION.md:83`                                              | ¿Quiere contar un caso concreto que motivó la app (por ejemplo, un requerimiento que se venció con el Excel)? Sin nombres ni radicados reales.                                                    |
| 10  | (Opcional) `docs/presentacion/PREGUNTAS_DIFICILES.md:210`                                            | ¿Por qué eligió que el repositorio fuera público? (Lo decidió el 3-nov-2026: «Repositorio público, igual que el actual».)                                                                         |
| 16  | `docs/datic/GOBIERNO_Y_OPERACION.md` §6.2 y §7                                                       | ¿Quién revisa cada semana las cuentas pendientes de activar y la «Salud del sistema» mientras DATIC no asuma la operación (usted, otra persona de la Oficina)?                                    |
| 17  | `docs/datic/GOBIERNO_Y_OPERACION.md` §9                                                              | Además de usted, ¿quién es hoy administrador de la organización de GitHub y del proyecto de Supabase? ¿Hay una segunda persona de la Oficina que deba quedar como respaldo?                       |

## B. Datos que Claude confirma el jueves 10-dic (no son suyos)

| #   | Dónde va (archivo:línea)                                         | Qué se confirma                                                                                                                                                                  |
| --- | ---------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 11  | `PREGUNTAS_DIFICILES.md` pregunta 8                              | Estado del **script 47** (`p_path` ajeno, riesgo residual de S-1). **S-1 y S-2 ya están cerradas** (scripts 46 y 45 ejecutados en prueba y producción el 7-dic-2026, 5/5 y 8/8). |
| 12  | (Opcional) `GUION_PRESENTACION.md:276`                           | Cifra del histórico de radicados (la copia del 5-dic contó 3.651 registros).                                                                                                     |
| 13  | Lista «Antes de entrar a la sala», `GUION_PRESENTACION.md:31-50` | Que la app de prueba publicada tenga la última versión; que `npm run dev` en `frontend/` funcione en su portátil.                                                                |

## C. Ya completados (no hay que hacer nada)

- **Cuentas en producción:** 32 perfiles y 4 activos (conteo del 7-dic-2026,
  `docs/datic/evidencias/produccion_conteos_2026-12-07.md`, «Cuentas»). Ya está escrito en `GUION_PRESENTACION.md`
  (bloque 3), `CHULETA.md`, `docs/datic/RESUMEN_EJECUTIVO.md:16-17` y la pregunta 1 de `PREGUNTAS_FRECUENTES_TI.md`.
- **Registro público de cuentas (antes n.º 14):** ya no hay que explicar por qué quedaba abierto. Usted decidió cerrarlo
  («okey entonces ciérralo») y Claude lo cerró el 7-dic-2026 en prueba y producción: las cuentas se crean solo por
  invitación (`docs/datic/GOBIERNO_Y_OPERACION.md` §6.1). Ya está escrito en `GUION_PRESENTACION.md` (bloque 5), la
  pregunta 7 de `PREGUNTAS_DIFICILES.md` y `docs/datic/SEGURIDAD.md` §1.6.
- **Las 2 cuentas activas sin invitación (antes n.º 15, hallazgo A-4 del auditor):** las creó usted (lo confirmó el
  7-dic-2026); anotado en `docs/datic/evidencias/produccion_conteos_2026-12-07.md`, «Notas posteriores», y en
  `docs/datic/SEGURIDAD.md` §1.6.

<sub>Los números de línea se revisaron de nuevo en la rama `docs/registro-cerrado` el 7-dic-2026. Si alguien edita los archivos,
busque «COMPLETAR» en el archivo.</sub>
