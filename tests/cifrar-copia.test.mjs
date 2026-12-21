// Pruebas de scripts/cifrar-copia.mjs y del paso de cifrado de copia-externa.yml (L-21): sin red, con datos y frases ficticios.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { abrir, esFormatoAnterior, VARIABLE } from '../scripts/cifrar-copia.mjs';
import { descifrar, estaCifrado } from '../supabase/functions/respaldo/cifrado.js';

const RAIZ = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const PROGRAMA = path.join(RAIZ, 'scripts', 'cifrar-copia.mjs');
const FRASE = 'frase ficticia para probar la copia externa';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cifrar-copia-'));
const en = n => path.join(tmp, n);
let n = 0;
const ok = (c, m) => {
  assert.ok(c, m);
  n++;
};
const correr = (args, frase = FRASE) =>
  spawnSync(process.execPath, [PROGRAMA, ...args], {
    encoding: 'utf8',
    env: { ...process.env, [VARIABLE]: frase, GITHUB_ACTIONS: '' }
  });
/** La orden debe fallar con ese mensaje y sin dejar archivo de salida. */
const falla = (args, frase, mensaje, que) => {
  const r = correr(args, frase);
  ok(r.status === 1 && mensaje.test(r.stderr), `${que}: ${r.status} ${r.stderr}`);
  ok(!args[2] || !fs.existsSync(args[2]), `${que}: no deja archivo de salida`);
  ok(!frase || !(r.stdout + r.stderr).includes(frase), `${que}: la frase no se escribe`);
};

try {
  // --- 1. Ida y vuelta por la línea de órdenes, con contenido binario
  const original = zlib.gzipSync(crypto.randomBytes(300000));
  fs.writeFileSync(en('copia.tar.gz'), original);
  let r = correr(['cifrar', en('copia.tar.gz'), en('c.enc')]);
  ok(r.status === 0, r.stderr);
  const cifrada = fs.readFileSync(en('c.enc'));
  ok(estaCifrado(cifrada) && !esFormatoAnterior(cifrada), 'las copias nuevas llevan la marca CEAES1');
  r = correr(['descifrar', en('c.enc'), en('c.tar.gz')]);
  ok(r.status === 0 && fs.readFileSync(en('c.tar.gz')).equals(original), 'se abre idéntica');
  ok(r.stderr === '', 'una copia nueva no da avisos');
  ok(
    Buffer.from(await descifrar(new Uint8Array(cifrada), FRASE)).equals(original),
    'mismo esquema que la función respaldo'
  );

  // --- 2. Un solo bit cambiado en cualquier parte, cortada, con bytes de más, otra frase o sin frase: no se abre
  for (const pos of [6, 22, 34, Math.floor(cifrada.length / 2), cifrada.length - 1]) {
    const mala = Buffer.from(cifrada);
    mala[pos] ^= 1;
    await assert.rejects(abrir(mala, FRASE), /No se pudo descifrar/, `byte ${pos}`);
    n++;
  }
  const alterada = Buffer.from(cifrada);
  alterada[1000] ^= 1;
  fs.writeFileSync(en('alterada.enc'), alterada);
  falla(['descifrar', en('alterada.enc'), en('x1')], FRASE, /No se pudo descifrar.*dañado/, 'alterada');
  await assert.rejects(abrir(cifrada.subarray(0, cifrada.length - 5), FRASE), /No se pudo descifrar/);
  await assert.rejects(abrir(Buffer.concat([cifrada, Buffer.from('x')]), FRASE), /No se pudo descifrar/);
  await assert.rejects(abrir(cifrada.subarray(0, 20), FRASE), /incompleta/);
  n += 3;
  falla(['descifrar', en('c.enc'), en('x2')], FRASE + '.', /la frase no es la de esta copia/, 'otra frase');
  falla(['descifrar', en('c.enc'), en('x3')], '', /falta la frase.*RESPALDO_CLAVE_CIFRADO/, 'sin frase');
  falla(['descifrar', en('copia.tar.gz'), en('x4')], FRASE, /no es una copia externa cifrada/, 'sin cifrar');

  // --- 3. Usos equivocados
  falla(['cifrar', en('copia.tar.gz'), en('x5')], 'corta', /menos de 20 caracteres/, 'frase corta');
  falla(['cifrar', en('no-existe'), en('x6')], FRASE, /No existe el archivo/, 'entrada inexistente');
  falla(['otra', en('copia.tar.gz'), en('x7')], FRASE, /Uso:/, 'orden desconocida');
  r = correr(['cifrar', en('copia.tar.gz'), en('copia.tar.gz')]);
  ok(r.status === 1 && /mismo archivo/.test(r.stderr), 'entrada y salida iguales');
  ok(fs.readFileSync(en('copia.tar.gz')).equals(original), 'no daña la entrada');

  // --- 4. COPIAS ANTERIORES: vector hecho con el openssl real (3.5.9) y la orden que usaba copia-externa.yml
  const FRASE_VIEJA = 'frase ficticia del formato anterior';
  const vieja = Buffer.from(
    'U2FsdGVkX18fHKM02ACTsU5eKiu5/nJMTl236Jk7sp/GVJwq+/0xUovcyxUtdwJYOVp+vidNxtwv7WaAxAGVrWRgORQ7gxihtPHd++lqz4k=',
    'base64'
  );
  fs.writeFileSync(en('vieja.enc'), vieja);
  r = correr(['descifrar', en('vieja.enc'), en('vieja.tar.gz')], FRASE_VIEJA);
  ok(r.status === 0, r.stderr);
  ok(
    zlib.gunzipSync(fs.readFileSync(en('vieja.tar.gz'))).toString() ===
      'copia externa ficticia del formato anterior\n',
    'la copia anterior se abre'
  );
  ok(/formato anterior/.test(r.stderr), 'avisa que ese formato no está autenticado');
  falla(
    ['descifrar', en('vieja.enc'), en('x8')],
    FRASE,
    /la frase no es la de esta copia/,
    'anterior, otra frase'
  );
  // Con CBC, unas 1 de cada 256 frases equivocadas pasan el relleno: ninguna debe devolver basura
  for (let i = 0; i < 30; i++)
    await assert.rejects(abrir(vieja, FRASE + i), /la frase no es la de esta copia/);
  // Cada bit alterado del texto cifrado que rompa el .tar.gz se detecta por el CRC de gzip
  const viejaMala = Buffer.from(vieja);
  viejaMala[40] ^= 1;
  await assert.rejects(abrir(viejaMala, FRASE_VIEJA), /dañado/);
  n += 2;

  // Contra el openssl de este equipo, si hay: el procedimiento anterior que describe docs/RESPALDOS.md
  const OPCIONES = ['enc', '-aes-256-cbc', '-pbkdf2', '-iter', '200000'];
  const openssl = args =>
    spawnSync('openssl', [...OPCIONES, ...args], { encoding: 'utf8', env: { ...process.env, FR: FRASE } });
  if (openssl(['-salt', '-in', en('copia.tar.gz'), '-out', en('o.enc'), '-pass', 'env:FR']).status === 0) {
    ok((await abrir(fs.readFileSync(en('o.enc')), FRASE)).claro.equals(original), 'copia hecha con openssl');
    r = openssl(['-d', '-in', en('o.enc'), '-out', en('o.tar.gz'), '-pass', 'env:FR']);
    ok(
      r.status === 0 && fs.readFileSync(en('o.tar.gz')).equals(original),
      'la orden de openssl sigue sirviendo'
    );
  } else console.log('cifrar-copia: sin openssl en este equipo; queda el vector fijo');

  // --- 5. El flujo de GitHub: cifra con este programa, conserva los secretos y ya no usa openssl para cifrar
  const yml = fs
    .readFileSync(path.join(RAIZ, '.github', 'workflows', 'copia-externa.yml'), 'utf8')
    .replace(/\r\n/g, '\n');
  const activo = yml
    .split('\n')
    .filter(l => !l.trim().startsWith('#'))
    .join('\n');
  ok(!/openssl/.test(activo), 'el flujo ya no cifra con openssl');
  ok(
    JSON.stringify([...new Set(activo.match(/secrets\.\w+/g))].sort()) ===
      '["secrets.RESPALDO_CLAVE_CIFRADO","secrets.SUPABASE_SERVICE_ROLE_KEY"]',
    'los mismos dos secretos'
  );
  const paso =
    /- name: Empaquetar y cifrar[^\n]*\n(?:(?!      - )[^\n]*\n)*?        run: \|\n((?:          [^\n]*\n)+)/.exec(
      activo
    );
  ok(paso, 'está el paso «Empaquetar y cifrar»');
  ok(/scripts\/cifrar-copia\.mjs cifrar/.test(paso[1]), 'cifra con scripts/cifrar-copia.mjs');
  // El paso REAL del flujo, ejecutado con datos ficticios (solo en Linux: usa rutas y tar de Linux)
  if (process.platform === 'linux') {
    const guion = paso[1].replace(/^ {10}/gm, '');
    const correrPaso = frase => {
      const dir = fs.mkdtempSync(en('runner-'));
      fs.mkdirSync(path.join(dir, 'copia', 'datos'), { recursive: true });
      fs.writeFileSync(path.join(dir, 'copia', 'datos', 'prueba.txt'), 'dato ficticio');
      const p = spawnSync('bash', ['-e', '-c', guion], {
        cwd: RAIZ,
        encoding: 'utf8',
        env: { ...process.env, RUNNER_TEMP: dir, GITHUB_ENV: path.join(dir, 'env'), [VARIABLE]: frase }
      });
      return { p, dir };
    };
    const { p, dir } = correrPaso(FRASE);
    ok(p.status === 0, p.stderr);
    const archivo = /^ARCHIVO=(.*)$/m.exec(fs.readFileSync(path.join(dir, 'env'), 'utf8'))[1];
    ok(/copia_control_entes_\d{4}-\d{2}-\d{2}\.tar\.gz\.enc$/.test(archivo), archivo);
    ok(
      !fs.existsSync(path.join(dir, 'copia.tar.gz')) && !fs.existsSync(path.join(dir, 'copia')),
      'borra lo que va sin cifrar'
    );
    r = correr(['descifrar', archivo, path.join(dir, 'x.tar.gz')]);
    ok(r.status === 0, r.stderr);
    const t = spawnSync('tar', ['xzOf', path.join(dir, 'x.tar.gz'), 'copia/datos/prueba.txt'], {
      encoding: 'utf8'
    });
    ok(t.stdout === 'dato ficticio', 'tar.gz completo');
    const mal = correrPaso('corta');
    ok(
      mal.p.status !== 0 && !fs.existsSync(path.join(mal.dir, 'env')),
      'si no se puede cifrar, el flujo falla y no hay nada que subir'
    );
  }
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
console.log(`cifrar-copia: ${n} verificaciones correctas`);
