/* Ensayo de conexión LOCAL de la 3.0 con el backend de PRUEBA (DIAGNOSTICO_CONEXION_18DIC.md §5 a3).
   Guía: docs/backend/GUIA_ENSAYO_CONEXION_LOCAL.md.

   Construye la 3.0 institucional contra control-entes-prueba y el Render de prueba en build/ensayo-conexion/ (carpeta
   ignorada por git) y, con --servir, la sirve en http://127.0.0.1:<puerto>. NUNCA publica, NUNCA lee ni escribe
   configuracion.json (esa es la configuración de producción que usa publicar.yml) y nunca usa la base de producción.

   Uso (la clave publicable de prueba sb_publishable_… es pública por diseño; se pasa por variable o argumento):
     set CE_PRUEBA_CLAVE_PUBLICABLE=sb_publishable_…            (PowerShell: $env:CE_PRUEBA_CLAVE_PUBLICABLE='…')
     node scripts/ensayo-conexion-local.mjs                      construye y revisa
     node scripts/ensayo-conexion-local.mjs --servir             construye, revisa y sirve en 127.0.0.1:5190
     node scripts/ensayo-conexion-local.mjs --servir --sin-construir    sirve lo ya construido
   Opciones: --clave <sb_publishable_…>  --backend <url de prueba o local>  --puerto <n> */
import { spawnSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Iguales a frontend/guarda-construccion.ts (la prueba lo comprueba)
export const REF_PRODUCCION = 'xnerfqmjgunqddpwpoep';
export const REF_PRUEBA = 'znyodmfsuqegjhaknggt';
export const SUPABASE_PRUEBA = `https://${REF_PRUEBA}.supabase.co`;
export const BACKEND_PRUEBA = 'https://control-entes-backend-prueba.onrender.com';
export const PUERTO = 5190;

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const SALIDA = path.join(RAIZ, 'build', 'ensayo-conexion');
const FRONTEND = path.join(RAIZ, 'frontend');

export class FallaEnsayo extends Error {}

/** Lee los argumentos (--clave, --backend, --puerto, --servir, --sin-construir). */
export function leerArgumentos(argv, env = {}) {
  const op = { clave: env.CE_PRUEBA_CLAVE_PUBLICABLE || '', backend: BACKEND_PRUEBA, puerto: PUERTO, servir: false, construir: true };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--servir') op.servir = true;
    else if (a === '--sin-construir') op.construir = false;
    else if (a === '--clave') op.clave = argv[++i] || '';
    else if (a === '--backend') op.backend = argv[++i] || '';
    else if (a === '--puerto') op.puerto = Number(argv[++i]);
    else throw new FallaEnsayo(`Argumento desconocido: ${a}`);
  }
  return op;
}

/**
 * Variables VITE_* del ensayo. Supabase SIEMPRE es control-entes-prueba (no se puede cambiar); el backend solo puede
 * ser el de prueba o uno local; la clave debe ser publicable. Cualquier rastro de producción detiene el ensayo.
 */
export function armarVariables({ clave, backend }) {
  const c = (clave || '').trim();
  const b = (backend || '').trim().replace(/\/+$/, '');
  if (!/^sb_publishable_[A-Za-z0-9_-]{10,}$/.test(c))
    throw new FallaEnsayo('Falta la clave PUBLICABLE de control-entes-prueba (sb_publishable_…); nunca la secreta.');
  if (c.includes(REF_PRODUCCION) || b.includes(REF_PRODUCCION)) throw new FallaEnsayo('El ensayo no usa nada de producción.');
  const local = /^http:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/.test(b);
  const prueba = /^https:\/\/[a-z0-9.-]*backend-prueba[a-z0-9.-]*\.onrender\.com$/.test(b);
  if (!local && !prueba) throw new FallaEnsayo(`El backend del ensayo debe ser el de prueba (${BACKEND_PRUEBA}) o uno local: llegó «${b}».`);
  return {
    VITE_VARIANTE: 'institucional',
    VITE_SUPABASE_URL: SUPABASE_PRUEBA,
    VITE_SUPABASE_ANON_KEY: c,
    VITE_REMITENTE: '',
    VITE_BACKEND_URL: b
  };
}

/** Entorno del proceso de construcción: el del sistema SIN ninguna VITE_* heredada, más las del ensayo. */
export function entornoDeConstruccion(base, variables) {
  const limpio = Object.fromEntries(Object.entries(base).filter(([k]) => !/^VITE_/i.test(k)));
  return { ...limpio, ...variables };
}

/**
 * Revisa lo construido: ningún archivo con la dirección de producción y la base de prueba presente. El robot sobre una
 * Supabase local (docs/backend/E2E_SUPABASE_LOCAL.md) exige su dirección y prohíbe las de los dos proyectos.
 */
export function revisarSalida(dir, { debeTraer = REF_PRUEBA, prohibidas = [REF_PRODUCCION] } = {}) {
  if (!fs.existsSync(dir)) throw new FallaEnsayo(`No existe ${dir}: construya primero.`);
  const archivos = [];
  const recorrer = d => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) recorrer(p);
      else archivos.push(p);
    }
  };
  recorrer(dir);
  const ajenos = ref => archivos.filter(p => fs.readFileSync(p).includes(ref)).map(p => path.relative(dir, p));
  for (const ref of prohibidas)
    if (ajenos(ref).length)
      throw new FallaEnsayo(`La construcción del ensayo trae la dirección de ${ref === REF_PRODUCCION ? 'PRODUCCIÓN' : ref} en: ${ajenos(ref).join(', ')}`);
  if (!archivos.some(p => /\.js$/.test(p) && fs.readFileSync(p).includes(debeTraer)))
    throw new FallaEnsayo(`La construcción del ensayo no trae la dirección de ${debeTraer === REF_PRUEBA ? 'control-entes-prueba' : debeTraer}.`);
  return archivos.length;
}

function construir(variables, log) {
  const env = entornoDeConstruccion(process.env, variables);
  const correr = (args, nombre) => {
    const r = spawnSync(process.execPath, args, { cwd: FRONTEND, env, stdio: 'inherit' });
    if (r.status !== 0) throw new FallaEnsayo(`${nombre} falló (código ${r.status}).`);
  };
  log('Revisando tipos (tsc -b)…');
  correr([path.join(FRONTEND, 'node_modules', 'typescript', 'bin', 'tsc'), '-b'], 'tsc');
  log(`Construyendo en ${SALIDA} (la guarda de vite.config.ts revisa la combinación)…`);
  correr([path.join(FRONTEND, 'node_modules', 'vite', 'bin', 'vite.js'), 'build', '--outDir', SALIDA, '--emptyOutDir'], 'vite build');
}

function servir(puerto, log) {
  log(`Sirviendo SOLO en http://127.0.0.1:${puerto}/ (Ctrl+C para apagar). No se publica nada.`);
  const hijo = spawn(
    process.execPath,
    [path.join(FRONTEND, 'node_modules', 'vite', 'bin', 'vite.js'), 'preview', '--outDir', SALIDA, '--host', '127.0.0.1', '--port', String(puerto), '--strictPort'],
    { cwd: FRONTEND, env: entornoDeConstruccion(process.env, {}), stdio: 'inherit' }
  );
  hijo.on('exit', c => process.exit(c ?? 0));
}

export function ejecutar(argv, env, { log = console.log } = {}) {
  const op = leerArgumentos(argv, env);
  if (!Number.isInteger(op.puerto) || op.puerto < 1024 || op.puerto > 65535) throw new FallaEnsayo('Puerto inválido.');
  if (op.construir) {
    const variables = armarVariables(op);
    log(`Ensayo: Supabase ${variables.VITE_SUPABASE_URL} · backend ${variables.VITE_BACKEND_URL}`);
    construir(variables, log);
  }
  log(`Revisión de la salida: ${revisarSalida(SALIDA)} archivos, ninguno con la dirección de producción.`);
  if (op.servir) servir(op.puerto, log);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    ejecutar(process.argv.slice(2), process.env);
  } catch (e) {
    console.error(e instanceof FallaEnsayo ? `No se hace el ensayo: ${e.message}` : e);
    process.exit(1);
  }
}
