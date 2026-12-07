/* Pruebas de la función gestion-cuentas (supabase/functions/gestion-cuentas) frente al hallazgo L-53 (7-dic-2026):
   con el registro público de Auth abierto, una cuenta puede existir sin haber pasado por la función, con una contraseña
   que eligió quien la registró (incluso con el correo de otra persona). Al invitar, preparar o activar esa cuenta, la
   función debe reemplazar esa contraseña por una aleatoria y enviar el enlace al correo, con un mensaje veraz; y no
   debe tocar la contraseña de una cuenta de confianza (nacida por invitación o creada/asegurada por la función).

   Cómo: se ejecuta el código REAL de la función (la versión unida que genera scripts/funcion-para-pegar.mjs, sin los
   tipos de TypeScript) en Node, con Deno.serve y supabase-js simulados en memoria. Sin Supabase, sin red y sin correo.
   `node tests/gestion-cuentas.test.mjs`. Con CE_GC_FUENTE=<archivo .ts> se prueba otra versión (p. ej. la anterior a la
   corrección, para comprobar que estas pruebas fallan sin ella). */
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let n = 0;
const ok = () => n++;

const { stripTypeScriptTypes } = require('node:module');
if (typeof stripTypeScriptTypes !== 'function') {
  console.log('Se omiten las pruebas de gestion-cuentas: esta versión de Node no trae module.stripTypeScriptTypes.');
  process.exit(0);
}

// ---------------------------------------------------------------- 1. Reglas puras (./reglas.js)
const R = await import(pathToFileURL(path.join(RAIZ, 'supabase', 'functions', 'gestion-cuentas', 'reglas.js')).href);
assert.strictEqual(R.cuentaDeConfianza(null), false); ok();
assert.strictEqual(R.cuentaDeConfianza({}), false); ok();
assert.strictEqual(R.cuentaDeConfianza({ invited_at: '2026-11-01T00:00:00Z' }), true); ok();
assert.strictEqual(R.cuentaDeConfianza({ app_metadata: { [R.MARCA_SEGURA]: true } }), true); ok();
// user_metadata lo escribe el propio usuario (signUp options.data): NUNCA cuenta como marca de confianza
assert.strictEqual(R.cuentaDeConfianza({ user_metadata: { [R.MARCA_SEGURA]: true }, app_metadata: { provider: 'email' } }), false); ok();
assert.strictEqual(R.cuentaDeConfianza({ app_metadata: { [R.MARCA_SEGURA]: 'true' } }), false); ok(); // solo el booleano
assert.strictEqual(R.cuentaDeConfianza({ email_confirmed_at: '2026-12-01T00:00:00Z' }), false); ok(); // confirmar el correo no basta
assert.throws(() => R.atributosAsegurar('corta', false)); ok();
{
  const a = R.atributosAsegurar('x'.repeat(72), true);
  assert.deepStrictEqual(a, { password: 'x'.repeat(72), email_confirm: true, app_metadata: { ce_cuenta_segura: true }, ban_duration: '876000h' }); ok();
  assert.strictEqual(R.atributosAsegurar('x'.repeat(72), false).ban_duration, 'none'); ok();
}

// ---------------------------------------------------------------- 2. La función real con Supabase simulado
const fuente = process.env.CE_GC_FUENTE
  ? fs.readFileSync(process.env.CE_GC_FUENTE, 'utf8')
  : (await import(pathToFileURL(path.join(RAIZ, 'scripts', 'funcion-para-pegar.mjs')).href)).unir('gestion-cuentas');
assert.ok(!/from '\.\/reglas\.js'/.test(fuente)); ok(); // la versión para pegar en el panel lleva las reglas adentro
const IMPORT = "import { createClient } from 'jsr:@supabase/supabase-js@2.45.4';";
assert.ok(fuente.includes(IMPORT), 'la función debe importar supabase-js 2.45.4'); ok();
const js = stripTypeScriptTypes(fuente.replace(IMPORT, 'const { createClient } = globalThis.__supabaseFalso;'));
const tmp = path.join(os.tmpdir(), `gestion-cuentas-${process.pid}.mjs`);
fs.writeFileSync(tmp, js);
let atender;
globalThis.Deno = {
  env: { get: k => ({ SUPABASE_URL: 'http://falso', SUPABASE_SERVICE_ROLE_KEY: 'falsa', SITIO_URL: 'https://sitio/v3/' })[k] },
  serve: h => (atender = h)
};
let S; // estado del Supabase simulado; se reinicia en cada caso
globalThis.__supabaseFalso = { createClient: () => clienteFalso() };
await import(pathToFileURL(tmp).href);
fs.unlinkSync(tmp);
assert.strictEqual(typeof atender, 'function'); ok();

const ADMIN = '00000000-0000-4000-8000-000000000001';
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const JWT = `${b64({ alg: 'none' })}.${b64({ sub: ADMIN, aal: 'aal2' })}.firma`;
let siguiente = 100;
const nuevoId = () => `00000000-0000-4000-8000-${String(siguiente++).padStart(12, '0')}`;

function reiniciar() {
  S = { usuarios: new Map(), tablas: { profiles: [], cuentas_eventos: [], dependencias: [{ id: 7, nombre: 'Secretaría de Prueba' }] }, correos: [], llamadas: [] };
  agregarUsuario({ id: ADMIN, email: 'admin@cali.gov.co', invited_at: '2026-01-01T00:00:00Z', confirmado: true, clave: 'clave-del-admin', activo: true, rol: 'admin' });
}
// Como el disparador handle_new_user desde el script 45: el perfil nace inactivo con rol 'enlace'
function agregarUsuario({ id = nuevoId(), email, invited_at = null, confirmado = false, clave = null, activo = false, rol = 'enlace', app_metadata = { provider: 'email' }, user_metadata = {}, sesiones = 0, ban = 'none' }) {
  S.usuarios.set(id, { id, email, invited_at, email_confirmed_at: confirmado ? '2026-12-01T00:00:00Z' : null, clave, app_metadata, user_metadata, sesiones, ban });
  S.tablas.profiles.push({ id, email, nombre: '', rol, dependencia_id: null, activo });
  return id;
}
const perfil = id => S.tablas.profiles.find(p => p.id === id);

function clienteFalso() {
  const consulta = tabla => {
    const q = { op: 'select', filtros: [], payload: null, devolver: false };
    const filas = () => S.tablas[tabla].filter(f => q.filtros.every(([c, v, i]) => (i ? String(f[c]).toLowerCase() === String(v).toLowerCase() : f[c] === v)));
    const ejecutar = () => {
      if (q.op === 'update') for (const f of filas()) Object.assign(f, q.payload);
      if (q.op === 'insert') {
        const fila = { id: S.tablas[tabla].length + 1000, ...q.payload };
        S.tablas[tabla].push(fila);
        return { data: fila, error: null };
      }
      return { data: null, error: null };
    };
    Object.assign(q, {
      select() { if (q.op === 'insert') q.devolver = true; return q; },
      eq(c, v) { q.filtros.push([c, v, false]); return q; },
      ilike(c, v) { q.filtros.push([c, v, true]); return q; },
      update(p) { q.op = 'update'; q.payload = p; return q; },
      insert(p) { q.op = 'insert'; q.payload = p; return q; },
      async maybeSingle() { return { data: filas()[0] ?? null, error: null }; },
      async single() { return ejecutar(); },
      then(res, rej) { try { res(ejecutar()); } catch (e) { rej(e); } }
    });
    return q;
  };
  const publico = u => u && { id: u.id, email: u.email, invited_at: u.invited_at ?? undefined, email_confirmed_at: u.email_confirmed_at ?? undefined, app_metadata: u.app_metadata, user_metadata: u.user_metadata };
  return {
    from: consulta,
    auth: {
      async getUser(jwt) { return jwt === JWT ? { data: { user: { id: ADMIN } }, error: null } : { data: { user: null }, error: { message: 'jwt' } }; },
      async resetPasswordForEmail(correo, opciones) { S.correos.push({ tipo: 'recuperacion', correo, opciones }); return { data: {}, error: S.fallaCorreo ? { message: 'SMTP caído' } : null }; },
      admin: {
        async getUserById(id) {
          S.llamadas.push(['getUserById', id]);
          if (S.fallaLeer) return { data: { user: null }, error: { message: 'Auth no responde' } };
          const u = S.usuarios.get(id);
          return u ? { data: { user: publico(u) }, error: null } : { data: { user: null }, error: { message: 'User not found' } };
        },
        async updateUserById(id, a) {
          S.llamadas.push(['updateUserById', id, a]);
          const u = S.usuarios.get(id);
          if (!u) return { data: { user: null }, error: { message: 'User not found' } };
          // Como el servidor de Auth (supabase/auth, internal/api/admin.go y models/user.go UpdatePassword): cambiar la
          // contraseña cierra todas las sesiones; app_metadata se combina clave por clave
          if (a.password !== undefined) { u.clave = a.password; u.sesiones = 0; }
          if (a.email !== undefined) u.email = a.email;
          if (a.email_confirm) u.email_confirmed_at = u.email_confirmed_at ?? '2026-12-07T00:00:00Z';
          if (a.app_metadata) u.app_metadata = { ...u.app_metadata, ...a.app_metadata };
          if (a.user_metadata) u.user_metadata = a.user_metadata;
          if (a.ban_duration !== undefined) u.ban = a.ban_duration;
          return { data: { user: publico(u) }, error: null };
        },
        async inviteUserByEmail(email, opciones) {
          S.llamadas.push(['inviteUserByEmail', email]);
          const id = agregarUsuario({ email, invited_at: '2026-12-07T00:00:00Z', user_metadata: opciones?.data ?? {} });
          S.correos.push({ tipo: 'invitacion', correo: email, opciones });
          return { data: { user: publico(S.usuarios.get(id)) }, error: null };
        },
        async createUser(a) {
          S.llamadas.push(['createUser', a.email, a]);
          const id = agregarUsuario({ email: a.email, confirmado: a.email_confirm, clave: a.password, app_metadata: { provider: 'email', ...(a.app_metadata ?? {}) }, user_metadata: a.user_metadata ?? {}, ban: a.ban_duration ?? 'none' });
          return { data: { user: publico(S.usuarios.get(id)) }, error: null };
        }
      }
    }
  };
}
const llamar = async cuerpo => {
  const res = await atender(new Request('http://falso/gestion-cuentas', { method: 'POST', headers: { Authorization: 'Bearer ' + JWT }, body: JSON.stringify(cuerpo) }));
  return { estado: res.status, cuerpo: await res.json() };
};
// Cuenta creada por el registro público con el correo de otra persona: contraseña del atacante, correo confirmado (el
// filtro del correo institucional abre los enlaces solo) y una sesión abierta.
const cuentaDelAtacante = (email = 'victima@cali.gov.co') =>
  agregarUsuario({ email, confirmado: true, clave: 'clave-del-atacante', sesiones: 1 });

// --- 2a. «Invitar» un correo que ya existía por el registro público (L-53, punto 1)
{
  reiniciar();
  const id = cuentaDelAtacante();
  const r = await llamar({ accion: 'invitar', correo: 'victima@cali.gov.co', nombre: 'Víctima De Prueba', rol: 'control_interno' });
  const u = S.usuarios.get(id);
  assert.strictEqual(r.estado, 200, JSON.stringify(r.cuerpo)); ok();
  assert.notStrictEqual(u.clave, 'clave-del-atacante', 'la contraseña de quien registró la cuenta sigue sirviendo'); ok();
  assert.ok(typeof u.clave === 'string' && u.clave.length >= 64); ok(); // aleatoria (dos UUID)
  assert.strictEqual(u.sesiones, 0); ok();
  assert.strictEqual(u.app_metadata.ce_cuenta_segura, true); ok();
  assert.strictEqual(u.ban, 'none'); ok();
  assert.strictEqual(perfil(id).activo, true); ok();
  assert.strictEqual(perfil(id).rol, 'control_interno'); ok();
  assert.deepStrictEqual(S.correos.map(c => [c.tipo, c.correo, c.opciones?.redirectTo]), [['recuperacion', 'victima@cali.gov.co', 'https://sitio/v3/']]); ok();
  assert.ok(!/Invitación enviada/.test(r.cuerpo.mensaje), 'el mensaje no puede decir que se envió una invitación'); ok();
  assert.match(r.cuerpo.mensaje, /ya existía y no se creó por invitación, así que se reinició su contraseña/); ok();
  assert.ok(!S.llamadas.some(l => l[0] === 'inviteUserByEmail')); ok();
  const ev = S.tablas.cuentas_eventos.at(-1);
  assert.strictEqual(ev.accion, 'invitar'); ok();
  assert.strictEqual(ev.detalle.clave_reiniciada, true); ok();
  assert.ok(!JSON.stringify(S.tablas.cuentas_eventos).includes(u.clave), 'la contraseña no se registra'); ok();
}

// --- 2b. «Activar e invitar» una cuenta del registro público (L-53, punto 2)
{
  reiniciar();
  const id = cuentaDelAtacante();
  const r = await llamar({ accion: 'activar_invitar', id });
  const u = S.usuarios.get(id);
  assert.strictEqual(r.estado, 200); ok();
  assert.notStrictEqual(u.clave, 'clave-del-atacante'); ok();
  assert.strictEqual(u.sesiones, 0); ok();
  assert.strictEqual(perfil(id).activo, true); ok();
  assert.strictEqual(S.correos.length, 1); ok();
  assert.strictEqual(r.cuerpo.mensaje, 'Cuenta activada. La cuenta no se creó por invitación, así que se reinició su contraseña (la que tenía ya no sirve) y se envió a victima@cali.gov.co el enlace para definir una nueva.'); ok();
}

// --- 2c. «Activar» (Otras cuentas en la 3.0) una cuenta del registro público (L-53, punto 2)
{
  reiniciar();
  const id = cuentaDelAtacante();
  const r = await llamar({ accion: 'activar', id });
  const u = S.usuarios.get(id);
  assert.strictEqual(r.estado, 200); ok();
  assert.notStrictEqual(u.clave, 'clave-del-atacante'); ok();
  assert.strictEqual(perfil(id).activo, true); ok();
  assert.deepStrictEqual(S.correos.map(c => c.correo), ['victima@cali.gov.co']); ok();
  assert.match(r.cuerpo.mensaje, /se reinició su contraseña/); ok();
  // Si el correo falla, el mensaje lo dice (no se disfraza)
  reiniciar();
  const id2 = cuentaDelAtacante();
  S.fallaCorreo = true;
  const r2 = await llamar({ accion: 'activar', id: id2 });
  assert.match(r2.cuerpo.mensaje, /se reinició su contraseña \(la que tenía ya no sirve\), pero no se pudo enviar el enlace \(SMTP caído\)/); ok();
}

// --- 2d. «Preparar» un correo que ya existía (inactivo) por el registro público: se asegura, queda bloqueada, sin correo
{
  reiniciar();
  const id = cuentaDelAtacante();
  const r = await llamar({ accion: 'preparar', correo: 'victima@cali.gov.co', nombre: 'Víctima De Prueba', rol: 'secretario', dependencia: 'Secretaría de Prueba' });
  const u = S.usuarios.get(id);
  assert.strictEqual(r.estado, 200); ok();
  assert.notStrictEqual(u.clave, 'clave-del-atacante'); ok();
  assert.strictEqual(u.ban, '876000h'); ok();
  assert.strictEqual(perfil(id).activo, false); ok();
  assert.strictEqual(S.correos.length, 0); ok();
  assert.match(r.cuerpo.mensaje, /^Cuenta preparada para victima@cali\.gov\.co, sin activar y sin enviar correo\. Ya existía y no se creó por invitación/); ok();
}

// --- 2e. Flujo legítimo: invitar a alguien nuevo (sin cambios: invitación de Auth y el mismo mensaje)
{
  reiniciar();
  const r = await llamar({ accion: 'invitar', correo: 'nueva@cali.gov.co', nombre: 'Persona Nueva', rol: 'alcalde' });
  assert.strictEqual(r.estado, 200); ok();
  assert.strictEqual(r.cuerpo.mensaje, 'Invitación enviada a nueva@cali.gov.co.'); ok();
  assert.deepStrictEqual(S.correos.map(c => c.tipo), ['invitacion']); ok();
  assert.ok(!S.llamadas.some(l => l[0] === 'updateUserById')); ok(); // no toca la cuenta recién invitada
  assert.strictEqual(perfil(r.cuerpo.id).activo, true); ok();
}

// --- 2f. Flujo legítimo: reactivar a alguien que entró por invitación y tiene su propia contraseña
{
  reiniciar();
  const id = agregarUsuario({ email: 'legitima@cali.gov.co', invited_at: '2026-11-01T00:00:00Z', confirmado: true, clave: 'clave-propia', ban: '876000h', sesiones: 0 });
  const r = await llamar({ accion: 'activar', id });
  assert.strictEqual(r.cuerpo.mensaje, 'Cuenta activada.'); ok();
  assert.strictEqual(S.usuarios.get(id).clave, 'clave-propia'); ok();
  assert.strictEqual(S.usuarios.get(id).ban, 'none'); ok();
  assert.strictEqual(S.correos.length, 0); ok();
  // «Activar e invitar»: mismo mensaje de siempre y su contraseña intacta
  reiniciar();
  const id2 = agregarUsuario({ email: 'legitima@cali.gov.co', invited_at: '2026-11-01T00:00:00Z', confirmado: true, clave: 'clave-propia', ban: '876000h' });
  const r2 = await llamar({ accion: 'activar_invitar', id: id2 });
  assert.strictEqual(r2.cuerpo.mensaje, 'Cuenta activada. Se envió a legitima@cali.gov.co el enlace para definir su contraseña.'); ok();
  assert.strictEqual(S.usuarios.get(id2).clave, 'clave-propia'); ok();
  assert.strictEqual(S.usuarios.get(id2).ban, 'none'); ok();
  // «Invitar» de nuevo a alguien que ya tenía cuenta legítima: no se reinicia, se desbloquea y el mensaje es veraz
  reiniciar();
  const id3 = agregarUsuario({ email: 'legitima@cali.gov.co', invited_at: '2026-11-01T00:00:00Z', confirmado: true, clave: 'clave-propia', ban: '876000h' });
  const r3 = await llamar({ accion: 'invitar', correo: 'legitima@cali.gov.co', nombre: 'Persona Legítima', rol: 'alcalde' });
  assert.strictEqual(S.usuarios.get(id3).clave, 'clave-propia'); ok();
  assert.strictEqual(S.usuarios.get(id3).ban, 'none'); ok();
  assert.strictEqual(r3.cuerpo.mensaje, 'La cuenta de legitima@cali.gov.co ya existía: se actualizaron sus datos, quedó activa y se le envió el enlace para definir su contraseña.'); ok();
}

// --- 2g. Preparar → activar e invitar (flujo de la Privada): la cuenta preparada queda marcada y no se reinicia otra vez
{
  reiniciar();
  const r = await llamar({ accion: 'preparar', correo: 'titular@cali.gov.co', nombre: 'Titular De Prueba', rol: 'secretario', dependencia: 'Secretaría de Prueba' });
  assert.strictEqual(r.cuerpo.mensaje, 'Cuenta preparada para titular@cali.gov.co, sin activar y sin enviar correo.'); ok();
  const u = S.usuarios.get(r.cuerpo.id);
  assert.strictEqual(u.app_metadata.ce_cuenta_segura, true); ok();
  assert.strictEqual(u.ban, '876000h'); ok();
  const clavePreparada = u.clave;
  const r2 = await llamar({ accion: 'activar_invitar', id: r.cuerpo.id });
  assert.strictEqual(r2.cuerpo.mensaje, 'Cuenta activada. Se envió a titular@cali.gov.co el enlace para definir su contraseña.'); ok();
  assert.strictEqual(S.usuarios.get(r.cuerpo.id).clave, clavePreparada); ok();
  assert.strictEqual(perfil(r.cuerpo.id).activo, true); ok();
}

// --- 2h. Una marca en user_metadata (la escribe el propio usuario al registrarse) no sirve para saltarse el reinicio
{
  reiniciar();
  const id = agregarUsuario({ email: 'astuto@cali.gov.co', confirmado: true, clave: 'clave-del-atacante', user_metadata: { ce_cuenta_segura: true } });
  await llamar({ accion: 'activar', id });
  assert.notStrictEqual(S.usuarios.get(id).clave, 'clave-del-atacante'); ok();
}

// --- 2i. Si no se puede leer la cuenta en Auth, no se activa nada (falla cerrada)
{
  reiniciar();
  const id = cuentaDelAtacante();
  S.fallaLeer = true;
  const r = await llamar({ accion: 'activar_invitar', id });
  assert.strictEqual(r.estado, 400); ok();
  assert.strictEqual(perfil(id).activo, false); ok();
  assert.strictEqual(S.usuarios.get(id).clave, 'clave-del-atacante'); ok();
  assert.strictEqual(S.correos.length, 0); ok();
}

// --- 2j. «Invitar» con el correo propio no reinicia la contraseña del Super administrador
{
  reiniciar();
  const r = await llamar({ accion: 'invitar', correo: 'admin@cali.gov.co', nombre: 'Super Administrador', rol: 'admin' });
  assert.strictEqual(r.estado, 400); ok();
  assert.strictEqual(S.usuarios.get(ADMIN).clave, 'clave-del-admin'); ok();
}

// --- 2k. Cambiar titular y clave temporal dejan la marca (la contraseña la puso la función); desactivar bloquea
{
  reiniciar();
  const id = agregarUsuario({ email: 'saliente@cali.gov.co', confirmado: true, clave: 'clave-saliente', activo: true, rol: 'secretario' });
  await llamar({ accion: 'cambiar_correo', id, correo: 'entrante@cali.gov.co', nombre: 'Titular Entrante' });
  assert.strictEqual(S.usuarios.get(id).app_metadata.ce_cuenta_segura, true); ok();
  assert.notStrictEqual(S.usuarios.get(id).clave, 'clave-saliente'); ok();
  const id2 = agregarUsuario({ email: 'temporal@cali.gov.co', confirmado: true, clave: 'clave-vieja', activo: true });
  const r2 = await llamar({ accion: 'clave_temporal', id: id2 });
  assert.strictEqual(S.usuarios.get(id2).app_metadata.ce_cuenta_segura, true); ok();
  assert.strictEqual(S.usuarios.get(id2).clave, r2.cuerpo.clave); ok();
  const r3 = await llamar({ accion: 'desactivar', id: id2 });
  assert.strictEqual(r3.cuerpo.mensaje, 'Cuenta desactivada: ya no puede ingresar.'); ok();
  assert.strictEqual(S.usuarios.get(id2).ban, '876000h'); ok();
  assert.strictEqual(perfil(id2).activo, false); ok();
}

// ---------------------------------------------------------------- 3. La versión unida es JavaScript válido
{
  const { spawnSync } = await import('node:child_process');
  const f = path.join(os.tmpdir(), `gestion-cuentas-check-${process.pid}.mjs`);
  fs.writeFileSync(f, js);
  const r = spawnSync(process.execPath, ['--check', f], { encoding: 'utf8' });
  fs.unlinkSync(f);
  assert.strictEqual(r.status, 0, r.stderr); ok();
}

console.log(`OK: ${n} verificaciones de gestion-cuentas (cuentas que no nacieron por invitación, L-53)`);
