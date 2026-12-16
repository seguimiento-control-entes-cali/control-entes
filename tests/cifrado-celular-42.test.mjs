/* Script 42 (cifrado del celular en modo compatible; hoja de ruta, Fase 1, tareas C1 a C4) en un PostgreSQL real (PGlite),
   sin Supabase y con datos y clave INVENTADOS (la clave de esta prueba nace aquí y nunca sale de la prueba).
   Se parte de la base de PRODUCCIÓN de hoy (el instalador, que no trae el 42) y se simula Vault con un esquema mínimo
   (vault.secrets y la vista vault.decrypted_secrets, como en la documentación oficial de Supabase).
   Se comprueba:
     protecciones : sin Vault, sin el secreto o con una clave corta, sin el script 41 o con una audit_ocultar_celular
                    desconocida, el script se detiene con su mensaje y SIN cambiar nada;
     llenado (C2) : las 3 tablas con «telefono» (dependencias, directorio, notificaciones) quedan con telefono_cifrado y
                    telefono_huella; la huella coincide con un HMAC-SHA256 calculado AQUÍ con la clave de la prueba; el
                    texto cifrado no contiene el número; la columna «telefono» y updated_at no cambian (2.6.2 y 3.0 intactas);
                    la auditoría no guarda el cifrado ni la huella y la cadena sigue íntegra;
     disparador   : altas y cambios de celular recalculan; sin cambio se conservan; lo escrito a mano en las columnas nuevas
                    se ignora; celular vacío = columnas nulas; la huella es única en el directorio;
     telefono_de  : (C3) completo para admin, alcalde y control_interno; últimos 4 (********4567) para secretario y enlace de su
                    dependencia; nulo para otra dependencia, cuenta inactiva y sin sesión; anon sin permiso; las funciones
                    internas y Vault no los alcanza ninguna sesión;
     repetir      : el script se puede ejecutar dos veces sin cambiar los textos cifrados; el 41 repetido repone la función del 41 y
                    el 42 la vuelve a proteger;
     copia        : la copia de seguridad (respaldo_lote de 23 + restaurar-respaldo) trae y restaura el cifrado sin perder nada;
                    una copia anterior al 42 se vuelve a llenar ejecutando el 42; con OTRA clave no se descifra;
     clave perdida: con una clave nueva, repetir el 42 vuelve a cifrar todo desde la columna «telefono»;
     convivencia  : lo mismo sobre las dos bases de Supabase con 43 a 53 puestos: producción (sin 24 ni 37) y control-entes-prueba
                    (con 24 y 37): nada más cambia (políticas, funciones, otros disparadores), la app guarda como hoy y la
                    copia cifrada de la función respaldo (marca CEAES1) trae y restaura las columnas nuevas;
     operación    : sin el secreto no se guarda un celular nuevo (mensaje claro) pero sí un registro sin celular.
   CE_MUTAR=<nombre> aplica una falla al script antes de ejecutarla: la prueba DEBE fallar (demuestra que la detecta).
   Se omite si no se indica CE_PGLITE (carpeta con node_modules/@electric-sql/pglite). */
import assert from 'node:assert';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawnSync } from 'node:child_process';
import { abrirPglite, RAIZ, leerScript, leerConsulta, ejecutarYVerificar, instaladorSin } from './ayuda-pglite.mjs';
import { cifrar, estaCifrado } from '../supabase/functions/respaldo/cifrado.js';

const probe = await abrirPglite('script 42 (cifrado del celular)');
if (!probe) process.exit(0);
await probe.close();

let n = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); n++; };
const eq = (real, esperado, msg) => { assert.deepStrictEqual(real, esperado, msg); n++; };
const falla = (r, patron, msg) => { ok(!!r.error && patron.test(r.error), `${msg}: se esperaba un error ${patron} y se obtuvo ${JSON.stringify(r)}`); };

/* ---- El script (con una falla a propósito si se pide CE_MUTAR) ---- */
const MUTACIONES = {
  sin_recalcular_al_cambiar: ['v_calcular := new.telefono is distinct from old.telefono\n                  or (', 'v_calcular := ('],
  secretario_ve_completo: ['return public.ocultar_celular(v_num);', 'return v_num;'],
  sin_proteger_auditoria: ["foreach k in array array['telefono_cifrado', 'telefono_huella'] loop", "foreach k in array array['xx'] loop"],
  sin_llenar_notificaciones: [' where (n.telefono_huella is distinct from', ' where false and (n.telefono_huella is distinct from'],
  ve_otra_dependencia: ["or (v_rol in ('secretario', 'enlace') and v_org = public.current_dep_name())", "or v_rol in ('secretario', 'enlace')"],
  columnas_editables: ['new.telefono_cifrado := old.telefono_cifrado;', 'new.telefono_cifrado := new.telefono_cifrado;'],
  internas_abiertas: ['public.celular_descifrar(bytea), public.celular_huella(text), public.celular_mantener()\n  from public, anon, authenticated, service_role;',
    'public.celular_descifrar(bytea), public.celular_huella(text), public.celular_mantener()\n  from public, anon;'],
  huella_sin_normalizar: ['declare v_n text := public.celular_normalizar(p);', 'declare v_n text := p;'],
  sin_indice_unico: ['create unique index if not exists ux_directorio_telefono_huella on public.directorio (telefono_huella) where telefono_huella is not null;', ''],
  rol_inactivo_ve: ['if v_rol is null then return null; end if;', "if v_rol is null then v_rol := 'admin'; end if;"],
  // Validador (8-dic-2026): V42-1 sin coalesce un secretario/enlace sin dependencia ve los últimos 4 de todo;
  // V42-2 el llenado solo mira nulos y conserva lo escrito a mano durante la reversa
  sin_dependencia_ve: ['public.current_dep_name()), false);', 'public.current_dep_name()), null);'],
  llenado_solo_nulos: ['   where (d.telefono_huella is distinct from public.celular_huella(d.telefono)\n      or (d.telefono_cifrado is null) <> (public.celular_normalizar(d.telefono) is null));',
    '   where public.celular_normalizar(d.telefono) is not null\n     and (d.telefono_cifrado is null or d.telefono_huella is null);'], // la condición del implementador (0ad4afd)
  // 16-dic-2026: al repetir el 42 con los disparadores encendidos, conservaban el cifrado de la clave perdida
  repetir_con_clave_nueva: ["    execute format('alter table %s disable trigger %I', r.tabla, r.tgname);", '    null;'],
  // Segundo validador (16-dic-2026)
  validacion_queda_apagada: ['  alter table public.directorio enable trigger trg_dir_validar;\n', ''],
  cifrado_queda_apagado: ['alter table public.notificaciones enable trigger trg_notif_zcelular;\n', ''],
  llenado_sin_auditoria: ['update public.dependencias d\n   set telefono_cifrado', 'alter table public.dependencias disable trigger trg_audit_deps;\nupdate public.dependencias d\n   set telefono_cifrado'],
  llenado_sin_auditoria_que_la_enciende: ['  alter table public.directorio disable trigger trg_dir_validar;', '  alter table public.directorio disable trigger trg_audit_dir;\n  alter table public.directorio disable trigger trg_dir_validar;',
    '  alter table public.directorio enable trigger trg_dir_validar;', '  alter table public.directorio enable trigger trg_dir_validar;\n  alter table public.directorio enable trigger trg_audit_dir;'],
  repetir_tras_c6_borra: ['    if v_mal then', '    if false then'],
  sin_limite_de_espera: ["set local lock_timeout = '10s';", ''],
  auditoria_sin_el_41: ["p.proname = 'audit_trigger')), 0) = 0 then", "p.proname = 'audit_trigger')), 0) < 0 then"],
  cualquier_secreto: ["where s.name = 'ce_clave_celular' limit 1", 'limit 1'],
  cifrado_debil: ["'cipher-algo=aes256'", "'cipher-algo=aes128'"],
  disparador_sin_permiso: ['returns trigger language plpgsql security definer', 'returns trigger language plpgsql'],
  telefono_de_para_anon: ['revoke execute on function public.telefono_de(text, bigint) from public, anon;', ''],
  exige_el_24: ["if to_regclass('public.directorio') is null or", "if to_regclass('public.pm_avisos') is null or"]
};
const MUTAR = process.env.CE_MUTAR || '';
let SCRIPT_42 = leerScript('42_cifrado_celular.sql');
if (MUTAR) {
  const m = MUTACIONES[MUTAR];
  if (!m) throw new Error('CE_MUTAR desconocido: ' + MUTAR + '. Opciones: ' + Object.keys(MUTACIONES).join(', '));
  if (!SCRIPT_42.includes(m[0])) throw new Error('La mutación ' + MUTAR + ' ya no encaja con el script: actualizar la prueba');
  SCRIPT_42 = SCRIPT_42.replace(m[0], () => m[1]);
  if (m[2]) SCRIPT_42 = SCRIPT_42.replace(m[2], () => m[3]);
}

const CLAVE = 'clave-FICTICIA-solo-para-la-prueba-42-0123456789abcdef'; // nace aquí; no es ningún secreto real
const CLAVE_OTRA = 'otra-clave-FICTICIA-distinta-0123456789abcdef-xyz';
const VAULT = `create schema vault;
  create table vault.secrets (id uuid primary key default gen_random_uuid(), name text unique, secret text);
  create view vault.decrypted_secrets as select id, name, secret as decrypted_secret from vault.secrets;
  create function vault.create_secret(new_secret text, new_name text default null, new_description text default '', new_key_id uuid default null)
    returns uuid language sql security definer set search_path = '' as 'insert into vault.secrets (secret, name) values (new_secret, new_name) returning id';
  revoke all on function vault.create_secret from public;
  insert into vault.secrets (name, secret) values ('ce_otro_secreto', 'otro secreto FICTICIO que ya estaba en la bóveda 0123456789');`;
const huellaJs = (num, clave = CLAVE) => crypto.createHmac('sha256', clave).update(num.replace(/\D/g, '')).digest('hex');

const U = {
  admin: ['00000000-0000-4000-8000-0000000042a1', 'admin', null, true],
  alcalde: ['00000000-0000-4000-8000-0000000042a2', 'alcalde', null, true],
  ci: ['00000000-0000-4000-8000-0000000042a3', 'control_interno', null, true],
  secA: ['00000000-0000-4000-8000-0000000042a4', 'secretario', 'A', true],
  enlA: ['00000000-0000-4000-8000-0000000042a5', 'enlace', 'A', true],
  secB: ['00000000-0000-4000-8000-0000000042a6', 'secretario', 'B', true],
  adminInactivo: ['00000000-0000-4000-8000-0000000042a7', 'admin', null, false],
  enlInactivo: ['00000000-0000-4000-8000-0000000042a8', 'enlace', 'A', false],
  secSinDep: ['00000000-0000-4000-8000-0000000042a9', 'secretario', null, true], // activa, sin dependencia asignada (validador)
  enlSinDep: ['00000000-0000-4000-8000-0000000042aa', 'enlace', null, true]
};
const TEL_A = '573001234567', TEL_B = '573109876543', TEL_DEP = '573205550001', TEL_NOTIF = '573001112233';

async function nuevaBase(sql = fs.readFileSync(path.join(RAIZ, 'supabase', '00_instalar_todo.sql'), 'utf8')) {
  const d = await abrirPglite('script 42');
  await d.exec(`create role supabase_auth_admin nologin; grant usage on schema auth to supabase_auth_admin;
                alter default privileges in schema public grant all on functions to anon, authenticated, service_role;`);
  await d.exec(sql);
  await d.exec(`grant all on all tables in schema public to service_role;`);
  const deps = (await d.query('select id, nombre from public.dependencias order by id limit 2')).rows;
  d.DEP = { A: deps[0], B: deps[1] };
  for (const [clave, [uid, rol, dep, activo]] of Object.entries(U)) {
    await d.query('insert into auth.users (id, email) values ($1, $2)', [uid, `${clave.toLowerCase()}.ficticio@ficticio.test`]);
    await d.query('update public.profiles set rol = $2, dependencia_id = $3, activo = $4 where id = $1', [uid, rol, dep ? d.DEP[dep].id : null, activo]);
  }
  return d;
}
/* Datos como los dejó la app publicada (celular completo, sin columnas nuevas). Escribe el dueño de la base (SQL Editor). */
async function datosDeHoy(d) {
  await d.query(`insert into public.directorio (organismo, cargo, nombre, telefono, correo) values
      ($1, 'Secretario', 'Ana Prueba Ficticia', '3001234567', ''), ($2, 'Secretario', 'Beto Prueba Ficticio', $3, ''), ($1, 'Director', 'Sin Celular Ficticio', '', '')`,
    [d.DEP.A.nombre, d.DEP.B.nombre, TEL_B]);
  await d.query('update public.dependencias set telefono = $2 where id = $1', [d.DEP.A.id, TEL_DEP]);
  await d.query(`insert into public.notificaciones (organismo, destinatario, telefono, plantilla, n_items, canal, mensaje)
                 values ($1, 'Ana Prueba Ficticia', $2, 'p', 1, 'whatsapp', 'mensaje ficticio'), ($1, 'Sin celular', '', 'p', 1, 'whatsapp', 'otro')`, [d.DEP.A.nombre, TEL_NOTIF]);
}
const dirId = async (d, org, cargo) => (await d.query('select id from public.directorio where organismo = $1 and cargo = $2', [org, cargo])).rows[0].id;
const notifId = async d => (await d.query(`select id from public.notificaciones where destinatario = 'Ana Prueba Ficticia'`)).rows[0].id;

/* Actuar como una cuenta (rol authenticated con su sesión). `guardar` = conservar los cambios. */
async function como(d, quien, sql, { guardar = false, params = [] } = {}) {
  await d.exec('begin');
  try {
    const uid = quien === 'anon' || quien === 'sin_sesion' ? '' : U[quien][0];
    await d.query(`select set_config('request.jwt.claim.sub', $1, true)`, [uid]);
    await d.query(`select set_config('request.jwt.claims', $1, true)`, [uid ? JSON.stringify({ aal: 'aal2' }) : '']);
    await d.exec(quien === 'anon' ? 'set local role anon' : 'set local role authenticated');
    const r = await d.query(sql, params);
    await d.exec('reset role');
    await d.exec(guardar ? 'commit' : 'rollback');
    return { filas: r.rows, cambiadas: r.affectedRows ?? 0 };
  } catch (e) {
    await d.exec('rollback');
    return { error: e.message, codigo: e.code };
  }
}
const ver = async (d, quien, tabla, id) => (await como(d, quien, `select public.telefono_de('${tabla}', ${id}) as t`));
const valor = r => (r.error ? 'ERROR: ' + r.error : r.filas[0].t);
const bytes = r => (r === null ? null : Buffer.from(r).toString('hex'));

// ===============================================================================================================
// 0. Protecciones (base de hoy, sin Vault / sin secreto / sin el 41 / función desconocida)
// ===============================================================================================================
const db = await nuevaBase();
await datosDeHoy(db);
const HOY = {
  tel: (await db.query('select id, telefono from public.directorio order by id')).rows,
  updated: (await db.query('select id, updated_at from public.directorio order by id')).rows.map(r => String(r.updated_at)),
  auditoria: Number((await db.query('select count(*) as c from public.audit_log')).rows[0].c)
};
const sinCambios = async (d, msg) => {
  const c = (await d.query(`select count(*)::int as c from information_schema.columns where table_schema = 'public' and column_name in ('telefono_cifrado','telefono_huella')`)).rows[0].c;
  eq(c, 0, `${msg}: no se agregó ninguna columna`);
  eq(Number((await d.query('select count(*) as c from public.audit_log')).rows[0].c), HOY.auditoria, `${msg}: la auditoría no cambió`);
  eq((await d.query(`select count(*)::int as c from pg_proc where proname = 'telefono_de'`)).rows[0].c, 0, `${msg}: no se creó telefono_de`);
};
async function intentar(d, sql = SCRIPT_42) { try { await d.exec(sql); return {}; } catch (e) { await d.exec('rollback'); return { error: e.message }; } }

falla(await intentar(db), /Vault no está disponible/, '0a. sin Vault');
await sinCambios(db, '0a');
await db.exec(VAULT);
falla(await intentar(db), /Falta el secreto ce_clave_celular en Vault: créelo antes de ejecutar el 42/, '0b. Vault sin el secreto');
await sinCambios(db, '0b');
await db.query(`insert into vault.secrets (name, secret) values ('ce_clave_celular', 'corta')`);
falla(await intentar(db), /Falta el secreto ce_clave_celular/, '0c. clave demasiado corta (menos de 32 caracteres)');
await sinCambios(db, '0c');
await db.query(`update vault.secrets set secret = $1 where name = 'ce_clave_celular'`, [CLAVE]);
// una audit_ocultar_celular desconocida
const fnOriginal = (await db.query(`select pg_get_functiondef('public.audit_ocultar_celular(jsonb)'::regprocedure) as d`)).rows[0].d;
const fnAlterada = fnOriginal.replace('begin\n', 'begin\n  null;\n');
ok(fnAlterada !== fnOriginal, '0d. (preparación) la función de prueba se alteró');
await db.exec(fnAlterada);
falla(await intentar(db), /no coincide con ninguna versión conocida/, '0d. audit_ocultar_celular desconocida');
await sinCambios(db, '0d');
await db.exec(fnOriginal);
// 0m. (2.º validador) la función del 41 está, pero audit_trigger no la usa: el cifrado quedaría grabado en la auditoría
const trgOriginal = (await db.query(`select pg_get_functiondef('public.audit_trigger()'::regprocedure) as d`)).rows[0].d;
await db.exec(trgOriginal.replaceAll('audit_ocultar_celular(v_payload)', 'jsonb_strip_nulls(v_payload)'));
falla(await intentar(db), /El script 41 no está aplicado/, '0m. audit_trigger que no usa la función del 41');
await sinCambios(db, '0m');
await db.exec(trgOriginal);
ok(/^begin;\n(--.*\n)*set local lock_timeout = '10s';\n/m.test(SCRIPT_42), '0n. el script espera como máximo 10 segundos por las tablas');
// sin el 41: otra base
const sin41 = await abrirPglite('script 42 sin 41');
await sin41.exec(`create role supabase_auth_admin nologin;`);
{
  let s = fs.readFileSync(path.join(RAIZ, 'supabase', '00_instalar_todo.sql'), 'utf8');
  const marca = /-- >{20} 41_[^\n]* <{20}\n[\s\S]*?(?=\n-- >{20} |\ncommit;)/;
  ok(marca.test(s), 'el instalador trae el 41');
  await sin41.exec(s.replace(marca, ''));
  await sin41.exec(VAULT);
  await sin41.query(`insert into vault.secrets (name, secret) values ('ce_clave_celular', $1)`, [CLAVE]);
  falla(await intentar(sin41), /El script 41 no está aplicado/, '0e. sin el script 41');
}
await sin41.close();
ok(!/drop/i.test(SCRIPT_42) || MUTAR, '0f. el script no contiene la palabra «drop» (el conector de Supabase la rechaza)');
ok(!SCRIPT_42.includes(CLAVE) && !/ce_clave_celular['"]?\s*,\s*['"][A-Za-z0-9+/=_-]{16,}/.test(SCRIPT_42), '0g. el script no trae ninguna clave escrita');

// ===============================================================================================================
// 1. Ejecución, llenado inicial (C2) y verificación
// ===============================================================================================================
// Lectura previa (solo lectura): antes del 42
const lecturaPrevia = async d => {
  const r = await d.exec(leerConsulta('lectura_previa_42.sql'));
  const por = campo => r.find(x => x.fields?.some(f => f.name === campo))?.rows ?? [];
  return { vault: por('secreto_largo_ok')[0], pg: por('vault_create_secret_ok')[0], cifra: por('cifra_y_descifra_ok')[0], audit: por('audit_ocultar_celular')[0], columnas: por('column_name'), conteos: por('directorio_con_celular')[0],
    disparadores: por('disparador').map(x => x.disparador), quien: por('puede_leer_vault')[0] };
};
const lp0 = await lecturaPrevia(db);
eq([lp0.vault.vault_disponible, lp0.vault.secreto_existe, lp0.vault.secreto_largo_ok], [true, true, true], '0h. lectura previa: Vault y secreto en orden (solo true/false)');
eq([lp0.vault.vault_descifra_ok, lp0.pg.vault_create_secret_ok, lp0.cifra.cifra_y_descifra_ok], [true, true, true], '0o. lectura previa: Vault y pgcrypto descifran de verdad');
eq(lp0.audit.audit_ocultar_celular, 'versión del 41', '0i. lectura previa: audit_ocultar_celular es la del 41');
eq(lp0.columnas.length, 0, '0j. lectura previa: las columnas nuevas todavía no existen');
eq([lp0.conteos.directorio_con_celular, lp0.conteos.directorio_celulares_repetidos].map(Number), [2, 0], '0k. lectura previa: 2 celulares en el directorio y ninguno repetido');
ok(JSON.stringify(lp0).indexOf(CLAVE) < 0, '0l. la lectura previa no muestra la clave');
const verif = await ejecutarYVerificar(db, SCRIPT_42);
eq(Object.entries(verif).filter(([, v]) => v !== true).map(([k]) => k), [], '1a. la verificación del script: todo en true');
eq(Object.keys(verif).length, 10, '1b. la verificación trae sus 10 comprobaciones con nombre');

const dirs = (await db.query('select * from public.directorio order by id')).rows;
eq(dirs.map(r => r.telefono), HOY.tel.map(r => r.telefono), '1c. la columna «telefono» del directorio quedó igual (2.6.2 y 3.0 intactas)');
eq((await db.query('select id, updated_at from public.directorio order by id')).rows.map(r => String(r.updated_at)), HOY.updated, '1d. el llenado no cambió updated_at del directorio');
for (const [tabla, filtro, params, tel] of [
  ['directorio', `cargo = 'Secretario' and organismo = $1`, [db.DEP.A.nombre], TEL_A],
  ['dependencias', 'id = $1', [db.DEP.A.id], TEL_DEP],
  ['notificaciones', `destinatario = 'Ana Prueba Ficticia'`, [], TEL_NOTIF]
]) {
  const f = (await db.query(`select telefono, telefono_cifrado, telefono_huella, public.celular_descifrar(telefono_cifrado) as claro from public.${tabla} where ${filtro}`, params)).rows[0];
  eq(f.claro, f.telefono, `1e. ${tabla}: descifrar devuelve lo mismo que la columna actual`);
  eq(f.telefono_huella, huellaJs(tel), `1f. ${tabla}: la huella es el HMAC-SHA256 del número con la clave (calculado en la prueba)`);
  eq([...f.telefono_cifrado.slice(2, 4)], [4, 9], `1g. ${tabla}: cifrado con AES-256 (RFC 4880: versión 4, algoritmo 9)`);
  ok(f.telefono_cifrado.length > 40 && !Buffer.from(f.telefono_cifrado).includes(Buffer.from(f.telefono)), `1g. ${tabla}: el texto cifrado no contiene el número`);
}
eq((await db.query(`select telefono_cifrado is null and telefono_huella is null as v from public.directorio where cargo = 'Director'`)).rows[0].v, true, '1h. celular vacío: columnas nuevas nulas');
eq((await db.query(`select count(*)::int as c from public.notificaciones where telefono = '' and (telefono_cifrado is not null or telefono_huella is not null)`)).rows[0].c, 0, '1i. notificación sin celular: columnas nulas');

// Auditoría: el llenado quedó anotado, sin el cifrado ni la huella, y la cadena sigue íntegra
const audNueva = (await db.query('select tabla, payload, cambios from public.audit_log order by id offset $1', [HOY.auditoria])).rows;
eq(audNueva.map(x => x.tabla).sort(), ['dependencias', 'directorio', 'directorio'], '1j. el llenado deja una fila de auditoría por cada directorio y dependencia con celular');
ok(audNueva.every(r => !/\\x[0-9a-f]{16,}/.test(JSON.stringify(r.payload) + JSON.stringify(r.cambios))), '1k. la auditoría nueva no guarda texto cifrado');
ok(audNueva.every(r => !/57[0-9]{10}/.test(JSON.stringify(r.payload) + JSON.stringify(r.cambios))), '1l. la auditoría nueva no guarda ningún celular completo');
ok(audNueva.some(r => r.payload.telefono_cifrado === '[protegido]' && r.payload.telefono_huella === '[protegido]'), '1m. el payload dice «[protegido]» en las dos columnas nuevas');
ok(audNueva.some(r => r.cambios.telefono_cifrado?.a === '[protegido]' && r.cambios.telefono_cifrado?.de === null), '1n. los cambios dicen «[protegido]» (de nulo a protegido)');
const cadena = async () => (await como(db, 'admin', 'select ok from public.verificar_cadena_auditoria()')).filas[0].ok;
eq(await cadena(), true, '1o. la cadena de auditoría sigue íntegra');

// ===============================================================================================================
// 2. Disparador: altas, cambios, lo escrito a mano y unicidad
// ===============================================================================================================
const idA = await dirId(db, db.DEP.A.nombre, 'Secretario');
const idB = await dirId(db, db.DEP.B.nombre, 'Secretario');
const idSin = await dirId(db, db.DEP.A.nombre, 'Director');
const cif = async id => (await db.query('select telefono_cifrado c, telefono_huella h from public.directorio where id = $1', [id])).rows[0];
const antesA = await cif(idA);

// 2a. alta como la hace la app (con el celular escrito de otro modo): la validación lo normaliza y el cifrado usa el normalizado
let r = await como(db, 'admin', `insert into public.directorio (organismo, cargo, nombre, telefono, correo) values ($1, 'Jefe', 'Carla Prueba Ficticia', '(321) 555-0100', '') returning id, telefono, telefono_huella`,
  { guardar: true, params: [db.DEP.A.nombre] });
eq(r.filas?.[0]?.telefono, '573215550100', '2a. el alta se normaliza como siempre (06/07)');
eq(r.filas?.[0]?.telefono_huella, huellaJs('573215550100'), '2b. la huella es del número ya normalizado');
const idJefe = r.filas[0].id;
eq(valor(await ver(db, 'admin', 'directorio', idJefe)), '573215550100', '2c. el administrador lee el número completo del alta nueva');

// 2d. cambio de celular: se recalcula
r = await como(db, 'admin', `update public.directorio set telefono = '3150001111' where id = ${idJefe} returning telefono_huella`, { guardar: true });
eq(r.filas?.[0]?.telefono_huella, huellaJs('573150001111'), '2d. al cambiar el celular cambia la huella');
eq(valor(await ver(db, 'admin', 'directorio', idJefe)), '573150001111', '2e. y el cifrado: se lee el número nuevo');
// 2f. sin cambio de celular: se conserva el mismo texto cifrado
await como(db, 'admin', `update public.directorio set nombre = 'Carla Maria Prueba Ficticia' where id = ${idJefe}`, { guardar: true });
const cifAntes = bytes((await cif(idJefe)).c);
await como(db, 'admin', `update public.directorio set cargo = 'Jefe de oficina' where id = ${idJefe}`, { guardar: true });
eq(bytes((await cif(idJefe)).c), cifAntes, '2f. si el celular no cambia, el texto cifrado queda igual');
// 2g. lo escrito a mano en las columnas nuevas se ignora (actualización y alta)
await como(db, 'admin', `update public.directorio set telefono_cifrado = '\\x00'::bytea, telefono_huella = 'falsa' where id = ${idJefe}`, { guardar: true });
eq(bytes((await cif(idJefe)).c), cifAntes, '2g. editar a mano telefono_cifrado no sirve');
eq((await cif(idJefe)).h, huellaJs('573150001111'), '2h. editar a mano telefono_huella no sirve');
r = await como(db, 'admin', `insert into public.directorio (organismo, cargo, nombre, telefono, telefono_huella, telefono_cifrado, correo) values ($1, 'Asesor', 'Dora Prueba Ficticia', '3170002222', 'falsa', '\\x00', '') returning telefono_huella`,
  { guardar: true, params: [db.DEP.A.nombre] });
eq(r.filas?.[0]?.telefono_huella, huellaJs('573170002222'), '2i. en un alta también se ignora lo escrito a mano');
// 2j. celular vacío: columnas nulas
r = await como(db, 'admin', `update public.directorio set telefono = '' where id = ${idJefe} returning telefono_cifrado, telefono_huella`, { guardar: true });
eq([r.filas?.[0]?.telefono_cifrado, r.filas?.[0]?.telefono_huella], [null, null], '2j. celular vacío: cifrado y huella nulos');
eq(valor(await ver(db, 'admin', 'directorio', idJefe)), null, '2k. y telefono_de devuelve nulo');
// 2l. unicidad: el mismo número (escrito de otro modo) no entra dos veces
r = await como(db, 'admin', `insert into public.directorio (organismo, cargo, nombre, telefono, correo) values ($1, 'Otro', 'Eva Prueba Ficticia', '300 123 4567', '')`, { params: [db.DEP.B.nombre] });
falla(r, /ux_directorio_telefono|duplicate key/, '2l. el mismo celular en otra dependencia se rechaza');
// 2m. la huella es única por sí sola (aunque la columna en claro no lo vigilara): con los disparadores apagados
await db.exec('begin');
await db.exec(`alter table public.directorio disable trigger trg_dir_zcelular`);
try {
  await db.query('update public.directorio set telefono_huella = (select telefono_huella from public.directorio where id = $1) where id = $2', [idA, idB]);
  ok(false, '2m. el índice único de la huella debía rechazar una huella repetida');
} catch (e) { ok(/ux_directorio_telefono_huella/.test(e.message), '2m. índice único de la huella: ' + e.message); }
await db.exec('rollback');
// 2n. alta en dependencias y notificaciones (disparadores de las otras dos tablas)
r = await como(db, 'admin', `insert into public.notificaciones (organismo, destinatario, telefono, plantilla, n_items, canal, mensaje) values ($1, 'Nuevo', '573181234567', 'p', 1, 'whatsapp', 'x') returning telefono_huella`, { guardar: true, params: [db.DEP.A.nombre] });
eq(r.filas?.[0]?.telefono_huella, huellaJs('573181234567'), '2n. notificaciones: el alta se cifra');
r = await como(db, 'admin', `update public.dependencias set telefono = '573190000001' where id = ${db.DEP.B.id} returning telefono_huella`, { guardar: true });
eq(r.filas?.[0]?.telefono_huella, huellaJs('573190000001'), '2o. dependencias: el cambio se cifra');
// 2p. el backend (UPSERT por organismo y cargo) también pasa por el disparador
r = await como(db, 'admin', `insert into public.directorio (organismo, cargo, nombre, telefono, correo) values ($1, 'Secretario', 'Ana Prueba Ficticia', '3001239999', '')
   on conflict (organismo, cargo) do update set nombre = excluded.nombre, telefono = excluded.telefono, correo = excluded.correo returning telefono_huella`, { guardar: true, params: [db.DEP.A.nombre] });
eq(r.filas?.[0]?.telefono_huella, huellaJs('573001239999'), '2p. el UPSERT del backend recalcula la huella');
await como(db, 'admin', `update public.directorio set telefono = '3001234567' where id = ${idA}`, { guardar: true }); // se deja como estaba
eq((await cif(idA)).h, antesA.h, '2q. volver al número anterior da la misma huella');
// los registros escritos por la app (claves de columna) siguen funcionando: select * trae las columnas nuevas sin romper
r = await como(db, 'admin', 'select * from public.directorio limit 1');
ok(!r.error && 'telefono' in r.filas[0] && 'telefono_cifrado' in r.filas[0], '2r. select * sigue funcionando (trae las dos columnas nuevas además de telefono)');

// ===============================================================================================================
// 3. telefono_de (C3): quién ve qué
// ===============================================================================================================
const nId = await notifId(db);
const COMPLETO = '573001234567', OCULTO = '********4567';
for (const [quien, esperado] of [['admin', COMPLETO], ['alcalde', COMPLETO], ['ci', COMPLETO], ['secA', OCULTO], ['enlA', OCULTO], ['secB', null], ['adminInactivo', null], ['enlInactivo', null]]) {
  eq(valor(await ver(db, quien, 'directorio', idA)), esperado, `3a. directorio, ${quien}`);
}
for (const [quien, esperado] of [['admin', '573001112233'], ['alcalde', '573001112233'], ['ci', '573001112233'], ['secA', '********2233'], ['enlA', '********2233'], ['secB', null], ['adminInactivo', null]]) {
  eq(valor(await ver(db, quien, 'notificaciones', nId)), esperado, `3b. notificaciones, ${quien}`);
}
for (const [quien, esperado] of [['admin', TEL_DEP], ['ci', TEL_DEP], ['secB', '********0001'], ['enlA', '********0001'], ['adminInactivo', null]]) {
  eq(valor(await ver(db, quien, 'dependencias', db.DEP.A.id)), esperado, `3c. dependencias (la lee cualquier rol, 01_schema.sql:343), ${quien}`);
}
eq(valor(await ver(db, 'secB', 'directorio', idB)), '********6543', '3d. el secretario de B ve los últimos 4 de lo suyo');
eq(valor(await ver(db, 'sin_sesion', 'directorio', idA)), null, '3e. sin sesión (authenticated sin usuario): nulo');
falla(await ver(db, 'anon', 'directorio', idA), /permission denied/, '3f. anon no puede llamar telefono_de');
eq(valor(await ver(db, 'admin', 'directorio', 999999)), null, '3g. un id que no existe: nulo');
eq(valor(await ver(db, 'admin', 'directorio', idSin)), null, '3h. fila sin celular: nulo');
falla(await ver(db, 'admin', 'profiles', 1), /no tiene celular protegido/, '3i. otra tabla: error claro');
// 3v. (validador, V42-1) secretario o enlace activo SIN dependencia: la política RLS no le deja ver nada; telefono_de tampoco
for (const quien of ['secSinDep', 'enlSinDep']) {
  eq((await como(db, quien, 'select count(*)::int as c from public.directorio')).filas[0].c, 0, `3v. ${quien}: RLS no le muestra el directorio`);
  eq(valor(await ver(db, quien, 'directorio', idA)), null, `3v. ${quien}: telefono_de del directorio es nulo`);
  eq(valor(await ver(db, quien, 'notificaciones', nId)), null, `3v. ${quien}: telefono_de de notificaciones es nulo`);
}
// 3w. (validador) telefono_de y RLS dicen lo mismo: para cada cuenta y cada fila con celular, hay valor sí y solo si la fila es visible
for (const quien of Object.keys(U)) {
  for (const [tabla, filtro] of [['directorio', "telefono <> ''"], ['notificaciones', "telefono <> ''"], ['dependencias', "telefono <> ''"]]) {
    const todas = (await db.query(`select id from public.${tabla} where ${filtro} order by id`)).rows.map(x => x.id);
    const visibles = new Set((await como(db, quien, `select id from public.${tabla} where ${filtro}`)).filas.map(x => x.id));
    for (const id of todas) {
      const v = valor(await ver(db, quien, tabla, id));
      eq(v !== null, visibles.has(id), `3w. ${quien}, ${tabla} ${id}: telefono_de ${v === null ? "nulo" : "con valor"} y RLS ${visibles.has(id) ? "visible" : "oculta"}`);
    }
  }
}
// 3j. fila aún sin cifrar (compatible): se usa la columna actual, con la misma regla de ocultar
// el dueño de la base deja la fila como una fila vieja (con el disparador apagado, porque encendido repone lo que había)
await db.exec(`alter table public.directorio disable trigger trg_dir_zcelular;
               update public.directorio set telefono_cifrado = null, telefono_huella = null where id = ${idB};
               alter table public.directorio enable trigger trg_dir_zcelular;`);
eq(valor(await ver(db, 'secB', 'directorio', idB)), '********6543', '3j. fila sin cifrar: se usa la columna actual y se oculta igual');
eq(valor(await ver(db, 'admin', 'directorio', idB)), TEL_B, '3k. fila sin cifrar: completo para admin');
// 3l. las internas y Vault no las alcanza ninguna sesión
for (const f of ['public.celular_clave()', `public.celular_descifrar('\\x00'::bytea)`, `public.celular_cifrar('573001234567')`, `public.celular_huella('573001234567')`, `public.celular_normalizar('1')`]) {
  for (const quien of ['admin', 'secA', 'anon']) falla(await como(db, quien, `select ${f}`), /permission denied/, `3l. ${quien} no puede llamar ${f}`);
}
for (const quien of ['admin', 'secA']) falla(await como(db, quien, 'select decrypted_secret from vault.decrypted_secrets'), /permission denied/, `3m. ${quien} no lee Vault`);
await db.exec('set role service_role');
falla(await db.query(`select public.celular_descifrar('\\x00'::bytea)`).then(() => ({}), e => ({ error: e.message })), /permission denied/, '3n. service_role tampoco descifra');
await db.exec('reset role');
// la columna en claro sigue como estaba para quien ya la lee (compatible: nada se quitó)
eq((await como(db, 'secA', `select telefono from public.directorio where id = ${idA}`)).filas[0].telefono, COMPLETO, '3o. modo compatible: la columna actual no cambió para la 2.6.2 y la 3.0');
await como(db, 'admin', `update public.directorio set nombre = 'Beto Prueba Ficticio Dos' where id = ${idB}`, { guardar: true }); // el disparador repone el cifrado
ok((await cif(idB)).c !== null, '3p. una fila vieja sin cifrar se llena sola en su siguiente actualización');

// ===============================================================================================================
// 4. Repetir el script, el 41 repetido y la auditoría
// ===============================================================================================================
const antes2 = {
  cif: (await db.query('select id, telefono_cifrado c, telefono_huella h from public.directorio order by id')).rows.map(r => [r.id, bytes(r.c), r.h]),
  deps: (await db.query('select id, telefono_cifrado c from public.dependencias order by id')).rows.map(r => [r.id, bytes(r.c)]),
  audit: Number((await db.query('select count(*) as c from public.audit_log')).rows[0].c)
};
const verif2 = await ejecutarYVerificar(db, SCRIPT_42);
eq(Object.entries(verif2).filter(([, v]) => v !== true).map(([k]) => k), [], '4a. repetido: la verificación sigue en true');
eq((await db.query('select id, telefono_cifrado c, telefono_huella h from public.directorio order by id')).rows.map(r => [r.id, bytes(r.c), r.h]), antes2.cif, '4b. repetido: los textos cifrados del directorio no cambian');
eq((await db.query('select id, telefono_cifrado c from public.dependencias order by id')).rows.map(r => [r.id, bytes(r.c)]), antes2.deps, '4c. repetido: ni los de dependencias');
eq(Number((await db.query('select count(*) as c from public.audit_log')).rows[0].c), antes2.audit, '4d. repetido: no agrega filas a la auditoría');
eq((await db.query(`select count(*)::int as c from pg_trigger where tgname in ('trg_dir_zcelular','trg_notif_zcelular','trg_deps_zcelular')`)).rows[0].c, 3, '4e. repetido: siguen 3 disparadores');
// el 41 repetido repone la función del 41 (sin proteger el cifrado) y volver a ejecutar el 42 la protege
await db.exec(leerScript('41_auditoria_oculta_celular.sql'));
ok(!(await db.query(`select pg_get_functiondef('public.audit_ocultar_celular(jsonb)'::regprocedure) as d`)).rows[0].d.includes('[protegido]'), '4f. el 41 repetido repone su función (sin proteger el cifrado)');
const v3 = await ejecutarYVerificar(db, SCRIPT_42);
eq(v3.auditoria_protege_cifrado, true, '4g. volver a ejecutar el 42 la protege otra vez');
eq(await cadena(), true, '4h. la cadena de auditoría sigue íntegra después de todo');
// una actualización por la API no deja el cifrado ni el celular en la auditoría
const aAntes = Number((await db.query('select count(*) as c from public.audit_log')).rows[0].c);
await como(db, 'admin', `update public.directorio set telefono = '3140001234' where id = ${idA}`, { guardar: true });
const aud = (await db.query('select payload, cambios from public.audit_log order by id offset $1', [aAntes])).rows;
ok(aud.length === 1, '4i. un cambio de celular deja una fila de auditoría');
ok(aud[0].cambios.telefono.a === '********1234' && aud[0].cambios.telefono_huella.a === '[protegido]' && aud[0].cambios.telefono_cifrado.a === '[protegido]',
  '4j. el cambio queda anotado: celular con últimos 4, cifrado y huella «[protegido]»');
await como(db, 'admin', `update public.directorio set telefono = '3001234567' where id = ${idA}`, { guardar: true });

// ===============================================================================================================
// 5. Copia de seguridad y restauración
// ===============================================================================================================
const TABLAS = [['dependencias', 'id'], ['directorio', 'id'], ['notificaciones', 'id']];
async function hacerCopia(d) {
  const tablasTexto = {};
  await d.exec('set role service_role');
  try {
    for (const [t, orden] of TABLAS) {
      tablasTexto[t] = (await d.query('select public.respaldo_lote($1, $2, 0, 5000) as r', [t, orden])).rows[0].r;
    }
  } finally { await d.exec('reset role'); }
  return { formato: 'control-entes-respaldo', version: 3, creado: '2026-12-08T12:00:00Z', creado_por: 'prueba 42', orden_restauracion: TABLAS.map(([t]) => t),
    conteo: {}, tablas_texto: tablasTexto, archivos: [] };
}
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ce-42-'));
let nCopia = 0;
function restaurarSql(copia, ...opciones) {
  const archivo = path.join(tmp, `copia-${++nCopia}.json`), salida = path.join(tmp, `restaurar-${nCopia}.sql`);
  fs.writeFileSync(archivo, JSON.stringify(copia));
  const rr = spawnSync(process.execPath, [path.join(RAIZ, 'scripts', 'restaurar-respaldo.mjs'), archivo, '--salida', salida, ...opciones], { encoding: 'utf8' });
  assert.strictEqual(rr.status, 0, rr.stderr); n++;
  return fs.readFileSync(salida, 'utf8');
}
const estado = async d => ({
  dir: (await d.query('select id, telefono, telefono_cifrado c, telefono_huella h from public.directorio order by id')).rows.map(r => [r.id, r.telefono, bytes(r.c), r.h]),
  dep: (await d.query('select id, telefono, telefono_cifrado c, telefono_huella h from public.dependencias order by id')).rows.map(r => [r.id, r.telefono, bytes(r.c), r.h]),
  not: (await d.query('select id, telefono, telefono_cifrado c, telefono_huella h from public.notificaciones order by id')).rows.map(r => [r.id, r.telefono, bytes(r.c), r.h])
});
const copia1 = await hacerCopia(db);
ok(/"telefono_cifrado":"\\\\x[0-9a-f]+"/.test(copia1.tablas_texto.directorio), '5a. la copia trae telefono_cifrado en hexadecimal (bytea)');
ok(!copia1.tablas_texto.directorio.includes('[protegido]') && copia1.tablas_texto.directorio.includes('"telefono_huella":"'), '5b. la copia trae la huella');
const E1 = await estado(db);
await db.exec(`begin; set local session_replication_role = replica; delete from public.notificaciones; delete from public.directorio; update public.dependencias set telefono = 'x', telefono_cifrado = null, telefono_huella = null; commit;`);
await db.exec(restaurarSql(copia1));
eq(await estado(db), E1, '5c. restaurar la copia deja las 3 tablas idénticas (celular, cifrado y huella)');
eq(valor(await ver(db, 'admin', 'directorio', idA)), COMPLETO, '5d. después de restaurar, telefono_de sigue descifrando con la misma clave');
// 5e. una copia ANTERIOR al 42 (sin las columnas nuevas) restaurada sobre la base con 42: se vuelve a llenar ejecutando el 42
const sinNuevas = JSON.parse(JSON.stringify(copia1));
for (const t of Object.keys(sinNuevas.tablas_texto)) {
  sinNuevas.tablas_texto[t] = JSON.stringify(JSON.parse(sinNuevas.tablas_texto[t]).map(f => { delete f.telefono_cifrado; delete f.telefono_huella; return f; }));
}
await db.exec(restaurarSql(sinNuevas));
eq((await db.query('select count(*)::int as c from public.directorio where telefono_cifrado is not null')).rows[0].c, 0, '5e. copia anterior al 42: las columnas nuevas quedan vacías');
eq(valor(await ver(db, 'admin', 'directorio', idA)), COMPLETO, '5f. y telefono_de usa la columna actual mientras tanto (modo compatible)');
await ejecutarYVerificar(db, SCRIPT_42);
eq((await estado(db)).dir.map(r => [r[0], r[1], r[3]]), E1.dir.map(r => [r[0], r[1], r[3]]), '5g. volver a ejecutar el 42 llena otra vez (mismas huellas)');
eq((await db.query('select count(*)::int as c from public.directorio where telefono <> \'\' and telefono_cifrado is null')).rows[0].c, 0, '5h. ninguna fila con celular queda sin cifrar');
// 5i. con OTRA clave el cifrado no se descifra (por eso la clave se guarda aparte y se respalda)
await db.query(`update vault.secrets set secret = $1 where name = 'ce_clave_celular'`, [CLAVE_OTRA]);
const otra = await ver(db, 'admin', 'directorio', idA);
falla(otra, /Wrong key or corrupt data/, '5i. con otra clave no se descifra');
// …y no hay nada que cambiar el número por equivocación: la huella ya guardada no coincide con la nueva clave
ok((await cif(idA)).h === huellaJs(COMPLETO, CLAVE) && (await cif(idA)).h !== huellaJs(COMPLETO, CLAVE_OTRA), '5j. la huella guardada es la de la clave original');
// 5k. sin el secreto: un celular nuevo no se guarda (mensaje claro); un registro sin celular sí
await db.query(`delete from vault.secrets where name = 'ce_clave_celular'`);
r = await como(db, 'admin', `insert into public.directorio (organismo, cargo, nombre, telefono, correo) values ($1, 'Sin clave', 'Fabio Prueba Ficticio', '3120009999', '')`, { params: [db.DEP.A.nombre] });
falla(r, /Falta el secreto ce_clave_celular en Vault/, '5k. sin el secreto no se guarda un celular nuevo');
r = await como(db, 'admin', `insert into public.directorio (organismo, cargo, nombre, telefono, correo) values ($1, 'Sin clave', '', '', '') returning id`, { guardar: true, params: [db.DEP.A.nombre] });
ok(!r.error && r.filas.length === 1, '5l. sin el secreto, un registro SIN celular sí se guarda');
r = await como(db, 'admin', `update public.directorio set nombre = 'Cambio sin tocar el celular Ficticio' where id = ${idA}`);
ok(!r.error, '5m. sin el secreto, cambiar otro dato de una fila ya cifrada sí funciona');
await db.query(`insert into vault.secrets (name, secret) values ('ce_clave_celular', $1)`, [CLAVE]);

// ===============================================================================================================
// 6. Lectura previa después y reversa (consultas/deshacer_42.sql)
// ===============================================================================================================
const lp1 = await lecturaPrevia(db);
eq(lp1.audit.audit_ocultar_celular, 'versión del 42', '6a. lectura previa después del 42: versión del 42');
eq(lp1.columnas.length, 6, '6b. lectura previa después del 42: 6 columnas nuevas');
ok(lp1.disparadores.includes('trg_dir_validar') && lp1.disparadores.includes('trg_dir_zcelular') && lp1.disparadores.indexOf('trg_dir_validar') < lp1.disparadores.indexOf('trg_dir_zcelular'),
  '6c. trg_dir_zcelular corre después de trg_dir_validar (orden alfabético)');
const DESHACER = leerConsulta('deshacer_42.sql');
ok(!/drop/i.test(DESHACER) && !/drop/i.test(leerConsulta('lectura_previa_42.sql')), '6d. las consultas del 42 tampoco contienen «drop»');
const updatedAntes = (await db.query('select id, updated_at from public.directorio order by id')).rows.map(x => String(x.updated_at));
const rev = await ejecutarYVerificar(db, DESHACER);
eq(Object.entries(rev).filter(([, v]) => v !== true).map(([k]) => k), [], '6e. reversa: verificación en true (disparadores apagados, columnas nuevas vacías)');
eq((await db.query('select id, updated_at from public.directorio order by id')).rows.map(x => String(x.updated_at)), updatedAntes, '6f. la reversa no cambia updated_at del directorio');
eq(valor(await ver(db, 'secA', 'directorio', idA)), OCULTO, '6g. después de la reversa telefono_de usa la columna actual (sigue funcionando)');
eq(valor(await ver(db, 'admin', 'directorio', idA)), COMPLETO, '6h. y el administrador lo ve completo');
await como(db, 'admin', `update public.directorio set telefono = '3140005555' where id = ${idA}`, { guardar: true });
eq((await cif(idA)).c, null, '6i. con la reversa aplicada, un cambio de celular ya no cifra (no deja un número viejo cifrado)');
eq(valor(await ver(db, 'admin', 'directorio', idA)), '573140005555', '6j. y telefono_de devuelve el número nuevo, no uno viejo');
// 6o. (validador, V42-2) con la reversa aplicada los disparadores están apagados: un administrador puede escribir por la API valores
// falsos en las columnas nuevas. Al repetir el 42 deben reemplazarse (antes solo se llenaban las filas con nulos).
await como(db, 'admin', `update public.directorio set telefono_huella = 'falsa', telefono_cifrado = '\\x00'::bytea where id = ${idB}`, { guardar: true });
await como(db, 'admin', `update public.directorio set telefono_huella = 'falsa-sin-celular', telefono_cifrado = '\\x01'::bytea where id = ${idSin}`, { guardar: true });
eq((await cif(idB)).h, 'falsa', '6o. (preparación) con la reversa, lo escrito a mano queda');
const rev2 = await ejecutarYVerificar(db, DESHACER);
eq(rev2.disparadores_apagados, true, '6k. la reversa se puede repetir');
const v6 = await ejecutarYVerificar(db, SCRIPT_42);
eq(Object.entries(v6).filter(([, v]) => v !== true).map(([k]) => k), [], '6l. volver a ejecutar el 42 deja todo como antes (verificación en true)');
eq((await cif(idA)).h, huellaJs('573140005555'), '6m. y vuelve a llenar las columnas');
// (la reversa repetida ya vació lo escrito a mano; se vuelve a escribir con los disparadores apagados y se repite el 42)
await ejecutarYVerificar(db, DESHACER);
await como(db, 'admin', `update public.directorio set telefono_huella = 'falsa', telefono_cifrado = '\\x00'::bytea where id = ${idB}`, { guardar: true });
await como(db, 'admin', `update public.directorio set telefono_huella = 'falsa-sin-celular', telefono_cifrado = '\\x01'::bytea where id = ${idSin}`, { guardar: true });
await db.query(`update public.directorio set telefono_huella = null where id = $1`, [idA]); // solo la huella vacía
const v6b = await ejecutarYVerificar(db, SCRIPT_42);
eq(Object.entries(v6b).filter(([, v]) => v !== true).map(([k]) => k), [], '6p. repetir el 42 tras escribir a mano durante la reversa: verificación en true');
eq((await cif(idB)).h, huellaJs(TEL_B), '6q. la huella falsa se reemplaza por la del celular');
eq((await db.query('select public.celular_descifrar(telefono_cifrado) as t from public.directorio where id = $1', [idB])).rows[0].t, TEL_B, '6r. el cifrado falso se reemplaza');
eq([(await cif(idSin)).c, (await cif(idSin)).h], [null, null], '6s. en una fila sin celular, lo escrito a mano se vacía');
eq((await db.query(`select count(*)::int as c from pg_trigger where tgname like 'trg\_%zcelular' and tgenabled = 'O'`)).rows[0].c, 3, '6n. los tres disparadores quedan encendidos');

// 6t. clave perdida (16-dic-2026): se crea OTRA clave y se repite el 42 con los disparadores encendidos. Mientras «telefono»
// siga en claro no se pierde ningún número: todo queda cifrado con la clave nueva.
const telAntes = (await estado(db)).dir.map(x => x[1]);
await db.query(`update vault.secrets set secret = $1 where name = 'ce_clave_celular'`, [CLAVE_OTRA]);
falla(await ver(db, 'admin', 'directorio', idB), /Wrong key or corrupt data/, '6t. (preparación) con la clave nueva lo viejo no se descifra');
const v6t = await ejecutarYVerificar(db, SCRIPT_42);
eq(Object.entries(v6t).filter(([, v]) => v !== true).map(([k]) => k), [], '6u. repetir el 42 con la clave nueva: verificación en true');
const E6 = await estado(db);
eq(E6.dir.map(x => x[1]), telAntes, '6v. la columna «telefono» no cambió');
for (const [tabla, filas] of Object.entries(E6)) {
  ok(filas.some(x => x[1]), `6w. (preparación) ${tabla} tiene celulares`);
  for (const [id, tel, , h] of filas) eq(h, tel ? huellaJs(tel, CLAVE_OTRA) : null, `6w. ${tabla} ${id}: huella con la clave nueva`);
}
eq(valor(await ver(db, 'admin', 'directorio', idB)), TEL_B, '6x. telefono_de vuelve a descifrar');
eq(await cadena(), true, '6y. la cadena de auditoría sigue íntegra');
// 6z. (2.º validador) cuando la columna en claro ya se vació (C6, sin hacer) el cifrado es la única copia: ni repetir el 42 ni la reversa lo borran
for (const tabla of ['directorio', 'dependencias', 'notificaciones']) {
  const guardado = (await db.query(`select id, telefono from public.${tabla}`)).rows;
  await db.exec(`begin; set local session_replication_role = replica; update public.${tabla} set telefono = ''; commit;`);
  const cifrados = async () => (await db.query(`select id, telefono_cifrado c from public.${tabla} order by id`)).rows.map(x => [x.id, bytes(x.c)]);
  const unicos = await cifrados();
  falla(await intentar(db), /borraría la única copia/, `6z. ${tabla} sin columna en claro: el 42 no se repite`);
  falla(await intentar(db, DESHACER), /borraría la única copia/, `6z. ${tabla} sin columna en claro: la reversa no se aplica`);
  eq(await cifrados(), unicos, `6z. ${tabla}: los celulares cifrados siguen ahí`);
  await db.exec('begin; set local session_replication_role = replica;');
  for (const x of guardado) await db.query(`update public.${tabla} set telefono = $2 where id = $1`, [x.id, x.telefono]);
  await db.exec('commit');
}
await db.close();

// ===============================================================================================================
// 7. Convivencia con 43 a 53 sobre las dos bases de Supabase (16-dic-2026)
// ===============================================================================================================
const FRASE = 'frase FICTICIA solo para la prueba 42';
/* Todo lo de public que el 42 NO debe cambiar: políticas, funciones (menos las suyas y audit_ocultar_celular) y disparadores */
const resto = async d => (await d.query(`
  select 'politica' as t, tablename || '.' || policyname as n, md5(concat_ws('|', cmd, roles::text, qual, with_check)) as h from pg_policies where schemaname = 'public'
  union all
  select 'funcion', p.oid::regprocedure::text, md5(p.prosrc || coalesce(p.proacl::text, '') || p.prosecdef::text || coalesce(p.proconfig::text, ''))
    from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname !~ '^celular_' and p.proname not in ('telefono_de', 'audit_ocultar_celular')
  union all
  select 'disparador', tgrelid::regclass::text || '.' || tgname, tgenabled::text || pg_get_triggerdef(oid) from pg_trigger where not tgisinternal and tgname !~ 'zcelular$'
  order by 1, 2`)).rows;
for (const [nombre, faltan] of [['producción (sin 24 ni 37)', ['24', '37']], ['control-entes-prueba (con 24 y 37)', []]]) {
  const b = await nuevaBase(instaladorSin(faltan));
  const hay = (await b.query(`select to_regclass('public.pm_avisos') is not null as t24, exists (select 1 from pg_roles where rolname = 'ce_app') as t37,
    to_regclass('public.descargas') is not null as t53, exists (select 1 from pg_proc where proname = 'pm_planes_suscripcion_guard') as t43`)).rows[0];
  eq(hay, { t24: !faltan.length, t37: !faltan.length, t53: true, t43: true }, `7a. ${nombre}: la base es la esperada`);
  await datosDeHoy(b);
  await b.exec(VAULT);
  await b.query(`insert into vault.secrets (name, secret) values ('ce_clave_celular', $1)`, [CLAVE]);
  const sin42 = await hacerCopia(b);
  const antes = await resto(b);
  const lp = await lecturaPrevia(b);
  eq([lp.audit.audit_ocultar_celular, lp.audit.audit_trigger_usa_la_funcion, lp.columnas.length], ['versión del 41', true, 0], `7b. ${nombre}: la lectura previa da lo esperado`);
  for (const vez of [1, 2]) {
    const v = await ejecutarYVerificar(b, SCRIPT_42);
    eq(Object.entries(v).filter(([, x]) => x !== true).map(([k]) => k), [], `7c. ${nombre}: verificación en true (vez ${vez})`);
  }
  eq(await resto(b), antes, `7d. ${nombre}: políticas, demás funciones y demás disparadores idénticos`);
  // La 3.0 sigue igual: escribe y lee «telefono» con sus columnas (frontend/src/datos/supabase/index.ts)
  const g = await como(b, 'admin', `insert into public.directorio (organismo, cargo, nombre, telefono, correo) values ($1, 'Jefe', 'Gil Prueba Ficticio', '3157778888', '') returning id, telefono, telefono_huella`, { guardar: true, params: [b.DEP.A.nombre] });
  eq([g.filas?.[0]?.telefono, g.filas?.[0]?.telefono_huella], ['573157778888', huellaJs('573157778888')], `7e. ${nombre}: guardar un celular funciona y queda cifrado ${g.error || ''}`);
  eq((await como(b, 'secA', 'select telefono from public.directorio where id = ' + g.filas[0].id)).filas, [{ telefono: '573157778888' }], `7f. ${nombre}: leer la columna «telefono» funciona como hoy`);
  // 52: cambiar Configuración se sigue auditando; auditoría sin números ni cifrado; cadena íntegra
  const cfg = await como(b, 'admin', 'update public.config set dias_rojo = coalesce(dias_rojo, 5) + 1 where id = 1', { guardar: true });
  ok(!cfg.error && cfg.cambiadas === 1, `7g. ${nombre}: Configuración se guarda (52) ${cfg.error || ''}`);
  const aud = JSON.stringify((await b.query('select * from public.audit_log')).rows);
  ok(aud.includes('********8888') && !aud.includes('573157778888') && !aud.includes(huellaJs('573157778888')), `7h. ${nombre}: la auditoría no guarda el número ni la huella`);
  ok(!/"telefono_cifrado":"\\*x[0-9a-f]/.test(aud), `7i. ${nombre}: la auditoría no guarda el texto cifrado`);
  eq((await como(b, 'admin', 'select ok from public.verificar_cadena_auditoria()')).filas[0].ok, true, `7j. ${nombre}: cadena íntegra`);
  // Copia como la hace hoy la función respaldo: json.gz cifrado (CEAES1); se restaura con la frase
  const E = await estado(b), con42 = await hacerCopia(b);
  const bytesCopia = Buffer.from(await cifrar(new Uint8Array(zlib.gzipSync(JSON.stringify(con42))), FRASE));
  ok(estaCifrado(bytesCopia) && !bytesCopia.includes('telefono_cifrado'), `7k. ${nombre}: la copia va cifrada`);
  const archivo = path.join(tmp, 'copia-cifrada.json.gz'), salida = path.join(tmp, 'copia-cifrada.sql');
  fs.writeFileSync(archivo, bytesCopia);
  const rr = spawnSync(process.execPath, [path.join(RAIZ, 'scripts', 'restaurar-respaldo.mjs'), archivo, '--salida', salida], { encoding: 'utf8', env: { ...process.env, RESPALDO_CLAVE: FRASE } });
  eq(rr.status, 0, `7l. ${nombre}: la copia cifrada se abre con la frase ${rr.stderr}`);
  await b.exec(`begin; set local session_replication_role = replica; delete from public.notificaciones; delete from public.directorio; commit;`);
  await b.exec(fs.readFileSync(salida, 'utf8'));
  eq(await estado(b), E, `7m. ${nombre}: restaurada, las 3 tablas quedan idénticas`);
  // Copia de ANTES del 42 sobre la base con 42: los números vuelven y, al repetir el 42, quedan cifrados
  await b.exec(restaurarSql(sin42));
  await ejecutarYVerificar(b, SCRIPT_42);
  ok((await estado(b)).dir.every(([, tel, c, h]) => (tel ? c && h === huellaJs(tel) : !c && !h)), `7n. ${nombre}: una copia anterior al 42 se restaura y se vuelve a cifrar`);
  await b.close();
  // Una copia CON el 42 también se restaura en una base que no lo tiene (se detiene y nombra las columnas de más; se descartan con --sin-columnas)
  if (!faltan.length) {
    const c = await nuevaBase();
    const falla = await c.exec(restaurarSql(con42)).then(() => '', e => e.message);
    await c.exec('rollback');
    const deMas = falla.match(/le faltan columnas que vienen en la copia: ([\w.,]+)\. Instale/)?.[1] ?? '';
    eq(deMas.split(',').length, 6, '7o. en una base sin el 42 la restauración se detiene y nombra las 6 columnas del 42');
    await c.exec(restaurarSql(con42, '--sin-columnas', deMas));
    eq((await c.query('select telefono from public.directorio order by id')).rows.map(x => x.telefono), E.dir.map(x => x[1]), '7o. la copia con 42 se restaura en una base sin el 42');
    await c.close();
  }
}
// ===============================================================================================================
// 8. (2.º validador) Con los permisos de Supabase: postgres no es superusuario y sobre Vault solo tiene lo que le da
// supabase/postgres (ansible/files/postgresql_extension_custom_scripts/supabase_vault/after-create.sql, Vault 0.3.x).
// Las demás secciones corren como superusuario, que se salta esos permisos.
// ===============================================================================================================
{
  const b = await nuevaBase();
  await datosDeHoy(b);
  await b.exec(VAULT);
  await b.exec(`create role duena nosuperuser nologin bypassrls createrole;
    grant usage on schema vault, extensions, auth, storage to duena; grant usage, create on schema public to duena;
    grant select, delete on vault.secrets, vault.decrypted_secrets to duena;
    grant execute on function vault.create_secret to duena;
    grant select on all tables in schema auth to duena; grant execute on all functions in schema auth to duena;
    do $$ declare r record; begin
      for r in select c.oid::regclass as o from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v', 'p')
      loop execute format('alter table %s owner to duena', r.o); end loop;
      for r in select p.oid::regprocedure as o from pg_proc p where p.pronamespace = 'public'::regnamespace
      loop execute format('alter function %s owner to duena', r.o); end loop;
    end $$;`);
  const comoDuena = async sql => { await b.exec('set role duena'); try { return await b.exec(sql); } finally { await b.exec('rollback; reset role'); } };
  await comoDuena(`select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'ce_clave_celular', 'Clave del cifrado del celular (script 42)')`);
  const guia = (await comoDuena(`select name, length(decrypted_secret) >= 32 as clave_ok from vault.decrypted_secrets where name = 'ce_clave_celular'`))[0].rows;
  eq(guia, [{ name: 'ce_clave_celular', clave_ok: true }], '8a. la línea de la guía (§2a) crea la clave y la comprobación da true');
  let repetido = '';
  try { await comoDuena(`select vault.create_secret('x', 'ce_clave_celular')`); } catch (e) { repetido = e.message; }
  ok(/duplicate key/.test(repetido), '8b. crearla dos veces da «duplicate key», como dice la guía');
  const v = (await comoDuena(SCRIPT_42)).at(-1).rows[0];
  eq(Object.entries(v).filter(([, x]) => x !== true).map(([k]) => k), [], '8c. sin ser superusuario el 42 se ejecuta: verificación en true');
  const alta = await como(b, 'admin', `insert into public.directorio (organismo, cargo, nombre, telefono, correo) values ($1, 'Jefe', 'Hugo Prueba Ficticio', '3156667777', '') returning id`, { guardar: true, params: [b.DEP.A.nombre] });
  ok(!alta.error, `8d. una sesión guarda un celular y el disparador lee la clave como su dueño ${alta.error || ''}`);
  eq([valor(await ver(b, 'admin', 'directorio', alta.filas[0].id)), valor(await ver(b, 'secA', 'directorio', alta.filas[0].id))], ['573156667777', '********7777'], '8e. telefono_de descifra con los permisos de su dueño');
  const rv = (await comoDuena(DESHACER)).at(-1).rows[0];
  eq(Object.values(rv).every(x => x === true), true, '8f. la reversa también corre sin ser superusuario');
  await b.close();
}
fs.rmSync(tmp, { recursive: true, force: true });

console.log(`cifrado-celular-42.test.mjs${MUTAR ? ' [CE_MUTAR=' + MUTAR + ']' : ''}: ${n} verificaciones OK`);
