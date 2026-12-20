/* Humo del modo «con backend» (sin cuentas, sin secretos y SIN tocar la base): la 3.0 ya construida con la dirección del
   backend, con un backend y una Supabase SIMULADOS en este equipo. Comprueba con el navegador real las piezas que el robot
   usa contra la base de prueba, también que DETECTEN la falla que buscan:
     1. con los grupos encendidos, las 8 pantallas leen los 10 módulos por el backend y trafico.mjs no ve problemas; pero sí
        ve una petición directa que aún no tiene respuesta y otra a un proyecto de Supabase ajeno. El histórico responde 304
        si no cambió, como el backend real;
     1c. recargar con peticiones en curso (sin responder y a medio llegar) NO hace que la 3.0 vuelva a Supabase ni que
        registre un error (frontend/src/datos/api/pagina.ts; ejecución 50623169595 del robot);
     2. con el interruptor vacío, la 3.0 va directo a Supabase y trafico.mjs lo señala (la app se ve igual de bien);
     3. con la pestaña abierta, se apaga el backend: las mismas pantallas siguen por Supabase y trafico.mjs lo señala,
        también si justo antes la página avisó que se iba (beforeunload) y no se fue.
   Ninguna petición sale del equipo: lo que no sea 127.0.0.1 se responde aquí. Variables: CE_PRUEBA_CLAVE_PUBLICABLE,
   CE_E2E_APP_URL, CE_E2E_BACKEND_URL (puerto libre), CE_PLAYWRIGHT y CE_E2E_SALIDA. */
import fs from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { claveSesion, revisarConfiguracion } from './comun.mjs';
import { PANTALLAS, recorrerPantallas, tablaTiempos } from './recorrido-backend.mjs';
import { GRUPOS, MODULOS, observar, porFueraSinTerminar, problemasDeTrafico } from './trafico.mjs';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const cfg = revisarConfiguracion(process.env);
if (!cfg.backend) {
  console.error('Falta CE_E2E_BACKEND_URL.');
  process.exit(1);
}
const SALIDA = path.resolve(process.env.CE_E2E_SALIDA || path.join(RAIZ, 'build', 'e2e-resultados'));
fs.mkdirSync(SALIDA, { recursive: true });
const { chromium } = createRequire(path.join(process.env.CE_PLAYWRIGHT || RAIZ, 'noop.js'))('playwright');

// ---------------------------------------------------------------------------------------------------------------------
// Datos mínimos (ficticios), los mismos por los dos caminos
// ---------------------------------------------------------------------------------------------------------------------
const UID = '00000000-0000-4000-8000-000000000001';
const CORREO = 'humo.admin@ficticio.test';
const CONFIG = { dias_rojo: 5, correo_disciplinario: '' };
const VERIFICACION = { ok: true, total: 1, primer_id_roto: null };
const PERFIL = { id: UID, email: CORREO, nombre: 'Persona Ficticia', rol: 'admin', dependencia_id: null, activo: true };
const DEL_BACKEND = {
  '/catalogos/configuracion': { diasRojo: 5, correoDisciplinario: '' },
  '/historico/radicados': { filas: [], corte: '' },
  '/auditoria/verificar': VERIFICACION,
  '/actividad/accesos': {},
  '/cruces/temas': {},
  '/cruces/revisiones': {},
  '/cuentas': [{ ...PERFIL }],
  '/sistema/configuracion': CONFIG,
  '/planes/datos': { planes: [], hallazgos: [], acciones: [], avances: [], traslados: [], v19: true, v20: true, v28: true, v31: true, v43: true, v51: true, prorrogas: [], informes: [], documentos: [] }
};

let grupos = {};
const ETAG = '"humo-historico"';
/** Rutas que se quedan en curso: 'callada' = sin responder; 'a medias' = llegan las cabeceras y no termina el cuerpo. */
let enCurso = {};
/** Las que el navegador cortó antes de terminar, vistas desde el servidor. */
const cortadas = [];
function servidorSimulado() {
  const s = http.createServer((req, res) => {
    const ruta = new URL(req.url, cfg.backend).pathname.replace('/api/v1', '');
    const cabeceras = {
      'Access-Control-Allow-Origin': cfg.app.replace(/\/$/, ''),
      'Access-Control-Allow-Headers': 'authorization,content-type,if-none-match',
      'Access-Control-Expose-Headers': 'ETag',
      'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE',
      'Content-Type': 'application/json'
    };
    req.resume();
    if (req.method === 'OPTIONS') return res.writeHead(204, cabeceras).end();
    if (ruta === '/interruptor') return res.writeHead(200, cabeceras).end(JSON.stringify({ grupos }));
    if (!/^Bearer /.test(req.headers.authorization || '')) return res.writeHead(401, cabeceras).end('{"detail":"sin sesión","codigo":"sin_permiso"}');
    if (enCurso[ruta]) res.on('close', () => cortadas.push(ruta));
    if (enCurso[ruta] === 'callada') return;
    if (enCurso[ruta] === 'a medias') return res.writeHead(200, cabeceras).write('[');
    if (ruta === '/historico/radicados') {
      cabeceras.ETag = ETAG;
      if (req.headers['if-none-match'] === ETAG) return res.writeHead(304, cabeceras).end();
    }
    return res.writeHead(200, cabeceras).end(JSON.stringify(DEL_BACKEND[ruta] ?? []));
  });
  return new Promise((ok, mal) => s.once('error', mal).listen(Number(new URL(cfg.backend).port), '127.0.0.1', () => ok(s)));
}

const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const vence = Math.floor(Date.now() / 1000) + 3600;
const FACTOR = { id: '00000000-0000-4000-8000-000000000002', factor_type: 'totp', status: 'verified', friendly_name: 'Humo', created_at: '2026-01-01T00:00:00Z' };
const USUARIO = { id: UID, email: CORREO, aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, factors: [FACTOR], created_at: '2026-01-01T00:00:00Z' };
// Sesión inventada: la firma no vale nada y nunca sale de este equipo (auth-js solo exige que su largo sea de base64url)
const SESION = {
  access_token: [b64({ alg: 'ES256', typ: 'JWT' }), b64({ sub: UID, aal: 'aal2', amr: [], exp: vence, role: 'authenticated' }), 'firmaficticia123'].join('.'),
  refresh_token: 'ficticio', token_type: 'bearer', expires_in: 3600, expires_at: vence, user: USUARIO
};

/** Supabase simulada: lo justo para que la 3.0 abra sus pantallas sin la base. */
async function supabaseSimulada(ruta) {
  const pedido = ruta.request();
  const u = new URL(pedido.url());
  const p = u.pathname;
  if (u.searchParams.has('lenta')) await new Promise(ok => setTimeout(ok, 3000));
  let cuerpo = [];
  if (p === '/auth/v1/user') cuerpo = USUARIO;
  else if (p.startsWith('/auth/v1/')) cuerpo = {};
  else if (p === '/rest/v1/profiles') cuerpo = [PERFIL];
  else if (p === '/rest/v1/config') cuerpo = [{ id: 1, ...CONFIG }];
  else if (p === '/rest/v1/rpc/verificar_cadena_auditoria') cuerpo = [VERIFICACION];
  if (Array.isArray(cuerpo) && /vnd\.pgrst\.object/.test(pedido.headers().accept || '')) cuerpo = cuerpo[0] ?? null;
  await ruta.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(cuerpo) });
}

// ---------------------------------------------------------------------------------------------------------------------
// La prueba
// ---------------------------------------------------------------------------------------------------------------------
const ir = async (page, texto) => {
  await page.getByRole('navigation', { name: 'Menú principal' }).getByRole('link', { name: texto, exact: true }).click();
};
const errores = [];
let ultima = null;
const exigir = (cond, mensaje) => {
  if (!cond) throw new Error(mensaje);
};

async function abrir(nav) {
  const registros = [];
  const enVuelo = new Map();
  const contexto = await nav.newContext({ viewport: { width: 1366, height: 900 }, serviceWorkers: 'block', timezoneId: 'America/Bogota' });
  await contexto.route(u => u.hostname !== '127.0.0.1' || u.origin === cfg.url, r => (r.request().url().startsWith(cfg.url) ? supabaseSimulada(r) : r.abort()));
  observar(contexto, { cuenta: 'admin', caso: () => 'humo', registros, enVuelo, backend: cfg.backend, supabase: cfg.url });
  const page = await contexto.newPage();
  ultima = page; // para la captura, también si falla al abrir
  page.on('pageerror', e => errores.push(String(e.message || e).slice(0, 300)));
  await page.addInitScript(([k, s]) => {
    localStorage.setItem(k, s);
    sessionStorage.setItem('ce_mfa_aviso', '1');
  }, [claveSesion(cfg.url), JSON.stringify(SESION)]);
  await page.goto(cfg.app, { waitUntil: 'domcontentloaded' });
  await page.getByRole('navigation', { name: 'Menú principal' }).waitFor({ timeout: 30000 });
  return { contexto, page, registros, enVuelo };
}

const opciones = { cuentas: ['admin'], escrituras: [] };
const nav = await chromium.launch();
let servidor = await servidorSimulado();
try {
  // 2 (va primero: pestaña propia) · Interruptor vacío: la app funciona igual, pero por Supabase, y hay que notarlo
  const apagada = await abrir(nav);
  await recorrerPantallas(apagada.page, { ir, registros: apagada.registros, cuenta: 'admin', clase: 'supabase', limiteMs: 20000 });
  const p0 = problemasDeTrafico(apagada.registros, opciones);
  exigir(MODULOS.every(m => p0.some(x => x.startsWith(m + ':'))) && p0.some(x => x.startsWith('datos pedidos directo')), 'Con el interruptor vacío, trafico.mjs no señaló los 10 módulos: ' + p0.join(' · '));
  console.log(`OK  interruptor vacío: las ${PANTALLAS.length} pantallas abren por Supabase y la revisión lo señala (${p0.length} problemas).`);
  await apagada.contexto.close();

  // 1 · Los 4 grupos encendidos: todo por el backend
  grupos = Object.fromEntries(Object.keys(GRUPOS).map(g => [g, 'completo']));
  const { page, registros, contexto, enVuelo } = await abrir(nav);
  const antes = await recorrerPantallas(page, { ir, registros, cuenta: 'admin', clase: 'backend', limiteMs: 20000 });
  const p1 = problemasDeTrafico([...registros, ...(await porFueraSinTerminar(enVuelo))], opciones);
  exigir(!p1.length, 'Con el backend encendido hay problemas: ' + p1.join(' · '));
  exigir(registros.some(r => r.estado === 304 && r.recordada), 'El histórico nunca respondió 304 con la lista ya en memoria.');
  exigir(!registros.some(r => r.estado === 0), 'Se contó como cancelada una petición que sí tuvo respuesta.');
  console.log(`OK  backend encendido: los ${MODULOS.length} módulos leen por el backend (el histórico, también con 304), sin peticiones directas ni vueltas.`);

  // 1c · Recargar con peticiones en curso: las corta el navegador, no el backend
  enCurso = { '/planes/datos': 'callada', '/cuentas': 'a medias' };
  for (const [texto, modulo] of [['Planes de mejoramiento', 'planes'], ['Cuentas y roles', 'cuentas']]) {
    const pedida = page.waitForRequest(r => r.url().startsWith(`${cfg.backend}/api/v1/${modulo}`), { timeout: 20000 });
    await ir(page, texto);
    await pedida;
  }
  await page.waitForTimeout(500);
  // Lo que haga la página mientras muere se anota en ella misma: el navegador no siempre alcanza a contarlo afuera
  await page.evaluate(() => {
    const avisar = console.warn;
    console.warn = (...a) => {
      sessionStorage.setItem('humo_vueltas', `${sessionStorage.getItem('humo_vueltas') || ''}${a.join(' ')} | `);
      avisar.apply(console, a);
    };
  });
  // Las dos ya están en curso y así se quedan; lo que pida la página NUEVA sí se responde. Si se quitara después de
  // recargar, la página nueva alcanzaría a pedir «/cuentas» y la dejaría colgada la prueba, no la app (ejecución 50641806445)
  enCurso = {};
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByRole('navigation', { name: 'Menú principal' }).waitFor({ timeout: 30000 });
  exigir(cortadas.includes('/planes/datos') && cortadas.includes('/cuentas'), 'La recarga no cortó las dos peticiones en curso: ' + cortadas.join(', '));
  const alMorir = await page.evaluate(() => sessionStorage.getItem('humo_vueltas'));
  exigir(!alMorir, 'La página, al recargarse, dio por caído el backend: ' + alMorir);
  const p1c = problemasDeTrafico([...registros, ...(await porFueraSinTerminar(enVuelo))], opciones);
  exigir(!p1c.length, 'Recargar con peticiones en curso dejó problemas: ' + p1c.join(' · '));
  await recorrerPantallas(page, { ir, registros, cuenta: 'admin', clase: 'backend', limiteMs: 20000, pantallas: PANTALLAS.filter(p => ['planes', 'cuentas'].includes(p[1])) });
  console.log('OK  recargar con peticiones en curso: sin vuelta a Supabase ni aviso de error, y los módulos siguen por el backend.');

  // 1b · Lo que una revisión ingenua no vería: una lectura directa sin respuesta todavía y otro proyecto de Supabase
  await page.evaluate(u => void fetch(u).catch(() => {}), cfg.url + '/rest/v1/pm_planes?select=id&lenta=1');
  const directaEnCurso = await porFueraSinTerminar(enVuelo, { limiteMs: 300 });
  exigir(directaEnCurso.length === 1 && directaEnCurso[0].modulo === 'planes', 'No se vio la petición directa en curso: ' + JSON.stringify(directaEnCurso));
  await page.evaluate(() => fetch('https://proyectoajeno.supabase.co/rest/v1/x').catch(() => {}));
  exigir(!(await porFueraSinTerminar(enVuelo)).length, 'La petición en curso nunca se dio por terminada.');
  const p2 = problemasDeTrafico(registros, opciones);
  exigir(p2.some(x => x.startsWith('datos pedidos directo')) && p2.some(x => x.startsWith('peticiones a otro servidor')), 'La revisión no señaló las dos: ' + p2.join(' · '));
  console.log('OK  una petición directa en curso y otra a un proyecto ajeno quedan señaladas.');

  // 3 · Se apaga con la pestaña abierta
  await page.evaluate(() => {
    window.__e2eMismaPestana = true;
    window.dispatchEvent(new Event('beforeunload')); // como un mailto o una descarga: avisa que se va y no se va
  });
  const desde = registros.length;
  servidor.closeAllConnections();
  await new Promise(r => servidor.close(r));
  servidor = null;
  const despues = await recorrerPantallas(page, { ir, registros, cuenta: 'admin', clase: 'supabase', limiteMs: 20000 });
  exigir(await page.evaluate(() => window.__e2eMismaPestana === true), 'La pestaña se recargó.');
  exigir(registros.slice(desde).some(r => r.clase === 'vuelta' || (r.clase === 'interruptor' && r.estado === 0)), 'No quedó rastro de la vuelta a Supabase.');
  const p3 = problemasDeTrafico(registros, opciones);
  exigir(p3.some(x => x.startsWith('datos pedidos directo')), 'Tras apagar el backend, trafico.mjs no señaló la vuelta.');
  console.log('OK  backend apagado con la pestaña abierta: las mismas pantallas siguen por Supabase y la revisión lo señala.');
  console.log(tablaTiempos(antes, despues));
  await contexto.close();
  exigir(!errores.length, 'Errores de JavaScript: ' + [...new Set(errores)].join(' | '));
  console.log('Humo del modo «con backend» OK (servidor y base simulados; no se tocó la base de prueba).');
} catch (e) {
  await ultima?.screenshot({ path: path.join(SALIDA, 'falla-humo-backend.png'), fullPage: true }).catch(() => {});
  console.error('FALLA el humo del modo «con backend»: ' + String(e.message || e).slice(0, 900));
  process.exitCode = 1;
} finally {
  await nav.close();
  if (servidor) {
    servidor.closeAllConnections();
    servidor.close();
  }
}
