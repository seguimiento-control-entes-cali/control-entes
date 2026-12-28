// B-51: hace cada paso del escenario por los dos caminos y compara la respuesta y el EFECTO en la base (filas nuevas,
// cambiadas y borradas de todas las tablas, auditoría y fichas del Storage incluidas). Una diferencia se acepta solo si
// la explica una regla escrita (tolerancias.ts). Lo corre scripts/paridad.mjs.
import { crearClienteApi, FalloBackend } from '../../src/datos/api/cliente';
import { datosApi, ESCRITURAS, type DatosApi } from '../../src/datos/api';
import { ErrorDatos } from '../../src/datos/contratos';
import { crearClienteSupabase, datosSupabase, tokenDeAcceso } from '../../src/datos/supabase';
import aceptadas from './aceptadas.json';
import { Comparador, ordenarFilas, type Diferencia, type Ordenar } from './comparar';
import { escenario, type Entrada, type Grupo, type Memoria, type Paso } from './escenario';
import { REGLAS, SOLO_RECHAZOS, type Regla } from './tolerancias';

export type Desenlace =
  | { tipo: 'valor'; valor: unknown }
  | { tipo: 'rechazo'; codigo: string; mensaje: string }
  /** `contrato`: el backend rechazó el cuerpo por su forma (422) sin hacer nada; la app repite en Supabase. */
  | { tipo: 'fallo'; mensaje: string; contrato?: boolean };
export type Resultado =
  /** Misma respuesta (o mismo rechazo con el mismo texto) y mismo efecto. */
  | 'igual'
  /** Los dos rechazan, con otro código o texto. */
  | 'mensaje'
  /** El directo responde vacío o no hace nada (RLS) y el backend dice que no; ninguno cambió la base. */
  | 'negacion'
  /** El directo responde con datos y el backend dice que no hay permiso; nada cambió en la base. */
  | 'recorte'
  /** Escritura: el directo dice que sí, pero la RLS no guardó nada; el backend sí avisa que no se pudo. */
  | 'silencio'
  /** Los dos rechazan, y el directo deja además el archivo subido sin dueño en el depósito. */
  | 'huerfano'
  /** El directo rechaza con el texto de la base y el backend rechaza la forma del cuerpo (422 del contrato). */
  | 'contrato'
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
  /** Los dos caminos hicieron la operación (no fue un rechazo ni una escritura sin efecto). */
  logrado: boolean;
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
    if (e instanceof FalloBackend)
      return {
        tipo: 'fallo',
        mensaje: `FalloBackend: ${e.message}`,
        contrato: e.estado === 422 && e.seguroReintentar
      };
    return { tipo: 'fallo', mensaje: String((e as Error)?.stack ?? e).slice(0, 600) };
  }
}

/** Lo que la RLS devuelve cuando no deja ver nada (o no deja tocar ninguna fila). */
export function estaVacio(v: unknown): boolean {
  if (v === undefined || v === null || v === '') return true;
  if (Array.isArray(v)) return v.length === 0;
  if (typeof v !== 'object') return false;
  if (v instanceof ArrayBuffer) return v.byteLength === 0; // un archivo: no tiene claves, pero no está vacío
  // «hoy» (historico.radicados) es la fecha del servidor, no un dato que la RLS deje ver: no cuenta
  return Object.entries(v as Record<string, unknown>).every(
    ([k, x]) => k === 'hoy' || typeof x === 'boolean' || estaVacio(x)
  );
}

/** Pone en un orden fijo las filas SEGUIDAS que empatan en `campo` (lo único que ordena la consulta de la 3.0). */
export function desempatar(
  v: unknown,
  campo: NonNullable<Paso['empates']>,
  ordenar: Ordenar = ordenarFilas
): unknown {
  if (typeof campo !== 'string') {
    if (typeof v !== 'object' || v === null) return v;
    const o = v as Record<string, unknown>;
    return {
      ...o,
      ...Object.fromEntries(Object.entries(campo).map(([k, c]) => [k, desempatar(o[k], c, ordenar)]))
    };
  }
  if (!Array.isArray(v)) return v;
  const clave = (f: unknown) => JSON.stringify((f as Record<string, unknown> | null)?.[campo]);
  const salida: unknown[] = [];
  for (let i = 0; i < v.length; ) {
    let j = i + 1;
    while (j < v.length && clave(v[j]) === clave(v[i])) j++;
    salida.push(...ordenar(v.slice(i, j)));
    i = j;
  }
  return salida;
}

/** ¿La única diferencia de efecto son archivos nuevos que solo dejó el directo en el depósito? */
const soloHuerfanos = (ed: Record<string, CambiosTabla>, ea: Record<string, CambiosTabla>) => {
  const x = ed['storage.objects'];
  return (
    Object.keys(ea).length === 0 &&
    Object.keys(ed).length === 1 &&
    !!x &&
    x.nuevas.length > 0 &&
    x.cambiadas.length + x.borradas.length === 0
  );
};

const ordenarEfecto = (x: Record<string, CambiosTabla>, filas: Ordenar) =>
  Object.fromEntries(
    Object.entries(x)
      .filter(([, c]) => c.nuevas.length + c.cambiadas.length + c.borradas.length > 0)
      .map(([t, c]) => [
        t,
        {
          nuevas: filas(c.nuevas),
          cambiadas: filas(c.cambiadas),
          borradas: filas(c.borradas)
        }
      ])
  );

export function resolver(
  d: Desenlace,
  a: Desenlace,
  efecto: Efecto,
  comparador: Comparador,
  o: { escritura?: boolean; empates?: Paso['empates'] } = {}
): { resultado: Resultado; diferencias: Diferencia[]; conEfecto: boolean } {
  const filasD = comparador.ordenar('directo'),
    filasA = comparador.ordenar('api');
  const ed = ordenarEfecto(efecto.directo, filasD),
    ea = ordenarEfecto(efecto.api, filasA);
  const conEfecto = Object.keys(ed).length + Object.keys(ea).length > 0;
  const preparar = (v: unknown, filas: Ordenar) =>
    o.empates === undefined ? v : desempatar(v, o.empates, filas);
  const respuesta =
    d.tipo === 'valor' && a.tipo === 'valor'
      ? comparador.comparar(preparar(d.valor, filasD), preparar(a.valor, filasA))
      : [];
  const enBase = [
    ...comparador.comparar(ed, ea).map(x => ({ ...x, ruta: 'base: ' + x.ruta })),
    ...comparador
      .comparar(efecto.funciones.directo, efecto.funciones.api)
      .map(x => ({ ...x, ruta: 'llamada a la función: ' + x.ruta }))
  ];
  const diferencias = [...respuesta, ...enBase];
  const con = (resultado: Resultado) => ({ resultado, diferencias, conEfecto });
  const limpio = !conEfecto && !enBase.length;
  if (d.tipo === 'rechazo' && a.tipo === 'fallo' && a.contrato)
    return con(limpio || soloHuerfanos(ed, ea) ? 'contrato' : 'grave');
  if (d.tipo === 'fallo' || a.tipo === 'fallo') return con('grave');
  if (d.tipo === 'valor' && a.tipo === 'rechazo') {
    if (!limpio) return con('grave');
    if (o.escritura) return con('silencio');
    if (estaVacio(d.valor)) return con('negacion');
    return con(a.codigo === 'sin_permiso' || a.codigo === 'cuenta_inactiva' ? 'recorte' : 'grave');
  }
  if (d.tipo === 'rechazo' && a.tipo === 'rechazo' && soloHuerfanos(ed, ea)) return con('huerfano');
  if (d.tipo !== a.tipo || enBase.length) return con('grave');
  if (d.tipo === 'rechazo' && a.tipo === 'rechazo')
    return con(d.codigo === a.codigo && d.mensaje === a.mensaje ? 'igual' : 'mensaje');
  return con(respuesta.length ? 'valor' : 'igual');
}

/** Huella de la última fila de auditoría que dejó el paso en esa base. */
function ultimaHuella(x: Record<string, CambiosTabla>): string | undefined {
  const filas = (x['public.audit_log']?.nuevas ?? []) as { id: number; hash: string }[];
  return filas.reduce<{ id: number; hash: string } | undefined>(
    (m, f) => (!m || f.id > m.id ? f : m),
    undefined
  )?.hash;
}

const corto = (d: Desenlace): string =>
  d.tipo === 'valor'
    ? estaVacio(d.valor)
      ? 'vacío'
      : typeof d.valor === 'number'
        ? `responde ${d.valor}`
        : 'responde'
    : d.tipo === 'rechazo'
      ? `[${d.codigo}] ${d.mensaje}`
      : d.mensaje;

function reglaDe(c: Omit<Comparacion, 'regla'>): Regla | undefined {
  return REGLAS.find(
    r =>
      [r.resultado].flat().includes(c.resultado) &&
      r.operacion.test(c.operacion) &&
      (!r.detalle || r.detalle.test(c.detalle)) &&
      (!r.perfil || r.perfil.test(c.perfil)) &&
      (!r.directo || r.directo.test(c.directo)) &&
      (!r.api || r.api.test(c.api)) &&
      (!r.ruta || c.diferencias.every(x => r.ruta?.test(x.ruta))) &&
      (!r.porque || c.diferencias.every(x => r.porque?.test(x.motivo))) &&
      (!r.valores || c.diferencias.every(x => r.valores?.(x.directo, x.api)))
  );
}

/** Regla → «operación: detalle» → perfiles en los que se dio, en el orden del escenario. */
export type Inventario = Readonly<Record<string, Readonly<Record<string, string>>>>;
export function inventario(
  cs: readonly Pick<Comparacion, 'regla' | 'operacion' | 'detalle' | 'perfil'>[]
): Inventario {
  const salida: Record<string, Record<string, string>> = {};
  for (const r of [...new Set(REGLAS.map(x => x.id))]) {
    const casos: Record<string, string> = {};
    for (const c of cs.filter(x => x.regla === r)) {
      const k = `${c.operacion}: ${c.detalle}`;
      casos[k] = casos[k] ? `${casos[k]} ${c.perfil}` : c.perfil;
    }
    salida[r] = casos;
  }
  return salida;
}
/**
 * Casos que una regla cubre de más o de menos frente a aceptadas.json. De más: un defecto nuevo que cabe en una regla
 * vieja. De menos: el backend dejó de hacer algo que se decidió (p. ej. ocultar el celular) y quedó «igual» al directo.
 */
export function fueraDeInventario(real: Inventario, esperado: Inventario): string[] {
  const salida: string[] = [];
  for (const r of new Set([...Object.keys(real), ...Object.keys(esperado)]))
    for (const k of new Set([...Object.keys(real[r] ?? {}), ...Object.keys(esperado[r] ?? {})])) {
      const hay = (real[r]?.[k] ?? '').split(' ').filter(Boolean),
        van = (esperado[r]?.[k] ?? '').split(' ').filter(Boolean);
      const mas = hay.filter(p => !van.includes(p)),
        menos = van.filter(p => !hay.includes(p));
      if (mas.length) salida.push(`${r} cubre de más ${k} · ${mas.join(', ')}`);
      if (menos.length) salida.push(`${r} ya no se da en ${k} · ${menos.join(', ')}`);
    }
  return salida;
}

/**
 * Pasos que se intentan con varios perfiles y que NINGUNO logró por los dos caminos: ahí solo se compararon rechazos y
 * el escenario no probó la operación. Deben ser cero.
 */
function sinLograr(cs: readonly Comparacion[]): string[] {
  const bloques = new Map<string, Comparacion[]>();
  for (const c of cs) {
    const k = `${c.operacion}: ${c.detalle}`;
    bloques.set(k, [...(bloques.get(k) ?? []), c]);
  }
  return [...bloques]
    .filter(([, xs]) => xs.length > 1 && !xs.some(x => x.logrado))
    .map(([k, xs]) => `${k} → ${xs.map(x => `${x.perfil}: ${x.directo}`).join(' / ')}`);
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
  /** Lo que habría que guardar en aceptadas.json si el cambio es intencional. */
  aceptadas: Inventario;
}

export async function correr(e: Entrada, avisar: (t: string) => void): Promise<Informe> {
  const comparador = new Comparador({ directo: e.directo, api: e.servidorApi }, Date.now());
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
    const [modulo, metodo] = p.operacion.split('.') as [keyof typeof ESCRITURAS, string];
    const escritura = ESCRITURAS[modulo].includes(metodo);
    const resuelto = resolver(d, a, efecto, comparador, { escritura, empates: p.empates });
    comparador.avanzarCadena(ultimaHuella(efecto.directo), ultimaHuella(efecto.api));
    const base = {
      grupo: p.grupo,
      operacion: p.operacion,
      detalle: p.detalle,
      perfil: p.perfil,
      directo: corto(d),
      api: corto(a),
      ...resuelto,
      logrado: d.tipo === 'valor' && a.tipo === 'valor'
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
  const huecos = sinLograr(comparaciones).filter(x => !SOLO_RECHAZOS.some(r => r.test(x)));
  for (const h of huecos) avisar('SIN LOGRAR ' + h);
  const reales = inventario(comparaciones);
  const fuera = fueraDeInventario(reales, aceptadas);
  for (const f of fuera) avisar('FUERA DE INVENTARIO ' + f);
  return {
    aprobado: nuevas.length === 0 && faltan.length === 0 && huecos.length === 0 && fuera.length === 0,
    markdown: resumen(comparaciones, faltan, huecos, fuera),
    sinProbar: faltan,
    comparaciones,
    aceptadas: reales
  };
}

const GRUPOS: readonly Grupo[] = ['lectura', 'requerimientos', 'planes', 'sistema_cuentas'];
const claseDe = (id: string | undefined) => REGLAS.find(r => r.id === id)?.clase;

export function resumen(
  cs: readonly Comparacion[],
  faltan: readonly string[],
  huecos: readonly string[] = [],
  fuera: readonly string[] = []
): string {
  const cuantas = (f: (c: Comparacion) => boolean) => cs.filter(f).length;
  const celda = (s: string) => recortar(s).replace(/\|/g, '\\|').replace(/\s+/g, ' ');
  const filas = GRUPOS.map(g => {
    const de = cs.filter(c => c.grupo === g);
    const n = (f: (c: Comparacion) => boolean) => de.filter(f).length;
    return `| ${g} | ${de.length} | ${n(c => c.conEfecto)} | ${n(c => c.resultado === 'igual')} | ${n(c => claseDe(c.regla) === 'tolerada')} | ${n(c => claseDe(c.regla) === 'directo')} | ${n(c => claseDe(c.regla) === 'abierta')} | ${n(c => c.resultado !== 'igual' && !c.regla)} |`;
  });
  const usadas = REGLAS.filter((r, i) => REGLAS.findIndex(x => x.id === r.id) === i).map(r => ({
    r,
    n: cuantas(c => c.regla === r.id)
  }));
  const nuevas = cs.filter(c => c.resultado !== 'igual' && !c.regla);
  return [
    '## B-51 · Paridad de los dos caminos de la 3.0',
    '',
    `${cs.length} comparaciones; ${cuantas(c => c.resultado === 'igual')} iguales (respuesta y efecto); **${nuevas.length} diferencias sin explicar**. Métodos de datos/api sin probar: ${faltan.length ? faltan.join(', ') : 'ninguno'}. Pasos que nadie logró: ${huecos.length ? huecos.join('; ') : 'ninguno'}. Casos aceptados de más o de menos (aceptadas.json): ${fuera.length ? fuera.length : 'ninguno'}.`,
    '',
    '| Grupo | Comparaciones | Cambiaron la base | Iguales | Toleradas | Defecto del directo | Abiertas | Sin explicar |',
    '|---|---|---|---|---|---|---|---|',
    ...filas,
    '',
    '| Regla | Clase | Veces | Motivo |',
    '|---|---|---|---|',
    ...usadas.map(({ r, n }) => `| ${r.id} | ${r.clase} | ${n} | ${r.motivo} |`),
    '',
    ...(fuera.length ? [...fuera.map(f => '- ' + celda(f)), ''] : []),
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
