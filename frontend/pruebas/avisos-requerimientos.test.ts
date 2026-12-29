// Aviso de vencimiento de requerimientos (scripts 66 y 68): reglas de la pantalla de Configuración y valores de la demo.
import { describe, expect, it } from 'vitest';
import { datosDemo } from '../src/datos/demo';
import {
  textoAvisosRequerimientosGuardado,
  textoDestinoAvisoRequerimientos,
  tieneAvisosADependencias,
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
      'Aviso de vencimiento de requerimientos activado: se enviará de lunes a viernes a las 8:00 a. m.'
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
    expect(c.avisos_req_a_dependencias).toBe(false); // script 68: solo al enlace de Control Interno
    await expect(d.sistema.vistaPreviaAvisosRequerimientos()).rejects.toThrow();
  });
});

describe('aviso de vencimiento de requerimientos · solo Control Interno (script 68)', () => {
  it('la casilla «Enviar también a las dependencias» solo aparece con el 68 instalado', () => {
    const base = { dias_rojo: 5, correo_disciplinario: '', avisos_req_activo: true };
    expect(tieneAvisosADependencias(base)).toBe(false);
    expect(tieneAvisosADependencias({ ...base, avisos_req_a_dependencias: false })).toBe(true);
  });

  it('el texto dice a quién va el aviso', () => {
    expect(textoDestinoAvisoRequerimientos(false)).toBe(
      'Por ahora se envía solo al enlace de Control Interno; las dependencias no lo reciben.'
    );
    expect(textoDestinoAvisoRequerimientos(true)).toBe(
      'Se envía a cada dependencia (con copia al Super administrador) y la copia al enlace de Control Interno.'
    );
  });
});
