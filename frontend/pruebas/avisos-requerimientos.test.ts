// Aviso de vencimiento de requerimientos (scripts 66 y 68): reglas de la pantalla de Configuración y valores de la demo.
import { describe, expect, it } from 'vitest';
import { datosDemo } from '../src/datos/demo';
import {
  textoAvisosRequerimientosGuardado,
  textoDestinoAvisoRequerimientos,
  textoResumenCincoDias,
  tieneAvisosADependencias,
  tieneAvisosRequerimientos,
  validarCopiaControlInterno,
  type VistaPreviaAvisosRequerimientos
} from '../src/dominio/configuracion';

// Script 72 (resumen cada 5 días a Control Interno, Erika 30-dic-2026): la vista previa dice si hoy sale y cuándo el próximo
describe('aviso de requerimientos · resumen cada 5 días (script 72)', () => {
  const base: VistaPreviaAvisosRequerimientos = {
    hoy: '2026-12-31',
    dia_habil: true,
    activo: true,
    copia_ci: 'enlace.ci@cali.gov.co',
    copia_ci_requerimientos: 0,
    administradores: [],
    sin_dependencia: 0,
    dependencias: []
  };
  it('función anterior al 72: no dice nada', () => {
    expect(textoResumenCincoDias(base)).toBeNull();
  });
  it('sin la columna del 72: lo avisa', () => {
    expect(textoResumenCincoDias({ ...base, columna_72: false })).toContain('script 72');
  });
  it('hoy no toca: da la fecha del próximo y lo que llevaría', () => {
    expect(
      textoResumenCincoDias({
        ...base,
        columna_72: true,
        dia_resumen: false,
        proximo_resumen: '2027-01-04',
        ultimo_resumen: '2026-12-30',
        copia_ci_vencidos: 8,
        copia_ci_respondidos: 2
      })
    ).toBe(
      'Hoy no sale el resumen de cada 5 días. El próximo sale el 4/01/2027 (hoy llevaría 8 vencidos sin respuesta y 2 ya respondidos). El último salió el 30/12/2026.'
    );
  });
  it('hoy toca y nunca hubo uno', () => {
    expect(
      textoResumenCincoDias({
        ...base,
        columna_72: true,
        dia_resumen: true,
        proximo_resumen: '2026-12-31',
        ultimo_resumen: '',
        copia_ci_vencidos: 3
      })
    ).toBe(
      'Hoy sale el resumen de cada 5 días a Control Interno (3 vencidos sin respuesta y 0 ya respondidos). Todavía no ha salido ninguno.'
    );
  });
  // Validación del PR #291: un día de resumen sin nada que contar NO sale (index.ts: resumenEnviado solo con contenido)
  it('hoy toca pero no hay nada que contar: dice que no sale y se intenta el siguiente día hábil', () => {
    const t = textoResumenCincoDias({
      ...base,
      columna_72: true,
      dia_resumen: true,
      proximo_resumen: '2026-12-31',
      ultimo_resumen: '2026-12-24',
      copia_ci_vencidos: 0,
      copia_ci_respondidos: 0
    });
    expect(t).toBe(
      'Hoy toca el resumen de cada 5 días, pero no hay vencidos sin respuesta ni ya respondidos: no sale y se intenta el siguiente día hábil. El último salió el 24/12/2026.'
    );
    expect(t).not.toContain('Hoy sale');
  });
});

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
