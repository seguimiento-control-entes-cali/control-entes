/* Pruebas de scripts/empaquetar-entrega.mjs (paquete de entrega para DATIC). Sin red, sin Supabase y sin construir la 3.0:
   cada prueba arma un repositorio git FICTICIO en la carpeta temporal y una 3.0 de mentira. Comprueban que el paquete
   se detiene ante cada protección (árbol sucio, secretos, copias .json.gz, Excel con datos, 00 desactualizado, variable
   sin explicar), que el manifiesto detecta cambios y que el .zip es reproducible.
   Uso: node tests/empaquetar-entrega.test.mjs (lo corre tests/ejecutar-pruebas.cjs en UTC y America/Bogota). */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  empaquetar,
  secretosEnTexto,
  buscarSecretos,
  revisarArchivosProhibidos,
  leerPermitidosGitleaks,
  escribirManifiesto,
  verificarManifiesto,
  verificarZip,
  crearZip,
  leerZip,
  crc32,
  extraerTar,
  listarVariables,
  revisarDocumentacionVariables,
  EXCEL_PERMITIDOS,
  DOC_SECRETOS,
  DOCUMENTOS_PRIVADOS,
  REPOSITORIO_DOCUMENTOS,
  CARPETAS,
  LEEME,
  MANIFIESTO,
  sha256
} from '../scripts/empaquetar-entrega.mjs';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'ce-paquete-'));
const GITLEAKS = leerPermitidosGitleaks(fs.readFileSync(path.join(RAIZ, '.gitleaks.toml'), 'utf8'));
const ENV_GIT = {
  ...process.env,
  GIT_AUTHOR_NAME: 'Prueba',
  GIT_AUTHOR_EMAIL: 'prueba@ficticio.test',
  GIT_COMMITTER_NAME: 'Prueba',
  GIT_COMMITTER_EMAIL: 'prueba@ficticio.test',
  GIT_AUTHOR_DATE: '2026-12-19T10:00:00-05:00',
  GIT_COMMITTER_DATE: '2026-12-19T10:00:00-05:00'
};

let n = 0;
let fallas = 0;
/* CE_FILTRO=<texto>: corre solo las pruebas cuyo nombre lo contiene (para las mutaciones, sin repetir todo). */
async function prueba(nombre, fn) {
  if (process.env.CE_FILTRO && !nombre.includes(process.env.CE_FILTRO)) return;
  try {
    await fn();
    n++;
    console.log(`  ok  ${nombre}`);
  } catch (e) {
    fallas++;
    console.error(`  FALLA  ${nombre}\n        ${String(e.stack || e).split('\n').slice(0, 4).join('\n        ')}`);
  }
}
const git = (dir, ...args) => {
  const r = spawnSync('git', args, { cwd: dir, env: ENV_GIT, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout;
};
const escribir = (dir, rel, contenido) => {
  fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
  fs.writeFileSync(path.join(dir, rel), contenido);
};
const commit = (dir, mensaje = 'cambio') => {
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', mensaje);
};
/* Valores que se arman por partes para que este archivo no tenga secretos literales (el escáner de GitHub lo revisa). */
/* Prefijo de una clave secreta de Supabase armado por partes: ningún texto de este archivo parece una clave (gitleaks lo revisa). */
const PREFIJO_SECRETO = ['sb', 'sec' + 'ret', ''].join('_');
const CLAVE_SECRETA = PREFIJO_SECRETO + 'Q'.repeat(32);
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const JWT_SERVICIO = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ role: 'service_role', iss: 'supabase' })}.${'Zx9'.repeat(15)}`;
const URL_CON_CLAVE = ['postgresql://ce_app:', 'Rl7-', 'qP2zVt', '@servidor.ficticio.test:5432/postgres'].join('');

let contador = 0;
/* Repositorio ficticio con todo lo que el empaquetador espera encontrar. */
async function crearRepo() {
  const dir = path.join(TMP, `repo-${++contador}`);
  fs.mkdirSync(dir, { recursive: true });
  git(dir, 'init', '-q');
  git(dir, 'config', 'core.autocrlf', 'false');
  escribir(dir, '.gitignore', 'build/\nnode_modules/\n');
  fs.copyFileSync(path.join(RAIZ, '.gitleaks.toml'), path.join(dir, '.gitleaks.toml'));
  escribir(dir, 'scripts/generar-instalador.mjs', fs.readFileSync(path.join(RAIZ, 'scripts/generar-instalador.mjs')));
  escribir(dir, 'supabase/01_base.sql', 'begin;\ncreate table public.t (x int);\ncommit;\n');
  escribir(dir, 'supabase/21_tareas.sql', "select 1 from vault.decrypted_secrets where name = 'ce_proyecto_url';\nselect 2 where name = 'ce_resumen_clave';\n");
  escribir(dir, 'supabase/42_celular.sql', "select 1 from vault.decrypted_secrets where name = 'ce_clave_celular';\n");
  escribir(dir, 'supabase/README.md', '# supabase\n');
  const funciones = Object.keys(DOC_SECRETOS.funciones).map(v => `const _${v} = Deno.env.get('${v}');`).join('\n');
  escribir(dir, 'supabase/functions/respaldo/index.ts', `${funciones}\n`);
  const flujo = Object.keys(DOC_SECRETOS.github)
    .map(v => `      ${v}: \${{ ${v.startsWith('CE_PRUEBA_') && v !== 'CE_PRUEBA_BD_URL' ? 'vars' : 'secrets'}.${v} }}`)
    .join('\n');
  escribir(dir, '.github/workflows/x.yml', `on: workflow_dispatch\njobs:\n  a:\n    env:\n${flujo}\n`);
  escribir(dir, 'backend/Dockerfile', 'FROM python:3.12-slim\n');
  escribir(dir, 'backend/.env.example', 'CE_ENTORNO=prueba\n# CE_BD_URL=\n');
  escribir(dir, 'backend/README.md', '# backend\n');
  escribir(dir, 'frontend/.env.example', 'VITE_VARIANTE=demo\n');
  // Los documentos que se fueron al repositorio privado (DOCUMENTOS_PRIVADOS) NO están en el público: van en crearPrivado().
  for (const f of ['docs/datic/GUIA_PAQUETE_ENTREGA.md', 'docs/backend/INSTALACION_SERVIDOR.md', 'docs/DESPLIEGUE.md', 'docs/RESPALDOS.md'])
    escribir(dir, f, `# ${path.basename(f)}\nTexto ficticio.\n`);
  const docx = crearZip([{ nombre: 'word/document.xml', datos: Buffer.from('<w:t>Manual ficticio</w:t>') }], new Date('2026-12-19T00:00:00Z'));
  escribir(dir, 'docs/manuales/1. Manual de prueba.docx', docx);
  escribir(dir, 'datos_privados/LEEME.md', 'Carpeta de datos reales: nunca entra al paquete.\n');
  escribir(dir, 'frontend/.env.example', 'VITE_VARIANTE=demo\n');
  // El 00 se genera con el mismo programa del repositorio (como en la realidad)
  const gen = await import(`${pathToFileURL(path.join(dir, 'scripts/generar-instalador.mjs')).href}?r=${contador}`);
  escribir(dir, 'supabase/00_instalar_todo.sql', gen.generar());
  commit(dir, 'inicial');
  return dir;
}
/* Copia FICTICIA del repositorio privado control-entes-documentos, con los tres documentos que el paquete puede llevar. */
function crearPrivado({ sin = [], extra = {} } = {}) {
  const dir = path.join(TMP, `privado-${++contador}`);
  fs.mkdirSync(dir, { recursive: true });
  git(dir, 'init', '-q');
  git(dir, 'config', 'core.autocrlf', 'false');
  for (const f of DOCUMENTOS_PRIVADOS.filter(x => !sin.includes(x)))
    escribir(dir, f, f.endsWith('.pdf') ? '%PDF-1.4 ficticio\n' : `# ${path.basename(f)}\nTexto ficticio privado.\n`);
  for (const [f, c] of Object.entries(extra)) escribir(dir, f, c);
  commit(dir, 'privado');
  return dir;
}
const appFicticia = async (_raiz, destino) => {
  escribir(destino, 'index.html', '<!doctype html><title>3.0 ficticia</title>');
  escribir(destino, 'assets/app.js', "console.log('sb_publishable_' + 'abcdefghijklmnop');\n");
  return { supabaseUrl: 'https://ficticio.supabase.co', construido: '2026-12-19' };
};
// documentosPrivados '' a propósito: que una CE_DOCUMENTOS_PRIVADOS del equipo no cambie las pruebas.
const empaquetarFicticio = (raiz, documentosPrivados = '') => empaquetar({ raiz, construirApp: appFicticia, registrar: () => {}, documentosPrivados });
async function debeFallar(raiz, patron, documentosPrivados = '') {
  await assert.rejects(() => empaquetarFicticio(raiz, documentosPrivados), e => {
    assert.match(e.message, patron);
    return true;
  });
  assert.ok(!fs.existsSync(path.join(raiz, 'build', fs.readdirSync(path.join(raiz, 'build')).find(f => f.endsWith('.zip')) || '__nada__')), 'no debe quedar .zip si falla');
}

console.log('Paquete de entrega (scripts/empaquetar-entrega.mjs)');

await prueba('paquete completo, sin datos_privados, verificado y REPRODUCIBLE (mismo commit → mismo .zip)', async () => {
  const raiz = await crearRepo();
  const r1 = await empaquetarFicticio(raiz);
  for (const c of Object.values(CARPETAS)) assert.ok(fs.existsSync(path.join(r1.dir, c)), `falta la carpeta ${c}`);
  for (const f of [LEEME, MANIFIESTO, `${CARPETAS.base}/00_instalar_todo.sql`, `${CARPETAS.base}/instalar_como_produccion.sql`,
    `${CARPETAS.base}/aparte/21_tareas.sql`, `${CARPETAS.base}/aparte/42_celular.sql`, `${CARPETAS.funciones}/respaldo/index.ts`,
    `${CARPETAS.backend}/Dockerfile`, `${CARPETAS.backend}/IMAGEN_CONTENEDOR.md`, `${CARPETAS.documentos}/manuales/1. Manual de prueba.docx`,
    `${CARPETAS.documentos}/GUIA_PAQUETE_ENTREGA.md`, `${CARPETAS.app}/index.html`])
    assert.ok(fs.existsSync(path.join(r1.dir, f)), `falta ${f}`);
  assert.ok(!fs.existsSync(path.join(r1.dir, CARPETAS.fuente, 'datos_privados')), 'datos_privados no debe entrar');
  assert.deepEqual(r1.excluidos, ['datos_privados/LEEME.md']);
  const leeme = fs.readFileSync(path.join(r1.dir, LEEME), 'utf8');
  for (const v of [...Object.keys(DOC_SECRETOS.funciones), ...Object.keys(DOC_SECRETOS.boveda), 'CE_BD_URL', 'VITE_VARIANTE'])
    assert.ok(leeme.includes(`\`${v}\``), `el LEEME debe nombrar ${v}`);
  assert.ok(verificarManifiesto(r1.dir).ok);
  const huella1 = r1.huellaZip;
  const zip = leerZip(fs.readFileSync(r1.archivoZip));
  assert.equal(zip.length, r1.archivos + 1);
  assert.ok(zip.every(e => e.crcOk));
  const r2 = await empaquetarFicticio(raiz);
  assert.equal(r2.huellaZip, huella1, 'el mismo commit debe dar el mismo .zip');
  assert.match(path.basename(r1.archivoZip), /^entrega-datic-20261219-[0-9a-f]{7}\.zip$/);
});

await prueba('sin copia del repositorio privado: se arma sin el PDF ni los 2 documentos privados y el LEEME dice dónde están', async () => {
  const raiz = await crearRepo();
  const r = await empaquetarFicticio(raiz);
  for (const f of DOCUMENTOS_PRIVADOS) {
    const nombre = path.basename(f);
    assert.ok(!fs.existsSync(path.join(r.dir, CARPETAS.documentos, nombre)), `no debe llevar ${nombre}`);
  }
  const leeme = fs.readFileSync(path.join(r.dir, LEEME), 'utf8');
  assert.match(leeme, /\*\*No incluye\*\* .*INSTALACION_Y_MIGRACION\.md/);
  assert.ok(leeme.includes(REPOSITORIO_DOCUMENTOS), 'el LEEME debe nombrar el repositorio privado');
  assert.ok(verificarManifiesto(r.dir).ok);
});

await prueba('con copia del repositorio privado: lleva los 3 documentos idénticos, anota su commit y sigue siendo reproducible', async () => {
  const raiz = await crearRepo();
  const privado = crearPrivado();
  const commitPrivado = git(privado, 'rev-parse', 'HEAD').trim();
  const r1 = await empaquetarFicticio(raiz, privado);
  for (const f of DOCUMENTOS_PRIVADOS) {
    const dentro = path.join(r1.dir, CARPETAS.documentos, path.basename(f));
    assert.ok(fs.existsSync(dentro), `falta ${path.basename(f)}`);
    assert.equal(sha256(fs.readFileSync(dentro)), sha256(fs.readFileSync(path.join(privado, f))), `${path.basename(f)} debe ser idéntico`);
  }
  const leeme = fs.readFileSync(path.join(r1.dir, LEEME), 'utf8');
  assert.ok(leeme.includes(`(commit \`${commitPrivado}\`)`), 'el LEEME debe anotar el commit del repositorio privado');
  assert.doesNotMatch(leeme, /\*\*No incluye\*\*/);
  assert.ok(verificarManifiesto(r1.dir).ok);
  const r2 = await empaquetarFicticio(raiz, privado);
  assert.equal(r2.huellaZip, r1.huellaZip, 'mismos commits → mismo .zip');
});

await prueba('con copia del repositorio privado incompleta: se detiene y dice cuál falta', async () => {
  const raiz = await crearRepo();
  fs.mkdirSync(path.join(raiz, 'build'), { recursive: true });
  const privado = crearPrivado({ sin: ['docs/datic/LIMITACIONES_Y_PENDIENTES.md'] });
  await debeFallar(raiz, /Faltan documentos en la copia del repositorio privado[\s\S]*LIMITACIONES_Y_PENDIENTES\.md/, privado);
  await debeFallar(raiz, /Faltan documentos en la copia del repositorio privado/, path.join(TMP, 'no-existe'));
});

await prueba('un documento del repositorio privado con un secreto también detiene el paquete', async () => {
  const raiz = await crearRepo();
  fs.mkdirSync(path.join(raiz, 'build'), { recursive: true });
  const privado = crearPrivado({ extra: { 'docs/datic/LIMITACIONES_Y_PENDIENTES.md': `# L\nCE_BD_URL=${URL_CON_CLAVE}\n` } });
  await debeFallar(raiz, /Posibles secretos/, privado);
});

await prueba('se detiene con cambios sin commit (archivo modificado o nuevo)', async () => {
  const raiz = await crearRepo();
  fs.mkdirSync(path.join(raiz, 'build'), { recursive: true });
  escribir(raiz, 'docs/DESPLIEGUE.md', 'cambiado sin commit\n');
  await debeFallar(raiz, /cambios sin commit/);
  git(raiz, 'checkout', '--', 'docs/DESPLIEGUE.md');
  escribir(raiz, 'nuevo.txt', 'sin commit\n');
  await debeFallar(raiz, /cambios sin commit/);
});

for (const [nombre, contenido, archivo] of [
  ['clave secreta sb_secret_', `const k = '${CLAVE_SECRETA}';\n`, 'scripts/malo.mjs'],
  ['JWT service_role', `SUPABASE_SERVICE_ROLE_KEY=${JWT_SERVICIO}\n`, 'docs/nota.md'],
  ['contraseña dentro de una dirección', `CE_BD_URL=${URL_CON_CLAVE}\n`, 'backend/config.txt'],
  ['llave privada', ['-----BEGIN', 'PRIVATE KEY-----\nMIIE\n'].join(' '), 'docs/llave.txt']
]) {
  await prueba(`se detiene con un secreto commiteado: ${nombre}`, async () => {
    const raiz = await crearRepo();
    escribir(raiz, archivo, contenido);
    commit(raiz);
    fs.mkdirSync(path.join(raiz, 'build'), { recursive: true });
    await debeFallar(raiz, /Posibles secretos/);
  });
}

await prueba('se detiene con un secreto escondido dentro de un .docx', async () => {
  const raiz = await crearRepo();
  const docx = crearZip([{ nombre: 'word/document.xml', datos: Buffer.from(`<w:t>${CLAVE_SECRETA}</w:t>`) }], new Date('2026-12-19T00:00:00Z'));
  escribir(raiz, 'docs/manuales/2. Otro.docx', docx);
  commit(raiz);
  fs.mkdirSync(path.join(raiz, 'build'), { recursive: true });
  await debeFallar(raiz, /Posibles secretos[\s\S]*2\. Otro\.docx → word\/document\.xml/);
});

await prueba('se detiene con una copia .json.gz y con un Excel que no es plantilla aprobada', async () => {
  const raiz = await crearRepo();
  escribir(raiz, 'docs/respaldo_2026-12-01_2300.json.gz', zlib.gzipSync('{"ficticio":true}'));
  commit(raiz);
  fs.mkdirSync(path.join(raiz, 'build'), { recursive: true });
  await debeFallar(raiz, /no se pueden entregar[\s\S]*respaldo_2026-12-01_2300\.json\.gz: copia de seguridad \(\.json\.gz\)/);
  const raiz2 = await crearRepo();
  escribir(raiz2, 'datos/control.xlsx', Buffer.from('PK ficticio con datos'));
  commit(raiz2);
  fs.mkdirSync(path.join(raiz2, 'build'), { recursive: true });
  await debeFallar(raiz2, /no se pueden entregar[\s\S]*control\.xlsx/);
});

await prueba('se detiene si el 00 del repositorio no está al día', async () => {
  const raiz = await crearRepo();
  escribir(raiz, 'supabase/01_base.sql', 'begin;\ncreate table public.t (x int, y int);\ncommit;\n');
  commit(raiz);
  fs.mkdirSync(path.join(raiz, 'build'), { recursive: true });
  await debeFallar(raiz, /00 del repositorio no está al día/);
});

await prueba('se detiene si el código usa un secreto que el LEEME no explica', async () => {
  const raiz = await crearRepo();
  escribir(raiz, 'supabase/functions/nueva/index.ts', "const x = Deno.env.get('CLAVE_NUEVA');\n");
  commit(raiz);
  fs.mkdirSync(path.join(raiz, 'build'), { recursive: true });
  await debeFallar(raiz, /sin explicar[\s\S]*CLAVE_NUEVA/);
});

await prueba('excepciones: publicable, JWT ficticio y marcadores pasan; la excepción por archivo vale SOLO en su archivo', () => {
  assert.deepEqual(secretosEnTexto(`k = 'sb_publishable_${'a'.repeat(20)}'`, 'x.js', GITLEAKS), []);
  const jwtFicticio = `${b64({ alg: 'ES256' })}.${b64({ sub: 'x' })}.firma-ficticia`;
  assert.deepEqual(secretosEnTexto(jwtFicticio, 'x.py', GITLEAKS), []);
  assert.deepEqual(secretosEnTexto('postgresql://ce_app:clave-ficticia@h:5432/db y postgres://u:<CLAVE>@h/db', 'g.md', GITLEAKS), []);
  const permitido = PREFIJO_SECRETO + 'abcdefghij' + 'klmnop'; // excepción revisada de test_config.py
  assert.deepEqual(secretosEnTexto(permitido, 'backend/tests/unit/test_config.py', GITLEAKS), []);
  assert.equal(secretosEnTexto(permitido, 'backend/otro.py', GITLEAKS).length, 1, 'en otro archivo debe detectarse');
  const h = secretosEnTexto(JWT_SERVICIO, 'x', GITLEAKS);
  assert.equal(h.length, 1);
  assert.match(h[0].regla, /service_role/);
  assert.ok(!h[0].muestra.includes(JWT_SERVICIO.slice(10)), 'nunca muestra el valor');
});

await prueba('manifiesto: detecta un archivo cambiado, uno de más y uno de menos', () => {
  const dir = path.join(TMP, 'manifiesto');
  escribir(dir, 'a.txt', 'uno');
  escribir(dir, 'sub/b.txt', 'dos');
  assert.equal(escribirManifiesto(dir), 2);
  assert.ok(verificarManifiesto(dir).ok);
  const linea = fs.readFileSync(path.join(dir, MANIFIESTO), 'utf8').split('\n')[0];
  assert.match(linea, /^[0-9a-f]{64} {2}a\.txt$/, 'formato de sha256sum');
  escribir(dir, 'a.txt', 'uno cambiado');
  assert.match(verificarManifiesto(dir).errores.join(), /huella distinta: a\.txt/);
  escribir(dir, 'a.txt', 'uno');
  escribir(dir, 'c.txt', 'de más');
  assert.match(verificarManifiesto(dir).errores.join(), /no está en el manifiesto: c\.txt/);
  fs.rmSync(path.join(dir, 'c.txt'));
  fs.rmSync(path.join(dir, 'sub/b.txt'));
  assert.match(verificarManifiesto(dir).errores.join(), /falta el archivo: sub\/b\.txt/);
});

await prueba('zip: mismo contenido → mismos bytes; se lee de vuelta igual; CRC propio = zlib', () => {
  const entradas = [
    { nombre: 'p/ñandú.txt', datos: Buffer.from('árbol '.repeat(200)) },
    { nombre: 'p/vacío.bin', datos: Buffer.alloc(0) }
  ];
  const f = new Date('2026-12-19T15:00:00Z');
  const a = crearZip(entradas, f);
  assert.ok(a.equals(crearZip(entradas, f)));
  const leido = leerZip(a);
  assert.deepEqual(leido.map(e => e.nombre), entradas.map(e => e.nombre));
  leido.forEach((e, i) => assert.ok(e.datos.equals(entradas[i].datos) && e.crcOk));
  if (typeof zlib.crc32 === 'function') assert.equal(crc32(Buffer.from('Control de Entes')), zlib.crc32(Buffer.from('Control de Entes')) >>> 0);
});

await prueba('tar: rechaza rutas con «..» y excluye .env pero no .env.example', () => {
  const cab = (nombre, datos) => {
    const h = Buffer.alloc(512);
    h.write(nombre, 0);
    h.write(datos.length.toString(8).padStart(11, '0'), 124);
    h.write('0', 156);
    const cuerpo = Buffer.alloc(Math.ceil(datos.length / 512) * 512);
    datos.copy(cuerpo);
    return Buffer.concat([h, cuerpo]);
  };
  const fin = Buffer.alloc(1024);
  const destino = path.join(TMP, 'tar');
  assert.throws(() => extraerTar(Buffer.concat([cab('../fuera.txt', Buffer.from('x')), fin]), destino), /Ruta insegura/);
  const r = extraerTar(Buffer.concat([cab('backend/.env', Buffer.from('A=1')), cab('backend/.env.example', Buffer.from('A=')), fin]), destino);
  assert.deepEqual(r.excluidos, ['backend/.env']);
  assert.deepEqual(r.escritos, ['backend/.env.example']);
});

await prueba('archivos prohibidos: .env, llaves, datos_privados, traslado de cuentas, volcados comprimidos', () => {
  const p = revisarArchivosProhibidos(['a/.env', 'a/.env.local', 'a/.env.example', 'k/servidor.pem', 'x/datos_privados/a.txt', 'cuentas_2026.json',
    'importar-listo.sql', 'b/base.sql.gz', 'b/base.dump'], () => Buffer.alloc(0));
  assert.equal(p.length, 8, p.join('\n'));
  assert.equal(p.filter(x => x.endsWith('copia o volcado comprimido')).length, 2, p.join('\n'));
  assert.ok(!p.some(x => x.startsWith('a/.env.example')));
});

await prueba('las plantillas Excel aprobadas son exactamente las del repositorio', () => {
  const excel = spawnSync('git', ['ls-files', '-z'], { cwd: RAIZ, encoding: 'utf8' }).stdout.split('\0').filter(f => /\.(xlsx?|xlsm|ods|csv)$/i.test(f));
  assert.equal(excel.length, Object.keys(EXCEL_PERMITIDOS).length, `Excel en el repositorio: ${excel.join(', ')}`);
  for (const f of excel) assert.ok(EXCEL_PERMITIDOS[sha256(fs.readFileSync(path.join(RAIZ, f)))], `${f} cambió: actualizar su huella en EXCEL_PERMITIDOS`);
});

await prueba('todas las variables y secretos que usa el código del repositorio están explicados en el LEEME', () => {
  const archivos = spawnSync('git', ['ls-files', '-z'], { cwd: RAIZ, encoding: 'utf8' }).stdout.split('\0').filter(Boolean);
  const vars = listarVariables(RAIZ, archivos);
  assert.deepEqual(revisarDocumentacionVariables(vars), []);
  assert.ok(vars.funciones.has('RESPALDO_CLAVE') && vars.boveda.has('ce_clave_celular') && vars.backend.has('CE_BD_URL'));
});

/* El código del repositorio (lo que va a 1-codigo-fuente/) no debe detener el empaquetado: así un secreto nuevo, o una
   excepción escrita en el propio empaquetador, se nota aquí y no al armar el paquete en GitHub. */
await prueba('el código del repositorio (git ls-files) pasa la revisión de secretos y de archivos prohibidos', () => {
  const archivos = spawnSync('git', ['ls-files', '-z'], { cwd: RAIZ, encoding: 'utf8' }).stdout.split('\0').filter(Boolean);
  const { hallazgos } = buscarSecretos(RAIZ, { permitidosGitleaks: GITLEAKS, archivos });
  assert.deepEqual(hallazgos.map(h => `${h.archivo}:${h.linea} ${h.regla}`), []);
  assert.deepEqual(revisarArchivosProhibidos(archivos.filter(r => !r.startsWith('datos_privados/')), r => fs.readFileSync(path.join(RAIZ, r))), []);
  // Las excepciones por archivo valen SOLO en su archivo y en el empaquetador, nunca en otro
  const valor = PREFIJO_SECRETO + 'ABCDEF' + '123456';
  assert.deepEqual(secretosEnTexto(valor, 'scripts/empaquetar-entrega.mjs', GITLEAKS), []);
  assert.equal(secretosEnTexto(valor, 'scripts/otro.mjs', GITLEAKS).length, 1);
});

await prueba('buscarSecretos sobre una carpeta: cuenta los binarios sin texto revisable', () => {
  const dir = path.join(TMP, 'binarios');
  escribir(dir, 'a.pdf', '%PDF ficticio');
  escribir(dir, 'b.txt', 'sin secretos');
  const r = buscarSecretos(dir, { permitidosGitleaks: GITLEAKS });
  assert.deepEqual(r.hallazgos, []);
  assert.deepEqual(r.sinRevisar, ['a.pdf']);
});


/* Casos agregados por el validador del PR #234 (mutaciones y sondas que sobrevivían). */
await prueba('dirección con contraseña: detecta también con {VAR} en el usuario y con una clave publicable en la consulta', () => {
  const real = ['Rl7', 'qP2zVt', 'Real'].join('');
  assert.equal(secretosEnTexto(`postgresql://ce_app.{REF}:${real}@h:6543/postgres`, 'docs/x.md', GITLEAKS).length, 1);
  assert.equal(secretosEnTexto(`postgresql://ce_app.\${REF}:${real}@h:6543/postgres`, 'docs/x.md', GITLEAKS).length, 1);
  assert.equal(secretosEnTexto(`postgresql://ce_app:${real}@h/db?k=sb_publishable_${'a'.repeat(12)}`, 'docs/x.md', GITLEAKS).length, 1);
  assert.deepEqual(secretosEnTexto('f"postgresql://{usuario}:{clave}@{servidor}"', 'docs/x.md', GITLEAKS), []);
});

await prueba('archivos prohibidos: comprimidos y bases de datos que no se pueden revisar por dentro (salvo los aprobados por huella)', () => {
  const p = revisarArchivosProhibidos(['a/copia.zip', 'a/x.7z', 'a/x.rar', 'a/x.tar', 'a/x.tgz', 'a/x.sql.zst', 'a/x.xz', 'a/x.bz2', 'a/base.sqlite', 'a/base.db'],
    () => Buffer.from('cualquier cosa'));
  assert.equal(p.length, 10, p.join('\n'));
  const tgz = fs.readFileSync(path.join(RAIZ, 'vendor/npm/xlsx-0.20.3.tgz'));
  assert.deepEqual(revisarArchivosProhibidos(['vendor/npm/xlsx-0.20.3.tgz'], () => tgz), []);
});

await prueba('las variables: avisa si DOC_SECRETOS explica una que el código ya no usa', () => {
  const vars = { funciones: new Map(), boveda: new Map(), github: new Map(), backend: new Map(), frontend: new Map() };
  for (const g of ['funciones', 'boveda', 'github']) for (const n of Object.keys(DOC_SECRETOS[g])) vars[g].set(n, 'x:1');
  assert.deepEqual(revisarDocumentacionVariables(vars), []);
  vars.boveda.delete('ce_clave_celular');
  assert.match(revisarDocumentacionVariables(vars).join(), /ce_clave_celular está en DOC_SECRETOS pero el código ya no lo usa/);
});
await prueba('tokens de GitHub y llaves de AWS se detectan', () => {
  const gh = ['gh', 'p_'].join('') + 'a1B2'.repeat(9);
  const pat = ['github', '_pat_'].join('') + 'Z9_'.repeat(18);
  const aws = ['AK', 'IA'].join('') + 'QWERTYUIOPASDFGH';
  for (const v of [gh, pat, aws]) assert.equal(secretosEnTexto(`x = ${v}\n`, 'docs/x.md', GITLEAKS).length, 1, v.slice(0, 6));
});

await prueba('verificarZip: detecta un .zip con una huella distinta, una entrada de más o un CRC dañado', () => {
  const dir = path.join(TMP, 'verificar-zip');
  escribir(dir, 'a.txt', 'uno');
  escribir(dir, 'b/c.txt', 'dos');
  escribirManifiesto(dir);
  const fecha = new Date('2026-12-19T00:00:00Z');
  const entradas = () => ['a.txt', 'b/c.txt', MANIFIESTO].map(r => ({ nombre: `p/${r}`, datos: fs.readFileSync(path.join(dir, r)) }));
  assert.deepEqual(verificarZip(crearZip(entradas(), fecha), dir, 'p'), []);
  const cambiada = entradas().map(e => (e.nombre === 'p/a.txt' ? { ...e, datos: Buffer.from('otro') } : e));
  assert.match(verificarZip(crearZip(cambiada, fecha), dir, 'p').join(), /huella distinta dentro del \.zip: a\.txt/);
  assert.match(verificarZip(crearZip([...entradas(), { nombre: 'p/extra.txt', datos: Buffer.from('x') }], fecha), dir, 'p').join(), /entradas/);
  const zip = crearZip(entradas(), fecha);
  // Se daña el CRC de la primera entrada en el directorio central (el que lee leerZip)
  const primeraCentral = zip.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
  assert.ok(primeraCentral > 0);
  zip.writeUInt32LE((zip.readUInt32LE(primeraCentral + 16) ^ 1) >>> 0, primeraCentral + 16);
  assert.match(verificarZip(zip, dir, 'p').join(), /CRC distinto en a\.txt/);
});

await prueba('se detiene si construir la 3.0 deja cambios en el repositorio', async () => {
  const raiz = await crearRepo();
  fs.mkdirSync(path.join(raiz, 'build'), { recursive: true });
  const appQueEnsucia = async (r, destino) => {
    escribir(r, 'frontend/generado.txt', 'archivo que la construcción dejó en el repositorio\n');
    return appFicticia(r, destino);
  };
  await assert.rejects(() => empaquetar({ raiz, construirApp: appQueEnsucia, registrar: () => {} }), /Construir la 3\.0 cambió archivos/);
});

fs.rmSync(TMP, { recursive: true, force: true });
console.log(fallas ? `\n${fallas} prueba(s) del paquete fallaron (${n} bien).` : `\n${n} pruebas del paquete de entrega: todas bien.`);
process.exit(fallas ? 1 : 0);
