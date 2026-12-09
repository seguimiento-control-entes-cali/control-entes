// @vitest-environment jsdom
// Cabecera del plan: la «Fecha de suscripción» solo se muestra cuando la suscripción está registrada. Un plan en
// formulación todavía no se ha firmado (revisión de la demo para DATIC, 9-dic-2026: mostraba una fecha futura).
// Mismo criterio de estado que el botón «Registrar la suscripción» (PantallaPlanes.tsx, p.estado === 'formulacion').
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient } from '@tanstack/react-query';
import { App } from './App';
import { arrancar } from './arranque';

afterEach(cleanup);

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

describe('3.0 · Planes: fecha de suscripción en la cabecera', () => {
  it('un plan en formulación no la muestra; uno suscrito sí', async () => {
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
    fireEvent.change(screen.getByLabelText(/correo institucional/i), {
      target: { value: 'control.interno.demo@cali.gov.co' }
    });
    fireEvent.change(screen.getByLabelText(/contraseña/i), { target: { value: 'demo' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ingresar' }));
    const menu = within(await screen.findByRole('navigation', { name: 'Menú principal' }, { timeout: 8000 }));
    fireEvent.click(menu.getByRole('link', { name: /Planes de mejoramiento/ }));

    const enFormulacion = await abrirPlan(
      /^Abrir Actuación especial de fiscalización a la contratación en salud/
    );
    expect(enFormulacion.getByText('En formulación')).toBeTruthy();
    expect(fecha(enFormulacion)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /^Planes$/ }));
    const suscrito = await abrirPlan(/^Abrir Auditoría de cumplimiento a la contratación/);
    expect(fecha(suscrito)).not.toBeNull();
  });
});
