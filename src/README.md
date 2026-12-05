# src/ · código de la versión 2.6.2

`scripts/build.mjs` une `index.html`, `css/*.css` (en orden 01 a 14) y `js/*.js` (en orden 01 a 21) en un único
`index.html` (`scripts/build.mjs:59-63,85`). Los archivos de `js/` comparten un solo ámbito: no son módulos ES, así
que el orden importa. `assets/escudo.png` se incrusta en la página.

**Nunca se edita `dist/`**: se edita aquí y se reconstruye. Arquitectura: [docs/ARQUITECTURA.md](../docs/ARQUITECTURA.md);
cómo hacer cambios: [docs/GUIA_DESARROLLO.md](../docs/GUIA_DESARROLLO.md). La versión 3.0 está en `frontend/`.
