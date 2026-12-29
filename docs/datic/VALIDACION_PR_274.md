# Validación del PR #274 · Script 65 (motivos sin espacios en blanco)

Validador: agente distinto del implementador (Opus, 28-dic-2026). Rama `fix/script-65-motivos`, revisada desde f12eff5, en el
worktree `pruebas-ramas/validar-274`. No se tocó Supabase (ni prueba ni producción).

## Veredicto

**VALIDADO CON CORRECCIONES.** El script hace lo que dice, no cambia nada más y es seguro para pegarlo a mano en el SQL Editor.
Las correcciones son de documentación, de pruebas y de la puesta al día con main. El SQL del 65, su lectura previa y su
reversa **no cambiaron**.

Archivos finales: `supabase/65_motivos_sin_espacios_en_blanco.sql` md5 `bf74f51819970c7b9d7fe83a7de2e3b8`;
`supabase/consultas/lectura_previa_65.sql` md5 `aadaacce2248d1b7607e1fadcbb21dae` (los mismos que dejó el implementador).

## Qué se comprobó (y cómo)

1. **Sin palabras que el conector o el SQL Editor rechazan.** `grep -in "drop\|truncate"` en el 65, la lectura previa y la
   reversa: sin resultados. La prueba también lo revisa.
2. **Huellas «antes» = las de producción hoy.** En producción y en prueba están ejecutados el 60 (md5 del archivo
   `984cd041…`), el 62 (`90bdd484…`) y el 63 (`cb5f4838…`) (CLAUDE.md, entradas del 26, 27 y 28-dic-2026). En main esos tres
   archivos tienen exactamente esos md5 (comprobado con `md5sum`) y ningún script posterior (61, 64) redefine las cinco
   funciones (`grep` de `function public.<nombre>` en `supabase/`). Se recalculó la huella normalizada (sin comentarios `--` ni
   espacios) **fuera de PGlite**, con Node, directamente sobre el cuerpo de cada función en los archivos del 60, 62 y 63:
   `623d213e…`, `9a997edb…`, `8a7eea92…`, `c62663e4…`, `2f679fb3…`, iguales a las del 65. Las del 65 también salen iguales
   (`1f191740…`, `a58e2aec…`, `43192cea…`, `015767e5…`, `cd176176…`). Ningún cuerpo tiene espacios Unicode reales (solo el texto
   `\u00a0`, etc.), así que `\s` da lo mismo en cualquier configuración regional. La protección usa la huella normalizada, no
   la cruda: no se repite el problema de `pm_revisar_avance` (PR #101).
3. **Solo cambia el recorte del motivo.** Se extrajo cada cuerpo del 60/62/63 y del 65 y se compararon con `diff`: en las
   cinco funciones la única diferencia es `btrim(coalesce(…, ''))` → `regexp_replace(coalesce(…, ''), '<lista>', '', 'g')`; en
   `pm_planes_cierre_guard` además se quitaron dos comentarios internos (no afectan la huella). Mensajes, largos 10-1000,
   `security definer`/invoker, `search_path = ''`, `revoke` y `grant` iguales a los del 60, 62 y 63 (62:212-213, 63:167-168,
   60:142-143, 60:202-203, 60:271-272). Las cuatro funciones de la app conservan `execute` para `authenticated`; ninguna para
   `anon` ni PUBLIC; el disparador del cierre solo `service_role`.
4. **Cobertura.** `grep btrim` en 60, 62 y 63: los únicos motivos son los cinco del 65 y la restricción de `pm_motivos`
   (60:162). Los otros `btrim` del 62 (radicado y asunto) no son motivos (observación ya anotada en SCRIPT_65.md).
5. **Reversa.** Los cinco cuerpos de `deshacer_65.sql` son byte a byte los del 60, 62 y 63 (`cmp`); permisos iguales.
6. **Restricción nueva.** Validada si no hay filas malas, `not valid` si las hay (la lectura previa las cuenta). En producción
   se espera validada (pm_motivos solo tiene motivos que ya pasaron `btrim` ≥ 10, y la prueba nueva lo confirma con la base
   del instalador). Toma un candado breve sobre `pm_motivos` (tabla pequeña).

## Pruebas ejecutadas (salida real)

- `TZ=UTC` y `TZ=America/Bogota`, `node tests/motivos-sin-blancos-65.test.mjs` con PGlite 0.5.15 (de `frontend/node_modules`),
  antes de mis cambios: `motivos-sin-blancos-65.test.mjs: 142 verificaciones OK` en las dos zonas.
- `CE_PROBAR_COMO=antes`: falla en la primera expectativa (`AssertionError … cierre: motivo «saltos» rechazado con el mensaje de
  hoy`): la prueba sí detecta el problema.
- Con las pruebas nuevas del validador y la rama ya unida con main: **`motivos-sin-blancos-65.test.mjs: 153 verificaciones OK`** en UTC y en America/Bogota; `node tests/instalador.test.cjs`: «OK: 74 verificaciones del instalador completo». La batería completa (`npm test`) no se corrió en el portátil (memoria); la corre GitHub.
- `npm run formato:revisar`: «All matched files use Prettier code style!». `npm run lint`: sin errores.
- `node scripts/generar-instalador.mjs`: el 00 queda igual (sin diferencias). `npm run bd:huella`: `huella_esquema.json` sin
  diferencias.

## Huecos encontrados y pruebas añadidas (bloque 4b de la prueba)

| # | Hueco | Prueba nueva |
|---|---|---|
| V-1 | Nada comprobaba que la restricción quede **validada** cuando no hay filas malas (lo normal en Supabase) | `convalidated = true` tras el 65 |
| V-2 | La protección por `search_path` y por `security definer` no se probaba | `alter function … set search_path = public` y `… security invoker`: el 65 se detiene, no cambia ninguna función ni agrega la restricción |
| V-3 | La protección contra una restricción ajena con el mismo nombre no se probaba | restricción `pm_motivos_motivo_con_texto` distinta: el 65 se detiene y las funciones siguen «del 60» |
| V-4 | La lectura previa solo se probaba con `pm_motivos`; no con `cierre_motivo`, `correccion_motivo` ni `reapertura_motivo` | tres motivos sin texto puestos a mano: `motivos_sin_texto` = 3 |

## Mutaciones del validador (8, distintas de las 6 del implementador)

| Mutación | Resultado |
|---|---|
| V1 `reabrir_requerimiento` sin la bandera `g` (solo recorta al principio) | DETECTADA (la comprobación 8 del propio 65 aborta: «no quedó como la de este script») |
| V2 la protección no revisa `search_path`/seguridad | DETECTADA (prueba nueva V-2) |
| V3 la protección no revisa una restricción ajena | DETECTADA (prueba nueva V-3) |
| V4 la lectura previa no cuenta la reapertura | DETECTADA (prueba nueva V-4) |
| V5 cierre con mínimo 3 en vez de 10 | DETECTADA (comprobación 8 del 65) |
| V6 la restricción siempre «not valid» | DETECTADA (prueba nueva V-1) |
| V7 la protección acepta cualquier huella | DETECTADA (prueba de protección del implementador) |
| V8 `reabrir_requerimiento` sin `grant` a `authenticated` | DETECTADA (verificación 7/7) |

V2, V3, V4 y V6 **no** se detectaban antes de las pruebas nuevas. V1 y V5 las frena la autocomprobación del script (huellas
esperadas): cualquier cambio del cuerpo aborta la transacción.

## Correcciones hechas por el validador

1. `docs/backend/SCRIPT_65.md`: decía «al 28-dic-2026 el 63 aún no está en producción: primero el 63». **Falso**: el 63 se
   ejecutó en prueba y en producción el 28-dic-2026 (5:39-6:02 p. m., 6/6 true; CLAUDE.md). Corregido, con los md5 de los
   archivos de los que salen las huellas «antes». Estado y número de verificaciones al día.
2. Rama puesta al día con main (86c9de2, PR #273). Conflictos: `docs/datic/REGISTRO_AGENTES.md` (se conservan todas las filas) y
   `scripts/generar-instalador.mjs` (comentarios: main dice que el 63 y el 64 ya se ejecutaron; queda «pendiente: el 65»).
3. Pruebas nuevas V-1 a V-4 en `tests/motivos-sin-blancos-65.test.mjs`.

## Observaciones (no bloquean)

- O-1: si en la base hubiera filas viejas sin texto, la restricción queda `not valid` para siempre (no hay paso posterior que la
  valide). En producción se espera 0 (la lectura previa lo dice); si sale más de 0, decidir aparte.
- O-2: la reversa conserva la restricción nueva (quitarla exige la palabra que el conector rechaza); está documentado.
- O-3: la verificación final y la lectura previa dependen de que la tabla `pm_motivos` exista (requiere el 60), lo que ya se
  cumple en las dos bases.

## Cómo ejecutarlo (sin cambios)

`lectura_previa_65.sql` («antes del 65», `motivos_sin_texto` 0) → `65` (7/7 true) → `lectura_previa_65.sql` («con el 65»,
`seguridad` igual, `restriccion_motivos` true, auditoría y eslabones iguales). Primero `control-entes-prueba`, luego producción.
