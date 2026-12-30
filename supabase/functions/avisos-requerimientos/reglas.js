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
//   * "copia_ci_vencido" (decisión de Erika del 29-dic-2026, script 69): en la misma copia al enlace de Control Interno van
//     también los requerimientos VENCIDOS sin respuesta (fecha límite anterior a hoy), con su dependencia y cuántos días
//     lleva vencido cada uno (hábiles y calendario). Entran los vencidos desde el MENOR entre el primer día del mes de hoy y
//     hoy menos 7 días (así el 30-dic trae todo diciembre y no los de meses anteriores, y a inicios de enero no se pierden
//     los de finales de diciembre). A Control Interno le llega cada vencido UNA sola vez por fecha límite.
//   * Decisión de Erika (29-dic-2026 noche: «la oficina privada no la envíes»): la copia al enlace de Control Interno
//     (copia_ci y copia_ci_vencido) NUNCA trae los requerimientos de la «Oficina de la Secretaría Privada y Despacho del
//     Alcalde». Se reconoce por el NOMBRE de la dependencia (sin tildes ni mayúsculas, contiene «secretaria privada»), no por
//     id, porque los id pueden diferir entre bases (excluidaDeCopiaCi). No entran ni se reservan en req_avisos. Los avisos a
//     las dependencias no cambian.
//   * Cada fila del correo lleva el número de ORFEO de entrada (pedido de Erika del 29-dic-2026; orfeoDe, abajo).
//   * «Ya respondidos» (pedido de Erika del 29-dic-2026 noche: informar «los que ya tienen respuesta con su respectivo
//     radicado de respuesta»): la misma copia trae, por dependencia, los requerimientos con fecha límite en la ventana de los
//     vencidos (desdeVencidosCi(hoy) .. hoy) que RECIBIERON RESPUESTA desde el último envío (config.avisos_req_ultimo; si
//     está vacío, desde las 00:00 de Colombia del inicio de la ventana). El momento de la respuesta NO sale de fecha_cierre
//     (es un date que escribe la persona y puede ser anterior al día en que se registra, 01_schema.sql:100 y :295) sino de
//     la auditoría (audit_log.created_at, timestamptz, comparable con avisos_req_ultimo): (a) cerrado en la app = UPDATE con
//     cambios.estado.a = 'cerrado' y la fila sigue cerrada; radicado de respuesta = orfeo_salida, fecha = fecha_cierre;
//     (b) respondido en el Excel = DELETE de un requerimiento abierto (16_carga_excel.sql:78-94 borra los abiertos que el
//     Excel ya no trae abiertos) cuyo hist_key coincide con una fila del histórico respondida; radicado = orfeo_respuesta,
//     fecha = fecha_respuesta. Sin tabla nueva ni script SQL: cada respondido se informa una sola vez porque el último envío
//     avanza en cada ejecución (y NO avanza si falla el correo que llevaba respondidos; ver index.ts). La Privada queda fuera.
//   * RESUMEN CADA 5 DÍAS (decisión de Erika del 30-dic-2026, script 72: «no todos los días… cada 5 días; solamente si se
//     van a vencer dentro de 2 días es que se avisa»): los vencidos sin respuesta y los «Ya respondidos» dejan de ir a
//     diario. Van en UN SOLO correo resumen cada 5 días calendario desde el último resumen enviado
//     (config.avisos_req_ultimo_resumen, fecha de Colombia); si ese día no es hábil, sale el siguiente día hábil (la tarea
//     solo corre en días hábiles). Sin resumen anterior, el primero sale el primer día hábil en que corra. En cada resumen
//     van TODOS los vencidos de la ventana (desdeVencidosCi) que sigan abiertos, aunque ya hayan salido en el resumen
//     anterior (ya no se reserva 'copia_ci_vencido'), y los respondidos desde el resumen anterior. Lo que vence en
//     exactamente 2 días hábiles (copia_ci) sigue saliendo el día que toca; si ese día también hay resumen, todo va en el
//     MISMO correo (esDiaResumen, proximoResumen, planEnvio y armarCopiaCi, abajo).
//   * Asuntos SOLO con caracteres ASCII imprimibles (incidente del 30-dic-2026: denomailer 1.6.0 rompe los asuntos largos
//     con tildes); asuntoAscii lo comprueba y la prueba recorre todas las combinaciones.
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
/* Desde qué fecha límite entran los vencidos en la copia a Control Interno (script 69): el MENOR entre el primer día del
   mes de hoy y hoy menos 7 días. El 30-dic-2026 = 1-dic-2026; el 4-ene-2027 = 28-dic-2026. */
export const desdeVencidosCi = hoy => {
  const mes = String(hoy).slice(0, 8) + '01', semana = desdeFecha(hoy);
  return mes < semana ? mes : semana;
};
/* Desde qué fecha límite lee la función (requerimientos y req_avisos): alcanza a las dos ventanas (siempre <= desdeFecha) */
export const desdeLectura = hoy => {
  const a = desdeFecha(hoy), b = desdeVencidosCi(hoy);
  return a < b ? a : b;
};
/* Cuánto lleva vencido un requerimiento: días hábiles DESPUÉS de la fecha límite y hasta hoy (incluido hoy, con el mismo
   calendario de festivos) y días calendario (hoy menos la fecha límite). 0 y 0 si no ha vencido. */
export function diasVencido(fin, hoy) {
  const f = String(fin).slice(0, 10), h = String(hoy).slice(0, 10);
  if (!(f < h)) return { habiles: 0, calendario: 0 };
  let habiles = 0;
  for (let x = masDias(f, 1); x <= h; x = masDias(x, 1)) if (esHabil(x)) habiles++;
  return { habiles, calendario: Math.round((fechaUTC(h) - fechaUTC(f)) / 86400000) };
}
/* Hasta qué fecha límite: 2 días hábiles caben siempre en 15 días corridos (fin de año con festivos incluido) */
export const hastaFecha = hoy => masDias(hoy, 15);

export const claveAviso = (requerimientoId, tipo, fechaLimite) => `${requerimientoId}|${tipo}|${String(fechaLimite).slice(0, 10)}`;
const sinDep = r => r.dependencia_id === null || r.dependencia_id === undefined;
/* ¿La dependencia queda fuera de la copia a Control Interno? Solo la Oficina de la Secretaría Privada y Despacho del Alcalde
   (decisión de Erika del 29-dic-2026), por nombre normalizado: sin tildes, minúsculas y espacios simples. */
export const normalizarNombre = s => String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
export const excluidaDeCopiaCi = nombre => normalizarNombre(nombre).includes('secretaria privada');

/**
 * Elige los avisos de hoy.
 * @param {{hoy: string, requerimientos: object[], enviados: Set<string>, dependencias?: Map}} p
 *   dependencias: Map id → {nombre}; con él, los de la Secretaría Privada no entran en la copia a CI (excluidaDeCopiaCi).
 *   requerimientos: filas de public.requerimientos (id, radicado, asunto, fecha_limite, ente_id, dependencia_id, estado);
 *   enviados: claves claveAviso() de los avisos ya registrados en public.req_avisos.
 * @returns {{previo: object[], vencido: object[], copiaCi: object[], copiaCiVencido: object[], sinDependencia: object[]}}
 *   copiaCiVencido (script 69): los vencidos que van en la copia a Control Interno, del más antiguo al más reciente
 *   (desde el 72, todos los abiertos de la ventana, sin mirar req_avisos: solo salen en el resumen cada 5 días).
 */
export function elegirAvisos({ hoy, requerimientos, enviados, dependencias = new Map() }) {
  const out = { previo: [], vencido: [], copiaCi: [], copiaCiVencido: [], sinDependencia: [] };
  const desde = desdeFecha(hoy), desdeCi = desdeVencidosCi(hoy);
  for (const r of requerimientos) {
    const fin = r.fecha_limite ? String(r.fecha_limite).slice(0, 10) : '';
    if (!fin || r.estado !== 'abierto') continue;
    let tipo = null, copia = false;
    if (fin >= hoy) {
      const h = habilesHasta(hoy, fin);
      if (h <= HABILES_ANTES) tipo = 'previo';
      copia = h === HABILES_ANTES;
    } else if (siguienteHabil(fin) <= hoy && fin >= desde) tipo = 'vencido';
    // La copia a Control Interno no depende de la dependencia: Control Interno sigue el caso aunque falte el dato; la
    // Secretaría Privada nunca va en la copia (decisión de Erika del 29-dic-2026)
    const enCopia = !excluidaDeCopiaCi((dependencias.get(r.dependencia_id) || {}).nombre);
    if (enCopia && copia && !enviados.has(claveAviso(r.id, 'copia_ci', fin))) out.copiaCi.push(r);
    // Script 69: los vencidos también van en la copia a Control Interno, con o sin dependencia. Desde el 72 (resumen cada 5
    // días, Erika 30-dic-2026) van TODOS los que sigan abiertos en cada resumen: ya no se mira la reserva 'copia_ci_vencido'
    if (enCopia && fin < hoy && fin >= desdeCi) out.copiaCiVencido.push(r);
    if (!tipo || enviados.has(claveAviso(r.id, tipo, fin))) continue;
    if (sinDep(r)) out.sinDependencia.push({ ...r, tipo });
    else out[tipo].push(r);
  }
  out.copiaCiVencido.sort((a, b) => String(a.fecha_limite).slice(0, 10).localeCompare(String(b.fecha_limite).slice(0, 10)) || String(a.radicado || '').localeCompare(String(b.radicado || '')));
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

/* ----- Resumen cada 5 días a Control Interno (decisión de Erika del 30-dic-2026; script 72) ----- */
export const DIAS_RESUMEN = 5;
/* config.avisos_req_ultimo_resumen (date): 'AAAA-MM-DD' o '' si está vacío o no se entiende */
export const fechaResumen = v => {
  const s = v == null ? '' : String(v).slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + 'T00:00:00Z')) ? s : '';
};
/* ¿Hoy toca el resumen? Sin resumen anterior, sí (el primero sale el primer día hábil en que corra la tarea). Con resumen
   anterior, cuando ya pasaron 5 días calendario o más; como la tarea solo envía en días hábiles, si el quinto día no es
   hábil el resumen sale el siguiente día hábil. Nunca dos el mismo día (ultimo = hoy → no). */
export function esDiaResumen(hoy, ultimo) {
  const u = fechaResumen(ultimo);
  return !u || String(hoy).slice(0, 10) >= masDias(u, DIAS_RESUMEN);
}
/* Fecha del próximo resumen (para la vista previa): el día en que se cumplen los 5 días (o hoy, si ya se cumplieron o no
   hubo resumen), corrido al siguiente día hábil si no lo es. Si el resumen ya salió hoy, el de dentro de 5 días. */
export function proximoResumen(hoy, ultimo) {
  const h = String(hoy).slice(0, 10), u = fechaResumen(ultimo);
  let x = u ? masDias(u, DIAS_RESUMEN) : h;
  if (x < h) x = h;
  while (!esHabil(x)) x = masDias(x, 1);
  return x;
}
/* ¿El error de PostgREST es porque falta la columna del 72 (config.avisos_req_ultimo_resumen)? Igual que faltaColumna68 */
export const faltaColumna72 = error =>
  !!error && /avisos_req_ultimo_resumen/.test(`${error.message || ''} ${error.details || ''} ${error.hint || ''}`);
/* Desde qué fecha límite entran los «Ya respondidos» de un resumen: el menor entre la ventana de hoy y la del resumen
   anterior, para que un vencido que salió en el resumen anterior y se respondió después se informe aunque ya haya quedado
   fuera de la ventana de hoy (p. ej. un vencido del 15-dic respondido el 31-dic sale en el resumen del 4-ene). */
export const inicioRespondidos = (hoy, ultimoResumen) => {
  const a = desdeVencidosCi(hoy), u = fechaResumen(ultimoResumen);
  if (!u) return a;
  const b = desdeVencidosCi(u);
  return b < a ? b : a;
};
/* El asunto solo lleva caracteres ASCII imprimibles (espacio a ~), sin tildes ni «·»: denomailer 1.6.0 parte mal los
   asuntos largos con tildes (incidente del 30-dic-2026) */
export const asuntoAscii = s => typeof s === 'string' && s.length > 0 && /^[\x20-\x7E]+$/.test(s);

/* ----- «Ya respondidos» (pedido de Erika del 29-dic-2026 noche) ----- */
/* Oportunidades del histórico que cuentan como «respondido» (03_historico.sql:23-25) */
export const RESPONDIDA_EXCEL = ['A tiempo', 'Tardía', 'Respondida (sin fecha para medir)'];
/* Milisegundos de un timestamptz de PostgREST («2026-12-29T17:33:00.123456+00:00»): se recortan los microsegundos */
export const msDe = s => (s ? Date.parse(String(s).replace(/(\.\d{3})\d+/, '$1')) : NaN);
/* Hasta qué momento se leen las respuestas en cada ejecución (será el nuevo avisos_req_ultimo): la hora de la función MENOS
   un margen de 5 minutos (validación del PR #285). audit_log.created_at es la hora en que el disparador empezó
   (01_schema.sql:187, clock_timestamp()), no la del commit: una transacción que todavía no terminó cuando la función lee
   (p. ej. la carga del Excel) deja filas con created_at ANTERIOR a la hora de lectura que no se ven; sin margen, la
   siguiente ejecución leería solo después de esa hora y esos respondidos se perderían. El margen cubre también la
   diferencia de reloj entre la función y la base. Lo de los últimos 5 minutos sale en la ejecución siguiente. */
export const MARGEN_LECTURA_MS = 5 * 60 * 1000;
export const marcaLectura = ahoraMs => new Date(ahoraMs - MARGEN_LECTURA_MS).toISOString();
/* Desde qué momento (ISO UTC) se buscan respuestas: el último envío (config.avisos_req_ultimo) o, si no hay (o no se
   entiende), las 00:00 de Colombia (05:00 UTC) del inicio de la ventana de vencidos de la copia. */
export const desdeRespondidos = (hoy, ultimo) => {
  const u = msDe(ultimo);
  return Number.isFinite(u) ? new Date(u).toISOString() : `${desdeVencidosCi(hoy)}T05:00:00.000Z`;
};
/* Llave del histórico, armada igual que hist_key (16_carga_excel.sql:81: vigencia|orfeo_entrada|radicacion_ente|organismo) */
export const claveHistorico = h =>
  `${h.vigencia}|${h.orfeo_entrada == null ? '' : h.orfeo_entrada}|${h.radicacion_ente == null ? '' : h.radicacion_ente}|${h.organismo}`;
const respondidaEnExcel = h => RESPONDIDA_EXCEL.includes(h.oportunidad);

/**
 * Los «Ya respondidos» de la copia a Control Interno.
 * @param {{hoy: string, desde: string, auditoria: object[], actuales: Map, historico: object[], dependencias?: Map}} p
 *   auditoria: filas de audit_log de la tabla requerimientos (id, registro_id, accion, payload, cambios, created_at) desde `desde`;
 *   actuales: Map id (texto) → fila ACTUAL de requerimientos (los cerrados en la app: sigue cerrado, orfeo_salida, fecha_cierre);
 *   historico: filas de historico_requerimientos (vigencia, orfeo_entrada, radicacion_ente, organismo, orfeo_respuesta,
 *   fecha_respuesta, oportunidad).
 * @returns {object[]} filas con respuesta, fecha_respuesta y origen ('app' o 'excel'), de la fecha límite más antigua a la
 *   más reciente; una sola vez por requerimiento.
 */
export function elegirRespondidos({ hoy, desde, auditoria, actuales, historico, dependencias = new Map(), inicio = '' }) {
  // inicio (script 72): primera fecha límite que cuenta (inicioRespondidos); vacío = la ventana de hoy, como antes
  const ini = inicio || desdeVencidosCi(hoy), piso = msDe(desde);
  const hist = new Map();
  for (const h of historico || []) if (respondidaEnExcel(h)) hist.set(claveHistorico(h), h);
  const orden = [...(auditoria || [])].sort((a, b) => msDe(a.created_at) - msDe(b.created_at) || Number(a.id || 0) - Number(b.id || 0));
  const out = [], vistos = new Set();
  for (const a of orden) {
    if (Number.isFinite(piso) && !(msDe(a.created_at) > piso)) continue;
    let r = null;
    const cambio = a.cambios && a.cambios.estado;
    if (a.accion === 'UPDATE' && cambio && cambio.a === 'cerrado') {
      const x = actuales.get(String(a.registro_id));
      if (x && x.estado === 'cerrado') r = { ...x, respuesta: x.orfeo_salida, fecha_respuesta: x.fecha_cierre, origen: 'app' };
    } else if (a.accion === 'DELETE' && a.payload && a.payload.estado === 'abierto' && a.payload.hist_key) {
      const h = hist.get(a.payload.hist_key), p = a.payload;
      if (h) r = { id: p.id, radicado: p.radicado, hist_key: p.hist_key, asunto: p.asunto, fecha_limite: p.fecha_limite, ente_id: p.ente_id,
        dependencia_id: p.dependencia_id, respuesta: h.orfeo_respuesta, fecha_respuesta: h.fecha_respuesta, origen: 'excel' };
    }
    if (!r) continue;
    const id = String(r.id), fin = r.fecha_limite ? String(r.fecha_limite).slice(0, 10) : '';
    if (vistos.has(id) || !fin || fin < ini || fin > hoy) continue;
    if (excluidaDeCopiaCi((dependencias.get(r.dependencia_id) || {}).nombre)) continue;
    vistos.add(id);
    out.push(r);
  }
  return out.sort((a, b) => String(a.fecha_limite).slice(0, 10).localeCompare(String(b.fecha_limite).slice(0, 10)) || String(a.radicado || '').localeCompare(String(b.radicado || '')));
}

/* Script 69: ¿el error de PostgREST al reservar es porque la restricción de req_avisos aún no acepta 'copia_ci_vencido'
   (69 sin ejecutar)? Lo dice el código 23514 (check_violation) o el nombre de la restricción en el mensaje. */
export const faltaRestriccion69 = error =>
  !!error && (error.code === '23514' || /req_avisos_tipo_check/.test(`${error.message || ''} ${error.details || ''}`));

/**
 * Qué se envía hoy: los grupos por dependencia (vacío si el aviso va solo a Control Interno) y las listas de la copia a CI
 * (vacías si no hay correo del enlace): `copia` = vencen en exactamente 2 días hábiles; `copiaVencido` = vencidos sin
 * respuesta (script 69). `nota` explica por qué no sale nada, si es el caso.
 * Script 72 (resumen cada 5 días): `resumen` dice si hoy toca el resumen; si no toca, los vencidos y los respondidos NO van
 * (solo lo que vence en exactamente 2 días hábiles). La función lo pasa SIEMPRE (esDiaResumen); el valor por defecto
 * (true) solo deja las listas como antes del 72 para quien llame sin él.
 * @param {{elegidos: {previo: object[], vencido: object[], copiaCi: object[], copiaCiVencido?: object[]}, aDependencias: boolean, copiaCi: string, respondidos?: object[], resumen?: boolean}} p
 */
export function planEnvio({ elegidos, aDependencias, copiaCi, respondidos = [], resumen = true }) {
  const grupos = aDependencias ? porDependencia(elegidos) : new Map();
  const copia = copiaCi ? elegidos.copiaCi : [];
  const copiaVencido = copiaCi && resumen ? elegidos.copiaCiVencido || [] : [];
  const copiaRespondidos = copiaCi && resumen ? respondidos : [];
  let nota = '';
  if (!aDependencias && !copiaCi)
    nota = 'El aviso va solo al enlace de Control Interno y no hay correo del enlace en Configuración: no se envía nada.';
  else if (!aDependencias && !copia.length && !copiaVencido.length && !copiaRespondidos.length)
    nota = resumen
      ? 'El aviso va solo al enlace de Control Interno y hoy no hay requerimientos que venzan en exactamente 2 días hábiles ni vencidos ni respondidos para el resumen: no se envía nada.'
      : 'El aviso va solo al enlace de Control Interno y hoy no hay requerimientos que venzan en exactamente 2 días hábiles (hoy no toca el resumen de cada 5 días): no se envía nada.';
  return { grupos, copia, copiaVencido, copiaRespondidos, nota };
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
/*
 * Número de ORFEO de entrada de un requerimiento (pedido de Erika del 29-dic-2026). Sale de requerimientos.hist_key =
 * vigencia|orfeo_entrada|radicacion_ente|organismo (supabase/12_operativo_desde_historico.sql:65; mismo armado en 16, 58 y
 * 64): es el 2.º campo. Los registrados a mano en la app no tienen hist_key (null).
 *   * con al menos un dígito → «ORFEO 202641730103034122»
 *   * texto sin dígitos (p. ej. «correo electronico») → «ORFEO: sin número (correo electronico)»
 *   * sin hist_key, con menos campos o con el campo vacío → «ORFEO: sin registrar»
 */
export function orfeoDe(histKey) {
  if (histKey === null || histKey === undefined) return 'ORFEO: sin registrar';
  const partes = String(histKey).split('|');
  const v = partes.length > 1 ? partes[1].replace(/\s+/g, ' ').trim() : '';
  if (!v) return 'ORFEO: sin registrar';
  return /[0-9]/.test(v) ? `ORFEO ${corto(v, 60)}` : `ORFEO: sin número (${corto(v, 60)})`;
}
const cabeza = (entes, r) => `${entes.get(r.ente_id) || 'Ente de control'}, radicado ${corto(r.radicado, 60)}, ${orfeoDe(r.hist_key)}`;
const linea = entes => r => `${cabeza(entes, r)}: ${corto(r.asunto, 110)} (fecha límite ${fechaLarga(r.fecha_limite)})`;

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

const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
/* «vencido hace N días hábiles (M días calendario)», con diasVencido() */
export const textoVencido = (fin, hoy) => {
  const d = diasVencido(fin, hoy);
  return `vencido hace ${plural(d.habiles, 'día hábil', 'días hábiles')} (${plural(d.calendario, 'día calendario', 'días calendario')})`;
};
const lineaVencido = (entes, hoy) => r =>
  `${cabeza(entes, r)}: ${corto(r.asunto, 110)} (fecha límite ${fechaLarga(r.fecha_limite)}; ${textoVencido(r.fecha_limite, hoy)})`;
/* «respondido el 22 dic 2026 con radicado de respuesta 2026...»; sin radicado: «…, sin radicado de respuesta registrado» */
export const textoRespondido = r => {
  const orfeo = String(r.respuesta == null ? '' : r.respuesta).replace(/\s+/g, ' ').trim();
  const cuando = r.fecha_respuesta ? `respondido el ${fechaLarga(r.fecha_respuesta)}` : 'respondido (sin fecha de respuesta registrada)';
  return orfeo ? `${cuando} con radicado de respuesta ${corto(orfeo, 40)}` : `${cuando}, sin radicado de respuesta registrado`;
};
const lineaRespondido = entes => r =>
  `${cabeza(entes, r)}: ${corto(r.asunto, 110)} (fecha límite ${fechaLarga(r.fecha_limite)}; ${textoRespondido(r)})`;

/**
 * Copia al enlace de Control Interno, agrupada por dependencia (las que no tienen van en «Sin dependencia asignada»). Por
 * dependencia, dos partes: «Vencen en 2 días hábiles» (los que vencen en exactamente 2 días hábiles) y «Vencidos sin
 * respuesta» (script 69; del más antiguo al más reciente, con los días que lleva vencido cada uno) y «Ya respondidos»
 * (29-dic-2026 noche; con su radicado de respuesta). Un solo correo al día. Sin respondidos, el correo es EXACTAMENTE el de
 * antes (la prueba lo compara); sin vencidos ni respondidos, el mismo de antes del 69.
 * Script 72 (resumen cada 5 días, Erika 30-dic-2026): con `resumen` true y vencidos o respondidos, el correo es el RESUMEN
 * (otro asunto e introducción: los vencidos siguen apareciendo en cada resumen mientras no tengan respuesta; los respondidos
 * son los del resumen anterior para acá; `proximo` = fecha del próximo resumen). Con `resumen` false (por defecto), el
 * correo es EXACTAMENTE el de antes del 72 (la prueba lo compara).
 * @param {{requerimientos: object[], vencidos?: object[], respondidos?: object[], dependencias: Map, entes: Map, sitio: string, hoy: string, aDependencias?: boolean, resumen?: boolean, proximo?: string}} p
 */
export function armarCopiaCi({ requerimientos, vencidos = [], respondidos = [], dependencias, entes, sitio, hoy, aDependencias = true, resumen = false, proximo = '' }) {
  if (resumen && (vencidos.length || respondidos.length))
    return armarResumenCi({ requerimientos, vencidos, respondidos, dependencias, entes, sitio, hoy, aDependencias, proximo });
  const nombreDe = r => (dependencias.get(r.dependencia_id) || {}).nombre || 'Sin dependencia asignada';
  const grupos = new Map();
  const de = nombre => (grupos.has(nombre) ? grupos.get(nombre) : grupos.set(nombre, { previo: [], vencido: [], respondido: [] }).get(nombre));
  for (const r of requerimientos) de(nombreDe(r)).previo.push(r);
  const ordenados = [...vencidos].sort((a, b) => String(a.fecha_limite).slice(0, 10).localeCompare(String(b.fecha_limite).slice(0, 10)));
  for (const r of ordenados) de(nombreDe(r)).vencido.push(r);
  const respOrden = [...respondidos].sort((a, b) => String(a.fecha_limite).slice(0, 10).localeCompare(String(b.fecha_limite).slice(0, 10)));
  for (const r of respOrden) de(nombreDe(r)).respondido.push(r);
  const conVencidos = vencidos.length > 0, conRespondidos = respondidos.length > 0;
  const bloques = [];
  for (const [nombre, g] of [...grupos].sort((a, b) => a[0].localeCompare(b[0], 'es'))) {
    if (!conVencidos && !conRespondidos) {
      bloques.push({ titulo: `${nombre} (${g.previo.length})`, filas: g.previo.map(linea(entes)) });
      continue;
    }
    if (g.previo.length) bloques.push({ titulo: `${nombre} · Vencen en ${HABILES_ANTES} días hábiles (${g.previo.length})`, filas: g.previo.map(linea(entes)) });
    if (g.vencido.length) bloques.push({ titulo: `${nombre} · Vencidos sin respuesta (${g.vencido.length})`, filas: g.vencido.map(lineaVencido(entes, hoy)) });
    if (g.respondido.length) bloques.push({ titulo: `${nombre} · Ya respondidos (${g.respondido.length})`, filas: g.respondido.map(lineaRespondido(entes)) });
  }
  const destino = aDependencias ? 'A cada dependencia se le envió el aviso.' : 'Por ahora este aviso se envía solo a usted: las dependencias no lo reciben.';
  let intro;
  if (!conRespondidos) {
    /* Solo vencidos: sin la parte «vencen dentro de 2 días hábiles (0)» (validación del PR #282) */
    const partes = requerimientos.length
      ? `los requerimientos de entes de control que vencen dentro de ${HABILES_ANTES} días hábiles (${requerimientos.length}) y los que ya se vencieron sin respuesta registrada (${vencidos.length})`
      : `los requerimientos de entes de control que ya se vencieron sin respuesta registrada (${vencidos.length})`;
    intro = conVencidos
      ? `Para su seguimiento, con corte al ${fechaLarga(hoy)}, le enviamos por dependencia ${partes}, con los días que lleva vencido cada uno. Cada vencido se le informa una sola vez. ` + destino
      : `Para su seguimiento, estos requerimientos de entes de control vencen dentro de ${HABILES_ANTES} días hábiles, con corte al ${fechaLarga(hoy)}. ` + destino;
  } else {
    const items = [];
    if (requerimientos.length) items.push(`los que vencen dentro de ${HABILES_ANTES} días hábiles (${requerimientos.length})`);
    if (conVencidos) items.push(`los que ya se vencieron sin respuesta registrada (${vencidos.length}), con los días que lleva vencido cada uno`);
    items.push(`los que ya tienen respuesta, con su radicado de respuesta (${respondidos.length})`);
    const lista = items.length === 1 ? items[0] : items.slice(0, -1).join('; ') + '; y ' + items[items.length - 1];
    intro = `Para su seguimiento, con corte al ${fechaLarga(hoy)}, le enviamos por dependencia los requerimientos de entes de control: ${lista}. Cada caso se le informa una sola vez. ` + destino;
  }
  const parrafos = ['Respetado(a) enlace de Control Interno:', intro];
  const cierre = `El estado de cada caso se puede consultar en la aplicación Control de Entes${sitio ? ' (' + sitio + ')' : ''}.`;
  /* Asunto corto y sin tildes (denomailer) */
  let asunto;
  if (!conRespondidos)
    asunto = !conVencidos
      ? 'Copia: requerimientos que vencen en 2 dias habiles'
      : requerimientos.length ? 'Copia: requerimientos por vencer y vencidos' : 'Copia: requerimientos vencidos sin respuesta';
  else {
    const p = [...(requerimientos.length ? ['por vencer'] : []), ...(conVencidos ? ['vencidos'] : []), 'respondidos'];
    asunto = 'Copia: requerimientos ' + (p.length === 1 ? p[0] : p.slice(0, -1).join(', ') + ' y ' + p[p.length - 1]);
  }
  return { asunto, texto: texto(parrafos, bloques, cierre), html: html(parrafos, bloques, cierre), n: requerimientos.length + vencidos.length + respondidos.length };
}

/**
 * RESUMEN CADA 5 DÍAS a Control Interno (script 72; decisión de Erika del 30-dic-2026). Un solo correo con, por dependencia:
 * «Vencen en 2 días hábiles» (si ese día también hay), «Vencidos sin respuesta» (TODOS los abiertos vencidos de la ventana
 * del mes, en cada resumen mientras no tengan respuesta) y «Ya respondidos» (los que se respondieron desde el resumen anterior,
 * con su radicado de respuesta). Si una de las dos partes del resumen está vacía, el correo lo dice. Asunto solo ASCII.
 */
export function armarResumenCi({ requerimientos, vencidos = [], respondidos = [], dependencias, entes, sitio, hoy, aDependencias = true, proximo = '' }) {
  const nombreDe = r => (dependencias.get(r.dependencia_id) || {}).nombre || 'Sin dependencia asignada';
  const grupos = new Map();
  const de = nombre => (grupos.has(nombre) ? grupos.get(nombre) : grupos.set(nombre, { previo: [], vencido: [], respondido: [] }).get(nombre));
  const porFecha = l => [...l].sort((a, b) => String(a.fecha_limite).slice(0, 10).localeCompare(String(b.fecha_limite).slice(0, 10)));
  for (const r of requerimientos) de(nombreDe(r)).previo.push(r);
  for (const r of porFecha(vencidos)) de(nombreDe(r)).vencido.push(r);
  for (const r of porFecha(respondidos)) de(nombreDe(r)).respondido.push(r);
  const bloques = [];
  for (const [nombre, g] of [...grupos].sort((a, b) => a[0].localeCompare(b[0], 'es'))) {
    if (g.previo.length) bloques.push({ titulo: `${nombre} · Vencen en ${HABILES_ANTES} días hábiles (${g.previo.length})`, filas: g.previo.map(linea(entes)) });
    if (g.vencido.length) bloques.push({ titulo: `${nombre} · Vencidos sin respuesta (${g.vencido.length})`, filas: g.vencido.map(lineaVencido(entes, hoy)) });
    if (g.respondido.length) bloques.push({ titulo: `${nombre} · Ya respondidos (${g.respondido.length})`, filas: g.respondido.map(lineaRespondido(entes)) });
  }
  const destino = aDependencias ? 'A cada dependencia se le envió el aviso.' : 'Por ahora este aviso se envía solo a usted: las dependencias no lo reciben.';
  const parrafos = [
    'Respetado(a) enlace de Control Interno:',
    `Este es el resumen que la aplicación le envía cada ${DIAS_RESUMEN} días, con corte al ${fechaLarga(hoy)}, agrupado por dependencia. ` +
      `Trae los requerimientos de entes de control vencidos que siguen sin respuesta registrada (${vencidos.length}), con los días que lleva vencido cada uno; ` +
      `aparecen en cada resumen mientras no tengan respuesta. También trae los que se respondieron desde el resumen anterior (${respondidos.length}), con su radicado de respuesta.` +
      (requerimientos.length ? ` Además, los que vencen dentro de ${HABILES_ANTES} días hábiles (${requerimientos.length}).` : '') +
      ' ' + destino,
  ];
  if (!vencidos.length) parrafos.push('No hay requerimientos vencidos sin respuesta en este periodo.');
  if (!respondidos.length) parrafos.push('Desde el resumen anterior no se registraron respuestas de requerimientos vencidos.');
  if (fechaResumen(proximo)) parrafos.push(`El próximo resumen saldrá el ${fechaLarga(proximo)}.`);
  const cierre = `El estado de cada caso se puede consultar en la aplicación Control de Entes${sitio ? ' (' + sitio + ')' : ''}.`;
  /* Asunto corto y SOLO ASCII (denomailer 1.6.0 rompe asuntos largos con tildes; incidente del 30-dic-2026) */
  const p = [...(requerimientos.length ? ['por vencer'] : []), ...(vencidos.length ? ['vencidos'] : []), ...(respondidos.length ? ['respondidos'] : [])];
  const asunto = 'Resumen cada 5 dias: requerimientos ' + (p.length === 1 ? p[0] : p.slice(0, -1).join(', ') + ' y ' + p[p.length - 1]);
  return { asunto, texto: texto(parrafos, bloques, cierre), html: html(parrafos, bloques, cierre), n: requerimientos.length + vencidos.length + respondidos.length };
}
