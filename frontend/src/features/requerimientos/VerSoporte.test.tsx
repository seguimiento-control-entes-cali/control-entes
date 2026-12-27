// @vitest-environment jsdom
// «Ver soporte» de Requerimientos (arreglos del 26-dic-2026): igual que «Ver PDF» de planes (validación del PR #254,
// V-2), la pestaña se pide EN EL MISMO CLIC, antes de esperar el enlace temporal, para que el navegador no la bloquee;
// si el enlace falla, la pestaña vacía se cierra y se avisa.
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Datos, Perfil } from '../../datos/contratos';
import type { RequerimientoVivo } from '../../dominio/requerimientos';
import { ProveedorAvisos } from '../../shared/ui';
import { ContextoDatos } from '../sesion/contexto';
import { Detalle } from './PantallaRequerimientos';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const r = {
  id: 1,
  radicado: '2026EE004812',
  ente_id: 1,
  dependencia_id: 21,
  asunto: 'Asunto de prueba',
  fecha_radicacion: '2026-12-01',
  fecha_limite: '2026-12-15',
  estado: 'cerrado',
  orfeo_salida: '2026EE009999',
  fecha_cierre: '2026-12-10',
  soporte_path: 'req/1/soporte.pdf',
  soporte_hash: 'a'.repeat(64),
  dias: 0,
  sem: 'verde',
  venc: false,
  ente_n: 'Contraloría',
  ente_s: 'CGSC',
  dep_n: 'Dependencia'
} as unknown as RequerimientoVivo;
const perfil: Perfil = {
  id: 'u-1',
  correo: 'ci@ficticio.test',
  nombre: 'CI',
  rol: 'control_interno',
  dependenciaId: null,
  activo: true
};

function pendiente<T>() {
  let resolver: (v: T) => void = () => undefined;
  const promesa = new Promise<T>(res => (resolver = res));
  return { promesa, resolver };
}
function montar(urlSoporte: () => Promise<string>) {
  const datos = { requerimientos: { urlSoporte }, catalogos: {} } as unknown as Datos;
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ContextoDatos.Provider value={datos}>
        <ProveedorAvisos>
          <Detalle
            r={r}
            cierra={false}
            demo={false}
            alCerrar={() => {}}
            registrar={() => {}}
            perfil={perfil}
          />
        </ProveedorAvisos>
      </ContextoDatos.Provider>
    </QueryClientProvider>
  );
}

it('«Ver soporte» abre la pestaña en el mismo clic, sin acceso a la app, y le pone el enlace al llegar', async () => {
  const p = pendiente<string>();
  const urlSoporte = vi.fn(() => p.promesa);
  const pestana = { opener: {} as unknown, closed: false, location: { href: '' }, close: vi.fn() };
  const abrir = vi.spyOn(window, 'open').mockReturnValue(pestana as unknown as Window);
  montar(urlSoporte);
  fireEvent.click(screen.getByRole('button', { name: /Ver soporte/ }));
  // El enlace todavía no llega y la pestaña ya se pidió dentro del clic
  expect(abrir).toHaveBeenCalledTimes(1);
  expect(pestana.opener).toBeNull();
  expect(urlSoporte).toHaveBeenCalledWith('req/1/soporte.pdf');
  p.resolver('https://enlace-temporal/soporte.pdf');
  await waitFor(() => expect(pestana.location.href).toBe('https://enlace-temporal/soporte.pdf'));
  expect(abrir).toHaveBeenCalledTimes(1);
  expect(pestana.close).not.toHaveBeenCalled();
});

it('«Ver soporte»: si el enlace falla, la pestaña vacía se cierra y se avisa', async () => {
  const pestana = { opener: null, closed: false, location: { href: '' }, close: vi.fn() };
  vi.spyOn(window, 'open').mockReturnValue(pestana as unknown as Window);
  montar(() => Promise.reject(new Error('No tiene acceso a ese archivo.')));
  fireEvent.click(screen.getByRole('button', { name: /Ver soporte/ }));
  expect(await screen.findByText('No tiene acceso a ese archivo.')).toBeTruthy();
  expect(pestana.close).toHaveBeenCalledTimes(1);
  expect(pestana.location.href).toBe('');
});

it('«Ver soporte»: si el navegador no dio la pestaña, se abre el enlace como antes', async () => {
  const abrir = vi.spyOn(window, 'open').mockReturnValue(null);
  montar(() => Promise.resolve('https://enlace-temporal/soporte.pdf'));
  fireEvent.click(screen.getByRole('button', { name: /Ver soporte/ }));
  await waitFor(() => expect(abrir).toHaveBeenCalledTimes(2));
  expect(abrir.mock.calls[1]).toEqual(['https://enlace-temporal/soporte.pdf', '_blank', 'noopener']);
});
