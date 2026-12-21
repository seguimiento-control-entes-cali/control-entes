// @vitest-environment jsdom
// salir('local') con el cliente REAL de supabase-js y la red simulada: la sesión se borra del navegador siempre, también
// sin conexión y con el token vencido (equipo suspendido o navegador reabierto).
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { crearClienteSupabase, datosSupabase } from './index';

const URL_BASE = 'https://ejemplo.supabase.co';
const CLAVE = 'sb-ejemplo-auth-token';
const b64 = (o: unknown) =>
  btoa(JSON.stringify(o)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');

function guardarSesion(venceEnSegundos: number): string {
  const exp = Math.floor(Date.now() / 1000) + venceEnSegundos;
  const token = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'u1', exp, aal: 'aal1' })}.firmaabc`;
  localStorage.setItem(
    CLAVE,
    JSON.stringify({
      access_token: token,
      refresh_token: 'renovacion-ficticia',
      expires_at: exp,
      expires_in: venceEnSegundos,
      token_type: 'bearer',
      user: { id: 'u1', email: 'u@ficticio.test', factors: [] }
    })
  );
  return token;
}
const pedidos: { url: string; cabeceras: Headers }[] = [];
let responder: (url: string) => Promise<Response>;

beforeEach(() => {
  localStorage.clear();
  pedidos.length = 0;
  vi.stubGlobal('fetch', (url: string | URL | Request, init?: RequestInit) => {
    pedidos.push({ url: String(url), cabeceras: new Headers(init?.headers) });
    return responder(String(url));
  });
});
afterEach(() => vi.unstubAllGlobals());

it('con red: borra la sesión del navegador y avisa al servidor solo por esta sesión', async () => {
  responder = async () => new Response(null, { status: 204 });
  const token = guardarSesion(3600);
  const sb = crearClienteSupabase(URL_BASE, 'sb_publishable_x');
  const d = datosSupabase(sb);
  expect((await d.auth.sesionActual())?.usuarioId).toBe('u1');
  await d.auth.salir('local');
  expect(localStorage.getItem(CLAVE)).toBeNull();
  expect(await d.auth.sesionActual()).toBeNull();
  const salida = pedidos.filter(p => p.url.includes('/logout'));
  expect(salida.map(p => p.url)).toEqual([`${URL_BASE}/auth/v1/logout?scope=local`]);
  expect(salida[0]?.cabeceras.get('Authorization')).toBe(`Bearer ${token}`);
});

it.each([
  ['vigente', 3600],
  ['vencido', -3600]
])('sin red y con el token %s: la borra de inmediato, sin esperar los reintentos', async (_n, vence) => {
  responder = () => Promise.reject(new TypeError('Failed to fetch'));
  guardarSesion(vence);
  const d = datosSupabase(crearClienteSupabase(URL_BASE, 'sb_publishable_x'));
  const inicio = performance.now();
  await d.auth.salir('local');
  expect(performance.now() - inicio).toBeLessThan(1000);
  expect(localStorage.getItem(CLAVE)).toBeNull();
});

it('una renovación que estaba en camino no revive la sesión', async () => {
  // Todas las renovaciones pedidas esperan (también las de los clientes de las pruebas anteriores) hasta soltarlas
  let soltar = (): void => undefined;
  const suelta = new Promise<void>(r => (soltar = r));
  responder = async url => {
    if (!url.includes('/token')) return new Response(null, { status: 204 });
    await suelta;
    const cuerpo = {
      access_token: 'a.b.c',
      refresh_token: 'nueva',
      expires_in: 3600,
      token_type: 'bearer',
      user: { id: 'u1' }
    };
    return new Response(JSON.stringify(cuerpo), { headers: { 'Content-Type': 'application/json' } });
  };
  guardarSesion(-3600);
  const d = datosSupabase(crearClienteSupabase(URL_BASE, 'sb_publishable_x'));
  await vi.waitFor(() => expect(pedidos.some(p => p.url.includes('/token'))).toBe(true));
  await new Promise(r => setTimeout(r, 50));
  await d.auth.salir('local');
  soltar();
  expect(await d.auth.sesionActual()).toBeNull();
  expect(localStorage.getItem(CLAVE)).toBeNull();
});

it('sin alcance, «Salir» sigue igual que siempre: todas las sesiones de la cuenta', async () => {
  responder = async () => new Response(null, { status: 204 });
  guardarSesion(3600);
  const d = datosSupabase(crearClienteSupabase(URL_BASE, 'sb_publishable_x'));
  await d.auth.salir();
  expect(pedidos.filter(p => p.url.includes('/logout')).map(p => p.url)).toEqual([
    `${URL_BASE}/auth/v1/logout?scope=global`
  ]);
  expect(localStorage.getItem(CLAVE)).toBeNull();
});
