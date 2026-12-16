# Validación del script 55

Validador independiente, 16-dic-2026, PR #192. Sin conexión a Supabase: PGlite (con los permisos por defecto de Supabase, en las dos
formas de base) y PostgreSQL 17.12 local con `postgres` sin ser superusuario.

**Veredicto: aprobado.** El script no cambió: md5 `5d8395837724f7451cf6f01bcd2a1ecf`. Las correcciones son de pruebas y documentos.

## Parte A · dependencia del hallazgo

| Pregunta | Resultado |
| --- | --- |
| ¿Se puede cambiar algo más que la dependencia vacía? | No. Se probó columna por columna, en las dos bases. Tampoco con upsert ni con una actualización de varias filas (si una no cumple, no se guarda ninguna) |
| `updated_at` escrito a mano | Lo reemplaza `pm_touch`: queda la fecha real |
| Super administrador sin segundo factor, cuenta inactiva, alcalde, dependencias | No cambian ninguna fila; la guarda sola también los rechaza |
| `ce_app` actuando como `authenticated` | Misma regla que la API |
| `pm_importar` y las funciones del módulo | No pasan por la regla nueva, igual que con el 50: ninguna asigna la dependencia de un hallazgo que ya existe |
| Dos personas a la vez | La segunda espera el candado de la fila y ve la dependencia ya puesta: se rechaza (por diseño de PostgreSQL; no ensayado con dos sesiones) |
| Auditoría | Una fila por cambio, con quién lo hizo; cadena íntegra |
| Permisos nuevos para la dependencia | Con acciones en el hallazgo: ninguno. Sin acciones: ve el plan y ese hallazgo, y no puede cambiar nada |

**Observación:** completar es definitivo. Un hallazgo validado no se devuelve (`40:265`), así que una elección equivocada (posible
solo si hay acciones de varias dependencias, o ninguna) se corrige en el SQL Editor. Quedó escrito en `SCRIPT_55.md`.

## Parte C · funciones nuevas

| Pregunta | Resultado |
| --- | --- |
| ¿La forma es correcta? | Es la que recomienda Supabase: PUBLIC sin esquema; `anon` y `authenticated` en `public` ([documentación](https://supabase.com/docs/guides/database/functions)) |
| ¿Cambia algo existente? | No: los permisos por defecto solo valen para lo que se cree después. El script lo comprueba en `public` |
| Extensiones | En PostgreSQL 17.12, `pgcrypto` y `citext` instaladas después por `postgres` quedan a nombre del superusuario y abiertas, como antes. Supabase también las crea con su superusuario ([supautils](https://github.com/supabase/supautils)) |
| Tipos que crean funciones (rangos) | Siguen funcionando para todos |
| cron, net, storage, auth, graphql | Lo que crean sus propios roles no cambia. Lo que `postgres` cree ahí nace cerrado |
| Panel de Supabase | Una función creada allí como `postgres` nace cerrada. Un gancho de Auth necesita su permiso para `supabase_auth_admin`. La opción «Automatically expose new tables and functions» podría volver a abrir `anon` y `authenticated`: no encenderla (efecto exacto por verificar) |
| `service_role` | Conserva la ejecución en `public`; en otro esquema necesita permiso expreso |
| 55 antes del 42 y 42 antes del 55 | Mismos permisos en todas las funciones, en las dos bases |
| Instalador 00 en una base vacía | Mismos permisos que sin el 55, con y sin los permisos por defecto de Supabase |

En la comunidad de Supabase hubo un reporte de que quitar PUBLIC no surtía efecto en un proyecto alojado
([discusión 45329](https://github.com/orgs/supabase/discussions/45329)); el equipo respondió que debe hacerse de forma global, como
aquí. Si aun así no funcionara, el ensayo del propio script lo detecta y deshace todo.

## Ejecución, reversa y lectura previa

En PostgreSQL 17.12 con `postgres` sin ser superusuario: lectura previa correcta, 7 de 7 en true, repetido igual, la huella de permisos
no cambia, la fila de `supabase_admin` queda intacta y la reversa deja los permisos por defecto idénticos. Las palabras `drop` y
`truncate` no aparecen en ningún archivo que se ejecuta.

## B · PDF sueltos

Bien descartada: borrar exige una carrera que la política no puede cerrar, y el código de Storage citado existe
(`src/storage/object.ts`, autoriza y después borra como superusuario). El ensayo de la carrera no se repitió. `pdf_sueltos.sql` es solo
un `select`, cubre las tres columnas con rutas y, ante la duda, conserva.

## Errores hallados y corregidos

1. **El 55 dejaba ciegas pruebas de otros scripts.** Las del 43, 45, 48 y 51 a 54 partían de una base que ya tenía el 55, donde toda
   función nace cerrada. Con el 48 sin su `revoke`, la prueba pasaba. Ahora parten de la base sin el 55 y la detectan. Así, la del 45 vuelve
   a su caso original (función abierta a PUBLIC) sin el permiso añadido a mano.
2. **La prueba del 55 no notaba cuatro cosas:** que se pudiera cambiar de paso una columna no listada, que la consulta de sueltos
   perdiera las rutas reemplazadas o el día de espera, y que propusiera una dependencia con acciones sin asignar. Corregidas.

La prueba del backend (`test_planes_escrituras_api.py`) sigue probando lo que debía: una dependencia puesta no se cambia ni se quita, y
además las reglas nuevas.

## Mutaciones

31 propias, sobre las dos bases y sin la consulta final del script: con las pruebas originales sobrevivían al menos 4; con las corregidas, se detectan las 31.

## Qué mirar antes de producción

- Ejecutar cada consulta de la lectura previa **por separado**.
- (1) «la del 50», disparador `O`, `security_definer` falso. Producción: 5 validados sin dependencia. (2) Guardar la huella. (3) Ninguna
  fila «(todos los esquemas)» de `postgres`.
- Después: 7 en true, la misma huella de permisos y `/v3/` funcionando.
- Regla nueva: todo script que cree una función para la app le da `grant execute … to authenticated`.

**Por verificar:** el paso real en Supabase y, en la 3.0, la pantalla para completar la dependencia (no está hecha).

## Hallazgo ajeno al 55: una prueba del monitor falla a veces

En GitHub (commit `185bef6`) falló una vez `test_monitor_cadena_bd.py::test_cadena_integra_no_apaga_y_cadena_alterada_apaga_el_grupo_que_escribio`,
de B-53. La causa está en `Monitor.revisar` (`backend/src/control_entes/core/monitor.py:311-331`): si dos revisiones esperan la misma
lectura del disco, la primera deja `_disco_en_curso` en nulo y la segunda falla con `AttributeError`, que se trata como «estado
ilegible» y apaga todos los grupos hasta la revisión siguiente. La prueba lo provoca al llamar `revisar()` mientras corre la
revisión periódica. En el servidor solo revisa esa tarea, así que hoy no ocurre. No se corrigió aquí: conviene un cambio aparte, con
su prueba, en el que cada revisión conserve su propia referencia a la lectura.
