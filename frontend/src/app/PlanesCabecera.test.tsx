// @vitest-environment jsdom
// Fecha de suscripción: solo se muestra cuando la suscripción está registrada. Un plan en formulación todavía no se ha
// firmado (revisión de la demo para DATIC, 9-dic-2026: mostraba una fecha futura). Mismo criterio de estado que el botón
// «Registrar la suscripción» (PantallaPlanes.tsx, p.estado === 'formulacion') y que planes-norma.ts (fechas de informe).
// Cubre los tres lugares que la mostraban: cabecera del plan, tarjeta de la lista de planes y «Mis acciones de mejora».
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient } from '@tanstack/react-query';
import { App } from './App';
import { arrancar } from './arranque';

afterEach(cleanup);

const EN_FORMULACION = /^Abrir Actuación especial de fiscalización a la contratación en salud/;
const SUSCRITO = /^Abrir Auditoría de cumplimiento a la contratación/;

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
  return within(await screen.findByRole('navigation', { name: 'Menú principal' }, { timeout: 8000 }));
}

async function abrirPlan(ejercicio: RegExp) {
  fireEvent.click(await screen.findByRole('button', { name: ejercicio }, { timeout: 8000 }));
  return within(
    (await screen.findByText(/Contraloría/, { selector: '.pm-head small' }, { timeout: 8000 })).closest(
      '.pm-head'
    ) as HTMLElement
  );
}
const fecha = (cab: ReturnType<typeof within>) =>
  cab.queryByText('Fecha de suscripción', { selector: 'small' });

describe('3.0 · Planes: fecha de suscripción solo con la suscripción registrada', () => {
  it('cabecera: un plan en formulación no la muestra; uno suscrito sí', async () => {
    const menu = await entrar('control.interno.demo@cali.gov.co');
    fireEvent.click(menu.getByRole('link', { name: /Planes de mejoramiento/ }));

    const enFormulacion = await abrirPlan(EN_FORMULACION);
    expect(enFormulacion.getByText('En formulación')).toBeTruthy();
    expect(fecha(enFormulacion)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /^Planes$/ }));
    const suscrito = await abrirPlan(SUSCRITO);
    expect(fecha(suscrito)).not.toBeNull();
  });

  it('tarjeta de la lista: «Suscrito el» solo en el plan suscrito', async () => {
    const menu = await entrar('control.interno.demo@cali.gov.co');
    fireEvent.click(menu.getByRole('link', { name: /Planes de mejoramiento/ }));

    const enFormulacion = await screen.findByRole('button', { name: EN_FORMULACION }, { timeout: 8000 });
    expect(enFormulacion.textContent).toMatch(/hallazgo/);
    expect(enFormulacion.textContent).not.toMatch(/Suscrito el/);
    expect(screen.getByRole('button', { name: SUSCRITO }).textContent).toMatch(/Suscrito el \d/);
  });

  it('«Mis acciones de mejora»: el plan en formulación dice «En formulación», sin fecha', async () => {
    const menu = await entrar('enlace.demo@cali.gov.co');
    fireEvent.click(menu.getByRole('link', { name: 'Mis acciones de mejora' }));
    expect(await screen.findByRole('heading', { name: 'Mis acciones de mejora' })).toBeTruthy();

    const seccion = (ejercicio: RegExp) =>
      (screen.getByRole('heading', { level: 3, name: ejercicio }).closest('section') as HTMLElement)
        .textContent;
    const enFormulacion = seccion(/^Actuación especial de fiscalización a la contratación en salud/);
    expect(enFormulacion).toMatch(/En formulación/);
    expect(enFormulacion).not.toMatch(/Suscrito el/);
    expect(seccion(/^Auditoría de cumplimiento a la contratación/)).toMatch(/Suscrito el \d/);
  });
});
