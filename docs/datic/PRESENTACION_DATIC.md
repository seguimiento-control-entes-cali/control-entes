# Control de Entes · Guion de la presentación para DATIC (11-dic-2026)

> 15 diapositivas, unos 25 minutos de exposición más la demostración y las preguntas. Cada diapositiva dice su **mensaje
> clave**, el **contenido** y el **diagrama** que lleva. Todo sale de `docs/datic/DOCUMENTO_DATIC.md` (mismas fuentes y mismos
> «por verificar»); los diagramas se reutilizan de ese documento. Sin claves, correos, identificadores de proyectos ni datos
> reales. **Validado por otro agente el 5-dic-2026** (informe `validacion-pr86-ronda2.md`). La versión en PowerPoint con diseño institucional es la fase 2.
> **Regla de Erika:** la diapositiva 11 (agentes) se actualiza cada 2 días desde `docs/datic/REGISTRO_AGENTES.md`.
> **Puesta al día el 9-dic-2026** con `main` e0007f8: diapositivas 2, 4, 6, 9, 10, 11 y 14 (meta de 240 y prueba de carga
> B-44, servidor de preproducción en Render, firma del plan con el script 51, hallazgos y sancionatorio, rutas, IA).

---

### 1. Título

- **Mensaje:** una herramienta en uso por la Administración Distrital; con el backend en construcción y lo que falta dicho con
  franqueza, para que DATIC decida su casa definitiva.
- **Contenido:** «Control de Entes · Seguimiento a requerimientos de organismos de control y planes de mejoramiento».
  Desarrollada por Erika Yovanna Torres Valencia, funcionaria de la Secretaría de Gobierno que presta sus servicios en la
  Secretaría Privada, al servicio de la Administración Distrital de Santiago de Cali. Fecha: 11-dic-2026.
- **Diagrama:** ninguno (escudo institucional).

### 2. Qué es y para qué sirve

- **Mensaje:** responde a tiempo a Contraloría, Procuraduría, Personería, Defensoría y otros, y cumple los planes de mejoramiento.
- **Contenido:** requerimientos con semáforo, responsable, respuesta ORFEO y PDF; planes PM_01 (CGSC) y Formularios 14 y 14.1
  (CGR); usuarios: Despacho, Secretaría Privada, Control Interno, secretarías y enlaces; meta: 240 usuarios a la vez (el triple de las unas 80 personas de hoy).
- **Diagrama:** ninguno (íconos de los cinco perfiles).

### 3. Qué problema resolvió

- **Mensaje:** de un Excel mensual y un seguimiento por muestreo a un seguimiento completo, actualizado con
  la carga del Excel alimentado desde ORFEO (se puede hacer cada semana).
- **Contenido:** antes: la Privada recibía en ORFEO y trasladaba a Control Interno, que llevaba el Excel de control y hacía
  seguimiento cada 15 días o cada mes (según Erika). Ahora: cada caso con plazo, alerta, soporte y auditoría; el seguimiento
  sigue siendo de Control Interno.
- **Diagrama:** «antes y ahora» en dos columnas.

### 4. Cómo funciona: módulos y perfiles

- **Mensaje:** cada perfil ve y hace solo lo suyo, y eso lo garantiza la base de datos, no la pantalla.
- **Contenido:** módulos (§2.1, incluye Catálogos y Proyectar respuesta en la 3.0); 3 perfiles de supervisión ven todo;
  secretario y enlace solo su dependencia; en planes, la dependencia formula, imprime y carga el plan firmado y reporta; Control Interno valida y **registra** la
  suscripción, sin aprobar ni refrendar (§2.2; Ley 87 de 1993, art. 12, parágrafo).
- **Diagrama:** tablas de roles del §2.2.

### 5. Ciclo de un requerimiento

- **Mensaje:** el cierre lo valida la base: rol, dependencia, radicado ORFEO y fechas; todo queda en la auditoría.
- **Contenido:** registro → semáforo → aviso → escalamiento → respuesta con ORFEO y PDF → cerrado. El Super administrador puede
  cerrar cualquiera; secretario y enlace, solo los de su dependencia.
- **Diagrama:** §2.3 «Ciclo de un requerimiento».

### 6. Ciclo de un plan de mejoramiento

- **Mensaje:** la dependencia formula y reporta; Control Interno valida o devuelve; solo lo validado cuenta en los indicadores.
- **Contenido:** formulación (borrador → enviado → validado o devuelto); **firma (scripts 43 y 51, en producción desde el
  9-dic-2026):** con todo validado el plan vuelve a la dependencia, que lo imprime en el PM_01 oficial (firmas una bajo otra)
  con **dos firmas**, el representante legal (el Alcalde o su delegado) y el ordenador del gasto (el secretario), y carga el
  PDF firmado; Control Interno **registra** la suscripción (no aprueba ni refrenda) y quien cargó el PDF no la registra;
  para la CGR basta la firma del representante legal (Hoja de trabajo para SIRECI) (`docs/backend/SCRIPT_51.md` §1;
  `supabase/51_suscripcion_dos_firmas.sql:198-202`). Avances (reportado → validado o devuelto), prórrogas y exportación a
  los formatos oficiales. **Hallazgos:** todo hallazgo es administrativo y puede tener incidencia fiscal, disciplinaria,
  penal u otra (Res. CGSC 1000.30.00.24.043 de 2024, art. 2, parágrafo único); la app guarda esas connotaciones y los
  traslados (`supabase/13_planes_mejoramiento.sql:51-52`; `20_norma_cgsc_y_memoria.sql:33-37`). Con menos de 80 puntos, la
  Contraloría de Cali «deberá solicitar» la actuación sancionatoria fiscal (art. 17; Ley 42 de 1993, arts. 99-104,
  revividos por la Sentencia C-209 de 2023); la app calcula una calificación **estimada** para verlo a tiempo
  (`frontend/src/dominio/planes.ts:399`, `:431-434`); la oficial es la de la Contraloría.
- **Diagrama:** §2.4 «Ciclo de un plan de mejoramiento».

### 7. Demostración con datos ficticios, rol por rol

- **Mensaje:** DATIC ve la app funcionando con los ojos de cada perfil.
- **Contenido:** la 3.0 con datos ficticios: qué ve y qué hace la dependencia (secretaría y enlace), qué ve, qué hace y qué
  permisos tiene Control Interno, y así cada perfil, sobre todo en planes de mejoramiento (pedido de Erika, `CLAUDE.md`,
  decisiones del 5-dic-2026). El guion de la demostración va aparte (PR #88, borrador).
- **Diagrama:** ninguno (demostración en vivo).

### 8. Cómo está construida

- **Mensaje:** una PWA en GitHub Pages sobre Supabase; la seguridad vive en la base; capas separadas y verificadas por máquina.
- **Contenido:** 2.6.2 en la raíz (un solo archivo armado con 22 archivos de JavaScript) y 3.0 en `/v3/` (React y TypeScript,
  12 contratos de datos; una regla de lint impide que las pantallas hablen con Supabase). Supabase: PostgreSQL 17.11 con RLS,
  Auth con código de dos pasos, 4 depósitos privados, funciones y tareas programadas. GitHub: código, pruebas, publicación y
  copia externa cifrada. Mapa del repositorio y archivos sueltos señalados para ordenar con aprobación.
- **Diagrama:** §3.1 «Contexto», §3.2 «Despliegue actual», §3.4 «Frontend 3.0: capas» y árbol del §4.

### 9. Backend y conexión en semana y media

- **Mensaje:** se construye aparte, sin tocar lo que corre, y se conectará por grupos con una vuelta atrás diseñada para tomar
  segundos (por ensayar).
- **Contenido:** monolito modular FastAPI, lista blanca de SQL, usuario por transacción con RLS intacta, contenedor sin root;
  **estado al 9-dic-2026** (`main` e0007f8): 72 rutas y 88 operaciones (`backend/openapi.json`, contadas con node); módulos hechos y validados por otro agente para identidad,
  auditoría, catálogos, directorio, histórico, actividad, cruces, requerimientos y el adaptador de archivos (B-34/B-35, PR #119), planes
  completo (B-36 partes 1 a 4, PR #126, #128, #133 y #134), el celular oculto según el rol en el servidor (B-38, PR #132) y sistema y cuentas como reenvío a las funciones de Supabase con el token del usuario,
  apagado por defecto (B-37, PR #124); P-09 (quién ve el asunto completo) sigue abierta. Tras la auditoría DATIC del
  bloque C, cerrados y unidos con validación de otro agente: tope de tamaño de los cuerpos (AD-27, PR #138), documentación
  de operación (AD-28, PR #136), `/salud/lista`, cabeceras de seguridad y errores en español (AD-31, AD-37, AD-41 y AD-8,
  PR #139), contrato de errores, candado de la carga del histórico y pool por variable (AD-32, AD-35 y AD-38, PR #140);
  quedan para el bloque E AD-33, AD-34, AD-36, AD-39 y AD-40. Última corrida completa de pruebas sin base (validación del
  PR #140, `docs/backend/VALIDACION_PR_140.md:202`): 2951 pasan, 4 omitidas y 9 casos de límites conocidos marcados como
  fallo esperado (xfail), más 111 de integración con PostgreSQL local en esa misma validación. Pruebas reales contra la base de prueba (B-43) hechas el 8-dic-2026. **Prueba de carga B-44**
  (`docs/backend/PRUEBA_CARGA_B44.md` §8): con los datos de hoy, 80, 150 y 240 usuarios cumplen con 2 procesos y 20
  conexiones en 4 de 5 corridas; con ×10 el volumen cumple tras el script 49 (p95 peor 0,546 s); con ×100 **todavía no
  cumple** (p95 6,5-10,2 s): trabajo en curso. **Preproducción** desde el 8-dic-2026 en un servidor propio provisional de
  Render (`control-entes-backend-prueba`, Virginia), con la base de prueba y datos ficticios. Script 37 (rol `ce_app`) solo
  en el proyecto de prueba; para producción hay que decidir antes con DATIC el riesgo de `pg_net` (`SEGURIDAD.md` §9.5).
  Nada conectado a la 3.0 todavía (bloque E). Conexión: 8 días
  hábiles en 4 grupos con interruptor, comparación previa, monitor con apagado e informe diario; modo sombra aprobado en
  principio (lee producción, solo lectura, con la confirmación de Erika ese día).
- **Diagrama:** §3.3 «Arquitectura objetivo» y §3.5 «Backend: capas».

### 10. Programas y tecnologías

- **Mensaje:** software de código abierto, casi todo con versión fija; los servicios en la nube son Supabase, GitHub y,
  para el backend en preproducción, Render; el desarrollo usa además Claude (Anthropic) y herramientas de Microsoft.
- **Servicios en la nube:** Supabase (base, autenticación, archivos y funciones; región Este de EE. UU.); GitHub (código,
  pruebas, publicación en Pages y copia externa cifrada); **Render**: servicio web `control-entes-backend-prueba`
  (`https://control-entes-backend-prueba.onrender.com`), región Virginia (EE. UU., la misma de Supabase), plan Starter,
  despliegue automático desde `main`, `/salud/lista` con la base «ok». Hoy en **preproducción** con la base de prueba y
  datos ficticios; la 3.0 aún no lo usa. Es **provisional** hasta que DATIC decida si queda ahí o pasa a servidores de la
  Alcaldía (`ARQUITECTURA.md` §1).
- **Contenido:** resumen por grupo (§5): navegador (supabase-js 2.45.4 y 2.118.0, React 18.3.1, SheetJS 0.20.3, pdf.js 3.11.174),
  backend (Python 3.12, FastAPI 0.165.0, asyncpg 0.32.0, uvicorn 0.55.0 y sus dependencias indirectas), base (PostgreSQL 17.11,
  pg_cron, pg_net, Vault, pgcrypto), GitHub (6 flujos de Actions, Pages, ghcr.io), equipo (Node 22 en Actions, VS Code,
  Claude Code). Por verificar: plan de Supabase, costo de GitHub, algunas versiones y licencias (se dicen en el documento). Render
  Starter: 7 USD al mes según su página de precios del 8-dic-2026 (por reconfirmar en la factura).
- **Diagrama:** tabla resumida por grupo.

### 11. Cómo trabajan los agentes

- **Mensaje:** IA con reglas de ingeniería: nadie valida su propio trabajo y todo queda probado y grabado. **La app se
  desarrolló con IA, pero al funcionar no usa IA** (búsqueda en `frontend/src`, `src/js`, `backend/src` y `supabase/`, 9-dic-2026:
  solo comentarios que citan `CLAUDE.md`; `GOBIERNO_Y_OPERACION.md` §11).
- **Contenido:** cadena de control: implementador en una rama → validador distinto (pruebas y mutaciones) → pruebas
  obligatorias de GitHub → auditor DATIC → base de prueba antes de producción → todo en GitHub. **141 en el cuarto corte**
  (8-dic-2026, 3:25 a. m., validado): 50 implementadores, 67 validadores
  independientes y 24 de análisis, diseño, auditoría, documentos y demo; 107 con Opus y 34 con Sonnet; más el coordinador. Cifra mínima: antes
  de las sesiones con registro pudo haber otros. Después del cuarto corte el registro anota 25 más hasta el 9-dic-2026 (166 en total;
  14 de ellos hasta el 8-dic, 9:30 a. m.), **por validar como quinto corte** (`REGISTRO_AGENTES.md`): actualizar esta cifra con
  el quinto corte validado antes de la cita. 140 PR, 138 unidos, 1 abierto (#84) y 1 cerrado sin unir (API de
  GitHub, 8-dic-2026 14:33 UTC = 9:33 a. m. de Colombia; actualizar antes de la cita). Reglas NO ALUCINAR y NADA SE PIERDE; máximo 2 o 3 agentes a la vez. Ejemplo: 81 ataques de SQL sembrados por los
  validadores, ninguno llega a la base.
- **Diagrama:** §6 flujo «Tarea → rama → PR → pruebas → validador → unión → auditor» y barras con el desglose por rol.

### 12. Datos y continuidad

- **Mensaje:** auditoría a prueba de alteraciones y restauración probada; copia diaria desde el 5-dic-2026.
- **Contenido:** 27 tablas en el repositorio (26 en producción), RLS en todas, 172 verificaciones de permisos, cadena SHA-256,
  scripts numerados, copia diaria + externa cifrada semanal, restauración con huellas idénticas.
- **Diagrama:** ninguno (tabla del §7).

### 13. Seguridad: lo hecho y lo que falta

- **Mensaje:** decimos todo lo que falta, con su severidad y su plan.
- **Contenido:** lo hecho (§8.1), incluido dónde están los secretos con privilegio (solo nombres); hallazgos del auditor
  (bloqueantes AD-1 a AD-5; altas AD-6 a AD-15, AD-18, F-1, F-2); decisiones de Erika: contraseñas de 10 caracteres (lo valida
  la app; el mínimo de Supabase Auth está por verificar) hasta que la política de DATIC diga otra cosa; protección de `main` se
  corrige al final; pruebas del backend obligatorias con un trabajo «puerta»; pdf.js mitigado y pendiente de actualizar.
- **Diagrama:** tabla de severidades del §8.2 (resumida).

### 14. Qué necesitamos de DATIC

- **Mensaje:** once decisiones; la primera, dónde vive la producción.
- **Contenido:** tabla del §9: alojamiento de producción (A, B1 o B2), alojamiento del backend (hoy provisional en Render, en
  preproducción: ¿sigue ahí o pasa a servidores de la Alcaldía?), SMTP, Ley 1581 e ISO 27001,
  continuidad, custodia de secretos, monitoreo, soporte, política de contraseñas, exigencias de recepción y piloto.
- **Diagrama:** tabla de opciones A / B1 / B2 (`docs/ENTREGA_DATIC.md:166-174`).

### 15. Próximos pasos y cierre

- **Mensaje:** con las decisiones de hoy se fija el calendario de los bloques D y E.
- **Contenido:** orden de trabajo (§10), sin ventana cerrada de fin de año (todo cambio en producción: primero prueba,
  lectura previa y verificación), riesgos y mitigaciones; pedir a
  DATIC un responsable técnico y una fecha de seguimiento.
- **Diagrama:** línea de tiempo por bloques (fechas por definir).

---

## Preguntas que DATIC probablemente hará (y dónde está la respuesta)

| Pregunta                                | Respuesta corta                                                                                                                                                                                               | Documento                 |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| ¿Quién la mantiene si Erika no está?    | Repositorio, pruebas, manuales y documentos completos; por definir el responsable en DATIC                                                                                                                    | §9 punto 8                |
| ¿Dónde están los datos?                 | Supabase, región Este de EE. UU.; transmisión internacional por revisar (Ley 1581)                                                                                                                            | §5.4, §9                  |
| ¿Dónde están las claves con privilegio? | Secretos de GitHub Actions, secretos de las funciones de Supabase y Vault (solo nombres en el repositorio)                                                                                                    | §8.1                      |
| ¿Qué pasa si Supabase falla?            | Copia externa cifrada semanal y restauración probada; falta acordar tiempos                                                                                                                                   | §7, §9 punto 5            |
| ¿Se puede instalar en casa?             | Sí. B1 (Supabase en un servidor propio) pide un cambio mínimo en la app, pero el backend hoy solo acepta Supabase en la nube y habría que adaptarlo (AD-14); B2 (PostgreSQL propio) exige el backend completo | §9 punto 1, §3.6          |
| ¿El código lo escribió una IA?          | Se desarrolló con IA (Claude Code), bajo reglas, con validadores independientes, pruebas automáticas y auditoría; 141 en el cuarto corte (8-dic-2026). Al funcionar no usa IA                                       | §6; `REGISTRO_AGENTES.md` |
