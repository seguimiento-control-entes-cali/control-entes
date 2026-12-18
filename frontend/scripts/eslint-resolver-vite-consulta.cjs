// Resolvedor de importaciones para ESLint (interfaz 2 de eslint-module-utils/resolve.js).
// Vite permite importar archivos con una consulta al final (`?url`, `?inline`, `?raw`), por ejemplo
// `import x from '../../plantillas/base.xlsx?inline'`. El resolvedor «node» no entiende la consulta y
// deja la importación sin resolver. eslint-plugin-boundaries 5 trataba una importación sin resolver
// como ignorada; desde la 7 la trata como «desconocida» y boundaries/no-unknown-dependencies la marca.
// Este resolvedor quita la consulta y resuelve la ruta relativa al archivo real, así boundaries la
// clasifica por su ubicación verdadera: si cae dentro de src/ se le aplican las mismas fronteras que a
// cualquier importación; si cae fuera (plantillas/, vendor/) queda fuera de «boundaries/include».
// Solo atiende rutas relativas (./ o ../) con una de esas tres consultas; todo lo demás lo deja pasar.
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const CONSULTA_VITE = /^(\.{1,2}\/[^?]+)\?(url|inline|raw)$/;

exports.interfaceVersion = 2;

exports.resolve = function resolve(source, file) {
  const m = CONSULTA_VITE.exec(source);
  if (!m) return { found: false };
  const ruta = path.resolve(path.dirname(file), m[1]);
  return fs.existsSync(ruta) && fs.statSync(ruta).isFile() ? { found: true, path: ruta } : { found: false };
};
