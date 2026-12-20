// Formatos del radicado de entrada (decisión de Erika del 20-dic-2026; FORMATOS_RADICADO en requerimientos.ts).
import { describe, expect, it } from 'vitest';
import { ejemplosRadicado, radicadoValido, validarNuevo } from './requerimientos';

describe('formatos del radicado (decisión de Erika del 20-dic-2026)', () => {
  const ok = { asunto: 'Asunto válido', fechaRadicacion: '2026-11-10', fechaLimite: '2026-11-24' };
  it('acepta 2026EE004812, E-2026-123456 y 16 dígitos seguidos (también en minúsculas y con espacios)', () => {
    for (const radicado of [
      '2026EE004812',
      ' 2026ee004812 ',
      'E-2026-123456',
      'e-2026-123456',
      '2026414301000171'
    ])
      expect(validarNuevo({ ...ok, radicado }, 2026, []), radicado).toBeNull();
    expect(radicadoValido('E-2027-000001')).toBe(true);
  });
  it('rechaza lo demás y nombra los formatos aceptados', () => {
    for (const radicado of [
      'E-2026-12345',
      'E2026123456',
      'E-26-123456',
      '202641430100017',
      '20264143010001711',
      'abc',
      // Validador del PR #250: bordes (7 dígitos, sufijos, espacios internos, guion largo, letra al final)
      'E-2026-1234567',
      'E-2026-123456-1',
      'EE-2026-123456',
      'E 2026 123456',
      'E–2026–123456',
      '2026414301000171X',
      '2026 414301000171',
      '2026EE004812X'
    ])
      expect(validarNuevo({ ...ok, radicado }, 2027, []), radicado).toBe(
        'Radicado inválido. Formatos aceptados: 2027EE004812, E-2027-123456 o 16 dígitos seguidos'
      );
    expect(ejemplosRadicado(2026)).toBe('2026EE004812, E-2026-123456 o 16 dígitos seguidos');
  });
  it('el repetido se detecta en cualquier formato', () => {
    expect(validarNuevo({ ...ok, radicado: 'e-2026-123456' }, 2026, [{ radicado: 'E-2026-123456' }])).toBe(
      'Ese radicado ya existe en esta vigencia'
    );
  });
});
