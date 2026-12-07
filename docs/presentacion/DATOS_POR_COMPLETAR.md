# Datos por completar antes de la cita con DATIC (11-dic-2026)

**Para Erika.** Todos los espacios «[COMPLETAR]» de la guía de presentación (`docs/presentacion/`) y del expediente
técnico (`docs/datic/`), en un solo lugar. Lista revisada el 7-dic-2026 (búsqueda de «COMPLETAR» en las dos carpetas).

Cómo usarla: responda la pregunta de cada fila. Con su respuesta, Claude escribe el dato en el archivo y la línea que se
indican. Si un dato no lo tiene el viernes, **no lo diga**: use una frase de `FRASES_DE_APOYO.md` §1 y comprométase a
enviarlo por escrito.

## A. Datos que solo usted tiene

| #   | Dónde va (archivo:línea)                                                                             | Pregunta para usted                                                                                                                                                         |
| --- | ---------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `docs/presentacion/GUION_PRESENTACION.md:270`; `CHULETA.md:44`; `docs/datic/RESUMEN_EJECUTIVO.md:18` | ¿Qué pruebas del piloto hizo Control Interno, entre qué fechas, cuántas personas participaron, qué errores encontraron y si firmaron el visto bueno?                        |
| 2   | `docs/presentacion/PREGUNTAS_DIFICILES.md:68`                                                        | ¿Quién autorizó desarrollar la aplicación y usarla con datos reales (cargo, fecha y si hay un acto administrativo o un correo)?                                             |
| 3   | `docs/presentacion/PREGUNTAS_DIFICILES.md:30`                                                        | ¿Por qué se eligió Supabase al comienzo (julio de 2026)? ¿Alguna vez se le pidió un servidor a DATIC? Si sí: ¿cuándo y qué respondieron?                                    |
| 4   | `docs/presentacion/PREGUNTAS_DIFICILES.md:209`; `docs/datic/PREGUNTAS_FRECUENTES_TI.md:201`          | ¿La organización de GitHub `seguimiento-control-entes-cali` tiene hoy algún costo (plan gratuito o de pago)? El costo de un servidor propio lo puede dar DATIC.             |
| 5   | `docs/datic/PREGUNTAS_FRECUENTES_TI.md:250`                                                          | ¿Con qué nombre y cargo quiere figurar como quien desarrolló la aplicación?                                                                                                 |
| 6   | `docs/datic/PREGUNTAS_FRECUENTES_TI.md:263`                                                          | ¿Jurídica ya dio concepto sobre la licencia y la titularidad del código? Si no, ¿se lo pedimos antes del viernes o lo dejamos como pendiente?                               |
| 7   | `docs/datic/PREGUNTAS_FRECUENTES_TI.md:169`                                                          | ¿Hay ya un responsable y un horario de soporte acordados? (Lo normal es que se defina con DATIC en la cita; si es así, se deja como «por acordar en la cita».)              |
| 8   | `docs/presentacion/GUION_PRESENTACION.md:283`; `FRASES_DE_APOYO.md:13-14`, `:103`, `:108`            | ¿Qué fecha se compromete a enviar por escrito las respuestas pendientes? Sugerido: dos días hábiles (martes 15-dic-2026). Recuerde: nada en producción del 19-dic al 6-ene. |
| 9   | (Opcional) `docs/presentacion/GUION_PRESENTACION.md:83`                                              | ¿Quiere contar un caso concreto que motivó la app (por ejemplo, un requerimiento que se venció con el Excel)? Sin nombres ni radicados reales.                              |
| 10  | (Opcional) `docs/presentacion/PREGUNTAS_DIFICILES.md:198`                                            | ¿Por qué eligió que el repositorio fuera público? (Lo decidió el 3-nov-2026: «Repositorio público, igual que el actual».)                                                   |

## B. Datos que Claude confirma el jueves 10-dic (no son suyos)

| #   | Dónde va (archivo:línea)                                                            | Qué se confirma                                                                                                                   |
| --- | ----------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| 11  | `GUION_PRESENTACION.md:348`; `CHULETA.md:40`; `PREGUNTAS_DIFICILES.md:101` y `:112` | Estado final de S-2 (script 45, en validación el 7-dic) y S-1 (script 46, en construcción): en prueba, en producción o pendiente. |
| 12  | (Opcional) `GUION_PRESENTACION.md:276`                                              | Cifra del histórico de radicados (la copia del 5-dic contó 3.651 registros).                                                      |
| 13  | Lista «Antes de entrar a la sala», `GUION_PRESENTACION.md:31-50`                    | Que la app de prueba publicada tenga la última versión; que `npm run dev` en `frontend/` funcione en su portátil.                 |

## C. Ya completados (no hay que hacer nada)

- **Cuentas en producción:** 32 perfiles y 4 activos (conteo del 7-dic-2026,
  `docs/datic/evidencias/produccion_conteos_2026-12-07.md`, «Cuentas»). Ya está escrito en `GUION_PRESENTACION.md`
  (bloque 3), `CHULETA.md`, `docs/datic/RESUMEN_EJECUTIVO.md:16-17` y la pregunta 1 de `PREGUNTAS_FRECUENTES_TI.md`.

<sub>Los números de línea corresponden a la rama `docs/presentacion-erika` el 7-dic-2026. Si alguien edita los archivos,
busque «COMPLETAR» en el archivo.</sub>
