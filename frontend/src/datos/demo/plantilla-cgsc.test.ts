// La exportación del Formato PM_01 llena la plantilla oficial (diseño de la Contraloría) con los datos del plan.
import * as XLSX from 'xlsx';
import { describe, expect, it } from 'vitest';
import { semillaPlanes } from './planes-semilla';
import plantillaBase from '../../../plantillas/FORMATO_202001_PM_CGSC_base.xlsx?inline';
import {
  firmasPM01,
  hojaAvanceSemestral,
  hojaPM01,
  SUJETOS_CONTROL_LISTA,
  TIPOS_ACTUACION_LISTA
} from '../../dominio/planes-exportar';
import {
  llenarPlantillaPM01,
  ROTULO_FIRMA_ORDENADOR,
  ROTULO_FIRMA_REPRESENTANTE
} from '../../dominio/plantilla-cgsc';

/** La plantilla base llega como data URL (base64): se convierte a bytes sin usar Node. */
const bytes = Uint8Array.from(atob(plantillaBase.split(',')[1] ?? ''), ch => ch.charCodeAt(0));
const d = semillaPlanes('2026-06-30');
const plan = d.planes.find(p => p.formato === 'PM_01_CGSC') ?? d.planes[0];
if (!plan) throw new Error('La demo no trae planes');
const ctx = { d, dep: () => 'Dependencia demo', usuario: 'demo', v19: true };
const ws = hojaPM01(XLSX, plan, '2026-06-30', ctx);
const bin = llenarPlantillaPM01(XLSX, bytes, ws, firmasPM01(plan));
const libro = XLSX.read(bin, { type: 'array', cellFormula: true, cellStyles: true });
const hoja = libro.Sheets['Formato PM_01 CGSC - PLAN '];
const v = (ref: string) => (hoja?.[ref] as XLSX.CellObject | undefined)?.v;
/** Archivo del .xlsx generado (o de otro .xlsx), como texto. */
function xmlDe(b: Uint8Array) {
  const z = XLSX.CFB.read(b, { type: 'array' });
  return (p: string) => {
    const e = z.FileIndex[z.FullPaths.findIndex((x: string) => x.endsWith('/' + p))];
    return e ? new TextDecoder().decode(e.content as Uint8Array) : '';
  };
}
const zip = XLSX.CFB.read(bin, { type: 'array' });
const xml = xmlDe(bin);
/** Uniones de la hoja del plan, tal como quedan en el XML del archivo. */
const unionesXml = (x: string) => [...x.matchAll(/<mergeCell ref="([^"]+)"\/>/g)].map(m => m[1] as string);
/** Fila (de Excel) de la celda de la columna B cuyo texto, sin espacios finales, es t. */
const filaDe = (h: XLSX.WorkSheet | undefined, t: string) =>
  Number(
    /\d+$/.exec(
      Object.keys(h ?? {}).find(
        k => /^B\d+$/.test(k) && String((h?.[k] as XLSX.CellObject).v).trim() === t
      ) ?? ''
    )?.[0] ?? NaN
  );
/** Última fila (de Excel) con datos del plan en la columna B, desde la 12. */
const ultimaDatos = (w: XLSX.WorkSheet) => {
  let n = 12;
  for (let r = 12; r < 400; r++) if ((w['B' + r] as XLSX.CellObject | undefined)?.v != null) n = r;
  return n;
};

describe('Formato PM_01 con el diseño oficial', () => {
  it('conserva las hojas de la plantilla (sin «Ppto») y el logo', () => {
    expect(libro.SheetNames).toEqual(['Formato PM_01 CGSC - PLAN ', 'LISTA', 'Formato PM_02 CGSC - AVANCE ']);
    expect(zip.FullPaths.some((p: string) => p.endsWith('xl/media/image1.png'))).toBe(true);
    expect(xml('xl/worksheets/sheet1.xml')).toContain('<dataValidation ');
  });

  it('los datos del plan van en las celdas de la plantilla', () => {
    expect(v('B1')).toBe('CONTRALORÍA GENERAL DE SANTIAGO DE CALI');
    expect(v('D5')).toBe(ws['D5']?.v);
    expect(v('B6')).toBe(ws['B6']?.v);
    expect(v('B8')).toBe(ws['B8']?.v);
    expect(v('B11')).toBe('N° hallazgo (6)');
    expect(v('B12')).toBe(ws['B12']?.v);
    expect(v('C12')).toBe(ws['C12']?.v);
    // los valores de ejemplo de la plantilla ya no están
    expect(v('K12')).not.toBe('XXXXXXXXX');
  });

  it('las filas del plan llevan los estilos de la plantilla y el % con formato 0 %', () => {
    const s1 = xml('xl/worksheets/sheet1.xml');
    expect(s1).toMatch(/<c r="B12" s="30"/);
    expect(s1).toMatch(/<c r="J12" s="10"/);
    const nEstilos = Number(/<cellXfs count="(\d+)"/.exec(xml('xl/styles.xml'))?.[1]);
    expect(s1).toContain(`<c r="S12" s="${nEstilos - 1}"`);
  });

  it('fórmulas de la plantilla con su valor y rangos de calificación intactos', () => {
    expect(hoja?.['M9']?.f).toBe('IF(COUNT(M12:M696)>0,AVERAGE(M12:M696)*100/2,0)');
    expect(['Cumple', 'No Cumple']).toContain(v('X9'));
    expect([v('U13'), v('W13'), v('U14'), v('W14')]).toEqual([
      '80 o más puntos',
      'Cumple',
      'Menos de 80 puntos',
      'No Cumple'
    ]);
    expect(xml('xl/workbook.xml')).toContain('fullCalcOnLoad="1"');
  });

  it('firmas: el bloque OFICIAL de la plantilla, una debajo de la otra, con el nombre encima de cada rótulo', () => {
    const r1 = filaDe(hoja, ROTULO_FIRMA_REPRESENTANTE);
    const r2 = filaDe(hoja, ROTULO_FIRMA_ORDENADOR);
    expect(r1, 'rótulo del representante legal').toBeGreaterThan(14);
    // como en la plantilla (B43 y B46): la segunda firma tres filas debajo de la primera, en la misma columna B
    expect(r2).toBe(r1 + 3);
    // nombre de cada firmante encima de su rótulo (en la plantilla: B42 y B45, la fila de la raya)
    expect(v('B' + (r1 - 1))).toBe('Representante legal (ejemplo)');
    expect(v('B' + (r2 - 1))).toBe('Ordenador del gasto (ejemplo)');
    // el bloque empieza justo debajo de la última fila del plan (fila 41 de la plantilla = espacio de la firma)
    expect(r1 - 2).toBe(ultimaDatos(ws as XLSX.WorkSheet) + 1);
    // uniones y estilos de la plantilla (B43:C43, B45:C45, B46:C46 → bajadas)
    const u = unionesXml(xml('xl/worksheets/sheet1.xml'));
    for (const ref of [`B${r1}:C${r1}`, `B${r2 - 1}:C${r2 - 1}`, `B${r2}:C${r2}`]) expect(u).toContain(ref);
    const s1 = xml('xl/worksheets/sheet1.xml');
    expect(s1).toMatch(new RegExp(`<c r="B${r1}" s="295"`));
    expect(s1).toMatch(new RegExp(`<c r="B${r1 - 1}" s="251"`));
    expect(s1).toMatch(new RegExp(`<c r="B${r2 - 1}" s="296"`));
    expect(s1).toMatch(new RegExp(`<c r="B${r2}" s="297"`));
    expect(s1).toMatch(new RegExp(`<row r="${r1 - 2}"[^>]*ht="40.5"`));
  });

  it('ningún texto de la versión anterior («Punto de Control») ni rótulos de firma distintos a los oficiales', () => {
    const textos = Object.entries(hoja ?? {})
      .filter(([k]) => !k.startsWith('!'))
      .map(([, c]) => String((c as XLSX.CellObject).v ?? ''));
    expect(textos.filter(t => /punto de control/i.test(t))).toEqual([]);
    const rotulos = textos.filter(t => /^nombre y firma/i.test(t.trim())).map(t => t.trim());
    expect(rotulos).toEqual([ROTULO_FIRMA_REPRESENTANTE, ROTULO_FIRMA_ORDENADOR]);
    // los rótulos son exactamente los de la plantilla oficial (celdas B43 y B46 de la base)
    const base = XLSX.read(bytes, { type: 'array' }).Sheets['Formato PM_01 CGSC - PLAN '];
    expect(String(base?.['B43']?.v).trim()).toBe(ROTULO_FIRMA_REPRESENTANTE);
    expect(String(base?.['B46']?.v).trim()).toBe(ROTULO_FIRMA_ORDENADOR);
    expect(ROTULO_FIRMA_REPRESENTANTE).toBe(
      'Nombre y firma del representante legal del sujeto de la Vigilancia y Control Fiscal'
    );
    expect(ROTULO_FIRMA_ORDENADOR).toBe(
      'Nombre y firma del ordenador del gasto del organismo, secretaría, unidad, departamento, entidad o Anexidad'
    );
  });

  it('sin uniones repetidas ni superpuestas (Excel pediría «reparar» el libro)', () => {
    const u = unionesXml(xml('xl/worksheets/sheet1.xml'));
    expect(u.length).toBeGreaterThan(20);
    expect(new Set(u).size, 'uniones repetidas: ' + u.filter((x, i) => u.indexOf(x) !== i).join(', ')).toBe(
      u.length
    );
    const r = u.map(x => XLSX.utils.decode_range(x));
    for (let i = 0; i < r.length; i++)
      for (let j = i + 1; j < r.length; j++) {
        const a = r[i] as XLSX.Range,
          b = r[j] as XLSX.Range;
        const cruza = a.s.r <= b.e.r && b.s.r <= a.e.r && a.s.c <= b.e.c && b.s.c <= a.e.c;
        expect(cruza, `${u[i]} y ${u[j]} se superponen`).toBe(false);
      }
    expect(xml('xl/worksheets/sheet1.xml')).toContain(`<mergeCells count="${u.length}">`);
  });

  it('entidad y tipo de actuación con el texto exacto de las listas oficiales', () => {
    expect(v('D5')).toBe('DISTRITO DE SANTIAGO DE CALI');
    expect(SUJETOS_CONTROL_LISTA).toContain(v('D5'));
    // la demo guarda «Auditoría de cumplimiento» (nombre anterior): sale el de la lista oficial (GAT 4.0)
    expect(v('D7')).toBe('Auditoría de Cumplimiento - AC');
    expect(TIPOS_ACTUACION_LISTA).toContain(v('D7'));
    const lista = XLSX.read(bytes, { type: 'array' }).Sheets['LISTA'];
    expect(['C2', 'C3', 'C4', 'C5', 'C6', 'C7'].map(c => lista?.[c]?.v)).toEqual(TIPOS_ACTUACION_LISTA);
  });

  it('informe semestral (art. 11) sobre la misma plantilla: L, R y S llenas; M a Q vacías; sin firma de Control Interno', () => {
    const sem = llenarPlantillaPM01(
      XLSX,
      bytes,
      hojaAvanceSemestral(XLSX, plan, '2026-06-30', ctx),
      firmasPM01(plan)
    );
    const l = XLSX.read(sem, { type: 'array', cellFormula: true });
    expect(l.SheetNames).toEqual(['Formato PM_01 CGSC - PLAN ', 'LISTA', 'Formato PM_02 CGSC - AVANCE ']);
    const h = l.Sheets['Formato PM_01 CGSC - PLAN '] as XLSX.WorkSheet;
    const fin = ultimaDatos(h);
    let conAvance = 0;
    for (let r = 12; r <= fin; r++) {
      if ((h['F' + r] as XLSX.CellObject | undefined)?.v == null) continue; // fila de un hallazgo sin acciones
      expect(h['R' + r]?.v, 'R' + r).toBe(46203); // 30/06/2026
      expect(typeof h['S' + r]?.v, 'S' + r).toBe('number');
      if (h['L' + r]?.v) conAvance++;
      for (const c of 'MNOPQ') expect(h[c + r]?.v, `${c}${r} es de la Contraloría`).toBeUndefined();
    }
    expect(conAvance).toBeGreaterThan(0);
    const textos = Object.values(h).map(c => String((c as XLSX.CellObject)?.v ?? ''));
    expect(textos.some(t => /control interno/i.test(t))).toBe(false);
    expect(textos.some(t => t.trim() === ROTULO_FIRMA_ORDENADOR)).toBe(true);
    expect(filaDe(h, ROTULO_FIRMA_ORDENADOR)).toBe(filaDe(h, ROTULO_FIRMA_REPRESENTANTE) + 3);
  });

  it('sin nombres de firmantes, el bloque de firmas sale igual (rayas vacías para escribir a mano)', () => {
    const sin = llenarPlantillaPM01(XLSX, bytes, ws, {});
    const h = XLSX.read(sin, { type: 'array' }).Sheets['Formato PM_01 CGSC - PLAN '];
    const r1 = filaDe(h, ROTULO_FIRMA_REPRESENTANTE);
    expect(h?.['B' + (r1 - 1)]?.v).toBeUndefined();
    expect(filaDe(h, ROTULO_FIRMA_ORDENADOR)).toBe(r1 + 3);
  });

  it('sin nombres de personas en los metadatos', () => {
    expect(xml('docProps/core.xml')).not.toMatch(/Erika|Torres|GRISALES/i);
  });
});
