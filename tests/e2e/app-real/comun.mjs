/* Pruebas de la APP REAL con navegador automático (docs/backend/PRUEBAS_APP_REAL.md): reglas puras, sin red ni
   navegador, para que tests/e2e-app-real.test.mjs las pruebe en `npm test`.
   - Guardas: el robot SOLO corre contra control-entes-prueba (znyodmfsuqegjhaknggt) y una 3.0 servida en 127.0.0.1.
     Con CE_E2E_DESTINO=local (docs/backend/E2E_SUPABASE_LOCAL.md), SOLO contra una Supabase de este mismo equipo.
   - Cuentas FICTICIAS (@ficticio.test) y nombres de los secretos de GitHub que esperan.
   - Código de la app autenticadora (TOTP, RFC 6238) para la cuenta del Super administrador (aal2).
   - Archivos ficticios: PDF mínimo válido y Excel de control de la vigencia de prueba.
   - Lectura de textos de la pantalla (fecha máxima de la prórroga). */
import crypto from 'node:crypto';
import path from 'node:path';

/** Proyecto de producción (configuracion.json; frontend/guarda-construccion.ts). El robot NUNCA lo usa. */
export const REF_PRODUCCION = 'xnerfqmjgunqddpwpoep';
/** control-entes-prueba (frontend/guarda-construccion.ts; scripts/ensayo-conexion-local.mjs). */
export const REF_PRUEBA = 'znyodmfsuqegjhaknggt';
export const SUPABASE_PRUEBA = `https://${REF_PRUEBA}.supabase.co`;
/** Clave con que supabase-js guarda la sesión en el navegador (sb-<primera parte del servidor>-auth-token). */
export const claveSesion = url => `sb-${new URL(url).hostname.split('.')[0]}-auth-token`;
export const CLAVE_SESION = claveSesion(SUPABASE_PRUEBA);

/** Vigencia ficticia del Excel de control: un año pasado que no se usa en la base de prueba (por verificar). */
export const VIGENCIA_E2E = 2019;
/** Dependencia de las cuentas de la dependencia. Debe ser un organismo OFICIAL (el Directorio solo muestra organismos
 *  reconocidos de nivel Secretaría, Departamento, UAE o Despacho: frontend/src/dominio/directorio.ts:5 y :128-134). */
export const DEPENDENCIA_E2E = 'Secretaría de Turismo';

export class FallaGuarda extends Error {}

/**
 * Cuentas ficticias que usa el robot. Las crea el coordinador en control-entes-prueba (tests/e2e/app-real/sql/
 * preparar_cuentas_e2e.sql). La contraseña de cada una va en un SECRETO de GitHub (nunca en el repositorio).
 */
export const CUENTAS = [
  { clave: 'admin', correo: 'e2e.admin@ficticio.test', rol: 'admin', dependencia: false, secreto: 'CE_E2E_CLAVE_ADMIN', totp: 'CE_E2E_TOTP_ADMIN' },
  { clave: 'alcalde', correo: 'e2e.alcalde@ficticio.test', rol: 'alcalde', dependencia: false, secreto: 'CE_E2E_CLAVE_ALCALDE' },
  { clave: 'ci', correo: 'e2e.ci@ficticio.test', rol: 'control_interno', dependencia: false, secreto: 'CE_E2E_CLAVE_CI' },
  { clave: 'secretario', correo: 'e2e.secretario@ficticio.test', rol: 'secretario', dependencia: true, secreto: 'CE_E2E_CLAVE_SECRETARIO' },
  { clave: 'enlace', correo: 'e2e.enlace@ficticio.test', rol: 'enlace', dependencia: true, secreto: 'CE_E2E_CLAVE_ENLACE' },
  // Cuenta que el Super administrador desactiva y vuelve a activar (caso 6). Rol enlace de la misma dependencia, para que
  // aparezca en «Otras cuentas» (frontend/src/dominio/cuentas.ts:99-103).
  { clave: 'objetivo', correo: 'e2e.objetivo@ficticio.test', rol: 'enlace', dependencia: true, secreto: 'CE_E2E_CLAVE_OBJETIVO' }
];

/** Nombres de los secretos y variables que el robot exige; lista de los que faltan. */
export function faltantes(env) {
  const f = [];
  if (!env.CE_PRUEBA_CLAVE_PUBLICABLE) f.push('variable CE_PRUEBA_CLAVE_PUBLICABLE');
  for (const c of CUENTAS) {
    if (!env[c.secreto]) f.push('secreto ' + c.secreto);
    if (c.totp && !env[c.totp]) f.push('secreto ' + c.totp);
  }
  return f;
}

/** ¿El texto nombra un servidor real? (proyectos de Supabase o Render; también escrito con %). */
const SERVIDOR_REAL = new RegExp(`${REF_PRODUCCION}|${REF_PRUEBA}|supabase\\.(co|com|in|net|red)|onrender\\.com`, 'i');
export function nombraServidorReal(valor) {
  const t = String(valor || '');
  let d = t;
  try {
    d = decodeURIComponent(t);
  } catch {
    /* no estaba codificado */
  }
  return SERVIDOR_REAL.test(t) || SERVIDOR_REAL.test(d);
}

/**
 * ¿Contra qué base corre? Sin CE_E2E_DESTINO (o «prueba»): control-entes-prueba, como siempre. «local»: una Supabase
 * encendida en este mismo equipo. Hay que escribirlo; nunca se deduce de la dirección.
 */
export function esDestinoLocal(env) {
  const d = (env.CE_E2E_DESTINO || 'prueba').trim();
  if (!['prueba', 'local'].includes(d)) throw new FallaGuarda(`CE_E2E_DESTINO debe ser «prueba» o «local»; llegó «${d}».`);
  return d === 'local';
}
/** Nombre de la base para los mensajes y el resumen. */
export const nombreBase = cfg => (cfg.destino === 'local' ? 'Supabase local (dentro del runner)' : 'control-entes-prueba');

/**
 * Revisa la configuración antes de abrir el navegador: base de PRUEBA, clave publicable, app local. Cualquier rastro de
 * producción detiene todo. Devuelve la configuración limpia. Con CE_E2E_BACKEND_URL (modo «con backend») agrega
 * `backend`: solo uno que corra en el mismo equipo (backend-local.mjs), nunca Render. Con CE_E2E_DESTINO=local agrega
 * `destino: 'local'`: la base debe estar en 127.0.0.1 y nada puede nombrar un proyecto real ni Render.
 */
export function revisarConfiguracion(env) {
  const local = esDestinoLocal(env);
  const url = (env.CE_PRUEBA_URL || SUPABASE_PRUEBA).trim().replace(/\/+$/, '');
  const clave = (env.CE_PRUEBA_CLAVE_PUBLICABLE || '').trim();
  const app = (env.CE_E2E_APP_URL || 'http://127.0.0.1:5190/').trim();
  const backend = (env.CE_E2E_BACKEND_URL || '').trim();
  const todo = [url, clave, app, backend, env.CE_E2E_DEPENDENCIA || ''].join(' ');
  if (todo.includes(REF_PRODUCCION)) throw new FallaGuarda('DETENIDO: la configuración trae la dirección de PRODUCCIÓN.');
  if (local) {
    if (nombraServidorReal(todo)) throw new FallaGuarda('DETENIDO: con el destino «local», la configuración nombra un servidor real.');
    if (!/^http:\/\/127\.0\.0\.1:\d{2,5}$/.test(url))
      throw new FallaGuarda(`DETENIDO: con el destino «local», la base debe estar en este equipo (http://127.0.0.1:<puerto>); llegó «${url}».`);
  } else if (url !== SUPABASE_PRUEBA) throw new FallaGuarda(`DETENIDO: la base debe ser control-entes-prueba (${SUPABASE_PRUEBA}); llegó «${url}».`);
  if (!/^sb_publishable_[A-Za-z0-9_-]{10,}$/.test(clave))
    throw new FallaGuarda('Falta la clave PUBLICABLE de control-entes-prueba (sb_publishable_…); nunca la secreta.');
  if (!/^http:\/\/127\.0\.0\.1:\d{2,5}\/$/.test(app))
    throw new FallaGuarda(`La app debe servirse en el mismo equipo (http://127.0.0.1:<puerto>/); llegó «${app}».`);
  if (backend && !/^http:\/\/127\.0\.0\.1:\d{2,5}$/.test(backend))
    throw new FallaGuarda(`El backend del robot debe correr en el mismo equipo (http://127.0.0.1:<puerto>); llegó «${backend}».`);
  return { url, clave, app, dependencia: (env.CE_E2E_DEPENDENCIA || DEPENDENCIA_E2E).trim(), ...(backend ? { backend } : {}), ...(local ? { destino: 'local' } : {}) };
}

/**
 * ¿La ruta `salida` queda FUERA de la carpeta `raiz`? (inscribir-totp.mjs: el secreto TOTP nunca se escribe dentro del
 * repositorio). `path.relative` da «../x» si está fuera; «..x» es un archivo DENTRO cuyo nombre empieza por dos puntos
 * (antes se aceptaba por error), y una ruta absoluta (otra unidad de Windows) está fuera.
 */
export function fueraDeLaCarpeta(raiz, salida, p = path) {
  const rel = p.relative(p.resolve(raiz), p.resolve(salida));
  return rel === '..' || rel.startsWith('..' + p.sep) || p.isAbsolute(rel);
}

// ---------------------------------------------------------------------------------------------------------------------
// TOTP (RFC 6238, SHA-1, 30 s, 6 dígitos): el mismo que genera la app autenticadora y verifica Supabase Auth.
// ---------------------------------------------------------------------------------------------------------------------
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function base32aBytes(texto) {
  const limpio = String(texto).toUpperCase().replace(/[\s=-]/g, '');
  if (!limpio || /[^A-Z2-7]/.test(limpio)) throw new Error('El secreto TOTP no es base32 válido.');
  let bits = 0;
  let valor = 0;
  const salida = [];
  for (const ch of limpio) {
    valor = (valor << 5) | B32.indexOf(ch);
    bits += 5;
    if (bits >= 8) {
      salida.push((valor >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(salida);
}
/** Código HOTP/TOTP con la llave en bytes (para el vector del RFC) o en base32. */
export function codigoTotp(secreto, ahoraMs = Date.now(), { digitos = 6, paso = 30 } = {}) {
  const llave = Buffer.isBuffer(secreto) ? secreto : base32aBytes(secreto);
  const contador = Math.floor(ahoraMs / 1000 / paso);
  const msg = Buffer.alloc(8);
  msg.writeUInt32BE(Math.floor(contador / 2 ** 32), 0);
  msg.writeUInt32BE(contador >>> 0, 4);
  const h = crypto.createHmac('sha1', llave).update(msg).digest();
  const o = h[h.length - 1] & 0x0f;
  const n = ((h[o] & 0x7f) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(n % 10 ** digitos).padStart(digitos, '0');
}
/** Segundos que le quedan al código actual (si quedan pocos, conviene esperar al siguiente). */
export const segundosRestantes = (ahoraMs = Date.now(), paso = 30) => paso - (Math.floor(ahoraMs / 1000) % paso);

// ---------------------------------------------------------------------------------------------------------------------
// Fechas y marcas
// ---------------------------------------------------------------------------------------------------------------------
/** Fecha de hoy en Colombia (UTC-5, sin horario de verano), AAAA-MM-DD. */
export const hoyColombia = (ahoraMs = Date.now()) => new Date(ahoraMs - 5 * 3600_000).toISOString().slice(0, 10);
/** Suma días de calendario a una fecha AAAA-MM-DD. */
export function sumarDias(iso, n) {
  const d = new Date(iso + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
/** Marca de la corrida: va en todo lo que crea el robot para encontrarlo y limpiarlo («E2E» + fecha + corrida). */
export function marcaCorrida(ahoraMs = Date.now(), corrida = '') {
  const t = new Date(ahoraMs - 5 * 3600_000).toISOString();
  return `E2E ${t.slice(0, 10)} ${t.slice(11, 16).replace(':', 'h')}${corrida ? ' #' + String(corrida).replace(/\D/g, '').slice(-8) : ''}`;
}
/** Dígitos al azar (radicados ORFEO, celulares) con un generador que no se repite entre corridas. */
export const digitos = n => Array.from(crypto.randomBytes(n), b => String(b % 10)).join('');
/** Radicado de entrada válido para requerimientos (^[0-9]{4}[A-Z]{2}[0-9]{4,10}$, 01_schema.sql). */
export const radicadoE2E = (anio, sufijo = digitos(8)) => `${anio}EE${sufijo}`;
/** Celular colombiano válido (10 dígitos que inician en 3; frontend/src/dominio/directorio.ts:231-232). */
export const celularE2E = (resto = digitos(9)) => '3' + resto;
/** Formato que devuelve ocultar_celular (supabase/41): asteriscos y los últimos 4 dígitos. */
export const esCelularOculto = (s, ultimos4) => /^\*+\d{4}$/.test(String(s || '')) && String(s).endsWith(ultimos4);

/**
 * Caso 6: ¿quedó anotado en cuentas_eventos lo que hizo gestion-cuentas? `eventos` son las filas nuevas de la cuenta, en
 * orden. «activar» y «desactivar» se guardan con su nombre; solo preparar, activar_invitar y clave_temporal se guardan con
 * otro y el real en detalle.operacion (ACCION_REGISTRO, supabase/functions/gestion-cuentas/reglas.js): aquí no debe haber.
 * Devuelve el problema o ''.
 */
export function problemaEventosCuenta(eventos, actor) {
  const vistos = eventos.map(e => e.accion + (e.detalle?.operacion ? ` (${e.detalle.operacion})` : '')).join(', ');
  if (vistos !== 'desactivar, activar') return `El registro de cuentas debía traer «desactivar, activar» y trae «${vistos || 'nada'}».`;
  if (eventos.some(e => e.actor !== actor)) return 'El registro de cuentas no dice quién lo hizo.';
  if (eventos[0].detalle?.incompleta) return 'La desactivación quedó anotada como incompleta.';
  return '';
}

/** Lee «hasta DD/MM/AAAA» del requisito de la prórroga (frontend/src/dominio/planes-norma.ts:175-178) → AAAA-MM-DD. */
export function fechaMaximaProrroga(texto) {
  const m = /hasta (\d{2})\/(\d{2})\/(\d{4})/.exec(String(texto || ''));
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
}

// ---------------------------------------------------------------------------------------------------------------------
// Archivos ficticios
// ---------------------------------------------------------------------------------------------------------------------
/** PDF mínimo y válido (cabecera %PDF-, tabla xref con desplazamientos exactos) con un texto de prueba. */
export function pdfFicticio(texto = 'E2E prueba ficticia') {
  const seguro = String(texto).replace(/[()\\]/g, ' ').slice(0, 120);
  const flujo = `BT /F1 12 Tf 50 750 Td (${seguro}) Tj ET`;
  const objetos = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
    `<< /Length ${Buffer.byteLength(flujo, 'latin1')} >>\nstream\n${flujo}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'
  ];
  let cuerpo = '%PDF-1.4\n';
  const desplaz = [];
  objetos.forEach((o, i) => {
    desplaz.push(Buffer.byteLength(cuerpo, 'latin1'));
    cuerpo += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = Buffer.byteLength(cuerpo, 'latin1');
  cuerpo += `xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n`;
  for (const d of desplaz) cuerpo += String(d).padStart(10, '0') + ' 00000 n \n';
  cuerpo += `trailer\n<< /Size ${objetos.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(cuerpo, 'latin1');
}
export const sha256 = buf => crypto.createHash('sha256').update(buf).digest('hex');

/** Filas del Excel de control ficticio: mismas columnas que frontend/src/app/ExcelControl.test.tsx:30-80 (formato nuevo). */
export function filasExcelControl({ vigencia = VIGENCIA_E2E, organismo = DEPENDENCIA_E2E, marca = 'E2E' } = {}) {
  const D = (m, d) => new Date(Date.UTC(vigencia, m - 1, d, 12));
  const cabecera = ['No. Orden', 'Radicado ente', 'Ente externo', 'Radicación en ORFEO', 'Fecha radicación', 'Clase',
    'Organismo', 'Asunto', 'Días hábiles', 'Fecha máxima', 'ORFEO respuesta', 'Fecha de respuesta', 'Estado', 'Observaciones'];
  const ente = 'Contraloría General de Santiago de Cali';
  return [
    [],
    cabecera,
    [1, 'E2E-1', ente, Number(`${vigencia}4100000001`), D(2, 4), 'Requerimiento', organismo, `${marca} · radicado ficticio uno`,
      10, D(2, 18), Number(`${vigencia}4100000501`), D(2, 11), 'Cerrado', 'Dato ficticio de la prueba automática'],
    [2, 'E2E-2', ente, Number(`${vigencia}4100000002`), D(3, 3), 'Requerimiento', organismo, `${marca} · radicado ficticio dos`,
      10, D(3, 17), Number(`${vigencia}4100000502`), D(3, 10), 'Cerrado', 'Dato ficticio de la prueba automática']
  ];
}
/** Excel de control (.xlsx) con la hoja CONTROL; XLSX es SheetJS (el de vendor/npm, el mismo que usa la app). */
export function excelControl(XLSX, opciones = {}) {
  const libro = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(libro, XLSX.utils.aoa_to_sheet(filasExcelControl(opciones), { cellDates: true }), 'CONTROL');
  return Buffer.from(XLSX.write(libro, { type: 'buffer', bookType: 'xlsx' }));
}
export const nombreExcelControl = (vigencia = VIGENCIA_E2E) => `E2E Control Vigencia ${vigencia}.xlsx`;
