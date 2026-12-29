/* Validación del PR #275: pruebas de COMPORTAMIENTO de la función avisos-requerimientos
   (supabase/functions/avisos-requerimientos/index.ts). tests/avisos-requerimientos.test.cjs revisa el texto de la función
   (orden de las líneas); estas la EJECUTAN, para que fallen si se rompe una regla de Erika aunque el texto siga en su lugar:
     * casilla apagada: no envía ni reserva, aunque falten los secretos SMTP (la casilla va antes que los secretos);
     * día no hábil (sábado o festivo): no envía;
     * encendida y sin SMTP: error, sin reservar;
     * cada dependencia recibe su correo con COPIA al Super administrador («a los dos»);
     * la copia a Control Interno va en un correo APARTE, solo con lo que vence en exactamente 2 días hábiles;
     * nunca dos veces lo mismo (segunda corrida del día: 0 correos);
     * si un correo falla se libera SU reserva (y solo la suya), para intentarlo el siguiente día hábil;
     * la vista previa: solo el Super administrador con código (aal2), sin enviar ni reservar.
   Cómo: se ejecuta el código REAL (la versión unida de scripts/funcion-para-pegar.mjs, sin los tipos de TypeScript) en
   Node, con Deno.serve, supabase-js y denomailer simulados en memoria y la hora fija. Sin Supabase, sin red y sin correo.
   `node tests/avisos-requerimientos-funcion.test.mjs`. Mismo método que tests/gestion-cuentas.test.mjs. */
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let n = 0;
const eq = (real, esperado, msg) => {
  assert.deepStrictEqual(real, esperado, msg);
  n++;
};

const { stripTypeScriptTypes } = require('node:module');
if (typeof stripTypeScriptTypes !== 'function') {
  console.error(`FALLA: esta versión de Node (${process.version}) no trae module.stripTypeScriptTypes (Node 22.13 o posterior).`);
  process.exit(1);
}

// ---------------------------------------------------------------- La función real, con todo lo de afuera simulado
const fuente = (await import(pathToFileURL(path.join(RAIZ, 'scripts', 'funcion-para-pegar.mjs')).href)).unir('avisos-requerimientos');
const IMP_SB = "import { createClient } from 'jsr:@supabase/supabase-js@2.45.4';";
const IMP_SMTP = "import { SMTPClient } from 'https://deno.land/x/denomailer@1.6.0/mod.ts';";
assert.ok(fuente.includes(IMP_SB) && fuente.includes(IMP_SMTP), 'la función debe importar supabase-js 2.45.4 y denomailer 1.6.0');
const js = stripTypeScriptTypes(
  fuente
    .replace(IMP_SB, 'const { createClient } = globalThis.__falsos;')
    .replace(IMP_SMTP, 'const { SMTPClient } = globalThis.__falsos;')
);
const tmp = path.join(os.tmpdir(), `avisos-req-funcion-${process.pid}.mjs`);
fs.writeFileSync(tmp, js);

let atender;
let ENV = {};
globalThis.Deno = { env: { get: k => ENV[k] }, serve: h => (atender = h) };

// Hora fija: la función calcula «hoy» con new Date()
const DateReal = Date;
let AHORA = '2026-11-04T12:05:00Z';
class DateFija extends DateReal {
  constructor(...a) {
    if (a.length) super(...a);
    else super(AHORA);
  }
  static now() {
    return new DateReal(AHORA).getTime();
  }
}
globalThis.Date = DateFija;

let S; // estado simulado; se reinicia en cada caso
class SMTPFalso {
  constructor(cfg) {
    S.smtpCfg = cfg;
  }
  async send(m) {
    if (S.fallaCorreo && S.fallaCorreo(m)) throw new Error('el servidor de correo rechazó el envío');
    S.correos.push(m);
  }
  async close() {
    S.cerrado = true;
  }
}

function clienteFalso() {
  const consulta = tabla => {
    const q = { op: 'select', filtros: [], payload: null, opciones: null, devolver: false };
    const filas = () => S.tablas[tabla].filter(f => q.filtros.every(p => p(f)));
    const ejecutar = () => {
      if (q.op === 'select') return { data: filas().map(f => ({ ...f })), error: null };
      if (q.op === 'insert') {
        S.tablas[tabla].push({ ...q.payload });
        return { data: null, error: null };
      }
      if (q.op === 'update') {
        filas().forEach(f => Object.assign(f, q.payload));
        return { data: null, error: null };
      }
      if (q.op === 'delete') {
        const quitar = new Set(filas());
        S.tablas[tabla] = S.tablas[tabla].filter(f => !quitar.has(f));
        return { data: null, error: null };
      }
      if (q.op === 'upsert') {
        // Como PostgREST con resolution=ignore-duplicates: ON CONFLICT DO NOTHING; solo vuelven las filas insertadas
        const llave = q.opciones.onConflict.split(',');
        const nuevas = [];
        for (const p of q.payload) {
          if (S.tablas[tabla].some(f => llave.every(c => f[c] === p[c]))) continue;
          const fila = { id: S.siguienteId++, ...p };
          S.tablas[tabla].push(fila);
          nuevas.push(fila);
        }
        return { data: q.devolver ? nuevas.map(f => ({ ...f })) : null, error: null };
      }
      return { data: null, error: { message: 'operación no simulada' } };
    };
    Object.assign(q, {
      select() {
        if (q.op !== 'select') q.devolver = true;
        return q;
      },
      eq(c, v) {
        q.filtros.push(f => f[c] === v);
        return q;
      },
      gte(c, v) {
        q.filtros.push(f => String(f[c]) >= v);
        return q;
      },
      lte(c, v) {
        q.filtros.push(f => String(f[c]) <= v);
        return q;
      },
      in(c, l) {
        q.filtros.push(f => l.includes(f[c]));
        return q;
      },
      insert(p) {
        q.op = 'insert';
        q.payload = p;
        return q;
      },
      update(p) {
        q.op = 'update';
        q.payload = p;
        return q;
      },
      delete() {
        q.op = 'delete';
        return q;
      },
      upsert(p, o) {
        q.op = 'upsert';
        q.payload = p;
        q.opciones = o;
        return q;
      },
      async maybeSingle() {
        return { data: filas()[0] ? { ...filas()[0] } : null, error: null };
      },
      then(res, rej) {
        try {
          res(ejecutar());
        } catch (e) {
          rej(e);
        }
      }
    });
    return q;
  };
  return {
    from: consulta,
    auth: {
      async getUser(jwt) {
        const u = S.sesiones[jwt];
        return { data: { user: u ? { id: u, email: '' } : null }, error: u ? null : { message: 'token no válido' } };
      }
    }
  };
}
globalThis.__falsos = { createClient: () => clienteFalso(), SMTPClient: SMTPFalso };
await import(pathToFileURL(tmp).href);
fs.unlinkSync(tmp);
assert.strictEqual(typeof atender, 'function');

// ---------------------------------------------------------------- Datos inventados
const R1 = '00000000-0000-4000-8000-000000000001'; // vence el viernes 6-nov: 2 días hábiles el miércoles 4 → aviso y copia a CI
const R2 = '00000000-0000-4000-8000-000000000002'; // venció el martes 3-nov → aviso de vencido (nunca en la copia a CI)
const R3 = '00000000-0000-4000-8000-000000000003'; // otra dependencia, vence el jueves 5-nov (1 hábil) → aviso, sin copia
const ADMIN = 'u-admin', CI = 'u-ci';
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = aal => `${b64({ alg: 'none' })}.${b64({ aal })}.firma`;
const SECRETOS = { SUPABASE_URL: 'http://falso', SUPABASE_SERVICE_ROLE_KEY: 'falsa', RESUMEN_CLAVE: 'clave-cron', SITIO_URL: 'https://sitio/v3/', SMTP_USER: 'remitente@cali.gov.co', SMTP_PASS: 'x' };

function reiniciar({ activo = true, copiaCi = 'enlace.ci@cali.gov.co', env = SECRETOS } = {}) {
  ENV = { ...env };
  S = {
    siguienteId: 1,
    correos: [],
    fallaCorreo: null,
    sesiones: { [jwt('aal2')]: ADMIN, [jwt('aal1')]: ADMIN, ['ci.' + jwt('aal2')]: CI },
    tablas: {
      config: [{ id: 1, avisos_req_activo: activo, avisos_req_copia_ci: copiaCi, avisos_req_ultimo: null, avisos_req_ultimo_detalle: '' }],
      dependencias: [{ id: 10, nombre: 'Secretaría Inventada', activo: true }, { id: 20, nombre: 'Departamento Inventado', activo: true }],
      directorio: [
        { organismo: 'Secretaría Inventada', cargo: 'Secretario(a)', nombre: 'Persona Dos', correo: 'dos@cali.gov.co' },
        { organismo: 'Departamento Inventado', cargo: 'Director(a)', nombre: 'Persona Tres', correo: 'tres@cali.gov.co' }
      ],
      requerimientos: [
        { id: R1, radicado: '2026EE000001', asunto: 'Asunto inventado uno', fecha_limite: '2026-11-06', ente_id: 1, dependencia_id: 10, estado: 'abierto' },
        { id: R2, radicado: '2026EE000002', asunto: 'Asunto inventado dos', fecha_limite: '2026-11-03', ente_id: 1, dependencia_id: 10, estado: 'abierto' },
        { id: R3, radicado: '2026EE000003', asunto: 'Asunto inventado tres', fecha_limite: '2026-11-05', ente_id: 1, dependencia_id: 20, estado: 'abierto' },
        { id: 'cerrado', radicado: '2026EE000004', asunto: 'Cerrado', fecha_limite: '2026-11-06', ente_id: 1, dependencia_id: 10, estado: 'cerrado' }
      ],
      entes: [{ id: 1, nombre: 'Contraloría Inventada' }],
      profiles: [
        { id: ADMIN, email: 'admin.uno@cali.gov.co', rol: 'admin', activo: true },
        { id: CI, email: 'ci.uno@cali.gov.co', rol: 'control_interno', activo: true }
      ],
      req_avisos: [],
      notificaciones: [],
      eventos_sistema: []
    }
  };
}
const llamar = async ({ cron = true, token = '' } = {}) => {
  const headers = cron ? { 'x-cron-clave': 'clave-cron' } : { Authorization: 'Bearer ' + token };
  const r = await atender(new Request('http://falso/functions/v1/avisos-requerimientos', { method: 'POST', headers, body: '{}' }));
  return { estado: r.status, cuerpo: await r.json() };
};
const avisos = () => S.tablas.req_avisos.map(a => `${a.requerimiento_id.slice(-1)}|${a.tipo}`).sort();

// 1. Casilla APAGADA: no envía ni reserva, y no exige los secretos SMTP (la casilla va antes)
reiniciar({ activo: false, env: { ...SECRETOS, SMTP_USER: '', SMTP_PASS: '' } });
{
  const r = await llamar();
  eq([r.estado, r.cuerpo.enviados, S.correos.length, S.tablas.req_avisos.length], [200, 0, 0, 0], 'apagada: no envía ni reserva');
  eq(/desactivado/.test(r.cuerpo.nota), true, 'apagada: lo dice');
}

// 2. Día NO hábil (sábado 7-nov y festivo lunes 16-nov-2026): no envía
for (const dia of ['2026-11-07T12:05:00Z', '2026-11-16T12:05:00Z']) {
  AHORA = dia;
  reiniciar();
  const r = await llamar();
  eq([r.estado, S.correos.length, S.tablas.req_avisos.length], [200, 0, 0], `no hábil (${dia.slice(0, 10)}): no envía`);
}
AHORA = '2026-11-04T12:05:00Z';

// 3. Encendida y SIN secretos SMTP: error, sin reservar
reiniciar({ env: { ...SECRETOS, SMTP_PASS: '' } });
{
  const r = await llamar();
  eq([r.estado, S.correos.length, S.tablas.req_avisos.length], [500, 0, 0], 'sin SMTP: error y sin reservar');
}

// 4. Envío normal (miércoles 4-nov-2026)
reiniciar();
{
  const r = await llamar();
  eq(r.estado, 200, 'envío normal: 200');
  eq(S.smtpCfg.connection.hostname + ':' + S.smtpCfg.connection.port, 'smtp.gmail.com:465', 'sale por smtp.gmail.com:465');
  const aDep = S.correos.filter(m => Array.isArray(m.to) && m.to.includes('dos@cali.gov.co'));
  eq(aDep.length, 1, 'un correo a la Secretaría Inventada');
  eq(aDep[0].cc, ['admin.uno@cali.gov.co'], 'con COPIA al Super administrador («a los dos»)');
  const aDep2 = S.correos.filter(m => Array.isArray(m.to) && m.to.includes('tres@cali.gov.co'));
  eq([aDep2.length, aDep2[0].cc], [1, ['admin.uno@cali.gov.co']], 'el otro departamento también, con copia al admin');
  const aCi = S.correos.filter(m => m.to === 'enlace.ci@cali.gov.co');
  eq(aCi.length, 1, 'un correo APARTE al enlace de Control Interno');
  eq(aCi[0].cc, undefined, 'la copia a CI no lleva a nadie más');
  eq([aCi[0].content.includes('2026EE000001'), aCi[0].content.includes('2026EE000002'), aCi[0].content.includes('2026EE000003')], [true, false, false],
    'la copia a CI trae SOLO lo que vence en exactamente 2 días hábiles (ni el vencido ni el de 1 hábil)');
  eq(S.correos.some(m => [m.to, m.cc].flat().includes('enlace.ci@cali.gov.co') && m.to !== 'enlace.ci@cali.gov.co'), false, 'CI no va en copia de los correos de las dependencias');
  eq(S.correos.length, 3, 'tres correos en total');
  eq(avisos(), ['1|copia_ci', '1|previo', '2|vencido', '3|previo'], 'cuatro avisos reservados (el cerrado no)');
  eq(S.tablas.config[0].avisos_req_ultimo !== null, true, 'anota el último envío');

  // 5. Segunda corrida del mismo día: nada se repite
  const antes = S.correos.length;
  const r2 = await llamar();
  eq([r2.estado, S.correos.length - antes, S.tablas.req_avisos.length], [200, 0, 4], 'segunda corrida: 0 correos, mismos avisos');
}

// 6. Si falla el correo de UNA dependencia, se libera SOLO su reserva; lo demás queda
reiniciar();
S.fallaCorreo = m => Array.isArray(m.to) && m.to.includes('dos@cali.gov.co');
{
  const r = await llamar();
  eq(r.estado, 200, 'con un correo fallido sigue con los demás');
  eq(avisos(), ['1|copia_ci', '3|previo'], 'se liberan las reservas de la dependencia cuyo correo falló; las demás quedan');
  eq(r.cuerpo.errores.length, 1, 'el error queda en el resultado');
  // Al día siguiente hábil (jueves 5) se intenta de nuevo y ahora sale
  AHORA = '2026-11-05T12:05:00Z';
  S.fallaCorreo = null;
  await llamar();
  eq(avisos().includes('1|previo') && avisos().includes('2|vencido'), true, 'al siguiente día hábil se reintenta');
  eq(avisos().filter(x => x === '1|copia_ci').length, 1, 'la copia a CI no se repite');
  AHORA = '2026-11-04T12:05:00Z';
}

// 7. Si falla la copia a Control Interno, se libera su reserva
reiniciar();
S.fallaCorreo = m => m.to === 'enlace.ci@cali.gov.co';
{
  await llamar();
  eq(avisos(), ['1|previo', '2|vencido', '3|previo'], 'falla la copia a CI: se libera solo esa reserva');
}

// 8. Sin correo del enlace de Control Interno: no hay copia a CI
reiniciar({ copiaCi: '' });
{
  await llamar();
  eq([S.correos.length, avisos().includes('1|copia_ci')], [2, false], 'sin correo de CI: solo los de las dependencias');
}

// 9. Vista previa: solo el Super administrador con código; no envía ni reserva
reiniciar({ activo: false });
{
  const r = await llamar({ cron: false, token: jwt('aal2') });
  eq([r.estado, r.cuerpo.vista_previa, r.cuerpo.copia_ci_requerimientos, S.correos.length, S.tablas.req_avisos.length], [200, true, 1, 0, 0],
    'vista previa del admin con código: muestra y no envía');
  eq((await llamar({ cron: false, token: jwt('aal1') })).estado, 403, 'admin sin código: 403');
  eq((await llamar({ cron: false, token: 'ci.' + jwt('aal2') })).estado, 403, 'Control Interno: 403');
  eq((await llamar({ cron: false, token: 'basura' })).estado, 401, 'sin sesión: 401');
}

console.log(`OK: ${n} verificaciones de la función avisos-requerimientos ejecutada (simulada)`);
