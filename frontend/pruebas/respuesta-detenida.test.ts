// El tiempo máximo de cliente.ts cubría solo hasta las cabeceras: si el backend empezaba a responder y el cuerpo se
// quedaba a medias, la lectura no terminaba nunca (ni dato, ni error, ni vuelta a Supabase). Demuestra:
//  (a) una lectura detenida vuelve a Supabase y suelta la conexión; (b) una escritura detenida NO se repite sola;
//  (c) una descarga larga que sigue llegando NO se corta, y lo leído por partes es idéntico; (d) con la `Response` de verdad.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { crearClienteApi, FalloBackend, TIEMPO_SIN_RECIBIR_MS } from '../src/datos/api/cliente';
import type { Pedidor, RespuestaHttp } from '../src/datos/api/http';

// Sin los tipos del navegador, como en http.ts
interface Controlador {
  enqueue(b: Uint8Array): void;
  error(e: Error): void;
}
const g = globalThis as unknown as {
  setTimeout(f: () => void, ms: number): unknown;
  TextEncoder: new () => { encode(s: string): Uint8Array };
  Response: new (cuerpo: unknown) => RespuestaHttp;
  ReadableStream: new (o: { pull(c: Controlador): void }) => unknown;
};
const texto = (s: string) => new g.TextEncoder().encode(s);
const PAUSA = TIEMPO_SIN_RECIBIR_MS - 1;

/** Respuesta cuyo cuerpo entrega `partes` cada `cadaMs`; con `fin: false`, después se queda callada. */
function porPartes(partes: Uint8Array[], o: { cadaMs?: number; fin?: boolean; status?: number } = {}) {
  const cancel = vi.fn(async () => undefined);
  let i = 0;
  const read = () =>
    new Promise<{ done: boolean; value?: Uint8Array }>(si => {
      if (i < partes.length) g.setTimeout(() => si({ done: false, value: partes[i++] }), o.cadaMs ?? 0);
      else if (o.fin !== false) si({ done: true });
    });
  const noUsar = () => Promise.reject(new Error('debe leerse por partes'));
  const status = o.status ?? 200;
  const r: RespuestaHttp = {
    ok: status < 400,
    status,
    body: { getReader: () => ({ read, cancel }) },
    json: noUsar,
    arrayBuffer: noUsar
  };
  return { r, cancel };
}
const cliente = (r: RespuestaHttp) => {
  const pedidor: Pedidor = async () => r;
  return crearClienteApi('https://backend.prueba.local', async () => 'token', pedidor);
};
const fallo = (p: Promise<unknown>) => p.then(() => null).catch((e: unknown) => e as FalloBackend);

describe('con reloj simulado', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('(a) lectura detenida: falla a los 15 s sin recibir nada, repetible en Supabase, y suelta la conexión', async () => {
    const { r, cancel } = porPartes([texto('[{"id":')], { fin: false });
    let e: FalloBackend | null | undefined;
    void fallo(cliente(r).pedir('GET', '/planes/datos')).then(x => (e = x));
    await vi.advanceTimersByTimeAsync(PAUSA);
    expect(e).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    expect(e).toBeInstanceOf(FalloBackend);
    expect(e).toMatchObject({ message: 'respuesta detenida', seguroReintentar: true, apagaModulo: true });
    expect(cancel).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });

  for (const status of [200, 503])
    it(`(b) escritura con respuesta ${status} detenida: no se repite sola`, async () => {
      const { r } = porPartes([texto('{')], { fin: false, status });
      const p = fallo(cliente(r).pedir('POST', '/requerimientos', { json: {} }));
      await vi.advanceTimersByTimeAsync(TIEMPO_SIN_RECIBIR_MS);
      expect(await p).toMatchObject({ seguroReintentar: false, apagaModulo: true });
    });

  it('(c) descarga de varios minutos que sigue llegando: completa, byte por byte, sin temporizadores sueltos', async () => {
    const partes = Array.from({ length: 20 }, (_, n) => Uint8Array.from([n, 255 - n, 0]));
    const { r, cancel } = porPartes(partes, { cadaMs: PAUSA });
    const p = cliente(r).pedir<ArrayBuffer>('GET', '/planes/documentos/1/contenido', {
      respuesta: 'binario'
    });
    await vi.advanceTimersByTimeAsync(PAUSA * partes.length);
    expect([...new Uint8Array(await p)]).toEqual(partes.flatMap(x => [...x]));
    expect(cancel).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('(c) JSON con una tilde partida entre dos partes, y un error del backend por partes', async () => {
    const b = texto('[{"nombre":"Peñón"}]');
    const corte = b.indexOf(0xc3) + 1;
    const { r } = porPartes([b.slice(0, corte), b.slice(corte)]);
    const p = cliente(r).pedir('GET', '/catalogos/entes');
    await vi.advanceTimersByTimeAsync(10);
    expect(await p).toEqual([{ nombre: 'Peñón' }]);
    const malo = porPartes([texto('{"detail":"No tiene permiso.","codigo":"sin_permiso"}')], { status: 403 });
    const q = fallo(cliente(malo.r).pedir('GET', '/cuentas'));
    await vi.advanceTimersByTimeAsync(10);
    expect(await q).toMatchObject({ codigo: 'sin_permiso', message: 'No tiene permiso.' });
  });
});

it('(d) con la Response de verdad: se lee igual, y un cuerpo vacío o cortado sigue siendo un fallo', async () => {
  const leer = (cuerpo: unknown) => cliente(new g.Response(cuerpo)).pedir('GET', '/x');
  expect(await leer('[{"nombre":"Peñón"}]')).toEqual([{ nombre: 'Peñón' }]);
  let veces = 0;
  const cortado = new g.ReadableStream({
    pull: c => (veces++ ? c.error(new TypeError('network error')) : c.enqueue(texto('[')))
  });
  for (const cuerpo of [null, '', cortado])
    expect(await fallo(leer(cuerpo))).toMatchObject({
      message: 'respuesta ilegible',
      seguroReintentar: true
    });
});
