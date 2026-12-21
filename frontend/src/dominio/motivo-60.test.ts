// Script 60 (validador del #251): qué columnas del cierre viajan a la base y la regla del motivo en la 3.0.
// Sin el 60 instalado, cierre_motivo NO debe viajar (la API respondería PGRST204 y no se podría cerrar ningún plan);
// quién cerró y cuándo los anota siempre la base, nunca el formulario.
import { describe, expect, it } from 'vitest';
import { MOTIVO_MAX, MOTIVO_MIN, columnasInstaladas, errorMotivo } from './planes';

const TODOS = { v19: true, v20: true, v28: true, v43: true };
const conCierre = () => ({
  estado: 'cerrado',
  cierre_motivo: 'Se cumplieron todas las acciones',
  cierre_por: 'otra-persona',
  cierre_por_email: 'otra@ficticio.test',
  cierre_at: '2026-12-20T10:00:00Z'
});

describe('columnasInstaladas y el script 60', () => {
  it('sin el 60, el motivo del cierre no viaja (el plan se cierra como antes)', () => {
    const o = columnasInstaladas(conCierre(), { ...TODOS, v60: false });
    expect('cierre_motivo' in o).toBe(false);
    const sinBandera = columnasInstaladas(conCierre(), TODOS);
    expect('cierre_motivo' in sinBandera).toBe(false);
  });
  it('con el 60, el motivo viaja', () => {
    const o = columnasInstaladas(conCierre(), { ...TODOS, v60: true });
    expect(o.cierre_motivo).toBe('Se cumplieron todas las acciones');
  });
  it('quién cerró y cuándo nunca viajan, con o sin el 60', () => {
    for (const v60 of [true, false]) {
      const o = columnasInstaladas(conCierre(), { ...TODOS, v60 });
      expect(['cierre_por', 'cierre_por_email', 'cierre_at'].filter(c => c in o)).toEqual([]);
    }
  });
});

describe('errorMotivo: el mismo criterio que la base (10 a 1000 sin los espacios de los bordes)', () => {
  it('límites', () => {
    expect(errorMotivo('   123456789   ')).toMatch(/mínimo 10/);
    expect(errorMotivo('  1234567890  ')).toBeNull();
    expect(errorMotivo('x'.repeat(MOTIVO_MAX))).toBeNull();
    expect(errorMotivo('x'.repeat(MOTIVO_MAX + 1))).toMatch(/hasta 1000/);
    expect([MOTIVO_MIN, MOTIVO_MAX]).toEqual([10, 1000]);
  });
});
