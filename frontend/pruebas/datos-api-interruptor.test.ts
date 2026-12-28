// B-50: adaptador del backend (src/datos/api/) e interruptor por módulo en tiempo de ejecución. Demuestra:
//  (a) sin dirección del backend, o con todo apagado, la 3.0 hace EXACTAMENTE las mismas llamadas a Supabase que hoy;
//  (b) con un módulo encendido, ese módulo va al backend (con el token de la sesión y sin caché);
//  (c) si el backend falla, el módulo vuelve a Supabase directo y queda registrado; una escritura sin respuesta no se
//      repite sola. Sin red ni base real: Supabase y fetch son simulados.
import { describe, expect, it } from 'vitest';
import { armarDatos } from '../src/datos/index';
import { datosSupabase, type ClienteSupabase } from '../src/datos/supabase';
import { datosApi, ESCRITURAS } from '../src/datos/api';
import {
  clasificar,
  crearClienteApi,
  ErrorDemasiadas,
  FalloBackend,
  type ClienteApi
} from '../src/datos/api/cliente';
import { crearInterruptor, GRUPOS, leerRespuesta, MODULOS_CONECTABLES } from '../src/datos/api/interruptor';
import { MENSAJE_SIN_CONFIRMAR } from '../src/datos/api/combinar';
import {
  TIPO_DATOS_Y_ARCHIVO,
  type PedidoHttp,
  type Pedidor,
  type RespuestaHttp
} from '../src/datos/api/http';
import { leerBackendUrl, leerEntorno, type Entorno } from '../src/config/entorno';
import { ErrorDatos, type Datos } from '../src/datos/contratos';
import openapiTexto from '../../backend/openapi.json?raw';
import publicarYml from '../../.github/workflows/publicar.yml?raw';

const BACKEND = 'https://backend.prueba.local';
const SIN_BACKEND: Entorno = {
  variante: 'institucional',
  supabaseUrl: 'https://abcdefghijklmnopqrst.supabase.co',
  supabaseAnonKey: 'sb_publishable_EJEMPLO_de_prueba_123',
  remitente: ''
};
const CON_BACKEND: Entorno = { ...SIN_BACKEND, backendUrl: BACKEND };

/**
 * Cliente de Supabase simulado que GRABA cada llamada (cadena de métodos y argumentos) y responde { data: [], error:
 * null }; `respuestas` cambia lo que devuelve una cadena concreta (p. ej. la sesión).
 */
function supabaseGrabador(respuestas: Record<string, unknown> = {}) {
  const log: string[] = [];
  const crear = (ruta: string): unknown =>
    new Proxy(function () {}, {
      get(_t, p) {
        if (p === 'then')
          return (ok: (v: unknown) => void) =>
            ok(ruta in respuestas ? respuestas[ruta] : { data: [], error: null });
        return crear(ruta + '.' + String(p));
      },
      apply(_t, _esto, args: unknown[]) {
        log.push(ruta + '(' + JSON.stringify(args) + ')');
        return crear(ruta + '(' + JSON.stringify(args) + ')');
      }
    });
  return { sb: crear('sb') as ClienteSupabase, log };
}
const CON_SESION = { 'sb.auth.getSession([])': { data: { session: { access_token: 'token-de-prueba' } } } };

interface Pedido {
  url: string;
  init: PedidoHttp;
}
const respuesta = (status: number, cuerpo: unknown): RespuestaHttp => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => cuerpo,
  arrayBuffer: async () => new ArrayBuffer(0)
});
/** fetch simulado: `rutas` responde por «MÉTODO /ruta»; lo demás, 404 de ruta inexistente. */
function backendSimulado(
  grupos: unknown,
  rutas: Record<string, (p: Pedido) => RespuestaHttp | Promise<RespuestaHttp>> = {}
) {
  const pedidos: Pedido[] = [];
  const pedidor: Pedidor = async (url, init) => {
    pedidos.push({ url, init });
    const ruta = url.replace(BACKEND, '').split('?')[0] ?? '';
    if (ruta === '/api/v1/interruptor') return respuesta(200, grupos);
    const f = rutas[init.method + ' ' + ruta];
    if (f) return f({ url, init });
    return respuesta(404, { detail: 'La dirección solicitada no existe.', codigo: 'no_encontrado' });
  };
  return { pedidor, pedidos };
}

/** Recorrido que usa varios módulos, lecturas y escrituras. */
async function recorrido(d: Datos) {
  await d.catalogos.entes();
  await d.catalogos.dependencias();
  await d.catalogos.configuracion();
  await d.auditoria.eventos();
  await d.directorio.responsables();
  await d.cruces.temasManuales();
  await d.actividad.notificaciones();
  await d.requerimientos.lista(2026);
  await d.planes.buscarInforme('CGSC', '12');
  await d.sistema.eventos();
  await d.cuentas.lista();
  await d.catalogos.guardarEnte({ nombre: 'Ente', sigla: 'E', tipo: 'Contraloría', activo: true });
  await d.cruces.guardarTema('2026|1|2|Org', 'Tema');
}

describe('B-50 (a) · todo apagado = las mismas llamadas a Supabase que hoy', () => {
  it('sin dirección del backend: mismo objeto de datos/supabase y ninguna llamada nueva', async () => {
    const hoy = supabaseGrabador();
    await recorrido({ ...datosSupabase(hoy.sb), remitente: '' });
    const conB50 = supabaseGrabador();
    const { pedidor, pedidos } = backendSimulado({ grupos: { lectura: 'completo' } });
    const d = armarDatos(conB50.sb, SIN_BACKEND, pedidor);
    await recorrido(d);
    expect(conB50.log).toEqual(hoy.log);
    expect(hoy.log.length).toBeGreaterThan(10);
    expect(pedidos).toEqual([]); // ni siquiera se lee el interruptor
  });

  it('con dirección pero el backend no enciende nada: mismas llamadas; solo se lee el interruptor', async () => {
    const hoy = supabaseGrabador(CON_SESION);
    await recorrido({ ...datosSupabase(hoy.sb), remitente: '' });
    const conB50 = supabaseGrabador(CON_SESION);
    const { pedidor, pedidos } = backendSimulado({ grupos: {} });
    await recorrido(armarDatos(conB50.sb, CON_BACKEND, pedidor));
    expect(conB50.log).toEqual(hoy.log);
    expect(pedidos.map(p => p.url)).toEqual([BACKEND + '/api/v1/interruptor']);
    expect(pedidos[0]?.init).toMatchObject({ method: 'GET', cache: 'no-store', credentials: 'omit' });
    expect(pedidos[0]?.init.headers.Authorization).toBeUndefined(); // el interruptor no lleva la sesión
  });

  it('si el interruptor no responde o responde algo raro: todo apagado', async () => {
    for (const malo of [
      null,
      [],
      { grupos: ['lectura'] },
      { grupos: { lectura: 'si' } },
      { grupos: { otro: 'completo' } }
    ])
      expect(leerRespuesta(malo).size).toBe(0);
    const hoy = supabaseGrabador(CON_SESION);
    await recorrido({ ...datosSupabase(hoy.sb), remitente: '' });
    const caido = supabaseGrabador(CON_SESION);
    const pedidor: Pedidor = async () => {
      throw new TypeError('Failed to fetch');
    };
    await recorrido(armarDatos(caido.sb, CON_BACKEND, pedidor));
    expect(caido.log).toEqual(hoy.log);
  });

  it('auth e identidad nunca pasan al backend (no están en ningún grupo)', () => {
    const { sb } = supabaseGrabador();
    const { pedidor } = backendSimulado({ grupos: { lectura: 'completo' } });
    const d = armarDatos(sb, CON_BACKEND, pedidor);
    expect(MODULOS_CONECTABLES).not.toContain('auth');
    expect(MODULOS_CONECTABLES).not.toContain('identidad');
    expect(Object.keys(d.auth)).toEqual(Object.keys(datosSupabase(sb).auth));
  });

  it('la demostración nunca usa el backend, y una dirección mal escrita lo deja desactivado', () => {
    expect(leerEntorno({ VITE_BACKEND_URL: BACKEND }).backendUrl).toBeUndefined();
    const inst = { VITE_VARIANTE: 'institucional', VITE_SUPABASE_URL: SIN_BACKEND.supabaseUrl };
    const env = { ...inst, VITE_SUPABASE_ANON_KEY: SIN_BACKEND.supabaseAnonKey };
    expect(leerEntorno(env).backendUrl).toBeUndefined();
    expect(leerEntorno({ ...env, VITE_BACKEND_URL: BACKEND + '/' }).backendUrl).toBe(BACKEND);
    expect(
      leerEntorno({ ...env, VITE_BACKEND_URL: 'http://backend.cali.gov.co' }).backendUrl
    ).toBeUndefined();
    for (const malo of [
      'http://backend.cali.gov.co',
      'https://usuario:clave@backend.cali.gov.co',
      'https://backend.cali.gov.co/?a=1',
      'https://backend.cali.gov.co/#x',
      'javascript:alert(1)',
      'backend.cali.gov.co'
    ])
      expect(leerBackendUrl(malo), malo).toBe('');
    for (const bueno of [
      'https://backend.cali.gov.co',
      'https://cali.gov.co:8443/api-entes',
      'http://localhost:8000'
    ])
      expect(leerBackendUrl(bueno), bueno).toBe(bueno);
  });

  it('publicar.yml arma VITE_BACKEND_URL desde configuracion.json (vacía hoy) y la app de prueba no la recibe', () => {
    expect(publicarYml).toContain(
      `export VITE_BACKEND_URL="$(node -p "require('../configuracion.json').backendUrl || ''")"`
    );
    expect(publicarYml).toMatch(/unset [^\n]*VITE_BACKEND_URL/);
  });
});

describe('B-50 (b) · módulo encendido = backend', () => {
  it('lectura y escritura del grupo «lectura» van al backend con el token y sin caché', async () => {
    const s = supabaseGrabador(CON_SESION);
    const ente = {
      id: 7,
      nombre: 'Del backend',
      sigla: 'B',
      tipo: 'X',
      activo: true,
      titularNombre: '',
      titularCargo: ''
    };
    const { pedidor, pedidos } = backendSimulado(
      { grupos: { lectura: 'completo' } },
      {
        'GET /api/v1/catalogos/entes': () => respuesta(200, [ente]),
        'POST /api/v1/catalogos/entes': () => respuesta(201, { id: 8 })
      }
    );
    const d = armarDatos(s.sb, CON_BACKEND, pedidor);
    expect(await d.catalogos.entes()).toEqual([ente]);
    await d.catalogos.guardarEnte({ nombre: 'N', sigla: 'S', tipo: 'T', activo: true });
    const alBackend = pedidos.filter(p => !p.url.endsWith('/interruptor'));
    expect(alBackend.map(p => p.init.method + ' ' + p.url)).toEqual([
      'GET ' + BACKEND + '/api/v1/catalogos/entes',
      'POST ' + BACKEND + '/api/v1/catalogos/entes'
    ]);
    for (const p of alBackend) {
      expect(p.init.headers.Authorization).toBe('Bearer token-de-prueba');
      expect(p.init.cache).toBe('no-store');
      expect(p.init.credentials).toBe('omit'); // validador B-50: sin cookies hacia el backend
      expect(p.url.startsWith(BACKEND + '/api/v1/')).toBe(true); // el token solo va al backend configurado
    }
    expect(JSON.parse(String(alBackend[1]?.init.body))).toEqual({
      nombre: 'N',
      sigla: 'S',
      tipo: 'T',
      activo: true,
      titularNombre: '',
      titularCargo: ''
    });
    expect(s.log.some(l => l.includes('from(["entes"])'))).toBe(false);
    // Un módulo de otro grupo (requerimientos) sigue directo a Supabase
    await d.requerimientos.lista(2026);
    expect(s.log.some(l => l.includes('from(["v_requerimientos"])'))).toBe(true);
  });

  it('sin plantilla (204 del backend) devuelve null, igual que Supabase (validador B-50, H-1)', async () => {
    const s = supabaseGrabador(CON_SESION);
    const docx = new Uint8Array([0x50, 0x4b, 0x03, 0x04]).buffer;
    const { pedidor } = backendSimulado(
      { grupos: { lectura: 'completo' } },
      {
        'GET /api/v1/catalogos/dependencias/3/plantilla': () => respuesta(204, null),
        'GET /api/v1/catalogos/dependencias/4/plantilla': () => ({
          ...respuesta(200, null),
          arrayBuffer: async () => docx
        })
      }
    );
    const d = armarDatos(s.sb, CON_BACKEND, pedidor);
    expect(await d.catalogos.plantillaOficio(3)).toBeNull();
    expect(Array.from((await d.catalogos.plantillaOficio(4)) ?? [])).toEqual([0x50, 0x4b, 0x03, 0x04]);
    expect(s.log.some(l => l.includes('storage'))).toBe(false); // las dos fueron por el backend
  });

  it('modo «solo_lectura» (opción B de P-24): las lecturas al backend, las escrituras directo a Supabase', async () => {
    const s = supabaseGrabador(CON_SESION);
    const { pedidor, pedidos } = backendSimulado(
      { grupos: { lectura: 'solo_lectura' } },
      { 'GET /api/v1/cruces/temas': () => respuesta(200, {}) }
    );
    const d = armarDatos(s.sb, CON_BACKEND, pedidor);
    await d.cruces.temasManuales();
    await d.cruces.guardarTema('k', 'Tema');
    expect(pedidos.filter(p => !p.url.endsWith('/interruptor')).map(p => p.url)).toEqual([
      BACKEND + '/api/v1/cruces/temas'
    ]);
    expect(s.log.some(l => l.includes('from(["tema_manual"]).upsert'))).toBe(true);
  });

  it('un error de negocio del backend (403) se muestra igual, sin volver a Supabase ni apagar el módulo', async () => {
    const s = supabaseGrabador(CON_SESION);
    const { pedidor } = backendSimulado(
      { grupos: { lectura: 'completo' } },
      {
        'PUT /api/v1/directorio/responsables': () =>
          respuesta(403, { detail: 'No tiene permiso para editar el directorio.', codigo: 'sin_permiso' }),
        'GET /api/v1/directorio/responsables': () => respuesta(200, [])
      }
    );
    const d = armarDatos(s.sb, CON_BACKEND, pedidor);
    const r = { organismo: 'O', cargo: 'C', nombre: 'N', telefono: '', correo: '' };
    await expect(d.directorio.guardar(r)).rejects.toMatchObject({ codigo: 'sin_permiso' });
    expect(s.log.some(l => l.includes('from(["directorio"])'))).toBe(false);
    await d.directorio.responsables();
    expect(s.log.some(l => l.includes('from(["directorio"])'))).toBe(false); // sigue encendido
  });

  it('todos los métodos de los 10 módulos tienen implementación por el backend y su ruta existe en openapi.json', async () => {
    const openapi = JSON.parse(openapiTexto) as { paths: Record<string, Record<string, unknown>> };
    const existe = (metodo: string, ruta: string) =>
      Object.entries(openapi.paths).some(
        ([plantilla, ops]) =>
          metodo.toLowerCase() in ops &&
          new RegExp('^' + plantilla.replace(/\{[^}]+\}/g, '[^/]+') + '$').test('/api/v1' + ruta)
      );
    const vistas: string[] = [];
    const cliente: ClienteApi = {
      async pedir<T>(metodo: string, ruta: string) {
        vistas.push(metodo + ' ' + ruta.split('?')[0]);
        return (
          /informes\/buscar/.test(ruta) || (metodo === 'GET' && /entes|planes\/papelera|perfiles/.test(ruta))
            ? []
            : {
                id: 'x',
                hash: 'h',
                url: 'u',
                mensaje: 'm',
                clave: 'c',
                enviados: 0,
                registros: 0,
                kb: 0,
                hallazgos: 0,
                resumen: 'r'
              }
        ) as T;
      }
    };
    const api = datosApi(cliente) as unknown as Record<
      string,
      Record<string, (...a: unknown[]) => Promise<unknown>>
    >;
    const { sb } = supabaseGrabador();
    const directo = datosSupabase(sb) as unknown as Record<string, Record<string, unknown>>;
    const archivo = {
      name: 'a.pdf',
      size: 10,
      arrayBuffer: async () =>
        new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0x25]).buffer
    };
    const req = { id: 'r1', radicado: 'R', vigencia: 2026 };
    const llamadas: Record<string, unknown[]> = {
      plantillaOficio: [3],
      subirPlantillaOficio: [3, archivo],
      guardarEnte: [{ id: 1, nombre: 'n', sigla: 's', tipo: 't', activo: true }],
      guardarDependencia: [{ nombre: 'n', secretarioNombre: '', correo: '', telefono: '', activo: true }],
      guardar: [{ organismo: 'o', cargo: 'c', nombre: 'n', telefono: '', correo: '' }],
      cargarVigencias: [{ vigencias: [2026], archivos: [], corte: '2026-12-01', filas: [] }],
      registrarNotificacion: [{ org: 'o', n: 1 }],
      registrarInforme: [{ alcance: 'a', vigencias: '2026', corte: '', n: 1, huella: 'h' }],
      guardarTema: ['k', 't'],
      guardarRevision: ['k', 'confirmado', ''],
      lista: [2026],
      crear: [
        {
          radicado: 'R',
          vigencia: 2026,
          ente_id: 1,
          dependencia_id: 1,
          asunto: 'a',
          fecha_radicacion: '2026-01-01',
          fecha_limite: '2026-01-10'
        }
      ],
      cerrar: [req, 'O', '2026-01-02', archivo],
      escalar: ['r1', 'correo'],
      corregir: [
        'r1',
        {
          radicado: 'R',
          ente_id: 1,
          dependencia_id: 1,
          asunto: 'a',
          fecha_radicacion: '2026-01-01',
          fecha_limite: '2026-01-10',
          motivo: 'motivo ficticio'
        }
      ],
      reabrir: ['r1', 'motivo ficticio de reapertura'],
      urlSoporte: ['ruta.pdf'],
      gestionar: ['invitar', { correo: 'x@cali.gov.co' }],
      claveTemporal: ['u1'],
      registrarError: ['m', {}],
      urlRespaldo: ['respaldo.json.gz'],
      marcarRevisado: [1],
      eliminar: ['acc', 'a1'],
      eliminarPlan: ['p1'],
      reportar: [
        { id: 'a1', plan_id: 'p1' },
        { fecha_corte: '2026-06-30', cantidad: 1, descripcion: 'd', radicado_orfeo: '' },
        archivo
      ],
      revisar: ['v1', 'validado', ''],
      importar: [{}],
      subirDocumento: [archivo, { plan_id: 'p1', tipo: 'otro' }],
      contenidoDocumento: [{ id: 'd1', path: 'x' }],
      moverDocumento: ['d1', true],
      purgarDocumento: [{ id: 'd1', path: 'x' }],
      resolverProrroga: ['pr1', 'concedida', 'R', '2026-01-01'],
      descargarArchivo: [{ deposito: 'soportes', path: 'x' }],
      enviarFormulacion: ['h1'],
      revisarFormulacion: ['h1', 'validado', ''],
      marcarSia: ['p1', '2026-01-01'],
      cargarPlanFirmado: ['p1', archivo, 'Ordenador Ficticio'],
      buscarInforme: ['CGSC', '1'],
      restaurar: ['5']
    };
    const especiales: Record<string, unknown[]> = {
      'planes.guardar': ['plan', {}, null],
      'cuentas.guardar': [{ id: 'u1', rol: 'enlace', dependencia_id: 1, activo: true }],
      'sistema.guardar': [{ dias_rojo: 5 }]
    };
    for (const modulo of MODULOS_CONECTABLES) {
      for (const [op, f] of Object.entries(directo[modulo] ?? {})) {
        if (typeof f !== 'function') continue;
        const g = api[modulo]?.[op];
        expect(typeof g, `${modulo}.${op} sin implementación por el backend`).toBe('function');
        const antes = vistas.length;
        await g?.(...(especiales[modulo + '.' + op] ?? llamadas[op] ?? []));
        expect(vistas.length, `${modulo}.${op} no llamó al backend`).toBeGreaterThan(antes);
      }
      for (const e of ESCRITURAS[modulo])
        expect(typeof directo[modulo]?.[e], `${modulo}.${e}`).toBe('function');
    }
    // planes.guardar con cada tipo, con y sin id
    for (const tipo of ['plan', 'hall', 'acc', 'pror', 'inf', 'tras'] as const) {
      await (api.planes?.guardar as (...a: unknown[]) => Promise<unknown>)(tipo, {}, null);
      await (api.planes?.guardar as (...a: unknown[]) => Promise<unknown>)(tipo, {}, 'id1');
    }
    for (const tipo of ['hall', 'acc', 'tras']) await api.planes?.eliminar?.(tipo, 'id1');
    const sinRuta = [...new Set(vistas)].filter(v => !existe(v.split(' ')[0] ?? '', v.split(' ')[1] ?? ''));
    expect(sinRuta).toEqual([]);
    expect(Object.keys(GRUPOS)).toEqual(['lectura', 'requerimientos', 'planes', 'sistema_cuentas']);
  });
});

describe('B-50 (c) · si el backend falla, vuelve a Supabase directo y lo registra', () => {
  it('lectura sin respuesta: se repite en Supabase, el módulo se apaga y queda el aviso', async () => {
    const s = supabaseGrabador(CON_SESION);
    let llamadasEntes = 0;
    const { pedidor } = backendSimulado(
      { grupos: { lectura: 'completo' } },
      {
        'GET /api/v1/catalogos/entes': () => {
          llamadasEntes++;
          throw new TypeError('Failed to fetch');
        }
      }
    );
    const d = armarDatos(s.sb, CON_BACKEND, pedidor);
    expect(await d.catalogos.entes()).toEqual([]); // la respuesta (simulada) de Supabase
    expect(s.log.filter(l => l === 'sb.from(["entes"])')).toHaveLength(1);
    const aviso = s.log.find(l => l.includes('rpc(["registrar_error_app"'));
    expect(aviso).toContain('Backend: el módulo catalogos volvió a Supabase directo');
    expect(aviso).toContain('"operacion":"entes"');
    // Apagado en esta pestaña: la siguiente lectura ya no pregunta al backend
    await d.catalogos.entes();
    expect(llamadasEntes).toBe(1);
    expect(s.log.filter(l => l === 'sb.from(["entes"])')).toHaveLength(2);
    expect(s.log.filter(l => l.includes('registrar_error_app'))).toHaveLength(1); // un solo aviso
  });

  it('error 500 en una lectura: Supabase; 503 en una escritura: el backend no la hizo → Supabase', async () => {
    // La cuenta se guarda: la base devuelve la fila cambiada (sin filas sería «no se guardó»)
    const cambio = { rol: 'enlace', dependencia_id: 1, activo: true };
    const s = supabaseGrabador({
      ...CON_SESION,
      [`sb.from(["profiles"]).update(${JSON.stringify([cambio])}).eq(["id","u1"]).select(["id"])`]: {
        data: [{ id: 'u1' }],
        error: null
      }
    });
    const { pedidor } = backendSimulado(
      { grupos: { requerimientos: 'completo', sistema_cuentas: 'completo' } },
      {
        'GET /api/v1/requerimientos': () =>
          respuesta(500, { detail: 'Error interno.', codigo: 'error_interno' }),
        'PATCH /api/v1/cuentas/u1': () => respuesta(503, { detail: 'Servicio no disponible.', codigo: 'red' })
      }
    );
    const d = armarDatos(s.sb, CON_BACKEND, pedidor);
    await d.requerimientos.lista(2026);
    expect(s.log.some(l => l.includes('from(["v_requerimientos"])'))).toBe(true);
    await d.cuentas.guardar({ id: 'u1', ...cambio });
    expect(s.log.some(l => l.includes('from(["profiles"]).update'))).toBe(true);
  });

  it('escritura sin respuesta: NO se repite sola (podría quedar doble); el siguiente intento va a Supabase', async () => {
    const s = supabaseGrabador(CON_SESION);
    const { pedidor } = backendSimulado(
      { grupos: { requerimientos: 'completo' } },
      {
        'POST /api/v1/requerimientos/r1/escalamientos': () => {
          throw new TypeError('Failed to fetch');
        }
      }
    );
    const d = armarDatos(s.sb, CON_BACKEND, pedidor);
    const e = await d.requerimientos.escalar('r1', 'correo').catch((x: unknown) => x);
    expect(e).toBeInstanceOf(ErrorDatos);
    expect(e).toMatchObject({ codigo: 'red', message: MENSAJE_SIN_CONFIRMAR });
    expect(s.log.some(l => l.includes('rpc(["escalar_requerimiento"'))).toBe(false);
    await d.requerimientos.escalar('r1', 'correo');
    expect(s.log.some(l => l.includes('rpc(["escalar_requerimiento"'))).toBe(true);
  });

  it('contrato distinto (422 de validación) o ruta inexistente: el backend no hizo nada → Supabase', async () => {
    const s = supabaseGrabador(CON_SESION);
    const { pedidor } = backendSimulado(
      { grupos: { planes: 'completo' } },
      {
        'POST /api/v1/planes': () =>
          respuesta(422, {
            detail: 'Los datos enviados no son válidos.',
            codigo: 'datos_invalidos',
            errores: [{ campo: 'body.x', tipo: 'extra_forbidden' }]
          })
      }
    );
    const d = armarDatos(s.sb, CON_BACKEND, pedidor);
    await d.planes.guardar('plan', { x: 1 }, null).catch(() => undefined);
    expect(s.log.some(l => l.includes('from(["pm_planes"]).insert'))).toBe(true);
  });

  it('sin sesión no se pregunta al backend ni se apaga el módulo', async () => {
    const s = supabaseGrabador(); // sin sesión
    const { pedidor, pedidos } = backendSimulado({ grupos: { lectura: 'completo' } });
    const d = armarDatos(s.sb, CON_BACKEND, pedidor);
    await d.catalogos.entes();
    expect(pedidos.filter(p => !p.url.endsWith('/interruptor'))).toEqual([]);
    expect(s.log.some(l => l.includes('registrar_error_app'))).toBe(false);
  });

  it('clasificación de respuestas', () => {
    const seguro = (x: unknown) => (x as FalloBackend).seguroReintentar;
    expect(clasificar(401, { detail: 'x' }, false)).toBeInstanceOf(FalloBackend);
    expect(seguro(clasificar(401, { detail: 'x' }, false))).toBe(true);
    expect(seguro(clasificar(503, { detail: 'x', codigo: 'red' }, false))).toBe(true);
    expect(seguro(clasificar(503, null, false))).toBe(false); // de un intermediario: no se sabe si llegó (B-55)
    expect(seguro(clasificar(504, { detail: 'x', codigo: 'red' }, false))).toBe(false);
    expect(seguro(clasificar(413, { detail: 'grande' }, false))).toBe(true);
    expect(seguro(clasificar(404, { detail: 'La dirección solicitada no existe.' }, false))).toBe(true);
    expect(seguro(clasificar(500, { detail: 'x' }, false))).toBe(false);
    expect(seguro(clasificar(500, { detail: 'x' }, true))).toBe(true);
    // B-51: la función del servidor se ejecutó y falló: su texto llega al usuario y el módulo no se apaga
    expect(clasificar(502, { detail: 'Faltan los secretos SMTP', codigo: 'otro' }, false)).toEqual(
      new ErrorDatos('otro', 'Faltan los secretos SMTP')
    );
    expect(clasificar(502, null, false)).toBeInstanceOf(FalloBackend); // el 502 de un proxy sí es una caída
    expect(clasificar(404, { detail: 'El plan no existe.', codigo: 'no_encontrado' }, false)).toMatchObject({
      codigo: 'otro',
      message: 'El plan no existe.'
    });
    expect(
      clasificar(409, { detail: 'Ya existe un registro con esos datos.', codigo: 'conflicto' }, false)
    ).toBeInstanceOf(ErrorDatos);
    expect(
      clasificar(422, { detail: 'La fecha no puede ser futura', codigo: 'datos_invalidos' }, false)
    ).toBeInstanceOf(ErrorDatos);
  });

  it('el interruptor se vuelve a leer al vencer y el apagado por fallo dura el enfriamiento', async () => {
    let t = 0;
    let grupos: unknown = { grupos: { planes: 'completo' } };
    let lecturas = 0;
    const pedidor: Pedidor = async () => {
      lecturas++;
      return respuesta(200, grupos);
    };
    const i = crearInterruptor({
      base: BACKEND,
      pedidor,
      ahora: () => t,
      vigenciaMs: 1000,
      enfriamientoMs: 5000
    });
    expect(await i.modo('planes')).toBe('completo');
    expect(await i.modo('catalogos')).toBeNull();
    grupos = { grupos: {} }; // se apaga en el servidor
    t = 999;
    expect(await i.modo('planes')).toBe('completo'); // todavía vigente
    t = 1000;
    expect(await i.modo('planes')).toBeNull(); // apagado sin publicar
    expect(lecturas).toBe(2);
    grupos = { grupos: { planes: 'completo' } };
    t = 2000;
    i.apagarPorFallo('planes');
    expect(await i.modo('planes')).toBeNull();
    t = 7001;
    expect(await i.modo('planes')).toBe('completo');
  });

  it('B-51: últimas cargas y descargas responden como Supabase ante cada negativa del backend', async () => {
    let r: RespuestaHttp = respuesta(200, null);
    const usos: string[] = [];
    const d = datosApi(
      crearClienteApi(
        BACKEND,
        async () => 'token-ficticio',
        async (url, init) => {
          if (url.endsWith('/contenido')) usos.push(JSON.parse(String(init.body)).uso);
          return r;
        }
      )
    );
    expect(await d.sistema.ultimasCargas()).toBeNull(); // falta el script 16
    r = respuesta(403, { detail: 'Su rol no tiene permiso para esta operación.', codigo: 'sin_permiso' });
    expect(await d.sistema.ultimasCargas()).toEqual([]); // la RLS devuelve la lista vacía
    const it0 = { deposito: 'soportes', path: 'a.pdf', nombre: '', sha256: '', origen: '' } as const;
    await expect(d.planes.descargarArchivo(it0)).rejects.toThrow('Su rol no tiene permiso'); // detiene el ZIP
    expect(await d.planes.descargarArchivo(it0, 'verificacion')).toBeNull();
    r = respuesta(404, {
      detail: 'El archivo no existe o no tiene permiso para verlo',
      codigo: 'no_encontrado'
    });
    expect(await d.planes.descargarArchivo(it0)).toBeNull(); // FALTA en el manifiesto
    expect(usos).toEqual(['descarga', 'verificacion', 'descarga']);
  });

  it('AD-34: los textos, los nombres y las rutas de archivo van en el cuerpo; la dirección queda limpia', async () => {
    const pedidos: Pedido[] = [];
    const d = datosApi(
      crearClienteApi(
        BACKEND,
        async () => 'token-ficticio',
        async (url, init) => {
          pedidos.push({ url, init });
          return respuesta(200, /buscar/.test(url) ? [] : { id: 'x', hash: 'h', url: 'u' });
        }
      )
    );
    const pdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x0a, 0xff, 0x00]);
    const archivo = { name: 'Ana Pérez.pdf', size: pdf.length, arrayBuffer: async () => pdf.slice().buffer };
    const accion = { id: 'a1', plan_id: 'p1' };
    const avance = {
      fecha_corte: '2026-06-30',
      cantidad: 1,
      descripcion: 'Línea 1\nAna',
      radicado_orfeo: ''
    };
    type Suelto = (...a: unknown[]) => Promise<unknown>;
    await (d.requerimientos.cerrar as Suelto)({ id: 'r1' }, '2026 01', '2026-01-02', archivo);
    await (d.requerimientos.urlSoporte as Suelto)('2026/R_1.pdf');
    await (d.planes.reportar as Suelto)(accion, avance, archivo);
    await (d.planes.reportar as Suelto)(accion, avance, null);
    await (d.planes.subirDocumento as Suelto)(archivo, {
      tipo: 'informe_final',
      plan_id: 'p1',
      requerimiento_id: 'r9',
      radicado_orfeo: '77',
      observaciones: 'Ana'
    });
    await (d.planes.cargarPlanFirmado as Suelto)('p1', archivo, 'Ana Pérez');
    await d.planes.buscarInforme('Contraloría', '12');
    await (d.planes.descargarArchivo as Suelto)({ deposito: 'soportes', path: 'pm/Ana.pdf' });
    expect(pedidos.map(p => p.init.method + p.url.replace(BACKEND + '/api/v1', ' '))).toEqual([
      'POST /requerimientos/r1/cierre',
      'POST /requerimientos/soportes/enlace',
      'POST /planes/acciones/a1/avances',
      'POST /planes/acciones/a1/avances',
      'POST /planes/documentos',
      'POST /planes/p1/plan-firmado',
      'POST /planes/informes/buscar',
      'POST /planes/archivos/contenido'
    ]);
    const utf8 = (b: Uint8Array) =>
      decodeURIComponent(Array.from(b, x => '%' + x.toString(16).padStart(2, '0')).join(''));
    const partes = (p: Pedido | undefined) => {
      const b = new Uint8Array(p?.init.body as ArrayBuffer);
      const fin = b.indexOf(0x0a);
      return { datos: JSON.parse(utf8(b.slice(0, fin))), archivo: [...b.slice(fin + 1)] };
    };
    const tipo_archivo = 'application/pdf';
    expect(pedidos[0]?.init.headers['Content-Type']).toBe(TIPO_DATOS_Y_ARCHIVO);
    expect(partes(pedidos[0])).toEqual({
      datos: { orfeo: '2026 01', fecha: '2026-01-02', tipo_archivo },
      archivo: [...pdf]
    });
    expect(partes(pedidos[2])).toEqual({
      datos: { ...avance, cantidad: '1', tipo_archivo },
      archivo: [...pdf]
    });
    expect(partes(pedidos[3])).toEqual({
      datos: { ...avance, cantidad: '1', tipo_archivo: '' },
      archivo: []
    });
    expect(partes(pedidos[4])).toEqual({
      datos: {
        nombre: 'Ana Pérez.pdf',
        tipo: 'informe_final',
        plan_id: 'p1',
        requerimiento_id: 'r9',
        radicado_orfeo: '77',
        observaciones: 'Ana'
      },
      archivo: [...pdf]
    });
    expect(partes(pedidos[5]).datos).toEqual({ ordenador_gasto: 'Ana Pérez', tipo_archivo });
  });

  it('AD-34: un POST que solo lee se puede repetir en Supabase si el backend falla, como un GET', async () => {
    const d = datosApi(
      crearClienteApi(
        BACKEND,
        async () => 'token-ficticio',
        async () => respuesta(500, null)
      )
    );
    const it0 = { deposito: 'soportes', path: 'a.pdf', nombre: '', sha256: '', origen: '' } as const;
    const fallas = await Promise.all(
      [
        d.requerimientos.urlSoporte('2026/a.pdf'),
        d.planes.buscarInforme('x', '1'),
        d.planes.descargarArchivo(it0),
        d.requerimientos.escalar('r1', 'correo') // una escritura: no se sabe si quedó hecha
      ].map(p => p.catch((e: unknown) => e))
    );
    expect(fallas.every(e => e instanceof FalloBackend)).toBe(true);
    expect(fallas.map(e => (e as FalloBackend).seguroReintentar)).toEqual([true, true, true, false]);
  });

  it('AD-40: cada tipo de registro de planes se guarda y se borra en SU ruta', async () => {
    const vistas: string[] = [];
    const d = datosApi(
      crearClienteApi(
        BACKEND,
        async () => 'token-ficticio',
        async (url, init) => {
          vistas.push(init.method + url.replace(BACKEND + '/api/v1/planes', ' '));
          return respuesta(200, { id: 'n' });
        }
      )
    );
    for (const tipo of ['plan', 'hall', 'acc', 'tras'] as const) {
      await d.planes.guardar(tipo, {}, null);
      await d.planes.guardar(tipo, {}, 'x1');
      await (tipo === 'plan' ? d.planes.eliminarPlan('x1') : d.planes.eliminar(tipo, 'x1'));
    }
    expect(vistas).toEqual(
      ['', '/hallazgos', '/acciones', '/traslados'].flatMap(r => [
        `POST ${r}`,
        `PUT ${r}/x1`,
        `DELETE ${r}/x1`
      ])
    );
  });

  it('script 60: con motivo, plan, hallazgo y acción se eliminan con POST …/eliminacion y el motivo en el cuerpo', async () => {
    const vistas: string[] = [];
    const d = datosApi(
      crearClienteApi(
        BACKEND,
        async () => 'token-ficticio',
        async (url, init) => {
          vistas.push(
            `${init.method}${url.replace(BACKEND + '/api/v1/planes', ' ')} ${String(init.body ?? '')}`
          );
          return respuesta(204, null);
        }
      )
    );
    const motivo = 'Registro ficticio creado por error';
    await d.planes.eliminarPlan('x1', motivo);
    await d.planes.eliminar('hall', 'x2', motivo);
    await d.planes.eliminar('acc', 'x3', motivo);
    await d.planes.eliminar('tras', 'x4', motivo);
    const cuerpo = JSON.stringify({ motivo });
    expect(vistas).toEqual([
      `POST /x1/eliminacion ${cuerpo}`,
      `POST /hallazgos/x2/eliminacion ${cuerpo}`,
      `POST /acciones/x3/eliminacion ${cuerpo}`,
      'DELETE /traslados/x4 '
    ]);
  });

  it('completar la dependencia de un hallazgo validado: por el backend viaja solo ese campo y se muestra su mensaje', async () => {
    const vistas: unknown[] = [];
    let cuerpo: [number, unknown] = [200, { id: 'h1' }];
    const d = datosApi(
      crearClienteApi(
        BACKEND,
        async () => 'token-ficticio',
        async (url, init) => {
          vistas.push([init.method, url.replace(BACKEND, ''), JSON.parse(String(init.body))]);
          return respuesta(...cuerpo);
        }
      )
    );
    await d.planes.guardar('hall', { dependencia_id: 21 }, 'h1');
    expect(vistas).toEqual([['PUT', '/api/v1/planes/hallazgos/h1', { dependencia_id: 21 }]]);
    cuerpo = [422, { codigo: 'otro', detail: 'MENSAJE DE LA BASE' }];
    await expect(d.planes.guardar('hall', { dependencia_id: 21 }, 'h1')).rejects.toThrow(
      'MENSAJE DE LA BASE'
    );
  });

  it('AD-36: un 429 se muestra, NO se repite en Supabase, no apaga el módulo y no parece una lista vacía', async () => {
    const s = supabaseGrabador(CON_SESION);
    const texto =
      'Se hicieron demasiadas solicitudes en muy poco tiempo. Esta no se realizó: espere 4 segundos y vuelva a intentarlo.';
    const frenado = () => respuesta(429, { detail: texto, codigo: 'demasiadas_solicitudes' });
    const { pedidor, pedidos } = backendSimulado(
      {
        grupos: {
          lectura: 'completo',
          requerimientos: 'completo',
          planes: 'completo',
          sistema_cuentas: 'completo'
        }
      },
      {
        'POST /api/v1/requerimientos/r1/escalamientos': frenado,
        'GET /api/v1/actividad/notificaciones': frenado,
        'GET /api/v1/sistema/cargas': frenado,
        'POST /api/v1/planes/archivos/contenido': frenado,
        'POST /api/v1/sistema/errores': frenado
      }
    );
    const d = armarDatos(s.sb, CON_BACKEND, pedidor);
    const it0 = { deposito: 'soportes', path: 'a.pdf', nombre: '', sha256: '', origen: '' } as const;
    const casos = [
      () => d.requerimientos.escalar('r1', 'correo'),
      () => d.actividad.notificaciones(),
      () => d.sistema.ultimasCargas(),
      () => d.planes.descargarArchivo(it0),
      () => d.planes.descargarArchivo(it0, 'verificacion')
    ];
    for (const caso of casos) {
      const e = await caso().catch((x: unknown) => x);
      expect(e).toBeInstanceOf(ErrorDemasiadas);
      expect((e as Error).message).toBe(texto);
    }
    await d.sistema.registrarError('m', {}); // registrar un error nunca interrumpe
    expect(s.log.filter(l => /from\(|rpc\(|storage/.test(l))).toEqual([]); // nada fue a Supabase
    const antes = pedidos.length;
    await d.requerimientos.escalar('r1', 'correo').catch(() => undefined);
    expect(pedidos.length).toBe(antes + 1); // el módulo sigue en el backend
  });

  it('el cliente sin sesión ni backend no inventa respuestas', async () => {
    const c = crearClienteApi(
      BACKEND,
      async () => null,
      async () => respuesta(200, {})
    );
    await expect(c.pedir('GET', '/catalogos/entes')).rejects.toMatchObject({
      apagaModulo: false,
      seguroReintentar: true
    });
  });
});
