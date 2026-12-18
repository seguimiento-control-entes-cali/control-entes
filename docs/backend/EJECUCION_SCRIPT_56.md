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
| Producción | **Desplegada** el 17-dic-2026 a las 6:39 a. m. de Colombia (11:39 UTC), con la aprobación expresa de Erika, desde main (mismos `index.ts` md5 `4422c38b…` y `cifrado.js` md5 `fd7765fb…`): versión 9 → 10, `verify_jwt` apagado como antes, ezbr `900aaa87…`, **igual a la de prueba**. Sin sesión y con una clave falsa responde 401; `/v3/` responde 200. La versión anterior (ezbr `bc0138bc…`, de f023549) está guardada en `datos_privados/funciones-antes-de-desplegar/respaldo_f023549_bc0138bc/`. |

En la base de prueba no se pudo crear una copia real: la clave de la tarea programada no coincide con la de las funciones
(pendiente conocido desde el 5-dic). La copia anterior está guardada en `datos_privados/funciones-antes-de-desplegar/`.

## Qué queda

1. Hecho: función desplegada en producción (17-dic-2026).
2. Por verificar: revisar la copia automática siguiente (11:00 p. m.): formato 3, cifrada, con `descargas` y sin el aviso «Copia SIN descargas».
   Verificado el 18-dic-2026: la copia del 17-dic 11 p. m. (respaldo_2026-12-17_2300.json.gz, 416 KB) salió cifrada, con descargas (0 filas) y sin aviso; evento 26 info.
3. Vuelta atrás: desplegar la versión guardada y, si hace falta, `supabase/consultas/deshacer_56.sql`.
