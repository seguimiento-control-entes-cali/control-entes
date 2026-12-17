# Ejecución del script 56 y de la función `respaldo`

Script `supabase/56_copia_incluye_descargas.sql` (md5 `2948065ac9f4454aefc36b29fb827f5e`), validado en
[VALIDACION_SCRIPT_56.md](VALIDACION_SCRIPT_56.md). Ejecutado el 16-dic-2026 por el conector de Supabase, con el encabezado
de comentarios abreviado y el cuerpo igual.

| Comprobación | `control-entes-prueba` | Producción |
|---|---|---|
| Antes: `respaldo_lote` | «antes del 56», solo `postgres` y `service_role` | «antes del 56», solo `postgres` y `service_role` |
| Antes: tablas fuera de la copia | `descargas` | `descargas` |
| Verificación del script | 4 de 4 en `true` | 4 de 4 en `true` |
| Auditoría | 66 | 515 |

## Función `respaldo`

| Base | Estado |
|---|---|
| `control-entes-prueba` | Desplegada desde main (`index.ts` md5 `4422c38b…`, `cifrado.js` md5 `fd7765fb…`), versión 9, `verify_jwt` apagado como antes. Sin sesión y con una clave falsa responde 401. |
| Producción | **Sin desplegar.** El control automático de seguridad lo bloqueó por ser un cambio sobre datos reales; queda a la espera de la aprobación de Erika. Sigue la versión del 11-dic (ezbr `bc0138bc…`), que hace la copia sin `descargas`. |

En la base de prueba no se pudo crear una copia real: la clave de la tarea programada no coincide con la de las funciones
(pendiente conocido desde el 5-dic). La copia anterior está guardada en `datos_privados/funciones-antes-de-desplegar/`.

## Qué queda

1. Desplegar la función en producción cuando Erika lo apruebe.
2. Revisar la copia automática siguiente (11:00 p. m.): formato 3, cifrada, con `descargas` y sin el aviso «Copia SIN descargas».
3. Vuelta atrás: desplegar la versión guardada y, si hace falta, `supabase/consultas/deshacer_56.sql`.
