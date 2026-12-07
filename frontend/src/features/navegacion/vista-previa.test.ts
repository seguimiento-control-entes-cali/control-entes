// Vista previa por rol: solo lectura y, para secretaría y enlace, lo mismo que la base dejaría ver a esa dependencia.
import { describe, expect, it, vi } from 'vitest';
import type { Datos } from '../../datos/contratos';
import { AVISO_VISTA_PREVIA, datosVistaPrevia } from './vista-previa';

function falsos() {
  const guardar = vi.fn().mockResolvedValue('x');
  const crear = vi.fn().mockResolvedValue(undefined);
  const nuevo = vi.fn().mockResolvedValue(undefined);
  const datos = {
    remitente: 'despacho@cali.gov.co',
    catalogos: {
      dependencias: async () => [
        { id: 1, nombre: 'Secretaría de Salud Pública', activo: true },
        { id: 2, nombre: 'Secretaría de Educación', activo: true }
      ],
      guardarEnte: crear
    },
    requerimientos: {
      lista: async () => [
        { id: 'a', dependencia_id: 1 },
        { id: 'b', dependencia_id: 2 }
      ],
      crear,
      cerrar: crear
    },
    planes: {
      datos: async () => ({
        planes: [{ id: 'p1' }, { id: 'p2' }],
        hallazgos: [
          { id: 'h1', plan_id: 'p1' },
          { id: 'h2', plan_id: 'p2' }
        ],
        acciones: [
          { id: 'a1', plan_id: 'p1', hallazgo_id: 'h1', dependencia_id: 1 },
          { id: 'a2', plan_id: 'p2', hallazgo_id: 'h2', dependencia_id: 2 }
        ],
        avances: [{ id: 'v1', accion_id: 'a1', dependencia_id: 1 }],
        traslados: [{ id: 't1' }],
        v19: true,
        v20: true,
        documentos: [{ id: 'd1' }]
      }),
      guardar
    },
    historico: {
      radicados: async () => ({
        corte: '2026-11-01',
        filas: [{ org: 'Secretaría de Salud Pública' }, { org: 'Secretaría de Educación' }]
      })
    },
    actividad: {
      notificaciones: async () => [
        { org: 'SECRETARIA DE SALUD PUBLICA' },
        { org: 'Secretaría de Educación' }
      ],
      registrarNotificacion: nuevo
    },
    nuevoRepositorio: { hacerAlgo: nuevo }
  } as unknown as Datos;
  return { datos, guardar, crear, nuevo };
}

describe('Vista previa por rol', () => {
  it('bloquea toda escritura (también la de repositorios que se agreguen después) sin llegar a la base', async () => {
    const { datos, guardar, crear, nuevo } = falsos();
    const vp = datosVistaPrevia(datos, { rol: 'control_interno', dependenciaId: null });
    await expect(vp.planes.guardar('plan', {})).rejects.toThrow(AVISO_VISTA_PREVIA);
    await expect(vp.requerimientos.crear({} as never)).rejects.toThrow(AVISO_VISTA_PREVIA);
    await expect(vp.catalogos.guardarEnte({} as never)).rejects.toThrow(AVISO_VISTA_PREVIA);
    await expect(vp.actividad.registrarNotificacion({} as never)).rejects.toThrow(AVISO_VISTA_PREVIA);
    await expect(
      (vp as unknown as { nuevoRepositorio: { hacerAlgo: () => Promise<void> } }).nuevoRepositorio.hacerAlgo()
    ).rejects.toThrow(AVISO_VISTA_PREVIA);
    expect(guardar).not.toHaveBeenCalled();
    expect(crear).not.toHaveBeenCalled();
    expect(nuevo).not.toHaveBeenCalled();
    expect(vp.remitente).toBe('despacho@cali.gov.co');
  });

  it('roles sin dependencia: ven todo, igual que con su cuenta', async () => {
    const vp = datosVistaPrevia(falsos().datos, { rol: 'alcalde', dependenciaId: null });
    expect(await vp.requerimientos.lista(2026)).toHaveLength(2);
    const d = await vp.planes.datos();
    expect(d.acciones).toHaveLength(2);
    expect(d.traslados).toHaveLength(1);
  });

  it('enlace: solo su dependencia en requerimientos, planes, histórico y notificaciones; sin traslados ni documentos', async () => {
    const vp = datosVistaPrevia(falsos().datos, { rol: 'enlace', dependenciaId: 1 });
    expect((await vp.requerimientos.lista(2026)).map(r => r.id)).toEqual(['a']);
    const d = await vp.planes.datos();
    expect(d.planes.map(p => p.id)).toEqual(['p1']);
    expect(d.hallazgos.map(h => h.id)).toEqual(['h1']);
    expect(d.acciones.map(a => a.id)).toEqual(['a1']);
    expect(d.avances).toHaveLength(1);
    expect(d.traslados).toEqual([]);
    expect(d.documentos).toEqual([]);
    expect(d.v19).toBe(true);
    expect((await vp.historico.radicados()).filas.map(f => f.org)).toEqual(['Secretaría de Salud Pública']);
    expect(await vp.actividad.notificaciones()).toHaveLength(1);
  });
});
