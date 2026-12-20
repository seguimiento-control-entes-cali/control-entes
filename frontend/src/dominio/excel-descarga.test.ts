// Descarga en Excel con formato (decisión de Erika del 20-dic-2026): mismas filas, columnas y datos que el CSV,
// encabezado con estilo, anchos, fechas de verdad, filtro, primera fila fija y ninguna fórmula.
import * as XLSX from 'xlsx';
import { describe, expect, it } from 'vitest';
import { archivoExcel, ESTILO, libroConFormato, nombreHoja, serieExcel } from './excel-descarga';
import { filasCsvHistorico, type RadicadoHistorico } from './historico';
import { filasCsvRequerimientos, type RequerimientoVivo } from './requerimientos';

/** Abre el .xlsx y devuelve la hoja y el XML de sus partes. */
function abrir(bytes: Uint8Array) {
  const wb = XLSX.read(bytes, { type: 'array' });
  const ws = wb.Sheets[wb.SheetNames[0] as string] as XLSX.WorkSheet;
  const z = XLSX.CFB.read(bytes, { type: 'array' });
  const parte = (p: string) => {
    const e = z.FileIndex[z.FullPaths.findIndex((x: string) => x.endsWith('/' + p))];
    return e ? new TextDecoder().decode(e.content as Uint8Array) : '';
  };
  return {
    wb,
    ws,
    hoja: parte('xl/worksheets/sheet1.xml'),
    estilos: parte('xl/styles.xml'),
    libro: parte('xl/workbook.xml')
  };
}

/** Las filas del libro como las lee SheetJS (sin interpretar fechas): para compararlas con las del CSV. */
const filasDe = (ws: XLSX.WorkSheet) =>
  XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: true, defval: '' });

const REQ = (o: Partial<RequerimientoVivo>): RequerimientoVivo =>
  ({
    radicado: '2026EE00000001',
    vigencia: 2026,
    ente_n: 'Contraloría ficticia',
    dep_n: 'Dependencia ficticia',
    asunto: 'Asunto ficticio',
    fecha_radicacion: '2026-10-01',
    fecha_limite: '2026-10-22',
    estado: 'abierto',
    sem: 'amarillo',
    orfeo_salida: null,
    fecha_cierre: null,
    soporte_hash: null,
    ...o
  }) as RequerimientoVivo;

const FECHAS_REQ = ['Radicación', 'Límite', 'Fecha cierre'];

describe('Excel con formato · mismas filas que el CSV', () => {
  it('número de serie de una fecha AAAA-MM-DD, sin zona horaria; lo que no es fecha se deja', () => {
    expect(serieExcel('1899-12-31')).toBe(1);
    expect(serieExcel('1900-03-01')).toBe(61);
    expect(serieExcel('2026-12-20')).toBe(46376);
    expect(serieExcel('2026-02-30')).toBeNull();
    expect(serieExcel('20/12/2026')).toBeNull();
    expect(archivoExcel('control_entes_2026.csv')).toBe('control_entes_2026.xlsx');
    expect(archivoExcel('historico_requerimientos.csv')).toBe('historico_requerimientos.xlsx');
  });

  it('requerimientos: los mismos valores del CSV, las fechas como fecha dd/mm/aaaa y los números como número', () => {
    const filas = filasCsvRequerimientos([
      REQ({}),
      REQ({
        radicado: '2026EE00000002',
        estado: 'cerrado',
        sem: 'verde',
        orfeo_salida: '20261000000201',
        fecha_cierre: '2026-10-05',
        soporte_hash: 'a'.repeat(64)
      })
    ]);
    const { ws } = abrir(libroConFormato(XLSX, filas, { hoja: 'Requerimientos 2026', fechas: FECHAS_REQ }));
    const leidas = filasDe(ws);
    expect(leidas.length).toBe(filas.length);
    const enc = filas[0] as string[];
    filas.forEach((f, r) =>
      enc.forEach((t, c) => {
        const v = f[c];
        const esperado =
          r > 0 && FECHAS_REQ.includes(t) && typeof v === 'string' ? serieExcel(v) : v == null ? '' : v;
        expect(leidas[r]?.[c], `${t} fila ${r}`).toBe(esperado);
      })
    );
    // La fecha lleva el formato dd/mm/aaaa (estilo 2) y el ORFEO largo sigue como texto (no pierde dígitos)
    expect(ws.F2?.t).toBe('n');
    expect(ws.J3).toMatchObject({ t: 's', v: '20261000000201' });
    expect(ws.B2).toMatchObject({ t: 'n', v: 2026 });
  });

  it('histórico: mismas filas y columnas que el CSV (datos personales ya ocultos en el asunto)', () => {
    const r: RadicadoHistorico = {
      i: 1,
      v: 2024,
      rad: 'R-1',
      ente: 'Ente ficticio',
      orfE: '20241000000101',
      rec: '2024-02-01',
      org: 'Organismo ficticio',
      niv: 'Central',
      asu: 'Asunto ficticio',
      term: 10,
      fmax: '2024-02-15',
      orfR: null,
      fresp: null,
      resp: 0,
      opo: 2,
      ret: 3,
      tiem: null
    };
    const filas = filasCsvHistorico([
      r,
      { ...r, i: 2, resp: 1, fresp: '2024-02-10', orfR: '20241000000999' }
    ]);
    const fechas = ['Fecha recibo', 'Fecha máxima', 'Fecha respuesta'];
    const { ws } = abrir(libroConFormato(XLSX, filas, { hoja: 'Histórico', fechas }));
    const leidas = filasDe(ws);
    expect(leidas.length).toBe(3);
    expect(leidas[0]).toEqual(filas[0]);
    expect(leidas[1]?.[4]).toBe(serieExcel('2024-02-01'));
    expect(leidas[2]?.[10]).toBe(serieExcel('2024-02-10'));
    expect(leidas[1]?.[7]).toBe(10);
  });

  it('formato: encabezado con estilo, fechas con dd/mm/aaaa, anchos, filtro y primera fila fija', () => {
    const filas = filasCsvRequerimientos([REQ({}), REQ({ radicado: '2026EE00000003' })]);
    const { hoja, estilos, libro } = abrir(
      libroConFormato(XLSX, filas, { hoja: 'Requerimientos', fechas: FECHAS_REQ })
    );
    expect(estilos).toContain('<numFmt numFmtId="164" formatCode="dd/mm/yyyy"/>');
    expect(estilos).toContain('<b/>');
    expect(hoja).toMatch(new RegExp(`<c r="A1"[^>]* s="${ESTILO.encabezado}"`));
    expect(hoja).toMatch(new RegExp(`<c r="L1"[^>]* s="${ESTILO.encabezado}"`));
    expect(hoja).toMatch(new RegExp(`<c r="F2"[^>]* s="${ESTILO.fecha}"`)); // Radicación
    expect(hoja).toMatch(new RegExp(`<c r="A2"[^>]* s="${ESTILO.dato}"`));
    expect(hoja).toContain('state="frozen"');
    expect(hoja).toContain('ySplit="1"');
    expect(hoja).toMatch(/<cols>.*<col [^>]*width=/s);
    expect(hoja).toContain('<autoFilter ref="A1:L3"');
    expect(libro).toContain('_xlnm._FilterDatabase');
    // El orden del esquema de la hoja: dimension, sheetViews, …, sheetData
    expect(hoja.indexOf('<sheetViews>')).toBeGreaterThan(hoja.indexOf('<dimension'));
    expect(hoja.indexOf('<sheetViews>')).toBeLessThan(hoja.indexOf('<sheetData'));
    expect((hoja.match(/<sheetViews>/g) ?? []).length).toBe(1);
  });

  it('ninguna fórmula: lo que empieza por = + - @ queda como texto', () => {
    const peligro = ['=HYPERLINK("http://ejemplo.invalido","clic")', '+1+1', '-2+3', '@SUMA(A1)', '=1+1'];
    const filas = [['Asunto', 'Número'], ...peligro.map((p, i) => [p, i])];
    const bytes = libroConFormato(XLSX, filas, { hoja: 'Prueba' });
    const { ws, hoja } = abrir(bytes);
    expect(hoja).not.toContain('<f>');
    peligro.forEach((p, i) => {
      const c = ws[`A${i + 2}`] as XLSX.CellObject;
      expect(c.f).toBeUndefined();
      expect(c).toMatchObject({ t: 's', v: p });
    });
  });

  it('el nombre de la hoja no lleva caracteres que Excel rechaza y sin columnas no hay libro', () => {
    const { wb } = abrir(
      libroConFormato(XLSX, [['A'], ['x']], { hoja: 'Histórico: 2024/2025 [todo]* con un nombre muy largo' })
    );
    expect(wb.SheetNames[0]).toBe('Histórico 2024 2025 todo con un');
    expect(nombreHoja(' :/ ')).toBe('Hoja1');
    expect(() => libroConFormato(XLSX, [], { hoja: 'x' })).toThrow('No hay columnas');
  });
});
