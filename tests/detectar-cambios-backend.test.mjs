/* Pruebas de scripts/detectar-cambios-backend.mjs (detector del flujo .github/workflows/backend.yml, hallazgo AD-11).
   Usa un repositorio de git temporal y ficticio (sin red, sin datos reales). `node tests/detectar-cambios-backend.test.mjs` (lo llama `npm test`). */
import realAssert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  calcularRango,
  hayCambioDeBackend,
  detectar,
  ejecutar,
  archivosDelRango
} from '../scripts/detectar-cambios-backend.mjs';

let n = 0;
const assert = {};
for (const k of ['strictEqual', 'deepStrictEqual', 'ok']) assert[k] = (...a) => { n++; return realAssert[k](...a); };

// 1. La regla de rutas: solo backend/, el flujo y el detector; docs/backend/ NO cuenta
assert.strictEqual(hayCambioDeBackend(['backend/src/control_entes/main.py']), true);
assert.strictEqual(hayCambioDeBackend(['README.md', 'backend/Dockerfile']), true);
assert.strictEqual(hayCambioDeBackend(['.github/workflows/backend.yml']), true);
// el flujo manual de pruebas reales (B-43): sus pruebas de forma viven en backend/tests/unit/test_flujo_prueba_real.py
assert.strictEqual(hayCambioDeBackend(['.github/workflows/backend-prueba-real.yml']), true);
assert.strictEqual(hayCambioDeBackend(['.github/workflows/backend-prueba-real.yml.bak']), false);
assert.strictEqual(hayCambioDeBackend(['scripts/detectar-cambios-backend.mjs']), true);
assert.strictEqual(hayCambioDeBackend(['docs/backend/PLAN_CONSTRUCCION.md']), false);
// Validación del PR #100 (6-dic-2026): las pruebas del backend LEEN estos archivos de fuera de backend/ (el 00 y los
// scripts de supabase/, el contrato de la 3.0 y la cifra de tests/rls.test.mjs que repite B-27): si cambian, deben correr.
assert.strictEqual(hayCambioDeBackend(['supabase/00_instalar_todo.sql']), true);
assert.strictEqual(hayCambioDeBackend(['supabase/39_alinear_permisos_planes.sql', 'README.md']), true);
assert.strictEqual(hayCambioDeBackend(['supabase/functions/respaldo/index.ts']), true);
assert.strictEqual(hayCambioDeBackend(['tests/rls.test.mjs']), true);
assert.strictEqual(hayCambioDeBackend(['frontend/src/datos/contratos/index.ts']), true);
// Validación del PR #109: el dominio de la 3.0 lo leen la paridad del histórico y las pruebas de contrato.
assert.strictEqual(hayCambioDeBackend(['frontend/src/dominio/historico.ts']), true);
assert.strictEqual(hayCambioDeBackend(['frontend/src/dominio/excel-control/lectura.ts']), true);
assert.strictEqual(hayCambioDeBackend(['frontend/src/componentes/otro.tsx']), false);
assert.strictEqual(hayCambioDeBackend(['tests/otra.test.mjs', 'frontend/src/datos/supabase/index.ts']), false);
assert.strictEqual(hayCambioDeBackend(['docs/supabase/nota.md', 'otro/supabase/x.sql']), false);
assert.strictEqual(hayCambioDeBackend(['src/js/01-configuracion.js', 'README.md']), false);
assert.strictEqual(hayCambioDeBackend(['.github/workflows/frontend.yml']), false);
assert.strictEqual(hayCambioDeBackend(['.github/workflows/backend.yml.bak']), false);
assert.strictEqual(hayCambioDeBackend(['backend-otro/x.py']), false);
assert.strictEqual(hayCambioDeBackend([]), false);

// 2. El rango: solicitud de cambios (tres puntos), envío (dos puntos) y todos los casos dudosos
const A = 'a'.repeat(40);
const B = 'b'.repeat(40);
assert.deepStrictEqual(calcularRango({ EVENTO: 'pull_request', BASE_PR: A, CABEZA_PR: B }), { rango: `${A}...${B}` });
assert.deepStrictEqual(calcularRango({ EVENTO: 'push', ANTES_PUSH: A, DESPUES_PUSH: B }), { rango: `${A}..${B}` });
assert.ok(calcularRango({ EVENTO: 'push', ANTES_PUSH: '0'.repeat(40), DESPUES_PUSH: B }).motivo.includes('0000'));
assert.ok(calcularRango({ EVENTO: 'push', ANTES_PUSH: '', DESPUES_PUSH: B }).motivo);
assert.ok(calcularRango({ EVENTO: 'push', ANTES_PUSH: 'no-es-una-huella', DESPUES_PUSH: B }).motivo);
assert.ok(calcularRango({ EVENTO: 'pull_request', BASE_PR: '', CABEZA_PR: B }).motivo);
assert.ok(calcularRango({ EVENTO: 'pull_request', BASE_PR: '--output=x', CABEZA_PR: B }).motivo); // nunca llega a git como opción
assert.ok(calcularRango({ EVENTO: 'workflow_dispatch' }).motivo);
assert.ok(calcularRango({}).motivo);

// 3. detectar con una lista inyectada (sin git)
assert.strictEqual(detectar({ EVENTO: 'pull_request', BASE_PR: A, CABEZA_PR: B }, () => ['backend/x.py']).backend, true);
assert.strictEqual(detectar({ EVENTO: 'pull_request', BASE_PR: A, CABEZA_PR: B }, () => ['docs/x.md']).backend, false);
assert.strictEqual(detectar({ EVENTO: 'pull_request', BASE_PR: A, CABEZA_PR: B }, () => { throw new Error('fatal: bad object'); }).backend, true);
assert.strictEqual(detectar({ EVENTO: 'push', ANTES_PUSH: '0'.repeat(40), DESPUES_PUSH: B }, () => { throw new Error('no debe llamarse'); }).backend, true);

// 4. Con git de verdad en un repositorio temporal
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ce-detector-'));
const git = (...args) => execFileSync('git', ['-c', 'user.name=Prueba', '-c', 'user.email=prueba@ejemplo.test', '-c', 'commit.gpgsign=false', '-c', 'core.autocrlf=false', '-c', 'core.safecrlf=false', ...args], { cwd: dir, encoding: 'utf8' }).trim();
const escribir = (ruta, texto) => { const f = path.join(dir, ruta); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, texto); };
const confirmar = (mensaje) => { git('add', '-A'); git('commit', '-q', '-m', mensaje); return git('rev-parse', 'HEAD'); };
try {
  git('init', '-q', '-b', 'main');
  escribir('README.md', 'inicio\n');
  escribir('backend/app.py', 'x = 1\n');
  const base = confirmar('inicio');

  // 4a. Solo documentos: no cambia el backend
  escribir('docs/backend/nota.md', 'texto\n');
  escribir('README.md', 'inicio 2\n');
  const soloDocs = confirmar('solo docs');
  let r = detectar({ EVENTO: 'pull_request', BASE_PR: base, CABEZA_PR: soloDocs }, (g) => archivosDelRango(g, dir));
  assert.strictEqual(r.backend, false);
  assert.deepStrictEqual(r.archivos.sort(), ['README.md', 'docs/backend/nota.md']);

  // 4b. Cambia el backend
  escribir('backend/app.py', 'x = 2\n');
  const conBackend = confirmar('toca backend');
  r = detectar({ EVENTO: 'pull_request', BASE_PR: soloDocs, CABEZA_PR: conBackend }, (g) => archivosDelRango(g, dir));
  assert.strictEqual(r.backend, true);

  // 4c. Un envío (push) con varios commits: basta con que uno toque el backend
  r = detectar({ EVENTO: 'push', ANTES_PUSH: base, DESPUES_PUSH: conBackend }, (g) => archivosDelRango(g, dir));
  assert.strictEqual(r.backend, true);
  assert.strictEqual(detectar({ EVENTO: 'push', ANTES_PUSH: base, DESPUES_PUSH: soloDocs }, (g) => archivosDelRango(g, dir)).backend, false);

  // 4d. Solo se toca el flujo: cuenta
  escribir('.github/workflows/backend.yml', 'name: Backend\n');
  const conFlujo = confirmar('toca el flujo');
  assert.strictEqual(detectar({ EVENTO: 'pull_request', BASE_PR: conBackend, CABEZA_PR: conFlujo }, (g) => archivosDelRango(g, dir)).backend, true);

  // 4e. Mover un archivo FUERA de backend/ también cuenta (se compara origen y destino, sin detectar renombres)
  fs.mkdirSync(path.join(dir, 'otro'), { recursive: true });
  git('mv', 'backend/app.py', 'otro/app.py');
  const movido = confirmar('saca un archivo del backend');
  assert.strictEqual(detectar({ EVENTO: 'pull_request', BASE_PR: conFlujo, CABEZA_PR: movido }, (g) => archivosDelRango(g, dir)).backend, true);

  // 4f. Rango inválido (huella que no existe en el repositorio): por precaución, true
  r = detectar({ EVENTO: 'pull_request', BASE_PR: 'c'.repeat(40), CABEZA_PR: movido }, (g) => archivosDelRango(g, dir));
  assert.strictEqual(r.backend, true);
  assert.ok(/precaución/.test(r.motivo));
  r = detectar({ EVENTO: 'push', ANTES_PUSH: 'd'.repeat(40), DESPUES_PUSH: movido }, (g) => archivosDelRango(g, dir));
  assert.strictEqual(r.backend, true);

  // 4g. Primer envío (antes = 0000…): true sin llamar a git
  r = detectar({ EVENTO: 'push', ANTES_PUSH: '0'.repeat(40), DESPUES_PUSH: movido }, (g) => archivosDelRango(g, dir));
  assert.strictEqual(r.backend, true);

  // 4h. Archivos con nombres raros (tildes, espacios): se leen bien gracias a -z
  escribir('docs/Notas ñandú.md', 'a\n');
  const raro = confirmar('nombre raro');
  r = detectar({ EVENTO: 'pull_request', BASE_PR: movido, CABEZA_PR: raro }, (g) => archivosDelRango(g, dir));
  assert.deepStrictEqual(r.archivos, ['docs/Notas ñandú.md']);
  assert.strictEqual(r.backend, false);

  // 5. ejecutar escribe en GITHUB_OUTPUT exactamente backend=true|false
  const salida = path.join(dir, 'salida.txt');
  fs.writeFileSync(salida, '');
  const mudo = () => {};
  ejecutar({ EVENTO: 'pull_request', BASE_PR: movido, CABEZA_PR: raro, GITHUB_OUTPUT: salida }, (g) => archivosDelRango(g, dir), mudo);
  assert.strictEqual(fs.readFileSync(salida, 'utf8'), 'backend=false\n');
  fs.writeFileSync(salida, '');
  ejecutar({ EVENTO: 'push', ANTES_PUSH: '0'.repeat(40), DESPUES_PUSH: raro, GITHUB_OUTPUT: salida }, (g) => archivosDelRango(g, dir), mudo);
  assert.strictEqual(fs.readFileSync(salida, 'utf8'), 'backend=true\n');
  // sin GITHUB_OUTPUT imprime la línea en pantalla
  const lineas = [];
  ejecutar({ EVENTO: 'workflow_dispatch' }, () => [], (t) => lineas.push(t));
  assert.ok(lineas.includes('backend=true'));
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}

console.log(`Detector de cambios del backend: ${n} verificaciones correctas.`);
