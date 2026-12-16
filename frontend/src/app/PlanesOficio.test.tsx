// @vitest-environment jsdom
// Planes (entrega 4c-2): «Aprobar y suscribir» bloqueado sin acciones y «Notificar» a una dependencia con acciones
// vencidas o por vencer (mensaje de la 2.x, WhatsApp abierto en otra pestaña y registro en la bitácora).
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient } from '@tanstack/react-query';
import { App } from './App';
import { arrancar } from './arranque';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

async function entrarAdmin(datos = arrancar({})) {
  window.location.hash = '';
  sessionStorage.setItem('ce_mfa_aviso', '1');
  render(
    <App demo datos={datos} cliente={new QueryClient({ defaultOptions: { queries: { retry: false } } })} />
  );
  fireEvent.change(await screen.findByLabelText(/correo institucional/i), {
    target: { value: 'admin.demo@cali.gov.co' }
  });
  fireEvent.change(screen.getByLabelText(/contraseña/i), { target: { value: 'demo' } });
  fireEvent.click(screen.getByRole('button', { name: 'Ingresar' }));
  fireEvent.change(await screen.findByLabelText(/código de 6 dígitos/i), { target: { value: '123456' } });
  fireEvent.click(screen.getByRole('button', { name: 'Ingresar' }));
  const menu = within(await screen.findByRole('navigation', { name: 'Menú principal' }, { timeout: 8000 }));
  fireEvent.click(menu.getByRole('link', { name: 'Planes de mejoramiento' }));
}

it('Registrar la suscripción: un plan en formulación sin acciones no se puede registrar; pide nombre y cargo de quien firmó', async () => {
  await entrarAdmin();
  fireEvent.click(await screen.findByRole('button', { name: /Nuevo plan/ }, { timeout: 8000 }));
  const v = await screen.findByRole('dialog');
  fireEvent.change(within(v).getByLabelText(/Nombre del ejercicio/), {
    target: { value: 'Auditoría ficticia en formulación' }
  });
  fireEvent.change(within(v).getByLabelText(/Fecha de suscripción/), { target: { value: '2026-11-01' } });
  // Script 43 (validador): al CREAR un plan no se pide quién firmó, en ningún estado (nace en formulación, H1)
  fireEvent.change(within(v).getByLabelText('Estado'), { target: { value: 'en_ejecucion' } });
  expect(within(v).queryByLabelText(/Nombre de quien firmó/)).toBeNull();
  fireEvent.change(within(v).getByLabelText('Estado'), { target: { value: 'formulacion' } });
  // En formulación el formulario no pide quién firmó (script 43)
  expect(within(v).queryByLabelText(/Nombre de quien firmó/)).toBeNull();
  fireEvent.click(within(v).getByRole('button', { name: /Guardar/ }));
  expect(screen.queryByRole('button', { name: /Aprobar y suscribir/ })).toBeNull();
  fireEvent.click(await screen.findByRole('button', { name: /Registrar la suscripción/ }));
  const a = await screen.findByRole('dialog', { name: /Registrar la suscripción del plan/ });
  expect(within(a).getByText('El plan no tiene acciones.')).toBeTruthy();
  expect(
    (within(a).getByRole('button', { name: /Registrar la suscripción/ }) as HTMLButtonElement).disabled
  ).toBe(true);
  // Script 43: nombre y cargo de quien firmó, y la nota de que Control Interno registra, no aprueba ni refrenda
  expect(within(a).getByLabelText(/Nombre de quien firmó/)).toBeTruthy();
  expect(within(a).getByLabelText(/Cargo de quien firmó/)).toBeTruthy();
  expect(within(a).getByText(/no lo aprueba ni lo refrenda/)).toBeTruthy();
  // Decisión de Erika (8-dic-2026): por defecto firma el Alcalde (Configuración) y no se edita; otro firmante es la
  // excepción (casilla), que habilita los campos
  const nom = within(a).getByLabelText(/Nombre de quien firmó/) as HTMLInputElement;
  const car = within(a).getByLabelText(/Cargo de quien firmó/) as HTMLInputElement;
  expect(await within(a).findByDisplayValue('Nombre Ficticio del Alcalde')).toBe(nom);
  expect(car.value).toBe('Alcalde Distrital de Santiago de Cali');
  expect([nom.readOnly, car.readOnly]).toEqual([true, true]);
  fireEvent.click(within(a).getByLabelText(/Lo firmó otra persona \(delegado\)/));
  expect([nom.readOnly, car.readOnly]).toEqual([false, false]);
  fireEvent.change(car, { target: { value: 'Delegado ficticio' } });
  expect(car.value).toBe('Delegado ficticio');
  expect(nom.value).toBe('Nombre Ficticio del Alcalde');
});

it('Notificar: mensaje de la 2.x a la dependencia y registro al abrir WhatsApp', async () => {
  const abrir = vi.spyOn(window, 'open').mockReturnValue(null);
  await entrarAdmin();
  fireEvent.click(
    (await screen.findAllByRole('button', { name: /Notificar/ }, { timeout: 8000 }))[0] as HTMLElement
  );
  const v = await screen.findByRole('dialog');
  const msg = within(v).getByLabelText('Mensaje') as HTMLTextAreaElement;
  expect(msg.value).toMatch(/^Respetado\(a\) secretario\(a\) \/ director\(a\):/);
  expect(msg.value).toMatch(/Despacho del Alcalde$/);
  fireEvent.change(within(v).getByLabelText('Celular (WhatsApp)'), { target: { value: '300 123 4567' } });
  fireEvent.click(within(v).getByRole('button', { name: /WhatsApp/ }));
  expect(await screen.findByText('Notificación preparada y registrada en la bitácora')).toBeTruthy();
  expect(String(abrir.mock.calls[0]?.[0])).toMatch(/^https:\/\/wa\.me\/573001234567\?text=Respetado/);
});

// 2.º validador del 43 (8-dic-2026): V-4 comprobado en lo que se ENVÍA (no solo en lo que se ve) y la 3.0 sin el 43.
async function crearPlanEnFormulacion(nombre: string) {
  fireEvent.click(await screen.findByRole('button', { name: /Nuevo plan/ }, { timeout: 8000 }));
  const v = await screen.findByRole('dialog');
  fireEvent.change(within(v).getByLabelText(/Nombre del ejercicio/), { target: { value: nombre } });
  fireEvent.change(within(v).getByLabelText(/Fecha de suscripción/), { target: { value: '2026-11-01' } });
  fireEvent.click(within(v).getByRole('button', { name: /Guardar/ }));
}

it('V-4: al crear un plan (con el 43) no se envían nombre ni cargo de quien firmó', async () => {
  const datos = arrancar({});
  const guardar = vi.spyOn(datos.planes, 'guardar');
  await entrarAdmin(datos);
  await crearPlanEnFormulacion('Auditoría ficticia V-4');
  await screen.findByRole('button', { name: /Registrar la suscripción/ });
  const alta = guardar.mock.calls.find(c => c[0] === 'plan' && c[2] == null);
  expect(alta).toBeTruthy();
  expect(Object.keys(alta?.[1] ?? {})).not.toContain('suscrito_nombre');
  expect(Object.keys(alta?.[1] ?? {})).not.toContain('suscrito_cargo');
});

it('sin el 43 (v43 = false) la ventana registra la suscripción como antes: no pide quién firmó', async () => {
  const datos = arrancar({});
  const original = datos.planes.datos.bind(datos.planes);
  vi.spyOn(datos.planes, 'datos').mockImplementation(async () => ({ ...(await original()), v43: false }));
  await entrarAdmin(datos);
  await crearPlanEnFormulacion('Auditoría ficticia sin el 43');
  fireEvent.click(await screen.findByRole('button', { name: /Registrar la suscripción/ }));
  const a = await screen.findByRole('dialog', { name: /Registrar la suscripción del plan/ });
  expect(within(a).getByLabelText(/Fecha de suscripción/)).toBeTruthy();
  expect(within(a).queryByLabelText(/Nombre de quien firmó/)).toBeNull();
  expect(within(a).queryByLabelText(/Lo firmó otra persona/)).toBeNull();
});
