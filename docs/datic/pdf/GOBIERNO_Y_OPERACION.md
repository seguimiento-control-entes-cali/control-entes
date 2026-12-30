# Gobierno y operación · Control de Entes

Expediente técnico para DATIC · Estado al 29 de diciembre de 2026. Marco de gobierno y operación: activos, continuidad,
cambios, cuentas, registros y uso de inteligencia artificial.

## 1. Inventario de activos de información

Clasificación según la Ley 1712 de 2014.

| Activo                                 | Dónde vive                                                                           | Clasificación               | Responsable                         |
| -------------------------------------- | ------------------------------------------------------------------------------------ | --------------------------- | ----------------------------------- |
| Base de datos de producción            | Supabase (29 tablas)                                                                 | Pública clasificada         | Oficina de la Secretaría Privada    |
| Archivos (PDF, documentos, plantillas) | Supabase Storage, depósitos privados                                                 | Pública clasificada         | Cada dependencia; custodia: Oficina |
| Copias diarias (14)                    | Depósito `respaldos` del mismo proyecto                                              | Igual que la base           | Oficina                             |
| Copia externa cifrada (90 días)        | GitHub Actions                                                                       | Igual que la base (cifrada) | Oficina; custodio de la frase       |
| Cuentas y factores MFA                 | Supabase Auth                                                                        | Pública clasificada         | Super administrador                 |
| Repositorio de código                  | GitHub (organización `seguimiento-control-entes-cali`), sin datos reales ni secretos | Interna                     | Oficina                             |
| Secretos                               | Vault, funciones y GitHub                                                            | Reservada                   | Oficina                             |
| Backend real                           | Render (`control-entes-backend`), base de producción por el rol `ce_app`              | Pública clasificada         | Oficina                             |
| Backend de ensayos                     | Render (`control-entes-backend-prueba`), base de prueba                              | Pública (datos ficticios)   | Oficina                             |
| Correo de los avisos de vencimiento    | Cuenta institucional (Google Workspace); su contraseña de aplicación, en los secretos de las funciones | Reservada (la contraseña)   | Oficina                             |

## 2. Continuidad y recuperación

Copia **diaria** cifrada (14 en el mismo proyecto), copia **externa semanal** cifrada (90 días en GitHub) y
restauración probada en el mismo proyecto de prueba con huellas idénticas. **RPO:** hasta 1 día.

## 3. Gestión de cambios

Lo que ya se hace: todo cambio va en una rama; cuatro comprobaciones obligatorias en verde para unir a `main`; lo valida
alguien **distinto** a quien lo hizo; los cambios de base son scripts numerados, repetibles, con guardas y verificación,
ejecutados **primero en la base de prueba**; la publicación verifica el sitio; secretos, configuración de
autenticación, borrar datos y conectar la app al backend exigen aprobación expresa de la responsable.

## 4. Cuentas de usuario

### 4.1 Registro público cerrado

El registro público de Supabase Auth está **apagado** en prueba y producción (un intento responde HTTP 422
`signup_disabled`). Las cuentas se crean **solo por invitación**. Defensa en profundidad: toda cuenta nueva nace inactiva y
sin rol; solo el Super administrador con código de dos pasos gestiona cuentas; una cuenta solo se activa por la función
`gestion-cuentas`, que reinicia la contraseña de una cuenta que no nació por invitación.

## 5. Registros (logs)

La auditoría encadenada se conserva indefinidamente y no se puede editar ni borrar desde la app. Accesos, eventos del
sistema y eventos de cuentas no tienen borrado automático.

## 6. Uso de inteligencia artificial y datos de producción

**La app se desarrolló con inteligencia artificial (Claude, de Anthropic, mediante Claude Code) y al funcionar no usa IA:**
ni la 3.0, ni el backend, ni la base llaman a un servicio de IA, y no hay librerías de IA en sus dependencias.

**Cómo se controló el desarrollo:** la construyeron **270 agentes al 17-dic-2026** con papeles separados. Cada cambio lo hace
un agente implementador en una rama; lo valida **otro** agente distinto, que repite las pruebas y busca errores; pasa las
pruebas obligatorias de GitHub; un agente auditor revisa cada bloque; los cambios de base se ejecutan
primero en la base de prueba y luego en producción; y todo queda en GitHub. Ningún agente da por válido su propio trabajo.
Todas las decisiones del desarrollo se tomaron bajo la supervisión de la responsable de la aplicación, que aprobó cada
cambio en Supabase y cada publicación.

**Qué vio de producción:** lecturas de solo lectura para verificar el estado antes y después de cada script (conteos,
huellas, tareas programadas, lista de copias, avisos de seguridad). De los secretos solo vio nombres, nunca valores. Las escrituras en producción se hicieron con autorización de
la responsable y ensayadas antes en la base de prueba.
