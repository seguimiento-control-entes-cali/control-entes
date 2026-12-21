// @vitest-environment jsdom
// Validación independiente del PR #253 (descarga en Excel): compara CELDA POR CELDA el .xlsx con las mismas filas del
// CSV usando los datos de la demo (histórico completo y ampliado, requerimientos de la semilla), revisa fechas en la
// zona del proceso (npm test corre en UTC y America/Bogota), textos peligrosos, ceros a la izquierda, radicados de 16
// dígitos, tildes y ñ, y que el XML del libro esté bien formado (un XML roto es lo que hace que Excel pida «reparar»).
import * as XLSX from 'xlsx';
import { describe, expect, it } from 'vitest';
import { radicadosDemo } from '../datos/demo/historico-demo';
import { semillaRequerimientos } from '../datos/demo/requerimientos-semilla';
import { textoCsv } from '../shared/lib/csv';
import { ESTILO, libroConFormato, serieExcel } from './excel-descarga';
import { filasCsvHistorico } from './historico';
import { decorar, filasCsvRequerimientos, type RequerimientoVivo } from './requerimientos';

const FECHAS_HIST = ['Fecha recibo', 'Fecha máxima', 'Fecha respuesta'];
const FECHAS_REQ = ['Radicación', 'Límite', 'Fecha cierre'];

function abrir(bytes: Uint8Array) {
  const wb = XLSX.read(bytes, { type: 'array' });
  const ws = wb.Sheets[wb.SheetNames[0] as string] as XLSX.WorkSheet;
  const z = XLSX.CFB.read(bytes, { type: 'array' });
  const partes = new Map<string, string>();
  z.FullPaths.forEach((p: string, i: number) => {
    const e = z.FileIndex[i];
    if (e && e.type === 2 && /\.(xml|rels)$/.test(p))
      partes.set(p, new TextDecoder().decode(e.content as Uint8Array));
  });
  return { wb, ws, partes };
}

/** Una parte del libro por su ruta (debe existir y no estar vacía). */
function parte(partes: Map<string, string>, p: string) {
  const t = [...partes].find(([k]) => k.endsWith('/' + p))?.[1] ?? '';
  expect(t.length, p).toBeGreaterThan(0);
  return t;
}

/** Cada parte XML del libro se puede leer como XML (si no, Excel la «repara»). */
function xmlBienFormado(partes: Map<string, string>) {
  for (const [p, t] of partes) {
    const doc = new DOMParser().parseFromString(t, 'application/xml');
    expect(doc.getElementsByTagName('parsererror').length, p).toBe(0);
  }
}

/** Compara el .xlsx con las filas del CSV, celda por celda. */
function comparar(filas: readonly (readonly unknown[])[], fechas: readonly string[], hoja: string) {
  const bytes = libroConFormato(XLSX, filas, { hoja, fechas });
  const { ws, partes } = abrir(bytes);
  // El analizador XML de jsdom consume mucha memoria con hojas enormes: se revisa en las hojas de tamaño normal
  if (filas.length < 5000) xmlBienFormado(partes);
  expect(parte(partes, 'xl/worksheets/sheet1.xml')).not.toContain('<f>');
  const enc = filas[0] as string[];
  const rango = XLSX.utils.decode_range(ws['!ref'] as string);
  expect(rango.e.r + 1).toBe(filas.length);
  expect(rango.e.c + 1).toBe(enc.length);
  let fechasVistas = 0;
  filas.forEach((f, r) => {
    expect(f.length).toBe(enc.length);
    enc.forEach((t, c) => {
      const v = f[c];
      const celda = ws[XLSX.utils.encode_cell({ r, c })] as XLSX.CellObject | undefined;
      if (v == null || v === '') return expect(celda, `${t} fila ${r}`).toBeUndefined();
      expect(celda?.f, `${t} fila ${r}`).toBeUndefined();
      if (r > 0 && fechas.includes(t) && typeof v === 'string' && serieExcel(v) != null) {
        fechasVistas++;
        expect(celda?.t).toBe('n');
        // La fecha que muestra Excel (con su formato) es la misma del CSV: no se corre un día en ninguna zona
        expect(XLSX.SSF.format('yyyy-mm-dd', celda?.v as number)).toBe(v);
        expect(XLSX.SSF.format('dd/mm/yyyy', celda?.v as number)).toBe(v.split('-').reverse().join('/'));
      } else if (typeof v === 'number') {
        expect(celda).toMatchObject({ t: 'n', v });
      } else {
        expect(celda, `${t} fila ${r}`).toMatchObject({ t: 's', v: String(v) });
      }
    });
  });
  return { fechasVistas, bytes };
}

describe('Validación PR #253 · Excel igual al CSV con los datos de la demo', () => {
  it('histórico completo de la demo: mismas filas, columnas y valores; fechas exactas', () => {
    const filas = filasCsvHistorico(radicadosDemo().filas);
    expect(filas.length).toBeGreaterThan(1000);
    const { fechasVistas } = comparar(filas, FECHAS_HIST, 'Histórico');
    expect(fechasVistas).toBeGreaterThan(1000);
  });

  it('histórico grande (la demo ×5): mismas filas y el libro se abre', () => {
    const base = radicadosDemo().filas;
    const grande = Array.from({ length: 5 }, (_, k) =>
      base.map(r => ({ ...r, i: r.i + k * base.length }))
    ).flat();
    const filas = filasCsvHistorico(grande);
    comparar(filas, FECHAS_HIST, 'Histórico');
  }, 120_000);

  it('requerimientos de la semilla: mismas filas, columnas y valores', () => {
    const hoy = '2026-12-20';
    const vivos = semillaRequerimientos(hoy).map(r => decorar(r, hoy, 5, [], []));
    const filas = filasCsvRequerimientos(vivos);
    expect(filas.length).toBeGreaterThan(5);
    comparar(filas, FECHAS_REQ, 'Requerimientos 2026');
  });

  it('textos peligrosos, ceros a la izquierda, 16 dígitos, tildes y ñ: texto en Excel; el CSV los neutraliza', () => {
    const raros = [
      '=HYPERLINK("http://ejemplo.invalido","clic")',
      '+57 300',
      '-2+3',
      '@SUMA(A1)',
      '\t=1+1',
      '\r=1+1',
      "=cmd|' /C calc'!A0",
      '0012345',
      '2026123456789012',
      'E-2026-123456',
      '1234567890123456789',
      'Señora Núñez · Pequeño año «ü»',
      '<b>R&D</b> "comillas" < >'
    ];
    const r0 = {
      radicado: '2026EE00000001',
      vigencia: 2026,
      ente_n: 'Ente',
      dep_n: 'Dep',
      asunto: 'x',
      fecha_radicacion: '2026-01-31',
      fecha_limite: '2026-02-28',
      estado: 'cerrado',
      sem: 'verde',
      orfeo_salida: '2026123456789012',
      fecha_cierre: '2026-12-31',
      soporte_hash: null
    } as unknown as RequerimientoVivo;
    const vivos = raros.map(a => ({ ...r0, asunto: a, radicado: a, dep_n: a }));
    const filas = filasCsvRequerimientos(vivos);
    comparar(filas, FECHAS_REQ, 'Requerimientos');
    const { ws, partes } = abrir(libroConFormato(XLSX, filas, { hoja: 'R', fechas: FECHAS_REQ }));
    // Lo que empieza como fórmula lleva quotePrefix (estilo 4): sigue siendo texto aunque se edite la celda en Excel
    const hoja = parte(partes, 'xl/worksheets/sheet1.xml');
    const estilos = parte(partes, 'xl/styles.xml');
    expect(estilos).toContain('quotePrefix="1"');
    for (let fila = 2; fila <= 8; fila++)
      for (const col of ['A', 'D', 'E'])
        expect(hoja).toMatch(new RegExp(`<c r="${col}${fila}"[^>]* s="${ESTILO.textoProtegido}"`));
    for (const ref of ['A9', 'A10', 'C2', 'H2', 'A1', 'E1'])
      expect(hoja).not.toMatch(new RegExp(`<c r="${ref}"[^>]* s="${ESTILO.textoProtegido}"`));
    expect(ws.J2).toMatchObject({ t: 's', v: '2026123456789012' });
    expect(ws.A9).toMatchObject({ t: 's', v: '0012345' });
    expect(ws.A12).toMatchObject({ t: 's', v: '1234567890123456789' });
    expect(XLSX.SSF.format('dd/mm/yyyy', ws.K2?.v as number)).toBe('31/12/2026');
    // El CSV (sin cambios en este PR) antepone el apóstrofo a lo que empieza por = + - @ tab o retorno
    const csv = textoCsv(filas);
    for (const p of raros.filter(a => /^[=+\-@\t\r]/.test(a)))
      expect(csv).toContain(`"'${p.replace(/"/g, '""')}"`);
  });

  it('un valor vacío no crea celda (igual que null): la fila queda con sus columnas en blanco', () => {
    const { ws } = abrir(
      libroConFormato(
        XLSX,
        [
          ['A', 'B'],
          ['', 'x'],
          [null, '']
        ],
        { hoja: 'V' }
      )
    );
    expect(ws.A2).toBeUndefined();
    expect(ws.A3).toBeUndefined();
    expect(ws.B3).toBeUndefined();
    expect(ws.B2).toMatchObject({ t: 's', v: 'x' });
    expect(ws['!ref']).toBe('A1:B3');
  });
});
