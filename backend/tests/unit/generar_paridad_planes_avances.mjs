// B-36 parte 3: genera tests/unit/paridad_planes_avances.json con lo que CALCULA la 3.0 (TypeScript del repositorio),
// para que tests/unit/test_planes_avances_documentos.py compruebe que el backend calcula lo mismo: txt, validarAvance,
// validarDevolucion (dominio/planes.ts), nombreSeguro, revisarDocumento, contenidoNoCoincide y rutaDocumento
// (dominio/planes-memoria.ts), fechaColombia (dominio/fechas.ts) y huellaArchivo (dominio/huella-archivo.ts). Solo
// datos ficticios; no toca ninguna base ni Supabase.
//
// Uso (desde la raíz del repositorio; necesita esbuild, el de frontend/node_modules):
//   node backend/tests/unit/generar_paridad_planes_avances.mjs
//   CE_ESBUILD=/ruta/a/frontend/node_modules/esbuild/lib/main.js node backend/tests/unit/generar_paridad_planes_avances.mjs
//
// El archivo guarda además la huella SHA-256 (con saltos de línea LF) de cada archivo TypeScript usado: si alguien
// cambia la regla en la 3.0, la prueba falla hasta volver a generar este archivo y revisar el backend.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(AQUI, '..', '..', '..');
const DOMINIO = path.join(RAIZ, 'frontend', 'src', 'dominio');
export const FUENTES = ['planes.ts', 'planes-memoria.ts', 'fechas.ts', 'huella-archivo.ts'];

const huella = texto => createHash('sha256').update(texto.replace(/\r\n/g, '\n'), 'utf8').digest('hex');

async function cargarEsbuild() {
  if (process.env.CE_ESBUILD) return import(pathToFileURL(process.env.CE_ESBUILD).href);
  const requerir = createRequire(path.join(RAIZ, 'frontend', 'package.json'));
  return requerir('esbuild');
}

const esbuild = await cargarEsbuild();
const d = n => JSON.stringify(path.join(DOMINIO, n));
const entrada = `
import { txt, validarAvance, validarDevolucion } from ${d('planes.ts')};
import { nombreSeguro, revisarDocumento, contenidoNoCoincide, rutaDocumento } from ${d('planes-memoria.ts')};
import { fechaColombia } from ${d('fechas.ts')};
import { huellaArchivo } from ${d('huella-archivo.ts')};
export { txt, validarAvance, validarDevolucion, nombreSeguro, revisarDocumento, contenidoNoCoincide, rutaDocumento,
  fechaColombia, huellaArchivo };
`;
const salida = await esbuild.build({
  stdin: { contents: entrada, resolveDir: DOMINIO, loader: 'ts' },
  bundle: true,
  format: 'esm',
  platform: 'node',
  write: false
});
const temporal = path.join(AQUI, '.paridad_planes_avances_temporal.mjs');
fs.writeFileSync(temporal, salida.outputFiles[0].text);
let m;
try {
  m = await import(pathToFileURL(temporal).href);
} finally {
  fs.rmSync(temporal, { force: true });
}

// 1. txt: espacios de todo tipo (también los que el \s de Python no reconoce, como U+FEFF y U+2028).
const textos = [
  '  hola   mundo  ',
  'a\t\tb',
  'línea 1  \n   línea 2',
  ' x ',
  '﻿inicio',
  'fin　',
  'a   b',
  'uno\r\ndos',
  '',
  'sin cambios'
].map(t => ({ t, r: m.txt(t) }));

// 2. validarAvance. El backend no recibe el nombre del archivo: se usa «soporte.bin» (sin .pdf), así la regla del tipo
//    depende solo del tipo, como en el backend. La cantidad va como número (la convierte el backend desde el texto
//    String(n) de la dirección).
const HOY = '2026-12-07';
const PDF = { nombre: 'soporte.bin', tipo: 'application/pdf', tamano: 2048, cabecera: '%PDF-' };
const av = (cambios = {}) => ({
  fecha_corte: '2026-11-30',
  cantidad: 50,
  descripcion: 'Avance ficticio de la prueba',
  radicado_orfeo: '',
  ...cambios
});
const avances = [
  [av(), PDF],
  [av({ fecha_corte: '' }), PDF],
  [av({ fecha_corte: '2026-02-30' }), PDF],
  [av({ fecha_corte: '1989-12-31' }), PDF],
  [av({ fecha_corte: '2101-01-01' }), PDF],
  [av({ fecha_corte: 'abc' }), PDF],
  [av({ fecha_corte: '2026-12-08' }), PDF],
  [av({ fecha_corte: HOY }), PDF],
  [av({ cantidad: -1 }), PDF],
  [av({ cantidad: 0 }), PDF],
  [av({ cantidad: NaN }), PDF],
  [av({ cantidad: 12.5 }), PDF],
  [av({ cantidad: 1e21 }), PDF],
  [av({ descripcion: 'corta' }), PDF],
  [av({ descripcion: '123456789' }), PDF],
  [av({ descripcion: '1234567890' }), PDF],
  [av({ descripcion: '😀😀😀😀😀' }), PDF],
  [av({ radicado_orfeo: '123' }), null],
  [av({ radicado_orfeo: '2026110001234' }), null],
  [av({ radicado_orfeo: '١٢٣٤٥٦٧٨٩٠١' }), null],
  [av(), null],
  [av(), { ...PDF, tipo: 'image/png' }],
  [av(), { ...PDF, tipo: '' }],
  [av(), { ...PDF, tamano: 10 * 1024 * 1024 }],
  [av(), { ...PDF, tamano: 10 * 1024 * 1024 + 1 }],
  [av(), { ...PDF, cabecera: '<html' }],
  [av({ radicado_orfeo: '2026110001234' }), { ...PDF, cabecera: 'PK\u0003\u0004\u0000' }],
  [av({ fecha_corte: '', cantidad: -1, descripcion: '' }), null]
].map(([o, archivo]) => ({
  ...o,
  cantidad: Number.isNaN(o.cantidad) ? null : o.cantidad,
  cantidad_texto: String(o.cantidad),
  archivo,
  error: m.validarAvance(o, archivo, HOY)
}));

// 3. validarDevolucion
const devoluciones = [
  ['validado', ''],
  ['devuelto', ''],
  ['devuelto', '  abc  '],
  ['devuelto', 'abcd'],
  ['devuelto', 'abcde'],
  ['devuelto', '😀😀😀'],
  ['devuelto', 'Falta el soporte']
].map(([estado, obs]) => ({ estado, obs, error: m.validarDevolucion(estado, obs) }));

// 4. nombreSeguro y rutaDocumento
const nombres = [
  'Informe final.pdf',
  'Résumé ñandú (copia).XLSX',
  'a/b\\c..d.docx',
  '',
  '###',
  'x'.repeat(200) + '.pdf',
  'á'.repeat(130) + '.csv',
  '  espacios  .pdf ',
  '😀 emoji.pdf'
];
const seguros = nombres.map(n => ({ n, r: m.nombreSeguro(n) }));
const rutas = nombres.map((n, i) => {
  const plan = i % 3 === 0 ? null : i % 3 === 1 ? '' : '00000000-0000-4000-8000-000000002001';
  const hoy = '2026-12-0' + ((i % 9) + 1);
  const marca = 1765000000000 + i * 7919;
  return { plan, hoy, marca, nombre: n, ruta: m.rutaDocumento(plan, hoy, marca, n) };
});

// 5. revisarDocumento
const revisiones = [
  ['a.pdf', 10],
  ['a.PDF', 10],
  ['a.xlsx', 10],
  ['a.xls', 10],
  ['a.docx', 10],
  ['a.csv', 10],
  ['a.doc', 10],
  ['sin_extension', 10],
  ['a.pdf', 50 * 1024 * 1024],
  ['a.pdf', 50 * 1024 * 1024 + 1],
  ['a.exe', 50 * 1024 * 1024 + 1],
  ['', 1]
].map(([nombre, tamano]) => ({ nombre, tamano, r: m.revisarDocumento(nombre, tamano) }));

// 6. contenidoNoCoincide (bytes en hexadecimal)
const hex = b => Buffer.from(b).toString('hex');
const contenidos = [
  ['a.pdf', [0x25, 0x50, 0x44, 0x46, 0x2d, 0x31]],
  ['a.pdf', [0x25, 0x50, 0x44, 0x46]],
  ['a.pdf', [0x50, 0x4b, 0x03, 0x04]],
  ['a.xlsx', [0x50, 0x4b, 0x03, 0x04]],
  ['a.docx', [0x25, 0x50, 0x44, 0x46, 0x2d]],
  ['a.xls', [0xd0, 0xcf, 0x11, 0xe0, 0xa1]],
  ['a.xls', [0x50, 0x4b]],
  ['a.csv', [0x61, 0x2c, 0x62, 0x0a]],
  ['a.csv', [0x61, 0x00, 0x62]],
  ['a.csv', []],
  ['a.pdf', []],
  ['a.txt', [0x00]]
].map(([nombre, bytes]) => ({ nombre, hex: hex(bytes), r: m.contenidoNoCoincide(nombre, new Uint8Array(bytes)) }));

// 7. fechaColombia (instantes en milisegundos, alrededor de la medianoche de Colombia)
const instantes = [Date.UTC(2026, 11, 8, 4, 59, 59, 999), Date.UTC(2026, 11, 8, 5, 0, 0, 0), 0, 1765000000000].map(
  t => ({ t, r: m.fechaColombia(new Date(t)) })
);

// 8. huellaArchivo
const huellas = [];
for (const texto of ['', '%PDF-1.4 ficticio', 'ñandú']) {
  const bytes = new TextEncoder().encode(texto);
  huellas.push({
    hex: hex(bytes),
    r: await m.huellaArchivo({ arrayBuffer: () => Promise.resolve(bytes.buffer) })
  });
}

const fuentes = Object.fromEntries(
  FUENTES.map(n => [`frontend/src/dominio/${n}`, huella(fs.readFileSync(path.join(DOMINIO, n), 'utf8'))])
);
const destino = path.join(AQUI, 'paridad_planes_avances.json');
fs.writeFileSync(
  destino,
  JSON.stringify(
    { fuentes, hoy: HOY, textos, avances, devoluciones, seguros, rutas, revisiones, contenidos, instantes, huellas },
    null,
    2
  ) + '\n'
);
console.log('Escrito ' + path.relative(RAIZ, destino));
