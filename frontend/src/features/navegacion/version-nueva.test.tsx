// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { reiniciarEscritura } from '../../shared/lib';
import { AvisoVersionNueva } from './version-nueva';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function swFalso(controlador: boolean) {
  const sw = new EventTarget() as EventTarget & {
    controller: object | null;
    getRegistration: () => Promise<{ update: () => Promise<void> }>;
  };
  sw.controller = controlador ? {} : null;
  const update = vi.fn().mockResolvedValue(undefined);
  sw.getRegistration = () => Promise.resolve({ update });
  vi.stubGlobal('navigator', { ...navigator, serviceWorker: sw });
  return { sw, update };
}

describe('Aviso de versión nueva', () => {
  it('con la app ya controlada por el service worker, un cambio de versión ofrece actualizar sin cerrar', () => {
    const { sw } = swFalso(true);
    render(<AvisoVersionNueva />);
    expect(screen.queryByRole('status')).toBeNull();
    act(() => {
      sw.dispatchEvent(new Event('controllerchange'));
    });
    expect(screen.getByRole('status').textContent).toMatch(/versión nueva/);
    expect(screen.getByRole('button', { name: 'Actualizar ahora' })).toBeTruthy();
  });

  it('la primera instalación (sin service worker previo) no muestra aviso', () => {
    const { sw } = swFalso(false);
    render(<AvisoVersionNueva />);
    act(() => {
      sw.dispatchEvent(new Event('controllerchange'));
    });
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('al volver a la ventana busca si hay versión nueva', async () => {
    const { update } = swFalso(true);
    render(<AvisoVersionNueva />);
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
      await Promise.resolve();
    });
    expect(update).toHaveBeenCalled();
  });
});

// Validador del PR #250 (falla 5): con la pestaña OCULTA la página solo se recarga sola si no se pierde nada.
describe('Aviso de versión nueva · recarga con la pestaña oculta (validación PR #250)', () => {
  const oculta = () => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
  };
  afterEach(() => {
    // Vuelve a la propiedad del prototipo y al estado inicial de la vigilancia de escritura
    delete (document as unknown as { visibilityState?: string }).visibilityState;
    reiniciarEscritura();
    document.body.innerHTML = '';
  });

  it('oculta y sin nada escrito ni ventana abierta: recarga una vez', () => {
    const { sw } = swFalso(true);
    const recargar = vi.fn();
    render(<AvisoVersionNueva recargar={recargar} />);
    oculta();
    act(() => {
      sw.dispatchEvent(new Event('controllerchange'));
    });
    expect(recargar).toHaveBeenCalledTimes(1);
  });

  it('oculta con un borrador escrito: NO recarga, ni al cambiar de visibilidad', () => {
    const { sw } = swFalso(true);
    const recargar = vi.fn();
    render(<AvisoVersionNueva recargar={recargar} />);
    const campo = document.createElement('textarea');
    document.body.appendChild(campo);
    campo.value = 'Borrador a medio escribir';
    campo.dispatchEvent(new Event('input', { bubbles: true }));
    oculta();
    act(() => {
      sw.dispatchEvent(new Event('controllerchange'));
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(recargar).not.toHaveBeenCalled();
    expect(campo.value).toBe('Borrador a medio escribir');
  });

  it('oculta con una ventana abierta (sin escribir): NO recarga', () => {
    const { sw } = swFalso(true);
    const recargar = vi.fn();
    render(<AvisoVersionNueva recargar={recargar} />);
    const ventana = document.createElement('div');
    ventana.setAttribute('role', 'dialog');
    document.body.appendChild(ventana);
    oculta();
    act(() => {
      sw.dispatchEvent(new Event('controllerchange'));
    });
    expect(recargar).not.toHaveBeenCalled();
  });
});
