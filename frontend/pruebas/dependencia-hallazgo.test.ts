// Dependencia responsable del hallazgo: quién la asigna y cuándo (script 50, A-1), qué acciones la siguen y qué puede
// hacer la dependencia después. La demostración aplica las mismas reglas que la base. Datos FICTICIOS; sin Supabase.
import { describe, expect, it } from 'vitest';
import { crearDatos } from '../src/datos/index';
import { CLAVE_DEMO, CODIGO_DEMO } from '../src/datos/demo';
import {
  MENSAJE_DEPENDENCIA_FIJA,
  accionesDeLaDependencia,
  puedeAsignarDependencia
} from '../src/dominio/formulacion';
import { conDependenciaDeSusAcciones, type CargaPlan } from '../src/dominio/planes-importar';
import S50 from '../../supabase/50_integridad_planes.sql?raw';

const SALUD = 21;
const OTRA = 7;
async function demo(correo: string) {
  const d = crearDatos({ variante: 'demo', supabaseUrl: '', supabaseAnonKey: '' });
  await d.auth.ingresar(correo, CLAVE_DEMO);
  if (correo.startsWith('admin')) await d.auth.verificarCodigo?.(CODIGO_DEMO);
  return d;
}
type Datos = Awaited<ReturnType<typeof demo>>;
/** Cambia de cuenta sobre los mismos datos. */
async function como(d: Datos, correo: string) {
  await d.auth.salir();
  await d.auth.ingresar(correo, CLAVE_DEMO);
}
const hallazgo = async (d: Datos, id: string) => (await d.planes.datos()).hallazgos.find(h => h.id === id);

describe('reglas (funciones puras)', () => {
  it('la asignan Control Interno y el Super administrador, al crear o en borrador o devuelto', () => {
    for (const rol of ['admin', 'control_interno']) {
      expect(puedeAsignarDependencia(null, rol)).toBe(true);
      for (const [estado, si] of [
        ['borrador', true],
        ['devuelto', true],
        ['enviado', false],
        ['validado', false]
      ] as const)
        expect(puedeAsignarDependencia({ formulacion_estado: estado }, rol), rol + estado).toBe(si);
    }
    for (const rol of ['secretario', 'enlace', 'alcalde', ''])
      expect(puedeAsignarDependencia({ formulacion_estado: 'borrador' }, rol), rol).toBe(false);
  });
  it('el texto es el de la base', () => expect(S50).toContain(`'${MENSAJE_DEPENDENCIA_FIJA}'`));
  it('siguen al hallazgo las acciones de su dependencia y las que no tienen; no las de otras', () => {
    const a = (id: string, dependencia_id: number | null, hallazgo_id = 'h') => ({
      id,
      hallazgo_id,
      dependencia_id
    });
    const l = [a('1', SALUD), a('2', null), a('3', OTRA), a('4', SALUD, 'otro')];
    expect(accionesDeLaDependencia({ id: 'h', dependencia_id: SALUD }, l).map(x => x.id)).toEqual(['1', '2']);
    expect(accionesDeLaDependencia({ id: 'h', dependencia_id: null }, l).map(x => x.id)).toEqual(['2']);
  });
  it('importar: el hallazgo toma la dependencia de sus acciones solo si todas son de la misma', () => {
    const h = (dependencia_id: number | null, ...deps: (number | null)[]) => ({
      dependencia_id,
      acciones: deps.map(x => ({ dependencia_id: x }))
    });
    const carga = {
      hallazgos: [h(null, SALUD, SALUD), h(null, SALUD, OTRA), h(null, SALUD, null), h(OTRA, SALUD), h(null)]
    } as unknown as CargaPlan;
    expect(conDependenciaDeSusAcciones(carga).hallazgos.map(x => x.dependencia_id)).toEqual([
      SALUD,
      null,
      null,
      OTRA,
      null
    ]);
  });
});

describe('la demostración aplica la regla de la base', () => {
  it('después de asignada, la dependencia ve el hallazgo y lo formula', async () => {
    const d = await demo('control.interno.demo@cali.gov.co');
    const id = await d.planes.guardar('hall', {
      plan_id: 'pm-demo-3',
      numero: '90',
      descripcion: 'PRUEBA · hallazgo sin dependencia'
    });
    await como(d, 'enlace.demo@cali.gov.co');
    expect(await hallazgo(d, id)).toBeUndefined();
    await expect(d.planes.guardar('hall', { causa_metodo: 'otro' }, id)).rejects.toThrow();
    await como(d, 'control.interno.demo@cali.gov.co');
    await d.planes.guardar('hall', { dependencia_id: SALUD }, id);
    await como(d, 'enlace.demo@cali.gov.co');
    expect((await hallazgo(d, id))?.dependencia_id).toBe(SALUD);
    await d.planes.guardar('hall', { causa_metodo: 'otro', causa_raiz: 'Causa raíz de prueba' }, id);
    await d.planes.guardar('acc', {
      plan_id: 'pm-demo-3',
      hallazgo_id: id,
      dependencia_id: SALUD,
      accion: 'PRUEBA · acción',
      fecha_inicio: '2026-01-01',
      fecha_fin: '2026-12-31'
    });
    await d.planes.enviarFormulacion(id);
    expect((await hallazgo(d, id))?.formulacion_estado).toBe('enviado');
  });
  it('con el hallazgo enviado o validado no la cambia nadie; la dependencia, nunca', async () => {
    for (const correo of ['control.interno.demo@cali.gov.co', 'admin.demo@cali.gov.co']) {
      const d = await demo(correo);
      for (const id of ['h-pm-demo-3-2', 'h-pm-demo-1-1'])
        await expect(d.planes.guardar('hall', { dependencia_id: OTRA }, id)).rejects.toThrow(
          MENSAJE_DEPENDENCIA_FIJA
        );
      // Los demás datos del informe sí se corrigen
      await d.planes.guardar('hall', { efecto: 'Efecto corregido' }, 'h-pm-demo-1-1');
    }
    const s = await demo('secretaria.demo@cali.gov.co');
    await expect(s.planes.guardar('hall', { dependencia_id: OTRA }, 'h-pm-demo-3-1')).rejects.toThrow(
      MENSAJE_DEPENDENCIA_FIJA
    );
  });
});
