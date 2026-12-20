// Lo mínimo del navegador que usa datos/api, declarado aquí: las pruebas (pruebas/, tsconfig.node.json) compilan sin
// los tipos del navegador (lib DOM), igual que en src/dominio/huella-archivo.ts y src/datos/demo/index.ts.

interface LectorDePartes {
  read(): Promise<{ done: boolean; value?: Uint8Array }>;
  cancel(): Promise<void>;
}
/** Respuesta HTTP (la parte de Response que se usa). */
export interface RespuestaHttp {
  ok: boolean;
  status: number;
  headers?: { get(nombre: string): string | null };
  /** El cuerpo por partes (ReadableStream); falta en las respuestas simuladas y en las que no traen cuerpo. */
  body?: { getReader(): LectorDePartes } | null;
  json(): Promise<unknown>;
  arrayBuffer(): Promise<ArrayBuffer>;
}

/** Pedido HTTP (la parte de RequestInit que se usa). */
export interface PedidoHttp {
  method: string;
  headers: Record<string, string>;
  body?: string | ArrayBuffer;
  cache: 'no-store';
  credentials: 'omit';
  signal?: unknown;
}

/** fetch del navegador (se inyecta en las pruebas). */
export type Pedidor = (url: string, init: PedidoHttp) => Promise<RespuestaHttp>;

interface Globales {
  fetch: Pedidor;
  setTimeout(f: () => void, ms: number): unknown;
  clearTimeout(t: unknown): void;
  TextEncoder: new () => { encode(s: string): Uint8Array };
  TextDecoder: new () => { decode(b: ArrayBuffer): string };
  AbortController: new () => { signal: unknown; abort(): void };
  console: { warn(...a: unknown[]): void };
}
const g = globalThis as unknown as Globales;

export const pedidorDelNavegador: Pedidor = (url, init) => g.fetch(url, init);

/** Ejecuta `f` con una señal que se cancela a los `ms` milisegundos. */
export async function conTiempo<T>(ms: number, f: (senal: unknown) => Promise<T>): Promise<T> {
  const control = new g.AbortController();
  const reloj = g.setTimeout(() => control.abort(), ms);
  try {
    return await f(control.signal);
  } finally {
    g.clearTimeout(reloj);
  }
}

/** El cuerpo de la respuesta dejó de llegar: se abandonó la descarga. */
export class RespuestaDetenida extends Error {}

/**
 * Lee el cuerpo de una respuesta. `conTiempo` solo cubre hasta las cabeceras: sin esto, un cuerpo que se queda a medias
 * (servidor o red colgados) dejaría la pantalla en «Cargando…» para siempre. El límite es SIN RECIBIR NADA, no en total:
 * un archivo grande por una conexión lenta sigue mientras lleguen partes.
 */
export async function leerCuerpo(r: RespuestaHttp, msSinRecibir: number): Promise<ArrayBuffer> {
  if (!r.body) return r.arrayBuffer();
  const lector = r.body.getReader();
  const partes: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    let reloj: unknown;
    const detenida = new Promise<never>((_, mal) => {
      reloj = g.setTimeout(() => {
        mal(new RespuestaDetenida());
        lector.cancel().catch(() => undefined); // suelta la conexión
      }, msSinRecibir);
    });
    try {
      const { done, value } = await Promise.race([lector.read(), detenida]);
      if (done) break;
      if (value) {
        partes.push(value);
        total += value.length;
      }
    } finally {
      g.clearTimeout(reloj);
    }
  }
  const todo = new Uint8Array(total);
  let en = 0;
  for (const p of partes) {
    todo.set(p, en);
    en += p.length;
  }
  return todo.buffer;
}

/** Como `Response.json()`, con el límite de `leerCuerpo`. */
export async function leerJson(r: RespuestaHttp, msSinRecibir: number): Promise<unknown> {
  if (!r.body) return r.json();
  return JSON.parse(new g.TextDecoder().decode(await leerCuerpo(r, msSinRecibir)));
}

/** Formato de una subida con datos (backend/src/control_entes/core/datos_y_archivo.py). */
export const TIPO_DATOS_Y_ARCHIVO = 'application/vnd.control-entes.datos-y-archivo';

/**
 * Los datos y el archivo en un solo cuerpo: una línea de JSON y, después, los bytes del archivo. Así nada de lo que
 * escribe la persona va en la dirección, que queda en los registros de los servidores intermedios (AD-34).
 */
export function datosYArchivo(datos: Record<string, unknown>, archivo?: ArrayBuffer): ArrayBuffer {
  const linea = new g.TextEncoder().encode(JSON.stringify(datos) + '\n');
  const todo = new Uint8Array(linea.length + (archivo?.byteLength ?? 0));
  todo.set(linea);
  if (archivo) todo.set(new Uint8Array(archivo), linea.length);
  return todo.buffer;
}

export const avisoEnConsola = (texto: string) => g.console.warn(texto);

/** Parámetros de la dirección (?a=1&b=2), sin los vacíos (null o undefined). */
export function consultaUrl(p: Record<string, string | number | null | undefined> = {}): string {
  const partes = Object.entries(p)
    .filter(([, v]) => v !== undefined && v !== null)
    .map(([k, v]) => encodeURIComponent(k) + '=' + encodeURIComponent(String(v)));
  return partes.length ? '?' + partes.join('&') : '';
}
