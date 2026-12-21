// @vitest-environment jsdom
// Fallas de planes del 20-dic-2026: (1) Control Interno abre el PDF del soporte desde «Revisar avance»; (6) los
// números escritos a mano usan el punto para miles («1.000» = mil) y muestran lo que se guardará; (8) el doble clic
// no guarda dos veces; (10) al editar se envía la versión que se abrió, para avisar si otra persona la cambió.
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import type { Datos } from '../../datos/contratos';
import type { Accion, Avance, DatosPlanes, Hallazgo, Plan } from '../../dominio/planes';
import { ProveedorAvisos } from '../../shared/ui';
import { ContextoDatos } from '../sesion/contexto';
import { VentanaAccion, VentanaAvance, VentanaCalificacion, VentanaRevision } from './Formularios';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const VERSION = '2026-12-01T15:00:00.123456+00:00';
const plan: Plan = {
  id: 'p-1',
  formato: 'PM_01_CGSC',
  contraloria: 'CGSC',
  ejercicio: 'Auditoría de prueba',
  fecha_suscripcion: '2026-10-01',
  estado: 'en_ejecucion'
};
const hall: Hallazgo = {
  id: 'h-1',
  plan_id: 'p-1',
  numero: '1',
  descripcion: 'Hallazgo',
  dependencia_id: 21
};
const acc: Accion = {
  id: 'a-1',
  updated_at: VERSION,
  plan_id: 'p-1',
  hallazgo_id: 'h-1',
  dependencia_id: 21,
  accion: 'Capacitar al equipo',
  unidad_medida: 'Capacitaciones',
  cantidad: 2,
  fecha_inicio: '2026-10-01',
  fecha_fin: '2027-03-31',
  avance: 0,
  fecha_corte: null
};
const av: Avance = {
  id: 'v-1',
  accion_id: 'a-1',
  plan_id: 'p-1',
  dependencia_id: 21,
  fecha_corte: '2026-12-01',
  cantidad: 1,
  descripcion: 'Se capacitó a la mitad',
  estado: 'reportado',
  soporte_path: 'pm/p-1/a-1_20261201.pdf',
  soporte_hash: 'abc',
  created_at: '2026-12-01T15:00:00Z'
};
const d: DatosPlanes = { planes: [plan], hallazgos: [hall], acciones: [acc], avances: [av] };

/** Una promesa que el test resuelve cuando quiere: así el segundo clic llega mientras el primero sigue guardando. */
function pendiente<T>() {
  let resolver: (v: T) => void = () => undefined;
  const promesa = new Promise<T>(r => (resolver = r));
  return { promesa, resolver };
}
function montar(planes: Partial<Datos['planes']>, otros: Partial<Datos> = {}, hijo: ReactNode) {
  const datos = { planes, ...otros } as unknown as Datos;
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ContextoDatos.Provider value={datos}>
        <ProveedorAvisos>{hijo}</ProveedorAvisos>
      </ContextoDatos.Provider>
    </QueryClientProvider>
  );
}

it('acción: «1.000» se guarda como mil, muestra «Se guardará» y el doble clic guarda una sola vez con la versión abierta', async () => {
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  const p = pendiente<string>();
  const guardar = vi.fn(() => p.promesa);
  const cerrar = vi.fn();
  montar(
    { guardar },
    {},
    <VentanaAccion a={acc} h={hall} p={plan} deps={[{ id: 21, nombre: 'Dep' }]} d={d} alCerrar={cerrar} />
  );
  const cant = screen.getByLabelText(/Cantidad de la meta/);
  expect((cant as HTMLInputElement).value).toBe('2');
  fireEvent.change(cant, { target: { value: '1.000' } });
  expect(screen.getByText(/Se guardará: 1\.000\b/)).toBeTruthy();
  const boton = screen.getByRole('button', { name: /Guardar/ });
  fireEvent.click(boton);
  fireEvent.click(boton);
  expect(guardar).toHaveBeenCalledTimes(1);
  expect(guardar.mock.calls[0]).toEqual(['acc', expect.objectContaining({ cantidad: 1000 }), 'a-1', VERSION]);
  expect((boton as HTMLButtonElement).disabled).toBe(true);
  p.resolver('a-1');
  await waitFor(() => expect(cerrar).toHaveBeenCalled());
  expect(guardar).toHaveBeenCalledTimes(1);
});

it('acción: un número mal escrito avisa antes de guardar y no se envía', async () => {
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  const guardar = vi.fn(() => Promise.resolve('a-1'));
  montar(
    { guardar },
    {},
    <VentanaAccion a={acc} h={hall} p={plan} deps={[{ id: 21, nombre: 'Dep' }]} d={d} alCerrar={() => {}} />
  );
  fireEvent.change(screen.getByLabelText(/Cantidad de la meta/), { target: { value: '1.00.0' } });
  expect(screen.getByText(/No es un número válido/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: /Guardar/ }));
  expect(await screen.findByText('La cantidad de la meta debe ser mayor que cero')).toBeTruthy();
  expect(guardar).not.toHaveBeenCalled();
});

it('revisar avance: «Ver PDF» abre el soporte con un enlace temporal y el doble clic en Validar revisa una sola vez', async () => {
  const urlSoporte = vi.fn(() => Promise.resolve('https://enlace-temporal/soporte.pdf'));
  const abrir = vi.spyOn(window, 'open').mockReturnValue(null);
  const p = pendiente<undefined>();
  const revisar = vi.fn(() => p.promesa);
  montar(
    { revisar },
    { requerimientos: { urlSoporte } as unknown as Datos['requerimientos'] },
    <VentanaRevision v={av} d={d} dep={() => 'Dep'} alCerrar={() => {}} />
  );
  fireEvent.click(screen.getByRole('button', { name: /Ver PDF/ }));
  await waitFor(() =>
    expect(abrir).toHaveBeenCalledWith('https://enlace-temporal/soporte.pdf', '_blank', 'noopener')
  );
  expect(urlSoporte).toHaveBeenCalledWith('pm/p-1/a-1_20261201.pdf');
  const validar = screen.getByRole('button', { name: /Validar/ });
  fireEvent.click(validar);
  fireEvent.click(validar);
  fireEvent.click(screen.getByRole('button', { name: /Devolver/ }));
  expect(revisar).toHaveBeenCalledTimes(1);
  expect((validar as HTMLButtonElement).disabled).toBe(true);
  p.resolver(undefined);
  await waitFor(() => expect((validar as HTMLButtonElement).disabled).toBe(false));
});

it('revisar avance en la demostración: sin «Ver PDF» (la demo no guarda los PDF)', () => {
  montar({}, {}, <VentanaRevision v={av} d={d} dep={() => 'Dep'} demo alCerrar={() => {}} />);
  expect(screen.queryByRole('button', { name: /Ver PDF/ })).toBeNull();
});

it('calificar: el doble clic guarda una sola vez', async () => {
  const p = pendiente<string>();
  const guardar = vi.fn(() => p.promesa);
  montar(
    { guardar },
    {},
    <VentanaCalificacion a={acc} p={plan} d={d} fev="2027-04-30" alCerrar={() => {}} />
  );
  const boton = screen.getByRole('button', { name: /Guardar/ });
  fireEvent.click(boton);
  fireEvent.click(boton);
  expect(guardar).toHaveBeenCalledTimes(1);
  p.resolver('a-1');
  await waitFor(() => expect(guardar).toHaveBeenCalledTimes(1));
});

it('reportar avance: «1.500» con la meta en miles se envía como mil quinientos', async () => {
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  const reportar = vi.fn<Datos['planes']['reportar']>(() => Promise.resolve({ hash: null }));
  const meta = { ...acc, cantidad: 3000 };
  montar({ reportar }, {}, <VentanaAvance a={meta} d={{ ...d, acciones: [meta] }} alCerrar={() => {}} />);
  fireEvent.change(screen.getByLabelText(/Avance acumulado/), { target: { value: '1.500' } });
  expect(screen.getByText(/Se guardará: 1\.500\b/)).toBeTruthy();
  fireEvent.change(screen.getByLabelText(/Descripción del avance/), {
    target: { value: 'Se avanzó en la mitad de la meta' }
  });
  fireEvent.change(screen.getByLabelText(/Radicado ORFEO/), { target: { value: '202641320100012345' } });
  const boton = screen.getByRole('button', { name: /Enviar avance/ });
  fireEvent.click(boton);
  fireEvent.click(boton);
  await waitFor(() => expect(reportar).toHaveBeenCalledTimes(1));
  expect(reportar.mock.calls[0]?.[1]).toMatchObject({ cantidad: 1500 });
});

// ---------- Validación del PR #254 ----------
it('validación PR #254: tras un error al guardar la acción se puede reintentar (el candado del doble clic se suelta)', async () => {
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  const guardar = vi
    .fn<Datos['planes']['guardar']>()
    .mockRejectedValueOnce(new Error('Sin conexión con el servidor'))
    .mockResolvedValueOnce('a-1');
  montar(
    { guardar },
    {},
    <VentanaAccion a={acc} h={hall} p={plan} deps={[{ id: 21, nombre: 'Dep' }]} d={d} alCerrar={() => {}} />
  );
  const boton = screen.getByRole('button', { name: /Guardar/ }) as HTMLButtonElement;
  fireEvent.click(boton);
  expect(await screen.findByText('Sin conexión con el servidor')).toBeTruthy();
  await waitFor(() => expect(boton.disabled).toBe(false));
  fireEvent.click(boton);
  await waitFor(() => expect(guardar).toHaveBeenCalledTimes(2));
});

it('validación PR #254: «Ver PDF» abre la pestaña en el mismo clic (no la bloquea el navegador) y le pone el enlace al llegar', async () => {
  const p = pendiente<string>();
  const urlSoporte = vi.fn(() => p.promesa);
  const pestana = { opener: {} as unknown, closed: false, location: { href: '' }, close: vi.fn() };
  const abrir = vi.spyOn(window, 'open').mockReturnValue(pestana as unknown as Window);
  montar(
    {},
    { requerimientos: { urlSoporte } as unknown as Datos['requerimientos'] },
    <VentanaRevision v={av} d={d} dep={() => 'Dep'} alCerrar={() => {}} />
  );
  fireEvent.click(screen.getByRole('button', { name: /Ver PDF/ }));
  // Todavía sin enlace: la pestaña ya se pidió dentro del clic y sin acceso a esta página
  expect(abrir).toHaveBeenCalledTimes(1);
  expect(pestana.opener).toBeNull();
  p.resolver('https://enlace-temporal/soporte.pdf');
  await waitFor(() => expect(pestana.location.href).toBe('https://enlace-temporal/soporte.pdf'));
  expect(abrir).toHaveBeenCalledTimes(1);
  expect(pestana.close).not.toHaveBeenCalled();
});

it('validación PR #254: si el enlace falla, la pestaña vacía se cierra y se avisa', async () => {
  const urlSoporte = vi.fn(() => Promise.reject(new Error('No tiene acceso a ese archivo.')));
  const pestana = { opener: null, closed: false, location: { href: '' }, close: vi.fn() };
  vi.spyOn(window, 'open').mockReturnValue(pestana as unknown as Window);
  montar(
    {},
    { requerimientos: { urlSoporte } as unknown as Datos['requerimientos'] },
    <VentanaRevision v={av} d={d} dep={() => 'Dep'} alCerrar={() => {}} />
  );
  fireEvent.click(screen.getByRole('button', { name: /Ver PDF/ }));
  expect(await screen.findByText('No tiene acceso a ese archivo.')).toBeTruthy();
  expect(pestana.close).toHaveBeenCalledTimes(1);
  expect(pestana.location.href).toBe('');
});
