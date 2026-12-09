// Arma la «App de prueba - todos los roles» en un solo archivo HTML (para la entrega a DATIC, 9-dic-2026):
//   la 3.0 en variante DEMO (datos ficticios en memoria, sin red ni Supabase), construida con Vite, todo en línea y sin PWA.
// A diferencia de la demostración con voz (rama feat/demo-datic-construccion, docs/datic/demo/fuente/armar.mjs), aquí NO se
// inyecta guion ni motor: es la app tal cual, para que una persona entre con cada usuario de prueba y la use.
// No cambia ningún archivo de la aplicación: la configuración de Vite va aquí, aparte de frontend/vite.config.ts.
//
// Uso (desde cualquier carpeta):
//   node docs/datic/demo/app-prueba/armar-app-prueba.mjs [carpeta-de-salida ...]
// Sin carpetas, escribe en la carpeta temporal del sistema (ce-app-prueba-salida). El HTML construido NO se sube al
// repositorio (pesa ~9 MB y es derivado). Requiere frontend/node_modules (npm ci en frontend/, o un enlace a una copia
// con el mismo package-lock.json).
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';

const AQUI = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(AQUI, '../../../..');
const FRONT = join(REPO, 'frontend');
const NOMBRE = 'App de prueba - todos los roles.html';
const SALIDA_TMP = join(tmpdir(), 'ce-app-prueba-build');
const SALIDAS = process.argv.slice(2).length ? process.argv.slice(2).map(d => resolve(d)) : [join(tmpdir(), 'ce-app-prueba-salida')];

// Ajustes SOLO de datos de ejemplo, en memoria (los mismos de la demostración para DATIC, revisión del 8-dic-2026):
// no se toca ningún archivo de la app ni su comportamiento. Cada ajuste debe aplicarse al menos una vez o el armado falla.
const AJUSTES = [
  // Celulares de la semilla del directorio (serie 57300100NNNN): no se sabe si están asignados → uno evidentemente ficticio
  { archivo: 'src/datos/demo/directorio-semilla.ts', buscar: /'57300100\d{4}'/g, poner: "'573000000000'" },
  // Buzones de ejemplo que podrían existir → cuentas de prueba (*.demo@cali.gov.co, decisión H12 de Erika)
  { archivo: 'src/features/configuracion/PantallaConfiguracion.tsx', buscar: 'placeholder="disciplinario@cali.gov.co"', poner: 'placeholder="disciplinario.demo@cali.gov.co"' },
  { archivo: 'src/features/configuracion/PantallaConfiguracion.tsx', buscar: 'placeholder="control.interno@cali.gov.co"', poner: 'placeholder="control.interno.demo@cali.gov.co"' },
  { archivo: 'src/datos/demo/planes-semilla.ts', buscar: "'control.interno@cali.gov.co'", poner: "'control.interno.demo@cali.gov.co'" }
];
const aplicados = AJUSTES.map(() => 0);
const ajustesDatos = {
  name: 'ajustes-datos-app-prueba',
  enforce: 'pre',
  transform(codigo, id) {
    const ruta = id.split('?')[0].split(String.fromCharCode(92)).join('/');
    let salida = codigo;
    let cambio = false;
    AJUSTES.forEach((a, k) => {
      if (!ruta.endsWith(a.archivo)) return;
      const n = typeof a.buscar === 'string' ? salida.split(a.buscar).length - 1 : (salida.match(a.buscar) || []).length;
      if (!n) return;
      salida = typeof a.buscar === 'string' ? salida.split(a.buscar).join(a.poner) : salida.replace(a.buscar, a.poner);
      aplicados[k] += n;
      cambio = true;
    });
    return cambio ? { code: salida, map: null } : null;
  }
};

async function construir() {
  if (!existsSync(join(FRONT, 'node_modules', 'vite'))) throw new Error('Falta frontend/node_modules (vite). Ver el encabezado.');
  const req = createRequire(join(FRONT, 'package.json'));
  const { build } = await import(pathToFileURL(req.resolve('vite')).href);
  const react = (await import(pathToFileURL(req.resolve('@vitejs/plugin-react')).href)).default;
  const paquete = JSON.parse(readFileSync(join(FRONT, 'package.json'), 'utf8'));
  // Variante demo: es la de por defecto (frontend/src/main.tsx:21); se fija igual para que nada externo la cambie
  process.env.VITE_VARIANTE = 'demo';
  for (const k of ['VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY', 'VITE_BACKEND_URL']) delete process.env[k];
  const construido = new Date(Date.now() - 5 * 3600_000).toISOString().slice(0, 10);
  await build({
    root: FRONT,
    configFile: false,
    mode: 'production',
    base: './',
    logLevel: 'warn',
    define: { __CE_VERSION__: JSON.stringify(paquete.version), __CE_CONSTRUIDO__: JSON.stringify(construido) },
    assetsInclude: ['**/*.xlsx', '**/*.docx'],
    plugins: [ajustesDatos, react()],
    build: {
      outDir: SALIDA_TMP,
      emptyOutDir: true,
      sourcemap: false,
      cssCodeSplit: false,
      modulePreload: false,
      assetsInlineLimit: () => true, // fuentes, íconos, escudo y plantillas quedan dentro del HTML
      chunkSizeWarningLimit: 100000,
      rollupOptions: { output: { inlineDynamicImports: true } }
    }
  });
  AJUSTES.forEach((x, k) => {
    if (!aplicados[k]) throw new Error('Ajuste sin aplicar: ' + x.archivo + ' · ' + x.buscar);
    console.log('Ajuste de datos de ejemplo: ' + x.archivo + ' · ' + aplicados[k] + ' reemplazo(s)');
  });
}

function incrustar() {
  let html = readFileSync(join(SALIDA_TMP, 'index.html'), 'utf8');
  const assets = join(SALIDA_TMP, 'assets');
  const archivos = existsSync(assets) ? readdirSync(assets) : [];
  const js = archivos.filter(f => f.endsWith('.js'));
  const css = archivos.filter(f => f.endsWith('.css'));
  if (js.length !== 1) throw new Error('Se esperaba 1 archivo JS y hay ' + js.length + ': ' + js.join(', '));
  if (css.length > 1) throw new Error('Se esperaba 1 archivo CSS y hay ' + css.length);
  const otros = archivos.filter(f => !f.endsWith('.js') && !f.endsWith('.css'));
  if (otros.length) throw new Error('Quedaron archivos sin incrustar: ' + otros.join(', '));
  // «</script» dentro del código cerraría la etiqueta: se escapa (válido en cadenas y expresiones regulares)
  const codigo = readFileSync(join(assets, js[0]), 'utf8').replace(/<\/script/gi, '<\\/script');
  html = html.replace(/<script type="module" crossorigin src="[^"]+"><\/script>/, () => '<script type="module">' + codigo + '</script>');
  if (!html.includes('<script type="module">')) throw new Error('No se pudo incrustar el JS de la app');
  if (css.length) {
    const estilos = readFileSync(join(assets, css[0]), 'utf8').replace(/<\/style/gi, '<\\/style');
    const antes = html.length;
    html = html.replace(/<link rel="stylesheet" crossorigin href="[^"]+">/, () => '<style>' + estilos + '</style>');
    if (html.length === antes) throw new Error('No se pudo incrustar el CSS de la app');
  }
  // Ícono de la pestaña (public/icons no pasa por Vite)
  const icono = 'data:image/png;base64,' + readFileSync(join(FRONT, 'public', 'icons', 'icon-192.png')).toString('base64');
  html = html.split('href="icons/icon-192.png"').join('href="' + icono + '"');
  if (/(src|href)="\.?\/?assets\//.test(html)) throw new Error('Quedó una referencia a assets/ sin incrustar');
  // Título de la pestaña (después de </title> no se inserta nada: el JS de SheetJS contiene el texto «</head>»)
  const titulo = '<title>Control de Entes 3.0</title>';
  if (!html.includes(titulo)) throw new Error('No se encontró el <title>');
  html = html.replace(titulo, () => '<title>Control de Entes 3.0 · App de prueba (datos ficticios)</title>');
  return html;
}

const t0 = Date.now();
console.log('Construyendo la 3.0 (variante demo) desde ' + FRONT + ' …');
await construir();
const bytes = Buffer.from(incrustar(), 'utf8');
for (const d of SALIDAS) {
  mkdirSync(d, { recursive: true });
  writeFileSync(join(d, NOMBRE), bytes);
  console.log('Escrito: ' + join(d, NOMBRE) + ' · ' + bytes.length + ' bytes');
}
console.log('SHA-256: ' + createHash('sha256').update(bytes).digest('hex'));
console.log('Listo en ' + Math.round((Date.now() - t0) / 1000) + ' s.');
