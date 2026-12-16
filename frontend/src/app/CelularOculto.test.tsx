// @vitest-environment jsdom
// Celular oculto en las pantallas: se ve tal cual y no se ofrece WhatsApp con él. Demo con el directorio enmascarado
// como lo entregará el servidor a secretario y enlace (decisión C0).
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient } from '@tanstack/react-query';
import { App } from './App';
import { arrancar } from './arranque';

const OCULTO = '********5566';
function montar(telefono: string) {
  window.location.hash = '';
  sessionStorage.setItem('ce_mfa_aviso', '1');
  const datos = arrancar({});
  const leer = datos.directorio.responsables.bind(datos.directorio);
  const directorio = {
    ...datos.directorio,
    responsables: async () => (await leer()).map(r => ({ ...r, nombre: 'Persona Ficticia', telefono }))
  };
  render(
    <App
      datos={{ ...datos, directorio }}
      cliente={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    />
  );
}
const escribir = (etiqueta: RegExp, valor: string) =>
  fireEvent.change(screen.getByLabelText(etiqueta), { target: { value: valor } });
async function entrarEnlace() {
  await screen.findByLabelText(/correo institucional/i);
  escribir(/correo institucional/i, 'enlace.demo@cali.gov.co');
  escribir(/contraseña/i, 'demo');
  fireEvent.click(screen.getByRole('button', { name: 'Ingresar' }));
  await screen.findByRole('navigation', { name: 'Menú principal' });
}
const ir = (nombre: RegExp) =>
  fireEvent.click(
    within(screen.getByRole('navigation', { name: 'Menú principal' })).getByRole('link', { name: nombre })
  );

afterEach(cleanup);

describe('3.0 · celular oculto para el enlace', () => {
  it('Expediente lo muestra tal cual; Alertas no ofrece WhatsApp con él', async () => {
    montar(OCULTO);
    await entrarEnlace();
    ir(/^Mi dependencia$/);
    expect((await screen.findAllByText(t => t.includes(OCULTO))).length).toBeGreaterThan(0);
    ir(/Alertas y escalamiento/);
    expect((await screen.findAllByRole('link', { name: /correo/i })).length).toBeGreaterThan(0);
    expect(screen.queryByRole('link', { name: /whatsapp/i })).toBeNull();
  });

  it('con el número completo todo sigue igual', async () => {
    montar('573001115566');
    await entrarEnlace();
    ir(/^Mi dependencia$/);
    expect((await screen.findAllByText(t => t.includes('+57 300 111 5566'))).length).toBeGreaterThan(0);
    ir(/Alertas y escalamiento/);
    const wa = await screen.findAllByRole('link', { name: /whatsapp/i });
    expect(wa[0]?.getAttribute('href')).toContain('wa.me/573001115566?');
  });
});
