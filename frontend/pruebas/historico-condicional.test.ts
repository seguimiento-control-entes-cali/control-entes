// Histórico por el backend con lectura condicional (ETag / 304; docs/backend/RENDIMIENTO_X100.md §6). Demuestra, con los
// 2.568 radicados ficticios de la demo, que las cifras de cada pantalla son las MISMAS por Supabase directo, por el
// backend la primera vez (200) y al volver a pedir (304), para cada rol y cada vigencia; y que nunca se muestra algo
// viejo ni queda nada de una cuenta al salir.
import { describe, expect, it, vi } from 'vitest';
import { armarDatos, olvidandoAlSalir } from '../src/datos/index';
import type { ClienteSupabase } from '../src/datos/supabase';
import type { PedidoHttp, Pedidor, RespuestaHttp } from '../src/datos/api/http';
import { radicadosDemo } from '../src/datos/demo/historico-demo';
import type { Entorno } from '../src/config/entorno';
import type { Datos } from '../src/datos/contratos';
import {
  alcanceOrganismo,
  fechaDeCorte,
  filasCsvHistorico,
  filtrarHistorico
} from '../src/dominio/historico';
import { completarHistorico, NOMBRE_OPORTUNIDAD, type RadicadoHistorico } from '../src/dominio/historico';
import { agruparPorOrganismo, filasCsvCumplimiento, totalesCumplimiento } from '../src/dominio/cumplimiento';
import {
  cifrasMando,
  cintaSeguimiento,
  colaAccion,
  estadisticasVentana,
  finVentana,
  mesesTablero,
  VENTANAS
} from '../src/dominio/mando';
import { filasCsvInforme, modeloInforme, narrativa, textoHuella } from '../src/dominio/informe';
import { dependenciasDelHistorico, estadisticas, filasReporte } from '../src/dominio/expediente';
import { datosCruce, filasCsvCruces } from '../src/dominio/cruces';

const BACKEND = 'https://backend.prueba.local';
const ENTORNO: Entorno = {
  variante: 'institucional',
  supabaseUrl: 'https://abcdefghijklmnopqrst.supabase.co',
  supabaseAnonKey: 'sb_publishable_EJEMPLO_de_prueba_123',
  remitente: '',
  backendUrl: BACKEND
};
const TODAS = radicadosDemo().filas;
const DEPENDENCIA = TODAS[0]?.org ?? '';
/** Lo que la base deja ver a cada rol (hist_read): supervisión todo; secretario y enlace, su dependencia. */
const visiblesDe = (rol: string) =>
  (['secretario', 'enlace'].includes(rol) ? TODAS.filter(r => r.org === DEPENDENCIA) : TODAS).map((r, i) => ({
    ...r,
    i
  }));
type Lista = { filas: RadicadoHistorico[]; corte: string; hoy?: string };
// Lo que entregan Supabase y el backend: los abiertos calculados a hoy (completarHistorico; sin registrados en la app)
const HOY_PRUEBA = '2026-12-28';
const listaDe = (filas: RadicadoHistorico[]): Lista =>
  completarHistorico({ filas, corte: fechaDeCorte(filas) }, [], HOY_PRUEBA);

/** Supabase simulado: sesión y la tabla del histórico por páginas (como lo lee la 3.0). */
function supabase(filas: RadicadoHistorico[], sesion = { token: 'token-a' as string | null }) {
  const bd = filas.map(r => ({
    vigencia: r.v,
    radicacion_ente: r.rad,
    ente: r.ente,
    orfeo_entrada: r.orfE,
    fecha_recibo: r.rec,
    organismo: r.org,
    tipo_organismo: r.niv,
    asunto: r.asu,
    termino_dias_habiles: r.term,
    fecha_maxima: r.fmax,
    orfeo_respuesta: r.orfR,
    fecha_respuesta: r.fresp,
    respondio: ['No', 'Sí', 'No aplica'][r.resp],
    oportunidad: NOMBRE_OPORTUNIDAD[r.opo],
    retraso_dias_habiles: r.ret,
    dias_habiles_responder: r.tiem
  }));
  const consultas: string[] = [];
  const sb = {
    auth: {
      getSession: async () => ({
        data: { session: sesion.token ? { access_token: sesion.token } : null },
        error: null
      }),
      signOut: async () => ({ error: null })
    },
    rpc: async () => ({ data: HOY_PRUEBA, error: null }),
    from: (tabla: string) => {
      consultas.push(tabla);
      const q = {
        select: () => q,
        order: () => q,
        not: () => q,
        is: () => q,
        eq: async () => ({ data: [], error: null }),
        range: async (a: number, b: number) => ({
          data: tabla === 'requerimientos' ? [] : bd.slice(a, b + 1),
          error: null
        })
      };
      return q;
    }
  };
  return { sb: sb as unknown as ClienteSupabase, consultas };
}

/** Backend simulado con la regla de la ruta real: etiqueta del contenido y 304 si el cliente ya lo tiene. */
function backend(estado: { filas: RadicadoHistorico[]; encendido?: boolean }) {
  const pedidos: PedidoHttp[] = [];
  const estados: number[] = [];
  const r = (status: number, cuerpo: unknown, etag: string | null = null): RespuestaHttp => ({
    ok: status === 200,
    status,
    headers: { get: n => (n.toLowerCase() === 'etag' ? etag : null) },
    json: async () => JSON.parse(cuerpo as string),
    arrayBuffer: async () => new ArrayBuffer(0)
  });
  const pedidor: Pedidor = async (url, init) => {
    if (url.endsWith('/interruptor'))
      return r(200, JSON.stringify({ grupos: estado.encendido === false ? {} : { lectura: 'completo' } }));
    expect(url).toBe(BACKEND + '/api/v1/historico/radicados');
    pedidos.push(init);
    const cuerpo = JSON.stringify(listaDe(estado.filas));
    let h = 0;
    for (let i = 0; i < cuerpo.length; i++) h = (h * 31 + cuerpo.charCodeAt(i)) | 0;
    const etag = `W/"${h}-${cuerpo.length}"`;
    const igual = init.headers['If-None-Match'] === etag;
    estados.push(igual ? 304 : 200);
    return igual ? r(304, '', etag) : r(200, cuerpo, etag);
  };
  return { pedidor, pedidos, estados };
}

/** Todas las cifras que las pantallas y exportaciones sacan del histórico. */
function cifras({ filas, corte }: Lista, rol: string) {
  const org = alcanceOrganismo(rol as 'admin', DEPENDENCIA, filas);
  const propias = org === null ? filas : filas.filter(r => r.org === org);
  const cruce = datosCruce(filas, {});
  const deps = dependenciasDelHistorico(filas);
  return {
    corte,
    tablero: mesesTablero(filas, corte).flatMap(m =>
      VENTANAS.map(v => [...estadisticasVentana(filas, finVentana(m, corte), v)])
    ),
    cruces: filasCsvCruces(propias, cruce),
    expedientes: deps.map(o => {
      const suyas = filas.filter(r => r.org === o);
      return [estadisticas(suyas), filasReporte(suyas, o)];
    }),
    vigencias: ['todas', '2024', '2025', '2026'].map(vig => {
      const n = vig === 'todas' ? [2024, 2025, 2026] : [+vig];
      const cumplimiento = agruparPorOrganismo(filas, vig, 'todos');
      const m = modeloInforme(propias, corte, { vig, org: '' }, []);
      return {
        historico: filasCsvHistorico(filtrarHistorico(propias, { q: '', vig, ente: '', org: '', opo: '' })),
        cumplimiento: [totalesCumplimiento(cumplimiento), filasCsvCumplimiento(cumplimiento)],
        mando: [cifrasMando(filas, n), cintaSeguimiento(filas, n), colaAccion(filas, n)],
        informe: [m.st, narrativa(m, vig, [2024, 2025, 2026]), textoHuella(m.rows), filasCsvInforme(m.rows)]
      };
    })
  };
}

describe('histórico por el backend con lectura condicional', () => {
  it.each(['admin', 'alcalde', 'control_interno', 'secretario', 'enlace'])(
    '%s: mismas cifras, vigencia por vigencia, por Supabase, por el backend y al volver a pedir',
    async rol => {
      const filas = visiblesDe(rol);
      const directo = armarDatos(supabase(filas).sb, { ...ENTORNO, backendUrl: undefined });
      const b = backend({ filas });
      const s = supabase(filas);
      const d = armarDatos(s.sb, ENTORNO, b.pedidor);
      const hoy = await directo.historico.radicados();
      const primera = await d.historico.radicados();
      const segunda = await d.historico.radicados();
      expect(b.estados).toEqual([200, 304]);
      expect(s.consultas).toEqual([]);
      expect(primera).toEqual(hoy);
      expect(segunda).toBe(primera); // el mismo objeto: las pantallas ni siquiera vuelven a calcular
      const esperadas = cifras(hoy, rol);
      expect(new Set(filas.map(r => r.v))).toEqual(new Set([2024, 2025, 2026]));
      expect(cifras(segunda, rol)).toEqual(esperadas);
    }
  );

  it('siempre pregunta: si algo cambió llega lo nuevo, no lo recordado', async () => {
    const estado = { filas: visiblesDe('admin') };
    const b = backend(estado);
    const d = armarDatos(supabase([]).sb, ENTORNO, b.pedidor);
    await d.historico.radicados();
    estado.filas = estado.filas.map((r, i) => (i === 5 ? { ...r, opo: 1, ret: 9 } : r));
    expect(await d.historico.radicados()).toEqual(listaDe(estado.filas));
    expect(await d.historico.radicados()).toEqual(listaDe(estado.filas));
    expect(b.estados).toEqual([200, 200, 304]);
    expect(b.pedidos.every(p => p.cache === 'no-store')).toBe(true); // nada en el disco del navegador
  });

  it('al salir, o sin sesión, no queda nada recordado de la cuenta', async () => {
    const sesion = { token: 'token-a' as string | null };
    const b = backend({ filas: visiblesDe('admin') });
    const d: Datos = armarDatos(supabase([], sesion).sb, ENTORNO, b.pedidor);
    await d.historico.radicados();
    await d.auth.salir();
    await d.historico.radicados();
    sesion.token = null;
    await d.historico.radicados(); // sin sesión: decide Supabase, como hoy
    sesion.token = 'token-b';
    await d.historico.radicados();
    expect(b.pedidos.map(p => p.headers['If-None-Match'])).toEqual([undefined, undefined, undefined]);
    expect(b.estados).toEqual([200, 200, 200]);
  });

  it('una respuesta que llega DESPUÉS de salir tampoco queda recordada (equipo compartido)', async () => {
    const b = backend({ filas: visiblesDe('admin') });
    const sueltas: (() => void)[] = [];
    let frenar = true;
    const d = armarDatos(supabase([]).sb, ENTORNO, async (url, init) => {
      const r = await b.pedidor(url, init);
      if (frenar && url.endsWith('/radicados')) await new Promise<void>(ok => sueltas.push(ok));
      return r;
    });
    const tardia = d.historico.radicados();
    await vi.waitFor(() => expect(sueltas).toHaveLength(1));
    await d.auth.salir();
    sueltas.forEach(f => f());
    await tardia;
    frenar = false;
    await d.historico.radicados(); // quien entre después empieza sin nada de la cuenta anterior
    expect(b.pedidos.map(p => p.headers['If-None-Match'])).toEqual([undefined, undefined]);
  });

  it('lo que se pide mientras se cierra la sesión tampoco queda, ni siquiera si el cierre falla', async () => {
    const b = backend({ filas: visiblesDe('admin') });
    const s = supabase([]);
    const d: Datos = armarDatos(s.sb, ENTORNO, b.pedidor);
    s.sb.auth.signOut = async () => {
      await d.historico.radicados();
      throw new Error('sin red');
    };
    await expect(d.auth.salir()).rejects.toThrow('sin red');
    await d.historico.radicados();
    expect(b.pedidos.map(p => p.headers['If-None-Match'])).toEqual([undefined, undefined]);
  });

  it('al salir no se pierden los argumentos (p. ej. cerrar la sesión solo en este equipo)', async () => {
    const pasos: string[] = [];
    const salir = olvidandoAlSalir(
      async (alcance: string) => void pasos.push(alcance),
      () => pasos.push('olvidar')
    );
    await salir('local');
    expect(pasos).toEqual(['olvidar', 'local', 'olvidar']);
  });

  it('si el backend falla con la lista en memoria, la trae Supabase (no se muestra la recordada)', async () => {
    const estado = { filas: visiblesDe('admin') };
    const b = backend(estado);
    const nuevas = estado.filas.slice(0, 50);
    const s = supabase(nuevas);
    let caido = false;
    const d = armarDatos(s.sb, ENTORNO, (url, init) =>
      caido && url.endsWith('/radicados') ? Promise.reject(new TypeError('red')) : b.pedidor(url, init)
    );
    await d.historico.radicados();
    caido = true;
    expect(await d.historico.radicados()).toEqual(listaDe(nuevas));
  });

  it('un 304 que nadie pidió (intermediario) no se da por bueno: va a Supabase', async () => {
    const filas = visiblesDe('enlace');
    const b = backend({ filas });
    const d = armarDatos(supabase(filas).sb, ENTORNO, async (url, init) => {
      const r = await b.pedidor(url, init);
      return url.endsWith('/radicados') ? { ...r, ok: false, status: 304 } : r;
    });
    expect(await d.historico.radicados()).toEqual(listaDe(filas));
  });

  it('las pantallas comparten el mismo objeto entre lecturas: ningún cálculo lo modifica', () => {
    const filas = Object.freeze(visiblesDe('admin').map(r => Object.freeze(r))) as RadicadoHistorico[];
    expect(() => cifras({ filas, corte: fechaDeCorte(filas) }, 'admin')).not.toThrow();
  });

  it('con el módulo apagado va directo a Supabase, sin tocar la ruta del backend', async () => {
    const filas = visiblesDe('enlace');
    const b = backend({ filas, encendido: false });
    const s = supabase(filas);
    const d = armarDatos(s.sb, ENTORNO, b.pedidor);
    expect(await d.historico.radicados()).toEqual(listaDe(filas));
    expect(b.pedidos).toEqual([]);
    expect(s.consultas[0]).toBe('historico_requerimientos');
  });

  it('un backend sin etiqueta (versión anterior) funciona igual: siempre la lista completa', async () => {
    const filas = visiblesDe('enlace');
    const b = backend({ filas });
    const d = armarDatos(supabase([]).sb, ENTORNO, async (url, init) => ({
      ...(await b.pedidor(url, init)),
      headers: undefined
    }));
    expect(await d.historico.radicados()).toEqual(await d.historico.radicados());
    expect(b.estados).toEqual([200, 200]);
  });
});
