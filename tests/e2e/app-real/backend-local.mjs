/* Backend propio DENTRO del runner para el modo «con backend» del robot (.github/workflows/e2e-app-real.yml). No usa ni
   cambia Render. Es el código de la rama (backend/.venv, ya instalado con `uv sync --locked`).
     node tests/e2e/app-real/backend-local.mjs --revisar                 solo las guardas de la cadena de conexión
     node tests/e2e/app-real/backend-local.mjs --arrancar [--sin-base]   arranca, comprueba y lo deja corriendo
     node tests/e2e/app-real/backend-local.mjs --detener                 lo detiene (si sigue vivo) y resume su registro
   Variables: CE_PRUEBA_BD_URL (secreto; nunca se imprime), CE_PRUEBA_URL, CE_PRUEBA_CLAVE_PUBLICABLE, CE_E2E_APP_URL,
   CE_E2E_BACKEND_URL (http://127.0.0.1:<puerto>) y CE_E2E_BACKEND_DIR (carpeta del registro y del número de proceso).
   Con CE_E2E_DESTINO=local, CE_PRUEBA_BD_URL es la de la Supabase local (supabase-local.mjs) y no la del secreto. */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FallaGuarda, REF_PRODUCCION, REF_PRUEBA, esDestinoLocal, nombraServidorReal, nombreBase, revisarConfiguracion } from './comun.mjs';
import { GRUPOS, contarRegistroServidor } from './trafico.mjs';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const decodificar = t => {
  try {
    return decodeURIComponent(t);
  } catch {
    return t;
  }
};

/**
 * Mismas reglas que backend/tests/prueba_real/guardas.py: ce_app de control-entes-prueba, por el pooler en modo
 * transacción y con cifrado. Los mensajes nunca muestran la cadena. Devuelve { cadena, contrasena }.
 * Con `local` (CE_E2E_DESTINO=local): ce_app en 127.0.0.1, y nada que nombre un servidor real.
 */
export function revisarCadenaBd(valor, { local = false } = {}) {
  const cadena = String(valor || '').trim();
  const no = motivo => {
    throw new FallaGuarda(`DETENIDO (CE_PRUEBA_BD_URL): ${motivo}`);
  };
  if (!cadena) no('falta el secreto (repositorio privado control-entes-documentos, docs/backend/GUIA_PRUEBA_REAL_B41.md).');
  if ([cadena, decodificar(cadena)].some(t => t.toLowerCase().includes(REF_PRODUCCION))) no('la cadena apunta a PRODUCCIÓN.');
  if (local) {
    if (nombraServidorReal(cadena)) no('con el destino «local», la cadena nombra un servidor real.');
    const l = /^postgresql:\/\/ce_app(?:\.pooler-dev)?:([^:@/?#]+)@127\.0\.0\.1:\d{2,5}\/postgres$/.exec(cadena);
    if (!l) no('con el destino «local», debe ser de ce_app en 127.0.0.1, base postgres, sin opciones.');
    return { cadena, contrasena: l[1] };
  }
  const m = /^postgres(?:ql)?:\/\/([^:@/?#]+):([^@/?#]+)@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.pooler\.supabase\.com:6543\/postgres(?:\?([^#]*))?$/.exec(cadena);
  if (!m) no('debe ser la del pooler compartido en modo transacción (puerto 6543, base postgres), con contraseña.');
  if (decodificar(m[1]) !== `ce_app.${REF_PRUEBA}`) no(`el usuario debe ser ce_app.${REF_PRUEBA}.`);
  const opciones = [...new URLSearchParams(m[3] || '')];
  if (opciones.length !== 1 || opciones[0][0] !== 'sslmode' || !['require', 'verify-ca', 'verify-full'].includes(opciones[0][1]))
    no('la única opción permitida es sslmode=require, verify-ca o verify-full.');
  return { cadena, contrasena: m[2] };
}

/**
 * Órdenes para que GitHub oculte la contraseña suelta (tal cual y decodificada). GitHub decodifica %25, %0D y %0A en el
 * texto de una orden: sin escribir «%» como «%25», una contraseña con «%25» quedaría sin ocultar.
 */
export const ordenesOcultar = contrasena =>
  [...new Set([contrasena, decodificar(contrasena)])].map(
    c => '::add-mask::' + c.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A')
  );

/**
 * Variables del backend (nombres y valores de backend/src/control_entes/core/config.py y auth_config.py). Solo estas y
 * lo mínimo del sistema: el proceso no hereda ningún secreto del robot.
 */
export function variablesBackend(env, { conBase = true } = {}) {
  const cfg = revisarConfiguracion(env);
  if (!cfg.backend) throw new FallaGuarda('Falta CE_E2E_BACKEND_URL (http://127.0.0.1:<puerto>).');
  const delSistema = ['PATH', 'HOME', 'LANG', 'TMPDIR', 'TEMP', 'TMP', 'SYSTEMROOT', 'USERPROFILE'];
  return {
    ...Object.fromEntries(Object.entries(env).filter(([k, v]) => v && delSistema.includes(k.toUpperCase()))),
    PYTHONUNBUFFERED: '1',
    PYTHONUTF8: '1',
    CE_ENTORNO: 'prueba',
    CE_AUTH_MODO: 'jwks',
    CE_SUPABASE_URL: cfg.url,
    CE_SUPABASE_CLAVE_PUBLICABLE: cfg.clave,
    CE_ALMACEN_MODO: 'supabase',
    CE_FUNCIONES_MODO: 'supabase',
    CE_ORIGENES_PERMITIDOS: cfg.app.replace(/\/$/, ''),
    CE_GRUPOS_API: Object.keys(GRUPOS).map(g => g + ':completo').join(','),
    ...(/^[0-9a-f]{40}$/.test(env.GITHUB_SHA || '') ? { CE_GIT_COMMIT: env.GITHUB_SHA } : {}),
    ...(conBase ? { CE_BD_URL: revisarCadenaBd(env.CE_PRUEBA_BD_URL, { local: esDestinoLocal(env) }).cadena } : {})
  };
}

const carpeta = env => path.resolve(env.CE_E2E_BACKEND_DIR || path.join(RAIZ, 'build', 'e2e-backend'));
export const archivoRegistro = env => path.join(carpeta(env), 'backend.log');
const archivoPid = env => path.join(carpeta(env), 'backend.pid');
const esperar = ms => new Promise(r => setTimeout(r, ms));
async function responde(url) {
  try {
    return (await fetch(url, { signal: AbortSignal.timeout(3000) })).status;
  } catch {
    return 0;
  }
}

/** Detiene el proceso que arrancó este script y espera a que deje de responder. Devuelve los milisegundos que tardó. */
export async function detenerBackend(env) {
  const pid = fs.existsSync(archivoPid(env)) ? Number(fs.readFileSync(archivoPid(env), 'utf8').trim()) : 0;
  if (!Number.isInteger(pid) || pid <= 1) throw new Error('No hay un backend local que detener.');
  const salud = revisarConfiguracion(env).backend + '/salud';
  const senal = s => {
    try {
      process.kill(pid, s);
    } catch (e) {
      if (e.code !== 'ESRCH') throw e; // ya había terminado
    }
  };
  const t0 = Date.now();
  senal('SIGTERM');
  while (await responde(salud)) {
    if (Date.now() - t0 > 25000) throw new Error('El backend local no se detuvo.');
    if (Date.now() - t0 > 15000) senal('SIGKILL');
    await esperar(50);
  }
  fs.rmSync(archivoPid(env));
  return Date.now() - t0;
}

async function comprobarBackend(env, conBase) {
  const { backend, app } = revisarConfiguracion(env);
  const origen = app.replace(/\/$/, '');
  const exigir = (cond, que) => {
    if (!cond) throw new Error('El backend local arrancó mal: ' + que);
  };
  const leer = async ruta => (await fetch(backend + ruta)).json();
  const lista = await leer('/salud/lista');
  exigir(lista.estado === 'lista' && lista.base === (conBase ? 'ok' : 'no_configurada'), `/salud/lista = ${JSON.stringify(lista)}`);
  const { grupos } = await leer('/api/v1/interruptor');
  const completos = Object.fromEntries(Object.keys(GRUPOS).map(g => [g, 'completo']));
  exigir(JSON.stringify(grupos) === JSON.stringify(completos), `interruptor = ${JSON.stringify(grupos)}`);
  const aceptado = async o => {
    const headers = { Origin: o, 'Access-Control-Request-Method': 'PUT', 'Access-Control-Request-Headers': 'authorization,content-type' };
    return (await fetch(backend + '/api/v1/directorio/responsables', { method: 'OPTIONS', headers })).headers.get('access-control-allow-origin');
  };
  exigir((await aceptado(origen)) === origen, 'CORS no acepta la 3.0 local');
  exigir((await aceptado('https://ajeno.example')) === null, 'CORS acepta otro origen');
  exigir((await responde(backend + '/api/v1/catalogos/entes')) === 401, 'sin sesión no responde 401');
  console.log(`Backend local en ${backend}: los 4 grupos en «completo», CORS solo para ${origen}, sin sesión 401, base ${lista.base}.`);
}

async function arrancar(env, conBase) {
  const variables = variablesBackend(env, { conBase });
  const url = revisarConfiguracion(env).backend;
  if (await responde(url + '/salud')) throw new Error(`Ya hay algo respondiendo en ${url}.`);
  const python = ['bin/python', 'Scripts/python.exe'].map(p => path.join(RAIZ, 'backend', '.venv', p)).find(p => fs.existsSync(p));
  if (!python) throw new Error('Falta backend/.venv (uv sync --locked).');
  fs.mkdirSync(carpeta(env), { recursive: true });
  const salida = fs.openSync(archivoRegistro(env), 'w');
  const hijo = spawn(python, ['-m', 'control_entes.servidor', '--host', '127.0.0.1', '--port', new URL(url).port], {
    cwd: path.join(RAIZ, 'backend'),
    env: variables,
    detached: true,
    windowsHide: true,
    stdio: ['ignore', salida, salida]
  });
  let murio = null;
  hijo.on('exit', c => (murio = c ?? -1));
  fs.writeFileSync(archivoPid(env), String(hijo.pid));
  hijo.unref();
  const fin = Date.now() + 45000;
  while ((await responde(url + '/salud')) !== 200) {
    if (murio !== null || Date.now() > fin) {
      // Este registro no lleva cabeceras, cuerpos ni la cadena (registro.py); el flujo además oculta la contraseña
      console.error(fs.readFileSync(archivoRegistro(env), 'utf8').split('\n').slice(-25).join('\n'));
      if (murio === null) process.kill(hijo.pid, 'SIGKILL');
      fs.rmSync(archivoPid(env));
      throw new Error(murio === null ? 'El backend local no respondió en 45 s.' : `El backend local terminó con código ${murio}.`);
    }
    await esperar(300);
  }
  try {
    await comprobarBackend(env, conBase);
  } catch (e) {
    await detenerBackend(env);
    throw e;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const env = process.env;
  const [orden, opcion] = process.argv.slice(2);
  try {
    if (orden === '--revisar' || (orden === '--arrancar' && opcion !== '--sin-base')) {
      const { contrasena } = revisarCadenaBd(env.CE_PRUEBA_BD_URL, { local: esDestinoLocal(env) });
      // GitHub oculta el secreto completo, pero no la contraseña suelta: se oculta aparte (esta línea no se ve en el registro)
      if (env.GITHUB_ACTIONS === 'true') for (const orden of ordenesOcultar(contrasena)) console.log(orden);
    }
    if (orden === '--revisar') console.log(`La cadena de conexión es de ce_app en ${nombreBase(revisarConfiguracion(env))}.`);
    else if (orden === '--arrancar') await arrancar(env, opcion !== '--sin-base');
    else if (orden === '--detener') {
      if (fs.existsSync(archivoPid(env))) console.log(`Backend local detenido en ${await detenerBackend(env)} ms.`);
      else console.log('El backend local ya estaba detenido.');
      if (fs.existsSync(archivoRegistro(env))) {
        const r = contarRegistroServidor(fs.readFileSync(archivoRegistro(env), 'utf8'));
        console.log(`Registro del servidor: respuestas correctas por módulo ${JSON.stringify(r.porModulo)}; errores no controlados: ${r.errores}.`);
      }
    } else throw new Error('Use --revisar, --arrancar [--sin-base] o --detener.');
    process.exit(0);
  } catch (e) {
    console.log(`::error title=Backend local::${e.message}`);
    console.error(e.message);
    process.exit(1);
  }
}
