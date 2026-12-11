import { describe, expect, it } from 'vitest';
import { estadoInactividad, leerMarcaActividad, textoCuentaRegresiva } from './inactividad';

const MIN = 60_000;

describe('inactividad · reglas', () => {
  it('activo, aviso en los últimos 2 minutos y cierre a los 30', () => {
    expect(estadoInactividad(0, 27 * MIN, 30 * MIN, 2 * MIN)).toEqual({ tipo: 'activo' });
    expect(estadoInactividad(0, 28 * MIN, 30 * MIN, 2 * MIN)).toEqual({ tipo: 'aviso', segundos: 120 });
    expect(estadoInactividad(0, 29 * MIN + 59_500, 30 * MIN, 2 * MIN)).toEqual({
      tipo: 'aviso',
      segundos: 1
    });
    expect(estadoInactividad(0, 30 * MIN, 30 * MIN, 2 * MIN)).toEqual({ tipo: 'cerrar' });
    // el equipo estuvo suspendido 3 horas: cierra al despertar
    expect(estadoInactividad(0, 180 * MIN, 30 * MIN, 2 * MIN)).toEqual({ tipo: 'cerrar' });
  });
  it('un reloj que retrocede no cierra la sesión', () => {
    expect(estadoInactividad(10 * MIN, 5 * MIN, 30 * MIN, 2 * MIN)).toEqual({ tipo: 'activo' });
  });
  it('marca compartida: solo números válidos y no futuros', () => {
    expect(leerMarcaActividad('1000', 2000)).toBe(1000);
    expect(leerMarcaActividad('61999', 2000)).toBe(61999); // margen de 1 minuto
    expect(leerMarcaActividad('99999999', 2000)).toBeNull(); // en el futuro
    for (const malo of [null, undefined, '', 'abc', '-5', '1e9', '0', '12.5'])
      expect(leerMarcaActividad(malo, 2000)).toBeNull();
  });
  it('cuenta regresiva', () => {
    expect(textoCuentaRegresiva(120)).toBe('2:00');
    expect(textoCuentaRegresiva(65)).toBe('1:05');
    expect(textoCuentaRegresiva(-3)).toBe('0:00');
  });
});
