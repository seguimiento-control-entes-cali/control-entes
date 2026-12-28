// «Corregir requerimiento» (falla 9 de la revisión por rol; script 62): revisiones de la ventana, demostración con
// las reglas de la base, Supabase simulado (corregir_requerimiento) y la ruta del backend. Solo datos ficticios.
import { describe, expect, it } from 'vitest';
import { crearDatos } from '../src/datos/index';
import { CLAVE_DEMO, CODIGO_DEMO } from '../src/datos/demo';
import { datosSupabase } from '../src/datos/supabase';
import { datosApi } from '../src/datos/api';
import { crearClienteApi } from '../src/datos/api/cliente';
import {
  MENSAJE_DEL_EXCEL,
  validarCorreccion,
  type CorreccionRequerimiento
} from '../src/dominio/requerimientos';

const ANTES = {
  radicado: '2026EE004812',
  vigencia: 2026,
  ente_id: 1,
  dependencia_id: 2,
  asunto: 'Asunto ficticio',
  fecha_radicacion: '2026-10-01',
  fecha_limite: '2026-10-20'
};
const pedida = (cambios: Partial<CorreccionRequerimiento> = {}): CorreccionRequerimiento => ({
  radicado: ANTES.radicado,
  ente_id: ANTES.ente_id,
  dependencia_id: ANTES.dependencia_id,
  asunto: ANTES.asunto,
  fecha_radicacion: ANTES.fecha_radicacion,
  fecha_limite: ANTES.fecha_limite,
  motivo: 'Se registró con el ente equivocado',
  ...cambios
});

describe('validarCorreccion', () => {
  it('acepta un cambio con motivo y rechaza en este orden: Excel, formato, fechas, sin cambios y motivo', () => {
    expect(validarCorreccion(pedida({ ente_id: 3 }), ANTES)).toBeNull();
    expect(validarCorreccion(pedida({ ente_id: 3 }), { ...ANTES, radicado: 'CGR 123' })).toBe(
      MENSAJE_DEL_EXCEL
    );
    expect(validarCorreccion(pedida({ radicado: 'malo' }), ANTES)).toMatch(/^Radicado inválido/);
    expect(validarCorreccion(pedida({ fecha_limite: '2026-09-30' }), ANTES)).toBe(
      'La fecha límite no puede ser anterior a la radicación'
    );
    expect(validarCorreccion(pedida(), ANTES)).toBe('No hay cambios para guardar.');
    expect(
      validarCorreccion(pedida({ radicado: ' 2026ee004812 ', asunto: ' Asunto ficticio ' }), ANTES)
    ).toBe('No hay cambios para guardar.');
    expect(validarCorreccion(pedida({ ente_id: 3, motivo: '  corto  ' }), ANTES)).toBe(
      'Escriba el motivo de la corrección (mínimo 10 caracteres).'
    );
    expect(validarCorreccion(pedida({ ente_id: 3, motivo: 'x'.repeat(1001) }), ANTES)).toBe(
      'El motivo de la corrección admite hasta 1000 caracteres.'
    );
    expect(validarCorreccion(pedida({ ente_id: 3, motivo: 'x'.repeat(1000) }), ANTES)).toBeNull();
  });
});

const Y = new Date().getFullYear();
const demo = () => crearDatos({ variante: 'demo', supabaseUrl: '', supabaseAnonKey: '' });
const NUEVO = {
  radicado: `${Y}EE900101`,
  vigencia: Y,
  ente_id: 1,
  dependencia_id: 21,
  asunto: 'Prueba de corrección',
  fecha_radicacion: `${Y}-01-10`,
  fecha_limite: `${Y}-01-24`
};
const deNuevo = (cambios: Partial<CorreccionRequerimiento>): CorreccionRequerimiento => ({
  radicado: NUEVO.radicado,
  ente_id: NUEVO.ente_id,
  dependencia_id: NUEVO.dependencia_id,
  asunto: NUEVO.asunto,
  fecha_radicacion: NUEVO.fecha_radicacion,
  fecha_limite: NUEVO.fecha_limite,
  motivo: 'Se registró con el ente equivocado',
  ...cambios
});

describe('corregir · demostración (mismas reglas que la base)', () => {
  it('solo el Super administrador con código corrige; queda en la auditoría con antes, después y motivo', async () => {
    const e = demo();
    await e.auth.ingresar('enlace.demo@cali.gov.co', CLAVE_DEMO);
    await e.requerimientos.crear(NUEVO);
    const creado = (await e.requerimientos.lista(Y)).find(r => r.radicado === NUEVO.radicado);
    expect(creado).toBeDefined();
    const id = creado?.id ?? '';
    await expect(e.requerimientos.corregir(id, deNuevo({ ente_id: 2 }))).rejects.toThrow(
      'Solo el Super administrador corrige'
    );

    const a = demo();
    await a.auth.ingresar('admin.demo@cali.gov.co', CLAVE_DEMO);
    // Sin el código de verificación (aal1) tampoco
    await expect(a.requerimientos.corregir(id, deNuevo({ ente_id: 2 }))).rejects.toThrow(
      'Solo el Super administrador corrige'
    );
    await a.auth.verificarCodigo(CODIGO_DEMO);
    await a.requerimientos.crear(NUEVO);
    const delAdmin = (await a.requerimientos.lista(Y)).find(r => r.radicado === NUEVO.radicado)?.id ?? '';
    await expect(a.requerimientos.corregir(delAdmin, deNuevo({}))).rejects.toThrow(
      'No hay cambios para guardar.'
    );
    await expect(
      a.requerimientos.corregir(delAdmin, deNuevo({ ente_id: 2, motivo: 'corto' }))
    ).rejects.toThrow('Escriba el motivo');
    await a.requerimientos.corregir(delAdmin, deNuevo({ ente_id: 2, asunto: 'Asunto corregido' }));
    const corregido = (await a.requerimientos.lista(Y)).find(r => r.id === delAdmin);
    expect(corregido).toMatchObject({ ente_id: 2, asunto: 'Asunto corregido', estado: 'abierto' });
    const evento = (await a.auditoria.eventos()).find(
      x => x.tabla === 'requerimientos' && x.accion === 'UPDATE' && x.registro_id === delAdmin
    );
    expect(evento?.cambios).toMatchObject({
      ente_id: { de: 1, a: 2 },
      correccion_motivo: { de: null, a: 'Se registró con el ente equivocado' }
    });
  });
});

describe('corregir · Supabase simulado', () => {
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

  it('llama a corregir_requerimiento con los datos limpios y el motivo', async () => {
    const x = cliente();
    await x.r.corregir(
      'u1',
      pedida({ radicado: ' 2026ee004813 ', asunto: ' Nuevo asunto ', motivo: '  motivo 12345 ' })
    );
    expect(x.llamadas).toEqual([
      {
        f: 'corregir_requerimiento',
        a: {
          p_id: 'u1',
          p_radicado: '2026EE004813',
          p_ente_id: 1,
          p_dependencia_id: 2,
          p_asunto: 'Nuevo asunto',
          p_fecha_radicacion: '2026-10-01',
          p_fecha_limite: '2026-10-20',
          p_motivo: 'motivo 12345'
        }
      }
    ]);
  });

  it('sin el script 62 avisa qué falta; el texto de la base llega tal cual', async () => {
    await expect(
      cliente({ code: 'PGRST202', message: 'Could not find the function' }).r.corregir('u1', pedida())
    ).rejects.toThrow('Falta ejecutar en Supabase el script supabase/62_corregir_requerimiento.sql');
    await expect(
      cliente({
        code: 'P0001',
        message: 'Ya hay otro requerimiento registrado con el radicado 2026EE004813.'
      }).r.corregir('u1', pedida())
    ).rejects.toThrow('Ya hay otro requerimiento registrado con el radicado 2026EE004813.');
  });
});

describe('corregir · backend', () => {
  it('POST /requerimientos/{id}/correccion con los siete datos y el motivo', async () => {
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
    await d.requerimientos.corregir('r1', pedida({ ente_id: 3 }));
    expect(vistas).toEqual([
      'POST /requerimientos/r1/correccion ' +
        JSON.stringify({
          radicado: '2026EE004812',
          ente_id: 3,
          dependencia_id: 2,
          asunto: 'Asunto ficticio',
          fecha_radicacion: '2026-10-01',
          fecha_limite: '2026-10-20',
          motivo: 'Se registró con el ente equivocado'
        })
    ]);
  });
});
