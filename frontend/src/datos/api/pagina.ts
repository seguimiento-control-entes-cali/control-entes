// ¿La petición falló porque falló el backend, o porque la página se está yendo? Al recargar, cerrar o navegar, el
// navegador corta las peticiones en curso y `fetch` falla con el MISMO error que una caída de red («Failed to fetch»).
// Sin distinguirlo, la página que muere apagaba el módulo, pedía todo a Supabase y anotaba un error que no existió
// (ejecución 50623169595 del robot; docs/backend/GUIA_ENSAYO_CONEXION_LOCAL.md §9.6).
//
// Orden medido en Edge (Chromium): beforeunload → … → pagehide → fallan las peticiones en curso; después la página ya no
// ejecuta temporizadores. Por eso basta con ESPERAR un momento antes de dar por caído el backend:
//  · si la página se va, la espera nunca termina: ni se apaga el módulo, ni se llama a Supabase, ni se registra nada;
//  · si la página sigue viva (descarga, enlace mailto, navegación cancelada, regreso con «atrás» desde la memoria del
//    navegador), la espera termina y la red de seguridad de combinar.ts actúa igual que siempre.
// Sin un aviso de salida no hay espera: ante una caída real, la vuelta a Supabase (B-55) es inmediata.

/** Cuánto se espera para saber si la página siguió viva. */
export const GRACIA_MS = 3_000;
/**
 * Cuánto vale un `beforeunload` sin `pagehide`. También lo disparan una descarga o un mailto, y entonces la página sigue:
 * pasado este tiempo ya no se tiene en cuenta. Se escucha por los navegadores que cortan las peticiones ANTES de
 * `pagehide` (por verificar en Firefox y Safari; en Edge no ocurre).
 */
export const VIGENCIA_AVISO_MS = 10_000;

/** Lo que se usa de `window` (declarado aquí como en http.ts: las pruebas compilan sin los tipos del navegador). */
export interface VentanaConEventos {
  addEventListener?(evento: 'beforeunload' | 'pagehide' | 'pageshow', f: () => void): void;
}
interface Reloj {
  setTimeout(f: () => void, ms: number): unknown;
}

/** Espera SOLO si la página avisó que se va; termina únicamente si la página sigue viva. */
export type EsperarSiSeVa = () => Promise<void>;
export const sinEspera: EsperarSiSeVa = async () => undefined;

export function vigilarPagina(
  ventana: VentanaConEventos = globalThis as unknown as VentanaConEventos,
  ahora: () => number = () => Date.now()
): EsperarSiSeVa {
  let avisoHasta = -Infinity;
  ventana.addEventListener?.('beforeunload', () => {
    avisoHasta = ahora() + VIGENCIA_AVISO_MS;
  });
  ventana.addEventListener?.('pagehide', () => {
    avisoHasta = Infinity;
  });
  ventana.addEventListener?.('pageshow', () => {
    avisoHasta = -Infinity; // volvió (o acaba de abrir): está viva
  });
  return async () => {
    if (ahora() >= avisoHasta) return;
    const aviso = avisoHasta;
    await new Promise<void>(ok => (globalThis as unknown as Reloj).setTimeout(ok, GRACIA_MS));
    // Siguió viva: el aviso era falso y la próxima falla ya no espera. Si mientras tanto hubo OTRO aviso, ese sí vale
    if (avisoHasta === aviso) avisoHasta = -Infinity;
  };
}
