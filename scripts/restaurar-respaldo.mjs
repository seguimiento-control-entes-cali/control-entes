#!/usr/bin/env node
/**
 * Convierte una copia de seguridad (respaldo_AAAA-MM-DD_HHMM.json.gz, creada por la función "respaldo")
 * en un archivo SQL que restaura las tablas de la app tal como estaban en ese momento.
 *
 *   node scripts/restaurar-respaldo.mjs respaldo_2026-10-25_2300.json.gz            → restaurar.sql (todas las tablas)
 *   node scripts/restaurar-respaldo.mjs respaldo.json.gz --tablas requerimientos,pm_acciones
 *   node scripts/restaurar-respaldo.mjs respaldo.json.gz --sin-columnas config.avisos_activo   → descarta esas columnas de la copia
 *
 * La base puede ser más nueva que la copia (las columnas que la copia no trae quedan con su valor por defecto). Si es más
 * vieja y le faltan tablas o columnas de la copia, el SQL se detiene antes de borrar nada y las nombra.
 *
 * El SQL se ejecuta como una sola transacción: si algo falla, no cambia nada.
 *   psql "postgresql://postgres:<clave>@<servidor>:5432/postgres" -v ON_ERROR_STOP=1 -f restaurar.sql
 * Ver docs/RESPALDOS.md. Los usuarios de acceso (auth.users) no se tocan: la restauración es para el mismo proyecto.
 *
 * Formato 3 (supabase/23): cada tabla viene como el texto JSON de PostgreSQL y se pasa tal cual, sin convertir los
 * números a JavaScript, para que los decimales (100.00) y las huellas de la auditoría queden idénticos.
 * Formato 2 (copias anteriores): se restaura igual, pero los decimales terminados en cero ya vienen sin sus ceros y
 * la verificación de la cadena de auditoría puede fallar después de restaurar.
 *
 * Copias CIFRADAS (empiezan por la marca CEAES1; supabase/functions/respaldo/cifrado.js): la frase va en la variable de
 * entorno RESPALDO_CLAVE, nunca en la línea de órdenes ni en archivos:
 *   PowerShell:  $env:RESPALDO_CLAVE = '<frase>'; node scripts/restaurar-respaldo.mjs respaldo_….json.gz
 *   bash:        RESPALDO_CLAVE='<frase>' node scripts/restaurar-respaldo.mjs respaldo_….json.gz
 * Una copia sin cifrar se restaura igual que siempre (la variable no hace falta).
 */
import fs from 'node:fs';
import zlib from 'node:zlib';
import path from 'node:path';
import { estaCifrado, descifrar } from '../supabase/functions/respaldo/cifrado.js';

const args = process.argv.slice(2);
const archivo = args.find(a => !a.startsWith('--'));
if (!archivo) {
  console.error('Uso: node scripts/restaurar-respaldo.mjs <respaldo.json.gz> [--tablas t1,t2] [--sin-columnas t.c,t.c] [--salida restaurar.sql]');
  process.exit(2);
}
const opt = n => {
  const i = args.indexOf('--' + n);
  return i >= 0 ? args[i + 1] : null;
};
/* Toda copia dañada se detiene aquí con un mensaje claro, ANTES de escribir el SQL (así no queda un restaurar.sql a medias). */
const detener = mensaje => {
  console.error(mensaje);
  process.exit(1);
};
const DANADA = 'La copia está dañada o incompleta';
if (!fs.existsSync(archivo)) detener(`No existe el archivo ${archivo}.`);
let datos = fs.readFileSync(archivo);
if (estaCifrado(datos)) {
  try {
    datos = Buffer.from(await descifrar(new Uint8Array(datos), process.env.RESPALDO_CLAVE || ''));
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
if (datos[0] === 0x1f && datos[1] === 0x8b) {
  try {
    datos = zlib.gunzipSync(datos); // comprueba también la suma CRC: un archivo cortado o cambiado no pasa
  } catch {
    detener(`${DANADA}: el comprimido (.gz) está cortado o cambiado. No se generó nada.`);
  }
}
let copia;
try {
  copia = JSON.parse(datos.toString('utf8'));
} catch {
  detener(`${DANADA}: su contenido no es un JSON completo. No se generó nada.`);
}
if (!copia || copia.formato !== 'control-entes-respaldo') {
  console.error('El archivo no es una copia de seguridad de Control de Entes.');
  process.exit(1);
}
/* Divide el texto de un arreglo JSON en el texto de cada elemento, sin interpretar números ni cadenas */
const elementos = texto => {
  const out = [];
  let prof = 0, enCadena = false, escape = false, inicio = -1;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (enCadena) {
      if (escape) escape = false;
      else if (c === '\\') escape = true;
      else if (c === '"') enCadena = false;
      continue;
    }
    if (c === '"') enCadena = true;
    else if (c === '[' || c === '{') {
      if (prof === 1 && inicio < 0) inicio = i;
      prof++;
    } else if (c === ']' || c === '}') {
      prof--;
      if (prof === 1 && inicio >= 0) { out.push(texto.slice(inicio, i + 1)); inicio = -1; }
    }
  }
  if (prof !== 0 || enCadena) throw new Error('El texto de una tabla no es un arreglo JSON completo');
  return out;
};
const v3 = copia.version >= 3;
if (v3 && !copia.tablas_texto) {
  console.error('La copia dice ser formato 3 pero no trae tablas_texto.');
  process.exit(1);
}
// Filas de cada tabla como texto JSON (formato 3: el de PostgreSQL; formato 2: el de JavaScript)
const filasTexto = t => (v3 ? elementos(copia.tablas_texto[t]) : copia.tablas[t].map(f => JSON.stringify(f)));
const fuente = v3 ? copia.tablas_texto : copia.tablas;
if (!fuente || typeof fuente !== 'object') detener(`${DANADA}: no trae las tablas. No se generó nada.`);
if (!Array.isArray(copia.orden_restauracion) || !copia.orden_restauracion.length)
  detener(`${DANADA}: no trae el orden de restauración. No se generó nada.`);
const nombreMalo = [...copia.orden_restauracion, ...Object.keys(fuente)].find(t => typeof t !== 'string' || !/^[a-z_][a-z0-9_]*$/.test(t));
if (nombreMalo !== undefined) detener(`${DANADA}: nombre de tabla inválido (${String(nombreMalo).slice(0, 60)}). No se generó nada.`);
// Una tabla cuyo conteo dice que tenía filas pero cuyos datos no vienen es un daño: restaurar sin ella mezclaría datos de dos
// días. (Si la tabla no existía al hacer la copia, la función respaldo la anota con conteo 0 y no trae datos: eso es normal.)
const sinDatos = copia.orden_restauracion.filter(t => !(t in fuente) && copia.conteo && copia.conteo[t] > 0);
if (sinDatos.length)
  detener(`${DANADA}: nombra estas tablas pero no trae sus datos: ${sinDatos.join(', ')}. No se generó nada.`);
const sinOrden = Object.keys(fuente).filter(t => !copia.orden_restauracion.includes(t));
if (sinOrden.length) detener(`${DANADA}: trae tablas que no están en su orden: ${sinOrden.join(', ')}. No se generó nada.`);
if (!v3)
  console.warn('Aviso: copia en formato 2. Los decimales terminados en cero (100.00) vienen sin sus ceros y la\n' +
    'verificación de la cadena de auditoría puede fallar después de restaurar. Use una copia en formato 3.');
const pedidas = opt('tablas') ? opt('tablas').split(',').map(s => s.trim()) : null;
const orden = copia.orden_restauracion.filter(t => fuente[t] && (!pedidas || pedidas.includes(t)));
if (pedidas) {
  const faltan = pedidas.filter(t => !orden.includes(t));
  if (faltan.length) {
    console.error('Tablas que no están en la copia: ' + faltan.join(', '));
    process.exit(1);
  }
}
// Separador de texto que no aparezca dentro de los datos
const marca = texto => {
  let m = 'ce';
  while (texto.includes('$' + m + '$')) m += 'x';
  return '$' + m + '$';
};
const LOTE = 500;
const textos = {};
for (const t of orden) {
  try {
    textos[t] = filasTexto(t);
    for (const f of textos[t]) if (!f.startsWith('{')) throw new Error('fila que no es un objeto');
  } catch (e) {
    detener(`${DANADA}: el texto de la tabla ${t} está cortado o cambiado (${e.message}). No se generó nada.`);
  }
  // La función respaldo anota cuántas filas trae cada tabla (conteo): si no cuadra, falta o sobra algo
  if (copia.conteo && t in copia.conteo && copia.conteo[t] !== textos[t].length)
    detener(`${DANADA}: la tabla ${t} trae ${textos[t].length} filas y su conteo dice ${copia.conteo[t]}. No se generó nada.`);
}
// Columnas que trae la copia en cada tabla. Solo esas se escriben: si la base tiene columnas más nuevas (un script ejecutado
// después de la copia), quedan con su valor por defecto, igual que las dejó ese script en las filas que ya existían. Con
// «select *» quedarían en NULL y una columna obligatoria impediría restaurar cualquier copia anterior a ella.
const ident = c => '"' + c.replace(/"/g, '""') + '"';
const columnas = {};
for (const t of orden) {
  const cs = new Set();
  for (const f of textos[t]) for (const c of Object.keys(JSON.parse(f))) cs.add(c);
  columnas[t] = [...cs];
}
// Columnas de la copia que se descartan a propósito (la base ya no las tiene): --sin-columnas tabla.columna,tabla.columna
const descartar = opt('sin-columnas') ? opt('sin-columnas').split(',').map(x => x.trim()) : [];
const ajenas = descartar.filter(x => !orden.some(t => columnas[t].some(c => `${t}.${c}` === x)));
if (ajenas.length) {
  console.error('Columnas que no están en la copia: ' + ajenas.join(', '));
  process.exit(1);
}
for (const t of orden) columnas[t] = columnas[t].filter(c => !descartar.includes(`${t}.${c}`));
const literal = x => `'${x.replace(/'/g, "''")}'`;
let sql = `-- Restauración de la copia ${path.basename(archivo)} (formato ${copia.version}, creada ${copia.creado} por ${copia.creado_por})
-- Tablas: ${orden.join(', ')}
-- Todo ocurre en una sola transacción: si algo falla, la base queda como estaba.
begin;
set local session_replication_role = replica;  -- sin disparadores mientras se restaura (la auditoría se restaura tal cual)
`;
// Antes de borrar nada: (1) si a esta base le falta una tabla que sí viene en la copia (un script sin ejecutar), se detiene
// con un mensaje claro, y lo mismo si le falta una columna (json_populate_recordset la descartaría sin avisar); (2) si la base tiene tablas que la copia no trae (copia hecha antes de que existieran), lo avisa:
// esas tablas quedan como estaban. La lista (2) sale de la base, no de una lista escrita a mano.
const lista = orden.map(t => `'${t}'`).join(', ');
sql += `do $$
declare
  v text;
begin
  select string_agg(t, ', ') into v from unnest(array[${lista}]::text[]) as t where to_regclass('public.' || t) is null;
  if v is not null then
    raise exception 'A esta base le faltan tablas que vienen en la copia: %. Instale antes los scripts de supabase/ que las crean. No se cambió nada.', v;
  end if;
  select string_agg(c, ',' order by c) into v from unnest(array[${orden.flatMap(t => columnas[t].map(c => literal(`${t}.${c}`))).join(', ')}]::text[]) as c
   where not exists (select 1 from information_schema.columns i where i.table_schema = 'public' and i.table_name || '.' || i.column_name = c);
  if v is not null then
    raise exception 'A esta base le faltan columnas que vienen en la copia: %. Instale antes los scripts de supabase/ que las crean (o, para descartarlas a propósito, genere de nuevo este archivo agregando --sin-columnas y esa misma lista). No se cambió nada.', v;
  end if;
${pedidas ? '' : `  select string_agg(relname, ', ' order by relname) into v from pg_class
   where relnamespace = 'public'::regnamespace and relkind in ('r', 'p') and relname <> all (array[${lista}]::text[]);
  if v is not null then
    raise warning 'La copia no trae estas tablas y quedan como estaban: %', v;
  end if;
`}end $$;
`;
for (const t of [...orden].reverse()) sql += `delete from public.${t};\n`;
const enLaCopia = {};
for (const t of orden) {
  const filas = textos[t], cols = columnas[t].map(ident).join(', ');
  enLaCopia[t] = filas.length;
  sql += `\n-- ${t}: ${filas.length} registros\n`;
  for (let i = 0; i < filas.length; i += LOTE) {
    const j = '[' + filas.slice(i, i + LOTE).join(',') + ']',
      q = marca(j);
    sql += `insert into public.${t} (${cols}) overriding system value select ${cols} from json_populate_recordset(null::public.${t}, ${q}${j}${q});\n`;
  }
  // Los contadores de las llaves numéricas continúan desde el último valor restaurado
  if (filas.length && typeof JSON.parse(filas[0]).id === 'number') sql += `select setval(s, greatest(coalesce((select max(id) from public.${t}), 0), 1)) from (select pg_get_serial_sequence('public.${t}', 'id') as s) x where s is not null;\n`;
}
sql += `\n-- Verificación\n` + orden.map(t => `select '${t}' as tabla, count(*) as registros, ${enLaCopia[t]} as en_la_copia from public.${t}`).join('\nunion all\n') + ';\ncommit;\n';
const salida = opt('salida') || 'restaurar.sql';
// Primero a <salida>.parcial y luego el nombre definitivo: un corte no deja un restaurar.sql incompleto
fs.writeFileSync(salida + '.parcial', sql);
fs.renameSync(salida + '.parcial', salida);
console.log(`✓ ${salida}: ${orden.length} tablas, ${orden.reduce((a, t) => a + enLaCopia[t], 0)} registros (${(sql.length / 1024 / 1024).toFixed(1)} MB)`);
