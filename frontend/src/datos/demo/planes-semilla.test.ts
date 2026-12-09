// Datos de ejemplo de planes: un plan que todavía no se ha suscrito no puede traer fecha de suscripción
// (revisión de la demo para DATIC, 9-dic-2026: el plan «En formulación» mostraba «Fecha de suscripción 14/12/2026»).
import { describe, expect, it } from 'vitest';
import { semillaFormulacion, semillaPlanes } from './planes-semilla';
import { calidadPlan } from '../../dominio/planes';

// Los dos juegos de datos de ejemplo que carga la demo: los planes comparados con la 2.x y el plan en formulación (script 28)
const s1 = semillaPlanes('2026-12-09');
const s2 = semillaFormulacion('2026-12-09');
const d = { ...s1, planes: [...s1.planes, ...s2.planes] };

describe('Semilla de planes: fecha de suscripción coherente con el estado', () => {
  it('hay al menos un plan en formulación y uno suscrito', () => {
    expect(d.planes.some(p => p.estado === 'formulacion')).toBe(true);
    expect(d.planes.some(p => p.estado !== 'formulacion')).toBe(true);
  });
  it('ningún plan en formulación trae fecha de suscripción', () => {
    for (const p of d.planes.filter(x => x.estado === 'formulacion'))
      expect(p.fecha_suscripcion, p.id).toBe('');
  });
  it('todo plan ya suscrito trae su fecha de suscripción', () => {
    for (const p of d.planes.filter(x => x.estado !== 'formulacion'))
      expect(p.fecha_suscripcion, p.id).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
  it('un plan en formulación sin fecha no genera la alerta roja de fecha faltante; uno suscrito sin fecha sí', () => {
    const p = d.planes.find(x => x.estado === 'formulacion');
    if (!p) throw new Error('La demo no trae un plan en formulación');
    const alerta = (x: typeof p) =>
      calidadPlan(x, [], [], d.acciones, d.avances, null, '2026-12-09').some(c =>
        /no tiene fecha de suscripción/.test(c.txt)
      );
    expect(alerta(p)).toBe(false);
    expect(alerta({ ...p, estado: 'en_ejecucion' })).toBe(true);
  });
});
