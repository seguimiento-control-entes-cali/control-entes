// «Cerrar con ORFEO» (script 70; decisión de Erika del 29-dic-2026): la Super administradora pega una lista copiada de
// ORFEO o de Excel con dos columnas, el ORFEO de entrada y el radicado ORFEO de respuesta (y, si quiere, la fecha de la
// respuesta). Este lector solo arma las líneas y marca lo que está mal escrito; quién puede, si el requerimiento existe,
// si sigue abierto y si la respuesta ya se usó lo decide la base (revisar_cierre_orfeo), que repite cada revisión.

/**
 * Una línea para la base: {entrada o id, salida, fecha?} (los mismos nombres de revisar_cierre_orfeo). La lista pegada
 * trae el ORFEO de entrada; el detalle de un requerimiento manda su id.
 */
export interface LineaOrfeo {
  entrada?: string;
  id?: string;
  salida: string;
  fecha?: string;
}

/** Lo que el lector entendió de cada renglón pegado; `error` = por qué no se envía. */
export interface LineaLeida {
  renglon: number;
  texto: string;
  linea: LineaOrfeo | null;
  error: string | null;
}

/** Igual que la base: el radicado de respuesta son de 10 a 20 dígitos (requerimientos_cierre_ok, 01_schema.sql). */
export const SALIDA_ORFEO = /^\d{10,20}$/;
/** Tope de líneas por llamado, el mismo de la base (500). */
export const MAXIMO_LINEAS_ORFEO = 500;

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;
const DMA = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/;

/** Fecha AAAA-MM-DD, DD/MM/AAAA o DD-MM-AAAA a AAAA-MM-DD; null si no es una fecha real. */
export function fechaIso(texto: string): string | null {
  let a: number, m: number, d: number;
  const iso = ISO.exec(texto);
  const dma = DMA.exec(texto);
  if (iso) [a, m, d] = [Number(iso[1]), Number(iso[2]), Number(iso[3])];
  else if (dma) [d, m, a] = [Number(dma[1]), Number(dma[2]), Number(dma[3])];
  else return null;
  const f = new Date(Date.UTC(a, m - 1, d));
  if (f.getUTCFullYear() !== a || f.getUTCMonth() !== m - 1 || f.getUTCDate() !== d) return null;
  return `${a}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/**
 * Lee la lista pegada. Separadores: tabulador (lo que copia Excel), «;», «,» o espacios. Se ignoran los renglones
 * vacíos, los que empiezan con «#» y un encabezado sin dígitos (p. ej. «ORFEO entrada  Radicado respuesta»). Marca:
 * falta la respuesta, respuesta mal escrita, fecha mal escrita, columnas de más y repetidos (entrada o respuesta).
 */
export function leerListaPegada(texto: string): LineaLeida[] {
  const salida: LineaLeida[] = [];
  const entradas = new Set<string>();
  const respuestas = new Set<string>();
  texto.split(/\r?\n/).forEach((crudo, i) => {
    const t = crudo.trim();
    if (!t || t.startsWith('#')) return;
    if (!/\d/.test(t)) return; // encabezado
    const campos = t
      .split(/[\t;,]+|\s+/)
      .map(c => c.trim())
      .filter(Boolean);
    const leida = (linea: LineaOrfeo | null, error: string | null) =>
      salida.push({ renglon: i + 1, texto: t, linea, error });
    if (campos.length > 3)
      return leida(null, 'Tiene más de tres columnas: deje entrada, respuesta y (si quiere) fecha.');
    const [entrada, resp, fecha] = campos;
    if (!entrada || !resp) return leida(null, 'Falta el radicado de respuesta.');
    if (!SALIDA_ORFEO.test(resp))
      return leida(null, 'El radicado de respuesta debe tener de 10 a 20 números.');
    let fechaLimpia: string | undefined;
    if (fecha !== undefined) {
      const f = fechaIso(fecha);
      if (!f) return leida(null, 'La fecha debe ser AAAA-MM-DD o DD/MM/AAAA.');
      fechaLimpia = f;
    }
    if (entradas.has(entrada)) return leida(null, 'ORFEO de entrada repetido en la lista.');
    if (respuestas.has(resp)) return leida(null, 'Radicado de respuesta repetido en la lista.');
    entradas.add(entrada);
    respuestas.add(resp);
    leida(fechaLimpia ? { entrada, salida: resp, fecha: fechaLimpia } : { entrada, salida: resp }, null);
  });
  return salida;
}

// ---------- Lo que responde la base (script 70) ----------
export type EstadoLineaOrfeo =
  | 'lista'
  | 'no_encontrado'
  | 'ya_cerrado'
  | 'ambiguo'
  | 'incompleta'
  | 'salida_mal_escrita'
  | 'repetido'
  | 'salida_repetida'
  | 'salida_usada'
  | 'fecha_invalida';

export interface LineaRevisada {
  linea: number;
  entrada: string;
  salida: string;
  fecha: string | null;
  estado: EstadoLineaOrfeo;
  detalle: string;
  id: string | null;
  radicado: string | null;
  vigencia: number | null;
  ente: string | null;
  dependencia: string | null;
  asunto: string | null;
}

export interface RevisionCierreOrfeo {
  revisadas: number;
  validas: number;
  hoy: string;
  lineas: LineaRevisada[];
}

export interface CierreOrfeoHecho {
  cerrados: number;
  requerimientos: {
    linea: number;
    id: string;
    radicado: string;
    entrada: string;
    salida: string;
    fecha: string;
  }[];
}

/** Texto corto para la columna «¿Se puede cerrar?». */
export const ESTADO_LINEA_ORFEO: Record<EstadoLineaOrfeo, string> = {
  lista: 'Sí',
  no_encontrado: 'No encontrado',
  ya_cerrado: 'Ya cerrado',
  ambiguo: 'Hay varios abiertos con ese ORFEO',
  incompleta: 'Incompleta',
  salida_mal_escrita: 'Respuesta mal escrita',
  repetido: 'Repetido en la lista',
  salida_repetida: 'Respuesta repetida en la lista',
  salida_usada: 'La respuesta ya cierra otro requerimiento',
  fecha_invalida: 'Fecha no válida'
};

/** Asunto corto para la tabla de vista previa. */
export const asuntoCorto = (a: string | null, max = 60) =>
  !a ? '' : a.length > max ? a.slice(0, max - 1).trimEnd() + '…' : a;
