// Planes · escritura (entrega 2): formular planes, hallazgos y acciones; reportar, validar y devolver avances; eliminar.
// En la demostración con sus permisos (como la RLS) y con Supabase simulado (tablas, funciones y depósito soportes).
import { describe, expect, it } from 'vitest';
import { crearDatos } from '../src/datos/index';
import { CLAVE_DEMO, CODIGO_DEMO } from '../src/datos/demo';
import { datosSupabase } from '../src/datos/supabase';
import { semillaPlanes } from '../src/datos/demo/planes-semilla';

const pdf = (texto: string) => ({
  name: 'soporte.pdf',
  arrayBuffer: () => Promise.resolve(Uint8Array.from(texto, c => c.charCodeAt(0)).buffer)
});
const HOY = '2026-11-15';
const MOTIVO = 'Registro ficticio creado por error en la prueba';

async function demo(correo: string) {
  const d = crearDatos({ variante: 'demo', supabaseUrl: '', supabaseAnonKey: '' });
  await d.auth.ingresar(correo, CLAVE_DEMO);
  if (correo.startsWith('admin')) await d.auth.verificarCodigo(CODIGO_DEMO);
  return d;
}
const plan = {
  contraloria: 'CGSC',
  formato: 'PM_01_CGSC',
  ejercicio: 'Auditoría de prueba',
  fecha_suscripcion: '2026-10-01',
  estado: 'formulacion'
};
const accion = (planId: string, hallId: string) => ({
  plan_id: planId,
  hallazgo_id: hallId,
  accion: 'Capacitar al equipo de prueba',
  unidad_medida: 'Capacitaciones',
  cantidad: 2,
  fecha_inicio: '2026-10-01',
  fecha_fin: '2026-12-31',
  dependencia_id: 21
});
const avance = (cantidad: number) => ({
  fecha_corte: HOY,
  cantidad,
  descripcion: 'Avance de prueba con soporte',
  radicado_orfeo: ''
});

describe('planes · escritura en la demostración', () => {
  it('Super administrador: crea plan, hallazgo y acción (avance 0), rechaza el número repetido y deja auditoría', async () => {
    const d = await demo('admin.demo@cali.gov.co');
    const pid = await d.planes.guardar('plan', plan);
    const hid = await d.planes.guardar('hall', {
      plan_id: pid,
      numero: '1',
      descripcion: 'Hallazgo de prueba',
      dependencia_id: 21
    });
    await expect(
      d.planes.guardar('hall', { plan_id: pid, numero: '1', descripcion: 'Otro' })
    ).rejects.toThrow('Ya existe un hallazgo con el número 1 en este plan');
    // Script 40 (§2.3): el Super administrador no formula acciones; las formula la dependencia
    await expect(d.planes.guardar('acc', accion(pid, hid))).rejects.toThrow(
      'Las acciones las formula la dependencia; Control Interno las valida o las devuelve'
    );
    await d.auth.ingresar('enlace.demo@cali.gov.co', CLAVE_DEMO);
    const aid = await d.planes.guardar('acc', accion(pid, hid));
    const x = await d.planes.datos();
    expect(x.acciones.find(a => a.id === aid)).toMatchObject({ avance: 0, fecha_corte: null });
    await d.auth.ingresar('admin.demo@cali.gov.co', CLAVE_DEMO);
    await d.auth.verificarCodigo(CODIGO_DEMO);
    await d.planes.guardar('plan', { ejercicio: 'Auditoría de prueba editada' }, pid);
    expect((await d.planes.datos()).planes.find(p => p.id === pid)?.ejercicio).toBe(
      'Auditoría de prueba editada'
    );
    const ev = await d.auditoria.eventos();
    expect(ev.filter(e => e.tabla.startsWith('pm_')).map(e => `${e.tabla} ${e.accion}`)).toEqual([
      'pm_planes UPDATE',
      'pm_acciones INSERT',
      'pm_hallazgos INSERT',
      'pm_planes INSERT'
    ]);
    // Sin avances se puede eliminar todo; la acción la borra la dependencia, no el Super administrador
    await expect(d.planes.eliminar('acc', aid, MOTIVO)).rejects.toThrow(
      'Las acciones las formula la dependencia; Control Interno las valida o las devuelve'
    );
    await d.auth.ingresar('enlace.demo@cali.gov.co', CLAVE_DEMO);
    await d.planes.eliminar('acc', aid, MOTIVO);
    await d.auth.ingresar('admin.demo@cali.gov.co', CLAVE_DEMO);
    await d.auth.verificarCodigo(CODIGO_DEMO);
    await d.planes.eliminar('hall', hid, MOTIVO);
    await d.planes.eliminarPlan(pid, MOTIVO);
    expect((await d.planes.datos()).planes.some(p => p.id === pid)).toBe(false);
  });

  it('no deja eliminar acciones, hallazgos ni planes con avances reportados', async () => {
    const d = await demo('admin.demo@cali.gov.co');
    const x = await d.planes.datos();
    const v = x.avances[0];
    if (!v) throw new Error('la semilla debe traer avances');
    const a = x.acciones.find(y => y.id === v.accion_id);
    // Script 40 (§2.3): el Super administrador ya no borra acciones (ni con avances: antes lo frena la regla de formulación)
    await expect(d.planes.eliminar('acc', v.accion_id, MOTIVO)).rejects.toThrow(
      'Las acciones las formula la dependencia; Control Interno las valida o las devuelve'
    );
    await expect(d.planes.eliminar('hall', a?.hallazgo_id as string, MOTIVO)).rejects.toThrow(
      'El hallazgo tiene acciones con avances reportados'
    );
    await expect(d.planes.eliminarPlan(v.plan_id, MOTIVO)).rejects.toThrow(
      'El plan tiene avances reportados por las dependencias'
    );
  });

  it('script 60: sin motivo no elimina; el motivo y quién lo escribió quedan en la papelera', async () => {
    const d = await demo('control.interno.demo@cali.gov.co');
    const pid = await d.planes.guardar('plan', plan);
    const hid = await d.planes.guardar('hall', {
      plan_id: pid,
      numero: '60',
      descripcion: 'H ficticio',
      dependencia_id: 21
    });
    await expect(d.planes.eliminar('hall', hid)).rejects.toThrow('Escriba el motivo (mínimo 10 caracteres)');
    await expect(d.planes.eliminar('hall', hid, '   corto   ')).rejects.toThrow('mínimo 10');
    await expect(d.planes.eliminarPlan(pid)).rejects.toThrow('Escriba el motivo');
    expect((await d.planes.datos()).hallazgos.some(h => h.id === hid)).toBe(true);
    await d.planes.eliminar('hall', hid, '  ' + MOTIVO + '  ');
    const pap = await d.planes.papelera();
    expect(pap.find(x => x.registro_id === hid)).toMatchObject({
      tabla: 'pm_hallazgos',
      motivo: MOTIVO,
      motivo_por: 'control.interno.demo@cali.gov.co'
    });
  });

  it('script 60: cerrar un plan exige el motivo; quién y cuándo quedan anotados; al reabrir se vacían', async () => {
    const d = await demo('control.interno.demo@cali.gov.co');
    const x = await d.planes.datos();
    expect(x.v60).toBe(true);
    const pid = await d.planes.guardar('plan', plan);
    await expect(d.planes.guardar('plan', { estado: 'cerrado' }, pid)).rejects.toThrow(
      'Escriba el motivo del cierre del plan (mínimo 10 caracteres)'
    );
    await d.planes.guardar(
      'plan',
      { estado: 'cerrado', cierre_motivo: ' Todas las acciones cumplidas ' },
      pid
    );
    const p = (await d.planes.datos()).planes.find(y => y.id === pid);
    expect(p).toMatchObject({
      estado: 'cerrado',
      cierre_motivo: 'Todas las acciones cumplidas',
      cierre_por_email: 'control.interno.demo@cali.gov.co'
    });
    expect(p?.cierre_at).toBeTruthy();
    await d.planes.guardar('plan', { estado: 'formulacion' }, pid);
    expect((await d.planes.datos()).planes.find(y => y.id === pid)).toMatchObject({
      estado: 'formulacion',
      cierre_motivo: null,
      cierre_at: null
    });
  });

  it('Enlace: no crea planes ni hallazgos a mano, no valida, reporta solo en su dependencia y una vez hasta que lo revisen', async () => {
    const d = await demo('enlace.demo@cali.gov.co');
    // Script 39 (H5): la dependencia ya no crea planes ni hallazgos a mano (los carga Control Interno o los importa)
    await expect(d.planes.guardar('plan', { ...plan, estado: 'en_ejecucion' })).rejects.toMatchObject({
      codigo: 'sin_permiso'
    });
    await expect(
      d.planes.guardar('hall', { plan_id: 'p1', numero: '77', descripcion: 'Hallazgo a mano' })
    ).rejects.toMatchObject({ codigo: 'sin_permiso' });
    const ajena = semillaPlanes(HOY).acciones.find(a => a.dependencia_id !== 21);
    if (!ajena) throw new Error('la semilla debe traer acciones de otras dependencias');
    const x = await d.planes.datos();
    const libre = x.acciones.find(
      a => !x.avances.some(v => v.accion_id === a.id && v.estado === 'reportado')
    );
    if (!libre) throw new Error('el enlace debe tener una acción sin avance pendiente');
    const r = await d.planes.reportar(libre, avance(1), pdf('%PDF-prueba'));
    expect(r.hash).toMatch(/^[0-9a-f]{64}$/);
    const y = await d.planes.datos();
    // El avance del enlace queda por validar (siempre lo valida otra persona)
    const pend = y.avances.find(v => v.accion_id === libre.id && v.estado === 'reportado');
    expect(pend).toMatchObject({ soporte_hash: r.hash, reportado_email: 'enlace.demo@cali.gov.co' });
    await expect(d.planes.reportar(libre, avance(1), null)).rejects.toThrow(
      'Esta acción ya tiene un avance pendiente de validar'
    );
    await expect(d.planes.reportar(ajena, avance(1), null)).rejects.toMatchObject({
      codigo: 'sin_permiso'
    });
    await expect(d.planes.revisar(pend?.id as string, 'validado', '')).rejects.toMatchObject({
      codigo: 'sin_permiso'
    });
  });

  it('Super administrador: validar actualiza el avance de la acción; devolver exige el motivo', async () => {
    const d = await demo('admin.demo@cali.gov.co');
    const x = await d.planes.datos();
    const pend = x.avances.find(v => v.estado === 'reportado');
    if (!pend) throw new Error('la semilla debe traer un avance por validar');
    await expect(d.planes.revisar(pend.id, 'devuelto', 'no')).rejects.toThrow(
      'Indica a la dependencia por qué se devuelve el avance'
    );
    await d.planes.revisar(pend.id, 'validado', '');
    const y = await d.planes.datos();
    expect(y.avances.find(v => v.id === pend.id)).toMatchObject({
      estado: 'validado',
      revisado_email: 'admin.demo@cali.gov.co'
    });
    expect(y.acciones.find(a => a.id === pend.accion_id)).toMatchObject({
      avance: pend.cantidad,
      fecha_corte: pend.fecha_corte
    });
    await expect(d.planes.revisar(pend.id, 'validado', '')).rejects.toThrow('Este avance ya fue revisado');
    // Script 40 (H3-A): ya no existe «registrar y validar en un solo paso». El Super administrador reporta un avance de una
    // acción de un hallazgo validado: queda por validar y él mismo no lo valida ni lo devuelve (lo revisa otra persona)
    const a = y.acciones.find(
      z =>
        z.dependencia_id === 21 &&
        !y.avances.some(v => v.accion_id === z.id && v.estado === 'reportado') &&
        (y.hallazgos.find(h => h.id === z.hallazgo_id)?.formulacion_estado ?? 'validado') === 'validado' &&
        y.planes.find(p => p.id === z.plan_id)?.estado !== 'formulacion'
    );
    if (!a) throw new Error('debe haber una acción reportable sin avance pendiente');
    // Decisión de Erika (5-dic-2026): el Super administrador ya no reporta avances; solo la dependencia
    await expect(d.planes.reportar(a, avance(7), null)).rejects.toThrow(
      'Los avances los reporta la dependencia responsable; Control Interno los valida'
    );
    await d.auth.ingresar('enlace.demo@cali.gov.co', CLAVE_DEMO);
    await d.planes.reportar(a, avance(7), null);
    const propio = (await d.planes.datos()).avances.find(
      v => v.accion_id === a.id && v.estado === 'reportado'
    );
    expect(propio).toMatchObject({ reportado_email: 'enlace.demo@cali.gov.co' });
    expect((await d.planes.datos()).acciones.find(z => z.id === a.id)?.avance).not.toBe(7);
    // Control Interno lo valida
    await d.auth.ingresar('control.interno.demo@cali.gov.co', CLAVE_DEMO);
    await d.planes.revisar(propio?.id as string, 'validado', '');
    expect((await d.planes.datos()).acciones.find(z => z.id === a.id)).toMatchObject({
      avance: 7,
      fecha_corte: HOY
    });
  });
});

// ---------- Supabase simulado ----------
function simulado(fallaRpc?: { message: string; code?: string }) {
  const log: string[] = [];
  const respuesta = (r: unknown) => Promise.resolve({ data: r, error: null });
  // Lectura del estado antes de subir un PDF: una acción de un plan en ejecución, sin avances pendientes
  const lectura = (t: string) => {
    const l = {
      eq: () => l,
      limit: () =>
        respuesta(
          t === 'pm_acciones'
            ? [{ plan_id: 'pm-9', hallazgo_id: 'h-9' }]
            : t === 'pm_avances'
              ? []
              : [{ estado: 'en_ejecucion', formulacion_estado: 'validado' }]
        )
    };
    return l;
  };
  const sb = {
    from: (t: string) => {
      const q = {
        insert: (o: unknown) => (
          log.push(`insert ${t} ${JSON.stringify(o)}`), { select: () => ({ single: q.single }) }
        ),
        update: (o: unknown) => (log.push(`update ${t} ${JSON.stringify(o)}`), q),
        delete: () => (log.push(`delete ${t}`), q),
        select: () => lectura(t),
        single: () => respuesta({ id: 'nuevo-1' }),
        eq: (c: string, v: string) => (log.push(`eq ${c}=${v}`), { select: () => respuesta([{ id: v }]) })
      };
      return q;
    },
    rpc: (f: string, args: Record<string, unknown>) => {
      log.push(`rpc ${f} ${JSON.stringify(args)}`);
      return Promise.resolve(fallaRpc ? { data: null, error: fallaRpc } : { data: null, error: null });
    },
    storage: {
      from: (b: string) => ({
        upload: (path: string) => (
          log.push(`upload ${b}/${path}`), Promise.resolve({ data: {}, error: null })
        ),
        remove: (p: string[]) => (
          log.push(`remove ${b}/${p.join(',')}`), Promise.resolve({ data: {}, error: null })
        )
      })
    }
  };
  return { p: datosSupabase(sb as unknown as Parameters<typeof datosSupabase>[0]).planes, log };
}

describe('planes · escritura con Supabase simulado', () => {
  it('guarda en pm_planes, pm_hallazgos y pm_acciones (insertar devuelve el id; editar filtra por id)', async () => {
    const s = simulado();
    expect(await s.p.guardar('plan', plan)).toBe('nuevo-1');
    expect(await s.p.guardar('acc', { cantidad: 3 }, 'a-9')).toBe('a-9');
    await s.p.eliminar('hall', 'h-9');
    await s.p.eliminarPlan('pm-9');
    expect(s.log).toEqual([
      `insert pm_planes ${JSON.stringify(plan)}`,
      'update pm_acciones {"cantidad":3}',
      'eq id=a-9',
      'delete pm_hallazgos',
      'eq id=h-9',
      'rpc pm_eliminar_plan {"p_id":"pm-9"}'
    ]);
  });

  it('script 60: con motivo, plan, hallazgo y acción se eliminan con pm_eliminar_con_motivo', async () => {
    const s = simulado();
    await s.p.eliminar('acc', 'a-9', MOTIVO);
    await s.p.eliminar('hall', 'h-9', MOTIVO);
    await s.p.eliminarPlan('pm-9', MOTIVO);
    // El traslado no lleva motivo: sigue con el delete de siempre
    await s.p.eliminar('tras', 't-9');
    const m = JSON.stringify(MOTIVO);
    expect(s.log).toEqual([
      `rpc pm_eliminar_con_motivo {"p_tipo":"acc","p_id":"a-9","p_motivo":${m}}`,
      `rpc pm_eliminar_con_motivo {"p_tipo":"hall","p_id":"h-9","p_motivo":${m}}`,
      `rpc pm_eliminar_con_motivo {"p_tipo":"plan","p_id":"pm-9","p_motivo":${m}}`,
      'delete pm_traslados',
      'eq id=t-9'
    ]);
  });

  it('script 60: si la base rechaza la eliminación, se muestra su mensaje', async () => {
    const t = simulado({
      message:
        'Escriba el motivo de la eliminación (mínimo 10 caracteres). Si la pantalla no lo pide, recargue la aplicación.',
      code: 'P0001'
    });
    await expect(t.p.eliminar('hall', 'h-9', 'corto')).rejects.toThrow(/motivo de la eliminación/);
  });

  it('reportar sube el PDF a soportes/pm/<plan>/<acción>_<hora>.pdf y llama pm_reportar_avance con la huella', async () => {
    const s = simulado();
    const r = await s.p.reportar({ id: 'a-9', plan_id: 'pm-9' }, avance(1), pdf('%PDF-prueba'));
    expect(s.log[0]).toMatch(/^upload soportes\/pm\/pm-9\/a-9_\d+\.pdf$/);
    const args = JSON.parse((s.log[1] as string).replace('rpc pm_reportar_avance ', '')) as Record<
      string,
      unknown
    >;
    expect(args).toMatchObject({
      p_accion: 'a-9',
      p_fecha: HOY,
      p_cantidad: 1,
      p_hash: r.hash
    });
    expect(args).not.toHaveProperty('p_validar'); // H3-A: ya no se pide validar de inmediato
    expect(args.p_path).toBe((s.log[0] as string).replace('upload soportes/', ''));
  });

  it('sin PDF (solo radicado ORFEO) no sube nada', async () => {
    const s = simulado();
    const r = await s.p.reportar(
      { id: 'a-9', plan_id: 'pm-9' },
      { ...avance(1), radicado_orfeo: '2026000000001' },
      null
    );
    expect(r.hash).toBeNull();
    expect(s.log).toHaveLength(1);
    expect(s.log[0]).toMatch(/"p_orfeo":"2026000000001","p_path":null,"p_hash":null}$/);
  });

  it('si el registro falla, borra el PDF subido', async () => {
    const s = simulado({ message: 'Esta acción ya tiene un avance pendiente de validar', code: 'P0001' });
    await expect(s.p.reportar({ id: 'a-9', plan_id: 'pm-9' }, avance(1), pdf('%PDF'))).rejects.toThrow();
    expect(s.log.at(-1)).toMatch(/^remove soportes\/pm\/pm-9\/a-9_\d+\.pdf$/);
  });

  it('revisar llama pm_revisar_avance; el número de hallazgo repetido da un mensaje claro', async () => {
    const s = simulado();
    await s.p.revisar('v-1', 'devuelto', 'Falta el soporte');
    expect(s.log).toEqual([
      'rpc pm_revisar_avance {"p_id":"v-1","p_estado":"devuelto","p_observacion":"Falta el soporte"}'
    ]);
    const t = simulado({
      message: 'duplicate key value violates unique constraint "pm_hallazgos_numero_unq"',
      code: '23505'
    });
    await expect(t.p.eliminarPlan('x')).rejects.toThrow(/hallazgo/i);
  });
});
