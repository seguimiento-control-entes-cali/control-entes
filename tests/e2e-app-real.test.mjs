/* Pruebas de las reglas del robot de la app real (tests/e2e/app-real/comun.mjs; docs/backend/PRUEBAS_APP_REAL.md).
   Sin red ni navegador: guardas contra producción, secretos que faltan, código TOTP (vectores del RFC 6238), PDF y Excel
   ficticios, fecha máxima de la prórroga y formato del celular oculto. `node tests/e2e-app-real.test.mjs` (npm test). */
import realAssert from 'node:assert';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CUENTAS, FallaGuarda, REF_PRODUCCION, REF_PRUEBA, SUPABASE_PRUEBA, CLAVE_SESION, VIGENCIA_E2E, DEPENDENCIA_E2E,
  base32aBytes, codigoTotp, segundosRestantes, faltantes, revisarConfiguracion, hoyColombia, sumarDias, marcaCorrida,
  radicadoE2E, celularE2E, esCelularOculto, fechaMaximaProrroga, pdfFicticio, sha256, filasExcelControl, excelControl,
  nombreExcelControl
} from './e2e/app-real/comun.mjs';

let n = 0;
const assert = {};
for (const k of ['strictEqual', 'ok', 'throws', 'deepStrictEqual', 'match', 'doesNotMatch'])
  assert[k] = (...a) => {
    n++;
    return realAssert[k](...a);
  };
const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLAVE = 'sb_publishable_ficticiaDePrueba123';
const guarda = (fn, re) => assert.throws(fn, e => e instanceof FallaGuarda && re.test(e.message));

// 1. Proyectos iguales a los de la guarda de la construcción de la 3.0 y del ensayo local
const g = fs.readFileSync(path.join(RAIZ, 'frontend', 'guarda-construccion.ts'), 'utf8');
assert.ok(g.includes(`REF_PRODUCCION = '${REF_PRODUCCION}'`));
assert.ok(g.includes(`REF_PRUEBA = '${REF_PRUEBA}'`));
assert.strictEqual(SUPABASE_PRUEBA, `https://${REF_PRUEBA}.supabase.co`);
assert.strictEqual(CLAVE_SESION, `sb-${REF_PRUEBA}-auth-token`);

// 2. Guardas: solo prueba, clave publicable y app local
const ok = revisarConfiguracion({ CE_PRUEBA_CLAVE_PUBLICABLE: CLAVE });
assert.deepStrictEqual(ok, { url: SUPABASE_PRUEBA, clave: CLAVE, app: 'http://127.0.0.1:5190/', dependencia: DEPENDENCIA_E2E });
assert.strictEqual(revisarConfiguracion({ CE_PRUEBA_CLAVE_PUBLICABLE: CLAVE, CE_PRUEBA_URL: SUPABASE_PRUEBA + '/' }).url, SUPABASE_PRUEBA);
guarda(() => revisarConfiguracion({ CE_PRUEBA_CLAVE_PUBLICABLE: CLAVE, CE_PRUEBA_URL: `https://${REF_PRODUCCION}.supabase.co` }), /PRODUCCIÓN/);
guarda(() => revisarConfiguracion({ CE_PRUEBA_CLAVE_PUBLICABLE: CLAVE, CE_E2E_APP_URL: `http://127.0.0.1:5190/?${REF_PRODUCCION}` }), /PRODUCCIÓN/);
guarda(() => revisarConfiguracion({ CE_PRUEBA_CLAVE_PUBLICABLE: CLAVE, CE_PRUEBA_URL: 'https://otroproyectoabcdefgh.supabase.co' }), /control-entes-prueba/);
guarda(() => revisarConfiguracion({}), /PUBLICABLE/);
guarda(() => revisarConfiguracion({ CE_PRUEBA_CLAVE_PUBLICABLE: 'sb_secret_noDebeUsarseNunca123' }), /PUBLICABLE/);
guarda(() => revisarConfiguracion({ CE_PRUEBA_CLAVE_PUBLICABLE: CLAVE, CE_E2E_APP_URL: 'https://seguimiento-control-entes-cali.github.io/control-entes/v3/' }), /127\.0\.0\.1/);
guarda(() => revisarConfiguracion({ CE_PRUEBA_CLAVE_PUBLICABLE: CLAVE, CE_E2E_APP_URL: 'http://localhost:5190/' }), /127\.0\.0\.1/);

// 3. Secretos: los 6 de contraseña + el TOTP + la variable pública; nada falta cuando están
const todos = { CE_PRUEBA_CLAVE_PUBLICABLE: CLAVE };
for (const c of CUENTAS) {
  todos[c.secreto] = 'x';
  if (c.totp) todos[c.totp] = 'x';
}
assert.deepStrictEqual(faltantes(todos), []);
assert.strictEqual(faltantes({}).length, 8);
assert.ok(faltantes({}).includes('secreto CE_E2E_TOTP_ADMIN'));
assert.ok(faltantes({ ...todos, CE_E2E_CLAVE_OBJETIVO: '' }).includes('secreto CE_E2E_CLAVE_OBJETIVO'));
assert.deepStrictEqual(CUENTAS.map(c => c.rol), ['admin', 'alcalde', 'control_interno', 'secretario', 'enlace', 'enlace']);
assert.ok(CUENTAS.every(c => c.correo.endsWith('@ficticio.test')), 'solo cuentas ficticias');
// El SQL de preparación crea exactamente esas cuentas y la misma dependencia
const sql = fs.readFileSync(path.join(RAIZ, 'tests', 'e2e', 'app-real', 'sql', 'preparar_cuentas_e2e.sql'), 'utf8');
for (const c of CUENTAS) assert.ok(sql.includes(`('${c.correo}', '${c.rol}', ${c.dependencia})`), c.correo);
assert.ok(sql.includes(`'${DEPENDENCIA_E2E}'`));
assert.doesNotMatch(sql, /\bdrop\b|\btruncate\b/i, 'el conector de Supabase rechaza esas palabras');

// 4. TOTP: vectores del RFC 6238 (SHA-1, llave «12345678901234567890»); 6 dígitos = los últimos 6 de los de 8
const llave = Buffer.from('12345678901234567890');
assert.strictEqual(codigoTotp(llave, 59_000, { digitos: 8 }), '94287082');
assert.strictEqual(codigoTotp(llave, 1_111_111_109_000, { digitos: 8 }), '07081804');
assert.strictEqual(codigoTotp(llave, 1_234_567_890_000, { digitos: 8 }), '89005924');
assert.strictEqual(codigoTotp(llave, 20_000_000_000_000, { digitos: 8 }), '65353130');
assert.strictEqual(codigoTotp(llave, 59_000), '287082');
assert.deepStrictEqual(base32aBytes('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'), llave);
assert.strictEqual(codigoTotp('gezd gnbv gy3t qojq gezd gnbv gy3t qojq', 1_111_111_109_000), '081804');
assert.throws(() => base32aBytes('NO-ES-BASE32!'), /base32/);
assert.strictEqual(segundosRestantes(59_000), 1);
assert.strictEqual(segundosRestantes(60_000), 30);

// 5. Fechas, marcas y valores ficticios
assert.strictEqual(hoyColombia(Date.UTC(2026, 11, 20, 4, 59)), '2026-12-19');
assert.strictEqual(hoyColombia(Date.UTC(2026, 11, 20, 5, 0)), '2026-12-20');
assert.strictEqual(sumarDias('2026-12-30', 3), '2027-01-02');
assert.strictEqual(marcaCorrida(Date.UTC(2026, 11, 19, 17, 5), 'run 12345678901'), 'E2E 2026-12-19 12h05 #45678901');
assert.match(radicadoE2E('2026'), /^2026EE\d{8}$/);
assert.match(radicadoE2E('2026'), /^[0-9]{4}[A-Z]{2}[0-9]{4,10}$/, 'formato de 01_schema.sql');
assert.match(celularE2E(), /^3\d{9}$/);
assert.ok(esCelularOculto('********4567', '4567'));
assert.ok(!esCelularOculto('573001234567', '4567'));
assert.ok(!esCelularOculto('********4567', '9999'));
assert.ok(!esCelularOculto(null, '4567'));
assert.strictEqual(fechaMaximaProrroga('Se solicita… Prórroga de máximo 5 días hábiles (hasta 15/01/2027)'), '2027-01-15');
assert.strictEqual(fechaMaximaProrroga('sin fecha'), null);

// 6. PDF ficticio: cabecera, final y tabla xref con desplazamientos exactos (si no, algunos lectores lo dan por dañado)
const pdf = pdfFicticio('E2E (prueba) \\ ficticia');
const txt = pdf.toString('latin1');
assert.ok(txt.startsWith('%PDF-1.4\n'));
assert.ok(txt.endsWith('%%EOF\n'));
const xref = +/startxref\n(\d+)/.exec(txt)[1];
assert.strictEqual(txt.slice(xref, xref + 4), 'xref');
const desplaz = [...txt.slice(xref).matchAll(/^(\d{10}) 00000 n $/gm)].map(m => +m[1]);
assert.strictEqual(desplaz.length, 5);
desplaz.forEach((d, i) => assert.ok(txt.startsWith(`${i + 1} 0 obj`, d), `objeto ${i + 1}`));
assert.match(sha256(pdf), /^[0-9a-f]{64}$/);
assert.ok(sha256(pdf) !== sha256(pdfFicticio('otro')));

// 7. Excel de control ficticio: columnas del formato nuevo, vigencia de prueba, todo «Cerrado» (no siembra casos)
const filas = filasExcelControl({ marca: 'E2E X' });
assert.strictEqual(filas[1][0], 'No. Orden');
assert.strictEqual(filas.length, 4);
assert.ok(filas.slice(2).every(f => f[6] === DEPENDENCIA_E2E && f[12] === 'Cerrado' && f[7].startsWith('E2E X')));
assert.ok(filas.slice(2).every(f => f[4].getUTCFullYear() === VIGENCIA_E2E));
assert.strictEqual(nombreExcelControl(), `E2E Control Vigencia ${VIGENCIA_E2E}.xlsx`);
let XLSX = null;
try {
  XLSX = createRequire(import.meta.url)('xlsx');
} catch {
  if (process.env.CI) throw new Error('Falta xlsx (npm ci) para probar el Excel ficticio.');
  console.log('  (sin node_modules: se omite la lectura del Excel ficticio con SheetJS)');
}
if (XLSX) {
  const libro = XLSX.read(excelControl(XLSX, { marca: 'E2E X' }), { cellDates: true });
  assert.deepStrictEqual(libro.SheetNames, ['CONTROL']);
  const aoa = XLSX.utils.sheet_to_json(libro.Sheets.CONTROL, { header: 1 });
  assert.strictEqual(aoa[1][6], 'Organismo');
  assert.strictEqual(aoa[2][6], DEPENDENCIA_E2E);
}

// 8. El robot y el flujo no contienen secretos ni la dirección de producción, y el flujo pide los secretos por nombre
const robot = fs.readFileSync(path.join(RAIZ, 'tests', 'e2e', 'app-real', 'robot.mjs'), 'utf8');
const flujo = fs.readFileSync(path.join(RAIZ, '.github', 'workflows', 'e2e-app-real.yml'), 'utf8');
for (const t of [robot, flujo]) {
  assert.ok(!t.includes(REF_PRODUCCION), 'sin la dirección de producción');
  assert.doesNotMatch(t, /sb_secret_|service_role/, 'sin claves secretas');
}
for (const c of CUENTAS) {
  assert.ok(flujo.includes(`${c.secreto}: \${{ secrets.${c.secreto} }}`), c.secreto);
  if (c.totp) assert.ok(flujo.includes(`${c.totp}: \${{ secrets.${c.totp} }}`), c.totp);
}
assert.ok(flujo.includes('vars.CE_PRUEBA_CLAVE_PUBLICABLE'));
assert.ok(/workflow_dispatch/.test(flujo));
assert.doesNotMatch(flujo, /\n\s+(push|pull_request):/, 'nunca en envíos ni en solicitudes de cambios');

console.log(`e2e-app-real: ${n} comprobaciones OK`);
