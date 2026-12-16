// @vitest-environment jsdom
// «Verificar archivos» solo comprueba huellas (no es una descarga); «Descargar archivos (ZIP)» sí entrega los archivos y,
// si la descarga no se puede registrar (script 53), avisa y no entrega ningún ZIP.
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { Datos } from '../../datos/contratos';
import { ProveedorAvisos } from '../../shared/ui';
import { ContextoDatos } from '../sesion/contexto';
import { ArchivosRespaldo } from './ArchivosRespaldo';

afterEach(cleanup);

const archivo = { deposito: 'soportes', path: 'a.pdf', nombre: 'a.pdf', sha256: '', origen: 'x' };
function montar(descargarArchivo: (...a: unknown[]) => Promise<ArrayBuffer | null>) {
  const datos = { planes: { inventarioArchivos: () => Promise.resolve([archivo]), descargarArchivo } };
  render(
    <ContextoDatos.Provider value={datos as unknown as Datos}>
      <ProveedorAvisos>
        <ArchivosRespaldo />
      </ProveedorAvisos>
    </ContextoDatos.Provider>
  );
}

it('verificar pide el archivo con uso «verificacion»', async () => {
  const descargar = vi.fn(() => Promise.resolve(new ArrayBuffer(3)));
  montar(descargar);
  fireEvent.click(screen.getByRole('button', { name: /Verificar archivos/ }));
  expect(await screen.findByText(/archivos completos y sin alteraciones/)).toBeTruthy();
  expect(descargar.mock.calls).toEqual([[archivo, 'verificacion']]);
});

it('el ZIP pide el archivo como descarga; si no queda registrada, muestra el error y no entrega el ZIP', async () => {
  const descargar = vi.fn(() => Promise.reject(new Error('No se pudo registrar la descarga')));
  const crear = vi.fn();
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: crear }));
  montar(descargar);
  fireEvent.click(screen.getByRole('button', { name: /Descargar archivos \(ZIP\)/ }));
  expect(await screen.findByText('No se pudo registrar la descarga')).toBeTruthy();
  expect(descargar.mock.calls).toEqual([[archivo]]);
  expect(crear).not.toHaveBeenCalled();
  vi.unstubAllGlobals();
});
