// B-55 · vuelta atrás ensayada en la 3.0: el monitor del backend (B-53) apaga un grupo y una pestaña ABIERTA vuelve a
// Supabase directo sin publicar ni recargar. Mide cuándo lo nota, comprueba que los demás grupos siguen por el backend y
// que una escritura nunca se hace por los dos caminos. Supabase y el backend son simulados; el 503 simulado es el que
// comprueba backend/tests/contrato/test_monitor_apagado.py con la aplicación real.
import { describe, expect, it } from 'vitest';
import { conInterruptor, MENSAJE_SIN_CONFIRMAR, type AvisoVuelta } from '../src/datos/api/combinar';
import { datosApi } from '../src/datos/api';
import { crearClienteApi, TIEMPO_ESCRITURA_MS, TIEMPO_LECTURA_MS } from '../src/datos/api/cliente';
import {
  crearInterruptor,
  ENFRIAMIENTO_MS,
  GRUPOS,
  VIGENCIA_MS,
  type Grupo
} from '../src/datos/api/interruptor';
import type { Pedidor, RespuestaHttp } from '../src/datos/api/http';
import type { Datos } from '../src/datos/contratos';
import monitorPy from '../../backend/src/control_entes/core/monitor.py?raw';

const BACKEND = 'https://backend.prueba.local';
const respuesta = (status: number, cuerpo: unknown): RespuestaHttp => ({
  ok: status < 300,
  status,
  json: async () => cuerpo,
  arrayBuffer: async () => new ArrayBuffer(0)
});

type Falla = 'deposito_503' | 'sin_respuesta' | 'proxy_503' | 'funcion_504' | 'error_500';

/** Servidor simulado con los grupos que anuncia y una lista de lo que de verdad ejecutó. */
function escenario() {
  let t = 0;
  const encendidos = new Set<Grupo>(['lectura', 'requerimientos', 'planes', 'sistema_cuentas']);
  const enBackend: string[] = [];
  const enSupabase: string[] = [];
  const avisos: AvisoVuelta[] = [];
  let lecturasDelInterruptor = 0;
  let falla: Falla | null = null;
  let alAtender: (() => Promise<void>) | null = null;

  const grupoDe = (ruta: string) => {
    const modulo = ruta.split('/')[3] ?? '';
    return (Object.keys(GRUPOS) as Grupo[]).find(g => (GRUPOS[g] as readonly string[]).includes(modulo));
  };
  const pedidor: Pedidor = async (url, init) => {
    const ruta = url.replace(BACKEND, '').split('?')[0] ?? '';
    if (ruta === '/api/v1/interruptor') {
      lecturasDelInterruptor++;
      return respuesta(200, { grupos: Object.fromEntries([...encendidos].map(g => [g, 'completo'])) });
    }
    const grupo = grupoDe(ruta);
    if (!grupo || !encendidos.has(grupo))
      return respuesta(503, { detail: 'Este módulo volvió a la conexión directa…', codigo: 'red' });
    await alAtender?.();
    enBackend.push(init.method + ' ' + ruta);
    if (falla === 'sin_respuesta') throw new TypeError('Failed to fetch');
    if (falla === 'deposito_503') return respuesta(503, { detail: 'Falta borrar el archivo', codigo: 'red' });
    if (falla === 'proxy_503') return respuesta(503, null);
    if (falla === 'funcion_504') return respuesta(504, { detail: 'La función no respondió', codigo: 'red' });
    if (falla === 'error_500') return respuesta(500, { detail: 'Error interno', codigo: 'error_interno' });
    return respuesta(200, init.method === 'GET' ? [] : { mensaje: 'hecho', registros: 1, kb: 1 });
  };

  // Supabase directo: cada método solo anota que se usó
  const directo = {} as Record<string, unknown>;
  const api = datosApi(crearClienteApi(BACKEND, async () => 'token', pedidor));
  for (const [modulo, metodos] of Object.entries(api))
    directo[modulo] = Object.fromEntries(
      Object.keys(metodos).map(m => [
        m,
        async () => {
          enSupabase.push(`${modulo}.${m}`);
          return m === 'gestionar' ? { mensaje: 'hecho' } : [];
        }
      ])
    );
  const interruptor = crearInterruptor({ base: BACKEND, pedidor, ahora: () => t });
  const datos = conInterruptor(directo as unknown as Datos, api, interruptor, a => avisos.push(a));
  return {
    datos,
    enBackend,
    enSupabase,
    avisos,
    lecturas: () => lecturasDelInterruptor,
    avanzar: (ms: number) => (t += ms),
    apagar: (g: Grupo) => encendidos.delete(g),
    encender: (g: Grupo) => encendidos.add(g),
    fallar: (f: Falla | null) => (falla = f),
    alAtender: (f: (() => Promise<void>) | null) => (alAtender = f)
  };
}

describe('B-55 · la pestaña abierta vuelve sola a Supabase', () => {
  it('lo nota en la PRIMERA operación después del apagado: 0 ms de espera y sin error para el usuario', async () => {
    const e = escenario();
    await e.datos.planes.datos();
    expect(e.enBackend).toEqual(['GET /api/v1/planes/datos']);
    e.apagar('planes'); // el interruptor leído sigue «vigente» casi 60 s
    await e.datos.planes.datos();
    expect(e.enSupabase).toEqual(['planes.datos']);
    expect(e.enBackend).toHaveLength(1); // el backend no la ejecutó
    expect(e.avisos).toMatchObject([{ modulo: 'planes', estado: 503, repetidaEnSupabase: true }]);

    // Los demás grupos siguen por el backend
    await e.datos.requerimientos.lista(2026);
    await e.datos.catalogos.entes();
    await e.datos.cuentas.lista();
    expect(e.enSupabase).toEqual(['planes.datos']);
    expect(e.enBackend.slice(1)).toEqual([
      'GET /api/v1/requerimientos',
      'GET /api/v1/catalogos/entes',
      'GET /api/v1/cuentas'
    ]);
  });

  it('los otros módulos del mismo grupo lo saben enseguida, sin fallar uno por uno', async () => {
    const e = escenario();
    await e.datos.catalogos.entes();
    e.apagar('lectura');
    await e.datos.catalogos.entes();
    await e.datos.directorio.responsables();
    await e.datos.historico.radicados();
    expect(e.enSupabase).toEqual(['catalogos.entes', 'directorio.responsables', 'historico.radicados']);
    expect(e.avisos).toHaveLength(1); // solo el primero tropezó
    expect(e.lecturas()).toBe(2);
  });

  it('una pestaña quieta lo sabe como mucho a los 60 s (VIGENCIA_MS), antes de pedir nada al backend', async () => {
    const e = escenario();
    await e.datos.planes.datos();
    e.apagar('planes');
    e.avanzar(VIGENCIA_MS);
    await e.datos.planes.datos();
    expect(VIGENCIA_MS).toBe(60_000);
    expect(e.avisos).toEqual([]); // leyó el interruptor y fue directo a Supabase: ni un 503
    expect(e.enSupabase).toEqual(['planes.datos']);
  });

  it('pasado el enfriamiento sigue en Supabase mientras nadie lo encienda; al encenderlo a mano, vuelve', async () => {
    const e = escenario();
    await e.datos.planes.datos();
    e.apagar('planes');
    for (let i = 0; i < 20; i++) {
      e.avanzar(ENFRIAMIENTO_MS);
      await e.datos.planes.datos();
    }
    expect(e.enBackend).toHaveLength(1);
    expect(e.enSupabase).toHaveLength(20);
    e.encender('planes');
    e.avanzar(ENFRIAMIENTO_MS);
    await e.datos.planes.datos();
    expect(e.enBackend).toHaveLength(2);
  });
});

describe('B-55 · una escritura nunca se hace por los dos caminos', () => {
  it('grupo apagado: el backend no la ejecuta y se hace UNA vez en Supabase', async () => {
    const e = escenario();
    await e.datos.requerimientos.lista(2026);
    e.apagar('requerimientos');
    await e.datos.requerimientos.escalar('r1', 'correo');
    expect(e.enBackend.filter(x => x.startsWith('POST'))).toEqual([]);
    expect(e.enSupabase).toEqual(['requerimientos.escalar']);
  });

  it('borrado definitivo con el depósito caído (503 del backend): se termina UNA vez en Supabase', async () => {
    const e = escenario();
    e.fallar('deposito_503'); // planes/infraestructura/archivos_almacen.py, borrar_purgado: la ficha ya no está
    await e.datos.planes.purgarDocumento({ id: 'd1', path: 'p/2026/a.pdf' } as never);
    expect(e.enBackend).toEqual(['DELETE /api/v1/planes/documentos/d1']);
    expect(e.enSupabase).toEqual(['planes.purgarDocumento']);
  });

  it('se apaga con la escritura en curso: termina en el backend y no se repite', async () => {
    const e = escenario();
    let soltar = () => {};
    let entro = () => {};
    const atendiendo = new Promise<void>(r => (entro = r));
    e.alAtender(() => {
      entro();
      return new Promise<void>(r => (soltar = r));
    });
    const enCurso = e.datos.requerimientos.escalar('r1', 'correo');
    await atendiendo;
    e.apagar('requerimientos');
    soltar();
    await enCurso;
    expect(e.enBackend).toEqual(['POST /api/v1/requerimientos/r1/escalamientos']);
    expect(e.enSupabase).toEqual([]);
  });

  it.each<Falla>(['sin_respuesta', 'proxy_503', 'funcion_504', 'error_500'])(
    'el backend la hizo y la respuesta se perdió (%s): no se repite, se avisa',
    async falla => {
      const e = escenario();
      e.fallar(falla);
      // Invitar una cuenta: repetirla mandaría dos correos (antes, con 503, se repetía)
      await expect(e.datos.cuentas.gestionar('invitar', {})).rejects.toMatchObject({
        message: MENSAJE_SIN_CONFIRMAR
      });
      expect(e.enBackend).toEqual(['POST /api/v1/cuentas/acciones']);
      expect(e.enSupabase).toEqual([]);
      expect(e.avisos).toMatchObject([{ repetidaEnSupabase: false }]);
    }
  );
});

describe('B-53 · el backend y la 3.0 hablan de los mismos grupos y tiempos', () => {
  it('mismos módulos en cada grupo', () => {
    const bloque = /GRUPO_DE_MODULO[^{]*\{([^}]*)\}/.exec(monitorPy)?.[1] ?? '';
    const delBackend = [...bloque.matchAll(/"(\w+)": "(\w+)"/g)].map(m => `${m[2]}.${m[1]}`).sort();
    const de30 = Object.entries(GRUPOS).flatMap(([g, ms]) => ms.map(m => `${g}.${m}`));
    expect(delBackend).toEqual(de30.sort());
  });

  it('el tiempo que el monitor cuenta como «agotado» es el que espera la 3.0', () => {
    expect(monitorPy).toContain(`TIEMPO_LECTURA_S: Final = ${(TIEMPO_LECTURA_MS / 1000).toFixed(1)}`);
    expect(monitorPy).toContain(`TIEMPO_ESCRITURA_S: Final = ${(TIEMPO_ESCRITURA_MS / 1000).toFixed(1)}`);
  });
});
