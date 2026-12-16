// B-51 (docs/backend/B51_PARIDAD.md): comparador de lo que devuelven los dos caminos de la 3.0.
// Compara EXACTO, salvo los valores que cada camino genera por su cuenta al escribir (no pueden ser iguales: son dos
// escrituras en dos bases): identificadores uuid, huellas, horas de la corrida, la hora en milisegundos de los nombres de
// archivo, el número de transacción de la auditoría y la firma de los enlaces temporales. Las huellas solo pueden variar
// en la cadena de auditoría (llevan la hora): la del MISMO archivo debe ser idéntica en los dos caminos. Esos no se ignoran: deben ser del mismo tipo y formato, la pareja
// (valor del directo, valor del backend) debe ser siempre la misma y las horas deben caer dentro de la corrida.

export interface Diferencia {
  /** Dónde está, p. ej. `planes[2].cuantia`. */
  ruta: string;
  directo: unknown;
  api: unknown;
  motivo: string;
}

/** Un campo que solo trae uno de los dos (no es lo mismo que traerlo en null). */
export const SOLO_DIRECTO = 'campo que solo trae el directo';
export const SOLO_API = 'campo que solo trae el backend';

const PIEZAS: readonly [tipo: string, re: string][] = [
  ['jwt', 'eyJ[\\w-]+\\.[\\w-]+\\.[\\w-]+'],
  ['hora', '\\d{4}-\\d\\d-\\d\\d[T ]\\d\\d:\\d\\d:\\d\\d(?:\\.\\d+)?(?:Z|[+-]\\d\\d(?::?\\d\\d)?)?'],
  ['uuid', '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'],
  ['huella', '(?<![0-9a-f])(?:[0-9a-f]{64}|[0-9a-f]{32})(?![0-9a-f])'],
  ['ms', '(?<!\\d)\\d{13}(?!\\d)'],
  // rutaDocumento (dominio/planes-memoria.ts): <plan>/<año>/<hora en base 36>-<nombre>
  // (storage.objects.path_tokens trae esa última parte sola)
  ['ms36', '(?:(?<=\\/\\d{4}\\/)|(?<=^))m[0-9a-z]{7}(?=-)']
];
const RE = new RegExp(PIEZAS.map(([t, re]) => `(?<${t}>${re})`).join('|'), 'g');

interface Pieza {
  tipo: string;
  valor: string;
}
function trocear(s: string): { fijo: string; piezas: Pieza[] } {
  const piezas: Pieza[] = [];
  const fijo = s.replace(RE, (valor, ...resto) => {
    const grupos = resto[resto.length - 1] as Record<string, string | undefined>;
    const tipo = Object.keys(grupos).find(k => grupos[k] !== undefined) ?? '?';
    piezas.push({ tipo, valor });
    return `<${tipo}>`;
  });
  return { fijo, piezas };
}

const esObjeto = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const base64 = (s: string): string =>
  (globalThis as unknown as { atob(s: string): string }).atob(s.replace(/-/g, '+').replace(/_/g, '/'));

/** Los bytes se comparan por su contenido exacto. */
function aBytes(v: unknown): string | null {
  if (v instanceof ArrayBuffer) v = new Uint8Array(v);
  if (!(v instanceof Uint8Array)) return null;
  return `bytes(${v.length}):` + [...v].map(b => b.toString(16).padStart(2, '0')).join('');
}

/** Las huellas de la cadena de auditoría (hash y prev_hash de una misma fila) sí dependen de cada base. */
const esDeLaCadena = (fila: Record<string, unknown>, k: string): boolean =>
  'prev_hash' in fila && (k === 'hash' || k === 'prev_hash');

/** Texto de un valor sin lo generado: sirve para poner en el mismo orden las filas nuevas de las dos bases. */
export function esqueleto(
  v: unknown,
  conocido: (valor: string) => string = () => '',
  encadenada = false
): string {
  if (typeof v === 'string') {
    const { fijo, piezas } = trocear(v);
    return JSON.stringify(
      fijo + piezas.map(p => (p.tipo === 'huella' && !encadenada ? p.valor : conocido(p.valor))).join('')
    );
  }
  if (Array.isArray(v)) return '[' + v.map(x => esqueleto(x, conocido)).join(',') + ']';
  if (esObjeto(v))
    return (
      '{' +
      Object.keys(v)
        .sort()
        .map(k => k + ':' + esqueleto(v[k], conocido, esDeLaCadena(v, k)))
        .join(',') +
      '}'
    );
  return String(v);
}
export type Ordenar = (filas: readonly unknown[]) => unknown[];
export const ordenarFilas = (filas: readonly unknown[], conocido?: (valor: string) => string): unknown[] =>
  filas
    .map(f => [esqueleto(f, conocido), f] as const)
    .sort((x, y) => (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0))
    .map(x => x[1]);

export class Comparador {
  /** Parejas de valores generados ya vistas (uuid y huellas), en los dos sentidos. */
  private readonly deDirecto = new Map<string, string>();
  private readonly deApi = new Map<string, string>();
  /** Última huella de la auditoría en cada base: de ahí debe seguir la cadena del paso siguiente. */
  private cadena: { directo: string; api: string } | null = null;
  constructor(
    private readonly servidores: { directo: string; api: string },
    private readonly inicio: number,
    private readonly ahora: () => number = Date.now
  ) {}

  /** Se llama tras cada paso con la última huella de auditoría de cada base (si ese lado escribió). */
  avanzarCadena(directo: string | undefined, api: string | undefined): void {
    if (!directo && !api) return;
    this.cadena = { directo: directo ?? this.cadena?.directo ?? '', api: api ?? this.cadena?.api ?? '' };
  }

  /**
   * Orden de las filas de un lado. Dos filas iguales salvo a quién apuntan (p. ej. el mismo hallazgo importado en dos
   * planes) se distinguen por la pareja, ya vista, de los ids que traen.
   */
  ordenar(lado: 'directo' | 'api'): Ordenar {
    const conocido = (v: string) =>
      lado === 'directo' ? (this.deDirecto.has(v) ? v : '') : (this.deApi.get(v) ?? '');
    return filas => ordenarFilas(filas, conocido);
  }

  comparar(directo: unknown, api: unknown): Diferencia[] {
    const salida: Diferencia[] = [];
    this.recorrer('', directo, api, salida);
    return salida;
  }

  private recorrer(ruta: string, d: unknown, a: unknown, salida: Diferencia[], encadenada = false): void {
    const anotar = (motivo: string) => salida.push({ ruta: ruta || '(valor)', directo: d, api: a, motivo });
    const bd = aBytes(d),
      ba = aBytes(a);
    if (bd !== null || ba !== null) {
      if (bd !== ba) anotar('contenido distinto');
      return;
    }
    if (typeof d === 'string' && typeof a === 'string') {
      const motivo = this.textos(
        d.replaceAll(this.servidores.directo, '{servidor}'),
        a.replaceAll(this.servidores.api, '{servidor}'),
        encadenada
      );
      if (motivo) anotar(motivo);
      return;
    }
    if (Array.isArray(d) && Array.isArray(a)) {
      if (d.length !== a.length) {
        anotar(`cantidad distinta: ${d.length} y ${a.length}`);
        return;
      }
      d.forEach((x, i) => this.recorrer(`${ruta}[${i}]`, x, a[i], salida));
      return;
    }
    if (esObjeto(d) && esObjeto(a)) {
      for (const k of new Set([...Object.keys(d), ...Object.keys(a)])) {
        const x = d[k],
          y = a[k];
        // Número de transacción (audit_log.txid): lo pone cada PostgreSQL; las filas de una misma transacción en un lado
        // deben ser de una misma transacción en el otro
        if (k === 'txid' && typeof x === 'number' && typeof y === 'number' && this.pareja('tx' + x, 'tx' + y))
          continue;
        // La cadena sigue, en cada base, de la última huella de ESA base (un paso con otra auditoría ya se contó)
        if (k === 'prev_hash' && this.cadena && x === this.cadena.directo && y === this.cadena.api) continue;
        const donde = ruta ? `${ruta}.${k}` : k;
        if (x === undefined || y === undefined) {
          if (x !== y)
            salida.push({
              ruta: donde,
              directo: x,
              api: y,
              motivo: y === undefined ? SOLO_DIRECTO : SOLO_API
            });
          continue;
        }
        this.recorrer(donde, x, y, salida, esDeLaCadena(d, k));
      }
      return;
    }
    if (!Object.is(d, a)) anotar(typeof d === typeof a ? 'valor distinto' : 'tipo distinto');
  }

  /** null si son equivalentes; si no, por qué no. */
  private textos(d: string, a: string, encadenada: boolean): string | null {
    const x = trocear(d),
      y = trocear(a);
    if (x.fijo !== y.fijo) return 'texto distinto';
    for (let i = 0; i < x.piezas.length; i++) {
      const motivo = this.pieza(x.piezas[i] as Pieza, y.piezas[i] as Pieza, encadenada);
      if (motivo) return motivo;
    }
    return null;
  }

  private pieza(d: Pieza, a: Pieza, encadenada: boolean): string | null {
    switch (d.tipo) {
      case 'huella':
        if (!encadenada) return d.valor === a.valor ? null : 'huella distinta';
        return this.pareja(d.valor, a.valor) ? null : 'huella que no corresponde a su pareja';
      case 'uuid':
        return this.pareja(d.valor, a.valor) ? null : 'uuid que no corresponde a su pareja';
      case 'hora':
        return this.hora(d.valor, a.valor);
      case 'ms':
        return d.valor === a.valor || (this.reciente(Number(d.valor)) && this.reciente(Number(a.valor)))
          ? null
          : 'número distinto';
      case 'ms36':
        return d.valor === a.valor ||
          (this.reciente(parseInt(d.valor, 36)) && this.reciente(parseInt(a.valor, 36)))
          ? null
          : 'texto distinto';
      default:
        return this.enlace(d.valor, a.valor);
    }
  }

  /** Dos valores generados son pareja si ninguno se vio antes con otro. Los ids sembrados son iguales en las dos bases. */
  private pareja(d: string, a: string): boolean {
    const va = this.deDirecto.get(d),
      vd = this.deApi.get(a);
    if (va === undefined && vd === undefined) {
      if (d !== a && (d.startsWith('00000000-') || a.startsWith('00000000-'))) return false;
      this.deDirecto.set(d, a);
      this.deApi.set(a, d);
      return true;
    }
    return va === a && vd === d;
  }

  private reciente(ms: number): boolean {
    return ms >= this.inicio - 60_000 && ms <= this.ahora() + 60_000;
  }

  private hora(d: string, a: string): string | null {
    if (d === a) return null;
    // PostgREST escribe «.5» y el backend «.500000»: es el mismo instante; solo se quitan los ceros de la derecha
    const sinCeros = (s: string) => s.replace(/(\.\d*?)0+(?=$|Z|[+-])/, '$1').replace(/\.(?=$|Z|[+-])/, '');
    const forma = (s: string) => s.replace(/\.\d+/, '').replace(/\d/g, '0');
    const zona = (s: string) => /(Z|[+-]\d\d(:?\d\d)?)$/.exec(s.slice(19))?.[0] ?? '';
    if (forma(d) !== forma(a) || zona(d) !== zona(a)) return 'formato de hora distinto';
    if (sinCeros(d) === sinCeros(a)) return null;
    const leer = (s: string) =>
      Date.parse(s.replace(' ', 'T').replace(/([+-]\d\d)$/, '$1:00') + (zona(s) ? '' : 'Z'));
    return this.reciente(leer(d)) && this.reciente(leer(a)) ? null : 'hora distinta';
  }

  /**
   * Enlaces firmados: mismo archivo y misma duración (la firma y la hora dependen de cada servidor). Storage lee el reloj
   * dos veces (inicio y vencimiento): si en medio cambia el segundo, dura 1 s más. Se admite ese segundo y nada más.
   */
  private enlace(d: string, a: string): string | null {
    try {
      const leer = (t: string) => {
        const { iat, exp, ...resto } = JSON.parse(base64(t.split('.')[1] ?? '')) as Record<string, unknown>;
        return { resto, dura: Number(exp) - Number(iat) };
      };
      const x = leer(d),
        y = leer(a);
      const salida: Diferencia[] = [];
      this.recorrer('', x.resto, y.resto, salida);
      if (!(Math.abs(x.dura - y.dura) <= 1))
        salida.push({ ruta: 'dura', directo: x.dura, api: y.dura, motivo: '' });
      return salida.length ? `enlace firmado distinto: ${salida.map(x => x.ruta).join(', ')}` : null;
    } catch {
      return 'enlace firmado ilegible';
    }
  }
}
