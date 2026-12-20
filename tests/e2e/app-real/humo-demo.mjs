/* Humo con la 3.0 de DEMOSTRACIÓN (datos ficticios que viven solo en el navegador; no usa Supabase): misma interfaz que
   la app real, sin cuentas ni secretos. Comprueba con el navegador lo que el robot necesita de la pantalla:
     - ingreso del Super administrador de la demo (admin.demo@cali.gov.co, contraseña «demo», código 123456);
     - el Excel ficticio del robot pasa por el LECTOR REAL de la app (vigencia 2019, 2 registros) — sin cargarlo;
     - «Otras cuentas» tiene el selector «Activo <correo>» y su «Guardar»;
     - un PM_01 exportado de verdad por la app (plan de la demo) tiene estructura correcta y LibreOffice lo abre.
   Variables: CE_E2E_DEMO_URL (http://127.0.0.1:<puerto>/), CE_PLAYWRIGHT, CE_E2E_SALIDA. */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { VIGENCIA_E2E, excelControl, nombreExcelControl } from './comun.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(AQUI, '..', '..', '..');
const URL_DEMO = (process.env.CE_E2E_DEMO_URL || 'http://127.0.0.1:5191/').trim();
if (!/^http:\/\/127\.0\.0\.1:\d{2,5}\/$/.test(URL_DEMO)) {
  console.error('La demo debe servirse en http://127.0.0.1:<puerto>/');
  process.exit(1);
}
const SALIDA = path.resolve(process.env.CE_E2E_SALIDA || path.join(RAIZ, 'build', 'e2e-resultados'), 'demo');
fs.mkdirSync(SALIDA, { recursive: true });
const { chromium } = createRequire(path.join(process.env.CE_PLAYWRIGHT || RAIZ, 'noop.js'))('playwright');
const XLSX = createRequire(path.join(RAIZ, 'frontend', 'package.json'))('xlsx');
const hechos = [];
const fallas = [];
const errores = [];

async function paso(nombre, fn, page) {
  try {
    hechos.push(`${nombre}: ${await fn()}`);
  } catch (e) {
    fallas.push(
      `${nombre}: ${String(e.message || e)
        .split('\n')[0]
        .slice(0, 400)}`
    );
    await page
      .screenshot({ path: path.join(SALIDA, `falla-${nombre.replace(/\W+/g, '-')}.png`), fullPage: true })
      .catch(() => {});
  }
}
const ir = async (page, texto) => {
  await page
    .getByRole('navigation', { name: 'Menú principal' })
    .getByRole('link', { name: texto, exact: true })
    .click();
  await page.waitForTimeout(500);
};

const nav = await chromium.launch();
const ctx = await nav.newContext({
  viewport: { width: 1366, height: 900 },
  acceptDownloads: true,
  serviceWorkers: 'block',
  timezoneId: 'America/Bogota'
});
const page = await ctx.newPage();
page.on('pageerror', e => errores.push(String(e.message || e).slice(0, 300)));
page.on('dialog', d => d.accept());
await page.addInitScript(() => sessionStorage.setItem('ce_mfa_aviso', '1'));
try {
  await paso(
    'ingreso',
    async () => {
      await page.goto(URL_DEMO, { waitUntil: 'domcontentloaded' });
      await page.locator('#correo').fill('admin.demo@cali.gov.co');
      await page.locator('#clave').fill('demo');
      await page.getByRole('button', { name: 'Ingresar' }).click();
      await page.locator('#codigo').fill('123456');
      await page.getByRole('button', { name: 'Ingresar' }).click();
      await page.getByRole('navigation', { name: 'Menú principal' }).waitFor({ timeout: 30000 });
      return 'Super administrador de la demo en el menú principal';
    },
    page
  );

  await paso(
    'excel',
    async () => {
      await ir(page, 'Configuración');
      await page.getByRole('button', { name: /Cargar Excel de control/ }).click();
      const v = page.getByRole('dialog', { name: 'Cargar Excel de control' });
      await v.getByLabel('Excel de control').setInputFiles({
        name: nombreExcelControl(),
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        buffer: excelControl(XLSX, { marca: 'E2E humo' })
      });
      await v.getByText(`Vigencia ${VIGENCIA_E2E}`, { exact: true }).first().waitFor({ timeout: 30000 });
      await v.getByText('2 registros leídos').waitFor();
      const boton = v.getByRole('button', { name: new RegExp(`Cargar vigencia ${VIGENCIA_E2E}`) });
      if (!(await boton.isEnabled()))
        throw new Error(
          'El botón «Cargar vigencia» está deshabilitado: ' +
            (await v.innerText()).replace(/\s+/g, ' ').slice(0, 300)
        );
      await v.getByRole('button', { name: 'Cancelar' }).click();
      return `el lector real leyó la vigencia ${VIGENCIA_E2E} con 2 registros y deja cargarla (no se cargó)`;
    },
    page
  );

  await paso(
    'cuentas',
    async () => {
      await ir(page, 'Cuentas y roles');
      const tabla = page.getByRole('table', { name: 'Otras cuentas' });
      await tabla.waitFor({ timeout: 30000 });
      const fila = tabla.locator('tr').filter({ hasText: 'despacho.demo@cali.gov.co' });
      await fila.getByLabel('Activo despacho.demo@cali.gov.co').waitFor();
      await fila.getByRole('button', { name: 'Guardar' }).waitFor();
      return '«Otras cuentas» con «Activo <correo>» y «Guardar» por fila';
    },
    page
  );

  await paso(
    'pm01',
    async () => {
      await ir(page, 'Planes de mejoramiento');
      await page
        .getByRole('button', { name: /^Abrir Auditoría de cumplimiento a la contratación/ })
        .first()
        .click();
      await page
        .getByRole('button', { name: /Exportar formato/ })
        .first()
        .click();
      const v = page.getByRole('dialog');
      await v.getByText('Exportar en el formato de la contraloría').waitFor();
      const [descarga] = await Promise.all([
        page.waitForEvent('download', { timeout: 60000 }),
        v.getByRole('button', { name: /Descargar Excel/ }).click()
      ]);
      const nombre = descarga.suggestedFilename();
      if (!/^FORMATO_202001_PM_CGSC_\d{6}_.*\.xlsx$/.test(nombre))
        throw new Error('Nombre inesperado: ' + nombre);
      const archivo = path.join(SALIDA, nombre);
      await descarga.saveAs(archivo);
      const py = spawnSync('python3', ['-I', path.join(AQUI, 'revisar_xlsx.py'), archivo], {
        encoding: 'utf8'
      });
      if (py.status !== 0) throw new Error('Estructura: ' + (py.stdout + py.stderr).trim().slice(0, 400));
      const dir = path.join(SALIDA, 'csv');
      fs.mkdirSync(dir, { recursive: true });
      const lo = spawnSync(
        'soffice',
        ['--headless', '--norestore', '--convert-to', 'csv', '--outdir', dir, archivo],
        { encoding: 'utf8', timeout: 180000 }
      );
      const csv = path.join(dir, nombre.replace(/\.xlsx$/, '.csv'));
      if (lo.status !== 0 || !fs.existsSync(csv))
        throw new Error('LibreOffice no lo abrió: ' + (lo.stdout + lo.stderr).trim().slice(0, 400));
      const texto = fs.readFileSync(csv, 'utf8');
      if (!/contrataci/i.test(texto)) throw new Error('El CSV de LibreOffice no trae los datos del plan.');
      return `${nombre}: estructura OK y LibreOffice lo abrió (${texto.split('\n').length} líneas)`;
    },
    page
  );
} finally {
  await nav.close();
}
if (errores.length) fallas.push('errores de JavaScript: ' + [...new Set(errores)].join(' | '));
for (const h of hechos) console.log('OK  ' + h);
for (const f of fallas) console.log('FALLA  ' + f);
process.exit(fallas.length ? 1 : 0);
