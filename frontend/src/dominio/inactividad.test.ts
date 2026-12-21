import { describe, expect, it } from 'vitest';
import { estadoInactividad, leerMarcaActividad, textoCuentaRegresiva } from './inactividad';

const LIMITE = 30 * 60_000;
const AVISO = 120_000;
const T0 = 1_800_000_000_000;

describe('estadoInactividad', () => {
  it.each([
    [0, { tipo: 'activo' }],
    [LIMITE - AVISO - 1, { tipo: 'activo' }],
    [LIMITE - AVISO, { tipo: 'aviso', segundos: 120 }],
    [LIMITE - 1, { tipo: 'aviso', segundos: 1 }],
    [LIMITE, { tipo: 'cerrar' }],
    [LIMITE * 20, { tipo: 'cerrar' }],
    [-5000, { tipo: 'activo' }]
  ])('quieto %i ms', (quieto, esperado) => {
    expect(estadoInactividad(T0, T0 + quieto, LIMITE, AVISO)).toEqual(esperado);
  });
});

it('leerMarcaActividad solo acepta una hora que no esté en el futuro', () => {
  expect(leerMarcaActividad(String(T0), T0 + 1)).toBe(T0);
  for (const malo of [null, undefined, '', 'x', '-1', '1.5', '0', String(T0 + 120_000)])
    expect(leerMarcaActividad(malo, T0)).toBeNull();
});

it('textoCuentaRegresiva', () => {
  expect([120, 65, 9, -3].map(textoCuentaRegresiva)).toEqual(['2:00', '1:05', '0:09', '0:00']);
});
