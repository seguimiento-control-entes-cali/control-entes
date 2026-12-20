# Validación del PR #242 · histórico de la 3.0 con lectura condicional (`ETag` / 304)

Validador: agente distinto del implementador (20-dic-2026). Rama `perf/historico-app-por-vigencia`, commit del implementador
7418a8a. No se ejecutó nada en Supabase ni en Render; solo datos ficticios en PostgreSQL 17.12 local.

**Veredicto: VALIDADO CON CORRECCIONES.** En el servidor no se encontraron errores: nadie recibe la lista de otro y todo
cambio probado se ve en la siguiente lectura. En la 3.0 se corrigieron dos casos en que la lista seguía en memoria
después de salir y un error anterior al PR que dejaba ver lo consultado por la cuenta anterior.

## 1. Hallazgos corregidos

**H-1 (bajo) · La lista podía quedar en memoria después de salir.** Si la respuesta llegaba después de oprimir «Salir», o
si una pantalla la pedía mientras se cerraba la sesión, se guardaba de nuevo. No se mostraba a otra persona (el servidor
compara la etiqueta con lo que ve la cuenta nueva), pero contradecía «al salir no queda nada». Corrección: lo pedido antes
de olvidar ya no se guarda (`frontend/src/datos/api/cliente.ts:138-143`) y se olvida antes y después de cerrar la sesión,
también si el cierre falla (`olvidandoAlSalir`, `frontend/src/datos/index.ts`). Dos pruebas, que fallaban sin la corrección.

**H-2 (alto, anterior al PR y sin relación con el backend) · La cuenta siguiente veía lo consultado por la anterior.** La
app solo borraba sus consultas al oprimir «Salir». Si la sesión vencía o se cerraba en otra pestaña y entraba otra persona
en la misma pestaña, el histórico de la primera seguía hasta 5 minutos (`staleTime`). La prueba lo demostró en la demo:
`expected { filas: [ …(2568) ], …(1) } to be undefined`. Corrección: al cambiar la cuenta (o quedar sin ella) se borra todo
lo consultado, y la pantalla se arma de nuevo, sin filtros ni formularios de la otra persona
(`frontend/src/app/App.tsx:33-44`, `:127`). Está en la 3.0 publicada: se corrige cuando se publique.

## 2. Qué se comprobó

| Riesgo | Resultado |
|---|---|
| Etiqueta de otra cuenta, cambio de dependencia o de rol con la misma cuenta | 200 con la lista que le toca (prueba nueva de integración) |
| Administrador sin segundo factor (aal1) o cuenta desactivada, con la etiqueta correcta | 403: el permiso se revisa antes (`rutas.py:216`) |
| ¿La huella incluye usuario o rol? | No, y no hace falta: se calcula con la RLS de quien pide (`repositorio_bd.py:112`) y solo coincide si ve las mismas filas y los mismos cierres. Con asunto oculto (P-09) no hay etiqueta |
| Borrar e insertar con el mismo `id` (restauración), cierres cambiados, filas borradas | 200 con lo nuevo |
| `select … for update`, cambio sin confirmar, `VACUUM (FREEZE)` | 304: nada visible cambió |
| Cambio confirmado entre las consultas (READ COMMITTED) | La huella se lee antes que las filas (`repositorio_bd.py:233`): a lo sumo se baja una vez de más. Prueba nueva del orden |
| Cambio del código del servidor | La consulta va en la huella; los días hábiles dependen de subir `VERSION_DE_LOS_CIERRES` a mano (`modelos.py:261`). Prueba nueva: falla si el resultado cambia sin subirla |
| Lista compartida entre pantallas | Con la lista congelada, los cálculos y las pruebas de todas las pantallas pasan (35 archivos, 151 pruebas): nadie la modifica |
| Backend caído con la lista en memoria; 304 que nadie pidió | Va a Supabase; no se muestra la recordada (dos pruebas nuevas) |
| `W/"…"`, varias etiquetas, `*`, CORS | Pruebas del implementador revisadas; si un intermediario altera la etiqueta, se baja completa |
| `aceptadas.json` | Legítimos: el paso nuevo tiene los mismos perfiles y reglas (T-02, T-11) que los otros tres pasos de `historico.radicados`; la regla T-11 solo admite `cerradaApp: false` |

## 3. Costo (local, administrador, mediana)

| Filas | Lista completa | 304 | Huella sola (sin RLS) |
|---|---|---|---|
| 3.651 | 90,8 ms | 19,3 ms | 4,2 ms |
| 36.510 | 1.126,2 ms | 57,6 ms | 38,9 ms |
| 120.000 | 3.430,8 ms | 198,0 ms | 115,3 ms |

La huella agrega entre 3 % y 5 % a la primera lectura y ahorra entre 79 % y 95 % en las siguientes.

## 4. Mutaciones propias: 15 de 15 detectadas

Servidor: `xmax` en vez de `xmin` (solo la detecta la prueba nueva), huella con conteo y máximo, huella después de las filas,
cierres solo por conteo, `ETag` sin exponer, un festivo cambiado. 3.0: guardar respuestas de antes de salir, no olvidar al
final, no olvidar sin sesión, aceptar un 304 no pedido, no preguntar, mostrar la recordada si falla, no borrar al cambiar de
cuenta, conservar la pantalla de la otra cuenta (no se detectaba; se agregó la comprobación), un cálculo que ordena la lista.

## 5. Queda abierto

* Si la sesión vence sin «Salir», la copia de `cliente.ts` sigue en memoria hasta la siguiente petición. No se muestra a
  nadie. La app de esta rama **no tiene** cierre por inactividad. La rama `fix/seguridad-app-10dic` sí, y llama a `salir('local')`: el
  envoltorio perdía ese argumento en silencio; ahora lo pasa (prueba nueva).
* Si la base se restaura a un momento anterior (copia física), PostgreSQL vuelve a usar números de transacción: en teoría
  una pestaña abierta desde antes podría recibir un 304 equivocado. Muy improbable; se resuelve recargando la página.
* **Por verificar** en Render: que su intermediario deje pasar `If-None-Match`, `ETag` y el 304, y los 240 usuarios en modo
  `condicional`. La primera lectura de cada sesión sigue costando lo mismo.
