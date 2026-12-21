// Ediciones a la vez en planes (falla 10 del 20-dic-2026): antes la última escritura ganaba sin aviso. Ahora el
// formulario envía el updated_at que tenía el registro al abrirse; Supabase solo actualiza si sigue igual y, si otra
// persona lo cambió, se avisa sin guardar. Supabase simulado con una fila y su updated_at (pm_touch lo renueva).
import { describe, expect, it } from 'vitest';
import { MENSAJE_CONFLICTO } from '../src/datos/contratos';
import { datosSupabase } from '../src/datos/supabase';

const V1 = '2026-12-01T15:00:00.123456+00:00';
const V2 = '2026-12-01T15:05:00.654321+00:00';

function simulado(visible = true) {
  const fila: Record<string, unknown> = { id: 'a-1', updated_at: V1, accion: 'Original' };
  const log: string[] = [];
  const sb = {
    from: (t: string) => {
      let cambio: Record<string, unknown> | null = null;
      const filtros: [string, string][] = [];
      const cumple = () => visible && filtros.every(([c, v]) => String(fila[c]) === v);
      const q = {
        update(o: Record<string, unknown>) {
          cambio = o;
          return q;
        },
        eq(c: string, v: string) {
          filtros.push([c, v]);
          return q;
        },
        filter(c: string, op: string, v: string) {
          if (op !== 'eq') throw new Error('operador no simulado: ' + op);
          filtros.push([c, v]);
          return q;
        },
        select() {
          if (!cambio) return q;
          log.push(`update ${t} ${filtros.map(f => f.join('=')).join(' ')}`);
          if (!cumple()) return Promise.resolve({ data: [], error: null });
          Object.assign(fila, cambio, { updated_at: V2 });
          return Promise.resolve({ data: [{ id: fila.id }], error: null });
        },
        limit() {
          return Promise.resolve({ data: cumple() ? [{ updated_at: fila.updated_at }] : [], error: null });
        }
      };
      return q;
    }
  };
  return { p: datosSupabase(sb as unknown as Parameters<typeof datosSupabase>[0]).planes, fila, log };
}

describe('planes · ediciones a la vez (Supabase simulado)', () => {
  it('con la versión que se abrió, guarda y filtra por updated_at', async () => {
    const s = simulado();
    await s.p.guardar('acc', { accion: 'Mía' }, 'a-1', V1);
    expect(s.fila).toMatchObject({ accion: 'Mía', updated_at: V2 });
    expect(s.log).toEqual([`update pm_acciones id=a-1 updated_at=${V1}`]);
  });

  it('si otra persona guardó después de abrir, avisa y NO pisa su cambio', async () => {
    const s = simulado();
    await s.p.guardar('acc', { accion: 'De la otra persona' }, 'a-1', V1);
    await expect(s.p.guardar('acc', { accion: 'Mía, con datos viejos' }, 'a-1', V1)).rejects.toThrow(
      MENSAJE_CONFLICTO
    );
    expect(s.fila.accion).toBe('De la otra persona');
  });

  it('para plan y hallazgo también; sin versión se guarda como antes', async () => {
    const s = simulado();
    await s.p.guardar('plan', { accion: 'x' }, 'a-1', V1);
    await expect(s.p.guardar('hall', { accion: 'y' }, 'a-1', V1)).rejects.toThrow(MENSAJE_CONFLICTO);
    await s.p.guardar('hall', { accion: 'z' }, 'a-1');
    expect(s.fila.accion).toBe('z');
    expect(s.log[2]).toBe('update pm_hallazgos id=a-1');
  });

  it('prórrogas, informes y traslados no comparan versión (no se editan desde esos formularios)', async () => {
    const s = simulado();
    await s.p.guardar('pror', { accion: 'p' }, 'a-1', 'otra-version');
    expect(s.log).toEqual(['update pm_prorrogas id=a-1']);
  });

  it('si la fila no se ve (sin permiso), sigue el mensaje de siempre y no el de conflicto', async () => {
    const s = simulado(false);
    const e = await s.p.guardar('acc', { accion: 'x' }, 'a-1', V1).catch((x: Error) => x);
    expect(e).toBeInstanceOf(Error);
    expect((e as Error).message).not.toBe(MENSAJE_CONFLICTO);
  });
});
