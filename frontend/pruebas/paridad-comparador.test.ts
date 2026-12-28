// B-51: el comparador de los dos caminos debe VER las diferencias reales y aceptar solo lo que cada camino genera por su
// cuenta (docs/backend/B51_PARIDAD.md §3). Si esta prueba se relaja, «0 diferencias» deja de significar algo.
import { describe, expect, it } from 'vitest';
import { Comparador, ordenarFilas, SOLO_API, SOLO_DIRECTO } from './paridad/comparar';
import {
  desempatar,
  estaVacio,
  fueraDeInventario,
  inventario,
  resolver,
  type Desenlace,
  type Resultado
} from './paridad/ejecutar';
import { REGLAS } from './paridad/tolerancias';

const INICIO = Date.parse('2026-12-16T12:00:00Z');
const nuevo = () =>
  new Comparador({ directo: 'http://127.0.0.1:1', api: 'http://127.0.0.1:2' }, INICIO, () => INICIO + 60_000);
const U1 = '11111111-1111-4111-8111-111111111111',
  U2 = '22222222-2222-4222-8222-222222222222',
  U3 = '33333333-3333-4333-8333-333333333333';
const SIN_EFECTO = { directo: {}, api: {}, funciones: { directo: [], api: [] } };
const fila = (x: unknown) => ({ pm_x: { nuevas: [x], cambiadas: [], borradas: [] } });
const b64 = (o: unknown) =>
  (globalThis as unknown as { btoa(s: string): string })
    .btoa(JSON.stringify(o))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

describe('Comparador: lo que NO deja pasar', () => {
  it.each([
    ['número', { n: 1 }, { n: 2 }],
    ['número como texto', { n: 1.5 }, { n: '1.5' }],
    ['null y texto vacío', { n: null }, { n: '' }],
    ['null y ausente', { n: null }, {}],
    ['null y lista vacía', { traslados: null }, { traslados: [] }],
    ['una fila de menos', [1, 2], [1]],
    ['otro orden', ['a', 'b'], ['b', 'a']],
    ['texto', 'No se pudo guardar', 'No se pudo guardar.'],
    ['ORFEO de 14 dígitos', '20264110000001', '20264110000002'],
    ['contenido', new Uint8Array([1, 2]), new Uint8Array([1, 3])],
    ['fecha sin hora', '2026-12-16', '2026-12-17'],
    ['zona de la hora', '2026-12-16T12:00:01+00:00', '2026-12-16T12:00:01Z'],
    ['hora fuera de la corrida', '2026-11-01T12:00:01Z', '2026-11-01T12:00:02Z'],
    ['otro instante, con la misma forma', '2026-11-01T12:00:01.5+00:00', '2026-11-01T12:00:01.500001+00:00'],
    ['otra hora en el nombre de un documento', 'x/2026/mxpr2ks2-a.pdf', 'x/2026/aaaaaaaa-a.pdf'],
    ['huella de un archivo', { soporte_hash: 'a'.repeat(64) }, { soporte_hash: 'b'.repeat(64) }],
    ['huella que devuelve un cierre', { hash: 'a'.repeat(64) }, { hash: 'b'.repeat(64) }],
    ['id sembrado cambiado', '00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002']
  ])('%s', (_n, d, a) => {
    expect(nuevo().comparar(d, a).length).toBeGreaterThan(0);
  });
  it('un id generado que cambia de pareja (apunta a otra fila)', () => {
    const c = nuevo();
    expect(c.comparar([U1], [U2])).toEqual([]);
    expect(c.comparar([U1], [U3])).toHaveLength(1);
    expect(c.comparar([U3], [U2])).toHaveLength(1);
    expect(c.comparar([U1, U1], [U2, U2])).toEqual([]);
  });
  it('un enlace firmado a otro archivo o con otra duración', () => {
    const enlace = (puerto: number, url: string, dura: number, iat = 100) =>
      `http://127.0.0.1:${puerto}/x?token=eyJhbGciOiJIUzI1NiJ9.${b64({ url, iat, exp: iat + dura })}.abc`;
    expect(nuevo().comparar(enlace(1, 'a.pdf', 300), enlace(2, 'a.pdf', 300, 107))).toEqual([]);
    expect(nuevo().comparar(enlace(1, 'a.pdf', 300), enlace(2, 'b.pdf', 300))).toHaveLength(1);
    expect(nuevo().comparar(enlace(1, 'a.pdf', 300), enlace(2, 'a.pdf', 120))).toHaveLength(1);
    // Storage lee el reloj dos veces: 1 s de más es el cambio de segundo; 2 s, otra duración
    expect(nuevo().comparar(enlace(1, 'a.pdf', 301), enlace(2, 'a.pdf', 300))).toEqual([]);
    expect(nuevo().comparar(enlace(1, 'a.pdf', 300), enlace(2, 'a.pdf', 302))).toHaveLength(1);
    expect(nuevo().comparar(enlace(1, 'a.pdf', 300), enlace(2, 'a.pdf', NaN))).toHaveLength(1);
  });
});

describe('Comparador: lo que cada camino genera', () => {
  it('ids, huellas de la auditoría, horas de la corrida y nombres de archivo con la hora', () => {
    const c = nuevo();
    const de = (u: string, h: string, ms: number, hora: string) => ({
      id: u,
      hash: h.repeat(64),
      prev_hash: '0',
      path: `pm/${u}/a_${ms}.pdf`,
      hora
    });
    expect(
      c.comparar(
        de(U1, 'a', INICIO + 5, '2026-12-16T12:00:01.123456+00:00'),
        de(U2, 'b', INICIO + 9, '2026-12-16T12:00:02.1+00:00')
      )
    ).toEqual([]);
  });
  it('el mismo instante escrito con otra cantidad de ceros es una diferencia (AD-33: un solo formato)', () => {
    expect(nuevo().comparar('2026-11-01T12:00:01.5+00:00', '2026-11-01T12:00:01.500000+00:00')).toHaveLength(
      1
    );
    expect(nuevo().comparar('2026-11-01T12:00:01+00:00', '2026-11-01T12:00:01.000000+00:00')).toHaveLength(1);
  });
  it('la transacción de la auditoría: parejas fijas, no cualquier número', () => {
    const c = nuevo();
    expect(c.comparar([{ txid: 5 }, { txid: 5 }], [{ txid: 9 }, { txid: 9 }])).toEqual([]);
    expect(c.comparar([{ txid: 6 }, { txid: 6 }], [{ txid: 10 }, { txid: 11 }])).toHaveLength(1);
  });
  it('la cadena de auditoría sigue de la última huella de SU base, no de otra', () => {
    const [h1, h2, h3] = ['a', 'b', 'c'].map(x => x.repeat(64));
    const c = nuevo();
    expect(c.comparar({ prev_hash: '', hash: h1 }, { prev_hash: '', hash: h2 })).toEqual([]);
    c.avanzarCadena(h1, h2);
    expect(c.comparar({ prev_hash: h1 }, { prev_hash: h2 })).toEqual([]);
    c.avanzarCadena(h3, undefined); // un paso que solo auditó el directo
    expect(c.comparar({ prev_hash: h3 }, { prev_hash: h2 })).toEqual([]);
    expect(c.comparar({ prev_hash: h1 }, { prev_hash: h3 })).toHaveLength(1);
  });
  it('desempata solo las filas seguidas con el mismo valor de orden', () => {
    const f = (o: string, n: number) => ({ o, n });
    expect(desempatar([f('a', 2), f('a', 1), f('b', 1)], 'o')).toEqual([f('a', 1), f('a', 2), f('b', 1)]);
    expect(desempatar([f('b', 1), f('a', 2)], 'o')).toEqual([f('b', 1), f('a', 2)]);
  });
  it('desempata cada lista de la respuesta, y toda la lista si la consulta no ordena', () => {
    const f = (o: number, n: number) => ({ o, n });
    expect(desempatar({ x: [f(1, 2), f(1, 1)], otra: [2, 1] }, { x: 'o' })).toEqual({
      x: [f(1, 1), f(1, 2)],
      otra: [2, 1]
    });
    expect(desempatar([f(2, 1), f(1, 1)], '')).toEqual([f(1, 1), f(2, 1)]);
  });
  it('dos filas iguales salvo a quién apuntan se emparejan por los ids ya vistos', () => {
    const c = nuevo();
    c.comparar([U1, U2], [U3, U1]); // U1↔U3 y U2↔U1
    const directo = c.ordenar('directo')([{ plan: U2 }, { plan: U1 }]),
      api = c.ordenar('api')([{ plan: U3 }, { plan: U1 }]);
    expect(c.comparar(directo, api)).toEqual([]);
  });
  it('dice cuándo un campo solo lo trae un lado', () => {
    expect(nuevo().comparar({ a: 1 }, {})[0]?.motivo).toBe(SOLO_DIRECTO);
    expect(nuevo().comparar({}, { a: null })[0]?.motivo).toBe(SOLO_API);
    expect(nuevo().comparar({ a: undefined }, {})).toEqual([]);
  });
  it('ordena por la huella de un archivo: es la misma en los dos lados', () => {
    const [x, y] = ['a', 'b'].map(h => ({ id: U1, sha256: h.repeat(64) }));
    expect(ordenarFilas([y, x])).toEqual([x, y]);
  });
  it('ordena las filas nuevas sin mirar lo generado', () => {
    expect(
      ordenarFilas([
        { id: U1, n: 2 },
        { id: U3, n: 1 }
      ])
    ).toEqual([
      { id: U3, n: 1 },
      { id: U1, n: 2 }
    ]);
  });
});

describe('reglas: cada una acepta solo lo suyo', () => {
  it('los defectos corregidos del camino directo ya no tienen regla: si vuelven, la comparación falla', () => {
    const cubre = (op: string, detalle: string, perfil: string, resultado: Resultado) =>
      REGLAS.some(
        r =>
          r.operacion.test(op) &&
          (!r.detalle || r.detalle.test(detalle)) &&
          (!r.perfil || r.perfil.test(perfil)) &&
          ([] as Resultado[]).concat(r.resultado).includes(resultado)
      );
    expect(cubre('planes.guardar', 'plan: actualizar', 'secB', 'silencio')).toBe(false); // D-01
    expect(cubre('cruces.guardarTema', 'volver al automático', 'secA', 'silencio')).toBe(false); // D-01
    expect(cubre('requerimientos.cerrar', 'el de la dependencia A', 'secB', 'huerfano')).toBe(false); // D-02
    expect(cubre('planes.purgarDocumento', 'sin pasar por la papelera', 'admin', 'grave')).toBe(false); // D-03
    expect(cubre('cruces.temasManuales', 'con más de 1000 temas', 'admin', 'valor')).toBe(false); // D-04
  });
  const caso = (operacion: string, perfil: string, regla = 'T-17') => ({
    regla,
    operacion,
    perfil,
    detalle: 'x'
  });
  it('un caso de más o de menos se ve', () => {
    const esperado = inventario([caso('a.b', 'enlA'), caso('a.b', 'secA')]);
    expect(esperado['T-17']).toEqual({ 'a.b: x': 'enlA secA' });
    expect(fueraDeInventario(esperado, esperado)).toEqual([]);
    expect(fueraDeInventario(inventario([caso('a.b', 'enlA')]), esperado)).toEqual([
      'T-17 ya no se da en a.b: x · secA'
    ]);
    expect(
      fueraDeInventario(
        inventario([caso('a.b', 'enlA'), caso('a.b', 'secA'), caso('a.b', 'admin')]),
        esperado
      )
    ).toEqual(['T-17 cubre de más a.b: x · admin']);
  });
  it('el celular oculto son los últimos 4 del mismo número', () => {
    const v = REGLAS.find(r => r.id === 'T-17')?.valores;
    expect(v?.('573001112233', '********2233')).toBe(true);
    for (const a of ['********9999', '', null, '*******12233']) expect(v?.('573001112233', a)).toBe(false);
  });
  it('los campos de más son los que el contrato no declara, por operación', () => {
    const de = (op: string) => REGLAS.filter(r => r.id === 'T-10' && r.operacion.test(op));
    expect(de('sistema.eventos').some(r => r.ruta?.test('[0].created_at'))).toBe(false);
    expect(de('requerimientos.lista').some(r => r.ruta?.test('[0].id'))).toBe(false);
    expect(de('requerimientos.lista')[0]?.ruta?.test('[0].semaforo')).toBe(true);
  });
});

describe('resolver: respuesta y efecto en la base', () => {
  const ok = (valor: unknown = undefined): Desenlace => ({ tipo: 'valor', valor });
  const no = (mensaje: string): Desenlace => ({ tipo: 'rechazo', codigo: 'otro', mensaje });
  const r = (d: Desenlace, a: Desenlace, efecto: Parameters<typeof resolver>[2] = SIN_EFECTO) =>
    resolver(d, a, efecto, nuevo()).resultado;
  it('clasifica cada caso', () => {
    expect(r(ok(1), ok(1))).toBe('igual');
    expect(r(ok(1), ok(2))).toBe('valor');
    expect(r(no('a'), no('a'))).toBe('igual');
    expect(r(no('a'), no('b'))).toBe('mensaje');
    expect(r(ok([]), no('sin permiso'))).toBe('negacion');
    expect(r(ok([1]), no('otra cosa'))).toBe('grave');
    expect(r(ok([1]), { tipo: 'rechazo', codigo: 'sin_permiso', mensaje: 'x' })).toBe('recorte');
    expect(r(no('a'), { tipo: 'fallo', mensaje: 'estado 422', contrato: true })).toBe('contrato');
    expect(r(ok([1]), { tipo: 'fallo', mensaje: 'estado 422', contrato: true })).toBe('grave');
    expect(r(no('sin permiso'), ok([]))).toBe('grave');
    expect(r(ok(), { tipo: 'fallo', mensaje: 'estado 500' })).toBe('grave');
  });
  it('una escritura que el directo da por hecha y no guardó nada, y un archivo suelto', () => {
    const escribe = (d: Desenlace, a: Desenlace, efecto: Parameters<typeof resolver>[2]) =>
      resolver(d, a, efecto, nuevo(), { escritura: true }).resultado;
    expect(escribe(ok('id'), no('no existe'), SIN_EFECTO)).toBe('silencio');
    expect(escribe(ok('id'), no('no existe'), { ...SIN_EFECTO, directo: fila({ n: 1 }) })).toBe('grave');
    const suelto = { 'storage.objects': { nuevas: [{ name: 'x' }], cambiadas: [], borradas: [] } };
    expect(escribe(no('a'), no('a'), { ...SIN_EFECTO, directo: suelto })).toBe('huerfano');
    expect(escribe(no('a'), no('a'), { ...SIN_EFECTO, api: suelto })).toBe('grave');
    expect(escribe(no('a'), no('a'), { ...SIN_EFECTO, directo: { ...suelto, ...fila(1) } })).toBe('grave');
  });
  it('la misma respuesta con otro efecto en la base es grave', () => {
    const efecto = (d: unknown, a: unknown) => ({ ...SIN_EFECTO, directo: fila(d), api: fila(a) });
    expect(r(ok(), ok(), efecto({ n: 1 }, { n: 1 }))).toBe('igual');
    expect(r(ok(), ok(), efecto({ n: 1 }, { n: 2 }))).toBe('grave');
    expect(r(ok(), ok(), { ...SIN_EFECTO, directo: fila({ n: 1 }) })).toBe('grave');
    // Un «vacío» que sí escribió no se toma como una negación
    expect(r(ok(), no('sin permiso'), { ...SIN_EFECTO, directo: fila({ n: 1 }) })).toBe('grave');
  });
  it('la llamada a una función del servidor con otro cuerpo es grave', () => {
    const funciones = { directo: [{ cuerpo: { id: 1 } }], api: [{ cuerpo: { id: 2 } }] };
    expect(r(ok(), ok(), { ...SIN_EFECTO, funciones })).toBe('grave');
  });
  it('vacío es lo que la RLS devuelve sin permiso', () => {
    expect([undefined, null, [], {}, { filas: [], corte: '' }].every(estaVacio)).toBe(true);
    expect([0, 1, [1], { a: 1 }, 'x', new Uint8Array([1]).buffer].some(estaVacio)).toBe(false);
    // historico.radicados trae «hoy» (fecha del servidor) aunque la RLS no deje ver ninguna fila
    expect(estaVacio({ filas: [], corte: '', hoy: '2026-12-28' })).toBe(true);
    expect(estaVacio({ filas: [{ orfE: 'x' }], corte: '', hoy: '2026-12-28' })).toBe(false);
    expect(estaVacio({ fecha: '2026-12-28' })).toBe(false);
  });
});
