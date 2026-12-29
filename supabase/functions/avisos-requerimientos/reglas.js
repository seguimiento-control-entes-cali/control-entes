// =====================================================================
// Reglas del aviso diario de vencimiento de REQUERIMIENTOS (función avisos-requerimientos; script 66).
// JavaScript puro, sin dependencias: lo usan la función del servidor (Deno) y las pruebas
// (tests/avisos-requerimientos.test.cjs). Todas las fechas son textos 'AAAA-MM-DD' en hora de Colombia y se calculan
// en UTC, para que no dependan de la zona horaria del equipo.
//
// Decisión de Erika (20 y 28-dic-2026): los avisos de vencimiento van a la dependencia responsable y al Super
// administrador; COPIA al enlace de Control Interno que hace seguimiento a los vencidos, SOLO de los requerimientos que
// vencen dentro de exactamente 2 días hábiles (no de las acciones de planes: esas siguen en avisos-planes).
// Decisión de Erika (29-dic-2026, script 68): «por ahora solo al enlace de Control Interno»: mientras config.avisos_req_a_dependencias no sea
// true, SOLO sale la copia al enlace de Control Interno (enviarADependencias y planEnvio, abajo).
//
// Cuándo se avisa un requerimiento abierto (requerimientos.estado = 'abierto'), por su fecha_limite:
//   * "previo": cuando faltan 2 días hábiles o menos para la fecha límite (hábiles = días hábiles después de hoy y
//     hasta la fecha límite, incluida). Si el día de los 2 hábiles no se pudo enviar, se envía hasta el mismo día del
//     vencimiento.
//   * "vencido": desde el primer día hábil después de la fecha límite, solo si venció en los últimos 7 días (igual que
//     el atraso de avisos-planes); los más antiguos siguen en el resumen semanal de los lunes.
//   * "copia_ci": la copia al enlace de Control Interno, SOLO el día en que faltan EXACTAMENTE 2 días hábiles.
//   * Nunca dos veces el mismo requerimiento con el mismo tipo y la misma fecha límite. Si la fecha límite cambia
//     (corrección del Super administrador, script 62), se avisa de nuevo con la fecha nueva.
// El calendario (festivos de Colombia, incluida la Ley 2578 de 2026) es COPIA del de avisos-planes/reglas.js: la
// prueba compara los dos día por día, y los dos con el de la app (src/js/02-utilidades.js).
// =====================================================================

export const VENTANA_VENCIDO_DIAS = 7;
export const HABILES_ANTES = 2;
export const DOMINIO = /^[a-z0-9._%+-]+@cali\.gov\.co$/;
/* El titular: secretario(a), director(a), gerente o jefe; si no hay, el primero con correo (igual que avisos-planes) */
export const TITULAR = /secretari|director|gerente|jefe|alcalde/i;

const iso = d => d.toISOString().slice(0, 10);
const fechaUTC = s => {
  const [y, m, d] = String(s).slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
};
export const masDias = (s, n) => {
  const d = fechaUTC(s);
  d.setUTCDate(d.getUTCDate() + n);
  return iso(d);
};

/* Festivos de Colombia: mismo calendario de la app (src/js/02-utilidades.js) y de avisos-planes/reglas.js */
function pascua(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25),
    g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4,
    l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451),
    mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(y, mes - 1, dia));
}
const FESTIVOS = {};
export function festivos(y) {
  if (FESTIVOS[y]) return FESTIVOS[y];
  const s = new Set();
  const lunes = d => {
    const w = d.getUTCDay();
    if (w !== 1) d.setUTCDate(d.getUTCDate() + ((8 - w) % 7));
    return d;
  };
  [[1, 1], [5, 1], [7, 20], [8, 7], [12, 8], [12, 25]].forEach(([m, d]) => s.add(iso(new Date(Date.UTC(y, m - 1, d)))));
  [[1, 6], [3, 19], [6, 29], [8, 15], [10, 12], [11, 1], [11, 11]].forEach(([m, d]) => s.add(iso(lunes(new Date(Date.UTC(y, m - 1, d))))));
  if (y >= 2026) s.add(iso(lunes(new Date(Date.UTC(y, 6, 9))))); // Ley 2578 de 2026: 9 de julio, trasladable
  const p = pascua(y);
  const mas = n => {
    const d = new Date(p);
    d.setUTCDate(d.getUTCDate() + n);
    return d;
  };
  s.add(iso(mas(-3)));
  s.add(iso(mas(-2)));
  [39, 60, 68].forEach(n => s.add(iso(lunes(mas(n)))));
  return (FESTIVOS[y] = s);
}
export function esHabil(s) {
  const d = fechaUTC(s), w = d.getUTCDay();
  return w !== 0 && w !== 6 && !festivos(d.getUTCFullYear()).has(iso(d));
}
export function siguienteHabil(s) {
  let x = masDias(s, 1);
  while (!esHabil(x)) x = masDias(x, 1);
  return x;
}
/* Días hábiles DESPUÉS de hoy y hasta la fecha límite (incluida). 0 si la fecha es hoy o ya pasó. */
export function habilesHasta(hoy, fin) {
  let n = 0;
  for (let x = masDias(hoy, 1); x <= fin; x = masDias(x, 1)) if (esHabil(x)) n++;
  return n;
}
/* Fecha de hoy en Colombia (UTC-5 todo el año, sin horario de verano) */
export const hoyColombia = (ahora = new Date()) => new Date(ahora.getTime() - 5 * 3600 * 1000).toISOString().slice(0, 10);
/* La tarea corre de lunes a viernes; los festivos no envía nada */
export const debeCorrer = hoy => esHabil(hoy);
/* Desde qué fecha límite hay que leer requerimientos: los vencidos de los últimos 7 días */
export const desdeFecha = hoy => masDias(hoy, -VENTANA_VENCIDO_DIAS);
/* Hasta qué fecha límite: 2 días hábiles caben siempre en 15 días corridos (fin de año con festivos incluido) */
export const hastaFecha = hoy => masDias(hoy, 15);

export const claveAviso = (requerimientoId, tipo, fechaLimite) => `${requerimientoId}|${tipo}|${String(fechaLimite).slice(0, 10)}`;
const sinDep = r => r.dependencia_id === null || r.dependencia_id === undefined;

/**
 * Elige los avisos de hoy.
 * @param {{hoy: string, requerimientos: object[], enviados: Set<string>}} p
 *   requerimientos: filas de public.requerimientos (id, radicado, asunto, fecha_limite, ente_id, dependencia_id, estado);
 *   enviados: claves claveAviso() de los avisos ya registrados en public.req_avisos.
 * @returns {{previo: object[], vencido: object[], copiaCi: object[], sinDependencia: object[]}}
 */
export function elegirAvisos({ hoy, requerimientos, enviados }) {
  const out = { previo: [], vencido: [], copiaCi: [], sinDependencia: [] };
  const desde = desdeFecha(hoy);
  for (const r of requerimientos) {
    const fin = r.fecha_limite ? String(r.fecha_limite).slice(0, 10) : '';
    if (!fin || r.estado !== 'abierto') continue;
    let tipo = null, copia = false;
    if (fin >= hoy) {
      const h = habilesHasta(hoy, fin);
      if (h <= HABILES_ANTES) tipo = 'previo';
      copia = h === HABILES_ANTES;
    } else if (siguienteHabil(fin) <= hoy && fin >= desde) tipo = 'vencido';
    // La copia a Control Interno no depende de la dependencia: Control Interno sigue el caso aunque falte el dato
    if (copia && !enviados.has(claveAviso(r.id, 'copia_ci', fin))) out.copiaCi.push(r);
    if (!tipo || enviados.has(claveAviso(r.id, tipo, fin))) continue;
    if (sinDep(r)) out.sinDependencia.push({ ...r, tipo });
    else out[tipo].push(r);
  }
  return out;
}

/* Agrupa por dependencia: Map dependencia_id → { previo: [], vencido: [] } */
export function porDependencia({ previo, vencido }) {
  const m = new Map();
  const de = id => (m.has(id) ? m.get(id) : m.set(id, { previo: [], vencido: [] }).get(id));
  previo.forEach(r => de(r.dependencia_id).previo.push(r));
  vencido.forEach(r => de(r.dependencia_id).vencido.push(r));
  return m;
}

/*
 * Script 68 (decisión de Erika del 29-dic-2026: «por ahora solo al enlace de Control Interno»): ¿se envían también los correos a las
 * dependencias? Solo si config.avisos_req_a_dependencias es EXACTAMENTE true. Si la columna no existe (68 sin ejecutar),
 * llega undefined y cuenta como false: lo seguro es NO escribir a las dependencias, que es lo que Erika decidió.
 */
export const enviarADependencias = cfg => !!cfg && cfg.avisos_req_a_dependencias === true;
/* ¿El error de PostgREST es porque falta la columna del 68? (lo dice el mensaje: «column config.avisos_req_a_dependencias
   does not exist», código 42703). Otro error (otra columna, sin permiso…) no cuenta. */
export const faltaColumna68 = error =>
  !!error && /avisos_req_a_dependencias/.test(`${error.message || ''} ${error.details || ''} ${error.hint || ''}`);

/**
 * Qué se envía hoy: los grupos por dependencia (vacío si el aviso va solo a Control Interno) y la lista de la copia a CI
 * (vacía si no hay correo del enlace). `nota` explica por qué no sale nada, si es el caso.
 * @param {{elegidos: {previo: object[], vencido: object[], copiaCi: object[]}, aDependencias: boolean, copiaCi: string}} p
 */
export function planEnvio({ elegidos, aDependencias, copiaCi }) {
  const grupos = aDependencias ? porDependencia(elegidos) : new Map();
  const copia = copiaCi ? elegidos.copiaCi : [];
  let nota = '';
  if (!aDependencias && !copiaCi)
    nota = 'El aviso va solo al enlace de Control Interno y no hay correo del enlace en Configuración: no se envía nada.';
  else if (!aDependencias && !copia.length)
    nota = 'El aviso va solo al enlace de Control Interno y hoy no hay requerimientos que venzan en exactamente 2 días hábiles: no se envía nada.';
  return { grupos, copia, nota };
}

/* El titular de la dependencia en el directorio, solo con correo @cali.gov.co (igual que avisos-planes) */
export function titularDe(directorio, nombreDependencia) {
  const contactos = directorio.filter(x => x.organismo === nombreDependencia && DOMINIO.test(String(x.correo || '').toLowerCase()));
  return contactos.find(x => TITULAR.test(String(x.cargo || ''))) || contactos[0] || null;
}
/* Correos de los Super administradores activos (profiles), solo @cali.gov.co, sin repetir y en orden */
export function correosAdministradores(perfiles) {
  const s = new Set();
  for (const p of perfiles) {
    const c = String(p.email || '').trim().toLowerCase();
    if (p.rol === 'admin' && p.activo === true && DOMINIO.test(c)) s.add(c);
  }
  return [...s].sort();
}
/* Correo del enlace de Control Interno: vacío o @cali.gov.co */
export const copiaValida = c => !c || DOMINIO.test(String(c).trim().toLowerCase());

/**
 * Destinatarios del correo de una dependencia: para = el titular (si la dependencia está activa y tiene titular con
 * correo); copia = los Super administradores. Sin titular, el correo va solo a los administradores (así ningún
 * vencimiento se queda sin aviso). Sin nadie, null.
 */
export function destinatarios({ titular, dependenciaActiva, administradores }) {
  const para = dependenciaActiva && titular ? String(titular.correo).trim().toLowerCase() : '';
  const admins = administradores.filter(a => a !== para);
  if (para) return { para: [para], copia: admins, sinTitular: false };
  if (admins.length) return { para: admins, copia: [], sinTitular: true };
  return null;
}

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
export const fechaLarga = s => {
  const [y, m, d] = String(s).slice(0, 10).split('-').map(Number);
  return `${d} ${MESES[m - 1]} ${y}`;
};
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const corto = (s, n) => {
  const t = String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
  return t.length > n ? t.slice(0, n - 1) + '…' : t;
};
const linea = entes => r =>
  `${entes.get(r.ente_id) || 'Ente de control'}, radicado ${corto(r.radicado, 60)}: ${corto(r.asunto, 110)} (fecha límite ${fechaLarga(r.fecha_limite)})`;

const pie = `<p style="font-size:12px;color:#5b6780;border-top:1px solid #d9dee8;padding-top:8px">Mensaje generado por la aplicación Control de Entes.</p></div>`;
function html(parrafos, bloques, cierre) {
  return `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#0e1c3a;line-height:1.5;max-width:680px">
    ${parrafos.map(p => `<p>${esc(p)}</p>`).join('')}
    ${bloques.map(b => `<p style="margin:16px 0 6px"><b>${esc(b.titulo)}</b></p><ul style="margin:0;padding-left:20px">${b.filas.map(f => `<li style="margin-bottom:4px">${esc(f)}</li>`).join('')}</ul>`).join('')}
    <p style="margin-top:18px">${esc(cierre)}</p><p>Cordialmente,<br><b>Despacho del Alcalde</b><br>Alcaldía Distrital de Santiago de Cali</p>
    ${pie}`;
}
const texto = (parrafos, bloques, cierre) =>
  [...parrafos.flatMap(p => [p, '']), ...bloques.flatMap(b => [b.titulo + ':', ...b.filas.map(f => '- ' + f), '']), cierre, '',
    'Cordialmente,', 'Despacho del Alcalde', 'Alcaldía Distrital de Santiago de Cali'].join('\n');

/**
 * Correo de una dependencia (al titular, con copia a los Super administradores).
 * @returns {{asunto: string, texto: string, html: string, n: number}}
 */
export function armarCorreo({ dependencia, titular, sinTitular, previo, vencido, entes, sitio, hoy }) {
  const bloques = [];
  if (previo.length) bloques.push({ titulo: `Requerimientos que vencen en los próximos ${HABILES_ANTES} días hábiles (${previo.length})`, filas: previo.map(linea(entes)) });
  if (vencido.length) bloques.push({ titulo: `Requerimientos vencidos sin respuesta registrada (${vencido.length})`, filas: vencido.map(linea(entes)) });
  const saludo = titular && titular.nombre && !sinTitular ? `Respetado(a) ${titular.nombre}:` : 'Respetado(a) secretario(a) o director(a):';
  const intro = `Desde el Despacho del Alcalde le informamos que su dependencia, ${dependencia}, tiene requerimientos de entes de control que requieren atención, con corte al ${fechaLarga(hoy)}.`;
  const parrafos = [saludo, intro];
  if (sinTitular) parrafos.push(`Nota para el Super administrador: la dependencia no tiene titular con correo @cali.gov.co en el directorio; este aviso le llega solo a usted.`);
  const cierre = `Le solicitamos responder a tiempo y registrar la respuesta con su radicado ORFEO en la aplicación Control de Entes${sitio ? ' (' + sitio + ')' : ''}.`;
  /* Asunto corto y sin tildes: con tildes y más de ~75 caracteres, denomailer parte mal el encabezado (ver resumen-semanal) */
  return { asunto: 'Aviso de vencimiento de requerimientos', texto: texto(parrafos, bloques, cierre), html: html(parrafos, bloques, cierre), n: previo.length + vencido.length };
}

/**
 * Copia al enlace de Control Interno: SOLO los requerimientos que vencen en exactamente 2 días hábiles, agrupados por
 * dependencia. Un solo correo al día.
 * @param {{requerimientos: object[], dependencias: Map, entes: Map, sitio: string, hoy: string}} p
 */
export function armarCopiaCi({ requerimientos, dependencias, entes, sitio, hoy, aDependencias = true }) {
  const grupos = new Map();
  for (const r of requerimientos) {
    const nombre = (dependencias.get(r.dependencia_id) || {}).nombre || 'Sin dependencia asignada';
    if (!grupos.has(nombre)) grupos.set(nombre, []);
    grupos.get(nombre).push(r);
  }
  const bloques = [...grupos].sort((a, b) => a[0].localeCompare(b[0], 'es')).map(([nombre, l]) => ({ titulo: `${nombre} (${l.length})`, filas: l.map(linea(entes)) }));
  const parrafos = ['Respetado(a) enlace de Control Interno:',
    `Para su seguimiento, estos requerimientos de entes de control vencen dentro de ${HABILES_ANTES} días hábiles, con corte al ${fechaLarga(hoy)}. ` +
      (aDependencias ? 'A cada dependencia se le envió el aviso.' : 'Por ahora este aviso se envía solo a usted: las dependencias no lo reciben.')];
  const cierre = `El estado de cada caso se puede consultar en la aplicación Control de Entes${sitio ? ' (' + sitio + ')' : ''}.`;
  return { asunto: 'Copia: requerimientos que vencen en 2 dias habiles', texto: texto(parrafos, bloques, cierre), html: html(parrafos, bloques, cierre), n: requerimientos.length };
}
