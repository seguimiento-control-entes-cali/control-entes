// Números escritos a mano en los formularios de planes (falla 6 del 20-dic-2026): en Colombia el punto separa miles y
// la coma los decimales. Con numero() (el lector de Excel de la 2.x) «1.000» quedaba en 1 y «300.000.000» daba error.
import { describe, expect, it } from 'vitest';
import { numero, numeroEscrito, numeroParaEditar, textoSeGuardara } from './planes';

describe('numeroEscrito', () => {
  it.each([
    ['1.000', 1000],
    ['300.000.000', 300000000],
    ['1.500.000,50', 1500000.5],
    ['$ 2.500.000', 2500000],
    ['1,5', 1.5],
    ['2,25', 2.25],
    ['100', 100],
    ['0', 0],
    ['2.5', 2.5],
    ['0.75', 0.75],
    ['1500.5', 1500.5],
    ['1,234.5', 1234.5],
    ['1,234,567', 1234567],
    ['45%', 45],
    ['-1.000', -1000],
    [',5', 0.5]
  ])('«%s» → %s', (t, n) => expect(numeroEscrito(t)).toBe(n));

  it.each(['', 'abc', '1.00.0', '1..000', '1,2,3', '1.000,5,0', '12.34.567', '1.000.00'])(
    '«%s» no es un número',
    t => expect(numeroEscrito(t)).toBeNaN()
  );

  it('antes (numero, la lectura del Excel) «1.000» era 1 y «300.000.000» era error: esa es la falla', () => {
    expect(numero('1.000')).toBe(1);
    expect(numero('300.000.000')).toBeNaN();
  });

  it('lo guardado vuelve al formulario sin perder decimales (1.234 no se convierte en mil doscientos)', () => {
    for (const n of [1.234, 1500.5, 100, 0.75, 300000000]) expect(numeroEscrito(numeroParaEditar(n))).toBe(n);
    expect(numeroParaEditar(null)).toBe('');
  });

  it('textoSeGuardara muestra el número con el formato de Colombia', () => {
    expect(textoSeGuardara('300.000.000')).toBe('Se guardará: 300.000.000');
    expect(textoSeGuardara('1,5')).toBe('Se guardará: 1,5');
    expect(textoSeGuardara('1.00.0')).toMatch(/^No es un número válido/);
    expect(textoSeGuardara('  ')).toBe('');
  });
});
