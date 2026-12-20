// Lo mínimo del navegador que usa datos/api, declarado aquí: las pruebas (pruebas/, tsconfig.node.json) compilan sin
// los tipos del navegador (lib DOM), igual que en src/dominio/huella-archivo.ts y src/datos/demo/index.ts.

/** Respuesta HTTP (la parte de Response que se usa). */
export interface RespuestaHttp {
  ok: boolean;
  status: number;
  headers?: { get(nombre: string): string | null };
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
