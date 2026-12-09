# Revisión independiente de la demo DATIC (pasada final con voz)

Revisor: agente independiente con dos sombreros (ingeniero senior de DATIC que recibe aplicaciones y jefe de la
Oficina de la Secretaría Privada). Fecha: 8-dic-2026. Solo lectura: no se modificó ningún archivo del repositorio ni de la demo.

Material revisado:
- Las 71 capturas de `pasada_final\` (000_portada, 001 a 068 y 999_final), una por una.
- `frases_con_tiempos.txt` y `registro.txt` (68 frases, 0 errores, última frase a las 9:06).
- Rama `origin/feat/demo-datic-construccion` (b49caff): `docs/datic/demo/fuente/guion-datic.js`, `GUION_DEMO_DATIC_FINAL.md`,
  `FUENTES_NORMATIVAS_DEMO.md`, `MATRIZ_PERMISOS_PLANES.md`, `PREGUNTAS_PREVISTAS_DATIC.md`.
- `origin/main` (ccf4d49) para comprobar cifras y reglas.

## Veredicto

**CON CORRECCIONES.** La demo es sólida, sin «tiempo real», sin citar el DL 403/2020 ni la REG-ORG-0066, con el crédito
exacto y casi todas las cifras verificadas contra el repositorio. Pero hay dos puntos que un ingeniero de DATIC o el jefe
verían de inmediato: (1) Control Interno aparece pulsando y abriendo «Aprobar y suscribir» justo después de que la voz dice
que Control Interno no aprueba, y (2) la comparación «antes 15,8 s / después 0,55 s» atribuye toda la mejora al script 49,
cuando entre las dos corridas también cambiaron los procesos del servidor y sus conexiones, además de RS-1. Corrigiendo
los hallazgos altos y medios, queda lista para mostrar.

## Hallazgos

| # | Gravedad | Captura / frase | Qué está mal | Corrección exacta propuesta | Fuente (leída en esta revisión) |
|---|---|---|---|---|---|
| 1 | ALTA | 034 (3.5), 035 (3.6), 037 (3.8), 038 (3.9) | La voz de la 3.1 dice «Control Interno hace el seguimiento, sin aprobar ni refrendar». Un minuto después Control Interno pulsa el botón «Aprobar y suscribir», abre la ventana «Aprobar y suscribir el plan», con los textos «Antes de aprobar» y «no impide aprobar». En la 3.8 la voz dice «listo para que el alcalde lo firme» mientras se ve a Control Interno con el botón «Aprobar y suscribir» activo. El rótulo de la 3.9 lo refuerza: «Control Interno veía: Aprobar y suscribir · Editar plan · Eliminar». El rótulo «Este botón pasa a llamarse “Registrar la suscripción”» ayuda, pero no quita la contradicción visible. | Lo mejor: construir la demo con el script 43 / texto «Registrar la suscripción» ya en la 3.0. Si no alcanza: (a) 3.5: «Control Interno la recibe. ¿Y si se intentara registrar la suscripción del plan sin revisar todo?»; (b) 3.8: «Ahora sí: todo validado. El alcalde firma el plan, y Control Interno solo registra esa suscripción en la app.»; (c) rótulo 3.9: «El Despacho solo ve “Exportar formato”: no edita ni registra nada»; (d) mantener el rótulo de la 3.5 también en la 3.6 y la 3.8. | Voz 3.1: frases_con_tiempos.txt; botón: `FUENTES_NORMATIVAS_DEMO.md` («Riesgo visible»), `PantallaPlanes.tsx:1564`; rótulo 3.9: `guion-datic.js:319`; quién suscribe: `MATRIZ_PERMISOS_PLANES.md` fila 10 (A y C) |
| 2 | ALTA | 054 (5.7b) | La barra «Antes de la corrección ×10 · 240 → p95 15,8 s» viene de la corrida con **1 copia del backend y 10 conexiones** (`PRUEBA_CARGA_B44.md` §8.2, «Condiciones»). La barra «Después del script 49 → p95 0,55 s» es de otra corrida con **2 procesos y 20 conexiones** (comentario en `guion-datic.js:88-92`), y RS-1 se unió entre ambas. La voz dice «Encontramos la causa, la corregimos en la base, y hoy cumple»: atribuye todo al script 49. Un ingeniero de DATIC preguntará «¿con la misma configuración?», y la respuesta es no. | Voz: «Con diez veces más datos al principio no cumplía. Encontramos dos causas: una regla de permisos que se evaluaba fila por fila y un solo proceso del servidor. Las corregimos, y hoy cumple: doscientas cuarenta personas, en menos de un segundo.» Rótulos de barra: «Antes · ×10 · 240 · 1 proceso, 10 conexiones» y «Después · script 49 + 2 procesos, 20 conexiones». | `docs/backend/PRUEBA_CARGA_B44.md:207-216` y `:232` (15,81 s) en origin/main; `guion-datic.js:88-97` |
| 3 | MEDIA | 054 (5.7b) | El 0,55 s (corrida 48195219361) solo aparece en comentarios y documentos de la rama de la demo. No está en `PRUEBA_CARGA_B44.md` de main. Si DATIC pide la evidencia en el expediente, no la encuentra. | Anotar la corrida 48195219361 (×10, 240, 2 × 20, p95 0,546 s, 0 respuestas 5xx en 21.258) y la 48196552958 (×100, no cumple) en `docs/backend/PRUEBA_CARGA_B44.md` antes del 11-dic (regla «Nada se pierde»). | `git grep 48195219361`: solo `GUION_DEMO_DATIC_FINAL.md:199,:324,:348`, `CONSTRUCCION_DEMO_DATIC.md:161` y `guion-datic.js:88` |
| 4 | MEDIA | 052 (5.6b), frase 5.6b | Voz y lámina dicen «veintisiete tablas, todas con RLS». El expediente que recibirá DATIC dice **26 tablas con RLS en producción** (27 en el repositorio, porque producción no tiene `pm_avisos`). Es una contradicción de cifra entre la demo y el expediente. | Voz: «La base tiene veintiséis tablas en producción, todas con permisos por fila, auditoría encadenada y copia diaria.» Lámina: «PostgreSQL · 26 tablas en producción (27 en el repositorio), todas con RLS». | `docs/datic/RESUMEN_EJECUTIVO.md:28`; `PRESENTACION_DATIC.md:118`; instalador: 27 `create table` y 27 `enable row level security` en `00_instalar_todo.sql` |
| 5 | MEDIA | 059 (6.6) | «Las decisiones fueron siempre de Erika.» El propio CLAUDE.md registra la autonomía del 6-dic y varias «DECISIONES de Claude» (por ejemplo, el paso 5 del retiro de sentisalud, B-38 y /salud/lista). Si alguien de DATIC lee el expediente, la frase absoluta queda expuesta. | «Ciento cuarenta y un agentes; ninguno se aprueba a sí mismo. La dirección y las decisiones de fondo fueron de Erika.» | CLAUDE.md, secciones «Autonomía (Erika, 6-dic-2026)» y «DECISIONES de Claude (7-dic-2026 tarde)» |
| 6 | MEDIA | 027 (2.4) | La barra de subtítulos subió a la parte de arriba y quedó encima del aviso amarillo «Versión de demostración con datos de ejemplo…», que se lee a medias. El rótulo «Fecha límite calculada» queda tapado por el aviso verde. | Dejar el subtítulo abajo (la tabla termina en y≈515 y abajo hay espacio libre) o subir la tabla; no tapar el aviso de datos ficticios, que es el que protege a Erika. | Captura 027 |
| 7 | MEDIA | 013 (1.6) | Al 1,8 s de la frase 1.6 (que dura 12 s) la pantalla está vacía (solo el escudo) y **sin barra de subtítulos**: el telón tapa el subtítulo. | Que la barra de subtítulos quede por encima del telón (z-index) o acortar el telón a menos de 1 s. | Captura 013; `guion-datic.js:150-152` (`a.telon()`, `a.revelar()`) |
| 8 | MEDIA | 017 (1.10), 016 (1.9), 020 (1.13), 023 (1.16) | Las tarjetas de las láminas «vidrio» son translúcidas y dejan ver el texto de la app detrás: «Datos desde el Excel de control», «Parámetros del semáforo», el número «5», «Copias de seguridad», etc. Se ve encimado y resta limpieza. | Subir la opacidad del fondo de la tarjeta (≥ 0,92) o el desenfoque del fondo en las láminas `vidrio`. | Capturas 016, 017, 020, 023 |
| 9 | MEDIA | 038 (3.9) y 049 (5.3) | En la 3.9 el rótulo «Despacho del Alcalde · Control Interno veía…» empieza en x≈25 y queda sobre el logo y el nombre del menú lateral. En la 5.3 la palabra «MAÑANA» queda montada sobre el borde de la caja «Navegador · La misma 3.0». | Acortar el rótulo (ver #1c) para que quepa en el encabezado; correr la caja del navegador unos 20 px a la derecha o achicar la etiqueta «MAÑANA». | Capturas 038 y 049 |
| 10 | BAJA | 014 (1.7) | Detrás de la lámina se lee el nombre ficticio «UAE Estudios Takeshima» (Takeshima es el nombre japonés de unas islas en disputa). No es un dato real, pero suena extraño en una demo de la Alcaldía. También «DA Hacienda Municipal» y «Personería Municipal»: Cali es Distrito (Ley 1933 de 2018). Que el nombre vigente sea «Distrital»: **por verificar**. | Cambiar en la semilla de la demo a un nombre neutro (por ejemplo, «UAE de Ejemplo») y revisar si los organismos van como «Distrital». | `frontend/src/datos/demo/catalogos-semilla.ts:210`, `:110`; `directorio-semilla.ts:10`, `:38` (rama de la demo) |
| 11 | BAJA | 021-022 (1.14-1.15) | Se ve «+57 300 100 2740». No sé si ese número está asignado a una persona: **por verificar**. Los correos «disciplinario@cali.gov.co» y «control.interno@cali.gov.co» (Configuración, capturas 015, 018, 045) pueden ser buzones reales: **por verificar**. Los `*.demo@cali.gov.co` ya los decidió Erika (H12: se dejan y se explican). | Usar un número claramente ficticio (por ejemplo, «+57 300 000 0000») y correos `@ejemplo` en Configuración de la demo, o confirmar con DATIC que no existen. | `directorio-semilla.ts:189` (`573001002740`); CLAUDE.md H12 |
| 12 | BAJA | 000 (portada) | Dice «unos 12 minutos», pero la demo dura unos 9 min 15 s (última frase a las 9:06). | «unos 9 minutos». | `capas.html:10`; `registro.txt` (RESUMEN: 9:06) |
| 13 | BAJA | Frases 6.2 y 6.3 | «La de seguridad…», «La de rendimiento…» después de «el auditor de DATIC»: cambia el género («el agente»). | «El de seguridad halló…», «El de rendimiento bajó…». | frases_con_tiempos.txt (7:35 y 7:43) |
| 14 | BAJA | 058 (6.4) | La tarjeta del experto dice «Leyó la Ley 87 de 1993, art. 12.»; la norma exacta es el **parágrafo** del art. 12. | «Leyó la Ley 87 de 1993, art. 12, parágrafo.» | `FUENTES_NORMATIVAS_DEMO.md` (frase 3.1) |
| 15 | BAJA | 028 (2.5) | El subtítulo escribe «Orfeo»; en el resto de la demo y en la app es «ORFEO». | «…el radicado de salida de ORFEO…». | frases_con_tiempos.txt (3:41) |
| 16 | BAJA | 039-043 (4.1-4.5) | La pantalla de la app dice «Pista inmutable con firma SHA-256» y la de carga «el cierre queda firmado». Técnicamente es una **huella** (hash), no una firma digital; un ingeniero de DATIC lo señalará. La voz dice «huella», bien. | En la 3.0 (PR aparte, no en la demo): «Pista encadenada con huella SHA-256» y «el cierre queda registrado en la pista de auditoría». | `frontend/src/dominio/menu.ts:148`; `PantallaCarga.tsx:92` |
| 17 | BAJA | 034, 038 (planes) | La cabecera del plan «en formulación» muestra «Fecha de suscripción 13/12/2026» (futura) y cita la «Resolución Reglamentaria 1000.30.00.24.043 de 2024», cuyo texto está **por verificar** según el propio archivo de fuentes. | Quitar la fecha de suscripción del plan de ejemplo mientras esté en formulación; tener lista la respuesta si DATIC pregunta por la 24.043. | Capturas 034 y 038; `FUENTES_NORMATIVAS_DEMO.md` (frase 3.1) |
| 18 | BAJA | 043 (4.5) | Al 1,8 s la voz habla del código de seis dígitos, pero la pantalla sigue en la auditoría en rojo «Integridad comprometida» (el ingreso lento empieza después). Por verificar en video que el ingreso con código se alcance a ver antes de los 10 s de la frase. | Cerrar la pantalla de auditoría (o mostrar la lámina del ingreso) apenas empieza la 4.5, para que el rojo «comprometida» no quede asociado al sistema real. | `guion-datic.js` frase 4.5 (`a.lamina(null)`, `a.ingresoLento(ADMIN)`) |
| 19 | BAJA | 053 (5.7a) | «Aguantó doscientas cuarenta personas»: es cierto para esa corrida (0 errores en 21.286, p95 ≤ 0,26 s), pero en la serie con 2 × 20 una de las cinco corridas (150 usuarios) no cumplió. Ya está prevista en las preguntas para DATIC. «Personas» son usuarios simulados. | Opcional: «…aguantó doscientos cuarenta usuarios simulados a la vez…». Mantener lista la respuesta de PREGUNTAS_PREVISTAS. | CLAUDE.md (corridas 48166960293 y 48165457173); `PREGUNTAS_PREVISTAS_DATIC.md:40-46` |
| 20 | BAJA | Documento de fuentes (no se ve en pantalla) | `FUENTES_NORMATIVAS_DEMO.md` se contradice: la tabla dice que la 0b.3 usa la REG-ORG-0073 arts. 64-65 «reemplaza la versión con la Ley 610», y al final dice que «la 0b.3 quedó solo con la Ley 610 de 2000». | Corregir la última viñeta: «la 0b.3 quedó con la REG-ORG-0073 de 2026, arts. 64-65». | `FUENTES_NORMATIVAS_DEMO.md` (tabla, 0b.3, y última viñeta de «Qué NO se dice») |

## Lo que está bien (verificado, sin hallazgo)

- **Crédito (C):** 7.8a + 7.8b dicen, y la pantalla 068/999 muestra, el texto exacto exigido: «Control de Entes fue creada por
  Erika Yovanna Torres Valencia, funcionaria de la Secretaría de Gobierno que presta sus servicios en la Oficina de la
  Secretaría Privada, al servicio de la Administración Distrital de Santiago de Cali.» (`guion-datic.js:534`, `:537`).
- **Normas:** ninguna voz ni lámina dice «tiempo real», «Control Interno aprueba», «150 salarios», REG-ORG-0066, DL 403
  arts. 78-82 ni Ley 42 de 1993. 0b.4 usa la Ley 1952 de 2019 art. 38 num. 8 y art. 39 num. 8; 0b.5 usa la REG-ORG-0073
  art. 75; 3.1 usa la Ley 87 de 1993 art. 12 parágrafo (FUENTES_NORMATIVAS_DEMO.md). La 3.8 dice que firma el alcalde.
- **Cifras comprobadas:** 45 scripts del 01 al 49 (faltan 11, 35, 42 y 43: `git ls-tree origin/main supabase/`); 8 flujos de
  GitHub Actions; 14 copias (`supabase/functions/respaldo/index.ts:40`); 5 perfiles (`frontend/src/dominio/roles.ts:5`);
  versiones de React 18.3.1, TypeScript 5.8.3, Vite 6.4.5, vite-plugin-pwa 2.0.0, React Router 7.18.5, TanStack Query 5.80.7,
  supabase-js 2.118.0, Vitest 4.1.12, ESLint 9.29.0, Prettier 3.3.3 (`frontend/package.json`); FastAPI 0.165.0, Starlette
  1.10.0, Uvicorn 0.55.0, asyncpg 0.32.0, Pydantic 2.14.4, PyJWT 2.15.1 (`backend/uv.lock`); Python 3.12.16 y uv 0.13.12
  (`backend/Dockerfile:10,12`); PGlite 0.5.15 (`.github/workflows/pruebas.yml:20`); pdf.js 3.11.174 (`vendor/web/LEEME.md:10`);
  p95 15,81 s antes (`PRUEBA_CARGA_B44.md:232`); 240 usuarios, 0 errores en 21.286 y 0,26 s; 2169 → 18 ms; 36 → 12 viajes;
  AD-1 a AD-42; 141 agentes = 67/50/24 y 107/34 (CLAUDE.md, cuarto corte); 11 decisiones (`PRESENTACION_DATIC.md:134`).
- **Reglas mostradas:** fecha límite: 1-dic + 15 días hábiles sin fines de semana ni el festivo del 8-dic = 23-dic (calculado
  a mano y coincide con la captura 026). Mensaje de bloqueo idéntico en la app y en la base
  (`frontend/src/dominio/planes-oficio.ts:86` y `supabase/40_suscribir_y_autovalidacion.sql:419-422`). Control Interno no
  registra requerimientos (`supabase/01_schema.sql:358-361`) y sí escala (`44_prorrogas_y_escalar.sql:137`). El cierre exige
  PDF y huella en la base (`47_soporte_path_propio.sql:130`). La dependencia ve solo lo suyo (`01_schema.sql:354-357`).
- **Pantallas:** no aparece ningún pie «Fuente:» ni ruta de código en las 71 capturas. Las referencias técnicas visibles
  («script 27», «scripts 45 y 48», «PR #138», «RS-1») son aceptables para DATIC. Las promesas futuras van marcadas «PLAN»
  (7.0a/7.0b) o «Mañana» (5.3), y los interruptores aparecen «APAGADO».

## Ritmo (D)

- Duración: unos 9 min 15 s (última frase a las 9:06). Cumple el máximo de 12 min.
- Momentos que impresionan: 1:36 se abre la app en vivo; 2:44 cambio al perfil del enlace; 3:26 fecha calculada sola; 4:38
  bloqueo de la suscripción; 5:22-5:34 cadena rota en vivo; 6:30 diagramas; 7:04-7:27 carga de 240 usuarios; 7:27-8:06
  agentes; 9:00 crédito. El hueco más largo sin un momento fuerte es la introducción (0:00-1:36, narrativa animada), dentro
  del margen de 1,5 a 2 min.
- Pantallas pobres: en la 0b.1-0b.5 (0:22-1:00), la mitad derecha queda vacía unos 38 s hasta que aparece la flecha de la
  0b.6. Es menor. El telón de la 1.6 está en el #7.
