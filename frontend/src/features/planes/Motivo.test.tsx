// @vitest-environment jsdom
// Script 60 (validador del #251): la ventana del motivo para eliminar un plan, un hallazgo o una acción. El botón se
// habilita solo con 10 caracteres sin contar espacios de los bordes, el motivo viaja recortado, un error de la base deja la
// ventana abierta con el aviso, y sin el 60 instalado no pide motivo (manda undefined). También lo que lee un lector de
// pantalla: la casilla es obligatoria y está descrita por la ayuda (y por el error, si lo hay).
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { VentanaMotivo } from './Motivo';

afterEach(cleanup);

const abrir = (
  conMotivo: boolean,
  alConfirmar = vi.fn<(m: string | undefined) => Promise<void>>(async () => {})
) => {
  const alCerrar = vi.fn();
  render(
    <VentanaMotivo
      titulo="Eliminar hallazgo"
      pregunta="¿Eliminar el hallazgo 1 y sus acciones?"
      boton="Eliminar hallazgo"
      conMotivo={conMotivo}
      alConfirmar={alConfirmar}
      alCerrar={alCerrar}
    />
  );
  return { alConfirmar, alCerrar, boton: screen.getByRole('button', { name: /Eliminar hallazgo/ }) };
};

it('pide 10 caracteres sin contar los espacios de los bordes y manda el motivo recortado', async () => {
  const { alConfirmar, boton } = abrir(true);
  const casilla = screen.getByLabelText(/Motivo de la eliminación/);
  expect(document.activeElement).toBe(casilla);
  expect(casilla.getAttribute('aria-required')).toBe('true');
  expect(casilla.getAttribute('aria-describedby')).toBe('pmMotivoAyuda');
  expect(boton.hasAttribute('disabled')).toBe(true);
  fireEvent.change(casilla, { target: { value: '   corto    ' } });
  expect(boton.hasAttribute('disabled')).toBe(true);
  expect(screen.getByText(/Mínimo 10 caracteres \(lleva 5\)/)).toBeTruthy();
  fireEvent.change(casilla, { target: { value: '  Se registró por error  ' } });
  expect(boton.hasAttribute('disabled')).toBe(false);
  fireEvent.click(boton);
  await waitFor(() => expect(alConfirmar).toHaveBeenCalledWith('Se registró por error'));
});

it('si la base rechaza, la ventana sigue abierta con el aviso, asociado a la casilla', async () => {
  const { boton } = abrir(
    true,
    vi.fn(async () => {
      throw new Error('No se eliminó: el registro ya no existe o no tiene permiso para cambiarlo.');
    })
  );
  const casilla = screen.getByLabelText(/Motivo de la eliminación/);
  fireEvent.change(casilla, { target: { value: 'Se registró por error en otro informe' } });
  fireEvent.click(boton);
  const alerta = await screen.findByRole('alert');
  expect(alerta.textContent).toMatch(/No se eliminó/);
  expect(casilla.getAttribute('aria-invalid')).toBe('true');
  expect(casilla.getAttribute('aria-describedby')).toBe('pmMotivoAyuda pmMotivoError');
  expect(boton.hasAttribute('disabled')).toBe(false);
});

it('sin el script 60 no pide motivo: confirma y manda undefined', async () => {
  const { alConfirmar, boton } = abrir(false);
  expect(screen.queryByLabelText(/Motivo de la eliminación/)).toBeNull();
  expect(screen.getByText(/falta el script 60/)).toBeTruthy();
  fireEvent.click(boton);
  await waitFor(() => expect(alConfirmar).toHaveBeenCalledWith(undefined));
});

it('Cancelar cierra sin eliminar', () => {
  const { alConfirmar, alCerrar } = abrir(true);
  fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
  expect(alCerrar).toHaveBeenCalled();
  expect(alConfirmar).not.toHaveBeenCalled();
});
