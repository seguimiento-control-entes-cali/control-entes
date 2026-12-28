# Frases de apoyo para la reunión con DATIC

**Para Erika** (no se entrega a DATIC). Frases listas para cuando no sepa una respuesta, cuando quiera remitir al
documento o cuando tenga que reconocer una debilidad. Escoja dos o tres de cada grupo y practíquelas en voz alta.

Idea de fondo: en una reunión con TI, decir «no lo sé, lo verifico» da **más** confianza que una respuesta inventada. Ellos
van a revisar el código; lo que usted diga hoy lo van a comprobar mañana.

---

## 1. Cuando no sabe la respuesta

- «Buena pregunta. No le quiero dar un dato sin verificar. Lo reviso y se lo envío por escrito el [día].»
- «Eso no lo tengo a la mano. Lo anoto y le respondo a más tardar el [día].»
- «Prefiero no suponer. Déjeme confirmarlo con el código y le escribo.»
- «Ese detalle técnico lo verifico con el equipo de agentes y le envío la respuesta con la fuente.»
- «No lo sé todavía. Es justamente uno de los puntos que quiero definir con ustedes.»

**Plazo sugerido para comprometerse:** dos días hábiles (por ejemplo, «el martes 15 de diciembre»). Si es algo que
requiere un cambio en el sistema, no prometa fecha de arreglo: prometa fecha de **respuesta** con el plan.

> Recuerde: ya no hay ventana cerrada de fin de año (usted decidió el 7-dic-2026 trabajar todo el tiempo). Todo cambio en
> producción sigue la regla: primero en prueba, lectura previa y verificación. Prometa fecha de respuesta, no de arreglo.
>
> <sub>Fuente: CLAUDE.md del proyecto, «RESPUESTAS de Erika» (7-dic-2026), punto b («voy a trabajar todo el tiempo»). Reemplaza la
> ventana del 19-dic al 6-ene que traía `docs/datic/DOCUMENTO_DATIC.md` §10.</sub>

---

## 2. Para remitir al documento

- «Eso está explicado en detalle en el documento de [seguridad / arquitectura / instalación], sección [número]. Se lo
  dejo marcado.»
- «La respuesta completa, con la línea exacta del código, está en el expediente. Si quiere, la revisamos juntos.»
- «Cada afirmación del expediente trae el archivo y la línea de donde sale. Así pueden comprobarla sin depender de mí.»
- «Para no extenderme, le resumo: [respuesta corta]. El detalle está en [documento].»
- «Lo que no se pudo comprobar está marcado como "por verificar". No lo escondimos.»

Mapa rápido de documentos (todos en `docs/datic/`):

| Si preguntan por…                                       | Documento                                       |
| ------------------------------------------------------- | ----------------------------------------------- |
| Un resumen de todo                                      | `RESUMEN_EJECUTIVO.md`                          |
| Piezas, versiones, cómo viaja una petición              | `ARQUITECTURA.md`                               |
| Tablas, campos, funciones                               | `MODELO_DE_DATOS.md`                            |
| Contraseñas, permisos, archivos, auditoría, Ley 1581    | `SEGURIDAD.md`                                  |
| Qué hace cada pantalla y cada rol                       | `FUNCIONALIDADES.md`                            |
| Instalar, migrar, copias, rotar claves, qué se necesita | `INSTALACION_Y_MIGRACION.md`                    |
| Pruebas y GitHub                                        | `CALIDAD_Y_PRUEBAS.md`                          |
| Lo que falta, priorizado (códigos L-01, L-02…)          | `LIMITACIONES_Y_PENDIENTES.md`                  |
| Preguntas típicas de TI (30, numeradas)                 | `PREGUNTAS_FRECUENTES_TI.md`                    |
| Permisos frente a la norma                              | `MATRIZ_PERMISOS_ROLES.md`                      |
| Auditoría completa del 7-dic                            | `AUDITORIA_COMPLETA_7DIC.md`                    |
| Agentes de IA                                           | `REGISTRO_AGENTES.md` y `DOCUMENTO_DATIC.md` §6 |

Todos se comprobaron en la rama `docs/expediente-datic` el 7-dic-2026. Antes del viernes, imprima o tenga abiertos
`RESUMEN_EJECUTIVO.md`, `LIMITACIONES_Y_PENDIENTES.md` y `PREGUNTAS_FRECUENTES_TI.md`.

---

## 3. Para reconocer una debilidad con aplomo

Fórmula: **lo reconozco + qué riesgo tiene + qué estamos haciendo + qué necesito.**

- «Sí, es una debilidad y la tenemos identificada. El riesgo es [X]. Ya está [en corrección / en el plan]. Lo que
  necesito de ustedes es [Y].»
- «Tienen razón. Lo encontramos nosotros mismos al revisar para esta reunión, y por eso se lo cuento antes de que lo
  encuentren ustedes.»
- «Eso no está hecho. Prefiero decírselo claro a darles una afirmación falsa.»
- «Es una decisión que tomé conscientemente por ahora, por [razón]. Se corrige al final, y está escrito.»
- «Es un punto débil del plan gratuito. Por eso la primera decisión que les pido es dónde vive la producción.»
- «Esa observación nos sirve. La anoto como tarea y les envío cómo la vamos a cerrar.»

Ejemplos ya preparados:

| Debilidad                                   | Frase                                                                                                                                                                                                                                                                    |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Fallas S-1 y S-2 (7-dic)                    | «Las encontramos nosotros el 7 de diciembre. Ninguna cuenta activa nació del registro público. Las dos quedaron corregidas ese mismo día, primero en prueba y después en producción. Además cerramos el registro público: hoy las cuentas se crean solo por invitación.» |
| Plan gratuito de Supabase                   | «Es el riesgo principal. Lo mitigamos con copia diaria y copia externa cifrada, pero la solución de fondo es decidir el alojamiento con ustedes.»                                                                                                                        |
| Sin prueba de carga                         | «No se ha hecho. Necesita el servidor definitivo; con él la hacemos antes de conectar el backend.»                                                                                                                                                                       |
| Cobertura no medida                         | «No está medida. Hay pruebas en las tres capas; medir la cobertura es un pendiente concreto.»                                                                                                                                                                            |
| Sin CSP ni cabeceras                        | «Falta. GitHub Pages no permite cabeceras propias; se puede resolver en la página o en el proxy de DATIC.»                                                                                                                                                               |
| Ley 1581 parcial                            | «Hay controles técnicos, pero faltan el aviso, la política aplicada y el canal de reclamos. Para eso pido la revisión de DATIC.»                                                                                                                         |
| Sin aprobación humana obligatoria en GitHub | «Lo decidimos así mientras trabajan los agentes. Cada cambio lo valida otro agente; al final se exige aprobación humana.»                                                                                                                                                |
| Backend sin terminar                        | «La app ya está conectada a su servidor propio y se enciende por grupos, uno por día hábil, con vuelta atrás. Hoy pasan por él las lecturas; si falla, la app vuelve sola a la base.»                                                                                                                                                           |
| «Aprobar y suscribir» en Control Interno    | «Ya decidí cambiarlo a "Registrar la suscripción". Control Interno no aprueba ni refrenda; la corrección está pendiente.»                                                                                                                                                |
| Restaurar en otro servidor no probado       | «Restaurar sí se probó, en el mismo proyecto. En otro servidor hay un ensayo automático en GitHub Actions, con datos ficticios: borra el servidor, lo recupera en otro vacío y pasa 13 de 13 comprobaciones. Falta hacerlo en un servidor real y acordar el tiempo con DATIC.» |

<sub>Fuentes de la tabla: `docs/datic/SEGURIDAD.md` §1.6, §4.3, §7.6, §10; CLAUDE.md, «HALLAZGOS DE SEGURIDAD (7-dic-2026)»
(sin abuso); `docs/datic/ARQUITECTURA.md` §6; `docs/datic/CALIDAD_Y_PRUEBAS.md` §4 y §5.2;
`docs/datic/DOCUMENTO_DATIC.md` §8.2 (AD-4); `docs/datic/FUNCIONALIDADES.md` §8; `docs/datic/INSTALACION_Y_MIGRACION.md`
§5.</sub>

---

## 4. Para manejar la conversación

- **Si la pregunta es muy técnica:** «Le respondo lo general y el detalle se lo envío por escrito, para no darle una
  respuesta a medias.»
- **Si la interrumpen con muchas preguntas:** «Anoto todas para no dejar ninguna. Si me permiten, termino la demostración
  y las respondemos al final.»
- **Si hay una crítica fuerte:** «Entiendo la preocupación. Precisamente por eso traigo todo documentado, para que ustedes
  decidan con información completa.»
- **Si le piden un compromiso que no le corresponde:** «Eso lo tengo que consultar con [mi jefe / el Despacho]. Les
  confirmo el [día].»
- **Si le preguntan por la IA con desconfianza:** «La IA escribió el código bajo reglas, pero las decisiones las tomo yo,
  y todo se puede revisar y repetir.»
- **Para cerrar un tema:** «¿Le queda claro ese punto, o prefiere que se lo amplíe por escrito?»
- **Para cerrar la reunión:** «Resumo lo que me llevo: [decisiones]. Les envío el acta y las respuestas pendientes el
  [día]. ¿Quién sería mi contacto técnico en DATIC?»

---

## 5. Lo que NO conviene decir

- «Es 100 % seguro» o «no tiene fallas». Diga: «tiene los controles que están en el documento, y las fallas conocidas
  están escritas con su plan».
- «Funciona sin internet». Sin conexión no carga datos.
- «La IA lo hizo todo sola». Diga: «con agentes de IA bajo mis reglas y mi aprobación».
- Cifras que no estén en `CHULETA.md` o en el expediente.
- Contraseñas, claves, códigos o correos de cuentas, ni siquiera de la demo.

<sub>Fuentes: `docs/datic/demo/GUION_DEMO_DATIC.md`, «Lo que la demo NO debe decir»; CLAUDE.md, «Seguridad: prohibido sin
excepción».</sub>
