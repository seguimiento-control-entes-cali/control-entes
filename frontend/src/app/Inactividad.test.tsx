// @vitest-environment jsdom
// Cierre de sesión por inactividad (app/inactividad.tsx y su uso en App.tsx), con reloj simulado.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient } from '@tanstack/react-query';
import { App } from './App';
import { arrancar } from './arranque';
import { AvisoInactividad, CLAVE_ACTIVIDAD, useCierrePorInactividad } from './inactividad';
import { MINUTOS_INACTIVIDAD, SEGUNDOS_AVISO_INACTIVIDAD } from '../config/sesion';

const MIN = 60_000;

function Prueba({ activo = true, alCerrar }: { activo?: boolean; alCerrar: () => void }) {
  const { faltan, seguir } = useCierrePorInactividad({ activo, alCerrar, minutos: 30, segundosAviso: 120 });
  return <AvisoInactividad faltan={faltan} seguir={seguir} salir={alCerrar} />;
}
const avanzar = (ms: number) => act(() => vi.advanceTimersByTime(ms));

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-10T15:00:00Z') });
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  localStorage.clear();
});

describe('cierre por inactividad', () => {
  it('valores por defecto: 30 minutos y aviso 2 minutos antes', () => {
    expect(MINUTOS_INACTIVIDAD).toBe(30);
    expect(SEGUNDOS_AVISO_INACTIVIDAD).toBe(120);
  });

  it('avisa a los 28 minutos y cierra a los 30 una sola vez', () => {
    const alCerrar = vi.fn();
    render(<Prueba alCerrar={alCerrar} />);
    avanzar(27 * MIN);
    expect(screen.queryByText('¿Sigue ahí?')).toBeNull();
    avanzar(1 * MIN + 1000);
    expect(screen.getByText('¿Sigue ahí?')).toBeTruthy();
    expect(screen.getByText(/se cerrará por inactividad en/).textContent).toMatch(/1:5\d/);
    avanzar(2 * MIN);
    expect(alCerrar).toHaveBeenCalledTimes(1);
    avanzar(10 * MIN);
    expect(alCerrar).toHaveBeenCalledTimes(1);
  });

  it('«Seguir conectado» y cualquier actividad reinician el plazo', () => {
    const alCerrar = vi.fn();
    render(<Prueba alCerrar={alCerrar} />);
    avanzar(29 * MIN);
    fireEvent.click(screen.getByRole('button', { name: 'Seguir conectado' }));
    expect(screen.queryByText('¿Sigue ahí?')).toBeNull();
    avanzar(25 * MIN);
    fireEvent.keyDown(window, { key: 'a' });
    avanzar(25 * MIN);
    expect(alCerrar).not.toHaveBeenCalled();
    avanzar(6 * MIN);
    expect(alCerrar).toHaveBeenCalledTimes(1);
  });

  it('la actividad en otra pestaña (marca compartida) mantiene abierta esta', () => {
    const alCerrar = vi.fn();
    render(<Prueba alCerrar={alCerrar} />);
    avanzar(20 * MIN);
    localStorage.setItem(CLAVE_ACTIVIDAD, String(Date.now())); // otra pestaña tuvo actividad ahora
    avanzar(20 * MIN);
    expect(alCerrar).not.toHaveBeenCalled();
    avanzar(11 * MIN);
    expect(alCerrar).toHaveBeenCalledTimes(1);
    // la marca solo guarda una hora en milisegundos (ningún dato de la persona)
    expect(localStorage.getItem(CLAVE_ACTIVIDAD)).toMatch(/^\d+$/);
  });

  it('sin sesión no cuenta ni cierra', () => {
    const alCerrar = vi.fn();
    render(<Prueba activo={false} alCerrar={alCerrar} />);
    avanzar(120 * MIN);
    expect(alCerrar).not.toHaveBeenCalled();
  });

  it('al salir (o desmontar) se apagan los temporizadores: no cierra ni avisa después', () => {
    const alCerrar = vi.fn();
    const { rerender, unmount } = render(<Prueba alCerrar={alCerrar} />);
    avanzar(10 * MIN);
    rerender(<Prueba activo={false} alCerrar={alCerrar} />);
    avanzar(60 * MIN);
    expect(alCerrar).not.toHaveBeenCalled();
    expect(screen.queryByText('¿Sigue ahí?')).toBeNull();
    rerender(<Prueba alCerrar={alCerrar} />);
    unmount();
    avanzar(60 * MIN);
    expect(alCerrar).not.toHaveBeenCalled();
  });

  it('App: tras 30 minutos sin actividad cierra SOLO esta sesión, vuelve al ingreso y lo avisa', async () => {
    vi.useRealTimers();
    vi.useFakeTimers({ shouldAdvanceTime: true });
    window.location.hash = '';
    const datos = arrancar({});
    const salir = vi.spyOn(datos.auth, 'salir');
    render(
      <App datos={datos} cliente={new QueryClient({ defaultOptions: { queries: { retry: false } } })} />
    );
    fireEvent.change(await screen.findByLabelText(/correo institucional/i), {
      target: { value: 'enlace.demo@cali.gov.co' }
    });
    fireEvent.change(screen.getByLabelText(/contraseña/i), { target: { value: 'demo' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ingresar' }));
    await screen.findByRole('navigation', { name: 'Menú principal' });
    await avanzar(28 * MIN + 1000);
    expect(screen.getByText('¿Sigue ahí?')).toBeTruthy();
    await avanzar(2 * MIN);
    expect(await screen.findByLabelText(/correo institucional/i)).toBeTruthy();
    expect(salir).toHaveBeenCalledWith('local');
    expect(await screen.findByText(/sesión se cerró por inactividad/)).toBeTruthy();
  });
});
