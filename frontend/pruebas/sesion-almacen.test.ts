// Dónde vive la sesión y cómo se cierra (config/sesion.ts, datos/index.ts, datos/supabase/index.ts). Sin red.
import { describe, expect, it } from 'vitest';
import { crearClienteSupabase, datosSupabase } from '../src/datos/supabase';
import { almacenSesion } from '../src/datos/index';
import { ALMACEN_SESION } from '../src/config/sesion';

const URL_PRUEBA = 'https://abcdefghijklmnopqrst.supabase.co'; // proyecto inventado
const CLAVE = 'sb_publishable_EJEMPLOinventado0123';

function memoria() {
  const m = new Map<string, string>();
  return {
    datos: m,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k)
  };
}

describe('sesión · almacén', () => {
  it('hoy se queda en localStorage (decisión pendiente de Erika); con «pestana» usa sessionStorage', () => {
    expect(ALMACEN_SESION).toBe('local');
    const pestana = memoria();
    expect(almacenSesion('local', () => pestana)).toBeUndefined();
    expect(almacenSesion('pestana', () => pestana)).toBe(pestana);
    // navegador que bloquea el almacenamiento: se usa el de siempre, sin romper el arranque
    expect(
      almacenSesion('pestana', () => {
        throw new Error('SecurityError');
      })
    ).toBeUndefined();
  });

  it('el cliente guarda la sesión en el almacén indicado', async () => {
    const m = memoria();
    const sb = crearClienteSupabase(URL_PRUEBA, CLAVE, m);
    // Una sesión inventada que no vence pronto: supabase-js la escribe en el almacén elegido
    const ahora = Math.floor(Date.now() / 1000);
    const usuario = { id: '00000000-0000-0000-0000-000000000001', aud: 'authenticated', app_metadata: {} };
    await (sb.auth as unknown as { _saveSession(s: unknown): Promise<void> })._saveSession({
      access_token: 'a',
      refresh_token: 'r',
      expires_in: 3600,
      expires_at: ahora + 3600,
      token_type: 'bearer',
      user: { ...usuario, user_metadata: {}, created_at: '' }
    });
    expect([...m.datos.keys()]).toContain('sb-abcdefghijklmnopqrst-auth-token');
  });
});

describe('sesión · salir', () => {
  const conSignOut = () => {
    const llamadas: unknown[] = [];
    const sb = {
      auth: {
        signOut: async (...a: unknown[]) => {
          llamadas.push(a);
          return { error: null };
        }
      }
    };
    return { auth: datosSupabase(sb as unknown as Parameters<typeof datosSupabase>[0]).auth, llamadas };
  };
  it('el botón «Salir» llama a signOut como siempre (sin opciones)', async () => {
    const { auth, llamadas } = conSignOut();
    await auth.salir();
    expect(llamadas).toEqual([[]]);
  });
  it('el cierre por inactividad cierra solo esta sesión (scope local)', async () => {
    const { auth, llamadas } = conSignOut();
    await auth.salir('local');
    expect(llamadas).toEqual([[{ scope: 'local' }]]);
  });
});
