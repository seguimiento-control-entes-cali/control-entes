// Scripts 39 y 40 (alinear lo que PERMITE la base con lo que MUESTRA la pantalla; plan docs/datic/PLAN_ALINEAR_PERMISOS_PLANES.md).
// Aquí se prueba la parte de la 3.0: los textos de la pantalla son los de la base (leídos del script), el orden de las
// listas es el mismo, las funciones puras de permisos y la demostración, que aplica las mismas reglas que la base.
// Datos FICTICIOS; sin Supabase.
import { describe, expect, it } from 'vitest';
import { crearDatos } from '../src/datos/index';
import { CLAVE_DEMO, CODIGO_DEMO } from '../src/datos/demo';
import {
  MENSAJE_AUTOVALIDACION,
  loEnvioLaSesion,
  puedeEnviar,
  puedeFormular,
  puedeRevisarFormulacion
} from '../src/dominio/formulacion';
import { puedeReportar, type DatosPlanes, type Plan } from '../src/dominio/planes';
import { porOrdenYNumero, revisionAprobacion } from '../src/dominio/planes-oficio';
// Los scripts de la base, como texto (vite ?raw): los textos de la pantalla se comparan con los de la base
import S39 from '../../supabase/39_alinear_permisos_planes.sql?raw';
import S40 from '../../supabase/40_suscribir_y_autovalidacion.sql?raw';

async function demo(correo: string) {
  const d = crearDatos({ variante: 'demo', supabaseUrl: '', supabaseAnonKey: '' });
  await d.auth.ingresar(correo, CLAVE_DEMO);
  if (correo.startsWith('admin')) await d.auth.verificarCodigo?.(CODIGO_DEMO);
  return d;
}

// Datos mínimos para revisionAprobacion: un plan con hallazgos de distinto estado
const PLAN = { id: 'p1', formato: 'PM_01_CGSC' } as Plan;
const hall = (numero: string, orden: number, estado?: string) => ({
  id: 'h' + numero,
  plan_id: 'p1',
  numero,
  orden,
  descripcion: 'x',
  formulacion_estado: estado
});
const acc = (hid: string, extra: object = {}) => ({
  id: 'a' + hid,
  plan_id: 'p1',
  hallazgo_id: hid,
  accion: 'x',
  fecha_inicio: '2026-01-01',
  fecha_fin: '2026-12-31',
  ...extra
});
const datos = (hallazgos: object[], acciones: object[], v28 = true) =>
  ({ planes: [PLAN], hallazgos, acciones, avances: [], v28 }) as unknown as DatosPlanes;

describe('H1 · los textos de la pantalla son los de la base (script 40)', () => {
  // Los cuatro textos de pm_planes_suscribir_guard, en el orden en que la base los revisa
  const desde = S40.indexOf('create or replace function public.pm_planes_suscribir_guard');
  const cuerpo = S40.slice(desde, S40.indexOf('end $$;', desde));
  const plantillas = [...cuerpo.matchAll(/raise exception '([^']*)'(?:, [^;]*)?;/g)]
    .map(m => m[1] as string)
    .filter(t => !/^Un plan nuevo/.test(t));
  it('la base trae los cuatro textos', () => {
    expect(plantillas).toEqual([
      'El plan no tiene acciones.',
      'Hallazgos sin acciones: %.',
      '% observación(es) de Control Interno pendientes.',
      'Faltan % hallazgo(s) por validar por Control Interno: %.'
    ]);
  });
  it('cada texto de la pantalla coincide con el de la base y van en el mismo orden', () => {
    const escapar = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '(.+?)');
    // Un caso para cada bloqueo, en una sola revisión: plan con acciones pendientes, hallazgo sin acciones y sin validar
    const d = datos(
      [hall('1', 1, 'validado'), hall('2', 2, 'borrador')],
      [acc('h1', { obs_ci_estado: 'pendiente' })]
    );
    const { bloqueos } = revisionAprobacion(PLAN, d);
    expect(bloqueos).toHaveLength(3);
    // Orden de la base: sin acciones, sin hallazgos con acciones, observaciones, sin validar
    const orden = [plantillas[1], plantillas[2], plantillas[3]] as string[];
    orden.forEach((t, i) =>
      expect(new RegExp('^' + escapar(t) + '$').test(bloqueos[i] as string), bloqueos[i]).toBe(true)
    );
    expect(revisionAprobacion({ ...PLAN, id: 'vacio' }, d).bloqueos).toEqual([plantillas[0]]);
  });
  it('mismo orden de la lista: por «orden» y, si empatan, por carácter («10» antes que «9»), en la base y en la pantalla', () => {
    expect(S40).toContain('order by h.orden, h.numero collate "C"');
    const d = datos(
      [hall('9', 5, 'borrador'), hall('10', 5, 'borrador'), hall('3', 1, 'borrador')],
      [acc('h3'), acc('h9'), acc('h10')]
    );
    expect(revisionAprobacion(PLAN, d).bloqueos).toEqual([
      'Faltan 3 hallazgo(s) por validar por Control Interno: 3, 10, 9.'
    ]);
    const sinAcc = datos(
      [hall('9', 5, 'validado'), hall('10', 5, 'validado')],
      [acc('h9', { id: 'x' })].slice(0, 0).concat([acc('hz')])
    );
    expect(revisionAprobacion(PLAN, sinAcc).bloqueos).toEqual(['Hallazgos sin acciones: 10, 9.']);
    expect(porOrdenYNumero({ orden: 1, numero: '9' }, { orden: 1, numero: '10' })).toBeGreaterThan(0);
  });
  it('sin el flujo de formulación (script 28) no pide validar; con todo validado, no hay bloqueos', () => {
    const sin28 = datos([hall('1', 1, 'borrador')], [acc('h1')], false);
    expect(revisionAprobacion(PLAN, sin28).bloqueos).toEqual([]);
    const ok = datos([hall('1', 1, 'validado')], [acc('h1')]);
    expect(revisionAprobacion(PLAN, ok).bloqueos).toEqual([]);
  });
  it('el cargue en el SIA no bloquea: solo avisa', () => {
    const d = datos(
      [{ ...hall('1', 1, 'validado'), formulacion_revisado_at: '2026-11-01T00:00:00Z' }],
      [acc('h1')]
    );
    const r = revisionAprobacion(PLAN, d);
    expect(r.bloqueos).toEqual([]);
    expect(r.avisos.join(' ')).toMatch(/aún sin anotar el cargue en el SIA/);
  });
});

describe('permisos (funciones puras)', () => {
  it('H2: solo la dependencia reporta avances (en la suya); ni Control Interno ni el Super administrador', () => {
    const a = { dependencia_id: 21 };
    expect(puedeReportar(a, 'control_interno', null)).toBe(false);
    expect(puedeReportar(a, 'admin', null)).toBe(false);
    expect(puedeReportar(a, 'enlace', 21)).toBe(true);
    expect(puedeReportar(a, 'secretario', 22)).toBe(false);
    expect(puedeReportar(a, 'alcalde', 21)).toBe(false);
  });
  it('H3-A: nadie valida lo que él mismo envió (por id; si no hay id, por correo)', () => {
    const yo = { id: 'u1', correo: 'Admin.Ficticio@ficticio.test' };
    const hEnviado = {
      formulacion_estado: 'enviado',
      formulacion_enviado_uid: 'u1',
      formulacion_enviado_por: 'otro@ficticio.test'
    };
    expect(loEnvioLaSesion(hEnviado, yo)).toBe(true);
    expect(
      loEnvioLaSesion({ ...hEnviado, formulacion_enviado_uid: 'u2', formulacion_enviado_por: yo.correo }, yo)
    ).toBe(false);
    expect(
      loEnvioLaSesion(
        { formulacion_enviado_uid: null, formulacion_enviado_por: 'admin.ficticio@ficticio.test' },
        yo
      )
    ).toBe(true);
    expect(loEnvioLaSesion({ formulacion_enviado_uid: null, formulacion_enviado_por: '' }, yo)).toBe(false);
    expect(puedeRevisarFormulacion(hEnviado, 'admin', yo)).toBe(false);
    expect(
      puedeRevisarFormulacion(hEnviado, 'control_interno', { id: 'u9', correo: 'ci@ficticio.test' })
    ).toBe(true);
    expect(
      puedeRevisarFormulacion({ ...hEnviado, formulacion_estado: 'borrador' }, 'control_interno', null)
    ).toBe(false);
    expect(puedeRevisarFormulacion(hEnviado, 'secretario', null)).toBe(false);
  });
  it('§2.3: solo la dependencia formula (borrador o devuelto); el Super administrador y Control Interno no, en ningún estado', () => {
    const h = (e: string) => ({ dependencia_id: 21, formulacion_estado: e });
    const estados = ['borrador', 'enviado', 'validado', 'devuelto'];
    expect(estados.map(e => puedeFormular(h(e), 'admin', null))).toEqual([false, false, false, false]);
    expect(estados.map(e => puedeFormular(h(e), 'control_interno', null))).toEqual([
      false,
      false,
      false,
      false
    ]);
    expect(estados.map(e => puedeFormular(h(e), 'secretario', 21))).toEqual([true, false, false, true]);
    expect(estados.map(e => puedeFormular(h(e), 'enlace', 21))).toEqual([true, false, false, true]);
    expect(puedeFormular(h('borrador'), 'secretario', 22)).toBe(false);
  });
  it('§2.3: el Super administrador sí envía (como pm_enviar_formulacion) en borrador o devuelto, pero no formula', () => {
    const h = (e: string) => ({ dependencia_id: 21, formulacion_estado: e });
    expect(
      ['borrador', 'enviado', 'validado', 'devuelto'].map(e => puedeEnviar(h(e), 'admin', null))
    ).toEqual([true, false, false, true]);
    expect(puedeEnviar(h('borrador'), 'control_interno', null)).toBe(false);
    expect(puedeEnviar(h('borrador'), 'secretario', 21)).toBe(true);
  });
  it('el texto de la autovalidación es el de la base', () => {
    expect(S40).toContain(`'${MENSAJE_AUTOVALIDACION}'`);
  });
  it('H7: el texto de la demo es el del script 39', () => {
    expect(S39).toContain('Solo Control Interno o el Super administrador validan o devuelven la formulación');
  });
});

describe('la demostración aplica las mismas reglas que la base', () => {
  it('H1: un plan nuevo no nace «en ejecución» (Control Interno ni Super administrador); en formulación sí', async () => {
    const plan = {
      formato: 'PM_01_CGSC',
      contraloria: 'CGSC',
      ejercicio: 'PRUEBA',
      fecha_suscripcion: '2026-10-01'
    };
    for (const correo of ['control.interno.demo@cali.gov.co', 'admin.demo@cali.gov.co']) {
      const d = await demo(correo);
      await expect(d.planes.guardar('plan', { ...plan, estado: 'en_ejecucion' })).rejects.toThrow(
        'Un plan nuevo empieza en formulación'
      );
      await expect(d.planes.guardar('plan', plan)).rejects.toThrow('Un plan nuevo empieza en formulación'); // sin estado: el de fábrica
      await expect(d.planes.guardar('plan', { ...plan, estado: 'formulacion' })).resolves.toBeTruthy();
    }
  });
  it('H1: el plan de ejemplo en formulación no pasa a «en ejecución» mientras haya hallazgos sin acciones o sin validar', async () => {
    const d = await demo('admin.demo@cali.gov.co');
    const x = await d.planes.datos();
    const p = x.planes.find(q => q.estado === 'formulacion');
    if (!p) throw new Error('la semilla debe traer un plan en formulación');
    await expect(d.planes.guardar('plan', { estado: 'en_ejecucion' }, p.id)).rejects.toThrow(
      /^Hallazgos sin acciones: 1\.$/
    );
    // pasar por «cerrado» no es un atajo
    // (script 60: cerrar pide el motivo escrito)
    await d.planes.guardar(
      'plan',
      { estado: 'cerrado', cierre_motivo: 'Cierre de prueba con motivo escrito' },
      p.id
    );
    await expect(d.planes.guardar('plan', { estado: 'en_ejecucion' }, p.id)).rejects.toThrow(
      /^Hallazgos sin acciones: 1\.$/
    );
  });
  it('H5: la dependencia no crea planes ni hallazgos a mano; Control Interno sí crea el hallazgo, en borrador', async () => {
    const dep = await demo('secretaria.demo@cali.gov.co');
    await expect(dep.planes.guardar('plan', { ejercicio: 'x', formato: 'PM_01_CGSC' })).rejects.toMatchObject(
      { codigo: 'sin_permiso' }
    );
    await expect(
      dep.planes.guardar('hall', { plan_id: 'p', numero: '1', descripcion: 'x' })
    ).rejects.toMatchObject({ codigo: 'sin_permiso' });
    const ci = await demo('control.interno.demo@cali.gov.co');
    const p = (await ci.planes.datos()).planes.find(q => q.estado === 'formulacion');
    const hid = await ci.planes.guardar('hall', {
      plan_id: p?.id,
      numero: '99',
      descripcion: 'PRUEBA',
      formulacion_estado: 'validado'
    });
    expect((await ci.planes.datos()).hallazgos.find(h => h.id === hid)).toMatchObject({
      formulacion_estado: 'borrador'
    });
  });
  it('H4: Control Interno no elimina acciones', async () => {
    const ci = await demo('control.interno.demo@cali.gov.co');
    const a = (await ci.planes.datos()).acciones[0];
    await expect(ci.planes.eliminar('acc', a?.id as string)).rejects.toMatchObject({ codigo: 'sin_permiso' });
  });
  it('H13: nadie escribe directo el estado de la formulación', async () => {
    const d = await demo('admin.demo@cali.gov.co');
    const h = (await d.planes.datos()).hallazgos.find(q => q.formulacion_estado === 'enviado');
    if (!h) throw new Error('la semilla debe traer un hallazgo enviado');
    await expect(d.planes.guardar('hall', { formulacion_estado: 'validado' }, h.id)).rejects.toThrow(
      'El estado de la formulación cambia al enviarla, validarla o devolverla'
    );
  });
  it('H7: la dependencia que intenta validar recibe el texto nuevo', async () => {
    const d = await demo('secretaria.demo@cali.gov.co');
    const h = (await d.planes.datos()).hallazgos.find(q => q.formulacion_estado === 'enviado');
    await expect(d.planes.revisarFormulacion(h?.id as string, 'validado', '')).rejects.toThrow(
      'Solo Control Interno o el Super administrador validan o devuelven la formulación'
    );
  });
  it('§2.3: el Super administrador no cambia la causa ni crea, cambia o borra acciones, en ningún estado del hallazgo', async () => {
    const d = await demo('admin.demo@cali.gov.co');
    const x = await d.planes.datos();
    const MSG_CAUSA =
      'El análisis de causa lo formula la dependencia; Control Interno lo valida o lo devuelve';
    const MSG_ACC = 'Las acciones las formula la dependencia; Control Interno las valida o las devuelve';
    const estados = new Set<string>();
    for (const h of x.hallazgos) {
      estados.add(h.formulacion_estado ?? 'validado');
      await expect(
        d.planes.guardar('hall', { causa_raiz: 'Causa escrita por el Super administrador' }, h.id)
      ).rejects.toThrow(MSG_CAUSA);
      await expect(
        d.planes.guardar('acc', {
          plan_id: h.plan_id,
          hallazgo_id: h.id,
          accion: 'Acción nueva del Super administrador',
          fecha_inicio: '2026-12-01',
          fecha_fin: '2027-06-30'
        })
      ).rejects.toThrow(MSG_ACC);
    }
    expect([...estados].sort()).toEqual(expect.arrayContaining(['enviado', 'validado']));
    for (const a of x.acciones) {
      await expect(
        d.planes.guardar('acc', { meta: 'Meta cambiada por el Super administrador' }, a.id)
      ).rejects.toThrow(MSG_ACC);
      await expect(d.planes.eliminar('acc', a.id)).rejects.toThrow(MSG_ACC);
    }
    // nada cambió y el seguimiento sí se puede anotar
    const despues = await d.planes.datos();
    expect(despues.acciones).toHaveLength(x.acciones.length);
    expect(despues.hallazgos.map(h => h.formulacion_estado)).toEqual(
      x.hallazgos.map(h => h.formulacion_estado)
    );
    await d.planes.guardar('acc', { obs_ci: 'Revisar el soporte' }, x.acciones[0]?.id as string);
  });
  it('§2.3: el hallazgo que agrega el Super administrador nace en borrador y con la causa vacía', async () => {
    const d = await demo('admin.demo@cali.gov.co');
    const p = (await d.planes.datos()).planes.find(q => q.estado === 'formulacion');
    const hid = await d.planes.guardar('hall', {
      plan_id: p?.id,
      numero: '98',
      descripcion: 'PRUEBA',
      causa_metodo: 'cinco_porques',
      causa_raiz: 'Causa escrita por el Super administrador'
    });
    expect((await d.planes.datos()).hallazgos.find(h => h.id === hid)).toMatchObject({
      formulacion_estado: 'borrador',
      causa_metodo: '',
      causa_raiz: ''
    });
  });
  it('§2.3 y H3-A: la dependencia formula; el Super administrador envía como respaldo pero no valida lo que envió; Control Interno sí', async () => {
    // la dependencia formula la causa y la acción de su hallazgo en formulación
    const d = await demo('secretaria.demo@cali.gov.co');
    const h = (await d.planes.datos()).hallazgos.find(q =>
      ['borrador', 'devuelto'].includes(q.formulacion_estado ?? '')
    );
    if (!h) throw new Error('la semilla debe traer un hallazgo en formulación');
    await d.planes.guardar(
      'hall',
      { causa_metodo: 'cinco_porques', causa_raiz: 'Falta de lista de chequeo en la supervisión' },
      h.id
    );
    await d.planes.guardar('acc', {
      plan_id: h.plan_id,
      hallazgo_id: h.id,
      dependencia_id: h.dependencia_id,
      accion: 'Elaborar y aplicar la lista de chequeo',
      fecha_inicio: '2026-12-01',
      fecha_fin: '2027-06-30'
    });
    // el Super administrador la envía (respaldo), no la modifica y no la valida
    await d.auth.ingresar('admin.demo@cali.gov.co', CLAVE_DEMO);
    await d.auth.verificarCodigo?.(CODIGO_DEMO);
    await d.planes.enviarFormulacion(h.id);
    await expect(d.planes.revisarFormulacion(h.id, 'validado', '')).rejects.toThrow(MENSAJE_AUTOVALIDACION);
    await d.auth.ingresar('control.interno.demo@cali.gov.co', CLAVE_DEMO);
    await d.planes.revisarFormulacion(h.id, 'validado', '');
    expect((await d.planes.datos()).hallazgos.find(q => q.id === h.id)?.formulacion_estado).toBe('validado');
  });
  it('H2: no se reporta en un plan en formulación ni en un hallazgo sin validar', async () => {
    const d = await demo('admin.demo@cali.gov.co');
    const x = await d.planes.datos();
    const enviado = x.hallazgos.find(q => q.formulacion_estado === 'enviado');
    const a = x.acciones.find(z => z.hallazgo_id === enviado?.id);
    if (!a) throw new Error('la semilla debe traer una acción de un hallazgo enviado');
    const o = {
      fecha_corte: '2026-01-01',
      cantidad: 1,
      descripcion: 'Avance de prueba con soporte',
      radicado_orfeo: '2026000000001'
    };
    // El Super administrador ya no reporta avances (decisión de Erika, 5-dic-2026): lo frena antes que cualquier otra regla
    await expect(d.planes.reportar(a, o, null)).rejects.toThrow(
      /^Los avances los reporta la dependencia responsable; Control Interno los valida/
    );
    // La dependencia sí puede intentarlo, y se le rechaza porque el plan aún no está suscrito
    await d.auth.ingresar('enlace.demo@cali.gov.co', CLAVE_DEMO);
    const y = await d.planes.datos();
    const propia = y.acciones.find(z => z.dependencia_id === 21 && z.hallazgo_id === enviado?.id);
    if (!propia)
      throw new Error('la semilla debe traer una acción de la dependencia 21 en un hallazgo enviado');
    await expect(d.planes.reportar(propia, o, null)).rejects.toThrow(/^El plan aún no está suscrito/);
  });
  it('H8: el aviso de informe repetido dice quién y cuándo, sin correo', async () => {
    const d = await demo('control.interno.demo@cali.gov.co');
    const p = (await d.planes.datos()).planes[0];
    const r = await d.planes.buscarInforme(p?.contraloria as string, p?.numero_informe as string);
    expect(r).toHaveLength(1);
    expect(r[0]?.creado_por).toMatch(/^Control Interno( el \d{2}\/\d{2}\/\d{4})?$/);
    expect(r[0]?.creado_por).not.toMatch(/@/);
  });
});
