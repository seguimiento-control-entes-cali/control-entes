// @vitest-environment jsdom
// Reportes y exportación en la demo: consolidado por ente, vigencia y exportación CSV y Excel (.xlsx con formato).
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient } from '@tanstack/react-query';
import { App } from './App';
import { arrancar } from './arranque';
import { MIME_XLSX } from '../dominio/excel-descarga';
import { anioActual } from '../dominio/vigencias';

// Fecha fija (solo Date; los temporizadores siguen reales): la semilla de la demo radica sus requerimientos entre 2 y
// 60 días antes de «hoy», así que en los primeros días de enero quedaban en el año anterior y estas pruebas, que
// esperan los de la vigencia en curso, fallaban (publicación del 1-ene-2027). El cambio de año lo prueba aparte
// src/app/VigenciaCambioDeAnio.test.tsx.
vi.useFakeTimers({ toFake: ['Date'] });
vi.setSystemTime(new Date('2026-07-15T17:00:00Z'));
afterAll(() => vi.useRealTimers());

/** jsdom no trae Blob.arrayBuffer: se lee con FileReader. */
const bytes = (b: Blob) =>
  new Promise<ArrayBuffer>((ok, mal) => {
    const r = new FileReader();
    r.onload = () => ok(r.result as ArrayBuffer);
    r.onerror = () => mal(r.error);
    r.readAsArrayBuffer(b);
  });

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('3.0 · Reportes y exportación (demo)', () => {
  it('muestra el consolidado de la vigencia y exporta control_entes_<vigencia>.csv', async () => {
    window.location.hash = '';
    sessionStorage.setItem('ce_mfa_aviso', '1');
    render(
      <App
        datos={arrancar({})}
        cliente={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      />
    );
    await screen.findByLabelText(/correo institucional/i);
    fireEvent.change(screen.getByLabelText(/correo institucional/i), {
      target: { value: 'despacho.demo@cali.gov.co' }
    });
    fireEvent.change(screen.getByLabelText(/contraseña/i), { target: { value: 'demo' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ingresar' }));
    const menu = within(await screen.findByRole('navigation', { name: 'Menú principal' }));
    fireEvent.click(menu.getByRole('link', { name: 'Reportes y exportación' }));
    const Y = anioActual(); // año de Colombia, el mismo de la app (no el del reloj en UTC)
    expect(
      await screen.findByRole('heading', { name: `Consolidado de requerimientos — vigencia ${Y}` })
    ).toBeTruthy();
    const tabla = screen.getByRole('table', { name: 'Consolidado por ente de control' });
    expect(within(tabla).getAllByRole('row').length).toBeGreaterThan(2);
    const crear = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:x');
    const clic = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    let nombre = '';
    clic.mockImplementation(function (this: HTMLAnchorElement) {
      nombre = this.download;
    });
    fireEvent.click(screen.getByRole('button', { name: /Exportar CSV/ }));
    expect(crear).toHaveBeenCalled();
    expect(nombre).toBe(`control_entes_${Y}.csv`);

    // El mismo contenido en Excel: mismo nombre con .xlsx, tipo de hoja de cálculo y el archivo se puede abrir.
    const csv = crear.mock.calls.at(-1)?.[0] as Blob;
    fireEvent.click(screen.getByRole('button', { name: /Exportar Excel/ }));
    await waitFor(() => expect(nombre).toBe(`control_entes_${Y}.xlsx`));
    const xlsx = crear.mock.calls.at(-1)?.[0] as Blob;
    expect(xlsx.type).toBe(MIME_XLSX);
    const X = await import('xlsx');
    const libro = X.read(new Uint8Array(await bytes(xlsx)), { type: 'array' });
    const hoja = libro.Sheets[libro.SheetNames[0] ?? ''];
    if (!hoja) throw new Error('el libro no trae hoja');
    const filas = X.utils.sheet_to_json<unknown[]>(hoja, { header: 1 });
    const lineasCsv = new TextDecoder()
      .decode(await bytes(csv))
      .replace(/^\uFEFF/, '')
      .trim()
      .split(/\r?\n/);
    expect(filas.length).toBe(lineasCsv.length);
    expect(libro.SheetNames[0]).toBe(`Requerimientos ${Y}`);
  });
});
