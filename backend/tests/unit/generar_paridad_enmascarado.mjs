// B-38: genera tests/unit/paridad_enmascarado.json con lo que DEVUELVEN las funciones reales que ocultan datos
// personales en el asunto: ocultarDatosPersonales de la 3.0 (frontend/src/dominio/historico.ts) y maskPII de la 2.x
// (src/js/10-historico-y-directorio-datos.js). tests/unit/test_enmascarado.py comprueba que el backend
// (shared/enmascarado.py) devuelve lo mismo, caso por caso. Solo textos ficticios; no toca ninguna base ni Supabase.
//
// Uso (desde la raíz del repositorio; necesita esbuild, el de frontend/node_modules):
//   node backend/tests/unit/generar_paridad_enmascarado.mjs
//   CE_ESBUILD=/ruta/a/frontend/node_modules/esbuild/lib/main.js node backend/tests/unit/generar_paridad_enmascarado.mjs
//
// Además guarda la huella SHA-256 (saltos de línea LF) del TEXTO DE CADA FUNCIÓN (no del archivo entero): si alguien
// cambia la regla en la 3.0 o en la 2.x, la prueba falla hasta volver a generar este archivo y revisar el backend.
// Si la 2.x y la 3.0 no dan lo mismo en algún caso, el generador se detiene (no hay una sola regla que copiar).
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(AQUI, '..', '..', '..');
const TS = path.join(RAIZ, 'frontend', 'src', 'dominio', 'historico.ts');
const JS2 = path.join(RAIZ, 'src', 'js', '10-historico-y-directorio-datos.js');

const huella = texto => createHash('sha256').update(texto.replace(/\r\n/g, '\n'), 'utf8').digest('hex');

/** Texto de la función desde su encabezado hasta la primera línea que es solo «}». */
export function textoDeFuncion(texto, encabezado) {
  const t = texto.replace(/\r\n/g, '\n');
  const ini = t.indexOf(encabezado);
  if (ini < 0) throw new Error('No se encontró: ' + encabezado);
  const fin = t.indexOf('\n}\n', ini);
  if (fin < 0) throw new Error('Sin cierre: ' + encabezado);
  return t.slice(ini, fin + 2);
}

const ENC_TS = 'export function ocultarDatosPersonales(';
const ENC_JS = 'function maskPII(s) {';
const textoTs = textoDeFuncion(fs.readFileSync(TS, 'utf8'), ENC_TS);
const textoJs = textoDeFuncion(fs.readFileSync(JS2, 'utf8'), ENC_JS);

async function cargarEsbuild() {
  if (process.env.CE_ESBUILD) return import(pathToFileURL(process.env.CE_ESBUILD).href);
  const requerir = createRequire(path.join(RAIZ, 'frontend', 'package.json'));
  return requerir('esbuild');
}

// 3.0: el módulo real, compilado con esbuild.
const esbuild = await cargarEsbuild();
const salida = await esbuild.build({
  stdin: {
    contents: `export { ocultarDatosPersonales } from ${JSON.stringify(TS)};`,
    resolveDir: path.dirname(TS),
    loader: 'ts'
  },
  bundle: true,
  format: 'esm',
  platform: 'node',
  write: false
});
const temporal = path.join(AQUI, '.paridad_enmascarado_temporal.mjs');
fs.writeFileSync(temporal, salida.outputFiles[0].text);
let m;
try {
  m = await import(pathToFileURL(temporal).href);
} finally {
  fs.rmSync(temporal, { force: true });
}
// 2.x: el texto real de la función (la 2.x no es un módulo; maskPII no usa nada de afuera).
const maskPII = new Function(textoJs + '\nreturn maskPII;')();

// --- Casos fijos: documentos, nombres, «menor de edad», vacíos y Unicode ---------------------------------------------
const fijos = [
  null,
  undefined,
  '',
  ' ',
  '\t\n',
  'Solicitud de información presupuestal',
  'Derecho de petición del peticionario Juan Pérez Gómez sobre obras',
  'Queja de la señora María de los Ángeles Ruiz, vecina del barrio',
  'Solicitud a favor de Ana Lucía Torres y otros',
  'a favor de la Secretaría de Salud',
  'menor de edad con discapacidad',
  'menor de edad Pedro Ramírez',
  'Caso del menor Pedro Ramírez Díaz de 12 años',
  'niño Juan',
  'niña Sofía Gómez',
  'NIÑA SOFÍA',
  'SEÑORA Luz Marina Ospina',
  'Señor(a) Pedro',
  'Sr. Carlos Andrés Mejía',
  'Sra. Elena',
  'el ciudadano Contralor General pide',
  'accionante Personero Municipal',
  'solicitante: Jorge Iván Duque',
  'quejoso Luis; denunciante Marta',
  'usuario Andrés, paciente Rosa',
  'estudiante José y estudiantes Ana María',
  'joven Kevin Alexis Rodríguez Arango Pérez Mejía Gómez',
  'C.C. 1.234.567.890 del peticionario',
  'CC 12345678',
  'cc12345678',
  'C. C. 12345678',
  'C.C.12345678',
  'cédula No. 12345',
  'CÉDULA N° 98.765.432',
  'Cédula Nº 98765432',
  'cedula # 98765432',
  'cédula: 1234',
  'T.I. 1234567',
  'TI 1098765432',
  'NUIP 123456',
  'PPT #12345',
  'ppt: 55555',
  'xcédula 123456',
  'radicado 2026-000123 del ente',
  'peticionario Juan Pérez 1.234.567.',
  'peticionaria Laura Gil 98765432..',
  'peticionaria Laura Gil, cédula 98765432',
  'Peticionario:   Juan\tPérez\nGómez',
  'peticionario Juan Pérez',
  'peticionario Juan　Pérez﻿Gómez',
  'peticionario Ĵuan Pérez',
  'peticionario Émile Zola',
  'peticionario Øyvind',
  'señor ſantiago',
  'ciudadano Kelvin Kelvin',
  'usuarıo Juan',
  'menor Ñoño Ñáñez',
  'favor del Juan',
  'favor de',
  'peticionario',
  'peticionario de la Alcaldía',
  'peticionario Juan de',
  'peticionario Juan de la Cruz y Pérez',
  'peticionario O\'Neill-Smith',
  'Peticionario J.',
  'Emoji 😀 peticionario Juan 😀 Pérez',
  'solicitante Secretario de Gobierno',
  'solicitante Alcalde Encargado',
  'Solicitante Procuraduría',
  'paciente Defensor del Pueblo',
  '[nombre reservado] 123456',
  'DERECHO DE PETICIÓN PETICIONARIO JUAN PÉREZ C.C. 16.789.123',
  '  peticionario   Juan  ',
  'peticionario,Juan',
  'señora(a) Ana',
  'menor (Juan Pérez)',
  'Sr.Juan Pérez',
  // Casos difíciles agregados por el validador de B-38 (8-dic-2026): espacios que \s de Python sí cuenta y el de
  // JavaScript no (U+0085, U+001C-U+001F, U+180E), tildes compuestas, mayúsculas, números con puntos y espacios,
  // dígitos de ancho completo y textos largos.
  'peticionario\u0085Juan Pérez',
  'peticionario\u001cJuan\u001dPérez',
  'peticionario᠎Juan Pérez',
  'peticionario Juan Pérez Gómez Ruiz Díaz',
  'C.C. 12345678',
  'C.C. 12345678',
  'Cédula 12345678',
  'cédula\u0085No. 12345678',
  'PETICIONARIO JOSÉ ÁLVAREZ ÑÚÑEZ',
  'SEÑOR(A) ÁNGELA',
  'SEÑORA ángela',
  'señora Ángela María Ñañez',
  'Peticionario Juan Pérez cédula 1 234 567',
  'C.C. 1 234 567 890',
  'CC 12.345.678-9',
  'cédula N. 12.345',
  'cédula N°: 12345',
  'cédula nº12345',
  'C.C １２３４５６７８',
  'TI 12 345',
  'NUIP: 1.0.2.3.4',
  'xCC 123456 yCC 1234567',
  'peticionario İsmail Şahin',
  'peticionario Jürgen Müller',
  'ciudadana Ẽlena',
  'ciudadana ELENA DE LA CRUZ, cédula 12345678',
  'favor de LA SEÑORA ANA',
  'a favor del menor JUAN PABLO',
  '[nombre reservado] 123456',
  '[nombre reservado] 1.234.567...',
  'peticionario Juan Pérez　　123456',
  ('Derecho de petición del peticionario Carlos Alberto Restrepo Gómez, C.C. 16.789.123, sobre la obra ' +
    'del barrio. ').repeat(60),
  'peticionario ' + 'Juan '.repeat(500),
  'x'.repeat(3000) + ' cédula 123456',
  // Cada conector de CONN entre nombres (la mutación «sin las» no la detectaba ningún caso anterior).
  'peticionaria Ana de las Mercedes Ruiz',
  'peticionaria Ana del Carmen Ruiz',
  'peticionaria Ana la Mona Ruiz',
  'peticionaria Ana los Ríos Ruiz',
  'peticionario Juan y Pedro Ruiz',
  'peticionario Juan e Isabel Ruiz',
  'peticionaria Ana DE LAS Mercedes Ruiz',
  'favor del menor Juan'
];

// --- Casos generados: combinaciones deterministas (generador congruencial; sin azar del sistema) ---------------------
const piezas = [
  'peticionario', 'Peticionaria', 'señor', 'Señora', 'SR.', 'menor', 'de', 'edad', 'del', 'la', 'y', 'e', 'favor',
  'Juan', 'Pérez', 'María', 'Ángela', 'ÑUÑEZ', 'López,', 'Gómez;', 'Ruiz:', 'Contralor', 'Secretaría', 'Alcaldía',
  'C.C.', 'cédula', 'No.', 'N°', '#', '1.234.567', '98765432', '12-345-678', '1234', 'T.I.', 'NUIP', 'PPT',
  '(Juan)', 'ciudadano', 'usuaria', 'solicitante', 'joven', 'niño', 'radicado', '2026-000001', '😀', 'ſ', 'ı',
  'informe', 'contrato', 'obra', 'O\'Brien', 'Ana-María', 'J.', 'x'
];
const separadores = [' ', ' ', ' ', '  ', '\t', '\n', ' ', ', ', '　', ''];
let semilla = 20261207;
const azar = n => {
  semilla = (Math.imul(semilla, 1103515245) + 12345) >>> 0;
  return semilla % n;
};
const generados = [];
for (let k = 0; k < 400; k++) {
  const largo = 1 + azar(12);
  let s = '';
  for (let p = 0; p < largo; p++) s += (p ? separadores[azar(separadores.length)] : '') + piezas[azar(piezas.length)];
  generados.push(s);
}

const casos = [];
for (const entrada of [...fijos, ...generados]) {
  const de3 = m.ocultarDatosPersonales(entrada);
  const de2 = maskPII(entrada);
  if (de3 !== de2) throw new Error('La 2.x y la 3.0 difieren en: ' + JSON.stringify(entrada));
  casos.push({ entrada: entrada === undefined ? null : entrada, salida: de3 });
}

const fuentes = {
  'frontend/src/dominio/historico.ts': { encabezado: ENC_TS, huella: huella(textoTs) },
  'src/js/10-historico-y-directorio-datos.js': { encabezado: ENC_JS, huella: huella(textoJs) }
};
const destino = path.join(AQUI, 'paridad_enmascarado.json');
fs.writeFileSync(destino, JSON.stringify({ fuentes, casos }, null, 2) + '\n');
const cambiados = casos.filter(c => c.entrada !== null && c.entrada !== c.salida).length;
console.log(`Escrito ${path.relative(RAIZ, destino)}: ${casos.length} casos (${cambiados} con algo oculto)`);
