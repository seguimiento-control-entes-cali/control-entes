// @vitest-environment jsdom
// Fallas 2, 3 y 4 de la revisión por roles del 20-dic-2026 (docs/datic/REVISION_POR_ROL_20DIC.md), en la demo y con
// la fecha simulada: el 4-ene-2027 los abiertos de 2026 siguen a la vista; en 2028 aparecen los años nuevos; y
// «Cargar respuesta ORFEO» no cierra un caso que la búsqueda no muestra.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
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
const escribir = (etiqueta: RegExp | string, valor: string) =>
  fireEvent.change(screen.getByLabelText(etiqueta), { target: { value: valor } });
const ingresar = () => fireEvent.click(screen.getByRole('button', { name: 'Ingresar' }));
const menu = () => within(screen.getByRole('navigation', { name: 'Menú principal' }));
async function entrar(correo: string) {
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
/** Simula la fecha (solo Date; los temporizadores siguen siendo reales). */
const fecha = (iso: string) => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(iso));
};
const opciones = (s: HTMLElement) => [...(s as HTMLSelectElement).options].map(o => o.value);

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('Revisión por roles del 20-dic-2026', () => {
  it('falla 3 · 4-ene-2027: Alertas muestra los críticos de 2026 (antes: «Sin alertas críticas en la vigencia 2027»)', async () => {
    fecha('2027-01-04T15:00:00Z');
    montar();
    await entrar('admin.demo@cali.gov.co');
    fireEvent.click(menu().getByRole('link', { name: /Alertas y escalamiento/ }));
    await screen.findByRole('heading', { name: /requerimiento\(s\) crítico\(s\)/ });
    const tarjetas = [...document.querySelectorAll('.alert-card')].map(t => t.textContent ?? '');
    expect(tarjetas.some(t => t.includes('2026EE'))).toBe(true);
    // Alertas ya no depende de la vigencia elegida: no muestra el selector
    expect(document.getElementById('selVigencia')).toBeNull();
  });

  it('falla 3 · 4-ene-2027: Requerimientos avisa «Hay N abiertos de 2026» y deja verlos', async () => {
    fecha('2027-01-04T15:00:00Z');
    montar();
    await entrar('admin.demo@cali.gov.co');
    fireEvent.click(menu().getByRole('link', { name: 'Requerimientos' }));
    await screen.findByRole('table', { name: 'Requerimientos de la vigencia' });
    const aviso = await screen.findByText(/requerimientos? abiertos? de 2026/);
    expect(aviso.closest('#avisoOtrasVigencias')?.textContent).toMatch(
      /Hay \d+ requerimientos? abiertos? de 2026/
    );
    const selector = screen.getByLabelText('Vigencia') as HTMLSelectElement;
    expect(selector.value).toBe('2027');
    fireEvent.click(screen.getByRole('button', { name: 'Ver vigencia 2026' }));
    expect((screen.getByLabelText('Vigencia') as HTMLSelectElement).value).toBe('2026');
    // Ya en 2026, el aviso de 2026 desaparece
    await screen.findByRole('table', { name: 'Requerimientos de la vigencia' });
    expect(screen.queryByRole('button', { name: 'Ver vigencia 2026' })).toBeNull();
  });

  it('falla 3 · 4-ene-2027: Cargar respuesta ORFEO ofrece los abiertos de 2026', async () => {
    fecha('2027-01-04T15:00:00Z');
    montar();
    await entrar('admin.demo@cali.gov.co');
    fireEvent.click(menu().getByRole('link', { name: /Cargar respuesta ORFEO/ }));
    await screen.findByRole('heading', { name: 'Registrar respuesta ORFEO' });
    const sel = screen.getByLabelText('Requerimiento pendiente') as HTMLSelectElement;
    expect([...sel.options].some(o => o.textContent?.startsWith('2026EE'))).toBe(true);
  });

  it('falla 2: si la búsqueda no encuentra nada, no hay caso elegido y no se puede guardar', async () => {
    montar();
    await entrar('admin.demo@cali.gov.co');
    fireEvent.click(menu().getByRole('link', { name: /Cargar respuesta ORFEO/ }));
    await screen.findByRole('heading', { name: 'Registrar respuesta ORFEO' });
    const boton = () =>
      screen.getByRole('button', { name: /Guardar y marcar en verde/ }) as HTMLButtonElement;
    // Antes de guardar se ve qué radicado se cierra
    const sel = screen.getByLabelText('Requerimiento pendiente') as HTMLSelectElement;
    const radicado = sel.selectedOptions[0]?.textContent?.split(' · ')[0] ?? '';
    expect(document.getElementById('cCaso')?.textContent).toContain(
      'Se cerrará el requerimiento ' + radicado
    );
    expect(boton().disabled).toBe(false);
    escribir('Buscar caso', '2026EE999999');
    expect(screen.getByText(/^0 de \d+ caso\(s\)$/)).toBeTruthy();
    expect(document.getElementById('cCaso')?.textContent).toMatch(/Ningún requerimiento elegido/);
    expect(boton().disabled).toBe(true);
    expect((screen.getByLabelText('Requerimiento pendiente') as HTMLSelectElement).value).toBe('');
  });

  it('falla 4 · 15-mar-2028: los selectores de vigencia traen el año en curso y los de los datos', async () => {
    fecha('2028-03-15T15:00:00Z');
    montar();
    await entrar('admin.demo@cali.gov.co');
    fireEvent.click(menu().getByRole('link', { name: 'Histórico de radicados' }));
    const vig = await screen.findByRole('combobox', { name: 'Vigencia' });
    // El histórico incluye ahora los requerimientos registrados a mano en la app (falla 12): la semilla de la demo
    // se arma con la fecha de hoy, así que en 2028 trae radicados de 2027 y 2028
    expect(opciones(vig)).toEqual(['todas', '2028', '2027', '2026', '2025', '2024']);
    expect(screen.getByText('Todas las vigencias cargadas (Excel consolidados)')).toBeTruthy();
    fireEvent.click(menu().getByRole('link', { name: /Cumplimiento por secretaría/ }));
    const vigC = await screen.findByRole('combobox', { name: 'Vigencia' });
    expect(opciones(vigC)).toEqual(['todas', '2028', '2027', '2026', '2025', '2024']);
    // Columnas por año: las vigencias con datos
    expect(screen.getByRole('columnheader', { name: '2024 / 2025 / 2026 / 2027 / 2028' })).toBeTruthy();
  });
});

describe('Revisión por roles del 20-dic-2026 · teclado', () => {
  it('falla 14: una fila de Requerimientos se abre con Enter', async () => {
    // Fecha fija: la semilla de la demo queda en el año anterior a comienzos de enero (publicación del 1-ene-2027)
    fecha('2026-07-15T17:00:00Z');
    montar();
    await entrar('admin.demo@cali.gov.co');
    fireEvent.click(menu().getByRole('link', { name: 'Requerimientos' }));
    const tabla = await screen.findByRole('table', { name: 'Requerimientos de la vigencia' });
    const fila = within(tabla).getAllByRole('row')[1] as HTMLElement;
    expect(fila.tabIndex).toBe(0);
    fila.focus();
    fireEvent.keyDown(fila, { key: 'Enter' });
    const det = await screen.findByRole('dialog');
    expect(within(det).getByRole('heading', { level: 3 }).textContent).toBe(fila.children[1]?.textContent);
  });
});
