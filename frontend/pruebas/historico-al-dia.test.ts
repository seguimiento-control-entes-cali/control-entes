// Estados a la fecha de hoy y requerimientos registrados en la app dentro del histórico (fallas 11 y 12 de la revisión
// por rol; decisión de Erika del 27-dic-2026): alDiaDeHoy y completarHistorico. Solo datos ficticios.
import { describe, expect, it } from 'vitest';
import {
  alDiaDeHoy,
  completarHistorico,
  fechaDeEstados,
  habilesEntre,
  textoFechasHistorico,
  type RadicadoHistorico,
  type RequerimientoManual
} from '../src/dominio/historico';

const fila = (c: Partial<RadicadoHistorico>): RadicadoHistorico => ({
  i: 0,
  v: 2026,
  rad: null,
  ente: 'Contraloría General de Santiago de Cali',
  orfE: '2026410000000001',
  rec: '2026-11-02',
  org: 'Secretaría de Salud Pública',
  niv: 'Central',
  asu: 'Asunto ficticio',
  term: 10,
  fmax: '2026-11-16',
  orfR: null,
  fresp: null,
  resp: 0,
  opo: 3,
  ret: null,
  tiem: null,
  ...c
});
const manual = (c: Partial<RequerimientoManual>): RequerimientoManual => ({
  radicado: '2026EE004812',
  vigencia: 2026,
  ente: 'Contraloría General de la República',
  dependencia: 'SECRETARIA DE SALUD PUBLICA',
  asunto: 'Registrado a mano',
  fecha_radicacion: '2026-12-01',
  fecha_limite: '2026-12-15',
  estado: 'abierto',
  fecha_cierre: null,
  orfeo_salida: null,
  ...c
});
const HOY = '2026-12-28';

describe('alDiaDeHoy', () => {
  it('un pendiente del Excel cuya fecha máxima ya pasó queda vencido, con el retraso hasta hoy', () => {
    const r = alDiaDeHoy(fila({}), HOY);
    expect(r.opo).toBe(2);
    expect(r.ret).toBe(habilesEntre('2026-11-16', HOY));
    expect(r.ret).toBeGreaterThan(0);
  });
  it('un vencido del Excel que aún no vence a hoy vuelve a pendiente, sin retraso', () => {
    expect(alDiaDeHoy(fila({ opo: 2, ret: 3, fmax: '2026-12-30' }), HOY)).toMatchObject({
      opo: 3,
      ret: null
    });
  });
  it('el día del vencimiento todavía está en término', () => {
    expect(alDiaDeHoy(fila({ fmax: HOY }), HOY).opo).toBe(3);
  });
  it('cerrados, respondidos, sin fecha máxima y cerrados en la app no cambian', () => {
    for (const r of [
      fila({ opo: 0, fresp: '2026-11-10', resp: 1 }),
      fila({ opo: 1, fresp: '2026-11-20', resp: 1, ret: 3 }),
      fila({ opo: 4 }),
      fila({ opo: 5, fmax: null }),
      fila({ fmax: null }),
      fila({ opo: 2, cerradaApp: true })
    ])
      expect(alDiaDeHoy(r, HOY)).toBe(r);
  });
});

describe('completarHistorico', () => {
  const base = {
    filas: [
      fila({ i: 0 }),
      fila({ i: 1, orfE: '2026410000000002', opo: 0, fresp: '2026-11-10', resp: 1, rec: '2026-11-03' })
    ],
    corte: '2026-11-10'
  };

  it('un requerimiento de la app que no está en el Excel entra al final, con el organismo escrito como en el Excel', () => {
    const r = completarHistorico(base, [manual({})], HOY);
    expect(r.hoy).toBe(HOY);
    expect(r.filas).toHaveLength(3);
    expect(r.filas[2]).toMatchObject({
      i: 2,
      v: 2026,
      rad: null,
      orfE: '2026EE004812',
      org: 'Secretaría de Salud Pública',
      niv: 'Central',
      ente: 'Contraloría General de la República',
      rec: '2026-12-01',
      fmax: '2026-12-15',
      resp: 0,
      opo: 2,
      ret: habilesEntre('2026-12-15', HOY),
      regApp: true,
      cerradaApp: false
    });
    // El corte sigue siendo el del Excel (la fecha de la app no lo mueve)
    expect(r.corte).toBe('2026-11-10');
    // El abierto del Excel también se calculó a hoy
    expect(r.filas[0]?.opo).toBe(2);
  });

  it('sin doble conteo: si el radicado ya llegó en el Excel (ORFEO de entrada o radicado del ente), no se agrega', () => {
    const conOrfeo = completarHistorico(base, [manual({ radicado: '2026410000000002' })], HOY);
    expect(conOrfeo.filas).toHaveLength(2);
    const conRad = completarHistorico(
      { filas: [fila({ i: 0, orfE: null, rad: '2026 ee004812' })], corte: '2026-11-10' },
      [manual({})],
      HOY
    );
    expect(conRad.filas).toHaveLength(1);
  });

  it('manda el Excel, pero si allí sigue abierto y en la app ya se cerró, se aplica el cierre de la app', () => {
    const r = completarHistorico(
      base,
      [
        manual({
          radicado: '2026410000000001',
          estado: 'cerrado',
          fecha_cierre: '2026-11-20',
          orfeo_salida: '20261100012345'
        })
      ],
      HOY
    );
    expect(r.filas).toHaveLength(2);
    expect(r.filas[0]).toMatchObject({
      opo: 1,
      fresp: '2026-11-20',
      orfR: '20261100012345',
      resp: 1,
      cerradaApp: true,
      ret: habilesEntre('2026-11-16', '2026-11-20')
    });
    // Uno que el Excel ya trae respondido no cambia
    const ya = completarHistorico(
      base,
      [
        manual({
          radicado: '2026410000000002',
          estado: 'cerrado',
          fecha_cierre: '2026-12-20',
          orfeo_salida: 'X'
        })
      ],
      HOY
    );
    expect(ya.filas[1]).toEqual(base.filas[1]);
  });

  it('cerrado en la app: a tiempo o tardía según su fecha de cierre; dependencia sin fila en el Excel queda con su nombre', () => {
    const r = completarHistorico(
      base,
      [
        manual({ estado: 'cerrado', fecha_cierre: '2026-12-10', orfeo_salida: '20261200000001' }),
        manual({
          radicado: 'E-2026-123456',
          dependencia: 'Secretaría de Turismo',
          estado: 'cerrado',
          fecha_cierre: '2026-12-18',
          orfeo_salida: '20261200000002'
        }),
        manual({ radicado: '2026414301000171', fecha_limite: '2027-01-15' })
      ],
      HOY
    );
    expect(r.filas.slice(2).map(x => [x.i, x.opo, x.resp, x.cerradaApp, x.org, x.niv])).toEqual([
      [2, 0, 1, true, 'Secretaría de Salud Pública', 'Central'],
      [3, 1, 1, true, 'Secretaría de Turismo', ''],
      [4, 3, 0, false, 'Secretaría de Salud Pública', 'Central']
    ]);
    expect(r.filas[3]).toMatchObject({
      ret: habilesEntre('2026-12-15', '2026-12-18'),
      tiem: habilesEntre('2026-12-01', '2026-12-18')
    });
  });

  it('textos: estados a hoy y el corte del Excel aparte', () => {
    expect(fechaDeEstados({ corte: '2026-11-10', hoy: HOY })).toBe(HOY);
    expect(fechaDeEstados({ corte: '2026-11-10' })).toBe('2026-11-10');
    expect(textoFechasHistorico({ corte: '2026-11-10', hoy: HOY }, true)).toBe(
      'Estados al 28/12/2026 · último Excel: corte 10/11/2026'
    );
    expect(textoFechasHistorico({ corte: '2026-11-10' })).toBe('corte 10/11/2026');
  });
});
