// «Reabrir requerimiento» (decisión de Erika del 27-dic-2026; script 63): revisiones de la ventana, demostración con las
// reglas de la base, Supabase simulado (reabrir_requerimiento) y la ruta del backend. Solo datos ficticios.
import { describe, expect, it } from 'vitest';
import { crearDatos } from '../src/datos/index';
import { CLAVE_DEMO, CODIGO_DEMO } from '../src/datos/demo';
import { datosSupabase } from '../src/datos/supabase';
import { datosApi } from '../src/datos/api';
import { crearClienteApi } from '../src/datos/api/cliente';
import { MOTIVO_REAPERTURA, validarReapertura } from '../src/dominio/requerimientos';

const MOTIVO = 'Se cerró con el ORFEO de otro requerimiento';

describe('validarReapertura', () => {
  it('pide el motivo (10 a 1000, sin contar espacios) y que esté cerrado, en el orden de la base', () => {
    const cerrado = { estado: 'cerrado' as const };
    expect(validarReapertura(MOTIVO, cerrado)).toBeNull();
    expect(validarReapertura('', cerrado)).toBe('Escriba el motivo de la reapertura (mínimo 10 caracteres).');
    expect(validarReapertura('   corto   ', cerrado)).toBe(
      'Escriba el motivo de la reapertura (mínimo 10 caracteres).'
    );
    expect(validarReapertura('123456789', cerrado)).toBe(
      'Escriba el motivo de la reapertura (mínimo 10 caracteres).'
    );
    expect(validarReapertura('1234567890', cerrado)).toBeNull();
    expect(validarReapertura('x'.repeat(1000), cerrado)).toBeNull();
    expect(validarReapertura('  ' + 'x'.repeat(1000) + '  ', cerrado)).toBeNull();
    expect(validarReapertura('x'.repeat(1001), cerrado)).toBe(
      'El motivo de la reapertura admite hasta 1000 caracteres.'
    );
    expect(validarReapertura(MOTIVO, { estado: 'abierto' })).toBe(
      'Este requerimiento no está cerrado: no hay nada que reabrir.'
    );
    // El motivo se revisa antes que el estado, como reabrir_requerimiento en la base
    expect(validarReapertura('', { estado: 'abierto' })).toBe(
      'Escriba el motivo de la reapertura (mínimo 10 caracteres).'
    );
    expect(MOTIVO_REAPERTURA).toEqual({ minimo: 10, maximo: 1000 });
  });
});

const Y = new Date().getFullYear();
const demo = () => crearDatos({ variante: 'demo', supabaseUrl: '', supabaseAnonKey: '' });

describe('reabrir · demostración (mismas reglas que la base)', () => {
  it('solo el Super administrador con código reabre; queda abierto, sin PDF y en la auditoría con el antes', async () => {
    const a = demo();
    await a.auth.ingresar('admin.demo@cali.gov.co', CLAVE_DEMO);
    const cerrado = (await a.requerimientos.lista(Y - 1)).find(r => r.estado === 'cerrado');
    expect(cerrado).toBeDefined();
    const id = cerrado?.id ?? '';
    const orfeo = cerrado?.orfeo_salida;
    // Sin el código de verificación (aal1) no
    await expect(a.requerimientos.reabrir(id, MOTIVO)).rejects.toThrow('Solo el Super administrador reabre');
    await a.auth.verificarCodigo(CODIGO_DEMO);
    await expect(a.requerimientos.reabrir(id, 'corto')).rejects.toThrow('Escriba el motivo de la reapertura');
    await expect(a.requerimientos.reabrir('no-existe', MOTIVO)).rejects.toThrow(
      'No existe el requerimiento que quiere reabrir.'
    );
    await a.requerimientos.reabrir(id, '  ' + MOTIVO + '  ');
    const abierto = (await a.requerimientos.lista(Y - 1)).find(r => r.id === id);
    expect(abierto).toMatchObject({
      estado: 'abierto',
      orfeo_salida: null,
      fecha_cierre: null,
      soporte_path: null,
      soporte_hash: null
    });
    await expect(a.requerimientos.reabrir(id, MOTIVO)).rejects.toThrow('no está cerrado');
    const evento = (await a.auditoria.eventos()).find(
      x => x.tabla === 'requerimientos' && x.accion === 'UPDATE' && x.registro_id === id
    );
    expect(evento?.cambios).toMatchObject({
      estado: { de: 'cerrado', a: 'abierto' },
      orfeo_salida: { de: orfeo, a: null },
      reapertura_motivo: { de: null, a: MOTIVO }
    });

    const e = demo();
    await e.auth.ingresar('enlace.demo@cali.gov.co', CLAVE_DEMO);
    await expect(e.requerimientos.reabrir(id, MOTIVO)).rejects.toThrow('Solo el Super administrador reabre');
  });
});

describe('reabrir · Supabase simulado', () => {
  function cliente(error?: { message: string; code?: string }) {
    const llamadas: { f: string; a: Record<string, unknown> }[] = [];
    const sb = {
      rpc: (f: string, a: Record<string, unknown>) => {
        llamadas.push({ f, a });
        return Promise.resolve({ error: error ?? null });
      }
    };
    return {
      r: datosSupabase(sb as unknown as Parameters<typeof datosSupabase>[0]).requerimientos,
      llamadas
    };
  }

  it('llama a reabrir_requerimiento con el id y el motivo sin espacios a los lados', async () => {
    const x = cliente();
    await x.r.reabrir('u1', '  ' + MOTIVO + ' ');
    expect(x.llamadas).toEqual([{ f: 'reabrir_requerimiento', a: { p_id: 'u1', p_motivo: MOTIVO } }]);
  });

  it('sin el script 63 avisa qué falta; el texto de la base llega tal cual', async () => {
    await expect(
      cliente({ code: 'PGRST202', message: 'Could not find the function' }).r.reabrir('u1', MOTIVO)
    ).rejects.toThrow('Falta ejecutar en Supabase el script supabase/63_reabrir_requerimiento.sql');
    await expect(
      cliente({
        code: 'P0001',
        message: 'Este requerimiento no está cerrado: no hay nada que reabrir.'
      }).r.reabrir('u1', MOTIVO)
    ).rejects.toThrow('Este requerimiento no está cerrado: no hay nada que reabrir.');
  });
});

describe('reabrir · backend', () => {
  it('POST /requerimientos/{id}/reapertura con el motivo', async () => {
    const vistas: string[] = [];
    const BACKEND = 'https://backend.ficticio.test';
    const d = datosApi(
      crearClienteApi(
        BACKEND,
        async () => 'token-ficticio',
        async (url, init) => {
          vistas.push(`${init.method} ${url.replace(BACKEND + '/api/v1', '')} ${String(init.body ?? '')}`);
          return {
            ok: true,
            status: 204,
            json: async () => null,
            arrayBuffer: async () => new ArrayBuffer(0)
          };
        }
      )
    );
    await d.requerimientos.reabrir('r1', MOTIVO);
    expect(vistas).toEqual(['POST /requerimientos/r1/reapertura ' + JSON.stringify({ motivo: MOTIVO })]);
  });
});
