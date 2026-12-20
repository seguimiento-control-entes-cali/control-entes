// @vitest-environment jsdom
// Aviso de privacidad en la app: enlace en el ingreso y en «Mi cuenta», ventana con el texto completo y, si falta uno de
// sus dos datos, nada a la vista.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient } from '@tanstack/react-query';
import type { DatosAviso } from '../dominio/aviso-privacidad';
import { App } from './App';
import { arrancar } from './arranque';

const COMPLETOS: DatosAviso = {
  correo: 'datos.ficticio@cali.gov.co',
  politica: 'https://www.cali.gov.co/politica-ficticia/'
};
const prueba = vi.hoisted(() => ({ datos: { correo: '', politica: '' } }));
vi.mock('../dominio/aviso-privacidad', async importar => {
  const real = await importar<typeof import('../dominio/aviso-privacidad')>();
  return { ...real, avisoPrivacidad: () => real.avisoPrivacidad(prueba.datos) };
});

beforeEach(() => {
  prueba.datos = { ...COMPLETOS };
  window.location.hash = '';
  sessionStorage.setItem('ce_mfa_aviso', '1');
});
afterEach(cleanup);

const abrirApp = async () => {
  render(
    <App
      demo
      datos={arrancar({})}
      cliente={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    />
  );
  return screen.findByLabelText(/correo institucional/i);
};
const miCuenta = async () => {
  fireEvent.change(await abrirApp(), { target: { value: 'control.interno.demo@cali.gov.co' } });
  fireEvent.change(screen.getByLabelText(/contraseña/i), { target: { value: 'demo' } });
  fireEvent.click(screen.getByRole('button', { name: 'Ingresar' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Mi cuenta y seguridad' }, { timeout: 8000 }));
  return screen.findByRole('dialog', { name: 'Mi cuenta y seguridad' });
};

it('ingreso: el enlace abre el texto completo; Escape lo cierra y el cursor vuelve al enlace', async () => {
  await abrirApp();
  expect(screen.getByText(/conforme a la Ley 1581 de 2012/)).toBeTruthy();
  const enlace = screen.getByRole('button', { name: 'Aviso de privacidad' });
  expect(screen.queryByRole('dialog')).toBeNull();
  fireEvent.click(enlace);
  const v = screen.getByRole('dialog', { name: 'Aviso de privacidad · Control de Entes' });
  expect(v.contains(document.activeElement)).toBe(true);
  expect(v.textContent).toContain('Responsable del tratamiento.');
  expect(v.textContent).toContain('Cómo ejercerlos.');
  expect(within(v).getByText('Aviso de privacidad · Versión 1')).toBeTruthy();
  expect(v.textContent).not.toMatch(/producción/i);
  const politica = within(v).getByRole('link', { name: /protección de datos personales/ });
  expect(politica.getAttribute('href')).toBe(COMPLETOS.politica);
  expect(politica.getAttribute('target')).toBe('_blank');
  expect(politica.getAttribute('rel')).toBe('noopener noreferrer');
  for (const c of within(v).getAllByRole('link', { name: COMPLETOS.correo }))
    expect(c.getAttribute('href')).toBe('mailto:' + COMPLETOS.correo);
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(document.activeElement).toBe(enlace);
});

it('Mi cuenta: el botón abre el mismo texto y Escape vuelve a «Mi cuenta»', async () => {
  fireEvent.click(within(await miCuenta()).getByRole('button', { name: 'Aviso de privacidad' }));
  const v = screen.getByRole('dialog', { name: 'Aviso de privacidad · Control de Entes' });
  expect(screen.getAllByRole('dialog')).toHaveLength(1);
  expect(v.textContent).toContain('Sus derechos.');
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(screen.getByRole('dialog', { name: 'Mi cuenta y seguridad' })).toBeTruthy();
});

it.each(['correo', 'politica'] as const)('sin el dato «%s» no se ve nada del aviso', async falta => {
  prueba.datos = { ...COMPLETOS, [falta]: '' };
  await abrirApp();
  expect(document.body.textContent).not.toMatch(/privacidad|Ley 1581|por definir/i);
  cleanup();
  expect((await miCuenta()).textContent).not.toMatch(/privacidad|datos personales|por definir/i);
});
