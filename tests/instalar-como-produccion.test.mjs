/* scripts/generar-instalador.mjs --como-produccion (hallazgo AD-50, L-56): la misma instalación del 00 SIN los dos scripts que en
   producción no se instalaron a propósito, el 24 (avisos diarios, tabla pm_avisos) y el 37 (rol ce_app).
   En un PostgreSQL real (PGlite), sin Supabase: se instala de una sola vez en una base vacía, su verificación final sale bien,
   y lo ÚNICO que la diferencia de la instalación completa es lo del 24 y lo del 37. No compara con la producción real.
   La parte de PGlite se omite sin CE_PGLITE. */
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { abrirPglite, leerScript, leerConsulta, RAIZ } from './ayuda-pglite.mjs';
import { generar, EXCLUIDOS, SIN_INSTALAR_EN_PRODUCCION } from '../scripts/generar-instalador.mjs';

let n = 0;
const eq = (real, esperado, msg) => { assert.deepStrictEqual(real, esperado, msg); n++; };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ce-como-prod-'));
const RUTA_00 = path.join(RAIZ, 'supabase', '00_instalar_todo.sql');
const correr = (...a) => spawnSync(process.execPath, [path.join(RAIZ, 'scripts', 'generar-instalador.mjs'), ...a], { encoding: 'utf8' });
const secciones = s => [...s.matchAll(/^-- >{20} (\d{2})_[^ ]+\.sql <{20}$/gm)].map(m => m[1]);

// --- 1. El archivo: solo faltan el 24 y el 37; el 00 no cambia; opciones mal usadas no escriben nada
const s00 = fs.readFileSync(RUTA_00, 'utf8');
const salida = path.join(tmp, 'sub', 'instalar.sql');
const r = correr('--como-produccion', '--salida', salida);
eq(r.status, 0, r.stderr);
const sql = fs.readFileSync(salida, 'utf8');
eq(sql, generar({ comoProduccion: true }), 'la consola y el módulo generan lo mismo');
eq(Object.keys(SIN_INSTALAR_EN_PRODUCCION), ['24', '37'], 'los dos scripts que producción no tiene');
eq(secciones(s00).filter(x => !secciones(sql).includes(x)), ['24', '37'], 'solo se quitan el 24 y el 37');
eq(secciones(sql), secciones(s00).filter(x => !['24', '37'].includes(x)), 'el resto va igual y en el mismo orden');
eq(Object.keys(EXCLUIDOS).some(x => secciones(sql).includes(x)), false, 'tampoco trae los que el 00 excluye');
eq([(sql.match(/^begin;$/gm) || []).length, (sql.match(/^commit;$/gm) || []).length], [1, 1], 'una sola transacción');
for (const mal of [['--como-produccion', '--salida', RUTA_00], ['--como-produccion', '--salida'], ['--salida', salida], ['--como-produccion', '--revisar'],
  ['--como-producion'], ['--como-produccion', 'x.sql'], ['--como-produccion', '--salida', '--revisar']])
  eq(correr(...mal).status, 2, 'se rechaza: ' + mal[0] + ' ' + (mal[1] ?? ''));
eq(fs.readFileSync(RUTA_00, 'utf8'), s00, 'el 00 no se tocó');

// --- 2. Instalada de verdad
let db = await abrirPglite('instalación como producción');
if (db) {
  const instalar = async (d, texto) => {
    const v = await d.exec(texto);
    const huella = JSON.parse((await d.query(leerConsulta('huella_esquema.sql'))).rows[0].huella);
    const rol = (await d.query(`select count(*)::int as c from pg_roles where rolname = 'ce_app'`)).rows[0].c;
    await d.close();
    return { v: v[v.length - 1].rows[0], huella, rol };
  };
  const prod = await instalar(db, sql);
  eq([Number(prod.v.tablas_faltantes), prod.v.funciones_ok], [0, true], 'verificación final de la instalación como producción');
  eq([prod.huella.tablas.length, prod.huella.tablas.some(t => t.tabla === 'pm_avisos'), prod.rol], [28, false, 0], '28 tablas (con pm_motivos del 60), sin pm_avisos y sin el rol ce_app');
  db = await abrirPglite('instalación completa');
  const todo = await instalar(db, leerScript('00_instalar_todo.sql'));
  eq([todo.huella.tablas.length, todo.rol], [29, 1], 'la completa: 29 tablas y el rol ce_app');
  // Lo que sobra en la completa es SOLO lo que crea el 24 (el 37 no crea objetos en public)
  const s24 = leerScript('24_avisos_planes.sql');
  for (const sec of Object.keys(todo.huella)) {
    const a = new Set(prod.huella[sec].map(x => JSON.stringify(x))), b = new Set(todo.huella[sec].map(x => JSON.stringify(x)));
    eq([...a].filter(x => !b.has(x)), [], `${sec}: como producción no trae nada que la completa no tenga`);
    const deMas = todo.huella[sec].filter(x => !a.has(JSON.stringify(x)));
    eq(deMas.filter(x => !(x.tabla === 'pm_avisos' || (['config'].includes(x.tabla) && s24.includes(x.columna ?? x.nombre)))), [], `${sec}: lo que falta es solo del 24`);
  }
}
fs.rmSync(tmp, { recursive: true, force: true });
console.log(`instalar-como-produccion.test.mjs: ${n} verificaciones OK${db ? '' : ' (sin PGlite: solo el texto)'}`);
