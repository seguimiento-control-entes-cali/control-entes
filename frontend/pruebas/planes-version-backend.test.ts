// Ediciones a la vez por el BACKEND (pendiente del PR #254 «antes de encender el grupo planes»): con la versión que se
// abrió, guardar un plan, hallazgo o acción manda ?version= y el 409 del backend llega como el mismo aviso que da
// Supabase (MENSAJE_CONFLICTO). Backend simulado; solo datos ficticios.
import { describe, expect, it } from 'vitest';
import { datosApi } from '../src/datos/api';
import { crearClienteApi } from '../src/datos/api/cliente';
import { ErrorDatos, MENSAJE_CONFLICTO } from '../src/datos/contratos';

const BACKEND = 'https://backend.ficticio.test';
const VERSION = '2026-12-20T15:30:12.123456+00:00';

function conBackend(respuesta: { status: number; cuerpo: unknown } = { status: 200, cuerpo: { id: 'x1' } }) {
  const vistas: string[] = [];
  const d = datosApi(
    crearClienteApi(
      BACKEND,
      async () => 'token-ficticio',
      async (url, init) => {
        vistas.push(`${init.method} ${url.replace(BACKEND + '/api/v1', '')} ${String(init.body ?? '')}`);
        return {
          ok: respuesta.status < 400,
          status: respuesta.status,
          json: async () => respuesta.cuerpo,
          arrayBuffer: async () => new ArrayBuffer(0)
        };
      }
    )
  );
  return { d, vistas };
}

describe('planes.guardar por el backend · versión', () => {
  it('plan, hallazgo y acción con versión la mandan en la dirección (codificada) y el cuerpo no cambia', async () => {
    const { d, vistas } = conBackend();
    await d.planes.guardar('plan', { observaciones: 'o' }, 'p1', VERSION);
    await d.planes.guardar('hall', { causa: 'c' }, 'h1', VERSION);
    await d.planes.guardar('acc', { obs_ci: 'x' }, 'a1', VERSION);
    const v = encodeURIComponent(VERSION);
    expect(v).toContain('%2B'); // el «+» de la zona no se vuelve un espacio
    expect(vistas).toEqual([
      `PUT /planes/p1?version=${v} {"observaciones":"o"}`,
      `PUT /planes/hallazgos/h1?version=${v} {"causa":"c"}`,
      `PUT /planes/acciones/a1?version=${v} {"obs_ci":"x"}`
    ]);
  });

  it('sin versión, al crear o en un traslado no la manda (como Supabase: conVersion)', async () => {
    const { d, vistas } = conBackend();
    await d.planes.guardar('acc', { obs_ci: 'x' }, 'a1');
    await d.planes.guardar('acc', { obs_ci: 'x' }, 'a1', null);
    await d.planes.guardar('acc', { obs_ci: 'x' }, 'a1', '');
    await d.planes.guardar('tras', { destino: 'd' }, 't1', VERSION);
    await d.planes.guardar('plan', { observaciones: 'o' }, null, VERSION);
    expect(vistas).toEqual([
      'PUT /planes/acciones/a1 {"obs_ci":"x"}',
      'PUT /planes/acciones/a1 {"obs_ci":"x"}',
      'PUT /planes/acciones/a1 {"obs_ci":"x"}',
      'PUT /planes/traslados/t1 {"destino":"d"}',
      'POST /planes {"observaciones":"o"}'
    ]);
  });

  it('el 409 del backend es el mismo aviso de Supabase, en un solo pedido', async () => {
    const { d, vistas } = conBackend({
      status: 409,
      cuerpo: { detail: MENSAJE_CONFLICTO, codigo: 'conflicto', status: 409 }
    });
    const error = await d.planes.guardar('acc', { obs_ci: 'x' }, 'a1', VERSION).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ErrorDatos);
    expect((error as ErrorDatos).message).toBe(MENSAJE_CONFLICTO);
    expect((error as ErrorDatos).codigo).toBe('otro'); // igual que datos/supabase (ErrorDatos('otro', …))
    expect(vistas).toHaveLength(1);
  });
});
