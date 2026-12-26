// TEMPORAL: cada mutación rompe una corrección del PR #258; la prueba indicada debe FALLAR. Sin mutar, deben pasar.
const fs = require('fs');
const { spawnSync } = require('child_process');
const correr = p => spawnSync(process.execPath, [p], { encoding: 'utf8' });
const PRUEBAS = ['tests/restaurar-copia-danada.test.mjs', 'tests/respaldo.test.cjs', 'tests/ensayo-recuperacion.test.mjs', 'tests/copia-descargas-56.test.mjs'];
for (const p of PRUEBAS) {
  const r = correr(p);
  console.log('SIN MUTAR', p, r.status, (r.stdout + r.stderr).trim().split('\n').pop());
  if (r.status !== 0 || /OMITIDA/.test(r.stdout)) { console.log(r.stdout, r.stderr); process.exit(1); }
}
const R = 'scripts/restaurar-respaldo.mjs';
const P = 'tests/restaurar-copia-danada.test.mjs';
const M = [
  ['gzip sin control (traza cruda)', R, '    detener(`${DANADA}: el comprimido', "    throw new Error('crudo'); detener(`${DANADA}: el comprimido"],
  ['JSON sin control (traza cruda)', R, '  detener(`${DANADA}: su contenido no es un JSON', "  throw new Error('crudo'); detener(`${DANADA}: su contenido no es un JSON"],
  ['sin revisar el orden', R, '  detener(`${DANADA}: no trae el orden de restauración.', '  void (`${DANADA}: no trae el orden de restauración.'],
  ['sin revisar tabla sin datos', R, 'if (sinDatos.length)\n', 'if (false)\n'],
  ['sin revisar tablas fuera del orden', R, 'if (sinOrden.length)', 'if (false)'],
  ['sin revisar nombres', R, 'if (nombreMalo !== undefined)', 'if (false)'],
  ['sin revisar el conteo', R, '  if (copia.conteo && t in copia.conteo && copia.conteo[t] !== textos[t].length)', '  if (false)'],
  ['texto cortado sin control', R, "    detener(`${DANADA}: el texto de la tabla ${t}", "    throw e; detener(`${DANADA}: el texto de la tabla ${t}"],
  ['filas que no son objeto', R, "if (!f.startsWith('{'))", 'if (false)'],
  ['sin transacción', R, '\nbegin;\n', '\n'],
  ['sin revisar columnas que faltan', R, "raise exception 'A esta base le faltan columnas", "raise warning 'A esta base le faltan columnas"],
  ['sin revisar tablas que faltan', R, "raise exception 'A esta base le faltan tablas", "raise warning 'A esta base le faltan tablas"]
];
let det = 0;
for (const [nom, f, a, b] of M) {
  const o = fs.readFileSync(f, 'utf8');
  if (!o.includes(a)) { console.log('NO APLICA', nom); continue; }
  fs.writeFileSync(f, o.replace(a, b));
  // Detectada si ALGUNA de las tres pruebas falla con la mutación puesta
  const rs = PRUEBAS.map(correr);
  fs.writeFileSync(f, o);
  const malas = rs.map((x, i) => (x.status !== 0 ? PRUEBAS[i] : null)).filter(Boolean);
  const r = rs[PRUEBAS.indexOf(malas[0])] || rs[0];
  const d = malas.length > 0;
  if (d) console.log('  la detecta:', malas.join(', '));
  det += d;
  console.log(d ? 'DETECTADA' : 'NO DETECTADA', nom, '·', (r.stderr || r.stdout).trim().split('\n').filter(l => /AssertionError|Error/.test(l))[0] || '');
}
console.log(`${det}/${M.length} mutaciones detectadas`);
if (det !== M.length) process.exit(1);
