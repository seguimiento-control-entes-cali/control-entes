# Control de Entes · Guion de la presentación para DATIC (11-dic-2026)

> 15 diapositivas, unos 25 minutos más preguntas. Cada diapositiva dice su **mensaje clave**, el **contenido** y el
> **diagrama** que lleva. Todo sale de `docs/datic/DOCUMENTO_DATIC.md` (mismas fuentes y mismos «por verificar»); los
> diagramas se reutilizan de ese documento. Sin claves, correos, identificadores de proyectos ni datos reales.
> **Sin validar:** lo revisa otro agente antes de la cita. La versión en PowerPoint con diseño institucional es la fase 2.

---

### 1. Título
- **Mensaje:** una herramienta de la Administración Distrital, lista para que DATIC la reciba y decida su casa definitiva.
- **Contenido:** «Control de Entes · Seguimiento a requerimientos de organismos de control y planes de mejoramiento».
  Desarrollada por Erika Yovanna Torres Valencia, funcionaria de la Secretaría de Gobierno que presta sus servicios en la
  Secretaría Privada, al servicio de la Administración Distrital de Santiago de Cali. Fecha: 11-dic-2026.
- **Diagrama:** ninguno (escudo institucional).

### 2. Qué es y para qué sirve
- **Mensaje:** responde a tiempo a Contraloría, Procuraduría, Personería, Defensoría y otros, y cumple los planes de mejoramiento.
- **Contenido:** requerimientos con semáforo, responsable, respuesta ORFEO y PDF; planes PM_01 (CGSC) y Formularios 14 y 14.1
  (CGR); usuarios: Despacho, Secretaría Privada, Control Interno, secretarías y enlaces; meta de 80 usuarios simultáneos.
- **Diagrama:** ninguno (íconos de los cinco perfiles).

### 3. Qué problema resolvió
- **Mensaje:** de un Excel mensual y un seguimiento por muestreo a un seguimiento en tiempo real y completo.
- **Contenido:** antes: la Privada recibía en ORFEO y trasladaba a Control Interno, que llevaba el Excel de control y hacía
  seguimiento cada 15 días o cada mes (según Erika). Ahora: cada caso con plazo, alerta, soporte y auditoría; el seguimiento
  sigue siendo de Control Interno.
- **Diagrama:** «antes y ahora» en dos columnas.

### 4. Cómo funciona: módulos y perfiles
- **Mensaje:** cada perfil ve y hace solo lo suyo, y eso lo garantiza la base de datos, no la pantalla.
- **Contenido:** tabla de módulos (§2.1) y tabla de roles (§2.2): 3 de supervisión ven todo; secretario y enlace solo su dependencia.
- **Diagrama:** tabla de roles del §2.2.

### 5. Ciclo de un requerimiento
- **Mensaje:** el cierre lo valida la base: rol, dependencia, radicado ORFEO y fechas; todo queda en la auditoría.
- **Contenido:** registro → semáforo → aviso → escalamiento → respuesta con ORFEO y PDF → cerrado.
- **Diagrama:** §2.3 «Ciclo de un requerimiento».

### 6. Ciclo de un plan de mejoramiento
- **Mensaje:** la dependencia formula y reporta; Control Interno valida o devuelve; solo lo validado cuenta en los indicadores.
- **Contenido:** formulación (borrador → enviado → validado o devuelto), avances (reportado → validado o devuelto), prórrogas,
  exportación a los formatos oficiales.
- **Diagrama:** §2.4 «Ciclo de un plan de mejoramiento».

### 7. Cómo está construida hoy
- **Mensaje:** una PWA en GitHub Pages sobre Supabase; la seguridad vive en la base.
- **Contenido:** 2.6.2 en la raíz y 3.0 en `/v3/`; Supabase: PostgreSQL 17.11 con RLS, Auth con código de dos pasos,
  4 depósitos privados, 4 funciones y tareas programadas; GitHub: código, pruebas, publicación y copia externa cifrada.
- **Diagrama:** §3.1 «Contexto» y §3.2 «Despliegue actual».

### 8. La 3.0 y el repositorio por dentro
- **Mensaje:** capas separadas y verificadas por máquina: cambiar al backend no toca las pantallas.
- **Contenido:** 12 contratos de datos; regla de lint que impide a las pantallas hablar con Supabase; mapa de carpetas; archivos
  sueltos señalados para ordenar con aprobación.
- **Diagrama:** §3.4 «Frontend 3.0: capas» y árbol del §4.

### 9. Programas y tecnologías
- **Mensaje:** todo es software de código abierto con versión exacta y licencia conocida; los únicos servicios son Supabase y GitHub.
- **Contenido:** resumen por grupo (§5): navegador (supabase-js 2.45.4 y 2.118.0, React 18.3.1, SheetJS 0.20.3, pdf.js 3.11.174),
  backend (Python 3.12, FastAPI 0.165.0, asyncpg 0.32.0, uvicorn 0.55.0), base (PostgreSQL 17.11, pg_cron, pg_net, Vault,
  pgcrypto), GitHub (6 flujos de Actions, Pages, ghcr.io), equipo (Node 22 en Actions, VS Code, Claude Code). Plan de Supabase y
  costo de GitHub: por verificar. La lista completa va impresa en el documento.
- **Diagrama:** tabla resumida por grupo.

### 10. Cómo trabajan los agentes
- **Mensaje:** IA con reglas de ingeniería: nadie valida su propio trabajo y todo queda probado y grabado.
- **Contenido:** roles (coordinador, arquitecto, implementador, validador independiente, auditor DATIC); reglas NO ALUCINAR y
  NADA SE PIERDE; 85 PR, 80 unidos (API de GitHub, 5-dic-2026); número de agentes: por verificar; máximo 2 o 3 a la vez.
  Ejemplo: 81 ataques de SQL sembrados por los validadores, ninguno llega a la base.
- **Diagrama:** §6 flujo «Tarea → rama → PR → pruebas → validador → unión → auditor».

### 11. Datos y continuidad
- **Mensaje:** auditoría a prueba de alteraciones y restauración probada; la copia diaria está en preparación.
- **Contenido:** 27 tablas en el repositorio (26 en producción), RLS en todas, 172 verificaciones de permisos, cadena SHA-256,
  scripts numerados, copia semanal + externa cifrada, restauración con huellas idénticas.
- **Diagrama:** ninguno (tabla del §7).

### 12. Seguridad: lo hecho y lo que falta
- **Mensaje:** decimos todo lo que falta, con su severidad y su plan.
- **Contenido:** lo hecho (§8.1); hallazgos del auditor (bloqueantes AD-1 a AD-5; altas AD-6 a AD-15, AD-18, F-1, F-2);
  decisiones de Erika: contraseñas de 10 caracteres hasta que la política de DATIC diga otra cosa; protección de `main` se
  corrige al final; pruebas del backend obligatorias con un trabajo «puerta»; pdf.js mitigado y pendiente de actualizar.
- **Diagrama:** tabla de severidades del §8.2 (resumida).

### 13. Backend y conexión en semana y media
- **Mensaje:** se construye aparte, sin tocar lo que corre, y se conecta por grupos con vuelta atrás en segundos.
- **Contenido:** monolito modular FastAPI, lista blanca de SQL, usuario por transacción con RLS intacta, contenedor sin root;
  873 pruebas escritas en el plan; bloques A (hecho) a E; 8 días hábiles en 4 grupos con interruptor, comparación previa,
  monitor con apagado, informe diario y modo sombra aprobado en principio.
- **Diagrama:** §3.3 «Arquitectura objetivo» y §3.5 «Backend: capas».

### 14. Qué necesitamos de DATIC
- **Mensaje:** diez decisiones; la primera, dónde vive la producción.
- **Contenido:** tabla del §9: alojamiento de producción (A, B1 o B2), alojamiento del backend, SMTP, Ley 1581 e ISO 27001,
  continuidad, monitoreo, soporte, política de contraseñas, exigencias de recepción y piloto.
- **Diagrama:** tabla de opciones A / B1 / B2 (`docs/ENTREGA_DATIC.md:166-174`).

### 15. Próximos pasos y cierre
- **Mensaje:** con las decisiones de hoy se fija el calendario de los bloques D y E.
- **Contenido:** orden de trabajo (§11), ventana sin cambios del 19-dic-2026 al 6-ene-2027, riesgos y mitigaciones; pedir a
  DATIC un responsable técnico y una fecha de seguimiento.
- **Diagrama:** línea de tiempo por bloques (fechas por definir).

---

## Preguntas que DATIC probablemente hará (y dónde está la respuesta)

| Pregunta | Respuesta corta | Documento |
|---|---|---|
| ¿Quién la mantiene si Erika no está? | Repositorio, pruebas, manuales y documentos completos; por definir el responsable en DATIC | §9 punto 7 |
| ¿Dónde están los datos? | Supabase, región Este de EE. UU.; transmisión internacional por revisar (Ley 1581) | §5.4, §9 |
| ¿Qué pasa si Supabase falla? | Copia externa cifrada semanal y restauración probada; falta acordar tiempos | §7, §9 punto 5 |
| ¿Se puede instalar en casa? | Sí: opción B1 con cambio mínimo, o B2 con el backend | §9 punto 1 |
| ¿El código lo escribió una IA? | Sí, bajo reglas, con validadores independientes, pruebas automáticas y auditoría | §6 |
