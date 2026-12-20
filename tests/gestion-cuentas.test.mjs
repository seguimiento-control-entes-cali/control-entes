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
// Validación del PR #113: antes, sin esta función la prueba se OMITÍA en silencio (salía con 0) y GitHub quedaba en verde
// sin haberla corrido. Ahora falla: los workflows usan Node 22 (node-version: 22), que la trae desde la 22.13.
if (typeof stripTypeScriptTypes !== 'function') {
  console.error(`FALLA: esta versión de Node (${process.version}) no trae module.stripTypeScriptTypes (Node 22.13 o posterior). No se omite: use Node 22.13+.`);
  process.exit(1);
}

// ---------------------------------------------------------------- 1. Reglas puras (./reglas.js)
const R = await import(pathToFileURL(path.join(RAIZ, 'supabase', 'functions', 'gestion-cuentas', 'reglas.js')).href);
assert.strictEqual(R.cuentaDeConfianza(null), false); ok();
assert.strictEqual(R.cuentaDeConfianza({}), false); ok();
// Nació por invitación: invited_at segundos después de created_at (misma transacción en el servidor de Auth)
assert.strictEqual(R.cuentaDeConfianza({ created_at: '2026-11-01T00:00:00.123456Z', invited_at: '2026-11-01T00:00:00.456789Z' }), true); ok();
// Registrada por el registro público y DESPUÉS invitada (p. ej. desde el panel): invited_at no basta (validación PR #113)
assert.strictEqual(R.cuentaDeConfianza({ created_at: '2026-11-01T00:00:00Z', invited_at: '2026-11-03T10:00:00Z' }), false); ok();
assert.strictEqual(R.cuentaDeConfianza({ invited_at: '2026-11-01T00:00:00Z' }), false); ok(); // sin created_at no se confía
assert.strictEqual(R.cuentaDeConfianza({ created_at: '2026-11-01T00:10:00Z', invited_at: '2026-11-01T00:00:00Z' }), false); ok(); // al revés
assert.strictEqual(R.cuentaDeConfianza({ created_at: '2026-11-01T00:00:00Z', invited_at: 'basura' }), false); ok();
assert.strictEqual(R.escaparLike('juan_perez%x\\y@cali.gov.co'), 'juan\\_perez\\%x\\\\y@cali.gov.co'); ok();
assert.strictEqual(R.cuentaDeConfianza({ app_metadata: { [R.MARCA_SEGURA]: true } }), true); ok();
// Marca en false: un cambio quedó a medias; ni siquiera haber nacido por invitación la hace confiable
assert.strictEqual(R.cuentaDeConfianza({ created_at: '2026-11-01T00:00:00Z', invited_at: '2026-11-01T00:00:00Z', app_metadata: { [R.MARCA_SEGURA]: false } }), false); ok();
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
// Acciones que admite la tabla cuentas_eventos, leídas del script real (check de 10_cuentas.sql): la simulada rechaza las demás
const ACCIONES_ADMITIDAS = [...fs.readFileSync(path.join(RAIZ, 'supabase', '10_cuentas.sql'), 'utf8').match(/check \(accion in \(([^)]*)\)\)/)[1].matchAll(/'([^']+)'/g)].map(m => m[1]);
assert.strictEqual(ACCIONES_ADMITIDAS.length, 5); ok();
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
// created_at: por defecto, una cuenta invitada se creó en el mismo momento de la invitación (como en el servidor de Auth)
function agregarUsuario({ id = nuevoId(), email, invited_at = null, created_at = invited_at ?? '2026-12-01T00:00:00Z', confirmado = false, clave = null, activo = false, rol = 'enlace', app_metadata = { provider: 'email' }, user_metadata = {}, sesiones = 0, ban = 'none', factores = [] }) {
  S.usuarios.set(id, { id, email, invited_at, created_at, email_confirmed_at: confirmado ? '2026-12-01T00:00:00Z' : null, clave, app_metadata, user_metadata, sesiones, ban, factores });
  S.tablas.profiles.push({ id, email, nombre: '', rol, dependencia_id: null, activo });
  return id;
}
const perfil = id => S.tablas.profiles.find(p => p.id === id);

function clienteFalso() {
  const consulta = tabla => {
    const q = { op: 'select', filtros: [], payload: null, devolver: false };
    // ilike como PostgreSQL: % y _ son comodines salvo que vayan escapados con \
    const comoLike = patron => new RegExp('^' + String(patron).replace(/\\(.)|([%_])|([^\\%_])/gs, (_, esc, com, lit) => {
      const t = esc ?? lit;
      if (com) return com === '%' ? '.*' : '.';
      return t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }) + '$', 'is');
    const filas = () => S.tablas[tabla].filter(f => q.filtros.every(([c, v, i]) => (i ? comoLike(v).test(String(f[c])) : f[c] === v)));
    // Como PostgREST: el error NO se lanza, se devuelve; un update sin filas no es un error; las filas cambiadas solo
    // vienen si se piden con select(). S.falla: { tabla, op } de la operación que la base rechaza (no cambia nada).
    const falla = () => S.falla && S.falla.tabla === tabla && S.falla.op === q.op && (!S.falla.si || S.falla.si(q));
    const ejecutar = () => {
      if (falla()) return { data: null, error: { message: 'la base no responde' } };
      if (q.op === 'update') {
        const cambiadas = filas();
        for (const f of cambiadas) Object.assign(f, q.payload);
        return { data: q.devolver ? cambiadas.map(f => ({ id: f.id })) : null, error: null };
      }
      if (q.op === 'insert') {
        if (tabla === 'cuentas_eventos' && !ACCIONES_ADMITIDAS.includes(q.payload.accion))
          return { data: null, error: { message: 'violates check constraint "cuentas_eventos_accion_check"' } };
        const fila = { id: S.tablas[tabla].length + 1000, ...q.payload };
        S.tablas[tabla].push(fila);
        return { data: fila, error: null };
      }
      return { data: null, error: null };
    };
    Object.assign(q, {
      select() { if (q.op !== 'select') q.devolver = true; return q; },
      eq(c, v) { q.filtros.push([c, v, false]); return q; },
      ilike(c, v) { q.filtros.push([c, v, true]); return q; },
      update(p) { q.op = 'update'; q.payload = p; return q; },
      insert(p) { q.op = 'insert'; q.payload = p; return q; },
      async maybeSingle() { return falla() ? { data: null, error: { message: 'la base no responde' } } : { data: filas()[0] ?? null, error: null }; },
      async single() { return ejecutar(); },
      then(res, rej) { try { res(ejecutar()); } catch (e) { rej(e); } }
    });
    return q;
  };
  // Como el servidor de Auth: factors solo aparece si la cuenta tiene alguno (json omitempty en models/user.go)
  const publico = u => u && { id: u.id, email: u.email, created_at: u.created_at, invited_at: u.invited_at ?? undefined, email_confirmed_at: u.email_confirmed_at ?? undefined, app_metadata: u.app_metadata, user_metadata: u.user_metadata, ...(u.factores.length ? { factors: u.factores.map(id => ({ id, factor_type: 'totp', status: 'verified' })) } : {}) };
  return {
    from: consulta,
    auth: {
      async getUser(jwt) { return jwt === JWT || S.firmaValida ? { data: { user: { id: ADMIN } }, error: null } : { data: { user: null }, error: { message: 'jwt' } }; },
      async resetPasswordForEmail(correo, opciones) { S.correos.push({ tipo: 'recuperacion', correo, opciones }); return { data: {}, error: S.fallaCorreo ? { message: 'SMTP caído' } : null }; },
      admin: {
        mfa: {
          async deleteFactor({ id, userId }) {
            S.llamadas.push(['deleteFactor', userId, id]);
            if (S.fallaFactor) return { data: null, error: { message: 'Auth no responde' } };
            const u = S.usuarios.get(userId);
            u.factores = u.factores.filter(f => f !== id);
            return { data: { id }, error: null };
          }
        },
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
          if (S.fallaActualizar?.(a)) return { data: { user: null }, error: { message: 'Auth no responde' } };
          // Como el servidor de Auth (supabase/auth, internal/api/admin.go y models/user.go UpdatePassword): cambiar la
          // contraseña cierra todas las sesiones; app_metadata se combina clave por clave
          if (a.password !== undefined) { u.clave = a.password; u.sesiones = 0; }
          if (a.email !== undefined) u.email = a.email;
          if (a.email_confirm) u.email_confirmed_at = u.email_confirmed_at ?? '2026-12-07T00:00:00Z';
          if (a.app_metadata) u.app_metadata = { ...u.app_metadata, ...a.app_metadata };
          // user_metadata también se combina clave por clave y null la borra (models/user.go, UpdateUserMetaData)
          if (a.user_metadata) u.user_metadata = Object.fromEntries(Object.entries({ ...u.user_metadata, ...a.user_metadata }).filter(([, v]) => v !== null));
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

// --- 2l. (validación PR #113) Registrada por el registro público y luego invitada desde el panel de Supabase: tiene
//         invited_at pero conserva la contraseña de quien la registró. Debe asegurarse igual.
{
  reiniciar();
  const id = agregarUsuario({ email: 'victima@cali.gov.co', created_at: '2026-12-01T08:00:00Z', invited_at: '2026-12-03T15:00:00Z', confirmado: true, clave: 'clave-del-atacante', sesiones: 1 });
  const r = await llamar({ accion: 'activar_invitar', id });
  assert.strictEqual(r.estado, 200); ok();
  assert.notStrictEqual(S.usuarios.get(id).clave, 'clave-del-atacante', 'invited_at posterior al registro no basta para confiar'); ok();
  assert.strictEqual(S.usuarios.get(id).sesiones, 0); ok();
  assert.match(r.cuerpo.mensaje, /se reinició su contraseña/); ok();
}

// --- 2m. (validación PR #113) Verificación en dos pasos inscrita por quien registró la cuenta: se quita al asegurarla
//         (si no, el titular real quedaría sin poder ingresar); la de una cuenta de confianza NO se toca.
{
  reiniciar();
  const id = agregarUsuario({ email: 'victima@cali.gov.co', confirmado: true, clave: 'clave-del-atacante', sesiones: 1, factores: ['f-atacante-1', 'f-atacante-2'] });
  const r = await llamar({ accion: 'activar', id });
  assert.strictEqual(r.estado, 200); ok();
  assert.deepStrictEqual(S.usuarios.get(id).factores, []); ok();
  assert.strictEqual(S.tablas.cuentas_eventos.at(-1).detalle.factores_quitados, 2); ok();
  // Falla al quitar un factor: no se activa (falla cerrada)
  reiniciar();
  const id2 = agregarUsuario({ email: 'victima@cali.gov.co', confirmado: true, clave: 'clave-del-atacante', factores: ['f-atacante'] });
  S.fallaFactor = true;
  const r2 = await llamar({ accion: 'activar_invitar', id: id2 });
  assert.strictEqual(r2.estado, 400); ok();
  assert.match(r2.cuerpo.error, /verificación en dos pasos/); ok();
  assert.strictEqual(perfil(id2).activo, false); ok();
  assert.strictEqual(S.correos.length, 0); ok();
  // Cuenta de confianza con su propio factor: intacto
  reiniciar();
  const id3 = agregarUsuario({ email: 'legitima@cali.gov.co', invited_at: '2026-11-01T00:00:00Z', confirmado: true, clave: 'clave-propia', ban: '876000h', factores: ['f-propio'] });
  await llamar({ accion: 'activar', id: id3 });
  assert.deepStrictEqual(S.usuarios.get(id3).factores, ['f-propio']); ok();
  assert.ok(!S.llamadas.some(l => l[0] === 'deleteFactor')); ok();
}

// --- 2n. (validación PR #113) Los comodines de ilike no hacen que «invitar» o «preparar» toque la cuenta de OTRA persona
{
  reiniciar();
  const otra = agregarUsuario({ email: 'juanxperez@cali.gov.co', confirmado: true, clave: 'clave-de-juan', activo: true, rol: 'secretario' });
  const r = await llamar({ accion: 'invitar', correo: 'juan_perez@cali.gov.co', nombre: 'Juan Pérez', rol: 'alcalde' });
  assert.strictEqual(r.estado, 200); ok();
  assert.strictEqual(r.cuerpo.mensaje, 'Invitación enviada a juan_perez@cali.gov.co.'); ok();
  assert.notStrictEqual(r.cuerpo.id, otra); ok();
  assert.strictEqual(S.usuarios.get(otra).clave, 'clave-de-juan'); ok();
  assert.strictEqual(perfil(otra).email, 'juanxperez@cali.gov.co'); ok();
  assert.strictEqual(perfil(otra).rol, 'secretario'); ok();
  // Con %: tampoco
  const r2 = await llamar({ accion: 'preparar', correo: 'juan%@cali.gov.co', nombre: 'Juan Comodín', rol: 'alcalde' });
  assert.strictEqual(r2.estado, 200); ok();
  assert.notStrictEqual(r2.cuerpo.id, otra); ok();
  assert.strictEqual(perfil(otra).activo, true); ok();
  // Y el mismo correo en otra combinación de mayúsculas sí se encuentra (ilike sigue sin distinguir mayúsculas)
  reiniciar();
  const id3 = agregarUsuario({ email: 'Maria_Lopez@cali.gov.co', confirmado: true, clave: 'clave-del-atacante' });
  await llamar({ accion: 'invitar', correo: 'maria_lopez@cali.gov.co', nombre: 'María López', rol: 'alcalde' });
  assert.notStrictEqual(S.usuarios.get(id3).clave, 'clave-del-atacante'); ok();
  assert.ok(!S.llamadas.some(l => l[0] === 'inviteUserByEmail')); ok();
}

// ================================================================ Escrituras y lecturas que fallan (19-dic-2026)
// supabase-js no lanza el error de la base: lo devuelve. Antes, la función respondía «hecho» sin que se hubiera guardado.
const sinGuardarPerfil = { tabla: 'profiles', op: 'update' };
const evento = () => S.tablas.cuentas_eventos.at(-1);
const legitima = (extra = {}) =>
  agregarUsuario({ email: 'legitima@cali.gov.co', invited_at: '2026-11-01T00:00:00Z', confirmado: true, clave: 'clave-propia', ...extra });

// --- 2o. «Desactivar»: si el perfil no se guarda, error; el bloqueo en Auth se queda (lado seguro) y se puede repetir
{
  reiniciar();
  const id = legitima({ activo: true });
  S.falla = sinGuardarPerfil;
  const r = await llamar({ accion: 'desactivar', id });
  assert.strictEqual(r.estado, 500, 'no puede responder que desactivó'); ok();
  assert.ok(!r.cuerpo.ok && !r.cuerpo.mensaje); ok();
  assert.match(r.cuerpo.error, /^Quedó a medias: el ingreso nuevo ya está bloqueado, pero no se pudo guardar como inactiva en la base de datos \(la base no responde\)\. .*Vuelva a desactivarla\.$/); ok();
  assert.strictEqual(S.usuarios.get(id).ban, '876000h'); ok();
  assert.deepStrictEqual([evento().accion, evento().detalle.incompleta], ['desactivar', 'la base no responde']); ok();
  S.falla = null;
  const r2 = await llamar({ accion: 'desactivar', id });
  assert.strictEqual(r2.cuerpo.mensaje, 'Cuenta desactivada: ya no puede ingresar.'); ok();
  assert.strictEqual(perfil(id).activo, false); ok();
  // Sin fila en profiles (el update no da error, pero no cambió nada): tampoco es un éxito
  reiniciar();
  const id2 = legitima({ activo: true });
  S.tablas.profiles = S.tablas.profiles.filter(p => p.id !== id2);
  const r3 = await llamar({ accion: 'desactivar', id: id2 });
  assert.strictEqual(r3.estado, 500); ok();
  assert.match(r3.cuerpo.error, /la cuenta no tiene perfil/); ok();
  // Si falla el bloqueo en Auth no se toca el perfil: la cuenta sigue igual y el error lo dice
  reiniciar();
  const id3 = legitima({ activo: true });
  S.fallaActualizar = () => true;
  const r4 = await llamar({ accion: 'desactivar', id: id3 });
  assert.strictEqual(r4.estado, 400); ok();
  assert.strictEqual(r4.cuerpo.error, 'No se pudo bloquear el ingreso en Supabase: Auth no responde'); ok();
  assert.strictEqual(perfil(id3).activo, true); ok();
  assert.strictEqual(S.tablas.cuentas_eventos.length, 0); ok();
}

// --- 2p. «Activar» y «Activar e invitar»: si el perfil no se guarda, se vuelve a bloquear y no se envía ningún enlace
for (const accion of ['activar', 'activar_invitar']) {
  reiniciar();
  const id = legitima({ ban: '876000h' });
  S.falla = sinGuardarPerfil;
  const r = await llamar({ accion, id });
  assert.strictEqual(r.estado, 500, accion + ' no puede responder que activó'); ok();
  assert.strictEqual(r.cuerpo.error, 'La cuenta NO quedó activada: no se pudo guardar en la base de datos (la base no responde). Por seguridad, su ingreso quedó bloqueado. Vuelva a intentarlo.'); ok();
  assert.strictEqual(S.usuarios.get(id).ban, '876000h', 'el ingreso no puede quedar abierto'); ok();
  assert.strictEqual(S.usuarios.get(id).clave, 'clave-propia'); ok();
  assert.strictEqual(S.correos.length, 0); ok();
  assert.deepStrictEqual([evento().accion, evento().detalle.incompleta], ['activar', 'la base no responde']); ok();
  // Cuenta del registro público: se le reinició la contraseña; el segundo intento lo repite todo y SÍ envía el enlace
  reiniciar();
  const id2 = cuentaDelAtacante();
  S.falla = sinGuardarPerfil;
  const r2 = await llamar({ accion, id: id2 });
  assert.match(r2.cuerpo.error, /su ingreso quedó bloqueado\. Su contraseña anterior ya no sirve\. Vuelva a intentarlo\.$/); ok();
  assert.strictEqual(S.usuarios.get(id2).ban, '876000h'); ok();
  S.falla = null;
  const r3 = await llamar({ accion, id: id2 });
  assert.strictEqual(r3.estado, 200); ok();
  assert.deepStrictEqual(S.correos.map(c => c.correo), ['victima@cali.gov.co'], 'el titular se quedaría sin enlace'); ok();
  assert.deepStrictEqual([perfil(id2).activo, S.usuarios.get(id2).ban], [true, 'none']); ok();
  // Si tampoco se puede volver a bloquear, se dice
  reiniciar();
  const id3 = legitima({ ban: '876000h' });
  S.falla = sinGuardarPerfil;
  S.fallaActualizar = a => a.ban_duration === '876000h';
  const r4 = await llamar({ accion, id: id3 });
  assert.match(r4.cuerpo.error, /Tampoco se pudo volver a bloquear su ingreso \(Auth no responde\), pero mientras siga inactiva no puede ver datos/); ok();
  // Una cuenta que YA estaba activa no se bloquea por un fallo al guardar
  reiniciar();
  const id4 = legitima({ activo: true });
  S.falla = sinGuardarPerfil;
  const r5 = await llamar({ accion, id: id4 });
  assert.strictEqual(r5.estado, 500); ok();
  assert.strictEqual(S.usuarios.get(id4).ban, 'none'); ok();
  assert.match(r5.cuerpo.error, /ya estaba activa y no se bloqueó/); ok();
  // La lectura del perfil falla: no se toca nada (y no se confunde con «no existe»)
  reiniciar();
  const id5 = cuentaDelAtacante();
  S.falla = { tabla: 'profiles', op: 'select', si: q => q.filtros[0][1] === id5 };
  const r6 = await llamar({ accion, id: id5 });
  assert.strictEqual(r6.estado, 500); ok();
  assert.match(r6.cuerpo.error, /^No se pudo leer la cuenta en la base de datos: la base no responde\./); ok();
  assert.strictEqual(S.llamadas.length, 0); ok();
  // Una cuenta que no existe: 404 sin tocar Auth
  reiniciar();
  const r7 = await llamar({ accion, id: nuevoId() });
  assert.deepStrictEqual([r7.estado, r7.cuerpo.error, S.llamadas.length], [404, 'La cuenta no existe.', 0]); ok();
}
for (const accion of ['activar', 'desactivar']) {
  reiniciar();
  const r = await llamar({ accion });
  assert.deepStrictEqual([r.estado, S.llamadas.length], [400, 0]); ok();
}

// --- 2q. «Invitar»: perfil sin guardar → bloqueada y error; y una lectura que falla NO es «no existe» (L-53)
{
  reiniciar();
  S.falla = sinGuardarPerfil;
  const r = await llamar({ accion: 'invitar', correo: 'nueva@cali.gov.co', nombre: 'Persona Nueva', rol: 'alcalde' });
  const u = [...S.usuarios.values()].at(-1);
  assert.strictEqual(r.estado, 500); ok();
  assert.match(r.cuerpo.error, /^La cuenta NO quedó activada/); ok();
  assert.strictEqual(u.ban, '876000h'); ok();
  assert.strictEqual(perfil(u.id).activo, false); ok();
  S.falla = null;
  const r2 = await llamar({ accion: 'invitar', correo: 'nueva@cali.gov.co', nombre: 'Persona Nueva', rol: 'alcalde' });
  assert.strictEqual(r2.estado, 200); ok();
  assert.deepStrictEqual([u.ban, perfil(u.id).activo, S.correos.at(-1).tipo], ['none', true, 'recuperacion']); ok();
  // Una cuenta activa a la que se le cambian los datos: no se bloquea
  reiniciar();
  const id = legitima({ activo: true });
  S.falla = sinGuardarPerfil;
  const r3 = await llamar({ accion: 'invitar', correo: 'legitima@cali.gov.co', nombre: 'Persona Legítima', rol: 'alcalde' });
  assert.deepStrictEqual([r3.estado, S.usuarios.get(id).ban, S.correos.length], [500, 'none', 0]); ok();
  for (const accion of ['invitar', 'preparar']) {
    reiniciar();
    const id2 = cuentaDelAtacante();
    S.falla = { tabla: 'profiles', op: 'select', si: q => q.filtros[0][0] === 'email' };
    const r4 = await llamar({ accion, correo: 'victima@cali.gov.co', nombre: 'Víctima De Prueba', rol: 'alcalde' });
    assert.strictEqual(r4.estado, 500); ok();
    assert.match(r4.cuerpo.error, /^No se pudo leer la cuenta de ese correo en la base de datos/); ok();
    assert.deepStrictEqual([S.llamadas.length, S.correos.length, perfil(id2).activo], [0, 0, false]); ok();
    // La dependencia que no se pudo leer no se crea otra vez
    reiniciar();
    S.falla = { tabla: 'dependencias', op: 'select' };
    const r5 = await llamar({ accion, correo: 'nueva@cali.gov.co', nombre: 'Persona Nueva', rol: 'secretario', dependencia: 'Secretaría de Prueba' });
    assert.deepStrictEqual([r5.estado, S.tablas.dependencias.length, S.llamadas.length], [500, 1, 0]); ok();
  }
}

// --- 2r. «Preparar»: perfil sin guardar → error; la cuenta queda bloqueada e inactiva y repetir la completa
{
  reiniciar();
  const datos = { accion: 'preparar', correo: 'titular@cali.gov.co', nombre: 'Titular De Prueba', rol: 'secretario', dependencia: 'Secretaría de Prueba' };
  S.falla = sinGuardarPerfil;
  const r = await llamar(datos);
  const u = [...S.usuarios.values()].at(-1);
  assert.strictEqual(r.estado, 500); ok();
  assert.match(r.cuerpo.error, /^La cuenta de titular@cali\.gov\.co quedó creada y con el ingreso bloqueado, pero no se guardaron/); ok();
  assert.deepStrictEqual([u.ban, perfil(u.id).activo], ['876000h', false]); ok();
  S.falla = null;
  const r2 = await llamar(datos);
  assert.deepStrictEqual([r2.estado, perfil(u.id).rol, perfil(u.id).dependencia_id, u.ban], [200, 'secretario', 7, '876000h']); ok();
}

// --- 2s. «Cambiar titular»: perfil sin guardar → error, sin enlace al nuevo y sin acceso del saliente; repetir la completa
{
  reiniciar();
  const id = legitima({ activo: true, sesiones: 1 });
  const datos = { accion: 'cambiar_correo', id, correo: 'entrante@cali.gov.co', nombre: 'Titular Entrante' };
  S.falla = sinGuardarPerfil;
  const r = await llamar(datos);
  assert.strictEqual(r.estado, 500, 'no puede responder que cambió el titular'); ok();
  assert.match(r.cuerpo.error, /^El cambio de titular quedó a medias: el correo de ingreso ya es entrante@cali\.gov\.co/); ok();
  assert.ok(r.cuerpo.error.length < 500, 'el backend corta el texto a 500 caracteres (funciones_supabase.py LARGO_MENSAJE)'); ok();
  assert.deepStrictEqual([S.correos.length, S.usuarios.get(id).sesiones], [0, 0]); ok();
  assert.notStrictEqual(S.usuarios.get(id).clave, 'clave-propia'); ok();
  assert.strictEqual(evento().detalle.incompleta, 'guardar en la base de datos: la base no responde'); ok();
  S.falla = null;
  const r2 = await llamar(datos);
  assert.strictEqual(r2.estado, 200); ok();
  assert.deepStrictEqual([perfil(id).email, S.correos.length], ['entrante@cali.gov.co', 1]); ok();
  // No se pudo comprobar si el correo es de otra cuenta, o leer la cuenta: no se cambia nada
  for (const campo of ['email', 'id']) {
    reiniciar();
    const id2 = legitima({ activo: true });
    S.falla = { tabla: 'profiles', op: 'select', si: q => q.filtros[0][0] === campo && q.filtros[0][1] !== ADMIN };
    const r3 = await llamar({ ...datos, id: id2 });
    assert.deepStrictEqual([r3.estado, S.llamadas.length, S.usuarios.get(id2).clave], [500, 0, 'clave-propia']); ok();
  }
}

// --- 2t. Clave temporal: si no se puede leer la cuenta, no se cambia la contraseña
{
  reiniciar();
  const id = legitima({ activo: true });
  S.fallaLeer = true;
  const r = await llamar({ accion: 'clave_temporal', id });
  assert.deepStrictEqual([r.estado, r.cuerpo.clave, S.usuarios.get(id).clave], [400, undefined, 'clave-propia']); ok();
  S.fallaLeer = false;
  S.falla = { tabla: 'profiles', op: 'select', si: q => q.filtros[0][1] === id };
  const r2 = await llamar({ accion: 'clave_temporal', id });
  assert.deepStrictEqual([r2.estado, S.usuarios.get(id).clave], [500, 'clave-propia']); ok();
}

// --- 2u. Registro de cuentas: TODAS las acciones quedan anotadas (la tabla solo admite cinco nombres) y, si no se pudo
//         anotar, el mensaje lo dice sin negar lo que sí se hizo (la clave temporal se entrega igual)
{
  const casos = {
    invitar: ['invitar', () => ({ correo: 'nueva@cali.gov.co', nombre: 'Persona Nueva', rol: 'alcalde' })],
    preparar: ['invitar', () => ({ correo: 'nueva@cali.gov.co', nombre: 'Persona Nueva', rol: 'alcalde' })],
    activar_invitar: ['activar', () => ({ id: legitima() })],
    cambiar_correo: ['cambiar_correo', () => ({ id: legitima({ activo: true }), correo: 'entrante@cali.gov.co', nombre: 'Titular Entrante' })],
    enlace_clave: ['enlace_clave', () => ({ correo: 'legitima@cali.gov.co' })],
    clave_temporal: ['enlace_clave', () => ({ id: legitima({ activo: true }) })],
    activar: ['activar', () => ({ id: legitima() })],
    desactivar: ['desactivar', () => ({ id: legitima({ activo: true }) })]
  };
  for (const [accion, [admitida, datos]] of Object.entries(casos)) {
    reiniciar();
    const r = await llamar({ accion, ...datos() });
    assert.strictEqual(r.estado, 200, accion); ok();
    assert.strictEqual(S.tablas.cuentas_eventos.length, 1, `«${accion}» no quedó en cuentas_eventos`); ok();
    assert.deepStrictEqual([evento().accion, evento().detalle.operacion], [admitida, admitida === accion ? undefined : accion]); ok();
    assert.ok(!/Atención/.test(r.cuerpo.mensaje)); ok();
    reiniciar();
    S.falla = { tabla: 'cuentas_eventos', op: 'insert' };
    const r2 = await llamar({ accion, ...datos() });
    assert.strictEqual(r2.estado, 200, accion); ok();
    assert.match(r2.cuerpo.mensaje, / Atención: esta acción no quedó anotada en el registro de cuentas \(la base no responde\)\.$/, accion); ok();
    if (accion === 'clave_temporal') { assert.ok(r2.cuerpo.clave); ok(); }
  }
}

// --- 2v. Falla al quitar un factor: la cuenta NO queda marcada como segura ni desbloqueada; el segundo intento lo quita
{
  reiniciar();
  const id = agregarUsuario({ email: 'victima@cali.gov.co', confirmado: true, clave: 'clave-del-atacante', ban: '876000h', factores: ['f-atacante'] });
  S.fallaFactor = true;
  await llamar({ accion: 'activar', id });
  assert.notStrictEqual(S.usuarios.get(id).app_metadata.ce_cuenta_segura, true); ok();
  assert.strictEqual(S.usuarios.get(id).ban, '876000h'); ok();
  assert.notStrictEqual(S.usuarios.get(id).clave, 'clave-del-atacante'); ok();
  S.fallaFactor = false;
  const r = await llamar({ accion: 'activar', id });
  assert.deepStrictEqual([r.estado, S.usuarios.get(id).factores, S.usuarios.get(id).ban, S.correos.length], [200, [], 'none', 1], 'el factor ajeno seguiría pidiendo su código'); ok();
  assert.strictEqual(S.usuarios.get(id).app_metadata.ce_cuenta_segura, true); ok();
  // Si falla el paso final (marca y desbloqueo), tampoco se activa
  reiniciar();
  const id2 = agregarUsuario({ email: 'victima@cali.gov.co', confirmado: true, clave: 'clave-del-atacante', factores: ['f-atacante'] });
  S.fallaActualizar = a => !!a.app_metadata;
  const r2 = await llamar({ accion: 'activar_invitar', id: id2 });
  assert.deepStrictEqual([r2.estado, perfil(id2).activo, S.correos.length], [400, false, 0]); ok();
  assert.match(r2.cuerpo.error, /^No se pudo terminar de asegurar la cuenta/); ok();
}

// --- 2w. Si no se puede leer el perfil de quien llama, no se atiende (y no se le dice que no es administrador)
{
  reiniciar();
  S.falla = { tabla: 'profiles', op: 'select' };
  const r = await llamar({ accion: 'desactivar', id: legitima({ activo: true }) });
  assert.deepStrictEqual([r.estado, S.llamadas.length], [500, 0]); ok();
  assert.match(r.cuerpo.error, /^No se pudo comprobar su permiso en la base de datos/); ok();
}

// --- 2x. «Cambiar titular» de una cuenta preparada o desactivada: si el mensaje dice que se envió el enlace, el nuevo
//         titular debe poder ingresar; y no hereda del anterior ni la contraseña, ni las sesiones, ni el segundo factor
for (const [caso, marca] of [['marcada', { ce_cuenta_segura: true }], ['sin marca', {}]]) {
  const datos = { accion: 'cambiar_correo', correo: 'entrante@cali.gov.co', nombre: 'Titular Entrante' };
  const saliente = extra => legitima({ clave: 'clave-saliente', sesiones: 2, factores: ['f-saliente'], ban: '876000h', app_metadata: { provider: 'email', ...marca }, ...extra });
  reiniciar();
  const id = saliente();
  const r = await llamar({ ...datos, id });
  const u = S.usuarios.get(id);
  assert.strictEqual(r.estado, 200, caso); ok();
  assert.match(r.cuerpo.mensaje, /Se envió el enlace para que defina su contraseña/); ok();
  assert.strictEqual(u.ban, 'none', 'se le dijo que puede ingresar, pero la cuenta sigue bloqueada'); ok();
  assert.deepStrictEqual(u.factores, [], 'al nuevo titular se le pediría el código del anterior'); ok();
  assert.deepStrictEqual([u.sesiones, u.email, perfil(id).activo, perfil(id).email], [0, 'entrante@cali.gov.co', true, 'entrante@cali.gov.co']); ok();
  assert.notStrictEqual(u.clave, 'clave-saliente'); ok();
  assert.strictEqual(u.app_metadata.ce_cuenta_segura, true); ok();
  assert.strictEqual(evento().detalle.factores_quitados, 1); ok();

  // Cada paso puede fallar: nunca se dice «hecho», no se envía el enlace, no se desbloquea y repetir lo completa
  const fallas = {
    factor: () => (S.fallaFactor = true),
    perfil: () => (S.falla = sinGuardarPerfil),
    final: () => (S.fallaActualizar = a => a.ban_duration === 'none')
  };
  for (const [paso, romper] of Object.entries(fallas)) {
    reiniciar();
    const id2 = saliente();
    const u2 = S.usuarios.get(id2);
    romper();
    const f = await llamar({ ...datos, id: id2 });
    assert.strictEqual(f.estado, 500, `${caso}/${paso}`); ok();
    assert.match(f.cuerpo.error, /^El cambio de titular quedó a medias: .*el titular anterior ya no puede ingresar.*Vuelva a hacer el cambio con los mismos datos\.$/); ok();
    assert.ok(f.cuerpo.error.length < 500); ok();
    assert.deepStrictEqual([u2.ban, S.correos.length, u2.sesiones], ['876000h', 0, 0], paso); ok();
    assert.notStrictEqual(u2.clave, 'clave-saliente'); ok();
    assert.ok(evento().detalle.incompleta); ok();
    // Si en vez de repetir el cambio se usa «Activar», la cuenta no pasa por confiable: se quita también el factor ajeno
    S.falla = null; S.fallaFactor = false; S.fallaActualizar = null;
    const copia = structuredClone(u2);
    await llamar({ accion: 'activar', id: id2 });
    assert.deepStrictEqual(u2.factores, [], `${caso}/${paso}: «Activar» dejó el factor del titular anterior`); ok();
    Object.assign(u2, copia);
    const s = await llamar({ ...datos, id: id2 });
    assert.strictEqual(s.estado, 200); ok();
    assert.deepStrictEqual([u2.ban, u2.factores, perfil(id2).activo, S.correos.at(-1).correo], ['none', [], true, 'entrante@cali.gov.co']); ok();
  }
  // No se puede leer la cuenta en Auth, o Auth rechaza el primer paso: no cambió nada
  for (const romper of [() => (S.fallaLeer = true), () => (S.fallaActualizar = () => true)]) {
    reiniciar();
    const id3 = saliente({ activo: true, ban: 'none' });
    romper();
    const f = await llamar({ ...datos, id: id3 });
    const u3 = S.usuarios.get(id3);
    assert.deepStrictEqual([f.estado, u3.clave, u3.factores, perfil(id3).email, S.correos.length], [400, 'clave-saliente', ['f-saliente'], 'legitima@cali.gov.co', 0]); ok();
  }
}
// El mismo titular (mismo correo y mismo nombre: la 3.0 llama a esta acción también al corregir solo el celular o el
// cargo, PantallaCuentas.tsx) conserva SU segundo factor
{
  reiniciar();
  const id = legitima({ activo: true, factores: ['f-propio'] });
  perfil(id).nombre = 'Persona Legítima';
  const r = await llamar({ accion: 'cambiar_correo', id, correo: 'legitima@cali.gov.co', nombre: ' Persona Legítima ' });
  assert.deepStrictEqual([r.estado, S.usuarios.get(id).factores], [200, ['f-propio']]); ok();
  // Mismo buzón con otra persona: sí se quita
  await llamar({ accion: 'cambiar_correo', id, correo: 'legitima@cali.gov.co', nombre: 'Otra Persona' });
  assert.deepStrictEqual(S.usuarios.get(id).factores, []); ok();
}

// ================================================================ Validación del PR #240 (20-dic-2026)
// --- 2y. Un administrador no se deja a sí mismo sin ingreso: ni cambiando el titular de su cuenta, ni activándola (si no es
//         «de confianza» se le reiniciaría la contraseña y se le quitaría el segundo factor), ni con su uuid escrito distinto
for (const datos of [
  { accion: 'cambiar_correo', id: ADMIN, correo: 'otro@cali.gov.co', nombre: 'Otra Persona' },
  { accion: 'activar_invitar', id: ADMIN },
  { accion: 'activar', id: ADMIN },
  { accion: 'desactivar', id: ADMIN },
  { accion: 'desactivar', id: ADMIN.replaceAll('-', '') },
  { accion: 'desactivar', id: '{' + ADMIN + '}' }
]) {
  reiniciar();
  S.usuarios.get(ADMIN).invited_at = null; // creada desde el panel: sin marca ni invitación
  S.usuarios.get(ADMIN).factores = ['f-admin'];
  const r = await llamar(datos);
  assert.deepStrictEqual([r.estado, S.llamadas.length, S.correos.length], [400, 0, 0], JSON.stringify(datos)); ok();
}
{
  reiniciar();
  const id = legitima({ id: 'abcdef00-0000-4000-8000-000000000009', ban: '876000h' });
  const r = await llamar({ accion: 'activar', id: id.toUpperCase() });
  assert.deepStrictEqual([r.estado, perfil(id).activo, evento().detalle.id], [200, true, id], 'el uuid se usa en su forma canónica'); ok();
}

// --- 2z. Corregir solo el celular o el cargo (mismo correo y nombre): NO abre una cuenta preparada o desactivada, ni toca la
//         contraseña, las sesiones o el segundo factor, ni envía enlaces
for (const activo of [false, true]) {
  reiniciar();
  const id = legitima({ activo, ban: activo ? 'none' : '876000h', sesiones: 1, factores: ['f-propio'] });
  perfil(id).nombre = 'Persona  Legítima';
  const r = await llamar({ accion: 'cambiar_correo', id, correo: 'legitima@cali.gov.co', nombre: ' Persona   legítima ' });
  const u = S.usuarios.get(id);
  assert.strictEqual(r.estado, 200); ok();
  assert.deepStrictEqual([perfil(id).activo, u.ban, u.clave, u.sesiones, u.factores, S.correos.length], [activo, activo ? 'none' : '876000h', 'clave-propia', 1, ['f-propio'], 0], 'una cuenta cerrada no se abre por corregir el celular'); ok();
  assert.match(r.cuerpo.mensaje, activo ? /no cambió: es el mismo titular.*"Reenviar enlace"\.$/ : /no cambió: es el mismo titular.*Sigue sin activar\.$/); ok();
}
// Mismo correo y nombre en el perfil, pero en Auth la cuenta es de otro correo: no es «sin cambios»
{
  reiniciar();
  const id = legitima({ activo: true, factores: ['f-otro'] });
  perfil(id).nombre = 'Persona Legítima';
  S.usuarios.get(id).email = 'otro@cali.gov.co';
  await llamar({ accion: 'cambiar_correo', id, correo: 'legitima@cali.gov.co', nombre: 'Persona Legítima' });
  const u = S.usuarios.get(id);
  assert.deepStrictEqual([u.email, u.factores, S.correos.length], ['legitima@cali.gov.co', [], 1]); ok();
  assert.notStrictEqual(u.clave, 'clave-propia'); ok();
}

// --- 2aa. El nuevo titular no hereda la obligación de cambiar la clave temporal del anterior
{
  reiniciar();
  const id = legitima({ activo: true });
  const { cuerpo } = await llamar({ accion: 'clave_temporal', id });
  assert.ok(cuerpo.clave && !cuerpo.mensaje.includes(cuerpo.clave) && !JSON.stringify(S.tablas).includes(cuerpo.clave), 'la clave solo va en «clave»: ni en el mensaje ni en el registro'); ok();
  assert.strictEqual(S.usuarios.get(id).user_metadata.debe_cambiar_clave, true); ok();
  await llamar({ accion: 'cambiar_correo', id, correo: 'entrante@cali.gov.co', nombre: 'Titular Entrante' });
  assert.deepStrictEqual(S.usuarios.get(id).user_metadata, { nombre: 'Titular Entrante' }); ok();
}

// --- 2ab. Cambio de titular a medias (Auth ya tiene el correo nuevo; el perfil, el anterior) y después OTRA acción
for (const accion of ['activar', 'activar_invitar']) {
  const aMedias = async () => {
    reiniciar();
    const id = legitima({ ban: '876000h' });
    S.falla = sinGuardarPerfil;
    await llamar({ accion: 'cambiar_correo', id, correo: 'entrante@cali.gov.co', nombre: 'Titular Entrante' });
    S.falla = null;
    return id;
  };
  // «Activar»: el enlace va al correo con el que de verdad se ingresa, nunca al del titular anterior
  let id = await aMedias();
  const r = await llamar({ accion, id });
  assert.deepStrictEqual([r.estado, S.correos.map(c => c.correo), perfil(id).email], [200, ['entrante@cali.gov.co'], 'entrante@cali.gov.co']); ok();
  assert.match(r.cuerpo.mensaje, /ingresa con entrante@cali\.gov\.co, no con legitima@cali\.gov\.co/); ok();
  // «Invitar» o «Preparar» con el correo anterior: no toca la cuenta, que ya es de otra persona
  for (const otra of ['invitar', 'preparar']) {
    id = await aMedias();
    const antes = structuredClone(S.usuarios.get(id));
    const r2 = await llamar({ accion: otra, correo: 'legitima@cali.gov.co', nombre: 'Persona Legítima', rol: 'alcalde' });
    assert.strictEqual(r2.estado, 400); ok();
    assert.match(r2.cuerpo.error, /ingresa con otro correo \(entrante@cali\.gov\.co\).*No se cambió nada\.$/); ok();
    assert.deepStrictEqual([S.usuarios.get(id), perfil(id).activo, S.correos.length], [antes, false, 0]); ok();
  }
}
// «Clave temporal» con el segundo factor del anterior todavía puesto: no se entrega una clave inútil ni se tapa lo que faltó
{
  reiniciar();
  const id = legitima({ activo: true, factores: ['f-saliente'] });
  const datos = { accion: 'cambiar_correo', id, correo: 'entrante@cali.gov.co', nombre: 'Titular Entrante' };
  S.fallaFactor = true;
  await llamar(datos);
  S.fallaFactor = false;
  const r = await llamar({ accion: 'clave_temporal', id });
  assert.deepStrictEqual([r.estado, r.cuerpo.clave, S.usuarios.get(id).app_metadata.ce_cuenta_segura], [409, undefined, false]); ok();
  assert.match(r.cuerpo.error, /quedó a medias/); ok();
  assert.strictEqual((await llamar(datos)).estado, 200); ok();
  assert.strictEqual((await llamar({ accion: 'clave_temporal', id })).estado, 200); ok();
}
// La marca que nunca se puso (todas las cuentas anteriores) no es lo mismo que la marca en false
{
  reiniciar();
  const id = legitima({ activo: true });
  assert.strictEqual((await llamar({ accion: 'clave_temporal', id })).estado, 200); ok();
}

// --- 2ac. Quién puede llamar: solo un Super administrador activo con el código de dos pasos. Nada de lo demás toca nada.
{
  const conJwt = async (jwt, cuerpo) => {
    const res = await atender(new Request('http://falso/gestion-cuentas', { method: 'POST', headers: { Authorization: 'Bearer ' + jwt }, body: JSON.stringify(cuerpo) }));
    return res.status;
  };
  const aal1 = `${b64({ alg: 'none' })}.${b64({ sub: ADMIN, aal: 'aal1' })}.firma`;
  for (const [jwt, rol, activo] of [[aal1, 'admin', true], ['basura', 'admin', true], [JWT, 'admin', false], [JWT, 'control_interno', true], [JWT, 'secretario', true]]) {
    reiniciar();
    S.firmaValida = true; // Auth acepta la sesión: deciden el rol, el estado y el nivel
    Object.assign(perfil(ADMIN), { rol, activo });
    const id = legitima({ activo: true });
    assert.deepStrictEqual([await conJwt(jwt, { accion: 'desactivar', id }), S.llamadas.length, perfil(id).activo], [403, 0, true], rol + activo); ok();
  }
  reiniciar();
  assert.strictEqual(await conJwt('otro', { accion: 'desactivar', id: legitima({ activo: true }) }), 401); ok();
}

// La 3.0 reconoce el «a medias» de desactivar por el comienzo del texto (frontend/src/dominio/cuentas.ts)
assert.match(fs.readFileSync(path.join(RAIZ, 'frontend', 'src', 'dominio', 'cuentas.ts'), 'utf8'), /'Quedó a medias: el ingreso nuevo ya está bloqueado'/); ok();

// ---------------------------------------------------------------- 3. La versión unida es JavaScript válido
{
  const { spawnSync } = await import('node:child_process');
  const f = path.join(os.tmpdir(), `gestion-cuentas-check-${process.pid}.mjs`);
  fs.writeFileSync(f, js);
  const r = spawnSync(process.execPath, ['--check', f], { encoding: 'utf8' });
  fs.unlinkSync(f);
  assert.strictEqual(r.status, 0, r.stderr); ok();
}

console.log(`OK: ${n} verificaciones de gestion-cuentas (L-53 y errores de la base o de Auth comprobados)`);
