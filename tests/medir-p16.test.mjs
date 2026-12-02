/* Consulta de solo lectura de la tarea C8 de la hoja de ruta, en un PostgreSQL real (PGlite), con datos inventados:
     supabase/consultas/medir_p16_textos.sql   (P16: señales de datos de particulares, sensibles o de menores en textos libres)
   Comprueba que corre sin error, que cuenta lo esperado, que devuelve SOLO CONTEOS (ningún texto de las filas ni nombres de
   archivos) y que NO escribe nada (se ejecuta en una transacción de solo lectura y se compara una fotografía de todas
   las tablas antes y después).
   Como rls.test.mjs, se omite si no se indica CE_PGLITE (carpeta con node_modules/@electric-sql/pglite). */
import assert from 'node:assert';
import { abrirPglite, leerScript, leerConsulta } from './ayuda-pglite.mjs';

const db = await abrirPglite('consulta de medición P16');
if (!db) process.exit(0);
let n = 0;
const eq = (real, esperado, msg) => { assert.deepStrictEqual(real, esperado, msg); n++; };
const ok = (cond, msg) => { assert.ok(cond, msg); n++; };
const num = x => Number(x);

const P16 = leerConsulta('medir_p16_textos.sql');

// --- 1. Es un único «select»: sin instrucciones que escriban (se quitan los comentarios antes de revisar)
{
  const codigo = P16.split('\n').filter(l => !/^\s*--/.test(l)).join('\n');
  ok(!/\b(insert|update|delete|drop|alter|create|truncate|grant|revoke|vacuum|reindex|call|do)\b/i.test(codigo), 'no trae instrucciones que escriban');
  eq(codigo.trim().replace(/;\s*$/, '').includes(';'), false, 'es una sola sentencia');
  ok(/solo\s+lectura/i.test(P16.split('\n').slice(0, 6).join('\n')), 'el encabezado explica que es de solo lectura');
  ok(/solo conteos/i.test(P16), 'el encabezado dice que devuelve solo conteos');
}

// --- 2. La base completa con datos inventados (nada real)
await db.exec(leerScript('00_instalar_todo.sql'));
await db.exec(`
  insert into public.historico_requerimientos (vigencia, organismo, ente, oportunidad, asunto, observaciones) values
    (2026, 'Secretaría de Cultura', 'Contraloría General de la República', 'A tiempo',
       'Solicitud del señor Juan Ejemplo con C.C. 12345678 sobre su caso', null),
    (2026, 'Secretaría de Cultura', 'Contraloría General de la República', 'A tiempo',
       'Menor de edad con diagnóstico de cáncer; contacto 300 123 4567', ''),
    (2026, 'Secretaría de Cultura', 'Contraloría General de la República', 'A tiempo',
       'Comunidad afrodescendiente solicitó información', 'Escribió desde persona.inventada@example.com; valor 1.500.000'),
    (2026, 'Secretaría de Cultura', 'Contraloría General de la República', 'A tiempo', null, null);
  insert into public.notificaciones (organismo, destinatario, plantilla, mensaje) values
    ('Secretaría de Cultura', 'Persona Inventada Uno', 'prueba', 'Cordial saludo. Contacto 3109876543 y oficina@cali.gov.co');
  insert into storage.objects (bucket_id, name) values ('soportes', 'carpeta-inventada/archivo-secreto-inventado.pdf');
`);

// Fotografía de todo el contenido: filas de cada tabla (md5 del contenido)
async function fotografia() {
  const tablas = (await db.query(`select table_name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE' order by 1`)).rows.map(x => x.table_name);
  const f = {};
  for (const t of tablas) f[t] = (await db.query(`select count(*)::int as n, md5(coalesce(string_agg(x::text, '|' order by x::text), '')) as h from public.${t} x`)).rows[0];
  return f;
}
// Ejecuta la consulta en una transacción de SOLO LECTURA: si escribiera algo, PostgreSQL la rechazaría
async function enSoloLectura(sql) {
  await db.exec('begin');
  try {
    await db.exec('set transaction read only');
    const r = await db.exec(sql);
    return r[r.length - 1].rows;
  } finally {
    await db.exec('rollback');
  }
}

// --- 3. Cifras esperadas
const antes = await fotografia();
const filas = await enSoloLectura(P16);
eq(await fotografia(), antes, 'no cambió ninguna tabla');

const parte = k => filas.filter(x => x.parte === k);
const porPatron = Object.fromEntries(parte(2).map(x => [x.patron, num(x.filas)]));
eq(porPatron, {
  documento_con_etiqueta: 1, nombre_con_tratamiento: 1, menor_de_edad: 1, salud: 1, celular: 2,
  correo_no_cali: 1, numero_con_puntos: 1, otros_sensibles: 1
}, 'totales por patrón (el correo @cali.gov.co no cuenta)');

const detalle = Object.fromEntries(parte(3).map(x => [`${x.tabla}.${x.columna}.${x.patron}`, num(x.filas)]));
eq(detalle, {
  'historico_requerimientos.asunto.documento_con_etiqueta': 1,
  'historico_requerimientos.asunto.nombre_con_tratamiento': 1,
  'historico_requerimientos.asunto.menor_de_edad': 1,
  'historico_requerimientos.asunto.salud': 1,
  'historico_requerimientos.asunto.celular': 1,
  'historico_requerimientos.asunto.otros_sensibles': 1,
  'historico_requerimientos.observaciones.correo_no_cali': 1,
  'historico_requerimientos.observaciones.numero_con_puntos': 1,
  'notificaciones.mensaje.celular': 1
}, 'detalle por tabla, columna y patrón');

const revisadas = Object.fromEntries(parte(1).map(x => [`${x.tabla}.${x.columna}`, num(x.filas)]));
eq(revisadas, { 'historico_requerimientos.asunto': 3, 'historico_requerimientos.observaciones': 1, 'notificaciones.mensaje': 1 },
  'filas con texto: se descartan los nulos y los vacíos');

eq(parte(4).map(x => `${x.tabla}|${x.columna}|${num(x.filas)}`), ['pm_avances|soporte_path|0', 'requerimientos|soporte_path|0', 'storage.objects|depósito = soportes|1'],
  'archivos: solo cantidades por depósito');

// --- 4. Solo conteos: ningún valor del resultado contiene texto de las filas ni nombres de archivos
const prohibidos = ['Juan Ejemplo', '12345678', 'inventada', '3109876543', '300 123 4567', 'archivo-secreto', 'Persona Inventada', 'afrodescendiente'];
const tiposOk = filas.every(x => ['parte', 'filas'].every(c => typeof x[c] === 'number' || typeof x[c] === 'bigint' || /^[0-9]+$/.test(String(x[c]))));
ok(tiposOk, 'las columnas numéricas son números');
const todo = JSON.stringify(filas, (_, v) => (typeof v === 'bigint' ? String(v) : v));
for (const p of prohibidos) ok(!todo.includes(p), `el resultado no contiene «${p}»`);
eq([...new Set(filas.map(x => Object.keys(x).join(',')))], ['parte,tabla,columna,patron,filas'], 'el resultado tiene solo las columnas parte, tabla, columna, patrón y filas');

await db.close();
console.log(`medir-p16.test.mjs: ${n} verificaciones OK`);
