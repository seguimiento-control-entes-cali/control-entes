// B-32: genera tests/unit/paridad_historico.json con lo que CALCULA la 3.0 (TypeScript del repositorio), para que
// tests/unit/test_historico.py compruebe que el backend calcula lo mismo (festivos, días hábiles, conversión de las filas
// de la base, cierres de la app y fecha de corte). Solo datos ficticios; no toca ninguna base ni Supabase.
//
// Uso (desde la raíz del repositorio; necesita esbuild, el de frontend/node_modules):
//   node backend/tests/unit/generar_paridad_historico.mjs
//   CE_ESBUILD=/ruta/a/frontend/node_modules/esbuild/lib/main.js node backend/tests/unit/generar_paridad_historico.mjs
// (CE_ESBUILD sirve en una copia de trabajo de git sin node_modules.)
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
export const FUENTES = ['historico.ts', 'dias-habiles.ts', 'fechas.ts', 'directorio.ts'];

const huella = texto => createHash('sha256').update(texto.replace(/\r\n/g, '\n'), 'utf8').digest('hex');

async function cargarEsbuild() {
  if (process.env.CE_ESBUILD) return import(pathToFileURL(process.env.CE_ESBUILD).href);
  const requerir = createRequire(path.join(RAIZ, 'frontend', 'package.json'));
  return requerir('esbuild');
}

const esbuild = await cargarEsbuild();
const entrada = `
import { festivosColombia, esHabil } from ${JSON.stringify(path.join(DOMINIO, 'dias-habiles.ts'))};
import { desdeBaseDeDatos, aplicarCierres, fechaDeCorte, habilesEntre, completarHistorico } from ${JSON.stringify(path.join(DOMINIO, 'historico.ts'))};
export { festivosColombia, esHabil, desdeBaseDeDatos, aplicarCierres, fechaDeCorte, habilesEntre, completarHistorico };
`;
const salida = await esbuild.build({
  stdin: { contents: entrada, resolveDir: DOMINIO, loader: 'ts' },
  bundle: true,
  format: 'esm',
  platform: 'node',
  write: false
});
const temporal = path.join(AQUI, '.paridad_historico_temporal.mjs');
fs.writeFileSync(temporal, salida.outputFiles[0].text);
let m;
try {
  m = await import(pathToFileURL(temporal).href);
} finally {
  fs.rmSync(temporal, { force: true });
}

// 1. Festivos de 2020 a 2035 (incluye el cambio de la Ley 2578 de 2026).
const festivos = {};
for (let anio = 2020; anio <= 2035; anio++) festivos[anio] = [...m.festivosColombia(anio)].sort();

// 2. Días hábiles entre pares de fechas (incluye fines de semana, festivos, Semana Santa, fin de año y fechas iguales).
const pares = [
  ['2024-01-01', '2024-01-31'],
  ['2024-03-22', '2024-04-02'],
  ['2025-12-19', '2026-01-13'],
  ['2026-06-26', '2026-07-21'],
  ['2026-10-01', '2026-10-22'],
  ['2026-12-31', '2026-12-31'],
  ['2026-12-31', '2026-12-01'],
  ['2023-02-27', '2023-03-06'],
  ['2027-03-20', '2027-03-31'],
  ['2024-12-24', '2025-01-08']
];
const habiles = pares.map(([a, b]) => ({ desde: a, hasta: b, n: m.habilesEntre(a, b) }));

// 3. Filas ficticias de la base y cierres de la app (todos los casos de aplicarCierre).
const fila = (cambios) => ({
  vigencia: 2026,
  radicacion_ente: 'RAD-1',
  ente: 'Ente ficticio',
  orfeo_entrada: '2026000000001',
  fecha_recibo: '2026-10-01',
  organismo: 'Secretaría ficticia',
  tipo_organismo: 'Secretaría',
  asunto: 'Asunto ficticio',
  termino_dias_habiles: 15,
  fecha_maxima: '2026-10-22',
  orfeo_respuesta: null,
  fecha_respuesta: null,
  respondio: 'No',
  oportunidad: 'Sin respuesta (vencida)',
  retraso_dias_habiles: null,
  dias_habiles_responder: null,
  ...cambios
});
const filas = [
  fila({ radicacion_ente: 'RAD-1' }), // sin respuesta, cerrada a tiempo en la app
  fila({ radicacion_ente: 'RAD-2', oportunidad: 'Pendiente en término' }), // pendiente, cerrada tarde
  fila({ radicacion_ente: 'RAD-3', fecha_maxima: null }), // sin fecha máxima: «sin fecha para medir»
  fila({ radicacion_ente: 'RAD-4', fecha_recibo: null }), // sin recibo: no recalcula el tiempo
  fila({ radicacion_ente: 'RAD-5', oportunidad: 'A tiempo', respondio: 'Sí', fecha_respuesta: '2026-10-10' }), // ya respondida: el cierre NO se aplica
  fila({ radicacion_ente: 'RAD-6', oportunidad: 'Tardía', respondio: 'Sí', fecha_respuesta: '2026-11-30' }),
  fila({ radicacion_ente: null, orfeo_entrada: null, organismo: 'Otra secretaría', ente: '', tipo_organismo: null }),
  fila({ radicacion_ente: 'RAD-8', oportunidad: 'Valor desconocido', respondio: null }),
  fila({ radicacion_ente: 'RAD-9', oportunidad: 'No requiere respuesta', respondio: 'No aplica', ente: null }),
  fila({ radicacion_ente: 'RAD-10', oportunidad: 'Respondida (sin fecha para medir)', vigencia: 2025, fecha_recibo: '2025-12-15', fecha_maxima: '2026-01-09' }),
  fila({ radicacion_ente: 'RAD-11', fecha_recibo: '2026-12-20', fecha_maxima: '2027-01-14' }) // corte: la fecha más reciente
];
const llave = f => [f.vigencia, f.orfeo_entrada || '', f.radicacion_ente || '', f.organismo].join('|');
const cierres = [
  { hist_key: llave(filas[0]), orfeo_salida: '2026000000101', fecha_cierre: '2026-10-20' },
  { hist_key: llave(filas[1]), orfeo_salida: '2026000000102', fecha_cierre: '2026-11-05' },
  { hist_key: llave(filas[2]), orfeo_salida: '2026000000103', fecha_cierre: '2026-10-30' },
  { hist_key: llave(filas[3]), orfeo_salida: '2026000000104', fecha_cierre: '2026-10-23' },
  { hist_key: llave(filas[4]), orfeo_salida: '2026000000105', fecha_cierre: '2026-12-01' },
  { hist_key: llave(filas[9]), orfeo_salida: '2026000000110', fecha_cierre: '2026-01-20' },
  { hist_key: '2026|no|existe|nadie', orfeo_salida: '2026000000999', fecha_cierre: '2026-10-21' }
];
const base = m.desdeBaseDeDatos(filas);
const conCierres = m.aplicarCierres(base.filas, cierres);
// 4. Estados a HOY y lo registrado a mano en la app (fallas 11 y 12, 27-dic-2026): completarHistorico con una fecha
// fija. Cubre: un cierre en la app a un radicado que el Excel tiene abierto (RAD-11, escrito en minúsculas y con
// espacios), uno registrado en la app que ya llegó en el Excel (RAD-9: no se repite), nuevos abiertos vencido y en
// término, uno nuevo cerrado tarde, uno «cerrado» sin fecha de cierre (cuenta como abierto) y la dependencia escrita
// distinto que en el Excel (toma la forma y el nivel del Excel) y uno que vence el mismo día de hoy (en término).
const hoy = '2026-12-28';
const manual = cambios => ({
  radicado: '2026EE000100',
  vigencia: 2026,
  ente: 'Ente ficticio',
  dependencia: 'Secretaría ficticia',
  asunto: 'Asunto registrado en la app',
  fecha_radicacion: '2026-11-02',
  fecha_limite: '2026-11-23',
  estado: 'abierto',
  fecha_cierre: null,
  orfeo_salida: null,
  ...cambios
});
const manuales = [
  manual({ radicado: ' rad-11 ', estado: 'cerrado', fecha_cierre: '2026-12-22', orfeo_salida: '2026000000211' }),
  manual({ radicado: 'RAD-9' }),
  manual({ radicado: '2026EE000111', dependencia: 'SECRETARIA  FICTICIA', fecha_limite: '2026-12-01' }),
  manual({ radicado: 'E-2026-000222', dependencia: 'Dependencia nueva', fecha_limite: '2027-02-01' }),
  manual({
    radicado: '2026EE000333',
    ente: null,
    fecha_radicacion: '2026-11-20',
    fecha_limite: '2026-12-04',
    estado: 'cerrado',
    fecha_cierre: '2026-12-10',
    orfeo_salida: '2026000000333'
  }),
  manual({ radicado: '2026EE000444', dependencia: null, estado: 'cerrado', fecha_limite: '2026-12-30' }),
  manual({ radicado: '2026EE000555', fecha_limite: hoy }) // vence HOY: sigue en término
];
const completo = m.completarHistorico({ filas: conCierres, corte: m.fechaDeCorte(conCierres) }, manuales, hoy);
const casos = {
  filas_bd: filas,
  cierres,
  sin_cierres: base,
  con_cierres: { filas: conCierres, corte: m.fechaDeCorte(conCierres) },
  hoy,
  manuales,
  completo
};

const fuentes = Object.fromEntries(
  FUENTES.map(n => [`frontend/src/dominio/${n}`, huella(fs.readFileSync(path.join(DOMINIO, n), 'utf8'))])
);
const destino = path.join(AQUI, 'paridad_historico.json');
fs.writeFileSync(destino, JSON.stringify({ fuentes, festivos, habiles, casos }, null, 2) + '\n');
console.log('Escrito ' + path.relative(RAIZ, destino));
