# Validación del script 54 (permisos mínimos)

Validador independiente, 16-dic-2026, PR #185. Sin conexión a Supabase: todo en PostgreSQL real con PGlite 0.5.15 (motor 18) y los
permisos por defecto de Supabase.

**Veredicto: aprobado con correcciones (ya aplicadas en la rama).** No se encontró nada que la aplicación use hoy y deje de
funcionar.

## Qué se revisó

| Pregunta | Resultado |
| --- | --- |
| Lecturas sin sesión de la 3.0 | Ninguna consulta a tablas antes del ingreso: el perfil se lee con la sesión ya abierta (`frontend/src/datos/supabase/index.ts:175-199`). No usa canales en tiempo real |
| Consulta diaria | Solo llama a `hoy_colombia()` (`scripts/mantener-activo.mjs:19`); sigue funcionando como `anon` |
| Funciones del servidor | Escriben con `service_role`: se probó insertar un evento, anotar el último respaldo y numerar |
| Secuencias | Insertar necesita USAGE, que se conserva; las columnas de identidad no necesitan permiso. UPDATE solo sirve para `setval`, que solo usa la restauración (`scripts/restaurar-respaldo.mjs:123`, como `postgres`) |
| Vistas `security_invoker` | Las 3 se consultan con sesión como antes |
| `search_path` fijo | Las 11 funciones califican todo con esquema (`public.`, `auth.`); funcionan incluso con `search_path` vacío |
| Quitar EXECUTE de los disparadores | PostgreSQL lo revisa al crear el disparador, no al dispararlo; comprobado con la dependencia, Control Interno y el Super administrador |
| Backend | `ce_app` actuando como `authenticated` consulta y no puede vaciar tablas. El código no usa TRUNCATE, LOCK TABLE ni `setval` |
| Permisos por columna | `descargas` (INSERT de depósito y ruta) y `eventos_sistema` (UPDATE de revisado) no cambian |
| Base como producción (sin 24 ni 37) y como prueba (con los dos) | Correcto en las dos; repetido, igual |
| Repetir los scripts 12 a 53 después del 54 | Mismo resultado que sin el 54, uno por uno. Los que reemplazan alguna de las 11 funciones le quitan el `search_path`: se repite el 54 |

## Errores hallados y corregidos

1. **La reversa no devolvía el estado anterior:** olvidaba los permisos de `authenticated` en las 3 vistas. Ahora la prueba compara
   todos los permisos (tablas, vistas, columnas, secuencias, por defecto y funciones) antes y después: iguales.
2. **El script confirmaba sin comprobar que los permisos se hubieran quitado.** REVOKE no quita lo que otorgó un rol distinto del
   dueño, y no da error. Ahora se detiene y deshace todo; la lectura previa (4) lo muestra antes.
3. **Afirmación inexacta sobre `service_role`:** sin los permisos por defecto de Supabase (otro servidor PostgreSQL) perdía EXECUTE
   sobre las 11 funciones. Ahora se le otorga de forma expresa, como en los scripts 43, 50 y 51.
4. La prueba no cubría `service_role`, `ce_app`, la base de producción, los permisos por columna, las secuencias nuevas ni la
   repetición de un script anterior. Agregados.
5. **Dos pruebas del backend fallaban con el 54** (`backend/tests/integracion/test_rol_aplicacion.py`): daban por hecho que `ce_app`
   podía ejecutar las funciones de disparador. Ajustadas al permiso nuevo (ninguna ejecutable, ni como `authenticated`), con un caso más:
   `ce_app` no vacía ninguna tabla.

## Pruebas

- `tests/permisos-minimos-54.test.mjs`: 206 verificaciones. Sobre la base sin el 54 falla («anon no lee config»).
- 20 mutaciones propias (17 del script y 3 de la reversa): 20 detectadas. Las 17 del script se repitieron quitando la consulta de
  verificación final: una (`search_path` vacío) no se detectaba; se agregó la comprobación y ahora se detectan las 17.
- `instalador`: 63. `integridad-planes-50`: 503. Huella del esquema al día. La batería completa corre en GitHub Actions.

## Por verificar en Supabase

- Que la lectura previa (4) salga sin filas en las dos bases: dueño `postgres` y permisos otorgados por el dueño. Si no, el script
  no cambia nada.
- Guardar el resultado de la lectura previa (1) antes de ejecutar: la reversa repone lo que instalan los scripts con los permisos
  por defecto, y esa lista es la referencia del estado real.
- Después, en la aplicación: ingresar, abrir Centro de mando y planes, y registrar un cambio.

## Observaciones que el 54 no resuelve

- Las funciones nuevas que cree `postgres` siguen naciendo ejecutables por `anon` y `authenticated`: cada script debe quitarlo.
- `authenticated` conserva INSERT, UPDATE y DELETE en tablas donde la app solo lee (por ejemplo `cuentas_eventos` e
  `historico_cargas`); hoy lo impide la RLS, que no tiene políticas para esas órdenes.
- Los permisos por defecto de `supabase_admin` no se tocan (`postgres` no puede cambiarlos).
