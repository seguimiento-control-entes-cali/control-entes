/* Pruebas de scripts/revisar-vulnerabilidades.mjs (política del flujo .github/workflows/vulnerabilidades.yml, AD-9).
   Informes ficticios con la forma de `npm audit --json` y `pip-audit -f json`. Sin red. Lo llama `npm test`. */
import realAssert from 'node:assert';
import { revisarNpm, revisarPip, ejecutar } from '../scripts/revisar-vulnerabilidades.mjs';

let n = 0;
const assert = {};
for (const k of ['strictEqual', 'deepStrictEqual', 'ok', 'throws']) assert[k] = (...a) => { n++; return realAssert[k](...a); };
const silencio = () => {};

// 1. npm: crítica con arreglo bloquea; alta sin arreglo y moderada con arreglo solo avisan
const npm = {
  vulnerabilities: {
    'cross-spawn': { severity: 'critical', fixAvailable: true, range: '7.0.0 - 7.1.0' },
    ws: { severity: 'high', fixAvailable: { name: 'ws', version: '8.23.1', isSemVerMajor: false } },
    sinarreglo: { severity: 'high', fixAvailable: false },
    glob: { severity: 'moderate', fixAvailable: { name: 'eslint', version: '10.0.0', isSemVerMajor: true } },
    baja: { severity: 'low', fixAvailable: true }
  }
};
const r = revisarNpm(npm);
assert.strictEqual(r.bloquean.length, 2);
assert.ok(r.bloquean[0].startsWith('cross-spawn (critical, con arreglo)'));
assert.ok(r.bloquean[1].startsWith('ws (high, con arreglo)'));
assert.strictEqual(r.avisos.length, 3);
assert.strictEqual(ejecutar('npm', JSON.stringify(npm), silencio), 1);

// 2. npm: sin altas/críticas corregibles pasa (también con un informe vacío)
assert.strictEqual(ejecutar('npm', JSON.stringify({ vulnerabilities: { glob: npm.vulnerabilities.glob, sinarreglo: npm.vulnerabilities.sinarreglo } }), silencio), 0);
assert.strictEqual(ejecutar('npm', JSON.stringify({ vulnerabilities: {} }), silencio), 0);
// fixAvailable ausente cuenta como «sin arreglo» (no se inventa un arreglo)
assert.strictEqual(revisarNpm({ vulnerabilities: { x: { severity: 'critical' } } }).bloquean.length, 0);

// 3. pip: cualquier vulnerabilidad con versión de arreglo bloquea; sin arreglo solo avisa
const pip = {
  dependencies: [
    { name: 'fastapi', version: '0.165.0', vulns: [] },
    { name: 'paquete-a', version: '1.0.0', vulns: [{ id: 'PYSEC-0000-1', fix_versions: ['1.0.1'] }] },
    { name: 'paquete-b', version: '2.0.0', vulns: [{ id: 'GHSA-xxxx', fix_versions: [] }] },
    { name: 'omitido', skip_reason: 'no está en PyPI' }
  ],
  fixes: []
};
const p = revisarPip(pip);
assert.deepStrictEqual(p.bloquean, ['paquete-a 1.0.0: PYSEC-0000-1 (arreglo: 1.0.1)']);
assert.deepStrictEqual(p.avisos, ['paquete-b 2.0.0: GHSA-xxxx (sin arreglo)']);
assert.strictEqual(ejecutar('pip', JSON.stringify(pip), silencio), 1);
assert.strictEqual(ejecutar('pip', JSON.stringify({ dependencies: [pip.dependencies[0], pip.dependencies[2]] }), silencio), 0);

// 4. Errores de uso o de informe: código 2 (nunca «pasa» por un informe roto)
assert.strictEqual(ejecutar('otro', '{}', silencio), 2);
assert.strictEqual(ejecutar('npm', 'no es json', silencio), 2);
assert.strictEqual(ejecutar('npm', '{}', silencio), 2);
assert.strictEqual(ejecutar('pip', '{"dependencies": 3}', silencio), 2);
assert.throws(() => revisarNpm(null));

console.log(`revisar-vulnerabilidades: ${n} verificaciones correctas`);
