// TEMPORAL (26-dic-2026): mutaciones PROPIAS del validador del PR #258 (distintas de temp-mutar-258.cjs). Cada una rompe
// algo y alguna prueba debe FALLAR. Datos ficticios, PGlite; nada contra Supabase real. No se une a main.
const fs = require('fs');
const { spawnSync } = require('child_process');
const correr = p => spawnSync(process.execPath, [p], { encoding: 'utf8' });
const PRUEBAS = ['tests/restaurar-copia-danada.test.mjs', 'tests/respaldo.test.cjs', 'tests/ensayo-recuperacion.test.mjs', 'tests/copia-descargas-56.test.mjs'];
const R = 'scripts/restaurar-respaldo.mjs';
const C = 'scripts/trasladar-cuentas/recrear-desde-copia.mjs';
const A = 'scripts/restaurar-archivos.mjs';
const M = [
  ['N1 deja el .parcial con los datos (copia en vez de renombrar)', R, "fs.renameSync(salida + '.parcial', salida);", "fs.copyFileSync(salida + '.parcial', salida);"],
  ['N2 rechaza tablas ausentes con conteo 0 (como producción sin pm_avisos)', R, '&& copia.conteo[t] > 0)', '&& copia.conteo[t] >= 0)'],
  ['N3 no nota una cadena abierta al final del texto', R, "if (prof !== 0 || enCadena) throw", 'if (prof !== 0) throw'],
  ['N4 solo nota filas de MENOS (no de más)', R, 'copia.conteo[t] !== textos[t].length)', 'copia.conteo[t] > textos[t].length)'],
  ['N5 bloqueo corto para la persona retirada', C, '{ ban_duration: BLOQUEO }', "{ ban_duration: '24h' }"],
  ['N6 restaurar-archivos acepta http://localhost.<otro>', A, "(:\\d+)?$/;", '(:\\d+)?/;'],
  ['N7 recrear-desde-copia acepta http://localhost.<otro>', C, "(:\\d+)?$/.test(base)", '(:\\d+)?/.test(base)'],
  ['N8 no nota cierres de más (prof < 0)', R, "if (prof !== 0 || enCadena) throw", 'if (prof > 0 || enCadena) throw'],
  ['N9 gzip cortado se lee a medias sin error', R, 'datos = zlib.gunzipSync(datos);', 'datos = zlib.gunzipSync(datos, { finishFlush: zlib.constants.Z_SYNC_FLUSH });'],
  ['N10 (control de cccdfab) la prueba del 56 sin borrar el conteo', 'tests/copia-descargas-56.test.mjs', '  delete sinTabla.conteo.descargas; delete sinTabla.conteo.pm_avisos; delete sinTabla.conteo.pm_motivos;\n', ''],
  ['N11 perfiles sin correo válido pasan', C, " || !/^[^@\\s]+@[^@\\s]+$/.test(p.email || '')", '']
];
if (process.env.SOLO_REVISAR) { for (const [n, f, a] of M) console.log(fs.readFileSync(f, 'utf8').includes(a) ? 'aplica' : 'NO APLICA', n); process.exit(0); }
for (const p of PRUEBAS) {
  const r = correr(p);
  console.log('SIN MUTAR', p, r.status, (r.stdout + r.stderr).trim().split('\n').filter(l => /verificaciones|comprobaciones|OK|correctas/.test(l)).pop() || '');
  if (r.status !== 0 || /OMITIDA/.test(r.stdout)) { console.log(r.stdout, r.stderr); process.exit(1); }
}
let det = 0, apl = 0;
for (const [nom, f, a, b] of M) {
  const o = fs.readFileSync(f, 'utf8');
  if (!o.includes(a)) { console.log('NO APLICA', nom); continue; }
  apl++;
  fs.writeFileSync(f, o.replace(a, b));
  let rs;
  try { rs = PRUEBAS.map(correr); } finally { fs.writeFileSync(f, o); }
  const malas = rs.map((x, i) => (x.status !== 0 ? PRUEBAS[i] : null)).filter(Boolean);
  const r = rs[PRUEBAS.indexOf(malas[0])] || rs[0];
  det += malas.length > 0;
  console.log(malas.length ? 'DETECTADA' : 'NO DETECTADA', nom, '·', malas.join(', '), '·',
    ((r.stderr || r.stdout).trim().split('\n').filter(l => /AssertionError|Error/.test(l))[0] || '').slice(0, 200));
}
console.log(`validador: ${det}/${apl} aplicadas detectadas (de ${M.length})`);
