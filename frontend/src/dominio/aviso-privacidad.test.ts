// El aviso de privacidad nunca se arma con un dato pendiente, y con los dos datos completos trae lo que pide el Decreto
// 1074 de 2015 (art. 2.2.2.25.3.3).
import { describe, expect, it } from 'vitest';
import { avisoPrivacidad, DATOS_AVISO, VERSION_AVISO, type AvisoPrivacidad } from './aviso-privacidad';

const COMPLETOS = {
  correo: 'datos.ficticio@cali.gov.co',
  politica: 'https://www.cali.gov.co/politica-ficticia/'
};
const textoDe = (a: AvisoPrivacidad) =>
  [
    a.titulo,
    a.corto,
    a.version,
    ...a.secciones.flatMap(s => [
      s.titulo,
      ...s.partes.map(p => (typeof p === 'string' ? p : p.texto + ' ' + p.url))
    ])
  ].join(' ');

describe('aviso de privacidad', () => {
  it.each([
    ['correo vacío', { correo: '' }],
    ['correo en blanco', { correo: '   ' }],
    ['correo con una marca', { correo: '[POR DEFINIR]' }],
    ['correo que no es de la Alcaldía', { correo: 'alguien@gmail.com' }],
    ['política vacía', { politica: '' }],
    ['política en blanco', { politica: ' ' }],
    ['política con una marca', { politica: '[POR DEFINIR: enlace]' }],
    ['política sin https', { politica: 'http://www.cali.gov.co/politica/' }],
    ['política de otro sitio', { politica: 'https://cali.gov.co.ejemplo.com/politica/' }],
    ['política con código', { politica: 'javascript:alert(1)' }]
  ])('no existe con %s', (_, cambio) => {
    expect(avisoPrivacidad({ ...COMPLETOS, ...cambio })).toBeNull();
  });

  it('los datos escritos hoy en la app son válidos: el aviso se muestra, con esos datos', () => {
    const a = avisoPrivacidad();
    expect(a).not.toBeNull();
    const t = textoDe(a as AvisoPrivacidad);
    expect(t).toContain(DATOS_AVISO.correo);
    expect(t).toContain(DATOS_AVISO.politica);
  });

  it('completo: trae los elementos mínimos, la versión y ninguna marca pendiente', () => {
    const a = avisoPrivacidad(COMPLETOS) as AvisoPrivacidad;
    expect(a.secciones.map(s => s.titulo)).toEqual([
      'Responsable del tratamiento',
      'Qué datos tratamos',
      'Para qué',
      'Sus derechos',
      'Cómo ejercerlos',
      'Política de tratamiento',
      'Datos sensibles'
    ]);
    expect(a.version).toBe('Versión ' + VERSION_AVISO);
    const t = textoDe(a);
    expect(t).toContain('mailto:' + COMPLETOS.correo);
    expect(t).toContain(COMPLETOS.politica);
    expect(t).not.toMatch(/por definir|por verificar|pendiente|undefined|null|[[\]]|producción/i);
  });
});
