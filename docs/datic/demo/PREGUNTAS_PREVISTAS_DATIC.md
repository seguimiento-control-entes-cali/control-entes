# Preguntas y respuestas para DATIC (para que Erika las diga)

**Fuente en el repositorio:** copia de `docs/datic/demo/PREGUNTAS_PREVISTAS_DATIC.md` de la rama `feat/demo-datic-construccion` (1dcca19, 9-dic-2026); en el escritorio es «Preguntas y respuestas para DATIC.md». La rama `docs/expediente-al-dia-9dic` solo cambió la pregunta 3 (×10 y ×100).

**Estado: sin validar** (8-dic-2026, noche). Base: las 13 respuestas que redactó el coordinador a partir de la revisión del
público (`REVISION_PUBLICO_DEMO.md` §2, PR #155). El constructor verificó cada dato contra su fuente y corrigió lo que no
coincidía (se dice en cada caso). Lo que va entre comillas es lo que Erika dice; la **fuente** va debajo y no se lee.
«CLAUDE.md» es el archivo de instrucciones del proyecto (`Proyecto-codigo-actual/CLAUDE.md`), con la línea leída hoy.
Rutas `docs/…` relativas a la raíz del repositorio.

---

**1. ¿Lo que vimos estaba conectado a la base de datos real?**

«No. La demostración usa datos de ejemplo, en memoria y sin conexión. Las reglas que vieron, como el bloqueo para
suscribir un plan sin todo validado, son las mismas que en la aplicación real aplica la base de datos: el mensaje es el
mismo texto.»

> Fuente: `frontend/src/datos/demo/index.ts:1` («sin red y sin Supabase»); `frontend/src/dominio/planes-oficio.ts:84-86` y
> `supabase/40_suscribir_y_autovalidacion.sql:421` (texto idéntico).

**2. ¿Dónde están los datos? ¿Salen del país?**

«Hoy están en Supabase, en Estados Unidos, en la región East US, en un plan gratuito. Dónde deben vivir es la primera
decisión que les pedimos: Supabase de pago o la infraestructura de la Alcaldía.»

> Fuente: `docs/datic/GOBIERNO_Y_OPERACION.md:273` (§10; la región la toma del CLAUDE.md, «Estado verificado»; la
> evidencia del panel figura ahí como **por verificar**); `docs/datic/RESUMEN_EJECUTIVO.md:60-64` (opciones A, B1 y B2:
> la infraestructura de la Alcaldía son B1, Supabase en un servidor propio, y B2, base y backend propios).

**3. La prueba de 240 usuarios, ¿fue contra producción?**

«No: contra la base de prueba, que está en el mismo plan que producción. Con los datos de hoy aguantó 240 personas a la vez
respondiendo en menos de un segundo. Hoy la usan unas 80 personas; la meta fue el triple. Con diez veces más datos también
cumple. Con cien veces más datos, la lista completa del histórico todavía pasa de dos segundos; pidiendo solo un año, cumple.»

> Fuente: CLAUDE.md:381 (meta 240 = 3 × 80) y :384 («control-entes-prueba (plan gratuito Nano igual a producción)»);
> corrida 48166960293 de GitHub Actions (240 usuarios, p95 ≤ 0,26 s, 0 errores en 21.286), verificada por el coordinador.
> ×10 y ×100 (agregado por el agente del expediente, 9-dic-2026): `docs/backend/PRUEBA_CARGA_B44.md:301` (×10, corrida
> 48195219361: p95 peor 0,546 s, 0 errores 5xx) y `:302`, `:311-314` (×100 del 8-dic, corrida 48196552958: p95 de 6,5 a 10,2 s,
> 1667 de 14 760 respuestas 5xx). ×100 repetido el 18-dic-2026 (§8.2c y §8.2d): 0 respuestas 5xx; histórico completo p95 2,067 y
> 2,758 s (corridas 50274524130 y 50283925242); por vigencia 0,599 y 0,681 s (50346883174 y 50354697298).

**4. ¿Por qué 240 usuarios respondieron más rápido que 80?**

«Las pruebas corrieron en máquinas compartidas de GitHub, cuya velocidad cambia de una corrida a otra. Lo que importa es
la meta: todas las corridas que cumplieron respondieron en menos de 2 segundos. Una de 150 usuarios no cumplió; la
repetimos dos veces y en las dos cumplió. Proponemos repetir la prueba en el servidor definitivo, con ustedes.»

> Fuente: corridas 48163855876 (80, p95 ≤ 1,07 s), 48168539343 y 48169931808 (150, p95 ≤ 1,0 s), 48166960293 (240) y
> 48165457173 (150, no cumplió), verificadas por el coordinador. **Por verificar**: que la variación de velocidad de las
> máquinas de GitHub sea la causa (es la explicación del coordinador; no está medida en el repositorio). Que la corrida
> atípica se repitió dos veces: las dos de 150 que cumplieron (corrección del constructor: se dice «repetimos», no se
> afirma la causa).

**5. ¿Quién mantiene esto si usted no está?**

«Todo está en un repositorio: el código, las pruebas, los scripts numerados de la base y cinco manuales. Aun así, hoy
depende de una persona, y ese riesgo está escrito. Por eso les pedimos un responsable técnico de DATIC.»

> Fuente: `docs/manuales/` (5 manuales: instalación y puesta en marcha; manejo y administración; módulos; técnico de
> construcción; planes de mejoramiento); `docs/datic/GOBIERNO_Y_OPERACION.md:56` (riesgo R-8, una sola persona);
> `docs/datic/PRESENTACION_DATIC.md:144`.

**6. ¿La inteligencia artificial tuvo acceso a datos reales?**

«El código se construyó y se probó con datos ficticios. En producción solo se ejecutaron scripts ya validados, primero en
prueba, y consultas de verificación, siempre con mi autorización. Las contraseñas y las claves las escribí yo.»

> Fuente: CLAUDE.md:498 y siguientes (regla de Supabase del 4-dic-2026); CLAUDE.md:77, :95, :278 (los secretos y la
> contraseña de `ce_app` los crea Erika; Claude no escribe secretos). Precisión del constructor: en una revisión de
> seguridad se leyeron cuentas (correos y roles) para confirmar que nadie abusó del registro abierto (CLAUDE.md:248). Si
> preguntan en detalle, decirlo.

**7. ¿Quién paga el servidor de preproducción (Render)?**

«Lo pago yo, unos 7 dólares al mes por servidor, mientras DATIC decide dónde se instala. Hay dos: uno de ensayos, con la
base de prueba y datos ficticios, y el real, `control-entes-backend`, con la base de los usuarios. La aplicación ya está
conectada al real: hoy pasan por él directorio, histórico, auditoría, actividad, cruces, catálogos y requerimientos,
para leer y para guardar; planes y sistema y cuentas siguen directo a la base y se encienden uno por día hábil. Si el servidor falla, la
aplicación vuelve sola a la base y se sigue trabajando.»

> Fuente: CLAUDE.md:601 (plan Starter, 7 USD/mes, tarjeta de Erika); `docs/backend/GUIA_CONEXION_PASO_A_PASO.md:95`
> (servicio Starter nuevo para la base real), `:101-103` y `:365` (pasar el de ensayos a gratuito: por hacer), `:344`
> (tabla de grupos); `configuracion.json:5` (`backendUrl`); GET
> `https://control-entes-backend.onrender.com/api/v1/interruptor` el 28-dic-2026, 8:06 p. m. →
> `{"grupos":{"lectura":"completo","requerimientos":"completo"}}`;
> `frontend/src/datos/api/interruptor.ts:4-5, 29-34` y `frontend/src/datos/api/combinar.ts:1-9` (vuelta sola a Supabase).

**8. ¿Qué impide que alguien se salte las reglas de `main`?**

«Hay cuatro comprobaciones automáticas obligatorias para unir cambios. Hoy un administrador todavía puede saltarlas y no se
exige revisión humana; lo dejamos así mientras trabajan los agentes y lo cerramos al final.»

> Fuente: `docs/datic/CALIDAD_Y_PRUEBAS.md:170-177` (pruebas, frontend UTC, frontend America/Bogota y backend-puerta;
> confirmar la regla con cuenta administradora: **por verificar**); CLAUDE.md:107, :118 (hallazgo F-2).

**9. ¿Hay copias? ¿Probaron restaurar?**

«Hay una copia completa diaria y se guardan las últimas catorce, más una copia externa semanal y cifrada. Restaurar ya lo
probamos en el proyecto de prueba, con las huellas de los datos iguales antes y después. En otro servidor, fuera de
Supabase, hay un ensayo automático en GitHub Actions: con datos ficticios hace la copia, borra el servidor y lo recupera en
otro vacío, con datos, archivos, ingreso de los cinco roles y auditoría íntegra; pasa las 13 comprobaciones en unos 13
segundos de máquina. Falta repetirlo en un servidor real y acordar con DATIC el tiempo de recuperación.»

> Fuente: CLAUDE.md:63-67 (14 copias; externa semanal); `docs/datic/GOBIERNO_Y_OPERACION.md:28` (copia externa cifrada,
> 90 días); CLAUDE.md:766-774 (restauración en prueba, 7-nov-2026); `docs/backend/ENSAYO_RECUPERACION.md` §3 y §5 (ensayo
> en otro servidor dentro de GitHub Actions: 13 de 13, 12-13 s de máquina; no es el RTO); `.github/workflows/ensayo-recuperacion.yml`.

**10. ¿Está integrada con ORFEO?**

«No. ORFEO tramita y Control de Entes vigila los plazos. Los datos llegan con un Excel que se alimenta desde ORFEO y se
puede cargar cada semana. Una integración directa sería un trabajo futuro con DATIC.»

> Fuente: `frontend/src/features/configuracion/PantallaConfiguracion.tsx:305` («Cargar Excel de control»); frases 1.8 y
> 1.9 del guion. La integración futura es una propuesta: no hay documento que la planee (**por verificar** si se quiere
> citar uno).

**11. ¿Cuántas decisiones nos piden?**

«Once en total; hoy les traigo las cuatro urgentes. La primera: dónde vive la producción.»

> Fuente: `docs/datic/PRESENTACION_DATIC.md:134-136`.

**12. De los hallazgos del auditor, ¿cuántos siguen abiertos?**

«De la segunda auditoría, dieciséis hallazgos: ocho están cerrados y validados, uno cerrado en la parte de base de datos y
siete abiertos; cinco de esos siete son para la etapa de conexión. El estado de la primera ronda se lo envío por escrito.»

> Fuente (conteo del constructor): `docs/backend/AUDITORIA_DATIC_BLOQUE_C.md`, tabla del §3 (AD-27 a AD-42) y §4
> (`:136-139`): cerrados y validados AD-27, AD-28, AD-31, AD-32, AD-35, AD-37, AD-38 y AD-41; AD-29 cerrado en la parte de
> base de datos (CLAUDE.md:411); abiertos AD-30, AD-33, AD-34, AD-36, AD-39, AD-40 y AD-42 (AD-33, 34, 36, 39 y 40 «quedan
> para el bloque E»). Primera ronda (AD-1 a AD-26): cerrados al menos AD-1, AD-2 y AD-3 en código, AD-6 (copia diaria),
> AD-8 y AD-11 (CLAUDE.md:107); abiertos AD-9, AD-12, AD-20 y AD-21; parciales AD-7, AD-16 y AD-26; el resto **por
> verificar** (no hay un estado al día de cada uno).

**13. ¿Y la Ley 1581 de protección de datos?**

«Decidimos que el celular completo solo lo vean quienes envían las notificaciones, y los demás, los últimos dígitos. La
auditoría nueva ya no guarda el celular completo, y el cifrado del celular está en validación. El aviso de tratamiento de
datos lo alineamos con la política de la Alcaldía, y lo revisa DATIC.»

> Fuente: CLAUDE.md:120-124 (regla del celular por rol y cifrado con el script 42); rama `feat/script-42-cifrado-celular`
> (último commit 34271bd: «validación 42…»); CLAUDE.md:128 (script 41 ejecutado: la auditoría deja de guardar el celular en
> claro); `docs/datic/GOBIERNO_Y_OPERACION.md:55` (R-7, aviso de privacidad por revisar); `docs/datic/RESUMEN_EJECUTIVO.md:62`
> (revisión de DATIC). Precisión: el celular por rol en el servidor está en el backend (B-38); en la 3.0 que
> usan hoy, **por verificar** cómo se muestra a cada rol antes de afirmarlo.

**14. La 5.4 dice «identidad verificada»: ¿el backend de Render ya verifica el token?** (revisión de tres miradas, 9-dic-2026, D5)

«Está construido y probado: el backend valida la firma del token con las claves públicas del proyecto (modos `jwks`). En la
preproducción de Render está en modo `apagado`, que rechaza todo token, hasta confirmar el emisor y la audiencia; por eso en
la lámina aparece en la columna “Mañana”.»

> Fuente: `backend/src/control_entes/core/auth_config.py:6` (por defecto `apagado`, rechaza todo token) y `:22` (modos
> `apagado`, `jwks`, `jwks_con_respaldo`); CLAUDE.md, «CE_AUTH_MODO apagado» en el servicio de Render.

**15. ¿La prueba de 240 usuarios corrió contra Render?** (D6)

«La de la lámina, no: ahí el backend corrió en el equipo de GitHub Actions contra la base de prueba en la nube (Supabase,
mismo plan que producción). Después se repitió contra el servidor de prueba en Render, con datos ficticios: 240 usuarios
cumplen con el volumen de hoy. Con el de dentro de 5 años no cumplen si cada vez se baja la lista completa del histórico, y
cumplen si no se vuelve a bajar lo que no cambió, que es como la pedirá la 3.0 cuando lea del backend.»

> Fuente: `docs/backend/PRUEBA_CARGA_B44.md` §8.1 (backend en el runner de GitHub) y §12.1 (servidor de Render).
