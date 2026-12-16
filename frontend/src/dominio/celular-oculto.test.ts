// Celular oculto (`********5566`): decisión C0, formato de public.ocultar_celular (supabase/41_auditoria_oculta_celular.sql).
import { describe, expect, it } from 'vitest';
import { detalleCambio } from './actividad';
import { validarTitular } from './cuentas';
import {
  celularOculto,
  estadoContacto,
  filtrarFilas,
  normalizarCelular,
  resumirDirectorio,
  textoCelular,
  validarResponsable,
  type Responsable
} from './directorio';

const OCULTO = '********5566';
const R = (organismo: string, telefono: string): Responsable => ({
  organismo,
  cargo: 'Director(a)',
  nombre: 'Persona Ficticia',
  telefono,
  correo: ''
});

describe('celular oculto', () => {
  it('se reconoce, se muestra tal cual y no sirve como número', () => {
    for (const s of [OCULTO, '**********5566', '*4567']) expect(celularOculto(s), s).toBe(true);
    for (const s of ['', null, '573001115566', '3001115566', '5566', '****'])
      expect(celularOculto(s), String(s)).toBe(false);
    expect(textoCelular(OCULTO)).toBe(OCULTO);
    expect(normalizarCelular(OCULTO)).toBe('');
    // Con números completos, igual que antes
    expect(textoCelular('3001115566')).toBe('+57 300 111 5566');
    expect([textoCelular('123'), textoCelular(''), textoCelular(null)]).toEqual(['', '', '']);
  });

  it('directorio: cuenta como responsable con celular y no como repetido ni pendiente', () => {
    const lista = [R('A', OCULTO), R('B', OCULTO), R('C', '')];
    expect(lista.map(estadoContacto)).toEqual(['oculto', 'oculto', 'celular']);
    const r = resumirDirectorio(['A', 'B', 'C'], lista);
    expect(r).toMatchObject({ listas: 2, incompletas: 1, duplicados: [] });
    expect(filtrarFilas(r.filas, '', 'pend').map(f => f.organismo)).toEqual(['C']);
    expect(filtrarFilas(r.filas, '', 'ok').map(f => f.organismo)).toEqual(['A', 'B']);
  });

  it('editar otro campo no obliga a reescribirlo; un texto con asteriscos distinto no se acepta', () => {
    const lista = [R('A', OCULTO), R('B', OCULTO)];
    const actual = lista[0] as Responsable;
    const escrito = { ...actual, nombre: 'Otra Persona' };
    expect(validarResponsable(escrito, actual, 0, lista)).toEqual({
      fila: { ...actual, nombre: 'Otra Persona' }
    });
    expect(validarResponsable({ ...escrito, telefono: '********9999' }, actual, 0, lista)).toEqual({
      error: 'El celular debe tener 10 dígitos e iniciar en 3'
    });
    expect(validarResponsable({ ...escrito, telefono: '3001112233' }, actual, 0, lista)).toMatchObject({
      fila: { telefono: '573001112233' }
    });
    const titular = { nombre: 'Persona Ficticia', correo: 'persona@cali.gov.co', telefono: OCULTO };
    expect(validarTitular(titular, null, [], OCULTO)).toBeNull();
    expect(validarTitular(titular, null, [])).toBe('El celular debe tener 10 dígitos e iniciar en 3.');
  });
});

describe('actividad · columnas del celular cifrado (script 42)', () => {
  const detalle = (cambios: Record<string, { de: unknown; a: unknown }>) =>
    detalleCambio({ accion: 'UPDATE', tabla: 'directorio', payload: {}, cambios });
  const P = '[protegido]';
  it('no muestra los nombres técnicos y conserva el cambio del celular', () => {
    expect(
      detalle({
        nombre: { de: 'A', a: 'B' },
        telefono: { de: '********2233', a: OCULTO },
        telefono_cifrado: { de: P, a: P },
        telefono_huella: { de: P, a: P }
      })
    ).toBe('Nombre: A → B; Celular: ********2233 → ********5566');
  });
  it('si solo cambió el cifrado, lo dice en palabras sencillas', () => {
    expect(detalle({ telefono_cifrado: { de: P, a: P }, telefono_huella: { de: P, a: P } })).toBe(
      'Celular: cambió (número oculto)'
    );
    expect(detalle({ telefono_cifrado: { de: null, a: P }, telefono_huella: { de: null, a: P } })).toBe(
      'Celular: quedó protegido'
    );
  });
});
