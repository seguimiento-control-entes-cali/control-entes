// @vitest-environment jsdom
// Cambio de año (publicación del 1-ene-2027, rama fix/vigencia-cambio-de-anio): el 1 de enero, mientras no se registre
// ni se cargue nada del año nuevo, Tablero, Requerimientos y Reportes abrían en la vigencia del año nuevo VACÍA
// (comun.tsx iniciaba la vigencia con anioActual()). Ahora abren en la vigencia más reciente con requerimientos
// (vigenciaPorDefecto, dominio/vigencias.ts) y el año nuevo sigue en el selector para elegirlo.
// Fechas simuladas (solo Date; los temporizadores siguen reales). La demo arma sus casos entre 2 y 60 días antes de
// «hoy»: el 1-ene-2027 todos quedan en 2026 o antes, igual que en producción antes de cargar el Excel de 2027.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient } from '@tanstack/react-query';
import { App } from './App';
import { arrancar } from './arranque';
import type { Requerimiento } from '../dominio/requerimientos';

function montar(cambiar?: (v: number, filas: Requerimiento[]) => Requerimiento[]) {
  window.location.hash = '';
  sessionStorage.setItem('ce_mfa_aviso', '1');
  const datos = arrancar({});
  if (cambiar) {
    const original = datos.requerimientos.lista.bind(datos.requerimientos);
    datos.requerimientos.lista = async (v: number) => cambiar(v, await original(v));
  }
  render(<App datos={datos} cliente={new QueryClient({ defaultOptions: { queries: { retry: false } } })} />);
}
const escribir = (etiqueta: RegExp | string, valor: string) =>
  fireEvent.change(screen.getByLabelText(etiqueta), { target: { value: valor } });
const ingresar = () => fireEvent.click(screen.getByRole('button', { name: 'Ingresar' }));
const menu = () => within(screen.getByRole('navigation', { name: 'Menú principal' }));
async function entrar() {
  await screen.findByLabelText(/correo institucional/i);
  escribir(/correo institucional/i, 'admin.demo@cali.gov.co');
  escribir(/contraseña/i, 'demo');
  ingresar();
  fireEvent.change(await screen.findByLabelText(/código de 6 dígitos/i), { target: { value: '123456' } });
  ingresar();
  await screen.findByRole('navigation', { name: 'Menú principal' });
}
const fecha = (iso: string) => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(iso));
};
const selector = () => screen.getByRole('combobox', { name: 'Vigencia' }) as HTMLSelectElement;
const opciones = () => [...selector().options].map(o => o.value);
const kpi = (n: string) => Number(screen.getByText(n).nextElementSibling?.textContent ?? 'NaN');

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('cambio de año · vigencia con que abren Tablero y Requerimientos', () => {
  it('1-ene-2027, sin datos del año nuevo: Tablero y Requerimientos abren en 2026 y 2027 está en el selector', async () => {
    fecha('2027-01-01T17:00:00Z'); // mediodía en Colombia
    montar();
    await entrar();
    fireEvent.click(menu().getByRole('link', { name: 'Tablero y métricas' }));
    await screen.findByText('Total solicitudes');
    await waitFor(() => expect(kpi('Total solicitudes')).toBeGreaterThan(0));
    expect(selector().value).toBe('2026');
    expect(opciones()).toContain('2027');
    expect(opciones()).toContain('2026');

    fireEvent.click(menu().getByRole('link', { name: 'Requerimientos' }));
    const tabla = await screen.findByRole('table', { name: 'Requerimientos de la vigencia' });
    const filas = within(tabla).getAllByRole('row').length - 1;
    expect(filas).toBeGreaterThan(0);
    expect(screen.getByText(`${filas} de ${filas} requerimientos · vigencia 2026`)).toBeTruthy();

    // El año nuevo se puede elegir (vacío, sin error)
    fireEvent.change(selector(), { target: { value: '2027' } });
    expect(await screen.findByText(/0 de 0 requerimientos · vigencia 2027/)).toBeTruthy();
  });

  it('1-ene-2027, con un requerimiento ya registrado de 2027: abre en 2027', async () => {
    fecha('2027-01-01T17:00:00Z');
    montar((v, filas) =>
      v === 2027
        ? [
            {
              id: 'anio-nuevo-1',
              radicado: '2027EE000001',
              vigencia: 2027,
              ente_id: 2,
              dependencia_id: 15,
              asunto: 'Caso ficticio del año nuevo',
              fecha_radicacion: '2027-01-01',
              fecha_limite: '2027-01-22',
              estado: 'abierto',
              orfeo_salida: null,
              fecha_cierre: null,
              soporte_path: null,
              soporte_hash: null,
              escalado_at: null
            }
          ]
        : filas
    );
    await entrar();
    fireEvent.click(menu().getByRole('link', { name: 'Requerimientos' }));
    const tabla = await screen.findByRole('table', { name: 'Requerimientos de la vigencia' });
    expect(await within(tabla).findByText('2027EE000001')).toBeTruthy();
    expect(selector().value).toBe('2027');
  });

  it('sin ningún requerimiento en las vigencias recientes: abre en el año en curso', async () => {
    fecha('2027-01-01T17:00:00Z');
    montar(() => []);
    await entrar();
    fireEvent.click(menu().getByRole('link', { name: 'Requerimientos' }));
    await screen.findByRole('table', { name: 'Requerimientos de la vigencia' });
    expect(selector().value).toBe('2027');
  });
});
