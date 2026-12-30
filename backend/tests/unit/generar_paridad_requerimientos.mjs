// B-35: genera tests/unit/paridad_requerimientos.json con lo que CALCULA la 3.0 (TypeScript del repositorio), para que
// tests/unit/test_requerimientos.py compruebe que el backend calcula lo mismo: ruta del PDF (rutaSoporte), revisiones
// de «Nuevo requerimiento» (validarNuevo), de «Guardar y marcar en verde» (validarCarga) y la fecha corta
// (formatoCorto) y de «Corregir requerimiento» (validarCorreccion, script 62). Solo datos ficticios; no toca ninguna base ni Supabase.
//
// Uso (desde la raíz del repositorio; necesita esbuild, el de frontend/node_modules):
//   node backend/tests/unit/generar_paridad_requerimientos.mjs
//   CE_ESBUILD=/ruta/a/frontend/node_modules/esbuild/lib/main.js node backend/tests/unit/generar_paridad_requerimientos.mjs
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
export const FUENTES = ['requerimientos.ts', 'fechas.ts'];

const huella = texto => createHash('sha256').update(texto.replace(/\r\n/g, '\n'), 'utf8').digest('hex');

async function cargarEsbuild() {
  if (process.env.CE_ESBUILD) return import(pathToFileURL(process.env.CE_ESBUILD).href);
  const requerir = createRequire(path.join(RAIZ, 'frontend', 'package.json'));
  return requerir('esbuild');
}

const esbuild = await cargarEsbuild();
const entrada = `
import { rutaSoporte, validarNuevo, validarCarga, validarCorreccion, validarReapertura, validarMotivoCierreOrfeo } from ${JSON.stringify(path.join(DOMINIO, 'requerimientos.ts'))};
import { formatoCorto } from ${JSON.stringify(path.join(DOMINIO, 'fechas.ts'))};
export { rutaSoporte, validarNuevo, validarCarga, validarCorreccion, validarReapertura, validarMotivoCierreOrfeo, formatoCorto };
`;
const salida = await esbuild.build({
  stdin: { contents: entrada, resolveDir: DOMINIO, loader: 'ts' },
  bundle: true,
  format: 'esm',
  platform: 'node',
  write: false
});
const temporal = path.join(AQUI, '.paridad_requerimientos_temporal.mjs');
fs.writeFileSync(temporal, salida.outputFiles[0].text);
let m;
try {
  m = await import(pathToFileURL(temporal).href);
} finally {
  fs.rmSync(temporal, { force: true });
}

// 1. rutaSoporte: radicados normales, con tildes, eñe, espacios, símbolos, barras y más de 60 caracteres.
const radicados = [
  '2026EE004812',
  '2026ee004812',
  'Radicación ñandú 1',
  'a/b\\c..d',
  '  espacios  y   tabs\t',
  'ÁÉÍÓÚ-üÜ_ok.pdf',
  '',
  'X'.repeat(80),
  'á'.repeat(70),
  '#$%&()=?¿¡'
];
const rutas = radicados.map((radicado, i) => ({
  radicado,
  vigencia: 2025 + (i % 2),
  ahora: 1765000000000 + i,
  ruta: m.rutaSoporte({ radicado, vigencia: 2025 + (i % 2) }, 1765000000000 + i)
}));

// 2. validarNuevo (sin «existentes»: la revisión de repetidos la hace la base en el backend).
const nuevo = cambios => ({
  radicado: '2026EE004812',
  asunto: 'Asunto ficticio',
  fechaRadicacion: '2026-10-01',
  fechaLimite: '2026-10-20',
  ...cambios
});
const nuevos = [
  nuevo({}),
  nuevo({ radicado: ' 2026ee004812 ' }),
  nuevo({ radicado: '2026EE12' }),
  nuevo({ radicado: '26EE004812' }),
  nuevo({ radicado: '2026E1004812' }),
  nuevo({ radicado: '2026EE00481234567' }),
  // Formatos agregados por decisión de Erika (20-dic-2026)
  nuevo({ radicado: 'E-2026-123456' }),
  nuevo({ radicado: ' e-2026-123456 ' }),
  nuevo({ radicado: 'E-2026-12345' }),
  nuevo({ radicado: 'E2026123456' }),
  nuevo({ radicado: '2026414301000171' }),
  nuevo({ radicado: '202641430100017' }),
  nuevo({ radicado: '20264143010001711' }),
  // Validador del PR #250: bordes de los formatos nuevos (7 dígitos, sufijos, letras, espacios internos, guion largo)
  nuevo({ radicado: 'E-2026-1234567' }),
  nuevo({ radicado: 'E-2026-123456-1' }),
  nuevo({ radicado: 'E-2026-12345A' }),
  nuevo({ radicado: 'EE-2026-123456' }),
  nuevo({ radicado: 'E 2026 123456' }),
  nuevo({ radicado: 'E–2026–123456' }),
  nuevo({ radicado: '2026414301000171X' }),
  nuevo({ radicado: ' 2026414301000171 ' }),
  nuevo({ radicado: '2026 414301000171' }),
  nuevo({ radicado: '' }),
  nuevo({ asunto: '  abc ' }),
  nuevo({ asunto: 'abcd' }),
  nuevo({ fechaRadicacion: '' }),
  nuevo({ fechaLimite: '' }),
  nuevo({ fechaLimite: '2026-09-30' }),
  nuevo({ fechaLimite: '2026-10-01' }),
  nuevo({ radicado: 'malo', asunto: '', fechaRadicacion: '' })
].map((n, i) => ({ ...n, vigencia: 2026 - (i % 2), error: m.validarNuevo(n, 2026 - (i % 2), []) }));

// 3. validarCarga. El archivo de la 3.0 tiene nombre; el backend recibe solo bytes y tipo, por eso el nombre se fija
//    en «soporte.bin» (sin .pdf) y la regla del tipo depende solo del tipo, como en el backend.
const PDF = { tipo: 'application/pdf', tamano: 2048, cabecera: '%PDF-' };
const carga = (cambios, archivo = PDF, repetido = false) => ({
  orfeo: '20261100012345',
  fecha: '2026-11-10',
  archivo: archivo && { nombre: 'soporte.bin', ...archivo },
  fecha_radicacion: '2026-10-01',
  hoy: '2026-12-07',
  orfeo_repetido: repetido,
  ...cambios
});
const cargas = [
  carga({}),
  carga({ orfeo: '123456789' }),
  carga({ orfeo: '123456789012345678901' }),
  carga({ orfeo: '20261100A12345' }),
  carga({}, PDF, true),
  carga({ fecha: '' }),
  carga({ fecha: '2026-12-08' }),
  carga({ fecha: '2026-12-07' }),
  carga({ fecha: '2026-09-30' }),
  carga({ fecha: '2026-10-01' }),
  carga({}, null),
  carga({}, { ...PDF, tipo: 'image/png' }),
  carga({}, { ...PDF, tipo: '' }),
  carga({}, { ...PDF, tamano: 10 * 1024 * 1024 }),
  carga({}, { ...PDF, tamano: 10 * 1024 * 1024 + 1 }),
  carga({}, { ...PDF, cabecera: '<html' }),
  carga({ orfeo: 'x', fecha: '' }, null, true)
].map(c => ({
  ...c,
  error: m.validarCarga(
    { orfeo: c.orfeo, fecha: c.fecha, archivo: c.archivo },
    { fecha_radicacion: c.fecha_radicacion },
    c.hoy,
    c.orfeo_repetido ? [{ orfeo_salida: c.orfeo }] : [],
    m.formatoCorto
  )
}));

// 4. validarCorreccion (script 62): el requerimiento actual («antes») y la corrección pedida.
const ANTES = {
  radicado: '2026EE004812',
  vigencia: 2026,
  ente_id: 1,
  dependencia_id: 2,
  asunto: 'Asunto ficticio',
  fecha_radicacion: '2026-10-01',
  fecha_limite: '2026-10-20'
};
const pedida = cambios => ({
  radicado: ANTES.radicado,
  ente_id: ANTES.ente_id,
  dependencia_id: ANTES.dependencia_id,
  asunto: ANTES.asunto,
  fecha_radicacion: ANTES.fecha_radicacion,
  fecha_limite: ANTES.fecha_limite,
  motivo: 'Se registró con el ente equivocado',
  ...cambios
});
const correcciones = [
  [pedida({ ente_id: 3 }), ANTES],
  [pedida({ radicado: ' 2026ee004813 ' }), ANTES],
  [pedida({ radicado: 'E-2025-123456' }), { ...ANTES, vigencia: 2025 }],
  [pedida({ dependencia_id: 9 }), ANTES],
  [pedida({ asunto: 'Asunto ficticio corregido' }), ANTES],
  [pedida({ asunto: '  Asunto ficticio  ' }), ANTES],
  [pedida({ fecha_radicacion: '2026-10-02' }), ANTES],
  [pedida({ fecha_limite: '2026-10-21' }), ANTES],
  [pedida({}), ANTES],
  [pedida({ radicado: '2026ee004812' }), ANTES],
  [pedida({ ente_id: 3 }), { ...ANTES, radicado: '1-2026-00001' }],
  [pedida({ ente_id: 3, radicado: 'malo' }), { ...ANTES, radicado: 'CGR 123' }],
  [pedida({ radicado: 'malo' }), ANTES],
  [pedida({ radicado: 'malo' }), { ...ANTES, vigencia: 2024 }],
  [pedida({ asunto: 'abc' }), ANTES],
  [pedida({ fecha_radicacion: '' }), ANTES],
  [pedida({ fecha_limite: '2026-09-30' }), ANTES],
  [pedida({ ente_id: 3, motivo: '' }), ANTES],
  [pedida({ ente_id: 3, motivo: '   corto   ' }), ANTES],
  [pedida({ ente_id: 3, motivo: '1234567890' }), ANTES],
  [pedida({ ente_id: 3, motivo: 'x'.repeat(1000) }), ANTES],
  [pedida({ ente_id: 3, motivo: 'x'.repeat(1001) }), ANTES],
  [pedida({ ente_id: 3, motivo: '  ' + 'x'.repeat(1000) + '  ' }), ANTES],
  [pedida({ motivo: '' }), ANTES]
].map(([c, antes]) => ({ correccion: c, antes, error: m.validarCorreccion(c, antes) }));

// 5. validarReapertura (script 63): el motivo y el estado actual.
const reaperturas = [
  ['Se cerró con el ORFEO de otro requerimiento', 'cerrado'],
  ['', 'cerrado'],
  ['   corto   ', 'cerrado'],
  ['123456789', 'cerrado'],
  ['1234567890', 'cerrado'],
  ['x'.repeat(1000), 'cerrado'],
  ['  ' + 'x'.repeat(1000) + '  ', 'cerrado'],
  ['x'.repeat(1001), 'cerrado'],
  ['Se cerró con el ORFEO de otro requerimiento', 'abierto'],
  ['', 'abierto'],
  ['x'.repeat(1001), 'abierto']
].map(([motivo, estado]) => ({ motivo, estado, error: m.validarReapertura(motivo, { estado }) }));

// 5b. validarMotivoCierreOrfeo (script 70): solo el motivo.
const motivosOrfeo = [
  'La respuesta ya está radicada en ORFEO',
  '',
  '   corto   ',
  '123456789',
  '1234567890',
  'x'.repeat(1000),
  '  ' + 'x'.repeat(1000) + '  ',
  'x'.repeat(1001)
].map(motivo => ({ motivo, error: m.validarMotivoCierreOrfeo(motivo) }));

// 6. formatoCorto.
const fechas = ['2026-10-01', '2026-12-31T23:59:59Z', '', '1999-01-02'].map(f => ({ f, corta: m.formatoCorto(f) }));

const fuentes = Object.fromEntries(
  FUENTES.map(n => [`frontend/src/dominio/${n}`, huella(fs.readFileSync(path.join(DOMINIO, n), 'utf8'))])
);
const destino = path.join(AQUI, 'paridad_requerimientos.json');
fs.writeFileSync(destino, JSON.stringify({ fuentes, rutas, nuevos, cargas, correcciones, reaperturas, motivosOrfeo, fechas }, null, 2) + '\n');
console.log('Escrito ' + path.relative(RAIZ, destino));
