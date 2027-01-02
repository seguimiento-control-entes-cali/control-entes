# Validación del PR #295 · Aviso «Todos los derechos reservados»

- Fecha: 2-ene-2027. Rol: validador (agente distinto del implementador).
- Rama: `docs/derechos-reservados`, commit revisado `e4db155`. Carpeta: `pruebas-ramas/validar-295`.
- Veredicto: **VÁLIDO CON CORRECCIONES** (una corrección de texto en `LICENSE.md`, sin cambios de código).

## 1. Alcance del cambio

`git diff origin/main...HEAD --stat` (e4db155):

```
 LICENSE.md                     | 44 +++
 README.md                      |  6 +
 docs/datic/REGISTRO_AGENTES.md |  1 +
 frontend/package-lock.json     |  1 +
 frontend/package.json          |  1 +
 package-lock.json              |  1 +
 package.json                   |  1 +
 7 files changed, 55 insertions(+)
```

Nada en `frontend/src`, `src/`, `backend/src`, `.github/workflows` ni `supabase/`.

## 2. package.json y lockfiles

- `package.json:6` y `frontend/package.json:6`: `"license": "UNLICENSED"` (valor que npm reconoce para
  software sin licencia de uso; ambos ya eran `"private": true`).
- Lockfiles: el diff solo agrega `"license": "UNLICENSED"` en el paquete raíz (`""`) de `package-lock.json:10` y
  `frontend/package-lock.json:10`; ninguna versión, `resolved` ni `integrity` cambia.
- `npm ci --dry-run` en la raíz y en `frontend/`, y luego `npm ci` en la raíz: `git status` solo mostraba
  `LICENSE.md` (la corrección de este validador): los lockfiles quedan iguales.

## 3. Texto legal frente a la Ley 23 de 1982

Fuente: https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=3431, leída por este validador el
2-ene-2027 (y la cita del coordinador del mismo día).

- Art. 30: derecho «perpetuo, inalienable, e irrenunciable»; literal A: «reivindicar en todo tiempo la paternidad
  de su obra y, en especial, para que se indique su nombre o seudónimo cuando se realice cualquiera de los actos
  mencionados en el artículo 12 de esta Ley».
- Art. 91: los derechos sobre obras creadas por empleados o funcionarios públicos «en cumplimiento de las
  obligaciones constitucionales y legales de su cargo, serán de propiedad de la entidad pública correspondiente»;
  último párrafo: «Los derechos morales serán ejercidos por los autores, en cuanto su ejercicio no sea incompatible
  con los derechos y obligaciones de las entidades públicas afectadas».

Hallazgos y correcciones (aplicadas en este PR):

- **C-1** `LICENSE.md:16` decía «a que se indique su nombre cuando la obra se use o se reproduzca». El literal A
  no habla de «usar»: remite a los actos del artículo 12. Corregido a «cuando se realice cualquiera de los actos
  mencionados en el artículo 12 de esa ley».
- **C-2** Faltaba la salvedad del último párrafo del art. 91 sobre el ejercicio de los derechos morales. Agregada
  al final de «Derechos morales».
- Lo demás coincide con los artículos: art. 30 (perpetuos, inalienables, irrenunciables; paternidad) y la
  primera parte del art. 91 (casi literal).

Observaciones (no son errores; no se cambiaron):

- **O-1** «En este caso, los derechos patrimoniales corresponden al Distrito» aplica el art. 91 al supuesto de que
  la obra se creó en cumplimiento de las obligaciones del cargo. Es la premisa con que Erika pidió el aviso («a
  nombre mío como funcionaria de la Alcaldía»); si algún día se discute que la obra estuviera dentro de esas
  funciones, lo decide un abogado, no este aviso.
- **O-2** «Prohibiciones» exige autorización «de la autora y de la Alcaldía». Es una condición del aviso, no una
  afirmación de la ley: por el art. 91 la autorización de uso la da el titular patrimonial (el Distrito); la
  autora conserva lo moral (p. ej. oponerse a modificaciones, literal B del art. 30). Se deja así por ser decisión
  de la titular del aviso.
- **O-3** El aviso no impide técnicamente que alguien copie un repositorio público: solo deja claro que no hay
  licencia de uso. Para impedir la descarga, el repositorio tendría que ser privado (decisión aparte).

## 4. Línea de Copyright

`LICENSE.md:3`: «Copyright © 2026 Erika Yovanna Torres Valencia y Distrito de Santiago de Cali». Coherente con el
resto: nombra a la autora (derechos morales) y al Distrito (patrimoniales). Se deja igual.

## 5. Enlaces del README

`README.md` (sección «Derechos») enlaza `LICENSE.md`; `LICENSE.md:39` enlaza `LICENCIAS-TERCEROS.md`. Los dos
archivos existen en la raíz (`ls LICENSE.md LICENCIAS-TERCEROS.md`).

## 6. Pruebas locales (raíz, tras la corrección)

- `npm run formato:revisar`: «All matched files use Prettier code style!».
- `npm run lint`: build demo y ESLint sin errores.
- `npm test`: ver §8.
- El cambio no toca la app: la corrección es solo de `LICENSE.md`.

## 7. Comprobaciones de GitHub (commit e4db155)

API `check-runs` (16): backend-puerta, pip-audit, npm audit (.) y (frontend), Trivy, gitleaks, cambios,
frontend (UTC) y frontend (America/Bogota) en success; publicar, contenedor y calidad skipped; `pruebas` en curso
al momento de la lectura. El commit de este validador dispara una nueva corrida.

## 8. Resultado de `npm test`

`npm test` (build institucional + `tests/ejecutar-pruebas.cjs`): código de salida 0, última línea «Todas las pruebas pasaron en UTC y America/Bogota.»; 92 líneas «OMITIDA» por falta de PGlite (`CE_PGLITE`), igual que en las validaciones anteriores. No se corrió vitest completo del frontend (lo corre GitHub: frontend (UTC) y (America/Bogota) en success).
