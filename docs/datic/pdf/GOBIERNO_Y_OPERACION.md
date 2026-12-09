# Gobierno y operación · Control de Entes

Expediente técnico para DATIC · Estado al 9 de diciembre de 2026. Marco de gobierno y operación: activos, riesgos,
continuidad, incidentes, cambios, cuentas, operación diaria, registros, terceros, uso de inteligencia artificial y soporte.
Casi todo son **propuestas** para que DATIC las ajuste con su metodología (MSPI, NTC ISO/IEC 27001); se marcan
**[Propuesta]**. Lo que ya existe se dice como hecho.

## 1. Inventario de activos de información

Clasificación **[Propuesta]** según la Ley 1712 de 2014; la decide Jurídica con DATIC.

| Activo                                  | Dónde vive                                     | Clasificación propuesta  | Dueño propuesto               |
| --------------------------------------- | ---------------------------------------------- | ------------------------ | ----------------------------- |
| Base de datos de producción             | Supabase, plan gratuito (26 tablas)            | Pública clasificada      | Oficina de la Secretaría Privada |
| Archivos (PDF, documentos, plantillas)  | Supabase Storage, depósitos privados           | Pública clasificada      | Cada dependencia; custodia: Oficina |
| Copias diarias (14)                     | Depósito `respaldos` del mismo proyecto        | Igual que la base        | Oficina; DATIC al migrar      |
| Copia externa cifrada (90 días)         | GitHub Actions                                 | Igual que la base (cifrada) | Oficina; custodio de la frase |
| Cuentas y factores MFA                  | Supabase Auth                                  | Pública clasificada      | Super administrador           |
| Repositorio de código                   | GitHub, **público**, sin datos reales ni secretos | Pública               | Oficina; DATIC al recibir     |
| Secretos                                | Vault, funciones y GitHub                      | Reservada                | Custodio por definir con DATIC |
| Backend en preproducción                | Render (`control-entes-backend-prueba`), base de prueba | Pública (datos ficticios) | Oficina                |

## 2. Matriz de riesgos [Propuesta]

| Riesgo                                                         | Prob.            | Impacto | Residual | Tratamiento                                  |
| -------------------------------------------------------------- | ---------------- | ------- | -------- | -------------------------------------------- |
| Pérdida o pausa del proyecto en el plan gratuito               | Baja             | Alto    | Medio    | Decidir alojamiento; simulacro               |
| Traslado sin método para las cuentas (identificadores cambian) | Alta (si se migra) | Alto  | Alto     | Ensayo del traslado                          |
| Robo del token por XSS (sin CSP)                               | Baja             | Alto    | Medio    | CSP                                          |
| Contraseñas débiles o filtradas                                | Media            | Medio   | Medio    | Plan de pago; MFA de supervisión             |
| Datos personales sin aviso de privacidad ni acuerdos           | Alta             | Medio   | Alto     | Ley 1581; cifrado del celular                |
| Dependencia de una sola persona para administrar               | Alta             | Alto    | Alto     | Traspaso a cuentas institucionales (§9)      |
| Fallas sin alerta a una persona                                | Media            | Medio   | Medio    | Monitoreo con alertas                        |
| Pérdida de las plantillas (sin respaldo)                       | Baja             | Medio   | Medio    | Incluirlas en la copia                       |
| Un cambio en la base rompe permisos                            | Baja             | Alto    | Bajo     | Mantener pruebas rol por rol y base de prueba |
| Se pierde la frase de cifrado de la copia externa              | Baja             | Alto    | Medio    | Custodio institucional de secretos           |

## 3. Continuidad y recuperación

### 3.1 Lo que hay hoy

Copia **diaria** (14 en el mismo proyecto), copia **externa semanal** cifrada (90 días en GitHub), ZIP de archivos a mano y
restauración probada en el mismo proyecto de prueba con huellas idénticas. **RPO:** hasta 1 día si el proyecto sigue vivo;
hasta unos 7 días si se pierde el proyecto (queda solo la copia externa semanal). Las cuentas y las plantillas no están en
ninguna copia. **RTO: no medido ni acordado.**

### 3.2 Plan de recuperación ante la pérdida del proyecto [Propuesta, no ensayado]

1. Declarar el incidente y avisar a los usuarios.
2. Crear un proyecto nuevo e instalar la base con el `00`.
3. Descargar y descifrar la última copia externa; restaurar datos y archivos.
4. Recrear el primer Super administrador y las cuentas (paso más débil: los identificadores cambian).
5. Configurar Auth, funciones, secretos y tareas; reconstruir la 3.0.
6. Verificar conteos, huellas e integridad de la auditoría, y abrir.
7. Informar qué días de trabajo se perdieron.

### 3.3 Simulacro [Propuesta]

Ejecutar el plan completo en un proyecto de prueba nuevo, midiendo cada paso para obtener un RTO real. Semestral y antes de
la migración. El equipo lo ejecuta y DATIC observa y fija el RTO aceptable.

## 4. Gestión de incidentes de seguridad [Propuesta]

| Paso      | Qué se hace                                                                                                      | Responsable propuesto        |
| --------- | ---------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| Detectar  | Reporte, «Salud del sistema», eslabón roto en la auditoría, avisos de GitHub o Supabase, un usuario que ve lo que no debe | Quien lo vea       |
| Registrar | Fecha, quién reporta y qué se vio, sin copiar datos personales                                                   | Administrador de la app      |
| Contener  | Desactivar la cuenta, quitar el factor MFA, rotar la clave o corregir con un script de emergencia ensayado en prueba | Administrador + desarrollo |
| Evaluar   | Qué datos, de quién y desde cuándo, con la auditoría, los accesos y los eventos de cuentas                       | Desarrollo + DATIC           |
| Notificar | Siempre a DATIC; si hay datos personales, a Jurídica, que decide si se informa a la SIC                          | Responsable del proyecto     |
| Corregir  | Corrección de raíz con prueba que falle sin ella, validada por otra persona o agente                             | Desarrollo                   |
| Cerrar    | Informe corto de causa, alcance y corrección                                                                     | Responsable + DATIC          |

## 5. Gestión de cambios

Lo que ya se hace: todo cambio va en una rama; cuatro comprobaciones obligatorias en verde para unir a `main`; lo valida
alguien **distinto** a quien lo hizo; los cambios de base son scripts numerados, repetibles, con guardas y verificación,
ejecutados **primero en la base de prueba**; la publicación es solo a mano y verifica el sitio; secretos, configuración de
autenticación, borrar datos y conectar la app al backend exigen aprobación expresa de la responsable.

Lo que falta **[Propuesta]**: aprobación humana obligatoria en `main`; un comité de cambios en la Alcaldía (la Oficina para
lo funcional y DATIC para lo técnico); cambios de emergencia con aviso a DATIC y documentados en 1 día hábil.

## 6. Cuentas de usuario: altas, bajas y revisión

### 6.1 Registro público cerrado

El registro público de Supabase Auth está **apagado** en prueba y producción (un intento responde HTTP 422
`signup_disabled`). Las cuentas se crean **solo por invitación**. Defensa en profundidad: toda cuenta nueva nace inactiva y
sin rol; solo el Super administrador con código de dos pasos gestiona cuentas; una cuenta solo se activa por la función
`gestion-cuentas`, que reinicia la contraseña de una cuenta que no nació por invitación; revisión semanal de cuentas
inactivas.

### 6.2 Procedimiento [Propuesta]

| Caso                         | Quién pide                     | Quién aprueba                    | Cómo se hace en la app                     |
| ---------------------------- | ------------------------------ | -------------------------------- | ------------------------------------------ |
| Alta de secretario o director | La dependencia                | Oficina de la Secretaría Privada | «Preparar» y «Activar e invitar»           |
| Alta de enlace, Control Interno o Alcalde | El jefe del área  | Oficina de la Secretaría Privada | «Invitar usuario»                          |
| Cambio de titular            | La dependencia                 | Oficina                          | «Cambiar titular»: la contraseña anterior deja de servir |
| Baja (retiro, traslado)      | Talento Humano o la dependencia | Oficina                         | «Desactivar»: bloquea el ingreso; no se borra la cuenta |
| Pérdida del celular (MFA)    | La persona                     | Administrador                    | Se borra su factor y lo activa de nuevo    |

Revisión **semanal** de cuentas inactivas nuevas (responsable: **Por definir con DATIC en la reunión del 11-dic-2026**) y
**trimestral** de cuentas activas contra la planta de personal.

## 7. Operación diaria [Propuesta]

| Cuándo         | Qué revisar                                                          | Dónde                                  |
| -------------- | -------------------------------------------------------------------- | -------------------------------------- |
| Cada día       | Copia de la noche anterior y errores nuevos                           | Configuración → copias y Salud del sistema |
| Cada día       | Que corrió «mantener activo»                                         | GitHub → Actions                       |
| Cada lunes     | Que la copia externa terminó en verde                                | GitHub → Actions                       |
| Cada semana    | Cuentas inactivas nuevas e integridad de la auditoría                | Cuentas y roles; Auditoría             |
| Cada mes       | Descargar el ZIP de archivos; revisar avisos de Supabase y dependencias | Configuración; panel de Supabase     |
| Cada trimestre | Revisión de cuentas y prueba de restauración en la base de prueba    | App y proyecto de prueba               |

## 8. Registros (logs)

La auditoría encadenada se conserva indefinidamente y no se puede editar ni borrar desde la app. Accesos, eventos del
sistema y eventos de cuentas no tienen borrado automático. La retención de los registros de Supabase y de GitHub está **por
verificar** según el plan contratado; la retención propia se decide con la TRD y Jurídica.

## 9. Traspaso de cuentas a cuentas institucionales [Propuesta, no ejecutado]

Hoy la organización de GitHub y la de Supabase se administran con la cuenta de la responsable del proyecto. Pasos: DATIC
define dos cuentas institucionales y un custodio de secretos; se invitan como dueños en GitHub y Supabase con verificación en
dos pasos; se entregan y rotan los secretos que solo están en un lugar (en especial la frase de cifrado de la copia
externa); se baja la cuenta personal a un rol sin administración.

## 10. Terceros y transferencia internacional

| Proveedor            | Qué hace                                         | Qué datos recibe                                 | Región                         |
| -------------------- | ------------------------------------------------ | ------------------------------------------------ | ------------------------------ |
| Supabase             | Base, autenticación, archivos, funciones         | **Todos** los datos de la app                    | Estados Unidos (East US)       |
| GitHub (Microsoft)   | Código, publicación, tareas y copia externa      | Código público; copia externa **cifrada**        | Por verificar                  |
| Render               | Backend en preproducción                         | Solo datos ficticios de la base de prueba        | Virginia (EE. UU.)             |
| Anthropic (Claude)   | Herramienta de IA usada para **desarrollar** la app | Lo tratado en las conversaciones de desarrollo | Por verificar                  |
| Correo SMTP          | **No configurado** hoy                           | —                                                | Lo define DATIC                |

Si aplica la transferencia internacional de la Ley 1581 y qué documento la ampara lo decide Jurídica.

## 11. Uso de inteligencia artificial y datos de producción

**La app se desarrolló con inteligencia artificial (Claude, de Anthropic, mediante Claude Code) y al funcionar no usa IA:**
ni la 3.0, ni el backend, ni la base llaman a un servicio de IA, y no hay librerías de IA en sus dependencias.

**Cómo se controló el desarrollo:** la construyeron **204 agentes al 9-dic-2026** con papeles separados. Cada cambio lo hace
un agente implementador en una rama; lo valida **otro** agente distinto, que repite las pruebas y busca errores; pasa las
pruebas obligatorias de GitHub; un agente auditor revisa cada bloque como lo haría DATIC; los cambios de base se ejecutan
primero en la base de prueba y luego en producción; y todo queda en GitHub. Ningún agente da por válido su propio trabajo.
Las decisiones, los cambios en Supabase y la publicación los aprueba la responsable.

**Qué vio de producción:** lecturas de solo lectura para verificar el estado antes y después de cada script (conteos,
huellas, tareas programadas, lista de copias, avisos de seguridad). Una lectura de cuentas pudo mostrar correos y nombres de
funcionarios. De los secretos solo vio nombres, nunca valores. Las escrituras en producción se hicieron con autorización de
la responsable y ensayadas antes en la base de prueba.

**Regla propuesta a futuro [Propuesta]:** la IA trabaja solo con la base de prueba y datos ficticios; en producción, solo
conteos y huellas, sin columnas con datos personales; toda ejecución en producción con un ticket de cambio.

## 12. Transferencia de conocimiento y soporte [Propuesta]

| Sesión | Tema                                             | Práctica                                                      |
| ------ | ------------------------------------------------ | ------------------------------------------------------------- |
| 1      | Arquitectura, modelo de datos y permisos         | Recorrer la demo con los 5 roles                              |
| 2      | Instalación desde cero y primer administrador    | Instalar el `00` en un proyecto de prueba nuevo               |
| 3      | Copias, restauración y continuidad               | Simulacro de recuperación                                     |
| 4      | Cambios, pruebas e integración continua          | Un cambio pequeño de punta a punta en una rama                |
| 5      | Backend: estado y plan                           | Levantar el contenedor y la batería de pruebas                |

Soporte (hoy sin acuerdo escrito): primer nivel (uso) en la Oficina de la Secretaría Privada; segundo nivel (técnico,
caídas, cuentas) en DATIC; tiempos de respuesta por acordar.

## 13. Repositorio público

El repositorio es público por decisión de la responsable. Quien lo lea conoce la arquitectura y las políticas, pero no hay
secretos ni datos reales en él: la seguridad depende de RLS y de las funciones que revisan el rol, no de esconder el código.
DATIC decide si sigue público o pasa a privado.

## 14. Glosario

| Término                      | Qué es                                                                                   |
| ---------------------------- | ---------------------------------------------------------------------------------------- |
| RLS                          | Seguridad por fila de PostgreSQL: la base decide qué ve y cambia cada usuario.           |
| `anon` / `authenticated`     | Quien no ha iniciado sesión / quien ya inició sesión.                                    |
| `security definer`           | Función que corre con los permisos de su dueño; por eso revisa el rol por dentro.        |
| `aal2` / MFA / TOTP          | Sesión con contraseña **y** código de dos pasos de una app autenticadora.               |
| Edge Function                | Función del servidor de Supabase escrita en Deno.                                        |
| Vault                        | Bóveda de secretos dentro de la base de Supabase.                                        |
| `service_role`               | Clave que salta la RLS; solo en el servidor, nunca en el navegador.                      |
| Clave publicable             | Clave pública (`sb_publishable_…`); puede ir en la app porque la RLS protege los datos. |
| PWA                          | Aplicación web que se instala en el celular y abre sin conexión.                         |
| RPO / RTO                    | Cuánto dato se puede perder / en cuánto tiempo se recupera el servicio.                  |
| Script numerado              | Archivo `supabase/NN_*.sql` que cambia la base, se puede repetir y se verifica al final. |
