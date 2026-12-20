// @vitest-environment jsdom
// Falla 5 de la revisión por roles del 20-dic-2026: al publicar una versión, la página se recargaba sola y se perdía lo
// escrito. Ahora solo se recarga sola si no se pierde nada; si no, queda el aviso «Actualizar ahora».
import { afterEach, describe, expect, it, vi } from 'vitest';
import { reiniciarEscritura, recargaSegura } from '../shared/lib';
import { recargarAlActualizar } from './arranque';

function swFalso() {
  const oyentes: (() => void)[] = [];
  return {
    controller: {},
    addEventListener: (_: 'controllerchange', f: () => void) => {
      oyentes.push(f);
    },
    cambiar: () => oyentes.forEach(f => f())
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  reiniciarEscritura();
  document.body.innerHTML = '';
});

describe('recarga por versión nueva', () => {
  it('recién abierta y sin nada escrito, recarga una sola vez (sigue resuelta la doble recarga)', () => {
    const sw = swFalso();
    let veces = 0;
    recargarAlActualizar(sw, () => veces++);
    sw.cambiar();
    sw.cambiar();
    expect(veces).toBe(1);
  });

  it('con algo escrito en un campo NO recarga (no se pierde lo escrito)', () => {
    const sw = swFalso();
    let veces = 0;
    recargarAlActualizar(sw, () => veces++);
    const campo = document.createElement('textarea');
    document.body.appendChild(campo);
    campo.value = 'Análisis de causa a medio escribir';
    campo.dispatchEvent(new Event('input', { bubbles: true }));
    sw.cambiar();
    expect(veces).toBe(0);
    expect(recargaSegura()).toBe(false);
  });

  it('con una ventana abierta NO recarga', () => {
    const sw = swFalso();
    let veces = 0;
    recargarAlActualizar(sw, () => veces++);
    const ventana = document.createElement('div');
    ventana.setAttribute('role', 'dialog');
    document.body.appendChild(ventana);
    sw.cambiar();
    expect(veces).toBe(0);
  });

  it('pasado el primer minuto y con la página a la vista NO recarga: queda el aviso', () => {
    const sw = swFalso();
    let veces = 0;
    recargarAlActualizar(sw, () => veces++);
    vi.spyOn(performance, 'now').mockReturnValue(120_000); // página abierta hace dos minutos
    sw.cambiar();
    expect(veces).toBe(0);
  });
});
