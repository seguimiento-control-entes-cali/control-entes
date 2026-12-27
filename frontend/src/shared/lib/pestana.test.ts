// @vitest-environment jsdom
// abrirEnlaceEnPestana (shared/lib/pestana.ts): casos que las pruebas de «Ver soporte» y «Ver PDF» no cubren
// (validación del PR #263): orden de las llamadas, pestaña cerrada por la persona antes de que llegue el enlace y
// error lanzado sin promesa.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { abrirEnlaceEnPestana } from './pestana';

afterEach(() => {
  vi.restoreAllMocks();
});

const pestanaFalsa = () => ({ opener: {} as unknown, closed: false, location: { href: '' }, close: vi.fn() });

describe('abrirEnlaceEnPestana', () => {
  it('pide la pestaña ANTES de pedir el enlace (dentro del clic)', async () => {
    const orden: string[] = [];
    const pestana = pestanaFalsa();
    vi.spyOn(window, 'open').mockImplementation(() => {
      orden.push('pestaña');
      return pestana as unknown as Window;
    });
    await abrirEnlaceEnPestana(() => {
      orden.push('enlace');
      return Promise.resolve('https://enlace/a.pdf');
    });
    expect(orden).toEqual(['pestaña', 'enlace']);
    expect(pestana.opener).toBeNull();
    expect(pestana.location.href).toBe('https://enlace/a.pdf');
  });

  it('si la persona cerró la pestaña vacía antes de que llegue el enlace, se abre como antes', async () => {
    const pestana = pestanaFalsa();
    const abrir = vi.spyOn(window, 'open').mockReturnValue(pestana as unknown as Window);
    await abrirEnlaceEnPestana(() => {
      pestana.closed = true;
      return Promise.resolve('https://enlace/b.pdf');
    });
    expect(pestana.location.href).toBe('');
    expect(abrir).toHaveBeenCalledTimes(2);
    expect(abrir.mock.calls[1]).toEqual(['https://enlace/b.pdf', '_blank', 'noopener']);
  });

  it('si pedir el enlace falla sin promesa, la pestaña vacía se cierra y el error sigue', async () => {
    const pestana = pestanaFalsa();
    const abrir = vi.spyOn(window, 'open').mockReturnValue(pestana as unknown as Window);
    await expect(
      abrirEnlaceEnPestana(() => {
        throw new Error('sin acceso');
      })
    ).rejects.toThrow('sin acceso');
    expect(pestana.close).toHaveBeenCalledTimes(1);
    expect(abrir).toHaveBeenCalledTimes(1);
  });

  it('si el navegador no dio la pestaña y el enlace falla, no abre nada y el error sigue', async () => {
    const abrir = vi.spyOn(window, 'open').mockReturnValue(null);
    await expect(abrirEnlaceEnPestana(() => Promise.reject(new Error('caído')))).rejects.toThrow('caído');
    expect(abrir).toHaveBeenCalledTimes(1);
  });
});
