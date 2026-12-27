// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { Kpi, LimiteErrores, Modal, ProveedorAvisos, Tabla, useAvisos, Vacio } from './index';

afterEach(cleanup);

describe('componentes base', () => {
  it('Tabla: encabezados, filas y estado vacío', () => {
    const filas = [
      { id: 1, nombre: 'Secretaría de Salud Pública', casos: 3 },
      { id: 2, nombre: 'Secretaría de Educación', casos: 0 }
    ];
    const columnas = [
      { clave: 'n', titulo: 'Dependencia', celda: (f: (typeof filas)[number]) => f.nombre },
      { clave: 'c', titulo: 'Casos', celda: (f: (typeof filas)[number]) => f.casos, derecha: true }
    ];
    render(<Tabla titulo="Casos por dependencia" columnas={columnas} filas={filas} claveFila={f => f.id} />);
    expect(screen.getAllByRole('columnheader').map(h => h.textContent)).toEqual(['Dependencia', 'Casos']);
    expect(screen.getAllByRole('row')).toHaveLength(3);
    cleanup();
    render(<Tabla titulo="x" columnas={columnas} filas={[]} claveFila={f => f.id} vacio="Sin casos" />);
    expect(screen.getByRole('status').textContent).toContain('Sin casos');
  });

  it('Kpi y Vacio', () => {
    render(
      <>
        <Kpi valor={12} etiqueta="En rojo" tono="rojo" />
        <Vacio titulo="Nada por aquí">Pruebe otro filtro.</Vacio>
      </>
    );
    expect(screen.getByText('12').closest('.kpi')?.className).toBe('card kpi r');
    expect(screen.getByRole('status').textContent).toContain('Pruebe otro filtro.');
  });

  it('Modal: abre con su título y se cierra con el botón', () => {
    function Prueba() {
      const [abierto, setAbierto] = useState(true);
      return (
        <Modal abierto={abierto} titulo="Detalle del requerimiento" alCerrar={() => setAbierto(false)}>
          <p>Contenido</p>
        </Modal>
      );
    }
    render(<Prueba />);
    expect(screen.getByRole('heading', { name: 'Detalle del requerimiento' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }));
    expect(screen.queryByRole('heading', { name: 'Detalle del requerimiento' })).toBeNull();
  });

  it('Avisos emergentes: aparecen y desaparecen solos', () => {
    vi.useFakeTimers();
    function Boton() {
      const avisar = useAvisos();
      return <button onClick={() => avisar('Guardado', 'ok')}>Guardar</button>;
    }
    render(
      <ProveedorAvisos duracion={1000}>
        <Boton />
      </ProveedorAvisos>
    );
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(screen.getByRole('status').textContent).toBe('Guardado');
    act(() => {
      vi.advanceTimersByTime(1100);
    });
    expect(screen.queryByText('Guardado')).toBeNull();
    vi.useRealTimers();
  });

  // Causa de la falla intermitente «ReferenceError: window is not defined» de GitHub (superpuestos.tsx:87): el
  // temporizador del aviso seguía vivo tras desmontar y, si vencía cuando Vitest ya había retirado jsdom, React
  // leía window.event al cambiar el estado. Al desmontar el proveedor no debe quedar ningún temporizador.
  it('Avisos emergentes: al desmontar no queda ningún temporizador que cambie el estado después', () => {
    vi.useFakeTimers();
    try {
      function Boton() {
        const avisar = useAvisos();
        return <button onClick={() => avisar('Guardado', 'ok')}>Guardar</button>;
      }
      const { unmount } = render(
        <ProveedorAvisos duracion={4000}>
          <Boton />
        </ProveedorAvisos>
      );
      fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
      fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
      expect(vi.getTimerCount()).toBe(2);
      unmount();
      expect(vi.getTimerCount()).toBe(0);
      // Igual que en GitHub: el entorno del navegador ya no existe cuando vencería el temporizador.
      const ventana = Object.getOwnPropertyDescriptor(globalThis, 'window');
      Reflect.deleteProperty(globalThis, 'window');
      try {
        expect(() => vi.advanceTimersByTime(5000)).not.toThrow();
      } finally {
        if (ventana) Object.defineProperty(globalThis, 'window', ventana);
      }
    } finally {
      vi.useRealTimers();
    }
  });

  it('Límite de errores: una pantalla que falla muestra el mensaje y no deja la app en blanco', () => {
    const silencio = vi.spyOn(console, 'error').mockImplementation(() => {});
    function Falla(): never {
      throw new Error('falla de prueba');
    }
    render(
      <LimiteErrores>
        <Falla />
      </LimiteErrores>
    );
    expect(screen.getByRole('alert').textContent).toContain('Algo salió mal');
    expect(screen.getByRole('button', { name: 'Volver a intentar' })).toBeTruthy();
    silencio.mockRestore();
  });

  it('Límite de errores: avisa el error para registrarlo en Salud del sistema (como la 2.x)', () => {
    const silencio = vi.spyOn(console, 'error').mockImplementation(() => {});
    const alError = vi.fn();
    function Falla(): never {
      throw new Error('falla de prueba');
    }
    render(
      <LimiteErrores alError={alError}>
        <Falla />
      </LimiteErrores>
    );
    expect(alError).toHaveBeenCalledTimes(1);
    expect(alError.mock.calls[0]?.[0]).toBe('falla de prueba');
    expect(alError.mock.calls[0]?.[1]).toMatchObject({ tipo: 'pantalla' });
    silencio.mockRestore();
  });
});

describe('Modal: ¿Salir sin guardar? (falla 7 de la revisión por roles del 20-dic-2026)', () => {
  const montar = () => {
    const alCerrar = vi.fn();
    render(
      <Modal abierto titulo="Nuevo requerimiento" alCerrar={alCerrar}>
        <label htmlFor="asu">Asunto</label>
        <textarea id="asu" defaultValue="" />
      </Modal>
    );
    return alCerrar;
  };
  const escribir = () =>
    fireEvent.change(screen.getByLabelText('Asunto'), { target: { value: 'A medio escribir' } });

  it('sin nada escrito, Escape, la × y tocar afuera cierran de una vez', () => {
    const alCerrar = montar();
    fireEvent.keyDown(document, { key: 'Escape' });
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar ventana' }));
    fireEvent.mouseDown(document.querySelector('.overlay') as HTMLElement);
    expect(alCerrar).toHaveBeenCalledTimes(3);
    expect(screen.queryByText('¿Salir sin guardar?')).toBeNull();
  });

  it('con algo escrito, Escape, la × y tocar afuera preguntan antes de cerrar', () => {
    const alCerrar = montar();
    escribir();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(alCerrar).not.toHaveBeenCalled();
    expect(screen.getByText('¿Salir sin guardar?')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Seguir editando' }));
    expect(screen.queryByText('¿Salir sin guardar?')).toBeNull();
    expect((screen.getByLabelText('Asunto') as HTMLTextAreaElement).value).toBe('A medio escribir');
    fireEvent.mouseDown(document.querySelector('.overlay') as HTMLElement);
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar ventana' }));
    expect(alCerrar).not.toHaveBeenCalled();
    // Escape con la pregunta a la vista = seguir editando
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByText('¿Salir sin guardar?')).toBeNull();
    fireEvent.keyDown(document, { key: 'Escape' });
    fireEvent.click(screen.getByRole('button', { name: 'Salir sin guardar' }));
    expect(alCerrar).toHaveBeenCalledTimes(1);
  });
});

describe('Modal: el cursor va a la primera casilla solo al abrir (arreglos del 26-dic-2026)', () => {
  // La pantalla de atrás se redibuja (p. ej., llega una consulta) y le pasa a la ventana un alCerrar nuevo
  function Pantalla({ abierta }: { abierta: boolean }) {
    const [, setVuelta] = useState(0);
    return (
      <>
        <button type="button" onClick={() => setVuelta(v => v + 1)}>
          Redibujar
        </button>
        <Modal abierto={abierta} titulo="Nuevo requerimiento" alCerrar={() => setVuelta(v => v + 1)}>
          <label htmlFor="rad">Radicado</label>
          <input id="rad" defaultValue="" />
          <label htmlFor="asu">Asunto</label>
          <textarea id="asu" defaultValue="" />
        </Modal>
      </>
    );
  }

  it('al abrir, el cursor queda en la primera casilla', () => {
    const { rerender } = render(<Pantalla abierta={false} />);
    rerender(<Pantalla abierta />);
    expect(document.activeElement).toBe(screen.getByLabelText('Radicado'));
  });

  it('si la pantalla de atrás se redibuja, el cursor se queda donde la persona escribe', () => {
    render(<Pantalla abierta />);
    const asunto = screen.getByLabelText('Asunto');
    asunto.focus();
    fireEvent.change(asunto, { target: { value: 'A medio escribir' } });
    fireEvent.click(screen.getByRole('button', { name: 'Redibujar', hidden: true }));
    fireEvent.click(screen.getByRole('button', { name: 'Redibujar', hidden: true }));
    expect(document.activeElement).toBe(asunto);
  });

  it('al mostrar «¿Salir sin guardar?» el cursor no salta a la primera casilla', () => {
    render(<Pantalla abierta />);
    const asunto = screen.getByLabelText('Asunto');
    asunto.focus();
    fireEvent.change(asunto, { target: { value: 'A medio escribir' } });
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.getByText('¿Salir sin guardar?')).toBeTruthy();
    expect(document.activeElement).toBe(asunto);
  });
});
