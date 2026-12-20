/* Prueba de humo del flujo e2e-app-real.yml (sin cuentas ni datos): la 3.0 servida en 127.0.0.1 abre la pantalla de
   ingreso sin errores de JavaScript y LibreOffice (sin pantalla) abre la plantilla oficial del PM_01 del repositorio.
   Sirve para depurar la preparación del runner sin tocar la base. Variables: CE_E2E_APP_URL, CE_PLAYWRIGHT, CE_E2E_SALIDA. */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { revisarConfiguracion } from './comun.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(AQUI, '..', '..', '..');
const cfg = revisarConfiguracion(process.env);
const SALIDA = path.resolve(process.env.CE_E2E_SALIDA || path.join(RAIZ, 'build', 'e2e-resultados'));
fs.mkdirSync(SALIDA, { recursive: true });
const { chromium } = createRequire(path.join(process.env.CE_PLAYWRIGHT || RAIZ, 'noop.js'))('playwright');
const fallas = [];

// 1. Pantalla de ingreso de la 3.0 conectada a control-entes-prueba
const nav = await chromium.launch();
try {
  const page = await nav.newPage({ viewport: { width: 1366, height: 900 }, serviceWorkers: 'block' });
  const errores = [];
  page.on('pageerror', e => errores.push(String(e.message || e).slice(0, 300)));
  const pedidas = new Set();
  page.on('request', r => pedidas.add(new URL(r.url()).host));
  await page.goto(cfg.app, { waitUntil: 'domcontentloaded' });
  await page.locator('#correo').waitFor({ timeout: 30000 });
  await page.locator('#clave').waitFor();
  await page.getByRole('button', { name: 'Ingresar' }).waitFor();
  await page.waitForTimeout(2000);
  await page.screenshot({ path: path.join(SALIDA, 'humo-ingreso.png') });
  if (errores.length) fallas.push('errores de JavaScript: ' + errores.join(' | '));
  const ajenos = [...pedidas].filter(h => h !== '127.0.0.1:5190' && !h.endsWith('.supabase.co'));
  console.log(`Pantalla de ingreso OK · servidores contactados: ${[...pedidas].join(', ')}`);
  if ([...pedidas].some(h => h.endsWith('.supabase.co') && !h.startsWith('znyodmfsuqegjhaknggt.')))
    fallas.push('la app contactó otro proyecto de Supabase');
  if (ajenos.length) console.log(`  (otros servidores: ${ajenos.join(', ')})`);
} catch (e) {
  fallas.push('la pantalla de ingreso no cargó: ' + String(e.message || e).split('\n')[0]);
} finally {
  await nav.close();
}

// 2. LibreOffice abre la plantilla oficial del PM_01 (la misma base que usa la exportación)
const plantilla = path.join(RAIZ, 'frontend', 'plantillas', 'FORMATO_202001_PM_CGSC_base.xlsx');
const py = spawnSync('python3', ['-I', path.join(AQUI, 'revisar_xlsx.py'), plantilla], { encoding: 'utf8' });
console.log('Estructura de la plantilla: ' + (py.stdout || py.stderr).trim().split('\n').pop());
if (py.status !== 0)
  fallas.push(
    'la plantilla PM_01 tiene problemas de estructura: ' + (py.stdout + py.stderr).trim().slice(0, 400)
  );
const dir = path.join(SALIDA, 'humo-csv');
fs.mkdirSync(dir, { recursive: true });
const lo = spawnSync(
  'soffice',
  ['--headless', '--norestore', '--convert-to', 'csv', '--outdir', dir, plantilla],
  { encoding: 'utf8', timeout: 180000 }
);
const csv = path.join(dir, 'FORMATO_202001_PM_CGSC_base.csv');
if (lo.status !== 0 || !fs.existsSync(csv))
  fallas.push('LibreOffice no abrió la plantilla: ' + (lo.stdout + lo.stderr).trim().slice(0, 400));
else
  console.log(
    `LibreOffice abrió la plantilla PM_01 (CSV de ${fs.readFileSync(csv, 'utf8').split('\n').length} líneas).`
  );

if (fallas.length) {
  console.error('FALLA la prueba de humo:\n- ' + fallas.join('\n- '));
  process.exit(1);
}
console.log('Prueba de humo OK.');
