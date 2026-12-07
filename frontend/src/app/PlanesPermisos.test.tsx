// @vitest-environment jsdom
// Planes (scripts 39 y 40): lo que ve y puede hacer cada rol en la 3.0 coincide con lo que permite la base.
// Datos ficticios de la demostración.
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient } from '@tanstack/react-query';
import { App } from './App';
import { arrancar } from './arranque';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

async function entrar(correo: string) {
  window.location.hash = '';
  sessionStorage.setItem('ce_mfa_aviso', '1');
  render(
    <App
      demo
      datos={arrancar({})}
      cliente={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    />
  );
  await screen.findByLabelText(/correo institucional/i);
  fireEvent.change(screen.getByLabelText(/correo institucional/i), { target: { value: correo } });
  fireEvent.change(screen.getByLabelText(/contraseña/i), { target: { value: 'demo' } });
  fireEvent.click(screen.getByRole('button', { name: 'Ingresar' }));
  if (correo.startsWith('admin')) {
    fireEvent.change(await screen.findByLabelText(/código de 6 dígitos/i), { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ingresar' }));
  }
  return within(await screen.findByRole('navigation', { name: 'Menú principal' }, { timeout: 8000 }));
}

it('Control Interno: no ve el botón «Reportar avance» en ninguna acción (H2)', async () => {
  const menu = await entrar('control.interno.demo@cali.gov.co');
  fireEvent.click(menu.getByRole('link', { name: 'Planes de mejoramiento' }));
  fireEvent.click(
    await screen.findByRole(
      'button',
      { name: /Abrir Auditoría de cumplimiento a la contratación/ },
      { timeout: 8000 }
    )
  );
  await screen.findByText(/Hallazgos y acciones/);
  expect(screen.queryAllByRole('button', { name: /Reportar avance/ })).toHaveLength(0);
});

it('Super administrador: no ve el botón «Reportar avance» (los avances los reporta solo la dependencia)', async () => {
  const menu = await entrar('admin.demo@cali.gov.co');
  fireEvent.click(menu.getByRole('link', { name: 'Planes de mejoramiento' }));
  fireEvent.click(
    await screen.findByRole(
      'button',
      { name: /Abrir Auditoría de cumplimiento a la contratación/ },
      { timeout: 8000 }
    )
  );
  await screen.findByText(/Hallazgos y acciones/);
  expect(screen.queryAllByRole('button', { name: /Reportar avance/ })).toHaveLength(0);
});

it('Super administrador: «Nuevo plan» no ofrece «En ejecución» y empieza en formulación (H1)', async () => {
  const menu = await entrar('admin.demo@cali.gov.co');
  fireEvent.click(menu.getByRole('link', { name: 'Planes de mejoramiento' }));
  fireEvent.click(await screen.findByRole('button', { name: /Nuevo plan/ }, { timeout: 8000 }));
  const v = await screen.findByRole('dialog');
  const estado = within(v).getByLabelText('Estado') as HTMLSelectElement;
  expect(estado.value).toBe('formulacion');
  expect([...estado.options].map(o => o.value)).toEqual(['formulacion', 'cerrado']);
});

it('Dependencia: ve la pestaña «Mis documentos», sube documentos y no los envía a la papelera (H6)', async () => {
  const menu = await entrar('secretaria.demo@cali.gov.co');
  fireEvent.click(menu.getByRole('link', { name: /Planes de mejoramiento|Mis acciones de mejora/ }));
  // «Formular hallazgo…» abre el plan donde está el hallazgo de la dependencia
  fireEvent.click(await screen.findByRole('button', { name: /^Formular hallazgo/ }, { timeout: 8000 }));
  fireEvent.click(await screen.findByRole('button', { name: /^Mis documentos/ }));
  expect(await screen.findByText(/Aquí ve solo los documentos que usted subió/)).toBeTruthy();
  expect(screen.getByRole('button', { name: /Subir documento/ })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Enviar a la papelera' })).toBeNull();
});

it('Super administrador: no ve cómo editar o eliminar acciones ni el análisis de causa, pero sí editar el hallazgo (§2.3)', async () => {
  const menu = await entrar('admin.demo@cali.gov.co');
  fireEvent.click(menu.getByRole('link', { name: 'Planes de mejoramiento' }));
  fireEvent.click(
    await screen.findByRole(
      'button',
      { name: /Abrir Auditoría de cumplimiento a la contratación/ },
      { timeout: 8000 }
    )
  );
  await screen.findByText(/Hallazgos y acciones/);
  expect(screen.getAllByRole('button', { name: 'Editar hallazgo' }).length).toBeGreaterThan(0);
  expect(screen.queryAllByRole('button', { name: 'Editar acción' })).toHaveLength(0);
  expect(screen.queryAllByRole('button', { name: 'Eliminar acción' })).toHaveLength(0);
  expect(screen.queryAllByRole('button', { name: /^Acción$/ })).toHaveLength(0);
  expect(screen.queryAllByRole('button', { name: /^Análisis de causa/ })).toHaveLength(0);
});
