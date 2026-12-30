# Validación del PR #287 · Solicitud a DATIC de consulta de solo lectura a ORFEO

**Veredicto: VALIDADO CON CORRECCIONES.** Validador distinto del autor (30-dic-2026). Documento:
`docs/datic/SOLICITUD_CONSULTA_ORFEO.md`; original en el commit `281809a`, correcciones en `445dbe9`. No se tocó Supabase,
Render, producción ni ORFEO. Las líneas «original» son las de `281809a`.

## Hallazgos corregidos

| # | Qué estaba mal o faltaba | Fuente | Corrección |
|---|---|---|---|
| 1 | «Cada requerimiento entra a ORFEO con un número de radicado de entrada» (original:9). Hay casos sin número, y el requerimiento creado a mano no tiene dónde registrarlo | `supabase/functions/avisos-requerimientos/reglas.js:336-342`; `backend/src/control_entes/modules/requerimientos/api/rutas.py:111-117` | «Los que llegan por ORFEO…»; los que no tienen número registrado no se consultan |
| 2 | No distinguía el radicado de ORFEO del radicado del ente, que la app también llama «radicado de entrada» | `supabase/61_formatos_radicado.sql:2-8`; `supabase/12_operativo_desde_historico.sql:55, 65` | Se precisa «el de ORFEO» |
| 3 | No pedía todas las respuestas cuando una entrada está en varias dependencias | `supabase/12_operativo_desde_historico.sql:9, 65` (la clave incluye el organismo) | Se piden todas, con la dependencia que respondió; se agrega ese dato a la vista y a «Sin datos personales» |
| 4 | Presentaba como existente una integración que no está construida («muestra en la aplicación…», original:23) | La entrada de cierre solo recibe lo que escribe una persona: `backend/.../requerimientos/api/rutas.py:67-72` | Se dice que aún no está construida y se usa el futuro |
| 5 | No decía dónde está el servidor: está fuera de la red de la Alcaldía, algo decisivo para DATIC | `docs/datic/ARQUITECTURA.md:36-40` | Se indica Render, Virginia (EE. UU.), y que el resultado se guarda en Supabase us-east-1 |
| 6 | Ofrecía limitar por direcciones de red sin advertir que las de salida de Render son compartidas | https://render.com/docs/outbound-ip-addresses (leída el 30-dic-2026: «shared across all services in the same region»; las exclusivas se contratan aparte) | Se advierte; la restricción por IP no reemplaza la credencial. Precio de la dirección exclusiva: por verificar |
| 7 | «Hoy son alrededor de 200» (original:21) | `docs/backend/SCRIPT_68.md:84` (170 requerimientos en producción el 29-dic-2026) | «En diciembre de 2026 son menos de 200» |
| 8 | No nombraba la protección de datos (Ley 1581), que revisa solo DATIC | Instrucciones del proyecto | Se agrega en el punto 6.3; no se menciona Jurídica ni Planeación |
| 9 | «Super administradora»: el rol de la app es «Super administrador» | Instrucciones del proyecto y manuales | Corregido |

## Comprobado sin cambios

- No pide guardar usuarios ni contraseñas de personas: exige una credencial técnica propia (§4).
- Sin datos reales: ni nombres de personas, ni radicados reales, ni correos.
- Sin «CLAUDE.md», números de PR ni bitácora en el documento.
- `prettier --check docs/datic/SOLICITUD_CONSULTA_ORFEO.md` (versión 3.10.3): «All matched files use Prettier code style!».
  `formato:revisar` del repositorio solo revisa `src/` (`package.json:17`).

## Por verificar (no lo resuelve el documento)

- Si ORFEO de Cali ofrece servicio web o vista, y si es alcanzable desde Internet: lo responde DATIC.
- Cuántos de los requerimientos abiertos hoy tienen número de ORFEO (no se consultó la base).
- Al construir la integración: los requerimientos creados a mano necesitarán un campo para el radicado de ORFEO.
