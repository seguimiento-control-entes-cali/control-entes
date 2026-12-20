// Vigencias sin años escritos a mano (revisión por roles del 20-dic-2026, fallas 3 y 4), con fechas simuladas de
// 2027 y 2028.
import { describe, expect, it } from 'vitest';
import { casoACerrar } from './requerimientos';
import { narrativa, vigenciasRegistro, type ModeloInforme } from './informe';
import {
  anioActual,
  rangoVigencias,
  textoVigencias,
  vigenciaPorDefecto,
  vigenciasAbiertos,
  vigenciasConActual,
  vigenciasDeDatos
} from './vigencias';

const d2027 = new Date('2027-01-04T15:00:00Z');
const d2028 = new Date('2028-03-15T15:00:00Z');

describe('vigencias: de los datos más el año en curso', () => {
  it('el año en curso es el de Colombia, no el de UTC', () => {
    expect(anioActual(d2027)).toBe(2027);
    expect(anioActual(d2028)).toBe(2028);
    // 1-ene-2027 a las 3 a. m. UTC = 31-dic-2026, 10 p. m. en Colombia
    expect(anioActual(new Date('2027-01-01T03:00:00Z'))).toBe(2026);
    expect(anioActual(new Date('2027-01-01T05:00:00Z'))).toBe(2027);
  });

  it('el selector trae las vigencias de los datos y el año en curso, de la más reciente a la más antigua', () => {
    const datos = [2024, 2025, 2026, 2026, 2025];
    expect(vigenciasDeDatos(datos)).toEqual([2026, 2025, 2024]);
    expect(vigenciasConActual(datos, d2027)).toEqual([2027, 2026, 2025, 2024]);
    expect(vigenciasConActual([...datos, 2027], d2028)).toEqual([2028, 2027, 2026, 2025, 2024]);
    expect(vigenciasConActual([], d2028)).toEqual([2028]);
    expect(vigenciasDeDatos([NaN, 0, null, undefined, 2026.5, 2026])).toEqual([2026]);
  });

  it('por defecto, la vigencia más reciente con datos (el 1 de enero sigue la del año anterior)', () => {
    expect(vigenciaPorDefecto([2024, 2025, 2026], d2027)).toBe(2026);
    expect(vigenciaPorDefecto([2024, 2025, 2026, 2027], d2027)).toBe(2027);
    expect(vigenciaPorDefecto([], d2028)).toBe(2028);
  });

  it('textos: «2024, 2025 y 2026» y «2024 - 2026», también con 2027 y 2028', () => {
    expect(textoVigencias([2026, 2024, 2025])).toBe('2024, 2025 y 2026');
    expect(textoVigencias([2028, 2027, 2026, 2025, 2024])).toBe('2024, 2025, 2026, 2027 y 2028');
    expect(textoVigencias([2027])).toBe('2027');
    expect(rangoVigencias([2026, 2024, 2025, 2027])).toBe('2024 - 2027');
    expect(rangoVigencias([2028], '-')).toBe('2028');
    expect(vigenciasRegistro('todas', [2027, 2025, 2026, 2024])).toBe('2024, 2025, 2026, 2027');
    expect(vigenciasRegistro('2027', [2027, 2026])).toBe('2027');
  });

  it('el informe ejecutivo nombra las vigencias de los datos, no 2024-2026 escrito a mano', () => {
    const m = {
      st: { ev: 0, ok: 0, tar: 0, sin: 0, tasa: 0, sem: 'muestra' },
      org: '',
      orgs: [],
      entes: [],
      q1: { t: null },
      q0: { t: null },
      semCount: { rojo: 0, amarillo: 0, verde: 0 },
      pend: 0,
      rows: [{ v: 2025 }, { v: 2026 }, { v: 2027 }]
    } as unknown as ModeloInforme;
    expect(narrativa(m, 'todas')[0]).toMatch(/^En las vigencias 2025, 2026 y 2027 se evaluaron/);
    expect(narrativa(m, 'todas', [2024, 2025, 2026, 2027, 2028])[0]).toMatch(
      /^En las vigencias 2024, 2025, 2026, 2027 y 2028 se evaluaron/
    );
    expect(narrativa(m, '2028', [2028])[0]).toMatch(/^En la vigencia 2028 se evaluaron/);
  });

  it('los abiertos se buscan en el año en curso y los cinco anteriores', () => {
    expect(vigenciasAbiertos(d2027)).toEqual([2027, 2026, 2025, 2024, 2023, 2022]);
    expect(vigenciasAbiertos(d2028)[0]).toBe(2028);
  });
});

describe('Cargar respuesta ORFEO: qué caso se cierra (falla 2)', () => {
  const a = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  it('sin resultados en la búsqueda no hay caso elegido', () => {
    expect(casoACerrar([], 'a')).toBeUndefined();
    expect(casoACerrar([], null)).toBeUndefined();
  });
  it('el elegido si está a la vista; si no, el primero visible', () => {
    expect(casoACerrar(a, 'b')?.id).toBe('b');
    expect(casoACerrar([{ id: 'c' }], 'b')?.id).toBe('c');
    expect(casoACerrar(a, null)?.id).toBe('a');
  });
});
