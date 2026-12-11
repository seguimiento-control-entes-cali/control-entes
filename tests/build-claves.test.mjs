/* Barrera de construcción contra claves secretas (hallazgo S-5) y .gitignore de las variables de entorno (S-4).
   scripts/build.mjs se ejecuta con una configuración de prueba (--config) en una carpeta temporal: con una clave
   secreta (sb_secret_… o service_role) debe NEGARSE a construir; con la clave publicable de ejemplo, construir.
   Sin red, sin Supabase y sin claves reales (las claves de aquí son inventadas).
   `node tests/build-claves.test.mjs` (lo llama `npm test`). */
import realAssert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
let n = 0;
const assert = {};
for (const k of ['strictEqual', 'match', 'ok']) assert[k] = (...a) => { n++; return realAssert[k](...a); };

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ce-build-claves-'));
const URL_PRUEBA = 'https://abcdefghijklmnopqrst.supabase.co'; // proyecto inventado
const construir = (clave, nombre) => {
  const conf = path.join(tmp, nombre + '.json');
  fs.writeFileSync(conf, JSON.stringify({ supabaseUrl: URL_PRUEBA, supabaseAnonKey: clave }));
  // La salida se llama distinto de index.html: así build.mjs no copia public/ ni vendor/ a la carpeta temporal
  const salida = path.join(tmp, nombre, 'app.html');
  const r = spawnSync(process.execPath, [path.join(raiz, 'scripts', 'build.mjs'), '--variante', 'institucional', '--config', conf, '--salida', salida], { encoding: 'utf8' });
  return { status: r.status, texto: (r.stdout || '') + (r.stderr || ''), existe: fs.existsSync(salida) };
};

try {
  // 1. Clave secreta nueva de Supabase: se rechaza (sin la barrera de S-5, build.mjs la aceptaba)
  for (const clave of ['sb_secret_EJEMPLOinventado0123456789', '  sb_secret_ConEspacios_0123456789', 'SB_SECRET_mayusculas0123456789']) {
    const r = construir(clave, 'secreta' + n);
    assert.strictEqual(r.status, 1, `una clave ${clave.trim().slice(0, 10)}… debe detener la construcción`);
    assert.match(r.texto, /clave secreta \(sb_secret_/, 'el mensaje explica que es una clave secreta');
    assert.ok(!r.existe, 'no se genera la app con una clave secreta');
  }
  // 2. service_role (texto o JWT con ese rol): se sigue rechazando
  const jwt = ['eyJhbGciOiJIUzI1NiJ9', Buffer.from('{"role":"service_role"}').toString('base64url'), 'firma'].join('.');
  for (const clave of ['service_role', jwt]) {
    const r = construir(clave, 'servicio' + n);
    assert.strictEqual(r.status, 1, 'una clave service_role debe detener la construcción');
    assert.ok(!r.existe, 'no se genera la app con una clave service_role');
  }
  // 3. Clave publicable de ejemplo: construye
  const ok = construir('sb_publishable_EJEMPLOinventado0123', 'publicable');
  assert.strictEqual(ok.status, 0, 'la clave publicable construye: ' + ok.texto);
  assert.ok(ok.existe, 'la app se genera con la clave publicable');

  // 4. S-4: .env.local y variantes quedan fuera de git; los ejemplos sí se suben
  const git = (...a) => spawnSync('git', a, { cwd: raiz, encoding: 'utf8' });
  if (git('rev-parse', '--is-inside-work-tree').status === 0) {
    for (const f of ['frontend/.env.local', 'frontend/.env.production.local', '.env', 'backend/.env.local'])
      assert.strictEqual(git('check-ignore', '-q', '--no-index', f).status, 0, `${f} debe estar en .gitignore`);
    for (const f of ['frontend/.env.example', 'backend/.env.example'])
      assert.strictEqual(git('check-ignore', '-q', '--no-index', f).status, 1, `${f} sí se sube al repositorio`);
  } else console.log('  (sin git: se omite la revisión de .gitignore)');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
console.log(`build-claves: ${n} verificaciones OK (S-4 y S-5)`);
