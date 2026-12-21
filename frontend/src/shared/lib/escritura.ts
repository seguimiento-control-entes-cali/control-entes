// ¿La persona ya escribió o eligió algo en esta página? Lo usan las recargas automáticas por versión nueva: si hay
// algo escrito o una ventana abierta, la página NO se recarga sola (se perdería lo escrito) y queda solo el aviso
// «Actualizar ahora» (revisión por roles del 20-dic-2026, falla 5).

let escrito = false;
let vigilado: Document | null = null;

const esCampo = (t: EventTarget | null) => {
  const e = t as HTMLElement | null;
  if (!e || typeof e.tagName !== 'string') return false;
  return ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.tagName) || e.isContentEditable === true;
};
const alEscribir = (ev: Event) => {
  if (esCampo(ev.target)) escrito = true;
};

/** Empieza a vigilar la escritura en el documento (una sola vez por documento). */
export function vigilarEscritura(doc: Document | undefined = globalThis.document): void {
  if (!doc || vigilado === doc) return;
  vigilado = doc;
  doc.addEventListener('input', alEscribir, true);
  doc.addEventListener('change', alEscribir, true);
}

/** true si desde que se abrió la página se escribió o eligió algo en un campo. */
export const hayEscritura = (): boolean => escrito;

/** true si hay una ventana (diálogo) abierta. */
export const hayVentanaAbierta = (doc: Document | undefined = globalThis.document): boolean =>
  !!doc?.querySelector('[role="dialog"]');

/**
 * ¿Se puede recargar la página sin perder nada? Solo si no se ha escrito nada y no hay una ventana abierta.
 * (Lo guardado no se pierde nunca: está en la base.)
 */
export const recargaSegura = (doc: Document | undefined = globalThis.document): boolean =>
  !hayEscritura() && !hayVentanaAbierta(doc);

/** Solo para las pruebas: vuelve al estado inicial. */
export function reiniciarEscritura(): void {
  if (vigilado) {
    vigilado.removeEventListener('input', alEscribir, true);
    vigilado.removeEventListener('change', alEscribir, true);
  }
  vigilado = null;
  escrito = false;
}
