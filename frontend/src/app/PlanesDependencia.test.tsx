// @vitest-environment jsdom
// Campo «Dependencia responsable» de la ventana del hallazgo: quién lo ve, quién lo cambia y qué se advierte antes.
// Datos ficticios de la demostración.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, onlineManager } from '@tanstack/react-query';
import { App } from './App';
import { arrancar } from './arranque';

const SALUD = '21';
const OTRA = '7';
const EN_FORMULACION = /Abrir Actuación especial de fiscalización a la contratación en salud/;
const EN_EJECUCION = /Abrir Auditoría de cumplimiento a la contratación/;
afterEach(() => {
  onlineManager.setOnline(true);
  cleanup();
  vi.restoreAllMocks();
});

async function entrar(
  correo: string,
  plan?: RegExp,
  preparar?: (d: ReturnType<typeof arrancar>) => Promise<unknown>
) {
  window.location.hash = '';
  sessionStorage.setItem('ce_mfa_aviso', '1');
  const datos = arrancar({});
  await preparar?.(datos);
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
    // En borrador se asigna con «Editar hallazgo»: el botón de completar es solo para uno validado
    expect((await seccion('1')).queryByRole('button', { name: /Asignar dependencia/ })).toBeNull();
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

// Script 55: lo importado en un plan ya suscrito entra validado; si quedó sin dependencia, se completa una sola vez
describe('completar la dependencia de un hallazgo validado', () => {
  const PLAN = /Abrir Auditoría ficticia sin dependencias/;
  const accion = (dependencia_id: number | null) => ({
    accion: 'Acción ficticia',
    meta: 'Meta ficticia',
    unidad_medida: 'Porcentaje',
    cantidad: 100,
    avance: 0,
    fecha_inicio: '2026-01-15',
    fecha_fin: '2026-12-31',
    dependencia_id
  });
  /** Texto con espacios de más, como puede venir del Excel: reenviarlo recortado sería otro cambio y la base lo rechaza. */
  const TEXTO = ' Hallazgo ficticio importado. ';
  const CARGA = {
    plan: {
      formato: 'PM_01_CGSC',
      contraloria: 'Contraloría General de Santiago de Cali',
      ejercicio: 'Auditoría ficticia sin dependencias',
      estado: 'en_ejecucion',
      fecha_suscripcion: '2026-01-15'
    },
    hallazgos: [
      { numero: '1', acciones: [accion(21), accion(21)] },
      { numero: '2', acciones: [accion(21), accion(7)] },
      { numero: '3', acciones: [] },
      { numero: '4', acciones: [accion(null)] }
    ].map(h => ({
      ...h,
      descripcion: TEXTO,
      connotaciones: ['administrativa'],
      dependencia_texto: 'Organismo ficticio del informe',
      dependencia_id: null
    }))
  };
  const CI = 'control.interno.demo@cali.gov.co';
  const importar = async (datos: ReturnType<typeof arrancar>) => {
    await datos.auth.ingresar(CI, 'demo');
    await datos.planes.importar(CARGA as never);
    await datos.auth.salir();
  };
  async function abrir(numero: string) {
    fireEvent.click(
      (await seccion(numero)).getByRole('button', { name: 'Asignar dependencia al hallazgo ' + numero })
    );
    const v = within(await screen.findByRole('dialog'));
    const campo = v.queryByLabelText(/^Dependencia responsable/) as HTMLSelectElement;
    return { v, campo, opciones: [...campo.options].map(o => o.value) };
  }
  const asignar = (v: ReturnType<typeof within>) =>
    fireEvent.click(v.getByRole('button', { name: /^\s*Asignar$/ }));
  const guardada = async (datos: Awaited<ReturnType<typeof entrar>>, numero: string) =>
    (await datos.planes.datos()).hallazgos.find(h => h.descripcion === TEXTO && h.numero === numero)
      ?.dependencia_id;

  it.each([CI, 'admin.demo@cali.gov.co'])(
    '%s: propone la única posible, pide confirmación y envía solo la dependencia',
    async correo => {
      const confirmar = vi.spyOn(window, 'confirm').mockReturnValue(false);
      const datos = await entrar(correo, PLAN, importar);
      const espia = vi.spyOn(datos.planes, 'guardar');
      const { v, campo, opciones } = await abrir('1');
      expect([campo.value, opciones]).toEqual([SALUD, [SALUD]]);
      expect(v.getByText('Es definitivo.')).toBeTruthy();
      asignar(v);
      // Nombra el hallazgo, su texto y la dependencia
      const nombre = campo.options[0]?.text ?? '';
      expect(nombre).not.toBe('');
      expect(confirmar.mock.calls[0]?.[0]).toMatch(
        new RegExp(
          `^¿Asignar el hallazgo 1 a ${nombre}\\?\\s+«Hallazgo ficticio importado\\.»\\s+Es definitivo: después nadie`
        )
      );
      expect(espia).not.toHaveBeenCalled();
      confirmar.mockReturnValue(true);
      asignar(v);
      expect(await screen.findByText(/^Hallazgo 1 asignado a /)).toBeTruthy();
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      expect(espia.mock.calls.map(c => c.slice(0, 2))).toEqual([['hall', { dependencia_id: 21 }]]);
      expect(String(await guardada(datos, '1'))).toBe(SALUD);
      // Ya no se ofrece, y el formulario del hallazgo tampoco la deja cambiar
      expect((await seccion('1')).queryByRole('button', { name: /Asignar dependencia/ })).toBeNull();
      expect((await editar('1')).dep.disabled).toBe(true);
    }
  );
  it('con varias, solo las que tienen acciones en él y sin elegir por la persona; sin acciones, todas', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const datos = await entrar(CI, PLAN, importar);
    const espia = vi.spyOn(datos.planes, 'guardar');
    const { v, campo, opciones } = await abrir('2');
    expect(campo.value).toBe('');
    expect([...opciones].sort()).toEqual(['', '21', '7']);
    asignar(v);
    expect(await screen.findByText(/^Elija la dependencia/)).toBeTruthy();
    expect(espia).not.toHaveBeenCalled();
    poner(campo, OTRA);
    asignar(v);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(String(await guardada(datos, '2'))).toBe(OTRA);
    expect((await abrir('3')).opciones.length).toBeGreaterThan(5);
  });
  it('muestra el rechazo de la base y no da por guardado lo que no quedó', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const datos = await entrar(CI, PLAN, importar);
    const real = datos.planes.guardar.bind(datos.planes);
    const espia = vi.spyOn(datos.planes, 'guardar').mockRejectedValue(new Error('RECHAZO DE PRUEBA'));
    const { v } = await abrir('1');
    const listo = () =>
      waitFor(() =>
        expect((v.getByRole('button', { name: /^\s*Asignar$/ }) as HTMLButtonElement).disabled).toBe(false)
      );
    asignar(v);
    expect(await screen.findByText('RECHAZO DE PRUEBA')).toBeTruthy();
    await listo();
    // La base respondió bien, pero el dato no está
    espia.mockResolvedValue('x');
    asignar(v);
    expect(await screen.findByText('La dependencia no quedó guardada. Intente de nuevo.')).toBeTruthy();
    expect(screen.queryByText(/^Hallazgo 1 asignado/)).toBeNull();
    await listo();
    // Se guardó y se perdió la respuesta: se mira la base y se da por hecho
    espia.mockImplementation(async (tipo, o, id) => {
      await real(tipo, o, id);
      throw new Error('RESPUESTA PERDIDA');
    });
    asignar(v);
    expect(await screen.findByText(/^Hallazgo 1 asignado a /)).toBeTruthy();
    expect(screen.queryByText('RESPUESTA PERDIDA')).toBeNull();
  });
  it('si después no se puede leer la base, dice que no se pudo comprobar', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const datos = await entrar(CI, PLAN, importar);
    const { v } = await abrir('1');
    vi.spyOn(datos.planes, 'datos').mockRejectedValue(new Error('SIN RED'));
    asignar(v);
    expect(await screen.findByText(/^No se pudo comprobar si la dependencia quedó guardada/)).toBeTruthy();
  });
  it('si se cae la red o se pasa a otra pantalla después de guardar, no dice que no quedó guardada', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const datos = await entrar(CI, PLAN, importar);
    const real = datos.planes.guardar.bind(datos.planes);
    const { v } = await abrir('1');
    vi.spyOn(datos.planes, 'guardar').mockImplementation(async (tipo, o, id) => {
      const r = await real(tipo, o, id);
      onlineManager.setOnline(false);
      return r;
    });
    asignar(v);
    expect(await screen.findByText(/^No se pudo comprobar si la dependencia quedó guardada/)).toBeTruthy();
    expect(screen.queryByText(/no quedó guardada/)).toBeNull();
  });
  it('si se cierra mientras guarda y se abre otra ventana, al terminar no se cierra la nueva', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const datos = await entrar(CI, PLAN, importar);
    const real = datos.planes.guardar.bind(datos.planes);
    let seguir = () => {};
    const espia = vi.spyOn(datos.planes, 'guardar').mockImplementation(async (tipo, o, id) => {
      await new Promise<void>(r => (seguir = r));
      return real(tipo, o, id);
    });
    const { v } = await abrir('1');
    asignar(v);
    asignar(v); // doble clic
    expect(espia).toHaveBeenCalledTimes(1);
    fireEvent.click(v.getByRole('button', { name: 'Cancelar' }));
    await abrir('2');
    seguir();
    expect(await screen.findByText(/^Hallazgo 1 asignado a /)).toBeTruthy();
    expect(within(screen.getByRole('dialog')).getByText(/^Hallazgo 2 ·/)).toBeTruthy();
  });
  it('sin opciones lo explica y no deja asignar: acciones sin dependencia, o lista que no cargó', async () => {
    await entrar(CI, PLAN, importar);
    const ventana = async (n: string) => {
      fireEvent.click(
        (await seccion(n)).getByRole('button', { name: 'Asignar dependencia al hallazgo ' + n })
      );
      const v = within(await screen.findByRole('dialog'));
      expect(v.queryByRole('button', { name: /^\s*Asignar$/ })).toBeNull();
      expect(v.queryByRole('combobox')).toBeNull();
      return v;
    };
    expect((await ventana('4')).getByText(/no tienen dependencia/)).toBeTruthy();
    cleanup();
    await entrar(CI, PLAN, async datos => {
      await importar(datos);
      vi.spyOn(datos.catalogos, 'dependencias').mockRejectedValue(new Error('SIN RED'));
    });
    expect((await ventana('1')).getByText(/No se pudo cargar la lista de dependencias/)).toBeTruthy();
  });
  it('si otra persona la completó mientras tanto, lo dice y no deja asignar', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const datos = await entrar(CI, PLAN, importar);
    const real = datos.planes.guardar.bind(datos.planes);
    const { v, campo } = await abrir('2');
    vi.spyOn(datos.planes, 'guardar').mockImplementation(async (tipo, _o, id) => {
      await real(tipo, { dependencia_id: 7 }, id);
      throw new Error('RECHAZO DE PRUEBA');
    });
    poner(campo, SALUD);
    asignar(v);
    expect(await screen.findByText('RECHAZO DE PRUEBA')).toBeTruthy();
    expect(await v.findByText(/ya tiene dependencia responsable/)).toBeTruthy();
    expect(v.queryByRole('button', { name: /^\s*Asignar$/ })).toBeNull();
  });
  it('el alcalde ve el hallazgo, pero no el botón (a la dependencia tampoco: puedeCompletarDependencia)', async () => {
    await entrar('despacho.demo@cali.gov.co', PLAN, importar);
    // Ve el renglón de la dependencia (el texto del informe), sin el botón
    expect((await seccion('1')).getByText(/Organismo ficticio del informe/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Asignar dependencia/ })).toBeNull();
  });
});
