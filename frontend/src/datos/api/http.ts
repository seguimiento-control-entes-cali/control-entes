// Lo mínimo del navegador que usa datos/api, declarado aquí: las pruebas (pruebas/, tsconfig.node.json) compilan sin
// los tipos del navegador (lib DOM), igual que en src/dominio/huella-archivo.ts y src/datos/demo/index.ts.

/** Respuesta HTTP (la parte de Response que se usa). */
export interface RespuestaHttp {
  ok: boolean;
  status: number;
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

export const avisoEnConsola = (texto: string) => g.console.warn(texto);

/** Parámetros de la dirección (?a=1&b=2), sin los vacíos (null o undefined). */
export function consultaUrl(p: Record<string, string | number | null | undefined> = {}): string {
  const partes = Object.entries(p)
    .filter(([, v]) => v !== undefined && v !== null)
    .map(([k, v]) => encodeURIComponent(k) + '=' + encodeURIComponent(String(v)));
  return partes.length ? '?' + partes.join('&') : '';
}
