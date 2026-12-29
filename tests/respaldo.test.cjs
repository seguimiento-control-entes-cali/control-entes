/* Pruebas de la copia de seguridad en formato 3 (supabase/23 y supabase/functions/respaldo) y de su restauración
   (scripts/restaurar-respaldo.mjs). Sin base de datos: `node tests/respaldo.test.cjs`.
   Comprueban que los decimales (100.00, 12.50, 18 cifras) pasan al SQL de restauración con su texto exacto, que el
   formato 2 sigue funcionando con su aviso, y que las tres listas de tablas coinciden. */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
let n = 0; const ok = () => { n++; };

const RAIZ = path.join(__dirname, '..');
const RESTAURAR = path.join(RAIZ, 'scripts', 'restaurar-respaldo.mjs');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ce-respaldo-'));
function restaurar(copia, ...args) {
  const archivo = path.join(tmp, `copia-${n}.json`), salida = path.join(tmp, `restaurar-${n}.sql`);
  fs.writeFileSync(archivo, typeof copia === 'string' ? copia : JSON.stringify(copia));
  const r = spawnSync(process.execPath, [RESTAURAR, archivo, '--salida', salida, ...args], { encoding: 'utf8' });
  return { status: r.status, stderr: r.stderr, sql: r.status === 0 ? fs.readFileSync(salida, 'utf8') : '' };
}

// Texto JSON tal como lo entrega PostgreSQL (json_agg): decimales con sus ceros, una cuantía de 18 cifras y una
// cadena con comas, llaves y comillas escapadas para probar la división en filas
const HALLAZGOS = '[{"id":"h1","numero":"1","cuantia":100.00}, \n {"id":"h2","numero":"2","cuantia":9876543210987654.32}, \n ' +
  '{"id":"h3","numero":"3","cuantia":null,"descripcion":"texto con }, ] y \\"comillas\\""}]';
const AUDITORIA = '[{"id":1,"tabla":"pm_acciones","payload":{"cantidad":100.00,"avance":12.50},"cambios":{}}, \n ' +
  '{"id":2,"tabla":"pm_acciones","payload":{"cantidad":100.00,"avance":20.00},"cambios":{"avance":{"a":20.00,"de":12.50}}}]';
const V3 = {
  formato: 'control-entes-respaldo', version: 3, creado: '2026-11-02T22:00:00Z', creado_por: 'prueba',
  orden_restauracion: ['config', 'pm_hallazgos', 'pm_traslados', 'audit_log'],
  conteo: { config: 0, pm_hallazgos: 3, audit_log: 2 },
  tablas_texto: { config: '[]', pm_hallazgos: HALLAZGOS, audit_log: AUDITORIA }, archivos: []
};

// --- 1. Formato 3: el texto exacto de los números llega al SQL
{
  const r = restaurar(V3);
  assert.strictEqual(r.status, 0, r.stderr); ok();
  assert.ok(!/formato 2/.test(r.stderr), 'sin aviso de formato 2'); ok();
  for (const t of ['"cuantia":100.00', '"cuantia":9876543210987654.32', '"cantidad":100.00', '"avance":12.50',
    '"avance":20.00', '"a":20.00', '"de":12.50', 'texto con }, ] y \\"comillas\\"'])
    assert.ok(r.sql.includes(t), `el SQL conserva ${t}`), ok();
  assert.ok(r.sql.includes('(formato 3,')); ok();
  // Cada fila completa, sin cortarse en la coma de la cadena
  assert.ok(/select 'pm_hallazgos' as tabla, count\(\*\) as registros, 3 as en_la_copia/.test(r.sql)); ok();
  assert.ok(/select 'audit_log' as tabla, count\(\*\) as registros, 2 as en_la_copia/.test(r.sql)); ok();
  // La tabla que no vino en la copia (pm_traslados) no se borra ni se restaura
  assert.ok(!r.sql.includes('public.pm_traslados')); ok();
  // El contador de audit_log (id numérico) continúa desde el último valor; el de pm_hallazgos (uuid) no se toca
  assert.ok(r.sql.includes("pg_get_serial_sequence('public.audit_log', 'id')")); ok();
  assert.ok(!r.sql.includes("pg_get_serial_sequence('public.pm_hallazgos', 'id')")); ok();
  assert.ok(/^begin;$/m.test(r.sql) && /^commit;$/m.test(r.sql)); ok();
}

// --- 2. Restaurar solo algunas tablas
{
  const r = restaurar(V3, '--tablas', 'audit_log');
  assert.strictEqual(r.status, 0, r.stderr); ok();
  assert.ok(r.sql.includes('delete from public.audit_log;') && !r.sql.includes('delete from public.pm_hallazgos;')); ok();
}

// --- 3. Formato 2 (copias anteriores): se restaura, pero con aviso, y ahí los ceros ya se habían perdido
{
  const v2 = { ...V3, version: 2, tablas: { config: [], pm_hallazgos: JSON.parse(HALLAZGOS), audit_log: JSON.parse(AUDITORIA) } };
  delete v2.tablas_texto;
  const r = restaurar(v2);
  assert.strictEqual(r.status, 0, r.stderr); ok();
  assert.ok(/formato 2/.test(r.stderr), 'avisa que es formato 2'); ok();
  assert.ok(r.sql.includes('"cuantia":100}') && !r.sql.includes('"cuantia":100.00')); ok(); // así fallaba la auditoría
  assert.ok(r.sql.includes('"cantidad":100,') && !r.sql.includes('"cantidad":100.00')); ok();
  assert.ok(!r.sql.includes('9876543210987654.32')); ok(); // JavaScript no guarda 18 cifras exactas
}

// --- 4. Errores claros
{
  const r = restaurar({ ...V3, tablas_texto: undefined });
  assert.notStrictEqual(r.status, 0); ok();
  const r2 = restaurar({ ...V3, tablas_texto: { ...V3.tablas_texto, pm_hallazgos: '[{"id":"h1"' } });
  assert.notStrictEqual(r2.status, 0, 'un arreglo incompleto no se restaura'); ok();
  const r3 = restaurar({ formato: 'otro' });
  assert.notStrictEqual(r3.status, 0); ok();
}

// --- 5. Las tablas de la copia son las mismas en la función, en respaldo_lote (56) y en el instalador, y son TODAS las de la base
{
  const funcion = fs.readFileSync(path.join(RAIZ, 'supabase', 'functions', 'respaldo', 'index.ts'), 'utf8');
  const bloque = funcion.slice(funcion.indexOf('const TABLAS'), funcion.indexOf('];', funcion.indexOf('const TABLAS')));
  const enFuncion = [...bloque.matchAll(/\['(\w+)', '\w+'\]/g)].map(m => m[1]);
  // respaldo_lote vigente: la del último script numerado que la define (hoy el 56; antes, el 23)
  const DIR = path.join(RAIZ, 'supabase');
  const ultimo = fs.readdirSync(DIR).filter(f => /^\d{2}_.+\.sql$/.test(f) && !f.startsWith('00_')).sort()
    .filter(f => /create or replace function public\.respaldo_lote/.test(fs.readFileSync(path.join(DIR, f), 'utf8'))).pop();
  const s23 = fs.readFileSync(path.join(DIR, ultimo), 'utf8').replace(/\r\n/g, '\n').replace(/^[\s\S]*?(?=create or replace function public\.respaldo_lote)/, '');
  const en23 = [...s23.slice(s23.indexOf('p_tabla <> all (array['), s23.indexOf(']) then')).matchAll(/'(\w+)'/g)].map(m => m[1]);
  const gen = fs.readFileSync(path.join(RAIZ, 'scripts', 'generar-instalador.mjs'), 'utf8');
  const enGen = [...gen.slice(gen.indexOf('const TABLAS'), gen.indexOf('];', gen.indexOf('const TABLAS'))).matchAll(/'(\w+)'/g)].map(m => m[1]);
  // AD-43: TODA tabla de la base (huella_esquema.json, calculada de los scripts) está en la copia o en esta lista de
  // exclusiones con su razón. Una tabla nueva sin ninguna de las dos hace fallar esta prueba.
  const EXCLUIDAS = { // tabla: 'razón' (pm_motivos del 60 entra en la copia con el mismo 60)
    req_avisos: 'bitácora de avisos de vencimiento enviados (script 66): cada fila queda en audit_log; perderla solo repetiría un aviso'
  };
  const huella = JSON.parse(fs.readFileSync(path.join(DIR, 'huella_esquema.json'), 'utf8'));
  const deLaBase = huella.tablas.map(t => t.tabla);
  const sinCopia = (tablas, copia, excluidas) => tablas.filter(t => !copia.includes(t) && !(t in excluidas));
  assert.deepStrictEqual(sinCopia(deLaBase, enFuncion, EXCLUIDAS), [],
    'tablas de la base fuera de la copia: agréguelas a TABLAS (functions/respaldo/index.ts), a respaldo_lote (script nuevo) y al instalador, o a EXCLUIDAS con su razón'); ok();
  assert.deepStrictEqual(sinCopia([...deLaBase, 'tabla_nueva'], enFuncion, EXCLUIDAS), ['tabla_nueva']); ok(); // la regla sí detecta una tabla nueva
  assert.ok(Object.entries(EXCLUIDAS).every(([t, r]) => deLaBase.includes(t) && !enFuncion.includes(t) && r.length >= 20)); ok();
  assert.deepStrictEqual(enFuncion.filter(t => !deLaBase.includes(t)), [], 'la copia no nombra tablas que no existen'); ok();
  assert.strictEqual(new Set(enFuncion).size, enFuncion.length); ok();
  // Orden de restauración: cada tabla va después de las que referencia con una llave foránea (salvo a sí misma y
  // los ciclos, como pm_planes ↔ archivo_documentos del 51: ahí no hay orden posible; al restaurar las llaves no se revisan)
  const antesDe = huella.restricciones.filter(r => /^FOREIGN KEY/.test(r.definicion))
    .map(r => [r.tabla, r.definicion.match(/REFERENCES (?:public\.)?(\w+[.\w]*)\(/)[1]]).filter(([a, b]) => a !== b && !b.includes('.'))
    .filter(([a]) => !(a in EXCLUIDAS)); // una tabla excluida no se restaura: no tiene orden que cumplir
  assert.ok(antesDe.length >= 20); ok();
  const ciclo = ([a, b]) => antesDe.some(([c, d]) => c === b && d === a);
  assert.deepStrictEqual(antesDe.filter(([hija, madre]) => !ciclo([hija, madre]) && enFuncion.indexOf(madre) > enFuncion.indexOf(hija)), []); ok();
  // La columna con la que se pagina existe en cada tabla y es única (llave o índice único): si no, un lote podría repetir u omitir filas
  for (const [, t, c] of bloque.matchAll(/\['(\w+)', '(\w+)'\]/g)) {
    assert.ok(huella.columnas.some(x => x.tabla === t && x.columna === c), `${t}.${c} existe`); ok();
    assert.ok(huella.indices.some(i => i.tabla === t && /UNIQUE/.test(i.definicion) && i.definicion.endsWith(`(${c})`)), `${t}.${c} es única`); ok();
  }
  assert.ok(enFuncion.indexOf('pm_avisos') > enFuncion.indexOf('pm_acciones')); ok(); // se restaura después de su acción
  assert.deepStrictEqual(en23, enFuncion); ok();
  assert.deepStrictEqual(enGen, enFuncion); ok();
  // respaldo_lote: solo lectura, solo service_role, y la función cae al formato 2 si falta el 23
  assert.ok(/stable security definer set search_path = ''/.test(s23)); ok();
  assert.ok(/^revoke all on function public\.respaldo_lote\(text, text, integer, integer\) from public, anon, authenticated;/m.test(s23)); ok();
  assert.ok(/^grant execute on function public\.respaldo_lote\(text, text, integer, integer\) to service_role;/m.test(s23)); ok();
  // Función desplegada antes que el script: la copia se hace sin esa tabla y deja aviso (no se pierde la copia diaria)
  assert.ok(funcion.includes("if (error && /no hace parte de la copia/.test(error.message)) { existe = false; omitidas.push(t); break; }")); ok();
  assert.ok(/raise exception 'La tabla % no hace parte de la copia de seguridad'/.test(s23)); ok();
  assert.ok(/if \(omitidas\.length\)\s+await evento\('aviso'/.test(funcion)); ok();
  assert.ok(!/^\s*(insert|update|delete|truncate|drop|alter)\b/im.test(s23.slice(s23.indexOf('as $$'), s23.indexOf('end $$')))); ok();
  assert.ok(funcion.includes("const version = prueba.error ? 2 : 3;") && funcion.includes('tablas_texto: tablasTexto')); ok();
}

// --- 6. Retención de la función: 14 copias (decisión de Erika del 5-dic-2026, AD-6). Con la copia DIARIA del script 38,
//        las 12 copias de antes eran solo 12 días. Con 14 (dos semanas) las copias semanales que hay hoy se van
//        reemplazando por las diarias en las primeras dos semanas; la historia más vieja la guarda la copia externa de
//        GitHub (90 días). El borrado cuenta todas las copias del depósito (también las manuales), ordenadas por nombre
//        (que lleva la fecha), y quita las que pasen de CONSERVAR.
{
  const funcion = fs.readFileSync(path.join(RAIZ, 'supabase', 'functions', 'respaldo', 'index.ts'), 'utf8');
  const m = funcion.match(/const CONSERVAR = (\d+);/);
  assert.ok(m); ok();
  const CONSERVAR = Number(m[1]);
  assert.strictEqual(CONSERVAR, 14); ok(); // falla con 12 (la de antes) y con 35 (la propuesta descartada)
  assert.ok(/Conserva las 14 copias más recientes/.test(funcion)); ok(); // el encabezado dice lo mismo que la constante
  // El borrado de la función es: lista ordenada por nombre descendente, filtro por nombre de copia y slice(CONSERVAR)
  assert.ok(funcion.includes("sortBy: { column: 'name', order: 'desc' }") && funcion.includes('.slice(CONSERVAR)')); ok();
  const borrados = nombres => nombres.filter(f => /^respaldo_.*\.json\.gz$/.test(f)).sort().reverse().slice(CONSERVAR);
  const dia = i => 'respaldo_2026-12-' + String(i).padStart(2, '0') + '_2300.json.gz';
  // Hoy: hasta 12 copias semanales (domingos). Peor caso: 12 semanales y luego una copia diaria cada día
  const semanales = Array.from({ length: 12 }, (_, i) => 'respaldo_2026-09-' + String(i + 1).padStart(2, '0') + '_2300.json.gz');
  const diarias = Array.from({ length: 31 }, (_, i) => dia(i + 1));
  assert.deepStrictEqual(borrados([...semanales, ...diarias.slice(0, 2)]), []); ok();                  // 12 + 2 = 14: no se borra ninguna
  assert.deepStrictEqual(borrados([...semanales, ...diarias.slice(0, 3)]), [semanales[0]]); ok();      // la 3.ª diaria borra la semanal más vieja
  assert.deepStrictEqual(borrados([...semanales, ...diarias.slice(0, 14)]), semanales.slice().reverse()); ok(); // tras 14 diarias ya no queda ninguna semanal
  assert.deepStrictEqual(borrados([...semanales, ...diarias.slice(0, 2), 'otro_archivo.txt']), []); ok(); // lo que no es copia no cuenta
  // Con el valor viejo (12) la primera copia diaria ya borraba una semanal
  assert.strictEqual([...semanales, dia(1)].sort().reverse().slice(12).length, 1); ok();
}

// --- 7. Copias CIFRADAS (supabase/functions/respaldo/cifrado.js): AES-256-GCM con la frase del secreto RESPALDO_CLAVE.
//        cifrar → restaurar con la frase da EXACTAMENTE el mismo SQL que la copia sin cifrar; sin frase, con otra frase o
//        con un byte cambiado, falla con un mensaje claro y sin escribir SQL. Sin el secreto la función guarda como antes.
(async () => {
  const zlib = require('zlib');
  const { pathToFileURL } = require('url');
  const C = await import(pathToFileURL(path.join(RAIZ, 'supabase', 'functions', 'respaldo', 'cifrado.js')).href);
  const FRASE = 'frase de prueba ficticia, larga y sin valor real';
  const gz = zlib.gzipSync(Buffer.from(JSON.stringify(V3)));
  const restaurarArchivo = (bytes, nombre, env = {}) => {
    const dir = fs.mkdtempSync(path.join(tmp, 'c-'));
    const archivo = path.join(dir, nombre), salida = path.join(dir, 'restaurar.sql');
    fs.writeFileSync(archivo, bytes);
    const r = spawnSync(process.execPath, [RESTAURAR, archivo, '--salida', salida], {
      encoding: 'utf8', env: { ...process.env, RESPALDO_CLAVE: '', ...env }
    });
    return { status: r.status, stderr: r.stderr, sql: fs.existsSync(salida) ? fs.readFileSync(salida, 'utf8') : '' };
  };
  const NOMBRE = 'respaldo_2026-12-10_2300.json.gz';
  const plano = restaurarArchivo(gz, NOMBRE);
  assert.strictEqual(plano.status, 0, plano.stderr); ok();

  const cif = await C.cifrar(new Uint8Array(gz), FRASE);
  assert.ok(C.estaCifrado(cif) && Buffer.from(cif.slice(0, 6)).toString() === 'CEAES1'); ok();
  assert.ok(!C.estaCifrado(new Uint8Array(gz))); ok(); // un .json.gz normal empieza por 1f 8b
  assert.strictEqual(cif.length, gz.length + 6 + 16 + 12 + 16); ok(); // marca + sal + iv + etiqueta GCM
  assert.ok(!Buffer.from(cif).includes(Buffer.from('control-entes-respaldo'))); ok();
  const cif2 = await C.cifrar(new Uint8Array(gz), FRASE);
  assert.ok(!Buffer.from(cif).equals(Buffer.from(cif2)), 'sal e iv aleatorios: dos cifrados distintos'); ok();
  assert.deepStrictEqual(Buffer.from(await C.descifrar(cif, FRASE)), gz); ok();
  // Sal (bytes 6-21) e iv (bytes 22-33) distintos en cada copia, por separado
  assert.ok(!Buffer.from(cif.slice(6, 22)).equals(Buffer.from(cif2.slice(6, 22))), 'sal distinta por copia'); ok();
  assert.ok(!Buffer.from(cif.slice(22, 34)).equals(Buffer.from(cif2.slice(22, 34))), 'iv distinto por copia'); ok();
  // Descifrado INDEPENDIENTE con node:crypto (PBKDF2-SHA-256 200.000 iteraciones, AES-256-GCM, marca como AAD): confirma
  // el formato publicado en cifrado.js y docs/RESPALDOS.md sin usar el propio módulo
  {
    const nc = require('crypto');
    const b = Buffer.from(cif);
    const clave = nc.pbkdf2Sync(FRASE, b.subarray(6, 22), 200000, 32, 'sha256');
    const d = nc.createDecipheriv('aes-256-gcm', clave, b.subarray(22, 34));
    d.setAAD(Buffer.from('CEAES1'));
    d.setAuthTag(b.subarray(b.length - 16));
    assert.deepStrictEqual(Buffer.concat([d.update(b.subarray(34, b.length - 16)), d.final()]), gz); ok();
  }

  // Restaurar la copia cifrada con la frase (variable de entorno): mismo SQL que sin cifrar
  const bien = restaurarArchivo(Buffer.from(cif), NOMBRE, { RESPALDO_CLAVE: FRASE });
  assert.strictEqual(bien.status, 0, bien.stderr); ok();
  assert.strictEqual(bien.sql, plano.sql); ok();
  assert.ok(bien.sql.includes('"cuantia":9876543210987654.32')); ok();
  // Sin frase, con otra frase, con un byte cambiado o con la marca cambiada: error claro y sin SQL
  const sin = restaurarArchivo(Buffer.from(cif), NOMBRE);
  assert.ok(sin.status !== 0 && /falta la frase/.test(sin.stderr) && sin.sql === ''); ok();
  const otra = restaurarArchivo(Buffer.from(cif), NOMBRE, { RESPALDO_CLAVE: FRASE + 'x' });
  assert.ok(otra.status !== 0 && /No se pudo descifrar/.test(otra.stderr) && otra.sql === ''); ok();
  const danado = Buffer.from(cif); danado[danado.length - 40] ^= 1;
  const r3 = restaurarArchivo(danado, NOMBRE, { RESPALDO_CLAVE: FRASE });
  assert.ok(r3.status !== 0 && /No se pudo descifrar/.test(r3.stderr)); ok();
  await assert.rejects(C.descifrar(Uint8Array.from([...Buffer.from('CEAES2'), ...cif.slice(6)]), FRASE), /no es una copia cifrada/); ok();
  // Una copia sin cifrar se sigue restaurando aunque haya frase
  assert.strictEqual(restaurarArchivo(gz, NOMBRE, { RESPALDO_CLAVE: FRASE }).sql, plano.sql); ok();
  // Frases que no sirven
  assert.strictEqual(C.problemaFrase(''), 'falta el secreto RESPALDO_CLAVE'); ok();
  assert.ok(/menos de 20/.test(C.problemaFrase('corta'))); ok();
  assert.strictEqual(C.problemaFrase(FRASE), ''); ok();
  await assert.rejects(C.cifrar(new Uint8Array(gz), 'corta'), /No se puede cifrar/); ok();
  assert.strictEqual(C.ITERACIONES, 200000); ok(); // igual que la copia externa (copia-externa.yml:12)

  // La función: cifra solo con frase válida, avisa si guarda sin cifrar y NO cambia el nombre del archivo (lo usan la
  // 3.0, la 2.6.2, el backend y la conservación de 14 copias para reconocer las copias)
  const funcion = fs.readFileSync(path.join(RAIZ, 'supabase', 'functions', 'respaldo', 'index.ts'), 'utf8');
  assert.ok(funcion.includes("import { cifrar, problemaFrase } from './cifrado.js';")); ok();
  assert.ok(funcion.includes("Deno.env.get('RESPALDO_CLAVE')")); ok();
  assert.ok(funcion.includes('const bytes = sinCifrar ? comprimido : await cifrar(comprimido, FRASE);')); ok();
  assert.ok(funcion.includes("evento('aviso', 'Copia guardada SIN cifrar: '")); ok();
  // Sin el secreto, igual que antes: el aviso solo sale con una frase presente que no sirve, y el detalle no cambia
  assert.ok(funcion.includes("if (sinCifrar && FRASE !== '')")); ok();
  assert.ok(funcion.includes("KB${sinCifrar ? '' : ', cifrada'}`")); ok();
  assert.ok(funcion.includes('const nombre = `respaldo_${sello()}.json.gz`;')); ok();
  // El depósito respaldos solo admite application/gzip y application/json (17:18): la copia cifrada se sube como gzip
  assert.ok(funcion.includes("upload(nombre, bytes, { contentType: 'application/gzip', upsert: true })")); ok();
  assert.ok(/allowed_mime_types\)\s*\nvalues \('respaldos', 'respaldos', false, 52428800, array\['application\/gzip', 'application\/json'\]\)/.test(fs.readFileSync(path.join(RAIZ, 'supabase', '17_respaldos_y_monitoreo.sql'), 'utf8'))); ok();
  // Para pegar en el panel: el archivo unido trae el cifrado sin «export» ni el import local
  const { unir } = await import(pathToFileURL(path.join(RAIZ, 'scripts', 'funcion-para-pegar.mjs')).href);
  const unido = unir('respaldo');
  assert.ok(unido.includes('inicio de ./cifrado.js') && !/^export /m.test(unido) && !unido.includes("from './cifrado.js'")); ok();

  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(`OK: ${n} verificaciones de la copia de seguridad, su cifrado y su restauración`);
})().catch(e => {
  console.error(e);
  process.exit(1);
});
