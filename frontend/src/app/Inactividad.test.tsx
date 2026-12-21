// @vitest-environment jsdom
// Cierre de sesión por inactividad (app/inactividad.tsx, app/cargas.ts y su uso en App.tsx), con reloj simulado.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient } from '@tanstack/react-query';
import { StrictMode } from 'react';
import type { Datos } from '../datos/contratos';
import { MINUTOS_INACTIVIDAD, SEGUNDOS_AVISO_INACTIVIDAD } from '../config/sesion';
import { Modal } from '../shared/ui';
import { App } from './App';
import { arrancar } from './arranque';
import { vigilarCargas } from './cargas';
import { AvisoInactividad, CLAVE_ACTIVIDAD, marcarActividad, useCierrePorInactividad } from './inactividad';

const MIN = 60_000;
const AVISO = '¿Sigue ahí?';

function Prueba({
  activo = true,
  alCerrar,
  enCurso
}: {
  activo?: boolean;
  alCerrar: () => void;
  enCurso?: () => boolean;
}) {
  const { faltan, seguir } = useCierrePorInactividad({
    activo,
    alCerrar,
    enCurso,
    minutos: 30,
    segundosAviso: 120
  });
  return <AvisoInactividad faltan={faltan} seguir={seguir} salir={alCerrar} />;
}
const avanzar = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
/** Equipo suspendido: el reloj avanza sin que corra ningún temporizador. */
const suspender = (ms: number) => vi.setSystemTime(Date.now() + ms);
const mover = (x: number) => {
  const ev = new Event('pointermove', { bubbles: true });
  Object.assign(ev, { screenX: x, screenY: 1 });
  act(() => void window.dispatchEvent(ev));
};
const marca = () => localStorage.getItem(CLAVE_ACTIVIDAD);
const aviso = () => screen.queryByText(AVISO);

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-21T15:00:00Z') });
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  localStorage.clear();
});

it('un solo lugar para el tiempo: 30 minutos, con aviso 2 minutos antes', () => {
  expect([MINUTOS_INACTIVIDAD, SEGUNDOS_AVISO_INACTIVIDAD]).toEqual([30, 120]);
});

describe('plazo y aviso', () => {
  it('avisa a los 28 minutos con cuenta regresiva y cierra a los 30 una sola vez', async () => {
    const alCerrar = vi.fn();
    const titulo = document.title;
    render(<Prueba alCerrar={alCerrar} />);
    await avanzar(27 * MIN);
    expect(aviso()).toBeNull();
    await avanzar(MIN + 1000);
    expect(aviso()).toBeTruthy();
    expect(document.title).toContain(AVISO);
    expect(screen.getByText(/se cerrará por inactividad en/).textContent).toContain('1:59');
    await avanzar(10_000);
    expect(screen.getByText(/se cerrará por inactividad en/).textContent).toContain('1:49');
    expect(alCerrar).not.toHaveBeenCalled();
    await avanzar(2 * MIN);
    expect(alCerrar).toHaveBeenCalledTimes(1);
    expect(aviso()).toBeNull();
    expect(document.title).toBe(titulo);
    await avanzar(10 * MIN);
    expect(alCerrar).toHaveBeenCalledTimes(1);
  });

  it('teclado, ratón, rueda y toque reinician el plazo; un ratón quieto no', async () => {
    const alCerrar = vi.fn();
    render(<Prueba alCerrar={alCerrar} />);
    for (const accion of [
      () => fireEvent.keyDown(window, { key: 'a' }),
      () => fireEvent.wheel(window),
      () => fireEvent.touchStart(window),
      () => fireEvent.pointerDown(window),
      () => mover(5)
    ]) {
      await avanzar(25 * MIN);
      accion();
    }
    for (let i = 0; i < 29; i++) {
      await avanzar(MIN);
      if (i < 27) mover(5);
    }
    expect(aviso()).toBeTruthy();
    expect(alCerrar).not.toHaveBeenCalled();
    await avanzar(MIN);
    expect(alCerrar).toHaveBeenCalledTimes(1);
  });

  it('con el aviso a la vista, mover el ratón no lo quita; «Seguir conectado» y Escape sí', async () => {
    const alCerrar = vi.fn();
    render(<Prueba alCerrar={alCerrar} />);
    await avanzar(29 * MIN);
    mover(1);
    mover(2);
    await avanzar(1000);
    expect(aviso()).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Seguir conectado' }));
    expect(aviso()).toBeNull();
    await avanzar(29 * MIN);
    expect(aviso()).toBeTruthy();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(aviso()).toBeNull();
    await avanzar(27 * MIN);
    expect(alCerrar).not.toHaveBeenCalled();
  });

  it('Escape en el aviso no cierra la ventana con el formulario que hay detrás', async () => {
    const cerrarFormulario = vi.fn();
    render(
      <>
        <Modal abierto titulo="Formulario" alCerrar={cerrarFormulario}>
          <input />
        </Modal>
        <Prueba alCerrar={vi.fn()} />
      </>
    );
    await avanzar(29 * MIN);
    expect(screen.getByRole('dialog', { name: AVISO })).toBeTruthy();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(aviso()).toBeNull();
    expect(cerrarFormulario).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: 'Formulario' })).toBeTruthy();
  });

  it('al quitar el aviso el cursor vuelve a la casilla donde se estaba escribiendo', async () => {
    render(
      <>
        <textarea aria-label="Respuesta" />
        <Prueba alCerrar={vi.fn()} />
      </>
    );
    const casilla = screen.getByLabelText('Respuesta');
    casilla.focus();
    await avanzar(29 * MIN);
    expect(document.activeElement).not.toBe(casilla);
    fireEvent.click(screen.getByRole('button', { name: 'Seguir conectado' }));
    expect(document.activeElement).toBe(casilla);
  });

  it('sin sesión no cuenta, y al salir o desmontar se apaga', async () => {
    const alCerrar = vi.fn();
    const { rerender, unmount } = render(<Prueba activo={false} alCerrar={alCerrar} />);
    await avanzar(120 * MIN);
    rerender(<Prueba alCerrar={alCerrar} />);
    await avanzar(29 * MIN);
    expect(aviso()).toBeTruthy();
    rerender(<Prueba activo={false} alCerrar={alCerrar} />);
    expect(aviso()).toBeNull();
    await avanzar(60 * MIN);
    rerender(<Prueba alCerrar={alCerrar} />);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('varias pestañas, suspensión y reloj', () => {
  it('la actividad de otra pestaña mantiene abierta esta y quita su aviso', async () => {
    const alCerrar = vi.fn();
    render(<Prueba alCerrar={alCerrar} />);
    await avanzar(29 * MIN);
    expect(aviso()).toBeTruthy();
    localStorage.setItem(CLAVE_ACTIVIDAD, String(Date.now()));
    await avanzar(1000);
    expect(aviso()).toBeNull();
    await avanzar(27 * MIN);
    expect(alCerrar).not.toHaveBeenCalled();
    await avanzar(3 * MIN);
    expect(alCerrar).toHaveBeenCalledTimes(1);
  });

  it('la actividad de esta pestaña queda escrita para las otras (solo una hora, como mucho cada 5 s)', async () => {
    render(<Prueba alCerrar={vi.fn()} />);
    const inicio = Date.now();
    expect(marca()).toBe(String(inicio));
    await avanzar(2000);
    fireEvent.keyDown(window, { key: 'a' });
    expect(marca()).toBe(String(inicio));
    await avanzar(4000);
    fireEvent.keyDown(window, { key: 'a' });
    expect(marca()).toBe(String(inicio + 6000));
  });

  it.each([
    ['mover el ratón', () => mover(9)],
    ['una tecla', () => fireEvent.keyDown(window, { key: 'a' })],
    ['volver a la pestaña', () => fireEvent(document, new Event('visibilitychange'))]
  ])('al despertar el equipo tras 8 horas, %s cierra; no la revive', async (_n, accion) => {
    const alCerrar = vi.fn();
    render(<Prueba alCerrar={alCerrar} />);
    await avanzar(MIN);
    suspender(8 * 60 * MIN);
    accion();
    expect(alCerrar).toHaveBeenCalledTimes(1);
  });

  it('suspendido con el aviso a la vista: «Seguir conectado» ya no sirve', async () => {
    const alCerrar = vi.fn();
    render(<Prueba alCerrar={alCerrar} />);
    await avanzar(29 * MIN);
    suspender(60 * MIN);
    fireEvent.click(screen.getByRole('button', { name: 'Seguir conectado' }));
    expect(alCerrar).toHaveBeenCalledTimes(1);
  });

  it('una suspensión corta no cierra', async () => {
    const alCerrar = vi.fn();
    render(<Prueba alCerrar={alCerrar} />);
    suspender(20 * MIN);
    mover(3);
    await avanzar(27 * MIN);
    expect(alCerrar).not.toHaveBeenCalled();
  });

  it('si el reloj del equipo se atrasa, el plazo se cuenta desde ahí', async () => {
    const alCerrar = vi.fn();
    render(<Prueba alCerrar={alCerrar} />);
    suspender(-5 * 60 * MIN);
    await avanzar(31 * MIN);
    expect(alCerrar).toHaveBeenCalledTimes(1);
  });
});

describe('almacenamiento del navegador y corrección de la hora', () => {
  const error = () => {
    throw new DOMException('no se puede', 'QuotaExceededError');
  };
  afterEach(() => vi.restoreAllMocks());

  it('lleno: una hora vieja que no se puede reemplazar no cierra la sesión recién iniciada', async () => {
    localStorage.setItem(CLAVE_ACTIVIDAD, String(Date.now() - 60 * MIN));
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(error);
    marcarActividad(); // lo que hace App al ingresar
    const alCerrar = vi.fn();
    render(<Prueba alCerrar={alCerrar} />);
    await avanzar(27 * MIN);
    expect(alCerrar).not.toHaveBeenCalled();
    await avanzar(3 * MIN + 1000);
    expect(alCerrar).toHaveBeenCalledTimes(1);
  });

  it('bloqueado: cuenta la actividad de esta pestaña y cierra a su hora', async () => {
    for (const m of ['getItem', 'setItem', 'removeItem'] as const)
      vi.spyOn(Storage.prototype, m).mockImplementation(error);
    const alCerrar = vi.fn();
    render(<Prueba alCerrar={alCerrar} />);
    await avanzar(20 * MIN);
    fireEvent.keyDown(window, { key: 'a' });
    await avanzar(29 * MIN);
    expect(alCerrar).not.toHaveBeenCalled();
    await avanzar(MIN);
    expect(alCerrar).toHaveBeenCalledTimes(1);
  });

  it('si la hora se atrasa, la actividad se sigue escribiendo para las otras pestañas', async () => {
    render(<Prueba alCerrar={vi.fn()} />);
    await avanzar(MIN);
    suspender(-36 * MIN);
    fireEvent.keyDown(window, { key: 'a' });
    expect(marca()).toBe(String(Date.now()));
  });

  it.each([
    ['se adelanta 36 minutos', 36, 1],
    ['se adelanta 10 minutos', 10, 0],
    ['se atrasa 36 minutos', -36, 0]
  ])(
    'la hora %s de golpe: como mucho un cierre, y el ingreso siguiente dura lo normal',
    async (_n, m, cierres) => {
      const alCerrar = vi.fn();
      const { rerender } = render(<Prueba alCerrar={alCerrar} />);
      await avanzar(MIN);
      suspender(m * MIN);
      await avanzar(1000);
      expect(alCerrar).toHaveBeenCalledTimes(cierres);
      rerender(<Prueba activo={false} alCerrar={alCerrar} />);
      marcarActividad();
      rerender(<Prueba alCerrar={alCerrar} />);
      for (let i = 0; i < 6; i++) {
        await avanzar(20 * MIN);
        fireEvent.keyDown(window, { key: 'a' });
      }
      expect(alCerrar).toHaveBeenCalledTimes(cierres);
      await avanzar(30 * MIN);
      expect(alCerrar).toHaveBeenCalledTimes(cierres + 1);
    }
  );
});

describe('cargas de archivo en curso', () => {
  const pendiente = () => {
    let terminar = (): void => undefined;
    const p = new Promise<void>(r => (terminar = r));
    return { p, terminar };
  };

  it('vigilarCargas cuenta solo las operaciones largas sin terminar y suelta las colgadas o fallidas', async () => {
    const carga = pendiente();
    const lista = pendiente();
    const requerimientos = {
      cerrar: vi.fn(() => carga.p),
      lista: () => lista.p,
      escalar: () => Promise.reject(new Error('x'))
    };
    const planes = { subirDocumento: () => Promise.reject(new Error('sin red')) };
    const { datos, enCurso } = vigilarCargas({ requerimientos, planes } as unknown as Datos);
    void datos.requerimientos.lista(2026);
    expect(enCurso(30 * MIN)).toBe(false);
    const cierre = (datos.requerimientos.cerrar as (...a: unknown[]) => Promise<unknown>)('r1', 'o1');
    expect(requerimientos.cerrar).toHaveBeenCalledWith('r1', 'o1');
    expect(enCurso(30 * MIN)).toBe(true);
    suspender(31 * MIN);
    expect(enCurso(30 * MIN)).toBe(false);
    carga.terminar();
    await cierre;
    expect(enCurso(999 * MIN)).toBe(false);
    await expect((datos.planes.subirDocumento as () => Promise<unknown>)()).rejects.toThrow('sin red');
    expect(enCurso(30 * MIN)).toBe(false);
  });

  it('no avisa ni cierra mientras sube; al terminar vuelve a contar 30 minutos', async () => {
    const alCerrar = vi.fn();
    let sube = false;
    render(<Prueba alCerrar={alCerrar} enCurso={() => sube} />);
    await avanzar(20 * MIN);
    sube = true;
    await avanzar(20 * MIN);
    expect(aviso()).toBeNull();
    expect(Date.now() - Number(marca())).toBeLessThan(6000); // las otras pestañas tampoco cierran
    sube = false;
    await avanzar(29 * MIN);
    expect(alCerrar).not.toHaveBeenCalled();
    await avanzar(MIN + 1000);
    expect(alCerrar).toHaveBeenCalledTimes(1);
  });

  it('una carga cortada por la suspensión del equipo no mantiene abierta la sesión', () => {
    const alCerrar = vi.fn();
    render(<Prueba alCerrar={alCerrar} enCurso={() => true} />);
    suspender(60 * MIN);
    mover(1);
    expect(alCerrar).toHaveBeenCalledTimes(1);
  });
});

describe('en la aplicación', () => {
  const correo = () => screen.findByLabelText(/correo institucional/i);
  const menu = () => screen.findByRole('navigation', { name: 'Menú principal' });
  const CERRADA = /Su sesión se cerró por seguridad, tras 30 minutos sin actividad/;

  async function preparar(conSesion: boolean) {
    vi.useRealTimers();
    vi.useFakeTimers({ shouldAdvanceTime: true });
    window.location.hash = '';
    const datos = arrancar({});
    if (conSesion) await datos.auth.ingresar('enlace.demo@cali.gov.co', 'demo');
    return { datos, salir: vi.spyOn(datos.auth, 'salir'), perfil: vi.spyOn(datos.identidad, 'miPerfil') };
  }
  const montar = (datos: Datos, otras: Partial<Parameters<typeof App>[0]> = {}) => {
    const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <StrictMode>
        <App datos={datos} cliente={cliente} {...otras} />
      </StrictMode>
    );
    return cliente;
  };
  const comoRol = (datos: Datos, rol: 'admin' | 'control_interno') =>
    vi.spyOn(datos.identidad, 'miPerfil').mockResolvedValue({
      id: 'x',
      correo: 'x@ficticio.test',
      nombre: 'X',
      rol,
      dependenciaId: null,
      activo: true
    });
  async function ingresar() {
    fireEvent.change(await correo(), { target: { value: 'enlace.demo@cali.gov.co' } });
    fireEvent.change(screen.getByLabelText(/contraseña/i), { target: { value: 'demo' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ingresar' }));
    await menu();
  }

  it('cierra solo esta sesión, borra lo consultado, lo explica y deja volver a ingresar', async () => {
    const { datos, salir } = await preparar(false);
    const cliente = montar(datos);
    await ingresar();
    await avanzar(28 * MIN + 1000);
    expect(aviso()).toBeTruthy();
    await avanzar(2 * MIN);
    await correo();
    expect(salir.mock.calls).toEqual([['local']]);
    expect(
      cliente
        .getQueryCache()
        .getAll()
        .filter(q => q.state.data != null)
        .map(q => q.queryKey[0])
    ).toEqual([]);
    expect(marca()).toBeNull();
    await avanzar(60 * MIN); // el aviso sigue a la vista cuando la persona vuelve
    expect(screen.getByText(CERRADA)).toBeTruthy();
    await ingresar();
    expect(screen.queryByText(CERRADA)).toBeNull();
    await avanzar(MIN);
    expect(salir).toHaveBeenCalledTimes(1);
  });

  it('sin red al despertar: la pantalla se cierra igual, sin esperar al servidor ni al perfil', async () => {
    const { datos, salir, perfil } = await preparar(true);
    montar(datos);
    await menu();
    salir.mockReturnValue(new Promise(() => undefined));
    perfil.mockReturnValue(new Promise(() => undefined));
    suspender(8 * 60 * MIN);
    mover(1);
    await correo();
    expect(screen.queryByRole('navigation', { name: 'Menú principal' })).toBeNull();
  });

  it('al reabrir con una sesión vencida la cierra antes de pedir datos; no se queda en «Cargando…»', async () => {
    const { datos, salir, perfil } = await preparar(true);
    localStorage.setItem(CLAVE_ACTIVIDAD, String(Date.now() - 31 * MIN));
    montar(datos);
    await correo();
    expect(screen.getByText(CERRADA)).toBeTruthy();
    expect(salir.mock.calls).toEqual([['local']]);
    expect(perfil).not.toHaveBeenCalled();
    await ingresar();
    await avanzar(2000);
    await menu();
    expect(salir).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['con actividad reciente', () => String(Date.now() - 10 * MIN)],
    ['sin marca (primera vez con esta versión)', () => null],
    ['con una marca dañada', () => 'x']
  ])('al reabrir %s entra directo', async (_n, valor) => {
    const { datos, salir } = await preparar(true);
    const v = valor();
    if (v) localStorage.setItem(CLAVE_ACTIVIDAD, v);
    montar(datos);
    await menu();
    await avanzar(2000);
    expect(salir).not.toHaveBeenCalled();
  });

  it('al llegar por el correo de invitación o recuperación, una marca vieja no cierra la sesión nueva', async () => {
    const { datos, salir } = await preparar(true);
    localStorage.setItem(CLAVE_ACTIVIDAD, String(Date.now() - 600 * MIN));
    montar(datos, { llegadaClave: true });
    await avanzar(3000);
    expect((await screen.findAllByLabelText(/contraseña/i)).length).toBeGreaterThan(1);
    expect(screen.queryByLabelText(/correo institucional/i)).toBeNull();
    expect(salir).not.toHaveBeenCalled();
  });

  it('con un enlace del correo por confirmar no se cuenta el tiempo, y al confirmarlo se empieza de cero', async () => {
    const { datos, salir } = await preparar(false);
    vi.spyOn(datos.auth, 'confirmarEnlace').mockImplementation(async () => {
      await datos.auth.ingresar('enlace.demo@cali.gov.co', 'demo');
    });
    montar(datos, { enlace: { tokenHash: 'x', tipo: 'invite' } });
    const continuar = await screen.findByRole('button', { name: /continuar/i });
    await avanzar(60 * MIN);
    localStorage.setItem(CLAVE_ACTIVIDAD, String(Date.now() - 60 * MIN));
    fireEvent.click(continuar);
    await avanzar(3000);
    expect((await screen.findAllByLabelText(/contraseña/i)).length).toBeGreaterThan(1);
    expect(salir).not.toHaveBeenCalled();
    // Si se va antes de crearla, el mensaje dice cómo pedir otro enlace
    await avanzar(31 * MIN);
    await correo();
    expect(screen.getByText(/Si estaba creando su contraseña/)).toBeTruthy();
  });

  it('en el modo demo ni avisa ni cierra', async () => {
    const { datos, salir } = await preparar(true);
    localStorage.setItem(CLAVE_ACTIVIDAD, String(Date.now() - 600 * MIN));
    montar(datos, { demo: true });
    await menu();
    await avanzar(120 * MIN);
    expect(aviso()).toBeNull();
    expect(salir).not.toHaveBeenCalled();
  });

  it('con un formulario abierto, el aviso se queda con el cursor y después lo devuelve a donde se escribía', async () => {
    const { datos } = await preparar(true);
    comoRol(datos, 'control_interno');
    window.location.hash = '#/planes';
    montar(datos);
    fireEvent.click(await screen.findByRole('button', { name: /nuevo plan/i }, { timeout: 10_000 }));
    const casillas = [...screen.getByRole('dialog').querySelectorAll<HTMLElement>('input, textarea')];
    const casilla = casillas[casillas.length - 1] as HTMLElement;
    casilla.focus();
    await avanzar(28 * MIN + 1000);
    const enAviso = () => screen.getByRole('dialog', { name: AVISO }).contains(document.activeElement);
    expect(enAviso()).toBe(true);
    await avanzar(5000);
    // El último de la página es el que se dibuja encima (las ventanas comparten el mismo z-index)
    expect(screen.getAllByRole('dialog').at(-1)).toBe(screen.getByRole('dialog', { name: AVISO }));
    expect(enAviso()).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Seguir conectado' }));
    expect(document.activeElement).toBe(casilla);
  });

  it('una carga de archivo de la app aplaza el cierre; colgada, no lo impide para siempre', async () => {
    const { datos, salir } = await preparar(true);
    comoRol(datos, 'admin');
    vi.spyOn(datos.auth, 'tieneVerificacion').mockResolvedValue(true);
    const general = await datos.sistema.general();
    vi.spyOn(datos.sistema, 'general').mockResolvedValue({ ...general, respaldo_ultimo: null });
    const copia = vi.spyOn(datos.sistema, 'crearRespaldo').mockReturnValue(new Promise(() => undefined));
    window.location.hash = '#/config';
    montar(datos);
    const crear = await screen.findByRole('button', { name: /crear copia ahora/i }, { timeout: 10_000 });
    await avanzar(20 * MIN);
    fireEvent.click(crear);
    await avanzar(0);
    expect(copia).toHaveBeenCalledTimes(1);
    await avanzar(25 * MIN);
    expect(aviso()).toBeNull();
    expect(salir).not.toHaveBeenCalled();
    await avanzar(36 * MIN);
    expect(salir.mock.calls).toEqual([['local']]);
  });

  it('la demostración no toca la hora de la sesión real que esté abierta en el mismo navegador', async () => {
    const { datos } = await preparar(false);
    const real = String(Date.now() - 5 * MIN);
    localStorage.setItem(CLAVE_ACTIVIDAD, real);
    montar(datos, { demo: true });
    await ingresar();
    expect(marca()).toBe(real);
    fireEvent.click(screen.getAllByRole('button', { name: /salir|cerrar sesión/i })[0] as HTMLElement);
    await correo();
    expect(marca()).toBe(real);
  });

  it('una hora vieja que haya quedado guardada no cierra a quien acaba de ingresar', async () => {
    const { datos, salir } = await preparar(false);
    montar(datos);
    await correo();
    localStorage.setItem(CLAVE_ACTIVIDAD, String(Date.now() - 60 * MIN));
    await ingresar();
    await avanzar(3000);
    await menu();
    expect(salir).not.toHaveBeenCalled();
  });

  it('con la contraseña aceptada y el código por escribir, las otras pestañas ya saben que hay alguien', async () => {
    const { datos } = await preparar(false);
    vi.spyOn(datos.auth, 'ingresar').mockResolvedValue({ tipo: 'requiere_codigo' });
    montar(datos);
    fireEvent.change(await correo(), { target: { value: 'enlace.demo@cali.gov.co' } });
    fireEvent.change(screen.getByLabelText(/contraseña/i), { target: { value: 'demo' } });
    expect(marca()).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Ingresar' }));
    await screen.findByLabelText(/código/i);
    expect(Date.now() - Number(marca())).toBeLessThan(5000);
  });

  it('si después se ingresa desde otra pestaña, «Salir» no vuelve a mostrar el mensaje del cierre anterior', async () => {
    const { datos } = await preparar(true);
    localStorage.setItem(CLAVE_ACTIVIDAD, String(Date.now() - 31 * MIN));
    const cliente = montar(datos);
    await correo();
    expect(screen.getByText(CERRADA)).toBeTruthy();
    await datos.auth.ingresar('enlace.demo@cali.gov.co', 'demo'); // en la otra pestaña
    await act(() => cliente.invalidateQueries({ queryKey: ['perfil'] })); // al volver a esta
    await menu();
    fireEvent.click(screen.getAllByRole('button', { name: /salir|cerrar sesión/i })[0] as HTMLElement);
    await correo();
    expect(screen.queryByText(CERRADA)).toBeNull();
  });

  it('al salir con el botón se olvida la hora de la última actividad', async () => {
    const { datos } = await preparar(true);
    montar(datos);
    await menu();
    expect(marca()).not.toBeNull();
    fireEvent.click(screen.getAllByRole('button', { name: /salir|cerrar sesión/i })[0] as HTMLElement);
    await correo();
    expect(marca()).toBeNull();
    expect(screen.queryByText(CERRADA)).toBeNull();
  });
});
