// @vitest-environment jsdom
// Cambio de año en Planes (1-ene-2027): la lista de requerimientos para enlazar el oficio de remisión (useOficios, la
// usan el formulario del plan, Importar, Norma y la tarjeta del oficio) pedía SOLO el año en curso. El 1 de enero, sin
// requerimientos del año nuevo, quedaba vacía. Ahora trae el año en curso y el anterior. Fecha simulada (solo Date).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import type { Datos } from '../../datos/contratos';
import type { Requerimiento } from '../../dominio/requerimientos';
import { vigenciasOficios } from '../../dominio/vigencias';
import { ContextoDatos } from '../sesion/contexto';
import { useOficios } from './Oficio';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const req = (id: string, vigencia: number): Requerimiento => ({
  id,
  radicado: `${vigencia}EE0000${id}`,
  vigencia,
  ente_id: 1,
  dependencia_id: 21,
  asunto: `Remisión informe final de auditoría 896 de ${vigencia}`,
  fecha_radicacion: `${vigencia}-11-20`,
  fecha_limite: `${vigencia}-12-15`,
  estado: 'abierto',
  orfeo_salida: null,
  fecha_cierre: null,
  soporte_path: null,
  soporte_hash: null,
  escalado_at: null
});

/** Base ficticia: solo hay requerimientos de 2025 y 2026 (como producción el 1-ene-2027). */
const porAnio: Record<number, Requerimiento[]> = {
  2025: [req('a', 2025)],
  2026: [req('b', 2026), req('c', 2026)]
};

function montar(
  base: Record<number, Requerimiento[]> = porAnio,
  preparar?: (cliente: QueryClient) => void,
  falla?: number
) {
  const pedidos: number[] = [];
  const datos = {
    requerimientos: {
      lista: async (v: number) => {
        pedidos.push(v);
        if (v === falla) throw new Error('Falla simulada de la vigencia ' + v);
        return base[v] ?? [];
      }
    }
  } as unknown as Datos;
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  preparar?.(cliente);
  const envoltura = ({ children }: { children: ReactNode }) => (
    <ContextoDatos.Provider value={datos}>
      <QueryClientProvider client={cliente}>{children}</QueryClientProvider>
    </ContextoDatos.Provider>
  );
  return { pedidos, ...renderHook(() => useOficios(), { wrapper: envoltura }) };
}

describe('oficio de remisión · cambio de año', () => {
  it('el 1 de enero sin requerimientos del año nuevo muestra los del año anterior', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    // 00:30 del 1-ene en Colombia = 05:30 UTC (ya es 2027 en las dos zonas)
    vi.setSystemTime(new Date('2027-01-01T05:30:00Z'));
    const { result, pedidos } = montar();
    await waitFor(() => expect(result.current.map(r => r.id)).toEqual(['b', 'c']));
    expect([...pedidos].sort()).toEqual([2026, 2027]);
  });

  it('el 31 de diciembre a las 11 p. m. de Colombia (ya 1-ene en UTC) sigue en 2026 y 2025', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2027-01-01T04:00:00Z'));
    const { result, pedidos } = montar();
    await waitFor(() => expect(result.current.map(r => r.id)).toEqual(['b', 'c', 'a']));
    expect([...pedidos].sort()).toEqual([2025, 2026]);
  });

  // Validación PR #294: casos que las tres pruebas anteriores no cubrían.
  it('no repite un requerimiento que aparece en las dos listas (caché vieja tras corregir su vigencia)', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2027-01-01T05:30:00Z'));
    const dup = { 2026: [req('b', 2026)], 2027: [req('b', 2027), req('d', 2027)] };
    const { result } = montar(dup);
    await waitFor(() => expect(result.current.map(r => r.id)).toEqual(['b', 'd']));
    // queda la copia del año en curso (la primera lista), no la vieja
    expect(result.current[0]?.radicado).toBe('2027EE0000b');
  });

  it('comparte la caché [requerimientos, año] con Tablero y Requerimientos: no vuelve a pedir lo que ya está', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2027-01-01T05:30:00Z'));
    const { result, pedidos } = montar(porAnio, c => {
      c.setQueryDefaults(['requerimientos'], { staleTime: Infinity });
      c.setQueryData(['requerimientos', 2026], porAnio[2026]);
    });
    await waitFor(() => expect(result.current.map(r => r.id)).toEqual(['b', 'c']));
    expect(pedidos).toEqual([2027]);
  });

  it('si falla la lista de un año, siguen los oficios del otro', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2027-01-01T05:30:00Z'));
    const base = { 2026: [req('b', 2026)], 2027: [req('d', 2027)] };
    const { result, pedidos } = montar(base, undefined, 2027);
    await waitFor(() => expect([...pedidos].sort()).toEqual([2026, 2027]));
    await waitFor(() => expect(result.current.map(r => r.id)).toEqual(['b']));
  });

  it('vigenciasOficios: año en curso de Colombia y el anterior', () => {
    expect(vigenciasOficios(new Date('2027-01-01T05:30:00Z'))).toEqual([2027, 2026]);
    expect(vigenciasOficios(new Date('2027-01-01T04:59:59Z'))).toEqual([2026, 2025]);
    expect(vigenciasOficios(new Date('2026-07-15T12:00:00Z'))).toEqual([2026, 2025]);
  });
});
