// @vitest-environment jsdom
// Pruebas del VALIDADOR del PR #250 (docs/datic/VALIDACION_PR_250.md): fallas 2 y 3 de la revisión por roles del
// 20-dic-2026 con fechas simuladas en el borde del año en hora de Colombia (UTC-5), el 2 y el 15 de enero de 2027 y
// en 2028, con un caso abierto de una vigencia anterior agregado a la demo (la demo arma sus casos con fechas
// relativas a «hoy», así que después de los primeros días de enero ya no trae abiertos del año anterior).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient } from '@tanstack/react-query';
import { App } from './App';
import { arrancar } from './arranque';
import type { Requerimiento } from '../dominio/requerimientos';

/** Caso abierto y vencido de otra vigencia (ficticio). */
const abierto = (vigencia: number, sufijo: string): Requerimiento => ({
  id: 'val250-' + vigencia + sufijo,
  radicado: vigencia + 'EE' + sufijo,
  vigencia,
  ente_id: 2,
  dependencia_id: 15,
  asunto: 'Caso ficticio del validador ' + vigencia,
  fecha_radicacion: vigencia + '-12-01',
  fecha_limite: vigencia + '-12-15',
  estado: 'abierto',
  orfeo_salida: null,
  fecha_cierre: null,
  soporte_path: null,
  soporte_hash: null,
  escalado_at: null
});

/** La demo con casos extra por vigencia; cuenta cuántas veces se pide cada vigencia. */
function montar(extra: Requerimiento[] = []) {
  window.location.hash = '';
  sessionStorage.setItem('ce_mfa_aviso', '1');
  const datos = arrancar({});
  const original = datos.requerimientos.lista.bind(datos.requerimientos);
  const pedidas: number[] = [];
  datos.requerimientos.lista = async (v: number) => {
    pedidas.push(v);
    return [...(await original(v)), ...extra.filter(r => r.vigencia === v)];
  };
  render(<App datos={datos} cliente={new QueryClient({ defaultOptions: { queries: { retry: false } } })} />);
  return pedidas;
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
const tarjetasAlertas = async () => {
  fireEvent.click(menu().getByRole('link', { name: /Alertas y escalamiento/ }));
  await screen.findByRole('heading', { name: /requerimiento\(s\) crítico\(s\)/ });
  return [...document.querySelectorAll('.alert-card')].map(t => t.textContent ?? '');
};
const opcionesCarga = async () => {
  fireEvent.click(menu().getByRole('link', { name: /Cargar respuesta ORFEO/ }));
  await screen.findByRole('heading', { name: 'Registrar respuesta ORFEO' });
  const sel = screen.getByLabelText('Requerimiento pendiente') as HTMLSelectElement;
  return [...sel.options].map(o => o.textContent ?? '');
};

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('validación PR #250 · borde del año en hora de Colombia', () => {
  it('31-dic-2026, 11:30 p. m. en Colombia (ya 1-ene en UTC): sigue siendo vigencia 2026', async () => {
    fecha('2027-01-01T04:30:00Z');
    montar();
    await entrar();
    fireEvent.click(menu().getByRole('link', { name: 'Requerimientos' }));
    await screen.findByRole('table', { name: 'Requerimientos de la vigencia' });
    expect((screen.getByLabelText('Vigencia') as HTMLSelectElement).value).toBe('2026');
    expect(screen.queryByRole('button', { name: /Ver vigencia/ })).toBeNull();
  });

  // Cambio del 1-ene-2027 (fix/vigencia-cambio-de-anio): sin datos del año nuevo, Requerimientos abre en 2026 (la
  // vigencia más reciente con datos, como vigenciaPorDefecto) y 2027 sigue en el selector; antes abría 2027 vacío
  it('1-ene-2027, 12:30 a. m. en Colombia: abre en 2026 (sin datos de 2027), 2027 está en el selector y los abiertos de 2026 siguen a la vista', async () => {
    fecha('2027-01-01T05:30:00Z');
    montar();
    await entrar();
    expect((await tarjetasAlertas()).some(t => t.includes('2026EE'))).toBe(true);
    expect((await opcionesCarga()).some(o => o.startsWith('2026EE'))).toBe(true);
    fireEvent.click(menu().getByRole('link', { name: 'Requerimientos' }));
    const tabla = await screen.findByRole('table', { name: 'Requerimientos de la vigencia' });
    const sel = screen.getByLabelText('Vigencia') as HTMLSelectElement;
    expect(sel.value).toBe('2026');
    // Validación PR #292: los abiertos de 2026 están EN la tabla (antes se llegaba a ellos con «Ver vigencia 2026»)
    expect(within(tabla).getAllByText(/^2026EE/).length).toBeGreaterThan(0);
    expect([...sel.options].map(o => o.value)).toContain('2027');
    expect(screen.queryByRole('button', { name: 'Ver vigencia 2026' })).toBeNull();
  });

  // El 2-ene la demo aún no tiene nada de 2027 (abre en 2026); el 15-ene ya tiene casos de 2027 (abre en 2027 y avisa)
  it.each([
    ['2027-01-02T15:00:00Z', '2026'],
    ['2027-01-15T15:00:00Z', '2027']
  ])(
    '%s: un abierto de 2026 aparece en Alertas, Carga y en Requerimientos (abre en %s)',
    async (iso, inicial) => {
      fecha(iso);
      montar([abierto(2026, '777001')]);
      await entrar();
      expect((await tarjetasAlertas()).some(t => t.includes('2026EE777001'))).toBe(true);
      expect((await opcionesCarga()).some(o => o.startsWith('2026EE777001'))).toBe(true);
      fireEvent.click(menu().getByRole('link', { name: 'Requerimientos' }));
      await screen.findByRole('table', { name: 'Requerimientos de la vigencia' });
      expect((screen.getByLabelText('Vigencia') as HTMLSelectElement).value).toBe(inicial);
      if (inicial === '2027') {
        // La demo también trae sus propios abiertos de 2026 (fechas relativas): el aviso los suma todos
        expect(await screen.findByText(/requerimientos? abiertos? de 2026/)).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: 'Ver vigencia 2026' }));
      }
      const tabla = await screen.findByRole('table', { name: 'Requerimientos de la vigencia' });
      expect(await within(tabla).findByText('2026EE777001')).toBeTruthy();
    }
  );

  it('15-mar-2028: un abierto de 2023 sigue a la vista y su vigencia entra al selector; uno de 2022 ya no (límite de 5 años)', async () => {
    fecha('2028-03-15T15:00:00Z');
    const pedidas = montar([abierto(2023, '777002'), abierto(2022, '777003')]);
    await entrar();
    const tarjetas = await tarjetasAlertas();
    expect(tarjetas.some(t => t.includes('2023EE777002'))).toBe(true);
    // Límite conocido y documentado (VALIDACION_PR_250.md): más de 5 años atrás no se consulta
    expect(tarjetas.some(t => t.includes('2022EE777003'))).toBe(false);
    expect(new Set(pedidas)).toEqual(new Set([2028, 2027, 2026, 2025, 2024, 2023]));
    fireEvent.click(menu().getByRole('link', { name: 'Requerimientos' }));
    await screen.findByRole('table', { name: 'Requerimientos de la vigencia' });
    const sel = screen.getByLabelText('Vigencia') as HTMLSelectElement;
    expect([...sel.options].map(o => o.value)).toContain('2023');
    fireEvent.click(await screen.findByRole('button', { name: 'Ver vigencia 2023' }));
    expect((screen.getByLabelText('Vigencia') as HTMLSelectElement).value).toBe('2023');
  });
});

describe('validación PR #250 · falla 2: se cierra el caso que se ve', () => {
  it('«Cerrar» desde Requerimientos llega con ESE caso; sin resultados no hay caso; al limpiar vuelve el mismo', async () => {
    // Fecha fija: la semilla de la demo queda en el año anterior a comienzos de enero (publicación del 1-ene-2027)
    fecha('2026-07-15T17:00:00Z');
    montar();
    await entrar();
    fireEvent.click(menu().getByRole('link', { name: 'Requerimientos' }));
    const tabla = await screen.findByRole('table', { name: 'Requerimientos de la vigencia' });
    const botones = within(tabla).getAllByRole('button', { name: /^Cerrar / });
    // El último (no el primero de la lista de Carga)
    const ultimo = botones[botones.length - 1] as HTMLElement;
    const radicado = (ultimo.getAttribute('aria-label') ?? '').replace('Cerrar ', '');
    fireEvent.click(ultimo);
    await screen.findByRole('heading', { name: 'Registrar respuesta ORFEO' });
    const sel = () => screen.getByLabelText('Requerimiento pendiente') as HTMLSelectElement;
    expect(sel().selectedOptions[0]?.textContent?.startsWith(radicado)).toBe(true);
    expect(document.getElementById('cCaso')?.textContent).toContain(
      'Se cerrará el requerimiento ' + radicado
    );
    escribir('Buscar caso', 'NO-EXISTE-250');
    expect(document.getElementById('cCaso')?.textContent).toMatch(/Ningún requerimiento elegido/);
    const boton = screen.getByRole('button', { name: /Guardar y marcar en verde/ }) as HTMLButtonElement;
    expect(boton.disabled).toBe(true);
    // Enviar el formulario a la fuerza (Enter en un campo) tampoco cierra nada
    fireEvent.submit(document.getElementById('cargaForm') as HTMLFormElement);
    expect(await screen.findByText('Elija el requerimiento que va a cerrar')).toBeTruthy();
    escribir('Buscar caso', '');
    expect(sel().selectedOptions[0]?.textContent?.startsWith(radicado)).toBe(true);
  });
});
