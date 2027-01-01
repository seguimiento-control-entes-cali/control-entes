// @vitest-environment jsdom
// «Conectar con ORFEO» en el Centro de mando (script 71): solo lo ven el Super administrador y Control Interno; el
// botón deja una solicitud en cola (datos ficticios de la demo) y la tarjeta muestra su estado, la fecha y quién la
// pidió. Una segunda pulsación no crea otra solicitud.
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient } from '@tanstack/react-query';
import { App } from './App';
import { arrancar } from './arranque';
import { solicitudActiva, textoEstadoSolicitud, type SolicitudOrfeo } from '../dominio/solicitud-orfeo';

// Fecha fija (solo Date; los temporizadores siguen reales): la semilla de la demo radica sus requerimientos entre 2 y
// 60 días antes de «hoy», así que en los primeros días de enero quedaban en el año anterior y estas pruebas, que
// esperan los de la vigencia en curso, fallaban (publicación del 1-ene-2027). El cambio de año lo prueba aparte
// src/app/VigenciaCambioDeAnio.test.tsx.
vi.useFakeTimers({ toFake: ['Date'] });
vi.setSystemTime(new Date('2026-07-15T17:00:00Z'));
afterAll(() => vi.useRealTimers());

const montar = () => {
  window.location.hash = '';
  sessionStorage.setItem('ce_mfa_aviso', '1');
  return render(
    <App datos={arrancar({})} cliente={new QueryClient({ defaultOptions: { queries: { retry: false } } })} />
  );
};
const escribir = (etiqueta: RegExp, valor: string) =>
  fireEvent.change(screen.getByLabelText(etiqueta), { target: { value: valor } });
const ingresar = () => fireEvent.click(screen.getByRole('button', { name: 'Ingresar' }));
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
const tarjeta = async () => {
  await screen.findByText('Tablero de dependencias');
  return document.getElementById('conectar-orfeo');
};

afterEach(cleanup);

describe('3.0 · Conectar con ORFEO (demo)', () => {
  it('Super administrador: pide la revisión, queda «En cola» con fecha y quién, y no se duplica', async () => {
    montar();
    await entrar('admin.demo@cali.gov.co');
    const t = (await tarjeta()) as HTMLElement;
    expect(t).toBeTruthy();
    expect(within(t).getByText(/cuenta de ORFEO abierta en el equipo de la administradora/)).toBeTruthy();
    const boton = within(t).getByRole('button', { name: /Conectar con ORFEO/ }) as HTMLButtonElement;
    expect(boton.disabled).toBe(false);
    fireEvent.click(boton);
    expect(await screen.findByText('Solicitud enviada: la revisión de ORFEO quedó en cola.')).toBeTruthy();
    expect(within(t).getByText('En cola')).toBeTruthy();
    expect(within(t).getByText(/por admin\.demo@cali\.gov\.co/)).toBeTruthy();
    await waitFor(() => expect(boton.disabled).toBe(true));
  });

  it('Control Interno también ve la tarjeta y el botón', async () => {
    montar();
    await entrar('control.interno.demo@cali.gov.co');
    const t = (await tarjeta()) as HTMLElement;
    expect(t).toBeTruthy();
    fireEvent.click(within(t).getByRole('button', { name: /Conectar con ORFEO/ }));
    expect(await within(t).findByText('En cola')).toBeTruthy();
    expect(within(t).getByText(/por control\.interno\.demo@cali\.gov\.co/)).toBeTruthy();
  });

  it('el Despacho (alcalde) no ve la tarjeta', async () => {
    montar();
    await entrar('despacho.demo@cali.gov.co');
    expect(await tarjeta()).toBeNull();
    expect(screen.queryByRole('button', { name: /Conectar con ORFEO/ })).toBeNull();
  });

  // Validación del PR #290: la secretaría y el enlace no piden la revisión ni «Cerrar con ORFEO» (antes nada lo probaba
  // para el secretario: agregarlo a PUEDEN_CONECTAR_ORFEO no rompía ninguna prueba)
  for (const correo of ['secretaria.demo@cali.gov.co', 'enlace.demo@cali.gov.co'])
    it(`${correo.split('.')[0]}: sin «Conectar con ORFEO» ni «Cerrar con ORFEO»`, async () => {
      montar();
      await entrar(correo);
      expect(document.getElementById('conectar-orfeo')).toBeNull();
      expect(screen.queryByRole('button', { name: /Conectar con ORFEO/ })).toBeNull();
      const menu = within(screen.getByRole('navigation', { name: 'Menú principal' }));
      fireEvent.click(menu.getByRole('link', { name: 'Requerimientos' }));
      const tabla = await screen.findByRole('table', { name: 'Requerimientos de la vigencia' });
      expect(within(tabla).getAllByRole('row').length).toBeGreaterThan(1);
      expect(screen.queryByRole('button', { name: /^Cerrar con ORFEO$/ })).toBeNull();
      fireEvent.click(within(tabla).getAllByRole('row')[1] as HTMLElement);
      const det = await screen.findByRole('dialog');
      expect(within(det).queryByRole('button', { name: /Cerrar con radicado ORFEO/ })).toBeNull();
      expect(document.getElementById('conectar-orfeo')).toBeNull();
    });
});

describe('dominio · texto del estado de la solicitud', () => {
  const base: SolicitudOrfeo = {
    id: 1,
    pedido_por: 'x',
    pedido_por_email: 'a@cali.gov.co',
    rol: 'admin',
    pedido_at: '2026-12-30T13:00:00Z',
    estado: 'pendiente',
    iniciada_at: null,
    terminada_at: null,
    revisados: null,
    cerrados: null,
    nota: null
  };
  it('cada estado tiene su texto', () => {
    expect(textoEstadoSolicitud(base)).toBe('En cola');
    expect(textoEstadoSolicitud({ ...base, estado: 'en_curso' })).toBe('Revisando');
    expect(textoEstadoSolicitud({ ...base, estado: 'terminada', revisados: 40, cerrados: 3 })).toBe(
      'Listo: 40 revisados, 3 cerrados'
    );
    expect(textoEstadoSolicitud({ ...base, estado: 'fallida', nota: 'ORFEO no abrió la sesión' })).toBe(
      'No se pudo: ORFEO no abrió la sesión'
    );
    expect(textoEstadoSolicitud({ ...base, estado: 'fallida' })).toBe('No se pudo');
  });
  it('solo cola y en curso cuentan como activas', () => {
    expect(solicitudActiva(base)).toBe(true);
    expect(solicitudActiva({ ...base, estado: 'en_curso' })).toBe(true);
    expect(solicitudActiva({ ...base, estado: 'terminada' })).toBe(false);
    expect(solicitudActiva({ ...base, estado: 'fallida' })).toBe(false);
    expect(solicitudActiva(null)).toBe(false);
  });
});
