// @vitest-environment jsdom
// Campo «Dependencia responsable» de la ventana del hallazgo: quién lo ve, quién lo cambia y qué se advierte antes.
// Datos ficticios de la demostración.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient } from '@tanstack/react-query';
import { App } from './App';
import { arrancar } from './arranque';

const SALUD = '21';
const OTRA = '7';
const EN_FORMULACION = /Abrir Actuación especial de fiscalización a la contratación en salud/;
const EN_EJECUCION = /Abrir Auditoría de cumplimiento a la contratación/;
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

async function entrar(correo: string, plan?: RegExp) {
  window.location.hash = '';
  sessionStorage.setItem('ce_mfa_aviso', '1');
  const datos = arrancar({});
  render(
    <App demo datos={datos} cliente={new QueryClient({ defaultOptions: { queries: { retry: false } } })} />
  );
  await screen.findByLabelText(/correo institucional/i);
  fireEvent.change(screen.getByLabelText(/correo institucional/i), { target: { value: correo } });
  fireEvent.change(screen.getByLabelText(/contraseña/i), { target: { value: 'demo' } });
  fireEvent.click(screen.getByRole('button', { name: 'Ingresar' }));
  if (correo.startsWith('admin')) {
    fireEvent.change(await screen.findByLabelText(/código de 6 dígitos/i), { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ingresar' }));
  }
  const menu = within(await screen.findByRole('navigation', { name: 'Menú principal' }, { timeout: 8000 }));
  fireEvent.click(menu.getByRole('link', { name: /Planes de mejoramiento|Mis acciones de mejora/ }));
  if (plan) fireEvent.click(await screen.findByRole('button', { name: plan }, { timeout: 8000 }));
  return datos;
}
const seccion = async (numero: string) =>
  within((await screen.findByText('Hallazgo ' + numero)).closest('section') as HTMLElement);
async function editar(numero: string) {
  fireEvent.click((await seccion(numero)).getByRole('button', { name: 'Editar hallazgo' }));
  const v = within(await screen.findByRole('dialog'));
  return { v, dep: v.getByLabelText(/^Dependencia responsable/) as HTMLSelectElement };
}
const poner = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });
const guardar = (v: ReturnType<typeof within>) => fireEvent.click(v.getByRole('button', { name: /Guardar/ }));

describe.each(['control.interno.demo@cali.gov.co', 'admin.demo@cali.gov.co'])('%s', correo => {
  it('en borrador la quita y la asigna; la lista avisa «Sin dependencia asignada»', async () => {
    const confirmar = vi.spyOn(window, 'confirm').mockReturnValue(true);
    await entrar(correo, EN_FORMULACION);
    expect((await seccion('1')).queryByText('Sin dependencia asignada')).toBeNull();
    let { v, dep } = await editar('1');
    expect(dep.value).toBe(SALUD);
    expect(dep.disabled).toBe(false);
    poner(dep, '');
    expect(v.getByText(/nadie podrá formularlo/)).toBeTruthy();
    guardar(v);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(confirmar).toHaveBeenCalledTimes(1);
    expect(await (await seccion('1')).findByText('Sin dependencia asignada')).toBeTruthy();
    expect(screen.getByText('1 hallazgo sin dependencia')).toBeTruthy();
    // El filtro que ya existía lo encuentra, aunque no tenga acciones
    poner(screen.getByLabelText('Estado'), 'sindep');
    expect(screen.getByText('Hallazgo 1')).toBeTruthy();
    expect(screen.queryByText('Hallazgo 2')).toBeNull();
    poner(screen.getByLabelText('Estado'), '');
    // Sin análisis ni acciones, asignarla no necesita confirmación
    ({ v, dep } = await editar('1'));
    poner(dep, SALUD);
    guardar(v);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(confirmar).toHaveBeenCalledTimes(1);
    expect((await seccion('1')).queryByText('Sin dependencia asignada')).toBeNull();
    expect(screen.queryByText(/sin dependencia$/)).toBeNull();
  });

  it('enviado o validado: se ve, no se cambia y se explica por qué; los demás campos sí se guardan', async () => {
    await entrar(correo, EN_FORMULACION);
    let { v, dep } = await editar('2');
    expect([dep.value, dep.disabled]).toEqual([SALUD, true]);
    expect(v.getByText(/ya está enviado a Control Interno/)).toBeTruthy();
    cleanup();
    const otros = await entrar(correo, EN_EJECUCION);
    const espia = vi.spyOn(otros.planes, 'guardar');
    ({ v, dep } = await editar('1'));
    expect(dep.disabled).toBe(true);
    expect(v.getByText(/ya está validado/)).toBeTruthy();
    poner(v.getByLabelText('Efecto'), 'Efecto corregido');
    guardar(v);
    expect(await screen.findByText('Hallazgo actualizado')).toBeTruthy();
    // Sin cambiarla no se envía: una ventana abierta hace rato no pisa la que haya puesto otra persona
    expect(espia.mock.calls.map(c => 'dependencia_id' in c[1])).toEqual([false]);
  });
});

describe('cambio con trabajo de otra dependencia', () => {
  /** El hallazgo 2 trae análisis y una acción de Salud: Control Interno lo devuelve y queda editable. */
  async function devuelto() {
    const datos = await entrar('control.interno.demo@cali.gov.co', EN_FORMULACION);
    await screen.findByText('Hallazgo 2');
    fireEvent.click((await seccion('2')).getByRole('button', { name: /Devolver/ }));
    const v = within(await screen.findByRole('dialog'));
    poner(v.getByRole('textbox'), 'Corresponde a otra dependencia');
    fireEvent.click(v.getByRole('button', { name: /Devolver/ }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    return datos;
  }
  const estado = async (datos: Awaited<ReturnType<typeof devuelto>>) => {
    const x = await datos.planes.datos();
    return [
      x.hallazgos.find(h => h.id === 'h-pm-demo-3-2')?.dependencia_id,
      x.acciones.find(a => a.id === 'a-demo-3-1')?.dependencia_id
    ].map(String);
  };
  it('advierte; si se cancela no cambia nada; si se acepta pasan el hallazgo y sus acciones', async () => {
    const confirmar = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const datos = await devuelto();
    const { v, dep } = await editar('2');
    poner(dep, OTRA);
    expect(v.getByText(/recibe el análisis de causa ya escrito/)).toBeTruthy();
    expect(v.getByText(/Las acciones ya escritas \(1\) pasan a/)).toBeTruthy();
    guardar(v);
    expect(confirmar).toHaveBeenCalledTimes(1);
    expect(await estado(datos)).toEqual([SALUD, SALUD]);
    confirmar.mockReturnValue(true);
    guardar(v);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await estado(datos)).toEqual([OTRA, OTRA]);
  });
  it('si la base rechaza el hallazgo, las acciones vuelven a su dependencia y se puede guardar otra vez', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const datos = await devuelto();
    const { v, dep } = await editar('2');
    poner(dep, OTRA);
    const real = datos.planes.guardar.bind(datos.planes);
    const espia = vi.spyOn(datos.planes, 'guardar').mockImplementation(async (tipo, o, id) => {
      if (tipo === 'hall') throw new Error('RECHAZO DE PRUEBA');
      return real(tipo, o, id);
    });
    guardar(v);
    expect(await screen.findByText('RECHAZO DE PRUEBA')).toBeTruthy();
    expect(await estado(datos)).toEqual([SALUD, SALUD]);
    // Sin poder devolverlas, se avisa que quedó a medias y al repetir termina el cambio
    let n = 0;
    espia.mockImplementation(async (tipo, o, id) => {
      if (++n > 1) throw new Error('SIN RED');
      return real(tipo, o, id);
    });
    await waitFor(() =>
      expect((v.getByRole('button', { name: /Guardar/ }) as HTMLButtonElement).disabled).toBe(false)
    );
    guardar(v);
    expect(await screen.findByText(/guarde otra vez para terminar el cambio/)).toBeTruthy();
    expect(await estado(datos)).toEqual([SALUD, OTRA]);
    espia.mockRestore();
    await waitFor(() =>
      expect((v.getByRole('button', { name: /Guardar/ }) as HTMLButtonElement).disabled).toBe(false)
    );
    // Las que ya pasaron son de la nueva dependencia: no se anuncian como «de otras»
    await waitFor(() => expect(v.queryByText(/Las acciones ya escritas/)).toBeNull());
    expect(v.queryByText(/de otras dependencias/)).toBeNull();
    guardar(v);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await estado(datos)).toEqual([OTRA, OTRA]);
  });
  it('si el hallazgo sí quedó guardado y se perdió la respuesta, las acciones no se devuelven', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const datos = await devuelto();
    const { v, dep } = await editar('2');
    poner(dep, OTRA);
    const real = datos.planes.guardar.bind(datos.planes);
    vi.spyOn(datos.planes, 'guardar').mockImplementation(async (tipo, o, id) => {
      const r = await real(tipo, o, id);
      if (tipo === 'hall') throw new Error('RESPUESTA PERDIDA');
      return r;
    });
    guardar(v);
    expect(await screen.findByText('RESPUESTA PERDIDA')).toBeTruthy();
    expect(await estado(datos)).toEqual([OTRA, OTRA]);
  });
  it('se puede dejar las acciones a nombre de la dependencia anterior', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const datos = await devuelto();
    const { v, dep } = await editar('2');
    poner(dep, OTRA);
    fireEvent.click(v.getByLabelText(/Pasar también las acciones/));
    expect(v.getByText(/se quedan como están/)).toBeTruthy();
    guardar(v);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await estado(datos)).toEqual([OTRA, SALUD]);
  });
});

it('la dependencia ve a quién le corresponde, sin poder cambiarlo', async () => {
  await entrar('secretaria.demo@cali.gov.co');
  fireEvent.click(await screen.findByRole('button', { name: /^Formular hallazgo/ }, { timeout: 8000 }));
  expect((await seccion('1')).getAllByText(/Salud/).length).toBeGreaterThan(0);
  expect(screen.queryByRole('button', { name: 'Editar hallazgo' })).toBeNull();
  expect((await seccion('1')).queryByText('Sin dependencia asignada')).toBeNull();
});
