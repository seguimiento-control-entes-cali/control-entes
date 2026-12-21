// Descarga en Excel (.xlsx) CON FORMATO de las mismas filas que el CSV (decisión de Erika del 20-dic-2026: «hazlo con
// csv y con formato de excel»). Recibe exactamente las filas del CSV (encabezado + datos) y arma un libro con:
// encabezado con estilo (negrita, fondo, borde), anchos de columna, fechas de verdad (número de serie con formato
// dd/mm/aaaa), filtro en el encabezado y la primera fila fija.
//
// SheetJS (vendor, 0.20.3) escribe el libro pero no sabe escribir estilos ni la fila fija: como con la plantilla del
// PM_01 (plantilla-cgsc.ts), se escriben a mano en el XML del libro. Sin fórmulas: todo texto se guarda como texto
// (nunca como fórmula), así que lo que empiece por = + - @ no se ejecuta al abrir el archivo.
import type * as XLSX from 'xlsx';

type SheetJS = typeof XLSX;

export const MIME_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export interface OpcionesExcel {
  /** Nombre de la hoja (máximo 31 caracteres; Excel no admite : \ / ? * [ ]). */
  hoja: string;
  /** Títulos de las columnas que son fechas (AAAA-MM-DD): se guardan como fecha de verdad. */
  fechas?: readonly string[];
}

/** Nombre de hoja válido para Excel: sin : \\ / ? * [ ], sin espacios repetidos y de máximo 31 caracteres. */
export const nombreHoja = (n: string) =>
  n
    .replace(/[:\\/?*[\]]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 31)
    .trim() || 'Hoja1';

/** El mismo nombre del CSV con la extensión .xlsx. */
export const archivoExcel = (nombreCsv: string) => nombreCsv.replace(/\.csv$/i, '') + '.xlsx';

const FECHA = /^(\d{4})-(\d{2})-(\d{2})$/;
/** Número de serie de Excel (días desde el 30-dic-1899) de una fecha AAAA-MM-DD, sin depender de la zona horaria. */
export function serieExcel(fecha: string): number | null {
  const m = FECHA.exec(fecha);
  if (!m) return null;
  const [a, mes, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = Date.UTC(a, mes - 1, d);
  const f = new Date(t);
  if (f.getUTCFullYear() !== a || f.getUTCMonth() !== mes - 1 || f.getUTCDate() !== d) return null;
  return Math.round((t - Date.UTC(1899, 11, 30)) / 86400000);
}

/**
 * Estilos del libro: 0 normal · 1 encabezado · 2 fecha dd/mm/aaaa · 3 texto con borde · 4 texto que empieza como
 * fórmula, con quotePrefix (lo mismo que hace Excel al escribir un apóstrofo): sigue siendo texto aunque alguien edite
 * la celda y pulse Enter.
 */
const ESTILOS =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
  '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
  '<numFmts count="1"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/></numFmts>' +
  '<fonts count="2"><font><sz val="11"/><color rgb="FF000000"/><name val="Calibri"/><family val="2"/></font>' +
  '<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/><family val="2"/></font></fonts>' +
  '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>' +
  '<fill><patternFill patternType="solid"><fgColor rgb="FF1F3864"/><bgColor indexed="64"/></patternFill></fill></fills>' +
  '<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border>' +
  '<border><left style="thin"><color rgb="FFBFBFBF"/></left><right style="thin"><color rgb="FFBFBFBF"/></right>' +
  '<top style="thin"><color rgb="FFBFBFBF"/></top><bottom style="thin"><color rgb="FFBFBFBF"/></bottom><diagonal/>' +
  '</border></borders>' +
  '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
  '<cellXfs count="5"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
  '<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"' +
  ' applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>' +
  '<xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"' +
  ' applyAlignment="1"><alignment horizontal="center" vertical="top"/></xf>' +
  '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1">' +
  '<alignment vertical="top"/></xf>' +
  '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1" quotePrefix="1">' +
  '<alignment vertical="top"/></xf></cellXfs>' +
  '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
  '</styleSheet>';
export const ESTILO = { encabezado: 1, fecha: 2, dato: 3, textoProtegido: 4 } as const;
/** Texto que Excel tomaría como fórmula al editar la celda (mismos caracteres que neutraliza el CSV). */
const PARECE_FORMULA = /^[=+\-@\t\r]/;

/** Ancho de cada columna (en caracteres): el texto más largo de la columna, entre 8 y 60. */
function anchos(filas: readonly (readonly unknown[])[], n: number): number[] {
  return Array.from({ length: n }, (_, c) => {
    let w = 8;
    for (const f of filas.slice(0, 2000)) w = Math.max(w, String(f[c] ?? '').length + 2);
    return Math.min(60, w);
  });
}

/**
 * Libro .xlsx con formato a partir de las filas del CSV (la primera es el encabezado). Mismas filas, columnas y
 * valores: los números siguen siendo números, las fechas AAAA-MM-DD de las columnas indicadas pasan a fecha de
 * verdad y todo lo demás es texto (nunca fórmula).
 */
export function libroConFormato(
  X: SheetJS,
  filas: readonly (readonly unknown[])[],
  opciones: OpcionesExcel
): Uint8Array {
  const encabezado = (filas[0] ?? []).map(v => String(v ?? ''));
  const n = encabezado.length;
  if (!n) throw new Error('No hay columnas para exportar.');
  const esFecha = encabezado.map(t => (opciones.fechas ?? []).includes(t));

  // Celdas: número → número; fecha → número de serie; vacío → sin celda; lo demás → texto (t: 's', sin fórmula)
  const ws: XLSX.WorkSheet = {};
  const protegidas = new Set<string>();
  filas.forEach((fila, r) => {
    for (let c = 0; c < n; c++) {
      const v = fila[c];
      if (v == null || v === '') continue;
      const ref = X.utils.encode_cell({ r, c });
      if (r > 0 && esFecha[c] && typeof v === 'string' && serieExcel(v) != null)
        ws[ref] = { t: 'n', v: serieExcel(v) as number };
      else if (r > 0 && typeof v === 'number' && Number.isFinite(v)) ws[ref] = { t: 'n', v };
      else {
        ws[ref] = { t: 's', v: String(v) };
        if (r > 0 && PARECE_FORMULA.test(String(v))) protegidas.add(ref);
      }
    }
  });
  const fin = X.utils.encode_cell({ r: Math.max(0, filas.length - 1), c: n - 1 });
  ws['!ref'] = `A1:${fin}`;
  ws['!cols'] = anchos(filas, n).map(wch => ({ wch }));
  ws['!autofilter'] = { ref: `A1:${fin}` };

  const wb = X.utils.book_new();
  X.utils.book_append_sheet(wb, ws, nombreHoja(opciones.hoja));
  const crudo = X.write(wb, { type: 'array', bookType: 'xlsx', compression: true }) as ArrayBuffer;

  // Estilos y fila fija, escritos en el XML del libro
  const z = X.CFB.read(new Uint8Array(crudo), { type: 'array' });
  const entrada = (p: string) => {
    const e = z.FileIndex[z.FullPaths.findIndex((x: string) => x.endsWith('/' + p))];
    if (!e) throw new Error('El libro de Excel quedó incompleto: falta ' + p);
    return e;
  };
  const leer = (p: string) => new TextDecoder().decode(entrada(p).content as Uint8Array);
  const escribir = (p: string, t: string) => {
    const e = entrada(p);
    e.content = new TextEncoder().encode(t);
    e.size = e.content.length;
  };
  escribir('xl/styles.xml', ESTILOS);
  let hoja = leer('xl/worksheets/sheet1.xml');
  // Cada celda con su estilo: encabezado, fecha o dato (se quita el que haya puesto SheetJS)
  hoja = hoja.replace(
    /<c r="([A-Z]+)(\d+)"([^>]*?)(\/?)>/g,
    (_t, col: string, fil: string, resto: string, cierra: string) => {
      const sinEstilo = resto.replace(/\ss="\d+"/, '');
      const c = X.utils.decode_col(col);
      const s =
        fil === '1'
          ? ESTILO.encabezado
          : protegidas.has(col + fil)
            ? ESTILO.textoProtegido
            : esFecha[c]
              ? ESTILO.fecha
              : ESTILO.dato;
      return `<c r="${col}${fil}"${sinEstilo} s="${s}"${cierra}>`;
    }
  );
  // Primera fila fija (sheetViews va justo después de dimension, según el orden del esquema de la hoja)
  const vista =
    '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft"' +
    ' state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/></sheetView></sheetViews>';
  hoja = hoja.replace(/<sheetViews>.*?<\/sheetViews>|<sheetViews\/>/s, '');
  hoja = /<dimension [^>]*\/>/.test(hoja)
    ? hoja.replace(/(<dimension [^>]*\/>)/, `$1${vista}`)
    : hoja.replace(
        /(<sheetPr[^>]*\/>|<sheetPr[^>]*>.*?<\/sheetPr>)?(<sheetFormatPr|<cols|<sheetData)/s,
        `$1${vista}$2`
      );
  escribir('xl/worksheets/sheet1.xml', hoja);
  const salida = X.CFB.write(z, { type: 'array', fileType: 'zip', compression: true }) as unknown;
  return salida instanceof Uint8Array ? salida : new Uint8Array(salida as ArrayLike<number>);
}
