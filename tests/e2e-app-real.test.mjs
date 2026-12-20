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

// 9. Validación del PR #235: cada guarda que antes podía quitarse sin que la prueba lo notara (22 mutaciones, 17 sin
//    detectar) ahora se comprueba.
const leer = r => fs.readFileSync(path.join(RAIZ, r), 'utf8');
const sinComentarios = t => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
// 9a. El flujo: solo a mano y programado; permisos de solo lectura; revisa secretos, base y la 3.0 construida
const lineasOn = (() => {
  const L = flujo.split('\n');
  const i = L.findIndex(l => /^on\s*:/.test(l));
  assert.ok(i >= 0 && L.filter(l => /^on\s*:/.test(l)).length === 1, 'un solo bloque on:');
  assert.ok(/^on:\s*$/.test(L[i]), 'on: en forma de bloque (sin lista en la misma línea)');
  const claves = [];
  for (let k = i + 1; k < L.length && (/^\s/.test(L[k]) || L[k] === ''); k++) {
    const m = /^ {2}([A-Za-z_]+)\s*:/.exec(L[k]);
    if (m) claves.push(m[1]);
  }
  return claves;
})();
assert.deepStrictEqual(lineasOn.sort(), ['schedule', 'workflow_dispatch'], 'disparadores: solo workflow_dispatch y schedule');
assert.doesNotMatch(flujo, /^\s*(pull_request_target|pull_request|push|workflow_run|repository_dispatch|issue_comment)\s*:/m);
assert.match(flujo, /^permissions:\n {2}contents: read\n/m, 'permisos mínimos');
assert.doesNotMatch(flujo, /:\s*write\b|write-all/, 'ningún permiso de escritura');
assert.ok(flujo.includes(`CE_PRUEBA_URL: ${SUPABASE_PRUEBA}\n`), 'la base del flujo es control-entes-prueba');
assert.match(flujo, /if: \$\{\{ !inputs\.solo_preparar \}\}\n(?: {8}.*\n)*? {8}run: node tests\/e2e\/app-real\/revisar-entorno\.mjs\n/, 'parada temprana si faltan secretos');
assert.ok(flujo.includes('run: node tests/e2e/app-real/revisar-entorno.mjs --sin-secretos\n'), 'revisión de base y clave');
assert.ok(flujo.includes('node ../tests/e2e/app-real/revisar-entorno.mjs --salida ../build/e2e-app\n'), 'la 3.0 construida no trae producción');
assert.match(flujo, /if: \$\{\{ !inputs\.solo_preparar \}\}\n(?: {8}.*\n)*? {8}run: node tests\/e2e\/app-real\/robot\.mjs/, 'el robot no corre en «solo preparar»');
assert.ok(flujo.indexOf('revisar-entorno.mjs\n') < flujo.indexOf('npm ci'), 'los secretos se revisan antes de instalar nada (no gasta minutos)');
// 9b. El robot y la prueba de humo revisan la configuración ANTES de abrir el navegador; nunca imprimen secretos
const robotSC = sinComentarios(robot);
const iLaunch = robotSC.indexOf('chromium.launch(');
assert.ok(iLaunch > 0);
assert.ok(robotSC.indexOf('cfg = revisarConfiguracion(env);') > 0 && robotSC.indexOf('cfg = revisarConfiguracion(env);') < iLaunch, 'robot: guarda antes del navegador');
assert.match(robotSC.slice(0, iLaunch), /const falta = faltantes\(env\);\nif \(falta\.length\) \{[\s\S]*?process\.exit\(2\);/, 'robot: se detiene si faltan secretos');
const humo = sinComentarios(leer('tests/e2e/app-real/humo.mjs'));
assert.ok(humo.indexOf('revisarConfiguracion(process.env)') > 0 && humo.indexOf('revisarConfiguracion(process.env)') < humo.indexOf('chromium.launch('));
const inscribir = sinComentarios(leer('tests/e2e/app-real/inscribir-totp.mjs'));
for (const [nombre, t] of [['robot', robotSC], ['humo', humo], ['inscribir-totp', inscribir], ['humo-demo', sinComentarios(leer('tests/e2e/app-real/humo-demo.mjs'))]]) {
  const salidas = t.match(/\b(console\.(log|error|warn)|log)\((?:[^()]|\([^()]*\))*\)/g) || [];
  for (const s of salidas)
    assert.doesNotMatch(s, /env\[|process\.env\.CE_E2E_(CLAVE|TOTP)|\$\{(secreto|clave|s\.access_token|t)\}|access_token|codigoTotp/, `${nombre} imprime un secreto: ${s.slice(0, 80)}`);
}
assert.ok(inscribir.includes('if (!fueraDeLaCarpeta(RAIZ, salida)) throw new FallaGuarda'), 'inscribir-totp exige escribir fuera del repositorio');
assert.ok(inscribir.includes("fs.writeFileSync(salida, secreto + '\\n', { mode: 0o600 });"), 'el secreto solo va al archivo de salida');
assert.strictEqual((inscribir.match(/writeFileSync/g) || []).length, 1);
// fueraDeLaCarpeta: «..x» está DENTRO (antes se aceptaba), «../x» y otra unidad están fuera
{
  const { fueraDeLaCarpeta } = await import('./e2e/app-real/comun.mjs');
  const R = path.resolve('/repo/control-entes');
  assert.strictEqual(fueraDeLaCarpeta(R, path.join(R, '..secreto.txt')), false);
  assert.strictEqual(fueraDeLaCarpeta(R, path.join(R, 'tests', 'x.txt')), false);
  assert.strictEqual(fueraDeLaCarpeta(R, R), false);
  assert.strictEqual(fueraDeLaCarpeta(R, path.join(R, '..', 'fuera.txt')), true);
  assert.strictEqual(fueraDeLaCarpeta(R, path.resolve('/otra/secreto.txt')), true);
  assert.strictEqual(fueraDeLaCarpeta('C:\\repo', 'D:\\secreto.txt', path.win32), true);
  assert.strictEqual(fueraDeLaCarpeta('C:\\repo', 'C:\\repo\\..x', path.win32), false);
}
// 9c. Lo que el robot borra o cambia: solo planes con la marca E2E (por su función) y nunca la auditoría
assert.ok(robotSC.includes("'/rest/v1/pm_planes?ejercicio=like.E2E*&select=id,ejercicio'"), 'solo planes «E2E…»');
assert.doesNotMatch(robotSC, /'DELETE'/, 'el robot no borra filas directamente');
const usosAuditoria = [...robotSC.matchAll(/api\([^,]+,\s*'(\w+)',\s*`?'?\/rest\/v1\/audit_log/g)].map(m => m[1]);
assert.ok(usosAuditoria.length >= 1 && usosAuditoria.length === (robotSC.match(/audit_log/g) || []).length, 'toda mención de audit_log es una llamada a la API');
assert.ok(usosAuditoria.every(m => m === 'GET'), 'la auditoría solo se lee');
assert.ok(robotSC.includes("comprobar(JSON.stringify(aud[0]).includes('*' + cel.slice(-4))"), 'la fila de auditoría es la de este cambio');
assert.match(robotSC, /async function limpieza\(\)[\s\S]*?for \(const clave of Object\.keys\(ctx\.paginas\)\)[\s\S]*?await salirApi\(await token\(clave\)\);/, 'la limpieza cierra las sesiones');
// Script 60: el plan ficticio se borra con motivo (pm_eliminar_con_motivo) y, si la base no tiene el 60, con pm_eliminar_plan
assert.strictEqual((robotSC.match(/pm_eliminar_con_motivo/g) || []).length, 1, 'pm_eliminar_con_motivo: una sola llamada, en eliminarPlanFicticio');
assert.strictEqual((robotSC.match(/pm_eliminar_plan/g) || []).length, 1, 'pm_eliminar_plan: solo como respaldo sin el 60');
assert.match(robotSC, /if \(r\.status !== 404\) return r;/, 'el respaldo solo se usa si la función del 60 no existe');
assert.strictEqual((robotSC.match(/eliminarPlanFicticio\(/g) || []).length, 3, 'eliminarPlanFicticio: restos E2E y el plan de esta corrida');
assert.ok(robotSC.includes("eliminarPlanFicticio(await token('ci'), ctx.datos.plan.id)"));
// 9d. El cifrado del Directorio es obligatorio (telefono_de usaría la columna en claro si el cifrado faltara)
assert.ok(robotSC.includes("select=telefono_cifrado,telefono_huella`);"), 'la lectura del cifrado no admite error');
assert.ok(robotSC.includes("comprobar(/^\\\\x[0-9a-f]{20,}$/i.test(cifrado)"), 'telefono_cifrado con valor');
// 9e. SQL de preparación: transacción, guardas antes de cambiar, y solo las filas de las cuentas e2e
const sqlSC = sql.replace(/--.*$/gm, '');
const iBegin = sqlSC.indexOf('begin;');
const iCommit = sqlSC.indexOf('commit;');
const iGuarda500 = sqlSC.indexOf('if (select count(*) from public.historico_requerimientos) > 500 then');
const iGuardaCuentas = sqlSC.search(/'e2e\.objetivo@ficticio\.test'\)\) <> 6 then\s+raise exception/);
const cambios = [...sqlSC.matchAll(/\b(insert into|update|delete from)\s+([\w.]+)/gi)].map(m => [m[1].toLowerCase(), m[2], m.index]);
assert.ok(iBegin >= 0 && iBegin < iGuarda500 && iGuarda500 < iGuardaCuentas, 'guardas dentro de la transacción');
assert.match(sqlSC.slice(iGuarda500, iGuardaCuentas), /raise exception/);
assert.deepStrictEqual(cambios.map(c => c.slice(0, 2)), [['insert into', 'public.dependencias'], ['update', 'public.profiles'], ['update', 'auth.users']]);
assert.ok(cambios.every(c => c[2] > iGuardaCuentas && c[2] < iCommit), 'los cambios van después de las guardas y antes del commit');
assert.ok(sqlSC.includes("join plan on plan.correo = u.email\n where p.id = u.id;"), 'perfiles: solo las 6 cuentas');
assert.ok(sqlSC.includes("   set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{\"ce_cuenta_segura\": true}'::jsonb\n where email = 'e2e.objetivo@ficticio.test';"), 'marca segura: solo e2e.objetivo');
assert.doesNotMatch(sqlSC, /\b(delete|truncate|drop|alter|grant|revoke)\b/i);

// 10. El SQL de preparación en PostgreSQL real (PGlite, con CE_PGLITE): aborta en una base con histórico grande o sin las
//     6 cuentas sin cambiar nada; en la base de prueba cambia solo las 6 cuentas e2e.
const { abrirPglite } = await import('./ayuda-pglite.mjs');
const db = await abrirPglite('e2e-app-real §10 (SQL de preparación)');
if (db) {
  await db.exec(`
    alter table auth.users add column raw_app_meta_data jsonb;
    create table public.dependencias (id bigint generated always as identity primary key, nombre text not null unique, activo boolean not null default true);
    create table public.profiles (id uuid primary key references auth.users(id), email text, rol text not null default 'enlace', dependencia_id bigint references public.dependencias(id), activo boolean not null default false);
    create table public.historico_requerimientos (id bigint generated always as identity primary key);
    insert into public.dependencias (nombre) values ('Secretaría de Salud');
    insert into auth.users (email, raw_app_meta_data) values ('ajena@cali.gov.co', '{"provider": "email"}');
    insert into public.profiles (id, email, rol, dependencia_id, activo) select id, email, 'secretario', 1, true from auth.users;
  `);
  const foto = async () =>
    JSON.stringify((await db.query(`select u.email, u.raw_app_meta_data, p.rol, p.dependencia_id, p.activo,
      (select count(*) from public.dependencias) as deps from auth.users u join public.profiles p on p.id = u.id order by u.email`)).rows);
  const correr = async () => {
    try {
      await db.exec(sql);
      return null;
    } catch (e) {
      await db.exec('rollback').catch(() => {});
      return e.message;
    }
  };
  // (a) Sin las cuentas e2e: se detiene y no cambia nada
  let antes = await foto();
  assert.match(await correr(), /Faltan cuentas/);
  assert.strictEqual(await foto(), antes);
  // (b) Con las 6 cuentas pero con un histórico como el de producción (3651 filas): se detiene y no cambia nada
  for (const c of CUENTAS) await db.query('insert into auth.users (email) values ($1)', [c.correo]);
  await db.exec(`insert into public.profiles (id, email) select id, email from auth.users where email like 'e2e.%'`);
  await db.exec('insert into public.historico_requerimientos default values; ' + 'insert into public.historico_requerimientos select from generate_series(1, 3650);');
  antes = await foto();
  assert.match(await correr(), /PRODUCCIÓN/);
  assert.strictEqual(await foto(), antes);
  // (c) Base de prueba (histórico chico): cada cuenta con su rol, dependencia y activa; la ajena intacta
  await db.exec('delete from public.historico_requerimientos where id > 2');
  const ajenaAntes = (await db.query(`select * from public.profiles where email = 'ajena@cali.gov.co'`)).rows;
  assert.strictEqual(await correr(), null);
  assert.strictEqual(await correr(), null, 'repetible');
  const r = (await db.query(`select u.email, p.rol, d.nombre, p.activo, coalesce((u.raw_app_meta_data->>'ce_cuenta_segura')::boolean, false) as segura
    from auth.users u join public.profiles p on p.id = u.id left join public.dependencias d on d.id = p.dependencia_id where u.email like 'e2e.%' order by u.email`)).rows;
  assert.strictEqual(r.length, 6);
  for (const c of CUENTAS) {
    const f = r.find(x => x.email === c.correo);
    assert.ok(f.rol === c.rol && f.activo === true && (f.nombre === DEPENDENCIA_E2E) === c.dependencia && (f.nombre === null) === !c.dependencia, c.correo);
    assert.strictEqual(f.segura, c.clave === 'objetivo', `marca segura solo en e2e.objetivo (${c.correo})`);
  }
  assert.deepStrictEqual((await db.query(`select * from public.profiles where email = 'ajena@cali.gov.co'`)).rows, ajenaAntes);
  assert.deepStrictEqual((await db.query(`select raw_app_meta_data from auth.users where email = 'ajena@cali.gov.co'`)).rows[0].raw_app_meta_data, { provider: 'email' });
  assert.strictEqual(Number((await db.query(`select count(*) from public.dependencias`)).rows[0].count), 2);
  await db.close();
}

console.log(`e2e-app-real: ${n} comprobaciones OK`);
