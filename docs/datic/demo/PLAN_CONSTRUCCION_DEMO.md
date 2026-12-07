# Plan de construcción de la demo para DATIC (fase 2)

**Validado por otro agente el 5-dic-2026** (informes `validacion-pr88.md` y `validacion-pr88-ronda2.md`, en `pruebas-ramas/informes/`, fuera del repositorio); correcciones de ambas rondas aplicadas.

La fase 1 dejó el guion verificado (`GUION_DEMO_DATIC.md`) y la matriz de permisos de Planes
(`MATRIZ_PERMISOS_PLANES.md`). Este documento dice cómo se construye la demo con voz en la fase 2, qué falta y qué
riesgos tiene. **No se construyó nada todavía.**

## 1. Qué hay de la demo aprobada (3.3) y qué se perdió

Revisado el 5-dic-2026:

| Pieza | Estado | Dónde |
|---|---|---|
| Demo aprobada (HTML construido, un solo archivo de unos 9,7 MB) | **Existe** | `Proyecto-codigo-actual/presentaciones/Demo_guiada_Control_de_Entes_3.0.html` (20-nov) y copias en `Escritorio/Demostracion/Presentacion Control de Entes/` |
| Guion 3.2/3.3 (`window.TG_GUION`) | **Existe, dentro del HTML** | líneas 506-731 del HTML de `presentaciones/` |
| Motor (`MOTOR de la demostración guiada`) | **Existe, dentro del HTML** | líneas 733-1316 del mismo HTML |
| Fuentes sueltas de `demo3` (guion.js, motor.js, capas.html, extra.css, armar.mjs, construir.mjs, guion-video.js, Loopback.cs, capturar-audio.ps1, armar-con-voz.ps1) | **No se encontraron** | Se buscaron en `%TEMP%\claude\*\*\scratchpad\` (hasta 5 niveles) y en el Escritorio: no existen. El scratchpad de esa sesión se borró |
| Demo de Planes y app de práctica por roles | Existen | `Escritorio/Demostracion/Demo Planes de mejoramiento.html`, `App de prueba - todos los roles.html`, `Guia de practica por roles.txt` |
| Archivos ficticios para subir | Existen | `Escritorio/Demostracion/Archivos de prueba/` (Excel de control, plan CGSC, plantilla de oficio, soporte PDF de ejemplo) |
| Video con voz de la postulación | Existe | `Escritorio/Demostracion/…` (MP4 del 24-nov, según la memoria `demo-guiada`) |

Conclusión: el motor **se puede recuperar** extrayendo los dos bloques `<script>` del HTML aprobado. Las capas
(`capas.html`) y los estilos (`extra.css`) también están dentro del mismo HTML (por verificar sus líneas al extraer).

Funciones del motor que ya usa el guion 3.3 y sirven para el de DATIC (vistas en el HTML, líneas 733-1316):
`revelar`, `rotulo`, `contar`, `marca`, `cursor`, `clic`, `navegar`, `ir`, `escribir`, `elegir`, `campo`, `hud`,
`abrirPlan`, `volverPlanes`, `cerrarVentana`, `recorrer`, `whatsapp`, `item`, `mostrar`, `limpiarCapas`, `autora`,
`entrar`, `espera`, `soltar`, `detener`. El cambio de perfil (`entrar`, línea 1116-1131) sale con «Salir» y entra con
la cuenta ficticia **sin recargar**, así los datos en memoria que deja un perfil los ve el siguiente (el botón
existe: `frontend/src/features/navegacion/Marco.tsx:191-193`). La voz ya prefiere «Gonzalo» (línea 1207).

## 2. Pasos de la fase 2

1. **Rescatar el motor al repositorio** (regla NADA SE PIERDE): extraer guion, motor, capas y estilos del HTML aprobado
   a `docs/datic/demo/fuente/` (`motor.js`, `capas.html`, `extra.css`) y escribir `guion-datic.js` a partir de
   `GUION_DEMO_DATIC.md`. Commit y push en cuanto se extraigan, antes de cambiar nada.
2. **Construir la 3.0 en variante demo en un solo archivo** (método de la memoria `demo-guiada`): Vite con
   `inlineDynamicImports`, sin PWA, variante `demo` (la variante por defecto, `frontend/src/config/entorno.test.ts:9`).
   Cuidado conocido: el JavaScript de SheetJS contiene el texto `</head>`; los estilos y el motor se insertan después
   de `</title>`, no buscando `</head>`. **Este build no se corre en el portátil**: se hace en GitHub Actions o una sola
   vez con el portátil en reposo (límite de temperatura).
3. **Inyectar** guion y motor con un script `armar.mjs` nuevo (en `docs/datic/demo/fuente/`), que produce
   `Demo_DATIC_Control_de_Entes_3.0.html` fuera del repositorio (en `presentaciones/` y en el Escritorio): el HTML
   construido no se sube (pesa unos 10 MB y es derivado).
4. **Voz**: Microsoft Gonzalo Online (Natural), acento colombiano, en **Edge con internet** (elegida por Erika el
   23-nov). Sincronización **frase a frase**: cada frase del guion dispara su acción y la siguiente no empieza hasta que
   la voz termina (comportamiento del motor actual, líneas 1231-1270 del HTML). Frases de 18 palabras o menos.
5. **Medir la duración real**: dos pasadas completas en Edge registrando la hora de inicio de cada frase (agregar al
   motor un registro en consola o en `sessionStorage`), y una tabla capítulo por capítulo contra la estimada del guion.
   Meta: 12 a 15 minutos. Si pasa de 15:00, recortar primero el capítulo 3.
6. **Pasada técnica por perfil** antes de la voz: con `window.TG_SILENCIO` (modo sin voz que ya tiene el motor, línea
   1231) comprobar que cada selector del guion existe y que cada clic hace lo esperado. Anotar cualquier diferencia
   en el guion **antes** de grabar.
7. **Validación por otro agente** (regla 4 de NO ALUCINAR): un agente distinto repite la pasada técnica, revisa las
   citas del guion y la matriz, y busca frases que la app no respalde.
8. **Aprobación de Erika** viendo la demo completa en su equipo. Si pide video: se graba con su método del 24-nov
   (captura de audio del sistema y PowerPoint), cuyos scripts **se perdieron** y habría que rehacer (por verificar si
   ella los guardó en otro lugar).

## 3. Lo que falta (capturas, diapositivas y semillas ficticias)

| # | Falta | Para qué paso del guion | Nota |
|---|---|---|---|
| F1 | Diapositivas «Antes» y «Ahora» | 1.3 a 1.7 | Texto exacto según la memoria `proceso-antes-excel`; no atribuir el Excel a la Privada |
| F2 | Diapositiva de seguridad (código de administrador, permisos en la base) | 5.2, 5.4 | Confirmar el número de tablas con RLS antes de decirlo (26 o 27) |
| F3 | Diapositivas de «Lo que no se ve» | 6.1 a 6.9 | Deben coincidir con el documento para DATIC (programas, agentes); por verificar al construir |
| F4 | Un avance de la Secretaría de Salud Pública que se reporte y se revise en vivo | 4.3.1 y 4.3.2 | En la semilla el avance pendiente es de otra dependencia (`frontend/src/datos/demo/planes-semilla.ts:150-167`); el guion usa el que reporta el enlace en vivo. Resuelto por código (ronda 2): la acción «Implementar lista de chequeo…» de Salud tiene 60 % validado y ningún avance pendiente (`planes-semilla.ts:128-141`), así que admite uno nuevo; falta verlo en la app |
| F5 | Soporte PDF al reportar avance o cerrar con ORFEO | 3.2.6 y 4.3.1 | **Resuelto** (leído en el código): para reportar avance basta el PDF **o** el radicado ORFEO (`frontend/src/dominio/planes.ts:688`), así que en 4.3.1 se puede escribir el radicado ficticio sin elegir archivo. Para cerrar un requerimiento (3.2.6) la pantalla sí exige el PDF (`frontend/src/features/requerimientos/PantallaCarga.tsx:69`): ahí el guion solo marca el campo con el halo, como en la 3.3 |
| F6 | Nombre del ente «Personería» en la semilla | 1.2 y pantallas de requerimientos | La semilla dice «Personería Municipal Santiago de Cali» (`frontend/src/datos/demo/catalogos-semilla.ts:41-43`); la denominación correcta es Personería Distrital. Cambiar la semilla toca pruebas de paridad: **decisión de Erika** |
| F7 | Vigencias del histórico de la demo | 3.4.1 | El selector ofrece 2024, 2025 y 2026 (`frontend/src/features/historico/PantallaHistorico.tsx:82-89`); cuántos registros trae cada vigencia en `datos/demo/historico.json`: por verificar |
| F8 | Datos ficticios para las ventanas (radicado de entrada y de salida, asunto, causa raíz, observación de devolución, puntaje) | 3.2, 4.1, 4.2, 4.3 | Usar los de la demo 3.3 (radicados ficticios con prefijo de ejemplo) y la observación «Falta precisar la meta y el indicador»; ningún dato real |
| F9 | Pantalla final y crédito con el texto nuevo | 7.2 | El crédito de la 3.3 era más corto; el de DATIC es el completo pedido por Erika |

## 4. Riesgos

| Riesgo | Qué pasa | Cómo se controla |
|---|---|---|
| R1 · Selectores cambiados | La 3.0 cambió desde el 20-nov (formulación, DACI, ids): un `marca` o `clic` no encuentra el elemento y la escena queda vacía | Pasada técnica sin voz (paso 6) y validador aparte (paso 7). El guion de DATIC ya usa textos verificados en el código del 5-dic |
| R2 · Mostrar lo que la app no hace o lo hace distinto | DATIC lo detecta y la demo pierde confianza | Cada frase tiene su cita; los hallazgos H1, H3 y H8 de la matriz están en «Lo que la demo NO debe decir» |
| R3 · Voz no disponible | Sin internet, o fuera de Edge, no está Gonzalo y entra una voz antigua | Llevar el video MP4 de respaldo, o al menos probar la voz en el equipo y la red de la cita el mismo día |
| R4 · Recargar la página a mitad de camino | Se pierden los datos en memoria que dejó cada perfil | El motor cambia de perfil sin recargar; en la cita no recargar. Botón para reiniciar desde un capítulo (por construir) |
| R5 · Duración | Más de 15 minutos | Medición real (paso 5); recortar primero 3.3 a 3.7 |
| R6 · Temperatura del portátil | El build completo calienta el equipo | Build en GitHub Actions o una sola vez; nada de pruebas pesadas en paralelo |
| R7 · Preguntas de DATIC sobre los hallazgos H1 a H12 | Erika no tiene la respuesta a mano | Llevar `MATRIZ_PERMISOS_PLANES.md` impresa y decidir antes de la cita qué se corrige y qué se explica |
| R8 · Datos visibles que parezcan reales | Un correo o un nombre ficticio confundido con uno real | Las cuentas de la demo tienen nombres genéricos por perfil (`frontend/src/datos/demo/index.ts:50-95`); no mostrar en subtítulos ni diapositivas ninguna dirección de correo |
| R9 · Copia diaria | Decir «diaria» cuando la pantalla dice «cada domingo» | La copia diaria corre en producción desde el 5-dic-2026; el texto nuevo («Todos los días a las 11:00 p. m.», `frontend/src/features/configuracion/PantallaConfiguracion.tsx:411`) está en `docs/copia-diaria-textos` (PR #99). No decir «diaria» en la voz mientras ese cambio no esté unido y publicado |
| R10 · No hay un workflow para construir la demo | El paso 2 propone construir en GitHub Actions, pero en `.github/workflows/` no existe uno para la demo (están `backend.yml`, `copia-externa.yml`, `frontend.yml`, `mantener-activo.yml`, `pruebas.yml`, `publicar.yml`) | Crearlo es un cambio en `.github/` con su propio PR, validación de otro agente y pruebas en verde; o construir una sola vez en el portátil en reposo |
| R11 · Clic en «Probar chat» o en el envío por WhatsApp | Abre `wa.me` con números de la semilla del directorio (`frontend/src/datos/demo/directorio-semilla.ts`; `frontend/src/features/directorio/PantallaDirectorio.tsx:283-285`), que podrían ser reales: se escribiría a una persona | El guion **nunca** hace clic ahí: solo halo. La pasada técnica lo comprueba. Si se quiere mostrar el mensaje, usar la capa del celular simulado del motor (`whatsapp`), como en la 3.3 |
| R12 · Equipo, navegador o proyector de la cita distintos | Sin Edge o sin internet no hay voz Gonzalo; si el proyector cambia la resolución, los halos y la posición de los elementos pueden quedar corridos | Plan B: (a) llevar el portátil de Erika con Edge y probar voz e internet en la sala antes de empezar; (b) llevar el MP4 grabado (si se hace) y el HTML en memoria USB; (c) ensayar una vez en 1366×768 y en 1920×1080; (d) si todo falla, Erika guía en vivo con la «Guía de práctica por roles» |
| R13 · Pantallas no probadas en la variante demo | `/cuentas` (pasos 2.1 y 3.9.1), Mi cuenta (5.3) y el Seguimiento del DACI (4.3.3, se muestra solo con `d.v31`, `PantallaPlanes.tsx:1620-1626`; la demo lo declara en `frontend/src/datos/demo/index.ts:651`) no se han visto funcionando en la variante demo | Incluirlas en la pasada técnica sin voz (paso 6) antes de grabar; si alguna falla, quitar ese paso del guion y anotarlo |
| R14 · Correos de las cuentas ficticias en pantalla | Al cambiar de perfil el motor escribe el correo de la cuenta en el campo de ingreso (H12 de la matriz) | Decisión de Erika antes de construir: cortina durante el cambio de perfil, o cuentas de la demo con otro dominio |

## 5. Qué se pide comprobar en la app (no se hizo en la fase 1 por el límite del portátil)

1. Que el perfil Despacho ve «Ver análisis de causa» en un hallazgo de plan en formulación (fila 6 de la matriz).
2. Qué hallazgos salen en «Exportar formato» cuando lo usa la dependencia (fila 23).
3. Que el enlace de Salud puede reportar avance en una acción de «Auditoría de cumplimiento…» de la semilla (F4).
4. Que al aprobar el plan de la semilla después de validar los dos hallazgos no aparece ningún bloqueo (4.2.7).
5. La duración real de la demo completa (paso 5).
