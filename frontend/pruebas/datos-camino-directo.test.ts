// Camino directo a Supabase (hallazgos D-01 a D-04 de docs/backend/B51_PARIDAD.md, QA-4 y celular oculto), con una base
// simulada en memoria que responde como PostgREST: lo que la RLS no deja tocar son 0 filas SIN error, y sin páginas la
// lista se corta en 1000. Lo que se afirma de las políticas lo comprueba tests/rls.test.mjs en un PostgreSQL de prueba.
import { describe, expect, it } from 'vitest';
import { datosSupabase } from '../src/datos/supabase';
import { datosApi } from '../src/datos/api';

type Fila = Record<string, unknown>;
interface Opciones {
  /** Tablas en las que la RLS no deja cambiar ni borrar nada (0 filas, sin error). */
  sinPermiso?: string[];
  /** Error de una función (rpc) o de un insert, por nombre de función o tabla. */
  errores?: Record<string, { message: string; code?: string }>;
  errorBorrarArchivo?: string;
  /** Tablas que no se pueden leer (p. ej. sin red): la lectura da error. */
  ilegibles?: string[];
}
function base(tablas: Record<string, Fila[]>, o: Opciones = {}) {
  const log: string[] = [];
  const archivos = new Set<string>();
  let paginas = 0;
  const consulta = (tabla: string) => {
    let op: 'leer' | 'insert' | 'update' | 'delete' | 'upsert' = 'leer',
      cambio: Fila = {},
      devolver = false,
      rango: [number, number] | null = null,
      orden = '',
      max = Infinity;
    const filtros: ((f: Fila) => boolean)[] = [];
    const ejecutar = () => {
      const todas = (tablas[tabla] ??= []);
      if (op === 'leer' && o.ilegibles?.includes(tabla))
        return { data: null, error: { message: 'TypeError: Failed to fetch' } };
      const error = op === 'leer' ? undefined : o.errores?.[tabla];
      if (error) return { data: null, error };
      if (op !== 'leer') log.push(`${op} ${tabla} ${JSON.stringify(cambio)}`);
      if (op === 'insert' || op === 'upsert') {
        const nueva = { id: 'nuevo-1', ...cambio };
        todas.push(nueva);
        return { data: devolver ? [nueva] : null, error: null };
      }
      let sel = todas.filter(f => filtros.every(x => x(f)));
      if (op !== 'leer') {
        if (o.sinPermiso?.includes(tabla)) sel = [];
        if (op === 'update') for (const f of sel) Object.assign(f, cambio);
        else tablas[tabla] = todas.filter(f => !sel.includes(f));
        return { data: devolver ? sel : null, error: null };
      }
      if (orden) sel = [...sel].sort((a, b) => (String(a[orden]) < String(b[orden]) ? -1 : 1));
      // Sin un orden fijo, PostgreSQL puede dar las filas en otro orden en cada página
      else if (rango) sel = [...sel.slice(paginas), ...sel.slice(0, paginas++)];
      if (rango) sel = sel.slice(rango[0], rango[1] + 1);
      return { data: sel.slice(0, Math.min(max, 1000)), error: null };
    };
    const q = {
      select: () => ((devolver = true), q),
      insert: (f: Fila) => ((op = 'insert'), (cambio = f), q),
      upsert: (f: Fila) => ((op = 'upsert'), (cambio = f), q),
      update: (f: Fila) => ((op = 'update'), (cambio = f), q),
      delete: () => ((op = 'delete'), q),
      eq: (c: string, v: unknown) => (filtros.push(f => f[c] === v), q),
      neq: (c: string, v: unknown) => (filtros.push(f => f[c] !== v), q),
      order: (c: string) => ((orden = c), q),
      range: (a: number, b: number) => ((rango = [a, b]), q),
      limit: (n: number) => ((max = n), q),
      single: () => {
        const r = ejecutar();
        return Promise.resolve({ ...r, data: r.data?.[0] ?? null });
      },
      then: (ok: (v: unknown) => unknown, mal?: (e: unknown) => unknown) =>
        Promise.resolve(ejecutar()).then(ok, mal)
    };
    return q;
  };
  const sb = {
    from: consulta,
    auth: { getUser: () => Promise.resolve({ data: { user: { email: 'x@ficticio.test' } } }) },
    rpc: (f: string) => {
      log.push('rpc ' + f);
      return Promise.resolve({ data: 'ok', error: o.errores?.[f] ?? null });
    },
    storage: {
      from: (b: string) => ({
        upload: (p: string) => (log.push('subir ' + b), archivos.add(p), Promise.resolve({ error: null })),
        remove: (l: string[]) => {
          log.push('borrar ' + b);
          if (o.errorBorrarArchivo)
            return Promise.resolve({ data: null, error: { message: o.errorBorrarArchivo } });
          // Como el depósito real: lo que no existe o no se puede borrar no da error, solo no vuelve en la lista
          const borrados = o.sinPermiso?.includes('storage') ? [] : l.filter(p => archivos.delete(p));
          return Promise.resolve({ data: borrados.map(name => ({ name })), error: null });
        }
      })
    }
  };
  return {
    d: datosSupabase(sb as unknown as Parameters<typeof datosSupabase>[0]),
    log,
    tablas,
    archivos
  };
}
const pdf = {
  name: 'a.pdf',
  size: 9,
  arrayBuffer: () => Promise.resolve(Uint8Array.from('%PDF-1.4x', c => c.charCodeAt(0)).buffer)
};
const SIN_EFECTO = /^No se (guardó|eliminó): el registro ya no existe o no tiene permiso para cambiarlo/;

describe('D-01 · lo que la base no dejó tocar no se da por guardado', () => {
  const ente = { id: 1, nombre: 'E', sigla: '', tipo: 'Otro', activo: true };
  const dep = { id: 1, nombre: 'D', secretarioNombre: '', correo: '', telefono: '', activo: true };
  const casos: [string, string, Fila, (d: ReturnType<typeof base>['d']) => Promise<unknown>][] = [
    ['ente', 'entes', { id: 1 }, d => d.catalogos.guardarEnte(ente)],
    ['dependencia', 'dependencias', { id: 1 }, d => d.catalogos.guardarDependencia(dep)],
    ['plan', 'pm_planes', { id: 'p' }, d => d.planes.guardar('plan', { ejercicio: 'x' }, 'p')],
    ['hallazgo', 'pm_hallazgos', { id: 'h' }, d => d.planes.guardar('hall', { causa: 'x' }, 'h')],
    ['acción', 'pm_acciones', { id: 'a' }, d => d.planes.guardar('acc', { meta: 'x' }, 'a')],
    ['eliminar una acción', 'pm_acciones', { id: 'a' }, d => d.planes.eliminar('acc', 'a')],
    ['eliminar un traslado', 'pm_traslados', { id: 't' }, d => d.planes.eliminar('tras', 't')],
    ['enviar a la papelera', 'archivo_documentos', { id: 'x' }, d => d.planes.moverDocumento('x', true)],
    ['configuración', 'config', { id: 1 }, d => d.sistema.guardar({ dias_rojo: 4 })],
    ['evento revisado', 'eventos_sistema', { id: 7 }, d => d.sistema.marcarRevisado(7)],
    [
      'cuenta',
      'profiles',
      { id: 'u' },
      d => d.cuentas.guardar({ id: 'u', rol: 'enlace', dependencia_id: 1, activo: true })
    ]
  ];
  it.each(casos)('%s: con permiso guarda; con 0 filas avisa', async (_n, tabla, fila, hacer) => {
    await expect(hacer(base({ [tabla]: [{ ...fila }] }).d)).resolves.not.toThrow();
    await expect(hacer(base({ [tabla]: [{ ...fila }] }, { sinPermiso: [tabla] }).d)).rejects.toMatchObject({
      codigo: 'sin_permiso',
      message: expect.stringMatching(SIN_EFECTO) as string
    });
    await expect(hacer(base({ [tabla]: [] }).d)).rejects.toThrow(SIN_EFECTO);
  });

  it('crear un ente o una dependencia no exige la fila de vuelta (si la base lo rechaza, sí da error)', async () => {
    const { id: _e, ...nuevoEnte } = ente,
      { id: _d, ...nuevaDep } = dep;
    void [_e, _d];
    const b = base({});
    await b.d.catalogos.guardarEnte(nuevoEnte);
    await b.d.catalogos.guardarDependencia(nuevaDep);
    expect(b.log.map(l => l.split(' ').slice(0, 2).join(' '))).toEqual([
      'insert entes',
      'insert dependencias'
    ]);
  });

  it('quitar un tema o una revisión que no estaba guardada NO es un error; si sigue ahí, sí', async () => {
    const vacia = base({});
    await vacia.d.cruces.guardarTema('k', '');
    await vacia.d.cruces.guardarRevision('c', '');
    const sin = base(
      { tema_manual: [{ row_key: 'k' }], cruce_revision: [{ clave: 'c' }] },
      { sinPermiso: ['tema_manual', 'cruce_revision'] }
    );
    await expect(sin.d.cruces.guardarTema('k', '')).rejects.toThrow(
      'No tiene permiso para editar los temas.'
    );
    await expect(sin.d.cruces.guardarRevision('c', '')).rejects.toThrow(
      'No tiene permiso para editar los cruces.'
    );
  });
});

describe('D-02 · se revisa antes de subir el PDF, para no dejarlo suelto', () => {
  const req = { id: 'r1', radicado: '2026EE1', vigencia: 2026 };
  const cerrar = (b: ReturnType<typeof base>) =>
    b.d.requerimientos.cerrar(req, '2026411010000001', '2026-12-01', pdf);
  it('cierre: ya cerrado, ORFEO usado o requerimiento que no ve → no sube nada', async () => {
    const casos: [Fila[], string][] = [
      [[{ id: 'r1', estado: 'cerrado' }], 'El requerimiento ya está cerrado'],
      [
        [
          { id: 'r1', estado: 'abierto' },
          { id: 'r2', estado: 'cerrado', orfeo_salida: '2026411010000001' }
        ],
        'ya fue registrado en otro requerimiento'
      ],
      [[], 'El requerimiento no existe o no tiene permiso']
    ];
    for (const [filas, texto] of casos) {
      const b = base({ requerimientos: filas });
      await expect(cerrar(b)).rejects.toThrow(texto);
      expect(b.log).toEqual([]);
    }
    const bien = base({ requerimientos: [{ id: 'r1', estado: 'abierto' }] });
    await cerrar(bien);
    expect(bien.log).toEqual(['subir soportes', 'rpc cerrar_requerimiento']);
  });
  it('si no se puede revisar, sigue y decide la base (como siempre)', async () => {
    const b = base({}, { ilegibles: ['requerimientos'] });
    await cerrar(b);
    expect(b.log).toEqual(['subir soportes', 'rpc cerrar_requerimiento']);
  });

  const avance = {
    fecha_corte: '2026-12-01',
    cantidad: 1,
    descripcion: 'Avance ficticio',
    radicado_orfeo: ''
  };
  const tablasAvance = (plan: string, hall: string, avances: Fila[] = []) => ({
    pm_acciones: [{ id: 'a', plan_id: 'p', hallazgo_id: 'h' }],
    pm_planes: [{ id: 'p', estado: plan }],
    pm_hallazgos: [{ id: 'h', formulacion_estado: hall }],
    pm_avances: avances
  });
  it('avance: plan sin suscribir, hallazgo sin validar, avance pendiente o acción ajena → no sube nada', async () => {
    const casos: [Record<string, Fila[]>, string][] = [
      [tablasAvance('formulacion', 'validado'), 'El plan aún no está suscrito'],
      [tablasAvance('en_ejecucion', 'enviado'), 'cuando Control Interno valide la formulación'],
      [
        tablasAvance('en_ejecucion', 'validado', [{ id: 'v', accion_id: 'a', estado: 'reportado' }]),
        'ya tiene un avance pendiente de validar'
      ],
      [{}, 'La acción no existe o no tiene permiso']
    ];
    for (const [tablas, texto] of casos) {
      const b = base(tablas);
      await expect(b.d.planes.reportar({ id: 'a', plan_id: 'p' }, avance, pdf)).rejects.toThrow(texto);
      expect(b.log).toEqual([]);
    }
    const bien = base(
      tablasAvance('en_ejecucion', 'validado', [{ id: 'v', accion_id: 'a', estado: 'validado' }])
    );
    await bien.d.planes.reportar({ id: 'a', plan_id: 'p' }, avance, pdf);
    expect(bien.log).toEqual(['subir soportes', 'rpc pm_reportar_avance']);
    // La base solo frena el plan en formulación: en cualquier otro estado decide ella
    const otro = base(tablasAvance('cerrado', 'validado'));
    await otro.d.planes.reportar({ id: 'a', plan_id: 'p' }, avance, pdf);
    expect(otro.archivos.size).toBe(1);
  });

  it('plan firmado: plan suscrito, hallazgo sin validar u ordenador muy corto → no sube nada', async () => {
    const plan = (estado: string, hall: string) => ({
      pm_planes: [{ id: 'p', estado, formato: 'PM_01_CGSC' }],
      pm_hallazgos: [{ id: 'h', plan_id: 'p', formulacion_estado: hall }]
    });
    const casos: [Record<string, Fila[]>, string, string][] = [
      [plan('en_ejecucion', 'validado'), 'Persona Ficticia', 'ya no está en formulación'],
      [plan('formulacion', 'enviado'), 'Persona Ficticia', 'haya validado todos los hallazgos'],
      [plan('formulacion', 'validado'), 'Ana', 'Indique el nombre del ordenador del gasto'],
      [{}, 'Persona Ficticia', 'El plan no existe o no tiene permiso']
    ];
    for (const [tablas, ord, texto] of casos) {
      const b = base(tablas);
      await expect(b.d.planes.cargarPlanFirmado('p', pdf, ord)).rejects.toThrow(texto);
      expect(b.log).toEqual([]);
    }
    const bien = base(plan('formulacion', 'validado'));
    await bien.d.planes.cargarPlanFirmado('p', pdf, 'Persona Ficticia');
    expect(bien.log).toEqual(['subir archivo', 'rpc pm_cargar_plan_firmado']);
  });

  it('documento: plan que no existe o no ve → no sube; si la base lo rechaza, borra; sin respuesta, no borra', async () => {
    const meta = { plan_id: 'p', tipo: 'otro' };
    const ajeno = base({});
    await expect(ajeno.d.planes.subirDocumento(pdf, meta)).rejects.toThrow('El plan del documento no existe');
    expect(ajeno.log).toEqual([]);
    const rechazo = base(
      { pm_planes: [{ id: 'p' }] },
      { errores: { archivo_documentos: { message: 'No', code: 'P0001' } } }
    );
    await expect(rechazo.d.planes.subirDocumento(pdf, meta)).rejects.toThrow();
    expect(rechazo.log).toEqual(['subir archivo', 'borrar archivo']);
    // La ficha pudo quedar registrada: borrar el archivo la dejaría sin su PDF
    const sinRed = base(
      { pm_planes: [{ id: 'p' }] },
      { errores: { archivo_documentos: { message: 'TypeError: Failed to fetch' } } }
    );
    await expect(sinRed.d.planes.subirDocumento(pdf, meta)).rejects.toThrow();
    expect(sinRed.log).toEqual(['subir archivo']);
  });
});

describe('D-02 · el PDF subido solo se borra si es seguro que la base lo rechazó', () => {
  const avance = { fecha_corte: '2026-12-01', cantidad: 1, descripcion: 'Avance', radicado_orfeo: '' };
  const tablas = () => ({
    requerimientos: [{ id: 'r1', estado: 'abierto' }],
    pm_planes: [{ id: 'p', estado: 'en_ejecucion', formato: 'PM_01_CGSC' }],
    pm_hallazgos: [{ id: 'h', plan_id: 'p', formulacion_estado: 'validado' }],
    pm_acciones: [{ id: 'a', plan_id: 'p', hallazgo_id: 'h' }]
  });
  type D = ReturnType<typeof base>['d'];
  const subidas: [string, string, string, (d: D) => Promise<unknown>, string][] = [
    [
      'cierre',
      'cerrar_requerimiento',
      'soportes',
      d =>
        d.requerimientos.cerrar(
          { id: 'r1', radicado: '2026EE1', vigencia: 2026 },
          '2026411010000001',
          '2026-12-01',
          pdf
        ),
      'en_ejecucion'
    ],
    [
      'avance',
      'pm_reportar_avance',
      'soportes',
      d => d.planes.reportar({ id: 'a', plan_id: 'p' }, avance, pdf),
      'en_ejecucion'
    ],
    [
      'plan firmado',
      'pm_cargar_plan_firmado',
      'archivo',
      d => d.planes.cargarPlanFirmado('p', pdf, 'Persona Ficticia'),
      'formulacion'
    ],
    [
      'documento',
      'archivo_documentos',
      'archivo',
      d => d.planes.subirDocumento(pdf, { plan_id: 'p', tipo: 'otro' }),
      'en_ejecucion'
    ]
  ];
  it.each(subidas)('%s', async (_n, operacion, deposito, hacer, estado) => {
    const con = (error: { message: string; code?: string }) => {
      const t = tablas();
      t.pm_planes = [{ id: 'p', estado, formato: 'PM_01_CGSC' }];
      return base(t, { errores: { [operacion]: error } });
    };
    for (const code of ['P0001', '42501', '23505', 'PGRST202']) {
      const b = con({ message: 'La base dijo que no', code });
      await expect(hacer(b.d), code).rejects.toThrow('La base dijo que no');
      expect(b.log.at(-1), code).toBe('borrar ' + deposito);
      expect(b.archivos.size, code).toBe(0);
    }
    // Red caída, espera cortada por un servidor intermedio o conexión perdida: la base pudo alcanzar a registrarlo
    for (const error of [
      { message: 'TypeError: Failed to fetch', code: '' },
      { message: 'upstream request timeout' },
      { message: 'server closed the connection', code: '08006' },
      { message: 'terminating connection', code: '57P01' },
      { message: 'Database client error. Retrying the connection.', code: 'PGRST001' }
    ]) {
      const b = con(error);
      await expect(hacer(b.d), error.message).rejects.toThrow();
      expect(b.archivos.size, error.message).toBe(1);
    }
  });
  it('lo que la cuenta no puede ver o leer no bloquea: decide la base', async () => {
    // El hallazgo ajeno no se ve; las lecturas fallan; un avance sin PDF no se revisa antes
    const sinHallazgo = base({ ...tablas(), pm_hallazgos: [] });
    await sinHallazgo.d.planes.reportar({ id: 'a', plan_id: 'p' }, avance, pdf);
    expect(sinHallazgo.log).toEqual(['subir soportes', 'rpc pm_reportar_avance']);
    const ciega = base(
      {},
      { ilegibles: ['pm_acciones', 'pm_planes', 'pm_hallazgos', 'pm_avances', 'requerimientos'] }
    );
    await ciega.d.planes.reportar({ id: 'a', plan_id: 'p' }, avance, pdf);
    await ciega.d.planes.cargarPlanFirmado('p', pdf, 'Persona Ficticia');
    await ciega.d.planes.subirDocumento(pdf, { plan_id: 'p', requerimiento_id: 'r1', tipo: 'otro' });
    expect(ciega.archivos.size).toBe(3);
    const sinPdf = base({});
    await sinPdf.d.planes.reportar({ id: 'a', plan_id: 'p' }, avance, null);
    expect(sinPdf.log).toEqual(['rpc pm_reportar_avance']);
    // El F14 de la CGR no lleva ordenador del gasto
    const f14 = base({ pm_planes: [{ id: 'p', estado: 'formulacion', formato: 'F14_CGR' }] });
    await f14.d.planes.cargarPlanFirmado('p', pdf, '');
    expect(f14.archivos.size).toBe(1);
  });
});

describe('D-03 · borrar definitivamente: primero la ficha y después el archivo', () => {
  const doc = { id: 'd', path: 'p/2026/a.pdf' } as Parameters<
    ReturnType<typeof base>['d']['planes']['purgarDocumento']
  >[0];
  const ficha = (eliminado_at: string | null) => ({ archivo_documentos: [{ id: 'd', eliminado_at }] });
  it('si la base no borra la ficha, el archivo no se toca', async () => {
    const fuera = base(ficha(null), { sinPermiso: ['archivo_documentos'] });
    await expect(fuera.d.planes.purgarDocumento(doc)).rejects.toThrow(
      'Solo se borra definitivamente un documento que está en la papelera'
    );
    const sinRol = base(ficha('2026-12-01'), { sinPermiso: ['archivo_documentos'] });
    await expect(sinRol.d.planes.purgarDocumento(doc)).rejects.toMatchObject({ codigo: 'sin_permiso' });
    for (const b of [fuera, sinRol]) {
      expect(b.log.some(l => l.startsWith('borrar'))).toBe(false);
      expect(b.tablas.archivo_documentos).toHaveLength(1);
    }
  });
  it('si falla el archivo, avisa, y al repetir termina de borrarlo', async () => {
    const o: Opciones = { errorBorrarArchivo: 'fallo' };
    const b = base(ficha('2026-12-01'), o);
    b.archivos.add(doc.path);
    await expect(b.d.planes.purgarDocumento(doc)).rejects.toThrow('no se pudo borrar su archivo');
    expect(b.tablas.archivo_documentos).toHaveLength(0);
    delete o.errorBorrarArchivo;
    await b.d.planes.purgarDocumento(doc);
    expect(b.archivos.size).toBe(0);
    expect(b.log.map(l => l.split(' ').slice(0, 2).join(' '))).toEqual([
      'delete archivo_documentos',
      'borrar archivo',
      'delete archivo_documentos',
      'borrar archivo'
    ]);
  });
});

describe('D-03 · cuenta que perdió el permiso', () => {
  it('si no ve la ficha ni puede borrar el archivo, no dice que se eliminó', async () => {
    const b = base({}, { sinPermiso: ['storage'] });
    b.archivos.add('p/2026/a.pdf');
    const doc = { id: 'd', path: 'p/2026/a.pdf' } as Parameters<typeof b.d.planes.purgarDocumento>[0];
    await expect(b.d.planes.purgarDocumento(doc)).rejects.toThrow(SIN_EFECTO);
    expect(b.archivos.size).toBe(1);
  });
});

describe('D-04 · temas y revisiones completos, aunque pasen de 1000', () => {
  it('lee todas las páginas en el orden de la llave', async () => {
    const n = 2300;
    const b = base({
      tema_manual: Array.from({ length: n }, (_, i) => ({ row_key: 'k' + i, tema: 'obras' })).reverse(),
      cruce_revision: Array.from({ length: n }, (_, i) => ({ clave: 'c' + i, estado: 'confirmado' }))
    });
    expect(Object.keys(await b.d.cruces.temasManuales())).toHaveLength(n);
    expect(Object.keys(await b.d.cruces.revisiones())).toHaveLength(n);
    const justas = base({ tema_manual: Array.from({ length: 1000 }, (_, i) => ({ row_key: 'k' + i })) });
    expect(Object.keys(await justas.d.cruces.temasManuales())).toHaveLength(1000);
  });
  it('el inventario de archivos también sale completo', async () => {
    const b = base({
      pm_avances: Array.from({ length: 2300 }, (_, i) => ({ id: 'v' + i, soporte_path: 's' + i }))
    });
    const rutas = (await b.d.planes.inventarioArchivos()).map(x => x.path);
    expect(new Set(rutas).size).toBe(2300);
  });
});

describe('QA-4 · acción en un hallazgo ajeno', () => {
  it('lo dice con una frase clara', async () => {
    const b = base(
      {},
      {
        errores: {
          pm_acciones: { message: 'La acción no corresponde al plan de su hallazgo', code: 'P0001' }
        }
      }
    );
    await expect(b.d.planes.guardar('acc', { accion: 'x' })).rejects.toMatchObject({
      codigo: 'sin_permiso',
      message:
        'No se guardó la acción: no tiene permiso para agregarla a ese hallazgo, porque es de otra dependencia o no pertenece a este plan.'
    });
  });
});

describe('celular oculto · nunca se escribe de vuelta', () => {
  const fila = {
    organismo: 'O',
    cargo: 'C',
    nombre: 'Persona Ficticia',
    telefono: '********5566',
    correo: ''
  };
  const dep = {
    id: 1,
    nombre: 'D',
    secretarioNombre: '',
    correo: '',
    telefono: '********5566',
    activo: true
  };
  it('directo: la escritura no lleva el campo, y la base conserva el número', async () => {
    const b = base({ dependencias: [{ id: 1, telefono: '573001115566' }] });
    await b.d.directorio.guardar(fila);
    await b.d.catalogos.guardarDependencia(dep);
    expect(b.log.join()).not.toMatch(/telefono|\*/);
    expect(b.tablas.dependencias?.[0]).toMatchObject({ nombre: 'D', telefono: '573001115566' });
    await b.d.directorio.guardar({ ...fila, telefono: '573001112233' });
    await b.d.directorio.guardar({ ...fila, telefono: '' });
    expect(b.log.slice(-2).map(l => /"telefono":"(\d*)"/.exec(l)?.[1])).toEqual(['573001112233', '']);
  });
  it('registrar una notificación no guarda el número oculto; el completo sí', async () => {
    const b = base({});
    const n = { org: 'O', n: 1, nombre: 'P', correo: '', tpl: 't', canal: 'correo', texto: '' };
    const registrar = (tel: string) =>
      b.d.actividad.registrarNotificacion({ ...n, tel } as unknown as Parameters<
        typeof b.d.actividad.registrarNotificacion
      >[0]);
    await registrar('********5566');
    await registrar('573001112233');
    expect(b.log.map(l => /"telefono":"([^"]*)"/.exec(l)?.[1])).toEqual(['', '573001112233']);
  });
  it('por el backend: no se envía y lo explica', async () => {
    const llamadas: unknown[] = [];
    const api = datosApi({
      pedir: (...a: unknown[]) => (llamadas.push(a), Promise.resolve(undefined))
    } as unknown as Parameters<typeof datosApi>[0]);
    await expect(api.directorio.guardar(fila)).rejects.toThrow('el celular está oculto para su rol');
    await expect(api.catalogos.guardarDependencia(dep)).rejects.toThrow('el celular está oculto para su rol');
    expect(llamadas).toEqual([]);
  });
});
