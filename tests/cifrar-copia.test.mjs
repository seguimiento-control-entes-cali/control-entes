// Pruebas de scripts/cifrar-copia.mjs y del paso de cifrado de copia-externa.yml (L-21): sin red, con datos y frases ficticios.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  abrir,
  bytesWindows1252,
  comprobarCifrada,
  escribirSinMedias,
  esFormatoAnterior,
  expuestaEnElRepositorio,
  SUFIJO_PARCIAL,
  VARIABLE
} from '../scripts/cifrar-copia.mjs';
import { descifrar, estaCifrado } from '../supabase/functions/respaldo/cifrado.js';

const RAIZ = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
// La prueba crea y borra archivos dentro del repositorio (sección 8): solo en la raíz real, con nombre propio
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
    // H-5: frase con tildes y ñ por variable de entorno. En Linux el openssl la toma en UTF-8; el nativo de Windows, en
    // Windows-1252. Las dos deben abrir
    const FRASE_TILDES = 'frase ficticia con tildes: ñandú, acción, Árbol';
    const ot = spawnSync(
      'openssl',
      [...OPCIONES, '-salt', '-in', en('copia.tar.gz'), '-out', en('ot.enc'), '-pass', 'env:FR'],
      { encoding: 'utf8', env: { ...process.env, FR: FRASE_TILDES } }
    );
    ok(ot.status === 0, ot.stderr);
    const abiertaT = await abrir(fs.readFileSync(en('ot.enc')), FRASE_TILDES);
    ok(abiertaT.claro.equals(original), `openssl de este equipo con tildes (${abiertaT.forma})`);
  } else console.log('cifrar-copia: sin openssl en este equipo; queda el vector fijo');

  // H-5: vector hecho con el openssl NATIVO de Windows (Git ucrt64, OpenSSL 3.5.9, 26-dic-2026) y una frase con tildes,
  // pasada por variable de entorno: ese openssl la tomó en Windows-1252. Antes de la corrección no se abría
  const FRASE_WIN = 'frase ficticia con tildes: ñandú, acción, Árbol';
  const deWindows = Buffer.from(
    'U2FsdGVkX1/XA84Ud1WvRUEU5n1XV4aayTuGJFVoH9IRs4ihGZY7eOx0Zex7vwma4RYYM2ZfD11ZQ1HP4LQ0Wavmrvxv2f29Gn6rXv3jMDdrCwi6g2BndaRGVAHcTRFX',
    'base64'
  );
  const abiertaW = await abrir(deWindows, FRASE_WIN);
  ok(
    zlib.gunzipSync(abiertaW.claro).toString() === 'copia ficticia hecha con el openssl de Windows\n' &&
      abiertaW.forma === 'Windows-1252',
    'copia anterior del openssl de Windows con tildes'
  );
  await assert.rejects(abrir(deWindows, FRASE_WIN.replace('ñ', 'n')), /la frase no es la de esta copia/);
  n++;
  fs.writeFileSync(en('win.enc'), deWindows);
  r = correr(['descifrar', en('win.enc'), en('win.tar.gz')], FRASE_WIN);
  ok(r.status === 0 && /Windows-1252/.test(r.stderr), 'la orden abre la de Windows y lo avisa');
  ok(bytesWindows1252('ñ€').equals(Buffer.from([0xf1, 0x80])), 'Windows-1252: ñ y €');
  ok(bytesWindows1252('frase ✓') === null, 'Windows-1252: caracteres que no tiene');
  ok(
    bytesWindows1252('a\u00a0ÿ').equals(Buffer.from([0x61, 0xa0, 0xff])),
    'Windows-1252: bordes 0xA0 y 0xFF'
  );

  // --- 6. H-2: nunca reemplaza un archivo que ya existe (la copia de otro día no se usa por error)
  fs.writeFileSync(en('ya.tar.gz'), 'copia de OTRO dia');
  r = correr(['descifrar', en('c.enc'), en('ya.tar.gz')]);
  ok(
    r.status === 1 && /Ya existe.*otro día/.test(r.stderr),
    `descifrar sobre un archivo existente: ${r.stderr}`
  );
  ok(fs.readFileSync(en('ya.tar.gz'), 'utf8') === 'copia de OTRO dia', 'el archivo existente no se toca');
  r = correr(['cifrar', en('copia.tar.gz'), en('ya.tar.gz')]);
  ok(r.status === 1 && /Ya existe.*otro día/.test(r.stderr), 'cifrar sobre un archivo existente');
  // la última barrera: aunque el archivo aparezca mientras se escribe, no se reemplaza
  await assert.rejects(escribirSinMedias(en('ya.tar.gz'), Buffer.from('nuevo')), /Ya existe/);
  ok(fs.readFileSync(en('ya.tar.gz'), 'utf8') === 'copia de OTRO dia', 'tampoco al renombrar');
  ok(!fs.existsSync(en('ya.tar.gz') + SUFIJO_PARCIAL), 'sin .parcial');
  // y si la apertura falla, tampoco queda nada nuevo junto al viejo
  r = correr(['descifrar', en('alterada.enc'), en('ya2.tar.gz')]);
  ok(
    r.status === 1 && !fs.existsSync(en('ya2.tar.gz')) && !fs.existsSync(en('ya2.tar.gz') + SUFIJO_PARCIAL),
    'falla sin restos'
  );

  // --- 7. H-3: escribe en <salida>.parcial y solo al final le pone el nombre
  let visto = null;
  await escribirSinMedias(en('p.bin'), Buffer.from('abc'), async parcial => {
    visto = { parcial: fs.existsSync(parcial), final: fs.existsSync(en('p.bin')) };
  });
  ok(visto && visto.parcial && !visto.final, 'mientras se comprueba solo existe el .parcial');
  ok(
    fs.readFileSync(en('p.bin'), 'utf8') === 'abc' && !fs.existsSync(en('p.bin') + SUFIJO_PARCIAL),
    'renombrado'
  );
  fs.writeFileSync(en('q.bin') + SUFIJO_PARCIAL, 'resto de un corte anterior');
  await assert.rejects(
    escribirSinMedias(en('q.bin'), Buffer.from('xyz'), async () => {
      throw new Error('corte simulado');
    }),
    /corte simulado/
  );
  ok(!fs.existsSync(en('q.bin')) && !fs.existsSync(en('q.bin') + SUFIJO_PARCIAL), 'un corte no deja nada');
  r = correr(['descifrar', en('c.enc'), en('r.tar.gz')]);
  ok(r.status === 0 && !fs.existsSync(en('r.tar.gz') + SUFIJO_PARCIAL), 'la orden no deja .parcial');

  // Si la copia recién cifrada no se abre igual (disco que devolvió otra cosa), no se guarda y no queda nada
  const dañada = Buffer.from(cifrada);
  dañada[dañada.length - 3] ^= 1;
  fs.writeFileSync(en('d.enc') + SUFIJO_PARCIAL, dañada);
  await assert.rejects(
    escribirSinMedias(en('d.enc'), dañada, p => comprobarCifrada(p, original, FRASE)),
    /no se pudo abrir de nuevo: no se guarda/
  );
  ok(
    !fs.existsSync(en('d.enc')) && !fs.existsSync(en('d.enc') + SUFIJO_PARCIAL),
    'cifrada que no abre: no se guarda'
  );
  await assert.rejects(comprobarCifrada(en('c.enc'), Buffer.from('otro contenido'), FRASE), /no se guarda/);
  n += 2;
  await comprobarCifrada(en('c.enc'), original, FRASE);

  // --- 8. H-1: al abrir, nunca dentro del repositorio salvo datos_privados/ (y git ignora los nombres de la guía)
  ok(expuestaEnElRepositorio(path.join(RAIZ, 'copia.tar.gz')), 'raíz del repositorio: expuesta');
  ok(
    expuestaEnElRepositorio(path.join(RAIZ, 'docs', 'copia.tar.gz')),
    'otra carpeta del repositorio: expuesta'
  );
  ok(
    !expuestaEnElRepositorio(path.join(RAIZ, 'datos_privados', 'copia.tar.gz')),
    'datos_privados/: permitida'
  );
  ok(!expuestaEnElRepositorio(en('copia.tar.gz')), 'fuera del repositorio: permitida');
  // Validación del 26-dic: un nombre que empieza por dos puntos sigue DENTRO del repositorio (y .gitignore no lo cubre)
  ok(expuestaEnElRepositorio(path.join(RAIZ, '..copia.tar.gz')), 'nombre que empieza por «..»: expuesta');
  ok(
    expuestaEnElRepositorio(path.join(RAIZ, '..datos', 'copia.tar.gz')),
    'carpeta que empieza por «..»: expuesta'
  );
  ok(!expuestaEnElRepositorio(path.join(path.dirname(RAIZ), 'copia.tar.gz')), 'carpeta de arriba: fuera');
  // Mayúsculas: git las ignora en Windows y macOS, no en Linux (ahí DATOS_PRIVADOS/ se subiría)
  const MAYUS = path.join(RAIZ, 'DATOS_PRIVADOS', 'copia.tar.gz');
  ok(
    expuestaEnElRepositorio(MAYUS, RAIZ, 'linux') && !expuestaEnElRepositorio(MAYUS, RAIZ, 'win32'),
    'DATOS_PRIVADOS según el sistema'
  );
  const enRaiz = path.join(RAIZ, `copia-prueba-${process.pid}.tar.gz`);
  try {
    r = correr(['descifrar', en('c.enc'), enRaiz]);
    ok(r.status === 1 && /No se abre dentro del repositorio/.test(r.stderr), `raíz: ${r.stderr}`);
    ok(!fs.existsSync(enRaiz) && !fs.existsSync(enRaiz + SUFIJO_PARCIAL), 'raíz: no deja archivo');
  } finally {
    fs.rmSync(enRaiz, { force: true });
    fs.rmSync(enRaiz + SUFIJO_PARCIAL, { force: true });
  }
  const privados = path.join(RAIZ, 'datos_privados');
  const yaHabia = fs.existsSync(privados);
  const enPrivados = path.join(privados, `copia-prueba-${process.pid}.tar.gz`);
  try {
    r = correr(['descifrar', en('c.enc'), enPrivados]);
    ok(r.status === 0 && fs.readFileSync(enPrivados).equals(original), 'datos_privados/: se abre');
  } finally {
    fs.rmSync(enPrivados, { force: true });
    if (!yaHabia) fs.rmSync(privados, { recursive: true, force: true });
  }
  const git = spawnSync('git', ['check-ignore', '--no-index', '-q', 'x'], { cwd: RAIZ });
  if (git.error) console.log('cifrar-copia: sin git en este equipo; no se revisa .gitignore');
  else
    for (const nombre of [
      'copia/datos/respaldo.json.gz',
      'copia.tar.gz',
      'copia_control_entes_2026-12-28.tar.gz.enc',
      'copia.tar.gz.parcial',
      'restaurar.sql',
      'datos_privados/copia.tar.gz'
    ]) {
      const g = spawnSync('git', ['check-ignore', '--no-index', '-q', nombre], { cwd: RAIZ });
      ok(g.status === 0, `.gitignore cubre ${nombre}`);
    }

  // --- 9. H-4 y H-1 en la guía: el artefacto llega en .zip, líneas una por una, todo en datos_privados/, borrado al final
  const guia = fs.readFileSync(path.join(RAIZ, 'docs', 'RESPALDOS.md'), 'utf8');
  const seccion = guia.slice(
    guia.indexOf('**Restaurar desde la copia externa:**'),
    guia.indexOf('**Los dos formatos')
  );
  ok(/\.zip/.test(seccion), 'la guía dice que el artefacto llega en .zip');
  ok(/una por\s+una/.test(seccion), 'la guía pide escribir las líneas una por una');
  ok(
    /descifrar datos_privados\\\S+\.enc datos_privados\\copia\.tar\.gz/.test(seccion),
    'la guía abre en datos_privados'
  );
  ok(
    /-C datos_privados/.test(seccion) && /--salida datos_privados/.test(seccion),
    'tar y restaurar.sql en datos_privados'
  );
  ok(/Remove-Item -Recurse -Force datos_privados\\copia/.test(seccion), 'la guía borra al terminar');
  ok(!/descifrar \S+ copia\.tar\.gz/.test(guia), 'ninguna orden abre en la raíz');
  // la orden de openssl de las copias anteriores también escribe en datos_privados/ y advierte que reemplaza y deja restos
  const salidasOpenssl = [...guia.matchAll(/openssl enc -d[^\n`]*-out (\S+)/g)].map(m => m[1]);
  ok(
    salidasOpenssl.length > 0 && salidasOpenssl.every(s => /^datos_privados[\\/]/.test(s)),
    'openssl: -out en datos_privados'
  );
  ok(
    /bad decrypt/.test(guia) && /reemplaza sin avisar/.test(guia),
    'openssl: la guía advierte que no protege'
  );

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
  // H-6: las líneas que citan los documentos (ANEXO_EVIDENCIAS.md, DOCUMENTO_DATIC.md…) no se corren
  const linea = k => yml.split('\n')[k - 1];
  ok(/público/.test(linea(4)), 'copia-externa.yml:4 = repositorio público');
  ok(
    /RESPALDO_CLAVE_CIFRADO/.test(linea(9)) && /no se puede abrir/.test(linea(10)),
    'copia-externa.yml:9-10 = la frase'
  );
  ok(/^name: Copia externa cifrada$/.test(linea(14)), 'copia-externa.yml:14 = name');
  ok(/cron: '0 12 \* \* 1'/.test(linea(17)), 'copia-externa.yml:17 = cron');
  ok(
    /secrets\.SUPABASE_SERVICE_ROLE_KEY/.test(linea(32)) && /secrets\.RESPALDO_CLAVE_CIFRADO/.test(linea(33)),
    ':32-33'
  );
  ok(
    /- name: Empaquetar y cifrar/.test(linea(44)) && /secrets\.RESPALDO_CLAVE_CIFRADO/.test(linea(46)),
    ':44, :46'
  );
  ok(/scripts\/cifrar-copia\.mjs cifrar/.test(linea(50)), 'copia-externa.yml:50 = cifrado');
  ok(/upload-artifact/.test(linea(55)) && /retention-days: 90/.test(linea(59)), ':55 y :59');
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
