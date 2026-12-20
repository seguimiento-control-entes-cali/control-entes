# Despliegue de `gestion-cuentas` (PR #240) en prueba y en producción

La función `gestion-cuentas` con los cambios del PR #240 (unido en `main` 793019c) se desplegó el 20-dic-2026 primero en
`control-entes-prueba` y, después de las comprobaciones de §2.1, en **producción**. Las dos bases corren el mismo paquete.
Validación previa del código, hecha por otro agente: [VALIDACION_PR_240.md](VALIDACION_PR_240.md).

**De dónde sale cada dato.** Las huellas de los archivos se recalcularon sobre el repositorio. El resultado de la ejecución
del robot se leyó en GitHub. Lo leído en Supabase (versión, huella `ezbr`, archivos descargados, respuestas 401, conteos y
comprobaciones con cuentas ficticias) lo hizo y lo anotó el coordinador; quien escribe este registro no entró a Supabase.

## 1. Qué se desplegó

| Dato | `control-entes-prueba` | Producción |
|---|---|---|
| Fecha | 20-dic-2026 | 20-dic-2026, con la autorización de la responsable |
| Versión de la función | v2 → **v3** | v9 → **v10** |
| Huella del paquete en Supabase (`ezbr`) | `d344b179…` | `d344b179…` (igual a la de prueba) |
| `verify_jwt` | `false`, como antes (la función valida la sesión por su cuenta) | `false` |

| Archivo | SHA-256 |
|---|---|
| `index.ts` | `5d4d19196643575f8fa3ba0f6ad22b876faa41ae682e8925771f73c1dc1ee364` |
| `reglas.js` | `38bdecd94a00875d7f4c95255c1a833d2a4860395cf51c85bf2ee7b5a5711c43` |

## 2. Qué se comprobó

### 2.1 En `control-entes-prueba`

| Comprobación | Resultado |
|---|---|
| Las dos huellas son las de `supabase/functions/gestion-cuentas/` en `main` (793019c y f4bbd33) | Iguales (`sha256sum`) |
| Los archivos descargados de Supabase después de desplegar | Idénticos al repositorio |
| Llamada sin sesión y con un token inventado | 401 las dos |
| Comprobaciones **1 a 9** de [VALIDACION_PR_240.md](VALIDACION_PR_240.md) §5, con cuentas ficticias | Las 9 correctas |
| Comprobación **10**: robot de la app real completo (sin backend), con la función nueva | Correcto: ejecución 50624066906, `main` 85ac0b8 |
| Comprobación **10**: cadena de auditoría, leída **después** de las comprobaciones y del robot | 1.713 registros (el último, 20-dic-2026 12:19:30 UTC, durante el robot), 0 eslabones rotos y 0 huellas distintas |

Se usaron tres cuentas ficticias (`pr240.admin`, `pr240.ci` y `prueba.pr240.b`). Quedaron inactivas y bloqueadas, y sus
claves se borraron.

### 2.2 En producción

| Comprobación | Resultado |
|---|---|
| Llamada sin sesión y con un token inventado | 401 las dos |
| Dirección de la aplicación (`/v3/`) | 200 |
| Función instalada, leída después de desplegar | Versión 10, `ezbr` `d344b179…`, `verify_jwt` `false` |
| Auditoría y cuentas activas, antes y después | Sin cambio: 550 registros y 4 cuentas activas; después, 0 eslabones rotos y 0 huellas distintas |

En producción **no** se ensayó ninguna acción sobre cuentas: son cuentas reales.

## 3. Por verificar

1. Un caso real en producción: invitar, activar o cambiar el titular de una cuenta cuando haga falta.
2. Por qué el número de versión en producción era 9: el último despliegue anotado antes de este (8-dic-2026) la dejó en 8.

## 4. Cómo volver atrás

Desplegar de nuevo, con `verify_jwt` en `false`, los dos archivos de la versión anterior (`ezbr` `b7d33477…`). Para
producción están guardados en `datos_privados/funciones-antes-de-desplegar/gestion-cuentas_9a55415_b7d33477/` (fuera de
GitHub). También se sacan del repositorio con `git show 9a55415:supabase/functions/gestion-cuentas/<archivo>`:

| Archivo | SHA-256 (comienzo) |
|---|---|
| `index.ts` | `e357fd141c92317d…` |
| `reglas.js` | `3d27dba5e71356e2…` |

El código es el que entró con el PR #113 (`main` b86071c). Entre b86071c y 9a55415 solo cambió un comentario de `index.ts`,
por eso la huella de ese archivo es distinta en b86071c (`668a99621f669b98…`); `reglas.js` es igual en los dos.
