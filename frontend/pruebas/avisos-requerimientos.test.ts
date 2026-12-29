// Aviso de vencimiento de requerimientos (script 66): reglas de la pantalla de Configuración y valores de la demo.
import { describe, expect, it } from 'vitest';
import { datosDemo } from '../src/datos/demo';
import {
  textoAvisosRequerimientosGuardado,
  tieneAvisosRequerimientos,
  validarCopiaControlInterno
} from '../src/dominio/configuracion';

describe('aviso de vencimiento de requerimientos · Configuración', () => {
  it('el correo del enlace de Control Interno es vacío o uno solo @cali.gov.co', () => {
    expect(validarCopiaControlInterno('')).toEqual({ copia: '', error: null });
    expect(validarCopiaControlInterno('  Enlace.CI@Cali.gov.co ')).toEqual({
      copia: 'enlace.ci@cali.gov.co',
      error: null
    });
    for (const malo of [
      'ci@gmail.com',
      'ci@cali.gov.co.evil.com',
      'a@cali.gov.co,b@cali.gov.co',
      'sin-arroba'
    ])
      expect(validarCopiaControlInterno(malo).error, malo).toBe(
        'El correo del enlace de Control Interno debe ser @cali.gov.co'
      );
  });

  it('textos al guardar y aviso de que falta el script 66', () => {
    expect(textoAvisosRequerimientosGuardado(true)).toBe(
      'Aviso de vencimiento de requerimientos activado: se enviará de lunes a viernes a las 7:05 a. m.'
    );
    expect(textoAvisosRequerimientosGuardado(false)).toBe(
      'Aviso de vencimiento de requerimientos desactivado'
    );
    // Sin el 66 las columnas no llegan: la tarjeta explica cómo instalarlo
    expect(tieneAvisosRequerimientos({ dias_rojo: 5, correo_disciplinario: '' })).toBe(false);
    expect(
      tieneAvisosRequerimientos({ dias_rojo: 5, correo_disciplinario: '', avisos_req_activo: false })
    ).toBe(true);
  });

  it('en la demostración nace apagado, sin correo de Control Interno, y no hay vista previa', async () => {
    const d = datosDemo();
    const c = await d.sistema.general();
    expect(c.avisos_req_activo).toBe(false);
    expect(c.avisos_req_copia_ci).toBe('');
    await expect(d.sistema.vistaPreviaAvisosRequerimientos()).rejects.toThrow();
  });
});
