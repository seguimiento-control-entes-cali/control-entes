// «Cerrar con ORFEO» (decisión de Erika del 29-dic-2026; script 70): lector de la lista pegada, motivo, Supabase
// simulado (revisar_cierre_orfeo y cerrar_con_orfeo) y las rutas del backend. Solo datos FICTICIOS.
import { describe, expect, it } from 'vitest';
import { datosSupabase } from '../src/datos/supabase';
import { datosApi, ESCRITURAS } from '../src/datos/api';
import { crearClienteApi } from '../src/datos/api/cliente';
import {
  fechaIso,
  leerListaPegada,
  MAXIMO_LINEAS_ORFEO,
  validarNotaLineaOrfeo
} from '../src/dominio/cierre-orfeo';
import { validarMotivoCierreOrfeo } from '../src/dominio/requerimientos';

const E1 = '900000000000000001';
const E2 = '900000000000000002';
const S1 = '910000000000000001';
const S2 = '910000000000000002';
const MOTIVO = 'La respuesta ya está radicada en ORFEO';

describe('cierre con ORFEO · lector de la lista pegada', () => {
  it('acepta tabulador, espacios, «;» y «,»; ignora vacías, «#» y el encabezado', () => {
    const l = leerListaPegada(
      `ORFEO entrada\tRadicado respuesta\n# nota\n\n${E1}\t${S1}\r\n  ${E2} ;  ${S2}  \nCGR-1,9100000000000003`
    );
    expect(l.map(x => x.linea)).toEqual([
      { entrada: E1, salida: S1 },
      { entrada: E2, salida: S2 },
      { entrada: 'CGR-1', salida: '9100000000000003' }
    ]);
    expect(l.map(x => x.renglon)).toEqual([4, 5, 6]);
    expect(l.every(x => x.error === null)).toBe(true);
  });

  it('lee la fecha opcional (AAAA-MM-DD, DD/MM/AAAA o DD-MM-AAAA) y rechaza fechas que no existen', () => {
    const l = leerListaPegada(
      `${E1} ${S1} 2026-12-02\n${E2} ${S2} 2/12/2026\nX1 9100000000000009 31/02/2026`
    );
    expect(l[0]?.linea).toEqual({ entrada: E1, salida: S1, fecha: '2026-12-02' });
    expect(l[1]?.linea).toEqual({ entrada: E2, salida: S2, fecha: '2026-12-02' });
    expect(l[2]?.error).toBe('La fecha debe ser AAAA-MM-DD o DD/MM/AAAA.');
    expect(fechaIso('02-12-2026')).toBe('2026-12-02');
    expect(fechaIso('2026-13-01')).toBeNull();
    expect(fechaIso('ayer')).toBeNull();
  });

  it('marca lo mal escrito y los repetidos (entrada o respuesta), sin enviarlos', () => {
    const l = leerListaPegada(
      [`${E1} ${S1}`, `${E1} ${S2}`, `${E2} ${S1}`, `${E2}`, `${E2} 12`, `${E2} ${S2} 2026-01-01 extra`].join(
        '\n'
      )
    );
    expect(l.map(x => x.error)).toEqual([
      null,
      'ORFEO de entrada repetido en la lista.',
      'Radicado de respuesta repetido en la lista.',
      'Falta el radicado de respuesta.',
      'El radicado de respuesta debe tener de 10 a 20 números.',
      'Tiene más de tres columnas: deje entrada, respuesta y (si quiere) fecha.'
    ]);
    expect(l.filter(x => x.linea).length).toBe(1);
  });

  it('el tope es el de la base: 200 líneas (la lista real del 29-dic tiene 64)', () => {
    expect(MAXIMO_LINEAS_ORFEO).toBe(200);
    const texto = Array.from(
      { length: 64 },
      (_, i) => `9000000000000${1000 + i} 9100000000000${1000 + i}`
    ).join('\n');
    expect(leerListaPegada(texto).filter(x => x.linea).length).toBe(64);
  });
});

describe('cierre con ORFEO · sin radicado de salida (respondido como anexo, 30-dic-2026)', () => {
  const NOTA = 'Respondido en ORFEO como anexo, sin radicado de salida (anexo ficticio)';
  it('«ORFEO<TAB>SIN_RADICADO<TAB>nota»: todo lo que sigue es la nota, con espacios y comas', () => {
    const l = leerListaPegada(
      `${E1}\tSIN_RADICADO\t${NOTA}, revisado\n${E2} sin_radicado ; ${NOTA}\n${E1.slice(0, -1)}3\t${S1}`
    );
    expect(l.map(x => x.linea)).toEqual([
      { entrada: E1, salida: 'SIN_RADICADO', nota: NOTA + ', revisado' },
      { entrada: E2, salida: 'SIN_RADICADO', nota: NOTA },
      { entrada: E1.slice(0, -1) + '3', salida: S1 }
    ]);
  });

  it('la nota es obligatoria (10 a 1000) y el ORFEO de entrada no se repite', () => {
    const l = leerListaPegada(
      [
        `${E1}\tSIN_RADICADO`,
        `${E1}\tSIN_RADICADO\tcorta`,
        `${E2}\tSIN_RADICADO\t${NOTA}`,
        `${E2}\t${S2}`
      ].join('\n')
    );
    const falta =
      'Sin radicado de salida hace falta una nota (mínimo 10 caracteres), p. ej. «Respondido en ORFEO como anexo».';
    expect(l.map(x => x.error)).toEqual([falta, falta, null, 'ORFEO de entrada repetido en la lista.']);
    expect(validarNotaLineaOrfeo('x'.repeat(1001))).toBe('La nota de la línea admite hasta 1000 caracteres.');
    expect(validarNotaLineaOrfeo('  ' + 'x'.repeat(10) + '  ')).toBeNull();
  });
});

describe('cierre con ORFEO · motivo', () => {
  it('10 a 1000 caracteres sin contar los espacios de los lados (mismos textos que la base y el backend)', () => {
    expect(validarMotivoCierreOrfeo('')).toBe(
      'Escriba el motivo del cierre con ORFEO (mínimo 10 caracteres).'
    );
    expect(validarMotivoCierreOrfeo('   corto   ')).toBe(
      'Escriba el motivo del cierre con ORFEO (mínimo 10 caracteres).'
    );
    expect(validarMotivoCierreOrfeo('1234567890')).toBeNull();
    expect(validarMotivoCierreOrfeo('  ' + 'x'.repeat(1000) + '  ')).toBeNull();
    expect(validarMotivoCierreOrfeo('x'.repeat(1001))).toBe(
      'El motivo del cierre con ORFEO admite hasta 1000 caracteres.'
    );
  });
});

describe('cierre con ORFEO · Supabase simulado', () => {
  function cliente(error?: { message: string; code?: string }, data: unknown = { cerrados: 1 }) {
    const llamadas: { f: string; a: Record<string, unknown> }[] = [];
    const sb = {
      rpc: (f: string, a: Record<string, unknown>) => {
        llamadas.push({ f, a });
        return Promise.resolve({ data: error ? null : data, error: error ?? null });
      }
    };
    return {
      r: datosSupabase(sb as unknown as Parameters<typeof datosSupabase>[0]).requerimientos,
      llamadas
    };
  }

  it('llama a revisar_cierre_orfeo y a cerrar_con_orfeo con las líneas y el motivo sin espacios', async () => {
    const x = cliente();
    await x.r.revisarCierreOrfeo([{ entrada: E1, salida: S1 }]);
    await x.r.cerrarConOrfeo([{ id: 'u1', salida: S1 }], '  ' + MOTIVO + ' ');
    expect(x.llamadas).toEqual([
      { f: 'revisar_cierre_orfeo', a: { p_lineas: [{ entrada: E1, salida: S1 }] } },
      { f: 'cerrar_con_orfeo', a: { p_lineas: [{ id: 'u1', salida: S1 }], p_motivo: MOTIVO } }
    ]);
  });

  it('sin el script 70 avisa qué falta; el texto de la base llega tal cual', async () => {
    const falta = { code: 'PGRST202', message: 'Could not find the function' };
    await expect(cliente(falta).r.revisarCierreOrfeo([{ entrada: E1, salida: S1 }])).rejects.toThrow(
      'Falta ejecutar en Supabase el script supabase/70_cerrar_con_radicado_orfeo.sql'
    );
    await expect(cliente(falta).r.cerrarConOrfeo([{ entrada: E1, salida: S1 }], MOTIVO)).rejects.toThrow(
      'supabase/70_cerrar_con_radicado_orfeo.sql'
    );
    const base = { code: 'P0001', message: 'Línea 1 (x): Ya está cerrado. No se cerró ninguno.' };
    await expect(cliente(base).r.cerrarConOrfeo([{ entrada: E1, salida: S1 }], MOTIVO)).rejects.toThrow(
      'No se cerró ninguno.'
    );
  });
});

describe('cierre con ORFEO · backend', () => {
  it('POST /requerimientos/cierre-orfeo/revision (lectura) y /requerimientos/cierre-orfeo (escritura)', async () => {
    const vistas: string[] = [];
    const BACKEND = 'https://backend.ficticio.test';
    const d = datosApi(
      crearClienteApi(
        BACKEND,
        async () => 'token-ficticio',
        async (url, init) => {
          vistas.push(`${init.method} ${url.replace(BACKEND + '/api/v1', '')} ${String(init.body ?? '')}`);
          return {
            ok: true,
            status: 200,
            json: async () => ({ cerrados: 1, requerimientos: [] }),
            arrayBuffer: async () => new ArrayBuffer(0)
          };
        }
      )
    );
    const lineas = [{ entrada: E1, salida: S1 }];
    await d.requerimientos.revisarCierreOrfeo(lineas);
    expect((await d.requerimientos.cerrarConOrfeo(lineas, MOTIVO)).cerrados).toBe(1);
    expect(vistas).toEqual([
      'POST /requerimientos/cierre-orfeo/revision ' + JSON.stringify({ lineas }),
      'POST /requerimientos/cierre-orfeo ' + JSON.stringify({ lineas, motivo: MOTIVO })
    ]);
    // Con el grupo en «solo_lectura», cerrar va directo a Supabase; la revisión no escribe
    expect(ESCRITURAS.requerimientos).toContain('cerrarConOrfeo');
    expect(ESCRITURAS.requerimientos).not.toContain('revisarCierreOrfeo');
  });
});
