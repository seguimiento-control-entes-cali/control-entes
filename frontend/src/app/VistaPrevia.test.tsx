// @vitest-environment jsdom
// Contadores rojos del menú y vista previa por rol del Super administrador (renderNav y vpAplicar de la 2.x), en la demo.
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient } from '@tanstack/react-query';
import { App } from './App';
import { arrancar } from './arranque';

const montar = () => {
  window.location.hash = '';
  sessionStorage.setItem('ce_mfa_aviso', '1');
  return render(
    <App datos={arrancar({})} cliente={new QueryClient({ defaultOptions: { queries: { retry: false } } })} />
  );
};
const escribir = (etiqueta: RegExp, valor: string) =>
  fireEvent.change(screen.getByLabelText(etiqueta), { target: { value: valor } });
const ingresar = () => fireEvent.click(screen.getByRole('button', { name: 'Ingresar' }));
async function entrar(correo: string) {
  await screen.findByLabelText(/correo institucional/i);
  escribir(/correo institucional/i, correo);
  escribir(/contraseña/i, 'demo');
  ingresar();
  const codigo = await screen.findByLabelText(/código de 6 dígitos/i).catch(() => null);
  if (codigo) {
    fireEvent.change(codigo, { target: { value: '123456' } });
    ingresar();
  }
  await screen.findByRole('navigation', { name: 'Menú principal' });
}
const insignia = (opcion: string) =>
  screen.getByRole('link', { name: opcion }).querySelector('.badge')?.textContent ?? null;

afterEach(cleanup);

describe('3.0 · contadores del menú y vista previa por rol (demo)', () => {
  it('Super administrador: contador de avances por validar en Planes y vista previa de un enlace, de solo lectura', async () => {
    montar();
    await entrar('admin.demo@cali.gov.co');
    await waitFor(() => expect(insignia('Planes de mejoramiento')).toBe('1'), { timeout: 15000 });

    fireEvent.change(screen.getByLabelText('Vista previa por rol'), { target: { value: 'enlace' } });
    fireEvent.change(await screen.findByLabelText('Dependencia de la vista previa'), {
      target: { value: '21' }
    });
    expect((await screen.findByRole('status')).textContent).toMatch(/Vista previa: Enlace.*solo de lectura/);
    // El menú es el del enlace: sus acciones de mejora, sin Configuración ni Cuentas
    expect(await screen.findByRole('link', { name: 'Mis acciones de mejora' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Configuración' })).toBeNull();
    // Su contador: acciones vencidas o por vencer sin avance pendiente
    await waitFor(() => expect(insignia('Mis acciones de mejora')).toBe('1'), { timeout: 15000 });

    fireEvent.click(screen.getByRole('link', { name: 'Volver a mi vista' }));
    expect(await screen.findByRole('link', { name: 'Configuración' })).toBeTruthy();
    expect(screen.queryByRole('status')).toBeNull();
    expect((screen.getByLabelText('Vista previa por rol') as HTMLSelectElement).value).toBe('admin');
  }, 60000);

  it('Enlace: no tiene vista previa y su contador de planes cuenta sus acciones atrasadas', async () => {
    montar();
    await entrar('enlace.demo@cali.gov.co');
    expect(screen.queryByLabelText('Vista previa por rol')).toBeNull();
    await waitFor(() => expect(insignia('Mis acciones de mejora')).toBe('1'), { timeout: 15000 });
  }, 60000);
});
