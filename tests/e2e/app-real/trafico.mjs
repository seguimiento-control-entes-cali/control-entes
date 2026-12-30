/* Modo «con backend» del robot de la app real (docs/backend/GUIA_ENSAYO_CONEXION_LOCAL.md §9): demuestra POR DÓNDE
   pasaron los datos. La 3.0 vuelve sola a Supabase si el backend falla (frontend/src/datos/api/combinar.ts), así que
   «todos los casos en verde» no prueba nada por sí solo. Aquí se clasifica cada petición que hace el NAVEGADOR y se exige:
     - cada uno de los 10 módulos con al menos una lectura correcta por el backend, y cada cuenta también;
     - cada escritura ensayada, por el backend;
     - 0 peticiones de datos directas a Supabase (también las que aún no terminan) y 0 avisos de vuelta;
     - 0 peticiones a otro proyecto de Supabase (producción, por ejemplo) o a un servidor de Render;
     - el registro del propio servidor cuenta lo mismo (segunda evidencia, independiente del navegador).
   Reglas puras, sin red ni navegador: las prueba tests/e2e-con-backend.test.mjs. Las comprobaciones que el robot hace en
   la base no pasan por el navegador y no cuentan aquí. Nunca se guardan cabeceras, cuerpos ni identificadores. */
import { SUPABASE_PRUEBA } from './comun.mjs';

/** Los cuatro grupos y sus módulos (frontend/src/datos/api/interruptor.ts, GRUPOS; la prueba los compara). */
export const GRUPOS = {
  lectura: ['catalogos', 'auditoria', 'directorio', 'historico', 'actividad', 'cruces'],
  requerimientos: ['requerimientos'],
  planes: ['planes'],
  sistema_cuentas: ['sistema', 'cuentas']
};
export const MODULOS = Object.values(GRUPOS).flat();

/** POST que solo LEEN: llevan la búsqueda o la ruta en el cuerpo (frontend/src/datos/api/index.ts, `lectura: true`), más
 *  la verificación de la cadena, que no cambia nada. */
export const LECTURAS_POST = [
  '/auditoria/verificar',
  '/requerimientos/soportes/enlace',
  '/planes/archivos/contenido',
  '/planes/informes/buscar',
  '/requerimientos/cierre-orfeo/revision'
];

/** Lecturas que la 3.0 pide con `condicional: true` (frontend/src/datos/api/index.ts): si nada cambió, el backend contesta
 *  304 sin cuerpo y la 3.0 usa la lista que ya tiene en la memoria de la pestaña (cliente.ts). */
export const LECTURAS_CONDICIONALES = ['/historico/radicados'];

/** Escrituras que hacen los casos del robot en la pantalla: [caso, método, ruta, veces como mínimo]. */
export const ESCRITURAS_DEL_ROBOT = [
  ['excel', 'POST', '/historico/cargas', 1],
  ['directorio', 'PUT', '/directorio/responsables', 1],
  ['requerimiento', 'POST', '/requerimientos', 1],
  ['requerimiento', 'POST', '/requerimientos/{id}/cierre', 1],
  ['prorroga', 'POST', '/planes/prorrogas', 1],
  ['prorroga', 'POST', '/planes/prorrogas/{id}/resolucion', 1],
  ['firmas', 'POST', '/planes/{id}/plan-firmado', 1],
  ['firmas', 'PUT', '/planes/{id}', 1], // registrar la suscripción (frontend/src/features/planes/Oficio.tsx)
  ['cuentas', 'PATCH', '/cuentas/{id}', 2],
  ['cuentas', 'POST', '/cuentas/acciones', 2] // desactivar y activar
];

/** Tabla, función o depósito de Supabase → módulo de la 3.0 que lo usa (frontend/src/datos/supabase/index.ts). */
const POR_TABLA = {
  entes: 'catalogos',
  dependencias: 'catalogos',
  notificaciones: 'actividad',
  informes: 'actividad',
  accesos: 'actividad',
  audit_log: 'auditoria',
  requerimientos: 'requerimientos',
  v_requerimientos: 'requerimientos',
  directorio: 'directorio',
  tema_manual: 'cruces',
  cruce_revision: 'cruces',
  archivo_documentos: 'planes',
  eventos_sistema: 'sistema',
  historico_cargas: 'sistema',
  orfeo_solicitudes: 'requerimientos' // tarjeta «Revisión en ORFEO» del Centro de mando (script 71)
};
const POR_FUNCION = {
  verificar_cadena_auditoria: 'auditoria',
  cargar_historico: 'historico',
  hoy_colombia: 'historico', // fecha de hoy para calcular los abiertos del histórico (supabase/index.ts, radicados)
  cerrar_requerimiento: 'requerimientos',
  escalar_requerimiento: 'requerimientos',
  corregir_requerimiento: 'requerimientos', // «Corregir» del Super administrador (script 62)
  reabrir_requerimiento: 'requerimientos', // «Reabrir» del Super administrador (script 63)
  revisar_cierre_orfeo: 'requerimientos', // «Cerrar con ORFEO»: vista previa (script 70)
  cerrar_con_orfeo: 'requerimientos', // «Cerrar con ORFEO»: cierre sin PDF (script 70)
  solicitar_revision_orfeo: 'requerimientos', // «Conectar con ORFEO»: deja la solicitud (script 71)
  registrar_descarga: 'planes',
  'gestion-cuentas': 'cuentas'
};
const POR_DEPOSITO = { plantillas: 'catalogos', soportes: 'requerimientos', archivo: 'planes', respaldos: 'sistema' };
const LECTURAS_RPC = ['verificar_cadena_auditoria', 'pm_papelera', 'pm_buscar_informe', 'hoy_colombia'];

/** Ruta sin identificadores: los números, uuid y archivos de copia se cambian por {id}. */
export const plantilla = ruta =>
  ruta
    .split('/')
    .map(s => (/^\d+$|^[0-9a-f]{8}-[0-9a-f-]{27}$|\.json\.gz$/i.test(s) ? '{id}' : s))
    .join('/');

function deSupabase(metodo, u) {
  const p = u.pathname;
  const fila = (modulo, ruta, lectura) => ({ clase: 'supabase', modulo: modulo || 'desconocido', ruta, lectura });
  if (p.startsWith('/auth/v1/')) return { clase: 'auth', modulo: 'auth', ruta: '/auth/v1', lectura: metodo === 'GET' };
  if (p.startsWith('/rest/v1/rpc/')) {
    const f = p.slice('/rest/v1/rpc/'.length);
    // La 3.0 solo llama a registrar_error_app para dejar constancia de que un módulo volvió a Supabase (combinar.ts)
    if (f === 'registrar_error_app') return { clase: 'vuelta', modulo: 'sistema', ruta: p, lectura: false };
    return fila(POR_FUNCION[f] || (f.startsWith('pm_') ? 'planes' : ''), p, LECTURAS_RPC.includes(f));
  }
  if (p.startsWith('/rest/v1/')) {
    const tabla = p.slice('/rest/v1/'.length);
    const lee = metodo === 'GET' || metodo === 'HEAD';
    const select = u.searchParams.get('select') || '';
    // identidad va SIEMPRE directo, a propósito (interruptor.ts): el perfil propio (id=eq.…) y el registro del ingreso
    const perfilPropio = tabla === 'profiles' && metodo === 'GET' && select === '*' && u.searchParams.has('id') && !u.searchParams.has('order');
    if (perfilPropio || (tabla === 'accesos' && metodo === 'POST')) return { clase: 'identidad', modulo: 'identidad', ruta: p, lectura: lee };
    if (tabla === 'profiles') return fila(lee && select !== '*' ? 'actividad' : 'cuentas', p, lee);
    if (tabla === 'config') return fila(lee && select !== '*' ? 'catalogos' : 'sistema', p, lee);
    if (tabla === 'historico_requerimientos') return fila(select.includes('vigencia') ? 'historico' : 'directorio', p, lee);
    return fila(POR_TABLA[tabla] || (tabla.startsWith('pm_') ? 'planes' : ''), p, lee);
  }
  if (p.startsWith('/functions/v1/')) return fila(POR_FUNCION[p.slice('/functions/v1/'.length)] || 'sistema', p, false);
  if (p.startsWith('/storage/v1/')) {
    // Abrir un enlace firmado (el permiso lo dio quien lo creó) no es leer datos del módulo
    if (metodo === 'GET' && /^\/storage\/v1\/object\/sign\//.test(p) && u.searchParams.has('token'))
      return { clase: 'enlace_firmado', modulo: 'archivos', ruta: '/storage/v1/object/sign', lectura: true };
    const deposito = Object.keys(POR_DEPOSITO).find(d => p.split('/').includes(d));
    return fila(POR_DEPOSITO[deposito], '/storage/v1/' + (deposito || ''), metodo === 'GET' || p.includes('/object/list/'));
  }
  return fila('', p, false);
}

/** Otros servidores de datos: cualquier proyecto de Supabase que no sea el de prueba, o un backend de Render. */
const OTRO_SERVIDOR = /(^|\.)(supabase\.(co|com|in|net|red)|onrender\.com)$/;

/**
 * Clasifica una petición del navegador: {clase, modulo, ruta, lectura}; null si no es de datos (la app misma) o si es la
 * consulta previa de CORS. Lo que vaya a Supabase y no sea auth, identidad o un enlace firmado es «supabase» (directo);
 * lo que vaya a otro proyecto de Supabase o a Render es «ajena», sea lo que sea.
 */
export function clasificar(metodo, url, { backend, supabase = SUPABASE_PRUEBA }) {
  if (metodo === 'OPTIONS') return null;
  const u = new URL(url);
  if (u.origin === new URL(supabase).origin) return deSupabase(metodo, u);
  if (backend && u.origin === new URL(backend).origin) {
    if (!u.pathname.startsWith('/api/v1/'))
      return { clase: 'backend', modulo: 'desconocido', ruta: u.pathname, lectura: metodo === 'GET' };
    const ruta = plantilla(u.pathname.slice('/api/v1'.length));
    const modulo = ruta.split('/')[1];
    if (modulo === 'interruptor') return { clase: 'interruptor', modulo, ruta, lectura: true };
    return { clase: 'backend', modulo, ruta, lectura: metodo === 'GET' || (metodo === 'POST' && LECTURAS_POST.includes(ruta)) };
  }
  if (OTRO_SERVIDOR.test(u.hostname)) return { clase: 'ajena', modulo: 'desconocido', ruta: u.hostname, lectura: false };
  return null;
}

/** ¿Respuesta correcta? 2xx, o 304 en una lectura condicional cuya lista ya tenía la misma página (`recordada`). */
export const bien = r => (r.estado >= 200 && r.estado < 300) || (r.estado === 304 && r.recordada === true);
/** Cancelada por el navegador (la página se recargó o se cerró con la petición en curso): no es una respuesta, y la 3.0
 *  no debe volver a Supabase por eso (frontend/src/datos/api/pagina.ts). Una lectura que la 3.0 cancela por tiempo se ve igual, pero esa sí vuelve a Supabase y la delatan las otras reglas. */
const cancelada = r => r.estado === 0 && /ERR_ABORTED/.test(r.error || '');

/**
 * Observa un contexto de Playwright y anota en `registros` cada petición de datos, con el caso en que ocurrió. No
 * intercepta nada (con `route`, Playwright respondería por su cuenta las consultas previas de CORS y no se probarían).
 * Un 304 solo se marca `recordada` si es de una lectura condicional y esa página ya había recibido ESA dirección exacta
 * (200, con sus parámetros: así recuerda cliente.ts) desde que se abrió: al recargar, la 3.0 pierde lo recordado.
 * `enVuelo` guarda las que salieron y aún no tienen respuesta: sin eso, la revisión no vería una vuelta en curso.
 */
export function observar(contexto, { cuenta, caso, registros, enVuelo = new Map(), backend, supabase, ahora = Date.now }) {
  const listas = new Set();
  const sinCuerpo = new WeakSet();
  contexto.on('request', req => {
    const c = clasificar(req.method(), req.url(), { backend, supabase });
    if (!c && req.isNavigationRequest()) listas.clear(); // la app se abre de nuevo (no un enlace firmado en otra pestaña)
    if (c) enVuelo.set(req, { ...c, metodo: req.method(), estado: 0, error: 'sin terminar', cuenta, caso: caso(), t: ahora() });
  });
  const anotar = (req, estado, error) => {
    enVuelo.delete(req);
    const c = clasificar(req.method(), req.url(), { backend, supabase });
    const condicional = c?.clase === 'backend' && req.method() === 'GET' && LECTURAS_CONDICIONALES.includes(c.ruta);
    if (condicional && estado === 200) listas.add(req.url());
    const recordada = condicional && estado === 304 && listas.has(req.url());
    if (c) registros.push({ ...c, metodo: req.method(), estado, ...(recordada ? { recordada } : {}), ...(error ? { error } : {}), cuenta, caso: caso(), t: ahora() });
  };
  contexto.on('response', r => {
    if ([204, 304].includes(r.status())) sinCuerpo.add(r.request());
    anotar(r.request(), r.status());
  });
  // Tras un 204 o un 304, Chromium avisa además ERR_ABORTED de la MISMA petición (no hay cuerpo que leer): no es otra
  // petición ni una cancelación (ejecución 50623169595: los 5 casos, a 0-1 ms de su respuesta)
  contexto.on('requestfailed', req => {
    if (!sinCuerpo.has(req)) anotar(req, 0, req.failure()?.errorText || 'sin respuesta');
  });
  contexto.on('console', m => {
    const x = /^\[backend\] ([a-z]+)\.(\w+): /.exec(m.text());
    if (x)
      registros.push({
        clase: 'vuelta', modulo: x[1], ruta: `consola ${x[1]}.${x[2]}`, metodo: '-', estado: 0, lectura: false, cuenta, caso: caso(), t: ahora()
      });
  });
}

/**
 * Espera (hasta `limiteMs`) a que no queden peticiones en curso y devuelve las que salieron por fuera del backend y
 * siguen sin terminar. Primero da medio segundo: el aviso de una petición recién hecha tarda en llegar del navegador
 * (visto en el humo, ejecución 50596534107). Las del backend sin terminar no demuestran ni desmienten nada: no se cuentan.
 */
export async function porFueraSinTerminar(enVuelo, { limiteMs = 10000, esperar = ms => new Promise(r => setTimeout(r, ms)) } = {}) {
  await esperar(500);
  for (let t = 0; enVuelo.size && t < limiteMs; t += 100) await esperar(100);
  return [...enVuelo.values()].filter(r => ['supabase', 'vuelta', 'ajena'].includes(r.clase));
}

/** Tabla módulo × método de lo que pasó por el backend. */
export function contarPorModulo(registros) {
  const m = new Map();
  for (const r of registros.filter(x => x.clase === 'backend')) {
    const k = r.modulo + ' ' + r.metodo;
    const f = m.get(k) || { modulo: r.modulo, metodo: r.metodo, ok: 0, sinPermiso: 0, canceladas: 0, otras: 0, codigos: {} };
    if (bien(r)) f.ok++;
    else if (r.estado === 403) f.sinPermiso++;
    else if (cancelada(r)) f.canceladas++;
    else f.otras++;
    f.codigos[r.estado] = (f.codigos[r.estado] || 0) + 1;
    m.set(k, f);
  }
  const orden = x => MODULOS.indexOf(x.modulo) * 10 + ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].indexOf(x.metodo);
  return [...m.values()].sort((a, b) => orden(a) - orden(b));
}

const agrupar = (lista, texto) => {
  const n = new Map();
  for (const r of lista) n.set(texto(r), (n.get(texto(r)) || 0) + 1);
  return [...n].map(([k, v]) => `${k} (${v})`).join(', ');
};

/**
 * Decide si los datos pasaron por el backend. Devuelve la lista de problemas (vacía = demostrado).
 * `cuentas`: las que ingresaron; `escrituras`: las que debieron ocurrir; `servidor`: resultado de contarRegistroServidor.
 */
export function problemasDeTrafico(registros, { cuentas = [], escrituras = ESCRITURAS_DEL_ROBOT, servidor = null } = {}) {
  const p = [];
  const back = registros.filter(r => r.clase === 'backend');
  const ok = back.filter(bien);
  for (const m of MODULOS) if (!ok.some(r => r.modulo === m && r.lectura)) p.push(`${m}: ninguna lectura correcta por el backend`);
  for (const c of cuentas) if (!ok.some(r => r.cuenta === c && r.lectura)) p.push(`la cuenta ${c} no leyó nada por el backend`);
  for (const [caso, metodo, ruta, veces] of escrituras) {
    const n = ok.filter(r => r.caso === caso && r.metodo === metodo && r.ruta === ruta).length;
    if (n < veces) p.push(`escritura ${metodo} ${ruta} (caso ${caso}): ${n} por el backend, se esperaban ${veces}`);
  }
  const directas = registros.filter(r => r.clase === 'supabase');
  if (directas.length) p.push(`datos pedidos directo a Supabase: ${agrupar(directas, r => `${r.modulo} ${r.metodo} ${r.ruta}`)}`);
  const vueltas = registros.filter(r => r.clase === 'vuelta');
  if (vueltas.length) p.push(`avisos de vuelta a Supabase: ${agrupar(vueltas, r => r.ruta)}`);
  const ajenas = registros.filter(r => r.clase === 'ajena');
  if (ajenas.length) p.push(`peticiones a otro servidor de datos: ${agrupar(ajenas, r => `${r.metodo} ${r.ruta}`)}`);
  // 403 al LEER = regla de permisos del rol (la pantalla la trata igual que con Supabase). Cualquier otro código sin
  // éxito, no; y un 403 al ESCRIBIR tampoco: los casos del robot solo escriben lo que el rol puede
  const malas = back.filter(r => !bien(r) && !(r.estado === 403 && r.lectura) && !cancelada(r));
  if (malas.length) p.push(`respuestas del backend con error: ${agrupar(malas, r => `${r.metodo} ${r.ruta} → ${r.estado || r.error}`)}`);
  const interruptor = registros.filter(r => r.clase === 'interruptor' && !cancelada(r));
  if (!interruptor.length) p.push('la 3.0 nunca leyó el interruptor: ¿se construyó con la dirección del backend?');
  const iMal = interruptor.filter(r => !bien(r));
  if (iMal.length) p.push(`lecturas del interruptor con error: ${agrupar(iMal, r => String(r.estado || r.error))}`);
  if (servidor) {
    for (const m of MODULOS) {
      const n = ok.filter(r => r.modulo === m).length;
      if ((servidor.porModulo[m] || 0) < n)
        p.push(`${m}: el navegador cuenta ${n} respuestas correctas y el registro del servidor ${servidor.porModulo[m] || 0}`);
    }
    if (servidor.errores) p.push(`el registro del servidor trae ${servidor.errores} errores no controlados`);
  }
  return p;
}

/** Lecturas sin permiso (403) por cuenta, para que se vean en el resumen: no son falla, pero alguien debe mirarlas. */
export const sinPermiso = registros =>
  agrupar(registros.filter(r => r.clase === 'backend' && r.estado === 403), r => `${r.cuenta} ${r.metodo} ${r.ruta}`) || 'ninguna';

/** Cuenta las respuestas correctas por módulo en el registro JSON del backend (backend/.../core/registro.py). */
export function contarRegistroServidor(texto) {
  const porModulo = {};
  let errores = 0;
  for (const linea of String(texto).split('\n')) {
    if (!linea.startsWith('{')) continue;
    let j;
    try {
      j = JSON.parse(linea);
    } catch {
      continue;
    }
    if (j.evento === 'error_no_controlado') errores++;
    const m = /^\/api\/v1\/([a-z]+)/.exec(j.evento === 'peticion' ? j.ruta || '' : '');
    const correcta =
      (j.estado >= 200 && j.estado < 300) ||
      (j.estado === 304 && j.metodo === 'GET' && LECTURAS_CONDICIONALES.includes((j.ruta || '').slice('/api/v1'.length)));
    if (m && j.metodo !== 'OPTIONS' && correcta) porModulo[m[1]] = (porModulo[m[1]] || 0) + 1;
  }
  return { porModulo, errores };
}

/** Tabla del resumen (Markdown): peticiones al backend por módulo y método. */
export const tablaTrafico = registros =>
  [
    '| Módulo | Método | Correctas | Sin permiso (403) | Canceladas al recargar | Con error |',
    '|---|---|---|---|---|---|',
    ...contarPorModulo(registros).map(f => `| ${f.modulo} | ${f.metodo} | ${f.ok} | ${f.sinPermiso} | ${f.canceladas} | ${f.otras} |`)
  ].join('\n');
