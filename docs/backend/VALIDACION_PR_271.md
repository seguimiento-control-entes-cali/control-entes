# Validación del PR #271 (ajustes del 28-dic-2026)

Validador distinto al implementador. 28-dic-2026. Rama `fix/ajustes-28dic`, commit validado f9b2b4f (al día con
`origin/main` da9e954: `git merge-base --is-ancestor` correcto, sin conflictos ni marcas `<<<<<<<`).
Nada se ejecutó en Supabase: todo en PGlite 0.5.15 (`CE_PGLITE` = `pruebas-ramas/validar-268/frontend`).

## Veredicto

**APROBADO, sin correcciones.** Las dos partes hacen lo que dicen, el instalador real (`00`) no cambia y las lecturas
previas de mañana dan el estado correcto sin escribir nada.

## 1. `scripts/generar-instalador.mjs`

- `SIN_INSTALAR_EN_PRODUCCION` queda solo con el 24 (`scripts/generar-instalador.mjs:38`); el 37 sale de la lista
  porque se ejecutó en producción el 27-dic-2026.
- `generar({ comoProduccion, tambienSin })` (`:47-49`): `tambienSin` solo agrega exclusiones; sin argumentos el
  resultado es el de siempre.
- `00_instalar_todo.sql` sin cambio: `git diff origin/main HEAD -- supabase/00_instalar_todo.sql` vacío;
  `node scripts/generar-instalador.mjs --revisar` → «supabase/00_instalar_todo.sql está al día»; `generar()` es igual
  byte a byte al archivo. `generar({ comoProduccion: true })` trae el 37 y no el 24; con `tambienSin: ['37']` no lo trae.
- Quién depende de la lista (búsqueda en `.mjs/.cjs/.js/.yml`): `scripts/empaquetar-entrega.mjs:747` (texto del LEEME
  actualizado en `:563`), `tests/e2e/app-real/supabase-local.mjs:15,35,50,103` (`APARTE_DEL_INSTALADOR` y el plan
  quitan el 37 del instalador para instalarlo aparte y después, sin duplicarlo), `tests/instalar-como-produccion.test.mjs`,
  `tests/e2e-supabase-local.test.mjs:98-100` y `tests/copia-descargas-56.test.mjs:249`. Todas pasan (ver §4).

## 2. Reversas y lecturas previas del 62 y el 63

- `deshacer_62.sql:21-55`: reemplaza `req_correccion_guard` por una versión reducida que solo protege las 4 columnas
  de la corrección (rechaza el UPDATE a mano y las vacía en el INSERT), deja el disparador ACTIVO (lo enciende si una
  reversa vieja lo apagó) y quita el permiso de la app sobre `corregir_requerimiento`. No borra columnas ni datos.
- `deshacer_63.sql:17-24`: enciende (no apaga) `trg_req_z63_reapertura` y quita el permiso de `reabrir_requerimiento`.
- Las dos lecturas previas agregan «revertido (deshacer_6x)» y exigen el permiso de `authenticated` para «con el 6x».

Comprobación propia (script aparte, no en el repositorio): cada lectura previa se corrió dentro de
`begin transaction read only … rollback` y, además, con una huella (filas de requerimientos, conteo de auditoría,
permisos de las funciones de `public` y estado de los disparadores) igual antes y después. Resultado real:

| Base | lectura_previa_62 | lectura_previa_63 | lectura_previa_64 |
|---|---|---|---|
| Como producción hoy (00 sin 24, 63 ni 64; con 37 y 62) | con el 62 | **antes del 63** | antes del 64 |
| + 63 | con el 62 | **con el 63** | antes del 64 |
| + 64 | con el 62 | con el 63 | con el 64 |
| + deshacer_63 | — | revertido (deshacer_63) | — |
| + deshacer_62 | revertido (deshacer_62) | — | — |
| Función del 63 renombrada (a medias) | — | A MEDIAS (sin error) | — |
| Función del 62 renombrada (a medias) | A MEDIAS (sin error) | — | — |
| Sin 62 ni 63 | antes del 62 | antes del 63 | — |

Ninguna lectura previa cambió la huella. `has_function_privilege` con una firma inexistente no llegó a evaluarse en
los casos «a medias» (no dio error).

Seguridad de la guarda reducida del 62 tras la reversa: igual a la completa (`62_corregir_requerimiento.sql:97-118`)
salvo los ocho datos corregibles; conserva `search_path = ''`, los permisos solo para `service_role` y el paso libre
sin usuario o con `req.corregir = '1'` (el mismo de la versión completa, no se amplía). Tras la reversa, el Super
administrador vuelve a cambiar los datos directo, sin motivo, como antes del 62: es el efecto buscado y solo ocurre con
el «sí» de Erika. Al volver a ejecutar el 62 regresa la guarda completa (lo comprueba
`tests/corregir-requerimiento-62.test.mjs`).

## 3. Mutaciones propias (9/9 detectadas; archivos restaurados, `git status` limpio)

| # | Mutación | Prueba que falla |
|---|---|---|
| M1 | lectura_previa_63 sin exigir el permiso de `authenticated` en «con el 63» | reabrir-63: «lectura previa tras la reversa» |
| M2 | deshacer_63 vuelve a `disable trigger` | reabrir-63: «la reversa quita el permiso y deja la guarda activa» |
| M3 | guarda reducida del 62 sin `correccion_motivo` en la comparación | corregir-62: «escribir a mano una columna… se rechaza» |
| M4 | guarda reducida del 62 sin vaciar motivo y persona en el INSERT | corregir-62: «al registrar uno nuevo… quedan vacías» |
| M5 | el 37 de nuevo en `SIN_INSTALAR_EN_PRODUCCION` | instalar-como-produccion: «el único script…» |
| M6 | `generar` ignora `tambienSin` | instalar-como-produccion: «tambienSin quita solo lo pedido» |
| M7 | el plan del robot deja el 37 también dentro del instalador | e2e-supabase-local |
| M8 | deshacer_62 da el permiso en vez de quitarlo | corregir-62: «la reversa quita el permiso…» |
| M9 | lectura_previa_62 «revertido» con el permiso puesto | corregir-62: «lectura previa tras la reversa» |

## 4. Pruebas repetidas

- `node tests/corregir-requerimiento-62.test.mjs` → «OK script 62: 129 verificaciones».
- `node tests/reabrir-requerimiento-63.test.mjs` → «OK script 63: 156 verificaciones».
- `node tests/instalar-como-produccion.test.mjs` → «40 verificaciones OK».
- `node tests/e2e-supabase-local.test.mjs` → «116 comprobaciones OK».
- `npm run formato:revisar` → «All matched files use Prettier code style!»; `npm run lint` → código de salida 0.
- `npm test` con `CE_PGLITE` (en f9b2b4f): «Todas las pruebas pasaron en UTC y America/Bogota.», código de salida 0, ninguna prueba omitida.

## 5. Observaciones (bajas, no bloquean)

- O-1: quedan textos de fechas anteriores que dicen «sin el 24 ni el 37» en `docs/datic/ANEXO_EVIDENCIAS.md:1262` y
  `docs/datic/INSTALACION_Y_MIGRACION.md:139`; son descripciones de su momento, pero conviene ponerlas al día al
  regenerar el PDF.
- O-2: las pruebas de los scripts 42, 55, 57 y 60 siguen armando la base «como producción» sin el 37
  (p. ej. `tests/cifrado-celular-42.test.mjs:567`). Reflejan producción en la fecha de esos scripts; no fallan.
- O-3: en producción, que `lectura_previa_62` diga «con el 62» depende de que `authenticated` conserve el permiso de
  `corregir_requerimiento` (lo da `62_corregir_requerimiento.sql:213`): por verificar mañana con la salida real.
