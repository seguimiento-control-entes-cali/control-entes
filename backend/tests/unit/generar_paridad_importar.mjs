// B-36, parte 4: genera tests/unit/paridad_importar.json con las CARGAS que la 3.0 manda a pm_importar, armadas con el
// TypeScript REAL del repositorio: el lector de Excel (leerLibroPlan + cargaImportacion, frontend/src/dominio/
// planes-importar.ts) sobre una hoja PM_01 FICTICIA (la misma de frontend/pruebas/datos-planes-importar.test.ts) y el
// «nuevo plan» del art. 12, par. 5 (cargaNuevoPlan, frontend/src/dominio/planes-norma.ts) sobre la semilla ficticia de
// la demo. tests/unit/test_planes_parte4.py comprueba que el backend las ACEPTA tal cual (mismo cuerpo, sin quitar ni
// agregar llaves) y tests/integracion/test_planes_parte4_api.py las importa en una base de prueba. Solo datos ficticios;
// no toca ninguna base ni Supabase.
//
// Uso (desde la raíz del repositorio; necesita esbuild, el de frontend/node_modules):
//   node backend/tests/unit/generar_paridad_importar.mjs
//   CE_ESBUILD=/ruta/a/frontend/node_modules/esbuild/lib/main.js node backend/tests/unit/generar_paridad_importar.mjs
//
// Guarda además la huella SHA-256 (saltos de línea LF) de cada archivo TypeScript usado: si alguien cambia el lector o
// la carga en la 3.0, la prueba falla hasta volver a generar este archivo y revisar el backend.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(AQUI, '..', '..', '..');
const SRC = path.join(RAIZ, 'frontend', 'src');
export const FUENTES = ['dominio/planes-importar.ts', 'dominio/planes-norma.ts', 'datos/demo/planes-semilla.ts'];

const huella = texto => createHash('sha256').update(texto.replace(/\r\n/g, '\n'), 'utf8').digest('hex');

async function cargarEsbuild() {
  if (process.env.CE_ESBUILD) return import(pathToFileURL(process.env.CE_ESBUILD).href);
  const requerir = createRequire(path.join(RAIZ, 'frontend', 'package.json'));
  return requerir('esbuild');
}

const esbuild = await cargarEsbuild();
const entrada = `
import { cargaImportacion, leerLibroPlan } from ${JSON.stringify(path.join(SRC, 'dominio', 'planes-importar.ts'))};
import { cargaNuevoPlan } from ${JSON.stringify(path.join(SRC, 'dominio', 'planes-norma.ts'))};
import { semillaPlanes } from ${JSON.stringify(path.join(SRC, 'datos', 'demo', 'planes-semilla.ts'))};
export { cargaImportacion, leerLibroPlan, cargaNuevoPlan, semillaPlanes };
`;
const salida = await esbuild.build({
  stdin: { contents: entrada, resolveDir: SRC, loader: 'ts' },
  bundle: true,
  format: 'esm',
  platform: 'node',
  write: false
});
const temporal = path.join(AQUI, '.paridad_importar_temporal.mjs');
fs.writeFileSync(temporal, salida.outputFiles[0].text);
let m;
try {
  m = await import(pathToFileURL(temporal).href);
} finally {
  fs.rmSync(temporal, { force: true });
}

const HOY = '2026-11-15';
// Hoja PM_01 FICTICIA, ya en filas (igual a frontend/pruebas/datos-planes-importar.test.ts:11-57)
const filas = [
  ['CONTRALORÍA GENERAL DE SANTIAGO DE CALI'],
  ['Nombre de la actuación de control fiscal (2): ', 'Auditoría ficticia de importación'],
  ['Fecha de suscripción (4): 15 de enero de 2026'],
  [
    'N° hallazgo (6)',
    'Descripción de la condición y causa del hallazgo (7)',
    'Connotación del hallazgo (8)',
    'Acción de Correctiva (10)',
    'Meta (11)',
    'Lugar de verificación (13)',
    'Fecha terminación de la Actividad (14)',
    'Responsable (Nombre y Cargo) (15)',
    'Descripción del avance de la acción (16)',
    'Fecha de corte (17)',
    '% de avance (18)',
    'Observaciones DACI'
  ],
  [
    '1',
    'Los expedientes no tienen lista de chequeo',
    'Administrativa',
    'Adoptar lista de chequeo',
    'Lista adoptada',
    'Secretaría de Salud Pública',
    '31/12/2026',
    'Secretario de Salud Pública',
    'Se adoptó la lista',
    '30/06/2026',
    '50%',
    'Precisar la meta'
  ],
  ['2', 'Pagos sin soporte', 'Administrativa fiscal', 'Conciliar pagos', 'Conciliaciones', '', '30/09/2026', '', '', '', '', '']
];
// Dependencia ficticia con id 21: la prueba de integración lo reemplaza por la dependencia A de su base.
const deps = [{ id: 21, nombre: 'Secretaría de Salud Pública' }];
const imp = m.leerLibroPlan([{ nombre: 'PM_01', filas }], 'plan-ficticio.xlsx', deps, { planes: [], hallazgos: [] });
const excel = m.cargaImportacion(imp, [{ id: 3, nombre: 'Contraloría General de Santiago de Cali' }], HOY);
// Importar.tsx:137-139 agrega el oficio sugerido (scripts 19 y 20): sin oficio, los dos quedan en null
const excelConOficio = structuredClone(excel);
Object.assign(excelConOficio.plan, { requerimiento_id: null }, { fecha_radicacion_informe: null });

// Nuevo plan (art. 12, par. 5) con la semilla de la demo (frontend/pruebas/paridad-planes-norma.test.ts:22-28 y :171)
const st = m.semillaPlanes(HOY);
const p1 = st.planes[0];
Object.assign(p1, { fecha_radicacion_informe: '2025-02-03', fecha_suscripcion: '2025-02-28', estado: 'en_ejecucion' });
// Calificación FICTICIA inferior a 100 en dos acciones del plan (cumplimiento 2, efectividad 0 y 1): así entran al nuevo plan
st.acciones
  .filter(a => a.plan_id === p1.id)
  .slice(0, 2)
  .forEach((a, i) => Object.assign(a, { cal_cumplimiento: 2, cal_efectividad: i }));
const nuevoPlan = m.cargaNuevoPlan(p1, st, HOY, HOY);
if (!nuevoPlan.hallazgos.length) throw new Error('La carga del nuevo plan quedó sin hallazgos: revise la semilla');

const cargas = [
  { nombre: 'excel_pm01', carga: excel },
  { nombre: 'excel_pm01_con_oficio', carga: excelConOficio },
  { nombre: 'nuevo_plan', carga: nuevoPlan }
];
const fuentes = Object.fromEntries(
  FUENTES.map(n => [`frontend/src/${n}`, huella(fs.readFileSync(path.join(SRC, n), 'utf8'))])
);
const destino = path.join(AQUI, 'paridad_importar.json');
fs.writeFileSync(destino, JSON.stringify({ fuentes, hoy: HOY, cargas }, null, 2) + '\n');
console.log('Escrito ' + path.relative(RAIZ, destino));
