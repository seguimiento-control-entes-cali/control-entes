// El conteo rápido de días hábiles (contarHabiles) da EXACTAMENTE lo mismo que contarlos uno por uno, en rangos
// que cruzan años, festivos que caen en domingo, Semana Santa y fechas al revés. Lo usan los estados «a hoy»
// del histórico (alDiaDeHoy), que se recalculan para cada radicado abierto.
import { describe, expect, it } from 'vitest';
import { contarHabiles } from '../src/dominio/dias-habiles';
import { sumarDias } from '../src/dominio/fechas';
import { habilesDiaPorDia, habilesEntre } from '../src/dominio/historico';

describe('contarHabiles', () => {
  it('es igual al conteo día por día en más de 15.000 rangos (2019-2031)', () => {
    let distintos = 0;
    let comparados = 0;
    const largos = [0, 1, 2, 3, 4, 5, 6, 7, 8, 13, 14, 30, 45, 61, 100, 200, 365, 366, 400, 800];
    for (let a = '2019-01-01'; a < '2031-01-01'; a = sumarDias(a, 5)) {
      for (const n of largos) {
        const b = sumarDias(a, n);
        comparados++;
        if (contarHabiles(a, b) !== habilesDiaPorDia(a, b)) distintos++;
      }
    }
    expect(comparados).toBeGreaterThan(15000);
    expect(distintos).toBe(0);
  });

  it('da 0 cuando la fecha final es igual, anterior o vacía (compara texto, como la 2.x)', () => {
    expect(contarHabiles('2026-12-28', '2026-12-28')).toBe(0);
    expect(contarHabiles('2026-12-28', '2026-12-01')).toBe(0);
    expect(contarHabiles('2026-12-28', '')).toBe(0);
    expect(habilesEntre('2026-10-01', '')).toBe(0);
  });

  it('casos conocidos con festivos: diciembre de 2026 y Semana Santa de 2027', () => {
    // 2026-12-08 (martes) y 2026-12-25 (viernes) son festivos
    expect(contarHabiles('2026-11-30', '2026-12-31')).toBe(21);
    expect(contarHabiles('2026-11-30', '2026-12-31')).toBe(habilesDiaPorDia('2026-11-30', '2026-12-31'));
    // 2027: San José se traslada al lunes 22 de marzo; Jueves y Viernes Santo son el 25 y el 26
    expect(contarHabiles('2027-03-21', '2027-03-28')).toBe(2);
  });

  it('acepta un texto más largo (timestamp) y devuelve null si la fecha no es un día real', () => {
    expect(contarHabiles('2026-12-01T10:00:00Z', '2026-12-04')).toBe(3);
    expect(contarHabiles('2026-02-27', '2026-02-30')).toBeNull();
    expect(habilesEntre('2026-02-27', '2026-02-30')).toBe(habilesDiaPorDia('2026-02-27', '2026-02-30'));
  });
});
