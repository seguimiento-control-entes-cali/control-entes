// Histórico de radicados de todas las vigencias cargadas (Excel consolidados). Copia de la 2.x:
// src/js/10-historico-y-directorio-datos.js (OPO_NAMES, histFromDb, habilesEntre, aplicarCierre, scopeOrg, maskPII)
// y src/js/09-cumplimiento-e-historico.js
// (OPO_PILL, histFiltered, renderHist, histCsv). Paridad comprobada en pruebas/paridad-historico.test.ts.
import { claveOrganismo } from './directorio';
import { contarHabiles, esHabil } from './dias-habiles';
import { formatoCorto, sumarDias, type FechaISO } from './fechas';
import type { Rol } from './roles';

/** Oportunidad de la respuesta, en el mismo orden de la 2.x (el número es el índice). */
export const NOMBRE_OPORTUNIDAD = [
  'A tiempo',
  'Tardía',
  'Sin respuesta (vencida)',
  'Pendiente en término',
  'Respondida (sin fecha para medir)',
  'No requiere respuesta'
] as const;
export const PILDORA_OPORTUNIDAD: readonly (readonly ['verde' | 'amarillo' | 'rojo' | 'neutral', string])[] =
  [
    ['verde', 'A TIEMPO'],
    ['amarillo', 'TARDÍA'],
    ['rojo', 'SIN RESPUESTA'],
    ['neutral', 'PENDIENTE'],
    ['neutral', 'SIN FECHA'],
    ['neutral', 'NO REQUIERE']
  ];

/** Píldora (color y texto) de un estado de oportunidad. */
export function pildoraDe(opo: number): readonly ['verde' | 'amarillo' | 'rojo' | 'neutral', string] {
  return PILDORA_OPORTUNIDAD[opo] ?? ['neutral', '—'];
}

/** Una fila del histórico con los mismos campos cortos de la 2.x (HIST.rows). */
export interface RadicadoHistorico {
  i: number;
  v: number;
  rad: string | null;
  ente: string;
  orfE: string | null;
  rec: FechaISO | null;
  org: string;
  niv: string;
  asu: string | null;
  term: number | null;
  fmax: FechaISO | null;
  orfR: string | null;
  fresp: FechaISO | null;
  /** 1 sí, 0 no, 2 no aplica. */
  resp: 0 | 1 | 2;
  /** Índice de NOMBRE_OPORTUNIDAD. */
  opo: number;
  ret: number | null;
  tiem: number | null;
  cerradaApp?: boolean;
  /**
   * Registrado a mano en la app (tabla requerimientos, sin hist_key) y no llegó en el Excel de control: entra en el
   * histórico y en los informes (decisión de Erika, 27-dic-2026). El backend la envía siempre (false en las del Excel).
   */
  regApp?: boolean;
}

/** Fila tal como llega de public.historico_requerimientos. */
export interface FilaHistoricoBD {
  vigencia: number;
  radicacion_ente: string | null;
  ente: string | null;
  orfeo_entrada: string | null;
  fecha_recibo: string | null;
  organismo: string;
  tipo_organismo: string | null;
  asunto: string | null;
  termino_dias_habiles: number | null;
  fecha_maxima: string | null;
  orfeo_respuesta: string | null;
  fecha_respuesta: string | null;
  respondio: string | null;
  oportunidad: string;
  retraso_dias_habiles: number | null;
  dias_habiles_responder: number | null;
}

/** histFromDb de la 2.x: convierte las filas de la base y calcula la fecha de corte. */
export function desdeBaseDeDatos(lista: readonly FilaHistoricoBD[]): {
  filas: RadicadoHistorico[];
  corte: string;
} {
  const filas = lista.map((r, i) => ({
    i,
    v: r.vigencia,
    rad: r.radicacion_ente,
    ente: r.ente || '—',
    orfE: r.orfeo_entrada,
    rec: r.fecha_recibo,
    org: r.organismo,
    niv: r.tipo_organismo || '',
    asu: r.asunto,
    term: r.termino_dias_habiles,
    fmax: r.fecha_maxima,
    orfR: r.orfeo_respuesta,
    fresp: r.fecha_respuesta,
    resp: (r.respondio === 'Sí' ? 1 : r.respondio === 'No' ? 0 : 2) as 0 | 1 | 2,
    opo: Math.max(0, (NOMBRE_OPORTUNIDAD as readonly string[]).indexOf(r.oportunidad)),
    ret: r.retraso_dias_habiles,
    tiem: r.dias_habiles_responder
  }));
  return { filas, corte: fechaDeCorte(filas) };
}

/** La fecha más reciente entre recibos y respuestas (corte de los datos). */
export function fechaDeCorte(filas: readonly RadicadoHistorico[]): string {
  let corte = '';
  for (const r of filas) for (const d of [r.fresp, r.rec]) if (d && d > corte) corte = d;
  return String(corte).slice(0, 10);
}

/** Días hábiles entre dos fechas, sin contar la inicial (habilesEntre de la 2.x). Mismo resultado que contar día
 * por día (pruebas/dias-habiles-rapido.test.ts), pero sin recorrer cada día cuando las fechas son válidas. */
export function habilesEntre(a: FechaISO, b: FechaISO): number {
  const rapido = contarHabiles(a, b);
  if (rapido !== null) return rapido;
  return habilesDiaPorDia(a, b);
}

/** Conteo día por día de la 2.x (respaldo para fechas que no son días reales y referencia de las pruebas). */
export function habilesDiaPorDia(a: FechaISO, b: FechaISO): number {
  let d = String(a).slice(0, 10),
    n = 0;
  const f = String(b).slice(0, 10);
  while (d < f) {
    d = sumarDias(d, 1);
    if (esHabil(d)) n++;
  }
  return n;
}

/** Llave que une un radicado del histórico con su cierre hecho en la app (rowKey de la 2.x). */
export const llaveRadicado = (r: Pick<RadicadoHistorico, 'v' | 'orfE' | 'rad' | 'org'>) =>
  [r.v, r.orfE || '', r.rad || '', r.org].join('|');

/** aplicarCierre de la 2.x: un cierre registrado en la app actualiza la respuesta del radicado del histórico. */
export function aplicarCierre(r: RadicadoHistorico, fecha: FechaISO, orfeo: string): RadicadoHistorico {
  const n: RadicadoHistorico = { ...r, fresp: fecha, orfR: orfeo, resp: 1, cerradaApp: true };
  if (r.fmax) {
    n.opo = fecha <= r.fmax ? 0 : 1;
    n.ret = n.opo === 1 ? habilesEntre(r.fmax, fecha) : null;
  } else n.opo = 4;
  if (r.rec) n.tiem = habilesEntre(r.rec, fecha);
  return n;
}

/** Aplica los cierres de la app (solo a radicados sin respuesta o pendientes, como la 2.x). */
export function aplicarCierres(
  filas: readonly RadicadoHistorico[],
  cierres: readonly { hist_key: string; fecha_cierre: string; orfeo_salida: string }[]
): RadicadoHistorico[] {
  const m = new Map(cierres.map(c => [c.hist_key, c]));
  return filas.map(r => {
    const c = m.get(llaveRadicado(r));
    return c && (r.opo === 2 || r.opo === 3)
      ? aplicarCierre(r, String(c.fecha_cierre).slice(0, 10), c.orfeo_salida)
      : r;
  });
}

// ---------- Estados a la fecha de hoy y requerimientos registrados en la app (decisión de Erika, 27-dic-2026) ----------
/**
 * Lo que la lectura del histórico entrega a las pantallas: las filas, el corte del Excel de control (la fecha más
 * reciente de recibo o respuesta en lo cargado; referencia) y la fecha de hoy en Colombia (public.hoy_colombia) a la
 * que se calcularon los estados de los abiertos.
 */
export interface HistoricoAlDia {
  filas: RadicadoHistorico[];
  corte: string;
  hoy?: string;
}

/** Un requerimiento registrado a mano en la app (requerimientos con hist_key nulo), con los nombres de su catálogo. */
export interface RequerimientoManual {
  radicado: string;
  vigencia: number;
  ente: string | null;
  dependencia: string | null;
  asunto: string;
  fecha_radicacion: FechaISO;
  fecha_limite: FechaISO;
  estado: 'abierto' | 'cerrado';
  fecha_cierre: FechaISO | null;
  orfeo_salida: string | null;
}

/** Radicado para comparar el Excel con lo registrado en la app: sin espacios y en mayúsculas. */
export const radicadoComparable = (s: string | null | undefined) =>
  String(s ?? '')
    .replace(/\s+/g, '')
    .toUpperCase();

/**
 * Estado de un radicado ABIERTO a la fecha de hoy: «Sin respuesta (vencida)» si su fecha máxima ya pasó, si no
 * «Pendiente en término», con el retraso en días hábiles hasta hoy (la misma cuenta del Excel de control,
 * excel-control/lectura.ts, con hoy en lugar de la fecha de corte). Los cerrados, los respondidos y los que no tienen
 * fecha máxima no cambian.
 */
export function alDiaDeHoy(r: RadicadoHistorico, hoy: FechaISO): RadicadoHistorico {
  if (r.cerradaApp || !r.fmax || (r.opo !== 2 && r.opo !== 3)) return r;
  const opo = r.fmax < hoy ? 2 : 3;
  const ret = opo === 2 ? habilesEntre(r.fmax, hoy) : null;
  return opo === r.opo && ret === r.ret ? r : { ...r, opo, ret };
}

/**
 * Completa el histórico (ya con los cierres por hist_key) con lo registrado a mano en la app y calcula a HOY el estado
 * de todos los abiertos. Regla de unión, por número de radicado (radicadoComparable):
 * 1. Si el radicado del requerimiento coincide con el ORFEO de entrada o el radicado del ente de alguna fila del
 *    Excel, NO se agrega otra fila (sin doble conteo): manda el Excel en los datos; si el Excel lo tiene abierto y en
 *    la app ya se cerró, se le aplica ese cierre (aplicarCierre, como los cierres por hist_key).
 * 2. Si no coincide, entra como una fila más (regApp) al final, con i a continuación: ORFEO de entrada = radicado,
 *    organismo escrito como en el Excel si alguna fila tiene la misma dependencia (claveOrganismo; así lo ve su
 *    secretario o enlace), estado a tiempo o tardía si se cerró, vencida o pendiente a hoy si sigue abierto.
 * El corte sigue siendo el del Excel (las filas de la app no lo mueven).
 */
/** Fecha a la que están calculados los estados (hoy) o, si la lectura no la trae, el corte del Excel. */
export const fechaDeEstados = (d: { corte: string; hoy?: string } | undefined) => d?.hoy || d?.corte || '';
/**
 * «estados al 27/12/2026 · último Excel: corte 15/12/2026» (en minúscula; con mayuscula, la primera letra en
 * mayúscula). Si no hay fecha de hoy o es la misma del corte, solo «corte 15/12/2026».
 */
export function textoFechasHistorico(d: { corte: string; hoy?: string } | undefined, mayuscula = false) {
  const t =
    d?.hoy && d.hoy !== d.corte
      ? 'estados al ' + formatoCorto(d.hoy) + ' · último Excel: corte ' + formatoCorto(d.corte)
      : 'corte ' + formatoCorto(d?.corte ?? '');
  return mayuscula ? t.charAt(0).toUpperCase() + t.slice(1) : t;
}

export function completarHistorico(
  base: { filas: readonly RadicadoHistorico[]; corte: string },
  manuales: readonly RequerimientoManual[],
  hoy: FechaISO
): HistoricoAlDia {
  const porRadicado = new Map<string, RequerimientoManual>();
  for (const m of manuales) porRadicado.set(radicadoComparable(m.radicado), m);
  const enExcel = new Set<string>();
  const filas = base.filas.map(r => {
    const claves = [radicadoComparable(r.orfE), radicadoComparable(r.rad)].filter(Boolean);
    let n = r;
    for (const k of claves) {
      enExcel.add(k);
      const m = porRadicado.get(k);
      if (m && m.estado === 'cerrado' && m.fecha_cierre && !n.cerradaApp && (n.opo === 2 || n.opo === 3))
        n = aplicarCierre(n, m.fecha_cierre, m.orfeo_salida ?? '');
    }
    return alDiaDeHoy(n, hoy);
  });
  const corte = fechaDeCorte(filas);
  const organismos = new Map<string, { org: string; niv: string }>();
  for (const r of base.filas) {
    const k = claveOrganismo(r.org);
    if (!organismos.has(k)) organismos.set(k, { org: r.org, niv: r.niv });
  }
  // i = posición en la lista completa (las del Excel ocupan 0..n-1): las de la app van a continuación
  let i = filas.length;
  for (const m of manuales) {
    if (enExcel.has(radicadoComparable(m.radicado))) continue;
    const dep = m.dependencia ?? '';
    const o = organismos.get(claveOrganismo(dep)) ?? { org: dep, niv: '' };
    const cerrado = m.estado === 'cerrado' && !!m.fecha_cierre;
    const fila: RadicadoHistorico = {
      i: i++,
      v: m.vigencia,
      rad: null,
      ente: m.ente || '—',
      orfE: m.radicado,
      rec: m.fecha_radicacion,
      org: o.org,
      niv: o.niv,
      asu: m.asunto,
      term: null,
      fmax: m.fecha_limite,
      orfR: cerrado ? m.orfeo_salida : null,
      fresp: cerrado ? m.fecha_cierre : null,
      resp: cerrado ? 1 : 0,
      opo: 3,
      ret: null,
      tiem: null,
      cerradaApp: cerrado,
      regApp: true
    };
    filas.push(
      cerrado ? aplicarCierre(fila, m.fecha_cierre ?? '', m.orfeo_salida ?? '') : alDiaDeHoy(fila, hoy)
    );
  }
  return { filas, corte, hoy };
}

/**
 * Organismo que ve un secretario o un enlace (scopeOrg de la 2.x): el nombre de su dependencia escrito como en el
 * histórico. null = ve todo (supervisión). Sin dependencia: un valor que no coincide con ninguna fila.
 */
export function alcanceOrganismo(
  rol: Rol,
  nombreDependencia: string | null,
  filas: readonly RadicadoHistorico[]
) {
  if (rol !== 'secretario' && rol !== 'enlace') return null;
  if (!nombreDependencia) return '\u0000sin-dependencia';
  const k = claveOrganismo(nombreDependencia);
  return filas.find(r => claveOrganismo(r.org) === k)?.org ?? nombreDependencia;
}

export interface FiltroHistorico {
  q: string;
  vig: string;
  ente: string;
  org: string;
  opo: string;
}
/** histFiltered de la 2.x. */
export function filtrarHistorico(
  filas: readonly RadicadoHistorico[],
  f: FiltroHistorico
): RadicadoHistorico[] {
  const q = f.q.toLowerCase().trim();
  return filas.filter(
    r =>
      (f.vig === 'todas' || r.v === +f.vig) &&
      (!f.ente || r.ente === f.ente) &&
      (!f.org || r.org === f.org) &&
      (f.opo === '' || r.opo === +f.opo) &&
      (!q ||
        [r.rad, r.orfE, r.orfR, r.asu, r.org, r.ente].some(x =>
          String(x || '')
            .toLowerCase()
            .includes(q)
        ))
  );
}

export const POR_PAGINA = 100;

export const textoRespondio = (v: number) => (v === 1 ? 'Sí' : v === 0 ? 'No' : '—');
export const textoTardia = (opo: number) =>
  opo === 5 ? '—' : opo === 1 ? 'Sí' : opo === 0 || opo === 2 ? 'No' : '—';

/** Oculta cédulas y nombres de particulares en el asunto (maskPII de la 2.x, Ley 1581 de 2012). */
export function ocultarDatosPersonales(s0: string | null | undefined): string {
  let s = String(s0 == null ? '' : s0);
  s = s.replace(
    /\b(?:C\.?\s?C\.?|c[eé]dula|PPT|T\.?\s?I\.?|NUIP)\s*[:.]?\s*(?:No\.?|N[°º.]|#)?\s*[:.]?\s*[\d.-]{5,}/gi,
    '[documento reservado]'
  );
  const TRIG =
    /^(favor|peticionari[oa]|se[ñn]or[a]?|sr[a]?|estudiantes?|joven|ni[ñn][oa]|menor|ciudadan[oa]|accionante|solicitante|quejos[oa]|denunciante|usuari[oa]|paciente|se[ñn]or\(a\))$/i;
  const NAME = /^[A-ZÁÉÍÓÚÑ][A-Za-zÁÉÍÓÚÑáéíóúñ'.-]+$/,
    CONN = /^(de|del|la|las|los|y|e)$/i;
  const parts = s.split(/(\s+)/),
    out: string[] = [];
  let i = 0;
  while (i < parts.length) {
    const w = parts[i] as string,
      bare = w.replace(/[:.,;()]/g, '');
    out.push(w);
    i++;
    if (w.trim() && TRIG.test(bare)) {
      let j = i,
        names = 0,
        last = -1;
      while (j < parts.length) {
        const t = parts[j] as string;
        if (!t.trim()) {
          j++;
          continue;
        }
        const tb = t.replace(/[,;:]$/, '');
        if (names === 0 && CONN.test(tb) && /^favor$/i.test(bare)) {
          j++;
          continue;
        }
        if (NAME.test(tb) && !/^(Contralor|Personer|Procurad|Defensor|Alcald|Secretar)/i.test(tb)) {
          names++;
          last = j;
          j++;
          if (names >= 6 || /[,;]$/.test(t)) break;
          continue;
        }
        if (names > 0 && CONN.test(tb) && j + 1 < parts.length) {
          j++;
          continue;
        }
        break;
      }
      if (names > 0) {
        out.push(' [nombre reservado]');
        i = last + 1;
      }
    }
  }
  return out.join('').replace(/(\[nombre reservado\])\s*[\d.-]{6,}\.*/g, '$1');
}

/** Filas del CSV historico_requerimientos.csv (acción histCsv de la 2.x). */
export function filasCsvHistorico(lista: readonly RadicadoHistorico[]): unknown[][] {
  return [
    [
      'Vigencia',
      'N.º radicación ente',
      'Ente',
      'ORFEO entrada',
      'Fecha recibo',
      'Organismo',
      'Asunto',
      'Término (días hábiles)',
      'Fecha máxima',
      'ORFEO respuesta',
      'Fecha respuesta',
      '¿Respondió?',
      '¿Tardía?',
      'Oportunidad',
      'Retraso (días hábiles)'
    ],
    ...lista.map(r => [
      r.v,
      r.rad,
      r.ente,
      r.orfE,
      r.rec,
      r.org,
      ocultarDatosPersonales(r.asu),
      r.term,
      r.fmax,
      r.orfR,
      r.fresp,
      r.resp === 1 ? 'Sí' : r.resp === 0 ? 'No' : 'No aplica',
      r.opo === 1 ? 'Sí' : r.opo === 5 ? 'No aplica' : 'No',
      pildoraDe(r.opo)[1],
      r.ret
    ])
  ];
}

export { formatoCorto };
