/* ENSAYO DE RECUPERACIÓN EN OTRO SERVIDOR (docs/backend/ENSAYO_RECUPERACION.md; L-05 y L-37), con datos ficticios y dentro
   del runner de GitHub: .github/workflows/ensayo-recuperacion.yml. Nunca habla con los proyectos reales.
     node tests/recuperacion/ensayo.mjs trasladadas   las cuentas se exportaron cuando el origen aún existía
     node tests/recuperacion/ensayo.mjs recreadas     el origen se perdió: solo quedan la copia diaria y los archivos
   1. Enciende una Supabase, la instala como producción, le pone cuentas, datos y archivos, y hace la copia con la función
      respaldo REAL, cifrada con una frase de esta corrida.
   2. Borra ese servidor con sus discos.
   3. Enciende otro vacío y lo recupera con los programas del repositorio, midiendo cada paso.
   4. Compara con lo anotado antes: conteos, huellas por tabla, auditoría, cuentas, archivos y lo que ve cada rol. */
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CUENTAS, FallaGuarda, codigoTotp, esDestinoLocal, pdfFicticio, segundosRestantes, sha256 } from '../e2e/app-real/comun.mjs';
import * as local from '../e2e/app-real/supabase-local.mjs';
import { BLOQUEO } from '../../supabase/functions/gestion-cuentas/reglas.js';
import { cabeceras, descargarCopia, listar } from '../../scripts/copia-externa.mjs';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const DESTINO = path.join(RAIZ, 'build', 'recuperacion-destino');
/** La copia, los archivos y las cuentas exportadas: no se suben como artefacto. */
const GUARDADO = path.join(RAIZ, 'build', 'recuperacion-guardado');
export const PROYECTO_ORIGEN = 'ce-e2e'; // el de supabase-local/config.jsonc
export const PROYECTO_DESTINO = 'ce-recuperacion';
export const MODOS = ['trasladadas', 'recreadas'];

const exigir = (c, m) => {
  if (!c) throw new Error(m);
};
const claveNueva = (prefijo = '') => {
  const c = prefijo + local.claveAlAzar();
  local.ocultar(c);
  return c;
};

/** Ejecuta una orden y devuelve su salida. Con `falla: true` se espera que falle, y devuelve el error. */
function orden(programa, args, { env = {}, entrada, que = programa, falla = false } = {}) {
  const r = spawnSync(programa, args, { cwd: RAIZ, input: entrada, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, env: { ...process.env, ...env } });
  if (r.error) throw r.error;
  const limpio = t => t.replace(/(eyJ|sb_secret_)[\w.-]+/g, '(oculto)').trim();
  if (falla) {
    exigir(r.status !== 0, `${que}: debía fallar y no falló.`);
    return limpio(r.stderr);
  }
  if (r.status !== 0) throw new Error(`${que} (salida ${r.status}): ${limpio(r.stderr || r.stdout).slice(-1500)}`);
  return r.stdout.trim();
}
/** psql contra la base encendida en este equipo, como `postgres` (el usuario del SQL Editor). Solo valores, sin encabezado. */
const psql = (args, que, entrada) =>
  orden('psql', ['-X', '-q', '-At', '-F', '|', '-v', 'ON_ERROR_STOP=1', '-h', '127.0.0.1', '-p', String(local.PUERTOS.bd), '-U', 'postgres', '-d', 'postgres', ...args], {
    entrada,
    que,
    env: { PGPASSWORD: 'postgres', PGCLIENTENCODING: 'UTF8' }
  });
const sql = (texto, que = 'consulta') => psql([], que, texto);
const archivoSql = f => psql(['-f', path.resolve(RAIZ, f)], path.basename(f));

/** Consulta que da `tabla|filas|huella` de cada tabla, solo con las columnas indicadas (el destino puede tener más). */
export function sqlHuellas(columnas) {
  const lit = x => `'${x.replace(/'/g, "''")}'`;
  const una = ([t, cs]) => `select ${lit(t)}, count(*), md5(coalesce(string_agg(x, '#' order by x), '')) from (
  select (select jsonb_object_agg(e.key, e.value) from jsonb_each(to_jsonb(t)) e where e.key = any(array[${cs.map(lit).join(', ')}]))::text as x
    from public."${t}" t) s`;
  return Object.entries(columnas).map(una).join('\nunion all\n') + '\norder by 1;';
}
/** Líneas que no están en los dos listados. */
export function diferencias(antes, despues) {
  return [...antes.filter(x => !despues.includes(x)).map(x => 'antes ' + x), ...despues.filter(x => !antes.includes(x)).map(x => 'después ' + x)];
}

// --- Servidores ------------------------------------------------------------------------------------------------------
/** Carpeta de una Supabase local con las dos funciones y sus secretos (functions/.env, que lee la CLI). */
export function prepararServidor(carpeta, proyecto, secretos) {
  const dir = path.join(carpeta, 'supabase');
  const conf = JSON.parse(fs.readFileSync(path.join(RAIZ, 'tests/e2e/app-real/supabase-local/config.jsonc'), 'utf8').replace(/^\s*\/\/.*$/gm, ''));
  conf.project_id = proyecto;
  conf.functions.respaldo = { verify_jwt: false };
  fs.mkdirSync(path.join(dir, 'functions'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'config.jsonc'), JSON.stringify(conf, null, 2));
  for (const f of ['respaldo', 'gestion-cuentas']) fs.cpSync(path.join(RAIZ, 'supabase/functions', f), path.join(dir, 'functions', f), { recursive: true });
  const env = Object.entries(secretos).map(([k, v]) => `${k}="${v}"\n`);
  fs.writeFileSync(path.join(dir, 'functions', '.env'), env.join(''), { mode: 0o600 });
}
const encender = carpeta =>
  orden('supabase', ['start', '--workdir', carpeta, '-x', 'studio,postgres-meta,realtime,logflare,vector,imgproxy'], { que: 'supabase start' });
function destruir(carpeta, proyecto) {
  orden('supabase', ['stop', '--workdir', carpeta, '--no-backup'], { que: 'supabase stop' });
  const queda = [orden('docker', ['volume', 'ls', '-q']), orden('docker', ['ps', '-a', '--format', '{{.Names}}'])].join('\n').split('\n');
  exigir(!queda.some(x => x.includes(proyecto)), 'El servidor de origen no se borró del todo: ' + queda.join(', '));
}

// --- API -------------------------------------------------------------------------------------------------------------
async function api(claves, metodo, ruta, { token, cuerpo, clave = claves.publicable, extra = {} } = {}) {
  const r = await fetch(claves.url + ruta, {
    method: metodo,
    headers: { apikey: clave, ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(cuerpo ? { 'Content-Type': 'application/json' } : {}), ...extra },
    body: cuerpo && JSON.stringify(cuerpo)
  });
  const b = Buffer.from(await r.arrayBuffer());
  let j = null;
  try {
    j = JSON.parse(b.toString('utf8'));
  } catch {
    /* no es JSON */
  }
  return { status: r.status, j, b, rango: r.headers.get('content-range') };
}
const rutaUrl = r => r.split('/').map(encodeURIComponent).join('/');
const ingresar = (claves, email, password) => api(claves, 'POST', '/auth/v1/token?grant_type=password', { cuerpo: { email, password } });

/** Sesión con segundo factor (aal2), con la semilla que la persona tiene en su app autenticadora. */
async function segundoFactor(claves, sesion, semilla) {
  const f = (sesion.user?.factors ?? []).find(x => x.factor_type === 'totp' && x.status === 'verified');
  exigir(f, 'La cuenta del Super administrador no tiene segundo factor.');
  const token = sesion.access_token;
  if (segundosRestantes() < 6) await new Promise(ok => setTimeout(ok, (segundosRestantes() + 1) * 1000));
  const c = await api(claves, 'POST', `/auth/v1/factors/${f.id}/challenge`, { token, cuerpo: {} });
  const v = await api(claves, 'POST', `/auth/v1/factors/${f.id}/verify`, { token, cuerpo: { challenge_id: c.j?.id, code: codigoTotp(semilla) } });
  exigir(v.status === 200, `El código del segundo factor no sirvió: ${v.status}.`);
  return v.j.access_token;
}
/** Contraseña nueva como quien usa «¿Olvidó su contraseña?», sin el correo: el enlace se pide con la clave de servicio. */
async function ponerContrasena(claves, email, password) {
  const g = await api(claves, 'POST', '/auth/v1/admin/generate_link', { clave: claves.secreta, cuerpo: { type: 'recovery', email } });
  exigir(g.j?.hashed_token, `No se generó el enlace de recuperación: ${g.status}.`);
  const v = await api(claves, 'POST', '/auth/v1/verify', { cuerpo: { type: 'recovery', token_hash: g.j.hashed_token } });
  exigir(v.j?.access_token, `El enlace de recuperación no abrió sesión: ${v.status}.`);
  const p = await api(claves, 'PUT', '/auth/v1/user', { token: v.j.access_token, cuerpo: { password } });
  exigir(p.status === 200, `No se pudo poner la contraseña: ${p.status} ${p.j?.msg || ''}.`);
}
const TABLAS_VISTAS = ['requerimientos', 'historico_requerimientos', 'directorio', 'pm_planes', 'pm_acciones', 'archivo_documentos'];
/** Entra con cada rol y cuenta lo que le muestra la API (con RLS). Devuelve las sesiones y los conteos. */
async function verPorRol(claves, variables) {
  const tokens = {}, visto = {};
  for (const c of CUENTAS.filter(x => x.clave !== 'objetivo')) {
    const s = await ingresar(claves, c.correo, variables[c.secreto]);
    exigir(s.status === 200, `${c.clave} no pudo ingresar: ${s.status}.`);
    const token = c.totp ? await segundoFactor(claves, s.j, variables[c.totp]) : s.j.access_token;
    tokens[c.clave] = token;
    visto[c.clave] = [];
    for (const t of TABLAS_VISTAS) {
      const r = await api(claves, 'GET', `/rest/v1/${t}?select=id&limit=1`, { token, extra: { Prefer: 'count=exact' } });
      exigir(r.status === 200 || r.status === 206, `${c.clave} no leyó ${t}: ${r.status}.`);
      visto[c.clave].push(Number(r.rango.split('/')[1]));
    }
  }
  return { tokens, visto };
}

// --- Datos y copia del origen ----------------------------------------------------------------------------------------
/** 25 archivos ficticios de unos 200 KB, subidos por la API y ligados a su registro. */
async function subirArchivos(claves) {
  const sube = async (deposito, ruta) => {
    const b = Buffer.concat([pdfFicticio('ENSAYO ' + ruta), Buffer.from('%' + crypto.randomBytes(100000).toString('hex') + '\n')]);
    const r = await fetch(`${claves.url}/storage/v1/object/${deposito}/${rutaUrl(ruta)}`, {
      method: 'POST',
      headers: { ...cabeceras(claves.secreta), 'Content-Type': 'application/pdf' },
      body: b
    });
    exigir(r.ok, `No se subió ${deposito}/${ruta}: ${r.status}`);
    return `'${ruta}', '${sha256(b)}'`;
  };
  const cambios = ["select set_config('pm.interno', '1', true);"];
  const cerrados = sql("select id from public.requerimientos where estado = 'cerrado' order by radicado limit 19;").split('\n');
  for (const id of cerrados)
    cambios.push(`update public.requerimientos set (soporte_path, soporte_hash) = (select ${await sube('soportes', `${id}/soporte ficticio.pdf`)}) where id = '${id}';`);
  cambios.push(`update public.pm_avances set (soporte_path, soporte_hash) = (select ${await sube('soportes', 'avances/avance ficticio.pdf')});`);
  for (let i = 1; i <= 5; i++)
    cambios.push(`insert into public.archivo_documentos (plan_id, tipo, nombre, mime, path, sha256)
      select id, 'otro', 'Documento ficticio ${i}', 'application/pdf', ${await sube('archivo', `planes/2026/documento-${i}.pdf`)} from public.pm_planes limit 1;`);
  sql(`begin;\n${cambios.join('\n')}\ncommit;`, 'ligar los archivos');
}
async function hacerCopia(claves, cron) {
  const r = await api(claves, 'POST', '/functions/v1/respaldo', { extra: { 'x-cron-clave': cron }, cuerpo: {} });
  exigir(r.status === 200 && r.j?.ok && r.j.formato === 3 && r.j.cifrada === true, `La función respaldo respondió ${r.status}: ${r.b.toString('utf8').slice(0, 600)}`);
  return r.j;
}
/** «deposito/ruta huella» de cada archivo guardado. */
async function huellasArchivos(claves) {
  const salida = [];
  for (const dep of ['soportes', 'archivo'])
    for (const { ruta } of await listar(claves.url, claves.secreta, dep)) {
      const r = await fetch(`${claves.url}/storage/v1/object/${dep}/${rutaUrl(ruta)}`, { headers: cabeceras(claves.secreta) });
      exigir(r.ok, `No se leyó ${dep}/${ruta}: ${r.status}`);
      salida.push(`${dep}/${ruta} ${sha256(Buffer.from(await r.arrayBuffer()))}`);
    }
  return salida;
}

// --- El ensayo -------------------------------------------------------------------------------------------------------
async function ensayo(modo) {
  exigir(MODOS.includes(modo), `Use uno de: ${MODOS.join(', ')}.`);
  if (process.env.GITHUB_ACTIONS !== 'true' || !esDestinoLocal(process.env)) throw new FallaGuarda('Solo corre en GitHub Actions y con CE_E2E_DESTINO=local.');
  const salida = process.env.CE_SALIDA;
  fs.mkdirSync(salida, { recursive: true });
  fs.mkdirSync(GUARDADO, { recursive: true, mode: 0o700 });
  const titulo = t => console.log(`\n== ${t}`);

  titulo('1. Servidor de origen, instalado como producción');
  const frase = claveNueva('frase desechable '), cron = claveNueva();
  prepararServidor(local.CARPETA, PROYECTO_ORIGEN, { RESPALDO_CLAVE: frase, RESUMEN_CLAVE: cron });
  encender(local.CARPETA);
  local.instalar();
  const variables = await local.cuentas();
  const origen = local.clavesLocales();
  archivoSql('tests/sql/datos_ficticios_respaldo.sql');
  archivoSql('tests/recuperacion/datos_ficticios.sql');
  await subirArchivos(origen);
  // Una persona retirada: perfil inactivo e ingreso bloqueado, como la deja «Desactivar»
  const retirada = await api(origen, 'POST', '/auth/v1/admin/users', {
    clave: origen.secreta,
    cuerpo: { email: 'ensayo.retirada@ficticio.test', password: claveNueva(), email_confirm: true, ban_duration: BLOQUEO }
  });
  exigir(retirada.j?.id, `No se creó la cuenta retirada: ${retirada.status}.`);
  // Lo que se guarda fuera del servidor además de la frase: la clave de los celulares (script 42)
  const claveCelular = sql("select decrypted_secret from vault.decrypted_secrets where name = 'ce_clave_celular';");
  local.ocultar(claveCelular);

  titulo('2. Lo que hay antes, y la copia');
  const porRol = (await verPorRol(origen, variables)).visto;
  const cuentasJson = path.join(GUARDADO, 'cuentas_ensayo.json');
  if (modo === 'trasladadas') fs.writeFileSync(cuentasJson, archivoSql('scripts/trasladar-cuentas/exportar.sql') + '\n', { mode: 0o600 });
  const columnas = JSON.parse(
    sql(`select json_object_agg(table_name, cs) from (select c.table_name, json_agg(c.column_name) cs
      from information_schema.columns c join information_schema.tables t using (table_schema, table_name)
      where c.table_schema = 'public' and t.table_type = 'BASE TABLE' group by 1) x;`)
  );
  const antes = {
    tablas: sql(sqlHuellas(columnas)).split('\n'),
    auditoria: archivoSql('tests/sql/verificar_respaldo.sql'),
    cuentas: archivoSql('scripts/trasladar-cuentas/verificar.sql').split('|'),
    archivos: await huellasArchivos(origen)
  };
  const [contacto, celular] = sql('select id, telefono from public.directorio where telefono_cifrado is not null order by id limit 1;').split('|');
  const copia = await hacerCopia(origen, cron);
  // Las tablas que existen en el origen: como producción, sin pm_avisos (la función la cuenta con 0 filas)
  const nTablas = Object.keys(columnas).length;
  exigir(copia.conteo.pm_avisos === 0 && Object.keys(copia.conteo).length === nTablas + 1, 'La copia no trae todas las tablas del origen.');
  console.log(`Función respaldo: ${copia.archivo}, formato 3, cifrada, ${copia.registros} registros en ${nTablas} tablas, ${copia.kb} KB.`);
  await descargarCopia(origen.url, origen.secreta, GUARDADO);
  const archivoCopia = path.join(GUARDADO, 'datos', copia.archivo);

  titulo('3. Se pierde el servidor de origen');
  destruir(local.CARPETA, PROYECTO_ORIGEN);
  // fetch reutiliza conexiones: sin esta pausa, la primera petición al servidor nuevo saldría por una del servidor borrado
  await new Promise(ok => setTimeout(ok, 1000));
  console.log(`Contenedores y discos borrados. Quedan la copia cifrada, los archivos, la frase, la clave de los celulares${modo === 'trasladadas' ? ' y el archivo de cuentas' : ''}.`);

  titulo('4. Recuperación en un servidor nuevo');
  const tiempos = [];
  const medir = async (que, f) => {
    const t = Date.now();
    const r = await f();
    tiempos.push([que, (Date.now() - t) / 1000]);
    console.log(`${que}: ${tiempos.at(-1)[1].toFixed(1)} s`);
    return r;
  };
  const frase2 = claveNueva('otra frase desechable '), cron2 = claveNueva();
  await medir('Encender la Supabase nueva, con sus funciones', () => {
    prepararServidor(DESTINO, PROYECTO_DESTINO, { RESPALDO_CLAVE: frase2, RESUMEN_CLAVE: cron2 });
    encender(DESTINO);
  });
  const destino = local.clavesLocales(DESTINO);
  exigir(
    sql("select (select count(*) from auth.users) + (select count(*) from storage.objects) + (select count(*) from pg_tables where schemaname = 'public');") === '0',
    'El servidor nuevo no está vacío.'
  );
  await medir('Instalar la base (00) y el cifrado del celular (42)', () => {
    const [tablas, funciones] = archivoSql('supabase/00_instalar_todo.sql').split('\n').at(-1).split('|');
    exigir(tablas === '0' && funciones === 't', 'La verificación del 00 no salió bien.');
    sql(`select vault.create_secret('${claveCelular}', 'ce_clave_celular') is not null;`, 'clave del celular en Vault');
    const v = archivoSql('supabase/42_cifrado_celular.sql').split('\n').at(-1).split('|');
    exigir(v.length > 5 && v.every(x => x === 't'), 'La verificación del 42 no salió bien: ' + v.join('|'));
  });
  const servicio = { SUPABASE_SERVICE_ROLE_KEY: destino.secreta };
  await medir(modo === 'trasladadas' ? 'Cuentas, del archivo exportado' : 'Cuentas, recreadas desde la copia', () => {
    if (modo === 'recreadas')
      return console.log(orden('node', ['scripts/trasladar-cuentas/recrear-desde-copia.mjs', archivoCopia, '--url', destino.url], { env: { ...servicio, RESPALDO_CLAVE: frase } }));
    const listo = path.join(GUARDADO, 'importar-listo.sql');
    console.log(orden('node', ['scripts/trasladar-cuentas/armar-importar.mjs', cuentasJson, '--salida', listo]).split('\n')[0]);
    archivoSql(listo);
  });
  const restaurar = path.join(GUARDADO, 'restaurar.sql');
  const generar = (archivo, clave, falla) =>
    orden('node', ['scripts/restaurar-respaldo.mjs', archivo, '--salida', restaurar], { env: { RESPALDO_CLAVE: clave }, falla });
  const alterada = path.join(GUARDADO, 'alterada.json.gz');
  const bytes = fs.readFileSync(archivoCopia);
  bytes[bytes.length >> 1] ^= 1;
  fs.writeFileSync(alterada, bytes);
  const rechazos = [generar(archivoCopia, frase2, true), generar(alterada, frase, true)];
  exigir(rechazos.every(x => /No se pudo descifrar/.test(x)) && !fs.existsSync(restaurar), 'La copia alterada o con otra frase debía rechazarse sin escribir nada.');
  console.log('Con otra frase o con un bit cambiado, la copia no se abre.');
  await medir('Datos: abrir la copia y ejecutar restaurar.sql', () => {
    console.log(generar(archivoCopia, frase));
    archivoSql(restaurar);
  });
  await medir('Archivos: comprobar huellas y subirlos', () => {
    const args = ['scripts/restaurar-archivos.mjs', path.join(GUARDADO, 'archivos')];
    console.log(orden('node', [...args, '--prueba']).split('\n').at(-1));
    console.log(orden('node', [...args, '--url', destino.url], { env: servicio }).split('\n').at(-1));
  });
  const nuevas = { ...variables };
  if (modo === 'recreadas')
    await medir('Contraseñas nuevas y segundo factor del administrador', async () => {
      for (const c of CUENTAS) {
        nuevas[c.secreto] = claveNueva();
        await ponerContrasena(destino, c.correo, nuevas[c.secreto]);
      }
      const semilla = path.join(process.env.RUNNER_TEMP, 'totp-nuevo');
      orden('node', ['tests/e2e/app-real/inscribir-totp.mjs', semilla], { env: { ...nuevas, CE_PRUEBA_URL: destino.url, CE_PRUEBA_CLAVE_PUBLICABLE: destino.publicable } });
      const { totp } = CUENTAS.find(c => c.totp);
      nuevas[totp] = fs.readFileSync(semilla, 'utf8').trim();
      fs.rmSync(semilla);
      local.ocultar(nuevas[totp]);
    });

  titulo('5. Comprobaciones en el servidor recuperado');
  const pruebas = [];
  const comprobar = async (que, f) => {
    let detalle, bien = true;
    try {
      detalle = await f();
    } catch (e) {
      bien = false;
      detalle = e.message;
    }
    pruebas.push({ que, bien, detalle: detalle || '' });
    console.log(`${bien ? 'OK   ' : 'FALLA'} ${que}${detalle ? ': ' + detalle : ''}`);
  };
  await comprobar('Conteo y huella de cada tabla, iguales', () => {
    const d = diferencias(antes.tablas, sql(sqlHuellas(columnas)).split('\n'));
    exigir(!d.length, d.join(' · '));
    const filas = antes.tablas.map(l => Number(l.split('|')[1]));
    exigir(filas.length === nTablas && filas.filter(Boolean).length >= 10, `Se compararon ${filas.length} tablas, ${filas.filter(Boolean).length} con datos.`);
    return `${filas.length} tablas, ${filas.reduce((n, f) => n + f, 0)} filas`;
  });
  await comprobar('Auditoría íntegra y con las mismas huellas (verificar_respaldo.sql)', () => {
    const despues = archivoSql('tests/sql/verificar_respaldo.sql');
    exigir(despues === antes.auditoria, `antes ${antes.auditoria} · después ${despues}`);
    const [n, distintas, rotos] = despues.split('|');
    exigir(Number(n) > 200 && distintas === '0' && rotos === '0', despues);
    return `${n} registros, 0 huellas distintas, 0 eslabones rotos`;
  });
  await comprobar('Cada cuenta con su perfil y sus autorías (verificar.sql)', () => {
    const d = archivoSql('scripts/trasladar-cuentas/verificar.sql').split('|');
    exigir(d[2] === '0' && d[3] === '0' && d[6] === '0' && Number(d[4]) > 200, `perfiles sin cuenta ${d[2]}, cuentas sin perfil ${d[3]}, autorías sin cuenta ${d[6]} de ${d[4]}`);
    // Recreadas: cambian la huella de contraseñas y la del factor (columnas 10 y 11); lo demás debe ser igual
    const mal = d.map((_, i) => i + 1).filter(i => antes.cuentas[i - 1] !== d[i - 1] && !(modo === 'recreadas' && [10, 11].includes(i)));
    exigir(!mal.length, 'cambian las columnas ' + mal.join(', '));
    return `${d[0]} cuentas, ${d[4]} autorías, 0 huérfanas`;
  });
  await comprobar('Archivos iguales, uno por uno (SHA-256)', async () => {
    const d = diferencias(antes.archivos, await huellasArchivos(destino));
    exigir(!d.length && antes.archivos.length === 25, d.slice(0, 4).join(' · ') || `${antes.archivos.length} archivos`);
    return `${antes.archivos.length} archivos`;
  });
  let tokens = {};
  await comprobar(`Los 5 roles ingresan con ${modo === 'trasladadas' ? 'su misma contraseña y el mismo segundo factor' : 'contraseña nueva'} y ven lo mismo que antes`, async () => {
    const r = await verPorRol(destino, nuevas);
    tokens = r.tokens;
    exigir(JSON.stringify(r.visto) === JSON.stringify(porRol), `antes ${JSON.stringify(porRol)} · después ${JSON.stringify(r.visto)}`);
    exigir(r.visto.enlace[0] > 0 && r.visto.enlace[0] < r.visto.ci[0], 'El enlace debía ver solo lo de su dependencia.');
    return 'requerimientos que ve cada uno: ' + Object.entries(r.visto).map(([k, v]) => `${k} ${v[0]}`).join(', ');
  });
  await comprobar('Una contraseña equivocada no entra', async () => {
    const s = await ingresar(destino, 'e2e.ci@ficticio.test', 'equivocada1234');
    exigir(s.status === 400 && !s.j?.access_token, `respondió ${s.status}`);
  });
  await comprobar('Quien estaba retirado sigue sin poder entrar, ni con una contraseña correcta', async () => {
    const password = claveNueva();
    const p = await api(destino, 'PUT', '/auth/v1/admin/users/' + retirada.j.id, { clave: destino.secreta, cuerpo: { password } });
    exigir(p.status === 200, `no se pudo preparar: ${p.status}`);
    const s = await ingresar(destino, 'ensayo.retirada@ficticio.test', password);
    exigir(!s.j?.access_token && s.j?.error_code === 'user_banned', `respondió ${s.status} ${s.j?.error_code || ''}`);
    exigir(sql("select activo from public.profiles where email = 'ensayo.retirada@ficticio.test';") === 'f', 'su perfil quedó activo');
  });
  await comprobar('Control Interno abre un PDF recuperado; el enlace no abre uno ajeno', async () => {
    const [ruta, huella] = sql(`select soporte_path, soporte_hash from public.requerimientos where soporte_path is not null
      and dependencia_id <> (select dependencia_id from public.profiles where email = 'e2e.enlace@ficticio.test') order by radicado limit 1;`).split('|');
    const abrir = quien => api(destino, 'GET', '/storage/v1/object/authenticated/soportes/' + rutaUrl(ruta), { token: tokens[quien] });
    const ci = await abrir('ci');
    exigir(ci.status === 200 && sha256(ci.b) === huella, `Control Interno: ${ci.status}`);
    const enlace = await abrir('enlace');
    exigir(enlace.status >= 400 && enlace.status < 500, `el enlace: ${enlace.status}`);
  });
  await comprobar('Los celulares cifrados se leen con la clave guardada aparte', async () => {
    const r = await api(destino, 'POST', '/rest/v1/rpc/telefono_de', { token: tokens.ci, cuerpo: { p_tabla: 'directorio', p_id: Number(contacto) } });
    exigir(r.status === 200 && r.j === celular, `respondió ${r.status}`);
  });
  await comprobar('El Super administrador verifica la cadena de auditoría desde la API', async () => {
    const r = await api(destino, 'POST', '/rest/v1/rpc/verificar_cadena_auditoria', { token: tokens.admin, cuerpo: {} });
    const texto = JSON.stringify(r.j) || '';
    exigir(r.status === 200 && /"ok":\s*true/.test(texto), `${r.status} ${texto.slice(0, 200)}`);
  });
  await comprobar('Los daños provocados se notan: una fila, un eslabón, un rol, una cuenta y un archivo', async () => {
    // Cada daño va dentro de una transacción que se deshace (sin disparadores, para que nada lo corrija ni lo impida)
    const dentro = (dano, consulta) => sql(`begin;\nset local session_replication_role = replica;\n${dano}\n${consulta}\nrollback;`, 'daño provocado');
    const huellas = () => sqlHuellas(columnas);
    const tablasCon = d => [...new Set(d.map(x => x.split(' ')[1].split('|')[0]))].sort().join(',');
    const notados = [];
    let d = diferencias(antes.tablas, dentro("update public.requerimientos set asunto = asunto || ' (dañado)' where radicado = (select min(radicado) from public.requerimientos);", huellas()).split('\n'));
    exigir(tablasCon(d) === 'requerimientos', 'una fila cambiada: ' + (tablasCon(d) || 'no se notó'));
    notados.push('fila');
    const [, distintas, rotos] = dentro('update public.audit_log set prev_hash = repeat(\'f\', 64) where id = (select max(id) from public.audit_log);', fs.readFileSync(path.join(RAIZ, 'tests/sql/verificar_respaldo.sql'), 'utf8')).split('|');
    exigir(Number(distintas) + Number(rotos) > 0, `un eslabón cambiado no se notó (${distintas} y ${rotos})`);
    notados.push(`eslabón (${rotos} roto)`);
    d = diferencias(antes.tablas, dentro("update public.profiles set rol = case when rol = 'enlace' then 'secretario' else 'enlace' end where email = 'e2e.enlace@ficticio.test';", huellas()).split('\n'));
    exigir(tablasCon(d) === 'profiles', 'un rol cambiado: ' + (tablasCon(d) || 'no se notó'));
    notados.push('rol');
    const c = dentro("delete from auth.users where email = 'e2e.enlace@ficticio.test';", fs.readFileSync(path.join(RAIZ, 'scripts/trasladar-cuentas/verificar.sql'), 'utf8')).split('|');
    exigir(c[2] === '1' && c[0] !== antes.cuentas[0], `una cuenta borrada: perfiles sin cuenta ${c[2]}, cuentas ${c[0]}`);
    notados.push('cuenta');
    // El archivo sí se cambia de verdad y después se devuelve el original de la copia
    // Cada línea es «depósito/ruta huella» y la ruta puede tener espacios: la huella va después del último
    const depRuta = antes.archivos[0].slice(0, antes.archivos[0].lastIndexOf(' '));
    const [dep, ...partes] = depRuta.split('/');
    const original = fs.readFileSync(path.join(GUARDADO, 'archivos', dep, ...partes));
    const poner = async b => {
      const r = await fetch(`${destino.url}/storage/v1/object/${dep}/${rutaUrl(partes.join('/'))}`, { method: 'POST', headers: { ...cabeceras(destino.secreta), 'Content-Type': 'application/pdf', 'x-upsert': 'true' }, body: b });
      exigir(r.ok, `no se pudo escribir ${depRuta}: ${r.status}`);
    };
    await poner(Buffer.concat([original, Buffer.from('dañado')]));
    d = diferencias(antes.archivos, await huellasArchivos(destino));
    exigir(d.length === 2 && d.every(x => x.includes(depRuta)), 'un archivo cambiado: ' + (d.join(' · ') || 'no se notó'));
    await poner(original);
    notados.push('archivo');
    // Y todo quedó como estaba
    exigir(!diferencias(antes.tablas, sql(huellas()).split('\n')).length, 'una transacción no se deshizo');
    exigir(!diferencias(antes.archivos, await huellasArchivos(destino)).length, 'el archivo original no volvió');
    return 'notados: ' + notados.join(', ') + '; después, todo igual';
  });
  await comprobar('Se puede seguir trabajando: los consecutivos y la auditoría continúan', () => {
    const r = sql(`create temporary table m as select (select max(id) from public.historico_requerimientos) as h, (select max(id) from public.audit_log) as a;
      insert into public.historico_requerimientos (vigencia, radicacion_ente, ente, organismo, asunto, oportunidad) select 2026, 'DESPUES', 'Ente ficticio', nombre, 'ENSAYO', 'Pendiente en término' from public.dependencias limit 1;
      update public.requerimientos set asunto = asunto || ' (después)' where radicado = '2026ZZ00000001';
      select (select max(id) from public.historico_requerimientos) = h + 1, (select max(id) from public.audit_log) > a from m;`);
    exigir(r === 't|t', `consecutivo y auditoría: ${r}`);
    const [, distintas, rotos] = archivoSql('tests/sql/verificar_respaldo.sql').split('|');
    exigir(distintas === '0' && rotos === '0', 'la cadena se rompió al escribir');
  });
  await comprobar('El servidor nuevo hace su propia copia cifrada', async () => {
    const c = await hacerCopia(destino, cron2);
    return `${c.registros} registros, ${c.kb} KB`;
  });

  // --- Resultado ---
  const total = tiempos.reduce((n, t) => n + t[1], 0);
  const fallas = pruebas.filter(p => !p.bien);
  const resumen = `${pruebas.length - fallas.length} de ${pruebas.length} comprobaciones correctas. Tiempo de máquina: ${total.toFixed(0)} s.`;
  const md = `### Ensayo de recuperación · cuentas ${modo}

Copia: ${copia.registros} registros en ${nTablas} tablas (${copia.kb} KB, cifrada) y ${antes.archivos.length} archivos.

| Paso | Segundos |
|---|---|
${tiempos.map(([q, s]) => `| ${q} | ${s.toFixed(1)} |`).join('\n')}
| **Total de máquina** | **${total.toFixed(1)}** |

| Comprobación | Resultado |
|---|---|
${pruebas.map(p => `| ${p.que} | ${p.bien ? 'OK' : 'FALLA'}${p.detalle ? '. ' + p.detalle.replace(/\|/g, '/') : ''} |`).join('\n')}

**${resumen}**
`;
  fs.writeFileSync(path.join(salida, 'resultado.md'), md);
  fs.writeFileSync(path.join(salida, 'tablas.txt'), antes.tablas.join('\n') + '\n');
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, md);
  const secretos = [frase, frase2, cron, cron2, claveCelular, ...CUENTAS.flatMap(c => [variables, nuevas].flatMap(v => [v[c.secreto], c.totp && v[c.totp]]))];
  const sucios = local.archivosConSecretos(salida, secretos);
  for (const s of sucios) fs.rmSync(path.join(salida, s));
  exigir(!sucios.length, 'Un resultado traía una clave y se borró: ' + sucios.join(', '));
  console.log('\n' + resumen);
  exigir(!fallas.length, 'Fallaron: ' + fallas.map(f => f.que).join('; '));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  ensayo(process.argv[2]).catch(e => {
    console.log(`::error title=Ensayo de recuperación::${e.message.replace(/\r?\n/g, ' ')}`);
    console.error(e.message);
    process.exit(1);
  });
