/* Traslado de las cuentas de acceso a otro servidor CONSERVANDO los uuid (scripts/trasladar-cuentas), en PostgreSQL real
   (PGlite), sin Supabase, sin red y con cuentas ficticias (@ficticio.test). Responde al problema de
   docs/datic/INSTALACION_Y_MIGRACION.md §5.2: profiles.id es llave de auth.users (supabase/01_schema.sql:46) y 17 columnas
   más guardan el uuid de quien actuó; la cadena SHA-256 de audit_log incluye ese uuid (01_schema.sql:168-176, :185).

   Qué ejecuta de verdad: supabase/00_instalar_todo.sql, scripts/trasladar-cuentas/exportar.sql, armar-importar.mjs (como
   módulo y por consola), importar.sql armado, verificar.sql, esquema_minimo_sin_supabase.sql, supabase/23 (respaldo_lote)
   y scripts/restaurar-respaldo.mjs con el SQL que genera. Qué SIMULA: el esquema auth de Supabase (auth.users con
   columnas generadas y códigos pendientes, auth.identities, auth.mfa_factors con sus tipos enum, auth.sessions y
   auth.refresh_tokens), escrito a partir de la documentación de Supabase; sus columnas exactas en un proyecto real están
   POR VERIFICAR en el ensayo con DATIC (importar.sql solo usa las columnas que existan en el destino).

   Casos:
     ORIGEN  : 5 cuentas (contraseñas de ejemplo con bcrypt; una con un vector de prueba público), factores TOTP,
               sesiones, perfiles con rol y actividad con autoría y auditoría.
     A       : destino con el esquema auth simulado de Supabase (y una columna de más): cuentas → datos → verificación
               idéntica al origen; contraseñas y segundo factor siguen validando; importar dos veces no cambia nada.
     B       : destino SIN Supabase (esquema mínimo propio): lo mismo, sin auth.identities.
     C (neg.): las cuentas se recrean por invitación (uuid nuevos): la verificación lo detecta (perfiles y autorías
               huérfanos) e importar.sql se niega a mezclar.
     D       : cada guarda de importar.sql y de armar-importar.mjs por separado, en destinos livianos (mismo uuid con otro
               correo, cuenta sobrante, otra huella, factor sin verificar, perfiles creados, conteos editados, replica
               solo en la transacción, factor de otra cuenta, metadatos con el separador).
   Se omite si no se indica CE_PGLITE (carpeta con node_modules/@electric-sql/pglite), como las demás pruebas de PGlite. */
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { RAIZ, leerScript } from './ayuda-pglite.mjs';
import { armarImportacion } from '../scripts/trasladar-cuentas/armar-importar.mjs';

const BASE = process.env.CE_PGLITE ? path.join(process.env.CE_PGLITE, 'node_modules', '@electric-sql', 'pglite', 'dist') : '';
if (!BASE || !fs.existsSync(path.join(BASE, 'index.js'))) {
  console.log('OMITIDA: traslado de cuentas conservando uuid. Falta PGlite: indique su carpeta con CE_PGLITE.');
  process.exit(0);
}
const { PGlite } = await import(pathToFileURL(path.join(BASE, 'index.js')).href);
const { pgcrypto } = await import(pathToFileURL(path.join(BASE, 'contrib', 'pgcrypto.js')).href);

let n = 0;
const eq = (real, esperado, msg) => { assert.deepStrictEqual(real, esperado, msg); n++; };
const ok = (cond, msg) => { assert.ok(cond, msg); n++; };
const num = x => (x === null || x === undefined ? null : Number(x));
const DIR = path.join(RAIZ, 'scripts', 'trasladar-cuentas');
const leer = f => fs.readFileSync(path.join(DIR, f), 'utf8');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ce-traslado-cuentas-'));
const ultima = async (db, sql) => { const r = await db.exec(sql); return r[r.length - 1].rows[0]; };

// ---------------------------------------------------------------------------------------------------------------------
// Bases: roles y esquemas que trae Supabase (igual que tests/ayuda-pglite.mjs) + esquema auth simulado o mínimo
// ---------------------------------------------------------------------------------------------------------------------
const COMUN = `
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema extensions; create schema auth; create schema storage;
  create function auth.uid() returns uuid language sql stable as $$
    select coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''),
                    nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid $$;
  create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid);
  alter table storage.objects enable row level security;
  grant usage on schema public, auth, storage, extensions to anon, authenticated, service_role;
  grant execute on function auth.uid(), auth.jwt() to anon, authenticated, service_role;`;
// SIMULACIÓN de las tablas de Supabase Auth que se trasladan y de dos que NO (sesiones y tokens de renovación)
const AUTH_SUPABASE = `
  create type auth.factor_type as enum ('totp', 'webauthn', 'phone');
  create type auth.factor_status as enum ('unverified', 'verified');
  create table auth.users (
    instance_id uuid, id uuid primary key, aud varchar(255), role varchar(255), email varchar(255),
    encrypted_password varchar(255), email_confirmed_at timestamptz, invited_at timestamptz,
    confirmation_token varchar(255), confirmation_sent_at timestamptz, recovery_token varchar(255), recovery_sent_at timestamptz,
    email_change_token_new varchar(255), email_change varchar(255), email_change_sent_at timestamptz,
    last_sign_in_at timestamptz, raw_app_meta_data jsonb, raw_user_meta_data jsonb, is_super_admin boolean,
    created_at timestamptz, updated_at timestamptz, phone text unique, phone_confirmed_at timestamptz,
    phone_change text default '', phone_change_token varchar(255) default '', phone_change_sent_at timestamptz,
    confirmed_at timestamptz generated always as (least(email_confirmed_at, phone_confirmed_at)) stored,
    email_change_token_current varchar(255) default '', email_change_confirm_status smallint default 0,
    banned_until timestamptz, reauthentication_token varchar(255) default '', reauthentication_sent_at timestamptz,
    is_sso_user boolean not null default false, deleted_at timestamptz, is_anonymous boolean not null default false);
  create unique index users_email_partial_key on auth.users (email) where is_sso_user = false;
  create table auth.identities (
    provider_id text not null, user_id uuid not null references auth.users(id) on delete cascade, identity_data jsonb not null,
    provider text not null, last_sign_in_at timestamptz, created_at timestamptz, updated_at timestamptz,
    email text generated always as (lower(identity_data ->> 'email')) stored,
    id uuid primary key default gen_random_uuid(), unique (provider_id, provider));
  create table auth.mfa_factors (
    id uuid primary key, user_id uuid not null references auth.users(id) on delete cascade, friendly_name text,
    factor_type auth.factor_type not null, status auth.factor_status not null, created_at timestamptz not null,
    updated_at timestamptz not null, secret text, phone text, last_challenged_at timestamptz, web_authn_credential jsonb);
  create table auth.sessions (id uuid primary key, user_id uuid not null references auth.users(id) on delete cascade, created_at timestamptz, aal text);
  create table auth.refresh_tokens (id bigserial primary key, token varchar(255) unique, user_id varchar(255),
    session_id uuid references auth.sessions(id) on delete cascade, revoked boolean);`;

async function nuevaBase(tipo) {
  const db = new PGlite({ extensions: { pgcrypto } });
  if (tipo === 'minimo') {
    await db.exec(leer('esquema_minimo_sin_supabase.sql'));
  } else {
    await db.exec(COMUN + AUTH_SUPABASE);
    // Un destino con una versión más nueva de Auth puede tener columnas que el origen no tiene: deben tomar su valor por defecto
    if (tipo === 'supabase+') await db.exec(`alter table auth.users add column columna_nueva_de_auth text not null default 'valor por defecto'`);
  }
  await db.exec(leerScript('00_instalar_todo.sql'));
  return db;
}
const sesion = async (db, uid, aal = 'aal2') =>
  db.query(`select set_config('request.jwt.claim.sub', $1, false), set_config('request.jwt.claims', $2, false)`,
    [uid ?? '', uid ? JSON.stringify({ sub: uid, aal, role: 'authenticated' }) : '']);

// ---------------------------------------------------------------------------------------------------------------------
// ORIGEN
// ---------------------------------------------------------------------------------------------------------------------
const P = 'Ejemplo-Ficticio-2026';
// Vector de prueba público de bcrypt (OpenBSD / crypt_blowfish): clave «U*U». Si pgcrypto lo valida, la comparación de esta
// prueba no depende solo de pgcrypto contra sí mismo.
const VECTOR = { clave: 'U*U', huella: '$2a$05$CCCCCCCCCCCCCCCCCCCCC.E5YPO9kmyuRGyh0XouQYb4YMJKvyOeW' };
const C = {
  admin: { id: '0000aaaa-0000-4000-8000-0000000000a1', email: 'admin.traslado@ficticio.test', rol: 'admin', clave: P + '-admin' },
  ci: { id: '0000aaaa-0000-4000-8000-0000000000a2', email: 'control.traslado@ficticio.test', rol: 'control_interno', clave: P + '-ci' },
  sec: { id: '0000aaaa-0000-4000-8000-0000000000a3', email: 'secretario.traslado@ficticio.test', rol: 'secretario', clave: P + '-sec' },
  enl: { id: '0000aaaa-0000-4000-8000-0000000000a4', email: 'enlace.traslado@ficticio.test', rol: 'enlace', clave: P + '-enl' },
  vec: { id: '0000aaaa-0000-4000-8000-0000000000a5', email: 'vector.traslado@ficticio.test', rol: 'enlace', clave: VECTOR.clave }
};
const SEMILLA_TOTP = 'JBSWY3DPEHPK3PXP'; // semilla de EJEMPLO (base32), no es de nadie
const origen = await nuevaBase('supabase');
eq((await origen.query(`select extensions.crypt($1, $2) = $2 as v`, [VECTOR.clave, VECTOR.huella])).rows[0].v, true,
  'pgcrypto valida el vector de prueba público de bcrypt ($2a$05$CCC…, clave U*U)');
for (const [k, c] of Object.entries(C)) {
  // Alta como la hace Auth: inserta en auth.users y el disparador on_auth_user_created crea el perfil (inactivo, enlace)
  await origen.query(`insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, invited_at,
      confirmation_token, recovery_token, email_change_token_new, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, last_sign_in_at)
    values ('00000000-0000-0000-0000-000000000000', $1, 'authenticated', 'authenticated', $2,
      case when $5 then $4 else extensions.crypt($3, extensions.gen_salt('bf', 8)) end, now() - interval '30 days', now() - interval '31 days',
      '', case when $6 then 'codigo-pendiente-de-recuperacion' else '' end, '',
      '{"provider": "email", "providers": ["email"]}', jsonb_build_object('nombre', 'Persona ficticia ' || $7::text),
      now() - interval '31 days', now() - interval '1 day', now() - interval '1 day')`,
    [c.id, c.email, c.clave, VECTOR.huella, k === 'vec', k === 'enl', k]);
  await origen.query(`insert into auth.identities (provider_id, user_id, identity_data, provider, created_at, updated_at)
    values ($1::text, $3::uuid, jsonb_build_object('sub', $1::text, 'email', $2::text, 'email_verified', true), 'email', now(), now())`, [c.id, c.email, c.id]);
}
eq(num((await origen.query(`select count(*) as c from public.profiles where not activo and rol = 'enlace'`)).rows[0].c), 5,
  'ORIGEN: el disparador creó los 5 perfiles inactivos (script 45)');
// Factores TOTP verificados (admin y control interno) y uno sin verificar (no se exporta)
await origen.exec(`insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at, secret) values
  ('0000bbbb-0000-4000-8000-0000000000f1', '${C.admin.id}', 'Celular', 'totp', 'verified', now(), now(), '${SEMILLA_TOTP}'),
  ('0000bbbb-0000-4000-8000-0000000000f2', '${C.ci.id}', 'Celular', 'totp', 'verified', now(), now(), '${SEMILLA_TOTP}'),
  ('0000bbbb-0000-4000-8000-0000000000f3', '${C.enl.id}', 'A medias', 'totp', 'unverified', now(), now(), 'SEMILLA-SIN-TERMINAR');
  insert into auth.sessions values ('0000cccc-0000-4000-8000-0000000000e1', '${C.admin.id}', now(), 'aal2');
  insert into auth.refresh_tokens (token, user_id, session_id, revoked) values ('token-de-renovacion-ficticio', '${C.admin.id}', '0000cccc-0000-4000-8000-0000000000e1', false);`);
// Perfiles con rol (como lo hace el administrador; el SQL Editor puede activar, script 48), con autoría del admin
await sesion(origen, C.admin.id);
const dep = num((await origen.query(`select min(id) as d from public.dependencias`)).rows[0].d);
for (const c of Object.values(C))
  await origen.query(`update public.profiles set rol = $2, activo = $3, dependencia_id = $4 where id = $1`,
    [c.id, c.rol, c !== C.vec, ['secretario', 'enlace'].includes(c.rol) ? dep : null]);
// Actividad: requerimiento y plan del admin (datos ficticios del repositorio), avances, informes, accesos, etc.
await origen.exec(fs.readFileSync(path.join(RAIZ, 'tests', 'sql', 'datos_ficticios_respaldo.sql'), 'utf8'));
await sesion(origen, C.enl.id, 'aal1');
await origen.exec(`
  insert into public.accesos default values;
  insert into public.informes (alcance, vigencias, huella) values ('Secretaría de Cultura', '2026', 'huella-ficticia');
  insert into public.notificaciones (organismo, destinatario, plantilla, mensaje) values ('Secretaría de Cultura', 'Persona Inventada', 'prueba', 'PRUEBA');
  insert into public.alertas_log (requerimiento_id, canal) select id, 'correo' from public.requerimientos;
  insert into public.directorio (organismo, cargo, nombre) values ('Secretaría de Cultura', 'Secretario(a)', 'Persona Inventada Uno');`);
await origen.exec(`insert into public.descargas (deposito, ruta) values ('soportes', 'prueba/traslado.pdf')`); // usuario: el enlace (descargas_sellar, 53)
await sesion(origen, C.ci.id);
await origen.exec(`begin; select set_config('pm.interno', '1', true);
  update public.pm_avances set reportado_por = '${C.enl.id}', revisado_por = '${C.ci.id}';
  update public.pm_hallazgos set formulacion_enviado_uid = '${C.enl.id}' where numero = '1';
  update public.pm_planes set suscripcion_registrada_uid = '${C.ci.id}';
  commit;`);
await sesion(origen, null);

const verificarSql = leer('verificar.sql');
const vOrigen = await ultima(origen, verificarSql);
eq([num(vOrigen.cuentas), num(vOrigen.perfiles), num(vOrigen.perfiles_sin_cuenta), num(vOrigen.cuentas_sin_perfil)], [5, 5, 0, 0],
  'ORIGEN: 5 cuentas, 5 perfiles, ninguno huérfano');
eq([num(vOrigen.autorias_sin_cuenta), num(vOrigen.huellas_distintas), num(vOrigen.eslabones_rotos)], [0, 0, 0],
  'ORIGEN: todas las autorías tienen cuenta y la cadena de auditoría es íntegra');
ok(num(vOrigen.autorias) >= 20 && num(vOrigen.personas_con_autoria) === 3, `ORIGEN: hay autorías de 3 personas (${vOrigen.autorias} referencias)`);
eq(num(vOrigen.factores_verificados), 2, 'ORIGEN: 2 factores verificados');
{
  // La auditoría guarda los uuid de las 3 personas que actuaron (por eso no se pueden cambiar después)
  const u = (await origen.query(`select array_agg(distinct usuario order by usuario) as u from public.audit_log where usuario <> 'sistema'`)).rows[0].u;
  eq(u, [C.admin.id, C.ci.id, C.enl.id].sort(), 'ORIGEN: audit_log.usuario guarda los uuid de quienes actuaron');
}

// El inventario de verificar.sql cubre TODA columna con valor por defecto auth.uid() (si aparece una nueva, esta prueba falla)
{
  const huella = JSON.parse(fs.readFileSync(path.join(RAIZ, 'supabase', 'huella_esquema.json'), 'utf8'));
  const conUid = huella.columnas.filter(c => c.defecto === 'auth.uid()').map(c => `${c.tabla}.${c.columna}`);
  const listadas = [...verificarSql.matchAll(/select '(\w+\.\w+)'/g)].map(m => m[1]);
  eq(conUid.filter(c => !listadas.includes(c)), [], 'verificar.sql incluye todas las columnas con valor por defecto auth.uid() (huella_esquema.json)');
  const uuidSinLlave = ['archivo_documentos.eliminado_por', 'pm_avances.revisado_por', 'pm_hallazgos.formulacion_enviado_uid', 'pm_planes.suscripcion_registrada_uid'];
  for (const c of uuidSinLlave) ok(listadas.includes(c) && huella.columnas.some(x => `${x.tabla}.${x.columna}` === c && x.tipo === 'uuid'), `verificar.sql incluye ${c} (uuid de persona sin valor por defecto)`);
  // Y toda columna uuid que no es llave propia ni apunta a una tabla de la app (p. ej. descargas.usuario, que la pone un disparador)
  const conLlave = new Set(huella.restricciones.filter(r => /^(FOREIGN|PRIMARY) KEY/.test(r.definicion))
    .flatMap(r => r.definicion.match(/KEY \(([^)]*)\)/)[1].split(/,\s*/).map(c => `${r.tabla}.${c}`)));
  const NO_SON_PERSONAS = [];
  eq(huella.columnas.filter(c => c.tipo === 'uuid' && huella.tablas.some(t => t.tabla === c.tabla)).map(c => `${c.tabla}.${c.columna}`)
    .filter(c => !conLlave.has(c) && !listadas.includes(c) && !NO_SON_PERSONAS.includes(c)), [], 'verificar.sql incluye toda columna uuid sin llave (huella_esquema.json)');
  ok(listadas.includes('audit_log.usuario'), 'verificar.sql incluye audit_log.usuario');
}

// ---------------------------------------------------------------------------------------------------------------------
// EXPORTAR (solo lectura)
// ---------------------------------------------------------------------------------------------------------------------
const huellaOrigenAntes = (await origen.query(`select md5(string_agg(u::text, '#' order by u.id)) as h from auth.users u`)).rows[0].h;
const textoCuentas = (await ultima(origen, leer('exportar.sql'))).cuentas;
eq((await origen.query(`select md5(string_agg(u::text, '#' order by u.id)) as h from auth.users u`)).rows[0].h, huellaOrigenAntes,
  'EXPORTAR no cambia nada en el origen');
const cuentas = JSON.parse(textoCuentas);
eq([cuentas.usuarios.length, cuentas.identidades.length, cuentas.factores.length], [5, 5, 2], 'EXPORTAR: 5 cuentas, 5 identidades y 2 factores verificados');
eq([cuentas.conteo.factores_sin_verificar_omitidos, cuentas.conteo.sesiones_no_exportadas], [1, 1], 'EXPORTAR: omite el factor sin verificar y la sesión');
ok(!textoCuentas.includes('token-de-renovacion-ficticio') && !textoCuentas.includes('0000cccc-0000-4000-8000-0000000000e1'), 'EXPORTAR: no lleva sesiones ni tokens de renovación');
ok(!textoCuentas.includes('codigo-pendiente-de-recuperacion') && !textoCuentas.includes('SEMILLA-SIN-TERMINAR'), 'EXPORTAR: códigos pendientes vacíos y sin el factor a medias');
eq(cuentas.usuarios.map(u => u.id).sort(), Object.values(C).map(c => c.id).sort(), 'EXPORTAR: las cuentas salen con sus mismos uuid');
eq(cuentas.usuarios.find(u => u.id === C.enl.id)?.recovery_token, '', 'EXPORTAR: el código pendiente queda como texto vacío (no null)');
ok(textoCuentas.includes(SEMILLA_TOTP) && cuentas.usuarios.every(u => /^\$2[aby]\$\d\d\$/.test(u.encrypted_password)),
  'EXPORTAR: SÍ lleva las semillas TOTP y las huellas bcrypt (por eso el archivo es SECRETO)');
eq(cuentas.huella_cuentas, vOrigen.huella_cuentas, 'EXPORTAR: su huella de cuentas es la de verificar.sql');
const archivoCuentas = path.join(tmp, 'cuentas_prueba.json');
fs.writeFileSync(archivoCuentas, textoCuentas);
// Por consola, como lo usaría quien traslada
const salidaCli = path.join(tmp, 'importar-listo.sql');
{
  const r = spawnSync(process.execPath, [path.join(DIR, 'armar-importar.mjs'), archivoCuentas, '--salida', salidaCli], { encoding: 'utf8' });
  eq(r.status, 0, 'armar-importar.mjs termina bien: ' + r.stderr);
  ok(/5 cuentas, 5 identidades, 2 factores/.test(r.stdout) && /SECRETO/.test(r.stdout), 'armar-importar.mjs resume y advierte que es secreto');
}
const importarSql = fs.readFileSync(salidaCli, 'utf8');
eq(importarSql, armarImportacion(textoCuentas), 'la consola y el módulo arman el mismo SQL');
ok(!importarSql.includes('__CUENTAS_JSON__'), 'el SQL armado ya no tiene la marca');
// Archivos alterados: se rechazan antes de tocar ninguna base
assert.throws(() => armarImportacion(JSON.stringify({ ...cuentas, usuarios: cuentas.usuarios.slice(1) })), /conteo/); n++;
assert.throws(() => armarImportacion(JSON.stringify({ ...cuentas, formato: 'otro' })), /no es una exportación/); n++;
assert.throws(() => armarImportacion(textoCuentas.slice(0, 100)), /JSON válido/); n++;

// La copia de datos, como la arma la función «respaldo» (formato 3), y su restaurar.sql
const funcionTs = fs.readFileSync(path.join(RAIZ, 'supabase', 'functions', 'respaldo', 'index.ts'), 'utf8');
const TABLAS = [...funcionTs.slice(funcionTs.indexOf('const TABLAS'), funcionTs.indexOf('];', funcionTs.indexOf('const TABLAS')))
  .matchAll(/\['(\w+)', '(\w+)'\]/g)].map(m => [m[1], m[2]]);
ok(TABLAS.some(([t]) => t === 'profiles') && TABLAS.some(([t]) => t === 'audit_log'), 'la copia de datos incluye profiles y audit_log');
async function hacerCopia(db) {
  const tablasTexto = {}, conteo = {};
  await db.exec('set role service_role');
  try {
    for (const [t, orden] of TABLAS) {
      // Lotes de 1000, unidos como lo hace supabase/functions/respaldo/index.ts (el 23 admite hasta 5000 por lote)
      const partes = [];
      let filas = 0, existe = true;
      for (let desde = 0; ; desde += 1000) {
        const data = (await db.query('select public.respaldo_lote($1, $2, $3, $4) as r', [t, orden, desde, 1000])).rows[0].r;
        if (data === null) { existe = false; break; }
        const lote = JSON.parse(data);
        if (lote.length) partes.push(data.trim().slice(1, -1));
        filas += lote.length;
        if (lote.length < 1000) break;
      }
      if (!existe) continue;
      tablasTexto[t] = '[' + partes.join(',') + ']';
      conteo[t] = filas;
    }
  } finally { await db.exec('reset role'); }
  return { formato: 'control-entes-respaldo', version: 3, creado: '2026-12-10T12:00:00Z', creado_por: 'prueba traslado',
    orden_restauracion: TABLAS.map(([t]) => t), conteo, tablas_texto: tablasTexto, archivos: [] };
}
const copia = await hacerCopia(origen);
const archivoCopia = path.join(tmp, 'copia.json'), archivoRestaurar = path.join(tmp, 'restaurar.sql');
fs.writeFileSync(archivoCopia, JSON.stringify(copia));
{
  const r = spawnSync(process.execPath, [path.join(RAIZ, 'scripts', 'restaurar-respaldo.mjs'), archivoCopia, '--salida', archivoRestaurar], { encoding: 'utf8' });
  eq(r.status, 0, 'restaurar-respaldo.mjs genera restaurar.sql: ' + r.stderr);
}
const restaurarSql = fs.readFileSync(archivoRestaurar, 'utf8');

// Criterio de aceptación (el mismo que describe verificar.sql)
function problemas(o, d) {
  const p = [];
  for (const k of ['perfiles_sin_cuenta', 'cuentas_sin_perfil', 'huellas_distintas', 'eslabones_rotos']) if (num(d[k]) !== 0) p.push(`${k}=${d[k]}`);
  for (const k of Object.keys(o)) if (String(o[k]) !== String(d[k])) p.push(`distinto:${k}`);
  return p;
}
const ids = async db => (await db.query(`select array_agg(id::text order by id) as i from auth.users`)).rows[0].i;
const claveValida = async (db, id, clave) =>
  (await db.query(`select extensions.crypt($2, encrypted_password) = encrypted_password as v from auth.users where id = $1`, [id, clave])).rows[0]?.v;
async function rolCon(db, id, aal) {
  await sesion(db, id, aal);
  try { return (await db.query(`select public.current_rol() as r`)).rows[0].r; } finally { await sesion(db, null); }
}

// ---------------------------------------------------------------------------------------------------------------------
// A y B: traslado en el orden definido (cuentas → datos → verificación)
// ---------------------------------------------------------------------------------------------------------------------
for (const [nombre, tipo] of [['A (Supabase)', 'supabase+'], ['B (servidor propio sin Supabase)', 'minimo']]) {
  const d = await nuevaBase(tipo);
  await d.exec(importarSql);
  eq(await ids(d), Object.values(C).map(c => c.id).sort(), `${nombre}: las 5 cuentas llegan con sus MISMOS uuid`);
  eq(num((await d.query(`select count(*) as c from public.profiles`)).rows[0].c), 0,
    `${nombre}: importar NO creó perfiles (el disparador on_auth_user_created no corrió)`);
  await d.exec(importarSql); // segunda vez: idempotente
  eq(num((await d.query(`select count(*) as c from auth.users`)).rows[0].c), 5, `${nombre}: importar dos veces no duplica ni falla`);
  if (tipo === 'supabase+') {
    eq(num((await d.query(`select count(*) as c from auth.identities where email like '%@ficticio.test'`)).rows[0].c), 5,
      `${nombre}: identidades trasladadas (su columna generada email la recalcula el destino)`);
    eq(num((await d.query(`select count(*) as c from auth.users where columna_nueva_de_auth = 'valor por defecto' and confirmed_at is not null`)).rows[0].c), 5,
      `${nombre}: columnas que el origen no tiene toman su valor por defecto; las generadas se recalculan`);
    eq(num((await d.query(`select count(*) as c from auth.sessions`)).rows[0].c), 0, `${nombre}: sin sesiones (todos ingresan de nuevo)`);
  }
  await d.exec(restaurarSql);
  const v = await ultima(d, verificarSql);
  eq(problemas(vOrigen, v), [], `${nombre}: verificar.sql da EXACTAMENTE la fila del origen (0 perfiles sin cuenta, 0 cuentas sin perfil, 0 autorías huérfanas, cadena íntegra)`);
  await sesion(d, C.admin.id);
  const cadena = (await d.query(`select * from public.verificar_cadena_auditoria()`)).rows[0];
  await sesion(d, null);
  eq([cadena.ok, num(cadena.total)], [true, num(vOrigen.registros_auditoria)], `${nombre}: verificar_cadena_auditoria() íntegra con la sesión del admin trasladado`);
  for (const c of Object.values(C)) {
    eq(await claveValida(d, c.id, c.clave), true, `${nombre}: la contraseña de ejemplo de ${c.email} sigue validando contra su huella bcrypt`);
    eq(await claveValida(d, c.id, c.clave + 'x'), false, `${nombre}: una contraseña equivocada de ${c.email} no valida`);
  }
  eq([await rolCon(d, C.admin.id, 'aal1'), await rolCon(d, C.admin.id, 'aal2')], [null, 'admin'], `${nombre}: el admin necesita su segundo factor (aal2) igual que en el origen`);
  eq([await rolCon(d, C.ci.id, 'aal1'), await rolCon(d, C.ci.id, 'aal2')], [null, 'control_interno'], `${nombre}: el factor TOTP de control interno viajó (sin aal2 no tiene rol)`);
  eq(await rolCon(d, C.enl.id, 'aal1'), 'enlace', `${nombre}: el enlace (sin factor verificado) entra con aal1`);
  eq(await rolCon(d, C.vec.id, 'aal1'), null, `${nombre}: la cuenta inactiva sigue inactiva`);
  eq((await d.query(`select secret from auth.mfa_factors where id = '0000bbbb-0000-4000-8000-0000000000f1'`)).rows[0].secret, SEMILLA_TOTP,
    `${nombre}: la semilla TOTP llega igual (los códigos del celular siguen sirviendo)`);
}

// ---------------------------------------------------------------------------------------------------------------------
// C (negativo): las cuentas se recrean por invitación → uuid nuevos
// ---------------------------------------------------------------------------------------------------------------------
{
  const d = await nuevaBase('supabase');
  for (const c of Object.values(C))
    await d.query(`insert into auth.users (id, email, encrypted_password, created_at, updated_at) values (gen_random_uuid(), $1, '', now(), now())`, [c.email]);
  let error = '';
  try { await d.exec(importarSql); } catch (e) { error = e.message; await d.exec('rollback'); } // como psql con ON_ERROR_STOP: la transacción se deshace
  ok(/mismo correo y OTRO identificador/.test(error), 'C: importar.sql se niega si las cuentas ya existen con otro uuid (no mezcla)');
  eq(num((await d.query(`select count(*) as c from auth.users`)).rows[0].c), 5, 'C: y no cambió nada');
  await d.exec(restaurarSql);
  const v = await ultima(d, verificarSql);
  const p = problemas(vOrigen, v);
  ok(p.includes('perfiles_sin_cuenta=5') && p.includes('cuentas_sin_perfil=5') && p.includes('distinto:huella_cuentas') && p.includes('distinto:autorias_sin_cuenta'),
    `C: la verificación DETECTA el traslado con uuid nuevos: ${p.join(', ')}`);
  eq(num(v.autorias_sin_cuenta), num(vOrigen.autorias), 'C: TODAS las autorías quedan huérfanas');
  // Cambiar los uuid en la auditoría para «arreglarlo» rompe la cadena: el uuid es parte de la huella de cada fila
  const fila = (await d.query(`select * from public.audit_log where usuario <> 'sistema' order by id limit 1`)).rows[0];
  const nuevo = (await d.query(`select id::text from auth.users where email = (select email from public.profiles where id::text = $1)`, [fila.usuario])).rows[0].id;
  const h = (await d.query(`select public.audit_hash(prev_hash, tabla, accion, registro_id, usuario, created_at, payload, cambios) = hash as igual,
      public.audit_hash(prev_hash, tabla, accion, registro_id, $2, created_at, payload, cambios) = hash as igual_con_nuevo
      from public.audit_log where id = $1`, [fila.id, nuevo])).rows[0];
  eq([h.igual, h.igual_con_nuevo], [true, false], 'C: reescribir el uuid en audit_log cambiaría la huella de la fila (la cadena se rompería): no hay arreglo posterior');
}

// ---------------------------------------------------------------------------------------------------------------------
// D (validación independiente): cada guarda de importar.sql y de armar-importar.mjs se prueba por separado, en destinos
// livianos (esquema auth simulado + public.profiles; importar.sql solo necesita eso) para no reinstalar el 00 cada vez.
// ---------------------------------------------------------------------------------------------------------------------
{
  const liviana = async () => {
    const db = new PGlite({ extensions: { pgcrypto } });
    await db.exec(COMUN + AUTH_SUPABASE + `
      create table public.profiles (id uuid primary key references auth.users(id) on delete cascade, email text, rol text, activo boolean);`);
    return db;
  };
  const intentar = async (db, sql) => {
    try { await db.exec(sql); return ''; } catch (e) { await db.exec('rollback'); return e.message; }
  };
  const cuantas = async db => num((await db.query(`select count(*) as c from auth.users`)).rows[0].c);
  const u0 = cuentas.usuarios.find(u => u.id === C.admin.id);

  // D1: mismo uuid con OTRO correo en el destino
  {
    const db = await liviana();
    await db.query(`insert into auth.users (id, email, encrypted_password) values ($1, 'otra.persona@ficticio.test', '')`, [C.admin.id]);
    const e = await intentar(db, importarSql);
    ok(/identificadores con OTRO correo/.test(e), 'D1: importar.sql se niega si el destino tiene el mismo uuid con otro correo: ' + e);
    eq(await cuantas(db), 1, 'D1: y no cambió nada');
  }
  // D2: el destino tiene una cuenta que no viene del origen (otro correo y otro uuid)
  {
    const db = await liviana();
    await db.query(`insert into auth.users (id, email, encrypted_password) values (gen_random_uuid(), 'sobrante@ficticio.test', '')`);
    const e = await intentar(db, importarSql);
    ok(/huella de cuentas del destino no es la del origen/.test(e), 'D2: importar.sql se niega si el destino tiene cuentas que no vienen del origen: ' + e);
    eq(await cuantas(db), 1, 'D2: y no cambió nada');
  }
  // D3: una cuenta del destino con el mismo uuid y correo pero otra huella de contraseña
  {
    const db = await liviana();
    await db.query(`insert into auth.users (id, email, encrypted_password) values ($1, $2, '$2a$10$otraHuellaFicticiaParaLaPruebaDelValidador0000000000000')`, [u0.id, u0.email]);
    const e = await intentar(db, importarSql);
    ok(/misma huella de contraseña/.test(e), 'D3: importar.sql se niega si una cuenta existente tiene otra huella de contraseña: ' + e);
  }
  // D4: un factor del destino con el mismo id quedó sin verificar (registro a medias): no se da por trasladado
  {
    const db = await liviana();
    await db.query(`insert into auth.users (id, email, encrypted_password) values ($1, $2, $3)`, [u0.id, u0.email, u0.encrypted_password]);
    await db.exec(`insert into auth.mfa_factors (id, user_id, factor_type, status, created_at, updated_at) values
      ('0000bbbb-0000-4000-8000-0000000000f1', '${C.admin.id}', 'totp', 'unverified', now(), now())`);
    const e = await intentar(db, importarSql);
    ok(/factores de segundo paso quedaron iguales/.test(e), 'D4: importar.sql se niega si un factor no quedó verificado igual al origen: ' + e);
    eq(await cuantas(db), 1, 'D4: y no cambió nada');
  }
  // D5: un disparador que corre aun en modo replica (ENABLE ALWAYS) crea perfiles: se detecta y se deshace
  {
    const db = await liviana();
    await db.exec(`create function public.perfil_siempre() returns trigger language plpgsql as $$
        begin insert into public.profiles (id, email, rol, activo) values (new.id, new.email, 'enlace', false); return new; end $$;
      create trigger trg_perfil_siempre after insert on auth.users for each row execute function public.perfil_siempre();
      alter table auth.users enable always trigger trg_perfil_siempre;`);
    const e = await intentar(db, importarSql);
    ok(/Se creó o cambió algún perfil/.test(e), 'D5: importar.sql deshace todo si se crean perfiles al importar: ' + e);
    eq([await cuantas(db), num((await db.query(`select count(*) as c from public.profiles`)).rows[0].c)], [0, 0], 'D5: y no cambió nada');
  }
  // D6: SQL armado a mano con un JSON editado (sin pasar por armar-importar.mjs): importar.sql revisa los conteos
  {
    const db = await liviana();
    const editado = JSON.stringify({ ...cuentas, usuarios: cuentas.usuarios.slice(1) });
    const partes = fs.readFileSync(path.join(DIR, 'importar.sql'), 'utf8').split('$CUENTAS$__CUENTAS_JSON__$CUENTAS$');
    const e = await intentar(db, partes[0] + '$cuentas$' + editado + '$cuentas$' + partes[1]);
    ok(/conteos del archivo no cuadran/.test(e), 'D6: importar.sql rechaza un archivo con conteos que no cuadran: ' + e);
    eq(await cuantas(db), 0, 'D6: y no cambió nada');
  }
  // D7: el modo replica no queda puesto después de importar (set local: solo dura la transacción)
  {
    const db = await liviana();
    await db.exec(importarSql);
    eq((await db.query(`select current_setting('session_replication_role') as r`)).rows[0].r, 'origin',
      'D7: después de importar, session_replication_role vuelve a origin');
  }
  // D8: armar-importar.mjs rechaza un factor de una cuenta que no viene en el archivo
  assert.throws(() => armarImportacion(JSON.stringify({ ...cuentas,
    factores: cuentas.factores.map((f, i) => (i ? f : { ...f, user_id: '0000aaaa-0000-4000-8000-0000000000ff' })) })), /cuenta que no viene/); n++;
  // D9: datos que contienen el separador $cuentas$ (por ejemplo en los metadatos) no rompen el SQL armado
  {
    const db = await liviana();
    const raro = { ...cuentas, usuarios: cuentas.usuarios.map(u => (u.id === C.admin.id
      ? { ...u, raw_user_meta_data: { nombre: 'Persona $cuentas$ ficticia', otra: "comilla ' y $$" } } : u)) };
    const sql = armarImportacion(JSON.stringify(raro));
    await db.exec(sql);
    eq((await db.query(`select raw_user_meta_data ->> 'nombre' as n, raw_user_meta_data ->> 'otra' as o from auth.users where id = $1`, [C.admin.id])).rows[0],
      { n: 'Persona $cuentas$ ficticia', o: "comilla ' y $$" }, 'D9: metadatos con $cuentas$, comillas y $$ llegan iguales');
  }
}

fs.rmSync(tmp, { recursive: true, force: true });
console.log(`✓ trasladar-cuentas: ${n} verificaciones (cuentas con sus mismos uuid, contraseñas y segundo factor; origen = destino en Supabase y sin Supabase; uuid nuevos detectados)`);
