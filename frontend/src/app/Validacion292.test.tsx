// @vitest-environment jsdom
// Validación del PR #292 (cambio de año): casos que el implementador no cubrió. Fechas simuladas (solo Date).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, focusManager } from '@tanstack/react-query';
import { App } from './App';
import { arrancar } from './arranque';
import type { Requerimiento } from '../dominio/requerimientos';

function montar(cambiar?: (v: number, filas: Requerimiento[]) => Requerimiento[] | Promise<Requerimiento[]>) {
  window.location.hash = '';
  sessionStorage.setItem('ce_mfa_aviso', '1');
  const datos = arrancar({});
  const llamadas: number[] = [];
  const original = datos.requerimientos.lista.bind(datos.requerimientos);
  datos.requerimientos.lista = async (v: number) => {
    llamadas.push(v);
    const filas = await original(v);
    return cambiar ? await cambiar(v, filas) : filas;
  };
  render(<App datos={datos} cliente={new QueryClient({ defaultOptions: { queries: { retry: false } } })} />);
  return llamadas;
}
const escribir = (etiqueta: RegExp | string, valor: string) =>
  fireEvent.change(screen.getByLabelText(etiqueta), { target: { value: valor } });
const ingresar = () => fireEvent.click(screen.getByRole('button', { name: 'Ingresar' }));
const menu = () => within(screen.getByRole('navigation', { name: 'Menú principal' }));
async function entrar(correo = 'admin.demo@cali.gov.co') {
  await screen.findByLabelText(/correo institucional/i);
  escribir(/correo institucional/i, correo);
  escribir(/contraseña/i, 'demo');
  ingresar();
  if (correo.startsWith('admin')) {
    fireEvent.change(await screen.findByLabelText(/código de 6 dígitos/i), { target: { value: '123456' } });
    ingresar();
  }
  await screen.findByRole('navigation', { name: 'Menú principal' });
}
const fecha = (iso: string) => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(iso));
};
const selector = () => screen.getByRole('combobox', { name: 'Vigencia' }) as HTMLSelectElement;
const filas2024Dep21: Requerimiento = {
  id: 'validar-292-2024',
  radicado: '2024EE292001',
  vigencia: 2024,
  ente_id: 2,
  dependencia_id: 21,
  asunto: 'Caso ficticio de 2024 (validación PR #292)',
  fecha_radicacion: '2024-03-01',
  fecha_limite: '2024-03-22',
  estado: 'cerrado',
  orfeo_salida: '2024412301000292',
  fecha_cierre: '2024-03-20',
  soporte_path: null,
  soporte_hash: null,
  escalado_at: null
};
const espera = (ms: number) => new Promise(r => setTimeout(r, ms));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('validación PR #292 · cambio de año', () => {
  it('si falla la lista de un año viejo, la vigencia se decide igual (no queda «cargando»)', async () => {
    fecha('2027-01-01T17:00:00Z');
    montar((v, filas) => {
      if (v === 2022) throw new Error('falla simulada de 2022');
      return filas;
    });
    await entrar();
    fireEvent.click(menu().getByRole('link', { name: 'Requerimientos' }));
    await screen.findByRole('table', { name: 'Requerimientos de la vigencia' });
    expect(selector().value).toBe('2026');
  });

  it('si falla la lista del año más reciente con datos, abre en el siguiente con datos y se puede cambiar', async () => {
    fecha('2027-01-01T17:00:00Z');
    montar((v, filas) => {
      if (v === 2026) throw new Error('falla simulada de 2026');
      return filas;
    });
    await entrar();
    fireEvent.click(menu().getByRole('link', { name: 'Requerimientos' }));
    await screen.findByRole('table', { name: 'Requerimientos de la vigencia' });
    expect(selector().value).toBe('2025');
  });

  it('la vigencia elegida a mano no se reinicia al ir a otra pantalla y volver', async () => {
    fecha('2027-01-01T17:00:00Z');
    montar();
    await entrar();
    fireEvent.click(menu().getByRole('link', { name: 'Requerimientos' }));
    await screen.findByRole('table', { name: 'Requerimientos de la vigencia' });
    fireEvent.change(selector(), { target: { value: '2025' } });
    await screen.findByText(/requerimientos · vigencia 2025/);
    fireEvent.click(menu().getByRole('link', { name: 'Tablero y métricas' }));
    await screen.findByText('Total solicitudes');
    expect(selector().value).toBe('2025');
  });

  it('fuera de Tablero, Requerimientos y Reportes no se piden las listas (ni al entrar ni al volver a la ventana)', async () => {
    fecha('2027-01-01T17:00:00Z');
    const llamadas = montar();
    await entrar();
    await waitFor(() => expect(window.location.hash).toMatch(/mando/));
    await espera(100);
    const foco = async () => {
      act(() => {
        focusManager.setFocused(false);
        focusManager.setFocused(true);
      });
      await espera(100);
    };
    await foco();
    expect(llamadas).toEqual([]); // antes del PR tampoco se pedían en el Centro de mando
    // Al abrir Requerimientos se decide (6 listas) y se abre en 2026
    fireEvent.click(menu().getByRole('link', { name: 'Requerimientos' }));
    await screen.findByRole('table', { name: 'Requerimientos de la vigencia' });
    expect(selector().value).toBe('2026');
    // De vuelta en el Centro de mando: volver a la ventana no pide nada más
    fireEvent.click(menu().getByRole('link', { name: 'Centro de mando' }));
    await waitFor(() => expect(window.location.hash).toMatch(/mando/));
    await espera(100);
    const antes = llamadas.length;
    await foco();
    expect(llamadas.length).toBe(antes);
    act(() => focusManager.setFocused(undefined));
  });

  it('enlace (solo ve su dependencia): abre en el año más reciente con datos SUYOS; al cambiar de persona se decide de nuevo', async () => {
    fecha('2027-01-01T17:00:00Z');
    // La dependencia 21 (la del enlace de la demo) queda sin nada de 2026 y con un caso de 2024: el enlace abre en 2024
    montar((v, filas) =>
      v === 2026
        ? filas.filter(r => r.dependencia_id !== 21)
        : v === 2024
          ? [...filas, { ...filas2024Dep21 }]
          : filas
    );
    await entrar('enlace.demo@cali.gov.co');
    fireEvent.click(menu().getByRole('link', { name: 'Requerimientos' }));
    await screen.findByRole('table', { name: 'Requerimientos de la vigencia' });
    expect(selector().value).toBe('2024');
    // Misma pestaña, otra persona (admin): ve todo y abre en 2026
    fireEvent.click(screen.getByTitle('Cerrar sesión'));
    await entrar();
    fireEvent.click(menu().getByRole('link', { name: 'Requerimientos' }));
    await screen.findByRole('table', { name: 'Requerimientos de la vigencia' });
    expect(selector().value).toBe('2026');
  });

  it('mientras se decide no se muestra la vigencia del año nuevo vacía (la lista de 2026 tarda)', async () => {
    fecha('2027-01-01T17:00:00Z');
    montar(async (v, filas) => {
      if (v === 2026) await espera(400);
      return filas;
    });
    await entrar();
    fireEvent.click(menu().getByRole('link', { name: 'Requerimientos' }));
    const tabla = await screen.findByRole('table', { name: 'Requerimientos de la vigencia' });
    expect(selector().value).toBe('2026');
    expect(screen.queryByText(/requerimientos · vigencia 2027/)).toBeNull();
    expect(within(tabla).getAllByRole('row').length).toBeGreaterThan(1);
  });
});
