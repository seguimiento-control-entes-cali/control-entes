// B-51: hace cada paso del escenario por los dos caminos y compara la respuesta y el EFECTO en la base (filas nuevas,
// cambiadas y borradas de todas las tablas, auditoría y fichas del Storage incluidas). Una diferencia se acepta solo si
// la explica una regla escrita (tolerancias.ts). Lo corre scripts/paridad.mjs.
import { crearClienteApi, FalloBackend } from '../../src/datos/api/cliente';
import { datosApi, type DatosApi } from '../../src/datos/api';
import { ErrorDatos } from '../../src/datos/contratos';
import { crearClienteSupabase, datosSupabase, tokenDeAcceso } from '../../src/datos/supabase';
import { Comparador, ordenarFilas, type Diferencia } from './comparar';
import { escenario, type Entrada, type Grupo, type Memoria, type Paso } from './escenario';
import { REGLAS, type Regla } from './tolerancias';

export type Desenlace =
  | { tipo: 'valor'; valor: unknown }
  | { tipo: 'rechazo'; codigo: string; mensaje: string }
  | { tipo: 'fallo'; mensaje: string };
export type Resultado =
  /** Misma respuesta (o mismo rechazo con el mismo texto) y mismo efecto. */
  | 'igual'
  /** Los dos rechazan, con otro código o texto. */
  | 'mensaje'
  /** El directo responde vacío o no hace nada (RLS) y el backend dice que no; ninguno cambió la base. */
  | 'negacion'
  /** Los dos responden, con otro valor. */
  | 'valor'
  /** Uno hace algo y el otro no, el efecto en la base es distinto o el backend falló. */
  | 'grave';
export interface Comparacion {
  grupo: Grupo;
  operacion: string;
  detalle: string;
  perfil: string;
  resultado: Resultado;
  regla?: string;
  directo: string;
  api: string;
  diferencias: Diferencia[];
  conEfecto: boolean;
}

interface CambiosTabla {
  nuevas: unknown[];
  cambiadas: unknown[];
  borradas: unknown[];
}
interface Efecto {
  directo: Record<string, CambiosTabla>;
  api: Record<string, CambiosTabla>;
  funciones: { directo: unknown[]; api: unknown[] };
}
type FetchSimple = (
  url: string,
  o: { method: string; body?: string }
) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;
const pedir = (globalThis as unknown as { fetch: FetchSimple }).fetch;

async function intentar(f: () => Promise<unknown>): Promise<Desenlace> {
  try {
    return { tipo: 'valor', valor: await f() };
  } catch (e) {
    if (e instanceof ErrorDatos) return { tipo: 'rechazo', codigo: e.codigo, mensaje: e.message };
    if (e instanceof FalloBackend) return { tipo: 'fallo', mensaje: `FalloBackend: ${e.message}` };
    return { tipo: 'fallo', mensaje: String((e as Error)?.stack ?? e).slice(0, 600) };
  }
}

/** Lo que la RLS devuelve cuando no deja ver nada (o no deja tocar ninguna fila). */
export function estaVacio(v: unknown): boolean {
  if (v === undefined || v === null || v === '') return true;
  if (Array.isArray(v)) return v.length === 0;
  if (typeof v !== 'object') return false;
  return Object.values(v as Record<string, unknown>).every(x => typeof x === 'boolean' || estaVacio(x));
}

const ordenar = (x: Record<string, CambiosTabla>) =>
  Object.fromEntries(
    Object.entries(x)
      .filter(([, c]) => c.nuevas.length + c.cambiadas.length + c.borradas.length > 0)
      .map(([t, c]) => [
        t,
        {
          nuevas: ordenarFilas(c.nuevas),
          cambiadas: ordenarFilas(c.cambiadas),
          borradas: ordenarFilas(c.borradas)
        }
      ])
  );

export function resolver(
  d: Desenlace,
  a: Desenlace,
  efecto: Efecto,
  comparador: Comparador
): { resultado: Resultado; diferencias: Diferencia[]; conEfecto: boolean } {
  const ed = ordenar(efecto.directo),
    ea = ordenar(efecto.api);
  const conEfecto = Object.keys(ed).length + Object.keys(ea).length > 0;
  const respuesta = d.tipo === 'valor' && a.tipo === 'valor' ? comparador.comparar(d.valor, a.valor) : [];
  const enBase = [
    ...comparador.comparar(ed, ea).map(x => ({ ...x, ruta: 'base: ' + x.ruta })),
    ...comparador
      .comparar(efecto.funciones.directo, efecto.funciones.api)
      .map(x => ({ ...x, ruta: 'llamada a la función: ' + x.ruta }))
  ];
  const diferencias = [...respuesta, ...enBase];
  const con = (resultado: Resultado) => ({ resultado, diferencias, conEfecto });
  if (d.tipo === 'fallo' || a.tipo === 'fallo') return con('grave');
  if (d.tipo === 'valor' && a.tipo === 'rechazo')
    return con(estaVacio(d.valor) && !conEfecto && !enBase.length ? 'negacion' : 'grave');
  if (d.tipo !== a.tipo || enBase.length) return con('grave');
  if (d.tipo === 'rechazo' && a.tipo === 'rechazo')
    return con(d.codigo === a.codigo && d.mensaje === a.mensaje ? 'igual' : 'mensaje');
  return con(respuesta.length ? 'valor' : 'igual');
}

const corto = (d: Desenlace): string =>
  d.tipo === 'valor'
    ? estaVacio(d.valor)
      ? 'vacío'
      : 'responde'
    : d.tipo === 'rechazo'
      ? `[${d.codigo}] ${d.mensaje}`
      : d.mensaje;

function reglaDe(c: Omit<Comparacion, 'regla'>): Regla | undefined {
  return REGLAS.find(
    r =>
      r.resultado === c.resultado &&
      r.operacion.test(c.operacion) &&
      (!r.detalle || r.detalle.test(c.detalle)) &&
      (!r.perfil || r.perfil.test(c.perfil)) &&
      (!r.directo || r.directo.test(c.directo)) &&
      (!r.api || r.api.test(c.api)) &&
      (!r.ruta || c.diferencias.every(x => r.ruta?.test(x.ruta)))
  );
}

/** Métodos de datos/api que el escenario no llamó: deben ser cero. */
function sinProbar(api: DatosApi, pasos: readonly Paso[]): string[] {
  const hechos = new Set(pasos.map(p => p.operacion));
  return Object.entries(api)
    .flatMap(([modulo, repo]) => Object.keys(repo).map(m => `${modulo}.${m}`))
    .filter(m => !hechos.has(m));
}

const recortar = (v: unknown): string => {
  const s = typeof v === 'string' ? v : (JSON.stringify(v) ?? String(v));
  return s.length > 300 ? s.slice(0, 300) + '…' : s;
};

export interface Informe {
  aprobado: boolean;
  markdown: string;
  sinProbar: string[];
  comparaciones: Comparacion[];
}

export async function correr(e: Entrada, avisar: (t: string) => void): Promise<Informe> {
  const comparador = new Comparador({ directo: e.directo, api: '{sin servidor}' }, Date.now());
  const clientes = new Map<string, { directo: DatosApi; api: DatosApi }>();
  for (const [perfil, s] of Object.entries(e.sesiones)) {
    const sb = crearClienteSupabase(e.directo, e.clave);
    const { error } = await sb.auth.setSession({ access_token: s.token, refresh_token: 'ficticio' });
    if (error) throw new Error(`No se pudo abrir la sesión ficticia de ${perfil}: ${error.message}`);
    clientes.set(perfil, {
      directo: datosSupabase(sb),
      api: datosApi(crearClienteApi(e.backend, () => tokenDeAcceso(sb)))
    });
  }
  const control = async (que: string, datos: unknown = null) => {
    const r = await pedir(`${e.directo}/_paridad/${que}`, { method: 'POST', body: JSON.stringify(datos) });
    if (!r.ok) throw new Error(`control ${que}: ${r.status}`);
    return r.json();
  };

  const pasos = escenario(e);
  const memoria = { directo: {} as Memoria, api: {} as Memoria };
  const comparaciones: Comparacion[] = [];
  for (const p of pasos) {
    const c = clientes.get(p.perfil);
    if (!c) throw new Error('perfil sin sesión: ' + p.perfil);
    if (p.sql) await control('sql', p.sql);
    const [d, a] = await Promise.all([
      intentar(() => p.hacer(c.directo, memoria.directo)),
      intentar(() => p.hacer(c.api, memoria.api))
    ]);
    const efecto = (await control('efecto')) as Efecto;
    const base = {
      grupo: p.grupo,
      operacion: p.operacion,
      detalle: p.detalle,
      perfil: p.perfil,
      directo: corto(d),
      api: corto(a),
      ...resolver(d, a, efecto, comparador)
    };
    const regla = base.resultado === 'igual' ? undefined : reglaDe(base);
    comparaciones.push({ ...base, regla: regla?.id });
    if (base.resultado !== 'igual' && !regla)
      avisar(
        `DIFERENCIA (${base.resultado}) ${p.operacion} · ${p.detalle} · ${p.perfil}\n` +
          `   directo: ${recortar(base.directo)}\n   api:     ${recortar(base.api)}` +
          base.diferencias
            .slice(0, 6)
            .map(
              x =>
                `\n   ${x.ruta}: ${x.motivo}\n      directo ${recortar(x.directo)}\n      api     ${recortar(x.api)}`
            )
            .join('')
      );
  }
  const clientesAdmin = clientes.get('admin');
  const faltan = clientesAdmin ? sinProbar(clientesAdmin.api, pasos) : ['(sin cliente)'];
  const nuevas = comparaciones.filter(c => c.resultado !== 'igual' && !c.regla);
  return {
    aprobado: nuevas.length === 0 && faltan.length === 0,
    markdown: resumen(comparaciones, faltan),
    sinProbar: faltan,
    comparaciones
  };
}

const GRUPOS: readonly Grupo[] = ['lectura', 'requerimientos', 'planes', 'sistema_cuentas'];
const clase = (id: string | undefined) => REGLAS.find(r => r.id === id)?.clase;

export function resumen(cs: readonly Comparacion[], faltan: readonly string[]): string {
  const cuantas = (f: (c: Comparacion) => boolean) => cs.filter(f).length;
  const celda = (s: string) => recortar(s).replace(/\|/g, '\\|').replace(/\s+/g, ' ');
  const filas = GRUPOS.map(g => {
    const de = cs.filter(c => c.grupo === g);
    const n = (f: (c: Comparacion) => boolean) => de.filter(f).length;
    return `| ${g} | ${de.length} | ${n(c => c.conEfecto)} | ${n(c => c.resultado === 'igual')} | ${n(c => clase(c.regla) === 'tolerada')} | ${n(c => clase(c.regla) === 'abierta')} | ${n(c => c.resultado !== 'igual' && !c.regla)} |`;
  });
  const usadas = REGLAS.map(r => ({ r, n: cuantas(c => c.regla === r.id) }));
  const nuevas = cs.filter(c => c.resultado !== 'igual' && !c.regla);
  return [
    '## B-51 · Paridad de los dos caminos de la 3.0',
    '',
    `${cs.length} comparaciones; ${cuantas(c => c.resultado === 'igual')} iguales (respuesta y efecto); **${nuevas.length} diferencias sin explicar**. Métodos de datos/api sin probar: ${faltan.length ? faltan.join(', ') : 'ninguno'}.`,
    '',
    '| Grupo | Comparaciones | Cambiaron la base | Iguales | Toleradas | Abiertas | Sin explicar |',
    '|---|---|---|---|---|---|---|',
    ...filas,
    '',
    '| Regla | Clase | Veces | Motivo |',
    '|---|---|---|---|',
    ...usadas.map(({ r, n }) => `| ${r.id} | ${r.clase} | ${n} | ${r.motivo} |`),
    '',
    ...(nuevas.length
      ? [
          '| Resultado | Operación | Perfil | Directo | Backend | Dónde |',
          '|---|---|---|---|---|---|',
          ...nuevas.map(
            c =>
              `| ${c.resultado} | ${c.operacion}: ${celda(c.detalle)} | ${c.perfil} | ${celda(c.directo)} | ${celda(c.api)} | ${celda(
                c.diferencias
                  .slice(0, 3)
                  .map(x => `${x.ruta} (${x.motivo})`)
                  .join('; ')
              )} |`
          )
        ]
      : []),
    ''
  ].join('\n');
}
