/* Supabase DENTRO del runner para el robot E2E (.github/workflows/e2e-app-real-local.yml; docs/backend/E2E_SUPABASE_LOCAL.md):
   la misma app y los mismos casos sin una sola petición a los proyectos reales.
     node tests/e2e/app-real/supabase-local.mjs --preparar                  arma build/e2e-supabase/ (configuración y función)
     node tests/e2e/app-real/supabase-local.mjs --instalar                  scripts de supabase/, clave de Vault y rol ce_app
     node tests/e2e/app-real/supabase-local.mjs --cuentas                   cuentas ficticias, TOTP y variables del robot
     node tests/e2e/app-real/supabase-local.mjs --revisar-artefactos <dir>  ningún archivo trae una clave de esta corrida
   Las contraseñas se generan en cada corrida, se ocultan en el registro ANTES de usarlas y mueren con el runner. Solo
   habla con 127.0.0.1: la dirección y el usuario de la base están escritos aquí, no se reciben. */
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { EXCLUIDOS, SIN_INSTALAR_EN_PRODUCCION, generar } from '../../../scripts/generar-instalador.mjs';
import { CUENTAS, FallaGuarda, esDestinoLocal } from './comun.mjs';
import { ordenesOcultar } from './backend-local.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(AQUI, '..', '..', '..');
const SCRIPTS = path.join(RAIZ, 'supabase');
export const CARPETA = path.join(RAIZ, 'build', 'e2e-supabase');
export const FUNCIONES = ['gestion-cuentas'];
/** Puertos de supabase-local/config.jsonc (la prueba los compara). */
export const PUERTOS = { api: 54321, bd: 54322, pooler: 54329 };
export const URL_LOCAL = `http://127.0.0.1:${PUERTOS.api}`;

/**
 * Lo que se instala, en el orden en que quedó producción: el instalador «como producción» (sin el 24) y, aparte y después,
 * el 37 (rol del backend; en producción desde el 27-dic-2026, después de los demás: así su verificación revisa las funciones
 * de todos los scripts), el 57 y el 42.
 */
export const APARTE = ['37', '57', '42'];
/** Los de APARTE que el instalador traería: se le piden sin ellos para no instalarlos dos veces. */
export const APARTE_DEL_INSTALADOR = APARTE.filter(n => !(n in EXCLUIDOS) && !(n in SIN_INSTALAR_EN_PRODUCCION));
/** Primera columna de la verificación de cada uno: si algo sale en falso, la corrida se detiene. */
export const VERIFICACION = { '37': 'rol_existe', '57': 'ninguno_resoluble_pendiente', '42': 'columnas_nuevas' };
/** Los que no se instalan y por qué (la prueba exige que todo script del repositorio esté en uno de los grupos). */
export const NO_SE_INSTALAN = {
  '11': 'datos reales, fuera del repositorio',
  '15': 'ya no hace nada',
  '21': 'tareas de pg_cron: exige una dirección https de Supabase en Vault',
  '24': 'avisos diarios: no está en producción',
  '25': 'tareas de pg_cron',
  '38': 'cambia una tarea del 21',
  '67': 'tarea de pg_cron del aviso de requerimientos (siempre desactivada, como el 25)'
};
export function planDeInstalacion(archivos = fs.readdirSync(SCRIPTS)) {
  const numerados = archivos.filter(f => /^\d{2}_.+\.sql$/.test(f) && !f.startsWith('00_')).sort();
  const num = f => f.slice(0, 2);
  const instalador = numerados.filter(f => !(num(f) in EXCLUIDOS) && !(num(f) in SIN_INSTALAR_EN_PRODUCCION) && !APARTE.includes(num(f)));
  const aparte = APARTE.map(n => numerados.find(f => num(f) === n));
  if (aparte.includes(undefined)) throw new FallaGuarda('Falta un script de ' + APARTE.join(', ') + '.');
  const sueltos = numerados.filter(f => !instalador.includes(f) && !aparte.includes(f) && !(num(f) in NO_SE_INSTALAN));
  if (sueltos.length) throw new FallaGuarda(`Sin decidir si se instalan en la Supabase local: ${sueltos.join(', ')} (APARTE o NO_SE_INSTALAN).`);
  return { instalador, aparte };
}

/** Contraseña ficticia: 32 caracteres al azar, con letras y números (la regla de los proyectos reales). */
export const claveAlAzar = () => 'a1' + crypto.randomBytes(15).toString('hex');

/** Oculta un valor en el registro de GitHub ANTES de usarlo (en otro equipo no imprime nada). */
export const ocultar = v => {
  if (process.env.GITHUB_ACTIONS === 'true') for (const o of ordenesOcultar(v)) console.log(o);
};

/** Ejecuta SQL como `postgres` (el usuario del SQL Editor). El SQL va por la entrada: no queda en la lista de procesos. */
function psql(sql, que) {
  const r = spawnSync('psql', ['-X', '-q', '-A', '-F', ' | ', '-v', 'ON_ERROR_STOP=1', '-h', '127.0.0.1', '-p', String(PUERTOS.bd), '-U', 'postgres', '-d', 'postgres'], {
    input: sql,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    env: { ...process.env, PGPASSWORD: 'postgres', PGCLIENTENCODING: 'UTF8', PGOPTIONS: '-c client_min_messages=warning' }
  });
  if (r.error) throw r.error;
  if (r.status !== 0) throw new Error(`${que}: ${r.stderr.trim().split('\n').slice(0, 6).join(' · ').slice(0, 900)}`);
  return r.stdout.trim();
}
/**
 * Columnas que no están en «t» de la primera tabla cuyo encabezado trae `columna` (la verificación del final de cada
 * script). `vacias`: admite las que salen vacías (el 57 no tiene nada que contar en una base nueva).
 */
export function enFalso(salida, columna, { vacias = false } = {}) {
  const lineas = salida.split('\n');
  const i = lineas.findIndex(l => l.split(' | ').includes(columna));
  if (i < 0) return [`no salió la verificación (${columna})`];
  const valores = (lineas[i + 1] || '').split(' | ');
  return lineas[i].split(' | ').filter((_, k) => valores[k] !== 't' && !(vacias && valores[k] === ''));
}

export function preparar() {
  const dir = path.join(CARPETA, 'supabase');
  if (fs.existsSync(dir)) throw new Error(`Ya existe ${dir}.`);
  fs.mkdirSync(path.join(dir, 'functions'), { recursive: true });
  fs.copyFileSync(path.join(AQUI, 'supabase-local', 'config.jsonc'), path.join(dir, 'config.jsonc'));
  for (const f of FUNCIONES) fs.cpSync(path.join(SCRIPTS, 'functions', f), path.join(dir, 'functions', f), { recursive: true });
  const { instalador, aparte } = planDeInstalacion();
  console.log(`Lista en ${CARPETA}: función ${FUNCIONES.join(', ')}; se instalarán ${instalador.length} scripts con el instalador y ${aparte.join(', ')} aparte.`);
}

export function instalar() {
  const { aparte } = planDeInstalacion();
  console.log(psql('select version();', 'versión').split('\n')[1]);
  const base = psql(generar({ comoProduccion: true, tambienSin: APARTE_DEL_INSTALADOR }), 'instalador como producción');
  const [tablas, funciones] = base.split('\n').at(-2).split(' | ');
  if (tablas !== '0' || funciones !== 't') throw new Error('La verificación del instalador no salió bien: ' + base.split('\n').slice(-3).join(' '));
  console.log('Instalador como producción: 0 tablas faltantes, funciones OK.');
  // La clave del celular nace dentro de la base y no sale de ella (igual que en los proyectos reales)
  psql("select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'ce_clave_celular') is not null;", 'clave del celular en Vault');
  for (const f of aparte) {
    const salida = psql(fs.readFileSync(path.join(SCRIPTS, f), 'utf8'), f);
    const mal = enFalso(salida, VERIFICACION[f.slice(0, 2)], { vacias: f.startsWith('57') });
    if (mal.length) throw new Error(`${f}: verificación en falso: ${mal.join(', ')}`);
    console.log(`${f}: verificación en verde.`);
  }
  const rls = psql("select count(*) filter (where not relrowsecurity), count(*) from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r';", 'RLS').split('\n')[1];
  if (!rls.startsWith('0 | ')) throw new Error('Hay tablas sin RLS: ' + rls);
  console.log(`RLS activa en las ${rls.split(' | ')[1]} tablas.`);
}

/** Claves que da la CLI para esta Supabase local. */
export function clavesLocales(carpeta = CARPETA) {
  const r = spawnSync('supabase', ['status', '--workdir', carpeta, '-o', 'env'], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error('supabase status no respondió.');
  const leer = n => (new RegExp(`^${n}="?([^"\\n]+)"?$`, 'm').exec(r.stdout) || [])[1] || '';
  const c = { url: leer('API_URL'), publicable: leer('PUBLISHABLE_KEY'), secreta: leer('SECRET_KEY') };
  if (c.url !== URL_LOCAL || !c.publicable || !c.secreta) throw new Error('supabase status no trae la dirección y las claves esperadas.');
  ocultar(c.secreta);
  return c;
}

export async function cuentas() {
  const { publicable, secreta } = clavesLocales();
  const variables = { CE_PRUEBA_URL: URL_LOCAL, CE_PRUEBA_CLAVE_PUBLICABLE: publicable };
  for (const c of CUENTAS) {
    const clave = claveAlAzar();
    ocultar(clave);
    const r = await fetch(`${URL_LOCAL}/auth/v1/admin/users`, {
      method: 'POST',
      headers: { apikey: secreta, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: c.correo, password: clave, email_confirm: true })
    });
    if (!r.ok) throw new Error(`No se creó ${c.correo}: ${r.status} ${(await r.text()).slice(0, 200)}`);
    variables[c.secreto] = clave;
  }
  const inactivas = psql("select count(*) from public.profiles where activo;", 'perfiles').split('\n')[1];
  if (inactivas !== '0') throw new Error('Las cuentas nuevas debían nacer inactivas (script 45).');
  console.log(psql(fs.readFileSync(path.join(AQUI, 'sql', 'preparar_cuentas_e2e.sql'), 'utf8'), 'preparar_cuentas_e2e.sql'));

  // Segundo factor del Super administrador: el mismo inscribir-totp.mjs de la base de prueba
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ce-totp-'));
  try {
    const archivo = path.join(dir, 'totp');
    const r = spawnSync(process.execPath, [path.join(AQUI, 'inscribir-totp.mjs'), archivo], { env: { ...process.env, ...variables }, encoding: 'utf8' });
    if (r.status !== 0) throw new Error('No se inscribió el segundo factor: ' + r.stderr.trim().slice(0, 300));
    for (const c of CUENTAS.filter(x => x.totp)) {
      variables[c.totp] = fs.readFileSync(archivo, 'utf8').trim();
      ocultar(variables[c.totp]);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }

  // Contraseña del rol del backend, que entra por el pooler (pooler-dev: el inquilino que crea la CLI)
  const ceApp = claveAlAzar();
  ocultar(ceApp);
  psql(`alter role ce_app password '${ceApp}';`, 'contraseña de ce_app');
  variables.CE_PRUEBA_BD_URL = `postgresql://ce_app.pooler-dev:${ceApp}@127.0.0.1:${PUERTOS.pooler}/postgres`;
  ocultar(variables.CE_PRUEBA_BD_URL);

  if (!process.env.GITHUB_ENV) throw new FallaGuarda('Falta GITHUB_ENV: esto solo corre en GitHub Actions.');
  fs.appendFileSync(process.env.GITHUB_ENV, Object.entries(variables).map(([k, v]) => `${k}=${v}\n`).join(''));
  console.log(`Variables del robot listas: ${Object.keys(variables).join(', ')} (valores ocultos).`);
  return variables;
}

/** Archivos de `dir` que traen alguno de los `secretos`, tal cual o en base64. */
export function archivosConSecretos(dir, secretos) {
  const agujas = secretos.filter(s => s && s.length >= 8).flatMap(s => [s, Buffer.from(s).toString('base64').replace(/=+$/, '').slice(0, -1)]);
  if (!agujas.length) throw new FallaGuarda('No hay secretos que buscar.');
  return fs
    .readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter(e => e.isFile())
    .map(e => path.join(e.parentPath ?? e.path, e.name))
    .filter(f => {
      const b = fs.readFileSync(f);
      return agujas.some(a => b.includes(a)) || /sb_secret_|eyJ[\w-]{10,}\.eyJ[\w-]{10,}\.[\w-]{20,}/.test(b.toString('latin1'));
    })
    .map(f => path.relative(dir, f));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [orden, dir] = process.argv.slice(2);
  try {
    if (!esDestinoLocal(process.env)) throw new FallaGuarda('Falta CE_E2E_DESTINO=local: esto nunca corre contra un proyecto real.');
    if (orden === '--preparar') preparar();
    else if (orden === '--instalar') instalar();
    else if (orden === '--cuentas') await cuentas();
    else if (orden === '--revisar-artefactos' && dir) {
      const e = process.env;
      const secretos = [...CUENTAS.flatMap(c => [e[c.secreto], c.totp && e[c.totp]]), (/:([^:@/]+)@/.exec(e.CE_PRUEBA_BD_URL || '') || [])[1]];
      const malos = fs.existsSync(dir) ? archivosConSecretos(dir, secretos) : [];
      if (malos.length) {
        for (const m of malos) fs.rmSync(path.join(dir, m));
        throw new Error(`Traían una clave o una sesión y se quitaron del artefacto: ${malos.join(', ')}`);
      }
      console.log('Ningún resultado trae contraseñas, el segundo factor, claves secretas ni sesiones.');
    } else throw new Error('Use --preparar, --instalar, --cuentas o --revisar-artefactos <carpeta>.');
  } catch (e) {
    console.log(`::error title=Supabase local::${e.message.replace(/\n/g, ' ')}`);
    console.error(e.message);
    process.exit(1);
  }
}
