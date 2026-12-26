/* Ensayo de recuperación (docs/backend/ENSAYO_RECUPERACION.md) sin red ni Docker: la restauración de archivos por consola
   contra un servidor simulado, las cuentas recreadas con su mismo uuid, y las guardas del ensayo y de su flujo. */
import realAssert from 'node:assert';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { cifrar } from '../supabase/functions/respaldo/cifrado.js';
import { perfilesDeCopia, recrear } from '../scripts/trasladar-cuentas/recrear-desde-copia.mjs';
import {
  MODOS,
  PROYECTO_DESTINO,
  PROYECTO_ORIGEN,
  diferencias,
  prepararServidor,
  sqlHuellas
} from './recuperacion/ensayo.mjs';

let n = 0;
const assert = {};
for (const k of ['strictEqual', 'ok', 'deepStrictEqual', 'match', 'rejects'])
  assert[k] = (...a) => {
    n++;
    return realAssert[k](...a);
  };
const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const leer = f => fs.readFileSync(path.join(RAIZ, f), 'utf8').replace(/\r\n/g, '\n');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ce-recuperacion-'));
/** Sin spawnSync: el servidor simulado corre en este mismo proceso. */
const correr = (args, env = {}) =>
  new Promise(ok => {
    const p = spawn(process.execPath, args, {
      cwd: RAIZ,
      env: { ...process.env, SUPABASE_URL: '', SUPABASE_SERVICE_ROLE_KEY: '', GITHUB_ACTIONS: '', ...env }
    });
    let salida = '';
    p.stdout.on('data', d => (salida += d));
    p.stderr.on('data', d => (salida += d));
    p.on('close', status => ok({ status, salida }));
  });

try {
  // 1. restaurar-archivos.mjs: sube cada archivo idéntico, no pisa los que ya están y no sube uno alterado
  const carpeta = path.join(tmp, 'archivos');
  const archivos = {
    'soportes/a b/uno.pdf': '%PDF uno',
    'soportes/dos.pdf': '%PDF dos',
    'archivo/tres.pdf': '%PDF tres'
  };
  const huella = t => crypto.createHash('sha256').update(t).digest('hex');
  let manifiesto = '\uFEFF"deposito","ruta","bytes","sha256_registrado","sha256_calculado","estado"\n';
  for (const [f, t] of Object.entries(archivos)) {
    fs.mkdirSync(path.dirname(path.join(carpeta, f)), { recursive: true });
    fs.writeFileSync(path.join(carpeta, f), t);
    const [dep, ...r] = f.split('/');
    manifiesto += `"${dep}","${r.join('/')}","${t.length}","${huella(t)}","${huella(t)}","OK"\n`;
  }
  fs.writeFileSync(path.join(carpeta, 'MANIFIESTO.csv'), manifiesto);
  const guardados = {};
  const cabeceras = [];
  const servidor = http.createServer((req, res) => {
    const partes = [];
    req
      .on('data', d => partes.push(d))
      .on('end', () => {
        cabeceras.push(req.headers);
        const ruta = decodeURIComponent(req.url.replace('/storage/v1/object/', ''));
        const repetido = ruta in guardados;
        if (!repetido) guardados[ruta] = Buffer.concat(partes).toString();
        res
          .writeHead(repetido ? 400 : 200, { 'Content-Type': 'application/json' })
          .end(repetido ? '{"error":"Duplicate"}' : '{}');
      });
  });
  await new Promise(ok => servidor.listen(0, '127.0.0.1', ok));
  const url = `http://127.0.0.1:${servidor.address().port}`;
  // Por partes: el paquete de entrega se detiene si ve algo con forma de clave secreta
  const CLAVE_NUEVA = ['sb', 'secret', 'ficticia'].join('_');
  const restaurar = (u, clave = CLAVE_NUEVA) =>
    correr(['scripts/restaurar-archivos.mjs', carpeta, '--url', u], { SUPABASE_SERVICE_ROLE_KEY: clave });
  let r = await restaurar(url);
  assert.match(r.salida, /Restaurados: 3 · ya existían: 0 · omitidos: 0 · con error: 0/);
  assert.deepStrictEqual(guardados, archivos);
  // Una clave nueva (sb_secret_…) va solo en «apikey»; una antigua (JWT), en las dos
  assert.ok(cabeceras.every(h => h.apikey === CLAVE_NUEVA && !h.authorization));
  // Sin --sobrescribir nunca pide reemplazar lo que ya está
  assert.ok(cabeceras.every(h => h['x-upsert'] === 'false'));
  r = await restaurar(url, 'eyJficticia');
  assert.match(r.salida, /Restaurados: 0 · ya existían: 3/);
  assert.strictEqual(cabeceras.at(-1).authorization, 'Bearer eyJficticia');
  delete guardados['soportes/dos.pdf'];
  fs.writeFileSync(path.join(carpeta, 'soportes/dos.pdf'), '%PDF cambiado');
  r = await restaurar(url);
  assert.ok(
    r.status === 1 &&
      /huella distinta, no se sube: soportes\/dos\.pdf/.test(r.salida) &&
      !('soportes/dos.pdf' in guardados)
  );
  // Sin https, solo este mismo equipo: la clave no viaja sin cifrar
  for (const mala of [
    'http://192.168.1.5:54321',
    'http://127.0.0.1.ajeno.org',
    'http://localhost@ajeno.org',
    'ftp://x',
    ''
  ])
    assert.strictEqual((await restaurar(mala)).status, 2, mala);
  servidor.close();

  // 2. Cuentas recreadas desde la copia: mismo uuid, repetible, y se detiene ante cualquier diferencia
  const PERFILES = [1, 2].map(i => ({
    id: `00000000-0000-4000-8000-00000000000${i}`,
    email: `persona${i}@ficticio.test`,
    activo: i === 1
  }));
  const copia = p =>
    zlib.gzipSync(
      JSON.stringify({
        formato: 'control-entes-respaldo',
        version: 3,
        tablas_texto: { profiles: JSON.stringify(p) }
      })
    );
  const FRASE = 'frase ficticia de la prueba de cuentas';
  assert.deepStrictEqual(await perfilesDeCopia(copia(PERFILES.map(p => ({ ...p, rol: 'admin' })))), PERFILES);
  const cifrada = Buffer.from(await cifrar(new Uint8Array(copia(PERFILES)), FRASE));
  assert.deepStrictEqual(await perfilesDeCopia(cifrada, FRASE), PERFILES);
  await assert.rejects(perfilesDeCopia(cifrada, FRASE + 'x'), /No se pudo descifrar/);
  await assert.rejects(perfilesDeCopia(copia([])), /no trae perfiles/);
  await assert.rejects(perfilesDeCopia(copia([{ id: PERFILES[0].id, email: null }])), /sin correo/);
  await assert.rejects(perfilesDeCopia(zlib.gzipSync('{}')), /no es una copia/);
  /** Auth simulado: `alCrear` permite imitar una versión que se porte distinto. */
  const auth = (cuentas = {}, alCrear = c => c) => {
    const pedidos = [];
    const responder = (status, j) => ({ status, json: async () => j });
    const fetchFn = async (u, o) => {
      const id = u.split('/users/')[1];
      if (o.method === 'GET') return cuentas[id] ? responder(200, cuentas[id]) : responder(404, {});
      const c = JSON.parse(o.body);
      pedidos.push(c);
      const creada = alCrear(c);
      if (!creada) return responder(500, { msg: 'Database error creating new user' });
      cuentas[creada.id] = creada;
      return responder(200, creada);
    };
    return { cuentas, pedidos, fetchFn };
  };
  const a = auth();
  assert.deepStrictEqual(await recrear('https://x', 'k', PERFILES, a.fetchFn), { creadas: 2, existentes: 0 });
  assert.deepStrictEqual(
    a.pedidos,
    [
      { id: PERFILES[0].id, email: PERFILES[0].email, email_confirm: true },
      { id: PERFILES[1].id, email: PERFILES[1].email, email_confirm: true, ban_duration: '876000h' }
    ],
    'sin contraseña, con el uuid de la copia y bloqueada la que estaba inactiva'
  );
  assert.deepStrictEqual(await recrear('https://x', 'k', PERFILES, a.fetchFn), { creadas: 0, existentes: 2 });
  await assert.rejects(
    recrear('https://x', 'k', PERFILES, auth({ [PERFILES[0].id]: { email: 'otra@ficticio.test' } }).fetchFn),
    /otro correo/
  );
  await assert.rejects(
    recrear('https://x', 'k', PERFILES, auth({}, c => ({ ...c, id: 'otro' })).fetchFn),
    /otro identificador/
  );
  await assert.rejects(
    recrear('https://x', 'k', PERFILES, auth({}, () => null).fetchFn),
    /No se creó la cuenta.*500/
  );
  await assert.rejects(
    recrear('https://x', 'k', PERFILES, async () => ({ status: 401, json: async () => ({}) })),
    /No se pudo consultar.*401/
  );
  for (const mala of ['http://10.0.0.1', 'http://127.0.0.1.ajeno.org', 'http://localhost@ajeno.org', '']) {
    const sinDatos = await correr(
      ['scripts/trasladar-cuentas/recrear-desde-copia.mjs', 'x.json.gz', '--url', mala],
      { SUPABASE_SERVICE_ROLE_KEY: 'k' }
    );
    assert.ok(sinDatos.status === 1 && /Uso:/.test(sinDatos.salida), mala);
  }

  // 3. El ensayo: compara de verdad y no corre fuera de GitHub Actions ni sin el destino local
  assert.deepStrictEqual(diferencias(['a|1|x', 'b|2|y'], ['a|1|x', 'b|2|z']), [
    'antes b|2|y',
    'después b|2|z'
  ]);
  assert.deepStrictEqual(diferencias(['a'], ['a']), []);
  assert.match(
    sqlHuellas({ t1: ['id', "o'x"], t2: ['id'] }),
    /array\['id', 'o''x'\][\s\S]*union all[\s\S]*public\."t2"/
  );
  for (const env of [{}, { CE_E2E_DESTINO: 'local' }, { GITHUB_ACTIONS: 'true' }]) {
    r = await correr(['tests/recuperacion/ensayo.mjs', 'recreadas'], { CE_E2E_DESTINO: '', ...env });
    assert.ok(r.status === 1 && /Solo corre en GitHub Actions/.test(r.salida), r.salida);
  }
  prepararServidor(path.join(tmp, 's'), PROYECTO_DESTINO, { RESPALDO_CLAVE: 'frase con espacios' });
  const conf = JSON.parse(fs.readFileSync(path.join(tmp, 's/supabase/config.jsonc'), 'utf8'));
  assert.deepStrictEqual(
    [conf.project_id, conf.functions.respaldo.verify_jwt, conf.auth.enable_signup],
    [PROYECTO_DESTINO, false, false]
  );
  assert.strictEqual(
    fs.readFileSync(path.join(tmp, 's/supabase/functions/.env'), 'utf8'),
    'RESPALDO_CLAVE="frase con espacios"\n'
  );
  assert.ok(fs.existsSync(path.join(tmp, 's/supabase/functions/respaldo/cifrado.js')));
  assert.ok(
    leer('tests/e2e/app-real/supabase-local/config.jsonc').includes(`"project_id": "${PROYECTO_ORIGEN}"`) &&
      PROYECTO_ORIGEN !== PROYECTO_DESTINO
  );

  // 4. El flujo: solo a mano, sin secretos de GitHub, con cortafuegos antes de nada y los dos casos
  const yml = leer('.github/workflows/ensayo-recuperacion.yml');
  const activo = yml
    .split('\n')
    .filter(l => !l.trim().startsWith('#'))
    .join('\n');
  assert.ok(/\non:\n  workflow_dispatch:\n\n/.test(activo), 'solo a mano');
  assert.ok(!/\$\{\{\s*secrets\./.test(activo), 'sin secretos');
  assert.ok(
    activo.indexOf('cortafuegos.mjs --poner') < activo.indexOf('ensayo.mjs') &&
      /if: \$\{\{ always\(\) \}\}\n        run: node [^\n]*cortafuegos\.mjs --comprobar/.test(activo)
  );
  assert.ok(activo.includes(`cuentas: [${MODOS.join(', ')}]`));
  const e2e = leer('.github/workflows/e2e-app-real-local.yml');
  for (const v of ['VERSION', 'SHA256']) {
    const de = t => new RegExp(`SUPABASE_CLI_${v}: '([^']+)'`).exec(t)[1];
    assert.strictEqual(de(yml), de(e2e), 'la misma CLI que el robot');
  }
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
console.log(`ensayo-recuperacion: ${n} comprobaciones OK`);
