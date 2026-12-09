// Arma la demostración para DATIC en un solo archivo HTML:
//   1) construye la 3.0 en variante DEMO (datos ficticios, sin red ni Supabase) con Vite, todo en línea y sin PWA;
//   2) inyecta estilos (extra.css + datic.css + movil.css), capas (capas.html), guion (guion-datic.js) y motor (motor.js);
//   3) escribe Demo_DATIC_Control_de_Entes_3.0.html FUERA del repositorio (presentaciones/ y Escritorio).
// No cambia ningún archivo de la aplicación: la configuración de Vite va aquí, aparte de frontend/vite.config.ts.
//
// Uso (desde la raíz del repositorio o desde cualquier carpeta):
//   node docs/datic/demo/fuente/armar.mjs            construye y escribe en las dos salidas
//   node docs/datic/demo/fuente/armar.mjs --solo-inyectar   reutiliza la construcción anterior (carpeta temporal)
// Requiere frontend/node_modules (npm ci en frontend/, o un enlace a una copia con el mismo package-lock.json).
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { homedir, tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';

const AQUI = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(AQUI, '../../../..');
// CE_DEMO_FRONT: carpeta frontend/ de otro worktree (p. ej. la rama del script 43). Sin ella, la de este repositorio.
const FRONT = process.env.CE_DEMO_FRONT ? resolve(process.env.CE_DEMO_FRONT) : join(REPO, 'frontend');
// Ajustes SOLO del armado de la demo (revisión DATIC, 8-dic-2026): no se toca ningún archivo de la app; Vite los aplica en
// memoria al construir. Cada ajuste debe aplicarse al menos una vez o el armado falla.
const AJUSTES_DEMO = [
  // Celulares de la semilla del directorio (serie 57300100NNNN): no se sabe si están asignados → uno evidentemente ficticio
  { archivo: 'src/datos/demo/directorio-semilla.ts', buscar: /'57300100\d{4}'/g, poner: "'573000000000'" },
  // Buzones de ejemplo que podrían existir → cuentas de la demo (*.demo@cali.gov.co, decisión H12 de Erika)
  { archivo: 'src/features/configuracion/PantallaConfiguracion.tsx', buscar: 'placeholder="disciplinario@cali.gov.co"', poner: 'placeholder="disciplinario.demo@cali.gov.co"' },
  { archivo: 'src/features/configuracion/PantallaConfiguracion.tsx', buscar: 'placeholder="control.interno@cali.gov.co"', poner: 'placeholder="control.interno.demo@cali.gov.co"' },
  { archivo: 'src/datos/demo/planes-semilla.ts', buscar: "'control.interno@cali.gov.co'", poner: "'control.interno.demo@cali.gov.co'" }
];
const aplicados = AJUSTES_DEMO.map(() => 0);
const ajustesDemo = {
  name: 'ajustes-demo-datic',
  enforce: 'pre',
  transform(codigo, id) {
    const ruta = id.split('?')[0].split(String.fromCharCode(92)).join('/');
    let salida = codigo, cambio = false;
    AJUSTES_DEMO.forEach((a, k) => {
      if (!ruta.endsWith(a.archivo)) return;
      const n = typeof a.buscar === 'string' ? salida.split(a.buscar).length - 1 : (salida.match(a.buscar) || []).length;
      if (!n) return;
      salida = typeof a.buscar === 'string' ? salida.split(a.buscar).join(a.poner) : salida.replace(a.buscar, a.poner);
      aplicados[k] += n; cambio = true;
    });
    return cambio ? { code: salida, map: null } : null;
  }
};
const SALIDA_TMP = join(tmpdir(), 'ce-demo-datic-build');
const NOMBRE = 'Demo_DATIC_Control_de_Entes_3.0.html';
// Salidas fuera del repositorio (el HTML construido NO se sube: pesa ~10 MB y es derivado).
// presentaciones/ es hermana de la carpeta control-entes (se busca hacia arriba: sirve también desde pruebas-ramas/).
let arriba = REPO;
while (!existsSync(join(arriba, 'presentaciones')) && dirname(arriba) !== arriba) arriba = dirname(arriba);
const PRESENTACIONES = existsSync(join(arriba, 'presentaciones')) ? join(arriba, 'presentaciones') : null;
const ESCRITORIO = join(homedir(), 'Desktop', 'Control de Entes - Entrega DATIC', 'Demo');
const SALIDAS = (process.env.CE_DEMO_SALIDAS ? process.env.CE_DEMO_SALIDAS.split(';') : [PRESENTACIONES, ESCRITORIO]).filter(Boolean);

const leer = f => readFileSync(join(AQUI, f), 'utf8').replace(/^﻿/, '');
const huella = b => createHash('sha256').update(b).digest('hex');
const mb = n => (n / 1048576).toFixed(2) + ' MB';
// Reemplazo seguro: con función, para que los $ del código no se interpreten como patrones de reemplazo
const reemplazarUno = (texto, buscado, nuevo, que) => {
  const i = texto.indexOf(buscado);
  if (i < 0) throw new Error('No se encontró ' + que);
  return texto.slice(0, i) + nuevo + texto.slice(i + buscado.length);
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
    define: {
      __CE_VERSION__: JSON.stringify(paquete.version),
      __CE_CONSTRUIDO__: JSON.stringify(construido)
    },
    assetsInclude: ['**/*.xlsx', '**/*.docx'],
    plugins: [ajustesDemo, react()],
    build: {
      outDir: SALIDA_TMP,
      emptyOutDir: true,
      sourcemap: false,
      cssCodeSplit: false,
      modulePreload: false,
      assetsInlineLimit: () => true, // fuentes, íconos, escudo y plantillas Excel quedan dentro del HTML
      chunkSizeWarningLimit: 100000,
      rollupOptions: { output: { inlineDynamicImports: true } }
    }
  });
  AJUSTES_DEMO.forEach((x, k) => {
    if (!aplicados[k]) throw new Error('Ajuste de la demo sin aplicar: ' + x.archivo + ' · ' + x.buscar);
    console.log('Ajuste de la demo: ' + x.archivo + ' · ' + aplicados[k] + ' reemplazo(s)');
  });
}

function inyectar() {
  let html = readFileSync(join(SALIDA_TMP, 'index.html'), 'utf8');
  const assets = join(SALIDA_TMP, 'assets');
  const archivos = existsSync(assets) ? readdirSync(assets) : [];
  const js = archivos.filter(f => f.endsWith('.js'));
  const css = archivos.filter(f => f.endsWith('.css'));
  if (js.length !== 1) throw new Error('Se esperaba 1 archivo JS y hay ' + js.length + ': ' + js.join(', '));
  if (css.length > 1) throw new Error('Se esperaba 1 archivo CSS y hay ' + css.length);
  const otros = archivos.filter(f => !f.endsWith('.js') && !f.endsWith('.css'));
  if (otros.length) throw new Error('Quedaron archivos sin incrustar: ' + otros.join(', '));

  // JS de la app en línea. «</script» dentro del código cerraría la etiqueta: se escapa (válido en cadenas y regex)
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

  // Título y estilos de la demo: DESPUÉS de </title> (el JS de SheetJS contiene el texto «</head>»)
  html = reemplazarUno(html, '<title>Control de Entes 3.0</title>',
    '<title>Control de Entes 3.0 · Demostración para DATIC</title><style>' + leer('extra.css') + '\n' + leer('datic.css') + '\n' + leer('movil.css') + '</style>', 'el <title>');
  // Capas, guion y motor al final del cuerpo (último </body>, después de la app)
  const fin = html.lastIndexOf('</body>');
  if (fin < 0) throw new Error('No se encontró </body>');
  const bloque = leer('capas.html') + '\n<script>' + leer('guion-datic.js').replace(/<\/script/gi, '<\\/script') + '</script>\n<script>' +
    leer('motor.js').replace(/<\/script/gi, '<\\/script') + '</script>\n';
  html = html.slice(0, fin) + bloque + html.slice(fin);
  return html;
}

const soloInyectar = process.argv.includes('--solo-inyectar');
const t0 = Date.now();
if (!soloInyectar) {
  console.log('Construyendo la 3.0 (variante demo) desde ' + FRONT + ' en ' + SALIDA_TMP + ' …');
  await construir();
}
const html = inyectar();
const bytes = Buffer.from(html, 'utf8');
const h = huella(bytes);
for (const d of SALIDAS) {
  mkdirSync(d, { recursive: true });
  writeFileSync(join(d, NOMBRE), bytes);
  console.log('Escrito: ' + join(d, NOMBRE) + ' · ' + mb(bytes.length) + ' (' + bytes.length + ' bytes)');
}
console.log('SHA-256: ' + h);
console.log('Listo en ' + Math.round((Date.now() - t0) / 1000) + ' s.');
