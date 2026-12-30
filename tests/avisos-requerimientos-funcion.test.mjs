/* Validación del PR #275: pruebas de COMPORTAMIENTO de la función avisos-requerimientos
   (supabase/functions/avisos-requerimientos/index.ts). tests/avisos-requerimientos.test.cjs revisa el texto de la función
   (orden de las líneas); estas la EJECUTAN, para que fallen si se rompe una regla de Erika aunque el texto siga en su lugar:
     * casilla apagada: no envía ni reserva, aunque falten los secretos SMTP (la casilla va antes que los secretos);
     * día no hábil (sábado o festivo): no envía;
     * encendida y sin SMTP: error, sin reservar;
     * cada dependencia recibe su correo con COPIA al Super administrador («a los dos»);
     * la copia a Control Interno va en un correo APARTE, con lo que vence en exactamente 2 días hábiles y (script 69) los
       vencidos sin respuesta, cada vencido una sola vez; sin el 69 los vencidos no salen (no se pueden reservar);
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
const ASUNTOS = []; // todos los asuntos enviados en todos los casos (script 72: deben ser solo ASCII)
class SMTPFalso {
  constructor(cfg) {
    S.smtpCfg = cfg;
  }
  async send(m) {
    if (S.fallaCorreo && S.fallaCorreo(m)) throw new Error('el servidor de correo rechazó el envío');
    S.correos.push(m);
    ASUNTOS.push(m.subject);
  }
  async close() {
    S.cerrado = true;
  }
}

function clienteFalso() {
  const consulta = tabla => {
    const q = { op: 'select', filtros: [], payload: null, opciones: null, devolver: false, columnas: '', orden: [], tope: null };
    const filas = () => {
      if (S.fallaTabla === tabla) throw new Error('tabla ' + tabla + ' no disponible (simulado)');
      const l = S.tablas[tabla].filter(f => q.filtros.every(p => p(f)));
      // Varias columnas de orden, en el orden en que se piden (como PostgREST: order=a,b)
      const cmp = (x, y) => (x > y ? 1 : x < y ? -1 : 0);
      if (q.orden.length) l.sort((a, b) => q.orden.reduce((r, c) => r || cmp(a[c], b[c]), 0));
      const pedidas = q.tope === null ? l : l.slice(q.tope[0], q.tope[1]);
      // Como Supabase («Max rows», 1000 por defecto; validación del PR #285): nunca más de MAX_FILAS filas, aunque se pidan más
      return pedidas.slice(0, S.maxFilas ?? 1000);
    };
    const ejecutar = () => {
      if (q.op === 'select') {
        const e = errorDeColumna();
        if (e) return { data: null, error: e };
        // Como PostgREST: solo vuelven las columnas pedidas (así, si la función deja de pedir hist_key, el ORFEO no llega)
        const cols = q.columnas && q.columnas.trim() !== '*' ? q.columnas.split(',').map(c => c.trim()).filter(Boolean) : null;
        return { data: filas().map(f => (cols ? Object.fromEntries(cols.filter(c => c in f).map(c => [c, f[c]])) : { ...f })), error: null };
      }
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
        // Sin el 69, la restricción de tipo del 66 rechaza 'copia_ci_vencido' (23514), como PostgreSQL
        if (S.sin69 && tabla === 'req_avisos' && q.payload.some(p => p.tipo === 'copia_ci_vencido'))
          return { data: null, error: { code: '23514', message: 'new row for relation "req_avisos" violates check constraint "req_avisos_tipo_check"' } };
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
    // Como PostgREST: pedir una columna que la tabla no tiene es un error 42703 (así se simula el 68 sin ejecutar)
    const errorDeColumna = () => {
      const fila = S.tablas[tabla][0];
      if (!fila || !q.columnas) return null;
      const falta = q.columnas.split(',').map(c => c.trim()).find(c => c && c !== '*' && !(c in fila));
      return falta ? { code: '42703', message: `column ${tabla}.${falta} does not exist` } : null;
    };
    Object.assign(q, {
      select(c = '') {
        if (q.op !== 'select') q.devolver = true;
        else q.columnas = c;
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
      // Timestamps: se comparan como instantes (PostgREST compara timestamptz, no texto)
      gt(c, v) {
        q.filtros.push(f => Date.parse(String(f[c]).replace(/(\.\d{3})\d+/, '$1')) > Date.parse(String(v).replace(/(\.\d{3})\d+/, '$1')));
        return q;
      },
      order(c) {
        q.orden.push(c);
        return q;
      },
      limit(k) {
        q.tope = [0, k];
        return q;
      },
      range(a, b) {
        q.tope = [a, b + 1];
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
        const e = errorDeColumna();
        if (e) return { data: null, error: e };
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
const R2 = '00000000-0000-4000-8000-000000000002'; // venció el martes 3-nov → aviso de vencido y, desde el 69, en la copia a CI como vencido
const R3 = '00000000-0000-4000-8000-000000000003'; // otra dependencia, vence el jueves 5-nov (1 hábil) → aviso, sin copia
const ADMIN = 'u-admin', CI = 'u-ci';
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = aal => `${b64({ alg: 'none' })}.${b64({ aal })}.firma`;
const SECRETOS = { SUPABASE_URL: 'http://falso', SUPABASE_SERVICE_ROLE_KEY: 'falsa', RESUMEN_CLAVE: 'clave-cron', SITIO_URL: 'https://sitio/v3/', SMTP_USER: 'remitente@cali.gov.co', SMTP_PASS: 'x' };

// aDependencias: config.avisos_req_a_dependencias (script 68). Los casos 1 a 9 son los del 66 (con true, como antes del 68);
// los del 68 van al final. sinColumna68: la columna no existe (68 sin ejecutar).
// Script 72: ultimoResumen = config.avisos_req_ultimo_resumen (null = nunca hubo resumen: el primero sale hoy);
// sinColumna72: la columna no existe (72 sin ejecutar).
function reiniciar({ activo = true, copiaCi = 'enlace.ci@cali.gov.co', env = SECRETOS, aDependencias = true, sinColumna68 = false, sin69 = false,
  ultimoResumen = null, sinColumna72 = false } = {}) {
  ENV = { ...env };
  S = {
    sin69,
    siguienteId: 1,
    correos: [],
    fallaCorreo: null,
    sesiones: { [jwt('aal2')]: ADMIN, [jwt('aal1')]: ADMIN, ['ci.' + jwt('aal2')]: CI },
    tablas: {
      config: [{ id: 1, avisos_req_activo: activo, avisos_req_copia_ci: copiaCi, avisos_req_ultimo: null, avisos_req_ultimo_detalle: '',
        ...(sinColumna68 ? {} : { avisos_req_a_dependencias: aDependencias }), ...(sinColumna72 ? {} : { avisos_req_ultimo_resumen: ultimoResumen }) }],
      dependencias: [{ id: 10, nombre: 'Secretaría Inventada', activo: true }, { id: 20, nombre: 'Departamento Inventado', activo: true }],
      directorio: [
        { organismo: 'Secretaría Inventada', cargo: 'Secretario(a)', nombre: 'Persona Dos', correo: 'dos@cali.gov.co' },
        { organismo: 'Departamento Inventado', cargo: 'Director(a)', nombre: 'Persona Tres', correo: 'tres@cali.gov.co' }
      ],
      requerimientos: [
        { id: R1, radicado: '2026EE000001', hist_key: '2026|202699990000000001|1060.99.00.26.0001|Secretaría Inventada', asunto: 'Asunto inventado uno', fecha_limite: '2026-11-06', ente_id: 1, dependencia_id: 10, estado: 'abierto' },
        { id: R2, radicado: '2026EE000002', hist_key: '2026|correo electronico|1060.99|Secretaría Inventada', asunto: 'Asunto inventado dos', fecha_limite: '2026-11-03', ente_id: 1, dependencia_id: 10, estado: 'abierto' },
        { id: R3, radicado: '2026EE000003', hist_key: null, asunto: 'Asunto inventado tres', fecha_limite: '2026-11-05', ente_id: 1, dependencia_id: 20, estado: 'abierto' },
        { id: 'cerrado', radicado: '2026EE000004', hist_key: null, asunto: 'Cerrado', fecha_limite: '2026-11-06', ente_id: 1, dependencia_id: 10, estado: 'cerrado' }
      ],
      entes: [{ id: 1, nombre: 'Contraloría Inventada' }],
      profiles: [
        { id: ADMIN, email: 'admin.uno@cali.gov.co', rol: 'admin', activo: true },
        { id: CI, email: 'ci.uno@cali.gov.co', rol: 'control_interno', activo: true }
      ],
      req_avisos: [],
      audit_log: [],
      historico_requerimientos: [],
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
  eq([aCi[0].content.includes('2026EE000001'), aCi[0].content.includes('2026EE000002'), aCi[0].content.includes('2026EE000003')], [true, true, false],
    'la copia a CI trae lo que vence en exactamente 2 días hábiles y el vencido (script 69), no el de 1 hábil');
  eq(aCi[0].content.includes('vencido hace 1 día hábil (1 día calendario)'), true, 'el vencido del 3-nov lleva sus días de vencido el 4-nov');
  eq(aCi[0].subject, 'Resumen cada 5 dias: requerimientos por vencer y vencidos', 'asunto: es el resumen de cada 5 días (el primero) con lo de 2 hábiles en el mismo correo');
  eq([aCi[0].content.includes('radicado 2026EE000001, ORFEO 202699990000000001: Asunto inventado uno'),
    aCi[0].content.includes('radicado 2026EE000002, ORFEO: sin número (correo electronico): Asunto inventado dos')], [true, true],
    'la copia a CI trae el número de ORFEO (y «sin número» si es texto)');
  eq(aDep2[0].content.includes('radicado 2026EE000003, ORFEO: sin registrar: Asunto inventado tres'), true, 'el correo de la dependencia también, «sin registrar» sin hist_key');
  eq(S.correos.some(m => [m.to, m.cc].flat().includes('enlace.ci@cali.gov.co') && m.to !== 'enlace.ci@cali.gov.co'), false, 'CI no va en copia de los correos de las dependencias');
  eq(S.correos.length, 3, 'tres correos en total');
  eq(avisos(), ['1|copia_ci', '1|previo', '2|vencido', '3|previo'], 'cuatro avisos reservados (el cerrado no; el vencido de la copia no se reserva desde el 72)');
  eq([r.cuerpo.copiaCi, r.cuerpo.copiaCiVencidos, r.cuerpo.dia_resumen, r.cuerpo.resumen_enviado], [1, 1, true, true], 'la respuesta cuenta las dos partes de la copia');
  eq([r.cuerpo.proximo_resumen, S.tablas.config[0].avisos_req_ultimo_resumen], ['2026-11-09', '2026-11-04'], 'anota el resumen de hoy; el próximo, a los 5 días (9-nov, lunes)');
  eq(S.tablas.config[0].avisos_req_ultimo !== null, true, 'anota el último envío');

  // 5. Segunda corrida del mismo día: nada se repite
  const antes = S.correos.length;
  const r2 = await llamar();
  eq([r2.estado, S.correos.length - antes, S.tablas.req_avisos.length, r2.cuerpo.dia_resumen], [200, 0, 4, false], 'segunda corrida: 0 correos, mismos avisos (el resumen ya salió hoy)');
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
  eq(avisos(), ['1|previo', '2|vencido', '3|previo'], 'falla la copia a CI: se libera su reserva (por vencer)');
  eq(S.tablas.config[0].avisos_req_ultimo_resumen, null, 'falla la copia a CI: el resumen no cuenta como enviado (sale el siguiente día hábil)');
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

// ---------------------------------------------------------------- Script 68: por ahora SOLO al enlace de Control Interno
const reservasDependencia = () => S.tablas.req_avisos.filter(a => a.tipo === 'previo' || a.tipo === 'vencido').length;
const aDependencia = () => S.correos.filter(m => Array.isArray(m.to)).length;

// 10. Con false: solo el correo a Control Interno; ni correos ni reservas de dependencia (previo/vencido)
reiniciar({ aDependencias: false });
{
  const r = await llamar();
  eq([r.estado, S.correos.length, aDependencia(), reservasDependencia()], [200, 1, 0, 0], 'false: un solo correo, el de CI, sin reservas de dependencia');
  eq([S.correos[0].to, S.correos[0].cc], ['enlace.ci@cali.gov.co', undefined], 'false: el correo va al enlace de CI y a nadie más');
  eq(avisos(), ['1|copia_ci'], 'false: solo la reserva de la copia a CI (lo de 2 hábiles)');
  eq([r.cuerpo.a_dependencias, r.cuerpo.columna_68, r.cuerpo.copiaCi, r.cuerpo.copiaCiVencidos], [false, true, 1, 1], 'false: la respuesta lo dice');
  eq(S.correos[0].content.includes('solo a usted') && !S.correos[0].content.includes('A cada dependencia se le envió'), true,
    'false: el correo a CI no dice que se avisó a las dependencias');
  eq(/^Solo al enlace de Control Interno: /.test(S.tablas.config[0].avisos_req_ultimo_detalle), true, 'false: el último envío lo dice');
  eq(S.tablas.notificaciones.map(x => x.organismo), ['Control Interno'], 'false: solo se anota la notificación a CI');
  // Si después se enciende a las dependencias, sus avisos salen (no quedaron reservados) y la copia no se repite
  S.tablas.config[0].avisos_req_a_dependencias = true;
  const antes = S.correos.length;
  await llamar();
  eq([S.correos.length - antes, avisos()], [2, ['1|copia_ci', '1|previo', '2|vencido', '3|previo']],
    'al encender: salen los de las dependencias y la copia no se repite');
}

// 11. Con true: como el 66 (3 correos, 4 reservas)
reiniciar({ aDependencias: true });
{
  const r = await llamar();
  eq([S.correos.length, aDependencia(), avisos(), r.cuerpo.a_dependencias], [3, 2, ['1|copia_ci', '1|previo', '2|vencido', '3|previo'], true], 'true: como hoy (más el vencido en el resumen a CI)');
}

// 12. Columna ausente (68 sin ejecutar): se lee sin ella y va SOLO a CI (lo seguro)
reiniciar({ sinColumna68: true });
{
  const r = await llamar();
  eq([r.estado, S.correos.length, aDependencia(), reservasDependencia(), avisos()], [200, 1, 0, 0, ['1|copia_ci']], 'sin la columna: solo CI');
  eq([r.cuerpo.a_dependencias, r.cuerpo.columna_68], [false, false], 'sin la columna: la respuesta lo dice');
  const p = await llamar({ cron: false, token: jwt('aal2') });
  eq([p.estado, p.cuerpo.a_dependencias, p.cuerpo.columna_68], [200, false, false], 'sin la columna: la vista previa también');
}

// 13. Con false y SIN correo del enlace: no envía, no reserva y no exige SMTP; respuesta ok con nota
reiniciar({ aDependencias: false, copiaCi: '', env: { ...SECRETOS, SMTP_USER: '', SMTP_PASS: '' } });
{
  const r = await llamar();
  eq([r.estado, r.cuerpo.ok, r.cuerpo.enviados, S.correos.length, S.tablas.req_avisos.length], [200, true, 0, 0, 0], 'false sin copia: nada');
  eq(/no hay correo del enlace/.test(r.cuerpo.nota), true, 'false sin copia: nota clara');
}

// 14. Con false y nada que venza en exactamente 2 hábiles hoy (jueves 5-nov); el vencido del 3-nov no va porque hoy no toca
//     el resumen (el anterior fue el 3-nov, script 72): nada, con nota
AHORA = '2026-11-05T12:05:00Z';
reiniciar({ aDependencias: false, ultimoResumen: '2026-11-03' });
{
  const r = await llamar();
  eq([r.estado, S.correos.length, S.tablas.req_avisos.length, r.cuerpo.dia_resumen], [200, 0, 0, false], 'false sin nada a 2 hábiles y sin resumen hoy: nada');
  eq(/exactamente 2 días hábiles/.test(r.cuerpo.nota) && /no toca el resumen/.test(r.cuerpo.nota), true, 'false sin nada a 2 hábiles: nota clara');
  eq([S.tablas.config[0].avisos_req_ultimo, r.cuerpo.proximo_resumen], [null, '2026-11-09'], 'sin resumen: no avanza el último envío; el próximo, el 9-nov');
}
AHORA = '2026-11-04T12:05:00Z';

// 15. Vista previa con false: muestra el valor y la lista (lo que recibirían si se encendiera), sin enviar
reiniciar({ aDependencias: false });
{
  const r = await llamar({ cron: false, token: jwt('aal2') });
  eq([r.estado, r.cuerpo.a_dependencias, r.cuerpo.columna_68, r.cuerpo.copia_ci_requerimientos, r.cuerpo.dependencias.length, S.correos.length],
    [200, false, true, 1, 2, 0], 'vista previa con false: lo muestra y no envía');
}

// ---------------------------------------------------------------- Script 69: vencidos en la copia a Control Interno
// 16. El 30-dic-2026 (8:00 a. m. de Colombia = 13:00 UTC), dependencias apagadas: un solo correo a CI con los vencidos de
//     DICIEMBRE (no el de noviembre), del más antiguo al más reciente, con sus días de vencido; ni correos ni reservas de dependencia
AHORA = '2026-12-30T13:00:00Z';
reiniciar({ aDependencias: false });
const rq = (k, fecha, dep = 10) => ({ id: `00000000-0000-4000-8000-0000000012${k}`, radicado: `2026EE0012${k}`, asunto: 'Asunto inventado ' + k, fecha_limite: fecha,
  hist_key: `2026|2026999900000012${k}|1060.99|Secretaría Inventada`, ente_id: 1, dependencia_id: dep, estado: 'abierto' });
S.tablas.requerimientos = [rq('01', '2026-12-01'), rq('28', '2026-12-28'), rq('23', '2026-12-23', 20), rq('15', '2026-12-15', null),
  rq('99', '2026-11-27'), rq('04', '2027-01-04')];
{
  const r = await llamar();
  eq([r.estado, S.correos.length, aDependencia(), reservasDependencia()], [200, 1, 0, 0], '30-dic: un solo correo, el de CI, sin dependencias');
  const c = S.correos[0];
  eq([c.to, c.subject], ['enlace.ci@cali.gov.co', 'Resumen cada 5 dias: requerimientos por vencer y vencidos'], '30-dic: al enlace, UN correo (resumen + 2 hábiles), asunto sin tildes');
  eq(['2026EE001201', '2026EE001228', '2026EE001223', '2026EE001215', '2026EE001204'].map(x => c.content.includes(x)), [true, true, true, true, true],
    '30-dic: trae los vencidos de diciembre (con y sin dependencia) y el que vence en 2 hábiles');
  eq(c.content.includes('2026EE001299'), false, '30-dic: NO trae el vencido de noviembre');
  eq(c.content.includes('fecha límite 1 dic 2026; vencido hace 19 días hábiles (29 días calendario)'), true, '30-dic: días del vencido del 1-dic');
  eq(c.content.includes('radicado 2026EE001201, ORFEO 202699990000001201: Asunto inventado 01'), true, '30-dic: el vencido lleva su ORFEO');
  eq(c.content.includes('Departamento Inventado · Vencidos sin respuesta (1)') && c.content.includes('Sin dependencia asignada · Vencidos sin respuesta (1)'), true,
    '30-dic: por dependencia, también «Sin dependencia asignada»');
  eq(c.content.indexOf('2026EE001201') < c.content.indexOf('2026EE001228'), true, '30-dic: del más antiguo al más reciente');
  eq(avisos(), ['4|copia_ci'], '30-dic: solo se reserva lo de 2 hábiles (los vencidos no, desde el 72)');
  eq([r.cuerpo.copiaCi, r.cuerpo.copiaCiVencidos, r.cuerpo.resumen_enviado, r.cuerpo.a_dependencias], [1, 4, true, false], '30-dic: la respuesta');
  eq(c.content.includes('El próximo resumen saldrá el 4 ene 2027.'), true, '30-dic: dice cuándo sale el próximo resumen');
  eq(S.tablas.notificaciones.map(x => [x.organismo, x.n_items]), [['Control Interno', 5]], '30-dic: se anota la notificación a CI');
  // El 31-dic no se repite ningún vencido (cada uno una sola vez por fecha límite)
  AHORA = '2026-12-31T13:00:00Z';
  const antes = S.correos.length;
  const r2 = await llamar();
  eq([r2.estado, S.correos.length - antes], [200, 0], '31-dic: nada nuevo, no se repite (no toca el resumen)');
  // El 4-ene-2027 (5 días después; el 1-ene festivo y el fin de semana no corren) sale el siguiente resumen y trae OTRA VEZ
  // el vencido del 28-dic, que sigue sin respuesta (los de antes del 28-dic ya quedaron fuera de la ventana de enero)
  AHORA = '2027-01-04T13:00:00Z';
  const r3 = await llamar();
  const c3 = S.correos.at(-1);
  eq([r3.cuerpo.dia_resumen, r3.cuerpo.copiaCiVencidos, S.correos.length - antes, c3.subject], [true, 1, 1, 'Resumen cada 5 dias: requerimientos vencidos'], '4-ene: siguiente resumen');
  eq([c3.content.includes('2026EE001228'), c3.content.includes('vencido hace 4 días hábiles (7 días calendario)')], [true, true], '4-ene: el vencido sin respuesta vuelve a salir');
  eq(S.tablas.config[0].avisos_req_ultimo_resumen, '2027-01-04', '4-ene: el resumen se anota');
}

// 17. Sin el 72 (la columna avisos_req_ultimo_resumen no existe): no hay resumen; sale solo lo de 2 hábiles, sin el vencido,
//     y la respuesta y el evento dicen qué falta
AHORA = '2026-12-30T13:00:00Z';
reiniciar({ aDependencias: false, sinColumna72: true });
S.tablas.requerimientos = [rq('28', '2026-12-28'), rq('04', '2027-01-04')];
{
  const r = await llamar();
  eq([r.estado, S.correos.length, r.cuerpo.columna_72, r.cuerpo.dia_resumen, r.cuerpo.copiaCi, r.cuerpo.copiaCiVencidos], [200, 1, false, false, 1, 0], 'sin el 72: sale solo lo de 2 hábiles');
  eq([S.correos[0].content.includes('2026EE001204'), S.correos[0].content.includes('2026EE001228'), S.correos[0].subject],
    [true, false, 'Copia: requerimientos que vencen en 2 dias habiles'], 'sin el 72: el correo no trae el vencido');
  eq(avisos(), ['4|copia_ci'], 'sin el 72: solo la reserva de 2 hábiles');
  eq(r.cuerpo.errores.some(e => e.includes('72_avisos_resumen_cada_5_dias.sql')), true, 'sin el 72: el error dice qué falta');
  eq(S.tablas.eventos_sistema.at(-1).nivel, 'error', 'sin el 72: queda un evento de error para revisarlo');
  eq('avisos_req_ultimo_resumen' in S.tablas.config[0], false, 'sin el 72: no intenta escribir la columna que no existe');
  const p = await llamar({ cron: false, token: jwt('aal2') });
  eq([p.estado, p.cuerpo.columna_72, p.cuerpo.dia_resumen], [200, false, false], 'sin el 72: la vista previa también');
}
// 18. Sin el 69 ya no importa para los vencidos: desde el 72 no se reservan como 'copia_ci_vencido', así que salen en el resumen
reiniciar({ aDependencias: false, sin69: true });
S.tablas.requerimientos = [rq('28', '2026-12-28')];
{
  const r = await llamar();
  eq([r.estado, S.correos.length, S.tablas.req_avisos.length, r.cuerpo.copiaCiVencidos, r.cuerpo.errores], [200, 1, 0, 1, []], 'sin el 69: el resumen sale igual, sin reservas');
}
// 19. El 4-ene-2027 entra uno vencido el 29-dic (aunque sea de otro mes)
AHORA = '2027-01-04T13:00:00Z';
reiniciar({ aDependencias: false });
S.tablas.requerimientos = [rq('29', '2026-12-29'), rq('23', '2026-12-23')];
{
  const r = await llamar();
  eq([r.estado, S.correos.length, r.cuerpo.copiaCiVencidos], [200, 1, 1], '4-ene: un vencido');
  eq([S.correos[0].content.includes('2026EE001229'), S.correos[0].content.includes('2026EE001223'), S.correos[0].subject],
    [true, false, 'Resumen cada 5 dias: requerimientos vencidos'], '4-ene: el del 29-dic sí, el del 23-dic no');
  eq(S.correos[0].content.includes('vencido hace 3 días hábiles (6 días calendario)'), true, '4-ene: días del vencido del 29-dic');
}
// 20. Vista previa: cuenta los vencidos que irían en la copia
AHORA = '2026-12-30T13:00:00Z';
reiniciar({ aDependencias: false });
S.tablas.requerimientos = [rq('28', '2026-12-28'), rq('01', '2026-12-01'), rq('04', '2027-01-04')];
{
  const r = await llamar({ cron: false, token: jwt('aal2') });
  eq([r.estado, r.cuerpo.copia_ci_requerimientos, r.cuerpo.copia_ci_vencidos, S.correos.length, S.tablas.req_avisos.length], [200, 1, 2, 0, 0],
    'vista previa: muestra los vencidos de la copia sin enviar');
  eq([r.cuerpo.dia_resumen, r.cuerpo.proximo_resumen, r.cuerpo.ultimo_resumen, r.cuerpo.columna_72], [true, '2026-12-30', '', true], 'vista previa: hoy toca el resumen (nunca hubo uno)');
}
// 20b. Vista previa un día que NO toca el resumen: lo dice y da la fecha del próximo
reiniciar({ aDependencias: false, ultimoResumen: '2026-12-29' });
S.tablas.requerimientos = [rq('28', '2026-12-28')];
{
  const r = await llamar({ cron: false, token: jwt('aal2') });
  eq([r.cuerpo.dia_resumen, r.cuerpo.proximo_resumen, r.cuerpo.ultimo_resumen, r.cuerpo.copia_ci_vencidos], [false, '2027-01-04', '2026-12-29', 1],
    'vista previa: no toca hoy; el próximo el 4-ene (el 3-ene es domingo); cuenta lo que llevaría');
}
AHORA = '2026-11-04T12:05:00Z';

// 21. La Secretaría Privada no va en la copia a Control Interno (decisión de Erika del 29-dic-2026 noche): ni en el correo
//     ni en req_avisos; la vista previa tampoco la cuenta
AHORA = '2026-12-30T13:00:00Z';
reiniciar({ aDependencias: false });
S.tablas.dependencias.push({ id: 30, nombre: 'Oficina de la Secretaría Privada y Despacho del Alcalde', activo: true });
S.tablas.requerimientos = [rq('28', '2026-12-28'), rq('04', '2027-01-04'), rq('27', '2026-12-28', 30), rq('05', '2027-01-04', 30)];
{
  const p = await llamar({ cron: false, token: jwt('aal2') });
  eq([p.cuerpo.copia_ci_requerimientos, p.cuerpo.copia_ci_vencidos], [1, 1], 'Privada: la vista previa no la cuenta');
  const r = await llamar();
  eq([r.estado, S.correos.length, r.cuerpo.copiaCi, r.cuerpo.copiaCiVencidos], [200, 1, 1, 1], 'Privada: un correo con lo de las demás');
  eq([S.correos[0].content.includes('2026EE001228'), S.correos[0].content.includes('2026EE001204'),
    S.correos[0].content.includes('2026EE001227'), S.correos[0].content.includes('2026EE001205'), /Privada/.test(S.correos[0].content)],
    [true, true, false, false, false], 'Privada: sus requerimientos no salen en la copia');
  eq(S.tablas.req_avisos.map(a => a.requerimiento_id).filter(id => id.endsWith('1227') || id.endsWith('1205')), [], 'Privada: no se reservan');
}
AHORA = '2026-11-04T12:05:00Z';

// ---------------------------------------------------------------- «Ya respondidos» (Erika, 29-dic-2026 noche)
// 22. El 30-dic, sin nada por vencer ni vencido: la copia sale igual con los que ya tienen respuesta (en la app y en el
//     Excel), con su radicado de respuesta; la Privada no; lo respondido antes del último envío no; el último envío avanza
AHORA = '2026-12-30T13:00:00Z';
reiniciar({ aDependencias: false });
S.tablas.dependencias.push({ id: 30, nombre: 'Oficina de la Secretaría Privada y Despacho del Alcalde', activo: true });
S.tablas.config[0].avisos_req_ultimo = '2026-12-29T13:00:00.000000+00:00';
{
  const cerrado = (k, fecha, extra = {}) => ({ ...rq(k, fecha), estado: 'cerrado', orfeo_salida: '20269999000012' + k, fecha_cierre: '2026-12-22', ...extra });
  S.tablas.requerimientos = [cerrado('a1', '2026-12-10'), cerrado('a2', '2026-12-11'), cerrado('a3', '2026-12-12', { dependencia_id: 30 }),
    cerrado('a4', '2026-12-14', { fecha_cierre: '2026-12-02' })];
  const upd = (id, k, cuando) => ({ id, tabla: 'requerimientos', registro_id: rq(k).id, accion: 'UPDATE', created_at: cuando, payload: {}, cambios: { estado: { de: 'abierto', a: 'cerrado' } } });
  const del = (id, k, fecha, cuando) => ({ id, tabla: 'requerimientos', registro_id: rq(k).id, accion: 'DELETE', created_at: cuando, payload: { ...rq(k, fecha), vigencia: 2026, hist_key: '2026|ENT-' + k + '|R-' + k + '|Secretaría Inventada' }, cambios: {} });
  S.tablas.audit_log = [
    upd(1, 'a2', '2026-12-29T12:00:00.000000+00:00'), // antes del último envío: ya no
    upd(2, 'a1', '2026-12-29T15:00:00.000000+00:00'),
    upd(3, 'a3', '2026-12-29T15:01:00.000000+00:00'), // Privada: nunca
    upd(4, 'a4', '2026-12-29T15:02:00.000000+00:00'), // fecha de envío del 2-dic registrada hoy: sí
    del(5, 'x1', '2026-12-18', '2026-12-29T17:33:00.000000+00:00'), // retirado por el Excel, respondido
    del(6, 'x2', '2026-12-19', '2026-12-29T17:33:01.000000+00:00'), // retirado, sin respuesta en el histórico
    { ...upd(7, 'a1', '2026-12-29T15:00:00.000000+00:00'), tabla: 'otra_tabla' }
  ];
  S.tablas.historico_requerimientos = [
    { id: 1, vigencia: 2026, orfeo_entrada: 'ENT-x1', radicacion_ente: 'R-x1', organismo: 'Secretaría Inventada', orfeo_respuesta: '202688880000001201', fecha_respuesta: '2026-12-26', oportunidad: 'A tiempo' },
    { id: 2, vigencia: 2026, orfeo_entrada: 'ENT-x2', radicacion_ente: 'R-x2', organismo: 'Secretaría Inventada', orfeo_respuesta: null, fecha_respuesta: null, oportunidad: 'Sin respuesta (vencida)' }
  ];
  const p = await llamar({ cron: false, token: jwt('aal2') });
  eq([p.estado, p.cuerpo.copia_ci_respondidos, S.correos.length], [200, 3, 0], 'respondidos: la vista previa los cuenta sin enviar');
  eq(S.tablas.config[0].avisos_req_ultimo, '2026-12-29T13:00:00.000000+00:00', 'respondidos: la vista previa no mueve el último envío');
  const r = await llamar();
  eq([r.estado, S.correos.length, r.cuerpo.copiaCi, r.cuerpo.copiaCiVencidos, r.cuerpo.copiaCiRespondidos, r.cuerpo.errores], [200, 1, 0, 0, 3, []],
    'respondidos: sale la copia solo con los respondidos');
  const c = S.correos[0];
  eq([c.to, c.subject], ['enlace.ci@cali.gov.co', 'Resumen cada 5 dias: requerimientos respondidos'], 'respondidos: al enlace, asunto sin tildes');
  eq(c.content.includes('Secretaría Inventada · Ya respondidos (3)'), true, 'respondidos: agrupados por dependencia');
  eq(c.content.includes('radicado 2026EE0012a1, ORFEO 2026999900000012a1: Asunto inventado a1 (fecha límite 10 dic 2026; respondido el 22 dic 2026 con radicado de respuesta 20269999000012a1)'), true,
    'respondidos: cerrado en la app con su radicado de respuesta');
  eq(c.content.includes('Asunto inventado x1 (fecha límite 18 dic 2026; respondido el 26 dic 2026 con radicado de respuesta 202688880000001201)'), true,
    'respondidos: retirado por el Excel con el radicado de respuesta del histórico');
  eq(c.content.includes('Asunto inventado a4 (fecha límite 14 dic 2026; respondido el 2 dic 2026'), true, 'respondidos: fecha de envío anterior registrada hoy');
  eq(['2026EE0012a2', '2026EE0012a3', '2026EE0012x2'].map(x => c.content.includes(x)), [false, false, false], 'respondidos: ni el de antes del último envío, ni la Privada, ni el sin respuesta');
  eq(S.tablas.req_avisos.length, 0, 'respondidos: no se reserva nada en req_avisos (sin tabla nueva)');
  // Hasta la hora de la lectura MENOS 5 minutos (validación del PR #285; reglas.js, marcaLectura)
  eq(S.tablas.config[0].avisos_req_ultimo, '2026-12-30T12:55:00.000Z', 'respondidos: el último envío avanza a la hora de la lectura menos 5 minutos');
  eq(S.tablas.notificaciones.map(x => [x.plantilla, x.n_items]), [['Resumen cada 5 días a Control Interno: vencidos y ya respondidos', 3]], 'respondidos: notificación');
  eq(S.tablas.eventos_sistema.at(-1).detalle.copiaCiRespondidos, 3, 'respondidos: el evento los cuenta');
  // Al día siguiente no se repiten
  AHORA = '2026-12-31T13:00:00Z';
  const r2 = await llamar();
  eq([r2.estado, S.correos.length, r2.cuerpo.copiaCiRespondidos], [200, 1, 0], 'respondidos: el 31-dic no se repiten');
}
// 23. Si el correo con respondidos falla, el último envío NO avanza (salen al día siguiente)
AHORA = '2026-12-30T13:00:00Z';
reiniciar({ aDependencias: false });
S.tablas.config[0].avisos_req_ultimo = '2026-12-29T13:00:00.000000+00:00';
S.tablas.requerimientos = [{ ...rq('b1', '2026-12-10'), estado: 'cerrado', orfeo_salida: '2026999900001201', fecha_cierre: '2026-12-22' }];
S.tablas.audit_log = [{ id: 1, tabla: 'requerimientos', registro_id: rq('b1').id, accion: 'UPDATE', created_at: '2026-12-29T15:00:00+00:00', payload: {}, cambios: { estado: { de: 'abierto', a: 'cerrado' } } }];
S.fallaCorreo = () => true;
{
  const r = await llamar();
  eq([r.estado, S.correos.length, r.cuerpo.copiaCiRespondidos, r.cuerpo.errores.length], [200, 0, 0, 1], 'correo falla: no sale');
  eq(S.tablas.config[0].avisos_req_ultimo, '2026-12-29T13:00:00.000000+00:00', 'correo falla: el último envío no avanza');
  S.fallaCorreo = null;
  const r2 = await llamar();
  eq([r2.cuerpo.copiaCiRespondidos, S.correos.length], [1, 1], 'correo falla: sale en el siguiente intento');
}
// 24. Si la auditoría no se puede leer: los vencidos salen como siempre, el error queda anotado y el último envío no avanza
reiniciar({ aDependencias: false });
S.tablas.config[0].avisos_req_ultimo = '2026-12-29T13:00:00.000000+00:00';
S.tablas.requerimientos = [rq('28', '2026-12-28')];
S.fallaTabla = 'audit_log';
{
  const r = await llamar();
  eq([r.estado, S.correos.length, r.cuerpo.copiaCiVencidos, r.cuerpo.copiaCiRespondidos], [200, 1, 1, 0], 'sin auditoría: los vencidos salen');
  eq([S.correos[0].subject, r.cuerpo.errores.some(e => e.includes('ya respondidos'))], ['Resumen cada 5 dias: requerimientos vencidos', true], 'sin auditoría: el resumen con los vencidos y el error anotado');
  eq(S.tablas.config[0].avisos_req_ultimo, '2026-12-29T13:00:00.000000+00:00', 'sin auditoría: el último envío no avanza');
}
// 25. Sin respondidos, el correo a CI del 30-dic es el mismo de antes (caso 16 repetido con auditoría vacía)
reiniciar({ aDependencias: false });
S.tablas.requerimientos = [rq('28', '2026-12-28'), rq('04', '2027-01-04')];
{
  const r = await llamar();
  eq([r.cuerpo.copiaCiRespondidos, S.correos[0].subject, S.correos[0].content.includes('Ya respondidos'),
    S.correos[0].content.includes('Desde el resumen anterior no se registraron respuestas')], [0, 'Resumen cada 5 dias: requerimientos por vencer y vencidos', false, true],
    'sin respondidos: el resumen lo dice');
}
// ---------------------------------------------------------------- Validación del PR #285 (validador, 29-dic-2026)
const cierreAud = (id, k, cuando) => ({ id, tabla: 'requerimientos', registro_id: rq(k).id, accion: 'UPDATE', created_at: cuando, payload: {},
  cambios: { estado: { de: 'abierto', a: 'cerrado' } } });
const cerradoReq = (k, fecha) => ({ ...rq(k, fecha), estado: 'cerrado', orfeo_salida: '20269999000012' + k, fecha_cierre: '2026-12-22' });
// 26. V-1: el histórico con más de 1000 respondidos en la vigencia: Supabase devuelve como máximo 1000 filas por consulta
//     («Max rows»); el respondido que está después de la fila 1000 también debe salir (lectura por páginas)
AHORA = '2026-12-30T13:00:00Z';
reiniciar({ aDependencias: false });
S.tablas.config[0].avisos_req_ultimo = '2026-12-29T13:00:00.000000+00:00';
S.tablas.requerimientos = [];
S.tablas.audit_log = [{ id: 1, tabla: 'requerimientos', registro_id: rq('y1').id, accion: 'DELETE', created_at: '2026-12-29T17:33:00+00:00',
  payload: { ...rq('y1', '2026-12-18'), vigencia: 2026, hist_key: '2026|ENT-y1|R-y1|Secretaría Inventada' }, cambios: {} }];
S.tablas.historico_requerimientos = Array.from({ length: 1500 }, (_, i) => ({ id: i + 1, vigencia: 2026, orfeo_entrada: 'OTRO-' + i, radicacion_ente: 'R', organismo: 'Secretaría Inventada',
  orfeo_respuesta: '2026000000' + i, fecha_respuesta: '2026-12-01', oportunidad: 'A tiempo' }));
S.tablas.historico_requerimientos.push({ id: 1501, vigencia: 2026, orfeo_entrada: 'ENT-y1', radicacion_ente: 'R-y1', organismo: 'Secretaría Inventada',
  orfeo_respuesta: '202677770000001501', fecha_respuesta: '2026-12-26', oportunidad: 'Tardía' });
{
  const r = await llamar();
  eq([r.cuerpo.copiaCiRespondidos, S.correos.length && S.correos[0].content.includes('con radicado de respuesta 202677770000001501')], [1, true],
    'V-1: el respondido del Excel que está después de la fila 1000 del histórico también sale');
}
// 27. V-2: una respuesta cuya transacción terminó DESPUÉS de la lectura, con created_at anterior a la hora de la lectura (la
//     hora de la fila es la del disparador, no la del commit): no se pierde, sale en la ejecución siguiente
reiniciar({ aDependencias: false });
S.tablas.config[0].avisos_req_ultimo = '2026-12-29T13:00:00.000000+00:00';
S.tablas.requerimientos = [cerradoReq('z1', '2026-12-10')];
{
  const r1 = await llamar(); // 30-dic 13:00: la fila aún no se ve (transacción en curso)
  eq([r1.cuerpo.copiaCiRespondidos, S.correos.length], [0, 0], 'V-2: en la primera ejecución no se ve');
  S.tablas.audit_log.push(cierreAud(1, 'z1', '2026-12-30T12:59:58.000000+00:00')); // terminó a las 13:00:03
  AHORA = '2026-12-31T13:00:00Z';
  const r2 = await llamar();
  eq([r2.cuerpo.copiaCiRespondidos, S.correos.length], [1, 1], 'V-2: sale en la ejecución siguiente');
}
// 28. V-3: más de 1000 cambios en la auditoría desde el último envío y un cierre con id MAYOR pero created_at MENOR que los
//     demás (created_at se toma antes del candado de la cadena): no se pierde (se lee en orden de created_at)
AHORA = '2026-12-30T13:00:00Z';
reiniciar({ aDependencias: false });
S.tablas.config[0].avisos_req_ultimo = '2026-12-29T13:00:00.000000+00:00';
S.tablas.requerimientos = [cerradoReq('w1', '2026-12-10')];
S.tablas.audit_log = Array.from({ length: 1000 }, (_, i) => ({ id: i + 1, tabla: 'requerimientos', registro_id: 'otro-' + i, accion: 'UPDATE',
  created_at: new DateReal(DateReal.UTC(2026, 11, 29, 16, 0, 0) + i * 1000).toISOString(), payload: {}, cambios: { asunto: { de: 'a', a: 'b' } } }));
S.tablas.audit_log.push(cierreAud(1001, 'w1', '2026-12-29T15:00:00.000000+00:00'));
{
  const r = await llamar();
  AHORA = '2026-12-31T13:00:00Z';
  const r2 = await llamar();
  eq(r.cuerpo.copiaCiRespondidos + r2.cuerpo.copiaCiRespondidos, 1, 'V-3: el cierre con id mayor y created_at menor sale una vez');
}
// 29. V-4: el último envío nunca va hacia atrás (un último envío sin margen, de la versión anterior, 2 minutos antes)
AHORA = '2026-12-30T13:00:00Z';
reiniciar({ aDependencias: false });
S.tablas.config[0].avisos_req_ultimo = '2026-12-30T12:58:00.000Z';
S.tablas.requerimientos = [cerradoReq('v1', '2026-12-10')];
S.tablas.audit_log = [cierreAud(1, 'v1', '2026-12-30T12:57:00.000000+00:00')]; // ya lo cubría el envío de las 12:58
{
  await llamar();
  eq(S.tablas.config[0].avisos_req_ultimo, '2026-12-30T12:58:00.000Z', 'V-4: el último envío no retrocede');
  AHORA = '2026-12-31T13:00:00Z';
  const r2 = await llamar();
  eq(r2.cuerpo.copiaCiRespondidos, 0, 'V-4: lo anterior al último envío no se repite');
}
AHORA = '2026-11-04T12:05:00Z';

// ---------------------------------------------------------------- Script 72: resumen cada 5 días (Erika, 30-dic-2026)
// 30. Día que NO es de resumen (el anterior fue hace 2 días) y hay uno que vence en 2 hábiles: sale SOLO ese, con el correo
//     de siempre; los vencidos no van; ni el resumen ni el último envío avanzan; la auditoría ni se lee
AHORA = '2026-12-30T13:00:00Z';
reiniciar({ aDependencias: false, ultimoResumen: '2026-12-28' });
S.tablas.config[0].avisos_req_ultimo = '2026-12-28T12:55:00.000Z';
S.tablas.requerimientos = [cerradoReq('c1', '2026-12-10'), rq('28', '2026-12-28'), rq('04', '2027-01-04')];
S.tablas.audit_log = [cierreAud(1, 'c1', '2026-12-29T15:00:00.000000+00:00')];
S.fallaTabla = 'audit_log'; // si la leyera, fallaría
{
  const r = await llamar();
  eq([r.estado, S.correos.length, r.cuerpo.dia_resumen, r.cuerpo.copiaCi, r.cuerpo.copiaCiVencidos, r.cuerpo.copiaCiRespondidos, r.cuerpo.errores],
    [200, 1, false, 1, 0, 0, []], 'no es día de resumen: solo lo de 2 hábiles');
  eq([S.correos[0].subject, S.correos[0].content.includes('2026EE001228'), S.correos[0].content.includes('2026EE0012c1')],
    ['Copia: requerimientos que vencen en 2 dias habiles', false, false], 'no es día de resumen: el correo de 2 hábiles, sin vencidos ni respondidos');
  eq([S.tablas.config[0].avisos_req_ultimo_resumen, S.tablas.config[0].avisos_req_ultimo, r.cuerpo.proximo_resumen], ['2026-12-28', '2026-12-28T12:55:00.000Z', '2027-01-04'],
    'no es día de resumen: no avanza nada; el próximo el 4-ene (2-ene es sábado)');
  eq(S.tablas.notificaciones.map(x => x.plantilla), ['Copia a Control Interno: vencen en 2 días hábiles'], 'no es día de resumen: notificación de 2 hábiles');
}
S.fallaTabla = null;
// 31. El 5.º día cae en festivo (1-ene-2027): ese día no corre; el 31-dic no toca (4 días); sale el 4-ene (siguiente hábil)
reiniciar({ aDependencias: false, ultimoResumen: '2026-12-27' });
S.tablas.requerimientos = [rq('29', '2026-12-29')];
{
  AHORA = '2026-12-31T13:00:00Z';
  const r1 = await llamar();
  eq([r1.cuerpo.dia_resumen, S.correos.length], [false, 0], '31-dic: faltan días, no sale');
  AHORA = '2027-01-01T13:00:00Z';
  const r2 = await llamar();
  eq([S.correos.length, /no es día hábil/.test(r2.cuerpo.nota)], [0, true], '1-ene (festivo): no corre');
  AHORA = '2027-01-04T13:00:00Z';
  const r3 = await llamar();
  eq([r3.cuerpo.dia_resumen, S.correos.length, S.correos[0].subject, S.tablas.config[0].avisos_req_ultimo_resumen],
    [true, 1, 'Resumen cada 5 dias: requerimientos vencidos', '2027-01-04'], '4-ene: sale el resumen (siguiente día hábil)');
}
// 32. Los respondidos no se repiten de un resumen al otro; los vencidos sí, mientras sigan abiertos
AHORA = '2026-12-30T13:00:00Z';
reiniciar({ aDependencias: false });
S.tablas.config[0].avisos_req_ultimo = '2026-12-29T13:00:00.000000+00:00';
// (el cerrado va primero: el simulador toma las columnas de la primera fila)
S.tablas.requerimientos = [cerradoReq('r1', '2026-12-10'), { ...rq('29', '2026-12-29'), orfeo_salida: null, fecha_cierre: null }];
S.tablas.audit_log = [cierreAud(1, 'r1', '2026-12-29T15:00:00.000000+00:00')];
{
  const r1 = await llamar();
  eq([r1.cuerpo.copiaCiVencidos, r1.cuerpo.copiaCiRespondidos, S.tablas.config[0].avisos_req_ultimo_resumen], [1, 1, '2026-12-30'], '30-dic: resumen con 1 vencido y 1 respondido');
  // Un vencido del 15-dic (salió el 30-dic) se responde el 31-dic: sale en el resumen del 4-ene aunque ya esté fuera de la
  // ventana de enero (inicioRespondidos)
  S.tablas.requerimientos.push(cerradoReq('r2', '2026-12-15'));
  S.tablas.audit_log.push(cierreAud(2, 'r2', '2026-12-31T15:00:00.000000+00:00'));
  AHORA = '2027-01-04T13:00:00Z';
  const r2 = await llamar();
  const c = S.correos.at(-1);
  eq([S.correos.length, r2.cuerpo.copiaCiVencidos, r2.cuerpo.copiaCiRespondidos], [2, 1, 1], '4-ene: el vencido otra vez y solo el respondido nuevo');
  eq([c.content.includes('2026EE001229'), c.content.includes('2026EE0012r2'), c.content.includes('2026EE0012r1')], [true, true, false],
    '4-ene: el respondido del resumen anterior NO se repite');
}
// 33. Lo de 2 hábiles nunca se repite aunque coincida con dos resúmenes: queda reservado como copia_ci
AHORA = '2026-12-30T13:00:00Z';
reiniciar({ aDependencias: false });
S.tablas.requerimientos = [rq('04', '2027-01-04'), rq('28', '2026-12-28')];
{
  await llamar();
  S.tablas.config[0].avisos_req_ultimo_resumen = '2026-12-20'; // fuerza otro resumen
  const r2 = await llamar();
  eq([r2.cuerpo.copiaCi, r2.cuerpo.copiaCiVencidos, avisos()], [0, 1, ['4|copia_ci']], 'segundo resumen el mismo día: el de 2 hábiles no se repite');
}
// 34. Día de resumen sin nada que contar (ni vencidos ni respondidos) y sin nada a 2 hábiles: no sale nada y el resumen se
//     intenta el siguiente día hábil (no cuenta como enviado)
reiniciar({ aDependencias: false });
S.tablas.requerimientos = [];
{
  const r = await llamar();
  eq([S.correos.length, r.cuerpo.dia_resumen, r.cuerpo.resumen_enviado, S.tablas.config[0].avisos_req_ultimo_resumen], [0, true, false, null], 'resumen vacío: no sale ni se anota');
}
// 34b. Día de resumen sin vencidos ni respondidos pero con uno que vence en 2 hábiles: sale la copia de siempre y el resumen
//      NO cuenta como enviado (se intenta el siguiente día hábil)
AHORA = '2026-12-30T13:00:00Z';
reiniciar({ aDependencias: false });
S.tablas.requerimientos = [rq('04', '2027-01-04')];
{
  const r = await llamar();
  eq([S.correos.length, S.correos[0].subject, r.cuerpo.dia_resumen, r.cuerpo.resumen_enviado, S.tablas.config[0].avisos_req_ultimo_resumen],
    [1, 'Copia: requerimientos que vencen en 2 dias habiles', true, false, null], 'día de resumen solo con 2 hábiles: sale la copia, el resumen no se anota');
  eq(S.tablas.notificaciones.map(x => x.plantilla), ['Copia a Control Interno: vencen en 2 días hábiles'], 'día de resumen solo con 2 hábiles: notificación de 2 hábiles');
}
AHORA = '2026-11-04T12:05:00Z';

// 35. ASUNTOS SOLO ASCII: todos los asuntos enviados en todos los casos (incidente del 30-dic-2026 con denomailer 1.6.0)
eq(ASUNTOS.length > 20, true, 'se recogieron los asuntos');
for (const a of ASUNTOS) eq(/^[\x20-\x7E]+$/.test(a) && a.length <= 75, true, 'asunto no ASCII o largo: ' + a);

console.log(`OK: ${n} verificaciones de la función avisos-requerimientos ejecutada (simulada)`);
