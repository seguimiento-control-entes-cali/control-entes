// Recargar, cerrar o navegar con peticiones en curso NO es una falla del backend (src/datos/api/pagina.ts). En la corrida
// real 50623169595 cada recarga apagó módulos, pidió a Supabase y registró errores que no existieron. Demuestra:
//  (a) la página que se va no apaga nada, no llama a Supabase y no registra nada;
//  (b) si avisó que se iba pero SIGUIÓ viva (descarga, mailto, navegación cancelada, regreso desde la memoria del
//      navegador), nadie queda esperando para siempre y la vuelta a Supabase (B-55) actúa igual;
//  (c) sin aviso de salida, la vuelta es inmediata, como siempre.
// «La página muere» = sus temporizadores ya no corren (medido en Edge): aquí, no avanzar el reloj.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { armarDatos } from '../src/datos/index';
import type { ClienteSupabase } from '../src/datos/supabase';
import type { Pedidor, RespuestaHttp } from '../src/datos/api/http';
import { GRACIA_MS, VIGENCIA_AVISO_MS, type VentanaConEventos } from '../src/datos/api/pagina';
import { MENSAJE_SIN_CONFIRMAR } from '../src/datos/api/combinar';
import type { Entorno } from '../src/config/entorno';

const BACKEND = 'https://backend.prueba.local';
// Sin los tipos del navegador, como en http.ts
const consola = (globalThis as unknown as { console: { warn(...a: unknown[]): void } }).console;
const ENTORNO: Entorno = {
  variante: 'institucional',
  supabaseUrl: 'https://abcdefghijklmnopqrst.supabase.co',
  supabaseAnonKey: 'sb_publishable_EJEMPLO_de_prueba_123',
  remitente: '',
  backendUrl: BACKEND
};
const CORTADA = () => Promise.reject(new TypeError('Failed to fetch'));
const ok = (cuerpo: unknown): RespuestaHttp => ({
  ok: true,
  status: 200,
  json: async () => cuerpo,
  arrayBuffer: async () => new ArrayBuffer(0)
});

/** La 3.0 con los 4 grupos encendidos, una ventana simulada y lo que se le pide a Supabase y al backend. */
function montar(sesion: string | null = 'token-de-prueba') {
  const supabase: string[] = [];
  const cadena = (): unknown =>
    new Proxy(function () {}, {
      get: (_t, p) => (p === 'then' ? (f: (v: unknown) => void) => f({ data: [], error: null }) : cadena()),
      apply: () => cadena()
    });
  const sb = {
    auth: { getSession: async () => ({ data: { session: sesion ? { access_token: sesion } : null } }) },
    from: (t: string) => (supabase.push(t), cadena()),
    rpc: (f: string) => (supabase.push('rpc ' + f), cadena())
  } as unknown as ClienteSupabase;
  const oyentes: [string, () => void][] = [];
  const ventana: VentanaConEventos = { addEventListener: (e, f) => void oyentes.push([e, f]) };
  const avisar = (e: string) => oyentes.filter(([n]) => n === e).forEach(([, f]) => f());
  const estado = {
    datos: CORTADA as () => Promise<RespuestaHttp>,
    interruptor: async () =>
      ok({
        grupos: {
          lectura: 'completo',
          requerimientos: 'completo',
          planes: 'completo',
          sistema_cuentas: 'completo'
        }
      })
  };
  const backend: string[] = [];
  const pedidor: Pedidor = url => {
    const ruta = url.replace(BACKEND + '/api/v1', '');
    backend.push(ruta);
    return ruta === '/interruptor' ? estado.interruptor() : estado.datos();
  };
  const datos = armarDatos(sb, ENTORNO, pedidor, ventana);
  avisar('pageshow'); // toda página lo dispara al abrirse
  return { datos, avisar, estado, supabase, backend };
}
/** Deja correr todo lo pendiente sin que avance el reloj; dice si la promesa terminó. */
async function termino(p: Promise<unknown>): Promise<boolean> {
  let fin = false;
  void p.then(
    () => (fin = true),
    () => (fin = true)
  );
  await vi.advanceTimersByTimeAsync(0);
  return fin;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(consola, 'warn').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('(a) la página se va: no es una falla del backend', () => {
  const casos: [string, (m: ReturnType<typeof montar>) => void][] = [
    ['sin respuesta', m => (m.estado.datos = CORTADA)],
    ['a mitad de la respuesta', m => (m.estado.datos = async () => ({ ...ok(null), json: CORTADA }))],
    [
      'a mitad de una respuesta con error',
      m => (m.estado.datos = async () => ({ ...ok(null), ok: false, status: 403, json: CORTADA }))
    ],
    ['leyendo el interruptor', m => (m.estado.interruptor = CORTADA)]
  ];
  for (const evento of ['pagehide', 'beforeunload'])
    for (const [nombre, preparar] of casos)
      it(`${evento}, ${nombre}: ni Supabase, ni aviso, ni registro`, async () => {
        const m = montar();
        preparar(m);
        m.avisar(evento);
        const lectura = m.datos.planes.datos();
        const escritura = m.datos.requerimientos.crear({} as never);
        expect(await termino(lectura)).toBe(false);
        expect(await termino(escritura)).toBe(false);
        expect(m.backend.length).toBeGreaterThan(0);
        expect(m.supabase).toEqual([]);
        expect(consola.warn).not.toHaveBeenCalled();
      });

  it('sin sesión porque se cortó su renovación: tampoco pregunta a Supabase', async () => {
    const m = montar(null);
    m.avisar('pagehide');
    expect(await termino(m.datos.planes.datos())).toBe(false);
    expect(m.supabase).toEqual([]);
  });
});

describe('(b) avisó que se iba y siguió viva: la red de seguridad actúa', () => {
  it('lectura: termina por Supabase, con su aviso, y el módulo queda apagado', async () => {
    const m = montar();
    m.avisar('beforeunload');
    const p = m.datos.planes.datos();
    await vi.advanceTimersByTimeAsync(GRACIA_MS - 1);
    expect(m.supabase).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    await p;
    expect(m.supabase).toContain('pm_planes');
    expect(m.supabase).toContain('rpc registrar_error_app');
    const antes = m.backend.filter(r => r === '/planes/datos').length;
    await m.datos.planes.datos();
    expect(m.backend.filter(r => r === '/planes/datos')).toHaveLength(antes);
  });

  it('la espera es UNA: la siguiente falla, de otro módulo, vuelve de inmediato', async () => {
    const m = montar();
    m.avisar('beforeunload');
    const p = m.datos.planes.datos();
    await vi.advanceTimersByTimeAsync(GRACIA_MS);
    await p;
    expect(await termino(m.datos.catalogos.entes())).toBe(true);
    expect(m.supabase).toContain('entes');
  });

  it('escritura: se informa que no se pudo confirmar y no se repite sola', async () => {
    const m = montar();
    m.avisar('beforeunload');
    const p = m.datos.requerimientos.escalar('r1', 'correo').catch((e: Error) => e.message);
    await vi.advanceTimersByTimeAsync(GRACIA_MS);
    expect(await p).toBe(MENSAJE_SIN_CONFIRMAR);
    expect(m.supabase).not.toContain('rpc escalar_requerimiento');
  });

  it('una espera que termina no borra un aviso de salida MÁS NUEVO', async () => {
    const m = montar();
    m.avisar('beforeunload');
    const p = m.datos.planes.datos();
    await vi.advanceTimersByTimeAsync(GRACIA_MS - 1);
    m.avisar('pagehide'); // ahora sí se va
    await vi.advanceTimersByTimeAsync(1);
    await p;
    expect(await termino(m.datos.catalogos.entes())).toBe(false);
    expect(m.supabase).not.toContain('entes');
  });

  it('vuelve con «atrás» desde la memoria del navegador: lo pendiente termina y lo nuevo no espera', async () => {
    const m = montar();
    m.avisar('pagehide');
    const pendiente = m.datos.planes.datos();
    expect(await termino(pendiente)).toBe(false);
    m.avisar('pageshow');
    expect(await termino(m.datos.catalogos.entes())).toBe(true);
    await vi.advanceTimersByTimeAsync(GRACIA_MS);
    await pendiente;
    expect(m.supabase).toContain('pm_planes');
  });

  it('un beforeunload viejo (una descarga de hace rato) ya no demora nada', async () => {
    const m = montar();
    m.avisar('beforeunload');
    await vi.advanceTimersByTimeAsync(VIGENCIA_AVISO_MS);
    expect(await termino(m.datos.planes.datos())).toBe(true);
    expect(m.supabase).toContain('pm_planes');
  });

  it('con el aviso puesto, lo que SÍ responde no espera: ni un dato ni un error del backend', async () => {
    const m = montar();
    m.avisar('beforeunload');
    m.estado.datos = async () => ok([]);
    expect(await termino(m.datos.catalogos.entes())).toBe(true);
    expect(m.supabase).toEqual([]);
    m.estado.datos = async () => ({ ...ok({ detail: 'Error interno.' }), ok: false, status: 500 });
    expect(await termino(m.datos.catalogos.entes())).toBe(true);
    expect(m.supabase).toContain('entes');
  });
});

describe('(c) sin aviso de salida, como siempre', () => {
  it('la vuelta a Supabase es inmediata en lecturas, escrituras e interruptor', async () => {
    const m = montar();
    expect(await termino(m.datos.planes.datos())).toBe(true);
    expect(m.supabase).toContain('pm_planes');
    expect(await termino(m.datos.requerimientos.escalar('r1', 'correo'))).toBe(true);
    const n = montar();
    n.estado.interruptor = CORTADA;
    expect(await termino(n.datos.catalogos.entes())).toBe(true);
    expect(n.supabase).toContain('entes');
  });
});
