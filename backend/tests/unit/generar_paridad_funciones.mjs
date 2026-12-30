// B-37: genera tests/unit/paridad_funciones.json con lo que ENVÍA y lo que MUESTRA la 3.0 real cuando llama a las Edge
// Functions (frontend/src/datos/supabase/index.ts: funcion(), sistema.probarResumen/vistaPreviaAvisos/crearRespaldo y
// cuentas.gestionar/claveTemporal), para que tests/unit/test_funciones_supabase.py compruebe que el backend manda la
// MISMA petición (método, dirección, cuerpo y cabeceras apikey, Authorization y Content-Type) y da el mismo resultado.
//
// Cómo: se empaqueta el adaptador REAL de la 3.0 (datosSupabase) con supabase-js 2.118.0 y se le da un cliente cuyo
// fetch GRABA cada petición y responde lo que diga cada caso. El token se entrega con la opción accessToken de
// supabase-js: el mismo camino (_getSessionToken, supabase-js/dist/index.mjs:829-832) que usa la sesión de la 3.0.
// Solo datos ficticios; no toca ninguna base ni Supabase (la dirección es ficticia y nunca se contacta).
//
// Uso (desde la raíz del repositorio; necesita esbuild y supabase-js, los de frontend/node_modules):
//   node backend/tests/unit/generar_paridad_funciones.mjs
//   CE_FRONTEND_NODE_MODULES=/ruta/a/frontend/node_modules node backend/tests/unit/generar_paridad_funciones.mjs
//
// Guarda además la huella SHA-256 (saltos LF) de las partes de index.ts que se usan (desde «async function funcion(»
// hasta «async function perfilDe(», y desde «    sistema: {» hasta «async guardar({ id, ...c })»): si alguien cambia
// esas llamadas en la 3.0, la prueba falla hasta volver a generar este archivo y revisar el backend.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(AQUI, '..', '..', '..');
const ADAPTADOR = path.join(RAIZ, 'frontend', 'src', 'datos', 'supabase', 'index.ts');
const MODULOS = process.env.CE_FRONTEND_NODE_MODULES || path.join(RAIZ, 'frontend', 'node_modules');

const URL_PROYECTO = 'https://abcdefghijklmnopqrst.supabase.co';
const CLAVE = 'sb_publishable_ABCDEFGHIJ_1234';
const TOKEN = 'eyJhbGciOiJFUzI1NiJ9.eyJzdWIiOiJmaWN0aWNpbyIsImFhbCI6ImFhbDIifQ.firma-ficticia';
const ID = '00000000-0000-4000-8000-0000000000b1';

const lf = texto => texto.replace(/\r\n/g, '\n');
const huella = texto => createHash('sha256').update(texto, 'utf8').digest('hex');
export function partes(texto) {
  const t = lf(texto);
  const corte = (desde, hasta) => {
    const i = t.indexOf(desde);
    const j = t.indexOf(hasta, i);
    if (i < 0 || j < 0) throw new Error(`No se encontró «${desde}» … «${hasta}» en index.ts`);
    return t.slice(i, j + hasta.length);
  };
  return corte('async function funcion(', 'async function perfilDe(') + corte('    sistema: {', 'async guardar({ id, ...c })');
}

const requerir = createRequire(path.join(MODULOS, 'paquete-ficticio.js'));
const esbuild = requerir('esbuild');
const version = nombre => JSON.parse(fs.readFileSync(path.join(MODULOS, '@supabase', nombre, 'package.json'), 'utf8')).version;

const entrada = `
export { datosSupabase } from ${JSON.stringify(ADAPTADOR)};
export { createClient } from '@supabase/supabase-js';
`;
const salida = await esbuild.build({
  stdin: { contents: entrada, resolveDir: path.dirname(ADAPTADOR), loader: 'ts' },
  bundle: true,
  format: 'esm',
  platform: 'node',
  nodePaths: [MODULOS],
  write: false,
  logLevel: 'error'
});
const temporal = path.join(AQUI, '.paridad_funciones_temporal.mjs');
fs.writeFileSync(temporal, salida.outputFiles[0].text);
let m;
try {
  m = await import(pathToFileURL(temporal).href);
} finally {
  fs.rmSync(temporal, { force: true });
}

// Casos: la llamada de la 3.0 y lo que «responde la función» (formas de supabase/functions/*/index.ts).
const json = (estado, cuerpo) => ({ estado, cuerpo: JSON.stringify(cuerpo) });
const CASOS = [
  {
    nombre: 'resumen_ok',
    llamada: d => d.sistema.probarResumen(),
    respuesta: json(200, { ok: true, prueba: true, enviados: 1, sinCorreo: [], errores: [] })
  },
  {
    nombre: 'resumen_error_de_correo',
    llamada: d => d.sistema.probarResumen(),
    respuesta: json(200, { ok: true, prueba: true, enviados: 0, sinCorreo: [], errores: ['535 autenticación rechazada'] })
  },
  {
    nombre: 'resumen_faltan_secretos',
    llamada: d => d.sistema.probarResumen(),
    respuesta: json(500, { error: 'Faltan los secretos SMTP_USER y SMTP_PASS de la función.' })
  },
  {
    nombre: 'avisos_vista_previa',
    llamada: d => d.sistema.vistaPreviaAvisos(),
    respuesta: json(200, {
      ok: true,
      vista_previa: true,
      hoy: '2026-12-07',
      dia_habil: true,
      activo: false,
      copia: 'control.interno@cali.gov.co',
      dependencias: [
        { dependencia: 'Secretaría Ficticia de Cultura', previo: 2, atraso: 1, correo: 'titular@cali.gov.co', activa: true }
      ],
      sin_dependencia: 0
    })
  },
  {
    nombre: 'avisos_requerimientos_vista_previa',
    llamada: d => d.sistema.vistaPreviaAvisosRequerimientos(),
    respuesta: json(200, {
      ok: true,
      vista_previa: true,
      hoy: '2026-12-07',
      dia_habil: true,
      activo: false,
      copia_ci: 'enlace.ficticio@cali.gov.co',
      copia_ci_requerimientos: 1,
      administradores: ['admin.ficticio@cali.gov.co'],
      dependencias: [{ dependencia: 'Secretaría Ficticia de Cultura', previo: 2, vencido: 1, correo: 'titular@cali.gov.co' }],
      sin_dependencia: 0
    })
  },
  {
    // Script 68: la función dice si hoy se envía también a las dependencias (false = solo al enlace de Control Interno)
    nombre: 'avisos_requerimientos_vista_previa_68',
    llamada: d => d.sistema.vistaPreviaAvisosRequerimientos(),
    respuesta: json(200, {
      ok: true,
      vista_previa: true,
      hoy: '2026-12-29',
      dia_habil: true,
      activo: true,
      copia_ci: 'enlace.ficticio@cali.gov.co',
      copia_ci_requerimientos: 2,
      administradores: ['admin.ficticio@cali.gov.co'],
      dependencias: [{ dependencia: 'Secretaría Ficticia de Cultura', previo: 2, vencido: 1, correo: 'titular@cali.gov.co' }],
      sin_dependencia: 0,
      a_dependencias: false,
      columna_68: true
    })
  },
  {
    // Scripts 69 y 72 (resumen cada 5 días a Control Interno, Erika 30-dic-2026): lo que llevaría el resumen y cuándo sale
    nombre: 'avisos_requerimientos_vista_previa_72',
    llamada: d => d.sistema.vistaPreviaAvisosRequerimientos(),
    respuesta: json(200, {
      ok: true,
      vista_previa: true,
      hoy: '2026-12-31',
      dia_habil: true,
      activo: true,
      copia_ci: 'enlace.ficticio@cali.gov.co',
      copia_ci_requerimientos: 1,
      copia_ci_vencidos: 8,
      copia_ci_respondidos: 2,
      administradores: ['admin.ficticio@cali.gov.co'],
      dependencias: [],
      sin_dependencia: 0,
      a_dependencias: false,
      columna_68: true,
      dia_resumen: false,
      proximo_resumen: '2027-01-04',
      ultimo_resumen: '2026-12-30',
      columna_72: true
    })
  },
  {
    nombre: 'respaldo_ok',
    llamada: d => d.sistema.crearRespaldo(),
    respuesta: json(200, { ok: true, archivo: 'respaldo_2026-12-07_1030.json.gz', formato: 3, registros: 4252, conteo: {}, kb: 414, borrados: 0 })
  },
  {
    nombre: 'respaldo_sin_aal2',
    llamada: d => d.sistema.crearRespaldo(),
    respuesta: json(403, { error: 'Ingrese con su código de verificación en dos pasos.' })
  },
  {
    nombre: 'cuentas_invitar',
    llamada: d =>
      d.cuentas.gestionar('invitar', { correo: 'persona.ficticia@cali.gov.co', nombre: 'Persona Ficticia Añez', rol: 'enlace', dependencia: 'Secretaría Ficticia de Cultura' }),
    respuesta: json(200, { ok: true, id: ID, mensaje: 'Invitación enviada a persona.ficticia@cali.gov.co.' })
  },
  {
    nombre: 'cuentas_cambiar_correo',
    llamada: d => d.cuentas.gestionar('cambiar_correo', { id: ID, correo: 'nuevo.titular@cali.gov.co', nombre: 'Nuevo Titular Ficticio' }),
    respuesta: json(200, { ok: true, mensaje: 'La cuenta ahora es de nuevo.titular@cali.gov.co.' })
  },
  {
    nombre: 'cuentas_activar_sin_mensaje',
    llamada: d => d.cuentas.gestionar('activar', { id: ID }),
    respuesta: json(200, { ok: true })
  },
  {
    nombre: 'cuentas_preparar_ya_activa',
    llamada: d => d.cuentas.gestionar('preparar', { correo: 'persona.ficticia@cali.gov.co', nombre: 'Persona Ficticia', rol: 'secretario', dependencia: 'Secretaría Ficticia' }),
    respuesta: json(409, { error: 'Esa cuenta ya existe y está activa.' })
  },
  {
    nombre: 'cuentas_enlace_correo_invalido',
    llamada: d => d.cuentas.gestionar('enlace_clave', { correo: 'no-institucional@ejemplo.com' }),
    respuesta: json(400, { error: 'Correo no válido.' })
  },
  {
    nombre: 'cuentas_clave_temporal',
    llamada: d => d.cuentas.claveTemporal(ID),
    respuesta: json(200, { ok: true, clave: 'CaliABCDabcd23', mensaje: 'Clave temporal para persona.ficticia@cali.gov.co.' })
  },
  {
    nombre: 'cuentas_clave_funcion_vieja',
    llamada: d => d.cuentas.claveTemporal(ID),
    respuesta: json(400, { error: 'Acción desconocida.' })
  },
  {
    nombre: 'cuentas_clave_sin_clave',
    llamada: d => d.cuentas.claveTemporal(ID),
    respuesta: json(200, { ok: true })
  }
];

const casos = [];
for (const caso of CASOS) {
  const grabadas = [];
  const grabador = async (url, init = {}) => {
    const cabeceras = {};
    new Headers(init.headers).forEach((valor, nombre) => (cabeceras[nombre] = valor));
    // X-Client-Info lleva la versión de Node del equipo que genera: se deja solo «supabase-js/<versión>».
    if (cabeceras['x-client-info']) cabeceras['x-client-info'] = cabeceras['x-client-info'].split(';')[0];
    grabadas.push({ metodo: init.method ?? 'GET', url: String(url), cabeceras, cuerpo: init.body ?? null });
    return new Response(caso.respuesta.cuerpo, {
      status: caso.respuesta.estado,
      headers: { 'Content-Type': 'application/json' }
    });
  };
  const sb = m.createClient(URL_PROYECTO, CLAVE, { accessToken: async () => TOKEN, global: { fetch: grabador } });
  const datos = m.datosSupabase(sb);
  let resultado;
  try {
    resultado = { ok: await caso.llamada(datos) };
  } catch (e) {
    resultado = { error: e.message };
  }
  if (grabadas.length !== 1) throw new Error(`${caso.nombre}: se esperaba 1 petición y hubo ${grabadas.length}`);
  casos.push({ nombre: caso.nombre, peticion: grabadas[0], respuesta: caso.respuesta, resultado_3_0: resultado });
}

const salidaJson = {
  generado_por: 'backend/tests/unit/generar_paridad_funciones.mjs',
  supabase_js: version('supabase-js'),
  functions_js: version('functions-js'),
  url_proyecto: URL_PROYECTO,
  clave: CLAVE,
  token: TOKEN,
  huella_index_ts: huella(partes(fs.readFileSync(ADAPTADOR, 'utf8'))),
  casos
};
fs.writeFileSync(path.join(AQUI, 'paridad_funciones.json'), JSON.stringify(salidaJson, null, 2) + '\n');
console.log(`paridad_funciones.json: ${casos.length} casos (supabase-js ${salidaJson.supabase_js})`);
