# Despliegue de `gestion-cuentas` (PR #240) en la base de prueba

La función `gestion-cuentas` con los cambios del PR #240 (unido en `main` 793019c) se desplegó el 20-dic-2026 **solo en
`control-entes-prueba`**. **Producción NO está desplegada**: sigue con la versión anterior. Validación previa del código,
hecha por otro agente: [VALIDACION_PR_240.md](VALIDACION_PR_240.md).

**De dónde sale cada dato.** Las huellas de los archivos se recalcularon para este documento sobre el repositorio. Lo leído
en Supabase (número de versión, huella `ezbr`, archivos descargados y respuestas 401) lo hizo y lo anotó el coordinador al
desplegar; quien escribe este registro no entró a Supabase.

## 1. Qué se desplegó

| Dato | Valor |
|---|---|
| Proyecto | `control-entes-prueba` (datos ficticios) |
| Fecha | 20-dic-2026 |
| Versión de la función | v2 → **v3** |
| Huella del paquete en Supabase (`ezbr`) | `d344b179…` |
| `verify_jwt` | `false`, como antes (la función valida la sesión por su cuenta) |
| `index.ts` (SHA-256) | `5d4d19196643575f8fa3ba0f6ad22b876faa41ae682e8925771f73c1dc1ee364` |
| `reglas.js` (SHA-256) | `38bdecd94a00875d7f4c95255c1a833d2a4860395cf51c85bf2ee7b5a5711c43` |

## 2. Qué se comprobó

| Comprobación | Resultado |
|---|---|
| Las dos huellas son las de `supabase/functions/gestion-cuentas/` en `main` (793019c y f4bbd33) | Iguales (`sha256sum`, 20-dic-2026) |
| Los archivos descargados de Supabase después de desplegar | Idénticos al repositorio |
| Llamada sin sesión | 401 |
| Llamada con un token inventado | 401 |

Esto prueba que la versión correcta está instalada y que rechaza a quien no tiene sesión. **No prueba todavía que las
acciones sobre cuentas funcionen** en Supabase real.

## 3. Qué falta

1. Las **10 comprobaciones** de [VALIDACION_PR_240.md](VALIDACION_PR_240.md) §5, con cuentas ficticias: **pendientes**. De
   la primera solo está hecha la parte «sin sesión: 401»; faltan los dos rechazos 403. La décima incluye el robot E2E completo.
2. **Producción**: solo después de lo anterior y con la aprobación de la responsable. Antes, guardar la versión que esté en uso.

## 4. Cómo volver atrás (en prueba)

Desplegar de nuevo, con `verify_jwt` en `false`, los dos archivos de la versión anterior (`ezbr` `b7d33477…`). Se sacan del
repositorio con `git show 9a55415:supabase/functions/gestion-cuentas/<archivo>`:

| Archivo | SHA-256 (comienzo) |
|---|---|
| `index.ts` | `e357fd141c92317d…` |
| `reglas.js` | `3d27dba5e71356e2…` |

El código es el que entró con el PR #113 (`main` b86071c). Entre b86071c y 9a55415 solo cambió un comentario de `index.ts`,
por eso la huella de ese archivo es distinta en b86071c (`668a99621f669b98…`); `reglas.js` es igual en los dos.
