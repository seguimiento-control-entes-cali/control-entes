// Formato PM_01 CGSC con el DISEÑO OFICIAL: se parte de la plantilla de la Contraloría (plantillas/, preparada con
// scripts/preparar-plantilla-cgsc.mjs) y solo se escriben los datos. Así el archivo conserva estilos, logo,
// comentarios, listas desplegables y protección, que SheetJS no sabe escribir.
// Los valores salen de hojaPM01 (planes-exportar.ts), que ya los pone en las mismas celdas de la plantilla.
import type * as XLSX from 'xlsx';

type SheetJS = typeof XLSX;
type Hoja = XLSX.WorkSheet;

/** Estilos (índices de cellXfs) de las filas de datos de la plantilla (fila 13), columnas B a S. */
const ESTILO_FILA: Record<number, number> = {
  1: 30, // B N° hallazgo
  2: 33, // C descripción
  3: 64, // D connotación
  4: 28, // E macroproceso
  5: 33, // F acción
  6: 33, // G meta
  7: 33, // H fuente
  8: 33, // I lugar
  9: 10, // J fecha de terminación (dd/mm/aaaa)
  10: 10, // K responsable
  11: 33, // L avance
  12: 15, // M cumplimiento
  13: 15, // N efectividad
  14: 29, // O estado
  15: 16, // P dirección técnica
  16: 16, // Q observación seguimiento
  17: 10 // R fecha de corte (dd/mm/aaaa); S (% de avance) usa un estilo nuevo con formato 0%
};
/** Anchos de la plantilla (A … S), para calcular el alto de cada fila. */
const ANCHO = [1, 13, 53, 25, 34, 34, 11, 18, 15, 15, 32, 38, 16, 16, 23, 21, 42, 30, 12];
/**
 * Bloque oficial de firmas de la plantilla (versión del 24-feb-2025), filas 41 a 46:
 * 41 espacio para la firma · 42 raya (B42) donde va el NOMBRE del representante legal · 43 rótulo B43:C43
 * 44 espacio · 45 raya B45:C45 donde va el NOMBRE del ordenador del gasto · 46 rótulo B46:C46.
 * Se conserva tal cual (estilos, alturas y uniones) y se baja debajo de la última fila del plan.
 */
export const FILAS_FIRMAS = { desde: 41, hasta: 46, nombreRepresentante: 42, nombreOrdenador: 45 } as const;
/** Rótulos oficiales de las dos firmas (celdas B43 y B46 de la plantilla), sin el salto de línea final de B43. */
export const ROTULO_FIRMA_REPRESENTANTE =
  'Nombre y firma del representante legal del sujeto de la Vigilancia y Control Fiscal';
export const ROTULO_FIRMA_ORDENADOR =
  'Nombre y firma del ordenador del gasto del organismo, secretaría, unidad, departamento, entidad o Anexidad';
/** Nombres que se escriben encima de cada rótulo de firma. */
export interface FirmantesPM01 {
  representante?: string | null;
  ordenador?: string | null;
}
/** Celdas de la cabecera que llevan datos del plan. */
const CABECERA = ['D5', 'B6', 'D7', 'B8', 'E8'];
/** Fórmulas de la plantilla: se deja la fórmula y se guarda el valor calculado (Excel recalcula al abrir). */
const FORMULAS = ['W5', 'Y5', 'W7', 'Y7', 'X8', 'Y8', 'M8', 'M9', 'N9', 'X9'];

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const numFila = (ref: string) => Number(/\d+$/.exec(ref)?.[0]);
/** Primer grupo de una expresión, o '' si no coincide. */
const grupo = (re: RegExp, t: string) => re.exec(t)?.[1] ?? '';
const numCol = (ref: string) =>
  grupo(/^([A-Z]+)/, ref)
    .split('')
    .reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;

/** Contenido XML de una celda con su valor (texto en línea, número o fórmula con su resultado). */
function celdaXml(ref: string, s: number | null, c: XLSX.CellObject | undefined): string {
  const est = s == null ? '' : ` s="${s}"`;
  if (!c || c.v == null || c.v === '') return `<c r="${ref}"${est}/>`;
  if (c.f) {
    const t = typeof c.v === 'string' ? ' t="str"' : '';
    return `<c r="${ref}"${est}${t}><f>${esc(c.f)}</f><v>${esc(String(c.v))}</v></c>`;
  }
  if (typeof c.v === 'number') return `<c r="${ref}"${est}><v>${c.v}</v></c>`;
  return `<c r="${ref}"${est} t="inlineStr"><is><t xml:space="preserve">${esc(String(c.v))}</t></is></c>`;
}

/** Mueve una fila de la plantilla a otra posición (número de la fila y referencia de cada celda). */
function moverFila(fila: string, desde: number, hasta: number): string {
  return fila
    .replace(new RegExp(`<row r="${desde}"`), `<row r="${hasta}"`)
    .replace(new RegExp(`(<c r="[A-Z]+)${desde}"`, 'g'), (_t, inicio: string) => `${inicio}${hasta}"`);
}
/** Reemplaza una celda existente de la plantilla conservando su estilo. */
function ponerCelda(xml: string, ref: string, c: XLSX.CellObject | undefined): string {
  const re = new RegExp(`<c r="${ref}"([^>]*?)(?:/>|>.*?</c>)`, 's');
  const m = re.exec(xml);
  if (!m) return xml;
  const s = /\ss="(\d+)"/.exec(m[1] ?? '');
  return xml.replace(re, celdaXml(ref, s ? Number(s[1]) : null, c));
}

/** Alto aproximado de una fila según el texto más largo (la plantilla fija 18 puntos por fila). */
function alto(textos: { c: number; t: string }[]): number {
  let lineas = 1;
  for (const { c, t } of textos) {
    const cabe = Math.max(4, (ANCHO[c] ?? 12) * 1.15);
    const n = t.split('\n').reduce((s, l) => s + Math.max(1, Math.ceil(l.length / cabe)), 0);
    lineas = Math.max(lineas, n);
  }
  return Math.max(18, Math.min(409, Math.round(lineas * 12.5 + 4)));
}

/** Agrega a styles.xml un estilo igual a «base» con otro formato de número; devuelve su índice. */
function estiloConFormato(estilos: string, base: number, numFmtId: number): { xml: string; id: number } {
  const bloque = /<cellXfs count="\d+">(.*?)<\/cellXfs>/s.exec(estilos);
  const cuerpo = bloque?.[1] ?? '';
  const xfs = cuerpo.match(/<xf [^>]*?(?:\/>|>.*?<\/xf>)/gs) ?? [];
  const modelo = xfs[base];
  if (!bloque || !modelo) throw new Error('La plantilla del Formato PM_01 no tiene los estilos esperados.');
  const nuevo = modelo
    .replace(/numFmtId="\d+"/, `numFmtId="${numFmtId}"`)
    .replace(/<xf /, '<xf applyNumberFormat="1" ');
  const limpio = nuevo.replace(/(applyNumberFormat="1" .*?) applyNumberFormat="1"/, '$1');
  const id = xfs.length;
  const xml = estilos.replace(bloque[0], `<cellXfs count="${id + 1}">${cuerpo}${limpio}</cellXfs>`);
  return { xml, id };
}

/**
 * Llena la plantilla oficial con la hoja que arma hojaPM01 y devuelve el .xlsx listo para descargar.
 * Las firmas son las de la plantilla (FILAS_FIRMAS), una debajo de la otra, con el nombre de cada firmante encima
 * de su rótulo: arriba el representante legal (el Alcalde) y abajo el ordenador del gasto (el secretario).
 * @param base bytes de plantillas/FORMATO_202001_PM_CGSC_base.xlsx
 */
export function llenarPlantillaPM01(
  X: SheetJS,
  base: Uint8Array,
  ws: Hoja,
  firmantes: FirmantesPM01 = {}
): Uint8Array {
  const z = X.CFB.read(base, { type: 'array' });
  const indice = (p: string) => z.FullPaths.findIndex((x: string) => x.endsWith('/' + p));
  const entrada = (p: string) => {
    const e = z.FileIndex[indice(p)];
    if (!e) throw new Error('La plantilla del Formato PM_01 está incompleta: falta ' + p);
    return e;
  };
  const leer = (p: string) => new TextDecoder().decode(entrada(p).content as Uint8Array);
  const escribir = (p: string, t: string) => {
    const e = entrada(p);
    e.content = new TextEncoder().encode(t) as unknown as typeof e.content;
    e.size = (e.content as Uint8Array).length;
  };

  // Estilo para el % de avance (columna S): el de la fila de datos con formato 0 %
  const est = estiloConFormato(leer('xl/styles.xml'), 15, 9);
  escribir('xl/styles.xml', est.xml);

  let hoja = leer('xl/worksheets/sheet1.xml');
  for (const ref of [...CABECERA, ...FORMULAS]) hoja = ponerCelda(hoja, ref, ws[ref] as XLSX.CellObject);

  // Filas 12 en adelante: fuera las de la plantilla, salvo el cuadro «Rangos de calificación» (T a Y, filas 12-14)
  // y el bloque oficial de firmas (filas 41 a 46), que se baja debajo del plan
  const conservar = new Map<number, string[]>();
  const firmasPlantilla = new Map<number, string>();
  hoja = hoja.replace(/<row r="(\d+)"[^>]*?(?:\/>|>(.*?)<\/row>)/gs, (fila, n: string, cuerpo?: string) => {
    const r = Number(n);
    if (r < 12) return fila;
    if (r >= FILAS_FIRMAS.desde && r <= FILAS_FIRMAS.hasta) firmasPlantilla.set(r, fila);
    if (r <= 14 && cuerpo)
      conservar.set(
        r,
        (cuerpo.match(/<c r="[A-Z]+\d+"[^>]*?(?:\/>|>.*?<\/c>)/gs) ?? []).filter(
          c => numCol(grupo(/r="([A-Z]+\d+)"/, c)) >= 19
        )
      );
    return '';
  });

  for (let r = FILAS_FIRMAS.desde; r <= FILAS_FIRMAS.hasta; r++)
    if (!firmasPlantilla.has(r))
      throw new Error('La plantilla del Formato PM_01 no trae el bloque de firmas.');

  // Filas nuevas con los datos del plan (de la hoja que arma hojaPM01; las firmas no vienen en ella)
  const rango = X.utils.decode_range(ws['!ref'] ?? 'A1:A1');
  const filas: string[] = [];
  // Filas del plan: de la 12 a la última de la hoja (al menos la 14: las filas 12 a 14 llevan el cuadro
  // «Rangos de calificación»); las vacías quedan con la cuadrícula de la plantilla
  const ultimaDelPlan = Math.max(14, rango.e.r + 1);
  for (let r = 11; r < ultimaDelPlan; r++) {
    const celdas: string[] = [];
    const textos: { c: number; t: string }[] = [];
    for (let c = 1; c <= 18; c++) {
      const ref = X.utils.encode_cell({ r, c });
      const cel = ws[ref] as XLSX.CellObject | undefined;
      celdas.push(celdaXml(ref, c === 18 ? est.id : (ESTILO_FILA[c] ?? 16), cel));
      if (typeof cel?.v === 'string') textos.push({ c, t: cel.v });
    }
    const n = r + 1;
    const extra = conservar.get(n) ?? [];
    filas.push(
      `<row r="${n}" spans="1:25" ht="${alto(textos)}" customHeight="1">${celdas.join('')}${extra.join('')}</row>`
    );
  }
  // Bloque oficial de firmas, justo debajo del plan (en la plantilla empieza en la fila siguiente a la última de datos)
  const desplazar = ultimaDelPlan + 1 - FILAS_FIRMAS.desde;
  const nombres: Record<number, string> = {
    [FILAS_FIRMAS.nombreRepresentante]: (firmantes.representante ?? '').trim(),
    [FILAS_FIRMAS.nombreOrdenador]: (firmantes.ordenador ?? '').trim()
  };
  for (let r = FILAS_FIRMAS.desde; r <= FILAS_FIRMAS.hasta; r++) {
    const n = r + desplazar;
    let fila = moverFila(firmasPlantilla.get(r) as string, r, n);
    if (nombres[r]) fila = ponerCelda(fila, `B${n}`, { t: 's', v: nombres[r] });
    filas.push(fila);
  }
  const finHoja = FILAS_FIRMAS.hasta + desplazar;
  filas.sort((a, b) => Number(grupo(/r="(\d+)"/, a)) - Number(grupo(/r="(\d+)"/, b)));
  hoja = hoja.replace('</sheetData>', filas.join('') + '</sheetData>');

  // Uniones: las de la cabecera de la plantilla + rangos de calificación + las de las firmas (bajadas) + las de
  // cada hallazgo. Sin repetidas: Excel ofrece «reparar» un libro con uniones repetidas (hallazgo V-2).
  const propias = (ws['!merges'] ?? []).filter(m => m.s.r >= 11).map(m => X.utils.encode_range(m));
  hoja = hoja.replace(/<mergeCells count="\d+">(.*?)<\/mergeCells>/s, (_t, cuerpo: string) => {
    const deLaPlantilla = (cuerpo.match(/<mergeCell ref="([^"]+)"\/>/g) ?? []).map(m =>
      grupo(/ref="([^"]+)"/, m)
    );
    const cabecera = deLaPlantilla.filter(
      ref => numFila(ref.split(':')[0] ?? '') < 12 || ['U12:V12', 'U13:V13', 'U14:V14'].includes(ref)
    );
    const deFirmas = deLaPlantilla
      .filter(ref =>
        ref.split(':').every(x => numFila(x) >= FILAS_FIRMAS.desde && numFila(x) <= FILAS_FIRMAS.hasta)
      )
      .map(ref =>
        ref
          .split(':')
          .map(x => grupo(/^([A-Z]+)/, x) + (numFila(x) + desplazar))
          .join(':')
      );
    const todas = [...new Set([...cabecera, ...deFirmas, ...propias])];
    return `<mergeCells count="${todas.length}">${todas.map(r => `<mergeCell ref="${r}"/>`).join('')}</mergeCells>`;
  });
  // Formatos condicionales sobrantes de la plantilla (filas 12 en adelante)
  hoja = hoja.replace(
    /<conditionalFormatting sqref="([A-Z]+)(\d+)[^"]*">.*?<\/conditionalFormatting>/gs,
    (cf, _c, f: string) => (Number(f) >= 12 ? '' : cf)
  );
  hoja = hoja.replace(/<dimension ref="[^"]+"\/>/, `<dimension ref="A1:Y${finHoja}"/>`);
  escribir('xl/worksheets/sheet1.xml', hoja);

  const salida = X.CFB.write(z, { type: 'array', fileType: 'zip', compression: true }) as unknown;
  return salida instanceof Uint8Array ? salida : new Uint8Array(salida as ArrayLike<number>);
}
